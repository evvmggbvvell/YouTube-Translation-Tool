"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { createHash } = require("node:crypto");

class Events {
  constructor() {
    this.listeners = new Map();
    this.captureListeners = new Map();
  }
  addEventListener(type, listener, capture = false) {
    const map = capture ? this.captureListeners : this.listeners;
    if (!map.has(type)) {
      map.set(type, new Set());
    }
    map.get(type).add(listener);
  }
  removeEventListener(type, listener, capture = false) {
    const map = capture ? this.captureListeners : this.listeners;
    map.get(type)?.delete(listener);
  }
  emit(type, data = {}) {
    const event = {
      type,
      target: this,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      },
      stopImmediatePropagation() {
        this.immediatePropagationStopped = true;
      },
      ...data
    };
    for (const map of [this.captureListeners, this.listeners]) {
      for (const listener of [...(map.get(type) || [])]) {
        if (event.immediatePropagationStopped) {
          return;
        }
        listener(event);
      }
    }
  }
  count(type) {
    return type
      ? this.listeners.get(type)?.size || 0
      : [...this.listeners.values()].reduce((n, set) => n + set.size, 0);
  }
}
class Element extends Events {
  constructor(tag = "div") {
    super();
    this.tagName = tag.toUpperCase();
    this.nodeType = 1;
    this.children = [];
    this.attributes = new Map();
    this.classes = new Set();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (...names) => names.forEach((name) => this.classes.delete(name)),
      contains: (name) => this.classes.has(name)
    };
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
      removeProperty(name) {
        delete this[name];
      }
    };
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  replaceChildren(...nodes) {
    for (const child of [...this.children]) {
      child.remove();
    }
    for (const node of nodes) {
      this.appendChild(node);
    }
  }
  get isConnected() {
    return this.tagName === "BODY" || this.parentElement?.isConnected === true;
  }
  contains(node) {
    return this === node || this.children.some((child) => child.contains(node));
  }
  checkVisibility() {
    return this.isConnected && this.style.display !== "none" && this.style.visibility !== "hidden";
  }
  getBoundingClientRect() {
    const width = this.offsetWidth ?? (this.id === "ytt-subtitle-overlay" ? 160 : 0);
    const height = this.offsetHeight ?? (this.id === "ytt-subtitle-overlay" ? 32 : 0);
    return { left: 0, top: 0, right: width, bottom: height, width, height };
  }
  appendChild(child) {
    child.remove();
    this.children.push(child);
    child.parentElement = this;
  }
  insertBefore(child, next) {
    child.remove();
    const index = this.children.indexOf(next);
    this.children.splice(index < 0 ? this.children.length : index, 0, child);
    child.parentElement = this;
  }
  get nextSibling() {
    return this.parentElement?.children[this.parentElement.children.indexOf(this) + 1];
  }
  get previousElementSibling() {
    return this.parentElement?.children[this.parentElement.children.indexOf(this) - 1];
  }
  remove() {
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter((node) => node !== this);
    }
    this.parentElement = null;
  }
  querySelectorAll(selector) {
    const matches = (node) =>
      selector.startsWith("#")
        ? node.id === selector.slice(1)
        : selector.startsWith(".")
          ? node.className === selector.slice(1)
          : node.tagName.toLowerCase() === selector;
    return this.children.flatMap((node) => [
      ...(matches(node) ? [node] : []),
      ...node.querySelectorAll(selector)
    ]);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}
const flush = async () => {
  // 排空实际 async 调用链，虚拟时钟不依赖宿主机睡眠。
  for (let i = 0; i < 60; i++) {
    await Promise.resolve();
  }
};
function environment() {
  let now = 10000;
  let sequence = 0;
  const timers = new Map();
  const frames = new Map();
  function timer(callback, delay, interval) {
    const id = ++sequence;
    timers.set(id, { callback, at: now + Math.max(1, delay || 0), interval });
    return id;
  }
  async function advance(ms) {
    await flush();
    const end = now + ms;
    let iterations = 0;
    while (true) {
      const next = [...timers]
        .filter(([, value]) => value.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) {
        break;
      }
      assert(++iterations < 10000, "virtual timer loop");
      const [id, value] = next;
      now = value.at;
      timers.delete(id);
      if (value.interval) {
        timers.set(id, { ...value, at: now + value.interval });
      }
      value.callback();
      await flush();
    }
    now = end;
    await flush();
  }
  const document = new Events();
  document.body = new Element("body");
  document.documentElement = new Element("html");
  document.createElement = (tag) => new Element(tag);
  document.createElementNS = (_, tag) => new Element(tag);
  document.querySelectorAll = (selector) => document.body.querySelectorAll(selector);
  document.querySelector = (selector) => document.body.querySelector(selector);
  document.getElementById = (id) => document.querySelector("#" + id);
  const window = new Events();
  const location = {
    href: "https://www.youtube.com/watch?v=video01",
    pathname: "/watch",
    origin: "https://www.youtube.com"
  };
  const sent = [];
  const messages = [];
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
    unobserve(node) {
      this.nodes.delete(node);
    }
    disconnect() {
      this.nodes.clear();
    }
  }
  const env = { document, window, location, sent, timers, frames, observers, advance, flush };
  const context = vm.createContext({
    document,
    window,
    location,
    URL,
    AbortController,
    console,
    TextEncoder,
    queueMicrotask,
    navigator: { onLine: true },
    crypto: {
      randomUUID: () => "session-" + ++sequence,
      subtle: {
        digest: async (_, bytes) =>
          Uint8Array.from(createHash("sha256").update(bytes).digest()).buffer
      }
    },
    Date: class extends Date {
      static now() {
        return now;
      }
    },
    performance: { now: () => now },
    getComputedStyle: (node) => node.style,
    setTimeout: (fn, ms) => timer(fn, ms, 0),
    setInterval: (fn, ms) => timer(fn, ms, ms),
    clearTimeout: (id) => timers.delete(id),
    clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => {
      frames.set(++sequence, fn);
      return sequence;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    ResizeObserver: Observer,
    MutationObserver: Observer,
    chrome: {
      runtime: {
        id: "fixture",
        getURL: (path) => "chrome-extension://fixture/" + path,
        onMessage: { addListener: (fn) => messages.push(fn) },
        sendMessage: async (message) => {
          sent.push(message);
          return env.respond ? env.respond(message) : { ok: true };
        }
      }
    }
  });
  env.context = context;
  env.load = (file) =>
    vm.runInContext(fs.readFileSync(__dirname + "/../../" + file, "utf8"), context, {
      filename: file
    });
  for (const file of ["constants", "messages", "utils", "logger", "subtitle-appearance"]) {
    env.load("src/shared/" + file + ".js");
  }
  env.YTT = context.YTT;
  env.message = (type, fields = {}) =>
    new Promise((resolve) => {
      for (const listener of messages) {
        listener({ type, ...fields }, { id: "fixture" }, resolve);
      }
    });
  env.paint = () => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((fn) => fn(now));
  };
  env.player = (cc = true) => {
    const player = new Element();
    player.id = "movie_player";
    const video = new Element("video");
    video.currentTime = 0;
    video.paused = false;
    for (const element of [player, video]) {
      Object.assign(element, {
        clientWidth: 800,
        clientHeight: 450,
        offsetWidth: 800,
        offsetHeight: 450,
        clientLeft: 0,
        clientTop: 0
      });
    }
    const controls = new Element();
    const button = new Element("button");
    button.className = "ytp-subtitles-button";
    button.setAttribute("aria-pressed", String(cc));
    controls.appendChild(button);
    player.appendChild(video);
    player.appendChild(controls);
    return { player, video, button };
  };
  env.navigate = (id, type = "yt-navigate-finish") => {
    location.pathname = id ? "/watch" : "/";
    location.href = location.origin + (id ? "/watch?v=" + id : "/");
    window.emit(type);
  };
  return env;
}
function captionResult(track = "manual", videoId = "video01") {
  const selectedTrack = {
    videoId,
    baseUrl: "https://www.youtube.com/api/timedtext?v=" + videoId + "&lang=en",
    languageCode: "en",
    name: "English",
    vssId: track === "auto" ? "a.en" : ".en",
    kind: track === "auto" ? "asr" : "",
    isAutoGenerated: track === "auto",
    trackKey: track
  };
  return {
    ok: true,
    selectedTrack,
    format: "json3",
    captionData: {
      videoId,
      sourceLanguage: "en",
      trackKey: track,
      cues: [0, 120000].map((startMs, index) => ({
        id: "cue-" + String(index + 1).padStart(6, "0"),
        startMs,
        endMs: startMs + 1000,
        durationMs: 1000,
        text: "source " + index,
        sourceIndex: index
      }))
    }
  };
}
module.exports = { environment, captionResult, flush };
