(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};

  function decodeEntities(value) {
    var text = String(value == null ? "" : value);
    if (typeof DOMParser !== "undefined") {
      var parsed = new DOMParser().parseFromString("<!doctype html><body>" + text, "text/html");
      return parsed.body ? parsed.body.textContent || "" : text;
    }
    return text
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, n) {
        return String.fromCodePoint(Number(n));
      });
  }
  function normalizeCaptionText(value) {
    return String(value == null ? "" : value)
      .normalize("NFC")
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t\f\v]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  function shortId(value) {
    var text = String(value || "");
    return text.length <= 10 ? text : text.slice(0, 8);
  }
  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }
  function hashString(value) {
    var hash = 2166136261,
      text = String(value || "");
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }
  async function captionHash(cues) {
    const source = JSON.stringify(
      cues.map(({ id, startMs, endMs, text }) => [id, startMs, endMs, text])
    );
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(
      ""
    );
  }
  function validateTranslations(value, items) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      !Array.isArray(value.translations)
    ) {
      return {
        ok: false,
        code: "TRANSLATION_JSON_INVALID"
      };
    }
    if (value.translations.length !== items.length) {
      return {
        ok: false,
        code: "TRANSLATION_COUNT_MISMATCH"
      };
    }
    var expected = new Set(
        items.map(function (item) {
          return item.id;
        })
      ),
      byId = new Map();
    for (var i = 0; i < value.translations.length; i++) {
      var item = value.translations[i];
      if (
        !item ||
        typeof item !== "object" ||
        Object.keys(item).length !== 2 ||
        !Object.prototype.hasOwnProperty.call(item, "id") ||
        !Object.prototype.hasOwnProperty.call(item, "translatedText")
      ) {
        return {
          ok: false,
          code: "TRANSLATION_JSON_INVALID"
        };
      }
      if (typeof item.translatedText !== "string" || !item.translatedText.trim()) {
        return {
          ok: false,
          code: "TRANSLATION_JSON_INVALID"
        };
      }
      if (items.length === 1) {
        return {
          ok: true,
          translations: [
            {
              id: items[0].id,
              translatedText: item.translatedText.trim().normalize("NFC")
            }
          ]
        };
      }
      if (typeof item.id !== "string" || !expected.has(item.id) || byId.has(item.id)) {
        return {
          ok: false,
          code: "TRANSLATION_ID_MISMATCH"
        };
      }
      byId.set(item.id, item.translatedText.trim().normalize("NFC"));
    }
    return {
      ok: true,
      translations: items.map(function (item) {
        return {
          id: item.id,
          translatedText: byId.get(item.id)
        };
      })
    };
  }
  function localTranslationError(code) {
    switch (code) {
      case "LOCAL_TRANSLATION_BUSY":
        return "Chrome 本地翻译繁忙，请稍后重试。";
      case "LOCAL_TRANSLATION_UNAVAILABLE":
        return "当前页面的 Chrome 本地翻译不可用。";
      case "LOCAL_LANGUAGE_PAIR_UNAVAILABLE":
        return "Chrome 不支持此语言对。";
      case "LOCAL_LANGUAGE_UNDETERMINED":
        return "无法可靠识别原文语言。";
      case "LOCAL_LANGUAGE_PACK_REQUIRED":
        return "Chrome 本地模型尚未就绪，请在扩展设置中打开「管理语言包」。";
      case "LOCAL_LANGUAGE_PACK_DOWNLOADING":
        return "Chrome 正在准备本地模型，请稍后重试。";
      default:
        return "";
    }
  }

  function normalizeLanguageCode(code) {
    return String(code || "")
      .trim()
      .toLowerCase()
      .replace(/_/g, "-");
  }
  function isChineseLanguage(code) {
    return YTT.Constants.CHINESE_LANGUAGE_PATTERN.test(normalizeLanguageCode(code));
  }
  function isSimplifiedChineseLanguage(code) {
    return /^(?:zh|cmn)-(?:cn|sg|hans)(?:-|$)/.test(normalizeLanguageCode(code));
  }
  function sourceMatchesTarget(source, target) {
    if (target === "zh-CN") {
      return isSimplifiedChineseLanguage(source);
    }
    var normalized = normalizeLanguageCode(source);
    if (target === "zh-TW") {
      return /^(?:zh|cmn)-(?:tw|hk|mo|hant)(?:-|$)/.test(normalized);
    }
    return normalized.split("-")[0] === target;
  }
  function formatTimeMs(ms) {
    var seconds = Math.max(0, Math.floor(Number(ms || 0) / 1000));
    return (
      String(Math.floor(seconds / 60)).padStart(2, "0") +
      ":" +
      String(seconds % 60).padStart(2, "0")
    );
  }
  function languageLabel(code, fallback) {
    var normalized = normalizeLanguageCode(code),
      known = {
        en: "English",
        ko: "한국어",
        ja: "日本語",
        fr: "Français",
        de: "Deutsch",
        es: "Español",
        it: "Italiano",
        pt: "Português",
        ru: "Русский",
        ar: "العربية",
        hi: "हिन्दी",
        "zh-cn": "简体中文",
        "zh-sg": "简体中文",
        "zh-hans": "简体中文",
        "zh-tw": "繁體中文",
        "zh-hk": "繁體中文",
        "zh-mo": "繁體中文",
        "zh-hant": "繁體中文",
        zh: "中文"
      };
    return (
      known[normalized] || known[normalized.split("-")[0]] || String(fallback || code || "未知语言")
    );
  }

  function communityRoute(url) {
    if (url?.origin !== "https://www.youtube.com") {
      return null;
    }
    const post = url.pathname.match(/^\/post\/([\w-]{1,160})\/?$/);
    const legacy = url.searchParams.get("lb");
    const channel = /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/(?:posts|community)\/?$/;
    const list = channel.test(url.pathname);
    const postId = post?.[1] || (list && /^[\w-]{1,160}$/.test(legacy || "") ? legacy : null);
    if (postId) {
      return { key: "post:" + postId, postId };
    }
    return list ? { key: url.pathname, postId: null } : null;
  }

  function commentRoute(url, { includeShorts = false } = {}) {
    const videoId = youtubeWatchId(url);
    if (videoId) {
      return { key: "video:" + videoId, videoId };
    }
    if (includeShorts && url?.origin === "https://www.youtube.com") {
      const shortId = url.pathname.match(/^\/shorts\/([\w-]{11})\/?$/)?.[1];
      if (shortId) {
        return { key: "video:" + shortId, videoId: shortId, shorts: true };
      }
    }
    const post = communityRoute(url);
    return post?.postId ? post : null;
  }

  function isChannelId(value) {
    return typeof value === "string" && /^UC[A-Za-z0-9_-]{22}$/.test(value);
  }

  function channelNameRoute(url) {
    if (url?.origin !== "https://www.youtube.com" || url.searchParams.has("lb")) {
      return null;
    }
    const path = url.pathname.replace(/\/$/, "");
    const match = path.match(
      /^(\/@[^/]+|\/(?:channel|c|user)\/[^/]+)(?:\/(featured|videos|shorts|streams|playlists|posts|community|channels|about|releases|podcasts|courses|store|membership|search))?$/
    );
    if (!match || path.length > 512) {
      return null;
    }
    const base = match[1];
    const channelId = base.startsWith("/channel/") ? base.slice(9) : "";
    if (base.startsWith("/channel/") && !isChannelId(channelId)) {
      return null;
    }
    return { key: path, base, tab: match[2] || "", channelId };
  }

  function videoTitleRoute(url) {
    if (url?.origin !== "https://www.youtube.com") {
      return null;
    }
    const path = url.pathname;
    if (path === "/") {
      return { pageType: "home", key: path };
    }
    if (path === "/feed/subscriptions" || path === "/feed/subscriptions/") {
      return { pageType: "subscriptions", key: path };
    }
    if (path === "/feed/history" || path === "/feed/history/") {
      return { pageType: "history", key: path };
    }
    if (path === "/feed/downloads" || path === "/feed/downloads/") {
      return { pageType: "downloads", key: path };
    }
    if (path === "/results" || path === "/results/") {
      const params = new URLSearchParams();
      const query = url.searchParams.get("search_query");
      const filter = url.searchParams.get("sp");
      if (query !== null) {
        params.set("search_query", query);
      }
      if (filter !== null) {
        params.set("sp", filter);
      }
      const search = params.toString();
      return { pageType: "search", key: search ? "/results?" + search : "/results" };
    }
    if (/^\/feed\/(?:you|playlists)\/?$/.test(path)) {
      return { pageType: "library", key: path };
    }
    const listId = url.searchParams.get("list");
    const playlistId =
      url.searchParams.getAll("list").length === 1 && /^[\w-]+$/.test(listId || "") ? listId : null;
    if (path === "/playlist" && playlistId) {
      return { pageType: "playlist", key: "/playlist?list=" + playlistId, playlistId };
    }
    if (
      /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/(?:featured|videos|streams|playlists))?\/?$/.test(
        path
      )
    ) {
      return { pageType: "channel", key: path };
    }
    const videoId = youtubeWatchId(url);
    return videoId
      ? {
          pageType: "watch",
          key: "/watch?v=" + videoId + (playlistId ? "&list=" + playlistId : ""),
          videoId,
          playlistId
        }
      : null;
  }

  function isChannelHomePath(path) {
    return /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/featured)?\/?$/.test(path);
  }

  function communityPostRoute(url) {
    const community = communityRoute(url);
    if (community) {
      return community;
    }
    const page = videoTitleRoute(url);
    if (page?.pageType === "search") {
      return { key: page.key, postId: null, search: true };
    }
    if (
      page?.pageType === "channel" &&
      !url.searchParams.has("lb") &&
      isChannelHomePath(page.key)
    ) {
      return { key: page.key, postId: null, channelHome: true };
    }
    return null;
  }

  function playlistDescriptionRoute(url) {
    const page = videoTitleRoute(url);
    if (url?.searchParams.has("lb")) {
      return null;
    }
    if (page?.pageType === "playlist" || (page?.pageType === "channel" && isChannelHomePath(page.key))) {
      return page;
    }
    return null;
  }

  function youtubeWatchId(url) {
    const id = url?.searchParams.get("v");
    if (
      url?.origin === "https://www.youtube.com" &&
      url.pathname === "/watch" &&
      url.searchParams.getAll("v").length === 1 &&
      /^[\w-]{11}$/.test(id || "")
    ) {
      return id;
    }
    return null;
  }

  function youtubeShortsId(url) {
    if (url?.origin !== "https://www.youtube.com") {
      return null;
    }
    const match = url.pathname.match(/^\/shorts\/([\w-]{11})\/?$/);
    return match ? match[1] : null;
  }

  function youtubeTheme(root, app, systemDark) {
    const rootStyle = getComputedStyle(root);
    const themeStyle = app ? getComputedStyle(app) : rootStyle;
    const ink = themeStyle.getPropertyValue("--yt-spec-text-primary").trim();
    const scheme = rootStyle.colorScheme;
    const dark =
      root.hasAttribute("dark") ||
      app?.hasAttribute("dark") === true ||
      scheme === "dark" ||
      (!app && scheme !== "light" && !ink && systemDark);
    return { dark, ink };
  }

  function playerRootMenuBounds(rect, viewportWidth) {
    const left = rect ? Math.max(0, rect.left) : 0;
    const right = rect ? Math.min(viewportWidth, rect.right) : viewportWidth;
    const available = Math.max(0, right - left);
    const gap = Math.min(12, Math.max(0, (available - 1) / 2));
    return { right, gap, width: Math.min(360, available - gap * 2) };
  }

  function playerSettingsMenuIsVisible(menu) {
    if (!menu?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      return false;
    }
    const { width, height } = menu.getBoundingClientRect();
    return width > 0 && height > 0;
  }

  YTT.Utils = Object.freeze({
    decodeEntities: decodeEntities,
    normalizeCaptionText: normalizeCaptionText,
    normalizeLanguageCode: normalizeLanguageCode,
    localTranslationError: localTranslationError,
    shortId: shortId,
    sleep: sleep,
    hashString: hashString,
    captionHash: captionHash,
    validateTranslations: validateTranslations,
    isChineseLanguage: isChineseLanguage,
    sourceMatchesTarget: sourceMatchesTarget,
    isSimplifiedChineseLanguage: isSimplifiedChineseLanguage,
    formatTimeMs: formatTimeMs,
    languageLabel: languageLabel,
    communityRoute,
    communityPostRoute,
    commentRoute,
    channelNameRoute,
    isChannelId,
    videoTitleRoute,
    playlistDescriptionRoute,
    youtubeWatchId,
    youtubeShortsId,
    youtubeTheme,
    playerRootMenuBounds,
    playerSettingsMenuIsVisible
  });
})();
