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
  var LOCAL_TRANSLATION_ERROR_KEYS = Object.freeze({
    LOCAL_TRANSLATION_BUSY: "localTranslation.error.busy",
    LOCAL_TRANSLATION_UNAVAILABLE: "localTranslation.error.unavailable",
    LOCAL_LANGUAGE_PAIR_UNAVAILABLE: "localTranslation.error.pairUnavailable",
    LOCAL_LANGUAGE_UNDETERMINED: "localTranslation.error.languageUndetermined",
    LOCAL_LANGUAGE_PACK_REQUIRED: "localTranslation.error.packRequired",
    LOCAL_LANGUAGE_PACK_DOWNLOADING: "localTranslation.error.packDownloading"
  });
  var LOCAL_TRANSLATION_ERROR_FALLBACKS = Object.freeze({
    LOCAL_TRANSLATION_BUSY: "Chrome on-device translation is busy. Try again later.",
    LOCAL_TRANSLATION_UNAVAILABLE: "Chrome on-device translation is unavailable on this page.",
    LOCAL_LANGUAGE_PAIR_UNAVAILABLE:
      "On-device translation is currently unavailable for this language pair.",
    LOCAL_LANGUAGE_UNDETERMINED: "Could not reliably detect the source language.",
    LOCAL_LANGUAGE_PACK_REQUIRED:
      "Chrome on-device model is not ready. Open Manage language packs in extension settings.",
    LOCAL_LANGUAGE_PACK_DOWNLOADING: "Chrome is preparing the on-device model. Try again later."
  });

  function resolveUiText(key, locale, fallbackText) {
    var ui = globalThis.YTT && globalThis.YTT.UILanguage;
    var resolved = "";
    if (ui) {
      if (typeof locale === "string" && locale && typeof ui.textFor === "function") {
        resolved = ui.textFor(locale, key);
      } else if (typeof ui.text === "function") {
        resolved = ui.text(key);
      }
    }
    return typeof resolved === "string" && resolved && resolved !== key ? resolved : fallbackText;
  }

  function localTranslationError(code, locale) {
    if (typeof code !== "string" || !Object.hasOwn(LOCAL_TRANSLATION_ERROR_KEYS, code)) {
      return "";
    }
    return resolveUiText(
      LOCAL_TRANSLATION_ERROR_KEYS[code],
      locale,
      LOCAL_TRANSLATION_ERROR_FALLBACKS[code]
    );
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
  var KNOWN_LANGUAGE_LABELS = Object.freeze({
    en: "English",
    ko: "한국어",
    ja: "日本語",
    fr: "Français",
    de: "Deutsch",
    es: "Español",
    it: "Italiano",
    pt: "Português",
    "pt-br": "Português (Brasil)",
    ru: "Русский",
    ar: "العربية",
    hi: "हिन्दी",
    id: "Bahasa Indonesia",
    vi: "Tiếng Việt",
    "zh-cn": "简体中文",
    "zh-sg": "简体中文",
    "zh-hans": "简体中文",
    "zh-tw": "繁體中文",
    "zh-hk": "繁體中文",
    "zh-mo": "繁體中文",
    "zh-hant": "繁體中文",
    zh: "中文"
  });

  function languageLabel(code, fallback, locale) {
    var normalized = normalizeLanguageCode(code);
    if (normalized) {
      if (Object.hasOwn(KNOWN_LANGUAGE_LABELS, normalized)) {
        return KNOWN_LANGUAGE_LABELS[normalized];
      }
      var parts = normalized.split("-");
      if (parts.length > 2) {
        var twoPart = parts[0] + "-" + parts[1];
        if (Object.hasOwn(KNOWN_LANGUAGE_LABELS, twoPart)) {
          return KNOWN_LANGUAGE_LABELS[twoPart];
        }
      }
      if (parts[0] && Object.hasOwn(KNOWN_LANGUAGE_LABELS, parts[0])) {
        return KNOWN_LANGUAGE_LABELS[parts[0]];
      }
    }
    var fallbackText = typeof fallback === "string" ? fallback.trim() : "";
    if (fallbackText) {
      return fallbackText;
    }
    var rawCode = typeof code === "string" ? code.trim() : "";
    if (rawCode && normalized !== "und" && normalized !== "unknown") {
      return rawCode;
    }
    return resolveUiText("common.value.unknownLanguage", locale, "Unknown language");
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

  const TITLE_TRADITIONAL_ONLY_RE =
    /[體標題後億賭蘋舊機換這個們為說時會來對發開關見現經過還進與無學應該點讓從樣東樂雲電話腦備測評區間門問網線車書買賣廣實業動傳圖國場報導專將屬歲歸歷氣決愛獨環產畫異證議論設計視頻繁詞請謝誰變豐貝財貨貴費資購賽轉輪輕較載輸農連運達選邊醫鐵錯錢銀錄鍵鏡長閃閉陰陽際離難雙響頁頂順須領頭顏願類顯風飛飯飲養館馬驗驚魚鳥黃龍龜]/u;
  const TITLE_SIMPLIFIED_ONLY_RE =
    /[体标题亿赌苹旧机换这个们为说时会来对发开关见现经过还进与无学应该点让从样东乐云电话脑备测评区间门问网线车书买卖广实业动传图国场报导专将属岁归历气决爱独环产画异证议论设计视频繁词请谢谁变丰贝财货贵费资购赛转轮轻较载输农连运达选边医铁错钱银录键镜长闪闭阴阳际离难双响页顶顺须领头颜愿类显风飞饭饮养馆马验惊鱼鸟黄龙龟]/u;
  const TITLE_PRODUCT_MODIFIER_RE =
    /^(?:mini|pro|max|ultra|air|plus|lite|nano|studio|se|fe|gt|ti|xt|gb|tb|mb|kb|hz|khz|mhz|ghz|fps|mm|cm|kg|vs|ver|ep|no|vol|pt)$/i;
  const TITLE_LATIN_TOKEN_RE = /[A-Za-z0-9]+(?:[.'-][A-Za-z0-9]+)*/g;

  function countMatches(text, regex) {
    const matches = text.match(regex);
    return matches ? matches.length : 0;
  }

  function classifyLatinTokens(text) {
    const rawTokens = text.match(TITLE_LATIN_TOKEN_RE) || [];
    const tokens = [];
    for (const raw of rawTokens) {
      if (!/[A-Za-z]/.test(raw)) {
        tokens.push({ raw, kind: "number" });
        continue;
      }
      const compact = raw.replace(/[.'-]/g, "");
      if (/\d/.test(compact)) {
        tokens.push({ raw, kind: "model" });
      } else if (/^(?:[a-z]+[A-Z]|[A-Z][a-z]+[A-Z])[A-Za-z]*$/.test(compact)) {
        tokens.push({ raw, kind: "brand" });
      } else if (/^[A-Z]{2,}$/.test(compact) && compact.length <= 6) {
        tokens.push({ raw, kind: "acronym" });
      } else if (compact.length === 1) {
        tokens.push({ raw, kind: "single" });
      } else {
        tokens.push({ raw, kind: "word", letters: compact.length, rawWord: compact });
      }
    }

    const hasBrandOrNumber = tokens.some(
      (token) => token.kind === "brand" || token.kind === "model" || token.kind === "number"
    );
    const allCapsWords = tokens.filter((t) => /^[A-Z]{2,}$/.test(t.rawWord || ""));
    const hasAllCapsPhrase = allCapsWords.length >= 3;

    let translatableWords = 0;
    let translatableChars = 0;
    let hasLowercaseWord = false;
    let hasBrandOrModelToken = tokens.some(
      (token) =>
        token.kind === "brand" ||
        token.kind === "model" ||
        (token.kind === "acronym" && !hasAllCapsPhrase)
    );

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.kind === "acronym" && hasAllCapsPhrase) {
        translatableWords++;
        translatableChars += token.raw.replace(/[^A-Za-z]/g, "").length;
        continue;
      }
      if (token.kind !== "word") {
        continue;
      }
      const prev = tokens[i - 1];
      const next = tokens[i + 1];
      const adjacentBrandContext =
        hasBrandOrNumber ||
        (prev && prev.kind !== "word") ||
        (next && next.kind !== "word");
      if (TITLE_PRODUCT_MODIFIER_RE.test(token.rawWord) && adjacentBrandContext) {
        hasBrandOrModelToken = true;
        continue;
      }
      if (/^[a-z]{2,}$/.test(token.rawWord)) {
        hasLowercaseWord = true;
      }
      translatableWords++;
      translatableChars += token.letters;
    }

    return {
      translatableWords,
      translatableChars,
      hasLowercaseWord,
      hasBrandOrModelToken
    };
  }

  function analyzeTitleScripts(text) {
    const sample = String(text || "").trim();
    return {
      sample,
      hasLetters: /\p{L}/u.test(sample),
      hanCount: countMatches(sample, /\p{Script=Han}/gu),
      kanaCount: countMatches(sample, /[\u3040-\u309f\u30a0-\u30ff\u31f0-\u31ff]/gu),
      hangulCount: countMatches(sample, /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/gu),
      cyrillicCount: countMatches(sample, /\p{Script=Cyrillic}/gu),
      arabicCount: countMatches(sample, /\p{Script=Arabic}/gu),
      devanagariCount: countMatches(sample, /\p{Script=Devanagari}/gu),
      otherNonLatinCount: countMatches(sample, /[\p{Script=Thai}\p{Script=Greek}\p{Script=Hebrew}]/gu),
      latin: classifyLatinTokens(sample)
    };
  }

  function targetDominatesLatin(targetScriptCount, latin) {
    if (latin.translatableWords === 0) {
      return true;
    }
    if (latin.hasLowercaseWord) {
      return false;
    }
    return (
      targetScriptCount >= 6 &&
      latin.translatableWords <= 3 &&
      latin.translatableChars <= targetScriptCount * 2.5
    );
  }

  function hasForeignLatinProse(text, targetLanguage) {
    const target = normalizeLanguageCode(targetLanguage);
    const info = analyzeTitleScripts(text);
    if (!info.hasLetters || info.latin.translatableWords === 0) {
      return false;
    }
    if (target === "zh-cn" || target === "zh-tw") {
      return !targetDominatesLatin(info.hanCount, info.latin);
    }
    if (target === "ja") {
      return !targetDominatesLatin(info.kanaCount + info.hanCount, info.latin);
    }
    if (target === "ko") {
      return !targetDominatesLatin(info.hangulCount, info.latin);
    }
    if (target === "ru") {
      return !targetDominatesLatin(info.cyrillicCount, info.latin);
    }
    if (target === "ar") {
      return !targetDominatesLatin(info.arabicCount, info.latin);
    }
    if (target === "hi") {
      return !targetDominatesLatin(info.devanagariCount, info.latin);
    }
    return false;
  }

  function isSameLanguageTitle(text, targetLanguage) {
    const info = analyzeTitleScripts(text);
    if (!info.hasLetters) {
      return true;
    }
    const target = normalizeLanguageCode(targetLanguage);
    if (target === "zh-cn" || target === "zh-tw") {
      if (
        info.kanaCount > 0 ||
        info.hangulCount > 0 ||
        info.cyrillicCount > 0 ||
        info.arabicCount > 0 ||
        info.devanagariCount > 0 ||
        info.otherNonLatinCount > 0
      ) {
        return false;
      }
      if (target === "zh-cn" && TITLE_TRADITIONAL_ONLY_RE.test(info.sample)) {
        return false;
      }
      if (target === "zh-tw" && TITLE_SIMPLIFIED_ONLY_RE.test(info.sample)) {
        return false;
      }
      if (info.hanCount === 0) {
        return info.latin.translatableWords === 0 && info.latin.hasBrandOrModelToken;
      }
      return targetDominatesLatin(info.hanCount, info.latin);
    }
    if (target === "ja") {
      if (
        info.hangulCount > 0 ||
        info.cyrillicCount > 0 ||
        info.arabicCount > 0 ||
        info.devanagariCount > 0 ||
        info.otherNonLatinCount > 0
      ) {
        return false;
      }
      if (info.kanaCount === 0) {
        return (
          info.hanCount === 0 && info.latin.translatableWords === 0 && info.latin.hasBrandOrModelToken
        );
      }
      return targetDominatesLatin(info.kanaCount + info.hanCount, info.latin);
    }
    if (target === "ko") {
      if (
        info.kanaCount > 0 ||
        info.cyrillicCount > 0 ||
        info.arabicCount > 0 ||
        info.devanagariCount > 0 ||
        info.otherNonLatinCount > 0
      ) {
        return false;
      }
      if (info.hangulCount === 0) {
        return (
          info.hanCount === 0 && info.latin.translatableWords === 0 && info.latin.hasBrandOrModelToken
        );
      }
      if (info.hanCount > 3 && info.hanCount >= info.hangulCount) {
        return false;
      }
      return targetDominatesLatin(info.hangulCount, info.latin);
    }
    if (target === "ru" || target === "ar" || target === "hi") {
      const targetCount =
        target === "ru"
          ? info.cyrillicCount
          : target === "ar"
            ? info.arabicCount
            : info.devanagariCount;
      const otherScripts =
        info.hanCount +
        info.kanaCount +
        info.hangulCount +
        info.otherNonLatinCount +
        (target !== "ru" ? info.cyrillicCount : 0) +
        (target !== "ar" ? info.arabicCount : 0) +
        (target !== "hi" ? info.devanagariCount : 0);
      if (otherScripts > 0 || targetCount === 0) {
        return false;
      }
      return targetDominatesLatin(targetCount, info.latin);
    }
    if (
      info.hanCount > 0 ||
      info.kanaCount > 0 ||
      info.hangulCount > 0 ||
      info.cyrillicCount > 0 ||
      info.arabicCount > 0 ||
      info.devanagariCount > 0 ||
      info.otherNonLatinCount > 0
    ) {
      return false;
    }
    return target === "en" && info.latin.translatableWords === 0 && info.latin.hasBrandOrModelToken;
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
    playerSettingsMenuIsVisible,
    analyzeTitleScripts,
    hasForeignLatinProse,
    isSameLanguageTitle
  });
})();
