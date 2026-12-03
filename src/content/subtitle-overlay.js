(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  var nativeSegmentSelector = ".ytp-caption-window-container .ytp-caption-segment";
  var captionWidthRatio = 0.96;
  var playerPositionMargin = 4;
  var watchFrames = new WeakMap();

  function captionFit(frame, picture, box) {
    var inset = 2 * playerPositionMargin;
    var width = Math.min(picture.width, frame.width > inset ? frame.width - inset : frame.width);
    var height = Math.min(
      picture.height,
      frame.height > inset ? frame.height - inset : frame.height
    );
    return Math.min(width / box.width, height / box.height);
  }

  function fitPicture(frame, picture) {
    var scale = Math.min(frame.width / picture.width, frame.height / picture.height);
    var width = picture.width * scale;
    var height = picture.height * scale;
    return {
      left: (frame.width - width) / 2,
      top: (frame.height - height) / 2,
      width: width,
      height: height
    };
  }

  function constrainPosition(start, size, extent, desired) {
    return Math.max(start, Math.min(start + size - extent, desired));
  }

  function SubtitleOverlay(options) {
    this.player = options.player;
    this.video = options.video;
    this.cues = options.cues;
    this.getTranslation = options.getTranslation;
    this.isCurrent =
      options.isCurrent ||
      function () {
        return true;
      };
    this.isCaptionsEnabled =
      typeof options.isCaptionsEnabled === "function"
        ? options.isCaptionsEnabled
        : function () {
            return true;
          };
    this.isBilingual =
      typeof options.isBilingual === "function"
        ? options.isBilingual
        : function () {
            return false;
          };
    this.isPassthrough = options.isPassthrough === true;
    this.fallbackToOriginal = options.fallbackToOriginal === true;
    this.forceHideNative = options.forceHideNative === true;
    this.timelineOffsetMs = Number.isInteger(options.timelineOffsetMs)
      ? options.timelineOffsetMs
      : 0;
    this.onFirstRender = options.onFirstRender || function () {};
    this.context = options.context || {};
    this.targetLanguage = options.targetLanguage || YTT.Constants.TARGET_LANGUAGE;
    this.sourceLanguage = options.sourceLanguage || "";
    this.appearance = YTT.SubtitleAppearance.defaults;
    this.layout = null;
    this.miniplayer = false;
    this.watchCaption = null;
    this.nativeSegments = [];
    this.nativeOffset = null;
    this.nativeStyle = null;
    this.nextSampleAt = 0;
    this.element = null;
    this.originalElement = null;
    this.translationElement = null;
    this.frame = null;
    this.started = false;
    this.stopped = false;
    this.hasRendered = false;
    this.hasRenderError = false;
    this.lastSignature = "";
    this.resizeObserver = null;
    this.tick = this.tick.bind(this);
    this.resetIndex = this.resetIndex.bind(this);
    this.handleLayout = this.handleLayout.bind(this);
    this.handleControlsTransition = this.handleControlsTransition.bind(this);
  }
  SubtitleOverlay.prototype.log = function (level, stage, message, code, details) {
    YTT.Logger.send(
      YTT.Logger.createLog(this.context, level, "overlay", stage, message, code, details)
    );
  };
  SubtitleOverlay.prototype.start = function () {
    if (this.started || this.stopped) {
      return;
    }
    this.started = true;
    if (this.forceHideNative) {
      this.player.classList.add("ytt-native-captions-hidden");
    } else {
      this.player.classList.remove("ytt-native-captions-hidden");
    }
    var duplicate = document.getElementById("ytt-subtitle-overlay");
    if (duplicate) {
      duplicate.remove();
    }
    this.element = document.createElement("div");
    this.element.id = "ytt-subtitle-overlay";
    this.element.setAttribute("aria-live", "off");
    this.element.setAttribute("aria-hidden", "true");
    Object.assign(this.element.style, {
      position: "absolute",
      zIndex: "2147483646",
      pointerEvents: "none",
      display: "none",
      textAlign: "center",
      lineHeight: "1.5",
      whiteSpace: "pre-line",
      overflowWrap: "anywhere",
      transformOrigin: "top left"
    });
    this.originalElement = document.createElement("span");
    this.originalElement.className = "ytt-subtitle-original";
    this.originalElement.lang = this.sourceLanguage;
    this.translationElement = document.createElement("span");
    this.translationElement.className = "ytt-subtitle-translation";
    this.translationElement.lang = this.targetLanguage;
    [this.originalElement, this.translationElement].forEach(function (line) {
      var row = document.createElement("div");
      line.style.boxDecorationBreak = "clone";
      line.style.webkitBoxDecorationBreak = "clone";
      row.appendChild(line);
      this.element.appendChild(row);
    }, this);
    this.player.appendChild(this.element);
    this.applyAppearance();
    this.video.addEventListener("seeking", this.resetIndex);
    this.video.addEventListener("seeked", this.resetIndex);
    this.video.addEventListener("loadedmetadata", this.resetIndex);
    this.video.addEventListener("resize", this.handleLayout);
    document.addEventListener("fullscreenchange", this.handleLayout);
    window.addEventListener("resize", this.handleLayout);
    if (typeof ResizeObserver === "function") {
      this.resizeObserver = new ResizeObserver(this.handleLayout);
      this.resizeObserver.observe(this.player);
      this.resizeObserver.observe(this.video);
      this.resizeObserver.observe(this.element);
    }
    this.log("info", "overlay-started", "字幕显示层已准备", "", {});
    this.frame = requestAnimationFrame(this.tick);
  };
  SubtitleOverlay.prototype.setCaptionData = function (data, isPassthrough) {
    if (this.cues === data.cues) {
      return false;
    }
    this.renderNative(false);
    this.cues = data.cues;
    this.sourceLanguage = data.sourceLanguage || "";
    this.isPassthrough = isPassthrough;
    this.originalElement.lang = this.sourceLanguage;
    this.applyAppearance();
    return true;
  };
  SubtitleOverlay.prototype.setAppearance = function (value) {
    this.appearance = value;
    this.nextSampleAt = 0;
    if (this.element) {
      this.applyAppearance();
    }
  };
  SubtitleOverlay.prototype.setMiniplayer = function (value) {
    if (this.miniplayer !== value) {
      this.miniplayer = value;
      if (value) {
        this.player.addEventListener("transitionend", this.handleControlsTransition);
      } else {
        this.player.removeEventListener("transitionend", this.handleControlsTransition);
      }
      this.handleLayout();
    }
  };
  SubtitleOverlay.prototype.handleControlsTransition = function (event) {
    if (event.propertyName === "opacity" && event.target.matches?.(".ytp-chrome-bottom")) {
      this.handleLayout();
    }
  };
  SubtitleOverlay.prototype.applyAppearance = function () {
    var value = this.appearance,
      custom = YTT.SubtitleAppearance,
      source = this.sourceLanguage.toLowerCase().split(/[-_]/)[0];
    var native = this.nativeStyle || {
      fontFamily: "Arial, sans-serif",
      fontSize: "clamp(16px, 2.2vw, 30px)",
      fontWeight: "400",
      color: "#fff",
      textShadow: "none",
      backgroundColor: "rgba(0,0,0,.75)",
      padding: ".08em .24em",
      borderRadius: "0"
    };
    Object.assign(this.originalElement.style, value.enabled ? custom.style(value, source) : native);
    Object.assign(
      this.translationElement.style,
      value.enabled ? custom.style(value, this.targetLanguage.split("-")[0]) : native
    );
    this.element.style.lineHeight = value.enabled ? "1.5" : native.lineHeight || "1.45";
    this.element.style.backgroundColor = value.enabled
      ? "transparent"
      : native.windowBackground || "transparent";
    this.handleLayout();
  };
  SubtitleOverlay.prototype.sampleNativeAppearance = function (now) {
    if (
      (this.miniplayer && !document.fullscreenElement) ||
      this.appearance.enabled ||
      now < this.nextSampleAt ||
      !this.player.querySelector
    ) {
      return;
    }
    var segment = this.player.querySelector(nativeSegmentSelector);
    this.nextSampleAt = now + 250;
    if (!segment || this.getLayoutMode() !== "watch" || typeof getComputedStyle !== "function") {
      return;
    }
    var computed = getComputedStyle(segment),
      native = {};
    [
      "fontFamily",
      "fontSize",
      "fontWeight",
      "color",
      "textShadow",
      "backgroundColor",
      "padding",
      "borderRadius",
      "lineHeight"
    ].forEach(function (key) {
      native[key] = computed[key];
    });
    var captionWindow = segment.closest(".caption-window");
    if (captionWindow) {
      native.windowBackground = getComputedStyle(captionWindow).backgroundColor;
    }
    this.nativeStyle = native;
    this.applyAppearance();
  };
  SubtitleOverlay.prototype.resetIndex = function () {
    this.renderNative(false);
  };
  SubtitleOverlay.prototype.getPlayerFrame = function () {
    var player = this.player;
    if (!player.clientWidth || !player.clientHeight) {
      return null;
    }
    var playerRect = player.getBoundingClientRect();
    var scaleX = playerRect.width / player.offsetWidth,
      scaleY = playerRect.height / player.offsetHeight;
    if (!(scaleX > 0 && scaleY > 0 && Number.isFinite(scaleX) && Number.isFinite(scaleY))) {
      return null;
    }
    return {
      width: player.clientWidth,
      height: player.clientHeight,
      scaleX: scaleX,
      scaleY: scaleY,
      originX: playerRect.left + player.clientLeft * scaleX,
      originY: playerRect.top + player.clientTop * scaleY
    };
  };
  SubtitleOverlay.prototype.getVideoFrame = function (playerFrame) {
    var video = this.video;
    var videoRect = video.getBoundingClientRect();
    if (!videoRect.width || !videoRect.height) {
      return null;
    }
    var { scaleX, scaleY, originX, originY } = playerFrame;
    var left = (videoRect.left - originX) / scaleX;
    var top = (videoRect.top - originY) / scaleY;
    var width = videoRect.width / scaleX,
      height = videoRect.height / scaleY;
    var fit = getComputedStyle(video).objectFit;
    // YouTube can size the video element itself or center the picture inside it.
    if (video.videoWidth && video.videoHeight && ["contain", "scale-down", "none"].includes(fit)) {
      var fitScale = Math.min(width / video.videoWidth, height / video.videoHeight);
      if (fit === "scale-down") {
        fitScale = Math.min(1, fitScale);
      }
      if (fit === "none") {
        fitScale = 1;
      }
      var pictureWidth = Math.min(width, video.videoWidth * fitScale);
      var pictureHeight = Math.min(height, video.videoHeight * fitScale);
      left += (width - pictureWidth) / 2;
      top += (height - pictureHeight) / 2;
      width = pictureWidth;
      height = pictureHeight;
    }
    var right = Math.min(playerFrame.width, left + width),
      bottom = Math.min(playerFrame.height, top + height);
    left = Math.max(0, left);
    top = Math.max(0, top);
    if (right <= left || bottom <= top) {
      return null;
    }
    return {
      left: left,
      top: top,
      width: right - left,
      height: bottom - top
    };
  };
  SubtitleOverlay.prototype.rememberWatchFrame = function (frame, picture) {
    var videoId = this.context.videoId;
    var previous = watchFrames.get(this.player);
    if (
      previous &&
      previous.videoId === videoId &&
      previous.frame.width === frame.width &&
      previous.frame.height === frame.height &&
      previous.picture.width === picture.width &&
      previous.picture.height === picture.height
    ) {
      return previous;
    }
    var reference = { videoId: videoId, frame: frame, picture: picture };
    watchFrames.set(this.player, reference);
    return reference;
  };
  SubtitleOverlay.prototype.getMiniplayerReference = function (picture) {
    var recorded = watchFrames.get(this.player);
    if (recorded) {
      return recorded.videoId === this.context.videoId
        ? recorded
        : { frame: recorded.frame, picture: fitPicture(recorded.frame, picture) };
    }
    // 新会话优先使用仍可测量的 Watch 播放区，再以当前画面运行普通排版。
    var watch = document.querySelector?.("ytd-watch-flexy #player-container-inner");
    if (watch?.clientWidth && watch.clientHeight) {
      var frame = { width: watch.clientWidth, height: watch.clientHeight };
      return { frame: frame, picture: fitPicture(frame, picture) };
    }
    return { frame: picture, picture: { ...picture, left: 0, top: 0 } };
  };
  SubtitleOverlay.prototype.getLayoutMode = function () {
    if (document.fullscreenElement) {
      return "watch";
    }
    if (
      this.miniplayer ||
      document.querySelector?.("ytd-miniplayer-info-bar")?.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true
      })
    ) {
      return "mini";
    }
    return globalThis.location && location.pathname !== "/watch" ? "pending" : "watch";
  };
  SubtitleOverlay.prototype.handleLayout = function () {
    var element = this.element;
    if (!element) {
      return;
    }
    var mode = this.getLayoutMode();
    var shown = element.style.display !== "none";
    var isWatchSurface = mode === "watch" && !document.fullscreenElement;
    var frame = shown || isWatchSurface ? this.getPlayerFrame() : null;
    var picture = frame && this.getVideoFrame(frame);
    var current = this.isCurrent();
    var recorded = current && isWatchSurface && picture && this.rememberWatchFrame(frame, picture);
    if (!shown) {
      return;
    }
    if (
      mode === "pending" ||
      (!picture && (mode === "mini" || watchFrames.has(this.player))) ||
      !current ||
      !this.isCaptionsEnabled()
    ) {
      this.layout = null;
      element.style.visibility = "hidden";
      if (!current || !this.forceHideNative) {
        this.player.classList.remove("ytt-native-captions-hidden");
        this.applyNativePosition(current);
      }
      return;
    }
    if (!frame) {
      if (this.layout?.native) {
        return;
      }
      this.layout = null;
      Object.assign(element.style, {
        left: "0",
        right: "0",
        top: "",
        bottom: document.fullscreenElement ? "10%" : "9%",
        margin: "0 auto",
        width: "fit-content",
        maxWidth: captionWidthRatio * 100 + "%",
        translate: "",
        scale: "",
        visibility: ""
      });
      return;
    }
    var miniplayer = mode === "mini";
    var awaitingLayout = element.style.visibility === "hidden";
    var typesettingFrame = picture || frame;
    var reference = miniplayer
      ? this.getMiniplayerReference(picture)
      : { frame: frame, picture: typesettingFrame };
    Object.assign(element.style, {
      left: "0px",
      top: "0px",
      right: "",
      bottom: "",
      margin: "0",
      // 迷你播放器按基准画面换行，整体缩放后才进入当前可用空间。
      width: miniplayer ? "max-content" : "fit-content",
      maxWidth: reference.picture.width * captionWidthRatio + "px"
    });
    var box = this.measureCaption(frame);
    if (box.height > reference.picture.height) {
      // 超高时先使用完整画面宽度减少换行。
      element.style.maxWidth = reference.picture.width + "px";
      box = this.measureCaption(frame);
    }
    var scale = Math.min(1, captionFit(reference.frame, reference.picture, box));
    if (miniplayer) {
      var caption = this.watchCaption;
      if (
        caption?.reference === reference &&
        caption.signature === this.lastSignature &&
        caption.appearance === this.appearance &&
        caption.nativeStyle === this.nativeStyle &&
        box.width > 0 &&
        box.height > 0
      ) {
        scale = Math.min(caption.width / box.width, caption.height / box.height);
      }
      this.layout = this.getMiniplayerLayout(frame, reference, picture, box, scale);
    } else if (recorded && box.width > 0 && box.height > 0) {
      this.watchCaption = {
        reference: recorded,
        signature: this.lastSignature,
        appearance: this.appearance,
        nativeStyle: this.nativeStyle,
        width: box.width * scale,
        height: box.height * scale
      };
    }
    if (!miniplayer) {
      this.layout = {
        scale: scale,
        x: { size: frame.width, start: box.left * scale, extent: box.width * scale },
        y: { size: frame.height, start: box.top * scale, extent: box.height * scale }
      };
    }
    this.setNativeOffset(null);
    this.applyPosition();
    if (awaitingLayout && !this.isPassthrough) {
      this.player.classList.add("ytt-native-captions-hidden");
    }
  };
  SubtitleOverlay.prototype.getMiniplayerLayout = function (frame, reference, picture, box, scale) {
    var appearance = this.appearance;
    function center(percent, origin, size) {
      var extent = box[size] * scale;
      var offset = YTT.SubtitleAppearance.positionOffset(
        percent,
        reference.frame[size],
        playerPositionMargin,
        extent
      );
      return (offset + extent / 2 - reference.picture[origin]) / reference.picture[size];
    }
    // 先把 Watch 字幕盒中心映射到画面，再用迷你态最终字幕盒尺寸定位。
    var centerX = picture.left + center(appearance.positionX, "left", "width") * picture.width;
    var centerY = picture.top + center(appearance.positionY, "top", "height") * picture.height;
    var pictureScale = Math.min(
      picture.width / reference.picture.width,
      picture.height / reference.picture.height
    );
    scale = Math.min(scale * pictureScale, captionFit(picture, picture, box));
    var left = constrainPosition(
      picture.left,
      picture.width,
      box.width * scale,
      centerX - (box.width * scale) / 2
    );
    var top = constrainPosition(
      picture.top,
      picture.height,
      box.height * scale,
      centerY - (box.height * scale) / 2
    );
    var safe = this.getMiniplayerSafeFrame(
      frame,
      picture,
      left,
      top,
      box.width * scale,
      box.height * scale
    );
    if (safe !== picture) {
      scale = Math.min(scale, captionFit(safe, picture, box));
      left = constrainPosition(
        picture.left,
        picture.width,
        box.width * scale,
        centerX - (box.width * scale) / 2
      );
      top = constrainPosition(
        safe.top,
        safe.height,
        box.height * scale,
        centerY - (box.height * scale) / 2
      );
    }
    return {
      scale: scale,
      x: { start: box.left * scale, offset: left },
      y: { start: box.top * scale, offset: top }
    };
  };
  SubtitleOverlay.prototype.getMiniplayerSafeFrame = function (
    frame,
    picture,
    left,
    top,
    width,
    height
  ) {
    var controls = this.player.querySelector(".ytp-chrome-bottom");
    if (!controls?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
      return picture;
    }
    var rect = controls.getBoundingClientRect();
    var controlsTop = (rect.top - frame.originY) / frame.scaleY;
    if (
      rect.width &&
      rect.height &&
      controlsTop > picture.top &&
      top + height > controlsTop &&
      top < (rect.bottom - frame.originY) / frame.scaleY &&
      left + width > (rect.left - frame.originX) / frame.scaleX &&
      left < (rect.right - frame.originX) / frame.scaleX
    ) {
      return { ...picture, height: controlsTop - picture.top };
    }
    return picture;
  };
  SubtitleOverlay.prototype.measureCaption = function (playerFrame) {
    // 反算当前缩放下的盒尺寸，测量期间保留已提交的视觉缩放。
    var scale = Number(this.element.style.scale || 1);
    var rect = this.element.getBoundingClientRect();
    var left = rect.left,
      top = rect.top,
      right = rect.right,
      bottom = rect.bottom;
    // 带背景的行内字幕片段可能伸出行盒，合并其边界后再定位。
    [this.originalElement, this.translationElement].forEach(function (line) {
      var bounds = line.getBoundingClientRect();
      if (bounds.width && bounds.height) {
        left = Math.min(left, bounds.left);
        top = Math.min(top, bounds.top);
        right = Math.max(right, bounds.right);
        bottom = Math.max(bottom, bounds.bottom);
      }
    });
    return {
      left: (left - rect.left) / (playerFrame.scaleX * scale),
      top: (top - rect.top) / (playerFrame.scaleY * scale),
      width: (right - left) / (playerFrame.scaleX * scale),
      height: (bottom - top) / (playerFrame.scaleY * scale)
    };
  };
  SubtitleOverlay.prototype.applyPosition = function () {
    if (!this.layout) {
      return;
    }
    var prefs = YTT.SubtitleAppearance;
    var defaults = prefs.defaults;
    var position = this.appearance;
    var { x, y, native, scale } = this.layout;
    var offsetX =
      x.offset ?? prefs.positionOffset(position.positionX, x.size, playerPositionMargin, x.extent);
    var offsetY =
      y.offset ?? prefs.positionOffset(position.positionY, y.size, playerPositionMargin, y.extent);
    if (native) {
      var isDefault =
        position.positionX === defaults.positionX && position.positionY === defaults.positionY;
      this.setNativeOffset(isDefault ? null : { x: offsetX - x.start, y: offsetY - y.start });
    } else {
      Object.assign(this.element.style, {
        scale: scale === 1 ? "" : String(scale),
        translate: offsetX - x.start + "px " + (offsetY - y.start) + "px",
        visibility: ""
      });
    }
  };
  SubtitleOverlay.prototype.applyNativePosition = function (visible) {
    var defaults = YTT.SubtitleAppearance.defaults;
    var { positionX, positionY } = this.appearance;
    var isDefault = positionX === defaults.positionX && positionY === defaults.positionY;
    var frame = visible && !isDefault ? this.getPlayerFrame() : null;
    var segments = (frame && this.player.querySelectorAll(nativeSegmentSelector)) || [];
    var left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    this.nativeSegments = Array.from(segments).filter(function (segment) {
      var rect = segment.getBoundingClientRect();
      if (
        !rect.width ||
        !rect.height ||
        !segment.textContent.trim() ||
        !segment.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      ) {
        return false;
      }
      left = Math.min(left, rect.left);
      top = Math.min(top, rect.top);
      right = Math.max(right, rect.right);
      bottom = Math.max(bottom, rect.bottom);
      return true;
    });
    if (!this.nativeSegments.length) {
      if (this.layout?.native) {
        this.layout = null;
      }
      this.setNativeOffset(null);
      return;
    }
    this.layout = {
      native: true,
      x: {
        size: frame.width,
        start: (left - frame.originX) / frame.scaleX - (this.nativeOffset?.x || 0),
        extent: (right - left) / frame.scaleX
      },
      y: {
        size: frame.height,
        start: (top - frame.originY) / frame.scaleY - (this.nativeOffset?.y || 0),
        extent: (bottom - top) / frame.scaleY
      }
    };
    this.applyPosition();
  };
  SubtitleOverlay.prototype.setNativeOffset = function (next) {
    if (next) {
      if (next.x !== this.nativeOffset?.x || next.y !== this.nativeOffset?.y) {
        this.player.style.setProperty(
          "--ytt-native-caption-position",
          next.x + "px " + next.y + "px"
        );
        this.player.classList.add("ytt-positioned-native-captions");
      }
    } else if (this.nativeOffset) {
      this.player.style.removeProperty("--ytt-native-caption-position");
      this.player.classList.remove("ytt-positioned-native-captions");
    }
    this.nativeOffset = next;
  };
  SubtitleOverlay.prototype.setTimelineOffset = function (offsetMs) {
    var next = Number.isInteger(offsetMs) ? offsetMs : 0;
    if (this.timelineOffsetMs === next) {
      return;
    }
    this.timelineOffsetMs = next;
    this.lastSignature = "";
    if (this.started && !this.stopped && this.element) {
      if (this.isCaptionsEnabled()) {
        this.render(this.getActiveCues(this.video.currentTime * 1000));
      } else {
        this.renderNative(false);
      }
    }
  };
  SubtitleOverlay.prototype.setForceHideNative = function (force) {
    this.forceHideNative = force === true;
    if (this.started && !this.stopped && this.player) {
      if (this.forceHideNative) {
        this.player.classList.add("ytt-native-captions-hidden");
      } else if (!this.lastSignature) {
        this.player.classList.remove("ytt-native-captions-hidden");
      }
    }
  };
  SubtitleOverlay.prototype.getActiveCues = function (timeMs) {
    var targetMs = timeMs - this.timelineOffsetMs,
      low = 0,
      high = this.cues.length;
    while (low < high) {
      var middle = (low + high) >> 1;
      if (this.cues[middle].startMs <= targetMs) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    var index = low - 1,
      active = [];
    for (var i = index; i >= 0; i--) {
      var cue = this.cues[i];
      if (cue.startMs < targetMs - 30000) {
        break;
      }
      if (cue.startMs <= targetMs && cue.endMs > targetMs) {
        active.push(cue);
      }
    }
    active.sort(function (a, b) {
      return a.startMs - b.startMs || a.sourceIndex - b.sourceIndex;
    });
    return active;
  };
  SubtitleOverlay.prototype.renderNative = function (visible, current = true) {
    if (current && this.forceHideNative && !this.stopped) {
      this.player.classList.add("ytt-native-captions-hidden");
    } else {
      this.player.classList.remove("ytt-native-captions-hidden");
    }
    if (!this.element) {
      return;
    }
    if (this.lastSignature) {
      this.originalElement.textContent = "";
      this.translationElement.textContent = "";
    }
    if (this.element.style.display !== "none") {
      this.layout = null;
      this.element.style.display = "none";
    }
    this.applyNativePosition(this.forceHideNative ? false : visible);
    this.lastSignature = "";
  };
  SubtitleOverlay.prototype.refresh = function () {
    this.lastSignature = "";
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.tick();
  };
  SubtitleOverlay.prototype.render = function (active) {
    var source = active
        .slice(0, 3)
        .map(function (cue) {
          return cue.text.trim();
        })
        .filter(Boolean)
        .join("\n"),
      translations = active.slice(0, 3).map(function (cue) {
        return this.getTranslation(cue.id);
      }, this),
      ready =
        active.length > 0 &&
        active.length <= 3 &&
        translations.every(function (text) {
          return typeof text === "string" && text.trim();
        }),
      bilingual = ready && !this.isPassthrough && this.isBilingual(),
      translated = ready
        ? translations
            .map(function (text) {
              return text.trim();
            })
            .join("\n")
        : this.fallbackToOriginal && source
          ? source
          : "",
      original = bilingual ? source : "",
      signature = original + "\u0000" + translated;
    var changed = signature !== this.lastSignature;
    if (changed) {
      this.originalElement.textContent = original;
      this.translationElement.textContent = translated;
      this.originalElement.parentElement.hidden = !original;
      this.lastSignature = signature;
    }
    var nativeSegment =
      this.isPassthrough && !this.forceHideNative
        ? this.player.querySelector(nativeSegmentSelector)
        : null;
    var nativePassthrough =
      nativeSegment?.textContent.trim() &&
      nativeSegment.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true
      });
    var showReplacement = Boolean(translated && !nativePassthrough);
    var display = showReplacement ? "block" : "none";
    if (this.element.style.display !== display) {
      this.layout = null;
      this.element.style.display = display;
      changed = true;
    }
    if (showReplacement && changed) {
      this.applyNativePosition(false);
      this.handleLayout();
    }
    if (showReplacement && this.element.style.visibility === "hidden") {
      return;
    }
    if (
      showReplacement &&
      !this.translationElement.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true,
        contentVisibilityAuto: true
      })
    ) {
      this.renderNative(true);
      return;
    }
    if ((showReplacement && !this.isPassthrough) || (this.forceHideNative && !this.stopped)) {
      this.player.classList.add("ytt-native-captions-hidden");
    } else {
      this.player.classList.remove("ytt-native-captions-hidden");
    }
    if (!showReplacement && !this.forceHideNative) {
      this.applyNativePosition(true);
    }
    if (ready && (showReplacement || nativePassthrough) && !this.hasRendered) {
      this.hasRendered = true;
      this.log("success", "overlay-first-render", "译文字幕已开始显示", "", {});
      this.onFirstRender();
    }
  };
  SubtitleOverlay.prototype.tick = function () {
    if (this.stopped || !this.started) {
      return;
    }
    try {
      if (!this.isCurrent()) {
        this.renderNative(false, false);
        return;
      }
      if (
        !this.isCaptionsEnabled() ||
        this.video.seeking ||
        !this.video.isConnected ||
        !this.player.contains(this.video) ||
        this.element?.parentElement !== this.player ||
        (document.fullscreenElement && !document.fullscreenElement.contains(this.element))
      ) {
        this.renderNative(false);
        return;
      }
      var active = this.getActiveCues(this.video.currentTime * 1000);
      this.sampleNativeAppearance(performance.now());
      if (!active.length) {
        this.renderNative(true);
      } else {
        this.render(active);
      }
      this.hasRenderError = false;
    } catch (error) {
      this.renderNative(false);
      if (!this.hasRenderError) {
        this.hasRenderError = true;
        this.log("warn", "overlay-render-failed", "字幕绘制失败，已恢复原生字幕", "", {});
      }
    } finally {
      if (!this.stopped) {
        this.frame = requestAnimationFrame(this.tick);
      }
    }
  };
  SubtitleOverlay.prototype.stop = function () {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    this.started = false;
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
    }
    this.frame = null;
    this.video.removeEventListener("seeking", this.resetIndex);
    this.video.removeEventListener("seeked", this.resetIndex);
    this.video.removeEventListener("loadedmetadata", this.resetIndex);
    this.video.removeEventListener("resize", this.handleLayout);
    this.player.removeEventListener("transitionend", this.handleControlsTransition);
    document.removeEventListener("fullscreenchange", this.handleLayout);
    window.removeEventListener("resize", this.handleLayout);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    this.resizeObserver = null;
    this.player.classList.remove("ytt-native-captions-hidden");
    this.applyNativePosition(false);
    if (this.element) {
      this.element.remove();
    }
    this.element = null;
    this.originalElement = null;
    this.translationElement = null;
    this.layout = null;
    this.log("info", "overlay-stopped", "字幕显示层已停止，原生字幕已恢复", "", {});
  };
  SubtitleOverlay.prototype.destroy = SubtitleOverlay.prototype.stop;
  SubtitleOverlay.clearPlayerMarkup = function (player) {
    player.querySelector(":scope > #ytt-subtitle-overlay")?.remove();
    player.classList.remove("ytt-native-captions-hidden", "ytt-positioned-native-captions");
    player.style.removeProperty("--ytt-native-caption-position");
  };
  YTT.SubtitleOverlay = SubtitleOverlay;
})();
