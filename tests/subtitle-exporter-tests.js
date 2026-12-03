"use strict";
var assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  root = __dirname + "/../";
globalThis.YTT = {};
["src/shared/constants.js", "src/shared/utils.js", "src/content/subtitle-exporter.js"].forEach(
  function (file) {
    vm.runInThisContext(fs.readFileSync(root + file, "utf8"), { filename: file });
  }
);
var cues = [
  {
    id: "cue-000001",
    startMs: 3200,
    endMs: 5700,
    text: "Original subtitle"
  },
  {
    id: "cue-000002",
    startMs: 6100,
    endMs: 8900,
    text: "Next subtitle"
  }
];
var original = YTT.SubtitleExporter.buildSrt(cues, function (cue) {
  return cue.text;
});
assert(original.indexOf("1\n00:00:03,200 --> 00:00:05,700\nOriginal subtitle") === 0);
var partial = YTT.SubtitleExporter.buildSrt(cues, function (cue) {
  return cue.id === "cue-000002" ? "下一句" : "";
});
assert.strictEqual(partial, "1\n00:00:06,100 --> 00:00:08,900\n下一句\n");
var shiftedPlus = YTT.SubtitleExporter.buildSrt(
  cues,
  function (cue) {
    return cue.text;
  },
  500
);
assert(shiftedPlus.indexOf("1\n00:00:03,700 --> 00:00:06,200\nOriginal subtitle") === 0);
var shiftedMinus = YTT.SubtitleExporter.buildSrt(
  cues,
  function (cue) {
    return cue.text;
  },
  -6000
);
assert.strictEqual(shiftedMinus, "1\n00:00:00,100 --> 00:00:02,900\nNext subtitle\n");
console.log("subtitle exporter tests passed");
