"use strict";

YTT.TranslationCache = (() => {
  const { DEFAULT_CACHE_SETTINGS, CACHE_CAPACITIES_MB } = YTT.Constants;
  const encoder = new TextEncoder();
  const ordinaryStores = ["entries", "metadata"];
  const externalStores = ["external_entries", "external_metadata"];
  const translationStores = [...ordinaryStores, ...externalStores];
  const orderKey = "shared-capacity-order-v1";
  const legacyCleanupKey = "legacy-caption-cleanup";
  let opening;
  let queue = Promise.resolve();
  let generation = 0;
  let externalGeneration = 0;
  let externalFilesGeneration = 0;
  const keyRevisions = new Map();
  const externalKeyRevisions = new Map();

  function revision(key) {
    return keyRevisions.get(key) ?? 0;
  }
  function externalRevision(key) {
    return externalKeyRevisions.get(key) ?? 0;
  }

  async function settings(strict = false) {
    let stored;
    try {
      stored = await chrome.storage.local.get(DEFAULT_CACHE_SETTINGS);
    } catch (error) {
      if (strict) {
        throw error;
      }
      stored = DEFAULT_CACHE_SETTINGS;
    }
    return {
      enabled: stored.cacheEnabled !== false,
      maxBytes:
        (CACHE_CAPACITIES_MB.includes(stored.cacheCapacityMB)
          ? stored.cacheCapacityMB
          : DEFAULT_CACHE_SETTINGS.cacheCapacityMB) *
        1024 *
        1024,
      strategy: stored.cacheStrategy === "fifo" ? "fifo" : "lru",
      title: stored.cacheTitles !== false,
      comment: stored.cacheComments !== false,
      subtitle: stored.cacheSubtitles !== false
    };
  }

  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const request = indexedDB.open("yst-translation-cache", 3);
        let expired = false;
        const fail = (error) => {
          expired = true;
          clearTimeout(timer);
          reject(error);
        };
        const timer = setTimeout(() => fail(new Error("IndexedDB open timeout")), 1500);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("entries")) {
            const entries = db.createObjectStore("entries", { keyPath: "key" });
            entries.createIndex("lastUsed", "lastUsed");
            entries.createIndex("video", ["videoId", "lastUsed"]);
          }
          if (!db.objectStoreNames.contains("metadata")) {
            db.createObjectStore("metadata");
          }
          if (!db.objectStoreNames.contains("external_entries")) {
            const extEntries = db.createObjectStore("external_entries", { keyPath: "key" });
            extEntries.createIndex("lastUsed", "lastUsed");
            extEntries.createIndex("video", ["videoId", "lastUsed"]);
            extEntries.createIndex("fileHash", "fileHash");
            extEntries.createIndex("videoFile", ["videoId", "fileHash", "lastUsed"]);
          }
          if (!db.objectStoreNames.contains("external_metadata")) {
            db.createObjectStore("external_metadata");
          }
          if (!db.objectStoreNames.contains("external_files")) {
            db.createObjectStore("external_files", { keyPath: "fileHash" });
          }
          if (!db.objectStoreNames.contains("external_bindings")) {
            const extBindings = db.createObjectStore("external_bindings", { keyPath: "videoId" });
            extBindings.createIndex("fileHash", "fileHash");
          }
          for (const name of [ordinaryStores[0], externalStores[0]]) {
            request.transaction.objectStore(name).createIndex("created", "created");
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          clearTimeout(timer);
          db.onversionchange = () => {
            db.close();
            opening = null;
          };
          db.onclose = () => {
            opening = null;
          };
          if (expired) {
            db.close();
          } else {
            resolve(db);
          }
        };
        request.onerror = () => fail(request.error);
        request.onblocked = () => fail(new Error("IndexedDB upgrade blocked"));
      }).catch((error) => {
        opening = null;
        throw error;
      });
    }
    return opening;
  }

  function result(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function entryBytes(key, videoId, value) {
    return encoder.encode(JSON.stringify([key, videoId, value])).byteLength + 64;
  }

  async function readUsage(entries, metadata) {
    const persisted = await result(metadata.get("usage"));
    if (
      Number.isSafeInteger(persisted?.bytes) &&
      persisted.bytes >= 0 &&
      Number.isSafeInteger(persisted.clock) &&
      persisted.clock >= 0
    ) {
      return persisted;
    }
    const meta = { bytes: 0, clock: 0 };
    for (const entry of await result(entries.getAll())) {
      meta.bytes += entry.bytes ?? entryBytes(entry.key, entry.videoId, entry.value);
      meta.clock = Math.max(meta.clock, entry.created || 0, entry.lastUsed || 0);
    }
    return meta;
  }

  async function loadCategory(tx, [entriesName, metadataName]) {
    const entries = tx.objectStore(entriesName);
    const metadata = tx.objectStore(metadataName);
    return { entries, metadata, meta: await readUsage(entries, metadata) };
  }

  async function withCapacity(tx, operation) {
    const ordinary = await loadCategory(tx, ordinaryStores);
    const external = await loadCategory(tx, externalStores);
    const prior = await result(ordinary.metadata.get(orderKey));
    const highWater = Math.max(ordinary.meta.clock, external.meta.clock);
    const order = {
      legacyClock: prior?.legacyClock ?? highWater,
      clock: Math.max(prior?.clock ?? 0, highWater)
    };
    const answer = await operation(ordinary, external, order);
    await result(ordinary.metadata.put(order, orderKey));
    await result(ordinary.metadata.put(ordinary.meta, "usage"));
    await result(external.metadata.put(external.meta, "usage"));
    return answer;
  }

  function bytesIn(categories) {
    return categories.reduce((bytes, category) => bytes + category.meta.bytes, 0);
  }

  async function capacityCursor(category, field) {
    const entries = category.entries;
    const index = entries.index(field);
    if ((await result(index.count())) !== (await result(entries.count()))) {
      // 历史条目缺失排序字段时，才补齐该仓库的索引。
      for (const entry of await result(entries.getAll())) {
        if (entry[field] == null) {
          entry[field] = (field === "created" ? entry.lastUsed : entry.created) ?? 0;
          await result(entries.put(entry));
        }
      }
    }
    const request = index.openCursor();
    let cursor = await result(request);
    return async function next(advance = false) {
      if (advance) {
        const nextResult = result(request);
        cursor.continue();
        cursor = await nextResult;
      }
      return cursor?.value;
    };
  }

  async function trim(categories, target, strategy, order) {
    if (bytesIn(categories) <= target) {
      return;
    }
    const field = strategy === "fifo" ? "created" : "lastUsed";
    const [ordinary, external] = await Promise.all(
      categories.map((category) => capacityCursor(category, field))
    );
    let first = await ordinary();
    let second = await external();
    while ((first || second) && bytesIn(categories) > target) {
      const compareLegacyAccess =
        first &&
        second &&
        strategy === "lru" &&
        first[field] <= order.legacyClock &&
        second[field] <= order.legacyClock &&
        Number.isFinite(first.touchedAt) &&
        Number.isFinite(second.touchedAt);
      const firstOlder =
        !second ||
        (first &&
          (compareLegacyAccess
            ? first.touchedAt <= second.touchedAt
            : first[field] <= second[field]));
      const entry = firstOlder ? first : second;
      const category = categories[firstOlder ? 0 : 1];
      await result(category.entries.delete(entry.key));
      category.meta.bytes = Math.max(
        0,
        category.meta.bytes - (entry.bytes ?? entryBytes(entry.key, entry.videoId, entry.value))
      );
      if (bytesIn(categories) <= target) {
        break;
      }
      if (firstOlder) {
        first = await ordinary(true);
      } else {
        second = await external(true);
      }
    }
  }

  async function putRecords(
    tx,
    records,
    prefs,
    isCurrent,
    signal,
    isExternal,
    checkBinding,
    reclaim
  ) {
    if (signal?.aborted || !isCurrent() || (checkBinding && !(await checkBinding(tx)))) {
      return false;
    }
    return withCapacity(tx, async (ordinary, external, order) => {
      const categories = [ordinary, external];
      const category = isExternal ? external : ordinary;
      const accepted = [];
      let quotaRecovery = reclaim;
      for (const { key, videoId, fileHash, update } of records) {
        if (signal?.aborted || !isCurrent()) {
          return false;
        }
        const old = await result(category.entries.get(key));
        const value = update(old?.value);
        const bytes = entryBytes(key, videoId, value);
        if (bytes > prefs.maxBytes) {
          continue;
        }
        let oldBytes = old ? (old.bytes ?? entryBytes(key, videoId, old.value)) : 0;
        if (quotaRecovery) {
          quotaRecovery = false;
          const room = prefs.maxBytes - bytes + oldBytes;
          await trim(
            categories,
            Math.min(room, Math.floor(bytesIn(categories) * 0.9)),
            prefs.strategy,
            order
          );
          if (old && !(await result(category.entries.getKey(key)))) {
            oldBytes = 0;
          }
        }
        const lastUsed = ++order.clock;
        await result(
          category.entries.put({
            key,
            videoId,
            ...(isExternal ? { fileHash } : {}),
            value,
            bytes,
            created: old?.created ?? old?.lastUsed ?? lastUsed,
            lastUsed,
            touchedAt: Date.now()
          })
        );
        category.meta.bytes += bytes - oldBytes;
        category.meta.clock = lastUsed;
        accepted.push(key);
      }
      const overCapacity = accepted.length > 0 && bytesIn(categories) > prefs.maxBytes;
      if (overCapacity) {
        await trim(categories, prefs.maxBytes, prefs.strategy, order);
      }
      if (accepted.length !== records.length) {
        return false;
      }
      if (overCapacity) {
        for (const key of accepted) {
          if (!(await result(category.entries.getKey(key)))) {
            return false;
          }
        }
      }
      return true;
    });
  }

  async function writeRecords({ records, limit, isCurrent, signal, isExternal, checkBinding }) {
    if (!records.length || signal?.aborted || !isCurrent()) {
      return false;
    }
    const stores = isExternal ? [...translationStores, "external_bindings"] : translationStores;
    const prepare = async () => {
      const prefs = await settings(true);
      return {
        ...prefs,
        maxBytes: limit === undefined ? prefs.maxBytes : Math.min(limit, prefs.maxBytes)
      };
    };
    const attempt = (reclaim) =>
      executeStores(
        stores,
        "readwrite",
        (tx, prefs) =>
          prefs.enabled && (!isExternal || prefs.subtitle)
            ? putRecords(tx, records, prefs, isCurrent, signal, isExternal, checkBinding, reclaim)
            : false,
        signal,
        prepare
      );
    try {
      return await attempt(false);
    } catch (error) {
      if (error?.name === "QuotaExceededError") {
        return attempt(true).catch(() => false);
      }
      return false;
    }
  }

  function touch(category, entry, order) {
    entry.created ??= entry.lastUsed ?? 0;
    entry.lastUsed = ++order.clock;
    entry.touchedAt = Date.now();
    category.meta.clock = entry.lastUsed;
    return result(category.entries.put(entry));
  }

  function readRecords(keys, isExternal) {
    return executeStores(translationStores, "readwrite", (tx) =>
      withCapacity(tx, async (ordinary, external, order) => {
        const category = isExternal ? external : ordinary;
        const found = new Map();
        for (const key of keys) {
          const entry = await result(category.entries.get(key));
          if (entry) {
            await touch(category, entry, order);
            found.set(key, entry.value);
          }
        }
        return found;
      })
    ).catch(() => new Map());
  }

  function write(records, limit, expectedGeneration = generation, signal) {
    return writeRecords({
      records,
      limit,
      signal,
      isCurrent: () =>
        expectedGeneration === generation &&
        records.every(
          ({ key, expectedRevision }) =>
            expectedRevision === undefined || expectedRevision === revision(key)
        )
    });
  }

  function captions(videoId, trackKey) {
    return executeStores(translationStores, "readwrite", (tx) =>
      withCapacity(
        tx,
        (ordinary, _external, order) =>
          new Promise((resolve, reject) => {
            const range = IDBKeyRange.bound([videoId, 0], [videoId, Number.MAX_SAFE_INTEGER]);
            const request = ordinary.entries.index("video").openCursor(range, "prev");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const cursor = request.result;
              const entry = cursor?.value;
              const data = entry?.value?.captionData;
              if (data && (!trackKey || trackKey === data.trackKey)) {
                touch(ordinary, entry, order).then(() => resolve(data), reject);
              } else if (cursor) {
                cursor.continue();
              } else {
                resolve(null);
              }
            };
          })
      )
    ).catch(() => null);
  }

  function remove(key) {
    keyRevisions.set(key, revision(key) + 1);
    return executeStores(ordinaryStores, "readwrite", async (tx) => {
      const { entries, metadata, meta } = await loadCategory(tx, ordinaryStores);
      const entry = await result(entries.get(key));
      if (entry) {
        await result(entries.delete(key));
        meta.bytes -= entry.bytes ?? entryBytes(entry.key, entry.videoId, entry.value);
        await result(metadata.put(meta, "usage"));
      }
    });
  }

  function usage() {
    return executeStores(
      ordinaryStores,
      "readonly",
      async (tx) => (await loadCategory(tx, ordinaryStores)).meta.bytes
    );
  }

  function combinedUsage() {
    return executeStores(translationStores, "readonly", async (tx) => {
      const ordinary = await loadCategory(tx, ordinaryStores);
      const external = await loadCategory(tx, externalStores);
      return { ordinaryBytes: ordinary.meta.bytes, externalBytes: external.meta.bytes };
    });
  }

  function maintain(limit) {
    return executeStores(
      translationStores,
      "readwrite",
      (tx, prefs) =>
        withCapacity(tx, async (ordinary, external, order) => {
          const categories = [ordinary, external];
          await trim(
            categories,
            limit === undefined ? prefs.maxBytes : limit,
            prefs.strategy,
            order
          );
          return bytesIn(categories);
        }),
      undefined,
      () => settings(true)
    );
  }

  function externalUsage() {
    return executeStores(
      externalStores,
      "readonly",
      async (tx) => (await loadCategory(tx, externalStores)).meta.bytes
    );
  }

  function pendingLegacyCleanup() {
    return executeStores(["metadata"], "readonly", (tx) =>
      result(tx.objectStore("metadata").get(legacyCleanupKey))
    );
  }

  function finishLegacyCleanup(token) {
    return executeStores(["metadata"], "readwrite", async (tx) => {
      const metadata = tx.objectStore("metadata");
      if ((await result(metadata.get(legacyCleanupKey))) === token) {
        await result(metadata.delete(legacyCleanupKey));
      }
    });
  }

  function clear({ all = false, legacyToken } = {}) {
    generation++;
    keyRevisions.clear();
    if (all) {
      externalGeneration++;
      externalKeyRevisions.clear();
    }
    return executeStores(all ? translationStores : ordinaryStores, "readwrite", async (tx) => {
      for (const [entries, metadata] of all ? [ordinaryStores, externalStores] : [ordinaryStores]) {
        const meta = tx.objectStore(metadata);
        const previous = await result(meta.get("usage"));
        await result(tx.objectStore(entries).clear());
        await result(meta.put({ bytes: 0, clock: previous?.clock ?? 0 }, "usage"));
      }
      if (legacyToken) {
        await result(tx.objectStore("metadata").put(legacyToken, legacyCleanupKey));
      }
    });
  }

  function executeStores(storeNames, mode, operation, signal, prepare) {
    const work = queue.then(async () => {
      if (signal?.aborted) {
        return false;
      }
      const prepared = prepare && (await prepare());
      const db = await open();
      if (signal?.aborted) {
        return false;
      }
      const tx = db.transaction(storeNames, mode);
      const finished = new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
      });
      finished.catch(() => {});
      const abort = () => {
        try {
          tx.abort();
        } catch (error) {}
      };
      signal?.addEventListener("abort", abort, { once: true });
      const timer = setTimeout(abort, 3000);
      try {
        const value = await operation(tx, prepared);
        await finished;
        return value;
      } catch (error) {
        try {
          tx.abort();
        } catch (abortError) {}
        throw error;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
      }
    });
    queue = work.catch(() => {});
    return work;
  }

  return Object.freeze({
    settings,
    read: (keys) => readRecords(keys, false),
    revision,
    write,
    captions,
    remove,
    usage,
    combinedUsage,
    externalUsage,
    pendingLegacyCleanup,
    finishLegacyCleanup,
    maintain,
    clear,
    generation: () => generation,
    externalDb: Object.freeze({
      executeStores,
      result,
      encoder,
      read: (key) => readRecords([key], true).then((found) => found.get(key) ?? null),
      write: (record, options) => writeRecords({ ...options, records: [record], isExternal: true }),
      externalGeneration: () => externalGeneration,
      bumpExternalGeneration: () => ++externalGeneration,
      externalFilesGeneration: () => externalFilesGeneration,
      bumpExternalFilesGeneration: () => ++externalFilesGeneration,
      externalRevision,
      bumpExternalRevision: (key) => {
        const next = externalRevision(key) + 1;
        externalKeyRevisions.set(key, next);
        return next;
      },
      clearExternalRevisions: () => externalKeyRevisions.clear()
    })
  });
})();
