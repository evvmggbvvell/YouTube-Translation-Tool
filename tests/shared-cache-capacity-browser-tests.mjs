import assert from "node:assert/strict";

export async function testSharedCacheCapacity({ worker, evaluate, restartWorker }) {
  const before = await evaluate(
    worker,
    `(async () => {
    const cache = YTT.TranslationCache;
    const external = externalSubtitleStore;
    const videoId = "capacity001";
    const fileHash = "capacity-source";
    const text = "synthetic ".repeat(12);
    await chrome.storage.local.set({ cacheEnabled: true, cacheStrategy: "lru" });
    await external.saveBinding({ videoId, fileHash, rawText: "Original",
      format: "srt", fileName: "capacity.srt", offsetMs: 840 });
    const epoch = external.externalGeneration();
    const externalWrite = (key) => external.writeTranslations({
      key, videoId, fileHash, epoch, filesEpoch: external.externalFilesGeneration(),
      bindingEpoch: external.bindingRevision(videoId), revision: external.externalRevision(key),
      update: () => text
    });
    const ordinaryWrite = (key) => cache.write([{ key, update: () => text }], 430);
    await Promise.all([externalWrite("external-old"), ordinaryWrite("ordinary-touched")]);
    await cache.read(["ordinary-touched"]);
    const first = await cache.combinedUsage();

    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "metadata" && args[1] === "usage") {
        throw new DOMException("Injected failure", "InvalidStateError");
      }
      return originalPut.apply(this, args);
    };
    let rejected;
    try {
      rejected = !(await ordinaryWrite("ordinary-abort"));
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    const restored = await cache.combinedUsage();
    await ordinaryWrite("ordinary-new");
    const final = await cache.combinedUsage();
    const kept = [...(await cache.read(["ordinary-touched", "ordinary-new", "ordinary-abort"])).keys()];
    return { first, restored, final, rejected, kept };
  })()`
  );
  assert.ok(before.first.ordinaryBytes > 0 && before.first.externalBytes > 0);
  assert.deepEqual(before.restored, before.first);
  assert.equal(before.rejected, true);
  assert.equal(before.final.externalBytes, 0);
  assert.ok(before.final.ordinaryBytes <= 430);
  assert.deepEqual(before.kept, ["ordinary-touched", "ordinary-new"]);

  const restarted = await restartWorker();
  const after = await evaluate(
    restarted,
    `(async () => {
    const cache = YTT.TranslationCache;
    const usage = await cache.combinedUsage();
    const size = await cache.maintain(200);
    return { usage, size, offset: (await externalSubtitleStore.getBinding("capacity001")).offsetMs };
  })()`
  );
  assert.deepEqual(after.usage, before.final);
  assert.ok(after.size <= 200);
  assert.equal(after.offset, 840);
  console.log(
    "Shared translation cache: real IndexedDB transaction, rollback, cross-store LRU and restart passed"
  );
}
