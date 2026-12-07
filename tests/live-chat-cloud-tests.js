"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

for (const file of [
  "src/shared/constants.js",
  "src/shared/messages.js",
  "src/shared/utils.js",
  "src/shared/live-chat-cloud-protocol.js",
  "src/background/live-chat-cloud-admission.js",
  "src/background/live-chat-foreground.js",
  "src/background/live-chat-cloud-translation.js"
]) {
  vm.runInThisContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), { filename: file });
}

const codes = YTT.Messages;
const minute = 60000;
const sessionKey = "liveChatCloudAdmissionV1";
const totalKey = "liveChatCloudUsageV1";

function storage() {
  function area() {
    const data = {};
    return {
      data,
      async get(key) {
        return data[key] === undefined ? {} : { [key]: structuredClone(data[key]) };
      },
      async remove(key) {
        delete data[key];
      },
      async set(value) {
        Object.assign(data, structuredClone(value));
      }
    };
  }
  global.chrome = { storage: { local: area(), session: area() } };
  return chrome.storage;
}

function setup() {
  const stored = storage();
  const start = 100000000;
  let time = start;
  let next = 0;
  const now = () => time;
  const create = () => YTT.LiveChatCloudAdmission.createAdmission({ now });
  const job = ({ tabId = 1, videoId = "fixture0004", source = "auto" } = {}) => ({
    current: () => true,
    tabId,
    videoId,
    source,
    deadline: time + 8000,
    requestId: "job-" + ++next
  });
  return {
    stored,
    start,
    now,
    create,
    job,
    advance: (ms) => {
      time += ms;
    }
  };
}

test("setup preserves the independent local default and a followed placeholder", () => {
  const constants = YTT.Constants;
  assert.equal(
    constants.liveChatEffectiveModel(undefined, "deepseek-flash"),
    "chrome-local-translator"
  );
  assert.equal(
    constants.liveChatEffectiveModel("garbage", "deepseek-flash"),
    "chrome-local-translator"
  );
  assert.equal(constants.liveChatEffectiveModel("follow-global", "openai"), "openai");
  assert.equal(
    constants.liveChatEffectiveModel("follow-global", "deepseek-flash"),
    "deepseek-flash"
  );
  assert.equal(
    constants.liveChatEffectiveModel("deepseek-flash", "chrome-local-translator"),
    "deepseek-flash"
  );
});

test("legacy exhausted usage and minute counters are removed without discarding active leases", async () => {
  const { stored, start, create, job, advance } = setup();
  stored.local.data[totalKey] = { start, auto: 120, total: 160 };
  stored.local.data.unrelated = "kept";
  stored.session.data[sessionKey] = {
    requests: [
      ...Array.from({ length: 16 }, (_, id) => ({
        id,
        tab: 1,
        room: "fixture0004",
        auto: true,
        at: start - 1,
        lease: 0
      })),
      { id: "active", tab: 2, room: "fixture0008", auto: true, at: start - 1, lease: start + 100 }
    ]
  };
  let admission = create();
  assert.equal((await admission.reserve(job({ tabId: 2 }))).code, codes.LIVE_CHAT_CLOUD_BUSY);
  assert.equal(stored.session.data[sessionKey].requests, undefined);
  assert.equal(stored.session.data[sessionKey].leases.length, 1);
  assert.equal(stored.local.data[totalKey], undefined);
  assert.equal(stored.local.data.unrelated, "kept");
  advance(101);
  for (let i = 0; i < 170; i++) {
    const request = job({ source: i < 163 ? "auto" : "manual" });
    assert.deepEqual(await admission.reserve(request), {});
    await admission.finish(request, { ok: true });
    advance(100);
    if (i === 125) {
      admission = create();
    }
  }
  assert.deepEqual(stored.session.data[sessionKey].leases, []);
});

test("both sources share room, tab, and global leases across restarts and preserve Retry-After", async () => {
  const { create, job, advance, now } = setup();
  let admission = create();
  const first = job();
  assert.deepEqual(await admission.reserve(first), {});
  admission = create();
  assert.equal(
    (await admission.reserve(job({ tabId: 3, source: "manual" }))).code,
    codes.LIVE_CHAT_CLOUD_BUSY
  );
  assert.equal(
    (await admission.reserve(job({ videoId: "fixture0008" }))).code,
    codes.LIVE_CHAT_CLOUD_BUSY
  );
  const second = job({ tabId: 3, videoId: "fixture0008" });
  assert.deepEqual(await admission.reserve(second), {});
  assert.equal(
    (await admission.reserve(job({ tabId: 8, videoId: "fixture0009" }))).code,
    codes.LIVE_CHAT_CLOUD_BUSY
  );
  await admission.finish(first, { status: 429, retryAfterMs: 61000 });
  admission = create();
  await admission.finish(second, { ok: true });
  for (const source of ["manual", "auto"]) {
    assert.deepEqual(await admission.reserve(job({ source })), {
      code: codes.LIVE_CHAT_CLOUD_BACKOFF,
      retryAt: now() + 61000
    });
  }
  advance(61000);
  assert.deepEqual(await admission.reserve(job()), {});
});

test("foreground tracks actual focus, active tabs, minimization, and stale queries", async () => {
  let tabEvent;
  let focusEvent;
  let notifications = 0;
  let currentWindow = 1;
  let minimized = false;
  let activeTab = 1;
  let release;
  const config = {
    tabs: {
      onActivated: {
        addListener: (fn) => {
          tabEvent = fn;
        }
      },
      async get(id) {
        return { active: id === activeTab || id === 2, windowId: id === 2 ? 2 : 1 };
      }
    },
    windows: {
      WINDOW_ID_NONE: -1,
      onFocusChanged: {
        addListener: (fn) => {
          focusEvent = fn;
        }
      },
      async get(id) {
        if (release)
          await new Promise((resolve) => {
            release = resolve;
          });
        return { focused: currentWindow === id, state: minimized ? "minimized" : "normal" };
      }
    },
    invalidate: () => {
      notifications++;
    }
  };
  let tracker = YTT.LiveChatForeground.createTracker(config);
  assert.equal(await tracker.isForeground(1), true);
  assert.equal(await tracker.isForeground(2), false);
  activeTab = 3;
  tabEvent();
  assert.equal(await tracker.isForeground(1), false);
  currentWindow = 2;
  focusEvent(2);
  assert.equal(await tracker.isForeground(2), true);
  focusEvent(-1);
  assert.equal(await tracker.isForeground(2), false);
  focusEvent(2);
  minimized = true;
  assert.equal(await tracker.isForeground(2), false);
  minimized = false;
  release = () => {};
  const before = tracker.isForeground(2);
  await Promise.resolve();
  focusEvent(1);
  release();
  release = undefined;
  assert.equal(await before, false);
  assert.equal(notifications, 6);
  currentWindow = 0;
  tracker = YTT.LiveChatForeground.createTracker(config);
  assert.equal(await tracker.isForeground(2), false);
  assert.equal(notifications, 7);
});

test("an automatic live request rechecks foreground after the document proof", async () => {
  storage();
  const videoId = "fixture0004";
  const url = "https://www.youtube.com/live_chat?v=" + videoId;
  const sender = {
    tab: { id: 1, url },
    url,
    frameId: 0,
    documentId: "doc-1",
    documentLifecycle: "active"
  };
  let foreground = true;
  let requests = 0;
  chrome.tabs = {
    async get() {
      return { url };
    },
    async sendMessage() {
      foreground = false;
      return { ok: true };
    }
  };
  const settings = {
    engine: "deepseek-flash",
    selection: "deepseek-flash",
    targetLanguage: "zh-CN",
    enabled: true
  };
  const handler = YTT.LiveChatCloudTranslation.createHandler({
    getSettings: async () => settings,
    isForeground: async () => foreground,
    shared: {
      register: () => ({ signal: new AbortController().signal, release() {} })
    },
    admission: YTT.LiveChatCloudAdmission.createAdmission(),
    hasOnlyFields: (value, fields) => Object.keys(value).every((key) => fields.includes(key)),
    async fetchDeepSeek(_operation, { admission }) {
      assert.deepEqual(await admission.reserve(), {});
      if (!(await admission.current())) {
        return { code: codes.TRANSLATION_REQUEST_ABORTED };
      }
      requests++;
      return {
        ok: true,
        status: 200,
        payload: {
          choices: [
            {
              finish_reason: "stop",
              message: { content: '{"translations":[{"id":"a","translatedText":"译文"}]}' }
            }
          ]
        }
      };
    }
  });
  const batch = {
    videoId,
    sessionId: handler.open(sender, videoId, settings),
    generation: 1,
    requestId: "auto-request",
    source: "auto",
    targetLanguage: "zh-CN",
    deadline: Date.now() + 15000,
    items: [{ id: "a", text: "hello" }]
  };
  assert.equal(
    (await handler.translate(batch, sender, videoId)).code,
    codes.TRANSLATION_REQUEST_ABORTED
  );
  assert.equal(requests, 0);
  assert.equal(
    (
      await handler.translate(
        {
          ...batch,
          source: "manual",
          requestId: "manual-request"
        },
        sender,
        videoId
      )
    ).ok,
    true
  );
  assert.equal(requests, 1);
});

test("replacing a live language session releases its lease without timeout backoff", async () => {
  const { session } = storage();
  const videoId = "fixture0004";
  const url = "https://www.youtube.com/live_chat?v=" + videoId;
  const sender = { tab: { id: 1, url }, url, frameId: 0, documentId: "doc-1" };
  chrome.tabs = {
    get: async () => ({ url }),
    sendMessage: async () => ({ ok: true })
  };
  const requests = new Map();
  const dispatched = Promise.withResolvers();
  const settings = {
    engine: "deepseek-flash",
    selection: "deepseek-flash",
    targetLanguage: "zh-CN",
    enabled: true
  };
  const handler = YTT.LiveChatCloudTranslation.createHandler({
    getSettings: async () => settings,
    isForeground: async () => true,
    shared: {
      register(_tab, requestId) {
        const controller = new AbortController();
        requests.set(requestId, controller);
        return { signal: controller.signal, release: () => requests.delete(requestId) };
      },
      cancel(_tab, requestId) {
        requests.get(requestId).abort();
      }
    },
    admission: YTT.LiveChatCloudAdmission.createAdmission(),
    hasOnlyFields: (value, fields) => Object.keys(value).every((key) => fields.includes(key)),
    async fetchDeepSeek(_operation, { admission, signal }) {
      const denial = await admission.reserve();
      if (denial.code) {
        return denial;
      }
      if (settings.targetLanguage === "zh-CN") {
        dispatched.resolve();
        await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
        return { code: codes.TRANSLATION_TIMEOUT };
      }
      return {
        ok: true,
        status: 200,
        payload: {
          choices: [
            {
              finish_reason: "stop",
              message: { content: '{"translations":[{"id":"a","translatedText":"譯文"}]}' }
            }
          ]
        }
      };
    }
  });
  const batch = (requestId) => ({
    videoId,
    sessionId: handler.open(sender, videoId, settings),
    generation: 1,
    requestId,
    source: "auto",
    targetLanguage: settings.targetLanguage,
    deadline: Date.now() + 15000,
    items: [{ id: "a", text: "hello" }]
  });
  const old = handler.translate(batch("old-language"), sender, videoId);
  await dispatched.promise;
  settings.targetLanguage = "zh-TW";
  const next = batch("new-language");
  assert.equal((await old).code, codes.TRANSLATION_REQUEST_ABORTED);
  assert.deepEqual(session.data[sessionKey].leases, []);
  assert.equal(session.data[sessionKey].pauses.deepseek, null);
  assert.equal((await handler.translate(next, sender, videoId)).ok, true);
});

test("bounded payload is private and rejects truncated, malformed and duplicate outputs", () => {
  const { requestBody, parseResponse } = YTT.LiveChatCloudTranslation;
  const { bodyText, validItems, limits } = YTT.LiveChatCloudProtocol;
  const isPlain = (object, fields) =>
    object && Object.keys(object).every((key) => fields.includes(key));
  const text = bodyText("안녕하세요! @identity https://www.youtube.com/@profile 12:00");
  assert.equal(text, "안녕하세요!");
  const items = Array.from({ length: 20 }, (_, i) => ({
    id: "i" + i,
    text: "오늘 좋은 하루입니다".repeat(10).slice(0, 120).padEnd(120, "話")
  }));
  assert.equal(
    items.reduce((n, item) => n + item.text.length, 0),
    2400
  );
  assert.ok(validItems(items, isPlain));
  assert.ok(Buffer.byteLength(requestBody(items, "zh-CN")) <= limits.bodyBytes);
  const body = JSON.parse(requestBody(items, "zh-CN"));
  assert.equal(body.max_tokens, 1024);
  assert.match(body.messages[0].content, /不得将陌生实体替换为更知名的相似实体/);
  assert.deepEqual(Object.keys(JSON.parse(body.messages[1].content)), ["targetLanguage", "items"]);
  assert.equal(validItems([{ id: "i0", text, author: "somebody" }], isPlain), false);
  const choices = (rows, finish_reason = "stop") => ({
    choices: [
      {
        finish_reason,
        message: { content: JSON.stringify({ translations: rows }) }
      }
    ]
  });
  const rows = [
    { id: "i3", translatedText: "第四条" },
    { id: "i0", translatedText: "第一条" },
    { id: "i0", translatedText: "重复" },
    { id: "not-requested", translatedText: "未知" },
    { id: "i2", translatedText: "太长".repeat(500) },
    { id: "i1", translatedText: "第二条" }
  ];
  assert.deepEqual(parseResponse(choices(rows), items, { requestId: "job" }).translations, [
    { id: "i1", translatedText: "第二条" },
    { id: "i3", translatedText: "第四条" }
  ]);
  assert.equal(
    parseResponse(choices(rows, "length"), items, {}).code,
    codes.TRANSLATION_OUTPUT_TRUNCATED
  );
  assert.equal(
    parseResponse(
      { choices: [{ finish_reason: "stop", message: { content: '{"broken' } }] },
      items,
      {}
    ).ok,
    false
  );
});

test("credential revisions, HTTP 402 and network failures preserve shared safeguards", async () => {
  const { job, create, advance } = setup();
  const admission = create();
  await admission.finish(job(), { code: codes.EMPTY_API_KEY });
  assert.equal((await admission.reserve(job())).code, codes.EMPTY_API_KEY);
  await admission.credentialsChanged();
  const old = { ...job(), credentialRevision: admission.credentialRevision() };
  assert.deepEqual(await admission.reserve(old), {});
  await admission.credentialsChanged();
  await admission.finish(old, { status: 401 });
  const current = { ...job(), credentialRevision: admission.credentialRevision() };
  assert.deepEqual(await admission.reserve(current), {});
  await admission.finish(current, { status: 403 });
  assert.equal((await admission.reserve(job())).code, codes.INVALID_API_KEY);
  await admission.credentialsChanged();
  const insufficient = job();
  assert.deepEqual(await admission.reserve(insufficient), {});
  await admission.finish(insufficient, { status: 402 });
  for (const source of ["manual", "auto"]) {
    assert.equal((await admission.reserve(job({ source }))).code, codes.LIVE_CHAT_CLOUD_BALANCE);
  }
  advance(minute);
  const network = job();
  assert.deepEqual(await admission.reserve(network), {});
  await admission.finish(network, { code: codes.NETWORK_ERROR });
  assert.equal((await admission.reserve(job())).code, codes.LIVE_CHAT_CLOUD_BACKOFF);
  advance(2000);
  assert.deepEqual(await admission.reserve(job()), {});
});
