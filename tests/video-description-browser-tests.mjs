import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function testVideoDescription({
  read,
  readIsolated,
  readWorker,
  readOptions,
  command,
  page,
  until,
  watchUrl
}) {
  await command("Page.navigate", { url: watchUrl }, page);
  await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
  const tail = Array.from(
    { length: 8 },
    (_, index) => `\n\nPart ${index}: ${"A long passage. ".repeat(28)}`
  ).join("");
  const sample =
    'Opening notes <a href="/redirect?q=https%3A%2F%2Fexample.com%2Fpage">https://example.com/page</a> <a href="/hashtag/demo">#demo</a> <a href="/@fixture">Fixture creator</a> <a href="?t=42">0:42</a> 👩🏽‍💻 mail@example.org\n\n- First item';
  const box = `<div id="description" style="--yt-spec-text-primary:rgb(12, 12, 12);width:544px;max-width:100%;overflow:hidden">
    <div id="description-inner" style="width:auto;margin:12px;line-height:20px;font-family:Roboto,Arial,sans-serif">
      <ytd-watch-info-text style="display:inline-flex;width:100%"><div id="info-container" style="display:flex;min-width:0;max-width:100%"><span id="info" style="display:block;white-space:pre-wrap">Views · Date</span></div></ytd-watch-info-text>
      <ytd-text-inline-expander id="description-inline-expander" style="display:block;white-space:pre-wrap"><div id="expanded" hidden><yt-attributed-string></yt-attributed-string></div><div id="snippet"><span id="attributed-snippet-text">${sample}…</span></div><button id="expand">More</button><div slot="extra-content">Transcript Music Details</div><button id="collapse" style="display:inline-flex;align-items:center;justify-content:center;min-width:40px;padding:0;border:0;border-radius:3px;background:none;font:500 14px/20px Roboto,Arial,sans-serif;color:var(--yt-spec-text-primary);margin:20px 0 0" hidden>Show less</button></ytd-text-inline-expander>
    </div>
  </div>`;
  const owner = 'document.querySelector("ytd-watch-flexy")';
  const root = 'document.querySelector("#description-inline-expander")';
  const full = `${root}.querySelector("#expanded > yt-attributed-string")`;
  const preview = `${root}.querySelector("#attributed-snippet-text")`;
  const collapse = 'document.querySelector(".ytt-description-collapse")';
  const toggle = 'document.querySelector(".ytt-description-toggle")';
  const calls = (kind) =>
    readWorker(`descriptionCalls.filter(({ kind }) => kind === ${JSON.stringify(kind)}).length`);
  const setting = 'document.getElementById("translateVideoDescription")';
  const click = (selector) => read(`${selector}.click(); true`);
  const expand = () => click(`${root}.querySelector("#expand")`);
  const setChecked = async (enabled) => {
    assert.equal(await readOptions(`${setting}.checked`), !enabled);
    await readOptions(`${setting}.click(); true`);
    await until(() =>
      readWorker(
        `chrome.storage.local.get("translateVideoDescription").then(s => s.translateVideoDescription === ${enabled})`
      )
    );
  };
  const floating = async () => {
    const { x, y } = await read(`(() => {
      const rect = document.querySelector("ytt-page-translation-button").getBoundingClientRect();
      return { x: rect.x + 26, y: rect.y + 26 };
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command(
        "Input.dispatchMouseEvent",
        { x, y, type, button: "left", clickCount: 1 },
        page
      );
    }
  };
  await until(() => readOptions(`${setting} && !${setting}.disabled`));
  assert.equal(await readOptions(`${setting}.checked`), true);
  assert.equal(await readOptions(`${setting}.closest("section").id`), "section-content");
  assert.equal(
    await readOptions(`${setting}.closest(".section-group").querySelector("h2").textContent.trim()`),
    "标题与简介"
  );

  await readWorker(`(async () => {
    globalThis.descriptionOriginalFetch = globalThis.fetch;
    await chrome.storage.local.set({ modelId: "deepseek-flash" });
    await updateApiKey(crypto.randomUUID());
    globalThis.descriptionCalls = [];
    globalThis.descriptionFailure = "";
    globalThis.descriptionHold = false;
    globalThis.fetch = async (url, options) => {
      const [system, user] = JSON.parse(options.body).messages;
      const input = JSON.parse(user.content);
      const kind = system.content.includes("作者的视频简介") ? "description" : input.comment ? "comment" : "title";
      descriptionCalls.push({kind, input});
      if (kind === "description" && descriptionHold) {
        await new Promise(resolve => { globalThis.releaseDescription = resolve; });
      }
      if (descriptionFailure === kind) {
        return new Response(null, {status: 500});
      }
      const payload = kind === "comment" ? {translation:"评论译文"} :
        {translations: input.itemsToTranslate.map(({id,text}) => (
          kind === "description"
            ? { id, translatedText: "译 " + text }
            : { id, translation: "标题译文" }
        ))};
      return Response.json({choices: [{finish_reason:"stop", message:{content:JSON.stringify(payload)}}]});
    };
  })()`);

  const insert = `document.querySelector("ytd-watch-metadata").insertAdjacentHTML("beforeend", ${JSON.stringify(box)})`;
  const install = `window.installDescription = (content) => {
    ${insert};
    const expander = ${root};
    const expanded = expander.querySelector("#expanded");
    const body = expanded.firstElementChild;
    const nativeCollapse = expander.querySelector("#collapse");
    const nativeExpand = expander.querySelector("#expand");
    expander.addEventListener("click", e => {
      if (e.target === nativeExpand) {
        body.innerHTML = content;
        expanded.hidden = nativeCollapse.hidden = false;
        nativeExpand.hidden = expander.querySelector("#snippet").hidden = true;
      } else if (e.target === nativeCollapse) {
        window.nativeCollapseClicks = (window.nativeCollapseClicks || 0) + 1;
        expanded.hidden = nativeCollapse.hidden = true;
        nativeExpand.hidden = expander.querySelector("#snippet").hidden = false;
        body.textContent = "";
      }
    });
  };`;
  await read(`${owner}.hidden = true; ${install} installDescription(${JSON.stringify(sample + tail)});
    document.querySelector("#primary").insertAdjacentHTML("beforeend",
      '<ytd-comments><ytd-comment-view-model comment-id="description-comment"><div id="content-text">Original comment</div></ytd-comment-view-model></ytd-comments>');
    true`);
  // The watch owner may already contain its description while the page is hidden.
  await delay(150);
  assert.equal(await read(`${collapse} === null`), true);
  await read(`${owner}.hidden = false; true`);
  await until(() => read(`${collapse}?.hidden`));
  await floating();
  await until(() =>
    read(
      '!!document.querySelector(".ytt-video-title-replacement") && !!document.querySelector(".ytt-comment-translation-text")'
    )
  );
  await until(() =>
    read(`${preview}.textContent.startsWith("译 Opening notes") && ${toggle}?.hidden === false`)
  );
  assert.equal(await calls("description"), 1);
  assert.equal(await read(`${full}.textContent`), "");
  // First-time collapsed state: sustained mouse hover + transient snippet mutations must not flicker or stay original.
  await read(`(() => {
    window.__yttCollapsedFlicker = [];
    window.__yttCollapsedMutations = 0;
    const sn = ${preview};
    window.__yttCollapsedObs = new MutationObserver(() => { window.__yttCollapsedMutations++; });
    window.__yttCollapsedObs.observe(${root}, { subtree: true, childList: true, characterData: true, attributes: true });
    window.__yttCollapsedStop = false;
    const check = () => {
      if (sn && !sn.closest("[hidden]") && sn.textContent.startsWith("Opening notes")) {
        window.__yttCollapsedFlicker.push(sn.textContent.slice(0, 20));
      }
      if (!window.__yttCollapsedStop) {
        requestAnimationFrame(check);
      }
    };
    requestAnimationFrame(check);
  })()`);
  const descCenter = await read(`(() => {
    const r = document.querySelector("#description").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: descCenter.x, y: descCenter.y }, page);
  // Simulate YouTube hover mutating #expand, toggling aria-hidden, and transiently re-rendering #attributed-snippet-text.
  await read(`(() => {
    const exp = ${root};
    exp.querySelector("#expand").classList.add("hovered");
    exp.setAttribute("style", "display:block;white-space:pre-wrap;cursor:pointer");
    const sn = ${preview};
    sn.textContent = "";
    sn.innerHTML = ${JSON.stringify(sample + "…")};
  })()`);
  await delay(180);
  assert.deepEqual(await read("window.__yttCollapsedFlicker"), []);
  assert.match(await read(`${preview}.textContent`), /^译 Opening notes/);
  const mutationsAfterHover = await read("window.__yttCollapsedMutations");
  await delay(80);
  assert.equal(await read("window.__yttCollapsedMutations"), mutationsAfterHover);
  await read("window.__yttCollapsedStop = true; window.__yttCollapsedObs.disconnect(); true");
  assert.equal(await calls("description"), 1);

  // Unified display intent: toggling original while collapsed must persist through expand & full translation completion.
  await click(toggle);
  assert.match(await read(`${preview}.textContent`), /^Opening notes/);
  await expand();
  await until(() =>
    read(`${collapse}?.hidden === false && ${toggle}?.hidden === false && ${toggle}.textContent === "显示简介译文"`)
  );
  assert.match(await read(`${full}.textContent`), /^Opening notes/);
  await click(toggle);
  await until(() => read(`${full}.textContent.startsWith("译 ") && ${toggle}.textContent === "查看简介原文"`));
  assert.equal(await read(`${collapse}.textContent`), "收起");
  await until(() => read(`${full}.textContent.includes("译 Part 7:")`));
  const localeWorld = await readIsolated();
  await localeWorld(`(() => {
    globalThis.descriptionLocaleFetch = globalThis.fetch;
    globalThis.fetch = (url, options) => String(url).endsWith("/src/locales/ja.json")
      ? new Promise(resolve => {
          globalThis.releaseDescriptionLocale = () => resolve(descriptionLocaleFetch(url, options));
        })
      : descriptionLocaleFetch(url, options);
    return true;
  })()`);
  const beforeDescriptionLocale = await calls("description");
  const beforeDescriptionText = await read(`${full}.textContent`);
  await read(`window.descLocaleToggle = ${toggle}; window.descLocaleCollapse = ${collapse}; true`);
  await readWorker('chrome.storage.local.set({ uiLanguage: "ja" })');
  await until(() => localeWorld('typeof releaseDescriptionLocale === "function"'));
  await readWorker('chrome.storage.local.set({ uiLanguage: "en" })');
  await until(() => read('descLocaleToggle.textContent === "Show original"'));
  await localeWorld("releaseDescriptionLocale(); globalThis.fetch = descriptionLocaleFetch; true");
  await until(() => localeWorld('YTT.UILanguage.isLoaded("ja")'));
  assert.equal(await read("descLocaleToggle.textContent"), "Show original");
  await readWorker('chrome.storage.local.set({ uiLanguage: "ko" })');
  await until(() => read('descLocaleToggle.textContent === "원문 보기"'));
  await readWorker('chrome.storage.local.set({ uiLanguage: "ja" })');
  await until(() => read('descLocaleToggle.textContent === "原文を表示"'));
  await readWorker('chrome.storage.local.set({ uiLanguage: "zh-CN" })');
  await until(() => read('descLocaleToggle.textContent === "查看简介原文"'));
  assert.equal(
    await read(
      `${toggle} === descLocaleToggle && ${collapse} === descLocaleCollapse && !descLocaleCollapse.hidden`
    ),
    true
  );
  assert.equal(await read(`${full}.textContent`), beforeDescriptionText);
  assert.equal(await calls("description"), beforeDescriptionLocale);
  const layoutMetrics = await read(`(() => {
    const desc = document.querySelector("#description");
    const inner = document.querySelector("#description-inner");
    const nativeBtn = ${root}.querySelector("#collapse");
    const yttCol = ${collapse};
    const yttTog = ${toggle};
    const descR = desc.getBoundingClientRect();
    const innerR = inner.getBoundingClientRect();
    const nativeR = nativeBtn.getBoundingClientRect();
    const colR = yttCol.getBoundingClientRect();
    const togR = yttTog.getBoundingClientRect();
    const ns = getComputedStyle(nativeBtn);
    const cs = getComputedStyle(yttCol);
    return {
      topGap: colR.top - descR.top,
      bottomGap: descR.bottom - nativeR.bottom,
      rightGap: descR.right - colR.right,
      leftGap: nativeR.left - descR.left,
      innerTopDiff: Math.abs(colR.top - document.querySelector("#info-container").getBoundingClientRect().top),
      innerRightDiff: Math.abs(colR.right - innerR.right),
      toggleLeftOfCollapse: togR.right < colR.left,
      verticalCenterDiff: Math.abs((togR.top + togR.height / 2) - (colR.top + colR.height / 2)),
      nativeBox: { width: nativeR.width, height: nativeR.height },
      colBox: { width: colR.width, height: colR.height },
      nativeVisualMatch: {
        display: cs.display,
        alignItems: cs.alignItems,
        justifyContent: cs.justifyContent,
        boxSizing: cs.boxSizing,
        borderRadius: cs.borderRadius,
        letterSpacing: cs.letterSpacing,
        nativeLetterSpacing: ns.letterSpacing,
        backgroundColor: cs.backgroundColor,
        textDecorationLine: cs.textDecorationLine,
        textShadow: cs.textShadow,
        textTransform: cs.textTransform,
        boxShadow: cs.boxShadow,
        userSelect: cs.userSelect,
        webkitFontSmoothing: cs.webkitFontSmoothing
      },
      styleMatch:
        cs.fontFamily === ns.fontFamily &&
        cs.fontSize === ns.fontSize &&
        cs.fontWeight === ns.fontWeight &&
        cs.lineHeight === ns.lineHeight &&
        cs.color === ns.color &&
        cs.minWidth === ns.minWidth
    };
  })()`);
  assert.ok(Math.abs(layoutMetrics.topGap - layoutMetrics.bottomGap) <= 1, JSON.stringify(layoutMetrics));
  assert.ok(Math.abs(layoutMetrics.rightGap - layoutMetrics.leftGap) <= 1, JSON.stringify(layoutMetrics));
  assert.ok(layoutMetrics.innerTopDiff < 4 && layoutMetrics.innerRightDiff < 2, JSON.stringify(layoutMetrics));
  assert.equal(layoutMetrics.toggleLeftOfCollapse, true);
  assert.ok(layoutMetrics.verticalCenterDiff <= 1, JSON.stringify(layoutMetrics));
  assert.ok(
    Math.abs(layoutMetrics.colBox.width - 40) <= 0.5 &&
      Math.abs(layoutMetrics.colBox.height - 20) <= 0.5,
    JSON.stringify(layoutMetrics)
  );
  assert.deepEqual(layoutMetrics.nativeVisualMatch, {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxSizing: "border-box",
    borderRadius: "3px",
    letterSpacing: "normal",
    nativeLetterSpacing: "normal",
    backgroundColor: "rgba(0, 0, 0, 0)",
    textDecorationLine: "none",
    textShadow: "none",
    textTransform: "none",
    boxShadow: "none",
    userSelect: "none",
    webkitFontSmoothing: "antialiased"
  });
  assert.equal(layoutMetrics.styleMatch, true);
  // Hover state must not add an underline or background box-shadow.
  const colCenter = await read(`(() => {
    const r = ${collapse}.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: colCenter.x, y: colCenter.y }, page);
  const hoverVisual = await read(`(() => {
    const cs = getComputedStyle(${collapse});
    return {
      textDecorationLine: cs.textDecorationLine,
      backgroundColor: cs.backgroundColor,
      boxShadow: cs.boxShadow
    };
  })()`);
  assert.deepEqual(hoverVisual, {
    textDecorationLine: "none",
    backgroundColor: "rgba(0, 0, 0, 0)",
    boxShadow: "none"
  });
  // Keyboard focus retains visible focus ring without adding underline.
  await read(`${toggle}.focus(); true`);
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, page);
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, page);
  const focusVisual = await read(`(() => {
    const cs = getComputedStyle(${collapse});
    return {
      focused: document.activeElement === ${collapse},
      matchesFocusVisible: ${collapse}.matches(":focus-visible"),
      outlineStyle: cs.outlineStyle,
      textDecorationLine: cs.textDecorationLine
    };
  })()`);
  assert.deepEqual(focusVisual, {
    focused: true,
    matchesFocusVisible: true,
    outlineStyle: "solid",
    textDecorationLine: "none"
  });
  await read(`${collapse}.blur(); true`);
  // Native button color variable takes precedence when defined on description container.
  await read(
    'document.querySelector("#description-inner").style.setProperty("--ytd-text-inline-expander-button-color", "rgb(15, 15, 15)"); true'
  );
  assert.equal(await read(`getComputedStyle(${collapse}).color`), "rgb(15, 15, 15)");
  await read(
    'document.querySelector("#description-inner").style.removeProperty("--ytd-text-inline-expander-button-color"); true'
  );
  assert.equal(await read(`getComputedStyle(${collapse}).color`), "rgb(12, 12, 12)");
  await read(
    'document.documentElement.setAttribute("dark", ""); document.querySelector("#description").style.setProperty("--yt-spec-text-primary", "rgb(240, 240, 240)"); true'
  );
  assert.equal(await read(`getComputedStyle(${collapse}).color`), "rgb(240, 240, 240)");
  assert.equal(await read(`getComputedStyle(${toggle}).color`), "rgb(170, 170, 170)");
  await read(
    'document.documentElement.removeAttribute("dark"); document.querySelector("#description").style.setProperty("--yt-spec-text-primary", "rgb(12, 12, 12)"); true'
  );
  // Longer localized labels expand naturally beyond 40px without fixed-width clipping.
  await read(`${collapse}.textContent = "Show less"; true`);
  assert.ok((await read(`${collapse}.getBoundingClientRect().width`)) > 45);
  await read(`${collapse}.textContent = "收起"; true`);
  const translated = await read(`${full}.textContent`);
  assert.match(
    translated,
    /^译 Opening notes https:\/\/example\.com\/page #demo Fixture creator 0:42 👩🏽‍💻 mail@example\.org\n\n- 译 First item/
  );
  assert.match(translated, /\n\n译 Part 7:/);
  const paid = await calls("description");
  assert.ok(paid > 1);
  assert.equal(
    await readWorker(
      'descriptionCalls.filter(x => x.kind === "description").every(({input}) => input.itemsToTranslate.every(({text}) => !/example\.com|#demo|Fixture creator|0:42|Transcript|Music Details|Views/.test(text)))'
    ),
    true
  );
  assert.deepEqual(
    await read(`[...${full}.querySelectorAll("a")].map(a => a.getAttribute("href"))`),
    ["/redirect?q=https%3A%2F%2Fexample.com%2Fpage", "/hashtag/demo", "/@fixture", "?t=42"]
  );
  await read(
    `window.jump = 0; ${full}.querySelector('a[href="?t=42"]').addEventListener("click", e => {e.preventDefault(); window.jump++;}); true`
  );
  await click(toggle);
  assert.equal(await read(`${toggle}.textContent`), "显示简介译文");
  assert.match(await read(`${full}.textContent`), /^Opening notes/);
  await click(toggle);
  await click(`${full}.querySelector('a[href="?t=42"]')`);
  assert.equal(await read("window.jump"), 1);
  // Top quick collapse must also work when viewing the original text.
  await click(toggle);
  assert.equal(await read(`${toggle}.textContent`), "显示简介译文");
  await click(collapse);
  await until(() => read(`${collapse}.hidden && !${toggle}.hidden`));
  assert.equal(await read("window.nativeCollapseClicks"), 1);
  assert.equal(await read(`${toggle}.textContent`), "显示简介译文");
  assert.match(await read(`${preview}.textContent`), /^Opening notes/);
  await expand();
  await until(() => read(`${collapse}?.hidden === false && ${full}.textContent.startsWith("Opening")`));
  assert.equal(await calls("description"), paid);
  await click(toggle);
  await click(collapse);
  await until(() => read(`${collapse}.hidden && !${toggle}.hidden`));
  assert.equal(await read("window.nativeCollapseClicks"), 2);
  assert.equal(await read(`${full}.textContent`), "");
  assert.match(await read(`${preview}.textContent`), /^译 Opening notes/);
  assert.doesNotMatch(await read(`${preview}.textContent`), /Part 7/);
  await click(toggle);
  assert.match(await read(`${preview}.textContent`), /^Opening notes/);
  await click(toggle);
  await expand();
  await until(() => read(`${full}.textContent.startsWith("译 ") && !${collapse}.hidden`));
  assert.equal(await calls("description"), paid);
  // Bottom native collapse still works independently without breaking controls.
  await click(`${root}.querySelector("#collapse")`);
  await until(() => read(`${collapse}.hidden && !${toggle}.hidden`));
  assert.equal(await read("window.nativeCollapseClicks"), 3);
  await expand();
  await until(() => read(`${full}.textContent.startsWith("译 ") && !${collapse}.hidden`));
  assert.equal(await calls("description"), paid);

  // Hovering #expand/#collapse, repeated expand/collapse, and DOM node rebuilds must not flash original text or trigger extra requests.
  await read(`(() => {
    window.__yttFlickerFrames = [];
    const checkVisibleOriginal = () => {
      const exp = ${root};
      const f = exp.querySelector("#expanded > yt-attributed-string");
      const s = exp.querySelector("#attributed-snippet-text");
      if (f && !f.closest("[hidden]") && f.textContent.startsWith("Opening notes")) {
        window.__yttFlickerFrames.push("full:" + f.textContent.slice(0, 20));
      }
      if (s && !s.closest("[hidden]") && s.textContent.startsWith("Opening notes")) {
        window.__yttFlickerFrames.push("preview:" + s.textContent.slice(0, 20));
      }
    };
    window.__yttFlickerStop = false;
    const loop = () => {
      checkVisibleOriginal();
      if (!window.__yttFlickerStop) {
        requestAnimationFrame(loop);
      }
    };
    requestAnimationFrame(loop);
  })()`);
  for (let i = 0; i < 3; i++) {
    const colBtn = await read(`(() => {
      const r = ${root}.querySelector("#collapse").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: colBtn.x, y: colBtn.y }, page);
    await read(`${root}.querySelector("#collapse").classList.toggle("hover-sim"); true`);
    await delay(20);
    await click(`${root}.querySelector("#collapse")`);
    await until(() => read(`${collapse}.hidden && ${preview}.textContent.startsWith("译 ")`));
    const expBtn = await read(`(() => {
      const r = ${root}.querySelector("#expand").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: expBtn.x, y: expBtn.y }, page);
    await read(`${root}.querySelector("#expand").classList.toggle("hover-sim"); true`);
    await delay(20);
    await expand();
    await until(() => read(`${full}.textContent.startsWith("译 ") && !${collapse}.hidden`));
  }
  // Simulate YouTube resetting the text node data back to original in-place.
  await read(`(() => {
    const walker = document.createTreeWalker(${full}, NodeFilter.SHOW_TEXT);
    const first = walker.nextNode();
    if (first) {
      first.data = "Opening notes ";
    }
  })()`);
  await delay(50);
  assert.deepEqual(await read("window.__yttFlickerFrames"), []);
  await read("window.__yttFlickerStop = true; true");
  assert.match(await read(`${full}.textContent`), /^译 Opening notes/);
  assert.equal(await calls("description"), paid);

  await setChecked(false);
  await until(() =>
    read(`${toggle}.hidden && ${full}.textContent.startsWith("Opening") && !${collapse}.hidden`)
  );
  await floating();
  assert.equal(await calls("description"), paid);
  await setChecked(true);
  await until(() => read(`${full}.textContent.startsWith("译 ") && !${toggle}.hidden`));
  assert.equal(await calls("description"), paid);

  await read(`document.getElementById("description").remove();
    installDescription(${JSON.stringify(sample + tail)}); true`);
  await expand();
  await until(() => read(`${full}.textContent.startsWith("译 ")`));
  assert.equal(await read('document.querySelectorAll(".ytt-description-actions").length'), 1);
  assert.equal(await calls("description"), paid);

  await readWorker('descriptionFailure = "description"; true');
  await read(`${full}.textContent = "New uncached author description";
    document.querySelector("h1 yt-formatted-string").textContent = "New title";
    document.querySelector("ytd-comment-view-model").setAttribute("comment-id", "another");
    document.querySelector("ytd-comments #content-text").textContent = "New comment"; true`);
  await until(() => read(`${toggle}.hidden`));
  await floating();
  await until(async () => (await calls("description")) === paid + 1);
  await until(() =>
    read(
      '[...document.querySelectorAll(".ytt-video-title-replacement")].some(n => n.textContent.includes("标题译文")) && !!document.querySelector(".ytt-comment-translation-text")'
    )
  );
  assert.equal(await read(`${full}.textContent`), "New uncached author description");
  await until(() => readWorker("sharedTranslationRequests.pending().active === 0"));
  await delay(100);
  await readWorker('descriptionFailure = ""; descriptionHold = true; true');
  await floating();
  await until(() => readWorker('typeof releaseDescription === "function"'));
  await floating();
  assert.equal(await calls("description"), paid + 2);

  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=fixture0007");
    ${owner}.setAttribute("video-id", "fixture0007");
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await readWorker("releaseDescription(); descriptionHold = false; true");
  await until(() => readWorker("sharedTranslationRequests.pending().flights === 0"));
  assert.equal(await read(`${full}.textContent`), "New uncached author description");
  // Reuse the native wrapper on the new route, then replace its author text with a new node.
  await until(() => read(`${toggle}?.hidden`));
  await floating();
  assert.equal(await calls("description"), paid + 2);
  await read(
    `${full}.replaceChildren(document.createTextNode("New uncached author description")); true`
  );
  await until(() => read(`${full}.textContent === "译 New uncached author description"`));
  assert.equal(await calls("description"), paid + 3);

  await read(`${full}.textContent = "0:42 #demo https://example.com"; true`);
  await floating();
  assert.equal(await calls("description"), paid + 3);
  await read(`${full}.textContent = ""; history.back(); true`);
  await until(() => read("location.href === " + JSON.stringify(watchUrl)));
  await read(
    `${owner}.setAttribute("video-id", new URL(location.href).searchParams.get("v")); true`
  );
  assert.equal(await read(`${toggle}?.hidden`), true);
  await read("history.forward(); true");
  await until(() => read('location.search === "?v=fixture0007"'));
  assert.equal(
    await read('document.querySelectorAll(".ytt-description-actions").length <= 1'),
    true
  );

  await readWorker('updateApiKey("")');
  await read(`${owner}.setAttribute("video-id", "fixture0007");
    ${full}.textContent = "Untranslated without a key"; true`);
  await until(() => read(`${toggle}?.hidden && !${collapse}.hidden`));
  await floating();
  assert.equal(await read(`${full}.textContent`), "Untranslated without a key");
  assert.equal(await calls("description"), paid + 3);

  // Narrow window + zoomed container: no overlap with views/date and <= 1px diagonal symmetry.
  await read(`(() => {
    const desc = document.querySelector("#description");
    desc.style.width = "284px";
    document.querySelector("#info").textContent = "1,234,567 views · Premiered Nov 28, 2026 #tagone #tagtwo";
    document.documentElement.style.zoom = "1.25";
    window.dispatchEvent(new Event("resize"));
  })()`);
  await delay(120);
  const narrowMetrics = await read(`(() => {
    const desc = document.querySelector("#description");
    const nativeBtn = ${root}.querySelector("#collapse");
    const yttCol = ${collapse};
    const yttTog = ${toggle};
    const actions = document.querySelector(".ytt-description-actions");
    const info = document.querySelector("#info");
    const descR = desc.getBoundingClientRect();
    const nativeR = nativeBtn.getBoundingClientRect();
    const colR = yttCol.getBoundingClientRect();
    const togR = yttTog.getBoundingClientRect();
    const actR = actions.getBoundingClientRect();
    const infR = info.getBoundingClientRect();
    return {
      topGap: colR.top - descR.top,
      bottomGap: descR.bottom - nativeR.bottom,
      rightGap: descR.right - colR.right,
      leftGap: nativeR.left - descR.left,
      noOverlapWithInfo: infR.right <= actR.left + 0.5 || infR.top >= actR.bottom - 0.5,
      noOverflow: actR.right <= descR.right + 0.5 && actR.left >= descR.left - 0.5 && togR.right < colR.left
    };
  })()`);
  assert.ok(Math.abs(narrowMetrics.topGap - narrowMetrics.bottomGap) <= 1, JSON.stringify(narrowMetrics));
  assert.ok(Math.abs(narrowMetrics.rightGap - narrowMetrics.leftGap) <= 1, JSON.stringify(narrowMetrics));
  assert.equal(narrowMetrics.noOverlapWithInfo, true, JSON.stringify(narrowMetrics));
  assert.equal(narrowMetrics.noOverflow, true, JSON.stringify(narrowMetrics));
  await read(`(() => {
    document.documentElement.style.zoom = "";
    const desc = document.querySelector("#description");
    desc.style.width = "544px";
    document.querySelector("#info").textContent = "Views · Date";
    window.dispatchEvent(new Event("resize"));
  })()`);
  await delay(80);

  // Nested hidden #collapse inside extra-content must not shadow outer #collapse; missing #collapse degrades safely.
  await read(`(() => {
    const extra = ${root}.querySelector('[slot="extra-content"]');
    extra.innerHTML = '<ytd-expander><button id="collapse" hidden>Nested</button></ytd-expander>';
  })()`);
  await delay(80);
  assert.equal(await read(`${collapse}?.hidden`), false);
  await read(`(() => {
    const outer = ${root}.querySelector(":scope > #collapse");
    outer.dataset.saved = "1";
    outer.remove();
    document.body.insertAdjacentHTML("beforeend", '<button id="collapse" data-unrelated="1">Unrelated</button>');
    window.unrelatedClicks = 0;
    document.querySelector('[data-unrelated="1"]').addEventListener("click", () => { window.unrelatedClicks++; });
  })()`);
  await until(() => read(`${collapse}?.hidden === true`));
  await click(collapse);
  assert.equal(await read("window.unrelatedClicks"), 0);
  await read('document.querySelector("[data-unrelated]")?.remove(); true');

  await readWorker(`(async () => {
    await updateApiKey("");
    await chrome.storage.local.remove("translateVideoDescription");
    await clearTranslationCache();
    globalThis.fetch = descriptionOriginalFetch;
    titleTestFetches.length = 0;
  })()`);

  // Refresh page restores muted state and clean mount capability, and collapsed preloaded full text translates immediately.
  await command("Page.navigate", { url: watchUrl }, page);
  await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
  await command("Page.reload", {}, page);
  await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
  assert.equal(await read('document.querySelectorAll(".ytt-description-actions").length'), 0);
  await read(`${install} installDescription(${JSON.stringify(sample + tail)});
    ${full}.innerHTML = ${JSON.stringify("Preloaded collapsed full description")};
    ${preview}.textContent = "Preloaded collapsed…"; true`);
  await readWorker('(async () => { await updateApiKey(crypto.randomUUID()); return true; })()');
  await readWorker(`globalThis.descriptionOriginalFetch2 = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      const [system, user] = JSON.parse(options.body).messages;
      const input = JSON.parse(user.content);
      const kind = system.content.includes("作者的视频简介") ? "description" : input.comment ? "comment" : "title";
      descriptionCalls.push({kind, input});
      const payload = kind === "comment" ? {translation:"评论译文"} :
        {translations: input.itemsToTranslate.map(({id,text}) => (
          kind === "description"
            ? { id, translatedText: "译 " + text }
            : { id, translation: "标题译文" }
        ))};
      return Response.json({choices: [{finish_reason:"stop", message:{content:JSON.stringify(payload)}}]});
    }; true`);
  const beforePreloaded = await calls("description");
  await floating();
  await until(() => read(`${full}.textContent === "译 Preloaded collapsed full description"`));
  assert.equal(await read(`${root}.querySelector("#expanded").hidden`), true);
  assert.match(await read(`${preview}.textContent`), /^译 Preloaded collapse.*…$/);
  const afterPreloaded = await calls("description");
  assert.equal(afterPreloaded, beforePreloaded + 1);
  await expand();
  await until(() => read(`${collapse}?.hidden === false`));
  assert.equal(await calls("description"), afterPreloaded);

  // Reloading a cached video must auto-restore translation without clicking the floating button or making new API calls.
  await command("Page.reload", {}, page);
  await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
  await read(`${install} installDescription(${JSON.stringify(sample + tail)});
    ${full}.innerHTML = ${JSON.stringify("Preloaded collapsed full description")};
    ${preview}.textContent = "Preloaded collapsed…"; true`);
  await until(() => read(`${full}.textContent === "译 Preloaded collapsed full description"`));
  assert.equal(await calls("description"), afterPreloaded);

  // Long watch description lifecycle: collapsed preview -> progressive DOM expand -> delayed multi-batch full translation -> zero-flicker cached re-expand -> mid-flight original toggle -> failure button consistency.
  const longTail = Array.from(
    { length: 22 },
    (_, index) => `\n\nSection ${index}: ${"Detailed episode chapter notes and links. ".repeat(4)}`
  ).join("");
  const longFullContent = sample + longTail;

  await readWorker(`(async () => {
    await clearTranslationCache();
    globalThis.longDescDelayMs = 0;
    globalThis.longDescFailFull = false;
    globalThis.longDescCalls = [];
    globalThis.fetch = async (url, options) => {
      const [system, user] = JSON.parse(options.body).messages;
      const input = JSON.parse(user.content);
      const kind = system.content.includes("作者的视频简介") ? "description" : input.comment ? "comment" : "title";
      descriptionCalls.push({ kind, input });
      if (kind === "description") {
        longDescCalls.push(input.itemsToTranslate.map((i) => i.text));
        const isLongFull = input.itemsToTranslate.some((i) =>
          /Section |Detailed episode|Canonical closing|complete sentence/.test(i.text));
        if (longDescDelayMs > 0 && isLongFull) {
          await new Promise((resolve) => setTimeout(resolve, longDescDelayMs));
        }
        if (longDescFailFull && isLongFull) {
          return new Response(null, { status: 500 });
        }
      }
      const payload = kind === "comment" ? { translation: "评论译文" } :
        { translations: input.itemsToTranslate.map(({ id, text }) => (
          kind === "description"
            ? { id, translatedText: "译 " + text }
            : { id, translation: "标题译文" }
        )) };
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(payload) } }] });
    };
    return true;
  })()`);

  // Replay the lengths and lifecycle from the real diagnostic with synthetic author text.
  const openingSentence =
    "Opening notes explain why this complete sentence must stay together across every preview cutoff.";
  const tiktokUrl = "https://www.tiktok.com/@ive.official";
  const redirectTo = (url) => "/redirect?q=" + encodeURIComponent(url);
  const tiktokHref = redirectTo(tiktokUrl);
  const richHead =
    openingSentence +
    "\n\nResources:\nhttps://youtu.be/fixture0094\nhttps://example.com/resources\n" +
    "author@example.org · #demo · @fixture · 0:42 · 👩🏽‍💻\n\n日本語と中文. English and 한국어.\n\n" +
    "https://www.youtube.com/@Radio_Fixture\nhttps://www.youtube.com/@%EB%B0%B0%ED%85%90\n" +
    "https://www.youtube.com/@Radio_Fixture\nhttps://www.youtube.com/channel/UC0123456789012345678901/join\n" +
    `IVE TikTok: ${tiktokUrl}\nAfter the social link.\n`;
  const channelCard = (href, announced, visible) =>
    `<a class="ytAttributedStringLink" href="${href}" force-new-state="true" aria-label="YouTube Channel Link: ${announced}">&nbsp;&nbsp;<span class="ytAttributedStringInlineBlockMod"><img class="ytAttributedStringImageElement" alt=""></span>&nbsp;/&nbsp;${visible}&nbsp;&nbsp;</a>`;
  const radioChannel = "/channel/UC0123456789012345678901";
  const koreanChannel = "/channel/UC0123456789012345678902";
  const closing = "\n\nCanonical closing line belongs to the author.";
  const playerText =
    richHead +
    ("Detailed episode paragraph keeps multiple sentences in context. ".repeat(9) + "\n\n")
      .repeat(12)
      .slice(0, 4730 - richHead.length - closing.length) +
    closing;
  assert.equal(playerText.length, 4730);
  const richHtml = playerText
    .replace("why this", "<span>why this</span>")
    .replace(
      "https://youtu.be/fixture0094",
      '<a href="/watch?v=fixture0094"><span>Episode replay</span></a>'
    )
    .replace(
      "https://example.com/resources",
      '<a href="/redirect?q=https%3A%2F%2Fexample.com%2Fresources">Example resources</a>'
    )
    .replace("author@example.org", '<a href="mailto:author@example.org">author@example.org</a>')
    .replace("#demo", '<a href="/hashtag/demo">#demo</a>')
    .replace("@fixture", '<a href="/@fixture">Fixture creator</a>')
    .replace("0:42", '<a href="?t=42">0:42</a>')
    .replace("👩🏽‍💻", '<img alt="👩🏽‍💻">')
    .replaceAll(
      "https://www.youtube.com/@Radio_Fixture",
      channelCard(radioChannel, "@Radio_Fixture", "@radio_fixture")
    )
    .replace(
      "https://www.youtube.com/@%EB%B0%B0%ED%85%90",
      channelCard(koreanChannel, "@배텐", "@배텐")
    )
    .replace(
      "https://www.youtube.com" + radioChannel + "/join",
      channelCard(radioChannel + "/join", "@Radio_Fixture", "@radio_fixture")
    )
    .replace(
      tiktokUrl,
      `<a class="ytAttributedStringLink" href="${tiktokHref}" aria-label="TikTok Channel Link: ive.official">&nbsp;<span class="ytAttributedStringInlineBlockMod"><img class="ytAttributedStringImageElement" alt=""></span>&nbsp;/&nbsp;ive.official&nbsp;&nbsp;</a>`
    )
    .replaceAll("\n", "<br>");
  const firstPreview = playerText.slice(0, 62) + "…";
  const makePlayer = `(videoId, shortDescription) => {
    let player = document.getElementById("movie_player");
    if (!player) {
      player = document.body.appendChild(document.createElement("div"));
      player.id = "movie_player";
    }
    player.getPlayerResponse = () => ({ videoDetails: { videoId, shortDescription } });
    player.getVideoData = () => ({ video_id: videoId });
    window.ytInitialPlayerResponse = { videoDetails: { videoId: "fixture0090", shortDescription } };
  }`;
  const canonicalId = "fixture0091";
  const installCanonical = `${install}
    document.getElementById("description")?.remove();
    installDescription(${JSON.stringify(richHtml)});
    ${preview}.textContent = ${JSON.stringify(firstPreview)};
    (${makePlayer})(${JSON.stringify(canonicalId)}, ${JSON.stringify(playerText)});`;
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=${canonicalId}");
    ${owner}.setAttribute("video-id", "${canonicalId}");
    ${installCanonical}
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() =>
    read(
      `${collapse}?.hidden && ${full}.textContent === "" && ${preview}.textContent.length === 63`
    )
  );
  const beforeCanonical = await readWorker("longDescCalls.length");
  const isolated = await readIsolated();
  const started = await isolated("YTT.WatchDescriptionDiagnostics.start()");
  assert.equal(started.ok, true);
  assert.equal(started.expanded, false);
  const feedbackContains = async (text) => {
    const { root: documentNode } = await command("DOM.getDocument", { depth: 0 }, page);
    const { nodeId } = await command(
      "DOM.querySelector",
      {
        nodeId: documentNode.nodeId,
        selector: "ytt-page-translation-button"
      },
      page
    );
    const { node } = await command("DOM.describeNode", { nodeId, depth: 4, pierce: true }, page);
    return JSON.stringify(node.shadowRoots).includes(text);
  };
  await readWorker("longDescDelayMs = 80; true");
  await floating();
  await until(() =>
    readWorker(
      `longDescCalls.slice(${beforeCanonical}).some(parts => parts.includes(${JSON.stringify(openingSentence)}))`
    )
  );
  assert.equal(await read(`${full}.textContent`), "");
  assert.equal(await feedbackContains("翻译完成"), false);
  await until(
    () =>
      read(`${preview}.textContent.startsWith("译 Opening notes") && ${toggle}?.hidden === false`),
    10000
  );
  await until(() => feedbackContains("翻译完成"));
  const afterCanonical = await readWorker("longDescCalls.length");
  const batches = await readWorker(`longDescCalls.slice(${beforeCanonical})`);
  const submittedParts = batches.flat();
  assert.ok(batches.length > 1);
  assert.ok(submittedParts.includes(openingSentence));
  assert.ok(submittedParts.includes(closing.trim()));
  assert.ok(submittedParts.some((part) => part.includes("日本語と中文. English and 한국어.")));
  assert.ok(submittedParts.reduce((sum, part) => sum + part.length, 0) > 4300);
  assert.doesNotMatch(submittedParts.join(" "), /youtu\.be|example\.com|#demo|@fixture|0:42|👩🏽‍💻/u);

  // Recreate the native rewrite hazard. Each stage gets a paint opportunity, and
  // the reused node at the end is also rewritten via characterData.
  const hoverPoint = await read(`(() => {
    const { x, y } = ${preview}.getBoundingClientRect();
    return { x: x + 4, y: y + 4 };
  })()`);
  await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...hoverPoint }, page);
  const race = await read(`(async () => {
    const generated = ${JSON.stringify(playerText)};
    const lengths = [0, 4730, 133, 66, 32, 48, 57, 61, 63];
    const states = [];
    const nodeIds = new Set();
    let writes = 0;
    let restored = 0;
    const wrapper = ${root}.querySelector("#snippet");
    const observe = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type !== "characterData") continue;
        if (record.target.data.startsWith("译 Opening notes")) {
          writes++;
        } else if (record.oldValue?.startsWith("译 Opening notes") &&
          !window.nativeSnippetValues.has(record.target.data)) {
          restored++;
        }
      }
    });
    window.nativeSnippetValues = new Set();
    observe.observe(wrapper, { subtree: true, childList: true, characterData: true, characterDataOldValue: true });
    const frame = () => new Promise(requestAnimationFrame);
    for (const length of lengths) {
      const source = length === 4730 ? generated : length ? generated.slice(0, length - 1) + "…" : "";
      window.nativeSnippetValues.add(source);
      let node = wrapper.querySelector("#attributed-snippet-text");
      if (length === 61) {
        node.firstChild.data = source;
      } else {
        const next = document.createElement("span");
        next.id = node.id;
        if (source) next.append(document.createTextNode(source));
        node.replaceWith(next);
        node = next;
      }
      nodeIds.add(node);
      await frame();
      states.push({ length, current: node.textContent.startsWith("译 Opening notes"), empty: !node.textContent });
    }
    const settledWrites = writes;
    await frame();
    await frame();
    observe.disconnect();
    return { states, nodeCount: nodeIds.size, writes, restored, settledWrites };
  })()`);
  assert.deepEqual(
    race.states.map(({ length }) => length),
    [0, 4730, 133, 66, 32, 48, 57, 61, 63]
  );
  assert.ok(
    race.states.every(({ length, current, empty }) => (length ? current : empty)),
    JSON.stringify(race)
  );
  assert.ok(race.nodeCount > 3);
  assert.equal(race.writes, race.settledWrites);
  assert.ok(race.writes <= 10, JSON.stringify(race));
  assert.equal(race.restored, 0);
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);

  // The expanded target receives the full result before the first sampled paint.
  const expandedFrame = await read(`(async () => {
    const expander = ${root};
    expander.querySelector("#expand").click();
    const body = ${full};
    window.linkSnapshot = [...body.querySelectorAll("a")];
    window.linkClicks = 0;
    window.linkSnapshot[0].addEventListener("click", (e) => { e.preventDefault(); window.linkClicks++; });
    await new Promise(requestAnimationFrame);
    return body.textContent.startsWith("译 Opening notes") && body.textContent.includes("译 Canonical closing line");
  })()`);
  assert.equal(expandedFrame, true);
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);
  const rich = await read(`(() => {
    const body = ${full};
    const anchors = [...body.querySelectorAll("a")];
    anchors[0].click();
    return {
      sameNodes: anchors.every((node, index) => node === window.linkSnapshot[index]),
      links: anchors.map((node) => [node.getAttribute("href"), node.textContent]),
      breaks: body.querySelectorAll("br").length,
      emoji: body.querySelector("img").alt,
      clicks: window.linkClicks,
      multilingual: body.textContent.includes("译 日本語と中文. English and 한국어."),
      tiktokIcon: anchors[10].querySelector("img")?.alt === "",
      surroundingText: body.textContent.includes("译 IVE TikTok:") &&
        body.textContent.includes("译 After the social link.")
    };
  })()`);
  assert.deepEqual(rich.links, [
    ["/watch?v=fixture0094", "Episode replay"],
    ["/redirect?q=https%3A%2F%2Fexample.com%2Fresources", "Example resources"],
    ["mailto:author@example.org", "author@example.org"],
    ["/hashtag/demo", "#demo"],
    ["/@fixture", "Fixture creator"],
    ["?t=42", "0:42"],
    [radioChannel, "\u00a0\u00a0\u00a0/\u00a0@radio_fixture\u00a0\u00a0"],
    [koreanChannel, "\u00a0\u00a0\u00a0/\u00a0@배텐\u00a0\u00a0"],
    [radioChannel, "\u00a0\u00a0\u00a0/\u00a0@radio_fixture\u00a0\u00a0"],
    [radioChannel + "/join", "\u00a0\u00a0\u00a0/\u00a0@radio_fixture\u00a0\u00a0"],
    [tiktokHref, "\u00a0\u00a0/\u00a0ive.official\u00a0\u00a0"]
  ]);
  assert.deepEqual(
    { ...rich, links: undefined, breaks: undefined },
    {
      sameNodes: true,
      links: undefined,
      breaks: undefined,
      emoji: "👩🏽‍💻",
      clicks: 1,
      multilingual: true,
      tiktokIcon: true,
      surroundingText: true
    }
  );
  assert.equal(rich.breaks, (playerText.match(/\n/g) || []).length);
  for (const [index, attribute, value, originalValue] of [
    [
      6,
      "aria-label",
      "YouTube Channel Link: @someone_else",
      "YouTube Channel Link: @Radio_Fixture"
    ],
    [6, "force-new-state", "false", "true"],
    [6, "href", radioChannel + "/join", radioChannel],
    [8, "href", "/channel/UC0123456789012345678903", radioChannel],
    [10, "href", redirectTo("https://www.tiktok.com/@other.official"), tiktokHref]
  ]) {
    // Reset the shared same-frame repair budget before each independent DOM mutation.
    await read("new Promise(requestAnimationFrame).then(() => true)");
    await read(`(() => {
      const body = ${full};
      body.innerHTML = ${JSON.stringify(richHtml)};
      body.querySelectorAll("a")[${index}].setAttribute(${JSON.stringify(attribute)}, ${JSON.stringify(value)});
    })()`);
    await until(() => read(`${toggle}.hidden && ${full}.textContent.startsWith("Opening notes")`));
    await read(`${full}.querySelectorAll("a")[${index}].setAttribute(
      ${JSON.stringify(attribute)},
      ${JSON.stringify(originalValue)}
    ); true`);
    await until(() =>
      read(`!${toggle}.hidden && ${full}.textContent.includes("译 Canonical closing line")`)
    );
  }
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);
  const collapseBurst = await read(`(async () => {
    const snippet = ${preview};
    let writes = 0;
    const observer = new MutationObserver((records) => {
      writes += records.filter(({ target }) => target.data.startsWith("译 Opening notes")).length;
    });
    observer.observe(snippet, { subtree: true, characterData: true });
    ${collapse}.click();
    for (let length = 27; length < 57; length++) {
      snippet.replaceChildren(document.createTextNode(${JSON.stringify(openingSentence)}.slice(0, length) + "…"));
      await Promise.resolve();
    }
    const interimWrites = writes;
    snippet.replaceChildren(document.createTextNode(${JSON.stringify(firstPreview)}));
    await new Promise(requestAnimationFrame);
    const firstFrame = snippet.textContent.startsWith("译 Opening notes");
    await new Promise(requestAnimationFrame);
    observer.disconnect();
    return { interimWrites, firstFrame, writes };
  })()`);
  assert.deepEqual(collapseBurst, { interimWrites: 0, firstFrame: true, writes: 1 });
  await until(() =>
    read(`${collapse}.hidden && ${preview}.textContent.startsWith("译 Opening notes")`)
  );
  const progressiveFrame = await read(`(async () => {
    ${root}.querySelector("#expand").click();
    const body = ${full};
    body.textContent = ${JSON.stringify(openingSentence)};
    await new Promise(requestAnimationFrame);
    const translated = body.textContent === ${JSON.stringify("译 " + openingSentence)};
    body.innerHTML = ${JSON.stringify(richHtml)};
    return translated;
  })()`);
  assert.equal(progressiveFrame, true);
  await until(() => read(`${full}.textContent.includes("译 Canonical closing line")`));
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);
  await delay(330);
  await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }, page);

  const downloadPath = await mkdtemp(join(tmpdir(), "ytt-description-diagnostics-"));
  let report;
  try {
    await command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath });
    const downloaded = await isolated("YTT.WatchDescriptionDiagnostics.download()");
    assert.equal(downloaded.ok, true);
    const filename = await until(async () =>
      (await readdir(downloadPath)).find((name) =>
        /^ytt-watch-description-diagnostics-.+\.json$/.test(name)
      )
    );
    report = JSON.parse(await readFile(join(downloadPath, filename), "utf8"));
  } finally {
    await command("Browser.setDownloadBehavior", { behavior: "default" });
    await rm(downloadPath, { recursive: true, force: true });
  }
  assert.equal(report.sessionId, started.sessionId);
  assert.equal(report.playerFullChars, 4730);
  assert.equal(report.playerReference, "playerResponse");
  assert.equal(report.requests.full.translations, 1);
  assert.equal(report.requests.full.translationStatus, "accepted");
  assert.equal(report.requests.preview.translations, 0);
  assert.equal(report.firstFullRequest.origin, "player-response");
  assert.equal(report.firstFullRequest.expanded, false);
  assert.ok(report.firstFullRequest.time < report.firstExpandedAt);
  assert.equal(report.domWrites.restore, 0);
  assert.ok(report.domWrites.translate > 0);
  const event = (stage, predicate = () => true) =>
    report.events.find((item) => item.stage === stage && predicate(item.details, item.layer))
      ?.details;
  assert.equal(event("player-source").initialPlayerResponse.videoMatches, false);
  const feedback = event("feedback", ({ kind }) => kind === "done");
  assert.equal(feedback.scope, "full");
  assert.equal(feedback.view.translations, true);
  assert.equal(feedback.requests.full.translationStatus, "accepted");
  const submitted = event(
    "request",
    (details, layer) => layer === "content" && details.scope === "full" && !details.lookup
  );
  assert.equal(submitted.previewArgument, "omitted");
  assert.equal(submitted.coverage.readOverPlayer, 1);
  assert.equal(submitted.observedEngineInputChars, submitted.submittedChars);
  assert.ok(
    event(
      "work-end",
      ({ scope, status, completedBatches }) =>
        scope === "full" && status === "all-parts-valid" && completedBatches > 1
    )
  );
  assert.ok(
    event(
      "cache-write",
      ({ cacheKind, writeStatus, originalChars, cacheKindMatchesScope }) =>
        cacheKind === "description" &&
        writeStatus === "written" &&
        originalChars === 4730 &&
        cacheKindMatchesScope
    )
  );
  assert.ok(event("control-click", ({ control }) => control === "expand"));
  assert.ok(event("control-click", ({ control }) => control === "collapse"));
  assert.ok(event("pointer-enter"));
  assert.ok(event("pointer-leave"));
  assert.ok(
    event(
      "snapshot",
      ({ expanded, presentation }) => expanded && presentation === "visible-ytt-edits"
    )
  );
  assert.ok(!event("render-target", ({ status }) => status === "native-write-cycle"));
  assert.doesNotMatch(
    JSON.stringify(report),
    /Opening notes|Detailed episode|mailto:|author@example|example\.com|fixture0091/
  );
  console.log(
    `Watch player diagnostic replay: 1 full request, 0 preview requests, ${batches.length} model batches, ${race.writes} replay text writes, ${report.domWrites.translate} total translation writes, ${report.domWrites.restore} restores`
  );

  // After an unrelated route, current player identity is required before the cached result is mounted.
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=fixture0090");
    ${owner}.setAttribute("video-id", "fixture0090");
    document.getElementById("description")?.remove();
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=${canonicalId}");
    ${owner}.setAttribute("video-id", "${canonicalId}");
    ${installCanonical}
    const player = document.getElementById("movie_player");
    player.getVideoData = () => ({video_id: "fixture0090"});
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() => read(`!!${collapse}`));
  assert.equal(await read(`${preview}.textContent`), firstPreview);
  await read(`document.getElementById("movie_player").remove();
    (${makePlayer})(${JSON.stringify(canonicalId)}, ${JSON.stringify(playerText)});
    window.dispatchEvent(new Event("yt-player-updated")); true`);
  await until(() => read(`${preview}.textContent.startsWith("译 Opening notes")`));
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);
  await expand();
  await until(() => read(`${full}.textContent.includes("译 Canonical closing line")`));
  await read(`${full}.textContent = "Unrelated native content"; true`);
  await until(() => read(`${toggle}.hidden && ${full}.textContent === "Unrelated native content"`));
  await floating();
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);
  await click(collapse);
  await expand();
  await until(() => read(`${full}.textContent.includes("译 Canonical closing line")`));
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);
  await readWorker("longDescDelayMs = 0; true");

  // A new document can identify and restore the full cache while its body is still empty.
  await command("Page.reload", {}, page);
  await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
  await read(`${owner}.setAttribute("video-id", "${canonicalId}");
    ${installCanonical}
    window.dispatchEvent(new Event("yt-player-updated")); true`);
  await until(() => read(`${preview}.textContent.startsWith("译 Opening notes")`));
  assert.equal(await read(`${full}.textContent`), "");
  assert.equal(await readWorker("longDescCalls.length"), afterCanonical);
  assert.equal(
    await read('[...document.querySelectorAll("video")].every(video => video.muted)'),
    true
  );

  // A legacy DOM-only entry is only eligible with its exact old structure and semantic ranges.
  const legacyId = "fixture0095";
  const legacyText = "Legacy cached author description.";
  const visitDescription = (id, body, setup = "") =>
    read(`
    window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=${id}");
    ${owner}.setAttribute("video-id", "${id}");
    document.getElementById("description")?.remove();
    installDescription(${JSON.stringify(body)});
    ${setup}
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await visitDescription(
    legacyId,
    legacyText,
    `
    document.getElementById("movie_player")?.remove();
    ${full}.textContent = ${JSON.stringify(legacyText)};
    ${preview}.textContent = "Legacy cached…";`
  );
  await floating();
  await until(() => read(`${preview}.textContent.startsWith("译 Legacy cached")`));
  const afterLegacySeed = await readWorker("longDescCalls.length");
  assert.equal(afterLegacySeed, afterCanonical + 1);
  await visitDescription("fixture0090", "");
  await visitDescription(
    legacyId,
    legacyText,
    `
    (${makePlayer})(${JSON.stringify(legacyId)}, ${JSON.stringify(legacyText)});
    ${preview}.textContent = "Legacy cached…";`
  );
  await until(() => read(`!!${collapse}`));
  assert.equal(await read(`${preview}.textContent`), "Legacy cached…");
  await expand();
  await until(() => read(`${full}.textContent === "译 Legacy cached author description."`));
  assert.equal(await readWorker("longDescCalls.length"), afterLegacySeed);

  // A result can be accepted while the target still has unrelated text. It must
  // survive this mismatch and become visible without a second model request.
  const unmappedId = "fixture0096";
  const unmappedText = "Detailed episode opens with another full author sentence.";
  await visitDescription(
    unmappedId,
    unmappedText,
    `
    (${makePlayer})(${JSON.stringify(unmappedId)}, ${JSON.stringify(unmappedText)});
    ${preview}.textContent = "Unrelated first mount";`
  );
  await readWorker("longDescDelayMs = 200; true");
  await floating();
  await until(() => readWorker(`longDescCalls.length > ${afterLegacySeed}`));
  await expand();
  await click(collapse);
  await until(() => feedbackContains("暂时无法显示简介译文"));
  assert.equal(await feedbackContains("翻译完成"), false);
  assert.equal(await read(`${preview}.textContent`), "Unrelated first mount");
  await read(`${preview}.textContent = "Detailed episode opens…"; true`);
  await until(() => read(`${preview}.textContent.startsWith("译 Detailed episode opens")`));
  await expand();
  await until(() =>
    read(`${full}.textContent === "译 Detailed episode opens with another full author sentence."`)
  );
  assert.equal(await readWorker("longDescCalls.length"), afterLegacySeed + 1);
  await floating();
  await until(() => feedbackContains("翻译完成"));
  await read(`${full}.textContent = "Mismatched expanded author body"; true`);
  await until(() => read(`${toggle}.hidden === true`));
  await floating();
  await until(() => feedbackContains("暂时无法显示简介译文"));
  assert.equal(await readWorker("longDescCalls.length"), afterLegacySeed + 1);
  await readWorker("longDescDelayMs = 0; true");

  // Case B: Mid-flight original toggle during delayed full translation must not be overridden when full batches return.
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=fixture0092");
    ${owner}.setAttribute("video-id", "fixture0092");
    document.getElementById("description")?.remove();
    installDescription(${JSON.stringify(longFullContent)});
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() => read(`${collapse}?.hidden === true && ${full}.textContent === ""`));
  await floating();
  await until(() =>
    read(`${preview}.textContent.startsWith("译 Opening notes") && ${toggle}?.hidden === false`)
  );
  await until(() => feedbackContains("展开简介后自动翻译"));
  assert.equal(await feedbackContains("翻译完成"), false);
  const beforeFallbackHover = await readWorker("longDescCalls.length");
  await read(`${preview}.textContent = "Unrelated temporary preview"; true`);
  await delay(60);
  assert.equal(await readWorker("longDescCalls.length"), beforeFallbackHover);
  await read(`${preview}.innerHTML = ${JSON.stringify(sample + "…")}; true`);
  await until(() => read(`${preview}.textContent.startsWith("译 Opening notes")`));
  assert.equal(await readWorker("longDescCalls.length"), beforeFallbackHover);
  await readWorker("longDescDelayMs = 140; true");
  await expand();
  await until(() =>
    read(`${collapse}?.hidden === false && ${toggle}?.hidden === false && ${full}.textContent.startsWith("译 Opening notes")`)
  );
  assert.equal(await read(`${toggle}.textContent`), "查看简介原文");
  // User explicitly switches to original while full translation batches are still in flight.
  await click(toggle);
  assert.equal(await read(`${toggle}.textContent`), "显示简介译文");
  assert.match(await read(`${full}.textContent`), /^Opening notes/);
  const callsDuringMidToggle = await readWorker("longDescCalls.length");
  await until(() => readWorker("sharedTranslationRequests.pending().active === 0"), 10000);
  await delay(80);
  // Full translation finished in background, but user's original intent must be respected.
  assert.match(await read(`${full}.textContent`), /^Opening notes/);
  assert.doesNotMatch(await read(`${full}.textContent`), /译 Section 21:/);
  assert.equal(await read(`${toggle}.textContent`), "显示简介译文");
  await until(() => feedbackContains("翻译完成"));
  const callsAfterMidToggle = await readWorker("longDescCalls.length");
  assert.ok(callsAfterMidToggle > callsDuringMidToggle);
  // Switching back to translation reuses completed full translation with zero new API calls.
  await click(toggle);
  await until(() => read(`${full}.textContent.includes("译 Section 21:") && ${toggle}.textContent === "查看简介原文"`));
  assert.equal(await readWorker("longDescCalls.length"), callsAfterMidToggle);

  // Case C: Full translation failure after preview success must hide toggle over original expanded body and converge cleanly.
  await readWorker("longDescDelayMs = 40; longDescFailFull = true; true");
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=fixture0093");
    ${owner}.setAttribute("video-id", "fixture0093");
    document.getElementById("description")?.remove();
    installDescription(${JSON.stringify(longFullContent)});
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() => read(`${collapse}?.hidden === true && ${full}.textContent === ""`));
  await floating();
  await until(() =>
    read(`${preview}.textContent.startsWith("译 Opening notes") && ${toggle}?.hidden === false`)
  );
  await expand();
  await until(() => readWorker("sharedTranslationRequests.pending().active === 0"), 10000);
  await until(() => read(`${toggle}.hidden === true && ${full}.textContent.startsWith("Opening notes")`));
  await until(() => feedbackContains("翻译失败"));
  assert.equal(await read(`${collapse}.hidden`), false);
  // Observer must converge with zero retry loops after failure.
  await read(`(() => {
    window.__yttFailMutations = 0;
    window.__yttFailObs = new MutationObserver(() => { window.__yttFailMutations++; });
    window.__yttFailObs.observe(${root}, { subtree: true, childList: true, characterData: true, attributes: true });
  })()`);
  const callsAfterFail = await readWorker("longDescCalls.length");
  await delay(120);
  assert.equal(await read("window.__yttFailMutations"), 0);
  assert.equal(await readWorker("longDescCalls.length"), callsAfterFail);
  await read("window.__yttFailObs.disconnect(); true");
  // Collapsing back restores cached preview translation and toggle; re-expanding after clearing failure waits for user action, then succeeds.
  await click(collapse);
  await until(() => read(`${collapse}.hidden && ${toggle}.hidden === false && ${preview}.textContent.startsWith("译 Opening notes")`));
  await readWorker("longDescFailFull = false; longDescDelayMs = 0; true");
  await expand();
  await delay(80);
  assert.equal(await read(`${toggle}.hidden`), true);
  assert.equal(await readWorker("longDescCalls.length"), callsAfterFail);
  await floating();
  await until(() => read(`${full}.textContent.includes("译 Section 21:") && ${toggle}.hidden === false && ${toggle}.textContent === "查看简介原文"`), 10000);

  assert.equal(await read('document.querySelectorAll(".ytt-description-actions").length'), 1);
  assert.equal(
    await read('[...document.querySelectorAll("video")].every(v => v.muted)'),
    true
  );
  await readWorker("longDescDelayMs = 250; longDescFailFull = true; true");
  await visitDescription("fixture0097", longFullContent);
  await floating();
  await until(() => feedbackContains("展开简介后自动翻译"));
  const beforeDelayedNavigation = await readWorker("longDescCalls.length");
  await expand();
  await until(() => readWorker(`longDescCalls.length > ${beforeDelayedNavigation}`));
  await visitDescription(
    "fixture0098",
    "",
    `
    document.getElementById("description").remove();
    document.getElementById("movie_player")?.remove();
  `
  );
  const currentWorld = await readIsolated();
  assert.equal(
    await currentWorld("YTT.VideoDescriptionTranslation.translateLoaded()"),
    "no-candidate"
  );
  await visitDescription(
    "fixture0099",
    "0:42",
    `
    (${makePlayer})("fixture0099", "0:42");
    ${preview}.textContent = "0:42";
  `
  );
  await floating();
  // 简介只有时间戳，无需翻译，其他场景成功时显示统一完成提示。
  await until(() => feedbackContains("翻译完成"));
  assert.equal(await (await readIsolated())("YTT.VideoDescriptionTranslation.translateLoaded()"), "unchanged");
  await until(() => readWorker("sharedTranslationRequests.pending().active === 0"));
  assert.equal(await feedbackContains("翻译失败"), false);
  assert.equal(await readWorker("longDescCalls.length"), beforeDelayedNavigation + 1);
  await readWorker('(async () => { await updateApiKey(""); await clearTranslationCache(); globalThis.fetch = descriptionOriginalFetch2; return true; })()');
  console.log(
    "Video description: native controls, diagonal symmetry, narrow layout, deferred full text, protected links, batches, settings, cache and SPA verified"
  );
}
