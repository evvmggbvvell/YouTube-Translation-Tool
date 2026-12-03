(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  var defaults = Object.freeze({
    enabled: false,
    font: "noto",
    size: 26,
    weight: 500,
    outline: "off",
    box: "off",
    color: "white",
    shadow: true,
    scene: "kyoto",
    positionVersion: 2,
    positionX: 50,
    positionY: 93
  });
  var choices = {
    font: ["noto", "system", "serif"],
    weight: [400, 500, 600, 700],
    outline: ["off", "thin", "medium", "thick"],
    box: ["off", "light", "medium", "dark"],
    color: ["white", "yellow", "blue"],
    scene: ["kyoto", "coast"]
  };
  var colors = Object.freeze({
    white: "#fff",
    yellow: "#ffd65a",
    blue: "#82d5ff"
  });
  var positionLimits = Object.freeze({
    positionX: Object.freeze({ min: 0, max: 100 }),
    positionY: Object.freeze({ min: 0, max: 100 })
  });
  var previewPositionMargins = Object.freeze({
    positionX: 0.02,
    positionY: 0.03
  });
  var legacyLimits = {
    positionX: { min: -50, max: 50 },
    positionY: { min: -100, max: 40 }
  };
  var noto = {
    zh: '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei"',
    ja: '"Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic"',
    ko: '"Noto Sans CJK KR", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic"'
  };
  var serif = {
    zh: '"Songti SC", SimSun',
    ja: '"Hiragino Mincho ProN", "Yu Mincho"',
    ko: '"AppleMyungjo", Batang'
  };

  function roundPosition(value) {
    return Math.round(value * 10) / 10 || 0;
  }

  function migrateLegacyPosition(key, legacyValue) {
    if (!Number.isFinite(legacyValue)) {
      return defaults[key];
    }
    var old = clamp(Math.round(legacyValue), legacyLimits[key]);
    // 明确保留旧版默认 0 与新系统默认 (50, 93) 对齐，避免非零校准公式产生 93.2% 偏移。
    if (old === 0) {
      return defaults[key];
    }
    var mapped = key === "positionX" ? 50 + (old / 65) * 100 : ((0.82 + old / 100) / 0.88) * 100;
    return roundPosition(clamp(mapped, positionLimits[key]));
  }

  function normalize(value) {
    value = value || {};
    var result = Object.assign({}, defaults);
    Object.keys(choices).forEach(function (key) {
      if (
        choices[key].includes(value[key]) ||
        (key === "font" && YTT.SubtitleFonts?.isManaged(value[key]))
      ) {
        result[key] = value[key];
      }
    });
    if (Number.isFinite(value.size)) {
      result.size = Math.max(16, Math.min(38, Math.round(value.size)));
    }
    if (value.positionVersion === defaults.positionVersion) {
      Object.keys(positionLimits).forEach(function (key) {
        if (Number.isFinite(value[key])) {
          result[key] = roundPosition(clamp(value[key], positionLimits[key]));
        }
      });
    } else if (Number.isFinite(value.positionX) || Number.isFinite(value.positionY)) {
      result.positionX = migrateLegacyPosition("positionX", value.positionX);
      result.positionY = migrateLegacyPosition("positionY", value.positionY);
    }
    result.enabled = value.enabled === true;
    result.shadow = value.shadow !== false;
    return result;
  }

  function clamp(value, limits) {
    return Math.max(limits.min, Math.min(limits.max, value));
  }

  function positionOffset(percent, frameSize, marginPx, captionSize) {
    if (!Number.isFinite(frameSize) || frameSize <= 0) {
      return 0;
    }
    var safeCaption = Number.isFinite(captionSize) ? Math.max(0, captionSize) : 0;
    var margin = Number.isFinite(marginPx) ? Math.max(0, marginPx) : 0;
    // 字幕超出安全区时收缩安全边距，若仍超出可用尺寸则保顶/保左对齐。
    var effectiveMargin = Math.min(margin, Math.max(0, (frameSize - safeCaption) / 2));
    var movable = Math.max(0, frameSize - 2 * effectiveMargin - safeCaption);
    var ratio = clamp(Number.isFinite(percent) ? percent : 50, { min: 0, max: 100 }) / 100;
    return effectiveMargin + ratio * movable;
  }

  function family(font, lang) {
    var managed = YTT.SubtitleFonts?.family(font);
    if (managed) {
      return '"' + managed + '", ' + family("noto", lang);
    }
    if (font === "noto") {
      return ['"Noto Sans"', noto[lang], "system-ui", "sans-serif"].filter(Boolean).join(", ");
    }
    if (font === "serif") {
      return [serif[lang], "Georgia", "serif"].filter(Boolean).join(", ");
    }
    return "system-ui, sans-serif";
  }

  function style(value, lang) {
    var blur = value.shadow ? ["0 .06em .18em rgba(0,0,0,.82)"] : [];
    var radius = {
      off: 0,
      thin: 0.032,
      medium: 0.057,
      thick: 0.087
    }[value.outline];
    // Paint outside the glyph with hard shadows instead of stroking through its fill.
    if (radius) {
      var edge = [];
      for (var i = 0; i < 12; i++) {
        var angle = (i * Math.PI) / 6;
        edge.push(
          (Math.cos(angle) * radius).toFixed(3) +
            "em " +
            (Math.sin(angle) * radius).toFixed(3) +
            "em 0 #000"
        );
      }
      blur = edge.concat(blur);
    }
    var opacity = {
      off: 0,
      light: 0.26,
      medium: 0.45,
      dark: 0.67
    }[value.box];
    return {
      fontFamily: family(value.font, lang),
      fontSize: value.size + "px",
      fontWeight: String(value.weight),
      color: colors[value.color],
      textShadow: blur.join(", ") || "none",
      backgroundColor: "rgba(0,0,0," + opacity + ")",
      padding: opacity ? ".08em .3em" : "0",
      borderRadius: opacity ? ".16em" : "0"
    };
  }

  YTT.SubtitleAppearance = Object.freeze({
    key: "subtitleAppearance",
    defaults: defaults,
    colors: colors,
    normalize: normalize,
    style: style,
    positionLimits: positionLimits,
    previewPositionMargins: previewPositionMargins,
    positionOffset: positionOffset
  });
})();
