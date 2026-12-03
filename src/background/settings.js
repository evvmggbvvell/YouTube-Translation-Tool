(function () {
  "use strict";

  function normalizeSettings(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    return {
      ...YTT.Constants.normalizeCoreSubtitleSettings(source),
      modelId: Object.hasOwn(YTT.Constants.TRANSLATION_MODELS, source.modelId)
        ? source.modelId
        : YTT.Constants.CHROME_LOCAL_MODEL_ID,
      targetLanguage: YTT.Constants.TARGET_LANGUAGES.includes(source.targetLanguage)
        ? source.targetLanguage
        : YTT.Constants.TARGET_LANGUAGE
    };
  }

  async function getSettings() {
    const stored = await chrome.storage.local.get([
      ...Object.keys(YTT.Constants.DEFAULT_SETTINGS),
      "model"
    ]);
    if (Object.hasOwn(stored, "model")) {
      await chrome.storage.local.remove("model");
    }
    return normalizeSettings(stored);
  }

  async function getLiveChatSettings() {
    const constants = YTT.Constants;
    const defaults = constants.DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS;
    const stored = await chrome.storage.local.get({
      ...defaults,
      modelId: constants.CHROME_LOCAL_MODEL_ID,
      uiLanguage: "zh-CN"
    });
    const selection = constants.liveChatReceiveModel(stored.liveChatReceiveModelId);
    return {
      enabled: stored.liveChatTranslateEnabled === true,
      autoIntervalMs: constants.liveChatAutoInterval(stored.liveChatAutoTranslateIntervalMs),
      selection,
      engine: constants.liveChatEffectiveModel(selection, stored.modelId),
      targetLanguage: constants.TARGET_LANGUAGES.includes(stored.liveChatTargetLanguage)
        ? stored.liveChatTargetLanguage
        : defaults.liveChatTargetLanguage,
      uiLanguage: typeof stored.uiLanguage === "string" ? stored.uiLanguage : "zh-CN"
    };
  }

  YTT.BackgroundSettings = Object.freeze({ normalizeSettings, getSettings, getLiveChatSettings });
})();
