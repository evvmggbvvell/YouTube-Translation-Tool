import assert from "node:assert/strict";

const snapshot = "YTT.debug.context()";
const panelPath = "/src/panel/panel.html";

function allElements(root = document) {
  return [...root.querySelectorAll("*")].flatMap((element) =>
    element.shadowRoot ? [element, ...allElements(element.shadowRoot)] : [element]
  );
}

async function inspectConsole({ command, targetId, evaluate, until }) {
  const { targetId: devtools } = await command("Target.openDevTools", {
    targetId,
    panelId: "console"
  });
  const { sessionId } = await command("Target.attachToTarget", {
    targetId: devtools,
    flatten: true
  });
  const open = `(() => {
    const button = (${allElements})().find(el => el.matches('button.soft-dropdown[jslog*="javascript-context"]') && el.getClientRects().length && !el.disabled);
    if (!button) return false;
    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    return button.getAttribute("aria-expanded") === "true";
  })()`;
  await until(() => evaluate(sessionId, open));
  const readRows = () =>
    evaluate(
      sessionId,
      `(${allElements})()
      .filter(el => el.matches(".console-context-selector-element .title") && el.getClientRects().length)
      .map(el => el.textContent.trim())`
    );
  const rows = await until(async () => {
    const names = await readRows();
    return names.some((name) => name.includes("ytt-player-panel") || name.includes("panel.html"))
      ? names
      : null;
  }).catch(async () => {
    const names = await readRows();
    throw new Error(
      "Panel entry missing from rendered DevTools dropdown: " + JSON.stringify(names)
    );
  });
  console.log("DevTools Console rendered dropdown:", JSON.stringify(rows));
  assert.ok(rows.filter((name) => name === "YTT").length >= 2, JSON.stringify(rows));
  assert.equal(
    rows.filter((name) => name.includes("ytt-player-panel")).length,
    1,
    JSON.stringify(rows)
  );
  const point = await evaluate(
    sessionId,
    `(() => {
    const row = (${allElements})().find(el =>
      el.matches(".console-context-selector-element .title") && el.textContent.includes("ytt-player-panel"));
    const { x, y, width, height } = row.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  })()`
  );
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
    await command(
      "Input.dispatchMouseEvent",
      { type, button: "left", clickCount: 1, ...point },
      sessionId
    );
  }
  await until(() =>
    evaluate(
      sessionId,
      `(${allElements})().some(el =>
    el.matches('button.soft-dropdown[jslog*="javascript-context"]') &&
    el.getAttribute("aria-expanded") === "false" && el.textContent.includes("ytt-player-panel"))`
    )
  );
  console.log("DevTools Console selected the named player panel row");
}

export async function testDebugContext({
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
  contexts,
  inspectDevTools
}) {
  const read = (expression) => evaluate(page, expression);
  const navigate = (path) => command("Page.navigate", { url: youtube + path }, page);
  const selector = "#ytt-settings-panel-frame";
  const panelVisible = `Boolean(document.querySelector("${selector}")?.getClientRects().length)`;
  const click = () => read('document.querySelector("#ytt-player-button").click(); true');
  const muted = `Array.from(document.querySelectorAll("video"), v => v.muted).every(Boolean)`;
  const makePlayer = `(() => {
    document.querySelector("main").insertAdjacentHTML("afterbegin",
      '<div id="movie_player" style="position:relative;width:700px;height:360px"><video></video><div class="ytp-chrome-bottom"><button class="ytp-subtitles-button" aria-pressed="false">CC</button></div></div>');
    return document.querySelector("#movie_player video").muted;
  })()`;
  const workerSnapshot = await evaluate(worker, snapshot);
  assert.equal(workerSnapshot.name, "YTT.Worker");
  assert.equal(workerSnapshot.viewport, null);
  assert.equal(
    await evaluate(worker, "typeof window + ':' + typeof document"),
    "undefined:undefined"
  );
  await navigate(watch + "&fixture=live-chat");
  await command("Runtime.enable", {}, page);

  async function readIsolated(frame) {
    return until(async () => {
      const context = contexts().find(
        (candidate) =>
          candidate.auxData.type === "isolated" &&
          candidate.auxData.frameId === frame.id &&
          candidate.name === "YTT"
      );
      if (!context) {
        return false;
      }
      const result = await evaluate(page, "globalThis.YTT?.debug?.context?.()", context.id);
      return result && { context, result };
    });
  }

  const top = async () => (await command("Page.getFrameTree", {}, page)).frameTree;
  const content = await readIsolated((await top()).frame);
  assert.equal(content.result.name, "YTT.Content");
  assert.equal(content.result.path, "/watch");
  assert.equal(
    await read("typeof globalThis.YTT?.debug"),
    "undefined",
    "MAIN has no diagnostic API"
  );
  assert.equal(
    await until(() => read('document.querySelector("#fixture-live-video")?.muted')),
    true
  );
  const chat = async (pathname) =>
    until(
      async () =>
        (await top()).childFrames?.find(({ frame }) => new URL(frame.url).pathname === pathname)
          ?.frame
    );
  const live = await readIsolated(await chat("/live_chat"));
  assert.equal(live.result.name, "YTT.LiveChat");
  assert.equal(live.result.isTopLevel, false);
  assert.equal(live.context.name, content.context.name);
  assert.notEqual(live.context.auxData.frameId, content.context.auxData.frameId);
  const chatUi = (expression) =>
    until(() =>
      read(
        `Boolean(document.querySelector("ytd-live-chat-frame iframe").contentDocument${expression})`
      )
    );
  await chatUi(
    '.querySelector(".ytt-live-chat-switch") && document.querySelector("ytd-live-chat-frame iframe").contentDocument.querySelector(".ytt-chat-composer-toggle")'
  );

  await read(
    'document.querySelector("#movie_player .ytp-chrome-bottom").insertAdjacentHTML("beforeend", `<button class="ytp-subtitles-button" aria-pressed="false">CC</button>`); true'
  );
  await until(() => read('!!document.querySelector("#ytt-player-button")'));
  await click();
  await until(() => read(panelVisible));
  async function checkPanel() {
    const readPanel = await playerPanelWorld(page, origin);
    const result = await until(() => readPanel("globalThis.YTT?.debug?.context?.()"));
    assert.equal(result.name, "YTT.PlayerPanel");
    assert.equal(result.path, panelPath);
    assert.equal(result.isExtensionIframe, true);
    assert.equal(result.isTopLevel, false);
    assert.match(await readPanel("document.title"), /^YTT\.PlayerPanel/);
    const frame = await read(`(() => {
      const frame = document.querySelector("${selector}");
      return [document.querySelectorAll("${selector}").length, frame.name, frame.title];
    })()`);
    assert.deepEqual(frame, [1, "ytt-player-panel", "YTT 字幕控制面板（YTT.PlayerPanel）"]);
  }
  await checkPanel();
  if (inspectDevTools) {
    await inspectConsole({ command, targetId, evaluate, until });
    return;
  }
  await click();
  assert.equal(await read(panelVisible), false);
  await click();
  await checkPanel();

  const fullscreen = await command(
    "Runtime.evaluate",
    {
      expression: 'document.querySelector("#movie_player").requestFullscreen()',
      awaitPromise: true,
      userGesture: true
    },
    page
  );
  assert.equal(fullscreen.exceptionDetails, undefined, fullscreen.exceptionDetails?.text);
  await until(() =>
    read('!!document.fullscreenElement?.querySelector("#ytt-settings-panel-frame")')
  );
  await checkPanel();
  await read("document.exitFullscreen()");
  await until(() => read(panelVisible));
  await checkPanel();

  await read(
    'document.querySelector("ytd-live-chat-frame iframe").src = "/live_chat_replay?continuation=private"; true'
  );
  const replay = await readIsolated(await chat("/live_chat_replay"));
  assert.equal(replay.result.name, "YTT.ChatReplay");
  await chatUi('.querySelector(".ytt-live-chat-switch")');
  assert.equal(
    await read(
      'Boolean(document.querySelector("ytd-live-chat-frame iframe").contentDocument.querySelector(".ytt-chat-composer-toggle"))'
    ),
    false
  );
  assert.doesNotMatch(JSON.stringify(replay.result), /continuation|private/);
  await read(
    'document.querySelector("ytd-live-chat-frame iframe").src = "/live_chat_unsupported?token=private"; true'
  );
  const unsupported = await readIsolated(await chat("/live_chat_unsupported"));
  assert.equal(unsupported.result.name, "YTT.Unsupported");
  assert.equal(unsupported.result.path, null);

  await read(
    `history.pushState({}, "", "/shorts/fixture0001"); window.dispatchEvent(new Event("yt-navigate-finish")); true`
  );
  const readContent = (expression) => evaluate(page, expression, content.context.id);
  assert.equal((await readContent(snapshot)).route, "shorts");
  assert.equal(await read(muted), true);
  await read(
    `history.pushState({}, "", ${JSON.stringify(watch)}); window.dispatchEvent(new Event("yt-navigate-finish")); true`
  );
  assert.equal((await readContent(snapshot)).route, "watch");
  await until(() => read('!!document.querySelector("#ytt-player-button")'));
  if (!(await read(panelVisible))) {
    await click();
  }
  await checkPanel();
  await command("Page.reload", {}, page);
  await until(() =>
    read('!document.querySelector("#fixture-live-video") && !!document.querySelector("#primary")')
  );
  assert.equal(await read(makePlayer), true);
  await until(() => read('!!document.querySelector("#ytt-player-button")'));
  await click();
  await checkPanel();

  for (const filename of ["settings.html", "legacy-settings.html"]) {
    const { targetId: settingsId } = await command("Target.createTarget", {
      url: origin + "/src/settings/" + filename
    });
    const settings = await attach(settingsId);
    const result = await until(() => evaluate(settings, "globalThis.YTT?.debug?.context?.()"));
    assert.equal(result.name, "YTT.Settings");
    assert.equal(result.path, "/src/settings/settings.html");
    assert.equal(result.isTopLevel, true);
    assert.match(await evaluate(settings, "document.title"), /^YTT\.Settings/);
  }
  console.log(
    "CDP frame/context mapping, panel lifecycle, settings, chat and MAIN boundary verified"
  );
}
