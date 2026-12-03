(function () {
  "use strict";

  const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
  const GEMINI_KEY_FIELD = "geminiApiKey";
  const GEMINI_BUDGET_KEY = "yttGeminiBudget";
  const ACCESS_LEVEL = { accessLevel: "TRUSTED_CONTEXTS" };
  const MAX_GLOBAL_CONCURRENT = 8;
  const MAX_TAB_CONCURRENT = 4;

  let storageReady = null;
  let credentialQueue = Promise.resolve();
  const geminiRequests = new Map();

  function trustedStorage() {
    if (!storageReady) {
      storageReady = Promise.all([
        chrome.storage.local.setAccessLevel(ACCESS_LEVEL),
        chrome.storage.sync?.setAccessLevel(ACCESS_LEVEL),
        chrome.storage.session?.setAccessLevel?.(ACCESS_LEVEL)
      ]).catch((error) => {
        storageReady = null;
        throw error;
      });
    }
    return storageReady;
  }

  function withCredentials(operation) {
    const task = credentialQueue.then(() => trustedStorage()).then(operation);
    credentialQueue = task.catch(() => {});
    return task;
  }

  function normalizeApiKey(value) {
    return typeof value === "string" &&
      value.length <= 256 &&
      /^[A-Za-z0-9_.~-]{8,256}$/.test(value.trim())
      ? value.trim()
      : "";
  }

  async function storedApiKey() {
    const stored = await chrome.storage.local.get(GEMINI_KEY_FIELD);
    return normalizeApiKey(stored[GEMINI_KEY_FIELD]);
  }

  function apiKeyStatus() {
    return withCredentials(async () => ({
      ok: true,
      provider: YTT.Constants.PROVIDERS.GEMINI,
      configured: Boolean(await storedApiKey())
    }));
  }

  function updateApiKey(key) {
    const normalized = key ? normalizeApiKey(key) : "";
    if (key && !normalized) {
      return Promise.resolve({ ok: false, code: YTT.Messages.INVALID_API_KEY });
    }
    return withCredentials(async () => {
      if (normalized) {
        await chrome.storage.local.set({ [GEMINI_KEY_FIELD]: normalized });
      } else {
        await chrome.storage.local.remove(GEMINI_KEY_FIELD);
      }
      // 仅中止 Gemini 在途请求，不影响 DeepSeek 或 Chrome 本地任务。
      for (const controller of geminiRequests.keys()) {
        controller.abort();
      }
      return {
        ok: true,
        provider: YTT.Constants.PROVIDERS.GEMINI,
        configured: Boolean(normalized)
      };
    });
  }

  async function takeGeminiBudget(tabId, admission) {
    const now = Date.now();
    const stored = (await chrome.storage.session.get(GEMINI_BUDGET_KEY))[GEMINI_BUDGET_KEY];
    const global = stored?.global;
    const tabs = stored?.tabs || {};
    const tab = tabs[tabId];
    const refill = (bucket, capacity, interval) =>
      Math.min(
        capacity,
        (bucket?.tokens ?? capacity) + Math.max(0, now - (bucket?.at ?? now)) / interval
      );
    const globalTokens = refill(global, 120, 500);
    const tabTokens = refill(tab, 60, 1000);
    const activeInTab = [...geminiRequests.values()].filter((id) => id === tabId).length;
    if (
      globalTokens < 1 ||
      tabTokens < 1 ||
      geminiRequests.size >= MAX_GLOBAL_CONCURRENT ||
      activeInTab >= MAX_TAB_CONCURRENT
    ) {
      return false;
    }
    if (admission) {
      const rejected = await admission.reserve();
      if (rejected?.code) {
        return rejected;
      }
    }
    for (const [id, bucket] of Object.entries(tabs)) {
      if (now - bucket.at > 120000) {
        delete tabs[id];
      }
    }
    tabs[tabId] = { tokens: tabTokens - 1, at: now };
    await chrome.storage.session.set({
      [GEMINI_BUDGET_KEY]: { global: { tokens: globalTokens - 1, at: now }, tabs }
    });
    return true;
  }

  function resolveGeminiModel(modelId) {
    const def = YTT.Constants.getModelDefinition(modelId);
    if (!def || def.provider !== YTT.Constants.PROVIDERS.GEMINI || !def.apiModelId) {
      return null;
    }
    return def;
  }

  function computeMaxOutputTokens(modelDef, inputChars, requestedMax) {
    const limits = modelDef.maxOutputTokens || { default: 4096, max: 8192, thinkingHeadroom: 512 };
    const base =
      typeof requestedMax === "number" && requestedMax > 0
        ? requestedMax
        : Math.max(1024, Math.min(limits.default, Math.ceil(inputChars * 1.5)));
    return Math.min(limits.max, base + (limits.thinkingHeadroom || 0));
  }

  function buildGenerateRequestBody(modelDef, options) {
    const systemPrompt = typeof options.systemPrompt === "string" ? options.systemPrompt : "";
    const userPrompt = typeof options.userPrompt === "string" ? options.userPrompt : "";
    const inputChars = systemPrompt.length + userPrompt.length;
    const generationConfig = {
      temperature: typeof options.temperature === "number" ? options.temperature : 0.1,
      maxOutputTokens: computeMaxOutputTokens(modelDef, inputChars, options.maxOutputTokens)
    };
    if (modelDef.thinkingMode?.type === "level") {
      generationConfig.thinkingConfig = {
        thinkingLevel: modelDef.thinkingMode.thinkingLevel,
        includeThoughts: false
      };
    }
    if (options.structuredOutput !== false && modelDef.supportsStructuredOutput) {
      generationConfig.responseMimeType = "application/json";
      if (options.responseSchema) {
        generationConfig.responseSchema = options.responseSchema;
      }
    }
    const body = {
      contents: [
        {
          role: "user",
          parts: [{ text: userPrompt }]
        }
      ],
      generationConfig
    };
    if (systemPrompt) {
      body.systemInstruction = {
        parts: [{ text: systemPrompt }]
      };
    }
    return body;
  }

  function classifyHttp(status) {
    const codes = YTT.Messages;
    if (status === 401 || status === 403) {
      return codes.INVALID_API_KEY;
    }
    if (status === 404) {
      return codes.MODEL_UNAVAILABLE;
    }
    if (status === 429) {
      return codes.RATE_LIMITED;
    }
    if (status >= 500) {
      return codes.SERVICE_UNAVAILABLE;
    }
    return codes.TRANSLATION_REQUEST_FAILED;
  }

  function parseGenerateResponse(payload, { expectJson = true } = {}) {
    const codes = YTT.Messages;
    if (!payload || typeof payload !== "object") {
      return { ok: false, code: codes.TRANSLATION_JSON_INVALID };
    }
    if (payload.promptFeedback?.blockReason) {
      return { ok: false, code: codes.GEMINI_SAFETY_BLOCKED };
    }
    const candidate = Array.isArray(payload.candidates) ? payload.candidates[0] : null;
    if (!candidate) {
      return { ok: false, code: codes.TRANSLATION_JSON_INVALID };
    }
    const finishReason = candidate.finishReason;
    if (
      finishReason === "SAFETY" ||
      finishReason === "RECITATION" ||
      finishReason === "BLOCKLIST" ||
      finishReason === "PROHIBITED_CONTENT" ||
      finishReason === "SPII"
    ) {
      return { ok: false, code: codes.GEMINI_SAFETY_BLOCKED };
    }
    if (finishReason === "MAX_TOKENS") {
      return {
        ok: false,
        code: codes.TRANSLATION_OUTPUT_TRUNCATED,
        finishReason,
        splitRecommended: true
      };
    }
    const parts = Array.isArray(candidate.content?.parts) ? candidate.content.parts : [];
    const textParts = [];
    for (const part of parts) {
      // 严禁把思考内容作为译文输出。
      if (!part || part.thought === true) {
        continue;
      }
      if (typeof part.text === "string") {
        textParts.push(part.text);
      }
    }
    const text = textParts.join("");
    if (!text.trim()) {
      return { ok: false, code: codes.TRANSLATION_JSON_INVALID };
    }
    let parsed;
    if (expectJson) {
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        return { ok: false, code: codes.TRANSLATION_JSON_INVALID };
      }
    }
    return {
      ok: true,
      text,
      parsed,
      finishReason: finishReason === "STOP" ? "stop" : finishReason || "stop"
    };
  }

  async function fetchGemini(
    operation,
    { modelId, body, signal, tabId = -1, admission, onDispatch }
  ) {
    const codes = YTT.Messages;
    const modelDef = resolveGeminiModel(modelId);
    if (!modelDef) {
      return { code: codes.MODEL_UNAVAILABLE };
    }
    const encodedModel = encodeURIComponent(modelDef.apiModelId);
    const url =
      operation === "models.get"
        ? GEMINI_API_BASE + encodedModel
        : operation === "generateContent"
          ? GEMINI_API_BASE + encodedModel + ":generateContent"
          : "";
    if (!url) {
      return { code: codes.TRANSLATION_REQUEST_FAILED };
    }

    const started = await withCredentials(async () => {
      const key = await storedApiKey();
      if (!key) {
        return { code: codes.EMPTY_API_KEY };
      }
      if (typeof body === "string" && body.includes(key)) {
        return { code: codes.TRANSLATION_REQUEST_FAILED };
      }
      if (signal?.aborted) {
        return { code: codes.TRANSLATION_REQUEST_ABORTED };
      }
      const cloudSlot = YTT.TranslationEngines?.acquireCloudSlot?.(tabId);
      if (cloudSlot === false) {
        return { code: codes.RATE_LIMITED };
      }
      let accepted;
      try {
        accepted = await takeGeminiBudget(tabId, admission);
      } catch (error) {
        YTT.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
        throw error;
      }
      if (accepted !== true) {
        YTT.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
        return accepted || { code: codes.RATE_LIMITED };
      }
      if (signal?.aborted || (admission && !(await admission.current())) || signal?.aborted) {
        YTT.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
        return { code: codes.TRANSLATION_REQUEST_ABORTED };
      }

      const controller = new AbortController();
      const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      geminiRequests.set(controller, tabId);
      const result = (async () => {
        try {
          onDispatch?.(modelDef.apiModelId);
          const response = await fetch(url, {
            method: operation === "models.get" ? "GET" : "POST",
            headers: {
              ...(body === undefined ? {} : { "Content-Type": "application/json" }),
              "x-goog-api-key": key
            },
            body,
            credentials: "omit",
            redirect: "error",
            cache: "no-store",
            referrerPolicy: "no-referrer",
            signal: requestSignal
          });
          if (response.ok) {
            let payload;
            try {
              payload = await response.json();
            } catch (error) {
              if (requestSignal.aborted) {
                throw error;
              }
              return { code: codes.TRANSLATION_JSON_INVALID };
            }
            if (requestSignal.aborted) {
              return {
                code: controller.signal.aborted
                  ? codes.TRANSLATION_REQUEST_ABORTED
                  : codes.TRANSLATION_TIMEOUT
              };
            }
            if (JSON.stringify(payload)?.normalize("NFC").includes(key)) {
              return { code: codes.TRANSLATION_JSON_INVALID };
            }
            return { ok: true, status: response.status, payload };
          }
          await response.body?.cancel();
          let retryAfterMs;
          if (response.status === 429) {
            const header = response.headers?.get("Retry-After");
            const wait = /^\d{1,10}$/.test(header || "")
              ? Number(header) * 1000
              : Date.parse(header) - Date.now();
            if (Number.isFinite(wait) && wait > 0) {
              retryAfterMs = wait;
            }
          }
          return {
            ok: false,
            status: response.status,
            ...(retryAfterMs ? { retryAfterMs } : {})
          };
        } catch (error) {
          return {
            code: controller.signal.aborted
              ? codes.TRANSLATION_REQUEST_ABORTED
              : signal?.aborted
                ? codes.TRANSLATION_TIMEOUT
                : codes.NETWORK_ERROR
          };
        } finally {
          geminiRequests.delete(controller);
          YTT.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
        }
      })();
      return { result };
    });

    return started.result || started;
  }

  async function translate(options) {
    const codes = YTT.Messages;
    const modelDef = resolveGeminiModel(options.modelId);
    if (!modelDef) {
      return { ok: false, code: codes.MODEL_UNAVAILABLE };
    }
    const body = JSON.stringify(buildGenerateRequestBody(modelDef, options));
    const response = await fetchGemini("generateContent", {
      modelId: modelDef.id,
      body,
      signal: options.signal,
      tabId: options.tabId ?? -1,
      admission: options.admission,
      onDispatch: options.onDispatch
    });
    if (response.code) {
      const code = options.signal?.aborted ? codes.TRANSLATION_REQUEST_ABORTED : response.code;
      return { ok: false, code, retryable: code === codes.NETWORK_ERROR };
    }
    if (!response.ok) {
      const httpCode = classifyHttp(response.status);
      return {
        ok: false,
        code: httpCode,
        status: response.status,
        retryable: httpCode === codes.RATE_LIMITED || httpCode === codes.SERVICE_UNAVAILABLE,
        ...(response.retryAfterMs ? { retryAfterMs: response.retryAfterMs } : {})
      };
    }
    return parseGenerateResponse(response.payload, {
      expectJson: options.structuredOutput !== false
    });
  }

  async function testConnection(modelId, { tabId = -1, includeGenerationTest = false } = {}) {
    const codes = YTT.Messages;
    const targetModelId = modelId || YTT.Constants.DEFAULT_GEMINI_MODEL_ID;
    const modelDef = resolveGeminiModel(targetModelId);
    if (!modelDef) {
      return { ok: false, code: codes.MODEL_UNAVAILABLE };
    }
    const signal = AbortSignal.timeout(YTT.Constants.TEST_TIMEOUT_MS);
    const metaResponse = await fetchGemini("models.get", {
      modelId: modelDef.id,
      signal,
      tabId
    });
    if (metaResponse.code) {
      return {
        ok: false,
        code:
          metaResponse.code === codes.TRANSLATION_TIMEOUT
            ? codes.REQUEST_TIMEOUT
            : metaResponse.code,
        modelCheckOk: false,
        generationCheckOk: false
      };
    }
    if (!metaResponse.ok) {
      const code = classifyHttp(metaResponse.status);
      return {
        ok: false,
        code: code === codes.TRANSLATION_REQUEST_FAILED ? codes.NETWORK_ERROR : code,
        modelCheckOk: false,
        generationCheckOk: false
      };
    }
    const returnedName = metaResponse.payload?.name;
    if (
      typeof returnedName === "string" &&
      returnedName &&
      !returnedName.endsWith("/" + modelDef.apiModelId)
    ) {
      return {
        ok: false,
        code: codes.MODEL_UNAVAILABLE,
        modelCheckOk: false,
        generationCheckOk: false
      };
    }
    if (!includeGenerationTest) {
      return {
        ok: true,
        code: codes.CONNECTION_OK,
        modelId: modelDef.id,
        modelCheckOk: true,
        generationCheckOk: null
      };
    }

    const genSignal = AbortSignal.timeout(YTT.Constants.TEST_TIMEOUT_MS);
    const genResult = await translate({
      modelId: modelDef.id,
      systemPrompt: 'Translate the input text to Japanese. Return JSON: {"translation":"..."}',
      userPrompt: "Hello",
      maxOutputTokens: 128,
      structuredOutput: true,
      signal: genSignal,
      tabId
    });
    if (!genResult.ok) {
      return {
        ok: false,
        code:
          genResult.code === codes.TRANSLATION_TIMEOUT ? codes.REQUEST_TIMEOUT : genResult.code,
        modelId: modelDef.id,
        modelCheckOk: true,
        generationCheckOk: false
      };
    }
    const valid =
      genResult.parsed &&
      typeof genResult.parsed === "object" &&
      typeof genResult.parsed.translation === "string" &&
      Boolean(genResult.parsed.translation.trim());
    return valid
      ? {
          ok: true,
          code: codes.CONNECTION_OK,
          modelId: modelDef.id,
          modelCheckOk: true,
          generationCheckOk: true
        }
      : {
          ok: false,
          code: codes.TRANSLATION_JSON_INVALID,
          modelId: modelDef.id,
          modelCheckOk: true,
          generationCheckOk: false
        };
  }

  YTT.Gemini = Object.freeze({
    apiKeyStatus,
    normalizeApiKey,
    updateApiKey,
    buildGenerateRequestBody,
    parseGenerateResponse,
    classifyHttp,
    fetchGemini,
    translate,
    testConnection
  });
})();
