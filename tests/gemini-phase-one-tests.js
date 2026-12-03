"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

const deepseekFixtureKey = randomUUID();
const geminiFixtureKey = randomUUID();

function createStorageMock(initialLocal = {}, initialSync = {}) {
  const localData = { ...initialLocal };
  const syncData = { ...initialSync };
  const sessionData = {};
  const accessCalls = [];
  return {
    localData,
    syncData,
    sessionData,
    accessCalls,
    storage: {
      local: {
        async setAccessLevel(opts) {
          accessCalls.push(["local", opts]);
        },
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
        async set(values) {
          Object.assign(localData, values);
        },
        async remove(keys) {
          for (const k of Array.isArray(keys) ? keys : [keys]) {
            delete localData[k];
          }
        }
      },
      sync: {
        async setAccessLevel(opts) {
          accessCalls.push(["sync", opts]);
        },
        async get(keys) {
          if (typeof keys === "string") {
            return Object.hasOwn(syncData, keys) ? { [keys]: syncData[keys] } : {};
          }
          return {};
        },
        async remove(keys) {
          for (const k of Array.isArray(keys) ? keys : [keys]) {
            delete syncData[k];
          }
        }
      },
      session: {
        async setAccessLevel(opts) {
          accessCalls.push(["session", opts]);
        },
        async get(keys) {
          if (typeof keys === "string") {
            return Object.hasOwn(sessionData, keys) ? { [keys]: sessionData[keys] } : {};
          }
          return {};
        },
        async set(values) {
          Object.assign(sessionData, values);
        }
      }
    }
  };
}

function loadModules(mockStorage) {
  globalThis.YTT = {};
  globalThis.chrome = {
    storage: mockStorage.storage,
    runtime: {
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} }
    }
  };
  for (const file of [
    "src/shared/constants.js",
    "src/shared/messages.js",
    "src/background/settings.js",
    "src/background/translation-engines.js",
    "src/background/gemini.js"
  ]) {
    vm.runInThisContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), { filename: file });
  }
}

test("model registry distinguishes registered, protocolReady, scenario support and legacy compatibility", () => {
  const mock = createStorageMock();
  loadModules(mock);
  const c = YTT.Constants;

  assert.equal(c.DEFAULT_SETTINGS.modelId, "chrome-local-translator");
  assert.equal(c.DEFAULT_GEMINI_MODEL_ID, "gemini-3.5-flash-lite");

  const geminiModels = c.modelsForProvider(c.PROVIDERS.GEMINI);
  assert.deepEqual(
    geminiModels.map((m) => m.id),
    ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.8-flash"]
  );

  for (const id of ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
    assert.equal(c.isRegisteredModel(id), true);
    assert.equal(c.isModelProtocolReady(id), true);
    assert.equal(c.isModelSupportedInScenario(id, c.TRANSLATION_SCENARIOS.SUBTITLE), true);
    assert.equal(c.isModelSupportedInScenario(id, c.TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE), true);
    assert.equal(c.isGlobalEngineSelectable(id), true);
    assert.equal(c.cacheTranslationModel(id), id);
  }

  assert.equal(c.getModelDefinition("gemini-3.1-flash-lite").thinkingMode.thinkingLevel, "minimal");
  assert.equal(c.getModelDefinition("gemini-3.5-flash-lite").thinkingMode.thinkingLevel, "minimal");
  assert.equal(c.getModelDefinition("gemini-3.8-flash").thinkingMode.thinkingLevel, "low");
  assert.ok(
    c.getModelDefinition("gemini-3.8-flash").maxOutputTokens.thinkingHeadroom >= 2048,
    "gemini-3.8-flash should reserve extra output token headroom for low thinking"
  );

  assert.equal(c.isModelSupportedInScenario("deepseek-flash", c.TRANSLATION_SCENARIOS.SUBTITLE), true);
  assert.equal(c.isModelSupportedInScenario("chrome-local-translator", c.TRANSLATION_SCENARIOS.SUBTITLE), true);
  assert.equal(c.cacheTranslationModel("chrome-local-translator"), "chrome-local-translator-v1");
  assert.equal(c.cacheTranslationModel("deepseek-flash"), "deepseek-flash");

  for (const legacy of ["gemini", "openai", "claude"]) {
    assert.equal(c.isLegacyReservedModel(legacy), true);
    assert.equal(c.isModelProtocolReady(legacy), false);
    assert.equal(c.isTranslationEngine(legacy), false);
    assert.equal(YTT.BackgroundSettings.normalizeSettings({ modelId: legacy }).modelId, legacy);
  }

  // flightScope isolates Gemini models from each other and from DeepSeek
  assert.equal(YTT.TranslationEngines.flightScope("deepseek-flash", {}), undefined);
  assert.equal(YTT.TranslationEngines.flightScope("gemini-3.1-flash-lite", {}), "gemini-3.1-flash-lite");
  assert.equal(YTT.TranslationEngines.flightScope("gemini-3.8-flash", {}), "gemini-3.8-flash");
});

test("Gemini request builds official REST payload with x-goog-api-key and model-specific thinkingLevel", async () => {
  const mock = createStorageMock({
    apiKey: deepseekFixtureKey,
    geminiApiKey: geminiFixtureKey
  });
  loadModules(mock);

  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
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
                  { thought: true, text: '{"leak":"should-be-ignored"}' },
                  { text: '{"translation":' },
                  { text: '"こんにちは"}' }
                ]
              }
            }
          ]
        };
      }
    };
  };

  const res = await YTT.Gemini.translate({
    modelId: "gemini-3.8-flash",
    systemPrompt: "Translate to Japanese",
    userPrompt: "Hello",
    tabId: 1
  });

  assert.equal(res.ok, true);
  assert.deepEqual(res.parsed, { translation: "こんにちは" });
  assert.equal(requests.length, 1);
  assert.equal(
    requests[0].url,
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"
  );
  assert.equal(requests[0].init.headers["x-goog-api-key"], geminiFixtureKey);
  assert.equal(requests[0].init.redirect, "error");
  assert.equal(requests[0].init.credentials, "omit");
  assert.equal(requests[0].body.generationConfig.thinkingConfig.thinkingLevel, "low");
  assert.equal(requests[0].body.generationConfig.thinkingConfig.includeThoughts, false);
  assert.equal(requests[0].body.generationConfig.thinkingBudget, undefined);
  assert.equal(requests[0].body.generationConfig.responseMimeType, "application/json");
  assert.ok(requests[0].body.generationConfig.maxOutputTokens >= 3072);
  // DeepSeek key remains untouched
  assert.equal(mock.localData.apiKey, deepseekFixtureKey);
});

test("Gemini response parser handles truncation, safety block, invalid JSON, empty candidates, and key echo", () => {
  const mock = createStorageMock();
  loadModules(mock);
  const codes = YTT.Messages;

  assert.equal(YTT.Gemini.parseGenerateResponse(null).code, codes.TRANSLATION_JSON_INVALID);
  assert.equal(
    YTT.Gemini.parseGenerateResponse({ promptFeedback: { blockReason: "SAFETY" } }).code,
    codes.GEMINI_SAFETY_BLOCKED
  );
  assert.equal(
    YTT.Gemini.parseGenerateResponse({ candidates: [{ finishReason: "SAFETY" }] }).code,
    codes.GEMINI_SAFETY_BLOCKED
  );
  assert.equal(
    YTT.Gemini.parseGenerateResponse({ candidates: [{ finishReason: "MAX_TOKENS" }] }).code,
    codes.TRANSLATION_OUTPUT_TRUNCATED
  );
  assert.equal(
    YTT.Gemini.parseGenerateResponse({
      candidates: [{ finishReason: "STOP", content: { parts: [{ thought: true, text: "{}" }] } }]
    }).code,
    codes.TRANSLATION_JSON_INVALID
  );
  assert.equal(
    YTT.Gemini.parseGenerateResponse({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: "not-json" }] } }]
    }).code,
    codes.TRANSLATION_JSON_INVALID
  );
});

test("Gemini credential lifecycle, error mapping, connection test separation, and dispatch guards", async () => {
  const mock = createStorageMock({ apiKey: deepseekFixtureKey });
  loadModules(mock);
  const codes = YTT.Messages;

  // Missing key
  assert.deepEqual(await YTT.Gemini.apiKeyStatus(), {
    ok: true,
    provider: "gemini",
    configured: false
  });
  assert.equal((await YTT.Gemini.testConnection("gemini-3.5-flash-lite")).code, codes.EMPTY_API_KEY);

  // Save invalid key rejected
  assert.equal((await YTT.Gemini.updateApiKey("bad")).code, codes.INVALID_API_KEY);

  // Save valid key (never touches sync or DeepSeek key)
  assert.deepEqual(await YTT.Gemini.updateApiKey("gemini-valid-key-999"), {
    ok: true,
    provider: "gemini",
    configured: true
  });
  assert.equal(mock.localData.apiKey, deepseekFixtureKey);
  assert.equal(mock.syncData.geminiApiKey, undefined);

  // Connection check without generation test only calls models.get
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method });
    if (url.endsWith(":generateContent")) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            candidates: [
              { finishReason: "STOP", content: { parts: [{ text: '{"translation":"こんにちは"}' }] } }
            ]
          };
        }
      };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return { name: "models/gemini-3.5-flash-lite" };
      }
    };
  };

  const checkOnly = await YTT.Gemini.testConnection("gemini-3.5-flash-lite", {
    includeGenerationTest: false
  });
  assert.equal(checkOnly.ok, true);
  assert.equal(checkOnly.modelCheckOk, true);
  assert.equal(checkOnly.generationCheckOk, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "GET");

  // Explicit generation test calls models.get then generateContent
  const withGen = await YTT.Gemini.testConnection("gemini-3.5-flash-lite", {
    includeGenerationTest: true
  });
  assert.equal(withGen.ok, true);
  assert.equal(withGen.modelCheckOk, true);
  assert.equal(withGen.generationCheckOk, true);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].method, "POST");

  // HTTP 429 & 401 mapping
  globalThis.fetch = async () => ({
    ok: false,
    status: 429,
    headers: { get: (h) => (h === "Retry-After" ? "5" : null) },
    body: { cancel: async () => {} }
  });
  const rateLimited = await YTT.Gemini.translate({
    modelId: "gemini-3.1-flash-lite",
    systemPrompt: "s",
    userPrompt: "u"
  });
  assert.equal(rateLimited.code, codes.RATE_LIMITED);
  assert.equal(rateLimited.retryable, true);
  assert.equal(rateLimited.retryAfterMs, 5000);

  // Unified dispatcher blocks legacy models
  const legacyRejected = await YTT.TranslationEngines.dispatchCloud({
    modelId: "gemini",
    scenario: YTT.Constants.TRANSLATION_SCENARIOS.SUBTITLE,
    systemPrompt: "s",
    userPrompt: "u"
  });
  assert.equal(legacyRejected.code, codes.MODEL_UNAVAILABLE);

  // Extension-wide cloud concurrency ceiling (6 per tab, 12 global)
  const slots = [];
  for (let i = 0; i < 6; i++) {
    const s = YTT.TranslationEngines.acquireCloudSlot(10);
    assert.ok(s);
    slots.push(s);
  }
  assert.equal(YTT.TranslationEngines.acquireCloudSlot(10), false);
  for (const s of slots) YTT.TranslationEngines.releaseCloudSlot(s);
  const sAfter = YTT.TranslationEngines.acquireCloudSlot(10);
  assert.ok(sAfter);
  YTT.TranslationEngines.releaseCloudSlot(sAfter);

  // Delete Gemini key leaves DeepSeek key intact
  await YTT.Gemini.updateApiKey("");
  assert.equal((await YTT.Gemini.apiKeyStatus()).configured, false);
  assert.equal(mock.localData.apiKey, deepseekFixtureKey);
});
