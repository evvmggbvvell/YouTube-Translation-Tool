import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const toggle = ".ytt-chat-composer-toggle";
const panel = ".ytt-chat-composer";
const original = "#input";
const preview = panel + " .ytt-comment-inline-text";
const copiedStatus = preview + " .ytt-comment-inline-copied";
const copyAgain = preview + " .ytt-chat-composer-copy-again";
const select = panel + " select";
const translate = panel + " .ytt-chat-composer-translate";
const replace = panel + " .ytt-chat-composer-replace";
const expand = panel + " .ytt-comment-inline-toggle";
const emojiControl = "#emoji-picker-button";
const emojiPicker = "#emoji-picker";
const toolbar = ".ytt-live-chat-header-controls";
const toolbarSwitch = ".ytt-live-chat-switch";
const toolbarStatus = ".ytt-live-chat-feedback";

export const chatFixture = `
<style>
  yt-live-chat-renderer, yt-live-chat-header-renderer, yt-live-chat-item-list-renderer,
  yt-live-chat-message-input-renderer, yt-live-chat-text-message-renderer,
  yt-live-chat-paid-message-renderer { display: block; }
  [hidden] { display: none !important; }
  #primary-content { display:flex; align-items:center; }
  #view-selector { display:flex; align-items:center; }
  #view-selector #arrow { flex:none; }
  #view-selector #label { white-space:nowrap; }
  #title { margin:0; white-space:nowrap; }
  #native-header-actions { display:flex; flex:none; }
  #native-header-actions button { height:32px; }
  #item-scroller { height: 180px; overflow: auto; }
</style>
<yt-live-chat-renderer>
  <div id="chat-messages" style="display:flex;flex-direction:column">
    <yt-live-chat-header-renderer style="display:flex;align-items:center;justify-content:space-between;padding-block:4px">
      <div id="primary-content"><button id="view-selector" type="button"><span id="label">Top chat</span><span id="arrow">▾</span></button></div>
      <div id="native-header-actions"><button type="button">☆ 0XP</button><button type="button">⋮</button><button type="button">×</button></div>
    </yt-live-chat-header-renderer>
    <div id="contents">
      <yt-live-chat-item-list-renderer>
        <div id="item-scroller">
          <div id="items">
            <yt-live-chat-text-message-renderer id="msg-ko-1">
              <yt-img-shadow id="author-photo"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></yt-img-shadow>
              <div id="content">
                <yt-live-chat-author-chip><span id="author-name">@Minji<span id="chip-badges">★</span></span></yt-live-chat-author-chip>
                <span id="message-container"><span id="message" dir="auto">안녕하세요 오늘 방송 최고예요 <img class="emoji" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="🎉" shared-tooltip-text=":party:"></span></span>
              </div>
              <div id="menu"><button id="menu-button" type="button">⋮</button></div>
            </yt-live-chat-text-message-renderer>
            <yt-live-chat-paid-message-renderer id="msg-ja-paid">
              <div id="header"><div id="purchase-amount">¥1,000</div><span id="author-name">@Ken</span></div>
              <div id="content"><span id="message" dir="auto">いつも応援しています！</span></div>
            </yt-live-chat-paid-message-renderer>
            <yt-live-chat-text-message-renderer id="msg-emoji-only">
              <div id="content"><span id="author-name">@EmojiFan</span><span id="message" dir="auto"><img class="emoji" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="🔥"></span></div>
            </yt-live-chat-text-message-renderer>
          </div>
        </div>
      </yt-live-chat-item-list-renderer>
    </div>
  </div>
  <yt-live-chat-restricted-participation-renderer hidden>Join to chat</yt-live-chat-restricted-participation-renderer>
  <div id="input-area">
    <yt-live-chat-message-input-renderer>
      <div id="fixture-composer-row" style="display:flex;align-items:end">
        <div id="input-container" style="display:flex;align-items:end;flex:1;min-width:0">
          <div id="input" contenteditable="true" aria-label="Chat" style="flex:1;min-width:0;min-height:24px;white-space:pre-wrap;overflow-wrap:anywhere"></div>
          <yt-icon-button id="emoji-picker-button" style="display:flex;flex:none">
            <button type="button" aria-expanded="false" style="width:26px;height:26px;padding:0"><svg width="17" height="17" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor"/></svg></button>
          </yt-icon-button>
        </div>
        <span id="send-button"><button disabled>Send</button></span>
      </div>
      <yt-emoji-picker-renderer id="emoji-picker" hidden><button type="button">🎉</button></yt-emoji-picker-renderer>
    </yt-live-chat-message-input-renderer>
  </div>
</yt-live-chat-renderer>
<script>
  let sent = 0;
  let edited = 0;
  let menuClicks = 0;
  let emojiClicks = 0;
  const fixtureParams = new URLSearchParams(location.search);
  if (fixtureParams.has("headerWidth")) {
    const header = document.querySelector("yt-live-chat-header-renderer");
    header.style.width = fixtureParams.get("headerWidth") + "px";
    const title = document.querySelector("#label");
    title.textContent = fixtureParams.get("headerTitle");
    if (fixtureParams.get("headerDark") === "true") document.documentElement.setAttribute("dark", "");
    if (location.pathname.endsWith("_replay")) {
      const replayTitle = document.createElement("span");
      replayTitle.id = "title";
      replayTitle.textContent = title.textContent;
      document.querySelector("#primary-content").replaceWith(replayTitle);
      header.querySelectorAll("#native-header-actions button").forEach(button => button.style.height = "28px");
    }
    window.nativeChatHeaderHeight = header.getBoundingClientRect().height;
    window.nativeChatHeaderDpr = devicePixelRatio;
  }
  const sendButton = () => document.querySelector("#send-button button");
  document.addEventListener("input", ({target, isTrusted}) => {
    if (target.id === "input" && isTrusted) {
      edited++;
      sendButton().disabled = !target.textContent.trim();
    }
  });
  document.addEventListener("click", ({target}) => {
    if (target === sendButton()) { sent++; }
    if (target.id === "menu-button") { menuClicks++; }
    const emojiButton = target.closest("#emoji-picker-button button");
    if (emojiButton) {
      emojiClicks++;
      const picker = document.querySelector("#emoji-picker");
      setTimeout(() => {
        picker.hidden = !picker.hidden;
        emojiButton.setAttribute("aria-expanded", String(!picker.hidden));
      }, 0);
    }
  });
  document.addEventListener("keydown", ({target, key}) => {
    if (target.id === "input" && key === "Enter") { sent++; }
  });
</script>`;

export async function compareLiveChatTriggers({
  read,
  isolated,
  click,
  until,
  setIntervalMs,
  model
}) {
  await setIntervalMs(200);
  const stats = () => isolated("YTT.LiveChatReceiverTranslation.getStats()");
  const clear = () => read('document.querySelector("#items").replaceChildren(); true');
  const add = (label, entries) =>
    read(`(() => {
      const list = document.querySelector("#items");
      for (const [id, body, hidden] of ${JSON.stringify(entries)}) {
        const row = document.createElement("yt-live-chat-text-message-renderer");
        row.id = "equivalence-" + id;
        row.hidden = Boolean(hidden);
        row.style.height = "16px";
        const text = document.createElement("span");
        text.id = "message";
        text.textContent = body === "!" ? "🔥" : "한국어 equivalence ${label} " + body;
        row.append(text);
        list.append(row);
      }
      return true;
    })()`);
  const marks = () =>
    read(`[...document.querySelectorAll("#items > *")].map(row => [
      row.id.slice("equivalence-".length), !!row.querySelector(".ytt-live-chat-translation")
    ])`);
  async function sample(source) {
    await clear();
    await add(source, [["warm", "seed"]]);
    await click(toolbarSwitch);
    await until(() =>
      read('!!document.querySelector("#equivalence-warm .ytt-live-chat-translation")')
    );
    await click(toolbarSwitch);
    await clear();
    {
      // Drive the real interval callback with four controlled clock beats.
      await isolated(`(() => {
        const set = window.setInterval;
        const clear = window.clearInterval;
        const token = -987654;
        window.setInterval = (fn, ms, ...args) => {
          if (ms !== 200) return set(fn, ms, ...args);
          window.equivalenceTick = fn;
          return token;
        };
        window.clearInterval = (id) => {
          if (id === token) delete window.equivalenceTick;
          else clear(id);
        };
        window.restoreEquivalenceClock = () => {
          window.setInterval = set;
          window.clearInterval = clear;
        };
        return true;
      })()`);
      await click(toolbarSwitch);
      await until(() => isolated('typeof window.equivalenceTick === "function"'));
    }
    const before = await stats();
    await read(`(() => {
      window.equivalenceFinished = null;
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (document.querySelectorAll("#items .ytt-live-chat-translation").length === 6) {
          window.equivalenceFinished = Math.round(performance.now() - start);
          observer.disconnect();
        }
      });
      observer.observe(document.querySelector("#items"), {childList:true, subtree:true});
      return true;
    })()`);
    const started = performance.now();
    for (const [tick, rows] of [
      [
        0,
        [
          ["cached", "seed"],
          ["a", "a"],
          ["duplicate", "a"],
          ["emoji", "!"],
          ["hidden", "hidden", true]
        ]
      ],
      [
        1,
        [
          ["b", "b"],
          ["c", "c"]
        ]
      ],
      [2, [["d", "d"]]],
      [3, []]
    ]) {
      await delay(Math.max(0, started + tick * 200 - performance.now()));
      await add(source, rows);
      await isolated("window.equivalenceTick(); true");
    }
    await until(() => read("window.equivalenceFinished"));
    const after = await stats();
    const rows = await marks();
    const engine = await model(source);
    const report = {
      detected: after.detected - before.detected,
      scans: after.fullScans - before.fullScans,
      candidates: after.eligible - before.eligible,
      modelCalls: engine.calls,
      modelTexts: engine.texts,
      cacheHits: after.cacheHits - before.cacheHits,
      rendered: rows.filter(([, translated]) => translated).map(([id]) => id),
      duplicates: engine.texts.length - new Set(engine.texts).size,
      unprocessed: rows.filter(([, translated]) => !translated).map(([id]) => id)
    };
    const completionMs = await read("window.equivalenceFinished");
    await click(toolbarSwitch);
    await isolated("window.restoreEquivalenceClock(); true");
    return { report, completionMs };
  }
  const firstRun = await sample("first");
  const secondRun = await sample("second");
  assert.deepEqual(secondRun.report, firstRun.report);
  const report = secondRun.report;
  assert.equal(report.scans, 4);
  assert.equal(report.detected, 24);
  assert.equal(report.candidates, 4);
  assert.equal(report.cacheHits, 1);
  assert.deepEqual(report.modelTexts, ["a", "b", "c", "d"]);
  assert.deepEqual(report.rendered, ["cached", "a", "duplicate", "b", "c", "d"]);
  assert.equal(report.duplicates, 0);
  assert.deepEqual(report.unprocessed, ["emoji", "hidden"]);
  assert.ok(Math.abs(secondRun.completionMs - firstRun.completionMs) < 250);
  console.log("LIVE SCAN REPEATABILITY", JSON.stringify({ firstRun, secondRun }));
}

export async function testLiveChat({
  read,
  readContent,
  readWorker,
  command,
  page,
  until,
  youtube,
  videoId,
  headerOnly = false,
  draftOnly = false,
  targetId
}) {
  await readWorker(`globalThis.chatRequests = [];
    globalThis.chatOutput = null; globalThis.holdChat = false;
    globalThis.liveTitleRequests = [];
    globalThis.fetch = async (url, options) => {
      const {model, messages} = JSON.parse(options.body);
      if (!options.headers.Authorization?.startsWith("Bearer ") ||
          url !== "https://api.deepseek.com/chat/completions") { return new Response("", {status: 401}); }
      const input = JSON.parse(messages[1].content);
      if (input.itemsToTranslate) {
        liveTitleRequests.push(...input.itemsToTranslate.map(({text}) => text));
        const translations = input.itemsToTranslate.map(({id, text}) => ({id, translatedText: "译文 " + text}));
        return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({translations})}}]});
      }
      chatRequests.push({model, messages});
      if (holdChat) { await new Promise(resolve => { globalThis.releaseChat = resolve; }); }
      const {chat} = input;
      return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({
        translation: chatOutput ?? "訳 " + chat
      })}}]});
    }; true`);
  const go = (path) => command("Page.navigate", { url: youtube + path }, page);
  const node = (selector, embedded = false) =>
    `${embedded ? 'document.querySelector("iframe")?.contentDocument?' : "document"}.querySelector(${JSON.stringify(selector)})`;
  const click = async (selector, embedded = false) => {
    const { x, y } = await read(`(() => {
      const element = ${node(selector, embedded)};
      element.scrollIntoView({block: "nearest"});
      const box = element.getBoundingClientRect();
      const frame = ${embedded ? 'document.querySelector("iframe").getBoundingClientRect()' : "{x:0,y:0}"};
      return {x: frame.x + box.x + box.width / 2, y: frame.y + box.y + box.height / 2};
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command(
        "Input.dispatchMouseEvent",
        { type, x, y, button: "left", clickCount: 1 },
        page
      );
    }
  };
  const typeDraft = async (text, embedded = false) => {
    await read(`(() => {
      const input = ${node(original, embedded)};
      input.focus();
      input.ownerDocument.getSelection().selectAllChildren(input);
      return true;
    })()`);
    await command("Input.insertText", { text }, page);
  };
  const status = () => read(`${node(panel + " .ytt-chat-composer-status")}.textContent`);

  if (draftOnly || headerOnly) {
    await readWorker(
      'chrome.storage.local.set({commentComposerModelId: "deepseek-flash", uiLanguage: "zh-CN"})'
    );
  }
  await go("/live_chat?is_popout=1&v=" + videoId);
  await until(() => read(`!!${node(toggle)} && !!${node(toolbar)}`));
  if (process.argv.includes("--live-chat-prompt-only")) {
    const pencil = panel + " .ytt-custom-prompt-btn";
    const prompt = panel + " .ytt-custom-prompt-panel";
    const heart = "yt-reaction-control-panel-overlay-view-model button";
    const sendButton = "#send-button button";
    await read(`(() => {
      const send = ${node("#send-button")};
      const right = document.createElement("div");
      const picker = document.createElement("div");
      picker.id = "picker-buttons-container";
      picker.innerHTML = \`
        <div id="picker-buttons" style="display:flex">
          <div id="product-picker"><button>﹩</button></div>
          <yt-reaction-control-panel-overlay-view-model>
            <button style="width:36px;height:36px;transform:translateX(-7px)">♥</button>
          </yt-reaction-control-panel-overlay-view-model>
        </div>
        <div id="jewels-gifts-button" hidden><button>Gift</button></div>\`;
      send.hidden = true;
      send.before(right);
      right.append(send, picker);
      document.querySelector("#input-area").style.width = "376px";
      return true;
    })()`);
    await until(() => read('!!document.querySelector("[data-ytt-right-col] #picker-buttons")'));
    const nativePositions = () =>
      read(
        `[${[toggle, emojiControl, "#product-picker", heart]
          .map((selector) => node(selector))
          .join(",")}].map(el => el.getBoundingClientRect().x)`
      );
    const nativeBefore = await nativePositions();
    const centers = [];
    async function checkAction(selector, state, expectedText, anchor = heart) {
      try {
        await until(() =>
          read(`${node(selector)}.textContent === ${JSON.stringify(expectedText)}`)
        );
      } catch (error) {
        const actual = await read(`[${node(selector)}.textContent, ${node(panel)}.hidden]`);
        const settings = await readWorker(
          'getCommentComposerLanguage("chatComposerTargetLanguage")'
        );
        throw new Error(
          `${state}: expected ${expectedText}, got ${JSON.stringify({ actual, settings })}`,
          { cause: error }
        );
      }
      const positions = await read(`(() => {
        const button = ${node(selector)};
        const center = el => {
          const rect = el.getBoundingClientRect();
          return (rect.left + rect.right) / 2;
        };
        const target = center(${node(anchor)});
        const action = center(button);
        const baseline = action - (parseFloat(getComputedStyle(button).translate) || 0);
        const rightSpace = button.parentElement.getBoundingClientRect().right -
          button.getBoundingClientRect().right;
        return {target, action, baseline, rightSpace};
      })()`);
      assert.ok(Math.abs(positions.target - positions.action) < 0.25, JSON.stringify(positions));
      assert.ok(positions.rightSpace > -0.25, JSON.stringify(positions));
      centers.push({ state, ...positions });
    }

    await click(toggle);
    await typeDraft("Chat prompt draft");
    await until(() => read(`!${node(translate)}.disabled`));
    assert.deepEqual(await nativePositions(), nativeBefore);
    await checkAction(translate, "zh-CN translate", "翻译");
    assert.ok(Math.abs(centers[0].target - centers[0].baseline) > 2);
    const selectorVisuals = () =>
      read(`(() => {
        const select = ${node(select)};
        const wrap = select.parentElement;
        const display = wrap.firstElementChild;
        const arrow = display.querySelector("svg");
        const pen = ${node(pencil + " svg")};
        const style = getComputedStyle(display);
        const wrapStyle = getComputedStyle(wrap);
        return {
          typography: [style.fontSize, style.fontWeight, style.fontFamily, style.columnGap],
          geometry: [wrapStyle.borderRadius, wrapStyle.height, arrow.clientWidth, arrow.clientHeight],
          stroke: arrow.querySelector("path").getAttribute("stroke-width"),
          overlay: [getComputedStyle(select).opacity, getComputedStyle(select).borderWidth],
          surface: wrapStyle.backgroundColor,
          ink: wrapStyle.color,
          pen: [pen.clientWidth, pen.clientHeight, getComputedStyle(pen.parentElement).backgroundColor],
          penGap: pen.getBoundingClientRect().left - wrap.getBoundingClientRect().right,
          width: wrap.clientWidth,
          name: display.firstElementChild.textContent,
          colorScheme: wrapStyle.colorScheme
        };
      })()`);
    const light = await selectorVisuals();
    assert.deepEqual(light.typography, ["13px", "500", "Roboto, Arial, sans-serif", "3px"]);
    assert.deepEqual(light.geometry, ["16px", "32px", 10, 10]);
    assert.equal(light.stroke, "1.4");
    assert.deepEqual(light.overlay, ["0", "0px"]);
    assert.deepEqual(light.pen, [16, 16, "rgba(0, 0, 0, 0)"]);
    assert.equal(light.penGap, 2);
    assert.equal(light.surface, "rgba(0, 0, 0, 0)");
    const pointer = await read(`(() => {
      const rect = ${node(select)}.getBoundingClientRect();
      return { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 };
    })()`);
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...pointer }, page);
    await until(async () => (await selectorVisuals()).surface === "rgba(0, 0, 0, 0.05)");
    await read('document.documentElement.setAttribute("dark", ""); true');
    await until(async () => (await selectorVisuals()).surface === "rgba(255, 255, 255, 0.1)");
    assert.equal((await selectorVisuals()).colorScheme, "dark");
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 }, page);
    await until(async () => (await selectorVisuals()).ink === "rgb(170, 170, 170)");
    await read('document.documentElement.removeAttribute("dark"); true');
    await readWorker('chrome.storage.local.set({commentComposerTargetLanguage:"es"})');
    await read(`const select = ${node(select)}; select.size = 2; select.focus(); true`);
    for (const type of ["keyDown", "keyUp"]) {
      await command(
        "Input.dispatchKeyEvent",
        { type, key: "ArrowDown", windowsVirtualKeyCode: 40 },
        page
      );
    }
    await until(() =>
      readWorker(
        'getCommentComposerLanguage("chatComposerTargetLanguage").then(s => s.targetLanguage === "ja")'
      )
    );
    assert.equal(
      await readWorker("getCommentComposerLanguage().then(s => s.targetLanguage)"),
      "es"
    );
    await read(`${node(select)}.removeAttribute("size"); true`);
    const japanese = await selectorVisuals();
    assert.notEqual(japanese.name, light.name);
    assert.notEqual(japanese.width, light.width);
    const switchUiLanguage = (uiLanguage) =>
      readWorker(`chrome.storage.local.set({uiLanguage:${JSON.stringify(uiLanguage)}})`);
    await switchUiLanguage("en");
    await checkAction(translate, "en translate", "Translate");
    await read(`${node("#send-button")}.hidden = false; true`);
    await switchUiLanguage("ko");
    await checkAction(translate, "ko send visible", "번역", sendButton);
    await read(`${node("#input-area")}.style.width = "320px"; true`);
    await checkAction(translate, "ko send visible 320px", "번역", sendButton);
    await read(`${node("#input-area")}.style.width = "376px"; true`);
    await read(`${node("#send-button")}.hidden = true; true`);
    await switchUiLanguage("en");
    await checkAction(translate, "en translate again", "Translate");
    const world = await readContent();
    await world(`globalThis.fixtureCopies = [];
      globalThis.failFixtureCopy = false;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async value => {
          if (failFixtureCopy) {
            throw Error("Clipboard denied");
          }
          fixtureCopies.push(value);
        } }
      }); true`);
    const layout = () =>
      read(`(() => {
      const rect = selector => {
        const {top, bottom, height, left} = document.querySelector(selector).getBoundingClientRect();
        return {top, bottom, height, left};
      };
      return {
        area: rect("#input-area"),
        input: rect("#input-container"),
        native: rect("yt-live-chat-message-input-renderer"),
        row: rect(".ytt-chat-composer-row"),
        preview: rect("${preview}"),
        prompt: rect("${prompt}"),
        language: rect(".ytt-comment-inline-lang-wrap")
      };
    })()`);
    const closeTo = (a, b) => assert.ok(Math.abs(a - b) < 0.25, `${a} vs ${b}`);
    const sameCollapsedGeometry = (base, current) => {
      closeTo(current.area.height, base.area.height);
      closeTo(current.input.top, base.input.top);
      closeTo(current.row.top, base.row.top);
    };
    const copyVisible = () => read(`!${node(copiedStatus)}.hidden && !${node(copyAgain)}.hidden`);
    const emptyByLocale = {};
    for (const [locale, text] of [
      ["zh-CN", "翻译"],
      ["ja", "翻訳"],
      ["ko", "번역"]
    ]) {
      await switchUiLanguage(locale);
      await checkAction(translate, locale + " empty", text);
      emptyByLocale[locale] = await layout();
    }
    await switchUiLanguage("en");
    await checkAction(translate, "en empty", "Translate");
    const noTranslation = await layout();
    assert.equal(noTranslation.preview.height, 0);
    await click(translate);
    await until(copyVisible);
    const single = await layout();
    sameCollapsedGeometry(noTranslation, single);
    assert.ok(single.preview.top >= single.native.bottom);
    assert.ok(single.preview.bottom <= single.row.top);
    closeTo(single.preview.height, 18.84375);
    closeTo(single.preview.left, single.language.left);
    assert.equal(await read(`${node(translate)}.hidden`), true);

    const feedbackStyle = () =>
      read(`(() => {
      const feedback = ${node(copiedStatus)};
      const icon = feedback.querySelector("svg");
      const text = getComputedStyle(feedback.lastElementChild, "::before");
      const feedbackStyle = getComputedStyle(feedback);
      const probe = document.createElement("span");
      probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      const labelProbe = probe.cloneNode();
      feedback.parentElement.before(probe);
      feedback.lastElementChild.append(labelProbe);
      const baselineDifference = labelProbe.getBoundingClientRect().bottom -
        probe.getBoundingClientRect().bottom;
      probe.remove();
      labelProbe.remove();
      return {
        baselineDifference,
        font: [text.fontFamily, text.fontSize, text.fontWeight],
        spacing: [feedbackStyle.marginInlineStart, feedbackStyle.columnGap, feedbackStyle.verticalAlign],
        icon: [icon.clientWidth, icon.clientHeight, icon.firstElementChild.getAttribute("stroke-width")],
        color: getComputedStyle(icon).color,
        label: feedback.getAttribute("aria-label")
      };
    })()`);
    const lightFeedback = await feedbackStyle();
    assert.deepEqual(lightFeedback.font, ["system-ui, sans-serif", "12px", "400"]);
    assert.deepEqual(lightFeedback.spacing, ["5.4px", "4px", "baseline"]);
    assert.deepEqual(lightFeedback.icon, [12, 12, "1.5"]);
    assert.equal(lightFeedback.color, "rgb(24, 128, 56)");
    assert.equal(lightFeedback.label, "Copied");
    closeTo(lightFeedback.baselineDifference, 0);
    for (const [locale, text] of [
      ["zh-CN", "替换"],
      ["ja", "置き換え"],
      ["ko", "바꾸기"]
    ]) {
      await switchUiLanguage(locale);
      await checkAction(replace, locale + " single", text);
      sameCollapsedGeometry(emptyByLocale[locale], await layout());
    }
    await switchUiLanguage("en");
    await checkAction(replace, "en single", "Replace");
    await read('document.documentElement.setAttribute("dark", ""); true');
    assert.equal((await feedbackStyle()).color, "rgb(109, 213, 140)");
    await read('document.documentElement.removeAttribute("dark"); true');
    await click(copyAgain);
    await until(() => world("fixtureCopies.length === 2"));
    assert.equal(await readWorker("chatRequests.length"), 1);
    await typeDraft("Multiple line preview draft");
    await until(() => read(`${node(preview)}.hidden`));
    sameCollapsedGeometry(noTranslation, await layout());
    await world("failFixtureCopy = true; true");
    await readWorker(
      `chatOutput = ${JSON.stringify("One two three four five six seven eight nine ten ".repeat(7).trim())}; true`
    );
    await click(translate);
    await until(async () => (await status()).includes("Copy"));
    assert.equal(await read(`${node(copiedStatus)}.hidden`), true);
    assert.equal(await readWorker("chatRequests.length"), 2);
    await world("failFixtureCopy = false; true");
    await click(translate);
    await until(copyVisible);
    assert.equal(await readWorker("chatRequests.length"), 2);
    const multiple = await layout();
    closeTo(multiple.input.top, single.input.top);
    assert.ok(multiple.preview.height > single.preview.height);
    assert.ok(multiple.row.top > single.row.top);
    assert.ok(multiple.preview.bottom <= multiple.row.top);
    await click(expand);
    await until(() => read(`${node(expand)}.getAttribute("aria-expanded") === "true"`));
    assert.ok((await layout()).preview.height > multiple.preview.height);
    await click(expand);
    await typeDraft("Chat prompt draft");
    await until(() => read(`${node(preview)}.hidden`));
    const cleared = await layout();
    sameCollapsedGeometry(noTranslation, cleared);
    await readWorker("chatOutput = null; chatRequests = []; true");

    await click(pencil);
    await command("Input.insertText", { text: "简短自然" }, page);
    const promptOnly = await layout();
    closeTo(promptOnly.prompt.top, promptOnly.native.bottom);
    await click(translate);
    await until(() => readWorker("chatRequests.length === 1"));
    assert.equal(await read(`!${node(prompt)}.hidden`), true);
    assert.match(await readWorker("chatRequests[0].messages[0].content"), /简短自然/);
    await until(copyVisible);
    const promptWithPreview = await layout();
    closeTo(promptWithPreview.prompt.top, promptOnly.prompt.top);
    closeTo(promptWithPreview.row.top, promptOnly.row.top);
    assert.ok(promptWithPreview.prompt.bottom <= promptWithPreview.preview.top);
    assert.ok(promptWithPreview.preview.bottom <= promptWithPreview.row.top);
    console.log(
      "Live chat composer geometry (CSS px)",
      JSON.stringify({
        noTranslation,
        single,
        multiple,
        cleared,
        promptOnly,
        promptWithPreview
      })
    );
    await until(() => read(`!${node(replace)}.hidden && !${node(replace)}.disabled`));
    await read(`${node("#send-button")}.hidden = false; true`);
    await checkAction(replace, "en insert", "Replace", sendButton);
    await click(replace);
    assert.equal(await read(`${node(original)}.innerText`), "訳 Chat prompt draft");
    assert.equal(await copyVisible(), false);
    await checkAction(replace, "en restore", "Restore original", sendButton);
    await read(`${node("#send-button")}.hidden = true; true`);
    await switchUiLanguage("ja");
    await checkAction(replace, "ja restore", "原文に戻す");
    await click(replace);
    await checkAction(replace, "ja insert again", "置き換え");
    assert.deepEqual(await nativePositions(), nativeBefore);
    console.log("Live chat action centers (CSS px)", JSON.stringify(centers));
    assert.equal(await read(`${node(original)}.innerText`), "Chat prompt draft");
    assert.equal(await copyVisible(), true);
    assert.equal(await read(`!${node(prompt)}.hidden`), true);
    assert.equal(await readWorker("chatRequests.length"), 1);

    const editGlobalPrompt = (composerCustomPrompt) =>
      readWorker(`chrome.storage.local.set(${JSON.stringify({ composerCustomPrompt })})`);
    const requests = () => readWorker("chatRequests.length");
    const copies = await world("fixtureCopies.slice()");
    await editGlobalPrompt("第一条全局指令");
    await until(() => read(`${node(preview)}.hidden`));
    assert.equal(await requests(), 1);
    assert.deepEqual(await world("fixtureCopies"), copies);
    assert.equal(await read(`${node(original)}.innerText`), "Chat prompt draft");

    await readWorker("holdChat = true; true");
    await click(translate);
    await until(() => readWorker('chatRequests.length === 2 && typeof releaseChat === "function"'));
    assert.match(await readWorker("chatRequests.at(-1).messages[0].content"), /第一条全局指令/);
    await editGlobalPrompt("最新全局指令");
    await until(() => read(`!${node(translate)}.disabled`));
    await readWorker('holdChat = false; chatOutput = "迟到的旧译文"; releaseChat(); true');
    await delay(150);
    assert.equal(await requests(), 2);
    assert.equal(await read(`${node(preview)}.hidden`), true);
    assert.deepEqual(await world("fixtureCopies"), copies);
    assert.equal(await read(`${node(original)}.innerText`), "Chat prompt draft");
    assert.equal(await read("sent"), 0);

    await readWorker('chatOutput = "当前译文"; true');
    await click(translate);
    await until(() => read(`${node(preview)}.textContent.includes("当前译文")`));
    const currentPrompt = await readWorker("chatRequests.at(-1).messages[0].content");
    assert.match(currentPrompt, /最新全局指令/);
    assert.match(currentPrompt, /简短自然/);
    await editGlobalPrompt("  最新全局指令  ");
    await delay(150);
    assert.equal(await read(`${node(preview)}.textContent.includes("当前译文")`), true);
    assert.equal(await requests(), 3);
    assert.deepEqual(await world("fixtureCopies"), [...copies, "当前译文"]);
    console.log(
      "Live chat global prompt invalidation, late response and no automatic effects passed"
    );
    await click(emojiControl + " button");
    await until(() => read(`!${node(emojiPicker)}.hidden`));
    assert.equal(await read(`!${node(prompt)}.hidden`), true);
    console.log("Live chat trusted mouse prompt, native emoji and replace/restore passed");
    return;
  }
  if (draftOnly) {
    await testDraft();
    return;
  }

  const initialToolbar = await read(`(() => {
    const header = document.querySelector("yt-live-chat-header-renderer");
    const controls = document.querySelector("${toolbar}");
    const menu = document.querySelector("#view-selector");
    const composerButton = document.querySelector("${toggle}");
    return {
      afterMenu: menu.nextElementSibling === controls && header.contains(controls),
      height: header.getBoundingClientRect().height,
      oldToolbar: Boolean(document.querySelector(".ytt-live-chat-toolbar")),
      checked: controls.querySelector("${toolbarSwitch}").getAttribute("aria-pressed"),
      buttonCount: controls.querySelectorAll("button").length,
      hasTitle: controls.querySelector("${toolbarSwitch}").hasAttribute("title"),
      label: controls.querySelector("${toolbarSwitch}").getAttribute("aria-label"),
      composerOnInputRow: composerButton.parentElement.id === "input-container",
      composerBeforeEmoji: composerButton.nextElementSibling.id === "emoji-picker-button",
      composerInEditor: document.querySelector("#input").contains(composerButton),
      composerRowHeight: document.querySelector("#fixture-composer-row").getBoundingClientRect().height
    };
  })()`);
  assert.deepEqual(initialToolbar, {
    afterMenu: true,
    height: 40,
    oldToolbar: false,
    checked: "false",
    buttonCount: 1,
    hasTitle: false,
    label: "聊天自动翻译",
    composerOnInputRow: true,
    composerBeforeEmoji: true,
    composerInEditor: false,
    composerRowHeight: 42
  });
  await until(() => read(`!${node(toolbarSwitch)}.disabled`));

  const composerRow = () =>
    read('document.getElementById("fixture-composer-row").getBoundingClientRect().height');
  await read('document.querySelector("#input").focus(); true');
  await command("Input.insertText", { text: "Single line" }, page);
  assert.equal(await composerRow(), 42);
  assert.equal(await read('document.querySelector("#send-button button").disabled'), false);
  await click(emojiControl + " button");
  await until(() => read(`!${node(emojiPicker)}.hidden`));
  assert.equal(await read("emojiClicks"), 1);
  await click(emojiControl + " button");
  await until(() => read(`${node(emojiPicker)}.hidden`));
  await read('document.querySelector("#input").focus(); true');
  await command("Input.insertText", { text: " Chat draft with emoji 😊.".repeat(35) }, page);
  assert.ok((await composerRow()) > 42);
  assert.equal(await read('document.querySelector("#input").textContent.includes("😊")'), true);
  await click("#send-button button");
  assert.equal(await read("sent"), 1);
  await read(`document.querySelector("#input").textContent = "";
    document.querySelector("#send-button button").disabled = true;
    sent = edited = 0; true`);
  assert.equal(await composerRow(), 42);

  async function testDraft() {
    await readWorker('chrome.storage.local.set({chatComposerTargetLanguage:"en"})');
    // 复现实站的点击区、SVG 画布及可见外圆三层尺寸。
    await read(`(() => {
      const input = ${node(original)};
      const field = document.createElement("yt-live-chat-text-input-field-renderer");
      input.before(field);
      field.append(input);
      field.parentElement.style.alignItems = "center";
      const style = document.createElement("style");
      style.textContent = \`
        #input-container { flex-wrap: wrap; column-gap: 6px; }
        #input-container > yt-live-chat-text-input-field-renderer { display: flex; flex: 1 1 auto; }
        #input-container #input[contenteditable] {
          max-height: 36px;
          overflow-y: auto;
          line-height: 20px;
          padding-block: 8px;
        }
        #input-container > #emoji-picker-button {
          display: grid !important;
          place-items: center;
          margin-block-start: auto;
          width: 36px;
          height: 36px;
          border-radius: 50%;
        }
        #emoji-picker-button:hover { background: var(--yt-spec-10-percent-layer, #0000000d); }
        html[dark] #emoji-picker-button:hover { background: var(--yt-spec-10-percent-layer, #ffffff1a); }
      \`;
      document.head.append(style);
      const native = ${node(emojiControl + " button")};
      native.style.width = native.style.height = "24px";
      native.style.border = "0";
      const glyph = native.querySelector("svg");
      glyph.setAttribute("viewBox", "0 0 24 24");
      glyph.setAttribute("width", "24");
      glyph.setAttribute("height", "24");
      const face = glyph.querySelector("circle");
      face.setAttribute("cx", "12");
      face.setAttribute("cy", "12");
      face.setAttribute("r", "11");
      face.setAttribute("stroke", "none");
      face.setAttribute("fill", "currentColor");
      return true;
    })()`);
    const world = await readContent();
    const calls = () => readWorker("chatRequests.length");
    const shown = (selector) => read(`!${node(selector)}.hidden`);
    const text = (selector) => read(`${node(selector)}.textContent`);
    const waitButton = (label) => until(async () => (await text(translate)) === label);
    const waitCopied = (label = "已复制") =>
      until(() =>
        read(`!${node(copiedStatus)}.hidden &&
        ${node(copiedStatus)}.getAttribute("aria-label") === ${JSON.stringify(label)}`)
      );
    const waitPanels = (draft, emoji) =>
      until(() =>
        read(
          `${node(toggle)}.getAttribute("aria-expanded") === "${draft}" &&
      ${node(panel)}.hidden === ${!draft} &&
      ${node(emojiControl + " button")}.getAttribute("aria-expanded") === "${emoji}" &&
      ${node(emojiPicker)}.hidden === ${!emoji}`
        )
      );
    const checkButtonGeometry = () =>
      read(`(() => {
        const button = ${node(toggle)};
        button.scrollIntoView({ block: "nearest" });
        const icon = button.firstElementChild.getBoundingClientRect();
        const native = ${node(emojiControl)};
        const svg = native.querySelector("svg");
        const disc = getComputedStyle(button, "::before");
        const style = getComputedStyle(button);
        const iconStyle = getComputedStyle(button.firstElementChild);
        const selected = button.getAttribute("aria-expanded") === "true";
        const ink = svg.getBBox();
        const rect = button.getBoundingClientRect();
        const nativeRect = native.getBoundingClientRect();
        const row = button.parentElement;
        const near = (a, b) => Math.abs(a - b) < 0.5;
        const center = r => r.top + r.height / 2;
        const centerX = r => r.left + r.width / 2;
        const svgRect = svg.getBoundingClientRect();
        const stacked = row.hasAttribute("data-ytt-tools-stacked");
        const hit = document.elementFromPoint(rect.right - 2, center(rect));
        return nativeRect.width === 36 &&
          near(rect.width, nativeRect.width) && near(rect.height, nativeRect.height) &&
          near(center(icon), center(rect)) &&
          (stacked
            ? near(centerX(rect), centerX(svgRect)) && rect.bottom <= nativeRect.top + 0.5
            : near(center(rect), center(nativeRect)) && near(rect.right + 4, nativeRect.left)) &&
          near(icon.width, ink.width * 0.66) && near(icon.height, ink.height * 0.66) &&
          (selected
            ? near(parseFloat(disc.width), ink.width) && near(parseFloat(disc.height), ink.height)
            : disc.content === "none") &&
          near(icon.left - rect.left, (rect.width - icon.width) / 2) &&
          style.padding === "0px" && style.transform === "none" &&
          iconStyle.padding === "0px" && iconStyle.transform === "none" &&
          row.scrollWidth <= row.clientWidth && getComputedStyle(row).flexWrap === "nowrap" &&
          style.borderRadius === "50%" && button.contains(hit);
      })()`);
    const buttonLayout = () =>
      read(`(() => {
        const button = ${node(toggle)};
        const rect = button.getBoundingClientRect();
        const icon = button.firstElementChild.getBoundingClientRect();
        const round = (n) => Math.round(n * 100) / 100;
        return {
          button: [rect.left, rect.top, rect.width, rect.height].map(round),
          icon: [icon.left, icon.top, icon.width, icon.height].map(round)
        };
      })()`);
    const pressToggle = async (type) => {
      const { x, y } = await read(`(() => {
        const rect = ${node(toggle)}.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      })()`);
      await command(
        "Input.dispatchMouseEvent",
        { type, x, y, button: "left", clickCount: 1 },
        page
      );
    };
    const background = (selector, pseudo = null) =>
      read(`getComputedStyle(${node(selector)}, ${JSON.stringify(pseudo)}).backgroundColor`);
    const hover = async (selector) => {
      const { x, y } = await read(`(() => {
        const rect = ${node(selector)}.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      })()`);
      await command("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, page);
    };
    const checkHover = async (expected) => {
      await hover(emojiControl);
      assert.equal(await background(toggle), "rgba(0, 0, 0, 0)");
      assert.equal(await background(emojiControl), expected);
      const baseline = await buttonLayout();
      await hover(toggle);
      assert.equal(await background(toggle), expected);
      assert.equal(await background(emojiControl), "rgba(0, 0, 0, 0)");
      assert.deepEqual(await buttonLayout(), baseline);
      return baseline;
    };
    const observed = await calls();
    await waitPanels(false, false);
    await until(checkButtonGeometry);
    const lightBaseline = await checkHover("rgba(0, 0, 0, 0.05)");
    const tooltipSelector = ".ytt-live-chat-tooltip";
    await until(() => read(`Boolean(${node(tooltipSelector)})`));
    const tooltipMetrics = await read(`(() => {
      const button = ${node(toggle)};
      const icon = button.firstElementChild.getBoundingClientRect();
      const tooltip = ${node(tooltipSelector)};
      const box = tooltip.getBoundingClientRect();
      const anchor = button.getBoundingClientRect();
      const style = getComputedStyle(tooltip);
      const viewWidth = document.documentElement.clientWidth || window.innerWidth;
      const overlapsIcon =
        box.left < icon.right &&
        box.right > icon.left &&
        box.top < icon.bottom &&
        box.bottom > icon.top;
      return {
        title: button.getAttribute("title"),
        paperCount: button.querySelectorAll("tp-yt-paper-tooltip").length,
        tooltipCount: document.querySelectorAll("${tooltipSelector}").length,
        label: button.getAttribute("aria-label"),
        text: tooltip.textContent,
        gap: Math.round((anchor.top - box.bottom) * 100) / 100,
        withinViewport: box.left >= 4 && box.right <= viewWidth - 4 && box.top >= 2,
        overlapsButton:
          box.left < anchor.right &&
          box.right > anchor.left &&
          box.top < anchor.bottom &&
          box.bottom > anchor.top,
        overlapsIcon,
        pointerEvents: style.pointerEvents,
        bgLight: style.backgroundColor,
        zIndex: style.zIndex
      };
    })()`);
    assert.equal(tooltipMetrics.title, null);
    assert.equal(tooltipMetrics.paperCount, 0);
    assert.equal(tooltipMetrics.tooltipCount, 1);
    assert.equal(tooltipMetrics.label, "翻译消息");
    assert.equal(tooltipMetrics.text, "翻译消息");
    assert.ok(tooltipMetrics.gap >= 6 && tooltipMetrics.gap <= 8);
    assert.equal(tooltipMetrics.withinViewport, true);
    assert.equal(tooltipMetrics.overlapsButton, false);
    assert.equal(tooltipMetrics.overlapsIcon, false);
    assert.equal(tooltipMetrics.pointerEvents, "none");
    assert.equal(tooltipMetrics.zIndex, "2002");
    await hover(emojiControl);
    assert.equal(await read(`Boolean(${node(tooltipSelector)})`), false);
    // 验证顶部 .ytt-live-chat-switch Tooltip：即使父容器高度为 0px，仍以 28px 按钮实际下边界定位。
    await until(() => read(`!${node(toolbarSwitch)}.disabled`));
    await hover(toolbarSwitch);
    await until(() => read(`Boolean(${node(tooltipSelector)})`));
    const headerTooltipMetrics = await read(`(() => {
      const controls = document.querySelector("${toolbar}");
      const button = document.querySelector("${toolbarSwitch}");
      const unifiedSwitch = !controls.querySelector(".ytt-live-chat-manual");
      const icon = (button.firstElementChild || button).getBoundingClientRect();
      const tooltip = ${node(tooltipSelector)};
      const box = tooltip.getBoundingClientRect();
      const anchor = button.getBoundingClientRect();
      const viewWidth = document.documentElement.clientWidth || window.innerWidth;
      return {
        unifiedSwitch,
        controlsHeight: controls.getBoundingClientRect().height,
        buttonHeight: anchor.height,
        hasTitle: button.hasAttribute("title"),
        text: tooltip.textContent,
        gap: Math.round((box.top - anchor.bottom) * 100) / 100,
        centerDelta: Math.abs((box.left + box.right - anchor.left - anchor.right) / 2),
        withinViewport: box.left >= 4 && box.right <= viewWidth - 4,
        overlapsButton: box.top < anchor.bottom && box.bottom > anchor.top,
        overlapsIcon: box.top < icon.bottom && box.bottom > icon.top,
        pointerEvents: getComputedStyle(tooltip).pointerEvents
      };
    })()`);
    if (headerTooltipMetrics.unifiedSwitch) {
      assert.equal(headerTooltipMetrics.controlsHeight, 0);
      assert.equal(headerTooltipMetrics.buttonHeight, 28);
      assert.equal(headerTooltipMetrics.text, "开启聊天自动翻译");
    } else {
      assert.equal(headerTooltipMetrics.text, "实时聊天翻译");
    }
    assert.equal(headerTooltipMetrics.hasTitle, false);
    assert.ok(headerTooltipMetrics.gap >= 6 && headerTooltipMetrics.gap <= 8);
    assert.ok(headerTooltipMetrics.centerDelta < 1);
    assert.equal(headerTooltipMetrics.withinViewport, true);
    assert.equal(headerTooltipMetrics.overlapsButton, false);
    assert.equal(headerTooltipMetrics.overlapsIcon, false);
    assert.equal(headerTooltipMetrics.pointerEvents, "none");
    await hover(toggle);
    console.log("LIVE COMPOSER TOOLTIP METRICS", { tooltipMetrics, headerTooltipMetrics });
    await pressToggle("mousePressed");
    assert.equal(await read(`${node(toggle)}.matches(":active")`), true);
    assert.deepEqual(await buttonLayout(), lightBaseline);
    assert.equal(await checkButtonGeometry(), true);
    await pressToggle("mouseReleased");
    await waitPanels(true, false);
    assert.deepEqual(await buttonLayout(), lightBaseline);
    await until(() => read(`!${node(select)}.disabled`));
    assert.equal(await read(`${node(translate)}.disabled`), true);
    assert.equal(await shown(preview), false);
    assert.equal(await shown(replace), false);
    assert.equal(await read(`${node(panel)}.querySelectorAll("textarea").length`), 0);
    assert.equal(
      await read(`${node(panel)}.getBoundingClientRect().top >=
      document.querySelector("#send-button").getBoundingClientRect().bottom`),
      true
    );
    assert.equal(await read(`getComputedStyle(${node(panel)}).colorScheme`), "light");
    await hover(toggle);
    assert.equal(await background(toggle), "rgba(0, 0, 0, 0.05)");
    assert.equal(await background(toggle, "::before"), "rgb(15, 15, 15)");
    assert.deepEqual(await buttonLayout(), lightBaseline);
    await hover(emojiControl);
    assert.equal(await background(toggle), "rgba(0, 0, 0, 0)");
    assert.deepEqual(await buttonLayout(), lightBaseline);
    assert.equal(await checkButtonGeometry(), true);
    await click(toggle);
    await waitPanels(false, false);
    await hover(emojiControl);
    assert.equal(await background(toggle), "rgba(0, 0, 0, 0)");
    assert.equal(await read(`getComputedStyle(${node(toggle)}, "::before").content`), "none");
    assert.deepEqual(await buttonLayout(), lightBaseline);
    assert.equal(await checkButtonGeometry(), true);
    await click(emojiControl + " button");
    await waitPanels(false, true);
    assert.equal(await checkButtonGeometry(), true);
    await click(emojiControl + " button");
    await waitPanels(false, false);
    await click(emojiControl + " button");
    await waitPanels(false, true);
    await click(toggle);
    await waitPanels(true, false);
    await click(emojiControl + " button");
    await waitPanels(false, true);
    await click(toggle);
    await waitPanels(true, false);
    assert.equal(await calls(), observed);

    await read('document.documentElement.setAttribute("dark", ""); true');
    await click(toggle);
    await waitPanels(false, false);
    const darkBaseline = await checkHover("rgba(255, 255, 255, 0.1)");
    assert.deepEqual(darkBaseline, lightBaseline);
    await until(() => read(`Boolean(${node(tooltipSelector)})`));
    const darkTooltipBg = await read(`getComputedStyle(${node(tooltipSelector)}).backgroundColor`);
    assert.notEqual(darkTooltipBg, tooltipMetrics.bgLight);
    await hover(toolbarSwitch);
    await until(() =>
      read(`${node(tooltipSelector)}?.textContent === ${JSON.stringify(headerTooltipMetrics.text)}`)
    );
    assert.equal(
      await read(`getComputedStyle(${node(tooltipSelector)}).backgroundColor`),
      darkTooltipBg
    );
    await hover(toggle);
    await pressToggle("mousePressed");
    assert.equal(await read(`${node(toggle)}.matches(":active")`), true);
    assert.deepEqual(await buttonLayout(), darkBaseline);
    await pressToggle("mouseReleased");
    await waitPanels(true, false);
    assert.deepEqual(await buttonLayout(), darkBaseline);
    assert.equal(await read(`getComputedStyle(${node(panel)}).colorScheme`), "dark");
    await hover(emojiControl);
    assert.equal(await background(toggle), "rgba(0, 0, 0, 0)");
    assert.equal(await background(toggle, "::before"), "rgb(241, 241, 241)");
    assert.deepEqual(await buttonLayout(), darkBaseline);
    assert.equal(await checkButtonGeometry(), true);
    assert.equal(
      await read(`getComputedStyle(${node(panel)}).backgroundColor`),
      "rgba(0, 0, 0, 0)"
    );
    await typeDraft("first\nsecond\nthird\nfourth");
    await until(checkButtonGeometry);
    const scrollLayout = await read(`(() => {
      const editor = ${node(original)};
      const button = ${node(toggle)};
      const row = button.parentElement;
      const send = document.querySelector("#send-button button");
      function measure() {
        editor.scrollTop = 0;
        const firstLine = document.createRange();
        firstLine.selectNodeContents(editor.firstChild);
        const firstTop = firstLine.getClientRects()[0].top;
        const bounds = editor.getBoundingClientRect();
        editor.scrollTop = editor.scrollHeight;
        return {
          firstLineVisible: firstTop >= bounds.top && firstTop < bounds.bottom,
          overflow: editor.scrollHeight > editor.clientHeight,
          maxScroll: editor.scrollTop,
          inputHeight: bounds.height,
          rowHeight: row.getBoundingClientRect().height,
          sendOffset: send.getBoundingClientRect().bottom - row.getBoundingClientRect().bottom,
          sendDisabled: send.disabled
        };
      }
      const enhanced = measure();
      button.hidden = true;
      button.classList.remove("ytt-chat-composer-toggle");
      const native = measure();
      button.classList.add("ytt-chat-composer-toggle");
      button.hidden = false;
      return { enhanced, native };
    })()`);
    assert.equal(scrollLayout.enhanced.firstLineVisible, scrollLayout.native.firstLineVisible);
    assert.equal(scrollLayout.enhanced.overflow, scrollLayout.native.overflow);
    assert.equal(scrollLayout.enhanced.maxScroll, scrollLayout.native.maxScroll);
    assert.equal(scrollLayout.enhanced.inputHeight, scrollLayout.native.inputHeight);
    assert.equal(scrollLayout.enhanced.sendDisabled, scrollLayout.native.sendDisabled);
    assert.equal(scrollLayout.enhanced.firstLineVisible, true);
    assert.equal(scrollLayout.enhanced.overflow, true);
    assert.equal(scrollLayout.enhanced.maxScroll, 44);
    assert.equal(scrollLayout.enhanced.inputHeight, 52);
    assert.ok(scrollLayout.enhanced.rowHeight >= scrollLayout.enhanced.inputHeight);
    assert.equal(scrollLayout.enhanced.sendDisabled, false);
    assert.equal(
      await read(
        `document.querySelector("#input-container").hasAttribute("data-ytt-tools-stacked")`
      ),
      true
    );
    await click(emojiControl + " button");
    await waitPanels(false, true);
    assert.equal(await checkButtonGeometry(), true);
    await click(toggle);
    await waitPanels(true, false);
    assert.equal(await checkButtonGeometry(), true);

    await readWorker('chrome.storage.local.set({uiLanguage:"en"})');
    await waitButton("Translate");
    await readWorker('chrome.storage.local.set({uiLanguage:"zh-CN"})');
    await waitButton("翻译");

    await command("Browser.grantPermissions", {
      permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
      origin: youtube
    });
    await world(`Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async () => { throw Error("Clipboard denied"); } }
    }); true`);
    await typeDraft("加油 @Kai 😊");
    assert.equal(await checkButtonGeometry(), true);
    const chooseLanguage = async (key, presses, code) => {
      await read(`${node(select)}.size = 2; ${node(select)}.focus(); true`);
      for (let press = 0; press < presses; press++) {
        for (const type of ["keyDown", "keyUp"]) {
          await command(
            "Input.dispatchKeyEvent",
            {
              type,
              key,
              windowsVirtualKeyCode: key === "ArrowDown" ? 40 : 38
            },
            page
          );
        }
      }
      await until(() => read(`${node(select)}.value === "${code}"`));
      await read(`${node(select)}.size = 0; true`);
    };
    await chooseLanguage("ArrowDown", 1, "ja");
    await click(translate);
    await until(async () => (await status()).includes("复制失败"));
    await waitButton("重新复制");
    assert.equal(await text(preview), "訳 加油 @Kai 😊");
    assert.equal(await shown(replace), true);
    assert.equal(await read(`${node(preview)}.lang`), "ja");
    const request = await readWorker("chatRequests.at(-1)");
    assert.equal(request.model, "deepseek-flash");
    assert.ok(request.messages[0].content.includes("日本語"));
    assert.ok(request.messages[0].content.includes("@提及"));
    assert.deepEqual(JSON.parse(request.messages[1].content), { chat: "加油 @Kai 😊" });
    assert.equal(await calls(), observed + 1);
    assert.equal(await text(original), "加油 @Kai 😊");
    assert.equal(await shown(expand), false);
    await click(emojiControl + " button");
    await waitPanels(false, true);
    await click(toggle);
    await waitPanels(true, false);
    assert.equal(await text(preview), "訳 加油 @Kai 😊");
    assert.equal(await calls(), observed + 1);
    await world("delete navigator.clipboard; true");
    await click(translate);
    await waitCopied();
    assert.equal(await read("navigator.clipboard.readText()"), "訳 加油 @Kai 😊");
    await read('navigator.clipboard.writeText("different")');
    await click(copyAgain);
    await until(async () => (await read("navigator.clipboard.readText()")) === "訳 加油 @Kai 😊");
    assert.equal(await calls(), observed + 1);

    const editedBefore = await read("edited");
    await world("document.execCommand = () => false; true");
    await click(replace);
    assert.match(await status(), /无法替换/);
    assert.equal(await text(replace), "替换");
    assert.equal(await text(original), "加油 @Kai 😊");
    assert.equal(await shown(preview), true);
    await world("delete document.execCommand; true");
    await click(replace);
    await until(async () => (await text(replace)) === "恢复原文");
    assert.equal(await checkButtonGeometry(), true);
    assert.deepEqual(
      await read(
        '[document.querySelector("#input").textContent, edited, sent, sendButton().disabled]'
      ),
      ["訳 加油 @Kai 😊", editedBefore + 1, 0, false]
    );
    assert.equal(await shown(preview), false);
    await click(replace);
    assert.equal(await text(original), "加油 @Kai 😊");
    assert.equal(await text(preview), "訳 加油 @Kai 😊");
    assert.equal(await text(replace), "替换");
    assert.equal(await calls(), observed + 1);
    await click(replace);
    await typeDraft("用户修改的译文");
    await waitButton("翻译");
    assert.equal(await shown(replace), false);

    await readWorker('chatOutput = "길".repeat(201); true');
    await read('document.querySelector("#input-area").style.width = "170px"; true');
    await typeDraft("聊天草稿：长文本 " + "加油 ".repeat(35));
    assert.equal(
      await checkButtonGeometry(),
      true,
      await read(`(() => {
      const button = ${node(toggle)};
      const row = button.parentElement;
      const native = ${node(emojiControl)};
      const rect = button.getBoundingClientRect();
      return JSON.stringify({
        button: rect, emoji: native.getBoundingClientRect(),
        rowWidth: row.clientWidth, rowContentWidth: row.scrollWidth,
        hit: document.elementFromPoint(rect.right - 2, rect.top + rect.height / 2)?.outerHTML.slice(0, 180)
      });
    })()`)
    );
    await click(translate);
    await waitCopied();
    await until(() => shown(expand));
    assert.equal(await read(`${node(preview)}.scrollHeight > ${node(preview)}.clientHeight`), true);
    await click(expand);
    assert.equal(await read(`${node(expand)}.getAttribute("aria-expanded")`), "true");
    assert.equal(
      await read(`(() => {
      const {left, right} = ${node(panel)}.getBoundingClientRect();
      const controls = [${node(select)}, ${node(replace)}];
      return controls.every(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= left && rect.right <= right;
      }) && controls.every((node, index) => controls.slice(index + 1).every(other => {
        const a = node.getBoundingClientRect(), b = other.getBoundingClientRect();
        return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      }));
    })()`),
      true
    );
    await click(expand);
    assert.equal(await read(`${node(expand)}.getAttribute("aria-expanded")`), "false");
    const longDraft = await text(original);
    await click(replace);
    assert.match(await status(), /无法替换/);
    assert.equal(await text(original), longDraft);
    assert.equal(await shown(preview), true);
    await readWorker("chatOutput = null; true");
    await chooseLanguage("ArrowDown", 1, "ko");
    await waitButton("翻译");
    assert.equal(await shown(preview), false);

    await read(`${node(original)}.innerHTML = '原文<img alt="🎉">'; true`);
    await click(translate);
    await waitCopied();
    await click(replace);
    assert.match(await status(), /无法替换/);
    assert.equal(await read(`!!${node(original)}.querySelector("img")`), true);

    await typeDraft("原文  保留空格\n第二行");
    await click(translate);
    await waitCopied();
    await click(replace);
    await until(async () => (await text(replace)) === "恢复原文");
    await click(replace);
    assert.equal(
      await read(`${node(original)}.innerText.replaceAll("\\u00a0"," ")`),
      "原文  保留空格\n第二行"
    );
    await read(`${node(original)}.replaceChildren(); true`);
    await until(() => read(`${node(translate)}.disabled`));
    assert.equal(await shown(replace), false);

    // 模拟真实 YouTube 439px 输入区（#right > #count-container + #message-buttons、不对称表情边距与 20px 行高）验证精确坐标。
    await read(`(() => {
      const area = document.querySelector("#input-area");
      area.style.width = "439px";
      const renderer = document.querySelector("yt-live-chat-message-input-renderer");
      renderer.style.padding = "12px 24px";
      const row = document.querySelector("#fixture-composer-row");
      row.style.columnGap = "16px";
      row.style.paddingInlineEnd = "12px";
      const avatar = document.createElement("yt-img-shadow");
      avatar.id = "avatar";
      avatar.style.cssText = "display:block;flex:none;width:24px;height:24px;margin-right:16px";
      row.prepend(avatar);
      const inputBox = document.querySelector("#input-container");
      inputBox.style.padding = "6px 4px 6px 12px";
      inputBox.style.marginInlineStart = "8px";
      const emojiHost = ${node(emojiControl)};
      emojiHost.style.marginInlineStart = "6px";
      emojiHost.style.paddingInlineStart = "4px";
      emojiHost.style.boxSizing = "border-box";
      const tooltip = document.createElement("tp-yt-paper-tooltip");
      tooltip.style.cssText = "position:absolute;pointer-events:none";
      tooltip.textContent = "Emoji";
      emojiHost.append(tooltip);
      const send = document.querySelector("#send-button");
      const sendBtn = send.querySelector("button");
      sendBtn.style.cssText = "width:36px;height:36px;padding:0;margin-left:8px";
      const rightCol = document.createElement("div");
      rightCol.id = "right";
      rightCol.style.cssText = "display:flex;align-items:center;min-width:64px;margin-inline-start:16px;padding-inline-end:16px";
      const countContainer = document.createElement("div");
      countContainer.id = "count-container";
      const count = document.createElement("div");
      count.id = "count";
      count.textContent = "156";
      countContainer.append(count);
      const group = document.createElement("div");
      group.id = "message-buttons";
      group.style.cssText = "display:flex;align-items:center;margin-inline-start:8px;padding-inline-end:8px";
      send.before(rightCol);
      rightCol.append(countContainer, group);
      group.append(send);
      const editor = ${node(original)};
      editor.style.maxHeight = "120px";
      editor.style.lineHeight = "20px";
      return true;
    })()`);
    // 触发一次面板切换以让 syncLayout 绑定新增的原生头像与 #right 操作列。
    await click(toggle);
    await waitPanels(false, false);
    const spaceMetrics = () =>
      read(`(() => {
        const renderer = document.querySelector("yt-live-chat-message-input-renderer");
        const areaLeft = document.querySelector("#input-area").getBoundingClientRect().left;
        const avatar = renderer.querySelector("#avatar");
        const listAvatar = document.querySelector("#msg-ko-1 #author-photo");
        const inputBox = document.querySelector("#input-container");
        const editor = ${node(original)};
        const send = document.querySelector("#send-button");
        const sendBtn = send.querySelector("button");
        const count = document.querySelector("#count");
        const btn = ${node(toggle)};
        const icon = btn.firstElementChild;
        const emo = ${node(emojiControl)};
        const emoSvg = emo.querySelector("svg");
        const tooltip = emo.querySelector("tp-yt-paper-tooltip");
        const lang = ${node(select)};
        const translateBtn = ${node(translate)};
        const replaceBtn = ${node(replace)};
        const disc = getComputedStyle(btn, "::before");
        const r = (el) => el.getBoundingClientRect();
        const rel = (rect) => ({
          left: rect.left - areaLeft,
          right: rect.right - areaLeft,
          centerX: (rect.left + rect.right) / 2 - areaLeft,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        });
        return {
          avatarConnected: avatar.isConnected,
          avatarDisplay: getComputedStyle(avatar).display,
          listAvatarDisplay: getComputedStyle(listAvatar).display,
          inputLeft: rel(r(inputBox)).left,
          inputRight: rel(r(inputBox)).right,
          inputWidth: r(inputBox).width,
          editorWidth: r(editor).width,
          selectLeft: rel(r(lang)).left,
          translateRect: rel(r(translateBtn)),
          replaceRect: rel(r(replaceBtn)),
          sendRect: rel(r(sendBtn)),
          countRect: rel(r(count)),
          stacked: inputBox.hasAttribute("data-ytt-tools-stacked"),
          toggleHasTitle: btn.hasAttribute("title"),
          tooltipPointerEvents: tooltip ? getComputedStyle(tooltip).pointerEvents : "",
          toggleRect: rel(r(btn)),
          toggleIconCenterX: rel(r(icon)).centerX,
          emojiRect: rel(r(emo)),
          emojiSvgCenterX: rel(r(emoSvg)).centerX,
          iconRect: { width: r(icon).width, height: r(icon).height },
          discSize: disc.content === "none" ? 0 : parseFloat(disc.width)
        };
      })()`);
    // 测量关闭优化前的原生宽度作为对照基线。
    const nativeBaseline = await read(`(() => {
      const renderer = document.querySelector("yt-live-chat-message-input-renderer");
      const areaLeft = document.querySelector("#input-area").getBoundingClientRect().left;
      renderer.removeAttribute("data-ytt-composer-active");
      const inputBox = document.querySelector("#input-container");
      const editor = ${node(original)};
      const sendBtn = document.querySelector("#send-button button");
      const result = {
        inputWidth: inputBox.getBoundingClientRect().width,
        editorWidth: editor.getBoundingClientRect().width,
        sendRight: sendBtn.getBoundingClientRect().right - areaLeft,
        sendWidth: sendBtn.getBoundingClientRect().width,
        sendHeight: sendBtn.getBoundingClientRect().height
      };
      renderer.setAttribute("data-ytt-composer-active", "");
      return result;
    })()`);

    // 收起状态与表情展开状态下均始终隐藏输入区当前用户头像，列表头像保持可见。
    const collapsedSpace = await spaceMetrics();
    assert.equal(collapsedSpace.avatarConnected, true);
    assert.equal(collapsedSpace.avatarDisplay, "none");
    assert.equal(collapsedSpace.toggleHasTitle, false);
    assert.notEqual(collapsedSpace.listAvatarDisplay, "none");
    assert.equal(collapsedSpace.stacked, false);
    assert.ok(collapsedSpace.inputWidth > nativeBaseline.inputWidth + 90);
    assert.ok(collapsedSpace.editorWidth > nativeBaseline.editorWidth + 90);
    assert.ok(collapsedSpace.sendRect.right > nativeBaseline.sendRight + 30);
    assert.equal(collapsedSpace.sendRect.width, nativeBaseline.sendWidth);
    assert.equal(collapsedSpace.sendRect.height, nativeBaseline.sendHeight);

    await click(emojiControl + " button");
    await waitPanels(false, true);
    assert.equal((await spaceMetrics()).avatarDisplay, "none");
    await click(emojiControl + " button");
    await waitPanels(false, false);

    // 展开翻译面板（翻译前）：字数提示、发送按钮、翻译按钮均居中于右侧 54px 列（439px 下中心 412px）。
    await click(toggle);
    await waitPanels(true, false);
    const expandedSpace = await spaceMetrics();
    assert.equal(expandedSpace.avatarConnected, true);
    assert.equal(expandedSpace.avatarDisplay, "none");
    assert.equal(expandedSpace.toggleHasTitle, false);
    assert.notEqual(expandedSpace.listAvatarDisplay, "none");
    assert.ok(Math.abs(expandedSpace.inputLeft - expandedSpace.selectLeft) <= 1);
    assert.ok(Math.abs(expandedSpace.inputRight - 385) <= 1);
    assert.ok(expandedSpace.countRect.bottom <= expandedSpace.sendRect.top + 0.5);
    assert.ok(Math.abs(expandedSpace.countRect.centerX - 412) <= 1);
    assert.ok(Math.abs(expandedSpace.sendRect.centerX - 412) <= 1);
    assert.ok(Math.abs(expandedSpace.translateRect.centerX - 412) <= 1);
    assert.ok(Math.abs(expandedSpace.countRect.centerX - expandedSpace.sendRect.centerX) <= 1);
    assert.equal(expandedSpace.stacked, false);

    // 单行输入保持横向排列；真实 20px 行高的双行输入立即切换为纵向排列且中心误差 < 1px。
    await typeDraft("单行文字");
    const singleLineSpace = await spaceMetrics();
    assert.equal(singleLineSpace.stacked, false);
    assert.ok(singleLineSpace.toggleRect.right <= singleLineSpace.emojiRect.left);

    await typeDraft("北京科技 v黑科技成\n果尽快哈");
    await until(() =>
      read(`document.querySelector("#input-container").hasAttribute("data-ytt-tools-stacked")`)
    );
    const twoLineSpace = await spaceMetrics();
    assert.equal(twoLineSpace.stacked, true);
    assert.equal(twoLineSpace.avatarDisplay, "none");
    assert.equal(twoLineSpace.tooltipPointerEvents, "none");
    assert.ok(twoLineSpace.editorWidth > singleLineSpace.editorWidth + 30);
    assert.ok(twoLineSpace.toggleRect.bottom <= twoLineSpace.emojiRect.top + 0.5);
    assert.ok(Math.abs(twoLineSpace.toggleRect.centerX - twoLineSpace.emojiSvgCenterX) < 1);
    assert.ok(Math.abs(twoLineSpace.toggleIconCenterX - twoLineSpace.emojiSvgCenterX) < 1);
    assert.ok(Math.abs(twoLineSpace.toggleRect.width - 36) < 0.5);
    assert.ok(Math.abs(twoLineSpace.toggleRect.height - 36) < 0.5);
    assert.ok(Math.abs(twoLineSpace.iconRect.width - 22 * 0.66) < 0.5);
    assert.ok(Math.abs(twoLineSpace.iconRect.height - 22 * 0.66) < 0.5);
    assert.ok(Math.abs(twoLineSpace.discSize - 22) < 0.5);
    // 纵向排列下悬停与收起状态切换均不发生横向偏移。
    await hover(toggle);
    const hoveredStacked = await spaceMetrics();
    assert.ok(Math.abs(hoveredStacked.toggleRect.centerX - hoveredStacked.emojiSvgCenterX) < 1);
    await click(toggle);
    await waitPanels(false, false);
    const collapsedStacked = await spaceMetrics();
    assert.ok(Math.abs(collapsedStacked.toggleRect.centerX - collapsedStacked.emojiSvgCenterX) < 1);
    await click(toggle);
    await waitPanels(true, false);

    // 自动换行临界文本：纵向变宽后即使折回单行也不反复切换，删短后稳定恢复横向。
    await typeDraft("短");
    await until(() =>
      read(`!document.querySelector("#input-container").hasAttribute("data-ytt-tools-stacked")`)
    );
    const boundaryText = await read(`(() => {
      const editor = ${node(original)};
      let text = "a";
      while (editor.scrollHeight <= 40 && text.length < 200) {
        text += "w";
        editor.textContent = text;
      }
      editor.textContent = "";
      return text;
    })()`);
    await typeDraft(boundaryText);
    await until(() =>
      read(`document.querySelector("#input-container").hasAttribute("data-ytt-tools-stacked")`)
    );
    await read(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    assert.equal(
      await read(
        `document.querySelector("#input-container").hasAttribute("data-ytt-tools-stacked")`
      ),
      true
    );
    await typeDraft("短");
    await until(() =>
      read(`!document.querySelector("#input-container").hasAttribute("data-ytt-tools-stacked")`)
    );

    // 复制反馈位于译文末尾，替换按钮和发送按钮保持同一中心。
    const sendLeftBeforeReplace = (await spaceMetrics()).sendRect.left;
    await click(translate);
    await waitCopied();
    assert.equal(await shown(replace), true);
    const withReplaceSpace = await spaceMetrics();
    assert.ok(Math.abs(withReplaceSpace.sendRect.left - sendLeftBeforeReplace) < 0.5);
    assert.ok(Math.abs(withReplaceSpace.sendRect.centerX - 412) <= 1);
    assert.ok(Math.abs(withReplaceSpace.countRect.centerX - 412) <= 1);
    assert.ok(Math.abs(withReplaceSpace.replaceRect.centerX - 412) <= 1);
    assert.equal(await shown(translate), false);
    assert.ok(await read(`${node(preview)}.contains(${node(copiedStatus)})`));

    // 收起面板后仍保持隐藏头像且输入宽度不回退。
    await click(toggle);
    await waitPanels(false, false);
    const collapsedAgainSpace = await spaceMetrics();
    assert.equal(collapsedAgainSpace.avatarDisplay, "none");
    assert.ok(Math.abs(collapsedAgainSpace.inputWidth - collapsedSpace.inputWidth) < 1);
    console.log(
      "LIVE COMPOSER BUTTON CENTERS (439px)",
      JSON.stringify({
        countCenterX: Math.round(withReplaceSpace.countRect.centerX * 100) / 100,
        sendCenterX: Math.round(withReplaceSpace.sendRect.centerX * 100) / 100,
        replaceCenterX: Math.round(withReplaceSpace.replaceRect.centerX * 100) / 100,
        translateBeforeCenterX: Math.round(expandedSpace.translateRect.centerX * 100) / 100
      })
    );

    // 用原生偏置的心形按钮验证定位，并保留 48→36px 对照。
    const previousAreaWidth = await read(`(() => {
      const chat = document.querySelector("yt-live-chat-renderer");
      const area = document.querySelector("#input-area");
      const previousWidth = area.style.width;
      chat.style.width = "318px";
      area.style.width = "318px";
      const picker = document.createElement("div");
      picker.id = "picker-buttons-container";
      picker.style.cssText = "display:flex;width:48px;height:36px;padding-inline-start:12px;box-sizing:border-box";
      const heart = document.createElement("button");
      heart.type = "button";
      heart.textContent = "♥";
      heart.style.cssText = "width:36px;height:36px;padding:0;border:0;flex:none;transform:translate(6px, 3px)";
      picker.append(heart);
      document.querySelector("#right").append(picker);
      document.querySelector("#send-button").hidden = true;
      return previousWidth;
    })()`);
    await until(() =>
      read(`Boolean(document.querySelector("#right[data-ytt-picker-only]")
      && document.querySelector("#picker-buttons-container").style.getPropertyValue("--ytt-chat-picker-x"))`)
    );
    const pickerMetrics = await read(`(() => {
      const area = document.querySelector("#input-area");
      const areaLeft = area.getBoundingClientRect().left;
      const emojiFace = document.querySelector("#emoji-picker-button svg circle");
      const prevR = emojiFace.getAttribute("r");
      emojiFace.setAttribute("r", "12");
      const send = document.querySelector("#send-button");
      const rightCol = document.querySelector("#right");
      send.hidden = true;
      const picker = document.querySelector("#picker-buttons-container");
      const heart = picker.querySelector("button");
      const inputBox = document.querySelector("#input-container");
      const editor = ${node(original)};
      const btn = ${node(toggle)};
      const icon = btn.firstElementChild;
      const emo = ${node(emojiControl)};
      const relX = (el) => {
        const r = el.getBoundingClientRect();
        return {
          left: r.left - areaLeft,
          right: r.right - areaLeft,
          centerX: (r.left + r.right) / 2 - areaLeft,
          centerY: (r.top + r.bottom) / 2,
          width: r.width,
          height: r.height
        };
      };
      // 对照：未收缩 picker-only（54px 右列、48px picker）的基线。
      rightCol.removeAttribute("data-ytt-picker-only");
      picker.style.setProperty("width", "48px", "important");
      const before = {
        input: relX(inputBox),
        editor: relX(editor),
        toggle: relX(btn),
        emoji: relX(emo),
        picker: relX(picker)
      };
      picker.style.removeProperty("width");
      picker.style.width = "48px";
      rightCol.setAttribute("data-ytt-picker-only", "");
      btn.style.setProperty("--ytt-chat-disc-size", "24px");
      const after = {
        input: relX(inputBox),
        editor: relX(editor),
        toggle: relX(btn),
        emoji: relX(emo),
        picker: relX(picker),
        heart: relX(heart),
        chat: relX(area.closest("yt-live-chat-renderer")),
        emojiGlyph: relX(emojiFace.closest("svg")),
        heartHit: document.elementFromPoint(
          relX(heart).centerX + areaLeft, relX(heart).centerY
        ) === heart,
        iconDefault: {
          width: icon.getBoundingClientRect().width,
          height: icon.getBoundingClientRect().height
        }
      };
      btn.setAttribute("aria-expanded", "true");
      after.iconSelected = {
        width: icon.getBoundingClientRect().width,
        height: icon.getBoundingClientRect().height,
        disc: parseFloat(getComputedStyle(btn, "::before").width)
      };
      btn.setAttribute("aria-expanded", "false");
      picker.remove();
      rightCol.removeAttribute("data-ytt-picker-only");
      send.hidden = false;
      emojiFace.setAttribute("r", prevR);
      btn.style.setProperty("--ytt-chat-disc-size", "22px");
      area.style.width = ${JSON.stringify(previousAreaWidth)};
      area.closest("yt-live-chat-renderer").style.removeProperty("width");
      return { before, after };
    })()`);
    assert.ok(Math.abs(pickerMetrics.after.picker.width - 36) < 0.5);
    assert.ok(Math.abs(pickerMetrics.after.picker.height - 36) < 0.5);
    assert.ok(Math.abs(pickerMetrics.after.heart.width - 36) < 0.5);
    assert.ok(Math.abs(pickerMetrics.after.heart.height - 36) < 0.5);
    const { heart, input, chat, emojiGlyph } = pickerMetrics.after;
    assert.ok(Math.abs(heart.centerX - (input.right + chat.right) / 2) < 0.5);
    assert.ok(Math.abs(heart.centerY - emojiGlyph.centerY) < 0.5);
    assert.equal(pickerMetrics.after.heartHit, true);
    assert.ok(Math.abs(pickerMetrics.after.input.left - pickerMetrics.before.input.left) < 0.5);
    assert.ok(
      Math.abs(pickerMetrics.after.input.right - pickerMetrics.before.input.right - 12) < 0.5
    );
    assert.ok(
      Math.abs(pickerMetrics.after.editor.width - pickerMetrics.before.editor.width - 12) < 0.5
    );
    assert.ok(
      Math.abs(pickerMetrics.after.toggle.centerX - pickerMetrics.before.toggle.centerX - 12) < 0.5
    );
    assert.ok(
      Math.abs(pickerMetrics.after.emoji.centerX - pickerMetrics.before.emoji.centerX - 12) < 0.5
    );
    assert.ok(Math.abs(pickerMetrics.after.iconDefault.width - 24 * 0.66) < 0.5);
    assert.ok(Math.abs(pickerMetrics.after.iconDefault.height - 24 * 0.66) < 0.5);
    assert.ok(Math.abs(pickerMetrics.after.iconSelected.disc - 24) < 0.5);
    assert.ok(Math.abs(pickerMetrics.after.iconSelected.width - 24 * 0.66) < 0.5);
    console.log(
      "LIVE COMPOSER 318PX PICKER METRICS",
      JSON.stringify({
        pickerWidthBefore: Math.round(pickerMetrics.before.picker.width),
        pickerWidthAfter: Math.round(pickerMetrics.after.picker.width),
        inputLeft: pickerMetrics.after.input.left,
        heartCenter: heart.centerX,
        heartSize: [heart.width, heart.height],
        heartEmojiYDelta: heart.centerY - emojiGlyph.centerY,
        inputRightBefore: Math.round(pickerMetrics.before.input.right * 100) / 100,
        inputRightAfter: Math.round(pickerMetrics.after.input.right * 100) / 100,
        toggleCenterBefore: Math.round(pickerMetrics.before.toggle.centerX * 100) / 100,
        toggleCenterAfter: Math.round(pickerMetrics.after.toggle.centerX * 100) / 100,
        emojiCenterBefore: Math.round(pickerMetrics.before.emoji.centerX * 100) / 100,
        emojiCenterAfter: Math.round(pickerMetrics.after.emoji.centerX * 100) / 100,
        editorWidthGain:
          Math.round((pickerMetrics.after.editor.width - pickerMetrics.before.editor.width) * 100) /
          100,
        iconDefaultSize: pickerMetrics.after.iconDefault.width,
        iconSelectedDisc: pickerMetrics.after.iconSelected.disc,
        iconSelectedSize: Math.round(pickerMetrics.after.iconSelected.width * 100) / 100
      })
    );
    await click(toggle);
    await waitPanels(true, false);

    // 验证支持打赏（#product-picker）的 376px 直播间：单行 36px 高度与 18px 圆角、状态 A/B/C/D/E、超限警告及可用性保护。
    await read(`(() => {
      window.productPickerClicks = 0;
      const chat = document.querySelector("yt-live-chat-renderer");
      const area = document.querySelector("#input-area");
      chat.style.width = "376px";
      area.style.width = "376px";
      const inputBox = document.querySelector("#input-container");
      inputBox.style.minHeight = "40px";
      inputBox.style.borderRadius = "20px";
      const emo = document.querySelector("#emoji-picker-button");
      emo.style.marginTop = "4px";
      const send = document.querySelector("#send-button");
      const sendBtn = send.querySelector("button");
      sendBtn.style.cssText = "width:40px;height:40px;padding:0;margin:0;border-radius:50%";
      send.hidden = true;
      const countContainer = document.querySelector("#count-container");
      const count = document.querySelector("#count");
      countContainer.hidden = true;
      count.textContent = "";
      count.style.color = "rgb(170, 170, 170)";
      const pickerContainer = document.createElement("div");
      pickerContainer.id = "picker-buttons-container";
      pickerContainer.style.cssText = "display:flex;align-items:center;width:48px;height:36px";
      const jewels = document.createElement("div");
      jewels.id = "jewels-gifts-button";
      jewels.hidden = true;
      const jewelsBtn = document.createElement("button");
      jewelsBtn.type = "button";
      jewelsBtn.textContent = "💎";
      jewels.append(jewelsBtn);
      const pickerButtons = document.createElement("div");
      pickerButtons.id = "picker-buttons";
      pickerButtons.style.cssText = "display:flex;align-items:center";
      const productPicker = document.createElement("div");
      productPicker.id = "product-picker";
      productPicker.style.cssText = "display:flex;align-items:center;justify-content:center;width:36px;height:36px";
      const productBtn = document.createElement("button");
      productBtn.type = "button";
      productBtn.textContent = "$";
      productBtn.style.cssText = "width:36px;height:36px;padding:0;border:0;border-radius:50%";
      productBtn.addEventListener("click", () => {
        window.productPickerClicks++;
      });
      productPicker.append(productBtn);
      pickerButtons.append(productPicker);
      pickerContainer.append(jewels, pickerButtons);
      document.querySelector("#right").append(pickerContainer);

      window.syncPaidFixtureNativeState = () => {
        const textVal = document.querySelector("#input").textContent;
        const hasText = textVal.trim().length > 0;
        send.hidden = !hasText;
        pickerContainer.hidden = hasText;
        countContainer.hidden = !hasText;
        const remaining = 200 - textVal.length;
        count.textContent = hasText ? String(remaining) : "";
        const over = remaining <= 0;
        count.style.color = over ? "rgb(255, 78, 69)" : "rgb(170, 170, 170)";
        count.style.fontWeight = over ? "700" : "400";
        sendBtn.disabled = !hasText || remaining < 0;
      };
      document.addEventListener("input", window.syncPaidFixtureNativeState);
      document.querySelector("#input").replaceChildren();
      window.syncPaidFixtureNativeState();
      return true;
    })()`);

    const readPaidLayout = () =>
      read(`(() => {
        const renderer = document.querySelector("yt-live-chat-message-input-renderer");
        const inputBox = document.querySelector("#input-container");
        const editor = ${node(original)};
        const toggleBtn = ${node(toggle)};
        const emo = ${node(emojiControl)};
        const emoSvg = emo.querySelector("svg");
        const productPicker = document.querySelector("#product-picker");
        const productBtn = productPicker.querySelector("button");
        const jewels = document.querySelector("#jewels-gifts-button");
        const send = document.querySelector("#send-button");
        const sendBtn = send.querySelector("button");
        const nativeCountContainer = document.querySelector("#count-container");
        const composerCount = document.querySelector(".ytt-chat-composer-count");
        const lang = ${node(select)};
        const transBtn = ${node(translate)};
        const repBtn = ${node(replace)};
        const box = (el) => {
          const r = el.getBoundingClientRect();
          return {
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
            centerX: (r.left + r.right) / 2,
            centerY: (r.top + r.bottom) / 2
          };
        };
        const pRect = box(productBtn);
        const sRect = box(sendBtn);
        return {
          paidSwap: renderer.hasAttribute("data-ytt-paid-swap"),
          stacked: inputBox.hasAttribute("data-ytt-tools-stacked"),
          inputRadius: getComputedStyle(inputBox).borderRadius,
          inputBox: box(inputBox),
          editor: box(editor),
          toggle: box(toggleBtn),
          emoji: box(emo),
          emojiSvg: box(emoSvg),
          product: pRect,
          jewelsDisplay: getComputedStyle(jewels).display,
          jewelsSize: box(jewels),
          sendHidden: send.hidden,
          sendDisabled: sendBtn.disabled,
          send: sRect,
          productHit:
            pRect.width > 0 &&
            productBtn.contains(document.elementFromPoint(pRect.centerX, pRect.centerY)),
          sendHit:
            sRect.width > 0 &&
            sendBtn.contains(document.elementFromPoint(sRect.centerX, sRect.centerY)),
          nativeCountBox: box(nativeCountContainer),
          nativeCountOpacity: getComputedStyle(nativeCountContainer).opacity,
          composerCountHidden: composerCount.hidden,
          composerCountText: composerCount.textContent,
          composerCountColor: getComputedStyle(composerCount).color,
          composerCountWeight: getComputedStyle(composerCount).fontWeight,
          composerCountBg: getComputedStyle(composerCount).backgroundColor,
          composerCountBorder: getComputedStyle(composerCount).borderTopWidth,
          composerCount: box(composerCount),
          select: box(lang),
          translateHidden: transBtn.hidden,
          translateDisabled: transBtn.disabled,
          translate: box(transBtn),
          replaceHidden: repBtn.hidden,
          replace: box(repBtn)
        };
      })()`);

    // 状态 A：面板开启，空输入框 -> 单行 36px，18px 圆角，垂直居中，打赏在右侧单行居中，发送隐藏。
    await until(async () => Math.abs((await readPaidLayout()).inputBox.height - 36) < 0.5);
    const stateA = await readPaidLayout();
    assert.equal(stateA.paidSwap, false);
    assert.equal(stateA.stacked, false);
    assert.equal(stateA.inputRadius, "18px");
    assert.ok(Math.abs(stateA.inputBox.height - 36) < 0.5);
    assert.ok(
      Math.abs(stateA.toggle.width - 36) < 0.5 && Math.abs(stateA.toggle.height - 36) < 0.5
    );
    assert.ok(Math.abs(stateA.emoji.width - 36) < 0.5 && Math.abs(stateA.emoji.height - 36) < 0.5);
    assert.ok(
      Math.abs(stateA.product.width - 36) < 0.5 && Math.abs(stateA.product.height - 36) < 0.5
    );
    assert.ok(Math.abs(stateA.editor.centerY - stateA.inputBox.centerY) < 0.5);
    assert.ok(Math.abs(stateA.toggle.centerY - stateA.inputBox.centerY) < 0.5);
    assert.ok(Math.abs(stateA.emoji.centerY - stateA.inputBox.centerY) < 0.5);
    assert.ok(Math.abs(stateA.product.centerY - stateA.inputBox.centerY) < 0.5);
    assert.ok(stateA.editor.right <= stateA.toggle.left + 0.5);
    assert.ok(stateA.toggle.right <= stateA.emoji.left + 0.5);
    assert.ok(stateA.emoji.right <= stateA.product.left + 0.5);
    assert.equal(stateA.sendHidden, true);
    assert.equal(stateA.composerCountHidden, true);
    assert.equal(stateA.replaceHidden, true);
    assert.equal(stateA.translateDisabled, true);
    assert.equal(stateA.jewelsDisplay, "none");

    // 窄宽边缘 Tooltip 校验：按钮靠近右边缘时 Tooltip 不越界、不遮挡按钮。
    await hover(toggle);
    await until(() => read(`Boolean(${node(tooltipSelector)})`));
    const edgeTooltip = await read(`(() => {
      const tip = ${node(tooltipSelector)}.getBoundingClientRect();
      const btn = ${node(toggle)}.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth;
      return { left: tip.left, right: tip.right, vw, gap: btn.top - tip.bottom };
    })()`);
    assert.ok(edgeTooltip.left >= 4 && edgeTooltip.right <= edgeTooltip.vw - 4);
    assert.ok(edgeTooltip.gap >= 6 && edgeTooltip.gap <= 8);
    await hover(emojiControl);

    // 状态 B：面板开启，输入文字后 -> 内部翻译/表情纵向居中对齐；外部打赏(36)+发送(40)纵向居中对齐；字数移至翻译按钮前约 8px。
    await typeDraft("支持主播！");
    await until(async () => (await readPaidLayout()).paidSwap === true);
    const stateB = await readPaidLayout();
    assert.equal(stateB.stacked, true);
    assert.ok(Math.abs(stateB.toggle.centerX - stateB.emojiSvg.centerX) < 1);
    assert.ok(stateB.toggle.bottom <= stateB.emoji.top + 0.5);
    assert.ok(
      Math.abs(stateB.product.width - 36) < 0.5 && Math.abs(stateB.product.height - 36) < 0.5
    );
    assert.ok(Math.abs(stateB.send.width - 40) < 0.5 && Math.abs(stateB.send.height - 40) < 0.5);
    assert.ok(Math.abs(stateB.product.centerX - stateB.send.centerX) < 1);
    assert.ok(stateB.product.bottom <= stateB.send.top + 0.5);
    assert.equal(stateB.productHit, true);
    assert.equal(stateB.sendHit, true);
    assert.equal(stateB.jewelsDisplay, "none");
    assert.equal(stateB.jewelsSize.width, 0);
    assert.equal(stateB.composerCountHidden, false);
    assert.equal(stateB.composerCountText, "195");
    assert.equal(stateB.composerCountBg, "rgba(0, 0, 0, 0)");
    assert.equal(stateB.composerCountBorder, "0px");
    assert.ok(stateB.select.right <= stateB.composerCount.left);
    const gapBeforeTranslate = stateB.translate.left - stateB.composerCount.right;
    assert.ok(gapBeforeTranslate >= 6 && gapBeforeTranslate <= 10);
    assert.ok(Math.abs(stateB.composerCount.centerY - stateB.translate.centerY) < 2);
    await click("#product-picker button");
    assert.equal(await read("window.productPickerClicks"), 1);

    // 状态 C：复制反馈随译文；操作栏保留语言、字数与替换。
    await click(translate);
    await waitCopied();
    const stateC = await readPaidLayout();
    assert.equal(stateC.paidSwap, true);
    assert.ok(Math.abs(stateC.product.centerX - stateC.send.centerX) < 1);
    assert.ok(stateC.product.bottom <= stateC.send.top + 0.5);
    assert.equal(stateC.composerCountHidden, false);
    assert.equal(stateC.composerCountText, "195");
    assert.ok(stateC.select.right <= stateC.composerCount.left);
    assert.equal(await shown(translate), false);
    assert.ok(stateC.composerCount.right <= stateC.replace.left);
    await read(
      'document.querySelector("#input-area").style.width = "240px"; document.querySelector("yt-live-chat-renderer").style.width = "240px"; true'
    );
    const narrowC = await readPaidLayout();
    assert.ok(narrowC.select.right <= narrowC.composerCount.left + 0.5);
    assert.ok(narrowC.composerCount.right <= narrowC.replace.left + 0.5);
    await read(
      'document.querySelector("#input-area").style.width = "376px"; document.querySelector("yt-live-chat-renderer").style.width = "376px"; true'
    );

    // 字数达到及超过限制：保留原生警告颜色、字重及发送禁用限制。
    await typeDraft("超".repeat(202));
    await until(async () => (await readPaidLayout()).composerCountText === "-2");
    const overLimitState = await readPaidLayout();
    assert.equal(overLimitState.composerCountColor, "rgb(255, 78, 69)");
    assert.equal(overLimitState.composerCountWeight, "700");
    assert.equal(overLimitState.sendDisabled, true);

    // 状态 E：关闭发送前翻译面板 -> 恢复原生字数位置在 #right 上方，恢复原生打赏隐藏态，重开面板恢复状态 B。
    await typeDraft("面板开关恢复验证");
    await click(toggle);
    await waitPanels(false, false);
    const stateE = await readPaidLayout();
    assert.equal(stateE.paidSwap, false);
    assert.equal(stateE.nativeCountOpacity, "1");
    assert.ok(stateE.nativeCountBox.height > 10);
    assert.ok(stateE.nativeCountBox.bottom <= stateE.send.top + 2);
    assert.equal(stateE.product.width, 0);
    await click(toggle);
    await waitPanels(true, false);
    assert.equal((await readPaidLayout()).paidSwap, true);

    // 状态 D：删除文字清空 -> 恢复单行 36px 布局、横向排列与单行打赏位置。
    await read(`(() => {
      const ed = document.querySelector("#input");
      ed.replaceChildren();
      ed.dispatchEvent(new InputEvent("input", { bubbles: true }));
      return true;
    })()`);
    await until(async () => (await readPaidLayout()).paidSwap === false);
    const stateD = await readPaidLayout();
    assert.equal(stateD.stacked, false);
    assert.ok(Math.abs(stateD.inputBox.height - 36) < 0.5);
    assert.ok(stateD.toggle.right <= stateD.emoji.left + 0.5);
    assert.ok(Math.abs(stateD.product.width - 36) < 0.5);
    assert.ok(Math.abs(stateD.product.centerY - stateD.inputBox.centerY) < 0.5);
    assert.equal(stateD.sendHidden, true);
    assert.equal(stateD.composerCountHidden, true);

    // 原生可用性限制保护：若 #product-picker 被原生禁用，不得强制开启打赏交换。
    await read('document.querySelector("#product-picker button").disabled = true; true');
    await typeDraft("受限房间测试");
    assert.equal((await readPaidLayout()).paidSwap, false);

    // 清理测试夹具节点，恢复后续异步取消用例环境。
    await read(`(() => {
      document.removeEventListener("input", window.syncPaidFixtureNativeState);
      delete window.syncPaidFixtureNativeState;
      document.querySelector("#picker-buttons-container").remove();
      document.querySelector("#input-container").style.removeProperty("min-height");
      document.querySelector("#input-container").style.removeProperty("border-radius");
      document.querySelector("#emoji-picker-button").style.removeProperty("margin-top");
      document.querySelector("#count-container").hidden = false;
      document.querySelector("#count").textContent = "156";
      document.querySelector("#send-button").hidden = false;
      document.querySelector("#send-button button").disabled = false;
      document.querySelector("#input-area").style.width = ${JSON.stringify(previousAreaWidth)};
      document.querySelector("yt-live-chat-renderer").style.removeProperty("width");
      return true;
    })()`);

    await typeDraft("过期请求");
    await readWorker("holdChat = true; true");
    await click(translate);
    await until(() => readWorker('typeof releaseChat === "function"'));
    assert.equal(await read(`${node(translate)}.disabled`), true);
    const inFlightCalls = await calls();
    await click(translate);
    assert.equal(await calls(), inFlightCalls);
    await typeDraft("新草稿");
    await readWorker("holdChat = false; releaseChat(); delete globalThis.releaseChat; true");
    await until(() => read(`!${node(translate)}.disabled`));
    assert.equal(await shown(preview), false);
    assert.equal(await text(original), "新草稿");

    await readWorker('chatOutput = ""; true');
    await click(translate);
    await until(async () => (await status()).includes("翻译失败"));
    assert.equal(await text(original), "新草稿");
    assert.equal(await shown(preview), false);
    await readWorker("chatOutput = null; true");

    await click(translate);
    await waitCopied();
    assert.equal(await text(preview), "訳 新草稿");
    await readWorker(
      'chrome.storage.local.set({modelId:"deepseek-flash", commentComposerModelId:"follow-global", uiLanguage:"en"})'
    );
    const beforeSameEngine = await calls();
    await waitCopied("Copied");
    await until(() => read(`!${node(translate)}.disabled`));
    assert.equal(await text(preview), "訳 新草稿");
    assert.equal(await calls(), beforeSameEngine);
    await readWorker(
      'chrome.storage.local.set({modelId:"chrome-local-translator", uiLanguage:"zh-CN"})'
    );
    await waitButton("翻译");
    assert.equal(await shown(preview), false);
    await readWorker(
      'chrome.storage.local.set({modelId:"deepseek-flash", commentComposerModelId:"deepseek-flash"})'
    );
    await delay(50);
    await until(() => read(`!${node(translate)}.disabled`));
    await click(translate);
    await waitCopied();
    await read(`const nativeEditor = ${node(original)};
      nativeEditor.replaceWith(nativeEditor.cloneNode(true)); true`);
    await waitPanels(false, false);
    assert.equal(
      await read(
        `getComputedStyle(document.querySelector("yt-live-chat-message-input-renderer #avatar")).display`
      ),
      "none"
    );
    await click(toggle);
    await until(() => read(`!${node(select)}.disabled`));
    assert.equal(await shown(preview), false);
    assert.equal(await read(`document.querySelectorAll("${toggle}").length`), 1);
    assert.equal(await read(`document.querySelectorAll("${panel}").length`), 1);
    assert.equal(await read("sent"), 0);

    if (draftOnly) {
      await go("/watch?fixture=live-chat&v=" + videoId);
      await until(() => read(`!!${node(toggle, true)}`));
      assert.equal(
        await read(`(() => {
        const video = document.querySelector("#fixture-live-video");
        video.muted = false;
        return video.muted;
      })()`),
        true
      );
      await click(toggle, true);
      await until(() =>
        read(`${node(select, true)}?.value === "ko" && !${node(select, true)}.disabled`)
      );
      const embedded = await read(`${node(panel, true)}.previousElementSibling.localName`);
      assert.equal(embedded, "yt-live-chat-message-input-renderer");
      await typeDraft("iframe fixture", true);
      await click(translate, true);
      await until(() => read(`${node(preview, true)}?.textContent === "訳 iframe fixture"`));
      await read(
        'history.pushState({}, "", "/watch?v=fixture0005"); window.dispatchEvent(new Event("yt-navigate-finish")); true'
      );
      await until(() => read(`!${node(toggle, true)} && !${node(panel, true)}`));
      await go("/live_chat_replay?v=" + videoId);
      await until(() => read(`!!${node(toolbarSwitch)}`));
      assert.equal(await read(`!!${node(toggle)} || !!${node(panel)}`), false);
    } else {
      await chooseLanguage("ArrowUp", 1, "ja");
    }
    console.log(
      "Live draft native placement, exclusive picker, copy, replace and restore, stale responses and layout passed"
    );
  }

  // 1. 核对当前 Chrome 原生内置 Translator API 对 zh-CN / zh-Hans / zh / zh-TW / zh-Hant 的 availability
  const isolated = await readContent();
  const nativeAvailability = await isolated(`(async () => {
    if (typeof Translator !== "function") return null;
    const out = {};
    for (const code of ["zh-CN", "zh-Hans", "zh", "zh-TW", "zh-Hant"]) {
      out["ko->" + code] = await Translator.availability({ sourceLanguage: "ko", targetLanguage: code });
    }
    return out;
  })()`);
  assert.ok(nativeAvailability, "Chrome built-in Translator API must exist in isolated world");
  for (const code of ["zh-CN", "zh-Hans", "zh", "zh-TW", "zh-Hant"]) {
    assert.ok(
      ["available", "downloadable", "downloading"].includes(nativeAvailability["ko->" + code]),
      `ko->${code} availability should be supported`
    );
  }

  // 2. 在 ISOLATED world 安装可控本地 Translator/LanguageDetector 桩，完整测试：
  //    - 缺语言包时保留原文并报告状态，不在聊天中下载语言包
  //    - 韩语/日语/英语 -> 简体中文翻译、DOM 保留（表情、用户名、徽章、付费金额、原生菜单点击）与原文切换
  //    - 节点复用、关闭开关恢复与 destroy() 释放
  //    - 绝不向 DeepSeek 发送任何接收聊天请求
  const installMock = (world) =>
    world(`(() => {
    globalThis.__origTranslator = globalThis.Translator;
    globalThis.__origDetector = globalThis.LanguageDetector;
    globalThis.localTranslatorStats = {
      created: [],
      destroyed: [],
      translated: [],
      requiresDownload: new Set(["fr"]),
      failDownload: false,
      unavailableMode: false,
      delayMs: 2
    };
    globalThis.Translator = function () {};
    Object.assign(globalThis.Translator, {
      async availability({ sourceLanguage, targetLanguage }) {
        if (localTranslatorStats.unavailableMode) return "unavailable";
        if (!["zh-CN", "zh-Hans", "zh", "zh-TW", "zh-Hant"].includes(targetLanguage)) return "unavailable";
        if (localTranslatorStats.requiresDownload.has(sourceLanguage)) return "downloadable";
        if (["ko", "ja", "en", "fr"].includes(sourceLanguage)) return "available";
        return "unavailable";
      },
      async create({ sourceLanguage, targetLanguage, monitor }) {
        if (localTranslatorStats.unavailableMode) throw new Error("Translator unavailable");
        if (localTranslatorStats.requiresDownload.has(sourceLanguage)) {
          if (localTranslatorStats.failDownload) {
            throw new Error("模拟语言包网络下载失败");
          }
          let progressListener = null;
          monitor?.({
            addEventListener(type, fn) {
              if (type === "downloadprogress") progressListener = fn;
            }
          });
          progressListener?.({ loaded: 50, total: 100 });
          await new Promise(r => setTimeout(r, 15));
          progressListener?.({ loaded: 100, total: 100 });
          localTranslatorStats.requiresDownload.delete(sourceLanguage);
        }
        const pair = sourceLanguage + "->" + targetLanguage;
        localTranslatorStats.created.push(pair);
        return {
          sourceLanguage,
          targetLanguage,
          async translate(text) {
            if (localTranslatorStats.delayMs > 0) {
              await new Promise(r => setTimeout(r, localTranslatorStats.delayMs));
            }
            localTranslatorStats.translated.push({ sourceLanguage, targetLanguage, text });
            if (sourceLanguage === "ko") return "【韩译中】" + text;
            if (sourceLanguage === "ja") return "【日译中】" + text;
            if (sourceLanguage === "fr") return "【法译中】" + text;
            return "【英译中】" + text;
          },
          destroy() {
            localTranslatorStats.destroyed.push(pair);
          }
        };
      }
    });
    globalThis.LanguageDetector = function () {};
    Object.assign(globalThis.LanguageDetector, {
      async availability() {
        return localTranslatorStats.unavailableMode ? "unavailable" : "available";
      },
      async create() {
        return {
          async detect(text) {
            if (/bonjour|merci/i.test(text)) return [{ detectedLanguage: "fr", confidence: 0.91 }];
            if (/[a-z]/i.test(text)) return [{ detectedLanguage: "en", confidence: 0.88 }];
            return [{ detectedLanguage: "und", confidence: 0.2 }];
          },
          destroy() {
            localTranslatorStats.destroyed.push("detector");
          }
        };
      }
    });
    return true;
  })()`);

  await installMock(isolated);

  if (headerOnly) {
    const measure = () =>
      read(`(() => {
      const header = document.querySelector("yt-live-chat-header-renderer");
      const button = header.querySelector("${toolbarSwitch}");
      const rect = element => {
        const {x,y,width,height} = element.getBoundingClientRect();
        return {x,y,width,height};
      };
      const box = rect(button);
      const native = [...header.querySelectorAll("button:not(${toolbarSwitch}), #title")].map(rect);
      const buttons = [...header.querySelectorAll("button")];
      return {
        before: nativeChatHeaderHeight,
        beforeDpr: nativeChatHeaderDpr,
        height: header.getBoundingClientRect().height,
        box, native,
        overlap: native.some(r => r.x < box.x + box.width && box.x < r.x + r.width),
        clickable: buttons.every(element => {
          const r = rect(element);
          return element.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
        }),
        centered: Math.abs(box.y + box.height/2 - (header.getBoundingClientRect().top + header.getBoundingClientRect().height/2)) < 0.01,
        withinBar: box.x >= header.getBoundingClientRect().left &&
          buttons.every(element => element.getBoundingClientRect().right <= header.getBoundingClientRect().right + 0.01),
        count: header.querySelectorAll("${toolbar} button").length,
        pressed: button.getAttribute("aria-pressed"),
        label: button.getAttribute("aria-label"),
        hasTitle: button.hasAttribute("title"),
        tooltipText: document.querySelector(".ytt-live-chat-tooltip")?.textContent ?? null,
        tooltipGap: (() => {
          const tip = document.querySelector(".ytt-live-chat-tooltip");
          return tip ? tip.getBoundingClientRect().top - box.y - box.height : null;
        })(),
        tooltipWithinViewport: (() => {
          const tip = document.querySelector(".ytt-live-chat-tooltip");
          if (!tip) return true;
          const r = tip.getBoundingClientRect();
          const vw = document.documentElement.clientWidth || window.innerWidth;
          return r.left >= 4 && r.right <= vw - 4;
        })(),
        background: getComputedStyle(button).backgroundColor,
        filter: getComputedStyle(button.firstElementChild).filter,
        dpr: devicePixelRatio
      };
    })()`);
    const pressed = (value) =>
      read(`${node(toolbarSwitch)}?.getAttribute("aria-pressed") === "${value}"`);
    const waitReady = () => until(() => read(`${node(toolbarSwitch)}?.disabled === false`));
    const loop = [
      { path: "/live_chat", title: "实时聊天 Live chat", width: 340, dark: false, zoom: 1 },
      {
        path: "/live_chat",
        title: "重要消息 Top chat · Live chat",
        width: 208,
        dark: true,
        zoom: 1.25
      },
      {
        path: "/live_chat_replay",
        title: "实时聊天重放 Live chat replay",
        width: 340,
        dark: true,
        zoom: 1
      },
      {
        path: "/live_chat_replay",
        title: "实时聊天重放 Live chat replay",
        width: 208,
        dark: false,
        zoom: 1.25
      }
    ];
    for (const { path, title, width, dark, zoom } of loop) {
      const query = new URLSearchParams({
        v: videoId,
        is_popout: "1",
        headerWidth: String(width),
        headerTitle: title,
        headerDark: String(dark)
      });
      await readWorker(`(async () => {
        const [tab] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
        await chrome.tabs.setZoomSettings(tab.id, {mode:"automatic", scope:"per-tab"});
        await chrome.tabs.setZoom(tab.id, ${zoom});
        return true;
      })()`);
      await go(path + "?" + query);
      await waitReady();
      const world = await readContent();
      await installMock(world);
      await until(async () => Math.abs((await measure()).dpr - zoom) < 0.01);
      const off = await measure();
      assert.ok(Math.abs(off.beforeDpr - zoom) < 0.01);
      assert.equal(off.pressed, "false");
      assert.equal(off.label, "聊天自动翻译");
      assert.equal(off.hasTitle, false);
      await command(
        "Input.dispatchMouseEvent",
        {
          type: "mouseMoved",
          x: off.box.x + 14,
          y: off.box.y + 14
        },
        page
      );
      assert.equal(await read(`${node(toolbarSwitch)}.matches(":hover")`), true);
      await until(async () => (await measure()).tooltipText === "开启聊天自动翻译");
      const hover = await measure();
      assert.ok(hover.tooltipGap >= 6 && hover.tooltipGap <= 8);
      assert.equal(hover.tooltipWithinViewport, true);
      await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 100 }, page);
      await read(`${node(toolbarSwitch)}.focus(); true`);
      assert.equal(await read(`${node(toolbarSwitch)}.matches(":focus-visible")`), true);
      const focus = await measure();
      await command("Emulation.setFocusEmulationEnabled", { enabled: true }, page);
      await command(
        "Input.dispatchKeyEvent",
        {
          type: "keyDown",
          key: "Enter",
          code: "Enter",
          windowsVirtualKeyCode: 13,
          text: "\r",
          unmodifiedText: "\r"
        },
        page
      );
      await command(
        "Input.dispatchKeyEvent",
        {
          type: "keyUp",
          key: "Enter",
          code: "Enter",
          windowsVirtualKeyCode: 13
        },
        page
      );
      await command("Emulation.setFocusEmulationEnabled", { enabled: false }, page);
      await until(() => pressed(true));
      await until(() => read('!!document.querySelector("#msg-ko-1 .ytt-live-chat-translation")'));
      const on = await measure();
      assert.equal(on.hasTitle, false);
      assert.equal(on.tooltipText, "关闭聊天自动翻译");
      assert.equal(on.label, off.label);
      assert.equal(off.background, dark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)");
      assert.equal(on.background, dark ? "rgb(255, 255, 255)" : "rgb(15, 15, 15)");
      assert.equal(off.filter, dark ? "none" : "brightness(0)");
      assert.equal(on.filter, dark ? "brightness(0)" : "none");
      for (const state of [off, hover, focus, on]) {
        assert.equal(state.height, state.before);
        assert.deepEqual(state.box, off.box);
        assert.equal(state.box.width, 28);
        assert.equal(state.box.height, 28);
        assert.deepEqual(state.native, off.native);
        assert.equal(state.count, 1);
        assert.equal(state.overlap, false);
        assert.equal(state.clickable, true);
        assert.equal(state.centered, true);
        assert.equal(state.withinBar, true);
      }
      assert.equal(await read(`!!${node(toggle)}`), path === "/live_chat");
      await read(
        'document.querySelector("#item-scroller").replaceWith(document.querySelector("#item-scroller").cloneNode(true)); true'
      );
      await until(() => read('!!document.querySelector("#msg-ko-1 .ytt-live-chat-translation")'));
      assert.equal((await measure()).count, 1);
      assert.equal(await pressed(true), true);

      if (path === "/live_chat" && zoom === 1) {
        await click(toggle);
        await typeDraft("加油 @Kai");
        await until(() => read(`!!${node(panel)} && !${node(translate)}.disabled`));
        await click(translate);
        await until(() => read(`${node(preview)}?.textContent.includes("@Kai")`));
        await command(
          "Input.dispatchMouseEvent",
          {
            type: "mouseMoved",
            x: off.box.x + 14,
            y: off.box.y + 14
          },
          page
        );
        await readWorker('chrome.storage.local.set({uiLanguage:"en"})');
        await until(
          async () => (await measure()).tooltipText === "Turn off automatic chat translation"
        );
        await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 100 }, page);
        await readWorker('chrome.storage.local.set({uiLanguage:"zh-CN"})');

        const supportsForeground = await world("Boolean(YTT.Messages.GET_LIVE_CHAT_FOREGROUND)");
        if (supportsForeground) {
          const background = await command("Target.createTarget", {
            url: "about:blank",
            background: true
          });
          try {
            const stats = () => world("YTT.LiveChatReceiverTranslation.getStats()");
            const runningInterval = (await stats()).timerIntervalMs;
            assert.ok(runningInterval > 0);
            await command("Target.activateTarget", { targetId: background.targetId });
            await until(async () => (await stats()).timerIntervalMs === null);
            assert.equal(await pressed(true), true);
            const paused = await stats();
            await read(`document.querySelector("#items").insertAdjacentHTML("afterbegin",
             '<yt-live-chat-text-message-renderer id="resume-test"><span id="message">한국어 재개</span></yt-live-chat-text-message-renderer>'); true`);
            await delay(250);
            assert.equal((await stats()).localRequests, paused.localRequests);
            await command("Target.activateTarget", { targetId });
            await until(() =>
              read('!!document.querySelector("#resume-test .ytt-live-chat-translation")')
            );
            assert.equal((await stats()).timerIntervalMs, runningInterval);
          } finally {
            await command("Target.closeTarget", { targetId: background.targetId });
          }
        }
      }
      await click(toolbarSwitch);
      await until(() => pressed(false));
      assert.equal(await read('document.querySelectorAll(".ytt-live-chat-translation").length'), 0);
      console.log(
        "LIVE CHAT HEADER",
        JSON.stringify({
          path,
          title,
          width,
          dark,
          zoom,
          native: off.before,
          mounted: off.height,
          off: off.height,
          on: on.height,
          hover: hover.height,
          focus: focus.height
        })
      );
    }
    return;
  }

  const deepSeekBeforeReceiver = await readWorker("chatRequests.length");
  await click(toolbarSwitch);
  await until(() =>
    read(
      'document.querySelector("#msg-ko-1 .ytt-live-chat-translation")?.textContent.includes("【韩译中】안녕하세요 오늘 방송 최고예요") && document.querySelector("#msg-ja-paid .ytt-live-chat-translation")?.textContent.includes("【日译中】いつも応援しています！")'
    )
  );
  // 确认未向 DeepSeek 发送任何请求
  assert.equal(await readWorker("chatRequests.length"), deepSeekBeforeReceiver);

  // 验证原始 DOM、表情、作者名、徽章、付费金额、原生菜单交互以及「原文/译文」切换
  await click("#msg-ko-1 #menu-button");
  const domPreservation = await read(`(() => {
    const ko = document.getElementById("msg-ko-1");
    const msg = ko.querySelector("#message");
    const trans = ko.querySelector(".ytt-live-chat-translation");
    const btn = ko.querySelector(".ytt-live-chat-original-toggle");
    const paid = document.getElementById("msg-ja-paid");
    const emojiOnly = document.getElementById("msg-emoji-only");
    return {
      originalHidden: getComputedStyle(msg).display === "none",
      originalEmojiStillInMsg: Boolean(msg.querySelector("img.emoji[alt='🎉']")),
      translatedEmojiPresent: Boolean(trans.querySelector("img.emoji[alt='🎉']")),
      authorText: ko.querySelector("#author-name").textContent,
      toggleLabel: btn.textContent,
      menuClicks,
      paidAmount: paid.querySelector("#purchase-amount").textContent,
      emojiOnlyUntouched: !emojiOnly.querySelector(".ytt-live-chat-translation")
    };
  })()`);
  assert.deepEqual(domPreservation, {
    originalHidden: true,
    originalEmojiStillInMsg: true,
    translatedEmojiPresent: true,
    authorText: "@Minji★",
    toggleLabel: "原文",
    menuClicks: 1,
    paidAmount: "¥1,000",
    emojiOnlyUntouched: true
  });

  // 点击「原文」查看原始消息，再点击「译文」切回译文
  await click("#msg-ko-1 .ytt-live-chat-original-toggle");
  assert.deepEqual(
    await read(`[
      getComputedStyle(document.querySelector("#msg-ko-1 #message")).display !== "none",
      getComputedStyle(document.querySelector("#msg-ko-1 .ytt-live-chat-translation")).display === "none",
      document.querySelector("#msg-ko-1 .ytt-live-chat-original-toggle").textContent
    ]`),
    [true, true, "译文"]
  );
  await click("#msg-ko-1 .ytt-live-chat-original-toggle");
  assert.equal(
    await read('getComputedStyle(document.querySelector("#msg-ko-1 #message")).display'),
    "none"
  );

  // 缺语言包时保留原文，提示使用全局语言包管理入口。
  await read(`document.getElementById("items").insertAdjacentHTML("beforeend",
    '<yt-live-chat-text-message-renderer id="msg-fr-1"><div id="content"><span id="author-name">@Jean</span><span id="message">Bonjour tout le monde</span></div></yt-live-chat-text-message-renderer>'); true`);
  await until(() =>
    read(
      `document.querySelector("${toolbarStatus}").textContent.includes("模型尚未就绪") && document.querySelector("${toolbarStatus} .ytt-resource-link")?.textContent.includes("管理语言包")`
    )
  );
  assert.equal(
    await read('Boolean(document.querySelector("#msg-fr-1 .ytt-live-chat-translation"))'),
    false
  );
  assert.equal(
    await isolated('localTranslatorStats.created.some(p => p.startsWith("fr->"))'),
    false
  );

  assert.equal(await read('!!document.querySelector(".ytt-live-chat-toolbar-download")'), false);
  // Chrome 就绪后的消息仍沿用同一套翻译路径。
  await isolated('localTranslatorStats.requiresDownload.delete("fr"); true');
  await read(`const french = document.querySelector("#msg-fr-1 #message");
    french.textContent = "Merci à tout le monde"; true`);
  await until(() =>
    read(
      'document.querySelector("#msg-fr-1 .ytt-live-chat-translation")?.textContent.includes("【法译中】Merci à tout le monde")'
    )
  );

  // 验证虚拟列表节点复用：复用 #msg-ko-1 节点并改为新消息 ID 与新英文正文，旧韩语译文立即失效并更新为新英文译文
  await read(`(() => {
    const ko = document.getElementById("msg-ko-1");
    ko.id = "msg-en-reused";
    ko.querySelector("#message").textContent = "Welcome to the live stream!";
    return true;
  })()`);
  await until(() =>
    read(
      'document.querySelector("#msg-en-reused .ytt-live-chat-translation")?.textContent === "【英译中】Welcome to the live stream!"'
    )
  );

  const stats = () => isolated("YTT.LiveChatReceiverTranslation.getStats()");
  const changeInterval = (value) =>
    readWorker(
      `chrome.storage.local.set({liveChatAutoTranslateIntervalMs:${JSON.stringify(value)}})`
    );
  assert.equal((await stats()).timerIntervalMs, 200);
  await changeInterval(500);
  await until(async () => (await stats()).timerIntervalMs === 500);
  await changeInterval("100");
  await until(async () => (await stats()).timerIntervalMs === 200);
  await changeInterval(100);
  await until(async () => (await stats()).timerIntervalMs === 100);

  const addRows = (id, count, text, same = false, visible = false) =>
    read(`(() => {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < ${count}; i++) {
      const row = document.createElement("yt-live-chat-text-message-renderer");
      row.id = ${JSON.stringify(id)} + "-" + i;
      row.style.cssText = "height:1px;overflow:hidden";
      row.innerHTML = '<span id="author-name">@Person' + i + '</span><span id="message"></span>';
      row.querySelector("#message").textContent = ${JSON.stringify(text)} + (${same} ? "" : " " + i);
      fragment.append(row);
    }
    const items = document.getElementById("items");
    items.append(fragment);
    if (${visible}) document.querySelector("#item-scroller").scrollTop = items.scrollHeight;
    return true;
  })()`);
  const rendered = (prefix) =>
    read(`document.querySelectorAll('[id^="${prefix}-"] .ytt-live-chat-translation').length`);
  const record = (before, after, injected) => ({
    injected,
    detected: after.detected - before.detected,
    requests: after.localRequests - before.localRequests,
    cacheHits: after.cacheHits - before.cacheHits,
    translated: after.translated - before.translated,
    rendered: after.rendered - before.rendered,
    deduplicated: after.deduped - before.deduped,
    overflow: after.droppedOverflow - before.droppedOverflow,
    stale: after.droppedStale - before.droppedStale
  });

  const idle = await stats();
  await delay(330);
  const idleAfter = await stats();
  assert.ok(idleAfter.autoTicks - idle.autoTicks >= 2 && idleAfter.autoTicks - idle.autoTicks <= 4);
  assert.equal(idleAfter.fullScans - idle.fullScans, idleAfter.autoTicks - idle.autoTicks);
  assert.equal(idleAfter.localRequests, idle.localRequests);

  const beforeDuplicate = await stats();
  await isolated("localTranslatorStats.delayMs = 500; true");
  await addRows("same", 1, "사랑해", true, true);
  await until(async () => (await stats()).activeCount === 1);
  await addRows("same-more", 99, "사랑해", true, true);
  await until(async () => (await rendered("same")) === 100);
  const duplicates = record(beforeDuplicate, await stats(), 100);
  assert.equal(duplicates.requests, 1);
  assert.equal(duplicates.translated, 1);
  assert.equal(duplicates.rendered, 100);
  assert.equal(duplicates.overflow, 0);
  await read('document.querySelector("#same-0 .ytt-live-chat-translation").remove(); true');
  await until(async () => (await rendered("same")) === 100);
  assert.equal((await stats()).localRequests, beforeDuplicate.localRequests + 1);

  await read('document.getElementById("items").replaceChildren(); true');
  await isolated("localTranslatorStats.delayMs = 12; true");
  const beforeBurst = await stats();
  await addRows("burst", 115, "한국어 실시간 메시지");
  await until(async () => (await rendered("burst")) === 115);
  const burst = record(beforeBurst, await stats(), 115);
  assert.equal(burst.requests, 115);
  assert.equal(burst.overflow, 0);
  assert.ok((await stats()).maxQueueLength <= 100);
  assert.equal((await stats()).maxActive, 2);

  await read('document.getElementById("items").replaceChildren(); true');
  await isolated("localTranslatorStats.delayMs = 30; true");
  await read('document.querySelector("#item-scroller").style.height = "260px"; true');
  const beforeOverload = await stats();
  await addRows("overload", 350, "한국어 과부하 메시지");
  await until(async () => (await stats()).queueLength === 100 && (await stats()).activeCount === 2);
  await isolated("localTranslatorStats.delayMs = 0; true");
  await until(async () => (await rendered("overload")) === 260);
  const afterOverload = await stats();
  const overload = record(beforeOverload, afterOverload, 350);
  assert.equal(overload.requests, 260);
  assert.ok(overload.overflow > 0);
  assert.equal(afterOverload.maxQueueLength, 100);
  assert.equal(
    await read('!!document.querySelector("#overload-349 .ytt-live-chat-translation")'),
    false
  );
  await read('document.querySelector("#item-scroller").style.height = ""; true');
  await read('document.getElementById("items").replaceChildren(); true');
  await isolated("localTranslatorStats.delayMs = 22; true");
  const beforeFeed = await stats();
  for (let i = 0; i < 5; i++) {
    await addRows("feed-" + i, 7, "한국어 채팅 " + i);
    await delay(60);
  }
  await until(async () => (await rendered("feed")) === 35);
  const feed = record(beforeFeed, await stats(), 35);
  assert.equal(feed.requests, 35);
  assert.equal(feed.overflow, 0);
  console.log(
    "Live chat local bounded load:",
    JSON.stringify({ duplicates, burst, overload, feed })
  );

  // 验证关闭开关：立即恢复所有消息原文，并调用 destroy() 释放底层 Translator 实例
  await click(toolbarSwitch);
  await until(() =>
    read(
      `document.querySelector("${toolbarSwitch}").getAttribute("aria-pressed") === "false" && document.querySelectorAll(".ytt-live-chat-translation").length === 0`
    )
  );
  const afterDisable = await isolated(`({
    stats: YTT.LiveChatReceiverTranslation.getStats(),
    destroyedCount: localTranslatorStats.destroyed.length
  })`);
  assert.equal(afterDisable.stats.activeTranslators, 0);
  assert.equal(afterDisable.stats.mountedCount, 0);
  assert.equal(afterDisable.stats.timerIntervalMs, null);
  await delay(220);
  assert.equal((await stats()).autoTicks, afterDisable.stats.autoTicks);
  assert.ok(afterDisable.destroyedCount > 0);

  // 启用后只处理聊天滚动容器内当前可见的历史消息。
  await read(`(() => {
    const scroller = document.getElementById("item-scroller");
    const list = document.getElementById("items");
    list.replaceChildren();
    for (let i = 0; i < 14; i++) {
      const row = document.createElement("yt-live-chat-text-message-renderer");
      row.id = "history-" + i;
      row.style.height = "40px";
      row.innerHTML = '<span id="author-name">@Person</span><span id="message">한국어 역사 메시지 ' + i + '</span>';
      list.append(row);
    }
    scroller.scrollTop = 80;
    return true;
  })()`);
  const beforeManual = await isolated("YTT.LiveChatReceiverTranslation.getStats()");
  await isolated("localTranslatorStats.delayMs = 120; true");
  await click(toolbarSwitch);
  await until(async () => (await rendered("history")) === 5);
  assert.deepEqual(
    await read(
      `[...document.querySelectorAll(".ytt-live-chat-translation")].map(el => el.closest("yt-live-chat-text-message-renderer").id)`
    ),
    ["history-2", "history-3", "history-4", "history-5", "history-6"]
  );
  assert.equal(await read('document.querySelector("#item-scroller").scrollTop'), 80);
  const afterManual = await isolated("YTT.LiveChatReceiverTranslation.getStats()");
  assert.equal(afterManual.enqueued - beforeManual.enqueued, 5);
  assert.equal(
    await read(`document.querySelector("${toolbarSwitch}").getAttribute("aria-pressed")`),
    "true"
  );
  await read(`document.querySelector("#items").append(document.querySelector("#history-1").cloneNode(true));
    document.querySelector("#history-2 #message").replaceWith(Object.assign(document.createElement("span"), {
      id: "message", textContent: "Replacement original"
    })); true`);
  await until(() => read('!document.querySelector("#history-2 .ytt-live-chat-translation")'));
  assert.equal(
    (await isolated("YTT.LiveChatReceiverTranslation.getStats()")).enqueued,
    afterManual.enqueued
  );

  // 关闭使在途结果失效，已有结果仍可被新批次复用。
  await isolated("localTranslatorStats.delayMs = 500; true");
  await read('document.querySelector("#item-scroller").scrollTop = 280; true');
  await until(async () => (await stats()).activeCount > 0);
  await click(toolbarSwitch);
  await until(
    async () => (await isolated("YTT.LiveChatReceiverTranslation.getStats()")).activeCount === 0
  );
  assert.equal(await read('document.querySelectorAll(".ytt-live-chat-translation").length'), 0);
  await isolated("localTranslatorStats.delayMs = 5; true");
  await read('document.querySelector("#item-scroller").scrollTop = 80; true');
  const beforeReuse = await isolated("YTT.LiveChatReceiverTranslation.getStats()");
  await click(toolbarSwitch);
  await until(async () => (await rendered("history")) === 4);
  await click(toolbarSwitch);
  assert.ok(
    (await isolated("YTT.LiveChatReceiverTranslation.getStats()")).deduped > beforeReuse.deduped
  );
  assert.equal(
    await read(`document.querySelector("${toolbarSwitch}").getAttribute("aria-pressed")`),
    "false"
  );

  // 翻译失败仍保留原文与即时反馈。
  await isolated("localTranslatorStats.unavailableMode = true; true");
  await read('document.querySelector("#item-scroller").scrollTop = 280; true');
  await click(toolbarSwitch);
  await until(() =>
    read(`document.querySelector("${toolbarStatus}").textContent.includes("本地翻译不可用")`)
  );
  assert.equal(
    await read('!!document.querySelector("#history-9 .ytt-live-chat-translation")'),
    false
  );
  assert.equal(await readWorker("chatRequests.length"), deepSeekBeforeReceiver);
  await click(toolbarSwitch);
  await isolated("localTranslatorStats.unavailableMode = false; true");

  await isolated("localTranslatorStats.delayMs = 280; true");
  await compareLiveChatTriggers({
    read,
    isolated,
    click,
    until,
    setIntervalMs: changeInterval,
    model: async (source) => {
      const prefix = "한국어 equivalence " + source + " ";
      const texts = await isolated(`localTranslatorStats.translated
        .map(({text}) => text).filter(text => text.startsWith(${JSON.stringify(prefix)}) &&
        !text.endsWith(" seed")).map(text => text.split(" ").at(-1)).sort()`);
      return { calls: texts.length, texts };
    }
  });
  await changeInterval(100);

  await testDraft();
  await read(
    'document.querySelector("yt-live-chat-restricted-participation-renderer").hidden = false; true'
  );
  await until(() => read(`!${node(toggle)} && !${node(panel)}`));
  await read(`document.querySelector("#input").contentEditable = "false";
    document.querySelector("yt-live-chat-restricted-participation-renderer").hidden = true; true`);
  assert.equal(await read(`!!${node(toggle)}`), false);

  // 回放复用同一工具栏，仅保留接收能力。
  await go("/live_chat_replay?v=" + videoId);
  await until(() => read(`${node(toolbarSwitch)}?.disabled === false`));
  assert.equal(await read(`!!${node(toggle)} || !!${node(panel)}`), false);
  const replay = await readContent();
  const replayStats = () => replay("YTT.LiveChatReceiverTranslation.getStats()");
  await installMock(replay);
  assert.equal((await replayStats()).timerIntervalMs, null);
  await click(toolbarSwitch);
  await until(() => read('!!document.querySelector("#msg-ko-1 .ytt-live-chat-translation")'));
  await until(async () => (await replayStats()).timerIntervalMs === 100);
  const beforeHiddenReplay = await replayStats();
  await read('document.querySelector("yt-live-chat-renderer").hidden = true; true');
  await until(async () => (await replayStats()).timerIntervalMs === null);
  await addRows("hidden-replay", 1, "한국어 hidden replay", true);
  await delay(220);
  assert.equal((await replayStats()).localRequests, beforeHiddenReplay.localRequests);
  assert.equal((await replayStats()).cachedCount, beforeHiddenReplay.cachedCount);
  assert.equal(await rendered("msg-ko"), 1);
  await read('document.querySelector("yt-live-chat-renderer").hidden = false; true');
  await until(async () => (await rendered("hidden-replay")) === 1);
  assert.equal((await replayStats()).localRequests, beforeHiddenReplay.localRequests + 1);

  await read(`globalThis.replayPlayer = document.createElement("video");
    document.body.append(replayPlayer);
    replayPlayer.muted = false;
    replayPlayer.dispatchEvent(new Event("pause"));
    true`);
  assert.equal(await read("replayPlayer.muted"), true);
  const beforeFailure = await replayStats();
  await addRows("failure", 1, "Bonjour fixture is unavailable", true);
  await until(async () => (await replayStats()).localRequests === beforeFailure.localRequests + 1);
  for (let i = 0; i < 3; i++) {
    await read(`(() => {
      const node = document.querySelector("#failure-0 #message");
      node.textContent = node.textContent;
      return true;
    })()`);
    await delay(110);
  }
  assert.equal((await replayStats()).localRequests, beforeFailure.localRequests + 1);

  await until(async () => (await replayStats()).fullScans > 1);
  const paused = await replayStats();
  await delay(250);
  assert.equal((await replayStats()).localRequests, paused.localRequests);
  assert.ok((await replayStats()).fullScans > paused.fullScans);

  await read(`replayPlayer.dispatchEvent(new Event("play"));
    replayPlayer.playbackRate = 2;
    document.querySelector("#items").replaceChildren();
    true`);
  await addRows("replay-speed", 32, "한국어 재생 메시지");
  await until(async () => (await rendered("replay-speed")) === 32);

  await read(`replayPlayer.dispatchEvent(new Event("seeking"));
    const oldScroller = document.querySelector("#item-scroller");
    const newScroller = oldScroller.cloneNode(false);
    const newItems = document.createElement("div");
    newItems.id = "items";
    newScroller.append(newItems);
    oldScroller.replaceWith(newScroller);
    replayPlayer.dispatchEvent(new Event("seeked"));
    true`);
  await addRows("replay-forward", 1, "한국어 앞으로");
  await until(async () => (await rendered("replay-forward")) === 1);
  const beforeBack = await replayStats();
  await replay("globalThis.fixtureNow = Date.now; Date.now = () => fixtureNow() + 610000; true");
  await read('document.querySelector("#items").replaceChildren(); true');
  await addRows("replay-back", 32, "한국어 재생 메시지");
  await until(async () => (await rendered("replay-back")) === 32);
  const afterBack = await replayStats();
  assert.equal(afterBack.localRequests, beforeBack.localRequests);
  assert.equal(afterBack.cacheHits - beforeBack.cacheHits, 32);
  await replay("Date.now = fixtureNow; true");

  await read('document.querySelector("#item-scroller").style.height = "350px"; true');
  // Fill the LRU through the existing executor, keeping the fixture DOM and mock latency bounded.
  await replay("localTranslatorStats.delayMs = 0; true");
  const priorCount = (await replayStats()).cachedCount;
  const initialMessages = 2000 - priorCount;
  for (let offset = 0; offset < initialMessages; offset += 100) {
    const count = Math.min(100, initialMessages - offset);
    await addRows("lru-" + offset, count, "한국어 캐시 " + offset);
    await until(async () => (await rendered("lru-" + offset)) === count);
    if (offset !== 0) {
      await read(
        `document.querySelectorAll('[id^="lru-${offset}-"]').forEach(item => item.remove()); true`
      );
    }
  }
  assert.equal((await replayStats()).cachedCount, 2000);
  assert.ok((await replayStats()).cachedBytes < 2 * 1024 * 1024);
  // Touch one entry just before crossing the count cap. The oldest unreferenced entries fall out first.
  await addRows("retained-copy", 1, "한국어 재생 메시지 31", true);
  await until(async () => (await rendered("retained-copy")) === 1);
  for (let offset = 0; offset < 100; offset += 50) {
    await addRows("lru-evict-" + offset, 50, "한국어 새 캐시 " + offset);
    await until(async () => (await rendered("lru-evict-" + offset)) === 50);
  }
  const beforeEvictionProbe = await replayStats();
  // A still-mounted completed message can restore its translation even after text-cache eviction.
  await read('document.querySelector("#lru-0-0 .ytt-live-chat-translation").remove(); true');
  await until(async () => (await rendered("lru-0")) === 100);
  assert.equal((await replayStats()).localRequests, beforeEvictionProbe.localRequests);
  await addRows("evicted-copy", 1, "한국어 캐시 0 0", true);
  await addRows("recent-copy", 1, "한국어 재생 메시지 31", true);
  await until(
    async () => (await rendered("evicted-copy")) === 1 && (await rendered("recent-copy")) === 1
  );
  assert.equal((await replayStats()).localRequests, beforeEvictionProbe.localRequests + 1);
  assert.equal((await replayStats()).cachedCount, 2000);

  await read('document.getElementById("items").replaceChildren(); true');
  await addRows("target-cn", 1, "한국어 번역 언어", true);
  await until(async () => (await rendered("target-cn")) === 1);
  const beforeLanguageChange = (await replayStats()).localRequests;
  const setLanguage = (language) =>
    readWorker(`chrome.storage.local.set({targetLanguage:${JSON.stringify(language)}})`);
  await setLanguage("zh-TW");
  await until(() =>
    read('document.querySelector("#target-cn-0 .ytt-live-chat-translation")?.lang === "zh-TW"')
  );
  assert.equal((await replayStats()).localRequests, beforeLanguageChange + 1);
  await setLanguage("zh-CN");
  await until(() =>
    read('document.querySelector("#target-cn-0 .ytt-live-chat-translation")?.lang === "zh-CN"')
  );
  assert.equal((await replayStats()).localRequests, beforeLanguageChange + 1);

  // Force the byte cap with three large mock translations, without populating persistent storage.
  for (let index = 0; index < 3; index++) {
    await replay(`(() => {
      const row = document.createElement("yt-live-chat-text-message-renderer");
      row.id = "bytes-${index}";
      const text = document.createElement("span");
      text.id = "message";
      text.textContent = "한국어 " + "x".repeat(250000) + ${index};
      row.append(text);
      document.getElementById("items").append(row);
      return true;
    })()`);
    await until(async () => (await rendered("bytes")) === index + 1);
  }
  const byteBound = await replayStats();
  assert.ok(byteBound.cachedCount < 2000);
  assert.ok(byteBound.cachedBytes <= 2 * 1024 * 1024);
  assert.ok(byteBound.maxCached === 2000);
  console.log(
    "Live chat LRU bounds:",
    JSON.stringify({
      maxCount: byteBound.maxCached,
      countAfterByteEviction: byteBound.cachedCount,
      bytesAfterByteEviction: byteBound.cachedBytes,
      reusedAfterTenMinutes: 32
    })
  );

  await replay("localTranslatorStats.delayMs = 500; true");
  await addRows("old-position", 1, "한국어 이전 위치");
  await until(async () => (await replayStats()).activeCount === 1);
  await read(`history.pushState({}, "", "/live_chat_replay?v=fixture0005");
    const item = document.querySelector("#old-position-0");
    item.id = "other-video";
    item.querySelector("#message").textContent = "한국어 다른 동영상";
    true`);
  await until(async () => (await replayStats()).activeCount === 0);
  assert.equal(
    await read('!!document.querySelector("#other-video .ytt-live-chat-translation")'),
    false
  );
  assert.equal(await read(`!!${node(toolbar)}`), false);

  await go("/watch?fixture=live-chat&v=" + videoId);
  await until(() => read(`!!${node(toggle, true)} && !!${node(toolbar, true)}`));
  assert.equal(
    await read(`(() => {
    const chat = document.querySelector("iframe").contentDocument;
    const controls = chat.querySelector("${toolbar}").getBoundingClientRect();
    const actions = chat.querySelector("#native-header-actions").getBoundingClientRect();
    return controls.right <= actions.left &&
      chat.querySelector("yt-live-chat-header-renderer").getBoundingClientRect().height === 40;
  })()`),
    true
  );
  const liveWatchPlacement = await read(`(() => {
    const video = document.getElementById("fixture-live-video");
    video.muted = false;
    const host = document.querySelector("ytt-page-translation-button");
    return {
      videoMuted: video.muted,
      parentIsRoot: host.parentElement === document.documentElement,
      insideActions: Boolean(host.closest("ytd-watch-metadata #actions")),
      positionStyle: getComputedStyle(host).position
    };
  })()`);
  assert.deepEqual(liveWatchPlacement, {
    videoMuted: true,
    parentIsRoot: true,
    insideActions: false,
    positionStyle: "fixed"
  });
  await click(toolbarSwitch, true);
  const switchChecked = (embedded) =>
    read(`${node(toolbarSwitch, embedded)}?.getAttribute("aria-pressed")`);
  await until(async () => (await switchChecked(true)) === "true");
  await read(
    `document.querySelector("iframe").contentDocument.querySelector("#view-selector").textContent = "Live chat"; true`
  );
  assert.equal(await switchChecked(true), "true");
  await read(`document.querySelector("ytd-live-chat-frame").setAttribute("collapsed", ""); true`);
  await until(() => read(`!${node(toolbar, true)}`));
  assert.equal(
    await read('getComputedStyle(document.querySelector("ytt-page-translation-button")).position'),
    "fixed"
  );
  assert.deepEqual(await readWorker("liveTitleRequests"), []);
  await read(`document.getElementById("live-later").scrollIntoView({block:"center"}); true`);
  assert.ok(await read("scrollY > 500"));
  await click("ytt-page-translation-button");
  await until(() =>
    read(
      'document.querySelector("#live-later").textContent.includes("译文 Later live recommendation")'
    )
  );
  assert.deepEqual(await readWorker("liveTitleRequests"), [
    "Live stream title",
    "Later live recommendation"
  ]);
  await read("scrollTo(0, 0); true");
  await read(`document.querySelector("ytd-live-chat-frame").removeAttribute("collapsed"); true`);
  await until(async () => (await switchChecked(true)) === "true");
  await read(`const chatWindow = document.querySelector("iframe").contentWindow;
    chatWindow.beforeLiveChatReload = true;
    chatWindow.location.reload(); true`);
  await until(
    async () =>
      (await read('!document.querySelector("iframe").contentWindow.beforeLiveChatReload')) &&
      (await switchChecked(true)) === "true" &&
      (await read(`Boolean(${node(toggle, true)})`))
  );
  assert.equal(
    await read(
      `document.querySelector("iframe").contentDocument.querySelectorAll("${toolbar}").length`
    ),
    1
  );
  await click(toggle, true);
  await until(() =>
    read(`${node(select, true)}?.value === "ja" && !${node(select, true)}.disabled`)
  );
  await read(`${node(original, true)}.focus(); true`);
  await command("Input.insertText", { text: "iframe fixture" }, page);
  await click(translate, true);
  await until(() => read(`${node(preview, true)}?.textContent === "訳 iframe fixture"`));
  await read(`history.pushState({}, "", "/watch?v=fixture0005");
    document.querySelector("ytd-live-chat-frame")?.setAttribute("hidden", "");
    document.getElementById("movie_player")?.classList.remove("ytp-live");
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() => read(`!${node(toggle, true)} && !${node(toolbar, true)}`));
  const normalWatchPlacement = await read(`(() => {
    const host = document.querySelector("ytt-page-translation-button");
    return {
      inlineAttr: host.hasAttribute("data-ytt-live-inline"),
      parentIsRoot: host.parentElement === document.documentElement,
      positionStyle: getComputedStyle(host).position
    };
  })()`);
  assert.deepEqual(normalWatchPlacement, {
    inlineAttr: false,
    parentIsRoot: true,
    positionStyle: "fixed"
  });
  console.log(
    "Live chat pop-out, embedded continuation, local receiver translation, bounded burst and feed, permissions, replay, SPA and native input fixtures passed"
  );
}
