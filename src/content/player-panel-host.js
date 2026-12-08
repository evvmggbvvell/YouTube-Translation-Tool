(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  var NATIVE_SWITCH_REVEAL_DELAY_MS = 70;

  function create(options) {
    // 只查询页面是否允许打开，不持有视频身份或字幕会话。
    var canOpen = options.canOpen,
      panelHost = null,
      panelOpen = false,
      panelVisible = false,
      markedPlayer = null,
      hostListeners = null;
    var panelHeight = null,
      measuredWidth = null,
      rootView = true,
      sourceView = false,
      layoutSession = 0,
      resizeSequence = 0,
      frameLoaded = false,
      panelLayoutFrame = null,
      panelResize = null,
      panelThemeObserver = null,
      panelThemeMedia = null,
      panelDismissListeners = null,
      nativeCloseRequestedFor = null,
      nativeDismissButton = null,
      nativeSwitchDelayPending = false,
      switchDelayTimer = null;
    function editableTarget(target) {
      return Boolean(
        target &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || "") ||
          (target.closest && target.closest("[contenteditable=true]")))
      );
    }
    function panelParent(player) {
      var fullscreen = document.fullscreenElement;
      if (
        player &&
        (!fullscreen ||
          fullscreen.tagName === "VIDEO" ||
          fullscreen === player ||
          fullscreen.contains?.(player))
      ) {
        return player;
      }
      return fullscreen && fullscreen.tagName !== "VIDEO"
        ? fullscreen
        : document.body || document.documentElement;
    }
    function attachPanelHost(parent) {
      if (!parent || !panelHost) {
        return;
      }
      if (typeof document.querySelectorAll === "function") {
        var existing = document.querySelectorAll("#ytt-settings-panel-host");
        for (var i = 0; i < existing.length; i++) {
          if (existing[i] !== panelHost) {
            existing[i].remove();
          }
        }
      }
      if (panelHost.parentNode !== parent) {
        parent.appendChild(panelHost);
      }
    }
    function panelFrame() {
      return panelHost && panelHost.firstElementChild;
    }
    function refreshUILanguage() {
      var frame = panelFrame();
      if (frame) {
        var title =
          YTT.UILanguage?.text("panel.pageTitle") || "YTT.PlayerPanel · YTT Subtitle Controls";
        if (frame.title !== title) {
          frame.title = title;
        }
      }
    }
    function sendPanel(type, data) {
      var frame = panelFrame();
      if (frame && frame.contentWindow) {
        frame.contentWindow.postMessage(
          Object.assign(
            {
              namespace: "YST_SETTINGS_PANEL",
              type: type
            },
            data
          ),
          chrome.runtime.getURL("").replace(/\/$/, "")
        );
      }
    }
    function updatePanelTheme() {
      if (!panelOpen) {
        return;
      }
      sendPanel(
        "THEME",
        YTT.Utils.youtubeTheme(
          document.documentElement,
          document.querySelector("ytd-app"),
          panelThemeMedia.matches
        )
      );
    }
    function watchPanelTheme() {
      if (!panelThemeObserver) {
        panelThemeObserver = new MutationObserver(updatePanelTheme);
      }
      panelThemeObserver.disconnect();
      var options = {
        attributes: true,
        attributeFilter: ["dark", "style", "class", "system-icons", "color-scheme"]
      };
      panelThemeObserver.observe(document.documentElement, options);
      var app = document.querySelector("ytd-app");
      if (app) {
        panelThemeObserver.observe(app, options);
      }
      if (!panelThemeMedia) {
        panelThemeMedia = matchMedia("(prefers-color-scheme: dark)");
      }
      panelThemeMedia.addEventListener("change", updatePanelTheme);
      updatePanelTheme();
    }
    function setPanelVisible(visible) {
      if (panelVisible === visible) {
        return;
      }
      panelVisible = visible;
      panelHost.style.visibility = visible ? "visible" : "hidden";
      panelHost.inert = !visible;
      syncPlayerMarker();
      if (visible) {
        sendPanel("VISIBILITY", { layoutSession, open: true, focus: true });
      }
      options.onVisibilityChange?.(visible);
    }
    function clearSwitchDelay(resetPending) {
      if (switchDelayTimer !== null) {
        clearTimeout(switchDelayTimer);
        switchDelayTimer = null;
      }
      if (resetPending) {
        nativeSwitchDelayPending = false;
      }
    }
    function dismissNativeSettings(player) {
      var menu = player?.querySelector(".ytp-settings-menu");
      var button = player?.querySelector(".ytp-settings-button");
      var expanded = button?.getAttribute("aria-expanded");
      if (
        !button ||
        !menu ||
        expanded === "false" ||
        (expanded !== "true" && !YTT.Utils.playerSettingsMenuIsVisible(menu)) ||
        menu === nativeCloseRequestedFor
      ) {
        return false;
      }
      nativeCloseRequestedFor = menu;
      nativeDismissButton = button;
      try {
        button.click();
      } finally {
        nativeDismissButton = null;
      }
      return true;
    }
    function layoutPanel() {
      panelLayoutFrame = null;
      if (!panelOpen) {
        return;
      }
      var player = document.getElementById("movie_player"),
        rect = player && player.getBoundingClientRect();
      var viewportWidth = document.documentElement.clientWidth,
        viewportHeight = window.innerHeight;
      var playerWidth = rect ? rect.right - rect.left : 0;
      var playerHeight = rect ? rect.bottom - rect.top : 0;
      var playerOutOfView =
        !rect ||
        playerWidth <= 0 ||
        playerHeight <= 0 ||
        rect.bottom <= 0 ||
        rect.top >= viewportHeight ||
        rect.right <= 0 ||
        rect.left >= viewportWidth;
      if (playerOutOfView) {
        setPanelOpen(false);
        return;
      }
      var parent = panelParent(player);
      attachPanelHost(parent);
      var mountedInPlayer = panelHost.parentNode === player;
      var rootBounds = YTT.Utils.playerRootMenuBounds({ left: 0, right: playerWidth }, playerWidth);
      var gap = rootBounds.gap;
      var menuWidth = Math.max(1, rootBounds.width);
      var rightOffset = gap;
      var nativeMenu = player.querySelector(".ytp-settings-menu");
      var nativeMenuStyle = nativeMenu ? getComputedStyle(nativeMenu) : null;
      if (!rootView) {
        // 子页沿用此前的原生内联尺寸参考，独立于一级菜单的样式覆盖。
        var nativeWidth =
          nativeMenu &&
          nativeMenu.style.width.endsWith("px") &&
          !nativeMenu.querySelector(".ytp-panel-header") &&
          parseFloat(nativeMenu.style.width);
        menuWidth = Math.max(
          1,
          Math.min(nativeWidth >= 220 ? Math.min(nativeWidth, 360) : 280, playerWidth - gap * 2)
        );
      }
      var nativeBottom =
        nativeMenuStyle &&
        typeof nativeMenuStyle.bottom === "string" &&
        nativeMenuStyle.bottom.endsWith("px")
          ? parseFloat(nativeMenuStyle.bottom)
          : NaN;
      var controls = player.querySelector(".ytp-chrome-bottom"),
        controlsRect = controls?.getBoundingClientRect();
      // 优先与原生设置菜单底边距对齐，回退至控制条上沿 + 3px。
      var controlsGap =
        Number.isFinite(nativeBottom) && nativeBottom >= 0
          ? Math.round(nativeBottom)
          : controlsRect?.height > 0 && controlsRect.top < rect.bottom
            ? Math.min(96, Math.max(24, Math.round(rect.bottom - controlsRect.top) + 3))
            : Math.min(62, Math.max(24, playerHeight * 0.16));
      var topGap = 12;
      var availableHeight = Math.max(1, Math.floor(playerHeight - controlsGap - topGap));
      if (sourceView && nativeMenu) {
        var nativeMaxHeight = nativeMenuStyle?.maxHeight;
        if (
          typeof nativeMaxHeight === "string" &&
          nativeMaxHeight.endsWith("px") &&
          parseFloat(nativeMaxHeight) > 0
        ) {
          availableHeight = Math.min(availableHeight, parseFloat(nativeMaxHeight));
        }
      }
      var measured = panelHeight !== null && Math.abs(measuredWidth - menuWidth) < 1;
      Object.assign(panelHost.style, {
        position: mountedInPlayer ? "absolute" : "fixed",
        zIndex: mountedInPlayer ? "2300" : "2147483647",
        right: (mountedInPlayer ? rightOffset : viewportWidth - (rect.right - rightOffset)) + "px",
        bottom: (mountedInPlayer ? controlsGap : viewportHeight - rect.bottom + controlsGap) + "px",
        width: menuWidth + "px",
        height:
          Math.min(panelVisible || measured ? panelHeight : availableHeight, availableHeight) + "px"
      });
      if (!panelVisible && measured) {
        var menu = player?.querySelector(".ytp-settings-menu");
        if (YTT.Utils.playerSettingsMenuIsVisible(menu)) {
          // 关闭可能只改变绘制状态。复用待显示的布局帧观察原生退出。
          schedulePanelLayout();
        } else if (nativeSwitchDelayPending) {
          nativeCloseRequestedFor = null;
          if (switchDelayTimer === null) {
            // 原生设置菜单切换至 YTT 时，原生退出后再留出 70ms 视觉间隔。
            var session = layoutSession;
            switchDelayTimer = setTimeout(function () {
              switchDelayTimer = null;
              if (!panelOpen || panelVisible || session !== layoutSession) {
                return;
              }
              nativeSwitchDelayPending = false;
              layoutPanel();
            }, NATIVE_SWITCH_REVEAL_DELAY_MS);
          }
        } else {
          nativeCloseRequestedFor = null;
          setPanelVisible(true);
        }
      }
    }
    function schedulePanelLayout() {
      if (panelOpen && panelLayoutFrame === null) {
        panelLayoutFrame = requestAnimationFrame(layoutPanel);
      }
    }
    function syncPlayerMarker() {
      var nextPlayer = panelVisible ? document.getElementById("movie_player") : null;
      if (markedPlayer && markedPlayer !== nextPlayer) {
        markedPlayer.classList?.remove("ytt-settings-panel-open");
        markedPlayer = null;
      }
      if (nextPlayer) {
        if (!nextPlayer.classList?.contains("ytt-settings-panel-open")) {
          nextPlayer.classList?.add("ytt-settings-panel-open");
        }
        markedPlayer = nextPlayer;
      }
    }
    function observePanelPlayer() {
      if (panelResize) {
        panelResize.disconnect();
      }
      syncPlayerMarker();
      var player = document.getElementById("movie_player");
      if (panelHost) {
        attachPanelHost(panelParent(player));
      }
      if (player && panelOpen && typeof ResizeObserver === "function") {
        if (!panelResize) {
          panelResize = new ResizeObserver(schedulePanelLayout);
        }
        panelResize.observe(player);
      }
      schedulePanelLayout();
    }
    function resetPanelLayout() {
      clearSwitchDelay(false);
      setPanelVisible(false);
      layoutSession++;
      resizeSequence = 0;
      rootView = true;
      sourceView = false;
      panelHeight = null;
      measuredWidth = null;
    }
    function handleFrameLoad() {
      frameLoaded = true;
      if (panelOpen) {
        resetPanelLayout();
        schedulePanelLayout();
        updatePanelTheme();
        sendPanel("VISIBILITY", {
          layoutSession,
          open: true,
          focus: false
        });
      }
    }
    function ensurePanel() {
      if (panelHost) {
        return panelHost;
      }
      panelHost = document.createElement("div");
      panelHost.id = "ytt-settings-panel-host";
      Object.assign(panelHost.style, {
        position: "absolute",
        zIndex: "2300",
        borderRadius: "12px",
        overflow: "hidden",
        display: "none",
        visibility: "hidden",
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        boxShadow: "none",
        border: "0",
        boxSizing: "border-box"
      });
      panelHost.inert = true;
      var frame = document.createElement("iframe");
      frame.id = "ytt-settings-panel-frame";
      frame.src = chrome.runtime.getURL("src/panel/panel.html");
      frame.name = "ytt-player-panel";
      Object.assign(frame.style, {
        display: "block",
        width: "100%",
        height: "100%",
        border: "0",
        background: "transparent",
        colorScheme: "dark"
      });
      frame.addEventListener("load", handleFrameLoad);
      panelHost.appendChild(frame);
      refreshUILanguage();
      return panelHost;
    }
    function setPanelOpen(open, restoreFocus) {
      if (open && !canOpen()) {
        return;
      }
      if (!open && !panelOpen) {
        return;
      }
      var host = ensurePanel();
      if (open) {
        if (panelOpen) {
          if (panelVisible) {
            sendPanel("VISIBILITY", { layoutSession, open: true, focus: true });
          }
          return;
        }
        panelOpen = true;
        clearSwitchDelay(true);
        resetPanelLayout();
        if (!panelDismissListeners) {
          panelDismissListeners = new AbortController();
          const options = { capture: true, signal: panelDismissListeners.signal };
          window.addEventListener("pointerdown", closePanelFromPage, options);
          window.addEventListener("click", closePanelFromPage, options);
          window.addEventListener("pagehide", () => setPanelOpen(false), options);
        }
        var player = document.getElementById("movie_player");
        attachPanelHost(panelParent(player));
        watchPanelTheme();
        observePanelPlayer();
        // 打开时立即定位，并取消尺寸观察安排的同一帧，避免关闭后留下布局回调。
        if (panelLayoutFrame !== null) {
          cancelAnimationFrame(panelLayoutFrame);
        }
        layoutPanel();
        if (!panelOpen) {
          return;
        }
        host.style.display = "block";
        var nativeMenu = player?.querySelector(".ytp-settings-menu");
        var switchingFromNative = YTT.Utils.playerSettingsMenuIsVisible(nativeMenu);
        if (dismissNativeSettings(player)) {
          switchingFromNative = true;
        }
        nativeSwitchDelayPending = switchingFromNative;
        if (frameLoaded) {
          sendPanel("VISIBILITY", { layoutSession, open: true, focus: false });
        }
      } else {
        panelOpen = false;
        clearSwitchDelay(true);
        panelDismissListeners?.abort();
        panelDismissListeners = null;
        panelThemeMedia?.removeEventListener("change", updatePanelTheme);
        sendPanel("VISIBILITY", { open: false });
        var frame = panelFrame();
        if (document.activeElement === frame) {
          frame.blur();
        }
        host.style.display = "none";
        setPanelVisible(false);
        if (panelResize) {
          panelResize.disconnect();
        }
        if (panelThemeObserver) {
          panelThemeObserver.disconnect();
        }
        if (panelLayoutFrame !== null) {
          cancelAnimationFrame(panelLayoutFrame);
        }
        panelLayoutFrame = null;
        if (restoreFocus) {
          var button = document.getElementById("ytt-player-button");
          if (button) {
            button.focus({ preventScroll: true });
          }
        }
      }
    }
    function togglePanel() {
      setPanelOpen(!panelOpen);
    }
    function handleFullscreen() {
      if (!panelOpen) {
        return;
      }
      syncPlayerMarker();
      attachPanelHost(panelParent(document.getElementById("movie_player")));
      schedulePanelLayout();
    }
    function handleShortcut(event) {
      if (editableTarget(event.target)) {
        return;
      }
      if (event.key === "Escape" && panelOpen) {
        event.preventDefault();
        event.stopPropagation();
        setPanelOpen(false, true);
        return;
      }
      var command = event.metaKey && !event.altKey && !event.ctrlKey;
      var option = event.altKey && !event.ctrlKey && !event.metaKey;
      if (
        canOpen() &&
        !event.repeat &&
        !event.shiftKey &&
        event.code === "KeyC" &&
        (command || option)
      ) {
        if (command && window.getSelection && String(window.getSelection())) {
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        togglePanel();
      }
    }
    function closePanelFromPage(event) {
      if (
        !panelOpen ||
        panelHost.contains(event.target) ||
        event.target.closest?.("#ytt-player-button")
      ) {
        return;
      }
      const target = event.target;
      const player = target.closest?.("#movie_player");
      if (event.type === "click" && player && target.closest(".ytp-settings-button")) {
        return;
      }
      const controls =
        ".ytp-chrome-bottom, .ytp-chrome-top, .ytp-progress-bar-container, .ytp-popup, .ytp-ce-element, .ytp-endscreen-content, .ytp-cards-teaser, .ytp-ad-skip-button-container, a, button:not(.ytp-large-play-button), [role='slider'], [role='button']:not(.ytp-large-play-button)";
      const onPlayerSurface = player && !target.closest(controls);
      if (onPlayerSurface) {
        // 等到 click 再关闭，避免 pointerdown 先关闭后让同一次 click 落到播放器上。
        if (event.type !== "click" || event.detail === 0) {
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        setPanelOpen(false);
      } else if (event.type === "pointerdown") {
        setPanelOpen(false);
      }
    }
    function handleNativeSettingsClick(event) {
      const button = event.target.closest?.("#movie_player .ytp-settings-button");
      if (button && button !== nativeDismissButton) {
        nativeCloseRequestedFor = null;
        setPanelOpen(false);
      }
    }
    function handleMessage(event) {
      var frame = panelFrame(),
        data = event.data;
      if (
        !frame ||
        event.source !== frame.contentWindow ||
        event.origin !== chrome.runtime.getURL("").replace(/\/$/, "") ||
        !data ||
        data.namespace !== "YST_SETTINGS_PANEL"
      ) {
        return;
      }
      if (data.type === "CLOSE" && panelVisible && data.layoutSession === layoutSession) {
        return setPanelOpen(false, true);
      }
      if (data.type === "READY" && panelOpen && frameLoaded) {
        updatePanelTheme();
        sendPanel("VISIBILITY", {
          layoutSession,
          open: true,
          focus: false
        });
      }
      if (
        data.type === "RESIZE" &&
        panelOpen &&
        data.layoutSession === layoutSession &&
        Number.isSafeInteger(data.sequence) &&
        data.sequence > resizeSequence &&
        typeof data.rootView === "boolean" &&
        Number.isFinite(data.width) &&
        data.width > 0 &&
        Number.isFinite(data.height) &&
        data.height > 0 &&
        (panelVisible || data.rootView)
      ) {
        resizeSequence = data.sequence;
        rootView = data.rootView;
        sourceView = !rootView && data.sourceView === true;
        panelHeight = Math.ceil(data.height);
        measuredWidth = data.width;
        if (panelLayoutFrame !== null) {
          cancelAnimationFrame(panelLayoutFrame);
        }
        layoutPanel();
      }
    }
    function start() {
      if (hostListeners) {
        return;
      }
      hostListeners = new AbortController();
      var options = { signal: hostListeners.signal };
      window.addEventListener("message", handleMessage, options);
      window.addEventListener("click", handleNativeSettingsClick, { capture: true, ...options });
      window.addEventListener("resize", schedulePanelLayout, options);
      window.addEventListener("scroll", schedulePanelLayout, {
        passive: true,
        capture: true,
        signal: hostListeners.signal
      });
      document.addEventListener("keydown", handleShortcut, {
        capture: true,
        signal: hostListeners.signal
      });
      document.addEventListener("fullscreenchange", handleFullscreen, options);
      document.addEventListener("yst-toggle-settings-panel", togglePanel, options);
    }
    function destroy() {
      setPanelOpen(false);
      hostListeners?.abort();
      hostListeners = null;
      panelFrame()?.removeEventListener("load", handleFrameLoad);
      panelHost?.remove();
      panelHost = null;
      nativeCloseRequestedFor = null;
      frameLoaded = false;
    }
    return Object.freeze({
      start: start,
      setOpen: setPanelOpen,
      toggle: togglePanel,
      refreshPlayer: observePanelPlayer,
      refreshUILanguage: refreshUILanguage,
      destroy: destroy
    });
  }
  YTT.PlayerPanelHost = Object.freeze({ create: create });
})();
