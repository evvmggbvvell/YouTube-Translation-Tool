"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
globalThis.YTT = {};
for (const file of ["shared/messages", "background/shared-translation-requests"]) {
  vm.runInThisContext(fs.readFileSync(`${__dirname}/../src/${file}.js`, "utf8"));
}
const create = () =>
  YTT.SharedTranslationRequests.createCoordinator({
    isTranslation: (text) => typeof text === "string" && Boolean(text.trim())
  });
const keyed = (ids) => ids.map((id) => ["content:" + id, { id, text: "source " + id }]);
const success = (ids) => ({
  ok: true,
  data: { translations: ids.map((id) => ({ id, translatedText: "译文 " + id })) }
});
const tick = () => new Promise((resolve) => setImmediate(resolve));

(async () => {
  const coordinator = create();
  const a = coordinator.register(1, "request", "session");
  const b = coordinator.register(2, "request", "session");
  assert.equal(coordinator.register(1, "request", "other"), null);
  assert.equal(coordinator.cancel(1, "request", "wrong"), false);
  assert.equal(coordinator.cancel(3, "request", "session"), false);
  const deferred = Promise.withResolvers();
  let calls = 0;
  let underlying;
  const request = (items, signal) => {
    calls++;
    underlying = signal;
    assert.deepEqual(
      items.map(({ id }) => id),
      ["a", "b"]
    );
    return deferred.promise;
  };
  const first = coordinator.shareTranslations(keyed(["a", "b"]), 0, request, a.signal);
  // 部分重叠的订阅仍需要原批次，不能按单条 flight 中止整批。
  const second = coordinator.shareTranslations(keyed(["b"]), 0, request, b.signal);
  await tick();
  assert.equal(calls, 1);
  assert.equal(coordinator.cancel(1, "request", "session"), true);
  assert.equal((await first).code, YTT.Messages.TRANSLATION_REQUEST_ABORTED);
  a.release();
  assert.equal(underlying.aborted, false);
  deferred.resolve(success(["a", "b"]));
  assert.deepEqual((await second).data, success(["b"]).data);
  b.release();
  assert.deepEqual(coordinator.pending(), { flights: 0, subscribers: 0, active: 0 });

  // 最后一个订阅取消后立即可重新发起；旧响应不得删除同键的新任务。
  const old = Promise.withResolvers();
  const fresh = Promise.withResolvers();
  const controller = new AbortController();
  const late = coordinator.shareTranslations(
    keyed(["late"]),
    0,
    (_items, signal) => {
      underlying = signal;
      return old.promise;
    },
    controller.signal
  );
  await tick();
  controller.abort();
  assert.equal((await late).aborted, true);
  assert.equal(underlying.aborted, true);
  const replacement = coordinator.shareTranslations(keyed(["late"]), 0, () => fresh.promise);
  old.resolve(success(["late"]));
  await tick();
  assert.equal(coordinator.pending().flights, 1);
  let unexpected = 0;
  const joined = coordinator.shareTranslations(keyed(["late"]), 0, () => {
    unexpected++;
  });
  fresh.resolve(success(["late"]));
  assert.equal((await replacement).ok, true);
  assert.equal((await joined).ok, true);
  assert.equal(unexpected, 0);

  for (const code of [YTT.Messages.TRANSLATION_REQUEST_FAILED, YTT.Messages.TRANSLATION_TIMEOUT]) {
    const failed = await coordinator.shareTranslations(keyed(["retry"]), 0, () => ({
      ok: false,
      code
    }));
    assert.equal(failed.code, code);
    assert.equal(coordinator.pending().flights, 0);
    assert.equal(
      (await coordinator.shareTranslations(keyed(["retry"]), 0, () => success(["retry"]))).ok,
      true
    );
  }
  assert.equal(
    (
      await coordinator.shareTranslations(keyed(["throw"]), 0, () => {
        throw new Error("fixture");
      })
    ).code,
    YTT.Messages.TRANSLATION_REQUEST_FAILED
  );
  assert.equal(coordinator.pending().flights, 0);

  const epoch = Promise.withResolvers();
  let epochs = 0;
  const start = (generation) =>
    coordinator.shareTranslations(keyed(["epoch"]), generation, () => {
      epochs++;
      return epoch.promise;
    });
  const generations = [start(0), start(1)];
  await tick();
  assert.equal(epochs, 2);
  epoch.resolve(success(["epoch"]));
  await Promise.all(generations);
  const hit = await coordinator.shareTranslations(
    keyed(["hit"]),
    0,
    () => {
      throw new Error("cache hit requested model");
    },
    undefined,
    new Map([["hit", "缓存"]])
  );
  assert.equal(hit.data.translations[0].translatedText, "缓存");
  assert.deepEqual(create().pending(), { flights: 0, subscribers: 0, active: 0 });
  console.log(
    "Shared request overlap, subscriber identity, cancellation, replacement and failure cleanup passed"
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
