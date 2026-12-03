(function () {
  "use strict";

  function createHandler({
    getSettings,
    getCommentSettings,
    validTranslationText,
    cacheIdentity,
    isTranslation,
    requestComment,
    shareTranslations
  }) {
    return async function translateComment(message, tabId = -1, postId, sender) {
      const constants = YTT.Constants;
      const codes = YTT.Messages;
      if (!validTranslationText(message.text, 20000)) {
        return { ok: false, code: codes.TRANSLATION_REQUEST_FAILED };
      }
      const text = message.text.trim();
      const [settings, commentSettings] = await Promise.all([getSettings(), getCommentSettings()]);
      if (
        message.targetLanguage !== commentSettings.commentTargetLanguage ||
        (message.modelId !== undefined && message.modelId !== settings.modelId)
      ) {
        return { ok: false, code: codes.TRANSLATION_REQUEST_ABORTED };
      }
      if (
        !constants.isModelSupportedInScenario(
          settings.modelId,
          constants.TRANSLATION_SCENARIOS.COMMENT
        )
      ) {
        return { ok: false, code: codes.MODEL_UNAVAILABLE };
      }
      const videoId = cacheIdentity(message.videoId);
      const commentId = cacheIdentity(message.commentId);
      const key = JSON.stringify([
        "comment",
        constants.COMMENT_PROMPT_VERSION,
        constants.cacheTranslationModel(settings.modelId),
        commentSettings.commentTargetLanguage,
        postId ? "post:" + postId : videoId,
        commentId,
        text
      ]);
      const prefs = await YTT.TranslationCache.settings();
      const epoch = YTT.TranslationCache.generation();
      const useCache = prefs.enabled && prefs.comment && (videoId || postId || commentId);
      if (useCache) {
        const hit = (await YTT.TranslationCache.read([key])).get(key);
        if (epoch === YTT.TranslationCache.generation() && isTranslation(hit)) {
          return { ok: true, translation: hit };
        }
      }
      return shareTranslations(
        [[key, { id: "comment" }]],
        epoch,
        async (_, signal) => {
          const response = await requestComment(
            settings.modelId,
            commentSettings.commentTargetLanguage,
            text,
            tabId,
            "comment",
            sender,
            signal
          );
          if (response.ok && response.cacheable !== false && useCache && !signal.aborted) {
            const current = await YTT.TranslationCache.settings();
            if (current.enabled && current.comment) {
              await YTT.TranslationCache.write(
                [{ key, update: () => response.translation }],
                current.maxBytes,
                epoch,
                signal
              );
            }
          }
          return response.ok
            ? {
                ok: true,
                data: { translations: [{ id: "comment", translatedText: response.translation }] }
              }
            : response;
        },
        undefined,
        undefined,
        false,
        YTT.TranslationEngines?.flightScope(settings.modelId, sender)
      ).then((response) =>
        response.ok
          ? { ok: true, translation: response.data.translations[0].translatedText }
          : response
      );
    };
  }

  YTT.CommentTranslation = Object.freeze({ createHandler });
})();
