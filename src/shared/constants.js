(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  const DEEPSEEK_MODEL_ID = "deepseek-flash";
  const GEMINI_3_1_FLASH_LITE_MODEL_ID = "gemini-3.1-flash-lite";
  const GEMINI_3_5_FLASH_LITE_MODEL_ID = "gemini-3.5-flash-lite";
  const GEMINI_3_8_FLASH_MODEL_ID = "gemini-3.8-flash";
  const DEFAULT_GEMINI_MODEL_ID = GEMINI_3_5_FLASH_LITE_MODEL_ID;
  const CHROME_LOCAL_MODEL_ID = "chrome-local-translator";
  const LOCAL_ADAPTER_VERSION = "v1";
  const FOLLOW_GLOBAL_MODEL_ID = "follow-global";

  const PROVIDERS = Object.freeze({
    DEEPSEEK: "deepseek",
    GEMINI: "gemini",
    CHROME_LOCAL: "chrome-local"
  });

  const LEGACY_RESERVED_MODEL_IDS = Object.freeze(["openai", "gemini", "claude"]);

  const TRANSLATION_SCENARIOS = Object.freeze({
    SUBTITLE: "subtitle",
    TITLE: "title",
    CHAPTER: "chapter",
    DESCRIPTION: "description",
    CHANNEL_NAME: "channel-name",
    CHANNEL_DESCRIPTION: "channel-description",
    COMMENT: "comment",
    POST: "post",
    COMMENT_DRAFT: "comment-draft",
    LIVE_CHAT_DRAFT: "live-chat-draft",
    LIVE_CHAT_RECEIVE: "live-chat-receive"
  });

  const EXISTING_SCENARIOS = Object.freeze(Object.values(TRANSLATION_SCENARIOS));
  const REGULAR_SCENARIOS = Object.freeze(
    EXISTING_SCENARIOS.filter((scenario) => scenario !== TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE)
  );

  const MODEL_REGISTRY = Object.freeze({
    [DEEPSEEK_MODEL_ID]: Object.freeze({
      id: DEEPSEEK_MODEL_ID,
      displayName: "DeepSeek V4.1 Flash",
      label: "DeepSeek · V4.1 Flash",
      provider: PROVIDERS.DEEPSEEK,
      apiModelId: DEEPSEEK_MODEL_ID,
      requiresCredential: true,
      registered: true,
      protocolReady: true,
      supportedScenarios: EXISTING_SCENARIOS,
      supportsStructuredOutput: true,
      thinkingMode: Object.freeze({ type: "disabled" }),
      maxOutputTokens: Object.freeze({ default: 4096, max: 4096, thinkingHeadroom: 0 }),
      cacheModelId: DEEPSEEK_MODEL_ID
    }),
    [GEMINI_3_1_FLASH_LITE_MODEL_ID]: Object.freeze({
      id: GEMINI_3_1_FLASH_LITE_MODEL_ID,
      displayName: "Gemini 3.1 Flash-Lite",
      label: "Gemini 3.1 Flash-Lite",
      provider: PROVIDERS.GEMINI,
      apiModelId: GEMINI_3_1_FLASH_LITE_MODEL_ID,
      requiresCredential: true,
      registered: true,
      protocolReady: true,
      // 阶段三已接入全部常规与直播接收翻译场景。
      supportedScenarios: EXISTING_SCENARIOS,
      supportsStructuredOutput: true,
      thinkingMode: Object.freeze({
        type: "level",
        thinkingLevel: "minimal",
        includeThoughts: false
      }),
      maxOutputTokens: Object.freeze({ default: 4096, max: 8192, thinkingHeadroom: 512 }),
      cacheModelId: GEMINI_3_1_FLASH_LITE_MODEL_ID
    }),
    [GEMINI_3_5_FLASH_LITE_MODEL_ID]: Object.freeze({
      id: GEMINI_3_5_FLASH_LITE_MODEL_ID,
      displayName: "Gemini 3.5 Flash-Lite",
      label: "Gemini 3.5 Flash-Lite",
      provider: PROVIDERS.GEMINI,
      apiModelId: GEMINI_3_5_FLASH_LITE_MODEL_ID,
      requiresCredential: true,
      registered: true,
      protocolReady: true,
      supportedScenarios: EXISTING_SCENARIOS,
      supportsStructuredOutput: true,
      thinkingMode: Object.freeze({
        type: "level",
        thinkingLevel: "minimal",
        includeThoughts: false
      }),
      maxOutputTokens: Object.freeze({ default: 4096, max: 8192, thinkingHeadroom: 512 }),
      cacheModelId: GEMINI_3_5_FLASH_LITE_MODEL_ID
    }),
    [GEMINI_3_8_FLASH_MODEL_ID]: Object.freeze({
      id: GEMINI_3_8_FLASH_MODEL_ID,
      displayName: "Gemini 3.8 Flash",
      label: "Gemini 3.8 Flash",
      provider: PROVIDERS.GEMINI,
      apiModelId: GEMINI_3_8_FLASH_MODEL_ID,
      requiresCredential: true,
      registered: true,
      protocolReady: true,
      supportedScenarios: EXISTING_SCENARIOS,
      supportsStructuredOutput: true,
      // Gemini 3.8 Flash 不支持 minimal，最低有效思考等级为 low，需预留思考预算避免截断。
      thinkingMode: Object.freeze({
        type: "level",
        thinkingLevel: "low",
        includeThoughts: false
      }),
      maxOutputTokens: Object.freeze({ default: 6144, max: 8192, thinkingHeadroom: 2048 }),
      cacheModelId: GEMINI_3_8_FLASH_MODEL_ID
    }),
    [CHROME_LOCAL_MODEL_ID]: Object.freeze({
      id: CHROME_LOCAL_MODEL_ID,
      displayName: "Chrome 本地翻译",
      label: "Chrome 本地翻译",
      provider: PROVIDERS.CHROME_LOCAL,
      apiModelId: null,
      requiresCredential: false,
      registered: true,
      protocolReady: true,
      supportedScenarios: EXISTING_SCENARIOS,
      supportsStructuredOutput: false,
      thinkingMode: null,
      maxOutputTokens: null,
      cacheModelId: CHROME_LOCAL_MODEL_ID + "-" + LOCAL_ADAPTER_VERSION
    })
  });

  function getModelDefinition(modelId) {
    return typeof modelId === "string" && Object.hasOwn(MODEL_REGISTRY, modelId)
      ? MODEL_REGISTRY[modelId]
      : null;
  }

  function isRegisteredModel(modelId) {
    return Boolean(getModelDefinition(modelId));
  }

  function isLegacyReservedModel(modelId) {
    return typeof modelId === "string" && LEGACY_RESERVED_MODEL_IDS.includes(modelId);
  }

  function isModelProtocolReady(modelId) {
    const def = getModelDefinition(modelId);
    return Boolean(def && def.registered && def.protocolReady);
  }

  function isModelSupportedInScenario(modelId, scenario) {
    const def = getModelDefinition(modelId);
    if (!def || !def.registered || !def.protocolReady) {
      return false;
    }
    if (!scenario) {
      return def.supportedScenarios.length > 0;
    }
    return def.supportedScenarios.includes(scenario);
  }

  function modelProvider(modelId) {
    return getModelDefinition(modelId)?.provider || null;
  }

  function modelsForProvider(provider) {
    return Object.values(MODEL_REGISTRY).filter((entry) => entry.provider === provider);
  }

  function isTranslationEngine(modelId, scenario) {
    return isModelSupportedInScenario(modelId, scenario);
  }

  function isGlobalEngineSelectable(modelId) {
    return isModelSupportedInScenario(modelId, TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE);
  }

  function normalizeGlobalModelId(modelId) {
    return isRegisteredModel(modelId) || isLegacyReservedModel(modelId)
      ? modelId
      : CHROME_LOCAL_MODEL_ID;
  }

  function normalizeCoreSubtitleSettings(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    return {
      enabled: source.enabled !== false,
      tokenSaving: source.tokenSaving !== false,
      bilingual: source.bilingual === true
    };
  }

  function cacheTranslationModel(modelId) {
    const def = getModelDefinition(modelId);
    if (def) {
      return def.cacheModelId;
    }
    return modelId === CHROME_LOCAL_MODEL_ID
      ? CHROME_LOCAL_MODEL_ID + "-" + LOCAL_ADAPTER_VERSION
      : modelId;
  }

  function liveChatReceiveModel(value) {
    return isModelSupportedInScenario(value, TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE) ||
      value === FOLLOW_GLOBAL_MODEL_ID
      ? value
      : CHROME_LOCAL_MODEL_ID;
  }

  function liveChatEffectiveModel(value, globalModel) {
    const selection = liveChatReceiveModel(value);
    return selection === FOLLOW_GLOBAL_MODEL_ID ? normalizeGlobalModelId(globalModel) : selection;
  }

  const LIVE_CHAT_AUTO_INTERVALS = Object.freeze([100, 200, 500, 1000, 2000, 5000]);
  const DEFAULT_LIVE_CHAT_AUTO_INTERVAL = 200;

  function liveChatAutoInterval(value) {
    return LIVE_CHAT_AUTO_INTERVALS.includes(value) ? value : DEFAULT_LIVE_CHAT_AUTO_INTERVAL;
  }

  const COMPOSER_CUSTOM_PROMPT_LIMIT = 1000;

  function normalizeComposerCustomPrompt(value) {
    if (typeof value !== "string") {
      return "";
    }
    const normalized = value.replace(/\r\n?/g, "\n").trim();
    if (normalized.length <= COMPOSER_CUSTOM_PROMPT_LIMIT) {
      return normalized;
    }
    return normalized.slice(0, COMPOSER_CUSTOM_PROMPT_LIMIT).trimEnd();
  }

  function composerModelSelection(modelId) {
    return modelId === FOLLOW_GLOBAL_MODEL_ID || isTranslationEngine(modelId)
      ? modelId
      : YTT.Constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID;
  }

  function resolveComposerEngine(commentComposerModelId, globalModelId) {
    const selection = composerModelSelection(commentComposerModelId);
    return selection === FOLLOW_GLOBAL_MODEL_ID ? normalizeGlobalModelId(globalModelId) : selection;
  }

  function supportsComposerCustomPrompt(modelId) {
    return (
      typeof modelId === "string" &&
      modelId !== CHROME_LOCAL_MODEL_ID &&
      isModelSupportedInScenario(modelId, TRANSLATION_SCENARIOS.COMMENT_DRAFT)
    );
  }

  var STATES = Object.freeze({
    IDLE: "IDLE",
    WAITING_FOR_PLAYER: "WAITING_FOR_PLAYER",
    WAITING_FOR_CAPTIONS: "WAITING_FOR_CAPTIONS",
    CAPTIONS_READY: "CAPTIONS_READY",
    TRANSLATING: "TRANSLATING",
    ACTIVE: "ACTIVE",
    RETRYING: "RETRYING",
    STOPPED: "STOPPED",
    ERROR: "ERROR"
  });

  const UI_THEMES = Object.freeze(["system", "light", "dark"]);
  const DEFAULT_UI_THEME = "system";

  function uiTheme(value) {
    return UI_THEMES.includes(value) ? value : DEFAULT_UI_THEME;
  }

  YTT.Constants = Object.freeze({
    DEEPSEEK_MODEL_ID,
    GEMINI_3_1_FLASH_LITE_MODEL_ID,
    GEMINI_3_5_FLASH_LITE_MODEL_ID,
    GEMINI_3_8_FLASH_MODEL_ID,
    DEFAULT_GEMINI_MODEL_ID,
    CHROME_LOCAL_MODEL_ID,
    FOLLOW_GLOBAL_MODEL_ID,
    PROVIDERS,
    LEGACY_RESERVED_MODEL_IDS,
    TRANSLATION_SCENARIOS,
    MODEL_REGISTRY,
    getModelDefinition,
    isRegisteredModel,
    isLegacyReservedModel,
    isModelProtocolReady,
    isModelSupportedInScenario,
    isGlobalEngineSelectable,
    modelProvider,
    modelsForProvider,
    isTranslationEngine,
    normalizeGlobalModelId,
    normalizeCoreSubtitleSettings,
    liveChatReceiveModel,
    LIVE_CHAT_AUTO_INTERVALS,
    liveChatAutoInterval,
    liveChatEffectiveModel,
    cacheTranslationModel,
    DEEPSEEK_MODEL_DISPLAY_NAME: "V4.1 Flash",
    DEEPSEEK_MODEL_SHORT_NAME: "V4.1 Flash",
    DEFAULT_UI_LANGUAGE: "zh-CN",
    UI_LANGUAGES: Object.freeze({
      "zh-CN": "简体中文",
      "zh-TW": "繁體中文",
      en: "English",
      ja: "日本語",
      ko: "한국어",
      de: "Deutsch",
      fr: "Français",
      es: "Español",
      "pt-BR": "Português (Brasil)",
      ru: "Русский",
      ar: "العربية",
      hi: "हिन्दी"
    }),
    DEFAULT_UI_THEME,
    UI_THEMES,
    uiTheme,
    DEFAULT_BUTTON_SETTINGS: Object.freeze({
      autoDimPageTranslationButton: false
    }),
    DEFAULT_SETTINGS_UI_PREFERENCES: Object.freeze({
      advancedMode: false,
      developerMode: false,
      settingsPageWidth: 1000,
      settingsWideLayout: false,
      settingsBoldText: false,
      uiTheme: DEFAULT_UI_THEME
    }),
    DEFAULT_YOUTUBE_INTERFACE_SETTINGS: Object.freeze({
      hideYouTubeHomeShorts: false,
      hideYouTubeGuideShorts: false
    }),
    DEFAULT_SETTINGS: Object.freeze({
      enabled: true,
      tokenSaving: true,
      bilingual: false,
      modelId: CHROME_LOCAL_MODEL_ID,
      targetLanguage: "zh-CN"
    }),
    DEFAULT_COMMENT_SETTINGS: Object.freeze({
      commentTargetLanguage: "zh-CN",
      commentBatchSize: 20,
      commentDisplayMode: "replace",
      hideNativeCommentTranslation: true
    }),
    DEFAULT_POST_SETTINGS: Object.freeze({
      postDisplayMode: "replace",
      postBatchSize: 20
    }),
    POST_BATCH_SIZES: Object.freeze([10, 20, 50, 100]),
    POST_PROMPT_VERSION: "v1",
    DEFAULT_COMMENT_COMPOSER_LANGUAGE: "en",
    DEFAULT_COMMENT_COMPOSER_MODEL_ID: CHROME_LOCAL_MODEL_ID,
    DEFAULT_COMPOSER_CUSTOM_PROMPT: "",
    COMPOSER_CUSTOM_PROMPT_LIMIT,
    normalizeComposerCustomPrompt,
    composerModelSelection,
    resolveComposerEngine,
    supportsComposerCustomPrompt,
    DEFAULT_COMMENT_COMPOSER_SETTINGS: Object.freeze({ commentComposerEnabled: true }),
    DEFAULT_CHAT_COMPOSER_SETTINGS: Object.freeze({ chatComposerEnabled: true }),
    COMMENT_COMPOSER_TEXT_LIMIT: 10000,
    DEFAULT_LIVE_CHAT_TRANSLATION_SETTINGS: Object.freeze({
      liveChatTranslateEnabled: false,
      liveChatAutoTranslateIntervalMs: DEFAULT_LIVE_CHAT_AUTO_INTERVAL,
      liveChatReceiveModelId: CHROME_LOCAL_MODEL_ID,
      liveChatTargetLanguage: "zh-CN"
    }),
    LIVE_CHAT_TRANSLATION_ENGINE: "chrome-local-translator",
    LIVE_CHAT_QUEUE_LIMIT: 100,
    LIVE_CHAT_SCAN_LIMIT: 24,
    LIVE_CHAT_TASK_TARGET_LIMIT: 200,
    LIVE_CHAT_CONCURRENCY: 2,
    LIVE_CHAT_CACHE_LIMIT: 2000,
    LIVE_CHAT_CACHE_BYTES: 2 * 1024 * 1024,
    DESCRIPTION_TRANSLATION_SESSION_ID: "video-description",
    CHANNEL_NAME_TRANSLATION_SESSION_ID: "channel-name",
    CHANNEL_DESCRIPTION_TRANSLATION_SESSION_ID: "channel-description",
    DEFAULT_DESCRIPTION_SETTINGS: Object.freeze({ translateVideoDescription: true }),
    DEFAULT_TITLE_SETTINGS: Object.freeze({
      titleTranslateEnabled: true,
      titleTranslateMain: true,
      titleTranslateSidebar: true,
      titleBatchSize: 30
    }),
    DEFAULT_CACHE_SETTINGS: Object.freeze({
      cacheEnabled: true,
      cacheCapacityMB: 50,
      cacheStrategy: "lru",
      cacheTitles: true,
      cacheComments: true,
      cacheSubtitles: true
    }),
    CACHE_CAPACITIES_MB: Object.freeze([25, 50, 100, 200]),
    TITLE_PROMPT_VERSION: "v2",
    CHAPTER_PROMPT_VERSION: "v1",
    COMMENT_PROMPT_VERSION: "v1",
    TITLE_BATCH_SIZES: Object.freeze([10, 20, 30, 50, 100]),
    COMMENT_TARGET_LANGUAGES: Object.freeze(["zh-CN", "zh-TW", "en", "ja", "ko"]),
    COMMENT_BATCH_SIZES: Object.freeze([10, 20, 30, 50, 100]),
    TRANSLATION_MODELS: Object.freeze({
      [DEEPSEEK_MODEL_ID]: "DeepSeek · V4.1 Flash",
      [GEMINI_3_1_FLASH_LITE_MODEL_ID]: "Gemini 3.1 Flash-Lite",
      [GEMINI_3_5_FLASH_LITE_MODEL_ID]: "Gemini 3.5 Flash-Lite",
      [GEMINI_3_8_FLASH_MODEL_ID]: "Gemini 3.8 Flash",
      [CHROME_LOCAL_MODEL_ID]: "Chrome 本地翻译",
      openai: "OpenAI",
      gemini: "Google Gemini",
      claude: "Claude"
    }),
    TARGET_LANGUAGES: Object.freeze([
      "zh-CN",
      "zh-TW",
      "en",
      "ja",
      "ko",
      "fr",
      "de",
      "es",
      "it",
      "pt",
      "ru",
      "ar",
      "hi"
    ]),
    TARGET_LANGUAGE: "zh-CN",
    TRANSLATION_FIDELITY_INSTRUCTION:
      "严格忠实于原文，不得擅自替换、补充或推断人物、团体、品牌、机构等专有名词。" +
      "仅在能够准确确认对应关系时使用官方名称或通用译名；无法确认时保留原文。" +
      "不得将陌生实体替换为更知名的相似实体。翻译准确性优先于语言流畅性。",
    API_TIMEOUT_MS: 25000,
    TEST_TIMEOUT_MS: 15000,
    TOKEN_WINDOW_MS: 90 * 1000,
    TOKEN_REFILL_THRESHOLD_MS: 30 * 1000,
    CAPTION_BODY_MAX_BYTES: 5 * 1024 * 1024,
    MAX_CAPTURE_CANDIDATES: 10,
    CAPTION_CACHE_MAX_CUES: 50000,
    CAPTION_CACHE_MAX_BYTES: 4 * 1024 * 1024,
    CACHE_PREFIX: "ystTranslation:",
    CACHE_INDEX_KEY: "ystTranslation:index",
    PARSER_VERSION: "v2",
    PROMPT_VERSION: "v3",
    LOG_MAX_ENTRIES: 200,
    LOG_MAX_BYTES: 200 * 1024,
    PAGE_BRIDGE_NAMESPACE: "YST_PAGE_BRIDGE",
    SESSION_STATES: STATES,
    ACTIVE_SESSION_STATES: Object.freeze([
      STATES.WAITING_FOR_PLAYER,
      STATES.WAITING_FOR_CAPTIONS,
      STATES.CAPTIONS_READY,
      STATES.TRANSLATING,
      STATES.ACTIVE
    ]),
    CHINESE_LANGUAGE_PATTERN: /^(?:zh(?:-|$)|cmn(?:-|$)|yue(?:-|$))/i,
    TRANSLATION_MODES: Object.freeze({
      TRANSLATE: "translate",
      PASSTHROUGH: "passthrough"
    }),
    PAGE_STATUS: STATES
  });
})();
