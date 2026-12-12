(function () {
  "use strict";

  const { Messages, Utils, UILanguage } = YTT;
  const sessionId = YTT.Constants.CHANNEL_NAME_TRANSLATION_SESSION_ID;
  const browseSelector = 'ytd-browse[page-subtype="channels"]';
  const headerSelector = "yt-page-header-view-model";
  const titleSelector = ".ytPageHeaderViewModelTitle > h1";
  const titleGap = 12;
  const owned = ".ytt-channel-name-button, .ytt-channel-name-status";
  const searchOwned = ".ytt-search-card-toggle";
  const searchAdContainer =
    "ytd-ad-slot-renderer, ytd-promoted-video-renderer, ytd-search-pyv-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer, video-display-compact-buttoned-layout-view-model";
  const searchViews = new Map();
  const searchChecked = new WeakMap();
  const searchRequests = new Set();
  let searchRouteKey = "";
  let searchRevision = 0;
  let view;
  let frame;
  let awaitingNavigation = false;
  let suspended = false;
  let locale = "zh-CN";
  let localeRevision = 0;
  let requestedLocale = false;

  function currentRoute() {
    return Utils.channelNameRoute(new URL(location.href));
  }

  function currentSearchRoute() {
    const route = Utils.videoTitleRoute(new URL(location.href));
    return route?.pageType === "search" ? route : null;
  }

  function extractChannelIdFromElement(owner, linkUrl) {
    if (linkUrl) {
      const parsed = Utils.channelNameRoute(linkUrl);
      if (parsed?.channelId && Utils.isChannelId(parsed.channelId)) {
        return parsed.channelId;
      }
    }
    const host = owner.querySelector("[class*='content-id-UC']");
    if (host) {
      const match = host.className.match(/\bcontent-id-(UC[A-Za-z0-9_-]{22})\b/);
      if (match && Utils.isChannelId(match[1])) {
        return match[1];
      }
    }
    for (const anchor of owner.querySelectorAll("a[href*='/channel/UC']")) {
      const match = anchor.getAttribute("href")?.match(/\/channel\/(UC[A-Za-z0-9_-]{22})\b/);
      if (match && Utils.isChannelId(match[1])) {
        return match[1];
      }
    }
    return "";
  }

  function searchChannelTextNodes(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (
        node.data.trim() &&
        !node.parentElement?.closest(
          "[hidden], [aria-hidden='true'], button, svg, yt-icon, badge-shape, ytd-badge-supported-renderer"
        )
      ) {
        nodes.push(node);
      }
    }
    return nodes;
  }

  function searchChannelText(element, edits) {
    return searchChannelTextNodes(element)
      .map((node) => {
        const edit = edits?.get(node);
        return edit && node.data === edit.replacement ? edit.original : node.data;
      })
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  }

  function locateSearchChannels() {
    const search = currentSearchRoute();
    if (!search || awaitingNavigation || suspended) {
      return [];
    }
    const roots = document.querySelectorAll("ytd-search[page-subtype='search'], ytd-search");
    const items = [];
    const seen = new Set();

    function addCandidate(owner, heading, linkUrl) {
      if (
        !owner ||
        !heading ||
        seen.has(owner) ||
        owner.closest(searchAdContainer) ||
        owner.querySelector("feed-ad-metadata-view-model, ad-badge-view-model, badge-shape.ytBadgeShapeAd") ||
        heading.closest("[hidden], [aria-hidden='true'], [inert]") ||
        !heading.checkVisibility({ visibilityProperty: true })
      ) {
        return;
      }
      const existing = searchViews.get(heading);
      const source = searchChannelText(heading, existing?.edits);
      if (!source || source.length > 512) {
        return;
      }
      seen.add(owner);
      items.push({
        owner,
        heading,
        source,
        channelId: extractChannelIdFromElement(owner, linkUrl),
        routeKey: search.key
      });
    }

    for (const root of roots) {
      // 1. 顶部艺人聚合区（yt-official-card-view-model）
      for (const card of root.querySelectorAll("yt-official-card-view-model")) {
        const heading = card.querySelector(
          "yt-page-header-view-model .ytPageHeaderViewModelTitle > h1"
        );
        const link = card.querySelector("a[href^='/@'], a[href*='/channel/']");
        addCandidate(card, heading, link ? URL.parse(link.getAttribute("href"), location.href) : null);
      }
      // 2. 新版顶部频道卡片（yt-lockup-view-model，排除艺人聚合横向视频栏）
      for (const lockup of root.querySelectorAll("yt-lockup-view-model")) {
        if (lockup.closest("yt-official-card-view-model")) {
          continue;
        }
        const titleLink = lockup.querySelector(
          "yt-lockup-metadata-view-model h3 a.ytLockupMetadataViewModelTitle[href], yt-lockup-metadata-view-model h3 a.yt-lockup-metadata-view-model__title[href]"
        );
        if (!titleLink) {
          continue;
        }
        const url = URL.parse(titleLink.getAttribute("href"), location.href);
        const parsed = Utils.channelNameRoute(url);
        if (parsed && !parsed.tab) {
          addCandidate(lockup, titleLink, url);
        }
      }
      // 3. 旧版频道卡片（ytd-channel-renderer）
      for (const card of root.querySelectorAll("ytd-channel-renderer")) {
        const title = card.querySelector("#channel-title #text, #channel-title yt-formatted-string, #channel-title");
        const link = card.querySelector("a#main-link[href]");
        addCandidate(card, title, link ? URL.parse(link.getAttribute("href"), location.href) : null);
      }
    }
    return items;
  }

  function restoreSearchEdits(entry) {
    for (const [node, { original, replacement }] of entry.edits || []) {
      if (entry.heading.contains(node) && node.data === replacement) {
        node.data = original;
      }
    }
    entry.edits = null;
  }

  function discardSearchEntry(entry) {
    restoreSearchEdits(entry);
    searchViews.delete(entry.heading);
    YTT.SearchCardToggle?.unregister(entry.owner, "channel-name");
  }

  function clearSearch() {
    searchRevision++;
    for (const requestId of [...searchRequests]) {
      searchRequests.delete(requestId);
      void send({ type: Messages.CANCEL_TRANSLATION_REQUEST, sessionId, requestId });
    }
    for (const entry of [...searchViews.values()]) {
      discardSearchEntry(entry);
    }
  }

  function renderSearchEntry(entry) {
    restoreSearchEdits(entry);
    if (!entry.translation || entry.translation === entry.source || !entry.heading.isConnected) {
      return false;
    }
    if (entry.showOriginal) {
      return true;
    }
    const nodes = searchChannelTextNodes(entry.heading);
    if (!nodes.length) {
      return false;
    }
    const edits = new Map();
    nodes.forEach((node, idx) => {
      const replacement = idx === 0 ? entry.translation : "";
      edits.set(node, { original: node.data, replacement });
      node.data = replacement;
    });
    entry.edits = edits;
    const applied =
      edits.size > 0 &&
      entry.heading.checkVisibility({ visibilityProperty: true }) &&
      [...edits].every(([node, edit]) => entry.heading.contains(node) && node.data === edit.replacement);
    if (!applied) {
      restoreSearchEdits(entry);
      return false;
    }
    return true;
  }

  function mountSearchEntry(candidate, translation) {
    if (!translation || translation === candidate.source) {
      return false;
    }
    const existing = searchViews.get(candidate.heading);
    if (existing) {
      discardSearchEntry(existing);
    }
    const entry = {
      ...candidate,
      translation,
      showOriginal: YTT.SearchCardToggle?.getShowOriginal(candidate.owner) ?? false,
      edits: null
    };
    searchViews.set(candidate.heading, entry);
    if (!renderSearchEntry(entry)) {
      discardSearchEntry(entry);
      return false;
    }
    YTT.SearchCardToggle?.register(candidate.owner, "channel-name", {
      apply(showOriginal) {
        if (searchViews.get(entry.heading) !== entry) {
          return;
        }
        entry.showOriginal = showOriginal;
        renderSearchEntry(entry);
      }
    });
    return true;
  }

  async function reconcileSearch() {
    const search = currentSearchRoute();
    if (!search || awaitingNavigation || suspended) {
      if (searchViews.size || searchRequests.size) {
        clearSearch();
      }
      searchRouteKey = "";
      return;
    }
    if (searchRouteKey !== search.key) {
      clearSearch();
      searchRouteKey = search.key;
    }
    const revision = searchRevision;
    const candidates = locateSearchChannels();
    const activeHeadings = new Set(candidates.map(({ heading }) => heading));
    for (const [heading, entry] of [...searchViews]) {
      if (!activeHeadings.has(heading) || !heading.isConnected) {
        discardSearchEntry(entry);
      }
    }
    for (const candidate of candidates) {
      if (!candidate.channelId || searchViews.has(candidate.heading)) {
        continue;
      }
      const checkKey = `${candidate.routeKey}|${candidate.channelId}|${candidate.source}`;
      if (searchChecked.get(candidate.heading) === checkKey) {
        continue;
      }
      searchChecked.set(candidate.heading, checkKey);
      const response = await send({
        type: Messages.TRANSLATE_CHANNEL_NAME,
        routeKey: candidate.routeKey,
        channelId: candidate.channelId,
        sourceName: candidate.source,
        lookupOnly: true
      });
      if (
        revision !== searchRevision ||
        currentSearchRoute()?.key !== candidate.routeKey ||
        !candidate.heading.isConnected ||
        searchViews.has(candidate.heading)
      ) {
        continue;
      }
      if (response?.ok && typeof response.translation === "string" && response.translation.trim()) {
        const translated = response.translation.trim();
        if (translated !== candidate.source) {
          mountSearchEntry(candidate, translated);
        }
      }
    }
  }

  async function translateSearchLoaded({ includeErrorCode = false } = {}) {
    const search = currentSearchRoute();
    if (!search || awaitingNavigation || suspended) {
      return undefined;
    }
    if (searchRouteKey !== search.key) {
      clearSearch();
      searchRouteKey = search.key;
    }
    const revision = searchRevision;
    const candidates = locateSearchChannels().filter((c) => !searchViews.has(c.heading));
    if (!candidates.length) {
      return { applied: 0, failed: 0 };
    }
    const summary = { applied: 0, failed: 0 };
    for (const candidate of candidates) {
      if (revision !== searchRevision || currentSearchRoute()?.key !== search.key) {
        return undefined;
      }
      const requestId = crypto.randomUUID();
      searchRequests.add(requestId);
      let response;
      try {
        response = await send({
          type: Messages.TRANSLATE_CHANNEL_NAME,
          routeKey: candidate.routeKey,
          channelId: candidate.channelId,
          sourceName: candidate.source,
          requestId
        });
      } finally {
        searchRequests.delete(requestId);
      }
      if (
        revision !== searchRevision ||
        currentSearchRoute()?.key !== candidate.routeKey ||
        !candidate.heading.isConnected
      ) {
        return undefined;
      }
      if (response?.ok && typeof response.translation === "string" && response.translation.trim()) {
        const translated = response.translation.trim();
        if (translated !== candidate.source && mountSearchEntry(candidate, translated)) {
          summary.applied++;
        }
      } else {
        const localError = Utils.localTranslationError(response?.code, locale);
        if (localError) {
          summary.error = localError;
          if (includeErrorCode) {
            summary.errorCode = response.code;
          }
        }
        summary.failed++;
      }
    }
    return summary;
  }

  function nativeRoute(path) {
    return typeof path === "string"
      ? Utils.channelNameRoute(URL.parse(path, location.origin))
      : null;
  }

  function matchesBase(left, right) {
    return (
      left === right ||
      (left?.startsWith("/@") &&
        right.startsWith("/@") &&
        left.toLowerCase() === right.toLowerCase())
    );
  }

  function readIdentity(browse) {
    let payload;
    function receive(event) {
      if (
        event.target === browse &&
        typeof event.detail === "string" &&
        event.detail.length <= 4096
      ) {
        try {
          payload = JSON.parse(event.detail);
        } catch {
          // 页面数据可能尚未可用。
        }
      }
    }
    browse.addEventListener("ytt-channel-identity-response", receive);
    try {
      browse.dispatchEvent(new CustomEvent("ytt-channel-identity-request", { bubbles: true }));
    } finally {
      browse.removeEventListener("ytt-channel-identity-response", receive);
    }
    return payload;
  }

  function locate(route) {
    if (!route || awaitingNavigation || suspended) {
      return null;
    }
    for (const browse of document.querySelectorAll(browseSelector)) {
      const heading = browse.querySelector(`${headerSelector} ${titleSelector}`);
      if (
        !heading ||
        heading.closest("[hidden]") ||
        !heading.checkVisibility({ visibilityProperty: true })
      ) {
        continue;
      }
      const identity = readIdentity(browse);
      const source = heading.textContent.trim();
      const selected = nativeRoute(identity?.path);
      const base = nativeRoute(identity?.base);
      if (
        !source ||
        typeof identity?.name !== "string" ||
        source !== identity.name.trim() ||
        !selected ||
        (route.tab && (selected.tab || "featured") !== route.tab)
      ) {
        continue;
      }
      const ids = [identity.browseId, identity.externalId].filter(Utils.isChannelId);
      if (ids.length === 2 && ids[0] !== ids[1]) {
        continue;
      }
      const channelId = ids[0] || "";
      if (
        route.channelId
          ? route.channelId === channelId
          : matchesBase(selected.base, route.base) || matchesBase(base?.base, route.base)
      ) {
        return { heading, key: route.key, source, channelId };
      }
    }
    return null;
  }

  function matches(current, next) {
    return Boolean(
      current &&
      next &&
      current.heading === next.heading &&
      current.key === next.key &&
      current.channelId === next.channelId &&
      current.source === next.source
    );
  }

  async function send(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      return null;
    }
  }

  function cancel(current) {
    const requestId = current.requestId;
    current.requestId = null;
    if (requestId) {
      void send({ type: Messages.CANCEL_TRANSLATION_REQUEST, sessionId, requestId });
    }
  }

  function clear() {
    if (!view) {
      return;
    }
    cancel(view);
    resize.disconnect();
    view.button.remove();
    view.status.remove();
    view = null;
  }

  function position(current) {
    const { heading, button } = current;
    const nativeTitle = heading.parentElement;
    if (!nativeTitle) {
      return;
    }
    const text = heading.getBoundingClientRect();
    const title = nativeTitle.getBoundingClientRect();
    const style = getComputedStyle(heading);
    const lineHeight =
      parseFloat(getComputedStyle(nativeTitle).lineHeight) || parseFloat(style.fontSize) * 1.35;
    // 保留原生标题独立的两行截断。列内余量不足时，按钮在下一行自然换行。
    const rtl = style.direction === "rtl";
    const room = rtl ? text.left - title.left : title.right - text.right;
    const fits = title.height <= lineHeight + 1 && room >= button.offsetWidth + titleGap;
    button.toggleAttribute("data-ytt-inline", fits);
    button.style.removeProperty("translate");
    if (fits) {
      // 以按钮自身的静态位置为原点，适配原生页头的布局包含块。
      const box = button.getBoundingClientRect();
      const left = rtl ? text.left - box.width - titleGap : text.right + titleGap;
      const top = text.bottom - box.height;
      button.style.translate = `${left - box.left}px ${top - box.top}px`;
    }
  }

  function render(current) {
    const { button, status, requestId, expanded, translation, source, errorCode } = current;
    const text = (key, fallback) => UILanguage.textFor(locale, key) || fallback;
    const label = requestId
      ? text("common.status.translatingEllipsis", "Translating…")
      : expanded
        ? text("common.action.hideTranslation", "Hide translation")
        : text("channel.translateChannel", "Translate channel");
    if (button.textContent !== label) {
      button.textContent = label;
    }
    button.disabled = Boolean(requestId);
    if (button.getAttribute("aria-expanded") !== String(expanded)) {
      button.setAttribute("aria-expanded", String(expanded));
    }
    const message = expanded
      ? translation === source
        ? text("channel.theNameNeedsNoTranslation", "The name needs no translation")
        : translation
      : errorCode
        ? Utils.localTranslationError(errorCode, locale) ||
          (errorCode === Messages.EMPTY_API_KEY
            ? text("channel.setUpApiKeyFirst", "Set up an API key first")
            : text("common.error.translationFailedRetry", "Translation failed. Try again."))
        : "";
    if ((status.firstChild?.nodeValue || "") !== message || status.lang !== locale) {
      status.textContent = message;
      status.lang = locale;
      if (errorCode && !expanded) {
        YTT.LocalResourceActions?.link(status, errorCode, "page", locale);
      }
    }
    status.hidden = !status.textContent;
    position(current);
  }

  async function toggle(current, event) {
    if (!event.isTrusted || current !== view || current.requestId) {
      return;
    }
    if (!matches(current, locate(currentRoute()))) {
      reconcile();
      return;
    }
    if (current.translation) {
      current.expanded = !current.expanded;
      render(current);
      return;
    }
    const requestId = crypto.randomUUID();
    current.errorCode = "";
    current.requestId = requestId;
    render(current);
    const response = await send({
      type: Messages.TRANSLATE_CHANNEL_NAME,
      routeKey: current.key,
      channelId: current.channelId,
      sourceName: current.source,
      requestId
    });
    if (current !== view || current.requestId !== requestId) {
      return;
    }
    if (!matches(current, locate(currentRoute()))) {
      reconcile();
      return;
    }
    current.requestId = null;
    if (response?.ok && typeof response.translation === "string" && response.translation.trim()) {
      current.translation = response.translation.trim();
      current.expanded = true;
    } else {
      current.errorCode = response?.code || Messages.MESSAGE_PORT_CLOSED;
    }
    render(current);
  }

  function mount(next) {
    const title = next.heading.parentElement;
    const header = title.closest(headerSelector);
    for (const copy of header.querySelectorAll(owned)) {
      copy.remove();
    }
    const button = document.createElement("button");
    const status = document.createElement("div");
    button.type = "button";
    button.className = "ytt-channel-name-button";
    status.className = "ytt-channel-name-status";
    status.setAttribute("role", "status");
    status.dir = "auto";
    status.id = "ytt-channel-name-status";
    button.setAttribute("aria-controls", status.id);
    const current = { ...next, button, status, expanded: false };
    button.addEventListener("click", (event) => void toggle(current, event));
    title.after(button, status);
    view = current;
    resize.observe(title);
    render(current);
  }

  function reconcile() {
    const next = locate(currentRoute());
    if (matches(view, next) && view.button.isConnected && view.status.isConnected) {
      position(view);
      return;
    }
    clear();
    if (next) {
      mount(next);
    }
    void reconcileSearch();
  }

  function schedule() {
    if (frame === undefined) {
      frame = requestAnimationFrame(() => {
        frame = undefined;
        reconcile();
      });
    }
  }

  const resize = new ResizeObserver(schedule);
  const observer = new MutationObserver((records) => {
    if (
      records.some(({ type, target, addedNodes, removedNodes }) => {
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        return (
          !element?.closest(owned + ", " + searchOwned) &&
          ((view &&
            (!view.heading.isConnected || !view.button.isConnected || !view.status.isConnected)) ||
            (type === "attributes" && view && element?.contains(view.heading)) ||
            element?.closest(headerSelector + ", ytd-search") ||
            element?.matches(browseSelector + ", ytd-search") ||
            [...addedNodes, ...removedNodes].some(
              (node) =>
                node instanceof Element &&
                (node.matches(
                  `${browseSelector}, ${headerSelector}, ytd-search, yt-official-card-view-model, yt-lockup-view-model, ytd-channel-renderer`
                ) ||
                  node.querySelector(
                    `${browseSelector}, ${headerSelector}, ytd-search, yt-official-card-view-model, yt-lockup-view-model, ytd-channel-renderer`
                  ))
            ))
        );
      })
    ) {
      schedule();
    }
  });

  function stop() {
    observer.disconnect();
    document.fonts.removeEventListener("loadingdone", schedule);
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
    clear();
    clearSearch();
  }

  async function refreshLocale() {
    requestedLocale = true;
    const revision = ++localeRevision;
    const result = await send({ type: Messages.GET_RUNTIME_SETTINGS });
    if (!suspended && revision === localeRevision && result?.ok) {
      const nextLocale = result.settings.uiLanguage;
      const loaded = await UILanguage?.load?.(nextLocale);
      if (suspended || revision !== localeRevision) {
        return;
      }
      if (loaded === false && nextLocale !== "en") {
        await UILanguage.load("en");
      }
      if (suspended || revision !== localeRevision) {
        return;
      }
      locale = nextLocale;
      if (view) {
        render(view);
      }
    }
  }

  function enter() {
    awaitingNavigation = false;
    if (suspended || (!currentRoute() && !currentSearchRoute())) {
      stop();
      return;
    }
    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["hidden", "page-subtype"]
    });
    document.fonts.addEventListener("loadingdone", schedule);
    if (!requestedLocale) {
      void refreshLocale();
    }
    schedule();
  }

  window.addEventListener(
    "yt-navigate-start",
    () => {
      awaitingNavigation = true;
      stop();
    },
    true
  );
  for (const type of [
    "yt-navigate-finish",
    "yt-page-data-updated",
    "yt-navigate-error",
    "popstate"
  ]) {
    window.addEventListener(type, enter, true);
  }
  window.addEventListener("pagehide", () => {
    suspended = true;
    requestedLocale = false;
    localeRevision++;
    stop();
  });
  window.addEventListener("pageshow", () => {
    suspended = false;
    enter();
  });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id) {
      return;
    }
    if (message?.type === Messages.TRANSLATION_CACHE_CHANGED) {
      if (currentSearchRoute()) {
        clearSearch();
        schedule();
      }
      return;
    }
    if (message?.type !== Messages.CHANNEL_NAME_SETTINGS_CHANGED) {
      return;
    }
    if (message.resetTranslation) {
      if (view) {
        cancel(view);
        view.translation = "";
        view.expanded = false;
        view.errorCode = "";
        render(view);
      }
      clearSearch();
    }
    if (currentRoute()) {
      void refreshLocale();
    } else {
      requestedLocale = false;
      localeRevision++;
    }
    if (message.resetTranslation && currentSearchRoute()) {
      schedule();
    }
  });
  enter();
  YTT.ChannelNameTranslation = Object.freeze({ translateSearchLoaded });
})();
