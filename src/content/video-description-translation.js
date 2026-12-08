(function () {
  "use strict";

  const codes = YTT.Messages;
  const sessionId = YTT.Constants.DESCRIPTION_TRANSLATION_SESSION_ID;
  const bodySelectors = [
    ":scope > #expanded > yt-attributed-string",
    ":scope > #expanded > yt-formatted-string",
    "#expanded #description-inline",
    "#description-inline[slot='content']"
  ];
  const snippetSelector = "#attributed-snippet-text";
  const snippetSelectors = [snippetSelector, "#formatted-snippet-text", "#plain-snippet-text"];
  const expanderSelector = "ytd-text-inline-expander#description-inline-expander";
  const searchOwned = ".ytt-search-card-toggle";
  const shortsOwned = ".ytt-shorts-description-toggle";
  const shortsBottomTitleSelectors = [
    "yt-shorts-video-title-view-model h1.ytShortsVideoTitleViewModelShortsVideoTitle",
    "yt-shorts-video-title-view-model h2.ytShortsVideoTitleViewModelShortsVideoTitle",
    "yt-shorts-video-title-view-model h1",
    "yt-shorts-video-title-view-model h2",
    "yt-reel-metapanel-view-model yt-shorts-video-title-view-model",
    "ytd-reel-player-header-renderer h2.title yt-formatted-string",
    "ytd-reel-player-header-renderer h2.title"
  ];
  const shortsPanelSelector =
    'ytd-shorts:not([hidden]) ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-structured-description"]';
  const shortsPanelTitleSelectors = [
    "yt-video-title-header-view-model h2.ytVideoTitleHeaderViewModelTitle",
    "yt-video-title-header-view-model h2",
    "ytd-video-description-header-renderer #title yt-formatted-string",
    "ytd-video-description-header-renderer #title yt-attributed-string",
    "ytd-video-description-header-renderer h2 yt-formatted-string",
    "ytd-video-description-header-renderer #title"
  ];
  const shortsPanelExpandedBodySelectors = [
    "#expanded > yt-attributed-string",
    "#expanded > yt-formatted-string",
    "#expanded #description-inline",
    "#description-inline[slot='content']",
    "#attributed-description"
  ];
  const shortsPanelSnippetBodySelectors = [
    "ytd-text-inline-expander#inline-expander #formatted-snippet-text",
    "ytd-text-inline-expander#inline-expander #attributed-snippet-text",
    "ytd-text-inline-expander#inline-expander #plain-snippet-text",
    "#formatted-snippet-text",
    "#attributed-snippet-text",
    "#plain-snippet-text"
  ];
  const shortsEllipsis = /(?:…|\.{3})$/u;
  const shortsEdits = new Map();
  let shortsView = null;
  let shortsIntent = null;
  let shortsControls = null;
  let shortsGeneration = 0;
  let priorShortsPanel = null;
  let uiLanguage = "zh-CN";
  let uiLanguageRevision = 0;

  function uiText(key, fallback) {
    return YTT.UILanguage?.textFor?.(uiLanguage, key) || fallback;
  }

  function setControlLabel(button, text) {
    if (button.textContent !== text) {
      button.textContent = text;
    }
  }

  function refreshUiLanguage() {
    const revision = ++uiLanguageRevision;
    void send({ type: codes.GET_RUNTIME_SETTINGS }).then(async (response) => {
      const nextLanguage = response?.settings?.uiLanguage;
      if (suspended || revision !== uiLanguageRevision || !response?.ok || !nextLanguage) {
        return;
      }
      const loaded = await YTT.UILanguage?.load?.(nextLanguage);
      if (suspended || revision !== uiLanguageRevision) {
        return;
      }
      if (loaded === false && nextLanguage !== "en") {
        await YTT.UILanguage.load("en");
      }
      if (suspended || revision !== uiLanguageRevision) {
        return;
      }
      uiLanguage = nextLanguage;
      if (controls?.actions.isConnected) {
        syncWatchControlLabels();
        syncWatchControlsLayout(controls);
      }
      if (shortsControls?.toggle.isConnected && shortsView) {
        syncShortsControlLabel();
        syncShortsToggleLayout(shortsControls.anchor, shortsControls.toggle);
      }
    });
  }
  const searchAdContainer =
    "ytd-ad-slot-renderer, ytd-promoted-video-renderer, ytd-search-pyv-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer, video-display-compact-buttoned-layout-view-model";
  const searchViews = new Map();
  const searchEdits = new Map();
  const searchChecked = new WeakMap();
  const searchRequests = new Set();
  let searchRouteKey = "";
  let searchRevision = 0;
  let searchBatchSize = 20;
  let searchTitleSettingsLoaded = false;
  const playlistStates = new Map();
  const playlistEdits = new WeakMap();
  const playlistPopup =
    'tp-yt-paper-dialog[role="dialog"] ytd-engagement-panel-section-list-renderer[dialog][target-id="engagement-panel-page-headers-description"] ytd-message-renderer #message';
  const playlistPreview = "yt-description-preview-view-model";
  const playlistRelevant = "ytd-shelf-renderer, yt-page-header-view-model, tp-yt-paper-dialog";
  const protectedText =
    /^[\t ]*(?:[\-*•◦▪‣⁃]|\d{1,4}(?:\.|\)|、)|[a-zA-Z](?:\.|\)))[\t ]+|(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"“”]+|[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}.\-]+\.[\p{L}]{2,}|\b(?:\d{1,3}:)?\d{1,3}:\d{2}\b|[#@][\p{L}\p{M}\p{N}_.\-]+|\p{RGI_Emoji}|[\r\n\u2028\u2029]+/gmv;
  const edits = new Map();
  let view;
  let previewView;
  let watchDisplay = null;
  let controls;
  let settings;
  let settingsRead;
  let waitingFor;
  let navigating = false;
  let suspended = false;
  let timer;
  let priorBody;
  let lastComplete;
  let watchVisit;
  let watchPresentation;
  const watchWriteOrigins = new WeakMap();
  const watchOriginals = new WeakMap();
  const watchSourceRequest = "GET_WATCH_DESCRIPTION_SOURCE";
  const watchSourceResult = "WATCH_DESCRIPTION_SOURCE_RESULT";
  const descriptionEllipsis = /(?:…|\.{3})$/u;

  function route() {
    return YTT.Utils.youtubeWatchId(new URL(location.href));
  }

  const diagnostics = YTT.createWatchDescriptionDiagnostics?.({
    route,
    locate,
    capture: diagnosticSnapshot
  });

  function diagnosticView(current) {
    return current
      ? {
          kind: current.isPreview ? "preview" : "full",
          node: diagnostics.nodeId(current.body),
          source: diagnostics.textInfo(current.text),
          parts: current.parts.length,
          lookedUp: Boolean(current.lookedUp),
          origin: current.origin,
          cacheState: current.cacheState,
          translations: Boolean(current.translations),
          completedParts: current.translations?.length ?? 0,
          acceptedOperationId: diagnostics.accepted(current),
          job: current.job
            ? {
                lookup: current.job.lookup,
                requestId: current.job.requestId,
                operationId: current.job.operationId ?? null
              }
            : null
        }
      : null;
  }

  function diagnosticState() {
    return {
      waitingFor: Boolean(waitingFor),
      watchDisplay: watchDisplay
        ? {
            intent: watchDisplay.showTranslation ? "translation" : "original",
            userToggled: watchDisplay.userToggled
          }
        : null,
      view: diagnosticView(view),
      previewView: diagnosticView(previewView),
      requests: diagnostics.requestState()
    };
  }

  function diagnosticSource(source) {
    return source
      ? {
          exists: true,
          node: diagnostics.nodeId(source.body),
          text: diagnostics.textInfo(source.text)
        }
      : { exists: false };
  }

  function diagnosticSnapshot() {
    const videoId = route();
    const expander = locate(videoId);
    const nativeDescription =
      expander ||
      document.querySelector(
        `ytd-watch-flexy[video-id="${videoId}"]:not([hidden]) ytd-watch-metadata #description`
      ) ||
      document.querySelector("ytd-watch-metadata #description");
    const owner = nativeDescription?.closest("ytd-watch-flexy")?.getAttribute("video-id");
    const videoMatches = owner ? owner === videoId : null;
    const sources = ["#snippet", "#expanded", ...snippetSelectors].map((selector) => {
      const node = nativeDescription?.querySelector(selector);
      if (!node) {
        return {
          selector,
          exists: false,
          videoMatches: null,
          visible: false,
          completeness: "unknown"
        };
      }
      const { entries, text } = readText(node);
      const compare = text.trim();
      const displayed = entries
        .map(({ node: entryNode, value }) =>
          entryNode.nodeType === Node.TEXT_NODE ? entryNode.data : value
        )
        .join("");
      const firstText = entries.find(
        ({ node: entryNode }) => entryNode.nodeType === Node.TEXT_NODE
      );
      const translatedNodes = entries.filter(
        ({ node: entryNode }) =>
          entryNode.nodeType === Node.TEXT_NODE && edits.get(entryNode)?.value === entryNode.data
      ).length;
      return {
        selector,
        exists: true,
        videoMatches,
        node: diagnostics.nodeId(node),
        firstTextNode: diagnostics.nodeId(firstText?.node),
        visible:
          !node.closest("[hidden], [aria-hidden='true'], [inert]") &&
          node.checkVisibility({ visibilityProperty: true }) &&
          Boolean(node.getClientRects().length),
        text: diagnostics.textInfo(text),
        compare: diagnostics.textInfo(compare),
        prefix: diagnostics.textInfo(compare.replace(/(?:…|\.{3})$/u, "")),
        displayed: diagnostics.textInfo(displayed),
        translatedNodes,
        presentation: displayed === text ? "original-or-unchanged" : "different-from-original",
        completeness: "unknown"
      };
    });
    const active = activeWatchView(expander);
    const isExpanded = expanded(expander);
    const fullCandidate = expander && fullSource(expander);
    const previewCandidate = expander && previewSource(expander);
    const visibleTarget =
      sources.find(
        (source) =>
          source.visible &&
          (isExpanded
            ? source.selector === "#expanded"
            : snippetSelectors.includes(source.selector))
      ) ?? sources.find(({ visible }) => visible);
    const expectsChanges = active?.translations?.some(
      (text, index) => text !== active.parts[index]
    );
    return {
      expanded: isExpanded,
      expander: diagnostics.nodeId(expander),
      sources,
      sourceDecisions: {
        fullSource: diagnosticSource(fullCandidate),
        previewSource: diagnosticSource(previewCandidate)
      },
      visibleTarget: visibleTarget?.selector ?? null,
      presentation: !active
        ? "no-active-view"
        : !shouldShowWatchTranslation(active.videoId)
          ? "original-intent"
          : !visibleTarget
            ? "no-visible-target"
            : visibleTarget.translatedNodes
              ? "visible-ytt-edits"
              : expectsChanges
                ? "accepted-without-visible-edits"
                : "unchanged",
      mappingStatus: watchPresentation?.mappingStatus ?? "unmounted",
      activeWatchView: active ? (active.isPreview ? "preview" : "full") : null,
      controls: {
        collapse: Boolean(controls?.collapse.isConnected && !controls.collapse.hidden),
        toggle:
          controls?.toggle.isConnected && !controls.toggle.hidden
            ? active && shouldShowWatchTranslation(active.videoId)
              ? "show-original"
              : "show-translation"
            : "hidden"
      },
      ...diagnosticState()
    };
  }

  function setWaiting(next, reason) {
    if (
      waitingFor?.videoId !== next?.videoId &&
      diagnostics?.active(next?.videoId || waitingFor?.videoId)
    ) {
      diagnostics.record("content", "waiting-for", { active: Boolean(next), reason });
    }
    waitingFor = next;
  }

  function watchTranslationOutcome(current, complete) {
    if (watchPresentation?.current !== current || !watchPresentation.presentable) {
      return current.isPreview ? "waiting" : "unpresentable";
    }
    if (current.isPreview) {
      return "partial";
    }
    return current.translations.every((text, index) => text === current.parts[index])
      ? "unchanged"
      : complete;
  }

  function beginDiagnosticClick() {
    const clickId = diagnostics?.nextId();
    if (!clickId) {
      return;
    }
    diagnostics.record("content", "floating-click", { clickId, ...diagnosticState() });
    diagnostics.schedule();
    return { clickId, sessionId: diagnostics.currentSessionId() };
  }

  function recordDiagnosticFeedback(click, kind) {
    if (click && diagnostics?.active() && click.sessionId === diagnostics.currentSessionId()) {
      diagnostics.record("content", "feedback", { ...click, kind, ...diagnosticState() });
      diagnostics.schedule();
    }
  }

  function shortsRoute() {
    return YTT.Utils.youtubeShortsId(new URL(location.href));
  }

  function searchRoute() {
    const current = YTT.Utils.videoTitleRoute(new URL(location.href));
    return current?.pageType === "search" ? current : null;
  }

  function locateSearchPreviewElement(card) {
    const legacy =
      card.querySelector(".metadata-snippet-container yt-formatted-string.metadata-snippet-text") ||
      card.querySelector(
        ".metadata-snippet-container-one-line yt-formatted-string.metadata-snippet-text"
      ) ||
      card.querySelector("yt-formatted-string.metadata-snippet-text-navigation") ||
      card.querySelector("#description-text");
    if (legacy && legacy.textContent.trim()) {
      return legacy;
    }
    const meta = card.querySelector("yt-lockup-metadata-view-model yt-content-metadata-view-model");
    if (!meta) {
      return null;
    }
    const rows = [...meta.querySelectorAll(".ytContentMetadataViewModelMetadataRow")];
    const hasSpacer = rows.some((row) => row.querySelector(".ytContentMetadataViewModelSpacer"));
    let seenSpacer = !hasSpacer;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.querySelector(".ytContentMetadataViewModelSpacer")) {
        seenSpacer = true;
        continue;
      }
      if (!seenSpacer || (!hasSpacer && i === 0)) {
        continue;
      }
      if (
        row.querySelector(
          "yt-avatar-stack-view-model, a[href*='/playlist?'], yt-badge-view-model, badge-shape, ytd-badge-supported-renderer"
        )
      ) {
        continue;
      }
      const textEl = row.querySelector(
        ".ytContentMetadataViewModelMetadataTextLastPart, .ytContentMetadataViewModelMetadataText"
      );
      if (textEl && !textEl.hasAttribute("aria-label") && textEl.textContent.trim()) {
        return textEl;
      }
    }
    return null;
  }

  function searchPreviewCandidates() {
    const search = searchRoute();
    if (!search || navigating || suspended) {
      return [];
    }
    const results = [];
    const seen = new Set();
    for (const scope of document.querySelectorAll("ytd-search[page-subtype='search'], ytd-search")) {
      for (const card of scope.querySelectorAll("yt-lockup-view-model, ytd-video-renderer")) {
        if (
          seen.has(card) ||
          card.closest(searchAdContainer) ||
          card.closest("yt-official-card-view-model") ||
          card.querySelector(
            "feed-ad-metadata-view-model, ad-badge-view-model, badge-shape.ytBadgeShapeAd, yt-collection-thumbnail-view-model, yt-collections-stack"
          )
        ) {
          continue;
        }
        const link = card.querySelector(
          "a.ytLockupMetadataViewModelTitle[href], a.yt-lockup-metadata-view-model__title[href], a#video-title[href]"
        );
        const videoId = link && YTT.Utils.youtubeWatchId(URL.parse(link.getAttribute("href"), location.href));
        if (!videoId) {
          continue;
        }
        const body = locateSearchPreviewElement(card);
        if (
          !body ||
          body.closest("[hidden], [aria-hidden='true'], [inert]") ||
          !body.checkVisibility({ visibilityProperty: true })
        ) {
          continue;
        }
        const snap = snapshot(body);
        const planned = plan(snap);
        if (!planned.parts.length || snap.text.length > 1200) {
          continue;
        }
        seen.add(card);
        results.push({
          card,
          videoId,
          routeKey: search.key,
          ...snap,
          ...planned
        });
      }
    }
    return results;
  }

  function renderTranslatedText(current) {
    let output = "";
    for (const token of current.tokens) {
      if (token.id === undefined) {
        output += current.text.slice(token.start, token.end);
      } else {
        output += current.translations[token.id];
      }
    }
    return output.trim();
  }

  function restoreSearchPreviewEdits(entry) {
    for (const [node, edit] of entry.edits || []) {
      if (entry.body.contains(node) && node.data === edit.value) {
        node.data = edit.original;
      }
      searchEdits.delete(node);
    }
    entry.edits = null;
  }

  function discardSearchPreview(entry) {
    restoreSearchPreviewEdits(entry);
    searchViews.delete(entry.body);
    YTT.SearchCardToggle?.unregister(entry.card, "description");
  }

  function clearSearchPreviews() {
    searchRevision++;
    for (const requestId of [...searchRequests]) {
      searchRequests.delete(requestId);
      chrome.runtime
        .sendMessage({ type: codes.CANCEL_TRANSLATION_REQUEST, sessionId, requestId })
        .catch(() => {});
    }
    for (const entry of [...searchViews.values()]) {
      discardSearchPreview(entry);
    }
    for (const [node, edit] of searchEdits) {
      searchEdits.delete(node);
      if (node.data === edit.value) {
        node.data = edit.original;
      }
    }
  }

  function renderSearchPreview(entry) {
    restoreSearchPreviewEdits(entry);
    if (!entry.translations || !entry.body.isConnected) {
      return false;
    }
    const translated = renderTranslatedText(entry);
    if (!translated || translated === entry.text.trim()) {
      return false;
    }
    // 若用户已将当前卡片切回原文，迟到或切换后的译文必须遵循当前卡片状态。
    if (entry.showOriginal) {
      return true;
    }
    const active = new Set();
    applyEntries(entry.entries, entry, active, entry.text.length, searchEdits);
    const localEdits = new Map();
    for (const node of active) {
      if (searchEdits.has(node)) {
        localEdits.set(node, searchEdits.get(node));
      }
    }
    entry.edits = localEdits;
    const applied =
      localEdits.size > 0 &&
      entry.body.checkVisibility({ visibilityProperty: true }) &&
      [...localEdits].every(([node, edit]) => entry.body.contains(node) && node.data === edit.value);
    if (!applied) {
      restoreSearchPreviewEdits(entry);
      return false;
    }
    return true;
  }

  function mountSearchPreview(candidate, translations) {
    const translated = renderTranslatedText({ ...candidate, translations });
    if (!translated || translated === candidate.text.trim()) {
      return "unchanged";
    }
    const existing = searchViews.get(candidate.body);
    if (existing) {
      discardSearchPreview(existing);
    }
    const entry = {
      ...candidate,
      translations,
      showOriginal: YTT.SearchCardToggle?.getShowOriginal(candidate.card) ?? false,
      edits: null
    };
    searchViews.set(candidate.body, entry);
    if (!renderSearchPreview(entry)) {
      discardSearchPreview(entry);
      return "failed";
    }
    YTT.SearchCardToggle?.register(candidate.card, "description", {
      apply(showOriginal) {
        if (searchViews.get(entry.body) !== entry) {
          return;
        }
        entry.showOriginal = showOriginal;
        renderSearchPreview(entry);
      }
    });
    return "applied";
  }

  async function refreshSearchTitleSettings() {
    searchTitleSettingsLoaded = true;
    const result = await chrome.runtime
      .sendMessage({ type: codes.GET_VIDEO_TITLE_SETTINGS })
      .catch(() => null);
    if (result?.ok) {
      searchBatchSize = Number.isInteger(result.count) ? result.count : 20;
    }
  }

  async function reconcileSearchPreviews() {
    const search = searchRoute();
    if (!search || navigating || suspended) {
      if (searchViews.size || searchRequests.size) {
        clearSearchPreviews();
      }
      searchRouteKey = "";
      return;
    }
    if (searchRouteKey !== search.key) {
      clearSearchPreviews();
      searchRouteKey = search.key;
    }
    if (!settings) {
      await readSettings();
    }
    if (!searchTitleSettingsLoaded) {
      await refreshSearchTitleSettings();
    }
    if (!settings?.enabled || searchRoute()?.key !== search.key || navigating || suspended) {
      return;
    }
    const revision = searchRevision;
    const candidates = searchPreviewCandidates();
    const activeBodies = new Set(candidates.map(({ body }) => body));
    for (const [body, entry] of [...searchViews]) {
      if (!activeBodies.has(body) || !body.isConnected) {
        discardSearchPreview(entry);
      }
    }
    for (const candidate of candidates) {
      if (searchViews.has(candidate.body)) {
        continue;
      }
      const checkKey = `${candidate.videoId}|${candidate.source}|${settings.modelId}|${settings.targetLanguage}`;
      if (searchChecked.get(candidate.body) === checkKey) {
        continue;
      }
      searchChecked.set(candidate.body, checkKey);
      const response = await chrome.runtime
        .sendMessage({
          type: codes.LOOKUP_VIDEO_DESCRIPTION,
          videoId: candidate.videoId,
          source: candidate.source,
          parts: candidate.parts,
          modelId: settings.modelId,
          targetLanguage: settings.targetLanguage,
          preview: true
        })
        .catch(() => null);
      if (
        revision !== searchRevision ||
        searchRoute()?.key !== candidate.routeKey ||
        !candidate.body.isConnected ||
        searchViews.has(candidate.body)
      ) {
        continue;
      }
      if (
        response?.ok &&
        Array.isArray(response.translations) &&
        response.translations.length === candidate.parts.length
      ) {
        mountSearchPreview(candidate, response.translations);
      }
    }
  }

  async function translateSearchPreviews({ includeErrorCode = false } = {}) {
    const search = searchRoute();
    if (!search || navigating || suspended) {
      return undefined;
    }
    if (searchRouteKey !== search.key) {
      clearSearchPreviews();
      searchRouteKey = search.key;
    }
    await Promise.all([readSettings(), refreshSearchTitleSettings()]);
    if (!settings?.enabled || searchRoute()?.key !== search.key || navigating || suspended) {
      return undefined;
    }
    const revision = searchRevision;
    const pendingList = searchPreviewCandidates()
      .filter((c) => !searchViews.has(c.body))
      .slice(0, searchBatchSize);
    if (!pendingList.length) {
      return { applied: 0, failed: 0 };
    }
    const summary = { applied: 0, failed: 0 };
    const queue = pendingList.values();
    async function worker() {
      for (const candidate of queue) {
        if (revision !== searchRevision || searchRoute()?.key !== search.key) {
          return;
        }
        const requestId = crypto.randomUUID();
        searchRequests.add(requestId);
        let response;
        try {
          response = await chrome.runtime
            .sendMessage({
              type: codes.TRANSLATE_VIDEO_DESCRIPTION,
              videoId: candidate.videoId,
              source: candidate.source,
              parts: candidate.parts,
              modelId: settings.modelId,
              targetLanguage: settings.targetLanguage,
              requestId,
              preview: true
            })
            .catch(() => null);
        } finally {
          searchRequests.delete(requestId);
        }
        if (
          revision !== searchRevision ||
          searchRoute()?.key !== candidate.routeKey ||
          !candidate.body.isConnected
        ) {
          return;
        }
        if (
          response?.ok &&
          Array.isArray(response.translations) &&
          response.translations.length === candidate.parts.length
        ) {
          const outcome = mountSearchPreview(candidate, response.translations);
          if (outcome === "applied") {
            summary.applied++;
          } else if (outcome === "failed") {
            summary.failed++;
          }
        } else {
          const localError = YTT.Utils.localTranslationError(response?.code, uiLanguage);
          if (localError) {
            summary.error = localError;
            if (includeErrorCode) {
              summary.errorCode = response.code;
            }
          }
          summary.failed++;
        }
      }
    }
    await Promise.all(Array.from({ length: 3 }, worker));
    return revision === searchRevision && searchRoute()?.key === search.key ? summary : undefined;
  }

  function playlistRoute() {
    return YTT.Utils.playlistDescriptionRoute(new URL(location.href));
  }

  function playlistCandidate(anchor, bodies, preview) {
    const snapshots = bodies.map(snapshot);
    const source = snapshots.reduce((longest, current) =>
      current.text.length > longest.text.length ? current : longest
    );
    const planned = plan(source, true);
    if (
      !planned.parts.length ||
      source.text.length > 24000 ||
      planned.parts.length > 600 ||
      source.source.length > 160000
    ) {
      return null;
    }
    return {
      ...source,
      ...planned,
      anchor,
      snapshots,
      preview,
      key: JSON.stringify([preview, source.source, planned.parts])
    };
  }

  function playlistPreviewCandidate(unit) {
    const { description } = unit;
    if (!description?.checkVisibility({ visibilityProperty: true })) {
      return null;
    }
    if (description.matches(playlistPreview)) {
      const bodies = [
        ...description.querySelectorAll(
          ":scope > truncated-text > truncated-text-content > span.ytAttributedStringHost"
        )
      ];
      return bodies.length ? playlistCandidate(description, bodies, true) : null;
    }
    return playlistCandidate(
      description,
      [description],
      descriptionEllipsis.test(snapshot(description).text.trimEnd())
    );
  }

  function playlistPopupCandidate(state, preview) {
    if (!state.popupAllowed || !preview) {
      return null;
    }
    const body = [...document.querySelectorAll(playlistPopup)].find(
      (element) =>
        !element.closest("[hidden], [inert], [aria-hidden='true']") &&
        element.checkVisibility({ visibilityProperty: true })
    );
    if (!body) {
      if (state.popup) {
        state.popup = null;
        state.popupAllowed = false;
        state.finishOnOpen = false;
      }
      return null;
    }
    state.popup = body;
    const full = playlistCandidate(body, [body], false);
    const prefix = preview.text.trim().replace(descriptionEllipsis, "").trimEnd();
    const text = full?.text.trim();
    return text && prefix && text.startsWith(prefix) ? full : null;
  }

  function restorePlaylistEdits(view, keep = new Set()) {
    for (const node of view.nodes) {
      if (!keep.has(node)) {
        const edit = playlistEdits.get(node);
        playlistEdits.delete(node);
        if (edit && node.data === edit.value) {
          node.data = edit.original;
        }
      }
    }
    view.nodes = keep;
  }

  function renderPlaylistView(view, candidate, translations, showOriginal) {
    const current = { ...candidate, translations };
    const text = translations && renderTranslatedText(current);
    const active = new Set();
    if (!showOriginal && text && text !== candidate.text.trim()) {
      for (const { entries, text } of candidate.snapshots) {
        const prefix = text.replace(/\s*(?:…|\.{3})$/u, "");
        if (text === candidate.text || (prefix && candidate.text.startsWith(prefix))) {
          const limit = text === candidate.text ? text.length : prefix.length;
          applyEntries(entries, current, active, limit, playlistEdits);
        }
      }
    }
    restorePlaylistEdits(view, active);
    return Boolean(text && text !== candidate.text.trim());
  }

  function playlistResult(state, candidate) {
    return (
      state.results.get(candidate.key)?.translations ||
      (candidate.key === state.full?.key && state.preview?.source === candidate.source
        ? state.results.get(state.preview.key)?.translations
        : null)
    );
  }

  function renderPlaylistState(state) {
    const toggle = YTT.PlaylistTranslationToggle;
    const showOriginal = toggle.getShowOriginal(state.scope);
    let translated = false;
    for (const slot of ["preview", "full"]) {
      const candidate = state[slot];
      const view = state.views[slot];
      if (candidate) {
        const applied = renderPlaylistView(
          view,
          candidate,
          playlistResult(state, candidate),
          showOriginal
        );
        if (applied && slot === "full") {
          state.translatedFullFor = state.preview?.key;
        }
        translated ||= applied;
      } else {
        restorePlaylistEdits(view);
      }
    }
    translated ||= Boolean(state.preview && state.translatedFullFor === state.preview.key);
    if (translated && !state.registered) {
      state.registered = true;
      toggle.register(state.scope, "description", { apply: () => renderPlaylistState(state) });
    } else if (!translated && state.registered) {
      state.registered = false;
      toggle.unregister(state.scope, "description");
    }
  }

  function discardPlaylistState(state) {
    for (const result of state.results.values()) {
      if (result.requestId) {
        void send({
          type: codes.CANCEL_TRANSLATION_REQUEST,
          sessionId,
          requestId: result.requestId
        });
      }
    }
    state.preview = null;
    state.full = null;
    renderPlaylistState(state);
    playlistStates.delete(state.scope);
  }

  function clearPlaylistDescriptions() {
    for (const state of playlistStates.values()) {
      discardPlaylistState(state);
    }
  }

  function refreshPlaylistStates() {
    const current = !navigating && !suspended && playlistRoute();
    if (!current || !settings?.enabled) {
      clearPlaylistDescriptions();
      return;
    }
    const units = new Map(YTT.TitleDetector.playlistUnits().map((unit) => [unit.scope, unit]));
    for (const state of playlistStates.values()) {
      const unit = units.get(state.scope);
      if (unit?.routeKey !== state.routeKey || unit?.playlistId !== state.playlistId) {
        const replacements = !state.scope.isConnected
          ? [...units.values()].filter(
              (next) => next.routeKey === state.routeKey && next.playlistId === state.playlistId
            )
          : [];
        const replacement = replacements.length === 1 && replacements[0];
        if (replacement && !playlistStates.has(replacement.scope)) {
          YTT.PlaylistTranslationToggle.unregister(state.scope, "description");
          playlistStates.delete(state.scope);
          state.scope = replacement.scope;
          state.registered = false;
          playlistStates.set(state.scope, state);
        } else {
          discardPlaylistState(state);
        }
      }
    }
    for (const unit of units.values()) {
      const preview = playlistPreviewCandidate(unit);
      let state = playlistStates.get(unit.scope);
      if (!state && !preview) {
        continue;
      }
      if (!state) {
        const views = {
          preview: { nodes: new Set() },
          full: { nodes: new Set() }
        };
        state = { ...unit, views, results: new Map() };
        playlistStates.set(unit.scope, state);
      }
      state.preview = preview;
      state.full = playlistPopupCandidate(state, preview);
      renderPlaylistState(state);
    }
    YTT.PlaylistTranslationToggle.refresh();
  }

  function localErrorOutcome(code, includeErrorCode) {
    const message = YTT.Utils.localTranslationError(code, uiLanguage);
    return includeErrorCode && message ? code : message;
  }

  async function requestPlaylistDescription(state, candidate, lookup, includeErrorCode) {
    if (!candidate || playlistResult(state, candidate)) {
      return "existing";
    }
    const key = candidate.key;
    const active = () =>
      !navigating &&
      !suspended &&
      playlistRoute()?.key === state.routeKey &&
      playlistStates.get(state.scope) === state;
    if (!active()) {
      return;
    }
    const prior = state.results.get(key);
    if (prior?.pending) {
      const translating = Boolean(prior.requestId);
      await prior.pending;
      return lookup || translating
        ? "existing"
        : requestPlaylistDescription(state, candidate, false, includeErrorCode);
    } else if (lookup && prior) {
      return;
    }
    if (![state.preview?.key, state.full?.key].includes(key) || playlistResult(state, candidate)) {
      return "existing";
    }
    const requestId = lookup ? undefined : crypto.randomUUID();
    const response = send({
      type: lookup ? codes.LOOKUP_VIDEO_DESCRIPTION : codes.TRANSLATE_VIDEO_DESCRIPTION,
      playlistId: state.playlistId,
      source: candidate.source,
      parts: candidate.parts,
      modelId: settings.modelId,
      targetLanguage: settings.targetLanguage,
      ...(candidate.preview ? { preview: true } : {}),
      ...(requestId ? { requestId } : {})
    });
    const result = { requestId, pending: response };
    state.results.set(key, result);
    if (state.results.size > 4) {
      const oldest = [...state.results].find(
        ([id, entry]) => !entry.pending && id !== state.preview?.key && id !== state.full?.key
      );
      if (oldest) {
        state.results.delete(oldest[0]);
      }
    }
    const reply = await response;
    result.pending = null;
    result.requestId = undefined;
    if (!active()) {
      return;
    }
    if (
      reply?.ok &&
      Array.isArray(reply.translations) &&
      reply.translations.length === candidate.parts.length &&
      reply.translations.every((part) => typeof part === "string" && part.trim())
    ) {
      result.translations = reply.translations;
      refreshPlaylistStates();
      if (![state.preview?.key, state.full?.key].includes(key)) {
        return;
      }
      return renderTranslatedText({ ...candidate, translations: reply.translations }) ===
        candidate.text.trim()
        ? "unchanged"
        : "applied";
    }
    return lookup ? undefined : localErrorOutcome(reply?.code, includeErrorCode) || "failed";
  }

  function reconcilePlaylistDescriptions() {
    refreshPlaylistStates();
    const limit = YTT.PlaylistTranslationToggle.batchSize();
    for (const state of [...playlistStates.values()].slice(0, limit)) {
      void requestPlaylistDescription(state, state.preview, true);
      if (state.full && state.finishOnOpen) {
        state.finishOnOpen = false;
        // 只有用户主动展开才允许补齐，DOM 更新、刷新和导航只查缓存。
        void finishPlaylistDescription(state, state.full);
      } else if (state.full) {
        void requestPlaylistDescription(state, state.full, true);
      }
    }
  }

  async function finishPlaylistDescription(state, full) {
    const preview = state.preview;
    if (preview?.source === full.source) {
      await state.results.get(preview.key)?.pending;
      if (playlistResult(state, full)) {
        return;
      }
    }
    await requestPlaylistDescription(state, full, false);
  }

  async function translatePlaylistDescriptions({ includeErrorCode = false } = {}) {
    const page = playlistRoute();
    if (!page || navigating || suspended) {
      return;
    }
    if (!settings) {
      await readSettings();
    }
    if (!settings?.enabled || playlistRoute()?.key !== page.key || navigating || suspended) {
      return;
    }
    refreshPlaylistStates();
    const queue = [...playlistStates.values()]
      .filter((state) => state.preview || state.full)
      .slice(0, YTT.PlaylistTranslationToggle.batchSize())
      .map((state) => {
        state.requested = true;
        return [state, state.full || state.preview];
      })
      .values();
    const summary = { applied: 0, failed: 0 };
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (const [state, candidate] of queue) {
          const outcome = await requestPlaylistDescription(
            state,
            candidate,
            false,
            includeErrorCode
          );
          if (outcome === "applied") {
            summary.applied++;
          } else if (outcome && outcome !== "existing" && outcome !== "unchanged") {
            summary.failed++;
            if (outcome !== "failed") {
              if (includeErrorCode) {
                summary.errorCode = outcome;
              } else {
                summary.error = outcome;
              }
            }
          }
        }
      })
    );
    if (playlistRoute()?.key === page.key && !navigating && !suspended) {
      return summary;
    }
  }

  window.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || playlistRoute()?.pageType !== "playlist") {
        return;
      }
      const preview = event.target.closest?.(playlistPreview);
      if (preview && !navigating && !suspended) {
        refreshPlaylistStates();
        const state = [...playlistStates.values()].find(
          (state) => state.preview?.anchor === preview
        );
        if (state) {
          state.popupAllowed = true;
          state.finishOnOpen = state.requested === true;
          schedule();
        }
      }
    },
    true
  );

  function clearWatchVisit() {
    watchVisit?.abort?.();
    if (watchVisit?.collapseFrame !== undefined) {
      cancelAnimationFrame(watchVisit.collapseFrame);
    }
    watchVisit = undefined;
    watchPresentation = undefined;
  }

  function watchVisitFor(videoId) {
    if (watchVisit?.videoId !== videoId) {
      if (watchVisit) {
        cancel("video-changed");
        lastComplete = null;
        watchDisplay = null;
        setWaiting(null, "video-changed");
      }
      clearWatchVisit();
      if (videoId) {
        watchVisit = { videoId, probed: false, repairs: {} };
      }
    }
    return watchVisit;
  }

  function probeWatchSource(videoId, retry = false) {
    const visit = watchVisitFor(videoId);
    if (!visit || visit.pending || (visit.probed && !retry)) {
      return visit?.pending;
    }
    visit.probed = true;
    const requestId = crypto.randomUUID();
    const controller = new AbortController();
    let timerId;
    const pending = new Promise((resolve) => {
      visit.abort = () => {
        clearTimeout(timerId);
        controller.abort();
        resolve();
      };
      timerId = setTimeout(visit.abort, 500);
      window.addEventListener(
        "message",
        (event) => {
          const data = event.data;
          if (
            event.source !== window ||
            event.origin !== location.origin ||
            data?.namespace !== "YST_PAGE_BRIDGE" ||
            data.type !== watchSourceResult ||
            data.requestId !== requestId ||
            data.videoId !== videoId
          ) {
            return;
          }
          if (
            watchVisit === visit &&
            route() === videoId &&
            !navigating &&
            !suspended &&
            ["player-response", "initial-player-response"].includes(data.source) &&
            typeof data.text === "string" &&
            data.text.length <= 24000
          ) {
            const text = data.text.replace(/\r\n?/gu, "\n");
            if (visit.source?.text !== text || visit.source?.origin !== data.source) {
              const parsed = plan({ entries: [{ value: text, start: 0 }] }, true);
              visit.source = {
                origin: data.source,
                text,
                source: "watch-description-v1:" + text,
                ...parsed,
                protectedAt: protectedWatchTokens(parsed.tokens)
              };
            }
          }
          visit.abort();
        },
        { signal: controller.signal }
      );
      window.postMessage(
        {
          namespace: "YST_PAGE_BRIDGE",
          type: watchSourceRequest,
          requestId,
          videoId
        },
        location.origin
      );
    }).then(() => {
      if (watchVisit === visit) {
        visit.pending = null;
        visit.abort = null;
        schedule();
      }
    });
    visit.pending = pending;
    return pending;
  }

  function onWatchPlayerData(event) {
    const videoId = !navigating && !suspended && route();
    if (videoId && (event.type !== "loadedmetadata" || event.target.closest?.("#movie_player"))) {
      void probeWatchSource(videoId, true);
    }
  }

  function locate(videoId) {
    const watch =
      videoId && document.querySelector(`ytd-watch-flexy[video-id="${videoId}"]:not([hidden])`);
    return watch && watch.querySelector(`ytd-watch-metadata #description ${expanderSelector}`);
  }

  function original(node) {
    const edit =
      watchOriginals.get(node) ||
      searchEdits.get(node) ||
      shortsEdits.get(node) ||
      playlistEdits.get(node);
    return edit && node.data === edit.value ? edit.original : node.data;
  }

  function linkIdentity(link) {
    const href = link?.getAttribute("href");
    if (
      href &&
      (href.startsWith("/redirect?") || href.startsWith("https://www.youtube.com/redirect?"))
    ) {
      // 原生重定向签名会变，简介身份只需要链接的实际目标。
      return new URL(href, location.origin).searchParams.get("q") || href;
    }
    return href;
  }

  function readText(root) {
    const entries = [];
    let text = "";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE || node.tagName === "BR" || node.matches("img[alt]")) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return node.matches("button, script, style, [aria-hidden='true']")
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_SKIP;
      }
    });
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const value =
        node.nodeType === Node.TEXT_NODE
          ? original(node)
          : node.tagName === "BR"
            ? "\n"
            : node.getAttribute("alt");
      if (!value) {
        continue;
      }
      const link = node.parentElement.closest("a");
      entries.push({ node, value, start: text.length, href: linkIdentity(link) });
      text += value;
    }
    return { entries, text };
  }

  function snapshot(body) {
    const { entries, text } = readText(body);
    return {
      body,
      entries,
      text,
      source: JSON.stringify(entries.map(({ value, href }) => [value, href]))
    };
  }

  function isHiddenInExpander(node, expander) {
    for (let cur = node; cur && cur !== expander; cur = cur.parentElement) {
      if (cur.hidden) {
        return true;
      }
    }
    return false;
  }

  function fullSource(expander) {
    let hiddenMatch = null;
    for (const selector of bodySelectors) {
      const body = expander.querySelector(selector);
      if (!body) {
        continue;
      }
      const source = snapshot(body);
      if (!source.text.trim()) {
        continue;
      }
      if (!isHiddenInExpander(body, expander)) {
        if (diagnostics?.active()) {
          diagnostics.record(
            "content",
            "full-source",
            { ...diagnosticSource(source), selector, hidden: false },
            true
          );
        }
        return source;
      }
      hiddenMatch ??= source;
    }
    if (diagnostics?.active()) {
      diagnostics.record(
        "content",
        "full-source",
        { ...diagnosticSource(hiddenMatch), hidden: Boolean(hiddenMatch) },
        true
      );
    }
    return hiddenMatch;
  }

  function previewSource(expander) {
    for (const selector of snippetSelectors) {
      const snippet = expander.querySelector(selector);
      if (snippet) {
        const source = snapshot(snippet);
        if (source.text.trim()) {
          if (diagnostics?.active()) {
            diagnostics.record(
              "content",
              "preview-source",
              { ...diagnosticSource(source), selector },
              true
            );
          }
          return source;
        }
      }
    }
    if (diagnostics?.active()) {
      diagnostics.record("content", "preview-source", { exists: false }, true);
    }
    return null;
  }

  function plan({ entries }, watch = false) {
    const parts = [];
    const tokens = [];
    function add(value, start, translatable = false) {
      if (!value) {
        return;
      }
      const text = value.trim();
      if (translatable && /\p{L}/u.test(text)) {
        const leading = value.length - value.trimStart().length;
        add(value.slice(0, leading), start);
        tokens.push({
          start: start + leading,
          end: start + leading + text.length,
          id: parts.length
        });
        parts.push(text);
        add(value.slice(leading + text.length), start + leading + text.length);
      } else {
        tokens.push({ start, end: start + value.length });
      }
    }

    function addWords(value, start) {
      while (value.length > 600) {
        const head = value.slice(0, 600);
        // 分割点尽量靠近句末或词间空白，并且不拆开代理对。
        const boundary = head.search(/[.!?。！？][^.!?。！？]{0,160}$/u);
        const space = head.search(/\s\S{0,100}$/u);
        const end =
          boundary > 400
            ? boundary + 1
            : space > 400
              ? space + 1
              : /[\uD800-\uDBFF]$/.test(head)
                ? 599
                : 600;
        add(value.slice(0, end), start, true);
        value = value.slice(end);
        start += end;
      }
      add(value, start, true);
    }

    for (const { node, value, start, href } of entries) {
      const protectedLink = watch && node?.parentElement?.closest("a");
      if (
        (node && node.nodeType !== Node.TEXT_NODE) ||
        protectedLink ||
        (href &&
          /^(?:https?:\/\/(?:www\.)?youtube\.com)?\/(?:@|channel\/|hashtag\/)|^mailto:/i.test(href))
      ) {
        add(value, start);
        continue;
      }
      let cursor = 0;
      for (const match of value.matchAll(protectedText)) {
        addWords(value.slice(cursor, match.index), start + cursor);
        add(match[0], start + match.index);
        cursor = match.index + match[0].length;
      }
      addWords(value.slice(cursor), start + cursor);
    }
    return { parts, tokens };
  }

  function writeEdit(node, value, active, editStore = edits) {
    const source = original(node);
    if (value === source || node.nodeType !== Node.TEXT_NODE) {
      return;
    }
    active?.add(node);
    const edit = { original: source, value };
    editStore.set(node, edit);
    if (editStore === edits) {
      watchOriginals.set(node, edit);
    }
    if (node.data !== value) {
      node.data = value;
      if (editStore === edits) {
        diagnostics?.write(node, value, "translate");
      }
    }
  }

  function restoreWatchNode(node, edit) {
    edits.delete(node);
    if (!node.isConnected) {
      return false;
    }
    watchOriginals.delete(node);
    if (node.data !== edit.value) {
      return false;
    }
    watchWriteOrigins.set(node, edit.original);
    node.data = edit.original;
    diagnostics?.write(node, edit.original, "restore");
    return true;
  }

  function restoreEdits(reason, inside) {
    let restored = 0;
    let alreadyChanged = 0;
    for (const [node, edit] of edits) {
      if (inside && !inside.contains(node)) {
        continue;
      }
      if (restoreWatchNode(node, edit)) {
        restored++;
      } else if (node.isConnected) {
        alreadyChanged++;
      }
    }
    if ((restored || alreadyChanged) && diagnostics?.active()) {
      diagnostics.record("dom", "restore-edits", { reason, restored, alreadyChanged });
      diagnostics.schedule();
    }
  }

  function applyEntries(entries, current, active, limit = current.text.length, editStore = edits) {
    let index = 0;
    for (const { node, value, start } of entries) {
      const end = Math.min(start + value.length, limit);
      let output = "";
      while (index < current.tokens.length && current.tokens[index].end <= start) {
        index++;
      }
      for (let i = index; i < current.tokens.length && current.tokens[i].start < end; i++) {
        const token = current.tokens[i];
        const left = Math.max(start, token.start);
        const right = Math.min(end, token.end);
        if (token.id === undefined) {
          output += current.text.slice(left, right);
        } else if (
          left === token.start &&
          right < token.end &&
          /^(?:…|\.{3})$/u.test(current.text.slice(right, token.end))
        ) {
          output += current.translations[token.id].replace(/(?:…|\.{3})$/u, "");
        } else {
          const translated = Array.from(current.translations[token.id]);
          const length = token.end - token.start;
          const from = Math.floor(((left - token.start) * translated.length) / length);
          const to = Math.floor(((right - token.start) * translated.length) / length);
          output += translated.slice(from, to).join("");
        }
      }
      writeEdit(node, output + value.slice(Math.max(0, end - start)), active, editStore);
    }
  }

  function makeButton(className, click) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.hidden = true;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      click();
    });
    return button;
  }

  let layoutObserver;

  function stopLayoutObserver() {
    layoutObserver?.disconnect();
    layoutObserver = null;
  }

  function observeWatchLayout(currentControls) {
    stopLayoutObserver();
    if (!currentControls?.mount || typeof ResizeObserver !== "function") {
      return;
    }
    const container = currentControls.expander?.closest("#description");
    layoutObserver = new ResizeObserver(() => {
      if (controls === currentControls) {
        syncWatchControlsLayout(currentControls);
      }
    });
    layoutObserver.observe(currentControls.mount);
    if (container && container !== currentControls.mount) {
      layoutObserver.observe(container);
    }
  }

  function nativeCollapse(expander) {
    if (!expander) {
      return null;
    }
    const direct = expander.querySelector(":scope > #collapse");
    if (direct) {
      return direct;
    }
    const owned = [...expander.querySelectorAll("#collapse")].filter(
      (el) => el.closest("ytd-text-inline-expander, ytd-expander") === expander
    );
    if (!owned.length) {
      return null;
    }
    return (
      owned.find(
        (el) =>
          !el.closest("[hidden], [aria-hidden='true'], [inert]") &&
          el.checkVisibility({ visibilityProperty: true }) &&
          el.getClientRects().length
      ) || owned[0]
    );
  }

  function expanded(expander) {
    const button = nativeCollapse(expander);
    return Boolean(
      button &&
      !button.closest("[hidden], [aria-hidden='true'], [inert]") &&
      button.checkVisibility({ visibilityProperty: true }) &&
      button.getClientRects().length
    );
  }

  function clearCollapseStyleVars(actions) {
    for (const name of [
      "--ytt-collapse-font-family",
      "--ytt-collapse-font-size",
      "--ytt-collapse-font-weight",
      "--ytt-collapse-letter-spacing",
      "--ytt-collapse-line-height",
      "--ytt-collapse-min-width",
      "--ytt-collapse-min-height",
      "--ytt-collapse-padding-block-start",
      "--ytt-collapse-padding-block-end",
      "--ytt-collapse-padding-inline-start",
      "--ytt-collapse-padding-inline-end",
      "--ytt-collapse-border-radius"
    ]) {
      actions.style.removeProperty(name);
    }
  }

  function setStyle(style, name, value) {
    if (style.getPropertyValue(name) !== value) {
      style.setProperty(name, value);
    }
  }

  function roundCssPx(value) {
    return `${Math.round(value * 100) / 100}px`;
  }

  function syncWatchControlsLayout(currentControls) {
    if (!currentControls?.actions?.isConnected || !currentControls.mount?.isConnected) {
      return;
    }
    const { expander, mount, actions, collapse, toggle } = currentControls;
    const hasCollapse = !collapse.hidden;
    const hasToggle = !toggle.hidden;
    if (!hasCollapse && !hasToggle) {
      mount.style.removeProperty("--ytt-description-actions-reserve");
      actions.style.removeProperty("inset-block-start");
      actions.style.removeProperty("inset-inline-end");
      clearCollapseStyleVars(actions);
      return;
    }
    const nativeBtn = hasCollapse ? nativeCollapse(expander) : null;
    if (nativeBtn && hasCollapse) {
      const nativeStyle = getComputedStyle(nativeBtn);
      setStyle(actions.style, "--ytt-collapse-font-family", nativeStyle.fontFamily);
      setStyle(actions.style, "--ytt-collapse-font-size", nativeStyle.fontSize);
      setStyle(actions.style, "--ytt-collapse-font-weight", nativeStyle.fontWeight);
      setStyle(actions.style, "--ytt-collapse-letter-spacing", nativeStyle.letterSpacing);
      setStyle(actions.style, "--ytt-collapse-line-height", nativeStyle.lineHeight);
      setStyle(actions.style, "--ytt-collapse-min-width", nativeStyle.minWidth);
      setStyle(actions.style, "--ytt-collapse-min-height", nativeStyle.minHeight);
      setStyle(actions.style, "--ytt-collapse-padding-block-start", nativeStyle.paddingBlockStart);
      setStyle(actions.style, "--ytt-collapse-padding-block-end", nativeStyle.paddingBlockEnd);
      setStyle(
        actions.style,
        "--ytt-collapse-padding-inline-start",
        nativeStyle.paddingInlineStart
      );
      setStyle(actions.style, "--ytt-collapse-padding-inline-end", nativeStyle.paddingInlineEnd);
      setStyle(actions.style, "--ytt-collapse-border-radius", nativeStyle.borderRadius);
    }
    let insetBlockStart = 0;
    let insetInlineEnd = 0;
    if (nativeBtn && hasCollapse) {
      const container = expander.closest("#description") || mount;
      const containerRect = container.getBoundingClientRect();
      const mountRect = mount.getBoundingClientRect();
      const nativeRect = nativeBtn.getBoundingClientRect();
      const actionsRect = actions.getBoundingClientRect();
      const collapseRect = collapse.getBoundingClientRect();
      if (
        containerRect.width > 0 &&
        mountRect.width > 0 &&
        nativeRect.width > 0 &&
        collapseRect.width > 0
      ) {
        // 以原生底部收起按钮与共同简介容器的实际边距为基准，保持顶部快捷收起严格对角对称。
        const nativeBottomGap = containerRect.bottom - nativeRect.bottom;
        const targetCollapseTop = containerRect.top + nativeBottomGap;
        insetBlockStart =
          targetCollapseTop - collapseRect.top + (parseFloat(actions.style.insetBlockStart) || 0);

        const isRtl = getComputedStyle(mount).direction === "rtl";
        const previousInset = parseFloat(actions.style.insetInlineEnd) || 0;
        if (isRtl) {
          const nativeStartGap = containerRect.right - nativeRect.right;
          const targetCollapseLeft = containerRect.left + nativeStartGap;
          insetInlineEnd = targetCollapseLeft - collapseRect.left + previousInset;
        } else {
          const nativeStartGap = nativeRect.left - containerRect.left;
          const targetCollapseRight = containerRect.right - nativeStartGap;
          insetInlineEnd = collapseRect.right - targetCollapseRight + previousInset;
        }
      }
    }
    setStyle(actions.style, "inset-block-start", roundCssPx(insetBlockStart));
    setStyle(actions.style, "inset-inline-end", roundCssPx(insetInlineEnd));
    const finalActionsWidth = actions.getBoundingClientRect().width;
    if (finalActionsWidth > 0) {
      const reserve = `${Math.ceil(finalActionsWidth + Math.max(0, insetInlineEnd) + 12)}px`;
      if (mount.style.getPropertyValue("--ytt-description-actions-reserve") !== reserve) {
        mount.style.setProperty("--ytt-description-actions-reserve", reserve);
      }
    } else if (mount.style.getPropertyValue("--ytt-description-actions-reserve")) {
      mount.style.removeProperty("--ytt-description-actions-reserve");
    }
  }

  function shouldShowWatchTranslation(videoId) {
    return watchDisplay?.videoId === videoId ? watchDisplay.showTranslation : true;
  }

  function ensureWatchDisplay(videoId) {
    if (!watchDisplay || watchDisplay.videoId !== videoId) {
      watchDisplay = { videoId, showTranslation: true, userToggled: false };
      if (diagnostics?.active(videoId)) {
        diagnostics.record("content", "display-intent", {
          reason: "initialize-on-accepted-translation",
          intent: "translation"
        });
      }
    }
  }

  function toggleWatchDisplay(videoId) {
    const current = watchDisplay?.videoId === videoId ? watchDisplay.showTranslation : true;
    watchDisplay = { videoId, showTranslation: !current, userToggled: true };
    if (diagnostics?.active(videoId)) {
      diagnostics.record("content", "display-intent", {
        reason: "user-toggle",
        intent: watchDisplay.showTranslation ? "translation" : "original"
      });
    }
  }

  function activeWatchView(expander) {
    return watchPresentation?.expander === expander ? watchPresentation.current : null;
  }

  function syncWatchControlLabels() {
    const activeView = activeWatchView(controls.expander);
    const showTranslation = !activeView || shouldShowWatchTranslation(activeView.videoId);
    setControlLabel(controls.collapse, uiText("common.action.collapse", "Show less"));
    setControlLabel(
      controls.toggle,
      showTranslation
        ? uiText("description.action.showOriginal", "Show original")
        : uiText("description.action.showTranslation", "Show translation")
    );
  }

  function renderControls(expander) {
    const mount =
      expander?.parentElement?.id === "description-inner" ? expander.parentElement : expander;
    if (controls?.expander !== expander || controls?.actions.parentElement !== mount) {
      stopLayoutObserver();
      controls?.mount?.style.removeProperty("--ytt-description-actions-reserve");
      controls?.actions.remove();
      controls = null;
      if (expander && mount) {
        const actions = document.createElement("div");
        actions.className = "ytt-description-actions";
        const collapse = makeButton("ytt-description-collapse", () => {
          const currentExpander = locate(route());
          if (currentExpander === expander && expanded(expander)) {
            nativeCollapse(expander)?.click();
          }
        });
        const toggle = makeButton("ytt-description-toggle", () => {
          const activeView = activeWatchView(expander);
          if (activeView) {
            toggleWatchDisplay(activeView.videoId);
            reconcile(false);
          }
        });
        actions.append(toggle, collapse);
        mount.append(actions);
        controls = { expander, mount, actions, collapse, toggle };
        observeWatchLayout(controls);
      }
    }
    if (!controls) {
      return;
    }
    const activeView = activeWatchView(expander);
    const isExpanded = expanded(expander);
    if (controls.collapse.hidden === isExpanded) {
      controls.collapse.hidden = !isExpanded;
    }
    if (controls.toggle.hidden === Boolean(activeView)) {
      controls.toggle.hidden = !activeView;
    }
    syncWatchControlLabels();
    syncWatchControlsLayout(controls);
  }

  function watchLinkSignature(target) {
    let previous;
    const links = [];
    for (const entry of target.entries) {
      const link = entry.node.parentElement.closest("a");
      if (link && link !== previous) {
        links.push([entry.start, entry.href ?? null]);
      }
      previous = link;
    }
    return JSON.stringify(links);
  }

  function protectedWatchTokens(tokens) {
    return new Map(
      tokens.filter(({ id }) => id === undefined).map((token) => [token.start, token])
    );
  }

  function normalizedWatchLink(raw) {
    try {
      const url = new URL(raw, location.origin);
      if (url.protocol !== "https:" && url.protocol !== "http:" && url.protocol !== "mailto:") {
        return null;
      }
      if (
        ["youtu.be", "www.youtu.be"].includes(url.hostname) &&
        /^\/[\w-]{11}$/u.test(url.pathname)
      ) {
        return "youtube-video:" + url.pathname.slice(1) + ":" + (url.searchParams.get("t") || "");
      }
      if (["www.youtube.com", "youtube.com", "m.youtube.com"].includes(url.hostname)) {
        if (url.pathname === "/watch" && /^[\w-]{11}$/u.test(url.searchParams.get("v") || "")) {
          return (
            "youtube-video:" + url.searchParams.get("v") + ":" + (url.searchParams.get("t") || "")
          );
        }
        return url.pathname + url.search + url.hash;
      }
      return url.href;
    } catch {
      return null;
    }
  }

  function watchLinkMatches(raw, href) {
    const address = /^www\./iu.test(raw)
      ? "https://" + raw
      : /^[#@]/u.test(raw)
        ? raw[0] === "#"
          ? "/hashtag/" + raw.slice(1)
          : "/" + raw
        : !raw.includes("://") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(raw)
          ? "mailto:" + raw
          : raw;
    const expected = normalizedWatchLink(address);
    return expected !== null && expected === normalizedWatchLink(href);
  }

  function normalizeWatchHandle(value) {
    try {
      const decoded = decodeURIComponent(value).normalize("NFC");
      return /^@[\p{L}\p{M}\p{N}_.-]+$/u.test(decoded) ? decoded.toLowerCase() : null;
    } catch {
      return null;
    }
  }

  function watchChannelCardMatches(raw, link, label, channels) {
    if (
      !link.matches("a.ytAttributedStringLink[force-new-state='true']") ||
      !link.querySelector(
        ":scope > span.ytAttributedStringInlineBlockMod > img.ytAttributedStringImageElement[alt='']"
      )
    ) {
      return false;
    }
    const rawPath = normalizedWatchLink(/^www\./iu.test(raw) ? "https://" + raw : raw);
    const handle = rawPath?.startsWith("/@") && normalizeWatchHandle(rawPath.slice(1));
    const channel = normalizedWatchLink(link.getAttribute("href"));
    const visible = /^\s*\/\s*(@\S+)\s*$/u.exec(label)?.[1];
    const accessible = /(?:^|[\s:：])(@\S+)\s*$/u.exec(link.getAttribute("aria-label") || "")?.[1];
    if (
      !handle ||
      !/^\/channel\/UC[\w-]{22}$/u.test(channel) ||
      !visible ||
      !accessible ||
      normalizeWatchHandle(visible) !== handle ||
      normalizeWatchHandle(accessible) !== handle
    ) {
      return false;
    }
    if (
      (channels.byHandle.has(handle) && channels.byHandle.get(handle) !== channel) ||
      (channels.byTarget.has(channel) && channels.byTarget.get(channel) !== handle)
    ) {
      return false;
    }
    channels.byHandle.set(handle, channel);
    channels.byTarget.set(channel, handle);
    return true;
  }

  function watchTextRange(entry, value, start) {
    const offsets = [0];
    if (entry.value !== value) {
      for (let i = 0; i < entry.value.length; i++) {
        if (entry.value[i] === "\r" && entry.value[i + 1] === "\n") {
          i++;
        }
        offsets.push(i + 1);
      }
    }
    return {
      ...entry,
      start,
      end: start + value.length,
      offset: entry.value === value ? (index) => index : (index) => offsets[index]
    };
  }

  function alignWatchText(target, current, mode, previewCut) {
    const ranges = [];
    const channels = { byHandle: new Map(), byTarget: new Map() };
    const isSnippet = mode === "snippet";
    const prefixOnly = mode === "expanded-prefix";
    const canBePrefix = isSnippet || mode === "pending-full";
    const text = prefixOnly ? current.text.replace(descriptionEllipsis, "") : current.text;
    const stripMarker = isSnippet && target.text !== text && descriptionEllipsis.test(target.text);
    const limit = stripMarker
      ? target.text.replace(descriptionEllipsis, "").length
      : isSnippet && target.text === text && previewCut
        ? previewCut
        : target.text.length;
    let offset = 0;
    for (let i = 0; i < target.entries.length; i++) {
      const entry = target.entries[i];
      const originalLength = Math.min(entry.value.length, limit - entry.start);
      if (originalLength <= 0 || (prefixOnly && offset >= text.length)) {
        break;
      }
      const link = entry.node.parentElement.closest("a");
      if (link) {
        let label = entry.value.slice(0, originalLength);
        while (target.entries[i + 1]?.node.parentElement.closest("a") === link) {
          const next = target.entries[++i];
          label += next.value.slice(
            0,
            Math.max(0, Math.min(next.value.length, limit - next.start))
          );
        }
        if (text.startsWith(label, offset)) {
          offset += label.length;
        } else {
          const token = current.protectedAt.get(offset);
          const raw = token && text.slice(token.start, token.end);
          if (
            !raw ||
            !entry.href ||
            (!watchLinkMatches(raw, entry.href) &&
              !watchChannelCardMatches(raw, link, label, channels))
          ) {
            return null;
          }
          offset = token.end;
        }
        continue;
      }
      let value = entry.value.slice(0, originalLength).replace(/\r\n?/gu, "\n");
      if (prefixOnly) {
        value = value.slice(0, text.length - offset);
      }
      if (!text.startsWith(value, offset)) {
        return null;
      }
      ranges.push(watchTextRange(entry, value, offset));
      offset += value.length;
    }
    if (!offset || (!canBePrefix && offset !== text.length)) {
      return null;
    }
    return { ranges, end: offset, stripMarker };
  }

  function compatibleWatchRuns(ranges) {
    const first = ranges[0].node.parentElement;
    if (ranges.every(({ node }) => node.parentElement === first)) {
      return true;
    }
    const styleOf = (node) => {
      const style = getComputedStyle(node.parentElement);
      return [
        style.display,
        style.font,
        style.color,
        style.textDecorationLine,
        style.direction,
        style.whiteSpace,
        style.textTransform
      ].join("\0");
    };
    const style = styleOf(ranges[0].node);
    return ranges.every(
      ({ node }) =>
        node.parentElement.matches("span, yt-attributed-string, yt-formatted-string") &&
        styleOf(node) === style
    );
  }

  function watchEditsFor(target, current, mode, previewCut) {
    const aligned = alignWatchText(target, current, mode, previewCut);
    if (!aligned) {
      return null;
    }
    const writes = new Map();
    let complete = true;
    let projected = false;
    let index = 0;
    const { ranges, end, stripMarker } = aligned;
    for (const token of current.tokens) {
      if (token.start >= end) {
        break;
      }
      if (token.id === undefined) {
        continue;
      }
      const right = Math.min(end, token.end);
      while (index < ranges.length && ranges[index].end <= token.start) {
        index++;
      }
      const span = [];
      let position = token.start;
      for (let i = index; i < ranges.length && ranges[i].start < right; i++) {
        const range = ranges[i];
        if (range.node.nodeType !== Node.TEXT_NODE || range.start > position) {
          break;
        }
        span.push(range);
        position = Math.min(right, range.end);
      }
      if (position !== right || !compatibleWatchRuns(span)) {
        complete = false;
        continue;
      }
      let translated = current.translations[token.id];
      if ((stripMarker || mode === "expanded-prefix") && right === end) {
        translated = translated.replace(descriptionEllipsis, "");
      }
      projected = true;
      for (const [i, range] of span.entries()) {
        const left = range.offset(Math.max(token.start, range.start) - range.start);
        const stop = range.offset(Math.min(right, range.end) - range.start);
        const edit = writes.get(range.node) || {
          node: range.node,
          value: range.value,
          output: "",
          end: 0
        };
        edit.output += range.value.slice(edit.end, left) + (i === 0 ? translated : "");
        edit.end = stop;
        writes.set(range.node, edit);
      }
    }
    return { writes, complete, projected, coveredChars: end, stripMarker };
  }

  function applyWatchTarget(target, current, mode, showTranslation) {
    if (!target) {
      return { status: "unmounted" };
    }
    const visit = current.visit;
    const cut =
      mode === "snippet" && visit.previewCut?.current === current
        ? visit.previewCut.chars
        : undefined;
    const plan = watchEditsFor(target, current, mode, cut);
    if (!plan) {
      return { status: "unmapped" };
    }
    if (mode === "snippet" && !current.isPreview && plan.stripMarker) {
      visit.previewCut = { current, chars: target.text.replace(descriptionEllipsis, "").length };
    }
    let written = 0;
    let guarded = false;
    for (const { node, value, output, end } of plan.writes.values()) {
      const next = output + value.slice(end);
      if (!showTranslation) {
        continue;
      }
      if (next === value) {
        const prior = edits.get(node);
        if (prior?.original === next) {
          restoreWatchNode(node, prior);
        }
        continue;
      }
      if (node.data !== next) {
        const group = mode === "snippet" ? "snippet" : "body";
        let attempts = visit.repairs[group];
        if (!attempts) {
          attempts = visit.repairs[group] = { writes: 0, budget: 0 };
          requestAnimationFrame(() => delete visit.repairs[group]);
        }
        attempts.budget = Math.max(attempts.budget, 24, plan.writes.size * 3);
        if (++attempts.writes > attempts.budget) {
          guarded = true;
          continue;
        }
        watchWriteOrigins.set(node, next);
        written++;
        writeEdit(node, next);
      }
    }
    const status = guarded
      ? "native-write-cycle"
      : !plan.complete || !plan.projected
        ? "partial-mapping"
        : mode === "pending-full"
          ? "mapped-prefix"
          : showTranslation
            ? "translated"
            : "original-intent";
    if (diagnostics?.active(current.videoId)) {
      diagnostics.record(
        "dom",
        "render-target",
        {
          target: mode,
          node: diagnostics.nodeId(target.body),
          scope: current.isPreview ? "preview" : "full",
          connected: target.body.isConnected,
          entries: target.entries.length,
          coveredChars: plan.coveredChars,
          writes: written,
          status
        },
        true
      );
    }
    return { status };
  }

  function renderWatch(expander, full, preview) {
    const isExpanded = expanded(expander);
    const viewReady = view?.translations ? view : null;
    const previewReady = previewView?.translations ? previewView : null;
    const current = viewReady || previewReady;
    const showTranslation = current && shouldShowWatchTranslation(current.videoId);
    const visit = current?.visit;
    if (
      visit &&
      !isExpanded &&
      watchPresentation?.expanded &&
      watchPresentation.expander === expander &&
      visit.collapseFrame === undefined
    ) {
      // YouTube rebuilds the snippet repeatedly while deciding the collapsed cutoff.
      visit.collapseFrame = requestAnimationFrame(() => {
        delete visit.collapseFrame;
        if (watchVisit === visit && locate(visit.videoId) === expander) {
          reconcile(true);
        }
      });
    }
    const settling = !isExpanded && visit?.collapseFrame !== undefined;
    if (expander && watchPresentation?.expanded !== isExpanded) {
      diagnostics?.expanded(isExpanded);
    }
    for (const [node, edit] of edits) {
      if (!node.isConnected) {
        edits.delete(node);
      } else if (node.data !== edit.value) {
        edits.delete(node);
        watchOriginals.delete(node);
      }
    }
    for (const source of [full, preview]) {
      for (const { node } of source?.entries ?? []) {
        const edit = watchOriginals.get(node);
        if (edit && node.data === edit.value) {
          edits.set(node, edit);
        }
      }
    }
    if (!current || !showTranslation) {
      restoreEdits(current ? "show-original" : "inactive-source");
    } else if (full && !viewReady && !waitingFor) {
      restoreEdits("expanded-preview-no-longer-pending", full.body);
    }
    let visible = { status: settling ? "settling" : "unmounted" };
    if (current && expander && !settling) {
      const snippet = applyWatchTarget(preview, current, "snippet", showTranslation);
      let body = { status: "unmounted" };
      if (viewReady) {
        body = applyWatchTarget(full, viewReady, "full", showTranslation);
        if (isExpanded && body.status === "unmapped") {
          body = applyWatchTarget(full, viewReady, "pending-full", showTranslation);
        }
      }
      if (isExpanded && previewReady && (body.status === "unmapped" || !viewReady) && waitingFor) {
        body = applyWatchTarget(full, previewReady, "expanded-prefix", showTranslation);
      }
      visible = isExpanded ? body : snippet;
    }
    const visibleBody = (isExpanded ? full : preview)?.body;
    const presentable = Boolean(
      ["translated", "original-intent"].includes(visible.status) &&
      visibleBody?.isConnected &&
      !visibleBody.closest("[hidden], [aria-hidden='true'], [inert]") &&
      visibleBody.checkVisibility({ visibilityProperty: true }) &&
      visibleBody.getClientRects().length
    );
    const status = current && !showTranslation ? "original-intent" : visible.status;
    watchPresentation = {
      current:
        presentable ||
        visible.status === "mapped-prefix" ||
        (settling && watchPresentation?.current === current) ||
        (current && !showTranslation)
          ? current
          : null,
      status,
      mappingStatus: visible.status,
      expander,
      expanded: isExpanded,
      presentable
    };
    if (diagnostics?.active()) {
      diagnostics.record(
        "dom",
        "render",
        {
          selection: current ? (current.isPreview ? "preview" : "full") : null,
          operationId: current ? diagnostics.accepted(current) : null,
          status,
          mappingStatus: visible.status,
          editedNodes: edits.size
        },
        true
      );
      diagnostics.schedule();
    }
  }

  async function send(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      return null;
    }
  }

  function cancelJob(target) {
    if (target?.job?.requestId) {
      send({
        type: codes.CANCEL_TRANSLATION_REQUEST,
        requestId: target.job.requestId,
        sessionId
      });
    }
  }

  function cancelPreview(reason) {
    if (previewView && diagnostics?.active(previewView.videoId)) {
      diagnostics.record("content", "cancel-view", { reason, ...diagnosticView(previewView) });
    }
    cancelJob(previewView);
    previewView = null;
  }

  function cancelView(reason) {
    if (view && diagnostics?.active(view.videoId)) {
      diagnostics.record("content", "cancel-view", { reason, ...diagnosticView(view) });
    }
    cancelJob(view);
    view = null;
  }

  function cancel(reason) {
    cancelView(reason);
    cancelPreview(reason);
    restoreEdits(reason);
  }

  function isFromPriorVideo(videoId, full) {
    return Boolean(
      full &&
      priorBody &&
      priorBody.videoId !== videoId &&
      priorBody.body === full.body &&
      priorBody.source === full.source &&
      full.entries.some(({ node }) => node.nodeType === Node.TEXT_NODE && priorBody.nodes.has(node))
    );
  }

  function rememberWatchBody(videoId, full) {
    priorBody = {
      videoId,
      body: full.body,
      source: full.source,
      nodes: new WeakSet(full.entries.map(({ node }) => node))
    };
  }

  function currentSource(visit, full) {
    if (visit?.source) {
      if (full && alignWatchText(full, visit.source, "full")) {
        rememberWatchBody(visit.videoId, full);
      }
      // Equal author text is one task even if the player becomes available after the DOM.
      if (
        (view?.translations || view?.job?.requestId) &&
        view.origin === "full-dom" &&
        view.text.replace(/\r\n?/gu, "\n") === visit.source.text
      ) {
        return view;
      }
      return visit.source;
    }
    if (visit?.pending && !lastComplete) {
      return null;
    }
    if (full) {
      rememberWatchBody(visit.videoId, full);
      // A hidden or hydrating body can momentarily expose something other than the author snapshot.
      if (
        lastComplete &&
        lastComplete.text !== full.text &&
        (lastComplete.text.startsWith(full.text) ||
          (view?.translations && !watchPresentation?.expanded))
      ) {
        return lastComplete;
      }
      if (lastComplete?.source !== full.source) {
        const links = watchLinkSignature(full);
        if (lastComplete?.text !== full.text || lastComplete.links !== links) {
          lastComplete = {
            origin: "full-dom",
            text: full.text,
            source: full.source,
            links,
            ...plan(full, true)
          };
        }
      }
    }
    return lastComplete;
  }

  function stillCurrent(current, job) {
    return (
      !navigating &&
      !suspended &&
      (current.isPreview ? previewView : view) === current &&
      current.job === job &&
      settings === job.settings &&
      current.videoId === route() &&
      current.visit === watchVisit
    );
  }

  function createWatchTask(source, visit, isPreview = false) {
    return {
      ...source,
      visit,
      videoId: visit.videoId,
      isPreview,
      cacheState: "unchecked",
      protectedAt: source.protectedAt ?? protectedWatchTokens(source.tokens)
    };
  }

  function compatibleLegacyKey(full, current) {
    if (!full || full.text !== current.text) {
      return null;
    }
    const legacy = plan(full);
    const ranges = legacy.tokens.filter(({ id }) => id !== undefined);
    const active = current.tokens.filter(({ id }) => id !== undefined);
    return ranges.length === active.length &&
      ranges.every(
        ({ start, end, id }, index) =>
          start === active[index].start &&
          end === active[index].end &&
          legacy.parts[id] === current.parts[index]
      )
      ? full.source
      : null;
  }

  async function translate(
    current,
    lookup,
    click,
    sourceIdentity = current.source,
    deferred = false
  ) {
    const includeErrorCode = waitingFor?.includeErrorCode;
    const job = { settings, lookup, requestId: lookup ? null : crypto.randomUUID() };
    current.job = job;
    if (lookup) {
      current.cacheState = "checking";
    } else if (current.cacheState === "checking") {
      current.cacheState = "unchecked";
    }
    const observing = diagnostics?.active(current.videoId);
    const clickInSession = observing && click?.sessionId === diagnostics.currentSessionId();
    const scope = current.isPreview ? "preview" : "full";
    const operationId = observing ? job.requestId || diagnostics.nextId() : undefined;
    const trace = observing
      ? diagnostics.request(current.videoId, operationId, {
          scope,
          lookup,
          origin: current.origin,
          expanded: expanded(locate(current.videoId)),
          requestId: job.requestId,
          clickId: clickInSession ? click.clickId : null,
          node: diagnostics.nodeId(current.body),
          read: diagnostics.textInfo(current.text),
          sourceIdentity: diagnostics.textInfo(sourceIdentity),
          inputChars: current.parts.reduce((sum, part) => sum + part.length, 0),
          parts: current.parts.length,
          preview: current.isPreview ? true : null,
          previewArgument: current.isPreview ? "true" : "omitted",
          model: settings.modelId,
          targetLanguage: settings.targetLanguage
        })
      : undefined;
    if (trace) {
      job.operationId = operationId;
      if (clickInSession) {
        click.operationId = operationId;
        click.scope = scope;
      }
    }
    try {
      job.reply = send({
        type: lookup ? codes.LOOKUP_VIDEO_DESCRIPTION : codes.TRANSLATE_VIDEO_DESCRIPTION,
        videoId: current.videoId,
        source: sourceIdentity,
        parts: current.parts,
        modelId: settings.modelId,
        targetLanguage: settings.targetLanguage,
        ...(current.isPreview ? { preview: true } : {}),
        ...(lookup ? {} : { requestId: job.requestId }),
        ...(trace ? { diagnostic: trace } : {})
      });
      const result = await job.reply;
      if (!stillCurrent(current, job)) {
        if (trace) {
          diagnostics.requestEnd(trace, {
            scope,
            lookup,
            status: "not-current",
            code: result?.code ?? null,
            backendOk: Boolean(result?.ok),
            returnedParts: result?.translations?.length ?? 0,
            reason:
              current.job !== job
                ? "job-replaced"
                : settings !== job.settings
                  ? "settings-changed"
                  : route() !== current.videoId
                    ? "video-changed"
                    : "view-or-source-changed"
          });
        }
        return;
      }
      if (current.job === job) {
        current.job = null;
      }
      if (
        result?.ok &&
        Array.isArray(result.translations) &&
        result.translations.length === current.parts.length &&
        result.translations.every((text) => typeof text === "string" && Boolean(text.trim()))
      ) {
        current.translations = result.translations;
        if (lookup) {
          current.cacheState = sourceIdentity === current.source ? "hit" : "legacy-hit";
        }
        if (trace) {
          if (trace.sessionId === diagnostics.currentSessionId()) {
            diagnostics.accepted(current, operationId);
          }
          diagnostics.requestEnd(trace, {
            scope,
            lookup,
            status: "accepted",
            returnedParts: result.translations.length,
            outputChars: result.translations.reduce((size, text) => size + text.length, 0)
          });
        }
        const intent = waitingFor;
        ensureWatchDisplay(current.videoId);
        if (!current.isPreview) {
          if (!lookup && intent?.videoId === current.videoId) {
            setWaiting(null, "full-result-accepted");
          }
          cancelPreview(lookup ? "full-cache-accepted" : "full-result-accepted");
        }
        reconcile(false);
        if (lookup) {
          return;
        }
        const outcome = watchTranslationOutcome(current, "done");
        if (deferred && outcome !== "waiting") {
          intent?.onSettled?.(outcome);
        }
        return outcome;
      }
      if (lookup) {
        current.cacheState = result?.ok && result.translations === null ? "miss" : "unavailable";
      }
      if (trace) {
        diagnostics.requestEnd(trace, {
          scope,
          lookup,
          code: result?.code ?? null,
          status: result?.ok
            ? lookup && result.translations === null
              ? "cache-miss"
              : "invalid-result"
            : result?.code === codes.TRANSLATION_REQUEST_ABORTED
              ? "cancelled"
              : result?.code === codes.TRANSLATION_TIMEOUT
                ? "timeout"
                : "failed"
        });
      }
      if (!lookup) {
        const intent = waitingFor;
        if (!current.isPreview && intent?.videoId === current.videoId) {
          setWaiting(null, "full-request-finished-without-result");
        }
        reconcile(false);
        const outcome = localErrorOutcome(result?.code, includeErrorCode) || "error";
        if (deferred) {
          intent?.onSettled?.(outcome);
        }
        return outcome;
      }
    } finally {
      if (current.job === job) {
        current.job = null;
      }
      if (lookup && view === current && !current.job && current.visit === watchVisit) {
        schedule();
      }
    }
  }

  function translateWaiting(current) {
    current.lookedUp = true;
    void translate(current, false, waitingFor.click, current.source, true);
  }

  function readSettings() {
    if (!settingsRead) {
      const pending = send({ type: codes.GET_VIDEO_DESCRIPTION_SETTINGS }).then((result) => {
        if (settingsRead === pending) {
          settingsRead = null;
          if (typeof result?.enabled === "boolean") {
            settings = result;
            schedule();
          }
        }
      });
      settingsRead = pending;
    }
    return settingsRead;
  }

  function reconcile(lookup = true) {
    const videoId = !navigating && !suspended && route();
    const expander = videoId ? locate(videoId) : null;
    watchExpander(expander || null);
    const visit = watchVisitFor(videoId || null);
    if (visit && settings?.enabled) {
      if (!visit.probed || (expander && !visit.mounted && !visit.source)) {
        void probeWatchSource(videoId, Boolean(expander));
      }
      visit.mounted ||= Boolean(expander);
    }
    const candidate = expander && fullSource(expander);
    const fromPriorVideo = isFromPriorVideo(videoId, candidate);
    const full = candidate && !fromPriorVideo ? candidate : null;
    const preview = expander ? previewSource(expander) : null;
    const source = visit ? currentSource(visit, full) : null;
    const observe = diagnostics?.active(videoId);
    if (observe) {
      diagnostics.record(
        "content",
        "selected-source",
        {
          ...diagnosticSource(source),
          lookup,
          origin: source?.origin ?? "no-full-source"
        },
        true
      );
    }
    if (view && (view.visit !== visit || view.source !== source?.source)) {
      const wasTranslated = Boolean(view.translations);
      cancelView("full-source-identity-changed");
      if (wasTranslated) {
        restoreEdits("full-source-identity-changed");
      }
    }
    if (previewView && previewView.visit !== visit) {
      cancelPreview("preview-owner-changed");
    }

    const intent = waitingFor?.videoId === videoId ? waitingFor : null;
    let settled;
    if (settings?.enabled && source) {
      view ??= createWatchTask(source, visit);
      view.body = full?.body;
      if (view.translations || !view.parts.length) {
        settled = intent;
        setWaiting(null, "full-result-already-ready");
      } else if ((lookup || intent) && !view.job && !view.lookedUp) {
        view.lookedUp = true;
        void translate(view, true);
      } else if (
        (lookup || intent) &&
        !view.job &&
        view.cacheState === "miss" &&
        !view.legacyLookup &&
        source === visit.source
      ) {
        const legacy = compatibleLegacyKey(full, view);
        if (legacy) {
          view.legacyLookup = true;
          void translate(view, true, undefined, legacy);
        } else if (intent) {
          translateWaiting(view);
        }
      } else if (intent && !view.job) {
        translateWaiting(view);
      }
    } else if (settings?.enabled && preview && !fromPriorVideo && !visit.pending) {
      // Once selected, a fallback preview is input for this visit, not for each native repaint.
      previewView ??= createWatchTask(
        { ...preview, ...plan(preview, true), origin: "preview-dom" },
        visit,
        true
      );
      if (!previewView.translations && previewView.parts.length) {
        if (intent && !previewView.attempted && !previewView.job?.requestId) {
          previewView.attempted = true;
          translateWaiting(previewView);
        } else if (lookup && !previewView.job && !previewView.lookedUp) {
          previewView.lookedUp = true;
          void translate(previewView, true);
        }
      }
    }
    renderWatch(expander || null, full, preview);
    renderControls(expander || null);
    if (settled) {
      settled.onSettled?.(
        view.translations ? watchTranslationOutcome(view, "existing") : noWatchTranslation(view)
      );
    }
    if (observe) {
      diagnostics.record("content", "reconcile", { lookup, ...diagnosticState() }, true);
    }
  }

  function normalizeSpaces(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function restoreShortsEdits(keep = new Set()) {
    for (const [node, edit] of shortsEdits) {
      if (!keep.has(node)) {
        shortsEdits.delete(node);
        if (node.data === edit.value) {
          node.data = edit.original;
        }
      }
    }
  }

  function isShortsPanelExpanded(panel) {
    if (
      !panel ||
      !panel.isConnected ||
      panel.closest("[hidden], [aria-hidden='true'], [inert]")
    ) {
      return false;
    }
    const visibility = panel.getAttribute("visibility");
    if (visibility && visibility !== "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED") {
      return false;
    }
    return panel.checkVisibility({ visibilityProperty: true });
  }

  function locateVisibleMatch(root, selectors, excludedSelector = "") {
    if (!root) {
      return null;
    }
    for (const selector of selectors) {
      for (const el of root.querySelectorAll(selector)) {
        if (
          el.closest("[hidden], [aria-hidden='true'], [inert]") ||
          (excludedSelector && el.closest(excludedSelector)) ||
          !el.checkVisibility({ visibilityProperty: true })
        ) {
          continue;
        }
        if (snapshot(el).text.trim()) {
          return el;
        }
      }
    }
    return null;
  }

  function viewportOverlapArea(element) {
    if (!element?.isConnected) {
      return 0;
    }
    const rect = element.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const width = Math.min(rect.right, clientWidth) - Math.max(rect.left, 0);
    const height = Math.min(rect.bottom, clientHeight) - Math.max(rect.top, 0);
    return width > 0 && height > 0 ? width * height : 0;
  }

  function containerConflictsVideoId(container, videoId) {
    if (!container || !videoId) {
      return false;
    }
    const attrId =
      container.getAttribute("video-id") ||
      container.closest("[video-id]")?.getAttribute("video-id") ||
      container.querySelector("[video-id]")?.getAttribute("video-id");
    if (attrId && /^[\w-]{11}$/.test(attrId) && attrId !== videoId) {
      return true;
    }
    let foundOther = false;
    let foundMatch = false;
    for (const link of container.querySelectorAll("a[href*='/shorts/'], a[href*='/watch?']")) {
      const parsed = URL.parse(link.getAttribute("href"), location.href);
      const id = YTT.Utils.youtubeShortsId(parsed) || YTT.Utils.youtubeWatchId(parsed);
      if (!id) {
        continue;
      }
      if (id === videoId) {
        foundMatch = true;
      } else {
        foundOther = true;
      }
    }
    return foundOther && !foundMatch;
  }

  function locateActiveShortsReel(videoId) {
    const shortsRoot = document.querySelector("ytd-shorts:not([hidden])");
    if (
      !shortsRoot ||
      shortsRoot.closest("[hidden], [aria-hidden='true'], [inert]") ||
      !shortsRoot.checkVisibility({ visibilityProperty: true })
    ) {
      return null;
    }
    const candidates = [];
    for (const reel of shortsRoot.querySelectorAll("ytd-reel-video-renderer:not([hidden])")) {
      if (
        reel.closest("[hidden], [aria-hidden='true'], [inert]") ||
        !reel.checkVisibility({ visibilityProperty: true }) ||
        containerConflictsVideoId(reel, videoId)
      ) {
        continue;
      }
      const titleEl = locateVisibleMatch(
        reel,
        shortsBottomTitleSelectors,
        "yt-reel-channel-bar-view-model, #channel-name, ytd-channel-name, button"
      );
      const titleArea = titleEl ? viewportOverlapArea(titleEl) : 0;
      const reelArea = viewportOverlapArea(reel);
      if (titleArea <= 0 && reelArea <= 0) {
        continue;
      }
      const isActive = reel.hasAttribute("is-active");
      const inOverlay = Boolean(reel.closest("#reel-overlay-container"));
      const area = titleArea > 0 ? titleArea : reelArea;
      candidates.push({ reel, titleEl, isActive, inOverlay, area });
    }
    if (!candidates.length) {
      return null;
    }
    const activeTagged = candidates.filter((item) => item.isActive);
    if (activeTagged.length === 1) {
      return activeTagged[0];
    }
    if (activeTagged.length > 1) {
      return null;
    }
    // 真实 YouTube 现代布局中 #reel-overlay-container 内的 ytd-reel-video-renderer 无 is-active / video-id，
    // 按视口可见主导容器选择；若切换过渡期间存在并列歧义则暂缓，不盲选首个节点。
    const pool = candidates.some((item) => item.inOverlay)
      ? candidates.filter((item) => item.inOverlay)
      : candidates;
    pool.sort((a, b) => b.area - a.area);
    if (pool.length > 1 && pool[0].area <= pool[1].area * 1.15) {
      return null;
    }
    return pool[0];
  }

  function locateShortsPanelBody(panel) {
    const bodyContainer = panel?.querySelector("ytd-expandable-video-description-body-renderer");
    if (
      !bodyContainer ||
      bodyContainer.closest("[hidden], [aria-hidden='true'], [inert]") ||
      !bodyContainer.checkVisibility({ visibilityProperty: true })
    ) {
      return { fullEl: null, snippetEl: null, isPartial: false };
    }
    const excluded =
      "ytd-video-description-header-renderer, ytd-video-description-music-section-renderer, #factoids, factoid-renderer, #channel-name";
    // 即使当前处于折叠态（#expanded 带 hidden），只要 #expanded 中已存在完整作者正文，直接读取完整原文。
    let fullEl = null;
    for (const selector of shortsPanelExpandedBodySelectors) {
      for (const el of bodyContainer.querySelectorAll(selector)) {
        if (el.closest(excluded) || el.hasAttribute("hidden")) {
          continue;
        }
        if (snapshot(el).text.trim()) {
          fullEl = el;
          break;
        }
      }
      if (fullEl) {
        break;
      }
    }
    const snippetEl = locateVisibleMatch(bodyContainer, shortsPanelSnippetBodySelectors, excluded);
    if (fullEl) {
      return {
        fullEl,
        snippetEl: snippetEl && snippetEl !== fullEl ? snippetEl : null,
        isPartial: false
      };
    }
    if (!snippetEl) {
      return { fullEl: null, snippetEl: null, isPartial: false };
    }
    const expander = snippetEl.closest("ytd-text-inline-expander") || bodyContainer;
    const expandButton = expander.querySelector("#expand");
    const isCollapsed = Boolean(
      expandButton &&
      !expandButton.closest("[hidden], [aria-hidden='true'], [inert]") &&
      expandButton.checkVisibility({ visibilityProperty: true }) &&
      expandButton.getClientRects().length > 0
    );
    const raw = normalizeSpaces(snapshot(snippetEl).text);
    if (isCollapsed || shortsEllipsis.test(raw)) {
      // #expanded 尚未填充时，先以 preview 模式翻译可见折叠片段，绝不写入完整简介缓存。
      return { fullEl: null, snippetEl, isPartial: true };
    }
    return { fullEl: snippetEl, snippetEl: null, isPartial: false };
  }

  function locateShortsElements(videoId = shortsRoute()) {
    const active = locateActiveShortsReel(videoId);
    const activeReel = active?.reel || null;
    const bottomTitleEl = active?.titleEl || null;
    const bottomInfo = resolveBottomTitleInfo(bottomTitleEl);

    let panel = null;
    let panelTitleEl = null;
    let panelBodyEl = null;
    let panelSnippetEl = null;
    let panelBodyPartial = false;

    for (const candidate of document.querySelectorAll(shortsPanelSelector)) {
      if (!isShortsPanelExpanded(candidate) || viewportOverlapArea(candidate) <= 0) {
        continue;
      }
      if (containerConflictsVideoId(candidate, videoId)) {
        continue;
      }
      const titleEl = locateVisibleMatch(
        candidate,
        shortsPanelTitleSelectors,
        "#channel-name, ytd-channel-name, #factoids, factoid-renderer"
      );
      const bodyResult = locateShortsPanelBody(candidate);
      const panelTitleText = titleEl ? normalizeSpaces(snapshot(titleEl).text) : "";

      // 切换 Shorts 过渡期：若面板仍持有上一视频未重建的同一文本节点，或面板标题与当前活跃底部标题不匹配，则暂缓。
      if (
        priorShortsPanel &&
        priorShortsPanel.videoId !== videoId &&
        titleEl &&
        priorShortsPanel.titleEl === titleEl &&
        priorShortsPanel.titleText === panelTitleText &&
        snapshot(titleEl).entries.some(
          ({ node }) => node.nodeType === Node.TEXT_NODE && priorShortsPanel.nodes.has(node)
        )
      ) {
        continue;
      }
      if (bottomInfo.raw && panelTitleText) {
        const expected = bottomInfo.completeText || bottomInfo.prefix;
        const matches = bottomInfo.completeText
          ? panelTitleText === bottomInfo.completeText
          : Boolean(expected && panelTitleText.startsWith(expected));
        if (!matches) {
          continue;
        }
      }
      panel = candidate;
      panelTitleEl = titleEl;
      panelBodyEl = bodyResult.fullEl || bodyResult.snippetEl;
      panelSnippetEl = bodyResult.fullEl ? bodyResult.snippetEl : null;
      panelBodyPartial = bodyResult.isPartial;
      break;
    }

    return {
      reel: activeReel,
      bottomTitleEl,
      panel,
      panelTitleEl,
      panelBodyEl,
      panelSnippetEl,
      panelBodyPartial
    };
  }

  function resolveBottomTitleInfo(bottomTitleEl) {
    if (!bottomTitleEl) {
      return { raw: "", prefix: "", completeText: "", truncatedOnly: false };
    }
    const raw = normalizeSpaces(snapshot(bottomTitleEl).text);
    if (!raw) {
      return { raw: "", prefix: "", completeText: "", truncatedOnly: false };
    }
    if (!shortsEllipsis.test(raw)) {
      return { raw, prefix: raw, completeText: raw, truncatedOnly: false };
    }
    const prefix = raw.replace(shortsEllipsis, "").trimEnd();
    const host = bottomTitleEl.closest("h1, h2, yt-shorts-video-title-view-model");
    const attrCandidates = [
      bottomTitleEl.getAttribute("title"),
      bottomTitleEl.getAttribute("aria-label"),
      host?.getAttribute("title"),
      host?.getAttribute("aria-label")
    ];
    for (const candidate of attrCandidates) {
      const attrFull = normalizeSpaces(candidate);
      if (
        prefix &&
        attrFull.startsWith(prefix) &&
        attrFull.length > prefix.length &&
        !shortsEllipsis.test(attrFull)
      ) {
        return { raw, prefix, completeText: attrFull, truncatedOnly: false };
      }
    }
    return { raw, prefix, completeText: "", truncatedOnly: true };
  }

  function resolveShortsTitle(bottomTitleEl, panelTitleEl) {
    if (panelTitleEl) {
      const full = normalizeSpaces(snapshot(panelTitleEl).text);
      return { completeText: full, truncatedOnly: false };
    }
    const info = resolveBottomTitleInfo(bottomTitleEl);
    return { completeText: info.completeText, truncatedOnly: info.truncatedOnly };
  }

  function applyShortsTitleText(element, translatedText, active) {
    const { entries } = readText(element);
    const textEntries = entries.filter(
      ({ node, value }) => node.nodeType === Node.TEXT_NODE && value.trim()
    );
    if (!textEntries.length) {
      return;
    }
    const replacements = new Map();
    let remaining = translatedText;
    let first = null;
    for (const { node, value } of textEntries) {
      const link = node.parentElement?.closest("a[href]");
      if (link && element.contains(link) && link !== element) {
        const label = value.trim();
        const index = remaining.indexOf(label);
        if (index >= 0) {
          if (first) {
            replacements.set(first, remaining.slice(0, index));
            first = null;
          }
          remaining = remaining.slice(index + label.length);
          continue;
        }
      }
      first ||= node;
      replacements.set(node, "");
    }
    if (first) {
      replacements.set(first, remaining);
    } else if (remaining.trim() && replacements.size) {
      const last = Array.from(replacements.keys()).at(-1);
      replacements.set(last, replacements.get(last) + remaining);
    } else if (!replacements.size) {
      replacements.set(textEntries[0].node, translatedText);
      for (let i = 1; i < textEntries.length; i++) {
        replacements.set(textEntries[i].node, "");
      }
    }
    for (const [node, value] of replacements) {
      writeEdit(node, value, active, shortsEdits);
    }
  }

  function hasActiveShortsIntent(videoId) {
    return Boolean(
      shortsIntent &&
      shortsIntent.videoId === videoId &&
      shortsIntent.generation === shortsGeneration &&
      shortsIntent.settings === settings &&
      settings?.enabled
    );
  }

  function shortsToggleAnchor(panel) {
    const bodyRenderer = panel.querySelector("ytd-expandable-video-description-body-renderer");
    if (
      bodyRenderer &&
      !bodyRenderer.closest("[hidden], [aria-hidden='true'], [inert]") &&
      bodyRenderer.checkVisibility({ visibilityProperty: true }) &&
      snapshot(bodyRenderer).text.trim()
    ) {
      return bodyRenderer;
    }
    const factoids = panel.querySelector("#factoids");
    if (factoids) {
      return factoids.closest("ytd-video-description-header-renderer") || factoids;
    }
    return (
      panel.querySelector("ytd-video-description-header-renderer") ||
      panel.querySelector("yt-video-title-header-view-model") ||
      panel.querySelector("ytd-structured-description-content-renderer #items")?.firstElementChild ||
      null
    );
  }

  function syncShortsToggleLayout(anchor, toggle) {
    const parent = toggle.parentElement;
    if (!anchor || !parent) {
      return;
    }
    const parentStyle = getComputedStyle(parent);
    const anchorStyle = getComputedStyle(anchor);
    const isFlexOrGrid =
      parentStyle.display.includes("flex") || parentStyle.display.includes("grid");
    const rowGap = isFlexOrGrid ? parseFloat(parentStyle.rowGap || "0") || 0 : 0;
    const bg = anchorStyle.backgroundColor;
    const anchorTransparent = !bg || bg === "transparent" || bg === "rgba(0, 0, 0, 0)";
    const extraBottom = anchorTransparent ? parseFloat(anchorStyle.paddingBottom || "0") || 0 : 0;
    toggle.style.setProperty("--ytt-shorts-toggle-gap-top", `${Math.round(4 - rowGap - extraBottom)}px`);

    // 按钮文字与简介正文左对齐：基于正文实际渲染边界与父容器内容区计算横向缩进，不硬编码像素值。
    const textEl = anchor.matches("ytd-expandable-video-description-body-renderer")
      ? locateVisibleMatch(anchor, [
          ...shortsPanelExpandedBodySelectors,
          ...shortsPanelSnippetBodySelectors
        ]) || anchor
      : anchor.querySelector("factoid-renderer") || anchor;
    const parentRect = parent.getBoundingClientRect();
    const textRect = textEl.getBoundingClientRect();
    let inset = 0;
    if (parentRect.width > 0 && textRect.width > 0) {
      if (parentStyle.direction === "rtl") {
        const parentContentRight =
          parentRect.right - parent.clientLeft - (parseFloat(parentStyle.paddingRight || "0") || 0);
        inset = Math.max(0, Math.round(parentContentRight - textRect.right));
      } else {
        const parentContentLeft =
          parentRect.left + parent.clientLeft + (parseFloat(parentStyle.paddingLeft || "0") || 0);
        inset = Math.max(0, Math.round(textRect.left - parentContentLeft));
      }
    } else {
      inset = Math.max(
        0,
        Math.round(
          (parseFloat(anchorStyle.marginInlineStart || "0") || 0) +
            (parseFloat(anchorStyle.paddingInlineStart || "0") || 0)
        )
      );
    }
    toggle.style.setProperty("--ytt-shorts-toggle-inset-start", `${inset}px`);
  }

  function syncShortsControlLabel() {
    const { showTranslation } = shortsView;
    setControlLabel(
      shortsControls.toggle,
      showTranslation
        ? uiText("common.action.showOriginal", "Show original")
        : uiText("common.action.showTranslation", "Show translation")
    );
  }

  function renderShortsControls(panel) {
    const hasTranslation = Boolean(
      shortsView && (shortsView.title.translation || shortsView.body.translation)
    );
    if (!panel || !hasTranslation) {
      shortsControls?.toggle.remove();
      shortsControls = null;
      return;
    }
    const anchor = shortsToggleAnchor(panel);
    if (!anchor?.parentElement) {
      shortsControls?.toggle.remove();
      shortsControls = null;
      return;
    }
    if (!shortsControls || shortsControls.panel !== panel) {
      shortsControls?.toggle.remove();
      const toggle = makeButton(
        "ytt-video-title-original-toggle ytt-shorts-description-toggle",
        () => {
          if (shortsView && (shortsView.title.translation || shortsView.body.translation)) {
            shortsView.showTranslation = !shortsView.showTranslation;
            renderShorts(shortsView, locateShortsElements());
          }
        }
      );
      toggle.hidden = false;
      shortsControls = { panel, anchor, toggle };
    }
    for (const extra of panel.querySelectorAll(".ytt-shorts-description-toggle")) {
      if (extra !== shortsControls.toggle) {
        extra.remove();
      }
    }
    if (anchor.nextElementSibling !== shortsControls.toggle) {
      anchor.after(shortsControls.toggle);
      shortsControls.anchor = anchor;
    }
    syncShortsControlLabel();
    shortsControls.toggle.hidden = false;
    syncShortsToggleLayout(anchor, shortsControls.toggle);
  }

  function renderShorts(current, elements) {
    const active = new Set();
    if (current?.showTranslation) {
      if (current.title.translation) {
        if (elements.bottomTitleEl) {
          applyShortsTitleText(elements.bottomTitleEl, current.title.translation, active);
        }
        if (elements.panelTitleEl) {
          applyShortsTitleText(elements.panelTitleEl, current.title.translation, active);
        }
      }
      const bodyTranslations =
        current.body.reuseTitle && current.title.translation
          ? [current.title.translation]
          : current.body.translation;
      if (bodyTranslations) {
        const bodyData = { ...current.body, translations: bodyTranslations };
        if (elements.panelBodyEl && current.body.bodyEl === elements.panelBodyEl) {
          applyEntries(
            current.body.entries,
            bodyData,
            active,
            current.body.text.length,
            shortsEdits
          );
        }
        // 长简介折叠态：按与完整正文对齐的前缀将完整译文渲染到可见 #formatted-snippet-text，保留原生「更多」与截断范围。
        const snippetTarget =
          elements.panelSnippetEl ||
          (elements.panelBodyEl && current.body.bodyEl !== elements.panelBodyEl
            ? elements.panelBodyEl
            : null);
        if (snippetTarget && !current.body.isPartial) {
          const preview = snapshot(snippetTarget);
          let prefix = 0;
          while (
            prefix < preview.text.length &&
            preview.text[prefix] === current.body.text[prefix]
          ) {
            prefix++;
          }
          if (prefix) {
            applyEntries(preview.entries, bodyData, active, prefix, shortsEdits);
          }
        }
      }
    }
    restoreShortsEdits(active);
    renderShortsControls(elements.panel);
  }

  function resetShorts() {
    shortsGeneration++;
    shortsIntent = null;
    if (shortsView?.body?.job?.requestId) {
      send({
        type: codes.CANCEL_TRANSLATION_REQUEST,
        requestId: shortsView.body.job.requestId,
        sessionId
      });
    }
    shortsView = null;
    restoreShortsEdits();
    shortsControls?.toggle.remove();
    shortsControls = null;
  }

  function shortsViewStillCurrent(current, job) {
    return (
      !navigating &&
      !suspended &&
      shortsView === current &&
      job.generation === shortsGeneration &&
      job.settings === settings &&
      settings?.enabled &&
      shortsRoute() === current.videoId
    );
  }

  async function translateShortsTitle(current, lookup, includeErrorCode) {
    const text = current.title.text;
    if (!text || text.length > 500) {
      return;
    }
    const job = { generation: shortsGeneration, settings, lookup };
    current.title.job = job;
    try {
      const result = await send({
        type: lookup ? codes.LOOKUP_VIDEO_TITLES : codes.TRANSLATE_VIDEO_TITLES,
        modelId: settings.modelId,
        targetLanguage: settings.targetLanguage,
        itemsToTranslate: [{ id: "title-0", text, videoId: current.videoId }]
      });
      if (!shortsViewStillCurrent(current, job) || current.title.text !== text) {
        return;
      }
      const item = (result?.data?.translations || []).find(({ id }) => id === "title-0");
      if (result?.ok && item?.translatedText && item.translatedText !== text) {
        current.title.translation = item.translatedText;
        current.title.unchanged = false;
        renderShorts(current, locateShortsElements());
        return "done";
      }
      if (!lookup && result?.ok && (result.unchangedIds || []).includes("title-0")) {
        current.title.unchanged = true;
        return "unchanged";
      }
      if (!lookup) {
        return localErrorOutcome(result?.code, includeErrorCode) || "error";
      }
    } finally {
      if (current.title.job === job) {
        current.title.job = null;
      }
    }
  }

  async function translateShortsBody(current, lookup, includeErrorCode) {
    const { source, parts, isPartial } = current.body;
    if (!source || !parts.length) {
      return;
    }
    const job = {
      generation: shortsGeneration,
      settings,
      lookup,
      requestId: lookup ? null : crypto.randomUUID()
    };
    current.body.job = job;
    try {
      const result = await send({
        type: lookup ? codes.LOOKUP_VIDEO_DESCRIPTION : codes.TRANSLATE_VIDEO_DESCRIPTION,
        videoId: current.videoId,
        source,
        parts,
        modelId: settings.modelId,
        targetLanguage: settings.targetLanguage,
        ...(isPartial ? { preview: true } : {}),
        ...(lookup ? {} : { requestId: job.requestId })
      });
      if (!shortsViewStillCurrent(current, job) || current.body.source !== source) {
        return;
      }
      if (
        result?.ok &&
        Array.isArray(result.translations) &&
        result.translations.length === parts.length &&
        result.translations.every((text) => typeof text === "string" && Boolean(text.trim()))
      ) {
        current.body.translation = result.translations;
        renderShorts(current, locateShortsElements());
        return "done";
      }
      if (!lookup) {
        return localErrorOutcome(result?.code, includeErrorCode) || "error";
      }
    } finally {
      if (current.body.job === job) {
        current.body.job = null;
      }
    }
  }

  function reconcileShorts(lookup = true) {
    const videoId = !navigating && !suspended && shortsRoute();
    if (!videoId) {
      if (shortsView || shortsIntent || shortsControls || shortsEdits.size) {
        resetShorts();
      }
      return null;
    }
    if (shortsView && shortsView.videoId !== videoId) {
      resetShorts();
    }
    const elements = locateShortsElements();
    if (!settings?.enabled) {
      if (shortsView || shortsIntent || shortsControls || shortsEdits.size) {
        resetShorts();
      }
      return elements;
    }
    if (!shortsView) {
      shortsView = {
        videoId,
        generation: shortsGeneration,
        settings,
        showTranslation: true,
        title: { text: "", translation: null, lookedUp: false, unchanged: false, job: null },
        body: {
          source: "",
          text: "",
          entries: [],
          parts: [],
          tokens: [],
          bodyEl: null,
          translation: null,
          lookedUp: false,
          job: null
        }
      };
    }

    const { completeText } = resolveShortsTitle(elements.bottomTitleEl, elements.panelTitleEl);
    if (completeText && completeText !== shortsView.title.text) {
      shortsView.title = {
        text: completeText,
        translation: null,
        lookedUp: false,
        unchanged: false,
        job: null
      };
    }

    if (elements.panelTitleEl) {
      const titleSnap = snapshot(elements.panelTitleEl);
      priorShortsPanel = {
        videoId,
        titleEl: elements.panelTitleEl,
        titleText: normalizeSpaces(titleSnap.text),
        nodes: new WeakSet(titleSnap.entries.map(({ node }) => node))
      };
    }

    if (elements.panelBodyEl) {
      const snap = snapshot(elements.panelBodyEl);
      const isPartial = Boolean(elements.panelBodyPartial);
      // 若内存已持有同一视频的完整正文译文，且收起后仅剩与之对齐的前缀 snippet，则保留完整译文并在渲染时按前缀映射，避免重复请求。
      const keepCompleteForCollapsed = Boolean(
        isPartial &&
        !shortsView.body.isPartial &&
        shortsView.body.translation &&
        shortsView.body.text &&
        snap.text &&
        shortsView.body.text.startsWith(snap.text.replace(shortsEllipsis, "").trimEnd())
      );
      if (!keepCompleteForCollapsed) {
        const planned = plan(snap);
        // 作者正文唯一可译片段与标题完全一致时，直接复用标题译文（保留换行与话题链接），避免重复请求模型且不混淆缓存类型。
        const reuseTitle = Boolean(
          !isPartial &&
          planned.parts.length === 1 &&
          shortsView.title.text &&
          normalizeSpaces(planned.parts[0]) === shortsView.title.text
        );
        if (
          snap.source !== shortsView.body.source ||
          shortsView.body.reuseTitle !== reuseTitle ||
          Boolean(shortsView.body.isPartial) !== isPartial
        ) {
          if (shortsView.body.job?.requestId) {
            send({
              type: codes.CANCEL_TRANSLATION_REQUEST,
              requestId: shortsView.body.job.requestId,
              sessionId
            });
          }
          shortsView.body = {
            ...snap,
            ...planned,
            bodyEl: elements.panelBodyEl,
            isPartial,
            reuseTitle,
            translation: null,
            lookedUp: false,
            job: null
          };
        } else {
          shortsView.body.bodyEl = elements.panelBodyEl;
          shortsView.body.entries = snap.entries;
        }
      }
    } else if (shortsView.body.bodyEl) {
      shortsView.body.bodyEl = null;
    }

    const intentActive = hasActiveShortsIntent(videoId);
    if (shortsView.title.text && !shortsView.title.translation && !shortsView.title.unchanged) {
      if (intentActive && (!shortsView.title.job || shortsView.title.job.lookup)) {
        shortsView.title.lookedUp = true;
        void translateShortsTitle(shortsView, false);
      } else if (lookup && !shortsView.title.lookedUp && !shortsView.title.job) {
        shortsView.title.lookedUp = true;
        void translateShortsTitle(shortsView, true);
      }
    }
    if (
      shortsView.body.bodyEl &&
      !shortsView.body.reuseTitle &&
      shortsView.body.parts.length &&
      !shortsView.body.translation
    ) {
      if (intentActive && (!shortsView.body.job || shortsView.body.job.lookup)) {
        shortsView.body.lookedUp = true;
        void translateShortsBody(shortsView, false);
      } else if (lookup && !shortsView.body.lookedUp && !shortsView.body.job) {
        shortsView.body.lookedUp = true;
        void translateShortsBody(shortsView, true);
      }
    }

    renderShorts(shortsView, elements);
    return elements;
  }

  async function translateShortsLoaded(includeErrorCode) {
    const videoId = !navigating && !suspended && shortsRoute();
    if (!videoId) {
      return;
    }
    if (!settings) {
      await readSettings();
    }
    if (!settings?.enabled || videoId !== shortsRoute() || navigating || suspended) {
      return;
    }
    const elements = reconcileShorts(false);
    if (!elements || (!elements.bottomTitleEl && !elements.panelTitleEl && !elements.panelBodyEl)) {
      return;
    }
    const current = shortsView;
    if (!current || current.videoId !== videoId) {
      return;
    }
    const { truncatedOnly } = resolveShortsTitle(elements.bottomTitleEl, elements.panelTitleEl);
    // 保留本轮有效翻译意图（绑定当前 videoId、generation 与 settings），用户随后展开说明面板时自动补齐未翻译的正文或完整标题。
    shortsIntent = { videoId, generation: shortsGeneration, settings };

    const tasks = [];
    if (current.title.text && !current.title.translation && !current.title.unchanged) {
      current.title.lookedUp = true;
      tasks.push(translateShortsTitle(current, false, includeErrorCode));
    }
    if (
      current.body.bodyEl &&
      !current.body.reuseTitle &&
      current.body.parts.length &&
      !current.body.translation
    ) {
      current.body.lookedUp = true;
      tasks.push(translateShortsBody(current, false, includeErrorCode));
    }
    if (!tasks.length) {
      if (truncatedOnly && !elements.panel) {
        return "waiting";
      }
      if (current.title.translation || current.body.translation) {
        current.showTranslation = true;
        renderShorts(current, locateShortsElements());
        return "existing";
      }
      if (current.title.unchanged) {
        return "unchanged";
      }
      return;
    }
    const outcomes = await Promise.all(tasks);
    if (videoId !== shortsRoute() || current !== shortsView) {
      return;
    }
    if (outcomes.includes("done")) {
      return "done";
    }
    const error = outcomes.find((item) => item && item !== "unchanged");
    if (error) {
      return error;
    }
    if (truncatedOnly && !elements.panel) {
      return "waiting";
    }
    return outcomes.includes("unchanged") ? "unchanged" : "done";
  }

  function noWatchTranslation(current) {
    return current.text.trim() ? "unchanged" : "no-candidate";
  }

  async function translateLoaded(click, onSettled, { includeErrorCode = false } = {}) {
    if (shortsRoute()) {
      return translateShortsLoaded(includeErrorCode);
    }
    const videoId = !navigating && !suspended && route();
    if (!videoId) {
      return;
    }
    if (!settings) {
      await readSettings();
    }
    if (!settings?.enabled || videoId !== route() || navigating || suspended) {
      return;
    }
    const visit = watchVisitFor(videoId);
    if (visit.source?.origin !== "player-response") {
      await probeWatchSource(videoId, true);
    }
    const stillVisiting = () =>
      watchVisit === visit && settings?.enabled && videoId === route() && !navigating && !suspended;
    if (!stillVisiting()) {
      return;
    }
    const intent = { videoId, click, onSettled, includeErrorCode };
    reconcile(true);
    // A click can arrive while an existing full result is being read from disk.
    for (let attempt = 0; attempt < 2 && stillVisiting() && view?.job?.lookup; attempt++) {
      await view.job.reply;
      if (stillVisiting()) {
        reconcile(true);
      }
    }
    if (!stillVisiting()) {
      return;
    }
    if (view) {
      if (view.translations) {
        return watchTranslationOutcome(view, "existing");
      }
      if (!view.parts.length) {
        return noWatchTranslation(view);
      }
      setWaiting(intent, "click-full");
      if (view.job) {
        return "waiting";
      }
      view.lookedUp = true;
      return translate(view, false, click);
    }
    if (previewView) {
      setWaiting(intent, "click-preview");
      if (previewView.translations || !previewView.parts.length || previewView.job?.requestId) {
        return "waiting";
      }
      previewView.attempted = true;
      previewView.lookedUp = true;
      const outcome = await translate(previewView, false, click);
      return outcome || "waiting";
    }
    if (locate(videoId)) {
      setWaiting(intent, "click-wait-for-readable-source");
      return "waiting";
    }
    return "no-candidate";
  }

  function schedule() {
    if (!suspended && timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined;
        reconcile();
        reconcileShorts();
        void reconcileSearchPreviews();
        reconcilePlaylistDescriptions();
      }, 0);
    }
  }

  function matchesOriginalEdit(node) {
    return watchOriginals.get(node)?.original === node.data;
  }

  const observer = new MutationObserver((records) => {
    if (
      playlistRoute() &&
      records.some(({ target, type, addedNodes, removedNodes }) => {
        if (type === "characterData" && target.data === playlistEdits.get(target)?.value) {
          return false;
        }
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        if (element?.closest(".ytt-video-title-original-toggle")) {
          return false;
        }
        return (
          element?.closest(playlistRelevant) ||
          [...addedNodes, ...removedNodes].some(
            (node) => node.matches?.(playlistRelevant) || node.querySelector?.(playlistRelevant)
          )
        );
      })
    ) {
      reconcilePlaylistDescriptions();
    }
    diagnostics?.changed(records, observed, matchesOriginalEdit);
    const selfWrites = new Set();
    for (const { target, type } of records) {
      if (type === "characterData" && watchWriteOrigins.has(target)) {
        if (target.data === watchWriteOrigins.get(target)) {
          selfWrites.add(target);
        }
        watchWriteOrigins.delete(target);
      }
    }
    if (
      (controls && !controls.actions.isConnected) ||
      (shortsControls && !shortsControls.toggle.isConnected) ||
      records.some(({ target, type, addedNodes }) => {
        const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        if (el?.closest(searchOwned) || el?.closest(shortsOwned)) {
          return false;
        }
        if (shortsRoute()) {
          if (type === "characterData" && target.data === shortsEdits.get(target)?.value) {
            return false;
          }
          return true;
        }
        if (searchRoute()) {
          if (type === "characterData" && target.data === searchEdits.get(target)?.value) {
            return false;
          }
          return (
            el?.closest("ytd-search") ||
            [...addedNodes].some(
              (node) =>
                node.nodeType === Node.ELEMENT_NODE &&
                (node.matches("ytd-search, yt-lockup-view-model, ytd-video-renderer") ||
                  node.querySelector("yt-lockup-view-model, ytd-video-renderer"))
            )
          );
        }
        if (type === "characterData") {
          return (
            !selfWrites.has(target) &&
            target.data !== edits.get(target)?.value &&
            !target.parentElement?.closest(".ytt-description-actions")
          );
        }
        if (type === "attributes") {
          return (
            target.matches("ytd-watch-flexy") ||
            (observed && target.contains(observed)) ||
            (observed?.contains(target) && !target.closest(".ytt-description-actions"))
          );
        }
        return (
          (observed && !observed.isConnected) ||
          (observed?.contains(target) && !target.closest(".ytt-description-actions")) ||
          [...addedNodes].some(
            (node) =>
              node.nodeType === Node.ELEMENT_NODE &&
              (node.matches(expanderSelector) || node.querySelector(expanderSelector))
          )
        );
      })
    ) {
      const watchId = !shortsRoute() && !searchRoute() && !navigating && !suspended && route();
      if (
        watchId &&
        (view?.translations ||
          previewView?.translations ||
          waitingFor?.videoId === watchId ||
          (settings?.enabled && observed && expanded(observed)))
      ) {
        // 已有译文、处于主动续译意图或展开查缓存时在微任务内同步处理，避免绘制出原文中间帧。
        reconcile(true);
      } else {
        schedule();
      }
    }
  });
  let observed;
  let observing = false;
  let observingShorts = false;
  let observingPlaylists = false;

  function watchExpander(expander) {
    const isSearch = Boolean(searchRoute());
    const isShorts = Boolean(shortsRoute());
    const isPlaylist = Boolean(playlistRoute());
    const shouldObserve =
      !suspended && !navigating && (Boolean(route()) || isSearch || isShorts || isPlaylist);
    if (
      observed === expander &&
      observing === shouldObserve &&
      observingShorts === isShorts &&
      observingPlaylists === isPlaylist
    ) {
      return;
    }
    observed = expander;
    observing = shouldObserve;
    observingShorts = isShorts;
    observingPlaylists = isPlaylist;
    observer.disconnect();
    if (shouldObserve) {
      observer.observe(document, {
        subtree: true,
        childList: true,
        ...(isShorts || isPlaylist ? { characterData: true } : {}),
        attributes: true,
        attributeFilter: [
          "video-id",
          "hidden",
          "page-subtype",
          "is-active",
          "visibility",
          ...(isPlaylist ? ["href", "aria-hidden", "inert", "is-empty", "open", "opened"] : [])
        ]
      });
      if (expander) {
        observer.observe(expander, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: [
            "class",
            "hidden",
            "is-expanded",
            "aria-expanded",
            "aria-hidden",
            "aria-label",
            "inert",
            "href",
            "force-new-state",
            "alt",
            "style"
          ]
        });
      }
    }
  }

  function reset(reason) {
    setWaiting(null, reason);
    lastComplete = null;
    watchDisplay = null;
    clearWatchVisit();
    cancel(reason);
    diagnostics?.finish(reason);
    resetShorts();
    clearSearchPreviews();
    clearPlaylistDescriptions();
    renderControls(null);
  }

  function enter() {
    navigating = false;
    if ((route() || searchRoute() || shortsRoute() || playlistRoute()) && !settings) {
      readSettings();
    }
    schedule();
  }

  window.addEventListener("yt-navigate-start", () => {
    navigating = true;
    reset("navigate-start");
  });
  window.addEventListener("yt-navigate-finish", enter);
  window.addEventListener("yt-page-data-updated", onWatchPlayerData);
  window.addEventListener("yt-player-updated", onWatchPlayerData);
  window.addEventListener("loadedmetadata", onWatchPlayerData, true);
  window.addEventListener("popstate", () => {
    reset("popstate");
    enter();
  });
  window.navigation?.addEventListener("currententrychange", ({ from }) => {
    const before = from.url && YTT.Utils.youtubeShortsId(new URL(from.url));
    const after = shortsRoute();
    if ((before || after) && before !== after) {
      resetShorts();
      enter();
    }
  });
  window.addEventListener("pagehide", () => {
    suspended = true;
    uiLanguageRevision++;
    clearTimeout(timer);
    timer = undefined;
    settings = null;
    settingsRead = null;
    priorShortsPanel = null;
    reset("pagehide");
    watchExpander(null);
  });
  window.addEventListener("pageshow", (event) => {
    suspended = false;
    if (event.persisted) {
      refreshUiLanguage();
    }
    watchExpander(null);
    enter();
  });
  window.addEventListener("resize", () => {
    if (!suspended && controls) {
      syncWatchControlsLayout(controls);
    }
    if (playlistRoute()) {
      schedule();
    }
  });

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || suspended) {
      return;
    }
    if (message?.type === codes.VIDEO_DESCRIPTION_SETTINGS_CHANGED) {
      settings = null;
      settingsRead = null;
      setWaiting(null, "settings-changed");
      watchDisplay = null;
      cancel("settings-changed");
      resetShorts();
      clearSearchPreviews();
      clearPlaylistDescriptions();
      if (!navigating && (route() || searchRoute() || shortsRoute() || playlistRoute())) {
        readSettings();
      }
      schedule();
    } else if (message?.type === codes.VIDEO_TITLE_SETTINGS_CHANGED) {
      if (searchRoute()) {
        void refreshSearchTitleSettings();
      }
    } else if (message?.type === codes.SETTINGS_UPDATED) {
      refreshUiLanguage();
    } else if (message?.type === codes.TRANSLATION_CACHE_CHANGED) {
      setWaiting(null, "cache-changed");
      cancel("cache-changed");
      resetShorts();
      clearSearchPreviews();
      clearPlaylistDescriptions();
      schedule();
    }
  });

  watchExpander(null);
  refreshUiLanguage();
  enter();
  YTT.VideoDescriptionTranslation = Object.freeze({
    translateLoaded,
    translateSearchPreviews,
    translatePlaylistDescriptions,
    beginDiagnosticClick,
    recordDiagnosticFeedback
  });
})();
