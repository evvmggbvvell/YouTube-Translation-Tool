import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { channelNameFixture } from "./channel-name-browser-tests.mjs";

const button = ".ytt-channel-description-button";
const label = `document.querySelector("${button}")?.textContent`;
const id = "UC" + "d".repeat(22);
const first = {
  path: "/@AboutFixture/videos",
  id,
  name: "Fixture Channel",
  panel: "fixture-panel"
};
const second = {
  ...first,
  path: "/@AnotherFixture/shorts",
  id: "UC" + "e".repeat(22),
  panel: "second-panel"
};
const fixtureQuery = "?fixture=channel-description";
const copyright = "Copyright 2015 MakeUs Co.,Ltd. All rights reserved";

export const channelDescriptionFixture =
  channelNameFixture +
  `
  <style>
    tp-yt-paper-dialog { display: block; width: min(540px, 90vw); padding: 24px; overflow: auto; max-height: 410px; }
    tp-yt-paper-dialog[aria-hidden=true] { display: none; }
    ytd-about-channel-renderer, yt-description-preview-view-model { display: block; }
    #about-container { font: 14px/20px sans-serif; }
    #about-container .subheadline { font: bold 20px/28px serif; margin: 5px 0 9px; }
    #about-container > yt-attributed-string { white-space: pre-wrap; overflow-wrap: anywhere; }
  </style>
  <ytd-popup-container><tp-yt-paper-dialog role="dialog" aria-hidden="true" tabindex="-1">
    <ytd-engagement-panel-section-list-renderer dialog>
      <button id="fixture-close">Close</button>
    </ytd-engagement-panel-section-list-renderer>
  </tp-yt-paper-dialog></ytd-popup-container>
  <script>
    window.dialog = document.querySelector("tp-yt-paper-dialog");
    window.panel = dialog.firstElementChild;
    window.closeAbout = () => dialog.setAttribute("aria-hidden", "true");
    window.linkClicks = 0;
    window.setChannel = (entry) => {
      installChannel(entry);
      const header = document.querySelector("yt-page-header-view-model");
      header.insertAdjacentHTML("beforeend", '<yt-description-preview-view-model><button>…更多</button></yt-description-preview-view-model>');
      header.querySelector("yt-description-preview-view-model button").onclick = () =>
        dialog.setAttribute("aria-hidden", "false");
      const model = document.querySelector("ytd-browse").data.header.pageHeaderRenderer.content.pageHeaderViewModel;
      model.description = {descriptionPreviewViewModel: {rendererContext: {commandContext: {onTap: {innertubeCommand: {
        showEngagementPanelEndpoint: {engagementPanel: {engagementPanelSectionListRenderer: {targetId: entry.panel}}}
      }}}}}};
    };
    window.fillAbout = (panelId, changed = "", length = 0) => {
      panel.setAttribute("target-id", panelId);
      panel.querySelector("ytd-about-channel-renderer")?.remove();
      panel.insertAdjacentHTML("beforeend", '<ytd-about-channel-renderer><div id="about-container">' +
        '<h2 class="subheadline"><yt-attributed-string>说明</yt-attributed-string></h2>' +
        '<yt-attributed-string id="fixture-description"><span>Welcome to our channel. 👩🏽‍💻 #YTT @Official\u005cn\u005cn' +
        'New episodes, visit youtube.com/fixture or </span><a href="https://example.org/fixture">our link</a>' +
        '<span>.\u005cnCopyright 2015 </span><strong>MakeUs Co.,Ltd.</strong><span> All rights reserved</span><br>' +
        '<span id="fixture-last">New videos on Fridays.</span></yt-attributed-string>' +
        '<div id="links-section"><h2 class="subheadline">链接</h2><a href="https://example.org/social">Instagram</a></div>' +
        '<div id="additional-info-container"><h2 class="subheadline">更多信息</h2><p>@Handle · 2015 · 90 views</p></div>' +
        '</div></ytd-about-channel-renderer>');
      window.description = document.querySelector("#fixture-description");
      window.nativeLink = description.querySelector("a");
      nativeLink.onclick = (event) => { event.preventDefault(); linkClicks++; };
      if (changed || length) {
        document.querySelector("#fixture-last").textContent = changed + " Long text paragraph.".repeat(length);
      }
      window.originalText = description.textContent;
      window.adjacent = ["#links-section", "#additional-info-container"].map(s=>document.querySelector(s).outerHTML);
    };
    document.querySelector("#fixture-close").onclick = closeAbout;
  </script>`;

export async function testChannelDescription({
  read,
  readWorker,
  command,
  page,
  until,
  youtube,
  readIsolated
}) {
  const text = (value) => until(() => read(`${label} === ${JSON.stringify(value)}`));
  const count = () => readWorker("descriptionFixture.calls.length");
  const messages = () => readWorker("descriptionFixture.messages");
  const original = () => read("description.textContent === originalText");
  const mode = (value) => readWorker(`descriptionFixture.mode = ${JSON.stringify(value)}`);
  const fill = (panel = first.panel, source = "", length = 0) =>
    read(`fillAbout(${JSON.stringify(panel)}, ${JSON.stringify(source)}, ${length}); originalText`);
  const install = (entry) => read(`setChannel(${JSON.stringify(entry)}); true`);
  const show = () => read('dialog.setAttribute("aria-hidden", "false"); true');
  const hide = () => read("closeAbout(); true");
  const gone = () => until(() => read(`!document.querySelector("${button}")`));
  const open = async () => {
    await show();
    await text("翻译说明");
    assert.equal(await original(), true);
    assert.equal(await read(`document.querySelectorAll("${button}").length`), 1);
  };

  async function click(selector = button) {
    const position = await read(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      element.scrollIntoView({block:"nearest"});
      const r = element.getBoundingClientRect();
      return {x:r.x+r.width/2, y:r.y+r.height/2};
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command(
        "Input.dispatchMouseEvent",
        {
          type,
          ...position,
          button: "left",
          clickCount: 1
        },
        page
      );
    }
  }

  async function navigate(path, entry) {
    await read(`dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", ${JSON.stringify(path + fixtureQuery)});
      ${entry ? `setChannel(${JSON.stringify(entry)});` : ""}
      dispatchEvent(new Event("yt-navigate-finish")); true`);
  }

  async function layout(zoom, dark) {
    return read(`(() => {
      dialog.style.zoom = ${zoom};
      document.documentElement.toggleAttribute("dark", ${dark});
      const b = document.querySelector("${button}"), h = b.parentElement.firstElementChild;
      const ctx = document.createElement("canvas").getContext("2d");
      const text = e => {
        const r = document.createRange();
        r.selectNodeContents(e);
        const box = r.getBoundingClientRect();
        const style = getComputedStyle(e);
        ctx.font = [style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(" ");
        const m = ctx.measureText(e.textContent);
        return {left:box.left,right:box.right,bottom:box.bottom +
          (m.actualBoundingBoxDescent-m.fontBoundingBoxDescent) * e.currentCSSZoom};
      };
      const a = text(h.firstElementChild), z = text(b), style = getComputedStyle(b);
      return { offset:z.bottom-a.bottom,
        gap:z.left-a.right, fits:z.right < dialog.getBoundingClientRect().right,
        flex:getComputedStyle(b.parentElement).alignItems, normal:style.fontWeight,
        sizes:parseFloat(style.fontSize) < parseFloat(getComputedStyle(h).fontSize),
        border:style.borderTopWidth, background:style.backgroundColor, color:style.color, title:h.textContent };
    })()`);
  }

  await readWorker(`(async () => {
    await updateApiKey(${JSON.stringify(randomUUID())});
    await chrome.storage.local.set({cacheEnabled:true,targetLanguage:"zh-CN",uiLanguage:"zh-CN",
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID});
    globalThis.descriptionFixture = {originalFetch:fetch,calls:[],messages:0,mode:""};
    descriptionFixture.listener = ({type}) => {
      if (type === "TRANSLATE_CHANNEL_DESCRIPTION") descriptionFixture.messages++;
    };
    chrome.runtime.onMessage.addListener(descriptionFixture.listener);
    globalThis.fetch = async (_url, options) => {
      const state = descriptionFixture;
      const body = JSON.parse(options.body);
      const input = JSON.parse(body.messages[1].content);
      const call = {parts:input.itemsToTranslate,aborted:false};
      state.calls.push(call);
      options.signal.addEventListener("abort", () => {call.aborted = true;}, {once:true});
      const mode = state.mode;
      if (mode === "hold") await new Promise(resolve=>{ state.release = resolve; });
      if (mode === "fail") return new Response(null,{status:500});
      const translations = input.itemsToTranslate.map(({id})=>({
        id,translatedText: mode === "hold" ? "旧结果" : "<b>频道译文</b>"
      }));
      return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({translations})}}]});
    };
  })()`);

  try {
    await command("Page.navigate", { url: youtube + first.path + fixtureQuery }, page);
    await until(() =>
      read('typeof setChannel === "function" && document.querySelector("video")?.muted')
    );
    await install(first);
    await show();
    await gone();
    await fill("unrelated-panel");
    await gone();
    await hide();
    await fill();
    const headingPosition = await read(`(() => {
      dialog.style.display = "block";
      const h = document.querySelector("#about-container > h2");
      const {left, top} = h.getBoundingClientRect();
      dialog.style.removeProperty("display");
      return {left,top};
    })()`);
    await open();
    assert.deepEqual(
      await read(`(() => {
      const {left,top} = document.querySelector(".ytt-channel-description-heading > h2").getBoundingClientRect();
      return {left,top};
    })()`),
      headingPosition
    );
    assert.equal(await count(), 0);
    assert.equal(await messages(), 0);
    await read(`document.querySelector("${button}").click(); true`);
    assert.equal(await messages(), 0);
    await command(
      "Emulation.setDeviceMetricsOverride",
      {
        width: 360,
        height: 700,
        deviceScaleFactor: 1,
        mobile: false
      },
      page
    );
    // Chrome versions may serialize flex-end as flow-end in computed styles.
    const endAlignment = await read(`(() => {
      const probe = document.createElement("div");
      probe.style.display = "flex";
      probe.style.alignItems = "flex-end";
      document.body.append(probe);
      const alignment = getComputedStyle(probe).alignItems;
      probe.remove();
      return alignment;
    })()`);
    assert.match(endAlignment, /^(?:flex|flow)-end$/);
    for (const [zoom, dark] of [
      [1, false],
      [1.25, true],
      [1.5, false]
    ]) {
      const metrics = await until(async () => {
        const actual = await layout(zoom, dark);
        return Math.abs(actual.offset) <= 0.5 && actual;
      });
      assert.ok(metrics.gap > 0 && metrics.fits);
      assert.deepEqual(
        [
          metrics.flex,
          metrics.normal,
          metrics.sizes,
          metrics.border,
          metrics.background,
          metrics.title
        ],
        [endAlignment, "400", true, "0px", "rgba(0, 0, 0, 0)", "说明"]
      );
      assert.equal(metrics.color, dark ? "rgb(174, 174, 174)" : "rgb(90, 90, 90)");
    }
    await command("Emulation.clearDeviceMetricsOverride", {}, page);
    await read('dialog.style.zoom = ""; document.querySelector("#fixture-close").focus(); true');
    for (const type of ["keyDown", "keyUp"]) {
      await command(
        "Input.dispatchKeyEvent",
        { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
        page
      );
    }
    assert.equal(await read(`document.querySelector("${button}").matches(":focus-visible")`), true);
    assert.equal(
      await read(`getComputedStyle(document.querySelector("${button}")).outlineStyle`),
      "solid"
    );
    for (const type of ["keyDown", "keyUp"]) {
      await command(
        "Input.dispatchKeyEvent",
        {
          type,
          key: "Enter",
          code: "Enter",
          windowsVirtualKeyCode: 13,
          ...(type === "keyDown" ? { text: "\r", unmodifiedText: "\r" } : {})
        },
        page
      );
    }
    await text("查看原文");
    assert.equal(await count(), 1);
    assert.equal(await messages(), 1);
    const translated = await read("description.textContent");
    for (const literal of [
      copyright,
      "👩🏽‍💻 #YTT @Official",
      "youtube.com/fixture",
      "our link",
      "<b>频道译文</b>"
    ]) {
      assert.ok(translated.includes(literal), translated);
    }
    assert.equal(
      await read(`description.querySelector("b") === null &&
      description.querySelector("a") === nativeLink &&
      ["#links-section", "#additional-info-container"].every((s,i)=>document.querySelector(s).outerHTML === adjacent[i]) &&
      description.textContent.match(/\\n/g).length === originalText.match(/\\n/g).length`),
      true
    );
    assert.equal(
      await readWorker(`!descriptionFixture.calls[0].parts.some(({text})=>
      /Copyright|MakeUs|youtube.com|#YTT|@Official|our link/.test(text))`),
      true
    );
    await click("#fixture-description a");
    assert.equal(await read("linkClicks"), 1);
    await click();
    await text("查看译文");
    assert.equal(await original(), true);
    await click();
    await text("查看原文");
    assert.equal(await read("description.textContent"), translated);
    assert.equal(await messages(), 1);

    await click("#fixture-close");
    await gone();
    assert.equal(await original(), true);
    await open();
    await click();
    await text("查看原文");
    assert.equal(await count(), 1);
    await read(`(() => {
      const native = document.querySelector("ytd-about-channel-renderer");
      const copy = native.cloneNode(true);
      native.replaceWith(copy);
      window.description = copy.querySelector("#fixture-description");
      return true;
    })()`);
    await text("翻译说明");
    assert.equal(await original(), true);
    await click();
    await text("查看原文");
    assert.equal(await count(), 1);

    for (const tab of ["streams", "playlists", "shorts"]) {
      const path = "/@AboutFixture/" + tab;
      await navigate(path, { ...first, path });
      await text("翻译说明");
      assert.equal(await original(), true);
      await click();
      await text("查看原文");
    }
    assert.equal(await count(), 1);
    await read("history.back(); true");
    await gone();
    await install({ ...first, path: "/@AboutFixture/playlists" });
    await text("翻译说明");
    await read("history.forward(); true");
    await gone();
    await install({ ...first, path: "/@AboutFixture/shorts" });
    await text("翻译说明");

    await command("Page.reload", {}, page);
    await until(() =>
      read('typeof setChannel === "function" && document.querySelector("video")?.muted')
    );
    await install({ ...first, path: "/@AboutFixture/shorts" });
    await fill();
    await open();
    const previously = await messages();
    await click();
    await text("查看原文");
    assert.equal(await count(), 1);
    assert.equal(await messages(), previously + 1);
    await fill(first.panel, "Changed text");
    await text("翻译说明");
    assert.equal(await original(), true);
    await mode("fail");
    await click();
    await until(() =>
      read(
        'document.querySelector(".ytt-channel-description-status")?.textContent === "翻译失败，请重试"'
      )
    );
    assert.equal(await original(), true);
    const world = await readIsolated();
    await world(`(() => {
      globalThis.descriptionFixtureSend = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message, ...args) =>
        message.type === YTT.Messages.TRANSLATE_CHANNEL_DESCRIPTION
          ? Promise.resolve({ ok: false, code: "LOCAL_LANGUAGE_PACK_REQUIRED" })
          : descriptionFixtureSend(message, ...args);
      return true;
    })()`);
    await click();
    const state = 'document.querySelector(".ytt-channel-description-status")';
    await until(() => read(`${state}.textContent.includes("Chrome")`));
    await read(
      `window.aboutLocaleStatus = ${state}; window.aboutLocaleButton = document.querySelector("${button}"); true`
    );
    const beforeChangingLanguage = await count();
    await readWorker('chrome.storage.local.set({ uiLanguage: "en" })');
    await text("Translate description");
    await until(() => read('aboutLocaleStatus.textContent.includes("Manage language packs")'));
    assert.equal(
      await read(
        `${state} === aboutLocaleStatus && document.querySelector("${button}") === aboutLocaleButton`
      ),
      true
    );
    assert.equal(await original(), true);
    assert.equal(await count(), beforeChangingLanguage);
    await readWorker('chrome.storage.local.set({ uiLanguage: "zh-CN" })');
    await text("翻译说明");
    await world("chrome.runtime.sendMessage = descriptionFixtureSend; true");
    await mode("");
    await click();
    await text("查看原文");
    assert.equal(await count(), 3);

    await fill(first.panel, "Held when closed");
    await text("翻译说明");
    await mode("hold");
    await click();
    await text("翻译中…");
    await until(() => readWorker("Boolean(descriptionFixture.release)"));
    await click();
    assert.equal(await count(), 4);
    await hide();
    await gone();
    await until(() => readWorker("descriptionFixture.calls.at(-1).aborted"));
    await readWorker("descriptionFixture.release(); descriptionFixture.release = null;");
    await open();
    assert.equal(await original(), true);

    await click();
    await until(() => readWorker("Boolean(descriptionFixture.release)"));
    await navigate(second.path, second);
    await gone();
    await until(() => readWorker("descriptionFixture.calls.at(-1).aborted"));
    await fill(second.panel);
    await text("翻译说明");
    await readWorker("descriptionFixture.release(); descriptionFixture.release = null;");
    assert.equal(await original(), true);
    await mode("");
    await click();
    await text("查看原文");
    assert.equal(await count(), 6);
    await readWorker('chrome.storage.local.set({targetLanguage:"en",uiLanguage:"en"})');
    await text("Translate description");
    assert.equal(await original(), true);
    await click();
    await text("Show original");
    assert.equal(await count(), 7);

    await fill(second.panel, "A long description.", 230);
    await text("Translate description");
    await click();
    await text("Show original");
    assert.ok((await count()) > 9);
    await click();
    await text("Show translation");
    assert.equal(await original(), true);
    await navigate("/watch", null);
    await gone();
    await read(
      'document.querySelector("video").replaceWith(document.createElement("video")); true'
    );
    await until(() => read('document.querySelector("video").muted'));
    assert.equal(await read("description.textContent.includes('旧结果')"), false);
    console.log(
      "Channel description: native fixture layout, text, cache, retries, tabs, cancellation and mute verified"
    );
  } finally {
    await command("Emulation.clearDeviceMetricsOverride", {}, page);
    await readWorker(`(async () => {
      descriptionFixture.release?.();
      fetch = descriptionFixture.originalFetch;
      chrome.runtime.onMessage.removeListener(descriptionFixture.listener);
      await updateApiKey("");
      await chrome.storage.local.set({targetLanguage:"zh-CN",uiLanguage:"zh-CN"});
      await clearTranslationCache();
    })()`);
  }
}
