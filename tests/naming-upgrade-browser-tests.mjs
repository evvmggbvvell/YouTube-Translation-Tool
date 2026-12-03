import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function testNamingUpgrade({
  revision,
  root,
  command,
  attach,
  evaluate,
  until,
  extensionWorld,
  restartChrome,
  setRequestHandler,
  youtube,
  watch,
  videoId,
  watchHtml,
  postHtml
}) {
  assert.ok(revision, "Pass the Git revision of the extension before the rename.");
  const shipped = ["manifest.json", "src", "icons"];
  const path = await mkdtemp(join(tmpdir(), "ytt-upgrade-extension-"));
  const credential = randomUUID();
  const settings = {
    uiLanguage: "en",
    targetLanguage: "ja",
    bilingual: true,
    postBatchSize: 10,
    cacheCapacityMB: 25
  };
  const post = "/post/UgFixture";
  const titleText = "Saved Main title";
  const postText = "Saved Long body";
  const cueId = "cue-000001";
  const cue = { id: cueId, startMs: 0, endMs: 1000, text: "Old subtitle" };
  const subtitleText = "Saved subtitle";
  const commentRequest = {
    type: "TRANSLATE_COMMENT",
    text: "Old comment",
    targetLanguage: "zh-CN",
    videoId,
    commentId: "upgrade-comment"
  };
  const send = (read, message) => read(`chrome.runtime.sendMessage(${JSON.stringify(message)})`);

  async function load() {
    const { id } = await command("Extensions.loadUnpacked", { path });
    const origin = "chrome-extension://" + id;
    const { targetId } = await until(async () =>
      (await command("Target.getTargets")).targetInfos.find(
        (target) => target.type === "service_worker" && target.url.startsWith(origin)
      )
    );
    const worker = await attach(targetId);
    const options = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html"
    });
    const optionsSession = await attach(options.targetId);
    const readOptions = (expression) => evaluate(optionsSession, expression);
    await until(() => readOptions('!!document.querySelector("#apiKey")'));
    return { id, worker, readOptions };
  }

  async function openFixtures() {
    const { targetId } = await command("Target.createTarget", { url: "about:blank" });
    const page = await attach(targetId);
    setRequestHandler(({ requestId, request }, sessionId) =>
      command(
        "Fetch.fulfillRequest",
        {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
          body: Buffer.from(new URL(request.url).pathname === post ? postHtml : watchHtml).toString(
            "base64"
          )
        },
        sessionId
      )
    );
    await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, page);
    return {
      page,
      read: (expression) => evaluate(page, expression),
      browse: (route) => command("Page.navigate", { url: youtube + route }, page)
    };
  }

  try {
    const baseline = execFileSync(
      "git",
      ["rev-parse", "--verify", "--end-of-options", revision + "^{commit}"],
      {
        cwd: root,
        encoding: "utf8"
      }
    ).trim();
    const archive = execFileSync("git", ["archive", baseline, "--", ...shipped], { cwd: root });
    execFileSync("tar", ["-xf", "-", "-C", path], { input: archive });

    const old = await load();
    assert.equal(await old.readOptions("chrome.runtime.getManifest().name"), "YouTube 字幕翻译");
    assert.deepEqual(await send(old.readOptions, { type: "SAVE_API_KEY", key: credential }), {
      ok: true,
      configured: true
    });
    await old.readOptions(`chrome.storage.local.set(${JSON.stringify(settings)})`);
    await evaluate(
      old.worker,
      `globalThis.upgradeRequests = [];
      globalThis.fetch = async (_url, options) => {
        const input = JSON.parse(JSON.parse(options.body).messages[1].content);
        upgradeRequests.push(input);
        const single = input.post || input.comment;
        const output = single
          ? { translation: "Saved " + single }
          : { translations: input.itemsToTranslate.map(({ id, text }) => ({
              id, translatedText: "Saved " + text
            })) };
        return Response.json({ choices: [{ finish_reason: "stop", message: {
          content: JSON.stringify(output)
        } }] });
      }; true`
    );
    const descriptor = await evaluate(
      old.worker,
      `(async () => ({
      videoId: ${JSON.stringify(videoId)},
      trackKey: "track-en",
      captionHash: await YST.Utils.captionHash([${JSON.stringify(cue)}]),
      sourceLanguage: "en",
      modelId: YST.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: ${JSON.stringify(settings.targetLanguage)},
      parserVersion: YST.Constants.PARSER_VERSION,
      promptVersion: YST.Constants.PROMPT_VERSION
    }))()`
    );
    const captionData = {
      videoId,
      sourceLanguage: "en",
      trackKey: descriptor.trackKey,
      cues: [cue]
    };
    const chapterRequest = {
      type: "TRANSLATE_CHAPTER_TITLES",
      videoId,
      modelId: descriptor.modelId,
      targetLanguage: descriptor.targetLanguage,
      itemsToTranslate: [{ id: "chapter-1", text: "Old chapter" }]
    };
    const chapterTranslations = [{ id: "chapter-1", translatedText: "Saved Old chapter" }];
    const commentReply = { ok: true, translation: "Saved Old comment" };
    const oldPage = await openFixtures();
    await oldPage.browse(watch);
    await until(() => oldPage.read('!!document.querySelector("#yst-player-button")'));
    const oldWatch = await extensionWorld(oldPage.page, "YST");
    assert.deepEqual(
      await send(oldWatch, {
        type: "CACHE_MERGE",
        descriptor,
        translations: { [cueId]: subtitleText },
        captionData
      }),
      { ok: true, captionCached: true }
    );
    assert.deepEqual(await send(oldWatch, commentRequest), commentReply);
    const oldChapter = await send(oldWatch, chapterRequest);
    assert.deepEqual(oldChapter.data?.translations, chapterTranslations);
    assert.deepEqual(oldChapter.cachedIds, []);
    await oldWatch("YST.VideoTitleTranslation.translateLoaded()");
    await until(() =>
      oldPage.read(`[...document.querySelectorAll(".yst-video-title-translation")]
      .some(node => node.textContent === ${JSON.stringify(titleText)})`)
    );
    await oldPage.browse(post);
    await until(() => oldPage.read('!!document.querySelector("yst-page-translation-button")'));
    await (
      await extensionWorld(oldPage.page, "YST")
    )("YST.CommunityPostTranslation.translateLoaded()");
    await until(() =>
      oldPage.read(`document.querySelector(".yst-post-translation > div")
      ?.textContent.startsWith(${JSON.stringify(postText)})`)
    );
    assert.equal(
      await evaluate(
        old.worker,
        'upgradeRequests.some(input => /⟦YST\\d+⟧/.test(input.post || ""))'
      ),
      true
    );
    assert.equal(
      await evaluate(
        old.worker,
        'upgradeRequests.some(input => input.itemsToTranslate?.some(({ text }) => text === "Main title"))'
      ),
      true
    );

    await restartChrome(async () => {
      // Replace just the shipped files at the same unpacked path while Chrome is closed.
      for (const entry of shipped) {
        await rm(join(path, entry), { recursive: true, force: true });
        await cp(join(root, entry), join(path, entry), { recursive: true });
      }
    });
    const updated = await load();
    assert.equal(updated.id, old.id);
    assert.equal(
      await updated.readOptions("chrome.runtime.getManifest().name"),
      "YouTube Translation Tool"
    );
    assert.deepEqual(await send(updated.readOptions, { type: "API_KEY_STATUS" }), {
      ok: true,
      configured: true
    });
    assert.equal(
      await evaluate(
        updated.worker,
        `storedApiKey().then(key => key === ${JSON.stringify(credential)})`
      ),
      true
    );
    assert.deepEqual(
      await updated.readOptions(
        `chrome.storage.local.get(${JSON.stringify(Object.keys(settings))})`
      ),
      settings
    );
    assert.match(
      await updated.readOptions("document.title"),
      /^YTT\.Settings · YouTube Translation Tool\b/
    );
    assert.equal(await updated.readOptions('document.querySelector("#apiKey").value'), "");
    await evaluate(
      updated.worker,
      `globalThis.upgradeFetches = 0;
      globalThis.fetch = async () => { upgradeFetches++; throw Error("Upgrade cache miss"); }; true`
    );

    const current = await openFixtures();
    await current.browse(watch);
    await until(() => current.read('!!document.querySelector("#ytt-player-button")'));
    await command("Page.reload", {}, current.page);
    await until(() => current.read('!!document.querySelector("#ytt-player-button")'));
    const readWatch = await extensionWorld(current.page);
    assert.equal(await readWatch("typeof globalThis.YST"), "undefined");
    assert.equal(await current.read('document.querySelectorAll("#ytt-player-button").length'), 1);
    assert.equal(
      await current.read('document.querySelectorAll("ytt-page-translation-button").length'),
      1
    );
    assert.equal(
      await current.read(
        'document.querySelectorAll("#yst-player-button, yst-page-translation-button, .yst-video-title-translation").length'
      ),
      0
    );
    await current.read('document.querySelector("#ytt-player-button").click(); true');
    await until(() =>
      current.read('document.querySelector("#ytt-settings-panel-host")?.style.display === "block"')
    );
    assert.equal(
      await current.read('document.querySelectorAll("#ytt-settings-panel-frame").length'),
      1
    );
    assert.equal(
      await current.read('document.querySelectorAll("#yst-settings-panel-host").length'),
      0
    );
    assert.equal(
      await current.read(`new Promise(resolve => {
      const requestId = crypto.randomUUID();
      let replies = 0;
      const receive = ({ data }) => {
        if (data?.type === "PAGE_BRIDGE_PONG" && data.requestId === requestId) {
          replies++;
        }
      };
      window.addEventListener("message", receive);
      window.postMessage({ namespace: "YST_PAGE_BRIDGE", type: "PAGE_BRIDGE_PING", requestId }, location.origin);
      setTimeout(() => {
        window.removeEventListener("message", receive);
        resolve(replies);
      }, 150);
    })`),
      1
    );
    await until(() =>
      current.read(`[...document.querySelectorAll(".ytt-video-title-replacement")]
      .some(node => node.textContent === ${JSON.stringify(titleText)})`)
    );
    const recovered = await send(readWatch, {
      type: "CACHE_GET_CAPTIONS",
      videoId,
      trackKey: descriptor.trackKey
    });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.captionData.cues[0].text, cue.text);
    const translation = await send(readWatch, {
      type: "TRANSLATE_SUBTITLE_BATCH",
      descriptor,
      videoId,
      sourceLanguage: descriptor.sourceLanguage,
      targetLanguage: descriptor.targetLanguage,
      requestId: "upgrade-request",
      sessionId: "upgrade-session",
      generation: 1,
      itemsToTranslate: [{ id: cueId, text: cue.text }]
    });
    assert.equal(translation.ok, true);
    assert.deepEqual(translation.data.translations, [{ id: cueId, translatedText: subtitleText }]);
    assert.deepEqual(await send(readWatch, commentRequest), commentReply);
    const savedChapter = await send(readWatch, chapterRequest);
    assert.deepEqual(savedChapter.data?.translations, chapterTranslations);
    assert.deepEqual(savedChapter.cachedIds, ["chapter-1"]);
    await current.browse(post);
    await until(() =>
      current.read(`document.querySelector(".ytt-post-translation > div")
      ?.textContent.startsWith(${JSON.stringify(postText)}) &&
      !!document.querySelector(".ytt-post-translation a[href='https://example.com/story']")`)
    );
    assert.equal(
      await current.read('document.querySelectorAll(".ytt-post-translation").length'),
      1
    );
    assert.equal(
      await current.read('document.querySelectorAll(".yst-post-translation").length'),
      0
    );
    assert.equal(await evaluate(updated.worker, "upgradeFetches"), 0);
    console.log("Naming upgrade preserved the extension ID, credential and user settings");
    console.log(
      "Pre-upgrade subtitles, titles, chapters, posts and comments hit cache without model requests"
    );
    console.log(
      "Refreshed fixtures use one bridge reply and one set of controls, with no old selectors or global"
    );
  } finally {
    await rm(path, { recursive: true, force: true });
  }
}
