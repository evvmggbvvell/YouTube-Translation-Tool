(function () {
  "use strict";
  var NS = "YST_PAGE_BRIDGE",
    MAX_BODY = 5 * 1024 * 1024,
    MAX_CAPTURES = 10;
  var TYPES = {
    PING: "PAGE_BRIDGE_PING",
    PONG: "PAGE_BRIDGE_PONG",
    TRACKS: "GET_CAPTION_TRACKS",
    TRACKS_RESULT: "CAPTION_TRACKS_RESULT",
    SET_TRACK: "SET_CAPTION_TRACK",
    SET_TRACK_RESULT: "CAPTION_TRACK_SET_RESULT",
    CAPTURED: "REQUEST_CAPTURED_CAPTIONS",
    CAPTURED_RESULT: "RESPONSE_CAPTURED_CAPTIONS",
    NATIVE: "YST_NATIVE_CAPTION_RESPONSE",
    TRANSCRIPT: "REQUEST_TRANSCRIPT_PANEL",
    TRANSCRIPT_RESULT: "RESPONSE_TRANSCRIPT_PANEL",
    DESCRIPTION_SOURCE: "GET_WATCH_DESCRIPTION_SOURCE",
    DESCRIPTION_SOURCE_RESULT: "WATCH_DESCRIPTION_SOURCE_RESULT",
    DESCRIPTION_DIAGNOSTICS: "GET_WATCH_DESCRIPTION_DIAGNOSTICS",
    DESCRIPTION_DIAGNOSTICS_RESULT: "WATCH_DESCRIPTION_DIAGNOSTICS_RESULT",
    LOG: "APPEND_DIAGNOSTIC_LOG"
  };
  var INSTALL_KEY = Symbol.for("YST_NATIVE_CAPTION_CAPTURE_INSTALLED"),
    captures = globalThis.__ystCapturedCaptions || (globalThis.__ystCapturedCaptions = new Map()),
    counter = 0;

  function watchVideoId() {
    try {
      var value =
        location.pathname === "/watch" ? new URL(location.href).searchParams.get("v") : null;
      return value && /^[\w-]{6,}$/.test(value) ? value : null;
    } catch (error) {
      return null;
    }
  }
  function subtitlePlayerVideoId(player) {
    try {
      var actual = player?.getVideoData?.()?.video_id;
      return typeof actual === "string" && /^[\w-]{11}$/.test(actual) ? actual : null;
    } catch (error) {
      return null;
    }
  }
  function captionVideoId() {
    var watch = watchVideoId();
    if (watch || location.pathname === "/watch") {
      return watch;
    }
    var bar = document.querySelector("ytd-miniplayer-info-bar");
    var player = document.getElementById("movie_player");
    return bar?.checkVisibility({ visibilityProperty: true }) &&
      player?.querySelector("video")?.checkVisibility({ visibilityProperty: true })
      ? subtitlePlayerVideoId(player)
      : null;
  }
  document.addEventListener(
    "ytt-subtitle-player-request",
    function (event) {
      var player = event.target;
      if (player !== document.getElementById("movie_player") || !player.isConnected) {
        return;
      }
      var actual = subtitlePlayerVideoId(player);
      if (!actual) {
        return;
      }
      var responseId;
      if (event.detail === true) {
        try {
          responseId = player.getPlayerResponse?.()?.videoDetails?.videoId;
        } catch (error) {}
      }
      player.dispatchEvent(
        new CustomEvent("ytt-subtitle-player-response", {
          detail:
            typeof responseId === "string" && /^[\w-]{11}$/.test(responseId)
              ? actual + ":" + responseId
              : actual
        })
      );
    },
    true
  );

  function id(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  var currentCaptureVideo = captionVideoId(),
    captureVisit = 0;
  function refreshCaptureVideo() {
    var current = captionVideoId();
    if (current !== currentCaptureVideo) {
      currentCaptureVideo = current;
      captureVisit += 1;
    }
    return current;
  }
  function hash(value) {
    var result = 2166136261,
      text = String(value || "");
    for (var i = 0; i < text.length; i++) {
      result ^= text.charCodeAt(i);
      result = Math.imul(result, 16777619);
    }
    return (result >>> 0).toString(36);
  }
  function post(type, value) {
    window.postMessage(
      Object.assign(
        {
          namespace: NS,
          type: type
        },
        value || {}
      ),
      location.origin
    );
  }
  function log(level, stage, message, code, details, expectedVideoId) {
    post(TYPES.LOG, {
      entry: {
        level: level,
        source: "page-bridge",
        stage: stage,
        message: message,
        code: code || "",
        videoId: expectedVideoId || captionVideoId() || "",
        details: details || {}
      }
    });
  }
  function requestInfo(value) {
    try {
      var input =
          typeof value === "string"
            ? value
            : value instanceof URL
              ? value.href
              : value instanceof Request
                ? value.url
                : "",
        url = new URL(input, location.href),
        host = url.hostname;
      if (
        url.protocol !== "https:" ||
        !(
          host === "youtube.com" ||
          host.endsWith(".youtube.com") ||
          host === "youtube-nocookie.com" ||
          host.endsWith(".youtube-nocookie.com")
        ) ||
        (url.pathname.indexOf("/api/timedtext") < 0 &&
          url.pathname.indexOf("/youtubei/v1/get_transcript") < 0)
      ) {
        return null;
      }
      var current = refreshCaptureVideo(),
        requested = url.searchParams.get("v") || current;
      return requested
        ? {
            videoId: requested,
            visit: captureVisit + Number(requested !== current),
            languageCode: url.searchParams.get("lang") || "",
            vssId: url.searchParams.get("vssId") || url.searchParams.get("vss_id") || "",
            kind: url.searchParams.get("kind") || "",
            format: url.searchParams.get("fmt") || "",
            isTranslated: url.searchParams.has("tlang"),
            hasPoToken: url.searchParams.has("pot"),
            hasExpXpe: url.searchParams.get("exp") === "xpe"
          }
        : null;
    } catch (error) {
      return null;
    }
  }
  function storeCapture(info, source, status, body, responseType) {
    if (!info || typeof body !== "string") {
      return;
    }
    var current = refreshCaptureVideo();
    if (info.videoId !== current || info.visit !== captureVisit) {
      log(
        "debug",
        "native-caption-captured",
        "已忽略过期或其他视频的字幕响应",
        info.videoId === current ? "STALE_RESULT_IGNORED" : "VIDEO_ID_MISMATCH",
        {
          status: status,
          bodyLength: body.length
        },
        current
      );
      return;
    }
    if (body.length > MAX_BODY) {
      log(
        "warn",
        "native-caption-captured",
        "字幕响应过大，已安全忽略",
        "NATIVE_CAPTION_BODY_TOO_LARGE",
        { bodyLength: body.length },
        info.videoId
      );
      return;
    }
    if (!body.trim()) {
      log(
        "warn",
        "native-caption-captured",
        "捕获到空字幕响应，未覆盖已有候选",
        "NATIVE_CAPTURE_EMPTY",
        {
          status: status,
          bodyLength: 0,
          responseType: responseType || "text"
        },
        info.videoId
      );
      return;
    }
    var fingerprint =
        info.videoId +
        "|" +
        info.languageCode +
        "|" +
        info.vssId +
        "|" +
        info.kind +
        "|" +
        info.isTranslated +
        "|" +
        body.length +
        "|" +
        hash(body),
      list = captures.get(info.videoId) || [];
    if (
      list.some(function (item) {
        return item.fingerprint === fingerprint;
      })
    ) {
      return;
    }
    var entry = {
      captureId: id("capture") + "-" + ++counter,
      videoId: info.videoId,
      source: source,
      request: {
        languageCode: info.languageCode,
        vssId: info.vssId,
        kind: info.kind,
        format: info.format,
        isTranslated: info.isTranslated,
        hasPoToken: info.hasPoToken,
        hasExpXpe: info.hasExpXpe
      },
      response: {
        status: Number(status) || 0,
        responseType: responseType || "text",
        body: body
      },
      capturedAt: Date.now(),
      fingerprint: fingerprint
    };
    list.push(entry);
    function quality(item) {
      return (
        (item.response.status >= 200 && item.response.status < 300 ? 20 : 0) +
        (item.response.body.trim() ? 10 : 0)
      );
    }
    list.sort(function (a, b) {
      return quality(a) - quality(b) || a.capturedAt - b.capturedAt;
    });
    captures.set(info.videoId, list.slice(-MAX_CAPTURES));
    while (captures.size > 3) {
      captures.delete(captures.keys().next().value);
    }
    post(TYPES.NATIVE, entry);
    log(
      body.trim() && status >= 200 && status < 300 ? "success" : "warn",
      "native-caption-captured",
      body.trim() ? "已捕获 YouTube 原生字幕响应" : "捕获到空字幕响应",
      body.trim() ? "" : "NATIVE_CAPTURE_EMPTY",
      {
        status: status,
        bodyLength: body.length,
        responseType: responseType || "text",
        languageCode: info.languageCode
      },
      info.videoId
    );
  }
  async function xhrBody(xhr) {
    var type = xhr.responseType || "text";
    if (type === "text") {
      return typeof xhr.responseText === "string"
        ? xhr.responseText
        : typeof xhr.response === "string"
          ? xhr.response
          : "";
    }
    if (type === "json") {
      return xhr.response == null ? "" : JSON.stringify(xhr.response);
    }
    if (type === "blob") {
      return xhr.response instanceof Blob ? xhr.response.text() : "";
    }
    if (type === "arraybuffer") {
      return xhr.response instanceof ArrayBuffer && xhr.response.byteLength <= MAX_BODY
        ? new TextDecoder("utf-8").decode(xhr.response)
        : "";
    }
    if (type === "document") {
      return xhr.response && xhr.response.documentElement
        ? new XMLSerializer().serializeToString(xhr.response)
        : "";
    }
    return typeof xhr.response === "string" ? xhr.response : "";
  }
  function installCapture() {
    if (globalThis[INSTALL_KEY]) {
      return;
    }
    globalThis[INSTALL_KEY] = true;
    window.addEventListener("yt-navigate-finish", refreshCaptureVideo, true);
    window.addEventListener("popstate", refreshCaptureVideo);
    var nativeFetch = window.fetch;
    window.fetch = function () {
      var request = nativeFetch.apply(this, arguments),
        info = requestInfo(arguments[0]);
      if (info && !info.isTranslated) {
        Promise.resolve(request).then(
          async function (response) {
            try {
              var body = await response.clone().text();
              storeCapture(info, "fetch", response.status, body, "text");
            } catch (error) {
              log(
                "warn",
                "native-caption-captured",
                "读取 fetch 字幕副本失败",
                "NATIVE_CAPTURE_BODY_INVALID",
                {},
                info.videoId
              );
            }
          },
          function () {}
        );
      }
      return request;
    };
    var nativeOpen = XMLHttpRequest.prototype.open,
      nativeSend = XMLHttpRequest.prototype.send,
      metadata = new WeakMap();
    XMLHttpRequest.prototype.open = function (method, url) {
      var result = nativeOpen.apply(this, arguments);
      metadata.set(this, url);
      return result;
    };
    XMLHttpRequest.prototype.send = function () {
      var xhr = this,
        info = requestInfo(metadata.get(xhr));
      if (!info || info.isTranslated) {
        return nativeSend.apply(xhr, arguments);
      }
      function capture() {
        var status = xhr.status,
          responseType = xhr.responseType || "text";
        xhrBody(xhr)
          .then(function (body) {
            storeCapture(info, "xhr", status, body, responseType);
          })
          .catch(function () {
            log(
              "warn",
              "native-caption-captured",
              "读取 XHR 字幕副本失败",
              "NATIVE_CAPTURE_BODY_INVALID",
              { status: status, responseType: responseType },
              info.videoId
            );
          });
      }
      try {
        xhr.addEventListener("loadend", capture, { once: true });
      } catch (error) {
        return nativeSend.apply(xhr, arguments);
      }
      try {
        return nativeSend.apply(xhr, arguments);
      } catch (error) {
        xhr.removeEventListener("loadend", capture);
        throw error;
      }
    };
  }
  installCapture();

  function responseFor(response, expected) {
    return response && response.videoDetails && response.videoDetails.videoId === expected
      ? response
      : null;
  }
  function playerResponse(expected) {
    var player = document.getElementById("movie_player"),
      response = null;
    try {
      response =
        player && typeof player.getPlayerResponse === "function"
          ? responseFor(player.getPlayerResponse(), expected)
          : null;
    } catch (error) {}
    if (response) {
      return {
        player: player,
        response: response,
        source: "movie-player"
      };
    }
    if (watchVideoId() !== expected) {
      return { player: player, response: null, source: "movie-player" };
    }
    var flexy = document.querySelector("ytd-watch-flexy");
    response =
      responseFor(flexy && flexy.playerData, expected) ||
      responseFor(window.ytInitialPlayerResponse, expected) ||
      responseFor(
        window.ytplayer &&
          window.ytplayer.config &&
          window.ytplayer.config.args &&
          window.ytplayer.config.args.raw_player_response,
        expected
      );
    return {
      player: player,
      response: response,
      source: response ? "player-fallback" : ""
    };
  }
  function nameOf(value) {
    if (value && typeof value.simpleText === "string") {
      return value.simpleText;
    }
    if (value && Array.isArray(value.runs)) {
      return value.runs
        .map(function (run) {
          return run && typeof run.text === "string" ? run.text : "";
        })
        .join("");
    }
    return "";
  }
  function normalizeTrack(track, selected) {
    track = track || {};
    var baseUrl = typeof track.baseUrl === "string" ? track.baseUrl : "",
      parsed;
    try {
      parsed = new URL(baseUrl);
    } catch (error) {
      parsed = null;
    }
    var languageCode = String(
        track.languageCode || (parsed && parsed.searchParams.get("lang")) || ""
      ),
      vssId = String(
        track.vssId ||
          track.vss_id ||
          track.id ||
          (parsed && (parsed.searchParams.get("vssId") || parsed.searchParams.get("vss_id"))) ||
          ""
      ),
      kind = String(track.kind || (parsed && parsed.searchParams.get("kind")) || ""),
      name = nameOf(track.name) || languageCode || "Unknown",
      identity = [
        languageCode,
        vssId,
        kind,
        name,
        parsed ? parsed.pathname : "",
        parsed ? parsed.searchParams.get("caps") || "" : ""
      ].join("|");
    return {
      id: vssId || languageCode || hash(baseUrl),
      baseUrl: baseUrl,
      languageCode: languageCode,
      name: name,
      kind: kind,
      vssId: vssId,
      isTranslatable: track.isTranslatable === true,
      isAutoGenerated: kind === "asr" || /^a\./.test(vssId),
      isTranslatedTrack:
        trackIsAutoTranslated(track) || Boolean(parsed && parsed.searchParams.has("tlang")),
      isSelected: selected === true,
      trackKey: hash(identity),
      trackFingerprint: hash(identity)
    };
  }
  function selectedTrack(player) {
    try {
      var track =
        player && typeof player.getOption === "function"
          ? player.getOption("captions", "track")
          : null;
      return track && typeof track === "object" ? track : null;
    } catch (error) {
      return null;
    }
  }
  function rawTracksFrom(found) {
    var raw =
      found.response &&
      found.response.captions &&
      found.response.captions.playerCaptionsTracklistRenderer &&
      found.response.captions.playerCaptionsTracklistRenderer.captionTracks;
    return Array.isArray(raw) ? raw : null;
  }
  function matchRawTrack(raw, target) {
    if (!Array.isArray(raw) || !target || typeof target !== "object") {
      return null;
    }
    var targetKey = String(target.trackKey || target.trackFingerprint || "");
    if (targetKey) {
      var byKey = raw.find(function (track) {
        var norm = normalizeTrack(track, false);
        return !norm.isTranslatedTrack && norm.trackKey === targetKey;
      });
      if (byKey) {
        return byKey;
      }
    }
    var targetVss = String(target.vssId || target.vss_id || target.id || ""),
      targetLang = String(target.languageCode || ""),
      targetKind = String(target.kind || "");
    if (targetVss) {
      var byVss = raw.find(function (track) {
        var norm = normalizeTrack(track, false);
        return !norm.isTranslatedTrack && norm.vssId === targetVss;
      });
      if (byVss) {
        return byVss;
      }
    }
    if (targetLang) {
      var sameLanguage = raw.filter(function (track) {
        var norm = normalizeTrack(track, false);
        return (
          !norm.isTranslatedTrack &&
          norm.languageCode === targetLang &&
          (!targetKind || norm.kind === targetKind)
        );
      });
      if (sameLanguage.length === 1) {
        return sameLanguage[0];
      }
    }
    return null;
  }
  function trackIsAutoTranslated(track) {
    return Boolean(
      track &&
      (track.translationLanguage ||
        track.isTranslatedTrack === true ||
        /[?&]tlang=/.test(track.baseUrl || ""))
    );
  }
  function tracksFrom(found) {
    var raw = rawTracksFrom(found);
    var selected = selectedTrack(found.player),
      isAutoTranslated = trackIsAutoTranslated(selected),
      matching = selected ? matchRawTrack(raw, selected) : null,
      baseTrack = isAutoTranslated && matching ? normalizeTrack(matching, false) : null;
    if (baseTrack) {
      var selectedId = selected.vssId || selected.vss_id || selected.id;
      // 缺少轨道 ID 时，至少需要精确的语言和类型才能自动恢复。
      if (
        (selected.languageCode && selected.languageCode !== baseTrack.languageCode) ||
        (selectedId
          ? selectedId !== baseTrack.vssId
          : typeof selected.kind !== "string" || selected.kind !== baseTrack.kind)
      ) {
        baseTrack = null;
      }
    }
    return {
      tracks: raw
        ? raw.map(function (track) {
            return normalizeTrack(track, track === matching && !isAutoTranslated);
          })
        : null,
      isAutoTranslated: isAutoTranslated,
      baseTrack: baseTrack
    };
  }
  function replyTracks(requestId, expected, quickNoTracks) {
    var started = Date.now(),
      emptyConfirmStart = 0;
    (function attempt() {
      if (captionVideoId() !== expected) {
        return;
      }
      var found = playerResponse(expected),
        state = tracksFrom(found),
        tracks = state.tracks,
        originalTracks = Array.isArray(tracks)
          ? tracks.filter(function (track) {
              return !track.isTranslatedTrack;
            })
          : null;
      if (originalTracks && originalTracks.length) {
        log(
          "success",
          "track-list-loaded",
          "已读取字幕轨道列表",
          "",
          { trackCount: tracks.length },
          expected
        );
        post(TYPES.TRACKS_RESULT, {
          requestId: requestId,
          videoId: expected,
          payload: {
            tracks: tracks,
            isAutoTranslated: state.isAutoTranslated,
            baseTrack: state.baseTrack,
            playerResponseSource: found.source,
            playerFound: Boolean(found.player)
          }
        });
        return;
      }
      // 仅在已经拿到属于当前视频的有效 playerResponse 且确认无原始字幕轨道时，
      // 经过短确认窗口后快速返回 NO_CAPTION_TRACKS，避免误将尚未就绪当作无字幕。
      var hasConfirmedResponse =
        Boolean(found.player) &&
        Boolean(found.response) &&
        found.source === "movie-player" &&
        (!originalTracks || originalTracks.length === 0);
      if (quickNoTracks && hasConfirmedResponse) {
        if (!emptyConfirmStart) {
          emptyConfirmStart = Date.now();
        }
        if (Date.now() - emptyConfirmStart >= 800) {
          post(TYPES.TRACKS_RESULT, {
            requestId: requestId,
            videoId: expected,
            payload: {
              tracks: [],
              isAutoTranslated: state.isAutoTranslated,
              code: "NO_CAPTION_TRACKS",
              confirmedEmpty: true,
              playerResponseSource: found.source,
              playerFound: true
            }
          });
          return;
        }
      } else {
        emptyConfirmStart = 0;
      }
      if (Date.now() - started >= 10000) {
        var code = !found.player
          ? "PLAYER_NOT_READY"
          : !found.response
            ? "PLAYER_RESPONSE_UNAVAILABLE"
            : originalTracks === null
              ? "CAPTIONS_DATA_UNAVAILABLE"
              : "NO_CAPTION_TRACKS";
        post(TYPES.TRACKS_RESULT, {
          requestId: requestId,
          videoId: expected,
          payload: {
            tracks: [],
            isAutoTranslated: state.isAutoTranslated,
            code: code,
            confirmedEmpty:
              Boolean(found.player && found.response) &&
              (code === "NO_CAPTION_TRACKS" ||
                (found.source === "movie-player" && code === "CAPTIONS_DATA_UNAVAILABLE")),
            playerFound: Boolean(found.player)
          }
        });
        return;
      }
      setTimeout(attempt, 400);
    })();
  }
  function buildPlayerTrackOption(rawTrack, normalized) {
    var option = {
      languageCode: normalized.languageCode
    };
    if (normalized.vssId) {
      option.vssId = normalized.vssId;
    }
    if (normalized.kind) {
      option.kind = normalized.kind;
    }
    if (rawTrack && rawTrack.name) {
      option.name = rawTrack.name;
    }
    return option;
  }
  function applyPlayerTrackOption(player, option) {
    try {
      player.setOption("captions", "track", option);
      return true;
    } catch (error) {
      return false;
    }
  }
  function findSelectedNormalized(tracks) {
    return (
      (Array.isArray(tracks) ? tracks : []).find(function (track) {
        return track.isSelected === true && !track.isTranslatedTrack;
      }) || null
    );
  }
  var trackSwitchRevision = 0;
  function setCaptionTrack(requestId, expected, trackSpec, restoreOriginal) {
    if (refreshCaptureVideo() !== expected) {
      return;
    }
    var found = playerResponse(expected),
      playerVideoId = subtitlePlayerVideoId(found.player),
      raw = rawTracksFrom(found),
      current = tracksFrom(found),
      currentTracks = current.tracks || [];
    if (!found.player || (playerVideoId && playerVideoId !== expected)) {
      post(TYPES.SET_TRACK_RESULT, {
        requestId: requestId,
        videoId: expected,
        ok: false,
        code: "PLAYER_NOT_READY",
        payload: { tracks: currentTracks, selectedTrack: findSelectedNormalized(currentTracks) }
      });
      return;
    }
    if (!found.response) {
      post(TYPES.SET_TRACK_RESULT, {
        requestId: requestId,
        videoId: expected,
        ok: false,
        code: "PLAYER_RESPONSE_UNAVAILABLE",
        payload: { tracks: currentTracks, selectedTrack: findSelectedNormalized(currentTracks) }
      });
      return;
    }
    if (!Array.isArray(raw) || !raw.length) {
      post(TYPES.SET_TRACK_RESULT, {
        requestId: requestId,
        videoId: expected,
        ok: false,
        code: "NO_CAPTION_TRACKS",
        payload: { tracks: [], selectedTrack: null }
      });
      return;
    }
    var targetRaw = matchRawTrack(raw, trackSpec);
    if (!targetRaw) {
      post(TYPES.SET_TRACK_RESULT, {
        requestId: requestId,
        videoId: expected,
        ok: false,
        code: "TRACK_NOT_FOUND",
        payload: { tracks: currentTracks, selectedTrack: findSelectedNormalized(currentTracks) }
      });
      return;
    }
    if (
      typeof found.player.setOption !== "function" ||
      typeof found.player.getOption !== "function"
    ) {
      post(TYPES.SET_TRACK_RESULT, {
        requestId: requestId,
        videoId: expected,
        ok: false,
        code: "PLAYER_TRACK_SWITCH_UNSUPPORTED",
        payload: { tracks: currentTracks, selectedTrack: findSelectedNormalized(currentTracks) }
      });
      return;
    }
    var targetNorm = normalizeTrack(targetRaw, false),
      option = buildPlayerTrackOption(targetRaw, targetNorm);
    if (!restoreOriginal) {
      trackSwitchRevision += 1;
    }
    if (matches(current)) {
      reply(current, true);
      return;
    }
    if (restoreOriginal && current.baseTrack?.trackKey !== targetNorm.trackKey) {
      reply(current, false);
      return;
    }
    var revision = trackSwitchRevision,
      visit = captureVisit;
    function stillCurrent() {
      var activeVideoId = subtitlePlayerVideoId(found.player);
      return (
        refreshCaptureVideo() === expected &&
        captureVisit === visit &&
        trackSwitchRevision === revision &&
        document.getElementById("movie_player") === found.player &&
        (!activeVideoId || activeVideoId === expected)
      );
    }
    function matches(state) {
      return (
        !state.isAutoTranslated &&
        findSelectedNormalized(state.tracks)?.trackKey === targetNorm.trackKey
      );
    }
    function reply(state, matched) {
      post(TYPES.SET_TRACK_RESULT, {
        requestId: requestId,
        videoId: expected,
        ok: matched,
        code: matched ? "" : "TRACK_SWITCH_NOT_APPLIED",
        payload: {
          tracks: state.tracks || [],
          selectedTrack: findSelectedNormalized(state.tracks),
          correctedAutoTranslation: matched && current.isAutoTranslated
        }
      });
    }
    applyPlayerTrackOption(found.player, option);
    setTimeout(function () {
      if (!stillCurrent()) {
        return;
      }
      var refreshed = playerResponse(expected),
        next = tracksFrom(refreshed);
      if (
        !restoreOriginal &&
        !matches(next) &&
        refreshed.player &&
        typeof refreshed.player.loadModule === "function"
      ) {
        try {
          refreshed.player.loadModule("captions");
          applyPlayerTrackOption(refreshed.player, option);
        } catch (error) {}
        setTimeout(function () {
          if (!stillCurrent()) {
            return;
          }
          var finalState = tracksFrom(playerResponse(expected));
          reply(finalState, matches(finalState));
        }, 60);
        return;
      }
      reply(next, matches(next));
    }, 50);
  }
  function visible(element) {
    return Boolean(element && element.getClientRects().length);
  }
  function transcriptPanel() {
    return document.querySelector(
      'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"],ytd-engagement-panel-section-list-renderer[target-id="PAmodern_transcript_view"]'
    );
  }
  function panelCues(expected) {
    if (watchVideoId() !== expected) {
      return [];
    }
    return Array.prototype.slice
      .call((transcriptPanel() || document).querySelectorAll("ytd-transcript-segment-renderer"))
      .map(function (element, index) {
        var text = String(
            (
              element.querySelector(
                ".segment-text,yt-formatted-string.segment-text,span.yt-core-attributed-string"
              ) || {}
            ).textContent || ""
          ).trim(),
          stamp = String(
            (element.querySelector(".segment-timestamp,.segment-timestamp-text") || {})
              .textContent || ""
          ).trim(),
          parts = stamp.split(":").map(Number),
          seconds = parts.reduce(function (total, part) {
            return total * 60 + part;
          }, 0);
        return text && parts.length >= 2 && parts.every(Number.isFinite)
          ? {
              id: "cue-" + String(index + 1).padStart(6, "0"),
              startMs: Math.round(seconds * 1000),
              durationMs: 3000,
              endMs: Math.round(seconds * 1000) + 3000,
              text: text,
              sourceIndex: index
            }
          : null;
      })
      .filter(Boolean);
  }
  async function replyTranscript(requestId, expected) {
    var player = document.getElementById("movie_player");
    var translated = trackIsAutoTranslated(selectedTrack(player)),
      cues = translated ? [] : panelCues(expected);
    if (!cues.length && !translated && watchVideoId() === expected) {
      var section = document.querySelector("ytd-video-description-transcript-section-renderer"),
        button =
          section && section.querySelector("button,tp-yt-paper-button,yt-button-shape button");
      if (visible(button)) {
        button.click();
        await new Promise(function (resolve) {
          setTimeout(resolve, 1200);
        });
        if (
          document.getElementById("movie_player") === player &&
          !trackIsAutoTranslated(selectedTrack(player))
        ) {
          cues = panelCues(expected);
        }
      }
    }
    post(TYPES.TRANSCRIPT_RESULT, {
      requestId: requestId,
      videoId: expected,
      ok: cues.length > 0,
      code: cues.length ? "" : "TRANSCRIPT_PANEL_EMPTY",
      payload: cues.length
        ? {
            source: "transcript-panel",
            cues: cues
          }
        : null
    });
  }

  function descriptionWatchId() {
    const url = new URL(location.href);
    const ids = url.searchParams.getAll("v");
    return window === window.top &&
      url.origin === "https://www.youtube.com" &&
      url.pathname === "/watch" &&
      ids.length === 1 &&
      /^[\w-]{11}$/.test(ids[0])
      ? ids[0]
      : null;
  }

  function readDescriptionPlayer() {
    return document.getElementById("movie_player")?.getPlayerResponse?.();
  }

  function readInitialDescriptionPlayer() {
    return typeof ytInitialPlayerResponse === "undefined" ? null : ytInitialPlayerResponse;
  }

  function descriptionDetails(read) {
    try {
      const details = read()?.videoDetails;
      if (
        typeof details?.shortDescription === "string" &&
        details.shortDescription.length <= 24000 &&
        typeof details.videoId === "string"
      ) {
        return { videoId: details.videoId, text: details.shortDescription };
      }
    } catch {
      // The player is not always ready during a watch-page transition.
    }
    return null;
  }

  let watchVisitId = descriptionWatchId();
  const initialWatchId = watchVisitId;
  let watchNavigating = false;
  let watchHasNavigated = false;
  let watchVisitStart;
  let lastWatchPlayer;
  let watchMediaReady;

  function watchPlayerSample() {
    const player = document.getElementById("movie_player");
    const details = descriptionDetails(readDescriptionPlayer);
    try {
      const videoData = player?.getVideoData?.();
      const playing = videoData?.video_id || videoData?.videoId;
      if (details && (!playing || playing === details.videoId)) {
        return { player, ...details, playing };
      }
    } catch {
      // Treat a player mid-transition as unavailable.
    }
    return null;
  }

  function enterDescriptionWatch() {
    const current = descriptionWatchId();
    if (current !== watchVisitId) {
      watchHasNavigated = true;
      watchVisitStart = lastWatchPlayer;
      watchVisitId = current;
      watchMediaReady = null;
    }
    watchNavigating = false;
  }

  window.addEventListener(
    "yt-navigate-start",
    () => {
      const sample = watchVisitId && watchPlayerSample();
      if (sample?.videoId === watchVisitId) {
        lastWatchPlayer = sample;
      }
      watchNavigating = true;
      watchHasNavigated = true;
    },
    true
  );
  window.addEventListener("yt-navigate-finish", enterDescriptionWatch, true);
  window.addEventListener("popstate", enterDescriptionWatch, true);
  window.addEventListener(
    "loadedmetadata",
    (event) => {
      if (
        watchNavigating ||
        !watchVisitId ||
        watchVisitId !== descriptionWatchId() ||
        !(event.target instanceof HTMLVideoElement)
      ) {
        return;
      }
      const sample = watchPlayerSample();
      if (
        sample?.playing === watchVisitId &&
        event.target.closest("#movie_player") === sample.player
      ) {
        watchMediaReady = sample.player;
      }
    },
    true
  );

  function replyDescriptionSource(data) {
    const current = descriptionWatchId();
    if (!current || current !== data.videoId || !/^[a-f0-9-]{36}$/.test(data.requestId)) {
      return;
    }
    if (!watchNavigating && current !== watchVisitId) {
      enterDescriptionWatch();
    }
    const owner = document.querySelector(`ytd-watch-flexy[video-id="${current}"]:not([hidden])`);
    let source = null;
    let text = null;
    if (owner && !watchNavigating && watchVisitId === current) {
      const live = watchPlayerSample();
      const playerOwner = live?.player?.closest("ytd-watch-flexy");
      const oldSample =
        watchVisitStart?.player === live?.player &&
        watchVisitStart?.videoId === live?.videoId &&
        watchVisitStart?.text === live?.text;
      if (
        live?.videoId === current &&
        (!playerOwner || playerOwner === owner) &&
        (!oldSample || live.player === watchMediaReady)
      ) {
        lastWatchPlayer = live;
        source = "player-response";
        text = live.text;
      } else if (!watchHasNavigated && initialWatchId === current) {
        const initial = descriptionDetails(readInitialDescriptionPlayer);
        if (initial?.videoId === current) {
          source = "initial-player-response";
          text = initial.text;
        }
      }
    }
    post(TYPES.DESCRIPTION_SOURCE_RESULT, {
      requestId: data.requestId,
      videoId: current,
      source,
      text
    });
  }

  function replyDescriptionDiagnostics(data) {
    const lengths = data.prefixLengths;
    if (
      !data.videoId ||
      data.videoId !== watchVideoId() ||
      !/^[a-f0-9-]{36}$/.test(data.requestId) ||
      !Array.isArray(lengths) ||
      lengths.length > 10 ||
      !lengths.every((length) => Number.isInteger(length) && length > 0 && length <= 160000)
    ) {
      return;
    }
    function summarize(read) {
      try {
        const details = read()?.videoDetails;
        const text = details?.shortDescription;
        const exists = typeof text === "string";
        const videoMatches =
          typeof details?.videoId === "string" ? details.videoId === data.videoId : null;
        if (!exists || text.length > 160000) {
          return { exists, videoMatches };
        }
        const normalized = text.trim();
        return {
          exists,
          videoMatches,
          text: { chars: text.length, fingerprint: hash(text) },
          compare: { chars: normalized.length, fingerprint: hash(normalized) },
          prefixes: Object.fromEntries(
            lengths
              .filter((length) => length < normalized.length)
              .map((length) => [length, hash(normalized.slice(0, length))])
          )
        };
      } catch {
        return { exists: false, videoMatches: null };
      }
    }
    post(TYPES.DESCRIPTION_DIAGNOSTICS_RESULT, {
      requestId: data.requestId,
      videoId: data.videoId,
      playerResponse: summarize(readDescriptionPlayer),
      initialPlayerResponse: summarize(readInitialDescriptionPlayer)
    });
  }

  function replyMiniplayerTitle(event) {
    const bar = event.target;
    if (
      window !== window.top ||
      location.origin !== "https://www.youtube.com" ||
      !bar?.isConnected ||
      !bar.matches?.("ytd-miniplayer-info-bar") ||
      typeof event.detail !== "string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(event.detail)
    ) {
      return;
    }
    let videoId;
    let title;
    let playlistId;
    try {
      const player = document.getElementById("movie_player");
      const data = player?.getVideoData?.();
      videoId = data?.video_id;
      title = data?.title;
      const rawList = player?.getPlaylistId?.() || data?.list;
      if (typeof rawList === "string" && /^[\w-]{2,128}$/.test(rawList)) {
        playlistId = rawList;
      }
    } catch {
      return;
    }
    if (
      typeof videoId !== "string" ||
      !/^[\w-]{11}$/.test(videoId) ||
      typeof title !== "string" ||
      title.length > 500
    ) {
      return;
    }
    bar.dispatchEvent(
      new CustomEvent("ytt-miniplayer-title-response", {
        detail: JSON.stringify({
          requestId: event.detail,
          videoId,
          title,
          ...(playlistId ? { playlistId } : {})
        })
      })
    );
  }
  document.addEventListener("ytt-miniplayer-title-request", replyMiniplayerTitle, true);

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (
      event.source !== window ||
      !data ||
      data.namespace !== NS ||
      typeof data.type !== "string" ||
      typeof data.requestId !== "string"
    ) {
      return;
    }
    if (data.type === TYPES.DESCRIPTION_DIAGNOSTICS && event.origin === location.origin) {
      replyDescriptionDiagnostics(data);
    } else if (data.type === TYPES.DESCRIPTION_SOURCE && event.origin === location.origin) {
      replyDescriptionSource(data);
    } else if (data.type === TYPES.PING) {
      post(TYPES.PONG, {
        requestId: data.requestId,
        videoId: captionVideoId(),
        alive: true
      });
    } else if (data.type === TYPES.TRACKS && typeof data.videoId === "string") {
      replyTracks(data.requestId, data.videoId, data.quickNoTracks === true);
    } else if (
      data.type === TYPES.SET_TRACK &&
      typeof data.videoId === "string" &&
      data.track &&
      typeof data.track === "object"
    ) {
      setCaptionTrack(data.requestId, data.videoId, data.track, data.restoreOriginal === true);
    } else if (data.type === TYPES.CAPTURED && typeof data.videoId === "string") {
      post(TYPES.CAPTURED_RESULT, {
        requestId: data.requestId,
        videoId: data.videoId,
        payload: {
          captures: data.videoId === captionVideoId() ? captures.get(data.videoId) || [] : []
        }
      });
    } else if (data.type === TYPES.TRANSCRIPT && typeof data.videoId === "string") {
      replyTranscript(data.requestId, data.videoId);
    }
  });
})();
