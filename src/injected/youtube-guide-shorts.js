(function () {
  "use strict";

  const root = document.documentElement;
  const enabledAttribute = "data-ytt-hide-guide-shorts";
  const entryAttribute = "data-ytt-guide-shorts-entry";
  const guide = "ytd-guide-renderer";
  const scopedEntry = guide + " ytd-guide-entry-renderer";
  let guideRoot = null;
  let frame = null;

  function markEntries() {
    const mounted = root.querySelector(guide);
    if (mounted !== guideRoot) {
      guideObserver.disconnect();
      guideRoot = mounted;
      if (guideRoot) {
        guideObserver.observe(guideRoot, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["href", "is-primary"]
        });
      }
    }
    for (const entry of root.querySelectorAll(scopedEntry + ", [" + entryAttribute + "]")) {
      const anchor = entry.querySelector("a#endpoint");
      // 展开导视的原生 Shorts 命令可以渲染成没有 href 的链接。
      const command = entry.data?.serviceEndpoint;
      const url = command?.commandMetadata?.webCommandMetadata?.url;
      entry.toggleAttribute(
        entryAttribute,
        entry.matches(scopedEntry) &&
          Boolean(anchor) &&
          !anchor.hasAttribute("href") &&
          Boolean(command?.reelWatchEndpoint) &&
          (url === "/shorts/" || url === "/shorts")
      );
    }
  }

  function scheduleMarking() {
    if (frame === null) {
      frame = requestAnimationFrame(() => {
        frame = null;
        markEntries();
      });
    }
  }

  const guideObserver = new MutationObserver(scheduleMarking);
  const mountObserver = new MutationObserver((records) => {
    if (guideRoot?.isConnected) {
      return;
    }
    if (
      guideRoot ||
      records.some(({ addedNodes }) =>
        Array.from(addedNodes).some(
          (node) =>
            node.nodeType === Node.ELEMENT_NODE &&
            (node.matches(guide) || node.querySelector(guide))
        )
      )
    ) {
      scheduleMarking();
    }
  });

  function updateEnabled() {
    if (root.hasAttribute(enabledAttribute)) {
      mountObserver.observe(root, { childList: true, subtree: true });
      window.addEventListener("yt-navigate-finish", scheduleMarking);
      markEntries();
      return;
    }
    mountObserver.disconnect();
    guideObserver.disconnect();
    guideRoot = null;
    window.removeEventListener("yt-navigate-finish", scheduleMarking);
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    for (const entry of root.querySelectorAll("[" + entryAttribute + "]")) {
      entry.removeAttribute(entryAttribute);
    }
  }

  new MutationObserver(updateEnabled).observe(root, {
    attributes: true,
    attributeFilter: [enabledAttribute]
  });
  updateEnabled();
})();
