(function () {
  "use strict";
  var lastHref = location.href,
    navigationRevision = 0,
    playbackVideoId = null,
    playbackPlayer = null,
    externalRestoredFor = null,
    navigationUntil = 0,
    missingPlaybackSince = null;
  var settings = {
      enabled: true,
      tokenSaving: true,
      bilingual: false,
      modelId: YTT.Constants.CHROME_LOCAL_MODEL_ID,
      targetLanguage: YTT.Constants.TARGET_LANGUAGE
    },
    bridgeAlive = false,
    youtubeCaptionsEnabled = false,
    pageSuspended = false;
  var playerControls = YTT.YouTubePlayerControls;
  var panelHost = YTT.PlayerPanelHost.create({
    canOpen: function () {
      return Boolean(getVideoId());
    },
    onVisibilityChange: function () {
      playerControls?.refreshTooltip();
    }
  });
  var panelSubtitleDemand = false,
    nativePanel = new YTT.NativePanelTranslation({
      getVideoId: getVideoId,
      getSubtitles: function () {
        return subtitleSession.getSubtitles();
      },
      getSubtitleDiagnostic: function () {
        return subtitleSession.snapshot().diagnostic;
      },
      onSubtitleDemand: function (active) {
        panelSubtitleDemand = active;
        subtitleSession.start("native-panel").catch(function () {});
      }
    });

  function playbackDemand() {
    return !pageSuspended && settings.enabled && youtubeCaptionsEnabled;
  }

  var appearance = YTT.SubtitleAppearance.defaults,
    appearanceRevision = 0,
    settingsRevision = 0,
    subtitleRestartAfterReset = null,
    styledPlayer = null;
  var nativePosition = YTT.SubtitlePosition.createNativePosition();
  var fontLoader = YTT.SubtitleFonts?.createLoader(YTT.SubtitleFonts.readChunks, refreshAppearance);
  var appearanceVariables = {
    fontFamily: "family",
    fontSize: "size",
    fontWeight: "weight",
    color: "color",
    textShadow: "shadow",
    backgroundColor: "box",
    padding: "padding",
    borderRadius: "radius"
  };

  var subtitleSession = YTT.SubtitleSession.create({
    getVideoId: getPlaybackVideoId,
    isMiniplayer: function () {
      return location.pathname !== "/watch";
    },
    getSettings: function () {
      return settings;
    },
    getPlaybackDemand: playbackDemand,
    getPanelDemand: function () {
      return !pageSuspended && panelSubtitleDemand;
    },
    getAppearance: function () {
      return fontLoader ? fontLoader.appearance(appearance) : appearance;
    },
    isNativePanelEnabled: function () {
      return nativePanel.enabled;
    },
    onSubtitlesInvalidated: function () {
      nativePanel.invalidateSubtitles();
    },
    onSubtitlesUpdated: function () {
      nativePanel.updateSubtitles();
    },
    applyNativeAppearance: styleNativePlayer
  });

  function styleNativePlayer(player, language) {
    if (styledPlayer && (styledPlayer !== player || !appearance.enabled)) {
      styledPlayer.classList.remove("ytt-custom-captions");
      Object.values(appearanceVariables).forEach(function (name) {
        styledPlayer.style.removeProperty("--ytt-cc-" + name);
      });
      styledPlayer = null;
    }
    if (!player || !appearance.enabled) {
      return;
    }
    var style = YTT.SubtitleAppearance.style(
      fontLoader ? fontLoader.appearance(appearance) : appearance,
      (language || "").toLowerCase().split(/[-_]/)[0]
    );
    Object.keys(appearanceVariables).forEach(function (key) {
      player.style.setProperty("--ytt-cc-" + appearanceVariables[key], style[key]);
    });
    if (!player.classList.contains("ytt-custom-captions")) {
      player.classList.add("ytt-custom-captions");
    }
    styledPlayer = player;
  }
  function applyAppearance(value) {
    appearance = YTT.SubtitleAppearance.normalize(value);
    selectAppearanceFont(getPlaybackVideoId());
    refreshAppearance();
  }

  function selectAppearanceFont(videoId) {
    fontLoader?.select(videoId && !pageSuspended && appearance.enabled ? appearance.font : null);
  }

  function refreshAppearance() {
    styleNativePlayer(
      getPlaybackVideoId() ? document.getElementById("movie_player") : null,
      subtitleSession.snapshot().sourceLanguage
    );
    nativePosition.setAppearance(appearance);
    subtitleSession.applyAppearance();
  }

  async function loadAppearance() {
    var revision = ++appearanceRevision;
    var result = await chrome.runtime.sendMessage({ type: YTT.Messages.GET_SUBTITLE_APPEARANCE });
    if (revision === appearanceRevision && result && result.ok) {
      applyAppearance(result.appearance);
    }
  }

  function getVideoId(href = location.href) {
    try {
      var url = new URL(href);
      var value = url.pathname === "/watch" ? url.searchParams.get("v") : null;
      return value && /^[\w-]{6,}$/.test(value) ? value : null;
    } catch (error) {
      return null;
    }
  }
  function getPlaybackVideoId() {
    if (pageSuspended) {
      return null;
    }
    if (location.pathname === "/watch") {
      return getVideoId();
    }
    var mini = playerControls?.getMiniplayerContext();
    if (mini) {
      return mini.videoId;
    }
    // 转场期间可保留同一播放器的会话，Worker 授权仍要求迷你画面可见。
    if (
      Date.now() < navigationUntil &&
      playbackPlayer &&
      playbackPlayer === document.getElementById("movie_player") &&
      playerControls?.readSubtitlePlayer(playbackPlayer)?.videoId === playbackVideoId
    ) {
      return playbackVideoId;
    }
    return null;
  }
  function readMiniplayerContext(message) {
    var route = location.pathname + new URL(location.href).search;
    if (
      pageSuspended ||
      Date.now() < navigationUntil ||
      location.pathname === "/watch" ||
      route !== message.route
    ) {
      return null;
    }
    var mini = playerControls?.getMiniplayerContext(true);
    if (
      !mini ||
      mini.player !== playbackPlayer ||
      mini.videoId !== message.videoId ||
      mini.videoId !== playbackVideoId
    ) {
      return null;
    }
    var session = subtitleSession.snapshot();
    return {
      route: route,
      videoId: mini.videoId,
      revision: navigationRevision,
      sessionId: session.stopped ? "" : session.sessionId,
      generation: session.generation
    };
  }
  function log(level, stage, message, code, details) {
    var value = subtitleSession.snapshot();
    YTT.Logger.send(
      YTT.Logger.createLog(
        {
          videoId: value.videoId,
          sessionIdShort: String(value.sessionNumber || YTT.Utils.shortId(value.sessionId)),
          generation: value.generation
        },
        level,
        "content",
        stage,
        message,
        code,
        details
      )
    );
  }
  function runtimeStatus() {
    var videoId = getVideoId(),
      value = subtitleSession.snapshot(),
      isWatchPage = Boolean(videoId),
      states = YTT.Constants.SESSION_STATES,
      missingPlayer =
        isWatchPage &&
        (settings.enabled || value.sourceType === "external") &&
        !document.getElementById("movie_player")?.querySelector("video"),
      waitingForYoutubeCc =
        isWatchPage &&
        value.sourceType !== "external" &&
        settings.enabled &&
        !missingPlayer &&
        !youtubeCaptionsEnabled,
      state = waitingForYoutubeCc
        ? states.WAITING_FOR_CAPTIONS
        : missingPlayer && value.state === states.IDLE
          ? states.WAITING_FOR_PLAYER
          : value.state;
    var { hasSession, stopped, diagnostic, ...status } = value;
    return Object.assign(status, {
      ok: true,
      isWatchPage: isWatchPage,
      extensionEnabled: settings.enabled === true,
      youtubeCaptionsEnabled: youtubeCaptionsEnabled,
      online:
        settings.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID ||
        typeof navigator === "undefined" ||
        navigator.onLine !== false,
      bridgeAlive: bridgeAlive,
      videoId: videoId || "",
      state: state,
      pageStatus: state,
      code: waitingForYoutubeCc ? YTT.Messages.YOUTUBE_CAPTIONS_DISABLED : value.code,
      modelId: settings.modelId,
      modelDisplayName:
        settings.modelId === YTT.Constants.DEEPSEEK_MODEL_ID
          ? YTT.Constants.DEEPSEEK_MODEL_DISPLAY_NAME
          : YTT.Constants.TRANSLATION_MODELS[settings.modelId],
      targetLanguage: settings.targetLanguage,
      targetLanguageLabel: YTT.Utils.languageLabel(settings.targetLanguage),
      tokenSaving: settings.tokenSaving,
      bilingual: settings.bilingual
    });
  }

  function bridgePing() {
    var id = "ping-" + Date.now().toString(36) + Math.random().toString(36).slice(2),
      expected = getPlaybackVideoId();
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        window.removeEventListener("message", receive);
        resolve(false);
      }, 1200);
      function receive(event) {
        var data = event.data;
        if (
          event.source !== window ||
          !data ||
          data.namespace !== YTT.Constants.PAGE_BRIDGE_NAMESPACE ||
          data.type !== YTT.Messages.PAGE_BRIDGE_PONG ||
          data.requestId !== id ||
          data.videoId !== expected
        ) {
          return;
        }
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        resolve(data.alive === true);
      }
      window.addEventListener("message", receive);
      window.postMessage(
        {
          namespace: YTT.Constants.PAGE_BRIDGE_NAMESPACE,
          type: YTT.Messages.PAGE_BRIDGE_PING,
          requestId: id
        },
        location.origin
      );
    });
  }

  async function loadSettings(
    credentialsChanged = false,
    translationIdentityChanged = false,
    reset = false
  ) {
    if (translationIdentityChanged) {
      subtitleSession.stop("SETTINGS_CHANGED");
    }
    var revision = ++settingsRevision,
      response = await chrome.runtime.sendMessage({ type: YTT.Messages.GET_RUNTIME_SETTINGS });
    if (!response || !response.ok || revision !== settingsRevision || pageSuspended) {
      return false;
    }
    var previous = settings;
    settings = Object.assign({}, settings, response.settings);
    var languageLoaded = await YTT.UILanguage?.load?.(settings.uiLanguage);
    if (revision !== settingsRevision || pageSuspended) {
      return false;
    }
    if (languageLoaded === false && settings.uiLanguage !== "en") {
      await YTT.UILanguage.load("en");
    }
    if (revision !== settingsRevision || pageSuspended) {
      return false;
    }
    YTT.UILanguage?.setLocale?.(settings.uiLanguage);
    playerControls?.setUILanguage(settings.uiLanguage);
    YTT.CommentTranslation?.refreshUILanguage?.();
    YTT.CommunityPostTranslation?.refreshUILanguage?.();
    YTT.VideoTitleTranslation?.refreshUILanguage?.();
    nativePanel.refreshUILanguage?.();
    panelHost.refreshUILanguage?.();
    var identityChanged =
      previous.modelId !== settings.modelId ||
      previous.targetLanguage !== settings.targetLanguage ||
      credentialsChanged ||
      translationIdentityChanged;
    var enabledChanged = previous.enabled !== settings.enabled;
    var tokenSavingChanged = previous.tokenSaving !== settings.tokenSaving;
    var deferRestart = reset && (identityChanged || enabledChanged || tokenSavingChanged);
    if (identityChanged || deferRestart) {
      subtitleSession.stop("SETTINGS_CHANGED");
    }
    nativePanel.setContext(
      getVideoId(),
      settings.modelId,
      settings.targetLanguage,
      identityChanged
    );
    if (deferRestart) {
      subtitleRestartAfterReset = getPlaybackVideoId();
      return true;
    }
    if (tokenSavingChanged) {
      subtitleSession.setTokenSaving(settings.tokenSaving);
    }
    if (subtitleSession.isExternalActive() && enabledChanged) {
      subtitleSession.setTranslationEnabled(settings.enabled === true);
    }
    if (identityChanged || (!subtitleSession.isExternalActive() && enabledChanged)) {
      subtitleRestartAfterReset = null;
      subtitleSession.start("settings").catch(function () {});
    }
    return true;
  }
  function syncExternalButtonMode() {
    if (!playerControls) {
      return;
    }
    var snap = subtitleSession.snapshot();
    if (snap.sourceType === "external") {
      playerControls.setExternalCaptionsMode({
        active: true,
        visible: snap.externalVisible === true,
        onToggle: function (nextVisible) {
          var videoId = getPlaybackVideoId();
          if (!videoId || !subtitleSession.isExternalActive()) {
            return;
          }
          subtitleSession.setExternalVisible(nextVisible);
          syncExternalButtonMode();
          if (getVideoId() !== videoId) {
            return;
          }
          chrome.runtime
            .sendMessage({
              type: YTT.Messages.EXTERNAL_SUBTITLE_UPDATE,
              videoId: videoId,
              visible: nextVisible
            })
            .catch(function () {});
        }
      });
    } else {
      playerControls.setExternalCaptionsMode({ active: false });
    }
  }
  async function restoreExternalSubtitle(videoId, revisionCheck) {
    if (!videoId || !YTT.ExternalSubtitleParser) {
      return;
    }
    try {
      var request = {
        type: YTT.Messages.EXTERNAL_SUBTITLE_GET,
        videoId: videoId
      };
      var res = await chrome.runtime.sendMessage(request);
      if (!res?.ok && !getVideoId() && revisionCheck()) {
        await YTT.Utils.sleep(400);
        if (revisionCheck()) {
          res = await chrome.runtime.sendMessage(request);
        }
      }
      if (!revisionCheck() || !res || !res.ok) {
        return;
      }
      if (!res.binding) {
        externalRestoredFor = videoId;
        if (subtitleSession.isExternalActive() || subtitleSession.snapshot().hasSavedExternal) {
          subtitleSession.clearExternalSubtitle();
          syncExternalButtonMode();
        }
        return;
      }
      var parsed = YTT.ExternalSubtitleParser.parseStoredText(
        res.binding.rawText,
        res.binding.fileName,
        res.binding.format
      );
      subtitleSession.setExternalSubtitle({
        videoId: videoId,
        fileHash: res.binding.fileHash,
        fileName: res.binding.fileName,
        format: parsed.format,
        // 忽略历史手动选择的源语言字段，统一由自动语言处理机制接管
        sourceLanguage: "und",
        offsetMs: Number.isInteger(res.binding.offsetMs) ? res.binding.offsetMs : 0,
        activeSource: res.binding.activeSource === "youtube" ? "youtube" : "external",
        visible: res.binding.visible !== false,
        cues: parsed.cues
      });
      externalRestoredFor = videoId;
      syncExternalButtonMode();
    } catch (error) {}
  }
  async function handleNavigation(retainDuringTransition = false) {
    if (pageSuspended) {
      return;
    }
    var next = getPlaybackVideoId();
    var previousVideo = playbackVideoId;
    var watchVideo = getVideoId();
    if (
      !next &&
      previousVideo &&
      !watchVideo &&
      (retainDuringTransition || missingPlaybackSince !== null || !getVideoId(lastHref))
    ) {
      missingPlaybackSince ??= Date.now();
      if (Date.now() - missingPlaybackSince < 800) {
        return;
      }
    }
    missingPlaybackSince = null;
    var revision = ++navigationRevision;
    lastHref = location.href;
    playbackVideoId = next;
    selectAppearanceFont(next);
    playbackPlayer = next ? document.getElementById("movie_player") : null;
    nativePosition.bind(playbackPlayer, playbackPlayer?.querySelector("video"));
    function currentNavigation() {
      return revision === navigationRevision && next === getPlaybackVideoId() && !pageSuspended;
    }
    if (previousVideo !== next) {
      subtitleRestartAfterReset = null;
      externalRestoredFor = null;
      panelHost.setOpen(false);
      playerControls?.setExternalCaptionsMode({ active: false });
      subtitleSession.clearExternalSubtitle();
      subtitleSession.stop(YTT.Messages.SESSION_STOPPED);
    }
    nativePanel.setContext(watchVideo, settings.modelId, settings.targetLanguage);
    if (!watchVideo) {
      panelHost.setOpen(false);
    }
    if (next) {
      playerControls?.start();
      if (previousVideo === next && subtitleSession.snapshot().hasSession) {
        subtitleSession.start("navigation").catch(function () {});
      }
    } else {
      panelHost.setOpen(false);
      styleNativePlayer(null);
      playerControls?.setExternalCaptionsMode({ active: false });
      playerControls?.stop();
      subtitleSession.stop(YTT.Messages.SESSION_STOPPED);
    }
    var alive = await bridgePing();
    if (!currentNavigation()) {
      return;
    }
    bridgeAlive = alive;
    await loadSettings();
    if (!next || !currentNavigation()) {
      return;
    }
    playerControls?.refresh();
    handleYoutubeCaptionsState(playerControls?.getState());
    if (externalRestoredFor !== next) {
      await restoreExternalSubtitle(next, currentNavigation);
    }
    if (!currentNavigation()) {
      return;
    }
    if (previousVideo && previousVideo !== next) {
      log("info", "video-changed", "Video changed", "", {});
    }
    var current = subtitleSession.snapshot();
    subtitleSession.scheduleStart(
      !current.hasSession || current.videoId !== next || current.stopped,
      "navigation"
    );
  }
  async function retranslateCurrent() {
    var descriptor = subtitleSession.prepareCacheDeletion("MANUAL_RETRANSLATE");
    if (!descriptor) {
      subtitleSession.scheduleStart(true, "manual-retry");
      return { ok: true };
    }
    await chrome.runtime
      .sendMessage({
        type: YTT.Messages.CACHE_DELETE_CURRENT,
        descriptor: descriptor
      })
      .catch(function () {});
    subtitleSession.scheduleStart(true, "manual-retry");
    return { ok: true };
  }
  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || sender.id !== chrome.runtime.id) {
      return false;
    }
    if (
      message.type === YTT.Messages.GET_MINIPLAYER_SUBTITLE_CONTEXT &&
      !sender.tab &&
      (!sender.url || sender.url === chrome.runtime.getURL("src/background/service-worker.js"))
    ) {
      sendResponse(readMiniplayerContext(message));
      return false;
    }
    if (message.type === YTT.Messages.OPEN_SETTINGS_PANEL) {
      panelHost.setOpen(true);
      sendResponse({ ok: true });
      return false;
    }
    if (
      message.type === YTT.Messages.GET_PAGE_STATUS ||
      message.type === YTT.Messages.GET_RUNTIME_STATUS
    ) {
      sendResponse(runtimeStatus());
      return false;
    }
    if (message.type === YTT.Messages.SETTINGS_UPDATED) {
      loadSettings(
        message.credentialsChanged === true,
        message.translationIdentityChanged === true,
        Boolean(message.resetRevision)
      )
        .then(function (ok) {
          sendResponse({ ok: ok });
        })
        .catch(function () {
          sendResponse({ ok: false });
        });
      return true;
    }
    if (message.type === YTT.Messages.SUBTITLE_APPEARANCE_CHANGED) {
      loadAppearance().catch(function () {});
      return false;
    }
    if (
      !getVideoId() &&
      [
        YTT.Messages.RETRY_CURRENT_SESSION,
        YTT.Messages.PRETRANSLATE_CURRENT,
        YTT.Messages.RETRY_FAILED_SUBTITLES,
        YTT.Messages.CACHE_DELETE_CURRENT,
        YTT.Messages.EXPORT_ORIGINAL_SUBTITLES,
        YTT.Messages.EXPORT_TRANSLATED_SUBTITLES
      ].includes(message.type)
    ) {
      sendResponse({ ok: false, code: YTT.Messages.CAPTIONS_DATA_UNAVAILABLE });
      return false;
    }
    if (message.type === YTT.Messages.RETRY_CURRENT_SESSION) {
      retranslateCurrent().then(sendResponse);
      return true;
    }
    if (message.type === YTT.Messages.PRETRANSLATE_CURRENT) {
      sendResponse(subtitleSession.pretranslateAll());
      return false;
    }
    if (message.type === YTT.Messages.RETRY_FAILED_SUBTITLES) {
      sendResponse(subtitleSession.retryFailed());
      return false;
    }
    if (message.type === YTT.Messages.CACHE_DELETE_CURRENT) {
      var descriptor = subtitleSession.prepareCacheDeletion("CACHE_CLEARED");
      if (!descriptor) {
        sendResponse({
          ok: false,
          code: YTT.Messages.CACHE_READ_FAILED
        });
        return false;
      }
      chrome.runtime
        .sendMessage({
          type: YTT.Messages.CACHE_DELETE_CURRENT,
          descriptor: descriptor
        })
        .then(function (result) {
          sendResponse(result);
          if (result && result.ok) {
            subtitleSession.scheduleStart(true, "cache-cleared");
          }
        })
        .catch(function () {
          sendResponse({
            ok: false,
            code: YTT.Messages.CACHE_WRITE_FAILED
          });
        });
      return true;
    }
    if (message.type === YTT.Messages.EXPORT_ORIGINAL_SUBTITLES) {
      sendResponse(subtitleSession.exportOriginal());
      return false;
    }
    if (message.type === YTT.Messages.EXPORT_TRANSLATED_SUBTITLES) {
      subtitleSession.exportTranslated(message.mode || "").then(sendResponse);
      return true;
    }
    if (message.type === YTT.Messages.GET_CAPTION_TRACK_LIST) {
      var listVideoId = getVideoId();
      if (!listVideoId) {
        sendResponse({
          ok: false,
          videoId: "",
          status: "error",
          code: YTT.Messages.NO_ACTIVE_VIDEO,
          tracks: [],
          selectedTrack: null
        });
        return false;
      }
      YTT.YouTubeCaptionReader.getTracksState(listVideoId)
        .then(function (state) {
          sendResponse(
            Object.assign(
              {
                ok: state.status !== "error",
                videoId: listVideoId
              },
              state
            )
          );
        })
        .catch(function () {
          sendResponse({
            ok: false,
            videoId: listVideoId,
            status: "error",
            code: YTT.Messages.BRIDGE_TIMEOUT,
            tracks: [],
            selectedTrack: null
          });
        });
      return true;
    }
    if (message.type === YTT.Messages.SELECT_CAPTION_TRACK) {
      var targetVideoId = getVideoId();
      if (!targetVideoId || (message.videoId && message.videoId !== targetVideoId)) {
        sendResponse({
          ok: false,
          videoId: targetVideoId || "",
          code: targetVideoId ? "VIDEO_ID_MISMATCH" : YTT.Messages.NO_ACTIVE_VIDEO,
          tracks: [],
          selectedTrack: null
        });
        return false;
      }
      YTT.YouTubeCaptionReader.selectTrack(targetVideoId, message.track)
        .then(function (result) {
          if (result && result.ok && !result.stale && getVideoId() === targetVideoId) {
            if (subtitleSession.isExternalActive()) {
              subtitleSession.switchSource("youtube");
              syncExternalButtonMode();
              chrome.runtime
                .sendMessage({
                  type: YTT.Messages.EXTERNAL_SUBTITLE_UPDATE,
                  videoId: targetVideoId,
                  activeSource: "youtube"
                })
                .catch(function () {});
            } else {
              subtitleSession.notifyTrackSelection(
                result.selectedTrack,
                result.correctedAutoTranslation
              );
            }
          }
          sendResponse(
            Object.assign(
              {
                videoId: targetVideoId
              },
              result
            )
          );
        })
        .catch(function () {
          sendResponse({
            ok: false,
            videoId: targetVideoId,
            code: YTT.Messages.BRIDGE_TIMEOUT,
            tracks: [],
            selectedTrack: null
          });
        });
      return true;
    }
    if (message.type === YTT.Messages.EXTERNAL_SUBTITLE_SAVE) {
      var saveVideoId = getVideoId();
      if (!saveVideoId || (message.videoId && message.videoId !== saveVideoId)) {
        sendResponse({ ok: false, code: "VIDEO_ID_MISMATCH" });
        return false;
      }
      chrome.runtime
        .sendMessage({
          type: YTT.Messages.EXTERNAL_SUBTITLE_SAVE,
          videoId: saveVideoId,
          fileHash: message.fileHash,
          fileName: message.fileName,
          format: message.format,
          rawText: message.rawText,
          bytes: message.bytes,
          sourceLanguage: "und",
          offsetMs: 0,
          activeSource: "external",
          visible: true
        })
        .then(function (saved) {
          if (saved && saved.ok && getVideoId() === saveVideoId && Array.isArray(message.cues)) {
            subtitleSession.setExternalSubtitle({
              videoId: saveVideoId,
              fileHash: message.fileHash,
              fileName: message.fileName,
              format: message.format,
              sourceLanguage: "und",
              offsetMs: 0,
              activeSource: "external",
              visible: true,
              cues: message.cues
            });
            syncExternalButtonMode();
          }
          sendResponse(saved || { ok: false });
        })
        .catch(function () {
          sendResponse({ ok: false, code: YTT.Messages.CACHE_WRITE_FAILED });
        });
      return true;
    }
    if (message.type === YTT.Messages.EXTERNAL_SUBTITLE_UPDATE) {
      var updVideoId = getVideoId();
      if (!updVideoId || (message.videoId && message.videoId !== updVideoId)) {
        sendResponse({ ok: false, code: "VIDEO_ID_MISMATCH" });
        return false;
      }
      if (Number.isInteger(message.offsetMs)) {
        subtitleSession.setExternalOffset(message.offsetMs);
      }
      if (message.activeSource === "external" || message.activeSource === "youtube") {
        subtitleSession.switchSource(message.activeSource);
      }
      if (typeof message.visible === "boolean") {
        subtitleSession.setExternalVisible(message.visible);
      }
      syncExternalButtonMode();
      chrome.runtime
        .sendMessage({
          type: YTT.Messages.EXTERNAL_SUBTITLE_UPDATE,
          videoId: updVideoId,
          offsetMs: message.offsetMs,
          activeSource: message.activeSource,
          visible: message.visible
        })
        .then(function (res) {
          sendResponse(res || { ok: false });
        })
        .catch(function () {
          sendResponse({ ok: false });
        });
      return true;
    }
    if (message.type === YTT.Messages.EXTERNAL_SUBTITLE_REMOVE) {
      var remVideoId = getVideoId();
      if (!remVideoId || (message.videoId && message.videoId !== remVideoId)) {
        sendResponse({ ok: false, code: "VIDEO_ID_MISMATCH" });
        return false;
      }
      chrome.runtime
        .sendMessage({ type: YTT.Messages.EXTERNAL_SUBTITLE_REMOVE, videoId: remVideoId })
        .then(function (res) {
          if (res && res.ok && getVideoId() === remVideoId) {
            subtitleSession.clearExternalSubtitle();
            syncExternalButtonMode();
          }
          sendResponse(res || { ok: false });
        })
        .catch(function () {
          sendResponse({ ok: false });
        });
      return true;
    }
    if (message.type === YTT.Messages.EXTERNAL_SUBTITLE_CHANGED) {
      var curId = getPlaybackVideoId();
      if (message.action === "remove" && message.fileHash && message.videoId === curId) {
        if (subtitleSession.snapshot().externalFileHash === message.fileHash) {
          var removalRevision = navigationRevision;
          chrome.runtime
            .sendMessage({ type: YTT.Messages.EXTERNAL_SUBTITLE_GET, videoId: curId })
            .then(function (result) {
              if (
                result?.ok &&
                result.binding?.fileHash !== message.fileHash &&
                removalRevision === navigationRevision &&
                getPlaybackVideoId() === curId &&
                subtitleSession.snapshot().externalFileHash === message.fileHash
              ) {
                subtitleSession.clearExternalSubtitle();
                syncExternalButtonMode();
              }
            })
            .catch(function () {});
        }
        return false;
      }
      if (
        message.action === "delete-all" ||
        (message.action === "remove" && message.videoId === curId)
      ) {
        subtitleSession.clearExternalSubtitle();
        syncExternalButtonMode();
      } else if (message.action === "clear-cache" && subtitleSession.isExternalActive()) {
        subtitleSession.restart("external-cache-cleared").catch(function () {});
      }
      return false;
    }
    return false;
  });

  function handleYoutubeCaptionsState(enabled) {
    if (
      Date.now() < navigationUntil ||
      (playbackVideoId && !getVideoId() && !getPlaybackVideoId())
    ) {
      return;
    }
    var next = enabled === true;
    if (youtubeCaptionsEnabled === next) {
      return;
    }
    youtubeCaptionsEnabled = next;
    log(
      next ? "success" : "info",
      "youtube-captions-state",
      next ? "YouTube captions state: ON" : "YouTube captions state: OFF",
      "",
      {}
    );
    if (!subtitleSession.isExternalActive()) {
      subtitleRestartAfterReset = null;
      subtitleSession.start(next ? "captions-on" : "captions-off").catch(function () {});
    }
  }

  // 恢复只应用配置。字幕读取及缓存访问由下一次正常播放驱动。
  function resumeSubtitlesAfterReset(event) {
    if (
      !subtitleRestartAfterReset ||
      pageSuspended ||
      event.target !== playbackPlayer?.querySelector("video") ||
      event.target.paused ||
      subtitleRestartAfterReset !== getPlaybackVideoId()
    ) {
      return;
    }
    subtitleRestartAfterReset = null;
    subtitleSession.start("playback").catch(function () {});
  }
  document.addEventListener("playing", resumeSubtitlesAfterReset, true);
  document.addEventListener("timeupdate", resumeSubtitlesAfterReset, true);

  panelHost.start();

  loadAppearance().catch(function () {});
  if (playerControls) {
    playerControls.onPlayerChange(function (player, video) {
      if (playbackVideoId && getPlaybackVideoId() === playbackVideoId) {
        playbackPlayer = player;
      }
      styleNativePlayer(
        getPlaybackVideoId() ? player : null,
        subtitleSession.snapshot().sourceLanguage
      );
      panelHost.refreshPlayer();
      subtitleSession.playerChanged(player, video);
      if (getPlaybackVideoId()) {
        nativePosition.bind(player, video);
      }
    });
    playerControls.onStateChange(handleYoutubeCaptionsState);
    playerControls.start();
    youtubeCaptionsEnabled = playerControls.getState();
  }
  window.addEventListener(
    "yt-navigate-start",
    function () {
      navigationRevision += 1;
      navigationUntil = Date.now() + 1600;
    },
    true
  );
  function finishNavigation() {
    var wasNavigating = navigationUntil !== 0;
    navigationUntil = 0;
    handleNavigation(wasNavigating).catch(function () {});
  }
  function checkPlayback() {
    if (pageSuspended) {
      return;
    }
    if (
      Date.now() >= navigationUntil &&
      (location.href !== lastHref ||
        getPlaybackVideoId() !== playbackVideoId ||
        missingPlaybackSince !== null)
    ) {
      handleNavigation().catch(function () {});
    }
  }
  window.addEventListener("yt-navigate-finish", finishNavigation, true);
  window.addEventListener("popstate", finishNavigation);
  window.addEventListener("yt-player-updated", function () {
    playerControls?.refresh();
    checkPlayback();
  });
  for (var type of ["loadedmetadata", "emptied", "playing"]) {
    document.addEventListener(
      type,
      function (event) {
        if (event.target === document.getElementById("movie_player")?.querySelector("video")) {
          checkPlayback();
        }
      },
      true
    );
  }
  window.addEventListener("pagehide", function () {
    pageSuspended = true;
    nativePosition.bind(null, null);
    selectAppearanceFont(null);
    navigationRevision += 1;
    navigationUntil = 0;
    playerControls?.setExternalCaptionsMode({ active: false });
    subtitleSession.stop(YTT.Messages.SESSION_STOPPED);
    nativePanel.detach();
  });
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) {
      pageSuspended = false;
      handleNavigation().catch(function () {});
    }
  });
  setInterval(function () {
    checkPlayback();
    nativePanel.discover();
  }, 800);
  log("info", "extension-loaded", "YTT 扩展已加载", "", {});
  handleNavigation().catch(function () {});
})();
