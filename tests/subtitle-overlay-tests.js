"use strict";

var assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  root = __dirname + "/../";
globalThis.YTT = {};
globalThis.chrome = {
  runtime: {
    sendMessage: function () {
      return Promise.resolve({ ok: true });
    }
  }
};
globalThis.window = {
  addEventListener: function () {},
  removeEventListener: function () {}
};
globalThis.requestAnimationFrame = function () {
  return 1;
};
globalThis.cancelAnimationFrame = function () {};

function createEventTarget(base) {
  var listeners = new Map();
  return Object.assign(base || {}, {
    addEventListener: function (type, listener, capture) {
      var key = type + (capture ? ":capture" : "");
      if (!listeners.has(key)) {
        listeners.set(key, new Set());
      }
      listeners.get(key).add(listener);
    },
    removeEventListener: function (type, listener, capture) {
      var key = type + (capture ? ":capture" : "");
      listeners.get(key)?.delete(listener);
    },
    emit: function (type, values, capture) {
      var event = Object.assign(
        {
          type: type,
          target: this,
          isTrusted: true,
          button: 0,
          isPrimary: true,
          preventDefault: function () {
            this.prevented = true;
          },
          stopImmediatePropagation: function () {
            this.stopped = true;
          }
        },
        values
      );
      var key = type + (capture ? ":capture" : "");
      Array.from(listeners.get(key) || []).forEach(function (listener) {
        listener(event);
      });
      return event;
    },
    listenerCount: function () {
      var total = 0;
      listeners.forEach(function (set) {
        total += set.size;
      });
      return total;
    }
  });
}

function classList() {
  var values = new Set();
  return {
    add: function (name) {
      values.add(name);
    },
    remove: function (name) {
      values.delete(name);
    },
    contains: function (name) {
      return values.has(name);
    }
  };
}
function element() {
  return createEventTarget({
    style: {},
    classList: classList(),
    children: [],
    contains: function (child) {
      return this.children.includes(child);
    },
    querySelector: function () {
      return null;
    },
    checkVisibility: function () {
      return Boolean(this.parentElement && this.style.visibility !== "hidden");
    },
    setAttribute: function () {},
    getClientRects: function () {
      return this.clientRects || [];
    },
    getBoundingClientRect: function () {
      var left = (this.offsetLeft || 0) + 10;
      var top = (this.offsetTop || 0) + 20;
      var scale = Number(this.style.scale || 1);
      var width = (this.offsetWidth ?? (this.id === "ytt-subtitle-overlay" ? 100 : 0)) * scale;
      var height = (this.offsetHeight ?? (this.id === "ytt-subtitle-overlay" ? 60 : 0)) * scale;
      return { left, top, right: left + width, bottom: top + height, width, height };
    },
    appendChild: function (child) {
      this.children.push(child);
      child.parentElement = this;
    },
    remove: function () {
      this.parentElement = null;
    },
    textContent: ""
  });
}
globalThis.document = {
  fullscreenElement: null,
  documentElement: element(),
  createElement: element,
  getElementById: function () {
    return null;
  },
  addEventListener: function () {},
  removeEventListener: function () {}
};
vm.runInThisContext(fs.readFileSync(root + "src/shared/constants.js", "utf8"));
vm.runInThisContext(fs.readFileSync(root + "src/shared/messages.js", "utf8"));
vm.runInThisContext(fs.readFileSync(root + "src/shared/utils.js", "utf8"));
vm.runInThisContext(fs.readFileSync(root + "src/shared/logger.js", "utf8"));
vm.runInThisContext(fs.readFileSync(root + "src/shared/subtitle-appearance.js", "utf8"));
vm.runInThisContext(fs.readFileSync(root + "src/content/subtitle-position.js", "utf8"));
vm.runInThisContext(fs.readFileSync(root + "src/content/subtitle-overlay.js", "utf8"));

var captionWindow = {},
  segment = {
    textContent: "Native fixture",
    checkVisibility: function () {
      return true;
    },
    closest: function () {
      return captionWindow;
    }
  };
var nativeScale = 1;
globalThis.getComputedStyle = function (node) {
  return node === captionWindow
    ? { backgroundColor: "transparent" }
    : {
        fontFamily: "Georgia",
        fontSize: 19 * nativeScale + "px",
        fontWeight: "400",
        color: "yellow",
        textShadow: "none",
        backgroundColor: "black",
        padding: 2 * nativeScale + "px",
        borderRadius: "0",
        lineHeight: 24 * nativeScale + "px"
      };
};
var player = {
    clientWidth: 800,
    clientHeight: 450,
    offsetWidth: 800,
    offsetHeight: 450,
    clientLeft: 0,
    clientTop: 0,
    getBoundingClientRect: function () {
      return { left: 10, top: 20, width: 800, height: 450 };
    },
    classList: classList(),
    contains: function (node) {
      return node === video;
    },
    appendChild: function (child) {
      child.parentElement = this;
    },
    addEventListener: function () {},
    removeEventListener: function () {},
    querySelectorAll: function () {
      return [];
    },
    querySelector: function () {
      return segment;
    }
  },
  video = {
    currentTime: 0,
    isConnected: true,
    getBoundingClientRect: function () {
      return { left: 10, top: 20, width: 800, height: 450 };
    },
    addEventListener: function () {},
    removeEventListener: function () {}
  },
  enabled = true,
  translated = null,
  bilingual = false;
var overlay = new YTT.SubtitleOverlay({
  player: player,
  video: video,
  cues: [],
  isCaptionsEnabled: function () {
    return enabled;
  },
  isBilingual: function () {
    return bilingual;
  },
  getTranslation: function () {
    return translated;
  }
});
overlay.start();
overlay.tick();
assert.deepStrictEqual(overlay.getActiveCues(0), []);
assert.strictEqual(overlay.element.style.display, "none");
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
overlay.setCaptionData(
  {
    cues: [
      {
        id: "cue-000001",
        startMs: 0,
        durationMs: 2000,
        endMs: 2000,
        text: "source",
        sourceIndex: 0
      }
    ]
  },
  false
);
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
assert.strictEqual(overlay.element.style.display, "none");
assert.strictEqual(overlay.translationElement.style.fontSize, "26px");
assert.strictEqual(overlay.translationElement.style.color, "#fff");
translated = "译文";
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
assert.strictEqual(overlay.translationElement.textContent, "译文");
assert.strictEqual(overlay.originalElement.textContent, "");
overlay.translationElement.style.visibility = "hidden";
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
overlay.translationElement.style.visibility = "visible";
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
video.seeking = true;
overlay.resetIndex();
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
video.seeking = false;
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
const getTranslation = overlay.getTranslation;
overlay.getTranslation = function () {
  throw new Error("fixture render failure");
};
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
overlay.getTranslation = getTranslation;
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
overlay.element.remove();
overlay.tick();
assert.strictEqual(overlay.element.parentElement, player);
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
const currentCue = overlay.cues[0];
const overlapping = { ...currentCue, id: "cue-000002", sourceIndex: 1 };
overlay.setCaptionData({ cues: [currentCue, overlapping] }, false);
overlay.getTranslation = function (id) {
  return id === currentCue.id ? translated : " ";
};
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
assert.strictEqual(overlay.element.style.display, "none");
overlay.setCaptionData({ cues: [currentCue] }, false);
overlay.getTranslation = getTranslation;
bilingual = true;
overlay.tick();
assert.strictEqual(overlay.originalElement.textContent, "source");
assert.strictEqual(overlay.translationElement.textContent, "译文");
var appearance = YTT.SubtitleAppearance;
assert.strictEqual(appearance.defaults.positionVersion, 2);
assert.strictEqual(appearance.defaults.positionX, 50);
assert.strictEqual(appearance.defaults.positionY, 93);
assert.strictEqual(appearance.normalize().enabled, true);
assert.deepStrictEqual(
  appearance.normalize({ enabled: false, font: "serif", size: 34, color: "yellow" }),
  { ...appearance.defaults, font: "serif", size: 34, color: "yellow" }
);
assert.strictEqual(appearance.normalize().positionVersion, 2);
assert.strictEqual(appearance.normalize({ enabled: true }).positionX, 50);
assert.strictEqual(appearance.normalize({ enabled: true }).positionY, 93);
assert.strictEqual(appearance.normalize({ positionY: "30" }).positionY, 93);
assert.deepStrictEqual(
  [
    appearance.normalize({ positionVersion: 2, positionX: -5 }).positionX,
    appearance.normalize({ positionVersion: 2, positionX: 120 }).positionX,
    appearance.normalize({ positionVersion: 2, positionY: 12.34 }).positionY,
    appearance.normalize({ positionVersion: 2, positionY: 99.96 }).positionY
  ],
  [0, 100, 12.3, 100]
);
// v1 -> v2 migration covers legacy default (0,0), edges, out-of-range, non-numeric, and idempotence.
for (const [legacy, expected] of [
  [{ positionX: 0, positionY: 0 }, [50, 93]],
  [{ positionX: 0, positionY: -38 }, [50, 50]],
  [{ positionX: -20, positionY: 0 }, [19.2, 93]],
  [{ positionX: -50, positionY: -100 }, [0, 0]],
  [{ positionX: 50, positionY: 40 }, [100, 100]],
  [{ positionX: -33, positionY: -82 }, [0, 0]],
  [{ positionX: 33, positionY: 6 }, [100, 100]],
  [{ positionX: 999, positionY: -999 }, [100, 0]],
  [{ positionX: "bad", positionY: null }, [50, 93]]
]) {
  const migrated = appearance.normalize(legacy);
  assert.strictEqual(migrated.positionVersion, 2);
  assert.deepStrictEqual([migrated.positionX, migrated.positionY], expected);
  const twice = appearance.normalize(migrated);
  assert.deepStrictEqual([twice.positionX, twice.positionY], expected);
}
// Normal, exact-fit, safe-overflow, and frame-overflow degenerate coordinate checks.
assert.strictEqual(appearance.positionOffset(0, 1000, 4, 200), 4);
assert.strictEqual(appearance.positionOffset(50, 1000, 4, 200), 400);
assert.strictEqual(appearance.positionOffset(100, 923, 4, 66), 853);
assert.strictEqual(appearance.positionOffset(50, 1000, 4, 992), 4);
assert.strictEqual(appearance.positionOffset(0, 1000, 4, 998), 1);
assert.strictEqual(appearance.positionOffset(100, 1000, 4, 998), 1);
assert.strictEqual(appearance.positionOffset(100, 300, 4, 350), 0);
const square = { left: 0, top: 0, width: 800, height: 450 };
for (const percent of [0, 23.4, 50, 67.8, 93, 100]) {
  for (const lines of [1, 2, 3]) {
    const ratio = percent / 100;
    const height = lines * 32;
    const placed = YTT.SubtitlePosition.place(square, 120, height, {
      positionX: percent,
      positionY: percent
    });
    assert.ok(Math.abs(placed.x - appearance.positionOffset(percent, 800, 4, 120)) <= 4);
    assert.ok(Math.abs(placed.y - appearance.positionOffset(percent, 450, 4, height)) <= 4);
    if (percent > 0 && percent < 100) {
      assert.ok(Math.abs(placed.x + ratio * 120 - ratio * 800) < 1e-9);
      assert.ok(Math.abs(placed.y + ratio * height - ratio * 450) < 1e-9);
    }
  }
}

overlay.setAppearance(
  appearance.normalize({
    enabled: true,
    font: "serif",
    size: 100,
    weight: 700,
    color: "blue",
    outline: "thick",
    box: "medium",
    shadow: false
  })
);
assert.strictEqual(overlay.translationElement.style.fontSize, "38px");
assert.strictEqual(overlay.translationElement.style.backgroundColor, "rgba(0,0,0,0.45)");
assert.strictEqual(overlay.translationElement.style.fontWeight, "700");
assert.strictEqual(overlay.translationElement.style.textShadow.split(",").length, 12);
assert.strictEqual(overlay.originalElement.textContent, "source");
assert.strictEqual(overlay.translationElement.textContent, "译文");
video.getBoundingClientRect = function () {
  return {
    left: 260,
    top: 20,
    width: 300,
    height: 450
  };
};
Object.assign(overlay.element, {
  offsetLeft: 250,
  offsetTop: 0,
  offsetWidth: 100,
  offsetHeight: 60
});
overlay.element.style.transform = "scale(1)";
overlay.positionObserver.invalidate();
overlay.setAppearance(
  appearance.normalize({
    enabled: true,
    positionVersion: 2,
    positionX: 0,
    positionY: 0
  })
);
assert.strictEqual(overlay.element.style.left, "0px");
assert.strictEqual(overlay.element.style.top, "0px");
assert.ok(Math.abs(parseFloat(overlay.element.style.maxWidth) - 921.6) < 1e-6);
assert.strictEqual(overlay.layout.pictureScale, 0.3125);
assert.strictEqual(Number(overlay.element.style.scale), 0.3125);
assert.strictEqual(overlay.element.style.translate, "254px 4px");
assert.strictEqual(overlay.element.style.transform, "scale(1)");
assert.strictEqual(overlay.originalElement.textContent, "source");
assert.strictEqual(overlay.translationElement.textContent, "译文");
overlay.setAppearance(
  appearance.normalize({
    enabled: true,
    positionVersion: 2,
    positionX: 50,
    positionY: 50
  })
);
assert.strictEqual(overlay.element.style.translate, "384.375px 215.625px");
overlay.setAppearance(
  appearance.normalize({
    enabled: true,
    positionVersion: 2,
    positionX: 100,
    positionY: 100
  })
);
assert.strictEqual(overlay.element.style.translate, "514.75px 427.25px");
overlay.setAppearance(appearance.defaults);
assert.strictEqual(overlay.element.style.left, "0px");
var defaultTranslate = overlay.element.style.translate.split(" ").map(parseFloat);
assert.strictEqual(defaultTranslate[0], 384.375);
assert.ok(Math.abs(defaultTranslate[1] - 401.0625) < 1e-6);
assert.strictEqual(overlay.translationElement.style.fontSize, "26px");
assert.strictEqual(overlay.translationElement.style.color, "#fff");
assert.strictEqual(overlay.translationElement.style.textShadow, "0 .06em .18em rgba(0,0,0,.82)");
const customMetrics = [
  overlay.translationElement.style.padding,
  overlay.element.style.lineHeight
];
nativeScale = 2;
overlay.sampleNativeAppearance(1e6);
assert.deepEqual(
  [overlay.translationElement.style.padding, overlay.element.style.lineHeight],
  customMetrics
);
assert.strictEqual(overlay.translationElement.style.fontSize, "26px");
nativeScale = 1;

overlay.setAppearance(appearance.normalize({ positionVersion: 2, positionY: 50 }));
assert.strictEqual(overlay.element.style.translate, "384.375px 215.625px");
overlay.setAppearance(appearance.defaults);
overlay.setCaptionData({ cues: [currentCue], sourceLanguage: "en" }, true);
translated = null;
overlay.tick();
assert.strictEqual(overlay.element.style.display, "block");
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
overlay.setAppearance(
  appearance.normalize({
    enabled: true,
    font: "serif",
    size: 100,
    color: "blue",
    outline: "thick",
    box: "medium",
    shadow: false,
    positionVersion: 2,
    positionY: 50
  })
);
overlay.tick();
assert.strictEqual(overlay.originalElement.textContent, "");
assert.strictEqual(overlay.translationElement.textContent, "source");
assert.strictEqual(overlay.translationElement.style.fontSize, "38px");
assert.strictEqual(overlay.translationElement.style.color, "#82d5ff");
assert.strictEqual(overlay.translationElement.style.backgroundColor, "rgba(0,0,0,0.45)");
assert.strictEqual(overlay.translationElement.style.textShadow.split(",").length, 12);
assert.strictEqual(overlay.element.style.translate, "384.375px 215.625px");
overlay.element.style.visibility = "hidden";
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
overlay.element.style.visibility = "";
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
overlay.translationElement.style.visibility = "hidden";
overlay.tick();
assert.strictEqual(overlay.element.style.display, "none");
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
overlay.translationElement.style.visibility = "visible";
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), true);
video.currentTime = 3;
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
video.currentTime = 0;
enabled = false;
overlay.tick();
assert.strictEqual(player.classList.contains("ytt-native-captions-hidden"), false);
overlay.stop();

// Verify 4 corners, 4 edge midpoints, center, strict monotonicity and no-clip bounds across dimensions.
for (const [width, height, captionWidth, captionHeight] of [
  [1280, 720, 121, 35],
  [853.5, 480.5, 713.2, 128.7],
  [290, 516, 259, 247],
  [1920, 800, 402, 110]
]) {
  for (const [frameSize, captionSize] of [
    [width, captionWidth],
    [height, captionHeight]
  ]) {
    const margin = 4;
    const start = appearance.positionOffset(0, frameSize, margin, captionSize);
    const middle = appearance.positionOffset(50, frameSize, margin, captionSize);
    const end = appearance.positionOffset(100, frameSize, margin, captionSize);
    assert.ok(Math.abs(start - margin) < 1e-8);
    assert.ok(Math.abs(middle - (frameSize - captionSize) / 2) < 1e-8);
    assert.ok(Math.abs(end - (frameSize - margin - captionSize)) < 1e-8);
    assert.ok(start >= 0 && end + captionSize <= frameSize + 1e-8);
    let prev = -Infinity;
    for (let p = 0; p <= 1000; p += 1) {
      const pos = appearance.positionOffset(p / 10, frameSize, margin, captionSize);
      assert.ok(pos > prev);
      prev = pos;
    }
  }
}

function verifyNoDragSupport() {
  assert.strictEqual(YTT.SubtitleOverlay.prototype.handlePositionPointer, undefined);
  assert.strictEqual(YTT.SubtitleOverlay.prototype.isPositionGesture, undefined);
  assert.strictEqual(YTT.SubtitleOverlay.prototype.cancelPositionDrag, undefined);
  assert.strictEqual(YTT.SubtitleOverlay.prototype.finishPositionDrag, undefined);
  assert.strictEqual(YTT.SubtitleOverlay.prototype.setPositionEditing, undefined);
  var testPlayer = createEventTarget({
    clientWidth: 800,
    clientHeight: 450,
    offsetWidth: 800,
    offsetHeight: 450,
    clientLeft: 0,
    clientTop: 0,
    classList: classList(),
    style: { setProperty: function () {}, removeProperty: function () {} },
    appendChild: function () {},
    contains: function () {
      return false;
    },
    querySelectorAll: function () {
      return [];
    },
    querySelector: function () {
      return null;
    },
    getBoundingClientRect: function () {
      return { left: 10, top: 20, width: 800, height: 450 };
    }
  });
  var testVideo = createEventTarget({
    currentTime: 0,
    getBoundingClientRect: function () {
      return { left: 10, top: 20, width: 800, height: 450 };
    }
  });
  var testOverlay = new YTT.SubtitleOverlay({
    player: testPlayer,
    video: testVideo,
    cues: [],
    getTranslation: function () {
      return null;
    }
  });
  testOverlay.start();
  assert.strictEqual(testPlayer.listenerCount(), 1);
  testOverlay.stop();
  assert.strictEqual(testPlayer.listenerCount(), 0);
  assert.strictEqual(testVideo.listenerCount(), 0);
}

verifyNoDragSupport();

console.log("subtitle overlay tests passed");
