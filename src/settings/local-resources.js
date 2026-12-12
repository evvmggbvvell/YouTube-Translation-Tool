(function () {
  "use strict";
  const local = YTT.LocalTranslator;
  const t = YTT.UILanguage.text;
  const openType = YTT.Messages.OPEN_LOCAL_RESOURCES;
  const DEFAULT_VISIBLE_LIMIT = 6;

  // 常见语种优先顺序与原语名称（均以英语 en 为中转，不包含 en 本身）。
  const LANGUAGE_METADATA = Object.freeze({
    "zh-CN": Object.freeze({ autonym: "简体中文", english: "Simplified Chinese" }),
    "zh-TW": Object.freeze({ autonym: "繁體中文", english: "Traditional Chinese" }),
    ja: Object.freeze({ autonym: "日本語", english: "Japanese" }),
    ko: Object.freeze({ autonym: "한국어", english: "Korean" }),
    fr: Object.freeze({ autonym: "Français", english: "French" }),
    de: Object.freeze({ autonym: "Deutsch", english: "German" }),
    es: Object.freeze({ autonym: "Español", english: "Spanish" }),
    it: Object.freeze({ autonym: "Italiano", english: "Italian" }),
    pt: Object.freeze({ autonym: "Português", english: "Portuguese" }),
    ru: Object.freeze({ autonym: "Русский", english: "Russian" }),
    ar: Object.freeze({ autonym: "العربية", english: "Arabic" }),
    hi: Object.freeze({ autonym: "हिन्दी", english: "Hindi" }),
    vi: Object.freeze({ autonym: "Tiếng Việt", english: "Vietnamese" }),
    th: Object.freeze({ autonym: "ไทย", english: "Thai" }),
    id: Object.freeze({ autonym: "Bahasa Indonesia", english: "Indonesian" }),
    tr: Object.freeze({ autonym: "Türkçe", english: "Turkish" }),
    nl: Object.freeze({ autonym: "Nederlands", english: "Dutch" }),
    pl: Object.freeze({ autonym: "Polski", english: "Polish" }),
    uk: Object.freeze({ autonym: "Українська", english: "Ukrainian" }),
    sv: Object.freeze({ autonym: "Svenska", english: "Swedish" }),
    no: Object.freeze({ autonym: "Norsk", english: "Norwegian" }),
    da: Object.freeze({ autonym: "Dansk", english: "Danish" }),
    fi: Object.freeze({ autonym: "Suomi", english: "Finnish" }),
    cs: Object.freeze({ autonym: "Čeština", english: "Czech" }),
    el: Object.freeze({ autonym: "Ελληνικά", english: "Greek" }),
    he: Object.freeze({ autonym: "עברית", english: "Hebrew" }),
    ro: Object.freeze({ autonym: "Română", english: "Romanian" }),
    hu: Object.freeze({ autonym: "Magyar", english: "Hungarian" }),
    bg: Object.freeze({ autonym: "Български", english: "Bulgarian" }),
    sk: Object.freeze({ autonym: "Slovenčina", english: "Slovak" }),
    hr: Object.freeze({ autonym: "Hrvatski", english: "Croatian" }),
    sl: Object.freeze({ autonym: "Slovenščina", english: "Slovenian" }),
    lt: Object.freeze({ autonym: "Lietuvių", english: "Lithuanian" }),
    bn: Object.freeze({ autonym: "বাংলা", english: "Bengali" }),
    ta: Object.freeze({ autonym: "தமிழ்", english: "Tamil" }),
    te: Object.freeze({ autonym: "తెలుగు", english: "Telugu" }),
    kn: Object.freeze({ autonym: "ಕನ್ನಡ", english: "Kannada" }),
    mr: Object.freeze({ autonym: "मराठी", english: "Marathi" })
  });

  const PREFERRED_ORDER = Object.keys(LANGUAGE_METADATA);

  function translatorApi() {
    if (
      (typeof globalThis.Translator === "function" || typeof globalThis.Translator === "object") &&
      globalThis.Translator
    ) {
      return globalThis.Translator;
    }
    if (typeof globalThis.ai?.translator?.create === "function") {
      return globalThis.ai.translator;
    }
    return null;
  }

  function isEnvironmentSupported() {
    const api = translatorApi();
    if (!api || typeof api.availability !== "function" || typeof api.create !== "function") {
      return false;
    }
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (policy?.features?.().includes("translator") && !policy.allowsFeature("translator")) {
      return false;
    }
    return true;
  }

  function buildLanguageCatalog() {
    const known = new Set();
    const result = [];
    const addCode = (raw) => {
      const code = local.canonicalLanguage(raw);
      if (!code || code === "en" || known.has(code)) {
        return;
      }
      known.add(code);
      result.push(code);
    };
    for (const code of PREFERRED_ORDER) {
      addCode(code);
    }
    for (const code of YTT.Constants.TARGET_LANGUAGES || []) {
      addCode(code);
    }
    for (const code of local.languages || []) {
      addCode(code);
    }
    return Object.freeze(result);
  }

  function parseProgress(event) {
    const loaded = Number(event?.loaded);
    const total = Number(event?.total);
    if (
      Number.isFinite(loaded) &&
      Number.isFinite(total) &&
      total > 0 &&
      loaded >= 0 &&
      loaded <= total
    ) {
      return Math.max(0, Math.min(100, Math.round((loaded / total) * 100)));
    }
    if (
      Number.isFinite(loaded) &&
      (!Number.isFinite(total) || total <= 0) &&
      loaded >= 0 &&
      loaded <= 1
    ) {
      return Math.max(0, Math.min(100, Math.round(loaded * 100)));
    }
    return null;
  }

  function errorKeyForException(error) {
    if (error?.name === "NotAllowedError") {
      return "localPacks.errorGesture";
    }
    if (error?.name === "NotSupportedError") {
      return "localPacks.errorUnsupported";
    }
    return "localPacks.errorFailed";
  }

  function create({ target, show }) {
    const root = document.getElementById("localResources");
    const summaryStatus = document.getElementById("localProviderStatus");
    const pillsContainer = document.getElementById("localInstalledPills");
    const unsupportedNotice = document.getElementById("localUnsupportedNotice");
    const addSection = document.getElementById("localAddSection");
    const searchInput = document.getElementById("localPackSearch");
    const searchClearBtn = document.getElementById("localPackSearchClear");
    const listContainer = document.getElementById("localPackList");
    const toggleRow = document.getElementById("localPackToggleRow");
    const toggleButton = document.getElementById("localPackToggle");

    const catalog = buildLanguageCatalog();
    const entries = new Map(
      catalog.map((code) => [
        code,
        {
          code,
          status: "downloadable",
          installing: false,
          progress: null,
          errorKey: "",
          sourceLanguage: "en",
          targetLanguage: local.languageCandidates(code)[0] || code
        }
      ])
    );

    let targetCode = local.canonicalLanguage(target);
    let prioritizedCodes = [];
    let searchQuery = "";
    let expandedAll = false;
    let supported = isEnvironmentSupported();
    let initialProbeDone = false;
    let probeRevision = 0;
    let destroyed = false;
    let locale = "";
    let displayNames = null;

    function syncDisplayNames() {
      const nextLocale = document.documentElement.lang || "zh-CN";
      if (locale === nextLocale) {
        return;
      }
      locale = nextLocale;
      try {
        displayNames = new Intl.DisplayNames([locale], { type: "language", fallback: "none" });
      } catch {
        displayNames = null;
      }
    }

    function localizedName(code) {
      syncDisplayNames();
      const tag = code === "zh-CN" ? "zh-Hans" : code === "zh-TW" ? "zh-Hant" : code;
      try {
        const value = displayNames?.of(tag);
        if (
          value &&
          value !== tag &&
          (!tag.startsWith("zh-") || displayNames.of("zh-Hans") !== displayNames.of("zh-Hant"))
        ) {
          return value;
        }
      } catch {
        /* 非法或未识别标签回退到内置名称 */
      }
      const meta = LANGUAGE_METADATA[code];
      if (meta) {
        return locale.startsWith("en") ? meta.english : meta.autonym;
      }
      return YTT.Constants.UI_LANGUAGES[code] || code;
    }

    function autonymFor(code) {
      return LANGUAGE_METADATA[code]?.autonym || "";
    }

    function searchableTokens(code) {
      const meta = LANGUAGE_METADATA[code];
      const candidates = local.languageCandidates(code);
      return [
        code,
        ...candidates,
        localizedName(code),
        meta?.autonym || "",
        meta?.english || ""
      ]
        .filter(Boolean)
        .map((value) => String(value).toLowerCase());
    }

    function isReady(entry) {
      return entry.status === "available";
    }

    async function probeLanguage(code) {
      const api = translatorApi();
      if (!api || typeof api.availability !== "function") {
        return {
          status: "unavailable",
          sourceLanguage: "en",
          targetLanguage: local.languageCandidates(code)[0] || code
        };
      }
      const candidates = local.languageCandidates(code);
      let firstDownloading = null;
      let firstDownloadable = null;

      // 正向探测：en -> candidate
      for (const candidate of candidates) {
        if (!candidate || candidate.toLowerCase() === "en") {
          continue;
        }
        try {
          const status = local.normalizeAvailability(
            await api.availability({ sourceLanguage: "en", targetLanguage: candidate })
          );
          if (status === "available") {
            return { status: "available", sourceLanguage: "en", targetLanguage: candidate };
          }
          if (status === "downloading" && !firstDownloading) {
            firstDownloading = {
              status: "downloading",
              sourceLanguage: "en",
              targetLanguage: candidate
            };
          } else if (status === "downloadable" && !firstDownloadable) {
            firstDownloadable = {
              status: "downloadable",
              sourceLanguage: "en",
              targetLanguage: candidate
            };
          }
        } catch {
          /* 继续尝试其余候选码或反向校验 */
        }
      }

      // 反向兼容探测：candidate -> en
      for (const candidate of candidates) {
        if (!candidate || candidate.toLowerCase() === "en") {
          continue;
        }
        try {
          const status = local.normalizeAvailability(
            await api.availability({ sourceLanguage: candidate, targetLanguage: "en" })
          );
          if (status === "available") {
            return { status: "available", sourceLanguage: candidate, targetLanguage: "en" };
          }
          if (status === "downloading" && !firstDownloading) {
            firstDownloading = {
              status: "downloading",
              sourceLanguage: candidate,
              targetLanguage: "en"
            };
          } else if (status === "downloadable" && !firstDownloadable) {
            firstDownloadable = {
              status: "downloadable",
              sourceLanguage: candidate,
              targetLanguage: "en"
            };
          }
        } catch {
          /* 忽略单次候选探测错误 */
        }
      }

      if (firstDownloading) {
        return firstDownloading;
      }
      if (firstDownloadable) {
        return firstDownloadable;
      }
      return {
        status: "unavailable",
        sourceLanguage: "en",
        targetLanguage: candidates[0] || code
      };
    }

    async function probeAll() {
      if (destroyed) {
        return;
      }
      const revision = ++probeRevision;
      supported = isEnvironmentSupported();
      if (!supported) {
        initialProbeDone = true;
        render();
        return;
      }
      render();
      await Promise.all(
        catalog.map(async (code) => {
          const entry = entries.get(code);
          if (!entry || entry.installing) {
            return;
          }
          const result = await probeLanguage(code);
          if (destroyed || revision !== probeRevision || entry.installing) {
            return;
          }
          entry.status = result.status;
          entry.sourceLanguage = result.sourceLanguage;
          entry.targetLanguage = result.targetLanguage;
        })
      );
      if (destroyed || revision !== probeRevision) {
        return;
      }
      initialProbeDone = true;
      render();
    }

    function buildCreateCandidates(entry) {
      const pairs = [];
      const pushPair = (sourceLanguage, targetLanguage) => {
        if (
          !sourceLanguage ||
          !targetLanguage ||
          pairs.some(
            (item) =>
              item.sourceLanguage === sourceLanguage && item.targetLanguage === targetLanguage
          )
        ) {
          return;
        }
        pairs.push({ sourceLanguage, targetLanguage });
      };
      pushPair(entry.sourceLanguage, entry.targetLanguage);
      for (const candidate of local.languageCandidates(entry.code)) {
        pushPair("en", candidate);
      }
      for (const candidate of local.languageCandidates(entry.code)) {
        pushPair(candidate, "en");
      }
      return pairs;
    }

    function updateRowProgressDom(code, progress) {
      const row = listContainer.querySelector(`[data-pack-code="${code}"]`);
      if (!row) {
        return;
      }
      const btn = row.querySelector(".local-pack-btn");
      if (btn) {
        btn.textContent =
          progress === null
            ? t("localPacks.preparing")
            : t("localPacks.downloadingPercent", String(progress));
      }
      const track = row.querySelector(".local-pack-progress");
      const fill = row.querySelector(".local-pack-progress-fill");
      if (track && fill) {
        if (progress === null) {
          track.classList.add("is-indeterminate");
          fill.style.width = "";
        } else {
          track.classList.remove("is-indeterminate");
          fill.style.width = `${progress}%`;
        }
      }
    }

    function installLanguage(code) {
      if (destroyed) {
        return;
      }
      const entry = entries.get(code);
      if (!entry || entry.installing || isReady(entry)) {
        return;
      }
      supported = isEnvironmentSupported();
      if (!supported) {
        render();
        return;
      }
      const api = translatorApi();
      const candidates = buildCreateCandidates(entry);
      entry.installing = true;
      entry.progress = null;
      entry.errorKey = "";
      render();

      const monitor = (m) => {
        if (typeof m?.addEventListener !== "function") {
          return;
        }
        m.addEventListener("downloadprogress", (event) => {
          if (destroyed || !entry.installing) {
            return;
          }
          const percent = parseProgress(event);
          if (percent !== null && percent !== entry.progress) {
            entry.progress = percent;
            updateRowProgressDom(code, percent);
          }
        });
      };

      // 在原生点击手势（User Activation）上下文中同步发起首次 Translator.create()。
      const first = candidates[0];
      let firstAttempt;
      try {
        firstAttempt = Promise.resolve(
          api.create({
            sourceLanguage: first.sourceLanguage,
            targetLanguage: first.targetLanguage,
            monitor
          })
        );
      } catch (error) {
        firstAttempt = Promise.reject(error);
      }

      void (async () => {
        let translator = null;
        let lastError = null;
        try {
          translator = await firstAttempt;
        } catch (error) {
          lastError = error;
          if (!destroyed && error?.name === "NotSupportedError") {
            for (let i = 1; i < candidates.length; i++) {
              const pair = candidates[i];
              try {
                translator = await api.create({
                  sourceLanguage: pair.sourceLanguage,
                  targetLanguage: pair.targetLanguage,
                  monitor
                });
                entry.sourceLanguage = pair.sourceLanguage;
                entry.targetLanguage = pair.targetLanguage;
                lastError = null;
                break;
              } catch (nextError) {
                lastError = nextError;
                if (nextError?.name !== "NotSupportedError") {
                  break;
                }
              }
            }
          }
        }

        // 创建完成后立即释放内存实例。
        try {
          translator?.destroy?.();
        } catch {
          /* 忽略销毁异常 */
        }

        if (destroyed) {
          return;
        }

        if (translator && !lastError) {
          const verified = await probeLanguage(code);
          if (destroyed) {
            return;
          }
          entry.installing = false;
          entry.progress = null;
          if (verified.status === "unavailable") {
            entry.status = "unavailable";
            entry.errorKey = "localPacks.errorUnsupported";
          } else {
            // 某些环境在刚 create() 后 availability() 可能仍短暂返回 downloadable，归入本次已就绪。
            entry.status = "available";
            entry.sourceLanguage = verified.sourceLanguage;
            entry.targetLanguage = verified.targetLanguage;
            entry.errorKey = "";
          }
          render();
          return;
        }

        entry.installing = false;
        entry.progress = null;
        entry.errorKey = errorKeyForException(lastError);
        render();
      })();
    }

    function orderedUninstalledEntries() {
      const priority = [];
      const pushPriority = (code) => {
        const canonical = local.canonicalLanguage(code);
        if (canonical && canonical !== "en" && entries.has(canonical) && !priority.includes(canonical)) {
          priority.push(canonical);
        }
      };
      for (const code of prioritizedCodes) {
        pushPriority(code);
      }
      pushPriority(targetCode);

      const allUninstalled = [];
      const seen = new Set();
      for (const code of priority) {
        const entry = entries.get(code);
        if (entry && !isReady(entry)) {
          allUninstalled.push(entry);
          seen.add(code);
        }
      }
      for (const code of catalog) {
        if (seen.has(code)) {
          continue;
        }
        const entry = entries.get(code);
        if (entry && !isReady(entry)) {
          allUninstalled.push(entry);
        }
      }
      return allUninstalled;
    }

    function render() {
      if (destroyed || !root) {
        return;
      }
      syncDisplayNames();

      const readyEntries = catalog.map((code) => entries.get(code)).filter(isReady);

      if (!supported) {
        summaryStatus.textContent = t("localPacks.unavailableSummary");
        pillsContainer.hidden = true;
        unsupportedNotice.hidden = false;
        addSection.hidden = true;
        return;
      }

      pillsContainer.hidden = false;
      unsupportedNotice.hidden = true;
      addSection.hidden = false;

      summaryStatus.textContent = initialProbeDone
        ? t("localPacks.readyCount", String(readyEntries.length))
        : t("localPacks.checking");

      // 1. 渲染顶部已安装语言包胶囊（固定只读英语内置中转 + 已就绪单语言）
      const pillsFragment = document.createDocumentFragment();
      const builtinPill = document.createElement("span");
      builtinPill.className = "local-pack-pill is-builtin";
      builtinPill.textContent = t("localPacks.englishBuiltIn");
      pillsFragment.append(builtinPill);

      for (const entry of readyEntries) {
        const pill = document.createElement("span");
        pill.className = "local-pack-pill";
        pill.dataset.packCode = entry.code;
        pill.textContent = localizedName(entry.code);
        pillsFragment.append(pill);
      }
      pillsContainer.replaceChildren(pillsFragment);

      // 2. 渲染下方未安装单语言列表（支持搜索、6 项折叠与展开全部）
      if (searchClearBtn) {
        searchClearBtn.hidden = !searchInput.value;
      }
      const query = searchQuery.trim().toLowerCase();
      const uninstalled = orderedUninstalledEntries();
      const filtered = query
        ? uninstalled.filter((entry) =>
            searchableTokens(entry.code).some((token) => token.includes(query))
          )
        : uninstalled;

      const listFragment = document.createDocumentFragment();
      if (!uninstalled.length) {
        const empty = document.createElement("p");
        empty.className = "setting-desc local-pack-empty";
        empty.textContent = t("localPacks.allInstalled");
        listFragment.append(empty);
        toggleRow.hidden = true;
      } else if (!filtered.length) {
        const empty = document.createElement("p");
        empty.className = "setting-desc local-pack-empty";
        empty.textContent = t("localPacks.noMatches");
        listFragment.append(empty);
        toggleRow.hidden = true;
      } else {
        const shouldFold = !query && !expandedAll && filtered.length > DEFAULT_VISIBLE_LIMIT;
        const visible = shouldFold ? filtered.slice(0, DEFAULT_VISIBLE_LIMIT) : filtered;

        for (const entry of visible) {
          const row = document.createElement("div");
          row.className = "local-pack-row";
          row.dataset.packCode = entry.code;

          const info = document.createElement("div");
          info.className = "local-pack-info";

          const nameLine = document.createElement("div");
          nameLine.className = "local-pack-name-line";

          const primaryName = localizedName(entry.code);
          const nameEl = document.createElement("span");
          nameEl.className = "local-pack-name";
          nameEl.textContent = primaryName;

          const autonym = autonymFor(entry.code);
          const metaEl = document.createElement("span");
          metaEl.className = "local-pack-meta";
          metaEl.dir = "ltr";
          if (autonym && autonym.toLowerCase() !== primaryName.toLowerCase()) {
            const autonymEl = document.createElement("bdi");
            autonymEl.textContent = autonym;
            metaEl.append(autonymEl, document.createTextNode(` · ${entry.code}`));
          } else {
            metaEl.textContent = entry.code;
          }

          nameLine.append(nameEl, metaEl);
          info.append(nameLine);

          if (entry.installing) {
            const track = document.createElement("div");
            track.className =
              entry.progress === null
                ? "local-pack-progress is-indeterminate"
                : "local-pack-progress";
            track.setAttribute("aria-hidden", "true");
            const fill = document.createElement("div");
            fill.className = "local-pack-progress-fill";
            if (entry.progress !== null) {
              fill.style.width = `${entry.progress}%`;
            }
            track.append(fill);
            info.append(track);
          }

          if (entry.errorKey && !entry.installing) {
            const errorEl = document.createElement("p");
            errorEl.className = "local-pack-error";
            errorEl.setAttribute("role", "status");
            errorEl.textContent = t(entry.errorKey);
            info.append(errorEl);
          }

          const actionBtn = document.createElement("button");
          actionBtn.type = "button";
          actionBtn.className = "btn-secondary btn-compact local-pack-btn";
          if (entry.installing) {
            actionBtn.disabled = true;
            actionBtn.textContent =
              entry.progress === null
                ? t("localPacks.preparing")
                : t("localPacks.downloadingPercent", String(entry.progress));
          } else {
            actionBtn.disabled = false;
            actionBtn.textContent = entry.errorKey
              ? t("common.action.retry")
              : t("localPacks.install");
            actionBtn.addEventListener("click", () => installLanguage(entry.code));
          }

          row.append(info, actionBtn);
          listFragment.append(row);
        }

        if (!query && filtered.length > DEFAULT_VISIBLE_LIMIT) {
          const remaining = filtered.length - DEFAULT_VISIBLE_LIMIT;
          toggleButton.textContent = expandedAll
            ? t("localPacks.collapse")
            : t("localPacks.expandAll", String(remaining));
          toggleButton.setAttribute("aria-expanded", String(expandedAll));
          toggleRow.hidden = false;
        } else {
          toggleRow.hidden = true;
        }
      }

      listContainer.replaceChildren(listFragment);
    }

    searchInput.addEventListener("input", () => {
      searchQuery = searchInput.value;
      render();
    });

    searchClearBtn?.addEventListener("click", () => {
      searchInput.value = "";
      searchQuery = "";
      render();
      searchInput.focus();
    });

    toggleButton.addEventListener("click", () => {
      expandedAll = !expandedAll;
      render();
    });

    async function receiveNavigation() {
      const request = await chrome.runtime.sendMessage({ type: openType }).catch(() => null);
      if (destroyed || !request?.ok || !Array.isArray(request.pairs)) {
        return;
      }
      const nextPriority = [];
      for (const pair of request.pairs) {
        if (!Array.isArray(pair)) {
          continue;
        }
        for (const rawCode of pair) {
          const code = local.canonicalLanguage(rawCode);
          if (code && code !== "en" && entries.has(code) && !nextPriority.includes(code)) {
            nextPriority.push(code);
          }
        }
      }
      if (nextPriority.length) {
        prioritizedCodes = nextPriority;
      }
      show();
      const providerDetails = document.getElementById("localProvider");
      if (providerDetails) {
        providerDetails.open = true;
      }
      await probeAll();
      if (!destroyed) {
        root.scrollIntoView({ block: "center" });
      }
    }

    function handleRuntimeMessage(message, sender) {
      if (message?.type === openType && sender.id === chrome.runtime.id && !sender.tab) {
        void receiveNavigation();
      }
    }

    function handlePageHide() {
      destroyed = true;
      probeRevision++;
    }

    function handlePageShow(event) {
      if (event.persisted) {
        destroyed = false;
        void probeAll();
      }
    }

    function handleFocus() {
      if (!destroyed && !root.closest("[hidden]")) {
        void probeAll();
      }
    }

    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("focus", handleFocus);

    render();
    void probeAll();
    void receiveNavigation();

    return {
      render,
      refresh: probeAll,
      setTarget(value) {
        const next = local.canonicalLanguage(value);
        if (next !== targetCode) {
          targetCode = next;
          render();
        }
      }
    };
  }

  YTT.LocalResources = Object.freeze({ create });
})();
