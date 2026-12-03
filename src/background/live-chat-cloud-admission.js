(function () {
  "use strict";

  const codes = YTT.Messages;
  const minute = 60000;
  const sessionKey = "liveChatCloudAdmissionV1";
  const totalKey = "liveChatCloudUsageV1";

  function createAdmission({ now = Date.now } = {}) {
    let queue = Promise.resolve();
    const credentialRevisions = { deepseek: 0, gemini: 0 };
    let migrated = false;

    function normalizeProvider(provider) {
      return provider === "gemini" ? "gemini" : "deepseek";
    }

    function serialize(operation) {
      const work = queue.then(operation);
      queue = work.catch(() => {});
      return work;
    }

    function sanitizePause(pause) {
      return pause?.code && pause.code !== "LIVE_CHAT_BUDGET_LIMIT"
        ? { code: pause.code, until: pause.until }
        : null;
    }

    async function session(at) {
      const saved = (await chrome.storage.session.get(sessionKey))[sessionKey];
      const leases = (saved?.leases ?? saved?.requests ?? [])
        .filter((entry) => entry.lease > at)
        .map(({ id, tab, room, lease }) => ({ id, tab, room, lease }));
      // 历史单服务商退避状态仅迁移至 deepseek，不污染 gemini，同时保留有效租约。
      const pauses = {
        deepseek: sanitizePause(saved?.pauses?.deepseek ?? saved?.pause),
        gemini: sanitizePause(saved?.pauses?.gemini)
      };
      const failures = {
        deepseek: saved?.failuresByProvider?.deepseek ?? (typeof saved?.failures === "number" ? saved.failures : 0),
        gemini: saved?.failuresByProvider?.gemini ?? 0
      };
      const state = { leases, pause: pauses.deepseek, pauses, failuresByProvider: failures };
      if (!migrated) {
        await chrome.storage.local.remove(totalKey);
        if (saved?.requests || saved?.pause?.autoOnly || saved?.pause || typeof saved?.failures === "number") {
          await chrome.storage.session.set({ [sessionKey]: state });
        }
        migrated = true;
      }
      return state;
    }

    const denied = (code, retryAt) => ({ code, ...(retryAt ? { retryAt } : {}) });

    function reserve(job) {
      const provider = normalizeProvider(job.provider);
      return serialize(async () => {
        const at = now();
        const state = await session(at);
        const pause = state.pauses[provider];
        if (pause && (!pause.until || at < pause.until)) {
          return denied(pause.code, pause.until);
        }
        if (state.leases.some((entry) => entry.id === job.requestId) || !job.current()) {
          return denied(codes.TRANSLATION_REQUEST_ABORTED);
        }
        const blocked = state.leases.filter(
          (entry) => entry.tab === job.tabId || entry.room === job.videoId
        );
        if (state.leases.length >= 2 || blocked.length) {
          const relevant = state.leases.length >= 2 ? state.leases : blocked;
          return denied(
            codes.LIVE_CHAT_CLOUD_BUSY,
            Math.min(...relevant.map((entry) => entry.lease))
          );
        }
        state.leases.push({
          id: job.requestId,
          tab: job.tabId,
          room: job.videoId,
          lease: Math.min(job.deadline, at + YTT.LiveChatCloudProtocol.limits.requestMs)
        });
        await chrome.storage.session.set({ [sessionKey]: state });
        return {};
      }).catch(() => denied(codes.LIVE_CHAT_CLOUD_STORAGE));
    }

    function finish(job, result) {
      const provider = normalizeProvider(job.provider);
      return serialize(async () => {
        const at = now();
        const state = await session(at);
        state.leases = state.leases.filter((entry) => entry.id !== job.requestId);
        let pause;
        if (result.code === codes.EMPTY_API_KEY || [401, 403].includes(result.status)) {
          if (
            job.credentialRevision === undefined ||
            job.credentialRevision === credentialRevisions[provider]
          ) {
            pause = denied(result.code || codes.INVALID_API_KEY);
          }
        } else if (result.status === 402) {
          pause = denied(codes.LIVE_CHAT_CLOUD_BALANCE, at + minute);
        } else if (result.status === 429) {
          pause = denied(
            codes.LIVE_CHAT_CLOUD_BACKOFF,
            at + Math.max(30000, result.retryAfterMs || 0)
          );
        } else if (
          result.status >= 500 ||
          [codes.NETWORK_ERROR, codes.TRANSLATION_TIMEOUT].includes(result.code)
        ) {
          state.failuresByProvider[provider] = Math.min(
            (state.failuresByProvider[provider] || 0) + 1,
            5
          );
          pause = denied(
            codes.LIVE_CHAT_CLOUD_BACKOFF,
            at + Math.min(30000, 1000 * 2 ** state.failuresByProvider[provider])
          );
        } else if (result.ok) {
          state.failuresByProvider[provider] = 0;
        }
        const currentPause = state.pauses[provider];
        if (
          pause &&
          (!currentPause ||
            !pause.retryAt ||
            (currentPause.until && pause.retryAt >= currentPause.until))
        ) {
          state.pauses[provider] = { code: pause.code, until: pause.retryAt ?? 0 };
        }
        state.pause = state.pauses.deepseek;
        await chrome.storage.session.set({ [sessionKey]: state });
        return pause;
      });
    }

    function credentialsChanged(provider = "deepseek") {
      const target = normalizeProvider(provider);
      credentialRevisions[target]++;
      return serialize(async () => {
        const state = await session(now());
        if ([codes.EMPTY_API_KEY, codes.INVALID_API_KEY].includes(state.pauses[target]?.code)) {
          state.pauses[target] = null;
          state.pause = state.pauses.deepseek;
          await chrome.storage.session.set({ [sessionKey]: state });
        }
      });
    }

    return Object.freeze({
      reserve,
      finish,
      credentialsChanged,
      credentialRevision: (provider = "deepseek") => credentialRevisions[normalizeProvider(provider)]
    });
  }

  YTT.LiveChatCloudAdmission = Object.freeze({ createAdmission });
})();
