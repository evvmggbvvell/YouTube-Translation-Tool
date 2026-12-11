(function () {
  "use strict";
  globalThis.YTT = globalThis.YTT || {};
  const channel = "github";
  const repository = "evvmggbvvell/YouTube-Translation-Tool";
  const projectUrl = "https://github.com/" + repository;
  YTT.ReleaseConfig = Object.freeze({
    repository,
    projectUrl,
    issuesUrl: projectUrl + "/issues",
    licenseUrl: projectUrl + "/blob/main/LICENSE",
    contactEmail: "",
    enabled: channel === "github",
    preferenceKey: "extensionAutoUpdate",
    cacheKey: "extensionUpdateCache",
    downloadKey: "extensionUpdateDownload"
  });
})();
