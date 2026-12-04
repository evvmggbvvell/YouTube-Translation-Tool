"use strict";
const assert = require("node:assert/strict");
const { environment, captionResult } = require("./helpers/subtitle-lifecycle-harness");

async function setup(options = {}) {
  const env = environment();
  const { YTT, window, document } = env;
  env.settings = { enabled: options.enabled !== false, ...(options.modelId ? { modelId: options.modelId } : {}) };
  env.result = captionResult();
  env.trackListeners = new Set();
  env.reads = [];
  env.controllers = [];
  env.overlays = [];
  env.requests = [];
  env.cache = {};
  env.respond = (message) => {
    switch (message.type) {
      case YTT.Messages.GET_RUNTIME_SETTINGS:
        return { ok: true, settings: env.settings };
      case YTT.Messages.GET_SUBTITLE_APPEARANCE:
        return { ok: true, appearance: env.appearance || YTT.SubtitleAppearance.defaults };
      case YTT.Messages.CACHE_GET:
        return env.cacheRead?.(message) || { ok: true, translations: env.cache };
      case YTT.Messages.CACHE_MERGE:
        return { ok: true, captionCached: true };
      case YTT.Messages.TRANSLATE_SUBTITLE_BATCH:
        return new Promise((resolve) => env.requests.push({ message, resolve }));
      default:
        return { ok: true };
    }
  };
  window.postMessage = (data) => {
    if (data.type === YTT.Messages.PAGE_BRIDGE_PING) {
      queueMicrotask(() =>
        window.emit("message", {
          source: window,
          data: {
            ...data,
            type: YTT.Messages.PAGE_BRIDGE_PONG,
            videoId:
              new URL(env.location.href).searchParams.get("v") || env.miniplayer?.videoId || null,
            alive: true
          }
        })
      );
    }
  };
  // 宿主和原生面板只替代外部 UI；运行实际 content、控制器、Overlay、导出器和 CC 观察器。
  YTT.PlayerPanelHost = { create: () => ({ start() {}, setOpen() {}, refreshPlayer() {} }) };
  YTT.NativePanelTranslation = class {
    constructor(callbacks) {
      env.panel = this;
      this.callbacks = callbacks;
      this.enabled = false;
    }
    setContext() {}
    discover() {}
    detach() {
      this.demand(false);
    }
    invalidateSubtitles() {
      this.invalidations = (this.invalidations || 0) + 1;
    }
    updateSubtitles() {
      this.callbacks.getSubtitles()?.setPanelCueIds(this.ids || []);
    }
    demand(active, ids = []) {
      this.ids = ids;
      this.callbacks.onSubtitleDemand(active);
      this.updateSubtitles();
    }
  };
  YTT.YouTubeCaptionReader = {
    getTracksState: async () =>
      env.trackState?.() || {
        status: "ready",
        selectedTrack: (await env.selected?.()) || env.result.selectedTrack
      },
    selectTrack: (...args) => env.selectTrack(...args),
    load: (args) => {
      env.reads.push(args);
      return env.read?.(args) || Promise.resolve(env.result);
    },
    onTrackCapture: (fn) => {
      env.trackListeners.add(fn);
      return () => env.trackListeners.delete(fn);
    }
  };
  for (const file of [
    "translation-controller",
    "subtitle-position",
    "subtitle-overlay",
    "subtitle-exporter",
    "youtube-player-controls"
  ]) {
    env.load("src/content/" + file + ".js");
  }
  if (options.miniplayer) {
    YTT.YouTubePlayerControls = {
      ...YTT.YouTubePlayerControls,
      getMiniplayerContext: () => env.miniplayer || null,
      readSubtitlePlayer: () => env.miniplayer || null
    };
  }
  for (const [name, list] of [
    ["TranslationController", env.controllers],
    ["SubtitleOverlay", env.overlays]
  ]) {
    const Actual = YTT[name];
    YTT[name] = class extends Actual {
      constructor(args) {
        super(args);
        list.push(this);
      }
    };
  }
  if (options.player !== false) {
    env.current = env.player(options.cc !== false);
    document.body.appendChild(env.current.player);
  }
  env.cc = async (enabled) => {
    env.current.button.setAttribute("aria-pressed", String(enabled));
    YTT.YouTubePlayerControls.refresh();
    await env.flush();
  };
  env.status = () => env.message(YTT.Messages.GET_RUNTIME_STATUS);
  env.reply = async (entry = env.requests.shift(), text = "译文") => {
    assert(entry, "expected pending translation");
    entry.resolve({
      ok: true,
      data: {
        translations: entry.message.itemsToTranslate.map(({ id }) => ({ id, translatedText: text }))
      }
    });
    await env.flush();
  };
  env.load("src/content/subtitle-session.js");
  const create = YTT.SubtitleSession.create;
  YTT.SubtitleSession = {
    create: (dependencies) => (env.session = create(dependencies))
  };
  env.load("src/content/content.js");
  await env.advance(200);
  return env;
}
async function completeExport(env, pending, text = "译文") {
  let result;
  pending.then((value) => {
    result = value;
  });
  for (let i = 0; i < 10 && !result; i++) {
    await env.advance(150);
    for (const entry of env.requests.splice(0)) {
      await env.reply(entry, text);
    }
  }
  await env.advance(150);
  assert(result, "export must settle after all scheduled batches complete");
  return result;
}
function released(env, controller, overlay) {
  assert.equal(controller.stopped, true);
  for (const [type, listener] of [
    ["seeking", controller.onSeeking],
    ["seeked", controller.onSeeked],
    ["timeupdate", controller.onTimeUpdate],
    ["loadedmetadata", controller.onMetadata],
    ["ratechange", controller.onRateChange]
  ]) {
    assert.equal(
      controller.video.listeners.get(type)?.has(listener),
      false,
      "old video listener released: " + type
    );
  }
  assert.equal(env.window.listeners.get("online")?.has(controller.onOnline), false);
  assert.equal(env.window.listeners.get("offline")?.has(controller.onOffline), false);
  assert.equal(controller.pumpTimer, null);
  assert.equal(controller.retryBatches.length, 0);
  assert.equal(controller.exportResolve, null);
  assert.equal(controller.exportReject, null);
  assert.equal(controller.exportPromise, null);
  if (overlay) {
    assert.equal(overlay.stopped, true);
    assert.equal(overlay.frame, null);
    assert.equal(overlay.element, null);
    assert.equal(overlay.positionObserver, null);
    assert.equal(overlay.player.classList.contains("ytt-native-captions-hidden"), false);
  }
}
async function leave(env) {
  env.navigate(null);
  await env.advance(300);
  for (const entry of env.requests.splice(0)) {
    await env.reply(entry, "停止后的迟到结果");
  }
  for (const controller of env.controllers) {
    assert.equal(controller.stopped, true);
    assert.equal(controller.activeRequests.size, 0);
    assert.equal(controller.pendingIds.size, 0);
    assert.equal(controller.cancelledRequestIds.size, 0);
    assert.equal(controller.video.count(), 0);
  }
  assert.equal(env.trackListeners.size, 0);
  assert.equal(env.frames.size, 0);
  assert.equal(env.window.count("online"), 0);
  assert.equal(env.window.count("offline"), 0);
  assert.equal(env.window.count("resize"), 0);
  assert.equal(env.document.count("fullscreenchange"), 0);
  assert.equal(env.observers.filter((observer) => observer.nodes.size).length, 0);
  assert.equal([...env.timers.values()].filter((timer) => timer.interval === 1200).length, 0);
}
async function test(name, run) {
  await run();
  console.log("PASS " + name);
}
const watchdog = setTimeout(() => {
  throw new Error("subtitle lifecycle test did not settle");
}, 5000);
(async () => {
  await test("miniplayer preserves external subtitles and offset across a temporary hide and Watch return", async () => {
    const env = await setup({ enabled: false, miniplayer: true });
    env.session.setExternalSubtitle({
      videoId: "video01",
      fileHash: "fixture-external",
      fileName: "fixture.srt",
      format: "srt",
      offsetMs: 700,
      activeSource: "external",
      visible: true,
      cues: [{ id: "cue-000001", startMs: 0, endMs: 1000, text: "外部字幕", sourceIndex: 0 }]
    });
    await env.advance(160);
    env.current.video.currentTime = 0.9;
    env.paint();
    const overlay = env.overlays.at(-1);
    const controller = env.controllers.at(-1);
    const sessionId = env.session.snapshot().sessionId;
    env.window.emit("yt-navigate-start");
    env.miniplayer = { ...env.current, videoId: "video01" };
    env.navigate(null);
    await env.advance(160);
    env.paint();
    assert.equal(env.session.snapshot().sessionId, sessionId);
    assert.equal(overlay.miniplayer, true);
    assert.equal(overlay.timelineOffsetMs, 700);
    assert.equal(overlay.translationElement.textContent, "外部字幕");
    env.miniplayer = null;
    env.window.emit("yt-player-updated");
    await env.advance(100);
    assert.equal(controller.stopped, false);
    env.miniplayer = { ...env.current, videoId: "video01" };
    env.window.emit("yt-player-updated");
    env.navigate("video01");
    await env.advance(160);
    assert.equal(overlay.miniplayer, false);
    assert.equal(env.session.snapshot().sessionId, sessionId);
    env.window.emit("yt-navigate-start");
    env.navigate(null);
    env.miniplayer = null;
    env.window.emit("yt-player-updated");
    await env.advance(1650);
    released(env, controller, overlay);
    assert.equal(env.current.player.isConnected, true);
  });
  await test("CC off/on/off/reopen retains completed cues and releases old resources", async () => {
    const env = await setup({ cc: false });
    assert.equal(env.controllers.length, 0);
    await env.cc(true);
    await env.advance(5);
    const controller = env.controllers.at(-1);
    const overlay = env.overlays.at(-1);
    await env.reply();
    env.paint();
    assert.equal(env.current.player.classList.contains("ytt-native-captions-hidden"), true);
    const first = await env.status();
    await env.cc(false);
    released(env, controller, overlay);
    assert.equal(env.trackListeners.size, 0);
    assert.equal(env.frames.size, 0);
    await env.cc(true);
    const second = await env.status();
    assert(second.generation > first.generation);
    assert.notEqual(second.sessionId, first.sessionId);
    assert.equal(env.reads.length, 1, "same track may reuse caption data");
    assert.equal(env.controllers.at(-1).getTranslation("cue-000001"), "译文");
    await leave(env);
  });
  await test("same-video manual, automatic and language changes isolate late batches", async () => {
    const env = await setup();
    const initial = await env.status();
    for (const [track, language] of [
      ["auto", "en"],
      ["manual-fr", "fr"],
      ["manual", "en"]
    ]) {
      const old = env.controllers.at(-1);
      const overlay = env.overlays.at(-1);
      const late = env.requests.shift();
      env.result = captionResult(track);
      env.result.selectedTrack.languageCode = language;
      env.result.captionData.sourceLanguage = language;
      env.trackListeners.forEach((fn) => fn());
      await env.advance(200);
      released(env, old, overlay);
      const current = env.controllers.at(-1);
      assert.notEqual(current, old);
      assert.equal(current.trackKey, track);
      assert.equal((await env.status()).sourceLanguage, language);
      await env.reply(late, "旧轨道译文");
      assert.equal(old.translations.size, 0);
      assert.equal(current.translations.size, 0);
      assert.equal(old.activeRequests.size, 0);
      assert.equal(old.pendingIds.size, 0);
      assert.equal(old.cancelledRequestIds.size, 0);
      assert.equal(env.trackListeners.size, 1);
    }
    assert((await env.status()).generation > initial.generation);
    await leave(env);
  });
  await test("native auto-translation restores manual and ASR originals with no duplicate session", async () => {
    for (const kind of ["manual", "auto"]) {
      const env = await setup({ enabled: false });
      const M = env.YTT.Messages;
      env.result = captionResult(kind);
      const base = env.result.selectedTrack;
      let translated = true,
        attempts = 0,
        fail = false;
      env.trackState = () =>
        translated
          ? { status: "ready", isAutoTranslated: true, baseTrack: base, selectedTrack: null }
          : { status: "ready", selectedTrack: base };
      env.selectTrack = async (videoId, track, options) => {
        assert.equal(videoId, "video01");
        assert.equal(track, base);
        assert.equal(options.restoreOriginal, true);
        attempts++;
        if (fail) {
          return { ok: false };
        }
        translated = false;
        return { ok: true, selectedTrack: base };
      };
      env.read = () => {
        assert.equal(translated, false, "reader starts after original track is effective");
        return Promise.resolve(env.result);
      };
      await env.advance(1500);
      assert.equal(attempts, 0);
      env.settings.enabled = true;
      await env.message(M.SETTINGS_UPDATED);
      await env.advance(200);
      assert.equal(attempts, 1);
      const active = await env.status();
      assert.equal(active.cueCount, 2);
      assert.equal(active.isAutoGenerated, kind === "auto");
      await env.reply();
      env.paint();
      const batches = env.sent.filter(
        (message) => message.type === M.TRANSLATE_SUBTITLE_BATCH
      ).length;

      translated = true;
      env.trackListeners.forEach((listener) => listener());
      await env.advance(2500);
      assert.equal(translated, false);
      assert.equal(attempts, 2);
      assert.equal((await env.status()).generation, active.generation);
      assert.equal(env.reads.length, 1);
      assert.equal(
        env.sent.filter((message) => message.type === M.TRANSLATE_SUBTITLE_BATCH).length,
        batches
      );
      assert.equal(env.session.notifyTrackSelection(base), false);

      translated = true;
      fail = true;
      await env.advance(4000);
      assert.equal(
        attempts,
        3,
        "failed automatic restoration is attempted once per observed state"
      );
      assert.equal(env.current.player.classList.contains("ytt-native-captions-hidden"), false);
      env.settings.enabled = false;
      await env.message(M.SETTINGS_UPDATED);
      await env.advance(2500);
      assert.equal(attempts, 3);
      assert.equal(translated, true);
      env.session.setExternalSubtitle({
        videoId: "video01",
        fileHash: "external-while-native-translates",
        fileName: "external.srt",
        format: "srt",
        activeSource: "external",
        visible: true,
        cues: env.result.captionData.cues
      });
      await env.advance(1600);
      assert.equal(attempts, 3);
      assert.equal(translated, true);
      assert.equal(env.session.isExternalActive(), true);
      await leave(env);
    }
  });
  await test("unresolved automatic translation leaves native CC and waits for an effective original", async () => {
    const env = await setup({ cc: false });
    let translated = true, writes = 0;
    env.trackState = () =>
      translated
        ? { status: "ready", isAutoTranslated: true, baseTrack: null, selectedTrack: null }
        : { status: "ready", selectedTrack: env.result.selectedTrack };
    env.selectTrack = () => {
      writes++;
      return { ok: false };
    };
    await env.cc(true);
    await env.advance(2600);
    assert.equal(writes, 0);
    assert.equal(env.reads.length, 0);
    assert.equal(env.requests.length, 0);
    assert.equal(env.current.player.classList.contains("ytt-native-captions-hidden"), false);
    translated = false;
    await env.advance(1500);
    assert.equal(env.reads.length, 1);
    assert.equal((await env.status()).cueCount, 2);
    await leave(env);
  });
  await test("SPA video forward/back rejects late reader, cache and batch results", async () => {
    const env = await setup();
    const old = env.controllers.at(-1);
    const overlay = env.overlays.at(-1);
    const batch = env.requests.shift();
    let resolveRead;
    env.read = () =>
      new Promise((resolve) => {
        resolveRead = resolve;
      });
    env.result = captionResult("manual", "video02");
    env.navigate("video02");
    await env.advance(200);
    released(env, old, overlay);
    const loading = await env.status();
    env.read = null;
    let resolveCache;
    env.cacheRead = () =>
      new Promise((resolve) => {
        resolveCache = resolve;
      });
    env.result = captionResult();
    env.navigate("video01", "popstate");
    await env.advance(200);
    const current = env.controllers.at(-1);
    resolveRead(captionResult("auto", "video02"));
    await env.reply(batch, "旧视频译文");
    assert.equal(old.translations.size, 0);
    assert.equal((await env.status()).videoId, "video01");
    assert((await env.status()).generation > loading.generation);
    await leave(env);
    resolveCache({ ok: true, translations: { "cue-000001": "迟到缓存" } });
    await env.flush();
    assert.equal(current.translations.size, 0);
    assert.equal(env.frames.size, 0);
    assert.equal(env.controllers.length, 2, "stale reader must not create a controller");
  });
  await test("seek cancels playback batch; pause retains session; offline/online resumes", async () => {
    const env = await setup({ modelId: "deepseek-flash" });
    const current = env.controllers.at(-1);
    const first = await env.status();
    const batch = env.requests.shift();
    env.current.video.currentTime = 120;
    env.current.video.emit("seeking");
    env.current.video.emit("seeked");
    assert.equal(current.windowStartMs, 120000);
    assert.equal(current.windowEndMs, 210000);
    assert.equal(
      env.sent.filter(
        (m) =>
          m.type === env.YTT.Messages.CANCEL_TRANSLATION_REQUEST &&
          m.requestId === batch.message.requestId
      ).length,
      1
    );
    env.current.video.paused = true;
    env.current.video.emit("pause");
    env.context.navigator.onLine = false;
    env.window.emit("offline");
    assert.equal(current.pumpTimer, null);
    await env.reply(batch, "seek 之前");
    await env.advance(200);
    assert.equal(current.translations.size, 0);
    assert.equal(env.requests.length, 0);
    assert.equal((await env.status()).sessionId, first.sessionId);
    env.context.navigator.onLine = true;
    env.window.emit("online");
    await env.advance(5);
    assert.equal(env.requests.length, 1);
    assert.equal(env.requests[0].message.itemsToTranslate[0].id, "cue-000002");
    await env.reply();
    env.paint();
    assert.equal(env.current.player.classList.contains("ytt-native-captions-hidden"), true);
    assert.equal(current.activeRequests.size, 0);
    await leave(env);
    released(env, current, env.overlays.at(-1));
  });
  await test("missing player retries, player replacement releases detached player", async () => {
    const env = await setup({ player: false, enabled: false });
    env.panel.demand(true);
    await env.flush();
    assert.equal((await env.status()).state, env.YTT.Constants.SESSION_STATES.WAITING_FOR_PLAYER);
    env.current = env.player(true);
    env.document.body.appendChild(env.current.player);
    env.YTT.YouTubePlayerControls.refresh();
    await env.advance(250);
    assert.equal(env.controllers.length, 1);
    const old = env.controllers.at(-1);
    const overlay = env.overlays.at(-1);
    env.current.player.remove();
    env.current = env.player(true);
    env.document.body.appendChild(env.current.player);
    env.YTT.YouTubePlayerControls.refresh();
    await env.advance(200);
    released(env, old, overlay);
    assert.equal(env.controllers.at(-1).video, env.current.video);
    assert.equal(env.trackListeners.size, 1);
    await leave(env);
  });
  await test("runtime status uses the current Watch URL before SPA events have arrived", async () => {
    const env = await setup();
    await env.reply();
    const before = await env.status();
    assert.equal(before.captionsAvailable, true);
    assert.equal(before.videoId, "video01");
    env.location.href = env.location.origin + "/watch?v=video02";
    const during = await env.status();
    assert.equal(during.isWatchPage, true);
    assert.equal(during.videoId, "video02");
    assert.equal(during.sessionId, "");
    assert.equal(during.captionsAvailable, false);
    assert.equal(during.cueCount, 0);
    assert.equal(during.generation, before.generation);
    env.navigate("video02");
    await env.advance(200);
    const next = await env.status();
    assert.equal(next.videoId, "video02");
    assert.ok(next.generation > before.generation);
    env.location.href = env.location.origin + "/shorts/video02?v=video02";
    const unsupported = await env.status();
    assert.equal(unsupported.isWatchPage, false);
    assert.equal(unsupported.videoId, "");
    assert.equal(unsupported.captionsAvailable, false);
    await leave(env);
  });
  await test("player wait times out without creating session resources", async () => {
    const env = await setup({ player: false, enabled: false });
    env.panel.demand(true);
    await env.advance(10000);
    assert.equal((await env.status()).code, env.YTT.Messages.PLAYER_NOT_READY);
    assert.equal(env.controllers.length, 0);
    assert.equal(env.frames.size, 0);
    await leave(env);
    const cancelled = await setup({ player: false, enabled: false });
    cancelled.panel.demand(true);
    await cancelled.flush();
    cancelled.panel.demand(false);
    await cancelled.flush();
    assert.equal(cancelled.controllers.length, 0);
    assert.equal(
      [...cancelled.timers.values()].filter((timer) => !timer.interval).length,
      0,
      "stopped player wait is released immediately"
    );
    await leave(cancelled);
  });
  await test("failed caption sources keep native captions; transcript fallback displays", async () => {
    const env = await setup({ cc: false });
    env.read = async () => ({ ok: false, code: env.YTT.Messages.ALL_CAPTION_SOURCES_FAILED });
    await env.cc(true);
    assert.equal((await env.status()).code, env.YTT.Messages.ALL_CAPTION_SOURCES_FAILED);
    assert.equal(env.controllers.length, 0);
    assert.equal(env.current.player.classList.contains("ytt-native-captions-hidden"), false);
    await env.cc(false);
    env.read = async () => ({ ...env.result, format: "transcript-panel" });
    await env.cc(true);
    await env.advance(5);
    await env.reply();
    env.paint();
    assert.equal((await env.status()).captionFormat, "transcript-panel");
    await leave(env);
  });
  await test("complete current translations replace CC; API failures and disable release it", async () => {
    const env = await setup({ cc: false });
    const M = env.YTT.Messages;
    const player = env.current.player;
    const hidesNative = () => player.classList.contains("ytt-native-captions-hidden");
    env.appearance = { ...env.YTT.SubtitleAppearance.defaults, enabled: true };
    void env.message(M.SUBTITLE_APPEARANCE_CHANGED);
    await env.flush();
    await env.cc(true);
    await env.advance(10);
    env.paint();
    assert.equal(hidesNative(), false, "in-flight translation preserves native CC");
    for (const code of [M.TRANSLATION_TIMEOUT, M.INVALID_API_KEY]) {
      assert.ok(env.requests.length);
      env.requests.splice(0).forEach(({ resolve }) => resolve({ ok: false, code }));
      await env.advance(100);
      env.paint();
      assert.equal(hidesNative(), false, code);
      await env.session.restart("manual-retry");
      await env.advance(10);
    }
    for (const entry of env.requests.splice(0)) {
      await env.reply(entry);
    }
    env.paint();
    assert.equal(hidesNative(), true);
    env.settings = { enabled: false };
    await env.message(M.SETTINGS_UPDATED);
    assert.equal(hidesNative(), false);
    assert.equal(env.current.button.getAttribute("aria-pressed"), "true");
    assert.equal(player.classList.contains("ytt-custom-captions"), true);
    await leave(env);
  });
  await test("video element replacement and page restore release the old Overlay", async () => {
    const env = await setup();
    await env.reply();
    env.paint();
    const { player, video } = env.current;
    const overlay = env.overlays.at(-1);
    const controller = env.controllers.at(-1);
    assert.equal(player.classList.contains("ytt-native-captions-hidden"), true);
    const replacement = env.player().video;
    video.remove();
    player.appendChild(replacement);
    env.YTT.YouTubePlayerControls.refresh();
    released(env, controller, overlay);
    await env.advance(200);
    assert.equal(env.overlays.at(-1).video, replacement);
    const late = env.requests.shift();
    env.window.emit("pagehide", { persisted: true });
    assert.equal(player.classList.contains("ytt-native-captions-hidden"), false);
    assert.equal(env.frames.size, 0);
    if (late) {
      await env.reply(late);
    }
    env.paint();
    assert.equal(player.classList.contains("ytt-native-captions-hidden"), false);
    env.window.emit("pageshow", { persisted: true });
    await env.advance(200);
    const controllerAfterRestore = env.controllers.at(-1);
    assert.equal(controllerAfterRestore.video, replacement);
    assert.equal(controllerAfterRestore.stopped, false);
    await leave(env);
  });
  await test("panel-only demand works with extension and CC off, without Overlay", async () => {
    const env = await setup({ enabled: false, cc: false });
    env.panel.enabled = true;
    env.panel.demand(true, ["cue-000002"]);
    await env.advance(5);
    assert.equal(env.reads[0].passive, true);
    assert.equal(env.reads[0].isCaptionsEnabled(), true, "reader guard uses combined demand");
    assert.equal(env.reads[0].allowTranscriptFallback(), false);
    const controller = env.controllers.at(-1);
    assert.equal(controller.playbackDemand, false);
    assert.equal(env.overlays.length, 0);
    assert.equal(env.requests[0].message.itemsToTranslate[0].id, "cue-000002");
    env.panel.demand(false);
    assert.equal(controller.stopped, false, "in-flight panel batch may settle");
    await env.reply();
    assert.equal(controller.getTranslation("cue-000002"), "译文");
    released(env, controller);
    assert.equal(env.trackListeners.size, 0);
    await leave(env);
  });
  await test("CC off preserves independent panel request and removes only Overlay", async () => {
    const env = await setup();
    const controller = env.controllers.at(-1);
    const overlay = env.overlays.at(-1);
    env.panel.enabled = true;
    env.panel.demand(true, ["cue-000002"]);
    await env.cc(false);
    assert.equal(controller.stopped, false);
    assert.equal(controller.playbackDemand, false);
    assert.equal(overlay.stopped, true);
    assert.equal(env.frames.size, 0);
    await env.reply();
    await env.advance(150);
    assert.equal(env.requests[0].message.itemsToTranslate[0].id, "cue-000002");
    await env.reply();
    env.panel.demand(false);
    await env.flush();
    released(env, controller, overlay);
    await leave(env);
  });
  await test("original/partial/full SRT and navigation during concurrent full exports", async () => {
    const env = await setup();
    const M = env.YTT.Messages;
    await env.reply();
    const partialPrompt = await env.message(M.EXPORT_TRANSLATED_SUBTITLES);
    assert.equal(partialPrompt.code, M.PARTIAL_TRANSLATION);
    const original = await env.message(M.EXPORT_ORIGINAL_SUBTITLES);
    assert.equal(
      original.srt,
      "1\n00:00:00,000 --> 00:00:01,000\nsource 0\n\n2\n00:02:00,000 --> 00:02:01,000\nsource 1\n"
    );
    const partial = await env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "partial" });
    assert.equal(partial.filename, "video01-translated-partial.srt");
    assert.equal(partial.srt, "1\n00:00:00,000 --> 00:00:01,000\n译文\n");
    const full = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    const duplicate = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    await env.advance(150);
    await env.reply();
    await env.advance(150);
    const result = await full;
    assert.deepEqual(await duplicate, result);
    assert.deepEqual(await env.message(M.EXPORT_TRANSLATED_SUBTITLES), result);
    assert.equal(result.filename, "video01-translated.srt");
    assert.equal(
      result.srt,
      "1\n00:00:00,000 --> 00:00:01,000\n译文\n\n2\n00:02:00,000 --> 00:02:01,000\n译文\n"
    );
    assert.equal(env.controllers.at(-1).exportInProgress, false);
    await leave(env);

    const switching = await setup();
    const old = switching.controllers.at(-1);
    const overlay = switching.overlays.at(-1);
    const exports = [
      switching.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" }),
      switching.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" })
    ];
    switching.result = captionResult("manual", "video02");
    switching.navigate("video02");
    await switching.advance(300);
    const stopped = await Promise.all(exports);
    assert(stopped.every((value) => !value.ok && value.code === M.SESSION_STOPPED && !value.srt));
    released(switching, old, overlay);
    assert.equal(old.exportInProgress, false, "stopped export flag must be cleared");
    await switching.reply(switching.requests.shift(), "迟到导出译文");
    assert.equal(old.translations.size, 0);
    assert.equal(switching.controllers.at(-1).translations.size, 0);
    await leave(switching);
    assert.equal(
      [...switching.timers.values()].filter((timer) => timer.interval === 250).length,
      0
    );
  });
  await test("export eligibility rejects missing captions and URL changes before navigation dispatch", async () => {
    const empty = await setup({ cc: false });
    const M = empty.YTT.Messages;
    assert.equal(empty.session.exportOriginal().code, M.CAPTIONS_DATA_UNAVAILABLE);
    assert.equal((await empty.session.exportTranslated("full")).code, M.CAPTIONS_DATA_UNAVAILABLE);
    await leave(empty);
    const env = await setup();
    env.location.href = "https://www.youtube.com/watch?v=video02";
    assert.equal(
      (await env.message(M.EXPORT_ORIGINAL_SUBTITLES)).code,
      M.CAPTIONS_DATA_UNAVAILABLE
    );
    assert.equal(
      (await env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "partial" })).code,
      M.CAPTIONS_DATA_UNAVAILABLE
    );
    await leave(env);
  });
  await test("track switch cancels full export and the new session exports independently", async () => {
    const env = await setup();
    const M = env.YTT.Messages;
    const old = env.controllers.at(-1);
    const late = env.requests.shift();
    const pending = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    env.result = captionResult("auto");
    env.trackListeners.forEach((fn) => fn());
    await env.advance(200);
    assert.equal((await pending).code, M.SESSION_STOPPED);
    released(env, old, env.overlays[0]);
    await env.reply(late, "旧轨导出结果");
    for (const entry of env.requests.filter((entry) => entry.message.sessionId === old.sessionId)) {
      await env.reply(entry, "旧轨导出结果");
    }
    env.requests = env.requests.filter((entry) => entry.message.sessionId !== old.sessionId);
    assert.equal(old.translations.size, 0);
    const full = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    const result = await completeExport(env, full, "新轨译文");
    assert.equal(result.ok, true);
    assert(result.srt.includes("新轨译文"));
    assert(!result.srt.includes("旧轨"));
    await leave(env);
  });
  await test("CC stop settles duplicate exports immediately and reopen starts with clean state", async () => {
    const env = await setup();
    const M = env.YTT.Messages;
    const old = env.controllers.at(-1);
    const pending = [1, 2].map(() => env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" }));
    let settled = 0;
    pending.forEach((value) => value.then(() => settled++));
    await env.cc(false);
    assert.equal(settled, 2, "no polling delay remains after stop");
    assert((await Promise.all(pending)).every((value) => value.code === M.SESSION_STOPPED));
    released(env, old, env.overlays[0]);
    await env.reply(undefined, "停止后迟到结果");
    assert.equal(old.exportInProgress, false);
    await env.cc(true);
    assert.notEqual(env.controllers.at(-1), old);
    assert.equal((await env.status()).exportInProgress, false);
    const full = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    assert.equal((await completeExport(env, full)).ok, true);
    await leave(env);
  });
  await test("full export failure releases shared task and a retry can complete", async () => {
    for (const codeName of ["INVALID_API_KEY", "RATE_LIMITED"]) {
      const env = await setup();
      const M = env.YTT.Messages;
      await env.reply();
      const controller = env.controllers.at(-1);
      const pending = [1, 2].map(() =>
        env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" })
      );
      let results = [];
      pending.forEach((value) => value.then((result) => results.push(result)));
      await env.advance(150);
      env.requests.shift().resolve({ ok: false, code: M[codeName] });
      await env.advance(150);
      assert.equal(results.length, 2, codeName + " must settle both exports");
      assert(results.every((value) => value.code === M.TRANSLATION_INCOMPLETE && !value.srt));
      assert.equal(controller.exportInProgress, false);
      assert.equal(controller.exportPromise, null);
      assert.equal(controller.exportResolve, null);
      assert.equal(controller.exportReject, null);
      if (codeName === "INVALID_API_KEY") {
        assert.equal((await env.status()).code, M.INVALID_API_KEY, "keep the fatal runtime code");
      }
      const retry = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
      await env.advance(5);
      await env.reply();
      await env.advance(150);
      assert.equal((await retry).ok, true);
      await leave(env);
    }
  });
  await test("cancelled export batches ignore late results and retry within the same export", async () => {
    const env = await setup();
    const M = env.YTT.Messages;
    const controller = env.controllers.at(-1);
    const late = env.requests.shift();
    const pending = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    env.current.video.currentTime = 120;
    env.current.video.emit("seeking");
    await env.reply(late, "已取消的译文");
    assert.equal(controller.translations.size, 0);
    await env.advance(5);
    env.requests.shift().resolve({ ok: false, code: M.TRANSLATION_REQUEST_ABORTED });
    const result = await completeExport(env, pending, "有效译文");
    assert.equal(result.ok, true);
    assert(result.srt.includes("有效译文"));
    assert(!result.srt.includes("已取消"));
    assert.equal(controller.exportInProgress, false);
    assert.equal(controller.cancelledRequestIds.size, 0);
    await leave(env);
  });
  await test("stop after translation resolves but before SRT continuation rejects the old export", async () => {
    const env = await setup();
    const M = env.YTT.Messages;
    await env.reply();
    const old = env.controllers.at(-1);
    const finish = old.finishExport;
    old.finishExport = function (ok, code) {
      finish.call(this, ok, code);
      if (ok) {
        env.session.stop(M.SESSION_STOPPED);
      }
    };
    const pending = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    await env.advance(150);
    await env.reply();
    await env.advance(150);
    const result = await pending;
    assert.equal(result.code, M.STALE_SESSION);
    assert.equal(result.srt, undefined);
    released(env, old, env.overlays[0]);
    old.finishExport(true);
    assert.equal((await env.status()).state, env.YTT.Constants.SESSION_STATES.STOPPED);
    assert.equal((await env.status()).exportInProgress, false);
    await env.session.start("after-export-stop");
    assert.notEqual(env.controllers.at(-1), old);
    assert.equal((await env.status()).exportInProgress, false);
    await leave(env);
  });
  await test("matching tracks display offline and re-evaluate target and track changes", async () => {
    const env = await setup({ cc: false });
    const { Messages: M, Constants: C } = env.YTT;
    for (const [index, [source, target, modelId, online]] of [
      ["zh-Hans", "zh-CN", "invalid-model", false],
      ["zh-Hans", "zh-CN", C.DEEPSEEK_MODEL_ID, true],
      ["en-US", "en", C.DEFAULT_GEMINI_MODEL_ID, true],
      ["ko-KR", "ko", C.CHROME_LOCAL_MODEL_ID, true]
    ].entries()) {
      env.context.navigator.onLine = online;
      env.result = captionResult("track-" + index);
      env.result.selectedTrack.languageCode = source;
      env.result.captionData.sourceLanguage = source;
      env.settings = {
        enabled: true,
        targetLanguage: target,
        modelId,
        bilingual: true
      };
      await env.message(M.SETTINGS_UPDATED);
      await env.cc(true);
      await env.advance(150);
      env.paint();
      const overlay = env.overlays.at(-1);
      assert.equal(env.session.snapshot().translationMode, C.TRANSLATION_MODES.PASSTHROUGH);
      assert.equal(overlay.translationElement.textContent, "source 0");
      assert.equal(overlay.originalElement.textContent, "");
      assert.equal(env.current.player.classList.contains("ytt-native-captions-hidden"), true);
      await env.cc(false);
      assert.equal(env.current.player.classList.contains("ytt-native-captions-hidden"), false);
    }
    assert.equal(env.requests.length, 0);
    env.settings = { ...env.settings, modelId: C.DEEPSEEK_MODEL_ID, targetLanguage: "zh-CN" };
    env.result = captionResult("traditional");
    env.result.captionData.sourceLanguage = "zh-TW";
    env.result.selectedTrack.languageCode = "zh-TW";
    await env.message(M.SETTINGS_UPDATED);
    await env.cc(true);
    await env.advance(250);
    assert.equal(env.session.snapshot().translationMode, C.TRANSLATION_MODES.TRANSLATE);
    assert.equal(env.requests[0].message.sourceLanguage, "zh-TW");
    await env.reply(undefined, "简体字幕");
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "简体字幕");
    env.result = captionResult("english");
    env.trackListeners.forEach((listener) => listener());
    await env.advance(500);
    assert.equal(env.requests[0].message.sourceLanguage, "en");
    await env.reply(undefined, "英文译文");
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "英文译文");
    env.settings = { ...env.settings, targetLanguage: "en" };
    await env.message(M.SETTINGS_UPDATED);
    await env.advance(250);
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "source 0");
    assert.equal(env.overlays.at(-1).originalElement.textContent, "");
    assert.equal(env.requests.length, 0);
    await leave(env);
  });
  await test("passthrough renders and settles full exports received while persisting captions", async () => {
    const env = await setup({ cc: false });
    const M = env.YTT.Messages;
    env.result.captionData.sourceLanguage = "zh-CN";
    env.result.selectedTrack.languageCode = "zh-CN";
    let persist;
    const respond = env.respond;
    env.respond = (message) =>
      message.type === M.CACHE_MERGE
        ? new Promise((resolve) => {
            persist = resolve;
          })
        : respond(message);
    await env.cc(true);
    const controller = env.controllers.at(-1);
    assert.equal(controller.loadingCache, true);
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "source 0");
    const pending = env.message(M.EXPORT_TRANSLATED_SUBTITLES, { mode: "full" });
    let result;
    pending.then((value) => {
      result = value;
    });
    assert.equal(controller.exportInProgress, true);
    persist({ ok: true, captionCached: true });
    await env.flush();
    assert.equal(result?.ok, true, "passthrough completion must settle the waiting export");
    assert.equal(result.srt, env.session.exportOriginal().srt);
    assert.equal(controller.exportInProgress, false);
    assert.equal(controller.exportPromise, null);
    assert.equal(env.requests.length, 0, "passthrough does not issue translation requests");
    await leave(env);
  });
  await test("duplicate starts await one pending reader and keep one listener set", async () => {
    const env = await setup({ cc: false });
    let resolve;
    env.read = () =>
      new Promise((done) => {
        resolve = done;
      });
    await env.cc(true);
    const generation = env.session.snapshot().generation;
    let completed = 0;
    const starts = [env.session.start("repeat"), env.session.start("repeat")];
    starts.forEach((promise) => promise.then(() => completed++));
    await env.flush();
    assert.equal(completed, 0, "all duplicate callers await the same running task");
    assert.equal(env.reads.length, 1);
    resolve(env.result);
    await Promise.all(starts);
    assert.equal(env.session.snapshot().generation, generation);
    assert.equal(env.controllers.length, 1);
    assert.equal(env.trackListeners.size, 1);
    assert.equal([...env.timers.values()].filter((timer) => timer.interval === 1200).length, 1);
    await leave(env);
  });
  await test("snapshots, panel capability and export results do not expose writable session state", async () => {
    const env = await setup();
    env.panel.demand(true);
    await env.flush();
    const snapshot = env.session.snapshot();
    snapshot.state = "mutated";
    snapshot.diagnostic.state = "mutated";
    assert.notEqual(env.session.snapshot().state, "mutated");
    assert.notEqual(env.session.snapshot().diagnostic.state, "mutated");
    const panel = env.session.getSubtitles();
    assert.equal(panel, env.session.getSubtitles(), "panel identity is stable within a session");
    assert.deepEqual(Object.keys(panel).sort(), [
      "cues",
      "getTranslation",
      "setPanelCueIds",
      "translationMode"
    ]);
    assert.throws(() => {
      panel.cues[0].text = "mutated";
    }, TypeError);
    assert.equal(env.session.captureExport, undefined);
    const exported = env.session.exportOriginal();
    assert.deepEqual(Object.keys(exported).sort(), ["filename", "ok", "srt"]);
    exported.srt = "mutated";
    assert.notEqual(env.session.exportOriginal().srt, "mutated");
    const controller = env.controllers.at(-1);
    const pending = controller.panelCueIds.size;
    env.session.stop("test-stop");
    env.session.stop("test-stop");
    assert.equal(env.session.exportOriginal().code, env.YTT.Messages.CAPTIONS_DATA_UNAVAILABLE);
    assert.equal(
      (await env.session.exportTranslated("partial")).code,
      env.YTT.Messages.CAPTIONS_DATA_UNAVAILABLE
    );
    assert.equal(env.session.getSubtitles(), null);
    panel.setPanelCueIds(["cue-000002"]);
    assert.equal(controller.panelCueIds.size, pending, "old panel capability cannot schedule work");
    assert.equal(panel.getTranslation("cue-000001"), null);
    await env.reply();
    released(env, controller, env.overlays.at(-1));
    await leave(env);
  });
  await test("stop cancels pending player wait, capture debounce and scheduled restart", async () => {
    const waiting = await setup({ player: false, enabled: false });
    waiting.panel.demand(true);
    await waiting.flush();
    assert([...waiting.timers.values()].some((timer) => !timer.interval));
    waiting.session.scheduleStart(true, "navigation");
    waiting.session.stop("test-stop");
    assert.equal([...waiting.timers.values()].filter((timer) => !timer.interval).length, 0);
    await waiting.advance(250);
    assert.equal(waiting.controllers.length, 0);
    await leave(waiting);
    const env = await setup();
    for (let i = 0; i < 10; i++) {
      env.trackListeners.forEach((listener) => listener());
    }
    assert.equal(
      [...env.timers.values()].filter((timer) => !timer.interval).length,
      1,
      "capture bursts share one 80ms check"
    );
    env.session.scheduleStart(true, "track-change");
    env.session.stop("test-stop");
    assert.equal([...env.timers.values()].filter((timer) => !timer.interval).length, 0);
    const generation = env.session.snapshot().generation;
    await env.advance(250);
    assert.equal(env.session.snapshot().generation, generation);
    assert.equal(env.trackListeners.size, 0);
    await leave(env);
  });
  await test("late initial track lookup cannot start reader work after stop", async () => {
    const env = await setup({ cc: false });
    let resolve;
    env.selected = () =>
      new Promise((done) => {
        resolve = done;
      });
    await env.cc(true);
    env.session.stop("test-stop");
    resolve(env.result.selectedTrack);
    await env.flush();
    assert.equal(env.reads.length, 0);
    assert.equal(env.controllers.length, 0);
    assert.equal(env.trackListeners.size, 0);
    await leave(env);
  });
  await test("CC changes synchronize Overlay while controller cache startup is pending", async () => {
    const env = await setup({ cc: false });
    let resolve;
    env.cacheRead = () =>
      new Promise((done) => {
        resolve = done;
      });
    await env.cc(true);
    const controller = env.controllers.at(-1);
    assert.equal(controller.loadingCache, true);
    env.panel.enabled = true;
    env.panel.demand(true);
    await env.cc(false);
    assert.equal(controller.stopped, false);
    assert.equal(controller.playbackDemand, false);
    assert.equal(env.overlays.at(-1).stopped, true);
    await env.cc(true);
    assert.equal(env.controllers.length, 1);
    assert.equal(env.overlays.at(-1).stopped, false);
    assert.equal(controller.playbackDemand, true);
    resolve({ ok: true, translations: {} });
    await env.flush();
    assert.equal(controller.loadingCache, false);
    assert.equal(env.trackListeners.size, 1);
    await leave(env);
  });
  await test("notifyTrackSelection restarts active demand without forcing CC or clearing cache", async () => {
    const env = await setup({ cc: false });
    assert.equal(
      env.session.notifyTrackSelection({
        languageCode: "ja",
        vssId: ".ja",
        kind: "",
        name: "Japanese"
      }),
      false
    );
    assert.equal(env.controllers.length, 0);

    await env.cc(true);
    await env.flush();
    assert.equal(env.controllers.length, 1);
    const firstController = env.controllers[0];
    env.result = captionResult("manual-ja");
    env.result.selectedTrack.languageCode = "ja";
    env.result.captionData.sourceLanguage = "ja";
    assert.equal(env.session.notifyTrackSelection(env.result.selectedTrack), true);
    assert.equal(firstController.stopped, true);
    await env.advance(60);
    await env.flush();
    assert.equal(env.controllers.length, 2);
    assert.equal(env.session.snapshot().sourceLanguage, "ja");
    await leave(env);
  });
  await test("external subtitle reuses usable native button, isolates native CC state, and restores on exit", async () => {
    const env = await setup({ cc: true, enabled: false });
    const nativeBtn = env.current.button;
    const player = env.current.player;
    let nativeClicks = 0;
    let nativeKeyC = 0;
    nativeBtn.addEventListener("click", (e) => {
      if (!e.defaultPrevented) {
        nativeClicks += 1;
      }
    });
    env.window.addEventListener("keydown", (e) => {
      if (!e.defaultPrevented && e.code === "KeyC") {
        nativeKeyC += 1;
      }
    });

    const extCues = [
      { id: "cue-000001", startMs: 0, endMs: 2000, durationMs: 2000, text: "Ext line 1", sourceIndex: 0 }
    ];
    assert.equal(
      env.session.setExternalSubtitle({
        videoId: "video01",
        fileHash: "sha256-ext",
        fileName: "ext.srt",
        format: "srt",
        sourceLanguage: "en",
        offsetMs: 0,
        activeSource: "external",
        visible: true,
        cues: extCues
      }),
      true
    );
    const syncBtn = () => {
      const snap = env.session.snapshot();
      env.YTT.YouTubePlayerControls.setExternalCaptionsMode(
        snap.sourceType === "external"
          ? {
              active: true,
              visible: snap.externalVisible === true,
              onToggle: (nextVisible) => {
                env.session.setExternalVisible(nextVisible);
                syncBtn();
              }
            }
          : { active: false }
      );
    };
    syncBtn();
    await env.advance(200);
    await env.flush();

    // 复用真实原生按钮，不生成重复兼容按钮，原生抑制类生效
    assert.equal(env.document.getElementById("ytt-external-captions-button"), null);
    assert.equal(env.current.player.querySelector(".ytp-subtitles-button"), nativeBtn);
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(nativeBtn.getAttribute("data-ytt-external-captions"), "true");
    assert.equal(player.classList.contains("ytt-external-captions-active"), true);
    assert.equal(player.classList.contains("ytt-native-captions-hidden"), true);
    assert.equal((await env.status()).youtubeCaptionsEnabled, true);
    assert.equal(env.requests.length, 0);

    // 翻译关闭时渲染外部原文
    env.paint();
    const overlay1 = env.overlays.at(-1);
    assert.equal(overlay1.element.style.display, "block");
    assert.equal(overlay1.translationElement.textContent, "Ext line 1");

    // 点击复用原生按钮关闭外部字幕：不触发原生点击、保持外部来源与原生抑制
    nativeBtn.emit("click", { target: nativeBtn });
    await env.flush();
    assert.equal(nativeClicks, 0);
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(env.session.snapshot().sourceType, "external");
    assert.equal(env.session.snapshot().externalVisible, false);
    assert.equal(player.classList.contains("ytt-external-captions-active"), true);
    assert.equal(overlay1.stopped, true);
    assert.equal((await env.status()).youtubeCaptionsEnabled, true);

    // KeyC 在非编辑态重新开启外部字幕，不触发原生 KeyC
    env.window.emit("keydown", { code: "KeyC", target: env.document.body });
    await env.flush();
    assert.equal(nativeKeyC, 0);
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(env.session.snapshot().externalVisible, true);
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "Ext line 1");

    // 编辑态 KeyC 不拦截
    const inputEl = env.document.createElement("input");
    inputEl.type = "text";
    env.window.emit("keydown", { code: "KeyC", target: inputEl });
    await env.flush();
    assert.equal(env.session.snapshot().externalVisible, true);

    // 外部模式下原生切轨事件不干扰外部会话
    assert.equal(
      env.session.notifyTrackSelection({ languageCode: "ja", vssId: ".ja", kind: "", name: "Japanese" }),
      false
    );
    assert.equal(env.session.snapshot().sourceType, "external");

    // 开启翻译后显示外部译文，关闭翻译回退外部原文且不改变显示状态
    env.settings = { enabled: true, modelId: "deepseek-flash" };
    await env.message(env.YTT.Messages.SETTINGS_UPDATED);
    await env.advance(120);
    await env.reply(env.requests.shift(), "外部译文");
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "外部译文");
    env.settings = { enabled: false };
    await env.message(env.YTT.Messages.SETTINGS_UPDATED);
    await env.advance(20);
    assert.equal(env.overlays.at(-1).translationElement.textContent, "Ext line 1");
    assert.equal(env.session.snapshot().externalVisible, true);

    // 切回 YouTube 字幕：解除抑制、恢复原生按钮属性与原生开关控制，保留外部文件记录
    assert.equal(env.session.switchSource("youtube"), true);
    syncBtn();
    await env.advance(200);
    assert.equal(player.classList.contains("ytt-external-captions-active"), false);
    assert.equal(nativeBtn.getAttribute("data-ytt-external-captions"), null);
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(env.session.snapshot().sourceType, "youtube");
    assert.equal(env.session.snapshot().hasSavedExternal, true);
    nativeBtn.emit("click", { target: nativeBtn });
    assert.equal(nativeClicks, 1);

    await leave(env);
  });
  await test("external subtitle falls back to #ytt-external-captions-button when native button is unusable", async () => {
    const env = await setup({ cc: false, enabled: false });
    const nativeBtn = env.current.button;
    const controls = nativeBtn.parentElement;
    controls.className = "ytp-right-controls";
    nativeBtn.disabled = true;
    env.YTT.YouTubePlayerControls.refresh();

    env.session.setExternalSubtitle({
      videoId: "video01",
      fileHash: "sha256-ext-fallback",
      fileName: "fallback.srt",
      format: "srt",
      sourceLanguage: "en",
      offsetMs: 0,
      activeSource: "external",
      visible: true,
      cues: [
        { id: "cue-000001", startMs: 0, endMs: 2000, durationMs: 2000, text: "Fallback line", sourceIndex: 0 }
      ]
    });
    const syncBtn = () => {
      const snap = env.session.snapshot();
      env.YTT.YouTubePlayerControls.setExternalCaptionsMode(
        snap.sourceType === "external"
          ? {
              active: true,
              visible: snap.externalVisible === true,
              onToggle: (nextVisible) => {
                env.session.setExternalVisible(nextVisible);
                syncBtn();
              }
            }
          : { active: false }
      );
    };
    syncBtn();
    await env.advance(200);

    const extBtn = env.document.getElementById("ytt-external-captions-button");
    assert.ok(extBtn);
    assert.equal(nativeBtn.getAttribute("data-ytt-native-hidden"), "true");
    assert.equal(extBtn.getAttribute("aria-pressed"), "true");
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "Fallback line");

    extBtn.emit("click", { target: extBtn });
    assert.equal(extBtn.getAttribute("aria-pressed"), "false");
    assert.equal(env.session.snapshot().externalVisible, false);

    env.session.clearExternalSubtitle();
    syncBtn();
    assert.equal(env.document.getElementById("ytt-external-captions-button"), null);
    assert.equal(nativeBtn.getAttribute("data-ytt-native-hidden"), null);
    await leave(env);
  });
  await test("native caption button syncs Delhi modern SVG path[d], avoids observer loops, recovers DOM rewrites, and restores on exit", async () => {
    const OFF_D =
      "M21.20 3.01L21 3H3L2.79 3.01C2.30 3.06 1.84 3.29 1.51 3.65C1.18 4.02 .99 4.50 1 5V19L1.01 19.20C1.05 19.66 1.26 20.08 1.58 20.41C1.91 20.73 2.33 20.94 2.79 20.99L3 21H21L21.20 20.98C21.66 20.94 22.08 20.73 22.41 20.41C22.73 20.08 22.94 19.66 22.99 19.20L23 19V5C23.00 4.50 22.81 4.02 22.48 3.65C22.15 3.29 21.69 3.06 21.20 3.01ZM3 19V5H21V19H3ZM8 11H6C5.73 11 5.48 11.10 5.29 11.29C5.10 11.48 5 11.73 5 12C5 12.26 5.10 12.51 5.29 12.70C5.48 12.89 5.73 13 6 13H8C8.26 13 8.51 12.89 8.70 12.70C8.89 12.51 9 12.26 9 12C9 11.73 8.89 11.48 8.70 11.29C8.51 11.10 8.26 11 8 11ZM18 11H12C11.73 11 11.48 11.10 11.29 11.29C11.10 11.48 11 11.73 11 12C11 12.26 11.10 12.51 11.29 12.70C11.48 12.89 11.73 13 12 13H18C18.26 13 18.51 12.89 18.70 12.70C18.89 12.51 19 12.26 19 12C19 11.73 18.89 11.48 18.70 11.29C18.51 11.10 18.26 11 18 11ZM18 15H16C15.73 15 15.48 15.10 15.29 15.29C15.10 15.48 15 15.73 15 16C15 16.26 15.10 16.51 15.29 16.70C15.48 16.89 15.73 17 16 17H18C18.26 17 18.51 16.89 18.70 16.70C18.89 16.51 19 16.26 19 16C19 15.73 18.89 15.48 18.70 15.29C18.51 15.10 18.26 15 18 15ZM12 15H6C5.73 15 5.48 15.10 5.29 15.29C5.10 15.48 5 15.73 5 16C5 16.26 5.10 16.51 5.29 16.70C5.48 16.89 5.73 17 6 17H12C12.26 17 12.51 16.89 12.70 16.70C12.89 16.51 13 16.26 13 16C13 15.73 12.89 15.48 12.70 15.29C12.51 15.10 12.26 15 12 15Z";
    const ON_D =
      "M21 3H3C2.46 3 1.96 3.21 1.58 3.58C1.21 3.96 1 4.46 1 5V19C1 19.53 1.21 20.03 1.58 20.41C1.96 20.78 2.46 21 3 21H21C21.53 21 22.03 20.78 22.41 20.41C22.78 20.03 23 19.53 23 19V5C23 4.46 22.78 3.96 22.41 3.58C22.03 3.21 21.53 3 21 3ZM6 11H8C8.26 11 8.51 11.10 8.70 11.29C8.89 11.48 9 11.73 9 12C9 12.26 8.89 12.51 8.70 12.70C8.51 12.89 8.26 13 8 13H6C5.73 13 5.48 12.89 5.29 12.70C5.10 12.51 5 12.26 5 12C5 11.73 5.10 11.48 5.29 11.29C5.48 11.10 5.73 11 6 11ZM12 11H18C18.26 11 18.51 11.10 18.70 11.29C18.89 11.48 19 11.73 19 12C19 12.26 18.89 12.51 18.70 12.70C18.51 12.89 18.26 13 18 13H12C11.73 13 11.48 12.89 11.29 12.70C11.10 12.51 11 12.26 11 12C11 11.73 11.10 11.48 11.29 11.29C11.48 11.10 11.73 11 12 11ZM16 15H18C18.26 15 18.51 15.10 18.70 15.29C18.89 15.48 19 15.73 19 16C19 16.26 18.89 16.51 18.70 16.70C18.51 16.89 18.26 17 18 17H16C15.73 17 15.48 16.89 15.29 16.70C15.10 16.51 15 16.26 15 16C15 15.73 15.10 15.48 15.29 15.29C15.48 15.10 15.73 15 16 15ZM6 15H12C12.26 15 12.51 15.10 12.70 15.29C12.89 15.48 13 15.73 13 16C13 16.26 12.89 16.51 12.70 16.70C12.51 16.89 12.26 17 12 17H6C5.73 17 5.48 16.89 5.29 16.70C5.10 16.51 5 16.26 5 16C5 15.73 5.10 15.48 5.29 15.29C5.48 15.10 5.73 15 6 15Z";

    const env = await setup({ cc: false, enabled: false });
    const nativeBtn = env.current.button;
    const iconWrap = env.document.createElement("div");
    iconWrap.className = "ytp-subtitles-button-icon";
    const svg = env.document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const pathEl = env.document.createElementNS("http://www.w3.org/2000/svg", "path");
    pathEl.setAttribute("d", OFF_D);
    svg.appendChild(pathEl);
    iconWrap.appendChild(svg);
    nativeBtn.appendChild(iconWrap);

    let dWriteCount = 0;
    const origSetAttr = pathEl.setAttribute.bind(pathEl);
    pathEl.setAttribute = (name, val) => {
      if (name === "d") {
        dWriteCount += 1;
      }
      return origSetAttr(name, val);
    };

    const playerObs = env.observers.find((obs) => obs.nodes.has(env.current.player));
    assert.ok(playerObs);
    const syncBtn = () => {
      const snap = env.session.snapshot();
      env.YTT.YouTubePlayerControls.setExternalCaptionsMode(
        snap.sourceType === "external"
          ? {
              active: true,
              visible: snap.externalVisible === true,
              onToggle: (nextVisible) => {
                env.session.setExternalVisible(nextVisible);
                syncBtn();
              }
            }
          : { active: false }
      );
    };

    env.session.setExternalSubtitle({
      videoId: "video01",
      fileHash: "sha256-icon",
      fileName: "icon.srt",
      format: "srt",
      sourceLanguage: "und",
      offsetMs: 0,
      activeSource: "external",
      visible: true,
      cues: [
        { id: "cue-000001", startMs: 0, endMs: 2000, durationMs: 2000, text: "Visual cue", sourceIndex: 0 }
      ]
    });
    syncBtn();
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(pathEl.getAttribute("d"), ON_D);
    const afterOpenWrites = dWriteCount;
    // 扩展自身写入触发的 MutationObserver 不引起循环或额外写入
    playerObs.callback([
      { type: "attributes", target: nativeBtn, attributeName: "aria-pressed" },
      { type: "attributes", target: pathEl, attributeName: "d" }
    ]);
    await env.advance(100);
    assert.equal(dWriteCount, afterOpenWrites);

    // 点击按钮关闭后同步切回空心 OFF 图标
    nativeBtn.emit("click", { target: nativeBtn });
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pathEl.getAttribute("d"), OFF_D);

    // KeyC 再次开启后同步切回实心 ON 图标，再点击关闭
    env.window.emit("keydown", { code: "KeyC", target: env.document.body });
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(pathEl.getAttribute("d"), ON_D);
    nativeBtn.emit("click", { target: nativeBtn });
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pathEl.getAttribute("d"), OFF_D);

    // 模拟 YouTube 外部将原生按钮改写为 ON：记录最新原生状态并重应用外部 OFF 样式
    nativeBtn.setAttribute("aria-pressed", "true");
    origSetAttr("d", ON_D);
    playerObs.callback([
      { type: "attributes", target: nativeBtn, attributeName: "aria-pressed" },
      { type: "attributes", target: pathEl, attributeName: "d" }
    ]);
    await env.advance(100);
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pathEl.getAttribute("d"), OFF_D);

    // 切回 YouTube 字幕时恢复真实原生状态与图标路径（"true" / ON_D）
    assert.equal(env.session.switchSource("youtube"), true);
    syncBtn();
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(pathEl.getAttribute("d"), ON_D);

    // 再次进入外部字幕并验证移除外部字幕同样完整恢复原生图标与状态
    assert.equal(env.session.switchSource("external"), true);
    syncBtn();
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pathEl.getAttribute("d"), OFF_D);
    assert.equal(env.session.clearExternalSubtitle(), true);
    syncBtn();
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(pathEl.getAttribute("d"), ON_D);

    // 离开当前视频前，即使处于外部关闭态，也必须在 player change 时恢复原按钮属性
    assert.equal(
      env.session.setExternalSubtitle({
        videoId: "video01",
        fileHash: "sha256-icon-2",
        fileName: "icon2.srt",
        format: "srt",
        sourceLanguage: "und",
        offsetMs: 0,
        activeSource: "external",
        visible: false,
        cues: [{ id: "cue-000001", startMs: 0, endMs: 1000, durationMs: 1000, text: "Hi", sourceIndex: 0 }]
      }),
      true
    );
    syncBtn();
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pathEl.getAttribute("d"), OFF_D);
    await env.navigate("video02");
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(pathEl.getAttribute("d"), ON_D);
    await leave(env);
  });
  await test("unknown caption icon variants are not overwritten when native path does not match modern icon", async () => {
    const env = await setup({ cc: false, enabled: false });
    const nativeBtn = env.current.button;
    const iconWrap = env.document.createElement("div");
    iconWrap.className = "ytp-subtitles-button-icon";
    const svg = env.document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const pathEl = env.document.createElementNS("http://www.w3.org/2000/svg", "path");
    const customPath = "M2 2 H22 V22 H2 Z";
    pathEl.setAttribute("d", customPath);
    svg.appendChild(pathEl);
    iconWrap.appendChild(svg);
    nativeBtn.appendChild(iconWrap);

    env.YTT.YouTubePlayerControls.setExternalCaptionsMode({
      active: true,
      visible: true,
      onToggle: () => {}
    });
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(pathEl.getAttribute("d"), customPath);
    env.YTT.YouTubePlayerControls.setExternalCaptionsMode({
      active: true,
      visible: false,
      onToggle: () => {}
    });
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pathEl.getAttribute("d"), customPath);
    env.YTT.YouTubePlayerControls.setExternalCaptionsMode({ active: false });
    assert.equal(nativeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pathEl.getAttribute("d"), customPath);
    await leave(env);
  });
  await test("historical manual sourceLanguage is ignored on restore and Cloud translates with und", async () => {
    const env = await setup({ enabled: true, modelId: "deepseek-flash" });
    env.YTT.ExternalSubtitleParser = {
      parseStoredText: (_raw, _name, format) => ({
        format: format || "srt",
        cues: [
          {
            id: "cue-000001",
            startMs: 0,
            endMs: 4000,
            durationMs: 4000,
            text: "Bonjour tout le monde",
            sourceIndex: 0
          }
        ]
      })
    };
    const origRespond = env.respond;
    env.respond = (message) => {
      if (message.type === env.YTT.Messages.EXTERNAL_SUBTITLE_GET && message.videoId === "video02") {
        return {
          ok: true,
          binding: {
            videoId: "video02",
            fileHash: "sha256-legacy-manual",
            fileName: "fr.srt",
            format: "srt",
            rawText: "dummy",
            sourceLanguage: "zh-CN",
            offsetMs: 0,
            activeSource: "external",
            visible: true
          }
        };
      }
      return origRespond(message);
    };
    await env.reply(env.requests.shift(), "初始");
    await env.navigate("video02");
    await env.advance(250);
    await env.flush();

    assert.equal(env.session.snapshot().sourceType, "external");
    assert.equal(env.session.snapshot().translationMode, env.YTT.Constants.TRANSLATION_MODES.TRANSLATE);
    assert.equal(env.requests.length, 1);
    assert.equal(env.requests[0].message.sourceLanguage, "und");
    assert.equal(env.requests[0].message.descriptor.sourceLanguage, "und");
    await env.reply(env.requests.shift(), "大家好");
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "大家好");
    await leave(env);
  });
  await test("chrome local external subtitle detects lazily, reuses result, handles failures safely, and drops stale detections", async () => {
    const env = await setup({ cc: true, enabled: false });
    env.settings = {
      enabled: false,
      modelId: env.YTT.Constants.CHROME_LOCAL_MODEL_ID,
      targetLanguage: "zh-CN"
    };
    let detectCalls = [];
    let detectHandler = async (cues) => {
      detectCalls.push(cues.map((c) => c.text));
      return { ok: true, sourceLanguage: "ja", confidence: 0.96 };
    };
    env.YTT.LocalTranslator = {
      detectRepresentativeLanguage: (cues, opts) => detectHandler(cues, opts)
    };
    await env.message(env.YTT.Messages.SETTINGS_UPDATED);

    const extCues = [
      { id: "cue-000001", startMs: 0, endMs: 3000, durationMs: 3000, text: "こんにちは世界", sourceIndex: 0 },
      { id: "cue-000002", startMs: 10000, endMs: 13000, durationMs: 3000, text: "テスト字幕", sourceIndex: 1 }
    ];
    env.session.setExternalSubtitle({
      videoId: "video01",
      fileHash: "sha256-local-ja",
      fileName: "ja.srt",
      format: "srt",
      sourceLanguage: "zh-CN",
      offsetMs: 0,
      activeSource: "external",
      visible: true,
      cues: extCues
    });
    await env.advance(200);
    await env.flush();

    // 关闭翻译时显示原文、切换显隐、偏移校准和导出原文均不触发语言检测
    assert.equal(detectCalls.length, 0);
    assert.equal(env.requests.length, 0);
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "こんにちは世界");
    env.session.setExternalVisible(false);
    env.session.setExternalVisible(true);
    env.session.setExternalOffset(500);
    assert.equal(env.session.exportOriginal().ok, true);
    await env.advance(100);
    assert.equal(detectCalls.length, 0);

    // 首次开启翻译时仅执行一次代表性检测，并复用结果隔离缓存和批次翻译
    env.settings = { ...env.settings, enabled: true };
    await env.message(env.YTT.Messages.SETTINGS_UPDATED);
    await env.advance(120);
    await env.flush();
    assert.equal(detectCalls.length, 1);
    assert.equal(env.requests.length, 1);
    assert.equal(env.requests[0].message.sourceLanguage, "ja");
    assert.equal(env.requests[0].message.descriptor.sourceLanguage, "ja");
    await env.reply(env.requests.shift(), "你好世界");

    // 同一会话内再次关闭并重开翻译、调偏移及 Seek，均复用已检测源语言，不再重复检测
    env.settings = { ...env.settings, enabled: false };
    await env.message(env.YTT.Messages.SETTINGS_UPDATED);
    env.session.setExternalOffset(0);
    env.settings = { ...env.settings, enabled: true };
    await env.message(env.YTT.Messages.SETTINGS_UPDATED);
    env.current.video.currentTime = 11;
    env.current.video.emit("seeked");
    await env.advance(120);
    assert.equal(detectCalls.length, 1);
    if (env.requests.length) {
      assert.equal(env.requests[0].message.sourceLanguage, "ja");
      await env.reply(env.requests.shift(), "测试字幕");
    }

    // 检测到与目标语言一致（zh-CN）时直接以原文完成态直通，不发翻译批次
    detectHandler = async (cues) => {
      detectCalls.push(cues.map((c) => c.text));
      return { ok: true, sourceLanguage: "zh-CN", confidence: 0.99 };
    };
    env.current.video.currentTime = 0;
    env.session.setExternalSubtitle({
      videoId: "video01",
      fileHash: "sha256-local-zh",
      fileName: "zh.srt",
      format: "srt",
      offsetMs: 0,
      activeSource: "external",
      visible: true,
      cues: [{ id: "cue-000001", startMs: 0, endMs: 3000, durationMs: 3000, text: "中文原文测试", sourceIndex: 0 }]
    });
    await env.advance(200);
    await env.flush();
    assert.equal(detectCalls.length, 2);
    assert.equal(env.requests.length, 0);
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "中文原文测试");

    // 检测进行中切换来源：旧检测结果迟到返回必须丢弃
    let resolveStale;
    let staleAborted = false;
    detectHandler = (_cues, opts) =>
      new Promise((resolve) => {
        opts?.signal?.addEventListener("abort", () => {
          staleAborted = true;
        });
        resolveStale = resolve;
      });
    env.session.setExternalSubtitle({
      videoId: "video01",
      fileHash: "sha256-local-stale",
      fileName: "stale.srt",
      format: "srt",
      offsetMs: 0,
      activeSource: "external",
      visible: true,
      cues: [{ id: "cue-000001", startMs: 0, endMs: 3000, durationMs: 3000, text: "Wait for it", sourceIndex: 0 }]
    });
    await env.advance(200);
    assert.equal(typeof resolveStale, "function");
    assert.equal(env.session.switchSource("youtube"), true);
    assert.equal(staleAborted, true);
    resolveStale({ ok: true, sourceLanguage: "en", confidence: 0.95 });
    await env.flush();
    assert.equal(env.session.snapshot().sourceType, "youtube");
    assert.equal(env.requests.length, 0);

    // 检测不可靠时标记错误状态，不回退云端模型，且不影响原文显示、开关、偏移及导出原文
    detectHandler = async () => ({ ok: false, code: "SOURCE_UNDETERMINED" });
    env.session.setExternalSubtitle({
      videoId: "video01",
      fileHash: "sha256-local-fail",
      fileName: "fail.srt",
      format: "srt",
      offsetMs: 0,
      activeSource: "external",
      visible: true,
      cues: [{ id: "cue-000001", startMs: 0, endMs: 3000, durationMs: 3000, text: "Original still visible", sourceIndex: 0 }]
    });
    await env.advance(200);
    await env.flush();
    assert.equal(env.session.snapshot().state, env.YTT.Constants.SESSION_STATES.ERROR);
    assert.equal(env.session.snapshot().code, env.YTT.Messages.LOCAL_LANGUAGE_UNDETERMINED);
    assert.equal(env.requests.length, 0);
    env.paint();
    assert.equal(env.overlays.at(-1).translationElement.textContent, "Original still visible");
    assert.equal(env.session.exportOriginal().ok, true);
    assert.equal(env.session.setExternalVisible(false), true);
    assert.equal(env.session.setExternalVisible(true), true);
    assert.equal(env.session.setExternalOffset(200), true);

    await leave(env);
  });
  clearTimeout(watchdog);
  console.log("subtitle session lifecycle tests passed (35 scenarios)");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
