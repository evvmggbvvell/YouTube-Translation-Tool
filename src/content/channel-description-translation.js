(function () {
  "use strict";

  const { Messages, Utils, UILanguage } = YTT;
  const sessionId = YTT.Constants.CHANNEL_DESCRIPTION_TRANSLATION_SESSION_ID;
  const browseSelector = 'ytd-browse[page-subtype="channels"]';
  const popupSelector = 'ytd-popup-container > tp-yt-paper-dialog[role="dialog"]';
  const aboutSelector = "ytd-about-channel-renderer > #about-container";
  const headingSelector = "h2.subheadline";
  const rowSelector = ".ytt-channel-description-heading";
  const searchOwned = ".ytt-search-card-toggle";
  const searchAdContainer =
    "ytd-ad-slot-renderer, ytd-promoted-video-renderer, ytd-search-pyv-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer, video-display-compact-buttoned-layout-view-model";
  const searchViews = new Map();
  const searchChecked = new WeakMap();
  const searchRequests = new Set();
  let searchRouteKey = "";
  let searchRevision = 0;
  let searchFrame;
  const interactive = "a, button, [role='link'], [role='button'], [contenteditable]";
  const literalText = new RegExp(
    [
      String.raw`^[^\r\n\u2028\u2029]*(?:\bCopyright\b|\ball rights reserved\b|©|℗|版权所有|著作権|저작권)[^\r\n\u2028\u2029]*`,
      String.raw`^[\t ]*(?:[\-*•◦▪‣⁃]|\d{1,4}[.\)、])[\t ]+`,
      String.raw`(?:https?://|ftp://|www\.)[^\s<>"“”]+`,
      String.raw`(?<![\p{L}\p{N}._%+\-])(?:mailto:)?[\p{L}\p{N}._%+\-]{1,64}@[\p{L}\p{N}.\-]{1,253}\.[\p{L}]{2,63}`,
      String.raw`(?<![\p{L}\p{N}_.\-])(?:[\p{L}\p{N}\-]{1,63}\.)+\p{L}{2,63}(?![\p{L}\p{N}_\-])(?:[\/?#][^\s<>"“”]*)?`,
      String.raw`[#@][\p{L}\p{M}\p{N}_.\-]+|\p{RGI_Emoji}|[\r\n\u2028\u2029]+`
    ].join("|"),
    "gimv"
  );
  let view;
  let settings;
  let settingsRead;
  let typography;
  let navigating = false;
  let suspended = false;

  function currentRoute(path = location.href) {
    return Utils.channelNameRoute(URL.parse(path, location.origin));
  }

  function sameBase(left, right) {
    return (
      left === right ||
      (left?.startsWith("/@") &&
        right.startsWith("/@") &&
        left.toLowerCase() === right.toLowerCase())
    );
  }

  function readIdentity(browse) {
    let payload;
    const reply = "ytt-channel-description-identity-response";
    function receive(event) {
      if (
        event.target === browse &&
        typeof event.detail === "string" &&
        event.detail.length <= 4096
      ) {
        try {
          payload = JSON.parse(event.detail);
        } catch {
          // YouTube may still be replacing its browse data.
        }
      }
    }
    browse.addEventListener(reply, receive);
    try {
      browse.dispatchEvent(
        new CustomEvent("ytt-channel-description-identity-request", { bubbles: true })
      );
    } finally {
      browse.removeEventListener(reply, receive);
    }
    return payload;
  }

  function visible(element) {
    return (
      element &&
      !element.closest('[hidden], [aria-hidden="true"]') &&
      element.checkVisibility({ visibilityProperty: true })
    );
  }

  function locate(route = currentRoute()) {
    if (!route || navigating || suspended) {
      return null;
    }
    const dialogs = Array.from(document.querySelectorAll(popupSelector)).filter(visible);
    if (!dialogs.length) {
      return null;
    }
    for (const browse of document.querySelectorAll(browseSelector)) {
      const preview = browse.querySelector(
        "yt-page-header-view-model yt-description-preview-view-model"
      );
      if (!visible(preview)) {
        continue;
      }
      const identity = readIdentity(browse);
      const selected = typeof identity?.path === "string" ? currentRoute(identity.path) : null;
      const base = typeof identity?.base === "string" ? currentRoute(identity.base) : null;
      const channelId = [identity?.browseId, identity?.externalId].find(Utils.isChannelId);
      if (
        !channelId ||
        (Utils.isChannelId(identity.externalId) && identity.externalId !== channelId) ||
        !selected ||
        (route.tab && (selected.tab || "featured") !== route.tab) ||
        (route.channelId
          ? route.channelId !== channelId
          : !sameBase(selected.base, route.base) && !sameBase(base?.base, route.base)) ||
        typeof identity.panelId !== "string" ||
        !identity.panelId
      ) {
        continue;
      }
      for (const dialog of dialogs) {
        const panel = dialog.querySelector(
          ":scope > ytd-engagement-panel-section-list-renderer[dialog]"
        );
        if (panel?.getAttribute("target-id") !== identity.panelId) {
          continue;
        }
        const bodies = [...panel.querySelectorAll(`${aboutSelector} > yt-attributed-string`)]
          .filter((body) => body.previousElementSibling === body.parentElement.firstElementChild)
          .map((body) => {
            const previous = body.previousElementSibling;
            const heading = previous?.matches(rowSelector) ? previous.firstElementChild : previous;
            return { heading, body };
          })
          .filter(
            ({ heading, body }) =>
              heading?.matches(headingSelector) && visible(heading) && visible(body)
          );
        if (bodies.length === 1) {
          return {
            ...bodies[0],
            dialog,
            panel,
            channelId,
            routeKey: route.key,
            panelId: identity.panelId
          };
        }
      }
    }
    return null;
  }

  function linkTarget(link) {
    const href = link?.getAttribute("href");
    const url = href && URL.parse(href, location.origin);
    return url?.origin === location.origin && url.pathname === "/redirect"
      ? url.searchParams.get("q") || href
      : (href ?? null);
  }

  function snapshot(body, edits, allowOuterLink = false) {
    const entries = [];
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE || node.matches("br, img[alt]")) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return node.matches('script, style, [hidden], [aria-hidden="true"]')
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_SKIP;
      }
    });
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const isText = node.nodeType === Node.TEXT_NODE;
      const edit = edits?.get(node);
      const value = isText
        ? edit && node.data === edit.translated
          ? edit.original
          : node.data
        : node.tagName === "BR"
          ? "\n"
          : node.getAttribute("alt");
      const rawControl = node.parentElement.closest(interactive);
      const control = allowOuterLink && rawControl && !body.contains(rawControl) ? null : rawControl;
      entries.push({ node, value, href: linkTarget(control), locked: !isText || Boolean(control) });
    }
    const source = JSON.stringify(entries.map(({ value, href, locked }) => [value, href, locked]));
    return { entries, source };
  }

  function describeParts(entries) {
    const text = entries.map(({ value }) => value).join("");
    const protectedSpans = Array.from(text.matchAll(literalText), (match) => ({
      start: match.index,
      end: match.index + match[0].length
    }));
    const parts = [];
    const nodes = new Map();
    let offset = 0;
    let spanIndex = 0;
    for (const { node, value, locked } of entries) {
      const start = offset;
      offset += value.length;
      if (locked || !value) {
        continue;
      }
      const ranges = [];
      function addWords(from, to) {
        let cursor = from;
        while (cursor < to) {
          let end = Math.min(cursor + 600, to);
          if (end < to) {
            const head = text.slice(cursor, end);
            const boundary = head.search(/\s\S{0,100}$/u);
            if (boundary > 400) {
              end = cursor + boundary + 1;
            } else if (/[\uD800-\uDBFF]$/.test(head)) {
              end--;
            }
          }
          const raw = text.slice(cursor, end);
          const part = raw.trim();
          if (/\p{L}/u.test(part)) {
            const left = cursor - start + raw.length - raw.trimStart().length;
            ranges.push({ start: left, end: left + part.length, index: parts.length });
            parts.push(part);
          }
          cursor = end;
        }
      }
      while (protectedSpans[spanIndex]?.end <= start) {
        spanIndex++;
      }
      let cursor = start;
      for (let i = spanIndex; protectedSpans[i]?.start < offset; i++) {
        const span = protectedSpans[i];
        addWords(cursor, span.start);
        cursor = Math.max(cursor, span.end);
      }
      addWords(cursor, offset);
      if (ranges.length) {
        nodes.set(node, { original: value, ranges });
      }
    }
    return { parts, nodes };
  }

  function apply(current) {
    for (const [node, { original, ranges }] of current.nodes) {
      let translated = "";
      let offset = 0;
      for (const { start, end, index } of ranges) {
        translated += original.slice(offset, start) + current.translations[index];
        offset = end;
      }
      translated += original.slice(offset);
      if (translated !== original) {
        current.edits.set(node, { original, translated });
        node.data = translated;
      }
    }
    current.showingTranslation = true;
  }

  function restore(current) {
    for (const [node, { original, translated }] of current.edits) {
      if (node.data === translated) {
        node.data = original;
      }
    }
    current.edits.clear();
    current.showingTranslation = false;
  }

  function matches(current, next) {
    if (
      !next ||
      !["body", "heading", "dialog", "panel", "panelId", "channelId", "routeKey"].every(
        (key) => current[key] === next[key]
      ) ||
      current.row.nextElementSibling !== current.body ||
      current.heading.parentElement !== current.row ||
      current.button.parentElement !== current.row ||
      current.status.parentElement !== current.row
    ) {
      return false;
    }
    const { entries, source } = snapshot(next.body, current.edits);
    return (
      source === current.source &&
      entries.length === current.entries.length &&
      entries.every(({ node }, index) => node === current.entries[index].node)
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
    const { requestId } = current;
    current.requestId = null;
    if (requestId) {
      void send({ type: Messages.CANCEL_TRANSLATION_REQUEST, sessionId, requestId });
    }
  }

  function clear() {
    if (!view) {
      return;
    }
    const current = view;
    view = null;
    resize.disconnect();
    document.fonts.removeEventListener("loadingdone", alignCurrent);
    cancel(current);
    restore(current);
    if (current.heading.parentElement === current.row) {
      current.row.replaceWith(current.heading);
    } else {
      current.row.remove();
    }
  }

  function textBottom(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { bottom, height } = range.getBoundingClientRect();
    if (!height) {
      return null;
    }
    typography ??= document.createElement("canvas").getContext("2d");
    if (!typography) {
      return bottom;
    }
    const style = getComputedStyle(element);
    typography.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const metrics = typography.measureText(element.textContent.trim());
    const descent = metrics.fontBoundingBoxDescent - metrics.actualBoundingBoxDescent;
    return bottom - descent * (element.currentCSSZoom || 1);
  }

  function alignCurrent() {
    if (!view?.row.isConnected) {
      return;
    }
    const { heading, button } = view;
    const nativeText =
      heading.querySelector(".ytAttributedStringHost") ??
      heading.querySelector("yt-attributed-string") ??
      heading;
    const headingBottom = textBottom(nativeText);
    const buttonBottom = textBottom(button);
    if (headingBottom !== null && buttonBottom !== null) {
      // Flex aligns the line boxes; compensate for each font's actual space below its glyphs.
      const offset =
        (view.labelOffset || 0) + (headingBottom - buttonBottom) / (button.currentCSSZoom || 1);
      if (Math.abs(offset - (view.labelOffset || 0)) > 0.25) {
        view.labelOffset = offset;
        button.style.setProperty("--ytt-channel-description-label-offset", `${offset}px`);
      }
    }
  }

  const resize = new ResizeObserver(alignCurrent);

  function render(current) {
    const locale = settings?.uiLanguage || "zh-CN";
    const text = (key, fallback) => UILanguage.textFor(locale, key) || fallback;
    const label = current.requestId
      ? text("common.status.translatingEllipsis", "Translating…")
      : current.showingTranslation
        ? text("common.action.showOriginal", "Show original")
        : current.translations
          ? text("common.action.viewTranslation", "Show translation")
          : text("channel.translateDescription", "Translate description");
    const disabled = String(Boolean(current.requestId));
    const status = !current.errorCode
      ? ""
      : Utils.localTranslationError(current.errorCode, locale) ||
        (current.errorCode === Messages.EMPTY_API_KEY
          ? text("channel.setUpApiKeyFirst", "Set up an API key first")
          : text("common.error.translationFailedRetry", "Translation failed. Try again."));
    if (current.button.textContent !== label) {
      current.button.textContent = label;
    }
    if (current.button.getAttribute("aria-disabled") !== disabled) {
      current.button.setAttribute("aria-disabled", disabled);
    }
    if ((current.status.firstChild?.nodeValue || "") !== status || current.status.lang !== locale) {
      current.status.lang = locale;
      current.status.textContent = status;
      if (current.errorCode) {
        YTT.LocalResourceActions?.link(current.status, current.errorCode, "page", locale);
      }
    }
    alignCurrent();
  }

  async function toggle(current, event) {
    if (!event.isTrusted || view !== current || current.requestId) {
      return;
    }
    if (!matches(current, locate())) {
      reconcile();
      return;
    }
    if (current.translations || !current.parts.length) {
      current.translations ??= [];
      if (current.showingTranslation) {
        restore(current);
      } else {
        apply(current);
      }
      render(current);
      return;
    }
    const requestId = crypto.randomUUID();
    current.errorCode = "";
    current.requestId = requestId;
    render(current);
    const response = await send({
      type: Messages.TRANSLATE_CHANNEL_DESCRIPTION,
      routeKey: current.routeKey,
      channelId: current.channelId,
      source: current.source,
      parts: current.parts,
      requestId
    });
    while (settingsRead && view === current && current.requestId === requestId) {
      const pending = settingsRead;
      await pending;
      if (settingsRead === pending) {
        break;
      }
    }
    if (view !== current || current.requestId !== requestId) {
      return;
    }
    if (!matches(current, locate())) {
      reconcile();
      return;
    }
    current.requestId = null;
    if (
      response?.ok &&
      Array.isArray(response.translations) &&
      response.translations.length === current.parts.length &&
      response.translations.every((part) => typeof part === "string" && part.trim())
    ) {
      current.translations = response.translations;
      apply(current);
    } else {
      current.errorCode = response?.code || Messages.MESSAGE_PORT_CLOSED;
    }
    render(current);
  }

  function mount(next) {
    const { heading, body } = next;
    // YouTube may replace a panel with an already constructed copy.
    if (heading.parentElement.matches(rowSelector)) {
      heading.parentElement.replaceWith(heading);
    }
    const original = snapshot(body);
    if (!original.entries.some(({ value }) => value.trim())) {
      return;
    }
    const row = document.createElement("div");
    row.className = rowSelector.slice(1);
    const { marginBlockStart, marginBlockEnd } = getComputedStyle(heading);
    row.style.marginBlock = `${marginBlockStart} ${marginBlockEnd}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ytt-channel-description-button";
    const status = document.createElement("span");
    status.className = "ytt-channel-description-status";
    status.setAttribute("role", "status");
    const current = {
      ...next,
      ...original,
      ...describeParts(original.entries),
      row,
      button,
      status,
      edits: new Map(),
      showingTranslation: false,
      translations: null
    };
    button.addEventListener("click", (event) => void toggle(current, event));
    heading.before(row);
    row.append(heading, button, status);
    view = current;
    resize.observe(heading);
    resize.observe(button);
    document.fonts.addEventListener("loadingdone", alignCurrent);
    render(current);
    if (!settingsRead) {
      refreshSettings();
    }
  }

  function reconcile() {
    const next = locate();
    if (view && matches(view, next)) {
      return;
    }
    if (
      view?.edits.size &&
      next &&
      next.body !== view.body &&
      next.channelId === view.channelId &&
      next.panelId === view.panelId &&
      next.heading.parentElement.matches(rowSelector)
    ) {
      // A renderer copy can contain both the YTT row and the displayed text.
      // Restore only an exact copy of the displayed source nodes.
      const { entries } = snapshot(next.body);
      if (
        entries.length === view.entries.length &&
        entries.every(({ value, href, locked }, index) => {
          const original = view.entries[index];
          return (
            href === original.href &&
            locked === original.locked &&
            value === (view.edits.get(original.node)?.translated ?? original.value)
          );
        })
      ) {
        for (const [index, { node }] of entries.entries()) {
          const edit = view.edits.get(view.entries[index].node);
          if (edit) {
            node.data = edit.original;
          }
        }
      }
    }
    clear();
    if (next) {
      mount(next);
    }
  }

  const relevant = `${popupSelector}, ${browseSelector}, yt-description-preview-view-model`;
  const searchRelevant = "ytd-search, yt-lockup-view-model, ytd-channel-renderer, yt-official-card-view-model";
  const observer = new MutationObserver((records) => {
    if (currentSearchRoute()) {
      for (const record of records) {
        const element =
          record.target instanceof Element ? record.target : record.target.parentElement;
        if (element?.closest(searchOwned)) {
          continue;
        }
        if (
          record.type === "characterData" &&
          [...searchViews.values()].some((entry) => entry.edits.get(record.target)?.translated === record.target.data)
        ) {
          continue;
        }
        if (
          element?.closest("ytd-search") ||
          [...record.addedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches(searchRelevant) || node.querySelector(searchRelevant))
          )
        ) {
          scheduleSearch();
          break;
        }
      }
      return;
    }
    const dialog = view?.dialog;
    if (
      dialog &&
      records.some(
        ({ target, attributeName, oldValue }) =>
          target === dialog && attributeName === "aria-hidden" && oldValue === "true"
      )
    ) {
      clear();
    }
    for (const record of records) {
      const element =
        record.target instanceof Element ? record.target : record.target.parentElement;
      if (element?.closest(".ytt-channel-description-button, .ytt-channel-description-status")) {
        continue;
      }
      if (
        element?.closest(popupSelector) ||
        element?.matches(browseSelector) ||
        element?.closest("yt-page-header-view-model") ||
        (view && (!view.dialog.isConnected || element?.contains(view.dialog))) ||
        [...record.addedNodes].some(
          (node) =>
            node instanceof Element && (node.matches(relevant) || node.querySelector(relevant))
        )
      ) {
        reconcile();
        break;
      }
    }
  });

  function refreshSettings() {
    const pending = send({ type: Messages.GET_RUNTIME_SETTINGS }).then(async (result) => {
      if (suspended || settingsRead !== pending || !result?.ok) {
        return;
      }
      const next = result.settings;
      const loaded = await UILanguage?.load?.(next.uiLanguage);
      if (suspended || settingsRead !== pending) {
        return;
      }
      if (loaded === false && next.uiLanguage !== "en") {
        await UILanguage.load("en");
      }
      if (suspended || settingsRead !== pending) {
        return;
      }
      if (
        view &&
        settings &&
        (next.modelId !== settings.modelId || next.targetLanguage !== settings.targetLanguage)
      ) {
        cancel(view);
        restore(view);
        view.translations = null;
        view.errorCode = "";
      }
      settings = next;
      if (view) {
        render(view);
      }
    });
    settingsRead = pending;
  }

  function currentSearchRoute() {
    const route = Utils.videoTitleRoute(new URL(location.href));
    return route?.pageType === "search" ? route : null;
  }

  function extractSearchChannelId(card, linkUrl) {
    if (linkUrl) {
      const parsed = Utils.channelNameRoute(linkUrl);
      if (parsed?.channelId && Utils.isChannelId(parsed.channelId)) {
        return parsed.channelId;
      }
    }
    const host = card.querySelector("[class*='content-id-UC']");
    if (host) {
      const match = host.className.match(/\bcontent-id-(UC[A-Za-z0-9_-]{22})\b/);
      if (match && Utils.isChannelId(match[1])) {
        return match[1];
      }
    }
    for (const anchor of card.querySelectorAll("a[href*='/channel/UC']")) {
      const match = anchor.getAttribute("href")?.match(/\/channel\/(UC[A-Za-z0-9_-]{22})\b/);
      if (match && Utils.isChannelId(match[1])) {
        return match[1];
      }
    }
    return "";
  }

  function locateSearchChannelDescriptionBody(card) {
    if (card.matches("ytd-channel-renderer")) {
      return card.querySelector("yt-formatted-string#description, #description");
    }
    if (card.matches("yt-official-card-view-model")) {
      return card.querySelector(
        "yt-page-header-view-model yt-description-preview-view-model .ytDescriptionPreviewViewModelTruncatedText, yt-page-header-view-model .ytContentMetadataViewModelMetadataTextMaxLines2"
      );
    }
    const meta = card.querySelector("yt-lockup-metadata-view-model yt-content-metadata-view-model");
    if (!meta) {
      return null;
    }
    const maxLines = meta.querySelector(".ytContentMetadataViewModelMetadataTextMaxLines2");
    if (maxLines && maxLines.textContent.trim()) {
      return maxLines;
    }
    const rows = [...meta.querySelectorAll(".ytContentMetadataViewModelMetadataRow")];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (
        row.querySelector(
          ".ytContentMetadataViewModelSpacer, yt-avatar-stack-view-model, yt-badge-view-model, badge-shape, ytd-badge-supported-renderer"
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

  function searchChannelDescriptionCandidates() {
    const search = currentSearchRoute();
    if (!search || navigating || suspended) {
      return [];
    }
    const results = [];
    const seen = new Set();

    function addCandidate(card, linkUrl) {
      if (
        !card ||
        seen.has(card) ||
        card.closest(searchAdContainer) ||
        card.querySelector(
          "feed-ad-metadata-view-model, ad-badge-view-model, badge-shape.ytBadgeShapeAd"
        )
      ) {
        return;
      }
      const body = locateSearchChannelDescriptionBody(card);
      if (!body || !visible(body)) {
        return;
      }
      const existing = searchViews.get(body);
      const snap = snapshot(body, existing?.edits, true);
      const { parts, nodes } = describeParts(snap.entries);
      if (!parts.length || snap.source.length > 20000) {
        return;
      }
      seen.add(card);
      results.push({
        card,
        body,
        channelId: extractSearchChannelId(card, linkUrl),
        routeKey: search.key,
        entries: snap.entries,
        source: snap.source,
        parts,
        nodes
      });
    }

    for (const root of document.querySelectorAll("ytd-search[page-subtype='search'], ytd-search")) {
      for (const card of root.querySelectorAll("yt-official-card-view-model")) {
        const link = card.querySelector("a[href^='/@'], a[href*='/channel/']");
        addCandidate(card, link ? URL.parse(link.getAttribute("href"), location.href) : null);
      }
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
          addCandidate(lockup, url);
        }
      }
      for (const card of root.querySelectorAll("ytd-channel-renderer")) {
        const link = card.querySelector("a#main-link[href]");
        addCandidate(card, link ? URL.parse(link.getAttribute("href"), location.href) : null);
      }
    }
    return results;
  }

  function buildSearchTranslatedText(current) {
    let output = "";
    for (const { node, value } of current.entries) {
      const info = current.nodes.get(node);
      if (!info) {
        output += value;
        continue;
      }
      let offset = 0;
      for (const { start, end, index } of info.ranges) {
        output += info.original.slice(offset, start) + current.translations[index];
        offset = end;
      }
      output += info.original.slice(offset);
    }
    return output.trim();
  }

  function discardSearchEntry(entry) {
    restore(entry);
    searchViews.delete(entry.body);
    YTT.SearchCardToggle?.unregister(entry.card, "channel-description");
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
    restore(entry);
    if (!entry.translations || !entry.body.isConnected) {
      return false;
    }
    const originalText = entry.entries
      .map(({ value }) => value)
      .join("")
      .trim();
    const translated = buildSearchTranslatedText(entry);
    if (!translated || translated === originalText) {
      return false;
    }
    if (entry.showOriginal) {
      return true;
    }
    apply(entry);
    const applied =
      entry.edits.size > 0 &&
      entry.body.checkVisibility({ visibilityProperty: true }) &&
      [...entry.edits].every(([node, edit]) => entry.body.contains(node) && node.data === edit.translated);
    if (!applied) {
      restore(entry);
      return false;
    }
    return true;
  }

  function mountSearchEntry(candidate, translations) {
    const originalText = candidate.entries
      .map(({ value }) => value)
      .join("")
      .trim();
    const translated = buildSearchTranslatedText({ ...candidate, translations });
    if (!translated || translated === originalText) {
      return "unchanged";
    }
    const existing = searchViews.get(candidate.body);
    if (existing) {
      discardSearchEntry(existing);
    }
    const entry = {
      ...candidate,
      translations,
      showOriginal: YTT.SearchCardToggle?.getShowOriginal(candidate.card) ?? false,
      edits: new Map(),
      showingTranslation: false
    };
    searchViews.set(candidate.body, entry);
    if (!renderSearchEntry(entry)) {
      discardSearchEntry(entry);
      return "failed";
    }
    YTT.SearchCardToggle?.register(candidate.card, "channel-description", {
      apply(showOriginal) {
        if (searchViews.get(entry.body) !== entry) {
          return;
        }
        entry.showOriginal = showOriginal;
        renderSearchEntry(entry);
      }
    });
    return "applied";
  }

  async function reconcileSearch() {
    const search = currentSearchRoute();
    if (!search || navigating || suspended) {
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
    const candidates = searchChannelDescriptionCandidates();
    const activeBodies = new Set(candidates.map(({ body }) => body));
    for (const [body, entry] of [...searchViews]) {
      if (!activeBodies.has(body) || !body.isConnected) {
        discardSearchEntry(entry);
      }
    }
    for (const candidate of candidates) {
      if (!candidate.channelId || searchViews.has(candidate.body)) {
        continue;
      }
      const checkKey = `${candidate.routeKey}|${candidate.channelId}|${candidate.source}`;
      if (searchChecked.get(candidate.body) === checkKey) {
        continue;
      }
      searchChecked.set(candidate.body, checkKey);
      const response = await send({
        type: Messages.TRANSLATE_CHANNEL_DESCRIPTION,
        routeKey: candidate.routeKey,
        channelId: candidate.channelId,
        source: candidate.source,
        parts: candidate.parts,
        preview: true,
        lookupOnly: true
      });
      if (
        revision !== searchRevision ||
        currentSearchRoute()?.key !== candidate.routeKey ||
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
        mountSearchEntry(candidate, response.translations);
      }
    }
  }

  function scheduleSearch() {
    if (searchFrame === undefined && !navigating && !suspended && currentSearchRoute()) {
      searchFrame = requestAnimationFrame(() => {
        searchFrame = undefined;
        void reconcileSearch();
      });
    }
  }

  async function translateSearchLoaded({ includeErrorCode = false } = {}) {
    const search = currentSearchRoute();
    if (!search || navigating || suspended) {
      return undefined;
    }
    if (searchRouteKey !== search.key) {
      clearSearch();
      searchRouteKey = search.key;
    }
    const revision = searchRevision;
    const pendingList = searchChannelDescriptionCandidates().filter((c) => !searchViews.has(c.body));
    if (!pendingList.length) {
      return { applied: 0, failed: 0 };
    }
    const summary = { applied: 0, failed: 0 };
    for (const candidate of pendingList) {
      if (revision !== searchRevision || currentSearchRoute()?.key !== search.key) {
        return undefined;
      }
      const requestId = crypto.randomUUID();
      searchRequests.add(requestId);
      let response;
      try {
        response = await send({
          type: Messages.TRANSLATE_CHANNEL_DESCRIPTION,
          routeKey: candidate.routeKey,
          channelId: candidate.channelId,
          source: candidate.source,
          parts: candidate.parts,
          requestId,
          preview: true
        });
      } finally {
        searchRequests.delete(requestId);
      }
      if (
        revision !== searchRevision ||
        currentSearchRoute()?.key !== candidate.routeKey ||
        !candidate.body.isConnected
      ) {
        return undefined;
      }
      if (
        response?.ok &&
        Array.isArray(response.translations) &&
        response.translations.length === candidate.parts.length
      ) {
        const outcome = mountSearchEntry(candidate, response.translations);
        if (outcome === "applied") {
          summary.applied++;
        } else if (outcome === "failed") {
          summary.failed++;
        }
      } else {
        const localError = Utils.localTranslationError(response?.code, settings?.uiLanguage);
        if (localError) {
          summary.error = localError;
          if (includeErrorCode) {
            summary.errorCode = response.code;
          }
        }
        summary.failed++;
      }
    }
    return revision === searchRevision && currentSearchRoute()?.key === search.key
      ? summary
      : undefined;
  }

  function stop() {
    observer.disconnect();
    if (searchFrame !== undefined) {
      cancelAnimationFrame(searchFrame);
      searchFrame = undefined;
    }
    clear();
    clearSearch();
  }

  function enter() {
    navigating = false;
    if (suspended || (!currentRoute() && !currentSearchRoute())) {
      stop();
      return;
    }
    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: [
        "hidden",
        "aria-hidden",
        "target-id",
        "page-subtype",
        "style",
        "class",
        "href",
        "alt"
      ]
    });
    reconcile();
    scheduleSearch();
  }

  window.addEventListener(
    "yt-navigate-start",
    () => {
      navigating = true;
      stop();
    },
    true
  );
  for (const type of ["yt-navigate-finish", "yt-page-data-updated", "yt-navigate-error"]) {
    window.addEventListener(type, enter, true);
  }
  window.addEventListener(
    "popstate",
    () => {
      stop();
      enter();
    },
    true
  );
  window.addEventListener("pagehide", () => {
    suspended = true;
    stop();
  });
  window.addEventListener("pageshow", () => {
    if (suspended) {
      settingsRead = null;
    }
    suspended = false;
    enter();
  });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id) {
      return;
    }
    if (message?.type === Messages.SETTINGS_UPDATED) {
      if (currentRoute()) {
        refreshSettings();
      } else {
        settingsRead = null;
      }
      if (
        currentSearchRoute() &&
        (message.translationIdentityChanged === true || Boolean(message.resetRevision))
      ) {
        clearSearch();
        scheduleSearch();
      }
    } else if (message?.type === Messages.TRANSLATION_CACHE_CHANGED) {
      if (currentSearchRoute()) {
        clearSearch();
        scheduleSearch();
      }
    }
  });
  enter();
  YTT.ChannelDescriptionTranslation = Object.freeze({ translateSearchLoaded });
})();
