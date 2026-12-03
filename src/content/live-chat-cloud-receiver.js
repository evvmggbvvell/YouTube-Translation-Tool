(function () {
  "use strict";

  const codes = YTT.Messages;
  const { limits } = YTT.LiveChatCloudProtocol;

  function createReceiver({ pending, take, restore, run, drop, refresh, feedback, changed }) {
    let active = null;
    let timer;
    let blockedUntil = 0;
    let sizeLimit = limits.batchUnits;
    let itemLimit = limits.items;
    let admissionUntil = 0;

    function accepts() {
      return Date.now() >= blockedUntil;
    }

    function schedule(at) {
      clearTimeout(timer);
      timer = setTimeout(kick, Math.min(2147483647, Math.max(0, at - Date.now())));
    }

    function kick() {
      clearTimeout(timer);
      if (active) {
        return;
      }
      const now = Date.now();
      const eligible = pending();
      if (!eligible.length) {
        return;
      }
      const availableAt = Math.max(admissionUntil, blockedUntil);
      if (availableAt > now) {
        if (Number.isFinite(availableAt)) {
          schedule(Math.min(availableAt, ...eligible.map((task) => task.expiresAt)));
        }
        return;
      }
      const batch = [];
      let size = 0;
      for (const task of eligible) {
        if (batch.length === itemLimit || (batch.length && size + task.text.length > sizeLimit)) {
          break;
        }
        batch.push(task);
        size += task.text.length;
      }
      take(batch);
      const token = { cancel: null };
      active = token;
      void run(
        batch,
        batch.every((task) => task.manual),
        (cancel) => {
          token.cancel = cancel;
        }
      )
        .then((result) => {
          if (active !== token) {
            return;
          }
          if (result?.ok) {
            return;
          }
          if (!result || result.code === codes.LIVE_CHAT_CLOUD_SESSION_EXPIRED) {
            void refresh();
            return;
          }
          if (result.code === codes.TRANSLATION_REQUEST_ABORTED) {
            return;
          }
          const at = result.retryAt;
          if (result.code === codes.TRANSLATION_OUTPUT_TRUNCATED) {
            sizeLimit = Math.max(limits.itemUnits, Math.min(sizeLimit, Math.floor(size / 2)));
            itemLimit = Math.max(1, Math.min(itemLimit, Math.floor(batch.length / 2)));
          }
          if (result.code === codes.LIVE_CHAT_CLOUD_BUSY) {
            admissionUntil = Math.max(Date.now() + 300, Math.min(at || Infinity, Date.now() + 800));
            restore(batch);
            return;
          }
          if (Number.isFinite(at) && at > Date.now()) {
            blockedUntil = at;
            if (result.retryable) {
              const live = batch.filter((task) => task.retryCount === 0 && task.expiresAt > at);
              for (const task of live) {
                task.retryCount++;
              }
              restore(live);
            }
          } else if ([codes.EMPTY_API_KEY, codes.INVALID_API_KEY].includes(result.code)) {
            blockedUntil = Infinity;
            drop("all");
          }
          feedback(result);
        })
        .catch(() => {
          if (active === token) {
            feedback({ code: codes.NETWORK_ERROR });
          }
        })
        .finally(() => {
          if (active !== token) {
            return;
          }
          active = null;
          changed();
          kick();
        });
    }

    function reset() {
      clearTimeout(timer);
      active?.cancel?.();
      active = null;
      blockedUntil = 0;
      sizeLimit = limits.batchUnits;
      itemLimit = limits.items;
      admissionUntil = 0;
    }

    return Object.freeze({
      kick,
      reset,
      accepts,
      blockedUntil: () => blockedUntil
    });
  }

  YTT.LiveChatCloudReceiver = Object.freeze({ createReceiver });
})();
