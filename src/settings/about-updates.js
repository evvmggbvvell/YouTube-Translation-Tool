(function () {
  "use strict";

  const config = YTT.ReleaseConfig;
  const locale = YTT.UILanguage;
  const messages = YTT.Messages;
  const byId = (id) => document.getElementById(id);

  byId("aboutVersion").textContent = chrome.runtime.getManifest().version;
  byId("releaseProjectLink").href = config.projectUrl;
  byId("releaseIssuesLink").href = config.issuesUrl;
  byId("aboutLicenseLink").href = config.licenseUrl;
  if (config.contactEmail) {
    byId("releaseContactLink").href = "mailto:" + config.contactEmail;
    byId("releaseContactEmail").textContent = config.contactEmail;
    byId("releaseContactLink").hidden = false;
  }
  if (!config.enabled) {
    return;
  }

  const check = byId("releaseCheck");
  const controls = byId("releaseControls");
  const automatic = byId("releaseAutomatic");
  const details = byId("releaseDetails");
  const notes = byId("releaseNotesDetail");
  const download = byId("releaseDownload");
  const releaseLink = byId("releaseLink");
  const status = byId("releaseStatus");
  const downloadStatus = byId("releaseDownloadStatus");
  const dot = byId("releaseNavDot");

  const checkLabels = {
    current: "settings.update.current",
    ahead: "settings.update.ahead",
    available: "settings.update.available",
    noRelease: "settings.update.noRelease",
    invalidData: "settings.update.invalidData",
    requestFailed: "settings.update.requestFailed",
    repositoryUnavailable: "settings.update.repositoryUnavailable",
    rateLimited: "settings.update.rateLimited",
    networkError: "settings.update.networkError",
    timeout: "settings.update.timeout"
  };
  const assetLabels = {
    missingAsset: "settings.update.missingAsset",
    ambiguousAsset: "settings.update.ambiguousAsset",
    invalidAsset: "settings.update.invalidAsset"
  };
  const downloadLabels = {
    downloading: "settings.update.downloading",
    downloadComplete: "settings.update.downloadComplete",
    downloadCancelled: "settings.update.downloadCancelled",
    downloadFailed: "settings.update.downloadFailed"
  };
  let state;
  const busy = new Set();
  let readRevision = 0;
  let viewError = "";

  check.hidden = controls.hidden = byId("releasePrivacy").hidden = false;

  function date(value, time = false) {
    return new Intl.DateTimeFormat(document.documentElement.lang || "en", {
      dateStyle: "medium",
      ...(time ? { timeStyle: "short" } : {})
    }).format(value);
  }

  function size(bytes) {
    const large = bytes >= 1000000;
    return new Intl.NumberFormat(document.documentElement.lang || "en", {
      style: "unit",
      unit: large ? "megabyte" : "kilobyte",
      maximumFractionDigits: 1
    }).format(large ? bytes / 1000000 : bytes / 1000);
  }

  function render() {
    const checking = busy.has(check) || state?.status === "checking";
    check.disabled = checking;
    check.setAttribute("aria-busy", String(checking));
    check.textContent = checking
      ? locale.text("settings.update.checking")
      : locale.text("settings.update.check");
    const checkKey = viewError || checkLabels[state?.status];
    status.textContent = checking
      ? locale.text("settings.update.checking")
      : checkKey
        ? locale.text(checkKey)
        : "";
    automatic.checked = state?.automatic ?? true;
    automatic.disabled = busy.has(automatic) || !state;
    byId("releaseLastCheck").textContent = state?.checkedAt
      ? locale.text("settings.update.lastCheck", date(state.checkedAt, true))
      : locale.text("settings.update.neverChecked");

    const release = state?.release;
    dot.hidden = !state?.hasUpdate;
    details.hidden = !release;
    if (!release) {
      notes.open = false;
      return;
    }
    const title = byId("releaseTitle");
    if (title.dataset.tag !== release.tag) {
      notes.open = false;
      title.dataset.tag = release.tag;
    }
    title.textContent = release.version;
    const meta = [locale.text("settings.update.published", date(release.publishedAt))];
    if (release.asset) {
      meta.push(locale.text("settings.update.packageSize", size(release.asset.size)));
    }
    byId("releaseMeta").textContent = meta.join(" · ");
    byId("releaseNotes").textContent = release.notes || locale.text("settings.update.noNotes");
    const issue = assetLabels[release.assetIssue];
    byId("releaseAssetStatus").textContent = !release.asset && issue ? locale.text(issue) : "";
    releaseLink.href = release.url;
    releaseLink.textContent = release.asset
      ? locale.text("settings.update.fullNotes")
      : locale.text("settings.update.openGitHub");
    download.hidden = !release.asset;
    const downloading = busy.has(download) || state.download === "downloading";
    download.disabled = downloading;
    download.setAttribute("aria-busy", String(downloading));
    const downloadKey = downloadLabels[state.download];
    downloadStatus.textContent = downloadKey ? locale.text(downloadKey) : "";
    byId("releaseInstall").hidden =
      state.download !== "downloading" && state.download !== "downloadComplete";
  }

  function applySnapshot(response, revision) {
    if (revision !== readRevision) {
      return;
    }
    if (!response?.ok) {
      viewError = "settings.update.requestFailed";
      return;
    }
    viewError = "";
    state = response;
  }

  async function refresh() {
    const revision = ++readRevision;
    try {
      applySnapshot(
        await chrome.runtime.sendMessage({ type: messages.GET_EXTENSION_UPDATE }),
        revision
      );
    } catch {
      applySnapshot(null, revision);
    }
    render();
  }

  async function perform(control, type, fields = {}) {
    busy.add(control);
    render();
    try {
      await chrome.runtime.sendMessage({ type, ...fields }).then((response) => {
        if (!response?.ok) {
          throw new Error("Update action rejected");
        }
      });
      busy.delete(control);
      await refresh();
    } catch {
      busy.delete(control);
      viewError = "settings.update.requestFailed";
      render();
    }
  }

  check.addEventListener("click", () => {
    void perform(check, messages.CHECK_EXTENSION_UPDATE);
  });
  automatic.addEventListener("change", () => {
    void perform(automatic, messages.SET_EXTENSION_AUTO_UPDATE, { enabled: automatic.checked });
  });
  download.addEventListener("click", () => {
    void perform(download, messages.DOWNLOAD_EXTENSION_UPDATE);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      area === "local" &&
      [config.cacheKey, config.preferenceKey, config.downloadKey].some((key) =>
        Object.hasOwn(changes, key)
      )
    ) {
      void refresh();
    }
  });
  locale.onChange(render);
  void refresh();
})();
