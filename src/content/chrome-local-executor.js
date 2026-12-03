(function () {
  "use strict";

  const codes = YTT.Messages;
  const protocol = YTT.LocalTranslationProtocol;
  const engine = YTT.LocalTranslator.createEngine({ maxTranslators: 4 });
  let active = null;
  let idleTimer;

  const currentRoute = () => protocol.route(location.href);
  function cancelExpired() {
    if (active && active.route !== currentRoute()) {
      active.controller.abort();
    }
  }

  addEventListener("yt-navigate-finish", cancelExpired);
  addEventListener("popstate", cancelExpired);
  addEventListener("pagehide", () => {
    clearTimeout(idleTimer);
    active?.controller.abort();
    engine.destroy();
  });

  function safeResult(id, result) {
    if (!result.ok) {
      return { id, ok: false, code: result.code, status: result.status };
    }
    return { id, ok: true, outcome: result.outcome, translation: result.translation };
  }

  async function run(message) {
    const controller = new AbortController();
    const task = { id: message.taskId, route: message.route, controller };
    clearTimeout(idleTimer);
    active = task;
    const timer = setTimeout(() => controller.abort(), message.deadline - Date.now());
    try {
      const results = [];
      for (const item of message.items) {
        cancelExpired();
        controller.signal.throwIfAborted();
        let result;
        try {
          result = await engine.translateGeneral({
            text: item.text,
            sourceLanguage: message.sourceLanguage,
            targetLanguage: message.targetLanguage,
            allowDownload: message.allowDownload && navigator.userActivation?.isActive === true,
            signal: controller.signal
          });
        } catch {
          result = { ok: false, code: "TRANSLATE_FAILED" };
        }
        results.push(safeResult(item.id, result));
      }
      cancelExpired();
      controller.signal.throwIfAborted();
      return { ok: true, taskId: message.taskId, route: message.route, results };
    } catch {
      return { ok: false, code: codes.TRANSLATION_REQUEST_ABORTED, taskId: message.taskId };
    } finally {
      clearTimeout(timer);
      active = null;
      idleTimer = setTimeout(() => engine.destroy(), 45000);
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.tab ||
      (sender.url && sender.url !== chrome.runtime.getURL("src/background/service-worker.js"))
    ) {
      return false;
    }
    if (message?.type === codes.CANCEL_CHROME_LOCAL_TRANSLATION) {
      if (active?.id === message.taskId) {
        active.controller.abort();
      }
      return false;
    }
    if (message?.type !== codes.RUN_CHROME_LOCAL_TRANSLATION) {
      return false;
    }
    const remaining = message.deadline - Date.now();
    if (
      active ||
      typeof message.taskId !== "string" ||
      message.taskId.length > 64 ||
      message.route !== currentRoute() ||
      !Number.isFinite(remaining) ||
      remaining <= 0 ||
      remaining > protocol.TASK_MS ||
      !YTT.Constants.TARGET_LANGUAGES.includes(message.targetLanguage) ||
      (message.sourceLanguage != null &&
        (typeof message.sourceLanguage !== "string" ||
          !/^[a-z0-9_-]{1,35}$/i.test(message.sourceLanguage))) ||
      !protocol.validItems(message.items)
    ) {
      reply({ ok: false, code: codes.LOCAL_TRANSLATION_BUSY, taskId: message.taskId });
      return false;
    }
    void run(message).then(reply);
    return true;
  });
})();
