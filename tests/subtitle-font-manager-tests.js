"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { environment, flush } = require("./helpers/subtitle-lifecycle-harness");

test("inline manager defers deletion to confirmation and reconciles the preview font preference", async () => {
  const env = environment();
  const { context, document, YTT } = env;
  const create = document.createElement;
  document.createElement = (tag) => {
    const node = create(tag);
    node.append = (...children) => children.forEach((child) => node.appendChild(child));
    node.click = () => node.emit("click", { currentTarget: node });
    return node;
  };
  const picked = "custom-" + "a".repeat(64);
  const other = "custom-" + "b".repeat(64);
  const data = {
    subtitleAppearance: { enabled: true, font: picked, size: 34 }
  };
  const entries = [
    { id: picked, name: "<em>Fixture font</em>", filename: "test.ttf", size: 10 },
    { id: other, name: "Other fixture", filename: "other.ttf", size: 20 }
  ];
  const failures = new Set([picked]);
  context.navigator.locks = { request: (_name, operation) => operation() };
  context.chrome.storage = {
    local: {
      async get(key) {
        return { [key]: data[key] };
      },
      async set(values) {
        Object.assign(data, values);
      },
      async remove(key) {
        delete data[key];
      }
    }
  };
  YTT.SubtitleFontStore = {
    async remove(id) {
      if (failures.has(id)) {
        throw new Error("Fixture deletion failure");
      }
      entries.splice(
        entries.findIndex((entry) => entry.id === id),
        1
      );
    }
  };
  for (const file of [
    "src/shared/settings-writes.js",
    "src/shared/subtitle-fonts.js",
    "src/shared/ui-language.js",
    "src/background/settings.js",
    "src/background/subtitle-fonts-handler.js",
    "src/settings/subtitle-font-manager.js"
  ]) {
    env.load(file);
  }
  const fs = require("node:fs");
  const path = require("node:path");
  context.fetch = async (url) => {
    const match = String(url).match(/src\/locales\/([^/]+)\.json$/);
    const data = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "src/locales", match[1] + ".json"), "utf8")
    );
    return { ok: true, status: 200, json: async () => data };
  };
  context.chrome.runtime.getURL = (rel) => "chrome-extension://ytt-test/" + rel;
  await YTT.UILanguage.load("zh-CN");
  env.respond = async (message) => {
    assert.equal(message.type, YTT.Messages.DELETE_SUBTITLE_FONT);
    try {
      return await YTT.SubtitleFontsHandler.remove(message.id);
    } catch {
      return { ok: false };
    }
  };

  const toggle = document.createElement("button");
  const region = document.createElement("div");
  region.id = "ytt-font-manager";
  let pending;
  const manager = YTT.SubtitleFontManager.mount(
    null,
    null,
    () => manager.update(entries),
    (action) => {
      pending = action;
    },
    { toggle, region }
  );
  assert.equal(region.hidden, true);
  toggle.click();
  await flush();
  assert.equal(region.hidden, false);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.equal(env.sent.length, 0);
  const openDelete = () => {
    const deleteButton = region
      .querySelectorAll("button")
      .find((button) => button.getAttribute("aria-label") === "删除");
    deleteButton.click();
    assert.equal(pending.name, "<em>Fixture font</em>");
    assert.equal(pending.focusFallback, toggle);
  };
  openDelete();
  assert.equal(env.sent.length, 0);
  assert.equal(entries.length, 2);
  openDelete();
  await pending.remove();
  assert.equal(
    region.querySelector(".ytt-font-manager-message").textContent,
    "字体操作失败，请重试"
  );
  assert.equal(data.subtitleAppearance.font, picked);
  assert.equal(entries.length, 2);
  failures.clear();
  openDelete();
  await pending.remove();
  assert.equal(data.subtitleAppearance.font, "noto");
  assert.equal(data.subtitleAppearance.size, 34);
  assert.deepEqual(
    entries.map(({ id }) => id),
    [other]
  );
  assert.deepEqual(
    env.sent.map(({ id }) => id),
    [picked, picked]
  );
  assert.equal((await YTT.BackgroundSettings.resetDefaults()).ok, true);
  assert.equal(data.subtitleAppearance.size, 26);
  assert.deepEqual(
    entries.map(({ id }) => id),
    [other]
  );
  manager.destroy();
  assert.equal(region.hidden, true);
  assert.equal(region.children.length, 0);
});
