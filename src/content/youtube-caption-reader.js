(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};
  var pending = new Map(),
    captureWaiters = new Map(),
    trackListeners = new Set();

  function requestId(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  function currentVideoId() {
    try {
      return location.pathname === "/watch"
        ? new URL(location.href).searchParams.get("v")
        : YTT.YouTubePlayerControls?.getMiniplayerContext()?.videoId || null;
    } catch (error) {
      return null;
    }
  }
  function bridgeRequest(type, responseType, videoId, timeoutMs, extra) {
    var id = requestId(type.toLowerCase());
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        pending.delete(id);
        resolve({
          ok: false,
          code: YTT.Messages.BRIDGE_TIMEOUT
        });
      }, timeoutMs);
      pending.set(id, function (data) {
        clearTimeout(timer);
        pending.delete(id);
        resolve(data);
      });
      window.postMessage(
        Object.assign(
          {
            namespace: YTT.Constants.PAGE_BRIDGE_NAMESPACE,
            type: type,
            requestId: id,
            videoId: videoId
          },
          extra || {}
        ),
        location.origin
      );
    });
  }
  function safeCapture(data) {
    return (
      data &&
      typeof data.captureId === "string" &&
      data.captureId.length <= 80 &&
      typeof data.videoId === "string" &&
      data.videoId.length <= 20 &&
      (data.source === "xhr" || data.source === "fetch") &&
      data.request &&
      typeof data.request === "object" &&
      data.response &&
      typeof data.response === "object" &&
      Number.isFinite(data.response.status) &&
      typeof data.response.body === "string" &&
      data.response.body.length <= YTT.Constants.CAPTION_BODY_MAX_BYTES
    );
  }
  window.addEventListener("message", function (event) {
    var data = event.data;
    if (
      event.source !== window ||
      event.origin !== location.origin ||
      !data ||
      data.namespace !== YTT.Constants.PAGE_BRIDGE_NAMESPACE ||
      typeof data.type !== "string"
    ) {
      return;
    }
    if (data.type === YTT.Messages.APPEND_DIAGNOSTIC_LOG && data.entry) {
      YTT.Logger.send(data.entry);
      return;
    }
    if (data.type === YTT.Messages.YST_NATIVE_CAPTION_RESPONSE) {
      if (!safeCapture(data)) {
        return;
      }
      if (data.videoId !== currentVideoId()) {
        YTT.Logger.send(
          YTT.Logger.createLog(
            { videoId: currentVideoId() || "" },
            "debug",
            "caption-reader",
            "stale-result-ignored",
            "已忽略其他视频预加载的字幕响应",
            "VIDEO_ID_MISMATCH",
            {
              status: data.response.status,
              bodyLength: data.response.body.length
            }
          )
        );
        return;
      }
      var waiters = captureWaiters.get(data.videoId) || [];
      if (!data.request.isTranslated) {
        waiters.slice().forEach(function (resolve) {
          resolve(data);
        });
      }
      trackListeners.forEach(function (listener) {
        try {
          listener(data);
        } catch (error) {}
      });
      return;
    }
    if (typeof data.requestId !== "string") {
      return;
    }
    var resolver = pending.get(data.requestId);
    if (!resolver || data.videoId !== currentVideoId()) {
      return;
    }
    if (
      [
        YTT.Messages.CAPTION_TRACKS_RESULT,
        YTT.Messages.CAPTION_TRACK_SET_RESULT,
        YTT.Messages.RESPONSE_CAPTURED_CAPTIONS,
        YTT.Messages.RESPONSE_TRANSCRIPT_PANEL,
        YTT.Messages.PAGE_BRIDGE_PONG
      ].indexOf(data.type) < 0
    ) {
      return;
    }
    resolver(data);
  });
  function waitForCapture(videoId, timeoutMs, isCurrent) {
    return new Promise(function (resolve) {
      var timer, checker;
      function done(value) {
        clearTimeout(timer);
        clearInterval(checker);
        var list = captureWaiters.get(videoId) || [];
        captureWaiters.set(
          videoId,
          list.filter(function (item) {
            return item !== done;
          })
        );
        resolve(value);
      }
      var list = captureWaiters.get(videoId) || [];
      list.push(done);
      captureWaiters.set(videoId, list);
      timer = setTimeout(function () {
        done(null);
      }, timeoutMs);
      checker = setInterval(function () {
        if (!isCurrent()) {
          done({ stale: true });
        }
      }, 200);
    });
  }
  function isValidTrack(track) {
    return (
      track &&
      typeof track === "object" &&
      typeof track.baseUrl === "string" &&
      track.baseUrl.trim() &&
      typeof track.languageCode === "string"
    );
  }
  function isTranslated(track) {
    return Boolean(
      track.translationLanguage ||
      track.isTranslatedTrack === true ||
      /[?&]tlang=/.test(track.baseUrl || "")
    );
  }
  function chooseTrack(tracks) {
    var original = tracks.filter(function (track) {
      return isValidTrack(track) && !isTranslated(track);
    });
    function first(list, predicate) {
      for (var i = 0; i < list.length; i++) {
        if (predicate(list[i])) {
          return list[i];
        }
      }
      return null;
    }
    return (
      first(original, function (track) {
        return track.isSelected === true;
      }) ||
      first(original, function (track) {
        return !YTT.Utils.isChineseLanguage(track.languageCode) && !track.isAutoGenerated;
      }) ||
      first(original, function (track) {
        return !YTT.Utils.isChineseLanguage(track.languageCode) && track.isAutoGenerated;
      }) ||
      first(original, function (track) {
        return !YTT.Utils.isChineseLanguage(track.languageCode);
      }) ||
      first(original, function () {
        return true;
      })
    );
  }
  function matchTrack(capture, tracks, selected) {
    var request = capture.request || {},
      best = null,
      score = -1;
    tracks.forEach(function (track) {
      if (!isValidTrack(track)) {
        return;
      }
      var value = 0;
      if (track === selected || track.trackFingerprint === selected.trackFingerprint) {
        value += 8;
      }
      if (request.languageCode && request.languageCode === track.languageCode) {
        value += 5;
      }
      if (request.vssId && request.vssId === track.vssId) {
        value += 6;
      }
      if (request.kind && request.kind === track.kind) {
        value += 2;
      }
      if (!request.isTranslated && !isTranslated(track)) {
        value += 3;
      }
      if (value > score) {
        score = value;
        best = track;
      }
    });
    return best || selected;
  }
  function candidateScore(capture, selected) {
    var request = capture.request || {},
      response = capture.response || {},
      score = 0;
    if (capture.videoId === selected.videoId) {
      score += 100;
    }
    if (response.status >= 200 && response.status < 300) {
      score += 30;
    }
    if (typeof response.body === "string" && response.body.trim()) {
      score += 25;
    }
    if (request.languageCode && request.languageCode === selected.languageCode) {
      score += 15;
    }
    if (request.vssId && selected.vssId && request.vssId === selected.vssId) {
      score += 18;
    }
    if (!request.isTranslated) {
      score += 10;
    }
    if (request.kind === selected.kind) {
      score += 4;
    }
    score += Math.min(5, (capture.capturedAt || 0) / 1e13);
    return score;
  }
  function safeTrack(track, videoId) {
    var value = Object.assign({}, track, {
      videoId: videoId,
      baseUrl: track.baseUrl
    });
    value.trackKey =
      value.trackKey ||
      value.trackFingerprint ||
      YTT.Utils.hashString(
        [videoId, value.languageCode, value.vssId, value.kind, value.name].join("|")
      );
    value.trackFingerprint = value.trackFingerprint || value.trackKey;
    return value;
  }
  function log(context, level, stage, message, code, details) {
    YTT.Logger.send(
      YTT.Logger.createLog(context, level, "caption-reader", stage, message, code, details)
    );
  }
  function offline() {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }
  async function cachedCaptions(videoId, trackKey) {
    try {
      var response = await chrome.runtime.sendMessage({
          type: YTT.Messages.CACHE_GET_CAPTIONS,
          videoId: videoId,
          trackKey: trackKey || ""
        }),
        payload = response && response.ok && response.captionData;
      if (
        !payload ||
        payload.videoId !== videoId ||
        (trackKey && payload.trackKey !== trackKey) ||
        !Array.isArray(payload.cues) ||
        !payload.cues.length
      ) {
        return null;
      }
      var track = payload.selectedTrack || {
        videoId: videoId,
        baseUrl: "",
        languageCode: payload.sourceLanguage || "und",
        name: payload.trackName || payload.sourceLanguage || "Unknown",
        trackFingerprint: payload.trackFingerprint || "",
        isAutoGenerated: payload.isAutoGenerated === true
      };
      if (isTranslated(track)) {
        return null;
      }
      return {
        ok: true,
        source: "offline-caption-cache",
        videoId: videoId,
        selectedTrack: safeTrack(track, videoId),
        format: payload.format || "offline-cache",
        captionData: payload
      };
    } catch (error) {
      return null;
    }
  }
  function captureMatchesSelected(candidate, selected) {
    var request = candidate.request || {};
    if (request.isTranslated) {
      return false;
    }
    if (selected.vssId && request.vssId) {
      return selected.vssId === request.vssId;
    }
    if (
      selected.languageCode &&
      request.languageCode &&
      selected.languageCode !== request.languageCode
    ) {
      return false;
    }
    if ((selected.kind || "") !== (request.kind || "") && (selected.kind || request.kind)) {
      return false;
    }
    return Boolean(request.languageCode || request.vssId);
  }
  function parseCandidates(candidates, tracks, selected, context) {
    var sorted = (candidates || [])
      .filter(safeCapture)
      .filter(function (candidate) {
        if (candidate.videoId !== context.videoId) {
          log(
            context,
            "debug",
            "stale-result-ignored",
            "已忽略其他视频字幕候选",
            "VIDEO_ID_MISMATCH",
            {}
          );
          return false;
        }
        return captureMatchesSelected(candidate, selected);
      })
      .sort(function (a, b) {
        return (
          candidateScore(b, selected) - candidateScore(a, selected) ||
          (b.capturedAt || 0) - (a.capturedAt || 0)
        );
      });
    for (var i = 0; i < sorted.length; i++) {
      var candidate = sorted[i],
        response = candidate.response;
      if (response.status < 200 || response.status >= 300 || !response.body.trim()) {
        continue;
      }
      var track = matchTrack(candidate, tracks, selected),
        metadata = Object.assign({}, track, { videoId: context.videoId });
      try {
        var detectedFormat = YTT.SubtitleParser.detectFormat(response.body);
        log(context, "info", "caption-format-detected", "已识别字幕格式 " + detectedFormat, "", {
          format: detectedFormat,
          bodyLength: response.body.length
        });
        log(context, "info", "caption-parse-started", "正在解析字幕时间轴", "", {
          bodyLength: response.body.length,
          responseType: response.responseType || "text",
          languageCode: track.languageCode
        });
        var parsed = YTT.SubtitleParser.parseCaptionBody(response.body, metadata);
        if (parsed.captionData.cues.length) {
          log(
            context,
            "success",
            "caption-parse-complete",
            "已解析 " + parsed.captionData.cues.length + " 条字幕",
            "",
            {
              format: parsed.format,
              cueCount: parsed.captionData.cues.length,
              languageCode: track.languageCode,
              isAutoGenerated: track.isAutoGenerated === true
            }
          );
          return {
            ok: true,
            source: candidate.source === "xhr" ? "native-xhr" : "native-fetch",
            videoId: context.videoId,
            selectedTrack: track,
            format: parsed.format,
            captionData: parsed.captionData,
            cueCount: parsed.captionData.cues.length
          };
        }
      } catch (error) {
        log(
          context,
          "warn",
          "caption-source-failed",
          "字幕候选解析失败，正在尝试下一候选",
          (error && error.code) || YTT.Messages.CAPTION_PARSE_FAILED,
          {
            bodyLength: response.body.length,
            languageCode: track.languageCode
          }
        );
      }
    }
    return null;
  }
  async function load(options) {
    var videoId = options.videoId,
      context = options.context,
      isCurrent = options.isCurrent,
      settled = false;
    function captionsEnabled() {
      return (
        typeof options.isCaptionsEnabled !== "function" || options.isCaptionsEnabled() === true
      );
    }
    function sessionCurrent() {
      return isCurrent(options.sessionId, videoId, options.generation);
    }
    function current() {
      return !settled && sessionCurrent() && captionsEnabled();
    }
    function completeOnce(result) {
      if (settled) {
        log(
          context,
          "debug",
          "stale-result-ignored",
          "字幕读取已完成，后续结果已忽略",
          YTT.Messages.STALE_RESULT_IGNORED,
          {}
        );
        return null;
      }
      settled = true;
      return result;
    }
    function guard() {
      if (!sessionCurrent()) {
        return {
          ok: false,
          code: YTT.Messages.STALE_SESSION
        };
      }
      if (!captionsEnabled()) {
        return {
          ok: false,
          code: YTT.Messages.YOUTUBE_CAPTIONS_DISABLED
        };
      }
      return null;
    }
    log(context, "info", "track-list-loaded", "正在读取 YouTube 字幕轨道", "", {});
    var blocked = guard();
    if (blocked) {
      return completeOnce(blocked);
    }
    if (offline()) {
      var offlineTracks = await requestTracks(videoId, 2500).catch(function () {
        return null;
      });
      blocked = guard();
      if (blocked) {
        return completeOnce(blocked);
      }
      if (offlineTracks?.payload?.isAutoTranslated === true) {
        return completeOnce({ ok: false, code: YTT.Messages.CAPTION_TRACK_UNAVAILABLE });
      }
      var currentOfflineTrack = selectedOrOriginal(offlineTracks?.payload),
        offlineResult =
          !options.passive || currentOfflineTrack
            ? await cachedCaptions(videoId, currentOfflineTrack && currentOfflineTrack.trackKey)
            : null;
      blocked = guard();
      if (blocked) {
        return completeOnce(blocked);
      }
      if (offlineResult && (!options.passive || offlineResult.format !== "transcript-panel")) {
        log(
          context,
          "success",
          "offline-caption-cache-hit",
          "已从当前字幕轨缓存恢复字幕时间轴",
          "",
          { cueCount: offlineResult.captionData.cues.length }
        );
        return completeOnce(offlineResult);
      }
    }
    var trackResult = await requestTracks(videoId, 10500);
    blocked = guard();
    if (blocked) {
      return completeOnce(blocked);
    }
    var trackPayload = trackResult && trackResult.payload;
    if (trackPayload?.isAutoTranslated === true) {
      return completeOnce({ ok: false, code: YTT.Messages.CAPTION_TRACK_UNAVAILABLE });
    }
    if (!trackPayload || !Array.isArray(trackPayload.tracks)) {
      return {
        ok: false,
        code: trackResult.code || YTT.Messages.PLAYER_RESPONSE_UNAVAILABLE
      };
    }
    if (!trackPayload.tracks.length) {
      var cachedAfterTrackFailure = options.passive ? null : await cachedCaptions(videoId);
      if (cachedAfterTrackFailure) {
        return completeOnce(cachedAfterTrackFailure);
      }
      return {
        ok: false,
        code: trackPayload.code || YTT.Messages.NO_CAPTION_TRACKS
      };
    }
    var selected = chooseTrack(trackPayload.tracks);
    if (!selected) {
      return {
        ok: false,
        code: YTT.Messages.CAPTION_TRACK_UNAVAILABLE
      };
    }
    selected = safeTrack(selected, videoId);
    log(context, "success", "subtitle-track-detected", "Subtitle track detected", "", {
      trackCount: trackPayload.tracks.length,
      languageCode: selected.languageCode,
      isAutoGenerated: selected.isAutoGenerated === true
    });
    log(
      context,
      "info",
      "native-caption-waiting",
      "正在等待 YouTube 加载字幕",
      YTT.Messages.NATIVE_CAPTURE_WAITING,
      {}
    );
    var cachedResult = await bridgeRequest(
      YTT.Messages.REQUEST_CAPTURED_CAPTIONS,
      YTT.Messages.RESPONSE_CAPTURED_CAPTIONS,
      videoId,
      1500
    );
    blocked = guard();
    if (blocked) {
      return completeOnce(blocked);
    }
    var captures =
        cachedResult && cachedResult.payload && Array.isArray(cachedResult.payload.captures)
          ? cachedResult.payload.captures
          : [],
      parsed = parseCandidates(captures, trackPayload.tracks, selected, context);
    if (parsed) {
      return completeOnce(parsed);
    }
    if (options.passive) {
      var cached = await cachedCaptions(videoId, selected.trackKey);
      blocked = guard();
      if (blocked) {
        return completeOnce(blocked);
      }
      if (cached && cached.format !== "transcript-panel") {
        return completeOnce(cached);
      }
      return completeOnce(await fetchTrack(selected));
    }
    var live = await waitForCapture(videoId, 4000, current);
    blocked = guard();
    if (blocked) {
      return completeOnce(blocked);
    }
    if (live && live.stale) {
      return completeOnce({
        ok: false,
        code: YTT.Messages.STALE_SESSION
      });
    }
    if (live) {
      parsed = parseCandidates([live], trackPayload.tracks, selected, context);
      if (parsed) {
        return completeOnce(parsed);
      }
    }
    live = await waitForCapture(videoId, 6000, current);
    blocked = guard();
    if (blocked) {
      return completeOnce(blocked);
    }
    if (live && live.stale) {
      return completeOnce({
        ok: false,
        code: YTT.Messages.STALE_SESSION
      });
    }
    if (live) {
      parsed = parseCandidates([live], trackPayload.tracks, selected, context);
      if (parsed) {
        return completeOnce(parsed);
      }
    }
    log(
      context,
      "warn",
      "caption-source-failed",
      "未获得可解析的原生字幕，正在尝试文字稿",
      YTT.Messages.NATIVE_CAPTURE_TIMEOUT,
      {}
    );
    var transcript =
      options.allowTranscriptFallback?.() !== false
        ? await bridgeRequest(
            YTT.Messages.REQUEST_TRANSCRIPT_PANEL,
            YTT.Messages.RESPONSE_TRANSCRIPT_PANEL,
            videoId,
            12000
          )
        : null;
    blocked = guard();
    if (blocked) {
      return completeOnce(blocked);
    }
    if (
      transcript &&
      transcript.ok &&
      transcript.payload &&
      Array.isArray(transcript.payload.cues) &&
      transcript.payload.cues.length
    ) {
      var transcriptData = {
        videoId: videoId,
        sourceLanguage: selected.languageCode || "und",
        trackName: selected.name || selected.languageCode,
        trackFingerprint: selected.trackFingerprint,
        isAutoGenerated: selected.isAutoGenerated === true,
        cues: transcript.payload.cues
      };
      return completeOnce({
        ok: true,
        source: "transcript-panel",
        videoId: videoId,
        selectedTrack: selected,
        format: "transcript-panel",
        captionData: transcriptData,
        cueCount: transcriptData.cues.length
      });
    }
    log(
      context,
      "warn",
      "caption-source-failed",
      "文字稿不可用，正在尝试字幕直连读取",
      (transcript && transcript.code) || YTT.Messages.TRANSCRIPT_PANEL_EMPTY,
      {}
    );
    return completeOnce(await fetchTrack(selected));

    async function fetchTrack(track) {
      var fetched = await chrome.runtime.sendMessage({
        type: YTT.Messages.FETCH_YOUTUBE_CAPTIONS,
        videoId: videoId,
        captionUrl: track.baseUrl
      });
      blocked = guard();
      if (blocked) {
        return blocked;
      }
      if (fetched && fetched.ok && typeof fetched.body === "string") {
        try {
          var direct = YTT.SubtitleParser.parseCaptionBody(
            fetched.body,
            Object.assign({}, track, { videoId: videoId })
          );
          return {
            ok: true,
            source: "direct-timedtext",
            videoId: videoId,
            selectedTrack: track,
            format: direct.format,
            captionData: direct.captionData,
            cueCount: direct.captionData.cues.length
          };
        } catch (error) {
          return {
            ok: false,
            code: error.code || YTT.Messages.CAPTION_FORMAT_UNSUPPORTED
          };
        }
      }
      return {
        ok: false,
        code: (fetched && fetched.code) || YTT.Messages.ALL_CAPTION_SOURCES_FAILED
      };
    }
  }
  function requestTracks(videoId, timeoutMs, extra) {
    return bridgeRequest(
      YTT.Messages.GET_CAPTION_TRACKS,
      YTT.Messages.CAPTION_TRACKS_RESULT,
      videoId,
      timeoutMs,
      extra
    );
  }
  function selectedOrOriginal(payload) {
    if (payload?.isAutoTranslated === true || !Array.isArray(payload?.tracks)) {
      return null;
    }
    return findActualSelected(payload.tracks) || chooseTrack(payload.tracks);
  }
  async function getSelectedTrack(videoId) {
    var result = await requestTracks(videoId, 2500),
      selected = selectedOrOriginal(result?.payload);
    return selected ? safeTrack(selected, videoId) : null;
  }
  var selectSeq = 0;
  function normalizeOriginalTracks(tracks, videoId) {
    return (Array.isArray(tracks) ? tracks : [])
      .filter(function (track) {
        return isValidTrack(track) && !isTranslated(track);
      })
      .map(function (track) {
        return safeTrack(track, videoId);
      });
  }
  function findActualSelected(tracks) {
    return (
      (Array.isArray(tracks) ? tracks : []).filter(function (track) {
        return track.isSelected === true && !isTranslated(track);
      })[0] || null
    );
  }
  async function getTracksState(videoId) {
    if (!videoId || videoId !== currentVideoId()) {
      return {
        status: "error",
        code: YTT.Messages.VIDEO_ID_MISMATCH || "VIDEO_ID_MISMATCH",
        tracks: [],
        selectedTrack: null
      };
    }
    var result = await requestTracks(videoId, 3500, { quickNoTracks: true }),
      payload = result && result.payload;
    if (videoId !== currentVideoId()) {
      return {
        status: "error",
        code: YTT.Messages.STALE_SESSION,
        tracks: [],
        selectedTrack: null,
        stale: true
      };
    }
    if (!payload || typeof payload !== "object") {
      return {
        status: "error",
        code: (result && result.code) || YTT.Messages.BRIDGE_TIMEOUT,
        tracks: [],
        selectedTrack: null
      };
    }
    var originalTracks = normalizeOriginalTracks(payload.tracks, videoId);
    var isAutoTranslated = payload.isAutoTranslated === true;
    if (originalTracks.length) {
      return {
        status: "ready",
        code: "",
        tracks: originalTracks,
        selectedTrack: isAutoTranslated ? null : findActualSelected(originalTracks),
        isAutoTranslated: isAutoTranslated,
        baseTrack: isAutoTranslated
          ? originalTracks.find((track) => track.trackKey === payload.baseTrack?.trackKey) || null
          : null
      };
    }
    if (payload.confirmedEmpty === true || payload.code === YTT.Messages.NO_CAPTION_TRACKS) {
      return {
        status: "empty",
        code: YTT.Messages.NO_CAPTION_TRACKS,
        tracks: [],
        selectedTrack: null,
        isAutoTranslated: isAutoTranslated
      };
    }
    return {
      status: "error",
      code: payload.code || YTT.Messages.CAPTIONS_DATA_UNAVAILABLE,
      tracks: [],
      selectedTrack: null,
      isAutoTranslated: isAutoTranslated
    };
  }
  async function selectTrack(videoId, track, { restoreOriginal = false } = {}) {
    var seq = restoreOriginal ? selectSeq : ++selectSeq;
    if (
      !videoId ||
      videoId !== currentVideoId() ||
      !track ||
      typeof track !== "object" ||
      isTranslated(track)
    ) {
      return {
        ok: false,
        code: YTT.Messages.INVALID_CAPTION_TRACK,
        tracks: [],
        selectedTrack: null
      };
    }
    var result = await bridgeRequest(
      YTT.Messages.SET_CAPTION_TRACK,
      YTT.Messages.CAPTION_TRACK_SET_RESULT,
      videoId,
      3000,
      {
        restoreOriginal: restoreOriginal,
        track: {
          trackKey: track.trackKey || "",
          trackFingerprint: track.trackFingerprint || "",
          languageCode: track.languageCode || "",
          vssId: track.vssId || "",
          kind: track.kind || "",
          name: track.name || ""
        }
      }
    );
    if (seq !== selectSeq || videoId !== currentVideoId()) {
      return {
        ok: false,
        stale: true,
        code: YTT.Messages.STALE_SESSION,
        tracks: [],
        selectedTrack: null
      };
    }
    var payload = (result && result.payload) || {},
      originalTracks = normalizeOriginalTracks(payload.tracks, videoId),
      actualSelected = findActualSelected(originalTracks),
      ok = Boolean(result?.ok && actualSelected);
    return {
      ok: ok,
      stale: false,
      code: (result && result.code) || (ok ? "" : YTT.Messages.BRIDGE_TIMEOUT),
      tracks: originalTracks,
      selectedTrack: actualSelected,
      correctedAutoTranslation: payload.correctedAutoTranslation === true
    };
  }
  function onTrackCapture(listener) {
    trackListeners.add(listener);
    return function () {
      trackListeners.delete(listener);
    };
  }
  YTT.YouTubeCaptionReader = Object.freeze({
    load: load,
    chooseTrack: chooseTrack,
    getSelectedTrack: getSelectedTrack,
    getTracksState: getTracksState,
    selectTrack: selectTrack,
    onTrackCapture: onTrackCapture,
    captureMatchesSelected: captureMatchesSelected
  });
})();
