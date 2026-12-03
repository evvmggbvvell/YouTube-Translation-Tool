(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  var MAX_FILE_BYTES = 2 * 1024 * 1024;
  var MAX_CUE_TEXT_LENGTH = 2000;
  var MAX_CUES = (YTT.Constants && YTT.Constants.CAPTION_CACHE_MAX_CUES) || 10000;

  function fail(code) {
    var error = new Error(code);
    error.code = code;
    throw error;
  }

  function sanitizeCueText(text) {
    var cleaned = String(text || "")
      .replace(/\{\\[^}]*\}/g, "")
      .replace(/<[^>]+>/g, "");
    if (YTT.Utils && typeof YTT.Utils.decodeEntities === "function") {
      cleaned = YTT.Utils.decodeEntities(cleaned);
    }
    if (YTT.Utils && typeof YTT.Utils.normalizeCaptionText === "function") {
      cleaned = YTT.Utils.normalizeCaptionText(cleaned);
    } else {
      cleaned = cleaned.replace(/\r\n?/g, "\n").trim();
    }
    return cleaned.slice(0, MAX_CUE_TEXT_LENGTH);
  }

  function decodeBuffer(buffer) {
    if (!(buffer instanceof ArrayBuffer)) {
      if (typeof buffer === "string") {
        return buffer;
      }
      fail(YTT.Messages.EXTERNAL_SUBTITLE_DECODE_FAILED);
    }
    if (buffer.byteLength === 0) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_EMPTY);
    }
    if (buffer.byteLength > MAX_FILE_BYTES) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_TOO_LARGE);
    }
    var bytes = new Uint8Array(buffer),
      encoding = "utf-8",
      offset = 0;
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      encoding = "utf-8";
      offset = 3;
    } else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      encoding = "utf-16le";
      offset = 2;
    } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      encoding = "utf-16be";
      offset = 2;
    }
    try {
      var decoder = new TextDecoder(encoding, { fatal: true });
      return decoder.decode(bytes.subarray(offset));
    } catch (error) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_DECODE_FAILED);
    }
  }

  function detectFormat(fileName, text) {
    var lower = String(fileName || "").trim().toLowerCase(),
      trimmed = String(text || "")
        .replace(/^\uFEFF/, "")
        .trim();
    if (!trimmed) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_EMPTY);
    }
    if (/\.vtt$/i.test(lower)) {
      if (!/^WEBVTT(?:\s|$)/i.test(trimmed)) {
        fail(YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED);
      }
      return "vtt";
    }
    if (/\.srt$/i.test(lower)) {
      if (/^WEBVTT(?:\s|$)/i.test(trimmed)) {
        fail(YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED);
      }
      return "srt";
    }
    if (/^WEBVTT(?:\s|$)/i.test(trimmed)) {
      return "vtt";
    }
    if (/\d{1,2}:\d{2}(?::\d{2})?[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[,.]\d{3}/.test(trimmed)) {
      return "srt";
    }
    fail(YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED);
  }

  function parseSrtTimestamp(token) {
    var text = String(token || "").trim(),
      match = text.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?[,.](\d{3})$/);
    if (!match) {
      return null;
    }
    var hours = match[3] !== undefined ? Number(match[1]) : 0,
      minutes = match[3] !== undefined ? Number(match[2]) : Number(match[1]),
      seconds = match[3] !== undefined ? Number(match[3]) : Number(match[2]),
      millis = Number(match[4]);
    if (minutes >= 60 || seconds >= 60) {
      return null;
    }
    return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
  }

  function parseSrt(text) {
    var normalized = String(text || "")
        .replace(/^\uFEFF/, "")
        .replace(/\r\n?/g, "\n"),
      blocks = normalized.split(/\n{2,}/),
      raw = [];
    for (var b = 0; b < blocks.length; b++) {
      var lines = blocks[b]
        .split("\n")
        .map(function (line) {
          return line.replace(/\s+$/, "");
        })
        .filter(function (line, idx, arr) {
          return idx > 0 || idx < arr.length - 1 ? true : Boolean(line.trim());
        });
      while (lines.length && !lines[0].trim()) {
        lines.shift();
      }
      while (lines.length && !lines[lines.length - 1].trim()) {
        lines.pop();
      }
      if (!lines.length) {
        continue;
      }
      var timingIndex = lines[0].indexOf("-->") >= 0 ? 0 : 1;
      if (timingIndex === 1 && !/^\d+$/.test(lines[0].trim())) {
        continue;
      }
      if (timingIndex >= lines.length || lines[timingIndex].indexOf("-->") < 0) {
        continue;
      }
      var parts = lines[timingIndex].split("-->");
      if (parts.length !== 2) {
        continue;
      }
      var startMs = parseSrtTimestamp(parts[0].trim()),
        endToken = parts[1].trim().split(/\s+/)[0],
        endMs = parseSrtTimestamp(endToken);
      if (startMs === null || endMs === null || endMs <= startMs) {
        continue;
      }
      var cueText = sanitizeCueText(lines.slice(timingIndex + 1).join("\n"));
      if (!cueText) {
        continue;
      }
      raw.push({
        startMs: startMs,
        endMs: endMs,
        durationMs: endMs - startMs,
        text: cueText,
        sourceIndex: raw.length
      });
      if (raw.length > MAX_CUES) {
        fail(YTT.Messages.EXTERNAL_SUBTITLE_TOO_LARGE);
      }
    }
    if (!raw.length) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED);
    }
    raw.sort(function (a, b) {
      return a.startMs - b.startMs || a.sourceIndex - b.sourceIndex;
    });
    return raw.map(function (cue, index) {
      return {
        id: "cue-" + String(index + 1).padStart(6, "0"),
        startMs: cue.startMs,
        durationMs: cue.durationMs,
        endMs: cue.endMs,
        text: cue.text,
        sourceIndex: cue.sourceIndex
      };
    });
  }

  function parseVtt(text) {
    if (!YTT.SubtitleParser || typeof YTT.SubtitleParser.parseWebVtt !== "function") {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED);
    }
    var parsed;
    try {
      parsed = YTT.SubtitleParser.parseWebVtt(text, {
        videoId: "external",
        languageCode: "und",
        name: "External"
      });
    } catch (error) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED);
    }
    var cues = (parsed && parsed.cues) || [];
    if (!cues.length) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_PARSE_FAILED);
    }
    if (cues.length > MAX_CUES) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_TOO_LARGE);
    }
    return cues.map(function (cue, index) {
      var clean = sanitizeCueText(cue.text);
      return {
        id: "cue-" + String(index + 1).padStart(6, "0"),
        startMs: cue.startMs,
        durationMs: cue.durationMs,
        endMs: cue.endMs,
        text: clean,
        sourceIndex: Number.isInteger(cue.sourceIndex) ? cue.sourceIndex : index
      };
    }).filter(function (cue) {
      return Boolean(cue.text);
    });
  }

  async function computeHash(rawText) {
    var normalized = String(rawText || "").replace(/\r\n?/g, "\n");
    if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
      var digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
      return (
        "sha256-" +
        Array.from(new Uint8Array(digest))
          .slice(0, 16)
          .map(function (b) {
            return b.toString(16).padStart(2, "0");
          })
          .join("")
      );
    }
    var h1 = 2166136261,
      h2 = 2166136261;
    for (var i = 0; i < normalized.length; i++) {
      var c = normalized.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 16777619);
      h2 ^= c + i;
      h2 = Math.imul(h2, 16777619);
    }
    return "fnv-" + (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
  }

  async function parseFile(input) {
    var fileName = String((input && input.fileName) || "subtitle.srt").slice(0, 180),
      buffer = input && input.buffer !== undefined ? input.buffer : input && input.rawText,
      rawText = decodeBuffer(buffer),
      byteLength =
        buffer instanceof ArrayBuffer
          ? buffer.byteLength
          : typeof TextEncoder !== "undefined"
            ? new TextEncoder().encode(rawText).byteLength
            : rawText.length * 2;
    if (byteLength > MAX_FILE_BYTES) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_TOO_LARGE);
    }
    var format = detectFormat(fileName, rawText),
      cues = format === "vtt" ? parseVtt(rawText) : parseSrt(rawText);
    if (!cues.length) {
      fail(YTT.Messages.EXTERNAL_SUBTITLE_EMPTY);
    }
    var fileHash = await computeHash(rawText);
    return {
      format: format,
      fileName: fileName,
      fileHash: fileHash,
      bytes: byteLength,
      rawText: rawText,
      cues: cues,
      cueCount: cues.length
    };
  }

  function parseStoredText(rawText, fileName, format) {
    var fmt = format === "vtt" || format === "srt" ? format : detectFormat(fileName, rawText),
      cues = fmt === "vtt" ? parseVtt(rawText) : parseSrt(rawText);
    return {
      format: fmt,
      cues: cues,
      cueCount: cues.length
    };
  }

  YTT.ExternalSubtitleParser = Object.freeze({
    MAX_FILE_BYTES: MAX_FILE_BYTES,
    MAX_CUES: MAX_CUES,
    MAX_CUE_TEXT_LENGTH: MAX_CUE_TEXT_LENGTH,
    parseFile: parseFile,
    parseStoredText: parseStoredText,
    decodeBuffer: decodeBuffer,
    computeHash: computeHash
  });
})();
