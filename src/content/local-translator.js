(function () {
  "use strict";

  globalThis.YTT = globalThis.YTT || {};

  const HANGUL_RE = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/u;
  const KANA_RE = /[\u3040-\u309f\u30a0-\u30ff\u31f0-\u31ff]/u;
  const HAN_RE = /\p{Script=Han}/u;
  const ARABIC_RE = /\p{Script=Arabic}/u;
  const CYRILLIC_RE = /\p{Script=Cyrillic}/u;
  const DEVANAGARI_RE = /\p{Script=Devanagari}/u;
  const LATIN_RE = /\p{Script=Latin}/u;
  const LETTER_RE = /\p{L}/gu;
  const URL_OR_MENTION_RE = /(?:https?:\/\/\S+|www\.\S+|@[\w.-]+)/giu;
  const EMOTE_SHORTCODE_RE = /:[a-z0-9_+-]{2,40}:/gi;
  const LAUGH_OR_NOISE_RE = /^(?:[wkㅋㅎㅠㅜㄷㅇhahelo!?.,~^0-9\s]+)$/iu;

  function translatorApi() {
    if (
      (typeof globalThis.Translator === "function" || typeof globalThis.Translator === "object") &&
      globalThis.Translator
    ) {
      return globalThis.Translator;
    }
    if (typeof globalThis.ai?.translator?.create === "function") {
      return globalThis.ai.translator;
    }
    return null;
  }

  function detectorApi() {
    if (
      (typeof globalThis.LanguageDetector === "function" ||
        typeof globalThis.LanguageDetector === "object") &&
      globalThis.LanguageDetector
    ) {
      return globalThis.LanguageDetector;
    }
    if (typeof globalThis.ai?.languageDetector?.create === "function") {
      return globalThis.ai.languageDetector;
    }
    return null;
  }

  function isSupported() {
    const api = translatorApi();
    return Boolean(
      api && typeof api.availability === "function" && typeof api.create === "function"
    );
  }

  function normalizeAvailability(raw) {
    const value = String(raw || "")
      .trim()
      .toLowerCase();
    if (value === "available" || value === "readily") {
      return "available";
    }
    if (value === "downloadable" || value === "after-download") {
      return "downloadable";
    }
    if (value === "downloading") {
      return "downloading";
    }
    return "unavailable";
  }

  function canonicalLanguage(code) {
    const normalized = YTT.Utils.normalizeLanguageCode(code);
    if (!normalized) {
      return "";
    }
    if (
      normalized === "zh" ||
      normalized === "zh-cn" ||
      normalized === "zh-hans" ||
      normalized === "zh-sg" ||
      normalized === "cmn-hans"
    ) {
      return "zh-CN";
    }
    if (
      normalized === "zh-tw" ||
      normalized === "zh-hant" ||
      normalized === "zh-hk" ||
      normalized === "zh-mo" ||
      normalized === "cmn-hant"
    ) {
      return "zh-TW";
    }
    if (normalized === "iw" || normalized.startsWith("iw-")) {
      return "he";
    }
    if (/^zh-hant-/.test(normalized)) {
      return "zh-TW";
    }
    if (/^zh-hans-/.test(normalized)) {
      return "zh-CN";
    }
    return normalized.split("-")[0];
  }

  function languageCandidates(code) {
    const canonical = canonicalLanguage(code);
    if (canonical === "zh-CN") {
      return ["zh-CN", "zh-Hans", "zh"];
    }
    if (canonical === "zh-TW") {
      // Chrome 158 将 zh-TW 最佳匹配到 zh，必须显式指定繁体脚本。
      return ["zh-Hant"];
    }
    if (canonical === "he") {
      return ["he"];
    }
    const raw = String(code || "").trim();
    const base = canonical || raw;
    return raw && raw !== base ? [raw, base] : [base];
  }

  // Chromium 140.0.7339.80 language_pack_util.h 与 158.0.8127.108 language_pack.h。
  // 配置顺序决定原生名称，不能根据翻译方向拼接。
  const components =
    "en-es en-ja ar-en bn-en de-en en-fr en-hi en-it en-ko en-nl en-pl en-pt en-ru en-th en-tr en-vi en-zh en-zh-Hant bg-en cs-en da-en el-en en-fi en-hr en-hu en-id en-iw en-lt en-no en-ro en-sk en-sl en-sv en-uk en-kn en-ta en-te en-mr"
      .split(" ")
      .map((id) => {
        const sides = id.startsWith("en-") ? ["en", id.slice(3)] : [id.slice(0, -3), "en"];
        return Object.freeze({ id, native: sides.join(" - "), first: sides[0], second: sides[1] });
      });
  const packByLanguage = new Map(
    components.map((pack) => [
      canonicalLanguage(pack.first === "en" ? pack.second : pack.first),
      pack
    ])
  );
  const languages = Object.freeze(["en", ...packByLanguage.keys()]);
  const verifiedVersions = ["158.0.8127.108", "140.0.7339.80"];
  async function resourceVersion() {
    try {
      const info = await globalThis.navigator?.userAgentData?.getHighEntropyValues([
        "fullVersionList"
      ]);
      const version = info?.fullVersionList?.find(
        (item) => item.brand === "Google Chrome"
      )?.version;
      return verifiedVersions.includes(version) ? version : null;
    } catch {
      return null;
    }
  }
  function requiredPacks(source, target, version) {
    const pair = [source, target].map(canonicalLanguage);
    const known = pair.every((value) => languages.includes(value));
    const same = known && pair[0] === pair[1];
    const verified = known && verifiedVersions.includes(version);
    return {
      same,
      known,
      verified,
      packs:
        !known || same
          ? []
          : pair.filter((code) => code !== "en").map((code) => packByLanguage.get(code))
    };
  }

  function stripNonSpeech(text) {
    return String(text || "")
      .replace(URL_OR_MENTION_RE, " ")
      .replace(EMOTE_SHORTCODE_RE, " ")
      .trim();
  }

  function heuristicLanguage(cleaned) {
    if (!cleaned) {
      return null;
    }
    if (HANGUL_RE.test(cleaned)) {
      return "ko";
    }
    if (KANA_RE.test(cleaned)) {
      return "ja";
    }
    if (ARABIC_RE.test(cleaned)) {
      return "ar";
    }
    if (CYRILLIC_RE.test(cleaned)) {
      return "ru";
    }
    if (DEVANAGARI_RE.test(cleaned)) {
      return "hi";
    }
    if (HAN_RE.test(cleaned)) {
      return "zh-CN";
    }
    return null;
  }

  function isTranslatableMessage(text, authorName) {
    const raw = String(text || "").trim();
    if (!raw) {
      return false;
    }
    const author = String(authorName || "")
      .trim()
      .replace(/^@/, "");
    let cleaned = stripNonSpeech(raw);
    if (author && cleaned.toLowerCase() === author.toLowerCase()) {
      return false;
    }
    const letters = cleaned.match(LETTER_RE);
    if (!letters || letters.length === 0) {
      return false;
    }
    // 过滤单字符或纯笑声符号（如 kkk、www、ㅋㅋㅋ、ㅎㅎㅎ、888），但保留至少 2 个汉字/日文/韩文的短词
    const hasCjk = HANGUL_RE.test(cleaned) || KANA_RE.test(cleaned) || HAN_RE.test(cleaned);
    if (!hasCjk && letters.length < 2) {
      return false;
    }
    if (LAUGH_OR_NOISE_RE.test(cleaned) && letters.length <= 4) {
      return false;
    }
    return true;
  }

  async function createInstance(api, options, signal) {
    if (!signal) {
      return api.create(options);
    }
    signal.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      return await api.create({ ...options, signal: controller.signal });
    } finally {
      // Chrome retains the creation signal for the entire life of the instance.
      signal.removeEventListener("abort", cancel);
    }
  }

  function createEngine({ maxTranslators = Infinity } = {}) {
    const translators = new Map();
    const pendingTranslators = new Map();
    let detector = null;
    let pendingDetector = null;
    let epoch = 0;

    async function checkPairAvailability(sourceLanguage, targetLanguage) {
      const api = translatorApi();
      if (!api || typeof api.availability !== "function") {
        return {
          status: "unavailable",
          resolvedSource: null,
          resolvedTarget: null,
          testedMatrix: {}
        };
      }
      const sourceCandidates = languageCandidates(sourceLanguage);
      const targetCandidates = languageCandidates(targetLanguage);
      const testedMatrix = {};
      let firstDownloadable = null;
      let firstDownloading = null;

      for (const src of sourceCandidates) {
        for (const tgt of targetCandidates) {
          if (!src || !tgt || src.toLowerCase() === tgt.toLowerCase()) {
            continue;
          }
          try {
            const raw = await api.availability({ sourceLanguage: src, targetLanguage: tgt });
            const status = normalizeAvailability(raw);
            testedMatrix[`${src}->${tgt}`] = status;
            if (status === "available") {
              return {
                status: "available",
                resolvedSource: src,
                resolvedTarget: tgt,
                testedMatrix
              };
            }
            if (status === "downloading" && !firstDownloading) {
              firstDownloading = {
                status: "downloading",
                resolvedSource: src,
                resolvedTarget: tgt
              };
            }
            if (status === "downloadable" && !firstDownloadable) {
              firstDownloadable = {
                status: "downloadable",
                resolvedSource: src,
                resolvedTarget: tgt
              };
            }
          } catch (error) {
            testedMatrix[`${src}->${tgt}`] = "error:" + (error?.name || "Error");
          }
        }
      }

      if (firstDownloading) {
        return { ...firstDownloading, testedMatrix };
      }
      if (firstDownloadable) {
        return { ...firstDownloadable, testedMatrix };
      }
      return {
        status: "unavailable",
        resolvedSource: null,
        resolvedTarget: null,
        testedMatrix
      };
    }

    async function checkDetectorAvailability() {
      const api = detectorApi();
      if (!api || typeof api.availability !== "function") {
        return "unavailable";
      }
      try {
        return normalizeAvailability(await api.availability());
      } catch {
        return "unavailable";
      }
    }

    async function ensureDetector({ allowDownload = false, onProgress, signal } = {}) {
      if (detector) {
        return { ok: true, detector };
      }
      const api = detectorApi();
      if (!api || typeof api.create !== "function") {
        return { ok: false, code: "DETECTOR_UNAVAILABLE" };
      }
      const currentEpoch = epoch;
      const status = await checkDetectorAvailability();
      signal?.throwIfAborted();
      if (currentEpoch !== epoch) {
        return { ok: false, code: "SESSION_DESTROYED" };
      }
      if (status === "unavailable") {
        return { ok: false, code: "DETECTOR_UNAVAILABLE" };
      }
      if ((status === "downloadable" || status === "downloading") && !allowDownload) {
        return { ok: false, code: "NEEDS_DOWNLOAD", status };
      }
      if (detector) {
        return { ok: true, detector };
      }
      if (pendingDetector) {
        return pendingDetector;
      }
      const task = Promise.resolve().then(async () => {
        try {
          signal?.throwIfAborted();
          const instance = await createInstance(
            api,
            {
              monitor(m) {
                if (typeof m?.addEventListener === "function" && typeof onProgress === "function") {
                  m.addEventListener("downloadprogress", (event) => {
                    onProgress({
                      kind: "detector",
                      loaded: Number(event?.loaded),
                      total: Number(event?.total)
                    });
                  });
                }
              }
            },
            signal
          );
          if (currentEpoch !== epoch || signal?.aborted) {
            instance?.destroy?.();
            return { ok: false, code: "SESSION_DESTROYED" };
          }
          detector = instance;
          return { ok: true, detector: instance };
        } catch (error) {
          return {
            ok: false,
            code: error?.name === "NotAllowedError" ? "USER_GESTURE_REQUIRED" : "DOWNLOAD_FAILED",
            reason: error?.message || String(error)
          };
        } finally {
          if (pendingDetector === task) {
            pendingDetector = null;
          }
        }
      });
      pendingDetector = task;
      return task;
    }

    async function detectLanguage(text, targetLanguage) {
      const cleaned = stripNonSpeech(text);
      const scriptGuess = heuristicLanguage(cleaned);
      // 韩文或日文假名直接命中对应语种，避免短消息被识别器误判为低置信度其他语种
      if (scriptGuess === "ko" || scriptGuess === "ja" || scriptGuess === "ar") {
        return scriptGuess;
      }
      const detResult = await ensureDetector({ allowDownload: false });
      if (detResult.ok && detResult.detector) {
        try {
          const predictions = await detResult.detector.detect(cleaned);
          if (Array.isArray(predictions) && predictions.length > 0) {
            const top = predictions[0];
            const topLang = canonicalLanguage(top?.detectedLanguage);
            const confidence = Number(top?.confidence ?? 0);
            if (topLang && topLang !== "und" && confidence >= 0.45) {
              return topLang;
            }
            if (scriptGuess) {
              return scriptGuess;
            }
            if (topLang && topLang !== "und" && confidence >= 0.25) {
              return topLang;
            }
          }
        } catch {
          // 回退到字符脚本特征
        }
      }
      if (scriptGuess) {
        return scriptGuess;
      }
      if (LATIN_RE.test(cleaned)) {
        return canonicalLanguage(targetLanguage) === "en" ? null : "en";
      }
      return null;
    }

    function buildRepresentativeSample(cues) {
      if (!Array.isArray(cues) || !cues.length) {
        return "";
      }
      const speechLines = [];
      const letterLines = [];
      for (const cue of cues) {
        const cleaned = stripNonSpeech(cue?.text || "")
          .replace(/\s+/g, " ")
          .trim();
        if (!cleaned || !/\p{L}/u.test(cleaned)) {
          continue;
        }
        letterLines.push(cleaned);
        if (isTranslatableMessage(cleaned)) {
          speechLines.push(cleaned);
        }
      }
      const candidates = speechLines.length > 0 ? speechLines : letterLines;
      if (!candidates.length) {
        return "";
      }
      const longer = candidates.filter((text) => text.length >= 6);
      const pool = longer.length >= 2 ? longer : candidates;
      const maxSamples = 24;
      const selected = [];
      if (pool.length <= maxSamples) {
        selected.push(...pool);
      } else {
        for (let i = 0; i < maxSamples; i++) {
          const idx = Math.floor((i * (pool.length - 1)) / (maxSamples - 1));
          selected.push(pool[idx]);
        }
      }
      return selected.join("\n").slice(0, 1600).trim();
    }

    /**
     * 对多条代表性字幕文本执行单次源语言识别，避免按单条短句或纯符号反复触发检测。
     */
    async function detectRepresentativeLanguage(
      cues,
      { targetLanguage = "zh-CN", allowDownload = false, signal } = {}
    ) {
      signal?.throwIfAborted?.();
      if (!isSupported()) {
        return { ok: false, code: "API_UNAVAILABLE" };
      }
      const currentEpoch = epoch;
      const sample = buildRepresentativeSample(cues);
      if (!sample || !/\p{L}/u.test(sample)) {
        return { ok: false, code: "SOURCE_UNDETERMINED" };
      }
      const detResult = await ensureDetector({ allowDownload, signal });
      signal?.throwIfAborted?.();
      if (currentEpoch !== epoch) {
        return { ok: false, code: "SESSION_DESTROYED" };
      }
      if (!detResult.ok || !detResult.detector) {
        return detResult.ok === false ? detResult : { ok: false, code: "DETECTOR_UNAVAILABLE" };
      }
      let predictions = [];
      try {
        predictions = (await detResult.detector.detect(sample, { signal })) || [];
      } catch (error) {
        if (signal?.aborted || error?.name === "AbortError") {
          return { ok: false, code: "SESSION_DESTROYED" };
        }
        return { ok: false, code: "SOURCE_UNDETERMINED" };
      }
      signal?.throwIfAborted?.();
      if (currentEpoch !== epoch) {
        return { ok: false, code: "SESSION_DESTROYED" };
      }
      const top = Array.isArray(predictions) ? predictions[0] : null;
      const detected = canonicalLanguage(top?.detectedLanguage);
      const confidence = Number(top?.confidence ?? 0);
      if (detected && detected !== "und" && confidence >= 0.55) {
        return { ok: true, sourceLanguage: detected, confidence };
      }
      const target = canonicalLanguage(targetLanguage);
      // 仅对独占字符脚本且非目标语种（韩文/日文假名）做确定性回退；不将拉丁或未知文本强行设为固定语言。
      if (target !== "ko" && HANGUL_RE.test(sample) && !KANA_RE.test(sample) && !HAN_RE.test(sample)) {
        return { ok: true, sourceLanguage: "ko", confidence };
      }
      if (target !== "ja" && KANA_RE.test(sample) && !HANGUL_RE.test(sample)) {
        return { ok: true, sourceLanguage: "ja", confidence };
      }
      return { ok: false, code: "SOURCE_UNDETERMINED" };
    }

    async function ensureTranslator(
      sourceLanguage,
      targetLanguage,
      { allowDownload = false, onProgress, signal } = {}
    ) {
      const canonicalSource = canonicalLanguage(sourceLanguage);
      const canonicalTarget = canonicalLanguage(targetLanguage);
      if (!canonicalSource || !canonicalTarget) {
        return { ok: false, code: "INVALID_LANGUAGE_PAIR" };
      }
      if (
        canonicalSource === canonicalTarget ||
        YTT.Utils.sourceMatchesTarget(canonicalSource, canonicalTarget)
      ) {
        return { ok: false, code: "SAME_LANGUAGE" };
      }
      const pairKey = `${canonicalSource}->${canonicalTarget}`;
      const existing = translators.get(pairKey);
      if (existing) {
        translators.delete(pairKey);
        translators.set(pairKey, existing);
        return {
          ok: true,
          translator: existing.instance,
          resolvedSource: existing.resolvedSource,
          resolvedTarget: existing.resolvedTarget
        };
      }

      const currentEpoch = epoch;
      const availability = await checkPairAvailability(canonicalSource, canonicalTarget);
      signal?.throwIfAborted();
      if (currentEpoch !== epoch) {
        return { ok: false, code: "SESSION_DESTROYED" };
      }
      if (translators.has(pairKey)) {
        return ensureTranslator(canonicalSource, canonicalTarget);
      }
      if (availability.status === "unavailable") {
        return {
          ok: false,
          code: "LANGUAGE_PAIR_UNAVAILABLE",
          sourceLanguage: canonicalSource,
          targetLanguage: canonicalTarget,
          testedMatrix: availability.testedMatrix
        };
      }
      if (
        (availability.status === "downloadable" || availability.status === "downloading") &&
        !allowDownload
      ) {
        return {
          ok: false,
          code: "NEEDS_DOWNLOAD",
          status: availability.status,
          sourceLanguage: canonicalSource,
          targetLanguage: canonicalTarget,
          resolvedSource: availability.resolvedSource,
          resolvedTarget: availability.resolvedTarget
        };
      }

      if (pendingTranslators.has(pairKey)) {
        return pendingTranslators.get(pairKey);
      }

      const api = translatorApi();
      const sourceCandidates = languageCandidates(canonicalSource);
      const targetCandidates = languageCandidates(canonicalTarget);
      // 优先尝试 availability 命中的具体代码对，再依次回退其他候选代码
      const candidatePairs = [];
      if (availability.resolvedSource && availability.resolvedTarget) {
        candidatePairs.push([availability.resolvedSource, availability.resolvedTarget]);
      }
      for (const src of sourceCandidates) {
        for (const tgt of targetCandidates) {
          if (
            !candidatePairs.some(([s, t]) => s === src && t === tgt) &&
            availability.testedMatrix[`${src}->${tgt}`] !== "unavailable"
          ) {
            candidatePairs.push([src, tgt]);
          }
        }
      }

      const task = Promise.resolve().then(async () => {
        let lastError = null;
        try {
          for (const [src, tgt] of candidatePairs) {
            try {
              signal?.throwIfAborted();
              const instance = await createInstance(
                api,
                {
                  sourceLanguage: src,
                  targetLanguage: tgt,
                  monitor(m) {
                    if (
                      typeof m?.addEventListener === "function" &&
                      typeof onProgress === "function"
                    ) {
                      m.addEventListener("downloadprogress", (event) => {
                        onProgress({
                          kind: "translator",
                          sourceLanguage: canonicalSource,
                          targetLanguage: canonicalTarget,
                          resolvedSource: src,
                          resolvedTarget: tgt,
                          loaded: Number(event?.loaded),
                          total: Number(event?.total)
                        });
                      });
                    }
                  }
                },
                signal
              );
              if (currentEpoch !== epoch || signal?.aborted) {
                instance?.destroy?.();
                return { ok: false, code: "SESSION_DESTROYED" };
              }
              if (translators.size >= maxTranslators) {
                const oldest = translators.keys().next().value;
                const retired = translators.get(oldest);
                translators.delete(oldest);
                try {
                  retired.instance.destroy?.();
                } catch {
                  // 释放失败不影响新实例。
                }
              }
              translators.set(pairKey, {
                instance,
                resolvedSource: src,
                resolvedTarget: tgt
              });
              return {
                ok: true,
                translator: instance,
                resolvedSource: src,
                resolvedTarget: tgt,
                testedMatrix: availability.testedMatrix
              };
            } catch (error) {
              lastError = error;
              if (error?.name === "NotAllowedError" || signal?.aborted) {
                break;
              }
            }
          }
          return {
            ok: false,
            code:
              lastError?.name === "NotAllowedError" ? "USER_GESTURE_REQUIRED" : "DOWNLOAD_FAILED",
            sourceLanguage: canonicalSource,
            targetLanguage: canonicalTarget,
            reason: lastError?.message || String(lastError || "Translator create failed")
          };
        } finally {
          if (pendingTranslators.get(pairKey) === task) {
            pendingTranslators.delete(pairKey);
          }
        }
      });
      pendingTranslators.set(pairKey, task);
      return task;
    }

    async function translateText({
      text,
      authorName = "",
      sourceLanguage = null,
      targetLanguage = "zh-CN",
      allowDownload = false,
      onProgress
    } = {}) {
      if (!isSupported()) {
        return { ok: false, code: "API_UNAVAILABLE" };
      }
      if (!isTranslatableMessage(text, authorName)) {
        return { ok: false, code: "SKIPPED_NON_SPEECH" };
      }
      const currentEpoch = epoch;
      const canonicalTarget = canonicalLanguage(targetLanguage);
      const detectedSource = sourceLanguage
        ? canonicalLanguage(sourceLanguage)
        : await detectLanguage(text, canonicalTarget);
      if (currentEpoch !== epoch) {
        return { ok: false, code: "SESSION_DESTROYED" };
      }
      if (!detectedSource) {
        return { ok: false, code: "SOURCE_UNDETERMINED" };
      }
      if (
        detectedSource === canonicalTarget ||
        YTT.Utils.sourceMatchesTarget(detectedSource, canonicalTarget)
      ) {
        return { ok: false, code: "SAME_LANGUAGE", sourceLanguage: detectedSource };
      }
      // 若源语言是中文且目标语言也是简中，且不包含日韩假名/谚文，直接跳过
      if (
        canonicalTarget === "zh-CN" &&
        detectedSource === "zh-CN" &&
        !KANA_RE.test(text) &&
        !HANGUL_RE.test(text)
      ) {
        return { ok: false, code: "SAME_LANGUAGE", sourceLanguage: detectedSource };
      }

      const session = await ensureTranslator(detectedSource, canonicalTarget, {
        allowDownload,
        onProgress
      });
      if (!session.ok) {
        return session;
      }
      try {
        const translated = await session.translator.translate(String(text));
        if (currentEpoch !== epoch) {
          return { ok: false, code: "SESSION_DESTROYED" };
        }
        const normalized = String(translated || "").trim();
        if (!normalized) {
          return { ok: false, code: "EMPTY_TRANSLATION", sourceLanguage: detectedSource };
        }
        return {
          ok: true,
          translation: normalized,
          sourceLanguage: detectedSource,
          targetLanguage: canonicalTarget,
          resolvedSource: session.resolvedSource,
          resolvedTarget: session.resolvedTarget
        };
      } catch (error) {
        return {
          ok: false,
          code: "TRANSLATE_FAILED",
          sourceLanguage: detectedSource,
          targetLanguage: canonicalTarget,
          reason: error?.message || String(error)
        };
      }
    }

    async function translateGeneral({
      text,
      sourceLanguage,
      targetLanguage,
      allowDownload,
      signal
    }) {
      signal.throwIfAborted();
      if (!isSupported()) {
        return { ok: false, code: "API_UNAVAILABLE" };
      }
      // Keep protected spans out of the translator input, including the line separators.
      const spans = YTT.LocalTranslationProtocol.splitText(text);
      if (spans.length > 257) {
        return { ok: false, code: "INPUT_LIMIT" };
      }
      const speech = spans
        .filter((_, index) => index % 2 === 0)
        .join(" ")
        .trim();
      if (!/\p{L}/u.test(speech)) {
        return { ok: true, outcome: "non-speech", translation: text };
      }
      const options = { allowDownload, signal };
      const target = canonicalLanguage(targetLanguage);
      const nonLatinTarget = ["zh-CN", "zh-TW", "ja", "ko", "ar", "ru", "hi", "th"].includes(
        target
      );
      function strongScriptLanguage(sample) {
        if (target !== "ko" && HANGUL_RE.test(sample)) {
          return "ko";
        }
        if (target !== "ja" && KANA_RE.test(sample)) {
          return "ja";
        }
        if (target !== "ar" && ARABIC_RE.test(sample)) {
          return "ar";
        }
        if (target !== "ru" && CYRILLIC_RE.test(sample)) {
          return "ru";
        }
        if (target !== "hi" && DEVANAGARI_RE.test(sample)) {
          return "hi";
        }
        return null;
      }
      function scriptFallback(sample) {
        const strong = strongScriptLanguage(sample);
        if (strong) {
          return strong;
        }
        if (nonLatinTarget) {
          if (YTT.Utils?.hasForeignLatinProse) {
            return YTT.Utils.hasForeignLatinProse(sample, target) ? "en" : null;
          }
          const latinWords = sample.match(/[A-Za-z]{2,}/g) || [];
          if (
            latinWords.length >= 2 ||
            (latinWords.length === 1 && latinWords[0].length >= 4 && !HAN_RE.test(sample))
          ) {
            return "en";
          }
        }
        return null;
      }
      const hint = canonicalLanguage(sourceLanguage);
      let source = hint;
      let detectorModel;
      async function reliableSource(sample) {
        const strong = strongScriptLanguage(sample);
        if (strong) {
          return strong;
        }
        if (!detectorModel) {
          return scriptFallback(sample);
        }
        const [top] = (await detectorModel.detect(sample, { signal })) || [];
        const detected = canonicalLanguage(top?.detectedLanguage);
        if (detected && detected !== "und" && top.confidence >= 0.55) {
          if (detected === target) {
            // 混合语言片段被整句判为目标语言时，若含明显非目标语言脚本或外语词，回退到外语源语种。
            const fallback = scriptFallback(sample);
            if (fallback) {
              return fallback;
            }
          }
          return detected;
        }
        return scriptFallback(sample);
      }
      if (!hint || hint === "und") {
        const strong = strongScriptLanguage(speech);
        if (strong && !/[\r\n]/.test(text)) {
          source = strong;
        } else {
          const model = await ensureDetector(options);
          signal.throwIfAborted();
          if (!model.ok) {
            if (strong) {
              source = strong;
            } else {
              return model;
            }
          } else {
            detectorModel = model.detector;
            source = await reliableSource(speech);
          }
        }
      }
      let translated = false;
      let detectionBudget = detectorModel && /[\r\n]/.test(text) ? 12 : 0;
      for (let index = 0; index < spans.length; index += 2) {
        const original = spans[index];
        if (!/\p{L}/u.test(original)) {
          continue;
        }
        const fragment = original.trim();
        let fragmentSource = source;
        if (detectionBudget > 0 && fragment.length >= 20) {
          detectionBudget--;
          fragmentSource = (await reliableSource(fragment)) || source;
        }
        signal.throwIfAborted();
        if (!fragmentSource) {
          return { ok: false, code: "SOURCE_UNDETERMINED" };
        }
        if (fragmentSource === target) {
          const fallback = scriptFallback(fragment);
          if (!fallback) {
            continue;
          }
          fragmentSource = fallback;
        }
        const session = await ensureTranslator(fragmentSource, target, options);
        signal.throwIfAborted();
        if (!session.ok) {
          return session;
        }
        const output = await session.translator.translate(fragment, { signal });
        signal.throwIfAborted();
        if (typeof output !== "string" || !output.trim() || /[\r\n]/.test(output)) {
          return { ok: false, code: "INVALID_TRANSLATION" };
        }
        const trimmedOutput = output.trim();
        if (trimmedOutput !== fragment) {
          translated = true;
        }
        const leading = original.match(/^\s*/u)[0];
        const trailing = original.match(/\s*$/u)[0];
        spans[index] = leading + trimmedOutput + trailing;
      }
      const finalText = spans.join("");
      return {
        ok: true,
        outcome: translated && finalText !== text ? "translated" : "same-language",
        translation: finalText
      };
    }

    function destroy() {
      epoch++;
      pendingTranslators.clear();
      pendingDetector = null;
      for (const { instance } of translators.values()) {
        try {
          instance?.destroy?.();
        } catch {
          // 忽略底层销毁异常
        }
      }
      translators.clear();
      if (detector) {
        try {
          detector.destroy?.();
        } catch {
          // 忽略底层销毁异常
        }
        detector = null;
      }
    }

    return Object.freeze({
      isSupported,
      checkPairAvailability,
      checkDetectorAvailability,
      ensureDetector,
      ensureTranslator,
      detectLanguage,
      detectRepresentativeLanguage,
      translateText,
      translateGeneral,
      destroy,
      activeTranslatorCount() {
        return translators.size;
      }
    });
  }

  const defaultEngine = createEngine();

  YTT.LocalTranslator = Object.freeze({
    ...defaultEngine,
    createEngine,
    canonicalLanguage,
    languageCandidates,
    languages,
    requiredPacks,
    resourceVersion,
    normalizeAvailability,
    isTranslatableMessage,
    heuristicLanguage
  });
})();
