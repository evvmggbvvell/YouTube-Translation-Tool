(function () {
  "use strict";

  function systemPrompt(strict, targetLanguage = YTT.Constants.TARGET_LANGUAGE) {
    var target =
      targetLanguage === YTT.Constants.TARGET_LANGUAGE
        ? "简体中文，包括繁体中文转换为简体中文"
        : YTT.Utils.languageLabel(targetLanguage) + " (" + targetLanguage + ")";
    return (
      "你是一名专业影视字幕翻译员。请自动识别输入字幕的原始语言，并将 itemsToTranslate 中每条字幕翻译或转换成自然、准确、简洁的" +
      target +
      "。严格要求：结合前后文理解口语、省略句和不完整句；保持人物语气、疑问、命令、讽刺和感叹；人名、团体名、节目名、品牌名和专有名词前后一致；正确处理英语、韩语、日语及其他语言；音乐、笑声、环境音和说话人标记应合理翻译；translatedText 只放译文，不得拼接原文、逐词对照、重复原文或加入说明（专有名词和必要缩写除外）；不审查、不删减、不解释、不总结；不合并、不拆分字幕；每个输出 id 必须逐字复制本次 itemsToTranslate 中对应字幕的 id，禁止自造、简写或照抄其他条目的 id；输出数量、ID 和顺序必须与 itemsToTranslate 完全一致；不返回 contextBefore 和 contextAfter；不输出 Markdown；只输出严格 JSON 对象；根字段必须是 translations；每一项只能包含 id 和 translatedText。" +
      (strict
        ? "上一次输出未通过格式、ID 或译文校验。本次禁止任何额外文字或字段，必须输出可被 JSON.parse 直接解析且完全匹配本次输入 ID 的 JSON 对象，逐条检查译文不夹带原文。"
        : "")
    );
  }

  function hasCopiedSource(translations, items, targetLanguage = YTT.Constants.TARGET_LANGUAGE) {
    return translations.some(function (item, index) {
      var source = items[index].text.trim().replace(/\s+/g, " "),
        output = item.translatedText.replace(/\s+/g, " ");
      return (
        /[a-z]/i.test(source) &&
        source.length >= 25 &&
        source.split(/\s+/).length >= 5 &&
        (output === source ||
          (output.includes(source) && targetLanguage === "zh-CN" && /[\u3400-\u9fff]/.test(output)))
      );
    });
  }

  function validateResult(data, items, strict, targetLanguage, finish) {
    var validation = YTT.Utils.validateTranslations(data, items);
    if (validation.ok && hasCopiedSource(validation.translations, items, targetLanguage)) {
      return {
        ok: false,
        code: YTT.Messages.TRANSLATION_INCOMPLETE,
        finishReason: finish,
        correctable: !strict,
        splitRecommended: true
      };
    }
    return validation.ok
      ? {
          ok: true,
          data: { translations: validation.translations },
          finishReason: finish
        }
      : {
          ok: false,
          code: validation.code,
          finishReason: finish,
          correctable: !strict && validation.code === YTT.Messages.TRANSLATION_ID_MISMATCH,
          splitRecommended: true
        };
  }

  function createHandler({
    hasOnlyFields,
    validTranslationText,
    getSettings,
    descriptorKey,
    matchesDescriptor,
    cacheGet,
    mergeSubtitleEntry,
    isTranslation,
    shareTranslations,
    apiAttempt,
    serviceLog,
    sharedTranslationRequests,
    externalStore
  }) {
    function validBatch(message) {
      const items = message.itemsToTranslate;
      const validCue = (item) =>
        hasOnlyFields(item, ["id", "text"]) &&
        typeof item.id === "string" &&
        /^cue-\d{6}$/.test(item.id) &&
        validTranslationText(item.text, 20000);
      return (
        Array.isArray(items) &&
        items.length > 0 &&
        items.length <= 15 &&
        items.every(validCue) &&
        items.reduce((length, item) => length + item.text.length, 0) <= 20000 &&
        new Set(items.map(({ id }) => id)).size === items.length &&
        [message.contextBefore, message.contextAfter].every(
          (context) =>
            context === undefined ||
            (Array.isArray(context) && context.length <= 2 && context.every(validCue))
        )
      );
    }

    async function requestSubtitleBatch(
      settings,
      message,
      signal,
      tabId,
      context,
      requestShort,
      sender
    ) {
      const requestMessage = {
        ...message,
        scenario: YTT.Constants.TRANSLATION_SCENARIOS.SUBTITLE
      };
      if (settings.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID) {
        return apiAttempt(settings, requestMessage, false, signal, undefined, tabId, undefined, sender);
      }
      await serviceLog(
        tabId,
        context,
        "info",
        "translation-api-request",
        "正在请求 DeepSeek 翻译",
        "",
        {
          requestedCount: message.itemsToTranslate.length,
          requestId: requestShort,
          modelId: settings.modelId
        }
      );
      var result = await apiAttempt(settings, requestMessage, false, signal, undefined, tabId),
        retryCount = 0;
      if (result.correctable && !signal.aborted) {
        retryCount++;
        await serviceLog(
          tabId,
          context,
          "warn",
          "translation-batch-retry",
          "模型返回格式、ID 或译文未通过校验，正在严格纠正一次",
          result.code,
          {
            retryCount: retryCount,
            requestId: requestShort
          }
        );
        result = await apiAttempt(settings, requestMessage, true, signal, undefined, tabId);
      } else if (
        !signal.aborted &&
        ((result.retryable &&
          [
            YTT.Messages.RATE_LIMITED,
            YTT.Messages.SERVICE_UNAVAILABLE,
            YTT.Messages.NETWORK_ERROR
          ].indexOf(result.code) >= 0) ||
          result.finishReason === "insufficient_system_resource")
      ) {
        retryCount++;
        await serviceLog(
          tabId,
          context,
          "warn",
          "translation-batch-retry",
          "模型请求失败，正在有限重试",
          result.code,
          {
            retryCount: retryCount,
            requestId: requestShort
          }
        );
        await YTT.Utils.sleep(result.code === YTT.Messages.RATE_LIMITED ? 1500 : 1000);
        if (!signal.aborted) {
          result = await apiAttempt(settings, requestMessage, false, signal, undefined, tabId);
        }
      }
      if (signal.aborted) {
        await serviceLog(
          tabId,
          context,
          "info",
          "translation-api-aborted",
          "API request aborted",
          YTT.Messages.TRANSLATION_REQUEST_ABORTED,
          { requestId: requestShort }
        );
        return {
          ok: false,
          code: YTT.Messages.TRANSLATION_REQUEST_ABORTED,
          aborted: true
        };
      }
      await serviceLog(
        tabId,
        context,
        result.ok ? "success" : "warn",
        "translation-api-response",
        result.ok ? "DeepSeek 翻译响应校验通过" : "API request failed",
        result.ok ? "" : result.code,
        {
          requestedCount: message.itemsToTranslate.length,
          finishReason: result.finishReason || "",
          retryCount: retryCount,
          requestId: requestShort,
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID
        }
      );
      return result;
    }

    return async function translateBatch(message, sender, playback) {
      var tabId = sender.tab.id,
        context = {
          videoId: String(message.videoId || ""),
          sessionIdShort: YTT.Utils.shortId(message.sessionId),
          generation: Number.isInteger(message.generation) ? message.generation : 0
        },
        requestShort = YTT.Utils.shortId(message.requestId);
      if (!validBatch(message)) {
        return {
          ok: false,
          code: YTT.Messages.TRANSLATION_REQUEST_FAILED
        };
      }
      const requestKey = tabId + ":" + String(message.requestId || "");
      const subscription = sharedTranslationRequests.register(
        tabId,
        message.requestId,
        message.sessionId
      );
      if (!subscription) {
        return { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_FAILED };
      }
      const aborted = { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_ABORTED, aborted: true };
      const signal = playback
        ? AbortSignal.any([subscription.signal, playback.signal])
        : subscription.signal;
      const canUsePlayback = async () =>
        !signal.aborted && (!playback || (await playback.verify())) && !signal.aborted;
      try {
        if (playback && !(await canUsePlayback())) {
          return aborted;
        }
        const descriptor = message.descriptor;
        const isExternal = descriptor && descriptor.sourceType === "external";
        const key = descriptorKey(descriptor);
        const cache = YTT.TranslationCache;
        const extStore = isExternal
          ? externalStore || YTT.ExternalSubtitleStore?.createStore?.()
          : null;
        const epoch = isExternal && extStore ? extStore.externalGeneration() : cache.generation();
        const filesEpoch = isExternal && extStore ? extStore.externalFilesGeneration() : 0;
        const bindingEpoch = extStore?.bindingRevision(descriptor.videoId);
        const revision =
          isExternal && extStore ? extStore.externalRevision(key) : cache.revision(key);
        var settings = await getSettings();
      if (
        !YTT.Constants.isModelSupportedInScenario(
          settings.modelId,
          YTT.Constants.TRANSLATION_SCENARIOS.SUBTITLE
        )
      ) {
        return { ok: false, code: YTT.Messages.MODEL_UNAVAILABLE };
      }
        // Prevent a request from the previous session from caching a different target language.
        if (
          message.targetLanguage !== undefined &&
          message.targetLanguage !== settings.targetLanguage
        ) {
          return { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_ABORTED };
        }
        const validDescriptor = matchesDescriptor(descriptor, message, settings);
        if (
          (playback || settings.modelId === YTT.Constants.CHROME_LOCAL_MODEL_ID) &&
          !validDescriptor
        ) {
          return { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_ABORTED };
        }
        const prefs = await cache.settings();
        const readEpoch =
          isExternal && extStore ? extStore.externalGeneration() : cache.generation();
        const readRevision =
          isExternal && extStore ? extStore.externalRevision(key) : cache.revision(key);
        const stored = validDescriptor ? await cacheGet(descriptor, prefs) : null;
        const currentRead =
          readEpoch ===
            (isExternal && extStore ? extStore.externalGeneration() : cache.generation()) &&
          readRevision ===
            (isExternal && extStore ? extStore.externalRevision(key) : cache.revision(key)) &&
          (!extStore ||
            (filesEpoch === extStore.externalFilesGeneration() &&
              bindingEpoch === extStore.bindingRevision(descriptor.videoId)));
        const hits = new Map();
        const items = message.itemsToTranslate.map((item) => {
          const entry = stored?.translations?.[item.id];
          if (currentRead && isTranslation(entry)) {
            hits.set(item.id, entry);
          }
          // 字幕按轨道与 Cue 去重。缺少可信轨道身份的旧调用仍可直接翻译。
          return [
            JSON.stringify([
              validDescriptor ? key : requestKey,
              revision,
              filesEpoch,
              bindingEpoch,
              item.id,
              item.text
            ]),
            item
          ];
        });
        const response = await shareTranslations(
          items,
          epoch,
          async (missing, sharedSignal) => {
            if (playback && !(await canUsePlayback())) {
              return aborted;
            }
            const result = await requestSubtitleBatch(
              settings,
              { ...message, itemsToTranslate: missing },
              sharedSignal,
              tabId,
              context,
              requestShort,
              sender
            );
            if (
              result.ok &&
              validDescriptor &&
              prefs.enabled &&
              prefs.subtitle &&
              !sharedSignal.aborted
            ) {
              const current = await cache.settings();
              if (
                current.enabled &&
                current.subtitle &&
                !sharedSignal.aborted &&
                (!playback || (await canUsePlayback())) &&
                !sharedSignal.aborted
              ) {
                await mergeSubtitleEntry(
                  descriptor,
                  key,
                  Object.fromEntries(
                    result.data.translations
                      .filter(({ id }) => !result.cacheableIds || result.cacheableIds.has(id))
                      .map(({ id, translatedText }) => [id, translatedText])
                  ),
                  null,
                  current,
                  {
                    epoch,
                    filesEpoch,
                    bindingEpoch,
                    revision,
                    signal: playback ? AbortSignal.any([sharedSignal, signal]) : sharedSignal
                  }
                );
              }
            }
            return result;
          },
          signal,
          hits,
          true,
          YTT.TranslationEngines?.flightScope(settings.modelId, sender)
        );
        if (playback && !(await canUsePlayback())) {
          return aborted;
        }
        if (response.ok && response.data.translations.length !== items.length) {
          return { ok: false, code: YTT.Messages.TRANSLATION_INCOMPLETE, splitRecommended: true };
        }
        return response;
      } finally {
        subscription.release();
      }
    };
  }

  YTT.SubtitleTranslation = Object.freeze({ createHandler, systemPrompt, validateResult });
})();
