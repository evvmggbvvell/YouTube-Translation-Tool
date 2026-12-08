(function () {
  "use strict";

  const hostTag = "ytt-page-translation-button";
  if (document.querySelector(hostTag)) {
    return;
  }

  const size = 52;
  const idleDelay = 8000;
  const dragThreshold = 4;
  const {
    GET_PAGE_TRANSLATION_BUTTON_POSITION,
    SAVE_PAGE_TRANSLATION_BUTTON_POSITION,
    PAGE_TRANSLATION_BUTTON_POSITION_RESET,
    GET_RUNTIME_SETTINGS,
    SETTINGS_UPDATED
  } = YTT.Messages;
  const root = document.documentElement;
  const controller = new AbortController();
  const listenerOptions = { signal: controller.signal };
  const host = document.createElement(hostTag);
  const shadow = host.attachShadow({ mode: "closed" });
  const style = new CSSStyleSheet();
  style.replaceSync(`
    :host {
      all: initial;
      position: fixed !important;
      display: block !important;
      z-index: 2147483647 !important;
    }

    :host([hidden]) {
      display: none !important;
    }

    .trigger {
      display: grid;
      place-items: center;
      box-sizing: border-box;
      width: ${size}px;
      height: ${size}px;
      padding: 0;
      border: 1px solid rgb(255 255 255 / 24%);
      border-radius: 50%;
      background: #242424;
      box-shadow: 0 2px 6px rgb(0 0 0 / 28%);
      cursor: grab;
      user-select: none;
      opacity: 1;
      transition: opacity 250ms ease;
    }

    .trigger.ytt-dark-page {
      background: #f5f5f5;
      border-color: rgb(0 0 0 / 22%);
    }

    .trigger.ytt-dark-page img {
      filter: brightness(0);
    }

    .trigger:active {
      cursor: grabbing;
    }

    .trigger.dimmed {
      opacity: 0.35;
    }

    .feedback {
      position: absolute;
      inset-block-start: 50%;
      inset-inline-end: calc(100% + 8px);
      transform: translateY(-50%);
      width: max-content;
      max-width: min(220px, calc(100vw - 70px));
      padding: 6px 10px;
      border-radius: 8px;
      background: rgb(40 40 40 / 92%);
      color: white;
      font: 13px/1.4 system-ui, sans-serif;
      pointer-events: none;
    }

    .feedback.on-right {
      inset-inline-start: calc(100% + 8px);
      inset-inline-end: auto;
    }

    img {
      display: block;
      width: 30px;
      height: 30px;
      pointer-events: none;
    }
  `);
  shadow.adoptedStyleSheets = [style];

  const button = document.createElement("button");
  button.type = "button";
  button.className = "trigger";
  const feedback = document.createElement("div");
  feedback.className = "feedback";
  feedback.setAttribute("role", "status");
  feedback.hidden = true;

  const icon = document.createElement("img");
  icon.alt = "";
  icon.draggable = false;
  icon.src = chrome.runtime.getURL("icons/translate_32dp_FFFFFF_FILL0_wght400_GRAD0_opsz40.svg");
  button.append(icon);
  shadow.append(button, feedback);

  function communityRoute() {
    return YTT.Utils.communityRoute(new URL(location.href));
  }

  function shortsRoute() {
    const current = YTT.Utils.commentRoute(new URL(location.href), { includeShorts: true });
    return current?.shorts ? current : null;
  }

  function syncLabel() {
    const page = YTT.TitleDetector.route()?.pageType;
    const community = communityRoute();
    const shorts = shortsRoute();
    const label = community
      ? community.postId
        ? "翻译帖子和评论"
        : "翻译帖子正文"
      : page === "watch"
        ? "翻译标题和评论"
        : page === "search"
          ? "翻译搜索结果"
          : shorts
            ? "翻译说明和评论"
            : page
              ? "翻译视频标题"
              : "翻译已加载的评论";
    button.setAttribute("aria-label", label);
  }
  syncLabel();

  let position = null;
  let gesture = null;
  let hovered = false;
  let idleTimer;
  let feedbackTimer;
  let dragged = false;
  let translationRun = null;
  let latestTranslationRun = null;
  let autoDim = YTT.Constants.DEFAULT_BUTTON_SETTINGS.autoDimPageTranslationButton;
  let settingsRevision = 0;
  let resetRevision = 0;
  let positionRequest = 0;
  let watchFeedbackLanguage = "zh-CN";
  let suspended = false;

  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const themeObserver = new MutationObserver(syncTheme);
  const themeAttributes = {
    attributes: true,
    attributeFilter: ["dark", "style", "class", "system-icons", "color-scheme"]
  };
  let themeApp = null;

  function syncTheme() {
    const { dark } = YTT.Utils.youtubeTheme(root, themeApp, systemTheme.matches);
    button.classList.toggle("ytt-dark-page", dark);
  }

  function watchTheme() {
    const app = document.querySelector("ytd-app");
    if (app !== themeApp) {
      themeObserver.disconnect();
      themeObserver.observe(root, themeAttributes);
      themeApp = app;
      if (themeApp) {
        themeObserver.observe(themeApp, themeAttributes);
      }
    }
    syncTheme();
  }

  async function refreshSettings() {
    const revision = ++settingsRevision;
    const response = await chrome.runtime
      .sendMessage({ type: GET_RUNTIME_SETTINGS })
      .catch(() => null);
    if (suspended || revision !== settingsRevision || !response?.ok) {
      return;
    }
    const nextLanguage = response.settings.uiLanguage || watchFeedbackLanguage;
    await YTT.UILanguage?.load?.(nextLanguage);
    if (suspended || revision !== settingsRevision) {
      return;
    }
    watchFeedbackLanguage = nextLanguage;
    const enabled = response.settings.autoDimPageTranslationButton === true;
    if (autoDim !== enabled) {
      autoDim = enabled;
      resetIdleTimer();
    }
  }

  function onSettingsUpdated(message) {
    if (message?.type === SETTINGS_UPDATED && !suspended) {
      if ((message.resetRevision ?? 0) > resetRevision) {
        resetRevision = message.resetRevision;
        cancelGesture();
        refreshPosition();
      }
      refreshSettings();
    } else if (message?.type === PAGE_TRANSLATION_BUTTON_POSITION_RESET && !suspended) {
      ++positionRequest;
      cancelGesture();
      position = null;
      renderPosition();
    }
  }

  function hideFeedback() {
    feedback.hidden = true;
    resetIdleTimer();
  }

  function showFeedback(message, persistent = false) {
    clearTimeout(feedbackTimer);
    const spaceOnLeft = host.getBoundingClientRect().left;
    feedback.classList.toggle("on-right", spaceOnLeft < (innerWidth - size) / 2);
    feedback.hidden = false;
    feedback.textContent = message;
    resetIdleTimer();
    if (!persistent) {
      feedbackTimer = setTimeout(hideFeedback, 5000);
    }
  }

  function clampToViewport(x, y) {
    const { clientWidth, clientHeight } = document.documentElement;
    return {
      x: Math.max(0, Math.min(x, clientWidth - size)),
      y: Math.max(0, Math.min(y, clientHeight - size))
    };
  }

  function renderPosition() {
    const { clientWidth, clientHeight } = document.documentElement;
    const { x, y } = position ?? {
      x: clientWidth - size - 20,
      y: clientHeight * 0.55 - size / 2
    };
    const visible = clampToViewport(x, y);
    host.style.left = visible.x + "px";
    host.style.top = visible.y + "px";
  }

  function resetIdleTimer() {
    clearTimeout(idleTimer);
    button.classList.remove("dimmed");
    if (autoDim && !suspended && !host.hidden && !hovered && !gesture && feedback.hidden) {
      idleTimer = setTimeout(() => button.classList.add("dimmed"), idleDelay);
    }
  }

  function setHovered(value) {
    hovered = value;
    resetIdleTimer();
  }

  function startGesture(event) {
    if (!event.isPrimary || event.button !== 0 || gesture) {
      return;
    }
    dragged = false;
    gesture = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      origin: null,
      resetRevision
    };
    button.setPointerCapture(event.pointerId);
    resetIdleTimer();
  }

  function moveGesture(event) {
    if (gesture?.pointerId !== event.pointerId) {
      return;
    }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.origin) {
      if (Math.hypot(dx, dy) < dragThreshold) {
        return;
      }
      gesture.origin = button.getBoundingClientRect();
      dragged = true;
    }
    position = clampToViewport(gesture.origin.left + dx, gesture.origin.top + dy);
    renderPosition();
  }

  function cancelGesture() {
    if (gesture) {
      const { pointerId } = gesture;
      gesture = null;
      if (button.hasPointerCapture(pointerId)) {
        button.releasePointerCapture(pointerId);
      }
    }
  }

  function finishGesture(event) {
    if (!gesture || (event && gesture.pointerId !== event.pointerId)) {
      return;
    }
    const { origin, pointerId, resetRevision: generation } = gesture;
    gesture = null;
    if (button.hasPointerCapture(pointerId)) {
      button.releasePointerCapture(pointerId);
    }
    if (origin) {
      ++positionRequest;
      position = clampToViewport(position.x, position.y);
      renderPosition();
      chrome.runtime
        .sendMessage({
          type: SAVE_PAGE_TRANSLATION_BUTTON_POSITION,
          position,
          resetRevision: generation
        })
        .then((result) => {
          if (result?.stale) {
            refreshPosition();
          }
        })
        .catch(() => {});
    }
    setHovered(button.matches(":hover"));
  }

  const watchDescriptionLabels = {
    done: "description.videoDescriptionTranslated",
    existing: "description.videoDescriptionAlreadyTranslated",
    unchanged: "description.videoDescriptionNeedsNoTranslation",
    partial: "description.descriptionPreviewTranslated",
    waiting: "description.expandDescriptionTranslate",
    unpresentable: "description.descriptionTranslationTemporarilyUnavailableDisplay",
    error: "description.couldNotTranslateVideoDescription"
  };

  function watchDescriptionFeedback(outcome, click) {
    const key = Object.hasOwn(watchDescriptionLabels, outcome)
      ? watchDescriptionLabels[outcome]
      : null;
    const silent = outcome === "no-candidate" || !outcome;
    const kind = silent ? "none" : key && outcome !== "error" ? outcome : "failed";
    YTT.VideoDescriptionTranslation.recordDiagnosticFeedback(click, kind);
    if (kind !== "none") {
      return YTT.UILanguage.textFor(watchFeedbackLanguage, key || outcome);
    }
  }

  async function translatePage() {
    if (translationRun) {
      return;
    }
    const run = {};
    translationRun = run;
    latestTranslationRun = run;
    showFeedback("正在翻译", true);

    const commentProgress = ({ translated, failed, pending, limit }) => {
      if (translationRun !== run) {
        return;
      }
      const failures = failed ? ` · ${failed} 条失败` : "";
      const next = pending ? "正在翻译" : "继续滚动可翻译更多";
      const message = `已翻译 ${translated}/${limit}${failures} · ${next}`;
      if (feedback.hidden || feedback.textContent !== message) {
        showFeedback(message, true);
      }
    };

    const page = YTT.TitleDetector.route()?.pageType;
    const community = communityRoute();
    const hasCommunityPosts = Boolean(YTT.Utils.communityPostRoute(new URL(location.href)));
    const isShorts = Boolean(shortsRoute());
    const descriptionClick =
      page === "watch" ? YTT.VideoDescriptionTranslation.beginDiagnosticClick() : undefined;
    const descriptionSettled = (outcome) => {
      if (latestTranslationRun !== run) {
        return;
      }
      if (translationRun === run) {
        run.descriptionOutcome = outcome;
        return;
      }
      const message = watchDescriptionFeedback(outcome, descriptionClick);
      if (message) {
        showFeedback(message);
      }
    };
    const hasComments =
      (community ? Boolean(community.postId) : Boolean(page)) &&
      YTT.CommentTranslation.hasViewportCandidates();
    const [
      titles,
      comments,
      posts,
      description,
      searchChannels,
      searchChannelDescriptions,
      searchDescriptions,
      playlistDescriptions
    ] = await Promise.allSettled([
      page && !community ? YTT.VideoTitleTranslation.translateLoaded() : undefined,
      hasComments || (!page && !community)
        ? YTT.CommentTranslation.translateLoaded(commentProgress)
        : undefined,
      hasCommunityPosts ? YTT.CommunityPostTranslation.translateLoaded() : undefined,
      page === "watch" || isShorts
        ? YTT.VideoDescriptionTranslation.translateLoaded(descriptionClick, descriptionSettled)
        : undefined,
      page === "search" ? YTT.ChannelNameTranslation?.translateSearchLoaded() : undefined,
      page === "search" ? YTT.ChannelDescriptionTranslation?.translateSearchLoaded() : undefined,
      page === "search" ? YTT.VideoDescriptionTranslation?.translateSearchPreviews() : undefined,
      page === "playlist" || page === "channel"
        ? YTT.VideoDescriptionTranslation.translatePlaylistDescriptions()
        : undefined
    ]);
    if (translationRun !== run) {
      return;
    }
    translationRun = null;
    if (
      !run.descriptionOutcome &&
      [
        titles,
        comments,
        posts,
        description,
        searchChannels,
        searchChannelDescriptions,
        searchDescriptions,
        playlistDescriptions
      ].every(({ status, value }) => status === "fulfilled" && value === undefined)
    ) {
      hideFeedback();
      return;
    }
    const messages = [];
    if (titles.status === "rejected") {
      messages.push("标题翻译失败");
    } else if (titles.value) {
      const {
        detected,
        applied,
        unchanged,
        invalid,
        cached,
        skipped,
        deferred,
        filtered,
        unresolved,
        failed,
        existing
      } = titles.value;
      const allExisting =
        existing === detected &&
        !applied &&
        !cached &&
        !unchanged &&
        !invalid &&
        !deferred &&
        !filtered &&
        !unresolved &&
        !failed;
      if (!detected) {
        messages.push("当前没有检测到可翻译的标题");
      } else if (allExisting) {
        messages.push("当前已加载标题已翻译完成");
      }
      if (applied) {
        messages.push("已翻译 " + applied + " 个标题");
      }
      if (cached) {
        messages.push(cached + " 个使用缓存");
      }
      if (unchanged) {
        messages.push(unchanged + " 个无需翻译");
      }
      if (invalid) {
        messages.push(invalid + " 个响应异常待重试");
      }
      if (filtered) {
        messages.push(filtered + " 个内容受限已跳过");
      }
      if (unresolved) {
        messages.push(unresolved + " 个待重试");
      }
      if (skipped && !allExisting) {
        messages.push(skipped + " 个已跳过");
      }
      if (deferred) {
        messages.push(deferred + " 个待处理");
      }
      if (failed) {
        messages.push(titles.value.error || failed + " 个标题翻译或更新失败");
      }
    }
    const descLabel = isShorts ? "视频说明" : "视频简介";
    if (page === "watch") {
      const outcome =
        run.descriptionOutcome ?? (description.status === "rejected" ? "error" : description.value);
      const message = watchDescriptionFeedback(outcome, descriptionClick);
      if (message) {
        messages.push(message);
      }
    } else if (description.status === "rejected" || description.value === "error") {
      messages.push(`${descLabel}翻译失败`);
    } else if (description.value === "done") {
      messages.push(`${descLabel}翻译完成`);
    } else if (description.value === "waiting") {
      messages.push(isShorts ? "展开说明后自动翻译" : "description.expandDescriptionTranslate");
    } else if (description.value === "existing") {
      if (!isShorts || comments.value === "panel-closed") {
        messages.push(`${descLabel}已翻译`);
      }
    } else if (description.value === "unchanged") {
      if (!isShorts || comments.value === "panel-closed") {
        messages.push(`${descLabel}无需翻译`);
      }
    } else if (description.value) {
      messages.push(description.value);
    }
    if (posts.status === "rejected") {
      messages.push("帖子翻译失败");
    } else if (posts.value) {
      const { applied, failed } = posts.value;
      if (applied) {
        messages.push("已处理 " + applied + " 条帖子正文");
      }
      if (failed) {
        messages.push(posts.value.error || failed + " 条帖子翻译失败");
      }
      if (!applied && !failed && !hasComments && community) {
        messages.push("没有新的帖子正文译文");
      }
    }
    if (comments.status === "rejected" || comments.value === "error") {
      messages.push("评论翻译失败");
    } else if (comments.value === "done") {
      messages.push("评论翻译完成");
    } else if (comments.value === "panel-closed") {
      if (!isShorts || (description.status === "fulfilled" && description.value === undefined)) {
        messages.push("请先打开 Shorts 评论面板");
      }
    } else if (comments.value === "unsupported") {
      messages.push("当前页面不支持翻译");
    } else if (comments.value === "empty" && !page && !community) {
      messages.push("没有新的评论译文");
    }
    if (searchChannels.status === "rejected") {
      messages.push("频道名称翻译失败");
    } else if (searchChannels.value) {
      const { applied, failed, error } = searchChannels.value;
      if (applied) {
        messages.push("已翻译 " + applied + " 个频道名称");
      }
      if (failed) {
        messages.push(error || failed + " 个频道名称翻译失败");
      }
    }
    if (searchChannelDescriptions.status === "rejected") {
      messages.push("频道简介翻译失败");
    } else if (searchChannelDescriptions.value) {
      const { applied, failed, error } = searchChannelDescriptions.value;
      if (applied) {
        messages.push("已翻译 " + applied + " 条频道简介");
      }
      if (failed) {
        messages.push(error || failed + " 条频道简介翻译失败");
      }
    }
    if (searchDescriptions.status === "rejected") {
      messages.push("简介预览翻译失败");
    } else if (searchDescriptions.value) {
      const { applied, failed, error } = searchDescriptions.value;
      if (applied) {
        messages.push("已翻译 " + applied + " 条简介预览");
      }
      if (failed) {
        messages.push(error || failed + " 条简介预览翻译失败");
      }
    }
    if (playlistDescriptions.status === "rejected") {
      messages.push("播放列表简介翻译失败");
    } else if (playlistDescriptions.value) {
      const { applied, failed, error } = playlistDescriptions.value;
      if (applied) {
        messages.push("已翻译 " + applied + " 条播放列表简介");
      }
      if (failed) {
        messages.push(error || failed + " 条播放列表简介翻译失败");
      }
    }
    if (messages.length) {
      showFeedback(messages.join("，"));
    } else {
      hideFeedback();
    }
  }

  function clearFeedback() {
    translationRun = null;
    latestTranslationRun = null;
    clearTimeout(feedbackTimer);
    hideFeedback();
  }

  function syncFullscreen() {
    host.hidden = Boolean(document.fullscreenElement);
    if (host.hidden) {
      finishGesture();
    } else {
      renderPosition();
    }
    setHovered(!host.hidden && button.matches(":hover"));
  }

  button.addEventListener("pointerenter", () => setHovered(true), listenerOptions);
  button.addEventListener("pointerleave", () => setHovered(false), listenerOptions);
  button.addEventListener("pointerdown", startGesture, listenerOptions);
  button.addEventListener("pointermove", moveGesture, listenerOptions);
  button.addEventListener("pointerup", finishGesture, listenerOptions);
  button.addEventListener("pointercancel", finishGesture, listenerOptions);
  button.addEventListener("lostpointercapture", finishGesture, listenerOptions);
  button.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();
      if (dragged && event.detail !== 0) {
        return;
      }
      translatePage();
    },
    listenerOptions
  );
  window.addEventListener(
    "ytt-title-diagnostics-exported",
    (event) => {
      const detail = event?.detail;
      if (!detail?.ok) {
        showFeedback("暂无可导出的标题诊断记录");
        return;
      }
      showFeedback(
        `已导出标题诊断 JSON（共 ${detail.count} 条，异常/失败 ${detail.problemCount} 条）`
      );
    },
    listenerOptions
  );
  window.addEventListener("yt-navigate-start", clearFeedback, listenerOptions);
  window.addEventListener(
    "yt-navigate-finish",
    () => {
      syncLabel();
      watchTheme();
    },
    listenerOptions
  );
  window.addEventListener("popstate", clearFeedback, listenerOptions);
  window.addEventListener("popstate", syncLabel, listenerOptions);
  window.navigation?.addEventListener(
    "currententrychange",
    ({ from }) => {
      const before = from.url && YTT.Utils.commentRoute(new URL(from.url), { includeShorts: true });
      const after = YTT.Utils.commentRoute(new URL(location.href), { includeShorts: true });
      if (
        (before?.shorts || after?.shorts) &&
        (before?.key !== after?.key || before?.shorts !== after?.shorts)
      ) {
        clearFeedback();
      }
    },
    listenerOptions
  );
  document.addEventListener("fullscreenchange", syncFullscreen, listenerOptions);
  window.addEventListener("resize", renderPosition, listenerOptions);
  window.addEventListener(
    "pageshow",
    (event) => {
      syncFullscreen();
      watchTheme();
      if (event.persisted) {
        suspended = false;
        resetIdleTimer();
        refreshSettings();
        refreshPosition();
      }
    },
    listenerOptions
  );
  window.addEventListener(
    "pagehide",
    (event) => {
      suspended = true;
      finishGesture();
      clearFeedback();
      if (!event.persisted) {
        controller.abort();
        themeObserver.disconnect();
        chrome.runtime.onMessage.removeListener(onSettingsUpdated);
        host.remove();
      }
    },
    listenerOptions
  );

  // 挂在 YouTube 应用根节点之外，站内导航不需要重新挂载。
  root.append(host);
  themeObserver.observe(root, themeAttributes);
  systemTheme.addEventListener("change", syncTheme, listenerOptions);
  document.addEventListener("DOMContentLoaded", watchTheme, { ...listenerOptions, once: true });
  watchTheme();
  syncFullscreen();
  chrome.runtime.onMessage.addListener(onSettingsUpdated);
  refreshSettings();
  refreshPosition();

  async function refreshPosition() {
    const request = ++positionRequest;
    const response = await chrome.runtime
      .sendMessage({ type: GET_PAGE_TRANSLATION_BUTTON_POSITION })
      .catch(() => null);
    if (controller.signal.aborted || request !== positionRequest || gesture || !response) {
      return;
    }
    resetRevision = response.resetRevision ?? 0;
    const saved = response.position;
    position = Number.isFinite(saved?.x) && Number.isFinite(saved?.y) ? saved : null;
    renderPosition();
  }
})();
