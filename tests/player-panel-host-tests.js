"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

class Events {
  constructor() {
    this.listeners = new Map();
  }
  addEventListener(type, listener, options = {}) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type).add(listener);
    options.signal?.addEventListener("abort", () => this.removeEventListener(type, listener));
  }
  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type, values = {}) {
    const event = {
      type,
      target: this,
      preventDefault() {
        this.prevented = true;
      },
      stopPropagation() {
        this.stopped = true;
      },
      stopImmediatePropagation() {
        this.stopped = true;
      },
      ...values
    };
    for (const listener of [...(this.listeners.get(type) || [])]) {
      listener(event);
    }
    return event;
  }
  count() {
    return [...this.listeners.values()].reduce((total, set) => total + set.size, 0);
  }
}
class Element extends Events {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.style = {};
    this.children = [];
    this.attributes = new Set();
    this.classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this.classes.add(name)),
      remove: (...names) => names.forEach((name) => this.classes.delete(name)),
      contains: (name) => this.classes.has(name)
    };
    this.messages = [];
    this.contentWindow = { postMessage: (data, origin) => this.messages.push({ data, origin }) };
  }
  get firstElementChild() {
    return this.children[0];
  }
  appendChild(node) {
    node.remove();
    this.children.push(node);
    node.parentNode = this;
  }
  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((node) => node !== this);
    }
    this.parentNode = null;
  }
  contains(node) {
    return node === this || this.children.some((child) => child.contains(node));
  }
  closest(selector) {
    if (selector === "#movie_player") {
      return this.player || null;
    }
    if (selector === "#ytt-player-button") {
      return this.id === "ytt-player-button" ? this : null;
    }
    return null;
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  focus(options) {
    this.focused = options;
  }
  getBoundingClientRect() {
    return { left: 100, top: 50, right: 900, bottom: 650 };
  }
}
const document = new Events();
document.documentElement = new Element("html");
document.documentElement.clientWidth = 1000;
document.body = new Element("body");
const player = new Element("div");
let activePlayer = player;
player.querySelector = () => null;
const button = new Element("button");
button.id = "ytt-player-button";
const app = new Element("ytd-app");
const frames = [];
document.createElement = (tag) => {
  const node = new Element(tag);
  if (tag === "iframe") {
    frames.push(node);
  }
  return node;
};
document.getElementById = (id) =>
  id === "movie_player" ? activePlayer : id === button.id ? button : null;
document.querySelector = (selector) => (selector === "ytd-app" ? app : null);
const window = new Events();
window.innerHeight = 800;
window.getSelection = () => "";
const media = new Events();
media.matches = false;
const observers = [];
class Observer {
  constructor(callback) {
    this.callback = callback;
    this.nodes = new Set();
    observers.push(this);
  }
  observe(node) {
    this.nodes.add(node);
  }
  disconnect() {
    this.nodes.clear();
  }
}
const pending = new Map();
let nextFrame = 0;
const timers = new Map();
let nextTimer = 0;
const context = vm.createContext({
  document,
  window,
  AbortController,
  MutationObserver: Observer,
  ResizeObserver: Observer,
  chrome: { runtime: { getURL: (path) => "chrome-extension://fixture/" + path } },
  matchMedia: () => media,
  getComputedStyle: () => ({ colorScheme: "light", getPropertyValue: () => "#111" }),
  requestAnimationFrame: (callback) => {
    pending.set(++nextFrame, callback);
    return nextFrame;
  },
  cancelAnimationFrame: (id) => pending.delete(id),
  setTimeout: (callback, delay) => {
    const id = ++nextTimer;
    timers.set(id, { callback, delay });
    return id;
  },
  clearTimeout: (id) => timers.delete(id)
});
for (const file of ["shared/utils.js", "content/player-panel-host.js"]) {
  vm.runInContext(fs.readFileSync(__dirname + "/../src/" + file, "utf8"), context);
}
let allowed = true;
const visibility = [];
const host = context.YTT.PlayerPanelHost.create({
  canOpen: () => allowed,
  onVisibilityChange: (open) => visibility.push([open, frames.at(-1).parentNode.style.display])
});
const flush = () => {
  const callbacks = [...pending.values()];
  pending.clear();
  callbacks.forEach((callback) => callback());
};
const flushTimers = () => {
  const entries = [...timers.entries()];
  timers.clear();
  entries.forEach(([, entry]) => entry.callback());
  return entries.map(([, entry]) => entry.delay);
};
const message = (
  frame,
  data,
  origin = "chrome-extension://fixture",
  source = frame.contentWindow
) => window.emit("message", { source, origin, data: { namespace: "YST_SETTINGS_PANEL", ...data } });
const sessionFor = (frame) =>
  frame.messages.findLast(({ data }) => data.type === "VISIBILITY" && data.open).data.layoutSession;
const report = (frame, sequence, rootView, height, layoutSession, width) =>
  message(frame, { type: "RESIZE", height, sequence, rootView, layoutSession, width });
const reportRoot = (frame) => report(frame, 1, true, 412, sessionFor(frame), 360);
host.start();
const baseListeners = window.count() + document.count();
host.start();
assert.equal(window.count() + document.count(), baseListeners);
allowed = false;
host.setOpen(true);
assert.equal(frames.length, 0);
assert.deepEqual(visibility, []);
allowed = true;
host.setOpen(true);
const frame = frames[0];
const container = frame.parentNode;
assert.equal(container.parentNode, player);
assert.equal(container.style.position, "absolute");
assert.equal(container.style.zIndex, "2300");
assert.equal(frame.src, "chrome-extension://fixture/src/panel/panel.html");
let uiLanguage = "zh-CN";
context.YTT.UILanguage = {
  text: (key) => require(`../src/locales/${uiLanguage}.json`)[key]
};
const beforeLanguageMessages = frame.messages.length;
for (const code of ["zh-CN", "en", "ja", "ko"]) {
  uiLanguage = code;
  host.refreshUILanguage();
  assert.equal(frame.title, context.YTT.UILanguage.text("panel.pageTitle"));
  assert.deepEqual(frames, [frame]);
  assert.equal(frame.parentNode, container);
}
assert.equal(frame.messages.length, beforeLanguageMessages);
const openListeners = window.count() + document.count();
host.setOpen(true);
assert.equal(frames.length, 1);
assert.deepEqual(visibility, []);
assert.equal(container.style.visibility, "hidden");
assert.equal(container.inert, true);
assert.equal(player.classList.contains("ytt-settings-panel-open"), false);
assert.equal(window.count() + document.count(), openListeners);
assert.equal(media.count(), 1);
assert.equal(container.style.width, "360px");
assert.equal(container.style.backgroundColor, "rgba(0, 0, 0, 0.6)");
assert.equal(container.style.backdropFilter, undefined);
assert.equal(container.style.webkitBackdropFilter, undefined);
assert.equal(container.style.filter, undefined);
assert.equal(frame.style.background, "transparent");
assert.equal(frame.style.colorScheme, "dark");
const nativeMenu = {
  style: { width: "288px" },
  querySelector: () => null,
  checkVisibility: () => false
};
const controls = { getBoundingClientRect: () => ({ top: 591, height: 59 }) };
player.querySelector = (selector) =>
  ({ ".ytp-chrome-bottom": controls, ".ytp-settings-menu": nativeMenu })[selector];
host.refreshPlayer();
flush();
assert.equal(container.style.width, "360px");
frame.emit("load");
const layoutSession = sessionFor(frame);
const resize = (sequence, rootView, height = 360, session = layoutSession, width = 360) =>
  report(frame, sequence, rootView, height, session, width);
resize(1, false);
resize(2, true, 480, layoutSession, 280);
assert.equal(container.style.visibility, "hidden");
resize(3, true, 412);
assert.equal(container.style.visibility, "visible");
assert.equal(container.style.height, "412px");
assert.equal(container.inert, false);
assert.deepEqual(visibility, [[true, "block"]]);
resize(4, false);
flush();
assert.equal(container.style.width, "288px");
resize(5, true);
resize(4, false);
flush();
assert.equal(container.style.width, "360px");
nativeMenu.querySelector = () => ({});
host.refreshPlayer();
flush();
assert.equal(container.style.width, "360px");
host.refreshPlayer();
flush();
assert.equal(container.style.bottom, "62px");
player.getBoundingClientRect = () => ({ left: 100, top: 50, right: 320, bottom: 650 });
host.refreshPlayer();
flush();
assert.equal(container.style.width, "196px");
player.getBoundingClientRect = () => ({ left: 100, top: 50, right: 210, bottom: 120 });
host.refreshPlayer();
flush();
assert.equal(container.style.width, "86px");
assert.equal(container.style.right, "12px");
assert.equal(container.style.bottom, "24px");
player.getBoundingClientRect = Element.prototype.getBoundingClientRect;
host.refreshPlayer();
flush();
const previousMessages = frame.messages.length;
message(frame, { type: "SET_POSITION_EDITING", context: 3, enabled: true });
assert.equal(frame.messages.length, previousMessages);
const validResize = {
  type: "RESIZE",
  height: 200,
  width: 360,
  layoutSession,
  sequence: 6,
  rootView: false
};
message(frame, validResize, "https://www.youtube.com");
message(frame, validResize, "chrome-extension://fixture", {});
flush();
assert.equal(container.style.height, "360px");
resize(6, true, 200);
flush();
assert.equal(container.style.height, "200px");
resize(7, true, Infinity);
flush();
assert.equal(container.style.height, "200px");
app.attributes.add("dark");
message(frame, { type: "READY" });
assert(
  frame.messages.some(
    ({ data, origin }) =>
      data.type === "THEME" && data.dark && origin === "chrome-extension://fixture"
  )
);
const fullscreen = new Element("div");
document.fullscreenElement = fullscreen;
document.emit("fullscreenchange");
assert.equal(container.parentNode, fullscreen);
for (const width of [894, 1083]) {
  document.documentElement.clientWidth = width;
  window.innerHeight = 923;
  player.getBoundingClientRect = () => ({ left: 0, top: 0, right: width, bottom: 923 });
  window.emit("resize");
  flush();
  assert.equal(container.style.width, "360px");
}
player.getBoundingClientRect = () => ({ left: 0, top: 0, right: 8, bottom: 923 });
host.refreshPlayer();
flush();
assert.equal(container.style.width, "1px");
player.getBoundingClientRect = Element.prototype.getBoundingClientRect;
document.documentElement.clientWidth = 1000;
window.innerHeight = 800;
host.setOpen(false);
resize(8, false, 123);
host.setOpen(true);
resize(9, false, 124);
flush();
assert.equal(container.style.width, "360px");
assert.equal(container.style.visibility, "hidden");
const reopenedSession = sessionFor(frame);
resize(1, false, 200, reopenedSession);
assert.equal(container.style.visibility, "hidden");
resize(2, true, 412, reopenedSession);
resize(3, false, 200, reopenedSession);
flush();
assert.equal(container.style.width, "280px");
frame.emit("load");
resize(4, false, 175, reopenedSession);
flush();
assert.equal(container.style.width, "360px");
assert.equal(container.style.visibility, "hidden");
reportRoot(frame);
assert.equal(container.style.height, "412px");
document.fullscreenElement = null;
document.emit("fullscreenchange");
assert.equal(container.parentNode, player);
window.emit("resize");
window.emit("scroll");
host.refreshPlayer();
flush();
assert.equal(container.style.right, "12px");
assert.equal(container.style.bottom, "62px");
const input = new Element("input");
assert.equal(document.emit("keydown", { key: "Escape", target: input }).prevented, undefined);
assert.equal(container.style.display, "block");
assert.equal(document.emit("keydown", { key: "Escape" }).prevented, true);
assert.equal(container.style.display, "none");
assert.equal(player.classList.contains("ytt-settings-panel-open"), false);
assert(button.focused.preventScroll);
assert.equal(media.count(), 0);
assert(observers.every((observer) => observer.nodes.size === 0));
assert.equal(pending.size, 0);
assert.equal(window.count() + document.count(), baseListeners);
host.toggle();
window.emit("pointerdown", { target: button });
assert.equal(container.style.display, "block");
const surface = new Element("div");
surface.player = player;
window.emit("pointerdown", { target: surface });
assert.equal(container.style.display, "block");
const click = window.emit("click", { target: surface, detail: 1 });
assert(click.prevented && click.stopped);
assert.equal(container.style.display, "none");
host.setOpen(true);
window.emit("pointerdown", { target: document.body });
assert.equal(container.style.display, "none");
host.setOpen(true);
reportRoot(frame);
assert.equal(player.classList.contains("ytt-settings-panel-open"), true);
const rebuiltPlayer = new Element("div");
rebuiltPlayer.querySelector = () => null;
activePlayer = rebuiltPlayer;
host.refreshPlayer();
assert.equal(player.classList.contains("ytt-settings-panel-open"), false);
assert.equal(rebuiltPlayer.classList.contains("ytt-settings-panel-open"), true);
window.emit("pagehide");
assert.equal(container.style.display, "none");
assert.equal(rebuiltPlayer.classList.contains("ytt-settings-panel-open"), false);
activePlayer = player;
host.refreshPlayer();
assert.equal(player.classList.contains("ytt-settings-panel-open"), false);
host.setOpen(true);
reportRoot(frame);
message(frame, { type: "CLOSE" }, "chrome-extension://fixture", {});
assert.equal(container.style.display, "block");
host.destroy();
assert.deepEqual(visibility.at(-1), [false, "none"]);
assert.equal(window.count() + document.count(), 0);
assert.equal(container.parentNode, null);
assert.equal(frame.count(), 0);
assert.equal(pending.size, 0);
assert.equal(media.count(), 0);
assert(observers.every((observer) => observer.nodes.size === 0));
host.start();
document.emit("yst-toggle-settings-panel");
const replacement = frames[1];
replacement.emit("load");
reportRoot(replacement);
message(frame, { type: "CLOSE", layoutSession: sessionFor(replacement) });
message(replacement, { type: "CLOSE", layoutSession: reopenedSession });
assert.equal(replacement.parentNode.style.display, "block");
message(replacement, { type: "CLOSE", layoutSession: sessionFor(replacement) });
assert.equal(replacement.parentNode.style.display, "none");
assert.equal(timers.size, 0);

// Native settings -> YTT switch: 70ms visual reveal gap after native finishes hiding.
let nativeVisible = true;
let nativeExpanded = "true";
let nativeClicks = 0;
const nativeGear = new Element("button");
nativeGear.getAttribute = (name) => (name === "aria-expanded" ? nativeExpanded : null);
nativeGear.click = () => {
  nativeClicks++;
  nativeExpanded = "false";
};
nativeGear.closest = (selector) =>
  selector === "#movie_player .ytp-settings-button" ? nativeGear : null;
const switchingNativeMenu = {
  style: { width: "360px" },
  querySelector: () => null,
  checkVisibility: () => nativeVisible,
  getBoundingClientRect: () => ({ width: 360, height: 416 })
};
player.querySelector = (selector) =>
  ({
    ".ytp-chrome-bottom": controls,
    ".ytp-settings-menu": switchingNativeMenu,
    ".ytp-settings-button": nativeGear
  })[selector];

// 1. Warm switch from native -> YTT: background size prepared, hidden & inert until native hides + 70ms.
host.setOpen(true);
assert.equal(nativeClicks, 1);
assert.equal(replacement.parentNode.style.visibility, "hidden");
assert.equal(replacement.parentNode.inert, true);
reportRoot(replacement);
assert.equal(replacement.parentNode.style.height, "412px");
assert.equal(replacement.parentNode.style.visibility, "hidden");
assert.equal(replacement.parentNode.inert, true);
assert.equal(timers.size, 0);
nativeVisible = false;
flush();
assert.equal(replacement.parentNode.style.visibility, "hidden");
assert.equal(replacement.parentNode.inert, true);
assert.equal(player.classList.contains("ytt-settings-panel-open"), false);
assert.equal(timers.size, 1);
assert.equal([...timers.values()][0].delay, 70);
// Resize during the 70ms gap must not duplicate or reset the pending timer.
window.emit("resize");
flush();
assert.equal(timers.size, 1);
assert.equal(replacement.parentNode.style.visibility, "hidden");
assert.deepEqual(flushTimers(), [70]);
assert.equal(replacement.parentNode.style.visibility, "visible");
assert.equal(replacement.parentNode.inert, false);
assert.equal(player.classList.contains("ytt-settings-panel-open"), true);

// 2. Standalone open when native is closed: immediate reveal with zero 70ms timer.
host.setOpen(false);
host.setOpen(true);
reportRoot(replacement);
assert.equal(timers.size, 0);
assert.equal(replacement.parentNode.style.visibility, "visible");
assert.equal(replacement.parentNode.inert, false);

// 3. Cancel during 70ms wait via Escape, native click, pagehide, or toggle close.
host.setOpen(false);
nativeVisible = true;
nativeExpanded = "true";
host.setOpen(true);
reportRoot(replacement);
nativeVisible = false;
flush();
assert.equal(timers.size, 1);
const staleCallback = [...timers.values()][0].callback;
document.emit("keydown", { key: "Escape" });
assert.equal(timers.size, 0);
assert.equal(replacement.parentNode.style.display, "none");
// Stale callback must never reopen or reveal the panel.
staleCallback();
assert.equal(replacement.parentNode.style.display, "none");
assert.equal(replacement.parentNode.style.visibility, "hidden");

// 4. Rapid alternate: switch from native -> cancel during 70ms wait via native gear click -> stays closed.
nativeVisible = true;
nativeExpanded = "true";
host.setOpen(true);
reportRoot(replacement);
nativeVisible = false;
flush();
assert.equal(timers.size, 1);
window.emit("click", { target: nativeGear });
assert.equal(timers.size, 0);
assert.equal(replacement.parentNode.style.display, "none");

// 5. Cold-start switch from native -> YTT preserves 70ms reveal delay across iframe load.
host.destroy();
host.start();
nativeVisible = true;
nativeExpanded = "true";
host.setOpen(true);
const coldFrame = frames[2];
coldFrame.emit("load");
reportRoot(coldFrame);
nativeVisible = false;
flush();
assert.equal(coldFrame.parentNode.style.visibility, "hidden");
assert.equal(coldFrame.parentNode.inert, true);
assert.equal(timers.size, 1);
assert.equal([...timers.values()][0].delay, 70);
assert.deepEqual(flushTimers(), [70]);
assert.equal(coldFrame.parentNode.style.visibility, "visible");
assert.equal(coldFrame.parentNode.inert, false);

// 5b. Scrolling partially out of viewport keeps fixed relative position and height;
// scrolling completely out of viewport closes panel and scrolling back does not reopen it.
player.getBoundingClientRect = () => ({ left: 100, top: 50, right: 900, bottom: 650 });
host.setOpen(false);
host.setOpen(true);
reportRoot(coldFrame);
assert.equal(coldFrame.parentNode.parentNode, player);
assert.equal(coldFrame.parentNode.style.position, "absolute");
assert.equal(coldFrame.parentNode.style.display, "block");
assert.equal(coldFrame.parentNode.style.visibility, "visible");
assert.equal(coldFrame.parentNode.style.right, "12px");
assert.equal(coldFrame.parentNode.style.bottom, "62px");
assert.equal(coldFrame.parentNode.style.height, "412px");
assert.equal(player.classList.contains("ytt-settings-panel-open"), true);
// Partially scrolled out (even with only 68px of player remaining in viewport, below old 125px threshold)
player.getBoundingClientRect = () => ({ left: 100, top: -532, right: 900, bottom: 68 });
window.emit("scroll");
flush();
assert.equal(coldFrame.parentNode.style.display, "block");
assert.equal(coldFrame.parentNode.style.visibility, "visible");
assert.equal(coldFrame.parentNode.style.right, "12px");
assert.equal(coldFrame.parentNode.style.bottom, "62px");
assert.equal(coldFrame.parentNode.style.height, "412px");
// Completely scrolled out of viewport -> auto-closes
player.getBoundingClientRect = () => ({ left: 100, top: -700, right: 900, bottom: -100 });
window.emit("scroll");
flush();
assert.equal(coldFrame.parentNode.style.display, "none");
assert.equal(coldFrame.parentNode.style.visibility, "hidden");
assert.equal(coldFrame.parentNode.inert, true);
assert.equal(player.classList.contains("ytt-settings-panel-open"), false);
// Scrolling back into viewport does not auto-reopen
player.getBoundingClientRect = () => ({ left: 100, top: 50, right: 900, bottom: 650 });
window.emit("scroll");
flush();
assert.equal(coldFrame.parentNode.style.display, "none");
assert.equal(coldFrame.parentNode.style.visibility, "hidden");
// Fullscreen on #movie_player keeps panel mounted inside #movie_player
document.fullscreenElement = player;
host.setOpen(true);
reportRoot(coldFrame);
assert.equal(coldFrame.parentNode.parentNode, player);
assert.equal(coldFrame.parentNode.style.position, "absolute");
document.fullscreenElement = null;
player.getBoundingClientRect = Element.prototype.getBoundingClientRect;

// 6. Destroy during 70ms wait cancels timer cleanly.
host.setOpen(false);
nativeVisible = true;
nativeExpanded = "true";
host.setOpen(true);
reportRoot(coldFrame);
nativeVisible = false;
flush();
assert.equal(timers.size, 1);
host.destroy();
assert.equal(timers.size, 0);
assert.equal(pending.size, 0);
assert.equal(window.count() + document.count(), 0);
const manifest = JSON.parse(fs.readFileSync(__dirname + "/../manifest.json", "utf8"));
const scripts = manifest.content_scripts.find((entry) => entry.world === "ISOLATED").js;
assert(
  scripts.indexOf("src/content/player-panel-host.js") < scripts.indexOf("src/content/content.js")
);
console.log(
  "Player panel host tests passed (lifecycle, messages, layout, theme, focus and dismissal)"
);
