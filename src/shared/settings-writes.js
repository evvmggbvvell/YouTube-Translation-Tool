(function () {
  "use strict";
  const revisionKey = "settingsResetRevision";
  const positionKey = "pageTranslationButtonPosition";
  const revisionDefaults = Object.freeze({ [revisionKey]: 0 });

  function run(work) {
    return navigator.locks.request("ytt-settings-write", work);
  }

  async function readRevision() {
    const values = await chrome.storage.local.get(revisionDefaults);
    return values[revisionKey];
  }

  function guarded(revision, work) {
    return run(async () => {
      if ((revision ?? 0) !== (await readRevision())) {
        return { ok: false, stale: true };
      }
      return work();
    });
  }

  function save(revision, values) {
    return guarded(revision, async () => {
      await chrome.storage.local.set(values);
      return { ok: true };
    });
  }

  YTT.SettingsWrites = Object.freeze({
    revisionKey,
    positionKey,
    revisionDefaults,
    readRevision,
    run,
    guarded,
    save
  });
})();
