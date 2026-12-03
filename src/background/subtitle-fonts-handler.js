(function () {
  "use strict";

  const fonts = YTT.SubtitleFonts;
  const store = YTT.SubtitleFontStore;
  const prefs = YTT.SubtitleAppearance;

  async function readChunk({ id, offset }) {
    if (
      !fonts.isManaged(id) ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset % fonts.chunkBytes !== 0
    ) {
      return { ok: false };
    }
    const selected = async () => {
      const stored = await chrome.storage.local.get(prefs.key);
      return stored[prefs.key]?.enabled === true && stored[prefs.key].font === id;
    };
    if (!(await selected())) {
      return { ok: false };
    }
    const file = await store.blob(id);
    if (!file || file.size > fonts.maxBytes || offset >= file.size) {
      return { ok: false };
    }
    const bytes = await file.slice(offset, offset + fonts.chunkBytes).arrayBuffer();
    return (await selected())
      ? { ok: true, size: file.size, data: new Uint8Array(bytes).toBase64() }
      : { ok: false };
  }

  async function choices() {
    const entries = await store.list();
    return { ok: true, entries: entries.map(({ id, name, order }) => ({ id, name, order })) };
  }

  async function remove(id) {
    const stored = await chrome.storage.local.get(prefs.key);
    const current = prefs.normalize(stored[prefs.key]);
    const selected = current.font === id;
    if (selected) {
      await chrome.storage.local.set({ [prefs.key]: { ...current, font: prefs.defaults.font } });
    }
    try {
      await store.remove(id);
    } catch (error) {
      if (selected) {
        await chrome.storage.local.set({ [prefs.key]: current });
      }
      throw error;
    }
    await fonts.announce().catch(() => {});
    return { ok: true };
  }

  YTT.SubtitleFontsHandler = Object.freeze({ readChunk, choices, remove });
})();
