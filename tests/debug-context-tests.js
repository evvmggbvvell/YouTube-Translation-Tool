const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = (name) => readFileSync(path.join(__dirname, "..", name), "utf8");
const extension = "chrome-extension://fixture";
const youtube = "https://www.youtube.com";
const manifest = JSON.parse(source("manifest.json"));

function fixture(href, { worker = false, embedded = false } = {}) {
  const window = { innerWidth: 800, innerHeight: 600 };
  window.top = embedded ? {} : window;
  const context = vm.createContext({
    URL,
    URLSearchParams,
    YTT: {},
    chrome: { runtime: { getURL: (path) => extension + path, getManifest: () => manifest } },
    location: { href },
    ...(worker ? {} : { window })
  });
  vm.runInContext(source("src/shared/utils.js"), context);
  const install = () => vm.runInContext(source("src/shared/debug-context.js"), context);
  install();
  return { context, install };
}

const { context, install } = fixture(youtube + "/watch?v=fixture0001&token=secret#private");
const contextFn = context.YTT.debug.context;
const watch = contextFn();
assert.deepEqual(Object.keys(watch), [
  "name",
  "world",
  "path",
  "isTopLevel",
  "isExtensionIframe",
  "route",
  "viewport",
  "version",
  "responsibility",
  "supported"
]);
assert.equal(watch.name, "YTT.Content");
assert.equal(watch.world, "ISOLATED");
assert.equal(watch.path, "/watch");
assert.equal(watch.route, "watch");
assert.equal(watch.isTopLevel, true);
assert.equal(watch.isExtensionIframe, false);
assert.equal(watch.version, manifest.version);
assert.equal(watch.viewport.width, 800);
assert.ok(Object.isFrozen(watch) && Object.isFrozen(watch.viewport));
assert.equal(Reflect.set(watch, "path", "/foo"), false);
assert.equal(Reflect.set(watch.viewport, "width", 0), false);
assert.equal(Reflect.set(context.YTT.debug, "context", null), false);
assert.doesNotMatch(JSON.stringify(watch), /fixture0001|token|secret|private/);
install();
assert.equal(context.YTT.debug.context, contextFn);
context.location.href = youtube + "/shorts/fixture0001";
assert.equal(contextFn().path, "/shorts/:id");
context.location.href = youtube + "/@private-person/about?opaque=value";
assert.equal(contextFn().path, "/:channel/about");
context.location.href = youtube + "/private-person/secret";
assert.equal(contextFn().name, "YTT.Unsupported");
assert.equal(contextFn().path, null);
assert.equal(contextFn().supported, false);

for (const [pathname, role, embedded] of [
  ["/src/panel/panel.html", "YTT.PlayerPanel", true],
  ["/src/settings/settings.html", "YTT.Settings", false],
  ["/src/settings/legacy-settings.html", "YTT.Settings", false]
]) {
  const result = fixture(extension + pathname + "?hidden=private", {
    embedded
  }).context.YTT.debug.context();
  assert.equal(result.name, role);
  assert.equal(result.world, "extension-document");
  assert.equal(result.path, pathname);
  assert.equal(result.isExtensionIframe, embedded);
}

const chat = fixture(youtube + "/live_chat?continuation=private", { embedded: true });
let kind = "live";
chat.context.YTT.installChatContextDebug(() => ({ kind, videoId: "private" }));
assert.equal(chat.context.YTT.installChatContextDebug, undefined);
const chatRead = chat.context.YTT.debug.context;
assert.equal(chatRead().name, "YTT.LiveChat");
assert.equal(chatRead().isTopLevel, false);
assert.doesNotMatch(JSON.stringify(chatRead()), /private/);
kind = "replay";
assert.equal(chatRead().name, "YTT.ChatReplay");
kind = "unsupported";
assert.equal(chatRead().name, "YTT.Unsupported");
chat.install();
assert.equal(chat.context.YTT.debug.context, chatRead);

const worker = fixture(extension + "/src/background/service-worker.js", { worker: true });
const result = worker.context.YTT.debug.context();
assert.equal(result.name, "YTT.Worker");
assert.equal(result.world, "service-worker");
assert.equal(result.viewport, null);
assert.equal(result.isTopLevel, null);
assert.ok(
  manifest.content_scripts
    .filter(({ world }) => world === "MAIN")
    .every(({ js }) => !js.includes("src/shared/debug-context.js"))
);
console.log(
  "Debug context snapshot: routes, extension documents, worker, privacy and installation verified"
);
