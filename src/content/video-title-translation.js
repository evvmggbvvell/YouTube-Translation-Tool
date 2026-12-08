(function () {
  "use strict";

  const detector = YTT.TitleDetector;
  const codes = YTT.Messages;
  const requestSize = 12;
  const cacheLimit = 500;
  const ignoredMutationRoot =
    "#movie_player, ytd-comments, ytd-masthead, .ytt-comment-translation, .ytt-post-translation, .ytt-native-translation-toggle, " +
    ".ytt-description-actions, .ytt-channel-description-button, .ytt-channel-description-status, .ytt-channel-name-button, .ytt-channel-name-status";
  const translated = new Map();
  const cache = new Map();
  const confirmedUnchanged = new Set();
  const confirmedFiltered = new Set();
  const retryCounts = new Map();
  const lastFailures = new Map();
  let pending = null;
  let navigating = false;
  let displaySettings = null;
  let settingsRequest = null;
  let route = detector.route();
  let routeRevision = 0;
  let frame = 0;
  let fullRestoreScheduled = false;
  const changedQueueRows = new Set();
  let checked = new WeakMap();
  let autoRestore = true;
  let lastRunDiagnostics = null;
  let lastRunProblemTexts = new Map();

  function scriptFlags(text) {
    const sample = String(text || "");
    return {
      hangul: /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/u.test(sample),
      kana: /[\u3040-\u309f\u30a0-\u30ff\u31f0-\u31ff]/u.test(sample),
      han: /\p{Script=Han}/u.test(sample),
      latin: /\p{Script=Latin}/u.test(sample)
    };
  }

  function lastDiagnostics() {
    if (!lastRunDiagnostics) {
      return null;
    }
    return {
      ...lastRunDiagnostics,
      summary: { ...lastRunDiagnostics.summary },
      items: lastRunDiagnostics.items.map((item) => ({
        ...item,
        scripts: { ...item.scripts }
      }))
    };
  }

  // 仅在用户明确主动触发本地调试导出时包含问题标题的原文与对应模型输出，绝不持久化或上传。
  function exportDiagnostics() {
    const snapshot = lastDiagnostics();
    if (!snapshot) {
      return null;
    }
    return {
      exportedAt: new Date().toISOString(),
      ...snapshot,
      items: snapshot.items.map((item) => {
        const problemText = lastRunProblemTexts.get(item.index);
        if (!problemText) {
          return item;
        }
        return {
          ...item,
          originalText: problemText.originalText,
          modelText: problemText.modelText
        };
      })
    };
  }

  function downloadDiagnosticsJson() {
    const payload = exportDiagnostics();
    if (!payload) {
      window.dispatchEvent(
        new CustomEvent("ytt-title-diagnostics-exported", {
          detail: { ok: false }
        })
      );
      return false;
    }
    const json = JSON.stringify(payload, null, 2);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ytt-title-diagnostics-${stamp}.json`;
    link.style.display = "none";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const problemCount = payload.items.filter(
      (item) => item.stage === "invalid" || item.stage === "failed" || item.stage === "mount-failed"
    ).length;
    window.dispatchEvent(
      new CustomEvent("ytt-title-diagnostics-exported", {
        detail: { ok: true, count: payload.items.length, problemCount }
      })
    );
    return true;
  }

  function insertionPoint({ element, owner, pageType }) {
    if (pageType === "history" && owner.matches("ytd-video-renderer")) {
      const wrapper = element.closest("#meta > #title-wrapper > h3.title-and-badge")?.parentElement;
      if (
        wrapper &&
        owner.contains(wrapper) &&
        wrapper.parentElement.querySelector(":scope > #title-wrapper ~ ytd-video-meta-block")
      ) {
        return wrapper;
      }
    }
    const heading = element.closest("h1, h2, h3, h4, [role='heading'], #title");
    return heading && owner.contains(heading) ? heading : element;
  }

  function togglePoint(point) {
    return point.closest("a[href]") || point;
  }

  function usesCardToggle(record) {
    return record.pageType === "search" && record.titleType === "card";
  }

  function syncToggleLabel(button, showOriginal, grouped = false) {
    const locale = YTT.UILanguage;
    const label = showOriginal
      ? (grouped
          ? locale?.text("common.action.viewTranslation")
          : locale?.text("common.action.showTranslation")) || "Show translation"
      : locale?.text("common.action.showOriginal") || "Show original";
    if (button.textContent !== label) {
      button.textContent = label;
    }
  }

  function createGroupToggle(placement) {
    let cards = new WeakMap();
    const activeCards = new Set();
    const detachedIntent = new Map();

    function textContainer(card) {
      if (card.matches("ytd-video-renderer")) {
        return card.querySelector(".text-wrapper") || card.querySelector("#meta") || card;
      }
      if (card.matches("ytd-channel-renderer")) {
        return card.querySelector("#info") || card.querySelector("#info-section") || card;
      }
      if (card.matches("yt-official-card-view-model")) {
        return (
          card.querySelector(".ytPageHeaderViewModelHeadlineInfo") ||
          card.querySelector("yt-page-header-view-model") ||
          card
        );
      }
      return (
        card.querySelector(".ytLockupMetadataViewModelTextContainer") ||
        card.querySelector("yt-lockup-metadata-view-model") ||
        card.querySelector(".ytLockupViewModelMetadata") ||
        card
      );
    }

    function syncButton(card, state) {
      if (!state || !state.parts.size || !card.isConnected) {
        state?.button.remove();
        activeCards.delete(card);
        if (placement && state?.identity && !card.isConnected) {
          detachedIntent.set(state.identity, state.showOriginal);
          if (detachedIntent.size > cacheLimit) {
            detachedIntent.delete(detachedIntent.keys().next().value);
          }
        }
        return;
      }
      if (placement) {
        const anchor = placement.anchor(card);
        if (!anchor || placement.identity(card) !== state.identity) {
          state.button.remove();
          return;
        }
        syncToggleLabel(state.button, state.showOriginal, true);
        if (anchor.nextElementSibling !== state.button) {
          anchor.after(state.button);
        }
        activeCards.add(card);
        return;
      }
      const container = textContainer(card);
      for (const extra of container.querySelectorAll(":scope > .ytt-search-card-toggle")) {
        if (extra !== state.button) {
          extra.remove();
        }
      }
      syncToggleLabel(state.button, state.showOriginal, true);
      if (state.button.parentElement !== container || container.lastElementChild !== state.button) {
        container.append(state.button);
      }
      activeCards.add(card);
    }

    function ensureState(card) {
      let state = cards.get(card);
      const identity = placement?.identity(card);
      if (state && state.identity !== identity) {
        state.button.remove();
        state = null;
      }
      if (!state) {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "ytt-video-title-original-toggle " +
          (placement ? "ytt-video-title-playlist-name-toggle" : "ytt-search-card-toggle");
        state = {
          identity,
          showOriginal: detachedIntent.get(identity) ?? false,
          parts: new Map(),
          button
        };
        detachedIntent.delete(identity);
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          event.preventDefault();
          const current = cards.get(card);
          if (
            !current ||
            !current.parts.size ||
            !card.isConnected ||
            current.identity !== placement?.identity(card)
          ) {
            return;
          }
          current.showOriginal = !current.showOriginal;
          for (const part of [...current.parts.values()]) {
            part.apply(current.showOriginal);
          }
          syncButton(card, current);
          if (current.button.isConnected) {
            current.button.focus({ preventScroll: true });
          }
        });
        cards.set(card, state);
      }
      return state;
    }

    return Object.freeze({
      getShowOriginal(card) {
        const state = cards.get(card);
        const identity = placement?.identity(card);
        return state?.identity === identity
          ? state?.showOriginal === true
          : detachedIntent.get(identity) === true;
      },
      refresh() {
        for (const card of activeCards) {
          syncButton(card, cards.get(card));
        }
      },
      refreshUILanguage() {
        for (const card of activeCards) {
          const state = cards.get(card);
          if (state?.button.isConnected) {
            syncToggleLabel(state.button, state.showOriginal, true);
          }
        }
      },
      register(card, name, { apply }) {
        const state = ensureState(card);
        state.parts.set(name, { apply });
        syncButton(card, state);
      },
      unregister(card, name) {
        const state = cards.get(card);
        if (!state) {
          return;
        }
        state.parts.delete(name);
        syncButton(card, state);
      },
      has(card, name) {
        const state = cards.get(card);
        return Boolean(state?.parts.has(name) && state.button.isConnected);
      },
      reset() {
        for (const card of [...activeCards]) {
          cards.get(card)?.button.remove();
        }
        activeCards.clear();
        detachedIntent.clear();
        cards = new WeakMap();
      }
    });
  }

  const searchCardToggle = createGroupToggle();
  function currentPlaylistUnit(scope) {
    const selector = scope.matches("ytd-shelf-renderer")
      ? "h2 a[href] #title"
      : "yt-dynamic-text-view-model h1";
    for (const title of scope.querySelectorAll(selector)) {
      const unit = detector.playlistUnit(title);
      if (unit?.scope === scope) {
        return unit;
      }
    }
    return null;
  }

  const playlistToggle = createGroupToggle({
    identity(scope) {
      const unit = currentPlaylistUnit(scope);
      return unit ? JSON.stringify([unit.routeKey, unit.playlistId]) : null;
    },
    anchor(scope) {
      const unit = currentPlaylistUnit(scope);
      if (!unit) {
        return null;
      }
      const { description, heading } = unit;
      const text = description?.matches("yt-description-preview-view-model")
        ? description.querySelector("truncated-text-content > span.ytAttributedStringHost")
            ?.textContent
        : description?.textContent;
      if (text?.trim() && description.checkVisibility({ visibilityProperty: true })) {
        return description;
      }
      return heading;
    }
  });

  function sharedToggle(record) {
    if (usesCardToggle(record)) {
      return { toggle: searchCardToggle, scope: record.owner };
    }
    if (record.titleType === "playlist-name") {
      const unit = detector.playlistUnit(record.element);
      if (unit) {
        return { toggle: playlistToggle, scope: unit.scope };
      }
    }
    return null;
  }

  function clearPresentation({ record, toggle, edits, shared }, keepCardRegistration = false) {
    for (const { node, original, replacement } of edits || []) {
      if (record.element.contains(node) && node.data === replacement) {
        node.data = original;
      }
    }
    record.element.classList.remove("ytt-video-title-replacement");
    toggle.remove();
    if (!keepCardRegistration && shared) {
      shared.toggle.unregister(shared.scope, "title");
    }
  }

  function replaceText(entry) {
    const nodes = detector.titleNodes(entry.record.element).filter((node) => node.data.trim());
    const replacements = new Map();
    let remaining = entry.translation;
    let first = null;
    for (const node of nodes) {
      // 原标题中的话题标签等链接由 YouTube 管理，保留链接及其文字。
      const link = node.parentElement.closest("a[href]");
      if (link && entry.record.element.contains(link) && link !== entry.record.element) {
        const label = node.data.trim();
        const index = remaining.indexOf(label);
        if (index >= 0) {
          if (first) {
            replacements.set(first, remaining.slice(0, index));
            first = null;
          }
          remaining = remaining.slice(index + label.length);
        }
      } else {
        first ||= node;
        replacements.set(node, "");
      }
    }
    if (first) {
      replacements.set(first, remaining);
    } else if (remaining.trim() && replacements.size) {
      const last = Array.from(replacements.keys()).at(-1);
      replacements.set(last, replacements.get(last) + remaining);
    }
    entry.edits = Array.from(replacements, ([node, replacement]) => ({
      node,
      original: node.data,
      replacement
    }));
    if (!entry.edits.some(({ original, replacement }) => original.trim() !== replacement.trim())) {
      return false;
    }
    for (const { node, replacement } of entry.edits) {
      node.data = replacement;
    }
    entry.replacedText = detector.titleText(entry.record.element);
    return Boolean(entry.replacedText);
  }

  function render(entry) {
    const { record, point, toggle } = entry;
    const cardToggle = Boolean(entry.shared);
    entry.edits = null;
    if (!entry.showOriginal) {
      if (!replaceText(entry)) {
        return;
      }
      record.element.classList.add("ytt-video-title-replacement");
    }
    if (cardToggle || record.miniplayer || record.noToggle) {
      return;
    }
    syncToggleLabel(toggle, entry.showOriginal);
    // 按钮位于原生链接外，标题、缩略图与列表条目仍使用原来的链接。
    togglePoint(point).after(toggle);
  }

  function createEntry(record, translation) {
    const toggle = document.createElement("button");
    toggle.className = "ytt-video-title-original-toggle";
    if (record.titleType === "playlist-name") {
      toggle.classList.add("ytt-video-title-playlist-name-toggle");
    }
    toggle.type = "button";
    const shared = sharedToggle(record);
    const entry = {
      record,
      page: detector.route(),
      point: insertionPoint(record),
      toggle,
      translation,
      shared,
      showOriginal: shared?.toggle.getShowOriginal(shared.scope) ?? false
    };
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (
        translated.get(entry.record.element) === entry &&
        presentationIsCurrent(entry, entry.page)
      ) {
        clearPresentation(entry);
        entry.showOriginal = !entry.showOriginal;
        mount(entry);
        toggle.focus({ preventScroll: true });
      }
    });
    return entry;
  }

  function refreshUILanguage() {
    for (const { toggle, showOriginal } of translated.values()) {
      if (toggle.isConnected) {
        syncToggleLabel(toggle, showOriginal);
      }
    }
    searchCardToggle.refreshUILanguage();
    playlistToggle.refreshUILanguage();
  }

  function presentationIsCurrent(entry, page = detector.route()) {
    const { record, point, toggle, edits } = entry;
    if (insertionPoint(record) !== point) {
      return false;
    }
    if (
      record.titleType === "playlist-name" &&
      (entry.shared?.scope !== sharedToggle(record)?.scope ||
        (record.owner.matches?.("ytd-playlist-panel-renderer") &&
          Boolean(record.noToggle) !== record.owner.hasAttribute("collapsed")))
    ) {
      return false;
    }
    const textOnly = entry.shared || record.miniplayer || record.noToggle;
    if (edits) {
      return Boolean(
        entry.replacedText &&
        detector.isCurrent(record, entry.replacedText, page) &&
        (textOnly || togglePoint(point).nextElementSibling === toggle) &&
        edits.every(
          ({ node, replacement }) => record.element.contains(node) && node.data === replacement
        )
      );
    }
    if (textOnly && entry.showOriginal) {
      return detector.isCurrent(record, undefined, page);
    }
    return (
      detector.isCurrent(record, undefined, page) &&
      togglePoint(point).nextElementSibling === toggle
    );
  }

  function mount(entry) {
    const mini = entry.record.miniplayer;
    if (mini && !detector.isCurrent(entry.record)) {
      return false;
    }
    render(entry);
    const cardToggle = entry.shared;
    const textOnly = Boolean(cardToggle || mini || entry.record.noToggle);
    const visibleOk =
      entry.record.titleType === "miniplayer-queue" ||
      entry.record.titleType === "player-title" ||
      (textOnly
        ? entry.showOriginal ||
          Boolean(entry.edits && entry.record.element.checkVisibility({ visibilityProperty: true }))
        : entry.toggle.checkVisibility({ visibilityProperty: true }));
    if (presentationIsCurrent(entry) && visibleOk) {
      translated.set(entry.record.element, entry);
      if (entry.record.titleType === "miniplayer-queue") {
        checked.delete(entry.record.element);
      }
      if (cardToggle) {
        cardToggle.toggle.register(cardToggle.scope, "title", {
          apply(showOriginal) {
            if (translated.get(entry.record.element) !== entry) {
              return;
            }
            clearPresentation(entry, true);
            entry.showOriginal = showOriginal;
            mount(entry);
          }
        });
      }
      return true;
    }
    clearPresentation(entry);
    translated.delete(entry.record.element);
    return false;
  }

  async function readSettings() {
    const request = chrome.runtime.sendMessage({ type: codes.GET_VIDEO_TITLE_SETTINGS });
    settingsRequest = request;
    let settings;
    try {
      settings = await request;
      if (settingsRequest !== request) {
        return settingsRequest || displaySettings;
      }
    } finally {
      if (settingsRequest === request) {
        settingsRequest = null;
      }
    }
    if (!settings?.ok) {
      return settings;
    }
    const previous = displaySettings;
    const translationChanged =
      previous?.targetLanguage !== settings.targetLanguage ||
      previous?.modelId !== settings.modelId;
    if (translationChanged) {
      cache.clear();
      confirmedUnchanged.clear();
      confirmedFiltered.clear();
      retryCounts.clear();
      lastFailures.clear();
    } else if (!settings.cacheTitles) {
      cache.clear();
    }
    displaySettings = settings;
    if (previous && Object.keys(settings).every((key) => previous[key] === settings[key])) {
      displaySettings = previous;
      return previous;
    }
    for (const entry of [...translated.values()]) {
      const { record } = entry;
      if (
        translationChanged ||
        !eligible(record, settings) ||
        !presentationIsCurrent(entry, entry.page)
      ) {
        clearPresentation(entry);
        translated.delete(record.element);
      }
    }
    return settings;
  }

  function loadedTitles(page) {
    return detector.detect(page, {
      includeMainOutsideViewport: true,
      includeLoaded: true
    });
  }

  function sameTitle(first, second) {
    return (
      first.routeKey === second.routeKey &&
      first.videoId === second.videoId &&
      first.playlistId === second.playlistId &&
      first.titleType === second.titleType &&
      first.originalText === second.originalText
    );
  }

  function eligible(record, settings) {
    return Boolean(
      settings?.translateTitles !== false &&
      YTT.Constants.isTranslationEngine(settings?.modelId) &&
      record.originalText.length <= 500 &&
      ((record.titleType !== "main" && record.titleType !== "player-title") ||
        settings.translateMain) &&
      (record.titleType !== "sidebar" || settings.translateSidebar)
    );
  }

  function reconcile(page, queueRows) {
    let records;
    for (const [element, entry] of [...translated]) {
      if (queueRows && !queueRows.has(entry.record.owner)) {
        continue;
      }
      if (presentationIsCurrent(entry, page)) {
        entry.page = page;
      } else if (!presentationIsCurrent(entry, entry.page)) {
        clearPresentation(entry);
        translated.delete(element);
        if (
          !navigating &&
          entry.page?.key === page?.key &&
          eligible(entry.record, displaySettings)
        ) {
          const candidates =
            entry.record.titleType === "miniplayer-queue"
              ? detector.detect(page, { restoreQueue: true, queueRows: [entry.record.owner] })
              : (records ??= detector.detect(page, {
                  includeMainOutsideViewport: true,
                  includeLoaded: true
                }));
          const record = candidates.find(
            (record) =>
              (record.owner === entry.record.owner ||
                (entry.shared?.toggle === playlistToggle && !entry.shared.scope.isConnected)) &&
              sameTitle(record, entry.record) &&
              !translated.has(record.element)
          );
          if (record) {
            entry.record = record;
            entry.point = insertionPoint(record);
            entry.shared = sharedToggle(record);
            if (entry.shared) {
              entry.showOriginal = entry.shared.toggle.getShowOriginal(entry.shared.scope);
            } else if (record.noToggle) {
              entry.showOriginal = false;
            }
            mount(entry);
          }
        }
      }
    }
    if (!queueRows) {
      playlistToggle.refresh();
    }
  }

  function cacheKey(record, settings) {
    const identity = record.videoId
      ? ["video", record.videoId]
      : record.isMix || /^RD/.test(record.playlistId || "")
        ? ["mix", record.playlistId]
        : ["playlist", record.playlistId];
    return JSON.stringify([
      identity,
      record.originalText,
      settings.targetLanguage,
      settings.modelId,
      YTT.Constants.TITLE_PROMPT_VERSION
    ]);
  }

  function remember(key, translation) {
    confirmedUnchanged.delete(key);
    confirmedFiltered.delete(key);
    retryCounts.delete(key);
    lastFailures.delete(key);
    cache.delete(key);
    cache.set(key, translation);
    if (cache.size > cacheLimit) {
      cache.delete(cache.keys().next().value);
    }
  }

  function rememberUnchanged(key) {
    cache.delete(key);
    confirmedFiltered.delete(key);
    retryCounts.delete(key);
    lastFailures.delete(key);
    confirmedUnchanged.delete(key);
    confirmedUnchanged.add(key);
    if (confirmedUnchanged.size > cacheLimit) {
      confirmedUnchanged.delete(confirmedUnchanged.values().next().value);
    }
  }

  function rememberFiltered(key) {
    cache.delete(key);
    confirmedUnchanged.delete(key);
    confirmedFiltered.delete(key);
    confirmedFiltered.add(key);
    if (confirmedFiltered.size > cacheLimit) {
      confirmedFiltered.delete(confirmedFiltered.values().next().value);
    }
    recordRetry(key, "filtered", codes.CONTENT_FILTER);
  }

  function recordRetry(key, classification = "", errorCode = "") {
    retryCounts.set(key, (retryCounts.get(key) || 0) + 1);
    if (retryCounts.size > cacheLimit) {
      retryCounts.delete(retryCounts.keys().next().value);
    }
    const previous = lastFailures.get(key);
    const nextFailure = {
      classification: classification || previous?.classification || "",
      errorCode: errorCode || previous?.errorCode || ""
    };
    if (nextFailure.classification || nextFailure.errorCode) {
      lastFailures.delete(key);
      lastFailures.set(key, nextFailure);
      if (lastFailures.size > cacheLimit) {
        lastFailures.delete(lastFailures.keys().next().value);
      }
    }
  }

  function requestItem(record, id) {
    return {
      id,
      text: record.originalText,
      videoId: record.videoId,
      playlistId: record.playlistId
    };
  }

  function requestRestoreFrame() {
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        restoreCached().catch(() => {});
      });
    }
  }

  function scheduleRestore(queueRows) {
    if (queueRows && !fullRestoreScheduled) {
      for (const row of queueRows) {
        changedQueueRows.add(row);
      }
    } else if (!queueRows) {
      fullRestoreScheduled = true;
      changedQueueRows.clear();
    }
    requestRestoreFrame();
  }

  function syncRoute(page) {
    if (route?.key !== page?.key) {
      route = page;
      autoRestore = true;
      routeRevision++;
      pending = null;
      checked = new WeakMap();
      retryCounts.clear();
      lastFailures.clear();
      lastRunProblemTexts = new Map();
      searchCardToggle.reset();
      playlistToggle.reset();
    }
  }

  let restoring = false;
  async function restoreCached() {
    if (restoring) {
      if (fullRestoreScheduled) {
        if ([...translated.values()].some(({ record }) => record.miniplayer)) {
          reconcile(detector.route());
        }
      } else {
        await reconcileAndRestore(changedQueueRows, true);
      }
      return;
    }
    const queueRows = fullRestoreScheduled ? undefined : new Set(changedQueueRows);
    fullRestoreScheduled = false;
    changedQueueRows.clear();
    restoring = true;
    try {
      await reconcileAndRestore(queueRows);
    } finally {
      restoring = false;
      if (fullRestoreScheduled || changedQueueRows.size) {
        requestRestoreFrame();
      }
    }
  }

  function existingVideoTranslation(record) {
    if (!record.videoId) {
      return "";
    }
    for (const entry of translated.values()) {
      if (
        entry.record.videoId === record.videoId &&
        entry.record.originalText === record.originalText &&
        entry.translation &&
        entry.translation !== record.originalText
      ) {
        return entry.translation;
      }
    }
    return "";
  }

  function applyCachedTitle(record, translation) {
    if (
      translation !== record.originalText &&
      !translated.has(record.element) &&
      detector.isCurrent(record)
    ) {
      mount(createEntry(record, translation));
    }
  }

  function restoreMemoryTitle(record, key) {
    const translation = cache.get(key);
    if (translation === undefined) {
      return false;
    }
    if (translation === record.originalText) {
      cache.delete(key);
      return false;
    }
    remember(key, translation);
    applyCachedTitle(record, translation);
    return true;
  }

  function canRestoreCached(page, settings) {
    return page && !navigating && !pending && autoRestore && settings?.cacheTitles;
  }

  async function reconcileAndRestore(queueRows, memoryOnly = false) {
    const page = detector.route();
    if (route?.key !== page?.key) {
      queueRows = undefined;
    }
    syncRoute(page);
    reconcile(page, queueRows);
    const settings = displaySettings;
    const allowLookup = canRestoreCached(page, settings);
    const allowReuse =
      page?.pageType === "watch" && !navigating && !pending && autoRestore && settings?.ok;
    if (!allowLookup && !allowReuse) {
      return;
    }
    const revision = routeRevision;
    const active = () =>
      revision === routeRevision &&
      detector.route()?.key === page.key &&
      !navigating &&
      !pending &&
      autoRestore &&
      displaySettings === settings;
    const candidates = [];
    for (const record of detector.detect(page, {
      includeMainOutsideViewport: true,
      includeLoaded: true,
      restoreQueue: true,
      queueRows
    })) {
      if (translated.has(record.element) || !eligible(record, settings)) {
        continue;
      }
      const reuseAllowed =
        record.titleType === "player-title" || record.titleType === "playlist-next";
      if (!allowLookup && !reuseAllowed) {
        continue;
      }
      const existing = reuseAllowed ? existingVideoTranslation(record) : "";
      if (existing) {
        applyCachedTitle(record, existing);
        continue;
      }
      if (!allowLookup) {
        continue;
      }
      const key = cacheKey(record, settings);
      if (restoreMemoryTitle(record, key) && record.titleType === "miniplayer-queue") {
        continue;
      }
      if (!memoryOnly && checked.get(record.element) !== key) {
        candidates.push({ record, key });
      }
    }
    for (let i = 0; i < candidates.length && active(); i += 100) {
      const chunk = candidates.slice(i, i + 100);
      const result = await chrome.runtime
        .sendMessage({
          type: codes.LOOKUP_VIDEO_TITLES,
          modelId: settings.modelId,
          targetLanguage: settings.targetLanguage,
          itemsToTranslate: chunk.map(({ record }, index) => requestItem(record, "title-" + index))
        })
        .catch(() => null);
      if (!active()) {
        return;
      }
      if (result?.ok) {
        for (const { record, key } of chunk) {
          checked.set(record.element, key);
        }
      }
      for (const { id, translatedText } of result?.data?.translations || []) {
        const item = chunk[Number(id.slice(6))];
        if (item && translatedText !== item.record.originalText) {
          remember(item.key, translatedText);
          applyCachedTitle(item.record, translatedText);
          if (item.record.titleType === "miniplayer-queue") {
            checked.delete(item.record.element);
          }
        }
      }
    }
  }

  function ownPresentation(node) {
    return (
      node.parentElement?.closest(".ytt-video-title-original-toggle") ||
      node.matches?.(".ytt-video-title-original-toggle")
    );
  }

  function restoreInsertedQueueRows(mutations) {
    const settings = displaySettings;
    if (!cache.size || settingsRequest || !canRestoreCached(route, settings)) {
      return;
    }
    const rows = new Set();
    // 队列可能整棵重建，只在本批新增子树里查找队列行。
    for (const { type, target, addedNodes } of mutations) {
      if (type !== "childList" || !addedNodes.length || target.closest?.(ignoredMutationRoot)) {
        continue;
      }
      for (const node of addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE || !node.isConnected || ownPresentation(node)) {
          continue;
        }
        if (node.matches(detector.miniplayerRow)) {
          rows.add(node);
        }
        for (const row of node.querySelectorAll(detector.miniplayerRow)) {
          rows.add(row);
        }
      }
    }
    if (!rows.size || detector.route()?.key !== route.key) {
      return;
    }
    for (const record of detector.detect(route, { restoreQueue: true, queueRows: rows })) {
      if (!translated.has(record.element) && eligible(record, settings)) {
        restoreMemoryTitle(record, cacheKey(record, settings));
      }
    }
  }

  const observer = new MutationObserver((mutations) => {
    restoreInsertedQueueRows(mutations);
    const queueRows = new Set();
    if (
      mutations.some(({ target, type, attributeName, addedNodes, removedNodes }) => {
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        const inIgnoredRoot =
          element?.closest(ignoredMutationRoot) &&
          !element?.closest(
            "#movie_player .ytp-chrome-top .ytp-title, #movie_player .ytp-fullscreen-metadata"
          );
        if (
          ownPresentation(target) ||
          inIgnoredRoot ||
          (attributeName === "style" &&
            (!element || !detector.hasMiniplayerTitles(element, false))) ||
          (attributeName === "title" &&
            (route?.pageType !== "downloads" || !element?.matches("a#video-title-link")))
        ) {
          return false;
        }
        const row = element?.closest(detector.miniplayerRow);
        if (row && attributeName !== "within-miniplayer") {
          const title = element.closest("#video-title");
          if (
            attributeName === "selected" ||
            (row.hasAttribute("selected") &&
              (attributeName === "href" ||
                attributeName === "id" ||
                (type === "childList" && !title)))
          ) {
            return true;
          }
          if (
            type === "attributes" &&
            attributeName !== "href" &&
            attributeName !== "id" &&
            !(
              title &&
              element !== title &&
              ["hidden", "inert", "aria-hidden"].includes(attributeName)
            )
          ) {
            return false;
          }
          const entry = translated.get(title);
          if (
            type !== "characterData" ||
            (title && (!entry || !presentationIsCurrent(entry, entry.page)))
          ) {
            queueRows.add(row);
          }
          return false;
        }
        if (type === "childList") {
          const nodes = [...addedNodes, ...removedNodes];
          if (
            nodes.length &&
            nodes.every((node) => node.matches?.(detector.miniplayerRow + ":not([selected])"))
          ) {
            for (const node of nodes) {
              queueRows.add(node);
            }
            return false;
          }
        }
        if (
          attributeName === "class" &&
          translated.has(target) &&
          presentationIsCurrent(translated.get(target), translated.get(target).page)
        ) {
          return false;
        }
        if (type === "characterData") {
          const entry = [...translated.values()].find(({ record }) =>
            record.element.contains(target)
          );
          return !entry || !presentationIsCurrent(entry, entry.page);
        }
        if (type === "childList") {
          return (
            [...addedNodes, ...removedNodes].some((node) => !ownPresentation(node)) ||
            [...translated.values()].some((entry) => !presentationIsCurrent(entry, entry.page))
          );
        }
        return true;
      })
    ) {
      scheduleRestore();
    } else if (queueRows.size) {
      scheduleRestore(queueRows);
    }
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "href",
      "title",
      "id",
      "class",
      "page-subtype",
      "playlist-id",
      "video-id",
      "fullscreen",
      "collapsed",
      "selected",
      "within-miniplayer",
      "aria-hidden",
      "hidden",
      "inert",
      "dark",
      "style",
      "data-ytt-hide-home-shorts"
    ]
  });

  function restoreAll() {
    const count = translated.size;
    pending = null;
    autoRestore = false;
    for (const entry of translated.values()) {
      clearPresentation(entry);
    }
    translated.clear();
    confirmedUnchanged.clear();
    confirmedFiltered.clear();
    retryCounts.clear();
    lastFailures.clear();
    lastRunProblemTexts = new Map();
    checked = new WeakMap();
    searchCardToggle.reset();
    return count;
  }

  async function translateLoaded({ includeErrorCode = false } = {}) {
    if (navigating || pending) {
      return;
    }
    const page = detector.route();
    syncRoute(page);
    const job = {};
    pending = job;
    const active = () => pending === job && detector.route()?.key === page?.key;
    let errorCode;

    try {
      const settings = await readSettings();
      if (!active()) {
        return;
      }
      reconcile(page);
      const records = loadedTitles(page).sort((a, b) => Number(b.visible) - Number(a.visible));
      // 播放页允许翻译暂时被播放器或评论滚出视口的主标题。
      const mainIndex = records.findIndex(({ titleType }) => titleType === "main");
      if (mainIndex > 0) {
        records.unshift(records.splice(mainIndex, 1)[0]);
      }
      const summary = {
        detected: records.length,
        applied: 0,
        unchanged: 0,
        invalid: 0,
        cached: 0,
        skipped: 0,
        deferred: 0,
        filtered: 0,
        unresolved: 0,
        failed: 0,
        existing: 0
      };
      const diagnostics = {
        routeKey: page?.key || "",
        pageType: page?.pageType || "",
        provider: YTT.Constants?.modelProvider?.(settings?.modelId) || "",
        modelId: settings?.modelId || "",
        targetLanguage: settings?.targetLanguage || "",
        batchQuota: settings?.count ?? 0,
        summary,
        batches: [],
        items: records.map((record, index) => ({
          index,
          titleType: record.titleType,
          visible: Boolean(record.visible),
          videoId: record.videoId || "",
          playlistId: record.playlistId || "",
          length: record.originalText.length,
          scripts: scriptFlags(record.originalText),
          requestId: "",
          batchItemId: "",
          stage: "pending",
          skipReason: "",
          cacheSource: "none",
          quotaAllocated: false,
          dispatched: false,
          submitted: false,
          received: false,
          modelStatus: "",
          reasonCode: "",
          hasNonEmptyText: false,
          sameAsOriginal: false,
          hasLegacyField: false,
          classification: "",
          mounted: false,
          errorCode: "",
          lastFailureClassification: "",
          lastErrorCode: "",
          retryCount: 0
        }))
      };
      const problemTexts = new Map();
      const traceByElement = new Map(
        records.map((record, index) => [record.element, diagnostics.items[index]])
      );
      if (!settings?.ok) {
        summary.failed = records.length;
        for (const item of diagnostics.items) {
          item.stage = "failed";
          item.errorCode = settings?.code || "SETTINGS_UNAVAILABLE";
        }
        lastRunDiagnostics = diagnostics;
        return summary;
      }

      const language = settings.targetLanguage;
      autoRestore = true;
      const rendered = [];
      const freshGroups = new Map();
      const retryGroups = new Map();
      const reserved = new Set(records.map(({ element }) => element));
      function apply(record, translation, fromCache = false) {
        const trace = traceByElement.get(record.element);
        if (translation === record.originalText) {
          summary.unchanged++;
          if (trace) {
            trace.classification = "unchanged";
          }
          return;
        }
        const entry = createEntry(record, translation);
        if (mount(entry)) {
          rendered.push({ entry, fromCache, trace });
          if (trace) {
            trace.mounted = true;
          }
        } else {
          summary.failed++;
          if (trace) {
            trace.stage = "mount-failed";
            trace.mounted = false;
          }
        }
      }
      for (const record of records) {
        const trace = traceByElement.get(record.element);
        if (translated.has(record.element)) {
          summary.existing++;
          summary.skipped++;
          if (trace) {
            trace.stage = "skipped";
            trace.skipReason = "existing";
            trace.mounted = true;
          }
          continue;
        }
        if (!eligible(record, settings)) {
          summary.skipped++;
          if (trace) {
            trace.stage = "skipped";
            trace.skipReason = "ineligible";
          }
          continue;
        }
        const key = cacheKey(record, settings);
        const attempts = retryCounts.get(key) || 0;
        const previousFailure = lastFailures.get(key);
        if (trace) {
          trace.retryCount = attempts;
          if (previousFailure) {
            trace.lastFailureClassification = previousFailure.classification;
            trace.lastErrorCode = previousFailure.errorCode;
            trace.errorCode = previousFailure.errorCode;
          }
        }
        if (confirmedUnchanged.has(key)) {
          summary.unchanged++;
          if (trace) {
            trace.stage = "skipped";
            trace.skipReason = "confirmed-unchanged";
            trace.classification = "unchanged";
          }
          continue;
        }
        if (YTT.Utils?.isSameLanguageTitle?.(record.originalText, settings.targetLanguage)) {
          rememberUnchanged(key);
          summary.unchanged++;
          if (trace) {
            trace.stage = "skipped";
            trace.skipReason = "same-language";
            trace.classification = "unchanged";
          }
          continue;
        }
        if (confirmedFiltered.has(key)) {
          summary.filtered++;
          if (trace) {
            trace.stage = "filtered";
            trace.skipReason = "confirmed-filtered";
            trace.classification = "filtered";
            trace.reasonCode = codes.CONTENT_FILTER;
            trace.errorCode = codes.CONTENT_FILTER;
          }
          continue;
        }
        if (record.titleType === "player-title") {
          const existing = existingVideoTranslation(record);
          if (existing) {
            if (trace) {
              trace.stage = "cached";
              trace.cacheSource = "memory";
              trace.classification = "translated";
            }
            apply(record, existing, true);
            continue;
          }
        }
        if (settings.cacheTitles && cache.has(key)) {
          const translation = cache.get(key);
          if (translation !== record.originalText) {
            remember(key, translation);
            if (trace) {
              trace.stage = "cached";
              trace.cacheSource = "memory";
              trace.classification = "translated";
              trace.lastFailureClassification = "";
              trace.lastErrorCode = "";
              trace.errorCode = "";
            }
            apply(record, translation, true);
            continue;
          }
          cache.delete(key);
        }
        if (record.titleType === "player-title") {
          // 全屏左上角标题仅复用当前视频已取得译文或同批次主标题请求，不发起独立翻译请求。
          if (freshGroups.has(key)) {
            freshGroups.get(key).push(record);
          } else if (retryGroups.has(key)) {
            retryGroups.get(key).push(record);
          } else {
            summary.skipped++;
            if (trace) {
              trace.stage = "skipped";
              trace.skipReason = "no-source-translation";
            }
          }
          continue;
        }
        // 每次用户主动点击均允许失败/异常原样返回标题重新参与翻译，但优先分配额度给尚未尝试的标题。
        const targetGroups = attempts > 0 ? retryGroups : freshGroups;
        if (!targetGroups.has(key)) {
          targetGroups.set(key, []);
        }
        targetGroups.get(key).push(record);
      }

      function currentRecords(group) {
        let replacements;
        return group.flatMap((record) => {
          if (detector.isCurrent(record)) {
            return [record];
          }
          replacements ??= loadedTitles(page);
          const replacement = replacements.find(
            (candidate) => !reserved.has(candidate.element) && sameTitle(candidate, record)
          );
          if (replacement) {
            reserved.add(replacement.element);
            return [replacement];
          }
          summary.failed++;
          return [];
        });
      }

      const queue = [...freshGroups, ...retryGroups];
      let next = 0;
      let remaining = settings.count;
      const lookupOnly =
        page.pageType === "downloads" &&
        !navigator.onLine &&
        settings.modelId !== YTT.Constants.CHROME_LOCAL_MODEL_ID;
      while (next < queue.length && remaining > 0 && displaySettings === settings) {
        const batch = [];
        let size = 0;
        while (next < queue.length && batch.length < requestSize && size < remaining) {
          const [key, group] = queue[next++];
          const current = currentRecords(group);
          const selected = current.slice(0, remaining - size);
          const overflow = current.slice(selected.length);
          summary.deferred += overflow.length;
          for (const record of overflow) {
            const trace = traceByElement.get(record.element);
            if (trace) {
              trace.stage = "deferred";
              trace.skipReason = "quota-exceeded";
            }
          }
          if (selected.length) {
            const batchItemId = "title-" + batch.length;
            for (const record of selected) {
              const trace = traceByElement.get(record.element);
              if (trace) {
                trace.batchItemId = batchItemId;
                trace.quotaAllocated = true;
                trace.dispatched = true;
                trace.submitted = !lookupOnly;
              }
            }
            batch.push({ key, records: selected, id: batchItemId });
            size += selected.length;
          }
        }
        if (!batch.length) {
          break;
        }
        remaining -= size;
        const result = await chrome.runtime
          .sendMessage({
            type: lookupOnly ? codes.LOOKUP_VIDEO_TITLES : codes.TRANSLATE_VIDEO_TITLES,
            modelId: settings.modelId,
            targetLanguage: language,
            itemsToTranslate: batch.map(({ id, records }) => requestItem(records[0], id))
          })
          .catch(() => null);
        if (!active()) {
          return;
        }
        const byId = new Map(
          (result?.data?.translations || []).map((item) => [item.id, item.translatedText])
        );
        const localError = YTT.Utils.localTranslationError(result?.code);
        if (localError) {
          summary.error = localError;
          errorCode = result.code;
        }
        const cachedIds = new Set(result?.cachedIds);
        const unchangedIds = new Set(result?.unchangedIds);
        const invalidIds = new Set(result?.invalidIds);
        const filteredIds = new Set(result?.filteredIds);
        const unresolvedIds = new Set(result?.unresolvedIds);
        const otherFailedIds = new Set(result?.otherFailedIds);
        const invalidDetailsById = new Map(
          (result?.invalidDetails || []).map((detail) => [detail.id, detail])
        );
        const batchRequestId = result?.requestId || "";
        if (result?.batchDiagnostics) {
          diagnostics.batches.push(result.batchDiagnostics);
        }
        for (const { key, records, id } of batch) {
          const setBatchTrace = (patch) => {
            for (const record of records) {
              const trace = traceByElement.get(record.element);
              if (trace) {
                Object.assign(trace, patch);
              }
            }
          };
          const recordProblemText = (modelText = "") => {
            for (const record of records) {
              const trace = traceByElement.get(record.element);
              if (trace) {
                problemTexts.set(trace.index, {
                  originalText: record.originalText,
                  modelText
                });
              }
            }
          };
          if (batchRequestId) {
            setBatchTrace({ requestId: batchRequestId });
          }
          if (!result?.ok || displaySettings !== settings) {
            const errorCode = result?.code || "REQUEST_FAILED";
            recordRetry(key, "failed", errorCode);
            const failure = lastFailures.get(key);
            summary.failed += records.length;
            setBatchTrace({
              stage: "failed",
              classification: "failed",
              reasonCode: errorCode,
              errorCode,
              lastFailureClassification: failure?.classification || "failed",
              lastErrorCode: failure?.errorCode || errorCode,
              retryCount: retryCounts.get(key) || 0
            });
            recordProblemText("");
            continue;
          }
          if (invalidIds.has(id)) {
            const detail = invalidDetailsById.get(id);
            const reasonCode = detail?.reasonCode || "INVALID_MODEL_RESPONSE";
            recordRetry(key, "invalid", reasonCode);
            const failure = lastFailures.get(key);
            summary.invalid += records.length;
            setBatchTrace({
              stage: "invalid",
              classification: "invalid",
              submitted: detail?.submitted ?? true,
              received: detail?.received ?? true,
              modelStatus: detail?.modelStatus || "",
              reasonCode,
              hasNonEmptyText: Boolean(detail?.hasNonEmptyText),
              sameAsOriginal: Boolean(detail?.sameAsOriginal),
              hasLegacyField: Boolean(detail?.hasLegacyField),
              errorCode: failure?.errorCode || reasonCode,
              lastFailureClassification: failure?.classification || "invalid",
              lastErrorCode: failure?.errorCode || reasonCode,
              retryCount: retryCounts.get(key) || 0
            });
            recordProblemText(detail?.modelText || "");
            continue;
          }
          if (filteredIds.has(id)) {
            rememberFiltered(key);
            const failure = lastFailures.get(key);
            summary.filtered += records.length;
            setBatchTrace({
              stage: "filtered",
              classification: "filtered",
              reasonCode: codes.CONTENT_FILTER,
              errorCode: codes.CONTENT_FILTER,
              lastFailureClassification: failure?.classification || "filtered",
              lastErrorCode: failure?.errorCode || codes.CONTENT_FILTER,
              retryCount: retryCounts.get(key) || 0
            });
            recordProblemText("");
            continue;
          }
          if (unresolvedIds.has(id)) {
            recordRetry(key, "unresolved", "BUDGET_EXHAUSTED");
            const failure = lastFailures.get(key);
            summary.unresolved += records.length;
            setBatchTrace({
              stage: "unresolved",
              classification: "unresolved",
              reasonCode: "BUDGET_EXHAUSTED",
              errorCode: "BUDGET_EXHAUSTED",
              lastFailureClassification: failure?.classification || "unresolved",
              lastErrorCode: failure?.errorCode || "BUDGET_EXHAUSTED",
              retryCount: retryCounts.get(key) || 0
            });
            recordProblemText("");
            continue;
          }
          if (otherFailedIds.has(id)) {
            const errorCode = result?.batchDiagnostics?.normalizedErrorCode || "REQUEST_FAILED";
            recordRetry(key, "failed", errorCode);
            const failure = lastFailures.get(key);
            summary.failed += records.length;
            setBatchTrace({
              stage: "failed",
              classification: "failed",
              reasonCode: errorCode,
              errorCode,
              lastFailureClassification: failure?.classification || "failed",
              lastErrorCode: failure?.errorCode || errorCode,
              retryCount: retryCounts.get(key) || 0
            });
            recordProblemText("");
            continue;
          }
          const translation = byId.get(id);
          if (!translation) {
            const detail = invalidDetailsById.get(id);
            const errorCode = detail?.reasonCode || result?.code || "MISSING_IN_RESPONSE";
            recordRetry(key, "missing", errorCode);
            const failure = lastFailures.get(key);
            summary.failed += records.length;
            setBatchTrace({
              stage: "failed",
              classification: "missing",
              submitted: detail?.submitted ?? true,
              received: detail?.received ?? false,
              modelStatus: detail?.modelStatus || "",
              reasonCode: errorCode,
              errorCode,
              lastFailureClassification: failure?.classification || "missing",
              lastErrorCode: failure?.errorCode || errorCode,
              retryCount: retryCounts.get(key) || 0
            });
            recordProblemText("");
            continue;
          }
          if (unchangedIds.has(id)) {
            rememberUnchanged(key);
            summary.unchanged += records.length;
            setBatchTrace({
              stage: "unchanged",
              classification: "unchanged",
              received: true,
              modelStatus: "unchanged",
              reasonCode: "",
              hasNonEmptyText: true,
              sameAsOriginal: true,
              errorCode: "",
              lastFailureClassification: "",
              lastErrorCode: ""
            });
            continue;
          }
          if (translation === records[0].originalText) {
            // 未经模型明确确认 unchanged 的原样返回按异常处理，绝不记为无需翻译或写入缓存。
            recordRetry(key, "invalid", "UNCONFIRMED_ECHOED_RESPONSE");
            const failure = lastFailures.get(key);
            summary.invalid += records.length;
            setBatchTrace({
              stage: "invalid",
              classification: "invalid",
              received: true,
              reasonCode: "UNCONFIRMED_ECHOED_RESPONSE",
              hasNonEmptyText: true,
              sameAsOriginal: true,
              errorCode: failure?.errorCode || "UNCONFIRMED_ECHOED_RESPONSE",
              lastFailureClassification: failure?.classification || "invalid",
              lastErrorCode: failure?.errorCode || "UNCONFIRMED_ECHOED_RESPONSE",
              retryCount: retryCounts.get(key) || 0
            });
            recordProblemText(translation);
            continue;
          }
          retryCounts.delete(key);
          lastFailures.delete(key);
          const fromCache = lookupOnly || cachedIds.has(id);
          if (fromCache) {
            // 后台命中有效缓存不消耗新的模型翻译额度。
            remaining += records.length;
          }
          setBatchTrace({
            stage: fromCache ? "cached" : "translated",
            cacheSource: fromCache ? "idb" : "none",
            submitted: !fromCache,
            received: !fromCache,
            modelStatus: fromCache ? "" : "translated",
            reasonCode: "",
            hasNonEmptyText: true,
            sameAsOriginal: false,
            classification: "translated",
            errorCode: "",
            lastFailureClassification: "",
            lastErrorCode: "",
            retryCount: 0
          });
          if (settings.cacheTitles) {
            remember(key, translation);
          }
          for (const record of currentRecords(records)) {
            apply(record, translation, fromCache);
          }
        }
      }
      for (const [, group] of queue.slice(next)) {
        summary.deferred += group.length;
        for (const record of group) {
          const trace = traceByElement.get(record.element);
          if (trace) {
            trace.stage = "deferred";
            trace.skipReason = "quota-exceeded";
          }
        }
      }
      reconcile(page);
      summary.applied = rendered.filter(
        ({ entry, fromCache }) => !fromCache && translated.get(entry.record.element) === entry
      ).length;
      summary.cached = rendered.filter(
        ({ entry, fromCache }) => fromCache && translated.get(entry.record.element) === entry
      ).length;
      summary.failed += rendered.length - (summary.applied + summary.cached);
      for (const { entry, trace } of rendered) {
        if (trace && translated.get(entry.record.element) !== entry) {
          trace.mounted = false;
          trace.stage = "mount-failed";
        }
      }
      lastRunDiagnostics = diagnostics;
      lastRunProblemTexts = problemTexts;
      return includeErrorCode && errorCode ? { ...summary, errorCode } : summary;
    } finally {
      if (pending === job) {
        pending = null;
        scheduleRestore();
      }
    }
  }

  window.addEventListener("yt-navigate-start", () => {
    navigating = true;
    routeRevision++;
    pending = null;
    checked = new WeakMap();
  });

  function navigationComplete() {
    navigating = false;
    syncRoute(detector.route());
    scheduleRestore();
  }

  window.addEventListener("yt-navigate-finish", navigationComplete);
  window.addEventListener("popstate", navigationComplete);
  window.addEventListener("pageshow", navigationComplete);

  function miniplayerChanged(event) {
    if (
      (event.type === "yt-player-updated" || event.target.closest?.("#movie_player")) &&
      (detector.hasMiniplayerTitles() || detector.route()?.pageType === "watch")
    ) {
      scheduleRestore();
    }
  }
  window.addEventListener("yt-player-updated", miniplayerChanged);
  window.addEventListener("loadedmetadata", miniplayerChanged, true);
  window.addEventListener("emptied", miniplayerChanged, true);
  document.addEventListener?.("fullscreenchange", () => {
    if (detector.route()?.pageType === "watch") {
      scheduleRestore();
    }
  });
  window.addEventListener(
    "transitionend",
    (event) => {
      if (detector.hasMiniplayerTitles(event.target, false)) {
        scheduleRestore();
      }
    },
    true
  );

  function refreshSettings() {
    readSettings()
      .then(() => scheduleRestore())
      .catch(() => {});
  }
  refreshSettings();

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) {
      return;
    }
    if (
      message?.type === codes.VIDEO_TITLE_SETTINGS_CHANGED ||
      message?.type === codes.TRANSLATION_CACHE_CHANGED
    ) {
      pending = null;
      routeRevision++;
      checked = new WeakMap();
      if (message.type === codes.TRANSLATION_CACHE_CHANGED) {
        cache.clear();
        confirmedUnchanged.clear();
        confirmedFiltered.clear();
        retryCounts.clear();
        lastFailures.clear();
        lastRunProblemTexts = new Map();
      }
      refreshSettings();
    } else if (message?.type === codes.RESTORE_VIDEO_TITLES) {
      respond({ ok: true, count: restoreAll() });
    }
  });

  // 用户主动按下 Alt+Shift+D（macOS 为 Option+Shift+D）一键导出最近一次标题翻译本地诊断 JSON。
  window.addEventListener("keydown", (event) => {
    if (
      !event.isTrusted ||
      !event.altKey ||
      !event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.code !== "KeyD"
    ) {
      return;
    }
    const target = event.target;
    if (target?.isContentEditable || target?.matches?.("input, textarea, select")) {
      return;
    }
    event.preventDefault();
    downloadDiagnosticsJson();
  });

  YTT.SearchCardToggle = searchCardToggle;
  YTT.PlaylistTranslationToggle = Object.freeze({
    getShowOriginal: playlistToggle.getShowOriginal,
    register: playlistToggle.register,
    unregister: playlistToggle.unregister,
    refresh: playlistToggle.refresh,
    batchSize: () => displaySettings?.count ?? YTT.Constants.DEFAULT_TITLE_SETTINGS.titleBatchSize
  });
  YTT.VideoTitleTranslation = Object.freeze({
    translateLoaded,
    refreshUILanguage,
    lastDiagnostics,
    exportDiagnostics
  });
})();
