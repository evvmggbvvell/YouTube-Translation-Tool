"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

const geminiFixtureKey = randomUUID();

function createWorkerHarness(initialLocal = {}) {
  const localData = { ...initialLocal };
  const sessionData = {};
  const tabsSent = [];
  const listeners = [];
  const storageListeners = [];
  const idbStore = new Map();
  let idbGen = 1;
  let idbRev = 1;

  const extensionId = "ytt-phase2-fixture";
  const youtube = "https://www.youtube.com";

  const sandbox = {
    URL,
    navigator,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    crypto: globalThis.crypto,
    structuredClone,
    performance,
    AbortController,
    AbortSignal,
    setTimeout,
    clearTimeout,
    console,
    Map,
    Set,
    Promise,
    Object,
    Array,
    String,
    Number,
    Boolean,
    JSON,
    Math,
    Date,
    RegExp,
    Error,
    fetch: (...args) => globalThis.fetch(...args),
    chrome: null,
    importScripts: null
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);

  sandbox.chrome = {
    runtime: {
      id: extensionId,
      getURL: (p) => `chrome-extension://${extensionId}/${p}`,
      onMessage: { addListener: (fn) => listeners.push(fn) },
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} }
    },
    tabs: {
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
      onRemoved: { addListener() {} },
      get: async (tabId) => ({ id: tabId, url: `${youtube}/watch?v=abcdefghijk` }),
      query: async () => [{ id: 1, url: `${youtube}/watch?v=abcdefghijk` }],
      sendMessage: async (tabId, message) => {
        tabsSent.push({ tabId, message });
      }
    },
    windows: { onFocusChanged: { addListener() {} } },
    action: { onClicked: { addListener() {} } },
    storage: {
      local: {
        async setAccessLevel() {},
        async get(keys) {
          if (typeof keys === "string") {
            return Object.hasOwn(localData, keys) ? { [keys]: localData[keys] } : {};
          }
          if (Array.isArray(keys)) {
            const out = {};
            for (const k of keys) {
              if (Object.hasOwn(localData, k)) out[k] = localData[k];
            }
            return out;
          }
          const out = { ...keys };
          for (const k of Object.keys(keys || {})) {
            if (Object.hasOwn(localData, k)) out[k] = localData[k];
          }
          return out;
        },
        async set(entries) {
          const changes = {};
          for (const [k, v] of Object.entries(entries)) {
            changes[k] = { oldValue: localData[k], newValue: v };
            localData[k] = v;
          }
          for (const fn of storageListeners) {
            fn(changes, "local");
          }
        },
        async remove(keys) {
          const changes = {};
          for (const k of Array.isArray(keys) ? keys : [keys]) {
            changes[k] = { oldValue: localData[k], newValue: undefined };
            delete localData[k];
          }
          for (const fn of storageListeners) {
            fn(changes, "local");
          }
        }
      },
      sync: {
        async setAccessLevel() {},
        async get() {
          return {};
        },
        async remove() {}
      },
      session: {
        async setAccessLevel() {},
        async get(keys) {
          if (typeof keys === "string") {
            return Object.hasOwn(sessionData, keys) ? { [keys]: sessionData[keys] } : {};
          }
          if (Array.isArray(keys)) {
            const out = {};
            for (const k of keys) {
              if (Object.hasOwn(sessionData, k)) out[k] = sessionData[k];
            }
            return out;
          }
          const out = { ...keys };
          for (const k of Object.keys(keys || {})) {
            if (Object.hasOwn(sessionData, k)) out[k] = sessionData[k];
          }
          return out;
        },
        async set(entries) {
          Object.assign(sessionData, entries);
        },
        async remove(keys) {
          for (const k of Array.isArray(keys) ? keys : [keys]) {
            delete sessionData[k];
          }
        }
      },
      onChanged: {
        addListener: (fn) => storageListeners.push(fn)
      }
    }
  };

  sandbox.importScripts = (...files) => {
    for (const file of files) {
      const rel = file.replace(/^\.\.\//, "src/");
      vm.runInContext(fs.readFileSync(`${__dirname}/../${rel}`, "utf8"), ctx, { filename: rel });
    }
  };

  vm.runInContext(fs.readFileSync(`${__dirname}/../src/background/service-worker.js`, "utf8"), ctx, {
    filename: "src/background/service-worker.js"
  });

  // 替换 IDB 缓存为可控内存桩，验证模型缓存身份隔离。
  sandbox.YTT.TranslationCache = {
    settings: async () => ({
      enabled: true,
      titles: true,
      comments: true,
      subtitles: true,
      maxBytes: 4 * 1024 * 1024
    }),
    generation: () => idbGen,
    revision: () => idbRev,
    read: async (keys) => {
      const out = new Map();
      for (const k of keys) {
        if (idbStore.has(k)) out.set(k, idbStore.get(k));
      }
      return out;
    },
    write: async (entries) => {
      for (const { key, update } of entries) {
        idbStore.set(key, update(idbStore.get(key)));
      }
    },
    remove: async (key) => {
      idbRev += 1;
      idbStore.delete(key);
    },
    clear: async () => {
      idbGen += 1;
      idbStore.clear();
    },
    captions: async () => null,
    usage: async () => ({ bytes: 0, count: idbStore.size })
  };

  const listener = listeners[0];
  function send(message, sender) {
    return new Promise((resolve) => {
      let settled = false;
      const keepOpen = listener(message, sender, (response) => {
        settled = true;
        resolve({ replied: true, response });
      });
      if (!keepOpen && !settled) {
        resolve({ replied: false, response: undefined });
      }
    });
  }

  return { localData, tabsSent, idbStore, send, youtube, extensionId, chrome: sandbox.chrome };
}

test("all 10 regular scenarios dispatch through Gemini and preserve business contracts", async () => {
  const h = createWorkerHarness({
    enabled: true,
    modelId: "gemini-3.5-flash-lite",
    targetLanguage: "zh-CN",
    commentTargetLanguage: "zh-CN",
    geminiApiKey: geminiFixtureKey
  });

  const fetchCalls = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    fetchCalls.push({ url, headers: init.headers, body });
    const sys = body.systemInstruction?.parts?.[0]?.text || "";
    const usr = body.contents?.[0]?.parts?.[0]?.text || "{}";
    const parsedUser = JSON.parse(usr);

    let jsonOut;
    if (Array.isArray(parsedUser.itemsToTranslate)) {
      const items = parsedUser.itemsToTranslate;
      if (items[0].id.startsWith("title-")) {
        jsonOut = {
          translations: items.map((i) => ({
            id: i.id,
            status: "translated",
            translation: "译文:" + i.text
          }))
        };
      } else {
        jsonOut = {
          translations: items.map((i) => ({ id: i.id, translatedText: "译文:" + i.text }))
        };
      }
    } else if (parsedUser.post) {
      jsonOut = { translation: "帖子:" + parsedUser.post };
    } else if (parsedUser.chat) {
      jsonOut = { translation: "直播草稿:" + parsedUser.chat };
    } else {
      jsonOut = { translation: "评论:" + (parsedUser.comment || "") };
    }

    return {
      ok: true,
      status: 200,
      async json() {
        return {
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  { thought: true, text: "internal reasoning" },
                  { text: JSON.stringify(jsonOut) }
                ]
              }
            }
          ]
        };
      }
    };
  };

  const watchSender = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/watch?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 0
  };
  const channelSender = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/channel/UC9GtSLeksfK4yuJ_g1lgQbg/videos`,
    tab: { id: 1, url: `${h.youtube}/channel/UC9GtSLeksfK4yuJ_g1lgQbg/videos` },
    frameId: 0
  };
  const chatSender = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/live_chat?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 5,
    documentId: "chat-doc-1",
    documentLifecycle: "active"
  };

  // 1. 字幕 (SUBTITLE)
  const sub = await h.send(
    {
      type: "TRANSLATE_SUBTITLE_BATCH",
      videoId: "abcdefghijk",
      sessionId: "sub-1",
      generation: 1,
      requestId: "req-sub-1",
      targetLanguage: "zh-CN",
      sourceLanguage: "en",
      descriptor: {
        videoId: "abcdefghijk",
        trackKey: "en::manual",
        captionHash: "hash1",
        sourceLanguage: "en",
        modelId: "gemini-3.5-flash-lite",
        targetLanguage: "zh-CN",
        parserVersion: "v2",
        promptVersion: "v3"
      },
      contextBefore: [],
      contextAfter: [],
      itemsToTranslate: [{ id: "cue-000001", text: "Hello world" }]
    },
    watchSender
  );
  assert.equal(sub.response?.ok, true, JSON.stringify(sub));
  assert.equal(sub.response.data.translations[0].translatedText, "译文:Hello world");

  // 2. 视频标题 (TITLE)
  const title = await h.send(
    {
      type: "TRANSLATE_VIDEO_TITLES",
      targetLanguage: "zh-CN",
      modelId: "gemini-3.5-flash-lite",
      itemsToTranslate: [{ id: "title-0", text: "New Video", videoId: "abcdefghijk" }]
    },
    watchSender
  );
  assert.equal(title.response?.data?.translations?.length, 1, JSON.stringify(title));
  assert.equal(title.response.data.translations[0].translatedText, "译文:New Video");

  // 3. 章节标题 (CHAPTER)
  const chapter = await h.send(
    {
      type: "TRANSLATE_CHAPTER_TITLES",
      videoId: "abcdefghijk",
      targetLanguage: "zh-CN",
      modelId: "gemini-3.5-flash-lite",
      itemsToTranslate: [{ id: "chapter-0", text: "Intro" }]
    },
    watchSender
  );
  assert.equal(chapter.response.ok, true);
  assert.equal(chapter.response.data.translations[0].translatedText, "译文:Intro");

  // 4. 视频简介 (DESCRIPTION)
  const desc = await h.send(
    {
      type: "TRANSLATE_VIDEO_DESCRIPTION",
      videoId: "abcdefghijk",
      requestId: "req-desc-1",
      modelId: "gemini-3.5-flash-lite",
      targetLanguage: "zh-CN",
      source: JSON.stringify([["Line one", null, false]]),
      parts: ["Line one"]
    },
    watchSender
  );
  assert.equal(desc.response?.ok, true, JSON.stringify(desc));
  assert.equal(desc.response.translations[0], "译文:Line one");

  // 5. 频道名称 (CHANNEL_NAME)
  const chName = await h.send(
    {
      type: "TRANSLATE_CHANNEL_NAME",
      routeKey: "/channel/UC9GtSLeksfK4yuJ_g1lgQbg/videos",
      channelId: "UC9GtSLeksfK4yuJ_g1lgQbg",
      requestId: "req-chname-1",
      sourceName: "Sample Channel"
    },
    channelSender
  );
  assert.equal(chName.response?.ok, true, JSON.stringify(chName));
  assert.equal(chName.response.translation, "译文:Sample Channel");

  // 6. 频道说明 (CHANNEL_DESCRIPTION)
  const chDesc = await h.send(
    {
      type: "TRANSLATE_CHANNEL_DESCRIPTION",
      routeKey: "/channel/UC9GtSLeksfK4yuJ_g1lgQbg/videos",
      channelId: "UC9GtSLeksfK4yuJ_g1lgQbg",
      requestId: "req-chdesc-1",
      source: JSON.stringify([["About us", null, false]]),
      parts: ["About us"]
    },
    channelSender
  );
  assert.equal(chDesc.response?.ok, true, JSON.stringify(chDesc));
  assert.equal(chDesc.response.translations[0], "译文:About us");

  // 7. 评论阅读 (COMMENT)
  const comment = await h.send(
    {
      type: "TRANSLATE_COMMENT",
      videoId: "abcdefghijk",
      commentId: "c1",
      text: "Great video",
      targetLanguage: "zh-CN",
      modelId: "gemini-3.5-flash-lite"
    },
    watchSender
  );
  assert.equal(comment.response.ok, true);
  assert.equal(comment.response.translation, "评论:Great video");

  // 8. 社区帖子 (POST)
  const postSender = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/channel/UC9GtSLeksfK4yuJ_g1lgQbg/community`,
    tab: { id: 1, url: `${h.youtube}/channel/UC9GtSLeksfK4yuJ_g1lgQbg/community` },
    frameId: 0
  };
  const post = await h.send(
    {
      type: "TRANSLATE_COMMUNITY_POST",
      routeKey: "/channel/UC9GtSLeksfK4yuJ_g1lgQbg/community",
      text: "Post body ⟦YST0⟧",
      targetLanguage: "zh-CN",
      modelId: "gemini-3.5-flash-lite"
    },
    postSender
  );
  assert.equal(post.response.ok, true);
  assert.equal(post.response.translation, "帖子:Post body ⟦YST0⟧");

  // 9. 评论发送前草稿 (COMMENT_DRAFT)
  await h.chrome.storage.local.set({ commentComposerModelId: "follow-global" });
  const cDraft = await h.send(
    {
      type: "TRANSLATE_COMMENT_DRAFT",
      videoId: "abcdefghijk",
      text: "Nice work",
      targetLanguage: "en"
    },
    watchSender
  );
  assert.equal(cDraft.response?.ok, true, JSON.stringify(cDraft));
  assert.equal(cDraft.response.translation, "评论:Nice work");

  // 10. 直播聊天发送前草稿 (LIVE_CHAT_DRAFT)
  const lDraft = await h.send(
    {
      type: "TRANSLATE_CHAT_DRAFT",
      videoId: "abcdefghijk",
      text: "Hello stream",
      targetLanguage: "en"
    },
    chatSender
  );
  assert.equal(lDraft.response.ok, true);
  assert.equal(lDraft.response.translation, "直播草稿:Hello stream");

  assert.equal(fetchCalls.length, 10);
  const expectedTitleSchema = {
    type: "OBJECT",
    properties: {
      translations: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            id: { type: "STRING" },
            translation: { type: "STRING" }
          },
          required: ["id", "translation"]
        }
      }
    },
    required: ["translations"]
  };
  for (let i = 0; i < fetchCalls.length; i++) {
    const call = fetchCalls[i];
    assert.equal(call.headers["x-goog-api-key"], geminiFixtureKey);
    assert.ok(call.url.includes("/v1beta/models/gemini-3.5-flash-lite:generateContent"));
    assert.equal(call.body.generationConfig?.responseMimeType, "application/json");
    assert.match(call.body.systemInstruction.parts[0].text, /无法确认时保留原文/);
    if (i === 1) {
      assert.deepEqual(call.body.generationConfig?.responseSchema, expectedTitleSchema);
    } else {
      assert.equal(call.body.generationConfig?.responseSchema, undefined);
    }
  }
  // 确认不同模型缓存键含实际模型 ID
  const keys = [...h.idbStore.keys()];
  assert.ok(keys.some((k) => k.includes("gemini-3.5-flash-lite")));
});

test("parameterized 3-model protocol, mixed configs, key change isolation, and live-chat guard", async () => {
  const h = createWorkerHarness({
    modelId: "deepseek-flash",
    commentComposerModelId: "gemini-3.8-flash",
    liveChatReceiveModelId: "follow-global",
    targetLanguage: "zh-CN",
    geminiApiKey: randomUUID()
  });

  const watchSender = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/watch?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 0
  };
  const chatSender = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/live_chat?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 5,
    documentId: "chat-doc-2",
    documentLifecycle: "active"
  };

  // 参数化测试：三个模型均可经独立发送前配置触发，且各自带正确 thinkingLevel
  const expectedThinking = {
    "gemini-3.1-flash-lite": "minimal",
    "gemini-3.5-flash-lite": "minimal",
    "gemini-3.8-flash": "low"
  };

  for (const [modelId, level] of Object.entries(expectedThinking)) {
    await h.chrome.storage.local.set({ commentComposerModelId: modelId });
    let captured;
    globalThis.fetch = async (url, init) => {
      captured = { url, body: JSON.parse(init.body) };
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            candidates: [
              { finishReason: "STOP", content: { parts: [{ text: '{"translation":"OK"}' }] } }
            ]
          };
        }
      };
    };
    const res = await h.send(
      {
        type: "TRANSLATE_COMMENT_DRAFT",
        videoId: "abcdefghijk",
        text: "Test " + modelId,
        targetLanguage: "en"
      },
      watchSender
    );
    assert.equal(res.response.ok, true);
    assert.ok(captured.url.includes(`/v1beta/models/${modelId}:generateContent`));
    assert.equal(captured.body.generationConfig.thinkingConfig.thinkingLevel, level);
  }

  // 混合配置：全局 DeepSeek + 独立 Gemini 发送前，修改 geminiApiKey 仅发 COMPOSER_ENGINE_CHANGED，不误发 SETTINGS_UPDATED 或直播通知
  h.tabsSent.length = 0;
  await h.chrome.storage.local.set({ geminiApiKey: randomUUID() });
  await new Promise((r) => setTimeout(r, 10));
  const sentTypes = h.tabsSent.map((x) => x.message.type);
  assert.ok(sentTypes.includes("COMPOSER_ENGINE_CHANGED"));
  assert.ok(!sentTypes.includes("SETTINGS_UPDATED"));
  assert.ok(!sentTypes.includes("LIVE_CHAT_TRANSLATION_SETTINGS_CHANGED"));

  // 混合配置：全局 Chrome 本地 + 独立 Gemini 发送前，同样不发全局/直播失效
  await h.chrome.storage.local.set({ modelId: "chrome-local-translator" });
  h.tabsSent.length = 0;
  await h.chrome.storage.local.set({ geminiApiKey: randomUUID() });
  await new Promise((r) => setTimeout(r, 10));
  const sentTypesLocal = h.tabsSent.map((x) => x.message.type);
  assert.ok(sentTypesLocal.includes("COMPOSER_ENGINE_CHANGED"));
  assert.ok(!sentTypesLocal.includes("SETTINGS_UPDATED"));
  assert.ok(!sentTypesLocal.includes("LIVE_CHAT_TRANSLATION_SETTINGS_CHANGED"));

  // 阶段三开放直播接收 Gemini 选择，同时历史预留 "gemini" 仍安全回退至 chrome-local-translator
  await h.chrome.storage.local.set({ liveChatReceiveModelId: "gemini-3.5-flash-lite" });
  const liveSettingsGemini = await h.send(
    { type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" },
    chatSender
  );
  assert.equal(liveSettingsGemini.response?.ok, true, JSON.stringify(liveSettingsGemini));
  assert.equal(liveSettingsGemini.response.selection, "gemini-3.5-flash-lite");
  assert.equal(liveSettingsGemini.response.engine, "gemini-3.5-flash-lite");

  await h.chrome.storage.local.set({ liveChatReceiveModelId: "gemini" });
  const liveSettingsLegacy = await h.send(
    { type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" },
    chatSender
  );
  assert.equal(liveSettingsLegacy.response?.ok, true, JSON.stringify(liveSettingsLegacy));
  assert.equal(liveSettingsLegacy.response.selection, "chrome-local-translator");
  assert.equal(liveSettingsLegacy.response.engine, "chrome-local-translator");
});

test("all Gemini title models enforce responseSchema and distinguish MISSING_TRANSLATION_FIELD vs EMPTY_TRANSLATION", async () => {
  const expectedTitleSchema = {
    type: "OBJECT",
    properties: {
      translations: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            id: { type: "STRING" },
            translation: { type: "STRING" }
          },
          required: ["id", "translation"]
        }
      }
    },
    required: ["translations"]
  };
  const h = createWorkerHarness({
    modelId: "gemini-3.5-flash-lite",
    targetLanguage: "zh-CN",
    geminiApiKey: randomUUID()
  });
  const watchSender = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/watch?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 0
  };

  for (const modelId of ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
    await h.chrome.storage.local.set({ modelId });
    let capturedBody = null;
    globalThis.fetch = async (url, init) => {
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        translations: [{ id: "title-0", translation: "译文:" + modelId }]
                      })
                    }
                  ]
                }
              }
            ]
          };
        }
      };
    };
    const okRes = await h.send(
      {
        type: "TRANSLATE_VIDEO_TITLES",
        modelId,
        targetLanguage: "zh-CN",
        itemsToTranslate: [{ id: "title-0", text: "Title " + modelId, videoId: "vid" + modelId.slice(-8) }]
      },
      watchSender
    );
    assert.equal(okRes.response?.ok, true, JSON.stringify(okRes));
    assert.deepEqual(capturedBody?.generationConfig?.responseSchema, expectedTitleSchema);
    const sysText = capturedBody?.systemInstruction?.parts?.[0]?.text || "";
    assert.ok(sysText.includes("text"));
    assert.ok(sysText.includes("translation"));
  }

  // 字段漂移（仅返回 text）、空译文、错误类型均应严格区分且绝不写入缓存
  await h.chrome.storage.local.set({ modelId: "gemini-3.5-flash-lite" });
  const beforeCacheSize = h.idbStore.size;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    translations: [
                      { id: "title-0", text: "错误字段译文" },
                      { id: "title-1", translation: "   " },
                      { id: "title-2", translation: 123 }
                    ]
                  })
                }
              ]
            }
          }
        ]
      };
    }
  });
  const driftRes = await h.send(
    {
      type: "TRANSLATE_VIDEO_TITLES",
      modelId: "gemini-3.5-flash-lite",
      targetLanguage: "zh-CN",
      itemsToTranslate: [
        { id: "title-0", text: "Drifted Title", videoId: "drift000001" },
        { id: "title-1", text: "Empty Title", videoId: "empty000002" },
        { id: "title-2", text: "Bad Type Title", videoId: "type0000003" }
      ]
    },
    watchSender
  );
  assert.equal(driftRes.response?.ok, true);
  assert.equal(driftRes.response.data.translations.length, 0);
  const detailById = new Map(
    (driftRes.response.invalidDetails || []).map((item) => [item.id, item])
  );
  assert.equal(detailById.get("title-0")?.reasonCode, "MISSING_TRANSLATION_FIELD");
  assert.equal(detailById.get("title-1")?.reasonCode, "EMPTY_TRANSLATION");
  assert.equal(detailById.get("title-2")?.reasonCode, "INVALID_TRANSLATION_TYPE");
  assert.equal(h.idbStore.size, beforeCacheSize);
});

test("outgoing draft custom prompts: DeepSeek/Gemini structured injection, priority, Chrome local & non-draft isolation", async () => {
  const h = createWorkerHarness({
    apiKey: randomUUID(),
    geminiApiKey: randomUUID(),
    modelId: "deepseek-flash",
    commentComposerModelId: "follow-global",
    composerCustomPrompt: ""
  });
  const watchSender = {
    id: h.extensionId,
    origin: h.youtube,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 0,
    url: `${h.youtube}/watch?v=abcdefghijk`,
    documentId: "watch-doc-custom-prompt",
    documentLifecycle: "active"
  };
  const chatSender = {
    id: h.extensionId,
    origin: h.youtube,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 2,
    url: `${h.youtube}/live_chat?v=abcdefghijk`,
    documentId: "chat-doc-custom-prompt",
    documentLifecycle: "active"
  };

  let capturedBody = null;
  let capturedUrl = "";
  globalThis.fetch = async (url, init) => {
    capturedUrl = url;
    capturedBody = JSON.parse(init.body);
    if (url.includes("generativelanguage.googleapis.com")) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            candidates: [
              { finishReason: "STOP", content: { parts: [{ text: '{"translation":"Gem OK"}' }] } }
            ]
          };
        }
      };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          choices: [{ finish_reason: "stop", message: { content: '{"translation":"DS OK"}' } }]
        };
      }
    };
  };

  // 1. Without custom prompts, DeepSeek sends the built-in rules and the draft text.
  let res = await h.send(
    { type: "TRANSLATE_COMMENT_DRAFT", videoId: "abcdefghijk", text: "Hello", targetLanguage: "en" },
    watchSender
  );
  assert.equal(res.response?.ok, true, JSON.stringify(res.response));
  assert.match(capturedBody.messages[0].content, /不得将陌生实体替换为更知名的相似实体/);
  assert.ok(!capturedBody.messages[0].content.includes("<global_translation_instruction>"));
  assert.ok(!capturedBody.messages[0].content.includes("<once_translation_instruction>"));
  assert.equal(capturedBody.messages[1].content, '{"comment":"Hello"}');

  // 2. Global + once prompt on DeepSeek -> structured separation & priority
  await h.chrome.storage.local.set({ composerCustomPrompt: "使用礼貌自然的表达" });
  res = await h.send(
    {
      type: "TRANSLATE_CHAT_DRAFT",
      videoId: "abcdefghijk",
      text: "一起玩吧",
      targetLanguage: "ko",
      customPrompt: "本次使用半语"
    },
    chatSender
  );
  assert.equal(res.response?.ok, true, JSON.stringify(res.response));
  assert.ok(capturedUrl.includes("api.deepseek.com"));
  assert.ok(capturedBody.messages[0].content.includes("<global_translation_instruction>\n使用礼貌自然的表达\n</global_translation_instruction>"));
  assert.ok(capturedBody.messages[0].content.includes("<once_translation_instruction>\n本次使用半语\n</once_translation_instruction>"));
  assert.ok(capturedBody.messages[0].content.includes("以单次翻译指令为准"));
  assert.equal(capturedBody.messages[1].content, '{"chat":"一起玩吧"}');

  // 3. Global + once prompt on Gemini (via follow-global) -> structured separation
  await h.chrome.storage.local.set({ modelId: "gemini-3.5-flash-lite" });
  res = await h.send(
    {
      type: "TRANSLATE_COMMENT_DRAFT",
      videoId: "abcdefghijk",
      text: "Nice video",
      targetLanguage: "ja",
      customPrompt: "语气简短"
    },
    watchSender
  );
  assert.equal(res.response?.ok, true, JSON.stringify(res.response));
  assert.ok(capturedUrl.includes("generativelanguage.googleapis.com"));
  assert.ok(capturedBody.systemInstruction.parts[0].text.includes("<global_translation_instruction>"));
  assert.ok(capturedBody.systemInstruction.parts[0].text.includes("<once_translation_instruction>"));
  assert.equal(capturedBody.contents[0].parts[0].text, '{"comment":"Nice video"}');

  // 4. Non-draft comment reading ignores composerCustomPrompt completely
  res = await h.send(
    {
      type: "TRANSLATE_COMMENT",
      videoId: "abcdefghijk",
      commentId: "c123",
      text: "Reader comment",
      targetLanguage: "zh-CN"
    },
    watchSender
  );
  assert.equal(res.response?.ok, true, JSON.stringify(res.response));
  assert.ok(!capturedBody.systemInstruction.parts[0].text.includes("<global_translation_instruction>"));
  assert.ok(!capturedBody.systemInstruction.parts[0].text.includes("<once_translation_instruction>"));

  // 5. Chrome local translator (via follow-global) does NOT dispatch to cloud or receive custom prompts
  await h.chrome.storage.local.set({ modelId: "chrome-local-translator" });
  let localCall = null;
  let cloudFetchCalled = false;
  globalThis.fetch = async () => {
    cloudFetchCalled = true;
    throw new Error("should not call cloud fetch");
  };
  h.chrome.tabs.sendMessage = async (_tabId, msg) => {
    localCall = msg;
    return {
      ok: true,
      taskId: msg.taskId,
      route: msg.route,
      results: [{ id: msg.items[0].id, ok: true, outcome: "translated", translation: "Local OK" }]
    };
  };
  res = await h.send(
    {
      type: "TRANSLATE_COMMENT_DRAFT",
      videoId: "abcdefghijk",
      text: "Hello local",
      targetLanguage: "zh-CN",
      customPrompt: "should not appear"
    },
    watchSender
  );
  assert.equal(cloudFetchCalled, false);
  assert.equal(res.response?.ok, true, JSON.stringify(res.response));
  assert.equal(res.response.translation, "Local OK");
  assert.equal(localCall.items[0].text, "Hello local");
});
