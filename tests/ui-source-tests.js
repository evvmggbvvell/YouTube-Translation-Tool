"use strict";
var assert = require("assert"),
  fs = require("fs"),
  root = __dirname + "/../";
var settingsHtml = fs.readFileSync(root + "src/settings/settings.html", "utf8"),
  settings = fs.readFileSync(root + "src/settings/settings.js", "utf8"),
  settingsCss = fs.readFileSync(root + "src/settings/settings.css", "utf8");
var legacyHtml = fs.readFileSync(root + "src/settings/legacy-settings.html", "utf8"),
  legacyJs = fs.readFileSync(root + "src/settings/legacy-settings.js", "utf8"),
  legacyCss = fs.readFileSync(root + "src/settings/legacy-settings.css", "utf8");
var panelHtml = fs.readFileSync(root + "src/panel/panel.html", "utf8"),
  panel = fs.readFileSync(root + "src/panel/panel.js", "utf8"),
  panelCss = fs.readFileSync(root + "src/panel/panel.css", "utf8");
var content = fs.readFileSync(root + "src/content/player-panel-host.js", "utf8"),
  worker = fs.readFileSync(root + "src/background/service-worker.js", "utf8"),
  deepSeek = fs.readFileSync(root + "src/background/deepseek.js", "utf8"),
  manifest = fs.readFileSync(root + "manifest.json", "utf8");

// 新版设置页结构、9 项一级导航、安全与共存在校
assert(/id="apiKey"[^>]*type="password"/.test(settingsHtml));
assert(/id="geminiKeyInput"[^>]*type="password"/.test(settingsHtml));
const navOrder = [
  "general",
  "translation",
  "subtitles",
  "content",
  "data",
  "help",
  "about"
];
navOrder.forEach(function (navId, index) {
  const pos = settingsHtml.indexOf('data-nav="' + navId + '"');
  assert(pos >= 0, "missing nav: " + navId);
  if (index > 0) {
    assert(pos > settingsHtml.indexOf('data-nav="' + navOrder[index - 1] + '"'), navId);
  }
});
assert(
  settingsHtml.indexOf('data-nav="data"') < settingsHtml.indexOf('class="nav-divider"') &&
    settingsHtml.indexOf('class="nav-divider"') < settingsHtml.indexOf('data-nav="help"')
);
[
  "openDeveloperTools",
  "resetButtonPosition",
  "testDeepSeekConnection",
  "commentComposerEnabled",
  "chatComposerEnabled",
  "titleTranslateEnabled",
  "composerCustomPrompt",
  "commentComposerTargetLanguage",
  "chatComposerTargetLanguage",
  "diagnosticTabSelect",
  "aboutVersion"
].forEach(function (id) {
  assert(settingsHtml.includes('id="' + id + '"'), "missing new settings id: " + id);
});
assert(settingsHtml.includes('id="settingsWideLayout"'));
assert(!/settingsPageWidth|setting-static-value/.test(settingsHtml + settings + settingsCss));
assert(settingsCss.includes('mask: url("../../icons/player-translate.svg")'));
assert(!/section-providers|openProvidersSubpage|providerSummaryText/.test(settingsHtml + settings));
const translationSection = settingsHtml.split('id="section-translation"')[1].split("</section>")[0];
for (const id of [
  "localProvider",
  "deepSeekProvider",
  "geminiProvider",
  "openChromeLanguagePacks",
  "apiKey",
  "geminiKeyInput"
]) {
  assert.equal(translationSection.split('id="' + id + '"').length, 2);
}
assert(!settings.includes("window.confirm"));
assert(!legacyJs.includes("confirmCustomFontRemoval"));
assert(settings.includes("function openDangerousAction"));
assert(!/advancedMode|developerMode|scenario-map/.test(settingsHtml + settings + settingsCss));
const dataSection = settingsHtml.split('<section id="section-data"')[1].split("</section>")[0];
assert.equal((settingsHtml.match(/id="openResetSettings"/g) || []).length, 1);
assert(dataSection.includes('id="openResetSettings"'));
assert(dataSection.indexOf('id="openResetSettings"') > dataSection.indexOf('id="openDeveloperTools"'));
assert(dataSection.includes('id="openDeveloperTools"'));
assert(!settingsHtml.includes('data-nav="developer-tools"'));
[
  "titleDisplayMode",
  "titleDisplayModeStatus",
  "titleReplaceOriginal",
  "titleReplaceSidebar"
].forEach(function (id) {
  assert(!settingsHtml.includes('id="' + id + '"'), "retired title display id still in settings.html: " + id);
  assert(!legacyHtml.includes('id="' + id + '"'), "retired title display id still in legacy-settings.html: " + id);
});
["commentDisplayMode", "postDisplayMode", "translateVideoDescription"].forEach(function (id) {
  assert(settingsHtml.includes('id="' + id + '"'), "retained display/feature id missing in settings.html: " + id);
  assert(legacyHtml.includes('id="' + id + '"'), "retained display/feature id missing in legacy-settings.html: " + id);
});
assert(settingsHtml.includes('href="../panel/panel.css"'));
assert(settings.includes('fetch("../panel/panel.html")'));
for (const group of ["core", "position", "appearance"]) {
  assert(panelHtml.includes(`data-ytt-shared-group="${group}"`));
}
assert(settings.includes("data-ytt-shared-group"));
assert(!settings.includes("label:has(#tokenSaving)"));
assert(!settings.includes('querySelectorAll("[data-player-only]'));
assert(panel.includes("chrome.storage.onChanged.removeListener(storageChanged)"));

assert(
  settings.includes(
    "initializeSubtitlePanel({\n      root: subtitleMount,\n      settingsPage: true,\n      showSettingsError: showError,\n      confirmCustomFontRemoval,\n      appearancePreview,\n      fontManagerView\n    })"
  )
);
assert(settings.includes("YTT.Messages.SAVE_API_KEY"));
assert(settings.includes("YTT.Messages.DELETE_API_KEY"));
assert(settings.includes("YTT.Messages.TEST_API_CONNECTION"));
assert(settings.includes("YTT.Messages.RESET_PAGE_TRANSLATION_BUTTON_POSITION"));
assert(settings.includes("YTT.Messages.GET_DIAGNOSTIC_LOGS"));
assert(settings.includes("YTT.Messages.CLEAR_DIAGNOSTIC_LOGS"));
assert(settingsHtml.includes('<script src="about-updates.js"></script>'));
const aboutUpdates = fs.readFileSync(root + "src/settings/about-updates.js", "utf8");
assert(aboutUpdates.includes('byId("aboutVersion").textContent = chrome.runtime.getManifest().version'));
assert(!/apiKey\.type\s*=|toggleApiKey/.test(settings));
assert.deepStrictEqual(settings.match(/apiKey\.value\s*=.*;/g), ['apiKey.value = "";']);
assert(/prefers-color-scheme: dark/.test(settings));
assert(settingsCss.includes("--settings-nav-width") && settingsCss.includes("@media (max-width: 799px)"));
assert(
  settingsCss.includes("--settings-page-width: 800px") &&
    settingsCss.includes("--settings-bg: #f5f5f7") &&
    settingsCss.includes("--settings-bg: #171719") &&
    settingsCss.includes("--settings-card-bg: #353537") &&
    settingsCss.includes("--switch-on: #525255") &&
    settingsCss.includes("--switch-on: #d4d4d8") &&
    settingsCss.includes("--settings-swatch-border:") &&
    settingsCss.includes("box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06)") &&
    settingsCss.includes("--settings-font-sans:") &&
    settingsCss.includes("PingFang SC") &&
    settingsCss.includes("Hiragino Sans") &&
    settingsCss.includes("Apple SD Gothic Neo") &&
    !settingsCss.includes("#2458bc") &&
    !settingsCss.includes("#a5c6ff")
);
const manropeFace = settingsCss.match(/@font-face \{[^}]*font-family: "Manrope";[^}]*}/)?.[0];
const sidebarBrandStyle = settingsCss.match(/\.sidebar-brand \{[^}]+}/)?.[0];
assert(manropeFace?.includes("font-weight: 600;"));
assert(sidebarBrandStyle?.includes("font-weight: 600;"));
const otherSettingsStyles = settingsCss.replace(manropeFace, "").replace(sidebarBrandStyle, "");
assert(!/font-weight:\s*(?:450|550|600|650|700)/.test(otherSettingsStyles));
const groupHeadingIndex = (label) =>
  settingsHtml.search(new RegExp(`<h2 class="group-title"[^>]*>${label}</h2>`));
assert(
  groupHeadingIndex("标题与简介") >= 0 &&
    groupHeadingIndex("标题与简介") < groupHeadingIndex("评论翻译") &&
    groupHeadingIndex("评论翻译") < groupHeadingIndex("直播与回放") &&
    groupHeadingIndex("直播与回放") < groupHeadingIndex("社区帖子") &&
    groupHeadingIndex("社区帖子") < groupHeadingIndex("发送翻译")
);
const navigationMarkup = settingsHtml.match(/<nav\b[\s\S]*?<\/nav>/)?.[0];
assert.equal((navigationMarkup?.match(/class="nav-icon"/g) || []).length, 7);
assert(!settingsHtml.includes("is-reserved") && !settingsHtml.includes("reserved-badge"));
assert(!settingsHtml.includes("暂未开发"));
assert(/id="composerCustomPrompt"/.test(settingsHtml) && !/id="composerCustomPrompt"[^>]*readonly/.test(settingsHtml));
["标题与简介", "评论翻译", "社区帖子", "直播与回放", "发送翻译"].forEach(function (groupTitle) {
  assert(settingsHtml.includes(groupTitle), "missing content group: " + groupTitle);
});
["语言与外观", "YouTube 界面", "悬浮按钮"].forEach(function (groupTitle) {
  assert(settingsHtml.includes(groupTitle), "missing general group: " + groupTitle);
});
assert(!manifest.includes("src/settings/settings.html") || !JSON.parse(manifest).web_accessible_resources.some((entry) => entry.resources.some((r) => r.includes("settings.html"))));

// 旧版设置页保留完整布局、控件与返回新版入口
assert(/id="apiKey"[^>]*type="password"/.test(legacyHtml));
assert(legacyHtml.includes('id="switchToNewSettings"'));
const activeLegacyHtml = legacyHtml.replace(/<!--[\s\S]*?-->/g, "");
assert(activeLegacyHtml.includes('<meta http-equiv="refresh" content="0; url=settings.html" />'));
assert(!/<script\b|<link\b/.test(activeLegacyHtml));
assert(!activeLegacyHtml.replace(/<template>[\s\S]*<\/template>/, "").includes("<main"));
assert(!/switchToLegacySettings|legacy-settings\.html/.test(settingsHtml + settings));
assert(legacyHtml.includes('id="legacyTitleMasterNotice"'));
assert(legacyHtml.includes('id="legacyComposerDisabledNotice"'));
assert(legacyJs.includes('src/settings/settings.html'));
var topSettings = ["uiLanguage", "modelId", "apiKey", "targetLanguage"];
topSettings.forEach(function (id, index) {
  var position = legacyHtml.indexOf('id="' + id + '"');
  assert(position >= 0, id);
  if (index > 0) {
    assert(position > legacyHtml.indexOf('id="' + topSettings[index - 1] + '"'));
  }
});
assert(legacyHtml.includes('href="../panel/panel.css"'));
assert(legacyJs.includes('fetch("../panel/panel.html")'));
assert(
  legacyJs.includes("initializeSubtitlePanel") &&
    legacyJs.includes("settingsPage: true") &&
    legacyJs.includes("showSettingsError: showError")
);
assert(legacyJs.includes("YTT.Messages.SAVE_API_KEY"));
assert(legacyJs.includes("YTT.Messages.DELETE_API_KEY"));
assert(!/apiKey\.type\s*=|toggleApiKey/.test(legacyJs));
assert.deepStrictEqual(legacyJs.match(/apiKey\.value\s*=.*;/g), ['apiKey.value = "";']);
assert(/prefers-color-scheme: dark/.test(legacyJs));
assert(legacyCss.includes("width: min(100%, 1200px)"));
assert(legacyCss.includes("@media (max-width: 720px)"));
var [general, comments, subtitles] = ["generalHeading", "commentsHeading", "subtitlesHeading"].map(
  function (id) {
    return legacyHtml.indexOf('id="' + id + '"');
  }
);
assert(general >= 0 && general < comments && comments < subtitles);
[
  "commentReadingLanguageHint",
  "commentBatchSize",
  "commentDisplayMode",
  "hideNativeCommentTranslation"
].forEach(function (id) {
  var position = legacyHtml.indexOf('id="' + id + '"');
  assert(comments < position && position < subtitles, id);
});
assert(subtitles < legacyHtml.indexOf('id="targetLanguage"'));

assert(/src\/panel\/panel\.html/.test(content));
assert(!/src\/settings\/settings\.html\?embedded=1/.test(content));
assert(!/id="(?:apiKey|toggleApiKey|saveApiKey|toggleDebug)"|<img/.test(panelHtml));
[
  "enabled",
  "tokenSaving",
  "bilingual",
  "retrySession",
  "exportTranslated",
  "exportOriginal",
  "appearanceSettings"
].forEach(function (id) {
  assert(panelHtml.includes('id="' + id + '"'), id);
});
assert(!panelHtml.includes('id="customAppearance"'));
assert(panelHtml.indexOf('class="actions"') < panelHtml.indexOf('id="appearanceSettings"'));
assert(panelHtml.indexOf('id="exportOriginal"') < panelHtml.indexOf('id="positionHeading"'));
assert(panelHtml.indexOf('id="positionHeading"') < panelHtml.indexOf('id="appearanceSettings"'));
assert(!/id="feedback"|class="feedback"/.test(panelHtml));
assert(!/<header|<footer|id="closePanel"|id="languageSummary"/.test(panelHtml));
assert(!/id="positionPrecision"|现在可以自由拖动字幕|精确调整字幕位置/.test(panelHtml));
assert(
  panelHtml.includes('id="positionX" type="range" min="0" max="100" step="0.1"') &&
    panelHtml.includes('id="positionY" type="range" min="0" max="100" step="0.1"') &&
    panelHtml.includes('id="positionXValue"') &&
    panelHtml.includes('id="positionYValue"')
);
assert(!/SAVE_SUBTITLE_POSITION/.test(worker));
assert(!/subtitlePreview|previewCaptions|name="scene"|editSubtitlePosition/.test(panelHtml));
assert(
  !settingsHtml.includes("subtitlePreviewTemplate") &&
    !settingsHtml.includes("subtitlePreview") &&
    !settingsHtml.includes("previewCaptions") &&
    settingsHtml.includes('id="yttLivePreviewToggle"') &&
    settingsHtml.includes('aria-controls="yttLivePreview"') &&
    !settingsHtml.includes('name="scene"')
);
assert(legacyHtml.includes('id="subtitlePreviewTemplate"') && legacyHtml.includes('name="scene"'));
assert(panel.includes("listen(elements.retrySession,") && panel.includes("RETRY_CURRENT_SESSION"));
assert(
  panel.includes("listen(elements.exportOriginal,") && panel.includes("EXPORT_ORIGINAL_SUBTITLES")
);
assert(
  panel.includes("listen(elements.exportTranslated,") &&
    panel.includes("EXPORT_TRANSLATED_SUBTITLES")
);
assert(/value\.currentCoverageEndMs > 0 &&\s+value\.captionsAvailable/.test(panel));
assert(/\[data-theme="dark"\]/.test(panelCss) && /overflow-y:\s*auto/.test(panelCss));
assert(panelHtml.includes('id="stylePanelView" class="panel-view" hidden'));
assert(panelHtml.includes('id="positionPanelView" class="panel-view" hidden'));
assert(legacyJs.includes('source.querySelectorAll("[data-player-only]")'));
assert(panelCss.includes(".player-panel-document") && panelCss.includes(".player-panel .menu-row"));
assert.equal(JSON.parse(manifest).action.default_popup, undefined);
assert.deepStrictEqual(JSON.parse(manifest).options_ui, {
  page: "src/settings/settings.html",
  open_in_tab: true
});
assert(worker.includes("chrome.action.onClicked.addListener"));
assert(worker.includes("chrome.runtime.openOptionsPage()"));
assert(/UPDATE_SUBTITLE_APPEARANCE/.test(panel) && /UPDATE_SUBTITLE_APPEARANCE/.test(worker));

assert.match(
  worker,
  /apiKeyConfigured:\s*isCloudProvider\(provider\) && \(await providerApiKeyStatus\(provider\)\)\.configured/
);
assert(!/settings: \{[^}]*apiKey: value\.apiKey/.test(worker));
assert(deepSeek.includes('Authorization: "Bearer " + key'));
const gemini = fs.readFileSync(root + "src/background/gemini.js", "utf8");
assert(gemini.includes('"x-goog-api-key": key'));
assert(/id="geminiKeyInput"[^>]*type="password"/.test(settingsHtml));
assert.deepStrictEqual(settings.match(/geminiKeyInput\.value\s*=.*;/g), ['geminiKeyInput.value = "";']);
assert(!/id="(?:geminiKeyInput|saveGeminiKey|deleteGeminiKey)"/.test(panelHtml));
assert(!/Authorization:|apiKey|geminiApiKey|x-goog-api-key/.test(fs.readFileSync(root + "src/content/content.js", "utf8")));
assert(/"src\/panel\/panel\.html"/.test(manifest));
assert(!/web_accessible_resources[\s\S]*"src\/settings\/settings\.html"/.test(manifest));

// 新版字幕来源 UI 与外部字幕页面边界检查
const mainMenu = panelHtml.slice(
  panelHtml.indexOf('id="mainPanelView"'),
  panelHtml.indexOf('class="status-row"')
);
const menuItemId =
  /id="(enabled|bilingual|tokenSaving|openSourcePage|openStylePage|openPositionPage)"/g;
assert.deepStrictEqual(
  Array.from(mainMenu.matchAll(menuItemId), (match) => match[1]),
  ["enabled", "bilingual", "tokenSaving", "openSourcePage", "openStylePage", "openPositionPage"]
);
assert(/id="openSourcePage"[^>]*data-player-only/.test(panelHtml));
assert(/id="sourcePanelView"[^>]*data-player-only[^>]*hidden/.test(panelHtml));
assert(/id="externalSubtitlePanelView"[^>]*data-player-only[^>]*hidden/.test(panelHtml));
assert(!panelHtml.includes("跟随 YouTube"));
assert(
  /class="menu-row source-future-row"[^>]*disabled[^>]*>[\s\S]*?内嵌字幕识别[\s\S]*?未来开发/.test(
    panelHtml
  )
);
assert(
  /class="menu-row source-future-row"[^>]*disabled[^>]*>[\s\S]*?语音识别字幕[\s\S]*?未来开发/.test(
    panelHtml
  )
);
assert(panelHtml.includes("支持格式：SRT、VTT"));
assert(
  panelHtml.includes('data-offset-delta="-500"') &&
    panelHtml.includes('data-offset-delta="-100"') &&
    panelHtml.includes('data-offset-delta="100"') &&
    panelHtml.includes('data-offset-delta="500"')
);
assert(
  panelHtml.includes('id="externalFileInput"') &&
    panelHtml.includes('id="externalCueCount"') &&
    !panelHtml.includes('id="externalSourceLanguageSelect"') &&
    !panelHtml.includes("external-lang-field") &&
    !panelHtml.includes("未知（请选择）") &&
    panelHtml.includes('id="useExternalSubtitle"') &&
    panelHtml.includes('id="externalConfirmBox"') &&
    !panelHtml.includes("显示外部字幕")
);
assert(
  settingsHtml.includes('id="externalFilesUsage"') &&
    settingsHtml.includes('id="externalCacheUsage"') &&
    settingsHtml.includes('id="clearAllTranslationCache"') &&
    !settingsHtml.includes('id="clearTranslationCache"') &&
    !settingsHtml.includes('id="clearExternalTranslationCache"') &&
    settingsHtml.includes('id="deleteAllExternalSubtitles"')
);
const controlsJs = fs.readFileSync(root + "src/content/youtube-player-controls.js", "utf8");
assert(
  controlsJs.includes('btn.className = "ytp-button ytt-external-captions-button"') &&
    controlsJs.includes("ytt-ext-sub-mask")
);
const uiLanguage = fs.readFileSync(root + "src/shared/ui-language.js", "utf8");
const localeCodes = [
  "zh-CN",
  "zh-TW",
  "en",
  "ja",
  "ko",
  "de",
  "fr",
  "es",
  "pt-BR",
  "ru",
  "ar",
  "hi"
];
const localeBundles = Object.fromEntries(
  localeCodes.map((code) => [
    code,
    JSON.parse(fs.readFileSync(root + `src/locales/${code}.json`, "utf8"))
  ])
);
const zhBundle = localeBundles["zh-CN"];
const manifestJson = JSON.parse(fs.readFileSync(root + "manifest.json", "utf8"));
const webAccessible = manifestJson.web_accessible_resources?.[0]?.resources || [];
for (const code of localeCodes) {
  assert(
    webAccessible.includes(`src/locales/${code}.json`),
    `manifest.json must expose src/locales/${code}.json`
  );
}
const zhValues = new Set(Object.values(zhBundle));
assert(
  zhBundle["panel.subtitleSource"] === "字幕来源" &&
    zhBundle["panel.noSubtitlesAvailable"] === "无可用字幕" &&
    zhBundle["externalSubtitles.library.externalSubtitles"] === "外部字幕" &&
    !zhValues.has("源语言:") &&
    !zhValues.has("未知（请选择）") &&
    zhBundle["panel.embeddedSubtitleOcr"] === "内嵌字幕识别" &&
    zhBundle["panel.speechRecognitionSubtitles"] === "语音识别字幕" &&
    zhBundle["panel.comingSoon"] === "未来开发"
);

// 新版设置页：侧边栏关于图标、保留警告/状态与普通说明文本精简边界
assert(
  /data-nav="about"[\s\S]*?M9\.8 10\.2H12V16\.5M9\.5 16\.5H14\.5/.test(settingsHtml) &&
    /data-nav="content"[\s\S]*?M4 6h16M4 10h10M4 14h16M4 18h10/.test(settingsHtml)
);
assert(
  !settingsHtml.includes('id="infoPopover"') &&
    !settingsHtml.includes('class="info-btn"') &&
    !settings.includes("tokenSavingDescription")
);
assert(
  settingsHtml.includes('id="geminiPrivacyHint"') &&
    !/id="geminiPrivacyHint"[^>]*\bhidden\b/.test(settingsHtml) &&
    settingsHtml.includes('id="cacheTypes"') &&
    !/id="cacheTypes"[^>]*\bhidden\b/.test(settingsHtml) &&
    !settingsHtml.includes(">Language</span>") &&
    settingsHtml.indexOf('id="uiLanguage"') < settingsHtml.indexOf('id="uiTheme"') &&
    settingsHtml.indexOf('id="uiTheme"') < settingsHtml.indexOf('id="settingsWideLayout"') &&
    Object.hasOwn(zhBundle, "settings.general.interfaceTheme") &&
    zhBundle["settings.theme.system"] === "跟随系统" &&
    zhBundle["settings.theme.light"] === "浅色模式" &&
    zhBundle["settings.theme.dark"] === "深色模式"
);

// 2B-2: 四语拆分资源完整性、占位符一致性、按需加载、竞态保护、失败回退及 2A/2B-1 回归
(async function verifySplitLocaleRuntime() {
  const vm = require("node:vm");

  // 1. 四语 JSON 键集完全一致、无空值、占位符一致
  const baseKeys = Object.keys(localeBundles["zh-CN"]);
  assert(baseKeys.length >= 460, "expected full canonical key set in locale JSONs");
  const placeholders = (str) =>
    [...String(str).matchAll(/\{(\d+)\}/g)]
      .map((m) => m[0])
      .sort()
      .join(",");
  for (const code of localeCodes) {
    const bundle = localeBundles[code];
    assert.deepEqual(Object.keys(bundle), baseKeys, `key set mismatch in ${code}.json`);
    for (const key of baseKeys) {
      assert(
        typeof bundle[key] === "string" && bundle[key].trim().length > 0,
        `empty value in ${code}.json for ${key}`
      );
      assert.equal(
        placeholders(bundle[key]),
        placeholders(localeBundles["zh-CN"][key]),
        `placeholder mismatch in ${code}.json for ${key}`
      );
    }
  }

  function createRuntime({ initialLanguage = "en", fetchHandler } = {}) {
    const fetchCounts = {};
    let storageListener = null;
    const wrappedNodes = [...settingsHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p\s*>/g)]
      .map((match) => match[1])
      .filter((raw) => raw.includes("\n") && !raw.includes("<"))
      .map((raw) => ({ data: raw }));
    assert(wrappedNodes.length >= 4, "expected Prettier-wrapped <p> nodes in settings.html");

    const attrEl = {
      attrs: { title: "  恢复\n    默认设置  " },
      getAttribute(name) {
        return this.attrs[name] ?? null;
      },
      setAttribute(name, value) {
        this.attrs[name] = value;
      }
    };
    const wrappedAttrEl = {
      attrs: { "aria-label": "  打开\n    扩展设置  " },
      getAttribute(name) {
        return this.attrs[name] ?? null;
      },
      setAttribute(name, value) {
        this.attrs[name] = value;
      }
    };
    const sandbox = {
      globalThis: null,
      NodeFilter: { SHOW_TEXT: 4 },
      fetch: async (url) => {
        const match = String(url).match(/src\/locales\/([^/]+)\.json$/);
        const code = match ? match[1] : "";
        fetchCounts[code] = (fetchCounts[code] || 0) + 1;
        if (fetchHandler) {
          return fetchHandler(code, url);
        }
        if (!Object.hasOwn(localeBundles, code)) {
          return { ok: false, status: 404 };
        }
        return { ok: true, status: 200, json: async () => ({ ...localeBundles[code] }) };
      },
      document: {
        documentElement: { lang: "" },
        head: { __nodes: [], querySelectorAll: () => [] },
        body: { __nodes: wrappedNodes, querySelectorAll: () => [attrEl, wrappedAttrEl] },
        createTreeWalker(rootNode) {
          let index = 0;
          const nodes = rootNode.__nodes || [];
          return {
            nextNode() {
              return index < nodes.length ? nodes[index++] : null;
            }
          };
        }
      },
      chrome: {
        runtime: {
          getURL: (rel) => "chrome-extension://ytt-test/" + rel
        },
        storage: {
          onChanged: {
            addListener(fn) {
              storageListener = fn;
            }
          },
          local: {
            get: async () => ({ uiLanguage: initialLanguage })
          }
        }
      }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(fs.readFileSync(root + "src/shared/constants.js", "utf8"), sandbox);
    vm.runInNewContext(uiLanguage, sandbox);
    return {
      sandbox,
      ui: sandbox.YTT.UILanguage,
      fetchCounts,
      wrappedNodes,
      attrEl,
      wrappedAttrEl,
      triggerStorage: (lang) => storageListener({ uiLanguage: { newValue: lang } }, "local")
    };
  }

  // 2. 按需加载：初始化为 en 时仅加载 en.json，不加载其他语种
  const rt = createRuntime({ initialLanguage: "en" });
  await rt.ui.initialize();
  assert.deepEqual(rt.fetchCounts, { en: 1 });
  assert.equal(rt.ui.isLoaded("en"), true);
  assert.equal(rt.ui.isLoaded("ja"), false);
  assert.equal(rt.ui.status("ja"), "idle");
  assert.equal(rt.sandbox.document.documentElement.dir, "ltr");

  const rtl = createRuntime({ initialLanguage: "ar" });
  await rtl.ui.initialize();
  assert.deepEqual(rtl.fetchCounts, { ar: 1 });
  assert.equal(rtl.sandbox.document.documentElement.dir, "rtl");
  rtl.ui.setLocale("hi");
  assert.equal(rtl.sandbox.document.documentElement.dir, "rtl");
  rtl.triggerStorage("hi");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(rtl.sandbox.document.documentElement.lang, "hi");
  assert.equal(rtl.sandbox.document.documentElement.dir, "ltr");
  assert.deepEqual(rtl.fetchCounts, { ar: 1, hi: 1 });

  // 重复加载 en 复用内存缓存；并发加载 ja 共享单次在途请求
  assert.equal(await rt.ui.load("en"), true);
  assert.equal(rt.fetchCounts.en, 1);
  const concurrent = await Promise.all([rt.ui.load("ja"), rt.ui.load("ja"), rt.ui.load("ja")]);
  assert.deepEqual(concurrent, [true, true, true]);
  assert.equal(rt.fetchCounts.ja, 1);

  // 3. I18N-03 & 2B-3: settings.html 四处 Prettier 换行正文已显式绑定 data-i18n，四语正常切换
  const fourWrappedKeys = [
    "settings.help.quickStartStep1",
    "settings.provider.inTranslationServicesExpandDeepseek",
    "settings.provider.inTranslationServicesExpandGoogle",
    "settings.engine.chromeDeviceTranslationRunsOffline"
  ];
  for (const key of fourWrappedKeys) {
    assert(
      settingsHtml.includes(`data-i18n="${key}"`),
      `expected explicit data-i18n="${key}" in settings.html`
    );
  }
  await Promise.all(localeCodes.map((code) => rt.ui.load(code)));
  for (const lang of ["en", "ja", "ko", "zh-CN"]) {
    if (lang !== "en") {
      rt.triggerStorage(lang);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    for (const key of fourWrappedKeys) {
      const expected = rt.ui.textFor(lang, key);
      assert(expected && expected !== key, `invalid ${lang} translation for: ${key}`);
    }
  }
  assert.equal(rt.attrEl.attrs.title, "  恢复\n    默认设置  ");
  assert.equal(rt.wrappedAttrEl.attrs["aria-label"], "  打开\n    扩展设置  ");

  // 4. I18N-04 & 2B-3: 全量语义 Key（零中文键）、动词/名词区分、占位符与未知语义 Key 安全回退
  const tFor = rt.ui.textFor;
  const semanticKeyRe = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;
  for (const key of baseKeys) {
    assert(semanticKeyRe.test(key), `non-semantic key remains in locale bundle: ${key}`);
  }
  assert.equal(tFor("en", "common.action.translate"), "Translate");
  assert.equal(tFor("ja", "common.action.translate"), "翻訳");
  assert.equal(tFor("ko", "common.action.translate"), "번역");
  assert.equal(tFor("zh-CN", "common.action.translate"), "翻译");
  assert.equal(tFor("en", "noun.translation"), "Translation");
  assert.equal(tFor("zh-CN", "noun.translation"), "翻译");
  assert.equal(tFor("en", "unknown.semantic.key"), "");
  assert.equal(tFor("zh-CN", "unknown.semantic.key"), "");
  assert.equal(tFor("en", "Translated 3 / 10"), "Translated 3 / 10");
  assert.equal(tFor("en", "panel.status.translatedProgress", 3, 10), "Translated 3 / 10");
  assert.equal(tFor("ja", "panel.status.translatedProgress", 3, 10), "翻訳済み 3 / 10");
  assert.equal(tFor("ko", "panel.status.translatedProgress", 3, 10), "번역 완료 3 / 10");
  assert.equal(tFor("zh-CN", "panel.status.translatedProgress", 3, 10), "已翻译 3 / 10");
  assert.equal(
    tFor("en", "externalSubtitles.library.couldNotDeleteExternalSubtitle"),
    "Could not delete the external subtitle file."
  );
  assert.equal(
    tFor("en", "externalSubtitles.deleteAllFailed"),
    "Could not delete external subtitle files."
  );
  assert.equal(tFor("zh-CN", "externalSubtitles.deleteAllFailed"), "删除外部字幕文件失败。");

  // 5. 显式 HTML 绑定（子图标保留、属性、输入框保护、未知 Key 安全回退、多次切语）
  const iconChild = { nodeType: 1, tagName: "SVG" };
  const btnTextNode = { nodeType: 3, data: "恢复默认设置" };
  const explicitBtn = {
    nodeType: 1,
    tagName: "BUTTON",
    childNodes: [iconChild, btnTextNode],
    children: [iconChild],
    attrs: {
      "data-i18n": "settings.reset.action",
      "data-i18n-title": "panel.subtitle.tokenSavingHint",
      "data-i18n-aria-label": "panel.subtitle.settingsLabel",
      title: "仅提前翻译当前播放位置后 90 秒",
      "aria-label": "字幕翻译设置"
    },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  };
  btnTextNode.parentElement = explicitBtn;
  const explicitInput = {
    nodeType: 1,
    tagName: "INPUT",
    value: "user-typed-secret",
    childNodes: [],
    children: [],
    attrs: {
      "data-i18n": "common.action.save",
      "data-i18n-placeholder": "settings.apiKey.placeholder",
      placeholder: "请输入 API Key"
    },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  };
  const unknownKeyTextNode = { nodeType: 3, data: "安全默认文案" };
  const unknownKeyEl = {
    nodeType: 1,
    tagName: "SPAN",
    childNodes: [unknownKeyTextNode],
    children: [],
    attrs: { "data-i18n": "settings.nonexistent.key" },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  };
  unknownKeyTextNode.parentElement = unknownKeyEl;
  const legacyTextNode = { nodeType: 3, data: "字幕来源" };
  const explicitRoot = {
    __nodes: [btnTextNode, unknownKeyTextNode, legacyTextNode],
    querySelectorAll(selector) {
      const all = [explicitBtn, explicitInput, unknownKeyEl];
      if (selector === "[data-i18n]") {
        return all.filter((el) => el.getAttribute("data-i18n"));
      }
      if (selector === "[data-i18n-title]") {
        return all.filter((el) => el.getAttribute("data-i18n-title"));
      }
      if (selector === "[data-i18n-aria-label]") {
        return all.filter((el) => el.getAttribute("data-i18n-aria-label"));
      }
      if (selector === "[data-i18n-placeholder]") {
        return all.filter((el) => el.getAttribute("data-i18n-placeholder"));
      }
      return all;
    }
  };
  rt.ui.bind(explicitRoot);
  rt.ui.bind(explicitRoot);
  rt.triggerStorage("en");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(btnTextNode.data, "Restore defaults");
  assert.equal(explicitBtn.children[0], iconChild);
  assert.equal(explicitBtn.attrs.title, "Translate only 90 seconds ahead of playback");
  assert.equal(explicitBtn.attrs["aria-label"], "Subtitle translation settings");
  assert.equal(explicitInput.attrs.placeholder, "Enter API key");
  assert.equal(explicitInput.value, "user-typed-secret");
  assert.equal(unknownKeyTextNode.data, "安全默认文案");
  assert.equal(legacyTextNode.data, "字幕来源");

  // 6. 快速连续切语竞态保护：en -> ja -> ko，即便 ja 晚于 ko 返回也不覆盖 ko
  const deferred = {};
  const raceRt = createRuntime({
    initialLanguage: "en",
    fetchHandler: (code) => {
      if (code === "ja") {
        return new Promise((resolve) => {
          deferred.ja = () =>
            resolve({ ok: true, status: 200, json: async () => ({ ...localeBundles.ja }) });
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ...localeBundles[code] })
      });
    }
  });
  await raceRt.ui.initialize();
  const observedChanges = [];
  raceRt.ui.onChange((lang) => observedChanges.push(lang));
  raceRt.triggerStorage("ja");
  raceRt.triggerStorage("ko");
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(raceRt.sandbox.document.documentElement.lang, "ko");
  assert.equal(raceRt.ui.text("common.action.translate"), "번역");
  deferred.ja();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(raceRt.sandbox.document.documentElement.lang, "ko");
  assert.equal(raceRt.ui.isLoaded("ja"), true);
  assert.deepEqual(observedChanges, ["ko"]);

  // 7. 加载失败安全回退与恢复重试
  let failJa = true;
  const failRt = createRuntime({
    initialLanguage: "ja",
    fetchHandler: (code) => {
      if (code === "ja" && failJa) {
        return Promise.reject(new Error("synthetic load error"));
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ...localeBundles[code] })
      });
    }
  });
  await failRt.ui.initialize();
  assert.equal(failRt.ui.status("ja"), "error");
  assert.equal(failRt.ui.isLoaded("en"), true);
  assert.equal(failRt.ui.text("common.action.translate"), "Translate");
  assert.equal(failRt.ui.text("unknown.semantic.key"), "");
  failJa = false;
  assert.equal(await failRt.ui.load("ja"), true);
  assert.equal(failRt.ui.status("ja"), "loaded");
  assert.equal(failRt.ui.textFor("ja", "common.action.translate"), "翻訳");

  // 8. 校验 settings.html、legacy-settings.html 与 panel.html 中所有显式 data-i18n* 属性均指向有效语义 Key
  const panelHtmlSource = fs.readFileSync(root + "src/panel/panel.html", "utf8");
  const explicitKeys = new Set();
  for (const html of [settingsHtml, legacyHtml, panelHtmlSource]) {
    for (const match of html.matchAll(/data-i18n(?:-(?:title|aria-label|placeholder))?="([^"]+)"/g)) {
      explicitKeys.add(match[1].trim());
    }
  }
  assert(explicitKeys.size >= 8, "expected pilot explicit data-i18n* bindings in HTML");
  for (const key of explicitKeys) {
    for (const lang of localeCodes) {
      const value = tFor(lang, key);
      assert(value && value !== key, `invalid explicit binding ${key} for ${lang}`);
    }
  }

  // 9. Phase 3A (I18N-06): 设置页（含帮助/关于/隐私）、旧版设置页与播放器面板四语文案全覆盖、零静态中文残留
  const phase3AKeys = [
    "settings.pageTitle",
    "settings.nav.sidebarLabel",
    "settings.nav.primaryLabel",
    "settings.general.buttonPosition",
    "settings.translation.globalDefaults",
    "settings.engine.draftTranslationModel",
    "settings.engine.liveChatReceiveModel",
    "settings.content.titleToggleSyncHint",
    "settings.liveChat.autoScanInterval",
    "settings.diagnostics.basicLogs",
    "settings.diagnostics.targetYoutubeTab",
    "settings.diagnostics.logsOutputLabel",
    "settings.diagnostics.couldNotReadTabList",
    "settings.help.offlineNotice",
    "settings.help.quickStart",
    "settings.help.quickStartStep2",
    "settings.help.quickStartStep3",
    "settings.help.deepseekSetup",
    "settings.help.geminiSetup",
    "settings.help.chromeLocalSetup",
    "settings.help.subtitleTranslationBody",
    "settings.help.pageTranslationBody",
    "settings.help.commentsCommunity",
    "settings.help.commentsCommunityBody",
    "settings.help.liveChatTranslation",
    "settings.help.liveChatTranslationBody",
    "settings.help.faq",
    "settings.help.faqBody",
    "settings.about.currentVersion",
    "settings.about.changelog",
    "settings.about.changelogItem1",
    "settings.about.changelogItem2",
    "settings.about.changelogItem3",
    "settings.about.changelogItem4",
    "settings.about.privacyHeading",
    "settings.about.privacyBody",
    "settings.legacy.pageTitle",
    "settings.legacy.titleMasterDisabledNotice",
    "settings.legacy.composerDisabledNotice",
    "panel.pageTitle",
    "panel.noVideoDetected"
  ];
  for (const key of phase3AKeys) {
    for (const lang of localeCodes) {
      const val = tFor(lang, key);
      assert(typeof val === "string" && val.trim().length > 0 && val !== key, `missing ${lang} translation for ${key}`);
    }
  }
  const hasHan = /[\u4e00-\u9fff]/;
  for (const [name, html] of [
    ["settings.html", settingsHtml],
    ["legacy-settings.html", legacyHtml],
    ["panel.html", panelHtmlSource]
  ]) {
    const cleanedHtml =
      name === "legacy-settings.html"
        ? html.replace(/<div id="previewCaptions"[\s\S]*?<\/div>\s*<\/div>/, "</div>")
        : html;
    for (const match of cleanedHtml.matchAll(/<([a-zA-Z0-9-]+)([^>]*)>/g)) {
      const attrs = match[2];
      for (const attr of ["aria-label", "title", "placeholder"]) {
        const val = attrs.match(new RegExp(`(?:^|\\s)${attr}="([^"]*)"`))?.[1];
        if (val && hasHan.test(val)) {
          assert(
            attrs.includes("data-i18n-" + attr + "="),
            `${name} has unbound ${attr}="${val}"`
          );
        }
      }
    }
    const stack = [];
    const tagRe = /(<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>)/g;
    let lastIndex = 0;
    let tokMatch;
    while ((tokMatch = tagRe.exec(cleanedHtml)) !== null) {
      const textChunk = cleanedHtml.slice(lastIndex, tokMatch.index).replace(/\s+/g, " ").trim();
      if (textChunk && hasHan.test(textChunk)) {
        const top = stack[stack.length - 1];
        assert(top && top.hasI18n, `${name} has unbound Chinese text "${textChunk}"`);
      }
      const tok = tokMatch[0];
      if (tok.startsWith("</")) {
        stack.pop();
      } else if (!tok.startsWith("<!--") && !tok.endsWith("/>") && !/^<(?:meta|link|img|input|hr|br|!doctype)/i.test(tok)) {
        const tag = tok.match(/^<([a-zA-Z0-9-]+)/)?.[1]?.toLowerCase() || "";
        stack.push({ tag, hasI18n: /\bdata-i18n=/.test(tok) });
      }
      lastIndex = tagRe.lastIndex;
    }
  }
  assert(
    /<p id="keyHint"[^>]*data-i18n="panel\.apiKeyIsMissing"[\s\S]*?<button id="openSettings"[^>]*data-i18n="panel\.openExtensionSettings"/.test(
      panelHtmlSource
    )
  );
  const keyHintTextNode = { nodeType: 3, data: "尚未配置 API Key。" };
  const openSettingsTextNode = { nodeType: 3, data: "打开扩展设置" };
  const openSettingsBtn = {
    nodeType: 1,
    tagName: "BUTTON",
    childNodes: [openSettingsTextNode],
    children: [],
    attrs: { "data-i18n": "panel.openExtensionSettings" },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  };
  openSettingsTextNode.parentElement = openSettingsBtn;
  const keyHintEl = {
    nodeType: 1,
    tagName: "P",
    childNodes: [keyHintTextNode, openSettingsBtn],
    children: [openSettingsBtn],
    attrs: { "data-i18n": "panel.apiKeyIsMissing" },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  };
  keyHintTextNode.parentElement = keyHintEl;
  openSettingsBtn.parentElement = keyHintEl;
  const keyHintRoot = {
    __nodes: [keyHintTextNode, openSettingsTextNode],
    querySelectorAll(selector) {
      const list = [keyHintEl, openSettingsBtn];
      return selector === "[data-i18n]" ? list : [];
    }
  };
  rt.ui.bind(keyHintRoot);
  for (const lang of ["en", "ja", "ko", "zh-CN"]) {
    rt.triggerStorage(lang);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(keyHintTextNode.data, tFor(lang, "panel.apiKeyIsMissing"));
    assert.equal(openSettingsTextNode.data, tFor(lang, "panel.openExtensionSettings"));
    assert.equal(keyHintEl.children[0], openSettingsBtn);
  }
  assert(!/locale\.text\([^)]*(?:"已配置"|"未配置"|无法读取标签页列表)/.test(settings));
  assert(!/locale\.text\([^)]*(?:"已配置"|"未配置")/.test(legacyJs));
  assert(!panel.includes('t("当前页面未检测到视频")'));
  const aboutHtml = settingsHtml.split('id="section-about"')[1].split("</section>")[0];
  assert.equal(aboutHtml.split("YouTube Translation Tool").length, 2);
  const sloganMarkup = '<p class="about-credit-slogan" lang="en">through language, into the world</p>';
  assert(aboutHtml.includes(sloganMarkup));
  assert(
    aboutHtml.indexOf('<footer class="about-credit">') < aboutHtml.indexOf(sloganMarkup) &&
      aboutHtml.indexOf(sloganMarkup) < aboutHtml.indexOf("© 2026 evvmggbvvell")
  );
  assert(settingsCss.includes(".settings-page .about-credit-slogan"));
  assert(!settingsHtml.includes(">Language</span>"));

  // 10. Phase 3A (I18N-05 & I18N-14): 共享本地翻译错误提示四语、语言名称与安全回退
  const utilsSource = fs.readFileSync(root + "src/shared/utils.js", "utf8");
  const constantsSource = fs.readFileSync(root + "src/shared/constants.js", "utf8");
  vm.runInNewContext(utilsSource, rt.sandbox);
  const localCodes = [
    ["LOCAL_TRANSLATION_BUSY", "localTranslation.error.busy"],
    ["LOCAL_TRANSLATION_UNAVAILABLE", "localTranslation.error.unavailable"],
    ["LOCAL_LANGUAGE_PAIR_UNAVAILABLE", "localTranslation.error.pairUnavailable"],
    ["LOCAL_LANGUAGE_UNDETERMINED", "localTranslation.error.languageUndetermined"],
    ["LOCAL_LANGUAGE_PACK_REQUIRED", "localTranslation.error.packRequired"],
    ["LOCAL_LANGUAGE_PACK_DOWNLOADING", "localTranslation.error.packDownloading"]
  ];
  for (const [code, key] of localCodes) {
    for (const lang of localeCodes) {
      assert.equal(rt.sandbox.YTT.Utils.localTranslationError(code, lang), tFor(lang, key));
    }
  }
  rt.sandbox.document.documentElement.lang = "en";
  const initialLangAttr = rt.sandbox.document.documentElement.lang;
  for (const lang of ["ja", "ko", "zh-CN", "en"]) {
    assert.equal(rt.ui.setLocale(lang), lang);
    assert.equal(rt.sandbox.document.documentElement.lang, initialLangAttr);
    for (const [code, key] of localCodes) {
      assert.equal(rt.sandbox.YTT.Utils.localTranslationError(code), tFor(lang, key));
    }
  }
  assert.equal(rt.sandbox.YTT.Utils.localTranslationError(""), "");
  assert.equal(rt.sandbox.YTT.Utils.localTranslationError(undefined), "");
  assert.equal(rt.sandbox.YTT.Utils.localTranslationError("UNKNOWN_CODE"), "");
  assert.equal(rt.sandbox.YTT.Utils.localTranslationError("NETWORK_ERROR"), "");

  // 未加载语言包、加载失败及无 YTT.UILanguage（如 Service Worker）时的安全回退
  const swOnlySandbox = { globalThis: null };
  swOnlySandbox.globalThis = swOnlySandbox;
  vm.runInNewContext(constantsSource, swOnlySandbox);
  vm.runInNewContext(utilsSource, swOnlySandbox);
  for (const [code, key] of localCodes) {
    const msg = swOnlySandbox.YTT.Utils.localTranslationError(code);
    assert(msg && !msg.includes(key) && !/[\u4e00-\u9fff]/.test(msg), `unsafe SW fallback for ${code}: ${msg}`);
  }
  assert.equal(swOnlySandbox.YTT.Utils.languageLabel("und"), "Unknown language");
  assert.equal(swOnlySandbox.YTT.Utils.languageLabel(""), "Unknown language");
  assert.equal(swOnlySandbox.YTT.Utils.languageLabel("id"), "Bahasa Indonesia");
  assert.equal(swOnlySandbox.YTT.Utils.languageLabel("pt-BR"), "Português (Brasil)");
  assert.equal(swOnlySandbox.YTT.Utils.languageLabel("xx"), "xx");

  // UILanguage 已加载但未加载任何语言包或目标语言加载失败时的回退
  const unloadedRt = createRuntime({
    initialLanguage: "ko",
    fetchHandler: () => Promise.reject(new Error("offline"))
  });
  vm.runInNewContext(utilsSource, unloadedRt.sandbox);
  for (const [code, key] of localCodes) {
    const pre = unloadedRt.sandbox.YTT.Utils.localTranslationError(code);
    assert(pre && !pre.includes(key) && !/[\u4e00-\u9fff]/.test(pre));
  }
  await unloadedRt.ui.initialize();
  assert.equal(unloadedRt.ui.status("ko"), "error");
  assert.equal(unloadedRt.sandbox.YTT.Utils.localTranslationError("LOCAL_TRANSLATION_BUSY"), tFor("en", "localTranslation.error.busy"));
  assert.equal(unloadedRt.sandbox.YTT.Utils.languageLabel("und"), "Unknown language");

  // languageLabel（I18N-14）：地区变体、新增 id/vi/pt-BR、未知语言码安全回退与独立性
  const lbl = rt.sandbox.YTT.Utils.languageLabel;
  assert.equal(lbl("id"), "Bahasa Indonesia");
  assert.equal(lbl("id-ID"), "Bahasa Indonesia");
  assert.equal(lbl("vi"), "Tiếng Việt");
  assert.equal(lbl("vi-VN"), "Tiếng Việt");
  assert.equal(lbl("pt-BR"), "Português (Brasil)");
  assert.equal(lbl("pt_BR"), "Português (Brasil)");
  assert.equal(lbl("pt"), "Português");
  assert.equal(lbl("pt-PT"), "Português");
  assert.equal(lbl("zh-CN"), "简体中文");
  assert.equal(lbl("zh-Hans-CN"), "简体中文");
  assert.equal(lbl("zh-TW"), "繁體中文");
  assert.equal(lbl("zh-Hant-TW"), "繁體中文");
  assert.equal(lbl("zh"), "中文");
  for (const targetCode of rt.sandbox.YTT.Constants.TARGET_LANGUAGES) {
    const resolved = lbl(targetCode);
    assert(resolved && resolved !== targetCode && resolved !== "Unknown language", `missing endonym for ${targetCode}`);
  }
  assert.equal(lbl("xx"), "xx");
  assert.equal(lbl("th"), "th");
  assert.equal(lbl("toString"), "toString");
  assert.equal(lbl("constructor"), "constructor");
  assert.equal(lbl("xx", "Custom Track"), "Custom Track");
  assert.equal(lbl("und", "English (auto)"), "English (auto)");
  for (const lang of localeCodes) {
    rt.ui.setLocale(lang);
    assert.equal(lbl("und"), tFor(lang, "common.value.unknownLanguage"));
    assert.equal(lbl("unknown"), tFor(lang, "common.value.unknownLanguage"));
    assert.equal(lbl(""), tFor(lang, "common.value.unknownLanguage"));
    assert.equal(lbl(null), tFor(lang, "common.value.unknownLanguage"));
    assert.equal(lbl(undefined), tFor(lang, "common.value.unknownLanguage"));
    assert.equal(lbl("und", undefined, "ja"), tFor("ja", "common.value.unknownLanguage"));
  }
  // 界面语言与翻译目标语言及语言包注册严格独立
  const targetsBefore = [...rt.sandbox.YTT.Constants.TARGET_LANGUAGES];
  const defaultTargetBefore = rt.sandbox.YTT.Constants.DEFAULT_SETTINGS.targetLanguage;
  assert.deepEqual(Object.keys(rt.sandbox.YTT.Constants.UI_LANGUAGES), localeCodes);
  rt.ui.setLocale("ja");
  assert.deepEqual([...rt.sandbox.YTT.Constants.TARGET_LANGUAGES], targetsBefore);
  assert.equal(rt.sandbox.YTT.Constants.DEFAULT_SETTINGS.targetLanguage, defaultTargetBefore);
  assert.equal(lbl("en"), "English");
  assert.equal(lbl("id"), "Bahasa Indonesia");

  // 3B: 用真实路由、词表和加载器驱动封闭 Shadow DOM 的按钮逻辑。
  const floatingSource = fs.readFileSync(root + "src/content/page-translation-button.js", "utf8");
  const floatingKeys = new Set(floatingSource.match(/"pageTranslation\.[a-zA-Z.]+"/g));
  for (const lang of localeCodes) {
    const declared = Object.keys(localeBundles[lang]).filter((key) =>
      key.startsWith("pageTranslation.")
    );
    assert.deepEqual(
      [...new Set(declared.map((key) => JSON.stringify(key)))].sort(),
      [...floatingKeys].sort()
    );
  }

  let finishJapanese;
  const floating = createRuntime({
    fetchHandler: (lang) => {
      const bundle = { ok: true, json: async () => localeBundles[lang] };
      return lang === "ja"
        ? new Promise((resolve) => {
            finishJapanese = () => resolve(bundle);
          })
        : bundle;
    }
  });
  const { sandbox } = floating;
  vm.runInNewContext(utilsSource, sandbox);
  const { YTT } = sandbox;
  const makeNode = () => {
    const events = new Map();
    return {
      style: {},
      children: [],
      classList: { add() {}, remove() {}, toggle() {} },
      attrs: {},
      textContent: "",
      append(...items) {
        this.children.push(...items);
      },
      setAttribute(name, value) {
        this.attrs[name] = value;
      },
      hasAttribute(name) {
        return Object.hasOwn(this.attrs, name);
      },
      matches: () => false,
      getBoundingClientRect: () => ({ left: 900 }),
      addEventListener: (event, fn) => {
        const handlers = events.get(event) || [];
        handlers.push(fn);
        events.set(event, handlers);
      },
      emit: (event, detail) => events.get(event)?.forEach((fn) => fn(detail))
    };
  };
  const domRoot = { ...makeNode(), clientWidth: 960, clientHeight: 540 };
  const shadow = makeNode();
  const win = makeNode();
  const timers = new Map();
  let listeners = 0;
  let requestedLanguage = "zh-CN";
  let notifySettings;
  let translateCalls = [];
  let results = {};
  let finishTitles;
  let reportComments;
  let finishDescription;
  const localeChange = (lang) => {
    requestedLanguage = lang;
    notifySettings({ type: YTT.Messages.SETTINGS_UPDATED });
  };
  const record = (scene, value, args) => {
    translateCalls.push(scene);
    assert.equal(args?.includeErrorCode, true);
    return value;
  };
  const navigate = (path) => {
    win.emit("yt-navigate-start");
    sandbox.location.href = "https://www.youtube.com" + path;
    win.emit("yt-navigate-finish");
  };
  const tick = () => new Promise(setImmediate);
  Object.assign(sandbox, {
    URL,
    URLSearchParams,
    AbortController,
    innerWidth: 960,
    getComputedStyle: () => ({ colorScheme: "light", getPropertyValue: () => "" }),
    location: { href: "https://www.youtube.com/watch?v=fixture0001" },
    window: win,
    matchMedia: () => makeNode(),
    CSSStyleSheet: class {
      replaceSync() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout: (fn, delay) => {
      const timer = Symbol();
      timers.set(timer, { fn, delay });
      return timer;
    },
    clearTimeout: (timer) => timers.delete(timer),
    document: {
      ...makeNode(),
      documentElement: domRoot,
      querySelector: (tag) => (tag === "ytt-page-translation-button" ? domRoot.children[0] : null),
      createElement: (tag) =>
        tag === "ytt-page-translation-button"
          ? { ...makeNode(), attachShadow: () => shadow }
          : makeNode()
    }
  });
  Object.assign(sandbox.chrome.runtime, {
    onMessage: {
      addListener(fn) {
        notifySettings = fn;
        listeners++;
      }
    },
    sendMessage: async ({ type }) =>
      type === YTT.Messages.GET_RUNTIME_SETTINGS
        ? { ok: true, settings: { uiLanguage: requestedLanguage } }
        : { position: { x: 746, y: 205 } }
  });
  Object.assign(YTT, {
    Messages: {
      GET_RUNTIME_SETTINGS: "GET_RUNTIME_SETTINGS",
      GET_PAGE_TRANSLATION_BUTTON_POSITION: "GET_PAGE_TRANSLATION_BUTTON_POSITION",
      SETTINGS_UPDATED: "SETTINGS_UPDATED",
      PAGE_TRANSLATION_BUTTON_POSITION_RESET: "PAGE_TRANSLATION_BUTTON_POSITION_RESET"
    },
    TitleDetector: {
      route: () => YTT.Utils.videoTitleRoute(new URL(sandbox.location.href))
    },
    VideoTitleTranslation: {
      translateLoaded: (args) => record("titles", results.titles, args)
    },
    VideoDescriptionTranslation: {
      beginDiagnosticClick: () => ({}),
      recordDiagnosticFeedback() {},
      translateLoaded(_click, settled, args) {
        finishDescription = settled;
        return record("description", results.description, args);
      },
      translateSearchPreviews: (args) => record("previews", results.previews, args),
      translatePlaylistDescriptions: (args) => record("playlists", results.playlists, args)
    },
    CommentTranslation: {
      hasViewportCandidates: () => Boolean(results.comments),
      translateLoaded(progress) {
        reportComments = progress;
        translateCalls.push("comments");
        return results.comments;
      }
    },
    CommunityPostTranslation: {
      translateLoaded: (args) => record("posts", results.posts, args)
    },
    ChannelNameTranslation: {
      translateSearchLoaded: (args) => record("channelNames", results.channelNames, args)
    },
    ChannelDescriptionTranslation: {
      translateSearchLoaded: (args) =>
        record("channelDescriptions", results.channelDescriptions, args)
    }
  });
  vm.runInNewContext(floatingSource, sandbox);
  const [trigger, status] = shadow.children;
  const clickFloating = () => trigger.emit("click", { stopPropagation() {} });
  assert.equal(trigger.title, "Translate");
  assert.equal(status.hidden, true);
  await tick();
  const scenarios = [
    ["/watch?v=fixture0001", "pageTranslation.action.translateTitlesAndComments"],
    ["/shorts/fixture0001", "pageTranslation.action.translateShortsDescriptionAndComments"],
    ["/results?search_query=test", "pageTranslation.action.translateSearchResults"],
    ["/@channel/posts", "pageTranslation.action.translatePosts"],
    ["/post/example", "pageTranslation.action.translatePostAndComments"],
    ["/abc", "pageTranslation.action.translateLoadedComments"],
    ...[
      "/",
      "/feed/subscriptions",
      "/feed/history",
      "/feed/downloads",
      "/feed/you",
      "/@test",
      "/playlist?list=test"
    ].map((route) => [route, "description.translateTitles"])
  ];
  for (const lang of ["zh-CN", "en", "ko"]) {
    localeChange(lang);
    await tick();
    for (const [route, key] of scenarios) {
      navigate(route);
      assert.equal(trigger.title, localeBundles[lang][key]);
      assert.equal(trigger.attrs["aria-label"], trigger.title);
    }
  }
  navigate(scenarios[0][0]);
  localeChange("zh-CN");
  await tick();
  results = {
    titles: new Promise((resolve) => {
      finishTitles = resolve;
    }),
    comments: "done",
    description: "waiting"
  };
  clickFloating();
  reportComments({ translated: 1, failed: 2, pending: 1, limit: 20 });
  assert.equal(status.textContent, "正在翻译");
  localeChange("ja");
  await tick();
  localeChange("ja");
  await tick();
  localeChange("en");
  await tick();
  finishJapanese();
  await tick();
  assert.equal(floating.fetchCounts.ja, 1);
  assert.equal(trigger.title, "Translate titles and comments");
  assert.equal(status.textContent, "Translating");
  reportComments({ translated: 2, failed: 0, pending: 0, limit: 20 });
  assert.equal(status.textContent, "Scroll for more");
  assert.deepEqual(translateCalls, ["titles", "comments", "description"]);
  finishTitles({
    detected: 9,
    applied: 1,
    cached: 1,
    unchanged: 1,
    invalid: 1,
    filtered: 1,
    unresolved: 1,
    skipped: 1,
    deferred: 1,
    failed: 1
  });
  await tick();
  assert.equal(status.textContent, "Some content could not be translated");
  finishDescription("LOCAL_LANGUAGE_PACK_REQUIRED");
  assert.equal(
    status.textContent,
    localeBundles.en["pageTranslation.result.partial"] +
      localeBundles.en["pageTranslation.feedback.separator"] +
      localeBundles.en["localTranslation.error.packRequired"]
  );
  const feedbackExpiry = [...timers.entries()].find(([, timer]) => timer.delay === 5000);
  localeChange("ja");
  await tick();
  assert.equal(
    trigger.title,
    localeBundles.ja["pageTranslation.action.translateTitlesAndComments"]
  );
  assert.equal(
    status.textContent,
    localeBundles.ja["pageTranslation.result.partial"] +
      localeBundles.ja["pageTranslation.feedback.separator"] +
      localeBundles.ja["localTranslation.error.packRequired"]
  );
  assert.equal(timers.get(feedbackExpiry[0]), feedbackExpiry[1]);
  timers.delete(feedbackExpiry[0]);
  feedbackExpiry[1].fn();
  localeChange("ko");
  await tick();
  assert.equal(status.hidden, true);
  assert.deepEqual(translateCalls, ["titles", "comments", "description"]);
  assert.deepEqual(domRoot.children[0].style, { left: "746px", top: "205px" });
  vm.runInNewContext(floatingSource, sandbox);
  assert.equal(listeners, 1);

  localeChange("en");
  await tick();
  for (const [route, outcomes, expected] of [
    [
      "/results",
      {
        titles: { detected: 0 },
        posts: { applied: 1, failed: 1 },
        channelNames: { applied: 1, failed: 1 },
        channelDescriptions: { applied: 1, failed: 1, errorCode: "LOCAL_TRANSLATION_BUSY" },
        previews: { applied: 1, failed: 1 }
      },
      ["Some content could not be translated", localeBundles.en["localTranslation.error.busy"]]
    ],
    [
      "/playlist?list=test",
      {
        titles: { detected: 1, existing: 1, skipped: 1 },
        playlists: { applied: 1, failed: 1 }
      },
      ["Some content could not be translated"]
    ],
    ["/@test", { playlists: { applied: 2 } }, ["Translation complete"]],
    ["/@test/posts", { posts: { applied: 0, failed: 0 } }, ["Nothing to translate"]],
    ["/post/example", { comments: "error" }, ["Translation failed. Try again."]],
    ["/shorts/fixture0001", { comments: "panel-closed" }, ["Open Shorts comments first"]],
    [
      "/shorts/fixture0001",
      { comments: "panel-closed", description: "existing" },
      ["Translation complete"]
    ],
    [
      "/shorts/fixture0001",
      { description: "waiting" },
      ["Expand the description to translate it automatically"]
    ],
    ["/unknown", { comments: "unsupported" }, ["Translation is unavailable on this page"]],
    ["/unknown", { comments: "empty" }, ["Nothing to translate"]],
    ["/", { titles: { cached: 2 } }, ["Translation complete"]],
    ["/", { titles: { applied: 1, unchanged: 1 } }, ["Translation complete"]],
    ["/", { titles: { unchanged: 2 } }, ["No translation needed"]],
    ["/", { titles: { detected: 0 } }, ["Nothing to translate"]],
    ["/post/example", { comments: "partial" }, ["Some content could not be translated"]],
    ["/shorts/fixture0001", { comments: "cancelled" }, []]
  ]) {
    navigate(route);
    results = outcomes;
    clickFloating();
    await tick();
    assert.equal(status.hidden, expected.length === 0, route);
    if (expected.length) {
      assert.equal(status.textContent, expected.join(", "), route);
    }
  }
  win.emit("ytt-title-diagnostics-exported", {
    detail: { ok: true, count: 9, problemCount: 2 }
  });
  assert.equal(status.textContent, "Title diagnostics JSON exported (9 total, 2 with issues)");
  win.emit("ytt-title-diagnostics-exported", { detail: { ok: false } });
  assert.equal(status.textContent, "No title diagnostics to export");

  // Chrome 本地翻译单语言一键安装精简结构与多语词表完整性断言
  const localProviderHtml = settingsHtml.split('id="localProvider"')[1].split("</details>")[0];
  const localResourcesJs = fs.readFileSync(root + "src/settings/local-resources.js", "utf8");
  for (const id of [
    "localProviderStatus",
    "localResources",
    "openChromeLanguagePacks",
    "chromeLanguagePacksError",
    "localInstalledPills",
    "localUnsupportedNotice",
    "localAddSection",
    "localPackSearch",
    "localPackSearchClear",
    "localPackList",
    "localPackToggleRow",
    "localPackToggle"
  ]) {
    assert.equal(
      localProviderHtml.split('id="' + id + '"').length,
      2,
      `expected single #${id} inside #localProvider`
    );
  }
  assert(
    !/<select\b|type="checkbox"/.test(localProviderHtml),
    "#localProvider must not contain pair selects or manual checkboxes"
  );
  assert(
    !/createElement\(["'](?:select|progress)["']\)|type\s*=\s*["']checkbox["']/.test(
      localResourcesJs
    ) && !/resource-actions|resource-line/.test(localResourcesJs + settingsCss),
    "legacy pair UI controls/classes must be completely removed from local-resources.js and settings.css"
  );
  for (const removedKey of [
    "resources.source",
    "resources.add",
    "resources.check",
    "resources.prepare",
    "resources.all",
    "resources.continue",
    "resources.manual",
    "resources.verified",
    "resources.packs",
    "resources.guide",
    "resources.unknown",
    "resources.back",
    "resources.native"
  ]) {
    assert(
      !Object.hasOwn(zhBundle, removedKey),
      `retired key ${removedKey} should not remain in locale bundles`
    );
  }
  const requiredLocalPackKeys = [
    "localPacks.readyCount",
    "localPacks.checking",
    "localPacks.unavailableSummary",
    "localPacks.installedTitle",
    "localPacks.pivotSubtitle",
    "localPacks.uninstallManage",
    "localPacks.englishBuiltIn",
    "localPacks.addTitle",
    "localPacks.searchPlaceholder",
    "localPacks.clearSearch",
    "localPacks.install",
    "localPacks.downloadingPercent",
    "localPacks.preparing",
    "localPacks.expandAll",
    "localPacks.collapse",
    "localPacks.noMatches",
    "localPacks.allInstalled",
    "localPacks.unsupportedNotice",
    "localPacks.errorGesture",
    "localPacks.errorUnsupported",
    "localPacks.errorFailed"
  ];
  for (const key of requiredLocalPackKeys) {
    for (const lang of localeCodes) {
      const value = localeBundles[lang][key];
      assert(typeof value === "string" && value.trim().length > 0, `missing ${key} in ${lang}`);
    }
  }
  for (const lang of localeCodes) {
    assert(
      !/↗/.test(localeBundles[lang]["localPacks.uninstallManage"]),
      `localPacks.uninstallManage should not contain unicode arrow in ${lang}`
    );
  }
  for (const providerId of ["localProvider", "deepSeekProvider", "geminiProvider"]) {
    const summaryBlock = settingsHtml.split(`id="${providerId}"`)[1].split("</summary>")[0];
    assert(
      summaryBlock.includes('class="provider-chevron"'),
      `#${providerId} summary must include .provider-chevron SVG`
    );
  }
  assert(
    settingsCss.includes(".settings-page .provider-item > summary::-webkit-details-marker") &&
      settingsCss.includes("list-style: none;") &&
      settingsCss.includes(".settings-page .provider-item[open] > summary .provider-chevron"),
    "settings.css must hide native details marker and rotate .provider-chevron under .settings-page"
  );
  const uninstallBtnHtml = localProviderHtml
    .split('id="openChromeLanguagePacks"')[1]
    .split("</button>")[0];
  assert(
    uninstallBtnHtml.includes('class="local-uninstall-icon"') && !uninstallBtnHtml.includes("↗"),
    "#openChromeLanguagePacks must use inline .local-uninstall-icon SVG without unicode arrow"
  );
  assert(
    localResourcesJs.includes("const DEFAULT_VISIBLE_LIMIT = 6;") &&
      localResourcesJs.includes('createElement("bdi")'),
    "local-resources.js must fold at 6 items by default and isolate autonyms with <bdi>"
  );
  assert(
    settingsCss.includes(".settings-page .local-pack-search-clear") &&
      settingsCss.includes(".settings-page .local-pack-toggle-btn") &&
      settingsCss.includes(":root[data-theme=\"dark\"] .settings-page .local-pack-btn"),
    "settings.css must scope search clear, flush toggle, and dark/light install button styles under .settings-page"
  );

  console.log("UI source tests passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
