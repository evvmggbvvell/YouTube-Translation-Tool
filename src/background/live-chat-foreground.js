(function () {
  "use strict";

  function createTracker({ tabs, windows, invalidate }) {
    let revision = 0;
    let blurred = false;

    function changed() {
      revision++;
      invalidate();
    }

    tabs.onActivated.addListener(changed);
    windows.onFocusChanged.addListener((windowId) => {
      blurred = windowId === windows.WINDOW_ID_NONE;
      changed();
    });

    async function isForeground(tabId) {
      const checkedRevision = revision;
      if (blurred) {
        return false;
      }
      try {
        const tab = await tabs.get(tabId);
        if (!tab.active) {
          return false;
        }
        const owner = await windows.get(tab.windowId);
        return checkedRevision === revision && owner.focused && owner.state !== "minimized";
      } catch {
        return false;
      }
    }

    // A new Worker invalidates any qualification retained by a surviving chat document.
    void Promise.resolve()
      .then(invalidate)
      .catch(() => {});
    return Object.freeze({ isForeground });
  }

  YTT.LiveChatForeground = Object.freeze({ createTracker });
})();
