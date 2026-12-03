(function () {
  "use strict";

  function resolveEngine(commentComposerModelId, globalModelId) {
    const constants = YTT.Constants;
    const fallback = constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID;
    return commentComposerModelId === constants.FOLLOW_GLOBAL_MODEL_ID
      ? Object.hasOwn(constants.TRANSLATION_MODELS, globalModelId)
        ? globalModelId
        : fallback
      : constants.isTranslationEngine(commentComposerModelId)
        ? commentComposerModelId
        : fallback;
  }

  function validCustomPrompt(value, limit) {
    return (
      typeof value === "string" &&
      value.length <= limit &&
      !/[^\P{Cc}\t\r\n]/u.test(value)
    );
  }

  function createHandler({ validTranslationText, requestComment }) {
    return async function translateComposerDraft(message, tabId, kind = "draft", sender) {
      const constants = YTT.Constants;
      if (!validTranslationText(message.text, constants.COMMENT_COMPOSER_TEXT_LIMIT)) {
        return { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_FAILED };
      }
      if (
        message.customPrompt !== undefined &&
        !validCustomPrompt(message.customPrompt, constants.COMPOSER_CUSTOM_PROMPT_LIMIT)
      ) {
        return { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_FAILED };
      }
      const enabledKey =
        kind === "chat-draft" ? "chatComposerEnabled" : "commentComposerEnabled";
      const fallback = constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID;
      const stored = await chrome.storage.local.get({
        [enabledKey]: true,
        commentComposerModelId: fallback,
        modelId: fallback,
        composerCustomPrompt: constants.DEFAULT_COMPOSER_CUSTOM_PROMPT
      });
      if (stored[enabledKey] === false) {
        return { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_FAILED };
      }
      const { commentComposerModelId, modelId: globalModelId } = stored;
      const modelId = resolveEngine(commentComposerModelId, globalModelId);
      const scenario =
        kind === "chat-draft"
          ? constants.TRANSLATION_SCENARIOS.LIVE_CHAT_DRAFT
          : constants.TRANSLATION_SCENARIOS.COMMENT_DRAFT;
      if (!constants.isModelSupportedInScenario(modelId, scenario)) {
        return { ok: false, code: YTT.Messages.MODEL_UNAVAILABLE };
      }
      if (modelId === constants.CHROME_LOCAL_MODEL_ID) {
        return requestComment(modelId, message.targetLanguage, message.text, tabId, kind, sender);
      }
      if (!constants.supportsComposerCustomPrompt(modelId)) {
        return requestComment(modelId, message.targetLanguage, message.text, tabId, kind);
      }
      const globalPrompt = constants.normalizeComposerCustomPrompt(stored.composerCustomPrompt);
      const oncePrompt = constants.normalizeComposerCustomPrompt(message.customPrompt);
      return requestComment(modelId, message.targetLanguage, message.text, tabId, kind, undefined, undefined, {
        globalPrompt,
        oncePrompt
      });
    };
  }

  YTT.ComposerDraft = Object.freeze({ createHandler, resolveEngine });
})();
