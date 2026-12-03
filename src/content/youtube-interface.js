(function () {
  "use strict";

  const root = document.documentElement;
  const homeAttribute = "data-ytt-hide-home-shorts";
  const guideAttribute = "data-ytt-hide-guide-shorts";
  const menuStateAttribute = "data-ytt-settings-menu";
  const menuScrollAttribute = "data-ytt-settings-scroll";
  const panelStateAttribute = "data-ytt-settings-panel";
  const preparingMenuAttribute = "data-ytt-settings-preparing";
  const closingMenuAttribute = "data-ytt-settings-closing";
  const closingWidthVar = "--ytt-settings-closing-width";
  const menuSelector = ".ytp-popup.ytp-settings-menu";
  const rootMenuWidthVar = "--ytt-root-menu-width";
  const rootMenuIconWidthVar = "--ytt-root-menu-icon-width";
  const rootMenuRightVar = "--ytt-root-menu-right";
  const rootMenuAttribute = "data-ytt-settings-root";
  const menuHeightVar = "--ytt-settings-menu-height";
  const menuMaxHeightVar = "--ytt-settings-menu-max-height";
  const menuIconWidthVar = "--ytt-settings-icon-width";
  const navigationEvents = ["yt-navigate-finish", "yt-page-data-updated", "popstate"];
  const messages = YTT.Messages;
  const TOP_SAFE_MARGIN = 12;
  const MIN_SAFE_HEIGHT = 48;
  const DEFAULT_CONTROLS_OFFSET = 48;
  const HEIGHT_DEADZONE = 1;
  const SCROLL_EXIT_HYSTERESIS = 4;
  let revision = 0;

  let settingsMenuActive = false;
  let observedPlayer = null;
  let playerObserver = null;
  let mountObserver = null;
  let playerResizeObserver = null;
  let cachedRootMetrics = null;
  let lastAppliedMenuState = null;

  function parsePx(value) {
    if (typeof value !== "string" || !value.endsWith("px")) {
      return 0;
    }
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function hasLayoutBox(el) {
    if (!el || !el.isConnected) {
      return false;
    }
    if (el.closest("[hidden]")) {
      return false;
    }
    const style = getComputedStyle(el);
    return (
      style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0
    );
  }

  function discardObserverRecords() {
    if (playerObserver) {
      playerObserver.takeRecords();
    }
    if (mountObserver) {
      mountObserver.takeRecords();
    }
  }

  function clearRootWidth(menu) {
    if (!menu.hasAttribute(rootMenuAttribute)) {
      return false;
    }
    menu.removeAttribute(rootMenuAttribute);
    menu.style.removeProperty(rootMenuWidthVar);
    menu.style.removeProperty(rootMenuIconWidthVar);
    menu.style.removeProperty(rootMenuRightVar);
    return true;
  }

  function syncRootWidth(menu, player, isSubmenu) {
    if (isSubmenu) {
      return clearRootWidth(menu);
    }
    const rect = player.getBoundingClientRect();
    const { right, gap, width } = YTT.Utils.playerRootMenuBounds(rect, root.clientWidth);
    if (width === 0) {
      return clearRootWidth(menu);
    }
    const cssWidth = width + "px";
    const cssRight = right === rect.right && gap === 12 ? "" : rect.right - right + gap + "px";
    if (
      menu.hasAttribute(rootMenuAttribute) &&
      menu.style.getPropertyValue(rootMenuWidthVar) === cssWidth &&
      menu.style.getPropertyValue(rootMenuRightVar) === cssRight
    ) {
      return false;
    }
    menu.setAttribute(rootMenuAttribute, "");
    menu.style.setProperty(rootMenuWidthVar, cssWidth);
    menu.style.setProperty(rootMenuIconWidthVar, Math.min(48, width * 0.24) + "px");
    menu.style.setProperty(rootMenuRightVar, cssRight);
    return true;
  }

  function clearMenuState(menu) {
    if (!menu) {
      lastAppliedMenuState = null;
      return;
    }
    let changed = clearRootWidth(menu);
    if (menu.hasAttribute(preparingMenuAttribute)) {
      menu.removeAttribute(preparingMenuAttribute);
      changed = true;
    }
    if (menu.hasAttribute(closingMenuAttribute)) {
      menu.removeAttribute(closingMenuAttribute);
      menu.style.removeProperty(closingWidthVar);
      changed = true;
    }
    if (menu.hasAttribute(menuStateAttribute)) {
      menu.removeAttribute(menuStateAttribute);
      changed = true;
    }
    if (menu.hasAttribute(menuScrollAttribute)) {
      menu.removeAttribute(menuScrollAttribute);
      changed = true;
    }
    if (menu.style.getPropertyValue(menuHeightVar)) {
      menu.style.removeProperty(menuHeightVar);
      changed = true;
    }
    if (menu.style.getPropertyValue(menuMaxHeightVar)) {
      menu.style.removeProperty(menuMaxHeightVar);
      changed = true;
    }
    if (menu.style.getPropertyValue(menuIconWidthVar)) {
      menu.style.removeProperty(menuIconWidthVar);
      changed = true;
    }
    for (const panel of menu.querySelectorAll(`[${panelStateAttribute}]`)) {
      panel.removeAttribute(panelStateAttribute);
      changed = true;
    }
    if (changed) {
      discardObserverRecords();
    }
    if (lastAppliedMenuState?.menu === menu) {
      lastAppliedMenuState = null;
    }
  }

  function findActivePanel(menu) {
    const panels = Array.from(
      menu.querySelectorAll(".ytp-panel:not(.ytp-panel-animate-out)")
    ).filter(hasLayoutBox);
    if (panels.length === 0) {
      return null;
    }
    if (panels.length === 1) {
      return panels[0];
    }
    const accessible = panels.filter((panel) => !panel.closest("[aria-hidden='true']"));
    const candidates = accessible.length > 0 ? accessible : panels;
    return candidates[candidates.length - 1];
  }

  function measurePanelMenuContentHeight(menuEl, menuStyle) {
    const padBorder =
      parsePx(menuStyle.paddingTop) +
      parsePx(menuStyle.paddingBottom) +
      parsePx(menuStyle.borderTopWidth) +
      parsePx(menuStyle.borderBottomWidth);
    const items = Array.from(menuEl.children).filter(hasLayoutBox);
    if (items.length === 0) {
      return padBorder;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const firstStyle = getComputedStyle(first);
    const lastStyle = getComputedStyle(last);
    const firstRect = first.getBoundingClientRect();
    const lastRect = last.getBoundingClientRect();
    const spanHeight =
      lastRect.bottom -
      firstRect.top +
      parsePx(firstStyle.marginTop) +
      parsePx(lastStyle.marginBottom);
    return Math.max(0, spanHeight) + padBorder;
  }

  function measurePanelContentHeight(panel) {
    const panelStyle = getComputedStyle(panel);
    const padBorder =
      parsePx(panelStyle.paddingTop) +
      parsePx(panelStyle.paddingBottom) +
      parsePx(panelStyle.borderTopWidth) +
      parsePx(panelStyle.borderBottomWidth);
    const children = Array.from(panel.children).filter(hasLayoutBox);
    let total = padBorder;
    for (const child of children) {
      const childStyle = getComputedStyle(child);
      const margins = parsePx(childStyle.marginTop) + parsePx(childStyle.marginBottom);
      if (child.classList.contains("ytp-panel-menu")) {
        total += measurePanelMenuContentHeight(child, childStyle) + margins;
      } else {
        const rectHeight = child.getBoundingClientRect().height;
        const height = rectHeight > 0 ? rectHeight : child.offsetHeight;
        total += height + margins;
      }
    }
    if (children.length > 1 && (panelStyle.display === "flex" || panelStyle.display === "grid")) {
      const rowGap = parsePx(panelStyle.rowGap);
      total += rowGap * (children.length - 1);
    }
    return Math.ceil(total);
  }

  function measureSafeMaxHeight(player, menu) {
    const playerRect = player.getBoundingClientRect();
    if (playerRect.height <= 0) {
      return 0;
    }
    const menuStyle = getComputedStyle(menu);
    let bottomOffset = NaN;
    if (menuStyle.bottom.endsWith("px")) {
      bottomOffset = parseFloat(menuStyle.bottom);
    } else {
      const menuRect = menu.getBoundingClientRect();
      if (menuRect.height > 0 && menuRect.bottom <= playerRect.bottom) {
        bottomOffset = playerRect.bottom - menuRect.bottom;
      }
    }
    if (!Number.isFinite(bottomOffset) || bottomOffset < 0) {
      const controls = player.querySelector(".ytp-chrome-bottom");
      const controlsRect = controls?.getBoundingClientRect();
      if (controlsRect && controlsRect.height > 0 && controlsRect.top < playerRect.bottom) {
        bottomOffset = Math.max(0, playerRect.bottom - controlsRect.top) + 3;
      } else {
        bottomOffset = DEFAULT_CONTROLS_OFFSET;
      }
    }
    const available = Math.floor(playerRect.height - bottomOffset - TOP_SAFE_MARGIN);
    return Math.max(MIN_SAFE_HEIGHT, available);
  }

  function syncSettingsMenu() {
    if (!settingsMenuActive) {
      return;
    }
    const player = document.getElementById("movie_player");
    if (player !== observedPlayer || (!player && !mountObserver)) {
      attachPlayerObservers(player);
    }
    if (!player) {
      return;
    }
    const menu = player.querySelector(menuSelector);
    if (lastAppliedMenuState && lastAppliedMenuState.menu !== menu) {
      clearMenuState(lastAppliedMenuState.menu);
    }
    if (!menu?.checkVisibility({ visibilityProperty: true })) {
      clearMenuState(menu);
      return;
    }

    const previous = lastAppliedMenuState;
    const nativeClosing =
      player.querySelector(".ytp-settings-button")?.getAttribute("aria-expanded") === "false" ||
      Boolean(menu.closest("[hidden], [aria-hidden='true']"));
    const activePanel = findActivePanel(menu);
    if (!previous && !activePanel && menu.childElementCount && !menu.querySelector(".ytp-panel")) {
      clearMenuState(menu);
      return;
    }
    const hasContent =
      activePanel &&
      Array.from(activePanel.children).some(
        (child) =>
          hasLayoutBox(child) &&
          (!child.classList.contains("ytp-panel-menu") ||
            Array.from(child.children).some(hasLayoutBox))
      );
    // 原生可能先淡入，再更新可访问状态。尺寸已准备且原生进入过打开态后，才以这些标记判断关闭。
    if ((previous?.nativeOpened && nativeClosing) || !hasContent) {
      if (previous && YTT.Utils.playerSettingsMenuIsVisible(menu)) {
        if (!menu.hasAttribute(closingMenuAttribute)) {
          menu.style.setProperty(closingWidthVar, `${previous.width}px`);
          menu.setAttribute(closingMenuAttribute, "");
          discardObserverRecords();
        }
      } else if (!previous) {
        if (!nativeClosing) {
          // 仅在缺少可测量内容时阻止绘制。
          menu.setAttribute(preparingMenuAttribute, "");
        }
      } else {
        clearMenuState(menu);
      }
      return;
    }

    const header = activePanel.querySelector(".ytp-panel-header");
    const isSubmenu = Boolean(header && hasLayoutBox(header));
    const safeMaxHeight = measureSafeMaxHeight(player, menu);
    if (safeMaxHeight <= 0) {
      clearMenuState(menu);
      return;
    }

    // 先激活面板属性与菜单状态标记，确保 .ytp-panel-menu 应用 height: auto !important 后再测量真实内容高度。
    let stateChanged = false;
    if (menu.hasAttribute(closingMenuAttribute)) {
      menu.removeAttribute(closingMenuAttribute);
      menu.style.removeProperty(closingWidthVar);
      stateChanged = true;
    }
    if (menu.hasAttribute(preparingMenuAttribute)) {
      menu.removeAttribute(preparingMenuAttribute);
      stateChanged = true;
    }
    for (const panel of menu.querySelectorAll(`[${panelStateAttribute}]`)) {
      if (panel !== activePanel) {
        panel.removeAttribute(panelStateAttribute);
        stateChanged = true;
      }
    }
    if (activePanel.getAttribute(panelStateAttribute) !== "active") {
      activePanel.setAttribute(panelStateAttribute, "active");
      stateChanged = true;
    }
    if (menu.getAttribute(menuStateAttribute) !== "active") {
      menu.setAttribute(menuStateAttribute, "active");
      stateChanged = true;
    }
    if (syncRootWidth(menu, player, isSubmenu) || stateChanged) {
      discardObserverRecords();
    }
    const bigMode = player.classList.contains("ytp-big-mode");
    const contentHeight = measurePanelContentHeight(activePanel);

    if (!isSubmenu) {
      cachedRootMetrics = {
        height: contentHeight,
        bigMode
      };
    } else if (cachedRootMetrics && cachedRootMetrics.bigMode !== bigMode) {
      cachedRootMetrics = null;
    }

    const maxAllowed =
      isSubmenu && cachedRootMetrics
        ? Math.min(cachedRootMetrics.height, safeMaxHeight)
        : safeMaxHeight;
    const targetHeight = Math.max(1, Math.min(contentHeight, maxAllowed));
    const wasScrollingSamePanel =
      lastAppliedMenuState?.menu === menu &&
      lastAppliedMenuState?.activePanel === activePanel &&
      lastAppliedMenuState?.scroll === true;
    const needsScroll = wasScrollingSamePanel
      ? contentHeight > maxAllowed - SCROLL_EXIT_HYSTERESIS
      : contentHeight > maxAllowed + HEIGHT_DEADZONE;

    const effectiveWidth = menu.getBoundingClientRect().width;
    const alreadyApplied =
      lastAppliedMenuState &&
      lastAppliedMenuState.menu === menu &&
      lastAppliedMenuState.activePanel === activePanel &&
      Math.abs(lastAppliedMenuState.height - targetHeight) < HEIGHT_DEADZONE &&
      Math.abs(lastAppliedMenuState.maxHeight - safeMaxHeight) < HEIGHT_DEADZONE &&
      lastAppliedMenuState.scroll === needsScroll &&
      menu.getAttribute(menuStateAttribute) === "active" &&
      activePanel.getAttribute(panelStateAttribute) === "active";
    if (alreadyApplied) {
      lastAppliedMenuState.width = effectiveWidth;
      lastAppliedMenuState.nativeOpened ||= !nativeClosing;
      return;
    }

    if (needsScroll) {
      let maxIconWidth = 0;
      for (const icon of activePanel.querySelectorAll(".ytp-menuitem-icon")) {
        if (hasLayoutBox(icon)) {
          maxIconWidth = Math.max(maxIconWidth, icon.getBoundingClientRect().width);
        }
      }
      if (maxIconWidth > 0) {
        menu.style.setProperty(menuIconWidthVar, `${Math.ceil(maxIconWidth)}px`);
      }
    } else if (menu.style.getPropertyValue(menuIconWidthVar)) {
      menu.style.removeProperty(menuIconWidthVar);
    }

    menu.setAttribute(menuScrollAttribute, needsScroll ? "true" : "false");
    menu.style.setProperty(menuHeightVar, `${targetHeight}px`);
    menu.style.setProperty(menuMaxHeightVar, `${safeMaxHeight}px`);
    discardObserverRecords();

    lastAppliedMenuState = {
      menu,
      activePanel,
      width: effectiveWidth,
      nativeOpened: previous?.nativeOpened || !nativeClosing,
      height: targetHeight,
      maxHeight: safeMaxHeight,
      scroll: needsScroll
    };
  }

  function isRelevantMenuMutation(mutation) {
    const target = mutation.target;
    if (!target || target.nodeType !== 1) {
      return false;
    }
    if (
      mutation.type === "attributes" &&
      (mutation.attributeName === menuStateAttribute ||
        mutation.attributeName === menuScrollAttribute ||
        mutation.attributeName === panelStateAttribute)
    ) {
      return false;
    }
    if (target === observedPlayer && mutation.type === "attributes") {
      return mutation.attributeName === "class" || mutation.attributeName === "style";
    }
    if (target.closest(".ytp-settings-menu")) {
      return true;
    }
    if (mutation.attributeName === "aria-expanded" && target.matches(".ytp-settings-button")) {
      return true;
    }
    for (const node of mutation.addedNodes) {
      if (
        node.nodeType === 1 &&
        (node.matches?.(".ytp-settings-menu, .ytp-panel") ||
          node.querySelector?.(".ytp-settings-menu, .ytp-panel"))
      ) {
        return true;
      }
    }
    for (const node of mutation.removedNodes) {
      if (
        node.nodeType === 1 &&
        (node.matches?.(".ytp-settings-menu, .ytp-panel") ||
          node.querySelector?.(".ytp-settings-menu, .ytp-panel"))
      ) {
        return true;
      }
    }
    return false;
  }

  function attachPlayerObservers(player) {
    if (player === observedPlayer && player?.isConnected) {
      return;
    }
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }
    if (playerResizeObserver) {
      playerResizeObserver.disconnect();
      playerResizeObserver = null;
    }
    if (observedPlayer && observedPlayer !== player) {
      clearMenuState(lastAppliedMenuState?.menu || observedPlayer.querySelector(menuSelector));
      cachedRootMetrics = null;
    }
    observedPlayer = player && player.isConnected ? player : null;
    if (!observedPlayer) {
      if (!mountObserver && settingsMenuActive) {
        mountObserver = new MutationObserver(() => {
          const mounted = document.getElementById("movie_player");
          if (mounted) {
            mountObserver.disconnect();
            mountObserver = null;
            syncSettingsMenu();
          }
        });
        mountObserver.observe(root, { childList: true, subtree: true });
      }
      return;
    }
    if (mountObserver) {
      mountObserver.disconnect();
      mountObserver = null;
    }
    playerObserver = new MutationObserver((mutations) => {
      if (observedPlayer === player && mutations.some(isRelevantMenuMutation)) {
        syncSettingsMenu();
      }
    });
    playerObserver.observe(observedPlayer, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "hidden", "aria-hidden", "aria-expanded"]
    });
    if (typeof ResizeObserver === "function") {
      playerResizeObserver = new ResizeObserver(() => {
        if (observedPlayer === player) {
          syncSettingsMenu();
        }
      });
      playerResizeObserver.observe(observedPlayer);
    }
  }

  function handleMenuAnimationEnd(event) {
    const menu = event.target;
    if (
      event.propertyName === "opacity" &&
      menu.matches(menuSelector) &&
      menu.hasAttribute(preparingMenuAttribute)
    ) {
      // 未识别到可测量的面板时，淡入结束后交回原生显示。
      menu.removeAttribute(preparingMenuAttribute);
    }
    if (
      menu === lastAppliedMenuState?.menu &&
      menu.hasAttribute(closingMenuAttribute) &&
      !YTT.Utils.playerSettingsMenuIsVisible(menu)
    ) {
      clearMenuState(menu);
    }
  }

  function startSettingsMenuController() {
    if (settingsMenuActive) {
      return;
    }
    settingsMenuActive = true;
    window.addEventListener("resize", syncSettingsMenu);
    document.addEventListener("fullscreenchange", syncSettingsMenu);
    document.addEventListener("webkitfullscreenchange", syncSettingsMenu);
    document.addEventListener("transitionend", handleMenuAnimationEnd);
    document.addEventListener("animationend", handleMenuAnimationEnd);
    for (const event of navigationEvents) {
      window.addEventListener(event, syncSettingsMenu);
    }
    syncSettingsMenu();
  }

  function stopSettingsMenuController() {
    if (!settingsMenuActive) {
      return;
    }
    settingsMenuActive = false;
    window.removeEventListener("resize", syncSettingsMenu);
    document.removeEventListener("fullscreenchange", syncSettingsMenu);
    document.removeEventListener("webkitfullscreenchange", syncSettingsMenu);
    document.removeEventListener("transitionend", handleMenuAnimationEnd);
    document.removeEventListener("animationend", handleMenuAnimationEnd);
    for (const event of navigationEvents) {
      window.removeEventListener(event, syncSettingsMenu);
    }
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }
    if (mountObserver) {
      mountObserver.disconnect();
      mountObserver = null;
    }
    if (playerResizeObserver) {
      playerResizeObserver.disconnect();
      playerResizeObserver = null;
    }
    if (observedPlayer) {
      clearMenuState(lastAppliedMenuState?.menu || observedPlayer.querySelector(menuSelector));
    }
    observedPlayer = null;
    cachedRootMetrics = null;
    lastAppliedMenuState = null;
  }

  function updateHomeRoute() {
    root.toggleAttribute(homeAttribute, location.pathname === "/");
  }

  function applyShortsSettings(settings) {
    const hideHome = settings?.hideYouTubeHomeShorts === true;
    for (const event of navigationEvents) {
      if (hideHome) {
        window.addEventListener(event, updateHomeRoute);
      } else {
        window.removeEventListener(event, updateHomeRoute);
      }
    }
    if (hideHome) {
      updateHomeRoute();
    } else {
      root.removeAttribute(homeAttribute);
    }
    root.toggleAttribute(guideAttribute, settings?.hideYouTubeGuideShorts === true);
  }

  async function readSettings() {
    const requested = ++revision;
    try {
      const result = await chrome.runtime.sendMessage({
        type: messages.GET_YOUTUBE_INTERFACE_SETTINGS
      });
      if (requested === revision && result?.ok) {
        applyShortsSettings(result.settings);
      }
    } catch {
      // Chrome 可能已卸载当前扩展上下文。
    }
  }

  function onSettingsChanged(message, sender) {
    if (
      sender.id === chrome.runtime.id &&
      message?.type === messages.YOUTUBE_INTERFACE_SETTINGS_CHANGED
    ) {
      void readSettings();
    }
  }

  function start() {
    chrome.runtime.onMessage.addListener(onSettingsChanged);
    void readSettings();
    startSettingsMenuController();
  }

  window.addEventListener("pagehide", () => {
    revision++;
    chrome.runtime.onMessage.removeListener(onSettingsChanged);
    applyShortsSettings(null);
    stopSettingsMenuController();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      start();
    }
  });
  start();
})();
