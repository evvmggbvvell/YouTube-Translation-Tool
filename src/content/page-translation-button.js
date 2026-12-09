(function () {
  "use strict";

  const hostTag = "ytt-page-translation-button";
  if (document.querySelector(hostTag)) {
    return;
  }

  const size = 52;
  const errorOptions = { includeErrorCode: true };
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
      right: calc(100% + 8px);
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
      left: calc(100% + 8px);
      right: auto;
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
  feedback.dir = "auto";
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
    const key = community
      ? community.postId
        ? "pageTranslation.action.translatePostAndComments"
        : "pageTranslation.action.translatePosts"
      : page === "watch"
        ? "pageTranslation.action.translateTitlesAndComments"
        : page === "search"
          ? "pageTranslation.action.translateSearchResults"
          : shorts
            ? "pageTranslation.action.translateShortsDescriptionAndComments"
            : page
              ? "description.translateTitles"
              : "pageTranslation.action.translateLoadedComments";
    const label =
      YTT.UILanguage.textFor(uiLanguage, key) ||
      YTT.UILanguage.textFor(uiLanguage, "common.action.translate");
    button.lang = uiLanguage;
    feedback.lang = uiLanguage;
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  let position = null;
  let gesture = null;
  let hovered = false;
  let idleTimer;
  let feedbackTimer;
  let feedbackMessages = null;
  let dragged = false;
  let translationRun = null;
  let latestTranslationRun = null;
  let autoDim = YTT.Constants.DEFAULT_BUTTON_SETTINGS.autoDimPageTranslationButton;
  let settingsRevision = 0;
  let resetRevision = 0;
  let positionRequest = 0;
  let uiLanguage = YTT.Constants.DEFAULT_UI_LANGUAGE;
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
    const nextLanguage = response.settings.uiLanguage || uiLanguage;
    const loaded = await YTT.UILanguage.load(nextLanguage);
    if (suspended || revision !== settingsRevision) {
      return;
    }
    const ready = loaded || (nextLanguage !== "en" && (await YTT.UILanguage.load("en")));
    if (suspended || revision !== settingsRevision) {
      return;
    }
    if (ready) {
      uiLanguage = nextLanguage;
      syncLabel();
      renderFeedback();
    }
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
    feedbackMessages = null;
    feedback.hidden = true;
    resetIdleTimer();
  }

  function renderFeedback() {
    if (!feedbackMessages) {
      return;
    }
    const text = feedbackMessages
      .map(({ key, values = [], errorCode }) =>
        errorCode
          ? YTT.Utils.localTranslationError(errorCode, uiLanguage)
          : YTT.UILanguage.textFor(uiLanguage, key, ...values)
      )
      .filter(Boolean)
      .join(YTT.UILanguage.textFor(uiLanguage, "pageTranslation.feedback.separator") || " · ");
    if (feedback.textContent !== text) {
      feedback.textContent = text;
    }
    feedback.hidden = !text;
  }

  function showFeedback(messages, persistent = false) {
    clearTimeout(feedbackTimer);
    const spaceOnLeft = host.getBoundingClientRect().left;
    feedback.classList.toggle("on-right", spaceOnLeft < (innerWidth - size) / 2);
    feedbackMessages = messages;
    renderFeedback();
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
    if (autoDim && !suspended && !host.hidden && !hovered && !gesture && !feedbackMessages) {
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
      return key
        ? { key }
        : descriptionErrorFeedback(outcome, "description.couldNotTranslateVideoDescription");
    }
  }

  function descriptionErrorFeedback(outcome, key) {
    return YTT.Utils.localTranslationError(outcome, uiLanguage) ? { errorCode: outcome } : { key };
  }

  async function translatePage() {
    if (translationRun) {
      return;
    }
    const run = {};
    translationRun = run;
    latestTranslationRun = run;
    showFeedback([{ key: "common.status.translating" }], true);

    const commentProgress = ({ translated, failed, pending, limit }) => {
      if (translationRun !== run) {
        return;
      }
      const key = pending
        ? failed
          ? "pageTranslation.progress.translatingWithFailures"
          : "pageTranslation.progress.translating"
        : failed
          ? "pageTranslation.progress.scrollForMoreWithFailures"
          : "pageTranslation.progress.scrollForMore";
      const values = [translated, limit, failed];
      const previous = feedbackMessages?.[0];
      if (
        previous?.key !== key ||
        values.some((value, index) => value !== previous.values[index])
      ) {
        showFeedback([{ key, values }], true);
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
        showFeedback([message]);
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
      page && !community ? YTT.VideoTitleTranslation.translateLoaded(errorOptions) : undefined,
      hasComments || (!page && !community)
        ? YTT.CommentTranslation.translateLoaded(commentProgress)
        : undefined,
      hasCommunityPosts ? YTT.CommunityPostTranslation.translateLoaded(errorOptions) : undefined,
      page === "watch" || isShorts
        ? YTT.VideoDescriptionTranslation.translateLoaded(
            descriptionClick,
            descriptionSettled,
            errorOptions
          )
        : undefined,
      page === "search"
        ? YTT.ChannelNameTranslation?.translateSearchLoaded(errorOptions)
        : undefined,
      page === "search"
        ? YTT.ChannelDescriptionTranslation?.translateSearchLoaded(errorOptions)
        : undefined,
      page === "search"
        ? YTT.VideoDescriptionTranslation?.translateSearchPreviews(errorOptions)
        : undefined,
      page === "playlist" || page === "channel"
        ? YTT.VideoDescriptionTranslation.translatePlaylistDescriptions(errorOptions)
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
    const add = (key, ...values) => messages.push({ key, values });
    const addFailure = (summary, key) => {
      if (summary.errorCode) {
        messages.push({ errorCode: summary.errorCode });
      } else {
        add(key, summary.failed);
      }
    };
    if (titles.status === "rejected") {
      add("pageTranslation.titles.failed");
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
        add("pageTranslation.titles.empty");
      } else if (allExisting) {
        add("pageTranslation.titles.alreadyTranslated");
      }
      if (applied) {
        add("pageTranslation.titles.translatedCount", applied);
      }
      if (cached) {
        add("pageTranslation.titles.cachedCount", cached);
      }
      if (unchanged) {
        add("pageTranslation.titles.unchangedCount", unchanged);
      }
      if (invalid) {
        add("pageTranslation.titles.invalidCount", invalid);
      }
      if (filtered) {
        add("pageTranslation.titles.filteredCount", filtered);
      }
      if (unresolved) {
        add("pageTranslation.titles.unresolvedCount", unresolved);
      }
      if (skipped && !allExisting) {
        add("pageTranslation.titles.skippedCount", skipped);
      }
      if (deferred) {
        add("pageTranslation.titles.deferredCount", deferred);
      }
      if (failed) {
        addFailure(titles.value, "pageTranslation.titles.failedCount");
      }
    }
    if (page === "watch") {
      const outcome =
        run.descriptionOutcome ?? (description.status === "rejected" ? "error" : description.value);
      const message = watchDescriptionFeedback(outcome, descriptionClick);
      if (message) {
        messages.push(message);
      }
    } else if (description.status === "rejected" || description.value === "error") {
      add("pageTranslation.shortsDescription.failed");
    } else if (description.value === "done") {
      add("pageTranslation.shortsDescription.translated");
    } else if (description.value === "waiting") {
      add("pageTranslation.shortsDescription.expandToTranslate");
    } else if (description.value === "existing") {
      if (!isShorts || comments.value === "panel-closed") {
        add("pageTranslation.shortsDescription.alreadyTranslated");
      }
    } else if (description.value === "unchanged") {
      if (!isShorts || comments.value === "panel-closed") {
        add("pageTranslation.shortsDescription.unchanged");
      }
    } else if (description.value) {
      messages.push(
        descriptionErrorFeedback(description.value, "pageTranslation.shortsDescription.failed")
      );
    }
    if (posts.status === "rejected") {
      add("pageTranslation.posts.failed");
    } else if (posts.value) {
      const { applied, failed } = posts.value;
      if (applied) {
        add("pageTranslation.posts.processedCount", applied);
      }
      if (failed) {
        addFailure(posts.value, "pageTranslation.posts.failedCount");
      }
      if (!applied && !failed && !hasComments && community) {
        add("pageTranslation.posts.empty");
      }
    }
    if (comments.status === "rejected" || comments.value === "error") {
      add("pageTranslation.comments.failed");
    } else if (comments.value === "done") {
      add("pageTranslation.comments.translated");
    } else if (comments.value === "panel-closed") {
      if (!isShorts || (description.status === "fulfilled" && description.value === undefined)) {
        add("pageTranslation.comments.openShortsPanel");
      }
    } else if (comments.value === "unsupported") {
      add("pageTranslation.comments.unsupportedPage");
    } else if (comments.value === "empty" && !page && !community) {
      add("pageTranslation.comments.empty");
    }
    if (searchChannels.status === "rejected") {
      add("pageTranslation.channelNames.failed");
    } else if (searchChannels.value) {
      const { applied, failed } = searchChannels.value;
      if (applied) {
        add("pageTranslation.channelNames.translatedCount", applied);
      }
      if (failed) {
        addFailure(searchChannels.value, "pageTranslation.channelNames.failedCount");
      }
    }
    if (searchChannelDescriptions.status === "rejected") {
      add("pageTranslation.channelDescriptions.failed");
    } else if (searchChannelDescriptions.value) {
      const { applied, failed } = searchChannelDescriptions.value;
      if (applied) {
        add("pageTranslation.channelDescriptions.translatedCount", applied);
      }
      if (failed) {
        addFailure(
          searchChannelDescriptions.value,
          "pageTranslation.channelDescriptions.failedCount"
        );
      }
    }
    if (searchDescriptions.status === "rejected") {
      add("pageTranslation.descriptionPreviews.failed");
    } else if (searchDescriptions.value) {
      const { applied, failed } = searchDescriptions.value;
      if (applied) {
        add("pageTranslation.descriptionPreviews.translatedCount", applied);
      }
      if (failed) {
        addFailure(searchDescriptions.value, "pageTranslation.descriptionPreviews.failedCount");
      }
    }
    if (playlistDescriptions.status === "rejected") {
      add("pageTranslation.playlistDescriptions.failed");
    } else if (playlistDescriptions.value) {
      const { applied, failed } = playlistDescriptions.value;
      if (applied) {
        add("pageTranslation.playlistDescriptions.translatedCount", applied);
      }
      if (failed) {
        addFailure(playlistDescriptions.value, "pageTranslation.playlistDescriptions.failedCount");
      }
    }
    if (messages.length) {
      showFeedback(messages);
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
        showFeedback([{ key: "pageTranslation.diagnostics.empty" }]);
        return;
      }
      showFeedback([
        {
          key: "pageTranslation.diagnostics.exported",
          values: [detail.count, detail.problemCount]
        }
      ]);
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
  syncLabel();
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
