(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  function createStore(dbApi) {
    const db = dbApi || YTT.TranslationCache?.externalDb;
    const recent = new Map();
    const bindingRevisions = new Map();
    const fileRevisions = new Map();
    let selectionSession;

    function bindingRevision(videoId) {
      return bindingRevisions.get(videoId) ?? 0;
    }

    function reviseFile(fileHash) {
      fileRevisions.set(fileHash, (fileRevisions.get(fileHash) ?? 0) + 1);
    }

    function selectionFor(fileHash) {
      selectionSession ??= crypto.randomUUID();
      return [
        selectionSession,
        db.externalFilesGeneration(),
        fileRevisions.get(fileHash) ?? 0,
        fileHash
      ].join(":");
    }

    function result(req) {
      return db.result(req);
    }

    async function deleteVideoFileEntries(extEntries, videoId, fileHash) {
      const index = extEntries.index("videoFile");
      const range = IDBKeyRange.bound(
        [videoId, fileHash, 0],
        [videoId, fileHash, Number.MAX_SAFE_INTEGER]
      );
      const keys = await result(index.getAllKeys(range));
      let freedBytes = 0;
      for (const key of keys) {
        db.bumpExternalRevision(key);
        const existing = await result(extEntries.get(key));
        if (existing) {
          freedBytes += existing.bytes || 0;
          await result(extEntries.delete(key));
          recent.delete(key);
        }
      }
      return freedBytes;
    }

    async function countFileBindings(extBindings, fileHash) {
      const index = extBindings.index("fileHash");
      return result(index.count(IDBKeyRange.only(fileHash)));
    }

    async function trimExternal(extEntries, meta, targetBytes, strategy, keep = new Set()) {
      const all = await result(extEntries.getAll());
      all.sort((a, b) => {
        const order = (entry) =>
          strategy === "fifo"
            ? (entry.created ?? entry.lastUsed)
            : (recent.get(entry.key) ?? entry.lastUsed);
        return order(a) - order(b);
      });
      for (const entry of all) {
        if (meta.bytes <= targetBytes) {
          break;
        }
        if (!keep.has(entry.key)) {
          await result(extEntries.delete(entry.key));
          recent.delete(entry.key);
          meta.bytes = Math.max(0, meta.bytes - (entry.bytes || 0));
        }
      }
    }

    async function getBinding(videoId) {
      if (!videoId || typeof videoId !== "string") {
        return null;
      }
      return db.executeStores(["external_bindings", "external_files"], "readonly", async (tx) => {
        const bindings = tx.objectStore("external_bindings");
        const files = tx.objectStore("external_files");
        const binding = await result(bindings.get(videoId));
        if (!binding) {
          return null;
        }
        const file = await result(files.get(binding.fileHash));
        if (!file) {
          return null;
        }
        return {
          videoId: binding.videoId,
          fileHash: binding.fileHash,
          fileName: binding.fileName,
          format: binding.format,
          rawText: file.rawText,
          bytes: file.bytes,
          sourceLanguage: binding.sourceLanguage || "und",
          offsetMs: Number.isInteger(binding.offsetMs) ? binding.offsetMs : 0,
          activeSource: binding.activeSource === "youtube" ? "youtube" : "external",
          visible: binding.visible !== false,
          updatedAt: binding.updatedAt || 0
        };
      });
    }

    async function saveBinding(record) {
      if (
        !record ||
        typeof record.videoId !== "string" ||
        !record.videoId ||
        typeof record.fileHash !== "string" ||
        !record.fileHash ||
        typeof record.rawText !== "string"
      ) {
        return { ok: false, code: YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED };
      }
      try {
        return await db.executeStores(
          ["external_files", "external_bindings", "external_entries", "external_metadata"],
          "readwrite",
          async (tx) => {
            const files = tx.objectStore("external_files");
            const bindings = tx.objectStore("external_bindings");
            const entries = tx.objectStore("external_entries");
            const metadata = tx.objectStore("external_metadata");
            const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };

            const existingFile = await result(files.get(record.fileHash));
            if (!existingFile) {
              const fileBytes =
                Number.isFinite(record.bytes) && record.bytes > 0
                  ? record.bytes
                  : db.encoder.encode(record.rawText).byteLength;
              await result(
                files.put({
                  fileHash: record.fileHash,
                  format: record.format === "vtt" ? "vtt" : "srt",
                  rawText: record.rawText,
                  bytes: fileBytes,
                  createdAt: Date.now()
                })
              );
            }

            const oldBinding = await result(bindings.get(record.videoId));
            const nextBinding = {
              videoId: record.videoId,
              fileHash: record.fileHash,
              fileName: String(record.fileName || "subtitle.srt").slice(0, 180),
              format: record.format === "vtt" ? "vtt" : "srt",
              sourceLanguage: String(record.sourceLanguage || "und").slice(0, 40),
              offsetMs: Number.isInteger(record.offsetMs) ? record.offsetMs : 0,
              activeSource: record.activeSource === "youtube" ? "youtube" : "external",
              visible: record.visible !== false,
              updatedAt: Date.now()
            };
            await result(bindings.put(nextBinding));

            if (oldBinding?.fileHash !== record.fileHash) {
              bindingRevisions.set(record.videoId, bindingRevision(record.videoId) + 1);
            }
            if (
              oldBinding?.fileHash !== record.fileHash ||
              oldBinding.fileName !== nextBinding.fileName
            ) {
              reviseFile(record.fileHash);
            }

            if (oldBinding && oldBinding.fileHash && oldBinding.fileHash !== record.fileHash) {
              reviseFile(oldBinding.fileHash);
              const freed = await deleteVideoFileEntries(
                entries,
                record.videoId,
                oldBinding.fileHash
              );
              meta.bytes = Math.max(0, meta.bytes - freed);
              const remainingRefs = await countFileBindings(bindings, oldBinding.fileHash);
              if (remainingRefs === 0) {
                await result(files.delete(oldBinding.fileHash));
              }
            }
            await result(metadata.put(meta, "usage"));
            return {
              ok: true,
              binding: nextBinding
            };
          }
        );
      } catch (error) {
        if (error?.name === "QuotaExceededError") {
          return { ok: false, code: YTT.Messages.EXTERNAL_STORAGE_QUOTA_EXCEEDED };
        }
        return { ok: false, code: YTT.Messages.CACHE_WRITE_FAILED };
      }
    }

    async function updateBinding(videoId, patch) {
      if (!videoId || typeof videoId !== "string" || !patch || typeof patch !== "object") {
        return { ok: false };
      }
      try {
        return await db.executeStores(["external_bindings"], "readwrite", async (tx) => {
          const bindings = tx.objectStore("external_bindings");
          const current = await result(bindings.get(videoId));
          if (!current) {
            return { ok: false, code: YTT.Messages.TRACK_NOT_FOUND };
          }
          if (Number.isFinite(patch.expectedUpdatedAt) && current.updatedAt > patch.expectedUpdatedAt) {
            return { ok: false, stale: true, binding: current };
          }
          const next = {
            ...current,
            offsetMs: Number.isInteger(patch.offsetMs) ? patch.offsetMs : current.offsetMs,
            sourceLanguage:
              typeof patch.sourceLanguage === "string" && patch.sourceLanguage
                ? patch.sourceLanguage.slice(0, 40)
                : current.sourceLanguage,
            activeSource:
              patch.activeSource === "youtube" || patch.activeSource === "external"
                ? patch.activeSource
                : current.activeSource,
            visible: typeof patch.visible === "boolean" ? patch.visible : current.visible,
            updatedAt: Date.now()
          };
          await result(bindings.put(next));
          return { ok: true, binding: next };
        });
      } catch (error) {
        return { ok: false, code: YTT.Messages.CACHE_WRITE_FAILED };
      }
    }

    async function removeBinding(videoId) {
      if (!videoId || typeof videoId !== "string") {
        return { ok: false };
      }
      return db.executeStores(
        ["external_bindings", "external_files", "external_entries", "external_metadata"],
        "readwrite",
        async (tx) => {
          const bindings = tx.objectStore("external_bindings");
          const files = tx.objectStore("external_files");
          const entries = tx.objectStore("external_entries");
          const metadata = tx.objectStore("external_metadata");
          const current = await result(bindings.get(videoId));
          if (!current) {
            return { ok: true, removed: false };
          }
          await result(bindings.delete(videoId));
          reviseFile(current.fileHash);
          bindingRevisions.set(videoId, bindingRevision(videoId) + 1);
          const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
          const freed = await deleteVideoFileEntries(entries, videoId, current.fileHash);
          meta.bytes = Math.max(0, meta.bytes - freed);
          await result(metadata.put(meta, "usage"));
          const remainingRefs = await countFileBindings(bindings, current.fileHash);
          if (remainingRefs === 0) {
            await result(files.delete(current.fileHash));
          }
          return { ok: true, removed: true, fileHash: current.fileHash };
        }
      );
    }

    function listFiles() {
      return db.executeStores(["external_files", "external_bindings"], "readonly", async (tx) => {
        const hashes = await result(tx.objectStore("external_files").getAllKeys());
        const files = new Map(
          hashes.map((fileHash) => [
            fileHash,
            {
              fileHash,
              selection: selectionFor(fileHash),
              bindings: []
            }
          ])
        );
        for (const { videoId, fileHash, fileName } of await result(
          tx.objectStore("external_bindings").getAll()
        )) {
          files.get(fileHash)?.bindings.push({ videoId, fileName });
        }
        return { ok: true, files: [...files.values()] };
      });
    }

    function deleteFile(fileHash, selection) {
      return db.executeStores(
        ["external_files", "external_bindings", "external_entries", "external_metadata"],
        "readwrite",
        async (tx) => {
          const files = tx.objectStore("external_files");
          if (selection !== selectionFor(fileHash) || !(await result(files.getKey(fileHash)))) {
            return { ok: false, stale: true };
          }
          const bindings = tx.objectStore("external_bindings");
          const entries = tx.objectStore("external_entries");
          const metadata = tx.objectStore("external_metadata");
          const videoIds = await result(bindings.index("fileHash").getAllKeys(fileHash));
          const keys = await result(entries.index("fileHash").getAllKeys(fileHash));
          const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
          for (const videoId of videoIds) {
            await result(bindings.delete(videoId));
            bindingRevisions.set(videoId, bindingRevision(videoId) + 1);
          }
          for (const key of keys) {
            const entry = await result(entries.get(key));
            await result(entries.delete(key));
            meta.bytes = Math.max(0, meta.bytes - (entry?.bytes || 0));
            recent.delete(key);
          }
          await result(files.delete(fileHash));
          reviseFile(fileHash);
          await result(metadata.put(meta, "usage"));
          return { ok: true, videoIds };
        }
      );
    }

    async function readTranslations(key) {
      if (!key || typeof key !== "string") {
        return null;
      }
      return db
        .executeStores(["external_entries", "external_metadata"], "readwrite", async (tx) => {
          const entries = tx.objectStore("external_entries");
          const metadata = tx.objectStore("external_metadata");
          const entry = await result(entries.get(key));
          if (!entry) {
            return null;
          }
          const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
          recent.set(key, ++meta.clock);
          if (!entry.touchedAt || Date.now() - entry.touchedAt >= 60000) {
            entry.lastUsed = recent.get(key);
            entry.touchedAt = Date.now();
            await result(entries.put(entry));
          }
          await result(metadata.put(meta, "usage"));
          return entry.value || null;
        })
        .catch(() => null);
    }

    async function writeTranslations({
      key,
      videoId,
      fileHash,
      update,
      epoch,
      filesEpoch,
      bindingEpoch,
      revision,
      signal
    }) {
      if (!key || !videoId || !fileHash || typeof update !== "function") {
        return false;
      }
      const { enabled, subtitle, maxBytes, strategy } = await db.settings();
      if (!enabled || !subtitle || signal?.aborted) {
        return false;
      }
      const isCurrent = () =>
        epoch === db.externalGeneration() &&
        filesEpoch === db.externalFilesGeneration() &&
        bindingEpoch === bindingRevision(videoId) &&
        revision === db.externalRevision(key);
      if (!isCurrent()) {
        return false;
      }
      try {
        return await db.executeStores(
          ["external_entries", "external_metadata", "external_bindings"],
          "readwrite",
          async (tx) => {
            if (!isCurrent()) {
              return false;
            }
            const bindings = tx.objectStore("external_bindings");
            const binding = await result(bindings.get(videoId));
            // 绑定已被删除或替换为其他文件时，严禁复活过期译文。
            if (!binding || binding.fileHash !== fileHash) {
              return false;
            }
            const entries = tx.objectStore("external_entries");
            const metadata = tx.objectStore("external_metadata");
            const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
            const old = await result(entries.get(key));
            const value = update(old?.value);
            const bytes = db.encoder.encode(JSON.stringify([key, videoId, value])).byteLength + 64;
            if (bytes >= maxBytes * 0.9) {
              return false;
            }
            const lastUsed = ++meta.clock;
            recent.delete(key);
            await result(
              entries.put({
                key,
                videoId,
                fileHash,
                value,
                bytes,
                created: old?.created ?? old?.lastUsed ?? lastUsed,
                lastUsed,
                touchedAt: Date.now()
              })
            );
            meta.bytes = Math.max(0, meta.bytes + bytes - (old?.bytes || 0));
            if (meta.bytes > maxBytes) {
              await trimExternal(entries, meta, Math.floor(maxBytes * 0.9), strategy, new Set([key]));
            }
            await result(metadata.put(meta, "usage"));
            return true;
          },
          signal
        );
      } catch (error) {
        return false;
      }
    }

    async function removeTranslationKey(key) {
      if (!key) {
        return false;
      }
      db.bumpExternalRevision(key);
      return db.executeStores(["external_entries", "external_metadata"], "readwrite", async (tx) => {
        const entries = tx.objectStore("external_entries");
        const metadata = tx.objectStore("external_metadata");
        const existing = await result(entries.get(key));
        if (existing) {
          await result(entries.delete(key));
          const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
          meta.bytes = Math.max(0, meta.bytes - (existing.bytes || 0));
          await result(metadata.put(meta, "usage"));
        }
        recent.delete(key);
        return true;
      });
    }

    async function clearTranslations() {
      db.bumpExternalGeneration();
      db.clearExternalRevisions();
      return db.executeStores(["external_entries", "external_metadata"], "readwrite", async (tx) => {
        const entries = tx.objectStore("external_entries");
        const metadata = tx.objectStore("external_metadata");
        await result(entries.clear());
        recent.clear();
        const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
        meta.bytes = 0;
        await result(metadata.put(meta, "usage"));
        return true;
      });
    }

    async function clearAllFiles() {
      db.bumpExternalFilesGeneration();
      db.bumpExternalGeneration();
      db.clearExternalRevisions();
      bindingRevisions.clear();
      fileRevisions.clear();
      return db.executeStores(
        ["external_bindings", "external_files", "external_entries", "external_metadata"],
        "readwrite",
        async (tx) => {
          await result(tx.objectStore("external_bindings").clear());
          await result(tx.objectStore("external_files").clear());
          await result(tx.objectStore("external_entries").clear());
          recent.clear();
          const metadata = tx.objectStore("external_metadata");
          const meta = (await result(metadata.get("usage"))) || { bytes: 0, clock: 0 };
          meta.bytes = 0;
          await result(metadata.put(meta, "usage"));
          return true;
        }
      );
    }

    async function getStats() {
      return db
        .executeStores(
          ["external_bindings", "external_files", "external_entries", "external_metadata"],
          "readonly",
          async (tx) => {
            const bindings = await result(tx.objectStore("external_bindings").getAll());
            const files = await result(tx.objectStore("external_files").getAll());
            const entriesCount = await result(tx.objectStore("external_entries").count());
            const meta = (await result(tx.objectStore("external_metadata").get("usage"))) || {
              bytes: 0
            };
            const fileBytes = files.reduce((sum, file) => sum + (file?.bytes || 0), 0);
            return {
              bindingCount: bindings.length,
              fileCount: files.length,
              fileBytes,
              translationCount: entriesCount,
              translationBytes: meta.bytes || 0
            };
          }
        )
        .catch(() => ({
          bindingCount: 0,
          fileCount: 0,
          fileBytes: 0,
          translationCount: 0,
          translationBytes: 0
        }));
    }

    return Object.freeze({
      getBinding,
      saveBinding,
      updateBinding,
      removeBinding,
      listFiles,
      deleteFile,
      readTranslations,
      writeTranslations,
      removeTranslationKey,
      clearTranslations,
      clearAllFiles,
      getStats,
      externalGeneration: () => db.externalGeneration(),
      externalFilesGeneration: () => db.externalFilesGeneration(),
      bindingRevision,
      externalRevision: (key) => db.externalRevision(key)
    });
  }

  YTT.ExternalSubtitleStore = Object.freeze({ createStore });
})();
