(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  var started = false,
    player = null,
    video = null,
    playerObserver = null,
    rootObserver = null,
    observedRoot = null;
  var pluginButton = null,
    externalCaptionButton = null,
    externalMode = {
      active: false,
      visible: false,
      onToggle: null
    },
    hiddenNativeButton = null,
    reusedNativeButton = null,
    observedNativeIconPaths = { off: null, on: null },
    pendingSelfMutations = [],
    pendingMutationClearScheduled = false,
    handledEvents = typeof WeakSet === "function" ? new WeakSet() : null,
    captureListenersInstalled = false,
    uiLanguage = "zh-CN",
    tooltip = null,
    tooltipFrame = null,
    visibleNativeMenu = null,
    buttonHovered = false,
    buttonFocused = false,
    lastCaptionsState = null,
    refreshTimer = null,
    listeners = new Set(),
    playerListeners = new Set();
  var nativeMenuSelector =
    ".ytp-popup:not(.ytp-tooltip):not([role='tooltip']), .ytp-contextmenu, .ytp-settings-menu, [role='menu'], [role='listbox'], [role='dialog']";

  function containsNativeMenu(node) {
    return (
      node.nodeType === 1 &&
      (node.matches(nativeMenuSelector) ||
        node.contains(visibleNativeMenu) ||
        node.querySelector(nativeMenuSelector))
    );
  }

  function affectsNativeMenu(mutation) {
    var target = mutation.target;
    if (target.closest(nativeMenuSelector)) {
      return true;
    }
    if (mutation.type === "attributes") {
      return containsNativeMenu(target);
    }
    return (
      Array.prototype.some.call(mutation.addedNodes, containsNativeMenu) ||
      Array.prototype.some.call(mutation.removedNodes, containsNativeMenu)
    );
  }

  function nativeMenuIsOpen() {
    visibleNativeMenu =
      Array.prototype.find.call(player.querySelectorAll(nativeMenuSelector), function (menu) {
        if (
          menu.closest('[hidden], [aria-hidden="true"]') ||
          !menu.checkVisibility({ visibilityProperty: true })
        ) {
          return false;
        }
        var rect = menu.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }) || null;
    return visibleNativeMenu !== null;
  }

  function currentVideoId() {
    try {
      return location.pathname === "/watch" ? new URL(location.href).searchParams.get("v") : null;
    } catch (error) {
      return null;
    }
  }
  function readSubtitlePlayer(player, verifySource = false) {
    if (!player || typeof CustomEvent !== "function") {
      return null;
    }
    var identity = null;
    function receive(event) {
      if (event.target !== player || typeof event.detail !== "string") {
        return;
      }
      var match = /^([\w-]{11})(?::([\w-]{11}))?$/.exec(event.detail);
      if (match) {
        identity = { videoId: match[1], responseVideoId: match[2] };
      }
    }
    player.addEventListener("ytt-subtitle-player-response", receive);
    try {
      player.dispatchEvent(
        new CustomEvent("ytt-subtitle-player-request", { detail: verifySource })
      );
    } finally {
      player.removeEventListener("ytt-subtitle-player-response", receive);
    }
    return identity;
  }
  function getMiniplayerContext(verifySource = false) {
    var bar = document.querySelector("ytd-miniplayer-info-bar");
    if (!bar?.checkVisibility({ visibilityProperty: true })) {
      return null;
    }
    var activePlayer = document.getElementById("movie_player"),
      activeVideo = activePlayer?.querySelector("video");
    if (!activeVideo?.checkVisibility({ visibilityProperty: true })) {
      return null;
    }
    var identity = readSubtitlePlayer(activePlayer, verifySource);
    if (!identity) {
      return null;
    }
    if (verifySource) {
      var rect = activeVideo.getBoundingClientRect();
      var queue = bar.closest("ytd-miniplayer") || document;
      var selected = queue.querySelector(
        "ytd-playlist-panel-video-renderer[within-miniplayer][selected]"
      );
      var link = selected?.querySelector("a#wc-endpoint[href]");
      var queueVideo = link && YTT.Utils.youtubeWatchId(URL.parse(link.href));
      if (
        !rect.width ||
        !rect.height ||
        (identity.responseVideoId && identity.responseVideoId !== identity.videoId) ||
        (link && queueVideo !== identity.videoId)
      ) {
        return null;
      }
    }
    return { player: activePlayer, video: activeVideo, videoId: identity.videoId };
  }
  function log(level, stage, message, code) {
    if (!YTT.Logger) {
      return;
    }
    YTT.Logger.send(
      YTT.Logger.createLog(
        { videoId: currentVideoId() || "" },
        level,
        "content",
        stage,
        message,
        code || "",
        {}
      )
    );
  }
  function containsPlayer(nodes) {
    return Array.prototype.some.call(nodes || [], function (node) {
      return (
        node &&
        node.nodeType === 1 &&
        (node.id === "movie_player" || (node.querySelector && node.querySelector("#movie_player")))
      );
    });
  }
  function scheduleRefresh() {
    if (refreshTimer !== null) {
      return;
    }
    refreshTimer = setTimeout(function () {
      refreshTimer = null;
      refresh();
    }, 0);
  }
  function observeRoot() {
    var next =
      (currentVideoId() && document.querySelector("ytd-watch-flexy")) || document.body || document;
    if (next === observedRoot) {
      return;
    }
    if (rootObserver) {
      rootObserver.disconnect();
    }
    observedRoot = next;
    rootObserver = new MutationObserver(function (mutations) {
      if (
        mutations.some(function (mutation) {
          return (
            mutation.type === "childList" &&
            (containsPlayer(mutation.addedNodes) || containsPlayer(mutation.removedNodes))
          );
        })
      ) {
        scheduleRefresh();
      }
    });
    rootObserver.observe(observedRoot, {
      childList: true,
      subtree: true
    });
  }
  var DELHI_MODERN_OFF_PATH_D =
      "M21.20 3.01L21 3H3L2.79 3.01C2.30 3.06 1.84 3.29 1.51 3.65C1.18 4.02 .99 4.50 1 5V19L1.01 19.20C1.05 19.66 1.26 20.08 1.58 20.41C1.91 20.73 2.33 20.94 2.79 20.99L3 21H21L21.20 20.98C21.66 20.94 22.08 20.73 22.41 20.41C22.73 20.08 22.94 19.66 22.99 19.20L23 19V5C23.00 4.50 22.81 4.02 22.48 3.65C22.15 3.29 21.69 3.06 21.20 3.01ZM3 19V5H21V19H3ZM8 11H6C5.73 11 5.48 11.10 5.29 11.29C5.10 11.48 5 11.73 5 12C5 12.26 5.10 12.51 5.29 12.70C5.48 12.89 5.73 13 6 13H8C8.26 13 8.51 12.89 8.70 12.70C8.89 12.51 9 12.26 9 12C9 11.73 8.89 11.48 8.70 11.29C8.51 11.10 8.26 11 8 11ZM18 11H12C11.73 11 11.48 11.10 11.29 11.29C11.10 11.48 11 11.73 11 12C11 12.26 11.10 12.51 11.29 12.70C11.48 12.89 11.73 13 12 13H18C18.26 13 18.51 12.89 18.70 12.70C18.89 12.51 19 12.26 19 12C19 11.73 18.89 11.48 18.70 11.29C18.51 11.10 18.26 11 18 11ZM18 15H16C15.73 15 15.48 15.10 15.29 15.29C15.10 15.48 15 15.73 15 16C15 16.26 15.10 16.51 15.29 16.70C15.48 16.89 15.73 17 16 17H18C18.26 17 18.51 16.89 18.70 16.70C18.89 16.51 19 16.26 19 16C19 15.73 18.89 15.48 18.70 15.29C18.51 15.10 18.26 15 18 15ZM12 15H6C5.73 15 5.48 15.10 5.29 15.29C5.10 15.48 5 15.73 5 16C5 16.26 5.10 16.51 5.29 16.70C5.48 16.89 5.73 17 6 17H12C12.26 17 12.51 16.89 12.70 16.70C12.89 16.51 13 16.26 13 16C13 15.73 12.89 15.48 12.70 15.29C12.51 15.10 12.26 15 12 15Z",
    DELHI_MODERN_ON_PATH_D =
      "M21 3H3C2.46 3 1.96 3.21 1.58 3.58C1.21 3.96 1 4.46 1 5V19C1 19.53 1.21 20.03 1.58 20.41C1.96 20.78 2.46 21 3 21H21C21.53 21 22.03 20.78 22.41 20.41C22.78 20.03 23 19.53 23 19V5C23 4.46 22.78 3.96 22.41 3.58C22.03 3.21 21.53 3 21 3ZM6 11H8C8.26 11 8.51 11.10 8.70 11.29C8.89 11.48 9 11.73 9 12C9 12.26 8.89 12.51 8.70 12.70C8.51 12.89 8.26 13 8 13H6C5.73 13 5.48 12.89 5.29 12.70C5.10 12.51 5 12.26 5 12C5 11.73 5.10 11.48 5.29 11.29C5.48 11.10 5.73 11 6 11ZM12 11H18C18.26 11 18.51 11.10 18.70 11.29C18.89 11.48 19 11.73 19 12C19 12.26 18.89 12.51 18.70 12.70C18.51 12.89 18.26 13 18 13H12C11.73 13 11.48 12.89 11.29 12.70C11.10 12.51 11 12.26 11 12C11 11.73 11.10 11.48 11.29 11.29C11.48 11.10 11.73 11 12 11ZM16 15H18C18.26 15 18.51 15.10 18.70 15.29C18.89 15.48 19 15.73 19 16C19 16.26 18.89 16.51 18.70 16.70C18.51 16.89 18.26 17 18 17H16C15.73 17 15.48 16.89 15.29 16.70C15.10 16.51 15 16.26 15 16C15 15.73 15.10 15.48 15.29 15.29C15.48 15.10 15.73 15 16 15ZM6 15H12C12.26 15 12.51 15.10 12.70 15.29C12.89 15.48 13 15.73 13 16C13 16.26 12.89 16.51 12.70 16.70C12.51 16.89 12.26 17 12 17H6C5.73 17 5.48 16.89 5.29 16.70C5.10 16.51 5 16.26 5 16C5 15.73 5.10 15.48 5.29 15.29C5.48 15.10 5.73 15 6 15Z";

  function findModernCaptionIconPath(btn) {
    if (!btn || !btn.querySelector) {
      return null;
    }
    var iconWrap = btn.querySelector(".ytp-subtitles-button-icon"),
      svg = iconWrap && iconWrap.querySelector ? iconWrap.querySelector("svg") : null,
      paths = svg && svg.querySelectorAll ? svg.querySelectorAll("path") : null;
    if (!svg || !paths || paths.length !== 1 || svg.getAttribute("viewBox") !== "0 0 24 24") {
      return null;
    }
    return paths[0];
  }
  function observeNativeButtonIconState(btn) {
    var pathEl = findModernCaptionIconPath(btn);
    if (!pathEl || !btn) {
      return;
    }
    var currentD = pathEl.getAttribute("d"),
      pressed = btn.getAttribute("aria-pressed");
    if (!currentD) {
      return;
    }
    if (pressed === "true") {
      observedNativeIconPaths.on = currentD;
    } else if (pressed === "false") {
      observedNativeIconPaths.off = currentD;
    }
  }
  function resolveManagedCaptionIconTarget(btn, visible) {
    var pathEl = findModernCaptionIconPath(btn);
    if (!pathEl) {
      return null;
    }
    var currentD = pathEl.getAttribute("d");
    if (!currentD) {
      return null;
    }
    // 优先使用已动态观测到的原生 OFF/ON 图标路径；否则仅用于确认匹配的现代 24x24 图标结构。
    if (
      observedNativeIconPaths.off &&
      observedNativeIconPaths.on &&
      (currentD === observedNativeIconPaths.off || currentD === observedNativeIconPaths.on)
    ) {
      return {
        pathEl: pathEl,
        nextD: visible ? observedNativeIconPaths.on : observedNativeIconPaths.off
      };
    }
    if (currentD === DELHI_MODERN_OFF_PATH_D || currentD === DELHI_MODERN_ON_PATH_D) {
      return {
        pathEl: pathEl,
        nextD: visible ? DELHI_MODERN_ON_PATH_D : DELHI_MODERN_OFF_PATH_D
      };
    }
    return null;
  }
  function recordSelfMutation(el, attr, value) {
    for (var i = 0; i < pendingSelfMutations.length; i += 1) {
      var existing = pendingSelfMutations[i];
      if (existing.el === el && existing.attr === attr) {
        existing.value = value;
        existing.count += 1;
        return;
      }
    }
    pendingSelfMutations.push({ el: el, attr: attr, value: value, count: 1 });
    if (!pendingMutationClearScheduled) {
      pendingMutationClearScheduled = true;
      queueMicrotask(function () {
        pendingMutationClearScheduled = false;
        pendingSelfMutations.length = 0;
      });
    }
  }
  function setManagedAttribute(el, attr, value) {
    if (!el) {
      return false;
    }
    if (value === null) {
      if (!el.hasAttribute(attr)) {
        return false;
      }
      recordSelfMutation(el, attr, null);
      el.removeAttribute(attr);
    } else {
      if (el.getAttribute(attr) === value) {
        return false;
      }
      recordSelfMutation(el, attr, value);
      el.setAttribute(attr, value);
    }
    return true;
  }
  function consumeSelfMutation(mutation) {
    if (mutation.type !== "attributes" || !pendingSelfMutations.length) {
      return false;
    }
    var target = mutation.target,
      attr = mutation.attributeName;
    for (var i = 0; i < pendingSelfMutations.length; i += 1) {
      var entry = pendingSelfMutations[i];
      if (entry.el === target && entry.attr === attr) {
        var currentValue = target.getAttribute ? target.getAttribute(attr) : null;
        if (currentValue === entry.value) {
          entry.count -= 1;
          if (entry.count <= 0) {
            pendingSelfMutations.splice(i, 1);
          }
          return true;
        }
      }
    }
    return false;
  }
  function isCaptionButtonPathMutation(mutation) {
    if (mutation.attributeName !== "d") {
      return false;
    }
    var watched = (reusedNativeButton && reusedNativeButton.el) || nativeCaptionButton();
    return Boolean(watched && watched.contains && watched.contains(mutation.target));
  }
  function observePlayer(next) {
    if (player === next) {
      return;
    }
    if (playerObserver) {
      playerObserver.disconnect();
    }
    if (player && player.classList?.contains("ytt-external-captions-active")) {
      player.classList.remove("ytt-external-captions-active");
    }
    restoreReusedNativeButton(null);
    restoreHiddenNativeButton(null);
    observedNativeIconPaths = { off: null, on: null };
    pendingSelfMutations = [];
    resetTooltip();
    player = next || null;
    playerObserver = null;
    if (!player) {
      return;
    }
    playerObserver = new MutationObserver(function (mutations) {
      var shouldRefresh = false;
      for (var i = 0; i < mutations.length; i += 1) {
        var mutation = mutations[i];
        if (consumeSelfMutation(mutation)) {
          continue;
        }
        if (
          mutation.type === "childList" ||
          mutation.attributeName === "aria-pressed" ||
          mutation.attributeName === "class" ||
          isCaptionButtonPathMutation(mutation)
        ) {
          shouldRefresh = true;
        }
      }
      if (shouldRefresh) {
        scheduleRefresh();
      }
      if ((buttonHovered || buttonFocused) && mutations.some(affectsNativeMenu)) {
        updateTooltip();
      }
    });
    playerObserver.observe(player, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-pressed", "aria-hidden", "class", "hidden", "open", "role", "style", "d"]
    });
  }
  function nativeCaptionButton() {
    return player && player.querySelector(".ytp-subtitles-button");
  }
  function externalCaptionLabel() {
    return (
      YTT.UILanguage?.textFor(uiLanguage, "externalSubtitles.library.externalSubtitles") ||
      "外部字幕"
    );
  }
  function createExternalCaptionSvg(visible) {
    var ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg");
    svg.setAttribute("height", "100%");
    svg.setAttribute("version", "1.1");
    svg.setAttribute("viewBox", "0 0 36 36");
    svg.setAttribute("width", "100%");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (visible) {
      var maskId = "ytt-ext-sub-mask",
        defs = document.createElementNS(ns, "defs"),
        mask = document.createElementNS(ns, "mask");
      mask.setAttribute("id", maskId);
      var mBg = document.createElementNS(ns, "rect");
      mBg.setAttribute("x", "0");
      mBg.setAttribute("y", "0");
      mBg.setAttribute("width", "36");
      mBg.setAttribute("height", "36");
      mBg.setAttribute("fill", "#fff");
      mask.appendChild(mBg);
      [
        { x: 10, y: 15, w: 6, h: 2 },
        { x: 18, y: 15, w: 8, h: 2 },
        { x: 10, y: 19, w: 8, h: 2 },
        { x: 20, y: 19, w: 6, h: 2 }
      ].forEach(function (line) {
        var cut = document.createElementNS(ns, "rect");
        cut.setAttribute("x", String(line.x));
        cut.setAttribute("y", String(line.y));
        cut.setAttribute("width", String(line.w));
        cut.setAttribute("height", String(line.h));
        cut.setAttribute("rx", "0.5");
        cut.setAttribute("fill", "#000");
        mask.appendChild(cut);
      });
      defs.appendChild(mask);
      svg.appendChild(defs);
      var solid = document.createElementNS(ns, "rect");
      solid.setAttribute("x", "7");
      solid.setAttribute("y", "10");
      solid.setAttribute("width", "22");
      solid.setAttribute("height", "16");
      solid.setAttribute("rx", "2");
      solid.setAttribute("fill", "#fff");
      solid.setAttribute("mask", "url(#" + maskId + ")");
      svg.appendChild(solid);
    } else {
      var outline = document.createElementNS(ns, "rect");
      outline.setAttribute("x", "8");
      outline.setAttribute("y", "11");
      outline.setAttribute("width", "20");
      outline.setAttribute("height", "14");
      outline.setAttribute("rx", "1.5");
      outline.setAttribute("fill", "none");
      outline.setAttribute("stroke", "#fff");
      outline.setAttribute("stroke-width", "1.8");
      svg.appendChild(outline);
      [
        { x: 11, y: 15.2, w: 5.5, h: 1.8 },
        { x: 18, y: 15.2, w: 7, h: 1.8 },
        { x: 11, y: 19, w: 7, h: 1.8 },
        { x: 19.5, y: 19, w: 5.5, h: 1.8 }
      ].forEach(function (line) {
        var bar = document.createElementNS(ns, "rect");
        bar.setAttribute("x", String(line.x));
        bar.setAttribute("y", String(line.y));
        bar.setAttribute("width", String(line.w));
        bar.setAttribute("height", String(line.h));
        bar.setAttribute("rx", "0.5");
        bar.setAttribute("fill", "#fff");
        svg.appendChild(bar);
      });
    }
    return svg;
  }
  function isUsableNativeCaptionButton(btn) {
    if (!btn || !btn.isConnected || !player || !player.contains(btn)) {
      return false;
    }
    if (btn.disabled || btn.getAttribute("aria-disabled") === "true") {
      return false;
    }
    if (
      btn.hasAttribute("hidden") ||
      (typeof btn.closest === "function" && btn.closest("[hidden]"))
    ) {
      return false;
    }
    if (btn.getAttribute("data-ytt-native-hidden") !== "true") {
      if (btn.style && btn.style.display === "none") {
        return false;
      }
      if (btn.getAttribute("aria-hidden") === "true") {
        return false;
      }
      if (typeof getComputedStyle === "function") {
        var computed = getComputedStyle(btn);
        if (computed && (computed.display === "none" || computed.visibility === "hidden")) {
          return false;
        }
      }
    }
    return true;
  }
  function restoreReusedNativeButton(onlyIfNot) {
    if (!reusedNativeButton || reusedNativeButton.el === onlyIfNot) {
      return;
    }
    var btn = reusedNativeButton.el;
    if (btn) {
      btn.removeEventListener("click", handleExternalButtonClick, true);
      if (btn.isConnected) {
        setManagedAttribute(btn, "aria-pressed", reusedNativeButton.nativeAriaPressed);
        var currentPathEl = findModernCaptionIconPath(btn);
        if (
          currentPathEl &&
          currentPathEl === reusedNativeButton.pathEl &&
          reusedNativeButton.appliedPathD !== null &&
          typeof reusedNativeButton.nativePathD === "string"
        ) {
          setManagedAttribute(currentPathEl, "d", reusedNativeButton.nativePathD);
        }
        btn.removeAttribute("data-ytt-external-captions");
      }
    }
    reusedNativeButton = null;
  }
  function restoreHiddenNativeButton(onlyIfNot) {
    if (!hiddenNativeButton || hiddenNativeButton.el === onlyIfNot) {
      return;
    }
    var btn = hiddenNativeButton.el;
    if (btn && btn.isConnected) {
      btn.style.display = hiddenNativeButton.display;
      if (hiddenNativeButton.tabIndex === null) {
        btn.removeAttribute("tabindex");
      } else {
        btn.setAttribute("tabindex", hiddenNativeButton.tabIndex);
      }
      if (hiddenNativeButton.ariaHidden === null) {
        btn.removeAttribute("aria-hidden");
      } else {
        btn.setAttribute("aria-hidden", hiddenNativeButton.ariaHidden);
      }
      btn.removeAttribute("data-ytt-native-hidden");
    }
    hiddenNativeButton = null;
  }
  function removeExternalCaptionButton() {
    Array.prototype.forEach.call(
      document.querySelectorAll("#ytt-external-captions-button"),
      function (node) {
        node.remove();
      }
    );
    externalCaptionButton = null;
  }
  function syncExternalCaptionButton() {
    if (!externalMode.active || !player) {
      if (player && player.classList?.contains("ytt-external-captions-active")) {
        player.classList.remove("ytt-external-captions-active");
      }
      restoreReusedNativeButton(null);
      removeExternalCaptionButton();
      restoreHiddenNativeButton(null);
      return null;
    }
    if (!player.classList?.contains("ytt-external-captions-active")) {
      player.classList?.add("ytt-external-captions-active");
    }
    var nativeBtn = nativeCaptionButton(),
      controls = player.querySelector(".ytp-right-controls");
    if (
      hiddenNativeButton &&
      hiddenNativeButton.el === nativeBtn &&
      nativeBtn &&
      !nativeBtn.disabled &&
      nativeBtn.getAttribute("aria-disabled") !== "true" &&
      !nativeBtn.hasAttribute("hidden")
    ) {
      restoreHiddenNativeButton(null);
    }
    if (isUsableNativeCaptionButton(nativeBtn)) {
      removeExternalCaptionButton();
      restoreHiddenNativeButton(null);
      restoreReusedNativeButton(nativeBtn);
      if (!reusedNativeButton) {
        observeNativeButtonIconState(nativeBtn);
        var initialPathEl = findModernCaptionIconPath(nativeBtn);
        reusedNativeButton = {
          el: nativeBtn,
          nativeAriaPressed: nativeBtn.getAttribute("aria-pressed"),
          appliedAriaPressed: null,
          pathEl: initialPathEl,
          nativePathD: initialPathEl ? initialPathEl.getAttribute("d") : null,
          appliedPathD: null
        };
        nativeBtn.addEventListener("click", handleExternalButtonClick, true);
      }
      var nextPressed = externalMode.visible ? "true" : "false";
      setManagedAttribute(nativeBtn, "aria-pressed", nextPressed);
      reusedNativeButton.appliedAriaPressed = nextPressed;
      var iconTarget = resolveManagedCaptionIconTarget(nativeBtn, externalMode.visible);
      if (iconTarget) {
        if (reusedNativeButton.pathEl !== iconTarget.pathEl) {
          reusedNativeButton.pathEl = iconTarget.pathEl;
          reusedNativeButton.nativePathD = iconTarget.pathEl.getAttribute("d");
        }
        setManagedAttribute(iconTarget.pathEl, "d", iconTarget.nextD);
        reusedNativeButton.appliedPathD = iconTarget.nextD;
      } else {
        reusedNativeButton.appliedPathD = null;
      }
      if (nativeBtn.getAttribute("data-ytt-external-captions") !== "true") {
        nativeBtn.setAttribute("data-ytt-external-captions", "true");
      }
      return nativeBtn;
    }
    restoreReusedNativeButton(null);
    if (!nativeBtn && !controls) {
      removeExternalCaptionButton();
      return null;
    }
    if (nativeBtn) {
      restoreHiddenNativeButton(nativeBtn);
      if (!hiddenNativeButton) {
        hiddenNativeButton = {
          el: nativeBtn,
          display: nativeBtn.style.display || "",
          tabIndex: nativeBtn.getAttribute("tabindex"),
          ariaHidden: nativeBtn.getAttribute("aria-hidden")
        };
      }
      if (nativeBtn.style.display !== "none") {
        nativeBtn.style.display = "none";
      }
      nativeBtn.setAttribute("tabindex", "-1");
      nativeBtn.setAttribute("aria-hidden", "true");
      nativeBtn.setAttribute("data-ytt-native-hidden", "true");
    } else {
      restoreHiddenNativeButton(null);
    }
    if (!externalCaptionButton || !externalCaptionButton.isConnected) {
      removeExternalCaptionButton();
      var btn = document.createElement("button");
      btn.id = "ytt-external-captions-button";
      btn.type = "button";
      btn.className = "ytp-button ytt-external-captions-button";
      btn.addEventListener("click", function (event) {
        if (handledEvents) {
          if (handledEvents.has(event)) {
            return;
          }
          handledEvents.add(event);
        }
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === "function") {
          event.stopImmediatePropagation();
        }
        if (externalMode.active && typeof externalMode.onToggle === "function") {
          externalMode.onToggle(!externalMode.visible);
        }
      });
      externalCaptionButton = btn;
    }
    externalCaptionButton.setAttribute("aria-label", externalCaptionLabel());
    externalCaptionButton.setAttribute("aria-pressed", externalMode.visible ? "true" : "false");
    externalCaptionButton.replaceChildren(createExternalCaptionSvg(externalMode.visible));
    var parent = (nativeBtn && nativeBtn.parentElement) || controls;
    if (nativeBtn && externalCaptionButton.previousElementSibling !== nativeBtn) {
      parent.insertBefore(externalCaptionButton, nativeBtn.nextSibling);
    } else if (!nativeBtn && controls && externalCaptionButton.parentElement !== controls) {
      controls.insertBefore(externalCaptionButton, controls.firstChild);
    }
    return externalCaptionButton;
  }
  function isEditingNode(node) {
    if (!node) {
      return false;
    }
    if (
      node.isContentEditable ||
      node.tagName === "TEXTAREA" ||
      node.tagName === "SELECT" ||
      (node.tagName === "INPUT" &&
        !/^(button|checkbox|radio|submit|reset)$/i.test(node.type || ""))
    ) {
      return true;
    }
    return (
      typeof node.closest === "function" &&
      Boolean(
        node.closest(
          '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]'
        )
      )
    );
  }
  function handleExternalButtonClick(event) {
    if (!started || !externalMode.active || !reusedNativeButton || !reusedNativeButton.el) {
      return;
    }
    var btn = reusedNativeButton.el,
      target = event.target;
    var hit =
      target === btn ||
      (typeof btn.contains === "function" && btn.contains(target)) ||
      (typeof target?.closest === "function" && target.closest(".ytp-subtitles-button") === btn);
    if (!hit) {
      return;
    }
    if (handledEvents) {
      if (handledEvents.has(event)) {
        return;
      }
      handledEvents.add(event);
    }
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") {
      event.stopImmediatePropagation();
    }
    if (typeof externalMode.onToggle === "function") {
      externalMode.onToggle(!externalMode.visible);
    }
  }
  function handleExternalShortcut(event) {
    if (
      !started ||
      !externalMode.active ||
      event.repeat ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      event.code !== "KeyC"
    ) {
      return;
    }
    var pathTarget =
      typeof event.composedPath === "function" ? event.composedPath()[0] : event.target;
    if (
      isEditingNode(event.target) ||
      isEditingNode(pathTarget) ||
      isEditingNode(typeof document !== "undefined" ? document.activeElement : null)
    ) {
      return;
    }
    if (handledEvents) {
      if (handledEvents.has(event)) {
        return;
      }
      handledEvents.add(event);
    }
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") {
      event.stopImmediatePropagation();
    }
    if (typeof externalMode.onToggle === "function") {
      externalMode.onToggle(!externalMode.visible);
    }
  }
  function installCaptureListeners() {
    if (captureListenersInstalled || typeof window === "undefined" || !window.addEventListener) {
      return;
    }
    captureListenersInstalled = true;
    window.addEventListener("click", handleExternalButtonClick, true);
    window.addEventListener("keydown", handleExternalShortcut, true);
  }
  function captionsEnabled(button) {
    if (!button) {
      return false;
    }
    var pressed = button.getAttribute("aria-pressed");
    if (pressed === "true") {
      return true;
    }
    if (pressed === "false") {
      return false;
    }
    return false;
  }
  function removeAllPluginButtons(keep) {
    if (!keep) {
      resetTooltip();
    }
    Array.prototype.forEach.call(
      document.querySelectorAll("#ytt-player-button"),
      function (button) {
        if (button !== keep) {
          button.remove();
        }
      }
    );
  }
  function requestSettingsPanel() {
    log("info", "settings-panel-request", "Settings panel requested from player button", "");
    document.dispatchEvent(new CustomEvent("yst-toggle-settings-panel"));
  }
  function buttonLabel() {
    return (
      YTT.UILanguage?.textFor(uiLanguage, "player.controls.subtitleTranslation") || "字幕翻译"
    );
  }
  function setUILanguage(value) {
    uiLanguage = value;
    var label = buttonLabel();
    pluginButton?.setAttribute("aria-label", label);
    externalCaptionButton?.setAttribute("aria-label", externalCaptionLabel());
    if (tooltip) {
      tooltip.firstElementChild.textContent = label;
      tooltip.firstElementChild.lang = uiLanguage;
    }
  }
  function hideTooltip() {
    if (tooltipFrame !== null) {
      cancelAnimationFrame(tooltipFrame);
      tooltipFrame = null;
    }
    tooltip?.remove();
    tooltip = null;
  }
  function resetTooltip() {
    buttonHovered = false;
    buttonFocused = false;
    visibleNativeMenu = null;
    hideTooltip();
  }
  function positionTooltip() {
    tooltipFrame = null;
    if (!player?.contains(pluginButton)) {
      resetTooltip();
      return;
    }
    var fullscreen = document.fullscreenElement;
    var rect = pluginButton.getBoundingClientRect();
    if (
      !rect.width ||
      !rect.height ||
      getComputedStyle(pluginButton).visibility !== "visible" ||
      (fullscreen && !fullscreen.contains(pluginButton))
    ) {
      resetTooltip();
      return;
    }
    // Mount outside the controls' clipping containers and inside the fullscreen top layer.
    var parent = fullscreen || document.body;
    if (tooltip.parentElement !== parent) {
      parent.appendChild(tooltip);
    }
    tooltip.style.left = rect.left + rect.width / 2 + "px";
    tooltip.style.top = rect.top - 22 + "px";
    tooltipFrame = requestAnimationFrame(positionTooltip);
  }
  function updateTooltip() {
    if (
      !player?.contains(pluginButton) ||
      (!buttonHovered && !buttonFocused) ||
      document.getElementById("ytt-settings-panel-host")?.style.display === "block" ||
      nativeMenuIsOpen()
    ) {
      hideTooltip();
      return;
    }
    if (tooltip) {
      return;
    }
    tooltip = document.createElement("div");
    tooltip.id = "ytt-player-tooltip";
    tooltip.setAttribute("aria-hidden", "true");
    var label = document.createElement("span");
    label.lang = uiLanguage;
    label.dir = "auto";
    label.textContent = buttonLabel();
    tooltip.appendChild(label);
    var modifier = /^Mac/i.test(navigator.platform) ? "⌘" : "Alt";
    [modifier, "C"].forEach(function (key) {
      var cap = document.createElement("kbd");
      cap.textContent = key;
      tooltip.appendChild(cap);
    });
    positionTooltip();
  }
  function createButton() {
    var button = document.createElement("button"),
      icon = document.createElement("img");
    button.id = "ytt-player-button";
    button.type = "button";
    button.className = "ytp-button ytt-player-button";
    button.setAttribute("aria-label", buttonLabel());
    button.setAttribute("aria-keyshortcuts", "Meta+C Alt+C");
    icon.src = chrome.runtime.getURL("icons/player-translate.svg");
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    icon.draggable = false;
    Object.assign(icon.style, {
      display: "block",
      margin: "auto",
      objectFit: "contain"
    });
    icon.style.setProperty("width", "22px", "important");
    icon.style.setProperty("height", "22px", "important");
    button.appendChild(icon);
    button.addEventListener("pointerenter", function (event) {
      if (event.pointerType !== "touch") {
        buttonHovered = true;
        updateTooltip();
      }
    });
    button.addEventListener("pointerleave", function () {
      buttonHovered = false;
      updateTooltip();
    });
    button.addEventListener("focus", function () {
      buttonFocused = button.matches(":focus-visible");
      updateTooltip();
    });
    button.addEventListener("blur", function () {
      buttonFocused = false;
      updateTooltip();
    });
    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      requestSettingsPanel();
    });
    return button;
  }
  function injectButton() {
    var captionButton = externalCaptionButton || nativeCaptionButton();
    if (!captionButton || !captionButton.parentElement) {
      removeAllPluginButtons(null);
      return;
    }
    var parent = captionButton.parentElement,
      wasCreated = false;
    if (!pluginButton) {
      pluginButton = createButton();
    }
    wasCreated = !pluginButton.parentElement;
    removeAllPluginButtons(pluginButton);
    if (
      pluginButton.parentElement !== parent ||
      pluginButton.previousElementSibling !== captionButton
    ) {
      resetTooltip();
      parent.insertBefore(pluginButton, captionButton.nextSibling);
      wasCreated = true;
    }
    if (wasCreated) {
      log("info", "player-button-injected", "Player button injected", "");
    }
  }
  function emitState(next) {
    if (lastCaptionsState === next) {
      return;
    }
    lastCaptionsState = next;
    listeners.forEach(function (listener) {
      try {
        listener(next);
      } catch (error) {}
    });
  }
  function refresh() {
    if (!started) {
      return;
    }
    observeRoot();
    var previousPlayer = player,
      nextPlayer = document.getElementById("movie_player"),
      nextVideo = nextPlayer?.querySelector("video") || null;
    observePlayer(nextPlayer);
    if (previousPlayer !== player || video !== nextVideo) {
      video = nextVideo;
      playerListeners.forEach(function (listener) {
        listener(player, video);
      });
    }
    var button = nativeCaptionButton(),
      nativeStateChangedExternally = false;
    if (!externalMode.active) {
      observeNativeButtonIconState(button);
    } else if (reusedNativeButton && reusedNativeButton.el === button && button) {
      var currentAttr = button.getAttribute("aria-pressed");
      if (
        reusedNativeButton.appliedAriaPressed !== null &&
        currentAttr !== reusedNativeButton.appliedAriaPressed
      ) {
        reusedNativeButton.nativeAriaPressed = currentAttr;
        nativeStateChangedExternally = true;
      }
      var currentPathEl = findModernCaptionIconPath(button);
      if (currentPathEl !== reusedNativeButton.pathEl) {
        reusedNativeButton.pathEl = currentPathEl;
        reusedNativeButton.nativePathD = currentPathEl ? currentPathEl.getAttribute("d") : null;
        reusedNativeButton.appliedPathD = null;
      } else if (currentPathEl && reusedNativeButton.appliedPathD !== null) {
        var currentPathD = currentPathEl.getAttribute("d");
        if (currentPathD !== reusedNativeButton.appliedPathD) {
          reusedNativeButton.nativePathD = currentPathD;
        }
      }
    }
    var activeCaptionButton = syncExternalCaptionButton();
    if ((activeCaptionButton || button) && player && currentVideoId()) {
      injectButton();
    } else {
      removeAllPluginButtons(null);
    }
    if (!externalMode.active || !reusedNativeButton) {
      emitState(captionsEnabled(button));
    } else if (nativeStateChangedExternally) {
      emitState(reusedNativeButton.nativeAriaPressed === "true");
    }
  }
  function setExternalCaptionsMode(options) {
    var opts = options && typeof options === "object" ? options : {};
    externalMode = {
      active: opts.active === true,
      visible: opts.visible === true,
      onToggle: typeof opts.onToggle === "function" ? opts.onToggle : null
    };
    if (started) {
      var activeCaptionButton = syncExternalCaptionButton();
      var button = nativeCaptionButton();
      if ((activeCaptionButton || button) && player && currentVideoId()) {
        injectButton();
      }
      if (!externalMode.active) {
        emitState(captionsEnabled(button));
      }
    }
  }
  function start() {
    installCaptureListeners();
    if (started) {
      return refresh();
    }
    started = true;
    observeRoot();
    document.addEventListener("yt-navigate-finish", scheduleRefresh);
    window.addEventListener("popstate", scheduleRefresh);
    document.addEventListener("fullscreenchange", scheduleRefresh);
    refresh();
  }
  function stop() {
    if (!started) {
      return;
    }
    started = false;
    if (refreshTimer !== null) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (playerObserver) {
      playerObserver.disconnect();
    }
    if (rootObserver) {
      rootObserver.disconnect();
    }
    playerObserver = null;
    rootObserver = null;
    observedRoot = null;
    if (player && player.classList?.contains("ytt-external-captions-active")) {
      player.classList.remove("ytt-external-captions-active");
    }
    restoreReusedNativeButton(null);
    observedNativeIconPaths = { off: null, on: null };
    pendingSelfMutations = [];
    removeExternalCaptionButton();
    restoreHiddenNativeButton(null);
    removeAllPluginButtons(null);
    player = null;
    video = null;
    playerListeners.forEach(function (listener) {
      listener(null, null);
    });
    document.removeEventListener("yt-navigate-finish", scheduleRefresh);
    window.removeEventListener("popstate", scheduleRefresh);
    document.removeEventListener("fullscreenchange", scheduleRefresh);
  }
  function onStateChange(listener) {
    if (typeof listener !== "function") {
      return function () {};
    }
    listeners.add(listener);
    if (lastCaptionsState !== null) {
      setTimeout(function () {
        if (listeners.has(listener)) {
          listener(lastCaptionsState);
        }
      }, 0);
    }
    return function () {
      listeners.delete(listener);
    };
  }
  function getState() {
    return lastCaptionsState === true;
  }

  installCaptureListeners();

  YTT.YouTubePlayerControls = Object.freeze({
    start: start,
    stop: stop,
    refresh: refresh,
    refreshTooltip: updateTooltip,
    setUILanguage: setUILanguage,
    setExternalCaptionsMode: setExternalCaptionsMode,
    getState: getState,
    getMiniplayerContext: getMiniplayerContext,
    readSubtitlePlayer: readSubtitlePlayer,
    onStateChange: onStateChange,
    onPlayerChange: function (listener) {
      playerListeners.add(listener);
    }
  });
})();
