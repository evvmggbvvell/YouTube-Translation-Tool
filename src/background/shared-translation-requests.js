"use strict";

YTT.SharedTranslationRequests = (() => {
  function createCoordinator({ isTranslation }) {
    const activeRequests = new Map();

    // 订阅身份与共享批次分开：退出一个标签页请求不等于取消底层批次。
    function register(tabId, requestId, sessionId) {
      const key = tabId + ":" + String(requestId || "");
      if (activeRequests.has(key)) {
        return null;
      }
      const controller = new AbortController();
      const entry = { controller, sessionId };
      activeRequests.set(key, entry);
      return {
        signal: controller.signal,
        release() {
          if (activeRequests.get(key) === entry) {
            activeRequests.delete(key);
          }
        }
      };
    }

    function cancel(tabId, requestId, sessionId) {
      const entry = activeRequests.get(tabId + ":" + requestId);
      const matches = Boolean(entry && entry.sessionId === sessionId);
      if (matches) {
        entry.controller.abort();
      }
      return matches;
    }

    const inFlightTranslations = new Map();

    async function shareTranslations(
      items,
      epoch,
      request,
      signal,
      cached = new Map(),
      requireComplete = false,
      scope
    ) {
      const work = [];
      const subscriptions = [];
      const translations = new Map(cached);
      const batch = { controller: new AbortController(), subscribers: 0 };
      for (const [key, item] of items) {
        if (translations.has(item.id)) {
          continue;
        }
        // 全量代次隔离旧任务；descriptor 的独立代次由字幕业务键携带。
        const flightKey = JSON.stringify([epoch, key, scope]);
        let flight = inFlightTranslations.get(flightKey);
        if (!flight || flight.batch.controller.signal.aborted) {
          let finish;
          const result = new Promise((resolve) => {
            finish = resolve;
          });
          flight = { result, finish, batch };
          inFlightTranslations.set(flightKey, flight);
          work.push({ item, flightKey, flight });
        }
        flight.batch.subscribers++;
        subscriptions.push({ id: item.id, flight });
      }

      if (work.length) {
        Promise.resolve()
          .then(() =>
            request(
              work.map(({ item }) => item),
              batch.controller.signal
            )
          )
          .catch(() => ({ ok: false, code: YTT.Messages.TRANSLATION_REQUEST_FAILED }))
          .then((response) => {
            const byId = new Map(
              response.data?.translations?.map(({ id, translatedText }) => [id, translatedText])
            );
            for (const { item, flightKey, flight } of work) {
              if (inFlightTranslations.get(flightKey) === flight) {
                inFlightTranslations.delete(flightKey);
              }
              flight.finish({ response, text: byId.get(item.id) });
            }
          });
      }

      const aborted = { ok: false, code: YTT.Messages.TRANSLATION_REQUEST_ABORTED, aborted: true };
      let cancel;
      const cancelled = new Promise((resolve) => {
        cancel = () => resolve(null);
      });
      if (signal?.aborted) {
        cancel();
      } else {
        signal?.addEventListener("abort", cancel, { once: true });
      }
      try {
        const results = await Promise.race([
          Promise.all(subscriptions.map(({ flight }) => flight.result)),
          cancelled
        ]);
        if (!results || signal?.aborted) {
          return aborted;
        }
        let failure;
        const finishReason = results[0]?.response.finishReason;
        results.forEach(({ response, text }, index) => {
          if (isTranslation(text)) {
            translations.set(subscriptions[index].id, text);
          } else if (!response.ok) {
            failure ??= response;
          }
        });
        if (failure && (requireComplete || !translations.size)) {
          return failure;
        }
        return {
          ok: true,
          data: {
            translations: items.flatMap(([, { id }]) =>
              translations.has(id) ? [{ id, translatedText: translations.get(id) }] : []
            )
          },
          ...(finishReason ? { finishReason } : {})
        };
      } finally {
        signal?.removeEventListener("abort", cancel);
        for (const { flight } of subscriptions) {
          if (--flight.batch.subscribers === 0) {
            flight.batch.controller.abort();
          }
        }
      }
    }

    // 只读计数供并发诊断；不暴露可修改的在途表或批次控制器。
    function pending() {
      const batches = new Set([...inFlightTranslations.values()].map(({ batch }) => batch));
      return {
        flights: inFlightTranslations.size,
        subscribers: [...batches].reduce((sum, batch) => sum + batch.subscribers, 0),
        active: activeRequests.size
      };
    }

    return Object.freeze({ shareTranslations, register, cancel, pending });
  }

  return Object.freeze({ createCoordinator });
})();
