(function () {
  "use strict";

  const codes = YTT.Messages;
  const ownerSelector = "ytd-backstage-post-renderer, ytd-post-renderer, ytd-shared-post-renderer";
  const bodySelector = `:is(${ownerSelector}) :is(#content-text, #home-content-text, #attributed-snippet-text, yt-attributed-string#content)`;
  const commentSelector =
    "ytd-comments, ytd-comment-thread-renderer, ytd-comment-view-model, ytd-comment-renderer";
  const hiddenSelector = '[hidden], [aria-hidden="true"], [inert]';
  const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });
  const preservedText = /⟦YST\d+⟧|https?:\/\/[^\s]+|#[\p{L}\p{M}\p{N}_]+|\p{RGI_Emoji}/gv;
  const preservedWithBreaks = new RegExp(preservedText.source + "|\\r\\n|[\\r\\n]", "gv");
  const marker = /⟦YST\d+⟧/g;
  const ignored =
    "button, [role='button']:not(a[href]), #more, #less, #expand, #collapse, [slot='more-button'], [slot='less-button'], #ellipsis, #truncation-indicator, script, style, [hidden], [aria-hidden='true'], .ytt-post-translation";
  const protectedElements = "a[href], img, svg, yt-icon, video, iframe, audio";
  const textStyles = [
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "line-height",
    "letter-spacing",
    "color",
    "white-space",
    "overflow-wrap",
    "word-break",
    "text-wrap"
  ];
  const views = new Map();
  let checked = new WeakMap();
  let route;
  let settings;
  let settingsRequest;
  let revision = 0;
  let frame = 0;
  let run = null;
  let lookingUp = false;
  let lookupAgain = false;
  let navigating = false;

  function currentRoute() {
    return YTT.Utils.communityPostRoute(new URL(location.href));
  }

  function postLink(value) {
    const url = value && URL.parse(value, location.href);
    return url && (url.protocol === "https:" || url.protocol === "http:") ? url.href : null;
  }

  function readBody(body, originals) {
    const textNodes = [];
    const slots = [[]];
    const parts = [];
    const tokens = [];
    const css = getComputedStyle(body);
    const preserveBreaks =
      body.hasAttribute("split-lines") || css.whiteSpaceCollapse !== "collapse";

    function protect(token) {
      parts.push("⟦YST" + tokens.length + "⟧");
      tokens.push(token);
      slots.push([]);
    }

    function read(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const edit = originals?.get(node);
        const original = edit && node.data === edit.replacement ? edit.original : node.data;
        const pieces = [];
        textNodes.push({ node, original, pieces });
        function addText(text, offset) {
          for (const { segment, index } of sentences.segment(text)) {
            if (index) {
              protect(null);
            }
            const piece = { node, start: offset + index, text: segment };
            pieces.push(piece);
            slots.at(-1).push(piece);
            parts.push(segment);
          }
        }
        let start = 0;
        for (const match of original.matchAll(
          preserveBreaks ? preservedWithBreaks : preservedText
        )) {
          addText(original.slice(start, match.index), start);
          const text = match[0];
          const url = text.startsWith("#")
            ? "/hashtag/" + encodeURIComponent(text.slice(1))
            : /^https?:\/\//u.test(text)
              ? text
              : null;
          const piece = { node, start: match.index, text, href: postLink(url) };
          pieces.push(piece);
          protect(piece);
          start = match.index + match[0].length;
        }
        addText(original.slice(start), start);
      } else if (node.nodeType === Node.ELEMENT_NODE && !node.matches(ignored)) {
        if (node.tagName === "BR") {
          protect({ node, text: "\n" });
        } else if (node.matches(protectedElements)) {
          protect({
            node,
            text: node.matches("a[href]") ? node.textContent : node.alt || "",
            href: postLink(node.getAttribute("href")),
            target: node.getAttribute("target")
          });
        } else if (getComputedStyle(node).display !== "none") {
          for (const child of node.childNodes) {
            read(child);
          }
        }
      }
    }

    for (const node of body.childNodes) {
      read(node);
    }
    const text = parts.join("").trim();
    if (!text.replace(marker, "").trim() || text.length > 20000) {
      return null;
    }
    return { text, textNodes, slots, tokens };
  }

  function isTruncatedPost(body, owner, text) {
    const plain = text.replace(marker, "").trim();
    if (/(?:…|\.{3})$/u.test(plain)) {
      return true;
    }
    const indicator = owner.querySelector("#truncation-indicator");
    if (indicator && indicator.checkVisibility?.()) {
      return true;
    }
    const expander = body.closest("ytd-expander, ytd-text-inline-expander");
    if (expander && owner.contains(expander) && !expander.hasAttribute("expanded")) {
      const more = expander.querySelector("#more, #expand, [slot='more-button']");
      if (more && !more.closest(hiddenSelector) && more.checkVisibility?.()) {
        return true;
      }
    }
    return false;
  }

  function detect(body) {
    const owner = body.closest(ownerSelector);
    if (
      !body.isConnected ||
      !owner ||
      body.closest(commentSelector + ", " + hiddenSelector) ||
      owner.parentElement?.closest(ownerSelector)
    ) {
      return null;
    }
    const source = readBody(body, views.get(body)?.edits);
    if (!source) {
      return null;
    }
    const expander = body.closest("ytd-expander, ytd-text-inline-expander");
    return {
      ...source,
      truncated: isTruncatedPost(body, owner, source.text),
      body,
      owner,
      anchor: owner.contains(expander) ? expander : body
    };
  }

  function candidates() {
    const posts = new Map();
    for (const body of document.querySelectorAll(bodySelector)) {
      const owner = body.closest(ownerSelector);
      const previous = posts.get(owner);
      const preferred = (el) => el.id === "content-text" || el.id === "home-content-text";
      if (previous && (preferred(previous.body) || !preferred(body))) {
        continue;
      }
      const record = detect(body);
      if (record && owner.checkVisibility() && body.checkVisibility()) {
        posts.set(owner, record);
      }
    }
    return [...posts.values()];
  }

  function isCurrent(record) {
    const current = detect(record.body);
    return (
      current?.text === record.text &&
      current.owner === record.owner &&
      current.anchor === record.anchor &&
      current.tokens.length === record.tokens.length &&
      current.tokens.every((token, index) => {
        const previous = record.tokens[index];
        return (
          token?.node === previous?.node &&
          token?.text === previous?.text &&
          token?.href === previous?.href &&
          token?.target === previous?.target
        );
      }) &&
      current.textNodes.length === record.textNodes.length &&
      current.textNodes.every(
        ({ node, original }, index) =>
          node === record.textNodes[index].node && original === record.textNodes[index].original
      )
    );
  }

  function prepare(view) {
    const { record, translation } = view;
    const translated = translation.split(marker);
    function append(text, ranges, link) {
      if (text) {
        const element = document.createElement(link?.href ? "a" : "span");
        if (link?.href) {
          element.href = link.href;
          if (link.target) {
            element.target = link.target;
          }
          if (link.target?.toLowerCase() === "_blank") {
            element.rel = "noopener";
          }
        }
        element.textContent = text;
        view.text.append(element);
        view.parts.push({ element, ranges });
      }
    }

    record.slots.forEach((pieces, index) => {
      const token = record.tokens[index - 1];
      if (token) {
        append(token.text, [token], token);
      }
      const source = pieces.map(({ text }) => text).join("");
      const line = source.trim() ? translated[index].trim() : "";
      // 保留链接、话题和表情周围的原文间隔。
      const spacing = source.match(/^(\s*)([\s\S]*?)(\s*)$/);
      append(line ? spacing[1] + line + spacing[3] : source, pieces);
      if (line === source.trim()) {
        return;
      }
      let written = false;
      for (const piece of pieces) {
        if (!piece.text.trim()) {
          continue;
        }
        if (written) {
          piece.replacement = "";
        } else {
          piece.replacement = piece.text.match(/^\s*/)[0] + line + piece.text.match(/\s*$/)[0];
          written = true;
        }
      }
    });
    for (const { node, original, pieces } of record.textNodes) {
      const replacement = pieces.map(({ text, replacement }) => replacement ?? text).join("");
      if (replacement !== original) {
        view.edits.set(node, { original, replacement });
      }
    }
    const first = view.parts[0]?.element;
    const last = view.parts.at(-1)?.element;
    if (first) {
      first.textContent = first.textContent.trimStart();
      last.textContent = last.textContent.trimEnd();
    }
  }

  function applyEdits(view, replace) {
    for (const [node, { original, replacement }] of view.edits) {
      const from = replace ? original : replacement;
      if (node.data === from) {
        node.data = replace ? replacement : original;
      }
    }
  }

  const resizeObserver = new ResizeObserver(schedule);

  function discard(view) {
    resizeObserver.unobserve(view.record.body);
    resizeObserver.unobserve(view.record.anchor);
    applyEdits(view, false);
    view.fallbackClip?.removeAttribute("data-ytt-post-expanded");
    view.root.remove();
    views.delete(view.record.body);
  }

  function syncTextStyle(view) {
    const { body, textNodes } = view.record;
    const source = textNodes.find(({ original }) => original.trim())?.node.parentElement ?? body;
    const font = getComputedStyle(source);
    for (const property of textStyles) {
      const value = font.getPropertyValue(property);
      if (view.text.style.getPropertyValue(property) !== value) {
        view.text.style.setProperty(property, value);
      }
    }
    const sample = body.querySelector("a[href]");
    for (const { element, ranges } of view.parts) {
      if (!element.matches("a[href]")) {
        continue;
      }
      const original = ranges[0].node;
      const nativeLink = original.nodeType === Node.ELEMENT_NODE ? original : sample;
      if (!nativeLink) {
        continue;
      }
      const style = getComputedStyle(nativeLink);
      for (const property of ["color", "text-decoration", "text-underline-offset", "font-weight"]) {
        const value = style.getPropertyValue(property);
        if (element.style.getPropertyValue(property) !== value) {
          element.style.setProperty(property, value);
        }
      }
    }
  }

  function nativeDisclosure({ body, anchor }) {
    if (body === anchor) {
      return [];
    }
    return [...anchor.querySelectorAll("#more, #less, #expand, #collapse")].filter(
      (control) =>
        control.closest("ytd-expander, ytd-text-inline-expander") === anchor &&
        !control.closest("a[href]") &&
        !control.querySelector("a[href]")
    );
  }

  function disclosureState({ body, anchor }, controls) {
    const visible = (control) => control.checkVisibility({ visibilityProperty: true });
    const more = controls.find((control) => control.matches("#more, #expand") && visible(control));
    const less = controls.some(
      (control) => control.matches("#less, #collapse") && visible(control)
    );
    let bottom = Infinity;
    let clamp = Infinity;
    let clip;
    let narrowest = Infinity;
    for (let node = body; node && anchor.contains(node); node = node.parentElement) {
      const style = getComputedStyle(node);
      if (node.clientWidth) {
        narrowest = Math.min(
          narrowest,
          node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        );
      }
      const lines = Number(style.webkitLineClamp);
      if (
        lines > 0 ||
        (/^(hidden|clip)$/.test(style.overflowY) && node.scrollHeight > node.clientHeight)
      ) {
        const rect = node.getBoundingClientRect();
        bottom = Math.min(
          bottom,
          rect.bottom -
            parseFloat(style.borderBottomWidth) -
            (lines > 0 ? parseFloat(style.paddingBottom) : 0)
        );
        clamp = Math.min(clamp, lines || Infinity);
        clip = node;
      }
    }
    const collapsed =
      !less &&
      more?.getAttribute("aria-expanded") !== "true" &&
      (Boolean(more) ||
        (Boolean(clip) &&
          (anchor.hasAttribute("collapsed") || clip.scrollHeight > clip.clientHeight)));
    return { collapsed, bottom, clamp, clip, width: narrowest };
  }

  function syncPreview(view, state) {
    const rows = [];
    const rowTolerance = (parseFloat(getComputedStyle(view.text).lineHeight) || 16) / 2;
    let lastVisible = -1;
    if (state.collapsed && Number.isFinite(state.bottom)) {
      const range = document.createRange();
      view.parts.forEach(({ ranges }, index) => {
        for (const { node, start, text } of ranges) {
          if (!text.trim()) {
            continue;
          }
          if (node.nodeType === Node.TEXT_NODE) {
            range.setStart(node, start);
            range.setEnd(node, start + text.length);
          } else {
            range.selectNode(node);
          }
          for (const rect of range.getClientRects()) {
            const center = (rect.top + rect.bottom) / 2;
            // 跨行 Range 可能包含折叠后不可见的文字，按原文裁剪边界排除。
            if (rect.width > 0 && center < state.bottom && rect.height > 0) {
              if (!rows.some((top) => Math.abs(top - center) < rowTolerance)) {
                rows.push(center);
              }
              lastVisible = index;
            }
          }
        }
      });
    }
    let lines = "";
    if (state.collapsed) {
      const count = rows.length || state.clamp;
      if (Number.isFinite(count)) {
        lines = String(Math.max(1, Math.min(count, state.clamp)));
      }
    }
    for (const [index, { element }] of view.parts.entries()) {
      element.toggleAttribute("hidden", lastVisible >= 0 && index > lastVisible);
    }
    view.text.toggleAttribute("data-preview", Boolean(lines));
    if (view.text.style.getPropertyValue("--ytt-post-preview-lines") !== lines) {
      view.text.style.setProperty("--ytt-post-preview-lines", lines);
    }
    const width = Number.isFinite(state.width) ? state.width + "px" : "";
    if (view.root.style.getPropertyValue("--ytt-post-content-width") !== width) {
      view.root.style.setProperty("--ytt-post-content-width", width);
    }
  }

  function insertionPoint(record, controls, clip) {
    const { anchor, body } = record;
    if (clip === anchor || !controls.length) {
      return anchor;
    }
    for (let point = clip || body; point !== anchor; point = point.parentElement) {
      const parent = point.parentElement;
      if (
        controls.every(
          (control) =>
            parent.contains(control) &&
            !point.contains(control) &&
            point.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING
        )
      ) {
        return point;
      }
    }
    return anchor;
  }

  function syncView(view) {
    const { anchor } = view.record;
    const channelHome = Boolean(route?.channelHome);
    const replace = channelHome || route?.search || settings.displayMode === "replace";
    if (replace && view.translation === view.record.text) {
      view.fallbackClip?.removeAttribute("data-ytt-post-expanded");
      view.fallbackClip = null;
      view.root.remove();
      return;
    }
    applyEdits(view, replace && (channelHome || !view.showOriginal));
    if (channelHome) {
      view.fallbackClip?.removeAttribute("data-ytt-post-expanded");
      view.fallbackClip = null;
      view.root.remove();
      return;
    }
    const controls = replace ? [] : nativeDisclosure(view.record);
    if (replace || controls.length) {
      view.fallbackClip?.removeAttribute("data-ytt-post-expanded");
      view.fallbackClip = null;
    }
    const state = replace ? null : disclosureState(view.record, controls);
    if (!replace && !controls.length && state.collapsed) {
      view.fallbackClip = state.clip;
    }
    const fallback = view.fallbackClip;
    const point =
      fallback || (replace ? anchor : insertionPoint(view.record, controls, state.clip));
    if (point.nextElementSibling !== view.root) {
      point.after(view.root);
    }
    view.text.hidden = replace;
    view.toggle.hidden = !replace && !fallback;
    if (fallback) {
      view.toggle.setAttribute(
        "aria-expanded",
        String(fallback.hasAttribute("data-ytt-post-expanded"))
      );
    } else {
      view.toggle.removeAttribute("aria-expanded");
    }
    if (!replace) {
      syncTextStyle(view);
      syncPreview(view, state);
    }
    syncToggleLabel(view);
  }

  function syncToggleLabel(view) {
    const locale = YTT.UILanguage;
    const label = view.fallbackClip
      ? view.fallbackClip.hasAttribute("data-ytt-post-expanded")
        ? locale?.text("common.action.collapse") || "Show less"
        : locale?.text("common.action.expand") || "Show more"
      : view.showOriginal
        ? locale?.text("common.action.showTranslation") || "Show translation"
        : locale?.text("common.action.showOriginal") || "Show original";
    if (view.toggle.textContent !== label) {
      view.toggle.textContent = label;
    }
  }

  function refreshUILanguage() {
    for (const view of views.values()) {
      if (view.toggle.isConnected) {
        syncToggleLabel(view);
      }
    }
  }

  function mount(record, translation) {
    if (views.has(record.body) || !isCurrent(record)) {
      return false;
    }
    const root = document.createElement("div");
    root.className = "ytt-post-translation";
    const text = document.createElement("div");
    text.lang = settings.targetLanguage;
    text.dir = "auto";
    text.addEventListener("click", (event) => {
      if (event.target.closest("a[href]")) {
        event.stopPropagation();
      }
    });
    const toggle = document.createElement("button");
    toggle.type = "button";
    const view = {
      record,
      translation,
      root,
      text,
      toggle,
      parts: [],
      edits: new Map(),
      showOriginal: false
    };
    // 即使译文与正文相同，下方模式也保留链接和话题的完整上下文。
    prepare(view);
    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (isCurrent(record)) {
        if (view.fallbackClip) {
          view.fallbackClip.toggleAttribute("data-ytt-post-expanded");
        } else {
          view.showOriginal = !view.showOriginal;
        }
        syncView(view);
      }
    });
    root.append(text, toggle);
    views.set(record.body, view);
    resizeObserver.observe(record.body);
    resizeObserver.observe(record.anchor);
    syncView(view);
    return true;
  }

  function reset() {
    revision++;
    run = null;
    checked = new WeakMap();
  }

  function syncRoute() {
    const next = currentRoute();
    if (next?.key !== route?.key) {
      route = next;
      reset();
      for (const view of views.values()) {
        discard(view);
      }
    }
  }

  function request(type, fields) {
    return chrome.runtime
      .sendMessage({
        type,
        routeKey: route.key,
        targetLanguage: settings.targetLanguage,
        modelId: settings.modelId,
        ...fields
      })
      .catch(() => null);
  }

  function schedule() {
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        restoreCached().catch(() => {});
      });
    }
  }

  async function restoreCached() {
    syncRoute();
    if (!route || !settings || navigating) {
      return;
    }
    for (const view of views.values()) {
      if (isCurrent(view.record)) {
        syncView(view);
      } else {
        discard(view);
      }
    }
    if (run) {
      return;
    }
    if (lookingUp) {
      lookupAgain = true;
      return;
    }
    lookingUp = true;
    const version = revision;
    const active = () => version === revision && !run && route?.key === currentRoute()?.key;
    try {
      const missing = candidates().filter(
        ({ body, text, truncated }) =>
          !views.has(body) && checked.get(body) !== `${truncated ? "1:" : "0:"}${text}`
      );
      for (const truncated of [false, true]) {
        const subset = missing.filter((record) => Boolean(record.truncated) === truncated);
        for (let index = 0; index < subset.length && active(); index += 20) {
          const batch = subset.slice(index, index + 20);
          const result = await request(codes.LOOKUP_COMMUNITY_POSTS, {
            texts: batch.map(({ text }) => text),
            ...(truncated ? { truncated: true } : {})
          });
          if (!active() || !result?.ok) {
            return;
          }
          batch.forEach((record, offset) => {
            checked.set(record.body, `${truncated ? "1:" : "0:"}${record.text}`);
            if (result.translations[offset]) {
              mount(record, result.translations[offset]);
            }
          });
        }
      }
    } finally {
      lookingUp = false;
      if (lookupAgain) {
        lookupAgain = false;
        schedule();
      }
    }
  }

  function viewportPriority({ owner }) {
    const { top, bottom, left, right } = owner.getBoundingClientRect();
    const { clientHeight: height, clientWidth: width } = document.documentElement;
    const horizontal = Math.max(0, -right, left - width);
    if (bottom > 0 && top < height) {
      return Math.abs((Math.max(0, top) + Math.min(bottom, height) - height) / 2) + horizontal;
    }
    return height + Math.max(-bottom, top - height) + horizontal;
  }

  async function translateLoaded({ includeErrorCode = false } = {}) {
    syncRoute();
    if (!route || run || navigating) {
      return;
    }
    const ordered = candidates().map((record) => ({ record, priority: viewportPriority(record) }));
    ordered.sort((a, b) => a.priority - b.priority);
    const job = {};
    run = job;
    const active = () => run === job && route?.key === currentRoute()?.key;
    try {
      await settingsRequest;
      if (!active()) {
        return;
      }
      if (!settings) {
        return { applied: 0, failed: ordered.length || 1 };
      }
      // 同正文的重复卡片共享一个请求，批量上限仍按帖子条目计算。
      const groups = new Map();
      let selected = 0;
      for (const { record } of ordered) {
        const view = views.get(record.body);
        if (view && isCurrent(view.record)) {
          continue;
        }
        if (!isCurrent(record)) {
          continue;
        }
        if (view) {
          discard(view);
        }
        const groupKey = `${record.truncated ? "1:" : "0:"}${record.text}`;
        if (!groups.has(groupKey)) {
          groups.set(groupKey, { text: record.text, truncated: Boolean(record.truncated), records: [] });
        }
        groups.get(groupKey).records.push(record);
        if (++selected >= settings.count) {
          break;
        }
      }
      const summary = { applied: 0, failed: 0 };
      const queue = groups.values();
      async function worker() {
        for (const { text, truncated, records } of queue) {
          if (!active()) {
            return;
          }
          const result = await request(codes.TRANSLATE_COMMUNITY_POST, {
            text,
            ...(truncated ? { truncated: true } : {})
          });
          if (!active()) {
            return;
          }
          const localError = YTT.Utils.localTranslationError(result?.code);
          if (localError) {
            summary.error = localError;
            if (includeErrorCode) {
              summary.errorCode = result.code;
            }
          }
          for (const record of records) {
            if (result?.ok && result.translation && mount(record, result.translation)) {
              summary.applied++;
            } else if (isCurrent(record)) {
              summary.failed++;
            }
          }
        }
      }
      await Promise.all(Array.from({ length: 3 }, worker));
      return active() ? summary : undefined;
    } finally {
      if (run === job) {
        run = null;
        // 同一批次之外的重复卡片可直接恢复刚写入的缓存。
        checked = new WeakMap();
        schedule();
      }
    }
  }

  function refreshSettings() {
    const request = chrome.runtime
      .sendMessage({ type: codes.GET_POST_SETTINGS })
      .then((next) => {
        if (settingsRequest !== request || !next?.ok) {
          return;
        }
        if (
          settings &&
          (settings.modelId !== next.modelId || settings.targetLanguage !== next.targetLanguage)
        ) {
          reset();
          for (const view of views.values()) {
            discard(view);
          }
        }
        settings = next;
        schedule();
      })
      .catch(() => {});
    settingsRequest = request;
  }

  const observer = new MutationObserver((records) => {
    if (
      route &&
      records.some(({ target, addedNodes, removedNodes }) => {
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        if (element?.closest(".ytt-post-translation, " + commentSelector)) {
          return false;
        }
        return (
          (views.size && element === document.documentElement) ||
          element?.closest(ownerSelector) ||
          [...addedNodes, ...removedNodes].some(
            (node) => node.matches?.(ownerSelector) || node.querySelector?.(ownerSelector)
          ) ||
          (element?.matches("ytd-browse, ytd-search, ytd-page-manager") && views.size)
        );
      })
    ) {
      schedule();
    }
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "hidden",
      "aria-hidden",
      "inert",
      "expanded",
      "aria-expanded",
      "collapsed",
      "can-toggle",
      "dark",
      "href",
      "target",
      "src",
      "alt"
    ]
  });

  function navigationComplete() {
    navigating = false;
    syncRoute();
    schedule();
  }
  window.addEventListener("yt-navigate-start", () => {
    navigating = true;
    reset();
  });
  window.addEventListener("yt-navigate-finish", navigationComplete);
  window.addEventListener("pageshow", navigationComplete);
  window.addEventListener("resize", schedule);
  window.addEventListener("popstate", navigationComplete);
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id) {
      return;
    }
    if (message?.type === codes.POST_SETTINGS_CHANGED) {
      refreshSettings();
    } else if (message?.type === codes.TRANSLATION_CACHE_CHANGED) {
      reset();
      schedule();
    }
  });

  YTT.CommunityPostTranslation = Object.freeze({ translateLoaded, refreshUILanguage });
  syncRoute();
  refreshSettings();
})();
