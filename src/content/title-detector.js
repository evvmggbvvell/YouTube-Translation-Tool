(function () {
  "use strict";

  const browseRoots = {
    home: "ytd-browse[page-subtype='home'] ytd-rich-grid-renderer",
    subscriptions: "ytd-browse[page-subtype='subscriptions']",
    history: "ytd-browse[page-subtype='history'] ytd-item-section-renderer > #contents",
    downloads: "ytd-browse:not([page-subtype]) ytd-rich-grid-renderer",
    search: "ytd-search[page-subtype='search'], ytd-search",
    channel: "ytd-browse[page-subtype='channels']",
    playlist:
      "ytd-browse[page-subtype='playlist'], ytd-browse:has(ytd-playlist-video-list-renderer)",
    library:
      "ytd-browse[page-subtype='you'], ytd-browse[page-subtype='playlists'], ytd-browse[page-subtype='library'], ytd-browse:not([page-subtype])"
  };
  const watchRoot = "ytd-watch-flexy";
  const browseCard =
    "ytd-rich-item-renderer, ytd-rich-grid-media, ytd-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer, yt-lockup-view-model, yt-video-lockup-view-model";
  const sidebarCard = "ytd-compact-video-renderer, yt-lockup-view-model";
  const playlistPanel = "ytd-playlist-panel-renderer";
  const playlistRow = "ytd-playlist-panel-video-renderer, yt-lockup-view-model";
  const miniplayerBar = "ytd-miniplayer-info-bar";
  const miniplayerTitle = ".ytdMiniplayerInfoBarTitle .ytAttributedStringHost";
  const miniplayerPlaylistName =
    ".ytdMiniplayerInfoBarSubtitle .ytdMiniplayerInfoBarSubtitleText";
  const miniplayerRow = "ytd-playlist-panel-video-renderer[within-miniplayer]";
  const playlistCard =
    "ytd-playlist-renderer, ytd-grid-playlist-renderer, ytd-compact-playlist-renderer, ytd-radio-renderer, ytd-compact-radio-renderer";
  const playlistHeading =
    "yt-page-header-view-model h1, ytd-playlist-sidebar-primary-info-renderer h1#title a[href], ytd-playlist-header-renderer #title yt-formatted-string";
  const playlistPanelHeading = "a[href*='/playlist?']";
  const playlistNextTitle =
    "#next-video-title yt-formatted-string, #next-video-title > span:not(#next-label), .next-video-title";
  const playlistShelfTitle = "ytd-shelf-renderer h2 a[href] #title";
  const lockupTitle = "a.ytLockupMetadataViewModelTitle, a.yt-lockup-metadata-view-model__title";
  const featured = "ytd-channel-video-player-renderer";
  const featuredTitle = featured + " #title a[href]";
  const cardTitle =
    "#video-title, a#video-title-link, a#playlist-title, yt-lockup-metadata-view-model h3 a[href], yt-video-lockup-view-model h3 a[href], " +
    lockupTitle;
  const downloadTitle =
    "ytd-rich-grid-media a#video-title-link[href] > yt-formatted-string#video-title";
  const shortsCard =
    "ytm-shorts-lockup-view-model-v2, ytm-shorts-lockup-view-model, ytd-reel-item-renderer, ytd-rich-grid-slim-media, ytd-rich-grid-media, ytd-video-renderer, ytd-grid-video-renderer, yt-lockup-view-model, yt-video-lockup-view-model";
  const shortsTitle =
    "h3.shortsLockupViewModelHostMetadataTitle a[href], a.shortsLockupViewModelHostOutsideMetadataEndpoint[href], ytm-shorts-lockup-view-model-v2 h3 a[href], ytm-shorts-lockup-view-model h3 a[href], ytd-reel-item-renderer #video-title";
  const mainTitle =
    "ytd-watch-metadata #title h1 yt-formatted-string, ytd-video-primary-info-renderer h1.title yt-formatted-string";
  const playerTopTitle =
    "#movie_player .ytp-fullscreen-metadata yt-player-overlay-video-details-renderer h2, #movie_player .ytp-chrome-top .ytp-title-text a.ytp-title-link";
  const adContainer =
    "ytd-ad-slot-renderer, ytd-promoted-video-renderer, ytd-search-pyv-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer, video-display-compact-buttoned-layout-view-model";
  const adMarker = "feed-ad-metadata-view-model, ad-badge-view-model, badge-shape.ytBadgeShapeAd";
  const collectionThumbnail =
    "yt-collection-thumbnail-view-model, yt-collections-stack, ytd-playlist-thumbnail, yt-collection-thumbnail";
  const nonTitleContent =
    "[hidden], [aria-hidden='true'], [inert], button, [role='button'], [role='img'], script, style, svg, yt-icon, badge-shape, ytd-badge-supported-renderer, ytd-menu-renderer";

  function titleNodes(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes = [];
    const queueTitle = element.closest(miniplayerRow);
    const compactPlayerTitle =
      queueTitle ||
      element.closest(miniplayerBar) ||
      element.closest("#movie_player .ytp-fullscreen-metadata");
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const excluded = node.parentElement.closest(nonTitleContent);
      if (
        !excluded ||
        (compactPlayerTitle && !element.contains(excluded)) ||
        (queueTitle && excluded === element)
      ) {
        nodes.push(node);
      }
    }
    return nodes;
  }

  function titleText(element) {
    return titleNodes(element)
      .map((node) => node.data)
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  }

  function downloadOriginalText(element, text) {
    // CSS 省略不改变 DOM，实际带省略号的文字才需要核对标题属性。
    const ellipsis = /(?:…|\.{3})$/u;
    if (!ellipsis.test(text)) {
      return text;
    }
    const prefix = text.replace(ellipsis, "").trimEnd();
    const full = element.parentElement.getAttribute("title")?.replace(/\s+/g, " ").trim();
    return prefix && full?.startsWith(prefix) && full.length > prefix.length && !ellipsis.test(full)
      ? full
      : "";
  }

  function shortsOriginalText(element, text, page) {
    // Shorts 优先使用完整标题；其他页面若 DOM 文本本身被字面截断且找不到完整 title 属性则跳过。
    // 首页 Shorts 卡片常由服务端直接截断并同步写入 title 属性（或原标题本身以省略号结尾），
    // 且标题缓存键包含原文，回退到当前可见文本不会污染完整标题缓存。
    const ellipsis = /(?:…|\.{3})$/u;
    if (!ellipsis.test(text)) {
      return text;
    }
    const prefix = text.replace(ellipsis, "").trimEnd();
    if (!prefix) {
      return "";
    }
    for (const candidate of [element, element.closest("a[href]"), element.closest("h3")]) {
      const full = (candidate?.getAttribute("title") || "").replace(/\s+/g, " ").trim();
      if (full.startsWith(prefix) && full.length > prefix.length && !ellipsis.test(full)) {
        return full;
      }
    }
    return page?.pageType === "home" ? text : "";
  }

  function titleLink(element, owner) {
    const metadata = element.closest("yt-lockup-metadata-view-model");
    if (element.matches(lockupTitle) && !owner.contains(metadata)) {
      return null;
    }

    // 标题链接优先。旧版侧栏的标题在同一卡片的详情链接内。
    const link = element.closest("a[href]");
    if (
      !link ||
      !owner.contains(link) ||
      (metadata && !metadata.contains(link) && !link.contains(metadata))
    ) {
      return null;
    }
    // 有歧义或格式错误的链接不作为视频证据。
    return URL.parse(link.getAttribute("href"), location.href);
  }

  function cardVideoId(element, owner, playlistId) {
    const url = titleLink(element, owner);
    const linkedList = url?.searchParams.get("list");
    if (playlistId && linkedList !== null && linkedList !== playlistId) {
      return null;
    }
    return YTT.Utils.youtubeWatchId(url);
  }

  function miniplayerRowId(row) {
    const endpoints = row.querySelectorAll("a#wc-endpoint[href]");
    return endpoints.length === 1 ? cardVideoId(endpoints[0], row, null) : null;
  }

  function readMiniplayerTitle(owner) {
    const requestId = crypto.randomUUID();
    let source;
    function receive(event) {
      if (
        event.target !== owner ||
        typeof event.detail !== "string" ||
        event.detail.length > 4096
      ) {
        return;
      }
      try {
        const sample = JSON.parse(event.detail);
        if (
          sample?.requestId === requestId &&
          typeof sample.videoId === "string" &&
          /^[\w-]{11}$/.test(sample.videoId) &&
          typeof sample.title === "string" &&
          sample.title.length <= 500
        ) {
          const title = sample.title.replace(/\s+/g, " ").trim();
          const playlistId =
            typeof sample.playlistId === "string" && /^[\w-]{2,128}$/.test(sample.playlistId)
              ? sample.playlistId
              : "";
          if (title) {
            source = playlistId
              ? { videoId: sample.videoId, title, playlistId }
              : { videoId: sample.videoId, title };
          }
        }
      } catch {
        // 页面事件属于不可信输入。
      }
    }
    owner.addEventListener("ytt-miniplayer-title-response", receive);
    try {
      owner.dispatchEvent(
        new CustomEvent("ytt-miniplayer-title-request", { bubbles: true, detail: requestId })
      );
    } finally {
      owner.removeEventListener("ytt-miniplayer-title-response", receive);
    }
    return source;
  }

  function miniplayerPlaylistId(owner) {
    const fromPlayer = readMiniplayerTitle(owner)?.playlistId;
    if (fromPlayer) {
      return fromPlayer;
    }
    const listIds = new Set();
    for (const row of document.querySelectorAll(miniplayerRow)) {
      const anchor = row.querySelector("a#wc-endpoint[href]");
      const list =
        anchor && URL.parse(anchor.getAttribute("href"), location.href)?.searchParams.get("list");
      if (list && /^[\w-]{2,128}$/.test(list)) {
        listIds.add(list);
      }
    }
    return listIds.size === 1 ? [...listIds][0] : null;
  }

  function hasMiniplayerTitles(root = document, includeQueue = true) {
    const selector = includeQueue ? `${miniplayerBar}, ${miniplayerRow}` : miniplayerBar;
    return Boolean(root.closest?.(selector) || root.querySelector(selector));
  }

  function isVisible(element, includeOutsideViewport) {
    if (
      !element.checkVisibility({
        checkOpacity: true,
        checkVisibilityCSS: true,
        contentVisibilityAuto: !includeOutsideViewport
      })
    ) {
      return false;
    }

    const range = document.createRange();
    range.selectNodeContents(element);
    return Array.from(range.getClientRects()).some((rect) => {
      let left = includeOutsideViewport ? rect.left : Math.max(rect.left, 0);
      let top = includeOutsideViewport ? rect.top : Math.max(rect.top, 0);
      let right = includeOutsideViewport
        ? rect.right
        : Math.min(rect.right, document.documentElement.clientWidth);
      let bottom = includeOutsideViewport
        ? rect.bottom
        : Math.min(rect.bottom, document.documentElement.clientHeight);
      for (
        let ancestor = element;
        ancestor && right > left && bottom > top;
        ancestor = ancestor.parentElement
      ) {
        if (ancestor === document.body || ancestor === document.documentElement) {
          break;
        }
        const style = getComputedStyle(ancestor);
        if (
          style.display === "inline" ||
          style.display === "contents" ||
          (style.overflowX === "visible" && style.overflowY === "visible")
        ) {
          continue;
        }
        const box = ancestor.getBoundingClientRect();
        const scrolls = /^(auto|scroll|overlay)$/;
        const scrollX =
          scrolls.test(style.overflowX) ||
          ancestor.matches(
            "yt-horizontal-list-renderer, yt-horizontal-list-renderer #items, yt-horizontal-list-renderer #scroll-container, horizontal-shelf-view-model, .ytwHorizontalShelfViewModelHorizontalContainer"
          );
        if (style.overflowX !== "visible" && !(includeOutsideViewport && scrollX)) {
          const clipLeft = box.left + ancestor.clientLeft;
          left = Math.max(left, clipLeft);
          right = Math.min(right, clipLeft + ancestor.clientWidth);
        }
        if (
          style.overflowY !== "visible" &&
          !(includeOutsideViewport && scrolls.test(style.overflowY))
        ) {
          const clipTop = box.top + ancestor.clientTop;
          top = Math.max(top, clipTop);
          bottom = Math.min(bottom, clipTop + ancestor.clientHeight);
        }
      }
      return right > left && bottom > top;
    });
  }

  function route() {
    return YTT.Utils.videoTitleRoute(new URL(location.href));
  }

  function shortsSupportedPage(page) {
    return Boolean(
      page &&
      (page.pageType === "search" ||
        page.pageType === "home" ||
        page.pageType === "subscriptions" ||
        page.pageType === "history" ||
        (page.pageType === "channel" &&
          /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/featured)?\/?$/.test(page.key)) ||
        (page.pageType === "library" && /^\/feed\/you\/?$/.test(page.key)))
    );
  }

  function isAdNode(element, owner) {
    return Boolean(
      element.closest(adContainer) || owner?.closest(adContainer) || owner?.querySelector(adMarker)
    );
  }

  function ownerPlaylistId(owner) {
    for (const link of owner.querySelectorAll("a[href*='/playlist?']")) {
      const parsed = YTT.Utils.videoTitleRoute(URL.parse(link.getAttribute("href"), location.href));
      if (parsed?.pageType === "playlist" && parsed.playlistId) {
        return parsed.playlistId;
      }
    }
    return null;
  }

  function playlistUnit(
    element,
    page = YTT.Utils.playlistDescriptionRoute(new URL(location.href))
  ) {
    if (
      !page ||
      !element?.isConnected ||
      element.closest("[hidden], [inert], [aria-hidden='true']")
    ) {
      return null;
    }
    if (page.pageType === "channel" && element.matches(playlistShelfTitle)) {
      const scope = element.closest("ytd-shelf-renderer");
      const heading = element.closest("h2")?.parentElement;
      const header = heading?.closest(".grid-subheader");
      const list = YTT.Utils.videoTitleRoute(titleLink(element, scope));
      if (
        list?.pageType === "playlist" &&
        scope.closest(browseRoots.channel) &&
        header?.parentElement === scope.querySelector(":scope > #dismissible") &&
        header.nextElementSibling?.id === "contents"
      ) {
        return {
          scope,
          heading,
          description: header.querySelector(":scope > yt-formatted-string#subtitle"),
          playlistId: list.playlistId,
          routeKey: page.key
        };
      }
    }
    if (page.pageType === "playlist" && element.matches("yt-page-header-view-model h1")) {
      const heading = element.closest("yt-dynamic-text-view-model");
      const scope = heading?.closest("yt-page-header-view-model");
      if (
        !heading?.parentElement.matches(".ytPageHeaderViewModelHeadlineInfo") ||
        !scope.closest(browseRoots.playlist) ||
        !isVisible(element, true)
      ) {
        return null;
      }
      const description = [
        ...scope.querySelectorAll(
          ".ytPageHeaderViewModelHeadlineInfo > yt-description-preview-view-model"
        )
      ].find((node) => node.checkVisibility({ visibilityProperty: true }));
      const actions = [
        ...scope.querySelectorAll(
          ".ytPageHeaderViewModelHeadlineInfo > yt-flexible-actions-view-model"
        )
      ].find((node) => node.checkVisibility({ visibilityProperty: true }));
      const lists = [...(actions?.querySelectorAll("a[href]") || [])].map((link) =>
        URL.parse(link.getAttribute("href"), location.href)?.searchParams.get("list")
      );
      if (lists.some((id) => id && id !== page.playlistId)) {
        return null;
      }
      return {
        scope,
        heading,
        description,
        playlistId: page.playlistId,
        routeKey: page.key
      };
    }
    return null;
  }

  function playlistUnits() {
    const page = YTT.Utils.playlistDescriptionRoute(new URL(location.href));
    if (!page) {
      return [];
    }
    const selector =
      page.pageType === "channel" ? playlistShelfTitle : "yt-page-header-view-model h1";
    return [...document.querySelectorAll(selector)]
      .filter((element) => isVisible(element, true))
      .map((element) => playlistUnit(element, page))
      .filter(Boolean);
  }

  function playlistNameIdentity(element, page) {
    if (isAdNode(element, null)) {
      return null;
    }
    const browseRoot = browseRoots[page.pageType];
    if (
      page.pageType === "channel" &&
      element.closest(browseRoot) &&
      element.matches(playlistShelfTitle)
    ) {
      const owner = element.closest("ytd-shelf-renderer");
      const list = YTT.Utils.videoTitleRoute(titleLink(element, owner));
      return list?.pageType === "playlist" ? { owner, playlistId: list.playlistId } : null;
    }
    if (page.pageType === "playlist" && element.matches(playlistHeading)) {
      if (
        element
          .closest("yt-dynamic-text-view-model")
          ?.parentElement.matches(".ytPageHeaderViewModelHeadlineInfo") &&
        !playlistUnit(element, page)
      ) {
        return null;
      }
      const owner = element.closest(browseRoot);
      return owner && { owner, playlistId: page.playlistId };
    }

    const panel = element.closest(playlistPanel);
    if (panel && !element.closest(playlistRow) && element.matches(playlistPanelHeading)) {
      const list = YTT.Utils.videoTitleRoute(titleLink(element, panel));
      if (
        element.closest(watchRoot)?.getAttribute("video-id") === page.videoId &&
        list?.pageType === "playlist" &&
        list.playlistId === page.playlistId
      ) {
        return {
          owner: panel,
          playlistId: list.playlistId,
          ...(panel.hasAttribute("collapsed") ? { noToggle: true } : {})
        };
      }
    }

    if (
      !element.matches(cardTitle) ||
      !element.closest(browseRoot || "#secondary #related") ||
      (page.pageType === "watch" &&
        element.closest(watchRoot)?.getAttribute("video-id") !== page.videoId)
    ) {
      return null;
    }
    const owner = element.closest(playlistCard + ", yt-lockup-view-model");
    if (!owner || isAdNode(element, owner)) {
      return null;
    }
    const url = titleLink(element, owner);
    const list = YTT.Utils.videoTitleRoute(url);
    const hasCollection = Boolean(
      owner.matches(playlistCard) || owner.querySelector(collectionThumbnail)
    );
    const playlistId = list?.playlistId || (hasCollection ? ownerPlaylistId(owner) : null);
    if (playlistId && (list?.pageType === "playlist" || hasCollection)) {
      const isMix = Boolean(
        owner.matches("ytd-radio-renderer, ytd-compact-radio-renderer") ||
        /^RD/.test(playlistId) ||
        url?.searchParams.get("start_radio") === "1"
      );
      return isMix ? { owner, playlistId, isMix: true } : { owner, playlistId };
    }
    return null;
  }

  function playlistNextVideo(panel, page, element) {
    const rows = Array.from(panel.querySelectorAll("ytd-playlist-panel-video-renderer"));
    if (!rows.length) {
      return null;
    }
    let selectedIndex = rows.findIndex((row) => row.hasAttribute("selected"));
    if (selectedIndex < 0) {
      selectedIndex = rows.findIndex((row) => {
        const anchor = row.querySelector("a#wc-endpoint[href]");
        return anchor && cardVideoId(anchor, row, page.playlistId) === page.videoId;
      });
    }
    function readRow(row) {
      if (!row) {
        return null;
      }
      const anchor = row.querySelector("a#wc-endpoint[href]");
      const videoId = anchor && cardVideoId(anchor, row, page.playlistId);
      const titleEl = row.querySelector("#video-title");
      const attrTitle = titleEl?.getAttribute("title")?.replace(/\s+/g, " ").trim();
      const originalTitle = attrTitle || (titleEl ? titleText(titleEl) : "");
      return videoId && originalTitle ? { videoId, originalTitle } : null;
    }
    const targetTitle =
      element?.getAttribute("title")?.replace(/\s+/g, " ").trim() ||
      (element ? titleText(element) : "");
    const sequential = selectedIndex >= 0 ? readRow(rows[selectedIndex + 1]) : null;
    if (sequential && (!targetTitle || sequential.originalTitle === targetTitle)) {
      return sequential;
    }
    // 随机播放、循环回到首项或跳过不可用视频时，按标题精确匹配非当前播放行。
    if (targetTitle) {
      const matches = rows
        .filter((_, index) => index !== selectedIndex)
        .map(readRow)
        .filter((item) => item && item.originalTitle === targetTitle);
      if (matches.length === 1) {
        return matches[0];
      }
    }
    return sequential;
  }

  function identify(element, page, titleType) {
    // 队列收起或被滚动容器裁剪时，已连接标题仍可核验身份。
    const isMiniQueue = titleType === "miniplayer-queue";
    if (
      !page ||
      !element.isConnected ||
      (!isMiniQueue && element.closest("[hidden], [inert], [aria-hidden='true']"))
    ) {
      return null;
    }
    const miniRow = element.closest(miniplayerRow);
    if (titleType === "miniplayer-playlist") {
      if (
        route()?.key !== page.key ||
        !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      ) {
        return null;
      }
      const owner = element.closest(miniplayerBar);
      if (
        !owner ||
        !element.matches(miniplayerPlaylistName) ||
        (!owner.classList.contains("ytdMiniplayerInfoBarHasPlaylistData") &&
          !owner.querySelector(".ytdMiniplayerInfoBarPlaylistIndex"))
      ) {
        return null;
      }
      const playlistId = miniplayerPlaylistId(owner);
      if (!playlistId) {
        return null;
      }
      const isMix = /^RD/.test(playlistId);
      return {
        owner: element,
        playlistId,
        ...(isMix ? { isMix: true } : {}),
        miniplayer: true,
        noToggle: true
      };
    }
    if (isMiniQueue || titleType === "miniplayer") {
      if (route()?.key !== page.key) {
        return null;
      }
      if (isMiniQueue) {
        const videoId = miniRow && element.matches("#video-title") && miniplayerRowId(miniRow);
        const titleAnchor = element.closest("a[href]");
        return videoId && (!titleAnchor || cardVideoId(element, miniRow, null) === videoId)
          ? { owner: miniRow, videoId, miniplayer: true }
          : null;
      }
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
        return null;
      }
      const owner = element.closest(miniplayerBar);
      const source = owner && element.matches(miniplayerTitle) && readMiniplayerTitle(owner);
      if (
        source &&
        Array.from(document.querySelectorAll(`${miniplayerRow}[selected]`)).every(
          (row) => miniplayerRowId(row) === source.videoId
        )
      ) {
        return { owner, videoId: source.videoId, nativeTitle: source.title, miniplayer: true };
      }
      return null;
    }
    if (miniRow) {
      return null;
    }
    if (titleType === "playlist-name") {
      return playlistNameIdentity(element, page);
    }
    if (titleType === "playlist-next") {
      const panel = element.closest(playlistPanel);
      const watchEl = panel?.closest(watchRoot);
      const rootList = panel?.getAttribute("playlist-id");
      if (
        page.pageType !== "watch" ||
        !page.playlistId ||
        !panel ||
        !panel.hasAttribute("collapsed") ||
        element.closest(playlistRow) ||
        watchEl?.getAttribute("video-id") !== page.videoId ||
        (rootList && rootList !== page.playlistId) ||
        !element.matches(playlistNextTitle)
      ) {
        return null;
      }
      const next = playlistNextVideo(panel, page, element);
      if (!next) {
        return null;
      }
      return {
        owner: element,
        videoId: next.videoId,
        nativeTitle: next.originalTitle,
        noToggle: true
      };
    }
    if (titleType === "shorts") {
      const browseRoot = browseRoots[page.pageType];
      if (
        !shortsSupportedPage(page) ||
        !browseRoot ||
        !element.closest(browseRoot) ||
        (!element.matches(shortsTitle) && !element.matches(cardTitle)) ||
        isAdNode(element, null) ||
        element.closest(
          "ytd-channel-renderer, yt-page-header-view-model, ytd-playlist-renderer, ytd-grid-playlist-renderer, ytd-compact-playlist-renderer, ytd-radio-renderer, ytd-compact-radio-renderer"
        )
      ) {
        return null;
      }
      const owner =
        element.closest("ytm-shorts-lockup-view-model-v2") || element.closest(shortsCard);
      if (!owner || isAdNode(element, owner)) {
        return null;
      }
      const shortId = YTT.Utils.youtubeShortsId(titleLink(element, owner));
      return shortId ? { owner, videoId: shortId } : null;
    }
    if (titleType === "player-title") {
      const watchEl = element.closest(watchRoot);
      const player = element.closest("#movie_player");
      const inFullscreen = Boolean(
        document.fullscreenElement ||
        player?.classList.contains("ytp-fullscreen") ||
        watchEl?.hasAttribute("fullscreen")
      );
      if (
        page.pageType !== "watch" ||
        !watchEl ||
        !player ||
        watchEl.getAttribute("video-id") !== page.videoId ||
        !element.matches(playerTopTitle) ||
        !inFullscreen
      ) {
        return null;
      }
      const href = element.getAttribute("href");
      if (href) {
        const linkedId = YTT.Utils.youtubeWatchId(URL.parse(href, location.href));
        if (linkedId && linkedId !== page.videoId) {
          return null;
        }
      }
      const owner =
        element.closest(".ytp-fullscreen-metadata") || element.closest(".ytp-title") || player;
      return { owner, videoId: page.videoId, noToggle: true };
    }
    if (titleType === "main") {
      const owner = element.closest(watchRoot);
      // SPA 切换时 URL 可能先更新，等页面播放器布局的 video-id 同步再采集。
      if (
        page.pageType === "watch" &&
        owner?.getAttribute("video-id") === page.videoId &&
        element.matches(mainTitle) &&
        element.closest("#primary, #primary-inner")
      ) {
        return { owner, videoId: page.videoId };
      }
      return null;
    }
    const isFeatured = page.pageType === "channel" && element.matches(featuredTitle);
    if (
      (!isFeatured && !element.matches(cardTitle)) ||
      isAdNode(element, null) ||
      element.closest(
        "ytd-rich-shelf-renderer[is-shorts], ytd-channel-renderer, yt-page-header-view-model, ytd-playlist-renderer, ytd-grid-playlist-renderer, ytd-radio-renderer, ytd-compact-radio-renderer"
      )
    ) {
      return null;
    }

    let owner;
    const browseRoot = browseRoots[page.pageType];
    if (titleType === "card" && browseRoot && element.closest(browseRoot)) {
      owner = element.closest(isFeatured ? featured : browseCard);
    } else if (
      page.pageType === "watch" &&
      element.closest(watchRoot)?.getAttribute("video-id") === page.videoId
    ) {
      if (titleType === "playlist" && page.playlistId && element.closest(playlistPanel)) {
        owner = element.closest(playlistRow);
      } else if (
        titleType === "sidebar" &&
        element.closest("#secondary #related") &&
        !element.closest(playlistPanel)
      ) {
        owner = element.closest(sidebarCard);
      }
    }
    if (!owner || isAdNode(element, owner)) {
      return null;
    }
    const listId =
      titleType === "playlist" || page.pageType === "playlist" ? page.playlistId : null;
    const rootList =
      listId &&
      owner
        ?.closest(page.pageType === "playlist" ? browseRoot : playlistPanel)
        ?.getAttribute("playlist-id");
    if ((rootList && rootList !== listId) || (owner && playlistNameIdentity(element, page))) {
      return null;
    }
    const videoId = owner && cardVideoId(element, owner, listId);
    return videoId ? { owner, videoId } : null;
  }

  function detect(
    page = route(),
    {
      includeMainOutsideViewport = false,
      includeLoaded = false,
      restoreQueue = false,
      queueRows
    } = {}
  ) {
    const records = new Map();
    function collect(root, selector, titleType, scopes = document.querySelectorAll(root)) {
      for (const scope of scopes) {
        for (const element of scope.querySelectorAll(selector)) {
          if (
            titleType === "miniplayer-queue" &&
            !restoreQueue &&
            element.closest("[hidden], [inert], [aria-hidden='true']")
          ) {
            continue;
          }
          const identity = identify(element, page, titleType);
          if (!identity || records.get(identity.owner)?.visible) {
            continue;
          }
          const visible = isVisible(element, false);
          if (!visible && records.has(identity.owner)) {
            continue;
          }
          if (
            !visible &&
            !(restoreQueue && titleType === "miniplayer-queue") &&
            !(
              titleType === "main" &&
              includeMainOutsideViewport &&
              element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
            ) &&
            titleType !== "player-title" &&
            !(includeLoaded && isVisible(element, true))
          ) {
            continue;
          }
          const text = titleText(element);
          if (identity.nativeTitle && text !== identity.nativeTitle) {
            continue;
          }
          const originalText =
            page.pageType === "downloads" && titleType === "card"
              ? downloadOriginalText(element, text)
              : titleType === "shorts"
                ? shortsOriginalText(element, text, page)
                : text;
          if (!originalText) {
            continue;
          }
          records.set(
            identity.owner,
            Object.freeze({
              ...identity,
              originalText,
              ...(text !== originalText ? { displayText: text } : {}),
              element,
              pageType: page.pageType,
              titleType,
              routeKey: page.key,
              visible
            })
          );
          if (titleType === "main") {
            return;
          }
        }
      }
    }

    if (queueRows) {
      collect(miniplayerRow, "#video-title", "miniplayer-queue", queueRows);
      return [...records.values()];
    }
    const browseRoot = browseRoots[page?.pageType];
    if (page?.pageType === "downloads") {
      collect(browseRoot, downloadTitle, "card");
    } else if (browseRoot) {
      if (page.pageType === "playlist") {
        collect(browseRoot, playlistHeading, "playlist-name");
      } else if (
        (page.pageType !== "library" || /^\/feed\/playlists\/?$/.test(page.key)) &&
        page.pageType !== "history"
      ) {
        const names =
          page.pageType === "channel" ? cardTitle + ", " + playlistShelfTitle : cardTitle;
        collect(browseRoot, names, "playlist-name");
      }
      const selector = page.pageType === "channel" ? cardTitle + ", " + featuredTitle : cardTitle;
      collect(browseRoot, selector, "card");
      if (shortsSupportedPage(page)) {
        collect(browseRoot, shortsTitle + ", " + cardTitle, "shorts");
      }
    } else if (page?.pageType === "watch") {
      collect(watchRoot, mainTitle, "main");
      collect(watchRoot, playerTopTitle, "player-title");
      if (page.playlistId) {
        collect(watchRoot + " " + playlistPanel, playlistPanelHeading, "playlist-name");
        collect(watchRoot + " " + playlistPanel, playlistNextTitle, "playlist-next");
        collect(watchRoot + " " + playlistPanel, cardTitle, "playlist");
      }
      collect(watchRoot + " #secondary #related", cardTitle, "playlist-name");
      collect(watchRoot + " #secondary #related", cardTitle, "sidebar");
    }
    if (page) {
      collect(miniplayerBar, miniplayerTitle, "miniplayer");
      collect(miniplayerBar, miniplayerPlaylistName, "miniplayer-playlist");
      collect(miniplayerRow, "#video-title", "miniplayer-queue");
    }
    return [...records.values()];
  }

  function isCurrent(record, expectedText = record.displayText ?? record.originalText, page) {
    if (!page) {
      page = route();
      if (page?.key !== record.routeKey) {
        return false;
      }
    }
    const identity = identify(record.element, page, record.titleType);
    return Boolean(
      identity &&
      identity.owner === record.owner &&
      identity.videoId === record.videoId &&
      identity.playlistId === record.playlistId &&
      (!identity.nativeTitle || identity.nativeTitle === record.originalText) &&
      ((record.titleType !== "miniplayer" && record.titleType !== "miniplayer-playlist") ||
        isVisible(record.element, true)) &&
      (record.pageType !== "downloads" ||
        record.titleType !== "card" ||
        (record.element.matches(downloadTitle) &&
          (!record.displayText ||
            downloadOriginalText(record.element, record.displayText) === record.originalText))) &&
      (record.titleType !== "shorts" ||
        ((record.element.matches(shortsTitle) || record.element.matches(cardTitle)) &&
          (!record.displayText ||
            shortsOriginalText(record.element, record.displayText, page) === record.originalText))) &&
      titleText(record.element) === expectedText
    );
  }

  YTT.TitleDetector = Object.freeze({
    route,
    detect,
    isCurrent,
    titleNodes,
    titleText,
    hasMiniplayerTitles,
    miniplayerRow,
    playlistUnit,
    playlistUnits
  });
})();
