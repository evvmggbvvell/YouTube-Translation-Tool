"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const background = join(__dirname, "../src/background");
const listeners = [];
const installedListeners = [];
const startupListeners = [];
let browserLanguage = "en";
let toolbarClick;
let tabUpdated;
let tabRemoved;
const sessionValues = new Map();
const extension = "chrome-extension://routing-fixture";
const youtube = "https://www.youtube.com";
const values = { cacheEnabled: false };
const local = {
  async setAccessLevel() {},
  async get(keys) {
    if (Array.isArray(keys) || typeof keys === "string") {
      return Object.fromEntries(
        [keys]
          .flat()
          .filter((key) => Object.hasOwn(values, key))
          .map((key) => [key, values[key]])
      );
    }
    return Object.fromEntries(
      Object.entries(keys).map(([key, fallback]) => [key, values[key] ?? fallback])
    );
  },
  async set(entries) {
    Object.assign(values, entries);
  },
  async remove(keys) {
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      delete values[key];
    }
  }
};
globalThis.chrome = {
  tabs: {
    onActivated: { addListener() {} },
    onUpdated: { addListener: (listener) => (tabUpdated = listener) },
    onRemoved: { addListener: (listener) => (tabRemoved = listener) }
  },
  windows: { onFocusChanged: { addListener() {} } },
  action: { onClicked: { addListener: (listener) => (toolbarClick = listener) } },
  i18n: { getUILanguage: () => browserLanguage },
  runtime: {
    id: "routing-fixture",
    getManifest: () => require("../manifest.json"),
    getURL: (path) => extension + "/" + path,
    onMessage: { addListener: (listener) => listeners.push(listener) },
    onInstalled: { addListener: (listener) => installedListeners.push(listener) },
    onStartup: { addListener: (listener) => startupListeners.push(listener) }
  },
  storage: {
    local,
    session: {
      async get(key) {
        return { [key]: sessionValues.get(key) };
      },
      async set(entries) {
        for (const [key, value] of Object.entries(entries)) {
          sessionValues.set(key, value);
        }
      },
      async remove(key) {
        sessionValues.delete(key);
      }
    }
  }
};
globalThis.importScripts = (...files) => {
  for (const file of files) {
    const path = join(background, file);
    vm.runInThisContext(readFileSync(path, "utf8"), { filename: path });
  }
};
importScripts("service-worker.js");
assert.equal(listeners.length, 1);

const videoId = "fixture0001";
const watch = youtube + "/watch?v=" + videoId;
const page = {
  id: chrome.runtime.id,
  origin: youtube,
  url: watch,
  tab: { id: 7, url: watch },
  frameId: 0
};
const settings = { ...page, origin: extension, url: extension + "/src/settings/settings.html" };
const legacySettings = {
  ...page,
  origin: extension,
  url: extension + "/src/settings/legacy-settings.html"
};
const resetButtonPosition = { type: "RESET_PAGE_TRANSLATION_BUTTON_POSITION" };
const panel = { ...page, origin: extension, url: extension + "/src/panel/panel.html", frameId: 1 };
const chat = { ...page, url: youtube + "/live_chat?continuation=fixture", frameId: 2 };
const chatUrl = youtube + "/live_chat?v=" + videoId;
const popout = { ...page, url: chatUrl, tab: { ...page.tab, url: chatUrl } };
const keyStatus = { type: "API_KEY_STATUS" };
const panelTab = { type: "GET_PANEL_TAB" };
const runtime = { type: "GET_RUNTIME_SETTINGS" };
const youtubeInterface = { type: "GET_YOUTUBE_INTERFACE_SETTINGS" };
const chatLanguage = { type: "GET_CHAT_COMPOSER_LANGUAGE" };
const lookupPost = {
  type: "LOOKUP_COMMUNITY_POSTS",
  texts: ["Fixture post"],
  targetLanguage: "zh-CN",
  modelId: "chrome-local-translator",
  routeKey: "post:fixture"
};
const invalid = { ok: false, code: "TRANSLATION_REQUEST_FAILED" };
const unknown = { ok: false, code: "UNKNOWN_ERROR" };
const runtimeReply = {
  ok: true,
  settings: {
    enabled: true,
    tokenSaving: true,
    bilingual: false,
    modelId: "chrome-local-translator",
    targetLanguage: "zh-CN",
    autoDimPageTranslationButton: false,
    uiLanguage: "zh-CN",
    apiKeyConfigured: false
  }
};
const tick = () => new Promise(setImmediate);

function dispatch(message, sender) {
  const responses = [];
  const { promise: reply, resolve } = Promise.withResolvers();
  const keepOpen = listeners[0](message, sender, (value) => {
    responses.push(value);
    resolve(value);
  });
  return { keepOpen, responses, reply };
}

async function answered(message, sender, expected) {
  const result = dispatch(message, sender);
  assert.equal(result.keepOpen, true, message.type);
  assert.deepEqual(result.responses, [], message.type);
  assert.deepEqual(await result.reply, expected, message.type);
  await tick();
  assert.deepEqual(result.responses, [expected], message.type);
}

async function ignored(message, sender) {
  const result = dispatch(message, sender);
  assert.equal(result.keepOpen, false, message?.type);
  await tick();
  assert.deepEqual(result.responses, [], message?.type);
}

test("miniplayer subtitle reads and batches require a current, document-bound playback identity", async () => {
  const miniUrl = youtube + "/@fixture";
  const mini = {
    ...page,
    documentLifecycle: "active",
    documentId: "mini-document-7",
    tab: { id: page.tab.id, url: miniUrl, active: false }
  };
  const next = "fixture0002";
  const context = {
    route: "/@fixture",
    videoId,
    revision: 1,
    sessionId: "mini-session",
    generation: 2
  };
  let latestUrl = miniUrl;
  let verify = () => context;
  let queries = 0;
  let timedText = 0;
  let providerCalls = 0;
  const { get, sendMessage } = chrome.tabs;
  const network = globalThis.fetch;
  const previousKey = values.apiKey;
  chrome.tabs.get = async () => ({ url: latestUrl, active: false });
  chrome.tabs.sendMessage = async (tabId, message, address) => {
    assert.equal(tabId, mini.tab.id);
    assert.equal(message.type, "GET_MINIPLAYER_SUBTITLE_CONTEXT");
    assert.equal(message.route, context.route);
    assert.deepEqual(address, { documentId: mini.documentId });
    queries++;
    return verify(message);
  };
  const simulatedTranslation = () =>
    Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({
              translations: [{ id: "cue-000001", translatedText: "字幕译文" }]
            })
          }
        }
      ]
    });
  let translate = simulatedTranslation;
  globalThis.fetch = async (url) => {
    if (new URL(url).pathname === "/api/timedtext") {
      timedText++;
      return new Response("fixture captions");
    }
    providerCalls++;
    return translate();
  };
  const previousModelId = values.modelId;
  values.apiKey = randomUUID();
  values.modelId = YTT.Constants.DEEPSEEK_MODEL_ID;
  const caption = {
    type: "FETCH_YOUTUBE_CAPTIONS",
    captionUrl: youtube + "/api/timedtext?v=" + videoId + "&lang=ja",
    videoId
  };
  const call = (message) => dispatch(message, mini).reply;
  const descriptor = {
    videoId,
    trackKey: "ja",
    captionHash: "caption-fixture",
    sourceLanguage: "ja",
    modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
    targetLanguage: "zh-CN",
    parserVersion: YTT.Constants.PARSER_VERSION,
    promptVersion: YTT.Constants.PROMPT_VERSION
  };
  const batch = (requestId) => ({
    type: "TRANSLATE_SUBTITLE_BATCH",
    requestId,
    sessionId: context.sessionId,
    generation: context.generation,
    videoId,
    descriptor,
    sourceLanguage: "ja",
    targetLanguage: "zh-CN",
    itemsToTranslate: [{ id: "cue-000001", text: "日本語の字幕" }]
  });
  try {
    await answered(caption, { ...mini, documentLifecycle: "cached" }, invalid);
    await answered(caption, { ...mini, documentId: "" }, invalid);
    await ignored(caption, { ...mini, frameId: 1 });
    assert.deepEqual(
      await call({ ...caption, captionUrl: caption.captionUrl + "&v=" + next }),
      invalid
    );
    assert.deepEqual(
      await call({ ...caption, captionUrl: "https://example.com/api/timedtext?v=" + videoId }),
      invalid
    );
    assert.deepEqual(await call({ ...caption, route: context.route }), invalid);
    assert.deepEqual(
      await call({ type: "EXTERNAL_SUBTITLE_UPDATE", videoId, visible: false }),
      invalid
    );
    assert.deepEqual(await call({ type: "EXTERNAL_SUBTITLE_REMOVE", videoId }), invalid);
    assert.deepEqual(await call({ type: "CACHE_DELETE_CURRENT", descriptor }), invalid);
    assert.deepEqual(await call({ type: "TRANSLATE_CHAPTER_TITLES", videoId }), invalid);
    assert.deepEqual(
      await call({
        type: "CACHE_MERGE",
        descriptor,
        translations: { "cue-000001": "untrusted write" },
        captionData: {}
      }),
      invalid
    );
    assert.equal(queries, 0);

    assert.equal((await call(caption)).body, "fixture captions");
    assert.equal(timedText, 1);
    assert.equal(queries, 2);
    verify = () => ({ ...context, videoId: next });
    assert.deepEqual(await call(caption), invalid);
    assert.equal(timedText, 1);
    verify = () => ({ ...context, revision: ++queries });
    assert.deepEqual(
      await call(caption),
      invalid,
      "discard a reply after same-route context changes"
    );
    verify = () => context;
    assert.equal((await call(batch("request-first"))).ok, true);
    assert.equal(providerCalls, 1);

    const missing = Promise.withResolvers();
    verify = () => missing.promise;
    const pending = call(batch("request-cancel"));
    assert.deepEqual(
      await call({
        type: "CANCEL_TRANSLATION_REQUEST",
        requestId: "request-cancel",
        sessionId: context.sessionId
      }),
      { ok: true }
    );
    missing.resolve(context);
    assert.equal((await pending).code, "TRANSLATION_REQUEST_ABORTED");
    assert.equal(providerCalls, 1, "cancellation during authorization prevents provider dispatch");

    const query = Promise.withResolvers();
    verify = () => query.promise;
    const navigating = call(caption);
    latestUrl = youtube + "/feed/subscriptions";
    tabUpdated(mini.tab.id, { url: latestUrl }, { url: latestUrl });
    query.resolve(context);
    assert.deepEqual(await navigating, invalid);
    assert.equal(timedText, 2, "a route change during authorization prevents native fetch");

    latestUrl = miniUrl;
    verify = () => context;
    const model = Promise.withResolvers();
    const dispatched = Promise.withResolvers();
    translate = () => {
      dispatched.resolve();
      return model.promise;
    };
    const inFlight = call(batch("request-old-generation"));
    await dispatched.promise;
    verify = () => ({ ...context, generation: context.generation + 1 });
    model.resolve(simulatedTranslation());
    assert.equal((await inFlight).code, "TRANSLATION_REQUEST_ABORTED");
    verify = () => null;
    assert.deepEqual(
      await call(caption),
      invalid,
      "closed player fails even with an unchanged route"
    );
  } finally {
    chrome.tabs.get = get;
    chrome.tabs.sendMessage = sendMessage;
    globalThis.fetch = network;
    if (previousKey === undefined) {
      delete values.apiKey;
    } else {
      values.apiKey = previousKey;
    }
    if (previousModelId === undefined) {
      delete values.modelId;
    } else {
      values.modelId = previousModelId;
    }
  }
});

test("settings, panel, embedded chat and YouTube senders keep distinct permissions", async () => {
  await answered(keyStatus, settings, { ok: true, configured: false });
  await answered(keyStatus, legacySettings, { ok: true, configured: false });
  await answered(resetButtonPosition, settings, { ok: true });
  await answered(resetButtonPosition, legacySettings, { ok: true });
  await answered(panelTab, panel, { ok: true, tabId: 7 });
  await answered(runtime, panel, runtimeReply);
  await answered(runtime, page, runtimeReply);
  await answered(chatLanguage, chat, {
    ok: true,
    enabled: true,
    targetLanguage: "en",
    uiLanguage: "zh-CN",
    engine: "chrome-local-translator"
  });
  await answered(chatLanguage, popout, {
    ok: true,
    enabled: true,
    targetLanguage: "en",
    uiLanguage: "zh-CN",
    engine: "chrome-local-translator"
  });
  await answered(runtime, popout, runtimeReply);
  for (const [message, sender] of [
    [keyStatus, page],
    [keyStatus, chat],
    [keyStatus, panel],
    [keyStatus, { ...settings, frameId: 1 }],
    [keyStatus, { ...legacySettings, frameId: 1 }],
    [keyStatus, { ...settings, url: settings.url + "?foo=1" }],
    [keyStatus, { ...settings, id: "other-extension" }],
    [resetButtonPosition, page],
    [resetButtonPosition, panel],
    [resetButtonPosition, chat],
    [runtime, settings],
    [runtime, chat],
    [runtime, { ...page, frameId: 1 }],
    [runtime, { ...page, origin: "https://example.org" }],
    [runtime, { ...page, tab: { id: 7, url: "https://example.org" } }],
    [panelTab, page],
    [panelTab, { ...panel, tab: { id: 7, url: "https://example.org" } }],
    [chatLanguage, page],
    [chatLanguage, { ...chat, url: youtube + "/live_chat_replay" }],
    [chatLanguage, { ...chat, url: chatUrl + "-other" }],
    [chatLanguage, { ...chat, tab: { id: 7, url: youtube + "/" } }],
    [chatLanguage, { ...popout, tab: { id: 7, url: watch } }]
  ]) {
    await ignored(message, sender);
  }
});

test("unknown, invalid and stale requests preserve silence or their original error", async () => {
  await ignored(null, page);
  await ignored({ type: 1 }, page);
  await ignored({ type: "constructor" }, page);
  await ignored(runtime, undefined);
  await ignored({ ...keyStatus, extra: true }, settings);
  await ignored({ ...chatLanguage, extra: true }, chat);
  await answered({ ...runtime, extra: true }, page, invalid);
  await answered({ type: "SAVE_API_KEY", key: "" }, settings, {
    ok: false,
    code: "INVALID_API_KEY"
  });
  await answered(
    { type: "CACHE_GET_CAPTIONS", videoId: "otherVideo1", trackKey: "en" },
    page,
    invalid
  );
  await answered(lookupPost, page, invalid);
  // SPA 导航后 sender.url 仍可能指向旧播放页，权限使用当前 tab.url。
  const postPage = { ...page, tab: { id: 7, url: youtube + "/post/fixture" } };
  await answered(lookupPost, postPage, { ok: true, translations: [null] });
  await answered({ ...lookupPost, routeKey: "post:other" }, postPage, invalid);
});

test("history and downloads title lookup use the current top-level YouTube route", async () => {
  const lookup = {
    type: "LOOKUP_VIDEO_TITLES",
    itemsToTranslate: [{ id: "title-0", text: "Watched video", videoId }],
    targetLanguage: "zh-CN"
  };
  const senderFor = (path) => ({ ...page, tab: { id: page.tab.id, url: youtube + path } });
  for (const [path, pageType] of [
    ["/feed/history", "history"],
    ["/feed/history/?chip=videos", "history"],
    ["/feed/downloads", "downloads"],
    ["/feed/downloads/?list=PPSV", "downloads"]
  ]) {
    assert.equal(YTT.Utils.videoTitleRoute(new URL(youtube + path))?.pageType, pageType);
    const sender = senderFor(path);
    await answered(lookup, sender, { ok: true, data: { translations: [] } });
    await answered(
      { ...lookup, itemsToTranslate: [{ ...lookup.itemsToTranslate[0], videoId: "invalid/id" }] },
      sender,
      invalid
    );
    await ignored(lookup, { ...sender, frameId: 1 });
  }
  for (const path of [
    "/feed/history-other",
    "/feed/history/videos",
    "/feed/downloads-other",
    "/feed/downloads/videos",
    "/results/extra",
    "/shorts/fixture0002"
  ]) {
    assert.equal(YTT.Utils.videoTitleRoute(new URL(youtube + path)), null);
    await answered(lookup, senderFor(path), invalid);
  }
});

test("Shorts authorizes only current-video comments, description, and single-title messages", async () => {
  const short = `${youtube}/shorts/${videoId}`;
  const shortsPage = { ...page, tab: { ...page.tab, url: short + "/?feature=share" } };
  const comment = {
    type: "TRANSLATE_COMMENT",
    videoId,
    commentId: "comment-fixture",
    text: "Fixture comment",
    targetLanguage: "fr"
  };
  const reachedHandler = { ok: false, code: "TRANSLATION_REQUEST_ABORTED" };
  await answered(comment, shortsPage, reachedHandler);
  await answered(comment, page, reachedHandler);
  const postPage = { ...page, tab: { ...page.tab, url: youtube + "/post/fixture" } };
  await answered({ ...comment, videoId: null, postId: "fixture" }, postPage, reachedHandler);
  for (const url of [
    youtube + "/shorts/",
    youtube + "/shorts/too-short",
    short + "/extra",
    youtube + "/shorts/fixture0002",
    youtube + "/shorts/fixture0002?v=" + videoId
  ]) {
    await answered(comment, { ...shortsPage, tab: { ...page.tab, url } }, invalid);
  }
  await ignored(comment, { ...shortsPage, frameId: 1 });
  await answered({ ...comment, postId: "fixture" }, shortsPage, invalid);
  await answered({ ...comment, commentId: "!" }, shortsPage, invalid);
  await answered({ ...comment, extra: true }, shortsPage, invalid);
  await answered(
    { type: "TRANSLATE_COMMENT_DRAFT", videoId, text: comment.text, targetLanguage: "fr" },
    shortsPage,
    invalid
  );
  await answered({ type: "FETCH_YOUTUBE_CAPTIONS", videoId }, shortsPage, invalid);

  // Shorts 说明设置与当前视频说明查询/翻译授权，及非法身份拒绝
  await answered({ type: "GET_VIDEO_DESCRIPTION_SETTINGS" }, shortsPage, {
    enabled: true,
    modelId: YTT.Constants.CHROME_LOCAL_MODEL_ID,
    targetLanguage: "zh-CN"
  });
  await answered(
    { type: "GET_VIDEO_DESCRIPTION_SETTINGS" },
    { ...shortsPage, tab: { ...page.tab, url: youtube + "/shorts/" } },
    invalid
  );
  await ignored({ type: "GET_VIDEO_DESCRIPTION_SETTINGS" }, { ...shortsPage, frameId: 1 });
  const shortsDescLookup = {
    type: "LOOKUP_VIDEO_DESCRIPTION",
    videoId,
    source: JSON.stringify([["Fixture Shorts body", null]]),
    parts: ["Fixture Shorts body"],
    modelId: YTT.Constants.CHROME_LOCAL_MODEL_ID,
    targetLanguage: "zh-CN"
  };
  await answered(shortsDescLookup, shortsPage, { ok: true, translations: null });
  await answered(
    { ...shortsDescLookup, videoId: "fixture0002" },
    shortsPage,
    invalid
  );
  await answered(
    { ...shortsDescLookup, preview: true },
    shortsPage,
    { ok: true, translations: null }
  );
  await answered(
    { ...shortsDescLookup, preview: true, videoId: "fixture0002" },
    shortsPage,
    invalid
  );
  await answered(
    { ...shortsDescLookup, preview: true },
    page,
    { ok: true, translations: null }
  );
  await answered(
    { ...shortsDescLookup, preview: true, videoId: "fixture0002" },
    page,
    invalid
  );
  await answered(
    { ...shortsDescLookup, preview: false },
    page,
    invalid
  );
  await answered(
    { ...shortsDescLookup, type: "TRANSLATE_VIDEO_DESCRIPTION" },
    shortsPage,
    invalid
  );
  values.modelId = YTT.Constants.DEEPSEEK_MODEL_ID;
  try {
    await answered(
      {
        ...shortsDescLookup,
        modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
        type: "TRANSLATE_VIDEO_DESCRIPTION",
        requestId: "shorts-desc-req"
      },
      shortsPage,
      { ok: false, code: "EMPTY_API_KEY", retryable: false }
    );
  } finally {
    delete values.modelId;
  }

  // Shorts 单条当前视频标题查询授权，禁止批量、跨视频或播放列表
  await answered({ type: "LOOKUP_VIDEO_TITLES" }, shortsPage, invalid);
  const shortsTitleLookup = {
    type: "LOOKUP_VIDEO_TITLES",
    modelId: YTT.Constants.CHROME_LOCAL_MODEL_ID,
    targetLanguage: "zh-CN",
    itemsToTranslate: [{ id: "title-0", text: "Fixture Short Title", videoId }]
  };
  await answered(shortsTitleLookup, shortsPage, { ok: true, data: { translations: [] } });
  await answered(
    {
      ...shortsTitleLookup,
      itemsToTranslate: [{ id: "title-0", text: "Other", videoId: "fixture0002" }]
    },
    shortsPage,
    invalid
  );
  await answered(
    {
      ...shortsTitleLookup,
      itemsToTranslate: [
        { id: "title-0", text: "A", videoId },
        { id: "title-1", text: "B", videoId }
      ]
    },
    shortsPage,
    invalid
  );
  await answered(
    {
      ...shortsTitleLookup,
      itemsToTranslate: [{ id: "title-0", text: "A", videoId, playlistId: "PL123" }]
    },
    shortsPage,
    invalid
  );
  await answered(
    { ...shortsTitleLookup, type: "TRANSLATE_VIDEO_TITLES" },
    { ...shortsPage, tab: { ...page.tab, url: youtube + "/shorts/too-short" } },
    invalid
  );

  assert.equal(YTT.Utils.commentRoute(new URL(short)), null);
  assert.equal(
    YTT.Utils.commentRoute(new URL(short), { includeShorts: true }).key,
    YTT.Utils.commentRoute(new URL(watch)).key
  );
});

test("comment reading uses the global language without changing the draft language", async () => {
  const snapshot = { ...values };
  const get = { type: "GET_COMMENT_SETTINGS" };
  const expected = {
    modelId: YTT.Constants.CHROME_LOCAL_MODEL_ID,
    commentTargetLanguage: "fr",
    commentBatchSize: YTT.Constants.DEFAULT_COMMENT_SETTINGS.commentBatchSize,
    commentDisplayMode: "replace",
    hideNativeCommentTranslation: true
  };
  try {
    Object.assign(values, {
      targetLanguage: "fr",
      commentTargetLanguage: "ja",
      commentComposerTargetLanguage: "ko"
    });
    for (const path of ["/watch?v=" + videoId, "/shorts/" + videoId, "/post/fixture"]) {
      const url = youtube + path;
      await answered(
        get,
        { ...page, url, tab: { ...page.tab, url } },
        {
          ok: true,
          settings: expected
        }
      );
    }
    await answered(
      {
        type: "TRANSLATE_COMMENT",
        videoId,
        text: "Fixture comment",
        targetLanguage: "ja"
      },
      page,
      { ok: false, code: "TRANSLATION_REQUEST_ABORTED" }
    );
    values.commentTargetLanguage = "en";
    await answered(get, page, { ok: true, settings: expected });
    const draft = await dispatch({ type: "GET_COMMENT_COMPOSER_LANGUAGE" }, page).reply;
    assert.equal(draft.targetLanguage, "ko");
    values.targetLanguage = "invalid";
    await answered(get, page, {
      ok: true,
      settings: { ...expected, commentTargetLanguage: YTT.Constants.TARGET_LANGUAGE }
    });
  } finally {
    for (const key of Object.keys(values)) delete values[key];
    Object.assign(values, snapshot);
  }
});

test("YouTube interface settings expose only strict booleans to top-level YouTube", async () => {
  const home = { ...page, url: youtube + "/", tab: { id: 7, url: youtube + "/" } };
  const reply = (hideYouTubeHomeShorts, hideYouTubeGuideShorts) => ({
    ok: true,
    settings: { hideYouTubeHomeShorts, hideYouTubeGuideShorts }
  });
  await answered(youtubeInterface, home, reply(false, false));
  await local.set({ hideYouTubeHomeShorts: true, hideYouTubeGuideShorts: "true" });
  try {
    await answered(youtubeInterface, page, reply(true, false));
    await answered({ ...youtubeInterface, extra: true }, home, invalid);
    for (const sender of [
      settings,
      panel,
      chat,
      popout,
      { ...home, origin: "https://example.org" }
    ]) {
      await ignored(youtubeInterface, sender);
    }
  } finally {
    delete values.hideYouTubeHomeShorts;
    delete values.hideYouTubeGuideShorts;
  }
});

test("runtime settings expose the saved auto-dim preference as a boolean", async () => {
  const key = "autoDimPageTranslationButton";
  try {
    for (const [value, enabled] of [
      [true, true],
      [false, false],
      ["true", false]
    ]) {
      values[key] = value;
      await answered(runtime, page, {
        ok: true,
        settings: { ...runtimeReply.settings, [key]: enabled }
      });
    }
  } finally {
    delete values[key];
  }
});

test("runtime settings expose the interface language", async () => {
  try {
    values.uiLanguage = "ja";
    await answered(runtime, page, {
      ok: true,
      settings: { ...runtimeReply.settings, uiLanguage: "ja" }
    });
    values.uiLanguage = true;
    await answered(runtime, page, runtimeReply);
  } finally {
    delete values.uiLanguage;
  }
});

test("subtitle appearance updates stay limited to extension surfaces, migrate legacy positions, and preserve 0.1% precision", async () => {
  try {
    values.subtitleAppearance = { enabled: true, positionX: -20, positionY: 0 };
    await ignored({ type: "SAVE_SUBTITLE_POSITION", videoId, positionX: 10, positionY: 20 }, page);
    await ignored({ type: "UPDATE_SUBTITLE_APPEARANCE", patch: { enabled: true } }, page);
    await Promise.all([
      answered({ type: "UPDATE_SUBTITLE_APPEARANCE", patch: { font: "serif" } }, settings, {
        ok: true
      }),
      answered({ type: "UPDATE_SUBTITLE_APPEARANCE", patch: { positionY: 42.34 } }, panel, {
        ok: true
      }),
      answered(
        { type: "UPDATE_SUBTITLE_APPEARANCE", patch: { positionX: "bad", positionVersion: 1 } },
        panel,
        { ok: true }
      )
    ]);
    await answered({ type: "GET_SUBTITLE_APPEARANCE" }, page, {
      ok: true,
      appearance: {
        ...YTT.SubtitleAppearance.defaults,
        enabled: true,
        font: "serif",
        positionVersion: 2,
        positionX: 19.2,
        positionY: 42.3
      }
    });
    values.subtitleAppearance = { positionX: 0, positionY: 0 };
    await answered({ type: "GET_SUBTITLE_APPEARANCE" }, page, {
      ok: true,
      appearance: YTT.SubtitleAppearance.defaults
    });
    await tick();
    assert.equal(values.subtitleAppearance.positionVersion, 2);
    assert.deepEqual(
      [values.subtitleAppearance.positionX, values.subtitleAppearance.positionY],
      [50, 93]
    );
  } finally {
    delete values.subtitleAppearance;
  }
});

test("asynchronous replies keep the channel open, synchronous throws and rejections keep their shape", async () => {
  const get = local.get;
  const release = Promise.withResolvers();
  try {
    local.get = (keys) => (Array.isArray(keys) ? release.promise : get(keys));
    const delayed = dispatch(runtime, page);
    assert.equal(delayed.keepOpen, true);
    await tick();
    assert.deepEqual(delayed.responses, []);
    release.resolve({ targetLanguage: "ja" });
    const expected = { ok: true, settings: { ...runtimeReply.settings, targetLanguage: "ja" } };
    assert.deepEqual(await delayed.reply, expected);
    await tick();
    assert.deepEqual(delayed.responses, [expected]);
    local.get = async () => {
      throw new Error("Fixture async storage failure");
    };
    await answered(runtime, page, unknown);
    local.get = () => {
      throw new Error("Fixture synchronous storage failure");
    };
    const failed = dispatch({ type: "GET_SUBTITLE_APPEARANCE" }, page);
    assert.equal(failed.keepOpen, false);
    assert.deepEqual(failed.responses, [unknown]);
    await tick();
    assert.deepEqual(failed.responses, [unknown]);
  } finally {
    local.get = get;
  }
});

test("description messages require a matching top-level watch route and plain fields", async () => {
  const lookup = {
    type: "LOOKUP_VIDEO_DESCRIPTION",
    videoId,
    source: '[["Line",null]]',
    parts: ["Line"],
    modelId: "chrome-local-translator",
    targetLanguage: "zh-CN"
  };
  const preferences = { type: "GET_VIDEO_DESCRIPTION_SETTINGS" };
  await answered(preferences, page, {
    enabled: true,
    modelId: "chrome-local-translator",
    targetLanguage: "zh-CN"
  });
  await answered(lookup, page, { ok: true, translations: null });
  await answered({ ...lookup, videoId: "fixture0002" }, page, invalid);
  await answered({ ...lookup, extra: true }, page, invalid);
  await answered({ ...lookup, type: "TRANSLATE_VIDEO_DESCRIPTION" }, page, invalid);
  await answered(lookup, { ...page, tab: { id: 7, url: youtube + "/" } }, invalid);
  await ignored(lookup, { ...page, frameId: 1 });
  await ignored(lookup, panel);
  await ignored(lookup, chat);
  const diagnostic = { sessionId: crypto.randomUUID(), operationId: crypto.randomUUID() };
  const tracingPage = { ...page, documentId: "description-fixture-document" };
  const diagnostics = [];
  const sendMessage = chrome.tabs.sendMessage;
  chrome.tabs.sendMessage = async (tabId, message, address) => {
    diagnostics.push({ tabId, message, address });
  };
  try {
    await answered({ ...lookup, diagnostic }, tracingPage, { ok: true, translations: null });
    assert.ok(
      diagnostics.some(
        ({ tabId, message, address }) =>
          tabId === page.tab.id &&
          address.documentId === tracingPage.documentId &&
          message.operationId === diagnostic.operationId &&
          message.sessionId === diagnostic.sessionId &&
          message.type === "WATCH_DESCRIPTION_DIAGNOSTIC_EVENT" &&
          message.stage === "cache-read"
      )
    );
    const invalidDiagnostics = [
      [
        { ...lookup, diagnostic: { ...diagnostic, source: "should not be transported" } },
        tracingPage
      ],
      [{ ...lookup, diagnostic }, page],
      [{ ...lookup, diagnostic: { ...diagnostic, operationId: "coerced" } }, tracingPage],
      [
        {
          ...lookup,
          diagnostic,
          type: "TRANSLATE_VIDEO_DESCRIPTION",
          requestId: crypto.randomUUID()
        },
        tracingPage
      ],
      [
        { ...lookup, diagnostic },
        { ...tracingPage, tab: { id: 7, url: youtube + "/shorts/" + videoId } }
      ],
      [
        { ...lookup, diagnostic, preview: true },
        { ...tracingPage, tab: { id: 7, url: youtube + "/results?search_query=x" } }
      ]
    ];
    diagnostics.length = 0;
    for (const [message, sender] of invalidDiagnostics) {
      await answered(message, sender, invalid);
    }
    await ignored({ ...lookup, diagnostic }, { ...tracingPage, frameId: 1 });
    assert.deepEqual(diagnostics, []);
  } finally {
    chrome.tabs.sendMessage = sendMessage;
  }
  values.translateVideoDescription = false;
  try {
    await answered(lookup, page, { ok: false, code: "TRANSLATION_REQUEST_ABORTED" });
  } finally {
    delete values.translateVideoDescription;
  }
});

test("channel name requests require the current channel route and preserve top-level permissions", async () => {
  const channelId = "UC" + "a".repeat(22);
  const routeKey = "/@fixture/shorts";
  const channel = { ...page, tab: { ...page.tab, url: youtube + routeKey } };
  const request = {
    type: "TRANSLATE_CHANNEL_NAME",
    routeKey,
    channelId,
    sourceName: "한국어 채널",
    requestId: "request-1"
  };
  const missingKey = { ok: false, code: "EMPTY_API_KEY" };
  values.modelId = YTT.Constants.DEEPSEEK_MODEL_ID;
  try {
    await answered(request, channel, missingKey);
    await answered({ ...request, channelId: "" }, channel, missingKey);
    await answered({ ...request, channelId: "Nondurable" }, channel, invalid);
    await answered({ ...request, channelId: undefined }, channel, invalid);
    await answered({ ...request, sourceName: "line\nbreak" }, channel, invalid);
    await answered({ ...request, requestId: "" }, channel, invalid);
    await answered({ ...request, modelId: "other" }, channel, invalid);
    await answered({ ...request, routeKey: "/@fixture/videos" }, channel, invalid);
    await answered(request, page, invalid);
    await answered(
      request,
      { ...channel, tab: { id: 7, url: youtube + routeKey + "?lb=post" } },
      invalid
    );
    await ignored(request, { ...channel, frameId: 7 });
    await ignored(request, { ...channel, id: "other-extension" });
    await ignored(request, settings);
    await ignored(request, panel);

    const direct = "/channel/" + channelId;
    const directSender = { ...channel, tab: { id: 7, url: youtube + direct } };
    await answered({ ...request, routeKey: direct }, directSender, missingKey);
    await answered(
      { ...request, routeKey: direct, channelId: "UC" + "b".repeat(22) },
      directSender,
      invalid
    );
    await answered({ ...request, routeKey: direct, channelId: "" }, directSender, invalid);
  } finally {
    delete values.modelId;
  }
});

test("playlist descriptions accept only their own detail route or a channel Home route", async () => {
  const senderFor = (path) => {
    const url = youtube + path;
    return { ...page, url, tab: { ...page.tab, url } };
  };
  const request = {
    type: "LOOKUP_VIDEO_DESCRIPTION",
    playlistId: "PLfixture",
    source: "A description preview",
    parts: ["A description preview"],
    modelId: "chrome-local-translator",
    targetLanguage: "zh-CN",
    preview: true
  };
  const detail = "/playlist?list=PLfixture";
  for (const path of [detail, "/@fixture", "/channel/UCfixture/featured"]) {
    await answered(request, senderFor(path), { ok: true, translations: null });
  }
  for (const path of [
    "/playlist?list=PLother",
    "/playlist?list=PLfixture&list=PLother",
    "/@fixture/videos",
    "/@fixture/playlists",
    "/@fixture/featured?lb=post",
    "/results",
    "/feed/you",
    "/watch?v=" + videoId
  ]) {
    await answered(request, senderFor(path), invalid);
  }
  for (const change of [
    { videoId },
    { preview: false },
    { playlistId: "" },
    { playlistId: "PL.invalid" },
    { playlistId: {} },
    { diagnostic: { operationId: "fake" } }
  ]) {
    await answered({ ...request, ...change }, senderFor(detail), invalid);
  }
  const translate = { ...request, type: "TRANSLATE_VIDEO_DESCRIPTION" };
  await answered(translate, senderFor(detail), invalid);
  values.modelId = YTT.Constants.DEEPSEEK_MODEL_ID;
  try {
    await answered(
      { ...translate, modelId: YTT.Constants.DEEPSEEK_MODEL_ID, requestId: "playlist-request" },
      senderFor(detail),
      {
        ok: false,
        code: "EMPTY_API_KEY",
        retryable: false
      }
    );
  } finally {
    delete values.modelId;
  }
  await ignored(request, { ...senderFor(detail), frameId: 1 });
});

test("channel description requests require a stable channel ID and the current channel tab", async () => {
  const channelId = "UC" + "a".repeat(22);
  const request = {
    type: "TRANSLATE_CHANNEL_DESCRIPTION",
    routeKey: "/@fixture/videos",
    channelId,
    source: "Full channel description",
    parts: ["Full channel description"],
    requestId: "description-1"
  };
  const senderFor = (path) => ({ ...page, tab: { ...page.tab, url: youtube + path } });
  const missingKey = { ok: false, code: "EMPTY_API_KEY" };
  values.modelId = YTT.Constants.DEEPSEEK_MODEL_ID;
  try {
    for (const path of [
      "/@fixture",
      "/@fixture/videos",
      "/@fixture/shorts",
      "/@fixture/streams",
      "/@fixture/playlists",
      "/channel/" + channelId + "/featured"
    ]) {
      await answered({ ...request, routeKey: path }, senderFor(path), missingKey);
    }
  } finally {
    delete values.modelId;
  }
  const channel = senderFor(request.routeKey);
  for (const change of [
    { routeKey: "/@fixture/shorts" },
    { channelId: "" },
    { requestId: "" },
    { parts: ["one\ntwo"] },
    { source: "" },
    { extra: true }
  ]) {
    await answered({ ...request, ...change }, channel, invalid);
  }
  const wrongDirect = "/channel/UC" + "b".repeat(22);
  await answered({ ...request, routeKey: wrongDirect }, senderFor(wrongDirect), invalid);
  for (const path of ["/watch", "/shorts/abcdefghijk", "/playlist", "/feed/history"]) {
    await answered({ ...request, routeKey: path }, senderFor(path), invalid);
  }
  await answered({ ...request, routeKey: undefined }, page, invalid);
  await answered(request, senderFor(request.routeKey + "?lb=post"), invalid);
  await ignored(request, { ...channel, frameId: 1 });
  await ignored(request, { ...channel, id: "other-extension" });
  await ignored(request, settings);
  await ignored(request, panel);
  await ignored(request, chat);
});

test("live chat receiver translation settings are authorized only for live chat frames", async () => {
  const getSettings = { type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" };
  const saveSettings = {
    type: "SAVE_LIVE_CHAT_TRANSLATION_SETTINGS",
    enabled: true,
    videoId
  };
  const defaultReply = {
    ok: true,
    enabled: false,
    autoIntervalMs: 200,
    targetLanguage: "zh-CN",
    engine: "chrome-local-translator",
    selection: "chrome-local-translator",
    uiLanguage: "zh-CN"
  };
  try {
    await answered(getSettings, chat, defaultReply);
    await answered(getSettings, popout, defaultReply);
    const replayUrl = youtube + "/live_chat_replay?v=" + videoId;
    const replay = { ...chat, url: replayUrl, documentId: "replay-document" };
    const replayPopout = {
      ...replay,
      frameId: 0,
      tab: { ...popout.tab, url: replayUrl }
    };
    await answered(getSettings, replay, defaultReply);
    await answered(getSettings, replayPopout, defaultReply);
    await ignored(chatLanguage, replay);
    await ignored({ type: "SAVE_CHAT_COMPOSER_LANGUAGE", targetLanguage: "ja" }, replay);
    await ignored(
      { type: "TRANSLATE_CHAT_DRAFT", videoId, text: "fixture", targetLanguage: "ja" },
      replay
    );
    values.liveChatAutoTranslateIntervalMs = 100;
    await answered(getSettings, replay, { ...defaultReply, autoIntervalMs: 100 });
    values.liveChatAutoTranslateIntervalMs = "100";
    await answered(getSettings, replay, defaultReply);
    const enabledReply = { ...defaultReply, enabled: true };
    await answered(saveSettings, chat, enabledReply);
    await answered(getSettings, { ...chat, frameId: 3 }, enabledReply);
    await answered(getSettings, { ...chat, tab: { ...chat.tab, id: 8 } }, defaultReply);
    const nextRoom = youtube + "/watch?v=fixture0005";
    tabUpdated(chat.tab.id, { url: nextRoom }, { url: nextRoom });
    await answered(getSettings, { ...chat, tab: { ...chat.tab, url: nextRoom } }, defaultReply);
    await answered(getSettings, chat, defaultReply);
    await answered(saveSettings, chat, enabledReply);
    tabRemoved(chat.tab.id);
    await answered(getSettings, chat, defaultReply);
    values.liveChatTranslateEnabled = true;
    values.liveChatTargetLanguage = "zh-TW";
    values.targetLanguage = "fr";
    await answered(getSettings, popout, { ...enabledReply, targetLanguage: "fr" });
    await answered(getSettings, replay, { ...enabledReply, targetLanguage: "fr" });
    values.liveChatTargetLanguage = "ja";
    await answered(getSettings, replay, { ...enabledReply, targetLanguage: "fr" });
    values.targetLanguage = "invalid";
    await answered(getSettings, replay, enabledReply);
    for (const [message, sender] of [
      [getSettings, page],
      [getSettings, settings],
      [getSettings, panel],
      [getSettings, { ...replay, url: replayUrl + "&v=" + videoId }],
      [getSettings, { ...replay, url: youtube + "/live_chat_replay?v=fixture0005" }],
      [getSettings, { ...replay, frameId: -1 }],
      [getSettings, { ...replay, documentId: undefined }],
      [getSettings, { ...replay, documentLifecycle: "prerender" }],
      [getSettings, { ...replayPopout, tab: popout.tab }],
      [saveSettings, page],
      [{ ...saveSettings, targetLanguage: "zh-TW" }, chat],
      [{ ...saveSettings, videoId: "fixture0005" }, chat],
      [{ ...saveSettings, enabled: "true" }, chat],
      [{ ...saveSettings, extra: true }, chat],
      [{ type: "SAVE_LIVE_CHAT_TRANSLATION_SETTINGS" }, chat]
    ]) {
      await ignored(message, sender);
    }
  } finally {
    sessionValues.clear();
    delete values.liveChatTranslateEnabled;
    delete values.liveChatTargetLanguage;
    delete values.targetLanguage;
    delete values.liveChatAutoTranslateIntervalMs;
  }
});

test("foreground qualification is limited to the authorized active chat document", async () => {
  const request = { type: "GET_LIVE_CHAT_FOREGROUND" };
  const active = { ...chat, documentId: "active-document", documentLifecycle: "active" };
  await answered(request, active, { ok: true, foreground: false });
  await answered(
    request,
    {
      ...popout,
      documentId: "popout-document",
      documentLifecycle: "active"
    },
    { ok: true, foreground: false }
  );
  for (const sender of [
    page,
    settings,
    panel,
    { ...active, documentId: undefined },
    { ...active, documentLifecycle: "cached" },
    { ...active, url: youtube + "/live_chat?v=fixture0005" },
    { ...active, id: "other-extension" }
  ]) {
    await ignored(request, sender);
  }
  await ignored({ ...request, tabId: 8 }, active);
});

test("cloud receive sessions bind the authorized chat document, engine, and video", async () => {
  const signedChat = { ...chat, documentId: "first-live-document", documentLifecycle: "active" };
  values.liveChatReceiveModelId = "follow-global";
  values.modelId = "deepseek-flash";
  const settingsRequest = { type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" };
  try {
    const settings = await dispatch(settingsRequest, signedChat).reply;
    assert.equal(settings.engine, "deepseek-flash");
    assert.ok(settings.sessionId);
    const input = {
      type: "TRANSLATE_LIVE_CHAT_RECEIVE_BATCH",
      sessionId: settings.sessionId,
      requestId: "live-test-1",
      videoId,
      generation: 1,
      targetLanguage: "zh-CN",
      source: "manual",
      deadline: Date.now() + 6000,
      items: [{ id: "i1", text: "안녕하세요" }]
    };
    for (const sender of [
      page,
      panel,
      { ...signedChat, origin: "https://example.test" },
      { ...signedChat, id: "foreign-extension" },
      { ...signedChat, tab: { ...signedChat.tab, url: youtube + "/watch?v=fixture0005" } }
    ]) {
      await ignored(input, sender);
    }
    const replay = { ...signedChat, url: youtube + "/live_chat_replay" };
    await answered(input, replay, { ok: false, code: "LIVE_CHAT_CLOUD_SESSION_EXPIRED" });
    const replaySettings = await dispatch(settingsRequest, replay).reply;
    assert.ok(replaySettings.sessionId && replaySettings.sessionId !== settings.sessionId);
    await answered({ ...input, sessionId: replaySettings.sessionId }, signedChat, {
      ok: false,
      code: "LIVE_CHAT_CLOUD_SESSION_EXPIRED"
    });
    const renewed = await dispatch(settingsRequest, signedChat).reply;
    input.sessionId = renewed.sessionId;
    await ignored({ ...input, modelId: "deepseek-flash" }, signedChat);
    await answered(
      input,
      { ...signedChat, documentId: "wrong-live-document" },
      { ok: false, code: "LIVE_CHAT_CLOUD_SESSION_EXPIRED" }
    );
    await answered({ ...input, deadline: Date.now() - 1 }, signedChat, {
      ok: false,
      code: "TRANSLATION_REQUEST_FAILED"
    });
    await answered(
      { ...input, items: [{ id: "text", text: "hello", author: "private" }] },
      signedChat,
      { ok: false, code: "TRANSLATION_REQUEST_FAILED" }
    );
    await answered(
      {
        type: "CANCEL_LIVE_CHAT_RECEIVE_BATCH",
        videoId,
        sessionId: settings.sessionId,
        generation: 1,
        requestId: "wrong-request"
      },
      signedChat,
      { ok: false }
    );
    tabUpdated(
      signedChat.tab.id,
      { url: youtube + "/watch?v=fixture0005" },
      { url: youtube + "/watch?v=fixture0005" }
    );
    await answered(input, signedChat, { ok: false, code: "LIVE_CHAT_CLOUD_SESSION_EXPIRED" });
    values.modelId = "openai";
    const placeholder = await dispatch(settingsRequest, signedChat).reply;
    assert.equal(placeholder.engine, "openai");
    assert.equal(placeholder.sessionId, undefined);
  } finally {
    delete values.liveChatReceiveModelId;
    delete values.modelId;
    sessionValues.clear();
  }
});

test("toolbar click coalesces settings opens and focuses an existing tab from any page", async () => {
  const opened = [];
  const gate = Promise.withResolvers();
  chrome.runtime.getContexts = async () => [];
  chrome.runtime.openOptionsPage = async () => {
    opened.push("open");
    await gate.promise;
  };
  toolbarClick({ url: "https://example.test/" });
  toolbarClick({ url: youtube });
  await tick();
  assert.deepEqual(opened, ["open"]);
  gate.resolve();
  await tick();
  chrome.runtime.getContexts = async () => [{ tabId: 19, windowId: 41 }];
  chrome.tabs.update = async (id, options) => opened.push({ id, options });
  chrome.windows = { update: async (id, options) => opened.push({ id, options }) };
  toolbarClick({ url: "https://example.test/" });
  await tick();
  assert.deepEqual(opened, [
    "open",
    { id: 19, options: { active: true } },
    { id: 41, options: { focused: true } }
  ]);
});

test("local resources require current senders and one trusted settings document", async () => {
  const request = {
    type: "OPEN_LOCAL_RESOURCES",
    pairs: [["ja", "zh-CN"]],
    detector: false,
    videoId
  };
  const sender = { ...page, documentId: "source" };
  const target = { ...settings, documentId: "target" };
  const pull = { type: request.type };
  await ignored(request, page);
  await ignored({ ...request, videoId: "fixture0002" }, sender);
  await ignored({ ...request, pairs: [["ja", "invalid"]] }, sender);
  await ignored({ ...request, pairs: Array(41).fill(["ja", "en"]) }, sender);
  await ignored(request, { ...sender, documentLifecycle: "cached" });
  await answered({ ...request, installed: true }, sender, invalid);
  await ignored({ ...request, url: watch }, { ...panel, documentId: "panel" });
  await ignored({ ...request, packs: ["en-ja"] }, { ...chat, documentId: "chat" });
  await ignored(pull, legacySettings);
  const old = {
    contexts: chrome.runtime.getContexts,
    send: chrome.runtime.sendMessage,
    tabs: chrome.tabs.update,
    windows: chrome.windows.update
  };
  try {
    chrome.runtime.getContexts = async () => [{ documentId: "target", tabId: 17, windowId: 9 }];
    chrome.runtime.sendMessage = async (msg) => assert.deepEqual(msg, pull);
    chrome.tabs.update = chrome.windows.update = async () => {};
    await answered(request, sender, { ok: true });
    await answered(pull, { ...target, documentId: "other" }, { ok: false });
    await answered(pull, target, { ok: true, pairs: request.pairs, detector: false });
    await answered(pull, target, { ok: false });
  } finally {
    chrome.runtime.getContexts = old.contexts;
    chrome.runtime.sendMessage = old.send;
    chrome.tabs.update = old.tabs;
    chrome.windows.update = old.windows;
  }
});

test("search results route authorizes title lookup and distinguishes query and filter changes", async () => {
  const plain = YTT.Utils.videoTitleRoute(new URL(youtube + "/results"));
  const queried = YTT.Utils.videoTitleRoute(new URL(youtube + "/results?search_query=aespa"));
  const filtered = YTT.Utils.videoTitleRoute(
    new URL(youtube + "/results?search_query=aespa&sp=EgIYAQ%253D%253D&pbj=1")
  );
  const reordered = YTT.Utils.videoTitleRoute(
    new URL(youtube + "/results?sp=EgIYAQ%253D%253D&search_query=aespa")
  );
  assert.deepEqual(plain, { pageType: "search", key: "/results" });
  assert.deepEqual(queried, { pageType: "search", key: "/results?search_query=aespa" });
  assert.equal(filtered.pageType, "search");
  assert.equal(filtered.key, reordered.key);
  assert.notEqual(filtered.key, queried.key);
  assert.equal(YTT.Utils.communityRoute(new URL(youtube + "/results?search_query=aespa")), null);
  assert.equal(YTT.Utils.videoTitleRoute(new URL(youtube + "/results/extra")), null);

  const searchPage = {
    ...page,
    url: youtube + "/results?search_query=aespa",
    tab: { id: 7, url: youtube + "/results?search_query=aespa" }
  };
  const titleLookup = {
    type: "LOOKUP_VIDEO_TITLES",
    targetLanguage: "zh-CN",
    modelId: "chrome-local-translator",
    itemsToTranslate: [{ id: "title-0", text: "aespa Live", videoId: "fixture0001" }]
  };
  await answered(titleLookup, searchPage, { ok: true, data: { translations: [] } });
  await answered(
    titleLookup,
    {
      ...page,
      url: youtube + "/results/extra",
      tab: { id: 7, url: youtube + "/results/extra" }
    },
    invalid
  );

  // 搜索页社区帖子查找授权与 truncated 字段校验
  const postLookup = {
    type: "LOOKUP_COMMUNITY_POSTS",
    texts: ["aespa latest post"],
    targetLanguage: "zh-CN",
    modelId: "chrome-local-translator",
    routeKey: "/results?search_query=aespa"
  };
  await answered(postLookup, searchPage, { ok: true, translations: [null] });
  await answered({ ...postLookup, truncated: true }, searchPage, { ok: true, translations: [null] });
  await answered({ ...postLookup, truncated: "yes" }, searchPage, invalid);
  await answered({ ...postLookup, routeKey: "/results?search_query=other" }, searchPage, invalid);

  // 频道首页社区帖子查找授权与非首页路由隔离
  for (const path of [
    "/@fixture",
    "/@fixture/featured",
    "/channel/UC9GtSLeksfK4yuJ_g1lgQbg",
    "/channel/UC9GtSLeksfK4yuJ_g1lgQbg/featured"
  ]) {
    const channelHomePage = {
      ...page,
      url: youtube + path,
      tab: { id: 7, url: youtube + path }
    };
    await answered(
      { ...postLookup, routeKey: path },
      channelHomePage,
      { ok: true, translations: [null] }
    );
    await answered(
      { ...postLookup, routeKey: path, truncated: true },
      channelHomePage,
      { ok: true, translations: [null] }
    );
    await answered({ ...postLookup, routeKey: path, truncated: "yes" }, channelHomePage, invalid);
    await answered({ ...postLookup, routeKey: "/@other" }, channelHomePage, invalid);
  }
  for (const path of [
    "/@fixture/videos",
    "/@fixture/playlists",
    "/@fixture/shorts",
    "/@fixture?lb=Ug123456"
  ]) {
    const disallowedPage = {
      ...page,
      url: youtube + path,
      tab: { id: 7, url: youtube + path }
    };
    await answered({ ...postLookup, routeKey: path }, disallowedPage, invalid);
  }

  // 验证截断帖子正文与完整正文缓存键隔离
  const writtenKeys = [];
  const origCache = YTT.TranslationCache;
  try {
    const store = new Map();
    YTT.TranslationCache = {
      settings: async () => ({ enabled: true, maxBytes: 1024 * 1024 }),
      generation: () => 1,
      read: async (keys) => new Map(keys.filter((k) => store.has(k)).map((k) => [k, store.get(k)])),
      write: async (entries) => {
        for (const { key, update } of entries) {
          writtenKeys.push(key);
          store.set(key, update());
        }
      }
    };
    const handler = YTT.CommunityPostTranslation.createHandler({
      getPostSettings: async () => ({ targetLanguage: "zh-CN", modelId: "deepseek-flash" }),
      validTranslationText: (t) => typeof t === "string" && Boolean(t.trim()),
      isTranslation: (t) => typeof t === "string" && Boolean(t.trim()),
      requestComment: async (_m, _l, text) => ({ ok: true, translation: "译文:" + text }),
      shareTranslations: async (items, _epoch, fn) => fn(items, new AbortController().signal)
    });
    const fullRes = await handler(
      { text: "Hello post", targetLanguage: "zh-CN", modelId: "deepseek-flash" },
      false,
      7,
      searchPage
    );
    const truncRes = await handler(
      { text: "Hello post", targetLanguage: "zh-CN", modelId: "deepseek-flash", truncated: true },
      false,
      7,
      searchPage
    );
    assert.equal(fullRes.ok, true);
    assert.equal(truncRes.ok, true);
    assert.equal(writtenKeys.length, 2);
    assert.equal(JSON.parse(writtenKeys[0])[0], "post");
    assert.equal(JSON.parse(writtenKeys[1])[0], "post-snippet");
    assert.notEqual(writtenKeys[0], writtenKeys[1]);
  } finally {
    YTT.TranslationCache = origCache;
  }

  // 搜索页顶部频道名称纯缓存查询授权与边界校验
  const searchChannelLookup = {
    type: "TRANSLATE_CHANNEL_NAME",
    routeKey: "/results?search_query=aespa",
    channelId: "UC9GtSLeksfK4yuJ_g1lgQbg",
    sourceName: "aespa",
    lookupOnly: true
  };
  await answered(searchChannelLookup, searchPage, { ok: true, translation: null });
  await answered({ ...searchChannelLookup, lookupOnly: "yes" }, searchPage, invalid);
  await answered(
    { ...searchChannelLookup, routeKey: "/results?search_query=other" },
    searchPage,
    invalid
  );

  // 搜索页视频简介预览设置与查找授权校验
  await answered({ type: "GET_VIDEO_DESCRIPTION_SETTINGS" }, searchPage, {
    enabled: true,
    modelId: "chrome-local-translator",
    targetLanguage: "zh-CN"
  });
  const previewLookup = {
    type: "LOOKUP_VIDEO_DESCRIPTION",
    videoId: "fixture0001",
    source: JSON.stringify([["Short preview...", null]]),
    parts: ["Short preview..."],
    modelId: "chrome-local-translator",
    targetLanguage: "zh-CN",
    preview: true
  };
  await answered(previewLookup, searchPage, { ok: true, translations: null });
  await answered({ ...previewLookup, preview: undefined }, searchPage, invalid);
  await answered({ ...previewLookup, videoId: "bad" }, searchPage, invalid);

  // 搜索页频道简介预览纯缓存查询与授权校验
  const channelDescPreview = {
    type: "TRANSLATE_CHANNEL_DESCRIPTION",
    routeKey: "/results?search_query=aespa",
    channelId: "UC9GtSLeksfK4yuJ_g1lgQbg",
    source: JSON.stringify([["Official artist channel", null, false]]),
    parts: ["Official artist channel"],
    preview: true,
    lookupOnly: true
  };
  await answered(channelDescPreview, searchPage, { ok: true, translations: null });
  await answered({ ...channelDescPreview, channelId: "" }, searchPage, {
    ok: true,
    translations: null
  });
  await answered({ ...channelDescPreview, preview: undefined }, searchPage, invalid);
  await answered({ ...channelDescPreview, lookupOnly: "yes" }, searchPage, invalid);
  await answered(
    { ...channelDescPreview, routeKey: "/results?search_query=other" },
    searchPage,
    invalid
  );

  // 服务商级凭据与连接测试消息仅允许独立设置页，且严格校验服务商、模型和字段
  await answered(
    { type: "PROVIDER_API_KEY_STATUS", provider: "gemini" },
    settings,
    { ok: true, provider: "gemini", configured: false }
  );
  await ignored({ type: "PROVIDER_API_KEY_STATUS", provider: "gemini" }, page);
  await ignored({ type: "PROVIDER_API_KEY_STATUS", provider: "openai" }, settings);
  await ignored({ type: "PROVIDER_API_KEY_STATUS", provider: "gemini", extra: 1 }, settings);
  await answered(
    { type: "SAVE_PROVIDER_API_KEY", provider: "gemini", key: "gemini-routing-key-123" },
    settings,
    { ok: true, provider: "gemini", configured: true }
  );
  await ignored(
    { type: "SAVE_PROVIDER_API_KEY", provider: "gemini", key: "gemini-routing-key-123" },
    page
  );
  await answered(
    {
      type: "TEST_PROVIDER_CONNECTION",
      provider: "gemini",
      modelId: "deepseek-flash"
    },
    settings,
    { ok: false, code: "MODEL_UNAVAILABLE" }
  );
  await answered(
    { type: "DELETE_PROVIDER_API_KEY", provider: "gemini" },
    settings,
    { ok: true, provider: "gemini", configured: false }
  );

  // 统一标题总开关与发送翻译开关关闭时，后台路由准确返回状态并拒绝草稿请求；
  // 历史遗留的 titleReplaceOriginal / titleReplaceSidebar（含 false / true / 非法值）不再透传且安装迁移时安全清理
  await chrome.storage.local.set({
    titleTranslateEnabled: false,
    titleReplaceOriginal: false,
    titleReplaceSidebar: "below",
    commentDisplayMode: "replace",
    commentComposerEnabled: false,
    chatComposerEnabled: false
  });
  const titleReply = dispatch({ type: "GET_VIDEO_TITLE_SETTINGS" }, page);
  const titleRes = await titleReply.reply;
  assert.equal(titleRes.ok, true);
  assert.equal(titleRes.translateTitles, false);
  assert.equal(Object.hasOwn(titleRes, "replaceOriginal"), false);
  assert.equal(Object.hasOwn(titleRes, "replaceSidebar"), false);
  await Promise.all(installedListeners.map((listener) => listener()));
  assert.equal(Object.hasOwn(values, "titleReplaceOriginal"), false);
  assert.equal(Object.hasOwn(values, "titleReplaceSidebar"), false);
  assert.equal(values.commentDisplayMode, "replace");
  await answered(
    { type: "TRANSLATE_COMMENT_DRAFT", text: "hello", targetLanguage: "zh-CN", videoId },
    page,
    invalid
  );
  await answered(
    { type: "TRANSLATE_CHAT_DRAFT", text: "hello", targetLanguage: "zh-CN", videoId },
    chat,
    invalid
  );
  await chrome.storage.local.set({
    titleTranslateEnabled: true,
    commentDisplayMode: "below",
    commentComposerEnabled: true,
    chatComposerEnabled: true
  });

  // 发送前翻译自定义指令：GET_COMMENT_COMPOSER_LANGUAGE 返回 engine；合法/非法 customPrompt 校验；
  // Chrome 本地翻译（含 follow-global 解析为本地）不执行也不透传自定义指令；非草稿场景不读取自定义指令
  await chrome.storage.local.set({
    modelId: "chrome-local-translator",
    commentComposerModelId: "follow-global",
    composerCustomPrompt: "使用礼貌自然的表达"
  });
  const composerLangReply = dispatch({ type: "GET_COMMENT_COMPOSER_LANGUAGE" }, page);
  const composerLangRes = await composerLangReply.reply;
  assert.equal(composerLangRes.ok, true);
  assert.equal(composerLangRes.engine, "chrome-local-translator");
  assert.equal(typeof composerLangRes.uiLanguage, "string");
  assert.equal(Object.hasOwn(composerLangRes, "composerCustomPrompt"), false);

  await answered(
    {
      type: "TRANSLATE_COMMENT_DRAFT",
      text: "hello",
      targetLanguage: "zh-CN",
      videoId,
      customPrompt: "a".repeat(1001)
    },
    page,
    invalid
  );
  await ignored(
    {
      type: "TRANSLATE_CHAT_DRAFT",
      text: "hello",
      targetLanguage: "zh-CN",
      videoId,
      customPrompt: 123
    },
    chat
  );
  await chrome.storage.local.set({
    modelId: "deepseek-flash",
    commentComposerModelId: "deepseek-flash",
    composerCustomPrompt: ""
  });
});

test("default config uses Chrome local, replace mode, and hides native comment translate without API key", async () => {
  const snapshot = { ...values };
  const sendMessage = chrome.tabs.sendMessage;
  const getTab = chrome.tabs.get;
  const localDispatches = [];
  for (const key of Object.keys(values)) {
    delete values[key];
  }
  chrome.tabs.get = async (tabId) => ({ id: tabId, url: watch });
  chrome.tabs.sendMessage = async (_tabId, message) => {
    localDispatches.push(message);
    if (message.type === YTT.Messages.RUN_CHROME_LOCAL_TRANSLATION) {
      return {
        ok: true,
        taskId: message.taskId,
        route: message.route,
        results: message.items.map((item) => ({
          id: item.id,
          ok: true,
          translation: "本地译文:" + item.text,
          outcome: "translated"
        }))
      };
    }
    return undefined;
  };
  try {
    const runtimeRes = await dispatch({ type: "GET_RUNTIME_SETTINGS" }, page).reply;
    assert.equal(runtimeRes.settings.modelId, "chrome-local-translator");
    assert.equal(runtimeRes.settings.bilingual, false);
    assert.equal(runtimeRes.settings.apiKeyConfigured, false);

    const commentRes = await dispatch({ type: "GET_COMMENT_SETTINGS" }, page).reply;
    assert.equal(commentRes.ok, true);
    assert.equal(commentRes.settings.modelId, "chrome-local-translator");
    assert.equal(commentRes.settings.commentDisplayMode, "replace");
    assert.equal(commentRes.settings.hideNativeCommentTranslation, true);

    const postRes = await dispatch({ type: "GET_POST_SETTINGS" }, page).reply;
    assert.equal(postRes.ok, true);
    assert.equal(postRes.modelId, "chrome-local-translator");
    assert.equal(postRes.displayMode, "replace");

    const titleRes = await dispatch({ type: "GET_VIDEO_TITLE_SETTINGS" }, page).reply;
    assert.equal(titleRes.ok, true);
    assert.equal(titleRes.modelId, "chrome-local-translator");

    const descRes = await dispatch({ type: "GET_VIDEO_DESCRIPTION_SETTINGS" }, page).reply;
    assert.equal(descRes.modelId, "chrome-local-translator");

    const composerRes = await dispatch({ type: "GET_COMMENT_COMPOSER_LANGUAGE" }, page).reply;
    assert.equal(composerRes.engine, "chrome-local-translator");

    const chatComposerRes = await dispatch({ type: "GET_CHAT_COMPOSER_LANGUAGE" }, chat).reply;
    assert.equal(chatComposerRes.engine, "chrome-local-translator");

    const liveChatRes = await dispatch({ type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" }, chat).reply;
    assert.equal(liveChatRes.selection, "chrome-local-translator");
    assert.equal(liveChatRes.engine, "chrome-local-translator");

    // 无 API Key 时，本地翻译不被云端凭据校验阻断
    const localDraft = await dispatch(
      { type: "TRANSLATE_COMMENT_DRAFT", text: "Hello", targetLanguage: "zh-CN", videoId },
      { ...page, documentId: "doc-local-default" }
    ).reply;
    assert.deepEqual(localDraft, { ok: true, translation: "本地译文:Hello", cacheable: true });
    assert.equal(localDispatches.length, 1);

    // 用户显式保存的配置不被新默认值覆盖
    await chrome.storage.local.set({
      modelId: "deepseek-flash",
      commentComposerModelId: "gemini-3.5-flash-lite",
      bilingual: true,
      commentDisplayMode: "below",
      postDisplayMode: "below",
      hideNativeCommentTranslation: false
    });
    const customRuntime = await dispatch({ type: "GET_RUNTIME_SETTINGS" }, page).reply;
    assert.equal(customRuntime.settings.modelId, "deepseek-flash");
    assert.equal(customRuntime.settings.bilingual, true);
    const customComment = await dispatch({ type: "GET_COMMENT_SETTINGS" }, page).reply;
    assert.equal(customComment.settings.commentDisplayMode, "below");
    assert.equal(customComment.settings.hideNativeCommentTranslation, false);
    const customPost = await dispatch({ type: "GET_POST_SETTINGS" }, page).reply;
    assert.equal(customPost.displayMode, "below");
    const customComposer = await dispatch({ type: "GET_COMMENT_COMPOSER_LANGUAGE" }, page).reply;
    assert.equal(customComposer.engine, "gemini-3.5-flash-lite");

    // 非法值回退到新默认值
    await chrome.storage.local.set({
      modelId: "invalid-model",
      commentDisplayMode: "invalid-mode",
      postDisplayMode: "invalid-mode"
    });
    const fallbackComment = await dispatch({ type: "GET_COMMENT_SETTINGS" }, page).reply;
    assert.equal(fallbackComment.settings.modelId, "chrome-local-translator");
    assert.equal(fallbackComment.settings.commentDisplayMode, "replace");
    const fallbackPost = await dispatch({ type: "GET_POST_SETTINGS" }, page).reply;
    assert.equal(fallbackPost.displayMode, "replace");
  } finally {
    chrome.tabs.get = getTab;
    chrome.tabs.sendMessage = sendMessage;
    for (const key of Object.keys(values)) {
      delete values[key];
    }
    Object.assign(values, snapshot);
  }
});

test("reset authorization, storage boundary, failure results, and late editor writes", async () => {
  const revisionKey = YTT.SettingsWrites.revisionKey;
  const positionKey = YTT.SettingsWrites.positionKey;
  const message = { type: YTT.Messages.RESET_DEFAULT_SETTINGS };
  const preserved = {
    apiKey: "synthetic-deepseek",
    geminiApiKey: "synthetic-gemini",
    futureProviderCredential: "synthetic-future",
    ystCredentialMigrated: true,
    cacheEnabled: false,
    cacheTitles: false,
    cacheComments: false,
    cacheSubtitles: false,
    cacheCapacityMB: 200,
    cacheStrategy: "fifo",
    commentTargetLanguage: "ja",
    liveChatTargetLanguage: "ko",
    uiLanguage: "en",
    [YTT.Constants.CACHE_INDEX_KEY]: [{ key: "ystTranslation:unmigrated" }],
    "ystTranslation:unmigrated": { translations: { cue: "historical" } },
    futureSetting: { unknown: true }
  };
  const constants = YTT.Constants;
  const defaults = {
    ...constants.DEFAULT_SETTINGS,
    ...constants.DEFAULT_SETTINGS_UI_PREFERENCES,
    ...constants.DEFAULT_DESCRIPTION_SETTINGS,
    ...constants.DEFAULT_TITLE_SETTINGS,
    ...constants.DEFAULT_COMMENT_SETTINGS,
    ...constants.DEFAULT_POST_SETTINGS,
    ...constants.DEFAULT_BUTTON_SETTINGS,
    ...constants.DEFAULT_YOUTUBE_INTERFACE_SETTINGS,
    ...constants.DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS,
    ...constants.DEFAULT_COMMENT_COMPOSER_SETTINGS,
    ...constants.DEFAULT_CHAT_COMPOSER_SETTINGS,
    commentComposerTargetLanguage: constants.DEFAULT_COMMENT_COMPOSER_LANGUAGE,
    chatComposerTargetLanguage: constants.DEFAULT_COMMENT_COMPOSER_LANGUAGE,
    commentComposerModelId: constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID,
    composerCustomPrompt: constants.DEFAULT_COMPOSER_CUSTOM_PROMPT,
    subtitleAppearance: { ...YTT.SubtitleAppearance.defaults }
  };
  defaults.targetLanguage = "en";
  delete defaults.commentTargetLanguage;
  delete defaults.liveChatTargetLanguage;
  const changed = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [
      key,
      typeof value === "boolean" ? !value : typeof value === "number" ? value + 20 : "configured"
    ])
  );
  changed.subtitleAppearance = { enabled: true, size: 35, oldProperty: true };
  const position = { x: 70, y: 115 };
  const snapshot = { ...values };
  const get = local.get;
  const set = local.set;
  const remove = local.remove;
  const roomKey = "liveChatRoom:" + chat.tab.id;
  try {
    Object.assign(values, changed, preserved, { [positionKey]: position });
    const room = { room: "watch:" + videoId, enabled: true };
    sessionValues.set(roomKey, room);
    for (const sender of [
      page,
      panel,
      chat,
      legacySettings,
      { ...settings, frameId: 2 },
      { ...settings, id: "other" },
      { ...settings, origin: youtube },
      { ...settings, url: settings.url + "?extra" }
    ]) {
      await ignored(message, sender);
    }
    await ignored({ ...message, values: {} }, settings);
    assert.deepEqual(await get(Object.keys(changed)), changed);

    local.get = async (keys) => {
      assert(
        (typeof keys === "string" ? [keys] : Object.keys(keys)).every(
          (key) => key === positionKey || key === revisionKey
        ),
        "reset reads only the revision or floating position"
      );
      return get(keys);
    };
    local.set = async () => {
      throw new Error("synthetic write failure");
    };
    await answered(message, settings, { ok: false, outcome: "failed" });
    assert.deepEqual(await get(Object.keys(changed)), changed);
    local.set = set;
    local.remove = async () => {
      throw new Error("synthetic removal failure");
    };
    await answered(message, settings, { ok: false, outcome: "partial" });
    assert.deepEqual(await get(Object.keys(defaults)), defaults);
    assert.deepEqual(values[positionKey], position);

    local.remove = remove;
    await answered(message, settings, { ok: true });
    assert.equal(Object.hasOwn(values, positionKey), false);
    assert.deepEqual(await get(Object.keys(preserved)), preserved);
    assert.equal(values[revisionKey], 2);
    assert.deepEqual(sessionValues.get(roomKey), room);
    local.get = get;
    const lateAppearance = {
      type: "UPDATE_SUBTITLE_APPEARANCE",
      patch: { size: 38 },
      resetRevision: 1
    };
    for (const [request, sender] of [
      [lateAppearance, panel],
      [{ type: "SAVE_PAGE_TRANSLATION_BUTTON_POSITION", position, resetRevision: 1 }, page],
      [{ type: "SAVE_COMMENT_COMPOSER_LANGUAGE", targetLanguage: "ja", resetRevision: 1 }, page],
      [{ type: "SAVE_CHAT_COMPOSER_LANGUAGE", targetLanguage: "ja", resetRevision: 1 }, chat],
      [
        { type: "SAVE_LIVE_CHAT_TRANSLATION_SETTINGS", videoId, enabled: true, resetRevision: 1 },
        chat
      ]
    ]) {
      await answered(request, sender, { ok: false, stale: true });
    }
    assert.deepEqual(await get(Object.keys(defaults)), defaults);
    assert.equal(
      (await dispatch({ type: "GET_LIVE_CHAT_TRANSLATION_SETTINGS" }, chat).reply).enabled,
      false
    );
    const newEdit = { ...lateAppearance, resetRevision: 2 };
    await answered(newEdit, panel, { ok: true });
    assert.equal(values.subtitleAppearance.size, 38);

    values[positionKey] = position;
    local.set = async (entries) => {
      await set(entries);
      throw new Error("Synthetic lost acknowledgement");
    };
    await answered(message, settings, { ok: false, outcome: "uncertain" });
    assert.equal(values[revisionKey], 3);
    assert.deepEqual(await get(Object.keys(defaults)), defaults);
    assert.deepEqual(values[positionKey], position);

    local.set = set;
    for (const lang of Object.keys(constants.UI_LANGUAGES)) {
      values.uiLanguage = lang;
      await answered(message, settings, { ok: true });
      assert.equal(values.uiLanguage, lang);
    }
  } finally {
    local.get = get;
    local.set = set;
    local.remove = remove;
    for (const key of Object.keys(values)) {
      delete values[key];
    }
    Object.assign(values, snapshot);
    sessionValues.delete(roomKey);
  }
});

test("install matches language preferences independently, with no rematching on update or startup", async () => {
  const old = { ...values };
  const oldBrowserLanguage = browserLanguage;
  const install = (reason) =>
    Promise.all(installedListeners.map((listener) => listener({ reason })));
  try {
    values.commentComposerTargetLanguage = "ko";
    values.chatComposerTargetLanguage = "en";
    for (const [locale, ui, target = ui] of [
      ["zh", "zh-CN"],
      ["zh-CN", "zh-CN"],
      ["zh-SG", "zh-CN"],
      ["zh-Hans-HK", "zh-CN"],
      ["zh-Hant-CN", "zh-TW"],
      ["zh-TW", "zh-TW"],
      ["zh-HK", "zh-TW"],
      ["zh-MO", "zh-TW"],
      ["EN_gb", "en"],
      ["ja-JP", "ja"],
      ["ko-KR", "ko"],
      ["de-AT", "de"],
      ["fr-CA", "fr"],
      ["es-419", "es"],
      ["pt-BR", "pt-BR", "pt"],
      ["pt-PT", "pt-BR", "pt"],
      ["ru-RU", "ru"],
      ["ar-SA", "ar"],
      ["hi-IN", "hi"],
      ["it-IT", "en", "it"],
      ["nl-NL", "en"],
      ["", "en"]
    ]) {
      delete values.uiLanguage;
      delete values.targetLanguage;
      browserLanguage = locale;
      await install("install");
      assert.equal(values.uiLanguage, ui, locale);
      assert.equal(values.targetLanguage, target, locale);
    }
    browserLanguage = "pt-BR";
    values.uiLanguage = "ko";
    values.targetLanguage = "invalid";
    await install("install");
    assert.equal(values.uiLanguage, "ko");
    assert.equal(values.targetLanguage, "pt");
    delete values.uiLanguage;
    values.targetLanguage = "ja";
    await install("install");
    assert.equal(values.uiLanguage, "pt-BR");
    assert.equal(values.targetLanguage, "ja");

    browserLanguage = "ar-EG";
    for (const preference of ["ja", "invalid", undefined]) {
      if (preference === undefined) {
        delete values.uiLanguage;
        delete values.targetLanguage;
      } else {
        values.uiLanguage = preference;
        values.targetLanguage = preference;
      }
      await install("update");
      await Promise.all(startupListeners.map((listener) => listener()));
      assert.equal(values.uiLanguage, preference);
      assert.equal(values.targetLanguage, preference);
    }
    assert.equal(values.commentComposerTargetLanguage, "ko");
    assert.equal(values.chatComposerTargetLanguage, "en");

    values.uiLanguage = "fr";
    browserLanguage = "it-IT";
    await answered({ type: YTT.Messages.RESET_DEFAULT_SETTINGS }, settings, { ok: true });
    assert.equal(values.uiLanguage, "fr");
    assert.equal(values.targetLanguage, "it");
  } finally {
    browserLanguage = oldBrowserLanguage;
    for (const key of Object.keys(values)) {
      delete values[key];
    }
    Object.assign(values, old);
  }
});

test("the external subtitle library accepts only the new top-level settings page and strict fields", async () => {
  const list = { type: "EXTERNAL_SUBTITLE_LIST_FILES" };
  const remove = {
    type: "EXTERNAL_SUBTITLE_DELETE_FILE",
    fileHash: "fixture",
    selection: "fixture"
  };
  for (const sender of [page, legacySettings, { ...settings, frameId: 1 }]) {
    await ignored(list, sender);
    await ignored(remove, sender);
    await ignored({ type: "TRANSLATION_CACHE_USAGE" }, sender);
    await ignored({ type: "TRANSLATION_CACHE_CLEAR_ALL" }, sender);
  }
  await ignored({ ...list, videoId: "fixture0001" }, settings);
  await ignored({ type: "TRANSLATION_CACHE_CLEAR_ALL", includeAssets: true }, settings);
  await ignored({ ...remove, videoId: "fixture0001" }, settings);
  await ignored({ ...remove, fileHash: {} }, settings);
  await ignored({ ...remove, selection: [] }, settings);
});

test("update operations belong to the new top-level settings page and accept no URL", async () => {
  const settings = {
    id: chrome.runtime.id,
    origin: extension,
    url: extension + "/src/settings/settings.html",
    frameId: 0
  };
  for (const type of [
    YTT.Messages.GET_EXTENSION_UPDATE,
    YTT.Messages.CHECK_EXTENSION_UPDATE,
    YTT.Messages.DOWNLOAD_EXTENSION_UPDATE,
    YTT.Messages.SET_EXTENSION_AUTO_UPDATE
  ]) {
    const message =
      type === YTT.Messages.SET_EXTENSION_AUTO_UPDATE ? { type, enabled: false } : { type };
    for (const [payload, sender] of [
      [{ ...message, url: "https://example.invalid/release.zip" }, settings],
      [message, page],
      [message, { ...settings, frameId: 2 }],
      [message, { ...settings, url: extension + "/src/settings/legacy-settings.html" }]
    ]) {
      assert.equal(listeners[0](payload, sender, () => assert.fail("unexpected reply")), false);
    }
    const response = new Promise((resolve) =>
      assert.equal(listeners[0](message, settings, resolve), true)
    );
    assert.equal((await response).ok, true);
  }
});
