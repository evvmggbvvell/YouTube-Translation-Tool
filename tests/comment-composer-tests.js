"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

globalThis.YTT = {};
for (const file of [
  "src/shared/messages.js",
  "src/shared/constants.js",
  "src/shared/utils.js",
  "src/content/draft-composer.js"
]) {
  vm.runInThisContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), { filename: file });
}

const { readEditorText, errorMessage, copyFailure } = YTT.DraftComposer;

function text(value) {
  return { nodeType: 3, nodeValue: value, nextSibling: null };
}

function el(tagName, attrs = {}, children = []) {
  const node = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    hidden: Boolean(attrs.hidden),
    value: attrs.value,
    attrs,
    firstChild: null,
    nextSibling: null,
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    }
  };
  let prev = null;
  for (const child of children) {
    if (!node.firstChild) {
      node.firstChild = child;
    }
    if (prev) {
      prev.nextSibling = child;
    }
    prev = child;
  }
  return node;
}

// 1. Textarea & empty cases
assert.equal(readEditorText(null), "");
assert.equal(
  readEditorText(el("textarea", { value: "Line 1\r\nLine 2\rLine 3" })),
  "Line 1\nLine 2\nLine 3"
);
assert.equal(readEditorText(el("div", {}, [el("br")])), "");
assert.equal(readEditorText(el("div", {}, [el("div", {}, [el("br")])])), "");

// 2. Multilingual (Chinese, Korean, English) & Unicode Emoji & <img alt="..."> Emoji
assert.equal(
  readEditorText(
    el("div", {}, [
      text("真的太好看了！🙌 "),
      el("img", { alt: "🎵" }),
      text(" 한국어 테스트 Hello @creator 1:23")
    ])
  ),
  "真的太好看了！🙌 🎵 한국어 테스트 Hello @creator 1:23"
);

// 3. Explicit <br> and trailing sentinel <br>
assert.equal(readEditorText(el("div", {}, [text("Hello"), el("br")])), "Hello");
assert.equal(readEditorText(el("div", {}, [text("Hello"), el("br"), el("br")])), "Hello\n");
assert.equal(
  readEditorText(el("div", {}, [text("First"), el("br"), text("Second")])),
  "First\nSecond"
);
assert.equal(
  readEditorText(el("div", {}, [text("First"), el("br"), el("br"), text("Third")])),
  "First\n\nThird"
);

// 4. Chrome contenteditable block <div> and blank lines <div><br></div>
assert.equal(
  readEditorText(
    el("div", {}, [
      text("第一行"),
      el("div", {}, [text("第二行")]),
      el("div", {}, [el("br")]),
      el("div", {}, [text("第四行")])
    ])
  ),
  "第一行\n第二行\n\n第四行"
);
assert.equal(
  readEditorText(
    el("div", {}, [
      el("div", {}, [text("Para 1"), el("br")]),
      el("div", {}, [el("br")]),
      el("div", {}, [el("br")]),
      el("div", {}, [text("Para 4")])
    ])
  ),
  "Para 1\n\n\nPara 4"
);

// 5. Inline wrapper <span> containing <br>
assert.equal(
  readEditorText(
    el("div", {}, [el("span", {}, [text("Line A"), el("br")]), el("span", {}, [text("Line B")])])
  ),
  "Line A\nLine B"
);

// 6. <br> immediately followed by block <div> does not double-emit a blank line
assert.equal(
  readEditorText(el("div", {}, [text("Top"), el("br"), el("div", {}, [text("Bottom")])])),
  "Top\nBottom"
);

// 7. NBSP normalization & raw newlines & hidden children skipped
assert.equal(
  readEditorText(
    el("div", {}, [text("a\u00a0b\nc"), el("span", { hidden: true }, [text("hidden")]), text(" d")])
  ),
  "a b\nc d"
);

// 8. Near-limit 10,000-char multi-paragraph text
const longParagraph = "这是一段超长测试评论包含Emoji😀和한국어以及English。".repeat(30);
const longEditor = el("div", {}, [
  el("div", {}, [text(longParagraph)]),
  el("div", {}, [el("br")]),
  el("div", {}, [text(longParagraph)])
]);
const longResult = readEditorText(longEditor);
assert.equal(longResult, `${longParagraph}\n\n${longParagraph}`);
assert.ok(
  longResult.length > 1000 && longResult.length < YTT.Constants.COMMENT_COMPOSER_TEXT_LIMIT
);

// 9. Error message & copy failure helpers
for (const locale of ["zh-CN", "en", "ja", "ko"]) {
  const bundle = require(`../src/locales/${locale}.json`);
  YTT.UILanguage = { textFor: (_locale, key) => bundle[key] || "" };
  assert.equal(errorMessage(YTT.Messages.NETWORK_ERROR, locale), bundle["composer.error.network"]);
  assert.equal(
    errorMessage(YTT.Messages.EMPTY_API_KEY, locale),
    bundle["composer.error.missingKey"]
  );
  assert.equal(errorMessage("UNKNOWN_CODE", locale), bundle["common.error.translationFailedRetry"]);
  assert.equal(
    errorMessage(YTT.Messages.LOCAL_LANGUAGE_PACK_REQUIRED, locale),
    bundle["localTranslation.error.packRequired"]
  );
  assert.match(bundle[copyFailure], /\S/);
}

// 10. Custom prompt normalization & capability checks
assert.equal(YTT.Constants.normalizeComposerCustomPrompt(undefined), "");
assert.equal(YTT.Constants.normalizeComposerCustomPrompt("  使用自然口语\r\n保留敬语  "), "使用自然口语\n保留敬语");
assert.equal(
  YTT.Constants.normalizeComposerCustomPrompt("a".repeat(YTT.Constants.COMPOSER_CUSTOM_PROMPT_LIMIT + 50)).length,
  YTT.Constants.COMPOSER_CUSTOM_PROMPT_LIMIT
);
assert.equal(YTT.Constants.supportsComposerCustomPrompt(YTT.Constants.DEEPSEEK_MODEL_ID), true);
assert.equal(YTT.Constants.supportsComposerCustomPrompt(YTT.Constants.GEMINI_3_5_FLASH_LITE_MODEL_ID), true);
assert.equal(YTT.Constants.supportsComposerCustomPrompt(YTT.Constants.CHROME_LOCAL_MODEL_ID), false);
assert.equal(YTT.Constants.supportsComposerCustomPrompt("openai"), false);

// 11. DraftComposer.createCustomPromptControl lifecycle & local-model hiding
function makeMockElement(tag) {
  const listeners = new Map();
  const children = [];
  const attrs = new Map();
  const node = {
    tagName: tag.toUpperCase(),
    className: "",
    type: "",
    textContent: "",
    value: "",
    placeholder: "",
    hidden: false,
    rows: 0,
    maxLength: 0,
    scrollHeight: 60,
    style: {},
    dataset: {},
    children,
    contains(target) {
      if (target === node) {
        return true;
      }
      return children.some((child) => child.contains?.(target));
    },
    append(...items) {
      children.push(...items);
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    getAttribute(k) {
      return attrs.get(k) ?? null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) {
        listeners.set(type, []);
      }
      listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      const e = {
        preventDefault() {},
        stopPropagation() {},
        ...event
      };
      for (const fn of listeners.get(type) || []) {
        fn(e);
      }
    },
    focus() {},
    setSelectionRange() {}
  };
  return node;
}

const prevDocument = globalThis.document;
const docListeners = new Map();
globalThis.document = {
  createElement: makeMockElement,
  createElementNS: (_ns, tag) => makeMockElement(tag),
  addEventListener(type, fn, capture) {
    if (!docListeners.has(type)) {
      docListeners.set(type, new Set());
    }
    docListeners.get(type).add(fn);
  },
  removeEventListener(type, fn, capture) {
    docListeners.get(type)?.delete(fn);
  },
  dispatch(type, event = {}) {
    for (const fn of [...(docListeners.get(type) || [])]) {
      fn(event);
    }
  }
};
try {
  let saveCalls = 0;
  const control = YTT.DraftComposer.createCustomPromptControl({
    onSave: () => {
      saveCalls++;
    },
    getUiLanguage: () => "zh-CN"
  });
  assert.equal(control.triggerBtn.hidden, false);
  assert.equal(control.triggerBtn.dataset.yttActive, "false");
  assert.equal(control.panel.hidden, true);
  assert.equal(control.panel.children.length, 1);

  // Expand, type, click inside panel does NOT collapse, click outside auto-saves & collapses
  control.triggerBtn.dispatch("click");
  assert.equal(control.isExpanded(), true);
  assert.equal(control.panel.hidden, false);
  assert.equal(control.triggerBtn.dataset.yttEditing, "true");
  assert.equal(docListeners.get("pointerdown")?.size, 1);
  const textarea = control.panel.children[0];
  textarea.value = "  用半语表达  ";
  globalThis.document.dispatch("pointerdown", { target: textarea });
  assert.equal(control.isExpanded(), true);
  assert.equal(saveCalls, 0);

  const outsideNode = makeMockElement("div");
  globalThis.document.dispatch("pointerdown", { target: outsideNode });
  assert.equal(saveCalls, 1);
  assert.equal(control.getSavedPrompt(), "用半语表达");
  assert.equal(control.isExpanded(), false);
  assert.equal(control.panel.hidden, true);
  assert.equal(control.triggerBtn.dataset.yttActive, "true");
  assert.equal(control.triggerBtn.dataset.yttEditing, "false");
  assert.equal(docListeners.get("pointerdown")?.size || 0, 0);

  // Re-open, edit, click triggerBtn again auto-saves & collapses
  control.triggerBtn.dispatch("click");
  assert.equal(textarea.value, "用半语表达");
  textarea.value = "更礼貌一点";
  control.triggerBtn.dispatch("click");
  assert.equal(saveCalls, 2);
  assert.equal(control.getSavedPrompt(), "更礼貌一点");
  assert.equal(control.isExpanded(), false);

  // 翻译前保存当前指令，展开状态不变。
  control.triggerBtn.dispatch("click");
  textarea.value = "简短回答";
  control.commitIfExpanded();
  assert.equal(saveCalls, 3);
  assert.equal(control.getSavedPrompt(), "简短回答");
  assert.equal(control.isExpanded(), true);

  // Switching to Chrome local hides button & collapses expanded panel while preserving saved prompt
  textarea.value = "临时输入";
  control.setSupported(false);
  assert.equal(control.triggerBtn.hidden, true);
  assert.equal(control.panel.hidden, true);
  assert.equal(control.isExpanded(), false);
  assert.equal(control.getSavedPrompt(), "简短回答");
  assert.equal(docListeners.get("pointerdown")?.size || 0, 0);

  // Switching back to cloud restores button & active blue state
  control.setSupported(true);
  assert.equal(control.triggerBtn.hidden, false);
  assert.equal(control.triggerBtn.dataset.yttActive, "true");
  assert.equal(control.panel.hidden, true);

  // Clearing & clicking outside removes active state
  control.triggerBtn.dispatch("click");
  textarea.value = "   ";
  globalThis.document.dispatch("pointerdown", { target: outsideNode });
  assert.equal(control.getSavedPrompt(), "");
  assert.equal(control.triggerBtn.dataset.yttActive, "false");

  // destroy() removes active outside listener
  control.triggerBtn.dispatch("click");
  assert.equal(docListeners.get("pointerdown")?.size, 1);
  control.destroy();
  assert.equal(docListeners.get("pointerdown")?.size || 0, 0);
} finally {
  globalThis.document = prevDocument;
}

console.log("Comment composer text extraction and helper tests passed");
