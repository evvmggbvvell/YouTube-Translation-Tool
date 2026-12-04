(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  var margin = 4;
  var bindings = new WeakMap();
  var nativeContainer = ".ytp-caption-window-container";
  var nativeSegment = ".ytp-caption-segment";
  var layoutContainers =
    "ytd-watch-flexy, ytd-miniplayer, #player-container, #player-container-inner";
  var controls = ".ytp-chrome-bottom";

  function borderSize(style, axis, rounded) {
    var size = pixels(style[axis]);
    if (style.boxSizing !== "border-box") {
      var sides = axis === "width" ? ["Left", "Right"] : ["Top", "Bottom"];
      for (var side of sides) {
        size += pixels(style["padding" + side]) + pixels(style["border" + side + "Width"]);
      }
    }
    return size > 0 && Math.abs(size - rounded) < 1 ? size : rounded;
  }

  function innerFrame(element) {
    var rect = element.getBoundingClientRect();
    var style = getComputedStyle(element);
    var layoutWidth = borderSize(style, "width", element.offsetWidth);
    var layoutHeight = borderSize(style, "height", element.offsetHeight);
    var scaleX = rect.width / layoutWidth;
    var scaleY = rect.height / layoutHeight;
    if (!(scaleX > 0 && scaleY > 0 && Number.isFinite(scaleX) && Number.isFinite(scaleY))) {
      return null;
    }
    return {
      width: element.clientWidth + layoutWidth - element.offsetWidth,
      height: element.clientHeight + layoutHeight - element.offsetHeight,
      originX: rect.left + element.clientLeft * scaleX,
      originY: rect.top + element.clientTop * scaleY,
      scaleX: scaleX,
      scaleY: scaleY
    };
  }

  function relativeRect(rect, frame) {
    return {
      left: (rect.left - frame.originX) / frame.scaleX,
      top: (rect.top - frame.originY) / frame.scaleY,
      width: rect.width / frame.scaleX,
      height: rect.height / frame.scaleY
    };
  }

  function toRenderer(frame, renderer, point) {
    return {
      x: (frame.originX + point.x * frame.scaleX - renderer.originX) / renderer.scaleX,
      y: (frame.originY + point.y * frame.scaleY - renderer.originY) / renderer.scaleY
    };
  }

  function intersect(box, clip, x = true, y = true) {
    var left = x ? Math.max(box.left, clip.left) : box.left;
    var top = y ? Math.max(box.top, clip.top) : box.top;
    return {
      left: left,
      top: top,
      width: x ? Math.min(box.left + box.width, clip.left + clip.width) - left : box.width,
      height: y ? Math.min(box.top + box.height, clip.top + clip.height) - top : box.height
    };
  }

  function pixels(value) {
    return parseFloat(value) || 0;
  }

  function positionTokens(value) {
    return value.match(/(?:[^\s(]+\([^()]*\)|[^\s]+)/g) || [];
  }

  function lengthPercentage(value, space) {
    if (typeof CSSNumericValue !== "undefined" && value.includes("(")) {
      try {
        var sum = CSSNumericValue.parse(value).toSum("px", "percent");
        return Array.from(sum.values).reduce(function (result, term) {
          return result + (term.unit === "percent" ? (term.value * space) / 100 : term.value);
        }, 0);
      } catch (error) {
        // 覆盖 Typed OM 无法化简的常见百分比与像素混合表达式。
      }
    }
    var terms = value.replace(/\s/g, "").match(/[+-]?(?:\d*\.)?\d+(?:%|px)/g);
    return (terms || []).reduce(function (result, term) {
      return result + (term.endsWith("%") ? (pixels(term) * space) / 100 : pixels(term));
    }, 0);
  }

  function objectOffset(value, freeX, freeY) {
    var tokens = positionTokens(value || "50% 50%");
    var axes = {};
    var horizontal = /^(left|right)$/;
    var vertical = /^(top|bottom)$/;
    function resolve(token, space) {
      if (token === "center") {
        return space / 2;
      }
      if (token === "right" || token === "bottom") {
        return space;
      }
      return lengthPercentage(token, space);
    }
    if (tokens.length <= 2) {
      var [first = "center", second = "center"] = tokens;
      return vertical.test(first) || horizontal.test(second)
        ? { x: resolve(second, freeX), y: resolve(first, freeY) }
        : { x: resolve(first, freeX), y: resolve(second, freeY) };
    }
    for (var index = 0; index < tokens.length; index += 1) {
      var edge = tokens[index];
      var axis = horizontal.test(edge) ? "x" : vertical.test(edge) ? "y" : null;
      if (!axis) {
        continue;
      }
      var space = axis === "x" ? freeX : freeY;
      var next = tokens[index + 1];
      var offset =
        next && !/^(left|right|top|bottom|center)$/.test(next)
          ? lengthPercentage(tokens[++index], space)
          : 0;
      axes[axis] = edge === "right" || edge === "bottom" ? space - offset : offset;
    }
    return { x: axes.x ?? freeX / 2, y: axes.y ?? freeY / 2 };
  }

  function insetClip(box, value) {
    if (!value?.startsWith("inset(")) {
      return box;
    }
    var end = value.lastIndexOf(")");
    var tokens = positionTokens(value.slice(6, end).split(/\s+round\s+/)[0]);
    var [top = "0", right = top, bottom = top, left = right] = tokens;
    var dx = lengthPercentage(left, box.width);
    var dy = lengthPercentage(top, box.height);
    return {
      left: box.left + dx,
      top: box.top + dy,
      width: box.width - dx - lengthPercentage(right, box.width),
      height: box.height - dy - lengthPercentage(bottom, box.height)
    };
  }

  function videoFrame(player, video, frame, bounds) {
    var rect = video.getBoundingClientRect?.();
    if (!rect?.width || !rect.height) {
      return null;
    }
    var borderBox = relativeRect(rect, frame);
    var style = getComputedStyle(video);
    var scaleX =
      borderBox.width / (borderSize(style, "width", video.offsetWidth) || borderBox.width);
    var scaleY =
      borderBox.height / (borderSize(style, "height", video.offsetHeight) || borderBox.height);
    var left = (pixels(style.borderLeftWidth) + pixels(style.paddingLeft)) * scaleX;
    var right = (pixels(style.borderRightWidth) + pixels(style.paddingRight)) * scaleX;
    var top = (pixels(style.borderTopWidth) + pixels(style.paddingTop)) * scaleY;
    var bottom = (pixels(style.borderBottomWidth) + pixels(style.paddingBottom)) * scaleY;
    var content = {
      left: borderBox.left + left,
      top: borderBox.top + top,
      width: borderBox.width - left - right,
      height: borderBox.height - top - bottom
    };
    if (content.width <= 0 || content.height <= 0) {
      return null;
    }

    var width = content.width / scaleX;
    var height = content.height / scaleY;
    var fit = style.objectFit || "fill";
    var intrinsicWidth = video.videoWidth;
    var intrinsicHeight = video.videoHeight;
    if (intrinsicWidth && intrinsicHeight && fit !== "fill") {
      var fitX = width / intrinsicWidth;
      var fitY = height / intrinsicHeight;
      var factor = Math.min(fitX, fitY);
      if (fit === "cover") {
        factor = Math.max(fitX, fitY);
      } else if (fit === "none") {
        factor = 1;
      } else if (fit.includes("scale-down")) {
        factor = Math.min(fit.includes("cover") ? Math.max(fitX, fitY) : factor, 1);
      }
      width = intrinsicWidth * factor;
      height = intrinsicHeight * factor;
    }
    width *= scaleX;
    height *= scaleY;
    var offset = objectOffset(style.objectPosition, content.width - width, content.height - height);
    var object = {
      left: content.left + offset.x,
      top: content.top + offset.y,
      width: width,
      height: height
    };
    var picture = intersect(intersect(object, content), bounds);
    picture = intersect(picture, insetClip(borderBox, style.clipPath));
    for (var node = video.parentElement; node; node = node.parentElement) {
      var ancestor = getComputedStyle(node);
      var clipX = /^(hidden|clip|auto|scroll)$/.test(ancestor.overflowX);
      var clipY = /^(hidden|clip|auto|scroll)$/.test(ancestor.overflowY);
      if (clipX || clipY) {
        var inner = innerFrame(node);
        if (inner) {
          picture = intersect(
            picture,
            relativeRect(
              {
                left: inner.originX,
                top: inner.originY,
                width: inner.width * inner.scaleX,
                height: inner.height * inner.scaleY
              },
              frame
            ),
            clipX,
            clipY
          );
        }
      }
      if (ancestor.clipPath?.startsWith("inset(")) {
        picture = intersect(
          picture,
          insetClip(relativeRect(node.getBoundingClientRect(), frame), ancestor.clipPath)
        );
      }
      if (node === player) {
        break;
      }
    }
    return {
      element: borderBox,
      content: content,
      object: object,
      picture: picture.width > 0 && picture.height > 0 ? picture : null,
      aspectRatio: intrinsicHeight ? intrinsicWidth / intrinsicHeight : null
    };
  }

  function measure(player, video) {
    var frame = innerFrame(player);
    if (!frame?.width || !frame.height) {
      return null;
    }
    var bounds = { left: 0, top: 0, width: frame.width, height: frame.height };
    var media = videoFrame(player, video, frame, bounds);
    var picture = media?.picture;
    var sameFrame =
      picture &&
      Object.keys(bounds).every(function (key) {
        return Math.abs(picture[key] - bounds[key]) < 1 / 64;
      });
    return {
      frame: frame,
      bounds: bounds,
      media: media,
      picture: picture,
      region: sameFrame ? bounds : picture,
      path: sameFrame || !media ? "player" : "video"
    };
  }

  function place(region, width, height, appearance, safe = region) {
    var x = appearance.positionX / 100;
    var y = appearance.positionY / 100;
    var targetX = region.left + x * region.width;
    var targetY = region.top + y * region.height;
    function constrain(target, start, size, extent) {
      var inset = Math.min(margin, Math.max(0, (size - extent) / 2));
      return Math.max(start + inset, Math.min(start + size - extent - inset, target));
    }
    // 匹配原有效移动距离的附着点。换行时同一比例的盒内点仍对齐画面锚点。
    var left = constrain(targetX - x * width, safe.left, safe.width, width);
    var top = constrain(targetY - y * height, safe.top, safe.height, height);
    return { x: left, y: top, anchorX: x, anchorY: y, targetX: targetX, targetY: targetY };
  }

  function connect(player, video, onLayout, renderer) {
    var binding = bindings.get(player);
    if (!binding || binding.video !== video) {
      binding = observe(player, video);
      bindings.set(player, binding);
    }
    binding.listeners.set(onLayout, renderer);
    binding.observeRenderer(renderer);
    binding.invalidate();
    return {
      read: binding.read,
      invalidate: binding.invalidate,
      release: function () {
        binding.listeners.delete(onLayout);
        binding.unobserveRenderer(renderer);
        if (binding.listeners.size === 0) {
          binding.stop();
          if (bindings.get(player) === binding) {
            bindings.delete(player);
          }
        }
      }
    };
  }

  function observe(player, video) {
    var listeners = new Map();
    var scheduled = null;
    var dirty = true;
    var snapshot;
    var layoutNodes = new Set();
    var controlsNode;
    var resize = typeof ResizeObserver === "function" ? new ResizeObserver(invalidate) : null;
    var mutations =
      typeof MutationObserver === "function" ? new MutationObserver(onMutations) : null;
    var stateAttributes = [
      "style",
      "class",
      "hidden",
      "theater",
      "fullscreen",
      "miniplayer",
      "active"
    ];
    function scroll(event) {
      if (event.target === document || layoutNodes.has(event.target)) {
        invalidate();
      }
    }
    function trackNodes() {
      var nodes = new Set([player, video]);
      function addParents(element) {
        if (!element || !player.contains(element)) {
          return;
        }
        for (var node = element.parentElement; node && node !== player; node = node.parentElement) {
          nodes.add(node);
        }
      }
      addParents(video);
      listeners.forEach(addParents);
      for (var ancestor = player.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (ancestor.matches?.(layoutContainers)) {
          nodes.add(ancestor);
        }
        if (ancestor.matches?.("ytd-miniplayer")) {
          var info = ancestor.querySelector("ytd-miniplayer-info-bar");
          if (info) {
            nodes.add(info);
          }
        }
      }
      controlsNode = player.querySelector(controls);
      if (controlsNode) {
        nodes.add(controlsNode);
      }
      if (nodes.size === layoutNodes.size && [...nodes].every((node) => layoutNodes.has(node))) {
        return;
      }
      layoutNodes = nodes;
      resize?.disconnect();
      mutations?.disconnect();
      mutations?.observe(player, {
        attributes: true,
        attributeFilter: stateAttributes,
        childList: true,
        characterData: true,
        subtree: true,
        attributeOldValue: true
      });
      listeners.forEach(observeRenderer);
      for (var target of nodes) {
        resize?.observe(target);
        if (target !== player && !player.contains(target)) {
          mutations?.observe(target, {
            attributes: true,
            attributeOldValue: true,
            attributeFilter: stateAttributes,
            childList: true
          });
        }
      }
    }
    function onMutations(records) {
      var changed = records.some(function (record) {
        var target = record.target.nodeType === 3 ? record.target.parentElement : record.target;
        if (record.type === "attributes") {
          var current = target?.getAttribute(record.attributeName);
          if (current === record.oldValue) {
            return false;
          }
          if (target === player && record.attributeName === "style") {
            var removeCaptionVariables = /(?:^|;)\s*--ytt-native-caption-position:[^;]*;?/g;
            return (
              (current || "").replace(removeCaptionVariables, ";") !==
              (record.oldValue || "").replace(removeCaptionVariables, ";")
            );
          }
          if (target === player && record.attributeName === "class") {
            var nativeMoved = /\bytt-positioned-native-captions\b/g;
            return (
              (current || "").replace(nativeMoved, "").trim() !==
              (record.oldValue || "").replace(nativeMoved, "").trim()
            );
          }
        }
        return layoutNodes.has(target) || target?.closest?.(nativeContainer);
      });
      if (changed) {
        invalidate();
      }
    }
    function observeRenderer(renderer) {
      if (renderer) {
        resize?.observe(renderer);
      }
    }
    function unobserveRenderer(renderer) {
      if (renderer && ![...listeners.values()].includes(renderer)) {
        resize?.unobserve(renderer);
      }
    }
    function read() {
      if (dirty) {
        dirty = false;
        snapshot = measure(player, video);
      }
      return snapshot;
    }
    function invalidate() {
      dirty = true;
      if (scheduled === null) {
        scheduled = requestAnimationFrame(function () {
          scheduled = null;
          trackNodes();
          var current = read();
          listeners.forEach(function (_, listener) {
            listener(current);
          });
        });
      }
    }
    function transition(event) {
      if (layoutNodes.has(event.target)) {
        invalidate();
      }
    }
    trackNodes();
    video.addEventListener("loadedmetadata", invalidate);
    video.addEventListener("resize", invalidate);
    player.addEventListener("transitionend", transition);
    document.addEventListener("fullscreenchange", invalidate);
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", invalidate);
    return {
      video: video,
      listeners: listeners,
      observeRenderer: observeRenderer,
      unobserveRenderer: unobserveRenderer,
      read: read,
      invalidate: invalidate,
      stop: function () {
        if (scheduled !== null) {
          cancelAnimationFrame(scheduled);
        }
        resize?.disconnect();
        mutations?.disconnect();
        video.removeEventListener("loadedmetadata", invalidate);
        video.removeEventListener("resize", invalidate);
        player.removeEventListener("transitionend", transition);
        document.removeEventListener("fullscreenchange", invalidate);
        document.removeEventListener("scroll", scroll, true);
        window.removeEventListener("resize", invalidate);
      }
    };
  }

  function createNativePosition() {
    var appearance = YTT.SubtitleAppearance.defaults;
    var player;
    var video;
    var observer;
    var applied;
    function commit(next) {
      if (next === applied) {
        return;
      }
      applied = next;
      if (next) {
        player.style.setProperty("--ytt-native-caption-position", next);
        player.classList.add("ytt-positioned-native-captions");
      } else {
        player.style.removeProperty("--ytt-native-caption-position");
        player.classList.remove("ytt-positioned-native-captions");
      }
    }
    function update(layout) {
      if (
        !layout?.region ||
        player.classList.contains("ytt-native-captions-hidden") ||
        player.classList.contains("ytt-external-captions-active") ||
        (document.fullscreenElement && !document.fullscreenElement.contains(player))
      ) {
        commit(undefined);
        return;
      }
      var container = player.querySelector(nativeContainer);
      if (!container) {
        commit(undefined);
        return;
      }
      var left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity;
      for (var segment of container.querySelectorAll(nativeSegment)) {
        if (
          segment.textContent.trim() &&
          segment.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        ) {
          var rect = segment.getBoundingClientRect();
          if (rect.width && rect.height) {
            left = Math.min(left, rect.left);
            top = Math.min(top, rect.top);
            right = Math.max(right, rect.right);
            bottom = Math.max(bottom, rect.bottom);
          }
        }
      }
      if (!Number.isFinite(left)) {
        commit(undefined);
        return;
      }
      var renderer = innerFrame(container.offsetParent || player) || layout.frame;
      var box = relativeRect(
        { left: left, top: top, width: right - left, height: bottom - top },
        layout.frame
      );
      var placement = place(layout.region, box.width, box.height, appearance);
      var previous = (applied || "0 0").split(" ").map(pixels);
      var x = previous[0] + ((placement.x - box.left) * layout.frame.scaleX) / renderer.scaleX;
      var y = previous[1] + ((placement.y - box.top) * layout.frame.scaleY) / renderer.scaleY;
      // 小数取整消除原生盒反测的浮点抖动。
      commit(Math.round(x * 1000) / 1000 + "px " + Math.round(y * 1000) / 1000 + "px");
    }
    function sync() {
      var defaults = YTT.SubtitleAppearance.defaults;
      if (
        player &&
        video &&
        (appearance.positionX !== defaults.positionX || appearance.positionY !== defaults.positionY)
      ) {
        observer ||= connect(player, video, update);
        observer.invalidate();
      } else if (observer) {
        observer.release();
        observer = null;
        commit(undefined);
      }
    }
    return {
      bind: function (nextPlayer, nextVideo) {
        if (!nextPlayer || !nextVideo) {
          nextPlayer = null;
          nextVideo = null;
        }
        if (player === nextPlayer && video === nextVideo) {
          return;
        }
        observer?.release();
        observer = null;
        commit(undefined);
        player = nextPlayer;
        video = nextVideo;
        if (player && video) {
          player.style.removeProperty("--ytt-native-caption-position");
          player.classList.remove("ytt-positioned-native-captions");
        }
        sync();
      },
      setAppearance: function (value) {
        appearance = value;
        sync();
      }
    };
  }

  YTT.SubtitlePosition = Object.freeze({
    connect: connect,
    createNativePosition: createNativePosition,
    innerFrame: innerFrame,
    relativeRect: relativeRect,
    toRenderer: toRenderer,
    place: place,
    margin: margin
  });
})();
