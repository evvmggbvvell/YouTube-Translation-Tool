(function () {
  "use strict";
  var languages = YTT.Constants.UI_LANGUAGES;
  var DEFAULT_LOCALE = YTT.Constants.DEFAULT_UI_LANGUAGE;
  var FALLBACK_LOCALE = "en";

  // 单向新旧键兼容映射（2B-3 全量语义 Key 迁移完成后已清空；保留结构以备必要过渡兼容）。
  var legacyAliases = Object.freeze({});

  // 最小内置语义 Key 兜底：仅在语言资源尚未就绪或加载失败时使用，防止向用户暴露内部语义 Key 或显示空白。
  var SEMANTIC_FALLBACKS = Object.freeze({
    "common.action.translate": "Translate",
    "common.action.cancel": "Cancel",
    "common.action.save": "Save",
    "settings.general.interfaceLanguage": "UI language",
    "settings.general.interfaceTheme": "Interface theme",
    "settings.subtitle.appearance": "Subtitle appearance",
    "settings.subtitle.manageFonts": "Manage fonts",
    "settings.cache.clear": "Clear cache",
    "settings.reset.action": "Restore defaults",
    "panel.subtitle.settingsLabel": "Subtitle translation settings",
    "panel.subtitle.tokenSavingHint": "Translate only 90 seconds ahead of playback",
    "settings.apiKey.placeholder": "Enter API key",
    "panel.status.translatedProgress": "Translated {0} / {1}",
    "noun.translation": "Translation",
    "externalSubtitles.deleteAllFailed": "Could not delete external subtitle files.",
    "common.value.unknownLanguage": "Unknown language",
    "localTranslation.error.busy": "Chrome on-device translation is busy. Try again later.",
    "localTranslation.error.unavailable":
      "Chrome on-device translation is unavailable on this page.",
    "localTranslation.error.pairUnavailable":
      "On-device translation is currently unavailable for this language pair.",
    "localTranslation.error.languageUndetermined": "Could not reliably detect the source language.",
    "localTranslation.error.packRequired":
      "Chrome on-device model is not ready. Open Manage language packs in extension settings.",
    "localTranslation.error.packDownloading":
      "Chrome is preparing the on-device model. Try again later."
  });

  var SEMANTIC_KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;
  var EXPLICIT_ATTRIBUTES = [
    ["data-i18n-title", "title"],
    ["data-i18n-aria-label", "aria-label"],
    ["data-i18n-placeholder", "placeholder"]
  ];
  var NON_TEXT_BIND_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "SCRIPT", "STYLE"]);

  var loadedBundles = new Map();
  var inFlightLoads = new Map();
  var loadStatus = new Map();
  var bindings = [];
  var boundElements = new WeakSet();
  var boundTextNodes = new WeakSet();
  var boundElementAttrs = new WeakMap();
  var listeners = new Set();
  var language = DEFAULT_LOCALE;
  var applyRevision = 0;
  var storageListenerAttached = false;
  var initialized = false;

  function normalizeLocale(value) {
    return typeof value === "string" && Object.hasOwn(languages, value) ? value : DEFAULT_LOCALE;
  }

  function isSemanticKey(source) {
    return typeof source === "string" && SEMANTIC_KEY_PATTERN.test(source);
  }

  function resolveKey(source) {
    if (typeof source !== "string" || !source) {
      return "";
    }
    if (Object.hasOwn(legacyAliases, source)) {
      return legacyAliases[source];
    }
    return source;
  }

  function hasLoadedKey(locale, source) {
    var key = resolveKey(source);
    var bundle = loadedBundles.get(locale);
    return Boolean(bundle && Object.hasOwn(bundle, key));
  }

  function hasAnyKnownKey(source) {
    var key = resolveKey(source);
    if (Object.hasOwn(SEMANTIC_FALLBACKS, key) || Object.hasOwn(legacyAliases, source)) {
      return true;
    }
    for (var bundle of loadedBundles.values()) {
      if (Object.hasOwn(bundle, key)) {
        return true;
      }
    }
    return false;
  }

  function formatMessage(message, values) {
    return String(message).replace(/\{(\d+)\}/g, function (token, index) {
      return values[index] ?? token;
    });
  }

  function status(locale) {
    var normalized = normalizeLocale(locale);
    return loadStatus.get(normalized) || "idle";
  }

  function isLoaded(locale) {
    return loadedBundles.has(normalizeLocale(locale));
  }

  function load(value) {
    var locale = normalizeLocale(value);
    if (loadedBundles.has(locale)) {
      return Promise.resolve(true);
    }
    if (inFlightLoads.has(locale)) {
      return inFlightLoads.get(locale);
    }
    if (
      typeof fetch !== "function" ||
      typeof chrome === "undefined" ||
      !chrome.runtime ||
      typeof chrome.runtime.getURL !== "function"
    ) {
      loadStatus.set(locale, "error");
      return Promise.resolve(false);
    }
    loadStatus.set(locale, "loading");
    var url = chrome.runtime.getURL("src/locales/" + locale + ".json");
    var pending = Promise.resolve()
      .then(function () {
        return fetch(url);
      })
      .then(function (response) {
        if (!response || !response.ok) {
          throw new Error("HTTP " + (response ? response.status : "unknown"));
        }
        return response.json();
      })
      .then(function (data) {
        if (!data || typeof data !== "object" || Array.isArray(data)) {
          throw new Error("Invalid locale bundle");
        }
        loadedBundles.set(locale, Object.freeze(data));
        loadStatus.set(locale, "loaded");
        return true;
      })
      .catch(function () {
        loadStatus.set(locale, "error");
        return false;
      })
      .finally(function () {
        if (inFlightLoads.get(locale) === pending) {
          inFlightLoads.delete(locale);
        }
      });
    inFlightLoads.set(locale, pending);
    return pending;
  }

  function text(source, ...values) {
    return textFor(language, source, ...values);
  }

  function textFor(locale, source, ...values) {
    if (typeof source !== "string" || !source) {
      return "";
    }
    var normalized = normalizeLocale(locale);
    var key = resolveKey(source);
    var bundle = loadedBundles.get(normalized);
    if (bundle) {
      if (Object.hasOwn(bundle, key)) {
        return formatMessage(bundle[key], values);
      }
      // 语种资源已加载但该 Key 确实不存在：语义 Key 安全返回空串，避免暴露内部标识；非语义文本透传。
      return formatMessage(isSemanticKey(source) ? "" : source, values);
    }
    // 目标语种尚未加载或加载失败：依次尝试已加载的英语回退包、最小内置语义兜底、或旧中文键原文。
    var fallbackBundle = loadedBundles.get(FALLBACK_LOCALE);
    if (fallbackBundle && Object.hasOwn(fallbackBundle, key)) {
      return formatMessage(fallbackBundle[key], values);
    }
    if (Object.hasOwn(SEMANTIC_FALLBACKS, key)) {
      return formatMessage(SEMANTIC_FALLBACKS[key], values);
    }
    return formatMessage(isSemanticKey(source) ? "" : source, values);
  }

  function normalizeStaticLabel(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function hasBoundAttribute(element, attribute) {
    var set = boundElementAttrs.get(element);
    return Boolean(set && set.has(attribute));
  }

  function markBoundAttribute(element, attribute) {
    var set = boundElementAttrs.get(element);
    if (!set) {
      set = new Set();
      boundElementAttrs.set(element, set);
    }
    set.add(attribute);
  }

  function findDirectTextNode(element) {
    var children = element.childNodes;
    if (!children || !children.length) {
      return null;
    }
    var firstText = null;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child && child.nodeType === 3) {
        if (!firstText) {
          firstText = child;
        }
        if (normalizeStaticLabel(child.data)) {
          return child;
        }
      }
    }
    return firstText;
  }

  function queryElements(root, selector) {
    var list = [];
    if (typeof root.matches === "function" && root.matches(selector)) {
      list.push(root);
    }
    if (typeof root.querySelectorAll === "function") {
      root.querySelectorAll(selector).forEach(function (element) {
        list.push(element);
      });
    }
    return list;
  }

  function renderBinding(binding) {
    var resolved =
      hasLoadedKey(language, binding.source) ||
      hasLoadedKey(FALLBACK_LOCALE, binding.source) ||
      (!isSemanticKey(binding.source) && hasAnyKnownKey(binding.source));
    var label = resolved ? text(binding.source) : binding.fallback;
    if (!label && binding.fallback) {
      label = binding.fallback;
    }
    if (binding.attribute) {
      binding.node.setAttribute(binding.attribute, label);
    } else if (binding.textContent) {
      binding.node.textContent = label;
    } else {
      binding.node.data = label;
    }
  }

  // Keep the original Chinese labels as the fallback for both documents.
  function bind(root) {
    if (!root) {
      return;
    }
    var added = [];
    // 1. 显式文本绑定优先于旧文本 TreeWalker 扫描，避免同一节点重复绑定。
    queryElements(root, "[data-i18n]").forEach(function (element) {
      if (
        boundElements.has(element) ||
        NON_TEXT_BIND_TAGS.has(String(element.tagName || "").toUpperCase())
      ) {
        return;
      }
      var key = normalizeStaticLabel(element.getAttribute("data-i18n"));
      if (!key) {
        return;
      }
      var textNode = findDirectTextNode(element);
      var entry = null;
      if (textNode) {
        boundElements.add(element);
        boundTextNodes.add(textNode);
        entry = { node: textNode, source: key, fallback: textNode.data };
      } else if (!element.children || element.children.length === 0) {
        boundElements.add(element);
        entry = {
          node: element,
          textContent: true,
          source: key,
          fallback: element.textContent || ""
        };
      }
      if (entry) {
        bindings.push(entry);
        added.push(entry);
      }
    });
    // 2. 显式属性绑定（title / aria-label / placeholder）。
    EXPLICIT_ATTRIBUTES.forEach(function (pair) {
      var dataAttr = pair[0];
      var targetAttr = pair[1];
      queryElements(root, "[" + dataAttr + "]").forEach(function (element) {
        if (hasBoundAttribute(element, targetAttr)) {
          return;
        }
        var key = normalizeStaticLabel(element.getAttribute(dataAttr));
        if (!key) {
          return;
        }
        markBoundAttribute(element, targetAttr);
        var entry = {
          node: element,
          attribute: targetAttr,
          source: key,
          fallback: element.getAttribute(targetAttr) || ""
        };
        bindings.push(entry);
        added.push(entry);
      });
    });
    // 3. 兼容未迁移静态文本与属性节点（保留空白规范化）。
    if (typeof document !== "undefined" && typeof document.createTreeWalker === "function") {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (var node = walker.nextNode(); node; node = walker.nextNode()) {
        if (
          boundTextNodes.has(node) ||
          (node.parentElement && boundElements.has(node.parentElement))
        ) {
          continue;
        }
        var label = normalizeStaticLabel(node.data);
        if (label && (!loadedBundles.size || hasAnyKnownKey(label))) {
          boundTextNodes.add(node);
          var textEntry = { node: node, source: label, fallback: node.data };
          bindings.push(textEntry);
          added.push(textEntry);
        }
      }
    }
    queryElements(root, "[aria-label], [title], [placeholder]").forEach(function (element) {
      ["aria-label", "title", "placeholder"].forEach(function (attribute) {
        if (hasBoundAttribute(element, attribute)) {
          return;
        }
        var label = normalizeStaticLabel(element.getAttribute(attribute));
        if (label && (!loadedBundles.size || hasAnyKnownKey(label))) {
          markBoundAttribute(element, attribute);
          var attrEntry = {
            node: element,
            attribute: attribute,
            source: label,
            fallback: element.getAttribute(attribute) || ""
          };
          bindings.push(attrEntry);
          added.push(attrEntry);
        }
      });
    });
    if (initialized && added.length) {
      added.forEach(renderBinding);
    }
  }

  function apply(value) {
    language = normalizeLocale(value);
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = language;
      document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    }
    bindings.forEach(renderBinding);
    listeners.forEach(function (listener) {
      listener(language);
    });
  }

  async function setLanguage(value) {
    var target = normalizeLocale(value);
    var revision = ++applyRevision;
    var ok = await load(target);
    if (!ok && target !== FALLBACK_LOCALE) {
      await load(FALLBACK_LOCALE);
    }
    if (revision !== applyRevision) {
      return false;
    }
    apply(target);
    return true;
  }

  function setLocale(value) {
    language = normalizeLocale(value);
    return language;
  }

  YTT.UILanguage = Object.freeze({
    languages: languages,
    text: text,
    textFor: textFor,
    setLocale: setLocale,
    load: load,
    isLoaded: isLoaded,
    status: status,
    bind: bind,
    initialize: async function () {
      if (!storageListenerAttached) {
        storageListenerAttached = true;
        chrome.storage.onChanged.addListener(function (changes, area) {
          if (area === "local" && changes.uiLanguage) {
            void setLanguage(changes.uiLanguage.newValue);
          }
        });
      }
      var revisionBeforeRead = applyRevision;
      var stored = await chrome.storage.local.get("uiLanguage");
      var target = normalizeLocale(stored.uiLanguage);
      if (applyRevision === revisionBeforeRead) {
        var ok = await load(target);
        if (!ok && target !== FALLBACK_LOCALE) {
          await load(FALLBACK_LOCALE);
        }
      }
      if (typeof document !== "undefined") {
        bind(document.head);
        bind(document.body);
      }
      initialized = true;
      if (applyRevision === revisionBeforeRead) {
        apply(target);
      } else {
        bindings.forEach(renderBinding);
      }
    },
    onChange: function (listener) {
      listeners.add(listener);
      return function () {
        listeners.delete(listener);
      };
    }
  });
})();
