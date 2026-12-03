"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

function fixture(apiAttempt) {
  const hits = new Map();
  let epoch = 0;
  const preferences = { enabled: true };
  const cachePreferences = { enabled: true, maxBytes: 123 };
  const context = vm.createContext({
    crypto,
    TextEncoder,
    AbortController,
    chrome: {
      storage: {
        local: {
          get: async () => ({
            translateVideoDescription: preferences.enabled,
            modelId: "deepseek-flash",
            targetLanguage: "zh-CN"
          })
        }
      }
    },
    YTT: {
      Utils: { languageLabel: (language) => language },
      TranslationCache: {
        generation: () => epoch,
        settings: async () => cachePreferences,
        read: async (keys) => new Map(keys.map((key) => [key, hits.get(key)])),
        write: async (records, limit, generation, signal) => {
          assert.equal(limit, cachePreferences.maxBytes);
          if (generation === epoch && !signal.aborted) {
            records.forEach(({ key, update }) => hits.set(key, update()));
            return true;
          }
          return false;
        }
      }
    }
  });
  for (const path of [
    "shared/subtitle-appearance.js",
    "shared/constants.js",
    "shared/messages.js",
    "background/settings.js",
    "background/shared-translation-requests.js",
    "background/video-description-translation.js"
  ]) {
    vm.runInContext(readFileSync(join(__dirname, "..", "src", path), "utf8"), context);
  }
  const coordinator = context.YTT.SharedTranslationRequests.createCoordinator({
    isTranslation: (value) => typeof value === "string" && Boolean(value.trim())
  });
  const translate = context.YTT.VideoDescriptionTranslation.createHandler({
    apiAttempt,
    sharedTranslationRequests: coordinator
  });
  return {
    translate: async (message, lookup = false, tabId = 1, report) =>
      JSON.parse(JSON.stringify(await translate(message, lookup, tabId, undefined, report))),
    cancel: (tabId, requestId) => coordinator.cancel(tabId, requestId, "video-description"),
    hits,
    preferences,
    cachePreferences,
    clear() {
      epoch++;
      hits.clear();
    }
  };
}

const request = {
  videoId: "fixture0001",
  requestId: "fixture-request",
  modelId: "deepseek-flash",
  targetLanguage: "zh-CN",
  source: "full source",
  parts: Array.from(
    { length: 10 },
    (_, index) => "Paragraph " + index + " " + "words ".repeat(70).trim()
  )
};

function success(message, validate) {
  return validate(
    {
      translations: [...message.itemsToTranslate].reverse().map(({ id }) => ({
        id,
        translatedText: "译 " + id
      }))
    },
    message.itemsToTranslate,
    "stop"
  );
}

test("playlist preview and full caches are isolated from each other and from videos", async () => {
  let calls = 0;
  const sample = fixture(async (_settings, message, _strict, _signal, _prompt, _tab, validate) => {
    calls++;
    return success(message, validate);
  });
  const video = { ...request, parts: ["A playlist description"] };
  const full = { ...video, videoId: undefined, playlistId: request.videoId };
  const preview = { ...full, preview: true };
  await sample.translate(preview);
  for (const message of [full, video, { ...preview, playlistId: "PLdifferent" }]) {
    assert.deepEqual(await sample.translate(message, true), { ok: true, translations: null });
  }
  await sample.translate(full);
  await sample.translate(video);
  for (const message of [preview, full, video]) {
    assert.deepEqual(await sample.translate(message, true), {
      ok: true,
      translations: ["译 description-0"]
    });
  }
  assert.equal(calls, 3);
  assert.deepEqual(
    [...sample.hits.keys()].map((key) => JSON.parse(key)[0]),
    ["playlist-description-preview", "playlist-description", "description"]
  );
});

test("long descriptions use bounded batches, context, stable IDs and an exact cache identity", async () => {
  const batches = [];
  const sample = fixture(async (_settings, message, _strict, _signal, prompt, _tab, validate) => {
    assert.match(prompt, /视频简介/);
    assert.ok(message.itemsToTranslate.reduce((sum, item) => sum + item.text.length, 0) <= 1250);
    batches.push(message);
    return success(message, validate);
  });
  assert.deepEqual(await sample.translate(request, true), { ok: true, translations: null });
  assert.equal(batches.length, 0);
  const response = await sample.translate(request);
  assert.deepEqual(response, {
    ok: true,
    translations: request.parts.map((_, index) => "译 description-" + index)
  });
  assert.ok(batches.length > 1);
  assert.match(batches[1].contextBefore[0].text, /→ 译 description-/);
  assert.ok(batches[0].contextAfter.length);
  const calls = batches.length;
  assert.deepEqual(await sample.translate(request), response);
  assert.equal(batches.length, calls);
  for (const change of [
    { videoId: "fixture0002" },
    { source: "changed" },
    { parts: ["different"] }
  ]) {
    assert.deepEqual(await sample.translate({ ...request, ...change }, true), {
      ok: true,
      translations: null
    });
  }
  assert.deepEqual(await sample.translate({ ...request, targetLanguage: "en" }, true), {
    ok: false,
    code: "TRANSLATION_REQUEST_ABORTED"
  });
  sample.preferences.enabled = false;
  assert.equal((await sample.translate(request)).code, "TRANSLATION_REQUEST_ABORTED");
  assert.equal(sample.hits.size, 1);
  sample.preferences.enabled = true;
  sample.cachePreferences.enabled = false;
  assert.deepEqual(await sample.translate(request, true), { ok: true, translations: null });
});

test("invalid, missing, duplicate and multiline model items fail atomically", async () => {
  for (const bad of [
    () => [],
    (items) => items.map(() => ({ id: "unknown", translatedText: "译" })),
    (items) => items.map(() => ({ id: items[0].id, translatedText: "译" })),
    (items) => items.map(({ id }) => ({ id, translatedText: "第一行\n第二行" }))
  ]) {
    let count = 0;
    const sample = fixture(
      async (_settings, message, _strict, _signal, _prompt, _tab, validate) => {
        if (++count === 2) {
          return validate(
            { translations: bad(message.itemsToTranslate) },
            message.itemsToTranslate,
            "stop"
          );
        }
        return success(message, validate);
      }
    );
    assert.deepEqual(await sample.translate(request), {
      ok: false,
      code: "TRANSLATION_INCOMPLETE"
    });
    assert.equal(sample.hits.size, 0);
  }
});

test("diagnostics retain dispatched batches and validation failure without treating partial work as complete", async () => {
  let attempts = 0;
  const sample = fixture(
    async (_settings, message, _strict, _signal, _prompt, _tab, validate, _sender, onDispatch) => {
      onDispatch("deepseek-flash");
      if (++attempts === 2) {
        return validate({ translations: [] }, message.itemsToTranslate, "stop");
      }
      return success(message, validate);
    }
  );
  const events = [];
  const result = await sample.translate(request, false, 1, (stage, details) =>
    events.push({ stage, ...details })
  );
  assert.equal(result.code, "TRANSLATION_INCOMPLETE");
  assert.equal(sample.hits.size, 0);
  assert.equal(events.filter(({ stage }) => stage === "engine-dispatch").length, 2);
  const batches = events.filter(({ stage }) => stage === "batch-end");
  assert.deepEqual(
    batches.map(({ validation, attempts: count }) => [validation, count]),
    [
      ["passed", 1],
      ["failed", 1]
    ]
  );
  const work = events.find(({ stage }) => stage === "work-end");
  assert.equal(work.status, "invalid-result");
  assert.equal(work.completedBatches, 1);
  assert.ok(work.completedParts > 0 && work.completedParts < work.parts);
  assert.equal(
    events.some(({ stage }) => stage === "cache-write"),
    false
  );
  assert.doesNotMatch(JSON.stringify(events), /Paragraph|full source|译 description/);
});

test("shared work survives one caller cancelling and stale work cannot refill a cleared cache", async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let calls = 0;
  const sample = fixture(async (_settings, message, _strict, signal, _prompt, _tab, validate) => {
    calls++;
    started.resolve(signal);
    await release.promise;
    return success(message, validate);
  });
  const message = { ...request, parts: ["One paragraph"] };
  const first = sample.translate(message, false, 1);
  const signal = await started.promise;
  const second = sample.translate(message, false, 2);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(sample.cancel(1, message.requestId), true);
  assert.equal((await first).code, "TRANSLATION_REQUEST_ABORTED");
  assert.equal(signal.aborted, false);
  sample.clear();
  release.resolve();
  assert.deepEqual(await second, { ok: true, translations: ["译 description-0"] });
  assert.equal(calls, 1);
  assert.equal(sample.hits.size, 0);
});

test("search description previews use isolated cache keys and never pollute full description cache", async () => {
  let calls = 0;
  const sample = fixture(async (_settings, message, _strict, _signal, _prompt, _tab, validate) => {
    calls++;
    return success(message, validate);
  });
  const base = { ...request, parts: ["Short preview text"] };
  const previewRes = await sample.translate({ ...base, preview: true }, false, 1);
  assert.deepEqual(previewRes, { ok: true, translations: ["译 description-0"] });
  assert.equal(calls, 1);

  // 完整简介查找不得命中预览缓存
  const fullLookup = await sample.translate(base, true, 1);
  assert.deepEqual(fullLookup, { ok: true, translations: null });

  // 预览查找命中独立预览缓存
  const previewLookup = await sample.translate({ ...base, preview: true }, true, 1);
  assert.deepEqual(previewLookup, { ok: true, translations: ["译 description-0"] });

  const keys = [...sample.hits.keys()].map((k) => JSON.parse(k)[0]);
  assert.deepEqual(keys, ["description-preview"]);
});
