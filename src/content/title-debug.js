(function () {
  "use strict";

  const marker = "ytt-title-debug-outline";
  const registry = new YTT.TitleRegistry();
  let marked = new Set();
  let navigating = false;
  const observer = new MutationObserver((mutations) => {
    const affected = mutations.some(({ target }) => {
      for (const { element, owner, titleType } of marked) {
        const scope = titleType === "main" ? element : owner;
        if (scope.contains(target) || target.contains(element)) {
          return true;
        }
      }
      return false;
    });
    if (!affected) {
      return;
    }
    const current = new Set(registry.current());
    for (const record of marked) {
      if (!current.has(record)) {
        record.element.classList.remove(marker);
      }
    }
    marked = current;
    registry.replace([...current]);
    if (!marked.size) {
      observer.disconnect();
    }
  });

  function clear() {
    observer.disconnect();
    for (const record of marked) {
      record.element.classList.remove(marker);
    }
    marked.clear();
    registry.clear();
  }

  function detect() {
    clear();
    if (navigating) {
      return { ok: false, code: "navigating" };
    }
    const page = YTT.TitleDetector.route();
    if (!page) {
      return { ok: false, code: "unsupported" };
    }
    const records = YTT.TitleDetector.detect(page);
    registry.replace(records);
    marked = new Set(records);
    for (const { element } of records) {
      element.classList.add(marker);
    }
    if (marked.size) {
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["href", "video-id", "page-subtype", "hidden"]
      });
    }
    return { ok: true, count: marked.size };
  }

  window.addEventListener("yt-navigate-start", () => {
    navigating = true;
    clear();
  });
  window.addEventListener("yt-navigate-finish", () => {
    navigating = false;
    clear();
  });
  window.addEventListener("popstate", clear);
  window.addEventListener("pagehide", () => {
    navigating = false;
    clear();
  });

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) {
      return;
    }
    if (message?.type === YTT.Messages.TITLE_DEBUG_DETECT) {
      respond(detect());
    } else if (message?.type === YTT.Messages.TITLE_DEBUG_CLEAR) {
      clear();
      respond({ ok: true });
    }
  });
})();
