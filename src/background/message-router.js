(function () {
  "use strict";

  const codes = YTT.Messages;

  function isSettingsPage(sender, settingsPath) {
    const paths = Array.isArray(settingsPath) ? settingsPath : [settingsPath];
    const extensionOrigin = chrome.runtime.getURL("").slice(0, -1);
    return (
      sender.frameId === 0 &&
      sender.origin === extensionOrigin &&
      paths.some((path) => typeof path === "string" && sender.url === chrome.runtime.getURL(path))
    );
  }

  function isVideoPanel(sender) {
    return (
      Number.isInteger(sender.tab?.id) &&
      sender.url === chrome.runtime.getURL("src/panel/panel.html") &&
      sender.origin === chrome.runtime.getURL("").slice(0, -1) &&
      URL.parse(sender.tab.url)?.origin === "https://www.youtube.com"
    );
  }

  function isYouTubeContent(sender) {
    return (
      sender.frameId === 0 &&
      Number.isInteger(sender.tab?.id) &&
      sender.origin === "https://www.youtube.com" &&
      URL.parse(sender.url)?.origin === sender.origin &&
      URL.parse(sender.tab.url)?.origin === sender.origin
    );
  }

  function createListener({
    settingsPath,
    settingsRequest,
    panelRequest,
    chatRequest,
    contentRequest
  }) {
    return function (message, sender, sendResponse) {
      if (!message || typeof message.type !== "string" || sender?.id !== chrome.runtime.id) {
        return false;
      }
      try {
        const task = isSettingsPage(sender, settingsPath)
          ? settingsRequest(message, sender)
          : isVideoPanel(sender)
            ? panelRequest(message, sender)
            : (chatRequest(message, sender) ??
              (isYouTubeContent(sender) ? contentRequest(message, sender) : null));
        if (!task) {
          return false;
        }
        task.then(sendResponse, () => sendResponse({ ok: false, code: codes.UNKNOWN_ERROR }));
        return true;
      } catch (error) {
        sendResponse({ ok: false, code: codes.UNKNOWN_ERROR });
        return false;
      }
    };
  }

  YTT.MessageRouter = Object.freeze({ createListener });
})();
