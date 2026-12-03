"use strict";

YTT.TranslationCache = (() => {
  const { DEFAULT_CACHE_SETTINGS, CACHE_CAPACITIES_MB } = YTT.Constants;
  const encoder = new TextEncoder();
  let opening;
  let queue = Promise.resolve();
  let generation = 0;
  let externalGeneration = 0;
  let externalFilesGeneration = 0;
  const keyRevisions = new Map();
  const externalKeyRevisions = new Map();
  const recent = new Map();

  function revision(key) {
    return keyRevisions.get(key) ?? 0;
  }
  function externalRevision(key) {
    return externalKeyRevisions.get(key) ?? 0;
  }

  async function settings() {
    let stored;
    try {
      stored = await chrome.storage.local.get(DEFAULT_CACHE_SETTINGS);
    } catch (error) {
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
        const request = indexedDB.open("yst-translation-cache", 2);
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

  async function trim(entries, meta, target, strategy, keep = new Set()) {
    const all = await result(entries.getAll());
    all.sort((a, b) => {
      const order = (entry) =>
        strategy === "fifo"
          ? (entry.created ?? entry.lastUsed)
          : (recent.get(entry.key) ?? entry.lastUsed);
      return order(a) - order(b);
    });
    for (const entry of all) {
      if (meta.bytes <= target) {
        break;
      }
      if (!keep.has(entry.key)) {
        await result(entries.delete(entry.key));
        recent.delete(entry.key);
        meta.bytes -= entry.bytes;
      }
    }
  }

  async function run(operation, signal) {
    if (signal?.aborted) {
      return false;
    }
    const db = await open();
    if (signal?.aborted) {
      return false;
    }
    const tx = db.transaction(["entries", "metadata"], "readwrite");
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
    const timer = setTimeout(abort, 2000);
    const entries = tx.objectStore("entries");
    const metadata = tx.objectStore("metadata");
    try {
      const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
      const value = await operation(entries, meta);
      metadata.put(meta, "usage");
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
  }

  function execute(operation, signal) {
    const work = queue.then(() => run(operation, signal));
    queue = work.catch(() => {});
    return work;
  }

  async function read(keys) {
    return execute(async (entries, meta) => {
      const found = new Map();
      for (const key of keys) {
        const entry = await result(entries.get(key));
        if (entry) {
          recent.set(key, ++meta.clock);
          if (!entry.touchedAt || Date.now() - entry.touchedAt >= 60000) {
            entry.lastUsed = recent.get(key);
            entry.touchedAt = Date.now();
            entries.put(entry);
          }
          found.set(key, entry.value);
        }
      }
      return found;
    }).catch(() => new Map());
  }

  async function write(records, maxBytes, expectedGeneration = generation, signal) {
    const isCurrent = () =>
      expectedGeneration === generation &&
      records.every(
        ({ key, expectedRevision }) =>
          expectedRevision === undefined || expectedRevision === revision(key)
      );
    if (!records.length || signal?.aborted || !isCurrent()) {
      return false;
    }
    const { strategy } = await settings();
    function store(reclaim) {
      return execute(async (entries, meta) => {
        if (!isCurrent()) {
          return false;
        }
        if (reclaim) {
          await trim(
            entries,
            meta,
            Math.floor(meta.bytes * 0.9),
            strategy,
            new Set(records.map(({ key }) => key))
          );
        }
        const keep = new Set();
        for (const { key, videoId, update } of records) {
          const old = await result(entries.get(key));
          const value = update(old?.value);
          const bytes = encoder.encode(JSON.stringify([key, videoId, value])).byteLength + 64;
          if (bytes >= maxBytes * 0.9) {
            continue;
          }
          keep.add(key);
          const lastUsed = ++meta.clock;
          recent.delete(key);
          entries.put({
            key,
            videoId,
            value,
            bytes,
            created: old?.created ?? old?.lastUsed ?? lastUsed,
            lastUsed,
            touchedAt: Date.now()
          });
          meta.bytes += bytes - (old?.bytes || 0);
        }
        if (meta.bytes > maxBytes) {
          await trim(entries, meta, Math.floor(maxBytes * 0.9), strategy);
        }
        return keep.size === records.length;
      }, signal);
    }
    try {
      return await store(false);
    } catch (error) {
      if (error?.name === "QuotaExceededError") {
        return store(true).catch(() => false);
      }
      return false;
    }
  }

  function captions(videoId, trackKey) {
    return execute(
      (entries, meta) =>
        new Promise((resolve, reject) => {
          const range = IDBKeyRange.bound([videoId, 0], [videoId, Number.MAX_SAFE_INTEGER]);
          const request = entries.index("video").openCursor(range, "prev");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const cursor = request.result;
            const entry = cursor?.value;
            const data = entry?.value?.captionData;
            if (data && (!trackKey || trackKey === data.trackKey)) {
              recent.set(entry.key, ++meta.clock);
              if (!entry.touchedAt || Date.now() - entry.touchedAt >= 60000) {
                entry.lastUsed = recent.get(entry.key);
                entry.touchedAt = Date.now();
                cursor.update(entry);
              }
              resolve(data);
            } else if (cursor) {
              cursor.continue();
            } else {
              resolve(null);
            }
          };
        })
    ).catch(() => null);
  }

  function remove(key) {
    // 先使旧写入失效，再将物理删除排入同一个 IDB 队列。
    keyRevisions.set(key, revision(key) + 1);
    return execute(async (entries, meta) => {
      const entry = await result(entries.get(key));
      if (entry) {
        await result(entries.delete(key));
        meta.bytes -= entry.bytes;
      }
      recent.delete(key);
    });
  }

  async function usage(maxBytes) {
    const { strategy } = await settings();
    return execute(async (entries, meta) => {
      if (meta.bytes > maxBytes) {
        await trim(entries, meta, Math.floor(maxBytes * 0.9), strategy);
      }
      return meta.bytes;
    });
  }

  function clear() {
    generation++;
    keyRevisions.clear();
    return execute(async (entries, meta) => {
      await result(entries.clear());
      recent.clear();
      meta.bytes = 0;
    });
  }

  function executeStores(storeNames, mode, operation, signal) {
    const work = queue.then(async () => {
      if (signal?.aborted) {
        return false;
      }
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
        const value = await operation(tx);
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
    read,
    revision,
    write,
    captions,
    remove,
    usage,
    clear,
    generation: () => generation,
    externalDb: Object.freeze({
      executeStores,
      result,
      encoder,
      settings,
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
