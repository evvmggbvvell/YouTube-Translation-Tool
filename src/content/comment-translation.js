(function () {
  "use strict";

  const { GET_COMMENT_SETTINGS, COMMENT_SETTINGS_CHANGED, TRANSLATE_COMMENT, MESSAGE_PORT_CLOSED } =
    YTT.Messages;
  const commentSelector = "ytd-comment-view-model, ytd-comment-renderer";
  const bodySelector = ":is(" + commentSelector + ") #content-text";
  const communityComments = "ytd-backstage-post-thread-renderer, ytd-post-thread-renderer";
  const engagementPanel = "ytd-engagement-panel-section-list-renderer";
  const shortsPanelExpanded = "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED";
  const shortsPanelSelector =
    `ytd-shorts ${engagementPanel}[target-id="engagement-panel-comments-section"]` +
    `[visibility="${shortsPanelExpanded}"]`;
  const hiddenSelector = '[hidden], [aria-hidden="true"], [inert]';
  const concurrency = 3;
  const states = new Map();
  const jobs = new Map();
  const addedBodies = new Set();
  const observedRoots = new Set();
  const queue = [];
  let running = 0;
  let settings;
  let loadingSettings;
  let route = currentRoute();
  let shortsBatch;
  let reconcileFrame = 0;

  function currentRoute() {
    return YTT.Utils.commentRoute(new URL(location.href), { includeShorts: true });
  }

  function panelIsVisible(panel) {
    return !panel.closest(hiddenSelector) && panel.checkVisibility({ visibilityProperty: true });
  }

  function shortsCommentPanel(body) {
    const panel = body.closest(engagementPanel);
    return panel?.matches(shortsPanelSelector) && panelIsVisible(panel) ? panel : null;
  }

  function commentRoot(body) {
    const comments = body.closest("ytd-comments");
    if (route?.shorts) {
      const panel = shortsCommentPanel(body);
      return panel?.contains(comments) ? comments : null;
    }
    return (
      comments || (route?.postId && body.closest(communityComments + ", ytd-item-section-renderer"))
    );
  }

  function warn(code, status) {
    // 只记录错误类别和 HTTP 状态，避免把评论、响应正文或凭据带入日志。
    console.warn("[YTT 评论翻译]", code, Number.isInteger(status) ? status : "");
  }

  function visibleTextEnd(node, range, bottom) {
    range.selectNodeContents(node);
    if (range.getBoundingClientRect().bottom <= bottom) {
      return node.length;
    }
    let low = 0;
    let high = node.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      range.setEnd(node, mid);
      if (range.getBoundingClientRect().bottom <= bottom) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    return low;
  }

  function readText(body, visibleBottom) {
    const parts = [];
    const range = visibleBottom === undefined ? null : document.createRange();
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (range) {
          const end = visibleTextEnd(node, range, visibleBottom);
          parts.push(node.data.slice(0, end));
          if (end < node.length) {
            break;
          }
        } else {
          parts.push(node.data);
        }
      } else if (node.tagName === "BR") {
        parts.push("\n");
      } else if (node.tagName === "IMG") {
        if (range && node.getBoundingClientRect().bottom > visibleBottom) {
          break;
        }
        parts.push(node.alt);
      }
    }
    return parts.join("").trim();
  }

  function commentId(owner) {
    const id = owner.getAttribute("comment-id") || owner.getAttribute("data-comment-id");
    if (id && !route?.shorts) {
      return id;
    }
    const permalink = owner.querySelector(
      '#published-time-text a[href*="lc="], a#published-time-text[href*="lc="]'
    );
    if (permalink?.closest(commentSelector) === owner) {
      const url = new URL(permalink.href, location.href);
      const permalinkId = url.searchParams.get("lc");
      // Shorts 的侧栏可跨视频复用。用单条评论的永久链接核对它所属的视频。
      if (
        route?.shorts &&
        YTT.Utils.commentRoute(url, { includeShorts: true })?.videoId !== route.videoId
      ) {
        return null;
      }
      return permalinkId;
    }
    return null;
  }

  function jobKey(id, original) {
    return id ? JSON.stringify([id, original]) : null;
  }

  const expanderStates = new Map();
  const expanderResize = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      syncPreview(expanderStates.get(target));
    }
  });

  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const paragraphBreak = /(\r?\n(?:[ \t]*\r?\n)+)/;
  const lineBreak = /(\r?\n)/;

  function previewText(original, visible, translation) {
    const separator = paragraphBreak.test(original) ? paragraphBreak : lineBreak;
    const source = original.split(separator);
    const translated = translation.split(separator);
    if (!visible || visible === original || source.length !== translated.length) {
      // 段落结构变化时，只显示译文开头的简短预览。
      const opening = translation.split(/\r?\n/, 1)[0];
      const sentence = opening.match(/^.*?[。！？]|^.*?[.!?](?=\s|$)/u)?.[0] || opening;
      const units = [...graphemes.segment(sentence)];
      return (
        units
          .slice(0, 64)
          .map(({ segment }) => segment)
          .join("")
          .trimEnd() + "…"
      );
    }

    let remaining = visible.length;
    const parts = [];
    for (let index = 0; index < source.length && remaining > 0; index += 2) {
      const paragraph = source[index];
      if (index > 0) {
        parts.push(translated[index - 1]);
      }
      if (remaining >= paragraph.length) {
        parts.push(translated[index]);
      } else {
        const visibleUnits = [...graphemes.segment(paragraph.slice(0, remaining))].length;
        const sourceUnits = [...graphemes.segment(paragraph)].length;
        const units = [...graphemes.segment(translated[index])];
        const count = Math.max(1, Math.floor((visibleUnits / sourceUnits) * units.length));
        parts.push(
          units
            .slice(0, count)
            .map(({ segment }) => segment)
            .join("")
        );
      }
      remaining -= paragraph.length + (source[index + 1]?.length || 0);
    }
    return parts.join("").trimEnd() + "…";
  }

  function syncPreview(state) {
    if (!state) {
      return;
    }
    const { expander, content, body, view } = state;
    const height = content.getBoundingClientRect().height;
    const covered = body.getAttribute("data-ytt-comment-replaced") === "expander";
    content.toggleAttribute("data-ytt-comment-covered-content", covered);
    const offset = covered ? height + "px" : "";
    if (content.style.getPropertyValue("--ytt-comment-covered-height") !== offset) {
      content.style.setProperty("--ytt-comment-covered-height", offset);
    }

    const more = expander.querySelector("#more, #expand");
    const less = expander.querySelector("#less, #collapse");
    const shown = (button) => button?.checkVisibility({ visibilityProperty: true });
    const collapsed =
      !shown(less) &&
      (shown(more) ||
        (expander.hasAttribute("collapsed") && content.scrollHeight > content.clientHeight));
    const preview = view.querySelector(".ytt-comment-translation-preview");
    if (collapsed && preview && height) {
      const bottom = Math.min(
        content.getBoundingClientRect().bottom,
        body.getBoundingClientRect().bottom
      );
      const visible = readText(body, bottom + 1);
      const translation = state.job.translation;
      const text = previewText(state.original, visible, translation);
      if (preview.textContent !== text) {
        preview.textContent = text;
      }
    }
    view.toggleAttribute("data-ytt-comment-preview", Boolean(collapsed && preview && height));
  }

  function commentExpander(body, owner) {
    const expander = body.closest("ytd-expander, ytd-text-inline-expander");
    return expander?.closest(commentSelector) === owner ? expander : undefined;
  }

  function translationAnchor(state) {
    const { expander, body, content } = state;
    if (!expander) {
      return body;
    }

    const controls = [...expander.querySelectorAll("#more, #less, #expand, #collapse")].filter(
      (control) => commentExpander(control, state.owner) === expander
    );
    if (
      expander.contains(content) &&
      controls.some((control) => control.checkVisibility({ visibilityProperty: true }))
    ) {
      // 找到正文与原生按钮分开的层级，译文放在正文裁剪区域之外。
      for (let anchor = content; anchor !== expander; anchor = anchor.parentElement) {
        if (
          controls.every(
            (control) =>
              anchor.parentElement.contains(control) &&
              !anchor.contains(control) &&
              anchor.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING
          )
        ) {
          return anchor;
        }
      }
    }
    return expander;
  }

  function placeView(state) {
    const anchor = translationAnchor(state);
    if (anchor.nextElementSibling !== state.view) {
      anchor.after(state.view);
    }
  }

  function discard(state) {
    if (state.expander) {
      state.expanderObserver.disconnect();
      expanderResize.unobserve(state.content);
      expanderStates.delete(state.content);
      state.content.removeAttribute("data-ytt-comment-covered-content");
      state.content.style.removeProperty("--ytt-comment-covered-height");
    }
    state.body.removeAttribute("data-ytt-comment-replaced");
    state.view.remove();
    states.delete(state.body);
    state.job.views.delete(state);
  }

  function clearComments() {
    stopShortsBatch();
    observer.disconnect();
    observedRoots.clear();
    addedBodies.clear();
    jobs.clear();
    for (const job of queue) {
      job.finish("cancelled");
    }
    queue.length = 0;
    for (const state of states.values()) {
      discard(state);
    }
  }

  function syncRoute() {
    const next = currentRoute();
    if (next?.key !== route?.key || next?.shorts !== route?.shorts) {
      route = next;
      clearComments();
    }
  }

  function isCurrent(state) {
    return (
      !state.body.closest(hiddenSelector) &&
      states.get(state.body) === state &&
      state.body.isConnected &&
      commentRoot(state.body) &&
      state.body.closest(commentSelector) === state.owner &&
      commentExpander(state.body, state.owner) === state.expander &&
      commentId(state.owner) === state.id &&
      readText(state.body) === state.original
    );
  }

  const observer = new MutationObserver((records) => {
    if (jobs.size) {
      for (const record of records) {
        if (route?.shorts) {
          // 虚拟列表可以保留正文元素，只更新文本或永久链接。
          const target =
            record.target.nodeType === Node.ELEMENT_NODE
              ? record.target
              : record.target.parentElement;
          const changed =
            target?.closest(bodySelector) ||
            (record.attributeName === "href" &&
              target?.closest(commentSelector)?.querySelector("#content-text"));
          if (changed) {
            addedBodies.add(changed);
          }
        }
        for (const node of record.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) {
            continue;
          }
          if (node.matches(bodySelector)) {
            addedBodies.add(node);
          }
          for (const body of node.querySelectorAll(bodySelector)) {
            addedBodies.add(body);
          }
        }
      }
    }
    if (reconcileFrame) {
      return;
    }
    reconcileFrame = requestAnimationFrame(() => {
      reconcileFrame = 0;
      syncRoute();
      if ([...observedRoots].some((root) => !root.isConnected)) {
        observer.disconnect();
        for (const root of observedRoots) {
          if (!root.isConnected) {
            observedRoots.delete(root);
          } else {
            observeComments(root);
          }
        }
      }
      for (const state of states.values()) {
        if (!isCurrent(state)) {
          discard(state);
        } else {
          placeView(state);
        }
      }
      for (const body of addedBodies) {
        if (
          !body.isConnected ||
          !body.matches(bodySelector) ||
          !commentRoot(body) ||
          (route?.shorts && body.closest(hiddenSelector)) ||
          states.has(body)
        ) {
          continue;
        }
        const owner = body.closest(commentSelector);
        const id = owner && commentId(owner);
        const original = id && readText(body);
        const job = original && jobs.get(jobKey(id, original));
        if (job) {
          mount(body, owner, id, original, job);
        }
      }
      addedBodies.clear();
    });
  });

  function observeComments(root) {
    const options = { subtree: true, childList: true, characterData: true };
    if (route?.shorts) {
      options.attributeFilter = ["href", "comment-id", "data-comment-id", "hidden", "aria-hidden"];
      const panel = shortsCommentPanel(root);
      if (panel) {
        observer.observe(panel, { attributeFilter: ["visibility", "hidden", "aria-hidden"] });
      }
    }
    observer.observe(root, options);
    if (root.parentNode && !observedRoots.has(root.parentNode)) {
      observer.observe(root.parentNode, { childList: true });
    }
  }

  function mount(body, owner, id, original, job) {
    const view = document.createElement("div");
    view.className = "ytt-comment-translation";
    const state = { owner, body, id, original, job, view, showOriginal: false };
    const expander = commentExpander(body, owner);
    if (expander) {
      const content = body.closest("#content") || body;
      state.expander = expander;
      state.content = expander.contains(content) ? content : body;
      state.expanderObserver = new MutationObserver(() => {
        placeView(state);
        syncPreview(state);
      });
      state.expanderObserver.observe(expander, {
        subtree: true,
        attributes: true,
        attributeFilter: ["collapsed", "expanded", "hidden", "aria-expanded"]
      });
      expanderStates.set(state.content, state);
      expanderResize.observe(state.content);
    }
    placeView(state);
    states.set(body, state);
    job.views.add(state);
    const root = commentRoot(body);
    if (!observedRoots.has(root)) {
      observedRoots.add(root);
      observeComments(root);
    }
    render(state);
  }

  function commentTypography(body) {
    // 原生正文可能在带独立字体样式的内层 span 中；跳过链接和局部强调样式。
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    let source = body;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (node.data.trim() && parent && !parent.closest("a, b, strong, i, em, code")) {
        source = parent;
        break;
      }
    }
    const computed = getComputedStyle(source);
    return {
      fontFamily: computed.fontFamily,
      fontSize: computed.fontSize,
      fontWeight: computed.fontWeight,
      fontStyle: computed.fontStyle,
      lineHeight: computed.lineHeight,
      letterSpacing: computed.letterSpacing,
      wordSpacing: computed.wordSpacing
    };
  }

  function syncLabel(state) {
    const { phase, code } = state.job;
    const label = phase === "pending" ? state.view.firstChild : state.view.querySelector("button");
    if (!label) {
      return;
    }
    const locale = YTT.UILanguage;
    const text =
      phase === "pending"
        ? locale?.text("common.status.translating") || "Translating"
        : phase === "error"
          ? locale?.text("comment.action.retryTranslation") || "Translation failed · Retry"
          : state.showOriginal
            ? locale?.text("common.action.showTranslation") || "Show translation"
            : locale?.text("common.action.showOriginal") || "Show original";
    if (label.textContent !== text) {
      label.textContent = text;
    }
    if (phase === "error") {
      label.title = YTT.Utils.localTranslationError(code);
      state.view.querySelector(".ytt-resource-link")?.remove();
      YTT.LocalResourceActions?.link(state.view, code, "comment");
    }
  }

  function refreshUILanguage() {
    for (const state of states.values()) {
      if (state.view.isConnected) {
        syncLabel(state);
      }
    }
  }

  function render(state) {
    const { body, view, job } = state;
    const { phase } = job;
    const typography = phase === "done" ? commentTypography(body) : null;
    const replace = phase === "done" && settings.commentDisplayMode === "replace";
    if (replace && !state.showOriginal) {
      body.setAttribute("data-ytt-comment-replaced", state.expander ? "expander" : "");
    } else {
      body.removeAttribute("data-ytt-comment-replaced");
    }
    view.dataset.phase = phase;
    view.toggleAttribute("data-ytt-comment-show-original", replace && state.showOriginal);
    view.replaceChildren();

    if (phase === "pending") {
      view.append(document.createTextNode(""));
    } else if (phase === "error") {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.addEventListener("click", (event) => {
        event.stopPropagation();
        syncRoute();
        if (isCurrent(state) && job.phase === "error") {
          enqueue(job);
          setTimeout(pump, 0);
        }
      });
      view.append(retry);
    } else {
      const translation = document.createElement("div");
      translation.className = "ytt-comment-translation-text";
      translation.textContent = job.translation;
      translation.lang = settings.commentTargetLanguage;
      Object.assign(translation.style, typography);
      view.append(translation);
      if (state.expander) {
        const preview = document.createElement("div");
        preview.className = "ytt-comment-translation-text ytt-comment-translation-preview";
        preview.lang = translation.lang;
        Object.assign(preview.style, typography);
        view.append(preview);
      }
      if (replace) {
        const originalToggle = document.createElement("button");
        originalToggle.type = "button";
        originalToggle.addEventListener("click", (event) => {
          event.stopPropagation();
          syncRoute();
          if (!isCurrent(state)) {
            return;
          }
          state.showOriginal = !state.showOriginal;
          render(state);
          view.querySelector("button").focus();
        });
        view.append(originalToggle);
      }
    }
    syncLabel(state);
    if (state.expander) {
      syncPreview(state);
    }
  }

  function refreshSettings() {
    const update = Promise.resolve()
      .then(() => chrome.runtime.sendMessage({ type: GET_COMMENT_SETTINGS }))
      .then((response) => {
        if (loadingSettings !== update) {
          return;
        }
        if (!response?.ok || !response.settings) {
          warn(response?.code || "COMMENT_SETTINGS_UNAVAILABLE");
          return;
        }
        const previous = settings;
        settings = response.settings;
        document.documentElement.toggleAttribute(
          "data-ytt-hide-native-comment-translation",
          settings.hideNativeCommentTranslation
        );
        if (
          previous &&
          (previous.commentTargetLanguage !== settings.commentTargetLanguage ||
            previous.modelId !== settings.modelId)
        ) {
          clearComments();
        } else if (previous && previous.commentDisplayMode !== settings.commentDisplayMode) {
          for (const state of states.values()) {
            if (state.job.phase === "done") {
              state.showOriginal = false;
              render(state);
            }
          }
        }
      })
      .catch(() => warn(MESSAGE_PORT_CLOSED))
      .finally(() => {
        if (loadingSettings === update) {
          loadingSettings = null;
        }
      });
    loadingSettings = update;
    return update;
  }

  function renderJob(job) {
    for (const state of job.views) {
      if (isCurrent(state)) {
        render(state);
      } else {
        discard(state);
      }
    }
  }

  function enqueue(job, batch) {
    job.batch = batch;
    job.phase = "pending";
    job.result = new Promise((resolve) => {
      job.finish = resolve;
    });
    renderJob(job);
    queue.push(job);
  }

  async function translate(job) {
    let response;
    try {
      response = await chrome.runtime.sendMessage({
        type: TRANSLATE_COMMENT,
        modelId: job.modelId,
        targetLanguage: job.targetLanguage,
        text: job.original,
        commentId: job.commentId,
        videoId: job.videoId,
        postId: job.postId
      });
    } catch (error) {
      response = { ok: false, code: MESSAGE_PORT_CLOSED };
    }
    syncRoute();
    if (response?.ok && typeof response.translation === "string" && response.translation.trim()) {
      job.phase = "done";
      job.translation = response.translation;
    } else {
      job.phase = "error";
      job.code = response?.code;
      warn(response?.code || MESSAGE_PORT_CLOSED, response?.status);
    }
    renderJob(job);
  }

  function pump() {
    syncRoute();
    while (running < concurrency && queue.length) {
      const job = queue.shift();
      if (
        job.batch
          ? !checkShortsBatch(job.batch)
          : (route?.shorts || !job.key) && ![...job.views].some(isCurrent)
      ) {
        cancelJob(job);
        continue;
      }
      job.batch = undefined;
      running++;
      const finish = job.finish;
      translate(job)
        .then(
          () => finish(job.phase),
          () => {
            job.phase = "error";
            finish(job.phase);
          }
        )
        .finally(() => {
          running--;
          if (shortsBatch?.jobs.has(job)) {
            reportShortsBatch(shortsBatch);
          }
          pump();
        });
    }
  }

  function activeShortsPanel() {
    const panels = [...document.querySelectorAll(shortsPanelSelector)].filter(panelIsVisible);
    if (panels.length < 2) {
      return panels[0];
    }
    return panels.find((panel) => loadedShortsCandidates(panel).length) || panels[0];
  }

  function loadedShortsCandidates(panel) {
    return [...panel.querySelectorAll(bodySelector)].filter((body) => {
      const element = body.hasAttribute("data-ytt-comment-replaced")
        ? states.get(body)?.view
        : body;
      return (
        body.closest(engagementPanel) === panel &&
        panel.contains(body.closest("ytd-comments")) &&
        !body.closest(hiddenSelector) &&
        element?.checkVisibility({ visibilityProperty: true }) &&
        commentId(body.closest(commentSelector))
      );
    });
  }

  function viewportCandidates() {
    if (!route) {
      return [];
    }
    const seen = new Set();
    const visible = [];
    const below = [];
    const { clientWidth, clientHeight } = document.documentElement;
    for (const body of document.querySelectorAll(bodySelector)) {
      const owner = body.closest(commentSelector);
      const element = body.hasAttribute("data-ytt-comment-replaced")
        ? states.get(body)?.view
        : body;
      if (
        !commentRoot(body) ||
        seen.has(owner) ||
        !element?.checkVisibility({ visibilityProperty: true })
      ) {
        continue;
      }
      const rect = element.getBoundingClientRect();
      const ownerRect = owner.getBoundingClientRect();
      const top = ownerRect.height ? Math.max(rect.top, ownerRect.top) : rect.top;
      const bottom = ownerRect.height ? Math.min(rect.bottom, ownerRect.bottom) : rect.bottom;
      if (
        !rect.width ||
        bottom <= Math.max(top, 0) ||
        rect.right <= 0 ||
        rect.left >= clientWidth
      ) {
        continue;
      }
      seen.add(owner);
      if (top < clientHeight) {
        visible.push(body);
      } else if (visible.length) {
        below.push(body);
      }
    }
    return visible.concat(below);
  }

  function collectJobs(candidates, limit, batch) {
    let added = 0;
    let failed = false;
    let existing = false;
    const results = new Set();
    for (const body of candidates) {
      const owner = body.closest(commentSelector);
      if (!body.isConnected || !body.matches(bodySelector) || !owner || !commentRoot(body)) {
        continue;
      }
      const original = readText(body);
      const id = commentId(owner);
      if (!original || (batch && !id)) {
        continue;
      }

      const key = jobKey(id, original);
      const existing = states.get(body);
      const current = existing && isCurrent(existing);
      if (existing && !current) {
        discard(existing);
      }
      const cached = current ? existing.job : key && jobs.get(key);
      if (cached) {
        if (!current) {
          mount(body, owner, id, original, cached);
        }
        existing ||= cached.phase === "done";
        failed ||= cached.phase === "error";
        if (cached.phase === "pending") {
          results.add(cached.result);
        }
        continue;
      }

      const job = {
        key,
        commentId: id,
        videoId: route.videoId,
        postId: route.postId,
        original,
        targetLanguage: settings.commentTargetLanguage,
        modelId: settings.modelId,
        phase: "pending",
        views: new Set()
      };
      if (key) {
        jobs.set(key, job);
      }
      batch?.jobs.add(job);
      enqueue(job, batch);
      mount(body, owner, id, original, job);
      results.add(job.result);
      added++;
      if (added === limit) {
        break;
      }
    }
    if (added) {
      setTimeout(pump, 0);
    }
    return { failed, existing, results };
  }

  function cancelJob(job) {
    job.batch = undefined;
    if (job.key && jobs.get(job.key) === job) {
      jobs.delete(job.key);
    }
    for (const state of job.views) {
      discard(state);
    }
    job.finish("cancelled");
  }

  function stopShortsBatch(result) {
    const batch = shortsBatch;
    if (!batch) {
      return;
    }
    shortsBatch = undefined;
    batch.observer.disconnect();
    cancelAnimationFrame(batch.frame);
    for (let index = queue.length - 1; index >= 0; index--) {
      if (queue[index].batch === batch) {
        const [job] = queue.splice(index, 1);
        cancelJob(job);
      }
    }
    batch.finish(result);
  }

  function checkShortsBatch(batch) {
    if (shortsBatch !== batch) {
      return false;
    }
    if (
      !batch.panel.isConnected ||
      !batch.panel.matches(shortsPanelSelector) ||
      !panelIsVisible(batch.panel)
    ) {
      stopShortsBatch("panel-closed");
      return false;
    }
    return true;
  }

  function reportShortsBatch(batch) {
    if (!checkShortsBatch(batch)) {
      return;
    }
    let translated = 0;
    let failed = 0;
    for (const job of batch.jobs) {
      translated += Number(job.phase === "done");
      failed += Number(job.phase === "error");
    }
    if (translated + failed === batch.limit) {
      stopShortsBatch(failed ? (translated ? "partial" : "error") : "done");
      return;
    }
    batch.report({
      translated,
      failed,
      pending: batch.jobs.size - translated - failed,
      limit: batch.limit
    });
  }

  function collectShortsBatch(batch) {
    syncRoute();
    if (!checkShortsBatch(batch) || batch.jobs.size >= batch.limit) {
      return;
    }
    collectJobs(loadedShortsCandidates(batch.panel), batch.limit - batch.jobs.size, batch);
    reportShortsBatch(batch);
  }

  async function translateShortsLoaded(report) {
    if (shortsBatch) {
      return shortsBatch.result;
    }
    const panel = activeShortsPanel();
    if (!panel) {
      return "panel-closed";
    }
    const { promise: result, resolve: finish } = Promise.withResolvers();
    const batch = { panel, limit: 0, jobs: new Set(), result, finish, report, frame: 0 };
    shortsBatch = batch;
    batch.observer = new MutationObserver((records) => {
      if (!checkShortsBatch(batch)) {
        return;
      }
      // 同一轮 DOM 更新里的关闭再打开也会结束旧批次。
      if (
        records.some(
          ({ target, attributeName, oldValue, removedNodes }) =>
            (target === panel &&
              attributeName === "visibility" &&
              oldValue !== shortsPanelExpanded) ||
            [...removedNodes].some((node) => node.contains(panel))
        )
      ) {
        stopShortsBatch();
        return;
      }
      if (
        batch.frame ||
        batch.jobs.size >= batch.limit ||
        !records.some(({ target }) => panel.contains(target))
      ) {
        return;
      }
      batch.frame = requestAnimationFrame(() => {
        batch.frame = 0;
        collectShortsBatch(batch);
      });
    });
    batch.observer.observe(panel, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeOldValue: true,
      attributeFilter: ["visibility", "href", "hidden", "aria-hidden", "inert", "class", "style"]
    });
    for (let parent = panel.parentElement; parent; parent = parent.parentElement) {
      batch.observer.observe(parent, {
        childList: true,
        attributeFilter: ["hidden", "aria-hidden", "inert", "class", "style"]
      });
    }
    if (!settings || loadingSettings) {
      await (loadingSettings || refreshSettings());
    }
    syncRoute();
    if (checkShortsBatch(batch)) {
      if (!settings) {
        stopShortsBatch("error");
      } else {
        batch.limit = settings.commentBatchSize;
        collectShortsBatch(batch);
      }
    }
    return result;
  }

  async function translateLoaded(report = () => {}) {
    syncRoute();
    if (!route) {
      return "unsupported";
    }
    if (route.shorts) {
      return translateShortsLoaded(report);
    }
    const requestedRoute = route;
    // 保留播放页和社区帖点击时的视口顺序。
    const candidates = viewportCandidates();
    if (!settings || loadingSettings) {
      await (loadingSettings || refreshSettings());
    }
    syncRoute();
    if (requestedRoute !== route) {
      return;
    }
    if (!settings) {
      return "error";
    }
    const { failed, existing, results } = collectJobs(candidates, settings.commentBatchSize);
    const phases = await Promise.all(results);
    if (requestedRoute !== route) {
      return;
    }
    const success = existing || phases.includes("done");
    if (failed || phases.includes("error")) {
      return success ? "partial" : "error";
    }
    return success ? "done" : "empty";
  }

  YTT.CommentTranslation = {
    translateLoaded,
    refreshUILanguage,
    hasViewportCandidates: () => {
      syncRoute();
      if (route?.shorts) {
        const panel = activeShortsPanel();
        return Boolean(panel && loadedShortsCandidates(panel).length);
      }
      return viewportCandidates().length > 0;
    }
  };
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id === chrome.runtime.id && message?.type === COMMENT_SETTINGS_CHANGED) {
      if (message.translationIdentityChanged) {
        clearComments();
      }
      refreshSettings();
    }
  });
  window.addEventListener("yt-navigate-start", () => stopShortsBatch());
  window.addEventListener("pagehide", () => stopShortsBatch());
  window.addEventListener("yt-navigate-finish", syncRoute);
  window.addEventListener("popstate", () => {
    stopShortsBatch();
    syncRoute();
  });
  window.addEventListener("pageshow", syncRoute);
  window.navigation?.addEventListener("currententrychange", syncRoute);
  refreshSettings();
})();
