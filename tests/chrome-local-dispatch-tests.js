"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");
const { setImmediate: tick } = require("node:timers/promises");

for (const file of [
  "src/shared/constants.js",
  "src/shared/messages.js",
  "src/shared/local-translation-protocol.js",
  "src/background/chrome-local-dispatch.js",
  "src/background/translation-engines.js"
]) {
  vm.runInThisContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), { filename: file });
}
const codes = YTT.Messages;
const originalUrl = "https://www.youtube.com/watch?v=abcdefghijk";
const items = [{ id: "cue-1", text: "Hola ⟦YST0⟧\n   #Travel" }];
const sender = (index) => ({
  tab: { id: index, url: originalUrl },
  url: originalUrl,
  documentId: "doc-" + index,
  frameId: 0
});
const options = { items, targetLanguage: "en" };

function fixture() {
  const dispatched = [];
  const cancellations = [];
  const urls = new Map();
  globalThis.chrome = {
    tabs: {
      get: async (tabId) => ({ url: urls.get(tabId) ?? originalUrl }),
      sendMessage: (tabId, message, destination) => {
        if (message.type === codes.CANCEL_CHROME_LOCAL_TRANSLATION) {
          cancellations.push({ tabId, message, destination });
          return Promise.resolve();
        }
        return new Promise((resolve) => dispatched.push({ tabId, message, destination, resolve }));
      }
    }
  };
  function reply(call, overrides = {}, item = {}) {
    call.resolve({
      ok: true,
      taskId: call.message.taskId,
      route: call.message.route,
      results: [
        {
          id: "cue-1",
          ok: true,
          outcome: "translated",
          translation: "Hello ⟦YST0⟧\n   #Travel",
          ...item
        }
      ],
      ...overrides
    });
  }
  return {
    queue: YTT.ChromeLocalDispatch.createDispatcher(),
    dispatched,
    cancellations,
    urls,
    reply
  };
}

test("dispatch requires Worker-bound task, current SPA route and intact structure", async () => {
  const { queue, dispatched, urls, reply } = fixture();
  const first = queue.run(sender(1), options);
  assert.deepEqual(dispatched[0].destination, { documentId: "doc-1" });
  reply(dispatched[0]);
  assert.equal((await first).ok, true);
  const stale = queue.run(sender(1), options);
  urls.set(1, "https://www.youtube.com/watch?v=zyxwvutsrqp");
  reply(dispatched[1]);
  assert.equal((await stale).code, codes.TRANSLATION_REQUEST_ABORTED);
  urls.delete(1);
  const broken = queue.run(sender(1), options);
  reply(dispatched[2], {}, { translation: "Hello ⟦YST1⟧\n   #Travel" });
  assert.equal((await broken).code, codes.TRANSLATION_INCOMPLETE);
  const incorrectId = queue.run(sender(1), options);
  reply(dispatched[3], {}, { id: "unknown" });
  assert.equal((await incorrectId).code, codes.TRANSLATION_INCOMPLETE);
});

test("running and waiting tasks remain bounded across tabs and cancellation rejects late output", async () => {
  const { queue, dispatched, cancellations, reply } = fixture();
  const firstController = new AbortController();
  const first = queue.run(sender(1), { ...options, signal: firstController.signal });
  const queued = Array.from({ length: 19 }, (_, index) =>
    queue.run(sender((index % 7) + 1), options)
  );
  assert.equal(dispatched.length, 4);
  assert.equal((await queue.run(sender(9), options)).code, codes.LOCAL_TRANSLATION_BUSY);
  firstController.abort();
  assert.equal((await first).code, codes.TRANSLATION_REQUEST_ABORTED);
  assert.equal(cancellations[0].message.taskId, dispatched[0].message.taskId);
  reply(dispatched[0]);
  await tick();
  queue.cancelMatching(() => true);
  await Promise.all(queued);
  const next = queue.run(sender(1), options);
  reply(dispatched.at(-1));
  assert.equal((await next).ok, true);
});

test("normalized local output distinguishes cacheable translations from passthrough and readiness", async () => {
  const samples = [
    { id: "one", ok: true, outcome: "translated", translation: "Hello" },
    { id: "two", ok: true, outcome: "same-language", translation: "Same" },
    { id: "three", ok: false, code: "NEEDS_DOWNLOAD", status: "downloadable" }
  ];
  const translate = YTT.TranslationEngines.createLocalAdapter({
    run: async () => ({ ok: true, results: samples })
  });
  const partial = await translate(sender(1), { ...options, allowPartial: true });
  assert.deepEqual([...partial.cacheableIds], ["one"]);
  assert.equal(partial.data.translations.length, 2);
  assert.equal((await translate(sender(1), options)).code, codes.LOCAL_LANGUAGE_PACK_REQUIRED);
  assert.equal(YTT.Constants.cacheTranslationModel("deepseek-flash"), "deepseek-flash");
  assert.equal(
    YTT.Constants.cacheTranslationModel("chrome-local-translator"),
    "chrome-local-translator-v1"
  );
});
