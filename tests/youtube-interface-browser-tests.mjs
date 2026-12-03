import assert from "node:assert/strict";

const fullGuide = `<ytd-guide-renderer>
  <ytd-guide-entry-renderer id="full-home"><a id="endpoint" href="/">Home</a></ytd-guide-entry-renderer>
  <ytd-guide-entry-renderer id="full-shorts"><a id="endpoint" role="link">Shorts</a></ytd-guide-entry-renderer>
  <ytd-guide-entry-renderer id="full-label-only"><a id="endpoint" href="/feed/history">Shorts</a></ytd-guide-entry-renderer>
</ytd-guide-renderer>`;
const shortEndpoint = {
  serviceEndpoint: {
    commandMetadata: { webCommandMetadata: { url: "/shorts/" } },
    reelWatchEndpoint: {}
  }
};
const shortsShelf = "<ytd-rich-shelf-renderer is-shorts>Shorts shelf</ytd-rich-shelf-renderer>";
const standalone = (id) => `<ytd-rich-item-renderer id="${id}"><div id="content">
  <ytm-shorts-lockup-view-model-v2><a href="/shorts/fixture0002">Short</a></ytm-shorts-lockup-view-model-v2>
</div></ytd-rich-item-renderer>`;

export const youtubeInterfaceFixture = `<style>
  ytd-rich-section-renderer, ytd-rich-shelf-renderer, ytd-guide-renderer,
  ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer { display: block; }
</style>
${fullGuide}
<ytd-mini-guide-renderer>
  <ytd-mini-guide-entry-renderer id="mini-home"><a id="endpoint" href="/">Home</a></ytd-mini-guide-entry-renderer>
  <ytd-mini-guide-entry-renderer id="mini-shorts"><a id="endpoint" href="/shorts/">Shorts</a></ytd-mini-guide-entry-renderer>
</ytd-mini-guide-renderer>
<a id="ordinary-shorts-link" href="/shorts/fixture0002">Watch a Short directly</a>
<ytd-browse page-subtype="home"><ytd-rich-grid-renderer>
  <ytd-rich-section-renderer id="shelf"><div id="content">${shortsShelf}</div></ytd-rich-section-renderer>
  ${standalone("short-card")}
  <ytd-rich-item-renderer id="legacy-short"><div id="content"><ytd-rich-grid-media>
    <a id="video-title" href="/shorts/fixture0003">Legacy Short</a>
  </ytd-rich-grid-media></div></ytd-rich-item-renderer>
  <ytd-rich-item-renderer id="normal-card"><div id="content"><ytd-rich-grid-media>
    <a id="video-title" href="/watch?v=fixture0001">Ordinary video</a>
    <a href="/shorts/fixture0002">Related link</a>
  </ytd-rich-grid-media></div></ytd-rich-item-renderer>
  <ytd-rich-section-renderer id="mix"><div id="content">${shortsShelf}<div>Other recommendation</div></div></ytd-rich-section-renderer>
  <div style="height:1300px"></div>
  <div id="continuation"></div>
</ytd-rich-grid-renderer></ytd-browse>
<script>
  document.getElementById("full-shorts").data = ${JSON.stringify(shortEndpoint)};
  window.originalShortNodes = ["shelf", "short-card", "legacy-short", "full-shorts", "mini-shorts"].map((id) => document.getElementById(id));
</script>`;

const homeIds = ["shelf", "short-card", "legacy-short"];
const guideIds = ["full-shorts", "mini-shorts"];
const keptIds = [
  "normal-card",
  "mix",
  "full-home",
  "full-label-only",
  "mini-home",
  "ordinary-shorts-link"
];
const switches = ["hideYouTubeHomeShorts", "hideYouTubeGuideShorts"];
const hidden = (read, ids) =>
  read(`${JSON.stringify(ids)}.map((id) => {
    const node = document.getElementById(id);
    return node && getComputedStyle(node).display === "none";
  })`);
const textIds = [
  "homeShortsLabel",
  "homeShortsDescription",
  "guideShortsLabel",
  "guideShortsDescription"
];
const texts = (options) =>
  options(`[
    document.querySelector(".section-group:has(#hideYouTubeHomeShorts) .group-title").textContent.trim(),
    ...${JSON.stringify(textIds)}.map((id) => document.getElementById(id).textContent.trim())
  ]`);

export async function testYouTubeInterface({
  read,
  mirror,
  isolated,
  options,
  until,
  captureMenu
}) {
  await testYouTubeSettingsMenu({ read, until, captureMenu });
  const check = async (page, ids, value) =>
    until(async () => (await hidden(page, ids)).every((item) => item === value));
  const toggle = (key) => options(`document.getElementById(${JSON.stringify(key)}).click(); true`);
  const navigate = (path) =>
    read(`history.pushState({}, "", ${JSON.stringify(path)});
      window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  const readSwitches = () =>
    options(`${JSON.stringify(switches)}.map((id) => {
    const input = document.getElementById(id);
    return [input.disabled, input.checked];
  })`);

  await until(async () => (await readSwitches()).every(([disabled]) => !disabled));
  assert.deepEqual(await readSwitches(), [
    [false, false],
    [false, false]
  ]);
  const localized = [];
  for (const language of ["zh-CN", "en", "ja", "ko"]) {
    await options(`(() => {
      const control = document.getElementById("uiLanguage");
      control.value = ${JSON.stringify(language)};
      control.dispatchEvent(new Event("change"));
      return true;
    })()`);
    await until(() => options(`document.documentElement.lang === ${JSON.stringify(language)}`));
    localized.push(await texts(options));
  }
  for (let index = 0; index < localized[0].length; index++) {
    assert.equal(new Set(localized.map((group) => group[index])).size, 4, textIds[index]);
  }
  await options(`document.getElementById("uiLanguage").value = "zh-CN";
    document.getElementById("uiLanguage").dispatchEvent(new Event("change")); true`);
  await until(() => options('document.documentElement.lang === "zh-CN"'));
  await check(read, [...homeIds, ...guideIds, ...keptIds], false);

  await toggle(switches[0]);
  for (const page of [read, mirror]) {
    await check(page, homeIds, true);
    assert.deepEqual(await hidden(page, guideIds), [false, false]);
  }
  const detected = await isolated("YTT.TitleDetector.detect().map((item) => item.originalText)");
  assert.deepEqual(detected, ["Ordinary video"]);
  assert.equal(
    await read('getComputedStyle(document.querySelector("#mix ytd-rich-shelf-renderer")).display'),
    "none"
  );
  await read(`window.addEventListener("scroll", () => {
    document.getElementById("continuation").innerHTML = ${JSON.stringify(standalone("late"))};
  }, { once: true });
  window.scrollTo(0, document.body.scrollHeight); true`);
  await check(read, ["late"], true);

  await toggle(switches[1]);
  for (const page of [read, mirror]) {
    await check(page, guideIds, true);
    await check(page, keptIds, false);
  }
  for (const path of [
    "/watch?v=fixture0001",
    "/channel/UCfixture/shorts",
    "/results?q=shorts",
    "/shorts/fixture0002"
  ]) {
    await navigate(path);
    await check(read, homeIds, false);
    await check(read, guideIds, true);
  }
  await navigate("/");
  await check(read, [...homeIds, "late"], true);

  await toggle(switches[0]);
  await check(read, [...homeIds, "late"], false);
  await check(mirror, homeIds, false);
  await check(read, guideIds, true);
  await toggle(switches[1]);
  await check(read, guideIds, false);
  await check(mirror, guideIds, false);
  assert.equal(
    await read(
      "window.originalShortNodes.every((node) => node === document.getElementById(node.id))"
    ),
    true
  );

  await toggle(switches[0]);
  await toggle(switches[1]);
  await check(read, [...homeIds, ...guideIds], true);
  await read(`document.querySelector("ytd-guide-renderer").outerHTML = ${JSON.stringify(fullGuide)};
    document.getElementById("full-shorts").data = ${JSON.stringify(shortEndpoint)};
    true`);
  await check(read, ["full-shorts"], true);
  await read(
    `document.getElementById("full-shorts").querySelector("a").setAttribute("href", "/feed/history"); true`
  );
  await check(read, ["full-shorts"], false);
  await read(
    `document.getElementById("full-shorts").querySelector("a").removeAttribute("href"); true`
  );
  await check(read, ["full-shorts"], true);

  await read(
    'window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })); true'
  );
  await check(read, [...homeIds, ...guideIds], false);
  await read(
    'window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); true'
  );
  await check(read, [...homeIds, ...guideIds], true);
  console.log(
    "YouTube Shorts fixture: two tabs, four languages, isolation, navigation, remount, recovery, settings menu expansion, and title detection passed"
  );
}

async function testSettingsMenuFade(read) {
  const frames = await read(`new Promise((resolve) => {
    const player = document.getElementById("movie_player");
    const oldMenu = player.querySelector(".ytp-settings-menu");
    const menu = oldMenu.cloneNode(true);
    const samples = [];
    player.style.height = "461px";
    menu.removeAttribute("data-ytt-settings-menu");
    menu.removeAttribute("data-ytt-settings-scroll");
    menu.removeAttribute("data-ytt-settings-root");
    menu.querySelectorAll("[data-ytt-settings-panel]").forEach((panel) => panel.removeAttribute("data-ytt-settings-panel"));
    const list = menu.querySelector(".ytp-panel-menu");
    while (list.children.length > 8) { list.lastElementChild.remove(); }
    list.style.padding = "8px 0";
    for (const row of list.children) { row.style.height = "48px"; }
    menu.setAttribute("style", "display:none;width:367px;height:330px;opacity:0;transition:opacity .1s linear");
    menu.setAttribute("aria-hidden", "true");
    oldMenu.replaceWith(menu);
    requestAnimationFrame(() => {
      const start = performance.now();
      menu.style.display = "block";
      menu.getBoundingClientRect();
      requestAnimationFrame(() => { menu.style.opacity = "1"; });
      // Reproduce a semantic update at the observed scale while all eight rows stay laid out.
      setTimeout(() => menu.style.setProperty("--fixture-during-fade", "1"), 65);
      setTimeout(() => menu.removeAttribute("aria-hidden"), 117);
      setTimeout(() => {
        menu.setAttribute("aria-hidden", "true");
        menu.style.opacity = "0";
        menu.style.height = "330px";
      }, 245);
      function sample() {
        const time = Math.round(performance.now() - start);
        const style = getComputedStyle(menu);
        const box = menu.getBoundingClientRect();
        samples.push({ time, width: box.width, height: box.height, opacity: Number(style.opacity),
          clipped: style.clipPath !== "none", prepared: Boolean(menu.style.getPropertyValue("--ytt-settings-menu-height")),
          rows: list.children.length, content: list.scrollHeight });
        if (time < 380) {
          requestAnimationFrame(sample);
        } else {
          menu.replaceWith(oldMenu);
          player.style.height = "600px";
          resolve(samples);
        }
      }
      requestAnimationFrame(sample);
    });
  })`);
  console.log("Native opacity transition frames:", JSON.stringify(frames));
  const visible = frames.filter(({ opacity, clipped }) => opacity > 0 && !clipped);
  assert.ok(visible.length >= 4);
  assert.ok(frames.every(({ rows }) => rows === 8));
  assert.ok(visible.every(({ width, height }) => width === 360 && height === 397));
  assert.ok(
    frames.some(({ opacity, prepared, content }) => opacity === 0 && prepared && content === 400)
  );
  const opening = frames.filter(({ time }) => time < 245);
  assert.ok(visible[0].time < 100 && opening.at(-1).opacity === 1);
  assert.ok(opening.every(({ clipped }) => !clipped));
  assert.ok(
    opening.every(({ opacity }, index) => index === 0 || opacity >= opening[index - 1].opacity)
  );
  assert.equal(frames.at(-1).opacity, 0);
  assert.equal(frames.at(-1).prepared, false);
}

async function testYouTubeSettingsMenu({ read, until, captureMenu }) {
  await read(`(() => {
    const style = document.createElement("style");
    style.id = "ytt-test-player-style";
    style.textContent = \`
      #movie_player { position: relative; width: 960px; height: 600px; overflow: hidden; background: #000; }
      #movie_player .ytp-chrome-bottom { position: absolute; left: 0; right: 0; bottom: 0; height: 48px; }
      #movie_player .ytp-popup.ytp-settings-menu { position: absolute; right: 12px; bottom: 52px; width: 251px; background: rgba(28, 28, 28, 0.95); color: #eee; }
      #movie_player .ytp-panel { width: 100%; }
      #movie_player .ytp-panel-header { height: 48px; line-height: 48px; padding: 0 12px; box-sizing: border-box; background: transparent; }
      #movie_player .ytp-panel-options { text-decoration: underline; }
      #movie_player .ytp-panel-menu { display: table; width: 100%; padding: 8px 0; box-sizing: border-box; }
      #movie_player .ytp-menuitem { display: table-row; height: 40px; line-height: 40px; margin: 0 6px; font-size: 13px; box-sizing: border-box; }
      #movie_player .ytp-menuitem-icon,
      #movie_player .ytp-menuitem-label,
      #movie_player .ytp-menuitem-content { display: table-cell; padding: 0 8px; vertical-align: middle; }
      #movie_player .ytp-panel-menu:has(.ytp-test-native-summary) { max-width: 251px; }
      #movie_player .ytp-test-native-summary .ytp-menuitem-content {
        width: 78px; max-width: 78px; overflow: hidden; white-space: nowrap;
        text-overflow: ellipsis; text-align: right;
      }
      #movie_player .ytp-test-native-summary[aria-haspopup="true"] .ytp-menuitem-content {
        padding-right: 28px; background: linear-gradient(currentColor, currentColor) no-repeat right 9px center / 12px 2px;
      }
      #movie_player .ytp-test-native-summary .ytp-menuitem-content-text {
        display: inline-block; max-width: 100px; line-height: normal; overflow: hidden; text-overflow: ellipsis; vertical-align: middle;
      }
      #movie_player .ytp-menuitem-toggle-checkbox {
        display: inline-block; width: 40px; height: 20px; background: #686868; vertical-align: middle;
      }
      #movie_player .ytp-menuitem-icon .ytp-icon-svg { display: block; width: 24px; height: 24px; }
      #movie_player .ytp-panel-footer { height: 32px; line-height: 32px; padding: 0 12px; font-size: 12px; box-sizing: border-box; }
      #movie_player.ytp-big-mode .ytp-menuitem { height: 48px; line-height: 48px; }
    \`;
    document.head.appendChild(style);
    const player = document.createElement("div");
    player.id = "movie_player";
    player.innerHTML = \`
      <div class="ytp-chrome-bottom"></div>
      <div class="ytp-popup ytp-settings-menu" style="display: none; width: 251px; height: 220px;"></div>
    \`;
    document.body.appendChild(player);

    window.yttSetSettingsPanel = (count, withHeader, inlineHeight = "220px", options = {}) => {
      const { withFooter = false, keepHiddenRoot = false, withOptionsLink = false } = options;
      const menu = player.querySelector(".ytp-settings-menu");
      menu.style.display = "block";
      menu.style.height = inlineHeight;
      const items = Array.from({ length: count }, (_, i) => {
        const icon = i === 0 ? '<svg class="ytp-icon-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/></svg>' : "";
        const labels = ["Subtitles/CC", "Quality", "Annotations"];
        const summaries = [
          "English (auto-generated)",
          '<span class="ytp-menuitem-content-text">2160p60 HDR · Premium</span>',
          '<div class="ytp-menuitem-toggle-checkbox" aria-hidden="true"></div>'
        ];
        const label = withHeader ? "Item " + (i + 1) : labels[i] ?? "Item " + (i + 1);
        const summary = withHeader ? "" : summaries[i] ?? "";
        const hasArrow = !withHeader && i < 2;
        const role = !withHeader && i === 2 ? 'menuitemcheckbox' : 'menuitem';
        return \`<div class="ytp-menuitem \${hasArrow ? "ytp-test-native-summary" : ""}" role="\${role}" \${hasArrow ? 'aria-haspopup="true"' : ''}><div class="ytp-menuitem-icon">\${icon}</div><div class="ytp-menuitem-label">\${label}</div><div class="ytp-menuitem-content">\${summary}</div></div>\`;
      }).join("");
      const hiddenRootHtml = keepHiddenRoot
        ? \`<div class="ytp-panel" style="display: none; height: 416px;"><div class="ytp-panel-menu">\${Array.from({ length: 10 }, (_, i) => \`<div class="ytp-menuitem"><div class="ytp-menuitem-label">Root \${i + 1}</div></div>\`).join("")}</div></div>\`
        : "";
      const optionsHtml = withOptionsLink ? '<button class="ytp-panel-options">选项</button>' : "";
      menu.innerHTML = \`
        \${hiddenRootHtml}
        <div class="ytp-panel" style="height: \${inlineHeight};">
          \${withHeader ? \`<div class="ytp-panel-header"><button class="ytp-panel-back-button">Back</button>\${optionsHtml}</div>\` : ""}
          <div class="ytp-panel-menu">\${items}</div>
          \${withFooter ? '<div class="ytp-panel-footer">在设置中修改首选语言</div>' : ""}
        </div>
      \`;
    };
    window.yttSetSettingsPanel(10, false, "220px");
    return true;
  })()`);

  // 1. 一级主菜单完整展开且保留原生行高与间距
  await until(() =>
    read(`(() => {
      const menu = document.querySelector("#movie_player .ytp-settings-menu");
      return menu?.getAttribute("data-ytt-settings-menu") === "active" &&
        Math.round(menu.getBoundingClientRect().height) === 416;
    })()`)
  );
  const rootMetrics = await read(`(() => {
    const menu = document.querySelector("#movie_player .ytp-settings-menu");
    const panel = menu.querySelector(".ytp-panel[data-ytt-settings-panel='active']");
    const panelMenu = panel.querySelector(".ytp-panel-menu");
    const items = panel.querySelectorAll(".ytp-menuitem");
    const firstItemStyle = getComputedStyle(items[0]);
    const panelMenuStyle = getComputedStyle(panelMenu);
    const menuRect = menu.getBoundingClientRect();
    const lastItemRect = items[items.length - 1].getBoundingClientRect();
    return {
      height: Math.round(menuRect.height),
      scrollAttr: menu.getAttribute("data-ytt-settings-scroll"),
      scrollable: panel.scrollHeight > panel.clientHeight + 1,
      lastVisible: lastItemRect.bottom <= menuRect.bottom + 1,
      panelMenuDisplay: panelMenuStyle.display,
      itemHeight: firstItemStyle.height,
      itemLineHeight: firstItemStyle.lineHeight,
      itemFontSize: firstItemStyle.fontSize,
      menuPaddingTop: panelMenuStyle.paddingTop,
      menuPaddingBottom: panelMenuStyle.paddingBottom,
      nativeWidth: menu.style.width,
      hasHeader: Boolean(panel.querySelector(".ytp-panel-header")),
      visibleRect: menuRect.width > 0 && menuRect.height > 0
    };
  })()`);
  assert.deepEqual(rootMetrics, {
    height: 416,
    scrollAttr: "false",
    scrollable: false,
    lastVisible: true,
    panelMenuDisplay: "block",
    itemHeight: "40px",
    itemLineHeight: "40px",
    itemFontSize: "13px",
    menuPaddingTop: "8px",
    menuPaddingBottom: "8px",
    nativeWidth: "251px",
    hasHeader: false,
    visibleRect: true
  });

  await captureMenu?.("native-menu-fixture", ".ytp-settings-menu");
  await testSettingsMenuFade(read);
  console.log("Native root fixture measured 360 × 416 CSS px with ten synthetic rows");
  const width = () =>
    read('document.querySelector(".ytp-settings-menu").getBoundingClientRect().width');
  assert.equal(await width(), 360);
  const readSummary = () =>
    read(`(() => {
    const menu = document.querySelector(".ytp-settings-menu");
    const right = menu.getBoundingClientRect().right;
    const rows = [...menu.querySelectorAll(".ytp-test-native-summary")].map((row) => {
      const cell = row.querySelector(".ytp-menuitem-content");
      const value = cell.firstElementChild || cell;
      const style = getComputedStyle(cell);
      const range = document.createRange();
      range.selectNodeContents(value);
      const text = range.getBoundingClientRect();
      const cellRect = cell.getBoundingClientRect();
      const contentRight = cellRect.right - parseFloat(style.paddingRight);
      return {
        text: value.textContent,
        width: Math.round(text.width),
        available: Math.round(contentRight - cellRect.left - parseFloat(style.paddingLeft)),
        ellipsis: getComputedStyle(value).textOverflow,
        overflows: value.scrollWidth > value.clientWidth,
        textAlign: style.textAlign,
        arrowGutter: Math.round(cellRect.right - contentRight),
        arrowAtRight: Math.abs(cellRect.right - right) <= 1 && style.backgroundImage !== "none",
        labelLeft: Math.round(row.querySelector(".ytp-menuitem-label").getBoundingClientRect().left - row.getBoundingClientRect().left)
      };
    });
    const toggle = menu.querySelector(".ytp-menuitem-toggle-checkbox").getBoundingClientRect();
    return { rows, toggleWidth: toggle.width, toggleRightInset: Math.round(right - toggle.right) };
  })()`);
  const fullSummaries = await readSummary();
  for (const row of fullSummaries.rows) {
    assert.ok(row.width <= row.available && !row.overflows, JSON.stringify(row));
    assert.equal(row.textAlign, "right");
    assert.equal(row.arrowGutter, 28);
    assert.equal(row.arrowAtRight, true);
    assert.equal(row.labelLeft, 48);
  }
  assert.equal(fullSummaries.toggleWidth, 40);
  assert.equal(fullSummaries.toggleRightInset, 8);
  console.log("Native summaries at 360 px:", JSON.stringify(fullSummaries));
  await read(`(() => {
    const player = document.getElementById("movie_player");
    const menu = player.querySelector(".ytp-settings-menu");
    menu.style.width = "312px";
    menu.querySelector(".ytp-menuitem-label").textContent = "Subtitles and audio";
    menu.querySelector(".ytp-menuitem-content").textContent = "Very long subtitle language ".repeat(8);
    menu.querySelector(".ytp-menuitem-content-text").textContent = "Very long quality summary ".repeat(8);
    player.style.width = "250px";
    return true;
  })()`);
  await until(async () => (await width()) === 226);
  const narrowSummaries = await readSummary();
  for (const row of narrowSummaries.rows) {
    assert.ok(row.width > row.available && row.overflows, JSON.stringify(row));
    assert.equal(row.ellipsis, "ellipsis");
    assert.equal(row.arrowGutter, 28);
    assert.equal(row.arrowAtRight, true);
    assert.match(row.text, /^Very long /);
  }
  assert.equal(narrowSummaries.toggleWidth, 40);
  assert.equal(narrowSummaries.toggleRightInset, 8);
  console.log("Native summaries at 226 px:", JSON.stringify(narrowSummaries));
  assert.equal(
    await read(`(() => {
    const value = document.querySelector(".ytp-menuitem-content");
    const panel = value.closest(".ytp-panel-menu");
    return value.scrollWidth > value.clientWidth &&
      getComputedStyle(value).textOverflow === "ellipsis" &&
      panel.scrollWidth === panel.clientWidth;
  })()`),
    true
  );
  await read(`document.getElementById("movie_player").style.width = "960px"; true`);
  await until(async () => (await width()) === 360);

  console.log("Native root retained 360 px after inline updates and restored after narrow layout");

  // 2. 二级短菜单（3 项 + footer + 保留隐藏主面板）自然收缩，table 行高不被拉伸
  await read(
    'window.yttSetSettingsPanel(3, true, "320px", { withFooter: true, keepHiddenRoot: true }); true'
  );
  await until(() =>
    read(`(() => {
      const menu = document.querySelector("#movie_player .ytp-settings-menu");
      return Math.round(menu.getBoundingClientRect().height) === 216 &&
        menu.getAttribute("data-ytt-settings-scroll") === "false";
    })()`)
  );
  assert.equal(await width(), 312);
  assert.equal(
    await read(
      'document.querySelector(".ytp-settings-menu").hasAttribute("data-ytt-settings-root")'
    ),
    false
  );
  const shortSubmenuCheck = await read(`(() => {
    const menu = document.querySelector("#movie_player .ytp-settings-menu");
    const panel = menu.querySelector(".ytp-panel[data-ytt-settings-panel='active']");
    const items = panel.querySelectorAll(".ytp-menuitem");
    const footer = panel.querySelector(".ytp-panel-footer");
    const menuRect = menu.getBoundingClientRect();
    const footerRect = footer.getBoundingClientRect();
    return {
      menuHeight: Math.round(menuRect.height),
      itemHeights: Array.from(items, (item) => Math.round(item.getBoundingClientRect().height)),
      footerBottomFlush: Math.abs(menuRect.bottom - footerRect.bottom) <= 1
    };
  })()`);
  assert.deepEqual(shortSubmenuCheck, {
    menuHeight: 216,
    itemHeights: [40, 40, 40],
    footerBottomFlush: true
  });

  // 3. 二级长菜单（display: table 25 项 + 「选项」）顶栏与滚动区完全分离、透明顶栏零抖动、隐藏滚动条、无下划线且文字对齐
  await read(
    'window.yttSetSettingsPanel(25, true, "220px", { keepHiddenRoot: true, withOptionsLink: true }); true'
  );
  await until(() =>
    read(`(() => {
      const menu = document.querySelector("#movie_player .ytp-settings-menu");
      return Math.round(menu.getBoundingClientRect().height) === 416 &&
        menu.getAttribute("data-ytt-settings-scroll") === "true";
    })()`)
  );
  const scrollCheck = await read(`(() => {
    const menu = document.querySelector("#movie_player .ytp-settings-menu");
    const panel = menu.querySelector(".ytp-panel[data-ytt-settings-panel='active']");
    const header = panel.querySelector(".ytp-panel-header");
    const optionsBtn = header.querySelector(".ytp-panel-options");
    const panelMenu = panel.querySelector(".ytp-panel-menu");
    const items = panelMenu.querySelectorAll(".ytp-menuitem");
    const labels = panelMenu.querySelectorAll(".ytp-menuitem-label");
    const lastItem = items[items.length - 1];
    const panelStyle = getComputedStyle(panel);
    const headerStyle = getComputedStyle(header);
    const optionsStyle = getComputedStyle(optionsBtn);
    const panelMenuStyle = getComputedStyle(panelMenu);
    const menuRect = menu.getBoundingClientRect();
    const headerRectBefore = header.getBoundingClientRect();
    const topBefore = Math.round(headerRectBefore.top);
    const canScroll = panelMenu.scrollHeight > panelMenu.clientHeight + 1;
    panelMenu.scrollTop = panelMenu.scrollHeight;
    const scrolled = panelMenu.scrollTop > 0;
    const topAfter = Math.round(header.getBoundingClientRect().top);
    const lastRect = lastItem.getBoundingClientRect();
    const lastVisibleAfterScroll =
      lastRect.top >= headerRectBefore.bottom - 1 && lastRect.bottom <= menuRect.bottom + 1;
    return {
      panelOverflowY: panelStyle.overflowY,
      canScroll,
      scrolled,
      topEqual: topBefore === topAfter,
      lastVisibleAfterScroll,
      headerPosition: headerStyle.position,
      headerBg: headerStyle.backgroundColor,
      optionsTextDecoration: optionsStyle.textDecorationLine,
      scrollbarWidth: panelMenuStyle.scrollbarWidth,
      noHorizontalOverflow: panelMenu.scrollWidth <= panelMenu.clientWidth + 1,
      itemHeights: [
        Math.round(items[0].getBoundingClientRect().height),
        Math.round(items[1].getBoundingClientRect().height)
      ],
      labelsAligned:
        Math.abs(labels[0].getBoundingClientRect().left - labels[1].getBoundingClientRect().left) <= 1,
      noScrollbarGutter: panelMenu.clientWidth === Math.round(menuRect.width)
    };
  })()`);
  assert.deepEqual(scrollCheck, {
    panelOverflowY: "hidden",
    canScroll: true,
    scrolled: true,
    topEqual: true,
    lastVisibleAfterScroll: true,
    headerPosition: "static",
    headerBg: "rgba(0, 0, 0, 0)",
    optionsTextDecoration: "none",
    scrollbarWidth: "none",
    noHorizontalOverflow: true,
    itemHeights: [40, 40],
    labelsAligned: true,
    noScrollbarGutter: true
  });

  // 4. 矮播放器下严守 #movie_player 安全边界并回退内部滚动
  await read('document.getElementById("movie_player").style.height = "260px"; true');
  await until(() =>
    read(`(() => {
      const menu = document.querySelector("#movie_player .ytp-settings-menu");
      return Math.round(menu.getBoundingClientRect().height) === 196;
    })()`)
  );
  const boundsCheck = await read(`(() => {
    const player = document.getElementById("movie_player");
    const menu = player.querySelector(".ytp-settings-menu");
    const controls = player.querySelector(".ytp-chrome-bottom");
    const playerRect = player.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const controlsRect = controls.getBoundingClientRect();
    return {
      withinTop: menuRect.top >= playerRect.top + 12 - 1,
      aboveControls: menuRect.bottom <= controlsRect.top + 1
    };
  })()`);
  assert.deepEqual(boundsCheck, { withinTop: true, aboveControls: true });

  // 5. 大尺寸/全屏模式 (ytp-big-mode) 与 SPA 导航后自适应
  await read(`(() => {
    const player = document.getElementById("movie_player");
    player.style.height = "720px";
    player.classList.add("ytp-big-mode");
    window.yttSetSettingsPanel(10, false, "220px");
    history.pushState({}, "", "/watch?v=fixture0001");
    window.dispatchEvent(new Event("yt-navigate-finish"));
    return true;
  })()`);
  await until(() =>
    read(`(() => {
      const menu = document.querySelector("#movie_player .ytp-settings-menu");
      return Math.round(menu.getBoundingClientRect().height) === 496;
    })()`)
  );

  // 6. 无样式写入震荡、pagehide 清理与 pageshow 恢复
  const stableCount = await read(`new Promise((resolve) => {
    const menu = document.querySelector("#movie_player .ytp-settings-menu");
    let mutations = 0;
    const obs = new MutationObserver(() => { mutations++; });
    obs.observe(menu, { attributes: true, subtree: true });
    setTimeout(() => { obs.disconnect(); resolve(mutations); }, 120);
  })`);
  assert.equal(stableCount, 0);

  await read(
    'window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })); true'
  );
  await until(() =>
    read(
      '!document.querySelector("#movie_player .ytp-settings-menu").hasAttribute("data-ytt-settings-menu")'
    )
  );
  await read(
    'window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); true'
  );
  await until(() =>
    read(`(() => {
      const menu = document.querySelector("#movie_player .ytp-settings-menu");
      return menu.getAttribute("data-ytt-settings-menu") === "active" &&
        Math.round(menu.getBoundingClientRect().height) === 496;
    })()`)
  );

  await read(`(() => {
    document.getElementById("movie_player")?.remove();
    document.getElementById("ytt-test-player-style")?.remove();
    history.pushState({}, "", "/");
    window.dispatchEvent(new Event("yt-navigate-finish"));
    return true;
  })()`);
}

export async function testYouTubeInterfaceAfterRestart({ read, options, until }) {
  await until(() =>
    options(`${JSON.stringify(switches)}.every((id) => document.getElementById(id)?.checked)`)
  );
  await until(async () =>
    (await hidden(read, [...homeIds, ...guideIds])).every((value) => value === true)
  );
  assert.deepEqual(
    await hidden(read, keptIds),
    keptIds.map(() => false)
  );
  console.log("YouTube Shorts switches and visibility verified after Chrome restart");
}
