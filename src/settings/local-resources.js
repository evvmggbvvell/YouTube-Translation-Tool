(function () {
  "use strict";
  const local = YTT.LocalTranslator;
  const t = YTT.UILanguage.text;
  const type = YTT.Messages.OPEN_LOCAL_RESOURCES;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) {
      node.textContent = text;
    }
    if (className) {
      node.className = className;
    }
    return node;
  }
  function button(label, action, disabled = false) {
    const node = element("button", label, "btn-secondary");
    node.type = "button";
    node.disabled = disabled;
    node.addEventListener("click", action);
    return node;
  }
  function create({ target, show }) {
    const root = document.getElementById("localResources");
    const controls = element("div", null, "resource-actions");
    const source = element("select");
    const destination = element("select");
    const list = element("div");
    const notice = element("p", null, "setting-desc");
    notice.setAttribute("role", "status");
    const native = document.getElementById("openChromeLanguagePacks");
    const rows = new Map();
    const manual = new Map();
    const evidence = new Map();
    let expiry;
    function scheduleExpiry() {
      clearTimeout(expiry);
      expiry = setTimeout(() => {
        expiry = undefined;
        manual.clear();
        evidence.clear();
        if (!controller) {
          for (const row of rows.values()) {
            if (row.state === "ready") {
              row.state = "unchecked";
            }
          }
          render();
        }
      }, 300000);
    }
    let engine = local.createEngine({ maxTranslators: 1 });
    let revision = 0,
      controller,
      version,
      queue = [],
      locale,
      names;
    let waitingNavigation;
    function name(code) {
      const language = local.canonicalLanguage(code);
      const tag = language === "zh-CN" ? "zh-Hans" : language === "zh-TW" ? "zh-Hant" : language;
      try {
        const value = names?.of(tag);
        if (
          value &&
          value !== tag &&
          (!tag.startsWith("zh-") || names.of("zh-Hans") !== names.of("zh-Hant"))
        ) {
          return value;
        }
      } catch {
        /* 非法或未识别的标签不展示为语言名称 */
      }
      return YTT.Constants.UI_LANGUAGES[language] || t("common.value.unknownLanguage");
    }
    function options(select, codes, preferred, label) {
      select.setAttribute("aria-label", label);
      select.replaceChildren(...codes.map((code) => new Option(name(code), code)));
      select.value = codes.includes(preferred) ? preferred : codes[0];
    }
    function pairLabel(row) {
      return row.detector ? t("resources.detector") : name(row.source) + " → " + name(row.target);
    }
    function add(src, dst) {
      const detector = !src;
      const from = local.canonicalLanguage(src);
      const id = detector ? "detector" : from + "→" + dst;
      if (rows.has(id)) {
        return;
      }
      rows.set(id, { id, requested: src, source: from, target: dst, detector, state: "unchecked" });
    }
    function reset() {
      clearTimeout(expiry);
      evidence.clear();
      revision++;
      controller?.abort();
      controller = null;
      queue = [];
      manual.clear();
      engine.destroy();
      engine = local.createEngine({ maxTranslators: 1 });
      notice.textContent = "";
    }
    function copy(value) {
      const control = button(value, async () => {
        try {
          await navigator.clipboard.writeText(value);
          notice.textContent = t("composer.copied") + " · " + value;
        } catch {
          const selection = window.getSelection();
          selection.selectAllChildren(control);
          notice.textContent = t("composer.retryCopy");
        }
      });
      control.dir = "ltr";
      control.title = t("resources.copy") + " " + value;
      control.setAttribute("aria-label", control.title);
      return control;
    }
    function status(row) {
      if (row.state === "same") {
        return t("pageTranslation.result.unneeded");
      }
      if (row.state === "unknownLanguage") {
        return t("localTranslation.error.languageUndetermined");
      }
      const key = "resources." + row.state;
      return t(key);
    }
    function actionable(row) {
      return ["pending", "working", "gesture", "failed"].includes(row.state);
    }
    const addButton = button("", () => {
      add(source.value, destination.value);
      void check();
    });
    const checkButton = button("", () => void check());
    const all = button("", () => {
      if (controller) {
        if (waitingNavigation) {
          void present(waitingNavigation);
        } else {
          void check();
        }
        return;
      }
      if (!queue.length) {
        queue = [...rows.values()].filter(actionable);
      }
      void prepare();
    });
    const sourceLabel = element("label"),
      targetLabel = element("label");
    const from = element("span"),
      to = element("span");
    sourceLabel.append(from, source);
    targetLabel.append(to, destination);
    controls.append(sourceLabel, targetLabel, addButton, checkButton, all);
    root.append(controls, list, notice);

    function render() {
      const next = document.documentElement.lang;
      if (locale !== next || !source.options.length) {
        locale = next;
        try {
          names = new Intl.DisplayNames([locale], { type: "language", fallback: "none" });
        } catch {
          names = null;
        }
        options(
          source,
          local.languages,
          source.value || (target === "en" ? "ja" : "en"),
          t("resources.source")
        );
        options(
          destination,
          YTT.Constants.TARGET_LANGUAGES,
          destination.value || target,
          t("composer.targetLanguage")
        );
        notice.textContent = "";
      }
      from.textContent = t("resources.source");
      to.textContent = t("composer.targetLanguage");
      native.textContent = t("resources.native");
      addButton.textContent = t("resources.add");
      checkButton.textContent = t("resources.check");
      addButton.disabled = checkButton.disabled = Boolean(controller);
      all.textContent = controller
        ? t("common.action.cancel")
        : queue.length
          ? t("resources.continue")
          : t("resources.all");
      all.disabled = !controller && ![...rows.values()].some(actionable);
      const fragment = document.createDocumentFragment();
      const packs = new Map();
      let uncertain = false;
      if (!rows.size) {
        fragment.append(element("p", t("resources.empty"), "setting-desc"));
      }
      for (const row of rows.values()) {
        const line = element("div", null, "resource-line");
        const detail = element("div");
        const pair = element("bdi", pairLabel(row));
        pair.dir = "ltr";
        const state = element("div", status(row), "setting-desc");
        detail.append(pair, state);
        line.append(detail);
        if (controller && row.state === "working" && row.progress !== undefined) {
          const meter = element("progress");
          meter.max = 1;
          meter.value = row.progress;
          meter.setAttribute("aria-label", pairLabel(row));
          detail.append(meter);
        }
        if (actionable(row)) {
          line.append(
            button(
              row.state === "failed" ? t("common.action.retry") : t("resources.prepare"),
              () => {
                queue = [row];
                void prepare();
              },
              Boolean(controller)
            )
          );
        }
        const remove = button(
          "×",
          () => {
            rows.delete(row.id);
            void check();
          },
          Boolean(controller)
        );
        remove.setAttribute("aria-label", t("common.action.delete") + " " + pairLabel(row));
        line.append(remove);
        fragment.append(line);
        if (row.detector) {
          continue;
        }
        const deps = local.requiredPacks(row.requested, row.target, version);
        if (!deps.same && !deps.verified) {
          uncertain = true;
        }
        for (const pack of deps.packs) {
          if (!packs.has(pack.id)) {
            packs.set(pack.id, { pack, uses: [] });
          }
          const item = packs.get(pack.id);
          item.uses.push(pairLabel(row));
          if (deps.verified && deps.packs.length === 1 && row.state === "ready") {
            item.verified = { at: row.at, pair: pairLabel(row) };
          }
        }
      }
      if (uncertain) {
        fragment.append(
          element("p", t("resources.version") + " · Chrome 158.0.8127.108", "setting-desc")
        );
      }
      if (packs.size) {
        fragment.append(
          element("strong", t("resources.packs")),
          element("p", t("resources.guide"), "setting-desc")
        );
      }
      for (const { pack, uses, verified: direct } of packs.values()) {
        const verified = direct || evidence.get(pack.id);
        const line = element("div", null, "resource-line");
        const detail = element("div");
        const title = element("bdi", name(pack.first) + " ↔ " + name(pack.second));
        title.dir = "ltr";
        detail.append(
          title,
          element("div", t("resources.used") + " · " + uses.join(" · "), "setting-desc")
        );
        const at = verified?.at || manual.get(pack.id);
        if (verified) {
          manual.delete(pack.id);
          detail.append(
            element("div", t("resources.verified") + " · " + verified.pair, "setting-desc")
          );
        } else {
          if (!at) {
            detail.append(element("div", t("resources.unknown"), "setting-desc"));
          }
          const label = element("label", null, "setting-desc");
          const box = element("input");
          box.type = "checkbox";
          box.checked = Boolean(at);
          box.disabled = Boolean(controller);
          box.addEventListener("change", () => {
            if (box.checked) {
              manual.set(pack.id, new Date());
              if (!expiry) {
                scheduleExpiry();
              }
            } else {
              manual.delete(pack.id);
            }
            render();
          });
          label.append(box, t("resources.manual"));
          detail.append(label);
        }
        if (at) {
          detail.append(element("time", at.toLocaleTimeString(locale), "setting-desc"));
        }
        line.append(
          detail,
          copy(pack.id),
          copy(pack.native),
          button(t("resources.native"), () => native.click())
        );
        fragment.append(line);
      }
      if (rows.size) {
        fragment.append(element("p", t("resources.back"), "setting-desc"));
      }
      list.replaceChildren(fragment);
    }

    async function check() {
      reset();
      const token = revision;
      for (const row of rows.values()) {
        row.state = "unchecked";
        row.progress = undefined;
      }
      render();
      const detected = await local.resourceVersion();
      if (token !== revision) {
        return;
      }
      version = detected;
      await Promise.all(
        [...rows.values()].map(async (row) => {
          const deps = local.requiredPacks(row.requested, row.target, version);
          const feature = row.detector ? "language-detector" : "translator";
          const policy = document.permissionsPolicy || document.featurePolicy;
          let state;
          if (!row.detector && deps.same) {
            state = "same";
          } else if (!row.detector && row.source === "und") {
            state = "unknownLanguage";
          } else if (policy?.features?.().includes(feature) && !policy.allowsFeature(feature)) {
            state = "blocked";
          } else if (!row.detector && !local.isSupported()) {
            state = "unavailable";
          } else {
            const result = row.detector
              ? await engine.checkDetectorAvailability()
              : (await engine.checkPairAvailability(row.source, row.target)).status;
            state =
              { available: "ready", downloadable: "pending", downloading: "working" }[result] ||
              (!row.detector && version && !deps.known ? "unsupported" : "unavailable");
          }
          if (token === revision) {
            row.state = state;
            row.at = new Date();
          }
        })
      );
      if (token === revision) {
        render();
        await verifyPacks(token);
      }
    }
    async function verifyPacks(token) {
      if (!version || !local.isSupported()) {
        if (token === revision) {
          scheduleExpiry();
        }
        return;
      }
      // 每个共享包最多独立检查一次。只查询可用性，不创建额外译者。
      const probes = new Map();
      for (const row of rows.values()) {
        if (row.detector || row.state === "blocked") {
          continue;
        }
        const deps = local.requiredPacks(row.requested, row.target, version);
        if (!deps.verified || deps.packs.length !== 2) {
          continue;
        }
        for (const pack of deps.packs) {
          probes.set(pack.id, pack);
        }
      }
      await Promise.all(
        [...probes.values()].map(async (pack) => {
          const state = await engine.checkPairAvailability(pack.first, pack.second);
          if (token === revision && state.status === "available") {
            evidence.set(pack.id, {
              at: new Date(),
              pair: name(pack.first) + " → " + name(pack.second)
            });
          }
        })
      );
      if (token === revision) {
        scheduleExpiry();
        render();
      }
    }
    async function prepare() {
      if (controller) {
        return;
      }
      const token = ++revision;
      evidence.clear();
      const task = new AbortController();
      controller = task;
      manual.clear();
      while (queue.length) {
        const row = queue[0];
        if (!navigator.userActivation?.isActive) {
          row.state = "gesture";
          break;
        }
        row.state = "working";
        row.progress = undefined;
        render();
        const options = {
          allowDownload: true,
          signal: task.signal,
          onProgress({ loaded, total }) {
            if (
              task !== controller ||
              queue[0] !== row ||
              !Number.isFinite(loaded) ||
              !Number.isFinite(total) ||
              total <= 0 ||
              loaded < 0 ||
              loaded > total
            ) {
              return;
            }
            row.progress = loaded / total;
            const meter = list.querySelector("progress");
            if (meter) {
              meter.value = row.progress;
            } else {
              render();
            }
          }
        };
        let result;
        try {
          result = row.detector
            ? await engine.ensureDetector(options)
            : await engine.ensureTranslator(row.source, row.target, options);
        } catch {
          result = { ok: false };
        }
        if (token !== revision) {
          return;
        }
        if (result.code === "USER_GESTURE_REQUIRED") {
          row.state = "gesture";
          break;
        }
        queue.shift();
        row.at = new Date();
        if (result.ok && !row.detector) {
          const actual = result.translator;
          row.resolved = [
            actual?.sourceLanguage || result.resolvedSource,
            actual?.targetLanguage || result.resolvedTarget
          ];
          const sourceMatch = local.canonicalLanguage(row.resolved[0]);
          const targetMatch = local.canonicalLanguage(row.resolved[1]);
          if (sourceMatch !== row.source || targetMatch !== row.target) {
            row.state = "version";
            version = null;
            break;
          }
        }
        row.state = result.ok ? "ready" : "failed";
        if (!result.ok) {
          break;
        }
      }
      controller = null;
      if (waitingNavigation) {
        await present(waitingNavigation);
        return;
      }
      scheduleExpiry();
      render();
      await verifyPacks(token);
    }
    async function receive() {
      const request = await chrome.runtime.sendMessage({ type }).catch(() => null);
      if (!request?.ok || !Array.isArray(request.pairs)) {
        return;
      }
      if (controller) {
        waitingNavigation = request;
        show();
        document.getElementById("localProvider").open = true;
        root.scrollIntoView({ block: "center" });
        return;
      }
      await present(request);
    }
    async function present(request) {
      waitingNavigation = undefined;
      show();
      document.getElementById("localProvider").open = true;
      for (const [src, dst] of request.pairs) {
        add(src, dst);
      }
      if (request.detector) {
        add(null, null);
      }
      if (request.pairs.length) {
        const [src, dst] = request.pairs[0];
        source.value = local.canonicalLanguage(src);
        destination.value = dst;
      }
      await check();
      root.scrollIntoView({ block: "center" });
    }
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (message?.type === type && sender.id === chrome.runtime.id && !sender.tab) {
        void receive();
      }
    });
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) {
        void check();
      }
    });
    window.addEventListener("focus", () => {
      if (rows.size && !controller && !queue.length && !root.closest("[hidden]")) {
        void check();
      }
    });
    render();
    void receive();
    return {
      render,
      setTarget(value) {
        target = value;
        destination.value = value;
      }
    };
  }
  YTT.LocalResources = Object.freeze({ create });
})();
