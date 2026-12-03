"use strict";

var assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  root = __dirname + "/../";
globalThis.YTT = {};
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { onLine: false }
});
globalThis.location = {
  pathname: "/watch",
  href: "https://www.youtube.com/watch?v=video01",
  origin: "https://www.youtube.com"
};
var receive;
globalThis.window = {
  addEventListener: function (type, listener) {
    if (type === "message") {
      receive = listener;
    }
  },
  postMessage: function () {}
};
globalThis.chrome = {
  runtime: {
    sendMessage: async function (message) {
      if (message.type === "CACHE_GET_CAPTIONS") {
        return {
          ok: true,
          captionData: {
            videoId: "video01",
            sourceLanguage: "en",
            trackName: "English",
            trackFingerprint: "track",
            trackKey: "track",
            format: "json3",
            cues: [
              {
                id: "cue-000001",
                startMs: 0,
                durationMs: 1000,
                endMs: 1000,
                text: "cached source",
                sourceIndex: 0
              }
            ]
          }
        };
      }
      return { ok: true };
    }
  }
};
[
  "src/shared/constants.js",
  "src/shared/messages.js",
  "src/shared/utils.js",
  "src/shared/logger.js",
  "src/content/youtube-caption-reader.js"
].forEach(function (file) {
  vm.runInThisContext(fs.readFileSync(root + file, "utf8"), { filename: file });
});

YTT.YouTubeCaptionReader.load({
  videoId: "video01",
  sessionId: "session",
  generation: 1,
  context: {},
  isCurrent: function () {
    return true;
  },
  isCaptionsEnabled: function () {
    return true;
  }
})
  .then(async function (result) {
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.source, "offline-caption-cache");
    assert.strictEqual(result.captionData.cues[0].text, "cached source");
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true } });
    var requested = [];
    window.postMessage = function (data) {
      requested.push(data.type);
      queueMicrotask(function () {
        var tracks = data.type === YTT.Messages.GET_CAPTION_TRACKS;
        receive({
          source: window,
          origin: location.origin,
          data: {
            ...data,
            type: tracks
              ? YTT.Messages.CAPTION_TRACKS_RESULT
              : YTT.Messages.RESPONSE_CAPTURED_CAPTIONS,
            ok: true,
            payload: tracks
              ? {
                  tracks: [
                    {
                      baseUrl: "https://www.youtube.com/api/timedtext?v=video01&lang=en",
                      languageCode: "en",
                      trackKey: "track"
                    }
                  ]
                }
              : { captures: [] }
          }
        });
      });
    };
    var passive = await YTT.YouTubeCaptionReader.load({
      videoId: "video01",
      sessionId: "panel-only",
      generation: 2,
      context: { videoId: "video01" },
      isCurrent: () => true,
      isCaptionsEnabled: () => true,
      passive: true
    });
    assert.strictEqual(passive.captionData.cues[0].text, "cached source");
    assert.deepStrictEqual(requested, [
      YTT.Messages.GET_CAPTION_TRACKS,
      YTT.Messages.REQUEST_CAPTURED_CAPTIONS
    ]);
    console.log("offline caption cache tests passed");
  })
  .catch(function (error) {
    console.error(error);
    process.exitCode = 1;
  });
