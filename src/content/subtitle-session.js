(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  function create(dependencies) {
    var generation = 0,
      translationSessionNumber = 0,
      session = null,
      startPromise = null,
      startingVideoId = null,
      navigationTimer = null,
      retainedSubtitles = null,
      externalContext = null;
    var getVideoId = dependencies.getVideoId,
      basePlaybackDemand = dependencies.getPlaybackDemand;
    function currentExternal() {
      return externalContext && externalContext.videoId === getVideoId() ? externalContext : null;
    }
    function isExternalActive(ext = currentExternal()) {
      return Boolean(
        ext && ext.activeSource === "external" && Array.isArray(ext.cues) && ext.cues.length
      );
    }
    function playbackDemand() {
      var ext = currentExternal();
      return isExternalActive(ext) ? ext.visible === true : basePlaybackDemand();
    }
    function subtitleDemand() {
      return playbackDemand() || (!isExternalActive() && dependencies.getPanelDemand());
    }
    function createId() {
      return crypto.randomUUID
        ? crypto.randomUUID()
        : "session-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    }
    function contextFor(value) {
      value = value || session || {};
      return {
        videoId: value.videoId || "",
        sessionIdShort: String(value.sessionNumber || YTT.Utils.shortId(value.sessionId)),
        generation: value.generation || 0
      };
    }
    function log(value, level, stage, message, code, details, source) {
      YTT.Logger.send(
        YTT.Logger.createLog(
          contextFor(value),
          level,
          source || "content",
          stage,
          message,
          code,
          details
        )
      );
    }
    function isSessionCurrent(id, videoId, valueGeneration) {
      return Boolean(
        session &&
        !session.stopped &&
        session.sessionId === id &&
        session.videoId === videoId &&
        session.generation === valueGeneration &&
        getVideoId() === videoId
      );
    }
    function updateSession(value, patch) {
      if (!value || !isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
        if (value) {
          log(
            value,
            "debug",
            "old-response-ignored",
            "Old translation response ignored",
            YTT.Messages.STALE_RESULT_IGNORED,
            {}
          );
        }
        return false;
      }
      Object.assign(value, patch || {});
      value.lastUpdatedAt = Date.now();
      if (
        dependencies.getPanelDemand() &&
        document.documentElement?.hasAttribute("data-ytt-panel-debug")
      ) {
        dependencies.onSubtitlesUpdated();
      }
      return true;
    }
    function trackIdentity(videoId, track) {
      track = track || {};
      return [
        videoId,
        track.trackKey || track.trackFingerprint || "",
        track.languageCode || "",
        track.vssId || track.id || "",
        track.kind || "",
        track.name || ""
      ].join("|");
    }

    async function readEffectiveTrack(value) {
      var reader = YTT.YouTubeCaptionReader;
      var state = await reader.getTracksState(value.videoId);
      if (
        !isSessionCurrent(value.sessionId, value.videoId, value.generation) ||
        !subtitleDemand()
      ) {
        return {};
      }
      if (!state.isAutoTranslated) {
        if (state.status !== "ready") {
          return {};
        }
        var recovered = value.autoTranslationBlocked;
        value.autoTranslationBlocked = false;
        value.restoreAttemptKey = null;
        return {
          track: state.selectedTrack || reader.chooseTrack(state.tracks),
          recovered: recovered
        };
      }
      value.autoTranslationBlocked = true;
      if (value.overlay) {
        syncPlayback(value);
      }
      var base = state.baseTrack;
      if (!playbackDemand() || !base || value.restoreAttemptKey === base.trackKey) {
        return {};
      }
      value.restoreAttemptKey = base.trackKey;
      var result = await reader.selectTrack(value.videoId, base, { restoreOriginal: true });
      if (
        !result.ok ||
        !isSessionCurrent(value.sessionId, value.videoId, value.generation) ||
        !subtitleDemand()
      ) {
        return {};
      }
      value.autoTranslationBlocked = false;
      value.restoreAttemptKey = null;
      return { track: result.selectedTrack, recovered: true };
    }

    function stopSession(reason) {
      clearTimeout(navigationTimer);
      navigationTimer = null;
      var old = session;
      if (!old || old.stopped) {
        return;
      }
      old.stopped = true;
      if (old.overlay) {
        old.overlay.stop();
        old.overlay = null;
      }
      if (old.cancelPlayerWait) {
        old.cancelPlayerWait();
        old.cancelPlayerWait = null;
      }
      clearTimeout(old.trackCheckTimer);
      old.trackCheckTimer = null;
      dependencies.onSubtitlesInvalidated();
      old.state = YTT.Constants.SESSION_STATES.STOPPED;
      old.code = reason || YTT.Messages.SESSION_STOPPED;
      if (old.trackWatchTimer) {
        clearInterval(old.trackWatchTimer);
        old.trackWatchTimer = null;
      }
      if (old.unsubscribeTrack) {
        old.unsubscribeTrack();
        old.unsubscribeTrack = null;
      }
      if (old.translationController) {
        old.translationController.stop();
      }
      old.translationController = null;
      old.captionData = null;
      old.selectedTrack = null;
      old.panelAccess = null;
      log(
        old,
        "info",
        "translation-session-cancelled",
        "Translation session #" + old.sessionNumber + " cancelled",
        old.code,
        {}
      );
    }
    function createSession(videoId, reason) {
      generation += 1;
      translationSessionNumber += 1;
      var value = {
        sessionId: createId(),
        sessionNumber: translationSessionNumber,
        videoId: videoId,
        generation: generation,
        restartReason: reason || "navigation",
        state: YTT.Constants.SESSION_STATES.IDLE,
        code: "",
        statusMessage: reason === "track-change" ? "panel.status.trackChangedRetranslating" : "",
        startedAt: Date.now(),
        lastUpdatedAt: Date.now(),
        stopped: false,
        settings: Object.assign({}, dependencies.getSettings()),
        selectedTrack: null,
        trackKey: "",
        captionData: null,
        captionFormat: "",
        translationMode: "",
        cueCount: 0,
        translatedCount: 0,
        failedCount: 0,
        currentCoverageEndMs: 0,
        translationController: null,
        overlay: null,
        video: null,
        player: null,
        unsubscribeTrack: null,
        trackWatchTimer: null,
        trackCheckPending: false,
        trackCheckTimer: null,
        autoTranslationBlocked: false,
        restoreAttemptKey: null,
        cancelPlayerWait: null,
        panelAccess: null
      };
      session = value;
      log(
        value,
        "info",
        "translation-session-created",
        "Translation session #" + value.sessionNumber + " created",
        "",
        { reason: reason || "navigation" }
      );
      return value;
    }
    function waitForPlayer(value) {
      updateSession(value, { state: YTT.Constants.SESSION_STATES.WAITING_FOR_PLAYER });
      return new Promise(function (resolve) {
        var attempts = 0,
          timer = null;
        function finish(result) {
          clearTimeout(timer);
          value.cancelPlayerWait = null;
          resolve(result);
        }
        value.cancelPlayerWait = function () {
          finish(null);
        };
        (function check() {
          if (!isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
            return finish(null);
          }
          var player = document.getElementById("movie_player"),
            video = player && player.querySelector("video");
          if (player && video) {
            return finish({
              player: player,
              video: video
            });
          }
          if (++attempts >= 50) {
            return finish(null);
          }
          timer = setTimeout(check, 200);
        })();
      });
    }
    function startTrackWatcher(value) {
      if (value.trackWatchTimer) {
        return;
      }
      async function check() {
        if (
          !isSessionCurrent(value.sessionId, value.videoId, value.generation) ||
          value.trackCheckPending
        ) {
          return;
        }
        value.trackCheckPending = true;
        try {
          var { track: selected, recovered } = await readEffectiveTrack(value);
          if (!isSessionCurrent(value.sessionId, value.videoId, value.generation) || !selected) {
            return;
          }
          var identity = trackIdentity(value.videoId, selected);
          if (
            (value.trackIdentity && identity !== value.trackIdentity) ||
            (recovered && !value.captionData)
          ) {
            value.statusMessage = "panel.status.trackChangedRetranslating";
            log(value, "info", "subtitle-track-changed", "Subtitle track changed", "", {
              languageCode:
                ((value.selectedTrack && value.selectedTrack.languageCode) || "") +
                " → " +
                (selected.languageCode || "")
            });
            retainedSubtitles = null;
            stopSession("TRACK_CHANGED");
            scheduleStart(true, "track-change");
          } else if (recovered) {
            syncPlayback(value);
          }
        } catch (error) {
        } finally {
          value.trackCheckPending = false;
        }
      }
      value.unsubscribeTrack = YTT.YouTubeCaptionReader.onTrackCapture(function () {
        if (value.trackCheckTimer !== null) {
          return;
        }
        value.trackCheckTimer = setTimeout(function () {
          value.trackCheckTimer = null;
          check();
        }, 80);
      });
      value.trackWatchTimer = setInterval(check, 1200);
    }

    async function runSession(value) {
      var playerInfo = await waitForPlayer(value);
      if (!playerInfo || !isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
        if (isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
          updateSession(value, {
            state: YTT.Constants.SESSION_STATES.ERROR,
            code: YTT.Messages.PLAYER_NOT_READY
          });
        }
        return;
      }
      value.player = playerInfo.player;
      value.video = playerInfo.video;
      value.sourceType = isExternalActive() ? "external" : "youtube";
      updateSession(value, {
        state: YTT.Constants.SESSION_STATES.WAITING_FOR_CAPTIONS,
        code: ""
      });
      syncPlayback(value);
      var retained = retainedSubtitles;
      var result;
      var ext = isExternalActive() ? currentExternal() : null;
      if (ext) {
        value.sourceType = "external";
        value.fileHash = ext.fileHash;
        value.timelineOffsetMs = Number.isInteger(ext.offsetMs) ? ext.offsetMs : 0;
        value.selectedTrack = {
          videoId: value.videoId,
          languageCode: ext.sourceLanguage || "und",
          name: ext.fileName,
          trackKey: ext.fileHash,
          trackFingerprint: ext.fileHash,
          isAutoGenerated: false
        };
        value.trackKey = ext.fileHash;
        value.trackIdentity = "external|" + value.videoId + "|" + ext.fileHash;
        result = {
          ok: true,
          source: "external-file",
          format: ext.format || "srt",
          selectedTrack: value.selectedTrack,
          captionData: {
            videoId: value.videoId,
            sourceType: "external",
            fileHash: ext.fileHash,
            sourceLanguage: ext.sourceLanguage || "und",
            trackName: ext.fileName,
            trackKey: ext.fileHash,
            trackFingerprint: ext.fileHash,
            cues: ext.cues
          }
        };
      } else {
        value.sourceType = "youtube";
        value.fileHash = "";
        value.timelineOffsetMs = 0;
        try {
          var { track: initialTrack } = await readEffectiveTrack(value);
          if (value.autoTranslationBlocked) {
            if (isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
              startTrackWatcher(value);
              updateSession(value, {
                state: YTT.Constants.SESSION_STATES.ERROR,
                code: YTT.Messages.CAPTION_TRACK_UNAVAILABLE
              });
            }
            return;
          }
          if (isSessionCurrent(value.sessionId, value.videoId, value.generation) && initialTrack) {
            value.selectedTrack = initialTrack;
            value.trackIdentity = trackIdentity(value.videoId, initialTrack);
            startTrackWatcher(value);
            if (
              retained?.videoId === value.videoId &&
              retained.sourceType !== "external" &&
              retained.trackIdentity === value.trackIdentity &&
              retained.controller.video === value.video &&
              retained.controller.targetLanguage === value.settings.targetLanguage &&
              retained.modelId === value.settings.modelId
            ) {
              result = retained.result;
            }
          }
        } catch (error) {}
        if (!isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
          return;
        }
        try {
          result ||= await YTT.YouTubeCaptionReader.load({
            videoId: value.videoId,
            sessionId: value.sessionId,
            generation: value.generation,
            context: contextFor(value),
            isCurrent: isSessionCurrent,
            isCaptionsEnabled: subtitleDemand,
            passive: !playbackDemand(),
            allowTranscriptFallback: function () {
              return playbackDemand() && !dependencies.isNativePanelEnabled();
            }
          });
        } catch (error) {
          result = {
            ok: false,
            code: (error && error.code) || YTT.Messages.CAPTION_REQUEST_FAILED
          };
        }
      }
      if (!isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
        log(
          value,
          "debug",
          "old-response-ignored",
          "Old translation response ignored",
          YTT.Messages.STALE_RESULT_IGNORED,
          {}
        );
        return;
      }
      if (!subtitleDemand()) {
        stopSession(YTT.Messages.SESSION_STOPPED);
        return;
      }
      if (!result || !result.ok) {
        updateSession(value, {
          state: YTT.Constants.SESSION_STATES.ERROR,
          code: (result && result.code) || YTT.Messages.ALL_CAPTION_SOURCES_FAILED
        });
        return;
      }
      value.selectedTrack = result.selectedTrack;
      value.trackKey =
        result.selectedTrack.trackKey ||
        result.captionData.trackKey ||
        result.selectedTrack.trackFingerprint;
      value.trackIdentity = trackIdentity(value.videoId, value.selectedTrack);
      value.captionFormat = result.format || "";
      var data = result.captionData;
      if (!data || !Array.isArray(data.cues) || !data.cues.length) {
        updateSession(value, {
          state: YTT.Constants.SESSION_STATES.ERROR,
          code: YTT.Messages.NO_VALID_CUES
        });
        return;
      }
      value.captionData = data;
      var isExternalSession = value.sourceType === "external";
      var sourceLangForMode = data.sourceLanguage || value.selectedTrack.languageCode || "und";
      value.translationMode =
        (!isExternalSession || sourceLangForMode !== "und") &&
        YTT.Utils.sourceMatchesTarget(sourceLangForMode, value.settings.targetLanguage)
          ? YTT.Constants.TRANSLATION_MODES.PASSTHROUGH
          : YTT.Constants.TRANSLATION_MODES.TRANSLATE;
      if (
        value.translationMode === YTT.Constants.TRANSLATION_MODES.TRANSLATE &&
        !YTT.Constants.isTranslationEngine(value.settings.modelId)
      ) {
        updateSession(value, {
          state: YTT.Constants.SESSION_STATES.ERROR,
          code: YTT.Messages.MODEL_UNAVAILABLE,
          statusMessage: "",
          cueCount: data.cues.length
        });
        startTrackWatcher(value);
        return;
      }
      updateSession(value, {
        state: YTT.Constants.SESSION_STATES.CAPTIONS_READY,
        code: "",
        statusMessage: "",
        cueCount: data.cues.length
      });
      try {
        const captionHash = await YTT.Utils.captionHash(data.cues);
        if (!isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
          return;
        }
        value.translationController = new YTT.TranslationController({
          video: value.video,
          cues: data.cues,
          captionData: data,
          selectedTrack: value.selectedTrack,
          captionFormat: value.captionFormat,
          sessionId: value.sessionId,
          videoId: value.videoId,
          generation: value.generation,
          sourceLanguage: data.sourceLanguage,
          modelId: value.settings.modelId,
          prepareLocal: value.restartReason === "manual-retry",
          targetLanguage: value.settings.targetLanguage,
          translationMode: value.translationMode,
          playbackDemand: playbackDemand(),
          translationEnabled: isExternalSession ? dependencies.getSettings().enabled === true : true,
          sourceType: value.sourceType,
          fileHash: value.fileHash || "",
          timelineOffsetMs: value.timelineOffsetMs || 0,
          completedTranslations:
            result === retained?.result ? retained.controller.getTranslatedEntries() : undefined,
          tokenSaving: value.settings.tokenSaving,
          trackKey: value.trackKey,
          trackFingerprint: data.trackFingerprint || value.selectedTrack.trackFingerprint,
          captionHash: captionHash,
          isCurrent: isSessionCurrent,
          isMiniplayer: dependencies.isMiniplayer,
          context: contextFor(value),
          onUpdate: function (patch) {
            if (updateSession(value, patch)) {
              dependencies.onSubtitlesUpdated();
              if (!subtitleDemand() && !value.translationController.hasPendingRequests()) {
                queueMicrotask(function () {
                  if (session === value && !value.stopped && !subtitleDemand()) {
                    startCurrent(false, "native-panel").catch(function () {});
                  }
                });
              }
            }
          }
        });
        syncPlayback(value);
        var starting = value.translationController.start();
        dependencies.onSubtitlesUpdated();
        await starting;
        if (
          value.sourceType !== "external" &&
          isSessionCurrent(value.sessionId, value.videoId, value.generation)
        ) {
          startTrackWatcher(value);
        }
      } catch (error) {
        if (isSessionCurrent(value.sessionId, value.videoId, value.generation)) {
          if (value.overlay) {
            value.overlay.stop();
            value.overlay = null;
          }
          updateSession(value, {
            state: YTT.Constants.SESSION_STATES.ERROR,
            code: YTT.Messages.OVERLAY_INIT_FAILED
          });
        }
      }
    }

    function syncPlayback(value) {
      var controller = value.translationController;
      var requested = playbackDemand();
      if (!requested) {
        value.restoreAttemptKey = null;
      }
      var enabled = requested && !value.autoTranslationBlocked;
      var miniplayer = dependencies.isMiniplayer?.() === true;
      if (!enabled && value.overlay) {
        value.overlay.stop();
        value.overlay = null;
      }
      if (enabled && value.player && value.video && !value.overlay) {
        value.overlay = new YTT.SubtitleOverlay({
          player: value.player,
          video: value.video,
          cues: [],
          targetLanguage: value.settings.targetLanguage,
          context: contextFor(value),
          fallbackToOriginal: value.sourceType === "external",
          forceHideNative: value.sourceType === "external",
          timelineOffsetMs: value.timelineOffsetMs || 0,
          isCurrent: function () {
            return isSessionCurrent(value.sessionId, value.videoId, value.generation);
          },
          isCaptionsEnabled: function () {
            return playbackDemand();
          },
          isBilingual: function () {
            return dependencies.getSettings().bilingual === true;
          },
          getTranslation: function (cueId) {
            return value.translationController
              ? value.translationController.getTranslation(cueId)
              : null;
          },
          onFirstRender: function () {
            updateSession(value, { state: YTT.Constants.SESSION_STATES.ACTIVE });
          }
        });
        value.overlay.setAppearance(dependencies.getAppearance());
        value.overlay.start();
      }
      if (value.overlay) {
        value.overlay.setMiniplayer(miniplayer);
        value.overlay.fallbackToOriginal = value.sourceType === "external";
        value.overlay.setForceHideNative(value.sourceType === "external");
        value.overlay.setTimelineOffset(
          value.sourceType === "external" ? value.timelineOffsetMs || 0 : 0
        );
      }
      if (
        controller &&
        value.overlay?.setCaptionData(
          value.captionData,
          value.translationMode === YTT.Constants.TRANSLATION_MODES.PASSTHROUGH
        )
      ) {
        dependencies.applyNativeAppearance(value.player, value.captionData.sourceLanguage);
      }
      if (miniplayer) {
        controller?.clearWatchOnlyDemand();
      }
      controller?.setPlaybackDemand(requested);
    }

    async function startCurrent(force, reason) {
      var videoId = getVideoId();
      if (!videoId || !subtitleDemand()) {
        if (session) {
          if (
            videoId &&
            session.videoId === videoId &&
            session.translationController?.hasPendingRequests() &&
            (reason === "native-panel" ||
              (reason === "captions-off" && dependencies.isNativePanelEnabled()))
          ) {
            syncPlayback(session);
            return;
          }
          if (
            videoId &&
            session.videoId === videoId &&
            session.captionFormat !== "transcript-panel" &&
            session.trackKey &&
            session.translationController
          ) {
            retainedSubtitles = {
              videoId,
              trackIdentity: session.trackIdentity,
              modelId: session.settings.modelId,
              controller: session.translationController,
              result: {
                ok: true,
                selectedTrack: session.selectedTrack,
                format: session.captionFormat,
                captionData: session.captionData
              }
            };
          }
          stopSession(
            isExternalActive()
              ? YTT.Messages.SESSION_STOPPED
              : !dependencies.getSettings().enabled
                ? "DISABLED"
                : !dependencies.getPlaybackDemand()
                  ? YTT.Messages.YOUTUBE_CAPTIONS_DISABLED
                  : YTT.Messages.SESSION_STOPPED
          );
        }
        if (!videoId) {
          session = null;
        }
        return;
      }
      if (startPromise && startingVideoId === videoId && session && !session.stopped && !force) {
        syncPlayback(session);
        return startPromise;
      }
      if (
        !force &&
        session &&
        session.videoId === videoId &&
        !session.stopped &&
        (session.translationController ||
          YTT.Constants.ACTIVE_SESSION_STATES.indexOf(session.state) >= 0)
      ) {
        syncPlayback(session);
        return;
      }
      stopSession(reason === "track-change" ? "TRACK_CHANGED" : YTT.Messages.SESSION_STOPPED);
      var value = createSession(videoId, reason);
      startingVideoId = videoId;
      var promise = runSession(value).finally(function () {
        if (startPromise === promise) {
          startPromise = null;
          startingVideoId = null;
        }
      });
      startPromise = promise;
      return promise;
    }
    function scheduleStart(force, reason) {
      clearTimeout(navigationTimer);
      navigationTimer = setTimeout(
        function () {
          navigationTimer = null;
          startCurrent(force === true, reason).catch(function () {});
        },
        reason === "track-change" ? 40 : 150
      );
    }
    function diagnostic(value) {
      var controller = value?.translationController,
        sourceLanguage = YTT.Utils.normalizeLanguageCode(
          controller?.sourceLanguage || value?.selectedTrack?.languageCode
        );
      return {
        panelDemand: dependencies.getPanelDemand(),
        playbackDemand: playbackDemand(),
        sessionPresent: Boolean(value),
        videoMatches: Boolean(value && value.videoId === getVideoId()),
        controllerAlive: controller?.isAlive() === true,
        hasTrackKey: Boolean(value?.trackKey),
        trackKeyMatches: Boolean(controller && controller.trackKey === value.trackKey),
        transcriptFallback: value?.captionFormat === "transcript-panel",
        sourceLanguage: /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/.test(sourceLanguage)
          ? sourceLanguage
          : null,
        targetLanguage: dependencies.getSettings().targetLanguage,
        targetMatches: Boolean(
          controller && controller.targetLanguage === dependencies.getSettings().targetLanguage
        ),
        modelMatches: value?.settings?.modelId === dependencies.getSettings().modelId,
        mode: value?.translationMode || null,
        state: value?.state || null,
        code: Object.hasOwn(YTT.Messages, value?.code) ? value.code : null,
        cueCount: value?.cueCount || 0,
        failedCues: value?.failedCount || 0,
        loadingCache: controller?.loadingCache === true,
        controllerHalted: controller?.halted === true
      };
    }
    function snapshot() {
      var value = session?.videoId === getVideoId() ? session : null,
        controller = value && value.translationController,
        stats = controller ? controller.getStats() : {},
        ext = currentExternal();
      return {
        hasSession: Boolean(value),
        stopped: value?.stopped === true,
        sessionId: value?.sessionId || "",
        sessionNumber: value?.sessionNumber || 0,
        videoId: value?.videoId || "",
        generation: value?.generation || generation,
        state: value?.state || YTT.Constants.SESSION_STATES.IDLE,
        code: value?.code || "",
        statusMessage: value?.statusMessage || "",
        sourceType: isExternalActive() ? "external" : "youtube",
        hasSavedExternal: Boolean(ext && ext.fileHash),
        externalFileName: ext ? ext.fileName : "",
        externalFileHash: ext ? ext.fileHash : "",
        externalCueCount: ext && Array.isArray(ext.cues) ? ext.cues.length : 0,
        externalSourceLanguage: ext ? ext.sourceLanguage || "und" : "",
        externalOffsetMs: ext && Number.isInteger(ext.offsetMs) ? ext.offsetMs : 0,
        externalVisible: ext ? ext.visible !== false : false,
        externalActiveSource: ext ? ext.activeSource : "youtube",
        captionsAvailable: Boolean(value?.captionData?.cues?.length),
        sourceLanguage: value?.captionData?.sourceLanguage || "",
        sourceLanguageLabel: value?.captionData
          ? YTT.Utils.languageLabel(value.captionData.sourceLanguage, value.selectedTrack?.name)
          : "",
        trackName: value?.selectedTrack?.name || "",
        trackKey: value?.trackKey || "",
        isAutoGenerated: value?.selectedTrack ? value.selectedTrack.isAutoGenerated === true : null,
        captionFormat: value?.captionFormat || "",
        translationMode: value?.translationMode || "",
        cueCount: stats.cueCount || value?.cueCount || 0,
        translatedCount: stats.translatedCount || value?.translatedCount || 0,
        failedCount: stats.failedCount || value?.failedCount || 0,
        currentCoverageEndMs: stats.currentCoverageEndMs || value?.currentCoverageEndMs || 0,
        windowStartMs: stats.windowStartMs || 0,
        windowEndMs: stats.windowEndMs || 0,
        prefetchRequested: stats.prefetchRequested === true,
        exportInProgress: stats.exportInProgress === true,
        exportProgress: stats.exportProgress || 0,
        offlineReady: stats.offlineReady === true,
        lastUpdatedAt: value?.lastUpdatedAt || Date.now(),
        diagnostic: diagnostic(value)
      };
    }

    function getSubtitles() {
      var value = session,
        controller = value?.translationController;
      if (
        !value ||
        value.sourceType === "external" ||
        !dependencies.getPanelDemand() ||
        value.captionFormat === "transcript-panel" ||
        !value.trackKey ||
        !controller?.isAlive()
      ) {
        return null;
      }
      // 每个会话固定一个能力对象，避免面板将每次读取误认为控制器已更换。
      if (!value.panelAccess) {
        value.panelAccess = Object.freeze({
          cues: Object.freeze(
            controller.cues.map(function (cue) {
              return Object.freeze(Object.assign({}, cue));
            })
          ),
          translationMode: value.translationMode,
          getTranslation: function (id) {
            return controller.isAlive() ? controller.getTranslation(id) : null;
          },
          setPanelCueIds: function (ids) {
            if (controller.isAlive()) {
              controller.setPanelCueIds(ids);
            }
          }
        });
      }
      return value.panelAccess;
    }

    function stop(reason) {
      retainedSubtitles = null;
      stopSession(reason);
      if (!getVideoId()) {
        session = null;
      }
    }

    function exportOriginal() {
      var value = session;
      if (
        !value?.captionData ||
        !isSessionCurrent(value.sessionId, value.videoId, value.generation)
      ) {
        return {
          ok: false,
          code: YTT.Messages.CAPTIONS_DATA_UNAVAILABLE
        };
      }
      var isExt = value.sourceType === "external",
        offsetSnapshot = isExt ? value.timelineOffsetMs || 0 : 0;
      return {
        ok: true,
        filename: value.videoId + (isExt ? "-external-original.srt" : "-original.srt"),
        srt: YTT.SubtitleExporter.buildSrt(
          value.captionData.cues,
          function (cue) {
            return cue.text;
          },
          offsetSnapshot
        )
      };
    }
    async function exportTranslated(mode) {
      var value = session,
        controller = value?.translationController;
      if (
        !value?.captionData ||
        !controller?.isAlive() ||
        !isSessionCurrent(value.sessionId, value.videoId, value.generation)
      ) {
        return {
          ok: false,
          code: YTT.Messages.CAPTIONS_DATA_UNAVAILABLE
        };
      }
      var isExt = value.sourceType === "external",
        fileSnapshot = value.fileHash || "",
        offsetSnapshot = isExt ? value.timelineOffsetMs || 0 : 0;
      var stats = controller.getStats(),
        complete = stats.translatedCount >= stats.cueCount;
      if (!complete && !mode) {
        return {
          ok: false,
          code: YTT.Messages.PARTIAL_TRANSLATION,
          translatedCount: stats.translatedCount,
          cueCount: stats.cueCount
        };
      }
      if (!complete && mode === "full") {
        try {
          await controller.translateAllForExport();
        } catch (error) {
          return {
            ok: false,
            code: error.message || YTT.Messages.TRANSLATION_INCOMPLETE
          };
        }
      }
      // 翻译 Promise 已完成也可能紧接着停止；生成文件前仍须校验原会话与外部文件/偏移快照。
      if (
        !isSessionCurrent(value.sessionId, value.videoId, value.generation) ||
        (isExt && (value.fileHash !== fileSnapshot || (currentExternal()?.fileHash || "") !== fileSnapshot))
      ) {
        return {
          ok: false,
          code: YTT.Messages.STALE_SESSION
        };
      }
      var latestOffset = isExt && currentExternal() ? currentExternal().offsetMs || 0 : offsetSnapshot;
      return {
        ok: true,
        filename:
          value.videoId +
          (isExt
            ? mode === "partial"
              ? "-external-translated-partial.srt"
              : "-external-translated.srt"
            : mode === "partial"
              ? "-translated-partial.srt"
              : "-translated.srt"),
        srt: YTT.SubtitleExporter.buildSrt(
          value.captionData.cues,
          function (cue) {
            return controller.getTranslation(cue.id) || "";
          },
          latestOffset
        )
      };
    }

    return Object.freeze({
      start: function (reason) {
        return startCurrent(false, reason);
      },
      restart: function (reason) {
        return startCurrent(true, reason);
      },
      scheduleStart: scheduleStart,
      stop: stop,
      snapshot: snapshot,
      getSubtitles: getSubtitles,
      exportOriginal: exportOriginal,
      exportTranslated: exportTranslated,
      prepareCacheDeletion: function (reason) {
        var descriptor = session?.translationController?.cacheDescriptor() || null;
        retainedSubtitles = null;
        if (descriptor) {
          stop(reason);
        }
        return descriptor;
      },
      pretranslateAll: function () {
        return (
          session?.translationController?.pretranslateAll() || {
            ok: false,
            code: YTT.Messages.CAPTIONS_DATA_UNAVAILABLE
          }
        );
      },
      retryFailed: function () {
        return session?.translationController?.retryFailed() || { ok: false };
      },
      setTokenSaving: function (enabled) {
        session?.translationController?.setTokenSaving(enabled);
      },
      applyAppearance: function () {
        session?.overlay?.setAppearance(dependencies.getAppearance());
      },
      setTranslationEnabled: function (enabled) {
        if (session && session.sourceType === "external") {
          session.settings.enabled = enabled === true;
          if (session.translationController) {
            session.translationController.setTranslationEnabled(enabled);
            session.overlay?.refresh?.();
            dependencies.onSubtitlesUpdated();
          }
        }
      },
      setExternalSubtitle: function (data) {
        if (!data || !data.videoId || data.videoId !== getVideoId()) {
          return false;
        }
        externalContext = {
          videoId: data.videoId,
          fileHash: data.fileHash,
          fileName: data.fileName,
          format: data.format || "srt",
          sourceLanguage: "und",
          offsetMs: Number.isInteger(data.offsetMs) ? data.offsetMs : 0,
          activeSource: data.activeSource === "youtube" ? "youtube" : "external",
          visible: data.visible !== false,
          cues: Array.isArray(data.cues) ? data.cues : []
        };
        if (externalContext.activeSource === "external") {
          retainedSubtitles = null;
          stopSession("EXTERNAL_SUBTITLE_SET");
          scheduleStart(true, "external-subtitle");
        }
        dependencies.onSubtitlesUpdated();
        return true;
      },
      setExternalVisible: function (visible) {
        var ext = currentExternal();
        if (!ext) {
          return false;
        }
        ext.visible = visible === true;
        if (isExternalActive()) {
          if (session && session.sourceType === "external" && !session.stopped) {
            syncPlayback(session);
          } else if (ext.visible) {
            scheduleStart(true, "external-visible");
          }
          dependencies.onSubtitlesUpdated();
        }
        return true;
      },
      setExternalOffset: function (offsetMs) {
        var ext = currentExternal();
        if (!ext) {
          return false;
        }
        var next = Number.isInteger(offsetMs) ? offsetMs : 0;
        ext.offsetMs = next;
        if (session && session.sourceType === "external" && !session.stopped) {
          session.timelineOffsetMs = next;
          session.translationController?.setTimelineOffset(next);
          session.overlay?.setTimelineOffset(next);
        }
        dependencies.onSubtitlesUpdated();
        return true;
      },
      switchSource: function (nextSource) {
        var ext = currentExternal();
        if (nextSource === "external" && ext && ext.cues.length) {
          ext.activeSource = "external";
          retainedSubtitles = null;
          stopSession("SOURCE_SWITCHED");
          scheduleStart(true, "source-external");
          dependencies.onSubtitlesUpdated();
          return true;
        }
        if (nextSource === "youtube") {
          if (ext) {
            ext.activeSource = "youtube";
          }
          retainedSubtitles = null;
          stopSession("SOURCE_SWITCHED");
          scheduleStart(true, "source-youtube");
          dependencies.onSubtitlesUpdated();
          return true;
        }
        return false;
      },
      clearExternalSubtitle: function () {
        var hadExternal = Boolean(externalContext);
        externalContext = null;
        if (hadExternal) {
          retainedSubtitles = null;
          stopSession("EXTERNAL_SUBTITLE_REMOVED");
          scheduleStart(true, "external-removed");
          dependencies.onSubtitlesUpdated();
        }
        return hadExternal;
      },
      isExternalActive: isExternalActive,
      notifyTrackSelection: function (selectedTrack, correctedAutoTranslation) {
        var videoId = getVideoId();
        if (!videoId || isExternalActive() || !subtitleDemand()) {
          return false;
        }
        var current = session && session.videoId === videoId && !session.stopped ? session : null,
          nextIdentity = selectedTrack ? trackIdentity(videoId, selectedTrack) : "";
        if (current && nextIdentity && current.trackIdentity === nextIdentity) {
          if (!correctedAutoTranslation || current.captionData) {
            if (correctedAutoTranslation) {
              current.autoTranslationBlocked = false;
              current.restoreAttemptKey = null;
              syncPlayback(current);
            }
            return false;
          }
        }
        if (current) {
          current.statusMessage = "panel.status.trackChangedRetranslating";
          log(current, "info", "subtitle-track-changed", "Subtitle track changed", "", {
            languageCode:
              ((current.selectedTrack && current.selectedTrack.languageCode) || "") +
              " → " +
              ((selectedTrack && selectedTrack.languageCode) || "")
          });
          retainedSubtitles = null;
          stopSession("TRACK_CHANGED");
        } else {
          retainedSubtitles = null;
        }
        scheduleStart(true, "track-change");
        return true;
      },
      playerChanged: function (player, video) {
        if (player && (session?.player !== player || !session?.overlay)) {
          YTT.SubtitleOverlay.clearPlayerMarkup(player);
        }
        if (
          session &&
          !session.stopped &&
          session.player &&
          (session.player !== player || session.video !== video)
        ) {
          stop("PLAYER_CHANGED");
          scheduleStart(true, "player-changed");
        }
      }
    });
  }
  YTT.SubtitleSession = Object.freeze({ create: create });
})();
