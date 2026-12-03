"use strict";

var assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  root = __dirname + "/../",
  requests = [],
  responses = [],
  fixture = require("node:crypto").randomUUID();
let listener;
globalThis.chrome = {
  tabs: {
    onActivated: { addListener() {} },
    onUpdated: { addListener() {} },
    onRemoved: { addListener() {} }
  },
  windows: { onFocusChanged: { addListener() {} } },
  action: { onClicked: { addListener: function () {} } },
  runtime: {
    id: "test-extension",
    onInstalled: { addListener: function () {} },
    onStartup: { addListener: function () {} },
    onMessage: {
      addListener(handler) {
        listener = handler;
      }
    },
    getURL: function (path) {
      return "chrome-extension://test/" + path;
    }
  },
  storage: {
    local: {
      setAccessLevel: async function () {},
      get: async function () {
        return { apiKey: fixture, modelId: "deepseek-flash" };
      },
      set: async function () {},
      remove: async function () {}
    },
    session: {
      get: async function () {
        return {};
      },
      set: async function () {}
    }
  }
};
globalThis.importScripts = function () {
  Array.prototype.forEach.call(arguments, function (file) {
    vm.runInThisContext(fs.readFileSync(root + "src/" + file.replace("../", ""), "utf8"));
  });
};
globalThis.fetch = async function (_, options) {
  requests.push(JSON.parse(options.body));
  var translations = responses.shift();
  return {
    ok: true,
    status: 200,
    json: async function () {
      return {
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify({ translations: translations }) }
          }
        ]
      };
    }
  };
};
vm.runInThisContext(fs.readFileSync(root + "src/background/service-worker.js", "utf8"));

var items = [
  {
    id: "cue-000071",
    text: "First source"
  },
  {
    id: "cue-000072",
    text: "Second source"
  }
];
const videoId = "fixture0001";
const watch = "https://www.youtube.com/watch?v=" + videoId;
const sender = {
  id: chrome.runtime.id,
  frameId: 0,
  origin: "https://www.youtube.com",
  url: watch,
  tab: { id: 7, url: watch }
};
const batch = {
  type: "TRANSLATE_SUBTITLE_BATCH",
  videoId,
  requestId: "batch",
  sessionId: "session",
  generation: 1,
  sourceLanguage: "en",
  targetLanguage: "zh-CN",
  itemsToTranslate: items
};
const output = {
  translations: items.map(({ id }, index) => ({ id, translatedText: "译文 " + index }))
};
const tick = () => new Promise(setImmediate);
function send(message, from = sender) {
  return new Promise((resolve) => {
    if (!listener(message, from, resolve)) {
      resolve(undefined);
    }
  });
}

async function checkFailures() {
  const originalFetch = globalThis.fetch;
  const scheduleTimeout = globalThis.setTimeout;
  const delays = [];
  let expire;
  let calls = 0;
  try {
    globalThis.setTimeout = (callback, delay, ...args) => {
      if (delay === YTT.Constants.API_TIMEOUT_MS) {
        expire = callback;
      }
      if (delay === 1500) {
        delays.push(delay);
        delay = 0;
      }
      return scheduleTimeout(callback, delay, ...args);
    };
    globalThis.fetch = async (_url, { signal }) => {
      calls++;
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        expire();
      });
    };
    assert.equal((await send(batch)).code, YTT.Messages.TRANSLATION_TIMEOUT);
    assert.equal(calls, 1);
    globalThis.fetch = async () => {
      calls++;
      return new Response("", { status: 429 });
    };
    const limited = await send(batch);
    assert.equal(limited.code, YTT.Messages.RATE_LIMITED);
    assert.equal(limited.status, 429);
    assert.equal(calls, 3);
    assert.deepEqual(delays, [1500]);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = scheduleTimeout;
  }
  requests.length = 0;
  responses.push(output.translations.slice(0, 1));
  const incomplete = await send(batch);
  assert.equal(incomplete.code, YTT.Messages.TRANSLATION_COUNT_MISMATCH);
  assert.equal(incomplete.splitRecommended, true);
  assert.equal(requests.length, 1);
}

async function checkCancellation() {
  const originalFetch = globalThis.fetch;
  const originalCache = YTT.TranslationCache;
  const writes = [];
  YTT.TranslationCache = {
    settings: async () => ({ enabled: true, subtitle: true, maxBytes: 10000 }),
    generation: () => 1,
    revision: () => 0,
    read: async () => new Map(),
    write: async (records, _limit, epoch) => {
      writes.push({ value: records[0].update(undefined), epoch });
      return true;
    }
  };
  function deferFetch() {
    const started = Promise.withResolvers();
    const reply = Promise.withResolvers();
    let calls = 0;
    globalThis.fetch = (_url, { signal }) => {
      calls++;
      started.resolve(signal);
      return reply.promise;
    };
    return {
      started: started.promise,
      finish: () =>
        reply.resolve(
          Response.json({
            choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }]
          })
        ),
      calls: () => calls
    };
  }
  const cancel = {
    type: "CANCEL_TRANSLATION_REQUEST",
    requestId: batch.requestId,
    sessionId: batch.sessionId
  };
  const descriptor = {
    videoId,
    trackKey: "track-en",
    captionHash: "hash",
    sourceLanguage: batch.sourceLanguage,
    modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
    targetLanguage: batch.targetLanguage,
    parserVersion: YTT.Constants.PARSER_VERSION,
    promptVersion: YTT.Constants.PROMPT_VERSION
  };
  const aborted = { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_ABORTED, aborted: true };
  try {
    const fetch = deferFetch();
    const first = send({ ...batch, descriptor });
    await tick();
    assert.equal(fetch.calls(), 1);
    const signal = await fetch.started;
    assert.deepEqual(await send({ ...cancel, sessionId: "wrong-session" }), { ok: false });
    assert.deepEqual(await send(cancel, { ...sender, tab: { ...sender.tab, id: 8 } }), {
      ok: false
    });
    const navigated = {
      ...sender,
      tab: { ...sender.tab, url: "https://www.youtube.com/watch?v=fixture0002" }
    };
    for (const [overrides, from] of [
      [{ generation: -1 }, sender],
      [{}, navigated]
    ]) {
      assert.deepEqual(await send({ ...batch, ...overrides, requestId: "stale" }, from), {
        ok: false,
        code: YTT.Messages.TRANSLATION_REQUEST_FAILED
      });
    }
    assert.equal(fetch.calls(), 1);
    assert.equal(signal.aborted, false);
    // 路由变化后仍可取消旧请求，模型迟到返回也不能写缓存。
    assert.deepEqual(await send(cancel, navigated), { ok: true });
    assert.deepEqual(await first, aborted);
    assert.equal(signal.aborted, true);
    fetch.finish();
    await tick();
    assert.deepEqual(writes, []);

    const shared = deferFetch();
    const leaving = send({ ...batch, descriptor });
    await tick();
    assert.equal(shared.calls(), 1);
    const sharedSignal = await shared.started;
    const staying = send({
      ...batch,
      descriptor,
      requestId: "other-batch",
      sessionId: "other-session"
    });
    await tick();
    assert.equal(shared.calls(), 1);
    assert.deepEqual(await send(cancel), { ok: true });
    assert.deepEqual(await leaving, aborted);
    assert.equal(sharedSignal.aborted, false);
    shared.finish();
    assert.deepEqual((await staying).data, output);
    assert.deepEqual(writes, [
      {
        value: {
          translations: Object.fromEntries(
            output.translations.map(({ id, translatedText }) => [id, translatedText])
          ),
          captionData: null
        },
        epoch: 1
      }
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    YTT.TranslationCache = originalCache;
  }
}

(async function () {
  assert.strictEqual(YTT.SubtitleTranslation.systemPrompt(false).includes("cue-000001"), false);
  var reordered = YTT.Utils.validateTranslations(
    {
      translations: [
        {
          id: items[1].id,
          translatedText: "第二条"
        },
        {
          id: items[0].id,
          translatedText: "第一条"
        }
      ]
    },
    items
  );
  assert.strictEqual(reordered.ok, true);
  assert.deepStrictEqual(
    reordered.translations.map(function (item) {
      return item.id;
    }),
    items.map(function (item) {
      return item.id;
    })
  );
  assert.strictEqual(
    YTT.Utils.validateTranslations(
      {
        translations: [
          {
            id: "cue-000001",
            translatedText: "第一条"
          }
        ]
      },
      items.slice(0, 1)
    ).translations[0].id,
    items[0].id
  );
  assert.strictEqual(
    YTT.Utils.validateTranslations(
      {
        translations: [
          {
            id: "cue-000001",
            translatedText: "第一条"
          },
          {
            id: "cue-000001",
            translatedText: "第二条"
          }
        ]
      },
      items
    ).code,
    YTT.Messages.TRANSLATION_ID_MISMATCH
  );
  assert.strictEqual(
    YTT.Utils.validateTranslations(
      {
        translations: [
          {
            id: "cue-000001",
            translatedText: "第一条"
          }
        ]
      },
      items
    ).code,
    YTT.Messages.TRANSLATION_COUNT_MISMATCH
  );

  responses.push(
    [
      {
        id: "cue-000001",
        translatedText: "第一条"
      },
      {
        id: "cue-000001",
        translatedText: "第二条"
      }
    ],
    [
      {
        id: items[0].id,
        translatedText: "第一条"
      },
      {
        id: items[1].id,
        translatedText: "第二条"
      }
    ]
  );
  var result = await translateBatch(
    {
      requestId: "request-1",
      sessionId: "session",
      videoId: "video01",
      itemsToTranslate: items,
      contextBefore: [
        {
          id: "cue-000070",
          text: "Before"
        }
      ],
      contextAfter: [
        {
          id: "cue-000073",
          text: "After"
        }
      ]
    },
    { tab: { id: 1 } }
  );
  assert.strictEqual(result.ok, true);
  assert.strictEqual(requests.length, 2);
  assert.deepStrictEqual(
    result.data.translations.map(function (item) {
      return item.id;
    }),
    items.map(function (item) {
      return item.id;
    })
  );
  var promptInput = JSON.parse(requests[0].messages[1].content);
  assert.deepStrictEqual(promptInput.contextBefore, [{ text: "Before" }]);
  assert.deepStrictEqual(promptInput.contextAfter, [{ text: "After" }]);
  requests.length = 0;
  responses.push([
    {
      id: "cue-000001",
      translatedText: "译文"
    }
  ]);
  result = await translateBatch(
    {
      requestId: "request-2",
      sessionId: "session",
      videoId: "video01",
      itemsToTranslate: items.slice(0, 1)
    },
    { tab: { id: 1 } }
  );
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.data.translations[0].id, items[0].id);
  assert.strictEqual(requests.length, 1);
  await checkFailures();
  await checkCancellation();
  console.log("Subtitle ID recovery, timeouts, retries and shared cancellation tests passed");
})().catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
