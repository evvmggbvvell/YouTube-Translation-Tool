(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  function srtTime(ms) {
    var value = Math.max(0, Math.round(Number(ms) || 0));
    var hours = Math.floor(value / 3600000);
    value -= hours * 3600000;
    var minutes = Math.floor(value / 60000);
    value -= minutes * 60000;
    var seconds = Math.floor(value / 1000),
      millis = value - seconds * 1000;
    return (
      String(hours).padStart(2, "0") +
      ":" +
      String(minutes).padStart(2, "0") +
      ":" +
      String(seconds).padStart(2, "0") +
      "," +
      String(millis).padStart(3, "0")
    );
  }

  function buildSrt(cues, textForCue, offsetMs) {
    var shift = Number.isInteger(offsetMs) ? offsetMs : 0,
      sequence = 0,
      blocks = [];
    (cues || []).forEach(function (cue) {
      var text = YTT.Utils.normalizeCaptionText(textForCue(cue));
      if (!text) {
        return;
      }
      var endMs = cue.endMs + shift;
      if (endMs <= 0) {
        return;
      }
      var startMs = Math.max(0, cue.startMs + shift);
      if (endMs <= startMs) {
        return;
      }
      sequence += 1;
      blocks.push(
        String(sequence) + "\n" + srtTime(startMs) + " --> " + srtTime(endMs) + "\n" + text
      );
    });
    return blocks.join("\n\n") + (blocks.length ? "\n" : "");
  }

  YTT.SubtitleExporter = Object.freeze({
    buildSrt: buildSrt,
    srtTime: srtTime
  });
})();
