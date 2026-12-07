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
  "switchToLegacySettings",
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
assert(
  settings.includes(
    "initializeSubtitlePanel({\n      root: subtitleMount,\n      settingsPage: true,\n      showSettingsError: showError,\n      confirmCustomFontRemoval\n    })"
  )
);
assert(settings.includes("YTT.Messages.SAVE_API_KEY"));
assert(settings.includes("YTT.Messages.DELETE_API_KEY"));
assert(settings.includes("YTT.Messages.TEST_API_CONNECTION"));
assert(settings.includes("YTT.Messages.RESET_PAGE_TRANSLATION_BUTTON_POSITION"));
assert(settings.includes("YTT.Messages.GET_DIAGNOSTIC_LOGS"));
assert(settings.includes("YTT.Messages.CLEAR_DIAGNOSTIC_LOGS"));
assert(settings.includes("chrome.runtime.getManifest()"));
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
    !/font-weight:\s*(?:450|550|600|650|700)/.test(settingsCss) &&
    !settingsCss.includes("#2458bc") &&
    !settingsCss.includes("#a5c6ff")
);
assert(
  settingsHtml.indexOf('<h2 class="group-title">标题与简介</h2>') <
    settingsHtml.indexOf('<h2 class="group-title">评论翻译</h2>') &&
    settingsHtml.indexOf('<h2 class="group-title">评论翻译</h2>') <
      settingsHtml.indexOf('<h2 class="group-title">直播与回放</h2>') &&
    settingsHtml.indexOf('<h2 class="group-title">直播与回放</h2>') <
      settingsHtml.indexOf('<h2 class="group-title">社区帖子</h2>') &&
    settingsHtml.indexOf('<h2 class="group-title">社区帖子</h2>') <
      settingsHtml.indexOf('<h2 class="group-title">发送翻译</h2>')
);
assert((settingsHtml.match(/class="nav-icon"/g) || []).length === 7);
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
  "customAppearance",
  "appearanceSettings"
].forEach(function (id) {
  assert(panelHtml.includes('id="' + id + '"'), id);
});
assert(panelHtml.indexOf('class="actions"') < panelHtml.indexOf('id="customAppearance"'));
assert(panelHtml.indexOf('id="exportOriginal"') < panelHtml.indexOf('id="positionHeading"'));
assert(panelHtml.indexOf('id="positionHeading"') < panelHtml.indexOf('id="customAppearance"'));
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
    !settingsHtml.includes('name="scene"')
);
assert(
  legacyHtml.includes('id="subtitlePreviewTemplate"') && legacyHtml.includes('name="scene"')
);
assert(
  panel.includes("elements.retrySession.addEventListener") &&
    panel.includes("RETRY_CURRENT_SESSION")
);
assert(
  panel.includes("elements.exportOriginal.addEventListener") &&
    panel.includes("EXPORT_ORIGINAL_SUBTITLES")
);
assert(
  panel.includes("elements.exportTranslated.addEventListener") &&
    panel.includes("EXPORT_TRANSLATED_SUBTITLES")
);
assert(/value\.currentCoverageEndMs > 0 &&\s+value\.captionsAvailable/.test(panel));
assert(/\[data-theme="dark"\]/.test(panelCss) && /overflow-y:\s*auto/.test(panelCss));
assert(panelHtml.includes('id="stylePanelView" class="panel-view" hidden'));
assert(panelHtml.includes('id="positionPanelView" class="panel-view" hidden'));
assert(
  settings.includes("[data-player-only]") &&
    legacyJs.includes('source.querySelectorAll("[data-player-only]")')
);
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
    settingsHtml.includes('id="clearExternalTranslationCache"') &&
    settingsHtml.includes('id="deleteAllExternalSubtitles"') &&
    settingsHtml.includes("清除翻译缓存不会删除已导入的外部字幕文件。")
);
const controlsJs = fs.readFileSync(root + "src/content/youtube-player-controls.js", "utf8");
assert(
  controlsJs.includes('btn.className = "ytp-button ytt-external-captions-button"') &&
    controlsJs.includes("ytt-ext-sub-mask")
);
const uiLanguage = fs.readFileSync(root + "src/shared/ui-language.js", "utf8");
assert(
  uiLanguage.includes("字幕来源") &&
    uiLanguage.includes("无可用字幕") &&
    uiLanguage.includes("外部字幕") &&
    !uiLanguage.includes("源语言:") &&
    !uiLanguage.includes("未知（请选择）") &&
    uiLanguage.includes("内嵌字幕识别") &&
    uiLanguage.includes("语音识别字幕") &&
    uiLanguage.includes("未来开发")
);

// 新版设置页 5.5 阶段：信息按钮、浮动气泡与侧边栏关于图标静态边界
assert(
  settingsHtml.includes('id="infoPopover"') &&
    settingsHtml.includes('id="pageInfoButton"') &&
    settingsHtml.includes('data-page-info-target="subtitlesPageDescription"')
);
assert(
  /data-nav="about"[\s\S]*?M9\.8 10\.2H12V16\.5M9\.5 16\.5H14\.5/.test(settingsHtml) &&
    /data-nav="content"[\s\S]*?M4 6h16M4 10h10M4 14h16M4 18h10/.test(settingsHtml)
);
const migratedInfoTargets = [
  "settingsWideLayoutDescription",
  "autoDimDescription",
  "resetButtonPositionDescription",
  "homeShortsDescription",
  "guideShortsDescription",
  "globalModelDescription",
  "globalTargetDescription",
  "modelAssignmentDescription",
  "composerModelDescription",
  "liveChatReceiveModelHint",
  "chromeLanguagePacksDescription",
  "geminiTestHint",
  "subtitlesPageDescription",
  "descriptionTranslationHint",
  "liveChatGroupDescription",
  "liveChatTranslateDescription",
  "liveChatAutoIntervalDescription",
  "composerGroupDescription",
  "composerCustomPromptDescription",
  "cacheEnabledDescription",
  "cacheTypes",
  "cacheCategoryGroupDescription",
  "cacheStrategyLruDescription",
  "cacheStrategyFifoDescription",
  "externalSubtitleGroupDescription",
  "clearExternalDescription",
  "deleteExternalDescription",
  "developerToolsDescription",
  "diagnosticLogsGroupDescription",
  "resetSettingsDescriptionHint"
];
migratedInfoTargets.forEach((targetId) => {
  assert(
    settingsHtml.includes('data-info-target="' + targetId + '"') ||
      settingsHtml.includes('data-page-info-target="' + targetId + '"'),
    "missing info button target: " + targetId
  );
  assert(
    new RegExp('id="' + targetId + '"[^>]*\\bhidden\\b').test(settingsHtml),
    "migrated description should be hidden by default: " + targetId
  );
});
assert(!/<label\b[^>]*>(?:(?!<\/label\b).)*class="info-btn"/s.test(settingsHtml));
assert(
  settingsHtml.includes('id="geminiPrivacyHint"') &&
    !/id="geminiPrivacyHint"[^>]*\bhidden\b/.test(settingsHtml) &&
    settingsHtml.includes('id="cacheTypesStatus"') &&
    !/id="cacheTypesStatus"[^>]*\bhidden\b/.test(settingsHtml)
);
assert(
  settings.includes("tokenSavingDescription") &&
    settings.includes("function openInfoPopover") &&
    settings.includes("function closeInfoPopover")
);
console.log("UI source tests passed");
