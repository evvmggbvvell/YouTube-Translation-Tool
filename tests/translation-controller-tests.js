"use strict";

var assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  root = __dirname + "/../";
globalThis.YTT = {};
var sent = [];
globalThis.chrome = {
  runtime: {
    sendMessage: async function (message) {
      sent.push(message);
      if (message.type === "CACHE_GET") {
        return {
          ok: true,
          translations: {}
        };
      }
      if (message.type === "CACHE_MERGE") {
        return {
          ok: true,
          captionCached: Boolean(message.captionData)
        };
      }
      if (message.type === "TRANSLATE_SUBTITLE_BATCH") {
        return {
          ok: true,
          data: {
            translations: message.itemsToTranslate.map(function (item) {
              return {
                id: item.id,
                translatedText: "译文 " + item.id
              };
            })
          }
        };
      }
      return { ok: true };
    }
  }
};
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { onLine: true }
});
globalThis.window = {
  addEventListener: function () {},
  removeEventListener: function () {}
};
globalThis.document = {
  addEventListener: function () {},
  removeEventListener: function () {}
};
[
  "src/shared/constants.js",
  "src/shared/messages.js",
  "src/shared/utils.js",
  "src/shared/logger.js",
  "src/content/translation-controller.js"
].forEach(function (file) {
  vm.runInThisContext(fs.readFileSync(root + file, "utf8"), { filename: file });
});

function fakeVideo(time) {
  return {
    currentTime: time || 0,
    addEventListener: function () {},
    removeEventListener: function () {}
  };
}
function cues(count) {
  return Array.from({ length: count }, function (_, index) {
    return {
      id: "cue-" + String(index + 1).padStart(6, "0"),
      startMs: index * 1000,
      durationMs: 900,
      endMs: index * 1000 + 900,
      text: "source " + index,
      sourceIndex: index
    };
  });
}
function controller(options) {
  options = options || {};
  return new YTT.TranslationController({
    video: options.video || fakeVideo(),
    cues: options.cues || cues(200),
    sessionId: "session",
    videoId: "video01",
    generation: 1,
    modelId: options.modelId,
    sourceLanguage: options.sourceLanguage || "en",
    targetLanguage: options.targetLanguage,
    tokenSaving: options.tokenSaving !== false,
    playbackDemand: options.playbackDemand,
    trackKey: "track-en",
    trackFingerprint: "track-en",
    captionHash: "hash",
    onUpdate: options.onUpdate,
    isCurrent:
      options.isCurrent ||
      function () {
        return true;
      },
    isCaptionsEnabled: function () {
      return true;
    }
  });
}

(async function run() {
  var full = controller();
  full.started = true;
  var response = full.pretranslateAll();
  assert.strictEqual(response.ok, true);
  assert.strictEqual(response.remainingCount, 200);
  var fullBatch = full.buildNextBatch();
  assert.strictEqual(fullBatch[0].id, "cue-000001");
  assert.strictEqual(fullBatch.length, 15);

  var seekVideo = fakeVideo(120),
    saving = controller({ video: seekVideo });
  saving.started = true;
  saving.handleSeek();
  assert.strictEqual(saving.windowStartMs, 120000);
  assert.strictEqual(saving.windowEndMs, 210000);
  var seekBatch = saving.buildNextBatch();
  assert(seekBatch[0].startMs >= 115000);
  assert(
    seekBatch.every(function (cue) {
      return cue.startMs <= 210000;
    })
  );
  var rolling = controller({ video: fakeVideo(0) });
  rolling.started = true;
  rolling.planWindow(0, true);
  assert.strictEqual(rolling.windowEndMs, 90000);
  rolling.planWindow(59000, false);
  assert.strictEqual(rolling.windowEndMs, 90000);
  rolling.planWindow(60000, false);
  assert.strictEqual(rolling.windowEndMs, 150000);
  var middle = controller({
    video: fakeVideo(120),
    tokenSaving: false
  });
  assert.strictEqual(middle.buildNextBatch()[0].id, "cue-000116");
  middle.cues.slice(115).forEach(function (cue) {
    middle.cueStates.set(cue.id, YTT.CueTranslationState.COMPLETED);
  });
  assert.strictEqual(middle.buildNextBatch()[0].id, "cue-000001");
  middle.setTokenSaving(true);
  assert.strictEqual(middle.buildNextBatch().length, 0);
  middle.stop();
  assert.strictEqual(YTT.Utils.isSimplifiedChineseLanguage("zh-TW"), false);
  assert.strictEqual(YTT.Utils.isSimplifiedChineseLanguage("zh-Hant"), false);
  assert.strictEqual(YTT.Utils.isSimplifiedChineseLanguage("zh-CN"), true);
  assert.strictEqual(
    controller({ sourceLanguage: "zh-TW" }).translationMode,
    YTT.Constants.TRANSLATION_MODES.TRANSLATE
  );

  sent.length = 0;
  var offline = controller({ cues: cues(1) });
  offline.captionData = {
    videoId: "video01",
    sourceLanguage: "en",
    cues: offline.cues
  };
  navigator.onLine = false;
  await offline.start();
  navigator.onLine = true;
  assert.strictEqual(
    sent.filter(function (message) {
      return message.type === "TRANSLATE_SUBTITLE_BATCH";
    }).length,
    0
  );
  offline.stop();

  var current = true,
    stale = controller({
      cues: cues(1),
      tokenSaving: false,
      isCurrent: function () {
        return current;
      }
    }),
    originalSend = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = async function (message) {
    if (message.type === "TRANSLATE_SUBTITLE_BATCH") {
      current = false;
      return {
        ok: true,
        data: {
          translations: [
            {
              id: "cue-000001",
              translatedText: "不应写入"
            }
          ]
        }
      };
    }
    return originalSend(message);
  };
  stale.started = true;
  await stale.pumpQueue();
  assert.strictEqual(stale.translations.size, 0);
  chrome.runtime.sendMessage = originalSend;
  var parallel = controller({
      cues: cues(80),
      tokenSaving: false
    }),
    outstanding = [];
  chrome.runtime.sendMessage = function (message) {
    if (message.type === "TRANSLATE_SUBTITLE_BATCH") {
      return new Promise(function (resolve) {
        outstanding.push({
          message: message,
          resolve: resolve
        });
      });
    }
    return originalSend(message);
  };
  var parallelWork = parallel.pumpQueue();
  assert.strictEqual(outstanding.length, 3);
  assert.strictEqual(parallel.activeRequests.size, 3);
  assert.strictEqual(
    new Set(
      outstanding.flatMap(function (entry) {
        return entry.message.itemsToTranslate.map(function (item) {
          return item.id;
        });
      })
    ).size,
    45
  );
  outstanding.forEach(function (entry) {
    entry.resolve({
      ok: true,
      data: {
        translations: entry.message.itemsToTranslate.map(function (item) {
          return {
            id: item.id,
            translatedText: "译文 " + item.id
          };
        })
      }
    });
  });
  await parallelWork;
  parallel.stop();
  chrome.runtime.sendMessage = originalSend;
  var savingOutstanding = [],
    savingParallel = controller({
      cues: cues(80),
      tokenSaving: true
    });
  savingParallel.planWindow(0, true);
  chrome.runtime.sendMessage = function (message) {
    if (message.type === "TRANSLATE_SUBTITLE_BATCH") {
      return new Promise(function (resolve) {
        savingOutstanding.push({
          message: message,
          resolve: resolve
        });
      });
    }
    return originalSend(message);
  };
  var savingWork = savingParallel.pumpQueue();
  assert.strictEqual(savingOutstanding.length, 1);
  savingOutstanding[0].resolve({
    ok: true,
    data: {
      translations: savingOutstanding[0].message.itemsToTranslate.map(function (item) {
        return {
          id: item.id,
          translatedText: "译文 " + item.id
        };
      })
    }
  });
  await savingWork;
  savingParallel.stop();
  chrome.runtime.sendMessage = originalSend;
  var mismatched = controller({
    cues: cues(3),
    tokenSaving: true
  });
  mismatched.planWindow(0, true);
  chrome.runtime.sendMessage = async function (message) {
    return message.type === "TRANSLATE_SUBTITLE_BATCH"
      ? {
          ok: false,
          code: YTT.Messages.TRANSLATION_ID_MISMATCH
        }
      : originalSend(message);
  };
  await mismatched.pumpQueue();
  assert.deepStrictEqual(
    mismatched.retryBatches.map(function (batch) {
      return batch.map(function (cue) {
        return cue.id;
      });
    }),
    [["cue-000001"], ["cue-000002"], ["cue-000003"]]
  );
  mismatched.stop();
  chrome.runtime.sendMessage = originalSend;
  var noCoverage = controller({
    cues: cues(3),
    video: fakeVideo(1)
  });
  assert.strictEqual(noCoverage.coverageEnd(), 0);
  noCoverage.translations.set("cue-000002", "译文");
  noCoverage.translations.set("cue-000003", "译文");
  assert.strictEqual(noCoverage.coverageEnd(), 2900);
  var remote = controller({
    cues: cues(1600),
    video: fakeVideo(120),
    playbackDemand: false,
    tokenSaving: false
  });
  sent.length = 0;
  remote.setPanelCueIds(["cue-001081"]);
  remote.setPanelCueIds(["cue-001501", "cue-001501"]);
  await remote.pumpQueue();
  assert.deepStrictEqual(
    sent
      .filter((message) => message.type === "TRANSLATE_SUBTITLE_BATCH")
      .flatMap((message) => message.itemsToTranslate.map(({ id }) => id)),
    ["cue-001501"]
  );
  remote.setPanelCueIds([]);
  await remote.pumpQueue();
  assert.strictEqual(remote.getTranslation("cue-001501"), "译文 cue-001501");
  assert.strictEqual(remote.getTranslation("cue-001081"), null);
  assert.strictEqual(remote.buildNextBatch().length, 0);
  remote.setPanelCueIds(["cue-001502"]);
  remote.setPlaybackDemand(true);
  assert.strictEqual(remote.buildNextBatch()[0].id, "cue-000116");
  remote.setPlaybackDemand(false);
  assert.strictEqual(remote.buildNextBatch()[0].id, "cue-001502");
  remote.stop();
  var reading = controller({ cues: cues(1600), playbackDemand: false });
  var queued = [];
  chrome.runtime.sendMessage = function (message) {
    if (message.type === "TRANSLATE_SUBTITLE_BATCH") {
      return new Promise(function (resolve) {
        queued.push({ message, resolve });
      });
    }
    return originalSend(message);
  };
  reading.setPanelCueIds(["cue-001501"]);
  var panelWork = reading.pumpQueue();
  reading.setPlaybackDemand(true);
  var playerWork = reading.pumpQueue();
  assert.strictEqual(queued.length, 2);
  assert.strictEqual(queued[0].message.itemsToTranslate[0].id, "cue-001501");
  assert.strictEqual(queued[1].message.itemsToTranslate[0].id, "cue-000001");
  queued.forEach(({ message, resolve }) => {
    resolve({
      ok: true,
      data: {
        translations: message.itemsToTranslate.map(({ id }) => ({ id, translatedText: "译文" }))
      }
    });
  });
  await Promise.all([panelWork, playerWork]);
  assert.strictEqual(reading.getTranslation("cue-001501"), "译文");
  reading.stop();
  chrome.runtime.sendMessage = originalSend;
  sent.length = 0;
  var cancelled = controller({ cues: cues(1) });
  cancelled.started = true;
  cancelled.activeRequests.set("request-old", cancelled.cues);
  cancelled.stop();
  await new Promise(function (resolve) {
    setTimeout(resolve, 0);
  });
  assert(
    sent.some(function (message) {
      return (
        message.type === "CANCEL_TRANSLATION_REQUEST" &&
        message.requestId === "request-old" &&
        message.sessionId === "session"
      );
    })
  );
  for (const reason of ["seek", "stop"]) {
    const playing = controller({ cues: cues(200), tokenSaving: true });
    const pending = Promise.withResolvers();
    let request;
    playing.started = true;
    chrome.runtime.sendMessage = (message) => {
      if (message.type === "TRANSLATE_SUBTITLE_BATCH") {
        request = message;
        return pending.promise;
      }
      return originalSend(message);
    };
    sent.length = 0;
    const cue = playing.cues[0];
    const translating = playing.translateBatch([cue]);
    if (reason === "seek") {
      playing.video.currentTime = 120;
      playing.handleSeek();
    } else {
      playing.stop();
    }
    assert(
      sent.some(
        ({ type, requestId, sessionId }) =>
          type === "CANCEL_TRANSLATION_REQUEST" &&
          requestId === request.requestId &&
          sessionId === request.sessionId
      ),
      reason
    );
    pending.resolve({
      ok: true,
      data: { translations: [{ id: cue.id, translatedText: "不应写入" }] }
    });
    await translating;
    assert.equal(playing.translations.size, 0, reason);
    playing.stop();
  }
  chrome.runtime.sendMessage = originalSend;
  // Chrome 本地语言包下载中 -> 就绪自动恢复，以及停止清理和不可用状态反馈。
  {
    const realSetTimeout = global.setTimeout;
    const realClearTimeout = global.clearTimeout;
    const realLocalTranslator = global.YTT.LocalTranslator;
    try {
      let scheduledWatch = null;
      global.setTimeout = function (fn, delay) {
        if (delay === 2500) {
          scheduledWatch = fn;
          return 999999;
        }
        return realSetTimeout(fn, delay);
      };
      global.clearTimeout = function (id) {
        if (id === 999999) {
          scheduledWatch = null;
          return;
        }
        return realClearTimeout(id);
      };
      let availabilityStatus = "downloading";
      let availabilityChecks = 0;
      global.YTT.LocalTranslator = {
        checkPairAvailability: async function () {
          availabilityChecks += 1;
          return { status: availabilityStatus };
        }
      };
      const updates = [];
      let batchCalls = 0;
      chrome.runtime.sendMessage = async function (message) {
        if (message.type === "TRANSLATE_SUBTITLE_BATCH") {
          batchCalls += 1;
          if (batchCalls === 1) {
            return { ok: false, code: "LOCAL_LANGUAGE_PACK_DOWNLOADING" };
          }
          return {
            ok: true,
            data: {
              translations: message.itemsToTranslate.map(({ id }) => ({
                id,
                translatedText: "本地译文-" + id
              }))
            }
          };
        }
        return originalSend(message);
      };
      const localCtrl = controller({
        cues: cues(2),
        modelId: "chrome-local-translator",
        sourceLanguage: "ja",
        targetLanguage: "zh-CN",
        onUpdate: function (patch) {
          updates.push(patch);
        }
      });
      await localCtrl.start();
      await new Promise((r) => realSetTimeout(r, 20));
      assert.strictEqual(batchCalls, 1);
      assert.strictEqual(localCtrl.halted, true);
      assert.strictEqual(updates[updates.length - 1].code, "LOCAL_LANGUAGE_PACK_DOWNLOADING");
      assert.strictEqual(typeof scheduledWatch, "function");

      // 仍在下载中时不重复发翻译请求，继续等待。
      const firstWatch = scheduledWatch;
      scheduledWatch = null;
      await firstWatch();
      assert.strictEqual(availabilityChecks, 1);
      assert.strictEqual(batchCalls, 1);
      assert.strictEqual(typeof scheduledWatch, "function");

      // 语言包就绪后自动恢复并完成翻译。
      availabilityStatus = "available";
      const secondWatch = scheduledWatch;
      scheduledWatch = null;
      await secondWatch();
      await new Promise((r) => realSetTimeout(r, 30));
      assert.strictEqual(availabilityChecks, 2);
      assert.strictEqual(localCtrl.halted, false);
      assert.strictEqual(batchCalls, 2);
      assert.strictEqual(localCtrl.getTranslation("cue-000001"), "本地译文-cue-000001");
      assert.strictEqual(localCtrl.getTranslation("cue-000002"), "本地译文-cue-000002");
      localCtrl.stop();

      // 下载转为不可用时应停止等待并反馈 LOCAL_LANGUAGE_PAIR_UNAVAILABLE。
      batchCalls = 0;
      updates.length = 0;
      availabilityStatus = "unavailable";
      scheduledWatch = null;
      const unavailableCtrl = controller({
        cues: cues(1),
        modelId: "chrome-local-translator",
        sourceLanguage: "ja",
        targetLanguage: "zh-CN",
        onUpdate: function (patch) {
          updates.push(patch);
        }
      });
      await unavailableCtrl.start();
      await new Promise((r) => realSetTimeout(r, 20));
      assert.strictEqual(typeof scheduledWatch, "function");
      const watchFn = scheduledWatch;
      scheduledWatch = null;
      await watchFn();
      assert.strictEqual(scheduledWatch, null);
      assert.strictEqual(unavailableCtrl.halted, true);
      assert.strictEqual(updates[updates.length - 1].code, "LOCAL_LANGUAGE_PAIR_UNAVAILABLE");
      unavailableCtrl.stop();

      // stop() 清理挂起的语言包等待定时器。
      batchCalls = 0;
      scheduledWatch = null;
      const stoppedCtrl = controller({
        cues: cues(1),
        modelId: "chrome-local-translator",
        sourceLanguage: "ja",
        targetLanguage: "zh-CN"
      });
      await stoppedCtrl.start();
      await new Promise((r) => realSetTimeout(r, 20));
      assert.strictEqual(typeof scheduledWatch, "function");
      stoppedCtrl.stop();
      assert.strictEqual(scheduledWatch, null);
    } finally {
      global.setTimeout = realSetTimeout;
      global.clearTimeout = realClearTimeout;
      global.YTT.LocalTranslator = realLocalTranslator;
      chrome.runtime.sendMessage = originalSend;
    }
  }
  console.log("translation controller tests passed");
})().catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
