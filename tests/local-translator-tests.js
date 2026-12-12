"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

globalThis.YTT = {};
for (const file of [
  "src/shared/messages.js",
  "src/shared/constants.js",
  "src/shared/utils.js",
  "src/shared/local-translation-protocol.js",
  "src/content/local-translator.js"
]) {
  vm.runInThisContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), { filename: file });
}

const {
  createEngine,
  canonicalLanguage,
  languageCandidates,
  isTranslatableMessage,
  heuristicLanguage
} = YTT.LocalTranslator;

// 1. 语言代码规范化与候选转换测试（zh-CN、zh-Hans、zh、zh-TW、zh-Hant）
assert.equal(canonicalLanguage("zh-CN"), "zh-CN");
assert.equal(canonicalLanguage("zh-Hans"), "zh-CN");
assert.equal(canonicalLanguage("zh"), "zh-CN");
assert.equal(canonicalLanguage("zh-TW"), "zh-TW");
assert.equal(canonicalLanguage("zh-Hant"), "zh-TW");
assert.equal(canonicalLanguage("ko-KR"), "ko");
assert.equal(canonicalLanguage("ja-JP"), "ja");
assert.equal(canonicalLanguage("en-US"), "en");

assert.deepEqual(languageCandidates("zh-CN"), ["zh-CN", "zh-Hans", "zh"]);
assert.deepEqual(languageCandidates("zh-Hans"), ["zh-CN", "zh-Hans", "zh"]);
assert.deepEqual(languageCandidates("zh"), ["zh-CN", "zh-Hans", "zh"]);
assert.deepEqual(languageCandidates("zh-TW"), ["zh-Hant"]);
assert.deepEqual(languageCandidates("zh-Hant"), ["zh-Hant"]);
assert.deepEqual(languageCandidates("ko"), ["ko"]);

for (const version of ["140.0.7339.80", "158.0.8127.108"]) {
  for (const [source, target, expected] of [
    ["ja", "zh-CN", ["en-ja", "en-zh"]],
    ["ko", "zh-Hans", ["en-ko", "en-zh"]],
    ["en", "ja", ["en-ja"]],
    ["de-DE", "zh", ["de-en", "en-zh"]],
    ["de", "ja", ["de-en", "en-ja"]],
    ["zh-CN", "ja", ["en-zh", "en-ja"]],
    ["zh-HK", "ja", ["en-zh-Hant", "en-ja"]],
    ["zh-Hant-TW", "ja", ["en-zh-Hant", "en-ja"]],
    ["de", "en", ["de-en"]],
    ["he", "iw", []],
    ["iw", "en", ["en-iw"]],
    ["ja", "ja", []]
  ]) {
    const deps = YTT.LocalTranslator.requiredPacks(source, target, version);
    assert.equal(deps.verified, true);
    assert.equal(deps.same, !expected.length);
    assert.deepEqual(
      deps.packs.map((pack) => pack.id),
      expected
    );
    assert.deepEqual(
      deps.packs.map((pack) => pack.native.replace(" - ", "-")),
      expected
    );
  }
  assert.equal(YTT.LocalTranslator.requiredPacks("und", "ja", version).verified, false);
  assert.equal(YTT.LocalTranslator.requiredPacks("xx", "ja", version).known, false);
}
assert.equal(YTT.LocalTranslator.requiredPacks("ko", "zh-CN", "157.0.0.0").verified, false);
assert.deepEqual(languageCandidates("iw"), ["he"]);

// 2. 消息过滤、短消息、纯表情、用户名与混合语言判断
assert.equal(isTranslatableMessage("", "User"), false);
assert.equal(isTranslatableMessage("   ", "User"), false);
assert.equal(isTranslatableMessage("😊🎉🔥", "User"), false);
assert.equal(isTranslatableMessage(":wilted_flower: :party_popper:", "User"), false);
assert.equal(isTranslatableMessage("@carpe-l4e", "carpe-l4e"), false);
assert.equal(isTranslatableMessage("carpe-l4e", "@carpe-l4e"), false);
assert.equal(isTranslatableMessage("ㅋㅋㅋ", "User"), false);
assert.equal(isTranslatableMessage("www", "User"), false);
assert.equal(isTranslatableMessage("888", "User"), false);
assert.equal(isTranslatableMessage("안녕하세요 오늘 방송 너무 재미있어요!", "User"), true);
assert.equal(isTranslatableMessage("こんにちは！", "User"), true);
assert.equal(isTranslatableMessage("Good stream :speaking_head:", "User"), true);

assert.equal(heuristicLanguage("안녕하세요"), "ko");
assert.equal(heuristicLanguage("ありがとう"), "ja");
assert.equal(heuristicLanguage("你好世界"), "zh-CN");

// 3. 完整的 create() -> 下载监控 -> translate() -> destroy() 生命周期与语言代码回退兼容测试
(async () => {
  const createdSessions = [];
  const destroyedSessions = [];
  let allowGesture = false;

  // 模拟某些版本仅接受 zh-Hans / zh-Hant 而在传入 zh-CN / zh-TW 时在 create() 抛错
  globalThis.Translator = function () {};
  globalThis.Translator.availability = async ({ sourceLanguage, targetLanguage }) => {
    if (sourceLanguage === "ko" && (targetLanguage === "zh-CN" || targetLanguage === "zh-Hans")) {
      return "downloadable";
    }
    if (sourceLanguage === "ja" && targetLanguage === "zh-Hans") {
      return "available";
    }
    if (sourceLanguage === "en" && targetLanguage === "zh-Hant") {
      return "available";
    }
    return "unavailable";
  };
  globalThis.Translator.create = async ({ sourceLanguage, targetLanguage, monitor }) => {
    const avail = await globalThis.Translator.availability({ sourceLanguage, targetLanguage });
    if (avail === "downloadable" && !allowGesture) {
      const err = new Error("Requires a user gesture when availability is downloadable");
      err.name = "NotAllowedError";
      throw err;
    }
    // 模拟 availability("ko->zh-CN") 虽返回 downloadable，但 create("ko->zh-CN") 失败，需回退到 "ko->zh-Hans"
    if (targetLanguage === "zh-CN") {
      throw new RangeError("zh-CN create rejected, fallback to zh-Hans expected");
    }
    const listeners = [];
    if (typeof monitor === "function") {
      monitor({
        addEventListener(type, fn) {
          if (type === "downloadprogress") {
            listeners.push(fn);
          }
        }
      });
    }
    for (const fn of listeners) {
      fn({ loaded: 50, total: 100 });
      fn({ loaded: 100, total: 100 });
    }
    const session = {
      sourceLanguage,
      targetLanguage,
      async translate(input) {
        return `[${sourceLanguage}->${targetLanguage}] ${input}`;
      },
      destroy() {
        destroyedSessions.push(`${sourceLanguage}->${targetLanguage}`);
      }
    };
    createdSessions.push(`${sourceLanguage}->${targetLanguage}`);
    return session;
  };

  globalThis.LanguageDetector = function () {};
  globalThis.LanguageDetector.availability = async () => "available";
  globalThis.LanguageDetector.create = async () => ({
    async detect(text) {
      if (/hello|good/i.test(text)) {
        return [{ detectedLanguage: "en", confidence: 0.92 }];
      }
      return [{ detectedLanguage: "und", confidence: 0.1 }];
    },
    destroy() {
      destroyedSessions.push("detector");
    }
  });

  const engine = createEngine();

  // (a) 无用户手势时，对需下载的韩语消息不触发 create() 下载，返回 NEEDS_DOWNLOAD
  const noGestureResult = await engine.translateText({
    text: "안녕하세요, 반갑습니다!",
    targetLanguage: "zh-CN",
    allowDownload: false
  });
  assert.equal(noGestureResult.ok, false);
  assert.equal(noGestureResult.code, "NEEDS_DOWNLOAD");
  assert.equal(noGestureResult.sourceLanguage, "ko");
  assert.deepEqual(createdSessions, []);

  // (b) 有用户手势（allowDownload: true）时，自动从 zh-CN 回退到 zh-Hans 完成下载、创建与翻译
  allowGesture = true;
  const progressEvents = [];
  const koResult = await engine.translateText({
    text: "안녕하세요, 반갑습니다!",
    targetLanguage: "zh-CN",
    allowDownload: true,
    onProgress(p) {
      progressEvents.push(p);
    }
  });
  assert.equal(koResult.ok, true);
  assert.equal(koResult.resolvedSource, "ko");
  assert.equal(koResult.resolvedTarget, "zh-Hans");
  assert.equal(koResult.translation, "[ko->zh-Hans] 안녕하세요, 반갑습니다!");
  assert.equal(progressEvents.length, 2);
  assert.equal(engine.activeTranslatorCount(), 1);

  // (c) 已缓存的 ko->zh-CN 会话在后续 allowDownload: false 消息流中可直接复用，不再重复 create()
  allowGesture = false;
  const koSecond = await engine.translateText({
    text: "오늘 방송 최고예요",
    targetLanguage: "zh-CN",
    allowDownload: false
  });
  assert.equal(koSecond.ok, true);
  assert.equal(koSecond.translation, "[ko->zh-Hans] 오늘 방송 최고예요");
  assert.deepEqual(createdSessions, ["ko->zh-Hans"]);

  // (d) en -> zh-TW 自动解析至 en -> zh-Hant
  const twResult = await engine.translateText({
    text: "Hello everyone in chat!",
    targetLanguage: "zh-TW",
    allowDownload: false
  });
  assert.equal(twResult.ok, true);
  assert.equal(twResult.resolvedSource, "en");
  assert.equal(twResult.resolvedTarget, "zh-Hant");
  assert.equal(twResult.translation, "[en->zh-Hant] Hello everyone in chat!");

  // (e) 相同语言直接跳过，不创建会话
  const sameLang = await engine.translateText({
    text: "大家晚上好！",
    targetLanguage: "zh-CN",
    allowDownload: false
  });
  assert.equal(sameLang.ok, false);
  assert.equal(sameLang.code, "SAME_LANGUAGE");

  // (f) destroy() 释放全部底层 Translator 与 LanguageDetector 实例
  engine.destroy();
  assert.equal(engine.activeTranslatorCount(), 0);
  assert.deepEqual(destroyedSessions, ["ko->zh-Hans", "en->zh-Hant", "detector"]);

  const general = createEngine({ maxTranslators: 1 });
  const controller = new AbortController();
  const translate = (text, sourceLanguage, targetLanguage, signal = controller.signal) =>
    general.translateGeneral({ text, sourceLanguage, targetLanguage, signal });

  assert.equal((await translate("☺ 123", null, "en")).outcome, "non-speech");
  assert.equal((await translate("Hello", "en", "en")).outcome, "same-language");
  assert.equal((await translate("AB", null, "en")).code, "SOURCE_UNDETERMINED");
  assert.equal((await translate("안녕하세요", "ko", "zh-CN")).status, "downloadable");
  assert.equal((await translate("Hello", "en", "tlh")).code, "LANGUAGE_PAIR_UNAVAILABLE");

  const result = await translate("Hello ⟦YST0⟧ 😊\n  #Travel", "en", "zh-TW");
  assert.equal(result.outcome, "translated");
  assert.equal(result.translation, "[en->zh-Hant] Hello ⟦YST0⟧ 😊\n  #Travel");
  controller.abort();
  await assert.rejects(translate("Hello", "en", "zh-TW"), { name: "AbortError" });
  const newSignal = new AbortController().signal;
  const createdCount = createdSessions.length;
  assert.equal((await translate("Hello", "en", "zh-TW", newSignal)).ok, true);
  assert.equal(createdSessions.length, createdCount);
  assert.equal((await translate("こんにちは", "ja", "zh-CN", newSignal)).ok, true);
  assert.equal(general.activeTranslatorCount(), 1);
  assert.equal(destroyedSessions.at(-1), "en->zh-Hant");
  general.destroy();
  assert.equal(general.activeTranslatorCount(), 0);

  // 4. 外部字幕多条代表性文本一次性源语言识别：跳过符号/短杂音，不强行设为固定语言，不可靠返回 SOURCE_UNDETERMINED
  const detectorCalls = [];
  globalThis.LanguageDetector.create = async () => ({
    async detect(text) {
      detectorCalls.push(text);
      if (/bonjour/i.test(text)) {
        return [{ detectedLanguage: "fr", confidence: 0.94 }];
      }
      if (/hello|good/i.test(text)) {
        return [{ detectedLanguage: "en", confidence: 0.92 }];
      }
      return [{ detectedLanguage: "und", confidence: 0.12 }];
    },
    destroy() {}
  });
  const repEngine = createEngine();
  const frDetect = await repEngine.detectRepresentativeLanguage(
    [
      { text: "1" },
      { text: "♪" },
      { text: "Oh" },
      { text: "Bonjour tout le monde" },
      { text: "Bienvenue dans cette video" }
    ],
    { targetLanguage: "zh-CN" }
  );
  assert.equal(frDetect.ok, true);
  assert.equal(frDetect.sourceLanguage, "fr");
  assert.equal(detectorCalls.length, 1);
  assert.ok(detectorCalls[0].includes("Bonjour tout le monde"));

  // 纯符号或无法可靠识别时不强行猜测为英语或其他固定语言
  const symbolFail = await repEngine.detectRepresentativeLanguage(
    [{ text: "♪ ♫" }, { text: "12345" }],
    { targetLanguage: "zh-CN" }
  );
  assert.equal(symbolFail.ok, false);
  assert.equal(symbolFail.code, "SOURCE_UNDETERMINED");

  const lowConfidence = await repEngine.detectRepresentativeLanguage(
    [{ text: "zzzz qqqq xxxx" }, { text: "mmmm pppp rrrr" }],
    { targetLanguage: "zh-CN" }
  );
  assert.equal(lowConfidence.ok, false);
  assert.equal(lowConfidence.code, "SOURCE_UNDETERMINED");

  globalThis.LanguageDetector.availability = async () => "unavailable";
  repEngine.destroy();
  const noDetector = await repEngine.detectRepresentativeLanguage(
    [{ text: "Bonjour tout le monde" }, { text: "Bienvenue" }],
    { targetLanguage: "zh-CN" }
  );
  assert.equal(noDetector.ok, false);
  assert.equal(noDetector.code, "DETECTOR_UNAVAILABLE");

  console.log(
    "Local translator language mapping, gesture boundary, fallback and lifecycle tests passed"
  );
})();
