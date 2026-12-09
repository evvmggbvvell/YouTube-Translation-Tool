(function () {
  "use strict";

  const panelSelector =
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-macro-markers-description-chapters"][visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]';
  const tabSelector = ".ytChipBarViewModelChipBarScrollContainer[role=tablist]";
  const nativeTabs = "button[role=tab]";
  const subtitleRow = "transcript-segment-view-model";
  const subtitleTimestamp = ":scope > .ytwTranscriptSegmentViewModelTimestamp";
  const searchSelector = "yt-search-input-view-model textarea";
  const scrollDelay = 120;
  const panelViews = [
    {
      kind: "timeline",
      content: 'yt-section-list-renderer[data-target-id="PAtimeline_view"][panel-content-visible]',
      rows: subtitleRow
    },
    {
      kind: "chapters",
      content: "ytd-macro-markers-list-renderer[panel-content-visible]",
      scrolling: ":scope > #contents",
      rows: "ytd-macro-markers-list-item-renderer"
    },
    {
      kind: "transcript",
      content:
        'yt-section-list-renderer[data-target-id="PAmodern_transcript_view"][panel-content-visible]',
      scrolling: ":scope > .ytSectionListRendererContents",
      rows: subtitleRow
    }
  ];

  function panelDebugEnabled() {
    return document.documentElement?.matches("[data-ytt-panel-debug], [data-yst-panel-debug]");
  }

  function timestamp(text) {
    const value = text?.trim() || "";
    if (!/^(?:\d+:)?\d+:[0-5]\d$/.test(value)) {
      return null;
    }
    return value.split(":").reduce((total, part) => total * 60 + Number(part), 0) * 1000;
  }

  function normalize(text) {
    return text
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s\p{P}]/gu, "");
  }

  function matchCues(cues, startMs, endMs, text, skip) {
    const source = normalize(text);
    if (!source || !Number.isFinite(startMs)) {
      skip?.("empty-normalized-text");
      return null;
    }
    // 原生时间戳通常只显示到秒。允许取整误差，同时要求整行原文与连续 Cue 一致。
    const tolerance = 1000;
    const limit = Math.min(startMs + 30000, (endMs ?? Infinity) + tolerance);
    let low = 0;
    let high = cues.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (cues[middle].startMs < startMs - tolerance) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    let match = null;
    for (
      let first = low;
      first < cues.length && cues[first].startMs < startMs + tolerance;
      first++
    ) {
      let combined = "";
      for (let end = first; end < cues.length && end < first + 32; end++) {
        const cue = cues[end];
        if (cue.startMs >= limit || (endMs != null && cue.endMs > limit)) {
          break;
        }
        const segment = normalize(cue.text);
        if (!segment) {
          break;
        }
        combined += segment;
        if (!source.startsWith(combined)) {
          break;
        }
        if (combined === source) {
          if (match) {
            skip?.("ambiguous-cue-match");
            return null;
          }
          match = cues.slice(first, end + 1);
          break;
        }
      }
    }
    if (!match) {
      skip?.(
        low === cues.length || cues[low].startMs >= startMs + tolerance
          ? "no-cue-start-in-window"
          : "cue-text-or-range-mismatch"
      );
    }
    return match;
  }

  class NativePanelTranslation {
    constructor(options) {
      this.options = options;
      this.context = {};
      this.edits = new Map();
      this.enabled = false;
      this.subtitleDemand = false;
      this.chapterTranslations = new Map();
      this.chapterRequests = new Set();
      this.refresh = this.refresh.bind(this);
      this.onScroll = this.onScroll.bind(this);
    }

    setContext(videoId, modelId, targetLanguage, reset = false) {
      const previous = this.context;
      if (
        reset ||
        videoId !== previous.videoId ||
        modelId !== previous.modelId ||
        targetLanguage !== previous.targetLanguage
      ) {
        this.context = { videoId, modelId, targetLanguage };
        this.chapterTranslations.clear();
        this.chapterRequests.clear();
        this.clearView();
        if (videoId !== previous.videoId) {
          this.enabled = false;
          this.detach();
        }
      }
      this.discover();
    }

    discover() {
      const { videoId } = this.context;
      if (!this.watch?.isConnected || this.watch.getAttribute("video-id") !== videoId) {
        this.watch = videoId && document.querySelector(`ytd-watch-flexy[video-id="${videoId}"]`);
      }
      const root = (chrome.runtime?.id && this.watch?.querySelector(panelSelector)) || null;
      if (root === this.root) {
        return;
      }
      this.detach();
      if (root && videoId === this.options.getVideoId()) {
        this.root = root;
        this.observer = new MutationObserver((changes) => {
          if (
            changes.some(
              ({ type, target }) =>
                !this.button?.contains(target) &&
                (type !== "characterData" || this.edits.get(target)?.translated !== target.data)
            )
          ) {
            if (this.edits.size && panelDebugEnabled()) {
              for (const [node, edit] of this.edits) {
                if (node.data !== edit.translated || edit.key() !== edit.currentKey) {
                  (this.nativeChangedNodes ??= new Set()).add(node);
                }
              }
            }
            this.refresh();
          }
        });
        this.observer.observe(root, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: [
            "aria-selected",
            "visibility",
            "panel-content-visible",
            "hidden",
            "href",
            "data-target-id"
          ]
        });
        this.refresh();
      }
    }

    detach() {
      this.observer?.disconnect();
      this.clearView();
      this.button?.remove();
      this.bar?.parentElement?.classList.remove("ytt-native-translation-bar");
      this.button = this.bar = this.root = null;
    }

    mountButton(bar) {
      this.button?.remove();
      this.bar?.parentElement?.classList.remove("ytt-native-translation-bar");
      this.bar = bar;
      this.button = null;
      if (!bar) {
        return;
      }
      const button = document.createElement("button");
      button.dir = "auto";
      button.type = "button";
      button.className = "ytt-native-translation-toggle";
      button.style.setProperty(
        "--ytt-native-translate-icon",
        `url("${chrome.runtime.getURL("icons/player-translate.svg")}")`
      );
      button.addEventListener("click", () => {
        if (!this.activeRoot() || button !== this.button) {
          const diagnostic = this.startDiagnostic();
          diagnostic?.skip("stale-button-or-panel");
          this.logDiagnostic(diagnostic);
          return;
        }
        this.enabled = !this.enabled;
        this.refresh();
      });
      bar.parentElement.classList.add("ytt-native-translation-bar");
      this.button = button;
      this.refreshUILanguage();
      bar.after(button);
    }

    refreshUILanguage() {
      if (!this.button) {
        return;
      }
      const locale = YTT.UILanguage;
      const label = locale?.text("common.action.translate") || "Translate";
      if (this.button.textContent !== label) {
        this.button.textContent = label;
      }
      const accessibleLabel =
        locale?.text("nativePanel.action.translateVideoContents") ||
        "Translate content in this video";
      if (this.button.getAttribute("aria-label") !== accessibleLabel) {
        this.button.setAttribute("aria-label", accessibleLabel);
      }
    }

    activeRoot() {
      return (
        this.root?.isConnected &&
        this.root.matches(panelSelector) &&
        this.root.closest("ytd-watch-flexy")?.getAttribute("video-id") === this.context.videoId &&
        this.context.videoId === this.options.getVideoId()
      );
    }

    startDiagnostic() {
      if (!panelDebugEnabled()) {
        return null;
      }
      const skipped = {};
      return {
        summary: {
          enabled: this.enabled,
          tab: null,
          detectedRows: 0,
          observerVisibleRows: 0,
          visibleRows: 0,
          matchedRows: 0,
          matchedCues: 0,
          validTranslations: 0,
          replacedNodes: 0,
          restoredNodes: 0,
          nativeChangedNodes: this.nativeChangedNodes?.size || 0,
          skipped
        },
        skip: (reason, count = 1) => {
          if (count > 0) {
            skipped[reason] = (skipped[reason] || 0) + count;
          }
        }
      };
    }

    logDiagnostic(diagnostic) {
      if (!diagnostic) {
        return;
      }
      this.nativeChangedNodes?.clear();
      const snapshot = JSON.stringify({
        ...diagnostic.summary,
        session: this.options.getSubtitleDiagnostic?.()
      });
      if (snapshot !== this.lastDiagnostic) {
        this.lastDiagnostic = snapshot;
        console.info("[YTT 面板诊断]", snapshot);
      }
    }

    activeView(diagnostic) {
      if ((!this.enabled && !diagnostic) || !this.activeRoot()) {
        diagnostic?.skip("inactive-panel");
        return null;
      }
      const tabs = [...(this.bar?.querySelectorAll(nativeTabs) || [])];
      const selected = tabs.filter((tab) => tab.getAttribute("aria-selected") === "true");
      if (tabs.length !== panelViews.length || selected.length !== 1) {
        diagnostic?.skip("tab-selection-unresolved");
        return null;
      }
      const layout = panelViews[tabs.indexOf(selected[0])];
      if (diagnostic) {
        diagnostic.summary.tab = layout.kind;
      }
      if (!this.enabled) {
        diagnostic?.skip("toggle-off");
        return null;
      }
      const container = this.root.querySelector(layout.content);
      const scrollRoot = layout.scrolling ? container?.querySelector(layout.scrolling) : container;
      if (!scrollRoot || container.hidden) {
        diagnostic?.skip(!container ? "view-selector-miss" : "view-hidden-or-no-scroll-root");
        return null;
      }
      return {
        kind: layout.kind,
        container,
        scrollRoot,
        selector: layout.rows
      };
    }

    refresh() {
      if (!this.activeRoot()) {
        this.detach();
        return;
      }
      const candidate = this.root.querySelector("chip-bar-view-model > " + tabSelector);
      const bar =
        candidate?.querySelectorAll(nativeTabs).length === panelViews.length ? candidate : null;
      if (bar !== this.bar || (bar && !this.button?.isConnected)) {
        this.mountButton(bar);
      }
      this.button?.setAttribute("aria-pressed", String(this.enabled));
      const diagnostic = this.startDiagnostic();
      const next = this.activeView(diagnostic);
      if (next?.scrollRoot !== this.view?.scrollRoot || next?.kind !== this.view?.kind) {
        const restored = this.clearView(false);
        if (diagnostic) {
          diagnostic.summary.restoredNodes = restored;
        }
        if (next) {
          this.attachView(next);
        }
      }
      this.syncDemand();
      if (this.view) {
        this.observeRows();
        this.scheduleRender();
      } else {
        this.logDiagnostic(diagnostic);
      }
    }

    attachView(view) {
      this.view = view;
      view.rows = new Set();
      view.visible = new Set();
      view.attempted = new Set();
      view.intersection = new IntersectionObserver(
        (entries) => {
          if (this.view !== view) {
            return;
          }
          for (const entry of entries) {
            if (
              entry.isIntersecting &&
              entry.intersectionRatio > 0 &&
              view.rows.has(entry.target)
            ) {
              view.visible.add(entry.target);
            } else {
              view.visible.delete(entry.target);
            }
          }
          this.scheduleRender();
        },
        { root: view.scrollRoot }
      );
      view.scrollRoot.addEventListener("scroll", this.onScroll, { passive: true });
      view.events = new AbortController();
      for (const type of ["scroll", "resize"]) {
        window.addEventListener(type, this.onScroll, {
          passive: true,
          signal: view.events.signal
        });
      }
      const onSearch = (event) => {
        if (event.target.matches?.(searchSelector)) {
          if (event.type !== "focusout") {
            this.restore();
            this.setDemand(false);
          }
          this.scheduleRender();
        }
      };
      for (const type of ["focusin", "focusout", "input"]) {
        view.container.addEventListener(type, onSearch, {
          capture: true,
          signal: view.events.signal
        });
      }
    }

    observeRows() {
      const { rows, visible, intersection, scrollRoot, selector } = this.view;
      const next = new Set(scrollRoot.querySelectorAll(selector));
      for (const row of rows) {
        if (!next.has(row)) {
          intersection.unobserve(row);
          visible.delete(row);
        }
      }
      for (const row of next) {
        if (!rows.has(row)) {
          intersection.observe(row);
        }
      }
      this.view.rows = next;
      this.view.order = [...next];
      this.view.indices = new Map(this.view.order.map((row, i) => [row, i]));
      this.restore((edit) => !next.has(edit.row));
    }

    searchActive() {
      const search = this.view?.container.querySelector(searchSelector);
      return search && (search.value.trim() || document.activeElement === search);
    }

    syncDemand() {
      this.setDemand(Boolean(this.view && this.view.kind !== "chapters" && !this.searchActive()));
    }

    setDemand(active) {
      if (this.subtitleDemand === active) {
        return;
      }
      this.subtitleDemand = active;
      if (!active) {
        this.controller?.setPanelCueIds([]);
        this.controller = null;
      }
      this.options.onSubtitleDemand(active);
    }

    clearView(dropDemand = true) {
      clearTimeout(this.timer);
      this.timer = null;
      this.view?.events.abort();
      this.view?.intersection.disconnect();
      this.view?.scrollRoot.removeEventListener("scroll", this.onScroll);
      this.view = null;
      this.scrollUntil = 0;
      const restored = this.restore();
      this.controller?.setPanelCueIds([]);
      if (dropDemand) {
        this.setDemand(false);
      }
      return restored;
    }

    onScroll() {
      this.controller?.setPanelCueIds([]);
      this.scrollUntil = performance.now() + scrollDelay;
      clearTimeout(this.timer);
      this.timer = null;
      this.scheduleRender();
    }

    scheduleRender() {
      if (this.view && this.timer == null) {
        this.timer = setTimeout(
          () => {
            this.timer = null;
            this.render();
          },
          Math.max(0, (this.scrollUntil || 0) - performance.now())
        );
      }
    }

    updateSubtitles() {
      if (this.subtitleDemand) {
        this.scheduleRender();
      }
    }

    invalidateSubtitles() {
      if (this.view?.kind !== "chapters") {
        this.restore();
      }
      this.controller?.setPanelCueIds([]);
      this.controller = null;
    }

    readRow(row, skip) {
      const chapter = this.view.kind === "chapters";
      const endpoint = chapter ? row.querySelector(":scope > #endpoint") : null;
      const text = chapter
        ? endpoint?.querySelector("#details:not([hidden]) > h3.macro-markers")
        : row.querySelector(":scope > .ytAttributedStringHost[role=text]");
      const stamp = chapter
        ? endpoint?.querySelector("#details:not([hidden]) > #time")
        : row.querySelector(subtitleTimestamp);
      const href = endpoint?.getAttribute("href") || "";
      const node = text?.childNodes.length === 1 ? text.firstChild : null;
      const ms = timestamp(stamp?.textContent);
      if (
        node?.nodeType !== 3 ||
        ms == null ||
        (chapter &&
          YTT.Utils.youtubeWatchId(URL.parse(href, location.origin)) !== this.context.videoId)
      ) {
        skip?.(
          ms == null
            ? "missing-or-invalid-timestamp"
            : !text
              ? "text-selector-miss"
              : node?.nodeType !== 3
                ? "not-a-single-text-node"
                : "chapter-route-mismatch"
        );
        return null;
      }
      const key = () =>
        row.contains(stamp) && row.contains(text) && text.firstChild === node
          ? JSON.stringify([stamp.textContent, endpoint?.getAttribute("href") || ""])
          : null;
      const currentKey = key();
      const old = this.edits.get(node);
      if (old && node.data === old.translated) {
        if (old.row === row && old.currentKey === currentKey) {
          return { ...old, node, ms };
        }
        skip?.("row-reused");
        return null;
      }
      this.edits.delete(node);
      return { row, node, ms, key, currentKey, original: node.data };
    }

    write(item, translated) {
      const { row, node, key, currentKey, original } = item;
      if (
        translated &&
        original !== translated &&
        this.view?.scrollRoot.contains(row) &&
        row.contains(node) &&
        key() === currentKey &&
        (node.data === original || node.data === this.edits.get(node)?.translated)
      ) {
        this.edits.set(node, { row, key, currentKey, original, translated });
        if (node.data !== translated) {
          node.data = translated;
          return true;
        }
      }
      return false;
    }

    restore(filter = () => true) {
      let restored = 0;
      for (const [node, edit] of this.edits) {
        if (filter(edit)) {
          if (
            edit.row.contains(node) &&
            edit.key() === edit.currentKey &&
            node.data === edit.translated
          ) {
            node.data = edit.original;
            restored++;
          }
          this.edits.delete(node);
        }
      }
      return restored;
    }

    render() {
      const current = this.activeView();
      const view = this.view;
      if (
        !view ||
        !current ||
        current.scrollRoot !== view.scrollRoot ||
        current.kind !== view.kind
      ) {
        this.refresh();
        return;
      }
      this.syncDemand();
      const diagnostic = this.startDiagnostic();
      const summary = diagnostic?.summary;
      if (summary) {
        summary.tab = view.kind;
        summary.detectedRows = view.rows.size;
        summary.observerVisibleRows = view.visible.size;
      }
      if (this.searchActive()) {
        diagnostic?.skip("search-active");
        this.logDiagnostic(diagnostic);
        return;
      }
      const bounds = view.scrollRoot.getBoundingClientRect();
      const top = Math.max(0, bounds.top);
      const bottom = Math.min(window.innerHeight, bounds.bottom);
      const visible = [...view.visible].filter((row) => {
        if (!view.scrollRoot.contains(row)) {
          return false;
        }
        const rect = row.getBoundingClientRect();
        return bottom > top && rect.height > 0 && rect.bottom > top && rect.top < bottom;
      });
      if (summary) {
        summary.visibleRows = visible.length;
        diagnostic.skip("outside-visible-area", view.rows.size - visible.length);
        if (!view.rows.size) {
          diagnostic.skip("row-selector-miss");
        }
      }
      if (view.kind === "chapters") {
        this.logDiagnostic(diagnostic);
        this.translateChapters(view, visible);
        return;
      }
      const controller = this.options.getSubtitles();
      if (controller !== this.controller) {
        this.invalidateSubtitles();
        this.controller = controller;
      }
      if (
        !controller ||
        controller.translationMode === YTT.Constants.TRANSLATION_MODES.PASSTHROUGH
      ) {
        diagnostic?.skip(controller ? "passthrough" : "no-usable-controller", visible.length || 1);
        this.logDiagnostic(diagnostic);
        return;
      }
      const { order: rows, indices } = view;
      const matching = new Map();
      const claims = new Map();
      const nearby = new Set();
      const visibleForDiagnostic = diagnostic && new Set(visible);
      for (const row of visible) {
        const index = indices.get(row);
        for (const candidate of rows.slice(Math.max(0, index - 1), index + 2)) {
          nearby.add(candidate);
        }
      }
      for (const row of nearby) {
        const skip = visibleForDiagnostic?.has(row) ? diagnostic.skip : undefined;
        const item = this.readRow(row, skip);
        if (!item) {
          continue;
        }
        const next = rows[indices.get(row) + 1];
        const nextMs = timestamp(next?.querySelector(subtitleTimestamp)?.textContent);
        const cues = matchCues(
          controller.cues,
          item.ms,
          nextMs > item.ms ? nextMs : null,
          item.original,
          skip
        );
        if (cues) {
          matching.set(row, { item, cues });
          for (const { id } of cues) {
            claims.set(id, (claims.get(id) || 0) + 1);
          }
        }
      }
      const demand = new Set();
      const matchedIds = diagnostic && new Set();
      const translatedIds = diagnostic && new Set();
      for (const row of visible) {
        const match = matching.get(row);
        if (summary && match) {
          summary.matchedRows++;
          for (const { id } of match.cues) {
            matchedIds.add(id);
          }
        }
        if (match && match.cues.every(({ id }) => claims.get(id) === 1)) {
          const translations = match.cues.map(({ id }) => {
            const translated = controller.getTranslation(id);
            if (!translated) {
              demand.add(id);
            } else {
              translatedIds?.add(id);
            }
            return translated;
          });
          if (translations.every(Boolean)) {
            const translation = translations.join(" ");
            if (this.write(match.item, translation)) {
              if (summary) {
                summary.replacedNodes++;
              }
            } else if (diagnostic) {
              if (match.item.original === translation) {
                diagnostic.skip("translation-equals-source");
              } else {
                diagnostic.skip(
                  match.item.node.data === translation ? "already-shown" : "dom-write-guard"
                );
              }
            }
            continue;
          }
          diagnostic?.skip("missing-translations");
        } else if (match) {
          diagnostic?.skip("cue-shared-by-adjacent-rows");
        }
        this.restore((edit) => edit.row === row);
      }
      controller.setPanelCueIds(demand);
      if (summary) {
        summary.matchedCues = matchedIds.size;
        summary.validTranslations = translatedIds.size;
      }
      this.logDiagnostic(diagnostic);
    }

    async translateChapters(view, visible) {
      const context = this.context;
      const texts = new Set();
      let size = 0;
      for (const row of visible) {
        const item = this.readRow(row);
        const source = item?.original.trim();
        if (!source || source.length > 500) {
          continue;
        }
        if (this.chapterTranslations.has(source)) {
          this.write(item, this.chapterTranslations.get(source));
        } else if (
          !this.chapterRequests.has(source) &&
          !view.attempted.has(source) &&
          !texts.has(source) &&
          texts.size < 12 &&
          size + source.length <= 2400
        ) {
          texts.add(source);
          size += source.length;
        }
      }
      if (
        !texts.size ||
        this.chapterRequests.size ||
        !YTT.Constants.isTranslationEngine(context.modelId)
      ) {
        return;
      }
      const itemsToTranslate = [...texts].map((text, i) => ({ id: "chapter-" + i, text }));
      for (const text of texts) {
        view.attempted.add(text);
        this.chapterRequests.add(text);
      }
      try {
        const response = await chrome.runtime.sendMessage({
          type: YTT.Messages.TRANSLATE_CHAPTER_TITLES,
          ...context,
          itemsToTranslate
        });
        if (context === this.context && response?.ok) {
          const originals = new Map(itemsToTranslate.map(({ id, text }) => [id, text]));
          for (const { id, translatedText } of response.data.translations) {
            if (originals.has(id) && typeof translatedText === "string" && translatedText.trim()) {
              this.chapterTranslations.set(originals.get(id), translatedText);
            }
          }
        }
      } catch (error) {
        // 保留原文，重新进入章节时允许重试。
      } finally {
        if (context === this.context) {
          this.chapterRequests.clear();
          this.scheduleRender();
        }
      }
    }
  }

  YTT.NativePanelTranslation = NativePanelTranslation;
  YTT.matchNativePanelCues = matchCues;
})();
