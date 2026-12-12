(function () {
  "use strict";

  function normalizeSettings(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    return {
      ...YTT.Constants.normalizeCoreSubtitleSettings(source),
      modelId: YTT.Constants.normalizeGlobalModelId(source.modelId),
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
      liveChatTranslateEnabled: defaults.liveChatTranslateEnabled,
      liveChatAutoTranslateIntervalMs: defaults.liveChatAutoTranslateIntervalMs,
      liveChatReceiveModelId: defaults.liveChatReceiveModelId,
      ...YTT.SettingsWrites.revisionDefaults,
      targetLanguage: constants.TARGET_LANGUAGE,
      modelId: constants.CHROME_LOCAL_MODEL_ID,
      uiLanguage: "zh-CN"
    });
    const selection = constants.liveChatReceiveModel(stored.liveChatReceiveModelId);
    return {
      enabled: stored.liveChatTranslateEnabled === true,
      autoIntervalMs: constants.liveChatAutoInterval(stored.liveChatAutoTranslateIntervalMs),
      selection,
      engine: constants.liveChatEffectiveModel(selection, stored.modelId),
      targetLanguage: normalizeSettings(stored).targetLanguage,
      uiLanguage: typeof stored.uiLanguage === "string" ? stored.uiLanguage : "zh-CN",
      ...revisionField(stored[YTT.SettingsWrites.revisionKey])
    };
  }

  function revisionField(resetRevision) {
    return resetRevision ? { resetRevision } : {};
  }

  function browserLanguageDefaults() {
    const { UI_LANGUAGES, TARGET_LANGUAGES } = YTT.Constants;
    let locale;
    try {
      const value = chrome.i18n.getUILanguage().trim().replaceAll("_", "-");
      locale = new Intl.Locale(value);
    } catch {
      return { uiLanguage: "en", targetLanguage: "en" };
    }
    const { baseName, language, region, script } = locale;
    let candidate = language;
    if (language === "zh") {
      const traditional =
        script === "Hant" || (script !== "Hans" && ["TW", "HK", "MO"].includes(region));
      candidate = traditional ? "zh-TW" : "zh-CN";
    }
    const interfaceCandidate = language === "pt" ? "pt-BR" : candidate;
    return {
      uiLanguage: Object.hasOwn(UI_LANGUAGES, baseName)
        ? baseName
        : Object.hasOwn(UI_LANGUAGES, interfaceCandidate)
          ? interfaceCandidate
          : "en",
      targetLanguage: TARGET_LANGUAGES.includes(baseName)
        ? baseName
        : TARGET_LANGUAGES.includes(candidate)
          ? candidate
          : "en"
    };
  }

  function initializeInstalledLanguages() {
    return YTT.SettingsWrites.run(async () => {
      const stored = await chrome.storage.local.get(["uiLanguage", "targetLanguage"]);
      const defaults = browserLanguageDefaults();
      const updates = {};
      if (!Object.hasOwn(YTT.Constants.UI_LANGUAGES, stored.uiLanguage)) {
        updates.uiLanguage = defaults.uiLanguage;
      }
      if (!YTT.Constants.TARGET_LANGUAGES.includes(stored.targetLanguage)) {
        updates.targetLanguage = defaults.targetLanguage;
      }
      if (Object.keys(updates).length) {
        await chrome.storage.local.set(updates);
      }
    });
  }

  function defaultPreferences() {
    const c = YTT.Constants;
    const appearance = YTT.SubtitleAppearance;
    return {
      ...normalizeSettings(c.DEFAULT_SETTINGS),
      targetLanguage: browserLanguageDefaults().targetLanguage,
      advancedMode: c.DEFAULT_SETTINGS_UI_PREFERENCES.advancedMode,
      developerMode: c.DEFAULT_SETTINGS_UI_PREFERENCES.developerMode,
      settingsPageWidth: c.DEFAULT_SETTINGS_UI_PREFERENCES.settingsPageWidth,
      settingsWideLayout: c.DEFAULT_SETTINGS_UI_PREFERENCES.settingsWideLayout,
      uiTheme: c.DEFAULT_SETTINGS_UI_PREFERENCES.uiTheme,
      settingsBoldText: c.DEFAULT_SETTINGS_UI_PREFERENCES.settingsBoldText,
      [appearance.key]: appearance.normalize(),
      titleTranslateEnabled: c.DEFAULT_TITLE_SETTINGS.titleTranslateEnabled,
      titleTranslateMain: c.DEFAULT_TITLE_SETTINGS.titleTranslateMain,
      titleTranslateSidebar: c.DEFAULT_TITLE_SETTINGS.titleTranslateSidebar,
      titleBatchSize: c.DEFAULT_TITLE_SETTINGS.titleBatchSize,
      translateVideoDescription: c.DEFAULT_DESCRIPTION_SETTINGS.translateVideoDescription,
      commentBatchSize: c.DEFAULT_COMMENT_SETTINGS.commentBatchSize,
      commentDisplayMode: c.DEFAULT_COMMENT_SETTINGS.commentDisplayMode,
      hideNativeCommentTranslation: c.DEFAULT_COMMENT_SETTINGS.hideNativeCommentTranslation,
      postDisplayMode: c.DEFAULT_POST_SETTINGS.postDisplayMode,
      postBatchSize: c.DEFAULT_POST_SETTINGS.postBatchSize,
      commentComposerEnabled: c.DEFAULT_COMMENT_COMPOSER_SETTINGS.commentComposerEnabled,
      chatComposerEnabled: c.DEFAULT_CHAT_COMPOSER_SETTINGS.chatComposerEnabled,
      commentComposerModelId: c.DEFAULT_COMMENT_COMPOSER_MODEL_ID,
      commentComposerTargetLanguage: c.DEFAULT_COMMENT_COMPOSER_LANGUAGE,
      chatComposerTargetLanguage: c.DEFAULT_COMMENT_COMPOSER_LANGUAGE,
      composerCustomPrompt: c.normalizeComposerCustomPrompt(c.DEFAULT_COMPOSER_CUSTOM_PROMPT),
      liveChatTranslateEnabled: c.DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS.liveChatTranslateEnabled,
      liveChatAutoTranslateIntervalMs: c.liveChatAutoInterval(),
      liveChatReceiveModelId: c.DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS.liveChatReceiveModelId,
      autoDimPageTranslationButton: c.DEFAULT_BUTTON_SETTINGS.autoDimPageTranslationButton,
      hideYouTubeHomeShorts: c.DEFAULT_YOUTUBE_INTERFACE_SETTINGS.hideYouTubeHomeShorts,
      hideYouTubeGuideShorts: c.DEFAULT_YOUTUBE_INTERFACE_SETTINGS.hideYouTubeGuideShorts
    };
  }

  function resetDefaults() {
    const writes = YTT.SettingsWrites;
    return writes.run(async () => {
      const before = await writes.readRevision().catch(() => null);
      if (before === null) {
        return { ok: false, outcome: "failed" };
      }
      try {
        await chrome.storage.local.set({
          ...defaultPreferences(),
          [writes.revisionKey]: before + 1
        });
      } catch {
        const actual = await writes.readRevision().catch(() => null);
        return { ok: false, outcome: actual === before ? "failed" : "uncertain" };
      }
      try {
        await chrome.storage.local.remove(writes.positionKey);
      } catch {
        const stored = await chrome.storage.local.get(writes.positionKey).catch(() => null);
        return {
          ok: false,
          outcome: stored && writes.positionKey in stored ? "partial" : "uncertain"
        };
      }
      return { ok: true };
    });
  }

  YTT.BackgroundSettings = Object.freeze({
    normalizeSettings,
    getSettings,
    getLiveChatSettings,
    revisionField,
    initializeInstalledLanguages,
    resetDefaults
  });
})();
