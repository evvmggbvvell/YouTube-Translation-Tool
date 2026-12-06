"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

for (const file of [
  "src/shared/constants.js",
  "src/shared/messages.js",
  "src/shared/utils.js",
  "src/shared/local-translation-protocol.js",
  "src/background/shared-translation-requests.js",
  "src/background/translation-engines.js",
  "src/background/title-translation.js",
  "src/content/local-translator.js"
]) {
  vm.runInThisContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), { filename: file });
}

const ILLIT_SAMPLE =
  "ILLIT (아일릿) 축하공연 〈♬ 체포하겠어〉 【제47회 청룡영화상 시상식】 | KBS 261125 방송";

const REGRESSION_SAMPLES = [
  {
    id: "title-0",
    videoId: "vid00000001",
    text: ILLIT_SAMPLE,
    status: "translated",
    translation: "ILLIT (아일릿) 祝贺演出 〈♬ 逮捕你〉 【第47届青龙电影奖颁奖礼】 | KBS 261125 播出"
  },
  {
    id: "title-1",
    videoId: "vid00000002",
    text: "RESCENE (리센느) 'Deja Vu' 헝가리 60인조 오케스트라 ver. (Budapest Scoring 실황)",
    status: "translated",
    translation: "RESCENE (리센느) 'Deja Vu' 匈牙利60人交响乐团版（Budapest Scoring 实况）"
  },
  {
    id: "title-2",
    videoId: "vid00000003",
    text: "RESCENE (리센느) 'Love Attack' 오케스트라 ver.",
    status: "translated",
    translation: "RESCENE (리센느) 'Love Attack' 管弦乐版"
  },
  {
    id: "title-3",
    videoId: "vid00000004",
    text: "BIGBANG 'GiiiRIP' Orchestra ver.",
    status: "translated",
    translation: "BIGBANG 'GiiiRIP' 管弦乐版"
  },
  {
    id: "title-4",
    videoId: "vid00000005",
    text: "[Playlist] 르세라핌 재즈 플레이리스트 🎷 | LE SSERAFIM Jazz Playlist | 재즈 플리",
    status: "translated",
    translation: "[歌单] LE SSERAFIM 爵士乐播放列表 🎷 | 爵士歌单"
  },
  {
    id: "title-5",
    videoId: "vid00000006",
    text: "백화점 한복판에 펼쳐지는 엔믹스의 역대급 플래시몹 [플래시온 : 엔믹스 EP.2] | JAYKEEOUT",
    status: "translated",
    translation: "百货商店中央展开的 NMIXX 史诗级快闪 [Flash On : NMIXX EP.2] | JAYKEEOUT"
  },
  {
    id: "title-6",
    videoId: "vid00000007",
    text: "YENA (최예나) 'さくらんぼ' Live Performance",
    status: "translated",
    translation: "YENA (최예나) 'さくらんぼ' 现场演唱"
  },
  {
    id: "title-7",
    videoId: "vid00000008",
    text: "IVE 아이브 2026 MAMA PERFORMANCE REHEARSAL",
    status: "translated",
    translation: "IVE 2026 MAMA 舞台彩排"
  },
  {
    id: "title-8",
    videoId: "vid00000009",
    text: "KISS OF LIFE 'Greedy' Official Music Video",
    status: "translated",
    translation: "KISS OF LIFE 'Greedy' 官方音乐录影带"
  },
  {
    id: "title-9",
    videoId: "vid00000010",
    text: "2026 Winter Travel Guide",
    status: "translated",
    translation: "2026 冬季旅行指南"
  },
  {
    id: "title-10",
    videoId: "vid00000011",
    text: "年度最佳 Keyboard Review",
    status: "translated",
    translation: "年度最佳键盘评测"
  },
  {
    id: "title-11",
    videoId: "vid00000012",
    text: "繁體中文標題",
    status: "translated",
    translation: "繁体中文标题"
  }
];

const UNCHANGED_SAMPLES = [
  {
    id: "title-0",
    videoId: "vid00000013",
    text: "GTA背后的千亿豪赌",
    status: "unchanged",
    translation: "GTA背后的千亿豪赌"
  },
  {
    id: "title-1",
    videoId: "vid00000014",
    text: "iPhone 17 Pro Max",
    status: "unchanged",
    translation: "iPhone 17 Pro Max"
  }
];

function createMemoryCache() {
  const store = new Map();
  let gen = 1;
  return {
    store,
    clear() {
      store.clear();
      gen++;
    },
    api: {
      async settings() {
        return { enabled: true, title: true, maxBytes: 1024 * 1024 };
      },
      generation() {
        return gen;
      },
      async read(keys) {
        const result = new Map();
        for (const key of keys) {
          if (store.has(key)) {
            result.set(key, store.get(key));
          }
        }
        return result;
      },
      async write(records, _maxBytes, expectedGeneration) {
        if (expectedGeneration !== gen) {
          return false;
        }
        for (const { key, update } of records) {
          store.set(key, update(store.get(key)));
        }
        return true;
      }
    }
  };
}

function createTitleHandlerHarness(rawModelResponder, modelId = YTT.Constants.DEEPSEEK_MODEL_ID) {
  const memCache = createMemoryCache();
  YTT.TranslationCache = memCache.api;
  const isTranslation = (value) => typeof value === "string" && Boolean(value.trim());
  const coordinator = YTT.SharedTranslationRequests.createCoordinator({ isTranslation });
  const calls = [];
  const handlers = YTT.TitleTranslation.createHandlers({
    hasOnlyFields(object, allowed) {
      return (
        Boolean(object) &&
        typeof object === "object" &&
        Object.keys(object).every((key) => allowed.includes(key))
      );
    },
    validTranslationText(text, max) {
      return typeof text === "string" && Boolean(text.trim()) && text.length <= max;
    },
    cacheIdentity(value) {
      return typeof value === "string" && /^[\w.-]{1,160}$/.test(value) ? value : "";
    },
    async getSettings() {
      return {
        modelId,
        targetLanguage: "zh-CN"
      };
    },
    isTranslation,
    shareTranslations: coordinator.shareTranslations,
    async apiAttempt(settings, message, strict, signal, prompt, _tabId, validate) {
      calls.push({
        settings,
        items: message.itemsToTranslate,
        prompt,
        hasValidator: Boolean(validate)
      });
      const raw = await rawModelResponder(message.itemsToTranslate, {
        settings,
        strict,
        signal,
        prompt
      });
      if (!raw || raw.ok === false) {
        return raw || { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_FAILED };
      }
      if (validate) {
        return validate(raw, message.itemsToTranslate, "stop");
      }
      return {
        ok: true,
        data: { translations: YTT.TitleTranslation.validateResults(raw, message.itemsToTranslate) },
        finishReason: "stop"
      };
    }
  });
  return { handlers, memCache, calls };
}

test("DeepSeek path skips same-language titles and submits all other eligible titles in one combined request", async () => {
  assert.equal(YTT.TitleTranslation.needsTranslationWhenUnchanged, undefined);
  assert.equal(YTT.TitleTranslation.classifyResult, undefined);
  assert.equal(typeof YTT.TitleTranslation.validateVideoTitleResults, "function");
  assert.equal(typeof YTT.TitleTranslation.detectTitleAnomaly, "function");

  const { handlers, memCache, calls } = createTitleHandlerHarness(async (items) => {
    const byText = new Map(
      [...REGRESSION_SAMPLES, ...UNCHANGED_SAMPLES].map((sample) => [sample.text, sample])
    );
    return {
      translations: items.map(({ id, text }) => {
        const sample = byText.get(text);
        return {
          id,
          translation: sample.translation
        };
      })
    };
  });

  // 批次 1：12 条涵盖韩/日/英/混合语言/繁体的真实样本，全部在单次请求内完成判断与翻译
  const batch1 = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: REGRESSION_SAMPLES.map(({ id, text, videoId }) => ({ id, text, videoId }))
    },
    false
  );
  assert.equal(batch1.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].hasValidator, true);
  assert.equal(calls[0].items.length, 12);
  assert.match(calls[0].prompt, /你是一名专业的 YouTube 视频标题翻译器/);
  assert.match(
    calls[0].prompt,
    /仅返回规定的 JSON 格式，不输出解释、判断过程、语言识别结果或翻译状态/
  );
  assert.match(
    calls[0].prompt,
    /\{"translations":\[\{"id":"输入ID","translation":"最终标题文本"\}\]\}/
  );
  assert.equal(batch1.data.translations.length, 12);
  assert.deepEqual(batch1.cachedIds, []);
  assert.equal(batch1.unchangedIds, undefined);
  assert.equal(batch1.invalidIds, undefined);
  assert.equal(memCache.store.size, 12);

  // 批次 2：同语言中文及纯品牌型号直接跳过模型请求，返回 unchanged 且不写入有效译文缓存
  const batch2 = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: UNCHANGED_SAMPLES.map(({ id, text, videoId }) => ({ id, text, videoId }))
    },
    false
  );
  assert.equal(batch2.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(batch2.unchangedIds, ["title-0", "title-1"]);
  assert.deepEqual(batch2.cachedIds, []);
  assert.equal(batch2.invalidIds, undefined);
  // unchanged 不写入有效译文持久缓存
  assert.equal(memCache.store.size, 12);

  // 再次查询已翻译条目命中有效缓存，零新增模型请求
  const replay = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id: "title-0", text: ILLIT_SAMPLE, videoId: "vid00000001" }]
    },
    false
  );
  assert.equal(replay.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(replay.cachedIds, ["title-0"]);
  assert.equal(replay.data.translations[0].translatedText, REGRESSION_SAMPLES[0].translation);
});

test("engineering validation rejects missing, duplicate, unknown, empty, legacy-field, and non-substantive results while keeping valid subset", async () => {
  const { handlers, memCache } = createTitleHandlerHarness(async () => ({
    translations: [
      // 合法有效译文
      { id: "title-0", translation: "IVE 2026 MAMA 舞台彩排" },
      // 合法完整返回原文（unchanged）
      { id: "title-1", translation: "GTA背后的千亿豪赌" },
      // 误用旧字段 translatedText
      { id: "title-2", translatedText: "2026 冬季旅行指南" },
      // 空文本
      { id: "title-3", translation: "   " },
      // 仅改大小写与加感叹号（非实质变更）
      { id: "title-4", translation: "2026 winter travel guide!" },
      // 重复 ID：全部作废
      { id: "title-5", translation: "译文 A" },
      { id: "title-5", translation: "译文 B" },
      // 未知 ID：忽略
      { id: "title-999", translation: "陌生译文" }
      // title-6 缺项
    ]
  }));

  const items = [
    { id: "title-0", videoId: "v0", text: "IVE 아이브 2026 MAMA PERFORMANCE REHEARSAL" },
    { id: "title-1", videoId: "v1", text: "GTA背后的千亿豪赌" },
    { id: "title-2", videoId: "v2", text: "2026 Winter Travel Guide" },
    { id: "title-3", videoId: "v3", text: "年度最佳 Keyboard Review" },
    { id: "title-4", videoId: "v4", text: "2026 Winter Travel Guide" },
    { id: "title-5", videoId: "v5", text: "繁體中文標題" },
    { id: "title-6", videoId: "v6", text: ILLIT_SAMPLE }
  ];

  // 预埋两条历史脏缓存（原样返回 + 仅加感叹号）和一条正常历史译文缓存
  const makeKey = (videoId, text) =>
    JSON.stringify([
      "title",
      YTT.Constants.TITLE_PROMPT_VERSION,
      YTT.Constants.cacheTranslationModel(YTT.Constants.DEEPSEEK_MODEL_ID),
      "zh-CN",
      ["video", videoId],
      text
    ]);
  memCache.store.set(makeKey("v0", items[0].text), items[0].text);
  memCache.store.set(makeKey("v2", items[2].text), items[2].text + "!");
  memCache.store.set(makeKey("validOld", "Old Title"), "旧有效译文");

  // lookupOnly 必须保留正常历史译文，同时拒绝原样返回和仅改标点的旧缓存
  const lookup = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: [
        { id: "title-0", videoId: "v0", text: items[0].text },
        { id: "title-1", videoId: "v2", text: items[2].text },
        { id: "title-2", videoId: "validOld", text: "Old Title" }
      ]
    },
    true
  );
  assert.deepEqual(lookup.data.translations, [{ id: "title-2", translatedText: "旧有效译文" }]);

  const response = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: items
    },
    false
  );
  assert.equal(response.ok, true);
  assert.deepEqual(response.data.translations, [
    { id: "title-1", translatedText: "GTA背后的千亿豪赌" },
    { id: "title-0", translatedText: "IVE 2026 MAMA 舞台彩排" }
  ]);
  assert.deepEqual(response.unchangedIds, ["title-1"]);
  assert.deepEqual(
    new Set(response.invalidIds),
    new Set(["title-2", "title-3", "title-4", "title-5"])
  );
  assert.equal(typeof response.requestId, "string");
  const detailById = new Map(response.invalidDetails.map((item) => [item.id, item]));
  assert.equal(detailById.get("title-2").reasonCode, "LEGACY_FIELD_TRANSLATED_TEXT");
  assert.equal(detailById.get("title-2").hasLegacyField, true);
  assert.equal(detailById.get("title-2").modelText, "2026 冬季旅行指南");
  assert.equal(detailById.get("title-3").reasonCode, "EMPTY_TRANSLATION");
  assert.equal(detailById.get("title-4").reasonCode, "NON_SUBSTANTIVE_CHANGE");
  assert.equal(detailById.get("title-5").reasonCode, "DUPLICATE_ID");
  assert.equal(detailById.get("title-6").reasonCode, "MISSING_IN_RESPONSE");
  assert.equal(detailById.get("title-6").received, false);

  // 额外验证：新格式不要求 status 字段，NMIXX 有效译文可直接通过
  const nmixxText = REGRESSION_SAMPLES[5].text;
  const directResult = YTT.TitleTranslation.validateVideoTitleResults(
    {
      translations: [{ id: "title-0", translation: "百货商店中央展开的 NMIXX 快闪" }]
    },
    [{ id: "title-0", text: nmixxText }],
    "stop"
  );
  assert.equal(directResult.invalidIds.size, 0);
  assert.deepEqual(directResult.data.translations, [
    { id: "title-0", translatedText: "百货商店中央展开的 NMIXX 快闪" }
  ]);

  // 额外验证：精确区分 text 字段漂移 (MISSING_TRANSLATION_FIELD)、非字符串类型 (INVALID_TRANSLATION_TYPE) 与真实空译文 (EMPTY_TRANSLATION)
  const fieldDriftResult = YTT.TitleTranslation.validateVideoTitleResults(
    {
      translations: [
        { id: "title-0", text: "误用 text 字段的译文" },
        { id: "title-1", translation: "" },
        { id: "title-2", translation: 42 }
      ]
    },
    [
      { id: "title-0", text: "Source Zero" },
      { id: "title-1", text: "Source One" },
      { id: "title-2", text: "Source Two" }
    ],
    "stop"
  );
  assert.deepEqual(fieldDriftResult.data.translations, []);
  assert.equal(fieldDriftResult.invalidDetails.get("title-0").reasonCode, "MISSING_TRANSLATION_FIELD");
  assert.equal(fieldDriftResult.invalidDetails.get("title-1").reasonCode, "EMPTY_TRANSLATION");
  assert.equal(fieldDriftResult.invalidDetails.get("title-2").reasonCode, "INVALID_TRANSLATION_TYPE");
  // 只有合法 translated 的 title-0 写入持久缓存；异常结果和 unchanged 均不污染缓存；旧有效译文保持完好
  assert.equal(memCache.store.get(makeKey("v0", items[0].text)), "IVE 2026 MAMA 舞台彩排");
  assert.equal(memCache.store.has(makeKey("v1", items[1].text)), false);
  assert.equal(memCache.store.has(makeKey("v3", items[3].text)), false);
  assert.equal(memCache.store.has(makeKey("v4", items[4].text)), false);
  assert.equal(memCache.store.has(makeKey("v5", items[5].text)), false);
  assert.equal(memCache.store.has(makeKey("v6", items[6].text)), false);
  assert.equal(memCache.store.get(makeKey("validOld", "Old Title")), "旧有效译文");
});

test("chapter titles keep existing contract unchanged and clearing cache isolates in-flight writeback", async () => {
  let release;
  const { handlers, memCache, calls } = createTitleHandlerHarness(async (items) => {
    if (items[0].id.startsWith("chapter-")) {
      return {
        translations: items.map(({ id, text }) => ({ id, translatedText: "章节：" + text }))
      };
    }
    return new Promise((resolve) => {
      release = () =>
        resolve({
          translations: items.map(({ id, text }) => ({
            id,
            status: "translated",
            translation: "译文：" + text
          }))
        });
    });
  });

  // 章节翻译仍使用旧 translatedText 合同，不走视频标题结构化 validator
  const chapter = await handlers.translateChapterTitles({
    videoId: "chapterVid1",
    modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
    targetLanguage: "zh-CN",
    itemsToTranslate: [{ id: "chapter-0", text: "Intro" }]
  });
  assert.equal(chapter.ok, true);
  assert.equal(calls[0].hasValidator, false);
  assert.deepEqual(chapter.data.translations, [{ id: "chapter-0", translatedText: "章节：Intro" }]);
  assert.equal(memCache.store.size, 1);

  // 清空缓存隔离在途视频标题写回
  memCache.clear();
  const pending = handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id: "title-0", text: ILLIT_SAMPLE, videoId: "clear000001" }]
    },
    false
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  memCache.clear();
  release();
  const response = await pending;
  assert.equal(response.ok, true);
  assert.equal(memCache.store.size, 0);
});

test("Chrome local engine preserves mixed-script routing and keeps echoed output uncached", async () => {
  const prevTranslator = globalThis.Translator;
  const prevDetector = globalThis.LanguageDetector;
  try {
    const routedSources = [];
    globalThis.LanguageDetector = {
      async availability() {
        return "available";
      },
      async create() {
        return {
          async detect() {
            return [{ detectedLanguage: "en", confidence: 0.92 }];
          },
          destroy() {}
        };
      }
    };
    globalThis.Translator = {
      async availability({ sourceLanguage, targetLanguage }) {
        return ["ko", "en"].includes(sourceLanguage) && targetLanguage.startsWith("zh")
          ? "available"
          : "unavailable";
      },
      async create({ sourceLanguage }) {
        routedSources.push(sourceLanguage);
        return {
          async translate(text) {
            return `[${sourceLanguage}->zh] ${text}`;
          },
          destroy() {}
        };
      }
    };

    const expectedIllitTranslation = YTT.LocalTranslationProtocol.splitText(ILLIT_SAMPLE)
      .map((part, index) => {
        if (index % 2 === 1 || !/\p{L}/u.test(part)) {
          return part;
        }
        const leading = part.match(/^\s*/u)[0];
        const trailing = part.match(/\s*$/u)[0];
        return `${leading}[ko->zh] ${part.trim()}${trailing}`;
      })
      .join("");

    const engine = YTT.LocalTranslator.createEngine();
    const signal = new AbortController().signal;
    const illitResult = await engine.translateGeneral({
      text: ILLIT_SAMPLE,
      sourceLanguage: null,
      targetLanguage: "zh-CN",
      allowDownload: false,
      signal
    });
    assert.equal(illitResult.ok, true);
    assert.equal(illitResult.outcome, "translated");
    assert.equal(illitResult.translation, expectedIllitTranslation);
    assert.equal(routedSources.at(-1), "ko");
    engine.destroy();
  } finally {
    globalThis.Translator = prevTranslator;
    globalThis.LanguageDetector = prevDetector;
  }
});

test("frontend video-title-translation handles invalid responses without locking manual retries and distinguishes diagnostics", async () => {
  let messageListener = null;

  class FakeElement {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.nodeType = 1;
      this.className = "";
      this.textContent = "";
      this.style = {
        setProperty() {},
        removeProperty() {},
        getPropertyValue() {
          return "";
        }
      };
      this.classList = {
        add() {},
        remove() {}
      };
      this.parentElement = {
        contains() {
          return true;
        }
      };
      this.nextElementSibling = null;
      this.isConnected = true;
      this.textNode = null;
    }
    closest() {
      return null;
    }
    contains(node) {
      return node === this || node === this.textNode;
    }
    after(node) {
      this.nextElementSibling = node;
      node.isConnected = true;
    }
    remove() {
      this.isConnected = false;
    }
    addEventListener() {}
    checkVisibility() {
      return true;
    }
    matches() {
      return false;
    }
  }

  const fakeRecords = [
    { id: "vidA", text: ILLIT_SAMPLE },
    { id: "vidB", text: REGRESSION_SAMPLES[7].text },
    { id: "vidC", text: "Hello World Official Video" },
    { id: "vidD", text: REGRESSION_SAMPLES[9].text }
  ].map(({ id, text }) => {
    const el = new FakeElement("a");
    el.textNode = { data: text, parentElement: el };
    return {
      routeKey: "home",
      videoId: id,
      playlistId: "",
      titleType: "card",
      originalText: text,
      element: el,
      owner: el,
      visible: true
    };
  });

  const sentRequests = [];
  let clickIndex = 0;

  const sandbox = {
    console,
    Map,
    Set,
    WeakMap,
    Array,
    Object,
    Number,
    Boolean,
    String,
    JSON,
    Promise,
    Node: { ELEMENT_NODE: 1 },
    navigator: { onLine: true },
    requestAnimationFrame: () => 1,
    getComputedStyle: () => ({
      getPropertyValue: () => "",
      webkitLineClamp: ""
    }),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    window: {
      addEventListener() {}
    },
    document: {
      documentElement: new FakeElement("html"),
      createElement(tag) {
        return new FakeElement(tag);
      }
    },
    YTT: {
      Constants: YTT.Constants,
      Messages: YTT.Messages,
      Utils: YTT.Utils,
      TitleDetector: {
        route: () => ({ key: "home", pageType: "home" }),
        isCurrent: () => true,
        detect: () => fakeRecords.slice(),
        titleNodes: (el) => (el.textNode ? [el.textNode] : []),
        titleText: (el) => el.textNode?.data ?? el.textContent
      }
    },
    chrome: {
      runtime: {
        id: "ext-test",
        onMessage: {
          addListener(fn) {
            messageListener = fn;
          }
        },
        async sendMessage(msg) {
          if (msg.type === YTT.Messages.GET_VIDEO_TITLE_SETTINGS) {
            return {
              ok: true,
              modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
              targetLanguage: "zh-CN",
              count: 2,
              cacheTitles: true,
              translateMain: true,
              translateSidebar: true
            };
          }
          if (msg.type === YTT.Messages.LOOKUP_VIDEO_TITLES) {
            return { ok: true, data: { translations: [] } };
          }
          if (msg.type === YTT.Messages.TRANSLATE_VIDEO_TITLES) {
            clickIndex++;
            sentRequests.push(Array.from(msg.itemsToTranslate, (item) => item.videoId));
            if (clickIndex === 1) {
              // 第 1 次点击：vidA 模型响应缺少 status（带精确诊断字段），vidB 正常翻译
              return {
                ok: true,
                requestId: "req-diag-1",
                data: {
                  translations: [{ id: "title-1", translatedText: "IVE 2026 MAMA 舞台彩排" }]
                },
                cachedIds: [],
                invalidIds: ["title-0"],
                invalidDetails: [
                  {
                    id: "title-0",
                    submitted: true,
                    received: true,
                    modelStatus: "",
                    reasonCode: "MISSING_STATUS",
                    hasNonEmptyText: true,
                    sameAsOriginal: false,
                    hasLegacyField: false,
                    modelText: "ILLIT 青龙电影奖祝贺演出"
                  }
                ]
              };
            }
            if (clickIndex === 2) {
              // 第 2 次点击：尚未尝试的 vidC（中文）与 vidD 优先获得额度；模型明确返回 vidC unchanged
              return {
                ok: true,
                data: {
                  translations: [
                    { id: "title-0", translatedText: UNCHANGED_SAMPLES[0].text },
                    { id: "title-1", translatedText: "2026 冬季旅行指南" }
                  ]
                },
                cachedIds: [],
                unchangedIds: ["title-0"]
              };
            }
            if (clickIndex === 3 || clickIndex === 4) {
              // 第 3、4 次点击：vidC 已由模型确认 unchanged 不再发送，vidA 连续异常累计 3 次
              return {
                ok: true,
                data: { translations: [] },
                cachedIds: [],
                invalidIds: ["title-0"]
              };
            }
            // 第 5 次及之后：vidA 仍可主动重试并成功翻译
            return {
              ok: true,
              data: {
                translations: msg.itemsToTranslate.map((item) => ({
                  id: item.id,
                  translatedText: "成功译文：" + item.videoId
                }))
              },
              cachedIds: []
            };
          }
          return { ok: false };
        }
      }
    }
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(
    fs.readFileSync(`${__dirname}/../src/content/video-title-translation.js`, "utf8"),
    sandbox,
    { filename: "src/content/video-title-translation.js" }
  );

  // 第 1 次点击：验证精确原因码、默认脱敏快照与主动调试导出
  const first = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.deepEqual(sentRequests[0], ["vidA", "vidB"]);
  assert.equal(first.applied, 1);
  assert.equal(first.invalid, 1);
  assert.equal(first.unchanged, 0);
  assert.equal(first.cached, 0);
  assert.equal(first.deferred, 2);
  const firstDiag = sandbox.YTT.VideoTitleTranslation.lastDiagnostics();
  assert.equal(firstDiag.items[0].requestId, "req-diag-1");
  assert.equal(firstDiag.items[0].batchItemId, "title-0");
  assert.equal(firstDiag.items[0].submitted, true);
  assert.equal(firstDiag.items[0].received, true);
  assert.equal(firstDiag.items[0].reasonCode, "MISSING_STATUS");
  assert.equal(firstDiag.items[0].hasNonEmptyText, true);
  assert.equal("originalText" in firstDiag.items[0], false);
  const exported = sandbox.YTT.VideoTitleTranslation.exportDiagnostics();
  assert.equal(exported.items[0].originalText, ILLIT_SAMPLE);
  assert.equal(exported.items[0].modelText, "ILLIT 青龙电影奖祝贺演出");
  // 正常已翻译的 vidB 不包含标题正文
  assert.equal("originalText" in exported.items[1], false);

  // 第 2 次点击：新标题优先，且 vidA 保留上次精确原因码不被覆盖为空
  const second = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.deepEqual(sentRequests[1], ["vidC", "vidD"]);
  assert.equal(second.applied, 1);
  assert.equal(second.unchanged, 1);
  assert.equal(second.existing, 1);
  assert.equal(second.deferred, 1);
  const secondDiag = sandbox.YTT.VideoTitleTranslation.lastDiagnostics();
  assert.equal(secondDiag.items[0].stage, "deferred");
  assert.equal(secondDiag.items[0].lastFailureClassification, "invalid");
  assert.equal(secondDiag.items[0].lastErrorCode, "MISSING_STATUS");
  assert.equal(secondDiag.items[0].errorCode, "MISSING_STATUS");

  // 第 3、4 次点击：vidC 不再重复请求，vidA 累计 3 次异常
  await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.deepEqual(sentRequests[2], ["vidA"]);
  assert.deepEqual(sentRequests[3], ["vidA"]);

  // 第 5 次点击：连续失败 3 次后仍可正常发起请求并成功恢复
  const fifth = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(sentRequests.length, 5);
  assert.deepEqual(sentRequests[4], ["vidA"]);
  assert.equal(fifth.applied, 1);
  assert.equal(fifth.unchanged, 1);
  assert.equal(fifth.skipped, 2);
  const diag = sandbox.YTT.VideoTitleTranslation.lastDiagnostics();
  assert.equal(diag.items[0].stage, "translated");
  assert.equal(diag.items[0].errorCode, "");
  assert.equal(JSON.stringify(diag).includes(ILLIT_SAMPLE), false);

  // 清空缓存广播后恢复状态
  messageListener({ type: YTT.Messages.TRANSLATION_CACHE_CHANGED }, { id: "ext-test" }, () => {});
  const sixth = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(sentRequests.length, 6);
  assert.deepEqual(sentRequests[5], ["vidC"]);
  assert.equal(sixth.applied, 1);
});

test("DeepSeek bounded batch isolation handles content filter, budget limits, non-splittable errors, cancellation, and cache epochs", async () => {
  function createHarness(apiAttemptImpl, shareImpl) {
    const store = new Map();
    let epoch = 1;
    let apiCalls = 0;
    const handlers = YTT.TitleTranslation.createHandlers({
      hasOnlyFields(item, allowed) {
        return Boolean(item) && Object.keys(item).every((k) => allowed.includes(k));
      },
      validTranslationText(text, maxLength) {
        return typeof text === "string" && text.trim().length > 0 && text.length <= maxLength;
      },
      cacheIdentity(id) {
        return typeof id === "string" && /^[A-Za-z0-9_-]{2,64}$/.test(id) ? id : "";
      },
      async getSettings() {
        return { modelId: YTT.Constants.DEEPSEEK_MODEL_ID, targetLanguage: "zh-CN" };
      },
      isTranslation(text) {
        return typeof text === "string" && text.trim().length > 0;
      },
      async shareTranslations(keyed, _epoch, work) {
        const missing = keyed.map(([, item]) => item);
        if (shareImpl) {
          return shareImpl(missing, work);
        }
        return work(missing, new AbortController().signal);
      },
      async apiAttempt(settings, message, strict, signal, prompt, tabId, validate, sender) {
        apiCalls += 1;
        return apiAttemptImpl(message.itemsToTranslate, {
          apiCalls,
          signal,
          validate
        });
      }
    });
    // 注入最小可控缓存
    const originalCache = YTT.TranslationCache;
    return {
      handlers,
      store,
      getApiCalls: () => apiCalls,
      bumpEpoch: () => {
        epoch += 1;
      },
      withMockCache: async (fn) => {
        const mockCache = {
          settings: async () => ({ enabled: true, title: true, maxBytes: 1024 * 1024 }),
          generation: () => epoch,
          read: async () => new Map(),
          write: async (writes, _maxBytes, writeEpoch) => {
            if (writeEpoch !== epoch) {
              return;
            }
            for (const { key, update } of writes) {
              store.set(key, update());
            }
          }
        };
        const saved = Object.getOwnPropertyDescriptor(YTT, "TranslationCache");
        Object.defineProperty(YTT, "TranslationCache", {
          value: mockCache,
          configurable: true
        });
        try {
          return await fn();
        } finally {
          if (saved) {
            Object.defineProperty(YTT, "TranslationCache", saved);
          } else {
            delete YTT.TranslationCache;
          }
        }
      }
    };
  }

  function make12Items(prefix = "v") {
    return Array.from({ length: 12 }, (_, i) => ({
      id: `title-${i}`,
      text: `Sample Title ${i}`,
      videoId: `${prefix}${String(i).padStart(10, "0")}`
    }));
  }

  // 1. 12 条全部正常 -> 仅 1 次请求
  {
    const h = createHarness((items, { validate }) =>
      validate(
        { translations: items.map((i) => ({ id: i.id, translation: "译文:" + i.text })) },
        items,
        "stop"
      )
    );
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: make12Items("ok")
        },
        false
      )
    );
    assert.equal(res.ok, true);
    assert.equal(res.data.translations.length, 12);
    assert.equal(h.getApiCalls(), 1);
    assert.equal(h.store.size, 12);
    assert.equal(res.batchDiagnostics, undefined);
  }

  // 2. 12 条中存在 1 条明确被过滤 -> 正常 11 条成功并缓存，过滤条目保留原文，请求 <= 9 次
  {
    const h = createHarness((items, { validate }) => {
      if (items.some((i) => i.id === "title-7")) {
        return { ok: false, code: YTT.Messages.CONTENT_FILTER };
      }
      return validate(
        { translations: items.map((i) => ({ id: i.id, translation: "译文:" + i.text })) },
        items,
        "stop"
      );
    });
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: make12Items("one")
        },
        false
      )
    );
    assert.equal(res.ok, true);
    assert.equal(res.data.translations.length, 11);
    assert.deepEqual(res.filteredIds, ["title-7"]);
    assert.ok(h.getApiCalls() <= 9);
    assert.equal(h.store.size, 11);
    assert.equal(res.batchDiagnostics.filteredCount, 1);
    assert.equal(res.batchDiagnostics.succeededCount, 11);
    assert.equal(res.batchDiagnostics.budgetExhausted, false);
  }

  // 3. 多条标题被过滤（title-1 和 title-9）-> 有界隔离，保留有效结果
  {
    const h = createHarness((items, { validate }) => {
      if (items.some((i) => i.id === "title-1" || i.id === "title-9")) {
        return { ok: false, code: YTT.Messages.CONTENT_FILTER };
      }
      return validate(
        { translations: items.map((i) => ({ id: i.id, translation: "译文:" + i.text })) },
        items,
        "stop"
      );
    });
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: make12Items("two")
        },
        false
      )
    );
    assert.equal(res.ok, true);
    assert.equal(h.getApiCalls(), 9);
    assert.equal(res.data.translations.length, 5);
    assert.deepEqual(res.filteredIds, ["title-1"]);
    assert.equal(res.unresolvedIds.length, 6);
    assert.equal(res.batchDiagnostics.budgetExhausted, true);
  }

  // 4. 全部标题被过滤 -> 不突破 9 次预算，无无限递归，未确认条目记为 unresolvedIds
  {
    const h = createHarness(() => ({ ok: false, code: YTT.Messages.CONTENT_FILTER }));
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: make12Items("all")
        },
        false
      )
    );
    assert.equal(res.ok, true);
    assert.equal(res.data.translations.length, 0);
    assert.equal(h.getApiCalls(), 9);
    assert.equal(res.batchDiagnostics.budgetExhausted, true);
    assert.equal((res.unresolvedIds || []).length, 9);
    // 只有真正单条确认被拒的才记为 filteredIds，未确认条目绝不误标为 filteredIds
    assert.deepEqual(res.filteredIds, ["title-0", "title-1", "title-2"]);
  }

  // 5. 单条标题被过滤 -> 仅 1 次请求，不自动重复请求
  {
    const h = createHarness(() => ({ ok: false, code: YTT.Messages.CONTENT_FILTER }));
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: [{ id: "title-0", text: "Single Risk", videoId: "single00001" }]
        },
        false
      )
    );
    assert.equal(res.ok, true);
    assert.equal(h.getApiCalls(), 1);
    assert.deepEqual(res.filteredIds, ["title-0"]);
  }

  // 6. 普通 HTTP 400 / 401 / 429 / 5xx / 网络错误 -> 不触发拆批，仅 1 次请求
  for (const code of [
    YTT.Messages.TRANSLATION_REQUEST_FAILED,
    YTT.Messages.INVALID_API_KEY,
    YTT.Messages.RATE_LIMITED,
    YTT.Messages.SERVICE_UNAVAILABLE,
    YTT.Messages.NETWORK_ERROR
  ]) {
    const h = createHarness(() => ({ ok: false, code }));
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: make12Items("err")
        },
        false
      )
    );
    assert.equal(res.ok, false);
    assert.equal(res.code, code);
    assert.equal(h.getApiCalls(), 1);
  }

  // 7. 缓存清理（epoch 变更）隔离：子批写回前 epoch 变更，不污染新缓存
  {
    let hookDone = false;
    let bump;
    const h = createHarness((items, { validate }) => {
      if (items.some((i) => i.id === "title-0")) {
        return { ok: false, code: YTT.Messages.CONTENT_FILTER };
      }
      if (!hookDone) {
        hookDone = true;
        bump();
      }
      return validate(
        { translations: items.map((i) => ({ id: i.id, translation: "译文:" + i.text })) },
        items,
        "stop"
      );
    });
    bump = h.bumpEpoch;
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: make12Items("epoch")
        },
        false
      )
    );
    assert.equal(h.store.size, 0);
    assert.ok(h.getApiCalls() <= 9);
  }

  // 8. 任务取消 -> 停止后续拆批请求，不再发起新的子批请求
  {
    const controller = new AbortController();
    const h = createHarness(
      () => {
        controller.abort();
        return { ok: false, code: YTT.Messages.CONTENT_FILTER };
      },
      (missing, work) => work(missing, controller.signal)
    );
    const res = await h.withMockCache(() =>
      h.handlers.translateVideoTitles(
        {
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          itemsToTranslate: make12Items("cancel")
        },
        false
      )
    );
    assert.equal(res.ok, false);
    assert.equal(res.code, YTT.Messages.TRANSLATION_REQUEST_ABORTED);
    assert.equal(h.getApiCalls(), 1);
  }
});

test("frontend video-title-translation skips confirmedFiltered on repeat clicks and invalidates on model/language switch", async () => {
  let activeModel = "deepseek-flash";
  let activeLanguage = "zh-CN";
  const sentBatches = [];
  let messageListener = null;

  function makeCard(videoId, text) {
    const heading = {
      tagName: "H3",
      textContent: text,
      isConnected: true,
      closest: () => null,
      parentElement: null,
      getBoundingClientRect: () => ({ top: 10, bottom: 40, left: 0, right: 300, width: 300, height: 30 })
    };
    const textNode = { data: text, parentElement: null };
    const link = {
      tagName: "A",
      href: `https://www.youtube.com/watch?v=${videoId}`,
      textContent: text,
      textNode,
      title: text,
      isConnected: true,
      classList: { add() {}, remove() {}, contains: () => false },
      querySelector: () => heading,
      closest: () => null,
      parentElement: null,
      insertAdjacentElement(_pos, el) {
        this.nextElementSibling = el;
      },
      after(...nodes) {
        this.nextElementSibling = nodes[0];
      },
      contains: (node) => node === link || node === textNode,
      matches: () => false,
      getBoundingClientRect: () => ({ top: 10, bottom: 40, left: 0, right: 300, width: 300, height: 30 })
    };
    textNode.parentElement = link;
    heading.parentElement = link;
    return link;
  }

  const cards = [
    makeCard("vidOK000001", "Safe Video"),
    makeCard("vidRisk0002", "Risk Video")
  ];
  const createdNodes = [];
  const doc = {
    URL: "https://www.youtube.com/",
    body: { isConnected: true },
    querySelectorAll(selector) {
      if (selector.includes("watch")) {
        return cards;
      }
      return [];
    },
    createElement(tag) {
      const node = {
        tagName: tag.toUpperCase(),
        className: "",
        style: { setProperty() {}, removeProperty() {} },
        dataset: {},
        textContent: "",
        isConnected: true,
        parentNode: null,
        checkVisibility: () => true,
        getBoundingClientRect: () => ({ top: 10, bottom: 30, left: 0, right: 100, width: 100, height: 20 }),
        getClientRects: () => [{ width: 100, height: 20 }],
        setAttribute() {},
        remove() {
          this.isConnected = false;
        },
        addEventListener() {}
      };
      createdNodes.push(node);
      return node;
    }
  };

  const sandbox = {
    getComputedStyle: () => ({
      fontSize: "14px",
      lineHeight: "20px",
      fontWeight: "500",
      getPropertyValue: () => ""
    }),
    window: {
      location: { href: "https://www.youtube.com/" },
      innerHeight: 900,
      innerWidth: 1200,
      addEventListener() {},
      dispatchEvent() {},
      getComputedStyle: () => ({ fontSize: "14px", lineHeight: "20px", fontWeight: "500" })
    },
    document: doc,
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    setTimeout,
    clearTimeout,
    CustomEvent: class {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    chrome: {
      runtime: {
        id: "ext-test",
        onMessage: {
          addListener(fn) {
            messageListener = fn;
          }
        },
        async sendMessage(msg) {
          if (msg.type === "GET_VIDEO_TITLE_SETTINGS") {
            return {
              ok: true,
              enabled: true,
              modelId: activeModel,
              targetLanguage: activeLanguage,
              count: 12,
              cacheTitles: true,
              translateMain: true,
              translateSidebar: true
            };
          }
          if (msg.type === "LOOKUP_VIDEO_TITLES") {
            return { ok: true, data: { translations: [] } };
          }
          if (msg.type === "TRANSLATE_VIDEO_TITLES") {
            sentBatches.push(msg.itemsToTranslate.map((i) => i.videoId));
            return {
              ok: true,
              requestId: "req-filter-1",
              data: {
                translations: msg.itemsToTranslate
                  .filter((i) => i.videoId !== "vidRisk0002")
                  .map((i) => ({ id: i.id, translatedText: "译文:" + i.text }))
              },
              filteredIds: msg.itemsToTranslate
                .filter((i) => i.videoId === "vidRisk0002")
                .map((i) => i.id)
            };
          }
          return { ok: false };
        }
      }
    },
    YTT: {
      Constants: {
        TITLE_PROMPT_VERSION: 1,
        isTranslationEngine: () => true,
        modelProvider: (id) => (String(id).startsWith("gemini") ? "gemini" : "deepseek")
      },
      Messages: {
        GET_VIDEO_TITLE_SETTINGS: "GET_VIDEO_TITLE_SETTINGS",
        LOOKUP_VIDEO_TITLES: "LOOKUP_VIDEO_TITLES",
        TRANSLATE_VIDEO_TITLES: "TRANSLATE_VIDEO_TITLES",
        VIDEO_TITLE_SETTINGS_CHANGED: "VIDEO_TITLE_SETTINGS_CHANGED",
        SETTINGS_UPDATED: "SETTINGS_UPDATED",
        TRANSLATION_CACHE_CHANGED: "TRANSLATION_CACHE_CHANGED",
        RESTORE_VIDEO_TITLES: "RESTORE_VIDEO_TITLES",
        CONTENT_FILTER: "CONTENT_FILTER"
      },
      Utils: {
        localTranslationError: () => "",
        videoTitleRoute: () => ({ key: "home", pageType: "home" })
      },
      TitleDetector: {
        route: () => ({ key: "home", pageType: "home" }),
        isCurrent: () => true,
        titleNodes: (el) => (el.textNode ? [el.textNode] : []),
        titleText: (el) => el.textNode?.data ?? el.textContent,
        detect: () =>
          cards.map((el, idx) => ({
            element: el,
            titleType: "home",
            visible: true,
            videoId: idx === 0 ? "vidOK000001" : "vidRisk0002",
            playlistId: null,
            originalText: idx === 0 ? "Safe Video" : "Risk Video"
          }))
      }
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const src = fs.readFileSync(`${__dirname}/../src/content/video-title-translation.js`, "utf8");
  vm.runInContext(src, sandbox, { filename: "src/content/video-title-translation.js" });

  // 第 1 次点击：提交两条，1 条成功、1 条确认过滤
  const first = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.deepEqual(Array.from(sentBatches[0]), ["vidOK000001", "vidRisk0002"]);
  assert.equal(first.applied, 1);
  assert.equal(first.filtered, 1);

  // 第 2 次点击：新增 1 条新标题，已确认过滤的 vidRisk0002 必须被跳过，仅提交新标题
  cards.push(makeCard("vidNew00003", "New Safe Video"));
  sandbox.YTT.TitleDetector.detect = () =>
    cards.map((el, idx) => ({
      element: el,
      titleType: "home",
      visible: true,
      videoId: idx === 0 ? "vidOK000001" : idx === 1 ? "vidRisk0002" : "vidNew00003",
      playlistId: null,
      originalText: idx === 0 ? "Safe Video" : idx === 1 ? "Risk Video" : "New Safe Video"
    }));
  const second = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.deepEqual(Array.from(sentBatches[1]), ["vidNew00003"]);
  assert.equal(second.applied, 1);
  assert.equal(second.filtered, 1);

  // 切换目标语言或模型后，confirmedFiltered 必须失效，再次点击可重新参与翻译
  activeLanguage = "en";
  messageListener({ type: "VIDEO_TITLE_SETTINGS_CHANGED" }, { id: "ext-test" }, () => {});
  await new Promise((r) => setTimeout(r, 15));
  await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(sentBatches.length, 3);
  assert.ok(sentBatches[2].includes("vidRisk0002"));
});

test("same-language mixed-brand detection, anomaly rejection, local engine routing, and v2 cache isolation", async () => {
  const MIXED_ZH_TITLE = "我用苹果手表和旧手机，以旧换新了 iPad mini 8 和 iPhone 18 Pro";

  // 1. 主体语言与混合品牌/型号/缩写识别
  assert.equal(YTT.Utils.isSameLanguageTitle(MIXED_ZH_TITLE, "zh-CN"), true);
  assert.equal(YTT.Utils.isSameLanguageTitle("2026款 MacBook Pro M4 Max 深度评测", "zh-CN"), true);
  assert.equal(YTT.Utils.isSameLanguageTitle("GTA背后的千亿豪赌", "zh-CN"), true);
  assert.equal(YTT.Utils.isSameLanguageTitle("iPhone 17 Pro Max", "zh-CN"), true);
  assert.equal(YTT.Utils.hasForeignLatinProse(MIXED_ZH_TITLE, "zh-CN"), false);

  // 需翻译的混合语言、繁体及跨语种标题不得误判为同语言
  assert.equal(YTT.Utils.isSameLanguageTitle(MIXED_ZH_TITLE, "zh-TW"), false);
  assert.equal(YTT.Utils.isSameLanguageTitle(MIXED_ZH_TITLE, "en"), false);
  assert.equal(YTT.Utils.isSameLanguageTitle("年度最佳 Keyboard Review", "zh-CN"), false);
  assert.equal(YTT.Utils.hasForeignLatinProse("年度最佳 Keyboard Review", "zh-CN"), true);
  assert.equal(YTT.Utils.isSameLanguageTitle("繁體中文標題", "zh-CN"), false);
  assert.equal(YTT.Utils.isSameLanguageTitle("2026 Winter Travel Guide", "zh-CN"), false);
  assert.equal(YTT.Utils.isSameLanguageTitle("今日は iPhone 18 Pro を買いました", "ja"), true);
  assert.equal(YTT.Utils.isSameLanguageTitle("今日は iPhone 18 Pro を買いました", "zh-CN"), false);
  assert.equal(YTT.Utils.isSameLanguageTitle("아이폰 18 Pro 개봉기 | Apple Watch", "ko"), true);
  assert.equal(YTT.Utils.isSameLanguageTitle("아이폰 18 Pro 개봉기 | Apple Watch", "zh-CN"), false);

  // 2. 异常截断与语义丢失校验（不得仅凭字符长度比例判断）
  assert.equal(
    YTT.TitleTranslation.detectTitleAnomaly(MIXED_ZH_TITLE, "iPad Mini 8 和 iPhone 18 Pro", "zh-CN"),
    "ABNORMAL_TRUNCATION"
  );
  assert.equal(
    YTT.TitleTranslation.detectTitleAnomaly(MIXED_ZH_TITLE, "我用苹果手表和旧手机...", "zh-CN"),
    "ABNORMAL_TRUNCATION"
  );
  assert.equal(
    YTT.TitleTranslation.detectTitleAnomaly(MIXED_ZH_TITLE, "新设备升级", "zh-CN"),
    "SEMANTIC_LOSS"
  );
  // 合法跨语种短译文不得误判
  assert.equal(
    YTT.TitleTranslation.detectTitleAnomaly("2026 Winter Travel Guide", "2026 冬季旅行指南", "zh-CN"),
    ""
  );
  assert.equal(
    YTT.TitleTranslation.detectTitleAnomaly(
      "IVE 아이브 2026 MAMA PERFORMANCE REHEARSAL",
      "IVE 2026 MAMA 舞台彩排",
      "zh-CN"
    ),
    ""
  );

  // 3. validateVideoTitleResults 拦截异常截断，且不写入缓存
  const anomalyCheck = YTT.TitleTranslation.validateVideoTitleResults(
    {
      translations: [{ id: "title-0", translation: "iPad Mini 8 和 iPhone 18 Pro" }]
    },
    [{ id: "title-0", text: MIXED_ZH_TITLE }],
    "stop",
    "zh-CN"
  );
  assert.equal(anomalyCheck.data.translations.length, 0);
  assert.equal(anomalyCheck.invalidIds.has("title-0"), true);
  assert.equal(anomalyCheck.invalidDetails.get("title-0").reasonCode, "ABNORMAL_TRUNCATION");

  // 4. 后台处理器跳过同语言标题、提示词防摘要与大小写要求、v1 脏缓存隔离
  const { handlers, memCache, calls } = createTitleHandlerHarness(async (items) => ({
    translations: items.map(({ id, text }) => ({
      id,
      translation: text === "2026 Winter Travel Guide" ? "2026 冬季旅行指南" : text
    }))
  }));
  // 预埋 v1 历史脏缓存（含其它功能缓存），升级至 v2 后不得命中历史错误标题缓存
  const v1BadKey = JSON.stringify([
    "title",
    "v1",
    YTT.Constants.cacheTranslationModel(YTT.Constants.DEEPSEEK_MODEL_ID),
    "zh-CN",
    ["video", "vidMixed001"],
    MIXED_ZH_TITLE
  ]);
  const subtitleCacheKey = JSON.stringify(["subtitle", "v3", "otherVid", "zh-CN"]);
  memCache.store.set(v1BadKey, "iPad Mini 8 和 iPhone 18 Pro");
  memCache.store.set(subtitleCacheKey, "保留其他模块缓存");

  const lookupRes = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id: "title-0", videoId: "vidMixed001", text: MIXED_ZH_TITLE }]
    },
    true
  );
  assert.equal(lookupRes.data.translations.length, 0);
  assert.equal(memCache.store.get(subtitleCacheKey), "保留其他模块缓存");

  const skipRes = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id: "title-0", videoId: "vidMixed001", text: MIXED_ZH_TITLE }]
    },
    false
  );
  assert.equal(skipRes.ok, true);
  assert.equal(calls.length, 0);
  assert.deepEqual(skipRes.unchangedIds, ["title-0"]);

  const mixedBatchRes = await handlers.translateVideoTitles(
    {
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: [
        { id: "title-0", videoId: "vidMixed001", text: MIXED_ZH_TITLE },
        { id: "title-1", videoId: "vidEn000002", text: "2026 Winter Travel Guide" }
      ]
    },
    false
  );
  assert.equal(mixedBatchRes.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(
    calls[0].items.map(({ text }) => text),
    ["2026 Winter Travel Guide"]
  );
  assert.match(calls[0].prompt, /严禁进行摘要、缩写、关键词提取、标题重写或省略原文中的任何信息/);
  assert.match(calls[0].prompt, /严格保留原文拼写及具有明确含义的大小写/);
  assert.deepEqual(mixedBatchRes.unchangedIds, ["title-0"]);
  assert.equal(
    mixedBatchRes.data.translations.find(({ id }) => id === "title-1").translatedText,
    "2026 冬季旅行指南"
  );

  // 5. Chrome 本地引擎对同语言混合品牌标题不得误判为 en 触发截断翻译
  const prevTranslator = globalThis.Translator;
  const prevDetector = globalThis.LanguageDetector;
  try {
    let translatorCalled = false;
    globalThis.LanguageDetector = {
      async availability() {
        return "available";
      },
      async create() {
        return {
          async detect() {
            return [{ detectedLanguage: "zh-CN", confidence: 0.96 }];
          },
          destroy() {}
        };
      }
    };
    globalThis.Translator = {
      async availability() {
        return "available";
      },
      async create() {
        translatorCalled = true;
        return {
          async translate(text) {
            return text;
          },
          destroy() {}
        };
      }
    };
    const engine = YTT.LocalTranslator.createEngine();
    const localRes = await engine.translateGeneral({
      text: MIXED_ZH_TITLE,
      sourceLanguage: null,
      targetLanguage: "zh-CN",
      allowDownload: false,
      signal: new AbortController().signal
    });
    assert.equal(localRes.ok, true);
    assert.equal(localRes.outcome, "same-language");
    assert.equal(localRes.translation, MIXED_ZH_TITLE);
    assert.equal(translatorCalled, false);
    engine.destroy();
  } finally {
    globalThis.Translator = prevTranslator;
    globalThis.LanguageDetector = prevDetector;
  }
});
