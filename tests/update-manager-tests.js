"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
require("../src/shared/release-config.js");
require("../src/background/update-manager.js");

const { create, compareVersions } = YTT.UpdateManager;
const { projectUrl, cacheKey, preferenceKey } = YTT.ReleaseConfig;
const day = 86400000;
const alarmName = "through-release-update";

function release(tag = "v1.1.3") {
  const name = "through-v" + tag.replace(/^v/, "") + ".zip";
  return {
    draft: false,
    prerelease: false,
    tag_name: tag,
    name: "through " + tag,
    body: "Corrections",
    html_url: projectUrl + "/releases/tag/" + tag,
    published_at: "2026-12-11T09:00:00Z",
    assets: [
      {
        name,
        size: 1024,
        browser_download_url: projectUrl + "/releases/download/" + tag + "/" + name,
        digest: "sha256:" + "a".repeat(64)
      }
    ]
  };
}

function fixture({ version = "1.1.2", timeout, values = {} } = {}) {
  let time = 100000;
  let alarm;
  let item;
  const requests = [];
  const downloads = [];
  const cancellations = [];
  const responses = [];
  const event = () => ({
    addListener(fn) {
      this.fire = fn;
    }
  });
  const browser = {
    storage: {
      local: {
        async get(defaults) {
          return structuredClone({ ...defaults, ...values });
        },
        async set(changes) {
          Object.assign(values, structuredClone(changes));
        }
      }
    },
    runtime: {
      id: "update-fixture",
      getManifest: () => ({ version }),
      onInstalled: event(),
      onStartup: event()
    },
    alarms: {
      onAlarm: event(),
      async get() {
        return alarm;
      },
      async create(name, { when }) {
        alarm = { name, scheduledTime: when };
      },
      async clear() {
        alarm = undefined;
      }
    },
    downloads: {
      onChanged: event(),
      async download(options) {
        downloads.push(options);
        if (item === false) {
          throw new Error("native rejection");
        }
        item = { id: 7, url: options.url, state: "in_progress", byExtensionId: "update-fixture" };
        return item.id;
      },
      async search() {
        return item ? [item] : [];
      },
      async cancel(id) {
        cancellations.push(id);
      }
    }
  };
  function worker() {
    return create({
      browser,
      timeout,
      now: () => time,
      fetch: async (url, options) => {
        requests.push({ url, options });
        assert.ok(responses.length, "unexpected request");
        return responses.shift()(options);
      }
    });
  }
  return {
    manager: worker(),
    worker,
    browser,
    values,
    requests,
    downloads,
    responses,
    cancellations,
    get alarm() {
      return alarm;
    },
    advance(ms) {
      time += ms;
    },
    setItem(changes) {
      item = changes ? { ...item, ...changes } : false;
    },
    respond(payload, status = 200, headers = {}) {
      responses.push(
        () =>
          new Response(payload === null ? null : JSON.stringify(payload), {
            status,
            headers
          })
      );
    }
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("compares Chrome versions numerically with optional v and trailing zeroes", () => {
  const cases = [
    ["1.1.2", "1.1.3", -1],
    ["1.1.2", "1.1.2", 0],
    ["1.1.9", "1.1.10", -1],
    ["1.9.0", "2.0.0", -1],
    ["1.1.4", "1.1.3", 1],
    ["v1.1.3", "1.1.3", 0],
    ["1", "1.0.0.0", 0],
    ["1.0.0.9", "1.0.0.10", -1],
    ["1", "65535", -1]
  ];
  for (const [left, right, expected] of cases) {
    assert.equal(compareVersions(left, right), expected);
  }
  for (const invalid of ["0", "0.0", "1.01", "1.2.3.4.5", "65536", "1.2-rc", "1.", "", 1]) {
    assert.equal(compareVersions("1", invalid), null);
  }
});

test("reports current, ahead, and available without downgrading", async () => {
  for (const [tag, expected] of [
    ["v1.1.2", "current"],
    ["1.1.0", "ahead"],
    ["v3.2.15", "available"]
  ]) {
    const f = fixture();
    f.respond(release(tag));
    const snapshot = await f.manager.check();
    assert.equal(snapshot.status, expected);
    assert.equal(snapshot.hasUpdate, expected === "available");
    if (!snapshot.hasUpdate) {
      await f.manager.download();
      assert.equal(f.downloads.length, 0);
    }
  }
});

test("coalesces in-flight checks, persists cooldown, and uses anonymous ETag revalidation", async () => {
  const f = fixture();
  let finish;
  f.responses.push(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const first = f.manager.check();
  const second = f.manager.check();
  await settle();
  assert.equal((await f.manager.get()).status, "checking");
  assert.equal(f.requests.length, 1);
  finish(new Response(JSON.stringify(release()), { headers: { etag: '"release-etag"' } }));
  assert.deepEqual(await first, await second);
  assert.equal((await f.worker().check()).status, "available");
  assert.equal(f.requests.length, 1);
  f.advance(31000);
  f.respond(null, 304);
  const restored = await f.worker().check();
  assert.equal(restored.status, "available");
  assert.equal(restored.checkedAt, 131000);
  const { options, url } = f.requests[1];
  assert.match(url, /\/releases\/latest$/);
  assert.equal(options.headers["If-None-Match"], '"release-etag"');
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "error");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.headers.Authorization, undefined);
});

test("reports GitHub errors, missing releases, and corrupted responses independently", async () => {
  for (const [status, headers, repository, expected] of [
    [403, { "x-ratelimit-remaining": "0" }, null, "rateLimited"],
    [403, { "retry-after": "60" }, null, "rateLimited"],
    [429, {}, null, "rateLimited"],
    [403, {}, null, "repositoryUnavailable"],
    [404, {}, 404, "repositoryUnavailable"],
    [404, {}, 200, "noRelease"],
    [500, {}, null, "requestFailed"],
    [304, {}, null, "invalidData"]
  ]) {
    const f = fixture();
    f.respond(null, status, headers);
    if (repository) {
      f.respond({}, repository);
    }
    assert.equal((await f.manager.check()).status, expected);
  }
  const secondary = fixture();
  secondary.respond({ message: "You have exceeded a secondary rate limit." }, 403);
  assert.equal((await secondary.manager.check()).status, "rateLimited");
  for (const [data, expected] of [
    [release("font-assets-v1"), "noRelease"],
    [{ ...release(), draft: true }, "noRelease"],
    [{ ...release(), prerelease: true }, "noRelease"],
    [release("v1.2-beta"), "invalidData"],
    [{ ...release(), html_url: "https://example.invalid" }, "invalidData"],
    [{ ...release(), body: "a".repeat(1024 * 1024) }, "invalidData"]
  ]) {
    const f = fixture();
    f.respond(data);
    assert.equal((await f.manager.check()).status, expected);
  }
});

test("distinguishes network errors, timeouts and recovery with a preserved last success", async () => {
  const f = fixture({ timeout: 10 });
  f.respond(release());
  const success = await f.manager.check();
  f.advance(31000);
  f.responses.push(() => {
    throw new TypeError("network");
  });
  const failed = await f.manager.check();
  assert.equal(failed.status, "networkError");
  assert.equal(failed.checkedAt, success.checkedAt);
  assert.equal(failed.hasUpdate, true);
  f.advance(31000);
  f.responses.push(
    ({ signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason));
      })
  );
  assert.equal((await f.manager.check()).status, "timeout");
  f.advance(31000);
  f.respond(release("v1.1.2"));
  assert.equal((await f.manager.check()).hasUpdate, false);
});

test("validates names, multiple candidates, asset origin, and handles untrusted notes as data", async () => {
  const data = release();
  const [asset] = data.assets;
  for (const [assets, issue] of [
    [[], "missingAsset"],
    [[{ ...asset, name: "source.zip" }], "missingAsset"],
    [[asset, asset], "ambiguousAsset"],
    [[{ ...asset, browser_download_url: asset.browser_download_url + "?example" }], "invalidAsset"],
    [[{ ...asset, browser_download_url: "https://example.invalid/" + asset.name }], "invalidAsset"]
  ]) {
    const f = fixture();
    f.respond({ ...data, assets });
    const result = await f.manager.check();
    assert.equal(result.release.asset, null);
    assert.equal(result.release.assetIssue, issue);
    await f.manager.download();
    assert.equal(f.downloads.length, 0);
  }
  const f = fixture();
  const notes = "<img src=https://example.invalid> <script>throw 0</script>";
  f.respond({ ...data, body: notes });
  assert.equal((await f.manager.check()).release.notes, notes);
  f.advance(31000);
  f.respond({ ...data, body: null });
  assert.equal((await f.manager.check()).release.notes, "");
});

test("recreates alarms after startup, respects persistent attempts and cancels when disabled", async () => {
  const f = fixture();
  f.respond(release());
  f.manager.start();
  f.browser.runtime.onInstalled.fire();
  await settle();
  assert.equal(f.requests.length, 1);
  assert.equal(f.alarm.scheduledTime, 100000 + day);
  f.browser.runtime.onStartup.fire();
  await settle();
  assert.equal(f.requests.length, 1);
  await f.browser.alarms.clear();
  const resumed = f.worker();
  resumed.start();
  await settle();
  assert.equal(f.alarm.scheduledTime, 100000 + day);
  f.advance(day);
  f.responses.push(
    ({ signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason));
      })
  );
  f.browser.alarms.onAlarm.fire({ name: alarmName });
  await settle();
  await resumed.setAutomatic(false);
  await settle();
  assert.equal(f.requests.at(-1).options.signal.aborted, true);
  assert.equal(f.values[preferenceKey], false);
  assert.equal(f.alarm, undefined);
  assert.equal((await resumed.get()).status, "available");
  f.advance(31000);
  f.respond(release());
  assert.equal((await resumed.check()).status, "available");
  assert.equal(f.alarm, undefined);
  assert.equal(f.values[cacheKey].attemptAt, 100000 + day + 31000);
});

test("tracks actual native completion and cancellation, and handles initiation failure", async () => {
  const f = fixture();
  f.manager.start();
  f.respond(release());
  await f.manager.check();
  assert.equal((await f.manager.download()).download, "downloading");
  f.setItem({ state: "interrupted", error: "USER_CANCELED" });
  f.browser.downloads.onChanged.fire({ id: 7, state: { current: "interrupted" } });
  await settle();
  assert.equal((await f.manager.get()).download, "downloadCancelled");
  await f.manager.download();
  f.setItem({
    state: "complete",
    finalUrl: "https://release-assets.githubusercontent.com/example"
  });
  const resumed = f.worker();
  resumed.start();
  await settle();
  assert.equal((await resumed.get()).download, "downloadComplete");
  await resumed.download();
  f.setItem({ state: "in_progress", finalUrl: "https://example.invalid/wrong" });
  f.browser.downloads.onChanged.fire({
    id: 7,
    finalUrl: { current: "https://example.invalid/wrong" }
  });
  await settle();
  assert.deepEqual(f.cancellations, [7]);
  assert.equal((await resumed.get()).download, "downloadFailed");
  f.setItem(null);
  assert.equal((await resumed.download()).download, "downloadFailed");
});
