(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  var nativeSegmentSelector = ".ytp-caption-window-container .ytp-caption-segment";
  var captionWidthRatio = 0.96;
  var position = YTT.SubtitlePosition;
  var referenceWidth = 960;
  var referenceHeight = 540;

  function captionFit(region, box) {
    var inset = 2 * position.margin;
    return Math.min(
      (region.width > inset ? region.width - inset : region.width) / box.width,
      (region.height > inset ? region.height - inset : region.height) / box.height
    );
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
    this.positionObserver = null;
    this.tick = this.tick.bind(this);
    this.resetIndex = this.resetIndex.bind(this);
    this.handleLayout = this.handleLayout.bind(this);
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
      transformOrigin: "top left",
      left: "0px",
      top: "0px",
      width: "max-content",
      margin: "0"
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
    this.positionObserver = position.connect(
      this.player,
      this.video,
      this.handleLayout,
      this.element
    );
    this.applyAppearance();
    this.video.addEventListener("seeking", this.resetIndex);
    this.video.addEventListener("seeked", this.resetIndex);
    this.video.addEventListener("loadedmetadata", this.resetIndex);
    this.log("info", "overlay-started", "字幕显示层已准备", "", {});
    this.frame = requestAnimationFrame(this.tick);
  };
  SubtitleOverlay.prototype.setCaptionData = function (data, isPassthrough) {
    if (this.cues === data.cues) {
      return false;
    }
    this.renderNative();
    this.cues = data.cues;
    this.sourceLanguage = data.sourceLanguage || "";
    this.isPassthrough = isPassthrough;
    this.originalElement.lang = this.sourceLanguage;
    this.applyAppearance();
    return true;
  };
  SubtitleOverlay.prototype.setAppearance = function (value) {
    this.appearance = value;
    this.expandedWidth = null;
    this.nextSampleAt = 0;
    if (this.element) {
      this.applyAppearance();
    }
  };
  SubtitleOverlay.prototype.setMiniplayer = function (value) {
    if (this.miniplayer !== value) {
      this.miniplayer = value;
      this.positionObserver?.invalidate();
    }
  };
  SubtitleOverlay.prototype.applyAppearance = function () {
    var value = this.appearance,
      custom = YTT.SubtitleAppearance,
      source = this.sourceLanguage.toLowerCase().split(/[-_]/)[0];
    var baseSize = value.enabled ? value.size : custom.defaults.size;
    var native = this.nativeStyle || {
      fontFamily: "Arial, sans-serif",
      fontSize: baseSize + "px",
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
    this.element.style.fontSize = baseSize + "px";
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
    var computed = getComputedStyle(segment);
    var sourceSize = parseFloat(computed.fontSize);
    if (!(sourceSize > 0)) {
      return;
    }
    var native = {
      fontFamily: computed.fontFamily,
      fontSize: YTT.SubtitleAppearance.defaults.size + "px",
      fontWeight: computed.fontWeight,
      color: computed.color,
      backgroundColor: computed.backgroundColor
    };
    // 原生计算样式已经随画面变动，先还原为相对字号的样式再统一缩放。
    ["textShadow", "padding", "borderRadius", "lineHeight"].forEach(function (key) {
      native[key] = computed[key].replace(/(-?(?:\d*\.)?\d+)px\b/g, function (_, pixels) {
        return Number((Number(pixels) / sourceSize).toFixed(4)) + "em";
      });
    });
    var captionWindow = segment.closest(".caption-window");
    if (captionWindow) {
      native.windowBackground = getComputedStyle(captionWindow).backgroundColor;
    }
    if (Object.keys(native).every((key) => native[key] === this.nativeStyle?.[key])) {
      return;
    }
    this.nativeStyle = native;
    this.expandedWidth = null;
    this.applyAppearance();
  };
  SubtitleOverlay.prototype.resetIndex = function () {
    this.renderNative();
  };
  SubtitleOverlay.prototype.getLayoutMode = function () {
    if (document.fullscreenElement) {
      return "watch";
    }
    if (
      this.miniplayer ||
      this.player.classList.contains("ytp-player-minimized") ||
      document.querySelector?.("ytd-miniplayer-info-bar")?.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true
      })
    ) {
      return "mini";
    }
    return globalThis.location && location.pathname !== "/watch" ? "pending" : "watch";
  };
  SubtitleOverlay.prototype.handleLayout = function (geometry = this.positionObserver?.read()) {
    var element = this.element;
    if (!element) {
      return;
    }
    var mode = this.getLayoutMode();
    var shown = element.style.display !== "none";
    var frame = geometry?.frame;
    var current = this.isCurrent();
    if (!shown) {
      return;
    }
    if (mode === "pending" || !geometry?.region || !current || !this.isCaptionsEnabled()) {
      this.layout = null;
      element.style.visibility = "hidden";
      if (!current || !this.forceHideNative) {
        this.player.classList.remove("ytt-native-captions-hidden");
      }
      return;
    }
    var miniplayer = mode === "mini";
    var region = geometry.region;
    var renderer = position.innerFrame(element.offsetParent || this.player) || frame;
    var ratioX = renderer.scaleX / frame.scaleX;
    var ratioY = renderer.scaleY / frame.scaleY;
    var pictureScale = Math.min(region.width / referenceWidth, region.height / referenceHeight);
    // 使用基准排版空间，最终只对字幕盒应用一次缩放。
    var cssWidth = region.width / (pictureScale * ratioX);
    var expandedWidth =
      this.expandedWidth === cssWidth && this.expandedSignature === this.lastSignature;
    var maxWidth = (expandedWidth ? cssWidth : cssWidth * captionWidthRatio) + "px";
    if (element.style.maxWidth !== maxWidth) {
      element.style.maxWidth = maxWidth;
    }
    var box = this.measureCaption(renderer);
    if (!expandedWidth && box.height * ratioY * pictureScale > region.height) {
      element.style.maxWidth = cssWidth + "px";
      this.expandedWidth = cssWidth;
      this.expandedSignature = this.lastSignature;
      box = this.measureCaption(renderer);
    }
    var measured = { width: box.width * ratioX, height: box.height * ratioY };
    var scale = Math.min(pictureScale, captionFit(region, measured));
    var placement = position.place(
      region,
      measured.width * scale,
      measured.height * scale,
      this.appearance
    );
    var safe = miniplayer
      ? this.getMiniplayerSafeFrame(
          frame,
          region,
          placement.x,
          placement.y,
          measured.width * scale,
          measured.height * scale
        )
      : region;
    if (safe !== region) {
      scale = Math.min(scale, captionFit(safe, measured));
      placement = position.place(
        region,
        measured.width * scale,
        measured.height * scale,
        this.appearance,
        safe
      );
    }
    var origin = position.toRenderer(frame, renderer, placement);
    var translate = origin.x - box.left * scale + "px " + (origin.y - box.top * scale) + "px";
    var cssScale = scale === 1 ? "" : String(scale);
    if (element.style.scale !== cssScale) {
      element.style.scale = cssScale;
    }
    if (element.style.translate !== translate) {
      element.style.translate = translate;
    }
    if (element.style.visibility) {
      element.style.visibility = "";
    }
    this.layout = {
      geometry: geometry,
      renderer: renderer,
      placement: placement,
      pictureScale: pictureScale,
      constrained: scale < pictureScale || safe !== region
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
        this.renderNative();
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
  SubtitleOverlay.prototype.renderNative = function (current = true) {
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
        return this.isPassthrough ? cue.text : this.getTranslation(cue.id);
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
    var showReplacement = Boolean(translated);
    var display = showReplacement ? "block" : "none";
    if (this.element.style.display !== display) {
      this.layout = null;
      this.element.style.display = display;
      changed = true;
    }
    if (showReplacement && changed) {
      this.handleLayout();
    }
    if (showReplacement && this.element.style.visibility === "hidden") {
      if (!this.forceHideNative) {
        this.player.classList.remove("ytt-native-captions-hidden");
      }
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
      this.renderNative();
      return;
    }
    if (showReplacement || (this.forceHideNative && !this.stopped)) {
      this.player.classList.add("ytt-native-captions-hidden");
    } else {
      this.player.classList.remove("ytt-native-captions-hidden");
    }
    if (ready && showReplacement && !this.hasRendered) {
      this.hasRendered = true;
      this.log("success", "overlay-first-render", "YTT 字幕已开始显示", "", {});
      this.onFirstRender();
    }
  };
  SubtitleOverlay.prototype.tick = function () {
    if (this.stopped || !this.started) {
      return;
    }
    try {
      if (!this.isCurrent()) {
        this.renderNative(false);
        return;
      }
      if (
        this.element &&
        !this.element.parentElement &&
        this.player.contains(this.video) &&
        !document.getElementById(this.element.id)
      ) {
        this.player.appendChild(this.element);
        this.positionObserver?.invalidate();
      }
      if (
        !this.isCaptionsEnabled() ||
        this.video.seeking ||
        !this.video.isConnected ||
        !this.player.contains(this.video) ||
        this.element?.parentElement !== this.player ||
        (document.fullscreenElement && !document.fullscreenElement.contains(this.element))
      ) {
        this.renderNative();
        return;
      }
      var active = this.getActiveCues(this.video.currentTime * 1000);
      this.sampleNativeAppearance(performance.now());
      if (!active.length) {
        this.renderNative();
      } else {
        this.render(active);
      }
      this.hasRenderError = false;
    } catch (error) {
      this.renderNative();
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
    this.positionObserver?.release();
    this.positionObserver = null;
    this.player.classList.remove("ytt-native-captions-hidden");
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
    player.classList.remove("ytt-native-captions-hidden");
  };
  YTT.SubtitleOverlay = SubtitleOverlay;
})();
