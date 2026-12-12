import { testReleaseUpdates } from "./release-updates-browser-tests.mjs";
import { testCacheManagementPhase5 } from "./cache-management-phase5-browser-tests.mjs";
import { testSharedCacheCapacity } from "./shared-cache-capacity-browser-tests.mjs";
import { testExternalSubtitleLibrary } from "./external-subtitle-library-browser-tests.mjs";
import { testResetSettings } from "./reset-settings-browser-tests.mjs";
import { testPhase4FontManagement, testSubtitleFonts } from "./subtitle-fonts-browser-tests.mjs";
import { testDebugContext } from "./debug-context-browser-tests.mjs";
import {
  testLiveChatMultiEngine,
  testLiveChatWorkerRecovery
} from "./live-chat-multi-engine-browser-tests.mjs";
import { testChromeLocalEngine } from "./chrome-local-engine-browser-tests.mjs";
import { testVideoDescription } from "./video-description-browser-tests.mjs";
import { channelNameFixture, testChannelName } from "./channel-name-browser-tests.mjs";
import {
  channelDescriptionFixture,
  testChannelDescription
} from "./channel-description-browser-tests.mjs";
import {
  testYouTubeInterface,
  testYouTubeInterfaceAfterRestart,
  youtubeInterfaceFixture
} from "./youtube-interface-browser-tests.mjs";
import assert from "node:assert/strict";
import {
  testMiniplayerSubtitleLayout,
  testMiniplayerSubtitles,
  testSubtitleSession
} from "./subtitle-session-browser-tests.mjs";
import { randomUUID } from "node:crypto";
import {
  postPages,
  testChannelHomeCommunityPosts,
  testCommunityDraftActions,
  testCommunityPosts
} from "./community-post-browser-tests.mjs";
import { chatFixture, testLiveChat } from "./live-chat-browser-tests.mjs";
import testServiceWorkerCache from "./service-worker-cache-tests.js";
import {
  testSubtitleCacheMigration,
  testSubtitleCacheAfterRestart,
  testSubtitleCacheRaces
} from "./subtitle-cache-race-browser-tests.mjs";
import {
  testComposer,
  testComposerLanguageAfterReload
} from "./comment-composer-browser-tests.mjs";
import { testNamingUpgrade } from "./naming-upgrade-browser-tests.mjs";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const profile = await mkdtemp(join(tmpdir(), "ytt-title-tests-"));
const root = fileURLToPath(new URL("../", import.meta.url));
let chrome;
let closed;
const requests = new Map();
let sequence = 0;
let buffer = "";
const executionContexts = new Map();
const openDialogs = new Set();
function command(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    requests.set(id, { resolve, reject });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}
function rejectPending(error) {
  for (const { reject } of requests.values()) {
    reject(error);
  }
  requests.clear();
}
let fulfill;
let observeRuntimeException;
async function launchChrome() {
  buffer = "";
  executionContexts.clear();
  openDialogs.clear();
  chrome = spawn(
    process.env.YTT_CHROME_BIN || process.env.YST_CHROME_BIN || "google-chrome",
    [
      ...(process.argv.includes("--inspect-debug-context") ? [] : ["--headless"]),
      "--mute-audio",
      ...(process.argv.some(
        (arg) =>
          arg.startsWith("--playlist-description-") ||
          arg === "--miniplayer-subtitle-only" ||
          arg === "--reset-settings-only" ||
          arg === "--settings-2e-only" ||
          arg === "--composer-prompt-settings-only" ||
          arg === "--comment-composer-prompt-only" ||
          arg === "--comment-composer-only" ||
          arg === "--comment-composer-i18n-only" ||
          arg === "--shorts-comments-only" ||
          arg === "--channel-home-posts-only" ||
          arg === "--live-global-language-only" ||
          arg === "--cache-management-settings-only" ||
          arg === "--settings-2a-only" ||
          arg === "--settings-2b-only" ||
          arg === "--local-resources-only" ||
          arg === "--settings-2c-only" ||
          arg === "--settings-2d-only" ||
          arg === "--settings-2f-only" ||
          arg === "--release-updates-only" ||
          arg === "--shared-subtitle-settings-only" ||
          arg === "--subtitle-phase4-only" ||
          arg === "--external-subtitle-library-only" ||
          arg === "--shared-cache-capacity-only" ||
          arg === "--floating-button-i18n-only" ||
          arg === "--twelve-interface-languages-only" ||
          arg === "--page-content-panels-i18n-only" ||
          arg === "--description-only" ||
          arg === "--shorts-description-only" ||
          arg === "--channel-description-only" ||
          arg === "--channel-name-only" ||
          arg === "--channel-text-i18n-only" ||
          arg === "--search-results-only" ||
          arg === "--cache-management-phase5-only" ||
          arg === "--settings-select-only"
      )
        ? [
            "--host-resolver-rules=MAP api.deepseek.com ~NOTFOUND, MAP generativelanguage.googleapis.com ~NOTFOUND, MAP api.github.com ~NOTFOUND"
          ]
        : []),
      ...(process.argv.some(
        (arg) => arg.startsWith("--live-chat-") || arg.startsWith("--live-cloud-")
      )
        ? ["--host-resolver-rules=MAP api.deepseek.com ~NOTFOUND"]
        : []),
      "--enable-automation",
      "--remote-debugging-pipe",
      "--enable-unsafe-extension-debugging",
      "--disable-background-networking",
      "--no-first-run",
      "--user-data-dir=" + profile
    ],
    { stdio: ["ignore", "ignore", "inherit", "pipe", "pipe"] }
  );
  chrome.on("error", rejectPending);
  closed = new Promise((resolve) =>
    chrome.on("close", (code) => {
      rejectPending(new Error("Chrome exited: " + code));
      resolve();
    })
  );

  chrome.stdio[4].setEncoding("utf8").on("data", (data) => {
    buffer += data;
    let end;
    while ((end = buffer.indexOf("\0")) >= 0) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const { resolve, reject } = requests.get(message.id);
        requests.delete(message.id);
        if (message.error) {
          reject(new Error(message.error.message));
        } else {
          resolve(message.result);
        }
      } else if (message.method === "Page.javascriptDialogOpening") {
        openDialogs.add(message.sessionId);
      } else if (message.method === "Page.javascriptDialogClosed") {
        openDialogs.delete(message.sessionId);
      } else if (message.method === "Runtime.executionContextCreated") {
        const session = executionContexts.get(message.sessionId) || [];
        session.push(message.params.context);
        executionContexts.set(message.sessionId, session);
      } else if (message.method === "Runtime.executionContextDestroyed") {
        const contexts = executionContexts.get(message.sessionId);
        if (contexts) {
          executionContexts.set(
            message.sessionId,
            contexts.filter((context) => context.id !== message.params.executionContextId)
          );
        }
      } else if (message.method === "Runtime.executionContextsCleared") {
        executionContexts.delete(message.sessionId);
      } else if (message.method === "Runtime.exceptionThrown") {
        observeRuntimeException?.(message.params.exceptionDetails);
      } else if (message.method === "Fetch.requestPaused") {
        fulfill(message.params, message.sessionId).catch(rejectPending);
      }
    }
  });
  const { arguments: args } = await command("Browser.getBrowserCommandLine");
  assert.ok(args.includes("--mute-audio"), "running Chrome must use --mute-audio");
  console.log("Chrome verified --mute-audio for this launch");
}
const chromeReady = launchChrome();
const timeout = setTimeout(
  () => chrome.kill(),
  process.argv.includes("--live-cloud-soak") ? 1920000 : 120000
);

async function restartChrome(whileClosed) {
  const closing = command("Browser.close");
  await Promise.race([closing, closed]).catch(() => closed);
  await closed;
  await whileClosed?.();
  await launchChrome();
}

function muteTestVideos() {
  if (globalThis.__yttTestMutedInstalled) {
    document.querySelectorAll("video").forEach((video) => {
      video.muted = true;
      video.defaultMuted = true;
    });
    return;
  }
  globalThis.__yttTestMutedInstalled = true;
  const muted = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "muted");
  const defaultMuted = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "defaultMuted");
  // Keep video muted even when the page assigns muted = false while reusing a player.
  Object.defineProperty(HTMLVideoElement.prototype, "muted", {
    ...muted,
    get() {
      muted.set.call(this, true);
      return true;
    },
    set() {
      muted.set.call(this, true);
    }
  });
  if (defaultMuted?.set) {
    Object.defineProperty(HTMLVideoElement.prototype, "defaultMuted", {
      ...defaultMuted,
      get() {
        defaultMuted.set.call(this, true);
        return true;
      },
      set() {
        defaultMuted.set.call(this, true);
      }
    });
  }
  const mute = (element) => {
    if (element instanceof HTMLVideoElement) {
      muted.set.call(element, true);
      defaultMuted?.set?.call(element, true);
    }
  };
  const muteTree = (node) => {
    if (node instanceof Element) {
      mute(node);
      node.querySelectorAll("video").forEach(mute);
    }
  };
  const muteAll = () => {
    document.querySelectorAll("video").forEach(mute);
  };
  for (const type of ["loadstart", "loadedmetadata", "play", "playing", "volumechange"]) {
    document.addEventListener(type, (event) => mute(event.target), true);
  }
  for (const type of ["yt-navigate-start", "yt-navigate-finish", "popstate", "pageshow"]) {
    window.addEventListener(type, muteAll, true);
  }
  new MutationObserver((records) => {
    for (const { addedNodes } of records) {
      addedNodes.forEach(muteTree);
    }
  }).observe(document, { subtree: true, childList: true });
  muteAll();
}

async function attach(targetId) {
  const { sessionId } = await command("Target.attachToTarget", { targetId, flatten: true });
  const { targetInfo } = await command("Target.getTargetInfo", { targetId });
  if (targetInfo.type === "page" || targetInfo.type === "iframe") {
    await command("Page.enable", {}, sessionId);
    const source = `(${muteTestVideos})();`;
    await command("Page.addScriptToEvaluateOnNewDocument", { source }, sessionId);
    await evaluate(sessionId, source);
    assert.equal(
      await evaluate(
        sessionId,
        `(() => {
        const probe = document.createElement("video");
        probe.muted = false;
        return probe.muted && Array.from(document.querySelectorAll("video"), video => video.muted).every(Boolean);
      })()`
      ),
      true,
      "the shared page script must mute existing video and reject attempts to unmute"
    );
  }
  return sessionId;
}

async function evaluate(sessionId, expression, contextId) {
  const { result, exceptionDetails } = await command(
    "Runtime.evaluate",
    { expression, contextId, awaitPromise: true, returnByValue: true },
    sessionId
  );
  assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
  return result.value;
}

async function until(check) {
  for (let i = 0; i < 100; i++) {
    const result = await check();
    if (result) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Timed out waiting for page or extension");
}

async function floatingButtonState(session) {
  const { root } = await command("DOM.getDocument", { depth: 0 }, session);
  const { nodeId } = await command(
    "DOM.querySelector",
    { nodeId: root.nodeId, selector: "ytt-page-translation-button" },
    session
  );
  if (!nodeId) {
    return null;
  }
  const { node } = await command("DOM.describeNode", { nodeId, depth: 2, pierce: true }, session);
  assert.equal(node.shadowRoots[0].shadowRootType, "closed");
  const trigger = node.shadowRoots[0].children.find(({ nodeName }) => nodeName === "BUTTON");
  const { object } = await command(
    "DOM.resolveNode",
    { backendNodeId: trigger.backendNodeId, objectGroup: "fixture-floating-button" },
    session
  );
  try {
    const { result, exceptionDetails } = await command(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        returnByValue: true,
        functionDeclaration: `function () {
          const style = getComputedStyle(this);
          const feedback = this.parentNode.querySelector('[role="status"]');
          const bounds = feedback.getBoundingClientRect();
          const buttonBounds = this.getBoundingClientRect();
          const visible = !feedback.hidden;
          return {
            opacity: Number(style.opacity),
            dimmed: this.classList.contains("dimmed"),
            background: style.backgroundColor,
            border: style.borderTopWidth,
            shadow: style.boxShadow,
            size: [style.width, style.height, style.borderRadius],
            iconFilter: getComputedStyle(this.querySelector("img")).filter,
            label: this.getAttribute("aria-label"),
            title: this.title,
            feedback: visible ? feedback.textContent : null,
            feedbackDirection: getComputedStyle(feedback).direction,
            feedbackFits: visible && bounds.left >= 0 && bounds.right <= innerWidth &&
              bounds.top >= 0 && bounds.bottom <= innerHeight &&
              (bounds.right < buttonBounds.left || bounds.left > buttonBounds.right) &&
              feedback.scrollWidth <= feedback.clientWidth && feedback.scrollHeight <= feedback.clientHeight
          };
        }`
      },
      session
    );
    assert.equal(exceptionDetails, undefined);
    return result.value;
  } finally {
    await command(
      "Runtime.releaseObjectGroup",
      { objectGroup: "fixture-floating-button" },
      session
    );
  }
}

async function extensionWorld(session, namespace = "YTT") {
  await command("Runtime.enable", {}, session);
  return until(async () => {
    for (const context of executionContexts.get(session) || []) {
      if (
        context.auxData?.type === "isolated" &&
        (await evaluate(
          session,
          `Boolean(globalThis[${JSON.stringify(namespace)}]?.Messages && chrome.runtime?.id)`,
          context.id
        ))
      ) {
        return (expression) => evaluate(session, expression, context.id);
      }
    }
    return null;
  });
}

const playerPanelVisible =
  'document.getElementById("ytt-settings-panel-host")?.checkVisibility({ visibilityProperty: true }) === true';

async function playerPanelWorld(page, origin) {
  await command("Runtime.enable", {}, page);
  return until(async () => {
    const { frameTree } = await command("Page.getFrameTree", {}, page);
    const path = origin + "/src/panel/panel.html";
    const frame = frameTree.childFrames?.find(({ frame }) => frame.url === path)?.frame;
    const context = executionContexts
      .get(page)
      ?.find(
        ({ origin: source, auxData }) =>
          source === origin && auxData?.isDefault && auxData.frameId === frame?.id
      );
    if (context) {
      return (expression) => evaluate(page, expression, context.id);
    }
    const target = (await command("Target.getTargets")).targetInfos.find(
      ({ type, url }) => type === "iframe" && url === path
    );
    if (target) {
      const session = await attach(target.targetId);
      return (expression) => evaluate(session, expression);
    }
    return null;
  });
}

async function checkPlayerMenuFrames(session, origin, readWorker) {
  const read = (expression) => evaluate(session, expression);
  const setViewport = (width, height) =>
    command(
      "Emulation.setDeviceMetricsOverride",
      { width, height, deviceScaleFactor: 1, mobile: false },
      session
    );
  await setViewport(1100, 900);
  await readWorker(`Promise.all([
    updateApiKey(""), chrome.storage.local.set({ modelId: "deepseek-flash", enabled: false })
  ])`);
  await read(`(() => {
    document.getElementById("movie_player")?.remove();
    const player = document.createElement("div");
    player.id = "movie_player";
    player.className = "ytt-menu-frames-fixture";
    player.tabIndex = -1;
    player.innerHTML = \`
      <style>
        .ytt-menu-frames-fixture { position: relative; width: 900px; height: 600px; background: #000; }
        .ytt-menu-frames-fixture:fullscreen { width: 100%; height: 100%; }
        .ytt-menu-frames-fixture .ytp-chrome-bottom { position: absolute; bottom: 0; right: 0; left: 0; height: 48px; }
        .ytt-menu-frames-fixture .ytp-settings-menu { position: absolute; right: 12px; bottom: 52px; background: #303030; }
        .ytt-menu-frames-fixture .ytp-panel { width: 100%; }
        .ytt-menu-frames-fixture .ytp-panel-header { height: 48px; }
        .ytt-menu-frames-fixture .ytp-panel-menu { display: table; width: 100%; padding: 8px 0; }
        .ytt-menu-frames-fixture .ytp-menuitem { display: table-row; height: 40px; }
        .ytt-menu-frames-fixture.ytp-big-mode .ytp-menuitem { height: 48px; }
        .ytt-menu-frames-fixture .ytp-menuitem > div { display: table-cell; padding: 0 8px; }
      </style>
      <video></video>
      <div class="ytp-chrome-bottom"><div class="ytp-right-controls">
        <button class="ytp-subtitles-button" aria-pressed="false">CC</button>
        <button class="ytp-settings-button" aria-expanded="false">Settings</button>
      </div></div>
      <div class="ytp-popup ytp-settings-menu" style="display:none"></div>
    \`;
    document.getElementById("primary").prepend(player);
    const gear = player.querySelector(".ytp-settings-button");
    const menu = player.querySelector(".ytp-settings-menu");
    const video = player.querySelector("video");
    let revision = 0;
    let report = null;
    let gearClicks = 0;
    let videoClicks = 0;
    video.addEventListener("click", () => videoClicks++);
    const view = (name, outgoing = false) => \`
      <div class="ytp-panel \${outgoing ? "ytp-panel-animate-out" : ""}" data-fixture-view="\${name}">
        \${name === "sub" ? '<div class="ytp-panel-header"><button type="button">Back</button></div>' : ""}
        <div class="ytp-panel-menu">
          \${Array.from({ length: name === "root" ? 10 : 2 }, () => '<div class="ytp-menuitem" role="menuitem"><div class="ytp-menuitem-icon"></div><div class="ytp-menuitem-label">Native item</div><div class="ytp-menuitem-content">Summary</div></div>').join("")}
        </div>
      </div>\`;
    const later = (action) => requestAnimationFrame(() => requestAnimationFrame(action));
    const showView = (name) => {
      menu.style.width = name === "root" ? "247px" : "312px";
      menu.style.height = name === "root" ? "114px" : "108px";
      menu.innerHTML = view(name);
    };
    gear.addEventListener("click", () => {
      gearClicks++;
      const opening = gear.getAttribute("aria-expanded") === "false";
      const current = ++revision;
      gear.setAttribute("aria-expanded", String(opening));
      if (opening) {
        menu.style.transition = "";
        Object.assign(menu.style, { display: "block", opacity: "1", width: "247px", height: "114px" });
        menu.innerHTML = view("sub", true);
        later(() => { if (revision === current) { showView("root"); } });
      } else {
        if (document.fullscreenElement === player && innerWidth === 1083) {
          menu.style.transition = "opacity 48ms linear";
        }
        menu.firstElementChild?.classList.add("ytp-panel-animate-out");
        menu.firstElementChild?.setAttribute("aria-hidden", "true");
        Object.assign(menu.style, { width: "247px", height: "114px" });
        later(() => {
          if (revision === current) {
            menu.style.opacity = "0";
            if (!player.classList.contains("ytp-big-mode")) { menu.style.display = "none"; }
          }
        });
      }
    });
    window.addEventListener("message", (event) => {
      const frame = document.getElementById("ytt-settings-panel-frame");
      const data = event.data;
      if (event.source === frame?.contentWindow && data?.namespace === "YST_SETTINGS_PANEL" && data.type === "RESIZE") {
        report = data;
      }
    });
    const dimensions = (node, name) => {
      if (!node?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        node.hasAttribute("data-ytt-settings-preparing")) { return null; }
      const { width, height } = node.getBoundingClientRect();
      return [Math.round(width), Math.round(height), name];
    };
    const actions = {
      gear: () => gear.click(),
      ytt: () => document.getElementById("ytt-player-button").click(),
      root: () => showView("root"),
      sub: () => showView("sub"),
      narrow: () => { player.style.width = "250px"; },
      restore: () => { player.style.width = ""; },
      spa: () => {
        dispatchEvent(new Event("yt-navigate-start"));
        history.pushState({}, "", "/watch?v=fixture0002");
        const replacement = video.cloneNode();
        replacement.muted = false;
        player.querySelector("video").replaceWith(replacement);
        dispatchEvent(new Event("yt-navigate-finish"));
      }
    };
    window.yttMenuFrameStats = () => ({
      gearClicks, videoClicks, muted: player.querySelector("video").muted,
      paused: player.querySelector("video").paused,
      layoutReleased: !menu.hasAttribute("data-ytt-settings-menu"),
      focus: document.activeElement?.id
    });
    window.yttMenuFrames = (steps, count) => new Promise((resolve) => {
      const samples = [];
      const next = (time) => {
        for (const action of steps[samples.length] || []) { actions[action](); }
        // Capture geometry after the frame's animation callbacks and DOM observers run.
        setTimeout(() => {
          const host = document.getElementById("ytt-settings-panel-host");
          const panel = menu.querySelector(".ytp-panel");
          samples.push({
            time, native: dimensions(menu, panel?.dataset.fixtureView),
            ytt: dimensions(host, report?.rootView ? "root" : report ? "sub" : "pending"),
            yttInert: host ? host.inert : true,
            naturalYttHeight: report ? Math.ceil(report.height) : null,
            expanded: gear.getAttribute("aria-expanded") === "true"
          });
          if (samples.length < count) { requestAnimationFrame(next); } else { resolve(samples); }
        }, 0);
      };
      requestAnimationFrame(next);
    });
    return true;
  })()`);
  await until(() =>
    read(
      '!!document.getElementById("ytt-player-button") && document.querySelector("#movie_player video").muted'
    )
  );

  const frames = async (steps = {}, count = 14) => {
    const samples = await read(`yttMenuFrames(${JSON.stringify(steps)}, ${count})`);
    assert.ok(
      samples.every(({ native, ytt }) => !native || !ytt),
      JSON.stringify(samples)
    );
    return samples;
  };
  const visible = (samples, type) => samples.filter((sample) => sample[type]);
  const assertMenu = (samples, type, width, view, height) => {
    const seen = visible(samples, type);
    assert.ok(seen.length > 0, JSON.stringify(samples));
    for (const frame of seen) {
      assert.deepEqual(
        frame[type],
        [width, height ?? frame.naturalYttHeight, view],
        JSON.stringify(samples)
      );
    }
    return [seen[0][type], seen.at(-1)[type]];
  };
  const assertClose = (samples, type, width, height) => {
    const [first, last] = assertMenu(samples, type, width, "root", height);
    assert.equal(samples.at(-1)[type], null);
    return [first, last];
  };
  for (const [width, height] of [
    [1100, 900],
    [894, 923],
    [1083, 923]
  ]) {
    if (width !== 1100) {
      await setViewport(width, height);
      await read('document.getElementById("movie_player").classList.add("ytp-big-mode"); true');
      const result = await command(
        "Runtime.evaluate",
        {
          expression: 'document.getElementById("movie_player").requestFullscreen()',
          userGesture: true,
          awaitPromise: true
        },
        session
      );
      assert.equal(result.exceptionDetails, undefined);
      await until(() =>
        read(`(() => {
        const player = document.getElementById("movie_player");
        const r = player.getBoundingClientRect();
        return document.fullscreenElement === player && r.width === ${width} && r.height === ${height};
      })()`)
      );
    }
    const nativeHeight = width === 1100 ? 416 : 496;
    const nativeOpen = assertMenu(
      await frames({ 0: ["gear"] }),
      "native",
      360,
      "root",
      nativeHeight
    );
    const nativeClose = assertClose(await frames({ 2: ["gear"] }), "native", 360, nativeHeight);
    assert.equal((await read("yttMenuFrameStats()")).layoutReleased, true);
    const standaloneYtt = await frames({ 0: ["ytt"] });
    const yttOpen = assertMenu(standaloneYtt, "ytt", 360, "root");
    assert.deepEqual(yttOpen[0], yttOpen[1]);
    const yttClose = assertClose(await frames({ 2: ["ytt"] }), "ytt", 360);
    await frames({ 0: ["gear"] });
    const gearClicksBeforeSwitch = (await read("yttMenuFrameStats()")).gearClicks;
    const switchToYtt = await frames({ 2: ["ytt"] }, 20);
    assert.equal((await read("yttMenuFrameStats()")).gearClicks - gearClicksBeforeSwitch, 1);
    assert.equal(switchToYtt.at(-1).expanded, false);
    assertMenu(switchToYtt, "native", 360, "root", nativeHeight);
    assertMenu(switchToYtt, "ytt", 360, "root");
    const lastNativeIndex = switchToYtt.findLastIndex((sample) => sample.native);
    const firstYttIndex = switchToYtt.findIndex((sample) => sample.ytt);
    assert.ok(lastNativeIndex < firstYttIndex, JSON.stringify(switchToYtt));
    const switchGapMs = Math.round(
      switchToYtt[firstYttIndex].time - switchToYtt[lastNativeIndex].time
    );
    assert.ok(switchGapMs >= 65, JSON.stringify({ width, height, switchGapMs, switchToYtt }));
    assert.ok(
      switchToYtt.slice(lastNativeIndex + 1, firstYttIndex).every((sample) => sample.yttInert),
      JSON.stringify(switchToYtt)
    );
    const switchToNative = await frames({ 2: ["gear"] });
    assert.equal(switchToNative.at(-1).expanded, true);
    assertMenu(switchToNative, "ytt", 360, "root");
    assertMenu(switchToNative, "native", 360, "root", nativeHeight);
    assert.ok(
      switchToNative.findLastIndex((sample) => sample.ytt) <
        switchToNative.findIndex((sample) => sample.native)
    );
    assertMenu(await frames({ 0: ["sub"] }), "native", 312, "sub", width === 1100 ? 144 : 160);
    assertMenu(await frames({ 0: ["root"] }), "native", 360, "root", nativeHeight);
    console.log(
      "Menu frames",
      JSON.stringify({
        viewport: [width, height],
        nativeOpen,
        nativeClose,
        yttOpen,
        yttClose,
        firstYttFrame: standaloneYtt.findIndex((sample) => sample.ytt),
        nativeToYtt: [lastNativeIndex, firstYttIndex],
        nativeToYttGapMs: switchGapMs,
        yttToNative: [
          switchToNative.findLastIndex((sample) => sample.ytt),
          switchToNative.findIndex((sample) => sample.native)
        ]
      })
    );
    if (width !== 1100) {
      await read("document.exitFullscreen().then(() => true)");
    }
    await frames({ 0: ["gear"] });
  }
  await frames({ 0: ["gear"] });
  const abandoned = await frames({ 0: ["ytt", "ytt"] }, 18);
  assert.ok(abandoned.every((sample) => !sample.ytt) && !abandoned.at(-1).native);
  await frames({ 0: ["gear"] });
  const cancelledMidDelay = await frames({ 0: ["ytt"], 3: ["gear"] }, 18);
  assert.ok(
    cancelledMidDelay.every((sample) => !sample.ytt) &&
      cancelledMidDelay.at(-1).native &&
      cancelledMidDelay.at(-1).expanded,
    JSON.stringify(cancelledMidDelay)
  );
  assertMenu(await frames({ 0: ["ytt"] }, 18), "ytt", 360, "root");
  await frames({ 0: ["ytt"] });
  const rapid = await frames({ 0: ["gear", "gear", "ytt", "ytt", "gear", "ytt"], 1: ["gear"] }, 18);
  assert.ok(
    rapid.at(-1).native && rapid.at(-1).expanded && !rapid.at(-1).ytt,
    JSON.stringify(rapid)
  );
  const subPending = await frames({ 0: ["ytt", "ytt", "ytt"] }, 18);
  assertMenu(subPending, "ytt", 360, "root");
  const iframe = await playerPanelWorld(session, origin);
  await iframe('document.getElementById("openStylePage").click(); true');
  await until(() => read('document.getElementById("ytt-settings-panel-host").offsetWidth === 247'));
  assertMenu(await frames(), "ytt", 247, "sub");
  await iframe('document.getElementById("styleBack").click(); true');
  await until(() => read('document.getElementById("ytt-settings-panel-host").offsetWidth === 360'));
  assertMenu(await frames(), "ytt", 360, "root");
  await frames({ 0: ["ytt", "narrow"] });
  assertMenu(await frames({ 0: ["ytt"] }), "ytt", 226, "root");
  await frames({ 0: ["ytt"], 1: ["gear"] });
  assertMenu(await frames(), "native", 226, "root", 496);
  await frames({ 0: ["gear", "restore"] });
  await frames({ 0: ["ytt"], 3: ["spa"] });
  assert.equal((await frames()).at(-1).ytt, null);
  assertMenu(await frames({ 0: ["gear"] }), "native", 360, "root", 496);
  await frames({ 0: ["gear"] });
  const withNotice = assertMenu(await frames({ 0: ["ytt"] }), "ytt", 360, "root");
  await frames({ 0: ["ytt"] });
  await readWorker("chrome.storage.local.set({ modelId: YTT.Constants.CHROME_LOCAL_MODEL_ID })");
  const withoutNotice = assertMenu(await frames({ 0: ["ytt"] }), "ytt", 360, "root");
  assert.deepEqual(withNotice[0], withNotice[1]);
  assert.deepEqual(withoutNotice[0], withoutNotice[1]);
  assert.ok(withNotice[0][1] > withoutNotice[0][1]);
  console.log(
    "YTT first visible frame with/without configuration hint:",
    withNotice[0],
    withoutNotice[0]
  );
  const stats = await read("yttMenuFrameStats()");
  assert.equal(stats.focus, "ytt-settings-panel-frame");
  assert.equal(stats.videoClicks, 0);
  assert.equal(stats.paused, true);
  assert.equal(stats.muted, true);
  console.log(
    "Menu frames: rapid input, submenus, 226 px recovery, SPA, focus and muted video passed"
  );
}

const youtube = "https://www.youtube.com";
const currentId = "fixture0001";
const watch = "/watch?v=" + currentId;

async function verifySharedToggleLanguage({ read, workerRead, selector, content, key }) {
  const before = await read(`(${content})`);
  await read(
    `window.localeSharedToggle = document.querySelector(${JSON.stringify(selector)}); true`
  );
  for (const lang of ["en", "ja", "ko", "zh-CN"]) {
    const bundle = JSON.parse(await readFile(join(root, "src/locales", lang + ".json"), "utf8"));
    await workerRead(`chrome.storage.local.set({ uiLanguage: "${lang}" })`);
    await until(() => read(`localeSharedToggle.textContent === ${JSON.stringify(bundle[key])}`));
    assert.equal(
      await read(`document.querySelector(${JSON.stringify(selector)}) === localeSharedToggle`),
      true
    );
    assert.deepEqual(await read(`(${content})`), before);
  }
}

async function testPageContentPanelsLanguage({ page, worker, read }) {
  await evaluate(
    worker,
    `(async () => {
    await updateApiKey(crypto.randomUUID());
    await chrome.storage.local.set({ uiLanguage: "zh-CN", targetLanguage: "zh-CN",
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID, titleTranslateEnabled: true, titleTranslateMain: true });
    globalThis.fetch = async (_url, options) => {
      const items = JSON.parse(JSON.parse(options.body).messages[1].content).itemsToTranslate;
      titleTestFetches.push(items.map(({ text }) => text));
      await new Promise(resolve => { globalThis.finishPageTitle = resolve; });
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
        translations: items.map(({ id, text }) => ({ id, translation: "标题译文 " + text }))
      }) } }] });
    };
  })()`
  );
  await command("Page.navigate", { url: youtube + watch }, page);
  await until(() => read('!!document.querySelector("ytd-watch-metadata #title h1")'));
  await read(`document.querySelector("#primary").insertAdjacentHTML("afterbegin",
    '<div id="movie_player" style="position:relative;width:700px;height:400px"><video muted></video><div class="ytp-chrome-bottom"></div></div>');
    document.querySelector("ytd-watch-flexy").insertAdjacentHTML("beforeend", \`
      <ytd-engagement-panel-section-list-renderer target-id="engagement-panel-macro-markers-description-chapters"
        visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED">
        <chip-bar-view-model><div class="ytChipBarViewModelChipBarScrollContainer" role="tablist">
          <button role="tab" aria-selected="false">Timeline</button>
          <button role="tab" aria-selected="true">Chapters</button>
          <button role="tab" aria-selected="false">Transcript</button>
        </div></chip-bar-view-model>
        <ytd-macro-markers-list-renderer panel-content-visible><div id="contents">
          <ytd-macro-markers-list-item-renderer>0:01 Native chapter</ytd-macro-markers-list-item-renderer>
        </div></ytd-macro-markers-list-renderer>
      </ytd-engagement-panel-section-list-renderer>\`);
    document.dispatchEvent(new Event("yst-toggle-settings-panel")); true`);
  const nativeButton = 'document.querySelector(".ytt-native-translation-toggle")';
  const frame = 'document.getElementById("ytt-settings-panel-frame")';
  const title = 'document.querySelector("ytd-watch-metadata h1 yt-formatted-string")';
  const titleToggle =
    'document.querySelector("ytd-watch-metadata .ytt-video-title-original-toggle")';
  const chapter = 'document.querySelector("ytd-macro-markers-list-item-renderer")';
  await until(() => read(`${nativeButton}?.textContent === "翻译" && !!${frame}`));
  await read(
    `window.languageNativeButton = ${nativeButton}; window.languageFrame = ${frame}; true`
  );
  const isolated = await extensionWorld(page);
  await isolated(`globalThis.pageTitleRun = YTT.VideoTitleTranslation.translateLoaded(); true`);
  await until(() => evaluate(worker, 'typeof finishPageTitle === "function"'));
  const changeLanguage = async (lang) => {
    const bundle = JSON.parse(await readFile(join(root, "src/locales", lang + ".json"), "utf8"));
    await evaluate(worker, `chrome.storage.local.set({ uiLanguage: "${lang}" })`);
    await until(() =>
      read(`languageNativeButton.textContent === ${JSON.stringify(bundle["common.action.translate"])} &&
      languageFrame.title === ${JSON.stringify(bundle["panel.pageTitle"])}`)
    );
    assert.equal(
      await read(`languageNativeButton.getAttribute("aria-label")`),
      bundle["nativePanel.action.translateVideoContents"]
    );
    assert.equal(
      await read(`${nativeButton} === languageNativeButton && ${frame} === languageFrame`),
      true
    );
    assert.equal(await read(`${chapter}.textContent`), "0:01 Native chapter");
    assert.equal(await read('document.querySelector("#movie_player video").muted'), true);
    return bundle;
  };
  await changeLanguage("en");
  assert.equal(await read(`${title}.textContent`), "Main title");
  assert.equal(await evaluate(worker, "titleTestFetches.length"), 1);
  await evaluate(worker, "finishPageTitle(); true");
  await until(() => read(`${titleToggle}?.textContent === "Show original"`));
  await read(`window.languageTitleToggle = ${titleToggle}; true`);
  for (const lang of ["ja", "ko", "zh-CN"]) {
    const bundle = await changeLanguage(lang);
    assert.equal(await read(`${titleToggle} === languageTitleToggle`), true);
    assert.equal(
      await read(`languageTitleToggle.textContent`),
      bundle["common.action.showOriginal"]
    );
    assert.equal(await read(`${title}.textContent`), "标题译文 Main title");
  }
  await read("languageTitleToggle.click(); true");
  const bundle = await changeLanguage("en");
  assert.equal(await read(`${titleToggle} === languageTitleToggle`), true);
  assert.equal(
    await read("languageTitleToggle.textContent"),
    bundle["common.action.showTranslation"]
  );
  assert.equal(await read(`${title}.textContent`), "Main title");
  assert.equal(await evaluate(worker, "titleTestFetches.length"), 1);
  console.log(
    "Page titles, native chapter button and player iframe updated in place across four languages"
  );
}

async function testTwelveInterfaceLanguages({ page, worker, origin, targetId, read }) {
  const rejectedPromises = [];
  observeRuntimeException = ({ text, exception }) => {
    if (text === "Uncaught (in promise)") {
      rejectedPromises.push(exception?.description || text);
    }
  };
  const work = (source) => evaluate(worker, source);
  await work(
    'chrome.storage.local.set({ uiLanguage: "en", targetLanguage: "ja", enabled: false })'
  );
  const nativeMetadata = await work(`({
    name: chrome.i18n.getMessage("extensionName"),
    description: chrome.i18n.getMessage("extensionDescription"),
    title: chrome.i18n.getMessage("extensionActionTitle"),
    manifestDescription: chrome.runtime.getManifest().description
  })`);
  assert.equal(nativeMetadata.name, "YouTube Translation Tool");
  assert.equal(nativeMetadata.title, nativeMetadata.name);
  assert.equal(nativeMetadata.manifestDescription, nativeMetadata.description);
  assert(nativeMetadata.description.trim().length > 0);

  const openSettings = async (filename) => {
    const { targetId } = await command("Target.createTarget", {
      url: `${origin}/src/settings/${filename}.html`,
      background: true
    });
    const session = await attach(targetId);
    await command("Runtime.enable", {}, session);
    const get = (expression) => evaluate(session, expression);
    await until(() => get('document.getElementById("uiLanguage")?.disabled === false'));
    return { get, session };
  };
  const modern = await openSettings("settings");
  const redirected = await openSettings("legacy-settings");
  const options =
    '[...document.getElementById("uiLanguage").options].map(({ value, text }) => [value,text])';
  const expectedOptions = [
    ["zh-CN", "简体中文"],
    ["zh-TW", "繁體中文"],
    ["en", "English"],
    ["ja", "日本語"],
    ["ko", "한국어"],
    ["de", "Deutsch"],
    ["fr", "Français"],
    ["es", "Español"],
    ["pt-BR", "Português (Brasil)"],
    ["ru", "Русский"],
    ["ar", "العربية"],
    ["hi", "हिन्दी"]
  ];
  assert.deepEqual(await modern.get(options), expectedOptions);
  assert.deepEqual(await redirected.get(options), expectedOptions);
  assert.deepEqual(
    await modern.get("Object.keys(YTT.UILanguage.languages).filter(YTT.UILanguage.isLoaded)"),
    ["en"]
  );

  await command("Target.activateTarget", { targetId });
  await command("Page.navigate", { url: youtube + watch }, page);
  await until(() => read('!!document.querySelector("ytd-watch-metadata #title h1")'));
  const initialNative = await read(`[document.documentElement.lang, document.documentElement.dir,
    document.querySelector("ytd-watch-metadata #title h1").textContent]`);
  await read(`document.querySelector("#primary").insertAdjacentHTML("afterbegin",
    '<div id="movie_player" style="position:relative;width:680px;height:410px"><video muted></video><div class="ytp-chrome-bottom"></div></div>');
    document.dispatchEvent(new Event("yst-toggle-settings-panel")); true`);
  const panel = await playerPanelWorld(page, origin);
  const isolated = await extensionWorld(page);
  await command("DOM.enable", {}, page);
  const getButton = () =>
    floatingButtonState(page).catch((error) => {
      if (error.message === "Could not find node with given id") {
        return null;
      }
      throw error;
    });
  await until(() => read('document.querySelector("video")?.muted === true'));

  const bundles = new Map();
  for (const [code] of expectedOptions) {
    bundles.set(
      code,
      JSON.parse(await readFile(join(root, "src/locales", code + ".json"), "utf8"))
    );
  }
  const expectRoot = (get, code) =>
    until(() =>
      get(`document.documentElement?.lang === ${JSON.stringify(code)} &&
      getComputedStyle(document.documentElement).direction === "${code === "ar" ? "rtl" : "ltr"}"`)
    );
  const expectText = (get, key, bundle) =>
    until(() =>
      get(`document.querySelector('[data-i18n="${key}"]')?.textContent.trim() ===
      ${JSON.stringify(bundle[key])}`)
    );
  const select = (code) =>
    modern.get(`(() => {
    const select = document.getElementById("uiLanguage");
    select.value = ${JSON.stringify(code)};
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  for (const [code, bundle] of bundles) {
    await select(code);
    await Promise.all([
      expectRoot(modern.get, code),
      expectRoot(redirected.get, code),
      expectRoot(panel, code),
      expectText(modern.get, "settings.general.interfaceLanguage", bundle),
      expectText(panel, "player.controls.subtitleTranslation", bundle),
      until(
        async () =>
          (await getButton())?.label === bundle["pageTranslation.action.translateTitlesAndComments"]
      )
    ]);
    assert.equal(await redirected.get('document.getElementById("uiLanguage").value'), code);
    assert.equal(await isolated(`YTT.UILanguage.isLoaded(${JSON.stringify(code)})`), true);
    if (code === "ar") {
      assert.equal(
        await modern.get('getComputedStyle(document.getElementById("apiKey")).direction'),
        "ltr"
      );
      assert.equal(
        await panel('getComputedStyle(document.getElementById("positionX")).direction'),
        "ltr"
      );
      assert.equal(
        await modern.get(`(() => {
        const s = document.getElementById("uiLanguage");
        const r = s.getBoundingClientRect();
        return r.width > 0 && r.left >= 0 && r.right <= innerWidth;
      })()`),
        true
      );
    }
    assert.deepEqual(
      await read(`[document.documentElement.lang, document.documentElement.dir,
      document.querySelector("ytd-watch-metadata #title h1").textContent]`),
      initialNative
    );
  }
  assert.equal(
    await work('chrome.storage.local.get("targetLanguage").then(v => v.targetLanguage)'),
    "ja"
  );

  // Keep a synthetic title translation in flight while Arabic feedback is replaced by Hindi.
  await isolated(`(() => {
    globalThis.i18nMockRequests = 0;
    YTT.VideoTitleTranslation = { ...YTT.VideoTitleTranslation, translateLoaded() {
      i18nMockRequests++;
      return new Promise((resolve) => {
        globalThis.finishI18nTitle = () => resolve({ detected: 2, applied: 2, cached: 0 });
      });
    } };
    YTT.CommentTranslation.hasViewportCandidates = () => false;
    return true;
  })()`);
  await select("ar");
  const expectFeedback = async (key, code, direction, value) => {
    const message = bundles.get(code)[key].replace("{0}", value);
    const state = await until(async () => {
      const state = await getButton();
      return state?.feedback === message && state;
    });
    assert.equal(state.feedbackDirection, direction);
    assert.equal(state.feedbackFits, true, JSON.stringify(state));
  };
  await until(
    async () =>
      (await getButton())?.label ===
      bundles.get("ar")["pageTranslation.action.translateTitlesAndComments"]
  );
  const { x, y } = await read(`(() => {
    const b = document.querySelector("ytt-page-translation-button").getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  })()`);
  await command(
    "Input.dispatchMouseEvent",
    { type: "mousePressed", x, y, button: "left", clickCount: 1 },
    page
  );
  await command(
    "Input.dispatchMouseEvent",
    { type: "mouseReleased", x, y, button: "left", clickCount: 1 },
    page
  );
  await expectFeedback("pageTranslation.result.running", "ar", "rtl");
  await select("hi");
  await expectFeedback("pageTranslation.result.running", "hi", "ltr");
  await isolated("finishI18nTitle(); true");
  await expectFeedback("common.status.translationComplete", "hi", "ltr");
  assert.equal(await isolated("i18nMockRequests"), 1);

  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.replaceState({}, "", "/");
    document.querySelector("main").innerHTML = ${JSON.stringify(home)};
    window.dispatchEvent(new Event("yt-navigate-finish"));
    document.querySelector("main").append(document.createElement("video")); true`);
  const expectHome = () =>
    until(
      async () => (await getButton())?.label === bundles.get("hi")["description.translateTitles"]
    );
  await expectHome();
  await until(() => read('document.querySelector("main video")?.muted === true'));
  await command("Page.reload", {}, page);
  await expectHome();
  await command("Page.reload", {}, modern.session);
  await expectRoot(modern.get, "hi");
  observeRuntimeException = undefined;
  assert.deepEqual(rejectedPromises, []);
  console.log(
    "Twelve UI languages, native metadata, Arabic direction, active feedback, SPA and reload passed"
  );
}

async function testFloatingButtonLanguage({ page, worker, read }) {
  const storage = (settings) =>
    evaluate(worker, `chrome.storage.local.set(${JSON.stringify(settings)})`);
  const buttonState = () => floatingButtonState(page);
  const changeLanguage = (uiLanguage) => storage({ uiLanguage });
  const expectLabel = async (expected) => {
    const state = await until(async () => {
      const candidate = await buttonState();
      return candidate?.label === expected && candidate;
    });
    assert.equal(state.title, expected);
    return state;
  };
  const expectFeedback = async (expected) => {
    let actual;
    const state = await until(async () => {
      const candidate = await buttonState();
      actual = candidate?.feedback;
      return candidate?.feedback === expected && candidate;
    }).catch(() => assert.fail(`Expected feedback "${expected}", received "${actual}"`));
    assert.equal(state.feedbackFits, true, JSON.stringify(state));
    return state;
  };
  const mouse = (type, position, options = {}) =>
    command("Input.dispatchMouseEvent", { type, ...position, ...options }, page);
  const click = async (point) => {
    await mouse("mousePressed", point, { button: "left", buttons: 1, clickCount: 1 });
    await mouse("mouseReleased", point, { button: "left", clickCount: 1 });
  };
  const center = () =>
    read(`(() => {
      const { x, y, width, height } = document.querySelector("ytt-page-translation-button").getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);

  await storage({ uiLanguage: "zh-CN", autoDimPageTranslationButton: false });
  await command("Page.navigate", { url: youtube + watch }, page);
  await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
  await command("DOM.enable", {}, page);
  await expectLabel("翻译标题和评论");
  await read(`window.fixtureFloating = document.querySelector("ytt-page-translation-button");
    document.documentElement.style.colorScheme = "light";
    const video = document.createElement("video");
    video.id = "floating-test-video";
    document.querySelector("#primary").append(video); true`);
  await until(() => read('document.querySelector("#floating-test-video").muted'));
  const beforeDrag = await center();
  const afterDrag = { x: beforeDrag.x - 60, y: beforeDrag.y + 30 };
  await mouse("mousePressed", beforeDrag, { button: "left", buttons: 1, clickCount: 1 });
  await mouse("mouseMoved", afterDrag, { button: "left", buttons: 1 });
  await mouse("mouseReleased", afterDrag, { button: "left", clickCount: 1 });
  assert.deepEqual(await center(), afterDrag);
  const saved = { x: afterDrag.x - 26, y: afterDrag.y - 26 };
  await until(async () => {
    const reply = await evaluate(worker, "getPageTranslationButtonPosition()");
    return reply.position?.x === saved.x && reply.position?.y === saved.y;
  });

  const isolated = await extensionWorld(page);
  await isolated(`(() => {
    globalThis.floatingFixture = { dispatches: [], cache: new Map([["prior", "Cached title"]]) };
    const translateTitles = ({ includeErrorCode }) => {
      floatingFixture.dispatches.push({ kind: "titles", includeErrorCode });
      return new Promise((resolve) => {
        floatingFixture.finish = () => {
          const title = document.querySelector("ytd-watch-metadata h1 yt-formatted-string");
          if (title) {
            title.textContent = "Mock translated title";
            floatingFixture.cache.set("watch", title.textContent);
          }
          resolve({ detected: 2, applied: 1, cached: 1 });
        };
      });
    };
    YTT.VideoTitleTranslation = { ...YTT.VideoTitleTranslation, translateLoaded: translateTitles };
    YTT.CommentTranslation.hasViewportCandidates = () => location.pathname === "/watch";
    YTT.CommentTranslation.translateLoaded = (report) => {
      floatingFixture.dispatches.push({ kind: "comments" });
      report({ translated: 1, failed: 0, pending: 1, limit: 20 });
      return Promise.resolve("done");
    };
    const translateDescription = (_click, _settled, { includeErrorCode }) => {
      floatingFixture.dispatches.push({ kind: "description", includeErrorCode });
      return Promise.resolve("done");
    };
    YTT.VideoDescriptionTranslation = {
      ...YTT.VideoDescriptionTranslation, translateLoaded: translateDescription
    };
    return true;
  })()`);
  await click(afterDrag);
  assert.equal((await expectFeedback("正在翻译")).background, "rgb(36, 36, 36)");
  await changeLanguage("en");
  await expectLabel("Translate titles and comments");
  await expectFeedback("Translating");
  await read('document.documentElement.setAttribute("dark", ""); true');
  await until(async () => (await buttonState()).background === "rgb(245, 245, 245)");
  await changeLanguage("ja");
  await expectLabel("タイトルとコメントを翻訳");
  await expectFeedback("翻訳中");
  await changeLanguage("ko");
  await expectLabel("제목과 댓글 번역");
  await expectFeedback("번역 중");
  await isolated("floatingFixture.finish(); true");
  await expectFeedback("번역 완료");
  await changeLanguage("en");
  await expectLabel("Translate titles and comments");
  await expectFeedback("Translation complete");
  assert.deepEqual(await isolated("floatingFixture.dispatches"), [
    { kind: "titles", includeErrorCode: true },
    { kind: "comments" },
    { kind: "description", includeErrorCode: true }
  ]);
  assert.deepEqual(await isolated("Array.from(floatingFixture.cache)"), [
    ["prior", "Cached title"],
    ["watch", "Mock translated title"]
  ]);

  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.replaceState({}, "", "/");
    document.querySelector("main").innerHTML = ${JSON.stringify(home)};
    window.dispatchEvent(new Event("yt-navigate-finish"));
    document.querySelector("main").append(document.createElement("video")); true`);
  await expectLabel("Translate titles");
  for (const [lang, expected] of [
    ["zh-CN", "翻译标题"],
    ["ja", "タイトルを翻訳"],
    ["ko", "제목 번역"],
    ["en", "Translate titles"]
  ]) {
    await changeLanguage(lang);
    await expectLabel(expected);
  }
  assert.equal(
    await read('document.querySelector("ytt-page-translation-button") === fixtureFloating'),
    true
  );
  assert.deepEqual(await center(), afterDrag);
  assert.equal(
    await read('[...document.querySelectorAll("video")].every((video) => video.muted)'),
    true
  );
  await click(afterDrag);
  await expectFeedback("Translating");
  await isolated("floatingFixture.finish(); true");
  await expectFeedback("Translation complete");
  assert.equal(await isolated("floatingFixture.dispatches.length"), 4);
  await command("Page.reload", {}, page);
  await until(() =>
    read('!window.fixtureFloating && !!document.querySelector("ytt-page-translation-button")')
  );
  await expectLabel("Translate titles");
  await until(async () => (await center()).x === afterDrag.x);
  assert.deepEqual(await center(), afterDrag);
  assert.equal(
    await read(`(() => {
    const video = document.createElement("video");
    document.querySelector("main").append(video);
    return video.muted;
  })()`),
    true
  );
  assert.deepEqual(
    await evaluate(
      worker,
      'chrome.storage.local.get(["uiLanguage", "autoDimPageTranslationButton"])'
    ),
    {
      uiLanguage: "en",
      autoDimPageTranslationButton: false
    }
  );
  assert.deepEqual(await evaluate(worker, "titleTestFetches"), []);
  console.log(
    "Floating button four-language labels, progress, result, drag, theme and SPA/reload passed"
  );
}

const playlistId = "PLfixture";
const playlist = "/playlist?list=" + playlistId;
const watchPlaylist = watch + "&list=" + playlistId;
const legacy =
  '<a href="/watch?v=fixture0002"><span id="video-title">Legacy title</span><span id="video-title">Duplicate</span></a><span>Channel · 1M views</span>';
function lockup(className, text = "Modern title") {
  return `<yt-lockup-view-model><yt-lockup-metadata-view-model><h3><a class="${className}" href="/watch?v=fixture0003">${text}</a></h3><a href="/@channel">Channel</a></yt-lockup-metadata-view-model></yt-lockup-view-model>`;
}
const modern = lockup("ytLockupMetadataViewModelTitle");
const live = lockup("ytLockupMetadataViewModelTitle", "Live news");
const replay = lockup("ytLockupMetadataViewModelTitle", "Live replay");
const subscriptions = `<ytd-browse page-subtype="subscriptions"><h2>Latest</h2>
  <ytd-rich-item-renderer>${live}</ytd-rich-item-renderer>
  <ytd-video-renderer>${legacy}</ytd-video-renderer>
  <ytd-rich-item-renderer>${replay}</ytd-rich-item-renderer>
  <div style="height:1200px"></div>
  <div id="continuation"></div>
</ytd-browse>`;
const historyPath = "/feed/history";
const historyCard = (text, href = "/watch?v=history0001") => `<yt-lockup-view-model>
  <a href="${href}" class="ytLockupViewModelContentImage" aria-hidden="true">Thumbnail</a>
  <yt-lockup-metadata-view-model>
    <h3><a class="ytLockupMetadataViewModelTitle" href="${href}"><span>${text}</span></a></h3>
    <a href="/@fixture">History channel</a><span>1M views</span>
  </yt-lockup-metadata-view-model>
</yt-lockup-view-model>`;
const historyCards = `${historyCard("Watched video")}
  <ytd-video-renderer id="history-title-layout"><div id="meta">
    <div id="title-wrapper" style="display:flex;flex-wrap:nowrap">
      <h3 class="title-and-badge" style="flex:1;min-width:0;margin:0">
        <a id="video-title" href="/watch?v=history0002" style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Legacy history video</a>
      </h3>
      <button id="menu" type="button">Menu</button>
    </div>
    <ytd-video-meta-block>History channel · 1M views</ytd-video-meta-block>
  </div></ytd-video-renderer>
  ${historyCard("Watched Short", "/shorts/history0003")}`;
const watchHistory = `<ytd-browse page-subtype="history">
  <h1>Watch history</h1><input placeholder="Search watch history"><button>Manage history</button>
  <button id="history-videos">Videos</button><button id="history-all">All</button>
  <ytd-item-section-renderer><h2>Today</h2><div id="contents">
    <div id="history-items">${historyCards}</div>
    ${historyCard("Invalid video", "/watch?v=invalid")}
    ${historyCard("Ambiguous video", "/watch?v=history0003&v=history0004")}
    ${historyCard("External video", "https://example.com/watch?v=history0003")}
    ${historyCard("Playlist", "/playlist?list=PLhistory")}
    <ytd-ad-slot-renderer>${historyCard("Ad")}</ytd-ad-slot-renderer>
    <span id="video-title">Unowned title</span>
    <div style="height:1200px"></div><div id="history-continuation"></div>
  </div></ytd-item-section-renderer>
</ytd-browse>`;
const downloadsPath = "/feed/downloads";
const cssClippedTitle = "The complete video title extends far past its CSS clipping boundary";
const fullDownloadTitle = "Downloaded title with complete metadata";
const downloadCard = (text, href, full = text) => `<ytd-rich-item-renderer><ytd-rich-grid-media>
  <ytd-thumbnail><a id="thumbnail" href="${href}" aria-hidden="true">Thumbnail</a></ytd-thumbnail>
  <h3><a id="video-title-link" href="${href}" title="${full}">
    <yt-formatted-string id="video-title" style="display:block;width:10em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${text}</yt-formatted-string>
  </a></h3><a href="/@channel">Channel</a><span>1M views</span><button>Manage download</button>
</ytd-rich-grid-media></ytd-rich-item-renderer>`;
const downloadsFixture = `<ytd-browse><h1>Downloads</h1><button>Download settings</button>
  <ytd-rich-grid-renderer><ytd-rich-section-renderer><ytd-rich-shelf-renderer>
    <h2>Smart downloads</h2><div id="downloads-items">
      ${downloadCard(cssClippedTitle, "/watch?v=download001&list=PPSV")}
      ${downloadCard("Downloaded title…", "/watch?list=PPSV&v=download002", fullDownloadTitle)}
      ${downloadCard("No full text...", "/watch?v=download003", "")}
      ${downloadCard("Partial…", "/watch?v=download004", "Different metadata")}
      ${downloadCard("Shorts", "/shorts/download005")}
      ${downloadCard("Invalid ID", "/watch?v=invalid&list=PPSV")}
      ${downloadCard("Ambiguous ID", "/watch?v=download008&v=download009&list=PPSV")}
      ${downloadCard("Playlist", "/playlist?list=PPSV")}
      <ytd-ad-slot-renderer>${downloadCard("Ad", "/watch?v=download006")}</ytd-ad-slot-renderer>
      <a id="video-title-link" href="/watch?v=download007">Unowned title</a>
    </div>
  </ytd-rich-shelf-renderer></ytd-rich-section-renderer></ytd-rich-grid-renderer>
</ytd-browse>`;
const channel = `<ytd-browse page-subtype="channels"><h1>Channel name</h1>
  <ytd-channel-video-player-renderer>
    <yt-formatted-string id="title"><a href="/watch?v=fixture0007"><span>Featured video</span></a></yt-formatted-string>
    <div>Channel · 23 hours ago</div><div>Description</div>
  </ytd-channel-video-player-renderer>
  <ytd-shelf-renderer><h2>
    <a id="shelf-playlist-link" href="/playlist?list=PLshelf"><span id="title">Featured playlist section</span></a>
    <a id="play-all" href="/watch?v=fixture0003&list=PLshelf">Play all</a>
  </h2>
    <yt-horizontal-list-renderer id="carousel" style="display:flex; width:240px; overflow:hidden">
      <div style="min-width:240px">${modern.replace('v=fixture0003"', 'v=fixture0003&list=PLfixture"')}</div>
      <div style="min-width:240px"><ytd-grid-video-renderer>${legacy.replace("Legacy title", "Carousel video")}</ytd-grid-video-renderer></div>
    </yt-horizontal-list-renderer>
    <yt-lockup-view-model><yt-lockup-metadata-view-model>
      <a class="ytLockupMetadataViewModelTitle" href="/playlist?list=PL123">Playlist name</a>
      <a class="ytLockupMetadataViewModelTitle" href="/watch?v=fixture0003&start_radio=1">Mix name</a>
    </yt-lockup-metadata-view-model></yt-lockup-view-model>
  </ytd-shelf-renderer>
  <ytd-shelf-renderer><h2><a id="other-section-link" href="/@KBSKpop/videos"><span id="title">Other section</span></a></h2></ytd-shelf-renderer>
</ytd-browse>`;
const channelTab = (card) => `<ytd-browse page-subtype="channels">
  <ytd-rich-grid-renderer><ytd-rich-item-renderer>${card}</ytd-rich-item-renderer></ytd-rich-grid-renderer>
</ytd-browse>`;
const modernPlaylistRow = modern.replace('v=fixture0003"', 'v=fixture0003&list=PLfixture"');
const playlistRows = `<ytd-playlist-video-renderer>
  <a id="video-title" href="/watch?v=fixture0002&list=PLfixture">Legacy title</a>
  <span>Publisher · 12 minutes</span>
</ytd-playlist-video-renderer>${modernPlaylistRow}`;
const library = `<ytd-browse page-subtype="you"><yt-horizontal-list-renderer>
  ${modern}<ytd-playlist-renderer><a id="playlist-title" href="/playlist?list=LL">Liked videos</a></ytd-playlist-renderer>
  <ytd-grid-playlist-renderer><a id="playlist-title" href="${playlist}">Personal playlist</a></ytd-grid-playlist-renderer>
</yt-horizontal-list-renderer></ytd-browse>`;
const pages = {
  ...postPages,
  "/feed/you": library,
  "/feed/playlists": library.replace('page-subtype="you"', 'page-subtype="playlists"'),
  "/feed/subscriptions": subscriptions,
  [historyPath]: watchHistory,
  [downloadsPath]: downloadsFixture,
  "/@KBSKpop": channel,
  "/@KBSKpop/videos": channelTab(modern),
  "/@KBSKpop/streams": channelTab(replay),
  "/@KBSKpop/playlists": channelTab(
    modern
      .replace(
        "<yt-lockup-metadata-view-model>",
        "<yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model><yt-lockup-metadata-view-model>"
      )
      .replace('v=fixture0003"', 'v=fixture0003&list=PLfixture"')
      .replace("Modern title", "Playlist name")
  ),
  "/playlist": `<ytd-browse page-subtype="playlist"><yt-page-header-view-model><h1>Playlist name</h1></yt-page-header-view-model>${playlistRows}
    <div style="height:1200px"></div><div id="playlist-continuation"></div>
  </ytd-browse>`,
  "/results": `<ytd-search page-subtype="search"><ytd-two-column-search-results-renderer><ytd-section-list-renderer><ytd-item-section-renderer><div id="contents"></div></ytd-item-section-renderer></ytd-section-list-renderer></ytd-two-column-search-results-renderer></ytd-search>`
};
const home = `<ytd-browse page-subtype="home"><ytd-rich-grid-renderer>
  <ytd-rich-item-renderer><ytd-rich-grid-media>${legacy}</ytd-rich-grid-media></ytd-rich-item-renderer>
  <ytd-rich-item-renderer>${modern}</ytd-rich-item-renderer>
  <ytd-rich-item-renderer hidden>${legacy}</ytd-rich-item-renderer>
  <ytd-rich-item-renderer><a id="video-title" href="/@channel">Not a video</a></ytd-rich-item-renderer>
  <ytd-rich-item-renderer><a id="video-title" href="/watch?v=short">Invalid ID</a></ytd-rich-item-renderer>
  <ytd-rich-item-renderer><a id="video-title" href="/shorts/fixture0002">Short</a></ytd-rich-item-renderer>
  <ytd-rich-item-renderer style="height:5px;overflow:hidden"><div style="margin-top:15px">${legacy}</div></ytd-rich-item-renderer>
  <div style="height:1200px"></div>
  <ytd-rich-item-renderer id="later">${lockup("yt-lockup-metadata-view-model__title", "Later title")}</ytd-rich-item-renderer>
</ytd-rich-grid-renderer></ytd-browse>`;
const playback = `<ytd-watch-flexy video-id="${currentId}">
  <div id="primary"><ytd-watch-metadata><div id="title"><h1 style="font: 700 24px/32px sans-serif"><yt-formatted-string>Main title</yt-formatted-string></h1></div><div>Channel</div></ytd-watch-metadata></div>
  <div id="secondary"><div id="related"><ytd-compact-video-renderer>${legacy}</ytd-compact-video-renderer>${modern}</div></div>
  <ytd-compact-video-renderer>${legacy}</ytd-compact-video-renderer>
</ytd-watch-flexy>`;
const playbackPlaylist = playback.replace(
  '<div id="related">',
  `<ytd-playlist-panel-renderer>
  <a href="${playlist}">Playlist name</a><div id="items" style="overflow:auto;max-height:120px">
  <ytd-playlist-panel-video-renderer selected style="display:block">
    <a id="wc-endpoint" href="${watchPlaylist}"><span id="video-title">Main title</span></a>
  </ytd-playlist-panel-video-renderer>${modernPlaylistRow}</div>
</ytd-playlist-panel-renderer><div id="related" hidden>`
);
function html(content) {
  return `<!doctype html><style>
    ytd-rich-grid-renderer, ytd-rich-item-renderer, yt-lockup-view-model,
    ytd-compact-video-renderer, ytd-video-renderer, ytd-grid-video-renderer,
    ytd-channel-video-player-renderer, ytd-playlist-video-renderer { display: block; }
  </style><main>${content}</main>`;
}

const shortsPath = (videoId) => `/shorts/${videoId}`;
const shortsComment = (id, text, videoId = currentId) => `
  <ytd-comment-view-model data-fixture-comment="${id}" style="display:block;min-height:28px">
    <a id="published-time-text" href="/watch?v=${videoId}&amp;lc=${id}">1 day ago</a>
    <div id="content-text">${text}</div>
  </ytd-comment-view-model>`;
const shortsCommentsFixture = `<ytd-shorts>
  <video id="fixture-short-player" hidden></video>
  <div id="shorts-panel-container"><div id="anchored-panel">
    <ytd-engagement-panel-section-list-renderer id="fixture-comments-panel" style="display:block"
        target-id="engagement-panel-comments-section" visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN">
      <ytd-comments style="display:block"><ytd-item-section-renderer id="sections" style="display:block">
        <div id="contents" style="height:160px;overflow:auto"></div>
      </ytd-item-section-renderer></ytd-comments>
    </ytd-engagement-panel-section-list-renderer>
    <ytd-engagement-panel-section-list-renderer target-id="engagement-panel-comments-section"
        visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED" style="display:none"><ytd-comments>
      ${shortsComment("hidden", "Hidden panel comment")}
    </ytd-comments></ytd-engagement-panel-section-list-renderer>
    <ytd-engagement-panel-section-list-renderer target-id="engagement-panel-structured-description"
        visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"><ytd-comments>
      ${shortsComment("description", "Outside the comments panel")}
    </ytd-comments></ytd-engagement-panel-section-list-renderer>
  </div></div>
</ytd-shorts>
<ytd-comments>${shortsComment("outside", "Outside Shorts")}</ytd-comments>`;

async function testShortsComments(page, worker) {
  const read = (expression) => evaluate(page, expression);
  const workerRead = (expression) => evaluate(worker, expression);
  const panel = 'document.querySelector("#fixture-comments-panel")';
  const list = `${panel}.querySelector("#contents")`;
  const updateList = (markup) => read(`${list}.innerHTML = ${JSON.stringify(markup)}; true`);
  const appendList = (markup) =>
    read(`${list}.insertAdjacentHTML("beforeend", ${JSON.stringify(markup)}); true`);
  const setPanel = (open) =>
    read(
      `${panel}.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_${open ? "EXPANDED" : "HIDDEN"}"); true`
    );
  const host = 'document.querySelector("ytt-page-translation-button")';
  const comment = (id) => `document.querySelector('[data-fixture-comment="${id}"]')`;
  const view = (id) => `${comment(id)}?.querySelector(".ytt-comment-translation")`;
  const text = (id) => `${view(id)}?.querySelector(".ytt-comment-translation-text")?.textContent`;
  const requests = () => workerRead("shortsCommentRequests");
  const requestCount = () => workerRead("shortsCommentRequests.length");
  const nextPaint = () =>
    read("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
  const player = 'document.querySelector("#fixture-short-player")';
  const waiting = "继续滚动可翻译更多";
  await command("DOM.enable", {}, page);

  async function click() {
    const { x, y } = await read(`(() => {
      const rect = ${host}.getBoundingClientRect();
      return { x: rect.x + 26, y: rect.y + 26 };
    })()`);
    await command(
      "Input.dispatchMouseEvent",
      { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 },
      page
    );
    await command(
      "Input.dispatchMouseEvent",
      { type: "mouseReleased", x, y, button: "left", clickCount: 1 },
      page
    );
  }

  async function expectFeedback(expected) {
    let actual;
    await until(async () => {
      const { root } = await command("DOM.getDocument", { depth: -1, pierce: true }, page);
      const html = root.children.find(({ nodeName }) => nodeName === "HTML");
      const button = html.children.find(
        ({ nodeName }) => nodeName === "YTT-PAGE-TRANSLATION-BUTTON"
      );
      const status = button.shadowRoots[0].children.find(({ nodeName }) => nodeName === "DIV");
      actual = status.attributes.includes("hidden") ? null : status.children?.[0]?.nodeValue;
      return actual === expected;
    }).catch(() => assert.equal(actual, expected));
  }

  const preferences = {
    uiLanguage: "zh-CN",
    commentDisplayMode: "replace",
    commentTargetLanguage: "zh-CN",
    commentBatchSize: 20,
    cacheEnabled: true,
    cacheComments: true,
    targetLanguage: "ja",
    modelId: "deepseek-flash"
  };
  const keys = Object.keys(preferences);
  const prior = await workerRead(`chrome.storage.local.get(${JSON.stringify(keys)})`);
  await workerRead(`(async () => {
    await updateApiKey(crypto.randomUUID());
    await chrome.storage.local.set(${JSON.stringify(preferences)});
    globalThis.shortsPreviousFetch = fetch;
    globalThis.shortsCommentRequests = [];
    globalThis.failShortsReply = true;
    globalThis.releaseClosedComments = [];
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(options.body);
      const { comment } = JSON.parse(body.messages[1].content);
      if (!comment) throw Error("Unexpected non-comment request on Shorts");
      shortsCommentRequests.push({ comment, model: body.model });
      if (comment === "Short reply" && failShortsReply) {
        failShortsReply = false;
        return new Response("", { status: 400 });
      }
      const oldPending = comment === "Reused comment text" && !globalThis.releaseOldShortsComment;
      if (oldPending) {
        await new Promise(resolve => { globalThis.releaseOldShortsComment = resolve; });
      }
      if (comment === "Continue 0") {
        await new Promise(resolve => { globalThis.releaseRepeatedComment = resolve; });
      }
      if (comment === "Held during language change") {
        await new Promise(resolve => { globalThis.releaseLanguageComment = resolve; });
      }
      if (comment.startsWith("Close ")) {
        await new Promise(resolve => releaseClosedComments.push(resolve));
      }
      return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({
        translation: (oldPending ? "旧動画の訳 " : "翻訳 ") + comment
      })}}]});
    };
  })()`);
  try {
    await command(
      "Page.navigate",
      { url: youtube + shortsPath(currentId) + "?fixture=shorts-comments" },
      page
    );
    await until(() => read(`!!${host} && !!${panel}`));
    await until(() => read(`${player}?.muted === true`));
    assert.equal(await read(`${player}.muted = false; ${player}.muted`), true);
    await read("window.beforeMutedReload = true; true");
    await command("Page.reload", {}, page);
    await until(() => read(`!window.beforeMutedReload && !!${host} && ${player}?.muted === true`));
    await updateList(shortsComment("closed", "Comment left in a closed panel"));
    await click();
    await expectFeedback("请先打开 Shorts 评论面板");
    await updateList("");
    await setPanel(true);
    await click();
    await expectFeedback(waiting);
    assert.deepEqual(await requests(), []);

    const mainWithExpander = shortsComment("main", "Short main").replace(
      '<div id="content-text">Short main</div>',
      `<ytd-expander collapsed style="display:block">
        <div id="content"><div id="content-text">Short main</div></div>
        <button id="more">Show more</button><button id="less" hidden>Show less</button>
      </ytd-expander>`
    );
    await updateList(`${mainWithExpander}
      <ytd-comment-replies-renderer id="fixture-replies" hidden>
        ${shortsComment("reply", "Short reply")}
      </ytd-comment-replies-renderer>
      ${shortsComment("foreign", "Previous video comment", "fixture0002")}
      <div style="height:240px"></div><div id="fixture-continuation"></div>`);
    await until(() => read(`${text("main")} === "翻訳 Short main"`));
    await expectFeedback(waiting);
    assert.equal(await read(text("main")), "翻訳 Short main");
    assert.equal(
      await read(`${view("main")}.querySelector(".ytt-comment-translation-text").lang`),
      "ja"
    );
    const original = `${comment("main")}.querySelector("#content-text")`;
    assert.equal(await read(`getComputedStyle(${original}).visibility`), "hidden");
    assert.equal(await read(`${view("main")}.hasAttribute("data-ytt-comment-preview")`), true);
    await read(`(() => {
      const expander = ${comment("main")}.querySelector("ytd-expander");
      const more = expander.querySelector("#more");
      const less = expander.querySelector("#less");
      more.onclick = () => {
        expander.removeAttribute("collapsed");
        more.hidden = true;
        less.hidden = false;
      };
      more.click();
      return true;
    })()`);
    await until(() => read(`!${view("main")}.hasAttribute("data-ytt-comment-preview")`));
    await read(`${view("main")}.querySelector("button").click(); true`);
    assert.equal(await read(`${original}.innerText`), "Short main");
    assert.equal(await read(`${view("main")}.querySelector("button").textContent`), "显示译文");
    await read(`window.shortsOriginalToggle = ${view("main")}.querySelector("button"); true`);
    for (const [locale, label] of [
      ["en", "Show translation"],
      ["ja", "翻訳を表示"],
      ["ko", "번역 보기"],
      ["zh-CN", "显示译文"]
    ]) {
      await workerRead(`chrome.storage.local.set({ uiLanguage: "${locale}" })`);
      await until(() => read(`shortsOriginalToggle.textContent === ${JSON.stringify(label)}`));
      assert.equal(
        await read(`${view("main")}.querySelector("button") === shortsOriginalToggle`),
        true
      );
      assert.equal(await read(`${original}.innerText`), "Short main");
      assert.equal(
        await read(`${comment("main")}.querySelector("ytd-expander").hasAttribute("collapsed")`),
        false
      );
    }
    await read(`${view("main")}.querySelector("button").click(); true`);
    assert.equal(await read(`getComputedStyle(${original}).visibility`), "hidden");
    await click();
    await expectFeedback(waiting);
    assert.deepEqual(await requests(), [{ comment: "Short main", model: "deepseek-flash" }]);

    await workerRead('chrome.storage.local.set({ commentDisplayMode: "below" })');
    await until(() => read(`getComputedStyle(${original}).visibility === "visible"`));
    await read('document.querySelector("#fixture-replies").hidden = false; true');
    await expectFeedback("部分内容翻译失败，继续滚动可翻译更多");
    assert.equal(await read(`${view("reply")}.dataset.phase`), "error");
    await read(`window.shortsRetry = ${view("reply")}.querySelector("button"); true`);
    await workerRead('chrome.storage.local.set({ uiLanguage: "en" })');
    await until(() => read('shortsRetry.textContent === "Translation failed · Retry"'));
    assert.equal(await read(`${view("reply")}.querySelector("button") === shortsRetry`), true);
    await workerRead('chrome.storage.local.set({ uiLanguage: "zh-CN" })');
    await until(() => read('shortsRetry.textContent === "翻译失败 · 重试"'));
    await read(`${view("reply")}.querySelector("button").click(); true`);
    await until(() => read(`${text("reply")} === "翻訳 Short reply"`));
    assert.equal(await read(`${view("reply")}.previousElementSibling.id`), "content-text");
    assert.notEqual(
      await read(`getComputedStyle(${view("reply")}.previousElementSibling).display`),
      "none"
    );

    await expectFeedback(waiting);
    await read(
      `document.getElementById("fixture-continuation").innerHTML = ${JSON.stringify(shortsComment("lazy", "Newly loaded comment"))}; true`
    );
    await until(() => read(`${text("lazy")} === "翻訳 Newly loaded comment"`));
    await expectFeedback(waiting);
    assert.equal(await read(text("lazy")), "翻訳 Newly loaded comment");
    assert.equal(await requestCount(), 4);
    assert.equal(await read(`${list}.scrollTop`), 0);

    const nextId = "fixture0002";
    const nextPath = JSON.stringify(shortsPath(nextId));
    await updateList(shortsComment("reused", "Reused comment text"));
    await until(() => workerRead('typeof releaseOldShortsComment === "function"'));
    await read(`history.pushState({}, "", ${nextPath});
      ${player}.muted = false;
      document.querySelector("ytd-shorts").insertAdjacentHTML("beforeend", "<video id='fixture-new-short-player' hidden></video>"); true`);
    await until(() =>
      read(`${player}.muted && document.querySelector("#fixture-new-short-player")?.muted`)
    );
    await expectFeedback(null);
    await click();
    await expectFeedback(waiting);
    await read(
      `${comment("reused")}.querySelector("a").href = "${shortsPath(nextId)}?lc=reused"; true`
    );
    await until(() => read(`${text("reused")} === "翻訳 Reused comment text"`));
    await expectFeedback(waiting);
    await workerRead("releaseOldShortsComment(); true");
    await until(() => workerRead("sharedTranslationRequests.pending().flights === 0"));
    await nextPaint();
    assert.equal(await read(text("reused")), "翻訳 Reused comment text");
    await read("history.back(); true");
    await until(() => read(`location.pathname === ${JSON.stringify(shortsPath(currentId))}`));
    await click();
    await expectFeedback(waiting);
    assert.equal(await read(`Boolean(${view("reused")})`), false);
    await read("history.forward(); true");
    await until(() => read(`location.pathname === ${nextPath}`));
    await click();
    await expectFeedback(waiting);
    assert.equal(await read(text("reused")), "翻訳 Reused comment text");
    assert.equal(await requestCount(), 6);

    // 开始新一轮之前，关闭面板释放上一轮的剩余额度。
    await setPanel(false);
    await expectFeedback("请先打开 Shorts 评论面板");
    await setPanel(true);
    const rows = (prefix, label, count, start = 0) =>
      Array.from({ length: count }, (_, i) =>
        shortsComment(`${prefix}-${start + i}`, `${label} ${start + i}`, nextId)
      ).join("");
    await updateList(rows("batch", "Batch", 20));
    const visibleRows = await read(`(() => {
      const list = ${list};
      list.style.cssText = "height:108px;overflow:auto;font:16px/18px sans-serif";
      const clip = list.getBoundingClientRect();
      return [...list.querySelectorAll("ytd-comment-view-model")].filter(node => {
        const rect = node.getBoundingClientRect();
        return rect.top < clip.bottom && rect.bottom > clip.top;
      }).length;
    })()`);
    assert.equal(visibleRows, 3);
    await click();
    await expectFeedback("翻译完成");
    assert.equal(await requestCount(), 26);
    assert.equal(await read(text("batch-19")), "翻訳 Batch 19");
    assert.equal(await read(`${list}.scrollTop`), 0);
    await appendList(rows("batch", "Batch", 1, 20));
    await nextPaint();
    assert.equal(await requestCount(), 26);
    assert.equal(await read(`Boolean(${view("batch-20")})`), false);
    await click();
    await expectFeedback(waiting);
    assert.equal(await read(text("batch-20")), "翻訳 Batch 20");
    await read(`${panel}.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN");
      ${panel}.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"); true`);
    await expectFeedback(null);
    await appendList(rows("batch", "Batch", 1, 21));
    await nextPaint();
    assert.equal(await requestCount(), 27);

    await updateList(rows("continued", "Continue", 5));
    await click();
    await until(() => workerRead('typeof releaseRepeatedComment === "function"'));
    await appendList(rows("continued", "Continue", 1));
    await until(() =>
      read(
        `document.querySelectorAll('[data-fixture-comment="continued-0"] .ytt-comment-translation[data-phase="pending"]').length === 2`
      )
    );
    await workerRead("releaseRepeatedComment(); true");
    await expectFeedback(waiting);
    assert.equal(await requestCount(), 32);
    const recycled = `document.querySelector('[data-fixture-comment="continued-0"]:last-child')`;
    await read(`${recycled}.querySelector("a").href = "/watch?v=${nextId}&lc=continued-1";
      ${recycled}.querySelector("#content-text").textContent = "Continue 1"; true`);
    await until(() =>
      read(
        `${recycled}.querySelector(".ytt-comment-translation-text")?.textContent === "翻訳 Continue 1"`
      )
    );
    assert.equal(await requestCount(), 32);

    await read(`(() => {
      const list = ${list};
      list.addEventListener("scroll", () => {
        list.insertAdjacentHTML("beforeend", ${JSON.stringify(rows("continued", "Continue", 16, 5))});
      }, { once: true });
      list.scrollTop = 50;
      return true;
    })()`);
    await expectFeedback("翻译完成");
    assert.equal(await requestCount(), 47);
    assert.equal(await read(text("continued-19")), "翻訳 Continue 19");
    assert.equal(await read(`Boolean(${view("continued-20")})`), false);

    await updateList(rows("close", "Close", 5));
    await click();
    await until(() => workerRead("releaseClosedComments.length === 3"));
    await setPanel(false);
    await expectFeedback("请先打开 Shorts 评论面板");
    await appendList(rows("close", "Close", 1, 5));
    await setPanel(true);
    await workerRead("releaseClosedComments.forEach(resolve => resolve()); true");
    await until(() => workerRead("sharedTranslationRequests.pending().flights === 0"));
    await nextPaint();
    assert.equal(await requestCount(), 50);
    assert.equal(await read(`Boolean(${view("close-3")}) || Boolean(${view("close-5")})`), false);

    await read('history.pushState({}, "", "/unsupported-fixture"); true');
    await click();
    await expectFeedback("当前页面不支持翻译");
    await read(`history.pushState({}, "", ${JSON.stringify(watch)});
      document.querySelector("main").innerHTML = ${JSON.stringify(`<ytd-comments>${shortsComment("main", "Short main")}</ytd-comments>`)}; true`);
    await click();
    await until(() => read(`${text("main")} === "翻訳 Short main"`));
    assert.equal(await requestCount(), 50);
    await workerRead('chrome.storage.local.set({ commentTargetLanguage: "ko" })');
    await nextPaint();
    assert.equal(
      await read(`${view("main")}.querySelector(".ytt-comment-translation-text").lang`),
      "ja"
    );

    await read(
      `document.querySelector("ytd-comments").insertAdjacentHTML("beforeend", ${JSON.stringify(
        shortsComment("language-held", "Held during language change")
      )}); true`
    );
    await click();
    await until(() => workerRead('typeof releaseLanguageComment === "function"'));
    await read(`window.pendingCommentText = ${view("language-held")}.firstChild; true`);
    await workerRead('chrome.storage.local.set({ uiLanguage: "en" })');
    await until(() => read('pendingCommentText.data === "Translating"'));
    assert.equal(await read(`${view("language-held")}.firstChild === pendingCommentText`), true);
    assert.equal(await read(text("main")), "翻訳 Short main");
    assert.equal(await requestCount(), 51);
    await workerRead('chrome.storage.local.set({ uiLanguage: "zh-CN" })');
    await until(() => read('pendingCommentText.data === "翻译中"'));
    await workerRead('chrome.storage.local.set({ targetLanguage: "fr" })');
    await until(() => read(`!${view("main")} && !${view("language-held")}`));
    await workerRead("releaseLanguageComment(); true");
    await until(() => workerRead("sharedTranslationRequests.pending().flights === 0"));
    await nextPaint();
    assert.equal(await requestCount(), 51, "language change does not start translation");
    assert.equal(await read(`Boolean(${view("language-held")})`), false);
    await read(`${comment("language-held")}.remove(); true`);
    await click();
    await until(() =>
      read(`${view("main")}?.querySelector(".ytt-comment-translation-text")?.lang === "fr"`)
    );
    assert.equal(await requestCount(), 52, "French cannot reuse a Japanese cache entry");
    await workerRead('chrome.storage.local.set({ targetLanguage: "ja" })');
    await until(() => read(`!${view("main")}`));
    await click();
    await until(() =>
      read(`${view("main")}?.querySelector(".ytt-comment-translation-text")?.lang === "ja"`)
    );
    assert.equal(await requestCount(), 52, "switching back reuses the Japanese cache");
    console.log(
      "Shorts comment fixture: DOM batch, lazy continuation, recycled rows, mute, Watch cache and global language change verified"
    );
  } finally {
    await workerRead(`(async () => {
      globalThis.fetch = shortsPreviousFetch;
      await updateApiKey("");
      await chrome.storage.local.remove(${JSON.stringify(keys)});
      await chrome.storage.local.set(${JSON.stringify(prior)});
      await clearTranslationCache();
    })()`);
  }
}

async function confirmSettingsAction(read, title) {
  if (title) {
    assert.equal(
      await read('document.getElementById("resetSettingsDialogTitle").textContent'),
      title
    );
  }
  assert.equal(await read('document.getElementById("resetSettingsDialog").open'), true);
  await read('document.getElementById("confirmResetSettings").click(); true');
  await until(() => read('!document.getElementById("resetSettingsDialog").open'));
}

async function main() {
  const settings2D = process.argv.includes("--settings-2d-only");
  const settings2C = settings2D || process.argv.includes("--settings-2c-only");
  const settings2B = settings2C || process.argv.includes("--settings-2b-only");
  const releaseUpdatesOnly = process.argv.includes("--release-updates-only");
  const extensionPath = (releaseUpdatesOnly && process.env.YTT_RELEASE_TEST_EXTENSION) || root;
  const { id } = await command("Extensions.loadUnpacked", { path: extensionPath });
  const origin = "chrome-extension://" + id;
  async function attachWorker() {
    const info = await until(async () =>
      (await command("Target.getTargets")).targetInfos.find(
        (target) => target.type === "service_worker" && target.url.startsWith(origin)
      )
    );
    const session = await attach(info.targetId);
    // 先恢复新 Worker 的执行，再运行含扩展异步 API 的测试表达式。
    await command("Runtime.enable", {}, session);
    await command("Runtime.runIfWaitingForDebugger", {}, session);
    if (!releaseUpdatesOnly) {
      // Translation fixtures own the Worker fetch stub. Keep update traffic out of those assertions.
      await evaluate(session, 'typeof extensionUpdates !== "undefined" && extensionUpdates.setAutomatic(false)');
    }
    return session;
  }
  async function restartWorker() {
    await restartChrome();
    // Chrome's CDP-installed unpacked extension must be loaded again into the reused profile.
    assert.equal((await command("Extensions.loadUnpacked", { path: extensionPath })).id, id);
    return attachWorker();
  }
  const worker = await attachWorker();
  if (releaseUpdatesOnly) {
    await testReleaseUpdates({ origin, worker, command, attach, evaluate, until, restartWorker });
    return;
  }
  if (process.argv.includes("--cache-management-phase5-only")) {
    await testCacheManagementPhase5({ origin, worker, command, attach, evaluate, until });
    return;
  }
  if (process.argv.includes("--shared-cache-capacity-only")) {
    await testSharedCacheCapacity({ worker, evaluate, restartWorker });
    return;
  }
  async function testExtensionEntry() {
    const settingsUrl = origin + "/src/settings/settings.html";
    const source = await command("Target.createTarget", {
      url: "data:text/html,<title>Non-YouTube tab</title>"
    });
    await command("Target.activateTarget", source);
    const ids = () =>
      evaluate(
        worker,
        `chrome.runtime.getContexts({
          contextTypes: ["TAB"], documentUrls: [${JSON.stringify(settingsUrl)}]
        }).then(contexts => contexts.map(context => context.tabId))`
      );
    const originalIds = await ids();
    await evaluate(worker, "Promise.all([openSettings(), openSettings(), openSettings()])");
    const [tabId] = await until(async () => {
      const found = await ids();
      return found.length > 0 ? found : null;
    });
    assert.equal((await ids()).length, Math.max(1, originalIds.length));
    await command("Target.activateTarget", source);
    await evaluate(worker, "openSettings()");
    assert.equal(
      await evaluate(
        worker,
        "chrome.tabs.query({active:true,currentWindow:true}).then(([tab])=>tab.id)"
      ),
      tabId
    );

    const settingsTarget = await until(async () =>
      (await command("Target.getTargets")).targetInfos.find((target) => target.url === settingsUrl)
    );
    const settings = await attach(settingsTarget.targetId);
    await until(() => evaluate(settings, '!document.getElementById("modelId").disabled'));
    if (process.argv.includes("--settings-entry-retirement-only")) {
      await testSettingsEntryRetirement(settings, settingsUrl, tabId, ids, source);
      return;
    }
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
      settings
    );
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "light" }] },
      settings
    );
    await until(() => evaluate(settings, 'document.documentElement.dataset.theme === "light"'));
    // 验证 7 项一级导航无刷新切换、居中卡片骨架、顶栏边缘对齐、深浅色与无未实现占位
    const layoutAudit = await evaluate(
      settings,
      `(() => {
        const app = document.querySelector(".settings-app");
        const sidebar = document.querySelector(".settings-sidebar");
        const shell = document.querySelector(".settings-shell");
        const topbar = document.querySelector(".settings-topbar");
        const firstCard = document.querySelector("#section-general .setting-card");
        const titleEl = document.getElementById("pageTitle");
        const rootStyle = getComputedStyle(document.documentElement);
        const accent = rootStyle.getPropertyValue("--accent").trim().toLowerCase();
        const canvasBg = rootStyle.getPropertyValue("--settings-bg").trim().toLowerCase();
        const cardBg = rootStyle.getPropertyValue("--settings-card-bg").trim().toLowerCase();
        const h1Style = getComputedStyle(titleEl);
        const groupTitleStyle = getComputedStyle(document.querySelector(".group-title"));
        const labelStyle = getComputedStyle(document.querySelector(".setting-label"));
        const selectStyle = getComputedStyle(document.getElementById("uiLanguage"));
        const bodyFont = getComputedStyle(document.body).fontFamily;
        const shellRect = shell.getBoundingClientRect();
        const topbarRect = topbar.getBoundingClientRect();
        const cardRect = firstCard.getBoundingClientRect();
        const titleRect = titleEl.getBoundingClientRect();
        return {
          appWidth: Math.round(app.getBoundingClientRect().width),
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          sidebarLeft: Math.round(sidebar.getBoundingClientRect().left),
          shellWidth: Math.round(shellRect.width),
          topbarLeft: Math.round(topbarRect.left),
          topbarRight: Math.round(topbarRect.right),
          cardLeft: Math.round(cardRect.left),
          cardRight: Math.round(cardRect.right),
          titleLeft: Math.round(titleRect.left),
          navIcons: document.querySelectorAll(".nav-item .nav-icon").length,
          reservedCount: document.querySelectorAll(".is-reserved, .reserved-badge").length,
          themeSelectCount: document.querySelectorAll('input[name="uiTheme"], #uiTheme').length,
          staticThemeText: document.querySelector(".setting-static-value")?.textContent?.trim(),
          accent,
          canvasBg,
          cardBg,
          mainBg: getComputedStyle(document.querySelector(".settings-main")).backgroundColor,
          sidebarBg: getComputedStyle(sidebar).backgroundColor,
          navActive: getComputedStyle(document.querySelector(".nav-item.is-active")).backgroundColor,
          cardBorder: getComputedStyle(firstCard).borderTopWidth,
          cardRadius: getComputedStyle(firstCard).borderTopLeftRadius,
          shellRadius: getComputedStyle(app).borderTopLeftRadius,
          shellTop: app.getBoundingClientRect().top,
          h1Size: h1Style.fontSize,
          h1Weight: h1Style.fontWeight,
          groupTitleSize: groupTitleStyle.fontSize,
          groupTitleWeight: groupTitleStyle.fontWeight,
          labelSize: labelStyle.fontSize,
          labelWeight: labelStyle.fontWeight,
          selectFontSame: selectStyle.fontFamily === bodyFont,
          bodyHasPingFang: bodyFont.includes("PingFang SC")
        };
      })()`
    );
    assert.equal(layoutAudit.appWidth, 800);
    assert(layoutAudit.scrollWidth <= layoutAudit.innerWidth);
    assert.equal(layoutAudit.sidebarLeft, (layoutAudit.innerWidth - 800) / 2);
    assert.equal(
      layoutAudit.shellWidth,
      480,
      `expected shellWidth === 480, got ${layoutAudit.shellWidth}`
    );
    assert.equal(layoutAudit.topbarLeft, layoutAudit.cardLeft);
    assert.equal(layoutAudit.topbarRight, layoutAudit.cardRight);
    assert.equal(layoutAudit.titleLeft, layoutAudit.cardLeft);
    assert.equal(layoutAudit.reservedCount, 0);
    assert.equal(layoutAudit.themeSelectCount, 1);
    assert.equal(layoutAudit.staticThemeText, undefined);
    assert(layoutAudit.accent === "#525255" || layoutAudit.accent === "#d4d4d8", layoutAudit.accent);
    assert.equal(layoutAudit.canvasBg, "#f5f5f7");
    assert.equal(layoutAudit.mainBg, "rgb(255, 255, 255)");
    assert.equal(layoutAudit.sidebarBg, "rgb(236, 238, 240)");
    assert.equal(layoutAudit.navActive, "rgb(222, 222, 224)");
    assert.equal(layoutAudit.cardBg, "#f7f7f7");
    assert.equal(layoutAudit.cardBorder, "0px");
    assert.equal(layoutAudit.cardRadius, "12px");
    assert.equal(layoutAudit.shellRadius, "20px");
    assert.equal(layoutAudit.shellTop, 20);
    assert.equal(layoutAudit.h1Size, "26px");
    assert.equal(layoutAudit.h1Weight, "500");
    assert.equal(layoutAudit.groupTitleSize, "13px");
    assert.equal(layoutAudit.groupTitleWeight, "500");
    assert.equal(layoutAudit.labelSize, "14px");
    assert.equal(layoutAudit.labelWeight, "400");
    assert.equal(layoutAudit.selectFontSame, true);
    assert.equal(layoutAudit.bodyHasPingFang, true);
    await evaluate(settings, 'document.getElementById("settingsWideLayout").click(); true');
    await until(() =>
      evaluate(
        settings,
        'chrome.storage.local.get("settingsWideLayout").then(({settingsWideLayout}) => settingsWideLayout === true)'
      )
    );
    await command("Page.reload", {}, settings);
    await until(() => evaluate(settings, 'document.getElementById("settingsWideLayout")?.checked'));
    await evaluate(settings, 'document.getElementById("settingsWideLayout").click(); true');
    await until(() =>
      evaluate(
        settings,
        'chrome.storage.local.get("settingsWideLayout").then(({settingsWideLayout}) => settingsWideLayout === false)'
      )
    );
    const navIds = await evaluate(
      settings,
      '[...document.querySelectorAll(".nav-item[data-nav]")].map((el) => el.dataset.nav)'
    );
    assert.deepEqual(navIds, [
      "general",
      "translation",
      "subtitles",
      "content",
      "data",
      "help",
      "about"
    ]);
    assert.equal(layoutAudit.navIcons, 7);
    const screenshotDir = process.env.YTT_SETTINGS_SCREENSHOT_DIR;
    const captureSettings = async (name) => {
      if (!screenshotDir) {
        return;
      }
      await mkdir(screenshotDir, { recursive: true });
      await evaluate(
        settings,
        "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))"
      );
      const { data } = await command("Page.captureScreenshot", { format: "png" }, settings);
      await writeFile(join(screenshotDir, `${name}.png`), Buffer.from(data, "base64"));
    };
    await evaluate(settings, "document.activeElement.blur(); true");
    await captureSettings("wide-light");
    await evaluate(settings, 'document.getElementById("uiLanguage").focus(); true');
    await command(
      "Input.dispatchKeyEvent",
      { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32 },
      settings
    );
    await command(
      "Input.dispatchKeyEvent",
      { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
      settings
    );
    assert.equal(await evaluate(settings, "document.activeElement.id"), "uiLanguage");
    await evaluate(settings, 'document.querySelector(\'[data-nav="subtitles"]\').click(); true');
    await until(() => evaluate(settings, '!document.getElementById("section-subtitles").hidden'));
    const subtitleCheck = await evaluate(
      settings,
      `({
        hasEnabled: Boolean(document.getElementById("enabled")),
        hasAppearanceSettings: Boolean(document.getElementById("appearanceSettings")) && !document.getElementById("appearanceSettings").hidden,
        hasPositionX: Boolean(document.getElementById("positionX")),
        hasPreview: Boolean(document.getElementById("subtitlePreview")),
        hasPreviewCaptions: Boolean(document.getElementById("previewCaptions")),
        hasSceneRadio: Boolean(document.querySelector('input[name="scene"]')),
        cardCount: document.querySelectorAll("#subtitleMount .setting-card").length,
        swatchBorderWidth: getComputedStyle(
          document.querySelector('.colors input[value="white"] + span'),
          "::before"
        ).borderTopWidth
      })`
    );
    assert.deepEqual(subtitleCheck, {
      hasEnabled: true,
      hasAppearanceSettings: true,
      hasPositionX: true,
      hasPreview: false,
      hasPreviewCaptions: false,
      hasSceneRadio: false,
      cardCount: 3,
      swatchBorderWidth: "1px"
    });
    assert.equal(
      await evaluate(
        settings,
        'getComputedStyle(document.getElementById("appearanceSettings")).borderInlineStartWidth'
      ),
      "0px"
    );
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width: 1280, height: 460, deviceScaleFactor: 1, mobile: false },
      settings
    );
    assert.equal(
      await evaluate(
        settings,
        `(() => {
        const main = document.querySelector(".settings-main");
        main.scrollTop = main.scrollHeight;
        const scrolled = main.scrollTop > 0;
        main.scrollTop = 0;
        return scrolled;
      })()`
      ),
      true
    );
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
      settings
    );
    await evaluate(settings, 'document.querySelector(\'[data-nav="content"]\').click(); true');
    await until(() => evaluate(settings, '!document.getElementById("section-content").hidden'));
    const promptEditable = await evaluate(
      worker,
      "getCommentComposerLanguage().then(({ engine }) => YTT.Constants.supportsComposerCustomPrompt(engine))"
    );
    const contentChecks = await evaluate(
      settings,
      `(() => {
        const customPrompt = document.getElementById("composerCustomPrompt");
        const commentRow = document.getElementById("commentComposerLanguageRow");
        const chatRow = document.getElementById("chatComposerLanguageRow");
        const groupTitles = [...document.querySelectorAll("#section-content .group-title")].map(
          (el) => el.textContent.trim()
        );
        return {
          editable: Boolean(customPrompt && !customPrompt.readOnly && !customPrompt.disabled),
          commentVisible: !commentRow.hidden,
          chatVisible: !chatRow.hidden,
          childBorders: [commentRow, chatRow].map(
            (row) => getComputedStyle(row).borderInlineStartWidth
          ),
          chatDivider: getComputedStyle(chatRow).borderTopWidth,
          groupTitles
        };
      })()`
    );
    assert.deepEqual(contentChecks, {
      editable: promptEditable,
      commentVisible: true,
      chatVisible: true,
      childBorders: ["0px", "0px"],
      chatDivider: "0px",
      groupTitles: ["标题与简介", "评论翻译", "直播与回放", "社区帖子", "发送翻译"]
    });
    await evaluate(
      settings,
      'document.getElementById("commentComposerEnabled").click(); document.getElementById("chatComposerEnabled").click(); true'
    );
    await until(() =>
      evaluate(
        settings,
        'document.getElementById("commentComposerLanguageRow").hidden && document.getElementById("chatComposerLanguageRow").hidden'
      )
    );
    await evaluate(
      settings,
      'document.getElementById("commentComposerEnabled").click(); document.getElementById("chatComposerEnabled").click(); true'
    );
    await until(() =>
      evaluate(
        settings,
        '!document.getElementById("commentComposerLanguageRow").hidden && !document.getElementById("chatComposerLanguageRow").hidden'
      )
    );
    await evaluate(settings, 'document.querySelector(\'[data-nav="about"]\').click(); true');
    assert.equal(
      await evaluate(settings, '!document.getElementById("section-about").hidden'),
      true
    );
    assert.equal(
      await evaluate(
        settings,
        `(() => {
          const footer = document.querySelector("#section-about .about-credit");
          const slogan = footer && footer.querySelector(".about-credit-slogan");
          const copyrightLine = slogan && slogan.nextElementSibling;
          return Boolean(
            slogan &&
              slogan.getAttribute("lang") === "en" &&
              !slogan.hasAttribute("data-i18n") &&
              slogan.textContent === "through language, into the world" &&
              copyrightLine &&
              copyrightLine.classList.contains("about-credit-line") &&
              copyrightLine.textContent.includes("© 2026")
          );
        })()`
      ),
      true
    );
    await evaluate(settings, 'document.querySelector(\'[data-nav="help"]\').click(); true');
    assert.equal(
      await evaluate(settings, '!document.getElementById("section-help").hidden'),
      true
    );

    await evaluate(settings, 'document.querySelector(\'[data-nav="translation"]\').click(); true');
    await until(() => evaluate(settings, '!document.getElementById("section-translation").hidden'));
    assert.equal(
      await evaluate(
        settings,
        `document.getElementById("openChromeLanguagePacks")
        .closest("#section-translation")?.querySelector("#modelId") !== null`
      ),
      true
    );
    await evaluate(settings, 'document.getElementById("openChromeLanguagePacks").click(); true');
    const internal = await until(async () =>
      (await command("Target.getTargets")).targetInfos.find(
        (target) => target.url === "chrome://on-device-translation-internals/"
      )
    );
    const internalSession = await attach(internal.targetId);
    await until(() =>
      evaluate(internalSession, 'document.title === "On Device Translation Internals"')
    );
    await command("Target.activateTarget", { targetId: settingsTarget.targetId });

    // 验证深色模式跟随系统与窄屏自适应不溢出
    await evaluate(settings, 'document.querySelector(\'[data-nav="general"]\').click(); true');
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "dark" }] },
      settings
    );
    await until(() =>
      evaluate(settings, 'document.documentElement.dataset.theme === "dark"')
    );
    const darkAudit = await evaluate(
      settings,
      `(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          canvas: s.getPropertyValue("--settings-bg").trim().toLowerCase(),
          card: s.getPropertyValue("--settings-card-bg").trim().toLowerCase(),
          main: s.getPropertyValue("--settings-main-bg").trim().toLowerCase(),
          sidebar: s.getPropertyValue("--settings-sidebar-bg").trim().toLowerCase(),
          nav: s.getPropertyValue("--settings-nav-active").trim().toLowerCase(),
          edge: s.getPropertyValue("--edge").trim().toLowerCase(),
          divider: s.getPropertyValue("--settings-divider").trim().toLowerCase(),
          switchOn: s.getPropertyValue("--switch-on").trim().toLowerCase()
        };
      })()`
    );
    assert.deepEqual(darkAudit, {
      canvas: "#171719",
      card: "#353537",
      main: "#252527",
      sidebar: "#303033",
      nav: "#48484b",
      edge: "#2a2a2e",
      divider: "#464648",
      switchOn: "#d4d4d8"
    });
    await captureSettings("wide-dark");
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "light" }] },
      settings
    );

    for (const width of [1440, 1080, 800, 650, 480, 360]) {
      await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false }, settings);
      await evaluate(settings, "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
      for (const section of navIds) {
        await evaluate(settings, `document.querySelector('[data-nav="${section}"]').click(); true`);
        const dimensions = await evaluate(settings, `({ viewport: innerWidth, width: document.documentElement.scrollWidth, main: document.querySelector('.settings-main').scrollWidth, client: document.querySelector('.settings-main').clientWidth })`);
        assert(dimensions.width <= dimensions.viewport && dimensions.main <= dimensions.client, `${width} ${section}: ${JSON.stringify(dimensions)}`);
      }
      await evaluate(settings, `document.querySelector('[data-nav="general"]').click(); true`);
      if (width === 800 || width === 360) {
        const compact = width === 800;
        const shell = await evaluate(
          settings,
          `(() => {
          const app = document.querySelector(".settings-app");
          const rect = app.getBoundingClientRect();
          return { top: rect.top, left: rect.left, radius: getComputedStyle(app).borderTopLeftRadius };
        })()`
        );
        assert.deepEqual(
          shell,
          compact ? { top: 8, left: 8, radius: "12px" } : { top: 0, left: 0, radius: "0px" }
        );
        await captureSettings(compact ? "regular-light" : "narrow-light");
        if (!compact) {
          await evaluate(settings, 'document.querySelector(".nav-menu-toggle").click(); true');
          assert.equal(await evaluate(settings, 'document.querySelector(".nav-menu").open'), true);
          await evaluate(settings, "document.querySelector('[data-nav=\"help\"]').click(); true");
          assert.equal(await evaluate(settings, 'document.querySelector(".nav-menu").open'), false);
          await evaluate(
            settings,
            "document.querySelector('[data-nav=\"general\"]').click(); true"
          );
        }
      }
    }

    await command(
      "Emulation.setDeviceMetricsOverride",
      { width: 600, height: 800, deviceScaleFactor: 1, mobile: false },
      settings
    );
    assert.equal(
      await evaluate(
        settings,
        `document.documentElement.scrollWidth <= innerWidth &&
      !document.querySelector("#switchToLegacySettings, .topbar-actions")`
      ),
      true
    );
    await command("Emulation.clearDeviceMetricsOverride", {}, settings);

    // 验证「翻译服务商」折叠箭头（方案 A）、外链 SVG 与 Chrome 本地翻译 4 项视觉微调
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
      settings
    );
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "light" }] },
      settings
    );
    await evaluate(settings, 'document.querySelector(\'[data-nav="translation"]\').click(); true');
    await until(() => evaluate(settings, '!document.getElementById("section-translation").hidden'));

    const providerAudit = await evaluate(
      settings,
      `(() => {
        const ids = ["localProvider", "deepSeekProvider", "geminiProvider"];
        const items = ids.map((id) => {
          const details = document.getElementById(id);
          const summary = details.querySelector("summary");
          const title = details.querySelector(".provider-heading > span:first-child");
          const chevron = summary.querySelector(".provider-chevron");
          return {
            id,
            open: details.open,
            listStyle: getComputedStyle(summary).listStyleType,
            hasChevron: Boolean(chevron),
            chevronTransform: chevron ? getComputedStyle(chevron).transform : "",
            titleLeft: title.getBoundingClientRect().left,
            chevronLeft: chevron ? chevron.getBoundingClientRect().left : 0
          };
        });
        const uninstallBtn = document.getElementById("openChromeLanguagePacks");
        return {
          items,
          uninstallHasIcon: Boolean(uninstallBtn.querySelector(".local-uninstall-icon")),
          uninstallHasArrowChar: uninstallBtn.textContent.includes("↗"),
          installedTitleLeft: document.querySelector(".local-packs-title").getBoundingClientRect().left,
          searchLeft: document.getElementById("localPackSearch").getBoundingClientRect().left
        };
      })()`
    );
    for (const item of providerAudit.items) {
      assert.equal(item.listStyle, "none", `${item.id} native marker must be hidden`);
      assert.equal(item.hasChevron, true, `${item.id} must have .provider-chevron`);
      assert(item.chevronLeft > item.titleLeft, `${item.id} chevron must be on the right`);
      if (item.open) {
        assert.equal(item.chevronTransform, "matrix(0, 1, -1, 0, 0, 0)", `${item.id} open chevron must rotate 90deg`);
      } else {
        assert(
          item.chevronTransform === "none" || item.chevronTransform === "matrix(1, 0, 0, 1, 0, 0)",
          `${item.id} closed chevron must not rotate, got ${item.chevronTransform}`
        );
      }
      assert(
        Math.abs(item.titleLeft - providerAudit.installedTitleLeft) <= 1,
        `${item.id} title left (${item.titleLeft}) must align with .local-packs-title (${providerAudit.installedTitleLeft})`
      );
      assert(
        Math.abs(item.titleLeft - providerAudit.searchLeft) <= 1,
        `${item.id} title left (${item.titleLeft}) must align with #localPackSearch (${providerAudit.searchLeft})`
      );
    }
    assert.equal(providerAudit.uninstallHasIcon, true);
    assert.equal(providerAudit.uninstallHasArrowChar, false);

    // 验证 DeepSeek / Google Gemini 折叠交互正常
    await evaluate(settings, 'document.querySelector("#deepSeekProvider > summary").click(); true');
    assert.equal(await evaluate(settings, 'document.getElementById("deepSeekProvider").open'), true);
    await evaluate(settings, 'document.querySelector("#deepSeekProvider > summary").click(); true');
    assert.equal(await evaluate(settings, 'document.getElementById("deepSeekProvider").open'), false);
    await evaluate(settings, 'document.querySelector("#geminiProvider > summary").click(); true');
    assert.equal(await evaluate(settings, 'document.getElementById("geminiProvider").open'), true);
    await evaluate(settings, 'document.querySelector("#geminiProvider > summary").click(); true');
    assert.equal(await evaluate(settings, 'document.getElementById("geminiProvider").open'), false);

    // 注入 mock Translator 验证 6 项折叠、左齐平、安装按钮材质区分、进度/重试、清空按钮与 <bdi> RTL 隔离
    await evaluate(
      settings,
      `(() => {
        globalThis.__extInstalled = new Set(["ja"]);
        globalThis.__extPending = new Map();
        globalThis.__extFailNext = new Map();
        globalThis.Translator = {
          async availability({ sourceLanguage, targetLanguage }) {
            const lang = sourceLanguage === "en" ? targetLanguage : sourceLanguage;
            return globalThis.__extInstalled.has(lang) ? "available" : "downloadable";
          },
          create({ sourceLanguage, targetLanguage, monitor }) {
            const lang = sourceLanguage === "en" ? targetLanguage : sourceLanguage;
            if (globalThis.__extFailNext.get(lang)) {
              globalThis.__extFailNext.delete(lang);
              return Promise.reject(new Error("mock network error"));
            }
            const listeners = [];
            monitor?.({
              addEventListener(name, fn) {
                if (name === "downloadprogress") listeners.push(fn);
              }
            });
            return new Promise((resolve) => {
              globalThis.__extPending.set(lang, {
                progress(loaded, total) {
                  for (const fn of listeners) fn({ loaded, total });
                },
                finish() {
                  globalThis.__extInstalled.add(lang);
                  resolve({ destroy() {} });
                }
              });
            });
          }
        };
        window.dispatchEvent(new Event("focus"));
        return true;
      })()`
    );
    await until(() =>
      evaluate(settings, 'document.querySelectorAll("#localInstalledPills .local-pack-pill").length === 2')
    );

    const lightPackAudit = await evaluate(
      settings,
      `(() => {
        const rows = document.querySelectorAll("#localPackList .local-pack-row");
        const firstName = rows[0].querySelector(".local-pack-name");
        const toggleBtn = document.getElementById("localPackToggle");
        const pill = document.querySelector("#localInstalledPills .local-pack-pill:not(.is-builtin)");
        const installBtn = rows[0].querySelector(".local-pack-btn");
        const pillStyle = getComputedStyle(pill);
        const btnStyle = getComputedStyle(installBtn);
        return {
          rowCount: rows.length,
          toggleHidden: document.getElementById("localPackToggleRow").hidden,
          toggleText: toggleBtn.textContent,
          nameLeft: firstName.getBoundingClientRect().left,
          toggleLeft: toggleBtn.getBoundingClientRect().left,
          rowHeight: rows[0].getBoundingClientRect().height,
          pillBg: pillStyle.backgroundColor,
          btnBg: btnStyle.backgroundColor,
          pillBorder: pillStyle.borderTopColor,
          btnBorder: btnStyle.borderTopColor
        };
      })()`
    );
    assert.equal(lightPackAudit.rowCount, 6);
    assert.equal(lightPackAudit.toggleHidden, false);
    assert.match(lightPackAudit.toggleText, /^展开全部（剩余 \d+ 种）$/);
    assert(
      Math.abs(lightPackAudit.toggleLeft - lightPackAudit.nameLeft) <= 1,
      `toggleLeft (${lightPackAudit.toggleLeft}) must align with nameLeft (${lightPackAudit.nameLeft})`
    );
    assert(
      lightPackAudit.rowHeight >= 38 && lightPackAudit.rowHeight <= 46,
      `expected compact row height 38-46px, got ${lightPackAudit.rowHeight}`
    );
    assert.notEqual(lightPackAudit.btnBg, lightPackAudit.pillBg);
    assert.notEqual(lightPackAudit.btnBorder, lightPackAudit.pillBorder);

    // 验证展开与收起
    await evaluate(settings, 'document.getElementById("localPackToggle").click(); true');
    assert((await evaluate(settings, 'document.querySelectorAll("#localPackList .local-pack-row").length')) > 30);
    await evaluate(settings, 'document.getElementById("localPackToggle").click(); true');
    assert.equal(await evaluate(settings, 'document.querySelectorAll("#localPackList .local-pack-row").length'), 6);

    // 验证深色模式下的安装按钮与只读胶囊对比度区分
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "dark" }] },
      settings
    );
    await until(() => evaluate(settings, 'document.documentElement.dataset.theme === "dark"'));
    const darkPackAudit = await evaluate(
      settings,
      `(() => {
        const pill = document.querySelector("#localInstalledPills .local-pack-pill:not(.is-builtin)");
        const installBtn = document.querySelector("#localPackList .local-pack-btn");
        return {
          pillBg: getComputedStyle(pill).backgroundColor,
          btnBg: getComputedStyle(installBtn).backgroundColor,
          pillBorder: getComputedStyle(pill).borderTopColor,
          btnBorder: getComputedStyle(installBtn).borderTopColor
        };
      })()`
    );
    assert.notEqual(darkPackAudit.btnBg, darkPackAudit.pillBg);
    assert.notEqual(darkPackAudit.btnBorder, darkPackAudit.pillBorder);
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "light" }] },
      settings
    );
    await until(() => evaluate(settings, 'document.documentElement.dataset.theme === "light"'));

    // 验证搜索框清空按钮与阿拉伯语 <bdi> RTL 方向隔离
    assert.equal(await evaluate(settings, 'document.getElementById("localPackSearchClear").hidden'), true);
    await evaluate(
      settings,
      `(() => {
        const input = document.getElementById("localPackSearch");
        input.value = "العربية";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      })()`
    );
    const searchAudit = await evaluate(
      settings,
      `(() => {
        const bdi = document.querySelector('#localPackList .local-pack-row[data-pack-code="ar"] .local-pack-meta bdi');
        return {
          clearHidden: document.getElementById("localPackSearchClear").hidden,
          clearLabel: document.getElementById("localPackSearchClear").getAttribute("aria-label"),
          bdiText: bdi ? bdi.textContent : null
        };
      })()`
    );
    assert.equal(searchAudit.clearHidden, false);
    assert.equal(searchAudit.clearLabel, "清空搜索");
    assert.equal(searchAudit.bdiText, "العربية");

    await evaluate(settings, 'document.getElementById("localPackSearchClear").click(); true');
    const afterClear = await evaluate(
      settings,
      `({
        value: document.getElementById("localPackSearch").value,
        clearHidden: document.getElementById("localPackSearchClear").hidden,
        focused: document.activeElement?.id,
        rowCount: document.querySelectorAll("#localPackList .local-pack-row").length
      })`
    );
    assert.deepEqual(afterClear, {
      value: "",
      clearHidden: true,
      focused: "localPackSearch",
      rowCount: 6
    });

    // 验证安装进度、成功完成与失败重试未回归
    await evaluate(
      settings,
      `(() => {
        globalThis.__extFailNext.set("fr", true);
        document.querySelector('#localPackList .local-pack-row[data-pack-code="fr"] .local-pack-btn').click();
        return true;
      })()`
    );
    await until(() =>
      evaluate(settings, 'document.querySelector(\'#localPackList .local-pack-row[data-pack-code="fr"] .local-pack-btn\')?.textContent === "重试"')
    );
    await evaluate(
      settings,
      `(() => {
        document.querySelector('#localPackList .local-pack-row[data-pack-code="fr"] .local-pack-btn').click();
        return true;
      })()`
    );
    await until(() => evaluate(settings, 'globalThis.__extPending.has("fr")'));
    await evaluate(settings, 'globalThis.__extPending.get("fr").progress(50, 100); true');
    await until(() =>
      evaluate(settings, 'document.querySelector(\'#localPackList .local-pack-row[data-pack-code="fr"] .local-pack-btn\')?.textContent === "下载中 50%"')
    );
    await evaluate(settings, 'globalThis.__extPending.get("fr").finish(); true');
    await until(() =>
      evaluate(settings, 'Boolean(document.querySelector(\'#localInstalledPills .local-pack-pill[data-pack-code="fr"]\'))')
    );

    // 验证四语切换（zh-CN / en / ja / ko）无 ↗ 残留且清空按钮 aria-label 正确更新
    for (const [lang, expectedClear] of [
      ["en", "Clear search"],
      ["ja", "検索をクリア"],
      ["ko", "검색 지우기"],
      ["zh-CN", "清空搜索"]
    ]) {
      await evaluate(worker, `chrome.storage.local.set({ uiLanguage: ${JSON.stringify(lang)} })`);
      await until(() =>
        evaluate(
          settings,
          `document.documentElement.lang === ${JSON.stringify(lang)} && document.getElementById("localPackSearchClear")?.getAttribute("aria-label") === ${JSON.stringify(expectedClear)}`
        )
      );
      assert.equal(
        await evaluate(settings, 'document.getElementById("openChromeLanguagePacks").textContent.includes("↗")'),
        false
      );
    }
    await command("Emulation.clearDeviceMetricsOverride", {}, settings);

    console.log("Extension settings coalescing, focus and native Chrome language-pack link passed");
  }
  async function testSettingsEntryRetirement(settings, settingsUrl, tabId, ids, source) {
    assert.equal(
      await evaluate(
        settings,
        '!document.querySelector("#switchToLegacySettings, .topbar-actions")'
      ),
      true
    );
    const { identifier } = await command(
      "Page.addScriptToEvaluateOnNewDocument",
      {
        source: `if (location.pathname.endsWith("/legacy-settings.html")) {
        document.addEventListener("DOMContentLoaded", () => {
          sessionStorage.setItem("legacySettingsProbe", JSON.stringify({
            initialized: !!globalThis.YTT,
            activeUi: !!document.querySelector("main, script[src], link[rel=stylesheet]")
          }));
        }, { once: true });
      }`
      },
      settings
    );
    const legacyUrl = settingsUrl.replace("settings.html", "legacy-settings.html");
    await command("Page.navigate", { url: legacyUrl }, settings);
    await until(() =>
      evaluate(
        settings,
        `location.href === ${JSON.stringify(settingsUrl)} &&
      document.getElementById("modelId")?.disabled === false &&
      sessionStorage.getItem("legacySettingsProbe") !== null`
      )
    );
    assert.deepEqual(
      await evaluate(settings, 'JSON.parse(sessionStorage.getItem("legacySettingsProbe"))'),
      {
        initialized: false,
        activeUi: false
      }
    );
    await command("Page.removeScriptToEvaluateOnNewDocument", { identifier }, settings);
    assert.deepEqual(await ids(), [tabId]);

    await evaluate(
      settings,
      `(() => {
      const theme = document.getElementById("uiTheme");
      theme.value = "dark";
      theme.dispatchEvent(new Event("change"));
      return true;
    })()`
    );
    await until(() =>
      evaluate(worker, 'chrome.storage.local.get("uiTheme").then(v => v.uiTheme === "dark")')
    );
    await command("Page.reload", {}, settings);
    await until(() => evaluate(settings, 'document.getElementById("uiTheme")?.value === "dark"'));

    await command("Target.activateTarget", source);
    await evaluate(worker, "chrome.runtime.openOptionsPage()");
    assert.deepEqual(await ids(), [tabId]);

    await evaluate(worker, 'chrome.storage.local.set({ modelId: "deepseek-flash" })');
    await command("Page.navigate", { url: youtube + watch }, page);
    await until(() => read('!!document.querySelector("#primary")'));
    await read(`document.querySelector("#primary").insertAdjacentHTML("afterbegin",
      '<div id="movie_player" style="position:relative;width:680px;height:410px"><video muted></video><div class="ytp-chrome-bottom"></div></div>');
      document.dispatchEvent(new Event("yst-toggle-settings-panel")); true`);
    await until(() => read('document.querySelector("video")?.muted === true'));
    const panel = await playerPanelWorld(page, origin);
    await until(() => panel('document.getElementById("keyHint")?.hidden === false'));
    await command("Target.activateTarget", { targetId });
    await panel('document.getElementById("openSettings").click(); true');
    await until(() =>
      evaluate(
        worker,
        `chrome.tabs.query({active:true,currentWindow:true})
      .then(([tab]) => tab.id === ${tabId})`
      )
    );
    assert.deepEqual(await ids(), [tabId]);
    console.log("Settings options, focus, persistence, legacy redirect and player entry passed");
  }
  if (process.argv.includes("--extension-entry-only")) {
    await testExtensionEntry();
    return;
  }
  if (process.argv[2] === "--subtitle-cache-only") {
    await testSubtitleCacheMigration((expression) => evaluate(worker, expression));
    const descriptors = await testSubtitleCacheRaces((expression) => evaluate(worker, expression));
    const restartedWorker = await restartWorker();
    await testSubtitleCacheAfterRestart(
      (expression) => evaluate(restartedWorker, expression),
      descriptors
    );
    return;
  }
  await evaluate(
    worker,
    `globalThis.titleTestFetches = []; globalThis.fetch = async (url) => {
    titleTestFetches.push(String(url));
    throw Error("Unexpected worker network request");
  }; true`
  );
  const { targetId } = await command("Target.createTarget", { url: "about:blank" });
  const page = await attach(targetId);
  const read = (expression) => evaluate(page, expression);
  fulfill = ({ requestId, request }, sessionId) => {
    const url = new URL(request.url);
    const captionConflict = url.searchParams.has("ytt-caption-conflict");
    if (
      url.pathname === "/api/timedtext" &&
      (captionConflict || process.argv.includes("--miniplayer-subtitle-only"))
    ) {
      const id = url.searchParams.get("v");
      const captions = {
        events: (captionConflict ? [0] : [0, 125000]).map((tStartMs, i) => ({
          tStartMs,
          dDurationMs: 3000,
          segs: [
            {
              utf8: captionConflict
                ? url.searchParams.has("tlang")
                  ? "English auto translation"
                  : "한국어 원본 자막"
                : "日本語 " + id + " " + (i + 1)
            }
          ]
        }))
      };
      return command(
        "Fetch.fulfillRequest",
        {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(JSON.stringify(captions)).toString("base64")
        },
        sessionId
      );
    }
    const chatPage =
      url.pathname === "/live_chat" || url.pathname === "/live_chat_replay"
        ? url.pathname === "/live_chat_replay"
          ? chatFixture.replace("<yt-live-chat-renderer>", "<yt-live-chat-renderer is-replay>")
          : chatFixture
        : url.searchParams.get("fixture") === "live-chat"
          ? `<ytd-watch-flexy video-id="${currentId}" live-chat-present-and-expanded style="display:flex;gap:12px;align-items:flex-start">
              <div id="primary" style="width:420px">
                <div id="movie_player" class="ytp-live" style="width:420px;height:200px;position:relative">
                  <video id="fixture-live-video" style="width:100%;height:100%"></video>
                  <div class="ytp-chrome-bottom" style="position:absolute;bottom:0;left:0;right:0;height:36px"></div>
                </div>
                <ytd-watch-metadata style="display:block">
                  <div id="title"><h1><yt-formatted-string>Live stream title</yt-formatted-string></h1></div>
                  <div id="top-row" style="display:flex;justify-content:space-between;align-items:center">
                    <div id="owner">Channel</div>
                    <div id="actions"><div id="actions-inner"><ytd-menu-renderer><div id="top-level-buttons-computed" style="display:flex;align-items:center"><button id="native-share">Share</button></div></ytd-menu-renderer></div></div>
                  </div>
                </ytd-watch-metadata>
              </div>
              <div id="secondary" style="width:300px">
                <ytd-live-chat-frame style="display:block"><iframe src="/live_chat?continuation=fixture" style="width:300px;height:360px;border:0"></iframe></ytd-live-chat-frame>
                <div id="related"><div style="height:1250px"></div>
                  <ytd-compact-video-renderer id="live-later"><a id="video-title" href="/watch?v=fixture0042">Later live recommendation</a></ytd-compact-video-renderer>
                  <div style="height:500px"></div></div>
              </div>
            </ytd-watch-flexy>`
          : null;
    return command(
      "Fetch.fulfillRequest",
      {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: Buffer.from(
          html(
            (url.searchParams.get("fixture") === "youtube-interface"
              ? youtubeInterfaceFixture
              : url.searchParams.get("fixture") === "channel-name"
                ? channelNameFixture
                : url.searchParams.get("fixture") === "channel-description"
                  ? channelDescriptionFixture
                  : url.searchParams.get("fixture") === "shorts-comments"
                    ? shortsCommentsFixture
                    : chatPage) ??
              (url.pathname === "/playlist" && url.searchParams.get("list") === "LL"
                ? pages["/playlist"].replaceAll("PLfixture", "LL").replace("&list=LL", "")
                : pages[url.pathname]) ??
              (url.pathname === "/watch"
                ? url.searchParams.has("list")
                  ? playbackPlaylist
                  : process.argv.includes("--external-subtitle-library-only")
                    ? playback.replace(
                        '<div id="primary">',
                        '<div id="primary"><div id="movie_player" style="width:800px;height:450px"><video muted></video><div class="ytp-chrome-bottom"><div class="ytp-right-controls"><button class="ytp-subtitles-button ytp-button" aria-pressed="false">CC</button><button class="ytp-settings-button"></button></div></div></div>'
                      )
                    : playback
                : home)
          )
        ).toString("base64")
      },
      sessionId
    );
  };
  await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, page);
  if (process.argv.includes("--settings-entry-retirement-only")) {
    await testExtensionEntry();
    return;
  }
  if (process.argv.includes("--twelve-interface-languages-only")) {
    await testTwelveInterfaceLanguages({ page, worker, origin, targetId, read });
    return;
  }
  if (process.argv.includes("--local-resources-only")) {
    await command("Page.navigate", { url: youtube + watch }, page);
    const content = await extensionWorld(page);
    const open = (pairs) =>
      content(
        `chrome.runtime.sendMessage({type:YTT.Messages.OPEN_LOCAL_RESOURCES,pairs:${JSON.stringify(pairs)},detector:false,videoId:"${currentId}"})`
      );
    // 1. 从真实隔离文档的错误入口进入，验证受信任点击跳转到设置页「翻译服务」并展开 #localProvider。
    await content(`(()=>{
      YTT.LocalResourceActions.remember("page",{code:"NEEDS_DOWNLOAD",sourceLanguage:"ja"},"zh-CN");
      const host=document.createElement("div");
      host.style.cssText="position:fixed;inset:0 auto auto 0;z-index:2147483647";
      document.body.append(host);
      YTT.LocalResourceActions.link(host,YTT.Messages.LOCAL_LANGUAGE_PACK_REQUIRED,"page","en");
      return true;
    })()`);
    const point = await read(
      `(()=>{const r=document.querySelector(".ytt-resource-link").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`
    );
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command(
        "Input.dispatchMouseEvent",
        { type, ...point, button: "left", clickCount: 1 },
        page
      );
    }
    const url = origin + "/src/settings/settings.html";
    const tab = await until(async () =>
      (await command("Target.getTargets")).targetInfos.find((item) => item.url === url)
    );
    const session = await attach(tab.targetId);
    const get = (expression) => evaluate(session, expression);
    await until(() => get('document.querySelector("#section-translation")?.hidden === false'));
    await until(() => get('document.querySelector("#localProvider")?.open === true'));

    // 确认无旧成对控件、复选框或重复原生入口，仅保留唯一 #openChromeLanguagePacks。
    const structure = await get(`({
      selectCount: document.querySelectorAll("#localResources select").length,
      checkboxCount: document.querySelectorAll('#localResources input[type="checkbox"]').length,
      nativeBtnCount: document.querySelectorAll("#openChromeLanguagePacks").length,
      hasDeepSeek: Boolean(document.getElementById("deepSeekProvider")),
      hasGemini: Boolean(document.getElementById("geminiProvider")),
      hasSubtitleNav: Boolean(document.querySelector('[data-nav="subtitles"]'))
    })`);
    assert.deepEqual(structure, {
      selectCount: 0,
      checkboxCount: 0,
      nativeBtnCount: 1,
      hasDeepSeek: true,
      hasGemini: true,
      hasSubtitleNav: true
    });

    // 2. 验证折叠项展开/收起正常，且不影响同页 DeepSeek / Gemini / 字幕共享区与设置保存。
    await get('document.querySelector("#localProvider > summary").click(); true');
    assert.equal(await get('document.getElementById("localProvider").open'), false);
    await get('document.querySelector("#localProvider > summary").click(); true');
    assert.equal(await get('document.getElementById("localProvider").open'), true);
    await get('document.querySelector("#deepSeekProvider > summary").click(); true');
    assert.equal(await get('document.getElementById("deepSeekProvider").open'), true);
    await get('document.querySelector("#deepSeekProvider > summary").click(); true');
    await get('document.querySelector(\'[data-nav="subtitles"]\').click(); true');
    await until(() => get('!document.getElementById("section-subtitles").hidden'));
    assert.equal(await get('Boolean(document.getElementById("enabled"))'), true);
    await get('document.querySelector(\'[data-nav="translation"]\').click(); true');
    await until(() => get('!document.getElementById("section-translation").hidden'));

    // 3. 模拟 Translator API：初始 ja 已就绪，其余 downloadable；验证折叠头计数、胶囊、全局目标语置顶与 8 项折叠。
    await evaluate(worker, 'chrome.storage.local.set({uiLanguage:"zh-CN", targetLanguage:"ko"})');
    await until(() =>
      get(
        'document.documentElement.lang === "zh-CN" && document.getElementById("targetLanguage").value === "ko"'
      )
    );
    await get(`(() => {
      globalThis.__installed = new Set(["ja"]);
      globalThis.__created = [];
      globalThis.__destroyed = 0;
      globalThis.__pending = new Map();
      globalThis.__failNext = new Map();
      globalThis.Translator = {
        async availability({ sourceLanguage, targetLanguage }) {
          const lang = sourceLanguage === "en" ? targetLanguage : sourceLanguage;
          return globalThis.__installed.has(lang) ? "available" : "downloadable";
        },
        create({ sourceLanguage, targetLanguage, monitor }) {
          const lang = sourceLanguage === "en" ? targetLanguage : sourceLanguage;
          globalThis.__created.push({ sourceLanguage, targetLanguage });
          const nextErr = globalThis.__failNext.get(lang);
          if (nextErr) {
            globalThis.__failNext.delete(lang);
            return Promise.reject(nextErr);
          }
          const listeners = [];
          monitor?.({
            addEventListener(name, fn) {
              if (name === "downloadprogress") listeners.push(fn);
            }
          });
          return new Promise((resolve, reject) => {
            globalThis.__pending.set(lang, {
              progress(loaded, total) {
                for (const fn of listeners) fn({ loaded, total });
              },
              finish() {
                globalThis.__installed.add(lang);
                resolve({
                  destroy() {
                    globalThis.__destroyed++;
                  }
                });
              },
              fail(err) {
                reject(err);
              }
            });
          });
        }
      };
      window.dispatchEvent(new Event("focus"));
      return true;
    })()`);

    await until(() =>
      get('document.getElementById("localProviderStatus").textContent === "已就绪 1 种语言"')
    );
    const initialPills = await get(
      'Array.from(document.querySelectorAll("#localInstalledPills .local-pack-pill"), (el) => el.textContent.trim())'
    );
    assert.equal(initialPills[0], "英语 · 内置中转");
    assert.equal(initialPills.length, 2);
    assert.equal(
      await get('document.querySelectorAll("#localInstalledPills [data-pack-code=ja]").length'),
      1
    );

    // 验证 OPEN_LOCAL_RESOURCES 置顶 + 全局目标语言(ko)靠前，且默认仅展示 6 项并显示展开按钮。
    assert.equal((await open([["de", "ko"]])).ok, true);
    await until(() =>
      get('document.querySelector("#localPackList .local-pack-row")?.dataset.packCode === "de"')
    );
    const folded = await get(`({
      count: document.querySelectorAll("#localPackList .local-pack-row").length,
      codes: Array.from(document.querySelectorAll("#localPackList .local-pack-row"), (r) => r.dataset.packCode),
      toggleHidden: document.getElementById("localPackToggleRow").hidden,
      toggleText: document.getElementById("localPackToggle").textContent
    })`);
    assert.equal(folded.count, 6);
    assert.equal(folded.codes[0], "de");
    assert.equal(folded.codes[1], "ko");
    assert.equal(folded.toggleHidden, false);
    assert.match(folded.toggleText, /^展开全部（剩余 \d+ 种）$/);

    // 4. 展开全部 / 收起交互。
    await get('document.getElementById("localPackToggle").click(); true');
    const expandedCount = await get(
      'document.querySelectorAll("#localPackList .local-pack-row").length'
    );
    assert(expandedCount > 30, `expected full catalog > 30, got ${expandedCount}`);
    assert.equal(await get('document.getElementById("localPackToggle").textContent'), "收起");
    await get('document.getElementById("localPackToggle").click(); true');
    assert.equal(
      await get('document.querySelectorAll("#localPackList .local-pack-row").length'),
      6
    );

    // 5. 搜索过滤：按界面语言名、原语名 Français、语言代码 zh-TW 及无匹配空态。
    const setSearch = async (value) => {
      await get(`(() => {
        const input = document.getElementById("localPackSearch");
        input.value = ${JSON.stringify(value)};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      })()`);
    };
    await setSearch("Français");
    assert.deepEqual(
      await get(
        'Array.from(document.querySelectorAll("#localPackList .local-pack-row"), (r) => r.dataset.packCode)'
      ),
      ["fr"]
    );
    assert.equal(await get('document.getElementById("localPackToggleRow").hidden'), true);
    await setSearch("法语");
    assert.deepEqual(
      await get(
        'Array.from(document.querySelectorAll("#localPackList .local-pack-row"), (r) => r.dataset.packCode)'
      ),
      ["fr"]
    );
    await setSearch("zh-TW");
    assert.deepEqual(
      await get(
        'Array.from(document.querySelectorAll("#localPackList .local-pack-row"), (r) => r.dataset.packCode)'
      ),
      ["zh-TW"]
    );
    await setSearch("zzzz-no-match");
    assert.equal(
      await get('document.querySelector("#localPackList .local-pack-empty")?.textContent'),
      "未找到匹配的语言"
    );
    await setSearch("");

    // 6. 原地一键安装：准备中… -> 下载中 62% -> 禁止重复点击 -> 安装完成 destroy() 并移入上方胶囊 + 更新折叠头计数；并测试 zh-TW 显式 zh-Hant。
    await get(
      'document.querySelector(\'#localPackList [data-pack-code="ko"] .local-pack-btn\').click(); true'
    );
    assert.equal(
      await get(
        'document.querySelector(\'#localPackList [data-pack-code="ko"] .local-pack-btn\').disabled'
      ),
      true
    );
    assert.equal(
      await get(
        'document.querySelector(\'#localPackList [data-pack-code="ko"] .local-pack-btn\').textContent'
      ),
      "准备中…"
    );
    // 并发点击不会触发重复 create。
    await get(
      'document.querySelector(\'#localPackList [data-pack-code="ko"] .local-pack-btn\').click(); true'
    );
    assert.equal(await get('globalThis.__created.filter((c) => c.targetLanguage === "ko").length'), 1);
    await get('globalThis.__pending.get("ko").progress(62, 100); true');
    assert.equal(
      await get(
        'document.querySelector(\'#localPackList [data-pack-code="ko"] .local-pack-btn\').textContent'
      ),
      "下载中 62%"
    );
    await get('globalThis.__pending.get("ko").finish(); true');
    await until(() =>
      get('document.getElementById("localProviderStatus").textContent === "已就绪 2 种语言"')
    );
    assert.equal(await get("globalThis.__destroyed"), 1);
    assert.equal(
      await get('document.querySelectorAll("#localInstalledPills [data-pack-code=ko]").length'),
      1
    );
    assert.equal(
      await get('document.querySelectorAll("#localPackList [data-pack-code=ko]").length'),
      0
    );

    // 验证 zh-TW 独立安装并请求 zh-Hant。
    await setSearch("zh-TW");
    await get(
      'document.querySelector(\'#localPackList [data-pack-code="zh-TW"] .local-pack-btn\').click(); true'
    );
    await until(() => get('globalThis.__pending.has("zh-Hant")'));
    await get('globalThis.__pending.get("zh-Hant").finish(); true');
    await until(() =>
      get('document.getElementById("localProviderStatus").textContent === "已就绪 3 种语言"')
    );
    assert.equal(await get("globalThis.__destroyed"), 2);
    assert.equal(
      await get('document.querySelectorAll("#localInstalledPills [data-pack-code=zh-TW]").length'),
      1
    );
    await setSearch("");

    // 7. 安装失败 -> 行内显示克制错误原因并切换为「重试」-> 重试成功。
    await get(
      'globalThis.__failNext.set("de", new Error("offline")); document.querySelector(\'#localPackList [data-pack-code="de"] .local-pack-btn\').click(); true'
    );
    await until(() =>
      get(
        'document.querySelector(\'#localPackList [data-pack-code="de"] .local-pack-btn\')?.textContent === "重试"'
      )
    );
    assert.equal(
      await get(
        'document.querySelector(\'#localPackList [data-pack-code="de"] .local-pack-error\')?.textContent'
      ),
      "安装失败，请检查网络和可用空间后重试"
    );
    await get(
      'document.querySelector(\'#localPackList [data-pack-code="de"] .local-pack-btn\').click(); true'
    );
    await until(() => get('globalThis.__pending.has("de")'));
    await get('globalThis.__pending.get("de").finish(); true');
    await until(() =>
      get('document.getElementById("localProviderStatus").textContent === "已就绪 4 种语言"')
    );

    // 8. 四语 + 深浅色主题 + 窄屏无横向溢出检查。
    await command(
      "Emulation.setDeviceMetricsOverride",
      { width: 380, height: 800, deviceScaleFactor: 1, mobile: false },
      session
    );
    for (const [lang, expectedReady, expectedUninstall] of [
      ["zh-CN", "已就绪 4 种语言", "卸载管理 ↗"],
      ["en", "4 languages ready", "Manage / uninstall ↗"],
      ["ja", "4 言語が利用可能", "削除・管理 ↗"],
      ["ko", "4개 언어 준비됨", "제거 및 관리 ↗"]
    ]) {
      await evaluate(worker, `chrome.storage.local.set({uiLanguage:${JSON.stringify(lang)}})`);
      await until(() =>
        get(
          `document.documentElement.lang === ${JSON.stringify(lang)} && document.getElementById("localProviderStatus").textContent === ${JSON.stringify(expectedReady)}`
        )
      );
      assert.equal(
        await get('document.getElementById("openChromeLanguagePacks").textContent.trim()'),
        expectedUninstall
      );
      assert.equal(
        await get(
          'document.getElementById("localResources").scrollWidth <= document.getElementById("localResources").clientWidth + 1'
        ),
        true,
        lang
      );
    }
    for (const themeMode of ["dark", "light"]) {
      await evaluate(worker, `chrome.storage.local.set({uiTheme:${JSON.stringify(themeMode)}})`);
      await until(() =>
        get(`document.documentElement.dataset.theme === ${JSON.stringify(themeMode)}`)
      );
      const colors = await get(`(() => {
        const pill = getComputedStyle(document.querySelector("#localInstalledPills .local-pack-pill:not(.is-builtin)"));
        const search = getComputedStyle(document.getElementById("localPackSearch"));
        return { pillColor: pill.color, pillBg: pill.backgroundColor, searchBg: search.backgroundColor };
      })()`);
      assert.notEqual(colors.pillColor, colors.pillBg);
      assert(colors.searchBg && colors.searchBg !== "rgba(0, 0, 0, 0)");
    }

    // 9. 点击唯一的「卸载管理 ↗」正常打开 chrome://on-device-translation-internals 及异常降级提示。
    await evaluate(worker, 'chrome.storage.local.set({uiLanguage:"zh-CN", uiTheme:"system"})');
    await until(() => get('document.documentElement.lang === "zh-CN"'));
    await get('document.getElementById("openChromeLanguagePacks").click(); true');
    const internals = await until(async () =>
      (await command("Target.getTargets")).targetInfos.find(
        (item) => item.url === "chrome://on-device-translation-internals/"
      )
    );
    await command("Target.closeTarget", { targetId: internals.targetId });
    await command("Target.activateTarget", { targetId: tab.targetId });
    await get(`(() => {
      const orig = chrome.tabs.create;
      chrome.tabs.create = () => Promise.reject(new Error("blocked"));
      document.getElementById("openChromeLanguagePacks").click();
      setTimeout(() => { chrome.tabs.create = orig; }, 200);
      return true;
    })()`);
    await until(() => get('!document.getElementById("chromeLanguagePacksError").hidden'));

    // 10. Translator API 不支持时的降级展示（保留唯一卸载管理入口）。
    await get(
      'globalThis.Translator = undefined; globalThis.ai = undefined; window.dispatchEvent(new Event("focus")); true'
    );
    await until(() =>
      get('document.getElementById("localProviderStatus").textContent === "当前环境不可用"')
    );
    const degraded = await get(`({
      noticeHidden: document.getElementById("localUnsupportedNotice").hidden,
      pillsHidden: document.getElementById("localInstalledPills").hidden,
      addHidden: document.getElementById("localAddSection").hidden,
      uninstallVisible: !document.getElementById("openChromeLanguagePacks").hidden
    })`);
    assert.deepEqual(degraded, {
      noticeHidden: false,
      pillsHidden: true,
      addHidden: true,
      uninstallVisible: true
    });
    assert.equal(
      (await command("Target.getTargets")).targetInfos.filter((item) => item.url === url).length,
      1
    );
    console.log(
      "Resource manager: single-language pills, one-click install progress/retry, search/fold, uninstall link, fallback, themes and locales passed"
    );
    return;
  }
  if (process.argv.includes("--floating-button-i18n-only")) {
    await testFloatingButtonLanguage({ page, worker, read });
    return;
  }
  if (process.argv.includes("--page-content-panels-i18n-only")) {
    await testPageContentPanelsLanguage({ page, worker, read });
    return;
  }
  if (process.argv.includes("--external-subtitle-library-only")) {
    await testExternalSubtitleLibrary({
      origin,
      youtube,
      watch,
      page,
      worker,
      command,
      attach,
      evaluate,
      until,
      extensionWorld
    });
    return;
  }
  if (process.argv.includes("--settings-select-only")) {
    const { targetId } = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html"
    });
    const session = await attach(targetId);
    const readSettings = (source) => evaluate(session, source);
    const work = (source) => evaluate(worker, source);
    const store = (values) => work(`chrome.storage.local.set(${JSON.stringify(values)})`);
    const click = (selector) =>
      readSettings(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        el.scrollIntoView({ block: "center" });
        el.click();
        return true;
      })()`);
    const view = (id) => click(`[data-nav="${id}"]`);
    const fits = () =>
      readSettings(`(() => {
      const main = document.querySelector(".settings-main");
      return main.scrollWidth <= main.clientWidth && document.documentElement.scrollWidth <= innerWidth;
    })()`);

    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "light" }] },
      session
    );
    await store({
      uiLanguage: "zh-CN",
      settingsWideLayout: false,
      cacheEnabled: false,
      commentComposerEnabled: true,
      chatComposerEnabled: true,
      modelId: "chrome-local-translator"
    });
    await command("Page.reload", { ignoreCache: true }, session);
    await until(() =>
      readSettings(`!document.getElementById("uiLanguage").disabled && document.getElementById("modelId").options.length > 0`)
    );

    // 1. 箭头样式、内边距、深浅色与禁用态检查
    const lightMetrics = await readSettings(`(() => {
      const el = document.getElementById("uiLanguage");
      const css = getComputedStyle(el);
      return {
        appearance: css.appearance,
        fieldSizing: css.fieldSizing,
        paddingLeft: css.paddingLeft,
        paddingRight: css.paddingRight,
        backgroundImage: css.backgroundImage,
        backgroundSize: css.backgroundSize,
        backgroundPosition: css.backgroundPosition,
        textOverflow: css.textOverflow,
        minWidth: css.minWidth,
        maxWidth: css.maxWidth,
        height: el.getBoundingClientRect().height
      };
    })()`);
    assert.equal(lightMetrics.appearance, "none");
    assert.equal(lightMetrics.fieldSizing, "content");
    assert.equal(lightMetrics.paddingLeft, "14px");
    assert.equal(lightMetrics.paddingRight, "36px");
    assert.equal(lightMetrics.backgroundImage.includes("data:image/svg+xml"), true);
    assert.equal(lightMetrics.backgroundImage.includes("52525b"), true);
    assert.equal(lightMetrics.backgroundSize, "12px 16px");
    assert.equal(lightMetrics.textOverflow, "ellipsis");
    assert.equal(lightMetrics.height >= 32, true);

    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "dark" }] },
      session
    );
    await until(() => readSettings(`document.documentElement.dataset.theme === "dark"`));
    const darkBg = await readSettings(`getComputedStyle(document.getElementById("uiLanguage")).backgroundImage`);
    assert.equal(darkBg.includes("d4d4d8"), true);

    // 2. 半动态宽度：短选项收缩、长选项变宽、切换回短选项自动缩短、超长选项受 max-width 约束且不重叠
    await view("translation");
    const widthPair = await readSettings(`(() => {
      const select = document.getElementById("modelId");
      select.value = "deepseek-chat";
      select.dispatchEvent(new Event("change"));
      const shortWidth = select.getBoundingClientRect().width;
      select.value = "chrome-local-translator";
      select.dispatchEvent(new Event("change"));
      const mediumWidth = select.getBoundingClientRect().width;
      const longOpt = new Option("DeepSeek V4.1 Ultra Long Model Name Overflow Check 12345", "__test_long");
      select.add(longOpt);
      select.value = "__test_long";
      const longWidth = select.getBoundingClientRect().width;
      select.value = "deepseek-chat";
      const backToShortWidth = select.getBoundingClientRect().width;
      longOpt.remove();
      select.dispatchEvent(new Event("change"));
      return { shortWidth, mediumWidth, longWidth, backToShortWidth };
    })()`);
    assert.equal(widthPair.shortWidth < 160, true, `shortWidth=${widthPair.shortWidth}`);
    assert.equal(widthPair.mediumWidth > widthPair.shortWidth, true);
    assert.equal(widthPair.longWidth <= 250, true, `longWidth=${widthPair.longWidth}`);
    assert.equal(widthPair.longWidth > widthPair.mediumWidth, true);
    assert.equal(Math.abs(widthPair.backToShortWidth - widthPair.shortWidth) <= 1, true);

    // 3. 同一卡片右对齐与禁用态检查
    const alignRight = await readSettings(`(() => {
      const selects = [...document.querySelectorAll("#section-translation .setting-row:not([hidden]) .setting-control select")];
      const rights = selects.map((el) => el.getBoundingClientRect().right);
      return { count: selects.length, maxDiff: Math.max(...rights) - Math.min(...rights) };
    })()`);
    assert.equal(alignRight.count >= 4, true);
    assert.equal(alignRight.maxDiff <= 1, true, `maxDiff=${alignRight.maxDiff}`);

    await view("data");
    const disabledOpacity = await readSettings(`(() => {
      const el = document.getElementById("cacheCapacityMB");
      return { disabled: el.disabled, opacity: getComputedStyle(el).opacity, width: el.getBoundingClientRect().width };
    })()`);
    assert.equal(disabledOpacity.disabled, true);
    assert.equal(disabledOpacity.opacity, "0.45");
    assert.equal(disabledOpacity.width < 160, true);

    // 4. 焦点样式（无外部白色高亮框且保持原背景/边框/圆角/尺寸，同时保留其他控件键盘焦点环）与键盘操作
    await view("general");
    const beforeFocus = await readSettings(`(() => {
      const el = document.getElementById("uiLanguage");
      const css = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { bg: css.backgroundColor, border: css.borderColor, radius: css.borderRadius, width: r.width, height: r.height };
    })()`);
    const selectCenter = await readSettings(`(() => {
      const r = document.getElementById("uiLanguage").getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    await command("Input.dispatchMouseEvent", { type: "mousePressed", x: selectCenter.x, y: selectCenter.y, button: "left", clickCount: 1 }, session);
    await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: selectCenter.x, y: selectCenter.y, button: "left", clickCount: 1 }, session);
    await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, session);
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, session);
    const afterClickFocus = await readSettings(`(() => {
      const el = document.getElementById("uiLanguage");
      const css = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        focused: document.activeElement === el,
        outlineStyle: css.outlineStyle,
        outlineWidth: css.outlineWidth,
        boxShadow: css.boxShadow,
        bg: css.backgroundColor,
        border: css.borderColor,
        radius: css.borderRadius,
        width: r.width,
        height: r.height
      };
    })()`);
    assert.equal(afterClickFocus.outlineStyle, "none");
    assert.equal(afterClickFocus.outlineWidth, "0px");
    assert.equal(afterClickFocus.boxShadow, "none");
    assert.equal(afterClickFocus.bg, beforeFocus.bg);
    assert.equal(afterClickFocus.border, beforeFocus.border);
    assert.equal(afterClickFocus.radius, beforeFocus.radius);
    assert.equal(afterClickFocus.height, beforeFocus.height);

    await readSettings(`document.getElementById("uiLanguage").focus(); true`);
    await command("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 }, session);
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 }, session);
    const keyChanged = await readSettings(`document.getElementById("uiLanguage").value`);
    assert.notEqual(keyChanged, "");

    // 验证非 select 控件仍保留全局 :focus-visible 焦点识别
    await readSettings(`document.querySelector('[data-nav="general"]').focus(); true`);
    await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, session);
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, session);
    const nonSelectFocusVisible = await readSettings(`(() => {
      const el = document.activeElement;
      return { tag: el.tagName, outlineStyle: getComputedStyle(el).outlineStyle };
    })()`);
    assert.equal(nonSelectFocusVisible.tag, "BUTTON");
    assert.notEqual(nonSelectFocusVisible.outlineStyle, "none");

    for (const [width, wide, theme, locale] of [
      [500, false, "light", "en"],
      [800, false, "dark", "ja"],
      [1280, true, "light", "zh-CN"],
      [1920, true, "dark", "ko"]
    ]) {
      await store({ uiLanguage: locale, settingsWideLayout: wide });
      await command(
        "Emulation.setEmulatedMedia",
        { features: [{ name: "prefers-color-scheme", value: theme }] },
        session
      );
      await command(
        "Emulation.setDeviceMetricsOverride",
        { width, height: 900, deviceScaleFactor: 1, mobile: false },
        session
      );
      await command("Page.reload", { ignoreCache: true }, session);
      await until(() => readSettings(`!document.getElementById("uiLanguage").disabled`));
      assert.equal(await fits(), true, `general fits ${width}/${locale}`);
      if (width < 600) {
        const narrowFull = await readSettings(`(() => {
          const select = document.getElementById("uiLanguage");
          const ctrl = select.closest(".setting-control");
          return Math.abs(select.getBoundingClientRect().width - ctrl.getBoundingClientRect().width) <= 1;
        })()`);
        assert.equal(narrowFull, true, `narrow full width ${width}/${locale}`);
      } else {
        const dynamicShort = await readSettings(`document.getElementById("uiLanguage").getBoundingClientRect().width < 160`);
        assert.equal(dynamicShort, true, `dynamic short ${width}/${locale}`);
      }
      await view("translation");
      assert.equal(await fits(), true, `translation fits ${width}/${locale}`);
      await view("content");
      assert.equal(await fits(), true, `content fits ${width}/${locale}`);
      await view("data");
      assert.equal(await fits(), true, `data fits ${width}/${locale}`);
    }

    assert.deepEqual(await work("titleTestFetches"), []);
    console.log("Settings select visual optimization passed across widths, themes, and locales");
    return;
  }
  if (process.argv.includes("--settings-2f-only")) {
    const { targetId } = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html"
    });
    const session = await attach(targetId);
    const readSettings = (source) => evaluate(session, source);
    const work = (source) => evaluate(worker, source);
    const store = (values) => work(`chrome.storage.local.set(${JSON.stringify(values)})`);
    const click = (selector) =>
      readSettings(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        el.scrollIntoView({ block: "center" });
        el.click();
        return true;
      })()`);
    const view = (id) => click(`[data-nav="${id}"]`);
    await until(() => readSettings('document.querySelector("#settingsBoldText")?.disabled === false'));
    const font = () => readSettings(`(() => {
      const element = document.querySelector("#settingsBoldTextLabel");
      const style = getComputedStyle(element);
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      context.font = style.fontWeight + " 20px " + style.fontFamily;
      context.fillText("Settings 阅读", 1, 25);
      return [style.fontWeight, context.getImageData(0, 0, 250, 40).data.reduce((sum, value) => sum + value, 0)];
    })()`);
    assert.equal(await readSettings('document.querySelector("#settingsBoldText").checked'), false);
    const regular = await font();
    await click("#settingsBoldText");
    const bold = await font();
    assert.ok(Number(bold[0]) > Number(regular[0]));
    assert.ok(bold[1] > regular[1], "the rendered text must have visibly heavier strokes");
    await until(() => work("chrome.storage.local.get('settingsBoldText').then(s => s.settingsBoldText)"));
    await command("Page.reload", { ignoreCache: true }, session);
    await until(() => readSettings('document.querySelector("#settingsBoldText")?.checked'));
    assert.deepEqual(await font(), bold);
    await click("#settingsBoldText");
    assert.deepEqual(await font(), regular);
    await until(() => work("chrome.storage.local.get('settingsBoldText').then(s => s.settingsBoldText === false)"));
    for (const [width, theme] of [[390, "dark"], [920, "light"]]) {
      await command(
        "Emulation.setDeviceMetricsOverride",
        { width, height: 900, deviceScaleFactor: 1, mobile: false },
        session
      );
      await store({ settingsBoldText: true, uiTheme: theme });
      await until(() => readSettings(`document.documentElement.hasAttribute("data-ytt-bold-text") &&
        document.documentElement.dataset.theme === "${theme}"`));
      assert.equal(await readSettings(`(() => {
        const row = document.querySelector("#settingsBoldText").closest(".setting-row");
        const wideRow = document.querySelector("#settingsWideLayout").closest(".setting-row");
        return row.scrollWidth <= row.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth &&
          row.getBoundingClientRect().height === wideRow.getBoundingClientRect().height;
      })()`), true, `bold text in ${theme} at ${width}px`);
    }
    await store({ settingsBoldText: false, uiTheme: "system" });
    const fits = () =>
      readSettings(`(() => {
      const main = document.querySelector(".settings-main");
      return main.scrollWidth <= main.clientWidth && document.documentElement.scrollWidth <= innerWidth;
    })()`);
    const childStyle = (selector) =>
      readSettings(`(() => {
      const child = document.querySelector(${JSON.stringify(selector)});
      const css = getComputedStyle(child);
      return [css.paddingInlineStart, css.paddingBlockStart, css.paddingBlockEnd,
        css.borderInlineStartWidth, css.borderTopWidth];
    })()`);
    const expected = ["22px", "8px", "13px", "0px", "0px"];
    for (const [width, wide, theme, locale] of [
      [640, false, "light", "en"],
      [800, false, "dark", "ja"],
      [1280, false, "light", "zh-CN"],
      [1920, true, "dark", "ko"]
    ]) {
      await store({
        uiLanguage: locale,
        settingsWideLayout: wide,
        cacheEnabled: false,
        commentComposerEnabled: true,
        chatComposerEnabled: true,
        subtitleAppearance: { enabled: true }
      });
      await command(
        "Emulation.setDeviceMetricsOverride",
        {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false
        },
        session
      );
      await command(
        "Emulation.setEmulatedMedia",
        {
          features: [{ name: "prefers-color-scheme", value: theme }]
        },
        session
      );
      await command("Page.reload", {}, session);
      await until(() =>
        readSettings(`document.getElementById("settingsWideLayout")?.disabled === false &&
        document.documentElement.dataset.theme === "${theme}" && document.documentElement.lang === "${locale}"`)
      );
      assert.equal(
        await readSettings('document.getElementById("settingsWideLayout").checked'),
        wide
      );
      assert.equal(
        await readSettings('document.querySelectorAll(".nav-item[data-nav]").length'),
        7
      );
      assert.equal(
        await readSettings('document.querySelector(".language-setting [lang=en]")'),
        null
      );
      assert.equal(
        await readSettings(`(() => {
          const btnPos = document.querySelector('#section-general [data-i18n="settings.general.buttonPosition"]');
          const text = btnPos ? btnPos.textContent : "";
          const langOk = "${locale}" === "ja"
            ? /[ぁ-んァ-ヶ]/.test(text)
            : "${locale}" === "zh-CN" || !/[\\u4e00-\\u9fff]/.test(text);
          return !!btnPos && text === YTT.UILanguage.text("settings.general.buttonPosition") && langOk;
        })()`),
        true
      );
      assert.equal(await fits(), true);

      await view("content");
      assert.deepEqual(await childStyle("#commentComposerLanguageRow"), expected);
      assert.deepEqual(await childStyle("#chatComposerLanguageRow"), expected);
      assert.equal(
        await readSettings('!document.getElementById("chatComposerLanguageRow").hidden'),
        true
      );
      assert.equal(
        await readSettings(`(() => {
          const label = document.querySelector('label[for="liveChatAutoTranslateIntervalMs"]');
          const titleHint = document.getElementById("titleTranslateStatus");
          const joined = label.textContent + " " + titleHint.textContent;
          const langOk = "${locale}" === "ja"
            ? /[ぁ-んァ-ヶ]/.test(joined)
            : "${locale}" === "zh-CN" || !/[\\u4e00-\\u9fff]/.test(joined);
          return label.textContent === YTT.UILanguage.text("settings.liveChat.autoScanInterval") &&
            titleHint.textContent === YTT.UILanguage.text("settings.content.titleToggleSyncHint") &&
            langOk;
        })()`),
        true
      );
      assert.equal(await fits(), true, `content ${width}/${locale}`);

      await view("translation");
      await until(() =>
        readSettings('document.getElementById("keyStatus").textContent.length > 0 && document.getElementById("geminiKeyStatus").textContent.length > 0')
      );
      await click("#deepSeekProvider summary");
      await click("#geminiProvider summary");
      assert.equal(
        await readSettings(
          `getComputedStyle(document.querySelector('[data-nav="translation"] .nav-icon')).maskImage.includes("player-translate.svg")`
        ),
        true
      );
      assert.equal(
        await readSettings(`(() => {
          const sec = document.getElementById("section-translation");
          const globalTitle = sec.querySelector(".group-title").textContent;
          const draftLabel = sec.querySelector('label[for="commentComposerModelId"]').textContent;
          const liveLabel = sec.querySelector('label[for="liveChatReceiveModelId"]').textContent;
          const dsStatus = document.getElementById("keyStatus").textContent;
          const gmStatus = document.getElementById("geminiKeyStatus").textContent;
          const validStatuses = new Set([
            YTT.UILanguage.text("settings.label.configured"),
            YTT.UILanguage.text("subtitle.notConfigured")
          ]);
          const headingText = [globalTitle, draftLabel, liveLabel].join(" ");
          const langOk = "${locale}" === "ja"
            ? /[ぁ-んァ-ヶ]/.test(headingText)
            : "${locale}" === "zh-CN" || !/[\\u4e00-\\u9fff]/.test(headingText + " " + dsStatus + " " + gmStatus);
          return globalTitle === YTT.UILanguage.text("settings.translation.globalDefaults") &&
            draftLabel === YTT.UILanguage.text("settings.engine.draftTranslationModel") &&
            liveLabel === YTT.UILanguage.text("settings.engine.liveChatReceiveModel") &&
            validStatuses.has(dsStatus) &&
            validStatuses.has(gmStatus) &&
            langOk;
        })()`),
        true
      );
      assert.equal(await fits(), true, `translation ${width}/${locale}`);

      await view("subtitles");
      assert.deepEqual(await childStyle("#appearanceSettings"), ["0px", "8px", "13px", "0px", "0px"]);
      assert.equal(
        await readSettings('!document.getElementById("appearanceSettings").hidden'),
        true
      );
      const resetLabels = {
        en: "Reset appearance",
        ja: "外観をリセット",
        "zh-CN": "重置外观",
        ko: "모양 초기화"
      };
      assert.deepEqual(
        await readSettings(`(() => {
        const posBtn = document.getElementById("resetPosition");
        const appBtn = document.getElementById("resetAppearance");
        const posRow = posBtn.closest(".group-header-row");
        const appRow = appBtn.closest(".group-header-row");
        const posCss = getComputedStyle(posBtn);
        const appCss = getComputedStyle(appBtn);
        const appRect = appBtn.getBoundingClientRect();
        const titleRect = appRow.querySelector(".group-title").getBoundingClientRect();
        return {
          inHeader: !!appRow && appBtn.parentElement === appRow &&
            appRow.nextElementSibling.contains(document.getElementById("appearanceSettings")),
          noInnerHeading: !document.querySelector(".subtitle-mount .appearance-heading"),
          text: appBtn.innerText.trim(),
          sameStyle: posCss.height === appCss.height &&
            posCss.padding === appCss.padding &&
            posCss.fontSize === appCss.fontSize &&
            posCss.fontWeight === appCss.fontWeight &&
            posCss.borderRadius === appCss.borderRadius &&
            posCss.backgroundColor === appCss.backgroundColor,
          sameGap: posRow.nextElementSibling.getBoundingClientRect().top - posRow.getBoundingClientRect().bottom ===
            appRow.nextElementSibling.getBoundingClientRect().top - appRow.getBoundingClientRect().bottom,
          aligned: Math.abs((appRect.top + appRect.height / 2) - (titleRect.top + titleRect.height / 2)) <= 1
        };
      })()`),
        {
          inHeader: true,
          noInnerHeading: true,
          text: resetLabels[locale],
          sameStyle: true,
          sameGap: true,
          aligned: true
        }
      );
      assert.equal(await fits(), true, `subtitles ${width}/${locale}`);

      await view("data");
      assert.deepEqual(await childStyle(".setting-row:has(#cacheCapacityMB)"), expected);
      assert.equal(await readSettings('document.getElementById("cacheCapacityMB").disabled'), true);
      assert.equal(await fits(), true, `data ${width}/${locale}`);
      await click("#openDeveloperTools");
      assert.equal(
        await readSettings(`(() => {
          const sec = document.getElementById("section-developer-tools");
          const out = document.getElementById("diagnosticLogsOutput");
          return !sec.hidden &&
            sec.querySelector(".group-title").textContent === YTT.UILanguage.text("settings.diagnostics.basicLogs") &&
            sec.querySelector('label[for="diagnosticTabSelect"]').textContent === YTT.UILanguage.text("settings.diagnostics.targetYoutubeTab") &&
            out.getAttribute("aria-label") === YTT.UILanguage.text("settings.diagnostics.logsOutputLabel");
        })()`),
        true
      );
      assert.equal(await fits(), true, `developer-tools ${width}/${locale}`);
      await click("#subpageBack");
      await click("#openResetSettings");
      assert.equal(await readSettings('document.getElementById("resetSettingsDialog").open'), true);
      await click("#cancelResetSettings");

      await view("help");
      assert.equal(
        await readSettings(`(() => {
          const help = document.getElementById("section-help");
          const items = [...help.querySelectorAll(".group-desc, summary, p")];
          const text = items.map((el) => el.textContent.trim()).join(" ");
          const hasSemanticKey = /\\bsettings\\.[a-z]+\\.[a-zA-Z0-9]+\\b/.test(text);
          const hasHan = /[\\u4e00-\\u9fff]/.test(text);
          const langOk = "${locale}" === "ja"
            ? /[ぁ-んァ-ヶ]/.test(text)
            : "${locale}" === "zh-CN" || !hasHan;
          return !help.hidden &&
            items.length >= 18 &&
            items.every((el) => el.textContent.trim().length > 0) &&
            help.querySelector(".group-desc").textContent === YTT.UILanguage.text("settings.help.offlineNotice") &&
            help.querySelector('.help-item summary[data-i18n="settings.help.quickStart"]').textContent === YTT.UILanguage.text("settings.help.quickStart") &&
            help.querySelector('.help-item summary[data-i18n="settings.help.faq"]').textContent === YTT.UILanguage.text("settings.help.faq") &&
            !hasSemanticKey &&
            langOk;
        })()`),
        true,
        `help ${width}/${locale}`
      );
      assert.equal(await fits(), true, `help ${width}/${locale}`);

      await view("about");
      assert.equal(
        await readSettings(`(() => {
          const about = document.getElementById("section-about");
          const nonBrandTexts = [...about.querySelectorAll(".group-title, .about-version span, .changelog-list li, .about-privacy-text")]
            .map((el) => el.textContent.trim());
          const joined = nonBrandTexts.join(" ");
          const hasSemanticKey = /\\bsettings\\.[a-z]+\\.[a-zA-Z0-9]+\\b/.test(joined);
          const hasHan = /[\\u4e00-\\u9fff]/.test(joined);
          const langOk = "${locale}" === "ja"
            ? /[ぁ-んァ-ヶ]/.test(joined)
            : "${locale}" === "zh-CN" || !hasHan;
          const navAside = document.querySelector(".settings-sidebar").getAttribute("aria-label");
          const navPrimary = document.querySelector(".settings-nav").getAttribute("aria-label");
          return document.title === YTT.UILanguage.text("settings.pageTitle") &&
            navAside === YTT.UILanguage.text("settings.nav.sidebarLabel") &&
            navPrimary === YTT.UILanguage.text("settings.nav.primaryLabel") &&
            about.innerText.split("YouTube Translation Tool").length === 2 &&
            document.getElementById("aboutVersion").textContent === chrome.runtime.getManifest().version &&
            about.querySelector('[data-i18n="settings.about.currentVersion"]').textContent === YTT.UILanguage.text("settings.about.currentVersion") &&
            about.querySelector('[data-i18n="settings.about.changelog"]').textContent === YTT.UILanguage.text("settings.about.changelog") &&
            about.querySelector('[data-i18n="settings.about.privacyHeading"]').textContent === YTT.UILanguage.text("settings.about.privacyHeading") &&
            about.querySelector('[data-i18n="settings.about.privacyBody"]').textContent === YTT.UILanguage.text("settings.about.privacyBody") &&
            nonBrandTexts.every((t) => t.length > 0) &&
            !hasSemanticKey &&
            langOk &&
            !document.getElementById("openResetSettings").checkVisibility();
        })()`),
        true,
        `about ${width}/${locale}`
      );
      assert.equal(await fits(), true, `about ${width}/${locale}`);
    }
    for (const [width, theme, locale] of [
      [380, "dark", "ar"],
      [500, "light", "en"],
      [800, "dark", "ar"],
      [1280, "light", "en"]
    ]) {
      await store({ uiTheme: theme, uiLanguage: locale });
      await command(
        "Emulation.setDeviceMetricsOverride",
        { width, height: 900, deviceScaleFactor: 1, mobile: false },
        session
      );
      await command(
        "Network.emulateNetworkConditions",
        { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
        session
      );
      await command("Page.reload", {}, session);
      await until(() =>
        readSettings(`document.documentElement.dataset.theme === "${theme}" &&
          document.documentElement.lang === "${locale}"`)
      );
      const brand = await readSettings(`(async () => {
        const el = document.querySelector(".sidebar-brand");
        const css = getComputedStyle(el);
        const [font] = await document.fonts.load('600 24px "Manrope"', el.textContent);
        const text = document.createRange();
        text.selectNodeContents(el);
        const textBox = text.getBoundingClientRect();
        const brandBox = el.getBoundingClientRect();
        const nav = document.querySelector(".nav-menu").getBoundingClientRect();
        return {
          text: el.textContent.trim(),
          children: el.childElementCount,
          font: font?.status,
          style: [css.fontSize, css.fontWeight, css.letterSpacing, css.textAlign,
            css.whiteSpace, css.transform, css.filter],
          color: css.color === getComputedStyle(document.body).color,
          fits: text.getClientRects().length === 1 && textBox.left >= brandBox.left &&
            textBox.right <= brandBox.right && brandBox.bottom <= nav.top
        };
      })()`);
      assert.deepEqual(
        brand,
        {
          text: "through",
          children: 0,
          font: "loaded",
          style: ["24px", "600", "-0.7px", "left", "nowrap", "none", "none"],
          color: true,
          fits: true
        },
        `offline settings wordmark: ${width}/${theme}/${locale}`
      );
      if (width < 400) {
        await click(".nav-menu-toggle");
      }
      await view("about");
      assert.equal(
        await readSettings('document.getElementById("aboutVersion").textContent'),
        "1.1.2"
      );
      assert.equal(
        await readSettings(`document.querySelector('[data-i18n="settings.about.changelogItem1"]')
          .textContent.includes("through")`),
        true
      );
    }
    await command(
      "Network.emulateNetworkConditions",
      { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
      session
    );
    console.log("Settings wordmark: offline Manrope, themes, width, RTL and 1.1.2 passed");
    const settingsTabId = await work(
      `chrome.tabs.query({ url: ${JSON.stringify(origin + "/src/settings/settings.html")} })
        .then(([tab]) => tab.id)`
    );
    for (const theme of ["light", "dark"]) {
      await store({ uiTheme: theme });
      await until(() => readSettings(`document.documentElement.dataset.theme === "${theme}"`));
      for (const dpr of [1, 2]) {
        await command(
          "Emulation.setDeviceMetricsOverride",
          { width: 1920, height: 900, deviceScaleFactor: dpr, mobile: false },
          session
        );
        for (const zoom of [1, 1.25, 1.5, 2]) {
          await work(`chrome.tabs.setZoom(${settingsTabId}, ${zoom})`);
          await until(() => readSettings(`Math.abs(devicePixelRatio - ${dpr * zoom}) < 0.01`));
          const logos = await readSettings(`Promise.all(
            [".about-hero img"].map(async (selector) => {
              const img = document.querySelector(selector);
              await img.decode();
              const { width, height } = img.getBoundingClientRect();
              const css = getComputedStyle(img);
              const canvas = document.createElement("canvas");
              const size = Math.round(width * devicePixelRatio);
              canvas.width = canvas.height = size;
              const ctx = canvas.getContext("2d");
              ctx.drawImage(img, 0, 0, size, size);
              const pixel = (x, y) =>
                [...ctx.getImageData(Math.floor(x * size), Math.floor(y * size), 1, 1).data];
              return {
                src: new URL(img.currentSrc).pathname,
                width,
                height,
                effects: [css.transform, css.scale, css.filter],
                corners: [pixel(0, 0), pixel(0.99, 0), pixel(0, 0.99), pixel(0.99, 0.99)]
                  .map((rgba) => rgba[3]),
                white: pixel(0.48, 0.28),
                red: pixel(0.5, 0.08)
              };
            })
          )`);
          assert.deepEqual(
            logos,
            [48].map((size) => ({
              src: "/icons/icon.svg",
              width: size,
              height: size,
              effects: ["none", "none", "none"],
              corners: [0, 0, 0, 0],
              white: [255, 255, 255, 255],
              red: [232, 25, 45, 255]
            })),
            `brand icons: ${theme}, DPR ${dpr}, zoom ${zoom}`
          );
        }
      }
    }
    console.log(
      "Brand SVG: dimensions, transparent corners and colors passed across 16 combinations"
    );
    assert.deepEqual(await work("titleTestFetches"), []);
    console.log(
      "2F settings: hierarchy, provider layout, reset placement and About passed across four sizes and locales"
    );
    return;
  }
  if (settings2B) {
    const settingsUrl = origin + "/src/settings/settings.html";
    const work = (source) => evaluate(worker, source);
    const store = (values) => work(`chrome.storage.local.set(${JSON.stringify(values)})`);
    const local = (keys) => work(`chrome.storage.local.get(${JSON.stringify(keys)})`);
    const chromeLocale = await work("chrome.i18n.getUILanguage()");
    const [language, region] = chromeLocale.toLowerCase().split("-");
    const installedLanguage =
      {
        en: "en",
        ja: "ja",
        ko: "ko",
        zh: ["cn", "sg", "hans"].includes(region) ? "zh-CN" : "en"
      }[language] ?? "en";
    await until(async () => (await local("uiLanguage")).uiLanguage === installedLanguage);
    const protectedValues = {
      apiKey: "layout-fixture-key",
      cacheEnabled: false,
      cacheStrategy: "fifo",
      settingsPageWidth: 1360
    };
    await store(protectedValues);
    const openSettings = async () => {
      const { targetId } = await command("Target.createTarget", { url: settingsUrl });
      const session = await attach(targetId);
      await until(() =>
        evaluate(session, 'document.getElementById("settingsWideLayout")?.disabled === false')
      );
      return { targetId, session };
    };
    const { targetId: options, session } = await openSettings();
    const pageRead = (source) => evaluate(session, source);
    const click = (selector) =>
      pageRead(`document.querySelector(${JSON.stringify(selector)}).click(); true`);
    const size = (width) =>
      command(
        "Emulation.setDeviceMetricsOverride",
        {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false
        },
        session
      );
    const geometry = () =>
      pageRead(`(() => {
      const app = document.querySelector(".settings-app");
      const shell = document.querySelector(".settings-shell");
      const main = document.querySelector(".settings-main");
      const rect = app.getBoundingClientRect();
      return {
        viewport: innerWidth,
        left: rect.left,
        width: rect.width,
        sidebar: document.querySelector(".settings-sidebar").getBoundingClientRect().width,
        shell: shell.getBoundingClientRect().width,
        available: main.clientWidth - parseFloat(getComputedStyle(main).paddingLeft) -
          parseFloat(getComputedStyle(main).paddingRight),
        overflow: Math.max(document.documentElement.scrollWidth - innerWidth,
          main.scrollWidth - main.clientWidth),
        wide: app.classList.contains("is-wide")
      };
    })()`);
    assert.equal(
      await pageRead('!document.querySelector("#settingsPageWidth, .setting-static-value")'),
      true
    );
    assert.equal(await pageRead('Boolean(document.querySelector("svg.language-icon"))'), true);
    assert.deepEqual(
      await pageRead('[...document.getElementById("uiLanguage").options].map(({text}) => text)'),
      [
        "简体中文",
        "繁體中文",
        "English",
        "日本語",
        "한국어",
        "Deutsch",
        "Français",
        "Español",
        "Português (Brasil)",
        "Русский",
        "العربية",
        "हिन्दी"
      ]
    );
    const { targetId: mirror, session: mirrorSession } = await openSettings();
    await command("Target.activateTarget", { targetId: options });
    assert.equal((await geometry()).wide, false);
    await size(1280);
    await command(
      "Emulation.setEmulatedMedia",
      {
        features: [{ name: "prefers-color-scheme", value: "light" }]
      },
      session
    );
    await command("Page.reload", {}, session);
    await until(() =>
      pageRead(
        'document.documentElement.dataset.theme === "light" && document.getElementById("settingsWideLayout")?.disabled === false'
      )
    );
    await click("#settingsWideLayout");
    assert.equal((await geometry()).wide, true);
    await until(() =>
      evaluate(mirrorSession, 'document.getElementById("settingsWideLayout").checked')
    );
    await command("Page.reload", {}, session);
    await until(() => pageRead('document.getElementById("settingsWideLayout")?.checked'));
    for (const [language, width] of [
      ["en", 640],
      ["ja", 800],
      ["zh-CN", 1280],
      ["ko", 1920]
    ]) {
      await pageRead(`(() => {
        const select = document.getElementById("uiLanguage");
        select.value = "${language}";
        select.dispatchEvent(new Event("change"));
        return true;
      })()`);
      await until(() => pageRead(`document.documentElement.lang === "${language}"`));
      assert.equal(
        await pageRead('document.querySelector(".language-setting [lang=en]")'),
        null
      );
      await size(width);
      let wide = await geometry();
      assert.equal(wide.wide, true);
      assert.equal(wide.left, 8);
      assert.equal(wide.width, width - 16);
      assert(Math.abs(wide.available - wide.shell) <= 1, JSON.stringify(wide));
      assert.equal(wide.overflow, 0, JSON.stringify({ width, language, wide }));
      await click("#settingsWideLayout");
      let compact = await geometry();
      assert.equal(compact.wide, false);
      assert.equal(compact.width, Math.min(800, width - 16));
      assert.equal(compact.left, (width - compact.width) / 2);
      assert.equal(compact.sidebar, wide.sidebar);
      assert.equal(compact.overflow, 0, JSON.stringify({ width, language, compact }));
      await until(() => pageRead('!document.getElementById("settingsWideLayout").disabled'));
      await click("#settingsWideLayout");
      await until(() => pageRead('!document.getElementById("settingsWideLayout").disabled'));
    }
    assert.equal((await local("settingsPageWidth")).settingsPageWidth, 1360);
    await command(
      "Emulation.setEmulatedMedia",
      {
        features: [{ name: "prefers-color-scheme", value: "dark" }]
      },
      session
    );
    await command("Page.reload", {}, session);
    await until(() =>
      pageRead(
        'document.documentElement.dataset.theme === "dark" && document.getElementById("settingsWideLayout")?.disabled === false'
      )
    );
    assert.equal(await pageRead("document.documentElement.lang"), "ko");
    const setUiTheme = async (mode) => {
      await until(() => pageRead('!document.getElementById("uiTheme").disabled'));
      await pageRead(`(() => {
        const select = document.getElementById("uiTheme");
        select.value = "${mode}";
        select.dispatchEvent(new Event("change"));
        return true;
      })()`);
      await until(() => pageRead('!document.getElementById("uiTheme").disabled'));
    };
    assert.equal(await pageRead('document.getElementById("uiTheme").value'), "system");
    await setUiTheme("light");
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] }, session);
    assert.equal(await pageRead("document.documentElement.dataset.theme"), "light");
    await command("Page.reload", {}, session);
    await until(() => pageRead('document.getElementById("uiTheme")?.disabled === false'));
    assert.deepEqual(await pageRead('[document.getElementById("uiTheme").value, document.documentElement.dataset.theme]'), ["light", "light"]);
    await setUiTheme("dark");
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }, session);
    assert.equal(await pageRead("document.documentElement.dataset.theme"), "dark");
    await setUiTheme("system");
    assert.equal(await pageRead("document.documentElement.dataset.theme"), "light");
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] }, session);
    await until(() => pageRead('document.documentElement.dataset.theme === "dark"'));
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }, session);
    await until(() => pageRead('document.documentElement.dataset.theme === "light"'));
    await work('chrome.storage.local.set({ uiTheme: "dark" })');
    await until(() => pageRead('document.getElementById("uiTheme").value === "dark" && document.documentElement.dataset.theme === "dark"'));
    await work('chrome.storage.local.set({ uiTheme: "system" })');
    await until(() => pageRead('document.getElementById("uiTheme").value === "system" && document.documentElement.dataset.theme === "light"'));
    await command("Emulation.setPageScaleFactor", { pageScaleFactor: 1.25 }, session);
    assert.equal(await pageRead("visualViewport.scale"), 1.25);
    await click('[data-nav="translation"]');
    assert.equal((await geometry()).wide, true);
    assert.equal(
      await pageRead(
        '!document.getElementById("section-providers") && document.getElementById("subpageBack").hidden'
      ),
      true
    );
    assert.equal((await geometry()).overflow, 0);
    if (settings2C) {
      await command("Emulation.setPageScaleFactor", { pageScaleFactor: 1 }, session);
      await work(`globalThis.providerTestPaths = [];
        globalThis.fetch = async (url) => {
          const { hostname, pathname } = new URL(url);
          if (hostname === "api.deepseek.com" && pathname === "/models") {
            providerTestPaths.push("deepseek-models");
            return Response.json({ data: [{ id: YTT.Constants.DEEPSEEK_MODEL_ID }] });
          }
          if (hostname === "generativelanguage.googleapis.com" && pathname.startsWith("/v1beta/models/")) {
            if (pathname.endsWith(":generateContent")) {
              providerTestPaths.push("gemini-generation");
              return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ translation: "こんにちは" }) }] }, finishReason: "STOP" }] });
            }
            providerTestPaths.push("gemini-model");
            return Response.json({});
          }
          providerTestPaths.push("unexpected");
          throw Error("Unexpected settings fixture fetch");
        }; true`);
      const opens = () =>
        pageRead('Array.from(document.querySelectorAll(".provider-item"), item => item.open)');
      const status = (id, configured) =>
        pageRead(
          `document.getElementById("${id}").textContent === YTT.UILanguage.text("${configured ? "settings.label.configured" : "subtitle.notConfigured"}")`
        );
      const setInput = (id, value) =>
        pageRead(`(() => {
        const input = document.getElementById("${id}");
        input.value = ${JSON.stringify(value)};
        input.dispatchEvent(new Event("input"));
        return true;
      })()`);
      const renderIcon = () =>
        pageRead(`(() => {
        const icon = document.querySelector('[data-nav="translation"] .nav-icon');
        return {
          mask: getComputedStyle(icon).maskImage,
          width: icon.getBoundingClientRect().width,
          tintMatches: getComputedStyle(icon).backgroundColor === getComputedStyle(icon).color
        };
      })()`);
      assert.deepEqual(await opens(), [true, false, false]);
      assert.equal(
        await pageRead('!!document.querySelector(".language-setting .language-icon")'),
        true
      );
      assert.match((await renderIcon()).mask, /player-translate\.svg/);
      assert.equal((await renderIcon()).width, 18);
      assert.equal((await renderIcon()).tintMatches, true);
      await until(() => status("keyStatus", true));
      await until(() => status("geminiKeyStatus", false));
      const modelKeys = [
        "modelId",
        "commentComposerModelId",
        "liveChatReceiveModelId",
        "targetLanguage"
      ];
      const beforeProviders = await local(modelKeys);
      await click("#deepSeekProvider summary");
      await setInput("apiKey", "fixture-deepseek-replacement");
      await click("#deepSeekProvider summary");
      await click("#deepSeekProvider summary");
      assert.equal(
        await pageRead(
          'document.getElementById("apiKey").value === "fixture-deepseek-replacement"'
        ),
        true
      );
      await click("#saveApiKey");
      await until(async () => (await local("apiKey")).apiKey === "fixture-deepseek-replacement");
      await click("#geminiProvider summary");
      await setInput("geminiKeyInput", "fixture-gemini-token");
      await click("#saveGeminiKey");
      await until(() => status("geminiKeyStatus", true));
      assert.deepEqual(await work("providerTestPaths"), []);
      assert.equal(
        await pageRead(
          '["apiKey", "geminiKeyInput"].every(id => { const input = document.getElementById(id); return input.type === "password" && input.value === ""; })'
        ),
        true
      );
      const providerView = '[data-nav="translation"]';
      await evaluate(
        mirrorSession,
        `document.querySelector('${providerView}').click(); window.dispatchEvent(new Event("focus")); true`
      );
      await until(() =>
        evaluate(
          mirrorSession,
          'document.getElementById("geminiKeyStatus").textContent === YTT.UILanguage.text("settings.label.configured")'
        )
      );
      await click("#testDeepSeekConnection");
      await until(() =>
        pageRead(
          '!document.getElementById("deepseekTestResult").hidden && !document.getElementById("deepseekTestResult").classList.contains("is-error")'
        )
      );
      await click("#testGeminiConnection");
      await until(() =>
        pageRead(
          'document.getElementById("geminiTestResult").textContent === YTT.UILanguage.text("settings.engine.connectedModelAccessible")'
        )
      );
      await click("#testGeminiGeneration");
      await until(() =>
        pageRead(
          'document.getElementById("geminiTestResult").textContent === YTT.UILanguage.text("settings.provider.generationTestPassed")'
        )
      );
      assert.deepEqual(await work("providerTestPaths"), [
        "deepseek-models",
        "gemini-model",
        "gemini-model",
        "gemini-generation"
      ]);
      await click('[data-nav="general"]');
      await size(640);
      await click("#settingsWideLayout");
      await until(() =>
        pageRead('document.getElementById("settingsWideLayout").disabled === false')
      );
      await click(providerView);
      assert.equal((await geometry()).wide, false);
      assert.deepEqual(await opens(), [true, true, true]);
      assert.equal((await geometry()).overflow, 0);
      await size(480);
      assert.equal((await renderIcon()).width, 18);
      assert.equal((await geometry()).overflow, 0);
      await size(1280);
      await command(
        "Emulation.setEmulatedMedia",
        {
          features: [{ name: "prefers-color-scheme", value: "light" }]
        },
        session
      );
      await command("Page.reload", {}, session);
      await until(() =>
        pageRead(
          'document.documentElement.dataset.theme === "light" && document.getElementById("settingsWideLayout")?.disabled === false'
        )
      );
      await click(providerView);
      assert.deepEqual(await opens(), [true, false, false]);
      await until(() => status("keyStatus", true));
      await until(() => status("geminiKeyStatus", true));
      assert.equal((await renderIcon()).tintMatches, true);
      for (const [locale, label] of [
        ["en", "Translation providers"],
        ["ja", "翻訳サービス"],
        ["ko", "번역 서비스 제공업체"],
        ["zh-CN", "翻译服务商"]
      ]) {
        await store({ uiLanguage: locale });
        await until(() =>
          pageRead(
            `document.getElementById("localProvider").parentElement.querySelector("h2").textContent === ${JSON.stringify(label)}`
          )
        );
      }
      await click("#deepSeekProvider summary");
      await click("#geminiProvider summary");
      await click("#deleteApiKey");
      if (settings2D) {
        assert.equal(await pageRead("document.activeElement.id"), "cancelResetSettings");
        await click("#deleteGeminiKey");
        assert.equal(
          await pageRead('document.getElementById("resetSettingsDialogTitle").textContent'),
          "删除 DeepSeek API Key？"
        );
        await command(
          "Input.dispatchKeyEvent",
          { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
          session
        );
        await command(
          "Input.dispatchKeyEvent",
          { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
          session
        );
        await until(() => pageRead('!document.getElementById("resetSettingsDialog").open'));
        assert.equal(await pageRead("document.activeElement.id"), "deleteApiKey");
        assert.equal(await pageRead('document.getElementById("keyStatus").textContent'), "已配置");
        assert.equal(
          await pageRead('document.getElementById("geminiKeyStatus").textContent'),
          "已配置"
        );
        await click("#deleteApiKey");
      }
      await confirmSettingsAction(pageRead, "删除 DeepSeek API Key？");
      assert.equal(await status("geminiKeyStatus", true), true);
      await click("#deleteGeminiKey");
      await confirmSettingsAction(pageRead, "删除 Gemini API Key？");
      await until(() => status("keyStatus", false));
      await until(() => status("geminiKeyStatus", false));
      assert.deepEqual(await local(modelKeys), beforeProviders);
      await click("#openChromeLanguagePacks");
      const internal = await until(async () =>
        (await command("Target.getTargets")).targetInfos.find(
          (target) => target.url === "chrome://on-device-translation-internals/"
        )
      );
      await command("Target.closeTarget", { targetId: internal.targetId });
      await command("Target.activateTarget", { targetId: options });
      assert.equal(await work("providerTestPaths.length"), 4);
      await store({ apiKey: protectedValues.apiKey });
      await click('[data-nav="general"]');
      await click("#settingsWideLayout");
      await until(() =>
        pageRead('document.getElementById("settingsWideLayout").disabled === false')
      );
      console.log(
        "2C settings: inline providers, local entry, credential operations, layouts and localization passed"
      );
    }
    let survivingFont;
    if (settings2D) {
      const selectedFont = "custom-" + "a".repeat(64);
      survivingFont = "custom-" + "b".repeat(64);
      const fontName = "<em>Fixture font</em>";
      await work(`(async () => {
        const store = YTT.SubtitleFontStore;
        const data = new Blob(["Synthetic font storage"]);
        for (const [id, name] of ${JSON.stringify([
          [selectedFont, fontName],
          [survivingFont, "Other fixture font"]
        ])}) {
          await store.install({
            id, name, sha: id.slice(7), filename: "fixture.ttf", format: "ttf", size: data.size
          }, data, []);
        }
        const key = YTT.SubtitleAppearance.key;
        const prior = await chrome.storage.local.get(key);
        await chrome.storage.local.set({
          [key]: { ...prior[key], enabled: true, font: ${JSON.stringify(selectedFont)} }
        });
        await YTT.SubtitleFonts.announce();
      })()`);
      await click('[data-nav="subtitles"]');
      await until(() =>
        pageRead(`!!document.querySelector('input[value="${selectedFont}"]:checked')`)
      );
      if (await pageRead('document.getElementById("appearanceSettings").hidden')) {
        await click("#customAppearance");
      }
      await click("#yttFontManagerToggle");
      const customDelete = `(() => {
        const row = [...document.querySelectorAll(".ytt-font-manager-row")]
          .find(row => row.textContent.includes(${JSON.stringify(fontName)}));
        row?.querySelector('button[aria-label="删除"]')?.click();
        return Boolean(row);
      })()`;
      assert.equal(await pageRead(customDelete), true);
      assert.equal(
        await pageRead('document.getElementById("resetSettingsDialogTitle").textContent'),
        "删除此字体？"
      );
      assert.equal(
        await pageRead(
          'document.getElementById("resetSettingsDescription").querySelector("em") === null'
        ),
        true
      );
      assert.match(
        await pageRead('document.getElementById("resetSettingsDescription").textContent'),
        /<em>Fixture font<\/em>/
      );
      await click("#cancelResetSettings");
      assert.equal(await work(`YTT.SubtitleFontStore.has("${selectedFont}")`), true);
      assert.equal(await pageRead('document.activeElement.getAttribute("aria-label")'), "删除");
      assert.equal(await pageRead(customDelete), true);
      await confirmSettingsAction(pageRead, "删除此字体？");
      assert.equal(await work(`YTT.SubtitleFontStore.has("${selectedFont}")`), false);
      assert.equal(await work(`YTT.SubtitleFontStore.has("${survivingFont}")`), true);
      assert.equal(
        await work(`chrome.storage.local.get(YTT.SubtitleAppearance.key).then(
        stored => stored[YTT.SubtitleAppearance.key].font === YTT.SubtitleAppearance.defaults.font
      )`),
        true
      );
      assert.equal(
        await pageRead(
          'document.activeElement === document.querySelector("#yttFontManagerToggle")'
        ),
        true
      );

      await click('[data-nav="general"]');
      for (const [language, title, width, wide, theme] of [
        ["en", "Restore default settings?", 360, false, "light"],
        ["ja", "既定の設定に戻しますか？", 640, false, "dark"],
        ["ko", "기본 설정을 복원할까요?", 1280, true, "dark"],
        ["zh-CN", "恢复默认设置？", 1920, true, "light"]
      ]) {
        await store({ uiLanguage: language, settingsWideLayout: wide });
        await size(width);
        await command(
          "Emulation.setEmulatedMedia",
          {
            features: [{ name: "prefers-color-scheme", value: theme }]
          },
          session
        );
        await command("Page.reload", {}, session);
        await until(() =>
          pageRead(`document.documentElement.dataset.theme === "${theme}" &&
          document.documentElement.lang === "${language}" &&
          document.getElementById("openResetSettings")?.disabled === false`)
        );
        await click('[data-nav="data"]');
        await click("#openResetSettings");
        assert.equal(
          await pageRead('document.getElementById("resetSettingsDialogTitle").textContent'),
          title
        );
        assert.equal((await geometry()).wide, wide);
        assert.equal(
          await pageRead(`(() => {
          const dialog = document.getElementById("resetSettingsDialog");
          const rect = dialog.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth &&
            rect.top >= 0 && rect.bottom <= innerHeight &&
            Math.abs(rect.left + rect.width / 2 - innerWidth / 2) < 1 &&
            dialog.scrollWidth <= dialog.clientWidth &&
            !document.getElementById("resetSettingsPreserved").hidden;
        })()`),
          true
        );
        await click("#cancelResetSettings");
      }
      console.log(
        "2D settings: safe font target, fallback, focus, four locales and modal layout passed"
      );
    }
    await click('[data-nav="data"]');
    await click("#openDeveloperTools");
    assert.equal((await geometry()).wide, true);
    await click("#subpageBack");
    await click("#openResetSettings");
    await click("#confirmResetSettings");
    await until(async () => (await local("settingsWideLayout")).settingsWideLayout === false);
    await until(() =>
      evaluate(mirrorSession, '!document.getElementById("settingsWideLayout").checked')
    );
    await command("Page.reload", {}, session);
    await until(() =>
      pageRead('document.getElementById("settingsWideLayout")?.disabled === false')
    );
    assert.equal((await geometry()).wide, false);
    assert.deepEqual(await local(["apiKey", "cacheEnabled", "cacheStrategy"]), {
      apiKey: protectedValues.apiKey,
      cacheEnabled: false,
      cacheStrategy: "fifo"
    });
    if (survivingFont) {
      assert.equal(await work(`YTT.SubtitleFontStore.has("${survivingFont}")`), true);
    }
    await command("Target.closeTarget", { targetId: options });
    await command("Target.closeTarget", { targetId: mirror });
    console.log(
      "2B settings: language, four viewport sizes, themes, scale, layouts, sync and reset passed"
    );
  }
  const settings2A = settings2B || process.argv.includes("--settings-2a-only");
  if (settings2A || process.argv.includes("--cache-management-settings-only")) {
    const work = (source) => evaluate(worker, source);
    await work(`chrome.storage.local.set({
      uiLanguage: "zh-CN", advancedMode: false, developerMode: false, cacheEnabled: false, cacheTitles: true,
      cacheComments: false, cacheSubtitles: true, cacheCapacityMB: 200, cacheStrategy: "fifo"
    })`);
    const { targetId: options } = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html"
    });
    const settings = await attach(options);
    const readSettings = (source) => evaluate(settings, source);
    await until(() => readSettings('!document.getElementById("cacheEnabled")?.disabled'));
    await readSettings(`(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      const after = window.setTimeout.bind(window);
      const every = window.setInterval.bind(window);
      const stop = window.clearInterval.bind(window);
      const code = YTT.Messages;
      const stats = { fileCount: 2, bindingCount: 3, translationCount: 4, fileBytes: 1048576, translationBytes: 2097152 };
      const f = globalThis.cacheFixture = { status: 0, stats: 0, clears: 0, deletes: 0, timers: new Map(), hidden: false };
      Object.defineProperty(document, "hidden", { get: () => f.hidden });
      f.visibility = (value) => { f.hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
      window.setTimeout = (cb, ms, ...args) => after(cb, ms === 10000 ? 80 : ms, ...args);
      window.setInterval = (cb, ms, ...args) => {
        if (ms !== 5000) return every(cb, ms, ...args);
        const id = -1 - f.timers.size;
        f.timers.set(id, cb);
        return id;
      };
      window.clearInterval = (id) => { if (!f.timers.delete(id)) stop(id); };
      f.tick = () => f.timers.forEach(cb => cb());
      chrome.runtime.sendMessage = (message) => {
        if (message.type === code.TRANSLATION_CACHE_USAGE) {
          f.status++;
          f.stats++;
          const usage = {
            ok: true, coherent: true, ordinaryBytes: 1048576, externalBytes: stats.translationBytes,
            legacyPending: false, maxBytes: 200 * 1048576, files: stats
          };
          if (f.hold) return new Promise(resolve => { f.release = () => resolve({ ...usage, ordinaryBytes: 99 * 1048576 }); });
          return Promise.resolve(usage);
        }
        if (message.type === code.TRANSLATION_CACHE_CLEAR) {
          f.ordinaryClears = (f.ordinaryClears ?? 0) + 1;
          return Promise.resolve({ ok: true, bytes: 0 });
        }
        if (message.type === code.EXTERNAL_SUBTITLE_CLEAR_CACHE || message.type === code.EXTERNAL_SUBTITLE_DELETE_ALL) {
          if (message.type === code.EXTERNAL_SUBTITLE_CLEAR_CACHE) f.clears++;
          else f.deletes++;
          if (f.mode === "reject") return Promise.reject(new Error("private fixture error"));
          if (f.mode === "never") return new Promise(() => {});
          if (f.mode === "empty") return Promise.resolve(undefined);
          if (f.mode === "fail") return Promise.resolve({ ok: false, stats: {} });
          if (message.type === code.EXTERNAL_SUBTITLE_DELETE_ALL) Object.assign(stats, { fileCount: 0, bindingCount: 0, fileBytes: 0 });
          Object.assign(stats, { translationCount: 0, translationBytes: 0 });
          return Promise.resolve({ ok: true, stats });
        }
        return send(message);
      };
      return true;
    })()`);
    const f = "cacheFixture";
    const field = (id) => `document.getElementById("${id}")`;
    const view = (id) => readSettings(`document.querySelector('[data-nav="${id}"]').click(); true`);
    const click = (id) => readSettings(`${field(id)}.click(); true`);
    const contents = (id) => readSettings(`${field(id)}.textContent`);
    const counts = () => readSettings(`[${f}.status, ${f}.stats, ${f}.timers.size]`);
    const childIds = ["cacheCapacityMB", "cacheTitles", "cacheComments", "cacheSubtitles"];
    const childrenDisabled = (disabled) =>
      readSettings(`[...${JSON.stringify(childIds)}.map(id => document.getElementById(id)),
        ...document.querySelectorAll('input[name="cacheStrategy"]')].every(node => node.disabled === ${disabled})`);
    assert.deepEqual(await counts(), [0, 0, 0]);
    await view("data");
    await until(async () => (await contents("cacheUsage")).includes("3.00 / 200"));
    assert.deepEqual(await counts(), [1, 1, 1]);
    assert.equal(await childrenDisabled(true), true);
    assert.equal(await contents("cacheTypes"), "无");
    assert.match(await contents("externalFilesUsage"), /2 个文件，3 个视频关联/);
    assert.match(await contents("externalCacheUsage"), /2.00 MB/);
    for (const id of [
      "clearTranslationCache",
      "clearExternalTranslationCache",
      "deleteAllExternalSubtitles"
    ]) {
      assert.equal(await readSettings(`${field(id)}.disabled`), false);
    }
    assert.equal(await readSettings(`${field("cacheTitles")}.getClientRects().length > 0`), true);
    const diagnosticTabId = 123456;
    await work(`serviceLog(${diagnosticTabId}, {}, "info", "fixture", "existing diagnostic")`);
    await readSettings(
      `chrome.tabs.query = async () => [{ id: ${diagnosticTabId}, title: "Fixture" }]; true`
    );
    await click("openDeveloperTools");
    assert.equal((await counts())[2], 0);
    assert.equal(
      await readSettings(
        `document.querySelector('[data-nav="data"]').getAttribute("aria-current") === "page"`
      ),
      true
    );
    await until(async () =>
      (await contents("diagnosticLogsOutput")).includes("existing diagnostic")
    );
    assert.equal(await work(`getLogs(${diagnosticTabId}).then(({ logs }) => logs.length)`), 1);
    assert.deepEqual(await work('chrome.storage.local.get(["advancedMode", "developerMode"])'), {
      advancedMode: false,
      developerMode: false
    });
    await click("clearDiagnosticLogs");
    await until(() => work(`getLogs(${diagnosticTabId}).then(({ logs }) => logs.length === 0)`));
    await click("subpageBack");
    await until(() => readSettings('!document.getElementById("section-data").hidden'));
    assert.equal((await counts())[2], 1);
    await work("chrome.storage.local.set({advancedMode: true, developerMode: true})");
    assert.equal(await readSettings(`${field("cacheTitles")}.getClientRects().length > 0`), true);
    await work("chrome.storage.local.set({cacheEnabled: true})");
    await until(() => childrenDisabled(false));
    assert.match(await contents("cacheTypes"), /频道名称.*视频字幕.*视频简介.*社区帖子/);
    assert.equal(await readSettings(`${field("cacheComments")}.checked`), false);
    assert.equal(await readSettings(`document.querySelector('input[value="fifo"]').checked`), true);
    await click("cacheComments");
    await readSettings(`document.querySelector('input[value="lru"]').click(); true`);
    await until(() =>
      work(
        'chrome.storage.local.get(["cacheComments", "cacheStrategy"]).then(s => s.cacheComments === true && s.cacheStrategy === "lru")'
      )
    );
    await work("chrome.storage.local.set({cacheEnabled: false})");
    await until(() => childrenDisabled(true));
    await readSettings(`${f}.visibility(true); true`);
    const hidden = (await counts()).slice(0, 2);
    await readSettings(`${f}.tick(); true`);
    assert.deepEqual(await counts(), [...hidden, 0]);
    await readSettings(`${f}.visibility(false); true`);
    await until(async () => (await counts())[0] === hidden[0] + 1);
    assert.equal((await counts())[2], 1);

    await readSettings(`${f}.hold = true; ${f}.tick(); true`);
    await until(() => readSettings(`typeof ${f}.release === "function"`));
    const pending = await counts();
    await readSettings(`${f}.tick(); ${f}.tick(); true`);
    assert.deepEqual(await counts(), pending);
    await view("general");
    assert.equal((await counts())[2], 0);
    await view("data");
    assert.deepEqual(await counts(), pending);
    await readSettings(`${f}.hold = false; ${f}.release(); true`);
    await until(async () => (await counts())[0] === pending[0] + 1);
    assert.match(await contents("cacheUsage"), /3.00 \/ 200/);

    if (settings2D) {
      for (const [id, title, description] of [
        ["clearTranslationCache", "清空普通译文？", "外部字幕译文缓存保留"],
        [
          "clearExternalTranslationCache",
          "清空外部字幕译文缓存？",
          "原始字幕文件、视频关联和时间轴校准"
        ],
        ["deleteAllExternalSubtitles", "删除全部外部字幕？", "永久删除"]
      ]) {
        await click(id);
        assert.equal(await contents("resetSettingsDialogTitle"), title);
        assert.match(await contents("resetSettingsDescription"), new RegExp(description));
        assert.equal(await readSettings("document.activeElement.id"), "cancelResetSettings");
        await click("cancelResetSettings");
        assert.equal(await readSettings("document.activeElement.id"), id);
      }
      assert.deepEqual(
        await readSettings(`[${f}.ordinaryClears ?? 0, ${f}.clears, ${f}.deletes]`),
        [0, 0, 0]
      );
    }
    for (const [mode, button, feedback, message] of [
      ["fail", "clearExternalTranslationCache", "clearExternalFeedback", "清除外部字幕译文失败。"],
      ["reject", "deleteAllExternalSubtitles", "deleteExternalFeedback", "删除外部字幕文件失败。"],
      ["empty", "deleteAllExternalSubtitles", "deleteExternalFeedback", "删除外部字幕文件失败。"],
      [
        "never",
        "clearExternalTranslationCache",
        "clearExternalFeedback",
        "清理超时，无法确认实际结果。"
      ]
    ]) {
      await readSettings(`${f}.mode = "${mode}"; true`);
      await readSettings(
        `(() => {
          const trigger = ${field(button)};
          trigger.click();
          trigger.dispatchEvent(new MouseEvent("click"));
          const confirm = document.getElementById("confirmResetSettings");
          confirm.click();
          confirm.dispatchEvent(new MouseEvent("click"));
          return true;
        })()`
      );
      await until(async () => (await contents(feedback)) === message);
      assert.equal(await readSettings(`${field(button)}.disabled`), false);
      assert.match(await contents("externalCacheUsage"), /2.00 MB/);
    }
    assert.deepEqual(await readSettings(`[${f}.clears, ${f}.deletes]`), [2, 2]);
    await readSettings(`${f}.mode = "ok"; true`);
    await click("clearExternalTranslationCache");
    await confirmSettingsAction(readSettings, "清空外部字幕译文缓存？");
    await until(async () => (await contents("clearExternalFeedback")) === "已清除外部字幕译文。");
    assert.match(await contents("externalFilesUsage"), /2 个文件/);
    assert.match(await contents("externalCacheUsage"), /0.00 MB/);
    await click("deleteAllExternalSubtitles");
    await confirmSettingsAction(readSettings, "删除全部外部字幕？");
    await until(
      async () => (await contents("deleteExternalFeedback")) === "已删除所有外部字幕文件。"
    );
    assert.match(await contents("externalFilesUsage"), /0 个文件/);
    await click("clearTranslationCache");
    await confirmSettingsAction(readSettings, "清空普通译文？");
    assert.equal(await readSettings(`${f}.ordinaryClears`), 1);
    await until(() => readSettings(`!${field("clearTranslationCache")}.disabled`));
    await readSettings(
      'dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })); true'
    );
    assert.equal((await counts())[2], 0);
    await readSettings(
      'dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); true'
    );
    assert.equal((await counts())[2], 1);
    console.log(
      "Cache settings classification, controls, cleanup results and visible polling passed"
    );
    if (!settings2A) {
      return;
    }
    await command("Target.closeTarget", { targetId: options });
  }
  if (settings2A || process.argv.includes("--composer-prompt-settings-only")) {
    const workerRead = (source) => evaluate(worker, source);
    const store = (values) => workerRead(`chrome.storage.local.set(${JSON.stringify(values)})`);
    await workerRead(`globalThis.modelFixtureRequests = 0;
      globalThis.fetch = async () => {
        modelFixtureRequests++;
        throw new Error("Unexpected network request");
      };
      true`);
    await store({
      modelId: "chrome-local-translator",
      commentComposerModelId: "follow-global",
      composerCustomPrompt: "原有指令"
    });
    const { targetId: settingsTarget } = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html"
    });
    const settingsTab = await attach(settingsTarget);
    const readSettings = (source) => evaluate(settingsTab, source);
    await until(() => readSettings('document.getElementById("modelId")?.disabled === false'));
    await readSettings(`document.querySelector('[data-nav="content"]').click(); true`);
    if (settings2A) {
      const preserved = {
        liveChatAutoTranslateIntervalMs: 500,
        titleBatchSize: 30,
        commentBatchSize: 50,
        postBatchSize: 20
      };
      const visibleField = (id) =>
        readSettings(`document.getElementById("${id}").getClientRects().length > 0`);
      const selectView = (id) =>
        readSettings(`document.querySelector('[data-nav="${id}"]').click(); true`);
      for (const enabled of [false, true]) {
        const historical = { advancedMode: enabled, developerMode: enabled, ...preserved };
        await store(historical);
        await selectView("general");
        assert.equal(
          await readSettings('!document.querySelector("#advancedMode, #developerMode")'),
          true
        );
        await selectView("translation");
        assert.equal(await visibleField("commentComposerModelId"), true);
        assert.equal(await visibleField("liveChatReceiveModelId"), true);
        await selectView("content");
        for (const [id, value] of Object.entries(preserved)) {
          assert.equal(await visibleField(id), true, id);
          await until(() => readSettings(`document.getElementById("${id}").value === "${value}"`));
        }
        assert.deepEqual(
          await workerRead(`chrome.storage.local.get(${JSON.stringify(Object.keys(historical))})`),
          historical
        );
      }
      await selectView("translation");
      for (const id of ["commentComposerModelId", "liveChatReceiveModelId"]) {
        await readSettings(`(() => {
          const select = document.getElementById("${id}");
          select.value = "deepseek-flash";
          select.dispatchEvent(new Event("change"));
          return true;
        })()`);
        await until(() =>
          workerRead(`chrome.storage.local.get("${id}").then(s => s["${id}"] === "deepseek-flash")`)
        );
      }
      await store({ commentComposerModelId: "follow-global" });
      await selectView("content");
    }
    const snapshot = () =>
      readSettings(`(() => {
        const input = document.getElementById("composerCustomPrompt");
        const hint = document.getElementById("composerCustomPromptLocalHint");
        return { value: input.value, disabled: input.disabled, hint: hint.hidden ? "" : hint.textContent };
      })()`);
    const expectPrompt = async (disabled, hint = "") => {
      await until(async () => {
        const state = await snapshot();
        return state.disabled === disabled && state.hint === hint;
      });
      assert.equal((await snapshot()).value, "原有指令");
    };
    const localHint = "当前使用 Chrome 本地翻译，不支持自定义指令。";
    await expectPrompt(true, localHint);
    await store({ commentComposerModelId: "deepseek-flash" });
    await expectPrompt(false);
    await store({ modelId: "deepseek-flash", commentComposerModelId: "chrome-local-translator" });
    await expectPrompt(true, localHint);
    await store({ commentComposerModelId: "follow-global" });
    await expectPrompt(false);
    await readSettings(`(() => {
      const model = document.getElementById("modelId");
      model.value = "chrome-local-translator";
      model.dispatchEvent(new Event("change"));
      return true;
    })()`);
    await expectPrompt(true, localHint);
    await store({ uiLanguage: "en" });
    await expectPrompt(
      true,
      "Chrome local translation is active and does not support custom instructions."
    );
    console.log(
      "Composer prompt settings: effective engine, locale and preserved instructions passed"
    );

    await store({
      apiKey: "model-compat-fixture",
      geminiApiKey: "model-compat-gemini-fixture",
      cacheEnabled: false,
      liveChatReceiveModelId: "follow-global"
    });
    const models = () =>
      readSettings(`(() => {
        const model = document.getElementById("modelId");
        return {
          global: model.value,
          label: model.selectedOptions[0]?.textContent,
          reserved: model.selectedOptions[0]?.disabled,
          composer: document.getElementById("commentComposerModelId").value,
          live: document.getElementById("liveChatReceiveModelId").value,
          unavailable: !document.getElementById("modelStatus").hidden
        };
      })()`);
    const engines = () =>
      workerRead(`Promise.all([
        getSettings().then(({ modelId }) => modelId),
        getCommentComposerLanguage().then(({ engine }) => engine),
        YTT.BackgroundSettings.getLiveChatSettings().then(({ engine }) => engine)
      ])`);
    for (const [id, label] of [
      ["openai", "OpenAI"],
      ["gemini", "Google Gemini"],
      ["claude", "Claude"]
    ]) {
      await store({ modelId: id });
      await until(async () => (await models()).global === id);
      assert.deepEqual(await models(), {
        global: id,
        label: label + " (Unavailable)",
        reserved: true,
        composer: "follow-global",
        live: "follow-global",
        unavailable: true
      });
      assert.equal(
        await readSettings('document.getElementById("modelStatus").textContent'),
        "The saved model is unavailable. Choose an available translation model."
      );
      assert.deepEqual(await engines(), [id, id, id]);
      await expectPrompt(true);
    }
    for (const id of ["unknown", null, ["gemini"]]) {
      await store({
        modelId: id,
        commentComposerModelId: "openai",
        liveChatReceiveModelId: "claude"
      });
      await until(async () => {
        const state = await models();
        return (
          state.global === "chrome-local-translator" &&
          state.composer === state.global &&
          state.live === state.global
        );
      });
      assert.deepEqual(await engines(), Array(3).fill("chrome-local-translator"));
      assert.equal((await models()).unavailable, false);
      assert.deepEqual(
        await workerRead('chrome.storage.local.get("modelId").then(s => s.modelId)'),
        id
      );
    }
    const gemini = "gemini-3.5-flash-lite";
    await store({
      modelId: gemini,
      commentComposerModelId: "follow-global",
      liveChatReceiveModelId: "deepseek-flash"
    });
    await until(async () => (await models()).global === gemini);
    assert.deepEqual(await engines(), [gemini, gemini, "deepseek-flash"]);
    await expectPrompt(false);
    assert.equal(await readSettings('document.getElementById("cacheCapacityMB").disabled'), true);
    assert.deepEqual(
      await workerRead('chrome.storage.local.get(["apiKey", "geminiApiKey", "cacheEnabled"])'),
      {
        apiKey: "model-compat-fixture",
        geminiApiKey: "model-compat-gemini-fixture",
        cacheEnabled: false
      }
    );
    assert.equal(await workerRead("modelFixtureRequests"), 0);
    await store({ modelId: "chrome-local-translator", cacheEnabled: true });
    await expectPrompt(
      true,
      "Chrome local translation is active and does not support custom instructions."
    );
    console.log(
      "Historical model settings: display, runtime agreement, inheritance and zero requests passed"
    );

    const input = 'document.getElementById("composerCustomPrompt")';
    const draft = (value) =>
      `(() => {
        const input = ${input};
        input.focus();
        input.value = ${JSON.stringify(value)};
        input.dispatchEvent(new InputEvent("input", { bubbles: true }));
        return true;
      })()`;
    const readStoredPrompt = () =>
      workerRead(
        'chrome.storage.local.get("composerCustomPrompt").then(s => s.composerCustomPrompt)'
      );
    const expectStoredPrompt = (value) => until(async () => (await readStoredPrompt()) === value);
    const holdSettingsLock = async () => {
      await workerRead(`globalThis.releasePromptWrite = null;
        YTT.SettingsWrites.run(() => new Promise(resolve => { releasePromptWrite = resolve; }));
        true`);
      await until(() => workerRead('typeof releasePromptWrite === "function"'));
    };
    const releaseSettingsLock = () => workerRead("releasePromptWrite(); true");
    const settledSettingsWrites = () => workerRead("YTT.SettingsWrites.run(() => true)");

    await store({ commentComposerModelId: "deepseek-flash" });
    await expectPrompt(false);
    await readSettings(`globalThis.fixturePromptWrites = [];
      const setPromptSettings = chrome.storage.local.set.bind(chrome.storage.local);
      chrome.storage.local.set = (values) => {
        if (Object.hasOwn(values, "composerCustomPrompt")) {
          fixturePromptWrites.push(values.composerCustomPrompt);
        }
        return setPromptSettings(values);
      };
      true`);

    await holdSettingsLock();
    await readSettings(draft("旧的未写入内容"));
    await readSettings(draft("  最新自动保存  "));
    await readSettings(`document.querySelector('[data-nav="general"]').click(); true`);
    assert.equal(await readStoredPrompt(), "原有指令");
    await releaseSettingsLock();
    await expectStoredPrompt("最新自动保存");
    await readSettings(`document.querySelector('[data-nav="content"]').click(); true`);
    await readSettings(draft(" 最新自动保存 "));
    await readSettings(`${input}.blur(); true`);
    await settledSettingsWrites();
    assert.deepEqual(await readSettings("fixturePromptWrites"), ["最新自动保存"]);
    assert.equal((await snapshot()).value, "最新自动保存");

    let previousPrompt = "最新自动保存";
    for (const [composing, committed] of [
      ["zhiling", "中文指令"],
      ["にほん", "日本語"],
      ["ㅎㅏㄴ", "한국어"]
    ]) {
      await readSettings(`${input}.focus(); ${input}.select(); true`);
      await command(
        "Input.imeSetComposition",
        { text: composing, selectionStart: composing.length, selectionEnd: composing.length },
        settingsTab
      );
      await settledSettingsWrites();
      assert.equal(await readStoredPrompt(), previousPrompt);
      assert.equal((await snapshot()).value, composing);
      await command("Input.insertText", { text: committed }, settingsTab);
      await expectStoredPrompt(committed);
      previousPrompt = committed;
    }

    await readSettings(draft(""));
    await readSettings(`${input}.blur(); true`);
    await expectStoredPrompt("");
    await readSettings(draft("刷新前的最后输入"));
    await command("Page.reload", {}, settingsTab);
    await until(() => readSettings('document.getElementById("modelId")?.disabled === false'));
    await expectStoredPrompt("刷新前的最后输入");
    assert.equal((await snapshot()).value, "刷新前的最后输入");

    await holdSettingsLock();
    await readSettings(`globalThis.fixtureResetReply = null;
      chrome.runtime.sendMessage({type: YTT.Messages.RESET_DEFAULT_SETTINGS}).then(reply => {
        fixtureResetReply = reply;
      });
      true`);
    await until(() =>
      workerRead(
        'navigator.locks.query().then(({ pending }) => pending.some(lock => lock.name === "ytt-settings-write"))'
      )
    );
    await readSettings(`document.querySelector('[data-nav="content"]').click(); true`);
    await readSettings(draft("等待中的旧设置"));
    await releaseSettingsLock();
    await until(() => readSettings("fixtureResetReply?.ok === true"));
    await settledSettingsWrites();
    assert.equal(await readStoredPrompt(), "");
    await until(async () => (await snapshot()).value === "");

    await store({ commentComposerModelId: "deepseek-flash" });
    await until(async () => (await snapshot()).disabled === false);
    await holdSettingsLock();
    await readSettings(draft("切换设置分区前的最后输入"));
    await readSettings(`document.querySelector('[data-nav="general"]').click(); true`);
    assert.equal(await readSettings("location.pathname"), "/src/settings/settings.html");
    await releaseSettingsLock();
    await expectStoredPrompt("切换设置分区前的最后输入");
    if (settings2A) {
      assert.equal(await workerRead("modelFixtureRequests"), 0);
    }
    console.log(
      "Composer prompt settings: rapid navigation, deduplication, IME, clear, reload and reset passed"
    );
    return;
  }
  if (process.argv.includes("--reset-settings-only") || process.argv.includes("--settings-2e-only")) {
    await testResetSettings({
      entryOnly: process.argv.includes("--settings-2e-only"),
      origin,
      youtube,
      watch,
      page,
      worker,
      command,
      attach,
      evaluate,
      until,
      extensionWorld,
      playerPanelWorld,
      restartWorker
    });
    return;
  }
  if (process.argv.includes("--subtitle-phase4-only")) {
    const write = (values) => evaluate(worker, `chrome.storage.local.set(${JSON.stringify(values)})`);
    await write({
      uiLanguage: "zh-CN",
      enabled: false,
      targetLanguage: "fr",
      subtitleAppearance: { enabled: true, font: "serif", color: "yellow", size: 31, weight: 700,
        outline: "thick", box: "dark", shadow: false }
    });
    await evaluate(worker, `globalThis.subtitlePreviewNetworkRequests = 0;
      globalThis.fetch = async () => {
        subtitlePreviewNetworkRequests++;
        throw new Error("Unexpected network request");
      }; true`);
    const { targetId: options } = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html"
    });
    const settings = await attach(options);
    const preview = (expression) => evaluate(settings, expression);
    const sample = 'document.querySelector("#yttLivePreview > span")';
    const region = 'document.getElementById("yttLivePreview")';
    const toggle = 'document.getElementById("yttLivePreviewToggle")';
    try {
      await until(() => preview(`${toggle}?.disabled === false`));
      await preview(`document.querySelector('[data-nav="subtitles"]').click(); true`);
      assert.deepEqual(await preview(`[${toggle}.checked, ${region}.offsetHeight]`), [false, 0]);
      await preview(`globalThis.previewWrites = 0;
        const send = chrome.runtime.sendMessage.bind(chrome.runtime);
        chrome.runtime.sendMessage = (message) => {
          if (message.type !== YTT.Messages.UPDATE_SUBTITLE_APPEARANCE) return send(message);
          previewWrites++;
          if (message.patch.size === 38) {
            return new Promise(resolve => globalThis.finishPreviewWrite = () => resolve(send(message)));
          }
          return send(message);
        };
        ${toggle}.click(); true`);
      assert.equal(await preview("previewWrites"), 0);
      assert.deepEqual(
        await preview(`[ ${sample}.textContent, ${sample}.style.fontSize, ${sample}.style.fontWeight,
          ${sample}.style.color, ${sample}.style.backgroundColor, ${sample}.style.fontFamily.includes("Georgia"),
          ${sample}.style.textShadow.includes("rgb(0, 0, 0)") ]`),
        ["这是字幕外观预览。", "31px", "700", "rgb(255, 214, 90)", "rgba(0, 0, 0, 0.67)", true, true]
      );
      await preview(`const slider = document.getElementById("captionSize");
        slider.value = "38";
        slider.dispatchEvent(new Event("input", { bubbles: true })); true`);
      assert.equal(await preview(`${sample}.style.fontSize`), "38px");
      assert.equal(await evaluate(worker, 'chrome.storage.local.get("subtitleAppearance").then(s => s.subtitleAppearance.size)'), 31);
      await preview("finishPreviewWrite()");
      await write({ subtitleAppearance: { enabled: true, color: "blue", size: 38, shadow: true } });
      await until(() => preview(`${sample}.style.color === "rgb(130, 213, 255)"`));
      for (const [width, wide, language, scheme] of [
        [500, false, "en", "dark"],
        [800, false, "ja", "light"],
        [1280, true, "ko", "dark"],
        [1280, true, "zh-CN", "light"]
      ]) {
        await command("Emulation.setDeviceMetricsOverride", { width, height: 760, deviceScaleFactor: 1, mobile: false }, settings);
        await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] }, settings);
        await write({ uiLanguage: language, settingsWideLayout: wide });
        await until(() => preview(`${sample}.lang === "${language}" && document.documentElement.dataset.theme === "${scheme}"`));
        assert.equal(await preview(`${sample}.textContent === YTT.UILanguage.text("这是字幕外观预览。")`), true);
        assert.equal(await preview(`(() => {
          const region = ${region};
          const sample = ${sample};
          sample.textContent = "Preview of subtitle appearance. ".repeat(12);
          const { left, right, top, bottom } = region.getBoundingClientRect();
          return sample.getClientRects().length > 1 &&
            [...sample.getClientRects()].every(rect => rect.left >= left && rect.right <= right + 1 &&
              rect.top >= top && rect.bottom <= bottom);
        })()`), true);
      }
      await preview('document.getElementById("resetAppearance").click(); true');
      await until(() => preview(`${sample}.style.fontSize === "26px"`));
      await preview(`${toggle}.click(); true`);
      assert.deepEqual(await preview(`[${region}.offsetHeight, previewWrites]`), [0, 2]);
      assert.deepEqual(await evaluate(worker, 'chrome.storage.local.get(["enabled", "targetLanguage"])'), {
        enabled: false, targetLanguage: "fr"
      });
      assert.equal(await evaluate(worker, "subtitlePreviewNetworkRequests"), 0);
      await command("Page.reload", {}, settings);
      await until(() => preview(`${toggle}?.disabled === false`));
      assert.equal(await preview(`${toggle}.checked`), false);
      console.log("Live subtitle preview: zero toggle writes, immediate styling, sync, resets, themes and layout passed");
    } finally {
      await command("Target.closeTarget", { targetId: options });
    }
    await testPhase4FontManagement({
      origin,
      youtube,
      watch,
      page,
      worker,
      command,
      attach,
      evaluate,
      until,
      playerPanelWorld
    });
    return;
  }
  if (process.argv.includes("--shared-subtitle-settings-only")) {
    await evaluate(worker, 'chrome.storage.local.set({ uiLanguage: "zh-CN" })');
    await command("Page.navigate", { url: youtube + watch }, page);
    await until(() => read('!!document.getElementById("primary")'));
    await checkPlayerMenuFrames(page, origin, (expression) => evaluate(worker, expression));
    await read(`if (document.getElementById("ytt-settings-panel-host")?.inert) {
      document.getElementById("ytt-player-button").click();
    } true`);
    await until(() => read(playerPanelVisible));
    const readPanel = await playerPanelWorld(page, origin);
    await readPanel('document.getElementById("openPositionPage").click(); true');
    const mountTarget = await command("Target.createTarget", { url: "about:blank" });
    const mountPage = await attach(mountTarget.targetId);
    const readSettings = (expression) => evaluate(mountPage, expression);
    try {
      await command("Page.navigate", { url: origin + "/src/settings/settings.html" }, mountPage);
      await until(() => readSettings('document.getElementById("captionSize")?.disabled === false'));
      await readSettings(`document.querySelector('[data-nav="subtitles"]').click(); true`);
      const update = (id, value) => `(() => {
        const input = document.getElementById("${id}");
        input.value = "${value}";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`;
      await readSettings(update("positionX", 62));
      await until(() => readPanel('document.getElementById("positionX").value === "62"'));
      await readPanel(update("positionY", 77));
      await until(() => readSettings('document.getElementById("positionY").value === "77"'));
      await readSettings('document.getElementById("resetPosition").click(); true');
      await until(() => readPanel('document.getElementById("positionX").value === "50" && document.getElementById("positionY").value === "93"'));
      const mountResult = await readSettings(`(() => {
        const root = document.getElementById("subtitleMount");
        const mount = () => YTT.initializeSubtitlePanel({ root, settingsPage: true });
        const captions = document.getElementById("captionSize");
        const snapshot = {
          groups: [...root.querySelectorAll(".section-group")].map(group => group.querySelector("h2").textContent),
          playerControls: root.querySelectorAll("#openSourcePage, #exportOriginal, #keyHint").length
        };
        const original = mount();
        snapshot.same = original === mount();
        original.destroy();
        const get = chrome.storage.local.get.bind(chrome.storage.local);
        chrome.storage.local.get = () => new Promise(resolve => window.releaseOldSubtitleRead = resolve);
        const stale = mount();
        stale.destroy();
        chrome.storage.local.get = get;
        window.remountedSubtitlePanel = mount();
        snapshot.newInstance = window.remountedSubtitlePanel !== stale && captions.disabled;
        return snapshot;
      })()`);
      assert.deepEqual(mountResult, {
        groups: ["基本设置", "字幕位置", "字幕外观"],
        playerControls: 0,
        same: true,
        newInstance: true
      });
      await until(() => readSettings('document.getElementById("captionSize")?.disabled === false'));
      const result = await readSettings(`(async () => {
        document.querySelector('[data-nav="subtitles"]').click();
        const root = document.getElementById("subtitleMount");
        const size = root.querySelector("#captionSize");
        const tokenLabel = root.querySelector("label:has(#tokenSaving)").innerText.trim();
        const before = size.value;
        window.releaseOldSubtitleRead({ subtitleAppearance: { enabled: true, size: 38 } });
        await Promise.resolve();
        const ignoredOldRead = size.value === before;
        const send = chrome.runtime.sendMessage.bind(chrome.runtime);
        const writes = [];
        chrome.runtime.sendMessage = (message) => {
          if (message.type === YTT.Messages.UPDATE_SUBTITLE_APPEARANCE) {
            writes.push(message.patch);
          }
          return send(message);
        };
        document.getElementById("positionX").value = "51";
        document.getElementById("positionX").dispatchEvent(new Event("input", { bubbles: true }));
        window.remountedSubtitlePanel.destroy();
        size.dispatchEvent(new Event("input", { bubbles: true }));
        chrome.runtime.sendMessage = send;
        return { tokenLabel, ignoredOldRead, writes };
      })()`);
      assert.deepEqual(result, {
        tokenLabel: "智能分段省流",
        ignoredOldRead: true,
        writes: [{ positionX: 51 }]
      });
      for (const locale of ["en", "ja", "ko", "zh-CN"]) {
        await evaluate(
          worker,
          `chrome.storage.local.set({ uiLanguage: ${JSON.stringify(locale)} })`
        );
        await until(() =>
          readPanel(
            `document.documentElement.lang === ${JSON.stringify(locale)} && document.title === YTT.UILanguage.text("panel.pageTitle")`
          )
        );
        await until(() =>
          readSettings(
            `document.documentElement.lang === ${JSON.stringify(locale)} && document.title === YTT.UILanguage.text("settings.pageTitle")`
          )
        );
        assert.equal(
          await readPanel(`(() => {
            const hint = document.getElementById("keyHint");
            const btn = document.getElementById("openSettings");
            const text = [...hint.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("");
            return text === YTT.UILanguage.text("panel.apiKeyIsMissing") &&
              btn.parentElement === hint &&
              btn.textContent === YTT.UILanguage.text("panel.openExtensionSettings") &&
              YTT.Utils.localTranslationError("LOCAL_TRANSLATION_BUSY") === YTT.UILanguage.text("localTranslation.error.busy") &&
              YTT.Utils.languageLabel("und") === YTT.UILanguage.text("common.value.unknownLanguage") &&
              YTT.Utils.languageLabel("id") === "Bahasa Indonesia" &&
              YTT.Utils.languageLabel("pt-BR") === "Português (Brasil)";
          })()`),
          true,
          `panel i18n ${locale}`
        );
      }
      console.log("Shared subtitle groups, remount, pending write and stale-read isolation verified");
    } finally {
      await command("Target.closeTarget", { targetId: mountTarget.targetId });
    }
    return;
  }
  if (process.argv.includes("--subtitle-fonts-only")) {
    await testSubtitleFonts({
      origin, youtube, watch, page, command, attach, evaluate, until, extensionWorld,
      playerPanelWorld, restartWorker
    });
    return;
  }
  if (process.argv.includes("--miniplayer-subtitle-layout-only")) {
    await command("Page.navigate", { url: youtube + watch }, page);
    await testMiniplayerSubtitleLayout({
      readContent: await extensionWorld(page),
      command: (method, params) => command(method, params, page),
      until
    });
    return;
  }
  if (process.argv.includes("--miniplayer-subtitle-only")) {
    await command("Page.navigate", { url: youtube + watch }, page);
    await testMiniplayerSubtitles({
      read,
      readContent: await extensionWorld(page),
      readWorker: (expression) => evaluate(worker, expression),
      until,
      videoId: currentId,
      nextVideoId: "fixture0069"
    });
    return;
  }
  if (process.argv.includes("--debug-context-only")) {
    await testDebugContext({
      command,
      evaluate,
      until,
      attach,
      page,
      targetId,
      origin,
      worker,
      youtube,
      watch,
      playerPanelWorld,
      contexts: () => executionContexts.get(page) || [],
      inspectDevTools: process.argv.includes("--inspect-debug-context")
    });
    return;
  }
  if (process.argv.includes("--live-cloud-restart")) {
    let phaseWorker = worker;
    await command("Target.activateTarget", { targetId });
    await testLiveChatWorkerRecovery({
      page,
      read,
      readContent: () => extensionWorld(page),
      readWorker: (expr) => evaluate(phaseWorker, expr),
      command,
      until,
      youtube,
      videoId: currentId,
      stopWorker: async () => {
        await command("ServiceWorker.enable", {}, page);
        await command("ServiceWorker.stopAllWorkers", {}, page);
      },
      attachCurrentWorker: async () => {
        phaseWorker = await attachWorker();
      },
      restartBrowser: async () => {
        phaseWorker = await restartWorker();
      },
      detachWorker: () => command("Target.detachFromTarget", { sessionId: phaseWorker }),
      hasWorker: async () =>
        (await command("Target.getTargets")).targetInfos.some(
          (target) => target.type === "service_worker" && target.url.startsWith(origin)
        )
    });
    return;
  }
  if (
    process.argv.includes("--live-cloud-only") ||
    process.argv.includes("--live-cloud-soak") ||
    process.argv.includes("--live-global-language-only")
  ) {
    await command("Target.activateTarget", { targetId });
    await testLiveChatMultiEngine({
      page,
      targetId,
      read,
      readContent: () => extensionWorld(page),
      readWorker: (expression) => evaluate(worker, expression),
      command,
      until,
      youtube,
      videoId: currentId,
      openPath: async (path) => {
        const { targetId } = await command("Target.createTarget", {
          url: "about:blank",
          background: true
        });
        const session = await attach(targetId);
        await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, session);
        await command("Page.navigate", { url: youtube + path }, session);
        return { targetId, session, isolated: await extensionWorld(session) };
      },
      soak: process.argv.includes("--live-cloud-soak"),
      globalLanguageOnly: process.argv.includes("--live-global-language-only")
    });
    return;
  }
  if (process.argv.includes("--local-engine-only")) {
    let localWorker = worker;
    await testChromeLocalEngine({
      open: async (path) => {
        const { targetId } = await command("Target.createTarget", { url: "about:blank" });
        const session = await attach(targetId);
        await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, session);
        await command("Page.navigate", { url: youtube + path }, session);
        return {
          session,
          read: await extensionWorld(session),
          main: (expression) => evaluate(session, expression)
        };
      },
      readWorker: (expression) => evaluate(localWorker, expression),
      stopWorker: async ({ session }) => {
        await command("ServiceWorker.enable", {}, session);
        await command("ServiceWorker.stopAllWorkers", {}, session);
      },
      attachWorker: async () => {
        localWorker = await attachWorker();
      },
      until
    });
    return;
  }

  const livePlaylist = process.argv.includes("--playlist-description-live");
  if (livePlaylist || process.argv.includes("--playlist-description-only")) {
    const detailPath = "/playlist?list=PLfixture";
    const shelfPath = "/@playlistfixture/featured";
    const previewText = "A playlist overview begins here";
    const fullText = previewText + " and continues in the full description.";
    const shelf = (id, title, description) => `
      <ytd-shelf-renderer id="${id}" style="display:block">
        <div id="dismissible">
          <div class="grid-subheader">
            <div id="title-container"><h2><a href="/playlist?list=${id}"><span id="title">${title}</span></a>
              <a class="play-all" href="/watch?v=fixture0001&amp;list=${id}">Play all</a></h2></div>
            <yt-formatted-string id="subtitle" style="display:block">${description}</yt-formatted-string>
          </div>
          <div id="contents"><ytd-video-renderer><a id="video-title" href="/watch?v=fixture0001">Shelf video</a></ytd-video-renderer></div>
        </div>
      </ytd-shelf-renderer>`;
    const shelfFixture = `<ytd-browse page-subtype="channels">
      ${shelf("PLshelfDescription", "Shelf with description", 'Shelf overview <a href="https://example.com">Linked resource</a>.')}
      ${shelf("PLshelfEmpty", "Shelf without description", "")}
      <video id="playlist-test-video"></video>
    </ytd-browse>`;
    const detailFixture = `<style>
      yt-dynamic-text-view-model, yt-description-preview-view-model, yt-content-metadata-view-model,
      yt-flexible-actions-view-model, truncated-text, truncated-text-content,
      tp-yt-paper-dialog:not([hidden]) { display:block; }
      truncated-text { overflow:hidden; }
      truncated-text-content { line-height:18px; max-height:36px; overflow:hidden; }
      truncated-text-content[aria-hidden] { position:absolute; visibility:hidden; }
    </style><ytd-browse page-subtype="playlist">
      <yt-page-header-view-model hidden><h1>Inactive header</h1></yt-page-header-view-model>
      <yt-page-header-view-model id="playlist-header">
        <div class="ytPageHeaderViewModelHeadlineInfo">
          <yt-dynamic-text-view-model><h1>Standalone playlist</h1></yt-dynamic-text-view-model>
          <yt-content-metadata-view-model>Creator · 4 videos</yt-content-metadata-view-model>
        </div>
        <div class="ytPageHeaderViewModelHeadlineInfo">
          <yt-description-preview-view-model id="playlist-intro">
            <truncated-text>
              <truncated-text-content><span class="ytAttributedStringHost">${previewText}…</span></truncated-text-content>
              <truncated-text-content aria-hidden="true"><span class="ytAttributedStringHost">${previewText}…</span></truncated-text-content>
              <button id="open-intro" onclick="document.querySelector('#intro-dialog').hidden = false">More</button>
            </truncated-text>
          </yt-description-preview-view-model>
          <yt-flexible-actions-view-model><a href="/watch?v=fixture0001&amp;list=PLfixture">Play all</a></yt-flexible-actions-view-model>
        </div>
      </yt-page-header-view-model>
      <ytd-playlist-video-renderer id="playlist-video"><a id="video-title" href="/watch?v=fixture0001&amp;list=PLfixture">Detail video</a></ytd-playlist-video-renderer>
      <video id="playlist-test-video"></video>
    </ytd-browse>
    <tp-yt-paper-dialog role="dialog" id="intro-dialog" hidden>
      <ytd-engagement-panel-section-list-renderer target-id="engagement-panel-page-headers-description" dialog>
        <ytd-message-renderer><yt-formatted-string id="message">${fullText}</yt-formatted-string></ytd-message-renderer>
        <button id="close-intro" onclick="document.querySelector('#intro-dialog').hidden = true">Close</button>
      </ytd-engagement-panel-section-list-renderer>
    </tp-yt-paper-dialog>`;
    pages[shelfPath] = shelfFixture;
    pages["/playlist"] = detailFixture;
    const workerRead = (source) => evaluate(worker, source);
    await workerRead(`(async () => {
      await chrome.storage.local.set({
        apiKey: crypto.randomUUID(), modelId: "deepseek-flash", targetLanguage: "zh-CN",
        cacheEnabled: true, cacheTitles: true, titleTranslateEnabled: true,
        translateVideoDescription: true, titleReplaceOriginal: false
      });
      globalThis.playlistCalls = [];
      globalThis.holdPlaylistText = "";
      globalThis.releasePlaylist = null;
      globalThis.rejectPlaylistText = "";
      globalThis.fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        const items = JSON.parse(body.messages[1].content).itemsToTranslate;
        playlistCalls.push(items);
        if (holdPlaylistText && items.some(({ text }) => text.includes(holdPlaylistText))) {
          await new Promise((resolve) => { releasePlaylist = resolve; });
        }
        return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
          translations: items.map(({ id, text }) =>
            id.startsWith("description-")
              ? { id, translatedText: text === rejectPlaylistText ? "" : "简介译文：" + text }
              : { id, translation: "标题译文：" + text }
          )
        }) } }] });
      };
    })()`);
    const go = async (path) => {
      await command("Page.navigate", { url: youtube + path }, page);
      await until(() => read("!!document.querySelector('ytt-page-translation-button')"));
      assert.equal(await read("document.querySelector('video').muted"), true);
    };
    const toggle = (scope) =>
      `document.querySelector('${scope} .ytt-video-title-playlist-name-toggle')`;
    const click = async (selector) => {
      const { x, y } = await read(`(() => {
        const bounds = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      })()`);
      for (const type of ["mousePressed", "mouseReleased"]) {
        await command(
          "Input.dispatchMouseEvent",
          { type, x, y, button: "left", clickCount: 1 },
          page
        );
      }
    };
    const translate = () => click("ytt-page-translation-button");
    if (livePlaylist) {
      await command("Fetch.disable", {}, page);
      await command(
        "Emulation.setDeviceMetricsOverride",
        { width: 1360, height: 960, deviceScaleFactor: 1, mobile: false },
        page
      );
      const liveId = "PLOGi5-fAu8bGbCMgtuuNf8t-kV28ZhnGa";
      await command("Page.navigate", { url: youtube + "/@TED/featured" }, page);
      await until(() =>
        read(
          `Boolean([...document.querySelectorAll("ytd-shelf-renderer h2 a")].find(a => a.href.endsWith(${JSON.stringify(liveId)})))`
        )
      );
      await until(() => read("!!document.querySelector('ytt-page-translation-button')"));
      await translate();
      await until(() =>
        read(`(() => {
        const shelf = document.querySelector("ytd-shelf-renderer:has(a[href$='${liveId}'])");
        const button = shelf?.querySelector(".ytt-video-title-playlist-name-toggle");
        return button?.previousElementSibling.id === "subtitle" &&
          button.previousElementSibling.textContent.includes("简介译文") &&
          button.getBoundingClientRect().bottom <= shelf.querySelector("#dismissible > #contents").getBoundingClientRect().top;
      })()`)
      );
      const screenshot = async (name) => {
        const file = join(tmpdir(), "ytt-playlist-" + name + ".png");
        const { data } = await command("Page.captureScreenshot", { format: "png" }, page);
        await writeFile(file, Buffer.from(data, "base64"));
        console.log(file);
      };
      await read(
        `document.querySelector("ytd-shelf-renderer:has(a[href$='${liveId}'])").scrollIntoView({block:"center"})`
      );
      await screenshot("channel");
      await command("Page.navigate", { url: youtube + "/playlist?list=" + liveId }, page);
      await until(() =>
        read(`[...document.querySelectorAll("yt-page-header-view-model h1")].some(
        h => h.checkVisibility() && h.textContent.includes("TED Intersections")
      )`)
      );
      await until(() => read("!!document.querySelector('ytt-page-translation-button')"));
      await translate();
      await until(() =>
        read(`(() => {
        const button = document.querySelector("yt-page-header-view-model .ytt-video-title-playlist-name-toggle");
        return button?.previousElementSibling.localName === "yt-description-preview-view-model" &&
          button.nextElementSibling.localName === "yt-flexible-actions-view-model" &&
          button.previousElementSibling.textContent.includes("简介译文") &&
          button.getBoundingClientRect().bottom <= button.nextElementSibling.getBoundingClientRect().top;
      })()`)
      );
      await screenshot("detail");
      const listButton = "yt-page-header-view-model .ytt-video-title-playlist-name-toggle";
      const liveExpand =
        "yt-page-header-view-model:has(.ytt-video-title-playlist-name-toggle) " +
        "yt-description-preview-view-model button.ytTruncatedTextAbsoluteButton";
      const liveMessage =
        "tp-yt-paper-dialog[role='dialog'] [target-id='engagement-panel-page-headers-description'] #message";
      const liveClose =
        "tp-yt-paper-dialog[role='dialog'] [target-id='engagement-panel-page-headers-description'] " +
        "#visibility-button button";
      const query = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
      await click(listButton);
      assert.equal(await read(`${query(listButton)}.textContent`), "查看译文");
      assert.equal(
        await read(`${query(listButton)}.previousElementSibling.textContent.includes("简介译文")`),
        false
      );
      await click(liveExpand);
      await until(() => read(`${query(liveMessage)}?.checkVisibility()`));
      assert.equal(await read(`${query(liveMessage)}.textContent.includes("简介译文")`), false);
      await click(liveClose);
      await until(() => read(`!${query(liveMessage)}?.checkVisibility()`));
      await click(listButton);
      await click(liveExpand);
      await until(() => read(`${query(liveMessage)}?.textContent.includes("简介译文")`));
      await screenshot("dialog");
      assert.equal(
        await read(`[...document.querySelectorAll("video")].every(video => video.muted)`),
        true
      );
      console.log(
        "Live YouTube channel shelf and playlist sidebar verified with simulated model responses"
      );
      return;
    }
    await go(shelfPath);
    await workerRead('holdPlaylistText = "Shelf overview"');
    await translate();
    await until(() => read(`${toggle("#PLshelfDescription")}?.textContent === "查看原文"`));
    await until(() => workerRead("Boolean(releasePlaylist)"));
    await read(`${toggle("#PLshelfDescription")}.click()`);
    const inFlightCallCount = await workerRead("playlistCalls.length");
    await verifySharedToggleLanguage({
      read,
      workerRead,
      selector: "#PLshelfDescription .ytt-video-title-playlist-name-toggle",
      content: 'document.querySelector("#PLshelfDescription #subtitle").textContent',
      key: "common.action.viewTranslation"
    });
    assert.equal(await workerRead("playlistCalls.length"), inFlightCallCount);
    await workerRead('holdPlaylistText = ""; releasePlaylist(); releasePlaylist = null');
    await until(() => workerRead("sharedTranslationRequests.pending().active === 0"));
    assert.equal(await read(`${toggle("#PLshelfDescription")}.textContent`), "查看译文");
    assert.equal(
      await read("document.querySelector('#PLshelfDescription #subtitle').textContent"),
      "Shelf overview Linked resource."
    );
    await read(`${toggle("#PLshelfDescription")}.click()`);
    const shelfLayout = await read(`(() => {
      const card = document.querySelector("#PLshelfDescription");
      const empty = document.querySelector("#PLshelfEmpty");
      return {
        buttons: card.querySelectorAll(".ytt-video-title-playlist-name-toggle").length,
        anchor: ${toggle("#PLshelfDescription")}.previousElementSibling.id,
        emptyAnchor: ${toggle("#PLshelfEmpty")}.previousElementSibling.id,
        title: card.querySelector("#title").textContent,
        description: card.querySelector("#subtitle").textContent,
        link: card.querySelector("#subtitle a").href,
        playAll: card.querySelector("h2 .play-all").textContent
      };
    })()`);
    assert.deepEqual(shelfLayout, {
      buttons: 1,
      anchor: "subtitle",
      emptyAnchor: "title-container",
      title: "标题译文：Shelf with description",
      description: "简介译文：Shelf overview Linked resource.",
      link: "https://example.com/",
      playAll: "Play all"
    });
    const beforeRebuild = await workerRead("playlistCalls.length");
    await read(`(() => {
      const old = document.querySelector("#PLshelfDescription #subtitle");
      const next = old.cloneNode(false);
      next.innerHTML = 'Shelf overview <a href="https://example.com">Linked resource</a>.';
      old.replaceWith(next);
      document.querySelector('video').replaceWith(document.createElement('video'));
    })()`);
    await until(() =>
      read(
        "document.querySelector('#PLshelfDescription #subtitle').textContent.startsWith('简介译文：')"
      )
    );
    assert.equal(await workerRead("playlistCalls.length"), beforeRebuild);
    assert.equal(await read("document.querySelector('video').muted"), true);

    await go(detailPath);
    await translate();
    await until(() =>
      read("document.querySelector('#playlist-intro span').textContent.startsWith('简介译文：')")
    );
    assert.equal(await read("document.querySelector('#intro-dialog').hidden"), true);
    const detailToggle = toggle("#playlist-header");
    assert.deepEqual(
      await read(`[
      ${detailToggle}.previousElementSibling.id,
      ${detailToggle}.nextElementSibling.localName,
      document.querySelector("#playlist-header h1").textContent,
      document.querySelector("#playlist-header yt-content-metadata-view-model").textContent,
      Boolean(document.querySelector("#playlist-video .ytt-video-title-original-toggle"))
    ]`),
      [
        "playlist-intro",
        "yt-flexible-actions-view-model",
        "标题译文：Standalone playlist",
        "Creator · 4 videos",
        true
      ]
    );
    await read(`${detailToggle}.click()`);
    await workerRead('holdPlaylistText = "continues in the full"');
    await click("#open-intro");
    await until(() => workerRead("Boolean(releasePlaylist)"));
    await workerRead('holdPlaylistText = ""; releasePlaylist(); releasePlaylist = null');
    const isolated = await extensionWorld(page);
    await until(() =>
      isolated(`chrome.runtime.sendMessage({
      type: "LOOKUP_VIDEO_DESCRIPTION", playlistId: "PLfixture", modelId: "deepseek-flash",
      targetLanguage: "zh-CN", source: JSON.stringify([[${JSON.stringify(fullText)}, null]]),
      parts: [${JSON.stringify(fullText)}]
    }).then(r => !!r?.translations)`)
    );
    assert.equal(await read("document.querySelector('#message').textContent"), fullText);
    await click("#close-intro");
    await read(`${detailToggle}.click()`);
    await click("#open-intro");
    await until(() =>
      read("document.querySelector('#message').textContent.startsWith('简介译文：')")
    );
    const beforeRefresh = await workerRead("playlistCalls.length");
    await go(detailPath);
    await until(() =>
      read("document.querySelector('#playlist-intro span').textContent.startsWith('简介译文：')")
    );
    await click("#open-intro");
    await until(() =>
      read("document.querySelector('#message').textContent.startsWith('简介译文：')")
    );
    assert.equal(await workerRead("playlistCalls.length"), beforeRefresh);
    // 即使写入历史遗留的 titleReplaceOriginal: false，仍保持原位替换与共用按钮锚点，不插入双显附加行。
    await workerRead("chrome.storage.local.set({titleReplaceOriginal: false})");
    await delay(100);
    assert.equal(await read(`${detailToggle}?.textContent`), "查看原文");
    assert.equal(
      await read(`Boolean(document.querySelector(".ytt-playlist-description-line, .ytt-video-title-translation"))`),
      false
    );
    assert.equal(
      await read(`document.querySelector("#playlist-intro")?.nextElementSibling === ${detailToggle}`),
      true
    );
    await workerRead("chrome.storage.local.set({titleTranslateEnabled: false})");
    await until(() =>
      read(`document.querySelector("#playlist-header h1").textContent === "Standalone playlist"`)
    );
    assert.equal(
      await read("document.querySelector('#playlist-intro span').textContent.startsWith('简介译文：')"),
      true
    );
    assert.equal(await read(`${detailToggle}?.textContent`), "查看原文");
    await read(`${detailToggle}.click()`);
    await until(() =>
      read(`document.querySelector('#playlist-intro span').textContent === ${JSON.stringify(previewText + "…")}`)
    );
    await read(`${detailToggle}.click()`);
    await until(() =>
      read("document.querySelector('#playlist-intro span').textContent.startsWith('简介译文：')")
    );
    assert.equal(await workerRead("playlistCalls.length"), beforeRefresh);
    await workerRead(
      "chrome.storage.local.set({titleTranslateEnabled: true, translateVideoDescription: false})"
    );
    await until(() =>
      read(`document.querySelector("#playlist-header h1").textContent.startsWith("标题译文：")`)
    );
    assert.equal(
      await read("document.querySelector('#playlist-intro span').textContent"),
      previewText + "…"
    );
    assert.equal(await read(`${detailToggle}.previousElementSibling.id`), "playlist-intro");
    await read("document.querySelector('#playlist-intro').remove()");
    await until(() =>
      read(`${detailToggle}?.previousElementSibling?.localName === "yt-dynamic-text-view-model"`)
    );
    assert.equal(
      await read(
        `Boolean(document.querySelector("#playlist-video .ytt-video-title-original-toggle"))`
      ),
      true
    );

    await workerRead(`(async () => {
      rejectPlaylistText = "A different playlist preview…";
      await chrome.storage.local.set({translateVideoDescription: true, titleTranslateEnabled: false});
    })()`);
    await go(detailPath);
    await read(`(() => {
      for (const span of document.querySelectorAll("#playlist-intro span")) {
        span.textContent = "A different playlist preview…";
      }
      document.querySelector("#message").textContent =
        "A different playlist preview with a complete introduction.";
    })()`);
    await translate();
    await until(() =>
      workerRead(`playlistCalls.flat().some(({text}) => text === rejectPlaylistText)`)
    );
    assert.equal(await read(`Boolean(${detailToggle})`), false);
    await click("#open-intro");
    await until(() =>
      read("document.querySelector('#message').textContent.startsWith('简介译文：')")
    );
    await click("#close-intro");
    await until(() => read(`${detailToggle}?.textContent === "查看原文"`));
    await read(`${detailToggle}.click()`);
    await click("#open-intro");
    assert.equal(
      await read("document.querySelector('#message').textContent"),
      "A different playlist preview with a complete introduction."
    );

    await workerRead("chrome.storage.local.set({titleTranslateEnabled: true})");
    await go(shelfPath);
    await read(
      `document.querySelector("#PLshelfDescription #subtitle").textContent = "Uncached playlist description before navigation";`
    );
    await workerRead('holdPlaylistText = "before navigation"');
    await translate();
    await until(() => workerRead("Boolean(releasePlaylist)"));
    await read(`(() => {
      window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", "/@playlistfixture/videos");
      document.querySelector("main").innerHTML = "<video></video>";
      window.dispatchEvent(new Event("yt-navigate-finish"));
    })()`);
    await until(() => workerRead("sharedTranslationRequests.pending().active === 0"));
    const beforeSPAReply = await workerRead("playlistCalls.length");
    await workerRead('holdPlaylistText = ""; releasePlaylist(); releasePlaylist = null');
    assert.equal(await read("document.querySelector('video').muted"), true);
    assert.equal(
      await read("Boolean(document.querySelector('.ytt-video-title-playlist-name-toggle'))"),
      false
    );
    assert.equal(await workerRead("playlistCalls.length"), beforeSPAReply);
    console.log(
      "Playlist descriptions: shared toggle, partial results, settings, native popup, cache-only rebuild and SPA cancellation passed"
    );
    return;
  }

  if (process.argv.includes("--search-results-only")) {
    await evaluate(
      worker,
      `(async () => {
        const fixture = crypto.randomUUID();
        await chrome.storage.local.set({
          apiKey: fixture,
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          cacheEnabled: true,
          cacheTitles: true,
          translateVideoDescription: true,
          postDisplayMode: "below",
          titleReplaceOriginal: false,
          titleBatchSize: 20
        });
        globalThis.searchFetches = [];
        globalThis.fetch = async (url, options) => {
          const body = JSON.parse(options.body);
          const payload = JSON.parse(body.messages[1].content);
          searchFetches.push(payload);
          if (payload.post) {
            return Response.json({
              choices: [{
                finish_reason: "stop",
                message: { content: JSON.stringify({ translation: "译帖：" + payload.post }) }
              }]
            });
          }
          const items = payload.itemsToTranslate || [];
          const isChannel = items.length === 1 && items[0].id === "channel-name";
          const isDesc =
            items.length > 0 &&
            (String(items[0].id).startsWith("description-") ||
              String(items[0].id).startsWith("channel-description-"));
          return Response.json({
            choices: [{
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  translations: items.map(({ id, text }) =>
                    isChannel || isDesc
                      ? { id, translatedText: "译文：" + text }
                      : { id, translation: "译文：" + text }
                  )
                })
              }
            }]
          });
        };
      })()`
    );

    const searchUrl = youtube + "/results?search_query=aespa";
    await command("Page.navigate", { url: searchUrl }, page);
    await until(() => read('!!document.querySelector("ytd-search #contents")'));
    const buildSearchDom = `(() => {
      const contents = document.querySelector("ytd-search #contents");
      contents.innerHTML = \`
        <video id="search-preview-video" width="160" height="90"></video>
        <yt-official-card-view-model>
          <yt-page-header-view-model>
            <div class="ytPageHeaderViewModelTitle"><h1><span class="ytAttributedStringHost">aespa Artist Hub</span></h1></div>
            <a href="https://music.youtube.com/channel/UC9GtSLeksfK4yuJ_g1lgQbg">YouTube Music</a>
          </yt-page-header-view-model>
          <horizontal-shelf-view-model>
            <yt-lockup-view-model id="mix-card">
              <div class="ytLockupViewModelHost ytLockupViewModelCollectionStack2 content-id-RDEMaespa0001">
                <a class="ytLockupViewModelContentImage" href="/watch?v=83C3TZ4Zm_o&list=RDEMaespa0001&start_radio=1"><yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model></a>
                <yt-lockup-metadata-view-model><h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=83C3TZ4Zm_o&list=RDEMaespa0001&start_radio=1">Mix - aespa</a></h3></yt-lockup-metadata-view-model>
              </div>
            </yt-lockup-view-model>
            <yt-lockup-view-model id="mv-card">
              <yt-lockup-metadata-view-model><h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=aespaMV0001&list=RDaespaMV0001&start_radio=1">aespa Whiplash MV</a></h3></yt-lockup-metadata-view-model>
            </yt-lockup-view-model>
          </horizontal-shelf-view-model>
        </yt-official-card-view-model>
        <yt-lockup-view-model id="top-channel-card">
          <div class="ytLockupViewModelHost content-id-UCBJycsmduvYEL83R_U4JriQ">
            <yt-lockup-metadata-view-model>
              <div class="ytLockupMetadataViewModelTextContainer">
                <h3><a class="ytLockupMetadataViewModelTitle" href="/@mkbhd">Marques Brownlee</a></h3>
                <yt-content-metadata-view-model>
                  <div class="ytContentMetadataViewModelMetadataRow"><span>@mkbhd • 21M subscribers</span></div>
                  <div class="ytContentMetadataViewModelMetadataRow"><span class="ytContentMetadataViewModelMetadataTextMaxLines2">Quality Tech Videos and reviews...</span></div>
                </yt-content-metadata-view-model>
              </div>
            </yt-lockup-metadata-view-model>
          </div>
        </yt-lockup-view-model>
        <yt-lockup-view-model id="topic-channel-card">
          <div class="ytLockupViewModelHost content-id-UCtopic00000000000000001">
            <yt-lockup-metadata-view-model>
              <div class="ytLockupMetadataViewModelTextContainer">
                <h3><a class="ytLockupMetadataViewModelTitle" href="/channel/UCtopic00000000000000001">aespa - Topic</a></h3>
                <yt-content-metadata-view-model>
                  <div class="ytContentMetadataViewModelMetadataRow"><span>Auto-generated by YouTube</span></div>
                  <div class="ytContentMetadataViewModelMetadataRow"><span class="ytContentMetadataViewModelMetadataTextMaxLines2">Provided to YouTube by SM Entertainment...</span></div>
                </yt-content-metadata-view-model>
              </div>
            </yt-lockup-metadata-view-model>
          </div>
        </yt-lockup-view-model>
        <yt-lockup-view-model id="normal-video-card">
          <yt-lockup-metadata-view-model>
            <div class="ytLockupMetadataViewModelTextContainer">
              <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=searchVid01">Best Tech Gifts 2026</a></h3>
              <yt-content-metadata-view-model>
                <div class="ytContentMetadataViewModelMetadataRow"><yt-avatar-stack-view-model><a class="ytAttributedStringLink" href="/@mkbhd">MKBHD</a></yt-avatar-stack-view-model></div>
                <div class="ytContentMetadataViewModelMetadataRow"><div class="ytContentMetadataViewModelSpacer"></div></div>
                <div class="ytContentMetadataViewModelMetadataRow"><span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText ytContentMetadataViewModelMetadataTextLastPart">Our favorite tech gifts under 50 dollars ...</span></div>
                <div class="ytContentMetadataViewModelMetadataRow" id="native-badges"><badge-shape>4K</badge-shape><badge-shape>HDR</badge-shape></div>
              </yt-content-metadata-view-model>
            </div>
          </yt-lockup-metadata-view-model>
        </yt-lockup-view-model>
        <yt-lockup-view-model id="playlist-card">
          <yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model>
          <yt-lockup-metadata-view-model><h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=podItem0001&list=PLsearch12345">Lofi Study Beats Playlist</a></h3></yt-lockup-metadata-view-model>
        </yt-lockup-view-model>
        <grid-shelf-view-model id="shorts-grid">
          <div class="ytGridShelfViewModelGridShelfRow">
            <ytm-shorts-lockup-view-model-v2 id="short-full"><ytm-shorts-lockup-view-model>
              <h3 class="shortsLockupViewModelHostMetadataTitle"><a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/shortVid001" title="aespa Dance Practice #shorts"><span>aespa Dance Practice #shorts</span></a></h3>
            </ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2>
            <ytm-shorts-lockup-view-model-v2 id="short-trunc-ok"><ytm-shorts-lockup-view-model>
              <h3 class="shortsLockupViewModelHostMetadataTitle"><a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/shortVid002" title="Supernova Behind The Scenes Full"><span>Supernova Behind The...</span></a></h3>
            </ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2>
            <ytm-shorts-lockup-view-model-v2 id="short-trunc-skip"><ytm-shorts-lockup-view-model>
              <h3 class="shortsLockupViewModelHostMetadataTitle"><a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/shortVid003"><span>Unsafe Truncated Short…</span></a></h3>
            </ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2>
          </div>
        </grid-shelf-view-model>
        <ytd-shelf-renderer id="posts-shelf">
          <yt-horizontal-list-renderer is-search-post-shelf="">
            <ytd-post-renderer id="post-full" surface="backstage-surface-type-search">
              <div id="body"><div id="post-text"><yt-formatted-string id="home-content-text">New album drops tonight <a href="/hashtag/aespa">#aespa</a></yt-formatted-string></div></div>
              <div class="fixture-post-actions"><button type="button">Like</button></div>
            </ytd-post-renderer>
            <ytd-post-renderer id="post-trunc" surface="backstage-surface-type-search">
              <div id="body"><div id="post-text"><yt-formatted-string id="home-content-text">Truncated post preview text...</yt-formatted-string></div></div>
            </ytd-post-renderer>
          </yt-horizontal-list-renderer>
        </ytd-shelf-renderer>
        <ytd-search-pyv-renderer id="ad-card">
          <ytd-ad-slot-renderer><yt-lockup-view-model><yt-lockup-metadata-view-model>
            <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=adVideo0001">Sponsored Ad Must Skip</a></h3>
          </yt-lockup-metadata-view-model></yt-lockup-view-model></ytd-ad-slot-renderer>
        </ytd-search-pyv-renderer>
      \`;
      return document.querySelector("#search-preview-video").muted;
    })()`;
    assert.equal(await read(buildSearchDom), true, "search page video must stay muted");
    const postFixture = await read('document.querySelector("#post-full").outerHTML');
    const postBody = 'document.querySelector("#post-full #home-content-text")';
    const postTranslation = 'document.querySelector("#post-full .ytt-post-translation > div")';
    const postToggle = 'document.querySelector("#post-full .ytt-post-translation > button")';
    const postCovered = `${postBody}?.textContent === "译帖：New album drops tonight #aespa" &&
      ${postTranslation}?.hidden === true && ${postToggle}?.hidden === false`;
    await delay(150);
    // 加载前绝不自动请求模型
    assert.equal(await evaluate(worker, "searchFetches.length"), 0);

    // 触发页面翻译（经悬浮按钮同等入口）
    const isolated = await extensionWorld(page);
    const runResult = await isolated(`(async () => {
      const [titles, posts, channels, channelDescriptions, descriptions] = await Promise.all([
        YTT.VideoTitleTranslation.translateLoaded(),
        YTT.CommunityPostTranslation.translateLoaded(),
        YTT.ChannelNameTranslation.translateSearchLoaded(),
        YTT.ChannelDescriptionTranslation.translateSearchLoaded(),
        YTT.VideoDescriptionTranslation.translateSearchPreviews()
      ]);
      return { titles, posts, channels, channelDescriptions, descriptions };
    })()`);
    assert.equal(runResult.titles.detected, 6);
    assert.equal(runResult.titles.applied, 6);
    assert.equal(runResult.posts.applied, 2);
    assert.equal(runResult.channels.applied, 3);
    assert.equal(runResult.channelDescriptions.applied, 2);
    assert.equal(runResult.descriptions.applied, 1);

    assert.equal(await read(postCovered), true);
    assert.equal(
      await read(`(() => {
        const body = ${postBody};
        const toggle = ${postToggle};
        const like = document.querySelector("#post-full .fixture-post-actions button");
        let liked = false;
        like.addEventListener("click", () => { liked = true; }, { once: true });
        like.click();
        toggle.click();
        const original = toggle.textContent === "显示译文" &&
          body.textContent === "New album drops tonight #aespa";
        toggle.click();
        return original && toggle.textContent === "查看原文" &&
          body.querySelector("a").getAttribute("href") === "/hashtag/aespa" &&
          liked && like.checkVisibility() && toggle.getBoundingClientRect().bottom <=
            like.getBoundingClientRect().top;
      })()`),
      true
    );
    assert.equal(await read(postCovered), true);
    assert.equal(
      await evaluate(
        worker,
        'chrome.storage.local.get("postDisplayMode").then(s => s.postDisplayMode)'
      ),
      "below"
    );

    // 核对 DOM 原位替换渲染、零双显附加行与广告排除（即使历史存储存在 titleReplaceOriginal: false）
    const rendered = await read(`({
      dualLines: document.querySelectorAll(".ytt-video-title-translation, .ytt-search-channel-translation, .ytt-search-channel-description-translation, .ytt-search-description-translation").length,
      titles: [...document.querySelectorAll(".ytt-video-title-replacement")].map(el => el.textContent),
      topicChannelName: document.querySelector("#topic-channel-card h3")?.textContent || "",
      topicChannelDesc: document.querySelector("#topic-channel-card .ytContentMetadataViewModelMetadataTextMaxLines2")?.textContent || "",
      normalVideoDesc: document.querySelector("#normal-video-card .ytContentMetadataViewModelMetadataTextLastPart")?.textContent || "",
      posts: [...document.querySelectorAll(".ytt-post-translation")].map(el => el.textContent),
      adTranslated: !!document.querySelector("#ad-card .ytt-video-title-replacement"),
      unsafeShortTranslated: !!document.querySelector("#short-trunc-skip .ytt-video-title-replacement")
    })`);
    assert.equal(rendered.dualLines, 0);
    assert.equal(rendered.titles.length, 6);
    assert.ok(rendered.titles.some((t) => t.includes("Supernova Behind The Scenes Full")));
    assert.ok(rendered.topicChannelName.startsWith("译文："));
    assert.ok(rendered.topicChannelDesc.startsWith("译文："));
    assert.ok(rendered.normalVideoDesc.startsWith("译文："));
    assert.equal(rendered.posts.length, 2);
    assert.equal(rendered.adTranslated, false);
    assert.equal(rendered.unsafeShortTranslated, false);

    // 验证搜索页频道卡片统一底部按钮（普通频道 + Topic 频道，无右侧独立按钮，同步原译切换名称与简介）
    const channelToggleCheck = await read(`(() => {
      const card = document.querySelector("#topic-channel-card");
      const container = card.querySelector(".ytLockupMetadataViewModelTextContainer");
      const buttons = card.querySelectorAll("button.ytt-video-title-original-toggle");
      const btn = buttons[0];
      const nameEl = card.querySelector("h3");
      const descEl = card.querySelector(".ytContentMetadataViewModelMetadataTextMaxLines2");
      const beforeText = btn?.textContent;
      const isLastInContainer = container.lastElementChild === btn;
      const marginTop = btn ? getComputedStyle(btn).marginTop : "";
      btn.click();
      const origName = nameEl.textContent;
      const origDesc = descEl.textContent;
      const afterHideText = btn.textContent;
      btn.click();
      const restoredName = nameEl.textContent;
      const restoredDesc = descEl.textContent;
      return {
        buttonCount: buttons.length,
        beforeText,
        isLastInContainer,
        marginTop,
        origName,
        origDesc,
        afterHideText,
        restoredName,
        restoredDesc
      };
    })()`);
    assert.equal(channelToggleCheck.buttonCount, 1);
    assert.equal(channelToggleCheck.beforeText, "查看原文");
    assert.equal(channelToggleCheck.isLastInContainer, true);
    assert.equal(channelToggleCheck.marginTop, "6px");
    assert.ok(!channelToggleCheck.origName.startsWith("译文："));
    assert.ok(!channelToggleCheck.origDesc.startsWith("译文："));
    assert.equal(channelToggleCheck.afterHideText, "查看译文");
    assert.ok(channelToggleCheck.restoredName.startsWith("译文："));
    assert.ok(channelToggleCheck.restoredDesc.startsWith("译文："));

    const beforeSearchLocale = await evaluate(worker, "searchFetches.length");
    await verifySharedToggleLanguage({
      read,
      workerRead: (source) => evaluate(worker, source),
      selector: "#topic-channel-card .ytt-search-card-toggle",
      content: `[
        document.querySelector("#topic-channel-card h3").textContent,
        document.querySelector("#topic-channel-card .ytContentMetadataViewModelMetadataTextMaxLines2").textContent,
        document.querySelector("#normal-video-card .ytContentMetadataViewModelMetadataTextLastPart").textContent
      ]`,
      key: "common.action.showOriginal"
    });
    assert.equal(await evaluate(worker, "searchFetches.length"), beforeSearchLocale);

    // 验证搜索普通视频卡片统一按钮位置、数量、文案与同步原译切换（不触发新请求，不影响 Shorts/播放列表）
    const fetchesBeforeToggle = await evaluate(worker, "searchFetches.length");
    await delay(120);
    const replaceCheck = await read(`(() => {
      const card = document.querySelector("#normal-video-card");
      const container = card.querySelector(".ytLockupMetadataViewModelTextContainer");
      const titleEl = card.querySelector("a.ytLockupMetadataViewModelTitle");
      const descEl = card.querySelector(".ytContentMetadataViewModelMetadataTextLastPart");
      const btn = card.querySelector(".ytt-search-card-toggle");
      const shortsHasCardToggle = !!document.querySelector("#shorts-grid .ytt-search-card-toggle");
      const playlistHasCardToggle = !!document.querySelector("#playlist-card .ytt-search-card-toggle");
      const isLastAfterBadges = container.lastElementChild === btn;
      const marginTop = btn ? getComputedStyle(btn).marginTop : "";
      const replacedTitle = titleEl.textContent;
      const replacedDesc = descEl.textContent;
      const beforeLabel = btn.textContent;
      btn.click();
      const origTitle = titleEl.textContent;
      const origDesc = descEl.textContent;
      const origLabel = btn.textContent;
      const otherCardStillTranslated = document.querySelector("#mv-card .ytt-video-title-replacement")?.textContent.startsWith("译文：");
      btn.click();
      return {
        buttonCount: card.querySelectorAll("button.ytt-video-title-original-toggle").length,
        shortsHasCardToggle,
        playlistHasCardToggle,
        isLastAfterBadges,
        marginTop,
        beforeLabel,
        replacedTitle,
        replacedDesc,
        origTitle,
        origDesc,
        origLabel,
        otherCardStillTranslated,
        restoredTitle: titleEl.textContent,
        restoredDesc: descEl.textContent,
        restoredLabel: btn.textContent
      };
    })()`);
    assert.equal(replaceCheck.buttonCount, 1);
    assert.equal(replaceCheck.shortsHasCardToggle, false);
    assert.equal(replaceCheck.playlistHasCardToggle, false);
    assert.equal(replaceCheck.isLastAfterBadges, true);
    assert.equal(replaceCheck.marginTop, "6px");
    assert.equal(replaceCheck.beforeLabel, "查看原文");
    assert.ok(replaceCheck.replacedTitle.startsWith("译文："));
    assert.ok(replaceCheck.replacedDesc.startsWith("译文："));
    assert.equal(replaceCheck.origTitle, "Best Tech Gifts 2026");
    assert.equal(replaceCheck.origDesc, "Our favorite tech gifts under 50 dollars ...");
    assert.equal(replaceCheck.origLabel, "查看译文");
    assert.equal(replaceCheck.otherCardStillTranslated, true);
    assert.ok(replaceCheck.restoredTitle.startsWith("译文："));
    assert.ok(replaceCheck.restoredDesc.startsWith("译文："));
    assert.equal(replaceCheck.restoredLabel, "查看原文");
    assert.equal(await evaluate(worker, "searchFetches.length"), fetchesBeforeToggle);

    // 验证迟到简介译文遵循当前卡片状态（先译标题 -> 用户切回原文 -> 简介译文返回仍保持原文 -> 点「查看译文」同步切出）
    await read(`(() => {
      const contents = document.querySelector("ytd-search #contents");
      const late = document.createElement("yt-lockup-view-model");
      late.id = "late-desc-card";
      late.innerHTML = \`
        <yt-lockup-metadata-view-model>
          <div class="ytLockupMetadataViewModelTextContainer">
            <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=lateVid0001">Late Sync Title</a></h3>
            <yt-content-metadata-view-model>
              <div class="ytContentMetadataViewModelMetadataRow"><div class="ytContentMetadataViewModelSpacer"></div></div>
              <div class="ytContentMetadataViewModelMetadataRow"><span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText ytContentMetadataViewModelMetadataTextLastPart">Late sync description preview ...</span></div>
            </yt-content-metadata-view-model>
          </div>
        </yt-lockup-metadata-view-model>
      \`;
      contents.append(late);
    })()`);
    await isolated(`YTT.VideoTitleTranslation.translateLoaded()`);
    await read(`document.querySelector("#late-desc-card .ytt-search-card-toggle").click()`);
    await isolated(`YTT.VideoDescriptionTranslation.translateSearchPreviews()`);
    const lateCheck = await read(`(() => {
      const card = document.querySelector("#late-desc-card");
      const titleEl = card.querySelector("a.ytLockupMetadataViewModelTitle");
      const descEl = card.querySelector(".ytContentMetadataViewModelMetadataTextLastPart");
      const btn = card.querySelector(".ytt-search-card-toggle");
      const whileOriginal = { title: titleEl.textContent, desc: descEl.textContent, label: btn.textContent };
      btn.click();
      const afterToggle = { title: titleEl.textContent, desc: descEl.textContent, label: btn.textContent };
      return { whileOriginal, afterToggle, buttonCount: card.querySelectorAll("button.ytt-video-title-original-toggle").length };
    })()`);
    assert.equal(lateCheck.buttonCount, 1);
    assert.equal(lateCheck.whileOriginal.title, "Late Sync Title");
    assert.equal(lateCheck.whileOriginal.desc, "Late sync description preview ...");
    assert.equal(lateCheck.whileOriginal.label, "查看译文");
    assert.ok(lateCheck.afterToggle.title.startsWith("译文："));
    assert.ok(lateCheck.afterToggle.desc.startsWith("译文："));
    assert.equal(lateCheck.afterToggle.label, "查看原文");

    // 核对缓存键隔离（post-snippet、description-preview、mix vs playlist）
    const cachePrefixes = await evaluate(
      worker,
      `(async () => {
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open("yst-translation-cache");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const keys = await new Promise((resolve, reject) => {
          const tx = db.transaction("entries", "readonly");
          const req = tx.objectStore("entries").getAllKeys();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        db.close();
        return keys.map(k => { try { const p = JSON.parse(k); return Array.isArray(p) ? p[0] : k; } catch { return k; } });
      })()`
    );
    assert.ok(cachePrefixes.includes("post"), "full post cached under post");
    assert.ok(cachePrefixes.includes("post-snippet"), "truncated post isolated under post-snippet");
    assert.ok(cachePrefixes.includes("description-preview"), "preview isolated under description-preview");
    assert.ok(!cachePrefixes.includes("description"), "full watch description cache untouched");
    assert.ok(cachePrefixes.includes("channel-name"), "channel name cached under channel-name");
    assert.ok(
      cachePrefixes.includes("channel-description-preview"),
      "channel description preview isolated under channel-description-preview"
    );
    assert.ok(
      !cachePrefixes.includes("channel-description"),
      "full channel description cache untouched"
    );

    // 刷新页面：验证自动恢复全部缓存且零新增模型请求，视频保持静音
    const fetchesBeforeReload = await evaluate(worker, "searchFetches.length");
    await command("Page.reload", {}, page);
    await until(() => read('!!document.querySelector("ytd-search #contents")'));
    assert.equal(await read(buildSearchDom), true, "video stays muted after reload");
    await until(
      () =>
        read(`(
          document.querySelectorAll(".ytt-video-title-replacement").length === 6 &&
          document.querySelectorAll(".ytt-video-title-translation").length === 0 &&
          document.querySelector("#topic-channel-card h3")?.textContent.startsWith("译文：") &&
          document.querySelector("#topic-channel-card .ytContentMetadataViewModelMetadataTextMaxLines2")?.textContent.startsWith("译文：") &&
          document.querySelector("#normal-video-card .ytContentMetadataViewModelMetadataTextLastPart")?.textContent.startsWith("译文：") &&
          document.querySelectorAll(".ytt-post-translation").length === 2 &&
          (${postCovered}) &&
          document.querySelectorAll("#topic-channel-card button.ytt-video-title-original-toggle").length === 1
        )`),
      5000
    );
    assert.equal(
      await evaluate(worker, "searchFetches.length"),
      fetchesBeforeReload,
      "reload cache restore must not call model"
    );

    const navigatePosts = (path, markup) =>
      read(`window.dispatchEvent(new Event("yt-navigate-start"));
        history.pushState({}, "", ${JSON.stringify(path)});
        document.querySelector("main").innerHTML = ${JSON.stringify(markup)};
        window.dispatchEvent(new Event("yt-navigate-finish")); true`);
    for (const path of ["/@fixture/posts", "/post/UgFixture"]) {
      await navigatePosts(
        path,
        postFixture.replace(' surface="backstage-surface-type-search"', "")
      );
      await until(() => read(`${postTranslation}?.hidden === false`));
      assert.equal(await read(`${postBody}.textContent`), "New album drops tonight #aespa");
    }
    await evaluate(worker, 'chrome.storage.local.set({ postDisplayMode: "replace" })');
    await until(() => read(postCovered));
    await navigatePosts(
      "/results?search_query=aespa",
      "<ytd-search><div id='contents'></div></ytd-search>"
    );
    assert.equal(await read(buildSearchDom), true);
    await until(() => read(postCovered));
    await evaluate(worker, 'chrome.storage.local.set({ postDisplayMode: "below" })');

    // SPA 筛选切换：验证旧节点清理且视频保持静音
    await read(`(() => {
      window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", "/results?search_query=aespa&sp=EgIYAQ%253D%253D");
      document.querySelector("ytd-search #contents").innerHTML = '<video id="spa-video"></video><grid-shelf-view-model><ytm-shorts-lockup-view-model-v2><ytm-shorts-lockup-view-model><h3 class="shortsLockupViewModelHostMetadataTitle"><a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/shortVid001" title="aespa Dance Practice #shorts"><span>aespa Dance Practice #shorts</span></a></h3></ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2></grid-shelf-view-model>';
      window.dispatchEvent(new Event("yt-navigate-finish"));
    })()`);
    assert.equal(await read('document.querySelector("#spa-video").muted'), true, "SPA video stays muted");
    await until(() => read('document.querySelectorAll(".ytt-video-title-replacement").length === 1'), 5000);
    assert.equal(await read('document.querySelector(".ytt-post-translation")'), null);
    assert.equal(
      await evaluate(worker, "searchFetches.length"),
      fetchesBeforeReload,
      "SPA Shorts filter cache restore must not call model"
    );
    console.log("search-results-only: OK");
    return;
  }

  if (process.argv.includes("--radio-title-only")) {
    await evaluate(
      worker,
      `(async () => {
        const fixture = crypto.randomUUID();
        await chrome.storage.local.set({ apiKey: fixture, modelId: YTT.Constants.DEEPSEEK_MODEL_ID, targetLanguage: "zh-CN" });
        globalThis.radioTitleFetches = [];
        globalThis.fetch = async (url, options) => {
          const body = JSON.parse(options.body);
          const items = JSON.parse(body.messages[1].content).itemsToTranslate;
          radioTitleFetches.push(items);
          return Response.json({
            choices: [{
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  translations: items.map(({ id, text }) => ({ id, translation: "译文 " + text }))
                })
              }
            }]
          });
        };
      })()`
    );
    await command("Page.navigate", { url: youtube + "/" }, page);
    await until(() => read('!!document.querySelector("ytd-rich-grid-renderer")'));
    await read(`(() => {
      const grid = document.querySelector("ytd-rich-grid-renderer");
      grid.innerHTML = \`
        <ytd-rich-item-renderer>
          <yt-lockup-view-model><yt-lockup-metadata-view-model>
            <h3><a class="ytLockupMetadataViewModelTitle" href="https://www.youtube.com/watch?v=euE5fl6dd0M&list=RDeuE5fl6dd0M&start_radio=1&pp=oAcB">NMIXX Radio Card Title</a></h3>
          </yt-lockup-metadata-view-model></yt-lockup-view-model>
        </ytd-rich-item-renderer>
        <ytd-rich-item-renderer>
          <yt-lockup-view-model>
            <yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model>
            <yt-lockup-metadata-view-model>
              <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=mixseed0001&list=RDmixseed0001&start_radio=1">Mix Playlist Card</a></h3>
            </yt-lockup-metadata-view-model>
          </yt-lockup-view-model>
        </ytd-rich-item-renderer>
        <ytd-ad-slot-renderer>
          <yt-lockup-view-model><yt-lockup-metadata-view-model>
            <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=advideo0001&start_radio=1">Ad Radio Card</a></h3>
          </yt-lockup-metadata-view-model></yt-lockup-view-model>
        </ytd-ad-slot-renderer>
      \`;
      return true;
    })()`);
    const isolated = await extensionWorld(page);
    const detected = await isolated(
      "YTT.TitleDetector.detect().map(({ titleType, videoId, playlistId, originalText }) => ({ titleType, videoId, playlistId, originalText }))"
    );
    assert.deepEqual(detected, [
      {
        titleType: "playlist-name",
        playlistId: "RDmixseed0001",
        originalText: "Mix Playlist Card"
      },
      {
        titleType: "card",
        videoId: "euE5fl6dd0M",
        originalText: "NMIXX Radio Card Title"
      }
    ]);
    const summary = await isolated("YTT.VideoTitleTranslation.translateLoaded()");
    assert.equal(summary.detected, 2);
    assert.equal(summary.applied, 2);
    assert.equal(summary.failed, 0);
    const renderedLines = await read(
      'Array.from(document.querySelectorAll(".ytt-video-title-replacement"), (n) => n.textContent)'
    );
    assert.deepEqual(renderedLines.sort(), [
      "译文 Mix Playlist Card",
      "译文 NMIXX Radio Card Title"
    ]);
    assert.equal(await read('document.querySelectorAll(".ytt-video-title-translation").length'), 0);
    const fetches = await evaluate(worker, "radioTitleFetches");
    assert.equal(fetches.length, 1);
    assert.equal(fetches[0].length, 2);
    console.log("Radio start_radio title detection and translation Chrome test passed");
    return;
  }

  const historyTitlesOnly = process.argv.includes("--history-titles-only");
  const miniplayerTitlesOnly = process.argv.includes("--miniplayer-titles-only");
  if (
    miniplayerTitlesOnly ||
    historyTitlesOnly ||
    process.argv.includes("--shorts-list-titles-only")
  ) {
    await evaluate(
      worker,
      `(async () => {
        const fixture = crypto.randomUUID();
        await chrome.storage.local.set({
          apiKey: fixture,
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          titleBatchSize: 10,
          cacheEnabled: true,
          cacheTitles: true,
          titleReplaceOriginal: false,
          hideYouTubeHomeShorts: false
        });
        globalThis.shortsListFetches = [];
        globalThis.holdShortsRequest = false;
        globalThis.releaseShortsRequest = null;
        globalThis.fetch = async (url, options) => {
          const body = JSON.parse(options.body);
          const items = JSON.parse(body.messages[1].content).itemsToTranslate;
          shortsListFetches.push(items);
          if (globalThis.holdShortsRequest) {
            globalThis.holdShortsRequest = false;
            await new Promise((resolve) => {
              globalThis.releaseShortsRequest = resolve;
            });
          }
          return Response.json({
            choices: [{
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  translations: items.map(({ id, text }) => ({ id, translation: "译文 " + text }))
                })
              }
            }]
          });
        };
      })()`
    );

    if (miniplayerTitlesOnly) {
      const miniPath = "/feed/playlists";
      const first = ["miniVideo01", "Hearts Chase EP.20 fixture"];
      const second = ["miniVideo02", "Hearts Chase EP.19 fixture"];
      const third = ["miniVideo03", "Uncached third video"];
      const fourth = ["miniVideo04", "New native title"];
      const row = ([id, title], selected = "") => `
        <ytd-playlist-panel-video-renderer within-miniplayer ${selected} style="display:block;height:28px">
          <a id="wc-endpoint" href="/watch?v=${id}"><span id="video-title">${title}</span></a>
        </ytd-playlist-panel-video-renderer>`;
      const mini = `<div id="mini-fixture">
        <div id="movie_player"><video></video></div>
        <ytd-miniplayer-info-bar>
          <div class="ytdMiniplayerInfoBarContent" role="button">
            <div class="ytdMiniplayerInfoBarTitle" style="width:180px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis"><span class="ytAttributedStringHost">${first[1]}</span></div>
            <div class="ytdMiniplayerInfoBarSubtitleText">Playlist name</div>
            <div class="ytdMiniplayerInfoBarPlaylistIndex">1 / 2</div>
          </div>
        </ytd-miniplayer-info-bar>
        <div id="mini-viewport" style="height:56px;overflow:hidden">
          <div id="mini-queue" style="height:28px;overflow:auto">${row(first, "selected")}${row(second)}</div>
        </div>
      </div>`;
      await command("Target.activateTarget", { targetId });
      await command("Page.navigate", { url: youtube + miniPath }, page);
      const bar = 'document.querySelector("ytd-miniplayer-info-bar")';
      const title = `${bar}.querySelector(".ytAttributedStringHost")`;
      const queue = 'document.querySelector("#mini-queue")';
      const displayed = (text) => read(`${title}.textContent === ${JSON.stringify(text)}`);
      const requests = () => evaluate(worker, "shortsListFetches.length");
      const insert = (collapsed = false) =>
        read(`const main = document.querySelector("main");
        main.replaceChildren();
        main.insertAdjacentHTML("afterend", ${JSON.stringify(mini)});
        const player = document.getElementById("movie_player");
        player.getVideoData = () => window.miniVideo;
        window.miniVideo = { video_id: ${JSON.stringify(first[0])}, title: ${JSON.stringify(first[1])} };
        ${queue}.hidden = ${collapsed};
        player.querySelector("video").muted;`);
      const setPlayer = ([id, name]) =>
        read(`window.miniVideo = { video_id: ${JSON.stringify(id)}, title: ${JSON.stringify(name)} };
        window.dispatchEvent(new Event("yt-player-updated")); true`);
      await until(() => read('!!document.querySelector("main")'));
      assert.equal(await insert(), true);
      const isolated = await extensionWorld(page);
      assert.equal(
        await isolated('typeof document.getElementById("movie_player").getVideoData'),
        "undefined"
      );
      const detect = () =>
        isolated(
          `YTT.TitleDetector.detect().map(({ titleType, videoId }) => [titleType, videoId])`
        );
      assert.deepEqual(await detect(), [
        ["miniplayer", first[0]],
        ["miniplayer-queue", first[0]]
      ]);
      assert.equal(await requests(), 0);
      await clickFloating();
      await until(() => displayed("译文 " + first[1]));
      assert.deepEqual(await evaluate(worker, "shortsListFetches[0].map(({ text }) => text)"), [
        first[1],
        second[1]
      ]);
      assert.equal(
        await read(`${queue}.firstElementChild.querySelector("#video-title").textContent`),
        "译文 " + first[1]
      );
      assert.deepEqual(
        await read(`[
        ${bar}.querySelector(".ytdMiniplayerInfoBarSubtitleText").textContent,
        ${bar}.querySelector(".ytdMiniplayerInfoBarPlaylistIndex").textContent,
        getComputedStyle(${title}.parentElement).textOverflow,
        document.querySelectorAll("#mini-fixture .ytt-video-title-original-toggle").length
      ]`),
        ["Playlist name", "1 / 2", "ellipsis", 0]
      );

      const firstQueueTitle = `${queue}.firstElementChild.querySelector("#video-title")`;
      const lastQueueTitle = `${queue}.lastElementChild.querySelector("#video-title")`;
      const queueTranslated = (element, [, source]) =>
        read(`${element}.textContent === ${JSON.stringify("译文 " + source)}`);
      await read('document.querySelector("#mini-viewport").style.height = "28px"; true');
      for (const [scrollTop, element, video] of [
        [28, firstQueueTitle, first],
        [0, lastQueueTitle, second],
        [28, firstQueueTitle, first],
        [0, lastQueueTitle, second]
      ]) {
        assert.equal(
          await read(`${queue}.scrollTop = ${scrollTop}; ${queue}.scrollTop`),
          scrollTop
        );
        assert.equal(await queueTranslated(element, video), true);
        // 模拟 YouTube 向已离开裁剪区域的标题文本节点写回原文。
        await read(`${element}.firstChild.data = ${JSON.stringify(video[1])}; true`);
        await until(() => queueTranslated(element, video));
        assert.equal(await requests(), 1);
      }

      const queueMarkup = `<div id="mini-queue" style="height:28px;overflow:auto">
        ${row(first, "selected")}${row(second)}${row([third[0], second[1]])}
        ${row([second[0], third[1]])}</div>`;
      for (let i = 0; i < 3; i++) {
        await read(`new Promise((resolve) => {
          ${queue}.remove();
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        })`);
        // 在队列重新挂载前登记采样，避免观察器后来登记的恢复帧先于采样执行。
        const sampled = await read(`new Promise((resolve) => {
          const titles = () =>
            Array.from(${queue}.querySelectorAll("#video-title"), (node) => node.textContent);
          let afterObserver;
          requestAnimationFrame(() => resolve({ afterObserver, firstFrame: titles() }));
          document.querySelector("#mini-viewport").innerHTML = ${JSON.stringify(queueMarkup)};
          queueMicrotask(() => { afterObserver = titles(); });
        })`);
        const expected = ["译文 " + first[1], "译文 " + second[1], second[1], third[1]];
        assert.deepEqual(
          sampled,
          { afterObserver: expected, firstFrame: expected },
          "rebuilt queue must restore matching memory entries in the observer before the first frame"
        );
      }
      await read(`${queue}.lastElementChild.remove(); ${queue}.lastElementChild.remove(); true`);
      assert.equal(await requests(), 1);

      await read(`${queue}.lastElementChild.outerHTML = ${JSON.stringify(row(second))}; true`);
      await until(() => queueTranslated(lastQueueTitle, second));
      assert.equal(await requests(), 1);
      await read(`${lastQueueTitle}.textContent = ${JSON.stringify(third[1])};
        ${lastQueueTitle}.closest("a").href = "/watch?v=${third[0]}"; true`);
      await until(() =>
        read(`!${lastQueueTitle}.classList.contains("ytt-video-title-replacement")`)
      );
      assert.equal(await read(`${lastQueueTitle}.textContent`), third[1]);
      await read(`${queue}.lastElementChild.outerHTML = ${JSON.stringify(row(second))}; true`);
      await until(() => queueTranslated(lastQueueTitle, second));

      // 同一 URL 上播放器、标题、选中行先后变化。只匹配到完整身份时才恢复缓存。
      await setPlayer(second);
      await until(() => displayed(first[1]));
      await read(`${title}.textContent = ${JSON.stringify(second[1])}; true`);
      assert.equal(
        (await detect()).some(([type]) => type === "miniplayer"),
        false
      );
      await read(`${queue}.firstElementChild.removeAttribute("selected");
        ${queue}.lastElementChild.setAttribute("selected", ""); true`);
      await until(() => displayed("译文 " + second[1]));
      assert.equal(await read("location.pathname"), miniPath);
      assert.equal(await requests(), 1);
      await read(`${queue}.style.display = "none"; true`);
      await delay(100);
      assert.equal(await queueTranslated(firstQueueTitle, first), true);
      assert.equal(await queueTranslated(lastQueueTitle, second), true);
      await read(`${queue}.style.display = ""; true`);
      await until(() => queueTranslated(lastQueueTitle, second));
      await read(`${firstQueueTitle}.closest("a").href = "/watch?v=miniVideo05"; true`);
      await until(() => read(`${firstQueueTitle}.textContent === ${JSON.stringify(first[1])}`));
      await read(`${firstQueueTitle}.textContent = "Reused queue title"; true`);
      await until(() =>
        read(`!${firstQueueTitle}.classList.contains("ytt-video-title-replacement")`)
      );
      assert.equal(await read(`${firstQueueTitle}.textContent`), "Reused queue title");
      assert.equal(await requests(), 1);

      // 单条夹具覆盖无队列时的异步保护。真实单视频结构仍待人工验收。
      await read(`${queue}.remove(); ${title}.textContent = ${JSON.stringify(third[1])}; true`);
      await setPlayer(third);
      await delay(100);
      assert.equal(await requests(), 1);
      await evaluate(worker, "globalThis.holdShortsRequest = true; true");
      const pending = isolated("YTT.VideoTitleTranslation.translateLoaded()");
      await until(() => evaluate(worker, 'typeof globalThis.releaseShortsRequest === "function"'));
      await setPlayer(fourth);
      await read(`${title}.textContent = ${JSON.stringify(fourth[1])}; true`);
      await evaluate(worker, "globalThis.releaseShortsRequest(); true");
      await pending;
      assert.equal(await displayed(fourth[1]), true);
      assert.equal(await requests(), 2);

      await command("Page.reload", {}, page);
      await until(() => read('!!document.querySelector("main")'));
      assert.equal(await insert(true), true);
      await until(() => displayed("译文 " + first[1]));
      await until(() => queueTranslated(lastQueueTitle, second));
      await read(`${queue}.hidden = false; true`);
      await read(`${bar}.hidden = true; true`);
      await until(() => displayed(first[1]));
      await read(`${bar}.hidden = false; true`);
      await until(() => displayed("译文 " + first[1]));
      const actualWatch = "/watch?v=" + first[0] + "&list=" + playlistId;
      const watchMarkup = playbackPlaylist
        .replaceAll(currentId, first[0])
        .replaceAll("Main title", first[1]);
      const navigate = (path, markup) =>
        read(`window.dispatchEvent(new Event("yt-navigate-start"));
        history.pushState({}, "", ${JSON.stringify(path)});
        document.querySelector("main").innerHTML = ${JSON.stringify(markup)};
        window.dispatchEvent(new Event("yt-navigate-finish")); true`);
      await navigate("/", "");
      await until(() => displayed("译文 " + first[1]));
      await navigate("/feed/trending", "");
      await until(() => displayed(first[1]));
      const reloadedWorld = await extensionWorld(page);
      assert.deepEqual(await reloadedWorld("YTT.TitleDetector.detect()"), []);
      await read('document.querySelector("#mini-fixture").remove(); true');
      await navigate(watch, playback);
      assert.deepEqual(
        await reloadedWorld(`YTT.TitleDetector.detect().map(({ titleType }) => titleType)`),
        ["main", "sidebar", "sidebar"]
      );
      await navigate(actualWatch, watchMarkup);
      await until(() => read('!!document.querySelector("h1 .ytt-video-title-replacement")'));
      assert.deepEqual(
        await reloadedWorld(`YTT.TitleDetector.detect().map(({ titleType }) => titleType)`),
        ["main", "playlist-name", "playlist", "playlist"]
      );
      assert.equal(await requests(), 2);
      console.log(
        "miniplayer-titles-only: scroll, rebuild, identity, cache, races and Watch passed"
      );
      return;
    }

    if (historyTitlesOnly) {
      await command("Target.activateTarget", { targetId });
      await command("Page.navigate", { url: youtube + historyPath }, page);
      const historyTitle = "document.querySelector('h3 a[href=\"/shorts/history0003\"]')";
      const historyTranslated = `${historyTitle}?.textContent === "译文 Watched Short"`;
      await until(() => read(`!!${historyTitle}`));
      const historyWorld = await extensionWorld(page);
      assert.deepEqual(
        await historyWorld("YTT.TitleDetector.detect().map(({ originalText }) => originalText)"),
        ["Watched video", "Legacy history video", "Watched Short"]
      );
      const viewport = (width) =>
        command(
          "Emulation.setDeviceMetricsOverride",
          { width, height: 876, deviceScaleFactor: 1, mobile: false },
          page
        );
      const card = 'document.querySelector("#history-title-layout")';
      const selector = ".ytt-video-title-original-toggle";
      const readLayout = () =>
        read(`(() => {
        const card = ${card};
        const heading = card.querySelector("h3");
        const menu = card.querySelector("#menu");
        return [heading.getBoundingClientRect().width, menu.getBoundingClientRect().left];
      })()`);
      const layouts = new Map();
      for (const width of [560, 1120, 764]) {
        await viewport(width);
        layouts.set(width, await readLayout());
      }
      const placedToggle = `${card}.querySelector("#title-wrapper + button${selector}:has(+ ytd-video-meta-block)")`;
      const assertSingleToggle = async () => {
        assert.equal(
          await read(`!!${placedToggle}`),
          true,
          "toggle belongs between the title wrapper and metadata"
        );
        assert.equal(await read(`${card}.querySelectorAll(${JSON.stringify(selector)}).length`), 1);
      };
      await clickFloating();
      await until(() => read(historyTranslated));
      await assertSingleToggle();
      for (const width of [560, 1120, 764]) {
        await viewport(width);
        assert.deepEqual(await readLayout(), layouts.get(width));
        assert.equal(await read(`${placedToggle}.offsetHeight < 24`), true);
      }
      await read(`window.historyToggle = ${placedToggle}; window.historyToggle.click(); true`);
      assert.equal(
        await read(
          `window.historyToggle === ${placedToggle} && window.historyToggle.textContent === "显示译文"`
        ),
        true
      );
      assert.equal(
        await read(`${card}.querySelector("#video-title").textContent`),
        "Legacy history video"
      );
      await read("window.historyToggle.click(); true");
      assert.equal(
        await read(
          `window.historyToggle === ${placedToggle} && window.historyToggle.textContent === "查看原文"`
        ),
        true
      );
      await clickFloating();
      await assertSingleToggle();
      assert.deepEqual(await evaluate(worker, "shortsListFetches[0].map(({ text }) => text)"), [
        "Watched video",
        "Legacy history video",
        "Watched Short"
      ]);
      await command("Page.reload", {}, page);
      await until(() => read(historyTranslated));
      await assertSingleToggle();
      const legacyTitle = `${card}.querySelector("#video-title")`;
      await read(`${legacyTitle}.href = "/watch?v=history0006";
        ${legacyTitle}.textContent = "Reused history title"; true`);
      await until(() => read(`!${placedToggle}`));
      assert.equal(await read(`${legacyTitle}.textContent`), "Reused history title");
      await read(`${legacyTitle}.href = "/watch?v=history0002";
        ${legacyTitle}.textContent = "Legacy history video"; true`);
      await until(() => read(`!!${placedToggle}`));
      await assertSingleToggle();
      assert.equal(await evaluate(worker, "shortsListFetches.length"), 1);

      const featuredShort = `<ytm-shorts-lockup-view-model-v2 id="featured-short">
        <h3><a href="/shorts/chanShort01"><span>Channel Short</span></a></h3>
      </ytm-shorts-lockup-view-model-v2>`;
      const channelMarkup = '<ytd-browse page-subtype="channels"><video></video></ytd-browse>';
      await read(`window.historyToggle = ${placedToggle};
        window.dispatchEvent(new Event("yt-navigate-start"));
        history.pushState({}, "", "/@fixture/featured");
        document.querySelector("main").innerHTML = ${JSON.stringify(channelMarkup)};
        window.dispatchEvent(new Event("yt-navigate-finish")); true`);
      await until(() => read("!window.historyToggle.parentNode"));
      assert.equal(await read('document.querySelector("main video").muted'), true);
      const addShort = `document.querySelector("ytd-browse").insertAdjacentHTML("afterbegin", ${JSON.stringify(featuredShort)}); true`;
      const channelTranslated =
        'document.querySelector("#featured-short a")?.textContent === "译文 Channel Short"';
      await read(addShort);
      await clickFloating();
      await until(() => read(channelTranslated));
      await read(`document.querySelector("#featured-short").remove(); ${addShort}`);
      await until(() => read(channelTranslated));
      assert.equal(await evaluate(worker, "shortsListFetches.length"), 2);
      console.log("history-titles-only: mixed history and channel Home Shorts passed");
      return;
    }

    const homeShortsHtml = `
      <style>
        :root { --yt-spec-text-primary: rgb(15, 15, 15); }
        :root[dark] { --yt-spec-text-primary: rgb(241, 241, 241); }
        video { height: 16px; }
        h2, h3 { margin: 4px 0; }
        h3.shortsLockupViewModelHostMetadataTitle a {
          color: var(--yt-spec-text-primary);
          font-size: 14px;
          font-weight: 500;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      </style>
      <video id="home-video"></video>
      <ytd-rich-item-renderer id="home-normal">
        <div id="content"><yt-lockup-view-model><yt-lockup-metadata-view-model>
          <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=homeNorm001">Home Normal Video</a></h3>
        </yt-lockup-metadata-view-model></yt-lockup-view-model></div>
      </ytd-rich-item-renderer>
      <ytd-rich-section-renderer id="home-shorts-section">
        <div id="content">
          <ytd-rich-shelf-renderer is-shorts>
            <h2><span id="title">Shorts</span></h2>
            <ytd-rich-item-renderer id="home-short-1">
              <div id="content">
                <ytm-shorts-lockup-view-model-v2>
                  <ytm-shorts-lockup-view-model>
                    <a class="shortsLockupViewModelHostEndpoint reel-item-endpoint" href="/shorts/sharedSh001" aria-hidden="true"><span>Thumb Overlay</span></a>
                    <div class="shortsLockupViewModelHostOutsideMetadata">
                      <h3 class="shortsLockupViewModelHostMetadataTitle">
                        <a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/sharedSh001" title="Shared Viral Short">
                          <span>Shared Viral Short</span>
                        </a>
                      </h3>
                      <div class="shortsLockupViewModelHostMetadataSubhead"><span>2.5M views</span></div>
                    </div>
                  </ytm-shorts-lockup-view-model>
                </ytm-shorts-lockup-view-model-v2>
              </div>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="home-short-2">
              <div id="content">
                <ytm-shorts-lockup-view-model-v2>
                  <ytm-shorts-lockup-view-model>
                    <div class="shortsLockupViewModelHostOutsideMetadata">
                      <h3 class="shortsLockupViewModelHostMetadataTitle" title="Truncated Short Full Title">
                        <a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/homeShrt002">
                          <span>Truncated Short...</span>
                        </a>
                      </h3>
                    </div>
                  </ytm-shorts-lockup-view-model>
                </ytm-shorts-lockup-view-model-v2>
              </div>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="home-short-3">
              <div id="content">
                <ytd-rich-grid-slim-media>
                  <h3><a id="video-title-link" href="/shorts/homeSlim003"><span id="video-title">Home Slim Short</span></a></h3>
                </ytd-rich-grid-slim-media>
              </div>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="home-short-collapsed" hidden>
              <div id="content">
                <ytm-shorts-lockup-view-model-v2>
                  <ytm-shorts-lockup-view-model>
                    <h3 class="shortsLockupViewModelHostMetadataTitle">
                      <a class="shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/homeExp0004"><span>Expanded Short</span></a>
                    </h3>
                  </ytm-shorts-lockup-view-model>
                </ytm-shorts-lockup-view-model-v2>
              </div>
            </ytd-rich-item-renderer>
            <ytd-ad-slot-renderer id="home-short-ad">
              <ytm-shorts-lockup-view-model-v2>
                <h3 class="shortsLockupViewModelHostMetadataTitle">
                  <a class="shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/adShort0001"><span>Ad Short</span></a>
                </h3>
              </ytm-shorts-lockup-view-model-v2>
            </ytd-ad-slot-renderer>
            <ytd-rich-item-renderer id="home-short-invalid">
              <ytm-shorts-lockup-view-model-v2>
                <h3 class="shortsLockupViewModelHostMetadataTitle">
                  <a class="shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/bad"><span>Bad ID Short</span></a>
                </h3>
              </ytm-shorts-lockup-view-model-v2>
            </ytd-rich-item-renderer>
          </ytd-rich-shelf-renderer>
        </div>
      </ytd-rich-section-renderer>
    `;

    // 1. 首页 /：混排检测、共享批量额度、深浅色样式同步、展开加载不自动发请求、覆盖与原文切换、隐藏首页 Shorts
    await command("Page.navigate", { url: youtube + "/" }, page);
    await until(() => read('!!document.querySelector("ytd-rich-grid-renderer")'));
    await read(`(() => {
      document.querySelector("ytd-rich-grid-renderer").innerHTML = ${JSON.stringify(homeShortsHtml)};
      return true;
    })()`);
    assert.equal(await read('document.querySelector("#home-video").muted'), true, "Home video stays muted");

    const isolated = await extensionWorld(page);
    const homeDetected = await isolated(
      "YTT.TitleDetector.detect().map(({ titleType, videoId, originalText }) => ({ titleType, videoId, originalText }))"
    );
    assert.deepEqual(homeDetected, [
      { titleType: "card", videoId: "homeNorm001", originalText: "Home Normal Video" },
      { titleType: "shorts", videoId: "sharedSh001", originalText: "Shared Viral Short" },
      { titleType: "shorts", videoId: "homeShrt002", originalText: "Truncated Short Full Title" },
      { titleType: "shorts", videoId: "homeSlim003", originalText: "Home Slim Short" }
    ]);

    // 共享额度 10：向首页动态补充 7 个额外普通视频后共 11 个可见标题（8 普通 + 3 Shorts），验证共用 10 个额度并延后 1 个
    await read(`(() => {
      const grid = document.querySelector("ytd-rich-grid-renderer");
      for (let i = 1; i <= 7; i++) {
        const item = document.createElement("ytd-rich-item-renderer");
        item.className = "extra-normal";
        item.innerHTML = '<div id="content"><yt-lockup-view-model><yt-lockup-metadata-view-model><h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=extraNorm0' + i + '">Extra Normal ' + i + '</a></h3></yt-lockup-metadata-view-model></yt-lockup-view-model></div>';
        grid.append(item);
      }
      return true;
    })()`);
    const homeSummary1 = await isolated("YTT.VideoTitleTranslation.translateLoaded()");
    assert.equal(homeSummary1.detected, 11);
    assert.equal(homeSummary1.applied, 10);
    assert.equal(homeSummary1.deferred, 1);
    assert.equal(
      await read('document.querySelectorAll(".ytt-video-title-translation").length'),
      0
    );
    assert.equal(
      await read('document.querySelector("#home-short-1 h3 a span")?.textContent'),
      "译文 Shared Viral Short"
    );
    assert.equal(
      await read('document.querySelector("#home-short-2 h3 a span")?.textContent'),
      "译文 Truncated Short Full Title"
    );

    // 验证浅/深色下原生标题文字颜色保持原生样式（无双显附加行）
    const lightColor = await read(
      'getComputedStyle(document.querySelector("#home-short-1 h3 a span")).color'
    );
    assert.equal(lightColor, "rgb(15, 15, 15)");
    await read('document.documentElement.setAttribute("dark", ""); true');
    await until(
      async () =>
        (await read(
          'getComputedStyle(document.querySelector("#home-short-1 h3 a span")).color'
        )) === "rgb(241, 241, 241)"
    );
    await read('document.documentElement.removeAttribute("dark"); true');

    // 展开 Shorts 区域与动态追加卡片：不得自动发翻译请求
    const fetchesBeforeExpand = await evaluate(worker, "shortsListFetches.length");
    await read(`(() => {
      document.querySelector("#home-short-collapsed").removeAttribute("hidden");
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(
      await evaluate(worker, "shortsListFetches.length"),
      fetchesBeforeExpand,
      "expanding uncached Shorts must not auto-call model"
    );

    // 验证替换模式下保留原生 href 及查看原文/显示译文切换
    await evaluate(
      worker,
      `(async () => {
        await chrome.storage.local.set({ titleBatchSize: 20 });
        for (const tab of await chrome.tabs.query({})) {
          chrome.tabs.sendMessage(tab.id, { type: YTT.Messages.VIDEO_TITLE_SETTINGS_CHANGED }).catch(() => {});
        }
      })()`
    );
    assert.equal(
      await read('document.querySelector("#home-short-1 h3 a")?.getAttribute("href")'),
      "/shorts/sharedSh001"
    );
    assert.equal(
      await read('document.querySelector("#home-short-1 .ytt-video-title-original-toggle")?.textContent'),
      "查看原文"
    );
    await read('document.querySelector("#home-short-1 .ytt-video-title-original-toggle").click(); true');
    assert.equal(
      await read('document.querySelector("#home-short-1 h3 a span")?.textContent'),
      "Shared Viral Short"
    );
    assert.equal(
      await read('document.querySelector("#home-short-1 .ytt-video-title-original-toggle")?.textContent'),
      "显示译文"
    );
    await read('document.querySelector("#home-short-1 .ytt-video-title-original-toggle").click(); true');
    assert.equal(
      await read('document.querySelector("#home-short-1 h3 a span")?.textContent'),
      "译文 Shared Viral Short"
    );

    // 测试「隐藏首页 Shorts」：隐藏后不参与检测与翻译，不重新显示，取消隐藏后自动恢复缓存
    await read('document.querySelectorAll(".extra-normal").forEach((n) => n.remove()); true');
    await evaluate(
      worker,
      `(async () => {
        await chrome.storage.local.set({ hideYouTubeHomeShorts: true });
        for (const tab of await chrome.tabs.query({})) {
          chrome.tabs.sendMessage(tab.id, { type: YTT.Messages.YOUTUBE_INTERFACE_SETTINGS_CHANGED }).catch(() => {});
        }
      })()`
    );
    await until(
      async () =>
        (await read('getComputedStyle(document.querySelector("#home-shorts-section")).display')) ===
        "none"
    );
    const detectedWhileHidden = await isolated(
      "YTT.TitleDetector.detect().map(({ videoId }) => videoId)"
    );
    assert.deepEqual(detectedWhileHidden, ["homeNorm001"]);
    const fetchesBeforeHiddenRun = await evaluate(worker, "shortsListFetches.length");
    await isolated("YTT.VideoTitleTranslation.translateLoaded()");
    assert.equal(
      await evaluate(worker, "shortsListFetches.length"),
      fetchesBeforeHiddenRun,
      "hidden Shorts must not trigger translation"
    );
    assert.equal(
      await read('getComputedStyle(document.querySelector("#home-shorts-section")).display'),
      "none",
      "translation must not unhide hidden Shorts shelf"
    );

    // 取消隐藏首页 Shorts
    await evaluate(
      worker,
      `(async () => {
        await chrome.storage.local.set({ hideYouTubeHomeShorts: false });
        for (const tab of await chrome.tabs.query({})) {
          chrome.tabs.sendMessage(tab.id, { type: YTT.Messages.YOUTUBE_INTERFACE_SETTINGS_CHANGED }).catch(() => {});
        }
      })()`
    );
    await until(
      async () =>
        (await read('getComputedStyle(document.querySelector("#home-shorts-section")).display')) !==
        "none"
    );

    // 1b. 首页服务端截断（…）与含 Emoji/韩语/同语 Shorts 卡片：全部正确识别、翻译、切换、防重挂、刷新零请求恢复且与完整标题缓存隔离
    await read(`(() => {
      const shelf = document.querySelector("#home-shorts-section ytd-rich-shelf-renderer");
      const wrap = document.createElement("div");
      wrap.innerHTML = \`
        <ytd-rich-item-renderer id="home-short-ko-ellipsis">
          <div id="content">
            <ytm-shorts-lockup-view-model-v2>
              <ytm-shorts-lockup-view-model>
                <div class="shortsLockupViewModelHostOutsideMetadata">
                  <h3 class="shortsLockupViewModelHostMetadataTitle">
                    <a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/homeKoEl001" title="확신의 상견례 프리패스 상 베스티 혜령 🔥…">
                      <span>확신의 상견례 프리패스 상 베스티 혜령 🔥…</span>
                    </a>
                  </h3>
                  <div class="shortsLockupViewModelHostMetadataSubhead"><span>14万次观看</span></div>
                </div>
              </ytm-shorts-lockup-view-model>
            </ytm-shorts-lockup-view-model-v2>
          </div>
        </ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="home-short-dots-only">
          <div id="content">
            <ytm-shorts-lockup-view-model-v2>
              <ytm-shorts-lockup-view-model>
                <h3 class="shortsLockupViewModelHostMetadataTitle">
                  <a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/homeDots009" title="…"><span>…</span></a>
                </h3>
              </ytm-shorts-lockup-view-model>
            </ytm-shorts-lockup-view-model-v2>
          </div>
        </ytd-rich-item-renderer>
      \`;
      while (wrap.firstElementChild) {
        shelf.append(wrap.firstElementChild);
      }
      return true;
    })()`);
    const ellipsisSummary1 = await isolated("YTT.VideoTitleTranslation.translateLoaded()");
    assert.equal(ellipsisSummary1.failed, 0);
    assert.equal(
      await read('document.querySelector("#home-short-ko-ellipsis h3 a span")?.textContent'),
      "译文 확신의 상견례 프리패스 상 베스티 혜령 🔥…"
    );
    assert.equal(
      await read('document.querySelectorAll("#home-short-ko-ellipsis .ytt-video-title-original-toggle").length'),
      1
    );
    assert.equal(
      await read('document.querySelector("#home-short-dots-only h3 a span")?.textContent'),
      "…"
    );
    await read('document.querySelector("#home-short-ko-ellipsis .ytt-video-title-original-toggle").click(); true');
    assert.equal(
      await read('document.querySelector("#home-short-ko-ellipsis h3 a span")?.textContent'),
      "확신의 상견례 프리패스 상 베스티 혜령 🔥…"
    );
    await read('document.querySelector("#home-short-ko-ellipsis .ytt-video-title-original-toggle").click(); true');
    assert.equal(
      await read('document.querySelector("#home-short-ko-ellipsis h3 a span")?.textContent'),
      "译文 확신의 상견례 프리패스 상 베스티 혜령 🔥…"
    );
    const fetchesBeforeEllipsisRepeat = await evaluate(worker, "shortsListFetches.length");
    const ellipsisSummary2 = await isolated("YTT.VideoTitleTranslation.translateLoaded()");
    assert.equal(ellipsisSummary2.applied, 0);
    assert.equal(
      await read('document.querySelectorAll("#home-short-ko-ellipsis .ytt-video-title-original-toggle").length'),
      1,
      "repeat click must not mount duplicate toggle button"
    );
    assert.equal(
      await evaluate(worker, "shortsListFetches.length"),
      fetchesBeforeEllipsisRepeat,
      "repeat click on translated ellipsis Short must not re-fetch"
    );
    // 同 videoId 动态重建同原文卡片时零模型请求恢复缓存；若变为不同完整标题则不发生串位缓存命中
    await read(`(() => {
      const shelf = document.querySelector("#home-shorts-section ytd-rich-shelf-renderer");
      document.querySelector("#home-short-ko-ellipsis")?.remove();
      const rebuilt = document.createElement("ytd-rich-item-renderer");
      rebuilt.id = "home-short-ko-ellipsis-rebuilt";
      rebuilt.innerHTML = \`
        <div id="content">
          <ytm-shorts-lockup-view-model-v2>
            <ytm-shorts-lockup-view-model>
              <div class="shortsLockupViewModelHostOutsideMetadata">
                <h3 class="shortsLockupViewModelHostMetadataTitle">
                  <a class="shortsLockupViewModelHostEndpoint shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/homeKoEl001" title="확신의 상견례 프리패스 상 베스티 혜령 🔥…">
                    <span>확신의 상견례 프리패스 상 베스티 혜령 🔥…</span>
                  </a>
                </h3>
              </div>
            </ytm-shorts-lockup-view-model>
          </ytm-shorts-lockup-view-model-v2>
        </div>\`;
      shelf.append(rebuilt);
      return true;
    })()`);
    await until(() =>
      read(
        'document.querySelector("#home-short-ko-ellipsis-rebuilt h3 a span")?.textContent === "译文 확신의 상견례 프리패스 상 베스티 혜령 🔥…"'
      )
    );
    assert.equal(
      await evaluate(worker, "shortsListFetches.length"),
      fetchesBeforeEllipsisRepeat,
      "rebuilt ellipsis Short must restore from cache without calling model"
    );
    const fullLookupResult = await isolated(`chrome.runtime.sendMessage({
      type: YTT.Messages.LOOKUP_VIDEO_TITLES,
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
      targetLanguage: "zh-CN",
      itemsToTranslate: [{ id: "title-0", videoId: "homeKoEl001", text: "확신의 상견례 프리패스 상 베스티 혜령 🔥 #베스티 #쇼츠" }]
    })`);
    assert.deepEqual(
      fullLookupResult?.data?.translations,
      [],
      "truncated homepage Short cache entry must not pollute full-title lookup for the same videoId"
    );

    // 2. 我的页面 /feed/you：SPA 导航、历史记录横向滚动容器、跨页复用同 videoId 缓存（0 次新请求）+ 新 Shorts 翻译
    const fetchesBeforeYou = await evaluate(worker, "shortsListFetches.length");
    await read(`(() => {
      window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", "/feed/you");
      document.body.innerHTML = \`
        <video id="you-video"></video>
        <ytd-browse page-subtype="you">
          <yt-horizontal-list-renderer style="display:block;width:400px;overflow:hidden">
            <div id="scroll-container" style="display:flex;width:400px;overflow:hidden">
              <div id="items" style="display:flex;gap:16px">
                <div style="min-width:220px" id="you-normal">
                  <yt-lockup-view-model><yt-lockup-metadata-view-model>
                    <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=youNorm0001">You Normal History</a></h3>
                  </yt-lockup-metadata-view-model></yt-lockup-view-model>
                </div>
                <div style="min-width:220px" id="you-cached-short">
                  <ytm-shorts-lockup-view-model-v2>
                    <ytm-shorts-lockup-view-model>
                      <h3 class="shortsLockupViewModelHostMetadataTitle">
                        <a class="shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/sharedSh001"><span>Shared Viral Short</span></a>
                      </h3>
                    </ytm-shorts-lockup-view-model>
                  </ytm-shorts-lockup-view-model-v2>
                </div>
                <div style="min-width:220px" id="you-offscreen-short">
                  <ytd-grid-video-renderer>
                    <a id="video-title" href="/shorts/youHist0002">You Horizontal Short</a>
                  </ytd-grid-video-renderer>
                </div>
              </div>
            </div>
          </yt-horizontal-list-renderer>
        </ytd-browse>
      \`;
      window.dispatchEvent(new Event("yt-navigate-finish"));
      return true;
    })()`);
    assert.equal(await read('document.querySelector("#you-video").muted'), true, "/feed/you video stays muted");
    await until(() =>
      read(
        'document.querySelector("#you-cached-short h3 a span")?.textContent === "译文 Shared Viral Short"'
      )
    );
    assert.equal(
      await evaluate(worker, "shortsListFetches.length"),
      fetchesBeforeYou,
      "cross-page Shorts cache restore on /feed/you must not call model"
    );
    const youSummary = await isolated("YTT.VideoTitleTranslation.translateLoaded()");
    assert.equal(youSummary.detected, 3);
    assert.equal(youSummary.applied, 2);
    assert.equal(
      await read('document.querySelector("#you-offscreen-short a#video-title")?.textContent'),
      "译文 You Horizontal Short"
    );

    // 3. 订阅页面 /feed/subscriptions：SPA 导航、混排翻译、节点复用迟到响应保护、刷新缓存恢复
    const fetchesBeforeSubs = await evaluate(worker, "shortsListFetches.length");
    await read(`(() => {
      window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", "/feed/subscriptions");
      document.body.innerHTML = \`
        <video id="subs-video"></video>
        <ytd-browse page-subtype="subscriptions">
          <ytd-rich-grid-renderer>
            <ytd-rich-item-renderer id="sub-normal">
              <yt-lockup-view-model><yt-lockup-metadata-view-model>
                <h3><a class="ytLockupMetadataViewModelTitle" href="/watch?v=subNorm0001">Sub Normal Video</a></h3>
              </yt-lockup-metadata-view-model></yt-lockup-view-model>
            </ytd-rich-item-renderer>
            <ytd-rich-shelf-renderer is-shorts>
              <ytd-rich-item-renderer id="sub-cached-short">
                <ytm-shorts-lockup-view-model-v2>
                  <ytm-shorts-lockup-view-model>
                    <h3 class="shortsLockupViewModelHostMetadataTitle">
                      <a class="shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/sharedSh001"><span>Shared Viral Short</span></a>
                    </h3>
                  </ytm-shorts-lockup-view-model>
                </ytm-shorts-lockup-view-model-v2>
              </ytd-rich-item-renderer>
            </ytd-rich-shelf-renderer>
            <ytd-reel-shelf-renderer>
              <ytd-reel-item-renderer id="sub-reused-short">
                <a href="/shorts/subReuse001"><span id="video-title">Original Reused Short</span></a>
              </ytd-reel-item-renderer>
            </ytd-reel-shelf-renderer>
          </ytd-rich-grid-renderer>
        </ytd-browse>
      \`;
      window.dispatchEvent(new Event("yt-navigate-finish"));
      return true;
    })()`);
    assert.equal(await read('document.querySelector("#subs-video").muted'), true, "/feed/subscriptions video stays muted");
    await until(() =>
      read(
        'document.querySelector("#sub-cached-short h3 a span")?.textContent === "译文 Shared Viral Short"'
      )
    );
    assert.equal(
      await evaluate(worker, "shortsListFetches.length"),
      fetchesBeforeSubs,
      "cross-page Shorts cache restore on /feed/subscriptions must not call model"
    );

    // 模拟请求在途期间 DOM 节点复用为另一条 Short：迟到响应必须被丢弃，不污染新卡片
    await evaluate(worker, "globalThis.holdShortsRequest = true; true");
    const pendingSubsTranslate = isolated("YTT.VideoTitleTranslation.translateLoaded()");
    await until(() => evaluate(worker, 'typeof globalThis.releaseShortsRequest === "function"'));
    await read(`(() => {
      const link = document.querySelector("#sub-reused-short a");
      link.setAttribute("href", "/shorts/subFresh002");
      link.querySelector("#video-title").textContent = "Fresh Reused Short";
      return true;
    })()`);
    await evaluate(worker, "globalThis.releaseShortsRequest(); globalThis.releaseShortsRequest = null; true");
    await pendingSubsTranslate;
    assert.equal(
      await read('document.querySelector("#sub-reused-short #video-title")?.textContent'),
      "Fresh Reused Short",
      "stale response for recycled Shorts node must be discarded"
    );
    assert.equal(
      await read('document.querySelector("#sub-normal a.ytLockupMetadataViewModelTitle")?.textContent'),
      "译文 Sub Normal Video"
    );

    // 4. 非目标页面 /feed/playlists：不得识别 Shorts 卡片
    await read(`(() => {
      window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", "/feed/playlists");
      document.body.innerHTML = \`
        <ytd-browse page-subtype="playlists">
          <ytm-shorts-lockup-view-model-v2>
            <h3 class="shortsLockupViewModelHostMetadataTitle">
              <a class="shortsLockupViewModelHostOutsideMetadataEndpoint" href="/shorts/sharedSh001"><span>Shared Viral Short</span></a>
            </h3>
          </ytm-shorts-lockup-view-model-v2>
        </ytd-browse>
      \`;
      window.dispatchEvent(new Event("yt-navigate-finish"));
      return true;
    })()`);
    assert.deepEqual(
      await isolated("YTT.TitleDetector.detect().map((r) => r.videoId)"),
      [],
      "/feed/playlists must not detect Shorts cards"
    );

    console.log("shorts-list-titles-only: OK");
    return;
  }

  if (process.argv.includes("--shorts-description-only")) {
    await evaluate(
      worker,
      `(async () => {
        const fixture = crypto.randomUUID();
        await chrome.storage.local.set({
          apiKey: fixture,
          modelId: YTT.Constants.DEEPSEEK_MODEL_ID,
          targetLanguage: "zh-CN",
          translateVideoDescription: true,
          cacheEnabled: true,
          cacheTitles: true,
          commentTargetLanguage: "zh-CN"
        });
        globalThis.shortsDescFetches = [];
        globalThis.failShortsComment = false;
        globalThis.holdShortsDesc = false;
        globalThis.releaseShortsDesc = null;
        globalThis.fetch = async (url, options) => {
          const body = JSON.parse(options.body);
          const payload = JSON.parse(body.messages[1].content);
          if (payload.itemsToTranslate) {
            const items = payload.itemsToTranslate;
            const kind = items[0]?.id?.startsWith("description-") ? "description" : "title";
            shortsDescFetches.push({ kind, items });
            if (globalThis.holdShortsDesc && kind === "description") {
              globalThis.holdShortsDesc = false;
              await new Promise((resolve) => {
                globalThis.releaseShortsDesc = resolve;
              });
            }
            return Response.json({
              choices: [{
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    translations: items.map(({ id, text }) =>
                      kind === "title"
                        ? { id, translation: "译文 " + text }
                        : { id, translatedText: "译文 " + text }
                    )
                  })
                }
              }]
            });
          }
          shortsDescFetches.push({ kind: "comment", text: payload.text });
          if (globalThis.failShortsComment) {
            return new Response("error", { status: 500 });
          }
          return Response.json({
            choices: [{
              finish_reason: "stop",
              message: { content: JSON.stringify({ translatedText: "评论译文 " + payload.text }) }
            }]
          });
        };
      })()`
    );

    const shortsHtml = ({
      videoId,
      bottomTitle,
      bottomAriaLabel = "",
      panelExpanded = false,
      panelTitle = bottomTitle,
      panelBody = "",
      panelBodyInExpanded = false,
      panelSnippetCollapsed = false,
      commentsOpen = false,
      commentText = "Great Short!",
      watchWhileMode = panelExpanded || commentsOpen
    }) => `
      <style>
        ytd-shorts, ytd-reel-video-renderer, yt-reel-player-overlay-view-model,
        yt-reel-metapanel-view-model, yt-shorts-video-title-view-model,
        ytd-engagement-panel-section-list-renderer, ytd-structured-description-content-renderer,
        yt-video-title-header-view-model, ytd-expandable-video-description-body-renderer,
        ytd-text-inline-expander, ytd-comments { display: block; }
        ytd-structured-description-content-renderer > #items { display: flex; flex-direction: column; }
        ytd-expandable-video-description-body-renderer {
          background: rgba(0, 0, 0, 0.05);
          border-radius: 12px;
          margin: 12px 16px;
          padding: 12px;
        }
        #factoids { margin: 0 16px 8px; padding: 0 12px; }
        video { height: 16px; }
        .preloaded-offscreen { position: absolute; top: 1400px; left: 0; width: 320px; height: 200px; }
        .bottom-wrap { background: #000; color: rgb(255, 255, 255); }
        h1.ytShortsVideoTitleViewModelShortsVideoTitle {
          color: rgb(255, 255, 255);
          font-size: 14px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          margin: 4px 0;
        }
      </style>
      <ytd-shorts>
        <video id="shorts-player"></video>
        <div class="reel-video-in-sequence-new preloaded-offscreen" id="preloaded-seq">
          <div id="reel-overlay-container">
            <ytd-reel-video-renderer id="preloaded-renderer">
              <yt-reel-metapanel-view-model>
                <yt-shorts-video-title-view-model>
                  <h1 class="ytShortsVideoTitleViewModelShortsVideoTitle" aria-label="Preloaded Next Short">
                    <span class="ytAttributedStringHost">Preloaded Next Short</span>
                  </h1>
                </yt-shorts-video-title-view-model>
              </yt-reel-metapanel-view-model>
            </ytd-reel-video-renderer>
          </div>
        </div>
        <div class="reel-video-in-sequence-new" id="active-seq">
          <div id="reel-overlay-container">
            <ytd-reel-video-renderer id="reel-video-renderer">
              <div id="experiment-overlay">
                <ytd-reel-player-overlay-renderer-cow class="${watchWhileMode ? "ytdReelPlayerOverlayRendererIsWatchWhileMode ytdReelPlayerOverlayRendererExtractOverlay" : "ytdReelPlayerOverlayRendererExtractOverlay ytdReelPlayerOverlayRendererExtractActionBar"}">
                  <yt-reel-player-overlay-view-model class="${watchWhileMode ? "ytReelPlayerOverlayViewModelHostExtractOverlay" : "ytReelPlayerOverlayViewModelHostExtractOverlay ytReelPlayerOverlayViewModelHostExtractActionBar"}">
                    <div class="ytReelPlayerOverlayViewModelMetadataContainer bottom-wrap">
                      <yt-reel-channel-bar-view-model><a id="channel-name">@Hearts2Hearts</a></yt-reel-channel-bar-view-model>
                      <div class="ytReelPlayerOverlayViewModelMetadataContainerMetapanel">
                        <yt-reel-metapanel-view-model>
                          <div class="ytReelMetapanelViewModelMetapanelItem">
                            <yt-shorts-video-title-view-model>
                              <h1
                                id="bottom-title"
                                role="link"
                                tabindex="0"
                                ${bottomAriaLabel ? `aria-label="${bottomAriaLabel}"` : ""}
                                class="ytShortsVideoTitleViewModelShortsVideoTitle ${watchWhileMode ? "ytShortsVideoTitleViewModelShortsVideoTitleLarge" : ""}"
                                style="--yt-shorts-video-title-max-lines: 1;"
                              >${bottomTitle}</h1>
                            </yt-shorts-video-title-view-model>
                          </div>
                        </yt-reel-metapanel-view-model>
                      </div>
                    </div>
                  </yt-reel-player-overlay-view-model>
                </ytd-reel-player-overlay-renderer-cow>
              </div>
            </ytd-reel-video-renderer>
          </div>
        </div>
        <div id="shorts-panel-container">
          <div id="anchored-panel">
            <ytd-engagement-panel-section-list-renderer
              id="desc-panel"
              target-id="engagement-panel-structured-description"
              visibility="${panelExpanded ? "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED" : "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"}"
              ${panelExpanded ? "" : "hidden"}
            >
              <div id="content">
                <ytd-structured-description-content-renderer>
                  <div id="items">
                    <yt-video-title-header-view-model>
                      <h2 class="ytVideoTitleHeaderViewModelTitle" id="panel-title">${panelTitle}</h2>
                    </yt-video-title-header-view-model>
                    <div id="channel-name">Hearts2Hearts</div>
                    <div id="factoids"><factoid-renderer>12K Likes · 300K Views · Nov 26, 2026</factoid-renderer></div>
                    <ytd-expandable-video-description-body-renderer>
                      <ytd-text-inline-expander id="inline-expander">
                        <div id="snippet" ${panelBodyInExpanded ? "hidden" : ""}>
                          <span id="snippet-text">
                            <yt-formatted-string id="formatted-snippet-text">${panelBodyInExpanded ? "" : panelBody}</yt-formatted-string>
                          </span>
                        </div>
                        <div id="expanded" ${panelBodyInExpanded ? "" : "hidden"}>
                          <yt-attributed-string id="expanded-body">${panelBodyInExpanded ? panelBody : ""}</yt-attributed-string>
                        </div>
                        <button id="expand" ${panelSnippetCollapsed ? "" : "hidden"}>...more</button>
                      </ytd-text-inline-expander>
                    </ytd-expandable-video-description-body-renderer>
                    <ytd-video-description-music-section-renderer><span>Original Song Title</span></ytd-video-description-music-section-renderer>
                  </div>
                </ytd-structured-description-content-renderer>
              </div>
            </ytd-engagement-panel-section-list-renderer>
            <ytd-engagement-panel-section-list-renderer
              id="comment-panel"
              target-id="engagement-panel-comments-section"
              visibility="${commentsOpen ? "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED" : "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"}"
              ${commentsOpen ? "" : "hidden"}
            >
              <ytd-comments>
                <ytd-comment-view-model data-fixture-comment="c1" style="display:block;min-height:24px">
                  <a id="published-time-text" href="/watch?v=${videoId}&amp;lc=c1">1 day ago</a>
                  <div id="content-text">${commentText}</div>
                </ytd-comment-view-model>
              </ytd-comments>
            </ytd-engagement-panel-section-list-renderer>
          </div>
        </div>
      </ytd-shorts>
    `;

    const clickFloatingButton = async () => {
      const { x, y } = await read(`(() => {
        const rect = document.querySelector("ytt-page-translation-button").getBoundingClientRect();
        return { x: rect.x + 26, y: rect.y + 26 };
      })()`);
      for (const type of ["mousePressed", "mouseReleased"]) {
        await command("Input.dispatchMouseEvent", { x, y, type, button: "left", clickCount: 1 }, page);
      }
    };

    // 1. 真实样本 /shorts/G3x54fzQRgc（无 is-active / 无 video-id、h1 标题、评论与说明面板均关闭）
    // 点击真实悬浮按钮即可翻译底部标题，不得误报「请先打开 Shorts 评论面板」
    await command("Page.navigate", { url: youtube + "/shorts/G3x54fzQRgc" }, page);
    await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
    await read(`(() => {
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "G3x54fzQRgc",
          bottomTitle:
            '<span class="ytAttributedStringHost ytAttributedStringWhiteSpacePreWrap ytAttributedStringLinkInheritColor" dir="auto" role="text">하츄들도 눈 감고 맞혀보세요</span>',
          bottomAriaLabel: "하츄들도 눈 감고 맞혀보세요",
          panelExpanded: false,
          panelTitle: '<span class="ytAttributedStringHost">하츄들도 눈 감고 맞혀보세요</span>',
          panelBody:
            '<span dir="auto" class="style-scope yt-formatted-string">하츄들도 눈 감고 맞혀보세요\n\n</span><a id="body-tag" href="/hashtag/hearts2hearts">#hearts2hearts</a>'
        })
      )};
      return true;
    })()`);
    assert.equal(await read('document.querySelector("#shorts-player").muted'), true, "Shorts video starts muted");

    const isolated = await extensionWorld(page);
    await clickFloatingButton();
    await until(() =>
      read('document.querySelector("#bottom-title")?.textContent.includes("译文 하츄들도 눈 감고 맞혀보세요")')
    );
    // 确认预加载非视口 Short 未被翻译，原生样式与底部零额外按钮保持完好
    assert.equal(
      await read('document.querySelector("#preloaded-renderer h1")?.textContent.trim()'),
      "Preloaded Next Short"
    );
    assert.equal(
      await read('getComputedStyle(document.querySelector("#bottom-title")).color'),
      "rgb(255, 255, 255)"
    );
    assert.equal(await read('document.querySelectorAll("#active-seq button").length'), 0);

    // 2. 随后打开独立右侧说明面板（模拟 ExtractOverlay -> IsWatchWhileMode 布局切换）：
    // 顶部现代 h2 标题与仅包含同文 + 话题标签的 #formatted-snippet-text 直接复用标题译文，0 次新请求，保留话题链接与换行
    const fetchesAfterBottom = await evaluate(worker, "shortsDescFetches.length");
    assert.equal(fetchesAfterBottom, 1);
    await read(`(() => {
      const panel = document.querySelector("#desc-panel");
      panel.removeAttribute("hidden");
      panel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
      document.querySelector("ytd-reel-player-overlay-renderer-cow").className =
        "ytdReelPlayerOverlayRendererIsWatchWhileMode ytdReelPlayerOverlayRendererExtractOverlay";
      return true;
    })()`);
    await until(() =>
      read('document.querySelector("#panel-title")?.textContent.includes("译文 하츄들도 눈 감고 맞혀보세요")')
    );
    await until(() =>
      read('document.querySelector("#formatted-snippet-text")?.textContent.includes("译文 하츄들도 눈 감고 맞혀보세요")')
    );
    assert.equal(
      await evaluate(worker, "shortsDescFetches.length"),
      fetchesAfterBottom,
      "compatible title-duplicate author body and panel h2 must reuse title translation with 0 extra requests"
    );
    assert.equal(
      await read('document.querySelector("#body-tag")?.getAttribute("href")'),
      "/hashtag/hearts2hearts"
    );
    assert.equal(await read('document.querySelector("#desc-panel #channel-name")?.textContent'), "Hearts2Hearts");
    assert.equal(
      await read('document.querySelector("#desc-panel #factoids")?.textContent'),
      "12K Likes · 300K Views · Nov 26, 2026"
    );
    assert.equal(
      await read('document.querySelector("ytd-video-description-music-section-renderer")?.textContent'),
      "Original Song Title"
    );

    // 3. 右侧说明面板统一「查看原文」/「显示译文」位于简介容器正下方（左对齐、不占顶部标题空间），同步切换面板 h2、正文与底部 h1，0 次模型请求
    assert.equal(
      await read('document.querySelectorAll("#desc-panel .ytt-shorts-description-toggle").length'),
      1
    );
    assert.equal(
      await read('document.querySelector("#desc-panel ytd-expandable-video-description-body-renderer")?.nextElementSibling?.classList.contains("ytt-shorts-description-toggle")'),
      true,
      "toggle must be mounted directly after ytd-expandable-video-description-body-renderer"
    );
    assert.equal(
      await read('document.querySelector("#desc-panel yt-video-title-header-view-model .ytt-shorts-description-toggle")'),
      null,
      "toggle must NOT be inside top title header"
    );
    assert.equal(
      await read('document.querySelector("#desc-panel .ytt-shorts-description-toggle")?.textContent'),
      "查看原文"
    );
    // 验证实际垂直间距为 4px（未与原生 margin-bottom: 12px 叠加）且按钮文字与灰色简介内正文左对齐，深浅色可读
    const shortMetrics = await read(`(() => {
      const box = document.querySelector("#desc-panel ytd-expandable-video-description-body-renderer").getBoundingClientRect();
      const text = document.querySelector("#formatted-snippet-text").getBoundingClientRect();
      const btn = document.querySelector("#desc-panel .ytt-shorts-description-toggle").getBoundingClientRect();
      const lightColor = getComputedStyle(document.querySelector("#desc-panel .ytt-shorts-description-toggle")).color;
      document.documentElement.setAttribute("dark", "");
      const darkColor = getComputedStyle(document.querySelector("#desc-panel .ytt-shorts-description-toggle")).color;
      document.documentElement.removeAttribute("dark");
      return {
        gap: Math.round(btn.top - box.bottom),
        leftDelta: Math.round(btn.left - text.left),
        boxLeftDelta: Math.round(btn.left - box.left),
        lightColor,
        darkColor
      };
    })()`);
    assert.equal(shortMetrics.gap, 4, "gap between gray description box and toggle must be 4px");
    assert.equal(shortMetrics.leftDelta, 0, "toggle text must align left with inner description text");
    assert.equal(shortMetrics.boxLeftDelta, 12, "toggle must align with inner text padding, not outer gray edge");
    assert.notEqual(shortMetrics.lightColor, shortMetrics.darkColor, "toggle must adapt between light and dark themes");
    await read('document.querySelector("#desc-panel .ytt-shorts-description-toggle").click(); true');
    assert.equal(
      await read('document.querySelector("#bottom-title")?.textContent.trim()'),
      "하츄들도 눈 감고 맞혀보세요"
    );
    assert.equal(
      await read('document.querySelector("#panel-title")?.textContent.trim()'),
      "하츄들도 눈 감고 맞혀보세요"
    );
    assert.equal(
      await read('document.querySelector("#formatted-snippet-text")?.textContent.includes("하츄들도 눈 감고 맞혀보세요")'),
      true
    );
    assert.equal(
      await read('document.querySelector("#desc-panel .ytt-shorts-description-toggle")?.textContent'),
      "显示译文"
    );
    await verifySharedToggleLanguage({
      read,
      workerRead: (source) => evaluate(worker, source),
      selector: "#desc-panel .ytt-shorts-description-toggle",
      content: `[
        document.querySelector("#bottom-title").textContent,
        document.querySelector("#formatted-snippet-text").textContent,
        document.querySelector("#desc-panel").getAttribute("visibility")
      ]`,
      key: "common.action.showTranslation"
    });
    await read(
      'document.querySelector("#desc-panel .ytt-shorts-description-toggle").click(); true'
    );
    assert.equal(
      await read('document.querySelector("#bottom-title")?.textContent.includes("译文 하츄들도 눈 감고 맞혀보세요")'),
      true
    );
    assert.equal(
      await evaluate(worker, "shortsDescFetches.length"),
      fetchesAfterBottom,
      "toggling original/translated must not call model"
    );

    // 4. 独立作者正文场景（先译底部标题 -> 再打开面板 -> 自动补齐不同内容的作者正文且不重翻标题）
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortBody01");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortBody01",
          bottomTitle: '<span class="ytAttributedStringHost">Dance Practice Clip</span>',
          bottomAriaLabel: "Dance Practice Clip",
          panelExpanded: false,
          panelTitle: '<span class="ytAttributedStringHost">Dance Practice Clip</span>',
          panelBody:
            '<span class="style-scope yt-formatted-string">Full backstage notes ✨\n</span><a id="body-link" href="https://example.com">https://example.com</a>'
        })
      )};
      return true;
    })()`);
    assert.equal(await isolated("YTT.VideoDescriptionTranslation.translateLoaded()"), "done");
    const titleCallsBeforeBody = await evaluate(
      worker,
      'shortsDescFetches.filter((f) => f.kind === "title").length'
    );
    await read(`(() => {
      const panel = document.querySelector("#desc-panel");
      panel.removeAttribute("hidden");
      panel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
      return true;
    })()`);
    await until(() =>
      read('document.querySelector("#formatted-snippet-text")?.textContent.includes("译文 Full backstage notes")')
    );
    assert.equal(
      await evaluate(worker, 'shortsDescFetches.filter((f) => f.kind === "title").length'),
      titleCallsBeforeBody,
      "opening panel must NOT re-translate already-translated title"
    );
    assert.equal(
      await read('document.querySelector("#body-link")?.getAttribute("href")'),
      "https://example.com"
    );

    // 5A. 长简介折叠态（#expanded 已有完整正文但带 hidden）：无需点击「更多」直接翻译完整正文并显示折叠译文，展开/收起 0 次新请求
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortLong02");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortLong02",
          bottomTitle: '<span class="ytAttributedStringHost">Long Desc Video</span>',
          bottomAriaLabel: "Long Desc Video",
          panelExpanded: true,
          panelTitle: '<span class="ytAttributedStringHost">Long Desc Video</span>',
          panelBody: '<span class="style-scope yt-formatted-string">First paragraph preview…</span>',
          panelSnippetCollapsed: true
        })
      )};
      document.querySelector("#expanded-body").textContent = "First paragraph preview and much longer full author story here.";
      return true;
    })()`);
    await isolated("YTT.VideoDescriptionTranslation.translateLoaded()");
    await until(() =>
      read('document.querySelector("#formatted-snippet-text")?.textContent.includes("译文 First paragraph")')
    );
    assert.equal(
      await read('document.querySelector("#expand")?.hidden'),
      false,
      "native ...more button must remain untouched and collapsed"
    );
    assert.equal(
      await read('document.querySelector("#desc-panel ytd-expandable-video-description-body-renderer")?.nextElementSibling?.classList.contains("ytt-shorts-description-toggle")'),
      true
    );
    const fetchesAfterLongFull = await evaluate(worker, "shortsDescFetches.length");
    // 点击「更多」展开 -> 直接显示完整译文，0 次新请求，仍只有 1 个切换按钮
    await read(`(() => {
      document.querySelector("#expand").setAttribute("hidden", "");
      document.querySelector("#snippet").setAttribute("hidden", "");
      document.querySelector("#expanded").removeAttribute("hidden");
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(
      await read('document.querySelector("#expanded-body")?.textContent'),
      "译文 First paragraph preview and much longer full author story here."
    );
    assert.equal(await evaluate(worker, "shortsDescFetches.length"), fetchesAfterLongFull);
    // 点击「收起」-> 恢复折叠译文，0 次新请求，仍只有 1 个切换按钮
    await read(`(() => {
      document.querySelector("#expanded").setAttribute("hidden", "");
      document.querySelector("#snippet").removeAttribute("hidden");
      document.querySelector("#expand").removeAttribute("hidden");
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(
      await read('document.querySelector("#formatted-snippet-text")?.textContent.includes("译文 First paragraph")'),
      true
    );
    assert.equal(await evaluate(worker, "shortsDescFetches.length"), fetchesAfterLongFull);
    assert.equal(
      await read('document.querySelectorAll("#desc-panel .ytt-shorts-description-toggle").length'),
      1
    );
    const collapsedMetrics = await read(`(() => {
      const box = document.querySelector("#desc-panel ytd-expandable-video-description-body-renderer").getBoundingClientRect();
      const text = document.querySelector("#formatted-snippet-text").getBoundingClientRect();
      const btn = document.querySelector("#desc-panel .ytt-shorts-description-toggle").getBoundingClientRect();
      return { gap: Math.round(btn.top - box.bottom), leftDelta: Math.round(btn.left - text.left) };
    })()`);
    assert.equal(collapsedMetrics.gap, 4, "gap after collapse must remain 4px");
    assert.equal(collapsedMetrics.leftDelta, 0, "left alignment after collapse must remain 0px");

    // 5B. 长简介折叠态且 #expanded 初始为空（仅能取到部分 snippet）：先用 preview 模式翻译可见折叠片段（不污染完整缓存），展开后再补齐完整正文；同时验证 aria-label 截断标题恢复
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortClip02");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortClip02",
          bottomTitle: '<span class="ytAttributedStringHost">Aria Full Title...</span>',
          bottomAriaLabel: "Aria Full Title Complete Version",
          panelExpanded: true,
          panelTitle: '<span class="ytAttributedStringHost">Aria Full Title Complete Version</span>',
          panelBody: '<span class="style-scope yt-formatted-string">Collapsed snippet preview</span>',
          panelSnippetCollapsed: true
        })
      )};
      return true;
    })()`);
    await isolated("YTT.VideoDescriptionTranslation.translateLoaded()");
    await until(() =>
      read('document.querySelector("#bottom-title")?.textContent.includes("译文 Aria Full Title Complete Version")')
    );
    await until(() =>
      read('document.querySelector("#formatted-snippet-text")?.textContent.includes("译文 Collapsed snippet preview")')
    );
    // 用户点击展开完整正文 -> 自动补齐 #expanded 完整正文
    await read(`(() => {
      document.querySelector("#expand").setAttribute("hidden", "");
      document.querySelector("#snippet").setAttribute("hidden", "");
      const expanded = document.querySelector("#expanded");
      expanded.removeAttribute("hidden");
      document.querySelector("#expanded-body").textContent = "Collapsed snippet preview and full expanded author description";
      return true;
    })()`);
    await until(() =>
      read('document.querySelector("#expanded-body")?.textContent.includes("译文 Collapsed snippet preview and full expanded author description")')
    );

    // 5C. 四种简介形态挂载位置：仅话题标签（在简介容器正下方）& 完全无简介（在 #factoids 下方且不创建空白简介容器）+ 深浅色可读
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortNoBd02");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortNoBd02",
          bottomTitle: '<span class="ytAttributedStringHost">Title Only Short</span>',
          bottomAriaLabel: "Title Only Short",
          panelExpanded: true,
          panelTitle: '<span class="ytAttributedStringHost">Title Only Short</span>',
          panelBody: ""
        })
      )};
      document.querySelector("ytd-expandable-video-description-body-renderer").remove();
      return true;
    })()`);
    await isolated("YTT.VideoDescriptionTranslation.translateLoaded()");
    await until(() =>
      read('!!document.querySelector("#desc-panel .ytt-shorts-description-toggle")')
    );
    assert.equal(
      await read('document.querySelector("#desc-panel #factoids")?.nextElementSibling?.classList.contains("ytt-shorts-description-toggle")'),
      true,
      "no-description Shorts must mount toggle directly after #factoids"
    );
    assert.equal(
      await read('document.querySelector("#desc-panel ytd-expandable-video-description-body-renderer")'),
      null,
      "must not create empty description container when Short has no description"
    );
    // 仅包含话题标签的简介 -> 挂载在简介容器正下方
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortTag002");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortTag002",
          bottomTitle: '<span class="ytAttributedStringHost">Hashtag Body Short</span>',
          bottomAriaLabel: "Hashtag Body Short",
          panelExpanded: true,
          panelTitle: '<span class="ytAttributedStringHost">Hashtag Body Short</span>',
          panelBody: '<a href="/hashtag/shorts">#shorts</a> <a href="/hashtag/music">#music</a>'
        })
      )};
      return true;
    })()`);
    await isolated("YTT.VideoDescriptionTranslation.translateLoaded()");
    await until(() =>
      read('!!document.querySelector("#desc-panel .ytt-shorts-description-toggle")')
    );
    assert.equal(
      await read('document.querySelector("#desc-panel ytd-expandable-video-description-body-renderer")?.nextElementSibling?.classList.contains("ytt-shorts-description-toggle")'),
      true,
      "hashtag-only description must mount toggle directly after body container"
    );

    // 6. 评论与说明同时翻译且互不阻塞（评论 500 失败不阻塞说明）
    await evaluate(worker, "globalThis.failShortsComment = true; true");
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortBoth03");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortBoth03",
          bottomTitle: '<span class="ytAttributedStringHost">Parallel Short Title</span>',
          panelExpanded: true,
          panelTitle: '<span class="ytAttributedStringHost">Parallel Short Title</span>',
          panelBody: '<span class="style-scope yt-formatted-string">Parallel Author Body</span>',
          commentsOpen: true,
          commentText: "Comment that fails"
        })
      )};
      return true;
    })()`);
    const descPromise = isolated("YTT.VideoDescriptionTranslation.translateLoaded()");
    const commentPromise = isolated("YTT.CommentTranslation.translateLoaded()");
    assert.equal(await descPromise, "done");
    assert.equal(
      await read('document.querySelector("#formatted-snippet-text")?.textContent.includes("译文 Parallel Author Body")'),
      true
    );
    await read(`(() => {
      const panel = document.querySelector("#comment-panel");
      panel.setAttribute("hidden", "");
      panel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN");
      return true;
    })()`);
    assert.notEqual(await commentPromise, "done");
    await evaluate(worker, "globalThis.failShortsComment = false; true");

    // 7. 切视频时的过期面板拒绝与迟到响应隔离：
    // 切到 shortNext05 但面板暂时还停留在 shortLate04 的标题 -> 必须拒绝过期面板，不误译；迟到响应必须丢弃
    await evaluate(worker, "globalThis.holdShortsDesc = true; true");
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortLate04");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortLate04",
          bottomTitle: '<span class="ytAttributedStringHost">Late Title Four</span>',
          panelExpanded: true,
          panelTitle: '<span class="ytAttributedStringHost">Late Title Four</span>',
          panelBody: '<span class="style-scope yt-formatted-string">Late Body Four</span>'
        })
      )};
      return true;
    })()`);
    const pendingLate = isolated("YTT.VideoDescriptionTranslation.translateLoaded()");
    await until(() => evaluate(worker, 'typeof globalThis.releaseShortsDesc === "function"'));
    await read(`(() => {
      history.pushState({}, "", "/shorts/shortNext05");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "shortNext05",
          bottomTitle: '<span class="ytAttributedStringHost">Next Title Five</span>',
          panelExpanded: true,
          panelTitle: '<span class="ytAttributedStringHost">Late Title Four</span>',
          panelBody: '<span class="style-scope yt-formatted-string">Stale Panel Body</span>'
        })
      )};
      return true;
    })()`);
    await evaluate(worker, "globalThis.releaseShortsDesc(); globalThis.releaseShortsDesc = null; true");
    await pendingLate;
    assert.equal(
      await read('document.querySelector("#formatted-snippet-text")?.textContent'),
      "Stale Panel Body",
      "stale panel with mismatched title and late response must be rejected"
    );

    // 8. 仅被动缓存恢复不得产生新的主动翻译意图
    const fetchesBeforePassive = await evaluate(worker, "shortsDescFetches.length");
    await read(`(() => {
      history.pushState({}, "", "/shorts/G3x54fzQRgc");
      document.querySelector("main").innerHTML = ${JSON.stringify(
        shortsHtml({
          videoId: "G3x54fzQRgc",
          bottomTitle: '<span class="ytAttributedStringHost">하츄들도 눈 감고 맞혀보세요</span>',
          bottomAriaLabel: "하츄들도 눈 감고 맞혀보세요",
          panelExpanded: false,
          panelTitle: '<span class="ytAttributedStringHost">하츄들도 눈 감고 맞혀보세요</span>',
          panelBody: '<span class="style-scope yt-formatted-string">Brand new uncached author text</span>'
        })
      )};
      return true;
    })()`);
    await until(() =>
      read('document.querySelector("#bottom-title")?.textContent.includes("译文 하츄들도 눈 감고 맞혀보세요")')
    );
    await read(`(() => {
      const panel = document.querySelector("#desc-panel");
      panel.removeAttribute("hidden");
      panel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 180));
    assert.equal(
      await evaluate(worker, "shortsDescFetches.length"),
      fetchesBeforePassive,
      "passive cache restore must NOT create active intent or auto-translate uncached panel body"
    );
    assert.equal(
      await read('document.querySelector("#formatted-snippet-text")?.textContent'),
      "Brand new uncached author text"
    );

    // 9. 关闭简介翻译开关后清除译文并失效意图
    await evaluate(
      worker,
      `(async () => {
        await chrome.storage.local.set({ translateVideoDescription: false });
        for (const tab of await chrome.tabs.query({})) {
          chrome.tabs.sendMessage(tab.id, { type: YTT.Messages.VIDEO_DESCRIPTION_SETTINGS_CHANGED }).catch(() => {});
        }
      })()`
    );
    await until(() =>
      read('document.querySelector("#bottom-title")?.textContent.trim() === "하츄들도 눈 감고 맞혀보세요"')
    );
    assert.equal(await read('document.querySelector("#desc-panel .ytt-shorts-description-toggle")'), null);

    console.log("shorts-description-only: OK");
    return;
  }

  const channelNames = () =>
    testChannelName({
      read,
      readWorker: (expression) => evaluate(worker, expression),
      command,
      page,
      until,
      youtube,
      isolated: async (message) =>
        (await extensionWorld(page))(`chrome.runtime.sendMessage(${JSON.stringify(message)})`)
    });
  if (process.argv.includes("--channel-name-only")) {
    await command("Target.activateTarget", { targetId });
    await channelNames();
    return;
  }
  const channelDescriptions = () =>
    testChannelDescription({
      read,
      readWorker: (expression) => evaluate(worker, expression),
      command,
      page,
      until,
      youtube,
      readIsolated: () => extensionWorld(page)
    });
  if (process.argv.includes("--channel-text-i18n-only")) {
    await command("Target.activateTarget", { targetId });
    await channelNames();
    await channelDescriptions();
    return;
  }
  if (process.argv.includes("--channel-description-only")) {
    await command("Target.activateTarget", { targetId });
    await channelDescriptions();
    return;
  }
  if (process.argv.includes("--shorts-comments-only")) {
    await command("Target.activateTarget", { targetId });
    await testShortsComments(page, worker);
    return;
  }
  async function capturePlayerMenu(session, name, selector) {
    const screenshotDir = process.env.YTT_PLAYER_MENU_SCREENSHOT_DIR;
    if (!screenshotDir) {
      return;
    }
    await mkdir(screenshotDir, { recursive: true });
    const clip = await evaluate(
      session,
      `(() => {
      const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: Math.max(0, rect.left - 16) + scrollX, y: Math.max(0, rect.top - 16) + scrollY,
        width: rect.width + 32, height: rect.height + 32, scale: 1 };
    })()`
    );
    const { data } = await command(
      "Page.captureScreenshot",
      { format: "png", clip, captureBeyondViewport: true },
      session
    );
    await writeFile(join(screenshotDir, name + ".png"), Buffer.from(data, "base64"));
  }

  async function openInterfaceFixture() {
    const fixture = await command("Target.createTarget", { url: "about:blank" });
    const session = await attach(fixture.targetId);
    await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, session);
    await command("Page.navigate", { url: youtube + "/?fixture=youtube-interface" }, session);
    const fixtureRead = (expression) => evaluate(session, expression);
    await until(() => fixtureRead("Boolean(window.originalShortNodes)"));
    return { fixtureRead, session };
  }
  async function checkInterface(readOptions) {
    const first = await openInterfaceFixture();
    const second = await openInterfaceFixture();
    await command("Page.bringToFront", {}, first.session);
    await testYouTubeInterface({
      read: first.fixtureRead,
      mirror: second.fixtureRead,
      isolated: await extensionWorld(first.session),
      options: readOptions,
      until,
      captureMenu: (name, selector) => capturePlayerMenu(first.session, name, selector)
    });
  }
  async function checkInterfaceAfterRestart(readOptions) {
    const { fixtureRead } = await openInterfaceFixture();
    await testYouTubeInterfaceAfterRestart({ read: fixtureRead, options: readOptions, until });
  }
  if (process.argv.includes("--youtube-interface-only")) {
    const openOptions = async () => {
      const { targetId } = await command("Target.createTarget", {
        url: origin + "/src/settings/settings.html"
      });
      const session = await attach(targetId);
      return (expression) => evaluate(session, expression);
    };
    await checkInterface(await openOptions());
    await restartWorker();
    await checkInterfaceAfterRestart(await openOptions());
    return;
  }
  const subtitleSession = async (readContent) => {
    const downloadPath = await mkdtemp(join(profile, "srt-"));
    await command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath });
    return testSubtitleSession({
      read,
      readContent,
      readWorker: (expression) => evaluate(worker, expression),
      panelWorld: () => playerPanelWorld(page, origin),
      command: (method, params) => command(method, params, page),
      until,
      videoId: currentId,
      readDownload: (name) =>
        until(() =>
          readFile(join(downloadPath, name), "utf8").catch((error) => {
            if (error.code !== "ENOENT") throw error;
            return null;
          })
        ),
      keepPosition: true
    });
  };
  async function checkSubtitlePositionAfterLoad(session, expected) {
    const isolated = await extensionWorld(session);
    const appearance = await isolated(
      'chrome.runtime.sendMessage({type:"GET_SUBTITLE_APPEARANCE"})'
    );
    assert.deepEqual([appearance.appearance.positionX, appearance.appearance.positionY], expected);
    await evaluate(
      session,
      `document.querySelector("#primary").insertAdjacentHTML("afterbegin",
      '<div id="movie_player" style="position:relative;width:700px;height:360px"><video style="position:absolute;left:90px;width:520px;height:340px"></video><div class="ytp-chrome-bottom"><button class="ytp-subtitles-button" aria-pressed="false">CC</button></div></div>'); true`
    );
    try {
      await until(() => evaluate(session, 'document.querySelector("#movie_player video").muted'));
      const rendered = await isolated(`(() => {
        const player = document.querySelector("#movie_player");
        const video = player.querySelector("video");
        const overlay = new YTT.SubtitleOverlay({
          player, video, cues: [], getTranslation: () => "Restored position"
        });
        overlay.start();
        try {
          overlay.setAppearance(${JSON.stringify(appearance.appearance)});
          overlay.render([{ id: "fixture", text: "Fixture" }]);
          const picture = video.getBoundingClientRect();
          const box = overlay.element.getBoundingClientRect();
          const text = overlay.translationElement.getBoundingClientRect();
          const left = Math.min(box.left, text.left), top = Math.min(box.top, text.top);
          const width = Math.max(box.right, text.right) - left;
          const height = Math.max(box.bottom, text.bottom) - top;
          return [
            100 * (left - picture.left) / (picture.width - width),
            100 * (top - picture.top) / (picture.height - height)
          ];
        } finally {
          overlay.stop();
        }
      })()`);
      assert.ok(
        rendered.every((value, i) => Math.abs(value - expected[i]) < 0.1),
        rendered
      );
      await until(() => evaluate(session, '!!document.querySelector("#ytt-player-button")'));
      await evaluate(session, 'document.querySelector("#ytt-player-button").click(); true');
      const iframe = await playerPanelWorld(session, origin);
      await until(() => iframe('document.querySelector("#enabled")?.disabled === false'));
      await until(() => evaluate(session, playerPanelVisible));
      await iframe('document.getElementById("openPositionPage").click(); true');
      await until(() =>
        iframe('document.querySelector("#positionX:not(:disabled)")?.offsetHeight > 0')
      );
      await until(() =>
        iframe(`+document.querySelector("#positionX").value === ${expected[0]}
        && +document.querySelector("#positionY").value === ${expected[1]}`)
      );
      assert.equal(await iframe('document.querySelector("#editSubtitlePosition") === null'), true);
    } finally {
      await evaluate(
        session,
        'document.querySelector("#ytt-player-button")?.click(); document.querySelector("#movie_player")?.remove(); true'
      );
    }
  }
  async function verifySubtitleSourcePanel(session, activeWorker = worker) {
    const videoId = new URL(youtube + watch).searchParams.get("v") || "dQw4w9WgXcQ";
    const pressKeyC = async () => {
      await command("Input.dispatchKeyEvent", { type: "keyDown", key: "c", code: "KeyC", windowsVirtualKeyCode: 67 }, session);
      await command("Input.dispatchKeyEvent", { type: "keyUp", key: "c", code: "KeyC", windowsVirtualKeyCode: 67 }, session);
    };
    const DELHI_OFF_D =
      "M21.20 3.01L21 3H3L2.79 3.01C2.30 3.06 1.84 3.29 1.51 3.65C1.18 4.02 .99 4.50 1 5V19L1.01 19.20C1.05 19.66 1.26 20.08 1.58 20.41C1.91 20.73 2.33 20.94 2.79 20.99L3 21H21L21.20 20.98C21.66 20.94 22.08 20.73 22.41 20.41C22.73 20.08 22.94 19.66 22.99 19.20L23 19V5C23.00 4.50 22.81 4.02 22.48 3.65C22.15 3.29 21.69 3.06 21.20 3.01ZM3 19V5H21V19H3ZM8 11H6C5.73 11 5.48 11.10 5.29 11.29C5.10 11.48 5 11.73 5 12C5 12.26 5.10 12.51 5.29 12.70C5.48 12.89 5.73 13 6 13H8C8.26 13 8.51 12.89 8.70 12.70C8.89 12.51 9 12.26 9 12C9 11.73 8.89 11.48 8.70 11.29C8.51 11.10 8.26 11 8 11ZM18 11H12C11.73 11 11.48 11.10 11.29 11.29C11.10 11.48 11 11.73 11 12C11 12.26 11.10 12.51 11.29 12.70C11.48 12.89 11.73 13 12 13H18C18.26 13 18.51 12.89 18.70 12.70C18.89 12.51 19 12.26 19 12C19 11.73 18.89 11.48 18.70 11.29C18.51 11.10 18.26 11 18 11ZM18 15H16C15.73 15 15.48 15.10 15.29 15.29C15.10 15.48 15 15.73 15 16C15 16.26 15.10 16.51 15.29 16.70C15.48 16.89 15.73 17 16 17H18C18.26 17 18.51 16.89 18.70 16.70C18.89 16.51 19 16.26 19 16C19 15.73 18.89 15.48 18.70 15.29C18.51 15.10 18.26 15 18 15ZM12 15H6C5.73 15 5.48 15.10 5.29 15.29C5.10 15.48 5 15.73 5 16C5 16.26 5.10 16.51 5.29 16.70C5.48 16.89 5.73 17 6 17H12C12.26 17 12.51 16.89 12.70 16.70C12.89 16.51 13 16.26 13 16C13 15.73 12.89 15.48 12.70 15.29C12.51 15.10 12.26 15 12 15Z";
    const DELHI_ON_D =
      "M21 3H3C2.46 3 1.96 3.21 1.58 3.58C1.21 3.96 1 4.46 1 5V19C1 19.53 1.21 20.03 1.58 20.41C1.96 20.78 2.46 21 3 21H21C21.53 21 22.03 20.78 22.41 20.41C22.78 20.03 23 19.53 23 19V5C23 4.46 22.78 3.96 22.41 3.58C22.03 3.21 21.53 3 21 3ZM6 11H8C8.26 11 8.51 11.10 8.70 11.29C8.89 11.48 9 11.73 9 12C9 12.26 8.89 12.51 8.70 12.70C8.51 12.89 8.26 13 8 13H6C5.73 13 5.48 12.89 5.29 12.70C5.10 12.51 5 12.26 5 12C5 11.73 5.10 11.48 5.29 11.29C5.48 11.10 5.73 11 6 11ZM12 11H18C18.26 11 18.51 11.10 18.70 11.29C18.89 11.48 19 11.73 19 12C19 12.26 18.89 12.51 18.70 12.70C18.51 12.89 18.26 13 18 13H12C11.73 13 11.48 12.89 11.29 12.70C11.10 12.51 11 12.26 11 12C11 11.73 11.10 11.48 11.29 11.29C11.48 11.10 11.73 11 12 11ZM16 15H18C18.26 15 18.51 15.10 18.70 15.29C18.89 15.48 19 15.73 19 16C19 16.26 18.89 16.51 18.70 16.70C18.51 16.89 18.26 17 18 17H16C15.73 17 15.48 16.89 15.29 16.70C15.10 16.51 15 16.26 15 16C15 15.73 15.10 15.48 15.29 15.29C15.48 15.10 15.73 15 16 15ZM6 15H12C12.26 15 12.51 15.10 12.70 15.29C12.89 15.48 13 15.73 13 16C13 16.26 12.89 16.51 12.70 16.70C12.51 16.89 12.26 17 12 17H6C5.73 17 5.48 16.89 5.29 16.70C5.10 16.51 5 16.26 5 16C5 15.73 5.10 15.48 5.29 15.29C5.48 15.10 5.73 15 6 15Z";
    const mountControllableNativePlayer = async (targetSession = session, targetVideoId = videoId, initialCc = false) => {
      await evaluate(
        targetSession,
        `(() => {
          document.querySelector("#movie_player")?.remove();
          document.querySelector("#ytt-test-editors")?.remove();
          document.querySelector("#ytt-test-ytp-style")?.remove();
          document.head.insertAdjacentHTML("beforeend",
            '<style id="ytt-test-ytp-style">' +
              '.ytp-button{position:relative;opacity:0.7;width:36px;height:36px;}' +
              '.ytp-button[aria-pressed="true"]{opacity:1;}' +
              '.ytp-subtitles-button::after{content:"";position:absolute;bottom:0;left:6px;width:0;height:3px;background:#f00;}' +
              '.ytp-subtitles-button[aria-pressed="true"]::after{width:24px;}' +
              '.ytp-delhi-modern .ytp-button[aria-pressed]::after{display:none;}' +
            '</style>');
          document.querySelector("#primary").insertAdjacentHTML("afterbegin",
            '<div id="movie_player" class="ytp-delhi-modern ytp-delhi-modern-icons" tabindex="-1" style="position:relative;width:700px;height:360px">' +
              '<video style="position:absolute;left:90px;width:520px;height:340px"></video>' +
              '<div class="ytp-caption-window-container" style="display:block"><span class="caption-window"><span class="captions-text"><span class="ytp-caption-segment">Native English caption</span></span></span></div>' +
              '<div class="ytp-chrome-bottom"><div class="ytp-right-controls">' +
                '<button class="ytp-subtitles-button ytp-button" type="button" aria-pressed="false">' +
                  '<div class="ytp-subtitles-button-icon"><svg fill="none" height="24" viewBox="0 0 24 24" width="24"><path d="${DELHI_OFF_D}" fill="white"></path></svg></div>' +
                '</button>' +
              '</div></div>' +
            '</div>' +
            '<div id="ytt-test-editors"><input id="ytt-test-comment-input" type="text"><div id="ytt-test-editable" contenteditable="true"></div></div>');
          const player = document.getElementById("movie_player");
          const capContainer = player.querySelector(".ytp-caption-window-container");
          const nativeBtn = player.querySelector(".ytp-subtitles-button");
          const iconPath = nativeBtn.querySelector(".ytp-subtitles-button-icon svg path");
          const tracks = [
            { languageCode: "en", vssId: ".en", kind: "", name: { simpleText: "English" }, baseUrl: "https://www.youtube.com/api/timedtext?v=${targetVideoId}&lang=en" },
            { languageCode: "ko", vssId: "a.ko", kind: "asr", name: { simpleText: "韩语（自动生成）" }, baseUrl: "https://www.youtube.com/api/timedtext?v=${targetVideoId}&lang=ko&kind=asr" },
            { languageCode: "en", vssId: ".en-auto-tlang", kind: "", name: { simpleText: "English (auto-translated)" }, baseUrl: "https://www.youtube.com/api/timedtext?v=${targetVideoId}&lang=ko&tlang=en" }
          ];
          for (let i = 1; i <= 11; i++) {
            tracks.push({
              languageCode: "l" + i,
              vssId: ".l" + i,
              kind: "",
              name: { simpleText: "Language " + i },
              baseUrl: "https://www.youtube.com/api/timedtext?v=${targetVideoId}&lang=l" + i
            });
          }
          let activeTrack = { languageCode: "en", vssId: ".en", kind: "" };
          let nativeCcOn = ${initialCc ? "true" : "false"};
          const applyNativeCcDom = () => {
            nativeBtn.setAttribute("aria-pressed", nativeCcOn ? "true" : "false");
            iconPath.setAttribute("d", nativeCcOn ? "${DELHI_ON_D}" : "${DELHI_OFF_D}");
            capContainer.style.display = nativeCcOn ? "block" : "none";
          };
          applyNativeCcDom();
          if (window.__yttNativeKeyCListener) {
            window.removeEventListener("keydown", window.__yttNativeKeyCListener, false);
          }
          window.__yttSourceTest = {
            tracks,
            setCalls: 0,
            nativeClicks: 0,
            nativeKeyCs: 0,
            nativeBtnRef: nativeBtn,
            isNativeCcOn: () => nativeCcOn
          };
          nativeBtn.addEventListener("click", () => {
            window.__yttSourceTest.nativeClicks += 1;
            nativeCcOn = !nativeCcOn;
            applyNativeCcDom();
          });
          window.__yttNativeKeyCListener = (event) => {
            if (event.code !== "KeyC" || event.defaultPrevented) {
              return;
            }
            const t = event.target;
            if (t && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
              return;
            }
            window.__yttSourceTest.nativeKeyCs += 1;
            nativeCcOn = !nativeCcOn;
            applyNativeCcDom();
          };
          window.addEventListener("keydown", window.__yttNativeKeyCListener, false);
          player.getPlayerResponse = () => ({
            videoDetails: { videoId: "${targetVideoId}" },
            captions: { playerCaptionsTracklistRenderer: { captionTracks: window.__yttSourceTest.tracks } }
          });
          player.getOption = (mod, opt) => (mod === "captions" && opt === "track" ? activeTrack : null);
          player.setOption = (mod, opt, val) => {
            if (mod === "captions" && opt === "track") {
              window.__yttSourceTest.setCalls += 1;
              activeTrack = { ...val };
            }
          };
          return true;
        })()`
      );
      await until(() => evaluate(targetSession, 'document.querySelector("#movie_player video").muted'));
      await until(() => evaluate(targetSession, '!!document.querySelector("#ytt-player-button")'));
    };

    await mountControllableNativePlayer(session, videoId, false);
    try {
      await evaluate(session, 'document.querySelector("#ytt-player-button").click(); true');
      const iframe = await playerPanelWorld(session, origin);
      await until(() => evaluate(session, playerPanelVisible));
      if (process.argv.includes("--player-subtitle-only")) {
        await command("Emulation.setDeviceMetricsOverride", {
          width: 1100, height: 900, deviceScaleFactor: 1, mobile: false
        }, session);
        const resizePlayer = (width, height) =>
          evaluate(
            session,
            `Object.assign(
          document.getElementById("movie_player").style,
          { width: "${width}px", height: "${height}px", background: "#000" }
        ); true`
          );
        const hostWidth = (width) =>
          evaluate(
            session,
            `document.querySelector(
          "#ytt-settings-panel-host"
        ).getBoundingClientRect().width === ${width}`
          );
        await resizePlayer(250, 360);
        await until(() => hostWidth(226));
        await resizePlayer(960, 600);
        await until(() => hostWidth(360));
        await iframe('document.getElementById("openStylePage").click(); true');
        await until(() => hostWidth(280));
        await iframe('document.getElementById("styleBack").click(); true');
        await until(() => hostWidth(360));
        const metrics = await iframe(`(() => {
          const box = (node) => node.getBoundingClientRect();
          const root = document.querySelector(".panel");
          const rows = [...root.querySelectorAll("#mainPanelView .menu-row")];
          const svg = rows[0].querySelector("svg");
          const sw = box(document.getElementById("enabled"));
          return {
            height: box(root).height,
            rows: rows.map((row) => box(row).height),
            iconSizes: rows.map((row) => {
              const rect = box(row.querySelector("svg"));
              return [rect.width, rect.height];
            }),
            iconLeft: box(svg).left,
            labelLeft: box(rows[0].querySelector(".menu-label")).left,
            toggle: [sw.width, sw.height],
            actions: ["retrySession", "exportOriginal", "exportTranslated"].map(
              (id) => box(document.getElementById(id)).height
            )
          };
        })()`);
        assert.deepEqual(metrics.rows, Array(6).fill(48));
        assert.deepEqual(metrics.iconSizes, Array(6).fill([24, 24]));
        assert.deepEqual([metrics.iconLeft, metrics.labelLeft], [16, 64]);
        assert.deepEqual(metrics.toggle, [40, 24]);
        assert.deepEqual(metrics.actions, [33, 33, 33]);
        console.log("YTT root fixture metrics:", JSON.stringify(metrics));
        await iframe('document.querySelector(".panel").focus(); true');
        await until(() => evaluate(session,
          'document.querySelector("#ytt-settings-panel-host").getBoundingClientRect().height >= 420'
        ));
        await capturePlayerMenu(session, "ytt-menu-fixture", "#ytt-settings-panel-host");
        await resizePlayer(700, 360);
        await command("Emulation.clearDeviceMetricsOverride", {}, session);
      }
      // 确保 YTT 字幕翻译关闭，仍可正常使用字幕来源菜单
      await until(() => iframe('document.getElementById("enabled")?.disabled === false'));
      await iframe('if (document.getElementById("enabled").checked) { document.getElementById("enabled").click(); } true');
      await until(() => iframe('document.getElementById("sourceSummary")?.textContent === "English"'));
      const menuOrder = await iframe(`(() => {
        const list = Array.from(document.querySelectorAll("#mainPanelView .menu-row"));
        return list.map((el) => el.id || el.querySelector("input")?.id || "");
      })()`);
      assert.deepEqual(menuOrder, [
        "enabled",
        "bilingual",
        "tokenSaving",
        "openSourcePage",
        "openStylePage",
        "openPositionPage"
      ]);

      // 进入字幕来源二级页面
      await iframe('document.getElementById("openSourcePage").click(); true');
      await until(() => iframe('document.querySelectorAll("#youtubeTrackList .source-track-row").length === 13'));
      const sourceLayout = () => iframe(`(() => {
        const rows = Array.from(document.querySelectorAll("#youtubeTrackList .source-track-row"));
        const list = document.getElementById("youtubeTrackList");
        const header = document.querySelector("#sourcePanelView .subpage-header");
        const footer = document.querySelector("#sourcePanelView .source-footer");
        const divider = document.querySelector("#sourcePanelView .source-footer .panel-divider");
        const futures = Array.from(document.querySelectorAll("#sourcePanelView .source-future-row"));
        return {
          selectedText: rows.find((r) => r.getAttribute("aria-checked") === "true")?.textContent?.trim(),
          hasFollowOption: rows.some((r) => r.textContent.includes("跟随 YouTube")),
          hasTranslatedTrack: rows.some((r) => r.textContent.includes("auto-translated")),
          scrollsInternally: list.scrollHeight > list.clientHeight,
          firstRowHeight: rows[0]?.getBoundingClientRect().height || 0,
          listBottom: list.getBoundingClientRect().bottom,
          dividerTop: divider.getBoundingClientRect().top,
          headerTop: header.getBoundingClientRect().top,
          footerBottom: footer.getBoundingClientRect().bottom,
          viewportHeight: window.innerHeight,
          futuresDisabled: futures.length === 2 && futures.every((f) => f.disabled && f.textContent.includes("未来开发"))
        };
      })()`);
      const sourceChecks = await until(async () => {
        const sample = await sourceLayout();
        return sample.headerTop >= 0 && sample.footerBottom <= sample.viewportHeight + 1 && sample;
      });
      assert.equal(sourceChecks.selectedText, "English");
      assert.equal(sourceChecks.hasFollowOption, false);
      assert.equal(sourceChecks.hasTranslatedTrack, false);
      assert.equal(sourceChecks.scrollsInternally, true);
      assert.ok(sourceChecks.firstRowHeight >= 39.5);
      assert.ok(sourceChecks.listBottom <= sourceChecks.dividerTop + 1);
      assert.ok(sourceChecks.headerTop >= 0 && sourceChecks.footerBottom <= sourceChecks.viewportHeight + 1);
      assert.equal(sourceChecks.futuresDisabled, true);

      if (process.argv.includes("--player-subtitle-only")) {
        await command(
          "Emulation.setDeviceMetricsOverride",
          {
            width: 1100,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false
          },
          session
        );
        await evaluate(
          session,
          'document.getElementById("movie_player").style.height = "600px"; true'
        );
        await until(() =>
          iframe(`(() => {
          const list = document.getElementById("youtubeTrackList");
          const fifth = list.children[4].getBoundingClientRect();
          const first = list.firstElementChild.getBoundingClientRect();
          return Math.abs(list.getBoundingClientRect().height - (fifth.bottom - first.top)) < 0.5;
        })()`)
        );
        const showFixtureTrackCount = async (count) => {
          await evaluate(
            session,
            `(() => {
              const fixture = window.__yttSourceTest;
              fixture.allTracks ??= fixture.tracks;
              fixture.tracks = fixture.allTracks.filter(track => !track.baseUrl.includes("&tlang=")).slice(0, ${count});
              return true;
            })()`
          );
          await until(() =>
            iframe(`document.getElementById("youtubeTrackList").children.length === ${count}`)
          );
        };
        for (const count of [4, 5]) {
          await showFixtureTrackCount(count);
          await until(() =>
            iframe(`(() => {
              const list = document.getElementById("youtubeTrackList");
              return list.clientHeight === ${count} * list.firstElementChild.offsetHeight &&
                list.scrollHeight === list.clientHeight;
            })()`)
          );
        }
        await showFixtureTrackCount(13);
        await iframe('document.getElementById("sourceBack").click(); true');
        await evaluate(
          session,
          `(() => {
          const player = document.getElementById("movie_player");
          const last = window.__yttSourceTest.tracks.at(-1);
          player.setOption("captions", "track", last);
          return true;
        })()`
        );
        await until(() =>
          iframe('document.getElementById("sourceSummary").textContent === "Language 11"')
        );
        await iframe('document.getElementById("openSourcePage").click(); true');
        await until(() =>
          iframe(`(() => {
          const list = document.getElementById("youtubeTrackList");
          const last = list.lastElementChild;
          return last.getAttribute("aria-checked") === "true" &&
            list.scrollTop > 0 &&
            last.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 0.5;
        })()`)
        );
        assert.equal(
          await iframe(`document.getElementById("youtubeTrackList").dispatchEvent(
            new WheelEvent("wheel", { deltaY: 80, cancelable: true })
          )`),
          false
        );
        await iframe('document.getElementById("youtubeTrackList").scrollTop = 40; true');
        await delay(1800);
        assert.equal(await iframe('document.getElementById("youtubeTrackList").scrollTop'), 40);
        await evaluate(
          session,
          'document.getElementById("movie_player").style.height = "360px"; window.__yttSourceTest.setCalls = 0; true'
        );
        await until(async () => {
          const sample = await sourceLayout();
          return (
            sample.headerTop >= 0 &&
            sample.footerBottom <= sample.viewportHeight + 1 &&
            (await iframe('document.getElementById("youtubeTrackList").clientHeight < 200'))
          );
        });
        await command("Emulation.clearDeviceMetricsOverride", {}, session);
      }

      // 主动切换至韩语（自动生成），验证返回主菜单且不强制开启 CC / 翻译
      await iframe('document.querySelectorAll("#youtubeTrackList .source-track-row")[1].click(); true');
      await until(() => iframe('document.getElementById("mainPanelView").hidden === false && document.getElementById("sourceSummary").textContent === "韩语（自动生成）"'));
      assert.equal(await evaluate(session, 'window.__yttSourceTest.setCalls'), 1);
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed")'), "false");
      assert.equal(await iframe('document.getElementById("enabled").checked'), false);

      await iframe('document.getElementById("openSourcePage").click(); true');
      const koreanRow = 'document.querySelectorAll("#youtubeTrackList .source-track-row")[1]';
      await until(() => iframe(`${koreanRow}?.getAttribute("aria-checked") === "true"`));
      const setNativeAutoTranslation = () =>
        evaluate(
          session,
          `(() => {
            const player = document.getElementById("movie_player");
            player.setOption("captions", "track", {
              ...player.getOption("captions", "track"),
              translationLanguage: { languageCode: "en", languageName: "English" }
            });
            return true;
          })()`
        );
      await setNativeAutoTranslation();
      await iframe(`${koreanRow}.click(); true`);
      const nativeTrack = () =>
        evaluate(session, 'document.getElementById("movie_player").getOption("captions", "track")');
      await until(async () => (await nativeTrack()).translationLanguage === undefined);
      assert.equal((await nativeTrack()).vssId, "a.ko");
      await until(() => iframe('document.getElementById("mainPanelView").hidden === false'));
      await setNativeAutoTranslation();
      await iframe('document.getElementById("openSourcePage").click(); true');
      await until(() => iframe(`${koreanRow}?.getAttribute("aria-checked") === "false"`));
      await iframe(`${koreanRow}.click(); true`);
      await until(async () => (await nativeTrack()).translationLanguage === undefined);
      await until(() => iframe('document.getElementById("mainPanelView").hidden === false'));
      await iframe('document.getElementById("openSourcePage").click(); true');
      await until(() => iframe(`${koreanRow}?.getAttribute("aria-checked") === "true"`));
      const writes = await evaluate(session, "window.__yttSourceTest.setCalls");
      await iframe(`${koreanRow}.click(); true`);
      await until(() => iframe('document.getElementById("mainPanelView").hidden === false'));
      assert.equal(await evaluate(session, "window.__yttSourceTest.setCalls"), writes);

      if (process.argv.includes("--player-subtitle-only")) {
        const workerRead = (expression) => evaluate(activeWorker, expression);
        const sourceMessage = (type) =>
          workerRead(`chrome.tabs.query({url:${JSON.stringify(youtube + watch)}}).then(([tab]) =>
            chrome.tabs.sendMessage(tab.id,{type:${JSON.stringify(type)}}))`);
        const capture = (translated) =>
          evaluate(
            session,
            `fetch(${JSON.stringify(
              `/api/timedtext?v=${videoId}&lang=ko&kind=asr&ytt-caption-conflict=1${translated ? "&tlang=en" : ""}`
            )}).then(response => response.ok)`
          );
        const original = async () => {
          const track = await nativeTrack();
          return track.vssId === "a.ko" && !track.translationLanguage;
        };
        const visible = () =>
          evaluate(
            session,
            `document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() &&
              document.querySelector("#ytt-subtitle-overlay").textContent.includes("韩语原轨模拟译文")`
          );
        await workerRead(`(async () => {
          const keys = ["enabled", "modelId", "targetLanguage", "apiKey"];
          const previous = await chrome.storage.local.get(keys);
          const previousFetch = globalThis.fetch;
          globalThis.restoreSourceFixture = async () => {
            globalThis.fetch = previousFetch;
            await chrome.storage.local.remove(keys.filter(key => !(key in previous)));
            await chrome.storage.local.set(previous);
          };
          globalThis.sourceFixtureBatches = [];
          globalThis.fetch = async (url, options) => {
            if (String(url) !== "https://api.deepseek.com/chat/completions") {
              throw Error("Unexpected caption fixture network request");
            }
            const { itemsToTranslate } = JSON.parse(JSON.parse(options.body).messages[1].content);
            sourceFixtureBatches.push(itemsToTranslate.map(item => item.text));
            return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
              translations: itemsToTranslate.map(({id}) => ({id, translatedText:"韩语原轨模拟译文"}))
            }) } }] });
          };
          await chrome.storage.local.set({ modelId:YTT.Constants.DEEPSEEK_MODEL_ID,
            enabled:false, targetLanguage:"zh-CN", apiKey:crypto.randomUUID() });
          return true;
        })()`);
        try {
          await sourceMessage("SETTINGS_UPDATED");
          await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
          await setNativeAutoTranslation();
          assert.equal(await capture(true), true);
          await workerRead("chrome.storage.local.set({ enabled: true }).then(() => true)");
          await sourceMessage("SETTINGS_UPDATED");
          await until(original);
          assert.equal(await capture(false), true);
          await until(visible);
          const active = await sourceMessage("GET_RUNTIME_STATUS");
          assert.equal(active.sourceLanguage, "ko");
          assert.equal(active.isAutoGenerated, true);
          assert.deepEqual(await workerRead("sourceFixtureBatches"), [["한국어 원본 자막"]]);
          await setNativeAutoTranslation();
          await until(original);
          await until(visible);
          assert.equal((await sourceMessage("GET_RUNTIME_STATUS")).generation, active.generation);
          assert.deepEqual(await workerRead("sourceFixtureBatches"), [["한국어 원본 자막"]]);
        } finally {
          await workerRead("restoreSourceFixture().then(() => true)");
          await sourceMessage("SETTINGS_UPDATED");
          await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
        }
        console.log("ASR recovery translated original input once and retained its active session");
      }

      // 模拟原生菜单切换回 English，验证面板轮询同步
      await evaluate(session, 'document.getElementById("movie_player").setOption("captions", "track", { languageCode: "en", vssId: ".en", kind: "" }); true');
      await until(() => iframe('document.getElementById("sourceSummary").textContent === "English"'), 4000);

      // 8.1 导入前验证原生字幕按钮点击与 KeyC 正常开关原生字幕
      await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "true" && document.querySelector(".ytp-caption-segment")?.checkVisibility() === true'));
      await evaluate(session, 'window.focus(); document.getElementById("movie_player").focus(); true');
      await pressKeyC();
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "false" && document.querySelector(".ytp-caption-segment")?.checkVisibility() === false'));
      // 保持原生字幕开启后再导入外部字幕，检验两者严格互斥
      await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "true" && document.querySelector(".ytp-caption-segment")?.checkVisibility() === true'));

      // 进入外部字幕三级页面导入 .srt（带 Mock 译文）
      await iframe('document.getElementById("openSourcePage").click(); true');
      await until(() => iframe('document.getElementById("sourcePanelView").hidden === false'));
      assert.equal(await iframe('document.getElementById("externalConsentPrompt") === null'), true);
      assert.equal(await iframe('document.getElementById("grantExternalConsent") === null'), true);
      await iframe('document.getElementById("openExternalSubtitlePage").click(); true');
      await until(() => iframe('document.getElementById("externalSubtitlePanelView").hidden === false'));
      const privacyHintState = await iframe(`(() => {
        const el = document.getElementById("externalPrivacyHint");
        return { exists: !!el, visible: !!el && el.offsetHeight > 0, text: el ? el.textContent.trim() : "" };
      })()`);
      assert.equal(privacyHintState.exists, true);
      assert.equal(privacyHintState.visible, true);
      assert.ok(privacyHintState.text.includes("使用云端翻译模型时，待翻译的字幕文本（包括导入的本地字幕）将发送至所选翻译服务商"));

      await evaluate(
        activeWorker,
        `globalThis.__extFetchCount = 0;
        globalThis.__origExtFetch = globalThis.__origExtFetch || globalThis.fetch;
        globalThis.fetch = async (url, options) => {
          if (url === "https://api.deepseek.com/chat/completions") {
            globalThis.__extFetchCount++;
            return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({
              translations: [{id: "cue-000001", translatedText: "外部译文一"}, {id: "cue-000002", translatedText: "外部译文二"}]
            })}}]});
          }
          return globalThis.__origExtFetch(url, options);
        };
        chrome.storage.local.set({ apiKey: crypto.randomUUID(), modelId: "deepseek-flash", enabled: false, bilingual: false, subtitle: true }).then(() => true)`
      );
      await iframe(`(() => {
        const dt = new DataTransfer();
        const srt = "1\\n00:00:00,000 --> 00:00:10,000\\nExternal line one\\n\\n2\\n00:00:10,500 --> 00:00:20,000\\nExternal line two\\n";
        dt.items.add(new File([srt], "movie.srt", { type: "text/plain" }));
        const input = document.getElementById("externalFileInput");
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`);
      await until(() => iframe('document.getElementById("externalLoadedState").hidden === false'));
      assert.equal(await iframe('document.getElementById("externalFileName").textContent'), "movie.srt");
      assert.equal(await iframe('document.getElementById("externalCueCount").textContent'), "2");
      const extPanelUi = await iframe(`(() => {
        const view = document.getElementById("externalSubtitlePanelView");
        const text = view ? view.textContent : "";
        return {
          hasLangSelect: !!document.getElementById("externalSourceLanguageSelect"),
          hasSelectTag: !!view?.querySelector("select"),
          hasSourceLangLabel: text.includes("源语言") || text.includes("未知（请选择）")
        };
      })()`);
      assert.equal(extPanelUi.hasLangSelect, false);
      assert.equal(extPanelUi.hasSelectTag, false);
      assert.equal(extPanelUi.hasSourceLangLabel, false);

      // 8.1 验证复用真实原生按钮 DOM，不生成兼容按钮，原生字幕严格被抑制，且显示外部原文与真实 ON 视觉态
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() === true && document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("External line one")'));
      const reuseChecks = await evaluate(session, `(() => {
        const nat = document.querySelector(".ytp-subtitles-button");
        const path = nat.querySelector(".ytp-subtitles-button-icon svg path");
        const seg = document.querySelector(".ytp-caption-segment");
        return {
          sameDomRef: nat === window.__yttSourceTest.nativeBtnRef,
          nativeCount: document.querySelectorAll(".ytp-subtitles-button").length,
          fallbackBtn: document.getElementById("ytt-external-captions-button"),
          nativePressed: nat.getAttribute("aria-pressed"),
          iconPathD: path ? path.getAttribute("d") : "",
          buttonOpacity: getComputedStyle(nat).opacity,
          afterDisplay: getComputedStyle(nat, "::after").display,
          nativeVisible: !!seg && seg.checkVisibility({ visibilityProperty: true }),
          overlayText: document.querySelector("#ytt-subtitle-overlay")?.textContent
        };
      })()`);
      assert.equal(reuseChecks.sameDomRef, true);
      assert.equal(reuseChecks.nativeCount, 1);
      assert.equal(reuseChecks.fallbackBtn, null);
      assert.equal(reuseChecks.nativePressed, "true");
      assert.equal(reuseChecks.iconPathD, DELHI_ON_D);
      assert.equal(reuseChecks.buttonOpacity, "1");
      assert.equal(reuseChecks.afterDisplay, "none");
      assert.equal(reuseChecks.nativeVisible, false);
      assert.ok(reuseChecks.overlayText.includes("External line one"));
      assert.equal(await evaluate(activeWorker, "globalThis.__extFetchCount"), 0);

      // 关闭外部字幕按钮（鼠标点击原生按钮）：视觉同步切换为空心 OFF 图标与关闭透明度，不触发原生点击
      const beforeExtToggleClicks = await evaluate(session, 'window.__yttSourceTest.nativeClicks');
      await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "false" && !document.querySelector("#ytt-subtitle-overlay")'));
      const offVisual = await evaluate(session, `(() => {
        const nat = document.querySelector(".ytp-subtitles-button");
        const path = nat.querySelector(".ytp-subtitles-button-icon svg path");
        return {
          ariaPressed: nat.getAttribute("aria-pressed"),
          iconPathD: path ? path.getAttribute("d") : "",
          buttonOpacity: getComputedStyle(nat).opacity
        };
      })()`);
      assert.equal(offVisual.ariaPressed, "false");
      assert.equal(offVisual.iconPathD, DELHI_OFF_D);
      assert.equal(offVisual.buttonOpacity, "0.7");
      assert.equal(await evaluate(session, 'window.__yttSourceTest.nativeClicks'), beforeExtToggleClicks);
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true })'), false);
      assert.equal(await evaluate(session, 'window.__yttSourceTest.isNativeCcOn()'), true);

      // 模拟 YouTube 播放器异步重写原生按钮 aria-pressed 与 SVG path[d] 为开启态，扩展自动恢复外部关闭视觉态
      await evaluate(session, `(() => {
        const nat = document.querySelector(".ytp-subtitles-button");
        const path = nat.querySelector(".ytp-subtitles-button-icon svg path");
        nat.setAttribute("aria-pressed", "true");
        path.setAttribute("d", "${DELHI_ON_D}");
        return true;
      })()`);
      await until(() => evaluate(session, `(() => {
        const nat = document.querySelector(".ytp-subtitles-button");
        const path = nat.querySelector(".ytp-subtitles-button-icon svg path");
        return nat.getAttribute("aria-pressed") === "false" && path.getAttribute("d") === "${DELHI_OFF_D}" && getComputedStyle(nat).opacity === "0.7";
      })()`));

      // 编辑态 KeyC 不拦截
      const beforeKeyCCount = await evaluate(session, 'window.__yttSourceTest.nativeKeyCs');
      await evaluate(session, 'window.focus(); document.getElementById("ytt-test-comment-input").focus(); true');
      await pressKeyC();
      await evaluate(session, 'document.getElementById("ytt-test-editable").focus(); true');
      await pressKeyC();
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed")'), "false");

      // 非编辑态 KeyC 重新开启外部字幕：同步恢复实心 ON 图标、开启透明度和外部原文，并核对经典 ::after 指示条计算样式
      await evaluate(session, 'window.focus(); document.getElementById("movie_player").focus(); true');
      await pressKeyC();
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "true" && document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() === true && document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("External line one")'));
      const onVisual = await evaluate(session, `(() => {
        const player = document.getElementById("movie_player");
        const nat = player.querySelector(".ytp-subtitles-button");
        const path = nat.querySelector(".ytp-subtitles-button-icon svg path");
        const delhiOn = {
          iconPathD: path ? path.getAttribute("d") : "",
          buttonOpacity: getComputedStyle(nat).opacity
        };
        player.classList.remove("ytp-delhi-modern", "ytp-delhi-modern-icons");
        const classicAfterWidthOn = getComputedStyle(nat, "::after").width;
        player.classList.add("ytp-delhi-modern", "ytp-delhi-modern-icons");
        return { ...delhiOn, classicAfterWidthOn };
      })()`);
      assert.equal(onVisual.iconPathD, DELHI_ON_D);
      assert.equal(onVisual.buttonOpacity, "1");
      assert.equal(onVisual.classicAfterWidthOn, "24px");
      assert.equal(await evaluate(session, 'window.__yttSourceTest.nativeKeyCs'), beforeKeyCCount);
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true })'), false);

      // 状态矩阵：开启 YTT 翻译 -> 显示外部译文；开启双语 -> 仅外部原文+外部译文；关闭翻译 -> 回退外部原文
      await iframe('document.getElementById("externalSubtitleBack").click(); true');
      await iframe('document.getElementById("sourceBack").click(); true');
      await until(() => iframe('document.getElementById("enabled")?.checked === false'));
      await iframe('document.getElementById("enabled").click(); true');
      await until(() => evaluate(activeWorker, "globalThis.__extFetchCount > 0"));
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文一")'));
      await iframe('document.getElementById("bilingual").click(); true');
      await until(() => evaluate(session, '(() => { const el = document.querySelector("#ytt-subtitle-overlay"); return el && el.textContent.includes("External line one") && el.textContent.includes("外部译文一") && !el.textContent.includes("Native English caption"); })()'));
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true })'), false);
      await iframe('document.getElementById("bilingual").click(); true');
      await iframe('document.getElementById("enabled").click(); true');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("External line one") && !document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文一")'));
      await iframe('document.getElementById("enabled").click(); true');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文一")'));

      // 暂停、Seek 与时间轴偏移 +0.5s 实时生效，无有效 Cue 间隙不显示原生字幕
      await evaluate(session, '(() => { const v = document.querySelector("#movie_player video"); v.pause(); v.currentTime = 11; v.dispatchEvent(new Event("seeked")); return true; })()');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文二")'));
      await iframe('document.getElementById("openSourcePage").click(); true');
      await iframe('document.getElementById("openExternalSubtitlePage").click(); true');
      await until(() => iframe('document.getElementById("externalSubtitlePanelView").hidden === false'));
      await iframe('document.querySelector(\'[data-offset-delta="500"]\').click(); true');
      await until(() => iframe('document.getElementById("externalOffsetValue").textContent === "+0.5s"'));
      await evaluate(session, '(() => { const v = document.querySelector("#movie_player video"); v.currentTime = 0.2; v.dispatchEvent(new Event("seeked")); return true; })()');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.style.display === "none"'));
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true })'), false);
      await evaluate(session, '(() => { const v = document.querySelector("#movie_player video"); v.currentTime = 0.6; v.dispatchEvent(new Event("seeked")); return true; })()');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() === true && document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文一")'));

      // 刷新恢复与 SPA 导航往返（含 +0.5s 偏移持久化恢复）
      await command("Page.reload", {}, session);
      await until(() => evaluate(session, '!!document.querySelector("#primary")'));
      await mountControllableNativePlayer(session, videoId, true);
      await evaluate(session, '(() => { const v = document.querySelector("#movie_player video"); v.currentTime = 0.2; v.dispatchEvent(new Event("seeked")); return true; })()');
      await until(() => evaluate(session, 'document.getElementById("movie_player").classList.contains("ytt-external-captions-active") && document.querySelector("#ytt-subtitle-overlay")?.style.display === "none"'));
      await evaluate(session, '(() => { const v = document.querySelector("#movie_player video"); v.currentTime = 0.6; v.dispatchEvent(new Event("seeked")); return true; })()');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() === true && document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文一")'));
      assert.equal(await evaluate(session, 'document.getElementById("ytt-external-captions-button")'), null);
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true })'), false);

      await evaluate(session, `window.dispatchEvent(new Event("yt-navigate-start")); history.pushState({}, "", "/watch?v=spaother0002"); window.dispatchEvent(new Event("yt-navigate-finish")); true`);
      await until(() => evaluate(session, 'new URL(location.href).searchParams.get("v") === "spaother0002" && !document.getElementById("movie_player").classList.contains("ytt-external-captions-active")'));
      await evaluate(session, `window.dispatchEvent(new Event("yt-navigate-start")); history.back(); window.dispatchEvent(new Event("yt-navigate-finish")); true`);
      await until(() => evaluate(session, 'new URL(location.href).searchParams.get("v") === ' + JSON.stringify(videoId) + ' && !!document.querySelector("#movie_player video")'));
      await evaluate(session, '(() => { const v = document.querySelector("#movie_player video"); v.currentTime = 0.6; v.dispatchEvent(new Event("seeked")); return true; })()');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文一")'));

      // 切回 YouTube 字幕来源：停止外部渲染、解除抑制、原生按钮连续正常开关，且保留已导入外部文件
      await evaluate(session, 'document.querySelector("#ytt-player-button").click(); true');
      const iframeReloaded = await playerPanelWorld(session, origin);
      await until(() => evaluate(session, playerPanelVisible));
      await until(() => iframeReloaded('document.getElementById("mainPanelView").hidden === false'));
      await iframeReloaded('if (document.getElementById("enabled").checked) { document.getElementById("enabled").click(); } true');
      await iframeReloaded('document.getElementById("openSourcePage").click(); true');
      await until(() => iframeReloaded('document.querySelectorAll("#youtubeTrackList .source-track-row").length === 13'));
      await iframeReloaded('document.querySelectorAll("#youtubeTrackList .source-track-row")[0].click(); true');
      await until(() => iframeReloaded('document.getElementById("sourceSummary")?.textContent === "English"'));
      await until(() => evaluate(session, '!document.querySelector("#ytt-subtitle-overlay") && !document.getElementById("movie_player").classList.contains("ytt-external-captions-active")'));
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed")'), "true");
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button-icon svg path").getAttribute("d")'), DELHI_ON_D);
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true })'), true);

      // 切回 YouTube 后原生按钮与 KeyC 可连续正常开关（不卡在始终显示或始终关闭）
      await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "false" && document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true }) === false'));
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button-icon svg path").getAttribute("d")'), DELHI_OFF_D);
      await evaluate(session, 'window.focus(); document.getElementById("movie_player").focus(); true');
      await pressKeyC();
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "true" && document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true }) === true'));
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button-icon svg path").getAttribute("d")'), DELHI_ON_D);
      await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "false" && document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true }) === false'));
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button-icon svg path").getAttribute("d")'), DELHI_OFF_D);

      // 再次从“使用外部字幕”切回外部来源，直接复用缓存译文（零新 API 请求）
      const fetchBeforeReSwitch = await evaluate(activeWorker, "globalThis.__extFetchCount");
      await iframeReloaded('document.getElementById("openSourcePage").click(); true');
      await iframeReloaded('document.getElementById("openExternalSubtitlePage").click(); true');
      await until(() => iframeReloaded('document.getElementById("useExternalSubtitle")?.hidden === false'));
      await iframeReloaded('if (!document.getElementById("enabled").checked) { document.getElementById("enabled").click(); } true');
      await iframeReloaded('document.getElementById("useExternalSubtitle").click(); true');
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() === true && document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("外部译文一")'));
      assert.equal(await evaluate(activeWorker, "globalThis.__extFetchCount"), fetchBeforeReSwitch);
      assert.equal(await evaluate(session, 'document.getElementById("ytt-external-captions-button")'), null);

      // 移除外部字幕并确认完整恢复原生按钮与原生行为
      await iframeReloaded('document.getElementById("removeExternalSubtitle").click(); true');
      await until(() => iframeReloaded('document.getElementById("externalConfirmBox").hidden === false'));
      await iframeReloaded('document.getElementById("confirmRemoveExternal").click(); true');
      await until(() => iframeReloaded('document.getElementById("externalEmptyState").hidden === false'));
      await until(() => evaluate(session, '!document.querySelector("#ytt-subtitle-overlay") && !document.getElementById("movie_player").classList.contains("ytt-external-captions-active")'));

      // 8.1b 无手动源语言场景：验证 Chrome 本地失败回退原文且不改用云端，以及历史手动 sourceLanguage 不阻塞云端自动翻译
      const fetchBeforeAutoLang = await evaluate(activeWorker, "globalThis.__extFetchCount");
      await evaluate(
        activeWorker,
        `chrome.storage.local.set({ modelId: "chrome-local-translator", enabled: true, bilingual: false, subtitle: true }).then(() => true)`
      );
      await iframeReloaded(`(() => {
        const dt = new DataTransfer();
        const srt = "1\\n00:00:00,000 --> 00:00:10,000\\nBonjour tout le monde\\n\\n2\\n00:00:10,500 --> 00:00:20,000\\nComment allez-vous\\n";
        dt.items.add(new File([srt], "french.srt", { type: "text/plain" }));
        const input = document.getElementById("externalFileInput");
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`);
      await until(() => iframeReloaded('document.getElementById("externalLoadedState").hidden === false'));
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() === true && document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("Bonjour tout le monde")'));
      assert.equal(await evaluate(activeWorker, "globalThis.__extFetchCount"), fetchBeforeAutoLang);
      // 模拟历史库中残留的手动 sourceLanguage: "zh-CN" 并切回云端模型：仍正常自动翻译法语字幕，不被误判直通
      await evaluate(
        activeWorker,
        `globalThis.__extFrenchFetch = async (url, options) => {
          if (url === "https://api.deepseek.com/chat/completions") {
            globalThis.__extFetchCount++;
            return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({
              translations: [{id: "cue-000001", translatedText: "大家好"}, {id: "cue-000002", translatedText: "你好吗"}]
            })}}]});
          }
          return globalThis.__origExtFetch(url, options);
        };
        globalThis.fetch = globalThis.__extFrenchFetch;
        chrome.storage.local.set({ modelId: "deepseek-flash", enabled: true, bilingual: false, subtitle: true }).then(() => true)`
      );
      await iframeReloaded(`chrome.runtime.sendMessage({ type: "EXTERNAL_SUBTITLE_UPDATE", videoId: ${JSON.stringify(videoId)}, sourceLanguage: "zh-CN" }).then(() => true)`);
      await command("Page.reload", {}, session);
      await until(() => evaluate(session, '!!document.querySelector("#primary")'));
      await mountControllableNativePlayer(session, videoId, false);
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("大家好")'));
      assert.ok((await evaluate(activeWorker, "globalThis.__extFetchCount")) > fetchBeforeAutoLang);
      await evaluate(session, 'document.querySelector("#ytt-player-button").click(); true');
      const iframeAfterReload2 = await playerPanelWorld(session, origin);
      await until(() => evaluate(session, playerPanelVisible));
      await iframeAfterReload2('document.getElementById("openSourcePage").click(); true');
      await iframeAfterReload2('document.getElementById("openExternalSubtitlePage").click(); true');
      await until(() => iframeAfterReload2('document.getElementById("externalLoadedState").hidden === false'));

      // 移除测试用外部字幕并还原原生按钮状态
      await iframeAfterReload2('document.getElementById("removeExternalSubtitle").click(); true');
      await until(() => iframeAfterReload2('document.getElementById("externalConfirmBox").hidden === false'));
      await iframeAfterReload2('document.getElementById("confirmRemoveExternal").click(); true');
      await until(() => iframeAfterReload2('document.getElementById("externalEmptyState").hidden === false'));
      await until(() => evaluate(session, '!document.querySelector("#ytt-subtitle-overlay") && !document.getElementById("movie_player").classList.contains("ytt-external-captions-active")'));
      await evaluate(session, 'document.querySelector(".ytp-subtitles-button").click(); true');
      await until(() => evaluate(session, 'document.querySelector(".ytp-subtitles-button").getAttribute("aria-pressed") === "true" && document.querySelector(".ytp-caption-segment").checkVisibility({ visibilityProperty: true }) === true'));
      await evaluate(session, 'document.querySelector("#ytt-player-button")?.click(); true');

      // 8.2 没有可用原生字幕按钮的视频（无可用轨、禁用/隐藏原生按钮）：验证空状态与兼容按钮回退方案
      await evaluate(
        session,
        `(() => {
          document.querySelector("#movie_player")?.remove();
          document.querySelector("#primary").insertAdjacentHTML("afterbegin",
            '<div id="movie_player" tabindex="-1" style="position:relative;width:700px;height:360px">' +
              '<video style="position:absolute;left:90px;width:520px;height:340px"></video>' +
              '<div class="ytp-chrome-bottom"><div class="ytp-right-controls">' +
                '<button class="ytp-subtitles-button" type="button" disabled aria-disabled="true">CC</button>' +
                '<button class="ytp-settings-button" type="button">Set</button>' +
              '</div></div>' +
            '</div>');
          const p = document.getElementById("movie_player");
          p.getPlayerResponse = () => ({ videoDetails: { videoId: ${JSON.stringify(videoId)} }, captions: {} });
          return true;
        })()`
      );
      await until(() => evaluate(session, 'document.querySelector("#movie_player video").muted && !!document.querySelector("#ytt-player-button")'));
      const noNativeTracksIframe = await playerPanelWorld(session, origin);
      await evaluate(session, 'if (document.getElementById("ytt-settings-panel-host").style.display !== "block") { document.querySelector("#ytt-player-button").click(); } true');
      await until(() => evaluate(session, playerPanelVisible));
      await until(() => noNativeTracksIframe('document.getElementById("sourceSummary")?.textContent === "无字幕"'), 4000);
      await noNativeTracksIframe('if (document.getElementById("enabled").checked) { document.getElementById("enabled").click(); } true');
      await noNativeTracksIframe('document.getElementById("openSourcePage").click(); true');
      await until(() => noNativeTracksIframe('document.getElementById("youtubeTrackEmpty").hidden === false'));
      const emptyHeight = await noNativeTracksIframe('document.getElementById("youtubeTrackEmpty").getBoundingClientRect().height');
      assert.ok(emptyHeight > 0 && emptyHeight <= 48, "empty state should be single compact row: " + emptyHeight);
      await noNativeTracksIframe('document.getElementById("openExternalSubtitlePage").click(); true');
      await until(() => noNativeTracksIframe('document.getElementById("externalSubtitlePanelView").hidden === false'));
      await noNativeTracksIframe(`(() => {
        const dt = new DataTransfer();
        const srt = "1\\n00:00:00,000 --> 00:00:10,000\\nFallback line one\\n";
        dt.items.add(new File([srt], "fallback.srt", { type: "text/plain" }));
        const input = document.getElementById("externalFileInput");
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`);
      await until(() => evaluate(session, '!!document.getElementById("ytt-external-captions-button")'));
      assert.equal(await evaluate(session, 'document.querySelectorAll("#ytt-external-captions-button").length'), 1);
      assert.equal(await evaluate(session, 'document.querySelector(".ytp-subtitles-button").style.display'), "none");
      assert.equal(await evaluate(session, 'document.getElementById("ytt-external-captions-button").classList.contains("ytp-subtitles-button")'), false);
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("Fallback line one")'));
      await evaluate(
        activeWorker,
        `globalThis.fetch = async (url, options) => {
          if (url === "https://api.deepseek.com/chat/completions") {
            return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({
              translations: [{id: "cue-000001", translatedText: "回退译文一"}]
            })}}]});
          }
          return globalThis.__origExtFetch(url, options);
        };
        chrome.storage.local.set({ enabled: true }).then(() => true)`
      );
      await until(() => evaluate(session, 'document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("回退译文一")'));
      await evaluate(session, 'document.getElementById("ytt-external-captions-button").click(); true');
      await until(() => evaluate(session, 'document.getElementById("ytt-external-captions-button").getAttribute("aria-pressed") === "false" && !document.querySelector("#ytt-subtitle-overlay")'));
      await evaluate(session, 'window.focus(); document.getElementById("movie_player").focus?.(); true');
      await pressKeyC();
      await until(() => evaluate(session, 'document.getElementById("ytt-external-captions-button").getAttribute("aria-pressed") === "true" && document.querySelector("#ytt-subtitle-overlay")?.textContent.includes("回退译文一")'));
      await noNativeTracksIframe('document.getElementById("removeExternalSubtitle").click(); true');
      await until(() => noNativeTracksIframe('document.getElementById("externalConfirmBox").hidden === false'));
      await noNativeTracksIframe('document.getElementById("confirmRemoveExternal").click(); true');
      await until(() => evaluate(session, '!document.getElementById("ytt-external-captions-button") && !document.querySelector("#ytt-subtitle-overlay")'));
      // 8.3 从空状态紧凑高度过渡到单条轨道（「韩语（自动生成）」），验证宿主重新扩展且轨道不被裁切
      await evaluate(session, 'document.getElementById("movie_player").style.height = "480px"; true');
      await noNativeTracksIframe('document.getElementById("externalSubtitleBack").click(); true');
      await until(() => noNativeTracksIframe('document.getElementById("sourcePanelView").hidden === false && document.getElementById("youtubeTrackEmpty").hidden === false'));
      const emptyHostHeight = await evaluate(
        session,
        'document.getElementById("ytt-settings-panel-host").getBoundingClientRect().height'
      );
      await evaluate(
        session,
        `(() => {
          const p = document.getElementById("movie_player");
          p.getPlayerResponse = () => ({
            videoDetails: { videoId: ${JSON.stringify(videoId)} },
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  {
                    baseUrl: "https://www.youtube.com/api/timedtext?v=" + ${JSON.stringify(videoId)} + "&lang=ko&kind=asr",
                    name: { simpleText: "韩语（自动生成）" },
                    vssId: "a.ko",
                    languageCode: "ko",
                    kind: "asr"
                  }
                ]
              }
            }
          });
          return true;
        })()`
      );
      await until(() => noNativeTracksIframe('document.querySelectorAll("#youtubeTrackList .source-track-row").length === 1'), 4000);
      const singleTrackLayout = await until(async () => {
        const sample = await noNativeTracksIframe(`(() => {
          const list = document.getElementById("youtubeTrackList");
          const row = list.querySelector(".source-track-row");
          const divider = document.querySelector("#sourcePanelView .source-footer .panel-divider");
          const footer = document.querySelector("#sourcePanelView .source-footer");
          const listRect = list.getBoundingClientRect();
          const rowRect = row.getBoundingClientRect();
          return {
            text: row.textContent.trim(),
            clientHeight: list.clientHeight,
            scrollHeight: list.scrollHeight,
            rowHeight: rowRect.height,
            rowBottom: rowRect.bottom,
            listBottom: listRect.bottom,
            dividerTop: divider.getBoundingClientRect().top,
            footerBottom: footer.getBoundingClientRect().bottom,
            viewportHeight: window.innerHeight
          };
        })()`);
        return sample.clientHeight >= sample.scrollHeight && sample.footerBottom <= sample.viewportHeight + 1 && sample;
      }, 4000);
      assert.equal(singleTrackLayout.text, "韩语（自动生成）");
      assert.ok(singleTrackLayout.viewportHeight > emptyHostHeight, "host should expand from compact empty height");
      assert.ok(singleTrackLayout.rowHeight >= 39.5, "single track row should not shrink: " + singleTrackLayout.rowHeight);
      assert.ok(singleTrackLayout.rowBottom <= singleTrackLayout.listBottom + 1, "single track row should not be clipped");
      assert.ok(singleTrackLayout.listBottom <= singleTrackLayout.dividerTop + 1, "track list should not overlap divider");
      console.log("Subtitle source UI, native button reuse, mutual exclusion and fallback E2E verified");
    } finally {
      await evaluate(
        session,
        'if (window.__yttNativeKeyCListener) { window.removeEventListener("keydown", window.__yttNativeKeyCListener, false); delete window.__yttNativeKeyCListener; } document.querySelector("#ytt-test-editors")?.remove(); document.querySelector("#ytt-player-button")?.click(); document.querySelector("#movie_player")?.remove(); delete window.__yttSourceTest; true'
      );
    }
  }
  if (process.argv.includes("--player-subtitle-only")) {
    await command("Target.activateTarget", { targetId });
    await command("Page.navigate", { url: youtube + watch }, page);
    const position = await subtitleSession(await extensionWorld(page));
    await command("Page.reload", {}, page);
    await until(() =>
      read('typeof fixturePlayerClicks === "undefined" && !!document.querySelector("#primary")')
    );
    await checkSubtitlePositionAfterLoad(page, position);
    console.log("Direct subtitle position controls verified after refresh");
    const restartedWorker = await restartWorker();
    const { targetId: restartedId } = await command("Target.createTarget", { url: "about:blank" });
    const restartedPage = await attach(restartedId);
    await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, restartedPage);
    await command("Page.navigate", { url: youtube + watch }, restartedPage);
    await checkSubtitlePositionAfterLoad(restartedPage, position);
    console.log("Direct subtitle position controls verified after Chrome restart");
    await verifySubtitleSourcePanel(restartedPage, restartedWorker);
    const fixture = await command("Target.createTarget", { url: "about:blank" });
    const menuPage = await attach(fixture.targetId);
    await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, menuPage);
    await command("Page.navigate", { url: youtube + watch }, menuPage);
    await until(() => evaluate(menuPage, '!!document.getElementById("primary")'));
    await command("Page.bringToFront", {}, menuPage);
    try {
      await checkPlayerMenuFrames(menuPage, origin, (expression) =>
        evaluate(restartedWorker, expression)
      );
    } finally {
      await command("Target.closeTarget", { targetId: fixture.targetId });
    }
    return;
  }
  const liveChat = (draftOnly = false) =>
    testLiveChat({
      read,
      readContent: () => extensionWorld(page),
      readWorker: (expression) => evaluate(worker, expression),
      command,
      page,
      until,
      youtube,
      videoId: currentId,
      draftOnly,
      targetId,
      headerOnly: process.argv.includes("--live-chat-header-only")
    });
  if (process.argv.includes("--live-chat-header-only")) {
    await evaluate(worker, `updateApiKey(${JSON.stringify(randomUUID())})`);
    await command("Target.activateTarget", { targetId });
    await liveChat();
    return;
  }
  if (
    process.argv.includes("--live-chat-draft-only") ||
    process.argv.includes("--live-chat-prompt-only")
  ) {
    await evaluate(worker, `updateApiKey(${JSON.stringify(randomUUID())})`);
    await command("Target.activateTarget", { targetId });
    await liveChat(true);
    return;
  }
  if (process.argv.includes("--live-chat-only")) {
    await evaluate(worker, `updateApiKey(${JSON.stringify(randomUUID())})`);
    await command("Target.activateTarget", { targetId });
    await liveChat();
    const settingsUrl = origin + "/src/settings/settings.html";
    const optionsTarget = await command("Target.createTarget", { url: settingsUrl });
    const options = await attach(optionsTarget.targetId);
    const readInterval = (session) =>
      evaluate(
        session,
        `(() => {
        const select = document.getElementById("liveChatAutoTranslateIntervalMs");
        return select && !select.disabled && select.value;
      })()`
      );
    await until(async () => (await readInterval(options)) === "100");
    assert.deepEqual(
      await evaluate(
        options,
        'Array.from(document.querySelector("#liveChatAutoTranslateIntervalMs").options, option => option.value)'
      ),
      ["100", "200", "500", "1000", "2000", "5000"]
    );
    await evaluate(
      options,
      `const select = document.getElementById("liveChatAutoTranslateIntervalMs");
      select.value = "500";
      select.dispatchEvent(new Event("change"));
      true`
    );
    await until(() =>
      evaluate(
        worker,
        'chrome.storage.local.get("liveChatAutoTranslateIntervalMs").then(s => s.liveChatAutoTranslateIntervalMs === 500)'
      )
    );
    const restartedWorker = await restartWorker();
    const restoredTarget = await command("Target.createTarget", { url: settingsUrl });
    const restoredOptions = await attach(restoredTarget.targetId);
    await until(async () => (await readInterval(restoredOptions)) === "500");
    assert.equal(
      await evaluate(
        restartedWorker,
        "YTT.BackgroundSettings.getLiveChatSettings().then(s => s.autoIntervalMs)"
      ),
      500
    );
    console.log("Live chat interval settings persisted after Chrome restart");
    return;
  }
  const commentEditorOnly = process.argv.includes("--comment-editor-only");
  if (process.argv.includes("--channel-home-posts-only")) {
    await evaluate(worker, `updateApiKey(${JSON.stringify(randomUUID())})`);
    const { targetId: postOptions } = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html",
      background: true
    });
    const postOptionsSession = await attach(postOptions);
    await command("Target.activateTarget", { targetId });
    await command("DOM.enable", {}, page);
    const readFeedback = async () => {
      const { root } = await command("DOM.getDocument", { depth: -1, pierce: true }, page);
      const host = root.children
        .find(({ nodeName }) => nodeName === "HTML")
        .children.find(({ nodeName }) => nodeName === "YTT-PAGE-TRANSLATION-BUTTON");
      const status = host?.shadowRoots?.[0]?.children.find(({ nodeName }) => nodeName === "DIV");
      return status?.children?.[0]?.nodeValue;
    };
    const waitForHomeFeedback = async (message) => {
      let actual;
      await until(async () => {
        actual = await readFeedback();
        return actual === message;
      }).catch(() => assert.equal(actual, message));
    };
    const clickHomeFloating = async () => {
      const [x, y] = await read(`(() => {
        const rect = document.querySelector("ytt-page-translation-button").getBoundingClientRect();
        return [rect.left + rect.width / 2, rect.top + rect.height / 2];
      })()`);
      await mouseClick(x, y);
    };
    await testChannelHomeCommunityPosts({
      browse: async (path) => {
        await command("Page.navigate", { url: youtube + path }, page);
        await until(() =>
          read(
            `location.pathname === ${JSON.stringify(path)} && !!document.querySelector("ytt-page-translation-button")`
          )
        );
      },
      read,
      readWorker: (expression) => evaluate(worker, expression),
      readSettings: (expression) => evaluate(postOptionsSession, expression),
      send: async (message) =>
        (await extensionWorld(page))(`chrome.runtime.sendMessage(${JSON.stringify(message)})`),
      clickFloating: clickHomeFloating,
      waitForFeedback: waitForHomeFeedback,
      until,
      reload: () => command("Page.reload", {}, page)
    });
    await command("Target.closeTarget", { targetId: postOptions });
    return;
  }
  if (process.argv.includes("--community-comment-editor-only")) {
    await evaluate(worker, `updateApiKey(${JSON.stringify(randomUUID())})`);
    await evaluate(
      worker,
      `(async () => {
      await chrome.storage.local.set({
        commentComposerModelId: "deepseek-flash", commentComposerTargetLanguage: "fr"
      });
      globalThis.communityDraftRequests = [];
      globalThis.fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        const {comment} = JSON.parse(body.messages[1].content);
        communityDraftRequests.push({ model: body.model, prompt: body.messages[0].content, text: comment });
        return Response.json({choices: [{finish_reason: "stop", message: {
          content: JSON.stringify({translation: "译文 " + comment})
        }}]});
      };
    })()`
    );
    await command("Target.activateTarget", { targetId });
    await command("Page.navigate", { url: youtube + "/post/UgFixture" }, page);
    await until(() => read('!!document.querySelector("#main-editor")'));
    await testCommunityDraftActions({
      read,
      readWorker: (expression) => evaluate(worker, expression),
      mouseClick,
      until
    });
    return;
  }
  const commentPromptOnly = process.argv.includes("--comment-composer-prompt-only");
  const commentI18nOnly = process.argv.includes("--comment-composer-i18n-only");
  if (
    commentPromptOnly ||
    commentEditorOnly ||
    commentI18nOnly ||
    process.argv.includes("--comment-composer-only")
  ) {
    const composerCredential = randomUUID();
    await evaluate(worker, `updateApiKey(${JSON.stringify(composerCredential)})`);
    const { targetId: composerOptions } = await command("Target.createTarget", {
      url: origin + "/src/settings/settings.html",
      background: true
    });
    const composerOptionsSession = await attach(composerOptions);
    await command("Target.activateTarget", { targetId });
    await command("Page.navigate", { url: youtube + watch }, page);
    await until(() => read('!!document.querySelector("ytd-watch-flexy")'));
    await testComposer({
      read,
      readWorker: (expression) => evaluate(worker, expression),
      readSettings: (expression) => evaluate(composerOptionsSession, expression),
      command,
      page,
      targetId,
      until,
      credential: composerCredential,
      videoId: currentId,
      reload: () => command("Page.reload", {}, page),
      promptOnly: commentPromptOnly
    });
    await command("Target.closeTarget", { targetId: composerOptions });
    if (!commentPromptOnly && !commentEditorOnly && !commentI18nOnly) {
      await liveChat(true);
    }
    return;
  }
  if (!process.argv.includes("--description-only")) {
    await command("Target.activateTarget", { targetId });
    await channelNames();
    await channelDescriptions();
    await testShortsComments(page, worker);
  }
  const { targetId: descriptionOptions } = await command("Target.createTarget", {
    url: origin + "/src/settings/settings.html",
    background: true
  });
  const descriptionOptionsSession = await attach(descriptionOptions);
  await testVideoDescription({
    read,
    readIsolated: () => extensionWorld(page),
    readWorker: (expression) => evaluate(worker, expression),
    readOptions: (expression) => evaluate(descriptionOptionsSession, expression),
    command,
    page,
    until,
    watchUrl: youtube + watch
  });
  await command("Target.closeTarget", { targetId: descriptionOptions });
  if (process.argv.includes("--description-only")) {
    return;
  }
  async function sendTitleControl(type) {
    return evaluate(
      worker,
      `(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return chrome.tabs.sendMessage(tab.id, { type: ${JSON.stringify(type)} }, { frameId: 0 });
    })()`
    );
  }
  const marks = () =>
    read(
      'Array.from(document.querySelectorAll(".ytt-title-debug-outline"), node => node.innerText)'
    );
  const detect = async (count) =>
    assert.deepEqual(await sendTitleControl("TITLE_DEBUG_DETECT"), { ok: true, count });
  const clearMarkers = async () =>
    assert.equal((await sendTitleControl("TITLE_DEBUG_CLEAR")).ok, true);

  await command("Page.navigate", { url: youtube + "/" }, page);
  await command("Target.activateTarget", { targetId });
  await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
  assert.deepEqual(await marks(), []);
  const homeText = await read("document.querySelector('main').innerText");
  await detect(2);
  assert.deepEqual(await marks(), ["Legacy title", "Modern title"]);
  assert.equal(await read("document.querySelector('main').innerText"), homeText);
  assert.equal(
    await read('getComputedStyle(document.querySelector(".ytt-title-debug-outline")).outlineWidth'),
    "1px"
  );
  await clearMarkers();
  assert.deepEqual(await marks(), []);

  await read("document.getElementById('later').scrollIntoView(); true");
  assert.deepEqual(await marks(), []);
  await detect(1);
  assert.deepEqual(await marks(), ["Later title"]);
  await read('document.querySelector("#later a").href = "/watch?v=fixture0004"; true');
  await until(async () => (await marks()).length === 0);
  await detect(1);
  await read('document.querySelector("#later").remove(); true');
  await until(async () => (await marks()).length === 0);

  await command("Page.navigate", { url: youtube + watch }, page);
  await until(() => read('!!document.querySelector("ytd-watch-flexy")'));
  await detect(3);
  assert.deepEqual(await marks(), ["Main title", "Legacy title", "Modern title"]);
  await read(`history.pushState({}, "", "/watch?v=fixture0005");
    window.dispatchEvent(new Event("yt-navigate-start")); true`);
  assert.deepEqual(await marks(), []);
  assert.equal((await sendTitleControl("TITLE_DEBUG_DETECT")).code, "navigating");
  await read('window.dispatchEvent(new Event("yt-navigate-finish")); true');
  await detect(0);
  await read("history.back(); true");
  await until(() => read('location.search === "?v=fixture0001"'));
  await detect(3);
  await read("history.forward(); true");
  await until(() => read('location.search === "?v=fixture0005"'));
  assert.deepEqual(await marks(), []);
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/");
    document.querySelector("main").innerHTML = ${JSON.stringify(home)};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  assert.deepEqual(await marks(), []);
  await detect(2);
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", ${JSON.stringify(watch)});
    document.querySelector("main").innerHTML = ${JSON.stringify(playback)};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  assert.deepEqual(await marks(), []);
  await detect(3);
  assert.deepEqual(await evaluate(worker, "titleTestFetches"), []);
  await evaluate(
    worker,
    `(async () => {
    const fixture = crypto.randomUUID();
    await chrome.storage.local.set({ apiKey: fixture });
    globalThis.titleReplies = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      titleTestFetches.push({
        url, model: body.model, authorized: options.headers.Authorization === "Bearer " + fixture,
        prompt: body.messages[0].content, items: JSON.parse(body.messages[1].content).itemsToTranslate
      });
      return new Promise((resolve) => titleReplies.push((incorrectId, unchanged = []) => {
        const translations = titleTestFetches.at(-1).items.map(({id, text}) => ({
          id: incorrectId === true || incorrectId === text ? "wrong-id" : id,
          translation: unchanged.includes(text) ? text : "译文 " + text
        }));
        resolve(Response.json({ choices: [{
          finish_reason: "stop", message: { content: JSON.stringify({ translations }) }
        }] }));
      }));
    };
  })()`
  );
  await command("Page.navigate", { url: youtube + "/" }, page);
  await until(() => read('!!document.querySelector("ytd-rich-grid-renderer")'));
  async function mouseClick(x, y, clickCount = 1) {
    await command(
      "Input.dispatchMouseEvent",
      { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount },
      page
    );
    await command(
      "Input.dispatchMouseEvent",
      { type: "mouseReleased", x, y, button: "left", clickCount },
      page
    );
  }
  function floatingCenter() {
    return read(`(() => {
      const rect = document.querySelector("ytt-page-translation-button").getBoundingClientRect();
      return { x: rect.x + 26, y: rect.y + 26 };
    })()`);
  }
  async function clickFloating() {
    const { x, y } = await floatingCenter();
    await mouseClick(x, y);
  }
  const lines = () =>
    read(
      'Array.from(document.querySelectorAll(".ytt-video-title-replacement"), el => el.textContent)'
    );
  const requests = () => evaluate(worker, "titleTestFetches.length");
  const reply = (incorrectId = false, unchanged = []) =>
    evaluate(
      worker,
      `titleReplies.shift()(${JSON.stringify(incorrectId)}, ${JSON.stringify(unchanged)}); true`
    );
  const clearStored = () => evaluate(worker, "clearTranslationCache()");
  const restore = async (count) => {
    assert.deepEqual(await sendTitleControl("RESTORE_VIDEO_TITLES"), { ok: true, count });
    await clearStored();
  };
  assert.equal(await requests(), 0);
  await read('document.querySelector("#later").hidden = true; true');
  await clickFloating();
  await until(async () => (await requests()) === 1);
  const firstRequest = await evaluate(worker, "titleTestFetches[0]");
  assert.equal(firstRequest.url, "https://api.deepseek.com/chat/completions");
  assert.equal(firstRequest.model, "deepseek-flash");
  assert.equal(firstRequest.authorized, true);
  assert.match(firstRequest.prompt, /简体中文/);
  assert.deepEqual(
    firstRequest.items.map(({ text }) => text),
    ["Legacy title", "Modern title"]
  );
  await reply();
  await until(async () => (await lines()).length === 2);
  assert.deepEqual(await lines(), ["译文 Legacy title", "译文 Modern title"]);
  assert.equal(await read('document.querySelectorAll(".ytt-video-title-translation").length'), 0);
  assert.equal(await read('document.querySelector("#video-title").innerText'), "译文 Legacy title");
  assert.equal(
    await read('document.querySelector("h3").nextElementSibling.textContent'),
    "查看原文"
  );
  await detect(2);
  assert.deepEqual(await marks(), ["译文 Legacy title", "译文 Modern title"]);
  await clearMarkers();
  assert.equal((await lines()).length, 2);
  await clickFloating();
  assert.equal(await requests(), 1);
  await restore(2);
  assert.deepEqual(await lines(), []);
  assert.equal(await read("document.querySelector('main').innerText"), homeText);

  await clickFloating();
  await until(async () => (await requests()) === 2);
  await restore(0);
  await reply();
  await until(() =>
    evaluate(
      worker,
      "deepSeekRequests.size === 0 && sharedTranslationRequests.pending().flights === 0"
    )
  );
  await clickFloating();
  await until(async () => (await requests()) === 3);
  assert.deepEqual(await lines(), []);
  await read(
    'document.querySelector(".ytLockupMetadataViewModelTitle").href = "/watch?v=fixture0008"; true'
  );
  await reply();
  await until(async () => (await lines()).length === 1);
  assert.deepEqual(await lines(), ["译文 Legacy title"]);
  await read('document.querySelector("#video-title").textContent = "Updated title"; true');
  await until(async () => (await lines()).length === 0);

  await read(
    'document.querySelector("#later").hidden = false; document.querySelector("#later").scrollIntoView(); true'
  );
  await clickFloating();
  await until(async () => (await requests()) === 4);
  await reply(true);
  await clickFloating();
  await until(async () => {
    if ((await requests()) === 4) {
      await clickFloating();
    }
    return (await requests()) === 5;
  });
  assert.deepEqual(await lines(), []);
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", ${JSON.stringify(watch)});
    document.querySelector("main").innerHTML = ${JSON.stringify(playback)};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await reply();
  await detect(3);
  await until(async () => (await lines()).length === 2);
  assert.deepEqual(await lines(), ["译文 Legacy title", "译文 Modern title"]);
  await clickFloating();
  await until(async () => (await requests()) === 6);
  assert.deepEqual(await evaluate(worker, "titleTestFetches[5].items.map(({ text }) => text)"), [
    "Main title"
  ]);
  await reply();
  await until(async () => (await lines()).length === 3);
  assert.deepEqual(await lines(), ["译文 Main title", "译文 Legacy title", "译文 Modern title"]);
  assert.equal(
    await read('getComputedStyle(document.querySelector("#primary h1")).fontSize'),
    "24px"
  );

  const { targetId: settingsId } = await command("Target.createTarget", {
    url: origin + "/src/settings/settings.html",
    background: true
  });
  const settings = await attach(settingsId);
  await until(() =>
    evaluate(settings, 'document.getElementById("titleBatchSize")?.disabled === false')
  );
  const fadeSwitch = 'document.getElementById("autoDimPageTranslationButton")';
  const toggleFade = () => evaluate(settings, `${fadeSwitch}.click(); true`);
  const buttonState = () => floatingButtonState(page);
  const waitOpacity = (value) => until(async () => (await buttonState())?.opacity === value);
  const checkIdleFade = async () => {
    const started = performance.now();
    await delay(7200);
    assert.equal((await buttonState()).dimmed, false);
    await waitOpacity(0.35);
    assert.ok(performance.now() - started < 9500, "Button should finish fading near 8 seconds");
  };
  const away = { type: "mouseMoved", x: 1, y: 1 };
  await read('document.documentElement.style.colorScheme = "light"; true');
  await command("Input.dispatchMouseEvent", away, page);
  assert.equal(await evaluate(settings, `${fadeSwitch}.checked`), false);
  await delay(8300);
  const light = await buttonState();
  assert.equal(light.opacity, 1);
  assert.equal(light.background, "rgb(36, 36, 36)");
  assert.equal(light.iconFilter, "none");
  assert.equal(light.border, "1px");
  assert.notEqual(light.shadow, "none");
  assert.deepEqual(light.size, ["52px", "52px", "50%"]);
  await read(`window.fixtureFloating = document.querySelector("ytt-page-translation-button");
    document.documentElement.setAttribute("dark", ""); true`);
  await until(async () => (await buttonState()).background === "rgb(245, 245, 245)");
  assert.equal((await buttonState()).iconFilter, "brightness(0)");
  await read('document.documentElement.removeAttribute("dark"); true');
  await until(async () => (await buttonState()).background === light.background);

  await toggleFade();
  await checkIdleFade();
  const center = await floatingCenter();
  await command("Input.dispatchMouseEvent", { ...center, type: "mouseMoved" }, page);
  await waitOpacity(1);
  await command("Input.dispatchMouseEvent", away, page);
  await checkIdleFade();
  await toggleFade();
  await waitOpacity(1);
  assert.equal(await read("fixtureFloating.isConnected"), true);

  await toggleFade();
  const draggedTo = { x: center.x - 60, y: center.y + 30 };
  await command(
    "Input.dispatchMouseEvent",
    { ...center, type: "mousePressed", button: "left", buttons: 1, clickCount: 1 },
    page
  );
  await command(
    "Input.dispatchMouseEvent",
    { ...draggedTo, type: "mouseMoved", button: "left", buttons: 1 },
    page
  );
  assert.equal((await buttonState()).opacity, 1);
  await command(
    "Input.dispatchMouseEvent",
    { ...draggedTo, type: "mouseReleased", button: "left", clickCount: 1 },
    page
  );
  assert.deepEqual(await floatingCenter(), draggedTo);
  const savedPosition = { x: draggedTo.x - 26, y: draggedTo.y - 26 };
  await until(async () => {
    const saved = await evaluate(worker, "getPageTranslationButtonPosition()");
    return saved.position?.x === savedPosition.x && saved.position?.y === savedPosition.y;
  });
  assert.equal(await requests(), 6);
  await command("Input.dispatchMouseEvent", away, page);
  for (const route of ["/feed/subscriptions", watch]) {
    await read(`window.dispatchEvent(new Event("yt-navigate-start"));
      history.replaceState({}, "", ${JSON.stringify(route)});
      window.dispatchEvent(new Event("yt-navigate-finish")); true`);
    assert.equal(
      await read('document.querySelector("ytt-page-translation-button") === fixtureFloating'),
      true
    );
    assert.deepEqual(await floatingCenter(), draggedTo);
  }
  const fullscreen = await command(
    "Runtime.evaluate",
    {
      expression: "document.querySelector('main').requestFullscreen()",
      userGesture: true,
      awaitPromise: true
    },
    page
  );
  assert.equal(fullscreen.exceptionDetails, undefined);
  await until(() => read("Boolean(document.fullscreenElement && fixtureFloating.hidden)"));
  await read("document.exitFullscreen()");
  await until(() => read("!fixtureFloating.hidden"));
  assert.deepEqual(await floatingCenter(), draggedTo);
  await command("Page.reload", {}, page);
  await until(() => read("!window.fixtureFloating && !!document.querySelector('ytd-watch-flexy')"));
  await until(async () => (await floatingCenter()).x === draggedTo.x);
  assert.deepEqual(await floatingCenter(), draggedTo);
  assert.equal(await evaluate(settings, `${fadeSwitch}.checked`), true);
  await checkIdleFade();
  // 后续页面回归从默认位置启动，避免在异步恢复拖动位置时按旧坐标点击。
  await evaluate(worker, "chrome.storage.local.remove(pageTranslationButtonPositionKey)");
  console.log(
    "Floating button default, idle opacity, hover, toggle, drag, theme, fullscreen and reload passed"
  );

  assert.equal(await evaluate(settings, 'document.getElementById("titleBatchSize").value'), "30");
  assert.equal(await evaluate(settings, 'document.getElementById("titleDisplayMode")'), null);
  assert.equal(await evaluate(settings, 'document.getElementById("titleReplaceOriginal")'), null);
  assert.equal(await evaluate(settings, 'document.getElementById("titleReplaceSidebar")'), null);
  await evaluate(
    settings,
    `const select = document.getElementById("titleBatchSize");
    select.value = "20";
    select.dispatchEvent(new Event("change")); true`
  );
  await until(async () => {
    const values = await evaluate(worker, 'chrome.storage.local.get(["titleBatchSize"])');
    return values.titleBatchSize === 20;
  });
  const sidebarTitle = 'document.querySelector("#related #video-title")';
  const sidebarToggle = 'document.querySelector("#related .ytt-video-title-original-toggle")';
  await until(() => read(`${sidebarTitle}.innerText === "译文 Legacy title"`));
  assert.equal(await read(`${sidebarToggle}.closest("a")`), null);
  await read(`${sidebarToggle}.click(); true`);
  assert.equal(await read(`${sidebarTitle}.innerText`), "Legacy title");
  assert.equal(await read(`${sidebarToggle}.textContent`), "显示译文");
  await read(`${sidebarToggle}.click(); true`);
  assert.equal(await read(`${sidebarTitle}.innerText`), "译文 Legacy title");
  assert.equal(await requests(), 6);
  // 即使历史配置写入 titleReplaceSidebar: false，右侧推荐标题仍保持原位替换，不产生双显附加行。
  await evaluate(worker, "chrome.storage.local.set({ titleReplaceSidebar: false })");
  await delay(100);
  assert.equal(await read(`${sidebarTitle}.innerText`), "译文 Legacy title");
  assert.equal(await read('document.querySelectorAll(".ytt-video-title-translation").length'), 0);
  await read('window.dispatchEvent(new Event("yt-navigate-start")); true');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(await read(`${sidebarTitle}.innerText`), "译文 Legacy title");
  await read('window.dispatchEvent(new Event("yt-navigate-finish")); true');
  await restore(3);

  await command("Target.activateTarget", { targetId });
  await read(`document.querySelector("#primary").style.paddingTop = "1200px";
    for (let i = 0; i < 22; i++) {
      document.querySelector("#related").insertAdjacentHTML("beforeend",
        '<ytd-compact-video-renderer style="min-height:160px"><a href="/watch?v=fixture0006"><span id="video-title">Extra ' + i +
        '</span></a></ytd-compact-video-renderer>');
    }
    window.scrollTo(0, 0); true`);
  await clickFloating();
  await until(async () => (await requests()) === 7);
  assert.equal(await evaluate(worker, "titleTestFetches[6].items[0].text"), "Main title");
  assert.equal(await evaluate(worker, "titleTestFetches[6].items.length"), 12);
  await reply();
  await until(async () => (await requests()) === 8);
  assert.equal(await evaluate(worker, "titleTestFetches[7].items.length"), 8);
  await reply();
  const translatedBatch = [
    "译文 Main title",
    "译文 Legacy title",
    "译文 Modern title",
    ...Array.from({ length: 17 }, (_, index) => `译文 Extra ${index}`)
  ];
  await until(async () => (await lines()).length === translatedBatch.length);
  assert.deepEqual(await lines(), translatedBatch);
  assert.equal(await read('document.querySelector("h1").innerText'), "译文 Main title");
  await restore(20);
  assert.equal(await read('document.querySelector("h1").innerText'), "Main title");
  assert.equal(await read('document.querySelectorAll(".ytt-video-title-replacement").length'), 0);
  const titleSwitch = 'document.getElementById("titleTranslateEnabled")';
  const titleSettings = () =>
    evaluate(
      worker,
      'chrome.storage.local.get(["titleTranslateEnabled", "titleTranslateMain", "titleTranslateSidebar"])'
    );
  assert.equal(await evaluate(settings, `${titleSwitch}.checked`), true);
  await evaluate(settings, `${titleSwitch}.click(); true`);
  await until(async () => {
    const values = await titleSettings();
    return (
      values.titleTranslateEnabled === false &&
      values.titleTranslateMain === false &&
      values.titleTranslateSidebar === false
    );
  });
  // Existing installations can still carry separate values for the two title surfaces.
  await evaluate(
    worker,
    "chrome.storage.local.set({titleTranslateEnabled: true, titleTranslateMain: true})"
  );
  await until(() =>
    evaluate(
      settings,
      `${titleSwitch}.indeterminate && !document.getElementById("titleTranslateStatus").hidden`
    )
  );
  await clickFloating();
  await until(async () => (await requests()) === 9);
  assert.deepEqual(await evaluate(worker, "titleTestFetches[8].items.map(item => item.text)"), [
    "Main title"
  ]);
  await reply();
  await until(async () => (await lines()).length === 1);
  await restore(1);
  await evaluate(
    worker,
    "chrome.storage.local.set({titleTranslateMain: false, titleTranslateSidebar: true})"
  );
  await until(async () => {
    const values = await titleSettings();
    return values.titleTranslateMain === false && values.titleTranslateSidebar === true;
  });
  await clickFloating();
  await until(async () => (await requests()) === 10);
  assert.equal(await evaluate(worker, "titleTestFetches[9].items[0].text"), "Legacy title");
  await restore(0);
  await reply();
  await evaluate(
    worker,
    `chrome.storage.local.set({ commentDisplayMode: "replace" }).then(() => {
    const titleFetch = globalThis.fetch;
    globalThis.commentTestFetches = 0;
    globalThis.fetch = (url, options) => {
      const body = JSON.parse(JSON.parse(options.body).messages[1].content);
      if (!body.comment) {
        return titleFetch(url, options);
      }
      commentTestFetches++;
      return new Promise((resolve) => {
        globalThis.replyToComment = () => resolve(Response.json({ choices: [{
          finish_reason: "stop",
          message: { content: JSON.stringify({ translation: "评论译文" }) }
        }] }));
      });
    };
  })`
  );
  const insertComment = () =>
    read(`document.querySelector("#primary").style.paddingTop = "";
    document.querySelectorAll("#related > :nth-child(n + 3)").forEach((card) => card.remove());
    document.querySelector("#primary").insertAdjacentHTML("beforeend",
      '<ytd-comments><ytd-comment-view-model comment-id="fixture-comment"><div id="content-text">Original comment</div></ytd-comment-view-model></ytd-comments>');
    window.scrollTo(0, 0); true`);
  await insertComment();
  await command("DOM.enable", {}, page);
  const feedback = async ({ visibleOnly = false } = {}) => {
    const { root } = await command("DOM.getDocument", { depth: -1, pierce: true }, page);
    const host = root.children
      .find(({ nodeName }) => nodeName === "HTML")
      .children.find(({ nodeName }) => nodeName === "YTT-PAGE-TRANSLATION-BUTTON");
    const status = host.shadowRoots[0].children.find(({ nodeName }) => nodeName === "DIV");
    return visibleOnly && status.attributes.includes("hidden")
      ? null
      : status.children?.[0]?.nodeValue;
  };
  const waitForFeedback = async (message) => {
    let actual;
    await until(async () => {
      actual = await feedback();
      return actual === message;
    }).catch(() => assert.equal(actual, message));
  };
  await clickFloating();
  await until(async () => (await requests()) === 11);
  await until(() => evaluate(worker, 'typeof replyToComment === "function"'));
  assert.equal(await feedback(), "正在翻译");
  await command("Input.dispatchMouseEvent", away, page);
  await delay(8300);
  assert.equal((await buttonState()).opacity, 1);
  assert.equal(await feedback({ visibleOnly: true }), "正在翻译");
  await reply();
  await until(() => read(`${sidebarTitle}.innerText === "译文 Legacy title"`));
  assert.equal(await feedback(), "正在翻译");
  await evaluate(worker, "replyToComment(); true");
  await waitForFeedback("翻译完成");
  assert.equal(await feedback({ visibleOnly: true }), "翻译完成");
  assert.equal((await buttonState()).opacity, 1);
  await delay(5100);
  assert.equal(await feedback({ visibleOnly: true }), null);
  assert.equal((await buttonState()).opacity, 1);
  const commentBody = 'document.querySelector("ytd-comments #content-text")';
  const commentTranslation = 'document.querySelector(".ytt-comment-translation-text")';
  const commentToggle = 'document.querySelector(".ytt-comment-translation button")';
  assert.equal(await read(`getComputedStyle(${commentBody}).display`), "none");
  assert.equal(await read(`${commentToggle}.textContent`), "查看原文");
  await read(`${commentToggle}.click(); true`);
  assert.equal(await read(`${commentBody}.innerText`), "Original comment");
  assert.equal(await read(`getComputedStyle(${commentTranslation}).display`), "none");
  await read(`${commentToggle}.click(); true`);
  assert.equal(await read(`getComputedStyle(${commentBody}).display`), "none");
  assert.equal(await read(`${commentTranslation}.innerText`), "评论译文");
  await command("Page.reload", {}, page);
  await until(() =>
    read(
      '!!document.querySelector("ytt-page-translation-button") && !document.querySelector("ytd-comments")'
    )
  );
  await insertComment();
  await until(() => read(`${sidebarTitle}.innerText === "译文 Legacy title"`));
  await clickFloating();
  await until(() => read(`${commentTranslation}?.innerText === "评论译文"`));
  assert.equal(await evaluate(worker, "commentTestFetches"), 1);
  assert.equal(await requests(), 11);
  await until(async () => (await feedback())?.endsWith("翻译完成"));
  await restore(2);

  async function browse(path, cold = true) {
    if (cold) {
      await clearStored();
    }
    await command("Page.navigate", { url: youtube + path }, page);
    await until(() => read('!!document.querySelector("ytt-page-translation-button")'));
    if (cold) {
      assert.deepEqual(await lines(), []);
    }
  }
  await browse("/");
  const warmHomeRequest = await requests();
  await clickFloating();
  await until(async () => (await requests()) === warmHomeRequest + 1);
  await reply();
  await until(async () => (await lines()).includes("译文 Legacy title"));
  const warmRequests = await requests();
  await read('document.documentElement.style.colorScheme = "dark"; true');
  for (const [path, markup] of [
    [watch, playback],
    ["/", home]
  ]) {
    await read(`window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", ${JSON.stringify(path)});
      document.querySelector("main").innerHTML = ${JSON.stringify(markup)};
      window.dispatchEvent(new Event("yt-navigate-finish")); true`);
    await until(
      async () =>
        (await lines()).includes("译文 Legacy title") ||
        (await read('document.querySelector("#related #video-title")?.textContent')) ===
          "译文 Legacy title"
    );
    assert.equal(await requests(), warmRequests);
    if (path === watch) {
      assert.equal(await read(`getComputedStyle(${sidebarToggle}).color`), "rgb(170, 170, 170)");
    }
  }
  await browse("/", false);
  await until(async () => (await lines()).includes("译文 Legacy title"));
  assert.equal(await requests(), warmRequests);

  await browse(watch);
  const beforeRapid = await requests();
  await clickFloating();
  await until(async () => (await requests()) === beforeRapid + 1);
  await read(`for (const id of ["fixture0005", "fixture0006", "fixture0007"]) {
    window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", "/watch?v=" + id);
    document.querySelector("ytd-watch-flexy").setAttribute("video-id", id);
    document.querySelector("#primary yt-formatted-string").textContent = "New video " + id;
    window.dispatchEvent(new Event("yt-navigate-finish"));
  } true`);
  await reply();
  await until(() => evaluate(worker, "sharedTranslationRequests.pending().flights === 0"));
  assert.equal(
    await read('document.querySelector("#primary h1").innerText'),
    "New video fixture0007"
  );
  assert.equal(
    await read('!!document.querySelector("#primary .ytt-video-title-replacement")'),
    false
  );
  assert.equal(await requests(), beforeRapid + 1);

  async function translateTitles(expected) {
    const before = await requests();
    await clickFloating();
    await until(async () => (await requests()) === before + 1);
    assert.deepEqual(
      await evaluate(worker, "titleTestFetches.at(-1).items.map(item => item.text)"),
      expected
    );
  }
  await browse("/feed/subscriptions");
  await detect(3);
  await translateTitles(["Live news", "Legacy title", "Live replay"]);
  await reply(false, ["Live news"]);
  await waitForFeedback("翻译完成");
  const priorRequests = await requests();
  await clickFloating();
  await waitForFeedback("翻译完成");
  assert.equal(await requests(), priorRequests);
  await read(`const card = document.querySelector("ytd-video-renderer");
    const clone = card.cloneNode(true);
    clone.querySelector("#video-title").textContent = "Legacy title";
    clone.querySelector("#video-title").classList.remove("ytt-video-title-replacement");
    clone.querySelector(".ytt-video-title-original-toggle")?.remove();
    card.replaceWith(clone); true`);
  await until(async () => (await lines()).includes("译文 Legacy title"));
  await clickFloating();
  await waitForFeedback("翻译完成");
  assert.equal(await requests(), priorRequests);
  await read(`const later = document.querySelector("#continuation");
    later.innerHTML = ${JSON.stringify(lockup("ytLockupMetadataViewModelTitle", "New video"))};
    later.scrollIntoView(); true`);
  await translateTitles(["New video"]);
  await reply();
  await waitForFeedback("翻译完成");

  await browse("/@KBSKpop");
  await detect(4);
  assert.deepEqual(await marks(), [
    "Featured video",
    "Featured playlist section",
    "Modern title",
    "Playlist name"
  ]);
  await translateTitles([
    "Featured playlist section",
    "Playlist name",
    "Featured video",
    "Modern title",
    "Carousel video"
  ]);
  await reply("Carousel video");
  await waitForFeedback("部分内容翻译失败");
  assert.equal(
    await read('document.querySelector("#shelf-playlist-link #title").textContent'),
    "译文 Featured playlist section"
  );
  assert.equal(await read('document.querySelector("#play-all").innerText'), "Play all");
  assert.equal(
    await read('document.querySelector("#shelf-playlist-link").search'),
    "?list=PLshelf"
  );
  assert.equal(
    await read('document.querySelector("#other-section-link #title").innerText'),
    "Other section"
  );
  await translateTitles(["Carousel video"]);
  await reply();
  await waitForFeedback("翻译完成");

  await evaluate(worker, 'chrome.storage.local.set({ targetLanguage: "en" })');
  await browse("/@KBSKpop/videos");
  await detect(1);
  await read(
    'document.querySelector(".ytLockupMetadataViewModelTitle").innerHTML = "<span>Modern title</span>"; window.originalSpan = document.querySelector(".ytLockupMetadataViewModelTitle span"); true'
  );
  await translateTitles(["Modern title"]);
  assert.match(await evaluate(worker, "titleTestFetches.at(-1).prompt"), /English \(en\)/);
  await reply();
  await waitForFeedback("翻译完成");
  assert.equal(
    await read('document.querySelector(".ytLockupMetadataViewModelTitle span") === originalSpan'),
    true
  );
  await restore(1);
  assert.equal(await read("originalSpan.textContent"), "Modern title");

  await browse("/@KBSKpop/streams");
  await translateTitles(["Live replay"]);
  await read('document.querySelector("yt-lockup-view-model").remove(); true');
  await reply();
  await waitForFeedback("翻译失败，请重试");
  await clickFloating();
  await waitForFeedback("暂无可翻译内容");

  await evaluate(worker, "chrome.storage.local.set({ titleTranslateMain: true })");
  await browse(playlist);
  await detect(3);
  assert.deepEqual(await marks(), ["Playlist name", "Legacy title", "Modern title"]);
  await translateTitles(["Playlist name", "Legacy title", "Modern title"]);
  await reply("Legacy title");
  await waitForFeedback("部分内容翻译失败");
  assert.equal(
    await read('document.querySelector("yt-page-header-view-model h1").innerText'),
    "译文 Playlist name"
  );
  await translateTitles(["Legacy title"]);
  await reply();
  await waitForFeedback("翻译完成");
  await read(`const container = document.querySelector("#playlist-continuation");
    container.innerHTML = '<ytd-playlist-video-renderer><a id="video-title" href="/watch?v=fixture0009">Later playlist video</a></ytd-playlist-video-renderer>';
    container.scrollIntoView(); true`);
  await translateTitles(["Later playlist video"]);
  await reply();
  await waitForFeedback("翻译完成");
  const beforePlaylistNavigation = await requests();
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState({}, "", ${JSON.stringify(watchPlaylist)});
    document.querySelector("main").innerHTML = ${JSON.stringify(playbackPlaylist)};
    document.querySelector("#primary yt-formatted-string").innerHTML =
      '<span>Main title </span><a href="/hashtag/tag">#tag</a><button aria-hidden="true">Badge</button>';
    window.originalTitleLink = document.querySelector("h1 a");
    window.originalTitleBadge = document.querySelector("h1 button");
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await detect(4);
  await until(() =>
    read(
      'document.querySelector("ytd-playlist-panel-renderer > a").innerText === "译文 Playlist name"'
    )
  );
  await translateTitles(["Main title #tag", "Main title"]);
  await reply();
  await waitForFeedback("翻译完成");
  assert.equal(
    await read('document.querySelector("ytd-playlist-panel-renderer > a").innerText'),
    "译文 Playlist name"
  );
  assert.equal(await requests(), beforePlaylistNavigation + 1);
  assert.deepEqual(await lines(), [
    "译文 Main title #tagBadge",
    "译文 Playlist name",
    "译文 Main title",
    "译文 Modern title"
  ]);
  assert.equal(await read('document.querySelectorAll(".ytt-video-title-translation").length'), 0);
  assert.equal(await read('document.querySelector("h1 span").textContent'), "译文 Main title ");
  assert.equal(await read('document.querySelector("h1 a") === originalTitleLink'), true);
  assert.equal(
    await read(
      'document.querySelector("h1 button") === originalTitleBadge && originalTitleBadge.textContent === "Badge"'
    ),
    true
  );
  assert.equal(
    await read('document.querySelector("ytd-playlist-panel-video-renderer[selected] a").search'),
    "?v=fixture0001&list=PLfixture"
  );
  assert.equal(
    await read(
      'document.querySelector("ytd-playlist-panel-video-renderer[selected] a #video-title").textContent'
    ),
    "译文 Main title"
  );
  const mainToggle = 'document.querySelector("#primary .ytt-video-title-original-toggle")';
  const playlistToggle =
    'document.querySelector("ytd-playlist-panel-renderer .ytt-video-title-original-toggle")';
  await read(`
    const style = document.createElement("style");
    style.textContent = \`
      :root {
        --yt-spec-text-primary: #0f0f0f;
        --yt-spec-text-secondary: #595959;
        --yt-spec-call-to-action: #065fd4;
      }
      :root[dark] {
        --yt-spec-text-primary: #f1f1f1;
        --yt-spec-text-secondary: #b3b3b3;
        --yt-spec-call-to-action: #8ab4f8;
      }
      #primary { color: #000; }
      #primary h1 { color: var(--yt-spec-text-primary); }
    \`;
    document.head.append(style);
    ${mainToggle}.scrollIntoView({ block: "center" });
    true
  `);
  const mainToggleStyle = () =>
    read(`(() => {
      const style = getComputedStyle(${mainToggle});
      return [style.color, style.textDecorationLine];
    })()`);
  const mainTitleColor = () => read('getComputedStyle(document.querySelector("h1 span")).color');
  await command("Input.dispatchMouseEvent", away, page);
  await read(`document.documentElement.setAttribute("dark", "");
    const titleContainer = document.querySelector("#primary").style;
    titleContainer.setProperty("--yt-spec-text-primary", "initial");
    titleContainer.setProperty("--yt-spec-text-secondary", "initial"); true`);
  assert.deepEqual(await mainToggleStyle(), ["rgb(170, 170, 170)", "none"]);
  await read('document.documentElement.removeAttribute("dark"); true');
  assert.deepEqual(await mainToggleStyle(), ["rgb(96, 96, 96)", "none"]);
  await read(`titleContainer.removeProperty("--yt-spec-text-primary");
    titleContainer.removeProperty("--yt-spec-text-secondary"); true`);
  assert.deepEqual(await mainToggleStyle(), ["rgb(89, 89, 89)", "none"]);
  assert.equal(await mainTitleColor(), "rgb(15, 15, 15)");
  const toggleCenter = await read(`(() => {
    const rect = ${mainToggle}.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  await command("Input.dispatchMouseEvent", { ...toggleCenter, type: "mouseMoved" }, page);
  await until(() => read(`${mainToggle}.matches(":hover")`));
  assert.deepEqual(await mainToggleStyle(), [await mainTitleColor(), "none"]);
  await read('document.documentElement.setAttribute("dark", ""); true');
  assert.equal(await mainTitleColor(), "rgb(241, 241, 241)");
  assert.deepEqual(await mainToggleStyle(), [await mainTitleColor(), "none"]);
  await read('titleContainer.setProperty("--yt-spec-text-primary", "initial"); true');
  assert.deepEqual(await mainToggleStyle(), ["rgb(241, 241, 241)", "none"]);
  await read('titleContainer.removeProperty("--yt-spec-text-primary"); true');
  await command("Input.dispatchMouseEvent", away, page);
  assert.deepEqual(await mainToggleStyle(), ["rgb(179, 179, 179)", "none"]);
  assert.equal(await read(`getComputedStyle(${playlistToggle}).color`), "rgb(179, 179, 179)");
  assert.equal(await read(`getComputedStyle(${playlistToggle}).textDecorationLine`), "none");
  await read(`${mainToggle}.click(); true`);
  assert.equal(await read('document.querySelector("h1 span").textContent'), "Main title ");
  assert.equal(await read(`${mainToggle}.textContent`), "显示译文");
  assert.deepEqual(await mainToggleStyle(), ["rgb(179, 179, 179)", "none"]);
  await read(`${mainToggle}.click(); true`);
  assert.equal(await read('document.querySelector("h1 span").textContent'), "译文 Main title ");
  assert.equal(await read(`${mainToggle}.textContent`), "查看原文");
  await read('document.querySelector("h1 span").textContent = "Main title "; true');
  await until(() => read('document.querySelector("h1 span").textContent === "译文 Main title "'));
  assert.deepEqual(await mainToggleStyle(), ["rgb(179, 179, 179)", "none"]);
  await clickFloating();
  await waitForFeedback("翻译完成");
  assert.equal(await requests(), beforePlaylistNavigation + 1);
  await restore(4);
  assert.equal(await read('document.querySelector("h1 span").textContent'), "Main title ");
  assert.deepEqual(await lines(), []);

  await browse("/feed/subscriptions");
  await evaluate(worker, "chrome.storage.local.set({ titleBatchSize: 10 })");
  await read(`const root = document.querySelector("ytd-browse");
    root.innerHTML = '<div id="grid" style="display:grid;grid-template-columns:repeat(4, 1fr)"></div>' +
      '<div style="height:1200px"></div><div id="continuation"></div>';
    const grid = root.querySelector("#grid");
    for(let i=0;i<14;i++) {
      grid.insertAdjacentHTML("beforeend", '<ytd-video-renderer style="height:48px"><a id="video-title" href="/watch?v=visible' +
        String(i).padStart(4, "0") + '">Visible ' + i + '</a></ytd-video-renderer>');
    }
    document.querySelector("#continuation").innerHTML = '<ytd-video-renderer><a id="video-title" href="/watch?v=fixture0009">Offscreen title</a></ytd-video-renderer>'; true`);
  await detect(14);
  await translateTitles(Array.from({ length: 10 }, (_, i) => "Visible " + i));
  await reply("Visible 4");
  await waitForFeedback("部分内容翻译失败");
  await translateTitles([
    "Visible 10",
    "Visible 11",
    "Visible 12",
    "Visible 13",
    "Offscreen title",
    "Visible 4"
  ]);
  await reply();
  await waitForFeedback("翻译完成");

  await browse("/");
  const navigateTitleFixture = (path, markup) =>
    read(`window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", ${JSON.stringify(path)});
      document.querySelector("main").innerHTML = ${JSON.stringify(markup)};
      window.scrollTo(0, 0);
      window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await navigateTitleFixture(historyPath, watchHistory);
  await detect(3);
  const historySources = ["Watched video", "Legacy history video", "Watched Short"];
  const historyTranslations = historySources.map((source) => "译文 " + source);
  assert.deepEqual(await marks(), historySources);
  await clearMarkers();
  await translateTitles(historySources);
  await reply();
  await waitForFeedback("翻译完成");
  assert.deepEqual(await lines(), historyTranslations);
  const historyTitle = 'document.querySelector("#history-items h3 a")';
  const historyToggle = 'document.querySelector("#history-items .ytt-video-title-original-toggle")';
  assert.equal(await read(`${historyTitle}.textContent`), "译文 Watched video");
  await read(`${historyToggle}.click(); true`);
  assert.equal(await read(`${historyTitle}.textContent`), "Watched video");
  await read(`${historyToggle}.click(); true`);
  assert.equal(await read(`${historyTitle}.textContent`), "译文 Watched video");

  const beforeHistoryRestore = await requests();
  await read(`for (const filter of ["history-videos", "history-all"]) {
    document.getElementById(filter).addEventListener("click", () => {
      document.querySelector("#history-items").innerHTML = ${JSON.stringify(historyCards)};
    });
  } true`);
  for (const filter of ["history-videos", "history-all"]) {
    await read(`document.getElementById("${filter}").click(); true`);
    await until(async () => (await lines()).includes("译文 Watched Short"));
    assert.deepEqual(await lines(), historyTranslations);
  }
  await command("Page.reload", {}, page);
  await until(async () => (await lines()).includes("译文 Watched Short"));
  assert.deepEqual(await lines(), historyTranslations);
  assert.equal(await requests(), beforeHistoryRestore);

  const laterHistory = 'document.querySelector("#history-continuation")';
  const laterTitle = `${laterHistory}.querySelector("h3 a")`;
  await read(`${laterHistory}.innerHTML = ${JSON.stringify(historyCard("More history", "/shorts/history0004"))};
    ${laterHistory}.scrollIntoView(); true`);
  await translateTitles(["More history"]);
  await read(`${laterTitle}.href = "/shorts/history0005";
    ${laterTitle}.querySelector("span").textContent = "Reused history card"; true`);
  await reply();
  await until(async () => (await feedback())?.includes("翻译失败"));
  assert.equal(await read(`${laterHistory}.querySelector(".ytt-video-title-replacement")`), null);
  await translateTitles(["Reused history card"]);
  await reply();
  await until(async () => (await lines()).includes("译文 Reused history card"));

  await read(`${laterTitle}.href = "/shorts/history0006";
    ${laterTitle}.querySelector("span").textContent = "History before navigation";
    window.addEventListener("popstate", () => {
      document.querySelector("main").innerHTML = ${JSON.stringify(watchHistory)};
    }, { once: true }); true`);
  await translateTitles(["History before navigation"]);
  await navigateTitleFixture(watch, playback);
  await reply();
  await until(() => evaluate(worker, "sharedTranslationRequests.pending().flights === 0"));
  assert.deepEqual(await lines(), []);
  await read("history.back(); true");
  await until(async () => (await lines()).includes("译文 Watched Short"));
  assert.equal(await read("location.pathname"), historyPath);
  assert.deepEqual(await lines(), historyTranslations);
  assert.equal(await requests(), beforeHistoryRestore + 3);
  await restore(3);
  const batchTitles = Array.from({ length: 11 }, (_, index) => "History batch " + index);
  const batchCards = batchTitles
    .map((title, index) =>
      historyCard(title, "/watch?v=histbatch" + String(index).padStart(2, "0"))
    )
    .join("");
  await read(
    `document.querySelector("#history-items").innerHTML = ${JSON.stringify(batchCards)}; true`
  );
  await translateTitles(batchTitles.slice(0, 10));
  await reply();
  await waitForFeedback("翻译完成");
  await read('document.querySelector("#history-items").replaceChildren(); true');
  await clickFloating();
  await waitForFeedback("暂无可翻译内容");
  console.log("History title translation, identity, filters, cache and navigation passed");

  await browse("/");
  await navigateTitleFixture(downloadsPath, downloadsFixture);
  const downloadsWorld = await extensionWorld(page);
  await detect(2);
  assert.deepEqual(
    await downloadsWorld(
      "YTT.TitleDetector.detect().map(({ videoId, originalText }) => [videoId, originalText])"
    ),
    [
      ["download001", cssClippedTitle],
      ["download002", fullDownloadTitle]
    ]
  );
  const downloadTitles = "#downloads-items yt-formatted-string#video-title";
  const clipped = `document.querySelectorAll(${JSON.stringify(downloadTitles)})[0]`;
  const shortened = `document.querySelectorAll(${JSON.stringify(downloadTitles)})[1]`;
  assert.equal(await read(`${clipped}.scrollWidth > ${clipped}.clientWidth`), true);
  await clearMarkers();

  const emulateOffline = (offline) =>
    command(
      "Network.emulateNetworkConditions",
      { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
      page
    );
  const beforeDownloads = await requests();
  await emulateOffline(true);
  await until(() => read("!navigator.onLine"));
  await clickFloating();
  await waitForFeedback("翻译失败，请重试");
  assert.equal(await requests(), beforeDownloads);
  assert.deepEqual(await lines(), []);
  await emulateOffline(false);
  await until(() => read("navigator.onLine"));

  await translateTitles([cssClippedTitle, fullDownloadTitle]);
  await reply();
  await waitForFeedback("翻译完成");
  assert.deepEqual(await lines(), ["译文 " + cssClippedTitle, "译文 " + fullDownloadTitle]);
  assert.equal(await read(`${shortened}.textContent`), "译文 " + fullDownloadTitle);
  const downloadToggle = `${shortened}.closest("h3").nextElementSibling`;
  await read(`${downloadToggle}.click(); true`);
  assert.equal(await read(`${shortened}.textContent`), "Downloaded title…");
  await read(`${downloadToggle}.click(); true`);
  await until(() =>
    read(`${shortened}.textContent === ${JSON.stringify("译文 " + fullDownloadTitle)}`)
  );
  await command("Page.reload", {}, page);
  await until(() =>
    read(`${shortened}?.textContent === ${JSON.stringify("译文 " + fullDownloadTitle)}`)
  );
  await emulateOffline(true);
  await clickFloating();
  await waitForFeedback("翻译完成");
  assert.equal(await requests(), beforeDownloads + 1);
  await emulateOffline(false);

  await read(`window.addEventListener("popstate", () => {
    document.querySelector("main").innerHTML = location.pathname === ${JSON.stringify(downloadsPath)}
      ? ${JSON.stringify(downloadsFixture)} : ${JSON.stringify(watchHistory)};
  }); true`);
  await navigateTitleFixture(historyPath, watchHistory);
  assert.deepEqual(await lines(), []);
  await read("history.back(); true");
  await until(async () => (await lines()).length === 2);
  await read("history.forward(); true");
  await until(() => read(`location.pathname === ${JSON.stringify(historyPath)}`));
  assert.deepEqual(await lines(), []);
  await read("history.back(); true");
  await until(async () => (await lines()).length === 2);
  assert.equal(await requests(), beforeDownloads + 1);

  await read(`const items = document.getElementById("downloads-items");
    items.prepend(items.children[1]); true`);
  assert.deepEqual(await lines(), ["译文 " + fullDownloadTitle, "译文 " + cssClippedTitle]);
  const reused = 'document.querySelector("#downloads-items a#video-title-link")';
  await read(`${reused}.title = "Downloaded title for another version"; true`);
  await until(async () => (await lines()).length === 1);
  await translateTitles(["Downloaded title for another version"]);
  await read(`${reused}.href = "/watch?v=download010&list=PPSV";
    ${reused}.title = "Downloaded title after card reuse"; true`);
  await reply();
  await until(async () => (await feedback())?.includes("翻译失败"));
  assert.deepEqual(await lines(), ["译文 " + cssClippedTitle]);
  await translateTitles(["Downloaded title after card reuse"]);
  await reply();
  await until(async () => (await lines()).length === 2);
  await read(`${reused}.closest("ytd-rich-item-renderer").remove(); true`);
  assert.deepEqual(await lines(), ["译文 " + cssClippedTitle]);

  const downloadsBatch = Array.from({ length: 11 }, (_, index) => "Downloads batch " + index);
  const downloadBatchCards = downloadsBatch
    .map((title, index) =>
      downloadCard(title, "/watch?list=PPSV&v=dlbatch" + String(index).padStart(4, "0"))
    )
    .join("");
  await read(
    `document.querySelector("#downloads-items").insertAdjacentHTML("afterbegin", ${JSON.stringify(downloadBatchCards)}); true`
  );
  await translateTitles(downloadsBatch.slice(0, 10));
  await reply();
  await waitForFeedback("翻译完成");
  await translateTitles(downloadsBatch.slice(10));
  await reply();
  await waitForFeedback("翻译完成");
  await restore(12);
  assert.deepEqual(await lines(), []);
  console.log("Downloads title IDs, complete metadata, offline cache and list lifecycle passed");
  if (process.argv.includes("--downloads-titles-only")) {
    return;
  }

  await browse("/@KBSKpop/playlists");
  await translateTitles(["Playlist name"]);
  await reply();
  await waitForFeedback("翻译完成");

  await browse(watch);
  await read(`document.querySelector("#primary").insertAdjacentHTML("afterbegin",
    '<div id="movie_player" style="position:relative;width:740px;height:350px;background:#ddd">' +
    '<div class="html5-video-container" style="position:absolute;inset:0"></div>' +
    '<div class="ytp-chrome-bottom" style="position:absolute;bottom:0;height:30px;width:100%">' +
    '<button class="ytp-subtitles-button" aria-pressed="false">CC</button>' +
    '<input type="range" id="seek" value="0" style="width:200px"></div></div>');
    window.fixturePaused = false;
    window.nativeDoubleClicks = 0;
    const surface = document.querySelector(".html5-video-container");
    surface.addEventListener("click", () => { fixturePaused = !fixturePaused; });
    surface.addEventListener("dblclick", () => { nativeDoubleClicks++; }); true`);
  const panelVisible = () =>
    read(
      '(() => { const h = document.querySelector("#ytt-settings-panel-host"); return !!h && h.style.display === "block" && h.style.visibility !== "hidden" && !h.inert; })()'
    );
  async function openPanel() {
    await until(() => read('!!document.querySelector("#ytt-player-button")'));
    await read('document.querySelector("#ytt-player-button").click(); true');
    await until(panelVisible);
  }
  const paused = () => read("fixturePaused");
  async function playerPoint(selector, x, y) {
    return read(`(() => {
      const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: r.left + ${x}, y: r.top + ${y} };
    })()`);
  }
  await openPanel();
  const panelReader = await playerPanelWorld(page, origin);
  const savedAppearance = await evaluate(
    worker,
    'chrome.storage.local.get("subtitleAppearance").then(s => s.subtitleAppearance)'
  );
  const hostHeight = () => read('document.getElementById("ytt-settings-panel-host").offsetHeight');
  await until(() => hostHeight().then((height) => height > 200));
  const mainHeight = await hostHeight();
  assert.equal(
    await panelReader('document.querySelector("#subtitlePreview, [name=scene]") === null'),
    true
  );
  assert.deepEqual(
    await panelReader(`Array.from(document.querySelectorAll(".menu-list .menu-row"), (row) =>
      row.querySelector("input")?.id || row.id
    )`),
    ["enabled", "bilingual", "tokenSaving", "openSourcePage", "openStylePage", "openPositionPage"]
  );
  assert.deepEqual(
    await panelReader(`(() => {
      const rect = (id) => document.getElementById(id).getBoundingClientRect();
      const retry = rect("retrySession");
      const translated = rect("exportTranslated");
      const original = rect("exportOriginal");
      return [retry.top < translated.top, translated.top === original.top,
        retry.left === translated.left, retry.right === original.right];
    })()`),
    [true, true, true, true]
  );
  await until(() =>
    evaluate(settings, 'document.querySelector("#customAppearance")?.disabled === false')
  );
  assert.equal(
    await evaluate(settings, 'document.querySelector("[data-player-only]") === null'),
    true
  );
  assert.equal(
    await evaluate(
      settings,
      'getComputedStyle(document.querySelector("#section-subtitles .setting-card")).borderTopWidth'
    ),
    "0px"
  );
  await evaluate(
    settings,
    `if (!document.querySelector("#customAppearance").checked) {
      document.querySelector("#customAppearance").click();
    } true`
  );
  await until(() => panelReader('document.querySelector("#customAppearance").checked'));
  assert.equal(await panelReader('document.getElementById("styleSummary").textContent'), "自定义");
  await panelReader('document.getElementById("openStylePage").click(); true');
  assert.equal(await panelReader("document.activeElement.id"), "styleBack");
  assert.equal(await panelReader('document.getElementById("mainPanelView").hidden'), true);
  assert.equal(
    await panelReader(
      'document.querySelector("#stylePanelView .card, #subtitlePreview, [name=scene]") === null'
    ),
    true
  );
  assert.equal(
    await evaluate(
      settings,
      'document.querySelector("#subtitlePreview, .preview-scene, [name=scene]") === null'
    ),
    true
  );
  await panelReader(`document.querySelector('input[name="color"][value="yellow"]').click(); true`);
  await until(() =>
    panelReader(`document.querySelector('input[name="color"][value="yellow"]').checked`)
  );
  await until(() =>
    evaluate(settings, `document.querySelector('input[name="color"][value="yellow"]').checked`)
  );
  await panelReader('document.getElementById("styleBack").click(); true');
  assert.equal(await panelReader("document.activeElement.id"), "openStylePage");
  await until(() => hostHeight().then((height) => height === mainHeight));
  await evaluate(
    settings,
    `(() => {
      const x = document.querySelector("#positionX");
      x.value = "12.5";
      x.dispatchEvent(new Event("input", { bubbles: true }));
      x.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    })()`
  );
  await until(() =>
    panelReader('document.getElementById("positionSummary").textContent.includes("12.5%")')
  );
  await panelReader('document.getElementById("openPositionPage").click(); true');
  assert.equal(await panelReader("document.activeElement.id"), "positionBack");
  await until(() => hostHeight().then((height) => height < mainHeight));
  await until(() =>
    panelReader('document.querySelector("#positionX:not(:disabled)")?.offsetHeight > 0')
  );
  assert.equal(
    await panelReader(
      'document.querySelector("#positionPanelView .card, #editSubtitlePosition") === null'
    ),
    true
  );
  assert.equal(await panelReader('document.getElementById("positionXValue").value'), "12.5");
  await panelReader('document.getElementById("positionBack").click(); true');
  assert.equal(await panelReader("document.activeElement.id"), "openPositionPage");

  const themeState = await read(`({
    rootDark: document.documentElement.hasAttribute("dark"),
    appDark: document.querySelector("ytd-app")?.hasAttribute("dark") ?? false,
    scheme: document.documentElement.style.colorScheme
  })`);
  const hostShell = await read(`(() => {
    const css = getComputedStyle(document.getElementById("ytt-settings-panel-host"));
    return [css.backgroundColor, css.backdropFilter, css.filter, css.borderRadius, css.boxShadow, css.borderTopWidth];
  })()`);
  assert.deepEqual(hostShell, ["rgba(0, 0, 0, 0.6)", "none", "none", "12px", "none", "0px"]);
  for (const dark of [false, true]) {
    await read(`document.documentElement.toggleAttribute("dark", ${dark});
      document.documentElement.style.colorScheme = "${dark ? "dark" : "light"}";
      document.querySelector("ytd-app")?.toggleAttribute("dark", ${dark}); true`);
    await until(() =>
      panelReader(`document.documentElement.dataset.theme === "${dark ? "dark" : "light"}"`)
    );
    const panelStyles = await panelReader(`(() => {
      const style = (selector, prop) => getComputedStyle(document.querySelector(selector))[prop];
      return {
        body: style("body", "backgroundColor"),
        card: style(".card", "backgroundColor"),
        weight: style(".menu-row", "fontWeight"),
        retry: style("#retrySession", "backgroundColor"),
        retryWeight: style("#retrySession", "fontWeight"),
        exports: style("#exportTranslated", "backgroundColor"),
        on: style("#customAppearance", "backgroundColor"),
        range: style("#captionSize", "accentColor"),
        segment: style(".segments input:checked + span", "backgroundColor")
      };
    })()`);
    assert.deepEqual(panelStyles, {
      body: "rgba(0, 0, 0, 0)",
      card: "rgba(0, 0, 0, 0)",
      weight: "400",
      retry: "rgb(90, 90, 90)",
      retryWeight: "500",
      exports: "rgb(70, 70, 70)",
      on: "rgba(255, 255, 255, 0.3)",
      range: "rgb(189, 189, 189)",
      segment: "rgb(100, 100, 100)"
    });
  }
  await read(`document.documentElement.toggleAttribute("dark", ${themeState.rootDark});
    document.documentElement.style.colorScheme = ${JSON.stringify(themeState.scheme)};
    document.querySelector("ytd-app")?.toggleAttribute("dark", ${themeState.appDark}); true`);
  await command("Target.activateTarget", { targetId });
  const switchFocus = () =>
    panelReader(`(() => {
      const input = document.getElementById("bilingual");
      return [document.activeElement === input, getComputedStyle(input).outlineStyle,
        getComputedStyle(input.closest("label")).outlineStyle];
    })()`);
  await panelReader('document.getElementById("enabled").focus(); true');
  for (const type of ["keyDown", "keyUp"]) {
    await command(
      "Input.dispatchKeyEvent",
      { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
      page
    );
  }
  assert.deepEqual(await switchFocus(), [true, "none", "solid"]);
  await panelReader(`document.getElementById("openStylePage").click();
    document.getElementById("resetAppearance").click(); true`);
  await until(() =>
    evaluate(
      settings,
      `document.querySelector('input[name="color"][value="white"]').checked &&
      document.getElementById("positionXValue").value === "12.5"`
    )
  );
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" }, page);
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" }, page);
  await until(async () => !(await panelVisible()));
  assert.equal(await read("document.activeElement.id"), "ytt-player-button");
  await openPanel();
  assert.equal(
    await (
      await playerPanelWorld(page, origin)
    )('document.querySelector(".panel").dataset.view'),
    "main"
  );
  await evaluate(
    worker,
    savedAppearance
      ? `chrome.storage.local.set({ subtitleAppearance: ${JSON.stringify(savedAppearance)} })`
      : 'chrome.storage.local.remove("subtitleAppearance")'
  );
  assert.equal(
    await evaluate(
      settings,
      'document.getElementById("feedback") === null && document.querySelector(".status-row") === null'
    ),
    true
  );
  await evaluate(
    settings,
    `(() => {
    const send = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = (message) => message.type === YTT.Messages.UPDATE_SUBTITLE_APPEARANCE
      ? Promise.resolve({ ok: false })
      : send(message);
    try {
      document.getElementById("customAppearance").click();
    } finally {
      chrome.runtime.sendMessage = send;
    }
    return true;
  })()`
  );
  await until(() =>
    evaluate(
      settings,
      'document.getElementById("settingsFeedback").textContent === "字幕外观保存失败，请重试"'
    )
  );
  console.log(
    "Player panel pages, keyboard focus, neutral styling, and standalone preview verified"
  );
  const surface = await playerPoint(".html5-video-container", 80, 140);
  await mouseClick(surface.x, surface.y);
  assert.equal(await panelVisible(), false);
  assert.equal(await paused(), false);
  await mouseClick(surface.x, surface.y);
  assert.equal(await paused(), true);
  await openPanel();
  await mouseClick(surface.x, surface.y);
  assert.equal(await panelVisible(), false);
  assert.equal(await paused(), true);
  await mouseClick(surface.x, surface.y);
  await mouseClick(surface.x, surface.y, 2);
  assert.equal(await read("nativeDoubleClicks"), 1);

  await openPanel();
  const inside = await playerPoint("#ytt-settings-panel-host", 20, 20);
  await mouseClick(inside.x, inside.y);
  assert.equal(await panelVisible(), true);
  assert.equal(await paused(), true);
  const seek = await playerPoint("#seek", 25, 7);
  await command(
    "Input.dispatchMouseEvent",
    { type: "mousePressed", x: seek.x, y: seek.y, button: "left", buttons: 1, clickCount: 1 },
    page
  );
  await command(
    "Input.dispatchMouseEvent",
    { type: "mouseMoved", x: seek.x + 120, y: seek.y, button: "left", buttons: 1 },
    page
  );
  await command(
    "Input.dispatchMouseEvent",
    { type: "mouseReleased", x: seek.x + 120, y: seek.y, button: "left", clickCount: 1 },
    page
  );
  assert.equal(await panelVisible(), false);
  assert.ok(Number(await read('document.querySelector("#seek").value')) > 50);
  assert.equal(await paused(), true);
  await openPanel();
  await read(
    'window.fixturePanelFrame = document.querySelector("#ytt-settings-panel-frame"); true'
  );
  await read('document.querySelector("#ytt-player-button").click(); true');
  assert.equal(await panelVisible(), false);
  await openPanel();
  assert.equal(await read('document.querySelectorAll("#ytt-settings-panel-frame").length'), 1);
  await read(`history.replaceState({}, "", "/watch?v=M7lc1UVf-VE");
    window.dispatchEvent(new PopStateEvent("popstate")); true`);
  await until(async () => (await panelVisible()) === false);
  await openPanel();
  await read(`history.replaceState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate")); true`);
  await until(async () => (await panelVisible()) === false);
  await read(`history.replaceState({}, "", ${JSON.stringify(watch)});
    window.dispatchEvent(new PopStateEvent("popstate")); true`);
  await openPanel();
  assert.equal(
    await read('document.querySelector("#ytt-settings-panel-frame") === fixturePanelFrame'),
    true
  );
  await read('document.querySelector("#ytt-player-button").click(); true');
  assert.equal(await panelVisible(), false);
  console.log("Title, comment and subtitle panel Chrome fixture tests passed");
  const settingsRead = (expression) => evaluate(settings, expression);
  const readKeyUi = (read) =>
    read(`(() => {
    const input = document.getElementById("apiKey");
    return input ? {
      configured: document.getElementById("keyStatus").textContent,
      fieldEmpty: input.value === "" && !input.hasAttribute("value") && input.type === "password"
    } : null;
  })()`);
  const saveFromUi = (read, credential) =>
    read(`(() => {
    const input = document.getElementById("apiKey");
    input.value = ${JSON.stringify(credential)};
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("saveApiKey").click();
    return input.value === "";
  })()`);
  assert.deepEqual(
    await settingsRead(
      'Array.from(document.getElementById("cacheCapacityMB").options, ({ value }) => value)'
    ),
    ["25", "50", "100", "200"]
  );
  assert.equal(await settingsRead('document.getElementById("cacheCapacityMB").value'), "50");
  await command("Target.activateTarget", { targetId: settingsId });
  await until(() =>
    settingsRead('document.getElementById("cacheUsage").textContent.endsWith(" / 50 MB")')
  );
  await settingsRead(`document.getElementById("cacheTitles").click();
    const capacity = document.getElementById("cacheCapacityMB");
    capacity.value = "25";
    capacity.dispatchEvent(new Event("change")); true`);
  await until(async () => {
    const prefs = await evaluate(worker, "YTT.TranslationCache.settings()");
    return prefs.maxBytes === 25 * 1024 * 1024 && !prefs.title;
  });
  assert.equal(
    await settingsRead('document.getElementById("cacheTypes").textContent'),
    "评论、字幕、社区帖子"
  );
  assert.equal(
    await evaluate(
      worker,
      'YTT.TranslationCache.write([{ key: "settings-test", update: () => "x".repeat(1024 * 1024) }], 25 * 1024 * 1024)'
    ),
    true
  );
  assert.ok((await evaluate(worker, "translationCacheStatus()")).bytes > 0);
  await settingsRead('document.dispatchEvent(new Event("visibilitychange"))');
  await until(() =>
    settingsRead('document.getElementById("cacheUsage").textContent === "1.00 / 25 MB"')
  );
  assert.equal(
    await settingsRead('document.getElementById("cachePercent").textContent'),
    "已使用 4.0%"
  );
  assert.equal(
    await settingsRead('document.getElementById("cacheRemaining").textContent'),
    "剩余 24.00 MB"
  );
  const selectedPostMode = 'document.querySelector("#postDisplayMode input:checked")?.value';
  assert.equal(await settingsRead(selectedPostMode), "below");
  const previousCommentMode = await settingsRead(
    'document.querySelector("#commentDisplayMode input:checked").value'
  );
  await settingsRead(`document.querySelector('#postDisplayMode input[value="replace"]').click()`);
  await until(() =>
    evaluate(
      worker,
      'chrome.storage.local.get("postDisplayMode").then(s => s.postDisplayMode === "replace")'
    )
  );
  await command("Page.reload", {}, settings);
  await until(() =>
    settingsRead(
      `!document.querySelector("#postDisplayMode")?.disabled && ${selectedPostMode} === "replace"`
    )
  );
  assert.equal(
    await settingsRead('document.querySelector("#commentDisplayMode input:checked").value'),
    previousCommentMode
  );
  await settingsRead(`document.querySelector('#postDisplayMode input[value="below"]').click()`);
  await until(() =>
    evaluate(
      worker,
      'chrome.storage.local.get("postDisplayMode").then(s => s.postDisplayMode === "below")'
    )
  );
  for (const theme of ["light", "dark"]) {
    await command(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: theme }] },
      settings
    );
    await until(() => settingsRead(`document.documentElement.dataset.theme === "${theme}"`));
    assert.equal(
      await settingsRead(`(() => {
      const styles = ["commentDisplayMode", "postDisplayMode"].map(id => {
        const active = document.querySelector("#" + id + " input:checked + span");
        const style = getComputedStyle(active);
        return [style.backgroundColor, style.color, style.borderRadius, style.font, style.padding];
      });
      return JSON.stringify(styles[0]) === JSON.stringify(styles[1]);
    })()`),
      true
    );
    await settingsRead('document.querySelector(\'[data-nav="data"]\').click(); true');
    await until(() =>
      settingsRead(`(() => {
        const track = document.getElementById("cacheProgress");
        const fill = document.getElementById("cacheProgressFill");
        const toggle = document.getElementById("cacheEnabled");
        return (
          getComputedStyle(track).height === "6px" &&
          getComputedStyle(fill).backgroundColor === getComputedStyle(toggle).backgroundColor &&
          Math.round((100 * fill.offsetWidth) / track.offsetWidth) === 4
        );
      })()`)
    );
  }
  await command("Emulation.setEmulatedMedia", { features: [] }, settings);
  await command("Page.enable", {}, settings);
  await settingsRead('document.getElementById("clearTranslationCache").click(); true');
  await confirmSettingsAction(settingsRead);
  await until(async () => (await evaluate(worker, "translationCacheStatus()")).bytes === 0);
  await settingsRead('document.getElementById("cacheTitles").click(); true');
  await until(async () => (await evaluate(worker, "YTT.TranslationCache.settings()")).title);
  await testServiceWorkerCache((expression) => evaluate(worker, expression));
  await testSubtitleCacheMigration((expression) => evaluate(worker, expression));
  const subtitleCacheDescriptors = await testSubtitleCacheRaces((expression) =>
    evaluate(worker, expression)
  );
  console.log("Checking credential persistence through Chrome restart");
  await command("Target.activateTarget", { targetId: settingsId });
  await until(async () => (await readKeyUi(settingsRead))?.configured === "已配置");
  const persistedCredential = randomUUID();
  assert.equal(await saveFromUi(settingsRead, persistedCredential), true);
  const checkSaved = (session) =>
    evaluate(
      session,
      `storedApiKey().then((key) => key === ${JSON.stringify(persistedCredential)})`
    );
  await until(() => checkSaved(worker));
  assert.deepEqual(await readKeyUi(settingsRead), { configured: "已配置", fieldEmpty: true });

  await command("Page.navigate", { url: youtube + watch }, page);
  await until(() =>
    read('location.pathname === "/watch" && !!document.querySelector("ytd-watch-flexy")')
  );
  const watchPage = await extensionWorld(page);
  assert.equal(await read("Boolean(globalThis.chrome?.storage?.local)"), false);
  assert.equal(
    await read(
      `fetch(${JSON.stringify(origin + "/src/settings/settings.html")}).then(() => false, () => true)`
    ),
    true
  );
  const tryLocalStorage = `chrome.storage.local.get("apiKey").then(() => false, () => true)`;
  assert.equal(await watchPage(tryLocalStorage), true);
  assert.equal(
    await watchPage(`chrome.storage.local.get("enabled").then(() => false, () => true)`),
    true
  );
  const subtitleMessage = {
    type: "TRANSLATE_SUBTITLE_BATCH",
    videoId: currentId,
    requestId: "fixture-subtitle",
    sessionId: "fixture-session",
    generation: 1,
    itemsToTranslate: [{ id: "cue-000001", text: "Fixture subtitle" }]
  };
  const sendFromContent = (readWorld, message) =>
    readWorld(
      `chrome.runtime.sendMessage(${JSON.stringify(message)}).then((result) => result ?? null, () => null)`
    );
  // 验证实际 Content Script 的字幕消息入口。
  assert.equal(await read("location.pathname"), "/watch");
  await evaluate(
    worker,
    `globalThis.boundaryFetchCount = 0;
    globalThis.fetch = async (url, options) => {
      boundaryFetchCount++;
      const authorized = options.headers.Authorization === "Bearer " + ${JSON.stringify(persistedCredential)};
      if (url !== "https://api.deepseek.com/chat/completions" || !authorized || options.redirect !== "error") {
        throw Error("Unexpected fixture request");
      }
      return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({
        translations: [{id: "cue-000001", translatedText: "字幕译文"}]
      })}}]});
    }; true`
  );
  const forbidden = [
    { type: "READ_API_KEY" },
    { type: "API_KEY_STATUS" },
    { type: "SAVE_API_KEY", key: randomUUID() },
    { type: "DELETE_API_KEY" },
    { type: "TEST_API_CONNECTION" }
  ];
  for (const message of forbidden) {
    assert.equal(await sendFromContent(watchPage, message), null);
  }
  assert.equal(
    (await sendFromContent(watchPage, { ...subtitleMessage, url: "https://example.com/" })).ok,
    false
  );
  assert.equal(await evaluate(worker, "boundaryFetchCount"), 0);
  assert.deepEqual((await sendFromContent(watchPage, subtitleMessage)).data.translations, [
    { id: "cue-000001", translatedText: "字幕译文" }
  ]);

  await command("Target.activateTarget", { targetId });
  const savedSubtitlePosition = await subtitleSession(watchPage);

  await testComposer({
    read,
    readWorker: (expression) => evaluate(worker, expression),
    readSettings: settingsRead,
    command,
    page,
    targetId,
    until,
    credential: persistedCredential,
    videoId: currentId,
    reload: () => command("Page.reload", {}, page)
  });

  await testCommunityPosts({
    browse,
    read,
    readWorker: (expression) => evaluate(worker, expression),
    readSettings: settingsRead,
    send: async (message) => sendFromContent(await extensionWorld(page), message),
    clickFloating,
    waitForFeedback,
    mouseClick,
    moveMouse: (point) =>
      command("Input.dispatchMouseEvent", { ...point, type: "mouseMoved" }, page),
    until,
    reload: () => command("Page.reload", {}, page)
  });

  await testChannelHomeCommunityPosts({
    browse,
    read,
    readWorker: (expression) => evaluate(worker, expression),
    readSettings: settingsRead,
    send: async (message) => sendFromContent(await extensionWorld(page), message),
    clickFloating,
    waitForFeedback,
    until,
    reload: () => command("Page.reload", {}, page)
  });

  await liveChat();

  await evaluate(
    worker,
    `globalThis.libraryRequests = [];
    globalThis.fetch = async (url, options) => {
      const {itemsToTranslate} = JSON.parse(JSON.parse(options.body).messages[1].content);
      libraryRequests.push(...itemsToTranslate.map(({text}) => text));
      const translations = itemsToTranslate.map(({id, text}) => ({id, translatedText: "译文 " + text}));
      return Response.json({choices:[{finish_reason:"stop", message:{content:JSON.stringify({translations})}}]});
    }; true`
  );
  await browse("/feed/you", false);
  await clickFloating();
  await waitForFeedback("翻译完成");
  assert.equal(
    await read(`document.querySelector('a[href="/playlist?list=LL"]').innerText`),
    "Liked videos"
  );
  assert.equal(
    await read(`document.querySelector('a[href="/playlist?list=PLfixture"]').innerText`),
    "Personal playlist"
  );

  await browse("/feed/playlists", false);
  await until(async () => (await lines()).includes("译文 Modern title"));
  await clickFloating();
  await waitForFeedback("翻译完成");
  assert.equal(
    await read(`document.querySelector('a[href="/playlist?list=LL"]').innerText`),
    "译文 Liked videos"
  );
  assert.equal(
    await read(`document.querySelector('a[href="/playlist?list=PLfixture"]').innerText`),
    "译文 Personal playlist"
  );
  await browse("/playlist?list=LL", false);
  await until(async () => (await lines()).includes("译文 Modern title"));
  await clickFloating();
  await waitForFeedback("翻译完成");
  await read(`const container = document.querySelector("#playlist-continuation");
    container.innerHTML = '<ytd-playlist-video-renderer><a id="video-title" href="/watch?v=fixture0009">Later liked video</a></ytd-playlist-video-renderer>';
    container.scrollIntoView(); true`);
  await clickFloating();
  await waitForFeedback("翻译完成");
  const likedRequests = await evaluate(worker, "libraryRequests.length");
  await browse(watchPlaylist, false);
  await browse("/playlist?list=LL", false);
  await until(async () => (await lines()).includes("译文 Legacy title"));
  assert.equal(await evaluate(worker, "libraryRequests.length"), likedRequests);
  console.log(
    "You and playlist feeds, liked videos, continuation and title cache restoration passed"
  );

  const persistedSettings = {
    enabled: false,
    tokenSaving: false,
    bilingual: true,
    modelId: "deepseek-flash",
    targetLanguage: "ja"
  };
  async function checkSettingsSnapshots(readWorld) {
    assert.deepEqual(await sendFromContent(readWorld, { type: "GET_RUNTIME_SETTINGS" }), {
      ok: true,
      settings: {
        ...persistedSettings,
        autoDimPageTranslationButton: true,
        uiLanguage: "zh-CN",
        apiKeyConfigured: true
      }
    });
    for (const type of ["GET_POST_SETTINGS", "GET_VIDEO_TITLE_SETTINGS"]) {
      const { ok, modelId, targetLanguage } = await sendFromContent(readWorld, { type });
      assert.deepEqual(
        { ok, modelId, targetLanguage },
        {
          ok: true,
          modelId: persistedSettings.modelId,
          targetLanguage: persistedSettings.targetLanguage
        },
        type
      );
    }
  }
  async function checkMessageRouting(readWorld, readOptions) {
    const credentialStatus = { type: "API_KEY_STATUS" };
    assert.deepEqual(await sendFromContent(readOptions, credentialStatus), {
      ok: true,
      configured: true
    });
    assert.equal(await sendFromContent(readWorld, credentialStatus), null);
    assert.equal(await sendFromContent(readOptions, { type: "GET_RUNTIME_SETTINGS" }), null);
    assert.equal(await sendFromContent(readWorld, { type: "YTT_FIXTURE_NO_HANDLER" }), null);
    assert.deepEqual(
      await sendFromContent(readWorld, { type: "GET_RUNTIME_SETTINGS", extra: true }),
      { ok: false, code: "TRANSLATION_REQUEST_FAILED" }
    );
  }
  await evaluate(worker, `chrome.storage.local.set(${JSON.stringify(persistedSettings)})`);
  const beforeRestartContent = await extensionWorld(page);
  await checkSettingsSnapshots(beforeRestartContent);
  await checkMessageRouting(beforeRestartContent, settingsRead);
  await checkInterface(settingsRead);
  const restartedWorker = await restartWorker();
  await testSubtitleCacheAfterRestart(
    (expression) => evaluate(restartedWorker, expression),
    subtitleCacheDescriptors
  );
  const options = await command("Target.createTarget", {
    url: origin + "/src/settings/settings.html"
  });
  const reopenedSettings = await attach(options.targetId);
  const readReopened = (expression) => evaluate(reopenedSettings, expression);
  await until(async () => (await readKeyUi(readReopened))?.configured === "已配置");
  assert.deepEqual(await readKeyUi(readReopened), { configured: "已配置", fieldEmpty: true });
  await checkInterfaceAfterRestart(readReopened);
  assert.equal(await checkSaved(restartedWorker), true);
  const reopenedPageTarget = await command("Target.createTarget", { url: "about:blank" });
  const reopenedPage = await attach(reopenedPageTarget.targetId);
  await command("Fetch.enable", { patterns: [{ urlPattern: youtube + "/*" }] }, reopenedPage);
  await command("Page.navigate", { url: youtube + watch }, reopenedPage);
  const reopenedContent = await extensionWorld(reopenedPage);
  await checkSubtitlePositionAfterLoad(reopenedPage, savedSubtitlePosition);
  console.log("Direct subtitle position controls verified after Chrome restart");
  await checkSettingsSnapshots(reopenedContent);
  await checkMessageRouting(reopenedContent, readReopened);
  assert.equal(await readReopened(`${fadeSwitch}.checked`), true);
  await delay(7000);
  await until(async () => (await floatingButtonState(reopenedPage))?.opacity === 0.35);
  console.log("Floating button setting and idle opacity verified after Chrome restart");
  console.log("Trusted replies, explicit errors and ignored messages matched after Chrome restart");
  console.log("Runtime, post and title settings snapshots match before and after Chrome restart");
  assert.equal(await reopenedContent(tryLocalStorage), true);
  await testComposerLanguageAfterReload((expression) => evaluate(reopenedPage, expression), until);
  assert.equal(
    await evaluate(
      restartedWorker,
      'chrome.storage.local.get("commentComposerModelId").then(s => s.commentComposerModelId)'
    ),
    "deepseek-flash"
  );
  assert.equal(
    await readReopened('document.querySelector("#commentComposerModelId").value'),
    "deepseek-flash"
  );
  console.log("Comment draft language and model survived a full Chrome restart");
  await evaluate(
    restartedWorker,
    `globalThis.blockedFetches = 0;
    globalThis.fetch = async () => { blockedFetches++; throw Error("Unexpected request after deletion"); }; true`
  );
  await readReopened('document.getElementById("deleteApiKey").click(); true');
  await confirmSettingsAction(readReopened);
  await until(async () => (await readKeyUi(readReopened))?.configured === "未配置");
  assert.equal(await checkSaved(restartedWorker), false);
  assert.equal(
    (await sendFromContent(reopenedContent, { ...subtitleMessage, requestId: "after-delete" }))
      .code,
    "EMPTY_API_KEY"
  );
  assert.equal(await evaluate(restartedWorker, "blockedFetches"), 0);
  console.log("API key UI, browser restart, storage isolation, and deletion verified in Chrome");
  const parser = await command("Target.createTarget", {
    url: pathToFileURL(join(root, "tests/parser-tests.html")).href
  });
  const parserSession = await attach(parser.targetId);
  const summary = await until(() =>
    evaluate(
      parserSession,
      'document.querySelector("#summary.pass, #summary.fail")?.textContent || ""'
    )
  );
  assert.match(summary, /0 项失败$/);
  console.log(summary);
}

try {
  await chromeReady;
  if (process.argv[2] === "--upgrade-from") {
    await testNamingUpgrade({
      revision: process.argv[3],
      root,
      command,
      attach,
      evaluate,
      until,
      extensionWorld,
      restartChrome,
      setRequestHandler(handler) {
        fulfill = handler;
      },
      youtube,
      watch,
      videoId: currentId,
      watchHtml: html(`<div id="movie_player"><div class="ytp-chrome-bottom">
        <button class="ytp-subtitles-button" aria-pressed="false">CC</button></div></div>${playback}`),
      postHtml: html(pages["/post/UgFixture"])
    });
  } else {
    await main();
  }
} finally {
  clearTimeout(timeout);
  chrome.kill();
  await closed;
  await rm(profile, { recursive: true, force: true });
}
