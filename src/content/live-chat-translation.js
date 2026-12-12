(function () {
  "use strict";

  const codes = YTT.Messages;
  const {
    button,
    make,
    copyText,
    errorMessage,
    languagePreference,
    createLanguageSelector,
    createCopyFeedback,
    measurePreview,
    readEditorText,
    send
  } = YTT.DraftComposer;
  const { TARGET_LANGUAGES, COMMENT_COMPOSER_TEXT_LIMIT } = YTT.Constants;
  const composerSelector = "yt-live-chat-message-input-renderer";
  const rendererSelector = "yt-live-chat-renderer";
  const hidden = '[hidden], [aria-hidden="true"], [inert]';
  const unavailable = '[aria-disabled="true"], [disabled]';
  const editorSelector = "#input[contenteditable]";
  const restricted =
    "yt-live-chat-restricted-participation-renderer, yt-live-chat-sign-in-prompt-renderer";
  const copyInstead = "composer.canTReplaceDraftCopy";
  const maxChatLength = 200;

  function visible(node) {
    return node && !node.closest(hidden) && node.checkVisibility({ visibilityProperty: true });
  }

  const chatContextAdapter = {
    read() {
      const url = new URL(location.href);
      if (
        url.pathname === "/live_chat_replay" ||
        document.querySelector(rendererSelector + "[is-replay]")
      ) {
        return { kind: "replay" };
      }
      if (url.pathname !== "/live_chat") {
        return { kind: "unsupported" };
      }

      let videoId = url.searchParams.get("v");
      if (window !== window.top) {
        try {
          const watchId = YTT.Utils.youtubeWatchId(new URL(window.top.location.href));
          if (
            window.parent !== window.top ||
            !watchId ||
            (videoId !== null && videoId !== watchId)
          ) {
            return { kind: "unsupported" };
          }
          videoId = watchId;
        } catch (error) {
          return { kind: "unsupported" };
        }
      }
      return { kind: "live", videoId };
    },

    composer() {
      const renderer = document.querySelector(rendererSelector);
      if (!visible(renderer) || [...renderer.querySelectorAll(restricted)].some(visible)) {
        return null;
      }
      const input = renderer.querySelector(composerSelector);
      const editor = input?.querySelector(editorSelector);
      const sendControl = input?.querySelector("#send-button");
      const emoji = input?.querySelector("#emoji-picker-button");
      let visualContainer = emoji?.parentElement;
      while (visualContainer && !visualContainer.contains(editor)) {
        visualContainer = visualContainer.parentElement;
      }
      // 原生发送按钮在空白或慢速模式下可以暂时禁用，以可编辑输入框判断参与状态。
      if (
        !visible(editor) ||
        editor.closest(unavailable) ||
        !sendControl ||
        !emoji ||
        !visualContainer ||
        visualContainer.contains(sendControl) ||
        editor.contains(emoji) ||
        !editor.isContentEditable
      ) {
        return null;
      }
      const emojiButton = emoji.matches("button, [role=button]")
        ? emoji
        : emoji.querySelector("button, [role=button]") || emoji;
      return { input, editor, emoji, emojiButton, sendControl };
    }
  };

  // 直播 iframe 的 URL 有时只有 continuation。记录所属视频，避免 SPA 换台期间复用旧聊天室。
  const owner = chatContextAdapter.read();
  if (owner.kind !== "live") {
    return;
  }
  function current() {
    const context = chatContextAdapter.read();
    return context.kind === "live" && context.videoId === owner.videoId
      ? chatContextAdapter.composer()
      : null;
  }

  let uiLanguage;
  let engine;
  let engineCheck;
  const language = languagePreference(
    codes.GET_CHAT_COMPOSER_LANGUAGE,
    codes.SAVE_CHAT_COMPOSER_LANGUAGE,
    async (response, current) => {
      if (response?.ok) {
        const loaded = await YTT.UILanguage?.load?.(response.uiLanguage);
        if (loaded === false && current() && response.uiLanguage !== "en") {
          await YTT.UILanguage.load("en");
        }
        if (!current()) {
          return;
        }
        YTT.UILanguage?.setLocale?.(response.uiLanguage);
        uiLanguage = response.uiLanguage;
        engine ??= response.engine;
      }
    }
  );
  const label = (text, ...values) => YTT.UILanguage.textFor(uiLanguage, text, ...values);
  let mounted;
  let pageActive = true;
  let observer;
  let reconciling = false;

  const tooltipGap = 16;
  const tooltipEdgeInset = 6;
  const observerIgnoreSelector =
    "yt-live-chat-item-list-renderer, .ytt-chat-composer, .ytt-chat-composer-toggle, .ytt-live-chat-tooltip";

  function hasExternalMutations(records) {
    return records.some(
      ({ target }) =>
        !(target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement)?.closest(
          observerIgnoreSelector
        )
    );
  }

  function withMutedObserver(work) {
    const pendingExternal = observer ? hasExternalMutations(observer.takeRecords()) : false;
    try {
      return work();
    } finally {
      observer?.takeRecords();
      if (pendingExternal && !reconciling) {
        queueMicrotask(reconcile);
      }
    }
  }

  function setBooleanAttr(node, attr, active) {
    if (!node) {
      return;
    }
    if (active) {
      if (!node.hasAttribute(attr)) {
        node.setAttribute(attr, "");
      }
    } else if (node.hasAttribute(attr)) {
      node.removeAttribute(attr);
    }
  }

  function setPxProperty(node, prop, value) {
    if (!node) {
      return;
    }
    if (value === null) {
      if (node.style.getPropertyValue(prop)) {
        node.style.removeProperty(prop);
      }
      return;
    }
    const rounded = Math.round(value * 100) / 100;
    const raw = node.style.getPropertyValue(prop);
    const prev = raw ? parseFloat(raw) : NaN;
    if (!Number.isFinite(prev) || Math.abs(prev - rounded) > 0.2) {
      node.style.setProperty(prop, `${rounded}px`);
    }
  }

  function readAppliedTranslate(node) {
    const raw = getComputedStyle(node).translate;
    if (!raw || raw === "none") {
      return { x: 0, y: 0 };
    }
    const parts = raw.trim().split(/\s+/);
    return {
      x: parseFloat(parts[0]) || 0,
      y: parseFloat(parts[1]) || 0
    };
  }

  function createButtonTooltip(targetButton, placement, signal) {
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
      if (!targetButton.isConnected || !visible(targetButton) || !currentText) {
        hide();
        return;
      }
      const rect = targetButton.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        hide();
        return;
      }
      if (!tooltipEl) {
        tooltipEl = make("div", "ytt-live-chat-tooltip");
        tooltipEl.setAttribute("role", "tooltip");
        tooltipEl.setAttribute("aria-hidden", "true");
      }
      if (tooltipEl.textContent !== currentText) {
        tooltipEl.textContent = currentText;
      }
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
      let top =
        placement === "bottom" ? rect.bottom + tooltipGap : rect.top - tooltipGap - box.height;
      if (placement === "top" && top < 2 && rect.bottom + tooltipGap + box.height <= viewHeight) {
        top = rect.bottom + tooltipGap;
      } else if (
        placement === "bottom" &&
        top + box.height > viewHeight - 2 &&
        rect.top - tooltipGap - box.height >= 2
      ) {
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
      if ((!hovered && !focused) || !currentText || !pageActive) {
        hide();
        return;
      }
      if (frameId === null) {
        position();
      }
    }

    const listenerOptions = { signal };
    targetButton.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType !== "touch") {
          hovered = true;
          sync();
        }
      },
      listenerOptions
    );
    targetButton.addEventListener(
      "mouseenter",
      () => {
        hovered = true;
        sync();
      },
      listenerOptions
    );
    targetButton.addEventListener(
      "pointerleave",
      () => {
        hovered = false;
        sync();
      },
      listenerOptions
    );
    targetButton.addEventListener(
      "mouseleave",
      () => {
        hovered = false;
        sync();
      },
      listenerOptions
    );
    targetButton.addEventListener(
      "focus",
      () => {
        focused = targetButton.matches(":focus-visible");
        sync();
      },
      listenerOptions
    );
    targetButton.addEventListener(
      "blur",
      () => {
        focused = false;
        sync();
      },
      listenerOptions
    );
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && (hovered || focused)) {
          hovered = false;
          focused = false;
          hide();
        }
      },
      listenerOptions
    );

    return {
      setText(nextText) {
        currentText = nextText || "";
        if (tooltipEl && tooltipEl.textContent !== currentText) {
          tooltipEl.textContent = currentText;
          if (hovered || focused) {
            if (frameId !== null) {
              cancelAnimationFrame(frameId);
              frameId = null;
            }
            position();
          }
        } else if (!currentText) {
          hide();
        }
      },
      refresh() {
        if (tooltipEl) {
          if (frameId !== null) {
            cancelAnimationFrame(frameId);
            frameId = null;
          }
          position();
        }
      },
      destroy() {
        hovered = false;
        focused = false;
        hide();
      }
    };
  }

  function emojiOpen({ input, emoji, emojiButton }) {
    const pickers = input.querySelectorAll("yt-emoji-picker-renderer, #emoji-picker");
    return (
      [emoji, emojiButton].some((button) =>
        button.matches('[aria-expanded="true"], [aria-pressed="true"], [is-toggled], [toggled]')
      ) || [...pickers].some(visible)
    );
  }

  function plainText(editor) {
    return [...editor.querySelectorAll("*")].every(
      (node) => node.matches("br, div, span") && !node.attributes.length
    );
  }

  function measureEditorLines(editor) {
    if (!readEditorText(editor).trim()) {
      return { lines: 0, width: 0 };
    }
    const style = getComputedStyle(editor);
    const lineHeight = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 14) * 1.2;
    const rects = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(
      editor,
      NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
    );
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.nodeValue) {
          continue;
        }
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.height > 0 && rect.width > 0) {
            rects.push(rect);
          }
        }
      } else if (node.matches("img")) {
        const rect = node.getBoundingClientRect();
        if (rect.height > 0 && rect.width > 0) {
          rects.push(rect);
        }
      }
    }
    if (!rects.length) {
      return { lines: 1, width: 0 };
    }
    rects.sort((a, b) => a.top - b.top);
    const groups = [];
    for (const rect of rects) {
      const center = (rect.top + rect.bottom) / 2;
      const existing = groups.find((group) => Math.abs(group.center - center) < lineHeight * 0.5);
      if (existing) {
        existing.left = Math.min(existing.left, rect.left);
        existing.right = Math.max(existing.right, rect.right);
      } else {
        groups.push({ center, left: rect.left, right: rect.right });
      }
    }
    const width = Math.max(0, ...groups.map((group) => group.right - group.left));
    /*const padBlock = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const contentHeight = editor.scrollHeight - padBlock;
    const lines =
      groups.length >= 2 || contentHeight >= lineHeight * 1.7
        ? Math.max(groups.length, 2)
        : groups.length;
    return { lines, width };*/
    return { lines: groups.length, width };
  }

  function createComposer(native) {
    const { input, editor, emoji, emojiButton, sendControl } = native;
    const inputContainer = emoji.parentElement;
    const taggedNodes = {
      ancestors: new Set(),
      inputWraps: new Set(),
      sendWraps: new Set()
    };
    let activeComposerRow = null;
    let activeRightCol = null;
    let activePicker = null;

    function syncTagSet(set, nextNodes, attr) {
      const next = new Set(nextNodes);
      for (const node of set) {
        if (!next.has(node)) {
          node.removeAttribute(attr);
          set.delete(node);
        }
      }
      for (const node of next) {
        if (!set.has(node)) {
          node.setAttribute(attr, "");
          set.add(node);
        }
      }
    }

    function collectBetween(start, stop) {
      const nodes = [];
      let currentNode = start?.parentElement;
      while (currentNode && currentNode !== stop && currentNode !== input) {
        nodes.push(currentNode);
        currentNode = currentNode.parentElement;
      }
      return nodes;
    }

    function resolveRightCol(rowNode) {
      if (!rowNode) {
        return null;
      }
      let currentNode = sendControl;
      while (
        currentNode.parentElement &&
        currentNode.parentElement !== rowNode &&
        currentNode.parentElement !== input
      ) {
        currentNode = currentNode.parentElement;
      }
      return currentNode.parentElement === rowNode ? currentNode : null;
    }

    function resolveComposerRow() {
      let rowNode = inputContainer.parentElement;
      while (rowNode && rowNode !== input && !rowNode.contains(sendControl)) {
        rowNode = rowNode.parentElement;
      }
      return rowNode && rowNode !== input ? rowNode : null;
    }
    const toggle = button("ytt-chat-composer-toggle");
    const icon = make("span", "ytt-chat-composer-icon");
    icon.setAttribute("aria-hidden", "true");
    icon.style.maskImage = `url("${chrome.runtime.getURL(
      "icons/translate_32dp_FFFFFF_FILL0_wght400_GRAD0_opsz40.svg"
    )}")`;
    toggle.append(icon);
    const root = make("section", "ytt-chat-composer");
    root.id = "ytt-chat-composer";
    toggle.setAttribute("aria-controls", root.id);

    const customPrompt = YTT.DraftComposer.createCustomPromptControl({
      onSave: () => {
        invalidate();
      },
      onEdit: (next) => {
        if ((operation || result) && next !== customPrompt.getSavedPrompt()) {
          invalidate();
        }
      },
      getUiLanguage: () => uiLanguage
    });

    const row = make("div", "ytt-chat-composer-row");
    const langGroup = make("div", "ytt-chat-composer-lang-group");
    const { wrap: langWrap, label: langLabel, select } = createLanguageSelector();
    langGroup.append(langWrap, customPrompt.triggerBtn);
    const countDisplay = make("span", "ytt-chat-composer-count");
    countDisplay.hidden = true;
    countDisplay.setAttribute("aria-hidden", "true");
    const translate = button("ytt-chat-composer-translate");
    const replace = button("ytt-chat-composer-replace");
    translate.dir = "auto";
    replace.dir = "auto";
    row.append(langGroup, countDisplay, translate, replace);
    const resultArea = make("div", "ytt-chat-composer-result");
    const preview = make("p", "ytt-comment-inline-text");
    preview.dir = "auto";
    const previewValue = document.createTextNode("");
    const copied = createCopyFeedback();
    const copyAgain = button("ytt-chat-composer-copy-again");
    copyAgain.append(copied.node);
    preview.append(previewValue, copyAgain);
    const expand = button("ytt-comment-inline-toggle");
    expand.dir = "auto";
    const status = make("div", "ytt-chat-composer-status");
    status.dir = "auto";
    status.setAttribute("role", "status");
    resultArea.append(preview, expand, status);
    root.append(customPrompt.panel, resultArea, row);

    const events = new AbortController();
    const options = { signal: events.signal };
    const composerTooltip = createButtonTooltip(toggle, "top", events.signal);
    let open = false;
    let opening = false;
    let composing = false;
    let writing = false;
    let expanded = false;
    let stacked = false;
    let horizontalDelta = 0;
    let pickerIdleAllowed;
    let activeCountContainer = null;
    let lastPaidSwapActive = false;
    let countSyncFrame = null;
    let operation;
    let result;
    let feedback = "";
    let snapshot = editor.innerHTML;
    let hadNonEmptyBody = Boolean(readEditorText(editor).trim());

    function isCurrent() {
      const now = pageActive && current();
      return (
        now?.input === input &&
        now.editor === editor &&
        now.emoji === emoji &&
        now.emojiButton === emojiButton
      );
    }

    function valid(draft) {
      return (
        isCurrent() &&
        !composing &&
        editor.innerHTML === draft.markup &&
        readEditorText(editor) === (draft.replaced ? draft.translation : draft.text) &&
        draft.targetLanguage === language.value &&
        draft.customPrompt === customPrompt.getCurrentPrompt()
      );
    }

    function renderPreview() {
      if (root.hidden || preview.hidden) {
        return;
      }
      const overflows = measurePreview(preview, expanded);
      expand.hidden = !overflows;
      if (!overflows) {
        expanded = false;
      }
      expand.setAttribute("aria-expanded", String(expanded));
      expand.textContent = label(expanded ? "common.action.hideTranslation" : "composer.expandTranslation");
    }

    function render() {
      withMutedObserver(() => {
        root.hidden = !open;
        root.lang = uiLanguage;
        toggle.lang = uiLanguage;
        toggle.setAttribute("aria-expanded", String(open));
        const toggleLabel = label("composer.chat.toggleLabel");
        composerTooltip.setText(toggleLabel);
        toggle.setAttribute("aria-label", toggleLabel);
        root.setAttribute("aria-label", toggleLabel);
        select.setAttribute("aria-label", label("composer.targetLanguage"));
        select.value = language.value;
        const languageName = YTT.Utils.languageLabel(select.value);
        if (langLabel.textContent !== languageName) {
          langLabel.textContent = languageName;
        }
        select.disabled = !language.ready;
        translate.hidden = Boolean(result && (result.replaced || result.copied !== false));
        translate.disabled =
          !language.ready ||
          Boolean(operation || engineCheck) ||
          composing ||
          !readEditorText(editor).trim();
        translate.textContent = label(
          result?.copied === false && !result.replaced ? "composer.retryCopy" : "common.action.translate"
        );
        translate.setAttribute("aria-busy", String(Boolean(operation)));
        replace.hidden = !result;
        replace.disabled = Boolean(operation || engineCheck) || composing;
        replace.textContent = label(result?.replaced ? "composer.restoreOriginal" : "composer.replace");
        preview.hidden = !result || Boolean(result.replaced);
        preview.setAttribute("aria-label", label("externalSubtitles.library.translation"));
        if (previewValue.data !== (result?.translation || "")) {
          previewValue.data = result?.translation || "";
        }
        const copiedVisible = !preview.hidden && Boolean(result?.copied);
        copied.update(copiedVisible, label("composer.copied"));
        copyAgain.hidden = !copiedVisible;
        copyAgain.disabled = translate.disabled;
        copyAgain.setAttribute("aria-label", label("composer.retryCopy"));
        if (result) {
          preview.lang = result.targetLanguage;
        }
        expand.hidden = preview.hidden || root.hidden;
        customPrompt.setSupported(
          YTT.Constants.supportsComposerCustomPrompt(
            engine || YTT.Constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID
          )
        );
        customPrompt.syncLocale();
        status.textContent =
          typeof feedback === "object" ? errorMessage(feedback.code, uiLanguage) : label(feedback);
        if (feedback?.code) {
          YTT.LocalResourceActions?.link(status, feedback.code, "chat-draft", uiLanguage);
        }
        status.hidden = !feedback;
        syncLayout();
        renderPreview();
      });
    }

    function invalidate() {
      operation = undefined;
      result = undefined;
      feedback = "";
      expanded = false;
      delete preview.dataset.yttClamped;
      render();
    }

    function scheduleCountSync() {
      if (countSyncFrame !== null) {
        return;
      }
      countSyncFrame = requestAnimationFrame(() => {
        countSyncFrame = null;
        withMutedObserver(() => {
          syncCountDisplay(activeCountContainer, lastPaidSwapActive);
        });
      });
    }

    function editorChanged() {
      if (!writing && editor.innerHTML !== snapshot) {
        snapshot = editor.innerHTML;
        const bodyText = readEditorText(editor);
        if (bodyText.trim()) {
          hadNonEmptyBody = true;
        } else if (hadNonEmptyBody) {
          hadNonEmptyBody = false;
          customPrompt.clearSaved();
        }
        invalidate();
        scheduleCountSync();
      }
    }

    function syncPanels() {
      const emojiVisible = emojiOpen(native);
      if (emojiVisible) {
        open = false;
      } else if (opening) {
        opening = false;
        open = true;
        language.refresh();
      }
      if (root.hidden === open) {
        render();
      }
    }

    toggle.addEventListener(
      "click",
      (event) => {
        if (!event.isTrusted || !isCurrent()) {
          return;
        }
        if (opening || open) {
          opening = open = false;
        } else if (emojiOpen(native)) {
          opening = true;
          emojiButton.click();
          syncPanels();
        } else {
          open = true;
          language.refresh();
        }
        render();
      },
      options
    );
    emoji.addEventListener(
      "click",
      (event) => {
        if (opening && !event.isTrusted) {
          return;
        }
        opening = open = false;
        render();
      },
      { capture: true, signal: events.signal }
    );

    const updateLanguage = () => {
      if (select.value !== language.value) {
        invalidate();
      } else {
        render();
      }
    };
    const unsubscribe = language.subscribe(updateLanguage);
    select.addEventListener(
      "change",
      (event) => {
        const value = select.value;
        if (!event.isTrusted || !TARGET_LANGUAGES.includes(value)) {
          updateLanguage();
          return;
        }
        invalidate();
        language.save(value, (message) => {
          if (isCurrent()) {
            feedback = message;
            render();
          }
        });
      },
      options
    );

    expand.addEventListener(
      "click",
      () => {
        expanded = !expanded;
        renderPreview();
      },
      options
    );

    async function translateDraft(event) {
      if (!event.isTrusted || !isCurrent() || !open || event.currentTarget.disabled) {
        return;
      }
      customPrompt.commitIfExpanded();
      editorChanged();
      const text = readEditorText(editor);
      if (!text.trim() || composing) {
        return;
      }
      if (text.length > COMMENT_COMPOSER_TEXT_LIMIT) {
        feedback = "composer.theDraftTooLongShorten";
        render();
        return;
      }
      const customPromptText = customPrompt.getSavedPrompt();
      const draft = result || {
        text,
        markup: editor.innerHTML,
        targetLanguage: language.value,
        customPrompt: customPromptText
      };
      if (!valid(draft)) {
        invalidate();
        return;
      }
      operation = draft;
      feedback = "";
      render();
      if (!result) {
        YTT.LocalResourceActions?.clear("chat-draft");
        const response = await send(codes.TRANSLATE_CHAT_DRAFT, {
          videoId: owner.videoId,
          text,
          targetLanguage: draft.targetLanguage,
          ...(draft.customPrompt ? { customPrompt: draft.customPrompt } : {})
        });
        while (engineCheck) {
          await engineCheck;
        }
        if (operation !== draft || !valid(draft)) {
          return;
        }
        if (!response?.ok || !response.translation?.trim()) {
          operation = undefined;
          feedback = { code: response?.code };
          render();
          return;
        }
        draft.translation = response.translation;
        result = draft;
        render();
      }

      const copied = await copyText(draft.translation);
      while (engineCheck) {
        await engineCheck;
      }
      if (operation === draft && valid(draft)) {
        operation = undefined;
        draft.copied = copied;
        feedback = copied ? "" : "composer.copyFailedYouCanSelect";
        render();
      }
    }

    function replaceDraft(event) {
      const draft = result;
      if (!event.isTrusted || !open || replace.disabled || !draft || !valid(draft)) {
        return;
      }
      const text = draft.replaced ? draft.text : draft.translation;
      const field = editor.closest("yt-live-chat-text-input-field-renderer");
      const limit = Math.min(
        Number(editor.getAttribute("maxlength") || field?.getAttribute("max-length")) ||
          maxChatLength,
        maxChatLength
      );
      // 原文也必须可安全写回，否则不进入可恢复的替换状态。
      if (
        !plainText(editor) ||
        [draft.text, draft.translation].some(
          (value) =>
            !value.trim() ||
            value.length > limit ||
            /[\u0000-\u0009\u000b-\u001f\u007f]/.test(value)
        )
      ) {
        feedback = copyInstead;
        render();
        return;
      }

      let attempted = false;
      YTT.DraftComposer.editNativeDraft(
        editor,
        () => {
          attempted = true;
          writing = true;
          try {
            document.execCommand("insertText", false, text);
          } catch (error) {
            // 由实际编辑器内容决定是否成功。
          } finally {
            writing = false;
          }
        },
        () => result === draft && valid(draft) && plainText(editor)
      );
      if (!attempted) {
        if (result === draft && valid(draft)) {
          feedback = copyInstead;
          render();
        }
        return;
      }

      if (isCurrent() && result === draft && readEditorText(editor) === text && plainText(editor)) {
        snapshot = draft.markup = editor.innerHTML;
        draft.replaced = !draft.replaced;
        feedback = "";
      } else {
        editorChanged();
        feedback = copyInstead;
      }
      render();
    }

    translate.addEventListener("click", translateDraft, options);
    copyAgain.addEventListener("click", translateDraft, options);
    replace.addEventListener("click", replaceDraft, options);
    editor.addEventListener("input", editorChanged, options);
    editor.addEventListener(
      "compositionstart",
      () => {
        composing = true;
        invalidate();
      },
      options
    );
    editor.addEventListener(
      "compositionend",
      () => {
        composing = false;
        editorChanged();
        render();
      },
      options
    );
    for (const type of ["keydown", "keypress", "keyup"]) {
      root.addEventListener(type, (event) => event.stopPropagation(), options);
      toggle.addEventListener(type, (event) => event.stopPropagation(), options);
    }

    const countObserver = new MutationObserver(() => {
      withMutedObserver(() => {
        syncCountDisplay(activeCountContainer, lastPaidSwapActive);
      });
    });

    function observeCountContainer(nextCount) {
      if (activeCountContainer === nextCount) {
        return;
      }
      countObserver.disconnect();
      activeCountContainer = nextCount || null;
      if (activeCountContainer) {
        countObserver.observe(activeCountContainer, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true
        });
      }
    }

    function syncCountDisplay(countContainer, active) {
      if (!active || !countContainer || countContainer.matches(hidden)) {
        countDisplay.hidden = true;
        if (countDisplay.textContent) {
          countDisplay.textContent = "";
        }
        countDisplay.removeAttribute("style");
        return;
      }
      const source = countContainer.querySelector("#count") || countContainer;
      if (source !== countContainer && source.matches(hidden)) {
        countDisplay.hidden = true;
        if (countDisplay.textContent) {
          countDisplay.textContent = "";
        }
        countDisplay.removeAttribute("style");
        return;
      }
      const rawStyle = getComputedStyle(source);
      const textValue = rawStyle.display === "none" ? "" : source.textContent.trim();
      if (!textValue) {
        countDisplay.hidden = true;
        if (countDisplay.textContent) {
          countDisplay.textContent = "";
        }
        countDisplay.removeAttribute("style");
        return;
      }
      countDisplay.hidden = false;
      if (countDisplay.textContent !== textValue) {
        countDisplay.textContent = textValue;
      }
      if (countDisplay.style.color !== rawStyle.color) {
        countDisplay.style.color = rawStyle.color;
      }
      if (countDisplay.style.fontWeight !== rawStyle.fontWeight) {
        countDisplay.style.fontWeight = rawStyle.fontWeight;
      }
    }

    function isElementSelfAvailable(node) {
      if (!node || node.matches(hidden) || node.matches(unavailable)) {
        return false;
      }
      const style = getComputedStyle(node);
      return style.display !== "none" && style.visibility !== "hidden";
    }

    // 仅识别当前直播间真实存在且原生允许使用的 #product-picker，绝不误判其他互动按钮或绕过可用性限制。
    function resolvePaidControls(pickerContainer, hasDraftContent) {
      if (!pickerContainer || !activeRightCol?.contains(pickerContainer)) {
        return null;
      }
      const productPicker = pickerContainer.querySelector("#product-picker");
      if (!productPicker) {
        return null;
      }
      const pickerButton = productPicker.matches("button, [role=button]")
        ? productPicker
        : productPicker.querySelector("button, [role=button]");
      if (!pickerButton) {
        return null;
      }
      let cursor = pickerButton;
      while (cursor && cursor !== pickerContainer) {
        if (!isElementSelfAvailable(cursor)) {
          return null;
        }
        cursor = cursor.parentElement;
      }
      if (!hasDraftContent && !input.hasAttribute("data-ytt-paid-swap")) {
        if (visible(pickerContainer)) {
          const rect = pickerButton.getBoundingClientRect();
          pickerIdleAllowed = rect.width > 0 && rect.height > 0;
        } else if (!visible(sendControl)) {
          pickerIdleAllowed = false;
        }
      }
      if (pickerIdleAllowed === false) {
        return null;
      }
      return { pickerContainer, productPicker, pickerButton };
    }

    function measureButton() {
      const buttonSize = Math.min(emoji.offsetWidth, emoji.offsetHeight);
      if (buttonSize <= 0) {
        return;
      }

      const svg = emojiButton.querySelector("svg");
      const view = svg?.viewBox.baseVal;
      const ink = svg?.getBBox();
      const glyph = emojiButton.querySelector("yt-icon, svg, img") || emojiButton;
      const glyphSize = Math.min(glyph.clientWidth, glyph.clientHeight, buttonSize);
      const scale =
        view?.width && view.height
          ? Math.min(svg.clientWidth / view.width, svg.clientHeight / view.height)
          : 1;
      // 原生选中笑脸的外圆来自 SVG 路径，其实际直径小于图标画布及点击区。
      const discSize =
        ink?.width && ink.height
          ? Math.min(ink.width * scale, ink.height * scale, glyphSize)
          : glyphSize;
      setPxProperty(inputContainer, "--ytt-chat-button-size", buttonSize);
      setPxProperty(toggle, "--ytt-chat-disc-size", discSize);
    }

    function syncPickerPosition(
      picker = input.querySelector("#picker-buttons-container"),
      paidControls = null,
      paidSwapActive = false
    ) {
      const shiftX = "--ytt-chat-picker-x";
      const shiftY = "--ytt-chat-picker-y";

      if (paidSwapActive && picker && paidControls && activeRightCol?.contains(picker)) {
        setBooleanAttr(activeRightCol, "data-ytt-picker-only", false);
        if (activePicker && activePicker !== picker) {
          setPxProperty(activePicker, shiftX, null);
          setPxProperty(activePicker, shiftY, null);
        }
        activePicker = picker;
        setPxProperty(picker, shiftY, null);
        const rightColRect = activeRightCol.getBoundingClientRect();
        const btnRect = paidControls.pickerButton.getBoundingClientRect();
        if (rightColRect.width > 0 && btnRect.width > 0) {
          const applied = readAppliedTranslate(picker);
          const targetCenterX = rightColRect.left + rightColRect.width / 2;
          const desiredX = Math.max(
            -18,
            Math.min(18, applied.x + targetCenterX - (btnRect.left + btnRect.width / 2))
          );
          setPxProperty(picker, shiftX, Math.abs(desiredX) > 0.25 ? desiredX : null);
        }
        return;
      }

      const visibleButtons =
        picker && activeRightCol?.contains(picker) && visible(picker) && !visible(sendControl)
          ? [...picker.querySelectorAll("button, [role=button]")].filter(visible)
          : [];
      const pickerOnly = visibleButtons.length === 1;
      setBooleanAttr(activeRightCol, "data-ytt-picker-only", pickerOnly);
      picker = pickerOnly ? picker : null;
      if (activePicker && activePicker !== picker) {
        setPxProperty(activePicker, shiftX, null);
        setPxProperty(activePicker, shiftY, null);
      }
      activePicker = picker;
      if (!picker) {
        return;
      }

      const targetBtn = visibleButtons[0];
      const btnRect = targetBtn.getBoundingClientRect();
      const editorRect = inputContainer.getBoundingClientRect();
      const chatRect = input.closest(rendererSelector)?.getBoundingClientRect();
      const emojiRect = (emojiButton.querySelector("svg") || emojiButton).getBoundingClientRect();
      if (
        btnRect.width <= 0 ||
        editorRect.width <= 0 ||
        !chatRect ||
        chatRect.width <= 0 ||
        emojiRect.width <= 0
      ) {
        return;
      }
      const applied = readAppliedTranslate(picker);
      const x = Math.max(
        -24,
        Math.min(
          24,
          applied.x + (editorRect.right + chatRect.right - btnRect.left - btnRect.right) / 2
        )
      );
      const y = Math.max(
        -24,
        Math.min(
          24,
          applied.y + (emojiRect.top + emojiRect.bottom - btnRect.top - btnRect.bottom) / 2
        )
      );
      setPxProperty(picker, shiftX, x);
      setPxProperty(picker, shiftY, y);
    }

    function syncActionPosition(sendButton, pickerContainer) {
      const shift = "--ytt-chat-action-x";
      const width = "--ytt-chat-action-max-width";
      let anchorRect = null;
      if (open) {
        if (visible(sendButton)) {
          anchorRect = sendButton.getBoundingClientRect();
        }
        if (!anchorRect?.width) {
          const reaction = pickerContainer?.querySelector(
            "yt-reaction-control-panel-overlay-view-model"
          );
          const heart = reaction?.querySelector("button, [role=button]") || reaction;
          anchorRect = visible(heart) ? heart.getBoundingClientRect() : null;
        }
      }
      const rowRect = anchorRect?.width ? row.getBoundingClientRect() : null;
      const center = anchorRect ? (anchorRect.left + anchorRect.right) / 2 : 0;
      const available = rowRect ? 2 * Math.min(center - rowRect.left, rowRect.right - center) : 0;
      setBooleanAttr(row, "data-ytt-action-aligned", available > 0);
      setPxProperty(row, width, available > 0 ? available : null);

      const action = replace.hidden ? translate : replace;
      const actionRect = available > 0 ? action.getBoundingClientRect() : null;
      const offset = actionRect?.width
        ? readAppliedTranslate(action).x + center - (actionRect.left + actionRect.right) / 2
        : null;
      setPxProperty(row, shift, offset);
    }

    function syncLayout() {
      const nextComposerRow = resolveComposerRow();
      const nextRightCol = resolveRightCol(nextComposerRow);
      if (activeComposerRow && activeComposerRow !== nextComposerRow) {
        activeComposerRow.removeAttribute("data-ytt-composer-row");
      }
      if (activeRightCol && activeRightCol !== nextRightCol) {
        activeRightCol.removeAttribute("data-ytt-right-col");
        activeRightCol.removeAttribute("data-ytt-picker-only");
      }
      activeComposerRow = nextComposerRow;
      activeRightCol = nextRightCol;

      // 始终隐藏输入区当前用户头像并统一右侧操作列宽度，使输入区与下方操作栏共用边界。
      setBooleanAttr(input, "data-ytt-composer-active", true);
      setBooleanAttr(activeComposerRow, "data-ytt-composer-row", true);
      setBooleanAttr(activeRightCol, "data-ytt-right-col", true);
      syncTagSet(
        taggedNodes.ancestors,
        activeComposerRow ? collectBetween(activeComposerRow, input) : [],
        "data-ytt-composer-ancestor"
      );
      syncTagSet(
        taggedNodes.inputWraps,
        activeComposerRow ? collectBetween(inputContainer, activeComposerRow) : [],
        "data-ytt-input-wrap"
      );
      const countContainer = activeRightCol?.querySelector("#count-container") || null;
      observeCountContainer(countContainer);
      const sendWraps = activeRightCol ? collectBetween(sendControl, activeRightCol) : [];
      if (countContainer && countContainer !== activeRightCol) {
        sendWraps.push(countContainer);
      }
      syncTagSet(taggedNodes.sendWraps, sendWraps, "data-ytt-send-wrap");

      const hasDraftContent = Boolean(readEditorText(editor).trim() || editor.querySelector("img"));
      const pickerContainer = activeRightCol?.querySelector("#picker-buttons-container") || null;
      const paidControls = resolvePaidControls(pickerContainer, hasDraftContent);
      const paidSwapActive = false;
      lastPaidSwapActive = paidSwapActive;
      setBooleanAttr(input, "data-ytt-paid-swap", paidSwapActive);
      syncCountDisplay(countContainer, paidSwapActive);

      // 按右侧列实际渲染中心校齐 #send-button 内真实 button，与字数提示和替换按钮共用垂直中心线。
      const sendBtn = sendControl.querySelector("button, [role=button]") || sendControl;
      if (activeRightCol) {
        const rightColRect = activeRightCol.getBoundingClientRect();
        const sendBtnRect = sendBtn.getBoundingClientRect();
        if (rightColRect.width > 0 && sendBtnRect.width > 0) {
          const appliedSendShift = parseFloat(getComputedStyle(sendControl).insetInlineStart) || 0;
          const targetCenterX = rightColRect.left + rightColRect.width / 2;
          const desiredShift =
            appliedSendShift + targetCenterX - (sendBtnRect.left + sendBtnRect.width / 2);
          setPxProperty(
            sendControl,
            "--ytt-chat-send-shift",
            Math.abs(desiredShift) > 0.25 && Math.abs(desiredShift) <= 24 ? desiredShift : null
          );
        } else {
          setPxProperty(sendControl, "--ytt-chat-send-shift", null);
        }
      } else {
        setPxProperty(sendControl, "--ytt-chat-send-shift", null);
      }

      const buttonSize = Math.min(emoji.offsetWidth, emoji.offsetHeight);
      if (buttonSize > 0) {
        const { lines, width: maxLineWidth } = measureEditorLines(editor);
        const containerStyle = getComputedStyle(inputContainer);
        const editorStyle = getComputedStyle(editor);
        const editorContentWidth =
          editor.clientWidth -
          (parseFloat(editorStyle.paddingLeft) || 0) -
          (parseFloat(editorStyle.paddingRight) || 0);

        const nextStacked = lines >= 2;

        if (nextStacked !== stacked) {
          stacked = nextStacked;
          setBooleanAttr(inputContainer, "data-ytt-tools-stacked", stacked);
          if (!stacked) {
            measureButton();
          }
        }

        // 纵向排列时按原生笑脸 SVG 实际渲染中心校齐，消除原生内部盒模型造成的细微横向偏移且不溢出容器。
        if (stacked) {
          const emojiVisual = emojiButton.querySelector("svg") || emojiButton;
          const containerRect = inputContainer.getBoundingClientRect();
          const toggleRect = toggle.getBoundingClientRect();
          const emojiRect = emojiVisual.getBoundingClientRect();
          if (toggleRect.width > 0 && emojiRect.width > 0) {
            const appliedStackShift = parseFloat(getComputedStyle(toggle).insetInlineStart) || 0;
            const baseLeft = toggleRect.left - appliedStackShift;
            const baseRight = toggleRect.right - appliedStackShift;
            const rawDelta =
              emojiRect.left + emojiRect.width / 2 - (baseLeft + toggleRect.width / 2);
            const maxRight = Math.max(0, containerRect.right - baseRight);
            const maxLeft = Math.max(0, baseLeft - containerRect.left);
            const clamped = Math.max(-maxLeft, Math.min(maxRight, rawDelta));
            setPxProperty(
              toggle,
              "--ytt-chat-stack-shift",
              Math.abs(clamped) > 0.25 && Math.abs(clamped) <= 12 ? clamped : null
            );
          } else {
            setPxProperty(toggle, "--ytt-chat-stack-shift", null);
          }
        } else {
          setPxProperty(toggle, "--ytt-chat-stack-shift", null);
        }
      }

      syncPickerPosition(pickerContainer, paidControls, paidSwapActive);
      syncActionPosition(sendBtn, pickerContainer);

      if (open) {
        const rootRect = root.getBoundingClientRect();
        const editorRect = editor.getBoundingClientRect();
        if (rootRect.width > 0 && editorRect.width > 0) {
          const startInset = Math.max(0, editorRect.left - rootRect.left);
          const endInset = Math.max(0, rootRect.right - editorRect.right);
          setPxProperty(root, "--ytt-chat-preview-start", startInset);
          setPxProperty(root, "--ytt-chat-preview-end", endInset);
        }
      } else {
        setPxProperty(root, "--ytt-chat-preview-start", null);
        setPxProperty(root, "--ytt-chat-preview-end", null);
      }
      composerTooltip.refresh();
    }

    const resize = new ResizeObserver(() => {
      withMutedObserver(() => {
        measureButton();
        syncLayout();
        renderPreview();
      });
    });
    resize.observe(emoji);
    resize.observe(inputContainer);
    resize.observe(editor);
    resize.observe(row);
    function ensureMounted() {
      withMutedObserver(() => {
        if (toggle.nextElementSibling !== emoji) {
          emoji.before(toggle);
          measureButton();
        }
        if (root.previousElementSibling !== input) {
          input.after(root);
        }
        editorChanged();
        syncPanels();
        syncLayout();
      });
    }
    ensureMounted();
    render();

    return {
      isCurrent,
      ensureMounted,
      invalidate,
      render,
      dispose() {
        withMutedObserver(() => {
          events.abort();
          customPrompt.destroy();
          composerTooltip.destroy();
          countObserver.disconnect();
          if (countSyncFrame !== null) {
            cancelAnimationFrame(countSyncFrame);
            countSyncFrame = null;
          }
          resize.disconnect();
          unsubscribe();
          operation = undefined;
          result = undefined;
          input.removeAttribute("data-ytt-composer-active");
          input.removeAttribute("data-ytt-paid-swap");
          inputContainer.removeAttribute("data-ytt-tools-stacked");
          inputContainer.style.removeProperty("--ytt-chat-button-size");
          toggle.style.removeProperty("--ytt-chat-stack-shift");
          activeComposerRow?.removeAttribute("data-ytt-composer-row");
          activeRightCol?.removeAttribute("data-ytt-right-col");
          activeRightCol?.removeAttribute("data-ytt-picker-only");
          syncPickerPosition(null, null, false);
          sendControl.style.removeProperty("--ytt-chat-send-shift");
          syncTagSet(taggedNodes.ancestors, [], "data-ytt-composer-ancestor");
          syncTagSet(taggedNodes.inputWraps, [], "data-ytt-input-wrap");
          syncTagSet(taggedNodes.sendWraps, [], "data-ytt-send-wrap");
          toggle.remove();
          root.remove();
        });
      }
    };
  }

  let composerEnabled = true;
  let enabledCheck = null;

  function syncComposerEnabled() {
    const check = send(codes.GET_CHAT_COMPOSER_LANGUAGE).then((response) => {
      if (enabledCheck !== check) {
        return;
      }
      enabledCheck = null;
      const next = response?.ok ? response.enabled !== false : true;
      composerEnabled = next;
      if (!next && mounted) {
        mounted.invalidate();
        mounted.dispose();
        mounted = undefined;
      } else if (next) {
        reconcile();
      }
    });
    enabledCheck = check;
  }

  function reconcile() {
    if (reconciling) {
      return;
    }
    reconciling = true;
    try {
      if (!composerEnabled) {
        if (mounted) {
          mounted.invalidate();
          mounted.dispose();
          mounted = undefined;
        }
        return;
      }
      if (mounted && !mounted.isCurrent()) {
        mounted.dispose();
        mounted = undefined;
      }
      if (!mounted && pageActive) {
        const native = current();
        if (native) {
          mounted = createComposer(native);
          language.refresh();
        }
      }
      mounted?.ensureMounted();
    } finally {
      reconciling = false;
    }
  }

  // 表情状态可能由原生组件异步更新。在下一次绘制前同步面板显隐。
  observer = new MutationObserver((records) => {
    if (hasExternalMutations(records)) {
      reconcile();
    }
  });
  observer.observe(document, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "hidden",
      "aria-hidden",
      "inert",
      "disabled",
      "aria-disabled",
      "aria-expanded",
      "aria-pressed",
      "is-toggled",
      "toggled",
      "selected",
      "contenteditable",
      "is-replay",
      "style",
      "class"
    ]
  });

  const navigation = ["yt-navigate-start", "yt-navigate-finish", "popstate"];
  function subscribeToNavigation(method) {
    for (const target of new Set([window, window.top])) {
      for (const type of navigation) {
        target[method](type, reconcile);
      }
    }
  }
  subscribeToNavigation("addEventListener");
  window.addEventListener("pageshow", () => {
    pageActive = true;
    subscribeToNavigation("addEventListener");
    syncComposerEnabled();
  });
  window.addEventListener("pagehide", () => {
    pageActive = false;
    subscribeToNavigation("removeEventListener");
    reconcile();
  });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id) {
      return;
    }
    if (message?.type === codes.CHAT_COMPOSER_SETTINGS_CHANGED) {
      if (message.globalPromptChanged) {
        if (YTT.Constants.supportsComposerCustomPrompt(engine)) {
          mounted?.invalidate();
        }
      } else {
        syncComposerEnabled();
      }
      return;
    }
    if (message?.type === codes.SETTINGS_UPDATED && message.resetRevision) {
      language.reset(message.resetRevision);
      return;
    }
    if (!mounted) {
      return;
    }
    if (message?.type === codes.COMPOSER_ENGINE_CHANGED) {
      const check = send(codes.GET_CHAT_COMPOSER_LANGUAGE).then((response) => {
        if (engineCheck !== check) {
          return;
        }
        engineCheck = undefined;
        if (!response?.ok || response.engine !== engine) {
          engine = response?.engine;
          mounted?.invalidate();
        } else {
          mounted?.render();
        }
      });
      engineCheck = check;
      mounted.render();
    }
    if (message?.type === codes.SETTINGS_UPDATED) {
      language.refresh();
    }
  });
  syncComposerEnabled();
  reconcile();
})();
