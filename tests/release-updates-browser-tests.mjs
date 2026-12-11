import assert from "node:assert/strict";

const languages = ["en", "zh-CN", "zh-TW", "ja", "ko", "de", "fr", "es", "pt-BR", "ru", "ar", "hi"];
const cacheKey = "extensionUpdateCache";
const preferenceKey = "extensionAutoUpdate";

export async function testReleaseUpdates({
  origin,
  worker,
  command,
  attach,
  evaluate,
  until,
  restartWorker
}) {
  const readWorker = (source) => evaluate(worker, source);
  const url = origin + "/src/settings/settings.html";
  const manifest = await readWorker("chrome.runtime.getManifest()");
  if (!manifest.permissions.includes("alarms")) {
    assert.ok(!manifest.permissions.includes("downloads"));
    assert.ok(!manifest.host_permissions.includes("https://api.github.com/*"));
    const { targetId } = await command("Target.createTarget", { url });
    const session = await attach(targetId);
    await until(() => evaluate(session, "!!document.querySelector('#releaseProjectLink[href]')"));
    assert.equal(
      await evaluate(
        session,
        `(async () => {
      const status = await chrome.runtime.sendMessage({ type: YTT.Messages.GET_EXTENSION_UPDATE });
      return status.enabled === false && document.querySelector("#releaseCheck").hidden &&
        document.querySelector("#releasePrivacy").hidden;
    })()`
      ),
      true
    );
    console.log("Store package keeps the About page and disables GitHub updates");
    return;
  }
  const openSettings = async () => {
    const { targetId } = await command("Target.createTarget", { url });
    const session = await attach(targetId);
    const read = (source) => evaluate(session, source);
    await until(() => read("Boolean(document.querySelector('[data-nav=about]'))"));
    await read("document.querySelector('[data-nav=about]').click()");
    await until(() => read("!document.querySelector('#releaseAutomatic').disabled"));
    return { session, read };
  };
  const base = "https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases";
  const tag = "v65000.1";
  const name = "through-v65000.1.zip";
  const notes =
    '<img src="https://example.invalid/pixel" onerror="globalThis.executed = true"><script>globalThis.executed = true</script>';
  const data = {
    tag_name: tag,
    name: "Candidate",
    draft: false,
    prerelease: false,
    body: notes,
    published_at: "2026-12-11T09:00:00Z",
    html_url: base + "/tag/" + tag,
    assets: [{ name, size: 1234567, browser_download_url: base + "/download/" + tag + "/" + name }]
  };
  await readWorker(`(async () => {
    await extensionUpdates.get();
    await extensionUpdates.setAutomatic(false);
    await chrome.storage.local.remove(${JSON.stringify(cacheKey)});
    globalThis.updateFetches = 0;
    globalThis.fetch = async (url, options) => {
      if (!url.endsWith("/releases/latest") || options.credentials !== "omit") throw new Error("Invalid request");
      globalThis.updateFetches++;
      return new Promise((resolve) => { globalThis.finishUpdate = () => resolve(new Response(JSON.stringify(${JSON.stringify(data)}))); });
    };
  })()`);
  const a = await openSettings();
  const b = await openSettings();
  assert.equal(
    await a.read("document.querySelector('#aboutVersion').textContent"),
    manifest.version
  );
  assert.equal(await a.read("document.querySelector('#releaseContactLink').hidden"), true);
  assert.equal(
    await a.read("document.querySelector('#releaseProjectLink').rel"),
    "noopener noreferrer"
  );
  const installedNotes = await a.read("document.querySelector('.changelog-list').textContent");
  const positive = await a.read(`(async () => {
    const action = chrome.runtime.sendMessage({type: YTT.Messages.GET_EXTENSION_UPDATE});
    return (await action).ok;
  })()`);
  assert.equal(positive, true);
  assert.equal(
    await a.read(
      `chrome.runtime.sendMessage({type: YTT.Messages.CHECK_EXTENSION_UPDATE, url: "https://example.invalid"})`
    ),
    undefined
  );
  await Promise.all(
    [a, b].map(({ read }) => read("document.querySelector('#releaseCheck').click()"))
  );
  await until(() => readWorker("typeof globalThis.finishUpdate === 'function'"));
  await until(() => b.read("document.querySelector('#releaseCheck').disabled"));
  assert.equal(await readWorker("globalThis.updateFetches"), 1);
  await readWorker("globalThis.finishUpdate()");
  for (const { read } of [a, b]) {
    await until(() => read("!document.querySelector('#releaseNavDot').hidden"));
    assert.equal(await read("document.querySelector('#releaseNotes').textContent"), notes);
    assert.equal(await read("document.querySelector('#releaseNotes').childElementCount"), 0);
    assert.equal(await read("document.querySelector('#releaseDownload').hidden"), false);
    assert.equal(
      await read("document.querySelector('.changelog-list').textContent"),
      installedNotes
    );
  }
  await a.read("document.querySelector('#releaseCheck').click()");
  await until(() => a.read("!document.querySelector('#releaseCheck').disabled"));
  assert.equal(await readWorker("globalThis.updateFetches"), 1);

  for (const [index, language] of languages.entries()) {
    const width = index % 2 ? 390 : 920;
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width, height: 900, deviceScaleFactor: 1, mobile: false },
      a.session
    );
    for (const mode of ["light", "dark", "system"]) {
      await command(
        "Emulation.setEmulatedMedia",
        { features: [{ name: "prefers-color-scheme", value: "dark" }] },
        a.session
      );
      await a.read(
        `chrome.storage.local.set({uiLanguage: ${JSON.stringify(language)}, uiTheme: ${JSON.stringify(mode)}})`
      );
      await until(() =>
        a.read(`document.documentElement.lang === ${JSON.stringify(language)} &&
        document.querySelector("#uiTheme").value === ${JSON.stringify(mode)}`)
      );
      const state = await a.read(`({
        direction: document.documentElement.dir,
        status: document.querySelector("#releaseStatus").textContent,
        action: document.querySelector("#releaseDownload").textContent,
        latest: document.querySelector("#releaseTitle").textContent,
        expectedStatus: YTT.UILanguage.text("settings.update.available"),
        expectedAction: YTT.UILanguage.text("settings.update.download"),
        fits: document.querySelector(".settings-main").scrollWidth <= document.querySelector(".settings-main").clientWidth + 2
      })`);
      assert.equal(state.direction, language === "ar" ? "rtl" : "ltr");
      assert.equal(state.latest, "65000.1");
      assert.ok(state.status);
      assert.equal(state.status, state.expectedStatus);
      assert.equal(state.action, state.expectedAction);
      assert.ok(state.fits, `${language}/${mode} at ${width}px`);
    }
  }

  const seed = await readWorker(`(async () => {
    const key = await updateApiKey(crypto.randomUUID());
    if (!key.ok) return false;
    await chrome.storage.local.set({ targetLanguage: "fr" });
    await YTT.TranslationCache.write(
      [{ key: "release-restart-probe", update: () => "keep-cache" }], 1024 * 1024
    );
    return true;
  })()`);
  assert.equal(seed, true);
  await a.read("document.querySelector('#releaseAutomatic').click()");
  await until(() => b.read("document.querySelector('#releaseAutomatic').checked"));
  const alarmName = "through-release-update";
  await until(() => readWorker(`chrome.alarms.get("${alarmName}").then(Boolean)`));
  await readWorker(`chrome.alarms.clear("${alarmName}")`);
  const resumed = await restartWorker();
  assert.equal(
    await evaluate(
      resumed,
      `chrome.storage.local.get("${preferenceKey}").then(s => s.${preferenceKey})`
    ),
    true
  );
  await until(() => evaluate(resumed, `chrome.alarms.get("${alarmName}").then(Boolean)`));
  assert.equal(await evaluate(resumed, `apiKeyStatus().then(s => s.configured)`), true);
  assert.equal(
    await evaluate(
      resumed,
      `chrome.storage.local.get("targetLanguage").then(s => s.targetLanguage)`
    ),
    "fr"
  );
  assert.equal(
    await evaluate(
      resumed,
      `YTT.TranslationCache.read(["release-restart-probe"]).then(values => values.get("release-restart-probe"))`
    ),
    "keep-cache"
  );
  const c = await openSettings();
  assert.equal(await c.read("document.querySelector('#releaseNavDot').hidden"), false);
  await evaluate(
    resumed,
    `chrome.storage.local.set({ ${cacheKey}: { outcome: "success", checkedAt: Date.now(), attemptAt: Date.now(), release: { version: ${JSON.stringify(manifest.version)} } } })`
  );
  await until(() => c.read("document.querySelector('#releaseNavDot').hidden"));
  await c.read("document.querySelector('#releaseAutomatic').click()");
  await until(() =>
    evaluate(
      resumed,
      `chrome.storage.local.get("${preferenceKey}").then(s => s.${preferenceKey} === false)`
    )
  );
  await until(() => evaluate(resumed, `chrome.alarms.get("${alarmName}").then(a => !a)`));
  console.log(
    "Release updates passed in two settings tabs, 12 locales, three themes, and Chrome restart"
  );
}
