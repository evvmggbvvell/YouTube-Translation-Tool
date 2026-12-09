import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function testSubtitleFonts({
  origin,
  youtube,
  watch,
  page,
  command,
  attach,
  evaluate,
  until,
  extensionWorld,
  playerPanelWorld,
  restartWorker
}) {
  const rounded = process.env.YTT_ROUNDED_FONT_FIXTURE;
  const wenkai = process.env.YTT_WENKAI_FONT_FIXTURE;
  const custom = process.env.YTT_CUSTOM_FONT_FIXTURE;
  const invalid = process.env.YTT_INVALID_FONT_FIXTURE;
  const screenshots = process.env.YTT_FONT_SCREENSHOT_DIR;
  assert(rounded && wenkai && custom && invalid, "provide four local font fixture paths");
  const url = origin + "/src/settings/settings.html";
  const openSettings = async () => {
    const target = await command("Target.createTarget", { url });
    const session = await attach(target.targetId);
    const read = (expression) => evaluate(session, expression);
    await until(() =>
      read('Boolean(document.querySelector(".ytt-font-segments input:not(:disabled)"))')
    );
    await read("document.querySelector('[data-nav=\"subtitles\"]').click(); true");
    return { session, read };
  };
  const fixtureInput = async (session, selector, file) => {
    const { root } = await command("DOM.getDocument", {}, session);
    const { nodeId } = await command(
      "DOM.querySelector",
      { nodeId: root.nodeId, selector },
      session
    );
    assert(nodeId, selector);
    await command("DOM.setFileInputFiles", { nodeId, files: [file] }, session);
  };
  const dimensions = (session, width, height = 920) =>
    command(
      "Emulation.setDeviceMetricsOverride",
      { width, height, deviceScaleFactor: 1, mobile: false },
      session
    );
  const capture = async (session, name) => {
    if (!screenshots) {
      return;
    }
    await mkdir(screenshots, { recursive: true });
    await evaluate(
      session,
      'document.querySelector(".ytt-font-choice")?.scrollIntoView({ block: "center" }); true'
    );
    await evaluate(
      session,
      "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))"
    );
    const { data } = await command("Page.captureScreenshot", { format: "png" }, session);
    await writeFile(join(screenshots, name + ".png"), Buffer.from(data, "base64"));
  };
  const labelCount = 'document.querySelectorAll(".ytt-font-segments label").length';
  const checked = 'document.querySelector(".ytt-font-segments input:checked")?.value';
  const rowCount =
    'new Set([...document.querySelectorAll(".ytt-font-segments label")].map(label => label.offsetTop)).size';
  const { session, read } = await openSettings();
  await dimensions(session, 1180);
  await until(() => read('!document.getElementById("appearanceSettings").hidden'));
  assert.equal(await read(labelCount), 3);
  assert.equal(await read(checked), "noto");
  await capture(session, "01-default-three");
  await read('document.querySelector("#yttFontManagerToggle").click(); true');
  await capture(session, "02-management");
  await fixtureInput(session, '#ytt-font-manager input[type="file"]', invalid);
  await until(() =>
    read('document.querySelector(".ytt-font-manager-message").textContent.includes("字体格式")')
  );
  assert.equal(await read(labelCount), 3);
  console.log("Font UI defaults and invalid import verified");

  // The local verified release sample exercises the same download, validation and commit code.
  await read(
    'const sampleInput = document.createElement("input"); sampleInput.id = "fontSample"; sampleInput.type = "file"; sampleInput.hidden = true; document.body.append(sampleInput); true'
  );
  await fixtureInput(session, "#fontSample", wenkai);
  await read(`window.originalFontFetch = window.fetch;
    window.downloadMode = "deny";
    chrome.permissions.request = async () => window.downloadMode !== "deny";
    window.fetch = async (url, options) => {
      if (!url.endsWith(".ttf")) return window.originalFontFetch(url, options);
      const dataFile = sampleInput.files[0];
      const expectedUrl = "https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases/download/font-assets-v1/" + dataFile.name;
      if (url !== expectedUrl || options.credentials !== "omit" || options.referrerPolicy !== "no-referrer") {
        throw new Error("Unexpected font resource or request options");
      }
      if (window.downloadMode === "network") throw new Error("Fixture network error");
      if (window.downloadMode === "cancel") {
        options.signal.throwIfAborted();
        await new Promise((_, reject) => options.signal.addEventListener(
          "abort", () => reject(options.signal.reason), { once: true }
        ));
      }
      let data = dataFile;
      if (window.downloadMode === "integrity") {
        data = new Blob([data.slice(0, data.size - 1), new Uint8Array([255])]);
      }
      if (window.downloadMode === "storage") {
        const originalAdd = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (...args) {
          if (this.name === "entries") {
            IDBObjectStore.prototype.add = originalAdd;
            throw new DOMException("Fixture disk full", "QuotaExceededError");
          }
          return originalAdd.apply(this, args);
        };
      }
      const response = new Response(data);
      Object.defineProperty(response, "url", {
        value: "https://release-assets.githubusercontent.com/github-production-release-asset/fixture"
      });
      return response;
    }; true`);
  const download =
    'document.querySelector(".ytt-font-manager-row:nth-child(2) button").click(); true';
  await read(download);
  await until(() =>
    read('document.querySelector(".ytt-font-manager-message").textContent.includes("权限")')
  );
  await read('window.downloadMode = "network"; ' + download);
  await until(() =>
    read('document.querySelector(".ytt-font-manager-message").textContent.includes("下载失败")')
  );
  await read('window.downloadMode = "cancel"; ' + download);
  await until(() => read('Boolean(document.querySelector(".ytt-font-manager-row progress"))'));
  await read('document.querySelector(".ytt-font-manager-row progress + button").click(); true');
  await until(() => read('!document.querySelector(".ytt-font-manager-row progress")'));
  await read('window.downloadMode = "integrity"; ' + download);
  await until(() =>
    read('document.querySelector(".ytt-font-manager-message").textContent.includes("完整性")')
  );
  assert.equal(await read(labelCount), 3);
  await read('window.downloadMode = "storage"; ' + download);
  await until(() =>
    read('document.querySelector(".ytt-font-manager-message").textContent.includes("存储空间")')
  );
  assert.equal(await read(labelCount), 3);
  await read('window.downloadMode = "ok"; ' + download);
  await until(() => read(labelCount + " === 4"));
  assert.equal(await read(checked), "noto");
  await capture(session, "03-wenkai-installed");
  console.log(
    "WenKai fixture download, denial, cancellation, network, integrity and storage recovery verified"
  );
  await fixtureInput(session, '#ytt-font-manager input[type="file"]', wenkai);
  await until(() =>
    read('document.querySelector(".ytt-font-manager-message").textContent.includes("已安装")')
  );
  assert.equal(await read(labelCount), 4);

  await fixtureInput(session, "#fontSample", rounded);
  const downloadRounded =
    'document.querySelector(".ytt-font-manager-row:first-child button").click(); true';
  await read('window.downloadMode = "integrity"; ' + downloadRounded);
  await until(() =>
    read('document.querySelector(".ytt-font-manager-message").textContent.includes("完整性")')
  );
  assert.equal(await read(labelCount), 4);
  assert.equal(await read('YTT.SubtitleFontStore.has("wenkai")'), true);
  await read('window.downloadMode = "ok"; ' + downloadRounded);
  await until(() => read(labelCount + " === 5"));
  assert.equal(await read(rowCount), 1);
  await capture(session, "04-five-rounded-fixture");

  await fixtureInput(session, '#ytt-font-manager input[type="file"]', custom);
  await until(() => read(labelCount + " === 6"));
  const customId = await read("document.querySelector('input[value^=\"custom-\"]').value");
  await read(
    'document.querySelector(".ytt-font-manager-actions button[aria-label=重命名]").click(); true'
  );
  await read(`(() => {
    const form = document.querySelector(".ytt-font-manager form");
    form.querySelector("input").value = "用于测试换行的自定义字幕字体名称 012345678901234567890123456789";
    form.requestSubmit();
    return true;
  })()`);
  await until(() =>
    read(
      "document.querySelector('label[data-ytt-managed-font]:last-child').title.includes(\"用于测试\")"
    )
  );
  assert.equal(await read("document.querySelector('input[value^=\"custom-\"]').value"), customId);
  await dimensions(session, 326);
  await until(() => read(rowCount + " > 1"));
  assert.equal(await read("document.documentElement.scrollWidth <= innerWidth"), true);
  await capture(session, "05-narrow-custom-wrap");
  await dimensions(session, 1180);

  await command("Page.bringToFront", {}, page);
  await command("Page.navigate", { url: youtube + watch }, page);
  const content = await extensionWorld(page);
  await evaluate(
    page,
    `(() => {
    const player = document.createElement("div");
    player.id = "movie_player";
    player.className = "html5-video-player";
    player.style.cssText = "position:relative;width:800px;height:450px;background:#263747;";
    player.innerHTML = '<video width="800" height="450" muted></video><div class="ytp-chrome-bottom"><div class="ytp-right-controls"><button class="ytp-subtitles-button ytp-button" aria-pressed="false">CC</button><button class="ytp-settings-button"></button></div></div>';
    document.querySelector("#primary").prepend(player);
    window.dispatchEvent(new Event("yt-player-updated"));
    return player.querySelector("video").muted;
  })()`
  ).then((muted) => assert.equal(muted, true));
  await until(() => evaluate(page, 'Boolean(document.querySelector("#ytt-player-button"))'));
  await evaluate(page, 'document.querySelector("#ytt-player-button").click(); true');
  const panel = await playerPanelWorld(page, origin);
  await until(() => panel(labelCount + " === 6"));
  await until(() =>
    evaluate(
      page,
      'document.querySelector("#ytt-settings-panel-host")?.checkVisibility({visibilityProperty:true})'
    )
  );

  await panel('document.getElementById("openStylePage").click(); true');
  await until(() => panel('document.querySelector(".panel")?.dataset.view === "style"'));

  assert.equal(
    await panel(
      'Boolean(document.querySelector("#ytt-font-manager, .ytt-font-choice legend button"))'
    ),
    false
  );
  assert.equal(
    await panel(
      "document.querySelector('label[data-ytt-managed-font]:last-child').title.includes(\"用于测试\")"
    ),
    true
  );
  await capture(page, "06-player-chooser");
  await panel("document.querySelector('.ytt-font-segments input[value=\"wenkai\"]').click(); true");
  await until(() => read(checked + ' === "wenkai"'));
  await until(() =>
    content(
      '[...document.fonts].some(face => face.family === "ytt-subtitle-wenkai" && face.status === "loaded")'
    )
  );
  await until(() =>
    evaluate(
      page,
      'document.getElementById("movie_player").style.getPropertyValue("--ytt-cc-family").includes("ytt-subtitle-wenkai")'
    )
  );

  await evaluate(page, 'document.getElementById("ytt-player-button").click(); true');
  await command("DOM.enable", {}, page);
  await command("CSS.enable", {}, page);

  async function renderOverlay(language, caption, id) {
    await content(`(() => {
      globalThis.fontFixtureOverlay?.stop();
      const player = document.getElementById("movie_player");
      const cues = [{ id: "font-fixture", startMs: 0, endMs: 30000, text: "字幕样式，歡迎觀看。" }];
      const overlay = new YTT.SubtitleOverlay({
        player, video: player.querySelector("video"), cues,
        sourceLanguage: "zh", targetLanguage: ${JSON.stringify(language)},
        getTranslation: () => ${JSON.stringify(caption)}, isBilingual: () => true
      });
      globalThis.fontFixtureOverlay = overlay;
      overlay.start();
      overlay.setAppearance({
        ...YTT.SubtitleAppearance.defaults,
        enabled: true, font: ${JSON.stringify(id)}, outline: "thin", box: "medium", positionY: 70
      });
      return true;
    })()`);
    await until(() =>
      evaluate(
        page,
        `document.querySelector(".ytt-subtitle-translation")?.textContent === ${JSON.stringify(caption)}`
      )
    );
    await until(() =>
      content(`[...document.fonts].some(face =>
        face.family === ${JSON.stringify("ytt-subtitle-" + id)} && face.status === "loaded")`)
    );
    const { root } = await command("DOM.getDocument", {}, page);
    const { nodeIds } = await command(
      "DOM.querySelectorAll",
      {
        nodeId: root.nodeId,
        selector: ".ytt-subtitle-original, .ytt-subtitle-translation"
      },
      page
    );
    assert.equal(nodeIds.length, 2);
    return Promise.all(
      nodeIds.map(async (nodeId) => {
        const { fonts } = await command("CSS.getPlatformFontsForNode", { nodeId }, page);
        return fonts;
      })
    );
  }

  for (const [language, caption] of [
    ["en", "English captions 123!"],
    ["ja", "日本語の字幕、カタカナ。"],
    ["ko", "한국어 자막을 확인합니다."]
  ]) {
    const used = await renderOverlay(language, caption, "wenkai");
    for (const fonts of used) {
      assert(
        fonts.some((font) => font.isCustomFont && /WenKai/i.test(font.postScriptName)),
        JSON.stringify(fonts)
      );
    }
    await capture(page, "07-bilingual-wenkai-" + language);
  }
  await read(`document.querySelector('input[value="rounded"]').click();
    document.getElementById("yttLivePreviewToggle").click(); true`);
  await until(() => read(checked + ' === "rounded"'));
  await until(() =>
    read(`document.querySelector("#yttLivePreview span")?.style.fontFamily
      .includes("ytt-subtitle-rounded")`)
  );
  const [roundedGlyphs] = await renderOverlay("en", "Rounded subtitle fixture", "rounded");
  assert(
    roundedGlyphs.some(
      (font) => font.isCustomFont && font.postScriptName === "Resource-Han-Rounded-SC-Regular"
    )
  );

  await read(
    `document.querySelector(${JSON.stringify('input[value="' + customId + '"]')}).click(); true`
  );
  await until(() =>
    content(
      `[...document.fonts].some(face => face.family === ${JSON.stringify("ytt-subtitle-" + customId)} && face.status === "loaded")`
    )
  );
  const [originalFonts, englishFonts] = await renderOverlay(
    "en",
    "English captions 123!",
    customId
  );
  assert(
    originalFonts.some((font) => !font.isCustomFont && font.glyphCount > 0),
    JSON.stringify(originalFonts)
  );
  assert(
    englishFonts.some((font) => font.isCustomFont && font.glyphCount > 0),
    JSON.stringify(englishFonts)
  );
  await read("document.querySelector('input[value=wenkai]').click(); true");
  await until(() => read(checked + ' === "wenkai"'));
  assert.equal(
    await read(
      'chrome.runtime.sendMessage({type:"TRANSLATION_CACHE_CLEAR"}).then(result => result.ok)'
    ),
    true
  );
  assert.equal(await read(labelCount), 6);
  await command("Page.reload", {}, session);
  await until(() => read(labelCount + " === 6"));
  await until(() => read(checked + ' === "wenkai"'));

  const restarted = await restartWorker();
  assert.equal(
    await evaluate(restarted, "YTT.SubtitleFontStore.list().then(items => items.length)"),
    3
  );
  const offline = await openSettings();
  await command("Network.enable", {}, offline.session);
  await command(
    "Network.emulateNetworkConditions",
    { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
    offline.session
  );
  await until(() => offline.read(checked + ' === "wenkai"'));
  await offline.read('document.querySelector("#yttFontManagerToggle").click(); true');
  await offline.read(
    'document.querySelector(".ytt-font-manager-row:nth-child(2) button").click(); true'
  );
  await until(() => offline.read(checked + ' === "noto"'));
  await until(() => offline.read(labelCount + " === 5"));
  assert.equal(
    await offline.read('YTT.SubtitleFontStore.blob("wenkai").then(value => value == null)'),
    true
  );
  console.log(
    "Font chooser sync, Chromium glyph selection, restart, offline persistence, cache isolation and active deletion verified"
  );
}

export async function testPhase4FontManagement({
  origin,
  youtube,
  watch,
  page,
  worker,
  command,
  attach,
  evaluate,
  until,
  playerPanelWorld
}) {
  const fixturePath = process.env.YTT_CUSTOM_FONT_FIXTURE;
  const invalidPath = process.env.YTT_INVALID_FONT_FIXTURE;
  assert(fixturePath && invalidPath, "provide local valid and invalid import fixtures");
  const readWorker = (expression) => evaluate(worker, expression);
  await readWorker(`chrome.storage.local.set({ uiLanguage: "zh-CN", enabled: false,
    subtitleAppearance: { enabled: true, font: "noto" } })`);
  const { targetId } = await command("Target.createTarget", {
    url: origin + "/src/settings/settings.html"
  });
  const settings = await attach(targetId);
  const read = (expression) => evaluate(settings, expression);
  const click = (selector) =>
    read(`document.querySelector(${JSON.stringify(selector)}).click(); true`);
  const choose = "#yttFontManagerToggle";
  const checked = 'document.querySelector(".ytt-font-segments input:checked")?.value';
  const sample = 'document.querySelector("#yttLivePreview span")';
  const download = ".ytt-font-manager-list:first-of-type .ytt-font-manager-row:nth-child(2) button";
  const setFile = async (path, selector = '#ytt-font-manager input[type="file"]') => {
    const { root } = await command("DOM.getDocument", {}, settings);
    const { nodeId } = await command(
      "DOM.querySelector",
      { nodeId: root.nodeId, selector },
      settings
    );
    assert(nodeId, selector);
    await command("DOM.setFileInputFiles", { nodeId, files: [path] }, settings);
  };
  try {
    await until(() =>
      read(`${checked} === "noto"`)
    );
    await read(`globalThis.fontFetches = 0;
      globalThis.allowDownload = false;
      globalThis.downloadMode = "fail";
      chrome.permissions.request = async () => allowDownload;
      window.fetch = async (_url, { signal }) => {
        fontFetches++;
        if (downloadMode === "hold") {
          await new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
        }
        throw new Error("Fixture font download failed");
      }; true`);
    await click('[data-nav="subtitles"]');
    await click(choose);
    assert.equal(await read("fontFetches"), 0);
    assert.equal(
      await read(`document.querySelector("${choose}").getAttribute("aria-expanded")`),
      "true"
    );
    const manager = "document.getElementById('ytt-font-manager')";
    const status = `${manager}.querySelector('[role=status]').textContent`;
    assert.deepEqual(await read(`[...${manager}.querySelectorAll("h3")].map(h => h.textContent)`), [
      "官方字体",
      "自定义字体"
    ]);
    assert.equal(
      await read(`${manager}.querySelectorAll(".ytt-font-manager-row button").length`),
      2
    );
    await click(download);
    await until(() => read(`${status}.includes("未获得下载权限")`));
    await read("allowDownload = true; true");
    await click(download);
    await until(() => read(`${status}.includes("下载失败")`));
    await read('downloadMode = "hold"; true');
    await click(download);
    await until(() => read(`Boolean(${manager}.querySelector("[aria-label=下载进度]"))`));
    await click(download);
    await until(() => read(`!${manager}.querySelector("[aria-label=下载进度]")`));

    await setFile(invalidPath);
    await until(() => read(`${status}.includes("字体格式")`));
    await setFile(fixturePath);
    const custom = await until(() =>
      read('document.querySelector("input[value^=custom-]")?.value')
    );
    await click('button[aria-label="重命名"]');
    const name = "<em>Phase 4 fixture font</em>";
    await read(`const form = ${manager}.querySelector("form");
      form.querySelector("input").value = ${JSON.stringify(name)};
      form.requestSubmit(); true`);
    await until(() => read(`${manager}.textContent.includes(${JSON.stringify(name)})`));
    assert.equal(await read(`!${manager}.querySelector("em")`), true);
    await click("#yttLivePreviewToggle");
    await click(`input[value="${custom}"]`);
    await until(() => read(`${sample}.style.fontFamily.includes(${JSON.stringify(custom)})`));

    // Reuse the local font bytes as the official-family rendering fixture.
    await read(`const fixture = document.createElement("input");
      fixture.type = "file";
      fixture.hidden = true;
      fixture.id = "officialFontFixture";
      document.body.append(fixture); true`);
    await setFile(fixturePath, "#officialFontFixture");
    const other = "custom-" + "b".repeat(64);
    await read(`(async () => {
      const bytes = document.getElementById("officialFontFixture").files[0];
      const { id, filename, format, sha } = YTT.SubtitleFonts.official[1];
      await YTT.SubtitleFontStore.install({ id, filename, format, sha, size: bytes.size, name: null }, bytes, []);
      await YTT.SubtitleFontStore.install({
        id: ${JSON.stringify(other)}, filename: "other.ttf", format, sha: "b".repeat(64),
        size: bytes.size, name: "Other fixture font"
      }, bytes, []);
      await YTT.SubtitleFonts.announce();
    })()`);
    await until(() => read('Boolean(document.querySelector("input[value=wenkai]"))'));
    await click("input[value=wenkai]");
    await until(() => read(`${sample}.style.fontFamily.includes("ytt-subtitle-wenkai")`));
    await click(download);
    await until(() => read(`${checked} === "noto"`));
    assert.equal(await read('document.getElementById("resetSettingsDialog").open'), false);
    await click(`input[value="${custom}"]`);

    await command("Page.navigate", { url: youtube + watch }, page);
    await until(() => evaluate(page, '!!document.querySelector("#primary")'));
    await evaluate(
      page,
      `(() => {
      const player = document.createElement("div");
      player.id = "movie_player";
      player.style.cssText = "position:relative;width:800px;height:450px;background:#000";
      player.innerHTML = '<video width="800" height="450" muted></video><div class="ytp-chrome-bottom"><div class="ytp-right-controls"><button class="ytp-subtitles-button ytp-button" aria-pressed="false">CC</button><button class="ytp-settings-button"></button></div></div>';
      document.querySelector("#primary").prepend(player);
      window.dispatchEvent(new Event("yt-player-updated"));
      return true;
    })()`
    );
    await until(() =>
      evaluate(
        page,
        '!!document.querySelector("#ytt-player-button") && document.querySelector("#movie_player video").muted'
      )
    );
    await command("Page.bringToFront", {}, page);
    await evaluate(page, 'document.getElementById("ytt-player-button").click(); true');
    const panel = await playerPanelWorld(page, origin);
    await until(() =>
      evaluate(
        page,
        'document.getElementById("ytt-settings-panel-host")?.checkVisibility({visibilityProperty:true})'
      )
    );
    await panel('document.getElementById("openStylePage").click(); true');
    await until(() => panel(`${checked} === ${JSON.stringify(custom)}`));
    assert.equal(
      await panel('document.querySelector("#yttFontManagerToggle, #yttLivePreview")'),
      null
    );

    await command("Page.bringToFront", {}, settings);
    const deletion = `(() => {
      const row = [...${manager}.querySelectorAll(".ytt-font-manager-row")]
        .find(row => row.textContent.includes(${JSON.stringify(name)}));
      row.querySelector('[aria-label="删除"]').click();
      return document.getElementById("resetSettingsDescription").textContent;
    })()`;
    assert.match(await read(deletion), /<em>Phase 4 fixture font<\/em>/);
    assert.equal(await read('document.querySelector("#resetSettingsDescription em")'), null);
    await click("#cancelResetSettings");
    await read(deletion);
    await command(
      "Input.dispatchKeyEvent",
      { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
      settings
    );
    await command(
      "Input.dispatchKeyEvent",
      { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
      settings
    );
    await until(() => read('!document.getElementById("resetSettingsDialog").open'));
    assert.equal(await readWorker(`YTT.SubtitleFontStore.has(${JSON.stringify(custom)})`), true);
    await read(`globalThis.deletionCalls = 0;
      globalThis.failDelete = true;
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message) => {
        if (message.type === YTT.Messages.DELETE_SUBTITLE_FONT) {
          deletionCalls++;
          if (failDelete) return Promise.resolve({ ok: false });
        }
        return send(message);
      }; true`);
    await read(deletion);
    await click("#confirmResetSettings");
    await until(() => read(`${status}.includes("字体操作失败")`));
    assert.equal(await readWorker(`YTT.SubtitleFontStore.has(${JSON.stringify(custom)})`), true);
    await read("failDelete = false; true");
    await read(deletion);
    await read(
      'const confirm = document.getElementById("confirmResetSettings"); confirm.click(); confirm.click(); true'
    );
    await until(() => read('!document.getElementById("resetSettingsDialog").open'));
    assert.equal(await read("deletionCalls"), 2);
    await until(() =>
      read(`${checked} === "noto" && !${sample}.style.fontFamily.includes("ytt-subtitle-")`)
    );
    await until(() => panel(`${checked} === "noto"`));
    assert.equal(await readWorker(`YTT.SubtitleFontStore.has(${JSON.stringify(other)})`), true);

    for (const [width, language, theme] of [
      [460, "en", "dark"],
      [650, "ja", "light"],
      [800, "ko", "dark"],
      [1280, "zh-CN", "light"]
    ]) {
      await dimensionsForSettings(width, language, theme);
      assert.equal(
        await read(`(() => {
        const region = ${manager};
        return region.scrollWidth <= region.clientWidth + 1 &&
          region.querySelector("h3").textContent === YTT.UILanguage.text("官方字体");
      })()`),
        true
      );
    }
    await click('[data-nav="data"]');
    await until(() => read('document.getElementById("openResetSettings")?.disabled === false'));
    await click("#openResetSettings");
    await click("#confirmResetSettings");
    await until(() => read('!document.getElementById("resetSettingsDialog").open'));
    assert.equal(await readWorker(`YTT.SubtitleFontStore.has(${JSON.stringify(other)})`), true);
    assert.equal(await readWorker("subtitlePreviewNetworkRequests"), 0);

    console.log(
      "Phase 4 fonts: hierarchy, mocked download feedback, import, rename, delete confirmation, preview/player fallback, and reset passed"
    );
  } finally {
    await command("Target.closeTarget", { targetId });
  }

  async function dimensionsForSettings(width, language, theme) {
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width, height: 800, deviceScaleFactor: 1, mobile: false },
      settings
    );
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: theme }] },
      settings
    );
    await readWorker(
      `chrome.storage.local.set({ uiLanguage: "${language}", settingsWideLayout: ${width > 800} })`
    );
    await until(() =>
      read(
        `document.documentElement.lang === "${language}" && document.documentElement.dataset.theme === "${theme}"`
      )
    );
  }
}
