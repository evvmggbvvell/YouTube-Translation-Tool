(function () {
  "use strict";

  const codes = YTT.Messages;
  const constants = YTT.Constants;
  const localTranslator = YTT.LocalTranslator;
  const { limits: cloudLimits, bodyText, clearlyTarget } = YTT.LiveChatCloudProtocol;
  const isCloud = () =>
    Boolean(
      constants.getModelDefinition(engine)?.requiresCredential &&
        constants.isModelSupportedInScenario(
          engine,
          constants.TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE
        )
    );
  const rendererSelector = "yt-live-chat-renderer";
  const headerSelector = "yt-live-chat-header-renderer";
  const messageItemSelector =
    "yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-membership-item-renderer";
  const hiddenSelector = '[hidden], [aria-hidden="true"], [inert]';
  const ownedClass = "ytt-live-chat-header-controls";
  const scrollerSelector = "#item-scroller";
  const translationClass = "ytt-live-chat-translation";
  const toggleClass = "ytt-live-chat-original-toggle";
  const replacedAttr = "data-ytt-chat-replaced";
  const showOriginalAttr = "data-ytt-chat-show-original";
  const queueLimit = constants.LIVE_CHAT_QUEUE_LIMIT;
  const scanLimit = constants.LIVE_CHAT_SCAN_LIMIT;
  const targetLimit = constants.LIVE_CHAT_TASK_TARGET_LIMIT;
  const maxConcurrency = constants.LIVE_CHAT_CONCURRENCY;
  const cacheLimit = constants.LIVE_CHAT_CACHE_LIMIT;
  const cacheBytes = constants.LIVE_CHAT_CACHE_BYTES;
  const failureCooldownMs = 30000;

  function visible(node) {
    return Boolean(
      node && !node.closest(hiddenSelector) && node.checkVisibility?.({ visibilityProperty: true })
    );
  }

  function readLiveContext() {
    const url = new URL(location.href);
    if (url.pathname !== "/live_chat" && url.pathname !== "/live_chat_replay") {
      return { kind: "unsupported" };
    }
    const kind = url.pathname === "/live_chat_replay" ? "replay" : "live";
    let videoId = url.searchParams.get("v");
    if (window !== window.top) {
      try {
        const watchId = YTT.Utils.youtubeWatchId(new URL(window.top.location.href));
        if (window.parent !== window.top || !watchId || (videoId !== null && videoId !== watchId)) {
          return { kind: "unsupported" };
        }
        videoId = watchId;
      } catch {
        return { kind: "unsupported" };
      }
    }
    return { kind, videoId };
  }

  YTT.installChatContextDebug?.(readLiveContext);
  const owner = readLiveContext();
  if (owner.kind === "unsupported") {
    return;
  }

  function isCurrentLiveContext() {
    const current = readLiveContext();
    return current.kind === owner.kind && current.videoId === owner.videoId;
  }

  async function send(type, fields = {}) {
    try {
      return await chrome.runtime.sendMessage({ type, ...fields });
    } catch {
      return null;
    }
  }

  let enabled = false;
  let engine = constants.CHROME_LOCAL_MODEL_ID;
  let selection = engine;
  let cloudSessionId;
  let activeCloudIdentity;
  let cachedBytes = 0;
  const encoder = new TextEncoder();
  let targetLanguage = constants.TARGET_LANGUAGE;
  let settingsReady = false;
  let settingsRevision = 0;
  let resetRevision = 0;
  let generation = 0;
  let activeCount = 0;
  let toolbar = null;
  let reconcileFrame = null;

  // 有界任务队列与同文合并/近期缓存
  const queue = [];
  const inFlightByKey = new Map();
  const recentTranslations = new Map();
  const messageStates = new Map();
  let failedMessages = new WeakMap();
  let autoIntervalMs = constants.liveChatAutoInterval();
  let timerIntervalMs;
  let autoTimer;
  let foreground = false;
  let foregroundRevision = 0;
  let autoRunning = false;

  let feedbackTimer;
  let feedback;
  let uiLanguage;
  let activeRenderer = null;
  let activeScroller = null;
  let suspended = false;

  const stats = {
    detected: 0,
    fullScans: 0,
    autoTicks: 0,
    enqueued: 0,
    localRequests: 0,
    rendered: 0,
    cacheHits: 0,
    eligible: 0,
    translated: 0,
    deduped: 0,
    droppedOverflow: 0,
    droppedStale: 0,
    maxQueueLength: 0,
    maxCached: 0,
    maxActive: 0,
    cloudRequests: 0,
    cloudItems: 0
  };

  function evictCached(key) {
    const entry = recentTranslations.get(key);
    if (entry) {
      cachedBytes -= entry.bytes;
      recentTranslations.delete(key);
    }
  }

  function rememberTranslation(key, entry) {
    evictCached(key);
    const saved = {
      ...entry,
      bytes: encoder.encode(key + entry.translation).length
    };
    if (saved.bytes > cacheBytes) {
      return;
    }
    recentTranslations.set(key, saved);
    cachedBytes += saved.bytes;
    while (recentTranslations.size > cacheLimit || cachedBytes > cacheBytes) {
      evictCached(recentTranslations.keys().next().value);
    }
    stats.maxCached = Math.max(stats.maxCached, recentTranslations.size);
  }

  function extractMessageData(itemElement) {
    const messageEl = itemElement?.querySelector("#message");
    if (!messageEl) {
      return null;
    }
    const textParts = [];
    const emojis = [];
    const cloudParts = isCloud() ? [] : null;
    let signature = "";
    for (let child = messageEl.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === Node.TEXT_NODE) {
        const val = String(child.nodeValue || "");
        if (val) {
          textParts.push(val);
          cloudParts?.push(val);
          signature += "T:" + val + "|";
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.classList.contains(translationClass) || child.classList.contains(toggleClass)) {
          continue;
        }
        if (child.tagName === "IMG") {
          const alt = child.getAttribute("alt") || "";
          const src = child.getAttribute("src") || "";
          emojis.push({
            src,
            alt,
            className: child.className,
            tooltip: child.getAttribute("shared-tooltip-text") || ""
          });
          signature += "E:" + alt + ":" + src + "|";
        } else {
          const inner = String(child.textContent || "");
          if (inner) {
            textParts.push(inner);
            if (
              !child.matches("a, #author-name, #timestamp, #purchase-amount") &&
              !child.querySelector("a, #author-name, #timestamp, #purchase-amount")
            ) {
              cloudParts?.push(inner);
            } else {
              cloudParts?.push(" ");
            }
            signature += "N:" + inner + "|";
          }
        }
      }
    }
    const text = textParts.join(" ").replace(/\s+/g, " ").trim();
    const authorName =
      itemElement.querySelector("#author-name")?.childNodes?.[0]?.nodeValue?.trim() ||
      itemElement.querySelector("#author-name")?.textContent?.trim() ||
      "";
    const id = itemElement.getAttribute("id") || "";
    return {
      itemElement,
      messageEl,
      id,
      text,
      originalText: textParts.join(""),
      cloudText: cloudParts ? bodyText(cloudParts.join("")) : "",
      authorName,
      emojis,
      signature: JSON.stringify([id, authorName, signature])
    };
  }

  function intersectsScroller(item, margin = 0) {
    if (!activeScroller?.contains(item) || !visible(item)) {
      return false;
    }
    const rect = item.getBoundingClientRect();
    const box = activeScroller.getBoundingClientRect();
    const top = box.top + activeScroller.clientTop;
    const left = box.left + activeScroller.clientLeft;
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > Math.max(0, top - margin) &&
      rect.top < Math.min(innerHeight, top + activeScroller.clientHeight + margin) &&
      rect.right > Math.max(0, left) &&
      rect.left < Math.min(innerWidth, left + activeScroller.clientWidth)
    );
  }

  function currentMessage(data) {
    if (!activeScroller?.contains(data.itemElement)) {
      return false;
    }
    const current = extractMessageData(data.itemElement);
    return current?.messageEl === data.messageEl && current.signature === data.signature;
  }

  function frameVisible() {
    if (suspended || !isCurrentLiveContext()) {
      return false;
    }
    if (window === window.top) {
      return true;
    }
    try {
      const frame = window.frameElement;
      const parent = window.top.document;
      const fullscreen = parent.fullscreenElement;
      return (
        parent.visibilityState === "visible" &&
        (!fullscreen || fullscreen.contains(frame)) &&
        visible(frame) &&
        !frame.closest("ytd-live-chat-frame[collapsed]") &&
        frame.clientWidth > 0 &&
        frame.clientHeight > 0
      );
    } catch {
      return false;
    }
  }

  function restoreMessageElement(itemElement) {
    const state = messageStates.get(itemElement);
    if (state) {
      state.translationNode?.remove();
      state.toggleNode?.remove();
      state.messageEl?.removeAttribute(replacedAttr);
      state.messageEl?.removeAttribute(showOriginalAttr);
      messageStates.delete(itemElement);
    }
    for (const node of itemElement.querySelectorAll(`.${translationClass}, .${toggleClass}`)) {
      node.remove();
    }
    const msg = itemElement.querySelector("#message");
    msg?.removeAttribute(replacedAttr);
    msg?.removeAttribute(showOriginalAttr);
  }

  function restoreAllMessages() {
    for (const itemElement of [...messageStates.keys()]) {
      restoreMessageElement(itemElement);
    }
    for (const msg of document.querySelectorAll(`#message[${replacedAttr}]`)) {
      msg.removeAttribute(replacedAttr);
      msg.removeAttribute(showOriginalAttr);
    }
    for (const node of document.querySelectorAll(`.${translationClass}, .${toggleClass}`)) {
      node.remove();
    }
  }

  function applyTranslationToMessage(data, result) {
    const { itemElement, messageEl, signature, emojis } = data;
    if (!currentMessage(data)) {
      stats.droppedStale++;
      return;
    }
    if (!result?.ok || !result.translation || result.translation.trim() === data.text.trim()) {
      return;
    }

    restoreMessageElement(itemElement);

    const translationNode = document.createElement("span");
    translationNode.className = translationClass;
    translationNode.dir = "auto";
    translationNode.lang = targetLanguage;
    translationNode.textContent = result.translation;

    // 保留原文中的自定义表情图片副本，使译文展示时表情同样可见；原始 #message 节点完好保留
    for (const emoji of emojis) {
      if (emoji.src) {
        const img = document.createElement("img");
        img.className = emoji.className || "emoji yt-formatted-string";
        img.src = emoji.src;
        img.alt = emoji.alt;
        img.draggable = false;
        if (emoji.tooltip) {
          img.setAttribute("shared-tooltip-text", emoji.tooltip);
        }
        translationNode.append(" ", img);
      }
    }

    const toggleNode = document.createElement("button");
    toggleNode.type = "button";
    toggleNode.className = toggleClass;

    const state = {
      signature,
      messageEl,
      translationNode,
      toggleNode,
      result,
      showingOriginal: false
    };
    syncMessageLabel(state);

    toggleNode.addEventListener("click", (event) => {
      event.stopPropagation();
      event.preventDefault();
      if (messageStates.get(itemElement) !== state) {
        return;
      }
      state.showingOriginal = !state.showingOriginal;
      messageEl.toggleAttribute(showOriginalAttr, state.showingOriginal);
      syncMessageLabel(state);
    });

    messageEl.setAttribute(replacedAttr, "");
    messageEl.after(translationNode, toggleNode);
    messageStates.set(itemElement, state);
    stats.rendered++;
    presentationObserver.observe(activeScroller, presentationOptions);
  }

  function label(key, ...values) {
    return YTT.UILanguage.textFor(uiLanguage, key, ...values);
  }

  function syncMessageLabel({ toggleNode, showingOriginal }) {
    toggleNode.lang = uiLanguage;
    toggleNode.dir = "auto";
    const text = showingOriginal
      ? label("liveChat.receive.translation") || "Translation"
      : label("liveChat.receive.original") || "Original";
    if (toggleNode.textContent !== text) {
      toggleNode.textContent = text;
    }
    toggleNode.setAttribute(
      "aria-label",
      showingOriginal
        ? label("common.action.viewTranslation") || "Show translation"
        : label("common.action.showOriginal") || "Show original"
    );
  }

  function updateControls() {
    if (!toolbar) {
      return;
    }
    const { toggle, status, tooltip } = toolbar;
    toggle.lang = uiLanguage;
    status.lang = uiLanguage;
    const action = YTT.UILanguage.textFor(
      uiLanguage,
      enabled ? "liveChat.receive.turnOffAutomaticChatTranslation" : "liveChat.receive.turnOnAutomaticChatTranslation"
    );
    const tooltipText = status.textContent ? `${action} · ${status.textContent}` : action;
    toggle.setAttribute("aria-pressed", String(enabled));
    toggle.setAttribute("aria-label", YTT.UILanguage.textFor(uiLanguage, "liveChat.receive.automaticChatTranslation"));
    toggle.removeAttribute("title");
    toggle.disabled = !settingsReady;
    tooltip.setText(tooltipText);
  }

  function clearFeedback() {
    clearTimeout(feedbackTimer);
    feedback = undefined;
    if (toolbar) {
      toolbar.status.textContent = "";
      updateControls();
    }
  }

  function renderFeedback() {
    if (!toolbar || !feedback) {
      return;
    }
    const { key, retryAt, localCode } = feedback;
    let text = localCode ? YTT.Utils.localTranslationError(localCode, uiLanguage) : label(key);
    if (Number.isFinite(retryAt) && retryAt > Date.now()) {
      const locale = Object.hasOwn(constants.UI_LANGUAGES, uiLanguage) ? uiLanguage : "en";
      const time = new Intl.DateTimeFormat(locale, {
        dateStyle: "short",
        timeStyle: "medium"
      }).format(retryAt);
      text = label("liveChat.receive.retryAt", text, time);
    }
    toolbar.status.textContent = text;
    if (localCode) {
      YTT.LocalResourceActions?.link(toolbar.status, localCode, "receive", uiLanguage);
    }
    updateControls();
  }

  function showFeedback(key, { retryAt, localCode } = {}) {
    if (
      !toolbar ||
      (feedback &&
        feedback.key === key &&
        feedback.localCode === localCode &&
        feedback.retryAt === retryAt)
    ) {
      return;
    }
    clearFeedback();
    feedback = { key, retryAt, localCode };
    renderFeedback();
    feedbackTimer = setTimeout(clearFeedback, 3500);
  }

  function enqueueMessageItem(itemElement, manual, hasSlot) {
    if (!frameVisible() || !activeScroller?.contains(itemElement)) {
      return;
    }
    const data = extractMessageData(itemElement);
    const existingState = messageStates.get(itemElement);
    if (existingState) {
      if (data?.signature === existingState.signature) {
        if (!isPresentationIntact(data, existingState)) {
          applyTranslationToMessage(data, existingState.result);
        }
        return;
      }
      restoreMessageElement(itemElement);
    }
    if (!data || !localTranslator.isTranslatableMessage(data.text, data.authorName)) {
      return;
    }

    if (
      !constants.isModelSupportedInScenario(
        engine,
        constants.TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE
      )
    ) {
      if (manual) showFeedback("liveChat.receive.engineUnsupported");
      return;
    }
    const text = isCloud() ? data.cloudText : data.text;
    if (
      isCloud() &&
      (!localTranslator.isTranslatableMessage(text, data.authorName) ||
        text.length > cloudLimits.itemUnits ||
        clearlyTarget(text, targetLanguage))
    ) {
      return;
    }
    const cacheKey = JSON.stringify([
      owner.videoId,
      engine,
      constants.cacheTranslationModel(engine),
      isCloud() ? cloudLimits.promptVersion : "receive-local-v1",
      targetLanguage,
      "auto",
      data.originalText,
      text
    ]);
    const cached = recentTranslations.get(cacheKey);
    if (cached) {
      stats.deduped++;
      stats.cacheHits++;
      recentTranslations.delete(cacheKey);
      recentTranslations.set(cacheKey, cached);
      applyTranslationToMessage(data, cached);
      return;
    }
    const existingTask =
      inFlightByKey.get(cacheKey) ?? queue.find((task) => task.cacheKey === cacheKey);
    if (existingTask) {
      stats.deduped++;
      if (!existingTask.targets.has(itemElement) && existingTask.targets.size >= targetLimit) {
        return;
      }
      existingTask.manual ||= manual;
      existingTask.targets.set(itemElement, data);
      return;
    }
    const previousFailure = failedMessages.get(itemElement);
    if (previousFailure?.signature === data.signature && previousFailure.until > Date.now()) {
      return;
    }
    if (isCloud() && (!cloudSessionId || !cloud.accepts())) {
      if (manual) {
        showCloudFeedback(
          lastCloudError || {
            code: codes.LIVE_CHAT_CLOUD_BACKOFF,
            retryAt: cloud.blockedUntil()
          }
        );
      }
      return;
    }
    if (!hasSlot) {
      return;
    }
    if (queue.length >= (isCloud() ? cloudLimits.queue : queueLimit)) {
      stats.droppedOverflow++;
      return;
    }

    const task = {
      cacheKey,
      text,
      authorName: data.authorName,
      targetLanguage,
      engine,
      targets: new Map([[itemElement, data]]),
      manual,
      generation,
      retryCount: 0,
      expiresAt: Date.now() + cloudLimits.waitMs
    };
    queue.push(task);
    stats.enqueued++;
    stats.maxQueueLength = Math.max(stats.maxQueueLength, queue.length);
    return true;
  }

  function pruneQueue() {
    for (let i = queue.length - 1; i >= 0; i--) {
      const task = queue[i];
      for (const [item, target] of task.targets) {
        if (!currentMessage(target) || !intersectsScroller(item)) {
          task.targets.delete(item);
        }
      }
      if (
        !task.targets.size ||
        (!task.manual && !autoEligible()) ||
        (isCloud() && task.expiresAt <= Date.now())
      ) {
        queue.splice(i, 1);
        stats.droppedStale++;
      }
    }
  }

  function pumpQueue() {
    if (!activeScroller || !frameVisible()) {
      return;
    }
    pruneQueue();
    if (isCloud()) {
      if (cloudSessionId) {
        cloud.kick();
      }
      return;
    }
    if (engine !== constants.CHROME_LOCAL_MODEL_ID) return;
    while (activeCount < maxConcurrency && queue.length > 0) {
      const task = queue.shift();
      activeCount++;
      inFlightByKey.set(task.cacheKey, task);
      void runTask(task)
        .catch(() => {
          if (isCurrentTask(task)) {
            recordFailure(task);
            showFeedback("liveChat.receive.localFailed");
          }
        })
        .finally(() => {
          activeCount--;
          if (inFlightByKey.get(task.cacheKey) === task) {
            inFlightByKey.delete(task.cacheKey);
          }
          pumpQueue();
          updateControls();
        });
    }
  }

  function isCurrentTask(task) {
    return (
      task.generation === generation &&
      task.engine === engine &&
      task.targetLanguage === targetLanguage &&
      !suspended &&
      isCurrentLiveContext() &&
      activeScroller?.isConnected
    );
  }

  async function runTask(task) {
    if (!isCurrentTask(task)) {
      return;
    }
    stats.localRequests++;
    stats.maxActive = Math.max(stats.maxActive, activeCount);
    const result = await localTranslator.translateText({
      text: task.text,
      authorName: task.authorName,
      targetLanguage: task.targetLanguage,
      allowDownload: false
    });
    if (!isCurrentTask(task)) {
      stats.droppedStale++;
      return;
    }
    if (result.ok) {
      stats.translated++;
      rememberTranslation(task.cacheKey, result);
      for (const target of task.targets.values()) {
        applyTranslationToMessage(target, result);
      }
      return;
    }
    recordFailure(task, ["SAME_LANGUAGE", "SOURCE_UNDETERMINED"].includes(result.code));
    if (result.code === "NEEDS_DOWNLOAD") {
      YTT.LocalResourceActions?.remember("receive", result, task.targetLanguage);
      if (feedback?.localCode === codes.LOCAL_LANGUAGE_PACK_REQUIRED) {
        renderFeedback();
      }
      showFeedback(null, { localCode: codes.LOCAL_LANGUAGE_PACK_REQUIRED });
    } else if (result.code === "API_UNAVAILABLE") {
      showFeedback(null, { localCode: codes.LOCAL_TRANSLATION_UNAVAILABLE });
    } else if (result.code === "LANGUAGE_PAIR_UNAVAILABLE") {
      showFeedback(null, { localCode: codes.LOCAL_LANGUAGE_PAIR_UNAVAILABLE });
    } else if (!["SAME_LANGUAGE", "SOURCE_UNDETERMINED"].includes(result.code)) {
      showFeedback("liveChat.receive.localFailed");
    }
  }

  function recordFailure(task, skip = false) {
    const until = skip ? Infinity : Date.now() + failureCooldownMs;
    for (const data of task.targets.values()) {
      if (currentMessage(data)) {
        failedMessages.set(data.itemElement, { signature: data.signature, until });
      }
    }
  }

  let lastCloudError;
  function showCloudFeedback(result) {
    lastCloudError = result;
    const labels = {
      [codes.LIVE_CHAT_CLOUD_BACKOFF]: "liveChat.receive.cloudBackoff",
      [codes.LIVE_CHAT_CLOUD_BALANCE]: "liveChat.receive.cloudBalance",
      [codes.EMPTY_API_KEY]: "composer.error.missingKey",
      [codes.INVALID_API_KEY]: "composer.error.invalidKey",
      [codes.LIVE_CHAT_CLOUD_STORAGE]: "liveChat.receive.cloudStorage",
      [codes.RATE_LIMITED]: "composer.error.rateLimited",
      [codes.TRANSLATION_OUTPUT_TRUNCATED]: "liveChat.receive.cloudTruncated"
    };
    const key = Object.hasOwn(labels, result.code)
      ? labels[result.code]
      : "liveChat.receive.cloudFailed";
    showFeedback(key, { retryAt: result.retryAt });
  }

  function cloudPending() {
    pruneQueue();
    updateControls();
    return queue;
  }

  const cloud = YTT.LiveChatCloudReceiver.createReceiver({
    pending: cloudPending,
    take(batch) {
      for (const task of batch) {
        queue.splice(queue.indexOf(task), 1);
        inFlightByKey.set(task.cacheKey, task);
      }
      stats.maxActive = Math.max(stats.maxActive, 1);
      updateControls();
    },
    restore(batch) {
      for (const task of batch) {
        if (
          isCurrentTask(task) &&
          task.expiresAt > Date.now() &&
          (task.manual || autoEligible()) &&
          queue.length < cloudLimits.queue &&
          !queue.some((other) => other.cacheKey === task.cacheKey)
        ) {
          queue.push(task);
        }
      }
    },
    drop(source) {
      for (let i = queue.length - 1; i >= 0; i--) {
        if (source === "all" || !queue[i].manual) {
          queue.splice(i, 1);
          stats.droppedStale++;
        }
      }
    },
    async run(batch, manual, onCancel) {
      const identity = {
        videoId: owner.videoId,
        sessionId: cloudSessionId,
        generation,
        requestId: crypto.randomUUID()
      };
      const active = { identity, batch, manual };
      activeCloudIdentity = active;
      onCancel(() => {
        void send(codes.CANCEL_LIVE_CHAT_RECEIVE_BATCH, identity);
      });
      const items = batch.map((task, index) => ({ id: "i" + index, text: task.text }));
      stats.cloudRequests++;
      stats.cloudItems += items.length;
      try {
        const response = await send(codes.TRANSLATE_LIVE_CHAT_RECEIVE_BATCH, {
          ...identity,
          targetLanguage,
          source: manual ? "manual" : "auto",
          deadline: Math.min(...batch.map((task) => task.expiresAt)),
          items
        });
        if (!response?.ok) {
          if (
            response?.code !== codes.TRANSLATION_REQUEST_ABORTED &&
            response?.code !== codes.LIVE_CHAT_CLOUD_BUSY &&
            response?.code !== codes.LIVE_CHAT_CLOUD_SESSION_EXPIRED
          ) {
            for (const task of batch) {
              if (isCurrentTask(task)) {
                recordFailure(task);
              }
            }
          }
          return response;
        }
        if (
          response.generation !== generation ||
          response.requestId !== identity.requestId ||
          response.sessionId !== cloudSessionId ||
          !Array.isArray(response.translations)
        ) {
          return { ok: false, code: codes.TRANSLATION_REQUEST_ABORTED };
        }
        const byId = new Map(response.translations.map((item) => [item.id, item.translatedText]));
        for (const [index, task] of batch.entries()) {
          const translation = byId.get(items[index].id);
          if (!isCurrentTask(task) || task.expiresAt <= Date.now()) continue;
          if (!translation) {
            recordFailure(task);
            continue;
          }
          const targets = [...task.targets.values()].filter(
            (target) => currentMessage(target) && intersectsScroller(target.itemElement)
          );
          stats.translated++;
          const entry = { ok: true, translation };
          rememberTranslation(task.cacheKey, entry);
          for (const target of targets) applyTranslationToMessage(target, entry);
        }
        return response;
      } finally {
        if (activeCloudIdentity === active) activeCloudIdentity = undefined;
        for (const task of batch) {
          if (inFlightByKey.get(task.cacheKey) === task) inFlightByKey.delete(task.cacheKey);
        }
      }
    },
    refresh: () => refreshSettings(),
    feedback: showCloudFeedback,
    changed() {
      updateControls();
    }
  });

  function isPresentationIntact(data, state) {
    return (
      data.messageEl === state.messageEl &&
      data.messageEl.hasAttribute(replacedAttr) &&
      data.messageEl.nextElementSibling === state.translationNode &&
      state.translationNode.nextElementSibling === state.toggleNode
    );
  }

  function translateVisibleMessages(manual = false, prepareDetector = false) {
    if (
      !settingsReady ||
      !frameVisible() ||
      !visible(activeRenderer) ||
      !visible(activeScroller) ||
      (!manual && !autoEligible())
    ) {
      return;
    }
    pruneQueue();
    stats.fullScans++;
    let count = 0;
    for (const item of activeScroller.querySelectorAll(messageItemSelector)) {
      if (!intersectsScroller(item)) {
        continue;
      }
      stats.detected++;
      if (enqueueMessageItem(item, manual, count < scanLimit)) {
        count++;
        stats.eligible++;
      }
    }
    if (
      count &&
      prepareDetector &&
      engine === constants.CHROME_LOCAL_MODEL_ID &&
      localTranslator.isSupported()
    ) {
      const detectorGeneration = generation;
      const language = targetLanguage;
      void localTranslator.ensureDetector({ allowDownload: true }).then((result) => {
        if (
          detectorGeneration !== generation ||
          !toolbar ||
          language !== targetLanguage ||
          !enabled ||
          isCloud() ||
          result.ok
        ) {
          return;
        }
        if (["NEEDS_DOWNLOAD", "USER_GESTURE_REQUIRED", "DOWNLOAD_FAILED"].includes(result.code)) {
          YTT.LocalResourceActions?.remember("receive", result, language);
          showFeedback(null, { localCode: codes.LOCAL_LANGUAGE_PACK_REQUIRED });
        }
      });
    }
    updateControls();
    pumpQueue();
  }

  function inViewport(node, view) {
    const rect = node.getBoundingClientRect();
    return (
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < view.innerHeight &&
      rect.left < view.innerWidth
    );
  }

  function chatInViewport() {
    return (
      activeScroller &&
      inViewport(activeScroller, window) &&
      (window === window.top || inViewport(window.frameElement, window.top))
    );
  }

  function autoEligible() {
    return Boolean(
      foreground &&
      settingsReady &&
      enabled &&
      constants.isModelSupportedInScenario(
        engine,
        constants.TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE
      ) &&
      document.visibilityState === "visible" &&
      frameVisible() &&
      visible(activeRenderer) &&
      visible(activeScroller) &&
      chatInViewport()
    );
  }

  function syncAutoTimer(prepareDetector = false, scanImmediately = true) {
    const running = autoEligible();
    const interval = running ? autoIntervalMs : undefined;
    if (timerIntervalMs !== interval) {
      clearInterval(autoTimer);
      timerIntervalMs = interval;
      autoTimer = running
        ? setInterval(() => {
            if (!autoEligible()) {
              syncAutoTimer();
              scheduleReconcile();
              return;
            }
            stats.autoTicks++;
            translateVisibleMessages();
          }, interval)
        : undefined;
    }
    if (autoRunning === running) {
      return;
    }
    autoRunning = running;
    if (!running) {
      pauseAutomaticTasks();
    } else if (scanImmediately) {
      translateVisibleMessages(false, prepareDetector === true);
    }
  }

  function pauseAutomaticTasks() {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (!queue[i].manual) {
        queue.splice(i, 1);
        stats.droppedStale++;
      }
    }
    updateControls();
    pumpQueue();
  }

  async function refreshForeground() {
    const revision = ++foregroundRevision;
    if (
      suspended ||
      document.visibilityState !== "visible" ||
      window.top.document.visibilityState !== "visible"
    ) {
      foreground = false;
      syncAutoTimer();
      return;
    }
    const response = await send(codes.GET_LIVE_CHAT_FOREGROUND);
    if (revision === foregroundRevision) {
      foreground = response?.ok === true && response.foreground === true;
      syncAutoTimer();
    }
  }

  function stopAndReset({ clearCache = false, preservePresentation = false } = {}) {
    YTT.LocalResourceActions?.clear("receive");
    generation++;
    cloud.reset();
    activeCloudIdentity = undefined;
    lastCloudError = undefined;
    queue.length = 0;
    autoRunning = false;
    failedMessages = new WeakMap();
    clearInterval(autoTimer);
    autoTimer = undefined;
    timerIntervalMs = undefined;
    inFlightByKey.clear();
    if (clearCache) {
      recentTranslations.clear();
      cachedBytes = 0;
    }
    clearFeedback();
    if (!preservePresentation) {
      restoreAllMessages();
      presentationObserver.disconnect();
    }
    localTranslator.destroy();
    updateControls();
  }

  function createHeaderTooltip(targetButton) {
    const tooltipGap = 7;
    const tooltipEdgeInset = 6;
    let tooltipEl = null;
    let frameId = null;
    let hovered = false;
    let focused = false;
    let currentText = "";

    targetButton.removeAttribute("title");

    function hide() {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      if (tooltipEl) {
        tooltipEl.remove();
        tooltipEl = null;
      }
    }

    function position() {
      frameId = null;
      if (
        suspended ||
        !targetButton.isConnected ||
        !visible(targetButton) ||
        !frameVisible() ||
        !currentText
      ) {
        hide();
        return;
      }
      const rect = targetButton.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        hide();
        return;
      }
      if (!tooltipEl) {
        tooltipEl = document.createElement("div");
        tooltipEl.className = "ytt-live-chat-tooltip";
        tooltipEl.setAttribute("role", "tooltip");
        tooltipEl.setAttribute("aria-hidden", "true");
      }
      if (tooltipEl.textContent !== currentText) {
        tooltipEl.textContent = currentText;
      }
      tooltipEl.lang = uiLanguage;
      tooltipEl.dir = "auto";
      if (tooltipEl.parentElement !== document.body) {
        document.body.append(tooltipEl);
      }
      tooltipEl.style.left = "0px";
      tooltipEl.style.top = "0px";
      const box = tooltipEl.getBoundingClientRect();
      const viewWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewHeight = document.documentElement.clientHeight || window.innerHeight;
      const rawLeft = rect.left + (rect.width - box.width) / 2;
      const maxLeft = Math.max(tooltipEdgeInset, viewWidth - tooltipEdgeInset - box.width);
      const left = Math.min(Math.max(tooltipEdgeInset, rawLeft), maxLeft);
      let top = rect.bottom + tooltipGap;
      if (top + box.height > viewHeight - 2 && rect.top - tooltipGap - box.height >= 2) {
        top = rect.top - tooltipGap - box.height;
      } else {
        top = Math.min(Math.max(2, viewHeight - 2 - box.height), Math.max(2, top));
      }
      tooltipEl.style.left = `${Math.round(left * 100) / 100}px`;
      tooltipEl.style.top = `${Math.round(top * 100) / 100}px`;
      frameId = requestAnimationFrame(position);
    }

    function sync() {
      targetButton.removeAttribute("title");
      if ((!hovered && !focused && !targetButton.matches(":hover")) || !currentText || suspended) {
        hide();
        return;
      }
      if (frameId === null) {
        position();
      }
    }

    targetButton.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") {
        hovered = true;
        sync();
      }
    });
    targetButton.addEventListener("mouseenter", () => {
      hovered = true;
      sync();
    });
    targetButton.addEventListener("pointerleave", () => {
      hovered = false;
      sync();
    });
    targetButton.addEventListener("mouseleave", () => {
      hovered = false;
      sync();
    });
    targetButton.addEventListener("focus", () => {
      focused = targetButton.matches(":focus-visible");
      sync();
    });
    targetButton.addEventListener("blur", () => {
      focused = false;
      sync();
    });
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && (hovered || focused || tooltipEl)) {
        hovered = false;
        focused = false;
        hide();
      }
    });

    return {
      setText(nextText) {
        currentText = nextText || "";
        if (!currentText) {
          hide();
          return;
        }
        if (tooltipEl) {
          if (tooltipEl.textContent !== currentText) {
            tooltipEl.textContent = currentText;
          }
          if (frameId !== null) {
            cancelAnimationFrame(frameId);
            frameId = null;
          }
          position();
        } else if (hovered || focused || targetButton.matches(":hover")) {
          sync();
        }
      },
      hide() {
        hovered = false;
        focused = false;
        hide();
      }
    };
  }

  function buildToolbar() {
    const root = document.createElement("div");
    root.className = ownedClass;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "ytt-live-chat-switch";
    const icon = document.createElement("img");
    icon.alt = "";
    icon.src = chrome.runtime.getURL("icons/translate_32dp_FFFFFF_FILL0_wght400_GRAD0_opsz40.svg");
    toggle.append(icon);
    const status = document.createElement("span");
    status.className = "ytt-live-chat-feedback";
    status.dir = "auto";
    status.setAttribute("role", "status");
    const tooltip = createHeaderTooltip(toggle);

    toggle.addEventListener("click", async (event) => {
      if (!event.isTrusted || !settingsReady || !frameVisible()) {
        return;
      }
      const revision = ++settingsRevision;
      enabled = !enabled;
      updateControls();
      const saved = send(codes.SAVE_LIVE_CHAT_TRANSLATION_SETTINGS, {
        enabled,
        videoId: owner.videoId,
        resetRevision
      });
      if (enabled && !isCloud()) {
        syncAutoTimer(true);
      } else if (!enabled) {
        stopAndReset();
      }
      const response = await saved;
      if (revision === settingsRevision && frameVisible()) {
        if (!response?.ok) {
          if (!response?.stale) {
            showFeedback("liveChat.receive.saveFailed");
          }
          void refreshSettings();
        } else if (isCloud() && enabled) {
          applySettings(response);
        }
      }
    });

    root.append(toggle, status);
    return { root, toggle, status, tooltip };
  }

  function reconcile() {
    reconcileFrame = null;
    const renderer = document.querySelector(rendererSelector);
    const header = renderer?.querySelector(headerSelector);
    const primary =
      header?.querySelector("#primary-content") || (owner.kind === "replay" ? header : null);
    const menu = primary?.querySelector("#view-selector, yt-sort-filter-sub-menu-renderer");
    const scroller = renderer?.querySelector(`yt-live-chat-item-list-renderer ${scrollerSelector}`);
    if (
      !frameVisible() ||
      !visible(renderer) ||
      !visible(header) ||
      !primary ||
      !visible(scroller)
    ) {
      syncAutoTimer();
      toolbar?.tooltip.hide();
      toolbar?.root.remove();
      if (!isCurrentLiveContext()) {
        stopAndReset({ clearCache: true });
        activeRenderer = null;
        activeScroller = null;
      }
      return;
    }
    const wrapperChanged = activeRenderer !== renderer || activeScroller !== scroller;
    if (wrapperChanged && activeRenderer) {
      stopAndReset();
    }
    activeRenderer = renderer;
    activeScroller = scroller;
    toolbar ??= buildToolbar();
    for (const duplicate of header.querySelectorAll(`.${ownedClass}`)) {
      if (duplicate !== toolbar.root) {
        duplicate.remove();
      }
    }
    const mountAfter = menu ? [...primary.children].find((child) => child.contains(menu)) : null;
    if (mountAfter && mountAfter.nextElementSibling !== toolbar.root) {
      mountAfter.after(toolbar.root);
    } else if (!mountAfter && toolbar.root.parentElement !== primary) {
      primary.append(toolbar.root);
    }
    updateControls();
    syncAutoTimer();
  }

  function scheduleReconcile() {
    if (reconcileFrame === null) {
      reconcileFrame = requestAnimationFrame(reconcile);
    }
  }

  async function refreshSettings() {
    if (suspended) {
      return;
    }
    const revision = ++settingsRevision;
    const response = await send(codes.GET_LIVE_CHAT_TRANSLATION_SETTINGS);
    if (suspended || revision !== settingsRevision) {
      return;
    }
    if (!response?.ok || !isCurrentLiveContext()) {
      return;
    }
    const loaded = await YTT.UILanguage?.load?.(response.uiLanguage);
    if (
      loaded === false &&
      revision === settingsRevision &&
      !suspended &&
      response.uiLanguage !== "en"
    ) {
      await YTT.UILanguage.load("en");
    }
    if (suspended || revision !== settingsRevision || !isCurrentLiveContext()) {
      return;
    }
    YTT.UILanguage?.setLocale?.(response.uiLanguage);
    applySettings(response);
  }

  function applySettings(response) {
    resetRevision = response.resetRevision ?? 0;
    const languageChanged = uiLanguage !== response.uiLanguage;
    uiLanguage = response.uiLanguage;
    autoIntervalMs = constants.liveChatAutoInterval(response.autoIntervalMs);
    const wasReady = settingsReady;
    settingsReady = true;
    const nextEnabled = response.enabled === true;
    const nextLanguage = constants.TARGET_LANGUAGES.includes(response.targetLanguage)
      ? response.targetLanguage
      : constants.TARGET_LANGUAGE;
    const nextEngine = response.engine || constants.CHROME_LOCAL_MODEL_ID;
    const changedEngine = nextEngine !== engine;
    const changedSession = cloudSessionId !== response.sessionId;
    const changedLanguage = nextLanguage !== targetLanguage;
    selection = response.selection || nextEngine;
    engine = nextEngine;
    cloudSessionId = response.sessionId;
    const changedEnabled = nextEnabled !== enabled;
    targetLanguage = nextLanguage;
    enabled = nextEnabled;
    if (changedEngine || changedLanguage || (changedEnabled && !enabled)) {
      stopAndReset();
    } else if (changedSession) {
      stopAndReset({ preservePresentation: true });
    }
    updateControls();
    if (languageChanged) {
      for (const state of messageStates.values()) {
        syncMessageLabel(state);
      }
      renderFeedback();
    }
    if (
      (!wasReady || changedEngine) &&
      !constants.isModelSupportedInScenario(
        engine,
        constants.TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE
      )
    ) {
      showFeedback("liveChat.receive.engineUnsupported");
    }
    syncAutoTimer(false, !changedLanguage);
  }

  // 保留手动译文的身份清理能力，实时关闭时不接收自动翻译任务。
  const presentationOptions = {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["id", "src", "alt"]
  };
  const presentationObserver = new MutationObserver((records) => {
    for (const record of records) {
      const element =
        record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      const item = element?.closest(messageItemSelector);
      const state = messageStates.get(item);
      if (state) {
        const data = extractMessageData(item);
        if (!activeScroller?.contains(item) || data?.signature !== state.signature) {
          restoreMessageElement(item);
        } else if (!isPresentationIntact(data, state)) {
          applyTranslationToMessage(data, state.result);
        }
      }
      for (const removed of record.removedNodes) {
        if (removed.nodeType !== Node.ELEMENT_NODE || removed.isConnected) {
          continue;
        }
        if (messageStates.has(removed)) {
          restoreMessageElement(removed);
        } else {
          for (const descendant of removed.querySelectorAll(messageItemSelector)) {
            if (messageStates.has(descendant)) {
              restoreMessageElement(descendant);
            }
          }
        }
      }
    }
    if (!messageStates.size) {
      presentationObserver.disconnect();
    }
  });

  const structureObserver = new MutationObserver((records) => {
    if (
      (activeScroller && !activeScroller.isConnected) ||
      records.some(
        ({ target }) =>
          !target.closest?.(`.ytt-chat-composer, .ytt-live-chat-tooltip, .${ownedClass}`) &&
          (!activeScroller ||
            target === activeScroller ||
            !target.closest?.("yt-live-chat-item-list-renderer"))
      )
    ) {
      scheduleReconcile();
    }
  });
  const structureOptions = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden", "aria-hidden", "inert", "is-replay", "style", "class"]
  };
  structureObserver.observe(document, structureOptions);

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (
      sender.id === chrome.runtime.id &&
      !sender.tab &&
      message?.type === codes.LIVE_CHAT_FOREGROUND_CHANGED
    ) {
      foreground = false;
      syncAutoTimer();
      void refreshForeground();
      return false;
    }
    if (
      sender.id === chrome.runtime.id &&
      !sender.tab &&
      message?.type === codes.VERIFY_LIVE_CHAT_RECEIVE_CONTEXT
    ) {
      const active = activeCloudIdentity;
      reply({
        ok: Boolean(
          active &&
          (active.manual || autoEligible()) &&
          isCloud() &&
          settingsReady &&
          frameVisible() &&
          visible(activeRenderer) &&
          isCurrentLiveContext() &&
          message.videoId === owner.videoId &&
          message.sessionId === cloudSessionId &&
          message.generation === generation &&
          message.requestId === active.identity.requestId &&
          active.batch.every(
            (task) =>
              isCurrentTask(task) &&
              task.expiresAt > Date.now() &&
              [...task.targets.values()].some(
                (target) => currentMessage(target) && intersectsScroller(target.itemElement)
              )
          )
        )
      });
      return false;
    }
    if (
      sender.id === chrome.runtime.id &&
      message?.type === codes.LIVE_CHAT_TRANSLATION_SETTINGS_CHANGED
    ) {
      if (
        message.reset ||
        (message.globalChanged && selection === constants.FOLLOW_GLOBAL_MODEL_ID) ||
        (message.credentialsChanged && isCloud())
      ) {
        settingsReady = false;
        if (message.targetLanguageChanged) {
          targetLanguage = undefined;
        }
        stopAndReset();
      }
      void refreshSettings();
    }
  });

  if (window !== window.top) {
    const parentObserver = new MutationObserver(() => {
      syncAutoTimer();
      scheduleReconcile();
    });
    const onParentNavigate = () => {
      if (!isCurrentLiveContext()) {
        activeRenderer = null;
        activeScroller = null;
        stopAndReset({ clearCache: true });
        toolbar?.tooltip.hide();
        toolbar?.root.remove();
      }
      scheduleReconcile();
    };
    const subscribeToParent = () => {
      try {
        window.top.addEventListener("yt-navigate-start", onParentNavigate);
        window.top.addEventListener("yt-navigate-finish", onParentNavigate);
        window.top.addEventListener("popstate", onParentNavigate);
        window.top.document.addEventListener("visibilitychange", refreshForeground);
        window.top.document.addEventListener("fullscreenchange", scheduleReconcile);
        window.top.addEventListener("scroll", scheduleReconcile, true);
        window.top.addEventListener("resize", scheduleReconcile);
        const frameHost = window.frameElement?.closest("ytd-live-chat-frame");
        if (frameHost) {
          const options = {
            attributes: true,
            attributeFilter: ["hidden", "collapsed", "aria-hidden", "inert", "style", "class"]
          };
          parentObserver.observe(window.frameElement, options);
          for (let ancestor = frameHost; ancestor; ancestor = ancestor.parentElement) {
            parentObserver.observe(ancestor, options);
          }
        }
      } catch {
        // 页面可能在跨窗口卸载过程中不可达。
      }
    };
    subscribeToParent();
    window.addEventListener("pageshow", subscribeToParent);
    window.addEventListener("pagehide", () => {
      parentObserver.disconnect();
      try {
        window.top.removeEventListener("yt-navigate-start", onParentNavigate);
        window.top.removeEventListener("yt-navigate-finish", onParentNavigate);
        window.top.removeEventListener("popstate", onParentNavigate);
        window.top.document.removeEventListener("visibilitychange", refreshForeground);
        window.top.document.removeEventListener("fullscreenchange", scheduleReconcile);
        window.top.removeEventListener("scroll", scheduleReconcile, true);
        window.top.removeEventListener("resize", scheduleReconcile);
      } catch {
        // 页面可能在跨窗口卸载过程中不可达。
      }
    });
  }

  document.addEventListener("visibilitychange", refreshForeground);
  document.addEventListener("fullscreenchange", scheduleReconcile);
  window.addEventListener("scroll", scheduleReconcile);
  for (const event of ["resize", "popstate", "yt-navigate-finish"]) {
    window.addEventListener(event, scheduleReconcile);
  }
  window.addEventListener("pagehide", () => {
    suspended = true;
    foreground = false;
    foregroundRevision++;
    toolbar?.tooltip.hide();
    structureObserver.disconnect();
    if (reconcileFrame !== null) {
      cancelAnimationFrame(reconcileFrame);
      reconcileFrame = null;
    }
    activeRenderer = null;
    activeScroller = null;
    stopAndReset();
    presentationObserver.disconnect();
  });

  window.addEventListener("pageshow", () => {
    suspended = false;
    structureObserver.observe(document, structureOptions);
    scheduleReconcile();
    void refreshSettings();
    void refreshForeground();
  });

  reconcile();
  void refreshForeground();
  void refreshSettings();

  YTT.LiveChatReceiverTranslation = Object.freeze({
    getStats() {
      return {
        ...stats,
        queueLength: queue.length,
        timerIntervalMs: timerIntervalMs ?? null,
        activeCount,
        inFlightCount: inFlightByKey.size,
        cachedCount: recentTranslations.size,
        cachedBytes,
        mountedCount: messageStates.size,
        activeTranslators: localTranslator.activeTranslatorCount()
      };
    },
    extractMessageData,
    stopAndReset
  });
})();
