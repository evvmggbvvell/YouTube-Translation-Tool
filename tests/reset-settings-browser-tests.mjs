import assert from "node:assert/strict";

export async function testResetSettings({
  entryOnly = false,
  origin,
  youtube,
  watch,
  page,
  worker,
  command,
  attach,
  evaluate,
  until,
  extensionWorld,
  playerPanelWorld,
  restartWorker
}) {
  const open = async (name) => {
    const url = origin + "/src/settings/" + name + ".html";
    const { targetId } = await command("Target.createTarget", { url });
    const tab = await attach(targetId);
    const read = (source) => evaluate(tab, source);
    await until(() => read('document.getElementById("modelId")?.disabled === false'));
    return { tab, read, targetId };
  };
  const work = (source) => evaluate(worker, source);
  const readInstalledTarget = () =>
    work('chrome.storage.local.get("targetLanguage").then(stored => stored.targetLanguage)');
  await until(readInstalledTarget);
  const installedTarget = await readInstalledTarget();
  const targetLiteral = JSON.stringify(installedTarget);
  await work(`(async () => {
    globalThis.resetDescriptor = {
      videoId: "resetCache1", trackKey: "track-en", captionHash: "reset-hash",
      sourceLanguage: "en", modelId: YTT.Constants.DEEPSEEK_MODEL_ID, targetLanguage: "ja",
      parserVersion: YTT.Constants.PARSER_VERSION, promptVersion: YTT.Constants.PROMPT_VERSION
    };
    const cache = YTT.TranslationCache;
    const sendToTab = chrome.tabs.sendMessage.bind(chrome.tabs);
    let localJobs = 0;
    chrome.tabs.sendMessage = (tab, message, ...args) => {
      if (message.type === YTT.Messages.RUN_CHROME_LOCAL_TRANSLATION) {
        localJobs++;
      }
      return sendToTab(tab, message, ...args);
    };
    const descriptor = resetDescriptor;
    const key = descriptorKey(descriptor);
    const cacheEpoch = cache.generation();
    const captionData = {
      videoId: descriptor.videoId, trackKey: descriptor.trackKey, sourceLanguage: "en",
      selectedTrack: { baseUrl: "" },
      cues: [{ id: "cue-000001", startMs: 0, endMs: 1000, text: "Original subtitle" }]
    };
    const external = externalSubtitleStore;
    const fontId = "custom-" + "a".repeat(64);
    const historical = "ystTranslation:resetHistorical";
    const cachePreferences = {
      cacheEnabled: true, cacheCapacityMB: 200, cacheStrategy: "fifo",
      cacheTitles: false, cacheComments: false, cacheSubtitles: true
    };
    const fields = {
      ...cachePreferences, cacheEnabled: false, apiKey: "test-deepseek", geminiApiKey: "test-gemini",
      futureProviderCredential: "test-future", ystCredentialMigrated: true,
      futureUnknownPreference: { fixture: true },
      [YTT.Constants.CACHE_INDEX_KEY]: [{ key: historical, lastAccessedAt: 1 }],
      [historical]: { captionData, translations: { "cue-000001": "Historical fixture" } },
      subtitleFontsRevision: 2
    };
    await chrome.storage.local.set({ ...cachePreferences, [YTT.Constants.CACHE_INDEX_KEY]: [] });
    if (!await cache.write([{ key, videoId: descriptor.videoId, update: () => ({
      ...descriptor, captionData, translations: { "cue-000001": "Cached translation" }
    }) }], 200 * 1024 * 1024)) {
      throw Error("Could not seed subtitle cache");
    }
    const externalKey = "ytt-ext-sub:v1:reset-fixture";
    const externalVideo = "resetExt001";
    const fileHash = "reset-owned-file";
    const binding = await external.saveBinding({
      videoId: externalVideo, fileHash, rawText: "1\\n00:00:00,000 --> 00:00:01,000\\nImported",
      format: "srt", offsetMs: 750, fileName: "fixture.srt"
    });
    if (!binding.ok || !await external.writeTranslations({
      key: externalKey, videoId: externalVideo, fileHash,
      update: () => ({ translations: { "cue-000001": "External translation" } }),
      epoch: external.externalGeneration(), filesEpoch: external.externalFilesGeneration(),
      bindingEpoch: external.bindingRevision(externalVideo),
      revision: external.externalRevision(externalKey)
    })) {
      throw Error("Could not seed imported subtitle");
    }
    const data = new Blob(["Synthetic stored font"]);
    await YTT.SubtitleFontStore.install({
      id: fontId, sha: "a".repeat(64), size: data.size, name: "Fixture font"
    }, data, []);
    const source = await external.getBinding(externalVideo);
    const externalTranslation = await external.readTranslations(externalKey);
    await chrome.storage.local.set({
      ...fields, enabled: false, bilingual: true, tokenSaving: false, uiLanguage: "en",
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID, targetLanguage: "ja", settingsPageWidth: 1200, settingsWideLayout: true,
      commentDisplayMode: "below", hideYouTubeGuideShorts: true,
      subtitleAppearance: { enabled: true, size: 34, positionVersion: 2, positionX: 32, unknown: true },
      pageTranslationButtonPosition: { x: 50, y: 70 }
    });
    const before = await chrome.storage.local.get(Object.keys(fields));
    if (Object.keys(before).length !== Object.keys(fields).length) {
      throw Error("Fixture failed to persist all protected fields");
    }
    globalThis.auditReset = async () => {
      const snapshot = await chrome.storage.local.get(Object.keys(fields));
      const hit = (await cache.read([key])).get(key);
      return {
        changedProtectedFields: Object.keys(fields).filter((name) => JSON.stringify(before[name]) !== JSON.stringify(snapshot[name])),
        translation: hit?.translations["cue-000001"],
        original: hit?.captionData.cues[0].text,
        external: JSON.stringify(source) === JSON.stringify(await external.getBinding(externalVideo)),
        externalTranslation: JSON.stringify(externalTranslation) === JSON.stringify(await external.readTranslations(externalKey)),
        font: await (await YTT.SubtitleFontStore.blob(fontId)).text(),
        cacheEpoch: cache.generation() === cacheEpoch,
        requests: titleTestFetches.length,
        localJobs
      };
    };
    return true;
  })()`);
  const expected = {
    changedProtectedFields: [],
    translation: "Cached translation",
    original: "Original subtitle",
    external: true,
    externalTranslation: true,
    font: "Synthetic stored font",
    cacheEpoch: true,
    requests: 0,
    localJobs: 0
  };

  if (entryOnly) {
    const modern = await open("settings");
    const mirror = await open("settings");
    const read = modern.read;
    const select = (view) => read(`document.querySelector('[data-nav="${view}"]').click(); true`);
    const click = (id) => read(`document.getElementById("${id}").click(); true`);
    const visible = () => read('document.getElementById("openResetSettings").checkVisibility()');
    const dialogOpen = () => read('document.getElementById("resetSettingsDialog").open');
    const size = (width) =>
      command(
        "Emulation.setDeviceMetricsOverride",
        {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false
        },
        modern.tab
      );
    await command("Target.activateTarget", { targetId: modern.targetId });
    assert.equal(await visible(), false);
    for (const [width, wide] of [
      [1280, true],
      [640, false]
    ]) {
      await work(`chrome.storage.local.set({ settingsWideLayout: ${wide} })`);
      await until(() => read(`document.getElementById("settingsWideLayout").checked === ${wide}`));
      await size(width);
      for (const view of [
        "general",
        "translation",
        "subtitles",
        "content",
        "help",
        "about",
        "data"
      ]) {
        await select(view);
        assert.equal(await visible(), view === "data", view);
        assert.equal(await read('document.querySelectorAll("#openResetSettings").length'), 1);
      }
      assert.equal(
        await read(
          'document.getElementById("section-data").lastElementChild.contains(document.getElementById("openResetSettings"))'
        ),
        true
      );
      await click("openDeveloperTools");
      assert.equal(await visible(), false);
      assert.equal(await read('!document.getElementById("section-developer-tools").hidden'), true);
      await click("subpageBack");
      assert.equal(await visible(), true);
      await click("openResetSettings");
      assert.equal(await dialogOpen(), true);
      assert.equal(await read("document.activeElement.id"), "cancelResetSettings");
      if (wide) {
        await click("cancelResetSettings");
      } else {
        for (const type of ["rawKeyDown", "keyUp"]) {
          await command(
            "Input.dispatchKeyEvent",
            {
              type,
              key: "Escape",
              code: "Escape",
              windowsVirtualKeyCode: 27
            },
            modern.tab
          );
        }
      }
      await until(async () => !(await dialogOpen()));
      assert.equal(await read("document.activeElement.id"), "openResetSettings");
      assert.equal(await work("YTT.SettingsWrites.readRevision()"), 0);
      assert.equal(
        await work('chrome.storage.local.get("targetLanguage").then(s => s.targetLanguage)'),
        "ja"
      );
    }
    assert.deepEqual(await work("auditReset()"), expected);

    await work("chrome.storage.local.set({ settingsWideLayout: true, settingsBoldText: true })");
    await until(() =>
      mirror.read('document.getElementById("settingsWideLayout").checked && document.getElementById("settingsBoldText").checked')
    );
    await click("openResetSettings");
    await read(`(() => {
      const confirm = document.getElementById("confirmResetSettings");
      confirm.click();
      confirm.dispatchEvent(new MouseEvent("click"));
      return true;
    })()`);
    await until(() =>
      read(
        'document.getElementById("settingsFeedback").textContent === "Default settings restored"'
      )
    );
    assert.equal(await work("YTT.SettingsWrites.readRevision()"), 1);
    assert.equal(await visible(), true);
    await until(() =>
      mirror.read(`document.getElementById("targetLanguage").value === ${targetLiteral} &&
      !document.getElementById("settingsWideLayout").checked &&
      !document.getElementById("settingsBoldText").checked`)
    );
    assert.deepEqual(
      await work(`chrome.storage.local.get([
      "uiLanguage", "modelId", "targetLanguage", "hideYouTubeGuideShorts",
      "settingsWideLayout", "settingsBoldText", "pageTranslationButtonPosition"
    ])`),
      {
        uiLanguage: "en",
        modelId: "chrome-local-translator",
        targetLanguage: installedTarget,
        hideYouTubeGuideShorts: false,
        settingsWideLayout: false,
        settingsBoldText: false
      }
    );
    assert.deepEqual(await work("auditReset()"), expected);
    await click("clearExternalTranslationCache");
    assert.equal(
      await read('document.getElementById("resetSettingsDialogTitle").textContent'),
      "Clear external subtitle translations?"
    );
    await click("cancelResetSettings");
    assert.deepEqual(await work("auditReset()"), expected);
    console.log(
      "2E reset: route visibility, cancellation, one submission, sync and stored data passed"
    );
    return;
  }

  const [modern, mirror] = await Promise.all([open("settings"), open("settings")]);
  await command(
    "Emulation.setEmulatedMedia",
    {
      features: [{ name: "prefers-color-scheme", value: "light" }]
    },
    modern.tab
  );
  await command("Page.navigate", { url: youtube + watch + "&fixture=live-chat" }, page);
  const content = await extensionWorld(page);
  await until(() => evaluate(page, 'document.querySelector("video")?.muted === true'));
  const nativeState = () =>
    evaluate(
      page,
      `({
    draft: document.getElementById("original-draft").value,
    paused: document.querySelector("video").paused,
    muted: document.querySelector("video").muted,
    time: document.querySelector("video").currentTime,
    cc: document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed")
  })`
    );
  await evaluate(
    page,
    `(() => {
    const player = document.getElementById("movie_player");
    const caption = document.createElement("button");
    caption.className = "ytp-subtitles-button";
    caption.setAttribute("aria-pressed", "false");
    const draft = document.createElement("textarea");
    draft.id = "original-draft";
    draft.value = "Unsubmitted comment";
    player.append(caption, draft);
    return true;
  })()`
  );
  const originalNativeState = await nativeState();
  await work(`(async () => {
    const [tab] = await chrome.tabs.query({ url: "https://www.youtube.com/watch*" });
    return chrome.tabs.sendMessage(tab.id, { type: "OPEN_SETTINGS_PANEL" });
  })()`);
  const panel = await playerPanelWorld(page, origin);
  await until(() => panel('document.getElementById("enabled")?.disabled === false'));
  assert.equal(await panel('document.getElementById("enabled").checked'), false);
  for (const read of [panel, content]) {
    assert.equal(
      await read(
        'chrome.runtime.sendMessage({ type: "RESET_DEFAULT_SETTINGS" }).catch(() => null)'
      ),
      undefined
    );
  }

  const click = (id) => modern.read(`document.getElementById("${id}").click(); true`);
  await modern.read(`document.querySelector('[data-nav="data"]').click(); true`);
  const dialog = (expression) =>
    modern.read(`(() => {
    const dialog = document.getElementById("resetSettingsDialog");
    return ${expression};
  })()`);
  for (const [language, expectedTitle] of [
    ["en", "Restore default settings?"],
    ["ja", "既定の設定に戻しますか？"],
    ["ko", "기본 설정을 복원할까요?"],
    ["zh-CN", "恢复默认设置？"]
  ]) {
    await work(`chrome.storage.local.set({ uiLanguage: "${language}" })`);
    await until(() => modern.read(`document.documentElement.lang === "${language}"`));
    await click("openResetSettings");
    assert.equal(await dialog("dialog.open && document.activeElement.id"), "cancelResetSettings");
    assert.equal(await dialog('dialog.querySelector("h2").textContent'), expectedTitle);
    assert.equal(await dialog("getComputedStyle(dialog).backgroundColor"), "rgb(255, 255, 255)");
    if (language === "ja") {
      await command("Target.activateTarget", { targetId: modern.targetId });
      await command(
        "Input.dispatchKeyEvent",
        {
          type: "rawKeyDown",
          key: "Escape",
          code: "Escape",
          windowsVirtualKeyCode: 27
        },
        modern.tab
      );
      await command(
        "Input.dispatchKeyEvent",
        {
          type: "keyUp",
          key: "Escape",
          code: "Escape",
          windowsVirtualKeyCode: 27
        },
        modern.tab
      );
      await until(() => dialog("!dialog.open"));
    } else {
      await click("cancelResetSettings");
    }
    assert.equal(await work("YTT.SettingsWrites.readRevision()"), 0);
  }
  await command(
    "Emulation.setEmulatedMedia",
    {
      features: [{ name: "prefers-color-scheme", value: "dark" }]
    },
    modern.tab
  );
  await until(() => modern.read('document.documentElement.dataset.theme === "dark"'));
  await click("openResetSettings");
  assert.equal(await dialog("getComputedStyle(dialog).backgroundColor"), "rgb(28, 28, 31)");
  await click("cancelResetSettings");
  await modern.read("document.querySelector('[data-nav=\"data\"]').click(); true");
  assert.equal(
    await modern.read('document.getElementById("openResetSettings").checkVisibility()'),
    true
  );

  await work(`(() => {
    globalThis.resetOriginalRemove = chrome.storage.local.remove.bind(chrome.storage.local);
    let release;
    globalThis.resetRemoveHold = new Promise((resolve) => { release = resolve; });
    globalThis.finishResetRemove = release;
    chrome.storage.local.remove = async (key) => {
      if (key === YTT.SettingsWrites.positionKey) {
        await resetRemoveHold;
      }
      return resetOriginalRemove(key);
    };
    return true;
  })()`);
  await click("openResetSettings");
  await modern.read(`(() => {
    const confirm = document.getElementById("confirmResetSettings");
    confirm.click();
    confirm.click();
    return true;
  })()`);
  await until(() => work("YTT.SettingsWrites.readRevision().then((value) => value === 1)"));
  assert.equal(
    await dialog('dialog.open && dialog.querySelector("#confirmResetSettings").disabled'),
    true
  );

  // Run a direct write from the embedded extension frame during the Worker hold.
  await panel(`globalThis.resetPanelReply = undefined;
    YTT.SettingsWrites.save(0, { bilingual: true }).then((value) => { resetPanelReply = value; });
    true`);
  await until(() =>
    panel(`navigator.locks.query().then(({ pending }) =>
    pending.some(({ name }) => name === "ytt-settings-write"))`)
  );
  assert.equal(
    await panel("resetPanelReply === undefined"),
    true,
    "panel and Worker share the lock"
  );
  await work("finishResetRemove(); true");
  await until(() =>
    modern.read('document.getElementById("settingsFeedback").textContent === "已恢复默认设置"')
  );
  await until(() => panel("Boolean(resetPanelReply?.stale)"));
  await until(() =>
    mirror.read(`document.getElementById("targetLanguage").value === ${targetLiteral}`)
  );
  await until(() =>
    panel(
      'document.getElementById("enabled").checked && !document.getElementById("appearanceSettings").hidden && document.getElementById("customAppearance") === null'
    )
  );
  assert.equal(await work("YTT.SettingsWrites.readRevision()"), 1);
  assert.equal(
    await work(`chrome.storage.local.get("pageTranslationButtonPosition").then(
    (stored) => Object.hasOwn(stored, "pageTranslationButtonPosition"))`),
    false
  );
  assert.equal(await modern.read('document.getElementById("settingsWideLayout").checked'), false);

  // Cache fixtures use a real IndexedDB and the protected local records are compared in the Worker.
  assert.deepEqual(await work("auditReset()"), expected);
  assert.deepEqual(await nativeState(), originalNativeState);
  await until(() =>
    work(`(async () => {
    const [tab] = await chrome.tabs.query({ url: "https://www.youtube.com/watch*" });
    const status = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_STATUS" });
    return status.targetLanguage === ${targetLiteral} && status.extensionEnabled &&
      status.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID;
  })()`)
  );
  await command("Page.reload", {}, page);
  await until(() => evaluate(page, 'document.querySelector("video")?.muted === true'));
  await work(
    `chrome.storage.local.set({ pageTranslationButtonPosition: { x: 50, y: 70 }, uiLanguage: "en" })`
  );
  await until(() => modern.read('document.documentElement.lang === "en"'));
  await work(`chrome.storage.local.remove = async (key) => {
    if (key === YTT.SettingsWrites.positionKey) {
      throw Error("Fixture remove failed");
    }
    return resetOriginalRemove(key);
  }; true`);
  await click("openResetSettings");
  await click("confirmResetSettings");
  await until(() =>
    modern.read(
      'document.getElementById("settingsFeedback").textContent === "Some settings could not be restored. Try again."'
    )
  );
  await work(`chrome.storage.local.remove = resetOriginalRemove;
    globalThis.resetOriginalSet = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = async (values) => {
      if (YTT.SettingsWrites.revisionKey in values) {
        throw Error("Fixture set failed");
      }
      return resetOriginalSet(values);
    };
    true`);
  await click("openResetSettings");
  await click("confirmResetSettings");
  await until(() =>
    modern.read(
      'document.getElementById("settingsFeedback").textContent === "Could not restore settings. Try again."'
    )
  );
  await work("chrome.storage.local.set = resetOriginalSet; true");
  await click("openResetSettings");
  await click("confirmResetSettings");
  await until(() =>
    modern.read(
      'document.getElementById("settingsFeedback").textContent === "Default settings restored"'
    )
  );
  await command("Page.reload", {}, modern.tab);
  await until(() =>
    modern.read(
      `!document.getElementById("openResetSettings")?.disabled && document.getElementById("targetLanguage")?.value === ${targetLiteral}`
    )
  );

  const restarted = await restartWorker();
  const readRestarted = (source) => evaluate(restarted, source);
  assert.equal(await readRestarted("YTT.SettingsWrites.readRevision()"), 3);
  assert.deepEqual(await readRestarted('YTT.SettingsWrites.save(1, { targetLanguage: "ja" })'), {
    ok: false,
    stale: true
  });
  assert.equal(
    await readRestarted(
      'chrome.storage.local.get("targetLanguage").then(value => value.targetLanguage)'
    ),
    installedTarget
  );
  assert.deepEqual(await readRestarted('YTT.SettingsWrites.save(3, { targetLanguage: "ko" })'), {
    ok: true
  });
  console.log(
    "Reset settings UI, cross-document lock, partial failure, authorization, data retention and restart passed"
  );
}
