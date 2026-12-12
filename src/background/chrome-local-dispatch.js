(function () {
  "use strict";

  const codes = YTT.Messages;
  const protocol = YTT.LocalTranslationProtocol;

  function createDispatcher() {
    const running = new Set();
    const queued = [];
    const limit = 4;
    const queueLimit = 16;

    function cancel(job, code, advance = true) {
      if (running.delete(job)) {
        void chrome.tabs
          .sendMessage(
            job.tabId,
            { type: codes.CANCEL_CHROME_LOCAL_TRANSLATION, taskId: job.id },
            { documentId: job.documentId }
          )
          .catch(() => {});
      }
      const index = queued.indexOf(job);
      if (index >= 0) {
        queued.splice(index, 1);
      }
      settle(job, { ok: false, code });
      if (advance) {
        pump();
      }
    }

    function settle(job, result) {
      clearTimeout(job.timer);
      job.signal?.removeEventListener("abort", job.abort);
      job.resolve(result);
    }

    function pump() {
      while (running.size < limit) {
        const index = queued.findIndex(
          (job) => ![...running].some((active) => active.documentId === job.documentId)
        );
        if (index < 0) {
          return;
        }
        const [job] = queued.splice(index, 1);
        running.add(job);
        void dispatch(job);
      }
    }

    async function dispatch(job) {
      let result = { ok: false, code: codes.TRANSLATION_REQUEST_ABORTED };
      try {
        job.onDispatch?.(YTT.Constants.CHROME_LOCAL_MODEL_ID);
        const response = await chrome.tabs.sendMessage(
          job.tabId,
          {
            type: codes.RUN_CHROME_LOCAL_TRANSLATION,
            taskId: job.id,
            scope: ["draft", "chat-draft", "comment"].includes(job.kind) ? job.kind : "page",
            route: job.route,
            deadline: job.deadline,
            sourceLanguage: job.sourceLanguage,
            targetLanguage: job.targetLanguage,
            allowDownload: job.allowDownload,
            items: job.items
          },
          { documentId: job.documentId }
        );
        const tab = await chrome.tabs.get(job.tabId);
        if (
          new URL(tab.url).origin === "https://www.youtube.com" &&
          protocol.route(tab.url) === job.tabRoute &&
          response?.taskId === job.id
        ) {
          if (
            response.ok === true &&
            response.route === job.route &&
            Array.isArray(response.results) &&
            response.results.length === job.items.length &&
            response.results.every((item, i) => protocol.validResult(item, job.items[i]))
          ) {
            result = { ok: true, results: response.results };
          } else if (response.code === codes.LOCAL_TRANSLATION_BUSY) {
            result = { ok: false, code: response.code };
          } else if (response.code !== codes.TRANSLATION_REQUEST_ABORTED) {
            result = { ok: false, code: codes.TRANSLATION_INCOMPLETE };
          }
        }
      } catch {
        // A closed or replaced document cannot return a usable result.
      } finally {
        if (running.delete(job)) {
          settle(job, result);
          pump();
        }
      }
    }

    function run(
      sender,
      { items, signal, sourceLanguage, targetLanguage, allowDownload, onDispatch, kind }
    ) {
      if (
        signal?.aborted ||
        !Number.isInteger(sender?.tab?.id) ||
        typeof sender.documentId !== "string" ||
        !sender.documentId ||
        !protocol.validItems(items)
      ) {
        return Promise.resolve({ ok: false, code: codes.TRANSLATION_REQUEST_ABORTED });
      }
      if (queued.length >= queueLimit) {
        return Promise.resolve({ ok: false, code: codes.LOCAL_TRANSLATION_BUSY });
      }
      const tabRoute = protocol.route(sender.tab.url);
      const route = sender.frameId === 0 ? tabRoute : protocol.route(sender.url);
      return new Promise((resolve) => {
        const id = crypto.randomUUID();
        const job = {
          id,
          tabId: sender.tab.id,
          documentId: sender.documentId,
          route,
          tabRoute,
          items,
          kind,
          targetLanguage,
          sourceLanguage,
          allowDownload,
          onDispatch,
          signal,
          resolve,
          deadline: Date.now() + protocol.TASK_MS
        };
        job.abort = () => cancel(job, codes.TRANSLATION_REQUEST_ABORTED);
        job.timer = setTimeout(() => cancel(job, codes.TRANSLATION_TIMEOUT), protocol.TASK_MS);
        signal?.addEventListener("abort", job.abort, { once: true });
        queued.push(job);
        pump();
      });
    }

    function cancelMatching(predicate) {
      for (const job of [...running, ...queued]) {
        if (predicate(job)) {
          cancel(job, codes.TRANSLATION_REQUEST_ABORTED, false);
        }
      }
      pump();
    }

    return Object.freeze({ run, cancelMatching });
  }

  YTT.ChromeLocalDispatch = Object.freeze({ createDispatcher });
})();
