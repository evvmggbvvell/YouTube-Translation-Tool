(function () {
  "use strict";

  function postCacheKey(text, settings, truncated = false) {
    return JSON.stringify([
      truncated ? "post-snippet" : "post",
      YTT.Constants.POST_PROMPT_VERSION,
      YTT.Constants.cacheTranslationModel(settings.modelId),
      settings.targetLanguage,
      text
    ]);
  }

  function postPlaceholders(text) {
    return (text.match(/⟦YST\d+⟧/g) || []).join("");
  }

  function createHandler({
    getPostSettings,
    validTranslationText,
    isTranslation,
    requestComment,
    shareTranslations
  }) {
    return async function translateCommunityPosts(message, lookup, tabId, sender) {
      const codes = YTT.Messages;
      const texts = lookup ? message.texts : [message.text];
      if (
        !Array.isArray(texts) ||
        !texts.length ||
        texts.length > 20 ||
        !texts.every((text) => validTranslationText(text, 20000))
      ) {
        return { ok: false, code: codes.TRANSLATION_REQUEST_FAILED };
      }
      const settings = await getPostSettings();
      if (
        message.targetLanguage !== settings.targetLanguage ||
        message.modelId !== settings.modelId
      ) {
        return { ok: false, code: codes.TRANSLATION_REQUEST_ABORTED };
      }
      if (
        !YTT.Constants.isModelSupportedInScenario(
          settings.modelId,
          YTT.Constants.TRANSLATION_SCENARIOS.POST
        )
      ) {
        return { ok: false, code: codes.MODEL_UNAVAILABLE };
      }
      const cache = YTT.TranslationCache;
      const prefs = await cache.settings();
      const epoch = cache.generation();
      const truncated = message.truncated === true;
      const keys = texts.map((text) => postCacheKey(text, settings, truncated));
      const entries = prefs.enabled ? await cache.read(keys) : new Map();
      const hits = keys.map((key, index) => {
        const hit = entries.get(key);
        return epoch === cache.generation() &&
          isTranslation(hit) &&
          postPlaceholders(hit) === postPlaceholders(texts[index])
          ? hit
          : null;
      });
      if (lookup) {
        return { ok: true, translations: hits.map((hit) => (isTranslation(hit) ? hit : null)) };
      }
      if (isTranslation(hits[0])) {
        return { ok: true, translation: hits[0] };
      }

      const [key] = keys;
      const [text] = texts;
      const id = "post";
      const response = await shareTranslations(
        [[key, { id }]],
        epoch,
        async (_, signal) => {
          const result = await requestComment(
            settings.modelId,
            settings.targetLanguage,
            text,
            tabId,
            "post",
            sender,
            signal
          );
          if (!result.ok) {
            return result;
          }
          if (postPlaceholders(result.translation) !== postPlaceholders(text)) {
            return { ok: false, code: codes.TRANSLATION_INCOMPLETE };
          }
          const current = await cache.settings();
          if (result.cacheable !== false && prefs.enabled && current.enabled && !signal.aborted) {
            await cache.write(
              [{ key, update: () => result.translation }],
              current.maxBytes,
              epoch,
              signal
            );
          }
          return { ok: true, data: { translations: [{ id, translatedText: result.translation }] } };
        },
        undefined,
        undefined,
        false,
        YTT.TranslationEngines?.flightScope(settings.modelId, sender)
      );
      return response.ok
        ? { ok: true, translation: response.data.translations[0].translatedText }
        : response;
    };
  }

  YTT.CommunityPostTranslation = Object.freeze({ createHandler });
})();
