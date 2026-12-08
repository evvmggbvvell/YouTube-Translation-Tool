"use strict";

const assert = require("node:assert/strict");
require("../src/shared/subtitle-appearance.js");
require("../src/shared/constants.js");
require("../src/background/settings.js");

const { normalizeSettings, getSettings } = YTT.BackgroundSettings;
const { normalizeCoreSubtitleSettings } = YTT.Constants;
const defaults = {
  enabled: true,
  tokenSaving: true,
  bilingual: false,
  modelId: "chrome-local-translator",
  targetLanguage: "zh-CN"
};

assert.deepEqual(normalizeCoreSubtitleSettings({}), {
  enabled: true,
  tokenSaving: true,
  bilingual: false
});
assert.deepEqual(
  normalizeCoreSubtitleSettings({ enabled: "true", tokenSaving: "no", bilingual: 1 }),
  { enabled: true, tokenSaving: true, bilingual: false }
);
assert.deepEqual(normalizeCoreSubtitleSettings({ enabled: false, tokenSaving: false, bilingual: true }), {
  enabled: false,
  tokenSaving: false,
  bilingual: true
});
assert.deepEqual(normalizeCoreSubtitleSettings({ enabled: true, tokenSaving: false, bilingual: true }), {
  enabled: true,
  tokenSaving: false,
  bilingual: true
});

assert.deepEqual(normalizeSettings({}), defaults);
assert.deepEqual(normalizeSettings({ enabled: false }), { ...defaults, enabled: false });
assert.deepEqual(normalizeSettings({ enabled: true }), defaults);
assert.deepEqual(
  normalizeSettings({
    enabled: "true",
    tokenSaving: 0,
    bilingual: 1,
    modelId: "constructor",
    targetLanguage: "unknown"
  }),
  defaults
);
const selected = {
  enabled: true,
  tokenSaving: false,
  bilingual: true,
  modelId: "gemini",
  targetLanguage: "ja"
};
assert.deepEqual(
  normalizeSettings(Object.freeze({ ...selected, model: "openai", commentBatchSize: 10 })),
  selected
);

const {
  CHROME_LOCAL_MODEL_ID,
  FOLLOW_GLOBAL_MODEL_ID,
  LEGACY_RESERVED_MODEL_IDS,
  MODEL_REGISTRY,
  DEFAULT_UI_THEME,
  UI_THEMES,
  DEFAULT_SETTINGS_UI_PREFERENCES,
  uiTheme,
  composerModelSelection,
  liveChatEffectiveModel,
  resolveComposerEngine
} = YTT.Constants;

for (const id of Object.keys(MODEL_REGISTRY)) {
  assert.equal(normalizeSettings({ modelId: id }).modelId, id);
  assert.equal(resolveComposerEngine(id, CHROME_LOCAL_MODEL_ID), id);
  assert.equal(liveChatEffectiveModel(id, CHROME_LOCAL_MODEL_ID), id);
}
for (const id of LEGACY_RESERVED_MODEL_IDS) {
  assert.equal(normalizeSettings({ modelId: id }).modelId, id);
  assert.equal(resolveComposerEngine(FOLLOW_GLOBAL_MODEL_ID, id), id);
  assert.equal(liveChatEffectiveModel(FOLLOW_GLOBAL_MODEL_ID, id), id);
  assert.equal(resolveComposerEngine(id, "deepseek-flash"), CHROME_LOCAL_MODEL_ID);
  assert.equal(liveChatEffectiveModel(id, "deepseek-flash"), CHROME_LOCAL_MODEL_ID);
}
assert.equal(DEFAULT_UI_THEME, "system");
assert.equal(DEFAULT_SETTINGS_UI_PREFERENCES.uiTheme, "system");
assert.deepEqual(UI_THEMES, ["system", "light", "dark"]);
assert.equal(uiTheme("light"), "light");
assert.equal(uiTheme("dark"), "dark");
assert.equal(uiTheme("system"), "system");
assert.equal(uiTheme(undefined), "system");
assert.equal(uiTheme("invalid"), "system");
for (const id of [null, undefined, "", "unknown", "constructor", ["gemini"], {}, 3]) {
  assert.equal(normalizeSettings({ modelId: id }).modelId, CHROME_LOCAL_MODEL_ID);
  assert.equal(resolveComposerEngine(FOLLOW_GLOBAL_MODEL_ID, id), CHROME_LOCAL_MODEL_ID);
  assert.equal(liveChatEffectiveModel(FOLLOW_GLOBAL_MODEL_ID, id), CHROME_LOCAL_MODEL_ID);
}
assert.equal(composerModelSelection(FOLLOW_GLOBAL_MODEL_ID), FOLLOW_GLOBAL_MODEL_ID);

const values = { ...selected, model: false, commentBatchSize: 10 };
const removedKeys = [];
globalThis.chrome = {
  storage: {
    local: {
      async get(keys) {
        assert.deepEqual(keys, [
          "enabled",
          "tokenSaving",
          "bilingual",
          "modelId",
          "targetLanguage",
          "model"
        ]);
        return Object.fromEntries(
          keys.filter((key) => Object.hasOwn(values, key)).map((key) => [key, values[key]])
        );
      },
      async remove(key) {
        removedKeys.push(key);
        await new Promise(setImmediate);
        // 模拟清理期间发生的设置更新。当前读取应继续使用已经取得的快照。
        values.targetLanguage = "ko";
        delete values[key];
      }
    }
  }
};

assert.equal(Object.hasOwn(YTT.Constants.DEFAULT_TITLE_SETTINGS, "titleReplaceOriginal"), false);
assert.equal(Object.hasOwn(YTT.Constants.DEFAULT_TITLE_SETTINGS, "titleReplaceSidebar"), false);
assert.deepEqual(YTT.Constants.DEFAULT_TITLE_SETTINGS, {
  titleTranslateEnabled: true,
  titleTranslateMain: true,
  titleTranslateSidebar: true,
  titleBatchSize: 30
});
assert.equal(YTT.Constants.DEFAULT_COMMENT_SETTINGS.commentDisplayMode, "replace");
assert.equal(YTT.Constants.DEFAULT_COMMENT_SETTINGS.hideNativeCommentTranslation, true);
assert.equal(YTT.Constants.DEFAULT_POST_SETTINGS.postDisplayMode, "replace");
assert.equal(YTT.Constants.DEFAULT_SETTINGS.enabled, true);
assert.equal(YTT.Constants.DEFAULT_SETTINGS.bilingual, false);
assert.equal(YTT.Constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID, "chrome-local-translator");
assert.equal(
  YTT.Constants.DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS.liveChatReceiveModelId,
  "chrome-local-translator"
);
assert.equal(
  YTT.Constants.liveChatEffectiveModel("follow-global", undefined),
  "chrome-local-translator"
);
assert.equal(
  YTT.Constants.liveChatEffectiveModel("follow-global", "deepseek-flash"),
  "deepseek-flash"
);

(async () => {
  assert.deepEqual(await getSettings(), selected);
  const updated = { ...selected, targetLanguage: "ko" };
  assert.deepEqual(values, { ...updated, commentBatchSize: 10 });
  assert.deepEqual(await getSettings(), updated);
  assert.deepEqual(removedKeys, ["model"]);
  console.log(
    "Background settings defaults, validation, legacy cleanup and fresh snapshots passed"
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
