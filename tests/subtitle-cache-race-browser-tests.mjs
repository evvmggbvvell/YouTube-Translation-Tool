import assert from "node:assert/strict";

export async function testSubtitleCacheMigration(evaluate) {
  const report = await evaluate(`(async () => {
    await clearTranslationCache();
    const cache = YTT.TranslationCache;
    const prefs = await cache.settings();
    const legacy = {
      videoId: "legacyVideo1", trackKey: "track-en", captionHash: "old-hash",
      sourceLanguage: "en", modelId: "deepseek-flash", targetLanguage: "zh-CN",
      parserVersion: "v2", promptVersion: "v3"
    };
    // 固定旧版 IDB/local 键，不用待测 descriptorKey 派生预期键。
    const oldKey = "ystTranslation:legacyVideo1:track-en:old-hash:en:deepseek-flash:zh-CN:v2:v3";
    await cache.write([{ key: oldKey, videoId: legacy.videoId,
      update: () => ({ translations: { "cue-000001": "历史 IDB 命中" }, captionData: null })
    }], prefs.maxBytes);
    const report = { historicalHit: (await cacheGet(legacy)).translations };
    report.identityMisses = [];
    for (const field of Object.keys(legacy)) {
      report.identityMisses.push((await cacheGet({ ...legacy, [field]: "different" })).translations);
    }
    await cache.clear();
    const captionData = {
      videoId: legacy.videoId, sourceLanguage: "en", trackKey: "track-en",
      selectedTrack: { baseUrl: "https://www.youtube.com/api/timedtext?pot=synthetic" },
      cues: [{ id: "cue-000001", startMs: 0, endMs: 1000, text: "Legacy source" }]
    };
    const current = { ...legacy, captionHash: await YTT.Utils.captionHash(captionData.cues) };
    const currentKey = descriptorKey(current);
    await cache.write([{ key: currentKey, videoId: legacy.videoId,
      update: () => ({ translations: { "cue-000001": "较新译文" }, captionData: null })
    }], prefs.maxBytes);
    const invalidKey = oldKey.replace("track-en", "invalid-track");
    const noSourceKey = oldKey.replace("track-en", "no-source");
    await chrome.storage.local.set({
      [YTT.Constants.CACHE_INDEX_KEY]: [
        { key: oldKey, lastAccessedAt: 1 },
        { key: invalidKey, lastAccessedAt: 2 },
        { key: noSourceKey, lastAccessedAt: 3 }
      ],
      [oldKey]: { ...legacy, captionData, translations: {
        "cue-000001": "较旧译文", "cue-000002": "迁移补充", bad: "忽略", "cue-000003": "  "
      } },
      [invalidKey]: { ...legacy, captionData },
      [noSourceKey]: { ...legacy, trackKey: "no-source", translations: { "cue-000001": "无原文" } }
    });
    const adapter = YTT.SubtitleCache.createAdapter({ isTranslation });
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (this.name === "entries" && value.key === currentKey) {
        throw new DOMException("Injected migration failure", "InvalidStateError");
      }
      return originalPut.call(this, value, ...args);
    };
    try {
      report.failedRead = (await adapter.cacheGet(current)).translations;
      report.deleteRefused = !(await adapter.cacheDelete(current)).ok;
      report.retainedLegacy = Boolean((await chrome.storage.local.get(oldKey))[oldKey]);
      report.retainedIndex = Array.isArray((await chrome.storage.local.get(YTT.Constants.CACHE_INDEX_KEY))[YTT.Constants.CACHE_INDEX_KEY]);
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    const [retried, offline] = await Promise.all([
      adapter.cacheGet(current), adapter.cacheGetCaptions(legacy.videoId, legacy.trackKey)
    ]);
    report.retried = retried.translations;
    report.sanitizedUrl = offline.captionData.selectedTrack.baseUrl;
    report.offlineSource = offline.captionData.cues[0].text;
    report.wrongTrack = (await adapter.cacheGetCaptions(legacy.videoId, "track-fr")).captionData;
    report.anyTrack = (await adapter.cacheGetCaptions(legacy.videoId)).captionData.trackKey;
    report.cleaned = !Object.keys(await chrome.storage.local.get([
      oldKey, invalidKey, noSourceKey, YTT.Constants.CACHE_INDEX_KEY
    ])).length;
    report.oldHashMiss = (await adapter.cacheGet(legacy)).translations;
    await clearTranslationCache();
    return report;
  })()`);
  assert.deepEqual(report, {
    historicalHit: { "cue-000001": "历史 IDB 命中" },
    identityMisses: Array.from({ length: 8 }, () => ({})),
    failedRead: { "cue-000001": "较新译文" },
    deleteRefused: true,
    retainedLegacy: true,
    retainedIndex: true,
    retried: { "cue-000001": "较新译文", "cue-000002": "迁移补充" },
    sanitizedUrl: "",
    offlineSource: "Legacy source",
    wrongTrack: null,
    anyTrack: "track-en",
    cleaned: true,
    oldHashMiss: {}
  });
  console.log(
    "Historical subtitle keys, migration failure recovery, merge precedence and offline tracks passed"
  );
}

async function runRaces() {
  const {
    DEEPSEEK_MODEL_ID,
    PARSER_VERSION,
    PROMPT_VERSION,
    DEFAULT_CACHE_SETTINGS,
    CACHE_INDEX_KEY
  } = YTT.Constants;
  const descriptor = {
    videoId: "cacheRace01",
    trackKey: "race-track",
    captionHash: "race-hash",
    sourceLanguage: "en",
    modelId: DEEPSEEK_MODEL_ID,
    targetLanguage: "zh-CN",
    parserVersion: PARSER_VERSION,
    promptVersion: PROMPT_VERSION
  };
  const other = { ...descriptor, trackKey: "other-track" };
  const deleted = { ...descriptor, trackKey: "removed-track" };
  const cancelled = { ...descriptor, trackKey: "cancelled-track" };
  const cue = "cue-000001";
  const url = "https://www.youtube.com/watch?v=" + descriptor.videoId;
  // 使用两个独立的标签页身份走 Worker 消息入口；缓存使用真实 IndexedDB。
  const listener = YTT.MessageRouter.createListener({
    settingsPath,
    settingsRequest,
    panelRequest,
    chatRequest,
    contentRequest
  });
  function send(tab, message) {
    return new Promise((resolve) => {
      const sender = {
        id: chrome.runtime.id,
        frameId: 0,
        origin: "https://www.youtube.com",
        url,
        tab: { id: tab, url }
      };
      if (!listener(message, sender, resolve)) {
        resolve(undefined);
      }
    });
  }
  const entry = async (target = descriptor) =>
    (await send(2, { type: "CACHE_GET", descriptor: target })).translations;
  const merge = (tab, target, text) =>
    send(tab, { type: "CACHE_MERGE", descriptor: target, translations: { [cue]: text } });
  const remove = (target = descriptor) =>
    send(1, { type: "CACHE_DELETE_CURRENT", descriptor: target });
  const translate = (tab, requestId, target = descriptor) =>
    send(tab, {
      type: "TRANSLATE_SUBTITLE_BATCH",
      videoId: target.videoId,
      descriptor: target,
      sourceLanguage: target.sourceLanguage,
      targetLanguage: target.targetLanguage,
      requestId,
      sessionId: "race-session",
      generation: 1,
      itemsToTranslate: [{ id: cue, text: "Fixture subtitle" }]
    });
  const cancel = (tab, requestId) =>
    send(tab, { type: "CANCEL_TRANSLATION_REQUEST", requestId, sessionId: "race-session" });
  const text = async (reply) => (await reply).data?.translations[0]?.translatedText ?? null;
  const count = () => sharedTranslationRequests.pending().subscribers;
  async function waitFor(check, label) {
    for (let i = 0; i < 200; i++) {
      if (check()) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("Timed out waiting for " + label);
  }

  await clearTranslationCache();
  await updateApiKey(crypto.randomUUID());
  await chrome.storage.local.set({ targetLanguage: "zh-CN" });
  // 先完成旧缓存索引查询，再为各个步骤单独控制异步顺序。
  await entry();
  await merge(2, other, "另一条");
  await merge(2, deleted, "删除前已写入");

  const originalFetch = globalThis.fetch;
  const originalStorageGet = chrome.storage.local.get;
  const originalStorageRemove = chrome.storage.local.remove;
  const originalTransaction = IDBDatabase.prototype.transaction;
  const originalStoreGet = IDBObjectStore.prototype.get;
  const fetches = [];
  globalThis.fetch = (_url, { signal }) => {
    const reply = Promise.withResolvers();
    fetches.push({
      signal,
      finish(translatedText) {
        const content = JSON.stringify({ translations: [{ id: cue, translatedText }] });
        reply.resolve(
          Response.json({ choices: [{ finish_reason: "stop", message: { content } }] })
        );
      }
    });
    return reply.promise;
  };

  try {
    const report = {};
    const a = translate(1, "a");
    const b = translate(2, "b");
    await waitFor(() => count() === 2 && fetches.length > 0, "shared request");
    report.sharedFetches = fetches.length;
    report.cancelOne = (await cancel(1, "a")).ok;
    report.cancelledCode = (await a).code;
    report.stillRunning = !fetches[0].signal.aborted;
    report.removed = (await remove()).ok;
    report.afterDelete = await entry();

    const fresh = translate(1, "fresh");
    await waitFor(() => fetches.length > 1 || count() === 2, "request after deletion");
    report.freshFetches = fetches.length;
    fetches[0].finish("旧译文");
    report.oldResponse = await text(b);
    report.afterOldResponse = await entry();
    fetches[1]?.finish("新译文");
    report.newResponse = await text(fresh);
    report.afterNewResponse = await entry();
    const budgetBefore = await chrome.storage.session.get(deepSeekBudgetKey);
    const callsBeforeReplay = fetches.length;
    report.cacheHit = await text(translate(2, "hit"));
    report.hitUsedNoBudget =
      fetches.length === callsBeforeReplay &&
      JSON.stringify(await chrome.storage.session.get(deepSeekBudgetKey)) ===
        JSON.stringify(budgetBefore);

    const unrelated = { ...other, captionHash: "unrelated" };
    const unaffected = translate(2, "unrelated", unrelated);
    await waitFor(() => fetches.length > callsBeforeReplay, "unrelated request");

    // 挂起 write 里的设置读取：旧 CACHE_MERGE 已经提交，但还没进入 IDB 写队列。
    const pending = Promise.withResolvers();
    const resume = Promise.withResolvers();
    let reads = 0;
    chrome.storage.local.get = function (keys) {
      if (keys === DEFAULT_CACHE_SETTINGS && ++reads === 2) {
        pending.resolve();
        return resume.promise.then(() => originalStorageGet.call(this, keys));
      }
      return originalStorageGet.call(this, keys);
    };
    const delayedMerge = merge(2, deleted, "延迟写入");
    await pending.promise;
    await remove(deleted);
    resume.resolve();
    await delayedMerge;
    chrome.storage.local.get = originalStorageGet;
    report.afterDelayedMerge = await entry(deleted);
    report.otherBeforeClear = await entry(other);
    fetches.at(-1).finish("另一条在途结果");
    await unaffected;
    report.unrelatedAfterDelete = await entry(unrelated);

    // 用同一对象仓库的真实事务挡住已排队的写入，直到删除也进入队列。
    let unblock = false;
    const queued = Promise.withResolvers();
    const deleting = Promise.withResolvers();
    IDBDatabase.prototype.transaction = function (...args) {
      IDBDatabase.prototype.transaction = originalTransaction;
      const blocker = originalTransaction.call(this, "entries", "readwrite");
      const store = blocker.objectStore("entries");
      const keepActive = () => {
        if (!unblock) {
          store.count().onsuccess = keepActive;
        }
      };
      keepActive();
      queued.resolve();
      return originalTransaction.apply(this, args);
    };
    chrome.storage.local.remove = function (keys) {
      if (keys === descriptorKey(deleted)) {
        deleting.resolve();
      }
      return originalStorageRemove.call(this, keys);
    };
    const queuedMerge = merge(2, deleted, "已排队的写入");
    await queued.promise;
    const deletingReply = remove(deleted);
    await deleting.promise;
    unblock = true;
    report.queuedMergeDropped = !(await queuedMerge).ok;
    await deletingReply;
    chrome.storage.local.remove = originalStorageRemove;
    report.afterQueuedMerge = await entry(deleted);

    const beforeCancel = fetches.length;
    const responding = translate(2, "cancel-at-write", cancelled);
    await waitFor(() => fetches.length > beforeCancel, "model request before cancellation");
    const last = fetches.at(-1);
    // 模型已成功返回，取消安排在缓存事务中读旧记录时。
    const writeCancelled = Promise.withResolvers();
    IDBObjectStore.prototype.get = function (key) {
      const request = originalStoreGet.call(this, key);
      if (this.name === "entries" && key === descriptorKey(cancelled)) {
        IDBObjectStore.prototype.get = originalStoreGet;
        writeCancelled.resolve(cancel(2, "cancel-at-write"));
      }
      return request;
    };
    last.finish("取消后不应写入");
    report.cancelAtWrite = (await writeCancelled.promise).ok;
    report.cancelAtWriteCode = (await responding).code;
    await waitFor(() => !sharedTranslationRequests.pending().flights, "cancelled cache write");
    report.afterCancelAtWrite = await entry(cancelled);

    const clearTarget = { ...deleted, captionHash: "old-flight" };
    const beforeClear = fetches.length;
    const lateA = translate(1, "clear-a", clearTarget);
    const lateB = translate(2, "clear-b", { ...other, captionHash: "old-flight" });
    await waitFor(() => fetches.length === beforeClear + 2, "both requests before clear");
    const [deleteReply, clearReply] = await Promise.all([
      remove(clearTarget),
      clearTranslationCache()
    ]);
    report.cleared = deleteReply.ok && clearReply.ok;
    for (const model of fetches.slice(-2)) {
      model.finish("清空前的结果");
    }
    report.clearResponses = await Promise.all([text(lateA), text(lateB)]);
    report.afterClear = await Promise.all([
      entry(clearTarget),
      entry(other),
      entry({ ...other, captionHash: "old-flight" })
    ]);

    const captions = {
      ...other,
      cues: [{ id: cue, startMs: 0, endMs: 1000, text: "Legacy subtitle" }]
    };
    const legacy = { ...other, captionHash: "legacy-hash" };
    const legacyKey = descriptorKey(legacy);
    const migrated = { ...legacy, captionHash: await YTT.Utils.captionHash(captions.cues) };
    await chrome.storage.local.set({
      [CACHE_INDEX_KEY]: [{ key: legacyKey, lastAccessedAt: 1 }],
      [legacyKey]: { ...legacy, captionData: captions, translations: { [cue]: "旧缓存" } }
    });
    // 新实例模拟尚未读取旧索引的 Worker，不暴露或重置生产迁移状态。
    const migrationCache = YTT.SubtitleCache.createAdapter({ isTranslation });
    const readingLegacy = Promise.withResolvers();
    const resumeLegacy = Promise.withResolvers();
    chrome.storage.local.get = function (keys) {
      if (keys === CACHE_INDEX_KEY) {
        readingLegacy.resolve();
        return resumeLegacy.promise.then(() => originalStorageGet.call(this, keys));
      }
      return originalStorageGet.call(this, keys);
    };
    const reading = migrationCache.cacheGet(migrated);
    await readingLegacy.promise;
    const clearingLegacy = migrationCache.clearTranslationCache();
    const removingDuringClear = migrationCache.cacheDelete(deleted);
    resumeLegacy.resolve();
    report.legacyDeleteAndClear = (await removingDuringClear).ok && (await clearingLegacy).ok;
    await reading;
    chrome.storage.local.get = originalStorageGet;
    report.afterLegacyClear = (await migrationCache.cacheGet(migrated)).translations;
    report.cleanedLegacyStorage = !Object.keys(
      await chrome.storage.local.get([CACHE_INDEX_KEY, legacyKey])
    ).length;

    await merge(1, descriptor, "重启后保留");
    await merge(1, deleted, "重启前删除");
    await remove(deleted);
    return { report, descriptor, deleted };
  } finally {
    globalThis.fetch = originalFetch;
    chrome.storage.local.get = originalStorageGet;
    chrome.storage.local.remove = originalStorageRemove;
    IDBDatabase.prototype.transaction = originalTransaction;
    IDBObjectStore.prototype.get = originalStoreGet;
  }
}

export async function testSubtitleCacheRaces(evaluate) {
  const { report, ...descriptors } = await evaluate(`(${runRaces})()`);
  assert.deepEqual(report, {
    sharedFetches: 1,
    cancelOne: true,
    cancelledCode: "TRANSLATION_REQUEST_ABORTED",
    stillRunning: true,
    removed: true,
    afterDelete: {},
    freshFetches: 2,
    oldResponse: "旧译文",
    afterOldResponse: {},
    newResponse: "新译文",
    afterNewResponse: { "cue-000001": "新译文" },
    cacheHit: "新译文",
    hitUsedNoBudget: true,
    afterDelayedMerge: {},
    otherBeforeClear: { "cue-000001": "另一条" },
    unrelatedAfterDelete: { "cue-000001": "另一条在途结果" },
    queuedMergeDropped: true,
    afterQueuedMerge: {},
    cancelAtWrite: true,
    cancelAtWriteCode: "TRANSLATION_REQUEST_ABORTED",
    afterCancelAtWrite: {},
    cleared: true,
    clearResponses: ["清空前的结果", "清空前的结果"],
    afterClear: [{}, {}, {}],
    legacyDeleteAndClear: true,
    afterLegacyClear: {},
    cleanedLegacyStorage: true
  });
  console.log(
    "Subtitle cache deletion, in-flight sharing, cancellation and concurrent clear passed"
  );
  return descriptors;
}

export async function testSubtitleCacheAfterRestart(evaluate, { descriptor, deleted }) {
  const read = (value) => evaluate(`cacheGet(${JSON.stringify(value)}).then(r => r.translations)`);
  assert.deepEqual(await read(deleted), {});
  assert.deepEqual(await read(descriptor), { "cue-000001": "重启后保留" });
  console.log("Subtitle deletion and new writes survived a worker restart");
}
