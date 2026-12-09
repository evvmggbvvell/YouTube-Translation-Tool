(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  const MiB = 1024 * 1024;
  const maxBytes = 64 * MiB;
  const totalBytes = 512 * MiB;
  const chunkBytes = 256 * 1024;
  const revisionKey = "subtitleFontsRevision";
  const downloadOrigins = [
    "https://github.com/*",
    "https://release-assets.githubusercontent.com/*"
  ];
  const official = Object.freeze([
    Object.freeze({
      id: "rounded",
      label: "fonts.rounded",
      version: "0.990",
      size: 29833864,
      sha: "f9f73ef18b8c84ff8261b37790c95216153e950b1869460c16d73b0b20de3a8c",
      format: "ttf",
      license: "OFL-1.1",
      source: "https://github.com/CyanoHao/Resource-Han-Rounded/releases/tag/v0.990",
      url: "https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases/download/font-assets-v1/ResourceHanRoundedSC-Regular.ttf",
      filename: "ResourceHanRoundedSC-Regular.ttf"
    }),
    Object.freeze({
      id: "wenkai",
      label: "fonts.wenkai",
      version: "1.530",
      size: 25928940,
      sha: "2d73eea94ad808999d90c0000c239a84a33b09d4bc6ab6c5b8bbf1eda8a7fc8b",
      format: "ttf",
      license: "OFL-1.1",
      source: "https://github.com/lxgw/LxgwWenKai/releases/tag/v1.530",
      url: "https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases/download/font-assets-v1/LXGWWenKai-Regular.ttf",
      filename: "LXGWWenKai-Regular.ttf"
    })
  ]);

  function isManaged(id) {
    return typeof id === "string" && /^(?:rounded|wenkai|custom-[a-f0-9]{64})$/.test(id);
  }

  function family(id) {
    return isManaged(id) ? "ytt-subtitle-" + id : null;
  }

  function abortError(code) {
    return Object.assign(new Error(code), { code });
  }

  function validateHeader(bytes) {
    if (bytes.byteLength < 12 || bytes.byteLength > maxBytes) {
      throw abortError("size");
    }
    const view = new DataView(bytes);
    const kind = view.getUint32(0);
    if (kind === 0x774f4646 || kind === 0x774f4632) {
      const woff2 = kind === 0x774f4632;
      if (
        bytes.byteLength < (woff2 ? 48 : 44) ||
        view.getUint32(8) !== bytes.byteLength ||
        view.getUint16(12) === 0 ||
        view.getUint32(16) > maxBytes ||
        view.getUint32(4) === 0x74746366
      ) {
        throw abortError("format");
      }
      return woff2 ? "woff2" : "woff";
    }
    if (kind === 0x00010000 || kind === 0x4f54544f || kind === 0x74727565) {
      const count = view.getUint16(4);
      if (count === 0 || 12 + count * 16 > bytes.byteLength) {
        throw abortError("format");
      }
      for (let index = 0; index < count; index++) {
        const offset = 12 + index * 16;
        if (view.getUint32(offset + 8) + view.getUint32(offset + 12) > bytes.byteLength) {
          throw abortError("format");
        }
      }
      return kind === 0x4f54544f ? "otf" : "ttf";
    }
    throw abortError("format");
  }

  function announce() {
    return chrome.storage.local.set({ [revisionKey]: crypto.randomUUID() });
  }

  function createLoader(read, onChange, { retryFailed = true } = {}) {
    let selected = null;
    let loaded = null;
    let generation = 0;
    let pending = false;

    function select(id) {
      const next = isManaged(id) ? id : null;
      if (next === selected && (!retryFailed || loaded || pending || !next)) {
        return;
      }
      selected = next;
      const current = ++generation;
      if (loaded) {
        document.fonts.delete(loaded);
        loaded = null;
      }
      pending = Boolean(next);
      if (next) {
        (async function () {
          try {
            const bytes = await read(next, () => current === generation);
            if (!bytes || current !== generation) {
              return;
            }
            const face = await new FontFace(family(next), bytes).load();
            if (current === generation) {
              document.fonts.add(face);
              loaded = face;
              onChange();
            }
          } catch {
            // The existing Noto stack remains visible when the managed font cannot load.
          } finally {
            if (current === generation) {
              pending = false;
            }
          }
        })();
      }
    }

    return {
      select,
      appearance(value) {
        if (isManaged(value.font) && (value.font !== selected || !loaded)) {
          return { ...value, font: "noto" };
        }
        return value;
      }
    };
  }

  async function readChunks(id, isCurrent) {
    let bytes;
    let offset = 0;
    while (isCurrent()) {
      const response = await chrome.runtime.sendMessage({
        type: YTT.Messages.READ_SUBTITLE_FONT_CHUNK,
        id,
        offset
      });
      if (!isCurrent() || !response?.ok) {
        return null;
      }
      const size = response.size;
      if (
        !Number.isInteger(size) ||
        size <= 0 ||
        size > maxBytes ||
        (bytes && size !== bytes.length)
      ) {
        return null;
      }
      bytes ??= new Uint8Array(size);
      const length = Math.min(chunkBytes, size - offset);
      if (typeof response.data !== "string" || response.data.length !== 4 * Math.ceil(length / 3)) {
        return null;
      }
      const chunk = Uint8Array.fromBase64(response.data);
      if (chunk.length !== length || length <= 0) {
        return null;
      }
      bytes.set(chunk, offset);
      offset += length;
      if (offset === size) {
        return bytes.buffer;
      }
    }
    return null;
  }

  YTT.SubtitleFonts = Object.freeze({
    official,
    downloadOrigins: Object.freeze(downloadOrigins),
    revisionKey,
    maxBytes,
    totalBytes,
    chunkBytes,
    isManaged,
    family,
    abortError,
    validateHeader,
    announce,
    createLoader,
    readChunks
  });
})();
