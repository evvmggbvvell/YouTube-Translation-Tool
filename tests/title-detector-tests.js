"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

const PROBLEM_URL =
  "https://www.youtube.com/watch?v=euE5fl6dd0M&list=RDeuE5fl6dd0M&start_radio=1&pp=oAcB";
const PROBLEM_TITLE =
  "백화점 한복판에 펼쳐지는 엔믹스의 역대급 플래시몹 [플래시온 : 엔믹스 EP.2] | JAYKEEOUT";

function parseSelector(selector) {
  return selector
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function matchSimple(node, simple) {
  if (!node || node.nodeType !== 1) {
    return false;
  }
  const notMatch = simple.match(/:not\(\[([^\]]+)\]\)/);
  if (notMatch) {
    const attr = notMatch[1];
    if (node.hasAttribute(attr)) {
      return false;
    }
    simple = simple.replace(notMatch[0], "");
  }
  const attrRegex = /\[([^\]=*^$]+)(?:([*^$]?=)(['"]?)([^'"\]]+)\3)?\]/g;
  let m;
  while ((m = attrRegex.exec(simple))) {
    const [, name, op, , value] = m;
    if (!node.hasAttribute(name)) {
      return false;
    }
    if (value !== undefined) {
      const actual = node.getAttribute(name);
      if (op === "*=") {
        if (!actual.includes(value)) {
          return false;
        }
      } else if (op === "^=") {
        if (!actual.startsWith(value)) {
          return false;
        }
      } else if (op === "$=") {
        if (!actual.endsWith(value)) {
          return false;
        }
      } else if (actual !== value) {
        return false;
      }
    }
  }
  const base = simple.replace(attrRegex, "");
  const tokens = base.match(/[#.][^#.]+|[^#.]+/g) || [];
  for (const token of tokens) {
    if (token.startsWith("#")) {
      if (node.id !== token.slice(1)) {
        return false;
      }
    } else if (token.startsWith(".")) {
      if (!node.classList.contains(token.slice(1))) {
        return false;
      }
    } else if (node.tagName.toLowerCase() !== token.toLowerCase()) {
      return false;
    }
  }
  return true;
}

function matchesSelector(node, selector) {
  return parseSelector(selector).some((chain) => {
    const parts = chain
      .replace(/\s*>\s*/g, " > ")
      .split(/\s+/)
      .filter(Boolean);
    function walk(current, index) {
      if (index < 0) {
        return true;
      }
      if (parts[index] === ">") {
        return current && walk(current.parentElement, index - 1);
      }
      if (!matchSimple(current, parts[index])) {
        return false;
      }
      if (index === 0) {
        return true;
      }
      if (parts[index - 1] === ">") {
        return walk(current.parentElement, index - 2);
      }
      for (let anc = current.parentElement; anc; anc = anc.parentElement) {
        if (walk(anc, index - 1)) {
          return true;
        }
      }
      return false;
    }
    return walk(node, parts.length - 1);
  });
}

class FakeText {
  constructor(data) {
    this.nodeType = 3;
    this.data = data;
    this.parentElement = null;
  }
}

class FakeElement {
  constructor(tag, attrs = {}, children = []) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.classes = new Set();
    this.children = [];
    this.parentElement = null;
    this.isConnected = true;
    this.style = {
      setProperty() {},
      removeProperty() {},
      getPropertyValue() {
        return "";
      }
    };
    this.classList = {
      add: (...names) => names.forEach((n) => this.classes.add(n)),
      remove: (...names) => names.forEach((n) => this.classes.delete(n)),
      contains: (name) => this.classes.has(name)
    };
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") {
        String(v)
          .split(/\s+/)
          .filter(Boolean)
          .forEach((c) => this.classes.add(c));
      } else {
        this.attrs.set(k, String(v));
      }
    }
    for (const child of children) {
      this.append(child);
    }
  }
  get id() {
    return this.attrs.get("id") || "";
  }
  get className() {
    return [...this.classes].join(" ");
  }
  set className(val) {
    this.classes = new Set(String(val).split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this.children.map((c) => (c.nodeType === 3 ? c.data : c.textContent)).join("");
  }
  set textContent(val) {
    this.children = [];
    if (val) {
      this.append(new FakeText(String(val)));
    }
  }
  get nextElementSibling() {
    if (!this.parentElement) {
      return null;
    }
    const siblings = this.parentElement.children.filter((c) => c.nodeType === 1);
    const idx = siblings.indexOf(this);
    return idx >= 0 ? siblings[idx + 1] || null : null;
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }
  append(...nodes) {
    for (const node of nodes) {
      const child = typeof node === "string" ? new FakeText(node) : node;
      child.parentElement = this;
      this.children.push(child);
    }
  }
  after(node) {
    if (!this.parentElement) {
      return;
    }
    const idx = this.parentElement.children.indexOf(this);
    if (idx >= 0) {
      node.parentElement = this.parentElement;
      this.parentElement.children.splice(idx + 1, 0, node);
    }
  }
  remove() {
    if (!this.parentElement) {
      return;
    }
    const idx = this.parentElement.children.indexOf(this);
    if (idx >= 0) {
      this.parentElement.children.splice(idx, 1);
    }
    this.parentElement = null;
    this.isConnected = false;
  }
  contains(node) {
    for (let cur = node; cur; cur = cur.parentElement) {
      if (cur === this) {
        return true;
      }
    }
    return false;
  }
  matches(selector) {
    return matchesSelector(this, selector);
  }
  closest(selector) {
    for (let cur = this; cur; cur = cur.parentElement) {
      if (cur.nodeType === 1 && cur.matches(selector)) {
        return cur;
      }
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (child.nodeType === 1) {
          if (child.matches(selector)) {
            out.push(child);
          }
          visit(child);
        }
      }
    };
    visit(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  checkVisibility() {
    return !this.closest("[hidden], [aria-hidden='true']");
  }
  getBoundingClientRect() {
    return { left: 10, top: 10, right: 300, bottom: 40 };
  }
  addEventListener() {}
}

function el(tag, attrs, ...children) {
  return new FakeElement(tag, attrs, children);
}

function createHarness(pageUrl, rootTree, onTranslateRequest) {
  const docEl = el("html", {}, el("body", {}, rootTree));
  const windowListeners = new Map();
  const docListeners = new Map();
  const rafQueue = [];
  const sandbox = {
    console,
    URL,
    Map,
    Set,
    WeakMap,
    Array,
    Object,
    Number,
    Boolean,
    String,
    JSON,
    Promise,
    Date,
    CustomEvent: class {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    Node: { ELEMENT_NODE: 1 },
    NodeFilter: { SHOW_TEXT: 4 },
    location: { href: pageUrl },
    navigator: { onLine: true },
    requestAnimationFrame: (cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    __flushFrames: async () => {
      while (rafQueue.length) {
        const cb = rafQueue.shift();
        cb();
        await Promise.resolve();
        await Promise.resolve();
      }
    },
    MutationObserver: class {
      constructor(cb) {
        this._cb = cb;
        sandbox.__observers.push(cb);
      }
      observe() {}
      disconnect() {}
    },
    __observers: [],
    __notifyMutation: (mutations) => {
      for (const cb of sandbox.__observers) {
        cb(mutations);
      }
    },
    getComputedStyle: () => ({
      display: "block",
      overflowX: "visible",
      overflowY: "visible",
      webkitLineClamp: "",
      getPropertyValue: () => ""
    }),
    window: {
      addEventListener(type, fn) {
        if (!windowListeners.has(type)) {
          windowListeners.set(type, []);
        }
        windowListeners.get(type).push(fn);
      },
      dispatchEvent(event) {
        for (const fn of windowListeners.get(event.type) || []) {
          fn(event);
        }
      }
    },
    document: {
      fullscreenElement: null,
      documentElement: docEl,
      body: docEl.children[0],
      addEventListener(type, fn) {
        if (!docListeners.has(type)) {
          docListeners.set(type, []);
        }
        docListeners.get(type).push(fn);
      },
      dispatchEvent(event) {
        for (const fn of docListeners.get(event.type) || []) {
          fn(event);
        }
      },
      createElement: (tag) => new FakeElement(tag),
      querySelectorAll: (sel) => docEl.querySelectorAll(sel),
      querySelector: (sel) => docEl.querySelector(sel),
      createTreeWalker(root) {
        const texts = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (c.nodeType === 3) {
              texts.push(c);
            } else {
              walk(c);
            }
          }
        };
        walk(root);
        let idx = -1;
        return {
          get currentNode() {
            return texts[idx] || null;
          },
          nextNode() {
            idx++;
            return idx < texts.length ? texts[idx] : null;
          }
        };
      },
      createRange() {
        return {
          selectNodeContents() {},
          getClientRects: () => [{ left: 10, top: 10, right: 200, bottom: 30 }]
        };
      }
    },
    chrome: {
      runtime: {
        id: "ext-test",
        onMessage: { addListener() {} },
        async sendMessage(msg) {
          if (msg.type === "GET_VIDEO_TITLE_SETTINGS") {
            return {
              ok: true,
              modelId: sandbox.YTT.Constants.DEEPSEEK_MODEL_ID,
              targetLanguage: "zh-CN",
              count: 20,
              cacheTitles: true,
              translateMain: true,
              translateSidebar: true
            };
          }
          if (msg.type === "LOOKUP_VIDEO_TITLES") {
            return { ok: true, data: { translations: [] } };
          }
          if (msg.type === "TRANSLATE_VIDEO_TITLES" && onTranslateRequest) {
            return onTranslateRequest(msg);
          }
          return { ok: false };
        }
      }
    }
  };
  sandbox.document.documentElement.clientWidth = 1280;
  sandbox.document.documentElement.clientHeight = 800;
  sandbox.URLSearchParams = URLSearchParams;
  sandbox.globalThis = sandbox;

  for (const file of [
    "src/shared/constants.js",
    "src/shared/messages.js",
    "src/shared/utils.js",
    "src/content/title-detector.js",
    "src/content/video-title-translation.js"
  ]) {
    vm.runInNewContext(fs.readFileSync(`${__dirname}/../${file}`, "utf8"), sandbox, {
      filename: file
    });
  }
  return sandbox;
}

function lockupCard(href, title, extraChildren = []) {
  return el(
    "yt-lockup-view-model",
    {},
    ...extraChildren,
    el(
      "yt-lockup-metadata-view-model",
      {},
      el("h3", {}, el("a", { class: "ytLockupMetadataViewModelTitle", href }, title))
    )
  );
}

test("home feed detects normal videos with list/start_radio, protects Mix and playlists, rejects invalid cards, and translates without duplicates", async () => {
  const homeTree = el(
    "ytd-browse",
    { "page-subtype": "home" },
    el(
      "ytd-rich-grid-renderer",
      {},
      // 1. 普通视频链接
      el("ytd-rich-item-renderer", {}, lockupCard("/watch?v=normal00001", "Normal Video")),
      // 2. 普通视频附带 list 参数
      el(
        "ytd-rich-item-renderer",
        {},
        lockupCard("/watch?v=listvid0001&list=PLnormal123", "Video With List")
      ),
      // 3. 普通视频附带 start_radio=1
      el(
        "ytd-rich-item-renderer",
        {},
        lockupCard("/watch?v=radiovid001&start_radio=1", "Video With Start Radio")
      ),
      // 4. 用户提供的完整问题链接
      el("ytd-rich-item-renderer", {}, lockupCard(PROBLEM_URL, PROBLEM_TITLE)),
      // 5a. 现代真正 Mix 播放列表卡片（含集合缩略图）
      el(
        "ytd-rich-item-renderer",
        {},
        lockupCard("/watch?v=mixseed0001&list=RDmixseed0001&start_radio=1", "Mix - K-Pop Hits", [
          el("yt-collection-thumbnail-view-model", {})
        ])
      ),
      // 5b. 旧版真正电台卡片
      el(
        "ytd-radio-renderer",
        {},
        el(
          "a",
          {
            id: "video-title",
            href: "/watch?v=oldmix00001&list=RDoldmix00001&start_radio=1"
          },
          "Legacy Mix Radio"
        )
      ),
      // 6. 普通播放列表卡片
      el(
        "ytd-playlist-renderer",
        {},
        el("a", { id: "playlist-title", href: "/playlist?list=PLregular123" }, "Regular Playlist")
      ),
      // 8. 广告、Shorts、无效 ID、重复 v 参数、非 YouTube 域名
      el("ytd-ad-slot-renderer", {}, lockupCard("/watch?v=advideo0001", "Ad Video")),
      el(
        "ytd-rich-shelf-renderer",
        { "is-shorts": "" },
        lockupCard("/watch?v=shortvid001", "Shorts Video")
      ),
      el("ytd-rich-item-renderer", {}, lockupCard("/watch?v=badid", "Invalid ID Video")),
      el(
        "ytd-rich-item-renderer",
        {},
        lockupCard("/watch?v=dupvideo001&v=dupvideo002", "Duplicate V Param")
      ),
      el(
        "ytd-rich-item-renderer",
        {},
        lockupCard("https://example.com/watch?v=extdomain01", "External Domain")
      )
    )
  );

  const submittedBatches = [];
  const sandbox = createHarness("https://www.youtube.com/", homeTree, async (msg) => {
    submittedBatches.push(
      Array.from(msg.itemsToTranslate, ({ id, text, videoId, playlistId }) => ({
        id,
        text,
        videoId,
        playlistId
      }))
    );
    return {
      ok: true,
      data: {
        translations: msg.itemsToTranslate.map(({ id, text }) => ({
          id,
          translatedText: "译文：" + text
        }))
      },
      cachedIds: []
    };
  });

  const detected = sandbox.YTT.TitleDetector.detect();
  const byTitle = new Map(detected.map((r) => [r.originalText, r]));

  // 同一卡片不产生重复任务
  assert.equal(new Set(detected.map((r) => r.owner)).size, detected.length);
  assert.equal(detected.length, 7);

  // 1-4: 普通视频均被识别为 card + videoId
  assert.equal(byTitle.get("Normal Video")?.titleType, "card");
  assert.equal(byTitle.get("Normal Video")?.videoId, "normal00001");

  assert.equal(byTitle.get("Video With List")?.titleType, "card");
  assert.equal(byTitle.get("Video With List")?.videoId, "listvid0001");

  assert.equal(byTitle.get("Video With Start Radio")?.titleType, "card");
  assert.equal(byTitle.get("Video With Start Radio")?.videoId, "radiovid001");

  assert.equal(byTitle.get(PROBLEM_TITLE)?.titleType, "card");
  assert.equal(byTitle.get(PROBLEM_TITLE)?.videoId, "euE5fl6dd0M");
  assert.equal(byTitle.get(PROBLEM_TITLE)?.playlistId, undefined);

  // 5-6: Mix 与普通播放列表保持 playlist-name + playlistId，不误当作视频
  assert.equal(byTitle.get("Mix - K-Pop Hits")?.titleType, "playlist-name");
  assert.equal(byTitle.get("Mix - K-Pop Hits")?.playlistId, "RDmixseed0001");
  assert.equal(byTitle.get("Mix - K-Pop Hits")?.videoId, undefined);

  assert.equal(byTitle.get("Legacy Mix Radio")?.titleType, "playlist-name");
  assert.equal(byTitle.get("Legacy Mix Radio")?.playlistId, "RDoldmix00001");
  assert.equal(byTitle.get("Legacy Mix Radio")?.videoId, undefined);

  assert.equal(byTitle.get("Regular Playlist")?.titleType, "playlist-name");
  assert.equal(byTitle.get("Regular Playlist")?.playlistId, "PLregular123");

  // 8: 广告、Shorts、无效 ID、重复 v 参数、非 YouTube 域名全部排除
  for (const excluded of [
    "Ad Video",
    "Shorts Video",
    "Invalid ID Video",
    "Duplicate V Param",
    "External Domain"
  ]) {
    assert.equal(byTitle.has(excluded), false, `Should exclude: ${excluded}`);
  }

  // 9-10: 端到端翻译接线，完整问题标题提交给 Mock 引擎并挂载译文，不重复提交
  const summary = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(summary.detected, 7);
  assert.equal(summary.applied, 7);
  assert.equal(summary.failed, 0);
  const flatSubmitted = submittedBatches.flat();
  const problemSubmitted = flatSubmitted.filter((item) => item.videoId === "euE5fl6dd0M");
  assert.equal(problemSubmitted.length, 1);
  assert.equal(problemSubmitted[0].text, PROBLEM_TITLE);
  const mixSubmitted = flatSubmitted.filter((item) => item.playlistId === "RDmixseed0001");
  assert.equal(mixSubmitted.length, 1);
});

test("playlist page keeps matching playlist items and rejects wrong list ownership", () => {
  const playlistTree = el(
    "ytd-browse",
    { "page-subtype": "playlist", "playlist-id": "PLgood123" },
    el(
      "ytd-playlist-video-list-renderer",
      {},
      el(
        "ytd-playlist-video-renderer",
        {},
        el("a", { id: "video-title", href: "/watch?v=goodvid0001&list=PLgood123" }, "Good Item")
      ),
      el(
        "ytd-playlist-video-renderer",
        {},
        el("a", { id: "video-title", href: "/watch?v=wrongvid001&list=PLwrong999" }, "Wrong List")
      )
    )
  );
  const sandbox = createHarness("https://www.youtube.com/playlist?list=PLgood123", playlistTree);
  const detected = sandbox.YTT.TitleDetector.detect();
  assert.deepEqual(
    Array.from(detected, (r) => [r.originalText, r.videoId]),
    [["Good Item", "goodvid0001"]]
  );
});

test("search results detects normal/live/shelf videos, playlists, mixes and excludes ads/channels", async () => {
  const searchTree = el(
    "ytd-search",
    { "page-subtype": "search" },
    el(
      "ytd-two-column-search-results-renderer",
      {},
      el(
        "ytd-section-list-renderer",
        {},
        el(
          "ytd-item-section-renderer",
          {},
          el(
            "div",
            { id: "contents" },
            // 1. 顶部艺人聚合区（艺人名 h1 排除，内部横向 Mix 与 MV 保留）
            el(
              "yt-official-card-view-model",
              {},
              el(
                "yt-page-header-view-model",
                {},
                el("h1", {}, el("span", {}, "aespa"))
              ),
              el(
                "horizontal-shelf-view-model",
                {},
                el(
                  "yt-lockup-view-model",
                  {},
                  el(
                    "a",
                    {
                      class: "ytLockupViewModelContentImage",
                      href: "/watch?v=83C3TZ4Zm_o&list=RDEMTnJyQwichmgzz3NRIPueWQ&start_radio=1"
                    },
                    el("yt-collection-thumbnail-view-model", {})
                  ),
                  el(
                    "yt-lockup-metadata-view-model",
                    {},
                    el(
                      "h3",
                      {},
                      el(
                        "a",
                        {
                          class: "ytLockupMetadataViewModelTitle",
                          href: "/watch?v=83C3TZ4Zm_o&list=RDEMTnJyQwichmgzz3NRIPueWQ&start_radio=1"
                        },
                        "Mix - aespa"
                      )
                    )
                  )
                ),
                el(
                  "yt-lockup-view-model",
                  {},
                  el(
                    "yt-lockup-metadata-view-model",
                    {},
                    el(
                      "h3",
                      {},
                      el(
                        "a",
                        {
                          class: "ytLockupMetadataViewModelTitle",
                          href: "/watch?v=aespaMV0001&list=RDaespaMV0001&start_radio=1"
                        },
                        "aespa Whiplash MV"
                      )
                    )
                  )
                )
              )
            ),
            // 2. 顶部频道卡片（排除，留给频道名称模块）
            el(
              "yt-lockup-view-model",
              {},
              el(
                "yt-lockup-metadata-view-model",
                {},
                el(
                  "h3",
                  {},
                  el("a", { class: "ytLockupMetadataViewModelTitle", href: "/@aespa" }, "aespa Official")
                )
              )
            ),
            // 3. 顶部频道最新视频聚合列表
            el(
              "ytd-shelf-renderer",
              {},
              el("h2", {}, el("span", { id: "title" }, "Latest from aespa")),
              el(
                "ytd-vertical-list-renderer",
                {},
                el(
                  "div",
                  { id: "items" },
                  el(
                    "yt-lockup-view-model",
                    {},
                    el(
                      "yt-lockup-metadata-view-model",
                      {},
                      el(
                        "h3",
                        {},
                        el(
                          "a",
                          {
                            class: "ytLockupMetadataViewModelTitle",
                            href: "/watch?v=latestVid01"
                          },
                          "aespa Live Replay"
                        )
                      )
                    )
                  )
                )
              )
            ),
            // 4. 普通视频（新版 lockup 与旧版 video-renderer）
            el(
              "yt-lockup-view-model",
              {},
              el(
                "yt-lockup-metadata-view-model",
                {},
                el(
                  "h3",
                  {},
                  el(
                    "a",
                    { class: "ytLockupMetadataViewModelTitle", href: "/watch?v=searchVid01" },
                    "Lofi Girl 24/7 Live"
                  )
                )
              )
            ),
            el(
              "ytd-video-renderer",
              {},
              el(
                "h3",
                {},
                el("a", { id: "video-title", href: "/watch?v=legacyVid01" }, "Legacy Search Video")
              )
            ),
            // 5. 普通播放列表（新版 collection stack，含仅在底部带 /playlist?list= 的兜底场景）
            el(
              "yt-lockup-view-model",
              {},
              el("yt-collection-thumbnail-view-model", {}),
              el(
                "yt-lockup-metadata-view-model",
                {},
                el(
                  "h3",
                  {},
                  el(
                    "a",
                    { class: "ytLockupMetadataViewModelTitle", href: "/watch?v=podItem0001" },
                    "Lofi Study Playlist"
                  )
                ),
                el("a", { href: "/playlist?list=PLsearch12345" }, "View full playlist")
              )
            ),
            // 6. 新版与旧版搜索广告（必须全部排除）
            el(
              "ytd-search-pyv-renderer",
              {},
              el(
                "ytd-ad-slot-renderer",
                {},
                el(
                  "yt-lockup-view-model",
                  {},
                  el(
                    "yt-lockup-metadata-view-model",
                    {},
                    el(
                      "h3",
                      {},
                      el(
                        "a",
                        { class: "ytLockupMetadataViewModelTitle", href: "/watch?v=adVideo0001" },
                        "Sponsored Ad Video"
                      )
                    )
                  )
                )
              )
            ),
            el(
              "yt-lockup-view-model",
              {},
              el("ad-badge-view-model", {}),
              el(
                "yt-lockup-metadata-view-model",
                {},
                el(
                  "h3",
                  {},
                  el(
                    "a",
                    { class: "ytLockupMetadataViewModelTitle", href: "/watch?v=adVideo0002" },
                    "In-Feed Marked Ad"
                  )
                )
              )
            )
          )
        )
      )
    )
  );

  const sandbox = createHarness("https://www.youtube.com/results?search_query=aespa", searchTree);
  const detected = sandbox.YTT.TitleDetector.detect();
  const byTitle = new Map(detected.map((r) => [r.originalText, r]));

  assert.equal(detected.length, 6);
  assert.equal(byTitle.get("Mix - aespa")?.titleType, "playlist-name");
  assert.equal(byTitle.get("Mix - aespa")?.playlistId, "RDEMTnJyQwichmgzz3NRIPueWQ");
  assert.equal(byTitle.get("Mix - aespa")?.isMix, true);

  assert.equal(byTitle.get("aespa Whiplash MV")?.titleType, "card");
  assert.equal(byTitle.get("aespa Whiplash MV")?.videoId, "aespaMV0001");

  assert.equal(byTitle.get("aespa Live Replay")?.titleType, "card");
  assert.equal(byTitle.get("aespa Live Replay")?.videoId, "latestVid01");

  assert.equal(byTitle.get("Lofi Girl 24/7 Live")?.titleType, "card");
  assert.equal(byTitle.get("Lofi Girl 24/7 Live")?.videoId, "searchVid01");

  assert.equal(byTitle.get("Legacy Search Video")?.titleType, "card");
  assert.equal(byTitle.get("Legacy Search Video")?.videoId, "legacyVid01");

  assert.equal(byTitle.get("Lofi Study Playlist")?.titleType, "playlist-name");
  assert.equal(byTitle.get("Lofi Study Playlist")?.playlistId, "PLsearch12345");
  assert.equal(byTitle.get("Lofi Study Playlist")?.isMix, undefined);

  for (const excluded of [
    "aespa",
    "aespa Official",
    "Latest from aespa",
    "Sponsored Ad Video",
    "In-Feed Marked Ad"
  ]) {
    assert.equal(byTitle.has(excluded), false, `Should exclude: ${excluded}`);
  }
});

test("search results detects Shorts grids/shelves, prefers full title, skips unsafe truncation, and shares title quota", async () => {
  const searchTree = el(
    "ytd-search",
    { "page-subtype": "search" },
    el(
      "ytd-item-section-renderer",
      {},
      el(
        "div",
        { id: "contents" },
        // 普通视频
        el(
          "yt-lockup-view-model",
          {},
          el(
            "yt-lockup-metadata-view-model",
            {},
            el(
              "h3",
              {},
              el(
                "a",
                { class: "ytLockupMetadataViewModelTitle", href: "/watch?v=normalVid01" },
                "Normal Video Title"
              )
            )
          )
        ),
        // 新版 grid-shelf-view-model Shorts 网格（含完整标题、可恢复的截断标题、不可恢复的截断标题）
        el(
          "grid-shelf-view-model",
          {},
          el(
            "div",
            { class: "ytGridShelfViewModelGridShelfRow" },
            el(
              "ytm-shorts-lockup-view-model-v2",
              {},
              el(
                "ytm-shorts-lockup-view-model",
                {},
                el("a", {
                  class: "shortsLockupViewModelHostEndpoint reel-item-endpoint",
                  href: "/shorts/shortVid001",
                  "aria-hidden": "true"
                }),
                el(
                  "h3",
                  { class: "shortsLockupViewModelHostMetadataTitle" },
                  el(
                    "a",
                    {
                      class:
                        "shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint",
                      href: "/shorts/shortVid001",
                      title: "aespa Armageddon Dance Challenge #shorts"
                    },
                    el("span", {}, "aespa Armageddon Dance Challenge #shorts")
                  )
                )
              )
            ),
            // 字面截断但 title 属性包含可靠完整标题
            el(
              "ytm-shorts-lockup-view-model-v2",
              {},
              el(
                "ytm-shorts-lockup-view-model",
                {},
                el(
                  "h3",
                  { class: "shortsLockupViewModelHostMetadataTitle" },
                  el(
                    "a",
                    {
                      class:
                        "shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint",
                      href: "/shorts/shortVid002",
                      title: "Supernova Stage Practice Full Version"
                    },
                    el("span", {}, "Supernova Stage Practice...")
                  )
                )
              )
            ),
            // 字面截断且无完整 title 属性 -> 必须跳过，防污染缓存
            el(
              "ytm-shorts-lockup-view-model-v2",
              {},
              el(
                "ytm-shorts-lockup-view-model",
                {},
                el(
                  "h3",
                  { class: "shortsLockupViewModelHostMetadataTitle" },
                  el(
                    "a",
                    {
                      class:
                        "shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint",
                      href: "/shorts/shortVid003"
                    },
                    el("span", {}, "Truncated Without Full Title…")
                  )
                )
              )
            )
          )
        ),
        // 旧版 ytd-reel-shelf-renderer
        el(
          "ytd-reel-shelf-renderer",
          {},
          el(
            "ytd-reel-item-renderer",
            {},
            el(
              "a",
              { href: "/shorts/legacySh001" },
              el("span", { id: "video-title" }, "Legacy Reel Short")
            )
          )
        )
      )
    )
  );

  const submitted = [];
  const sandbox = createHarness(
    "https://www.youtube.com/results?search_query=aespa&sp=EgIYAQ%253D%253D",
    searchTree,
    (msg) => {
      submitted.push(...msg.itemsToTranslate);
      return {
        ok: true,
        data: {
          translations: msg.itemsToTranslate.map(({ id, text }) => ({
            id,
            translatedText: "译文：" + text
          }))
        },
        cachedIds: []
      };
    }
  );

  const detected = sandbox.YTT.TitleDetector.detect();
  const byId = new Map(detected.map((r) => [r.videoId, r]));

  assert.equal(detected.length, 4);
  assert.equal(byId.get("normalVid01")?.titleType, "card");
  assert.equal(byId.get("shortVid001")?.titleType, "shorts");
  assert.equal(byId.get("shortVid001")?.originalText, "aespa Armageddon Dance Challenge #shorts");
  assert.equal(byId.get("shortVid002")?.titleType, "shorts");
  assert.equal(byId.get("shortVid002")?.originalText, "Supernova Stage Practice Full Version");
  assert.equal(byId.get("shortVid002")?.displayText, "Supernova Stage Practice...");
  assert.equal(byId.has("shortVid003"), false);
  assert.equal(byId.get("legacySh001")?.titleType, "shorts");
  assert.equal(byId.get("legacySh001")?.originalText, "Legacy Reel Short");

  // 验证与普通视频共用标题翻译批次与额度
  const summary = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(summary.detected, 4);
  assert.equal(summary.applied, 4);
  assert.deepEqual(
    submitted.map((item) => item.videoId).sort(),
    ["legacySh001", "normalVid01", "shortVid001", "shortVid002"]
  );
  assert.equal(
    submitted.find((item) => item.videoId === "shortVid002")?.text,
    "Supernova Stage Practice Full Version"
  );
});

test("eligible browse routes detect Shorts cards, share batch quota, and exclude untrusted elements", async () => {
  function shortsLockup(id, title, { h3Title, linkTitle, text = title } = {}) {
    return el(
      "ytm-shorts-lockup-view-model-v2",
      {},
      el(
        "ytm-shorts-lockup-view-model",
        {},
        el(
          "a",
          {
            class: "shortsLockupViewModelHostEndpoint reel-item-endpoint",
            href: `/shorts/${id}`,
            "aria-hidden": "true"
          },
          el("span", {}, "Thumbnail Overlay Text")
        ),
        el(
          "div",
          { class: "shortsLockupViewModelHostOutsideMetadata" },
          el(
            "h3",
            {
              class: "shortsLockupViewModelHostMetadataTitle",
              ...(h3Title ? { title: h3Title } : {})
            },
            el(
              "a",
              {
                class:
                  "shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint",
                href: `/shorts/${id}`,
                ...(linkTitle ? { title: linkTitle } : {})
              },
              el("span", {}, text)
            )
          ),
          el("div", { class: "shortsLockupViewModelHostMetadataSubhead" }, el("span", {}, "1.2M views"))
        )
      )
    );
  }

  // 1. 首页 /：混排普通视频 + Shorts 横栏（v2 + h3[title] 截断恢复 + slim-media）+ 排除噪声与不可信链接
  const homeTree = el(
    "ytd-browse",
    { "page-subtype": "home" },
    el(
      "ytd-rich-grid-renderer",
      {},
      el("ytd-rich-item-renderer", {}, lockupCard("/watch?v=homeNorm001", "Home Normal Video")),
      el(
        "ytd-rich-section-renderer",
        {},
        el(
          "ytd-rich-shelf-renderer",
          { "is-shorts": "" },
          el("h2", {}, el("span", { id: "title" }, "Shorts")),
          el(
            "ytd-rich-item-renderer",
            {},
            shortsLockup("homeShrt001", "Home Modern Short")
          ),
          el(
            "ytd-rich-item-renderer",
            {},
            shortsLockup("homeShrt002", "Home Truncated...", {
              h3Title: "Home Truncated Full Title",
              text: "Home Truncated..."
            })
          ),
          el(
            "ytd-rich-item-renderer",
            {},
            el(
              "ytd-rich-grid-slim-media",
              {},
              el(
                "h3",
                {},
                el(
                  "a",
                  { id: "video-title-link", href: "/shorts/homeSlim001" },
                  el("span", { id: "video-title" }, "Home Slim Short")
                )
              )
            )
          ),
          // 不可信身份：过短 ID、外域链接、无 ID 的 /shorts/、广告
          el("ytd-rich-item-renderer", {}, shortsLockup("short", "Invalid Short ID")),
          el(
            "ytd-rich-item-renderer",
            {},
            el(
              "ytm-shorts-lockup-view-model-v2",
              {},
              el(
                "h3",
                { class: "shortsLockupViewModelHostMetadataTitle" },
                el(
                  "a",
                  {
                    class: "shortsLockupViewModelHostOutsideMetadataEndpoint",
                    href: "https://evil.example/shorts/evilShrt001"
                  },
                  "External Short"
                )
              )
            )
          ),
          el(
            "ytd-rich-item-renderer",
            {},
            el(
              "ytm-shorts-lockup-view-model-v2",
              {},
              el(
                "h3",
                { class: "shortsLockupViewModelHostMetadataTitle" },
                el(
                  "a",
                  {
                    class: "shortsLockupViewModelHostOutsideMetadataEndpoint",
                    href: "/shorts/"
                  },
                  "Shorts Root Link"
                )
              )
            )
          ),
          el(
            "ytd-ad-slot-renderer",
            {},
            shortsLockup("adShort0001", "Ad Short")
          )
        )
      )
    )
  );

  const homeSubmitted = [];
  const homeSandbox = createHarness("https://www.youtube.com/", homeTree, (msg) => {
    homeSubmitted.push(...msg.itemsToTranslate);
    return {
      ok: true,
      data: {
        translations: msg.itemsToTranslate.map(({ id, text }) => ({
          id,
          translatedText: "译文：" + text
        }))
      },
      cachedIds: []
    };
  });
  const homeDetected = homeSandbox.YTT.TitleDetector.detect();
  const homeById = new Map(homeDetected.map((r) => [r.videoId, r]));
  assert.equal(homeDetected.length, 4);
  assert.equal(homeById.get("homeNorm001")?.titleType, "card");
  assert.equal(homeById.get("homeShrt001")?.titleType, "shorts");
  assert.equal(homeById.get("homeShrt002")?.originalText, "Home Truncated Full Title");
  assert.equal(homeById.get("homeShrt002")?.displayText, "Home Truncated...");
  assert.equal(homeById.get("homeSlim001")?.titleType, "shorts");
  assert.equal(homeById.has("evilShrt001"), false);
  assert.equal(homeById.has("adShort0001"), false);

  const homeSummary = await homeSandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(homeSummary.detected, 4);
  assert.equal(homeSummary.applied, 4);
  assert.deepEqual(
    homeSubmitted.map((item) => item.videoId).sort(),
    ["homeNorm001", "homeShrt001", "homeShrt002", "homeSlim001"]
  );

  // 2. 我的页面 /feed/you：历史记录横向列表混排普通视频与 Shorts（v2 + grid-video-renderer + lockup）
  const youTree = el(
    "ytd-browse",
    { "page-subtype": "you" },
    el(
      "yt-horizontal-list-renderer",
      {},
      el(
        "div",
        { id: "items" },
        lockupCard("/watch?v=youNorm0001", "You Normal History"),
        shortsLockup("youShrt0001", "You Shelf Short"),
        lockupCard("/shorts/youLock0001", "You Lockup Short"),
        el(
          "ytd-grid-video-renderer",
          {},
          el("a", { id: "video-title", href: "/shorts/youGrid0001" }, "You Grid Short")
        ),
        el(
          "ytd-playlist-renderer",
          {},
          el("a", { id: "playlist-title", href: "/shorts/badPlay0001" }, "Playlist Not Short")
        )
      )
    )
  );
  const youSandbox = createHarness("https://www.youtube.com/feed/you", youTree);
  const youDetected = youSandbox.YTT.TitleDetector.detect();
  assert.deepEqual(
    Array.from(youDetected, (r) => [r.videoId, r.titleType]),
    [
      ["youNorm0001", "card"],
      ["youShrt0001", "shorts"],
      ["youLock0001", "shorts"],
      ["youGrid0001", "shorts"]
    ]
  );

  // /feed/playlists 同属 pageType: "library"，但不在本次范围内，不得识别 Shorts
  const playlistsSandbox = createHarness("https://www.youtube.com/feed/playlists", youTree);
  const playlistsDetected = playlistsSandbox.YTT.TitleDetector.detect();
  assert.deepEqual(
    Array.from(playlistsDetected, (r) => [r.videoId, r.titleType]),
    [["youNorm0001", "card"]]
  );

  // 3. 订阅页面 /feed/subscriptions：Shorts 区域 + 网格混排 + 旧版 reel-item-renderer
  const subsTree = el(
    "ytd-browse",
    { "page-subtype": "subscriptions" },
    el(
      "ytd-rich-grid-renderer",
      {},
      el("ytd-rich-item-renderer", {}, lockupCard("/watch?v=subNorm0001", "Sub Normal Video")),
      el(
        "ytd-rich-shelf-renderer",
        { "is-shorts": "" },
        el("ytd-rich-item-renderer", {}, shortsLockup("subShrt0001", "Sub Shelf Short"))
      ),
      el(
        "ytd-reel-shelf-renderer",
        {},
        el(
          "ytd-reel-item-renderer",
          {},
          el(
            "a",
            { href: "/shorts/subReel0001" },
            el("span", { id: "video-title" }, "Sub Legacy Reel Short")
          )
        )
      ),
      el(
        "ytd-rich-item-renderer",
        {},
        el(
          "ytd-rich-grid-media",
          {},
          el(
            "a",
            { id: "video-title-link", href: "/shorts/subGrid0001" },
            el("span", { id: "video-title" }, "Sub Grid Short")
          )
        )
      )
    )
  );
  const subsSandbox = createHarness("https://www.youtube.com/feed/subscriptions", subsTree);
  const subsDetected = subsSandbox.YTT.TitleDetector.detect();
  assert.deepEqual(
    Array.from(subsDetected, (r) => [r.videoId, r.titleType]),
    [
      ["subNorm0001", "card"],
      ["subShrt0001", "shorts"],
      ["subReel0001", "shorts"],
      ["subGrid0001", "shorts"]
    ]
  );

  // 4. 频道首页识别 Shorts，其他频道标签保持原有范围。
  const channelTree = el(
    "ytd-browse",
    { "page-subtype": "channels" },
    el("ytd-rich-item-renderer", {}, shortsLockup("chanShrt001", "Channel Short"))
  );
  for (const path of ["/@demo", "/@demo/featured/", "/user/demo", "/c/demo/featured"]) {
    const { YTT } = createHarness("https://www.youtube.com" + path, channelTree);
    assert.deepEqual(
      Array.from(YTT.TitleDetector.detect(), (r) => [r.videoId, r.titleType]),
      [["chanShrt001", "shorts"]],
      path
    );
  }
  for (const tab of ["videos", "streams", "playlists", "shorts"]) {
    const { YTT } = createHarness("https://www.youtube.com/@demo/" + tab, channelTree);
    assert.equal(YTT.TitleDetector.detect().length, 0, tab);
  }

  const historyTree = el(
    "ytd-browse",
    { "page-subtype": "history" },
    lockupCard("/shorts/wrongRoot01", "Outside history results"),
    el(
      "ytd-item-section-renderer",
      {},
      el(
        "div",
        { id: "contents" },
        lockupCard("/watch?v=histNorm001", "Watched Video"),
        lockupCard("/shorts/histShrt001", "Watched Short"),
        lockupCard("https://example.com/shorts/histShrt002", "External Short")
      )
    )
  );
  const { YTT } = createHarness("https://www.youtube.com/feed/history", historyTree);
  assert.deepEqual(
    Array.from(YTT.TitleDetector.detect(), (r) => [r.videoId, r.titleType]),
    [
      ["histNorm001", "card"],
      ["histShrt001", "shorts"]
    ]
  );
});

test("home Shorts accept server-truncated and ellipsis-ending titles while preserving full-title preference and other-page guards", async () => {
  function shortsCard(id, text, { linkTitle, h3Title } = {}) {
    return el(
      "ytd-rich-item-renderer",
      {},
      el(
        "ytm-shorts-lockup-view-model-v2",
        {},
        el(
          "ytm-shorts-lockup-view-model",
          {},
          el(
            "h3",
            {
              class: "shortsLockupViewModelHostMetadataTitle",
              ...(h3Title ? { title: h3Title } : {})
            },
            el(
              "a",
              {
                class:
                  "shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint",
                href: `/shorts/${id}`,
                ...(linkTitle ? { title: linkTitle } : {})
              },
              el("span", {}, text)
            )
          )
        )
      )
    );
  }

  const homeTree = el(
    "ytd-browse",
    { "page-subtype": "home" },
    el(
      "ytd-rich-grid-renderer",
      {},
      el(
        "ytd-rich-section-renderer",
        {},
        el(
          "ytd-rich-shelf-renderer",
          { "is-shorts": "" },
          // 真实首页服务端截断：a[title] 与 DOM 文本均以省略号结尾（韩语 + #）
          shortsCard("homeKo00001", "확신의 상견례 프리패스 상 베스티 혜령 #…", {
            linkTitle: "확신의 상견례 프리패스 상 베스티 혜령 #…"
          }),
          // 韩语 + Emoji + 作者自带省略号
          shortsCard("homeKo00002", "진짜 대박이다 🔥...", {
            linkTitle: "진짜 대박이다 🔥..."
          }),
          // a[title] 截断但 h3[title] 含完整标题时仍优先采用完整标题
          shortsCard("homeFull003", "Short Prefix…", {
            linkTitle: "Short Prefix…",
            h3Title: "Short Prefix Complete Title"
          }),
          // 纯省略号应继续忽略
          shortsCard("homeDots004", "…", { linkTitle: "…" }),
          // 纯 Emoji（无省略号）进入模型并由模型返回 unchanged，不报错
          shortsCard("homeEmoj005", "🔥🔥🔥", { linkTitle: "🔥🔥🔥" })
        )
      )
    )
  );

  const submitted = [];
  const homeSandbox = createHarness("https://www.youtube.com/", homeTree, (msg) => {
    submitted.push(...msg.itemsToTranslate);
    const unchangedIds = [];
    const translations = msg.itemsToTranslate.map(({ id, text }) => {
      if (text === "🔥🔥🔥") {
        unchangedIds.push(id);
        return { id, translatedText: text };
      }
      return { id, translatedText: "译文：" + text };
    });
    return {
      ok: true,
      data: { translations },
      cachedIds: [],
      unchangedIds
    };
  });

  const detected = homeSandbox.YTT.TitleDetector.detect();
  const byId = new Map(detected.map((record) => [record.videoId, record]));
  assert.deepEqual(
    Array.from(detected, (r) => [r.videoId, r.originalText, r.displayText ?? null]),
    [
      ["homeKo00001", "확신의 상견례 프리패스 상 베스티 혜령 #…", null],
      ["homeKo00002", "진짜 대박이다 🔥...", null],
      ["homeFull003", "Short Prefix Complete Title", "Short Prefix…"],
      ["homeEmoj005", "🔥🔥🔥", null]
    ]
  );
  assert.equal(byId.has("homeDots004"), false);

  const summary = await homeSandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(summary.detected, 4);
  assert.equal(summary.applied, 3);
  assert.equal(summary.unchanged, 1);
  assert.equal(summary.failed, 0);
  // 纯 Emoji（无省略号）直接识别为无需翻译并跳过模型请求，不报错
  assert.deepEqual(
    submitted.map((item) => item.videoId),
    ["homeKo00001", "homeKo00002", "homeFull003"]
  );

  // 非首页路由保持既有严格完整标题护栏：截断且无完整 title 属性时继续跳过
  const subsTree = el(
    "ytd-browse",
    { "page-subtype": "subscriptions" },
    el(
      "ytd-rich-grid-renderer",
      {},
      el(
        "ytd-rich-shelf-renderer",
        { "is-shorts": "" },
        shortsCard("subsKo00001", "확신의 상견례 프리패스 상 베스티 혜령 #…", {
          linkTitle: "확신의 상견례 프리패스 상 베스티 혜령 #…"
        }),
        shortsCard("subsFull002", "Short Prefix…", {
          linkTitle: "Short Prefix…",
          h3Title: "Short Prefix Complete Title"
        })
      )
    )
  );
  const subsSandbox = createHarness("https://www.youtube.com/feed/subscriptions", subsTree);
  assert.deepEqual(
    Array.from(subsSandbox.YTT.TitleDetector.detect(), (r) => [r.videoId, r.originalText]),
    [["subsFull002", "Short Prefix Complete Title"]]
  );
});

test("fullscreen player top-left video title reuses main translation without extra requests or toggle", async () => {
  const mainTitleEl = el("yt-formatted-string", {}, "Original Watch Video Title");
  const modernTitleSpan = el(
    "span",
    { class: "ytAttributedStringHost ytAttributedStringWhiteSpacePreWrap" },
    "Original Watch Video Title"
  );
  const modernTitleHeading = el(
    "h2",
    {
      class:
        "ytPlayerOverlayVideoDetailsRendererTitle ytPlayerOverlayVideoDetailsRendererSingleLineTitle"
    },
    modernTitleSpan
  );
  const modernTextContainer = el(
    "div",
    { class: "ytPlayerOverlayVideoDetailsRendererTextContainer" },
    modernTitleHeading
  );
  const modernOverlay = el(
    "div",
    { class: "ytp-overlays-container" },
    el(
      "div",
      { class: "ytp-overlay-top-left" },
      el(
        "div",
        { class: "ytp-fullscreen-metadata" },
        el(
          "yt-player-overlay-video-details-renderer",
          { class: "ytPlayerOverlayVideoDetailsRendererHost", role: "button" },
          modernTextContainer
        )
      )
    )
  );
  const playerTitleLink = el(
    "a",
    {
      class: "ytp-title-link yt-uix-sessionlink",
      href: "https://www.youtube.com/watch?v=watchVid001"
    },
    "Original Watch Video Title"
  );
  const playerTitleText = el("div", { class: "ytp-title-text" }, playerTitleLink);
  const moviePlayer = el(
    "div",
    { id: "movie_player" },
    modernOverlay,
    el("div", { class: "ytp-chrome-top" }, el("div", { class: "ytp-title" }, playerTitleText))
  );
  const watchEl = el(
    "ytd-watch-flexy",
    { "video-id": "watchVid001" },
    el(
      "div",
      { id: "primary" },
      moviePlayer,
      el("ytd-watch-metadata", {}, el("div", { id: "title" }, el("h1", {}, mainTitleEl)))
    )
  );

  let translateCalls = 0;
  const submitted = [];
  const sandbox = createHarness("https://www.youtube.com/watch?v=watchVid001", watchEl, (msg) => {
    translateCalls++;
    submitted.push(...msg.itemsToTranslate);
    return {
      ok: true,
      data: {
        translations: msg.itemsToTranslate.map(({ id, text }) => ({
          id,
          translatedText: "译文：" + text
        }))
      },
      cachedIds: []
    };
  });

  // 1. 非全屏不检测全屏左上角标题，仅翻译主标题
  const normalDetected = sandbox.YTT.TitleDetector.detect();
  assert.deepEqual(
    Array.from(normalDetected, (r) => r.titleType),
    ["main"]
  );
  const summary = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(summary.applied, 1);
  assert.equal(translateCalls, 1);
  assert.equal(mainTitleEl.textContent, "译文：Original Watch Video Title");
  assert.equal(modernTitleSpan.textContent, "Original Watch Video Title");
  assert.equal(playerTitleLink.textContent, "Original Watch Video Title");

  // 2. 进入全屏：现代 .ytp-fullscreen-metadata 与旧版 .ytp-title-link 均自动复用当前视频译文，零额外请求、无切换按钮
  watchEl.attrs.set("fullscreen", "");
  sandbox.document.fullscreenElement = watchEl;
  sandbox.document.dispatchEvent(new sandbox.CustomEvent("fullscreenchange"));
  await sandbox.__flushFrames();

  assert.equal(translateCalls, 1);
  assert.equal(modernTitleSpan.textContent, "译文：Original Watch Video Title");
  assert.equal(playerTitleLink.textContent, "译文：Original Watch Video Title");
  assert.equal(playerTitleLink.getAttribute("href"), "https://www.youtube.com/watch?v=watchVid001");
  assert.equal(moviePlayer.querySelectorAll(".ytt-video-title-original-toggle").length, 0);

  // 3. 退出全屏：两处均恢复原生原标题，无残留
  watchEl.attrs.delete("fullscreen");
  sandbox.document.fullscreenElement = null;
  sandbox.document.dispatchEvent(new sandbox.CustomEvent("fullscreenchange"));
  await sandbox.__flushFrames();

  assert.equal(modernTitleSpan.textContent, "Original Watch Video Title");
  assert.equal(playerTitleLink.textContent, "Original Watch Video Title");
  assert.equal(translateCalls, 1);

  // 4. 播放器节点重建并再次全屏：零请求恢复译文
  const rebuiltModernSpan = el(
    "span",
    { class: "ytAttributedStringHost ytAttributedStringWhiteSpacePreWrap" },
    "Original Watch Video Title"
  );
  modernTitleHeading.remove();
  modernTextContainer.append(
    el(
      "h2",
      {
        class:
          "ytPlayerOverlayVideoDetailsRendererTitle ytPlayerOverlayVideoDetailsRendererSingleLineTitle"
      },
      rebuiltModernSpan
    )
  );
  const rebuiltLink = el(
    "a",
    {
      class: "ytp-title-link yt-uix-sessionlink",
      href: "https://www.youtube.com/watch?v=watchVid001"
    },
    "Original Watch Video Title"
  );
  playerTitleLink.remove();
  playerTitleText.append(rebuiltLink);
  watchEl.attrs.set("fullscreen", "");
  sandbox.document.fullscreenElement = watchEl;
  sandbox.window.dispatchEvent(new sandbox.CustomEvent("yt-player-updated"));
  await sandbox.__flushFrames();

  assert.equal(rebuiltModernSpan.textContent, "译文：Original Watch Video Title");
  assert.equal(rebuiltLink.textContent, "译文：Original Watch Video Title");
  assert.equal(translateCalls, 1);

  // 5. 切换视频（SPA 导航至新视频）：禁止将旧视频译文应用于新视频，且未获译文时保持原文、不发起独立请求
  sandbox.location.href = "https://www.youtube.com/watch?v=watchVid002";
  watchEl.attrs.set("video-id", "watchVid002");
  rebuiltModernSpan.children[0].data = "Second Video Title";
  rebuiltLink.attrs.set("href", "https://www.youtube.com/watch?v=watchVid002");
  rebuiltLink.children[0].data = "Second Video Title";
  mainTitleEl.children[0].data = "Second Video Title";
  sandbox.window.dispatchEvent(new sandbox.CustomEvent("yt-navigate-finish"));
  await sandbox.__flushFrames();

  assert.equal(rebuiltModernSpan.textContent, "Second Video Title");
  assert.equal(rebuiltLink.textContent, "Second Video Title");
  assert.equal(translateCalls, 1);

  // 6. 全屏态下点击翻译：主标题与全屏左上角标题共享单次翻译请求（不产生独立请求）
  await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(translateCalls, 2);
  assert.equal(submitted.filter((i) => i.videoId === "watchVid002").length, 1);
  assert.equal(mainTitleEl.textContent, "译文：Second Video Title");
  assert.equal(rebuiltModernSpan.textContent, "译文：Second Video Title");

  // 7. 旧版链接指向旧视频 ID 时拒绝匹配
  rebuiltLink.attrs.set("href", "https://www.youtube.com/watch?v=watchVid001");
  const mismatchDetected = sandbox.YTT.TitleDetector.detect();
  assert.equal(
    mismatchDetected.some((r) => r.element === rebuiltLink),
    false
  );
});

test("collapsed playlist panel hides toggles, translates playlist name and next video without extra requests", async () => {
  const mainTitleEl = el("yt-formatted-string", {}, "Current Playing Video");
  const playlistNameLink = el(
    "a",
    { class: "yt-simple-endpoint", href: "/playlist?list=PLcollapse01" },
    "My Study Playlist"
  );
  const nextLabelSpan = el("span", { id: "next-label" }, "接下来播放:");
  const nextTitleEl = el(
    "yt-formatted-string",
    { "ellipsis-truncate": "", title: "Next Episode Title" },
    "Next Episode Title"
  );
  const nextVideoHeader = el(
    "h3",
    { id: "next-video-title", hidden: "" },
    nextLabelSpan,
    nextTitleEl
  );
  const indexMessage = el("span", { class: "index-message" }, "1 / 2");
  const row1Title = el(
    "span",
    { id: "video-title", title: "Current Playing Video" },
    "Current Playing Video"
  );
  const row2Title = el(
    "span",
    { id: "video-title", title: "Next Episode Title" },
    "Next Episode Title"
  );
  const itemsContainer = el(
    "div",
    { id: "items" },
    el(
      "ytd-playlist-panel-video-renderer",
      { selected: "" },
      el("a", { id: "wc-endpoint", href: "/watch?v=currVid0001&list=PLcollapse01&index=1" }, row1Title)
    ),
    el(
      "ytd-playlist-panel-video-renderer",
      {},
      el("a", { id: "wc-endpoint", href: "/watch?v=nextVid0002&list=PLcollapse01&index=2" }, row2Title)
    )
  );
  const panelEl = el(
    "ytd-playlist-panel-renderer",
    { "playlist-id": "PLcollapse01" },
    el(
      "div",
      { class: "header" },
      el("h3", { class: "title" }, el("yt-formatted-string", {}, playlistNameLink)),
      nextVideoHeader,
      indexMessage
    ),
    itemsContainer
  );
  const watchEl = el(
    "ytd-watch-flexy",
    { "video-id": "currVid0001" },
    el(
      "div",
      { id: "primary" },
      el("ytd-watch-metadata", {}, el("div", { id: "title" }, el("h1", {}, mainTitleEl)))
    ),
    el("div", { id: "secondary" }, panelEl)
  );

  let translateCalls = 0;
  const sandbox = createHarness(
    "https://www.youtube.com/watch?v=currVid0001&list=PLcollapse01",
    watchEl,
    (msg) => {
      translateCalls++;
      return {
        ok: true,
        data: {
          translations: msg.itemsToTranslate.map(({ id, text }) => ({
            id,
            translatedText: "译文：" + text
          }))
        },
        cachedIds: []
      };
    }
  );

  // 1. 展开态首次翻译：播放列表名称与列表项正常翻译，且播放列表名称带有切换按钮
  await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(translateCalls, 1);
  assert.equal(playlistNameLink.textContent, "译文：My Study Playlist");
  assert.equal(row2Title.textContent, "译文：Next Episode Title");
  assert.ok(panelEl.querySelectorAll(".ytt-video-title-playlist-name-toggle").length === 1);

  // 2. 收起播放列表：隐藏所有切换按钮，名称与「接下来播放」视频标题直接显示各自译文，零额外请求
  panelEl.attrs.set("collapsed", "");
  itemsContainer.attrs.set("hidden", "");
  nextVideoHeader.attrs.delete("hidden");
  sandbox.__notifyMutation([{ type: "attributes", target: panelEl, attributeName: "collapsed" }]);
  await sandbox.__flushFrames();

  assert.equal(translateCalls, 1);
  assert.equal(playlistNameLink.textContent, "译文：My Study Playlist");
  assert.equal(nextLabelSpan.textContent, "接下来播放:");
  assert.equal(nextTitleEl.textContent, "译文：Next Episode Title");
  assert.equal(indexMessage.textContent, "1 / 2");
  assert.equal(panelEl.querySelectorAll(".ytt-video-title-original-toggle").length, 0);

  // 3. 重新展开播放列表：恢复切换按钮且零额外请求，原文恢复能力保留
  panelEl.attrs.delete("collapsed");
  itemsContainer.attrs.delete("hidden");
  nextVideoHeader.attrs.set("hidden", "");
  sandbox.__notifyMutation([{ type: "attributes", target: panelEl, attributeName: "collapsed" }]);
  await sandbox.__flushFrames();

  assert.equal(translateCalls, 1);
  assert.equal(playlistNameLink.textContent, "译文：My Study Playlist");
  assert.equal(panelEl.querySelectorAll(".ytt-video-title-playlist-name-toggle").length, 1);
  assert.equal(nextTitleEl.textContent, "Next Episode Title");

  // 4. 收起状态下直接首次翻译（未曾展开翻译）：单批覆盖播放列表名称与下一视频标题，展开后零请求复用到队列行
  const collapsedPlaylistLink = el(
    "a",
    { class: "yt-simple-endpoint", href: "/playlist?list=PLcollapse02" },
    "Collapsed Playlist"
  );
  const collapsedNextLabel = el("span", { id: "next-label" }, "Next: ");
  const collapsedNextTitle = el(
    "yt-formatted-string",
    { "ellipsis-truncate": "", title: "Up Next Video" },
    "Up Next Video"
  );
  const collapsedNextHeader = el(
    "h3",
    { id: "next-video-title" },
    collapsedNextLabel,
    collapsedNextTitle
  );
  const collapsedRow2Title = el(
    "span",
    { id: "video-title", title: "Up Next Video" },
    "Up Next Video"
  );
  const collapsedItems = el(
    "div",
    { id: "items", hidden: "" },
    el(
      "ytd-playlist-panel-video-renderer",
      { selected: "" },
      el(
        "a",
        { id: "wc-endpoint", href: "/watch?v=currVid0003&list=PLcollapse02&index=1" },
        el("span", { id: "video-title", title: "Playing Now" }, "Playing Now")
      )
    ),
    el(
      "ytd-playlist-panel-video-renderer",
      {},
      el("a", { id: "wc-endpoint", href: "/watch?v=nextVid0004&list=PLcollapse02&index=2" }, collapsedRow2Title)
    )
  );
  const collapsedPanel = el(
    "ytd-playlist-panel-renderer",
    { "playlist-id": "PLcollapse02", collapsed: "" },
    el(
      "div",
      { class: "header" },
      el("h3", { class: "title" }, el("yt-formatted-string", {}, collapsedPlaylistLink)),
      collapsedNextHeader
    ),
    collapsedItems
  );
  const collapsedWatch = el(
    "ytd-watch-flexy",
    { "video-id": "currVid0003" },
    el("div", { id: "secondary" }, collapsedPanel)
  );

  let collapsedCalls = 0;
  const submitted = [];
  const collapsedSandbox = createHarness(
    "https://www.youtube.com/watch?v=currVid0003&list=PLcollapse02",
    collapsedWatch,
    (msg) => {
      collapsedCalls++;
      submitted.push(...msg.itemsToTranslate);
      return {
        ok: true,
        data: {
          translations: msg.itemsToTranslate.map(({ id, text }) => ({
            id,
            translatedText: "译文：" + text
          }))
        },
        cachedIds: []
      };
    }
  );

  await collapsedSandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(collapsedCalls, 1);
  assert.deepEqual(
    submitted.map((item) => [item.playlistId || "", item.videoId || "", item.text]),
    [
      ["PLcollapse02", "", "Collapsed Playlist"],
      ["", "nextVid0004", "Up Next Video"]
    ]
  );
  assert.equal(collapsedPlaylistLink.textContent, "译文：Collapsed Playlist");
  assert.equal(collapsedNextLabel.textContent, "Next: ");
  assert.equal(collapsedNextTitle.textContent, "译文：Up Next Video");
  assert.equal(collapsedPanel.querySelectorAll(".ytt-video-title-original-toggle").length, 0);

  // 展开后队列行直接命中内存缓存，零额外请求
  collapsedPanel.attrs.delete("collapsed");
  collapsedItems.attrs.delete("hidden");
  collapsedNextHeader.attrs.set("hidden", "");
  collapsedSandbox.__notifyMutation([
    { type: "attributes", target: collapsedPanel, attributeName: "collapsed" }
  ]);
  await collapsedSandbox.__flushFrames();

  assert.equal(collapsedCalls, 1);
  assert.equal(collapsedRow2Title.textContent, "译文：Up Next Video");
  assert.equal(collapsedPanel.querySelectorAll(".ytt-video-title-playlist-name-toggle").length, 1);

  // 5. 循环回到首项或随机播放时（selected 在末尾，下一视频为首项）仍能匹配正确 videoId 与译文
  const loopRows = collapsedItems.querySelectorAll("ytd-playlist-panel-video-renderer");
  loopRows[0].attrs.delete("selected");
  loopRows[1].attrs.set("selected", "");
  collapsedSandbox.location.href = "https://www.youtube.com/watch?v=nextVid0004&list=PLcollapse02";
  collapsedWatch.attrs.set("video-id", "nextVid0004");
  collapsedNextTitle.attrs.set("title", "Playing Now");
  collapsedNextTitle.children[0].data = "Playing Now";
  collapsedPanel.attrs.set("collapsed", "");
  collapsedItems.attrs.set("hidden", "");
  collapsedNextHeader.attrs.delete("hidden");
  const loopDetected = collapsedSandbox.YTT.TitleDetector.detect().find(
    (r) => r.titleType === "playlist-next"
  );
  assert.equal(loopDetected?.videoId, "currVid0003");
  assert.equal(loopDetected?.originalText, "Playing Now");
});

test("miniplayer translates playlist name without toggle and ignores channel subtitles", async () => {
  const titleSpan = el(
    "span",
    { class: "ytAttributedStringHost ytAttributedStringEllipsisTruncate", role: "text" },
    "Miniplayer Current Video"
  );
  const playlistSpan = el(
    "span",
    {
      class:
        "ytAttributedStringHost ytdMiniplayerInfoBarSubtitleText ytAttributedStringEllipsisTruncate"
    },
    "An Awesome Future with TED Countdown"
  );
  const infoBar = el(
    "ytd-miniplayer-info-bar",
    { class: "ytdMiniplayerInfoBarHost ytdMiniplayerInfoBarHasPlaylistData" },
    el(
      "div",
      { class: "ytdMiniplayerInfoBarContent" },
      el("h1", { class: "ytdMiniplayerInfoBarTitle" }, titleSpan),
      el(
        "div",
        { class: "ytdMiniplayerInfoBarSubtitle" },
        el("h1", {}, playlistSpan),
        el(
          "div",
          { class: "ytdMiniplayerInfoBarPlaylistIndex" },
          el("span", { class: "ytdMiniplayerInfoBarPlaylistIndexTextDivider" }, "•"),
          el("span", {}, "1 / 10")
        )
      )
    )
  );
  const queueRowTitle = el(
    "span",
    { id: "video-title", title: "Miniplayer Next Queue Video" },
    "Miniplayer Next Queue Video"
  );
  const miniplayerRoot = el(
    "ytd-miniplayer",
    {},
    infoBar,
    el(
      "ytd-playlist-panel-video-renderer",
      { "within-miniplayer": "", selected: "" },
      el(
        "a",
        { id: "wc-endpoint", href: "/watch?v=miniVid0001&list=PLmini00001&index=1" },
        el("span", { id: "video-title" }, "Miniplayer Current Video")
      )
    ),
    el(
      "ytd-playlist-panel-video-renderer",
      { "within-miniplayer": "" },
      el(
        "a",
        { id: "wc-endpoint", href: "/watch?v=miniVid0002&list=PLmini00001&index=2" },
        queueRowTitle
      )
    )
  );

  // 模拟 MAIN 桥接返回当前迷你播放器视频与播放列表身份
  const barListeners = new Map();
  infoBar.addEventListener = (type, fn) => {
    if (!barListeners.has(type)) barListeners.set(type, []);
    barListeners.get(type).push(fn);
  };
  infoBar.removeEventListener = (type, fn) => {
    const list = barListeners.get(type);
    if (list) {
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    }
  };
  infoBar.dispatchEvent = (event) => {
    if (event.type === "ytt-miniplayer-title-request") {
      const detail = JSON.stringify({
        requestId: event.detail,
        videoId: "miniVid0001",
        title: "Miniplayer Current Video",
        playlistId: "PLmini00001"
      });
      for (const fn of [...(barListeners.get("ytt-miniplayer-title-response") || [])]) {
        fn({ target: infoBar, detail });
      }
    }
  };

  const submitted = [];
  const sandbox = createHarness("https://www.youtube.com/", miniplayerRoot, (msg) => {
    submitted.push(...msg.itemsToTranslate);
    return {
      ok: true,
      data: {
        translations: msg.itemsToTranslate.map(({ id, text }) => ({
          id,
          translatedText: "译文：" + text
        }))
      },
      cachedIds: []
    };
  });
  sandbox.crypto = { randomUUID: () => "mini-req-1" };

  await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(titleSpan.textContent, "译文：Miniplayer Current Video");
  assert.equal(playlistSpan.textContent, "译文：An Awesome Future with TED Countdown");
  assert.equal(queueRowTitle.textContent, "译文：Miniplayer Next Queue Video");
  assert.equal(miniplayerRoot.querySelectorAll(".ytt-video-title-original-toggle").length, 0);
  assert.ok(
    submitted.some(
      (item) =>
        item.playlistId === "PLmini00001" && item.text === "An Awesome Future with TED Countdown"
    )
  );

  // 非播放列表单视频的频道副标题不得被当作播放列表名称检测
  const channelSubtitle = el(
    "span",
    { class: "ytAttributedStringHost ytdMiniplayerInfoBarSubtitleText" },
    "TED"
  );
  const singleBar = el(
    "ytd-miniplayer-info-bar",
    { class: "ytdMiniplayerInfoBarHost" },
    el("div", { class: "ytdMiniplayerInfoBarSubtitle" }, el("h1", {}, channelSubtitle))
  );
  const singleSandbox = createHarness("https://www.youtube.com/", el("ytd-miniplayer", {}, singleBar));
  singleSandbox.crypto = { randomUUID: () => "mini-req-2" };
  assert.equal(
    singleSandbox.YTT.TitleDetector.detect().some((r) => r.titleType === "miniplayer-playlist"),
    false
  );
});

test("feed playlists detects and translates playlist names without native metadata or affecting /feed/you", async () => {
  const modernTitleLink = el(
    "a",
    {
      class: "yt-lockup-metadata-view-model__title",
      href: "/playlist?list=PLfeedModern01"
    },
    el("span", { class: "yt-core-attributed-string", role: "text" }, "Japanese Lo-Fi Beats")
  );
  const watchLinkPlaylist = el(
    "a",
    {
      class: "ytLockupMetadataViewModelTitle",
      href: "/watch?v=vidFeed0001&list=PLfeedWatch02"
    },
    el("span", { class: "yt-core-attributed-string", role: "text" }, "Korean Study Mix")
  );
  const legacyPlaylistLink = el(
    "a",
    { id: "playlist-title", href: "/playlist?list=PLfeedLegacy03" },
    "Classical Piano"
  );
  const fullPlaylistLink = el(
    "a",
    { class: "yt-core-attributed-string__link", href: "/playlist?list=PLfeedModern01" },
    "查看完整播放列表"
  );
  const channelLink = el("a", { href: "/@lofigirl" }, "Lofi Girl");
  const grid = el(
    "ytd-rich-grid-renderer",
    {},
    el(
      "ytd-rich-item-renderer",
      {},
      el(
        "yt-lockup-view-model",
        {},
        el(
          "yt-collection-thumbnail-view-model",
          {},
          el("badge-shape", {}, "24 个视频"),
          el("span", {}, "缩略图文字")
        ),
        el(
          "yt-lockup-metadata-view-model",
          {},
          el("h3", {}, modernTitleLink),
          el(
            "yt-content-metadata-view-model",
            {},
            el("div", {}, channelLink, el("span", {}, "公开 · 播放列表")),
            el("div", {}, fullPlaylistLink)
          )
        )
      )
    ),
    el(
      "ytd-rich-item-renderer",
      {},
      el(
        "yt-lockup-view-model",
        {},
        el("yt-collection-thumbnail-view-model", {}, el("badge-shape", {}, "12 videos")),
        el(
          "yt-lockup-metadata-view-model",
          {},
          el("h3", {}, watchLinkPlaylist),
          el("yt-content-metadata-view-model", {}, el("span", {}, "Private · Playlist"))
        )
      )
    ),
    el("ytd-grid-playlist-renderer", {}, el("h3", {}, legacyPlaylistLink))
  );
  const browse = el("ytd-browse", { "page-subtype": "playlists" }, grid);

  const submitted = [];
  const sandbox = createHarness("https://www.youtube.com/feed/playlists", browse, async (message) => {
    submitted.push(...message.itemsToTranslate);
    return {
      ok: true,
      data: {
        translations: message.itemsToTranslate.map((item) => ({
          id: item.id,
          translatedText: "译文：" + item.text
        }))
      },
      cachedIds: []
    };
  });
  sandbox.crypto = { randomUUID: () => "playlists-req-1" };
  const detected = sandbox.YTT.TitleDetector.detect();
  assert.deepEqual(
    Array.from(detected, (r) => [r.titleType, r.playlistId, r.originalText]),
    [
      ["playlist-name", "PLfeedModern01", "Japanese Lo-Fi Beats"],
      ["playlist-name", "PLfeedWatch02", "Korean Study Mix"],
      ["playlist-name", "PLfeedLegacy03", "Classical Piano"]
    ]
  );

  const result = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(result.detected, 3);
  assert.equal(result.applied, 3);
  assert.equal(modernTitleLink.textContent, "译文：Japanese Lo-Fi Beats");
  assert.equal(watchLinkPlaylist.textContent, "译文：Korean Study Mix");
  assert.equal(legacyPlaylistLink.textContent, "译文：Classical Piano");
  assert.equal(channelLink.textContent, "Lofi Girl");
  assert.equal(fullPlaylistLink.textContent, "查看完整播放列表");
  assert.equal(browse.querySelectorAll(".ytt-video-title-playlist-name-toggle").length, 3);
  assert.deepEqual(
    Array.from(submitted, (item) => item.playlistId),
    ["PLfeedModern01", "PLfeedWatch02", "PLfeedLegacy03"]
  );

  // 滚动加载追加新播放列表卡片时可继续识别并翻译
  const appendedLink = el(
    "a",
    { class: "yt-lockup-metadata-view-model__title", href: "/playlist?list=PLfeedScroll04" },
    el("span", { class: "yt-core-attributed-string", role: "text" }, "French Jazz Classics")
  );
  grid.append(
    el(
      "ytd-rich-item-renderer",
      {},
      el(
        "yt-lockup-view-model",
        {},
        el("yt-collection-thumbnail-view-model", {}),
        el("yt-lockup-metadata-view-model", {}, el("h3", {}, appendedLink))
      )
    )
  );
  const scrollResult = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(scrollResult.applied, 1);
  assert.equal(appendedLink.textContent, "译文：French Jazz Classics");

  // /feed/you 保持原有行为，不识别 playlist-name
  const youBrowse = el(
    "ytd-browse",
    { "page-subtype": "you" },
    el(
      "ytd-grid-playlist-renderer",
      {},
      el("h3", {}, el("a", { id: "playlist-title", href: "/playlist?list=PLyou01" }, "You Playlist"))
    )
  );
  const youSandbox = createHarness("https://www.youtube.com/feed/you", youBrowse);
  assert.equal(youSandbox.YTT.TitleDetector.detect().length, 0);
});

test("watch page translates and restores #related cards across wide (#secondary) and narrow (#below) layouts", async () => {
  const mainTitleEl = el("yt-formatted-string", {}, "Main Watch Video");
  const makeTitleLink = (href, text) =>
    el(
      "a",
      { class: "ytLockupMetadataViewModelTitle", href },
      el("span", { class: "yt-core-attributed-string", role: "text" }, text)
    );
  const rec1LinkWide = makeTitleLink("/watch?v=recVid00001", "Recommended Video One");
  const rec1Card = el(
    "yt-lockup-view-model",
    {},
    el("yt-lockup-metadata-view-model", {}, el("h3", {}, rec1LinkWide))
  );
  const rec2LinkWide = makeTitleLink("/watch?v=recVid00002", "Recommended Offscreen Two");
  rec2LinkWide._offViewport = true;
  const rec2Card = el(
    "yt-lockup-view-model",
    {},
    el("yt-lockup-metadata-view-model", {}, el("h3", {}, rec2LinkWide))
  );
  const mixLinkWide = makeTitleLink("/watch?v=mixVid00003&list=RDmixList03&start_radio=1", "My Mix Playlist");
  const mixCard = el(
    "yt-lockup-view-model",
    {},
    el("yt-collection-thumbnail-view-model", {}),
    el("yt-lockup-metadata-view-model", {}, el("h3", {}, mixLinkWide))
  );

  // Override checkVisibility/getClientRects support for offscreen simulation if needed
  const contents = el("div", { id: "contents" }, rec1Card, rec2Card, mixCard);
  const related = el("div", { id: "related" }, contents);
  const secondary = el("div", { id: "secondary" }, el("div", { id: "secondary-inner" }, related));
  const below = el("div", { id: "below" });
  const primary = el(
    "div",
    { id: "primary" },
    el(
      "div",
      { id: "primary-inner" },
      el("ytd-watch-metadata", {}, el("div", { id: "title" }, el("h1", {}, mainTitleEl))),
      below
    )
  );
  const watchEl = el("ytd-watch-flexy", { "video-id": "mainVid0001" }, primary, secondary);

  let translateCalls = 0;
  const sandbox = createHarness("https://www.youtube.com/watch?v=mainVid0001", watchEl, (msg) => {
    translateCalls++;
    return {
      ok: true,
      data: {
        translations: msg.itemsToTranslate.map((item) => ({
          id: item.id,
          translatedText: "译文：" + item.text
        }))
      }
    };
  });

  // 1. 宽窗口下首次翻译主标题与右侧推荐（含 Mix）
  const wideResult = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(wideResult.detected, 4);
  assert.equal(wideResult.applied, 4);
  assert.equal(translateCalls, 1);
  assert.equal(rec1LinkWide.textContent, "译文：Recommended Video One");
  assert.equal(rec2LinkWide.textContent, "译文：Recommended Offscreen Two");
  assert.equal(mixLinkWide.textContent, "译文：My Mix Playlist");

  // 2. 缩窄窗口：YouTube 将 #related 移入 #below，并重建卡片内部标题链接节点
  below.append(related);
  const rec1LinkNarrow = makeTitleLink("/watch?v=recVid00001", "Recommended Video One");
  const rec2LinkNarrow = makeTitleLink("/watch?v=recVid00002", "Recommended Offscreen Two");
  const mixLinkNarrow = makeTitleLink(
    "/watch?v=mixVid00003&list=RDmixList03&start_radio=1",
    "My Mix Playlist"
  );
  rec1LinkWide.remove();
  rec1Card.querySelector("h3").append(rec1LinkNarrow);
  rec2LinkWide.remove();
  rec2Card.querySelector("h3").append(rec2LinkNarrow);
  mixLinkWide.remove();
  mixCard.querySelector("h3").append(mixLinkNarrow);

  await sandbox.__flushFrames();
  assert.equal(translateCalls, 1);
  assert.equal(rec1LinkNarrow.textContent, "译文：Recommended Video One");
  assert.equal(rec2LinkNarrow.textContent, "译文：Recommended Offscreen Two");
  assert.equal(mixLinkNarrow.textContent, "译文：My Mix Playlist");

  // 3. 窄窗口下点击翻译不应新增请求，且能检测到全部已加载卡片
  const repeatNarrow = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(repeatNarrow.detected, 4);
  assert.equal(repeatNarrow.existing, 4);
  assert.equal(translateCalls, 1);

  // 4. 窄窗口下滚动追加新推荐卡片并再次翻译
  const rec4LinkNarrow = makeTitleLink("/watch?v=recVid00004", "Loaded Later Narrow");
  const rec4Card = el(
    "yt-lockup-view-model",
    {},
    el("yt-lockup-metadata-view-model", {}, el("h3", {}, rec4LinkNarrow))
  );
  contents.append(rec4Card);
  const appendNarrow = await sandbox.YTT.VideoTitleTranslation.translateLoaded();
  assert.equal(appendNarrow.detected, 5);
  assert.equal(appendNarrow.existing, 4);
  assert.equal(appendNarrow.applied, 1);
  assert.equal(translateCalls, 2);
  assert.equal(rec4LinkNarrow.textContent, "译文：Loaded Later Narrow");

  // 5. 由窄变宽：#related 移回 #secondary 并重建标题节点，零请求恢复译文
  secondary.querySelector("#secondary-inner").append(related);
  const rec1LinkWideBack = makeTitleLink("/watch?v=recVid00001", "Recommended Video One");
  const rec4LinkWideBack = makeTitleLink("/watch?v=recVid00004", "Loaded Later Narrow");
  rec1LinkNarrow.remove();
  rec1Card.querySelector("h3").append(rec1LinkWideBack);
  rec4LinkNarrow.remove();
  rec4Card.querySelector("h3").append(rec4LinkWideBack);
  await sandbox.__flushFrames();
  assert.equal(translateCalls, 2);
  assert.equal(rec1LinkWideBack.textContent, "译文：Recommended Video One");
  assert.equal(rec4LinkWideBack.textContent, "译文：Loaded Later Narrow");

  // 6. SPA 切换视频后清理旧译文，不污染新页面
  sandbox.window.dispatchEvent(new sandbox.CustomEvent("yt-navigate-start"));
  sandbox.location.href = "https://www.youtube.com/watch?v=mainVid0002";
  watchEl.attrs.set("video-id", "mainVid0002");
  mainTitleEl.children[0].data = "Next Watch Video";
  rec1LinkWideBack.attrs.set("href", "/watch?v=recVid00009");
  rec1LinkWideBack.querySelector("span").children[0].data = "Fresh Related Video";
  sandbox.window.dispatchEvent(new sandbox.CustomEvent("yt-navigate-finish"));
  await sandbox.__flushFrames();
  assert.equal(mainTitleEl.textContent, "Next Watch Video");
  assert.equal(rec1LinkWideBack.textContent, "Fresh Related Video");
});
