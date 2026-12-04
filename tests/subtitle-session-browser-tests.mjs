import assert from "node:assert/strict";

export async function testMiniplayerSubtitleLayout({ readContent, command, until }) {
  await readContent(`(() => {
    const player = document.createElement("div");
    player.id = "ytt-fixture-layout-player";
    player.style.cssText = "position:relative; width:930px; height:540px";
    const video = document.createElement("video");
    video.style.cssText = "position:absolute; width:100%; height:100%; object-fit:contain";
    const controls = document.createElement("div");
    controls.className = "ytp-chrome-bottom";
    controls.style.cssText = "position:absolute; width:100%; height:14%; bottom:0";
    player.append(video, controls);
    document.body.append(player);
    const fixture = globalThis.miniLayout = {
      width: 16, height: 9, overlay: null, time: 0, bilingual: true, current: true,
      start(id, compact = false) {
        this.overlay?.stop();
        const overlay = this.overlay = new YTT.SubtitleOverlay({
          context: {videoId: id}, player, video,
          cues: ["動的な字幕の大きさ", "短い字幕", "日本語の字幕を動画に合わせて表示します"]
            .map((text, i) => ({id:String(i), startMs:i*1000, endMs:(i+1)*1000, sourceIndex:i, text})),
          getTranslation: (id) => ["字幕动态缩放", "短句", "较长的字幕用于验证换行和整块布局更新"][Number(id)],
          isBilingual: () => this.bilingual,
          isCurrent: () => this.current
        });
        overlay.setAppearance(YTT.SubtitleAppearance.normalize({
          enabled:true, size:32, positionVersion:2, positionX:30, positionY:90,
          outline:"medium", box:"dark"
        }));
        overlay.setMiniplayer(compact);
        overlay.start();
      },
      resize(width, height, fit = "contain") {
        player.style.width = width + "px";
        player.style.height = height + "px";
        video.style.objectFit = fit;
      },
      sample() {
        const media = video.getBoundingClientRect();
        const factor = Math.min(media.width / this.width, media.height / this.height);
        const contain = video.style.objectFit === "contain";
        const width = contain ? this.width * factor : media.width;
        const height = contain ? this.height * factor : media.height;
        const left = media.left + (media.width - width) / 2;
        const top = media.top + (media.height - height) / 2;
        const {element, originalElement, translationElement} = this.overlay;
        const box = element?.getBoundingClientRect();
        const original = originalElement?.getBoundingClientRect();
        const translation = translationElement?.getBoundingClientRect();
        const applied = Number(element?.style.scale || 1);
        const visualScale = applied * (this.overlay.layout?.renderer.scaleX || 1);
        const css = translationElement && getComputedStyle(translationElement);
        return {
          video: {width, height, left, top},
          box: box && {width:box.width, height:box.height, left:box.left, top:box.top,
            right:box.right, bottom:box.bottom},
          originalHeight: original?.height, translationHeight: translation?.height,
          controlTop: controls.getBoundingClientRect().top,
          visible: element?.checkVisibility({visibilityProperty:true}),
          scale: element?.style.scale,
          layoutHeight: this.overlay.layout?.geometry.frame.height,
          text: translationElement?.textContent,
          original: originalElement?.textContent,
          nativeHidden: player.classList.contains("ytt-native-captions-hidden"),
          mode: this.overlay.getLayoutMode(),
          pictureScale: this.overlay.layout?.pictureScale,
          fontSize: css?.fontSize,
          visualFont: parseFloat(css?.fontSize) * visualScale,
          visualWidthLimit: parseFloat(element?.style.maxWidth) * visualScale,
          visualStyle: css && [css.lineHeight, css.paddingLeft, css.borderTopLeftRadius,
            ...(css.textShadow.match(/-?[0-9.]+px/g) || [])].map(value => parseFloat(value) * visualScale),
          appearance: css && [css.fontFamily, css.color, css.backgroundColor, css.fontWeight],
          prefs: [this.overlay.appearance.size, this.overlay.appearance.positionX,
            this.overlay.appearance.positionY],
          muted: video.muted
        };
      }
    };
    Object.defineProperties(video, {
      videoWidth: {get: () => fixture.width},
      videoHeight: {get: () => fixture.height},
      currentTime: {get: () => fixture.time}
    });
    fixture.start("fixture0001");
    return true;
  })()`);
  const sample = () => readContent("miniLayout.sample()");
  const snapshot = () =>
    readContent(`(() => {
    const overlay = miniLayout.overlay;
    const layout = overlay.layout;
    if (!layout || !overlay.element.checkVisibility({visibilityProperty:true})) return null;
    const frame = layout.geometry.frame;
    const region = layout.geometry.region;
    const boxes = [overlay.element, overlay.originalElement, overlay.translationElement]
      .map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
    const left = Math.min(...boxes.map(box => box.left));
    const top = Math.min(...boxes.map(box => box.top));
    const right = Math.max(...boxes.map(box => box.right));
    const bottom = Math.max(...boxes.map(box => box.bottom));
    const {anchorX, anchorY} = layout.placement;
    const picture = {left: frame.originX + region.left * frame.scaleX,
      top: frame.originY + region.top * frame.scaleY,
      width: region.width * frame.scaleX, height: region.height * frame.scaleY};
    const point = [left + anchorX * (right-left), top + anchorY * (bottom-top)];
    return {player: overlay.player.getBoundingClientRect().toJSON(), picture,
      caption: {left,top,right,bottom}, renderer: layout.renderer, target: [anchorX, anchorY],
      painted: [(point[0]-picture.left)/picture.width, (point[1]-picture.top)/picture.height],
      error: [point[0]-picture.left-anchorX*picture.width, point[1]-picture.top-anchorY*picture.height],
      path: layout.geometry.path, frameWidth: frame.width * frame.scaleX,
      fullscreen: Boolean(document.fullscreenElement), constrained: layout.constrained};
  })()`);
  const close = (actual, expected, tolerance = 0.1) => Math.abs(actual - expected) < tolerance;
  const sizeFactor = ({ width, height }) => Math.min(width / 960, height / 540);
  const verifyScale = async (basis, width, mode) => {
    let actual;
    try {
      return await until(async () => {
        actual = await sample();
        const factor = sizeFactor(actual.video);
        const ratio = factor / sizeFactor(basis.video);
        return (
          actual.visible &&
          (!width || close(actual.video.width, width)) &&
          (!mode || actual.mode === mode) &&
          close(actual.visualFont, 32 * factor) &&
          close(actual.visualWidthLimit, actual.video.width * 0.96) &&
          close(actual.box.height, basis.box.height * ratio, 0.5) &&
          close(actual.originalHeight, basis.originalHeight * ratio, 0.5) &&
          close(actual.translationHeight, basis.translationHeight * ratio, 0.5) &&
          actual.visualStyle.every((value, index) =>
            close(value, basis.visualStyle[index] * ratio)
          ) &&
          actual.fontSize === "32px" &&
          JSON.stringify(actual.appearance) === JSON.stringify(basis.appearance) &&
          actual
        );
      });
    } catch {
      assert.fail(JSON.stringify({ basis, actual, width, mode }));
    }
  };
  const watch = await until(async () => {
    const value = await sample();
    return value.visible && value.box.width > 0 && value;
  });
  assert.equal(watch.muted, true);
  assert.ok(close(watch.visualFont, 32 * sizeFactor(watch.video)));
  await readContent(`miniLayout.resize(360, 218); miniLayout.overlay.setMiniplayer(true); true`);
  await verifyScale(watch, 360, "mini");
  await readContent(`miniLayout.resize(430, 222, "fill"); true`);
  await verifyScale(watch, 430, "mini");
  await readContent(`miniLayout.resize(930, 540); miniLayout.overlay.setMiniplayer(false); true`);
  await verifyScale(watch, 930, "watch");
  await readContent(`miniLayout.resize(1220, 645); true`);
  const theater = await verifyScale(watch, (645 * 16) / 9, "watch");
  assert.ok(theater.visualFont > watch.visualFont);
  await readContent(`miniLayout.resize(0, 0); true`);
  await until(async () => (await sample()).video.width === 0);
  await readContent(`miniLayout.resize(318, 206); miniLayout.overlay.setMiniplayer(true); true`);
  await verifyScale(watch, 318, "mini");
  await readContent(`miniLayout.overlay.player.style.zoom = "1.25"; true`);
  await verifyScale(watch, 397.5, "mini");
  await command("Emulation.setPageScaleFactor", { pageScaleFactor: 1.25 });
  await verifyScale(watch, 397.5, "mini");
  await command("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
  await readContent(`miniLayout.overlay.player.style.zoom = "";
    miniLayout.width = 9; miniLayout.height = 16; miniLayout.start("fixture0002", true); true`);
  await verifyScale(watch, (206 * 9) / 16, "mini");
  const fullscreen = await command("Runtime.evaluate", {
    expression: 'document.getElementById("ytt-fixture-layout-player").requestFullscreen()',
    userGesture: true,
    awaitPromise: true
  });
  assert.equal(fullscreen.exceptionDetails, undefined);
  await verifyScale(watch, null, "watch");
  await readContent("document.exitFullscreen()");
  await readContent(`miniLayout.resize(930, 540); miniLayout.overlay.setMiniplayer(false); true`);
  await verifyScale(watch, (540 * 9) / 16, "watch");
  assert.equal((await sample()).muted, true);
  const center = ({ box, video }) => [
    (box.left + box.width / 2 - video.left) / video.width,
    (box.top + box.height / 2 - video.top) / video.height
  ];
  await readContent(`miniLayout.width = 16; miniLayout.height = 9;
    miniLayout.resize(930, 600);
    miniLayout.overlay.player.querySelector(".ytp-chrome-bottom").style.opacity = 0; true`);
  const positionedWatch = await until(async () => {
    const value = await sample();
    return value.visible && value.layoutHeight === 600 && value;
  });
  await readContent(`miniLayout.resize(360, 218); miniLayout.overlay.setMiniplayer(true); true`);
  const expectedCenter = center(positionedWatch);
  const verifyAnchor = async (width) => {
    let current;
    try {
      return await until(async () => {
        current = await snapshot();
        return (
          current &&
          (width === null ? current.fullscreen : Math.abs(current.player.width - width) < 1) &&
          Math.abs(current.frameWidth - current.player.width) < 1 &&
          current.error.every((distance) => Math.abs(distance) <= 1) &&
          current
        );
      });
    } catch (error) {
      assert.fail(JSON.stringify({ expectedWidth: width, current }));
    }
  };
  await verifyAnchor(360);
  await readContent("miniLayout.resize(0, 0); true");
  const invalid = await until(async () => {
    const current = await sample();
    return !current.visible && current;
  });
  assert.equal(invalid.nativeHidden, false);
  await readContent(`miniLayout.resize(360, 218); true`);
  await verifyAnchor(360);
  const recovered = await sample();
  assert.ok(
    center(recovered).every((value, axis) => Math.abs(value - expectedCenter[axis]) < 0.012)
  );
  await readContent(`(() => {
    miniLayout.unscaledWrites = [];
    miniLayout.styles = new MutationObserver(records => miniLayout.unscaledWrites.push(
      ...records.filter(({oldValue}) => !/(?:^|;)\\s*scale:/.test(oldValue)).map(({oldValue}) => oldValue)
    ));
    miniLayout.styles.observe(miniLayout.overlay.element, {
      attributes:true, attributeFilter:["style"], attributeOldValue:true
    });
    return true;
  })()`);
  for (const [time, bilingual, text] of [
    [1.1, false, "短句"],
    [2.1, true, "较长的字幕用于验证换行和整块布局更新"],
    [0.1, true, "字幕动态缩放"]
  ]) {
    await readContent(`miniLayout.time = ${time}; miniLayout.bilingual = ${bilingual};
      miniLayout.overlay.setAppearance({...miniLayout.overlay.appearance}); true`);
    const value = await until(async () => {
      const current = await sample();
      return current.visible && current.text === text && current;
    });
    assert.equal(Boolean(value.original), bilingual);
    assert.ok(Number(value.scale) > 0 && Number(value.scale) < 1);
    assert.ok(value.box.width <= value.video.width && value.box.height <= value.video.height);
  }
  assert.deepEqual(
    await readContent("miniLayout.styles.disconnect(); miniLayout.unscaledWrites"),
    []
  );
  await readContent(`(() => {
    const controls = miniLayout.overlay.player.querySelector(".ytp-chrome-bottom");
    controls.style.opacity = 1;
    controls.dispatchEvent(new TransitionEvent("transitionend", {bubbles:true, propertyName:"opacity"}));
    return true;
  })()`);
  const constrained = await until(async () => {
    const current = await snapshot();
    return current?.constrained && current;
  });
  assert.ok(constrained.caption.bottom <= (await sample()).controlTop + 1);
  assert.ok(constrained.caption.top < recovered.box.top);
  await readContent(`
    miniLayout.overlay.player.querySelector(".ytp-chrome-bottom").style.opacity = 0; true`);
  const released = await verifyAnchor(360);
  assert.equal(released.constrained, false);
  assert.ok(released.caption.top > constrained.caption.top);
  await readContent(`miniLayout.current = false;
    window.dispatchEvent(new Event("resize")); true`);
  const stale = await until(async () => {
    const current = await sample();
    return !current.visible && current;
  });
  assert.equal(stale.nativeHidden, false);
  await readContent(`miniLayout.current = true; miniLayout.start("fixture0002", true);
    miniLayout.overlay.setAppearance({...miniLayout.overlay.appearance, positionX: 30, positionY: 63});
    true`);
  await verifyAnchor(360);

  const measuredModes = {};
  const errors = [];
  const enterFullscreen = async () => {
    const result = await command("Runtime.evaluate", {
      expression: 'document.getElementById("ytt-fixture-layout-player").requestFullscreen()',
      userGesture: true,
      awaitPromise: true
    });
    assert.equal(result.exceptionDetails, undefined);
  };
  const record = async (mode, width) => {
    const measured = await verifyAnchor(width);
    assert.deepEqual(measured.target, [0.3, 0.63]);
    const rendering = await sample();
    assert.deepEqual(rendering.prefs, [32, 30, 63]);
    assert.ok(
      close(rendering.visualFont, 32 * sizeFactor(measured.picture)),
      JSON.stringify({ mode, rendering, picture: measured.picture })
    );
    measured.visualFont = rendering.visualFont;
    measured.pictureScale = rendering.pictureScale;
    errors.push(...measured.error.map(Math.abs));
    measuredModes[mode] = measured;
  };
  for (let trip = 0; trip < 10; trip += 1) {
    await readContent(`miniLayout.resize(930, 600); miniLayout.overlay.setMiniplayer(false); true`);
    await record("watch", 930);
    await readContent(`miniLayout.resize(1120, 635, "fill"); true`);
    await record("theater", 1120);
    await enterFullscreen();
    await until(() => readContent("!!document.fullscreenElement"));
    await readContent(`miniLayout.resize(880, 600); true`);
    await record("fullscreen", null);
    await readContent(`document.exitFullscreen();`);
    await until(() => readContent("!document.fullscreenElement"));
    await readContent(`miniLayout.resize(360, 218); miniLayout.overlay.setMiniplayer(true); true`);
    await record("mini", 360);
  }
  await readContent(`miniLayout.resize(930, 600); miniLayout.overlay.setMiniplayer(false); true`);
  await record("returned", 930);
  assert.equal(measuredModes.theater.path, "player", JSON.stringify(measuredModes.theater));
  assert.equal(measuredModes.watch.path, "video");
  assert.deepEqual(measuredModes.returned.caption, measuredModes.watch.caption);
  for (const text of ["一行", "第一行\n第二行", "第一行\n第二行\n第三行"]) {
    await readContent(`
      miniLayout.bilingual = false;
      miniLayout.overlay.getTranslation = () => ${JSON.stringify(text)};
      miniLayout.overlay.refresh(); true`);
    await until(async () => (await sample()).text === text);
    await record(`${text.split("\n").length} lines`, 930);
  }
  assert.ok(
    measuredModes["3 lines"].caption.bottom - measuredModes["3 lines"].caption.top >
      measuredModes["1 lines"].caption.bottom - measuredModes["1 lines"].caption.top
  );
  await readContent(`miniLayout.overlay.element.remove(); true`);
  await record("remounted", 930);
  const geometryCases = await readContent(`(() => {
    const position = YTT.SubtitlePosition;
    const player = document.createElement("div");
    player.style.cssText = "position:relative;width:400px;height:280px";
    const crop = document.createElement("div");
    crop.style.cssText = "position:absolute;left:30px;top:20px;width:360px;height:250px";
    const video = document.createElement("video");
    video.style.cssText = "position:absolute;left:10px;top:10px;width:320px;height:200px";
    Object.defineProperties(video, {videoWidth:{value:160},videoHeight:{value:90}});
    crop.append(video);
    player.append(crop);
    document.body.append(player);
    const observer = position.connect(player, video, () => {});
    const cases = [];
    try {
      for (const [fit, align] of [
        ["contain","right 10px bottom 3px"], ["none","right 12px bottom 7px"],
        ["cover","right 0px bottom 0px"], ["scale-down","25% 75%"]
      ]) {
        video.style.objectFit = fit;
        video.style.objectPosition = align;
        observer.invalidate();
        cases.push(observer.read().picture);
      }
      video.style.objectFit = "fill";
      video.style.objectPosition = "50% 50%";
      video.style.border = "2px solid";
      video.style.padding = "8px";
      video.style.clipPath = "inset(0 0 0 35px)";
      crop.style.overflow = "hidden";
      crop.style.width = "200px";
      observer.invalidate();
      cases.push(observer.read().picture);
      return cases;
    } finally {
      observer.release();
      player.remove();
    }
  })()`);
  assert.deepEqual(geometryCases, [
    { left: 40, top: 47, width: 310, height: 180 },
    { left: 188, top: 133, width: 160, height: 90 },
    { left: 40, top: 30, width: 320, height: 200 },
    { left: 80, top: 112.5, width: 160, height: 90 },
    { left: 75, top: 40, width: 155, height: 200 }
  ]);
  console.log(
    "Subtitle position samples:",
    JSON.stringify({
      modes: measuredModes,
      maximumError: Math.max(...errors),
      constrained,
      released,
      geometryCases
    })
  );
  console.log(
    "Miniplayer subtitle proportions verified across Watch, theater, sizes, zoom, video switch and fullscreen"
  );
}

export async function testMiniplayerSubtitles({
  read,
  readContent,
  readWorker,
  until,
  videoId,
  nextVideoId
}) {
  await readWorker(`(async () => {
    await chrome.storage.local.set({
      enabled: true, apiKey: crypto.randomUUID(), targetLanguage: "zh-CN",
      modelId: YTT.Constants.DEEPSEEK_MODEL_ID, bilingual: true, tokenSaving: true
    });
    globalThis.miniCalls = [];
    globalThis.fetch = async (url, options) => {
      if (new URL(url).pathname === "/api/timedtext") {
        const label = new URL(url).searchParams.get("v");
        return Response.json({
          events: [0, 125000].map((tStartMs, i) => ({
            tStartMs, dDurationMs: 3000, segs: [{utf8: "日本語 " + label + " " + (i + 1)}]
          }))
        });
      }
      if (new URL(url).hostname !== "api.deepseek.com") throw Error("Unexpected request");
      const { itemsToTranslate } = JSON.parse(JSON.parse(options.body).messages[1].content);
      miniCalls.push(itemsToTranslate.map(item => item.text));
      if (itemsToTranslate.some(({ text }) => text.endsWith(${JSON.stringify(videoId + " 2")}))) {
        await new Promise(resolve => { globalThis.releaseMiniCue = resolve; });
      }
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
        translations: itemsToTranslate.map(({ id, text }) => ({ id, translatedText: "译文 " + text.slice(4) }))
      }) } }] });
    };
  })()`);
  const send = (type) =>
    readWorker(`chrome.tabs.query({}).then(tabs => {
    const tab = tabs.find(tab => tab.url?.startsWith("https://www.youtube.com/"));
    return tab ? chrome.tabs.sendMessage(tab.id, {type:${JSON.stringify(type)}}) : null;
  })`);
  const watchStatus = () => send("GET_RUNTIME_STATUS");
  await until(() => send("SETTINGS_UPDATED"));
  await read(`(() => {
    document.querySelector("#movie_player")?.remove();
    document.body.insertAdjacentHTML("beforeend",
      '<ytd-miniplayer style="display:block"><ytd-miniplayer-info-bar hidden style="display:none">Info</ytd-miniplayer-info-bar>' +
      '<div id="movie_player" style="position:relative;width:867px;height:488px">' +
      '<video style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain"></video>' +
      '<div class="ytp-caption-window-container"><span class="ytp-caption-segment">原生字幕</span></div>' +
      '<div class="ytp-chrome-bottom" style="position:absolute;bottom:0;left:0;right:0;height:36px">' +
      '<button class="ytp-subtitles-button" aria-pressed="true">CC</button></div></div></ytd-miniplayer>');
    const player = document.querySelector("#movie_player");
    const video = player.querySelector("video");
    const bar = document.querySelector("ytd-miniplayer-info-bar");
    const mini = globalThis.miniFixture = { player, video, bar, id: ${JSON.stringify(videoId)} };
    mini.seek = (time) => {
      video.setAttribute("data-fixture-time", String(time));
      video.dispatchEvent(new Event("seeking"));
      video.dispatchEvent(new Event("seeked"));
    };
    const track = () => ({
      baseUrl: location.origin + "/api/timedtext?v=" + mini.id + "&lang=ja&exp=xpe",
      languageCode: "ja", vssId: ".ja", name: {simpleText: "Japanese"}
    });
    mini.capture = () => fetch(track().baseUrl).then(response => response.text());
    player.getVideoData = () => ({video_id: mini.id});
    player.getPlayerResponse = () => ({
      videoDetails: {videoId: mini.id},
      captions: {playerCaptionsTracklistRenderer: {captionTracks: [track()]}}
    });
    player.getOption = () => track();
    mini.move = (path, compact) => {
      window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", path);
      bar.hidden = !compact;
      bar.style.display = compact ? "block" : "none";
      player.style.width = compact ? "400px" : "867px";
      player.style.height = compact ? "225px" : "488px";
      window.dispatchEvent(new Event("yt-navigate-finish"));
    };
    window.dispatchEvent(new Event("yt-player-updated"));
    return mini.capture();
  })()`);
  await readContent(`(() => {
    const video = document.querySelector("#movie_player video");
    Object.defineProperty(video, "currentTime", {get: () => Number(video.getAttribute("data-fixture-time"))});
    return true;
  })()`);
  const hasText = (text) =>
    read(`document.querySelector(".ytt-subtitle-translation")?.textContent === ${JSON.stringify(text)} &&
      document.querySelector("#ytt-subtitle-overlay").checkVisibility()`);
  const expectText = async (text) => {
    try {
      await until(() => hasText(text));
    } catch (error) {
      const status = await watchStatus();
      const stages = await readWorker(`chrome.storage.session.get(null).then(all =>
        Object.entries(all).filter(([key]) => key.startsWith("ystLogs:"))
          .flatMap(([, entries]) => entries.slice(-25).map(({stage, code}) => [stage, code])))`);
      assert.fail(
        JSON.stringify({
          expected: text,
          actual: await read(
            'document.querySelector(".ytt-subtitle-translation")?.textContent || ""'
          ),
          state: status?.state,
          code: status?.code,
          stages,
          calls: await readWorker("miniCalls")
        })
      );
    }
  };
  await expectText("译文 " + videoId + " 1");
  const initial = await watchStatus();
  assert.equal(initial.tokenSaving, true);
  assert.equal(await readWorker("miniCalls.length"), 1);
  await read(`miniFixture.overlay = document.querySelector("#ytt-subtitle-overlay");
    miniFixture.move("/@minifixture", true); true`);
  await until(() =>
    read(`(() => {
    const bounds = miniFixture.overlay.getBoundingClientRect();
    const picture = miniFixture.video.getBoundingClientRect();
    const controls = miniFixture.player.querySelector(".ytp-chrome-bottom").getBoundingClientRect();
    return miniFixture.overlay === document.querySelector("#ytt-subtitle-overlay") &&
      bounds.width > 0 && Math.abs(picture.width - 400) < 1 &&
      bounds.left >= picture.left && bounds.right <= picture.right &&
      bounds.top >= picture.top && bounds.bottom <= controls.top &&
      document.querySelector(".ytt-subtitle-original").textContent.includes("日本語");
  })()`)
  );
  assert.equal(await read("miniFixture.video.muted"), true);
  assert.equal((await watchStatus()).sessionId, initial.sessionId);
  assert.equal(await readWorker("miniCalls.length"), 1);
  const position = [30, 62];
  const positionPatch = { positionX: position[0], positionY: position[1] };
  await readWorker(`chrome.storage.local.set({subtitleAppearance: {
    ...YTT.SubtitleAppearance.defaults, ...${JSON.stringify(positionPatch)}
  }})`);
  await send("SUBTITLE_APPEARANCE_CHANGED");
  const storedPosition = () =>
    readWorker(`chrome.storage.local.get("subtitleAppearance")
    .then(({subtitleAppearance: value}) => [value.positionX, value.positionY])`);
  const painted = (width) =>
    read(`(() => {
    const box = miniFixture.overlay.getBoundingClientRect();
    const media = miniFixture.video.getBoundingClientRect();
    return miniFixture.overlay === document.querySelector("#ytt-subtitle-overlay") &&
      box.width > 0 && media.width === ${width} &&
      Math.abs(box.left + box.width * 0.3 - (media.left + media.width * 0.3)) <= 1 &&
      Math.abs(box.top + box.height * 0.62 - (media.top + media.height * 0.62)) <= 1;
  })()`);
  await until(() => painted(400));
  for (let trip = 0; trip < 10; trip += 1) {
    await read(`miniFixture.move("/watch?v=" + miniFixture.id, false); true`);
    await until(() => painted(867));
    await read(`miniFixture.move("/@minifixture", true); true`);
    await until(() => painted(400));
  }
  assert.deepEqual(await storedPosition(), position);
  assert.equal((await watchStatus()).sessionId, initial.sessionId);
  assert.equal(await readWorker("miniCalls.length"), 1);
  await read(`miniFixture.bar.style.display = "none";
    window.dispatchEvent(new Event("yt-player-updated"));
    miniFixture.bar.style.display = "block";
    window.dispatchEvent(new Event("yt-player-updated")); true`);
  assert.equal((await watchStatus()).sessionId, initial.sessionId);
  await read(`miniFixture.video.dispatchEvent(new Event("pause")); true`);
  assert.equal((await watchStatus()).sessionId, initial.sessionId);
  await read(`miniFixture.video.dispatchEvent(new Event("playing")); true`);
  await read(`miniFixture.move("/feed/subscriptions", true);
    miniFixture.seek(125); true`);
  await until(() => readWorker('typeof releaseMiniCue === "function"'));
  assert.equal(
    await read('document.querySelector(".ytp-caption-segment").checkVisibility({visibilityProperty: true})'),
    true
  );
  await readWorker("releaseMiniCue()");
  await expectText("译文 " + videoId + " 2");
  assert.equal(await readWorker("miniCalls.length"), 2);
  await read(`miniFixture.move("/watch?v=${videoId}", false); true`);
  await until(() =>
    read(`miniFixture.overlay === document.querySelector("#ytt-subtitle-overlay") &&
    miniFixture.video.clientWidth === 867`)
  );
  await read(`miniFixture.move("/@minifixture", true);
    miniFixture.id = ${JSON.stringify(nextVideoId)};
    miniFixture.seek(0);
    window.dispatchEvent(new Event("yt-player-updated")); miniFixture.capture()`);
  await expectText("译文 " + nextVideoId + " 1");
  assert.equal(await readWorker("miniCalls.length"), 3);
  assert.notEqual((await watchStatus()).generation, initial.generation);
  assert.equal(
    await read(`miniFixture.player === document.getElementById("movie_player") &&
    miniFixture.video === miniFixture.player.querySelector("video") && miniFixture.video.muted`),
    true
  );
  const readCaptions = () => readContent(`chrome.runtime.sendMessage({
    type: "CACHE_GET_CAPTIONS", videoId: ${JSON.stringify(nextVideoId)}, trackKey: ""
  })`);
  assert.equal((await readCaptions()).captionData?.videoId, nextVideoId);
  await read(`miniFixture.bar.style.display = "none";
    miniFixture.video.style.display = "none";
    miniFixture.player.querySelector(".ytp-subtitles-button").setAttribute("aria-pressed", "false");
    window.dispatchEvent(new Event("yt-player-updated")); true`);
  await until(() =>
    read(`!document.querySelector("#ytt-subtitle-overlay") &&
    !miniFixture.player.classList.contains("ytt-native-captions-hidden") && miniFixture.video.isConnected`)
  );
  assert.equal((await readCaptions()).ok, false, "closed miniplayer cannot authorize new reads");
  console.log(
    "Miniplayer subtitles verified with muted Chrome, real Reader and Worker, and simulated translation"
  );
}

const playerMenuVisible =
  'document.getElementById("ytt-settings-panel-host")?.checkVisibility({ visibilityProperty: true }) === true';

async function testPlayerTooltip({ read, readContent, readWorker, command, until }) {
  const button = 'document.getElementById("ytt-player-button")';
  const tip = 'document.getElementById("ytt-player-tooltip")';
  const hover = async ({ blocked = false } = {}) => {
    const { x, y } = await read(`(() => {
      const box = ${button}.getBoundingClientRect();
      return {x: box.left + box.width / 2, y: box.top + box.height / 2};
    })()`);
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    if (blocked) {
      await assertNoTooltip();
    } else {
      await until(() => read(`!!${tip}`));
    }
    return { x, y };
  };
  const leave = async () => {
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    await until(() => read(`!${tip}`));
  };
  const assertNoTooltip = async () =>
    assert.equal(
      await read(
        `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(${tip} === null))))`
      ),
      true
    );
  const settingsMenu = 'document.getElementById("fixture-settings-menu")';
  const toggleSettings = () => read('document.querySelector(".ytp-settings-button").click(); true');
  const key = async (code, value, modifiers = 0, windowsVirtualKeyCode = 67) => {
    for (const type of ["keyDown", "keyUp"]) {
      await command("Input.dispatchKeyEvent", {
        type,
        code,
        key: value,
        modifiers,
        windowsVirtualKeyCode
      });
    }
  };
  const tipState = () =>
    read(`(() => {
    const trigger = ${button};
    const tooltip = ${tip};
    const a = trigger.getBoundingClientRect(), b = tooltip.getBoundingClientRect();
    const style = getComputedStyle(tooltip);
    const caps = Array.from(tooltip.querySelectorAll("kbd"));
    const keycap = getComputedStyle(caps[0]);
    return {
      above: a.top - b.bottom,
      centered: Math.abs(a.left + a.right - b.left - b.right) < 1,
      label: tooltip.querySelector("span").textContent,
      keys: caps.map((node) => node.textContent),
      background: style.backgroundColor,
      color: style.color,
      height: b.height,
      padding: style.padding,
      font: [style.fontSize, style.lineHeight, style.fontWeight],
      corner: style.borderRadius,
      keycap: [keycap.backgroundColor, keycap.border, keycap.borderRadius, caps[0].getBoundingClientRect().height],
      pointerEvents: style.pointerEvents,
      nativeTitle: trigger.hasAttribute("title"),
      count: document.querySelectorAll("#ytt-player-tooltip").length
    };
  })()`);
  await read(`document.querySelector(".ytp-chrome-bottom").style.right = "90px"; true`);
  await until(() => read(`!!${button}`));
  const { uiLanguage } = await readWorker('chrome.storage.local.get("uiLanguage")');
  const setLanguage = (value) =>
    readWorker(`chrome.storage.local.set({uiLanguage: ${JSON.stringify(value)}})`);
  await setLanguage("zh-CN");
  await hover();
  await until(() => read(`${tip}.firstElementChild.textContent === "字幕翻译"`));
  const mac = await read("/^Mac/i.test(navigator.platform)");
  const expected = {
    above: 22,
    centered: true,
    label: "字幕翻译",
    keys: [mac ? "⌘" : "Alt", "C"],
    background: "rgba(0, 0, 0, 0.3)",
    color: "rgb(238, 238, 238)",
    height: 27,
    padding: "5px 9px",
    font: ["13px", "15px", "400"],
    corner: "8px",
    keycap: ["rgba(0, 0, 0, 0)", "1px solid rgba(255, 255, 255, 0.3)", "4px", 17],
    pointerEvents: "none",
    nativeTitle: false,
    count: 1
  };
  assert.deepEqual(await tipState(), expected);
  await read(`(() => {
    const player = document.getElementById("movie_player");
    player.insertAdjacentHTML("beforeend",
      '<div id="fixture-settings-menu" class="ytp-popup ytp-settings-menu" style="display:none;position:absolute;top:0">' +
      '<div role="menu">Settings and captions</div></div>' +
      '<div id="fixture-context-wrapper" hidden style="position:absolute;top:30px"><div role="menu">Context menu</div></div>' +
      '<div class="ytp-popup" style="position:absolute;width:0;height:0;overflow:hidden"></div>' +
      '<div id="fixture-native-tip" class="ytp-popup ytp-tooltip" role="tooltip" style="position:absolute;top:60px">Native tip</div>');
    player.querySelector(".ytp-chrome-bottom").insertAdjacentHTML("beforeend",
      '<button class="ytp-settings-button" style="position:absolute;left:-100px">Settings</button>');
    const menu = ${settingsMenu};
    player.querySelector(".ytp-settings-button").onclick = () => {
      menu.style.display = menu.style.display === "none" ? "block" : "none";
    };
    return true;
  })()`);
  assert.ok(
    await read(`${tip} && document.getElementById("fixture-native-tip").checkVisibility()`)
  );
  assert.equal(
    await read(`(() => {
      document.querySelector(".ytp-settings-button").click();
      return Promise.resolve().then(() => ${tip} === null);
    })()`),
    true
  );
  await leave();
  await hover({ blocked: true });
  await read(
    `${settingsMenu}.innerHTML = '<div role="menu" aria-label="Subtitles"><button role="menuitemradio">English</button></div>'; true`
  );
  await assertNoTooltip();
  await toggleSettings();
  await until(() => read(`!!${tip}`));
  await read(`document.getElementById("fixture-context-wrapper").hidden = false; true`);
  await assertNoTooltip();
  await toggleSettings();
  await read(`document.getElementById("fixture-context-wrapper").remove(); true`);
  await assertNoTooltip();
  await toggleSettings();
  await until(() => read(`!!${tip}`));
  await read(`${settingsMenu}.setAttribute("aria-hidden", "true"); true`);
  assert.ok(await read(`!!${tip}`));
  await read('document.documentElement.setAttribute("dark", ""); true');
  assert.deepEqual(await tipState(), expected);
  await read('document.documentElement.removeAttribute("dark"); true');
  for (const [language, label] of [
    ["en", "Subtitle translation"],
    ["ja", "字幕翻訳"],
    ["ko", "자막 번역"]
  ]) {
    await setLanguage(language);
    await until(() => read(`${tip}.firstElementChild.textContent === ${JSON.stringify(label)}`));
    assert.equal(await read(`${button}.getAttribute("aria-label")`), label);
  }
  await setLanguage("zh-CN");
  await leave();
  await readContent(
    'Object.defineProperty(navigator, "platform", {value:"Win32", configurable:true}); true'
  );
  await hover();
  assert.deepEqual((await tipState()).keys, ["Alt", "C"]);
  await readContent("delete navigator.platform; true");
  await leave();
  const fullscreen = await command("Runtime.evaluate", {
    expression: 'document.querySelector("#movie_player").requestFullscreen()',
    userGesture: true,
    awaitPromise: true
  });
  assert.equal(fullscreen.exceptionDetails, undefined);
  await hover();
  assert.equal(await read(`${tip}.parentElement === document.fullscreenElement`), true);
  assert.equal((await tipState()).above, 22);
  assert.equal((await tipState()).centered, true);
  await read(
    `${settingsMenu}.removeAttribute("aria-hidden"); ${settingsMenu}.style.display = "block"; true`
  );
  await assertNoTooltip();
  await toggleSettings();
  await until(() => read(`!!${tip} && ${tip}.parentElement === document.fullscreenElement`));
  await read("document.exitFullscreen()");
  await leave();
  await read('document.querySelector("#movie_player").style.width = "680px"; true');
  const { x, y } = await hover();
  assert.equal((await tipState()).centered, true);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await command("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
  await until(() => read(playerMenuVisible));
  await assertNoTooltip();
  await toggleSettings();
  assert.equal(await read('document.activeElement?.id === "ytt-settings-panel-frame"'), false);
  await key("Escape", "Escape", 0, 27);
  await until(async () => !(await read(playerMenuVisible)));
  await assertNoTooltip();
  await toggleSettings();
  await until(() => read(`!!${tip}`));
  await read(`${button}.blur(); true`);
  await leave();
  for (const modifier of [1, 4]) {
    await key("KeyC", "c", modifier);
    await until(() => read(playerMenuVisible));
    await key("Escape", "Escape", 0, 27);
    await until(async () => !(await read(playerMenuVisible)));
  }
  await key("Tab", "Tab", 0, 9);
  await read(`${button}.focus(); true`);
  await until(() => read(`!!${tip}`));
  await toggleSettings();
  await assertNoTooltip();
  assert.equal(
    await read(`document.activeElement === ${button} && ${button}.matches(":focus-visible")`),
    true
  );
  await toggleSettings();
  await until(() => read(`!!${tip}`));
  await read(`${button}.blur(); true`);
  await until(() => read(`!${tip}`));
  await hover();
  await read(`window.fixtureOriginalPlayerButton = ${button};
    const controls = document.querySelector(".ytp-chrome-bottom");
    controls.replaceWith(controls.cloneNode(true)); true`);
  await until(() =>
    read(`!${tip} && ${button} === fixtureOriginalPlayerButton &&
    document.querySelectorAll("#ytt-player-button").length === 1`)
  );
  await leave();
  await hover();
  assert.equal((await tipState()).count, 1);
  await read(`(() => {
    const player = document.getElementById("movie_player");
    const replacement = player.cloneNode(true);
    replacement.querySelector("#ytt-player-button").remove();
    player.replaceWith(replacement);
    return true;
  })()`);
  await until(() => read(`${tip} === null && ${button} === fixtureOriginalPlayerButton`));
  await leave();
  await hover();
  await read(`${settingsMenu}.style.display = "block"; true`);
  await assertNoTooltip();
  await read(`${settingsMenu}.style.display = "none"; true`);
  await until(() => read(`!!${tip}`));
  assert.equal((await tipState()).count, 1);
  await leave();
  await read('document.querySelector("#movie_player").style.width = "700px"; true');
  if (uiLanguage) {
    await setLanguage(uiLanguage);
  } else {
    await readWorker('chrome.storage.local.remove("uiLanguage")');
  }
  console.log(
    "Player tooltip: hover, focus, menu suppression and recovery, placement, fullscreen, four languages, keys and rebuild verified"
  );
}

async function testPlayerQuickActionsCoordination({ read, panelWorld, until }) {
  await read(`(() => {
    const player = document.getElementById("movie_player");
    if (!player.querySelector(".ytp-fullscreen-quick-actions")) {
      const qa = document.createElement("div");
      qa.className = "ytp-fullscreen-quick-actions";
      Object.assign(qa.style, {
        position: "absolute",
        right: "20px",
        bottom: "80px",
        width: "160px",
        height: "36px",
        zIndex: "10",
        display: "flex"
      });
      const host = document.createElement("yt-player-quick-action-buttons");
      const like = document.createElement("button");
      like.type = "button";
      like.className = "yt-spec-button-shape-next";
      like.textContent = "Like";
      Object.assign(like.style, { width: "40px", height: "36px" });
      host.appendChild(like);
      qa.appendChild(host);
      player.appendChild(qa);
    }
    if (!player.querySelector(".ytp-settings-button")) {
      const settingsBtn = document.createElement("button");
      settingsBtn.type = "button";
      settingsBtn.className = "ytp-button ytp-settings-button";
      player.querySelector(".ytp-chrome-bottom")?.appendChild(settingsBtn);
    }
    return true;
  })()`);
  const qaState = () =>
    read(`(() => {
      const player = document.getElementById("movie_player");
      const qa = player?.querySelector(".ytp-fullscreen-quick-actions");
      const like = qa?.querySelector("button");
      const style = qa ? getComputedStyle(qa) : null;
      const rect = like ? like.getBoundingClientRect() : null;
      const hit = rect && rect.width > 0 && rect.height > 0
        ? document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
        : null;
      const ccBtn = player?.querySelector(".ytp-subtitles-button");
      return {
        marked: Boolean(player?.classList.contains("ytt-settings-panel-open")),
        display: style?.display || null,
        pointerEvents: style?.pointerEvents || null,
        width: rect?.width ?? 0,
        clickable: Boolean(hit && qa?.contains(hit)),
        ccVisible: ccBtn ? getComputedStyle(ccBtn).display !== "none" : true
      };
    })()`);
  const before = await qaState();
  assert.equal(before.marked, false);
  assert.notEqual(before.display, "none");
  assert.equal(before.clickable, true);

  await read('document.getElementById("ytt-player-button").click(); true');
  await until(() => read(playerMenuVisible));
  const primaryOpen = await qaState();
  assert.equal(primaryOpen.marked, true);
  assert.equal(primaryOpen.display, "none");
  assert.equal(primaryOpen.pointerEvents, "none");
  assert.equal(primaryOpen.width, 0);
  assert.equal(primaryOpen.clickable, false);
  assert.equal(primaryOpen.ccVisible, true);

  const panel = await panelWorld();
  await until(() => panel('document.querySelector("#openPositionPage") !== null'));
  await panel('document.getElementById("openPositionPage").click(); true');
  await until(() => panel('!document.getElementById("positionPanelView").hidden'));
  const secondaryOpen = await qaState();
  assert.equal(secondaryOpen.marked, true);
  assert.equal(secondaryOpen.display, "none");
  assert.equal(secondaryOpen.clickable, false);
  await panel('document.getElementById("positionBack").click(); true');

  await read(
    'document.querySelector(".ytp-settings-button").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); true'
  );
  await until(() =>
    read('document.getElementById("ytt-settings-panel-host")?.style.display === "none"')
  );
  const afterNativeSwitch = await qaState();
  assert.equal(afterNativeSwitch.marked, false);
  assert.notEqual(afterNativeSwitch.display, "none");

  await read('document.getElementById("ytt-player-button").click(); true');
  await until(() => read(playerMenuVisible));
  assert.equal((await qaState()).marked, true);
  await read(
    'document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true'
  );
  await until(() =>
    read('document.getElementById("ytt-settings-panel-host")?.style.display === "none"')
  );
  const afterEsc = await qaState();
  assert.equal(afterEsc.marked, false);
  assert.notEqual(afterEsc.display, "none");

  await read('document.getElementById("ytt-player-button").click(); true');
  await until(() => read(playerMenuVisible));
  await read(`(() => {
    const player = document.getElementById("movie_player");
    const replacement = player.cloneNode(true);
    replacement.querySelector("#ytt-player-button")?.remove();
    player.replaceWith(replacement);
    return true;
  })()`);
  await until(() => read('document.getElementById("ytt-player-button") !== null'));
  await until(async () => (await qaState()).marked === true);
  const afterRebuild = await qaState();
  assert.equal(afterRebuild.display, "none");
  assert.equal(afterRebuild.clickable, false);

  await read(
    'document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true'
  );
  await until(() =>
    read('document.getElementById("ytt-settings-panel-host")?.style.display === "none"')
  );
  assert.equal((await qaState()).marked, false);
  await read('document.querySelector(".ytp-fullscreen-quick-actions")?.remove(); true');
  console.log(
    "Player quick-actions coordination verified (primary/secondary menu, native switch, Escape, rebuild)"
  );
}

async function testSubtitlePosition({ read, readContent, readWorker, panelWorld, command, until }) {
  const readPosition = () =>
    readWorker(`chrome.storage.local.get("subtitleAppearance")
    .then(({subtitleAppearance: a}) => [a?.positionX ?? 50, a?.positionY ?? 93])`);
  const visible = () => read(playerMenuVisible);
  const open = async () => {
    if (!(await visible())) {
      await read('document.querySelector("#ytt-player-button").click(); true');
    }
    await until(visible);
    const panel = await panelWorld();
    await until(() => panel('document.querySelector("#enabled")?.disabled === false'));
    await panel(`if (document.getElementById("positionPanelView").hidden) {
      document.getElementById("openPositionPage").click();
    } true`);
    return panel;
  };
  const selectors = {
    overlay: "#ytt-subtitle-overlay",
    caption: ".ytt-subtitle-translation",
    video: "#movie_player video"
  };
  const bounds = (native = false) =>
    read(`(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    const lineSelector = ${native}
      ? ".ytp-caption-window-container .ytp-caption-segment"
      : "#ytt-subtitle-overlay span";
    const lines = Array.from(document.querySelectorAll(lineSelector))
      .flatMap((span) => Array.from(span.getClientRects(), (rect) => rect.toJSON()));
    return {
      player: rect("#movie_player"),
      video: rect(${JSON.stringify(selectors.video)}),
      caption: ${native} ? lines[0] : rect(${JSON.stringify(selectors.overlay)}),
      lines
    };
  })()`);
  const verifyBounds = async (px, py, label, native = false) => {
    // Fullscreen transitions can resize the player before the overlay's ResizeObserver runs.
    let delta;
    const { video, caption, lines } = await until(async () => {
      const sample = await bounds(native);
      const { video, caption, lines } = sample;
      if (!lines.length) return false;
      const left = Math.min(caption.left, ...lines.map((line) => line.left));
      const top = Math.min(caption.top, ...lines.map((line) => line.top));
      const width = Math.max(caption.right, ...lines.map((line) => line.right)) - left;
      const height = Math.max(caption.bottom, ...lines.map((line) => line.bottom)) - top;
      const expected = (start, extent, size, percent) => {
        const margin = Math.min(4, Math.max(0, (extent - size) / 2));
        return (
          start +
          Math.max(margin, Math.min(extent - size - margin, (percent / 100) * (extent - size)))
        );
      };
      delta = [
        left - expected(video.left, video.width, width, px),
        top - expected(video.top, video.height, height, py)
      ];
      return delta.every((distance) => Math.abs(distance) <= 1) && sample;
    }).catch((error) => {
      throw new Error(`${label} X=${px} Y=${py} last bounds deviation = ${delta}`, {
        cause: error
      });
    });
    for (const box of [caption, ...lines]) {
      assert.ok(
        box.left >= video.left - 0.75 &&
          box.right <= video.right + 0.75 &&
          box.top >= video.top - 0.75 &&
          box.bottom <= video.bottom + 0.75,
        `${label} caption outside the video picture: ${JSON.stringify(box)}`
      );
    }
    return caption;
  };
  const mouse = (type, x, y) =>
    command("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: type === "mouseMoved" ? 0 : 1
    });
  const captionCenter = (selector = selectors.caption) =>
    read(`(() => {
    const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return [rect.x + rect.width / 2, rect.y + rect.height / 2];
  })()`);
  const input = (id, value) => `(() => {
    const control = document.getElementById(${JSON.stringify(id)});
    control.value = ${JSON.stringify(String(value))};
    control.dispatchEvent(new Event("input", {bubbles: true}));
    control.dispatchEvent(new Event("change", {bubbles: true}));
    return true;
  })()`;
  const overlay = "subtitleLifecycle.overlays.at(-1)";
  await read(`document.querySelector("#movie_player").addEventListener("click", () => fixturePlayerClicks++);
    window.fixturePlayerClicks = 0; true`);

  // Wait for each legacy read's asynchronous migration before writing the next fixture.
  for (const [oldX, oldY, x, y] of [
    [0, 0, 50, 93],
    [-20, -38, 19.2, 50]
  ]) {
    await readWorker(
      `chrome.storage.local.set({ subtitleAppearance: { positionX: ${oldX}, positionY: ${oldY} } })`
    );
    const migrated = await readContent(
      'chrome.runtime.sendMessage({ type: "GET_SUBTITLE_APPEARANCE" })'
    );
    assert.equal(migrated.appearance.positionVersion, 2);
    assert.deepEqual([migrated.appearance.positionX, migrated.appearance.positionY], [x, y]);
    await until(() =>
      readWorker(`chrome.storage.local.get("subtitleAppearance").then(({subtitleAppearance: a}) =>
        a?.positionVersion === 2 && a.positionX === ${x} && a.positionY === ${y}
      )`)
    );
  }
  await readWorker(
    "chrome.storage.local.set({ subtitleAppearance: YTT.SubtitleAppearance.defaults })"
  );
  await until(() =>
    readContent(`${overlay}.appearance.positionX === 50 && ${overlay}.appearance.positionY === 93`)
  );

  let panel = await open();
  const positionReady =
    '!document.getElementById("positionX").disabled && document.getElementById("positionX").offsetHeight > 0';
  await until(() => panel(positionReady));
  assert.equal(await panel('!!document.getElementById("editSubtitlePosition")'), false);
  assert.equal(await panel('!!document.querySelector("#positionPanelView .card")'), false);
  assert.equal(await panel('!!document.getElementById("positionPrecision")'), false);
  const painter = () =>
    read(`(() => {
    const style = getComputedStyle(document.querySelector("#ytt-subtitle-overlay"));
    return [style.display, style.visibility, style.opacity, +style.zIndex];
  })()`);
  const normalPainter = await painter();
  assert.deepEqual(normalPainter.slice(0, 3), ["block", "visible", "1"]);
  assert.ok(normalPainter[3] > 10, "Caption must paint above the video stacking layer");
  await readContent(`subtitleLifecycle.originalPainter = ${overlay}; true`);
  assert.deepEqual(await painter(), normalPainter);
  assert.deepEqual(
    await panel(
      '[document.getElementById("positionXValue").value, document.getElementById("positionYValue").value]'
    ),
    ["50", "93"]
  );

  // Verify corners, edge midpoints, and center against the actual video bounds.
  for (const [px, py] of [
    [0, 0],
    [50, 0],
    [100, 0],
    [0, 50],
    [50, 50],
    [100, 50],
    [0, 100],
    [50, 100],
    [100, 100]
  ]) {
    await panel(input("positionX", px));
    await panel(input("positionY", py));
    await until(() =>
      readContent(
        `${overlay}.appearance.positionX === ${px} && ${overlay}.appearance.positionY === ${py}`
      )
    );
    await verifyBounds(px, py, "normal");
  }

  const letterboxed = await bounds();
  assert.ok(letterboxed.caption.right <= letterboxed.video.right);
  assert.ok(letterboxed.caption.bottom <= letterboxed.video.bottom);

  // Measure wrapped inline background fragments as well as the outer caption box.
  await readContent(`subtitleLifecycle.positionFixture = {
    appearance: ${overlay}.appearance,
    original: ${overlay}.originalElement.textContent,
    translation: ${overlay}.translationElement.textContent
  }; true`);
  for (const size of [16, 26, 38]) {
    await readContent(`
      ${overlay}.originalElement.textContent = "Bilingual source";
      ${overlay}.originalElement.parentElement.hidden = false;
      ${overlay}.translationElement.textContent = "宽背景和粗描边的双语字幕用来验证换行后的实际布局是否完整。";
      ${overlay}.setAppearance(YTT.SubtitleAppearance.normalize({
        positionVersion: 2, positionX: 100, positionY: 100, enabled: true,
        size: ${size}, outline: "thick", box: "dark"
      })); true`);
    await verifyBounds(100, 100, `bilingual ${size}px`);
    assert.ok(
      await readContent(`Math.abs(Number(${overlay}.element.style.scale || 1)
      - ${overlay}.layout.pictureScale) < 0.000001`)
    );
    assert.equal(
      await read(`(() => {
        const style = getComputedStyle(document.querySelector(".ytt-subtitle-translation"));
        return style.fontSize === "${size}px" && style.textShadow !== "none" &&
          style.backgroundColor === "rgba(0, 0, 0, 0.67)" && parseFloat(style.paddingLeft) > 0;
      })()`),
      true
    );
  }
  const normalCaption = await verifyBounds(100, 100, "controls shown");
  await read(`(() => {
    const controls = document.querySelector(".ytp-chrome-bottom");
    controls.style.visibility = "hidden";
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
  })()`);
  assert.deepEqual(await verifyBounds(100, 100, "controls hidden"), normalCaption);
  await read(`document.querySelector(".ytp-chrome-bottom").style.visibility = "";
    document.querySelector("${selectors.video}").style.height = "90px"; true`);
  await readContent(`
    ${overlay}.translationElement.textContent = Array(18).fill("Long caption").join("\\n");
    ${overlay}.handleLayout(); true`);
  await until(() =>
    readContent(`Number(${overlay}.element.style.scale) < ${overlay}.layout.pictureScale`)
  );
  await verifyBounds(100, 100, "oversize bilingual caption in a 90px-tall video");
  await read(`document.querySelector("${selectors.video}").style.height = "340px"; true`);
  await readContent(`(() => {
    const fixture = subtitleLifecycle.positionFixture;
    ${overlay}.originalElement.textContent = fixture.original;
    ${overlay}.originalElement.parentElement.hidden = !fixture.original;
    ${overlay}.translationElement.textContent = fixture.translation;
    ${overlay}.setAppearance(fixture.appearance);
    return true;
  })()`);

  // Numeric 0.1% input syncs with slider and rejects temporary empty/invalid values.
  await panel(input("positionXValue", "23.4"));
  await panel(input("positionYValue", "67.8"));
  await until(async () => {
    const pos = await readPosition();
    return pos[0] === 23.4 && pos[1] === 67.8;
  });
  assert.equal(await panel('document.getElementById("positionX").value'), "23.4");
  assert.equal(await panel('document.getElementById("positionY").value'), "67.8");
  // Arrow key nudges 0.1% on slider.
  await panel('document.getElementById("positionX").focus(); true');
  for (const type of ["keyDown", "keyUp"]) {
    await command("Input.dispatchKeyEvent", {
      type,
      code: "ArrowRight",
      key: "ArrowRight",
      windowsVirtualKeyCode: 39
    });
  }
  await until(async () => (await readPosition())[0] === 23.5);
  assert.equal(await panel('document.getElementById("positionXValue").value'), "23.5");
  await panel(input("positionXValue", "23.4"));
  await until(async () => (await readPosition())[0] === 23.4);
  await panel(`(() => {
    const num = document.getElementById("positionXValue");
    num.value = "";
    num.dispatchEvent(new Event("input", {bubbles: true}));
    num.dispatchEvent(new Event("change", {bubbles: true}));
    return true;
  })()`);
  assert.equal(await panel('document.getElementById("positionXValue").value'), "23.4");
  assert.deepEqual(await readPosition(), [23.4, 67.8]);
  assert.equal(await readContent(`${overlay}.appearance.enabled`), false);

  // Clicking/dragging directly over the caption does not move the caption or leave drag state.
  const first = await captionCenter();
  await mouse("mousePressed", ...first);
  await mouse("mouseMoved", first[0] + 60, first[1] - 50);
  await mouse("mouseReleased", first[0] + 60, first[1] - 50);
  const afterAttemptedDrag = await captionCenter();
  assert.ok(Math.abs(afterAttemptedDrag[0] - first[0]) < 1);
  assert.ok(Math.abs(afterAttemptedDrag[1] - first[1]) < 1);
  assert.deepEqual(await readPosition(), [23.4, 67.8]);
  // Ordinary click on player surface still dismisses the panel when open.
  await until(async () => !(await visible()));
  assert.equal(await read("fixturePlayerClicks"), 0);

  // Cue length & bilingual changes preserve X=50% centering without mutating stored coordinates.
  panel = await open();
  await until(() => panel(positionReady));
  await panel(input("positionX", 50));
  await panel(input("positionY", 50));
  await until(async () => {
    const pos = await readPosition();
    return pos[0] === 50 && pos[1] === 50;
  });
  await readContent(
    `${overlay}.translationElement.textContent = "这是一个非常长的双语换行字幕示例用于测试边界稳定性"; ${overlay}.handleLayout(); true`
  );
  const longCentered = await bounds();
  assert.ok(
    Math.abs(
      (longCentered.caption.left + longCentered.caption.right) / 2 -
        (longCentered.video.left + longCentered.video.right) / 2
    ) < 1
  );
  assert.deepEqual(await readPosition(), [50, 50]);

  await panel(`document.getElementById("positionBack").click();
    document.getElementById("openStylePage").click(); true`);
  assert.equal(
    await panel('document.querySelector("#stylePanelView [name=scene]") === null'),
    true
  );
  assert.deepEqual(await painter(), normalPainter);
  assert.equal(await readContent(`${overlay} === subtitleLifecycle.originalPainter`), true);
  assert.deepEqual(await readPosition(), [50, 50]);
  assert.equal(
    await read(
      'getComputedStyle(document.querySelector(".ytt-subtitle-translation")).pointerEvents'
    ),
    "none"
  );
  await panel(`document.getElementById("styleBack").click();
    document.getElementById("openPositionPage").click(); true`);
  await until(() => panel(positionReady));
  assert.equal(await panel('document.getElementById("positionYValue").value'), "50");
  assert.equal(await readContent(`${overlay} === subtitleLifecycle.originalPainter`), true);
  await panel('document.getElementById("resetPosition").click(); true');
  await until(async () => {
    const pos = await readPosition();
    return pos[0] === 50 && pos[1] === 93;
  });
  await until(() =>
    readContent(`${overlay}.appearance.positionX === 50 && ${overlay}.appearance.positionY === 93`)
  );
  await panel(input("positionX", 35.5));
  await panel(input("positionY", 42.5));
  await until(async () => {
    const pos = await readPosition();
    return pos[0] === 35.5 && pos[1] === 42.5;
  });
  let persisted = await readPosition();
  await until(() =>
    readContent(
      `${overlay}.appearance.positionX === 35.5 && ${overlay}.appearance.positionY === 42.5`
    )
  );
  if (await visible()) {
    await read('document.querySelector("#ytt-player-button").click(); true');
  }
  const fullscreen = await command("Runtime.evaluate", {
    expression: 'document.querySelector("#movie_player").requestFullscreen()',
    userGesture: true,
    awaitPromise: true
  });
  assert.equal(fullscreen.exceptionDetails, undefined);
  await until(() => read("!!document.fullscreenElement"));
  await read(`Object.assign(document.querySelector("#movie_player video").style,
    { width: "70%", height: "100%", left: "15%" }); true`);
  for (const mode of ["fullscreen", "theater"]) {
    await verifyBounds(35.5, 42.5, mode);
    assert.deepEqual(await readPosition(), persisted, mode);
    assert.equal(await visible(), false, mode);
    if (mode === "fullscreen") {
      await read(`document.exitFullscreen().then(() => {
        document.querySelector("#movie_player").style.width = "740px";
        return true;
      })`);
    }
  }
  await read(`document.querySelector("#movie_player").insertAdjacentHTML("beforeend",
    '<div class="ytp-caption-window-container" style="position:absolute;z-index:14;top:50%;left:30%;font-size:18px;color:yellow"><span class="ytp-caption-segment">Native</span></div>'); true`);
  await readContent(
    `Object.defineProperty(${overlay}.video, "currentTime", {value: 2, configurable: true}); true`
  );
  await until(() =>
    read(
      'document.querySelector("#movie_player").classList.contains("ytt-positioned-native-captions")'
    )
  );
  assert.equal(
    await read('getComputedStyle(document.querySelector(".ytp-caption-segment")).color'),
    "rgb(255, 255, 0)"
  );
  assert.equal(
    await read('getComputedStyle(document.querySelector(".ytp-caption-segment")).fontSize'),
    "18px"
  );
  assert.equal(
    await read('getComputedStyle(document.querySelector("#ytt-subtitle-overlay")).display'),
    "none"
  );
  panel = await open();
  await until(() => panel(positionReady));
  await panel(input("positionX", 20.5));
  await panel(input("positionY", 30.5));
  await until(async () => {
    const pos = await readPosition();
    return pos[0] === 20.5 && pos[1] === 30.5;
  });
  await until(() =>
    readContent(
      `${overlay}.appearance.positionX === 20.5 && ${overlay}.appearance.positionY === 30.5`
    )
  );
  assert.equal(
    await read('getComputedStyle(document.querySelector(".ytp-caption-segment")).visibility'),
    "visible"
  );
  assert.equal(
    await read('getComputedStyle(document.querySelector("#ytt-subtitle-overlay")).display'),
    "none"
  );
  const nativeSaved = await readPosition();
  await verifyBounds(...nativeSaved, "native fallback", true);
  const startBounds = await bounds();
  const afterNativeBlank = [startBounds.video.left + 12, startBounds.video.bottom - 12];
  await mouse("mousePressed", ...afterNativeBlank);
  await mouse("mouseReleased", ...afterNativeBlank);
  await until(async () => !(await visible()));
  panel = await open();
  await until(() => panel(positionReady));
  assert.equal(await panel('document.getElementById("positionYValue").value'), "30.5");
  await panel('document.getElementById("positionBack").click(); true');
  assert.equal(
    await read('getComputedStyle(document.querySelector(".ytp-caption-segment")).visibility'),
    "visible"
  );
  assert.deepEqual(await readPosition(), nativeSaved);
  await read('document.querySelector("#ytt-player-button").click(); true');
  await readContent(`delete ${overlay}.video.currentTime; true`);
  await read('document.querySelector(".ytp-caption-window-container").remove(); true');
  await until(() =>
    read(
      '!document.querySelector("#movie_player").classList.contains("ytt-positioned-native-captions")'
    )
  );
  console.log(
    "Subtitle position: actual video bounds and black bars, bilingual 16/26/38px, oversized captions, control visibility, resize, migration, reset, fullscreen, theater and native fallback verified"
  );
  return nativeSaved;
}

// 使用真实经典脚本、MutationObserver 和 DOM；字幕来源为合成中文轨，避免网络请求。
async function testPanelStatus({ read, panelWorld, until, readDownload, videoId }) {
  const trigger = 'document.getElementById("ytt-player-button")';
  await read(`${trigger}.click(); true`);
  const panel = await panelWorld();
  const status = () => panel('document.getElementById("pageStatus").textContent');
  const waitStatus = (message) => until(async () => (await status()) === message);
  const click = (id) => panel(`document.getElementById(${JSON.stringify(id)}).click(); true`);
  const patch = (value, timestamp = "++fixture.timestamp") =>
    panel(
      `Object.assign(fixture.status, ${JSON.stringify(value)}, { lastUpdatedAt: ${timestamp} }); true`
    );
  const assertLine = async (message, progress, error = false) => {
    await waitStatus(message);
    assert.deepEqual(
      await panel(`(() => {
        const dot = document.getElementById("statusDot");
        return [document.getElementById("statusProgress").textContent,
          dot.classList.contains("error"), dot.classList.contains("active"),
          getComputedStyle(dot).backgroundColor];
      })()`),
      [progress, error, !error, error ? "rgb(255, 154, 165)" : "rgb(121, 213, 168)"]
    );
  };
  try {
    await panel(`(() => {
      const send = chrome.tabs.sendMessage;
      const fixture = window.fixture = { send, polls: 0, mutations: 0, timestamp: Date.now() + 1000,
        status: { ok: true, isWatchPage: true, online: true, extensionEnabled: true,
          youtubeCaptionsEnabled: true, captionsAvailable: true, videoId: ${JSON.stringify(videoId)},
          generation: 10000, state: "ACTIVE", translatedCount: 2, failedCount: 0,
          cueCount: 2, currentCoverageEndMs: 42000 }
      };
      fixture.status.lastUpdatedAt = fixture.timestamp;
      fixture.observer = new MutationObserver((records) => { fixture.mutations += records.length; });
      fixture.observer.observe(document.querySelector(".status-row"), { childList: true, subtree: true });
      chrome.tabs.sendMessage = async (tabId, message) => {
        if (message.type === "GET_RUNTIME_STATUS") {
          fixture.polls++;
          return { ...fixture.status };
        }
        if (message.type === "RETRY_CURRENT_SESSION") return { ok: true };
        if (message.type === "EXPORT_ORIGINAL_SUBTITLES" && fixture.originalFails) return { ok: false };
        if (message.type === "EXPORT_TRANSLATED_SUBTITLES" && fixture.partial) {
          if (!message.mode) return { code: "PARTIAL_TRANSLATION", translatedCount: 1, cueCount: 2 };
          if (message.mode === "full" && fixture.fullFails) return { ok: false, code: "TRANSLATION_INCOMPLETE" };
        }
        return send(tabId, message);
      };
      return true;
    })()`);
    await assertLine("已准备至 00:42", "2 / 2");
    assert.equal(
      await panel(`(() => {
        const root = document.querySelector(".panel");
        const actions = document.querySelector(".actions");
        return !root.querySelector(".feedback") &&
          root.querySelectorAll('[role="status"]').length === 1 &&
          actions === actions.parentElement.lastElementChild &&
          Math.abs(root.getBoundingClientRect().bottom - actions.getBoundingClientRect().bottom -
            parseFloat(getComputedStyle(root).paddingBottom)) < 1;
      })()`),
      true
    );

    await click("retrySession");
    await assertLine("已开始重新翻译", "2 / 2");
    await patch({ generation: 10001, state: "TRANSLATING", translatedCount: 0 });
    await assertLine("翻译中", "0 / 2");
    await patch({ translatedCount: 1, failedCount: 1 });
    await assertLine("部分字幕翻译失败，可重新翻译", "1 / 2", true);
    const { polls, mutations } = await panel(
      "({ polls: fixture.polls, mutations: fixture.mutations })"
    );
    // 旧快照声称已经恢复。后续轮询不得改写状态或重复宣布同一提示。
    await patch({ state: "ACTIVE", failedCount: 0 }, "fixture.timestamp - 1");
    await until(() => panel(`fixture.polls >= ${polls + 2}`));
    await assertLine("部分字幕翻译失败，可重新翻译", "1 / 2", true);
    assert.equal(await panel("fixture.mutations"), mutations);
    await patch({ translatedCount: 0, failedCount: 2 });
    await assertLine("翻译失败", "0 / 2", true);
    await patch({ state: "ERROR", code: "INVALID_API_KEY", failedCount: 1 });
    await assertLine("API Key 无效", "0 / 2", true);
    const disabledButtons = () =>
      panel(`[
      document.getElementById("retrySession").disabled,
      document.getElementById("exportOriginal").disabled,
      document.getElementById("exportTranslated").disabled
    ]`);
    await patch({
      isWatchPage: false,
      videoId: "",
      state: "IDLE",
      captionsAvailable: false,
      code: "",
      failedCount: 0,
      cueCount: 0,
      currentCoverageEndMs: 0
    });
    await assertLine("当前页面不是 YouTube 视频页", "");
    assert.deepEqual(await disabledButtons(), [true, true, true]);
    await patch({
      isWatchPage: true,
      videoId,
      generation: 10002,
      state: "WAITING_FOR_PLAYER",
      youtubeCaptionsEnabled: false
    });
    await assertLine("正在等待播放器", "");
    assert.deepEqual(await disabledButtons(), [false, true, true]);
    await patch({ state: "WAITING_FOR_CAPTIONS", youtubeCaptionsEnabled: true });
    await assertLine("正在读取字幕", "");
    await patch({ state: "ERROR", code: "CAPTION_EMPTY_RESPONSE" });
    await assertLine("无法读取 YouTube 字幕", "", true);
    assert.deepEqual(await disabledButtons(), [false, true, true]);
    await patch({
      state: "ACTIVE",
      captionsAvailable: true,
      code: "",
      failedCount: 0,
      cueCount: 2,
      currentCoverageEndMs: 42000,
      translatedCount: 2
    });
    await assertLine("已准备至 00:42", "2 / 2");

    await patch({ exportInProgress: true, exportProgress: 1 });
    await assertLine("正在准备完整字幕", "1 / 2");
    await patch({ exportInProgress: false });
    await assertLine("已准备至 00:42", "2 / 2");

    const expectedSrt = "\uFEFF1\n00:00:00,000 --> 00:00:01,000\n生命周期字幕\n";
    await panel("fixture.originalFails = true; true");
    await click("exportOriginal");
    await assertLine("导出原字幕失败", "2 / 2", true);
    const beforePoll = await panel("fixture.polls");
    await until(() => panel(`fixture.polls >= ${beforePoll + 2}`));
    await assertLine("导出原字幕失败", "2 / 2", true);
    await panel("fixture.originalFails = false; true");
    await click("exportOriginal");
    await assertLine("原字幕已导出", "2 / 2");
    assert.equal(await readDownload(`${videoId}-original.srt`), expectedSrt);

    await panel("fixture.partial = true; fixture.fullFails = true; true");
    await click("exportTranslated");
    await until(() => panel('!document.getElementById("partialDialog").hidden'));
    assert.equal(
      await panel('document.getElementById("dialogProgress").textContent'),
      "已翻译 1 / 2"
    );
    assert.equal(await panel("document.activeElement.id"), "exportPartial");
    await click("cancelExport");
    assert.equal(await panel('document.getElementById("partialDialog").hidden'), true);
    assert.equal(await panel("document.activeElement.id"), "exportTranslated");
    await click("exportTranslated");
    await until(() => panel('!document.getElementById("partialDialog").hidden'));
    await click("exportFull");
    await assertLine("导出翻译字幕失败", "2 / 2", true);
    await click("exportTranslated");
    await until(() => panel('!document.getElementById("partialDialog").hidden'));
    await click("exportPartial");
    await assertLine("翻译字幕已导出", "2 / 2");
    assert.equal(await readDownload(`${videoId}-translated-partial.srt`), expectedSrt);

    await panel("fixture.fullFails = false; true");
    await click("exportTranslated");
    await until(() => panel('!document.getElementById("partialDialog").hidden'));
    await click("exportFull");
    assert.equal(await readDownload(`${videoId}-translated.srt`), expectedSrt);
    await waitStatus("已准备至 00:42");
  } finally {
    await read(`${trigger}.click(); true`);
    await panel(`if (window.fixture) {
      chrome.tabs.sendMessage = fixture.send;
      fixture.observer.disconnect();
      delete window.fixture;
    } true`);
  }
  console.log("Player status row, polling, retranslation and SRT dialog/download fixtures passed");
}

async function testNativeCaptionFallback({ read, readContent, until }) {
  const native = 'document.querySelector(".ytp-caption-segment")';
  const marker =
    'document.getElementById("movie_player").classList.contains("ytt-native-captions-hidden")';
  const visible = `${native}.checkVisibility({ visibilityProperty: true, opacityProperty: true })`;
  await read(`document.getElementById("movie_player").insertAdjacentHTML("beforeend",
    '<div class="ytp-caption-window-container"><span class="ytp-caption-segment">Native CC</span></div>'); true`);
  await readContent(`(() => {
    const fixture = subtitleLifecycle;
    const player = document.getElementById("movie_player");
    fixture.testTranslation = null;
    fixture.fallback = new fixture.original.overlay({
      player, video: player.querySelector("video"),
      cues: [{ id: "current", startMs: 0, endMs: 5000, text: "Native CC", sourceIndex: 0 }],
      getTranslation: () => fixture.testTranslation
    });
    fixture.fallback.start();
    return true;
  })()`);
  const overlay = 'document.getElementById("ytt-subtitle-overlay")';
  assert.deepEqual(await read(`[${visible}, ${marker}]`), [true, false]);
  await readContent('subtitleLifecycle.testTranslation = "译文"; true');
  await until(() => read(`${marker} && !${visible} && ${overlay}.checkVisibility()`));
  await read(`${overlay}.style.opacity = "0"; true`);
  await until(() => read(`${visible} && !${marker}`));
  await read(`${overlay}.style.opacity = "1"; true`);
  await until(() => read(`${marker} && !${visible}`));
  assert.equal(
    await read(`(() => {
    const parking = document.createElement("div");
    parking.hidden = true;
    document.body.append(parking);
    parking.append(${overlay});
    return ${visible};
  })()`),
    true,
    "CSS restores CC when the Overlay leaves the player"
  );
  await until(() => read(`${visible} && !${marker}`));
  await readContent(`(() => {
    const fallback = subtitleLifecycle.fallback;
    const parking = fallback.element.parentElement;
    fallback.player.appendChild(fallback.element);
    parking.remove();
    return true;
  })()`);
  await until(() => read(`${marker} && !${visible}`));
  await readContent(`(() => {
    const fallback = subtitleLifecycle.fallback;
    subtitleLifecycle.testTranslation = null;
    fallback.isBilingual = () => true;
    fallback.setCaptionData({ cues: fallback.cues.slice(), sourceLanguage: "en" }, true);
    return true;
  })()`);
  await until(() =>
    read(`${marker} && !${visible} &&
      ${overlay}.querySelector(".ytt-subtitle-translation").textContent === "Native CC" &&
      ${overlay}.querySelector(".ytt-subtitle-original").textContent === ""`)
  );
  await read(`${overlay}.style.opacity = "0"; true`);
  await until(() => read(`${visible} && !${marker}`));
  await read(`${overlay}.style.opacity = ""; true`);
  await until(() => read(`${marker} && !${visible}`));
  await read(`(() => {
    const player = document.getElementById("movie_player");
    player.replaceWith(player.cloneNode(true));
    return true;
  })()`);
  await readContent("subtitleLifecycle.fallback.stop(); true");
  await until(() => read(`${visible} && !${marker} && !${overlay}`));
  await read(`${native}.parentElement.remove(); true`);
  console.log("Native CC fallback verified with computed visibility and a detached Overlay");
}

export async function testSubtitleSession({
  read,
  readContent,
  readWorker,
  panelWorld,
  command,
  until,
  videoId,
  readDownload,
  keepPosition = false
}) {
  const previous = await readWorker(
    'chrome.storage.local.get(["enabled", "modelId", "targetLanguage", "subtitleAppearance"])'
  );
  const send = (message) =>
    readWorker(`chrome.tabs.query({}).then((tabs) => {
    const tab = tabs.find((tab) => tab.url === ${JSON.stringify("https://www.youtube.com/watch?v=" + videoId)});
    return chrome.tabs.sendMessage(tab.id, ${JSON.stringify(message)});
  })`);
  const status = () => send({ type: "GET_RUNTIME_STATUS" });
  let completedPosition = null;
  try {
    await readContent(`(() => {
      const original = { reader: YTT.YouTubeCaptionReader, controller: YTT.TranslationController, overlay: YTT.SubtitleOverlay };
      const fixture = globalThis.subtitleLifecycle = { original, controllers: [], overlays: [], listeners: new Set(), track: "manual" };
      fixture.result = () => ({
        ok: true, format: "json3",
        selectedTrack: { videoId: new URL(location.href).searchParams.get("v"), languageCode: "zh-CN", name: "中文", trackKey: fixture.track, kind: fixture.track === "auto" ? "asr" : "", isAutoGenerated: fixture.track === "auto" },
        captionData: { videoId: new URL(location.href).searchParams.get("v"), sourceLanguage: "zh-CN", trackKey: fixture.track, cues: [{ id: "cue-000001", startMs: 0, endMs: 1000, durationMs: 1000, sourceIndex: 0, text: "生命周期字幕" }] }
      });
      YTT.YouTubeCaptionReader = {
        getTracksState: async () => ({ status: "ready", selectedTrack: fixture.result().selectedTrack }),
        load: async () => {
          await fixture.initialReaderDelay;
          return fixture.result();
        },
        onTrackCapture: (fn) => { fixture.listeners.add(fn); return () => fixture.listeners.delete(fn); }
      };
      for (const [name, entries] of [["TranslationController", fixture.controllers], ["SubtitleOverlay", fixture.overlays]]) {
        const Actual = YTT[name];
        YTT[name] = class extends Actual { constructor(options) { super(options); entries.push(this); } };
      }
      fixture.initialReaderDelay = new Promise((resolve) => { fixture.resumeInitialReader = resolve; });
      return true;
    })()`);
    await read(`document.querySelector("#primary").insertAdjacentHTML("afterbegin",
      '<div id="movie_player" style="position:relative;width:700px;height:360px">' +
      '<div class="html5-video-container" style="position:absolute;inset:0;z-index:10"><video style="position:absolute;left:90px;top:0;width:520px;height:340px;background:#323232"></video></div>' +
      '<div class="ytp-chrome-bottom" style="position:absolute;bottom:0;z-index:20"><button class="ytp-subtitles-button" aria-pressed="false">CC</button></div></div>'); true`);
    const mutedVideo = 'document.querySelector("#movie_player video")?.muted === true';
    await until(() => read(mutedVideo));
    await testNativeCaptionFallback({ read, readContent, until });
    const cc = (value) =>
      read(
        `document.querySelector(".ytp-subtitles-button").setAttribute("aria-pressed", ${JSON.stringify(String(value))}); true`
      );
    await readWorker("chrome.storage.local.set({ enabled: false })");
    await send({ type: "SETTINGS_UPDATED" });
    await cc(true);
    await until(async () => {
      const value = await status();
      return value.isWatchPage && value.youtubeCaptionsEnabled && !value.extensionEnabled;
    });
    await read(`document.getElementById("movie_player").insertAdjacentHTML("beforeend",
      '<div class="ytp-caption-window-container"><span class="ytp-caption-segment">Native English CC</span></div>'); true`);
    await read('document.getElementById("ytt-player-button").click(); true');
    const idlePanel = await panelWorld();
    await until(() =>
      idlePanel('document.getElementById("pageStatus")?.textContent === "已检测到 YouTube 视频"')
    );
    assert.equal(
      await read('document.querySelector(".ytp-caption-segment").checkVisibility()'),
      true
    );
    await read('document.getElementById("ytt-player-button").click(); true');
    await read('document.querySelector(".ytp-caption-window-container").remove(); true');
    await cc(false);
    await until(async () => !(await status()).youtubeCaptionsEnabled);
    const offBefore = await status();
    const sessionCount = await readContent(
      "[subtitleLifecycle.controllers.length, subtitleLifecycle.overlays.length]"
    );
    await read('document.getElementById("ytt-player-button").click(); true');
    const independentPanel = await panelWorld();
    await until(() =>
      independentPanel('document.querySelector("#openPositionPage")?.checkVisibility()')
    );
    await independentPanel('document.querySelector("#openPositionPage").click(); true');
    await independentPanel(`(() => {
      for (const [id, value] of [["positionX", "31.7"], ["positionY", "62.3"]]) {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event("input", {bubbles: true}));
      }
      return true;
    })()`);
    const offPosition = [31.7, 62.3];
    const readSaved = () =>
      readWorker(`chrome.storage.local.get("subtitleAppearance")
      .then(({subtitleAppearance: value}) => [value?.positionX, value?.positionY])`);
    await until(async () => JSON.stringify(await readSaved()) === JSON.stringify(offPosition));
    assert.equal((await status()).youtubeCaptionsEnabled, false);
    assert.equal((await status()).sessionId, offBefore.sessionId);
    assert.deepEqual(
      await readContent(
        "[subtitleLifecycle.controllers.length, subtitleLifecycle.overlays.length]"
      ),
      sessionCount
    );

    await readContent(`(() => {
      const player = document.getElementById("movie_player");
      const video = player.querySelector("video");
      const host = document.createElement("div");
      host.style.cssText = "position:absolute;left:34px;top:22px;width:65%;height:65%;transform:scale(.9);transform-origin:top left;pointer-events:none";
      const caption = document.createElement("div");
      caption.style.cssText = "position:absolute;left:0;top:0;width:80px;height:23px";
      caption.textContent = "Test rendering layer";
      host.append(caption);
      player.append(host);
      const position = YTT.SubtitlePosition;
      const update = async (layout) => {
        const result = await chrome.runtime.sendMessage({type:"GET_SUBTITLE_APPEARANCE"});
        if (!layout?.region || !host.isConnected) return;
        const renderer = position.innerFrame(host);
        const box = caption.getBoundingClientRect();
        const placement = position.place(layout.region, box.width/layout.frame.scaleX,
          box.height/layout.frame.scaleY, result.appearance);
        const anchor = position.toRenderer(layout.frame, renderer, placement);
        caption.style.translate = anchor.x + "px " + anchor.y + "px";
      };
      const observer = position.connect(player, video, update, caption);
      subtitleLifecycle.positionHarness = {host, caption, observer};
      observer.invalidate();
      return true;
    })()`);
    const measureIndependent = () =>
      readContent(`(() => {
      const {caption, host} = subtitleLifecycle.positionHarness;
      const player = document.getElementById("movie_player").getBoundingClientRect();
      const picture = document.querySelector("#movie_player video").getBoundingClientRect();
      const box = caption.getBoundingClientRect();
      const error = [box.left + box.width * 0.317 - picture.left - picture.width * 0.317,
        box.top + box.height * 0.623 - picture.top - picture.height * 0.623];
      return error.every(value => Math.abs(value) <= 1) && {error,
        player: player.toJSON(), picture: picture.toJSON(), caption: box.toJSON(),
        renderer: host.getBoundingClientRect().toJSON(), target:[0.317, 0.623],
        painted: [(box.left+box.width*0.317-picture.left)/picture.width,
          (box.top+box.height*0.623-picture.top)/picture.height]};
    })()`);
    const independentBefore = await until(measureIndependent);
    await readContent(`subtitleLifecycle.positionHarness.host.style.left = "67px"; true`);
    const measuredIndependent = await until(async () => {
      const latest = await measureIndependent();
      return latest && latest.renderer.x > independentBefore.renderer.x && latest;
    });
    console.log(
      "Shared test renderer with CC and translation off:",
      JSON.stringify({
        ...measuredIndependent,
        persisted: await readSaved()
      })
    );
    await readContent(`subtitleLifecycle.positionHarness.observer.release();
      subtitleLifecycle.positionHarness.host.remove(); true`);
    await read('document.getElementById("ytt-player-button").click(); true');
    await read(`document.getElementById("movie_player").insertAdjacentHTML("beforeend",
      '<div class="ytp-caption-window-container" style="position:absolute;left:60%;top:30%"><span class="ytp-caption-segment">Native position</span></div>'); true`);
    await cc(true);
    await until(() =>
      read(`(() => {
      const player = document.querySelector("#movie_player");
      const picture = player.querySelector("video").getBoundingClientRect();
      const box = player.querySelector(".ytp-caption-segment").getBoundingClientRect();
      return player.classList.contains("ytt-positioned-native-captions") &&
        Math.abs(box.left + box.width * 0.317 - picture.left - picture.width * 0.317) < 1 &&
        Math.abs(box.top + box.height * 0.623 - picture.top - picture.height * 0.623) < 1;
    })()`)
    );
    assert.equal((await status()).sessionId, offBefore.sessionId);
    assert.deepEqual(
      await readContent(
        "[subtitleLifecycle.controllers.length, subtitleLifecycle.overlays.length]"
      ),
      sessionCount
    );
    await read('document.querySelector(".ytp-caption-window-container").remove(); true');
    await cc(false);
    await until(async () => !(await status()).youtubeCaptionsEnabled);

    await readWorker(
      'chrome.storage.local.set({ enabled: true, modelId: YTT.Constants.DEEPSEEK_MODEL_ID, targetLanguage: "zh-CN" })'
    );
    await send({ type: "SETTINGS_UPDATED" });
    await until(async () => (await status()).extensionEnabled);
    assert.equal((await status()).youtubeCaptionsEnabled, false);
    await cc(true);
    await until(() => read('!!document.querySelector("#ytt-subtitle-overlay")'));
    assert.equal((await status()).captionsAvailable, false);
    assert.equal(
      await read('document.querySelector("#ytt-subtitle-overlay").style.display'),
      "none"
    );
    assert.equal(
      await read(
        'document.querySelector("#movie_player").classList.contains("ytt-native-captions-hidden")'
      ),
      false
    );
    await readContent("subtitleLifecycle.resumeInitialReader(); true");
    await until(async () => {
      const value = await status();
      assert.notEqual(value.state, "ERROR", value.code);
      return value.translatedCount === 1;
    });
    await until(() =>
      read(
        'document.querySelector("#ytt-subtitle-overlay")?.checkVisibility() && document.querySelector("#movie_player").classList.contains("ytt-native-captions-hidden")'
      )
    );
    await until(() =>
      readContent(`(() => {
      const value = subtitleLifecycle.overlays.at(-1);
      return value.appearance.positionX === 31.7 && value.appearance.positionY === 62.3 &&
        value.layout?.placement.anchorX === 0.317 && value.layout?.placement.anchorY === 0.623;
    })()`)
    );
    assert.deepEqual(await readSaved(), offPosition);
    const initial = await status();
    assert.equal(initial.cueCount, 1);
    assert.equal(initial.translatedCount, 1);
    await testPlayerTooltip({ read, readContent, readWorker, command, until });
    await testPlayerQuickActionsCoordination({ read, panelWorld, until });
    await testPanelStatus({ read, panelWorld, until, readDownload, videoId });
    const position = await testSubtitlePosition({
      read,
      readContent,
      readWorker,
      panelWorld,
      command,
      until
    });
    const browseVideo = (next) =>
      read(`window.dispatchEvent(new Event("yt-navigate-start"));
      history.pushState({}, "", "/watch?v=${next}");
      window.dispatchEvent(new Event("yt-navigate-finish")); true`);
    const verifyVideo = async (next) => {
      await until(() =>
        read(`new URL(location.href).searchParams.get("v") === ${JSON.stringify(next)}`)
      );
      assert.equal(await read(mutedVideo), true);
      await until(() =>
        readContent(`(() => {
        const overlay = subtitleLifecycle.overlays.at(-1);
        return overlay.context.videoId === ${JSON.stringify(next)} && !overlay.stopped &&
          overlay.element.checkVisibility() && !overlay.layout?.native &&
          overlay.appearance.positionX === ${position[0]} &&
          overlay.appearance.positionY === ${position[1]};
      })()`)
      );
    };
    await browseVideo("fixture0002");
    await verifyVideo("fixture0002");
    await browseVideo("fixture0003");
    await verifyVideo("fixture0003");
    await read("history.back(); true");
    await verifyVideo("fixture0002");
    await read("history.forward(); true");
    await verifyVideo("fixture0003");
    await read("history.go(-2); true");
    await verifyVideo(videoId);
    const beforeCcOff = await status();
    await cc(false);
    await until(() => read('!document.querySelector("#ytt-subtitle-overlay")'));
    assert.equal(
      await read(
        'document.querySelector("#movie_player").classList.contains("ytt-native-captions-hidden")'
      ),
      false
    );
    assert.equal(
      await readContent(
        "subtitleLifecycle.controllers.at(-1).stopped && subtitleLifecycle.overlays.at(-1).frame === null && subtitleLifecycle.listeners.size === 0"
      ),
      true
    );
    await cc(true);
    await until(
      async () =>
        (await status()).generation > beforeCcOff.generation &&
        (await status()).translatedCount === 1
    );
    assert.equal(await read('document.querySelectorAll("#ytt-subtitle-overlay").length'), 1);
    await readContent(
      'subtitleLifecycle.track = "auto"; subtitleLifecycle.listeners.forEach((fn) => fn()); true'
    );
    await until(async () => (await status()).isAutoGenerated === true);
    const beforeReplacement = await status();
    await read(
      'document.querySelector("#movie_player").replaceWith(document.querySelector("#movie_player").cloneNode(true)); true'
    );
    await until(() => read(mutedVideo));
    await until(
      async () =>
        (await status()).generation > beforeReplacement.generation &&
        (await status()).translatedCount === 1
    );
    assert.equal(
      await readContent(
        "subtitleLifecycle.controllers.slice(0, -1).every((value) => value.stopped && value.pumpTimer === null)"
      ),
      true
    );
    assert.equal(
      await readContent(
        "subtitleLifecycle.overlays.slice(0, -1).every((value) => value.stopped && value.frame === null && value.positionObserver === null)"
      ),
      true
    );
    assert.equal(await read('document.querySelectorAll("#ytt-player-button").length'), 1);
    assert.equal(await read('document.querySelectorAll("#ytt-subtitle-overlay").length'), 1);
    const srt = await send({ type: "EXPORT_TRANSLATED_SUBTITLES", mode: "full" });
    assert.equal(srt.srt, "1\n00:00:00,000 --> 00:00:01,000\n生命周期字幕\n");
    await cc(false);
    await until(() =>
      readContent(
        "subtitleLifecycle.controllers.every((value) => value.stopped) && subtitleLifecycle.listeners.size === 0"
      )
    );
    console.log(
      "Subtitle session Chrome lifecycle fixtures passed (CC, track, player, cleanup, SRT)"
    );
    completedPosition = position;
    return completedPosition;
  } finally {
    if (completedPosition && keepPosition) {
      delete previous.subtitleAppearance;
    }
    await readWorker(`chrome.storage.local.set(${JSON.stringify(previous)})`);
    if (!previous.subtitleAppearance && !(completedPosition && keepPosition)) {
      await readWorker('chrome.storage.local.remove("subtitleAppearance")');
    }
    await send({ type: "SETTINGS_UPDATED" });
    await readContent(`(() => {
      const fixture = globalThis.subtitleLifecycle;
      YTT.YouTubeCaptionReader = fixture.original.reader;
      YTT.TranslationController = fixture.original.controller;
      YTT.SubtitleOverlay = fixture.original.overlay;
      delete globalThis.subtitleLifecycle;
      return true;
    })()`);
    await read('document.querySelector("#movie_player")?.remove(); true');
  }
}
