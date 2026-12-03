"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
globalThis.YTT = {};
for (const file of ["shared/constants.js", "shared/messages.js", "background/subtitle-cache.js"]) {
  vm.runInThisContext(fs.readFileSync(__dirname + "/../src/" + file, "utf8"));
}

const { descriptorKey, matchesDescriptor, safeCaptionData, createAdapter } = YTT.SubtitleCache;
const descriptor = {
  videoId: "fixture0001",
  trackKey: "track:en /人工",
  captionHash: "hash",
  sourceLanguage: "en",
  modelId: "deepseek-flash",
  targetLanguage: "zh-CN",
  parserVersion: "v2",
  promptVersion: "v3"
};
// 固定历史键，避免用同一个构造函数生成预期值掩盖兼容性回归。
const historicalKey =
  "ystTranslation:fixture0001:track%3Aen%20%2F%E4%BA%BA%E5%B7%A5:hash:en:deepseek-flash:zh-CN:v2:v3";
assert.equal(descriptorKey(descriptor), historicalKey);
for (const value of [null, undefined, "descriptor", {}]) {
  assert.equal(descriptorKey(value), null);
}
for (const field of Object.keys(descriptor)) {
  for (const value of ["", 1, "x".repeat(101)]) {
    assert.equal(descriptorKey({ ...descriptor, [field]: value }), null);
  }
  assert.notEqual(descriptorKey({ ...descriptor, [field]: "different" }), historicalKey);
}
const settings = { modelId: descriptor.modelId, targetLanguage: descriptor.targetLanguage };
const message = { videoId: descriptor.videoId, sourceLanguage: descriptor.sourceLanguage };
assert.equal(matchesDescriptor(descriptor, message, settings), true);
assert.equal(matchesDescriptor(null, message, settings), false);
for (const field of [
  "videoId",
  "sourceLanguage",
  "modelId",
  "targetLanguage",
  "parserVersion",
  "promptVersion"
]) {
  assert.equal(
    matchesDescriptor({ ...descriptor, [field]: "different" }, message, settings),
    false
  );
}

const captions = {
  videoId: descriptor.videoId,
  trackKey: descriptor.trackKey,
  sourceLanguage: "en",
  selectedTrack: { baseUrl: "https://www.youtube.com/api/timedtext?pot=synthetic" },
  cues: [
    { id: "cue-000001", startMs: 0, endMs: 1000, text: "source" },
    { id: "invalid", startMs: 0, endMs: 1000, text: "bad" }
  ]
};
const cleaned = safeCaptionData(captions, descriptor.videoId);
assert.equal(cleaned.cues.length, 1);
assert.equal(cleaned.cues[0].durationMs, 1000);
assert.equal(cleaned.selectedTrack.baseUrl, "");
assert.equal(cleaned.selectedTrack.trackKey, descriptor.trackKey);
assert.equal(safeCaptionData(captions, "otherVideo"), null);
assert.equal(safeCaptionData({ ...captions, cues: [] }, descriptor.videoId), null);
assert.equal(
  safeCaptionData({ ...captions, cues: Array(50001).fill(captions.cues[0]) }, descriptor.videoId),
  null
);

(async () => {
  // 不启用 IDB：独立验证业务适配器的开关与错误合同，不模拟 IDB 事务。
  let storageReads = 0;
  let cacheReads = 0;
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => {
          storageReads++;
          return {};
        }
      }
    }
  };
  const prefs = { enabled: false, subtitle: true, maxBytes: 10000 };
  YTT.TranslationCache = {
    settings: async () => prefs,
    generation: () => 3,
    revision: () => 2,
    read: async () => {
      cacheReads++;
      return new Map();
    },
    captions: async () => {
      throw Error("Disabled cache must not be read");
    }
  };
  const adapter = createAdapter({
    isTranslation: (value) => typeof value === "string" && !!value.trim()
  });
  assert.deepEqual(await adapter.cacheGet(descriptor), { ok: true, translations: {} });
  assert.deepEqual(await adapter.cacheMerge(descriptor, {}), { ok: true, captionCached: false });
  assert.deepEqual(await adapter.cacheGetCaptions(descriptor.videoId, descriptor.trackKey), {
    ok: true,
    captionData: null
  });
  prefs.enabled = true;
  prefs.subtitle = false;
  assert.deepEqual(await adapter.cacheGet(descriptor), { ok: true, translations: {} });
  assert.equal(storageReads, 0);
  assert.equal(cacheReads, 0);
  assert.equal((await adapter.cacheGet({})).code, YTT.Messages.CACHE_READ_FAILED);
  assert.equal((await adapter.cacheGetCaptions("bad")).code, YTT.Messages.CACHE_READ_FAILED);
  assert.equal((await adapter.cacheMerge(descriptor, [])).code, YTT.Messages.CACHE_WRITE_FAILED);
  assert.deepEqual(await adapter.cacheDelete({}), { ok: false });
  console.log(
    "Subtitle descriptor compatibility, identity, caption validation and disabled cache passed"
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
