(function () {
  "use strict";

  const codes = YTT.Messages;
  const { COMMENT_COMPOSER_TEXT_LIMIT, TARGET_LANGUAGES } = YTT.Constants;
  const {
    button,
    copyFailure,
    copyText,
    errorMessage,
    languagePreference,
    createLanguageSelector,
    createCopyFeedback,
    make,
    measurePreview,
    readEditorText,
    send
  } = YTT.DraftComposer;
  const commentsSelector = "ytd-comments";
  const hiddenSelector = '[hidden], [aria-hidden="true"], [inert]';
  const postCommentsSelector = "ytd-backstage-post-thread-renderer, ytd-post-thread-renderer";
  const replyRenderer = "ytd-comment-reply-dialog-renderer";
  const composerSelector =
    "ytd-comment-simplebox-renderer, ytd-comment-dialog-renderer, ytd-commentbox, yt-commentbox, " +
    replyRenderer;
  const editorSelector =
    ':is(ytd-commentbox, yt-commentbox, ytd-comment-dialog-renderer, ytd-comment-simplebox-renderer) :is([contenteditable]:not([contenteditable="false"]), textarea), #contenteditable-root[contenteditable]:not([contenteditable="false"])';
  const nativeAreas =
    "ytd-comments-header-renderer, #reply-dialog, #reply-dialog-container, ytd-comment-engagement-bar " +
    replyRenderer;
  const inlineMarker = "[data-ytt-comment-inline]";
  const SHORT_LANGUAGE_LABELS = Object.freeze({
    "zh-CN": "ZH-CN",
    "zh-TW": "ZH-TW",
    en: "EN",
    ja: "JA",
    ko: "KO",
    fr: "FR",
    de: "DE",
    es: "ES",
    it: "IT",
    pt: "PT",
    ru: "RU",
    ar: "AR",
    hi: "HI"
  });
  const COMPACT_LANG_MAX_WIDTH = 380;

  function findNativeButton(node) {
    if (!node) {
      return null;
    }
    return node.matches?.("button, a") ? node : node.querySelector?.("button, a") || node;
  }

  let engine = YTT.Constants.DEFAULT_COMMENT_COMPOSER_MODEL_ID;
  let uiLanguage = "zh-CN";
  const label = (key, ...values) => YTT.UILanguage?.textFor?.(uiLanguage, key, ...values) || "";
  const language = languagePreference(
    codes.GET_COMMENT_COMPOSER_LANGUAGE,
    codes.SAVE_COMMENT_COMPOSER_LANGUAGE
  );
  const darkMedia =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  let route;
  let comments;
  let frame = null;
  const controllers = new Map();
  const candidates = new Set();

  function isDarkTheme() {
    return YTT.Utils.youtubeTheme(
      document.documentElement,
      document.querySelector("ytd-app"),
      Boolean(darkMedia?.matches)
    ).dark;
  }

  function editorFor(anchor) {
    return [...anchor.querySelectorAll(editorSelector)].find(
      (editor) =>
        !editor.closest(inlineMarker) &&
        !editor.closest(hiddenSelector) &&
        editor.checkVisibility({ visibilityProperty: true })
    );
  }

  function inCommentArea(anchor) {
    return (
      anchor.closest(nativeAreas) ||
      (route?.postId && !anchor.closest("ytd-backstage-post-renderer, ytd-post-renderer"))
    );
  }

  function active(anchor) {
    return comments?.contains(anchor) && inCommentArea(anchor) && editorFor(anchor);
  }

  function currentRoute() {
    return YTT.Utils.commentRoute(new URL(location.href));
  }

  function addComposer(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE || node.closest(inlineMarker)) {
      return;
    }
    const composer =
      node.closest("ytd-comment-simplebox-renderer") ||
      node.closest("ytd-comment-dialog-renderer, " + replyRenderer) ||
      node.closest("ytd-commentbox, yt-commentbox");
    if (composer && inCommentArea(composer)) {
      candidates.add(composer);
    }
  }

  function collectComposers(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE || node.closest(inlineMarker)) {
      return;
    }
    addComposer(node);
    for (const composer of node.querySelectorAll(composerSelector)) {
      addComposer(composer);
    }
  }

  function queryNative(root, selector) {
    if (!root) {
      return null;
    }
    return [...root.querySelectorAll(selector)].find((node) => !node.closest(inlineMarker)) || null;
  }

  function resolveSlots(anchor, editor) {
    const box =
      editor.closest("ytd-commentbox, yt-commentbox") ||
      editor.closest("ytd-comment-dialog-renderer, " + replyRenderer) ||
      anchor;
    const footer = queryNative(box, "#footer");
    const buttons = queryNative(footer || box, "#buttons");
    const emojiContainer = queryNative(footer, "#emoji");
    const emojiButton =
      queryNative(
        emojiContainer,
        "#emoji-button, yt-icon-button, ytd-button-renderer, yt-button-shape, button"
      ) || queryNative(footer, "#emoji-button");
    const actionScope = buttons || footer || box;
    const cancelBtn = queryNative(actionScope, "#cancel-button, #cancel, #cancel-reply");
    const submitBtn = queryNative(actionScope, "#submit-button, #submit, .native-submit");
    const creationBox = queryNative(box, "#creation-box");
    const inputContainer =
      editor.closest("tp-yt-paper-input-container, #input-container") ||
      queryNative(creationBox || box, "tp-yt-paper-input-container, #input-container");
    return {
      box,
      footer,
      buttons,
      emojiContainer,
      emojiButton,
      cancelBtn,
      submitBtn,
      creationBox,
      inputContainer
    };
  }

  function findAddOnHost(slots) {
    const container = slots.inputContainer;
    if (!container) {
      return null;
    }
    if (container.shadowRoot?.querySelector('slot[name="add-on"]')) {
      return { kind: "slot", host: container };
    }
    const addOnContent = queryNative(container, ".add-on-content");
    if (
      addOnContent &&
      !addOnContent.closest(hiddenSelector) &&
      getComputedStyle(addOnContent).display !== "none"
    ) {
      return { kind: "light-addon", host: addOnContent };
    }
    const lightUnderline = queryNative(container, ".underline, #underline");
    if (lightUnderline && lightUnderline.parentElement === container) {
      return { kind: "after-underline", host: lightUnderline };
    }
    return null;
  }

  function paintedUnderlineRect(underline) {
    if (!underline) {
      return null;
    }
    const rect = underline.getBoundingClientRect();
    if (rect.width <= 0) {
      return null;
    }
    if (rect.height > 0) {
      return rect;
    }
    // Polymer 的零高度容器由子节点绘制横线，收起的焦点线宽度为零。
    let top = rect.top;
    let bottom = rect.bottom;
    for (const line of underline.querySelectorAll(".focused-line, .unfocused-line")) {
      const bounds = line.getBoundingClientRect();
      if (
        bounds.width > 0 &&
        bounds.height > 0 &&
        line.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      ) {
        top = Math.min(top, bounds.top);
        bottom = Math.max(bottom, bounds.bottom);
      }
    }
    return { top, bottom };
  }

  let inkContext = null;
  const INK_LINE_CHAR_LIMIT = 400;

  // 取 node 内第一个或最后一个可见叶子（有字形的文本或图片）的墨迹边界。
  // 文本取该行真实字形的上/下沿，而不是 Range 的行盒或块盒，
  // 避免 <div> 行、<br> 与表情图片的盒子高度让同一段文字量出不同边界。
  function measureInkEdge(root, edge) {
    if (!root) {
      return null;
    }
    const leaves = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE ? /\S/.test(node.data) : node.localName === "img") {
        leaves.push(node);
      }
    }
    if (edge === "last") {
      leaves.reverse();
    }
    for (const leaf of leaves) {
      const bounds = leaf.nodeType === Node.TEXT_NODE ? inkOfText(leaf, edge) : inkOfImage(leaf);
      if (bounds) {
        return bounds;
      }
    }
    return null;
  }

  function inkOfImage(image) {
    const rect = image.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? { top: rect.top, bottom: rect.bottom } : null;
  }

  function inkOfText(textNode, edge) {
    const fromEnd = edge === "last";
    const data = fromEnd ? textNode.data.slice(-INK_LINE_CHAR_LIMIT * 2) : textNode.data;
    const offset = textNode.data.length - data.length;
    const pieces = [];
    for (let index = 0; index < data.length;) {
      const width = data.codePointAt(index) > 0xffff ? 2 : 1;
      pieces.push([index + offset, index + offset + width]);
      index += width;
    }
    if (fromEnd) {
      pieces.reverse();
    }
    const range = document.createRange();
    let anchor = null;
    let line = "";
    for (const [start, end] of pieces.slice(0, INK_LINE_CHAR_LIMIT)) {
      const piece = textNode.data.slice(start, end);
      if (anchor && !/\S/.test(piece)) {
        line = fromEnd ? piece + line : line + piece;
        continue;
      }
      range.setStart(textNode, start);
      range.setEnd(textNode, end);
      const rect = range.getBoundingClientRect();
      if (!/\S/.test(piece) || rect.width <= 0 || rect.height <= 0) {
        continue;
      }
      if (anchor && Math.abs(rect.top - anchor.top) > 1) {
        break;
      }
      anchor ||= rect;
      line = fromEnd ? piece + line : line + piece;
    }
    const parent = textNode.parentElement;
    if (!anchor || !parent) {
      return null;
    }
    inkContext ||= document.createElement("canvas").getContext("2d");
    inkContext.font = getComputedStyle(parent).font;
    const metrics = inkContext.measureText(line);
    // Range 文字盒顶部即字体 ascent 上沿，基线 = 盒顶 + fontBoundingBoxAscent。
    const baseline = anchor.top + metrics.fontBoundingBoxAscent;
    return {
      top: baseline - metrics.actualBoundingBoxAscent,
      bottom: baseline + metrics.actualBoundingBoxDescent
    };
  }

  function findUnderlineRect(slots) {
    const container = slots.inputContainer;
    const selector = ".underline, #underline, .unfocused-line";
    const shadowRect = paintedUnderlineRect(container?.shadowRoot?.querySelector(selector));
    const underline =
      shadowRect || paintedUnderlineRect(queryNative(slots.creationBox || slots.box, selector));
    if (underline) {
      return underline;
    }
    const host = slots.creationBox || container;
    if (host) {
      const borderBottom = parseFloat(getComputedStyle(host).borderBottomWidth) || 0;
      if (borderBottom > 0) {
        const rect = host.getBoundingClientRect();
        if (rect.width > 0) {
          return { top: rect.bottom - borderBottom, bottom: rect.bottom };
        }
      }
    }
    return null;
  }

  function stopKeyboardBubble(node) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      node.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  function createInlineComposer({ anchor, editor, active: isActive, request }) {
    const area = make("div", "ytt-comment-inline-area");
    area.dataset.yttCommentInline = "area";
    area.lang = uiLanguage;
    area.hidden = true;

    const resultBox = make("div", "ytt-comment-inline-result");
    resultBox.hidden = true;

    const resultText = make("p", "ytt-comment-inline-text");
    const resultValue = document.createTextNode("");
    resultText.dir = "auto";
    resultText.setAttribute("aria-label", label("externalSubtitles.library.translation"));

    const expandToggle = button("ytt-comment-inline-toggle", label("composer.expandTranslation"));
    expandToggle.dir = "auto";
    expandToggle.setAttribute("aria-expanded", "false");
    expandToggle.hidden = true;

    resultBox.append(resultText, expandToggle);

    const feedback = make("div", "ytt-comment-inline-feedback");
    feedback.dir = "auto";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.hidden = true;

    area.append(resultBox, feedback);

    const leftControls = make("div", "ytt-comment-inline-left");
    leftControls.dataset.yttCommentInline = "left";

    const { wrap: langWrap, label: langLabel, select } = createLanguageSelector();
    select.setAttribute("aria-label", label("composer.targetLanguage"));
    select.value = language.value;

    const copied = createCopyFeedback();
    resultText.append(resultValue, copied.node);

    const customPrompt = YTT.DraftComposer.createCustomPromptControl({
      onSave: syncPromptIdentity,
      onEdit: syncPromptIdentity,
      getUiLanguage: () => uiLanguage
    });
    customPrompt.panel.dataset.yttCommentInline = "custom-prompt";

    leftControls.append(langWrap, customPrompt.triggerBtn);

    const translateBtn = button("ytt-comment-inline-translate", label("common.action.translate"));
    translateBtn.dir = "auto";
    translateBtn.dataset.yttCommentInline = "translate";

    stopKeyboardBubble(area);
    stopKeyboardBubble(leftControls);
    stopKeyboardBubble(translateBtn);

    let disposed = false;
    let revision = 0;
    let requestSeq = 0;
    let activeRequestId = 0;
    let copying = null;
    let result = null;
    let writing = false;
    let promptIdentity = "";
    let expanded = false;
    let compactLang = false;
    let lastObservedText = readEditorText(editor);
    let lastObservedMarkup = editor.innerHTML;
    let hadNonEmptyBody = Boolean(lastObservedText.trim());
    let layoutFrame = null;
    let observedBox = null;
    let observedFooter = null;

    function syncEngine() {
      if (disposed) {
        return;
      }
      const supported = YTT.Constants.supportsComposerCustomPrompt(engine);
      if (customPrompt.isSupported() !== supported) {
        customPrompt.setSupported(supported);
        promptIdentity = customPrompt.getCurrentPrompt();
      }
    }

    function syncPromptIdentity(next) {
      if (promptIdentity !== next) {
        promptIdentity = next;
        invalidate();
      }
    }

    function syncTheme() {
      const theme = isDarkTheme() ? "dark" : "light";
      area.dataset.yttTheme = theme;
      leftControls.dataset.yttTheme = theme;
      translateBtn.dataset.yttTheme = theme;
      customPrompt.panel.dataset.yttTheme = theme;
    }

    function syncSelectTitle() {
      const code = select.value;
      const fullLabel = YTT.Utils.languageLabel(code);
      select.title = label("composer.targetLanguageWithName", fullLabel);
      select.setAttribute("aria-label", label("composer.targetLanguage"));
      langLabel.textContent = compactLang ? SHORT_LANGUAGE_LABELS[code] || fullLabel : fullLabel;
    }

    function applyLanguageOptionLabels(short) {
      if (compactLang === short) {
        return;
      }
      compactLang = short;
      const current = select.value;
      for (const option of select.options) {
        option.textContent = short
          ? SHORT_LANGUAGE_LABELS[option.value] || YTT.Utils.languageLabel(option.value)
          : YTT.Utils.languageLabel(option.value);
      }
      select.value = current;
      syncSelectTitle();
      if (short) {
        leftControls.dataset.yttCompactLang = "true";
      } else {
        delete leftControls.dataset.yttCompactLang;
      }
    }

    function syncAreaVisibility() {
      area.hidden = resultBox.hidden && feedback.hidden;
      const hostBox = observedBox || resolveSlots(anchor, editor).box;
      if (hostBox) {
        if (area.hidden) {
          delete hostBox.dataset.yttHasTranslation;
        } else {
          hostBox.dataset.yttHasTranslation = "true";
        }
      }
    }

    function setCopied(visible) {
      copied.update(visible, label("composer.copied"));
    }

    let feedbackContent;
    function renderFeedback() {
      const message = feedbackContent?.error
        ? errorMessage(feedbackContent.code, uiLanguage)
        : label(feedbackContent?.key, ...(feedbackContent?.values || []));
      if (feedback.textContent !== message) {
        feedback.textContent = message;
      }
      if (feedbackContent?.code) {
        YTT.LocalResourceActions?.link(feedback, feedbackContent.code, "draft", uiLanguage);
      }
      feedback.hidden = !message;
      syncAreaVisibility();
    }

    function setFeedback(key, ...values) {
      feedbackContent = key ? { key, values } : undefined;
      renderFeedback();
    }

    function renderButtons() {
      const busy = activeRequestId !== 0;
      select.disabled = !language.ready;
      translateBtn.disabled = !language.ready || busy || copying || !lastObservedText.trim();
      const action = result?.original ? "composer.restore" : result ? "composer.insert" : "common.action.translate";
      const translateLabel = label("common.action.translate");
      if (result && translateLabel !== result.fallbackLabel) {
        // 用当前语言的翻译文案作宽度基准，保护操作栏各控件的位置。
        translateBtn.style.removeProperty("min-inline-size");
        translateBtn.textContent = translateLabel;
        const width =
          translateBtn.getBoundingClientRect().width / (translateBtn.currentCSSZoom || 1);
        translateBtn.style.minInlineSize = `${width}px`;
        result.fallbackLabel = translateLabel;
      } else if (!result) {
        translateBtn.style.removeProperty("min-inline-size");
      }
      translateBtn.textContent = label(action);
      translateBtn.title = label(result ? action : "composer.translateAndCopy");
      if (busy) {
        translateBtn.dataset.yttLoading = "true";
        translateBtn.setAttribute("aria-busy", "true");
      } else {
        delete translateBtn.dataset.yttLoading;
        translateBtn.removeAttribute("aria-busy");
      }
    }

    function updateOverflow() {
      if (disposed || resultBox.hidden || !resultText.textContent) {
        delete resultText.dataset.yttClamped;
        expandToggle.hidden = true;
        return;
      }
      if (resultText.clientWidth === 0) {
        return;
      }
      const overflows = measurePreview(resultText, expanded);
      if (!overflows) {
        expanded = false;
        expandToggle.hidden = true;
        expandToggle.setAttribute("aria-expanded", "false");
        return;
      }
      if (expanded) {
        expandToggle.textContent = label("common.action.hideTranslation");
        expandToggle.setAttribute("aria-expanded", "true");
      } else {
        expandToggle.textContent = label("composer.expandTranslation");
        expandToggle.setAttribute("aria-expanded", "false");
      }
      expandToggle.hidden = false;
    }

    function updateCompactLayout() {
      if (disposed) {
        return;
      }
      const host = observedFooter || observedBox;
      const width = host ? host.clientWidth : 0;
      if (!width) {
        return;
      }
      applyLanguageOptionLabels(width < COMPACT_LANG_MAX_WIDTH);
    }

    function scheduleLayoutMeasure() {
      if (disposed || layoutFrame !== null) {
        return;
      }
      layoutFrame = requestAnimationFrame(() => {
        layoutFrame = null;
        if (disposed) {
          return;
        }
        const slots = resolveSlots(anchor, editor);
        syncNativeButtonMetrics(slots);
        syncAreaMetrics(slots);
        updateCompactLayout();
        updateOverflow();
        syncPromptPosition(slots);
      });
    }

    function invalidate() {
      revision++;
      activeRequestId = 0;
      result = null;
      copying = null;
      expanded = false;
      resultBox.hidden = true;
      resultValue.data = "";
      delete resultText.dataset.yttClamped;
      expandToggle.hidden = true;
      expandToggle.setAttribute("aria-expanded", "false");
      setCopied(false);
      setFeedback("");
      syncAreaVisibility();
      renderButtons();
    }

    function isOpenEditor() {
      return !disposed && editor.isConnected && translateBtn.isConnected && isActive();
    }

    function isCurrent(draft) {
      return (
        isOpenEditor() &&
        draft.revision === revision &&
        (draft.original ? draft.filledText : draft.text) === readEditorText(editor) &&
        draft.markup === editor.innerHTML &&
        draft.targetLanguage === select.value &&
        draft.customPrompt === customPrompt.getCurrentPrompt() &&
        draft.engine === engine
      );
    }

    function handleEditorTextChange() {
      if (disposed || writing) {
        return;
      }
      const nextText = readEditorText(editor);
      const nextMarkup = editor.innerHTML;
      if (nextText === lastObservedText && nextMarkup === lastObservedMarkup) {
        return;
      }
      lastObservedText = nextText;
      lastObservedMarkup = nextMarkup;
      if (nextText.trim()) {
        hadNonEmptyBody = true;
      } else if (hadNonEmptyBody) {
        hadNonEmptyBody = false;
        customPrompt.clearSaved();
        promptIdentity = "";
      }
      invalidate();
    }

    const valueEditor = editor.matches("textarea, input");

    function captureEditor() {
      return {
        text: readEditorText(editor),
        markup: editor.innerHTML,
        nodes: valueEditor ? [] : Array.from(editor.childNodes, (node) => node.cloneNode(true))
      };
    }

    function matchesSnapshot(snapshot) {
      return readEditorText(editor) === snapshot.text && editor.innerHTML === snapshot.markup;
    }

    function restoreEditor(snapshot, notify = true) {
      if (valueEditor) {
        editor.value = snapshot.text;
      } else {
        editor.replaceChildren(...snapshot.nodes.map((node) => node.cloneNode(true)));
      }
      if (notify) {
        editor.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            composed: true,
            inputType: "insertReplacementText"
          })
        );
      }
    }

    function applyResult(draft) {
      const current = () => result === draft && isCurrent(draft);
      if (!current()) {
        handleEditorTextChange();
        if (result === draft) {
          invalidate();
        }
        return;
      }
      const before = captureEditor();
      const original = draft.original;
      let succeeded = false;
      YTT.DraftComposer.editNativeDraft(
        editor,
        () => {
          writing = true;
          try {
            try {
              if (original) {
                restoreEditor(original);
                succeeded = matchesSnapshot(original);
              } else {
                document.execCommand("insertText", false, draft.translation);
                const expected = draft.translation.replace(/\r\n?/g, "\n");
                succeeded =
                  readEditorText(editor) ===
                  (valueEditor ? expected : expected.replace(/\u00a0/g, " "));
              }
            } catch {
              succeeded = false;
            }
            if (!succeeded && !matchesSnapshot(before)) {
              restoreEditor(before);
              if (!matchesSnapshot(before)) {
                restoreEditor(before, false);
              }
            }
          } finally {
            writing = false;
          }
        },
        () => current() && matchesSnapshot(before)
      );
      if (!succeeded) {
        if (current()) {
          setFeedback("composer.couldNotUpdateEditorTry");
        }
        return;
      }
      lastObservedText = readEditorText(editor);
      lastObservedMarkup = editor.innerHTML;
      draft.markup = lastObservedMarkup;
      draft.filledText = original ? null : lastObservedText;
      draft.original = original ? null : before;
      resultBox.hidden = !original;
      setCopied(Boolean(original && draft.copied));
      setFeedback(original && !draft.copied ? copyFailure : "");
      scheduleLayoutMeasure();
      renderButtons();
    }

    function updateLanguage() {
      if (disposed) {
        return;
      }
      if (select.value !== language.value) {
        select.value = language.value;
        syncSelectTitle();
        invalidate();
      } else {
        syncSelectTitle();
        renderButtons();
      }
    }

    const resizeObserver =
      typeof ResizeObserver === "function" ? new ResizeObserver(scheduleLayoutMeasure) : null;

    function observeContainers(box, footer) {
      if (!resizeObserver) {
        observedBox = box;
        observedFooter = footer;
        return;
      }
      if (observedBox === box && observedFooter === footer) {
        return;
      }
      resizeObserver.disconnect();
      observedBox = box;
      observedFooter = footer;
      if (box) {
        resizeObserver.observe(box);
      }
      if (footer && footer !== box) {
        resizeObserver.observe(footer);
      }
    }

    function mountArea(slots) {
      const addOn = findAddOnHost(slots);
      if (addOn) {
        if (addOn.kind === "slot") {
          if (area.slot !== "add-on") {
            area.slot = "add-on";
          }
          if (area.parentElement !== addOn.host) {
            addOn.host.append(area);
          }
          return;
        }
        if (area.hasAttribute("slot")) {
          area.removeAttribute("slot");
        }
        if (addOn.kind === "light-addon") {
          if (area.parentElement !== addOn.host) {
            addOn.host.append(area);
          }
          return;
        }
        if (addOn.kind === "after-underline") {
          if (addOn.host.nextElementSibling !== area) {
            addOn.host.after(area);
          }
          return;
        }
      }
      if (area.hasAttribute("slot")) {
        area.removeAttribute("slot");
      }
      const { box, footer, creationBox, cancelBtn, submitBtn } = slots;
      if (footer && footer.parentElement) {
        if (footer.previousElementSibling !== area) {
          footer.before(area);
        }
        return;
      }
      if (creationBox && creationBox.parentElement) {
        if (creationBox.nextElementSibling !== area) {
          creationBox.after(area);
        }
        return;
      }
      const inputHost =
        editor.closest("tp-yt-paper-input-container, ytd-emoji-input, #input-container") || editor;
      if (inputHost && inputHost.parentElement && inputHost.parentElement !== editor) {
        if (inputHost.nextElementSibling !== area) {
          inputHost.after(area);
        }
        return;
      }
      const actionAnchor = cancelBtn || submitBtn;
      if (actionAnchor && actionAnchor.parentElement && box.contains(actionAnchor)) {
        if (actionAnchor.previousElementSibling !== area) {
          actionAnchor.before(area);
        }
      }
    }

    function syncAreaMetrics(slots) {
      const editorStyle = getComputedStyle(editor);
      if (editorStyle.fontFamily) {
        area.style.setProperty("--ytt-inline-text-font-family", editorStyle.fontFamily);
      }
      if (editorStyle.fontSize) {
        area.style.setProperty("--ytt-inline-text-font-size", editorStyle.fontSize);
      }
      if (editorStyle.lineHeight && editorStyle.lineHeight !== "normal") {
        area.style.setProperty("--ytt-inline-text-line-height", editorStyle.lineHeight);
      }
      if (area.hidden) {
        return;
      }
      const underline = findUnderlineRect(slots);
      const editorRect = editor.getBoundingClientRect();
      if (!underline || editorRect.height <= 0) {
        area.style.removeProperty("--ytt-inline-area-gap-top");
        return;
      }
      const editorPadBottom = parseFloat(editorStyle.paddingBottom) || 0;
      const contentBottom = editorRect.bottom - editorPadBottom;
      const lineHeight =
        parseFloat(editorStyle.lineHeight) || (parseFloat(editorStyle.fontSize) || 14) * 1.5;
      const inkBounds = measureInkEdge(editor, "last");
      // 末尾存在无字形的空行时，字形远高于输入区底部，改用内容区底部作参考，避免间距被放大。
      const origBottom =
        inkBounds && contentBottom - inkBounds.bottom <= lineHeight
          ? inkBounds.bottom
          : contentBottom;
      const aboveGap = underline.top - origBottom;

      const currentPad = parseFloat(getComputedStyle(area).paddingTop) || 0;
      const targetNode = !resultBox.hidden && resultText.textContent ? resultText : area;
      const targetBounds = measureInkEdge(targetNode, "first");
      const naturalTargetTop =
        (targetBounds ? targetBounds.top : targetNode.getBoundingClientRect().top) - currentPad;
      const naturalBelowGap = naturalTargetTop - underline.bottom;

      if (aboveGap >= 0 && naturalBelowGap >= -2) {
        const needed = Math.max(0, Math.min(16, Math.round(aboveGap - naturalBelowGap)));
        area.style.setProperty("--ytt-inline-area-gap-top", `${needed}px`);
      }
    }

    function syncPromptPosition(slots) {
      const panel = customPrompt.panel;
      if (panel.hidden) {
        return;
      }
      const underline = findUnderlineRect(slots);
      const bounds = panel.getBoundingClientRect();
      let offset = 0;
      if (underline && bounds.height > 0) {
        // 译文没有可见外框，使用首行字形上沿，排除行盒顶部的留白。
        const translationInk = resultBox.hidden ? null : measureInkEdge(resultText, "first");
        const hasVisibleInk =
          translationInk && translationInk.top < resultText.getBoundingClientRect().bottom;
        const nextContent = [resultBox, feedback].filter((node) => !node.hidden);
        const controls = [
          findNativeButton(slots.emojiButton) || slots.emojiButton,
          select,
          findNativeButton(slots.cancelBtn),
          translateBtn,
          findNativeButton(slots.submitBtn)
        ];
        const lowerEdge = hasVisibleInk
          ? translationInk.top
          : Math.min(
              ...[...nextContent, ...controls]
                .filter((node) => node?.checkVisibility({ visibilityProperty: true }))
                .map((node) => node.getBoundingClientRect().top)
            );
        const available = lowerEdge - underline.bottom;
        if (Number.isFinite(available) && available >= bounds.height) {
          const centeredTop = underline.bottom + (available - bounds.height) / 2;
          offset = (centeredTop - bounds.top) / (panel.currentCSSZoom || 1);
        }
      }
      // 仅移动文本框的绘制和命中位置，保留面板原有布局高度。
      panel.style.setProperty("--ytt-prompt-offset", `${offset}px`);
    }

    function mountLeftControls(slots) {
      const { footer, buttons, emojiContainer, emojiButton, cancelBtn, submitBtn } = slots;
      let useInsideEmoji = false;
      if (footer && emojiContainer && emojiButton && emojiContainer.contains(emojiButton)) {
        const emojiStyle = getComputedStyle(emojiContainer);
        if (parseFloat(emojiStyle.flexGrow) > 0) {
          useInsideEmoji = true;
        }
      }
      if (useInsideEmoji) {
        delete leftControls.dataset.yttPushRight;
        if (emojiButton.nextElementSibling !== leftControls) {
          emojiButton.after(leftControls);
        }
        return;
      }
      if (footer) {
        const leftAnchor =
          emojiContainer && emojiContainer.parentElement === footer
            ? emojiContainer
            : emojiButton && emojiButton.parentElement === footer
              ? emojiButton
              : null;
        leftControls.dataset.yttPushRight = "true";
        if (leftAnchor) {
          if (leftAnchor.nextElementSibling !== leftControls) {
            leftAnchor.after(leftControls);
          }
          return;
        }
        if (buttons && buttons.parentElement === footer) {
          if (buttons.previousElementSibling !== leftControls) {
            buttons.before(leftControls);
          }
          return;
        }
        if (leftControls.parentElement !== footer) {
          footer.prepend(leftControls);
        }
        return;
      }
      delete leftControls.dataset.yttPushRight;
      const actionAnchor = cancelBtn || submitBtn;
      if (actionAnchor && actionAnchor.parentElement) {
        if (actionAnchor.previousElementSibling !== leftControls) {
          actionAnchor.before(leftControls);
        }
        return;
      }
      if (area.nextElementSibling !== leftControls) {
        area.after(leftControls);
      }
    }

    function mountTranslateButton(slots) {
      const { buttons, cancelBtn, submitBtn } = slots;
      if (cancelBtn && submitBtn && cancelBtn.parentElement === submitBtn.parentElement) {
        if (cancelBtn.nextElementSibling !== translateBtn) {
          cancelBtn.after(translateBtn);
        }
      } else if (submitBtn && submitBtn.parentElement) {
        if (submitBtn.previousElementSibling !== translateBtn) {
          submitBtn.before(translateBtn);
        }
      } else if (cancelBtn && cancelBtn.parentElement) {
        if (cancelBtn.nextElementSibling !== translateBtn) {
          cancelBtn.after(translateBtn);
        }
      } else if (buttons) {
        if (translateBtn.parentElement !== buttons) {
          buttons.append(translateBtn);
        }
      } else if (leftControls.nextElementSibling !== translateBtn) {
        leftControls.after(translateBtn);
      }
      const parent = translateBtn.parentElement;
      if (parent) {
        const gap = parseFloat(getComputedStyle(parent).columnGap) || 0;
        if (gap > 0) {
          delete translateBtn.dataset.yttInlineGap;
        } else {
          translateBtn.dataset.yttInlineGap = "true";
        }
      }
    }

    function syncNativeButtonMetrics(slots) {
      const submitNative = findNativeButton(slots.submitBtn);
      const cancelNative = findNativeButton(slots.cancelBtn);
      const sizeRef = submitNative || cancelNative;
      const textRef = cancelNative || submitNative;
      if (!sizeRef || !textRef) {
        return;
      }
      const rect = sizeRef.getBoundingClientRect();
      const sizeStyle = getComputedStyle(sizeRef);
      const textStyle = getComputedStyle(textRef);
      if (rect.height >= 24 && rect.height <= 56) {
        const height = `${Math.round(rect.height)}px`;
        translateBtn.style.setProperty("--ytt-inline-btn-height", height);
      }
      if (sizeStyle.borderRadius && sizeStyle.borderRadius !== "0px") {
        translateBtn.style.setProperty("--ytt-inline-btn-radius", sizeStyle.borderRadius);
      } else if (rect.height >= 24) {
        translateBtn.style.setProperty(
          "--ytt-inline-btn-radius",
          `${Math.round(rect.height / 2)}px`
        );
      }
      const padStart = parseFloat(textStyle.paddingInlineStart || textStyle.paddingLeft);
      const padEnd = parseFloat(textStyle.paddingInlineEnd || textStyle.paddingRight);
      if (padStart >= 8 && padEnd >= 8) {
        translateBtn.style.setProperty("--ytt-inline-btn-pad-start", `${Math.round(padStart)}px`);
        translateBtn.style.setProperty("--ytt-inline-btn-pad-end", `${Math.round(padEnd)}px`);
      }
      if (textStyle.fontSize) {
        translateBtn.style.setProperty("--ytt-inline-btn-font-size", textStyle.fontSize);
      }
      if (textStyle.fontWeight) {
        translateBtn.style.setProperty("--ytt-inline-btn-font-weight", textStyle.fontWeight);
      }
      if (textStyle.fontFamily) {
        translateBtn.style.setProperty("--ytt-inline-btn-font-family", textStyle.fontFamily);
      }
    }

    function ensureMounted() {
      if (disposed) {
        return;
      }
      const slots = resolveSlots(anchor, editor);
      mountArea(slots);
      if (customPrompt.panel.slot !== area.slot) {
        customPrompt.panel.slot = area.slot;
      }
      if (area.parentElement && area.previousElementSibling !== customPrompt.panel) {
        area.before(customPrompt.panel);
      }
      mountLeftControls(slots);
      mountTranslateButton(slots);
      syncNativeButtonMetrics(slots);
      syncAreaMetrics(slots);
      observeContainers(slots.box, slots.footer);
      syncTheme();
      syncEngine();
      updateCompactLayout();
      updateOverflow();
      syncPromptPosition(slots);
    }

    select.addEventListener("change", (event) => {
      if (!event.isTrusted || !TARGET_LANGUAGES.includes(select.value)) {
        updateLanguage();
        return;
      }
      syncSelectTitle();
      invalidate();
      language.save(select.value, (message) => {
        if (!disposed) {
          setFeedback(message);
        }
      });
    });

    expandToggle.addEventListener("click", () => {
      if (disposed || resultBox.hidden) {
        return;
      }
      expanded = !expanded;
      updateOverflow();
    });

    translateBtn.addEventListener("click", async (event) => {
      if (!event.isTrusted || translateBtn.disabled || !isOpenEditor()) {
        return;
      }
      while (enabledCheck) {
        await enabledCheck;
      }
      if (translateBtn.disabled || !isOpenEditor()) {
        return;
      }
      customPrompt.commitIfExpanded();
      if (result) {
        applyResult(result);
        return;
      }
      const text = readEditorText(editor);
      lastObservedText = text;
      lastObservedMarkup = editor.innerHTML;
      if (!text.trim()) {
        renderButtons();
        return;
      }
      invalidate();
      if (text.length > COMMENT_COMPOSER_TEXT_LIMIT) {
        setFeedback("composer.comment.tooLong", COMMENT_COMPOSER_TEXT_LIMIT);
        return;
      }
      const reqId = ++requestSeq;
      activeRequestId = reqId;
      const customPromptText = customPrompt.getSavedPrompt();
      const draft = {
        revision,
        text,
        markup: lastObservedMarkup,
        targetLanguage: select.value,
        customPrompt: customPromptText,
        engine
      };
      renderButtons();

      YTT.LocalResourceActions?.clear("draft");
      const response = await request(draft);
      while (enabledCheck) {
        await enabledCheck;
      }
      if (activeRequestId === reqId) {
        activeRequestId = 0;
      }
      renderButtons();

      if (!isCurrent(draft)) {
        return;
      }
      if (!response?.ok || !response.translation?.trim()) {
        feedbackContent = { error: true, code: response?.code };
        renderFeedback();
        return;
      }

      draft.translation = response.translation;
      result = draft;
      resultText.lang = draft.targetLanguage;
      resultValue.data = draft.translation;
      expanded = false;
      resultBox.hidden = false;
      setFeedback("");
      syncAreaVisibility();
      syncAreaMetrics(resolveSlots(anchor, editor));
      updateOverflow();

      copying = draft;
      renderButtons();
      const copiedOk = await copyText(draft.translation);
      if (copying === draft) {
        copying = null;
      }
      renderButtons();

      if (result !== draft || !isCurrent(draft)) {
        return;
      }
      draft.copied = copiedOk;
      if (copiedOk) {
        setCopied(true);
        setFeedback("");
      } else {
        setCopied(false);
        setFeedback(copyFailure);
      }
      scheduleLayoutMeasure();
    });

    editor.addEventListener("input", handleEditorTextChange);
    editor.addEventListener("compositionend", handleEditorTextChange);
    const editorObserver = new MutationObserver(handleEditorTextChange);
    editorObserver.observe(editor, {
      childList: true,
      subtree: true,
      characterData: true
    });

    const unsubscribeLanguage = language.subscribe(updateLanguage);
    syncSelectTitle();
    ensureMounted();
    renderButtons();

    return {
      editor,
      ensureMounted,
      syncTheme,
      syncEngine,
      syncLocale() {
        area.lang = uiLanguage;
        leftControls.lang = uiLanguage;
        translateBtn.lang = uiLanguage;
        resultText.setAttribute("aria-label", label("externalSubtitles.library.translation"));
        syncSelectTitle();
        renderFeedback();
        expandToggle.textContent = label(
          expanded ? "common.action.hideTranslation" : "composer.expandTranslation"
        );
        customPrompt.syncLocale();
        setCopied(Boolean(result?.copied && !result.original));
        renderButtons();
      },
      invalidate,
      dispose() {
        disposed = true;
        revision++;
        activeRequestId = 0;
        if (layoutFrame !== null) {
          cancelAnimationFrame(layoutFrame);
          layoutFrame = null;
        }
        unsubscribeLanguage();
        editorObserver.disconnect();
        resizeObserver?.disconnect();
        editor.removeEventListener("input", handleEditorTextChange);
        editor.removeEventListener("compositionend", handleEditorTextChange);
        if (observedBox) {
          delete observedBox.dataset.yttHasTranslation;
        }
        customPrompt.destroy();
        customPrompt.panel.remove();
        area.remove();
        leftControls.remove();
        translateBtn.remove();
      }
    };
  }

  function syncAllThemes() {
    for (const controller of controllers.values()) {
      controller.syncTheme();
    }
  }

  let composerEnabled = true;
  let enabledCheck = null;

  function disposeAllComposers() {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    for (const controller of controllers.values()) {
      controller.invalidate?.();
      controller.dispose();
    }
    controllers.clear();
  }

  function syncComposerEnabled() {
    const check = send(codes.GET_COMMENT_COMPOSER_LANGUAGE).then(async (response) => {
      if (enabledCheck !== check) {
        return;
      }
      if (response?.ok && response.uiLanguage) {
        const loaded = await YTT.UILanguage?.load?.(response.uiLanguage);
        if (loaded === false && enabledCheck === check && response.uiLanguage !== "en") {
          await YTT.UILanguage.load("en");
        }
        if (enabledCheck !== check) {
          return;
        }
      }
      enabledCheck = null;
      const next = response?.ok ? response.enabled !== false : true;
      if (response?.ok && response.engine) {
        const changed = engine !== response.engine;
        engine = response.engine;
        if (changed) {
          for (const controller of controllers.values()) {
            controller.syncEngine();
            controller.invalidate();
          }
        }
      }
      if (response?.ok && response.uiLanguage) {
        uiLanguage = response.uiLanguage;
        for (const controller of controllers.values()) {
          controller.syncLocale();
        }
      }
      composerEnabled = next;
      if (!next) {
        disposeAllComposers();
      } else if (route && comments?.isConnected) {
        collectComposers(comments);
        schedule();
        language.refresh();
      }
    });
    enabledCheck = check;
  }

  function reconcile() {
    frame = null;
    if (!composerEnabled) {
      disposeAllComposers();
      return;
    }
    if (currentRoute()?.key !== route?.key) {
      syncRoute();
      return;
    }
    if (!comments?.isConnected || comments.closest(hiddenSelector)) {
      findComments();
      return;
    }

    for (const [anchor, controller] of controllers) {
      const currentEditor = comments.contains(anchor) && inCommentArea(anchor) && editorFor(anchor);
      if (!currentEditor) {
        controller.dispose();
        controllers.delete(anchor);
      } else if (controller.editor !== currentEditor) {
        // YouTube 重建输入框节点时销毁旧控制器，确保旧异步响应不会写入新编辑器。
        controller.dispose();
        controllers.delete(anchor);
        candidates.add(anchor);
      } else {
        controller.ensureMounted();
      }
    }

    for (const anchor of candidates) {
      if (controllers.has(anchor)) {
        continue;
      }
      const editor = active(anchor);
      if (!editor) {
        continue;
      }
      const ownerRoute = route;
      const controller = createInlineComposer({
        anchor,
        editor,
        active: () => ownerRoute.key === currentRoute()?.key && editorFor(anchor) === editor,
        request: ({ text, targetLanguage, customPrompt: draftPrompt }) =>
          send(codes.TRANSLATE_COMMENT_DRAFT, {
            videoId: ownerRoute.videoId,
            postId: ownerRoute.postId,
            text,
            targetLanguage,
            ...(draftPrompt ? { customPrompt: draftPrompt } : {})
          })
      });
      controllers.set(anchor, controller);
    }
    candidates.clear();
  }

  function schedule() {
    if (frame === null) {
      frame = requestAnimationFrame(reconcile);
    }
  }

  const sectionChanges = new MutationObserver((records) => {
    for (const record of records) {
      const target = record.target;
      if (target.nodeType === Node.ELEMENT_NODE && target.closest(inlineMarker)) {
        continue;
      }
      if (record.type === "attributes") {
        if (target.matches?.(composerSelector) || target.closest?.(composerSelector)) {
          addComposer(target);
        } else {
          collectComposers(target);
        }
      } else {
        addComposer(target);
        for (const node of record.addedNodes) {
          collectComposers(node);
        }
      }
    }
    if (candidates.size || controllers.size || comments?.closest(hiddenSelector)) {
      schedule();
    }
  });

  const rootChanges = new MutationObserver((records) => {
    const rootSelector = route?.postId
      ? commentsSelector + ", " + postCommentsSelector
      : commentsSelector;
    if (comments) {
      if (
        !comments.isConnected ||
        comments.closest(hiddenSelector) ||
        (route?.postId &&
          !comments.matches(commentsSelector) &&
          records.some(({ addedNodes }) =>
            [...addedNodes].some(
              (node) => node.matches?.(commentsSelector) || node.querySelector?.(commentsSelector)
            )
          ))
      ) {
        findComments();
      }
    } else if (
      records.some(
        ({ target, type, addedNodes }) =>
          (type === "attributes" &&
            (target.matches(rootSelector) || target.querySelector(rootSelector))) ||
          [...addedNodes].some(
            (node) =>
              node.nodeType === Node.ELEMENT_NODE &&
              (node.matches(rootSelector) || node.querySelector(rootSelector))
          )
      )
    ) {
      schedule();
    }
  });

  const themeChanges = new MutationObserver(syncAllThemes);

  function watchTheme() {
    themeChanges.disconnect();
    themeChanges.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["dark", "style", "class"]
    });
    const app = document.querySelector("ytd-app");
    if (app) {
      themeChanges.observe(app, {
        attributes: true,
        attributeFilter: ["dark", "style", "class"]
      });
    }
  }

  function visibleRoot(selector) {
    return [...document.querySelectorAll(selector)].find(
      (root) => !root.closest(hiddenSelector) && root.checkVisibility()
    );
  }

  function commentRoot() {
    // 详情页的评论区可能是帖子渲染器的兄弟节点。优先观察实际评论区。
    if (!route) {
      return null;
    }
    return (
      visibleRoot(commentsSelector) ?? (route.postId ? visibleRoot(postCommentsSelector) : null)
    );
  }

  function findComments() {
    sectionChanges.disconnect();
    rootChanges.disconnect();
    candidates.clear();
    for (const controller of controllers.values()) {
      controller.dispose();
    }
    controllers.clear();
    comments = route && commentRoot();
    if (!route) {
      return;
    }
    watchTheme();
    if (!comments) {
      rootChanges.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["hidden", "aria-hidden", "inert"]
      });
      return;
    }
    // 只监听评论区内部和它的父级链，避免持续扫描整个播放页。
    for (let parent = comments.parentNode; parent; parent = parent.parentNode) {
      rootChanges.observe(parent, {
        childList: true,
        attributeFilter: ["hidden", "aria-hidden", "inert"]
      });
    }
    sectionChanges.observe(comments, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "aria-hidden", "inert", "style", "class", "contenteditable"]
    });
    collectComposers(comments);
    schedule();
  }

  function syncRoute() {
    const next = currentRoute();
    if (next?.key !== route?.key || !comments?.isConnected || commentRoot() !== comments) {
      route = next;
      findComments();
    }
    if (route) {
      syncComposerEnabled();
      language.refresh();
    }
  }

  document.addEventListener("focusin", ({ target }) => {
    if (route && composerEnabled && target.matches?.("[contenteditable], textarea")) {
      if (!comments?.contains(target)) {
        syncRoute();
      }
      addComposer(target);
      schedule();
    }
  });
  darkMedia?.addEventListener("change", syncAllThemes);
  window.addEventListener("yt-navigate-finish", syncRoute);
  window.addEventListener("popstate", syncRoute);
  window.addEventListener("pageshow", syncRoute);
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (!route || sender.id !== chrome.runtime.id) {
      return;
    }
    if (message?.type === codes.COMMENT_COMPOSER_SETTINGS_CHANGED) {
      if (message.globalPromptChanged) {
        if (YTT.Constants.supportsComposerCustomPrompt(engine)) {
          for (const controller of controllers.values()) {
            controller.invalidate();
          }
        }
      } else {
        syncComposerEnabled();
      }
    }
    if (message?.type === codes.SETTINGS_UPDATED && message.resetRevision) {
      language.reset(message.resetRevision);
    } else if (message?.type === codes.COMMENT_COMPOSER_LANGUAGE_CHANGED) {
      language.refresh();
    }
    if (message?.type === codes.COMPOSER_ENGINE_CHANGED) {
      syncComposerEnabled();
    }
  });
  syncRoute();
})();
