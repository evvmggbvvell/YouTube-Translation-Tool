"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
globalThis.YTT = {};
for (const file of [
  "src/shared/messages.js",
  "src/shared/constants.js",
  "src/content/native-panel-translation.js"
]) {
  vm.runInThisContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), { filename: file });
}

const { matchNativePanelCues: match, NativePanelTranslation } = YTT;
const cues = [
  { id: "previous", startMs: 1100, endMs: 1900, text: "Similar line" },
  { id: "first", startMs: 2000, endMs: 2400, text: "Hello," },
  { id: "second", startMs: 2400, endMs: 2800, text: "there!" },
  { id: "third", startMs: 2800, endMs: 3300, text: "Friend." },
  { id: "next", startMs: 4100, endMs: 4400, text: "A new line" },
  { id: "repeat", startMs: 5100, endMs: 5400, text: "A new line" }
];
assert.deepEqual(match(cues, 2000, 4000, "Ｈｅｌｌｏ there, Friend."), cues.slice(1, 4));
assert.equal(match(cues, 2000, 4000, "你好"), null);
assert.equal(match(cues, 2000, 3000, "Hello there Friend A new line"), null);
assert.deepEqual(match(cues, 4000, 5200, "A new line"), cues.slice(4, 5));
assert.equal(match(cues, 5000, null, "A new line"), null);
assert.equal(match(cues, 16000, null, "Hello"), null);

async function run() {
  const source = "Title";
  const view = { attempted: new Set() };
  const writes = [];
  const demands = [];
  const panel = new NativePanelTranslation({ onSubtitleDemand: (active) => demands.push(active) });
  let selected = 0;
  panel.activeRoot = () => true;
  panel.bar = {
    querySelectorAll: () =>
      [0, 1, 2].map((index) => ({ getAttribute: () => String(index === selected) }))
  };
  const chapterScroll = {};
  const transcriptScroll = {};
  const timeline = {};
  panel.root = {
    querySelector(selector) {
      if (selector.includes("PAtimeline_view")) {
        return timeline;
      }
      if (selector.includes("macro-markers")) {
        return { querySelector: () => chapterScroll };
      }
      return { querySelector: () => transcriptScroll };
    }
  };
  assert.equal(panel.activeView(), null);
  panel.enabled = true;
  assert.equal(panel.activeView().kind, "timeline");
  assert.equal(panel.activeView().scrollRoot, timeline);
  selected = 1;
  assert.equal(panel.activeView().kind, "chapters");
  assert.equal(panel.activeView().scrollRoot, chapterScroll);
  selected = 2;
  assert.equal(panel.activeView().kind, "transcript");
  assert.equal(panel.activeView().scrollRoot, transcriptScroll);

  panel.context = {
    videoId: "fixture0001",
    modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
    targetLanguage: "zh-CN"
  };
  panel.readRow = () => ({ original: source });
  panel.write = (_item, translated) => writes.push(translated);
  const jobs = [];
  globalThis.chrome = {
    runtime: {
      sendMessage: (message) =>
        new Promise((resolve) => {
          jobs.push({ message, resolve });
        })
    }
  };
  const response = {
    ok: true,
    data: { translations: [{ id: "chapter-0", translatedText: "标题" }] }
  };
  const first = panel.translateChapters(view, [{}, {}]);
  const attributes = new Map();
  panel.button = {
    getAttribute: (key) => attributes.get(key),
    setAttribute: (key, value) => attributes.set(key, value)
  };
  const button = panel.button;
  for (const locale of ["zh-CN", "en", "ja", "ko"]) {
    const bundle = require(`../src/locales/${locale}.json`);
    YTT.UILanguage = { text: (key) => bundle[key] };
    panel.refreshUILanguage();
    assert.equal(button.textContent, bundle["common.action.translate"]);
    assert.equal(attributes.get("aria-label"), bundle["nativePanel.action.translateVideoContents"]);
    assert.equal(panel.button, button);
    assert.equal(panel.enabled, true);
    assert.deepEqual(writes, []);
  }
  await panel.translateChapters(view, [{}]);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].message.itemsToTranslate, [{ id: "chapter-0", text: source }]);
  panel.context = { ...panel.context, videoId: "fixture0002" };
  panel.chapterRequests.clear();
  jobs[0].resolve(response);
  await first;
  assert.equal(panel.chapterTranslations.size, 0);
  assert.deepEqual(writes, []);

  const otherView = { attempted: new Set() };
  const second = panel.translateChapters(otherView, [{}]);
  jobs[1].resolve(response);
  await second;
  await panel.translateChapters(otherView, [{}]);
  assert.deepEqual(writes, ["标题"]);
  assert.equal(jobs.length, 2);

  panel.view = { kind: "timeline", container: { querySelector: () => null } };
  panel.syncDemand();
  panel.view.kind = "chapters";
  panel.syncDemand();
  assert.deepEqual(demands, [true, false]);

  const node = { data: "译文" };
  const row = { contains: (other) => other === node };
  panel.edits.set(node, {
    row,
    key: () => "0:01",
    currentKey: "0:01",
    translated: "译文",
    original: "Original"
  });
  panel.restore();
  assert.equal(node.data, "Original");
  node.data = "YouTube update";
  panel.edits.set(node, {
    row,
    key: () => "0:02",
    currentKey: "0:01",
    translated: "译文",
    original: "Original"
  });
  panel.restore();
  assert.equal(node.data, "YouTube update");
  console.log(
    "Native panel cue matching, chapter lifecycle, and conditional restoration tests passed"
  );
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
