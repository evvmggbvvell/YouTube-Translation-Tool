(function () {
  "use strict";

  const MAX_ITEMS = 20;
  const MAX_TEXT = 20000;
  const TASK_MS = 18000;
  const protectedPattern =
    /(⟦YST\d+⟧|:[a-z0-9_+-]{2,40}:|\p{Regional_Indicator}{2}|https?:\/\/\S+|www\.\S+|(?<![\p{L}\p{N}])[#@][\p{L}\p{N}_.-]+|\r?\n|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*)/gu;
  const failures = new Set([
    "API_UNAVAILABLE",
    "DETECTOR_UNAVAILABLE",
    "LANGUAGE_PAIR_UNAVAILABLE",
    "NEEDS_DOWNLOAD",
    "USER_GESTURE_REQUIRED",
    "DOWNLOAD_FAILED",
    "SESSION_DESTROYED",
    "SOURCE_UNDETERMINED",
    "INVALID_TRANSLATION",
    "INPUT_LIMIT",
    "INVALID_LANGUAGE_PAIR",
    "TRANSLATE_FAILED"
  ]);

  function splitText(text) {
    return text.split(protectedPattern);
  }

  function protectedSpans(text) {
    return JSON.stringify([...text.matchAll(protectedPattern)].map(([span]) => span));
  }

  function route(url) {
    const parsed = new URL(url);
    return parsed.pathname + parsed.search;
  }

  function validItems(items) {
    return (
      Array.isArray(items) &&
      items.length > 0 &&
      items.length <= MAX_ITEMS &&
      items.every(
        (item) =>
          item &&
          typeof item.id === "string" &&
          item.id.length > 0 &&
          item.id.length <= 160 &&
          typeof item.text === "string" &&
          item.text.trim() &&
          item.text.length <= MAX_TEXT
      ) &&
      new Set(items.map(({ id }) => id)).size === items.length &&
      items.reduce((total, { text }) => total + text.length, 0) <= MAX_TEXT
    );
  }

  function validResult(result, input) {
    if (!result || result.id !== input.id) {
      return false;
    }
    if (result.ok === false) {
      return (
        failures.has(result.code) &&
        (result.status == null || ["downloadable", "downloading"].includes(result.status))
      );
    }
    if (
      result.ok !== true ||
      typeof result.translation !== "string" ||
      !result.translation.trim() ||
      result.translation.length > MAX_TEXT * 3
    ) {
      return false;
    }
    if (result.outcome === "same-language" || result.outcome === "non-speech") {
      return result.translation === input.text;
    }
    return (
      result.outcome === "translated" &&
      protectedSpans(result.translation) === protectedSpans(input.text)
    );
  }

  YTT.LocalTranslationProtocol = Object.freeze({
    MAX_ITEMS,
    TASK_MS,
    splitText,
    route,
    validItems,
    validResult
  });
})();
