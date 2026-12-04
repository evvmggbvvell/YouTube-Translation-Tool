"use strict";
const assert = require("node:assert/strict");
const { environment, captionResult } = require("./helpers/subtitle-lifecycle-harness");

function setup(options = {}) {
  const env = environment();
  const { YTT, window, location } = env;
  const M = YTT.Messages;
  env.bridge = [];
  env.current = true;
  env.demand = true;
  env.track = captionResult().selectedTrack;
  const body = JSON.stringify({
    events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: "native source" }] }]
  });
  env.respond = (message) =>
    message.type === M.FETCH_YOUTUBE_CAPTIONS ? { ok: true, body } : { ok: true };
  env.send = (data) => window.emit("message", { source: window, origin: location.origin, data });
  window.postMessage = (data) => {
    env.bridge.push(data);
    if (
      options.holdTracks &&
      (data.type === M.GET_CAPTION_TRACKS || data.type === M.SET_CAPTION_TRACK)
    ) {
      return;
    }
    let type;
    let payload;
    switch (data.type) {
      case M.GET_CAPTION_TRACKS:
        type = M.CAPTION_TRACKS_RESULT;
        payload = { tracks: [env.track] };
        break;
      case M.REQUEST_CAPTURED_CAPTIONS:
        type = M.RESPONSE_CAPTURED_CAPTIONS;
        payload = { captures: [] };
        break;
      case M.REQUEST_TRANSCRIPT_PANEL:
        type = M.RESPONSE_TRANSCRIPT_PANEL;
        payload = { cues: options.transcript ? captionResult().captionData.cues : [] };
        break;
      default:
        throw new Error("unexpected bridge request: " + data.type);
    }
    queueMicrotask(() => env.send({ ...data, type, ok: true, payload }));
  };
  env.load("src/content/subtitle-parser.js");
  env.load("src/content/youtube-caption-reader.js");
  env.read = (extra = {}) =>
    YTT.YouTubeCaptionReader.load({
      videoId: "video01",
      sessionId: "session",
      generation: 1,
      context: { videoId: "video01" },
      isCurrent: () => env.current,
      isCaptionsEnabled: () => env.demand,
      ...extra
    });
  env.clean = () => {
    assert.equal(env.timers.size, 0, "bridge timeout and capture checker released");
    assert.equal(window.count("message"), 1, "only page-lifetime reader dispatcher remains");
  };
  return env;
}

async function testNativeCapture() {
  const env = environment();
  const { window, context } = env;
  const timedtext = env.location.origin + "/api/timedtext?v=video01&lang=en";
  const nativeFailure = new TypeError("native fetch failed");
  let result;
  window.fetch = () => result;
  window.postMessage = () => {};
  context.XMLHttpRequest = class extends window.constructor {
    open() {}
    send() {}
  };
  env.load("src/injected/page-bridge.js");
  const captureFetch = window.fetch;
  const captureSend = context.XMLHttpRequest.prototype.send;
  env.load("src/injected/page-bridge.js");
  assert.equal(window.fetch, captureFetch);
  assert.equal(context.XMLHttpRequest.prototype.send, captureSend);

  const response = new Response("native response", { status: 206 });
  response.clone = () => {
    throw new TypeError("capture unavailable");
  };
  result = Promise.resolve(response);
  const returned = window.fetch(timedtext);
  assert.equal(await returned, response, "clone failure cannot reject the native response");
  assert.equal(returned, result, "capture preserves the promise handed to YouTube");
  assert.equal(response.status, 206);
  assert.equal(await response.text(), "native response");

  result = Promise.reject(nativeFailure);
  await assert.rejects(window.fetch(timedtext), (error) => error === nativeFailure);

  let resolveOld;
  result = new Promise((resolve) => (resolveOld = resolve));
  const old = window.fetch(timedtext);
  env.navigate("video02");
  env.navigate("video01", "popstate");
  resolveOld(new Response("late response from the previous visit"));
  assert.equal(await (await old).text(), "late response from the previous visit");
  await env.flush();
  const captures = context.__ystCapturedCaptions;
  assert.equal(captures.has("video01"), false);

  result = Promise.resolve({
    status: 200,
    clone: () => ({ text: async () => "read-only capture" })
  });
  await window.fetch(timedtext);
  await env.flush();
  assert.equal(captures.get("video01")[0].response.body, "read-only capture");

  const xhr = new context.XMLHttpRequest();
  xhr.open("GET", timedtext);
  xhr.send();
  xhr.status = 202;
  xhr.responseText = "native xhr response";
  xhr.emit("loadend");
  xhr.status = 0;
  await env.flush();
  assert.equal(xhr.responseText, "native xhr response");
  const xhrCapture = captures.get("video01").find((value) => value.source === "xhr");
  assert.equal(xhrCapture.response.status, 202, "capture keeps the completed XHR status");
  assert.equal(xhrCapture.response.body, "native xhr response");
  const translatedFetch = window.fetch(timedtext + "&tlang=fr");
  await translatedFetch;
  await env.flush();
  assert.equal(
    captures.get("video01").length,
    2,
    "translated responses never enter bridge storage"
  );
}

async function testEffectivePlayerTrack() {
  const env = environment();
  const { window, context, document, YTT } = env;
  window.fetch = async (url) => ({
    status: 200,
    clone: () => ({
      text: async () =>
        JSON.stringify({
          events: [
            {
              tStartMs: 500,
              dDurationMs: 1000,
              segs: [{ utf8: url.includes("tlang=") ? "translated text" : "original English" }]
            }
          ]
        })
    })
  });
  window.postMessage = (data) =>
    queueMicrotask(() =>
      window.emit("message", { source: window, origin: env.location.origin, data })
    );
  context.XMLHttpRequest = class {
    open() {}
    send() {}
  };
  const player = document.createElement("div");
  player.id = "movie_player";
  document.body.appendChild(player);
  const manual = captionResult("manual").selectedTrack;
  const auto = { ...captionResult("auto").selectedTrack, baseUrl: manual.baseUrl + "&kind=asr" };
  const raw = [manual, auto];
  let selected,
    attempts = 0,
    sticky = false;
  player.getPlayerResponse = () => ({
    videoDetails: { videoId: "video01" },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: raw } }
  });
  player.getOption = () => selected;
  player.setOption = (module, name, option) => {
    assert.equal(module + "." + name, "captions.track");
    attempts++;
    if (!sticky) {
      selected = { ...option, vss_id: option.vssId };
    }
  };
  env.load("src/injected/page-bridge.js");
  env.load("src/content/subtitle-parser.js");
  env.load("src/content/youtube-caption-reader.js");
  const reader = YTT.YouTubeCaptionReader;
  for (const [index, original] of raw.entries()) {
    selected = {
      languageCode: original.languageCode,
      vss_id: original.vssId,
      kind: original.kind,
      translationLanguage: { languageCode: "fr" }
    };
    const state = await reader.getTracksState("video01");
    assert.equal(state.isAutoTranslated, true);
    assert.equal(state.selectedTrack, null, "base identity alone cannot mark an original selected");
    assert.equal(state.baseTrack.vssId, original.vssId);
    assert.equal(state.baseTrack.isAutoGenerated, original.isAutoGenerated);
    assert.equal(await reader.getSelectedTrack("video01"), null);
    const load = await reader.load({
      videoId: "video01",
      context: {},
      isCurrent: () => true
    });
    assert.equal(load.code, YTT.Messages.CAPTION_TRACK_UNAVAILABLE);
    assert.equal(
      env.sent.some((message) => message.type === YTT.Messages.FETCH_YOUTUBE_CAPTIONS),
      false
    );

    const picked = reader.selectTrack("video01", state.tracks[index], {
      restoreOriginal: index === 0
    });
    await env.advance(60);
    const result = await picked;
    assert.equal(result.ok, true);
    assert.equal(result.correctedAutoTranslation, true);
    assert.equal(result.selectedTrack.vssId, original.vssId);
    assert.equal(selected.translationLanguage, undefined);
    assert.equal((await reader.getTracksState("video01")).selectedTrack.vssId, original.vssId);
    await window.fetch(result.selectedTrack.baseUrl);
    await window.fetch(result.selectedTrack.baseUrl + "&tlang=fr");
    await env.flush();
    assert.equal(context.__ystCapturedCaptions.get("video01")?.length, index + 1);
    const captions = await reader.load({
      videoId: "video01",
      context: { videoId: "video01" },
      isCurrent: () => true
    });
    assert.equal(captions.source, "native-fetch");
    assert.equal(captions.captionData.sourceLanguage, "en");
    assert.equal(captions.captionData.isAutoGenerated, original.isAutoGenerated);
    assert.equal(captions.captionData.cues[0].text, "original English");
    assert.equal(captions.captionData.cues[0].startMs, 500);

    const before = attempts;
    assert.equal((await reader.selectTrack("video01", result.selectedTrack)).ok, true);
    assert.equal(attempts, before, "reselecting an effective original is a no-op");
  }
  selected = { ...selected, vss_id: "a.unknown", vssId: undefined, translationLanguage: {} };
  assert.equal((await reader.getTracksState("video01")).baseTrack, null);
  selected = { languageCode: "en", translationLanguage: { languageCode: "fr" } };
  assert.equal((await reader.getTracksState("video01")).baseTrack, null);

  selected = { ...selected, vss_id: auto.vssId, translationLanguage: { languageCode: "fr" } };
  sticky = true;
  const state = await reader.getTracksState("video01");
  const restore = reader.selectTrack("video01", state.baseTrack, { restoreOriginal: true });
  await env.advance(60);
  assert.equal(
    (await restore).ok,
    false,
    "same base with lingering translation is still a failure"
  );
  assert.equal((await reader.getTracksState("video01")).selectedTrack, null);
  assert.equal(env.timers.size, 0);
}

const watchdog = setTimeout(() => {
  throw new Error("caption lifecycle test did not settle");
}, 5000);
(async () => {
  for (const transcript of [true, false]) {
    const env = setup({ transcript });
    const result = env.read();
    await env.advance(10100);
    const value = await result;
    assert.equal(value.ok, true);
    assert.equal(value.source, transcript ? "transcript-panel" : "direct-timedtext");
    assert.equal(value.captionData.cues.length, transcript ? 2 : 1);
    assert.equal(
      env.sent.filter((m) => m.type === env.YTT.Messages.FETCH_YOUTUBE_CAPTIONS).length,
      transcript ? 0 : 1
    );
    env.clean();
  }
  for (const reason of ["cc-off", "navigation"]) {
    const env = setup();
    const pending = env.read();
    await env.flush();
    assert.equal(env.timers.size, 2, "capture wait timeout and liveness checker installed");
    if (reason === "cc-off") {
      env.demand = false;
    } else {
      env.current = false;
      env.navigate("video02");
    }
    await env.advance(250);
    assert.equal(
      (await pending).code,
      reason === "cc-off"
        ? env.YTT.Messages.YOUTUBE_CAPTIONS_DISABLED
        : env.YTT.Messages.STALE_SESSION
    );
    env.clean();
    const requests = env.bridge.length;
    env.send({
      namespace: env.YTT.Constants.PAGE_BRIDGE_NAMESPACE,
      type: env.YTT.Messages.YST_NATIVE_CAPTION_RESPONSE,
      captureId: "late",
      videoId: "video01",
      source: "fetch",
      request: { languageCode: "en" },
      response: { status: 200, body: "late caption" }
    });
    await env.advance(15000);
    assert.equal(env.bridge.length, requests, "late capture must not restart settled reader");
    env.clean();
  }
  const passive = setup();
  const value = await passive.read({ passive: true, allowTranscriptFallback: () => false });
  assert.equal(value.source, "direct-timedtext");
  assert.equal(
    passive.bridge.some((m) => m.type === passive.YTT.Messages.REQUEST_TRANSCRIPT_PANEL),
    false
  );
  passive.clean();

  const delayed = setup({ holdTracks: true });
  const pending = delayed.read();
  delayed.current = false;
  delayed.navigate("video02");
  delayed.send({
    ...delayed.bridge[0],
    type: delayed.YTT.Messages.CAPTION_TRACKS_RESULT,
    payload: { tracks: [delayed.track] },
    ok: true
  });
  assert.equal(delayed.timers.size, 1, "old-video bridge reply is rejected and bounded by timeout");
  await delayed.advance(10501);
  assert.equal((await pending).code, delayed.YTT.Messages.STALE_SESSION);
  assert.equal(delayed.bridge.length, 1);
  delayed.clean();
async function testTracksStateAndSelection() {
  const env = setup({ holdTracks: true });
  const M = env.YTT.Messages;
  const Reader = env.YTT.YouTubeCaptionReader;
  const manualEn = {
    id: ".en",
    vssId: ".en",
    languageCode: "en",
    name: "English",
    kind: "",
    baseUrl: "https://www.youtube.com/api/timedtext?v=video01&lang=en",
    trackKey: "key-en-manual",
    isSelected: true
  };
  const asrEn = {
    id: "a.en",
    vssId: "a.en",
    languageCode: "en",
    name: "English (auto-generated)",
    kind: "asr",
    baseUrl: "https://www.youtube.com/api/timedtext?v=video01&lang=en&kind=asr",
    trackKey: "key-en-asr",
    isAutoGenerated: true,
    isSelected: false
  };
  const translatedZh = {
    id: ".zh",
    vssId: ".zh",
    languageCode: "zh-Hans",
    name: "Chinese (auto-translated)",
    kind: "",
    baseUrl: "https://www.youtube.com/api/timedtext?v=video01&lang=en&tlang=zh-Hans",
    trackKey: "key-zh-tlang",
    isTranslatedTrack: true,
    isSelected: false
  };

  // 1) 过滤 tlang 自动翻译轨，保留同语言不同轨道
  const pReady = Reader.getTracksState("video01");
  const reqReady = env.bridge.pop();
  assert.equal(reqReady.quickNoTracks, true);
  env.send({
    ...reqReady,
    type: M.CAPTION_TRACKS_RESULT,
    ok: true,
    payload: { tracks: [manualEn, asrEn, translatedZh] }
  });
  const readyState = await pReady;
  assert.equal(readyState.status, "ready");
  assert.equal(readyState.tracks.length, 2);
  assert.equal(readyState.tracks[0].trackKey, "key-en-manual");
  assert.equal(readyState.tracks[1].trackKey, "key-en-asr");
  assert.equal(readyState.selectedTrack.trackKey, "key-en-manual");

  // 2) confirmedEmpty 返回 empty；PLAYER_NOT_READY 返回 error，不误判为无字幕
  const pEmpty = Reader.getTracksState("video01");
  env.send({
    ...env.bridge.pop(),
    type: M.CAPTION_TRACKS_RESULT,
    ok: true,
    payload: { tracks: [], code: M.NO_CAPTION_TRACKS, confirmedEmpty: true }
  });
  assert.equal((await pEmpty).status, "empty");

  const pErr = Reader.getTracksState("video01");
  env.send({
    ...env.bridge.pop(),
    type: M.CAPTION_TRACKS_RESULT,
    ok: true,
    payload: { tracks: [], code: M.PLAYER_NOT_READY, confirmedEmpty: false }
  });
  const errState = await pErr;
  assert.equal(errState.status, "error");
  assert.equal(errState.code, M.PLAYER_NOT_READY);

  // 3) 快速连续选轨竞态：只采纳最后一次有效用户操作，失败保留真实状态
  const pSelect1 = Reader.selectTrack("video01", asrEn);
  const reqSelect1 = env.bridge.pop();
  const pSelect2 = Reader.selectTrack("video01", manualEn);
  const reqSelect2 = env.bridge.pop();

  env.send({
    ...reqSelect1,
    type: M.CAPTION_TRACK_SET_RESULT,
    ok: true,
    payload: {
      tracks: [
        { ...manualEn, isSelected: false },
        { ...asrEn, isSelected: true }
      ],
      selectedTrack: { ...asrEn, isSelected: true }
    }
  });
  env.send({
    ...reqSelect2,
    type: M.CAPTION_TRACK_SET_RESULT,
    ok: false,
    code: M.TRACK_SWITCH_NOT_APPLIED,
    payload: {
      tracks: [
        { ...manualEn, isSelected: false },
        { ...asrEn, isSelected: true }
      ],
      selectedTrack: { ...asrEn, isSelected: true }
    }
  });
  const res1 = await pSelect1;
  const res2 = await pSelect2;
  assert.equal(res1.stale, true);
  assert.equal(res2.stale, false);
  assert.equal(res2.ok, false);
  assert.equal(res2.code, M.TRACK_SWITCH_NOT_APPLIED);
  assert.equal(res2.selectedTrack.trackKey, "key-en-asr");
  env.clean();
}

  await testNativeCapture();
  await testTracksStateAndSelection();
  await testEffectivePlayerTrack();
  clearTimeout(watchdog);
  console.log("caption reader and native bridge lifecycle tests passed");
})().catch((error) => {
  clearTimeout(watchdog);
  console.error(error);
  process.exitCode = 1;
});
