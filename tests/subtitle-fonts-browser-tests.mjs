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
  await read('document.getElementById("customAppearance").click(); true');
  await until(() => read('!document.getElementById("appearanceSettings").hidden'));
  assert.equal(await read(labelCount), 3);
  assert.equal(await read(checked), "noto");
  await capture(session, "01-default-three");
  await read('document.querySelector(".ytt-font-choice legend button").click(); true');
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
      if (!url.includes("LXGWWenKai-Regular.ttf")) return window.originalFontFetch(url, options);
      if (window.downloadMode === "network") throw new Error("Fixture network error");
      if (window.downloadMode === "cancel") await new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true }));
      let data = sampleInput.files[0];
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
      Object.defineProperty(response, "url", { value: url });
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
  await until(() => read('Boolean(document.querySelector(".ytt-font-manager progress"))'));
  await read('document.querySelector(".ytt-font-manager-row:nth-child(2) button").click(); true');
  await until(() => read('!document.querySelector(".ytt-font-manager progress")'));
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

  // Only the screenshot fixture registers Rounded as installed. Production has no download URL.
  await fixtureInput(session, "#fontSample", rounded);
  await read(`(async () => {
    const { id, filename, format, sha, size } = YTT.SubtitleFonts.official[0];
    await YTT.SubtitleFontStore.install({ id, filename, format, sha, size, name: null }, sampleInput.files[0], []);
    await YTT.SubtitleFonts.announce();
    return true;
  })()`);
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
  await offline.read('document.querySelector(".ytt-font-choice legend button").click(); true');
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
