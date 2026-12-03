"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const request = {
  channelId: "UC" + "a".repeat(22),
  source: "Full source with whitespace and links",
  requestId: "description-fixture",
  parts: Array.from({ length: 12 }, (_, index) =>
    `Paragraph ${index}: ${"long text ".repeat(45)}`.trim()
  )
};

function fixture() {
  const hits = new Map();
  const calls = [];
  let generation = 0;
  const settings = { modelId: "deepseek-flash", targetLanguage: "zh-CN" };
  const preferences = { enabled: true, title: false, maxBytes: 1024 };
  const context = vm.createContext({
    crypto,
    TextEncoder,
    AbortController,
    YTT: {
      TranslationCache: {
        generation: () => generation,
        settings: async () => preferences,
        read: async (keys) => new Map(keys.map((key) => [key, hits.get(key)])),
        write: async (records, capacity, epoch, signal) => {
          assert.equal(capacity, preferences.maxBytes);
          if (generation === epoch && !signal.aborted) {
            records.forEach(({ key, update }) => hits.set(key, update()));
          }
        }
      }
    }
  });
  for (const path of [
    "shared/constants.js",
    "shared/messages.js",
    "shared/utils.js",
    "background/shared-translation-requests.js",
    "background/channel-description-translation.js"
  ]) {
    vm.runInContext(readFileSync(join(__dirname, "..", "src", path), "utf8"), context);
  }
  const sample = { hits, calls, settings, preferences };
  const coordinator = context.YTT.SharedTranslationRequests.createCoordinator({
    isTranslation: (text) => typeof text === "string" && Boolean(text.trim())
  });
  const translate = context.YTT.ChannelDescriptionTranslation.createHandler({
    getSettings: async () => ({ ...settings }),
    sharedTranslationRequests: coordinator,
    apiAttempt: async (config, message, _strict, signal, prompt, _tab, validate) => {
      calls.push({ config, message, signal, prompt });
      const translations = [...message.itemsToTranslate].reverse().map(({ id }) => ({
        id,
        translatedText: "译 " + id
      }));
      return validate(
        { translations: sample.respond ? await sample.respond(translations) : translations },
        message.itemsToTranslate,
        "stop"
      );
    }
  });
  sample.translate = async (message = request, tab = 1) =>
    JSON.parse(JSON.stringify(await translate(message, tab)));
  sample.cancel = (tab) => coordinator.cancel(tab, request.requestId, "channel-description");
  sample.pending = coordinator.pending;
  sample.clear = () => {
    hits.clear();
    generation++;
  };
  return sample;
}

test("channel description uses bounded atomic batches and versioned cache identity", async () => {
  const sample = fixture();
  const result = await sample.translate();
  assert.deepEqual(result, {
    ok: true,
    translations: request.parts.map((_, index) => "译 channel-description-" + index)
  });
  assert.ok(sample.calls.length > 1);
  assert.ok(sample.calls[0].message.contextAfter.length);
  assert.ok(sample.calls[1].message.contextBefore.length);
  for (const { message, prompt } of sample.calls) {
    assert.ok(message.itemsToTranslate.reduce((size, item) => size + item.text.length, 0) <= 1200);
    assert.match(prompt, /频道说明.*节目名称.*版权.*不得添加/u);
  }
  const keys = [...sample.hits.keys()].map(JSON.parse);
  assert.deepEqual(keys[0].slice(0, -1), [
    "channel-description",
    1,
    request.channelId,
    "zh-CN",
    "deepseek-flash"
  ]);
  assert.match(keys[0].at(-1), /^[a-f0-9]{64}$/);
  const batches = sample.calls.length;
  assert.deepEqual(await sample.translate(), result);
  assert.equal(sample.calls.length, batches);
  await sample.translate({ ...request, source: "Updated full source" });
  await sample.translate({ ...request, channelId: "UC" + "b".repeat(22) });
  sample.settings.targetLanguage = "ja";
  await sample.translate();
  assert.equal(sample.hits.size, 4);
  assert.match(sample.calls.at(-1).prompt, /翻译成 日本語/);
  sample.settings.modelId = "different-model";
  assert.equal((await sample.translate()).code, "MODEL_UNAVAILABLE");
  assert.equal(sample.hits.size, 4);
});

test("bad model output in a later batch fails as a whole and can be retried", async () => {
  for (const corrupt of [
    () => [],
    (items) => items.map((item) => ({ ...item, id: items[0].id })),
    (items) => items.map((item) => ({ ...item, translatedText: "a\nb" })),
    (items) => items.map((item) => ({ ...item, id: "alien" }))
  ]) {
    const sample = fixture();
    sample.respond = (items) => (sample.calls.length === 2 ? corrupt(items) : items);
    assert.equal((await sample.translate()).code, "TRANSLATION_INCOMPLETE");
    assert.equal(sample.hits.size, 0);
    sample.respond = null;
    assert.equal((await sample.translate()).ok, true);
    assert.equal(sample.hits.size, 1);
  }
});

test("matching requests share a flight and cancellation and cache clearing stay isolated", async () => {
  const sample = fixture();
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  sample.respond = async (items) => {
    started.resolve();
    await release.promise;
    return items;
  };
  const message = { ...request, parts: ["Short channel description"] };
  const first = sample.translate(message, 1);
  await started.promise;
  const second = sample.translate(message, 2);
  while (sample.pending().subscribers !== 2) {
    await new Promise(setImmediate);
  }
  assert.equal(sample.cancel(1), true);
  assert.equal((await first).code, "TRANSLATION_REQUEST_ABORTED");
  assert.equal(sample.calls[0].signal.aborted, false);
  sample.clear();
  release.resolve();
  assert.equal((await second).ok, true);
  assert.equal(sample.calls.length, 1);
  assert.equal(sample.hits.size, 0);
});

test("search channel description previews use isolated cache keys, support lookupOnly, and skip caching without channelId", async () => {
  const sample = fixture();
  const base = { ...request, parts: ["Official channel preview..."] };

  // lookupOnly 未命中时返回 null 且不调用模型
  const miss = await sample.translate({ ...base, preview: true, lookupOnly: true }, 1);
  assert.deepEqual(miss, { ok: true, translations: null });
  assert.equal(sample.calls.length, 0);

  // 翻译预览写入 channel-description-preview 键
  const translated = await sample.translate({ ...base, preview: true }, 1);
  assert.equal(translated.ok, true);
  assert.equal(sample.calls.length, 1);
  assert.equal(sample.hits.size, 1);
  assert.equal(JSON.parse([...sample.hits.keys()][0])[0], "channel-description-preview");

  // 完整频道简介查找不会命中预览缓存（单独请求模型并写入 channel-description）
  const full = await sample.translate(base, 2);
  assert.equal(full.ok, true);
  assert.equal(sample.calls.length, 2);
  assert.equal(sample.hits.size, 2);
  const prefixes = [...sample.hits.keys()].map((k) => JSON.parse(k)[0]).sort();
  assert.deepEqual(prefixes, ["channel-description", "channel-description-preview"]);

  // 预览 lookupOnly 命中预览缓存且零新增模型调用
  const hit = await sample.translate({ ...base, preview: true, lookupOnly: true }, 3);
  assert.deepEqual(hit, { ok: true, translations: translated.translations });
  assert.equal(sample.calls.length, 2);

  // 无稳定 channelId 的搜索页预览允许翻译但不写入持久缓存
  const noId = await sample.translate({ ...base, channelId: "", preview: true }, 4);
  assert.equal(noId.ok, true);
  assert.equal(sample.calls.length, 3);
  assert.equal(sample.hits.size, 2);
});
