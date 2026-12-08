"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");

function createMemoryIndexedDB() {
  const faults = { putStore: null, deleteStore: null, readStore: null };
  const databases = new Map();

  function keyTuple(val) {
    return JSON.stringify(val);
  }
  function extractKey(record, keyPath) {
    if (Array.isArray(keyPath)) {
      return keyPath.map((k) => record[k]);
    }
    return record[keyPath];
  }
  function compareKeys(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const diff = compareKeys(a[i], b[i]);
        if (diff) {
          return diff;
        }
      }
      return a.length - b.length;
    }
    return a < b ? -1 : a > b ? 1 : 0;
  }

  class MemoryDB {
    constructor(name, version) {
      this.name = name;
      this.version = version;
      this.stores = new Map();
      this.onversionchange = null;
      this.onclose = null;
    }
    get objectStoreNames() {
      const names = Array.from(this.stores.keys());
      names.contains = (n) => this.stores.has(n);
      return names;
    }
    createObjectStore(name, opts = {}) {
      const store = {
        name,
        keyPath: opts.keyPath || null,
        records: new Map(),
        indexes: new Map(),
        createIndex(idxName, keyPath) {
          store.indexes.set(idxName, { name: idxName, keyPath });
        }
      };
      this.stores.set(name, store);
      return {
        createIndex: (idxName, keyPath) => store.indexes.set(idxName, { name: idxName, keyPath })
      };
    }
    transaction(storeNames, mode) {
      const backup =
        mode === "readwrite"
          ? storeNames.map((name) => [name, structuredClone(this.stores.get(name).records)])
          : [];
      const tx = {
        oncomplete: null,
        onabort: null,
        error: null,
        aborted: false,
        objectStore: (name) => makeStoreHandle(this.stores.get(name), tx),
        abort: () => {
          tx.aborted = true;
          for (const [name, records] of backup) {
            this.stores.get(name).records = records;
          }
          if (tx.onabort) {
            queueMicrotask(() => tx.onabort());
          }
        }
      };
      setImmediate(() => {
        if (!tx.aborted && tx.oncomplete) {
          tx.oncomplete();
        }
      });
      return tx;
    }
    close() {}
  }

  function makeReq(fn) {
    const req = { onsuccess: null, onerror: null, result: undefined, error: null };
    queueMicrotask(() => {
      try {
        req.result = fn();
        if (req.onsuccess) {
          req.onsuccess();
        }
      } catch (err) {
        req.error = err;
        if (req.onerror) {
          req.onerror();
        }
      }
    });
    return req;
  }

  function makeStoreHandle(store) {
    function matchRange(k, range) {
      if (!range) {
        return true;
      }
      if (range.type === "only") {
        return compareKeys(k, range.val) === 0;
      }
      if (range.type === "bound") {
        return compareKeys(k, range.lower) >= 0 && compareKeys(k, range.upper) <= 0;
      }
      return compareKeys(k, range) === 0;
    }
    return {
      createIndex: (...args) => store.createIndex(...args),
      get: (key) =>
        makeReq(() => {
          if (faults.readStore === store.name) {
            throw new Error("Injected read error");
          }
          return structuredClone(store.records.get(keyTuple(key)));
        }),
      getKey: (key) => makeReq(() => (store.records.has(keyTuple(key)) ? key : undefined)),
      getAll: () => makeReq(() => Array.from(store.records.values())),
      getAllKeys: () => makeReq(() => Array.from(store.records.keys(), JSON.parse)),
      count: () => makeReq(() => store.records.size),
      put: (val, explicitKey) =>
        makeReq(() => {
          if (faults.putStore === store.name) {
            throw new Error("Injected put error");
          }
          const k = store.keyPath ? extractKey(val, store.keyPath) : explicitKey;
          store.records.set(keyTuple(k), structuredClone(val));
          return k;
        }),
      delete: (key) =>
        makeReq(() => {
          if (faults.deleteStore === store.name) {
            throw new Error("Injected delete error");
          }
          store.records.delete(keyTuple(key));
        }),
      clear: () =>
        makeReq(() => {
          store.records.clear();
        }),
      index: (idxName) => {
        const idx = store.indexes.get(idxName);
        return {
          getAllKeys: (range) =>
            makeReq(() => {
              const out = [];
              for (const rec of store.records.values()) {
                const idxKey = extractKey(rec, idx.keyPath);
                if (idxKey !== undefined && matchRange(idxKey, range)) {
                  out.push(extractKey(rec, store.keyPath));
                }
              }
              return out;
            }),
          count: (range) =>
            makeReq(() => {
              let count = 0;
              for (const rec of store.records.values()) {
                const idxKey = extractKey(rec, idx.keyPath);
                if (idxKey !== undefined && matchRange(idxKey, range)) {
                  count++;
                }
              }
              return count;
            }),
          openCursor: (range, dir) => {
            const req = { onsuccess: null, onerror: null, result: null };
            queueMicrotask(() => {
              const items = [];
              for (const [tk, rec] of store.records.entries()) {
                const idxKey = extractKey(rec, idx.keyPath);
                if (idxKey !== undefined && matchRange(idxKey, range)) {
                  items.push({ tk, idxKey, rec });
                }
              }
              items.sort((a, b) =>
                dir === "prev" ? compareKeys(b.idxKey, a.idxKey) : compareKeys(a.idxKey, b.idxKey)
              );
              let pos = 0;
              function advance() {
                if (pos >= items.length) {
                  req.result = null;
                  if (req.onsuccess) {
                    req.onsuccess();
                  }
                  return;
                }
                const current = items[pos++];
                req.result = {
                  value: structuredClone(current.rec),
                  primaryKey: JSON.parse(current.tk),
                  update: (next) => store.records.set(current.tk, structuredClone(next)),
                  continue: () => queueMicrotask(advance)
                };
                if (req.onsuccess) {
                  req.onsuccess();
                }
              }
              advance();
            });
            return req;
          }
        };
      }
    };
  }

  return {
    faults,
    IDBKeyRange: {
      only: (val) => ({ type: "only", val }),
      bound: (lower, upper) => ({ type: "bound", lower, upper })
    },
    indexedDB: {
      open(name, version = 1) {
        const req = { onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => {
          let db = databases.get(name);
          const oldVersion = db ? db.version : 0;
          if (!db) {
            db = new MemoryDB(name, version);
            databases.set(name, db);
          }
          req.result = db;
          if (version > oldVersion) {
            db.version = version;
            if (req.onupgradeneeded) {
              req.transaction = { objectStore: (name) => makeStoreHandle(db.stores.get(name)) };
              req.onupgradeneeded({ oldVersion, newVersion: version });
            }
          }
          if (req.onsuccess) {
            req.onsuccess();
          }
        });
        return req;
      }
    }
  };
}

function createEnv(idb = createMemoryIndexedDB(), maxBytes) {
  const storageData = {
    cacheEnabled: true,
    cacheCapacityMB: maxBytes === undefined ? 50 : maxBytes / 1048576,
    cacheStrategy: "lru",
    cacheTitles: true,
    cacheComments: true,
    cacheSubtitles: true
  };
  const context = {
    console,
    setTimeout,
    clearTimeout,
    TextEncoder,
    TextDecoder,
    ArrayBuffer,
    Uint8Array,
    crypto: globalThis.crypto,
    indexedDB: idb.indexedDB,
    IDBKeyRange: idb.IDBKeyRange,
    chrome: {
      storage: {
        local: {
          get: async (defaults) => {
            if (defaults === null) {
              return { ...storageData };
            }
            if (typeof defaults === "string") {
              return { [defaults]: storageData[defaults] };
            }
            const out = {};
            for (const [k, v] of Object.entries(defaults || {})) {
              out[k] = k in storageData ? storageData[k] : v;
            }
            return out;
          },
          set: async (patch) => Object.assign(storageData, patch),
          remove: async (keys) => {
            for (const k of [].concat(keys)) {
              delete storageData[k];
            }
          }
        }
      }
    }
  };
  context.globalThis = context;
  vm.createContext(context);
  for (const file of [
    "src/shared/constants.js",
    "src/shared/messages.js",
    "src/shared/utils.js",
    "src/content/subtitle-parser.js",
    "src/content/external-subtitle-parser.js",
    "src/background/translation-cache.js",
    "src/background/external-subtitle-store.js",
    "src/background/subtitle-cache.js",
    "src/background/subtitle-translation.js"
  ]) {
    vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
    if (file === "src/shared/constants.js" && maxBytes !== undefined) {
      context.YTT.Constants = {
        ...context.YTT.Constants,
        CACHE_CAPACITIES_MB: [maxBytes / 1048576]
      };
    }
  }
  return { context, idb, storageData };
}

test("ExternalSubtitleParser decodes BOM/UTF-16, parses SRT/VTT, sanitizes HTML and rejects invalid input", async () => {
  const { context } = createEnv();
  const Parser = context.YTT.ExternalSubtitleParser;
  const M = context.YTT.Messages;

  // UTF-8 BOM + CRLF + 多行 + HTML/ASS 清洗
  const srtText =
    "\uFEFF1\r\n00:00:01,500 --> 00:00:04,000\r\n<b>Hello</b> {\\an8}World\r\nSecond line\r\n\r\n2\r\n00:00:05,000 --> 00:00:07,250\r\n你好 <script>alert(1)</script> 世界\r\n";
  const utf8Buf = new TextEncoder().encode(srtText).buffer;
  const parsedSrt = await Parser.parseFile({ fileName: "demo.srt", buffer: utf8Buf });
  assert.equal(parsedSrt.format, "srt");
  assert.equal(parsedSrt.cueCount, 2);
  assert.equal(parsedSrt.cues[0].startMs, 1500);
  assert.equal(parsedSrt.cues[0].endMs, 4000);
  assert.equal(parsedSrt.cues[0].text, "Hello World\nSecond line");
  assert.equal(parsedSrt.cues[1].text, "你好 alert(1) 世界");
  assert.ok(parsedSrt.fileHash.startsWith("sha256-"));

  // UTF-16 LE BOM
  const vttStr = "WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n한국어 자막";
  const leBytes = new Uint8Array(2 + vttStr.length * 2);
  leBytes[0] = 0xff;
  leBytes[1] = 0xfe;
  for (let i = 0; i < vttStr.length; i++) {
    const code = vttStr.charCodeAt(i);
    leBytes[2 + i * 2] = code & 0xff;
    leBytes[2 + i * 2 + 1] = code >> 8;
  }
  const parsedVtt = await Parser.parseFile({ fileName: "ko.vtt", buffer: leBytes.buffer });
  assert.equal(parsedVtt.format, "vtt");
  assert.equal(parsedVtt.cues[0].text, "한국어 자막");

  // 非法 UTF-8 字节拒绝解码
  const badUtf8 = new Uint8Array([0xff, 0xfe, 0x00]).buffer; // 奇数长度 UTF-16LE
  await assert.rejects(() => Parser.parseFile({ fileName: "bad.srt", buffer: badUtf8 }), (e) => e.code === M.EXTERNAL_SUBTITLE_DECODE_FAILED);

  // 超限文件拒绝
  const huge = new Uint8Array(Parser.MAX_FILE_BYTES + 1).buffer;
  await assert.rejects(() => Parser.parseFile({ fileName: "huge.srt", buffer: huge }), (e) => e.code === M.EXTERNAL_SUBTITLE_TOO_LARGE);
});

test("IndexedDB v1->v3 upgrade preserves legacy data and isolates A/B/C domains with ref-counted removal", async () => {
  const { context, idb } = createEnv();

  // 先模拟 v1 数据库并写入 A 类普通缓存数据
  await new Promise((resolve) => {
    const req = idb.indexedDB.open("yst-translation-cache", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      const entries = db.createObjectStore("entries", { keyPath: "key" });
      entries.createIndex("lastUsed", "lastUsed");
      entries.createIndex("video", ["videoId", "lastUsed"]);
      db.createObjectStore("metadata");
    };
    req.onsuccess = () => {
      const tx = req.result.transaction(["entries", "metadata"], "readwrite");
      tx.objectStore("entries").put({
        key: "ytt-sub:v2:legacyVid",
        videoId: "legacyVid",
        value: { translations: { "cue-000001": "旧普通译文" } },
        bytes: 100,
        lastUsed: 1
      });
      tx.objectStore("metadata").put({ bytes: 100, clock: 1 }, "usage");
      tx.oncomplete = resolve;
    };
  });

  const store = context.YTT.ExternalSubtitleStore.createStore();
  const cache = context.YTT.TranslationCache;

  // 确认 v1 原有数据在 v3 升级后完整保留
  const legacyMap = await cache.read(["ytt-sub:v2:legacyVid"]);
  assert.equal(legacyMap.get("ytt-sub:v2:legacyVid").translations["cue-000001"], "旧普通译文");

  // 两个视频绑定同一个 fileHash（去重存储 C 类）
  const sharedHash = "sha256-shared001";
  await store.saveBinding({
    videoId: "vidA",
    fileHash: sharedHash,
    fileName: "shared.srt",
    format: "srt",
    rawText: "1\n00:00:01,000 --> 00:00:02,000\nHello",
    bytes: 40,
    sourceLanguage: "en",
    offsetMs: 500
  });
  await store.saveBinding({
    videoId: "vidB",
    fileHash: sharedHash,
    fileName: "shared.srt",
    format: "srt",
    rawText: "1\n00:00:01,000 --> 00:00:02,000\nHello",
    bytes: 40,
    sourceLanguage: "en",
    offsetMs: -200
  });

  // 为 vidA 与 vidB 写入 B 类外部译文
  await store.writeTranslations({
    key: "ytt-ext-sub:v1:vidA:" + sharedHash,
    videoId: "vidA",
    fileHash: sharedHash,
    epoch: store.externalGeneration(),
    filesEpoch: store.externalFilesGeneration(),
    bindingEpoch: store.bindingRevision("vidA"),
    revision: store.externalRevision("ytt-ext-sub:v1:vidA:" + sharedHash),
    update: () => ({ translations: { "cue-000001": "你好A" } })
  });
  await store.writeTranslations({
    key: "ytt-ext-sub:v1:vidB:" + sharedHash,
    videoId: "vidB",
    fileHash: sharedHash,
    epoch: store.externalGeneration(),
    filesEpoch: store.externalFilesGeneration(),
    bindingEpoch: store.bindingRevision("vidB"),
    revision: store.externalRevision("ytt-ext-sub:v1:vidB:" + sharedHash),
    update: () => ({ translations: { "cue-000001": "你好B" } })
  });

  // 清除 A 类普通缓存不影响 B/C 类
  await cache.clear();
  assert.ok(await store.getBinding("vidA"));
  assert.equal((await store.readTranslations("ytt-ext-sub:v1:vidA:" + sharedHash)).translations["cue-000001"], "你好A");

  // 移除 vidA：必删 vidA binding 与 vidA 专属译文，但保留 sharedHash 文件与 vidB
  const staleEpoch = store.externalGeneration();
  const staleFilesEpoch = store.externalFilesGeneration();
  const staleBinding = store.bindingRevision("vidA");
  const staleRev = store.externalRevision("ytt-ext-sub:v1:vidA:" + sharedHash);
  await store.removeBinding("vidA");
  assert.equal(await store.getBinding("vidA"), null);
  assert.equal(await store.readTranslations("ytt-ext-sub:v1:vidA:" + sharedHash), null);
  assert.ok(await store.getBinding("vidB"));
  assert.equal((await store.readTranslations("ytt-ext-sub:v1:vidB:" + sharedHash)).translations["cue-000001"], "你好B");

  // 已删除 vidA 的旧请求不得复活数据
  const revived = await store.writeTranslations({
    key: "ytt-ext-sub:v1:vidA:" + sharedHash,
    videoId: "vidA",
    fileHash: sharedHash,
    epoch: staleEpoch,
    filesEpoch: staleFilesEpoch,
    bindingEpoch: staleBinding,
    revision: staleRev,
    update: () => ({ translations: { "cue-000001": "复活" } })
  });
  assert.equal(revived, false);
  assert.equal(await store.readTranslations("ytt-ext-sub:v1:vidA:" + sharedHash), null);

  // 清除 B 类外部译文，保留 C 类 vidB 文件与偏移
  await store.clearTranslations();
  assert.equal(await store.readTranslations("ytt-ext-sub:v1:vidB:" + sharedHash), null);
  assert.equal((await store.getBinding("vidB")).offsetMs, -200);

  // 删除全部外部文件，统计归零
  await store.clearAllFiles();
  assert.deepStrictEqual({ ...(await store.getStats()) }, {
    bindingCount: 0,
    fileCount: 0,
    fileBytes: 0,
    translationCount: 0,
    translationBytes: 0
  });
});

test("SubtitleTranslation translates external subtitles with DeepSeek and Gemini automatically without consent", async () => {
  const { context } = createEnv();
  assert.equal(context.YTT.Messages.EXTERNAL_CLOUD_CONSENT_GET, undefined);
  assert.equal(context.YTT.Messages.EXTERNAL_CLOUD_CONSENT_SET, undefined);
  assert.equal(context.YTT.Messages.EXTERNAL_CLOUD_CONSENT_REQUIRED, undefined);

  const store = context.YTT.ExternalSubtitleStore.createStore();
  const adapter = context.YTT.SubtitleCache.createAdapter({
    isTranslation: (v) => typeof v === "string" && v.length > 0,
    externalStore: store
  });
  let currentModelId = "deepseek-flash";
  let apiCalls = 0;
  let simulateMissingKey = false;
  const handler = context.YTT.SubtitleTranslation.createHandler({
    hasOnlyFields: (obj, allowed) => Object.keys(obj).every((k) => allowed.includes(k)),
    validTranslationText: (t) => typeof t === "string" && t.length > 0,
    getSettings: async () => ({
      modelId: currentModelId,
      targetLanguage: "zh-CN"
    }),
    descriptorKey: context.YTT.SubtitleCache.descriptorKey,
    matchesDescriptor: context.YTT.SubtitleCache.matchesDescriptor,
    cacheGet: adapter.cacheGet,
    mergeSubtitleEntry: adapter.mergeSubtitleEntry,
    isTranslation: (v) => typeof v === "string" && v.length > 0,
    shareTranslations: async (items, epoch, fn) => fn(items.map(([, item]) => item), new AbortController().signal),
    apiAttempt: async () => {
      apiCalls++;
      if (simulateMissingKey) {
        return { ok: false, code: context.YTT.Messages.EMPTY_API_KEY };
      }
      return { ok: true, data: { translations: [{ id: "cue-000001", translatedText: "你好" }] } };
    },
    serviceLog: async () => {},
    sharedTranslationRequests: {
      register: () => ({ signal: new AbortController().signal, release: () => {} })
    },
    externalStore: store
  });

  const makeMsg = (modelId, videoId) => ({
    videoId,
    sessionId: "s1",
    generation: 1,
    requestId: "r-" + modelId,
    sourceLanguage: "en",
    targetLanguage: "zh-CN",
    descriptor: {
      sourceType: "external",
      videoId,
      fileHash: "sha256-abc",
      sourceLanguage: "en",
      modelId,
      targetLanguage: "zh-CN",
      parserVersion: context.YTT.Constants.PARSER_VERSION,
      promptVersion: context.YTT.Constants.PROMPT_VERSION
    },
    itemsToTranslate: [{ id: "cue-000001", text: "Hello" }]
  });

  // DeepSeek 无需授权直接翻译
  const deepseekResult = await handler(makeMsg("deepseek-flash", "vidExt01"), { tab: { id: 1 } });
  assert.equal(deepseekResult.ok, true);
  assert.equal(apiCalls, 1);

  // Gemini 无需授权直接翻译
  currentModelId = "gemini-3.1-flash-lite";
  const geminiResult = await handler(makeMsg("gemini-3.1-flash-lite", "vidExt02"), { tab: { id: 1 } });
  assert.equal(geminiResult.ok, true);
  assert.equal(apiCalls, 2);

  // API Key 缺失等真实错误仍正常返回
  simulateMissingKey = true;
  const keyError = await handler(makeMsg("gemini-3.1-flash-lite", "vidExt03"), { tab: { id: 1 } });
  assert.equal(keyError.ok, false);
  assert.equal(keyError.code, context.YTT.Messages.EMPTY_API_KEY);
});

test("library deletes only the confirmed file and rejects stale selection and in-flight writes", async () => {
  const { context } = createEnv();
  const store = context.YTT.ExternalSubtitleStore.createStore();
  const save = (videoId, fileHash, fileName, offsetMs) =>
    store.saveBinding({
      videoId,
      fileHash,
      fileName,
      offsetMs,
      format: "srt",
      rawText: "fixture"
    });
  const record = (videoId, fileHash, key) => ({
    key,
    videoId,
    fileHash,
    epoch: store.externalGeneration(),
    filesEpoch: store.externalFilesGeneration(),
    bindingEpoch: store.bindingRevision(videoId),
    revision: store.externalRevision(key),
    update: () => ({ translations: { "cue-000001": "fixture translation" } })
  });
  await save("fixture0001", "shared", "<first>.srt", 30);
  await save("fixture0003", "other", "other.srt", 90);
  const selection = async () =>
    (await store.listFiles()).files.find(({ fileHash }) => fileHash === "shared");
  const first = await selection();
  assert.equal(first.bindings[0].fileName, "<first>.srt");
  assert.equal("rawText" in first, false);
  assert.equal((await store.deleteFile("other", first.selection)).stale, true);
  await save("fixture0002", "shared", "alias.srt", -40);
  assert.equal((await store.deleteFile("shared", first.selection)).stale, true);
  assert.equal((await store.getBinding("fixture0002")).offsetMs, -40);

  const other = record("fixture0003", "other", "other-cached");
  const pending = record("fixture0001", "shared", "never-written");
  await store.writeTranslations(other);
  await store.writeTranslations(record("fixture0002", "shared", "shared-cached"));
  const confirmed = await selection();
  const result = await store.deleteFile("shared", confirmed.selection);
  assert.equal(result.ok, true);
  assert.deepEqual([...result.videoIds].sort(), ["fixture0001", "fixture0002"]);
  assert.equal(await store.getBinding("fixture0001"), null);
  assert.equal(await store.getBinding("fixture0002"), null);
  assert.equal(await store.readTranslations("shared-cached"), null);
  assert.equal((await store.getBinding("fixture0003")).offsetMs, 90);
  assert.ok(await store.readTranslations("other-cached"));
  assert.equal(await store.writeTranslations(other), true);
  await save("fixture0001", "shared", "<first>.srt", 30);
  assert.equal(await store.writeTranslations(pending), false);
  assert.equal(await store.writeTranslations(record("fixture0001", "shared", "new")), true);
  assert.equal((await store.deleteFile("shared", confirmed.selection)).stale, true);
});

for (const strategy of ["lru", "fifo"]) {
  test(`shared capacity uses ${strategy.toUpperCase()} across both translation stores`, async () => {
    const capacity = 300;
    const { context, storageData, idb } = createEnv(createMemoryIndexedDB(), capacity);
    storageData.cacheStrategy = strategy;
    const value = "x".repeat(46);
    const { TranslationCache: cache, ExternalSubtitleStore } = context.YTT;
    const external = ExternalSubtitleStore.createStore();
    const videoId = "fixture0001";
    const fileHash = "shared";
    await external.saveBinding({
      videoId,
      fileHash,
      offsetMs: 100,
      fileName: "source.srt",
      rawText: "source"
    });
    const putOrdinary = (key, data = value) => cache.write([{ key, update: () => data }]);
    const putExternal = (key) =>
      external.writeTranslations({
        key,
        videoId,
        fileHash,
        epoch: external.externalGeneration(),
        filesEpoch: external.externalFilesGeneration(),
        bindingEpoch: external.bindingRevision(videoId),
        revision: external.externalRevision(key),
        update: () => value
      });
    assert.deepEqual(await Promise.all([putOrdinary("ordinary"), putExternal("external")]), [
      true,
      true
    ]);
    const initial = await cache.combinedUsage();
    assert.ok(initial.ordinaryBytes > 0 && initial.externalBytes > 0);
    assert.ok(initial.ordinaryBytes + initial.externalBytes <= capacity);
    assert.equal((await cache.read(["ordinary"])).get("ordinary"), value);
    assert.equal(await putOrdinary("oversized", "z".repeat(capacity)), false);
    assert.deepEqual(await cache.combinedUsage(), initial);
    assert.equal(await putExternal("latest"), true);
    assert.equal((await cache.read(["ordinary"])).has("ordinary"), strategy === "lru");
    assert.equal((await external.readTranslations("external")) !== null, strategy === "fifo");
    const after = await cache.combinedUsage();
    assert.ok(after.ordinaryBytes + after.externalBytes <= capacity);

    const restarted = createEnv(idb, capacity);
    restarted.storageData.cacheStrategy = strategy;
    const afterRestart = restarted.context.YTT.TranslationCache;
    assert.deepEqual({ ...(await afterRestart.combinedUsage()) }, { ...after });
    const newExternal = restarted.context.YTT.ExternalSubtitleStore.createStore();
    assert.equal(await newExternal.readTranslations("latest"), value);

    idb.faults.deleteStore = strategy === "lru" ? "entries" : "external_entries";
    await assert.rejects(afterRestart.maintain(0), /Injected delete error/);
    assert.deepEqual({ ...(await afterRestart.combinedUsage()) }, { ...after });
    idb.faults.deleteStore = null;
    idb.faults.readStore = "external_metadata";
    await assert.rejects(afterRestart.combinedUsage(), /Injected read error/);
    assert.equal(await afterRestart.usage(), after.ordinaryBytes);
    idb.faults.readStore = null;
    assert.equal((await afterRestart.maintain(140)) <= 140, true);
    assert.equal((await newExternal.getBinding(videoId)).offsetMs, 100);
    assert.equal((await newExternal.getBinding(videoId)).rawText, "source");
  });
}

test("combined reporting preserves known numbers; clearing both IDB stores reports legacy failure and blocks reimport", async () => {
  const { context, storageData, idb } = createEnv();
  const { TranslationCache: cache, ExternalSubtitleStore, SubtitleCache, Constants } = context.YTT;
  const external = ExternalSubtitleStore.createStore();
  const adapter = SubtitleCache.createAdapter({ externalStore: external, isTranslation: Boolean });
  const videoId = "fixture0001";
  const fileHash = "owned-subtitle";
  await external.saveBinding({
    videoId,
    fileHash,
    fileName: "source.srt",
    rawText: "Original",
    offsetMs: 679
  });
  await external.writeTranslations({
    videoId,
    fileHash,
    key: "external",
    update: () => "Translated",
    epoch: external.externalGeneration(),
    filesEpoch: external.externalFilesGeneration(),
    bindingEpoch: external.bindingRevision(videoId),
    revision: external.externalRevision("external")
  });
  await cache.write([{ key: "ordinary", update: () => "Translated" }]);
  const initial = await adapter.cacheManagementUsage();
  assert.equal(initial.coherent, true);
  assert.equal(initial.legacyPending, false);
  assert.ok(initial.ordinaryBytes > 0 && initial.externalBytes > 0);
  assert.equal(initial.files.fileCount, 1);
  idb.faults.readStore = "external_metadata";
  const partialStats = await adapter.cacheManagementUsage();
  assert.equal(partialStats.coherent, false);
  assert.equal(partialStats.ordinaryBytes, initial.ordinaryBytes);
  assert.equal(partialStats.externalBytes, null);
  assert.equal(partialStats.files.fileCount, 1);
  idb.faults.readStore = null;

  const legacyKey = Constants.CACHE_PREFIX + "old";
  storageData[Constants.CACHE_INDEX_KEY] = [{ key: legacyKey }];
  storageData[legacyKey] = { fixture: true };
  storageData.apiKey = "synthetic";
  const local = context.chrome.storage.local;
  const originalRemove = local.remove;
  local.remove = async () => {
    throw new Error("Injected local failure");
  };
  const partialClear = await adapter.clearTranslationCache(true);
  assert.equal(partialClear.ok, false);
  assert.equal(partialClear.ordinary, true);
  assert.equal(partialClear.external, true);
  assert.equal(partialClear.legacy, false);
  assert.equal(await cache.usage(), 0);
  assert.equal(await cache.externalUsage(), 0);
  assert.equal((await external.getBinding(videoId)).offsetMs, 679);
  assert.equal(storageData.apiKey, "synthetic");
  assert.ok(await cache.pendingLegacyCleanup());
  assert.equal((await adapter.cacheManagementUsage()).legacyPending, true);

  local.remove = originalRemove;
  await adapter.cacheGetCaptions(videoId);
  assert.ok(
    storageData[legacyKey],
    "pending cleanup cannot silently re-migrate or delete old data"
  );
  assert.equal((await adapter.clearTranslationCache(true)).ok, true);
  assert.equal(await cache.pendingLegacyCleanup(), undefined);
  assert.equal(storageData[legacyKey], undefined);
  assert.equal((await external.getBinding(videoId)).rawText, "Original");
});

test("all-cache cleanup rolls back both IDB stores together and advances both write generations", async () => {
  const { context, storageData, idb } = createEnv();
  const { TranslationCache: cache, ExternalSubtitleStore, SubtitleCache, Constants } = context.YTT;
  const external = ExternalSubtitleStore.createStore();
  const adapter = SubtitleCache.createAdapter({ externalStore: external, isTranslation: Boolean });
  const videoId = "fixture0001";
  const fileHash = "source-hash";
  const ordinary = [{ key: "normal-old-model-target-ja", update: () => "普通译文" }];
  const otherLanguage = [{ key: "normal-new-model-target-ko", update: () => "다른 번역" }];
  await external.saveBinding({ videoId, fileHash, rawText: "Owned file", offsetMs: -120 });
  const makeExternal = () => ({
    videoId,
    fileHash,
    key: "external-old-model-target-ja",
    update: () => "外部字幕",
    epoch: external.externalGeneration(),
    filesEpoch: external.externalFilesGeneration(),
    bindingEpoch: external.bindingRevision(videoId),
    revision: 0
  });
  await cache.write(ordinary);
  await cache.write(otherLanguage);
  await external.writeTranslations(makeExternal());
  const first = await cache.combinedUsage();
  const epoch = cache.generation();
  const externalPending = makeExternal();

  storageData[Constants.CACHE_INDEX_KEY] = [{ key: Constants.CACHE_PREFIX + "old" }];
  storageData[Constants.CACHE_PREFIX + "old"] = "fixture";
  idb.faults.putStore = "external_metadata";
  const outcome = await adapter.clearTranslationCache(true);
  assert.equal(outcome.ok, false);
  assert.equal(outcome.ordinary, false);
  assert.equal(outcome.external, false);
  assert.equal(outcome.legacy, true);
  assert.deepEqual(await cache.combinedUsage(), first);
  assert.equal(storageData[Constants.CACHE_INDEX_KEY], undefined);
  idb.faults.putStore = null;

  assert.equal((await adapter.clearTranslationCache(true)).ok, true);
  assert.equal(await cache.write(ordinary, undefined, epoch), false);
  assert.equal(await external.writeTranslations(externalPending), false);
  assert.equal(await cache.usage(), 0);
  assert.equal(await cache.externalUsage(), 0);
  assert.equal((await external.getBinding(videoId)).offsetMs, -120);
  assert.equal(await cache.write(otherLanguage), true);
  assert.equal(await external.writeTranslations(makeExternal()), true);
});
