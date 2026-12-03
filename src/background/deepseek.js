"use strict";

const credentialField = "apiKey";
const migrationField = "ystCredentialMigrated";
const accessLevel = { accessLevel: "TRUSTED_CONTEXTS" };
let storageReady;
let credentialQueue = Promise.resolve();
const deepSeekRequests = new Map();
const deepSeekBudgetKey = "ystDeepSeekBudget";

function trustedStorage() {
  if (!storageReady) {
    storageReady = Promise.all([
      chrome.storage.local.setAccessLevel(accessLevel),
      chrome.storage.sync?.setAccessLevel(accessLevel),
      chrome.storage.session.setAccessLevel?.(accessLevel)
    ])
      .then(migrateSyncedCredential)
      .catch((error) => {
        storageReady = null;
        throw error;
      });
  }
  return storageReady;
}

async function migrateSyncedCredential() {
  const sync = chrome.storage.sync;
  const legacy = await sync?.get(credentialField);
  if (!legacy || !Object.hasOwn(legacy, credentialField)) {
    return;
  }
  // 旧版 local 使用同一个字段，收紧访问后继续使用其值。
  const local = await chrome.storage.local.get([credentialField, migrationField]);
  const key = normalizeApiKey(legacy[credentialField]);
  if (key && !local[migrationField] && !normalizeApiKey(local[credentialField])) {
    await chrome.storage.local.set({ [credentialField]: key, [migrationField]: true });
  }
  await sync.remove(credentialField);
}

function withCredentials(operation) {
  const task = credentialQueue.then(() => trustedStorage()).then(operation);
  credentialQueue = task.catch(() => {});
  return task;
}

function normalizeApiKey(value) {
  return typeof value === "string" &&
    value.length <= 256 &&
    /^[A-Za-z0-9_.~-]{8,256}$/.test(value.trim())
    ? value.trim()
    : "";
}

async function storedApiKey() {
  const stored = await chrome.storage.local.get(credentialField);
  return normalizeApiKey(stored[credentialField]);
}

function apiKeyStatus() {
  return withCredentials(async () => ({ ok: true, configured: Boolean(await storedApiKey()) }));
}

function updateApiKey(key) {
  return withCredentials(async () => {
    // 清理可能从旧同步客户端重新出现的值，避免删除后被重新迁移。
    await chrome.storage.sync?.remove(credentialField);
    if (key) {
      await chrome.storage.local.set({ [credentialField]: key, [migrationField]: true });
    } else {
      await chrome.storage.local.set({ [migrationField]: true });
      await chrome.storage.local.remove(credentialField);
    }
    for (const controller of deepSeekRequests.keys()) {
      controller.abort();
    }
    return { ok: true, configured: Boolean(key) };
  });
}

async function takeDeepSeekBudget(tabId, admission) {
  const now = Date.now();
  const stored = (await chrome.storage.session.get(deepSeekBudgetKey))[deepSeekBudgetKey];
  const global = stored?.global;
  const tabs = stored?.tabs || {};
  const tab = tabs[tabId];
  const refill = (bucket, capacity, interval) =>
    Math.min(
      capacity,
      (bucket?.tokens ?? capacity) + Math.max(0, now - (bucket?.at ?? now)) / interval
    );
  // 容许一次批量翻译 100 条评论及其并行字幕，持续速率和多标签页总量另行限制。
  const globalTokens = refill(global, 180, 333);
  const tabTokens = refill(tab, 120, 500);
  const activeInTab = [...deepSeekRequests.values()].filter((id) => id === tabId).length;
  if (globalTokens < 1 || tabTokens < 1 || deepSeekRequests.size >= 12 || activeInTab >= 6) {
    return false;
  }
  if (admission) {
    const rejected = await admission.reserve();
    if (rejected?.code) {
      return rejected;
    }
  }
  for (const [id, bucket] of Object.entries(tabs)) {
    if (now - bucket.at > 120000) {
      delete tabs[id];
    }
  }
  tabs[tabId] = { tokens: tabTokens - 1, at: now };
  await chrome.storage.session.set({
    [deepSeekBudgetKey]: { global: { tokens: globalTokens - 1, at: now }, tabs }
  });
  return true;
}

function isDeepSeekContentFilterError(payload) {
  const err = payload?.error && typeof payload.error === "object" ? payload.error : payload;
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = typeof err.code === "string" ? err.code.trim().toLowerCase() : "";
  const type = typeof err.type === "string" ? err.type.trim().toLowerCase() : "";
  const message = typeof err.message === "string" ? err.message : "";
  if (
    code === "content_filter" ||
    code === "content_policy_violation" ||
    code === "data_inspection_failed" ||
    type === "content_filter" ||
    type === "data_inspection_failed"
  ) {
    return true;
  }
  return /content\s+exists\s+risk|content[\s_-]?filter|content[\s_-]?moderation|content[\s_-]?policy/i.test(
    message
  );
}

async function readSafeErrorPayload(response, key) {
  if (response.status !== 400 || typeof response.text !== "function") {
    await response.body?.cancel();
    return null;
  }
  try {
    const raw = await response.text();
    if (!raw || raw.includes(key)) {
      return null;
    }
    const bounded = raw.length > 4096 ? raw.slice(0, 4096) : raw;
    const parsed = JSON.parse(bounded);
    if (JSON.stringify(parsed)?.includes(key)) {
      return null;
    }
    return parsed;
  } catch (error) {
    return null;
  }
}

async function fetchDeepSeek(operation, { body, signal, tabId, admission, onDispatch }) {
  const codes = YTT.Messages;
  const url = {
    models: "https://api.deepseek.com/models",
    chat: "https://api.deepseek.com/chat/completions"
  }[operation];
  const started = await withCredentials(async () => {
    const key = await storedApiKey();
    if (!key) {
      return { code: codes.EMPTY_API_KEY };
    }
    if (body?.includes(key)) {
      return { code: codes.TRANSLATION_REQUEST_FAILED };
    }
    if (!url || signal.aborted) {
      return { code: codes.TRANSLATION_REQUEST_ABORTED };
    }
    const cloudSlot = globalThis.YTT?.TranslationEngines?.acquireCloudSlot?.(tabId);
    if (cloudSlot === false) {
      return { code: codes.RATE_LIMITED };
    }
    let accepted;
    try {
      accepted = await takeDeepSeekBudget(tabId, admission);
    } catch (error) {
      globalThis.YTT?.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
      throw error;
    }
    if (accepted !== true) {
      globalThis.YTT?.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
      return accepted || { code: codes.RATE_LIMITED };
    }
    if (signal.aborted || (admission && !(await admission.current())) || signal.aborted) {
      globalThis.YTT?.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
      return { code: codes.TRANSLATION_REQUEST_ABORTED };
    }
    const controller = new AbortController();
    const requestSignal = AbortSignal.any([signal, controller.signal]);
    deepSeekRequests.set(controller, tabId);
    const result = (async () => {
      try {
        onDispatch?.(YTT.Constants.DEEPSEEK_MODEL_ID);
        const response = await fetch(url, {
          method: operation === "models" ? "GET" : "POST",
          headers: {
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            Authorization: "Bearer " + key
          },
          body,
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: requestSignal
        });
        if (response.ok) {
          let payload;
          try {
            payload = await response.json();
          } catch (error) {
            if (requestSignal.aborted) {
              throw error;
            }
          }
          if (requestSignal.aborted) {
            return {
              code: controller.signal.aborted
                ? codes.TRANSLATION_REQUEST_ABORTED
                : codes.TRANSLATION_TIMEOUT
            };
          }
          // 服务响应只用于提取译文或模型状态，丢弃回显当前凭据的响应。
          const content = payload?.choices?.[0]?.message?.content;
          let translated;
          if (typeof content === "string") {
            try {
              translated = JSON.parse(content);
            } catch (error) {
              // 由字幕、评论或标题流程按各自的格式错误处理。
            }
          }
          if (
            JSON.stringify(payload)?.includes(key) ||
            JSON.stringify(translated)?.normalize("NFC").includes(key)
          ) {
            return { code: codes.TRANSLATION_JSON_INVALID };
          }
          return { ok: true, status: response.status, payload };
        }
        const errorPayload = await readSafeErrorPayload(response, key);
        const contentFiltered =
          response.status === 400 && isDeepSeekContentFilterError(errorPayload);
        let retryAfterMs;
        if (admission && response.status === 429) {
          const header = response.headers?.get("Retry-After");
          const wait = /^\d{1,10}$/.test(header || "")
            ? Number(header) * 1000
            : Date.parse(header) - Date.now();
          if (Number.isFinite(wait) && wait > 0) {
            retryAfterMs = wait;
          }
        }
        return {
          ok: false,
          status: response.status,
          ...(contentFiltered ? { contentFiltered: true } : {}),
          ...(retryAfterMs ? { retryAfterMs } : {})
        };
      } catch (error) {
        return {
          code: controller.signal.aborted
            ? codes.TRANSLATION_REQUEST_ABORTED
            : signal.aborted
              ? codes.TRANSLATION_TIMEOUT
              : codes.NETWORK_ERROR
        };
      } finally {
        deepSeekRequests.delete(controller);
        globalThis.YTT?.TranslationEngines?.releaseCloudSlot?.(cloudSlot);
      }
    })();
    // 把发起请求和修改密钥串行化，请求进行期间仍可删除或替换密钥。
    return { result };
  });
  return started.result || started;
}

trustedStorage().catch(() => {});
chrome.runtime.onInstalled.addListener(() => trustedStorage().catch(() => {}));
chrome.runtime.onStartup.addListener(() => trustedStorage().catch(() => {}));
chrome.storage.onChanged?.addListener((changes, area) => {
  if (area === "sync" && changes[credentialField]?.newValue !== undefined) {
    withCredentials(migrateSyncedCredential).catch(() => {});
  }
});
