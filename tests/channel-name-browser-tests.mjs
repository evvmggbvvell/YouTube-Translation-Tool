import assert from "node:assert/strict";

const source = "안녕하세요원이입니다잘부탁드립니다";
const chinese = "你好，我是 Woni，请多关照";
const channelId = "UC" + "a".repeat(22);
const secondId = "UC" + "b".repeat(22);

export const channelNameFixture = `
  <style>
    .fixture-channel-heading { display: flex; flex-direction: column; width: min(690px, 90vw); }
    .ytPageHeaderViewModelTitle { display: flow-root; overflow: hidden; font: bold 32px/40px sans-serif; }
    .ytPageHeaderViewModelTitle h1 { display: inline; font: inherit; overflow-wrap: anywhere; }
    .fixture-native-verification { display: inline-block; width: 24px; height: 24px; margin-left: 8px; vertical-align: middle; }
    :root { --yt-spec-text-secondary: rgb(90, 90, 90); }
    :root[dark] { --yt-spec-text-secondary: rgb(174, 174, 174); }
  </style>
  <main id="fixture-channel"></main><video></video>
  <script>
    window.installChannel = ({name, path, id, conflict, reuse = false}) => {
      const host = document.querySelector("#fixture-channel");
      if (!reuse || !host.firstElementChild) {
        host.innerHTML = '<ytd-browse page-subtype="channels"><yt-page-header-view-model>' +
          '<div class="fixture-channel-heading"><yt-dynamic-text-view-model class="ytPageHeaderViewModelTitle">' +
          '<h1><span></span><span class="fixture-native-verification" aria-hidden="true"></span></h1>' +
          '</yt-dynamic-text-view-model><div id="fixture-channel-handle"></div>' +
          '</div></yt-page-header-view-model></ytd-browse>';
      }
      host.querySelector("h1 span").textContent = name;
      host.querySelector("#fixture-channel-handle").textContent = path.split("/")[1];
      host.firstElementChild.data = {
        header: { pageHeaderRenderer: { content: { pageHeaderViewModel: {
          title: {dynamicTextViewModel: {text: {content: name}}}
        }}}},
        metadata: {channelMetadataRenderer: {externalId: conflict || id}},
        contents: {twoColumnBrowseResultsRenderer: {tabs: [{tabRenderer: {
          selected: true, endpoint: {
            commandMetadata: {webCommandMetadata: {url: path}},
            browseEndpoint: {browseId: id, canonicalBaseUrl: path.split("/").slice(0,2).join("/")}
          }
        }}]}}
      };
    };
  </script>`;

export async function testChannelName({
  read,
  readWorker,
  command,
  page,
  until,
  youtube,
  isolated
}) {
  const selector = ".ytt-channel-name-button";
  const button = 'document.querySelector(".ytt-channel-name-button")';
  const status = 'document.querySelector(".ytt-channel-name-status")';
  const query = "?fixture=channel-name";
  const first = { name: source, path: "/@FixtureKorean/videos", id: channelId };
  const firstRoot = "/@FixtureKorean";
  const second = { name: source, path: "/@FixtureOther/shorts", id: secondId };
  const unchanged = { name: "中文 ＆ Woni 👩🏽‍💻", path: "/@FixtureOther/playlists" };
  const install = (entry) => read(`installChannel(${JSON.stringify(entry)}); true`);
  const mounts = () => until(() => read(`Boolean(${button} && ${status})`));
  const noTranslation = () => read(`${button}?.textContent === "翻译频道" && ${status}?.hidden`);
  const feedback = (value) =>
    until(() => read(`${status}?.textContent === ${JSON.stringify(value)} && !${status}.hidden`));
  const calls = () => readWorker("channelFixture.calls");
  const messages = () => readWorker("channelFixture.messages");
  async function click() {
    const { x, y } = await read(`(() => {
      const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x: rect.x + rect.width/2, y: rect.y + rect.height/2};
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command(
        "Input.dispatchMouseEvent",
        { type, x, y, button: "left", clickCount: 1 },
        page
      );
    }
  }
  const start = (path) =>
    read(`dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", ${JSON.stringify(path + query)}); true`);
  const finish = () => read('dispatchEvent(new Event("yt-navigate-finish")); true');
  async function navigate(entry) {
    await start(entry.path);
    await install(entry);
    await finish();
    await mounts();
    assert.equal(await noTranslation(), true);
  }
  async function reload(entry) {
    await command("Page.reload", {}, page);
    await until(() =>
      read('typeof installChannel === "function" && !document.querySelector("h1")')
    );
    await install(entry);
    await mounts();
    assert.equal(await noTranslation(), true);
  }

  await readWorker(`(async () => {
    await updateApiKey("");
    await chrome.storage.local.set({cacheEnabled:true,cacheTitles:true,targetLanguage:"zh-CN",uiLanguage:"zh-CN",
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID});
    globalThis.channelFixture = { originalFetch: fetch, calls: [], messages: 0, mode: "" };
    channelFixture.recordMessage = ({type}) => {
      if (type === "TRANSLATE_CHANNEL_NAME") channelFixture.messages++;
    };
    chrome.runtime.onMessage.addListener(channelFixture.recordMessage);
    globalThis.fetch = async (_url, options) => {
      const state = channelFixture;
      const body = JSON.parse(options.body);
      const [system, user] = body.messages;
      const [item] = JSON.parse(user.content).itemsToTranslate;
      const call = { model: body.model, prompt: system.content, source: item.text, aborted: false };
      state.calls.push(call);
      options.signal.addEventListener("abort", () => { call.aborted = true; }, { once: true });
      const mode = state.mode;
      if (mode === "hold") {
        await new Promise(resolve => { state.release = resolve; });
      }
      if (mode === "fail") {
        return new Response(null, {status: 500});
      }
      const translatedText = mode === "same" ? item.text :
        mode === "markup" ? "<strong>Literal text</strong>" :
        mode === "hold" ? "旧频道迟到结果" : ${JSON.stringify(chinese)};
      return Response.json({choices:[{finish_reason:"stop",message:{
        content:JSON.stringify({translations:[{id:item.id,translatedText}]})
      }}]});
    };
  })()`);

  await command("Page.navigate", { url: youtube + "/" + query }, page);
  await until(() =>
    read('typeof installChannel === "function" && document.querySelector("video").muted')
  );
  await install(first);
  assert.equal(await read(`Boolean(${button})`), false);
  const badgeBox = () =>
    read('document.querySelector(".fixture-native-verification").getBoundingClientRect().toJSON()');
  const originalBadge = await badgeBox();
  // 有些频道没有主页标签，根地址由 YouTube 直接选中「视频」。
  await start(firstRoot);
  await finish();
  await mounts();
  assert.equal(await noTranslation(), true);
  assert.deepEqual(await calls(), []);
  assert.equal(await messages(), 0);
  await read(`${button}.click(); true`);
  assert.equal(await noTranslation(), true);
  assert.equal(await messages(), 0);

  const layout = () =>
    read(`(() => {
    const b = ${button}, h = document.querySelector("h1"), t = h.parentElement;
    const bounds = b.getBoundingClientRect(), name = h.getBoundingClientRect();
    return {inline: b.hasAttribute("data-ytt-inline"), x: bounds.x, right: bounds.right,
      y: bounds.y, bottom: bounds.bottom, nameRight: name.right, nameBottom: name.bottom,
      width: t.getBoundingClientRect().right, color: getComputedStyle(b).color,
      font: getComputedStyle(h).fontSize, original: h.textContent};
  })()`);
  const initial = await layout();
  assert.deepEqual(await badgeBox(), originalBadge);
  assert.equal(initial.inline, true, JSON.stringify(initial));
  assert.ok(
    Math.abs(initial.x - initial.nameRight - 12) < 0.5 &&
      Math.abs(initial.bottom - initial.nameBottom) < 0.5 &&
      initial.right <= initial.width,
    JSON.stringify(initial)
  );
  await read('document.documentElement.setAttribute("dark",""); true');
  assert.equal((await layout()).color, "rgb(174, 174, 174)");
  assert.deepEqual(await badgeBox(), originalBadge);
  await read('document.querySelector(".fixture-channel-heading").style.width="165px"; true');
  await until(async () => (await layout()).inline === false);
  const narrow = await layout();
  assert.ok(narrow.y >= narrow.nameBottom && narrow.right <= narrow.width, JSON.stringify(narrow));
  assert.equal(narrow.font, initial.font);
  assert.equal(narrow.original, source);
  await read('document.querySelector(".fixture-channel-heading").style.width="690px"; true');
  await until(async () => (await layout()).inline);

  await click();
  await feedback("请先配置 API Key");
  assert.equal((await calls()).length, 0);
  await readWorker("updateApiKey(crypto.randomUUID())");
  await readWorker('channelFixture.mode = "fail"');
  await click();
  await feedback("翻译失败，请重试");
  const beforeChangingLanguage = (await calls()).length;
  await read(
    `window.channelLocaleStatus = ${status}; window.channelLocaleButton = ${button}; true`
  );
  await readWorker('chrome.storage.local.set({ uiLanguage: "en" })');
  await feedback("Translation failed. Try again.");
  assert.equal(
    await read(`${status} === channelLocaleStatus && ${button} === channelLocaleButton`),
    true
  );
  assert.equal((await calls()).length, beforeChangingLanguage);
  await readWorker('chrome.storage.local.set({ uiLanguage: "zh-CN" })');
  await feedback("翻译失败，请重试");
  await readWorker('channelFixture.mode = ""');
  await click();
  await feedback(chinese);
  assert.equal(await read('document.querySelector("h1").textContent'), source);
  assert.equal(
    await read('document.querySelector("#fixture-channel-handle").textContent'),
    "@FixtureKorean"
  );
  assert.equal(
    await read(
      `${status}.getBoundingClientRect().top >= document.querySelector("h1").getBoundingClientRect().bottom`
    ),
    true
  );
  const request = (await calls()).at(-1);
  assert.match(
    request.prompt,
    /普通词语、短语或完整句子。凡具有明确自然语言含义的内容，均应正常翻译/
  );
  assert.match(
    request.prompt,
    /人名、艺名、团体名、品牌名.*广泛认可的译名；没有可靠译名时保留原名或采用适当的音译/
  );
  assert.match(request.prompt, /保留或规范翻译专有名词，并翻译其余内容/);
  assert.equal(request.source, source);
  assert.equal(request.model, "deepseek-flash");
  const paid = (await calls()).length;
  await click();
  assert.equal(await noTranslation(), true);
  await click();
  await feedback(chinese);
  assert.equal((await calls()).length, paid);
  const messagesBeforeReload = await messages();
  await reload(first);
  assert.equal((await calls()).length, paid);
  assert.equal(await messages(), messagesBeforeReload);
  await click();
  await feedback(chinese);
  assert.equal((await calls()).length, paid);

  const featured = { ...first, path: "/@FixtureKorean/featured", reuse: true };
  await navigate(featured);
  await click();
  await feedback(chinese);
  assert.equal((await calls()).length, paid);

  const renamed = { ...featured, name: "名前を変更したチャンネル 🚲" };
  await install(renamed);
  await until(noTranslation);
  await readWorker('channelFixture.mode = "hold"');
  await click();
  await until(() => readWorker("Boolean(channelFixture.release)"));
  assert.equal(await read(`${button}.disabled && ${button}.textContent === "翻译中…"`), true);
  await start(second.path);
  await finish();
  assert.equal(await read(`Boolean(${button})`), false);
  await install({ ...second, conflict: channelId, reuse: true });
  assert.equal(await read(`Boolean(${button})`), false);
  await install({ ...second, reuse: true });
  await mounts();
  await until(() => readWorker("channelFixture.calls.at(-1).aborted"));
  await readWorker('channelFixture.release(); channelFixture.mode = "markup"');
  assert.equal(await noTranslation(), true);
  await click();
  await feedback("<strong>Literal text</strong>");
  assert.equal(await read(`${status}.childElementCount`), 0);
  assert.equal((await calls()).length, paid + 2);
  await read(`const host = document.querySelector("#fixture-channel");
    const clone = host.firstElementChild.cloneNode(true);
    clone.data = host.firstElementChild.data;
    host.firstElementChild.replaceWith(clone);
    true`);
  await until(noTranslation);
  assert.equal(await read('document.querySelectorAll(".ytt-channel-name-button").length'), 1);
  await click();
  await feedback("<strong>Literal text</strong>");
  assert.equal((await calls()).length, paid + 2);

  await navigate(unchanged);
  await readWorker('channelFixture.mode = "same"');
  await click();
  await feedback("名称无需翻译");
  await click();
  await click();
  await feedback("名称无需翻译");
  assert.equal((await calls()).length, paid + 3);
  await reload(unchanged);
  await click();
  await feedback("名称无需翻译");
  assert.equal((await calls()).length, paid + 4);

  await read("history.back(); true");
  await until(() => read(`location.pathname === ${JSON.stringify(second.path)}`));
  await install(second);
  await mounts();
  assert.equal(await noTranslation(), true);
  await read("history.forward(); true");
  await until(() => read(`location.pathname === ${JSON.stringify(unchanged.path)}`));
  await install(unchanged);
  await mounts();
  assert.equal(await noTranslation(), true);

  await navigate(first);
  await readWorker('channelFixture.mode = "same"; chrome.storage.local.set({cacheTitles:false})');
  await click();
  await feedback("名称无需翻译");
  assert.equal((await calls()).length, paid + 5);
  await readWorker(
    'channelFixture.mode = ""; chrome.storage.local.set({cacheTitles:true,targetLanguage:"en"})'
  );
  await until(noTranslation);
  await click();
  await feedback(chinese);
  assert.match((await calls()).at(-1).prompt, /English/);

  const clearing = { ...first, name: "Clear an in-flight translation" };
  await navigate(clearing);
  await readWorker('channelFixture.release = null; channelFixture.mode = "hold"');
  await click();
  await until(() => readWorker("Boolean(channelFixture.release)"));
  const beforeClear = (await calls()).length;
  await readWorker(
    "(async () => { await YTT.TranslationCache.clear(); channelFixture.release(); })()"
  );
  await feedback("旧频道迟到结果");
  await reload(clearing);
  await readWorker('channelFixture.mode = "same"');
  await click();
  await feedback("名称无需翻译");
  assert.equal((await calls()).length, beforeClear + 1);
  await start("/results");
  await finish();
  assert.equal(await read(`Boolean(${button})`), false);
  await read('document.querySelector("video").replaceWith(document.createElement("video")); true');
  await until(() => read('document.querySelector("video").muted'));

  assert.equal(
    await isolated({
      type: "TRANSLATE_CHANNEL_NAME",
      routeKey: first.path,
      channelId,
      sourceName: source,
      requestId: "wrong-route"
    }).then((r) => r?.ok),
    false
  );
  await readWorker(`(async () => {
    await updateApiKey("");
    await chrome.storage.local.set({targetLanguage:"zh-CN",cacheTitles:true});
    chrome.runtime.onMessage.removeListener(channelFixture.recordMessage);
    globalThis.fetch = channelFixture.originalFetch;
  })()`);
  console.log(
    "Channel name: opt-in, layout, theme, cache, retry, SPA, cancellation and mute verified"
  );
}
