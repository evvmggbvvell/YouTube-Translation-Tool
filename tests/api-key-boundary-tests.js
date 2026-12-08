"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");
const root = __dirname + "/../";
const origin = "chrome-extension://test-extension";
const initialKey = randomUUID();
const replacement = randomUUID();
let listener;
let preventLocalAccess = true;
let localIsolationAttempts = 0;
let fetchCalls = 0;
let reply;

function makeStorage(values = {}, name) {
  return {
    async setAccessLevel(options) {
      assert.deepEqual(options, { accessLevel: "TRUSTED_CONTEXTS" });
      if (name === "local" && ++localIsolationAttempts && preventLocalAccess) {
        throw new Error("Storage isolation failed");
      }
    },
    async get(keys) {
      if (keys && typeof keys === "object" && !Array.isArray(keys)) {
        return Object.fromEntries(
          Object.entries(keys).map(([key, fallback]) => [key, values[key] ?? fallback])
        );
      }
      return Object.fromEntries(
        [keys]
          .flat()
          .filter((key) => Object.hasOwn(values, key))
          .map((key) => [key, structuredClone(values[key])])
      );
    },
    async set(entries) {
      Object.assign(values, structuredClone(entries));
    },
    async remove(key) {
      delete values[key];
    }
  };
}

globalThis.chrome = {
  tabs: {
    onActivated: { addListener() {} },
    onUpdated: { addListener() {} },
    onRemoved: { addListener() {} }
  },
  windows: { onFocusChanged: { addListener() {} } },
  action: { onClicked: { addListener() {} } },
  runtime: {
    id: "test-extension",
    onInstalled: { addListener() {} },
    onStartup: { addListener() {} },
    onMessage: {
      addListener(handler) {
        listener = handler;
      }
    },
    getURL(path) {
      return origin + "/" + path;
    }
  },
  storage: {
    local: makeStorage(
      { enabled: true, modelId: "deepseek-flash", commentComposerModelId: "deepseek-flash" },
      "local"
    ),
    sync: makeStorage({ apiKey: initialKey, bilingual: true }),
    session: makeStorage()
  }
};
globalThis.importScripts = (...files) => {
  for (const file of files) {
    vm.runInThisContext(fs.readFileSync(root + "src/" + file.slice(3), "utf8"));
  }
};
globalThis.fetch = async (url, options) => {
  fetchCalls++;
  assert.equal(options.redirect, "error");
  assert.equal(options.credentials, "omit");
  assert.equal(options.cache, "no-store");
  return reply(url, options);
};
vm.runInThisContext(fs.readFileSync(root + "src/background/service-worker.js", "utf8"));
const messages = YTT.Messages;
const videoId = "fixture0001";
const content = {
  id: chrome.runtime.id,
  tab: { id: 9, url: "https://www.youtube.com/watch?v=" + videoId },
  frameId: 0,
  origin: "https://www.youtube.com",
  url: "https://www.youtube.com/watch?v=" + videoId
};
const settings = { ...content, origin, url: origin + "/src/settings/settings.html" };
const panel = { ...content, origin, frameId: 1, url: origin + "/src/panel/panel.html" };
const comment = {
  type: messages.TRANSLATE_COMMENT,
  targetLanguage: "zh-CN",
  videoId,
  text: "Original comment 👋"
};
function send(message, sender = content) {
  return new Promise((resolve) => {
    if (!listener(message, sender, resolve)) {
      resolve(undefined);
    }
  });
}
function output(data, finishReason = "stop") {
  return Response.json({
    choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(data) } }]
  });
}

(async function () {
  assert.equal((await send(comment)).code, messages.NETWORK_ERROR);
  assert.equal(fetchCalls, 0);
  assert.equal((await chrome.storage.sync.get("apiKey")).apiKey === initialKey, true);
  preventLocalAccess = false;

  assert.deepEqual(await send({ type: messages.API_KEY_STATUS }, settings), {
    ok: true,
    configured: true
  });
  assert(localIsolationAttempts >= 2);
  assert.equal((await chrome.storage.local.get("apiKey")).apiKey === initialKey, true);
  assert.deepEqual(await chrome.storage.sync.get(["apiKey", "bilingual"]), { bilingual: true });
  const runtime = await send({ type: messages.GET_RUNTIME_SETTINGS });
  assert.equal(runtime.settings.apiKeyConfigured, true);
  assert.equal(runtime.settings.enabled, true);
  assert.equal(Object.hasOwn(runtime.settings, "apiKey"), false);
  assert.equal(JSON.stringify(runtime).includes(initialKey), false);

  for (const action of [
    { type: "READ_API_KEY" },
    { type: messages.API_KEY_STATUS },
    { type: messages.SAVE_API_KEY, key: replacement },
    { type: messages.DELETE_API_KEY },
    { type: messages.TEST_API_CONNECTION }
  ]) {
    for (const sender of [
      content,
      panel,
      { ...settings, frameId: 1 },
      { ...settings, id: "external" },
      { ...settings, origin: content.origin }
    ]) {
      assert.equal(await send(action, sender), undefined);
    }
  }
  for (const sender of [
    { ...content, frameId: 1 },
    { ...content, origin: "https://example.com" },
    { ...content, url: "https://www.youtube.com.example.com/watch?v=" + videoId }
  ]) {
    assert.equal(await send(comment, sender), undefined);
  }
  for (const message of [
    { ...comment, url: "https://example.com" },
    { ...comment, headers: { Authorization: replacement } },
    { ...comment, text: "x".repeat(20001) },
    { ...comment, text: "\u0000" },
    { ...comment, videoId: "otherVideo1" }
  ]) {
    assert.equal((await send(message)).code, messages.TRANSLATION_REQUEST_FAILED);
  }
  assert.equal(
    (await send({ ...comment, targetLanguage: "en" })).code,
    messages.TRANSLATION_REQUEST_ABORTED
  );
  assert.equal(
    (await send({ type: messages.SAVE_API_KEY, key: "\r\nbad value" }, settings)).code,
    messages.INVALID_API_KEY
  );
  assert.equal(fetchCalls, 0);
  assert.deepEqual(await send({ type: messages.SAVE_API_KEY, key: replacement }, settings), {
    ok: true,
    configured: true
  });

  reply = (url, options) => {
    assert.equal(url, "https://api.deepseek.com/models");
    assert.equal(options.method, "GET");
    assert.equal(options.headers.Authorization === "Bearer " + replacement, true);
    return Response.json({ data: [{ id: YTT.Constants.DEEPSEEK_MODEL_ID }] });
  };
  assert.deepEqual(await send({ type: messages.TEST_API_CONNECTION }, settings), {
    ok: true,
    code: messages.CONNECTION_OK
  });

  reply = (url, options) => {
    assert.equal(options.headers.Authorization === "Bearer " + replacement, true);
    const body = JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    assert.equal(Object.hasOwn(body, "comment"), true);
    assert.equal(body.comment, comment.text);
    return output({ translation: "评论译文" });
  };
  assert.deepEqual(await send(comment), { ok: true, translation: "评论译文" });
  reply = () => output({ translation: replacement });
  assert.equal((await send(comment)).code, messages.TRANSLATION_JSON_INVALID);
  reply = () => new Response(replacement, { status: 401 });
  assert.deepEqual(await send(comment), { ok: false, code: messages.INVALID_API_KEY, status: 401 });
  reply = () => {
    throw new Error(replacement);
  };
  assert.deepEqual(await send(comment), { ok: false, code: messages.NETWORK_ERROR });

  {
    const originalCache = YTT.TranslationCache;
    const entries = new Map([
      [
        '["comment","v1","deepseek-flash","zh-CN","fixture0001","fixture-reply","Original comment 👋"]',
        "视频旧译文"
      ],
      [
        '["comment","v1","deepseek-flash","zh-CN","post:UgFixture","fixture-reply","Original comment 👋"]',
        "帖子旧译文"
      ]
    ]);
    YTT.TranslationCache = {
      settings: async () => ({ enabled: true, comment: true }),
      generation: () => 0,
      read: async (keys) => new Map(keys.map((key) => [key, entries.get(key)]))
    };
    try {
      const before = fetchCalls;
      const request = { ...comment, commentId: "fixture-reply", text: "  " + comment.text + "  " };
      const postUrl = "https://www.youtube.com/post/UgFixture";
      const postSender = { ...content, url: postUrl, tab: { ...content.tab, url: postUrl } };
      assert.deepEqual(await send(request), { ok: true, translation: "视频旧译文" });
      assert.deepEqual(
        await send({ ...request, videoId: undefined, postId: "UgFixture" }, postSender),
        { ok: true, translation: "帖子旧译文" }
      );
      assert.equal(fetchCalls, before);
    } finally {
      YTT.TranslationCache = originalCache;
    }
  }

  {
    const url = "https://www.youtube.com/post/UgFixture";
    const sender = { ...content, url, tab: { ...content.tab, url } };
    const text = " ⟦YST0⟧ Original post ⟦YST1⟧ ";
    const key = '["post","v1","deepseek-flash","zh-CN"," ⟦YST0⟧ Original post ⟦YST1⟧ "]';
    const correct = "⟦YST0⟧ 帖子译文 ⟦YST1⟧";
    const reordered = "⟦YST1⟧ 顺序错误 ⟦YST0⟧";
    const request = {
      type: messages.TRANSLATE_COMMUNITY_POST,
      routeKey: "post:UgFixture",
      targetLanguage: "zh-CN",
      modelId: "deepseek-flash",
      text
    };
    const { text: sourceText, ...fields } = request;
    const lookup = { ...fields, type: messages.LOOKUP_COMMUNITY_POSTS, texts: [sourceText] };
    const originalCache = YTT.TranslationCache;
    const entries = new Map([[key, correct]]);
    const writes = [];
    YTT.TranslationCache = {
      settings: async () => ({ enabled: true, maxBytes: 10000 }),
      generation: () => 3,
      read: async (keys) => new Map(keys.map((value) => [value, entries.get(value)])),
      write: async ([record], maxBytes, epoch) => {
        writes.push({
          key: record.key,
          value: record.update(entries.get(record.key)),
          maxBytes,
          epoch
        });
        entries.set(record.key, writes.at(-1).value);
      }
    };
    try {
      const before = fetchCalls;
      assert.deepEqual(await send(lookup, sender), { ok: true, translations: [correct] });
      entries.set(key, reordered);
      assert.deepEqual(await send(lookup, sender), { ok: true, translations: [null] });
      assert.equal(fetchCalls, before);
      reply = () => output({ translation: reordered });
      assert.deepEqual(await send(request, sender), {
        ok: false,
        code: messages.TRANSLATION_INCOMPLETE
      });
      assert.deepEqual(writes, []);
      reply = (_url, options) => {
        const { messages: payload } = JSON.parse(options.body);
        assert.match(payload[0].content, /社区帖子正文.*⟦YST0⟧/);
        assert.deepEqual(JSON.parse(payload[1].content), { post: text });
        return output({ translation: correct });
      };
      assert.deepEqual(await send(request, sender), { ok: true, translation: correct });
      assert.deepEqual(writes, [{ key, value: correct, maxBytes: undefined, epoch: 3 }]);
      assert.deepEqual(await send(request, sender), { ok: true, translation: correct });
      assert.equal(fetchCalls, before + 2);
    } finally {
      YTT.TranslationCache = originalCache;
    }
  }

  const draft = { ...comment, type: messages.TRANSLATE_COMMENT_DRAFT, targetLanguage: "fr" };
  const beforeDraft = fetchCalls;
  for (const message of [
    { ...draft, modelId: "openai" },
    { ...draft, targetLanguage: "invalid" },
    { ...draft, videoId: "otherVideo1" },
    { ...draft, text: "x".repeat(YTT.Constants.COMMENT_COMPOSER_TEXT_LIMIT + 1) }
  ]) {
    assert.equal((await send(message)).code, messages.TRANSLATION_REQUEST_FAILED);
  }
  for (const sender of [settings, panel, { ...content, frameId: 1 }]) {
    assert.equal(await send(draft, sender), undefined);
  }
  assert.equal(fetchCalls, beforeDraft);
  reply = () => output({ translation: replacement });
  assert.equal((await send(draft)).code, messages.TRANSLATION_JSON_INVALID);

  const chatFrame = {
    ...content,
    frameId: 1,
    url: "https://www.youtube.com/live_chat?continuation=fixture"
  };
  const chatDraft = {
    type: messages.TRANSLATE_CHAT_DRAFT,
    text: "加油 @Kai 😊",
    targetLanguage: "ja",
    videoId
  };
  const beforeChat = fetchCalls;
  for (const sender of [
    content,
    settings,
    panel,
    { ...chatFrame, origin: "https://example.com" },
    { ...chatFrame, url: "https://www.youtube.com/live_chat_replay" },
    { ...chatFrame, url: "https://www.youtube.com/live_chat?v=otherVideo1" },
    { ...chatFrame, tab: { ...content.tab, url: "https://www.youtube.com/" } }
  ]) {
    assert.equal(await send(chatDraft, sender), undefined);
  }
  for (const message of [
    comment,
    draft,
    { type: messages.API_KEY_STATUS },
    { ...chatDraft, targetLanguage: "invalid" },
    { ...chatDraft, videoId: "otherVideo1" },
    { ...chatDraft, modelId: "other" },
    { ...chatDraft, headers: { Authorization: replacement } }
  ]) {
    assert.equal(await send(message, chatFrame), undefined);
  }
  assert.equal(fetchCalls, beforeChat);
  reply = (url, options) => {
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer " + replacement);
    const { model, messages: payload } = JSON.parse(options.body);
    assert.equal(model, YTT.Constants.DEEPSEEK_MODEL_ID);
    assert.match(payload[0].content, /直播聊天消息.*日本語.*@提及/);
    assert.deepEqual(JSON.parse(payload[1].content), { chat: chatDraft.text });
    return output({ translation: "頑張れ @Kai 😊" });
  };
  assert.deepEqual(await send(chatDraft, chatFrame), { ok: true, translation: "頑張れ @Kai 😊" });

  assert.equal(
    YTT.ComposerDraft.resolveEngine("openai", "deepseek-flash"),
    YTT.Constants.CHROME_LOCAL_MODEL_ID
  );
  await chrome.storage.local.set({ commentComposerModelId: "deepseek-flash" });
  for (const [message, sender, field, prompt] of [
    [draft, content, "comment", /评论.*Français.*可直接发布/],
    [chatDraft, chatFrame, "chat", /直播聊天消息.*日本語.*@提及/]
  ]) {
    const translation = "  First line\nSecond line  ";
    reply = (_url, options) => {
      const { model, messages: payload } = JSON.parse(options.body);
      assert.equal(model, "deepseek-flash");
      assert.match(payload[0].content, prompt);
      assert.deepEqual(JSON.parse(payload[1].content), { [field]: message.text });
      return output({ translation });
    };
    assert.deepEqual(await send(message, sender), { ok: true, translation });
    for (const [fixture, code] of [
      [() => output({ translation: "bad\u0000text" }), messages.TRANSLATION_INCOMPLETE],
      [() => output({ translation }, "length"), messages.TRANSLATION_OUTPUT_TRUNCATED],
      [() => new Response("", { status: 503 }), messages.SERVICE_UNAVAILABLE]
    ]) {
      reply = fixture;
      assert.equal((await send(message, sender)).code, code);
    }

    const scheduleTimeout = globalThis.setTimeout;
    let expire;
    try {
      globalThis.setTimeout = (callback, delay, ...args) => {
        if (delay === YTT.Constants.API_TIMEOUT_MS) {
          expire = callback;
        }
        return scheduleTimeout(callback, delay, ...args);
      };
      reply = (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          expire();
        });
      assert.deepEqual(await send(message, sender), {
        ok: false,
        code: messages.TRANSLATION_TIMEOUT
      });
    } finally {
      globalThis.setTimeout = scheduleTimeout;
    }
  }
  await chrome.storage.local.remove("commentComposerModelId");

  const subtitle = {
    type: messages.TRANSLATE_SUBTITLE_BATCH,
    requestId: "request-1",
    sessionId: "session-1",
    generation: 1,
    videoId,
    itemsToTranslate: [{ id: "cue-000001", text: "Source" }]
  };
  const before = fetchCalls;
  assert.equal(
    (await send({ ...subtitle, contextBefore: [null] })).code,
    messages.TRANSLATION_REQUEST_FAILED
  );
  assert.equal(
    (
      await send({
        ...subtitle,
        itemsToTranslate: [{ ...subtitle.itemsToTranslate[0], url: "https://example.com" }]
      })
    ).code,
    messages.TRANSLATION_REQUEST_FAILED
  );
  assert.equal(fetchCalls, before);
  reply = () =>
    output({ translations: [{ id: "cue-000001", translatedText: "字幕译文" }] }, replacement);
  assert.equal((await send(subtitle)).code, messages.TRANSLATION_JSON_INVALID);
  assert.equal(JSON.stringify(await getLogs(content.tab.id)).includes(replacement), false);

  const chapter = {
    type: messages.TRANSLATE_CHAPTER_TITLES,
    videoId,
    targetLanguage: "zh-CN",
    modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
    itemsToTranslate: [{ id: "chapter-0", text: "Introduction" }]
  };
  const chapterTab = { ...content, tab: { ...content.tab, id: 19 } };
  const beforeChapter = fetchCalls;
  for (const message of [
    { ...chapter, targetLanguage: undefined },
    { ...chapter, modelId: undefined },
    { ...chapter, itemsToTranslate: [chapter.itemsToTranslate[0], chapter.itemsToTranslate[0]] },
    {
      ...chapter,
      itemsToTranslate: Array.from({ length: 13 }, (_, index) => ({
        id: "chapter-" + index,
        text: "Part"
      }))
    },
    {
      ...chapter,
      itemsToTranslate: Array.from({ length: 5 }, (_, index) => ({
        id: "chapter-" + index,
        text: "x".repeat(481)
      }))
    },
    { ...chapter, videoId: "otherVideo1" },
    { ...chapter, targetLanguage: "ja" },
    { ...chapter, modelId: "wrong-model" },
    { ...chapter, itemsToTranslate: [{ id: "title-0", text: "Introduction" }] },
    { ...chapter, itemsToTranslate: [{ ...chapter.itemsToTranslate[0], url: content.url }] }
  ]) {
    assert.equal((await send(message, chapterTab)).code, messages.TRANSLATION_REQUEST_FAILED);
  }
  assert.equal(await send(chapter, { ...chapterTab, frameId: 1 }), undefined);
  assert.equal(fetchCalls, beforeChapter);
  const originalCache = YTT.TranslationCache;
  const cacheEntries = new Map();
  YTT.TranslationCache = {
    settings: async () => ({ enabled: true, title: true, maxBytes: 10000 }),
    generation: () => 0,
    read: async (keys) => new Map(keys.map((key) => [key, cacheEntries.get(key)])),
    write: async (records) => {
      for (const { key, update } of records) {
        cacheEntries.set(key, update());
      }
    }
  };
  try {
    reply = (_url, options) => {
      const payload = JSON.parse(options.body).messages;
      assert.match(payload[0].content, /YouTube 视频章节标题/);
      assert.deepEqual(JSON.parse(payload[1].content).itemsToTranslate, chapter.itemsToTranslate);
      return output({ translations: [{ id: "chapter-0", translatedText: "介绍" }] });
    };
    const [first, shared] = await Promise.all([
      send(chapter, chapterTab),
      send(chapter, chapterTab)
    ]);
    assert.deepEqual(first.data, shared.data);
    assert.deepEqual((await send(chapter, chapterTab)).cachedIds, ["chapter-0"]);
    assert.equal(fetchCalls, beforeChapter + 1);
    assert.deepEqual(JSON.parse([...cacheEntries.keys()][0]), [
      "chapter-title",
      YTT.Constants.CHAPTER_PROMPT_VERSION,
      chapter.modelId,
      chapter.targetLanguage,
      ["video", videoId],
      "Introduction"
    ]);

    // 章节沿用标题的部分成功规则，只缓存有效子集。
    const partialChapter = {
      ...chapter,
      itemsToTranslate: [
        { id: "chapter-1", text: "First part" },
        { id: "chapter-2", text: "Second part" }
      ]
    };
    reply = () =>
      output({
        translations: [
          { id: "chapter-2", translatedText: "  第二部分  " },
          { id: "chapter-1", translatedText: "重复一" },
          { id: "chapter-1", translatedText: "重复二" },
          { id: "chapter-999", translatedText: "陌生" }
        ]
      });
    const partial = await send(partialChapter, chapterTab);
    assert.equal(partial.ok, true);
    assert.deepEqual(partial.data.translations, [{ id: "chapter-2", translatedText: "第二部分" }]);
    assert.equal(cacheEntries.size, 2);

    const videoKey = JSON.stringify([
      "title",
      YTT.Constants.TITLE_PROMPT_VERSION,
      "deepseek-flash",
      "zh-CN",
      ["video", "fixture0001"],
      "Video"
    ]);
    const playlistKey = JSON.stringify([
      "title",
      YTT.Constants.TITLE_PROMPT_VERSION,
      "deepseek-flash",
      "zh-CN",
      ["playlist", "PLfixture"],
      "Playlist"
    ]);
    cacheEntries.set(videoKey, "旧视频标题");
    const video = { id: "title-0", videoId, playlistId: "PLfixture", text: "Video" };
    const playlist = { id: "title-1", playlistId: "PLfixture", text: "Playlist" };
    const duplicate = { id: "title-2", videoId, text: "Duplicate" };
    const titleRequest = {
      type: messages.TRANSLATE_VIDEO_TITLES,
      itemsToTranslate: [video, playlist, duplicate]
    };
    const lookup = { ...titleRequest, type: messages.LOOKUP_VIDEO_TITLES };
    const beforeTitles = fetchCalls;
    for (const request of [titleRequest, lookup]) {
      assert.equal(
        (await send({ ...request, itemsToTranslate: [video, { ...playlist, id: video.id }] })).code,
        messages.TRANSLATION_REQUEST_FAILED
      );
    }
    assert.deepEqual(await send(lookup), {
      ok: true,
      data: { translations: [{ id: video.id, translatedText: "旧视频标题" }] }
    });
    assert.equal(fetchCalls, beforeTitles);
    reply = (_url, options) => {
      const payload = JSON.parse(options.body).messages;
      assert.match(payload[0].content, /YouTube 视频标题翻译器/);
      assert.deepEqual(JSON.parse(payload[1].content).itemsToTranslate, [
        { id: playlist.id, text: playlist.text },
        { id: duplicate.id, text: duplicate.text }
      ]);
      return output({
        translations: [
          { id: duplicate.id, translation: "排除" },
          { id: playlist.id, translation: "  播放列表译文  " },
          { id: duplicate.id, translation: "同 ID 排除" },
          { id: "title-999", translation: "陌生 ID 排除" }
        ]
      });
    };
    const translations = [
      { id: video.id, translatedText: "旧视频标题" },
      { id: playlist.id, translatedText: "播放列表译文" }
    ];
    const titleResult = await send(titleRequest);
    assert.equal(typeof titleResult.requestId, "string");
    assert.ok(titleResult.requestId.length > 0);
    assert.deepEqual(titleResult, {
      ok: true,
      data: { translations },
      finishReason: "stop",
      cachedIds: [video.id],
      invalidIds: [duplicate.id],
      requestId: titleResult.requestId,
      invalidDetails: [
        {
          id: duplicate.id,
          submitted: true,
          received: true,
          modelStatus: "",
          reasonCode: "DUPLICATE_ID",
          hasNonEmptyText: true,
          sameAsOriginal: false,
          hasLegacyField: false,
          modelText: "同 ID 排除"
        }
      ]
    });
    assert.equal(cacheEntries.get(playlistKey), "播放列表译文");
    assert.deepEqual(await send(lookup), { ok: true, data: { translations } });
    assert.equal(fetchCalls, beforeTitles + 1);
  } finally {
    YTT.TranslationCache = originalCache;
  }

  await chrome.storage.local.set({ commentComposerModelId: "deepseek-flash" });
  await chrome.storage.session.set({
    [deepSeekBudgetKey]: { tabs: { [content.tab.id]: { tokens: 0, at: Date.now() } } }
  });
  assert.equal((await send(comment)).code, messages.RATE_LIMITED);
  assert.equal((await send(draft)).code, messages.RATE_LIMITED);
  await chrome.storage.session.remove(deepSeekBudgetKey);
  let requestSignal;
  reply = (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      requestSignal = signal;
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  const pending = send(comment);
  while (!requestSignal) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.deepEqual(await send({ type: messages.DELETE_API_KEY }, settings), {
    ok: true,
    configured: false
  });
  assert.equal((await pending).code, messages.TRANSLATION_REQUEST_ABORTED);
  const afterDelete = fetchCalls;
  assert.equal((await send(comment)).code, messages.EMPTY_API_KEY);
  assert.equal((await send(draft)).code, messages.EMPTY_API_KEY);
  assert.equal((await send(subtitle)).code, messages.EMPTY_API_KEY);
  assert.equal(fetchCalls, afterDelete);
  await chrome.storage.sync.set({ apiKey: initialKey });
  storageReady = null;
  assert.equal((await send({ type: messages.API_KEY_STATUS }, settings)).configured, false);
  assert.deepEqual(await chrome.storage.sync.get("apiKey"), {});

  const fakeHeader = "Authorization: Bearer " + replacement;
  assert.equal(
    YTT.Logger.sanitizeLogEntry({ message: fakeHeader }).message,
    "Authorization: [REDACTED]"
  );
  console.log("API key boundary, migration, rate limit, and revocation tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
