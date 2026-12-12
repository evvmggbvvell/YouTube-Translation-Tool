(function () {
  "use strict";

  const codes = YTT.Messages;
  const protocol = YTT.LocalTranslationProtocol;
  const engine = YTT.LocalTranslator.createEngine({ maxTranslators: 4 });
  let active = null;
  let idleTimer;

  const currentRoute = () => protocol.route(location.href);
  // 仅保留当前文档内近期资源错误的语言上下文，不记录原文或译文。
  const failures = new Map();
  let version;
  let versionRequest;
  function remember(scope, result, targetLanguage) {
    if (!["NEEDS_DOWNLOAD", "USER_GESTURE_REQUIRED", "DOWNLOAD_FAILED"].includes(result.code)) {
      return;
    }
    versionRequest ??= YTT.LocalTranslator.resourceVersion().then((value) => {
      version = value;
    });
    const route = currentRoute();
    const source = result.sourceLanguage;
    const key = [scope, source, targetLanguage].join(":");
    failures.set(key, { scope, route, source, targetLanguage, expires: Date.now() + 60000 });
    if (failures.size > 40) {
      failures.delete(failures.keys().next().value);
    }
  }
  function clear(scope) {
    for (const [key, item] of failures) {
      if (item.scope === scope || item.route !== currentRoute() || item.expires < Date.now()) {
        failures.delete(key);
      }
    }
  }
  function relevant(scope) {
    clear();
    return [...failures.values()].filter(
      (item) => item.scope === scope || (scope === "page" && item.scope === "comment")
    );
  }
  function link(container, code, scope, language) {
    if (
      ![
        codes.LOCAL_LANGUAGE_PACK_REQUIRED,
        codes.LOCAL_LANGUAGE_PACK_DOWNLOADING,
        codes.LOCAL_TRANSLATION_UNAVAILABLE
      ].includes(code)
    ) {
      return;
    }
    const selected = relevant(scope);
    if (!selected.length && code === codes.LOCAL_TRANSLATION_UNAVAILABLE) {
      return;
    }
    const pairs = selected
      .filter((item) => item.source)
      .map((item) => [item.source, item.targetLanguage]);
    const detector = selected.some((item) => !item.source);
    const ids = new Set();

    const button = document.createElement("button");
    button.type = "button";
    button.className = "ytt-resource-link";
    button.dir = "auto";
    const ui = YTT.UILanguage;
    const label = (key) => (language ? ui.textFor(language, key) : ui.text(key));
    function renderLabel() {
      for (const [src, dst] of pairs) {
        const deps = YTT.LocalTranslator.requiredPacks(src, dst, version);
        if (deps.verified) {
          for (const pack of deps.packs) {
            ids.add(pack.id);
          }
        }
      }
      button.textContent = [
        ...ids,
        detector ? label("resources.detector") : "",
        label("settings.engine.manageLanguagePacks")
      ]
        .filter(Boolean)
        .join(" · ");
    }
    renderLabel();
    if (!version) {
      void versionRequest?.then(renderLabel);
    }
    button.style.cssText =
      "display:inline-block;pointer-events:auto;cursor:pointer;color:inherit;background:transparent;border:0;text-decoration:underline;font:inherit;white-space:normal;overflow-wrap:anywhere";
    const route = currentRoute();
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!event.isTrusted || route !== currentRoute()) {
        return;
      }
      const url = new URL(location.href);
      const videoId = url.pathname.startsWith("/live_chat")
        ? url.searchParams.get("v")
        : YTT.Utils.youtubeWatchId(url);
      chrome.runtime
        .sendMessage({ type: codes.OPEN_LOCAL_RESOURCES, pairs, detector, videoId: videoId || "" })
        .catch(() => {});
    });
    container.append(button);
  }
  YTT.LocalResourceActions = Object.freeze({
    link,
    clear,
    remember,
    hasPageFailure: () => relevant("page").length > 0
  });
  function cancelExpired() {
    clear();
    if (active && active.route !== currentRoute()) {
      active.controller.abort();
    }
  }

  addEventListener("yt-navigate-finish", cancelExpired);
  addEventListener("popstate", cancelExpired);
  addEventListener("pagehide", () => {
    failures.clear();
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
        if (!controller.signal.aborted && task.route === currentRoute()) {
          remember(message.scope || "page", result, message.targetLanguage);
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
      (message.scope !== undefined &&
        !["page", "comment", "draft", "chat-draft"].includes(message.scope)) ||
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
