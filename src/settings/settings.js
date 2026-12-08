(function () {
  "use strict";
  const locale = YTT.UILanguage;
  const constants = YTT.Constants;
  const writes = YTT.SettingsWrites;
  let resetRevision = 0;
  let storageChanges = 0;

  const defaults = {
    modelId: constants.CHROME_LOCAL_MODEL_ID,
    targetLanguage: constants.TARGET_LANGUAGE,
    commentComposerModelId: constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID,
    composerCustomPrompt: constants.DEFAULT_COMPOSER_CUSTOM_PROMPT,
    commentComposerTargetLanguage: constants.DEFAULT_COMMENT_COMPOSER_LANGUAGE,
    chatComposerTargetLanguage: constants.DEFAULT_COMMENT_COMPOSER_LANGUAGE,
    ...constants.DEFAULT_COMMENT_COMPOSER_SETTINGS,
    ...constants.DEFAULT_CHAT_COMPOSER_SETTINGS,
    settingsWideLayout: constants.DEFAULT_SETTINGS_UI_PREFERENCES.settingsWideLayout,
    uiTheme: constants.DEFAULT_SETTINGS_UI_PREFERENCES.uiTheme,
    ...constants.DEFAULT_BUTTON_SETTINGS,
    ...constants.DEFAULT_YOUTUBE_INTERFACE_SETTINGS,
    ...constants.DEFAULT_COMMENT_SETTINGS,
    ...constants.DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS,
    ...constants.DEFAULT_POST_SETTINGS,
    ...constants.DEFAULT_TITLE_SETTINGS,
    ...constants.DEFAULT_DESCRIPTION_SETTINGS,
    ...constants.DEFAULT_CACHE_SETTINGS,
    ...writes.revisionDefaults
  };

  const NAV_TITLES = {
    general: "通用",
    translation: "翻译服务",
    subtitles: "字幕",
    content: "内容翻译",
    data: "数据与管理",
    help: "帮助",
    about: "关于",
    "developer-tools": "开发者工具"
  };

  const SUBPAGE_PARENTS = {
    "developer-tools": "data"
  };

  const navButtons = [...document.querySelectorAll(".nav-item[data-nav]")];
  const navMenu = document.querySelector(".nav-menu");
  const navMenuCurrent = document.querySelector(".nav-menu-current");
  const compactNavigation = window.matchMedia("(max-width: 399px)");
  function syncNavigationLayout() {
    navMenu.open = !compactNavigation.matches;
  }
  compactNavigation.addEventListener("change", syncNavigationLayout);
  syncNavigationLayout();
  const sections = [...document.querySelectorAll(".settings-section[data-section]")];
  const pageTitle = document.getElementById("pageTitle");
  const subpageBack = document.getElementById("subpageBack");
  const switchToLegacySettings = document.getElementById("switchToLegacySettings");
  const feedback = document.getElementById("settingsFeedback");

  const uiLanguage = document.getElementById("uiLanguage");
  const uiThemeSelect = document.getElementById("uiTheme");
  const settingsWideLayout = document.getElementById("settingsWideLayout");
  const settingsApp = document.querySelector(".settings-app");
  const UI_THEME_LABELS = {
    system: "跟随系统",
    light: "浅色模式",
    dark: "深色模式"
  };
  let currentUiTheme = defaults.uiTheme;

  function renderUiTheme(value) {
    currentUiTheme = constants.uiTheme(value);
    uiThemeSelect.value = currentUiTheme;
    applyTheme();
  }

  uiThemeSelect.addEventListener("change", async () => {
    const next = constants.uiTheme(uiThemeSelect.value);
    renderUiTheme(next);
    uiThemeSelect.disabled = true;
    try {
      if (!(await savePreferences({ uiTheme: next }))) {
        await refreshStoredSettings();
      }
    } catch {
      showError("设置读取失败");
    } finally {
      uiThemeSelect.disabled = false;
    }
  });

  function renderSettingsLayout(wide) {
    settingsWideLayout.checked = wide === true;
    settingsApp.classList.toggle("is-wide", settingsWideLayout.checked);
  }

  settingsWideLayout.addEventListener("change", async () => {
    const wide = settingsWideLayout.checked;
    renderSettingsLayout(wide);
    settingsWideLayout.disabled = true;
    try {
      if (!(await savePreferences({ settingsWideLayout: wide }))) {
        await refreshStoredSettings();
      }
    } catch {
      showError("设置读取失败");
    } finally {
      settingsWideLayout.disabled = false;
    }
  });
  const model = document.getElementById("modelId");
  const commentComposerModel = document.getElementById("commentComposerModelId");
  const target = document.getElementById("targetLanguage");
  const commentComposerTarget = document.getElementById("commentComposerTargetLanguage");
  const chatComposerTarget = document.getElementById("chatComposerTargetLanguage");
  const commentComposerEnabled = document.getElementById("commentComposerEnabled");
  const chatComposerEnabled = document.getElementById("chatComposerEnabled");
  const commentComposerLanguageRow = document.getElementById("commentComposerLanguageRow");
  const chatComposerLanguageRow = document.getElementById("chatComposerLanguageRow");
  const composerCustomPromptInput = document.getElementById("composerCustomPrompt");
  const composerCustomPromptLocalHint = document.getElementById("composerCustomPromptLocalHint");
  const titleTranslateEnabled = document.getElementById("titleTranslateEnabled");
  const titleTranslateStatus = document.getElementById("titleTranslateStatus");

  const apiKey = document.getElementById("apiKey");
  const saveKey = document.getElementById("saveApiKey");
  const deleteKey = document.getElementById("deleteApiKey");
  const testDeepSeekConnection = document.getElementById("testDeepSeekConnection");
  const deepseekTestResult = document.getElementById("deepseekTestResult");
  const keyStatus = document.getElementById("keyStatus");
  const keyError = document.getElementById("keyError");

  const geminiKeyInput = document.getElementById("geminiKeyInput");
  const saveGeminiKey = document.getElementById("saveGeminiKey");
  const deleteGeminiKey = document.getElementById("deleteGeminiKey");
  const geminiKeyStatus = document.getElementById("geminiKeyStatus");
  const geminiKeyError = document.getElementById("geminiKeyError");
  const geminiTestModel = document.getElementById("geminiTestModel");
  const testGeminiConnection = document.getElementById("testGeminiConnection");
  const testGeminiGeneration = document.getElementById("testGeminiGeneration");
  const geminiTestResult = document.getElementById("geminiTestResult");
  const geminiPrivacyHint = document.getElementById("geminiPrivacyHint");
  const getGeminiApiKeyLink = document.getElementById("getGeminiApiKeyLink");
  const modelStatus = document.getElementById("modelStatus");

  const commentBatch = document.getElementById("commentBatchSize");
  const commentDisplay = document.getElementById("commentDisplayMode");
  const hideNative = document.getElementById("hideNativeCommentTranslation");

  const liveChatAutoInterval = document.getElementById("liveChatAutoTranslateIntervalMs");
  const liveChatReceiveModel = document.getElementById("liveChatReceiveModelId");
  const liveChatReceiveDescription = document.getElementById("liveChatTranslateDescription");
  const liveChatReceiveModelHint = document.getElementById("liveChatReceiveModelHint");

  const autoDim = document.getElementById("autoDimPageTranslationButton");
  const resetButtonPosition = document.getElementById("resetButtonPosition");
  const resetButtonPositionStatus = document.getElementById("resetButtonPositionStatus");

  const openDeveloperTools = document.getElementById("openDeveloperTools");

  const diagnosticTabSelect = document.getElementById("diagnosticTabSelect");
  const refreshDiagnosticLogs = document.getElementById("refreshDiagnosticLogs");
  const clearDiagnosticLogs = document.getElementById("clearDiagnosticLogs");
  const diagnosticLogsStatus = document.getElementById("diagnosticLogsStatus");
  const diagnosticLogsOutput = document.getElementById("diagnosticLogsOutput");

  const postBatch = document.getElementById("postBatchSize");
  const postDisplay = document.getElementById("postDisplayMode");
  const titleBatch = document.getElementById("titleBatchSize");
  const settingSwitches = [
    ...Object.keys(constants.DEFAULT_YOUTUBE_INTERFACE_SETTINGS),
    "liveChatTranslateEnabled",
    "translateVideoDescription"
  ].map((id) => document.getElementById(id));
  const titleState = {
    titleTranslateEnabled: defaults.titleTranslateEnabled,
    titleTranslateMain: defaults.titleTranslateMain,
    titleTranslateSidebar: defaults.titleTranslateSidebar
  };

  const cacheControls = Object.keys(constants.DEFAULT_CACHE_SETTINGS)
    .filter((id) => id !== "cacheStrategy")
    .map((id) => document.getElementById(id));
  const cacheEnabled = document.getElementById("cacheEnabled");
  const cacheCapacity = document.getElementById("cacheCapacityMB");
  const cacheStrategies = [...document.querySelectorAll('input[name="cacheStrategy"]')];
  const cacheProgress = document.getElementById("cacheProgress");
  const cacheProgressFill = document.getElementById("cacheProgressFill");
  const cachePercent = document.getElementById("cachePercent");
  const cacheRemaining = document.getElementById("cacheRemaining");
  const cacheTypes = document.getElementById("cacheTypes");
  const cacheUsage = document.getElementById("cacheUsage");
  const clearAllCache = document.getElementById("clearAllTranslationCache");
  const ordinaryCacheUsage = document.getElementById("ordinaryCacheUsage");
  const externalFilesUsage = document.getElementById("externalFilesUsage");
  const externalCacheUsage = document.getElementById("externalCacheUsage");
  const deleteAllExternal = document.getElementById("deleteAllExternalSubtitles");

  const subtitleMount = document.getElementById("subtitleMount");
  const aboutVersion = document.getElementById("aboutVersion");

  let subtitlePanelHandle = null;
  let activeView = "general";
  let usageData;
  let usageRevision = 0;
  let usageTimer;
  let usagePending = false;
  let usageQueued = false;
  let clearingCache = false;

  const CACHE_REQUEST_TIMEOUT_MS = 10000;
  const cacheRequestTimeout = Symbol("cacheRequestTimeout");
  let configured = null;
  let keyBusy = false;
  let keyMessage = "";
  let keyRevision = 0;
  let deepseekTestBusy = false;
  let deepseekTestStatus = null;
  let geminiConfigured = null;
  let geminiKeyBusy = false;
  let geminiKeyMessage = "";
  let geminiKeyRevision = 0;
  let geminiTestBusy = false;
  let geminiTestStatus = null;
  let settingsError = "";
  let resetPositionStatusText = "";
  const displayControls = [commentDisplay, postDisplay];
  const pendingDisplays = new Set();
  let storedComposerPrompt = defaults.composerCustomPrompt;
  let composerPromptEdit;
  let composerPromptCompositionRevision;

  if (aboutVersion && chrome.runtime.getManifest) {
    aboutVersion.textContent = chrome.runtime.getManifest().version || "-";
  }

  function showView(viewId) {
    const targetSection = sections.find((section) => section.dataset.section === viewId);
    if (!targetSection) {
      return;
    }
    if (activeView === "subtitles" && viewId !== "subtitles") {
      subtitlePanelHandle?.flushPosition?.();
    }
    if (activeView !== viewId) {
      void flushComposerPrompt();
    }
    activeView = viewId;
    const parentNav = SUBPAGE_PARENTS[viewId] || viewId;
    for (const section of sections) {
      section.hidden = section.dataset.section !== viewId;
    }
    for (const button of navButtons) {
      const isCurrent = button.dataset.nav === parentNav;
      button.classList.toggle("is-active", isCurrent);
      if (isCurrent) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    }
    subpageBack.hidden = !Object.hasOwn(SUBPAGE_PARENTS, viewId);
    pageTitle.textContent = locale.text(NAV_TITLES[viewId] || "通用");
    navMenuCurrent.textContent = locale.text(NAV_TITLES[parentNav]);
    if (compactNavigation.matches) {
      navMenu.open = false;
    }
    syncUsagePolling();
    if (viewId === "developer-tools") {
      void refreshDiagnosticTabs();
    }
  }

  for (const button of navButtons) {
    button.addEventListener("click", () => showView(button.dataset.nav));
  }
  subpageBack.addEventListener("click", () => {
    showView(SUBPAGE_PARENTS[activeView] || "general");
  });
  openDeveloperTools.addEventListener("click", () => showView("developer-tools"));

  switchToLegacySettings.addEventListener("click", async () => {
    subtitlePanelHandle?.flushPosition?.();
    while (composerPromptEdit?.revision === resetRevision) {
      if ((await flushComposerPrompt()) === false) {
        return;
      }
    }
    window.location.replace(chrome.runtime.getURL("src/settings/legacy-settings.html"));
  });

  Object.entries(locale.languages).forEach(function ([code, label]) {
    uiLanguage.add(new Option(label, code));
  });

  constants.UI_THEMES.forEach(function (mode) {
    uiThemeSelect.add(new Option(locale.text(UI_THEME_LABELS[mode]), mode));
  });

  const providerGroups = [
    { provider: constants.PROVIDERS.DEEPSEEK, labelKey: "DeepSeek", localizeLabel: false },
    { provider: constants.PROVIDERS.GEMINI, labelKey: "Google Gemini", localizeLabel: false },
    { provider: constants.PROVIDERS.CHROME_LOCAL, labelKey: "本地翻译", localizeLabel: true }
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

  commentComposerModel.add(
    new Option(
      constants.getModelDefinition(constants.DEEPSEEK_MODEL_ID)?.displayName || "DeepSeek",
      constants.DEEPSEEK_MODEL_ID
    )
  );
  for (const entry of constants.modelsForProvider(constants.PROVIDERS.GEMINI)) {
    commentComposerModel.add(new Option(entry.displayName, entry.id));
  }
  commentComposerModel.add(new Option("跟随全局设置", constants.FOLLOW_GLOBAL_MODEL_ID));
  commentComposerModel.add(new Option("Chrome 本地翻译", constants.CHROME_LOCAL_MODEL_ID));

  liveChatReceiveModel.add(new Option("Chrome 本地翻译", constants.CHROME_LOCAL_MODEL_ID));
  liveChatReceiveModel.add(
    new Option(
      constants.getModelDefinition(constants.DEEPSEEK_MODEL_ID)?.displayName || "DeepSeek",
      constants.DEEPSEEK_MODEL_ID
    )
  );
  for (const entry of constants.modelsForProvider(constants.PROVIDERS.GEMINI)) {
    liveChatReceiveModel.add(new Option(entry.displayName, entry.id));
  }
  liveChatReceiveModel.add(new Option("跟随全局设置", constants.FOLLOW_GLOBAL_MODEL_ID));

  for (const interval of constants.LIVE_CHAT_AUTO_INTERVALS) {
    liveChatAutoInterval.add(new Option("", String(interval)));
  }
  liveChatAutoInterval.addEventListener("change", () => {
    saveSetting(
      liveChatAutoInterval.id,
      constants.liveChatAutoInterval(Number(liveChatAutoInterval.value))
    );
  });

  function renderLiveChatEngine() {
    const effective = constants.liveChatEffectiveModel(liveChatReceiveModel.value, model.value);
    const message =
      effective === constants.DEEPSEEK_MODEL_ID
        ? "实时聊天翻译可能产生较多 API 请求及费用。"
        : constants.modelProvider(effective) === constants.PROVIDERS.GEMINI
          ? "Gemini 翻译会将必要文本发送至 Google 服务器处理，并按您的 API 账户产生费用。"
          : effective === constants.CHROME_LOCAL_MODEL_ID
            ? "在设备端翻译，不消耗云端 API 额度。"
            : "全局选择的引擎尚未接入，直播接收翻译不可用。";
    const localized = locale.text(message);
    const isLocal = effective === constants.CHROME_LOCAL_MODEL_ID;
    liveChatReceiveDescription.textContent = localized;
    liveChatReceiveDescription.hidden = isLocal;
    liveChatReceiveModelHint.textContent = localized;
    liveChatReceiveModelHint.hidden = isLocal;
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
    commentComposerTarget.add(new Option(YTT.Utils.languageLabel(code), code));
    chatComposerTarget.add(new Option(YTT.Utils.languageLabel(code), code));
  });
  commentComposerTarget.addEventListener("change", () =>
    saveSetting(commentComposerTarget.id, commentComposerTarget.value)
  );
  chatComposerTarget.addEventListener("change", () =>
    saveSetting(chatComposerTarget.id, chatComposerTarget.value)
  );

  constants.COMMENT_BATCH_SIZES.forEach((size) =>
    commentBatch.add(new Option(String(size), String(size)))
  );
  constants.POST_BATCH_SIZES.forEach((size) =>
    postBatch.add(new Option(String(size), String(size)))
  );
  postBatch.addEventListener("change", () => saveSetting(postBatch.id, Number(postBatch.value)));

  constants.TITLE_BATCH_SIZES.forEach((size) =>
    titleBatch.add(new Option(String(size), String(size)))
  );
  settingSwitches.forEach((control) => {
    control.addEventListener("change", () => saveSetting(control.id, control.checked));
  });
  titleBatch.addEventListener("change", () => saveSetting(titleBatch.id, Number(titleBatch.value)));

  constants.CACHE_CAPACITIES_MB.forEach((size) =>
    cacheCapacity.add(new Option(size + " MB", String(size)))
  );
  cacheControls.forEach((control) => {
    control.addEventListener("change", () => {
      renderCacheControls();
      renderUsage();
      void saveSetting(
        control.id,
        control === cacheCapacity ? Number(control.value) : control.checked
      );
    });
  });
  cacheStrategies.forEach((control) => {
    control.addEventListener("change", () => saveSetting("cacheStrategy", control.value));
  });

  resetButtonPosition.addEventListener("click", async () => {
    resetButtonPosition.disabled = true;
    const revision = resetRevision;
    try {
      const result = await chrome.runtime.sendMessage({
        type: YTT.Messages.RESET_PAGE_TRANSLATION_BUTTON_POSITION,
        resetRevision
      });
      if (revision !== resetRevision || result?.stale) {
        return;
      }
      if (!result?.ok) {
        throw new Error("Reset failed");
      }
      resetPositionStatusText = "悬浮按钮位置已重置";
      resetButtonPositionStatus.classList.remove("is-error");
    } catch {
      resetPositionStatusText = "悬浮按钮位置重置失败";
      resetButtonPositionStatus.classList.add("is-error");
    } finally {
      resetButtonPositionStatus.textContent = locale.text(resetPositionStatusText);
      resetButtonPositionStatus.hidden = !resetPositionStatusText;
      resetButtonPosition.disabled = false;
    }
  });

  function renderCacheControls() {
    for (const control of [...cacheControls, ...cacheStrategies]) {
      if (control !== cacheEnabled) {
        control.disabled = cacheEnabled.disabled || !cacheEnabled.checked;
      }
    }
  }

  function renderUsage() {
    const unit = 1024 * 1024;
    const { coherent, ordinaryBytes, externalBytes, maxBytes, legacyPending, files } =
      usageData ?? {};
    const positiveBytes = (value) => Number.isSafeInteger(value) && value >= 0;
    const hasOrdinary = positiveBytes(ordinaryBytes);
    const hasExternal = positiveBytes(externalBytes);
    const hasCapacity = positiveBytes(maxBytes) && maxBytes > 0;
    const complete =
      coherent === true && hasOrdinary && hasExternal && hasCapacity && legacyPending === false;
    const total = complete ? ordinaryBytes + externalBytes : 0;
    const usedPercent = complete ? (100 * total) / maxBytes : 0;
    const progress = Math.min(100, usedPercent);
    const roundedUnits = (bytes) => Math.round((100 * bytes) / unit);
    const displayMB = (units) => (units / 100).toFixed(2);
    const ordinaryUnits = roundedUnits(ordinaryBytes);
    const externalUnits = complete
      ? roundedUnits(total) - ordinaryUnits
      : roundedUnits(externalBytes);
    const loading = usageData === undefined;
    const unknown = locale.text(loading ? "读取中…" : "无法读取");
    const report = (units, available) => (available ? `${displayMB(units)} MB` : unknown);
    ordinaryCacheUsage.textContent = locale.text(
      "普通译文：{0}",
      report(ordinaryUnits, hasOrdinary)
    );
    externalCacheUsage.textContent = locale.text(
      "外部字幕译文：{0}",
      report(externalUnits, hasExternal)
    );
    cacheProgress.hidden = !complete;
    cacheProgressFill.style.width = `${progress}%`;
    cacheProgress.setAttribute("aria-hidden", String(!complete));
    cacheProgress.setAttribute("aria-valuenow", progress.toFixed(1));
    cachePercent.textContent = complete ? locale.text("已使用 {0}%", usedPercent.toFixed(1)) : "";
    cacheRemaining.textContent = complete
      ? locale.text("剩余 {0} MB", Math.max(0, (maxBytes - total) / unit).toFixed(2))
      : hasCapacity
        ? locale.text("最大容量 {0} MB", maxBytes / unit)
        : "";
    const usageMessage = complete
      ? `${displayMB(roundedUnits(total))} / ${maxBytes / unit} MB`
      : loading
        ? locale.text("正在读取缓存用量…")
        : legacyPending === true
          ? locale.text("仍有历史字幕缓存待迁移，总用量暂无法确认。")
          : hasOrdinary || hasExternal
            ? locale.text("部分统计不可用，总用量暂无法确认。")
            : locale.text("无法读取缓存用量");
    if (cacheUsage.textContent !== usageMessage) {
      cacheUsage.textContent = usageMessage;
    }
    externalFilesUsage.textContent = files
      ? locale.text("{0} 个文件，{1} 个视频关联", files.fileCount, files.bindingCount)
      : unknown;
    const types = [
      ["cacheTitles", "视频、播放列表及章节标题与频道名称"],
      ["cacheComments", "评论与回复"],
      ["cacheSubtitles", "视频字幕与外部字幕译文"],
      [null, "视频简介、播放列表简介、频道说明与社区帖子"]
    ]
      .filter(([id]) => !id || document.getElementById(id).checked)
      .map(([, label]) => locale.text(label));
    const activeTypes = cacheEnabled.checked && types.length;
    cacheTypes.textContent = activeTypes ? types.join(locale.text("、")) : locale.text("无");
  }

  function stopUsagePolling() {
    externalLibrary.setActive(false);
    clearInterval(usageTimer);
    usageTimer = undefined;
    usageQueued = false;
    usageRevision += 1;
  }

  function syncUsagePolling() {
    if (activeView !== "data" || document.hidden || cacheEnabled.disabled) {
      stopUsagePolling();
    } else if (usageTimer === undefined) {
      externalLibrary.setActive(true);
      usageData = undefined;
      renderUsage();
      usageTimer = setInterval(() => void refreshUsage(false), 5000);
      void refreshUsage();
    }
  }

  async function refreshUsage(queueIfPending = true) {
    if (usageTimer === undefined || document.hidden || clearingCache) {
      return;
    }
    if (usagePending) {
      usageQueued ||= queueIfPending;
      return;
    }
    usagePending = true;
    const revision = usageRevision;
    try {
      const result = await sendCacheMessage(YTT.Messages.TRANSLATION_CACHE_USAGE).catch(() => null);
      if (revision === usageRevision && !document.hidden) {
        usageData = result?.ok ? result : null;
        renderUsage();
      }
    } finally {
      usagePending = false;
      if (usageQueued) {
        usageQueued = false;
        void refreshUsage();
      }
    }
  }

  async function sendCacheMessage(type, fields) {
    let timer;
    try {
      return await Promise.race([
        chrome.runtime.sendMessage({ type, ...fields }),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(cacheRequestTimeout), CACHE_REQUEST_TIMEOUT_MS);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  function renderExternalFeedback(feedback) {
    feedback.textContent = feedback.dataset.message ? locale.text(feedback.dataset.message) : "";
  }

  function bindCacheCleanup(button, feedbackId, type, success, failure, confirmation) {
    const feedback = document.getElementById(feedbackId);
    locale.onChange(() => renderExternalFeedback(feedback));
    bindDangerousAction(button, confirmation, async () => {
      if (clearingCache) {
        return;
      }
      const actions = [clearAllCache, deleteAllExternal];
      clearingCache = true;
      usageRevision += 1;
      for (const action of actions) {
        action.disabled = true;
      }
      delete feedback.dataset.message;
      renderExternalFeedback(feedback);
      try {
        const result = await sendCacheMessage(type).catch(() => null);
        let message = failure;
        if (result === cacheRequestTimeout) {
          message = "清理超时，无法确认实际结果。";
        } else if (result?.ok) {
          message = success;
        } else if (result?.ordinary === true) {
          message = "已清空当前译文，但早期字幕缓存清理失败。";
        } else if (result?.legacy === true) {
          message = "已清空早期字幕缓存，但当前译文清理失败。";
        }
        feedback.dataset.message = message;
        feedback.classList.toggle("is-error", message !== success);
        renderExternalFeedback(feedback);
        if (type === YTT.Messages.EXTERNAL_SUBTITLE_DELETE_ALL) {
          void externalLibrary.refresh();
        }
      } finally {
        clearingCache = false;
        for (const action of actions) {
          action.disabled = false;
        }
        void refreshUsage();
      }
    });
  }

  bindCacheCleanup(
    clearAllCache,
    "clearAllCacheFeedback",
    YTT.Messages.TRANSLATION_CACHE_CLEAR_ALL,
    "已清空全部翻译缓存。",
    "清空全部翻译缓存失败。",
    {
      title: "清空全部翻译缓存？",
      description:
        "将清空普通译文、外部字幕译文及早期字幕缓存。原始字幕、视频关联、校准、字体、凭据和偏好均保留。",
      confirm: "清空全部翻译缓存"
    }
  );
  bindCacheCleanup(
    deleteAllExternal,
    "deleteExternalFeedback",
    YTT.Messages.EXTERNAL_SUBTITLE_DELETE_ALL,
    "已删除所有外部字幕文件。",
    "externalSubtitles.deleteAllFailed",
    {
      title: "删除全部外部字幕？",
      description: "将永久删除全部外部字幕文件、视频关联、时间轴校准及对应译文。",
      confirm: "删除所有外部字幕"
    }
  );

  function renderReservedModelLabel(option) {
    const name = constants.TRANSLATION_MODELS[option.value];
    option.textContent = name + " (" + locale.text("暂不可用") + ")";
  }

  function selectGlobalModel(storedId) {
    const modelId = constants.normalizeGlobalModelId(storedId);
    model.querySelector("[data-legacy-model]")?.remove();
    if (constants.isLegacyReservedModel(modelId)) {
      const option = new Option("", modelId);
      option.disabled = true;
      option.dataset.legacyModel = "";
      renderReservedModelLabel(option);
      model.add(option);
    }
    model.value = modelId;
  }

  function renderModel() {
    const supported = constants.isGlobalEngineSelectable(model.value);
    modelStatus.hidden = supported;
    modelStatus.textContent = locale.text("当前保存的模型不可用，请选择可用的翻译模型。");
  }

  function renderComposerPromptAvailability() {
    const engine = constants.resolveComposerEngine(commentComposerModel.value, model.value);
    composerCustomPromptInput.disabled =
      model.disabled || !constants.supportsComposerCustomPrompt(engine);
    const local = engine === constants.CHROME_LOCAL_MODEL_ID;
    composerCustomPromptLocalHint.hidden = !local;
    composerCustomPromptLocalHint.textContent = locale.text(
      "当前使用 Chrome 本地翻译，不支持自定义指令。"
    );
    if (local) {
      composerCustomPromptInput.setAttribute("aria-describedby", composerCustomPromptLocalHint.id);
    } else {
      composerCustomPromptInput.removeAttribute("aria-describedby");
    }
  }

  function testErrorMessage(code, isGemini) {
    const codes = YTT.Messages;
    switch (code) {
      case codes.EMPTY_API_KEY:
        return isGemini ? "请先配置 Gemini API Key" : "尚未配置 API Key";
      case codes.INVALID_API_KEY:
        return isGemini ? "Gemini API Key 无效或权限不足" : "API Key 无效";
      case codes.MODEL_UNAVAILABLE:
        return "模型不存在或暂不可用";
      case codes.RATE_LIMITED:
      case codes.GEMINI_QUOTA_EXCEEDED:
        return "请求受限或配额不足";
      case codes.SERVICE_UNAVAILABLE:
        return "云端服务暂不可用";
      case codes.REQUEST_TIMEOUT:
        return "请求超时";
      case codes.NETWORK_ERROR:
        return "网络请求失败";
      default:
        return "连接测试失败";
    }
  }

  function renderGeminiKey() {
    geminiKeyInput.disabled = geminiKeyBusy;
    saveGeminiKey.disabled = geminiKeyBusy || !geminiKeyInput.value.trim();
    deleteGeminiKey.disabled = geminiKeyBusy || geminiConfigured !== true;
    geminiTestModel.disabled = geminiKeyBusy || geminiTestBusy;
    testGeminiConnection.disabled = geminiKeyBusy || geminiTestBusy || geminiConfigured !== true;
    testGeminiGeneration.disabled = geminiKeyBusy || geminiTestBusy || geminiConfigured !== true;
    geminiKeyStatus.textContent =
      geminiConfigured === null ? "" : locale.text(geminiConfigured ? "已配置" : "未配置");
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
        if (geminiKeyMessage === "API Key 状态读取失败") {
          geminiKeyMessage = "";
        }
      } else {
        geminiKeyMessage = "API Key 状态读取失败";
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
        ? { type: YTT.Messages.DELETE_PROVIDER_API_KEY, provider: constants.PROVIDERS.GEMINI }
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
      geminiKeyMessage = remove ? "API Key 删除失败" : "API Key 保存失败";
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
    geminiTestStatus = result?.ok
      ? { ok: true, message: includeGenerationTest ? "生成测试通过" : "已连接（模型可访问）" }
      : { ok: false, message: testErrorMessage(result?.code, true) };
    renderGeminiKey();
  }

  function renderKey() {
    apiKey.disabled = keyBusy;
    saveKey.disabled = keyBusy || !apiKey.value.trim();
    deleteKey.disabled = keyBusy || configured !== true;
    testDeepSeekConnection.disabled = keyBusy || deepseekTestBusy || configured !== true;
    keyStatus.textContent =
      configured === null ? "" : locale.text(configured ? "已配置" : "未配置");
    keyError.textContent = locale.text(keyMessage);
    keyError.hidden = !keyMessage;
    if (!deepseekTestStatus) {
      deepseekTestResult.hidden = true;
      deepseekTestResult.textContent = "";
      deepseekTestResult.classList.remove("is-error");
    } else {
      deepseekTestResult.hidden = false;
      deepseekTestResult.textContent = locale.text(deepseekTestStatus.message);
      deepseekTestResult.classList.toggle("is-error", !deepseekTestStatus.ok);
    }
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
        if (keyMessage === "API Key 状态读取失败") {
          keyMessage = "";
        }
      } else {
        keyMessage = "API Key 状态读取失败";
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
    deepseekTestStatus = null;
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
      keyMessage = remove ? "API Key 删除失败" : "API Key 保存失败";
    }
    keyBusy = false;
    renderKey();
  }

  async function runDeepSeekConnectionTest() {
    if (keyBusy || deepseekTestBusy || configured !== true) {
      return;
    }
    deepseekTestBusy = true;
    deepseekTestStatus = null;
    renderKey();
    const result = await chrome.runtime
      .sendMessage({ type: YTT.Messages.TEST_API_CONNECTION })
      .catch(() => null);
    deepseekTestBusy = false;
    deepseekTestStatus = result?.ok
      ? { ok: true, message: "已连接（模型可访问）" }
      : { ok: false, message: testErrorMessage(result?.code, false) };
    renderKey();
  }

  async function refreshDiagnosticTabs() {
    diagnosticTabSelect.innerHTML = "";
    try {
      const tabs = await chrome.tabs.query({ url: "https://www.youtube.com/*" });
      if (!tabs.length) {
        diagnosticTabSelect.add(new Option(locale.text("未检测到 YouTube 标签页"), ""));
        diagnosticLogsOutput.textContent = "";
        diagnosticLogsStatus.textContent = "";
        return;
      }
      for (const tab of tabs) {
        const label = `${tab.title || "YouTube"} (#${tab.id})`;
        diagnosticTabSelect.add(new Option(label, String(tab.id)));
      }
      await loadDiagnosticLogs();
    } catch {
      diagnosticLogsStatus.textContent = locale.text("无法读取标签页列表");
    }
  }

  async function loadDiagnosticLogs() {
    const tabId = Number(diagnosticTabSelect.value);
    if (!Number.isInteger(tabId) || tabId <= 0) {
      diagnosticLogsOutput.textContent = "";
      return;
    }
    const result = await chrome.runtime
      .sendMessage({ type: YTT.Messages.GET_DIAGNOSTIC_LOGS, tabId })
      .catch(() => null);
    if (!result?.ok) {
      diagnosticLogsStatus.textContent = locale.text("无法读取诊断日志");
      diagnosticLogsStatus.classList.add("is-error");
      return;
    }
    diagnosticLogsStatus.classList.remove("is-error");
    const logs = Array.isArray(result.logs) ? result.logs : [];
    diagnosticLogsStatus.textContent = logs.length
      ? locale.text("共 {0} 条日志", String(logs.length))
      : locale.text("暂无诊断日志");
    diagnosticLogsOutput.textContent = logs.map((entry) => JSON.stringify(entry)).join("\n");
  }

  refreshDiagnosticLogs.addEventListener("click", () => void loadDiagnosticLogs());
  diagnosticTabSelect.addEventListener("change", () => void loadDiagnosticLogs());
  clearDiagnosticLogs.addEventListener("click", async () => {
    const tabId = Number(diagnosticTabSelect.value);
    if (!Number.isInteger(tabId) || tabId <= 0) {
      return;
    }
    const result = await chrome.runtime
      .sendMessage({ type: YTT.Messages.CLEAR_DIAGNOSTIC_LOGS, tabId })
      .catch(() => null);
    if (result?.ok) {
      diagnosticLogsOutput.textContent = "";
      diagnosticLogsStatus.textContent = locale.text("日志已清空");
      diagnosticLogsStatus.classList.remove("is-error");
    } else {
      diagnosticLogsStatus.textContent = locale.text("清空日志失败");
      diagnosticLogsStatus.classList.add("is-error");
    }
  });

  const languagePacksError = document.getElementById("chromeLanguagePacksError");
  const languagePacksErrorText = "当前 Chrome 无法打开本地语言包管理页面。";
  document.getElementById("openChromeLanguagePacks").addEventListener("click", async function () {
    languagePacksError.hidden = true;
    try {
      await chrome.tabs.create({ url: "chrome://on-device-translation-internals" });
    } catch {
      languagePacksError.textContent = locale.text(languagePacksErrorText);
      languagePacksError.hidden = false;
    }
  });

  const dangerDialog = document.getElementById("resetSettingsDialog");
  const dangerTitle = document.getElementById("resetSettingsDialogTitle");
  const dangerDescription = document.getElementById("resetSettingsDescription");
  const dangerPreserved = document.getElementById("resetSettingsPreserved");
  const cancelDanger = document.getElementById("cancelResetSettings");
  const confirmDanger = document.getElementById("confirmResetSettings");
  let pendingDanger;
  let dangerRunning = false;

  function renderDangerousAction() {
    if (!pendingDanger) {
      return;
    }
    const { copy } = pendingDanger;
    dangerTitle.textContent = locale.text(copy.title);
    dangerDescription.textContent = locale.text(copy.description, ...(copy.values || []));
    dangerPreserved.textContent = copy.preserved ? locale.text(copy.preserved) : "";
    dangerPreserved.hidden = !copy.preserved;
    confirmDanger.textContent = locale.text(copy.confirm);
  }

  function openDangerousAction(trigger, copy, run, focusFallback) {
    if (pendingDanger || dangerRunning || trigger.disabled) {
      return;
    }
    pendingDanger = { trigger, copy, run, focusFallback };
    renderDangerousAction();
    trigger.focus({ preventScroll: true });
    dangerDialog.showModal();
    cancelDanger.focus();
  }

  function bindDangerousAction(trigger, copy, run) {
    trigger.addEventListener("click", () => openDangerousAction(trigger, copy, run));
  }

  function closeDangerousAction() {
    const { trigger, focusFallback } = pendingDanger || {};
    pendingDanger = undefined;
    dangerDialog.close();
    dangerTitle.textContent = "";
    dangerDescription.textContent = "";
    dangerPreserved.textContent = "";
    confirmDanger.textContent = "";
    const focusTarget = trigger?.isConnected ? trigger : focusFallback;
    focusTarget?.focus({ preventScroll: true });
  }

  const externalLibrary = YTT.ExternalSubtitleLibrary.mount({
    toggle: document.getElementById("externalLibraryToggle"),
    region: document.getElementById("externalLibrary"),
    status: document.getElementById("externalLibraryStatus"),
    list: document.getElementById("externalLibraryList"),
    retry: document.getElementById("externalLibraryRetry"),
    text: (...args) => locale.text(...args),
    request: sendCacheMessage,
    timeout: cacheRequestTimeout,
    confirm: openDangerousAction,
    onDelete: () => void refreshUsage()
  });
  locale.onChange(externalLibrary.render);

  locale.onChange(renderDangerousAction);
  cancelDanger.addEventListener("click", closeDangerousAction);
  dangerDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (!dangerRunning) {
      closeDangerousAction();
    }
  });
  confirmDanger.addEventListener("click", async () => {
    if (dangerRunning || !dangerDialog.open || !pendingDanger) {
      return;
    }
    dangerRunning = true;
    confirmDanger.disabled = true;
    cancelDanger.disabled = true;
    try {
      await pendingDanger.run();
    } finally {
      closeDangerousAction();
      dangerRunning = false;
      confirmDanger.disabled = false;
      cancelDanger.disabled = false;
    }
  });

  const openReset = document.getElementById("openResetSettings");
  bindDangerousAction(
    openReset,
    {
      title: "恢复默认设置？",
      description: "翻译设置、字幕样式及其他个性化偏好将恢复为默认值。",
      preserved: "API Key、翻译缓存、缓存管理设置及已导入的数据将保留。",
      confirm: "恢复默认设置"
    },
    async () => {
      try {
        const result = await chrome.runtime.sendMessage({
          type: YTT.Messages.RESET_DEFAULT_SETTINGS
        });
        await refreshStoredSettings();
        const message = result?.ok
          ? "已恢复默认设置"
          : ({
              failed: "恢复设置失败，请重试。",
              partial: "部分设置未能恢复，请重试。"
            }[result?.outcome] ?? "无法确认恢复结果，请重试。");
        showError(message);
      } catch {
        await refreshStoredSettings().catch(() => {});
        showError("无法确认恢复结果，请重试。");
      } finally {
        feedback.scrollIntoView({ block: "nearest" });
      }
    }
  );

  function showError(message) {
    settingsError = message;
    feedback.classList.toggle("is-error", message !== "已恢复默认设置");
    feedback.textContent = locale.text(settingsError);
  }

  locale.onChange(function (language) {
    uiLanguage.value = language;
    for (const option of uiThemeSelect.options) {
      option.textContent = locale.text(UI_THEME_LABELS[option.value]);
    }
    pageTitle.textContent = locale.text(NAV_TITLES[activeView] || "通用");
    navMenuCurrent.textContent = locale.text(NAV_TITLES[SUBPAGE_PARENTS[activeView] || activeView]);
    for (const button of navButtons) {
      button.title = locale.text(NAV_TITLES[button.dataset.nav]);
    }
    for (const option of liveChatAutoInterval.options) {
      const seconds = new Intl.NumberFormat(language).format(Number(option.value) / 1000);
      option.textContent = locale.text("{seconds} 秒").replace("{seconds}", seconds);
    }
    for (const group of model.querySelectorAll("optgroup")) {
      if (group.dataset.localizeLabel === "1") {
        group.label = locale.text(group.dataset.labelKey);
      }
    }
    for (const select of [model, commentComposerModel, liveChatReceiveModel]) {
      for (const option of select.options) {
        if (option.value === constants.CHROME_LOCAL_MODEL_ID) {
          option.textContent = locale.text("Chrome 本地翻译");
        }
        if (option.value === constants.FOLLOW_GLOBAL_MODEL_ID) {
          option.textContent = locale.text("跟随全局设置");
        }
        if (option.hasAttribute("data-legacy-model")) {
          renderReservedModelLabel(option);
        }
        const def = constants.getModelDefinition(option.dataset?.modelId);
        if (def && select === model && def.id !== constants.CHROME_LOCAL_MODEL_ID) {
          option.textContent = constants.isGlobalEngineSelectable(def.id)
            ? def.displayName
            : def.displayName + " (" + locale.text("暂不可用") + ")";
        }
      }
    }
    apiKey.placeholder = locale.text("请输入 API Key");
    geminiKeyInput.placeholder = locale.text("请输入 API Key");
    saveGeminiKey.textContent = locale.text("保存");
    deleteGeminiKey.textContent = locale.text("删除");
    getGeminiApiKeyLink.textContent = locale.text("获取 API Key ↗");
    testGeminiConnection.textContent = locale.text("检查连接");
    testGeminiGeneration.textContent = locale.text("测试生成");
    geminiPrivacyHint.textContent = locale.text(
      "Gemini 翻译会将必要文本发送至 Google 服务器处理，并按您的 API 账户产生费用。"
    );
    renderKey();
    renderGeminiKey();
    renderModel();
    renderLiveChatEngine();
    renderComposerPromptAvailability();
    showError(settingsError);
    if (resetPositionStatusText) {
      resetButtonPositionStatus.textContent = locale.text(resetPositionStatusText);
    }
    if (!languagePacksError.hidden) {
      languagePacksError.textContent = locale.text(languagePacksErrorText);
    }
    renderUsage();
  });

  async function savePreferences(values, revision = resetRevision) {
    try {
      const result = await writes.save(revision, values);
      if (result.ok && revision === resetRevision) {
        showError("");
      }
      return result.ok;
    } catch {
      if (revision === resetRevision) {
        showError("设置保存失败");
      }
      return false;
    }
  }

  function saveSetting(name, value, revision = resetRevision) {
    if (Object.hasOwn(constants.DEFAULT_CACHE_SETTINGS, name)) {
      return chrome.storage.local.set({ [name]: value }).then(
        () => showError(""),
        () => showError("设置保存失败")
      );
    }
    return savePreferences({ [name]: value }, revision);
  }

  [uiLanguage, model, target, commentBatch, hideNative, autoDim].forEach((control) => {
    control.addEventListener("change", function () {
      let value = control.value;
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
      if (control === model) {
        renderComposerPromptAvailability();
        renderLiveChatEngine();
      }
      saveSetting(control.id, value);
    });
  });

  commentComposerModel.addEventListener("change", () => {
    if (
      Array.from(commentComposerModel.options).some(
        (option) => option.value === commentComposerModel.value
      )
    ) {
      renderComposerPromptAvailability();
      saveSetting(commentComposerModel.id, commentComposerModel.value);
    }
  });

  function renderTitleControls() {
    if (!titleState.titleTranslateEnabled) {
      titleTranslateEnabled.checked = false;
      titleTranslateEnabled.indeterminate = false;
      titleTranslateStatus.hidden = true;
    } else if (titleState.titleTranslateMain !== titleState.titleTranslateSidebar) {
      titleTranslateEnabled.checked = false;
      titleTranslateEnabled.indeterminate = true;
      titleTranslateStatus.hidden = false;
    } else {
      titleTranslateEnabled.checked = titleState.titleTranslateMain;
      titleTranslateEnabled.indeterminate = false;
      titleTranslateStatus.hidden = true;
    }
  }

  titleTranslateEnabled.addEventListener("change", () => {
    const next = titleTranslateEnabled.checked === true;
    titleTranslateEnabled.indeterminate = false;
    titleState.titleTranslateEnabled = next;
    titleState.titleTranslateMain = next;
    titleState.titleTranslateSidebar = next;
    renderTitleControls();
    void savePreferences({
      titleTranslateEnabled: next,
      titleTranslateMain: next,
      titleTranslateSidebar: next
    });
  });

  function renderComposerVisibility() {
    commentComposerLanguageRow.hidden = !commentComposerEnabled.checked;
    chatComposerLanguageRow.hidden = !chatComposerEnabled.checked;
  }

  commentComposerEnabled.addEventListener("change", () => {
    const next = commentComposerEnabled.checked === true;
    renderComposerVisibility();
    void saveSetting("commentComposerEnabled", next);
  });

  chatComposerEnabled.addEventListener("change", () => {
    const next = chatComposerEnabled.checked === true;
    renderComposerVisibility();
    void saveSetting("chatComposerEnabled", next);
  });

  function flushComposerPrompt() {
    const edit = composerPromptEdit;
    if (!edit || edit.revision !== resetRevision) {
      return;
    }
    if (!edit.promise) {
      edit.promise = writes
        .guarded(edit.revision, async () => {
          const stored = await chrome.storage.local.get({
            composerCustomPrompt: defaults.composerCustomPrompt
          });
          const current = constants.normalizeComposerCustomPrompt(stored.composerCustomPrompt);
          // 较新的输入可以在等待设置锁或读取存储时替换这一笔编辑。
          if (composerPromptEdit === edit && current !== edit.value) {
            await chrome.storage.local.set({ composerCustomPrompt: edit.value });
          }
        })
        .then((result) => {
          if (composerPromptEdit === edit) {
            composerPromptEdit = undefined;
            if (!result?.stale) {
              storedComposerPrompt = edit.value;
              showError("");
            }
          }
          return true;
        })
        .catch(() => {
          edit.promise = undefined;
          if (composerPromptEdit === edit) {
            showError("设置保存失败");
            return false;
          }
          return true;
        });
    }
    return edit.promise;
  }

  function recordComposerPromptEdit() {
    const value = constants.normalizeComposerCustomPrompt(composerCustomPromptInput.value);
    if (!composerPromptEdit || composerPromptEdit.value !== value) {
      composerPromptEdit = { value, revision: resetRevision };
    }
    void flushComposerPrompt();
  }

  function commitComposerPromptField() {
    if (composerPromptCompositionRevision === undefined) {
      composerCustomPromptInput.value = composerPromptEdit?.value ?? storedComposerPrompt;
    }
    void flushComposerPrompt();
  }

  composerCustomPromptInput.maxLength = constants.COMPOSER_CUSTOM_PROMPT_LIMIT;
  composerCustomPromptInput.addEventListener("compositionstart", () => {
    composerPromptCompositionRevision = resetRevision;
  });
  composerCustomPromptInput.addEventListener("compositionend", () => {
    const revision = composerPromptCompositionRevision;
    composerPromptCompositionRevision = undefined;
    if (revision === resetRevision) {
      recordComposerPromptEdit();
    } else {
      composerCustomPromptInput.value = storedComposerPrompt;
    }
  });
  composerCustomPromptInput.addEventListener("input", (event) => {
    if (!event.isComposing && composerPromptCompositionRevision === undefined) {
      recordComposerPromptEdit();
    }
  });
  composerCustomPromptInput.addEventListener("change", commitComposerPromptField);
  composerCustomPromptInput.addEventListener("blur", commitComposerPromptField);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      void flushComposerPrompt();
    }
  });
  window.addEventListener("pagehide", () => {
    void flushComposerPrompt();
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
        } catch {
          if (current === revision && generation === resetRevision) {
            showError("设置保存失败");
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
        } catch {
          if (current === revision && generation === resetRevision) {
            pendingDisplays.delete(name);
            showError("设置读取失败");
          }
        }
      });
    });
  }

  apiKey.addEventListener("input", renderKey);
  apiKey.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      changeKey();
    }
  });
  saveKey.addEventListener("click", () => changeKey());
  bindDangerousAction(
    deleteKey,
    {
      title: "删除 DeepSeek API Key？",
      description: "需要重新配置 API Key 才能继续使用 DeepSeek 翻译。",
      confirm: "删除"
    },
    () => changeKey(true)
  );
  testDeepSeekConnection.addEventListener("click", () => runDeepSeekConnectionTest());

  geminiKeyInput.addEventListener("input", renderGeminiKey);
  geminiKeyInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      changeGeminiKey();
    }
  });
  saveGeminiKey.addEventListener("click", () => changeGeminiKey());
  bindDangerousAction(
    deleteGeminiKey,
    {
      title: "删除 Gemini API Key？",
      description: "需要重新配置 API Key 才能继续使用 Gemini 翻译。",
      confirm: "删除"
    },
    () => changeGeminiKey(true)
  );
  testGeminiConnection.addEventListener("click", () => runGeminiTest(false));
  testGeminiGeneration.addEventListener("click", () => runGeminiTest(true));

  function renderSettings(changes) {
    if (changes.uiTheme) {
      renderUiTheme(changes.uiTheme.newValue);
    }
    if (changes.settingsWideLayout) {
      renderSettingsLayout(changes.settingsWideLayout.newValue);
    }
    if (changes.modelId) {
      selectGlobalModel(changes.modelId.newValue);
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
      commentComposerModel.value = constants.composerModelSelection(
        changes.commentComposerModelId.newValue
      );
    }
    if (changes.modelId || changes.commentComposerModelId) {
      renderComposerPromptAvailability();
    }
    if (changes.targetLanguage) {
      const code = changes.targetLanguage.newValue;
      target.value = constants.TARGET_LANGUAGES.includes(code) ? code : defaults.targetLanguage;
    }
    if (changes.commentComposerTargetLanguage) {
      const code = changes.commentComposerTargetLanguage.newValue;
      commentComposerTarget.value = constants.TARGET_LANGUAGES.includes(code)
        ? code
        : defaults.commentComposerTargetLanguage;
    }
    if (changes.chatComposerTargetLanguage) {
      const code = changes.chatComposerTargetLanguage.newValue;
      chatComposerTarget.value = constants.TARGET_LANGUAGES.includes(code)
        ? code
        : defaults.chatComposerTargetLanguage;
    }
    if (changes.commentComposerEnabled) {
      commentComposerEnabled.checked = changes.commentComposerEnabled.newValue !== false;
      renderComposerVisibility();
    }
    if (changes.chatComposerEnabled) {
      chatComposerEnabled.checked = changes.chatComposerEnabled.newValue !== false;
      renderComposerVisibility();
    }
    if (changes.composerCustomPrompt || changes[writes.revisionKey]) {
      if (changes.composerCustomPrompt) {
        storedComposerPrompt = constants.normalizeComposerCustomPrompt(
          changes.composerCustomPrompt.newValue
        );
      }
      if (
        composerPromptCompositionRevision === undefined &&
        !composerPromptEdit &&
        (changes[writes.revisionKey] || document.activeElement !== composerCustomPromptInput)
      ) {
        composerCustomPromptInput.value = storedComposerPrompt;
      }
    }
    let titleUpdated = false;
    for (const key of ["titleTranslateEnabled", "titleTranslateMain", "titleTranslateSidebar"]) {
      if (changes[key]) {
        titleState[key] =
          typeof changes[key].newValue === "boolean" ? changes[key].newValue : defaults[key];
        titleUpdated = true;
      }
    }
    if (titleUpdated) {
      renderTitleControls();
    }
    if (changes.commentBatchSize) {
      const size = changes.commentBatchSize.newValue;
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
    settingSwitches.forEach((control) => {
      if (changes[control.id]) {
        const value = changes[control.id].newValue;
        control.checked = typeof value === "boolean" ? value : defaults[control.id];
      }
    });
    if (changes.postBatchSize) {
      const size = changes.postBatchSize.newValue;
      postBatch.value = constants.POST_BATCH_SIZES.includes(size) ? size : defaults.postBatchSize;
    }
    if (changes.titleBatchSize) {
      const titleSize = changes.titleBatchSize.newValue;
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
    renderCacheControls();
    renderUsage();
  }

  function createSubtitleGroup(titleText, contentNode, headerAction) {
    const group = document.createElement("div");
    group.className = "section-group";
    const headerRow = document.createElement("div");
    headerRow.className = "group-header-row";
    let heading;
    if (titleText instanceof HTMLElement) {
      heading = titleText;
      heading.className = "group-title";
    } else {
      heading = document.createElement("h2");
      heading.className = "group-title";
      heading.textContent = titleText;
    }
    headerRow.append(heading);
    if (headerAction) {
      headerRow.append(headerAction);
    }
    const card = document.createElement("div");
    card.className = "setting-card";
    if (contentNode) {
      card.append(contentNode);
    }
    group.append(headerRow, card);
    return group;
  }

  function confirmCustomFontRemoval({ trigger, name, remove, focusFallback }) {
    openDangerousAction(
      trigger,
      {
        title: "删除此字体？",
        description: "将删除「{0}」。若字幕正在使用此字体，将恢复默认字体。",
        values: [name],
        confirm: "删除"
      },
      remove,
      focusFallback
    );
  }

  async function loadPanel() {
    const response = await fetch("../panel/panel.html");
    if (!response.ok) {
      throw new Error("Panel markup unavailable");
    }
    const source = new DOMParser().parseFromString(await response.text(), "text/html");
    const sharedGroup = (name) => source.querySelector(`[data-ytt-shared-group="${name}"]`);
    const copySlot = (group, slot) =>
      document.importNode(group.querySelector(`[data-ytt-shared-slot="${slot}"]`), true);
    const copyReset = (group) => {
      const button = copySlot(group, "reset");
      button.classList.add("btn-secondary", "btn-compact");
      return button;
    };
    const core = document.importNode(sharedGroup("core"), true);
    core.classList.add("menu-list");
    const position = sharedGroup("position");
    const appearance = sharedGroup("appearance");
    const appearanceContent = document.createElement("div");
    appearanceContent.className = "appearance-settings";
    const appearanceOptions = copySlot(appearance, "appearance-options");
    appearanceOptions.id = "appearanceSettings";
    const fontManagerMarkup = document
      .getElementById("yttFontManagerTemplate")
      .content.cloneNode(true);
    const fontManagerView = {
      toggle: fontManagerMarkup.querySelector("#yttFontManagerToggle"),
      region: fontManagerMarkup.querySelector("#ytt-font-manager")
    };
    const fontPicker = appearanceOptions.querySelector('[data-ytt-shared-slot="font-picker"]');
    fontPicker.querySelector("legend").append(fontManagerView.toggle);
    fontPicker.after(fontManagerMarkup);
    const preview = document.getElementById("yttLivePreviewTemplate").content.cloneNode(true);
    const appearancePreview = YTT.SubtitleAppearancePreview.mount(preview);
    appearanceContent.append(preview, appearanceOptions);
    subtitleMount.append(
      createSubtitleGroup("基本设置", core),
      createSubtitleGroup("字幕位置", copySlot(position, "content"), copyReset(position)),
      createSubtitleGroup("字幕外观", appearanceContent, copyReset(appearance))
    );
    subtitlePanelHandle = YTT.initializeSubtitlePanel({
      root: subtitleMount,
      settingsPage: true,
      showSettingsError: showError,
      confirmCustomFontRemoval,
      appearancePreview,
      fontManagerView
    });
  }

  const theme = matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const resolved =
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
    } catch {
      showError("设置读取失败");
    }
    await locale.initialize();
    let changes = {};
    chrome.storage.onChanged.addListener((updates, area) => {
      if (area === "local") {
        if (Object.keys(updates).some((key) => Object.hasOwn(defaults, key))) {
          storageChanges += 1;
        }
        if (updates[writes.revisionKey]) {
          resetRevision = updates[writes.revisionKey].newValue;
          composerPromptEdit = undefined;
          pendingDisplays.clear();
          void refreshStoredSettings().catch(() => showError("设置读取失败"));
        }
        if (changes) {
          for (const setting of Object.keys(defaults)) {
            if (Object.hasOwn(updates, setting)) {
              changes[setting] = updates[setting];
            }
          }
        }
        renderSettings(updates);
        if (Object.keys(constants.DEFAULT_CACHE_SETTINGS).some((key) => key in updates)) {
          usageRevision += 1;
          void refreshUsage();
        }
      }
    });
    const stored = await chrome.storage.local.get(defaults);
    Object.entries(stored).forEach(([key, value]) => {
      changes[key] ??= { newValue: value };
    });
    resetRevision = changes[writes.revisionKey]?.newValue ?? resetRevision;
    renderSettings(changes);
    changes = null;
    [
      uiLanguage,
      uiThemeSelect,
      settingsWideLayout,
      model,
      commentComposerModel,
      target,
      commentComposerTarget,
      chatComposerTarget,
      commentComposerEnabled,
      chatComposerEnabled,
      titleTranslateEnabled,
      liveChatAutoInterval,
      liveChatReceiveModel,
      commentBatch,
      commentDisplay,
      postDisplay,
      postBatch,
      hideNative,
      autoDim,
      resetButtonPosition,
      openReset,
      ...settingSwitches,
      titleBatch,
      ...cacheControls,
      ...cacheStrategies,
      clearAllCache,
      deleteAllExternal
    ]
      .filter(Boolean)
      .forEach((control) => {
        control.disabled = false;
      });
    renderComposerPromptAvailability();
    renderCacheControls();
    refreshKey();
    refreshGeminiKey();
    window.addEventListener("focus", refreshKey);
    window.addEventListener("focus", refreshGeminiKey);
    const usageLifecycle = new AbortController();
    const listenerOptions = { signal: usageLifecycle.signal };
    document.addEventListener("visibilitychange", syncUsagePolling, listenerOptions);
    window.addEventListener("pageshow", syncUsagePolling, listenerOptions);
    window.addEventListener(
      "pagehide",
      (event) => {
        stopUsagePolling();
        if (!event.persisted) {
          usageLifecycle.abort();
        }
      },
      listenerOptions
    );
    showView("general");
  }

  initialize().catch(() => {
    showError("设置读取失败");
  });
})();
