import assert from "node:assert/strict";

export async function testChromeLocalEngine({ open, readWorker, until, stopWorker, attachWorker }) {
  const local = "chrome-local-translator";
  const deepSeek = "deepseek-flash";
  const videoId = "abcdefghijk";
  const nextVideo = "zyxwvutsrqp";
  const channelId = "UCabcdefghijklmnopqrstuv";
  const targetLanguage = "en";
  const text = "Hola, ¿dónde está la estación?";
  const output = "Local " + text;
  const prior = await readWorker(
    'chrome.storage.local.get(["modelId", "targetLanguage", "commentTargetLanguage", "commentComposerModelId"])'
  );
  await readWorker(`(async () => {
    globalThis.localTestFetch = fetch;
    globalThis.localTestCloudCalls = 0;
    globalThis.fetch = async () => {
      localTestCloudCalls++;
      throw new Error("Local-mode test blocks cloud requests");
    };
    await chrome.storage.local.set({ modelId: "${local}", targetLanguage: "en",
      commentTargetLanguage: "en", commentComposerModelId: "follow-global" });
    await clearTranslationCache();
  })()`);
  async function setup(path) {
    const page = await open(path);
    await page.read(`(() => {
      globalThis.localCreates = 0;
      globalThis.localCalls = 0;
      globalThis.LanguageDetector = {
        availability: async () => "available",
        create: async () => ({
          detect: async () => [{ detectedLanguage: "es", confidence: 0.99 }],
          destroy() {}
        })
      };
      globalThis.Translator = {
        availability: async () => globalThis.localAvailability || "available",
        create: async () => {
          localCreates++;
          return {
            translate: async (text) => {
              localCalls++;
              if (text === "Esperando") {
                await new Promise((resolve) => { globalThis.resumeLocal = resolve; });
              }
              return "Local " + text;
            },
            destroy() {}
          };
        }
      };
      return true;
    })()`);
    return page;
  }
  const send = (page, fields) => page.read(`chrome.runtime.sendMessage(${JSON.stringify(fields)})`);
  const title = (source = text, type = "TRANSLATE_VIDEO_TITLES") => ({
    type,
    targetLanguage,
    itemsToTranslate: [{ id: "title-1", text: source, videoId }]
  });
  const translations = (result) => result.data?.translations.map((item) => item.translatedText);
  try {
    const watch = await setup("/watch?v=" + videoId);
    assert.equal(
      (await send(watch, { type: "GET_RUNTIME_SETTINGS" })).settings.apiKeyConfigured,
      false
    );

    assert.deepEqual(translations(await send(watch, title())), [output]);
    assert.deepEqual(translations(await send(watch, title(text, "LOOKUP_VIDEO_TITLES"))), [output]);
    const descriptor = await watch.read(`({
      videoId: "${videoId}", trackKey: "test-es", captionHash: "local-engine", sourceLanguage: "es",
      modelId: "${local}-v1", targetLanguage: "en",
      parserVersion: YTT.Constants.PARSER_VERSION, promptVersion: YTT.Constants.PROMPT_VERSION
    })`);
    const subtitle = {
      type: "TRANSLATE_SUBTITLE_BATCH",
      requestId: "test-local",
      sessionId: "session-local",
      videoId,
      generation: 1,
      descriptor,
      sourceLanguage: "es",
      targetLanguage,
      itemsToTranslate: [{ id: "cue-000001", text }]
    };
    assert.deepEqual(translations(await send(watch, subtitle)), [output]);
    assert.equal(
      (await send(watch, { type: "CACHE_GET", descriptor })).translations["cue-000001"],
      output
    );
    assert.deepEqual(
      translations(
        await send(watch, {
          type: "TRANSLATE_CHAPTER_TITLES",
          videoId,
          targetLanguage,
          modelId: local,
          itemsToTranslate: [{ id: "chapter-1", text }]
        })
      ),
      [output]
    );
    assert.deepEqual(
      (
        await send(watch, {
          type: "TRANSLATE_VIDEO_DESCRIPTION",
          videoId,
          targetLanguage,
          modelId: local,
          requestId: "description-local",
          source: text,
          parts: [text]
        })
      ).translations,
      [output]
    );
    assert.equal(
      (
        await send(watch, {
          type: "TRANSLATE_COMMENT",
          videoId,
          targetLanguage,
          commentId: "comment-local",
          text
        })
      ).translation,
      output
    );
    assert.equal(
      (
        await send(watch, {
          type: "TRANSLATE_COMMENT_DRAFT",
          videoId,
          text,
          targetLanguage
        })
      ).translation,
      output
    );
    assert.equal(await watch.read("localCreates"), 1);

    const channel = await setup("/channel/" + channelId);
    const routeKey = await channel.read("YTT.Utils.channelNameRoute(new URL(location.href)).key");
    assert.equal(
      (
        await send(channel, {
          type: "TRANSLATE_CHANNEL_NAME",
          channelId,
          routeKey,
          requestId: "name-local",
          sourceName: text
        })
      ).translation,
      output
    );
    assert.deepEqual(
      (
        await send(channel, {
          type: "TRANSLATE_CHANNEL_DESCRIPTION",
          channelId,
          routeKey,
          source: text,
          requestId: "channel-description-local",
          parts: [text]
        })
      ).translations,
      [output]
    );
    const post = await setup("/post/UgFixture");
    const postRoute = await post.read("YTT.Utils.communityRoute(new URL(location.href))?.key");
    assert.equal(typeof postRoute, "string");
    const postText = text + "\n⟦YST0⟧ #Travel";
    assert.equal(
      (
        await send(post, {
          type: "TRANSLATE_COMMUNITY_POST",
          routeKey: postRoute,
          modelId: local,
          targetLanguage,
          text: postText
        })
      ).translation,
      output + "\n⟦YST0⟧ #Travel"
    );
    assert.equal(
      (
        await send(post, {
          type: "TRANSLATE_COMMENT_DRAFT",
          postId: "UgFixture",
          targetLanguage,
          text
        })
      ).translation,
      output
    );
    const chat = await setup("/live_chat?v=" + videoId);
    assert.equal(
      (
        await send(chat, {
          type: "TRANSLATE_CHAT_DRAFT",
          videoId,
          targetLanguage,
          text
        })
      ).translation,
      output
    );

    const unavailable = await setup("/feed/subscriptions");
    await unavailable.read('globalThis.localAvailability = "downloadable"; true');
    assert.equal(
      (await send(unavailable, title("Necesita modelo"))).code,
      "LOCAL_LANGUAGE_PACK_REQUIRED"
    );
    await unavailable.read('globalThis.localAvailability = "unavailable"; true');
    assert.equal(
      (await send(unavailable, title("Idioma no disponible"))).code,
      "LOCAL_LANGUAGE_PAIR_UNAVAILABLE"
    );

    for (const path of [
      "/",
      "/feed/subscriptions",
      "/feed/history",
      "/feed/downloads",
      "/feed/you",
      "/feed/playlists",
      "/playlist?list=PLfixture"
    ]) {
      const page = await setup(path);
      assert.deepEqual(translations(await send(page, title(text + " " + path))), [
        output + " " + path
      ]);
    }
    const short = await setup("/shorts/" + videoId);
    assert.equal(
      (
        await send(short, {
          type: "TRANSLATE_COMMENT",
          videoId,
          commentId: "short-local",
          targetLanguage,
          text
        })
      ).translation,
      output
    );

    // The independent local draft choice works while the global engine is deliberately unavailable.
    await readWorker(
      'chrome.storage.local.set({ modelId: "openai", commentComposerModelId: "chrome-local-translator" })'
    );
    assert.equal(
      (
        await send(watch, {
          type: "TRANSLATE_COMMENT_DRAFT",
          videoId,
          targetLanguage,
          text
        })
      ).translation,
      output
    );
    await readWorker(
      'chrome.storage.local.set({ modelId: "chrome-local-translator", commentComposerModelId: "follow-global" })'
    );
    // Seed the exact historical DeepSeek title identity and verify each mode only reads its own row.
    await readWorker(`(async () => {
      const key = JSON.stringify(["title", YTT.Constants.TITLE_PROMPT_VERSION,
        "deepseek-flash", "en", ["video", "${videoId}"], ${JSON.stringify(text)}]);
      await YTT.TranslationCache.write([{ key, update: () => "Existing DeepSeek translation" }],
        50 * 1024 * 1024, YTT.TranslationCache.generation());
    })()`);
    await readWorker(`chrome.storage.local.set({ modelId: "${deepSeek}" })`);
    assert.deepEqual(translations(await send(watch, title(text, "LOOKUP_VIDEO_TITLES"))), [
      "Existing DeepSeek translation"
    ]);
    await readWorker(`chrome.storage.local.set({ modelId: "${local}" })`);
    assert.deepEqual(translations(await send(watch, title(text, "LOOKUP_VIDEO_TITLES"))), [output]);

    async function beginHeldCue(requestId, sessionId) {
      const fields = {
        ...subtitle,
        requestId,
        sessionId,
        itemsToTranslate: [{ id: "cue-000002", text: "Esperando" }]
      };
      await watch.read(`globalThis.resumeLocal = undefined;
        globalThis.heldCue = chrome.runtime.sendMessage(${JSON.stringify(fields)}); true`);
      await until(() => watch.read('typeof resumeLocal === "function"'));
    }

    await beginHeldCue("local-deletion", "local-deletion-session");
    assert.equal((await send(watch, { type: "CACHE_DELETE_CURRENT", descriptor })).ok, true);
    await watch.read("resumeLocal(); true");
    await watch.read("heldCue");
    assert.deepEqual((await send(watch, { type: "CACHE_GET", descriptor })).translations, {});

    await beginHeldCue("local-cancel", "local-cancel-session");
    assert.equal(
      (
        await send(watch, {
          type: "CANCEL_TRANSLATION_REQUEST",
          requestId: "local-cancel",
          sessionId: "local-cancel-session"
        })
      ).ok,
      true
    );
    await watch.read("resumeLocal(); true");
    assert.equal((await watch.read("heldCue")).code, "TRANSLATION_REQUEST_ABORTED");
    assert.deepEqual((await send(watch, { type: "CACHE_GET", descriptor })).translations, {});

    await beginHeldCue("local-clear", "local-clear-session");
    await readWorker("clearTranslationCache()");
    await watch.read("resumeLocal(); true");
    await watch.read("heldCue");
    assert.deepEqual((await send(watch, { type: "CACHE_GET", descriptor })).translations, {});

    await beginHeldCue("local-switch", "local-switch-session");
    await readWorker(`chrome.storage.local.set({ modelId: "${deepSeek}" })`);
    assert.equal((await watch.read("heldCue")).code, "TRANSLATION_REQUEST_ABORTED");
    await watch.read("resumeLocal(); true");
    await readWorker(`chrome.storage.local.set({ modelId: "${local}" })`);
    await watch.read(
      `globalThis.staleLocal = chrome.runtime.sendMessage(${JSON.stringify(title("Esperando"))}); true`
    );
    await until(() => watch.read('typeof resumeLocal === "function"'));
    await watch.main(`history.pushState({}, "", "/watch?v=${nextVideo}"); true`);
    await watch.read("resumeLocal(); true");
    assert.equal((await watch.read("staleLocal")).code, "TRANSLATION_REQUEST_ABORTED");
    assert.equal(await readWorker("localTestCloudCalls"), 0);
    // Worker termination during a blocked model call must not admit the old response.
    await channel.read(`globalThis.restartHeld = chrome.runtime.sendMessage({
      type: "TRANSLATE_CHANNEL_NAME", channelId: "${channelId}", routeKey: ${JSON.stringify(routeKey)},
      requestId: "channel-restart", sourceName: "Esperando"
    }).then(result => result?.ok ?? false, () => false); true`);
    await until(() => channel.read('typeof resumeLocal === "function"'));
    await stopWorker(channel);
    assert.equal(await channel.read("restartHeld"), false);
    await channel.read("resumeLocal(); true");
    const afterRestart = await send(channel, { type: "GET_RUNTIME_SETTINGS" });
    assert.equal(afterRestart.settings.modelId, local);
    await attachWorker();
    await until(
      async () =>
        (
          await send(channel, {
            type: "TRANSLATE_CHANNEL_NAME",
            channelId,
            routeKey,
            requestId: "channel-restarted",
            sourceName: "Nuevo"
          })
        )?.translation === "Local Nuevo"
    );
    console.log(
      "Chrome local dispatch: scenes, old cache, deletion, cancellation, engine switch, SPA, Worker restart and zero cloud traffic passed"
    );
  } finally {
    await readWorker(`(async () => {
      if (typeof localTestFetch === "function") globalThis.fetch = localTestFetch;
      await chrome.storage.local.remove(["modelId", "targetLanguage", "commentTargetLanguage", "commentComposerModelId"]);
      await chrome.storage.local.set(${JSON.stringify(prior)});
      await clearTranslationCache();
    })()`);
  }
}
