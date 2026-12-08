import assert from "node:assert/strict";

export async function testCacheManagementPhase5({
  origin,
  worker,
  command,
  attach,
  evaluate,
  until
}) {
  const work = (source) => evaluate(worker, source);
  await work(`(async () => {
    await chrome.storage.local.set({ uiLanguage: "zh-CN", cacheEnabled: true,
      cacheCapacityMB: 50, apiKey: "fixture-key" });
    const videoId = "managed0001";
    const fileHash = "managed-file";
    const key = "managed-translations";
    const external = externalSubtitleStore;
    await external.saveBinding({
      videoId, fileHash, fileName: "original.srt", rawText: "Original", offsetMs: 768
    });
    globalThis.seedOrdinary = () => YTT.TranslationCache.write([
      { key: "ordinary-translations", update: () => "a".repeat(17000) }
    ]);
    globalThis.seedExternal = () => external.writeTranslations({
      key, videoId, fileHash, epoch: external.externalGeneration(),
      filesEpoch: external.externalFilesGeneration(), bindingEpoch: external.bindingRevision(videoId),
      revision: external.externalRevision(key), update: () => "b".repeat(26000)
    });
    globalThis.cacheAssets = async () => [
      (await external.getBinding(videoId))?.offsetMs,
      await YTT.SubtitleFontStore.has("custom-" + "b".repeat(64)),
      (await chrome.storage.local.get("apiKey")).apiKey
    ];
    const data = new Blob(["Synthetic stored font"]);
    await YTT.SubtitleFontStore.install({
      id: "custom-" + "b".repeat(64), sha: "b".repeat(64), size: data.size, name: "Fixture font"
    }, data, []);
    await seedOrdinary();
    await seedExternal();
  })()`);
  const { targetId } = await command("Target.createTarget", {
    url: origin + "/src/settings/settings.html"
  });
  const session = await attach(targetId);
  const read = (source) => evaluate(session, source);
  const field = (id) => `document.getElementById(${JSON.stringify(id)})`;
  const contents = (id) => read(`${field(id)}.textContent`);
  const click = (id) => read(`${field(id)}.click(); true`);
  const view = (name) => read(`document.querySelector('[data-nav="${name}"]').click(); true`);
  const open = field("resetSettingsDialog");
  const confirm = async (id) => {
    await click(id);
    assert.ok(await read(`${open}.open`));
    await click("confirmResetSettings");
    await until(() => read(`!${open}.open`));
  };
  const assets = () => work("cacheAssets()");
  const cache = () => work("YTT.TranslationCache.combinedUsage()");
  const usage = () => contents("cacheUsage");
  const settle = (pattern) => until(async () => pattern.test(await usage()));
  const count = () => read("[fixture.reads, fixture.callbacks.size]");
  try {
    await until(() => read('document.getElementById("cacheEnabled")?.disabled === false'));
    await read(`(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      const every = window.setInterval.bind(window), stop = window.clearInterval.bind(window);
      const after = window.setTimeout.bind(window);
      const f = globalThis.fixture = { mode: "live", reads: 0, all: 0, hidden: false, callbacks: new Map() };
      Object.defineProperty(document, "hidden", { get: () => f.hidden });
      f.visibility = value => { f.hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
      window.setInterval = (cb, ms, ...args) => {
        if (ms !== 5000) return every(cb, ms, ...args);
        f.callbacks.set(-1, cb);
        return -1;
      };
      window.clearInterval = id => { if (!f.callbacks.delete(id)) stop(id); };
      window.setTimeout = (cb, ms, ...args) => after(cb, ms === 10000 && f.mode === "timeout" ? 60 : ms, ...args);
      f.tick = () => f.callbacks.forEach(cb => cb());
      chrome.runtime.sendMessage = async (message) => {
        if (message.type === YTT.Messages.TRANSLATION_CACHE_USAGE) {
          f.reads++;
          if (f.mode === "hold") return new Promise(resolve => { f.resolve = resolve; });
          if (f.mode === "fail") throw Error("fixture stats failure");
          const result = await send(message);
          return f.mode === "partial" ? { ...result, coherent: false, externalBytes: null } : result;
        }
        if (message.type === YTT.Messages.TRANSLATION_CACHE_CLEAR_ALL) {
          f.all++;
          if (f.mode === "timeout") return new Promise(() => {});
        }
        return send(message);
      };
      return true;
    })()`);
    assert.deepEqual(await count(), [0, 0]);
    await read('fixture.mode = "hold"; true');
    await view("data");
    await until(() => read('typeof fixture.resolve === "function"'));
    assert.match(await usage(), /正在读取/);
    await read('fixture.mode = "live"; fixture.resolve({ ok: false }); true');
    await settle(/无法读取/);
    await read("fixture.tick(); true");
    await settle(/0\.04 \/ 50 MB/);
    assert.match(await contents("ordinaryCacheUsage"), /0\.02 MB/);
    assert.match(await contents("externalCacheUsage"), /0\.02 MB/);
    assert.match(await contents("externalFilesUsage"), /1 个文件，1 个视频关联/);
    const withBoth = await cache();
    assert.ok(withBoth.ordinaryBytes > 0 && withBoth.externalBytes > 0);
    assert.equal(await read(`${field("cacheProgress")}.hidden`), false);

    await read('fixture.mode = "partial"; fixture.tick(); true');
    await settle(/部分统计不可用/);
    assert.match(await contents("externalCacheUsage"), /无法读取/);
    assert.match(await contents("ordinaryCacheUsage"), /0\.02 MB/);
    assert.equal(await read(`${field("cacheProgress")}.hidden`), true);
    await read('fixture.mode = "fail"; fixture.tick(); true');
    await settle(/^无法读取缓存用量$/);
    let prior = await count();
    await read('fixture.mode = "live"; fixture.visibility(true); fixture.tick(); true');
    assert.deepEqual(await count(), [prior[0], 0]);
    await read("fixture.visibility(false); true");
    await settle(/0\.04 \/ 50 MB/);
    await view("general");
    prior = await count();
    await read("fixture.tick(); true");
    assert.deepEqual(await count(), [prior[0], 0]);
    await view("data");
    await settle(/0\.04 \/ 50 MB/);

    await command("Page.bringToFront", {}, session);
    await click("clearAllTranslationCache");
    await command(
      "Input.dispatchKeyEvent",
      { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
      session
    );
    await command(
      "Input.dispatchKeyEvent",
      { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
      session
    );
    await until(() => read(`!${open}.open`));
    assert.equal(await read("fixture.all"), 0);
    assert.deepEqual(await cache(), withBoth);
    await confirm("clearTranslationCache");
    assert.deepEqual(await cache(), { ordinaryBytes: 0, externalBytes: withBoth.externalBytes });
    await work("seedOrdinary()");
    await confirm("clearExternalTranslationCache");
    assert.deepEqual(await cache(), { ordinaryBytes: withBoth.ordinaryBytes, externalBytes: 0 });
    await work("seedExternal()");
    await work(`(async () => {
      const old = "ystTranslation:legacy-fixture";
      await chrome.storage.local.set({ [old]: "old", [YTT.Constants.CACHE_INDEX_KEY]: [{ key: old }] });
      globalThis.fixtureLocalRemove = chrome.storage.local.remove.bind(chrome.storage.local);
      chrome.storage.local.remove = async (keys) => {
        if (Array.isArray(keys) && keys.includes(old)) throw Error("fixture failure");
        return fixtureLocalRemove(keys);
      };
    })()`);
    await read("fixture.tick(); true");
    await settle(/历史字幕缓存待迁移/);
    await confirm("clearAllTranslationCache");
    assert.match(await contents("clearAllCacheFeedback"), /早期字幕缓存清理失败/);
    assert.deepEqual(await cache(), { ordinaryBytes: 0, externalBytes: 0 });
    assert.deepEqual(await assets(), [768, true, "fixture-key"]);
    await work("chrome.storage.local.remove = fixtureLocalRemove; true");
    await confirm("clearAllTranslationCache");
    await settle(/0\.00 \/ 50 MB/);
    assert.match(await contents("clearAllCacheFeedback"), /已清空全部/);

    await read('fixture.mode = "timeout"; true');
    await confirm("clearAllTranslationCache");
    assert.match(await contents("clearAllCacheFeedback"), /超时.*无法确认/);
    assert.equal(await read("fixture.all"), 3);
    await read('fixture.mode = "live"; true');

    await work("seedOrdinary()");
    await work("seedExternal()");
    await work("chrome.storage.local.set({ cacheEnabled: false })");
    await until(() => read(`${field("cacheCapacityMB")}.disabled`));
    assert.equal(await read(`${field("clearAllTranslationCache")}.disabled`), false);
    await confirm("openResetSettings");
    assert.deepEqual(await cache(), withBoth);
    assert.deepEqual(await assets(), [768, true, "fixture-key"]);

    for (const [uiLanguage, width, theme] of [
      ["en", 480, "dark"],
      ["ja", 640, "light"],
      ["ko", 1240, "dark"],
      ["zh-CN", 1520, "light"]
    ]) {
      await command(
        "Emulation.setDeviceMetricsOverride",
        { width, height: 900, deviceScaleFactor: 1, mobile: false },
        session
      );
      await command(
        "Emulation.setEmulatedMedia",
        { features: [{ name: "prefers-color-scheme", value: theme }] },
        session
      );
      await work(
        `chrome.storage.local.set(${JSON.stringify({ uiLanguage, settingsWideLayout: width > 900 })})`
      );
      await until(() =>
        read(
          `document.documentElement.lang === "${uiLanguage}" && document.documentElement.dataset.theme === "${theme}"`
        )
      );
      assert.equal(await read("document.documentElement.scrollWidth <= innerWidth"), true);
      assert.ok(await contents("cacheUsageHeading"));
    }
    console.log(
      "Phase 5 cache management: totals, partial stats, scoped clears, legacy partial failure, timeout, polling, reset and layouts passed"
    );
  } finally {
    await command("Target.closeTarget", { targetId });
  }
}
