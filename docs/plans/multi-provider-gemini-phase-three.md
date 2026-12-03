# 计划：Gemini 直播接收与回放接入（阶段三）

- **状态**：阶段三已完成（等待真实 Gemini 专项验收）
- **创建日期**：2026-11-26
- **目标范围**：在阶段一（`5ed4dca`）和阶段二（`95f00ff`）基础上，将三个已确认的 Gemini 模型（`gemini-3.1-flash-lite`、`gemini-3.5-flash-lite`、`gemini-3.8-flash`）接入实时直播聊天与直播回放接收翻译（含内嵌与独立聊天室、自动扫描、滚动/回放、单条切换及房间切换），正式开放全局、发送前与直播接收三个配置层级的 Gemini 模型选择；**明确不做**其他新服务商、自定义模型/API 地址、自动故障回退、设置 UI 整体重构及多模态能力。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| `src/shared/constants.js` | 扩展 | 将 `MODEL_REGISTRY` 中三个 Gemini 模型的 `supportedScenarios` 更新为 `EXISTING_SCENARIOS`（正式包含 `LIVE_CHAT_RECEIVE`），使 `isGlobalEngineSelectable` 与 `liveChatReceiveModel` 统一生效 | 不持有凭据或请求状态 | 无（冻结常量） | `globalThis.YTT` |
| `src/background/translation-engines.js` | 扩展 | `dispatchCloud` 透传 `admission` 至 `YTT.Gemini.translate` | 不管理直播会话或准入租约 | 既有扩展级并发槽位 | `Constants`、`Messages`、`Gemini` |
| `src/background/live-chat-cloud-admission.js` | 扩展 | 保留共享直播并发租约（全局 2、单 tab 1、单房间 1）；将 `pause`、`failures` 与 `credentialRevision` 按 `provider`（`deepseek` / `gemini`）隔离，避免单一服务商 429/401/5xx 误阻断另一服务商 | 不持有模型提示词或房间开关 | `liveChatCloudAdmissionV1`、`credentialRevisions` | `Messages`、`LiveChatCloudProtocol`、`chrome.storage.session` |
| `src/background/live-chat-cloud-translation.js` | 扩展 | 支持全部已接入 `LIVE_CHAT_RECEIVE` 的云端引擎（DeepSeek 与三个 Gemini 模型），会话记录 `engine` 并在切换模型时重建会话；Gemini 路径经 `YTT.TranslationEngines.dispatchCloud` 发起请求，复用既有提示词与结构化输出校验 | 不直接操作 `geminiApiKey` 或 `fetch` | `sessions` | `Constants`、`Messages`、`LiveChatCloudProtocol`、`TranslationEngines`、`fetchDeepSeek` |
| `src/background/service-worker.js` | 扩展 | `storage.onChanged` 按服务商隔离处理 `apiKey` 与 `geminiApiKey` 变更：`geminiApiKey` 变更仅取消 Gemini 直播会话、刷新 Gemini 准入修订并按实际有效引擎广播；`apiKey` 变更仅取消 DeepSeek 直播会话并刷新 DeepSeek 准入修订 | 不在 Worker 内复制 Gemini 直播请求或房间状态 | 既有 Worker 状态 | 既有后台模块 + `gemini.js` |
| `src/content/live-chat-receiver-translation.js` | 扩展（最小改动） | `isCloud()` 依据 `getModelDefinition(engine)?.requiresCredential && isModelSupportedInScenario(engine, LIVE_CHAT_RECEIVE)` 判定，继续按 `engine` 与 `cacheTranslationModel(engine)` 隔离内存 LRU 缓存 | 不直接读取凭据或请求云端 API | 既有队列与 `recentTranslations` LRU | `Constants`、`LiveChatCloudProtocol` |
| `src/settings/settings.js` | 扩展 | 全局 `#modelId` 自动开放三个 Gemini 选项；`#liveChatReceiveModelId` 新增三个 Gemini 模型选项；`renderLiveChatEngine` 对所有云端模型显示云端隐私与费用提示 | 不重构设置页整体布局 | 设置页 DOM 状态 | `Constants`、`UILanguage` |

## 2. 数据流与边界变更

- **主数据流**：直播/回放接收前端（`live-chat-receiver-translation.js` + `live-chat-cloud-receiver.js`）→ 前台资格与房间校验 → `TRANSLATE_LIVE_CHAT_RECEIVE_BATCH` → Worker `chatRequest` → `live-chat-cloud-translation.js`（校验会话/房间/前台/文档证明 + `live-chat-cloud-admission.js` 租约与服务商退避）→ `YTT.TranslationEngines.dispatchCloud` → `YTT.Gemini.translate` → 严格 ID/长度/非空校验 → 内存 LRU 缓存与原文/译文切换。
- **新增/修改消息**：无新增消息类型或字段授权变更。
- **新增/修改存储与缓存键**：`liveChatCloudAdmissionV1` 会话存储扩展按 `provider` 隔离的 `pauses` 与 `failures`（兼容迁移旧 `pause`/`failures` 至 `deepseek`），`leases` 仍全局共享；聊天室内存 LRU 继续以 `[videoId, engine, cacheTranslationModel(engine), ...]` 隔离。
- **加载顺序影响**：无。
- **生命周期与取消责任**：前台失效、房间切换、iframe 重建、关闭开关或凭据变更仍按既有 `sessionId`/`generation`/`requestId` 与 `VERIFY_LIVE_CHAT_RECEIVE_CONTEXT` 取消或丢弃过期结果；租约在 `finally` 中释放。

## 3. 已定决策与否决方案（防止下一任 AI 推翻重来）

- **已定**：
  - 直播云端并发租约（全局 2、单 tab 1、单房间 1）与扩展级云端总并发上限（全局 12、单 tab 6）继续跨服务商共享，不因新增 Gemini 而倍增；仅凭据版本、退避与错误暂停按服务商隔离。
  - 保留现有默认值：全局 `deepseek-flash`、发送前 `deepseek-flash`、直播接收 `chrome-local-translator`。
- **否决**：
  - 不建立第二套 Gemini 直播接收器或修改现有批量/长度/字节/期限上限。
  - 不允许无 Key 时静默回退至其他服务商。

## 4. 分步执行清单

- [x] Step 1：更新 `src/shared/constants.js`、`src/background/translation-engines.js` 与 `src/content/live-chat-receiver-translation.js`，开放 `LIVE_CHAT_RECEIVE` 场景并透传 `admission`
- [x] Step 2：更新 `src/background/live-chat-cloud-admission.js`、`src/background/live-chat-cloud-translation.js` 与 `src/background/service-worker.js`，完成服务商级准入隔离、统一直播云端分发与凭据变更定向失效
- [x] Step 3：更新 `src/settings/settings.js`，正式开放全局、发送前与直播接收三个层级的 Gemini 模型选择
- [x] Step 4：新增/扩展 Node 单元测试（`tests/gemini-phase-three-tests.js`）并运行 `bash scripts/verify-fast.sh` 及静音 Chrome `--live-cloud-only`、`--extension-entry-only`
- [x] Step 5：同步更新 `README.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md` 与本计划状态并独立提交

## 5. 交接备注（切换 AI 时必填）

- **已完成**：实时直播与回放接收接入三个 Gemini 模型、服务商级准入退避隔离与共享租约、凭据变更定向失效、三个配置层级选择器正式开放，及 Mock/静音 Chrome 回归。
- **当前阻塞 / 未验证项**：真实 Google Gemini API 端到端网络请求、真实 YouTube 页面及 `gemini-3.8-flash` 在真实网络下是否稳定满足直播 8 秒请求期限待后续专项人工验收。
- **下一步最先看的文件**：`docs/plans/multi-provider-gemini-phase-three.md`、`docs/STATUS.md`、`src/background/live-chat-cloud-translation.js`。
