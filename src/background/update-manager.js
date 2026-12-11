(function () {
  "use strict";

  const config = YTT.ReleaseConfig;
  const repositoryApi = "https://api.github.com/repos/" + config.repository;
  const latestApi = repositoryApi + "/releases/latest";
  const releasesPage = config.projectUrl + "/releases";
  const alarmName = "through-release-update";
  const day = 24 * 60 * 60 * 1000;
  const cooldown = 30 * 1000;
  const maxResponseBytes = 1024 * 1024;
  const maxNotes = 12000;

  function parseVersion(value) {
    if (typeof value !== "string" || !/^v?(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){0,3}$/.test(value)) {
      return null;
    }
    const fields = value.replace(/^v/, "").split(".").map(Number);
    return fields.some((part) => part > 65535) || fields.every((part) => part === 0)
      ? null
      : fields;
  }

  function compareVersions(left, right) {
    const a = parseVersion(left);
    const b = parseVersion(right);
    if (!a || !b) {
      return null;
    }
    for (let index = 0; index < 4; index += 1) {
      const difference = (a[index] ?? 0) - (b[index] ?? 0);
      if (difference) {
        return Math.sign(difference);
      }
    }
    return 0;
  }

  function releasePath(tag) {
    return releasesPage + "/tag/" + tag;
  }

  function assetName(version) {
    return "through-v" + version + ".zip";
  }

  function assetUrl(tag, name) {
    return releasesPage + "/download/" + tag + "/" + name;
  }

  function selectRelease(data) {
    if (data?.draft === true || data?.prerelease === true) {
      return { outcome: "noRelease" };
    }
    if (data?.draft !== false || data?.prerelease !== false) {
      return { outcome: "invalidData" };
    }
    const tag = data.tag_name;
    if (tag === "font-assets-v1") {
      return { outcome: "noRelease" };
    }
    if (
      !parseVersion(tag) ||
      data.html_url !== releasePath(tag) ||
      !Array.isArray(data.assets) ||
      !Number.isFinite(Date.parse(data.published_at))
    ) {
      return { outcome: "invalidData" };
    }
    const version = tag.replace(/^v/, "");
    const name = assetName(version);
    const candidates = data.assets.filter((asset) => asset?.name === name);
    const asset = candidates.length === 1 ? candidates[0] : null;
    const validAsset =
      asset &&
      asset.browser_download_url === assetUrl(tag, name) &&
      Number.isSafeInteger(asset.size) &&
      asset.size > 0;
    return {
      outcome: "success",
      release: {
        tag,
        version,
        name: typeof data.name === "string" ? data.name.slice(0, 160) : "",
        notes: typeof data.body === "string" ? data.body.trim().slice(0, maxNotes) : "",
        publishedAt: Date.parse(data.published_at),
        url: releasePath(tag),
        asset: validAsset
          ? {
              name,
              size: asset.size,
              url: assetUrl(tag, name),
              digest:
                typeof asset.digest === "string" && /^sha256:[a-f0-9]{64}$/i.test(asset.digest)
                  ? asset.digest
                  : ""
            }
          : null,
        assetIssue:
          candidates.length > 1
            ? "ambiguousAsset"
            : asset && !validAsset
              ? "invalidAsset"
              : "missingAsset"
      }
    };
  }

  function isLimited(response) {
    return (
      response.status === 429 ||
      (response.status === 403 &&
        (response.headers.get("x-ratelimit-remaining") === "0" ||
          response.headers.has("retry-after")))
    );
  }

  async function httpError(response, signal) {
    if (isLimited(response)) {
      return "rateLimited";
    }
    if (response.status === 403) {
      try {
        const { message } = await readJson(response);
        if (typeof message === "string" && /rate limit/i.test(message)) {
          return "rateLimited";
        }
      } catch (error) {
        if (signal.aborted) {
          throw error;
        }
      }
    }
    return [401, 403, 404, 451].includes(response.status)
      ? "repositoryUnavailable"
      : "requestFailed";
  }

  async function readJson(response) {
    const reader = response.body?.getReader();
    if (!reader) {
      throw new SyntaxError("Missing release response");
    }
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) {
          return JSON.parse(body + decoder.decode());
        }
        bytes += value.byteLength;
        if (bytes > maxResponseBytes) {
          void reader.cancel().catch(() => {});
          throw new SyntaxError("Release response exceeds size limit");
        }
        body += decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
  }

  async function getGitHubRelease(cached, { fetch, controller, timeout }) {
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeout);
    const request = (url, etag) =>
      fetch(url, {
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(etag ? { "If-None-Match": etag } : {})
        }
      });

    try {
      const etag = cached.etag;
      const response = await request(latestApi, etag);
      if (response.status === 304) {
        if (
          !etag ||
          !["success", "noRelease"].includes(cached.cachedOutcome) ||
          (cached.cachedOutcome === "success" && !cached.release)
        ) {
          return { outcome: "invalidData" };
        }
        return { outcome: cached.cachedOutcome, release: cached.release, etag };
      }
      if (response.status === 404) {
        const repository = await request(repositoryApi);
        return {
          outcome: repository.ok ? "noRelease" : await httpError(repository, controller.signal)
        };
      }
      if (!response.ok) {
        return { outcome: await httpError(response, controller.signal) };
      }
      const result = selectRelease(await readJson(response));
      return { ...result, etag: response.headers.get("etag") || "" };
    } catch (error) {
      return {
        outcome: timedOut
          ? "timeout"
          : controller.signal.aborted
            ? "cancelled"
            : error instanceof SyntaxError
              ? "invalidData"
              : "networkError"
      };
    } finally {
      clearTimeout(timer);
    }
  }

  function create({ browser, fetch, now = Date.now, timeout = 10000 }) {
    const channel =
      config.enabled && browser.alarms && browser.downloads ? { detect: getGitHubRelease } : null;
    const storage = browser.storage.local;
    let active = null;
    let alarmQueue = Promise.resolve();
    let downloadQueue = Promise.resolve();

    const reportInternalError = () => console.warn("YTT could not update release state");
    const read = () =>
      storage.get({
        [config.preferenceKey]: true,
        [config.cacheKey]: {},
        [config.downloadKey]: null
      });

    function snapshot(stored, currentVersion) {
      const cache = stored[config.cacheKey];
      const comparison = compareVersions(currentVersion, cache.release?.version);
      const hasUpdate = comparison === -1;
      const savedDownload = stored[config.downloadKey];
      const fallback =
        cache.outcome === "success"
          ? { "-1": "available", 0: "current", 1: "ahead" }[comparison] || "invalidData"
          : cache.outcome || "unchecked";
      return {
        ok: true,
        enabled: !!channel,
        currentVersion,
        automatic: stored[config.preferenceKey] !== false,
        status: active?.checking ? "checking" : fallback,
        release: hasUpdate ? cache.release : null,
        hasUpdate,
        checkedAt: cache.checkedAt || 0,
        download:
          hasUpdate && savedDownload && savedDownload.url === cache.release.asset?.url
            ? savedDownload.status
            : null
      };
    }

    async function get() {
      const currentVersion = browser.runtime.getManifest().version;
      if (!channel) {
        return { ok: true, enabled: false, currentVersion };
      }
      return snapshot(await read(), currentVersion);
    }

    function schedule() {
      if (!channel) {
        return Promise.resolve();
      }
      const reconcile = async () => {
        const state = await read();
        if (state[config.preferenceKey] === false) {
          await browser.alarms.clear(alarmName);
          return;
        }
        const cache = state[config.cacheKey];
        const due = cache.attemptAt ? cache.attemptAt + day : now();
        const previous = await browser.alarms.get(alarmName);
        if (
          !previous ||
          previous.scheduledTime < due - 1000 ||
          (due > now() && previous.scheduledTime > due + 60000)
        ) {
          await browser.alarms.create(alarmName, { when: Math.max(due, now() + 1000) });
        }
      };
      alarmQueue = alarmQueue.then(reconcile, reconcile);
      return alarmQueue;
    }

    async function runCheck(task) {
      const state = await read();
      const cache = state[config.cacheKey];
      const time = now();
      if (task.manual) {
        if (cache.attemptAt && time - cache.attemptAt < cooldown) {
          return;
        }
      } else if (
        state[config.preferenceKey] === false ||
        (cache.attemptAt && time - cache.attemptAt < day)
      ) {
        return;
      }
      const attempt = { ...cache, attemptAt: time };
      task.checking = true;
      await storage.set({ [config.cacheKey]: attempt });
      const currentVersion = browser.runtime.getManifest().version;
      const result = parseVersion(currentVersion)
        ? await channel.detect(cache, { fetch, controller: task.controller, timeout })
        : { outcome: "invalidData" };
      task.checking = false;
      const updated = { ...attempt, finishedAt: now() };
      if (!task.controller.signal.aborted || result.outcome === "timeout") {
        updated.outcome = result.outcome;
        if (["success", "noRelease"].includes(result.outcome)) {
          updated.checkedAt = updated.finishedAt;
          updated.cachedOutcome = result.outcome;
          updated.etag = result.etag || "";
          updated.release = result.release || null;
        }
      }
      await storage.set({ [config.cacheKey]: updated });
    }

    async function check(manual) {
      if (!channel) {
        return get();
      }
      if (!active) {
        const task = { manual, controller: new AbortController() };
        active = task;
        task.promise = runCheck(task).finally(() => {
          active = null;
          void schedule().catch(reportInternalError);
        });
      } else if (manual && active.controller.signal.aborted) {
        await active.promise;
        return check(true);
      } else if (manual) {
        active.manual = true;
      }
      await active.promise;
      return get();
    }

    async function setAutomatic(enabled) {
      if (channel) {
        await storage.set({ [config.preferenceKey]: enabled });
        if (!enabled && active && !active.manual) {
          active.controller.abort();
        }
        await schedule();
      }
      return get();
    }

    function enqueueDownload(operation) {
      downloadQueue = downloadQueue.then(operation, operation);
      return downloadQueue;
    }

    async function saveDownload(record) {
      await storage.set({ [config.downloadKey]: record });
    }

    async function reconcileDownload(id) {
      const stored = (await read())[config.downloadKey];
      if (!stored || stored.status !== "downloading" || (id !== undefined && id !== stored.id)) {
        return;
      }
      const [item] = await browser.downloads.search({ id: stored.id });
      const isOwnDownload = item?.url === stored.url && item.byExtensionId === browser.runtime.id;
      const finalUrl = URL.parse(item?.finalUrl ?? "");
      const validRedirect =
        item?.finalUrl === stored.url ||
        (finalUrl?.origin === "https://release-assets.githubusercontent.com" &&
          !finalUrl.username &&
          !finalUrl.password);
      if (isOwnDownload && item.state === "in_progress") {
        if (!item.finalUrl || validRedirect) {
          return;
        }
        // Chrome follows the official asset URL. Stop if its reported destination is unexpected.
        await browser.downloads.cancel(stored.id).catch(() => {});
      }
      const outcome =
        isOwnDownload && item.state === "complete" && validRedirect
          ? "downloadComplete"
          : isOwnDownload && item.error === "USER_CANCELED"
            ? "downloadCancelled"
            : "downloadFailed";
      await saveDownload({ ...stored, status: outcome });
    }

    async function download() {
      if (!channel) {
        return get();
      }
      await enqueueDownload(async () => {
        const state = await read();
        const { release } = state[config.cacheKey];
        if (
          compareVersions(browser.runtime.getManifest().version, release?.version) !== -1 ||
          !parseVersion(release.tag) ||
          release.tag.replace(/^v/, "") !== release.version ||
          release.asset?.name !== assetName(release.version) ||
          release.asset.url !== assetUrl(release.tag, release.asset.name)
        ) {
          return;
        }
        const { url, name } = release.asset;
        if (
          state[config.downloadKey]?.url === url &&
          state[config.downloadKey].status === "downloading"
        ) {
          return;
        }
        let id;
        try {
          id = await browser.downloads.download({ url, filename: name });
        } catch {
          await saveDownload({ url, status: "downloadFailed" });
          return;
        }
        await saveDownload({ id, url, status: "downloading" });
        await reconcileDownload(id);
      });
      return get();
    }

    function start() {
      if (!channel) {
        return;
      }
      const resume = () => {
        void check(false).catch(reportInternalError);
      };
      browser.runtime.onInstalled.addListener(resume);
      browser.runtime.onStartup.addListener(resume);
      browser.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === alarmName) {
          resume();
        }
      });
      browser.downloads.onChanged.addListener((delta) => {
        if (delta.state || delta.error || delta.finalUrl) {
          void enqueueDownload(() => reconcileDownload(delta.id)).catch(reportInternalError);
        }
      });
      void schedule().catch(reportInternalError);
      void enqueueDownload(() => reconcileDownload()).catch(reportInternalError);
    }

    return Object.freeze({ start, get, check: () => check(true), setAutomatic, download });
  }

  YTT.UpdateManager = Object.freeze({ create, compareVersions });
})();
