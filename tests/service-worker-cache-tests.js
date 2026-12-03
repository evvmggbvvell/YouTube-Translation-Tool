"use strict";

const assert = require("node:assert/strict");

module.exports = async function testServiceWorkerCache(evaluate) {
  const results = await evaluate(`(async () => {
    const constants = YTT.Constants;
    const cache = YTT.TranslationCache;
    const descriptor = {
      videoId: "cacheVideo1",
      trackKey: "track-en",
      captionHash: "hash",
      sourceLanguage: "en",
      modelId: constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      parserVersion: constants.PARSER_VERSION,
      promptVersion: constants.PROMPT_VERSION
    };
    const captionData = {
      videoId: descriptor.videoId,
      sourceLanguage: "en",
      trackKey: "track-en",
      selectedTrack: { baseUrl: "https://youtube.com/api/timedtext?pot=secret" },
      cues: [
        { id: "cue-000001", startMs: 0, endMs: 1000, text: "source" },
        { id: "cue-000004", startMs: 1000, endMs: 2000, text: "fresh cue" }
      ]
    };
    const key = descriptorKey(descriptor);
    await chrome.storage.local.set({
      [constants.CACHE_INDEX_KEY]: [{ key, lastAccessedAt: 1 }],
      [key]: { ...descriptor, translations: { "cue-000001": "译文" }, captionData },
      apiKey: crypto.randomUUID(),
      targetLanguage: "zh-CN",
      commentTargetLanguage: "zh-CN"
    });
    // 独立适配器模拟升级后的首次迁移，不改写 Worker 私有状态。
    const { cacheGet, cacheGetCaptions, cacheMerge } =
      YTT.SubtitleCache.createAdapter({ isTranslation });
    descriptor.captionHash = await YTT.Utils.captionHash(captionData.cues);
    const captions = await cacheGetCaptions(descriptor.videoId, descriptor.trackKey);
    const wrongTrack = await cacheGet({ ...descriptor, trackKey: "track-fr" });
    await Promise.all([
      cacheMerge(descriptor, { "cue-000002": "第二条" }),
      cacheMerge(descriptor, { "cue-000003": "第三条" })
    ]);
    const merged = await cacheGet(descriptor);
    const migrated = !Object.keys(await chrome.storage.local.get(key)).length;
    const previousFetch = globalThis.fetch;
    let calls = 0;
    const translatedSources = [];
    globalThis.fetch = async (_url, options) => {
      calls++;
      const body = JSON.parse(JSON.parse(options.body).messages[1].content);
      translatedSources.push(...(body.itemsToTranslate || []).map(({ text }) => text));
      await new Promise((resolve) => setTimeout(resolve, 30));
      const output = body.comment
        ? { translation: "测试评论" }
        : { translations: body.itemsToTranslate.map(({ id, text }) => (
            id.startsWith("title-")
              ? { id, translation: "译文 " + text }
              : { id, translatedText: "译文 " + text }
          )) };
      return Response.json({ choices: [{ finish_reason: "stop", message: {
        content: JSON.stringify(output)
      } }] });
    };
    const title = {
      itemsToTranslate: [{ id: "title-0", text: "Title A", videoId: "cacheVideo1" }],
      targetLanguage: "zh-CN"
    };
    const titleRequest = (id, text, videoId) => ({
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id, text, videoId }]
    });
    const comment = {
      text: "Original comment in cache test",
      videoId: "cacheVideo1",
      commentId: "fixture-comment",
      targetLanguage: "zh-CN"
    };
    const subtitle = {
      descriptor,
      videoId: descriptor.videoId,
      sourceLanguage: descriptor.sourceLanguage,
      targetLanguage: descriptor.targetLanguage,
      sessionId: "session",
      requestId: "request",
      itemsToTranslate: [{ id: "cue-000004", text: "fresh cue" }]
    };
    let outcomes;
    try {
      const overlapping = await Promise.all([
        translateVideoTitles(title),
        translateVideoTitles({
          targetLanguage: "zh-CN",
          itemsToTranslate: [
            { id: "title-9", text: "Title A", videoId: "cacheVideo1" },
            { id: "title-8", text: "Title B", videoId: "cacheVideo1" }
          ]
        })
      ]);
      const afterTitles = calls;
      const requestedTitles = [...translatedSources].sort();
      const comments = await Promise.all([translateComment(comment), translateComment(comment)]);
      const afterComments = calls;
      const subtitles = await Promise.all([
        translateBatch(subtitle, { tab: { id: 1 } }),
        translateBatch(subtitle, { tab: { id: 2 } })
      ]);
      const afterSubtitles = calls;
      await chrome.storage.local.remove("apiKey");
      const replay = await Promise.all([
        translateVideoTitles(title),
        translateComment(comment),
        translateBatch(subtitle, { tab: { id: 3 } })
      ]);
      const misses = await Promise.all([
        translateVideoTitles(titleRequest("title-0", "Title A", "cacheVideo2"), true),
        translateVideoTitles(titleRequest("title-0", "Changed text", "cacheVideo1"), true)
      ]);
      await chrome.storage.local.set({ targetLanguage: "ja" });
      misses.push(await translateVideoTitles({ ...title, targetLanguage: "ja" }, true));
      await chrome.storage.local.set({ targetLanguage: "zh-CN", cacheTitles: false });
      misses.push(await translateVideoTitles(title, true));
      await chrome.storage.local.set({ cacheTitles: true, apiKey: crypto.randomUUID() });
      const afterHits = calls;

      const originalTransaction = IDBDatabase.prototype.transaction;
      const failWrite = IDBObjectStore.prototype.put;
      let quotaError = true;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "entries" && quotaError) {
          quotaError = false;
          throw new DOMException("Injected storage quota error", "QuotaExceededError");
        }
        return failWrite.apply(this, args);
      };
      const quotaHandled = await cache.write([
        { key: "quota-fixture", update: () => "value" }
      ], 25 * 1024 * 1024);
      IDBObjectStore.prototype.put = failWrite;
      IDBDatabase.prototype.transaction = () => {
        throw new DOMException("Injected database error", "InvalidStateError");
      };
      const fallback = await translateVideoTitles(titleRequest("title-0", "Offline database", "cacheVideo1"));
      IDBDatabase.prototype.transaction = originalTransaction;
      outcomes = { overlapping, afterTitles, requestedTitles, comments, afterComments, subtitles, afterSubtitles,
        replay, misses, afterHits, quotaHandled, fallback };
    } finally {
      globalThis.fetch = previousFetch;
    }

    await cache.clear();
    const limit = 25 * 1024 * 1024;
    const large = "中".repeat(2700000);
    const record = (key) => ({ key, update: () => large });
    await cache.write(["recent", "oldest", "next"].map(record), limit);
    await cache.read(["recent"]);
    await cache.write([record("new")], limit);
    const survivors = [...(await cache.read(["recent", "oldest", "next", "new"])).keys()];
    const bytes = await cache.usage(limit);
    await cache.clear();
    const cleared = await cache.usage(limit);
    return { captions, wrongTrack, merged, migrated, ...outcomes, survivors, bytes, cleared, limit };
  })()`);

  assert.equal(results.migrated, true);
  assert.equal(results.captions.captionData.cues[0].text, "source");
  assert.equal(results.captions.captionData.selectedTrack.baseUrl, "");
  assert.deepEqual(results.wrongTrack.translations, {});
  assert.deepEqual(results.merged.translations, {
    "cue-000001": "译文",
    "cue-000002": "第二条",
    "cue-000003": "第三条"
  });
  assert.deepEqual(results.requestedTitles, ["Title A", "Title B"]);
  assert.deepEqual(results.overlapping[1].data.translations, [
    { id: "title-9", translatedText: "译文 Title A" },
    { id: "title-8", translatedText: "译文 Title B" }
  ]);
  assert.equal(results.afterComments - results.afterTitles, 1);
  assert.equal(results.afterSubtitles - results.afterComments, 1);
  assert.ok([...results.comments, ...results.subtitles, ...results.replay].every(({ ok }) => ok));
  assert.equal(results.afterHits, results.afterSubtitles);
  assert.ok(results.misses.every(({ data }) => data.translations.length === 0));
  assert.equal(results.quotaHandled, true);
  assert.equal(results.fallback.ok, true);
  assert.deepEqual(results.survivors, ["recent", "new"]);
  assert.ok(results.bytes > 0 && results.bytes < results.limit * 0.9);
  assert.equal(results.cleared, 0);
  console.log(
    "Service worker IndexedDB migration, deduplication, isolation, failure and LRU tests passed"
  );
};
