(function () {
  "use strict";

  if (Object.hasOwn(YTT.debug || {}, "context")) {
    return;
  }

  const roles = Object.freeze({
    Content: "YouTube page translation and player integration",
    PlayerPanel: "Player subtitle translation controls",
    LiveChat: "Live chat draft and received-message translation",
    ChatReplay: "Chat replay translation",
    Settings: "Extension settings",
    Worker: "Extension request routing, translation and caching",
    Unsupported: "No supported route for this injection"
  });
  const extensionPaths = new Map([
    ["/src/panel/panel.html", ["PlayerPanel", "player-panel"]],
    ["/src/settings/settings.html", ["Settings", "settings"]],
    ["/src/settings/legacy-settings.html", ["Settings", "settings"]]
  ]);

  function contentRoute(url) {
    const utils = YTT.Utils;
    if (utils.youtubeShortsId(url)) {
      return ["shorts", "/shorts/:id"];
    }
    const community = utils.communityRoute(url);
    if (community) {
      if (url.pathname.startsWith("/post/")) {
        return ["community", "/post/:id"];
      }
      return ["community", "/:channel/" + url.pathname.split("/").filter(Boolean).at(-1)];
    }
    const route = utils.videoTitleRoute(url)?.pageType;
    const channel = utils.channelNameRoute(url);
    if (channel || route === "channel") {
      return ["channel", "/:channel" + (channel?.tab ? "/" + channel.tab : "")];
    }
    if (route) {
      // Only established static routes reach this branch.
      return [route, url.pathname];
    }
    return [null, null];
  }

  function install(world, identify) {
    const debug = (YTT.debug ??= {});
    if (Object.hasOwn(debug, "context")) {
      return;
    }
    Object.defineProperty(debug, "context", {
      value() {
        const { role, route, path } = identify();
        const page = world !== "service-worker";
        return Object.freeze({
          name: "YTT." + role,
          world,
          path,
          isTopLevel: page ? window === window.top : null,
          isExtensionIframe: page && world === "extension-document" && window !== window.top,
          route,
          viewport: page
            ? Object.freeze({ width: window.innerWidth, height: window.innerHeight })
            : null,
          version: chrome.runtime.getManifest().version,
          responsibility: roles[role],
          supported: role !== "Unsupported"
        });
      }
    });
  }

  if (typeof window === "undefined") {
    install("service-worker", () => ({
      role: "Worker",
      route: null,
      path: "/src/background/service-worker.js"
    }));
    return;
  }
  const extensionUrl = new URL(chrome.runtime.getURL("/"));
  const url = new URL(location.href);
  if (
    url.protocol === extensionUrl.protocol &&
    url.host === extensionUrl.host &&
    extensionPaths.has(url.pathname)
  ) {
    const [role, route] = extensionPaths.get(url.pathname);
    install("extension-document", () => ({ role, route, path: url.pathname }));
    return;
  }

  // The chat receiver owns the existing frame and route checks.
  if (url.pathname.startsWith("/live_chat")) {
    YTT.installChatContextDebug = (readLiveContext) => {
      delete YTT.installChatContextDebug;
      install("ISOLATED", () => {
        const { kind } = readLiveContext();
        if (kind === "live") {
          return { role: "LiveChat", route: "live", path: "/live_chat" };
        }
        if (kind === "replay") {
          return { role: "ChatReplay", route: "replay", path: "/live_chat_replay" };
        }
        return { role: "Unsupported", route: null, path: null };
      });
    };
    return;
  }

  install("ISOLATED", () => {
    const [route, path] = contentRoute(new URL(location.href));
    return { role: route ? "Content" : "Unsupported", route, path };
  });
})();
