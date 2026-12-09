(function () {
  "use strict";

  const codes = YTT.Messages;
  const { DEFAULT_COMMENT_COMPOSER_LANGUAGE, TARGET_LANGUAGES } = YTT.Constants;
  const copyFailure = "composer.copyFailedYouCanSelect";
  const errors = {
    [codes.EMPTY_API_KEY]: "composer.error.missingKey",
    [codes.INVALID_API_KEY]: "composer.error.invalidKey",
    [codes.RATE_LIMITED]: "composer.error.rateLimited",
    [codes.TRANSLATION_TIMEOUT]: "composer.error.timeout",
    [codes.NETWORK_ERROR]: "composer.error.network",
    [codes.SERVICE_UNAVAILABLE]: "composer.error.service",
    [codes.TRANSLATION_OUTPUT_TRUNCATED]: "composer.error.truncated"
  };

  function errorMessage(code, locale) {
    const key = Object.hasOwn(errors, code) ? errors[code] : "common.error.translationFailedRetry";
    return (
      YTT.Utils.localTranslationError(code, locale) ||
      YTT.UILanguage?.textFor(locale, key) ||
      "Translation failed. Try again."
    );
  }

  const BLOCK_TAGS = new Set([
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "BLOCKQUOTE",
    "DD",
    "DIV",
    "DL",
    "DT",
    "FIELDSET",
    "FIGCAPTION",
    "FIGURE",
    "FOOTER",
    "FORM",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HEADER",
    "HR",
    "LI",
    "MAIN",
    "NAV",
    "OL",
    "P",
    "PRE",
    "SECTION",
    "TABLE",
    "TR",
    "UL"
  ]);

  function isElementNode(node) {
    return Boolean(node && node.nodeType === 1);
  }

  function isTextNode(node) {
    return Boolean(node && node.nodeType === 3);
  }

  function isBlockElement(node) {
    return isElementNode(node) && BLOCK_TAGS.has(node.tagName);
  }

  function readEditorText(editor) {
    if (!editor) {
      return "";
    }
    if (editor.tagName === "TEXTAREA" || editor.tagName === "INPUT") {
      return String(editor.value || "").replace(/\r\n?/g, "\n");
    }

    function serializeChildren(parent, isBlockRoot) {
      let out = "";
      let hasContent = false;
      let prevWasBlock = false;
      let prevWasBreak = false;
      for (let child = parent.firstChild; child; child = child.nextSibling) {
        if (isTextNode(child)) {
          const value = String(child.nodeValue || "")
            .replace(/\r\n?/g, "\n")
            .replace(/\u00a0/g, " ");
          if (!value) {
            continue;
          }
          if (prevWasBlock) {
            out += "\n";
            prevWasBlock = false;
          }
          out += value;
          hasContent = true;
          prevWasBreak = value.endsWith("\n");
          continue;
        }
        if (!isElementNode(child) || child.hidden) {
          continue;
        }
        if (child.tagName === "IMG") {
          const alt = child.getAttribute("alt") || "";
          if (alt) {
            if (prevWasBlock) {
              out += "\n";
              prevWasBlock = false;
            }
            out += alt;
            hasContent = true;
            prevWasBreak = false;
          }
          continue;
        }
        if (child.tagName === "BR") {
          // 忽略块级节点末尾由浏览器补上的占位 <br>，保留有效显式换行。
          if (isBlockRoot && !child.nextSibling) {
            continue;
          }
          if (isBlockElement(child.nextSibling) && hasContent && !prevWasBreak) {
            continue;
          }
          out += "\n";
          hasContent = true;
          prevWasBlock = false;
          prevWasBreak = true;
          continue;
        }
        if (isBlockElement(child)) {
          if (hasContent) {
            out += "\n";
          }
          out += serializeChildren(child, true);
          hasContent = true;
          prevWasBlock = true;
          prevWasBreak = false;
          continue;
        }
        const inlineText = serializeChildren(child, false);
        if (inlineText) {
          if (prevWasBlock) {
            out += "\n";
            prevWasBlock = false;
          }
          out += inlineText;
          hasContent = true;
          prevWasBreak = inlineText.endsWith("\n");
        }
      }
      return out;
    }

    return serializeChildren(editor, true);
  }

  async function send(type, fields) {
    try {
      return await chrome.runtime.sendMessage({ type, ...fields });
    } catch (error) {
      return null;
    }
  }

  function languagePreference(getType, saveType, onRefresh) {
    let language = DEFAULT_COMMENT_COMPOSER_LANGUAGE;
    let languageReady = false;
    let languageRevision = 0;
    let resetRevision = 0;
    let pendingSaves = 0;
    let saveQueue = Promise.resolve();
    const listeners = new Set();

    function applyLanguage(value) {
      language = value;
      for (const update of listeners) {
        update();
      }
    }

    async function refreshLanguage() {
      if (pendingSaves) {
        return;
      }
      const revision = ++languageRevision;
      const response = await send(getType);
      if (
        revision === languageRevision &&
        (!response?.ok || (response.resetRevision ?? 0) >= resetRevision)
      ) {
        languageReady = true;
        if (response?.ok) {
          resetRevision = response.resetRevision ?? 0;
        }
        await onRefresh?.(response, () => revision === languageRevision);
        if (revision !== languageRevision) {
          return;
        }
        applyLanguage(
          response?.ok && TARGET_LANGUAGES.includes(response.targetLanguage)
            ? response.targetLanguage
            : language
        );
      }
    }

    function saveLanguage(value, report) {
      const revision = ++languageRevision;
      const generation = resetRevision;
      pendingSaves++;
      applyLanguage(value);
      saveQueue = saveQueue.then(async () => {
        const response = await send(saveType, { targetLanguage: value, resetRevision: generation });
        pendingSaves--;
        const failed = !response?.ok && !response?.stale && revision === languageRevision;
        if (!pendingSaves) {
          await refreshLanguage();
        }
        if (failed && languageRevision === revision + 1) {
          report("composer.error.saveLanguage");
        }
      });
    }

    return {
      get value() {
        return language;
      },
      get ready() {
        return languageReady;
      },
      refresh: refreshLanguage,
      reset(generation) {
        if (generation > resetRevision) {
          resetRevision = generation;
          languageRevision++;
          void refreshLanguage();
        }
      },
      save: saveLanguage,
      subscribe(update) {
        listeners.add(update);
        return () => listeners.delete(update);
      }
    };
  }

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text) {
      node.textContent = text;
    }
    return node;
  }

  function button(className, text) {
    const node = make("button", className, text);
    node.type = "button";
    return node;
  }

  function createMinimalChevronIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "ytt-comment-inline-chevron-icon");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "10");
    svg.setAttribute("height", "10");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M2.5 4.25 6 7.75 9.5 4.25");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  function createLanguageSelector() {
    const wrap = make("span", "ytt-comment-inline-lang-wrap");
    const display = make("span", "ytt-comment-inline-lang-display");
    display.setAttribute("aria-hidden", "true");
    const label = make("span", "ytt-comment-inline-lang-label");
    const chevron = make("span", "ytt-comment-inline-chevron");
    chevron.append(createMinimalChevronIcon());
    display.append(label, chevron);

    const select = make("select", "ytt-comment-inline-lang");
    for (const code of TARGET_LANGUAGES) {
      select.add(new Option(YTT.Utils.languageLabel(code), code));
    }
    wrap.append(display, select);
    return { wrap, label, select };
  }

  function createMinimalCheckIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "ytt-comment-inline-check-icon");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M2 6.2 4.8 9 10 3.2");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.5");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  function createCopyFeedback() {
    const copied = make("span", "ytt-comment-inline-copied");
    copied.setAttribute("role", "status");
    copied.setAttribute("aria-live", "polite");
    copied.hidden = true;
    const copiedCheck = make("span", "ytt-comment-inline-check");
    copiedCheck.setAttribute("aria-hidden", "true");
    copiedCheck.append(createMinimalCheckIcon());
    const copiedText = make("span", "ytt-comment-inline-copied-text");
    copiedText.setAttribute("aria-hidden", "true");
    copied.append(copiedCheck, copiedText);

    return {
      node: copied,
      update(visible, status) {
        copied.hidden = !visible;
        copiedText.dataset.yttLabel = status;
        if (visible) {
          copied.title = status;
          copied.setAttribute("aria-label", status);
        } else {
          copied.removeAttribute("title");
          copied.removeAttribute("aria-label");
        }
      }
    };
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      return false;
    }
  }

  function measurePreview(text, expanded) {
    if (!text.clientWidth) {
      return false;
    }
    // 比较真实三行截断高度与完整内容高度，避免按字符数估算。
    text.dataset.yttClamped = "true";
    const overflows = text.scrollHeight > text.clientHeight + 1;
    if (!overflows || expanded) {
      delete text.dataset.yttClamped;
    }
    return overflows;
  }

  const SVG_NS = "http://www.w3.org/2000/svg";

  function createPenLineIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "ytt-custom-prompt-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const line = document.createElementNS(SVG_NS, "path");
    line.setAttribute("d", "M12 20h9");
    const pen = document.createElementNS(SVG_NS, "path");
    pen.setAttribute(
      "d",
      "M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"
    );
    svg.append(line, pen);
    return svg;
  }

  function editNativeDraft(editor, write, isCurrent) {
    editor.focus();
    if (!editor.matches(":focus") || !isCurrent()) {
      return false;
    }
    if (editor.tagName === "TEXTAREA" || editor.tagName === "INPUT") {
      editor.select();
    } else {
      const selection = document.getSelection();
      if (!selection) {
        return false;
      }
      const range = document.createRange();
      range.selectNodeContents(editor);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    if (!isCurrent()) {
      return false;
    }
    write();
    return true;
  }

  const promptOutsideInteractive =
    "a[href], area[href], button, input, textarea, select, label, summary, [contenteditable], " +
    "[tabindex], [onclick], [role~='button'], [role~='link'], [role~='tab'], [role~='switch'], " +
    "[role~='menuitem'], [role~='option'], [role~='combobox'], [role~='textbox'], " +
    "[role~='checkbox'], [role~='radio'], [role~='slider'], " +
    "yt-button-shape, yt-icon-button, tp-yt-paper-button, .ytt-comment-inline-text";

  function createCustomPromptControl({ onSave, onEdit, getUiLanguage } = {}) {
    const { COMPOSER_CUSTOM_PROMPT_LIMIT, normalizeComposerCustomPrompt } = YTT.Constants;

    let savedPrompt = "";
    let expanded = false;
    let supported = true;
    let destroyed = false;
    let listeningOutside = false;

    const triggerBtn = button("ytt-custom-prompt-btn");
    triggerBtn.setAttribute("aria-expanded", "false");
    triggerBtn.append(createPenLineIcon());

    const panel = make("div", "ytt-custom-prompt-panel");
    panel.hidden = true;

    const textarea = make("textarea", "ytt-custom-prompt-input");
    textarea.dir = "auto";
    textarea.rows = 2;
    textarea.maxLength = COMPOSER_CUSTOM_PROMPT_LIMIT;
    panel.append(textarea);

    function resizeTextarea() {
      textarea.style.height = "auto";
      if (textarea.scrollHeight > 0) {
        textarea.style.height = Math.min(textarea.scrollHeight, 96) + "px";
      }
    }

    function syncLocale() {
      const locale = getUiLanguage?.() || "zh-CN";
      const t = (key) => YTT.UILanguage?.textFor?.(locale, key) || "";
      triggerBtn.lang = locale;
      panel.lang = locale;
      triggerBtn.setAttribute("aria-label", t("composer.customTranslationInstructions"));
      textarea.placeholder = t("composer.enterInstructionsForThisTranslation");
    }

    function isInsideControl(event) {
      const target = event?.target;
      if (target && (panel.contains?.(target) || triggerBtn.contains?.(target))) {
        return true;
      }
      const path = event?.composedPath?.();
      return Array.isArray(path) && (path.includes(panel) || path.includes(triggerBtn));
    }

    function handleOutsidePointerDown(event) {
      if (!expanded || destroyed) {
        syncOutsideListener();
        return;
      }
      const path = event?.composedPath?.() || [event.target];
      if (
        isInsideControl(event) ||
        path.some((node) => node?.closest?.(promptOutsideInteractive))
      ) {
        return;
      }
      save();
    }

    function syncOutsideListener() {
      const shouldListen = Boolean(expanded && supported && !destroyed);
      if (shouldListen && !listeningOutside) {
        document.addEventListener("pointerdown", handleOutsidePointerDown, true);
        listeningOutside = true;
      } else if (!shouldListen && listeningOutside) {
        document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
        listeningOutside = false;
      }
    }

    function syncUI() {
      syncLocale();
      triggerBtn.hidden = !supported;
      triggerBtn.setAttribute("aria-expanded", supported && expanded ? "true" : "false");
      triggerBtn.dataset.yttActive = supported && savedPrompt ? "true" : "false";
      triggerBtn.dataset.yttEditing = supported && expanded ? "true" : "false";
      panel.hidden = !supported || !expanded;
      syncOutsideListener();
    }

    function save(close = true) {
      const next = normalizeComposerCustomPrompt(textarea.value);
      const changed = next !== savedPrompt;
      savedPrompt = next;
      if (close) {
        expanded = false;
        textarea.value = savedPrompt;
        textarea.style.height = "";
      }
      syncUI();
      if (changed && !destroyed) {
        onSave?.(savedPrompt);
      }
    }

    triggerBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!supported || destroyed) {
        return;
      }
      if (expanded) {
        save();
        return;
      }
      expanded = true;
      textarea.value = savedPrompt;
      syncUI();
      resizeTextarea();
      textarea.focus();
      const len = textarea.value.length;
      textarea.setSelectionRange?.(len, len);
    });

    for (const evt of ["keydown", "keyup", "keypress"]) {
      panel.addEventListener(evt, (event) => {
        event.stopPropagation();
      });
    }

    textarea.addEventListener("input", () => {
      resizeTextarea();
      onEdit?.(normalizeComposerCustomPrompt(textarea.value));
    });

    syncUI();

    return {
      triggerBtn,
      panel,
      getSavedPrompt() {
        return savedPrompt;
      },
      getCurrentPrompt() {
        return expanded ? normalizeComposerCustomPrompt(textarea.value) : savedPrompt;
      },
      isExpanded() {
        return expanded;
      },
      isSupported() {
        return supported;
      },
      setSupported(nextSupported) {
        const next = Boolean(nextSupported);
        if (next === supported) {
          syncLocale();
          return;
        }
        supported = next;
        if (!supported && expanded) {
          expanded = false;
          textarea.value = savedPrompt;
          textarea.style.height = "";
        }
        syncUI();
      },
      commitIfExpanded() {
        if (expanded && supported && !destroyed) {
          save(false);
        }
      },
      clearSaved() {
        if (!savedPrompt && !expanded) {
          return false;
        }
        savedPrompt = "";
        expanded = false;
        textarea.value = "";
        textarea.style.height = "";
        syncUI();
        return true;
      },
      destroy() {
        destroyed = true;
        expanded = false;
        syncOutsideListener();
      },
      syncLocale
    };
  }

  YTT.DraftComposer = Object.freeze({
    createLanguageSelector,
    createCopyFeedback,
    copyText,
    measurePreview,
    languagePreference,
    send,
    button,
    make,
    errorMessage,
    copyFailure,
    readEditorText,
    editNativeDraft,
    createPenLineIcon,
    createCustomPromptControl
  });
})();
