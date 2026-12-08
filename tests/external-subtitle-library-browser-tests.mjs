import assert from "node:assert/strict";

export async function testExternalSubtitleLibrary({
  origin,
  youtube,
  watch,
  page,
  worker,
  command,
  attach,
  evaluate,
  until,
  extensionWorld
}) {
  const work = (source) => evaluate(worker, source);
  const videoId = new URL(youtube + watch).searchParams.get("v");
  const longName = "<original>" + "long".repeat(35) + ".srt";
  await work(`(async () => {
    await chrome.storage.local.set({ uiLanguage: "zh-CN", enabled: false });
    const file = { format: "srt", rawText: "1\\n00:00:00,000 --> 00:00:06,000\\nOriginal" };
    await externalSubtitleStore.saveBinding({ ...file, videoId: ${JSON.stringify(videoId)},
      fileHash: "phase5-shared", offsetMs: 300, fileName: ${JSON.stringify(longName)} });
    await externalSubtitleStore.saveBinding({ ...file, videoId: "fakeOther01",
      fileHash: "phase5-shared", offsetMs: 400, fileName: "alias.srt" });
    await externalSubtitleStore.saveBinding({ ...file, videoId: "fakeOther02",
      fileHash: "phase5-other", offsetMs: 700, fileName: "untouched.srt" });
  })()`);

  await command("Page.navigate", { url: youtube + watch }, page);
  const watchRead = await extensionWorld(page);
  const playable = 'document.querySelector("#movie_player video")';
  await until(() => evaluate(page, `Boolean(${playable}?.muted)`));
  await until(() =>
    evaluate(
      page,
      'document.querySelector("#movie_player")?.classList.contains("ytt-external-captions-active")'
    )
  );

  const { targetId } = await command("Target.createTarget", {
    url: origin + "/src/settings/settings.html"
  });
  const settings = await attach(targetId);
  const read = (source) => evaluate(settings, source);
  const click = (selector) =>
    read(`document.querySelector(${JSON.stringify(selector)}).click(); true`);
  const toggle = "#externalLibraryToggle";
  const status = 'document.getElementById("externalLibraryStatus").textContent';
  const rows = 'document.querySelectorAll("#externalLibraryList > li")';
  const target = `[...${rows}].find(row => row.textContent.includes("alias.srt"))`;
  const dialog = 'document.getElementById("resetSettingsDialog")';
  const deleteTarget = () => read(`(${target}).querySelector("button").click(); true`);
  try {
    await until(() => read('document.getElementById("cacheEnabled")?.disabled === false'));
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width: 450, height: 900, deviceScaleFactor: 1, mobile: false },
      settings
    );
    await click('[data-nav="data"]');
    await click(toggle);
    await until(() => read(`${rows}.length === 2`));
    assert.ok((await read(`(${target}).textContent`)).includes(longName));
    assert.equal(await read(`(${target}).querySelector("original")`), null);
    const videoLink = `[...(${target}).querySelectorAll("a")].find(link => link.textContent === ${JSON.stringify(videoId)})`;
    assert.equal(await read(`(${videoLink}).href`), youtube + watch);
    assert.equal(await read(`(${videoLink}).target`), "_blank");
    assert.equal(await read("document.documentElement.scrollWidth <= innerWidth"), true);

    await deleteTarget();
    assert.match(
      await read('document.getElementById("resetSettingsDescription").textContent'),
      /fixture0001.*fakeOther01|fakeOther01.*fixture0001/
    );
    await click("#cancelResetSettings");
    assert.ok(await work('externalSubtitleStore.getBinding("fakeOther01")'));
    await deleteTarget();
    await click("#confirmResetSettings");
    await until(() => read(`!${dialog}.open && ${rows}.length === 1`));
    assert.match(await read(status), /已删除/);
    assert.equal(await work('externalSubtitleStore.getBinding("fakeOther01")'), null);
    assert.equal(
      await work('externalSubtitleStore.getBinding("fakeOther02").then(b => b.offsetMs)'),
      700
    );
    await until(() =>
      evaluate(
        page,
        '!document.querySelector("#movie_player")?.classList.contains("ytt-external-captions-active")'
      )
    );
    assert.ok(await watchRead(`${playable}.muted`));

    await read(`globalThis.fixtureSend = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message) => message.type === YTT.Messages.EXTERNAL_SUBTITLE_LIST_FILES
        ? Promise.reject(new Error("fixture failure")) : fixtureSend(message); true`);
    await click(toggle);
    await click(toggle);
    await until(() => read(`${status}.includes("无法读取")`));
    await work("externalSubtitleStore.clearAllFiles()");
    await read("chrome.runtime.sendMessage = fixtureSend; true");
    await click("#externalLibraryRetry");
    await until(() => read(`${status}.includes("暂无")`));
    console.log(
      "External subtitle library: metadata, protected links, confirmation, isolation, playback fallback and list states passed"
    );
  } finally {
    await command("Target.closeTarget", { targetId });
  }
}
