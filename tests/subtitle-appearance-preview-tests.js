"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { createContext, runInContext } = require("node:vm");

function fixture() {
  const toggle = new EventTarget();
  const sample = { style: {} };
  const region = { hidden: true, querySelector: () => sample };
  const root = { querySelector: (selector) => (selector.endsWith("Toggle") ? toggle : region) };
  const faces = new Set();
  const document = {
    fonts: { add: (face) => faces.add(face), delete: (face) => faces.delete(face) },
    documentElement: { lang: "zh-CN" }
  };
  const subscriptions = new Set();
  const reads = [];
  const context = createContext({
    document,
    FontFace: class {
      constructor(family) {
        this.family = family;
      }
      async load() {
        return this;
      }
    },
    YTT: {
      UILanguage: {
        text: (source) =>
          document.documentElement.lang === "zh-CN" ? source : "Localized preview",
        onChange(listener) {
          subscriptions.add(listener);
          return () => subscriptions.delete(listener);
        }
      },
      SubtitleFontStore: {
        blob(id) {
          return new Promise((resolve) => reads.push({ id, resolve }));
        }
      }
    }
  });
  for (const file of [
    "shared/subtitle-fonts.js",
    "shared/subtitle-appearance.js",
    "settings/subtitle-appearance-preview.js"
  ]) {
    runInContext(readFileSync(join(__dirname, "../src", file), "utf8"), context);
  }
  const { SubtitleAppearance: prefs, SubtitleAppearancePreview } = context.YTT;
  const preview = SubtitleAppearancePreview.mount(root);

  return {
    preview,
    sample,
    region,
    faces,
    reads,
    subscriptions,
    toggle(checked) {
      toggle.checked = checked;
      toggle.dispatchEvent(new Event("change"));
    },
    update(value, font = value.font) {
      const appearance = prefs.normalize(value);
      preview.update(appearance, font ?? appearance.font);
      return appearance;
    },
    expectedStyle: prefs.style,
    language(lang) {
      document.documentElement.lang = lang;
      subscriptions.forEach((render) => render());
    }
  };
}

const flush = () => new Promise(setImmediate);

test("preview uses the shared style, refreshes immediately and remains read-only", () => {
  const f = fixture();
  assert.equal(f.region.hidden, true);
  const appearance = f.update({
    enabled: true,
    font: "serif",
    size: 38,
    weight: 700,
    outline: "thick",
    box: "dark",
    color: "yellow",
    shadow: false
  });
  assert.deepEqual(f.sample.style, {});
  f.toggle(true);
  assert.equal(f.region.hidden, false);
  assert.deepEqual(f.sample.style, { ...f.expectedStyle(appearance, "zh") });
  f.update({ ...appearance, size: 16, shadow: true });
  assert.equal(f.sample.style.fontSize, "16px");
  assert.match(f.sample.style.textShadow, /rgba/);
  f.language("ja");
  assert.equal(f.sample.lang, "ja");
  assert.equal(f.sample.textContent, "Localized preview");
  f.update({ ...appearance, enabled: false, size: 16 });
  assert.equal(f.sample.style.fontSize, "16px");
  f.toggle(false);
  f.update({ ...appearance, size: 20 });
  assert.equal(f.region.hidden, true);
  assert.equal(f.sample.style.fontSize, "16px");
  f.preview.destroy();
  assert.equal(f.subscriptions.size, 0);
});

test("preview isolates obsolete font loads and suppresses repeated failed reads", async () => {
  const f = fixture();
  const custom = "custom-" + "a".repeat(64);
  f.update({ enabled: true, font: "wenkai" });
  assert.equal(f.reads.length, 0);
  f.toggle(true);
  assert.doesNotMatch(f.sample.style.fontFamily, /ytt-subtitle-wenkai/);
  f.update({ enabled: true, font: custom });
  assert.deepEqual(
    f.reads.map(({ id }) => id),
    ["wenkai", custom]
  );
  const blob = { arrayBuffer: () => new ArrayBuffer(0) };
  f.reads[0].resolve(blob);
  await flush();
  assert.equal(f.faces.size, 0);
  f.reads[1].resolve(blob);
  await flush();
  assert.match(f.sample.style.fontFamily, new RegExp(custom));

  f.update({ enabled: true, font: custom }, "noto");
  assert.equal(f.faces.size, 0);
  assert.doesNotMatch(f.sample.style.fontFamily, /ytt-subtitle-custom/);
  f.update({ enabled: true, font: "wenkai" });
  f.reads[2].resolve(undefined);
  await flush();
  f.update({ enabled: true, font: "wenkai", size: 38 });
  assert.equal(f.reads.length, 3);
  f.toggle(false);
  f.toggle(true);
  f.preview.destroy();
  f.reads[3].resolve(blob);
  await flush();
  assert.equal(f.faces.size, 0);
});
