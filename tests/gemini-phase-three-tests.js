"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

const geminiLiveFixtureKey = randomUUID();

function createPhaseThreeHarness(initialLocal = {}) {
  const localData = { ...initialLocal };
  const sessionData = {};
  const tabsSent = [];
  const listeners = [];
  const storageListeners = [];
  let foregroundState = true;
  let verifyProof = { ok: true };

  const extensionId = "ytt-phase3-fixture";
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
      get: async (tabId) => ({
        id: tabId,
        active: foregroundState,
        windowId: 1,
        url: tabId === 2 ? `${youtube}/live_chat?v=abcdefghijk` : `${youtube}/watch?v=abcdefghijk`
      }),
      query: async () => [{ id: 1, url: `${youtube}/watch?v=abcdefghijk` }],
      sendMessage: async (tabId, message) => {
        if (message?.type === "VERIFY_LIVE_CHAT_RECEIVE_CONTEXT") {
          return verifyProof;
        }
        tabsSent.push({ tabId, message });
      }
    },
    windows: {
      onFocusChanged: { addListener() {} },
      get: async (windowId) => ({ id: windowId, focused: foregroundState, state: "normal" }),
      getLastFocused: async () => ({ id: 1, focused: foregroundState, state: "normal" })
    },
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

  sandbox.tabsQueryActive = true;
  sandbox.chrome.tabs.query = async (queryInfo) => {
    if (queryInfo?.active) {
      return foregroundState
        ? [{ id: 1, windowId: 1, url: `${youtube}/watch?v=abcdefghijk` }]
        : [];
    }
    return [{ id: 1, windowId: 1, url: `${youtube}/watch?v=abcdefghijk` }];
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

  return {
    localData,
    sessionData,
    tabsSent,
    send,
    youtube,
    extensionId,
    chrome: sandbox.chrome,
    YTT: sandbox.YTT,
    setForeground: (v) => {
      foregroundState = v;
    },
    setVerifyProof: (v) => {
      verifyProof = v;
    }
  };
}

test("parameterized 3-model live & replay receive through unified dispatch with embedded/popout auth", async () => {
  const h = createPhaseThreeHarness({
    modelId: "gemini-3.5-flash-lite",
    liveChatReceiveModelId: "follow-global",
    liveChatTranslateEnabled: true,
    liveChatTargetLanguage: "zh-CN",
    geminiApiKey: geminiLiveFixtureKey
  });

  const embeddedChat = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/live_chat?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 5,
    documentId: "embedded-doc-1",
    documentLifecycle: "active"
  };
  const replayChat = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/live_chat_replay?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 6,
    documentId: "replay-doc-1",
    documentLifecycle: "active"
  };
  const popoutChat = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/live_chat?v=abcdefghijk`,
    tab: { id: 2, url: `${h.youtube}/live_chat?v=abcdefghijk` },
    frameId: 0,
    documentId: "popout-doc-1",
    documentLifecycle: "active"
  };

  const models = [
    ["gemini-3.1-flash-lite", "minimal"],
    ["gemini-3.5-flash-lite", "minimal"],
    ["gemini-3.8-flash", "low"]
  ];

  for (const [modelId, level] of models) {
    await h.chrome.storage.local.set({ modelId });
    let captured;
    globalThis.fetch = async (url, init) => {
      captured = { url, headers: init.headers, body: JSON.parse(init.body) };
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
                    { thought: true, text: "ignore me" },
                    { text: JSON.stringify({ translations: [{ id: "m1", translatedText: "你好" }] }) }
                  ]
                }
              }
            ]
          };
        }
      };
    };

    const settings = await h.send({ type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" }, embeddedChat);
    assert.equal(settings.response.ok, true);
    assert.equal(settings.response.engine, modelId);
    assert.ok(settings.response.sessionId);

    const batch = await h.send(
      {
        type: "TRANSLATE_LIVE_CHAT_RECEIVE_BATCH",
        videoId: "abcdefghijk",
        sessionId: settings.response.sessionId,
        generation: 1,
        requestId: "req-" + modelId.replace(/\./g, "-"),
        source: "auto",
        targetLanguage: "zh-CN",
        deadline: Date.now() + 15000,
        items: [{ id: "m1", text: "Hello" }]
      },
      embeddedChat
    );
    assert.equal(batch.response?.ok, true, JSON.stringify(batch));
    assert.deepEqual(JSON.parse(JSON.stringify(batch.response.translations)), [
      { id: "m1", translatedText: "你好" }
    ]);
    assert.ok(captured.url.includes(`/v1beta/models/${modelId}:generateContent`));
    assert.equal(captured.headers["x-goog-api-key"], geminiLiveFixtureKey);
    assert.match(captured.body.systemInstruction.parts[0].text, /无法确认时保留原文/);
    assert.equal(captured.body.generationConfig.thinkingConfig.thinkingLevel, level);
  }

  // 回放聊天室与独立聊天室均可正常授权并接收 Gemini 译文
  await h.chrome.storage.local.set({
    modelId: "deepseek-flash",
    liveChatReceiveModelId: "gemini-3.5-flash-lite"
  });
  for (const [label, sender] of [
    ["replay", replayChat],
    ["popout", popoutChat]
  ]) {
    const s = await h.send({ type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" }, sender);
    assert.equal(s.response.ok, true, label);
    assert.equal(s.response.engine, "gemini-3.5-flash-lite", label);
    assert.ok(s.response.sessionId, label);
    const res = await h.send(
      {
        type: "TRANSLATE_LIVE_CHAT_RECEIVE_BATCH",
        videoId: "abcdefghijk",
        sessionId: s.response.sessionId,
        generation: 1,
        requestId: "req-" + label,
        source: "auto",
        targetLanguage: "zh-CN",
        deadline: Date.now() + 15000,
        items: [{ id: "m1", text: "Replay hello" }]
      },
      sender
    );
    assert.equal(res.response.ok, true, label);
    assert.equal(res.response.translations[0].translatedText, "你好", label);
  }

  // 混合配置：全局 Gemini + 直播独立 Chrome 本地（不分配云端 sessionId）
  await h.chrome.storage.local.set({
    modelId: "gemini-3.8-flash",
    liveChatReceiveModelId: "chrome-local-translator"
  });
  const localLive = await h.send({ type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" }, embeddedChat);
  assert.equal(localLive.response.ok, true);
  assert.equal(localLive.response.engine, "chrome-local-translator");
  assert.equal(localLive.response.sessionId, undefined);
});

test("provider-isolated admission, shared lease ceiling, foreground recheck, and key-change isolation", async () => {
  const h = createPhaseThreeHarness({
    modelId: "deepseek-flash",
    liveChatReceiveModelId: "gemini-3.5-flash-lite",
    liveChatTranslateEnabled: true,
    liveChatTargetLanguage: "zh-CN",
    apiKey: randomUUID(),
    geminiApiKey: randomUUID()
  });

  // 1. 准入模块迁移历史 DeepSeek pause 且保留有效租约，不污染 Gemini
  let clock = 10000;
  h.sessionData.liveChatCloudAdmissionV1 = {
    leases: [{ id: "existing-lease", tab: 99, room: "room9999999", lease: 25000 }],
    pause: { code: "LIVE_CHAT_CLOUD_BACKOFF", until: 20000 },
    failures: 2
  };
  const admission = h.YTT.LiveChatCloudAdmission.createAdmission({ now: () => clock });
  assert.equal(
    (
      await admission.reserve({
        requestId: "ds-1",
        tabId: 1,
        videoId: "room1111111",
        deadline: 25000,
        provider: "deepseek",
        current: () => true
      })
    ).code,
    "LIVE_CHAT_CLOUD_BACKOFF"
  );
  // Gemini 不受 DeepSeek 退避阻断，且仍看到已有租约（共占 1 个全局槽位）
  const gm1 = await admission.reserve({
    requestId: "gm-1",
    tabId: 1,
    videoId: "room1111111",
    deadline: 25000,
    provider: "gemini",
    current: () => true
  });
  assert.equal(gm1.code, undefined);
  // 此时已有 existing-lease + gm-1 = 2 个全局租约，第 3 个请求（跨 tab/房间）必须被共享上限阻断
  assert.equal(
    (
      await admission.reserve({
        requestId: "gm-2",
        tabId: 2,
        videoId: "room2222222",
        deadline: 25000,
        provider: "gemini",
        current: () => true
      })
    ).code,
    "LIVE_CHAT_CLOUD_BUSY"
  );
  await admission.finish({ requestId: "gm-1", provider: "gemini" }, { ok: true });
  assert.equal(h.sessionData.liveChatCloudAdmissionV1.leases.length, 1);

  // 2. 前台失效或文档证明失败时，绝不发起 Gemini fetch
  const embeddedChat = {
    id: h.extensionId,
    origin: h.youtube,
    url: `${h.youtube}/live_chat?v=abcdefghijk`,
    tab: { id: 1, url: `${h.youtube}/watch?v=abcdefghijk` },
    frameId: 5,
    documentId: "embedded-doc-fg",
    documentLifecycle: "active"
  };
  const s = await h.send({ type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" }, embeddedChat);
  let fetched = 0;
  globalThis.fetch = async () => {
    fetched += 1;
    throw new Error("should not fetch");
  };
  h.setForeground(false);
  const bgAuto = await h.send(
    {
      type: "TRANSLATE_LIVE_CHAT_RECEIVE_BATCH",
      videoId: "abcdefghijk",
      sessionId: s.response.sessionId,
      generation: 1,
      requestId: "req-bg-1",
      source: "auto",
      targetLanguage: "zh-CN",
      deadline: Date.now() + 15000,
      items: [{ id: "m1", text: "Hello" }]
    },
    embeddedChat
  );
  assert.equal(bgAuto.response.code, "TRANSLATION_REQUEST_ABORTED");
  assert.equal(fetched, 0);

  h.setForeground(true);
  h.setVerifyProof({ ok: false });
  const badProof = await h.send(
    {
      type: "TRANSLATE_LIVE_CHAT_RECEIVE_BATCH",
      videoId: "abcdefghijk",
      sessionId: s.response.sessionId,
      generation: 2,
      requestId: "req-bg-2",
      source: "auto",
      targetLanguage: "zh-CN",
      deadline: Date.now() + 15000,
      items: [{ id: "m1", text: "Hello" }]
    },
    embeddedChat
  );
  assert.equal(badProof.response.code, "TRANSLATION_REQUEST_ABORTED");
  assert.equal(fetched, 0);

  // 3. 凭据变更广播隔离：liveChat 为 DeepSeek 时修改 geminiApiKey 不触发直播广播
  await h.chrome.storage.local.set({ liveChatReceiveModelId: "deepseek-flash" });
  h.tabsSent.length = 0;
  await h.chrome.storage.local.set({ geminiApiKey: randomUUID() });
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(
    !h.tabsSent.some((x) => x.message.type === "LIVE_CHAT_TRANSLATION_SETTINGS_CHANGED")
  );
});
