(function () {
  "use strict";

  const fonts = YTT.SubtitleFonts;
  let database;

  function open() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open("ytt-subtitle-fonts", 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          const entries = db.createObjectStore("entries", { keyPath: "id" });
          entries.createIndex("sha", "sha", { unique: true });
          db.createObjectStore("files");
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            database = null;
          };
          resolve(db);
        };
        request.onerror = () => reject(request.error);
      }).catch((error) => {
        database = null;
        throw error;
      });
    }
    return database;
  }

  function result(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function transaction(stores, mode, work, signal) {
    const db = await open();
    signal?.throwIfAborted();
    const tx = db.transaction(stores, mode);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || fonts.abortError("cancelled"));
    });
    done.catch(() => {});
    const abort = () => tx.abort();
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const value = await work(tx);
      await done;
      return value;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // A failed transaction may have already stopped.
      }
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  }

  function list() {
    return transaction("entries", "readonly", (tx) => result(tx.objectStore("entries").getAll()));
  }

  function has(id) {
    return transaction("entries", "readonly", async (tx) => {
      return Boolean(await result(tx.objectStore("entries").getKey(id)));
    });
  }

  function blob(id) {
    return transaction("files", "readonly", (tx) => result(tx.objectStore("files").get(id)));
  }

  function nameKey(name) {
    return name.normalize("NFKC").toLowerCase();
  }

  function validateName(name, id, entries, reserved) {
    const clean = name.trim();
    if (!clean || Array.from(clean).length > 80 || /[\p{Cc}\p{Cf}]/u.test(clean)) {
      throw fonts.abortError("name");
    }
    const key = nameKey(clean);
    if (
      reserved.some((label) => nameKey(label) === key) ||
      entries.some((entry) => entry.id !== id && entry.name && nameKey(entry.name) === key)
    ) {
      throw fonts.abortError("nameTaken");
    }
    return clean;
  }

  function install(entry, data, reserved, signal) {
    return transaction(
      ["entries", "files"],
      "readwrite",
      async (tx) => {
        const store = tx.objectStore("entries");
        const entries = await result(store.getAll());
        const duplicate = entries.find((item) => item.sha === entry.sha || item.id === entry.id);
        if (duplicate) {
          return { duplicate: true, entry: duplicate };
        }
        if (entries.reduce((sum, item) => sum + item.size, data.size) > fonts.totalBytes) {
          throw fonts.abortError("capacity");
        }
        if (entry.name != null) {
          const base =
            Array.from(entry.name.replace(/[\p{Cc}\p{Cf}]/gu, "").trim())
              .slice(0, 72)
              .join("") || "Font";
          let label = base;
          let suffix = 1;
          for (;;) {
            try {
              entry.name = validateName(label, entry.id, entries, reserved);
              break;
            } catch (error) {
              if (error.code !== "nameTaken") {
                throw error;
              }
              label = base + " (" + ++suffix + ")";
            }
          }
        }
        entry.order = entries.reduce((max, item) => Math.max(max, item.order), 0) + 1;
        store.add(entry);
        tx.objectStore("files").add(data, entry.id);
        return { entry };
      },
      signal
    );
  }

  function rename(id, name, reserved) {
    return transaction("entries", "readwrite", async (tx) => {
      const store = tx.objectStore("entries");
      const entries = await result(store.getAll());
      const entry = entries.find((item) => item.id === id && item.name != null);
      if (!entry) {
        throw fonts.abortError("missing");
      }
      entry.name = validateName(name, id, entries, reserved);
      store.put(entry);
    });
  }

  function remove(id) {
    return transaction(["entries", "files"], "readwrite", (tx) => {
      tx.objectStore("entries").delete(id);
      tx.objectStore("files").delete(id);
    });
  }

  YTT.SubtitleFontStore = Object.freeze({ list, has, blob, install, rename, remove });
})();
