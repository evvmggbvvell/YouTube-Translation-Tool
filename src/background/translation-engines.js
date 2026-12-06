(function () {
  "use strict";

  const codes = YTT.Messages;
  const localErrors = {
    API_UNAVAILABLE: codes.LOCAL_TRANSLATION_UNAVAILABLE,
    DETECTOR_UNAVAILABLE: codes.LOCAL_TRANSLATION_UNAVAILABLE,
    DOWNLOAD_FAILED: codes.LOCAL_TRANSLATION_UNAVAILABLE,
    LANGUAGE_PAIR_UNAVAILABLE: codes.LOCAL_LANGUAGE_PAIR_UNAVAILABLE,
    SOURCE_UNDETERMINED: codes.LOCAL_LANGUAGE_UNDETERMINED,
    USER_GESTURE_REQUIRED: codes.LOCAL_LANGUAGE_PACK_REQUIRED,
    SESSION_DESTROYED: codes.TRANSLATION_REQUEST_ABORTED
  };

  function localFailure(result) {
    const code =
      result.code === "NEEDS_DOWNLOAD"
        ? result.status === "downloading"
          ? codes.LOCAL_LANGUAGE_PACK_DOWNLOADING
          : codes.LOCAL_LANGUAGE_PACK_REQUIRED
        : localErrors[result.code] || codes.TRANSLATION_REQUEST_FAILED;
    return { ok: false, code };
  }

  function createLocalAdapter(dispatcher) {
    return async function translateLocal(sender, options) {
      const result = await dispatcher.run(sender, options);
      if (!result.ok) {
        return result;
      }
      const translated = result.results.filter((item) => item.ok);
      const failed = result.results.find((item) => !item.ok);
      if (failed && (!options.allowPartial || translated.length === 0)) {
        return localFailure(failed);
      }
      const inputById = new Map((options.items || []).map(({ id, text }) => [id, text]));
      return {
        ok: true,
        data: {
          translations: translated.map(({ id, translation }) => ({
            id,
            translatedText: translation
          }))
        },
        cacheableIds: new Set(
          translated
            .filter(
              (item) => item.outcome === "translated" && item.translation !== inputById.get(item.id)
            )
            .map((item) => item.id)
        ),
        sameLanguageIds: new Set(
          translated
            .filter((item) => item.outcome === "same-language")
            .map((item) => item.id)
        ),
        finishReason: "stop"
      };
    };
  }

  const MAX_CLOUD_GLOBAL = 12;
  const MAX_CLOUD_TAB = 6;
  const activeCloudSlots = new Map();

  function acquireCloudSlot(tabId) {
    const normalizedTabId = Number.isInteger(tabId) ? tabId : -1;
    let tabCount = 0;
    for (const id of activeCloudSlots.values()) {
      if (id === normalizedTabId) {
        tabCount += 1;
      }
    }
    if (activeCloudSlots.size >= MAX_CLOUD_GLOBAL || tabCount >= MAX_CLOUD_TAB) {
      return false;
    }
    const token = {};
    activeCloudSlots.set(token, normalizedTabId);
    return token;
  }

  function releaseCloudSlot(token) {
    if (token && typeof token === "object") {
      activeCloudSlots.delete(token);
    }
  }

  function flightScope(modelId, sender) {
    if (modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID) {
      return JSON.stringify([sender?.documentId, sender?.tab?.url]);
    }
    if (modelId && modelId !== YTT.Constants.DEEPSEEK_MODEL_ID) {
      return modelId;
    }
    return undefined;
  }

  async function dispatchCloud(options) {
    const constants = YTT.Constants;
    const modelDef = constants.getModelDefinition(options?.modelId);
    if (!modelDef || !constants.isModelProtocolReady(modelDef.id)) {
      return { ok: false, code: codes.MODEL_UNAVAILABLE };
    }
    if (options.scenario && !constants.isModelSupportedInScenario(modelDef.id, options.scenario)) {
      return { ok: false, code: codes.MODEL_NOT_INTEGRATED };
    }
    if (modelDef.provider === constants.PROVIDERS.GEMINI) {
      if (!globalThis.YTT?.Gemini?.translate) {
        return { ok: false, code: codes.MODEL_UNAVAILABLE };
      }
      const result = await YTT.Gemini.translate({
        modelId: modelDef.id,
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
        temperature: options.temperature,
        maxOutputTokens: options.maxOutputTokens,
        structuredOutput: options.structuredOutput !== false,
        responseSchema: options.responseSchema,
        signal: options.signal,
        tabId: options.tabId,
        admission: options.admission,
        onDispatch: options.onDispatch
      });
      if (!result.ok) {
        return result;
      }
      return {
        ok: true,
        data: result.parsed,
        finishReason: result.finishReason
      };
    }
    if (modelDef.provider === constants.PROVIDERS.DEEPSEEK && typeof options.runDeepSeek === "function") {
      return options.runDeepSeek(modelDef);
    }
    return { ok: false, code: codes.MODEL_UNAVAILABLE };
  }

  YTT.TranslationEngines = Object.freeze({
    createLocalAdapter,
    flightScope,
    acquireCloudSlot,
    releaseCloudSlot,
    dispatchCloud
  });
})();
