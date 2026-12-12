"use strict";

var subtitlePanelInstances = new WeakMap();

YTT.initializeSubtitlePanel = function ({
  root = document,
  settingsPage = false,
  showSettingsError,
  confirmCustomFontRemoval,
  appearancePreview,
  fontManagerView
} = {}) {
  var queryRoot = root;
  var current = subtitlePanelInstances.get(queryRoot);
  if (current) {
    return current;
  }
  var lifecycle = new AbortController();
  var signal = lifecycle.signal;
  function listen(target, type, listener, options) {
    target?.addEventListener(type, listener, { ...options, signal });
  }
  function onLanguageChange(listener) {
    signal.addEventListener("abort", YTT.UILanguage.onChange(listener), { once: true });
  }
  var elements = {};
  [
    "enabled",
    "tokenSaving",
    "bilingual",
    "statusDot",
    "pageStatus",
    "statusProgress",
    "retrySession",
    "exportTranslated",
    "exportOriginal",
    "keyHint",
    "openSettings",
    "partialDialog",
    "dialogProgress",
    "exportPartial",
    "exportFull",
    "cancelExport",
    "appearanceSettings",
    "captionShadow",
    "captionSize",
    "sizeValue",
    "subtitlePreview",
    "resetAppearance",
    "mainPanelView",
    "positionPanelView",
    "stylePanelView",
    "openStylePage",
    "openPositionPage",
    "styleBack",
    "positionBack",
    "styleSummary",
    "positionSummary",
    "openSourcePage",
    "sourceSummary",
    "sourcePanelView",
    "sourceBack",
    "youtubeTrackHeader",
    "youtubeTrackList",
    "youtubeTrackLoading",
    "youtubeTrackError",
    "retrySourceTracks",
    "youtubeTrackEmpty",
    "sourceActionError",
    "openExternalSubtitlePage",
    "externalSubtitlePanelView",
    "externalSubtitleBack",
    "externalEmptyState",
    "chooseExternalSubtitle",
    "externalLoadedState",
    "externalFileName",
    "replaceExternalSubtitle",
    "externalOffsetValue",
    "resetExternalOffset",
    "removeExternalSubtitle",
    "externalPendingNotice",
    "externalSourceFileBadge",
    "externalSourceCheck",
    "externalFileInput",
    "externalCueCount",
    "useExternalSubtitle",
    "externalConfirmBox",
    "cancelRemoveExternal",
    "confirmRemoveExternal"
  ].forEach(function (id) {
    elements[id] = queryRoot.querySelector("#" + id);
  });
  var panelRoot = queryRoot.classList?.contains("panel")
    ? queryRoot
    : queryRoot.querySelector(".panel");
  var writes = YTT.SettingsWrites,
    resetRevision = 0,
    prefs = YTT.SubtitleAppearance,
    appearance = prefs.defaults,
    appearanceRevision = 0,
    appearancePending = false;
  var previewCaptions = settingsPage ? queryRoot.querySelector("#previewCaptions") : null;
  var fontGroup = queryRoot.querySelector(".ytt-font-choice");
  var fontSegments = fontGroup?.querySelector(".ytt-font-segments");
  var installedFonts = [];
  var fontRevision = 0;
  var previewLoader =
    previewCaptions &&
    YTT.SubtitleFonts?.createLoader(async function (id) {
      return (await YTT.SubtitleFontStore.blob(id))?.arrayBuffer();
    }, paintPreview);
  var fontManager =
    settingsPage &&
    fontGroup &&
    YTT.SubtitleFontManager?.mount(
      fontSegments,
      fontGroup.querySelector("legend"),
      refreshFonts,
      confirmCustomFontRemoval,
      fontManagerView
    );

  function renderFonts() {
    if (!fontSegments || !YTT.SubtitleFonts) {
      return;
    }
    fontSegments.querySelectorAll("[data-ytt-managed-font]").forEach(function (label) {
      label.remove();
    });
    var official = YTT.SubtitleFonts.official;
    var ordered = official
      .flatMap(function (entry) {
        return installedFonts.some(function (item) {
          return item.id === entry.id;
        })
          ? [{ id: entry.id, name: t(entry.label) }]
          : [];
      })
      .concat(
        installedFonts
          .filter(function (entry) {
            return entry.name != null;
          })
          .sort(function (first, second) {
            return first.order - second.order;
          })
      );
    ordered.forEach(function (entry) {
      var label = document.createElement("label");
      label.dataset.yttManagedFont = "";
      label.title = entry.name;
      var radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "font";
      radio.value = entry.id;
      var text = document.createElement("span");
      text.textContent = entry.name;
      label.append(radio, text);
      fontSegments.append(label);
    });
    renderFontSelection();
  }

  function renderFontSelection() {
    var displayed =
      YTT.SubtitleFonts?.isManaged(appearance.font) &&
      !installedFonts.some(function (entry) {
        return entry.id === appearance.font;
      })
        ? prefs.defaults.font
        : appearance.font;
    fontSegments?.querySelectorAll("input").forEach(function (radio) {
      radio.checked = radio.value === displayed;
    });
    previewLoader?.select(displayed);
    appearancePreview?.update(appearance, displayed);
  }

  async function refreshFonts() {
    if (!fontSegments || !YTT.SubtitleFonts) {
      return;
    }
    var revision = ++fontRevision;
    var entries;
    try {
      if (settingsPage) {
        entries = await YTT.SubtitleFontStore.list();
      } else {
        var result = await chrome.runtime.sendMessage({
          type: YTT.Messages.GET_SUBTITLE_FONT_CHOICES
        });
        entries = result?.ok ? result.entries : [];
      }
    } catch (error) {
      entries = [];
    }
    if (!signal.aborted && revision === fontRevision) {
      installedFonts = entries;
      renderFonts();
      fontManager?.update(entries);
      paintPreview();
    }
  }

  listen(fontSegments, "change", function (event) {
    if (event.target.name === "font" && event.target.checked) {
      changeAppearance({ font: event.target.value });
    }
  });
  if (fontSegments) {
    onLanguageChange(function () {
      renderFonts();
      fontManager?.languageChanged();
    });
    listen(window, "focus", refreshFonts);
    listen(elements.openStylePage, "click", refreshFonts);
  }

  var positionSliders = ["positionX", "positionY"].map(function (key) {
    return {
      key: key,
      input: queryRoot.querySelector("#" + key),
      number: queryRoot.querySelector("#" + key + "Value")
    };
  });
  var resetPosition = queryRoot.querySelector("#resetPosition"),
    positionPatch = null,
    positionTimer = null;
  var coreDefaults = YTT.Constants.normalizeCoreSubtitleSettings();
  var panelVisible = false,
    layoutSession = 0,
    polling = null,
    statusRequest = 0,
    acceptedStatus = null,
    actionNotice = null,
    noticeTimer = null,
    statusDisconnected = false,
    partialProgress = null,
    exportBusy = false,
    keyRequest = 0,
    runtimeModelId = YTT.Constants.CHROME_LOCAL_MODEL_ID,
    runtimeTargetLanguage = YTT.Constants.TARGET_LANGUAGE,
    localPackDownloads = new Map();
  var hostOrigin = "https://www.youtube.com";
  var t = YTT.UILanguage.text;
  var tab = settingsPage
    ? null
    : chrome.runtime.sendMessage({ type: YTT.Messages.GET_PANEL_TAB }).catch(function () {
        return null;
      });
  var labels = {
    IDLE: "panel.youtubeVideoDetected",
    WAITING_FOR_PLAYER: "panel.waitingForThePlayer",
    WAITING_FOR_CAPTIONS: "panel.readingSubtitles",
    CAPTIONS_READY: "panel.subtitlesReady",
    TRANSLATING: "common.status.translating",
    ACTIVE: "common.status.translationComplete",
    RETRYING: "common.status.retrying",
    STOPPED: "common.status.translationStopped",
    ERROR: "common.status.translationFailed"
  };
  var errors = {
    EMPTY_API_KEY: "subtitle.apiKeyIsMissing",
    INVALID_API_KEY: "composer.invalidApiKey",
    RATE_LIMITED: "liveChat.receive.tooManyRequests",
    NETWORK_ERROR: "composer.networkUnavailable",
    TRANSLATION_TIMEOUT: "subtitle.requestTimedOut",
    SERVICE_UNAVAILABLE: "subtitle.cloudServiceUnavailable",
    TRANSLATION_INCOMPLETE: "panel.someSubtitlesFailedTranslateYou",
    YOUTUBE_CAPTIONS_DISABLED: "panel.waitingYoutubeCaptionsEnabled",
    PLAYER_NOT_READY: "panel.couldNotConnectYoutubePlayer",
    MODEL_UNAVAILABLE: "subtitle.notYetAvailable",
    STALE_SESSION: "panel.theSubtitleSessionChangedExport"
  };

  function showActionNotice(message, error, action) {
    if (signal.aborted) {
      return;
    }
    clearTimeout(noticeTimer);
    actionNotice = {
      message: message,
      error: error,
      action: action,
      generation: acceptedStatus?.generation
    };
    if (!error) {
      noticeTimer = setTimeout(clearActionNotice, 2000);
    }
    paintStatusLine();
  }

  function clearActionNotice() {
    clearTimeout(noticeTimer);
    actionNotice = null;
    paintStatusLine();
  }

  function reportSettingsError(message) {
    if (signal.aborted) {
      return;
    }
    if (settingsPage) {
      showSettingsError(message);
    } else {
      showActionNotice(message, true, "settings");
    }
  }

  async function sendToPage(message) {
    var host = await tab;
    if (signal.aborted || !host || !host.ok) {
      return null;
    }
    try {
      var result = await chrome.tabs.sendMessage(host.tabId, message);
      return signal.aborted ? null : result;
    } catch (error) {
      return null;
    }
  }
  function post(type, data) {
    window.parent.postMessage(
      Object.assign(
        {
          namespace: "YST_SETTINGS_PANEL",
          type: type
        },
        data
      ),
      hostOrigin
    );
  }
  function renderCore(values) {
    var normalized = YTT.Constants.normalizeCoreSubtitleSettings(values);
    Object.keys(coreDefaults).forEach(function (key) {
      elements[key].checked = normalized[key];
    });
  }
  function paintPreview() {
    if (signal.aborted) {
      return;
    }
    var preview = elements.subtitlePreview;
    if (!preview || !previewCaptions) {
      return;
    }
    preview.dataset.scene = appearance.scene;
    var margins = prefs.previewPositionMargins;
    previewCaptions.style.maxWidth = (1 - 2 * margins.positionX) * 100 + "%";
    // Fit the same caption treatment into a small simulated video frame.
    var scale = Math.min(1, (preview.clientWidth || 350) / 545);
    previewCaptions.querySelectorAll("[lang]").forEach(function (caption) {
      var effective = previewLoader ? previewLoader.appearance(appearance) : appearance;
      var style = prefs.style(effective, caption.lang.split("-")[0]);
      style.fontSize = Math.max(11, appearance.size * scale) + "px";
      Object.assign(caption.style, style);
    });
    if (preview.clientWidth && preview.clientHeight) {
      var x =
        prefs.positionOffset(
          appearance.positionX,
          preview.clientWidth,
          preview.clientWidth * margins.positionX,
          previewCaptions.offsetWidth
        ) - previewCaptions.offsetLeft;
      var y =
        prefs.positionOffset(
          appearance.positionY,
          preview.clientHeight,
          preview.clientHeight * margins.positionY,
          previewCaptions.offsetHeight
        ) - previewCaptions.offsetTop;
      previewCaptions.style.translate = x + "px " + y + "px";
    } else {
      previewCaptions.style.translate = "";
    }
  }
  var radios = Array.from(
    (panelRoot || queryRoot).querySelectorAll(".segments input:not([name=font])")
  );
  radios.forEach(function (radio) {
    if (radio.name === "color") {
      radio.nextElementSibling.style.setProperty("--swatch", prefs.colors[radio.value]);
    }
    listen(radio, "change", function () {
      if (radio.checked) {
        changeAppearance({
          [radio.name]: radio.name === "weight" ? Number(radio.value) : radio.value
        });
      }
    });
  });
  function formatPosition(value) {
    return String(Math.round(value * 10) / 10 || 0);
  }
  function renderSummaries() {
    if (settingsPage) {
      return;
    }
    var isDefaultAppearance =
      appearance.font === prefs.defaults.font &&
      appearance.size === prefs.defaults.size &&
      appearance.weight === prefs.defaults.weight &&
      appearance.outline === prefs.defaults.outline &&
      appearance.box === prefs.defaults.box &&
      appearance.color === prefs.defaults.color &&
      appearance.shadow === prefs.defaults.shadow;
    elements.styleSummary.textContent = t(isDefaultAppearance ? "common.value.default" : "common.value.custom");
    var isDefaultPosition =
      appearance.positionX === prefs.defaults.positionX &&
      appearance.positionY === prefs.defaults.positionY;
    elements.positionSummary.textContent = isDefaultPosition
      ? t("common.value.default")
      : formatPosition(appearance.positionX) + "%, " + formatPosition(appearance.positionY) + "%";
  }
  function renderAppearance() {
    elements.captionShadow.checked = appearance.shadow;
    elements.captionSize.value = appearance.size;
    elements.sizeValue.value = appearance.size + "px";
    positionSliders.forEach(function (slider) {
      var percent = appearance[slider.key];
      var formatted = formatPosition(percent);
      slider.input.value = String(percent);
      if (document.activeElement !== slider.number) {
        slider.number.value = formatted;
      }
      slider.input.setAttribute("aria-valuetext", formatted + "%");
    });
    radios.forEach(function (radio) {
      radio.checked = radio.value === String(appearance[radio.name]);
    });
    renderFontSelection();
    renderSummaries();
    if (settingsPage && elements.subtitlePreview && previewCaptions) {
      paintPreview();
    }
  }
  async function changeAppearance(patch, generation = resetRevision) {
    if (signal.aborted || generation !== resetRevision) {
      return;
    }
    var revision = ++appearanceRevision;
    appearancePending = true;
    appearance = prefs.normalize(Object.assign({}, appearance, patch));
    renderAppearance();
    try {
      var result = await chrome.runtime.sendMessage({
        type: YTT.Messages.UPDATE_SUBTITLE_APPEARANCE,
        patch: patch,
        resetRevision: generation
      });
      if (!result?.ok && !result?.stale && revision === appearanceRevision) {
        reportSettingsError("panel.couldNotSaveSubtitleAppearance");
      }
    } catch (error) {
      if (!signal.aborted && revision === appearanceRevision) {
        reportSettingsError("panel.couldNotSaveSubtitleAppearance");
      }
    } finally {
      if (!signal.aborted && revision === appearanceRevision) {
        appearancePending = false;
        refreshAppearance();
      }
    }
  }
  async function refreshAppearance() {
    var revision = appearanceRevision;
    try {
      var stored = await chrome.storage.local.get(prefs.key);
      if (
        !signal.aborted &&
        !appearancePending &&
        !positionPatch &&
        revision === appearanceRevision
      ) {
        appearance = prefs.normalize(stored[prefs.key]);
        renderAppearance();
      }
    } catch (error) {
      reportSettingsError("subtitle.couldNotLoadSettings");
    }
  }
  async function refreshKeyHint() {
    var request = ++keyRequest;
    var runtime = await chrome.runtime
      .sendMessage({ type: YTT.Messages.GET_RUNTIME_SETTINGS })
      .catch(function () {
        return null;
      });
    if (!signal.aborted && request === keyRequest && runtime && runtime.ok) {
      runtimeModelId = runtime.settings.modelId || YTT.Constants.CHROME_LOCAL_MODEL_ID;
      runtimeTargetLanguage = runtime.settings.targetLanguage || YTT.Constants.TARGET_LANGUAGE;
      elements.keyHint.hidden =
        runtime.settings.apiKeyConfigured ||
        runtime.settings.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID;
    }
  }
  const canonicalLocalLanguage = (code) => YTT.LocalTranslator.canonicalLanguage(code);
  const localLanguageCandidates = (code) => YTT.LocalTranslator.languageCandidates(code);
  function localTranslatorApi() {
    if (
      (typeof globalThis.Translator === "function" || typeof globalThis.Translator === "object") &&
      globalThis.Translator &&
      typeof globalThis.Translator.availability === "function" &&
      typeof globalThis.Translator.create === "function"
    ) {
      return globalThis.Translator;
    }
    if (
      typeof globalThis.ai?.translator?.availability === "function" &&
      typeof globalThis.ai?.translator?.create === "function"
    ) {
      return globalThis.ai.translator;
    }
    return null;
  }
  async function resumeLocalSubtitleAfterPackReady(expectedVideoId) {
    var status = await sendToPage({ type: YTT.Messages.GET_RUNTIME_STATUS });
    if (
      !status?.ok ||
      status.extensionEnabled !== true ||
      (expectedVideoId && status.videoId !== expectedVideoId)
    ) {
      return;
    }
    if (
      status.code === YTT.Messages.LOCAL_LANGUAGE_PACK_REQUIRED ||
      status.code === YTT.Messages.LOCAL_LANGUAGE_PACK_DOWNLOADING
    ) {
      await sendToPage({ type: YTT.Messages.RETRY_FAILED_SUBTITLES });
      if (panelVisible) {
        await refreshStatus();
      }
    }
  }
  function prepareLocalSubtitleLanguagePack(sourceLanguageHint) {
    if (
      settingsPage ||
      runtimeModelId !== YTT.Constants.CHROME_LOCAL_MODEL_ID ||
      globalThis.navigator?.userActivation?.isActive !== true
    ) {
      return null;
    }
    var api = localTranslatorApi();
    if (!api) {
      return null;
    }
    var source = canonicalLocalLanguage(
      sourceLanguageHint ||
        acceptedStatus?.sourceLanguage ||
        playerPanelController?.getSourceLanguage?.() ||
        ""
    );
    var target = canonicalLocalLanguage(
      runtimeTargetLanguage || acceptedStatus?.targetLanguage || YTT.Constants.TARGET_LANGUAGE
    );
    if (
      !source ||
      source === "und" ||
      !target ||
      source === target ||
      YTT.Utils.sourceMatchesTarget(source, target)
    ) {
      return null;
    }
    var pairKey = source + "->" + target;
    if (localPackDownloads.has(pairKey)) {
      return localPackDownloads.get(pairKey);
    }
    var expectedVideoId = acceptedStatus?.videoId || "";
    var sourceCandidates = localLanguageCandidates(source);
    var targetCandidates = localLanguageCandidates(target);
    // 在用户点击面板控件的同一激活周期内按 Chrome Translator API 规范准备语言包，避免跨上下文失效。
    var task = (async function () {
      var downloadablePair = null;
      for (var i = 0; i < sourceCandidates.length; i++) {
        for (var j = 0; j < targetCandidates.length; j++) {
          var src = sourceCandidates[i];
          var tgt = targetCandidates[j];
          if (!src || !tgt || src.toLowerCase() === tgt.toLowerCase()) {
            continue;
          }
          try {
            var raw = String((await api.availability({ sourceLanguage: src, targetLanguage: tgt })) || "")
              .trim()
              .toLowerCase();
            if (raw === "available" || raw === "readily" || raw === "downloading") {
              return { status: raw === "downloading" ? "downloading" : "available" };
            }
            if ((raw === "downloadable" || raw === "after-download") && !downloadablePair) {
              downloadablePair = [src, tgt];
            }
          } catch (error) {}
        }
      }
      if (!downloadablePair) {
        return { status: "unavailable" };
      }
      try {
        var instance = await api.create({
          sourceLanguage: downloadablePair[0],
          targetLanguage: downloadablePair[1]
        });
        try {
          instance?.destroy?.();
        } catch (error) {}
        await resumeLocalSubtitleAfterPackReady(expectedVideoId);
        return { status: "available" };
      } catch (error) {
        return { status: "error" };
      }
    })().finally(function () {
      if (localPackDownloads.get(pairKey) === task) {
        localPackDownloads.delete(pairKey);
      }
    });
    localPackDownloads.set(pairKey, task);
    return task;
  }
  var initialChanges = {};
  function storageChanged(changes, area) {
    if (area !== "local") {
      return;
    }
    if (YTT.SubtitleFonts?.revisionKey in changes) {
      refreshFonts();
    }
    if (initialChanges) {
      Object.keys(coreDefaults).forEach(function (key) {
        if (key in changes) {
          initialChanges[key] = changes[key].newValue;
        }
      });
      if (prefs.key in changes) {
        initialChanges[prefs.key] = changes[prefs.key].newValue;
      }
      if (writes.revisionKey in changes) {
        initialChanges[writes.revisionKey] = changes[writes.revisionKey].newValue;
      }
    }
    Object.keys(coreDefaults).forEach(function (key) {
      if (key in changes) {
        var normalized = YTT.Constants.normalizeCoreSubtitleSettings({
          [key]: changes[key].newValue
        });
        elements[key].checked = normalized[key];
      }
    });
    if (writes.revisionKey in changes) {
      resetRevision = changes[writes.revisionKey].newValue;
      ++appearanceRevision;
      appearancePending = false;
      clearTimeout(positionTimer);
      positionTimer = null;
      positionPatch = null;
      if (!(prefs.key in changes)) {
        void refreshAppearance();
      }
    }
    if (prefs.key in changes && !appearancePending && !positionPatch) {
      appearance = prefs.normalize(changes[prefs.key].newValue);
      renderAppearance();
    }
    if (("apiKey" in changes || "geminiApiKey" in changes || "modelId" in changes) && panelVisible) {
      refreshKeyHint();
    }
  }
  function statusIsNewer(next) {
    return (
      !acceptedStatus ||
      next.generation > acceptedStatus.generation ||
      (next.generation === acceptedStatus.generation &&
        next.lastUpdatedAt >= acceptedStatus.lastUpdatedAt)
    );
  }
  function statusError(value) {
    if (!value?.isWatchPage) {
      return "";
    }
    if (value.online === false) {
      return "composer.networkUnavailable";
    }
    if (value.state === "ERROR" && value.code === "PLAYER_NOT_READY") {
      return errors.PLAYER_NOT_READY;
    }
    if (value.youtubeCaptionsEnabled !== true && value.extensionEnabled === true) {
      return "";
    }
    const localError = YTT.Utils.localTranslationError(value.code);
    if (localError) {
      return localError;
    }
    if (value.state === "ERROR" && value.code !== "TRANSLATION_INCOMPLETE") {
      return errors[value.code] || (value.captionsAvailable ? "common.status.translationFailed" : "panel.couldNotReadYoutubeCaptions");
    }
    if (value.cueCount > 0 && value.failedCount >= value.cueCount) {
      return "common.status.translationFailed";
    }
    if (value.failedCount > 0 || value.code === "TRANSLATION_INCOMPLETE") {
      return errors.TRANSLATION_INCOMPLETE;
    }
    return value.code === "EMPTY_API_KEY" ? errors.EMPTY_API_KEY : "";
  }

  function statusText(value) {
    if (!value.isWatchPage) {
      return "panel.thisPageNotYoutubeVideo";
    }
    if (value.statusMessage) {
      return value.statusMessage;
    }
    if (value.state === "WAITING_FOR_PLAYER") {
      return labels.WAITING_FOR_PLAYER;
    }
    if (value.youtubeCaptionsEnabled !== true && value.extensionEnabled === true) {
      return "panel.waitingYoutubeCaptionsEnabled";
    }
    if (value.exportInProgress) {
      return "panel.preparingFullSubtitles";
    }
    if (
      value.translationMode === YTT.Constants.TRANSLATION_MODES.PASSTHROUGH &&
      value.captionsAvailable
    ) {
      return "panel.originalSubtitlesAlreadyMatchTarget";
    }
    if (
      value.state !== "TRANSLATING" &&
      value.currentCoverageEndMs > 0 &&
      value.captionsAvailable
    ) {
      return t("panel.readyUpTo", YTT.Utils.formatTimeMs(value.currentCoverageEndMs));
    }
    return errors[value.code] || labels[value.state] || "panel.youtubeVideoDetected";
  }

  function paintStatusLine() {
    if (settingsPage) {
      return;
    }
    var error = statusDisconnected ? "panel.couldNotConnectCurrentVideo" : statusError(acceptedStatus);
    var notice = actionNotice?.error || !error ? actionNotice : null;
    var message = t(
      notice?.message ||
        error ||
        (acceptedStatus ? statusText(acceptedStatus) : "panel.checkingSubtitleStatus")
    );
    if (elements.pageStatus.textContent !== message) {
      elements.pageStatus.textContent = message;
    }
    if (
      !notice &&
      !statusDisconnected &&
      [
        YTT.Messages.LOCAL_LANGUAGE_PACK_REQUIRED,
        YTT.Messages.LOCAL_LANGUAGE_PACK_DOWNLOADING
      ].includes(acceptedStatus?.code)
    ) {
      const source = canonicalLocalLanguage(
        acceptedStatus.sourceLanguage || playerPanelController?.getSourceLanguage?.()
      );
      const target =
        runtimeTargetLanguage || acceptedStatus.targetLanguage || YTT.Constants.TARGET_LANGUAGE;
      const valid = source && source !== "und";
      const videoId = acceptedStatus.videoId;
      const link = document.createElement("button");
      link.type = "button";
      link.className = "text-button";
      link.textContent = t("settings.engine.manageLanguagePacks");
      link.addEventListener("click", () => {
        if (videoId === acceptedStatus?.videoId) {
          chrome.runtime
            .sendMessage({
              type: YTT.Messages.OPEN_LOCAL_RESOURCES,
              pairs: valid ? [[source, target]] : [],
              detector: !valid,
              videoId
            })
            .catch(() => {});
        }
      });
      elements.pageStatus.append(link);
    }
    elements.statusDot.classList.toggle("error", notice?.error === true || Boolean(error));
    elements.statusDot.classList.toggle(
      "active",
      !error && !notice?.error && Boolean(notice || acceptedStatus)
    );
  }

  function renderStatus(value) {
    if (!value || value.ok !== true || !statusIsNewer(value)) {
      return;
    }
    var videoChanged = acceptedStatus && value.videoId !== acceptedStatus.videoId;
    var sessionChanged = acceptedStatus && value.generation !== acceptedStatus.generation;
    var retryAdvanced =
      actionNotice?.action === "retry" &&
      !actionNotice.error &&
      value.generation !== actionNotice.generation;
    statusDisconnected = false;
    acceptedStatus = value;
    if (value.modelId) {
      runtimeModelId = value.modelId;
    }
    if (value.targetLanguage) {
      runtimeTargetLanguage = value.targetLanguage;
    }
    if (
      actionNotice &&
      actionNotice.action !== "settings" &&
      (videoChanged ||
        (retryAdvanced
          ? !["IDLE", "WAITING_FOR_PLAYER", "WAITING_FOR_CAPTIONS"].includes(value.state)
          : sessionChanged))
    ) {
      clearActionNotice();
    }
    paintStatus(value);
    if (playerPanelController) {
      playerPanelController.onRuntimeStatus(value);
    }
  }
  function paintStatus(value) {
    paintStatusLine();
    var progress = value.exportInProgress
      ? (value.exportProgress || 0) + " / " + (value.cueCount || 0)
      : value.captionsAvailable
        ? (value.translatedCount || 0) + " / " + (value.cueCount || 0)
        : "";
    if (elements.statusProgress.textContent !== progress) {
      elements.statusProgress.textContent = progress;
    }
    elements.exportOriginal.disabled = !value.captionsAvailable;
    elements.exportTranslated.disabled =
      exportBusy ||
      !value.captionsAvailable ||
      value.exportInProgress ||
      value.code === "MODEL_UNAVAILABLE";
    elements.retrySession.disabled =
      !value.isWatchPage || !value.extensionEnabled || value.code === "MODEL_UNAVAILABLE";
  }

  async function refreshStatus() {
    var request = ++statusRequest,
      response = await sendToPage({ type: YTT.Messages.GET_RUNTIME_STATUS });
    if (request !== statusRequest || !panelVisible) {
      return;
    }
    if (response?.ok) {
      renderStatus(response);
    } else {
      statusDisconnected = true;
      paintStatusLine();
      elements.statusProgress.textContent = "";
    }
  }
  function downloadSrt(result) {
    if (signal.aborted || !result || !result.ok || typeof result.srt !== "string") {
      return false;
    }
    var blob = new Blob(["\uFEFF" + result.srt], { type: "application/x-subrip;charset=utf-8" }),
      url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = result.filename || "subtitles.srt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  }

  async function requestTranslated(mode) {
    if (exportBusy) {
      return;
    }
    exportBusy = true;
    elements.exportTranslated.disabled = true;
    var result = await sendToPage({
      type: YTT.Messages.EXPORT_TRANSLATED_SUBTITLES,
      mode: mode || ""
    });
    if (signal.aborted) {
      return;
    }
    if (result && result.code === YTT.Messages.PARTIAL_TRANSLATION) {
      if (actionNotice?.action === "translated-export") {
        clearActionNotice();
      }
      partialProgress = [result.translatedCount, result.cueCount];
      elements.dialogProgress.textContent = t("panel.status.translatedProgress", ...partialProgress);
      elements.partialDialog.hidden = false;
      elements.exportPartial.focus();
    } else {
      var downloaded = downloadSrt(result);
      showActionNotice(
        downloaded
          ? "panel.translatedSubtitlesExported"
          : (result?.code !== "TRANSLATION_INCOMPLETE" && errors[result?.code]) ||
              "panel.couldNotExportTranslatedSubtitles",
        !downloaded,
        "translated-export"
      );
    }
    exportBusy = false;
    await refreshStatus();
  }

  if (!settingsPage && elements.openSettings) {
    listen(elements.openSettings, "click", function () {
      chrome.runtime
        .sendMessage({ type: YTT.Messages.OPEN_EXTENSION_SETTINGS })
        .then(function (response) {
          if (!response?.ok) {
            reportSettingsError("panel.couldNotOpenExtensionSettings");
          }
        })
        .catch(function () {
          reportSettingsError("panel.couldNotOpenExtensionSettings");
        });
    });
  }
  listen(elements.captionShadow, "change", function () {
    changeAppearance({ shadow: elements.captionShadow.checked });
  });
  listen(elements.captionSize, "input", function () {
    changeAppearance({ size: Number(elements.captionSize.value) });
  });
  function flushPosition() {
    clearTimeout(positionTimer);
    positionTimer = null;
    var patch = positionPatch;
    positionPatch = null;
    if (patch) {
      changeAppearance(patch);
    }
  }
  function queuePosition(key, value) {
    var patch = { [key]: value };
    positionPatch = Object.assign({}, positionPatch, patch);
    appearance = prefs.normalize(Object.assign({}, appearance, patch));
    renderAppearance();
    if (positionTimer === null) {
      positionTimer = setTimeout(flushPosition, 50);
    }
  }
  positionSliders.forEach(function (slider) {
    listen(slider.input, "input", function () {
      var next = Math.round(Number(slider.input.value) * 10) / 10 || 0;
      slider.number.value = formatPosition(next);
      queuePosition(slider.key, next);
    });
    listen(slider.input, "change", flushPosition);
    listen(slider.number, "input", function () {
      var raw = slider.number.value.trim();
      if (raw === "" || slider.number.validity?.badInput) {
        return;
      }
      var parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        return;
      }
      var next = Math.round(parsed * 10) / 10 || 0;
      queuePosition(slider.key, next);
    });
    function commitNumberInput() {
      var raw = slider.number.value.trim();
      var parsed = Number(raw);
      if (raw !== "" && !slider.number.validity?.badInput && Number.isFinite(parsed)) {
        var next = Math.round(Math.max(0, Math.min(100, parsed)) * 10) / 10 || 0;
        slider.number.value = formatPosition(next);
        if (next !== appearance[slider.key] || positionPatch) {
          queuePosition(slider.key, next);
          flushPosition();
        }
      } else {
        slider.number.value = formatPosition(appearance[slider.key]);
        slider.input.value = String(appearance[slider.key]);
      }
    }
    listen(slider.number, "change", commitNumberInput);
    listen(slider.number, "blur", commitNumberInput);
  });
  listen(resetPosition, "click", function () {
    positionPatch = null;
    clearTimeout(positionTimer);
    positionTimer = null;
    changeAppearance({
      positionX: prefs.defaults.positionX,
      positionY: prefs.defaults.positionY
    });
  });
  listen(elements.resetAppearance, "click", function () {
    var { enabled, positionVersion, positionX, positionY, scene, ...styles } = prefs.defaults;
    changeAppearance(elements.subtitlePreview ? { ...styles, scene: scene } : styles);
  });
  Object.keys(coreDefaults).forEach(function (key) {
    listen(elements[key], "change", async function () {
      if (!settingsPage && key === "enabled" && elements[key].checked) {
        void prepareLocalSubtitleLanguagePack();
      }
      try {
        var result = await writes.save(resetRevision, { [key]: elements[key].checked });
        if (result.stale) {
          var stored = await chrome.storage.local.get(key);
          if (!signal.aborted) {
            elements[key].checked = YTT.Constants.normalizeCoreSubtitleSettings(stored)[key];
          }
        }
        if (result.ok && !settingsPage) {
          await refreshStatus();
        }
      } catch (error) {
        reportSettingsError("subtitle.couldNotSaveSettings");
      }
    });
  });
  if (!settingsPage) {
    listen(elements.retrySession, "click", async function () {
      void prepareLocalSubtitleLanguagePack();
      var result = await sendToPage({ type: YTT.Messages.RETRY_CURRENT_SESSION });
      showActionNotice(
        result?.ok ? "panel.retranslationStarted" : "panel.couldNotRetranslateThisVideo",
        !result?.ok,
        "retry"
      );
      await refreshStatus();
    });
    listen(elements.exportOriginal, "click", async function () {
      var downloaded = downloadSrt(
        await sendToPage({ type: YTT.Messages.EXPORT_ORIGINAL_SUBTITLES })
      );
      showActionNotice(
        downloaded ? "panel.originalSubtitlesExported" : "panel.couldNotExportOriginalSubtitles",
        !downloaded,
        "original-export"
      );
    });
    listen(elements.exportTranslated, "click", function () {
      requestTranslated("");
    });
    listen(elements.exportPartial, "click", function () {
      elements.partialDialog.hidden = true;
      requestTranslated("partial");
    });
    listen(elements.exportFull, "click", function () {
      elements.partialDialog.hidden = true;
      requestTranslated("full");
    });
    listen(elements.cancelExport, "click", function () {
      elements.partialDialog.hidden = true;
      elements.exportTranslated.focus();
    });
  }
  onLanguageChange(function () {
    paintStatusLine();
    renderSummaries();
    if (partialProgress && elements.dialogProgress) {
      elements.dialogProgress.textContent = t("panel.status.translatedProgress", ...partialProgress);
    }
  });
  listen(window, "keydown", function (event) {
    if (event.key === "Escape" && elements.partialDialog && !elements.partialDialog.hidden) {
      elements.cancelExport.click();
      return;
    }
    if (settingsPage || !panelVisible) {
      return;
    }
    var command = event.metaKey && !event.altKey && !event.ctrlKey;
    var option = event.altKey && !event.ctrlKey && !event.metaKey;
    var target = event.target;
    var editing =
      target &&
      (target.isContentEditable ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        (target.tagName === "INPUT" &&
          /^(text|search|email|url|password|tel|number)$/.test(target.type)));
    var shortcut = !event.repeat && !event.shiftKey && event.code === "KeyC" && (command || option);
    if (
      shortcut &&
      (editing || (command && window.getSelection && String(window.getSelection())))
    ) {
      return;
    }
    if (event.key === "Escape" || shortcut) {
      event.preventDefault();
      post("CLOSE", { layoutSession });
    }
  });
  var playerPanelController = !settingsPage ? connectPlayerPanel() : null;

  function connectPlayerPanel() {
    var sourceState = {
        status: "loading",
        videoId: "",
        tracks: [],
        selectedTrack: null,
        code: "",
        errorNotice: ""
      },
      sourceFetchInFlight = false,
      sourceFetchSeq = 0,
      sourceSelectSeq = 0,
      lastSourceFetchAt = 0,
      lastKnownVideoId = "",
      latestStatus = null,
      externalImportSeq = 0,
      externalPreviewState = null,
      layoutReadySession = 0,
      resizeSequence = 0;

    var revealSelectedSourceTrack = false,
      sourceRevealFrame = null;

    function measurePanelHeight() {
      var rectHeight = panelRoot.getBoundingClientRect().height;
      if (panelRoot.dataset.view !== "source") {
        return rectHeight;
      }
      var list = elements.youtubeTrackList,
        first = list.firstElementChild;
      if (list.hidden || !first) {
        return rectHeight;
      }
      var firstRect = first.getBoundingClientRect(),
        last = list.children[Math.min(5, list.children.length) - 1],
        rowsHeight = last.getBoundingClientRect().bottom - firstRect.top,
        fixedHeight = rectHeight - list.getBoundingClientRect().height;
      list.style.setProperty("--ytt-source-five-rows", rowsHeight + "px");
      // 极小视口保留一行可操作空间，由面板文档滚动露出固定入口。
      var minimum = window.innerHeight <= Math.ceil(fixedHeight) ? firstRect.height : 0;
      list.style.setProperty("--ytt-source-track-min", minimum + "px");
      list.style.setProperty("--ytt-source-fixed-height", fixedHeight + "px");
      return fixedHeight + rowsHeight;
    }
    function scheduleSourceTrackReveal() {
      if (
        !revealSelectedSourceTrack ||
        sourceState.status !== "ready" ||
        sourceRevealFrame !== null
      ) {
        return;
      }
      // 等宿主应用本次高度后再定位，避免按上一页的 iframe 高度滚动。
      sourceRevealFrame = requestAnimationFrame(function () {
        sourceRevealFrame = requestAnimationFrame(function () {
          sourceRevealFrame = null;
          if (!revealSelectedSourceTrack || sourceState.status !== "ready") {
            return;
          }
          var list = elements.youtubeTrackList,
            selected = list.querySelector('[aria-checked="true"]');
          if (!selected) {
            return;
          }
          revealSelectedSourceTrack = false;
          var viewport = list.getBoundingClientRect(),
            row = selected.getBoundingClientRect();
          if (row.top < viewport.top) {
            list.scrollTop += row.top - viewport.top;
          } else if (row.bottom > viewport.bottom) {
            list.scrollTop += row.bottom - viewport.bottom;
          }
        });
      });
    }
    function postHeight() {
      if (signal.aborted) {
        return;
      }
      if (!panelVisible || !layoutSession || layoutReadySession !== layoutSession) {
        return;
      }
      post("RESIZE", {
        height: measurePanelHeight(),
        width: window.innerWidth,
        layoutSession,
        sequence: ++resizeSequence,
        rootView: panelRoot.dataset.view === "main",
        sourceView: panelRoot.dataset.view === "source"
      });
    }
    function setActiveView(nextView, focusTarget) {
      if (!elements.positionPanelView.hidden && nextView !== "position") {
        flushPosition();
      }
      if (sourceRevealFrame !== null) {
        cancelAnimationFrame(sourceRevealFrame);
        sourceRevealFrame = null;
      }
      revealSelectedSourceTrack = nextView === "source";
      panelRoot.dataset.view = nextView;
      elements.mainPanelView.hidden = nextView !== "main";
      elements.positionPanelView.hidden = nextView !== "position";
      elements.stylePanelView.hidden = nextView !== "style";
      if (elements.sourcePanelView) {
        elements.sourcePanelView.hidden = nextView !== "source";
      }
      if (elements.externalSubtitlePanelView) {
        elements.externalSubtitlePanelView.hidden = nextView !== "external";
      }
      document.body.scrollTop = 0;
      postHeight();
      scheduleSourceTrackReveal();
      if (focusTarget) {
        focusTarget.focus({ preventScroll: true });
      }
    }
    function formatOffsetLabel(offsetMs) {
      var val = (Number(offsetMs) || 0) / 1000,
        fixed = val.toFixed(1);
      return (val > 0 ? "+" : "") + fixed + "s";
    }
    function externalErrorText(code) {
      if (code === YTT.Messages.EXTERNAL_SUBTITLE_DECODE_FAILED) {
        return t("panel.failedDecodeSubtitleFileUse");
      }
      if (code === YTT.Messages.EXTERNAL_SUBTITLE_TOO_LARGE) {
        return t("panel.subtitleFileTooLarge2");
      }
      if (code === YTT.Messages.EXTERNAL_SUBTITLE_EMPTY) {
        return t("panel.subtitleFileIsEmpty");
      }
      if (code === YTT.Messages.EXTERNAL_STORAGE_QUOTA_EXCEEDED) {
        return t("panel.insufficientLocalStorageSaveExternal");
      }
      return t("panel.invalidSubtitleFormatOnlySrt");
    }
    function renderExternalSubtitleView() {
      if (signal.aborted) {
        return;
      }
      if (!elements.externalSubtitlePanelView) {
        return;
      }
      var hasPreview = Boolean(externalPreviewState && externalPreviewState.fileName),
        hasSaved = Boolean(latestStatus && latestStatus.hasSavedExternal),
        showLoaded = hasPreview || hasSaved;
      elements.externalEmptyState.hidden = showLoaded;
      elements.externalLoadedState.hidden = !showLoaded;
      if (elements.externalConfirmBox && !showLoaded) {
        elements.externalConfirmBox.hidden = true;
      }
      if (hasPreview) {
        elements.externalFileName.textContent = externalPreviewState.fileName;
        if (elements.externalCueCount) {
          elements.externalCueCount.textContent = String(externalPreviewState.cueCount || 0);
        }
        elements.externalOffsetValue.textContent = formatOffsetLabel(
          Math.round((externalPreviewState.offsetSeconds || 0) * 1000)
        );
        if (elements.useExternalSubtitle) {
          elements.useExternalSubtitle.hidden = true;
        }
      } else if (hasSaved) {
        elements.externalFileName.textContent = latestStatus.externalFileName || "";
        if (elements.externalCueCount) {
          elements.externalCueCount.textContent = String(latestStatus.externalCueCount || 0);
        }
        elements.externalOffsetValue.textContent = formatOffsetLabel(
          latestStatus.externalOffsetMs || 0
        );
        if (elements.useExternalSubtitle) {
          elements.useExternalSubtitle.hidden = latestStatus.sourceType === "external";
        }
      }
      postHeight();
    }
    function showExternalError(message) {
      if (!elements.externalPendingNotice) {
        return;
      }
      elements.externalPendingNotice.textContent = message;
      elements.externalPendingNotice.hidden = false;
      postHeight();
    }
    function clearExternalPendingNotice() {
      if (elements.externalPendingNotice) {
        elements.externalPendingNotice.textContent = "";
        elements.externalPendingNotice.hidden = true;
      }
    }
    function sourceSummaryLabel() {
      if (latestStatus && latestStatus.sourceType === "external") {
        return t("externalSubtitles.library.externalSubtitles");
      }
      if (sourceState.status === "loading") {
        return t("common.status.loading");
      }
      if (sourceState.status === "error") {
        return t("common.status.loadFailed");
      }
      if (sourceState.status === "empty") {
        return t("panel.noSubtitles");
      }
      if (sourceState.selectedTrack) {
        return (
          sourceState.selectedTrack.name ||
          YTT.Utils.languageLabel(sourceState.selectedTrack.languageCode)
        );
      }
      return t("panel.notSelected");
    }
    function renderSourceTracks() {
      if (signal.aborted) {
        return;
      }
      var isExternalActive = Boolean(latestStatus && latestStatus.sourceType === "external"),
        hasSavedExternal = Boolean(latestStatus && latestStatus.hasSavedExternal);
      if (elements.sourceSummary) {
        elements.sourceSummary.textContent = sourceSummaryLabel();
      }
      if (elements.externalSourceFileBadge) {
        elements.externalSourceFileBadge.hidden = !hasSavedExternal;
        elements.externalSourceFileBadge.textContent = hasSavedExternal
          ? latestStatus.externalFileName || ""
          : "";
      }
      if (elements.externalSourceCheck) {
        elements.externalSourceCheck.hidden = !isExternalActive;
      }
      if (!elements.sourcePanelView) {
        return;
      }
      var status = sourceState.status;
      elements.youtubeTrackHeader.hidden = status !== "ready";
      elements.youtubeTrackList.hidden = status !== "ready";
      elements.youtubeTrackLoading.hidden = status !== "loading";
      elements.youtubeTrackError.hidden = status !== "error";
      elements.youtubeTrackEmpty.hidden = status !== "empty";
      if (elements.sourceActionError) {
        elements.sourceActionError.hidden = !sourceState.errorNotice;
        elements.sourceActionError.textContent = sourceState.errorNotice || "";
      }
      if (status === "ready") {
        var fragment = document.createDocumentFragment(),
          selectedKey =
            !isExternalActive && sourceState.selectedTrack
              ? sourceState.selectedTrack.trackKey
              : "";
        sourceState.tracks.forEach(function (track) {
          var button = document.createElement("button");
          var isSelected = Boolean(selectedKey && track.trackKey === selectedKey);
          button.type = "button";
          button.className = "source-track-row";
          button.setAttribute("role", "radio");
          button.setAttribute("aria-checked", isSelected ? "true" : "false");
          button.dataset.trackKey = track.trackKey || "";
          var label = document.createElement("span");
          label.className = "source-track-name";
          label.textContent = track.name || YTT.Utils.languageLabel(track.languageCode);
          var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("class", "source-track-check");
          svg.setAttribute("viewBox", "0 0 24 24");
          svg.setAttribute("aria-hidden", "true");
          svg.setAttribute("focusable", "false");
          var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", "M5 13l4 4L19 7");
          svg.appendChild(path);
          button.appendChild(label);
          button.appendChild(svg);
          button.addEventListener("click", function () {
            selectSourceTrack(track);
          });
          fragment.appendChild(button);
        });
        var scrollTop = elements.youtubeTrackList.scrollTop;
        elements.youtubeTrackList.replaceChildren(fragment);
        if (!elements.sourcePanelView.hidden) {
          elements.youtubeTrackList.scrollTop = scrollTop;
        }
      } else {
        elements.youtubeTrackList.replaceChildren();
      }
      postHeight();
      scheduleSourceTrackReveal();
    }
    async function refreshSourceTracks(force) {
      if (!panelVisible) {
        return;
      }
      var now = Date.now();
      if (sourceFetchInFlight) {
        return;
      }
      if (!force && now - lastSourceFetchAt < 1500) {
        return;
      }
      sourceFetchInFlight = true;
      lastSourceFetchAt = now;
      var seq = ++sourceFetchSeq;
      if (force && sourceState.status !== "ready") {
        sourceState.status = "loading";
        sourceState.errorNotice = "";
        renderSourceTracks();
      }
      try {
        var response = await sendToPage({ type: YTT.Messages.GET_CAPTION_TRACK_LIST });
        if (seq !== sourceFetchSeq || !panelVisible) {
          return;
        }
        if (response && response.stale) {
          return;
        }
        if (response && response.status === "ready") {
          sourceState = {
            status: "ready",
            videoId: response.videoId || "",
            tracks: Array.isArray(response.tracks) ? response.tracks : [],
            selectedTrack: response.selectedTrack || null,
            code: "",
            errorNotice: ""
          };
        } else if (response && response.status === "empty") {
          sourceState = {
            status: "empty",
            videoId: response.videoId || "",
            tracks: [],
            selectedTrack: null,
            code: response.code || YTT.Messages.NO_CAPTION_TRACKS,
            errorNotice: ""
          };
        } else {
          sourceState = {
            status: "error",
            videoId: (response && response.videoId) || "",
            tracks: [],
            selectedTrack: null,
            code: (response && response.code) || YTT.Messages.CAPTIONS_DATA_UNAVAILABLE,
            errorNotice: ""
          };
        }
      } catch (error) {
        if (seq !== sourceFetchSeq || !panelVisible) {
          return;
        }
        sourceState = {
          status: "error",
          videoId: "",
          tracks: [],
          selectedTrack: null,
          code: YTT.Messages.BRIDGE_TIMEOUT,
          errorNotice: ""
        };
      } finally {
        sourceFetchInFlight = false;
      }
      renderSourceTracks();
    }
    async function selectSourceTrack(track) {
      if (!track || !panelVisible) {
        return;
      }
      if (elements.enabled?.checked) {
        void prepareLocalSubtitleLanguagePack(track.languageCode);
      }
      var seq = ++sourceSelectSeq,
        expectedVideoId = sourceState.videoId || "";
      sourceState.errorNotice = "";
      renderSourceTracks();
      var response = await sendToPage({
        type: YTT.Messages.SELECT_CAPTION_TRACK,
        videoId: expectedVideoId,
        track: track
      });
      if (seq !== sourceSelectSeq || !panelVisible || (response && response.stale)) {
        return;
      }
      if (response && Array.isArray(response.tracks) && response.tracks.length) {
        sourceState.tracks = response.tracks;
        sourceState.selectedTrack = response.selectedTrack || null;
        sourceState.status = "ready";
      }
      if (response && response.ok) {
        sourceState.errorNotice = "";
        lastSourceFetchAt = Date.now();
        renderSourceTracks();
        setActiveView("main", elements.openSourcePage);
        refreshStatus();
        return;
      }
      sourceState.errorNotice = t("panel.failedSwitchYoutubeNativeSubtitle");
      renderSourceTracks();
    }

    listen(elements.openStylePage, "click", function () {
      setActiveView("style", elements.styleBack);
    });
    listen(elements.openPositionPage, "click", function () {
      setActiveView("position", elements.positionBack);
    });
    listen(elements.styleBack, "click", function () {
      setActiveView("main", elements.openStylePage);
    });
    listen(elements.positionBack, "click", function () {
      setActiveView("main", elements.openPositionPage);
    });
    if (elements.openSourcePage) {
      listen(elements.openSourcePage, "click", function () {
        setActiveView("source", elements.sourceBack);
        refreshSourceTracks(sourceState.status !== "ready");
      });
    }
    if (elements.sourceBack) {
      listen(elements.sourceBack, "click", function () {
        sourceState.errorNotice = "";
        setActiveView("main", elements.openSourcePage);
      });
    }
    if (elements.retrySourceTracks) {
      listen(elements.retrySourceTracks, "click", function () {
        refreshSourceTracks(true);
      });
    }
    if (elements.openExternalSubtitlePage) {
      listen(elements.openExternalSubtitlePage, "click", function () {
        clearExternalPendingNotice();
        renderExternalSubtitleView();
        setActiveView("external", elements.externalSubtitleBack);
      });
    }
    if (elements.externalSubtitleBack) {
      listen(elements.externalSubtitleBack, "click", function () {
        clearExternalPendingNotice();
        setActiveView("source", elements.openExternalSubtitlePage);
      });
    }
    if (elements.chooseExternalSubtitle && elements.externalFileInput) {
      listen(elements.chooseExternalSubtitle, "click", function () {
        clearExternalPendingNotice();
        elements.externalFileInput.value = "";
        elements.externalFileInput.click();
      });
    }
    if (elements.replaceExternalSubtitle && elements.externalFileInput) {
      listen(elements.replaceExternalSubtitle, "click", function () {
        clearExternalPendingNotice();
        elements.externalFileInput.value = "";
        elements.externalFileInput.click();
      });
    }
    if (elements.externalFileInput) {
      listen(elements.externalFileInput, "change", async function () {
        var file = elements.externalFileInput.files && elements.externalFileInput.files[0];
        if (!file) {
          return;
        }
        var seq = ++externalImportSeq,
          expectedVideoId = (latestStatus && latestStatus.videoId) || sourceState.videoId || "";
        clearExternalPendingNotice();
        if (!expectedVideoId) {
          showExternalError(t("panel.noVideoDetected"));
          return;
        }
        try {
          var buffer = await file.arrayBuffer();
          if (seq !== externalImportSeq) {
            return;
          }
          var parsed = await YTT.ExternalSubtitleParser.parseFile({
            fileName: file.name,
            buffer: buffer
          });
          var currentVideoId = (latestStatus && latestStatus.videoId) || sourceState.videoId || "";
          if (seq !== externalImportSeq || currentVideoId !== expectedVideoId) {
            return;
          }
          var saved = await sendToPage({
            type: YTT.Messages.EXTERNAL_SUBTITLE_SAVE,
            videoId: expectedVideoId,
            fileHash: parsed.fileHash,
            fileName: parsed.fileName,
            format: parsed.format,
            rawText: parsed.rawText,
            bytes: parsed.bytes,
            sourceLanguage: "und",
            cues: parsed.cues
          });
          if (seq !== externalImportSeq) {
            return;
          }
          if (!saved || !saved.ok) {
            showExternalError(externalErrorText(saved && saved.code));
            return;
          }
          await refreshStatus();
          renderExternalSubtitleView();
          renderSourceTracks();
        } catch (error) {
          if (seq !== externalImportSeq) {
            return;
          }
          showExternalError(externalErrorText(error && error.code));
        }
      });
    }
    if (elements.useExternalSubtitle) {
      listen(elements.useExternalSubtitle, "click", async function () {
        var videoId = (latestStatus && latestStatus.videoId) || "";
        if (!videoId) {
          return;
        }
        await sendToPage({
          type: YTT.Messages.EXTERNAL_SUBTITLE_UPDATE,
          videoId: videoId,
          activeSource: "external",
          visible: true
        });
        await refreshStatus();
        renderExternalSubtitleView();
        renderSourceTracks();
      });
    }
    async function applyExternalOffsetDelta(nextOffsetMs) {
      var videoId = (latestStatus && latestStatus.videoId) || "";
      if (!videoId) {
        return;
      }
      if (latestStatus) {
        latestStatus.externalOffsetMs = nextOffsetMs;
      }
      elements.externalOffsetValue.textContent = formatOffsetLabel(nextOffsetMs);
      await sendToPage({
        type: YTT.Messages.EXTERNAL_SUBTITLE_UPDATE,
        videoId: videoId,
        offsetMs: nextOffsetMs
      });
      await refreshStatus();
    }
    if (elements.resetExternalOffset) {
      listen(elements.resetExternalOffset, "click", function () {
        applyExternalOffsetDelta(0);
      });
    }
    if (elements.externalSubtitlePanelView) {
      elements.externalSubtitlePanelView
        .querySelectorAll("[data-offset-delta]")
        .forEach(function (button) {
          listen(button, "click", function () {
            var delta = parseInt(button.getAttribute("data-offset-delta"), 10) || 0,
              current = (latestStatus && latestStatus.externalOffsetMs) || 0;
            applyExternalOffsetDelta(current + delta);
          });
        });
    }
    if (elements.removeExternalSubtitle && elements.externalConfirmBox) {
      listen(elements.removeExternalSubtitle, "click", function () {
        elements.externalConfirmBox.hidden = false;
        postHeight();
      });
    }
    if (elements.cancelRemoveExternal && elements.externalConfirmBox) {
      listen(elements.cancelRemoveExternal, "click", function () {
        elements.externalConfirmBox.hidden = true;
        postHeight();
      });
    }
    if (elements.confirmRemoveExternal) {
      listen(elements.confirmRemoveExternal, "click", async function () {
        var videoId = (latestStatus && latestStatus.videoId) || "";
        if (!videoId) {
          return;
        }
        await sendToPage({
          type: YTT.Messages.EXTERNAL_SUBTITLE_REMOVE,
          videoId: videoId
        });
        if (elements.externalConfirmBox) {
          elements.externalConfirmBox.hidden = true;
        }
        await refreshStatus();
        renderExternalSubtitleView();
        renderSourceTracks();
      });
    }
    listen(window, "message", function (event) {
      if (
        event.origin !== hostOrigin ||
        event.source !== window.parent ||
        !event.data ||
        event.data.namespace !== "YST_SETTINGS_PANEL"
      ) {
        return;
      }
      var data = event.data;
      if (data.type === "THEME") {
        document.documentElement.dataset.theme = data.dark ? "dark" : "light";
        if (typeof data.ink === "string" && CSS.supports("color", data.ink)) {
          document.documentElement.style.setProperty("--yt-ink", data.ink);
        } else {
          document.documentElement.style.removeProperty("--yt-ink");
        }
      }
      if (data.type === "TEST_EXTERNAL_SUBTITLE_PREVIEW") {
        externalPreviewState =
          data.preview && typeof data.preview === "object" ? data.preview : null;
        renderExternalSubtitleView();
      }
      if (data.type === "VISIBILITY" && data.open && data.layoutSession !== layoutSession) {
        layoutSession = data.layoutSession;
        resizeSequence = 0;
        setActiveView("main");
        // 配置提示会改变首页高度，等本次已有的配置查询完成再报告首帧。
        refreshKeyHint().then(function () {
          if (panelVisible && layoutSession === data.layoutSession) {
            layoutReadySession = layoutSession;
            postHeight();
          }
        });
      }
      if (data.type === "VISIBILITY" && panelVisible !== data.open) {
        panelVisible = data.open === true;
        clearInterval(polling);
        if (panelVisible) {
          acceptedStatus = null;
          statusDisconnected = false;
          clearActionNotice();
          clearExternalPendingNotice();
          postHeight();
          refreshStatus();
          refreshSourceTracks(true);
          polling = setInterval(function () {
            refreshStatus();
            refreshSourceTracks(false);
          }, 750);
        } else {
          elements.partialDialog.hidden = true;
          setActiveView("main");
        }
      }
      if (data.type === "VISIBILITY" && panelVisible && data.open) {
        if (data.focus) {
          panelRoot.focus({ preventScroll: true });
        } else {
          postHeight();
        }
      }
    });
    listen(
      elements.youtubeTrackList,
      "wheel",
      function (event) {
        revealSelectedSourceTrack = false;
        var list = event.currentTarget;
        if (
          !event.ctrlKey &&
          ((event.deltaY < 0 && list.scrollTop <= 0) ||
            (event.deltaY > 0 && list.scrollTop >= list.scrollHeight - list.clientHeight - 1))
        ) {
          event.preventDefault();
        }
      },
      { passive: false }
    );
    listen(elements.youtubeTrackList, "pointerdown", function () {
      revealSelectedSourceTrack = false;
    });
    listen(window, "resize", function () {
      if (panelRoot.dataset.view === "source") {
        postHeight();
      }
    });
    var observer = new ResizeObserver(postHeight);
    observer.observe(panelRoot);
    post("READY");
    onLanguageChange(function () {
      renderSourceTracks();
    });
    return {
      destroy: function () {
        observer.disconnect();
        cancelAnimationFrame(sourceRevealFrame);
        ++externalImportSeq;
      },
      getSourceLanguage: function () {
        return sourceState.selectedTrack?.languageCode || sourceState.tracks[0]?.languageCode || "";
      },
      onRuntimeStatus: function (status) {
        latestStatus = status || null;
        var nextVideoId = (status && status.videoId) || "";
        if (nextVideoId !== lastKnownVideoId) {
          lastKnownVideoId = nextVideoId;
          if (panelVisible) {
            refreshSourceTracks(true);
          }
        }
        renderSourceTracks();
        if (panelRoot.dataset.view === "external") {
          renderExternalSubtitleView();
        }
      }
    };
  }
  var previewObserver;
  if (settingsPage && elements.subtitlePreview) {
    previewObserver = new ResizeObserver(paintPreview);
    previewObserver.observe(elements.subtitlePreview);
  }
  listen(window, "pagehide", function (event) {
    if (event.persisted) {
      flushPosition();
    } else {
      destroy();
    }
  });
  chrome.storage.onChanged.addListener(storageChanged);
  var controls = (panelRoot || queryRoot).querySelectorAll("input");
  controls.forEach(function (input) {
    input.disabled = true;
  });
  chrome.storage.local
    .get(Object.assign({ [prefs.key]: prefs.defaults }, coreDefaults, writes.revisionDefaults))
    .then(function (stored) {
      if (signal.aborted) {
        return;
      }
      var merged = Object.assign({}, stored, initialChanges);
      initialChanges = null;
      resetRevision = merged[writes.revisionKey];
      renderCore(merged);
      appearance = prefs.normalize(merged[prefs.key]);
      controls.forEach(function (input) {
        input.disabled = false;
      });
      renderAppearance();
      refreshFonts();
    })
    .catch(function () {
      initialChanges = null;
      reportSettingsError("subtitle.couldNotLoadSettings");
    });
  function destroy() {
    if (signal.aborted) {
      return;
    }
    flushPosition();
    lifecycle.abort();
    subtitlePanelInstances.delete(queryRoot);
    chrome.storage.onChanged.removeListener(storageChanged);
    panelVisible = false;
    clearInterval(polling);
    clearTimeout(noticeTimer);
    previewObserver?.disconnect();
    previewLoader?.select(null);
    appearancePreview?.destroy();
    fontManager?.destroy();
    playerPanelController?.destroy();
  }
  var handle = { flushPosition: flushPosition, paintPreview: paintPreview, destroy: destroy };
  subtitlePanelInstances.set(queryRoot, handle);
  return handle;
};

if (!document.body.classList.contains("settings-page")) {
  YTT.initializeSubtitlePanel();
  YTT.UILanguage.initialize().catch(function () {});
}
