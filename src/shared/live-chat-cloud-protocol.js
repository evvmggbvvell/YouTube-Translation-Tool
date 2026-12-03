(function () {
  "use strict";

  const limits = Object.freeze({
    items: 20,
    itemUnits: 320,
    batchUnits: 2400,
    bodyBytes: 12288,
    translatedUnits: 640,
    outputTokens: 1024,
    requestMs: 8000,
    waitMs: 20000,
    queue: 24,
    promptVersion: "live-receive-v1"
  });
  const opaqueId = /^[a-zA-Z0-9_-]{1,64}$/;
  // Preserve visible emoji; remove links and identity markers from the outbound text.
  function bodyText(value) {
    return value
      .replace(
        /(?:https?:\/\/|www\.)\S+|\b(?:youtube\.com|youtu\.be)\/\S+|(?<![\p{L}\p{N}])@[\p{L}\p{N}_.-]+|\b\d{1,2}:\d{2}(?::\d{2})?\b/giu,
        " "
      )
      .trim();
  }
  function clearlyTarget(text, language) {
    if (language === "ko") {
      return (
        /\p{Script=Hangul}/u.test(text) &&
        !/[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)
      );
    }
    if (language === "ja") {
      return (
        /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) &&
        !/[\p{Script=Hangul}\p{Script=Latin}]/u.test(text)
      );
    }
    return false;
  }

  function validItems(items, hasOnlyFields) {
    return (
      Array.isArray(items) &&
      items.length > 0 &&
      items.length <= limits.items &&
      items.every(
        (item) =>
          hasOnlyFields(item, ["id", "text"]) &&
          typeof item.id === "string" &&
          opaqueId.test(item.id) &&
          typeof item.text === "string" &&
          item.text.length <= limits.itemUnits &&
          item.text === bodyText(item.text) &&
          /\p{L}/u.test(item.text) &&
          !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(item.text)
      ) &&
      new Set(items.map((item) => item.id)).size === items.length &&
      items.reduce((sum, item) => sum + item.text.length, 0) <= limits.batchUnits
    );
  }
  YTT.LiveChatCloudProtocol = Object.freeze({
    limits,
    opaqueId,
    bodyText,
    clearlyTarget,
    validItems
  });
})();
