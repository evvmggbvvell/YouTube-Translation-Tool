"use strict";

var assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  root = __dirname + "/../",
  localStore = {
    modelId: "legacy-model",
    targetLanguage: "en",
    model: "legacy-model",
    apiKey: require("node:crypto").randomUUID()
  },
  requested = null;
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
    onMessage: { addListener: function () {} },
    getURL: function (path) {
      return "chrome-extension://test/" + path;
    }
  },
  storage: {
    local: {
      setAccessLevel: function () {
        return Promise.resolve();
      },
      get: async function (keys) {
        if (keys === undefined) {
          return Object.assign({}, localStore);
        }
        var list = Array.isArray(keys) ? keys : [keys],
          result = {};
        list.forEach(function (key) {
          if (Object.prototype.hasOwnProperty.call(localStore, key)) {
            result[key] = localStore[key];
          }
        });
        return result;
      },
      set: async function (values) {
        Object.assign(localStore, values);
      },
      remove: async function (keys) {
        (Array.isArray(keys) ? keys : [keys]).forEach(function (key) {
          delete localStore[key];
        });
      }
    },
    session: {
      get: async function () {
        return {};
      },
      set: async function () {},
      remove: async function () {}
    }
  }
};
globalThis.importScripts = function () {
  Array.prototype.forEach.call(arguments, function (file) {
    vm.runInThisContext(fs.readFileSync(root + "src/" + file.replace("../", ""), "utf8"));
  });
};
globalThis.fetch = async function (url, options) {
  requested = {
    url: url,
    options: options
  };
  return {
    ok: true,
    status: 200,
    json: async function () {
      return {
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                translations: [
                  {
                    id: "cue-000001",
                    translatedText: "译文"
                  }
                ]
              })
            }
          }
        ]
      };
    }
  };
};
vm.runInThisContext(fs.readFileSync(root + "src/background/service-worker.js", "utf8"), {
  filename: "src/background/service-worker.js"
});

getSettings()
  .then(function (settings) {
    assert.strictEqual(settings.modelId, "chrome-local-translator");
    assert.strictEqual(settings.targetLanguage, "en");
    assert.strictEqual(localStore.targetLanguage, "en");
    assert.strictEqual(Object.prototype.hasOwnProperty.call(localStore, "model"), false);
    localStore.modelId = "deepseek-flash";
    return apiAttempt(
      {},
      {
        itemsToTranslate: [
          {
            id: "cue-000001",
            text: "source"
          }
        ],
        contextBefore: [],
        contextAfter: []
      },
      false,
      null
    );
  })
  .then(function (result) {
    assert.strictEqual(result.ok, true);
    assert.strictEqual(JSON.parse(requested.options.body).model, "deepseek-flash");
    assert(
      JSON.parse(requested.options.body).messages[0].content.includes("繁体中文转换为简体中文")
    );
    assert.strictEqual(
      YTT.SubtitleTranslation.validateResult(
        {
          translations: [
            {
              id: "cue-000001",
              translatedText: "This is a complete sentence with many words 这是译文"
            }
          ]
        },
        [{ id: "cue-000001", text: "This is a complete sentence with many words" }],
        false,
        "zh-CN",
        "stop"
      ).code,
      YTT.Messages.TRANSLATION_INCOMPLETE
    );
    assert(
      YTT.Logger.formatLog({
        timestamp: Date.now(),
        message: "请求",
        details: { modelId: "deepseek-flash" }
      }).indexOf("model=deepseek-flash") >= 0
    );
    return apiAttempt(
      { targetLanguage: "ja" },
      { itemsToTranslate: [{ id: "cue-000001", text: "source" }] },
      false,
      null
    );
  })
  .then(function (result) {
    assert.strictEqual(result.ok, true);
    var body = JSON.parse(requested.options.body);
    assert.strictEqual(body.model, "deepseek-flash");
    assert(body.messages[0].content.includes("日本語 (ja)"));
    assert(body.messages[0].content.includes("翻译准确性优先于语言流畅性。"));
    assert(YTT.SubtitleTranslation.systemPrompt(false, "en").includes("English (en)"));
    assert(YTT.Utils.sourceMatchesTarget("en-US", "en"));
    assert(!YTT.Utils.sourceMatchesTarget("zh-TW", "zh-CN"));
    assert(
      YTT.SubtitleTranslation.validateResult(
        {
          translations: [
            {
              id: "cue-000001",
              translatedText: "This is a complete sentence with many words 日本語の訳"
            }
          ]
        },
        [{ id: "cue-000001", text: "This is a complete sentence with many words" }],
        false,
        "ja",
        "stop"
      ).ok
    );
    localStore.modelId = "gemini";
    requested = null;
    return translateBatch(
      {
        targetLanguage: "en",
        itemsToTranslate: [{ id: "cue-000001", text: "字幕" }]
      },
      { tab: { id: 1 } }
    );
  })
  .then(function (result) {
    assert.deepStrictEqual(result, { ok: false, code: YTT.Messages.MODEL_UNAVAILABLE });
    assert.strictEqual(requested, null);
    // 验证 HTTP 400 内容审核响应与普通 HTTP 400 的精确区分
    const originalFetch = global.fetch;
    return (async () => {
      try {
        global.fetch = async () => ({
          ok: false,
          status: 400,
          async text() {
            return JSON.stringify({
              error: {
                message: "Content Exists Risk",
                type: "invalid_request_error",
                code: "content_filter"
              }
            });
          }
        });
        const filteredRes = await fetchDeepSeek("chat", {
          body: JSON.stringify({ model: "deepseek-chat" }),
          signal: new AbortController().signal,
          tabId: 1
        });
        assert.strictEqual(filteredRes.ok, false);
        assert.strictEqual(filteredRes.status, 400);
        assert.strictEqual(filteredRes.contentFiltered, true);

        global.fetch = async () => ({
          ok: false,
          status: 400,
          async text() {
            return JSON.stringify({
              error: {
                message: "Invalid model parameter",
                type: "invalid_request_error",
                code: "invalid_request_error"
              }
            });
          }
        });
        const plain400Res = await fetchDeepSeek("chat", {
          body: JSON.stringify({ model: "deepseek-chat" }),
          signal: new AbortController().signal,
          tabId: 1
        });
        assert.strictEqual(plain400Res.ok, false);
        assert.strictEqual(plain400Res.status, 400);
        assert.strictEqual(plain400Res.contentFiltered, undefined);
      } finally {
        global.fetch = originalFetch;
      }
      console.log("DeepSeek model and payload tests passed");
    })();
  })
  .catch(function (error) {
    console.error(error);
    process.exitCode = 1;
  });
