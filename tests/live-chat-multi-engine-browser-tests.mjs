import assert from "node:assert/strict";
import { compareLiveChatTriggers } from "./live-chat-browser-tests.mjs";
import { setTimeout as delay } from "node:timers/promises";

export async function testLiveChatMultiEngine({
  page,
  targetId,
  read,
  readContent,
  readWorker,
  command,
  until,
  youtube,
  videoId,
  openPath,
  soak,
  globalLanguageOnly
}) {
  await readWorker(`(async () => {
    globalThis.cloudFixture = { count: 0, sizes: [], latency: [], recent: [], ordinary: [], status: 200, delay:110 };
    globalThis.fetch = async (url, request) => {
      if (url !== "https://api.deepseek.com/chat/completions" || !request.headers.Authorization?.startsWith("Bearer ")) {
        throw Error("Fixture rejects all real network requests");
      }
      const body = JSON.parse(request.body);
      const user = JSON.parse(body.messages[1].content);
      if (!user.items) {
        cloudFixture.ordinary.push({kind: user.itemsToTranslate ? "batch" : "draft", at: Date.now()});
        const content = user.itemsToTranslate
          ? {translations: user.itemsToTranslate.map(({id,text}) => ({id,translatedText:"普通 " + text}))}
          : {translation:"草稿译文"};
        return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(content)}}]});
      }
      const t = performance.now();
      cloudFixture.count++;
      cloudFixture.sizes.push(user.items.length);
      cloudFixture.recent.push(user);
      if (cloudFixture.recent.length > 20) cloudFixture.recent.shift();
      await new Promise(resolve => setTimeout(resolve, cloudFixture.delay));
      cloudFixture.latency.push(performance.now() - t);
      if (cloudFixture.status !== 200) {
        return new Response("", {status:cloudFixture.status, headers: {"Retry-After":"31"}});
      }
      const translations = user.items.map(({id,text})=>({id,translatedText:"译 " + text})).reverse();
      return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({translations})}}]});
    };
    if (${soak}) {
      // Limit the override to the dedicated, synthetic throughput fixture.
      const sessionGet = chrome.storage.session.get.bind(chrome.storage.session);
      chrome.storage.session.get = async (key) =>
        key === "ystDeepSeekBudget" ? {} : sessionGet(key);
    }
    await updateApiKey("phase-three-test-key");
    await chrome.storage.local.set({liveChatReceiveModelId:"deepseek-flash", liveChatTranslateEnabled:${soak},
      liveChatTargetLanguage:"zh-CN", modelId:"deepseek-flash", targetLanguage:"zh-CN"});
    return true;
  })()`);
  const count = () => readWorker("cloudFixture.count");
  await command("Page.navigate", { url: youtube + "/live_chat?is_popout=1&v=" + videoId }, page);
  const isolated = await readContent();
  await until(() => read('document.querySelector(".ytt-live-chat-switch")?.disabled === false'));
  const stats = () => isolated("YTT.LiveChatReceiverTranslation.getStats()");
  async function click(selector) {
    const { x, y } = await read(`(() => {
      const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x:box.x + box.width / 2, y:box.y + box.height / 2};
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command(
        "Input.dispatchMouseEvent",
        { type, x, y, button: "left", clickCount: 1 },
        page
      );
    }
  }
  if (globalLanguageOnly) {
    const receiveToggle = ".ytt-live-chat-switch";
    const translation = "#fixture-language-row .ytt-live-chat-translation";
    const state = () => read(`document.querySelector("${translation}")?.lang || ""`);
    const set = (settings) =>
      readWorker(`chrome.storage.local.set(${JSON.stringify(settings)})`);
    const target = (language) => set({ targetLanguage: language });
    const row = (text) =>
      read(`document.querySelector("#items").innerHTML = ${JSON.stringify(
        '<yt-live-chat-text-message-renderer id="fixture-language-row"><span id="message">' +
          text +
          "</span></yt-live-chat-text-message-renderer>"
      )}; true`);
    const setting = (world, type) =>
      world(`chrome.runtime.sendMessage(${JSON.stringify({ type })})`);
    const receive = (world) => setting(world, "GET_LIVE_CHAT_TRANSLATION_SETTINGS");
    await set({
      liveChatTargetLanguage: "ja",
      chatComposerTargetLanguage: "en",
      composerCustomPrompt: "Fixture draft instruction",
      liveChatAutoTranslateIntervalMs: 1000
    });
    assert.equal((await receive(isolated)).targetLanguage, "zh-CN");
    await row("こんにちは fixture cached");
    await target("zh-TW");
    await until(async () => (await receive(isolated)).targetLanguage === "zh-TW");
    assert.equal(await count(), 0);
    assert.equal((await receive(isolated)).enabled, false);
    await target("zh-CN");
    await until(async () => (await receive(isolated)).targetLanguage === "zh-CN");
    await click(receiveToggle);
    await until(async () => (await state()) === "zh-CN");
    const cachedCount = await count();
    await read(`window.localeMessageToggle = document.querySelector("#fixture-language-row .ytt-live-chat-original-toggle");
      localeMessageToggle.click(); true`);
    await set({ uiLanguage: "en" });
    await until(() =>
      read('localeMessageToggle.getAttribute("aria-label") === "Show translation"')
    );
    assert.equal(await read("localeMessageToggle.isConnected"), true);
    assert.equal(await state(), "zh-CN");
    assert.equal(await count(), cachedCount);
    const nativeDirection = await read("document.documentElement.dir");
    await set({ uiLanguage: "ar" });
    await until(() => read('localeMessageToggle.getAttribute("aria-label") === "عرض الترجمة"'));
    assert.equal(await read("getComputedStyle(localeMessageToggle).direction"), "rtl");
    assert.equal(await read("document.documentElement.dir"), nativeDirection);
    assert.equal(await state(), "zh-CN");
    assert.equal(await count(), cachedCount);
    await read("localeMessageToggle.click(); true");
    await set({ uiLanguage: "zh-CN" });
    await until(() => read('localeMessageToggle.getAttribute("aria-label") === "查看原文"'));

    await set({ liveChatTargetLanguage: "ko" });
    assert.equal((await receive(isolated)).targetLanguage, "zh-CN");
    assert.equal(await state(), "zh-CN");
    await readWorker("cloudFixture.delay = 400; true");
    await row("こんにちは fixture held");
    await until(async () => (await count()) === cachedCount + 1);
    await target("zh-TW");
    await until(async () => (await receive(isolated)).targetLanguage === "zh-TW");
    assert.equal((await receive(isolated)).enabled, true);
    await until(async () => (await stats()).timerIntervalMs === 1000);
    const resumed = await stats();
    assert.equal(await count(), cachedCount + 1, "language change defers to the existing scan timer");
    assert.equal(await state(), "");
    await readWorker("cloudFixture.delay = 30; true");
    await row("こんにちは fixture cached");
    await until(async () => (await state()) === "zh-TW").catch(async (error) => {
      throw new Error(
        "Live receive did not resume after the language change " +
          JSON.stringify({ state: await state(), stats: await stats(), mockRequests: await count() }),
        { cause: error }
      );
    });
    assert.ok((await stats()).autoTicks > resumed.autoTicks);
    assert.equal(await count(), cachedCount + 2);
    await target("zh-CN");
    await until(async () => (await state()) === "zh-CN");
    assert.equal(await count(), cachedCount + 2, "switching back reuses the existing session cache");
    assert.equal((await setting(isolated, "GET_CHAT_COMPOSER_LANGUAGE")).targetLanguage, "en");
    assert.equal(
      await readWorker('chrome.storage.local.get("composerCustomPrompt").then(v => v.composerCustomPrompt)'),
      "Fixture draft instruction"
    );

    await command("Page.navigate", { url: youtube + "/live_chat_replay?v=" + videoId }, page);
    const replay = await readContent();
    await until(() => read('document.querySelector(".ytt-live-chat-switch")?.disabled === false'));
    await set({ liveChatReceiveModelId: "follow-global", targetLanguage: "zh-TW" });
    await until(async () => (await receive(replay)).targetLanguage === "zh-TW");
    const preferences = await receive(replay);
    assert.equal(preferences.selection, "follow-global");
    assert.equal(preferences.engine, "deepseek-flash");
    if (!preferences.enabled) {
      await click(receiveToggle);
    }
    await row("こんにちは fixture replay");
    await until(async () => (await state()) === "zh-TW");
    assert.equal(await readWorker("cloudFixture.recent.at(-1).targetLanguage"), "zh-TW");
    console.log("Live and replay global language, in-flight isolation, cache and draft settings verified");
    return;
  }
  const installFeed = (perSecond, retained = 26, rowPx = 6) => `(() => {
    const items = document.querySelector("#items");
    items.innerHTML = "";
    let injected = 0;
    const run = globalThis.fixtureRun = (globalThis.fixtureRun || 0) + 1;
    globalThis.fixtureInjected = () => injected;
    const latencyBins = new Uint32Array(1001);
    globalThis.fixtureLatency = () => Array.from(latencyBins);
    globalThis.fixtureDelivery?.disconnect();
    globalThis.fixtureDelivery = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        const created = Number(node.parentElement?.dataset.createdAt);
        if (node.nodeType === Node.ELEMENT_NODE && node.classList.contains("ytt-live-chat-translation") && Number.isFinite(created)) {
          const bin = Math.min(1000, Math.floor((performance.now() - created) / 10));
          latencyBins[bin]++;
        }
      }
    });
    globalThis.fixtureDelivery.observe(items, {childList:true,subtree:true});
    const add = () => {
      for (let index = 0; index < ${perSecond / 10}; index++) {
        const item = document.createElement("yt-live-chat-text-message-renderer");
        item.dataset.createdAt = String(performance.now());
        item.style.cssText = "height:${rowPx}px;overflow:hidden";
        item.innerHTML = '<span id="author-name">@FixtureName</span><span id="message">こんにちは test ' + run + ' ' + (++injected) + '</span>';
        items.append(item);
      }
      while (items.childElementCount > ${retained}) items.firstElementChild.remove();
    };
    globalThis.cloudFeed = setInterval(add,100);
    return true;
  })()`;
  if (soak) {
    await command("Performance.enable", {}, page);
    const measures = async () =>
      Object.fromEntries(
        (await command("Performance.getMetrics", {}, page)).metrics
          .map(({ name, value }) => [name, value])
          .filter(([name]) => /Heap|TaskDuration|Nodes/.test(name))
      );
    const start = Date.now();
    const before = await measures();
    await read(installFeed(10));
    let last = 0;
    while (Date.now() - start < 1800000) {
      await delay(Math.min(60000, 1800000 - (Date.now() - start)));
      const progress = {
        elapsedMs: Date.now() - start,
        injected: await read("fixtureInjected()"),
        requests: await count(),
        stats: await stats(),
        performance: await measures()
      };
      if (last > 0) assert.ok(progress.requests > last, "soak must continuously run translations");
      last = progress.requests;
      console.log("LIVE SOAK", JSON.stringify(progress));
    }
    await read("clearInterval(cloudFeed); true");
    const recorded = await readWorker("cloudFixture");
    const sorted = recorded.latency.toSorted((a, b) => a - b);
    const bins = await read("fixtureLatency()");
    const deliveries = bins.reduce((a, b) => a + b, 0);
    const percentile = (proportion) => {
      let sum = 0;
      return bins.findIndex((value) => (sum += value) >= Math.ceil(deliveries * proportion)) * 10;
    };
    console.log(
      "LIVE SOAK FINAL",
      JSON.stringify({
        elapsedMs: Date.now() - start,
        before,
        after: await measures(),
        injected: await read("fixtureInjected()"),
        count: recorded.count,
        stats: await stats(),
        batchMin: Math.min(...recorded.sizes),
        batchMax: Math.max(...recorded.sizes),
        deliveries,
        e2eP50BinMs: percentile(0.5),
        e2eP95BinMs: percentile(0.95),
        simulatedServiceP50Ms: sorted[Math.floor(sorted.length * 0.5)],
        simulatedServiceP95Ms: sorted[Math.floor(sorted.length * 0.95)]
      })
    );
    assert.ok(recorded.count > 500);
    assert.ok(deliveries > 1000);
    assert.ok((await stats()).maxQueueLength <= 24);
    assert.ok((await stats()).maxCached <= 2000);
    return;
  }

  assert.equal(await count(), 0);
  await read(`document.querySelector("#msg-ko-1 #message").insertAdjacentHTML("beforeend",
    '<a href="https://www.youtube.com/@Someone">PersonalProfile</a>'); true`);
  await click(".ytt-live-chat-switch");
  try {
    await until(() => read('document.querySelectorAll(".ytt-live-chat-translation").length === 2'));
  } catch (error) {
    console.log(
      "LIVE CLOUD diagnostic",
      JSON.stringify({
        stats: await stats(),
        fixture: await readWorker("cloudFixture"),
        settings: await isolated(
          'chrome.runtime.sendMessage({type:"GET_LIVE_CHAT_TRANSLATION_SETTINGS"})'
        ),
        dom: await read(
          '({status:document.querySelector(".ytt-live-chat-feedback")?.textContent, count:document.querySelectorAll(".ytt-live-chat-translation").length})'
        )
      })
    );
    throw error;
  }
  assert.equal(await count(), 1);
  const payload = await readWorker("cloudFixture.recent[0]");
  assert.equal(payload.items.length, 2);
  assert.ok(!/Minji|Ken|PersonalProfile|1,000|msg-ko-1/.test(JSON.stringify(payload)));
  assert.equal(
    await read('document.querySelector(".ytt-live-chat-switch").getAttribute("aria-pressed")'),
    "true"
  );
  await delay(1600);
  assert.equal(await count(), 1);
  await readWorker(
    'chrome.storage.local.set({liveChatReceiveModelId:"follow-global", modelId:"openai"})'
  );
  await until(() =>
    read('document.querySelector(".ytt-live-chat-feedback").textContent.includes("尚未接入")')
  );
  assert.equal(await read('document.querySelectorAll(".ytt-live-chat-translation").length'), 0);
  await readWorker('chrome.storage.local.set({ modelId:"deepseek-flash" })');
  await until(() => read('document.querySelector(".ytt-live-chat-switch")?.disabled === false'));
  await read(installFeed(10));
  await delay(2900);
  await read("clearInterval(cloudFeed); true");
  const sample = await stats();
  assert.ok(sample.translated > 2);
  assert.ok(sample.maxQueueLength <= 24);
  const snapshot = await readWorker("cloudFixture");
  console.log(
    "LIVE CLOUD",
    JSON.stringify({ requests: snapshot.count, sizes: snapshot.sizes, stats: sample })
  );
  await until(() => stats().then((value) => value.inFlightCount === 0));
  await click(".ytt-live-chat-switch");
  await until(() =>
    read('document.querySelector(".ytt-live-chat-switch").getAttribute("aria-pressed") === "false"')
  );

  const watchTab = await openPath("/watch?v=" + videoId);
  const sendWatch = (body) =>
    watchTab.isolated(`chrome.runtime.sendMessage(${JSON.stringify(body)})`);
  const ordinary = [
    {
      type: "TRANSLATE_SUBTITLE_BATCH",
      videoId,
      sessionId: "ordinary-subtitle",
      requestId: "ordinary-1",
      generation: 1,
      sourceLanguage: "es",
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id: "cue-000001", text: "Subtítulo durante chat" }]
    },
    {
      type: "TRANSLATE_VIDEO_TITLES",
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id: "title-1", text: "Title during chat", videoId }]
    },
    { type: "TRANSLATE_COMMENT_DRAFT", videoId, targetLanguage: "en", text: "草稿输入" }
  ];
  await readWorker("cloudFixture.delay = 1200; true");
  const beforeCompetition = await count();
  await click(".ytt-live-chat-switch");
  await read(installFeed(10));
  await until(async () => (await count()) === beforeCompetition + 1);
  const competition = await Promise.all(
    ordinary.map(async (body) => {
      const start = performance.now();
      const result = await sendWatch(body);
      return { type: body.type, waitMs: Math.round(performance.now() - start), ok: result?.ok };
    })
  );
  assert.ok(
    competition.every((item) => item.ok && item.waitMs < 900),
    JSON.stringify(competition)
  );
  console.log("LIVE COMPETITION", JSON.stringify(competition));
  await read("clearInterval(cloudFeed); true");
  await click(".ytt-live-chat-switch");
  await until(() => stats().then((value) => value.inFlightCount === 0));

  // Switch to an actual CDP-created tab with a request already dispatched and future rows queued.
  await readWorker("cloudFixture.delay = 800; true");
  await read("document.querySelector('#items').replaceChildren(); true");
  await click(".ytt-live-chat-switch");
  const beforePause = await count();
  await read(installFeed(10));
  await until(async () => (await count()) === beforePause + 1);
  await until(async () => (await stats()).queueLength > 0);
  await command("Target.activateTarget", { targetId: watchTab.targetId });
  await until(async () => (await stats()).timerIntervalMs === null);
  await read("clearInterval(cloudFeed); true");
  assert.equal((await stats()).queueLength, 0);
  await until(async () => (await stats()).inFlightCount === 0);
  assert.equal(await count(), beforePause + 1);
  const paused = await stats();
  assert.equal(
    await read('document.querySelector(".ytt-live-chat-switch").getAttribute("aria-pressed")'),
    "true"
  );
  assert.ok(paused.cachedCount > 0);
  await command("Target.activateTarget", { targetId });
  await until(async () => (await stats()).timerIntervalMs === 200);
  await until(async () => (await count()) > beforePause + 1);
  assert.ok((await stats()).cachedCount >= paused.cachedCount);
  await click(".ytt-live-chat-switch");
  await command("Target.activateTarget", { targetId: watchTab.targetId });
  await command("Target.activateTarget", { targetId });
  await delay(240);
  assert.equal((await stats()).timerIntervalMs, null);
  await until(async () => (await stats()).inFlightCount === 0);

  await read("document.querySelector('#items').replaceChildren(); true");
  await readWorker("cloudFixture.status = 503; cloudFixture.delay = 500; true");
  await click(".ytt-live-chat-switch");
  const beforeRetry = await count();
  await read(installFeed(10));
  await until(async () => (await count()) === beforeRetry + 1);
  await command("Target.activateTarget", { targetId: watchTab.targetId });
  await until(async () => (await stats()).timerIntervalMs === null);
  await read("clearInterval(cloudFeed); true");
  await until(async () => (await stats()).inFlightCount === 0);
  await readWorker("cloudFixture.status = 200; true");
  await delay(2200);
  assert.equal(await count(), beforeRetry + 1, "no background retry after HTTP 503 backoff");
  await command("Target.activateTarget", { targetId });
  await until(async () => (await stats()).timerIntervalMs === 200);
  await click(".ytt-live-chat-switch");
  await until(async () => (await stats()).inFlightCount === 0);
  console.log(
    "LIVE FOREGROUND",
    JSON.stringify({
      newRequestsWhileBackgrounded: 0,
      retriesWhileBackgrounded: 0,
      cacheRetained: true,
      resumedIntervalMs: 200,
      explicitOffRetained: true
    })
  );

  const feedback = (value) =>
    read(
      `document.querySelector(".ytt-live-chat-feedback").textContent.includes(${JSON.stringify(value)})`
    );
  // The production Worker ignores old, exhausted live ledgers. Only mock HTTP is used.
  await readWorker(`(async () => {
    const at = Date.now();
    await chrome.storage.local.set({ liveChatCloudUsageV1:{start:at-10000, auto:120, total:160} });
    await chrome.storage.session.set({ liveChatCloudAdmissionV1:{ requests:
      Array.from({length:16}, (_, id) => ({id, auto:true, tab:1, room:"${videoId}", at, lease:0}))
    }});
    cloudFixture.delay = 110;
  })()`);
  const beforeLegacy = await count();
  await click(".ytt-live-chat-switch");
  await read(installFeed(10));
  await until(async () => (await count()) >= beforeLegacy + 6);
  assert.equal(await feedback("预算已达上限"), false);
  await read("clearInterval(cloudFeed); true");
  await click(".ytt-live-chat-switch");
  await until(() => stats().then((value) => value.inFlightCount === 0));

  await readWorker('chrome.storage.session.remove("liveChatCloudAdmissionV1")');
  await readWorker("cloudFixture.status = 429; true");
  // Reload resets the document queue. The first real admission records trusted Retry-After.
  await command("Page.reload", {}, page);
  await until(() => read('document.querySelector(".ytt-live-chat-switch")?.disabled === false'));
  await click(".ytt-live-chat-switch");
  await until(() => feedback("直播云端翻译暂缓"));
  const at429 = await count();
  await delay(1700);
  assert.equal(await count(), at429);
  assert.equal(
    (await readWorker('chrome.storage.session.get("liveChatCloudAdmissionV1")'))
      .liveChatCloudAdmissionV1.pause.code,
    "LIVE_CHAT_CLOUD_BACKOFF"
  );
  console.log(
    "LIVE RATE",
    JSON.stringify({ status: 429, repeatRequests: 0, retryAfterSeconds: 31 })
  );
  await click(".ytt-live-chat-switch");
  await readWorker(`(async () => {
    await chrome.storage.local.remove("liveChatCloudUsageV1");
    await chrome.storage.session.remove("liveChatCloudAdmissionV1");
    cloudFixture.status = 200;
    cloudFixture.delay = 500;
    return true;
  })()`);
  await command("Page.reload", {}, page);
  const floodWorld = await readContent();
  const floodStats = () => floodWorld("YTT.LiveChatReceiverTranslation.getStats()");
  await until(() => read('document.querySelector(".ytt-live-chat-switch")?.disabled === false'));
  await readWorker("cloudFixture.delay = 280; true");
  await compareLiveChatTriggers({
    read,
    isolated: floodWorld,
    click,
    until,
    setIntervalMs: (value) =>
      readWorker(`chrome.storage.local.set({liveChatAutoTranslateIntervalMs:${value}})`),
    model: async (source) => {
      const prefix = "한국어 equivalence " + source + " ";
      const batches = await readWorker(`cloudFixture.recent.map(({items}) =>
        items.map(({text}) => text).filter(text => text.startsWith(${JSON.stringify(prefix)}) &&
          !text.endsWith(" seed")).map(text => text.split(" ").at(-1))).filter(items => items.length)`);
      return { calls: batches.length, texts: batches.flat().sort() };
    }
  });
  await readWorker("cloudFixture.delay = 500; true");
  await click(".ytt-live-chat-switch");
  await read('document.querySelector("#item-scroller").style.height = "650px"; true');
  const start100 = await count();
  const beforeBurstItems = (await floodStats()).cloudItems;
  await read(installFeed(1000, 100, 3));
  await until(async () => (await read("fixtureInjected()")) >= 100);
  await read("clearInterval(cloudFeed); true");
  await until(async () => (await floodStats()).cloudItems >= beforeBurstItems + 100);
  await until(async () => (await floodStats()).inFlightCount === 0);
  const load100 = {
    injected: await read("fixtureInjected()"),
    requests: (await count()) - start100,
    stats: await floodStats()
  };
  assert.ok(load100.stats.maxQueueLength <= 24 && load100.stats.maxQueueLength >= 20);
  assert.ok(load100.requests >= 5 && load100.requests < 12);
  console.log("LIVE CLOUD BOUNDED BURST", JSON.stringify(load100));

  await click(".ytt-live-chat-switch");
  await until(async () => (await floodStats()).timerIntervalMs === null);
  await readWorker(`(async () => {
    await chrome.storage.local.remove("liveChatCloudUsageV1");
    await chrome.storage.session.remove("liveChatCloudAdmissionV1");
    await chrome.storage.local.set({liveChatAutoTranslateIntervalMs: 100});
    cloudFixture.delay = 110;
  })()`);
  await command("Page.navigate", { url: youtube + "/live_chat_replay?v=" + videoId }, page);
  const replayWorld = await readContent();
  await until(() => read('document.querySelector(".ytt-live-chat-switch")?.disabled === false'));
  assert.equal(await read('!!document.querySelector(".ytt-chat-composer-toggle")'), false);
  assert.equal(
    await read('document.querySelector(".ytt-live-chat-switch").getAttribute("aria-pressed")'),
    "false"
  );
  assert.equal(
    await replayWorld(`chrome.runtime.sendMessage({
    type: "TRANSLATE_CHAT_DRAFT", videoId: ${JSON.stringify(videoId)}, targetLanguage:"en", text:"fixture"
  }).then((result) => result == null, () => true)`),
    true
  );
  const beforeReplay = await count();
  await click(".ytt-live-chat-switch");
  await until(() => read('document.querySelectorAll(".ytt-live-chat-translation").length === 2'));
  assert.equal(await count(), beforeReplay + 1);
  const replayStats = () => replayWorld("YTT.LiveChatReceiverTranslation.getStats()");
  await until(async () => (await replayStats()).timerIntervalMs === 100);
  await read(`document.querySelector("#items").insertAdjacentHTML("afterbegin",
    '<yt-live-chat-text-message-renderer id="replay-cloud"><span id="message">こんにちは replay cloud</span></yt-live-chat-text-message-renderer>');
    document.querySelector("#item-scroller").scrollTop = 0;
    true`);
  await until(() => read('!!document.querySelector("#replay-cloud .ytt-live-chat-translation")'));
  assert.equal(await count(), beforeReplay + 2);
  console.log(
    "LIVE CLOUD REPLAY",
    JSON.stringify({ requests: (await count()) - beforeReplay, stats: await replayStats() })
  );
}

export async function testLiveChatWorkerRecovery({
  page,
  read,
  readContent,
  readWorker,
  command,
  until,
  youtube,
  videoId,
  stopWorker,
  attachCurrentWorker,
  restartBrowser,
  detachWorker,
  hasWorker
}) {
  const room = youtube + "/live_chat?is_popout=1&v=" + videoId;
  await readWorker(`(async () => {
    await updateApiKey("phase-three-test-key");
    await chrome.storage.local.set({
      liveChatReceiveModelId:"deepseek-flash", liveChatTranslateEnabled:false
    });
  })()`);
  await command("Page.navigate", { url: room }, page);
  const isolated = await readContent();
  const getSettings = () =>
    isolated('chrome.runtime.sendMessage({type:"GET_LIVE_CHAT_TRANSLATION_SETTINGS"})');
  const ready = () =>
    until(() => read('document.querySelector(".ytt-live-chat-switch")?.disabled === false'));
  async function enableTranslation() {
    const { x, y } = await read(`(() => {
      const box = document.querySelector(".ytt-live-chat-switch").getBoundingClientRect();
      return {x:box.x+box.width/2,y:box.y+box.height/2};
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command(
        "Input.dispatchMouseEvent",
        { type, x, y, button: "left", clickCount: 1 },
        page
      );
    }
  }
  const leases = () =>
    readWorker(
      'chrome.storage.session.get("liveChatCloudAdmissionV1").then(s=>s.liveChatCloudAdmissionV1?.leases ?? [])'
    );
  const noLegacyUsage = () =>
    readWorker(
      'chrome.storage.local.get("liveChatCloudUsageV1").then(s=>s.liveChatCloudUsageV1 === undefined)'
    );
  const setup = (before) =>
    readWorker(`(() => {
    globalThis.stageRequests = 0;
    globalThis.stageProof = false;
    const normal = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = (id, message, destination) => {
      if (message.type === "VERIFY_LIVE_CHAT_RECEIVE_CONTEXT") {
        stageProof = true;
        if (${before}) return new Promise(() => {});
      }
      return normal(id, message, destination);
    };
    globalThis.fetch = (url) => {
      if (url !== "https://api.deepseek.com/chat/completions") throw new Error("Unexpected endpoint");
      stageRequests++;
      return new Promise(() => {});
    };
    return true;
  })()`);
  async function reconnect() {
    await stopWorker();
    await until(() =>
      getSettings()
        .then((value) => Boolean(value?.sessionId))
        .catch(() => false)
    );
    await attachCurrentWorker();
    await until(
      async () => (await isolated("YTT.LiveChatReceiverTranslation.getStats()")).inFlightCount === 0
    );
  }

  await ready();
  await setup(true);
  const initial = await getSettings();
  await enableTranslation();
  await until(() => readWorker("stageProof"));
  const first = await leases();
  assert.equal(first.length, 1);
  assert.equal(await readWorker("stageRequests"), 0);
  await reconnect();
  const afterFirst = await getSettings();
  assert.notEqual(afterFirst.sessionId, initial.sessionId);
  assert.deepEqual(await leases(), first);
  await delay(Math.max(0, first[0].lease - Date.now()) + 50);

  await setup(false);
  await enableTranslation();
  await until(() => readWorker("stageRequests === 1"));
  const second = await leases();
  assert.equal(second.length, 1);
  assert.notEqual(second[0].id, first[0].id);
  await reconnect();
  assert.notEqual((await getSettings()).sessionId, afterFirst.sessionId);
  assert.deepEqual(await leases(), second);
  assert.equal(await read('document.querySelectorAll(".ytt-live-chat-translation").length'), 0);
  const attempts = await isolated("YTT.LiveChatReceiverTranslation.getStats().cloudRequests");
  assert.equal(attempts, 2, "after restart old batches must not be submitted again");

  await restartBrowser();
  assert.ok(await noLegacyUsage());
  assert.equal(
    await readWorker(`chrome.storage.session.get("liveChatCloudAdmissionV1")
    .then(s=>s.liveChatCloudAdmissionV1 === undefined)`),
    true
  );
  await detachWorker();
  const idleStart = Date.now();
  while (Date.now() - idleStart < 42000 && (await hasWorker())) await delay(2000);
  const slept = !(await hasWorker());
  console.log(
    "LIVE WORKER RECOVERY",
    JSON.stringify({
      reservedBeforeFetch: 1,
      dispatchedBeforeSecondStop: 1,
      replays: attempts - 2,
      legacyUsageAfterBrowserRestart: 0,
      observedIdleStop: slept,
      idleObservationMs: Date.now() - idleStart
    })
  );
}
