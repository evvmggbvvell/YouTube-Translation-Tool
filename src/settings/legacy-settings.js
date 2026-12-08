(function () {
  "use strict";
  var locale = YTT.UILanguage;
  var constants = YTT.Constants;
  const writes = YTT.SettingsWrites;
  let resetRevision = 0;
  let storageChanges = 0;

  var defaults = {
    modelId: constants.CHROME_LOCAL_MODEL_ID,
    targetLanguage: constants.TARGET_LANGUAGE,
    commentComposerModelId: constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID,
    ...constants.DEFAULT_BUTTON_SETTINGS,
    ...constants.DEFAULT_YOUTUBE_INTERFACE_SETTINGS,
    ...constants.DEFAULT_COMMENT_SETTINGS,
    ...constants.DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS,
    ...constants.DEFAULT_COMMENT_COMPOSER_SETTINGS,
    ...constants.DEFAULT_CHAT_COMPOSER_SETTINGS,
    ...constants.DEFAULT_POST_SETTINGS,
    ...constants.DEFAULT_TITLE_SETTINGS,
    ...constants.DEFAULT_DESCRIPTION_SETTINGS,
    ...constants.DEFAULT_CACHE_SETTINGS,
    uiTheme: constants.DEFAULT_SETTINGS_UI_PREFERENCES.uiTheme,
    ...writes.revisionDefaults
  };
  var uiLanguage = document.getElementById("uiLanguage");
  var model = document.getElementById("modelId");
  var commentComposerModel = document.getElementById("commentComposerModelId");
  var target = document.getElementById("targetLanguage");
  var apiKey = document.getElementById("apiKey");
  var saveKey = document.getElementById("saveApiKey");
  var deleteKey = document.getElementById("deleteApiKey");
  var keyStatus = document.getElementById("keyStatus");
  var keyError = document.getElementById("keyError");
  var geminiKeyInput = document.getElementById("geminiKeyInput");
  var saveGeminiKey = document.getElementById("saveGeminiKey");
  var deleteGeminiKey = document.getElementById("deleteGeminiKey");
  var geminiKeyStatus = document.getElementById("geminiKeyStatus");
  var geminiKeyError = document.getElementById("geminiKeyError");
  var geminiTestModel = document.getElementById("geminiTestModel");
  var testGeminiConnection = document.getElementById("testGeminiConnection");
  var testGeminiGeneration = document.getElementById("testGeminiGeneration");
  var geminiTestResult = document.getElementById("geminiTestResult");
  var geminiTestHint = document.getElementById("geminiTestHint");
  var geminiPrivacyHint = document.getElementById("geminiPrivacyHint");
  var getGeminiApiKeyLink = document.getElementById("getGeminiApiKeyLink");
  var modelStatus = document.getElementById("modelStatus");
  var commentBatch = document.getElementById("commentBatchSize");
  var commentDisplay = document.getElementById("commentDisplayMode");
  var hideNative = document.getElementById("hideNativeCommentTranslation");
  const liveChatAutoInterval = document.getElementById("liveChatAutoTranslateIntervalMs");
  const liveChatReceiveModel = document.getElementById("liveChatReceiveModelId");
  const liveChatReceiveDescription = document.getElementById("liveChatTranslateDescription");
  var autoDim = document.getElementById("autoDimPageTranslationButton");
  var postBatch = document.getElementById("postBatchSize");
  var postDisplay = document.getElementById("postDisplayMode");
  var titleBatch = document.getElementById("titleBatchSize");
  var settingSwitches = [
    ...Object.keys(constants.DEFAULT_YOUTUBE_INTERFACE_SETTINGS),
    "liveChatTranslateEnabled",
    "titleTranslateMain",
    "titleTranslateSidebar",
    "translateVideoDescription"
  ].map((id) => document.getElementById(id));
  var cacheControls = Object.keys(constants.DEFAULT_CACHE_SETTINGS)
    .filter((id) => id !== "cacheStrategy")
    .map((id) => document.getElementById(id));
  var cacheCapacity = document.getElementById("cacheCapacityMB");
  var cacheStrategies = [...document.querySelectorAll('input[name="cacheStrategy"]')];
  var cacheProgress = document.getElementById("cacheProgress");
  var cacheProgressFill = document.getElementById("cacheProgressFill");
  var cachePercent = document.getElementById("cachePercent");
  var cacheRemaining = document.getElementById("cacheRemaining");
  var cacheTypes = document.getElementById("cacheTypes");
  var cacheUsage = document.getElementById("cacheUsage");
  var clearCache = document.getElementById("clearTranslationCache");
  var usageBytes = null;
  var usageRevision = 0;
  var clearingCache = false;
  var feedback = document.getElementById("settingsFeedback");
  var panel = document.querySelector(".panel");
  var subtitlePanelHandle = null;
  var switchToNewSettings = document.getElementById("switchToNewSettings");
  var legacyTitleMasterNotice = document.getElementById("legacyTitleMasterNotice");
  var legacyComposerDisabledNotice = document.getElementById("legacyComposerDisabledNotice");
  var legacyRestoreComposers = document.getElementById("legacyRestoreComposers");
  var legacyState = {
    titleTranslateEnabled: true,
    commentComposerEnabled: true,
    chatComposerEnabled: true
  };
  var configured = null;
  var keyBusy = false;
  var keyMessage = "";
  var keyRevision = 0;
  var geminiConfigured = null;
  var geminiKeyBusy = false;
  var geminiKeyMessage = "";
  var geminiKeyRevision = 0;
  var geminiTestBusy = false;
  var geminiTestStatus = null;
  var settingsError = "";
  const displayControls = [commentDisplay, postDisplay];
  const pendingDisplays = new Set();

  Object.entries(locale.languages).forEach(function ([code, label]) {
    uiLanguage.add(new Option(label, code));
  });

  const providerGroups = [
    {
      provider: constants.PROVIDERS.DEEPSEEK,
      labelKey: "DeepSeek",
      localizeLabel: false
    },
    {
      provider: constants.PROVIDERS.GEMINI,
      labelKey: "Google Gemini",
      localizeLabel: false
    },
    {
      provider: constants.PROVIDERS.CHROME_LOCAL,
      labelKey: "liveChat.receive.onDevice",
      localizeLabel: true
    }
  ];

  for (const groupSpec of providerGroups) {
    const group = document.createElement("optgroup");
    group.dataset.provider = groupSpec.provider;
    group.dataset.labelKey = groupSpec.labelKey;
    group.dataset.localizeLabel = groupSpec.localizeLabel ? "1" : "0";
    group.label = groupSpec.localizeLabel ? locale.text(groupSpec.labelKey) : groupSpec.labelKey;
    for (const entry of constants.modelsForProvider(groupSpec.provider)) {
      const option = new Option(entry.displayName, entry.id);
      option.dataset.modelId = entry.id;
      option.disabled = !constants.isGlobalEngineSelectable(entry.id);
      group.appendChild(option);
    }
    model.appendChild(group);
  }

  for (const entry of constants.modelsForProvider(constants.PROVIDERS.GEMINI)) {
    geminiTestModel.add(new Option(entry.displayName, entry.id));
  }
  geminiTestModel.value = constants.DEFAULT_GEMINI_MODEL_ID;
  commentComposerModel.add(new Option("DeepSeek", constants.DEEPSEEK_MODEL_ID));
  for (const entry of constants.modelsForProvider(constants.PROVIDERS.GEMINI)) {
    commentComposerModel.add(new Option(entry.displayName, entry.id));
  }
  commentComposerModel.add(
    new Option(
      locale.text("settings.label.useGlobalSetting") || "跟随全局设置",
      constants.FOLLOW_GLOBAL_MODEL_ID
    )
  );
  commentComposerModel.add(
    new Option(
      locale.text("subtitle.chromeOnDevice") || "Chrome 本地翻译",
      constants.CHROME_LOCAL_MODEL_ID
    )
  );
  for (const interval of constants.LIVE_CHAT_AUTO_INTERVALS) {
    liveChatAutoInterval.add(new Option("", String(interval)));
  }
  liveChatAutoInterval.addEventListener("change", () => {
    saveSetting(
      liveChatAutoInterval.id,
      constants.liveChatAutoInterval(Number(liveChatAutoInterval.value))
    );
  });

  liveChatReceiveModel.add(
    new Option(
      locale.text("subtitle.chromeOnDevice") || "Chrome 本地翻译",
      constants.CHROME_LOCAL_MODEL_ID
    )
  );
  liveChatReceiveModel.add(new Option("DeepSeek", constants.DEEPSEEK_MODEL_ID));
  for (const entry of constants.modelsForProvider(constants.PROVIDERS.GEMINI)) {
    liveChatReceiveModel.add(new Option(entry.displayName, entry.id));
  }
  liveChatReceiveModel.add(
    new Option(
      locale.text("settings.label.useGlobalSetting") || "跟随全局设置",
      constants.FOLLOW_GLOBAL_MODEL_ID
    )
  );
  function renderLiveChatEngine() {
    const effective = constants.liveChatEffectiveModel(liveChatReceiveModel.value, model.value);
    const message =
      effective === constants.DEEPSEEK_MODEL_ID
        ? "settings.label.liveTranslationCanGenerateMany"
        : constants.modelProvider(effective) === constants.PROVIDERS.GEMINI
          ? "settings.provider.geminiSendsRequiredTextGoogle"
          : effective === constants.CHROME_LOCAL_MODEL_ID
            ? "settings.label.translatesDeviceWithoutUsingCloud"
            : "settings.liveChat.theGlobalEngineUnavailableLive";
    liveChatReceiveDescription.textContent = locale.text(message);
  }

  liveChatReceiveModel.addEventListener("change", () => {
    renderLiveChatEngine();
    void saveSetting(
      liveChatReceiveModel.id,
      constants.liveChatReceiveModel(liveChatReceiveModel.value)
    );
  });
  constants.TARGET_LANGUAGES.forEach(function (code) {
    target.add(new Option(YTT.Utils.languageLabel(code), code));
  });

  constants.COMMENT_BATCH_SIZES.forEach(function (size) {
    commentBatch.add(new Option(String(size), String(size)));
  });

  constants.POST_BATCH_SIZES.forEach((size) =>
    postBatch.add(new Option(String(size), String(size)))
  );
  postBatch.addEventListener("change", () => saveSetting(postBatch.id, Number(postBatch.value)));

  constants.TITLE_BATCH_SIZES.forEach(function (size) {
    titleBatch.add(new Option(String(size), String(size)));
  });
  settingSwitches.forEach(function (control) {
    control.addEventListener("change", function () {
      if (
        (control.id === "titleTranslateMain" || control.id === "titleTranslateSidebar") &&
        control.checked
      ) {
        legacyState.titleTranslateEnabled = true;
        legacyTitleMasterNotice.hidden = true;
        void savePreferences({ [control.id]: true, titleTranslateEnabled: true });
        return;
      }
      saveSetting(control.id, control.checked);
    });
  });

  if (legacyRestoreComposers) {
    legacyRestoreComposers.addEventListener("click", function () {
      legacyState.commentComposerEnabled = true;
      legacyState.chatComposerEnabled = true;
      legacyComposerDisabledNotice.hidden = true;
      void savePreferences({ commentComposerEnabled: true, chatComposerEnabled: true });
    });
  }
  titleBatch.addEventListener("change", function () {
    saveSetting(titleBatch.id, Number(titleBatch.value));
  });

  constants.CACHE_CAPACITIES_MB.forEach((size) => {
    cacheCapacity.add(new Option(size + " MB", String(size)));
  });
  cacheControls.forEach((control) => {
    control.addEventListener("change", async () => {
      renderUsage();
      await saveSetting(
        control.id,
        control === cacheCapacity ? Number(control.value) : control.checked
      );
      refreshUsage();
    });
  });

  cacheStrategies.forEach((control) => {
    control.addEventListener("change", () => saveSetting("cacheStrategy", control.value));
  });

  function renderUsage() {
    const max = Number(cacheCapacity.value) || defaults.cacheCapacityMB;
    const used = usageBytes / (1024 * 1024);
    const available = usageBytes !== null;
    const percentage = Math.min(100, (used / max) * 100);
    cacheProgressFill.style.width = `${percentage}%`;
    cacheProgress.setAttribute("aria-hidden", String(!available));
    cacheProgress.setAttribute("aria-valuenow", percentage.toFixed(1));
    cachePercent.textContent = available ? locale.text("settings.label.used", percentage.toFixed(1)) : "";
    cacheRemaining.textContent = available
      ? locale.text("settings.cache.mbRemaining", Math.max(0, max - used).toFixed(2))
      : "";
    const types = [
      ["cacheTitles", "channel.titles"],
      ["cacheComments", "composer.comments"],
      ["cacheSubtitles", "externalSubtitles.library.subtitles"],
      [null, "settings.content.communityPosts"]
    ]
      .filter(([id]) => !id || document.getElementById(id).checked)
      .map(([, label]) => locale.text(label));
    cacheTypes.textContent =
      document.getElementById("cacheEnabled").checked && types.length
        ? types.join(locale.text("common.separator.list"))
        : locale.text("common.value.none");
    const message = available ? `${used.toFixed(2)} / ${max} MB` : locale.text("settings.cache.cacheUsageUnavailable");
    if (cacheUsage.textContent !== message) {
      cacheUsage.textContent = message;
    }
  }

  async function refreshUsage() {
    if (clearingCache || document.hidden) {
      return;
    }
    const revision = ++usageRevision;
    const result = await chrome.runtime
      .sendMessage({
        type: YTT.Messages.TRANSLATION_CACHE_STATUS
      })
      .catch(() => null);
    if (revision === usageRevision && !clearingCache) {
      usageBytes = result?.ok ? result.bytes : null;
      renderUsage();
    }
  }

  clearCache.addEventListener("click", async () => {
    if (!window.confirm(locale.text("settings.cache.clearAllTranslationCache"))) {
      return;
    }
    clearingCache = true;
    clearCache.disabled = true;
    try {
      const result = await chrome.runtime.sendMessage({
        type: YTT.Messages.TRANSLATION_CACHE_CLEAR
      });
      if (!result?.ok) {
        throw new Error("Cache clear failed");
      }
      usageBytes = result.bytes;
      renderUsage();
      showError("");
    } catch (error) {
      showError("settings.cache.couldNotClearTheCache");
    } finally {
      clearingCache = false;
      clearCache.disabled = false;
      refreshUsage();
    }
  });

  function renderModel() {
    var supported = constants.isGlobalEngineSelectable(model.value);
    modelStatus.hidden = supported;
    modelStatus.textContent = locale.text("settings.provider.thisEngineNotAvailableYet");
  }

  function renderGeminiKey() {
    geminiKeyInput.disabled = geminiKeyBusy;
    saveGeminiKey.disabled = geminiKeyBusy || !geminiKeyInput.value.trim();
    deleteGeminiKey.disabled = geminiKeyBusy || geminiConfigured !== true;
    geminiTestModel.disabled = geminiKeyBusy || geminiTestBusy;
    testGeminiConnection.disabled = geminiKeyBusy || geminiTestBusy || geminiConfigured !== true;
    testGeminiGeneration.disabled = geminiKeyBusy || geminiTestBusy || geminiConfigured !== true;
    geminiKeyStatus.textContent =
      geminiConfigured === null
        ? ""
        : locale.text(geminiConfigured ? "settings.label.configured" : "subtitle.notConfigured");
    geminiKeyError.textContent = locale.text(geminiKeyMessage);
    geminiKeyError.hidden = !geminiKeyMessage;
    if (!geminiTestStatus) {
      geminiTestResult.hidden = true;
      geminiTestResult.textContent = "";
      geminiTestResult.classList.remove("is-error");
    } else {
      geminiTestResult.hidden = false;
      geminiTestResult.textContent = locale.text(geminiTestStatus.message);
      geminiTestResult.classList.toggle("is-error", !geminiTestStatus.ok);
    }
  }

  function geminiTestErrorMessage(code) {
    const codes = YTT.Messages;
    switch (code) {
      case codes.EMPTY_API_KEY:
        return "settings.provider.configureGeminiApiKeyFirst";
      case codes.INVALID_API_KEY:
        return "settings.provider.invalidGeminiApiKeyInsufficient";
      case codes.MODEL_UNAVAILABLE:
        return "settings.engine.modelDoesNotExistUnavailable";
      case codes.RATE_LIMITED:
      case codes.GEMINI_QUOTA_EXCEEDED:
        return "settings.label.rateLimitedOrQuotaExceeded";
      case codes.SERVICE_UNAVAILABLE:
        return "subtitle.cloudServiceUnavailable";
      case codes.REQUEST_TIMEOUT:
        return "subtitle.requestTimedOut";
      case codes.NETWORK_ERROR:
        return "settings.label.networkRequestFailed";
      default:
        return "settings.provider.connectionTestFailed";
    }
  }

  async function refreshGeminiKey() {
    if (geminiKeyBusy) {
      return;
    }
    const revision = ++geminiKeyRevision;
    const result = await chrome.runtime
      .sendMessage({
        type: YTT.Messages.PROVIDER_API_KEY_STATUS,
        provider: constants.PROVIDERS.GEMINI
      })
      .catch(() => null);
    if (revision === geminiKeyRevision) {
      if (result?.ok) {
        geminiConfigured = result.configured;
        if (geminiKeyMessage === "settings.provider.couldNotReadApiKey") {
          geminiKeyMessage = "";
        }
      } else {
        geminiKeyMessage = "settings.provider.couldNotReadApiKey";
      }
      renderGeminiKey();
    }
  }

  async function changeGeminiKey(remove = false) {
    if (geminiKeyBusy || (remove ? deleteGeminiKey.disabled : saveGeminiKey.disabled)) {
      return;
    }
    ++geminiKeyRevision;
    geminiKeyBusy = true;
    geminiKeyMessage = "";
    geminiTestStatus = null;
    const request = chrome.runtime.sendMessage(
      remove
        ? {
            type: YTT.Messages.DELETE_PROVIDER_API_KEY,
            provider: constants.PROVIDERS.GEMINI
          }
        : {
            type: YTT.Messages.SAVE_PROVIDER_API_KEY,
            provider: constants.PROVIDERS.GEMINI,
            key: geminiKeyInput.value
          }
    );
    geminiKeyInput.value = "";
    renderGeminiKey();
    const result = await request.catch(() => null);
    if (result?.ok) {
      geminiConfigured = result.configured;
    } else {
      geminiKeyMessage = remove ? "settings.provider.couldNotDeleteApiKey" : "settings.provider.couldNotSaveApiKey";
    }
    geminiKeyBusy = false;
    renderGeminiKey();
  }

  async function runGeminiTest(includeGenerationTest) {
    if (geminiKeyBusy || geminiTestBusy || geminiConfigured !== true) {
      return;
    }
    geminiTestBusy = true;
    geminiTestStatus = null;
    renderGeminiKey();
    const result = await chrome.runtime
      .sendMessage({
        type: YTT.Messages.TEST_PROVIDER_CONNECTION,
        provider: constants.PROVIDERS.GEMINI,
        modelId: geminiTestModel.value,
        includeGenerationTest: Boolean(includeGenerationTest)
      })
      .catch(() => null);
    geminiTestBusy = false;
    if (result?.ok) {
      geminiTestStatus = {
        ok: true,
        message: includeGenerationTest ? "settings.provider.generationTestPassed" : "settings.engine.connectedModelAccessible"
      };
    } else {
      geminiTestStatus = {
        ok: false,
        message: geminiTestErrorMessage(result?.code)
      };
    }
    renderGeminiKey();
  }

  function renderKey() {
    apiKey.disabled = keyBusy;
    saveKey.disabled = keyBusy || !apiKey.value.trim();
    deleteKey.disabled = keyBusy || configured !== true;
    keyStatus.textContent =
      configured === null
        ? ""
        : locale.text(configured ? "settings.label.configured" : "subtitle.notConfigured");
    keyError.textContent = locale.text(keyMessage);
    keyError.hidden = !keyMessage;
  }

  async function refreshKey() {
    if (keyBusy) {
      return;
    }
    const revision = ++keyRevision;
    const result = await chrome.runtime
      .sendMessage({ type: YTT.Messages.API_KEY_STATUS })
      .catch(() => null);
    if (revision === keyRevision) {
      if (result?.ok) {
        configured = result.configured;
        if (keyMessage === "settings.provider.couldNotReadApiKey") {
          keyMessage = "";
        }
      } else {
        keyMessage = "settings.provider.couldNotReadApiKey";
      }
      renderKey();
    }
  }

  async function changeKey(remove = false) {
    if (keyBusy || (remove ? deleteKey.disabled : saveKey.disabled)) {
      return;
    }
    ++keyRevision;
    keyBusy = true;
    keyMessage = "";
    const request = chrome.runtime.sendMessage(
      remove
        ? { type: YTT.Messages.DELETE_API_KEY }
        : { type: YTT.Messages.SAVE_API_KEY, key: apiKey.value }
    );
    apiKey.value = "";
    renderKey();
    const result = await request.catch(() => null);
    if (result?.ok) {
      configured = result.configured;
    } else {
      keyMessage = remove ? "settings.provider.couldNotDeleteApiKey" : "settings.provider.couldNotSaveApiKey";
    }
    keyBusy = false;
    renderKey();
  }

  const languagePacksError = document.getElementById("chromeLanguagePacksError");
  const languagePacksErrorText = "settings.engine.thisVersionChromeCouldnT";
  document.getElementById("openChromeLanguagePacks").addEventListener("click", async function () {
    languagePacksError.hidden = true;
    try {
      await chrome.tabs.create({ url: "chrome://on-device-translation-internals" });
    } catch {
      languagePacksError.textContent = locale.text(languagePacksErrorText);
      languagePacksError.hidden = false;
    }
  });

  function showError(message) {
    settingsError = message;
    feedback.textContent = locale.text(settingsError);
  }

  locale.onChange(function (language) {
    uiLanguage.value = language;
    for (const option of liveChatAutoInterval.options) {
      const seconds = new Intl.NumberFormat(language).format(Number(option.value) / 1000);
      option.textContent = locale.text("settings.liveChat.intervalSeconds").replace("{seconds}", seconds);
    }
    for (const group of model.querySelectorAll("optgroup")) {
      if (group.dataset.localizeLabel === "1") {
        group.label = locale.text(group.dataset.labelKey);
      }
    }
    for (const select of [model, commentComposerModel, liveChatReceiveModel]) {
      for (const option of select.options) {
        if (option.value === constants.CHROME_LOCAL_MODEL_ID) {
          option.textContent = locale.text("subtitle.chromeOnDevice");
        }
        if (option.value === constants.FOLLOW_GLOBAL_MODEL_ID) {
          option.textContent = locale.text("settings.label.useGlobalSetting");
        }
        const def = constants.getModelDefinition(option.dataset?.modelId);
        if (def && select === model && def.id !== constants.CHROME_LOCAL_MODEL_ID) {
          option.textContent = constants.isGlobalEngineSelectable(def.id)
            ? def.displayName
            : def.displayName + " (" + locale.text("liveChat.receive.unavailable") + ")";
        }
      }
    }
    geminiKeyInput.placeholder = locale.text("settings.apiKey.placeholder");
    saveGeminiKey.textContent = locale.text("common.action.save");
    deleteGeminiKey.textContent = locale.text("common.action.delete");
    getGeminiApiKeyLink.textContent = locale.text("settings.provider.getApiKey");
    testGeminiConnection.textContent = locale.text("composer.checkConnection");
    testGeminiGeneration.textContent = locale.text("settings.provider.testGeneration");
    geminiTestHint.textContent = locale.text(
      "settings.provider.checkConnectionOnlyVerifiesCredentials"
    );
    geminiPrivacyHint.textContent = locale.text(
      "settings.provider.geminiSendsRequiredTextGoogle"
    );
    renderKey();
    renderGeminiKey();
    renderModel();
    renderLiveChatEngine();
    showError(settingsError);
    if (!languagePacksError.hidden) {
      languagePacksError.textContent = locale.text(languagePacksErrorText);
    }
    if (switchToNewSettings) {
      switchToNewSettings.textContent = locale.text("settings.label.backToNewSettings");
    }
    renderUsage();
  });

  async function savePreferences(values, revision = resetRevision) {
    try {
      const result = await writes.save(revision, values);
      if (result.ok && revision === resetRevision) {
        showError("");
      }
    } catch {
      if (revision === resetRevision) {
        showError("subtitle.couldNotSaveSettings");
      }
    }
  }

  function saveSetting(name, value, revision = resetRevision) {
    if (Object.hasOwn(constants.DEFAULT_CACHE_SETTINGS, name)) {
      return chrome.storage.local.set({ [name]: value }).then(
        () => showError(""),
        () => showError("subtitle.couldNotSaveSettings")
      );
    }
    return savePreferences({ [name]: value }, revision);
  }

  [uiLanguage, model, target, commentBatch, hideNative, autoDim].forEach(function (control) {
    control.addEventListener("change", function () {
      var value = control.value;
      if (control.type === "checkbox") {
        value = control.checked;
      } else if (control === commentBatch) {
        value = Number(value);
      }
      if (control === model && !constants.isGlobalEngineSelectable(value)) {
        renderModel();
        return;
      }
      renderModel();
      if (control === model) renderLiveChatEngine();
      saveSetting(control.id, value);
    });
  });
  commentComposerModel.addEventListener("change", function () {
    if (
      Array.from(commentComposerModel.options).some(
        (option) => option.value === commentComposerModel.value
      )
    ) {
      saveSetting(commentComposerModel.id, commentComposerModel.value);
    }
  });
  for (const control of displayControls) {
    const name = control.id;
    let save = Promise.resolve();
    let revision = 0;
    control.addEventListener("change", (event) => {
      const value = event.target.value;
      const current = ++revision;
      const generation = resetRevision;
      pendingDisplays.add(name);
      save = save.then(async () => {
        try {
          const result = await writes.save(generation, { [name]: value });
          if (result.ok && current === revision && generation === resetRevision) {
            showError("");
          }
        } catch (error) {
          if (current === revision && generation === resetRevision) {
            showError("subtitle.couldNotSaveSettings");
          }
        }
        if (current !== revision || generation !== resetRevision) {
          return;
        }
        try {
          const stored = await chrome.storage.local.get(name);
          if (current === revision && generation === resetRevision) {
            pendingDisplays.delete(name);
            renderSettings({ [name]: { newValue: stored[name] } });
          }
        } catch (error) {
          if (current === revision && generation === resetRevision) {
            pendingDisplays.delete(name);
            showError("subtitle.couldNotLoadSettings");
          }
        }
      });
    });
  }

  apiKey.addEventListener("input", renderKey);
  apiKey.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      changeKey();
    }
  });
  saveKey.addEventListener("click", () => changeKey());
  deleteKey.addEventListener("click", () => changeKey(true));
  geminiKeyInput.addEventListener("input", renderGeminiKey);
  geminiKeyInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      changeGeminiKey();
    }
  });
  saveGeminiKey.addEventListener("click", () => changeGeminiKey());
  deleteGeminiKey.addEventListener("click", () => changeGeminiKey(true));
  testGeminiConnection.addEventListener("click", () => runGeminiTest(false));
  testGeminiGeneration.addEventListener("click", () => runGeminiTest(true));

  function renderSettings(changes) {
    if (changes.modelId) {
      var id = changes.modelId.newValue;
      model.value = Object.hasOwn(constants.TRANSLATION_MODELS, id) ? id : defaults.modelId;
      renderModel();
    }
    if (changes.liveChatAutoTranslateIntervalMs) {
      liveChatAutoInterval.value = String(
        constants.liveChatAutoInterval(changes.liveChatAutoTranslateIntervalMs.newValue)
      );
    }
    if (changes.liveChatReceiveModelId) {
      liveChatReceiveModel.value = constants.liveChatReceiveModel(
        changes.liveChatReceiveModelId.newValue
      );
    }
    if (changes.modelId || changes.liveChatReceiveModelId) {
      renderLiveChatEngine();
    }
    if (changes.commentComposerModelId) {
      const id = changes.commentComposerModelId.newValue;
      commentComposerModel.value =
        constants.isModelSupportedInScenario(
          id,
          constants.TRANSLATION_SCENARIOS.COMMENT_DRAFT
        ) || id === constants.FOLLOW_GLOBAL_MODEL_ID
          ? id
          : defaults.commentComposerModelId;
    }
    if (changes.targetLanguage) {
      var code = changes.targetLanguage.newValue;
      target.value = constants.TARGET_LANGUAGES.includes(code) ? code : defaults.targetLanguage;
    }
    if (changes.commentBatchSize) {
      var size = changes.commentBatchSize.newValue;
      commentBatch.value = constants.COMMENT_BATCH_SIZES.includes(size)
        ? size
        : defaults.commentBatchSize;
    }
    for (const control of displayControls) {
      const name = control.id;
      if (changes[name] && !pendingDisplays.has(name)) {
        const value = changes[name].newValue;
        const mode = value === "replace" || value === "below" ? value : defaults[name];
        for (const input of control.querySelectorAll("input")) {
          input.checked = input.value === mode;
        }
      }
    }
    if (changes.hideNativeCommentTranslation) {
      hideNative.checked =
        typeof changes.hideNativeCommentTranslation.newValue === "boolean"
          ? changes.hideNativeCommentTranslation.newValue
          : defaults.hideNativeCommentTranslation;
    }
    if (changes[autoDim.id]) {
      autoDim.checked = changes[autoDim.id].newValue === true;
    }
    if (changes.titleTranslateEnabled) {
      legacyState.titleTranslateEnabled = changes.titleTranslateEnabled.newValue !== false;
      legacyTitleMasterNotice.hidden = legacyState.titleTranslateEnabled;
    }
    if (changes.commentComposerEnabled) {
      legacyState.commentComposerEnabled = changes.commentComposerEnabled.newValue !== false;
    }
    if (changes.chatComposerEnabled) {
      legacyState.chatComposerEnabled = changes.chatComposerEnabled.newValue !== false;
    }
    if (changes.commentComposerEnabled || changes.chatComposerEnabled) {
      legacyComposerDisabledNotice.hidden =
        legacyState.commentComposerEnabled && legacyState.chatComposerEnabled;
    }
    settingSwitches.forEach(function (control) {
      if (changes[control.id] || changes.titleTranslateEnabled) {
        const value = changes[control.id]?.newValue;
        const checked =
          typeof value === "boolean"
            ? value
            : changes[control.id]
              ? defaults[control.id]
              : control.checked;
        control.checked =
          (control.id === "titleTranslateMain" || control.id === "titleTranslateSidebar") &&
          !legacyState.titleTranslateEnabled
            ? false
            : checked;
      }
    });
    if (changes.postBatchSize) {
      const size = changes.postBatchSize.newValue;
      postBatch.value = constants.POST_BATCH_SIZES.includes(size) ? size : defaults.postBatchSize;
    }
    if (changes.titleBatchSize) {
      var titleSize = changes.titleBatchSize.newValue;
      titleBatch.value = constants.TITLE_BATCH_SIZES.includes(titleSize)
        ? titleSize
        : defaults.titleBatchSize;
    }
    if (changes.cacheStrategy) {
      cacheStrategies.forEach((control) => {
        control.checked =
          control.value === (changes.cacheStrategy.newValue === "fifo" ? "fifo" : "lru");
      });
    }
    for (const control of cacheControls) {
      if (!changes[control.id]) {
        continue;
      }
      const value = changes[control.id].newValue;
      if (control === cacheCapacity) {
        control.value = constants.CACHE_CAPACITIES_MB.includes(value)
          ? value
          : defaults.cacheCapacityMB;
      } else {
        control.checked = value !== false;
      }
    }
    if (changes.uiTheme) {
      currentUiTheme = constants.uiTheme(changes.uiTheme.newValue);
      applyTheme();
    }
    renderUsage();
  }

  async function loadPanel() {
    // 设置页与播放器共用同一份字幕控件。
    var response = await fetch("../panel/panel.html");
    if (!response.ok) {
      throw new Error("Panel markup unavailable");
    }
    var source = new DOMParser().parseFromString(await response.text(), "text/html");
    source.querySelector(".key-hint").hidden = true;
    source.querySelectorAll(".status-row, .actions").forEach(function (element) {
      element.hidden = true;
    });
    source.querySelectorAll("[data-player-only]").forEach(function (element) {
      element.remove();
    });
    var position = source.getElementById("positionSettings");
    var positionHeading = source.getElementById("positionSettingsHeading");
    position.classList.add("card");
    position.setAttribute("aria-labelledby", "positionHeading");
    positionHeading.append(source.getElementById("resetPosition"));
    positionHeading.hidden = false;
    source.querySelector(".appearance-settings").classList.add("card");
    source
      .querySelector("#appearanceSettings > .appearance-heading")
      .after(document.getElementById("subtitlePreviewTemplate").content);
    panel.append(...source.querySelectorAll(".panel-view > *"));
    subtitlePanelHandle = YTT.initializeSubtitlePanel({
      root: panel,
      settingsPage: true,
      showSettingsError: showError
    });
  }

  if (switchToNewSettings) {
    switchToNewSettings.addEventListener("click", function () {
      subtitlePanelHandle?.flushPosition?.();
      window.location.replace(chrome.runtime.getURL("src/settings/settings.html"));
    });
  }

  var currentUiTheme = defaults.uiTheme;
  var theme = matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    var resolved =
      currentUiTheme === "dark"
        ? "dark"
        : currentUiTheme === "light"
          ? "light"
          : theme.matches
            ? "dark"
            : "light";
    document.documentElement.dataset.theme = resolved;
  }
  theme.addEventListener("change", applyTheme);
  applyTheme();

  async function refreshStoredSettings() {
    const request = storageChanges;
    const stored = await chrome.storage.local.get(defaults);
    if (request === storageChanges) {
      resetRevision = stored[writes.revisionKey];
      renderSettings(
        Object.fromEntries(Object.entries(stored).map(([key, newValue]) => [key, { newValue }]))
      );
    }
  }

  async function initialize() {
    try {
      await loadPanel();
    } catch (error) {
      showError("subtitle.couldNotLoadSettings");
    }
    await locale.initialize();
    var changes = {};
    chrome.storage.onChanged.addListener(function (updates, area) {
      if (area === "local") {
        if (Object.keys(updates).some((key) => Object.hasOwn(defaults, key))) {
          storageChanges += 1;
        }
        if (updates[writes.revisionKey]) {
          resetRevision = updates[writes.revisionKey].newValue;
          pendingDisplays.clear();
          void refreshStoredSettings().catch(() => showError("subtitle.couldNotLoadSettings"));
        }
        if (changes) {
          for (const setting of Object.keys(defaults)) {
            if (Object.hasOwn(updates, setting)) {
              changes[setting] = updates[setting];
            }
          }
        }
        renderSettings(updates);
      }
    });
    var stored = await chrome.storage.local.get(defaults);
    Object.entries(stored).forEach(function ([key, value]) {
      changes[key] ??= { newValue: value };
    });
    resetRevision = changes[writes.revisionKey]?.newValue ?? resetRevision;
    renderSettings(changes);
    changes = null;
    [
      uiLanguage,
      model,
      commentComposerModel,
      target,
      liveChatAutoInterval,
      liveChatReceiveModel,
      commentBatch,
      commentDisplay,
      postDisplay,
      postBatch,
      hideNative,
      autoDim,
      ...settingSwitches,
      titleBatch,
      ...cacheControls,
      ...cacheStrategies,
      clearCache
    ].forEach(function (control) {
      control.disabled = false;
    });
    refreshKey();
    refreshGeminiKey();
    refreshUsage();
    window.addEventListener("focus", refreshKey);
    window.addEventListener("focus", refreshGeminiKey);
    document.addEventListener("visibilitychange", refreshUsage);
    setInterval(refreshUsage, 5000);
  }

  initialize().catch(function () {
    showError("subtitle.couldNotLoadSettings");
  });
})();
