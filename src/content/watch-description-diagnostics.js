(function () {
  "use strict";

  const namespace = "YST_PAGE_BRIDGE";
  const probe = "GET_WATCH_DESCRIPTION_DIAGNOSTICS";
  const probeResult = "WATCH_DESCRIPTION_DIAGNOSTICS_RESULT";
  const limit = 450;
  const workerFields = new Set([
    "requestId",
    "scope",
    "lookup",
    "cacheKind",
    "cacheIdentity",
    "cacheStatus",
    "sourceIdentityChars",
    "inputChars",
    "outputChars",
    "parts",
    "batch",
    "batches",
    "completedParts",
    "completedBatches",
    "attempts",
    "retries",
    "split",
    "validation",
    "status",
    "code",
    "httpStatus",
    "finishReason",
    "model",
    "engineModel",
    "targetLanguage",
    "dispatched",
    "time",
    "shared",
    "writeStatus"
  ]);
  const workerStages = new Set([
    "request",
    "cache-read",
    "cache-write",
    "work-start",
    "work-end",
    "batch-start",
    "engine-dispatch",
    "batch-end",
    "request-end"
  ]);
  const messageCodes = new Set(Object.values(YTT.Messages));
  const diagnosticErrors = {
    EMPTY_API_KEY: "服务商凭据未配置",
    TRANSLATION_REQUEST_ABORTED: "翻译请求已取消",
    TRANSLATION_TIMEOUT: "翻译请求超时",
    NETWORK_ERROR: "模型请求遇到网络错误",
    RATE_LIMITED: "模型请求受到限流",
    SERVICE_UNAVAILABLE: "模型服务暂不可用",
    CONTENT_FILTER: "模型服务报告内容过滤",
    TRANSLATION_JSON_INVALID: "模型响应的 JSON 校验失败",
    TRANSLATION_INCOMPLETE: "模型响应缺少有效的完整结果",
    TRANSLATION_OUTPUT_TRUNCATED: "模型响应被截断"
  };

  function fingerprint(value) {
    let result = 2166136261;
    for (let i = 0; i < value.length; i++) {
      result = Math.imul(result ^ value.charCodeAt(i), 16777619);
    }
    return (result >>> 0).toString(36);
  }

  function textInfo(text) {
    return { chars: text.length, fingerprint: fingerprint(text) };
  }

  function safePlayerSource(source, prefixLengths) {
    if (typeof source?.exists !== "boolean" || ![true, false, null].includes(source.videoMatches)) {
      return null;
    }
    const validChars = (value) => Number.isInteger(value) && value >= 0 && value <= 160000;
    const validHash = (value) => typeof value === "string" && /^[a-z0-9]{1,7}$/.test(value);
    const info = source.text;
    const comparison = source.compare;
    return {
      exists: source.exists,
      videoMatches: source.videoMatches,
      visible: null,
      role: source.videoMatches === true && info?.chars > 0 ? "player-full-candidate" : "unknown",
      text:
        validChars(info?.chars) && validHash(info?.fingerprint)
          ? { chars: info.chars, fingerprint: info.fingerprint }
          : null,
      compare:
        validChars(comparison?.chars) && validHash(comparison?.fingerprint)
          ? { chars: comparison.chars, fingerprint: comparison.fingerprint }
          : null,
      prefixes: Object.fromEntries(
        prefixLengths.flatMap((length) =>
          validHash(source.prefixes?.[length]) ? [[length, source.prefixes[length]]] : []
        )
      )
    };
  }

  function safeWorkerEvent(message) {
    if (
      !workerStages.has(message.stage) ||
      typeof message.details !== "object" ||
      !message.details
    ) {
      return null;
    }
    const details = {};
    for (const [name, value] of Object.entries(message.details)) {
      if (!workerFields.has(name)) {
        continue;
      }
      if (typeof value === "boolean" || value === null || Number.isFinite(value)) {
        details[name] = value;
      } else if (
        typeof value === "string" &&
        /^[a-z0-9_-]{1,80}$/i.test(value) &&
        (name !== "code" || messageCodes.has(value))
      ) {
        details[name] = value;
      }
    }
    if (details.code) {
      details.errorMessage =
        diagnosticErrors[details.code] ||
        YTT.Utils.localTranslationError(details.code) ||
        "翻译请求未取得可用结果";
    }
    return details;
  }

  function classifySource(source, player) {
    if (
      !source.text?.chars ||
      !source.compare ||
      !player?.compare?.chars ||
      source.videoMatches !== true
    ) {
      return source;
    }
    const { chars, fingerprint } = source.compare;
    const playerText = player.compare;
    const full = chars === playerText.chars && fingerprint === playerText.fingerprint;
    const prefix = source.prefix;
    const truncated =
      prefix.chars > 0 &&
      prefix.chars < playerText.chars &&
      player.prefixes[prefix.chars] === prefix.fingerprint;
    return {
      ...source,
      completeness: full ? "full" : truncated ? "truncated-prefix" : "unknown",
      completenessEvidence: full
        ? "player-fingerprint-match"
        : truncated
          ? "player-prefix-match"
          : null
    };
  }

  function fraction(numerator, denominator) {
    return denominator > 0 && Number.isFinite(numerator) ? numerator / denominator : null;
  }

  function scopeSummary(scope) {
    return {
      ...scope,
      translationStatus: scope.lastTranslation?.status ?? "not-issued",
      lookupStatus: scope.lastLookup?.status ?? "not-issued"
    };
  }

  function create({ route, locate, capture }) {
    let session;

    function active(videoId) {
      return Boolean(session && !session.endedAt && (videoId ?? route()) === session.videoId);
    }

    function record(layer, stage, details = {}, merge = false) {
      if (!session || session.endedAt) {
        return;
      }
      const t = Date.now();
      const key = merge ? layer + "/" + stage : null;
      const signature = merge ? JSON.stringify(details) : null;
      const previous = key && session.repeated.get(key);
      if (previous && previous.signature === signature && t - previous.entry.lastAt <= 500) {
        previous.entry.repeat++;
        previous.entry.lastAt = t;
        return;
      }
      const entry = { sequence: ++session.sequence, time: t, layer, stage, details };
      if (key) {
        Object.assign(entry, { repeat: 1, lastAt: t });
        session.repeated.set(key, { signature, entry });
      }
      if (session.events.length === limit) {
        const removed = session.events.shift();
        const oldKey = removed.layer + "/" + removed.stage;
        if (session.repeated.get(oldKey)?.entry === removed) {
          session.repeated.delete(oldKey);
        }
        session.dropped++;
      }
      session.events.push(entry);
    }

    function nodeId(node) {
      if (!node || !session) {
        return null;
      }
      if (!session.nodes.has(node)) {
        session.nodes.set(node, ++session.nodeSequence);
      }
      return session.nodes.get(node);
    }

    function sample(reason) {
      if (!active()) {
        return;
      }
      const snapshot = capture();
      record("dom", "snapshot", { reason, ...snapshot }, reason === "frame");
      return snapshot;
    }

    function schedule() {
      if (!active() || session.frame) {
        return;
      }
      session.frame = requestAnimationFrame(() => {
        session.frame = 0;
        sample("frame");
      });
    }

    function changed(records, expander, textChange) {
      if (!active() || !expander) {
        return;
      }
      const affected = records.filter(({ target }) => {
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        return (
          element &&
          !element.closest(".ytt-description-actions") &&
          (expander.contains(element) || element.contains(expander))
        );
      });
      if (!affected.length && expander.isConnected) {
        return;
      }
      let observedNonYttTextWrites = 0;
      let changedBackToOriginal = 0;
      let nodeChanges = 0;
      let attributes = 0;
      for (const { target, type } of affected) {
        if (type === "characterData") {
          const expected = session.writes.get(target);
          if (expected === undefined || expected !== fingerprint(target.data)) {
            observedNonYttTextWrites++;
            if (textChange(target)) {
              changedBackToOriginal++;
            }
          }
        } else if (type === "childList") {
          nodeChanges++;
        } else {
          attributes++;
        }
      }
      if (observedNonYttTextWrites || nodeChanges || attributes || !expander.isConnected) {
        record(
          "dom",
          "observed-mutation",
          {
            expander: nodeId(expander),
            observedNonYttTextWrites,
            changedBackToOriginal,
            nodeChanges,
            attributes,
            expanderConnected: expander.isConnected
          },
          true
        );
        schedule();
      }
    }

    function write(node, text, kind) {
      if (active()) {
        session.writes.set(node, fingerprint(text));
        session.domWrites[kind]++;
      }
    }

    function expanded(isExpanded) {
      if (active()) {
        if (isExpanded) {
          session.firstExpandedAt ??= Date.now();
        }
        record("dom", "expansion", { expanded: isExpanded });
      }
    }

    function nextId() {
      return active() ? crypto.randomUUID() : undefined;
    }

    function request(videoId, operationId, data) {
      if (!active(videoId)) {
        return;
      }
      if (session.inFlight.size < limit) {
        session.inFlight.add(operationId);
      } else {
        session.untrackedRequests++;
      }
      const scope = session.requests[data.scope];
      if (!data.lookup) {
        scope.translations++;
        scope.lastTranslation = { operationId, status: "pending" };
        if (data.scope === "full") {
          session.firstFullRequest ??= {
            time: Date.now(),
            expanded: data.expanded,
            origin: data.origin
          };
        }
      } else {
        scope.lookups++;
        scope.lastLookup = { operationId, status: "pending" };
      }
      record("content", "request", { operationId, ...data });
      return { sessionId: session.id, operationId };
    }

    function requestEnd(trace, data) {
      if (trace?.sessionId !== session?.id || !trace || session.endedAt) {
        return;
      }
      session.inFlight.delete(trace.operationId);
      const scope = session.requests[data.scope];
      const slot = data.lookup ? "lastLookup" : "lastTranslation";
      if (scope[slot]?.operationId === trace.operationId) {
        scope[slot] = { operationId: trace.operationId, status: data.status };
      }
      if (!messageCodes.has(data.code)) {
        data.code = null;
      }
      record("content", "request-end", { operationId: trace.operationId, ...data });
    }

    function finish(reason) {
      if (!session || session.endedAt) {
        return;
      }
      record("session", "end", { reason });
      session.endedAt = Date.now();
      session.reason = reason;
      session.listeners.abort();
      cancelAnimationFrame(session.frame);
      clearTimeout(session.hoverTimer);
      clearTimeout(session.probeTimer);
      session.finishProbe?.();
    }

    function playerProbe(current, initial) {
      const prefixLengths = [
        ...new Set(
          initial.sources
            .flatMap(({ compare, prefix }) => [compare?.chars, prefix?.chars])
            .filter((length) => length > 0 && length <= 160000)
        )
      ];
      current.probe = new Promise((resolve) => {
        current.finishProbe = resolve;
      });
      const unlisten = new AbortController();
      current.listeners.signal.addEventListener("abort", () => unlisten.abort(), { once: true });
      window.addEventListener(
        "message",
        (event) => {
          const data = event.data;
          if (
            event.source !== window ||
            event.origin !== location.origin ||
            !active() ||
            current !== session ||
            data?.namespace !== namespace ||
            data.type !== probeResult ||
            data.requestId !== current.id ||
            data.videoId !== current.videoId
          ) {
            return;
          }
          const playerResponse = safePlayerSource(data.playerResponse, prefixLengths);
          const initialPlayerResponse = safePlayerSource(data.initialPlayerResponse, prefixLengths);
          if (!playerResponse || !initialPlayerResponse) {
            return;
          }
          current.player = { playerResponse, initialPlayerResponse };
          record("page-bridge", "player-source", current.player);
          clearTimeout(current.probeTimer);
          unlisten.abort();
          current.finishProbe();
        },
        { signal: unlisten.signal }
      );
      current.probeTimer = setTimeout(() => {
        unlisten.abort();
        record("page-bridge", "probe-unavailable");
        current.finishProbe();
      }, 1250);
      window.postMessage(
        {
          namespace,
          type: probe,
          requestId: current.id,
          videoId: current.videoId,
          prefixLengths
        },
        location.origin
      );
    }

    function start() {
      const videoId = route();
      if (!videoId || window.top !== window) {
        return { ok: false, reason: "watch-page-required" };
      }
      finish("restarted");
      const current = {
        id: crypto.randomUUID(),
        videoId,
        startedAt: Date.now(),
        sequence: 0,
        nodeSequence: 0,
        dropped: 0,
        untrackedRequests: 0,
        events: [],
        repeated: new Map(),
        nodes: new WeakMap(),
        writes: new WeakMap(),
        domWrites: { translate: 0, restore: 0 },
        firstExpandedAt: null,
        firstFullRequest: null,
        listeners: new AbortController(),
        inFlight: new Set(),
        accepted: new WeakMap(),
        requests: {
          full: { translations: 0, lookups: 0, lastTranslation: null, lastLookup: null },
          preview: { translations: 0, lookups: 0, lastTranslation: null, lastLookup: null }
        }
      };
      session = current;
      const options = { capture: true, signal: current.listeners.signal };
      const inside = (node) => node instanceof Node && locate(current.videoId)?.contains(node);
      document.addEventListener(
        "click",
        (event) => {
          const button = event.target?.closest?.(
            "#expand, #collapse, .ytt-description-collapse, .ytt-description-toggle"
          );
          if (
            active() &&
            button &&
            (inside(button) || button.closest(".ytt-description-actions"))
          ) {
            record("dom", "control-click", {
              control:
                button.id === "expand"
                  ? "expand"
                  : button.matches(".ytt-description-toggle")
                    ? "toggle"
                    : "collapse",
              trusted: event.isTrusted
            });
            schedule();
          }
        },
        options
      );
      document.addEventListener(
        "pointerover",
        (event) => {
          if (!active() || !inside(event.target) || inside(event.relatedTarget)) {
            return;
          }
          record("dom", "pointer-enter");
          schedule();
          current.hoverTimer = setTimeout(() => {
            record("dom", "pointer-dwell");
            schedule();
          }, 300);
        },
        options
      );
      document.addEventListener(
        "pointerout",
        (event) => {
          if (active() && inside(event.target) && !inside(event.relatedTarget)) {
            clearTimeout(current.hoverTimer);
            record("dom", "pointer-leave");
            schedule();
          }
        },
        options
      );
      chrome.runtime.onMessage.addListener(onWorkerMessage);
      current.listeners.signal.addEventListener(
        "abort",
        () => {
          chrome.runtime.onMessage.removeListener(onWorkerMessage);
        },
        { once: true }
      );
      const initial = sample("start");
      if (initial.expanded) {
        current.firstExpandedAt = current.startedAt;
      }
      playerProbe(current, initial);
      return { ok: true, sessionId: current.id, expanded: initial.expanded };
    }

    function onWorkerMessage(message, sender) {
      if (
        sender.id !== chrome.runtime.id ||
        sender.tab ||
        !session ||
        session.endedAt ||
        message?.type !== YTT.Messages.WATCH_DESCRIPTION_DIAGNOSTIC_EVENT ||
        message.sessionId !== session.id ||
        typeof message.operationId !== "string" ||
        !/^[a-f0-9-]{36}$/.test(message.operationId)
      ) {
        return;
      }
      const details = safeWorkerEvent(message);
      if (details) {
        record("worker", message.stage, { operationId: message.operationId, ...details });
      }
    }

    function makeReport(current) {
      const playerEntries = Object.entries(current.player || {}).filter(
        ([, source]) => source.videoMatches === true && source.text?.chars > 0
      );
      const [reference, player] = playerEntries[0] || [];
      const chars = player?.text.chars ?? null;
      const conflict =
        playerEntries.length > 1 &&
        playerEntries[0][1].compare?.fingerprint !== playerEntries[1][1].compare?.fingerprint;
      const dispatched = new Map();
      const reads = new Map();
      const lastCacheRead = new Map();
      for (const entry of current.events) {
        if (entry.layer === "content" && entry.stage === "request") {
          reads.set(entry.details.operationId, entry.details.read?.chars ?? null);
        }
        if (entry.layer === "worker" && entry.stage === "engine-dispatch") {
          const { operationId, batch, inputChars } = entry.details;
          if (!dispatched.has(operationId)) {
            dispatched.set(operationId, new Map());
          }
          dispatched.get(operationId).set(batch, inputChars);
        }
      }
      return {
        schemaVersion: 2,
        extensionVersion: chrome.runtime.getManifest().version,
        sessionId: current.id,
        timeUnit: "epoch-ms",
        characterUnit: "utf16-code-unit",
        startedAt: current.startedAt,
        endedAt: current.endedAt,
        endReason: current.reason,
        droppedEvents: current.dropped,
        requestsOmittedFromInFlightTracking: current.untrackedRequests,
        inFlightAtEnd: [...current.inFlight],
        requests: {
          full: scopeSummary(current.requests.full),
          preview: scopeSummary(current.requests.preview)
        },
        playerFullChars: chars,
        playerReference: reference ?? null,
        playerReferencesConflict: conflict,
        firstExpandedAt: current.firstExpandedAt,
        firstFullRequest: current.firstFullRequest,
        domWrites: current.domWrites,
        events: current.events.map((entry) => {
          const { details } = entry;
          if (entry.stage === "snapshot") {
            return {
              ...entry,
              details: {
                ...details,
                sources: details.sources.map((source) => classifySource(source, player))
              }
            };
          }
          if (entry.layer === "worker" && ["cache-read", "cache-write"].includes(entry.stage)) {
            const previous = lastCacheRead.get(details.scope);
            if (entry.stage === "cache-read") {
              lastCacheRead.set(details.scope, details.cacheIdentity);
            }
            return {
              ...entry,
              details: {
                ...details,
                originalChars: reads.get(details.operationId) ?? null,
                cacheKindMatchesScope:
                  details.cacheKind ===
                  (details.scope === "preview" ? "description-preview" : "description"),
                ...(entry.stage === "cache-read"
                  ? {
                      differsFromPreviousIdentity: previous
                        ? previous !== details.cacheIdentity
                        : null
                    }
                  : {})
              }
            };
          }
          if (entry.layer === "content" && entry.stage === "request") {
            const engineBatches = dispatched.get(details.operationId);
            const observedEngineInputChars = engineBatches
              ? [...engineBatches.values()].reduce((total, count) => total + count, 0)
              : null;
            return {
              ...entry,
              details: {
                ...details,
                submittedChars: details.lookup ? 0 : details.inputChars,
                observedEngineInputChars,
                coverage: {
                  readOverPlayer: fraction(details.read?.chars, chars),
                  submittedOverPlayer: details.lookup ? null : fraction(details.inputChars, chars),
                  submittedOverRead: details.lookup
                    ? null
                    : fraction(details.inputChars, details.read?.chars),
                  observedEngineOverPlayer: fraction(observedEngineInputChars, chars)
                }
              }
            };
          }
          return entry;
        })
      };
    }

    async function download() {
      if (!session) {
        return { ok: false, reason: "session-required" };
      }
      const current = session;
      await current.probe;
      if (current !== session) {
        return { ok: false, reason: "session-replaced" };
      }
      sample("export");
      finish("exported");
      const report = makeReport(current);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(report, null, 2)], {
          type: "application/json;charset=utf-8"
        })
      );
      const link = document.createElement("a");
      link.href = url;
      link.download =
        "ytt-watch-description-diagnostics-" +
        new Date(current.startedAt).toISOString().replace(/[:.]/g, "-") +
        ".json";
      link.style.display = "none";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return {
        ok: true,
        events: report.events.length,
        droppedEvents: report.droppedEvents,
        inFlight: report.inFlightAtEnd.length
      };
    }

    YTT.WatchDescriptionDiagnostics = Object.freeze({ start, download });
    return Object.freeze({
      active,
      record,
      textInfo,
      nodeId,
      changed,
      write,
      expanded,
      schedule,
      nextId,
      request,
      requestEnd,
      finish,
      currentSessionId: () => session?.id,
      accepted: (view, operationId) => {
        if (operationId) {
          session.accepted.set(view, operationId);
        }
        return session?.accepted.get(view) ?? null;
      },
      requestState: () => ({
        full: scopeSummary(session.requests.full),
        preview: scopeSummary(session.requests.preview)
      })
    });
  }

  YTT.createWatchDescriptionDiagnostics = create;
})();
