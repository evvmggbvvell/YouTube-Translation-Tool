(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};
  var CUE = Object.freeze({
    UNTRANSLATED: "UNTRANSLATED",
    QUEUED: "QUEUED",
    TRANSLATING: "TRANSLATING",
    COMPLETED: "COMPLETED",
    FAILED: "FAILED"
  });

  function requestId(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  function mapLocalDetectionError(code, status) {
    if (code === "SESSION_DESTROYED") {
      return YTT.Messages.TRANSLATION_REQUEST_ABORTED;
    }
    if (code === "SOURCE_UNDETERMINED") {
      return YTT.Messages.LOCAL_LANGUAGE_UNDETERMINED;
    }
    if (code === "NEEDS_DOWNLOAD" || code === "USER_GESTURE_REQUIRED") {
      return status === "downloading"
        ? YTT.Messages.LOCAL_LANGUAGE_PACK_DOWNLOADING
        : YTT.Messages.LOCAL_LANGUAGE_PACK_REQUIRED;
    }
    return YTT.Messages.LOCAL_TRANSLATION_UNAVAILABLE;
  }

  function TranslationController(options) {
    this.video = options.video;
    this.cues = options.cues;
    this.sessionId = options.sessionId;
    this.videoId = options.videoId;
    this.generation = options.generation;
    this.modelId = options.modelId || YTT.Constants.CHROME_LOCAL_MODEL_ID;
    this.prepareLocal = options.prepareLocal === true;
    this.sourceLanguage = options.sourceLanguage || "und";
    this.targetLanguage = options.targetLanguage || YTT.Constants.TARGET_LANGUAGE;
    this.translationMode =
      options.translationMode ||
      (YTT.Utils.sourceMatchesTarget(this.sourceLanguage, this.targetLanguage)
        ? YTT.Constants.TRANSLATION_MODES.PASSTHROUGH
        : YTT.Constants.TRANSLATION_MODES.TRANSLATE);
    this.trackKey = options.trackKey || options.trackFingerprint;
    this.trackFingerprint = options.trackFingerprint || this.trackKey;
    this.captionHash = options.captionHash;
    this.captionData = options.captionData || null;
    this.selectedTrack = options.selectedTrack || null;
    this.captionFormat = options.captionFormat || "";
    this.isCurrent = options.isCurrent;
    this.isMiniplayer = options.isMiniplayer;
    this.isCaptionsEnabled =
      typeof options.isCaptionsEnabled === "function"
        ? options.isCaptionsEnabled
        : function () {
            return true;
          };
    this.onUpdate = options.onUpdate || function () {};
    this.context = options.context || {};
    this.tokenSaving = options.tokenSaving !== false;
    this.playbackDemand = options.playbackDemand !== false;
    this.translationEnabled = options.translationEnabled !== false;
    this.sourceType = options.sourceType === "external" ? "external" : "youtube";
    this.fileHash = options.fileHash || "";
    this.timelineOffsetMs = Number.isInteger(options.timelineOffsetMs)
      ? options.timelineOffsetMs
      : 0;
    this.panelCueIds = new Set();
    this.translations = new Map();
    this.loadingCache = false;
    this.cueStates = new Map();
    this.pendingIds = new Set();
    this.failedIds = new Set();
    this.retryBatches = [];
    this.cancelledRequestIds = new Set();
    this.activeRequests = new Map();
    this.panelRequests = new Set();
    this.currentTime = Math.max(0, this.video.currentTime * 1000);
    this.windowStartMs = 0;
    this.windowEndMs = 0;
    this.stopped = false;
    this.halted = false;
    this.started = false;
    this.pumpTimer = null;
    this.batchNumber = 0;
    this.lastSeekLog = 0;
    this.lastTimeUpdate = 0;
    this.prefetchAll = false;
    this.exportInProgress = false;
    this.exportPromise = null;
    this.exportResolve = null;
    this.exportReject = null;
    this.localPreparePromise = null;
    this.localDetectAbortController = null;
    this.localPackWatchTimer = null;
    this.localPackWatchAttempts = 0;
    this.captionCachePersisted = false;
    this.cues.forEach(function (cue) {
      var translated = options.completedTranslations?.get(cue.id);
      if (translated) {
        this.translations.set(cue.id, translated);
      }
      this.cueStates.set(cue.id, translated ? CUE.COMPLETED : CUE.UNTRANSLATED);
    }, this);
    this.onSeeking = this.handleSeek.bind(this);
    this.onSeeked = this.handleSeek.bind(this);
    this.onTimeUpdate = this.handleTimeUpdate.bind(this);
    this.onMetadata = this.handleSeek.bind(this);
    this.onRateChange = this.handleTimeUpdate.bind(this);
    this.onOnline = this.handleOnline.bind(this);
    this.onOffline = this.handleOffline.bind(this);
  }

  TranslationController.prototype.log = function (level, stage, message, code, details) {
    YTT.Logger.send(
      YTT.Logger.createLog(this.context, level, "translator", stage, message, code, details)
    );
  };
  TranslationController.prototype.isAlive = function () {
    return (
      !this.stopped &&
      this.isCaptionsEnabled() &&
      this.isCurrent(this.sessionId, this.videoId, this.generation)
    );
  };
  TranslationController.prototype.isOnline = function () {
    return (
      this.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID ||
      typeof navigator === "undefined" ||
      navigator.onLine !== false
    );
  };
  TranslationController.prototype.cacheDescriptor = function () {
    if (this.sourceType === "external") {
      return {
        sourceType: "external",
        videoId: this.videoId,
        fileHash: this.fileHash,
        sourceLanguage: this.sourceLanguage,
        modelId: YTT.Constants.cacheTranslationModel(this.modelId),
        targetLanguage: this.targetLanguage,
        parserVersion: YTT.Constants.PARSER_VERSION,
        promptVersion: YTT.Constants.PROMPT_VERSION
      };
    }
    return {
      videoId: this.videoId,
      trackKey: this.trackKey,
      captionHash: this.captionHash,
      sourceLanguage: this.sourceLanguage,
      modelId: YTT.Constants.cacheTranslationModel(this.modelId),
      targetLanguage: this.targetLanguage,
      parserVersion: YTT.Constants.PARSER_VERSION,
      promptVersion: YTT.Constants.PROMPT_VERSION
    };
  };
  TranslationController.prototype.cacheCaptionData = function () {
    if (!this.captionData || !Array.isArray(this.captionData.cues)) {
      return null;
    }
    return {
      videoId: this.videoId,
      sourceLanguage: this.sourceLanguage,
      trackName:
        this.captionData.trackName ||
        (this.selectedTrack && this.selectedTrack.name) ||
        this.sourceLanguage,
      trackKey: this.trackKey,
      trackFingerprint: this.trackFingerprint,
      isAutoGenerated:
        this.captionData.isAutoGenerated === true ||
        (this.selectedTrack && this.selectedTrack.isAutoGenerated === true),
      selectedTrack: this.selectedTrack,
      format: this.captionFormat,
      cues: this.captionData.cues
    };
  };
  TranslationController.prototype.persistCaptionData = function () {
    if (this.sourceType === "external") {
      return Promise.resolve();
    }
    var self = this,
      data = this.cacheCaptionData();
    if (!data) {
      return Promise.resolve();
    }
    return chrome.runtime
      .sendMessage({
        type: YTT.Messages.CACHE_MERGE,
        descriptor: this.cacheDescriptor(),
        translations: {},
        captionData: data
      })
      .then(function (response) {
        if (self.isAlive()) {
          self.captionCachePersisted = Boolean(
            response && response.ok && response.captionCached === true
          );
        }
      })
      .catch(function () {
        if (self.isAlive()) {
          self.captionCachePersisted = false;
        }
      });
  };

  TranslationController.prototype.requiresExternalLocalDetection = function () {
    return (
      this.sourceType === "external" &&
      this.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID &&
      this.sourceLanguage === "und"
    );
  };
  TranslationController.prototype.hasTranslationDemand = function () {
    return this.translationEnabled || this.prefetchAll || this.exportInProgress;
  };
  TranslationController.prototype.hasEligibleTranslationWork = function () {
    if (!this.hasTranslationDemand()) {
      return false;
    }
    return this.cues.some(function (cue) {
      return this.cueStates.get(cue.id) === CUE.UNTRANSLATED && this.eligible(cue);
    }, this);
  };
  TranslationController.prototype.loadCache = async function () {
    this.log("info", "cache-load-started", "正在读取当前字幕轨缓存", "", {});
    try {
      var response = await chrome.runtime.sendMessage({
        type: YTT.Messages.CACHE_GET,
        descriptor: this.cacheDescriptor()
      });
      if (!this.isAlive()) {
        this.log(
          "debug",
          "old-response-ignored",
          "Old translation response ignored",
          YTT.Messages.STALE_RESULT_IGNORED,
          {}
        );
        return false;
      }
      var stored =
          response &&
          response.ok &&
          response.translations &&
          typeof response.translations === "object"
            ? response.translations
            : {},
        count = 0;
      this.cues.forEach(function (cue) {
        var translated = stored[cue.id];
        if (!this.translations.has(cue.id) && typeof translated === "string" && translated.trim()) {
          this.translations.set(cue.id, translated.trim());
          this.cueStates.set(cue.id, CUE.COMPLETED);
          count++;
        }
      }, this);
      this.log("success", "cache-load-complete", "已载入 " + count + " 条当前字幕轨缓存译文", "", {
        cachedCount: count,
        cueCount: this.cues.length
      });
      return true;
    } catch (error) {
      this.log(
        "warn",
        "cache-load-complete",
        "缓存读取失败，将继续在线翻译",
        YTT.Messages.CACHE_READ_FAILED,
        {}
      );
      return this.isAlive();
    }
  };
  TranslationController.prototype.prepareLocalSourceAndCache = function () {
    if (this.localPreparePromise) {
      return this.localPreparePromise;
    }
    var self = this;
    var abortController = typeof AbortController === "function" ? new AbortController() : null;
    this.localDetectAbortController = abortController;
    this.loadingCache = true;
    var task = (async function () {
      try {
        if (
          typeof YTT.LocalTranslator?.detectRepresentativeLanguage === "function" &&
          self.requiresExternalLocalDetection()
        ) {
          var allowDownload =
            (self.prepareLocal || self.prefetchAll) &&
            globalThis.navigator?.userActivation?.isActive === true;
          var detected = await YTT.LocalTranslator.detectRepresentativeLanguage(self.cues, {
            targetLanguage: self.targetLanguage,
            allowDownload: allowDownload,
            signal: abortController ? abortController.signal : undefined
          });
          if (
            !self.isAlive() ||
            !self.hasTranslationDemand() ||
            abortController?.signal?.aborted
          ) {
            return false;
          }
          if (!detected || !detected.ok || !detected.sourceLanguage) {
            var errCode = mapLocalDetectionError(
              detected && detected.code,
              detected && detected.status
            );
            if (errCode === YTT.Messages.TRANSLATION_REQUEST_ABORTED) {
              return false;
            }
            self.loadingCache = false;
            self.halted = true;
            self.log(
              "error",
              "local-language-detection-failed",
              "Local language detection failed",
              errCode,
              {}
            );
            self.finishExport(false, YTT.Messages.TRANSLATION_INCOMPLETE);
            self.updateStatus(YTT.Constants.SESSION_STATES.ERROR, errCode);
            return false;
          }
          self.sourceLanguage = detected.sourceLanguage;
          if (YTT.Utils.sourceMatchesTarget(self.sourceLanguage, self.targetLanguage)) {
            self.translationMode = YTT.Constants.TRANSLATION_MODES.PASSTHROUGH;
            self.loadingCache = false;
            self.cues.forEach(function (cue) {
              self.translations.set(cue.id, cue.text);
              self.cueStates.set(cue.id, CUE.COMPLETED);
            });
            self.finishExport(true);
            self.updateStatus(YTT.Constants.SESSION_STATES.ACTIVE);
            return true;
          }
        }
        await self.loadCache();
        if (!self.isAlive()) {
          return false;
        }
        self.loadingCache = false;
        self.planWindow(self.currentTime, true);
        self.updateStatus();
        self.schedulePump(0);
        return true;
      } finally {
        if (self.localPreparePromise === task) {
          self.localPreparePromise = null;
        }
        if (self.localDetectAbortController === abortController) {
          self.localDetectAbortController = null;
        }
        if (self.loadingCache && (!self.isAlive() || !self.hasTranslationDemand())) {
          self.loadingCache = false;
        }
      }
    })();
    this.localPreparePromise = task;
    return task;
  };

  TranslationController.prototype.start = async function () {
    if (this.started || this.stopped) {
      return;
    }
    this.started = true;
    this.loadingCache = true;
    this.video.addEventListener("seeking", this.onSeeking);
    this.video.addEventListener("seeked", this.onSeeked);
    this.video.addEventListener("timeupdate", this.onTimeUpdate);
    this.video.addEventListener("loadedmetadata", this.onMetadata);
    this.video.addEventListener("ratechange", this.onRateChange);
    window.addEventListener("online", this.onOnline);
    window.addEventListener("offline", this.onOffline);
    await this.persistCaptionData();
    if (!this.isAlive()) {
      return;
    }
    if (this.translationMode === YTT.Constants.TRANSLATION_MODES.PASSTHROUGH) {
      this.loadingCache = false;
      this.cues.forEach(function (cue) {
        this.translations.set(cue.id, cue.text);
        this.cueStates.set(cue.id, CUE.COMPLETED);
      }, this);
      this.log(
        "success",
        "passthrough-ready",
        "Caption language matches the target, using passthrough mode",
        "",
        { cueCount: this.cues.length }
      );
      this.finishExport(true);
      this.updateStatus(YTT.Constants.SESSION_STATES.ACTIVE);
      return;
    }
    if (this.requiresExternalLocalDetection()) {
      this.planWindow(this.currentTime, true);
      if (this.hasEligibleTranslationWork()) {
        await this.prepareLocalSourceAndCache();
        return;
      }
      this.loadingCache = false;
      this.updateStatus();
      return;
    }
    await this.loadCache();
    if (!this.isAlive()) {
      return;
    }
    this.loadingCache = false;
    this.planWindow(this.currentTime, true);
    if (!this.isOnline()) {
      this.log("info", "offline-cache-only", "当前处于离线状态，仅使用已缓存译文", "", {
        cachedCount: this.translations.size,
        cueCount: this.cues.length
      });
      this.updateStatus();
      return;
    }
    this.log("info", "translation-controller-started", "翻译调度器已启动", "", {
      cueCount: this.cues.length
    });
    this.updateStatus();
    this.schedulePump(0);
  };

  TranslationController.prototype.cancelActiveRequest = function (reason, shouldCancel) {
    this.activeRequests.forEach(function (batch, id) {
      if (this.cancelledRequestIds.has(id) || (shouldCancel && !shouldCancel(batch))) {
        return;
      }
      this.cancelledRequestIds.add(id);
      chrome.runtime
        .sendMessage({
          type: YTT.Messages.CANCEL_TRANSLATION_REQUEST,
          requestId: id,
          sessionId: this.sessionId
        })
        .catch(function () {});
      this.log(
        "info",
        "translation-api-aborted",
        "API request aborted",
        YTT.Messages.TRANSLATION_REQUEST_ABORTED,
        {
          requestId: id,
          reason: reason || "session-cancelled"
        }
      );
    }, this);
  };
  TranslationController.prototype.stop = function () {
    if (this.stopped) {
      return;
    }
    this.cancelActiveRequest("session-cancelled");
    if (this.localDetectAbortController) {
      this.localDetectAbortController.abort();
      this.localDetectAbortController = null;
    }
    this.localPreparePromise = null;
    this.clearLocalPackWatch();
    this.stopped = true;
    clearTimeout(this.pumpTimer);
    this.pumpTimer = null;
    this.video.removeEventListener("seeking", this.onSeeking);
    this.video.removeEventListener("seeked", this.onSeeked);
    this.video.removeEventListener("timeupdate", this.onTimeUpdate);
    this.video.removeEventListener("loadedmetadata", this.onMetadata);
    this.video.removeEventListener("ratechange", this.onRateChange);
    window.removeEventListener("online", this.onOnline);
    window.removeEventListener("offline", this.onOffline);
    this.retryBatches.length = 0;
    if (this.exportReject) {
      this.exportReject(new Error(YTT.Messages.SESSION_STOPPED));
    }
    this.exportInProgress = false;
    this.exportPromise = null;
    this.exportResolve = null;
    this.exportReject = null;
    this.log(
      "info",
      "translation-session-cancelled",
      "Translation session cancelled",
      YTT.Messages.SESSION_STOPPED,
      {}
    );
  };
  TranslationController.prototype.getTranslation = function (id) {
    if (this.translationEnabled === false) {
      return null;
    }
    return this.translations.get(id) || null;
  };
  TranslationController.prototype.getTranslatedEntries = function () {
    return this.translations;
  };
  TranslationController.prototype.hasPendingRequests = function () {
    return this.activeRequests.size > 0;
  };
  TranslationController.prototype.coverageEnd = function () {
    var now = Math.max(0, this.currentTime - this.timelineOffsetMs),
      end = 0;
    for (var i = 0; i < this.cues.length; i++) {
      var cue = this.cues[i];
      if (cue.endMs < now) {
        continue;
      }
      if (!this.translations.has(cue.id)) {
        break;
      }
      if (cue.endMs > end) {
        end = cue.endMs;
      }
    }
    return end;
  };
  TranslationController.prototype.getStats = function () {
    return {
      translatedCount: this.translations.size,
      failedCount: this.failedIds.size,
      cueCount: this.cues.length,
      currentCoverageEndMs: this.coverageEnd(),
      tokenSaving: this.tokenSaving,
      windowStartMs: this.windowStartMs,
      windowEndMs: this.windowEndMs,
      prefetchRequested: this.prefetchAll,
      exportInProgress: this.exportInProgress,
      exportProgress: this.translations.size,
      offlineReady:
        this.captionCachePersisted &&
        (this.translationMode === YTT.Constants.TRANSLATION_MODES.PASSTHROUGH ||
          this.translations.size >= this.cues.length)
    };
  };
  TranslationController.prototype.updateStatus = function (state, code) {
    var stats = this.getStats(),
      pending = this.cues.some(function (cue) {
        var cueState = this.cueStates.get(cue.id);
        return (
          this.eligible(cue) &&
          (cueState === CUE.UNTRANSLATED || cueState === CUE.QUEUED || cueState === CUE.TRANSLATING)
        );
      }, this),
      derived =
        this.activeRequests.size || this.exportInProgress || pending
          ? YTT.Constants.SESSION_STATES.TRANSLATING
          : stats.translatedCount
            ? YTT.Constants.SESSION_STATES.ACTIVE
            : YTT.Constants.SESSION_STATES.CAPTIONS_READY;
    this.onUpdate(
      Object.assign(
        {
          state: state || derived,
          code: code || ""
        },
        stats
      )
    );
  };

  TranslationController.prototype.planWindow = function (timeMs, force) {
    if (!this.playbackDemand || !this.tokenSaving || this.prefetchAll || this.exportInProgress) {
      return;
    }
    var next = Math.max(0, timeMs - this.timelineOffsetMs);
    if (
      !force &&
      this.windowEndMs &&
      next < this.windowEndMs - YTT.Constants.TOKEN_REFILL_THRESHOLD_MS
    ) {
      return;
    }
    this.windowStartMs = next;
    this.windowEndMs = next + YTT.Constants.TOKEN_WINDOW_MS;
    this.log(
      "info",
      "translation-window-updated",
      "Translation window updated " +
        YTT.Utils.formatTimeMs(this.windowStartMs) +
        " → " +
        YTT.Utils.formatTimeMs(this.windowEndMs),
      "",
      { coverageEndMs: this.windowEndMs }
    );
    this.updateStatus();
  };
  TranslationController.prototype.setTimelineOffset = function (offsetMs) {
    var next = Number.isInteger(offsetMs) ? offsetMs : 0;
    if (this.timelineOffsetMs === next) {
      return;
    }
    this.timelineOffsetMs = next;
    this.currentTime = Math.max(0, this.video.currentTime * 1000);
    if (this.playbackDemand) {
      this.planWindow(this.currentTime, true);
      if (this.translationEnabled) {
        this.schedulePump(0);
      }
    }
  };
  TranslationController.prototype.setTranslationEnabled = function (enabled) {
    var next = enabled === true;
    if (this.translationEnabled === next) {
      return;
    }
    this.translationEnabled = next;
    if (next) {
      this.halted = false;
      this.currentTime = Math.max(0, this.video.currentTime * 1000);
      this.planWindow(this.currentTime, true);
      this.schedulePump(0);
    } else {
      this.cancelActiveRequest("translation-disabled");
      if (this.localDetectAbortController) {
        this.localDetectAbortController.abort();
        this.localDetectAbortController = null;
      }
      this.localPreparePromise = null;
      this.clearLocalPackWatch();
      this.loadingCache = false;
      this.updateStatus();
    }
  };
  TranslationController.prototype.setPlaybackDemand = function (enabled) {
    if (this.playbackDemand === enabled) {
      if (enabled) {
        this.schedulePump(0);
      }
      return;
    }
    this.playbackDemand = enabled;
    if (enabled) {
      this.currentTime = Math.max(0, this.video.currentTime * 1000);
      this.planWindow(this.currentTime, true);
      this.schedulePump(0);
    } else {
      this.prefetchAll = false;
      this.finishExport(false, YTT.Messages.SESSION_STOPPED);
    }
  };
  TranslationController.prototype.clearWatchOnlyDemand = function () {
    this.prepareLocal = false;
    if (!this.panelCueIds.size && !this.prefetchAll && !this.exportInProgress) {
      return;
    }
    this.setPanelCueIds([]);
    this.prefetchAll = false;
    this.finishExport(false, YTT.Messages.SESSION_STOPPED);
    this.planWindow(this.currentTime, true);
    this.cancelActiveRequest("watch-only-demand-ended", (batch) =>
      batch.some((cue) => !this.eligible(cue))
    );
    this.updateStatus();
  };
  TranslationController.prototype.setPanelCueIds = function (ids) {
    var next = new Set(ids);
    if (next.size === this.panelCueIds.size && [...next].every((id) => this.panelCueIds.has(id))) {
      return;
    }
    this.panelCueIds = next;
    this.schedulePump(0);
  };
  TranslationController.prototype.setTokenSaving = function (enabled) {
    var next = enabled === true;
    if (this.tokenSaving === next) {
      return;
    }
    this.tokenSaving = next;
    this.prefetchAll = false;
    if (next && this.playbackDemand) {
      this.cancelActiveRequest("token-mode-changed", (batch) =>
        batch.every((cue) => !this.panelCueIds.has(cue.id))
      );
      this.planWindow(this.currentTime, true);
    } else {
      this.windowStartMs = 0;
      this.windowEndMs = 0;
    }
    this.updateStatus();
    this.schedulePump(0);
  };
  TranslationController.prototype.pretranslateAll = function () {
    if (!this.started || this.stopped) {
      return {
        ok: false,
        code: YTT.Messages.SESSION_STOPPED
      };
    }
    if (!this.isOnline()) {
      return {
        ok: false,
        code: YTT.Messages.NETWORK_ERROR,
        offline: true
      };
    }
    this.prefetchAll = true;
    var remaining = this.cues.filter(function (cue) {
      return !this.translations.has(cue.id);
    }, this).length;
    this.log("info", "offline-prefetch-started", "已开始预翻译整条字幕，完成后可离线播放", "", {
      cachedCount: this.translations.size,
      remainingCount: remaining,
      cueCount: this.cues.length
    });
    this.updateStatus(
      remaining ? YTT.Constants.SESSION_STATES.TRANSLATING : YTT.Constants.SESSION_STATES.ACTIVE
    );
    if (remaining) {
      this.schedulePump(0);
    }
    return {
      ok: true,
      remainingCount: remaining,
      offlineReady: this.getStats().offlineReady
    };
  };
  TranslationController.prototype.clearLocalPackWatch = function () {
    if (this.localPackWatchTimer !== null) {
      clearTimeout(this.localPackWatchTimer);
      this.localPackWatchTimer = null;
    }
    this.localPackWatchAttempts = 0;
  };
  TranslationController.prototype.scheduleLocalPackAvailabilityWatch = function () {
    var self = this;
    if (
      !this.isAlive() ||
      !this.halted ||
      this.localPackWatchTimer !== null ||
      this.modelId !== YTT.Constants.CHROME_LOCAL_MODEL_ID ||
      !this.sourceLanguage ||
      this.sourceLanguage === "und" ||
      typeof YTT.LocalTranslator?.checkPairAvailability !== "function"
    ) {
      return;
    }
    if (this.localPackWatchAttempts >= 24) {
      this.clearLocalPackWatch();
      return;
    }
    this.localPackWatchAttempts += 1;
    // 语言包正在下载时以有限低频检查可用性，就绪后自动恢复字幕翻译，不触发重复下载。
    this.localPackWatchTimer = setTimeout(async function () {
      self.localPackWatchTimer = null;
      if (!self.isAlive() || !self.halted) {
        self.clearLocalPackWatch();
        return;
      }
      var availability;
      try {
        availability = await YTT.LocalTranslator.checkPairAvailability(
          self.sourceLanguage,
          self.targetLanguage
        );
      } catch (error) {
        self.clearLocalPackWatch();
        return;
      }
      if (!self.isAlive() || !self.halted) {
        self.clearLocalPackWatch();
        return;
      }
      if (availability?.status === "available") {
        self.retryFailed();
        return;
      }
      if (availability?.status === "downloading") {
        self.scheduleLocalPackAvailabilityWatch();
        return;
      }
      self.clearLocalPackWatch();
      if (availability?.status === "unavailable") {
        self.updateStatus(
          YTT.Constants.SESSION_STATES.ERROR,
          YTT.Messages.LOCAL_LANGUAGE_PAIR_UNAVAILABLE
        );
      } else if (availability?.status === "downloadable") {
        self.updateStatus(
          YTT.Constants.SESSION_STATES.ERROR,
          YTT.Messages.LOCAL_LANGUAGE_PACK_REQUIRED
        );
      }
    }, 2500);
  };
  TranslationController.prototype.retryFailed = function () {
    this.clearLocalPackWatch();
    this.prepareLocal = true;
    this.failedIds.forEach(function (id) {
      this.cueStates.set(id, CUE.UNTRANSLATED);
    }, this);
    var count = this.failedIds.size;
    this.failedIds.clear();
    this.halted = false;
    this.schedulePump(0);
    return {
      ok: true,
      retryCount: count
    };
  };
  TranslationController.prototype.translateAllForExport = function () {
    var self = this;
    if (!this.started || this.stopped) {
      return Promise.reject(new Error(YTT.Messages.SESSION_STOPPED));
    }
    if (!this.isOnline()) {
      return Promise.reject(new Error(YTT.Messages.NETWORK_ERROR));
    }
    if (this.translations.size >= this.cues.length) {
      return Promise.resolve(this.translations);
    }
    if (this.exportInProgress) {
      return this.exportPromise;
    }
    // 同一任务的所有调用方共享结算，停止/失败后不留下轮询或误接下一次导出。
    var promise = new Promise(function (resolve, reject) {
      self.exportResolve = resolve;
      self.exportReject = reject;
    });
    this.exportPromise = promise;
    this.retryFailed();
    this.exportInProgress = true;
    this.log("info", "full-translation-export-started", "Full translation export started", "", {
      translatedCount: this.translations.size,
      cueCount: this.cues.length
    });
    this.updateStatus(YTT.Constants.SESSION_STATES.TRANSLATING);
    this.schedulePump(0);
    return promise;
  };
  TranslationController.prototype.finishExport = function (ok, code) {
    if (!this.exportInProgress) {
      return;
    }
    this.exportInProgress = false;
    var resolve = this.exportResolve,
      reject = this.exportReject;
    this.exportPromise = null;
    this.exportResolve = null;
    this.exportReject = null;
    if (!this.isAlive()) {
      if (reject) {
        reject(new Error(YTT.Messages.SESSION_STOPPED));
      }
      return;
    }
    if (ok) {
      this.log(
        "success",
        "full-translation-export-completed",
        "Full translation export completed",
        "",
        {
          translatedCount: this.translations.size,
          cueCount: this.cues.length
        }
      );
      if (resolve) {
        resolve(this.translations);
      }
    } else if (reject) {
      reject(new Error(code || YTT.Messages.TRANSLATION_INCOMPLETE));
    }
    this.planWindow(this.currentTime, true);
    this.updateStatus(
      ok ? YTT.Constants.SESSION_STATES.ACTIVE : YTT.Constants.SESSION_STATES.ERROR,
      ok ? "" : code
    );
  };

  TranslationController.prototype.handleOnline = function () {
    if (!this.isAlive()) {
      return;
    }
    this.log("info", "online-resumed", "网络已恢复，继续翻译字幕", "", {});
    this.schedulePump(0);
  };
  TranslationController.prototype.handleOffline = function () {
    if (this.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID) {
      return;
    }
    clearTimeout(this.pumpTimer);
    this.pumpTimer = null;
    if (!this.isAlive()) {
      return;
    }
    this.log(
      "info",
      "offline-cache-only",
      "网络不可用，仅使用已缓存译文",
      YTT.Messages.NETWORK_ERROR,
      {
        cachedCount: this.translations.size,
        cueCount: this.cues.length
      }
    );
    this.updateStatus();
  };
  TranslationController.prototype.handleSeek = function () {
    if (!this.isAlive() || !this.playbackDemand) {
      return;
    }
    this.currentTime = Math.max(0, this.video.currentTime * 1000);
    this.cancelActiveRequest("seek", (batch) =>
      batch.every((cue) => !this.panelCueIds.has(cue.id))
    );
    this.retryBatches.length = 0;
    this.planWindow(this.currentTime, true);
    if (Date.now() - this.lastSeekLog > 300) {
      this.lastSeekLog = Date.now();
      this.log(
        "info",
        "seek-detected",
        "Seek detected " + YTT.Utils.formatTimeMs(this.currentTime),
        "",
        { coverageEndMs: this.currentTime }
      );
    }
    this.schedulePump(0);
  };
  TranslationController.prototype.handleTimeUpdate = function () {
    if (!this.playbackDemand) {
      return;
    }
    var now = Date.now();
    this.currentTime = Math.max(0, this.video.currentTime * 1000);
    if (now - this.lastTimeUpdate < 1000) {
      return;
    }
    this.lastTimeUpdate = now;
    this.planWindow(this.currentTime, false);
    this.schedulePump(0);
  };
  TranslationController.prototype.eligible = function (cue) {
    return this.cuePriority(cue) < Infinity;
  };
  TranslationController.prototype.cuePriority = function (cue) {
    var effectiveNow = Math.max(0, this.currentTime - this.timelineOffsetMs);
    if (
      this.playbackDemand &&
      this.translationEnabled &&
      cue.endMs >= (this.tokenSaving ? this.windowStartMs : effectiveNow) - 5000 &&
      cue.startMs <=
        (this.tokenSaving ? this.windowEndMs : effectiveNow + YTT.Constants.TOKEN_WINDOW_MS)
    ) {
      return 0;
    }
    if (this.panelCueIds.has(cue.id)) {
      return 1;
    }
    if (
      (this.playbackDemand && this.translationEnabled && !this.tokenSaving) ||
      this.prefetchAll ||
      this.exportInProgress
    ) {
      return 2;
    }
    return Infinity;
  };
  TranslationController.prototype.buildBatchFrom = function (seedItems, priority) {
    var batch = [],
      chars = 0,
      firstStart = null,
      limit = priority === 1 && this.playbackDemand ? 5 : 15;
    for (var i = 0; i < seedItems.length && batch.length < limit; i++) {
      var cue = seedItems[i].cue || seedItems[i];
      if (this.cueStates.get(cue.id) !== CUE.UNTRANSLATED || !this.eligible(cue)) {
        continue;
      }
      if (batch.length && chars + cue.text.length > 2400) {
        break;
      }
      if (batch.length && Math.abs(cue.startMs - firstStart) > 90000) {
        break;
      }
      chars += cue.text.length;
      firstStart = firstStart === null ? cue.startMs : firstStart;
      batch.push(cue);
      if (cue.text.length > 2400) {
        break;
      }
    }
    batch.forEach(function (cue) {
      this.cueStates.set(cue.id, CUE.QUEUED);
    }, this);
    return batch;
  };
  TranslationController.prototype.buildNextBatch = function (playbackOnly = false) {
    this.retryBatches = this.retryBatches
      .map((batch) => batch.filter((cue) => this.eligible(cue)))
      .filter((batch) => batch.length);
    if (!playbackOnly && !this.panelCueIds.size) {
      while (this.retryBatches.length) {
        var retry = this.buildBatchFrom(this.retryBatches.shift());
        if (retry.length) {
          return retry;
        }
      }
      if (this.prefetchAll || this.exportInProgress) {
        return this.buildBatchFrom(this.cues);
      }
    }
    var candidates = [[], [], []];
    for (var cue of this.cues) {
      if (this.cueStates.get(cue.id) === CUE.UNTRANSLATED) {
        var cuePriority = this.cuePriority(cue);
        if (
          (!playbackOnly || cuePriority === 0) &&
          (cuePriority !== 1 || !this.panelRequests.size)
        ) {
          candidates[cuePriority]?.push(cue);
        }
      }
    }
    var priority = candidates.findIndex((group) => group.length);
    if (priority === -1) {
      return [];
    }
    for (var i = 0; i < this.retryBatches.length; i++) {
      var batch = this.retryBatches[i];
      var remaining = batch.filter((cue) => this.cueStates.get(cue.id) === CUE.UNTRANSLATED);
      var matching = remaining.filter((cue) => this.cuePriority(cue) === priority);
      if (matching.length) {
        var selected = this.buildBatchFrom(matching, priority);
        this.retryBatches[i] = remaining.filter(
          (cue) => this.cueStates.get(cue.id) === CUE.UNTRANSLATED
        );
        return selected;
      }
    }
    return this.buildBatchFrom(candidates[priority], priority);
  };
  TranslationController.prototype.contextFor = function (batch) {
    var first = this.cues.indexOf(batch[0]),
      last = this.cues.indexOf(batch[batch.length - 1]);
    return {
      before: this.cues.slice(Math.max(0, first - 2), first).map(function (cue) {
        return {
          id: cue.id,
          text: cue.text
        };
      }),
      after: this.cues.slice(last + 1, last + 3).map(function (cue) {
        return {
          id: cue.id,
          text: cue.text
        };
      })
    };
  };
  TranslationController.prototype.schedulePump = function (delay) {
    var self = this;
    if (!this.isAlive() || this.halted || this.loadingCache || this.pumpTimer) {
      return;
    }
    this.pumpTimer = setTimeout(
      function () {
        self.pumpTimer = null;
        self.pumpQueue();
      },
      Math.max(0, delay || 0)
    );
  };

  TranslationController.prototype.pumpQueue = function () {
    if (!this.isAlive() || this.halted || this.loadingCache || !this.isOnline()) {
      return Promise.resolve();
    }
    if (this.requiresExternalLocalDetection() && this.hasEligibleTranslationWork()) {
      return this.prepareLocalSourceAndCache();
    }
    var limit =
        !this.playbackDemand || (this.tokenSaving && !this.prefetchAll && !this.exportInProgress)
          ? 1
          : 3,
      tasks = [],
      batch;
    while (this.activeRequests.size < limit && (batch = this.buildNextBatch()).length) {
      tasks.push(this.translateBatch(batch));
    }
    if (
      limit === 1 &&
      this.playbackDemand &&
      this.activeRequests.size === 1 &&
      this.panelRequests.size === 1 &&
      (batch = this.buildNextBatch(true)).length
    ) {
      // 保留阅读区的在途批次，给新出现的播放字幕留一个请求位置。
      tasks.push(this.translateBatch(batch));
    }
    if (tasks.length) {
      return Promise.all(tasks);
    }
    if (!this.activeRequests.size) {
      if (this.exportInProgress) {
        if (this.translations.size >= this.cues.length) {
          this.finishExport(true);
        } else if (this.failedIds.size) {
          this.finishExport(false, YTT.Messages.TRANSLATION_INCOMPLETE);
        }
      }
      if (this.prefetchAll && this.translations.size >= this.cues.length) {
        this.log("success", "offline-prefetch-complete", "整条字幕已翻译并缓存，可离线播放", "", {
          translatedCount: this.translations.size,
          cueCount: this.cues.length
        });
      }
      this.updateStatus(YTT.Constants.SESSION_STATES.ACTIVE);
    }
    return Promise.resolve();
  };

  TranslationController.prototype.translateBatch = async function (batch) {
    batch.forEach(function (cue) {
      this.cueStates.set(cue.id, CUE.TRANSLATING);
      this.pendingIds.add(cue.id);
    }, this);
    this.batchNumber++;
    var batchNumber = this.batchNumber,
      request = requestId("translation"),
      requestSessionId = this.sessionId,
      context = this.contextFor(batch),
      items = batch.map(function (cue) {
        return {
          id: cue.id,
          text: cue.text
        };
      });
    this.activeRequests.set(request, batch);
    if (this.cuePriority(batch[0]) === 1) {
      this.panelRequests.add(request);
    }
    this.log(
      "info",
      "translation-batch-started",
      "正在翻译第 " + batchNumber + " 批，共 " + batch.length + " 条",
      "",
      {
        batchNumber: batchNumber,
        requestedCount: batch.length,
        requestId: request
      }
    );
    this.updateStatus(YTT.Constants.SESSION_STATES.TRANSLATING);
    var response;
    try {
      response = await chrome.runtime.sendMessage({
        type: YTT.Messages.TRANSLATE_SUBTITLE_BATCH,
        requestId: request,
        sessionId: requestSessionId,
        videoId: this.videoId,
        generation: this.generation,
        descriptor: this.cacheDescriptor(),
        sourceLanguage: this.sourceLanguage,
        ...(this.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID &&
        (this.prepareLocal || this.prefetchAll) &&
        globalThis.navigator?.userActivation?.isActive === true
          ? { prepareLocal: true }
          : {}),
        targetLanguage: this.targetLanguage,
        contextBefore: context.before,
        itemsToTranslate: items,
        contextAfter: context.after
      });
    } catch (error) {
      response = {
        ok: false,
        code:
          error && /context invalidated/i.test(error.message || "")
            ? YTT.Messages.EXTENSION_CONTEXT_INVALIDATED
            : YTT.Messages.MESSAGE_PORT_CLOSED,
        splitRecommended: true
      };
    }
    var wasCancelled = this.cancelledRequestIds.has(request);
    this.cancelledRequestIds.delete(request);
    this.activeRequests.delete(request);
    this.panelRequests.delete(request);
    batch.forEach(function (cue) {
      this.pendingIds.delete(cue.id);
    }, this);
    // 切换字幕轨或跳转进度后，迟到的译文不能写入当前字幕。
    if (!this.isAlive() || requestSessionId !== this.sessionId || wasCancelled) {
      batch.forEach(function (cue) {
        if (this.cueStates.get(cue.id) === CUE.TRANSLATING) {
          this.cueStates.set(cue.id, CUE.UNTRANSLATED);
        }
      }, this);
      this.log(
        "debug",
        "old-response-ignored",
        "Old translation response ignored",
        YTT.Messages.STALE_RESULT_IGNORED,
        { requestId: request }
      );
      if (this.isAlive()) {
        this.schedulePump(0);
      }
      return;
    }
    var validation =
      response && response.ok
        ? YTT.Utils.validateTranslations(response.data, items)
        : {
            ok: false,
            code: response && response.code
          };
    if (validation.ok) {
      validation.translations.forEach(function (item) {
        this.translations.set(item.id, item.translatedText);
        this.cueStates.set(item.id, CUE.COMPLETED);
        this.failedIds.delete(item.id);
      }, this);
      this.log("success", "translation-batch-complete", "Batch " + batchNumber + " completed", "", {
        batchNumber: batchNumber,
        translatedCount: validation.translations.length,
        requestedCount: batch.length
      });
    } else {
      var code = validation.code || YTT.Messages.TRANSLATION_REQUEST_FAILED;
      if (code === YTT.Messages.TRANSLATION_REQUEST_ABORTED) {
        batch.forEach(function (cue) {
          this.cueStates.set(cue.id, CUE.UNTRANSLATED);
        }, this);
      } else {
        var fatal =
            [
              YTT.Messages.EMPTY_API_KEY,
              YTT.Messages.INVALID_API_KEY,
              YTT.Messages.MODEL_UNAVAILABLE,
              YTT.Messages.LOCAL_TRANSLATION_UNAVAILABLE,
              YTT.Messages.LOCAL_LANGUAGE_PAIR_UNAVAILABLE,
              YTT.Messages.LOCAL_LANGUAGE_PACK_REQUIRED,
              YTT.Messages.LOCAL_LANGUAGE_PACK_DOWNLOADING
            ].indexOf(code) >= 0,
          splittable =
            batch.length > 1 &&
            !fatal &&
            code !== "CONTENT_FILTER" &&
            code !== YTT.Messages.RATE_LIMITED &&
            code !== YTT.Messages.LOCAL_TRANSLATION_BUSY;
        batch.forEach(function (cue) {
          this.cueStates.set(cue.id, CUE.UNTRANSLATED);
        }, this);
        if (splittable) {
          if (code === YTT.Messages.TRANSLATION_ID_MISMATCH) {
            this.retryBatches.unshift.apply(
              this.retryBatches,
              batch.map(function (cue) {
                return [cue];
              })
            );
          } else {
            var middle = Math.ceil(batch.length / 2);
            this.retryBatches.unshift(batch.slice(0, middle), batch.slice(middle));
          }
        } else {
          batch.forEach(function (cue) {
            this.cueStates.set(cue.id, CUE.FAILED);
            this.failedIds.add(cue.id);
          }, this);
          if (fatal) {
            this.halted = true;
          }
        }
        this.log("error", "translation-api-failed", "API request failed", code, {
          batchNumber: batchNumber,
          failedCount: splittable ? 0 : batch.length
        });
      }
    }
    if (this.halted) {
      this.cancelActiveRequest("fatal-error");
      this.finishExport(false, YTT.Messages.TRANSLATION_INCOMPLETE);
    }
    this.updateStatus(
      this.halted ? YTT.Constants.SESSION_STATES.ERROR : null,
      this.halted ? validation.code : ""
    );
    if (this.halted && validation.code === YTT.Messages.LOCAL_LANGUAGE_PACK_DOWNLOADING) {
      this.scheduleLocalPackAvailabilityWatch();
    }
    if (!this.halted) {
      this.schedulePump(
        response?.code === YTT.Messages.TRANSLATION_REQUEST_ABORTED && this.isMiniplayer?.()
          ? 800
          : 100
      );
    }
  };

  YTT.TranslationController = TranslationController;
  YTT.CueTranslationState = CUE;
})();
