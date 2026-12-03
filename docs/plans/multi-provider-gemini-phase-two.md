# 计划：Gemini 常规翻译场景接入（阶段二）

- **状态**：阶段二已完成（待阶段三启动）
- **创建日期**：2026-11-26
- **目标范围**：在阶段一（commit `5ed4dca`）基础上，将三个已确认的 Gemini 模型（`gemini-3.1-flash-lite`、`gemini-3.5-flash-lite`、`gemini-3.8-flash`）接入全部现有常规文本翻译场景（字幕/文字稿/时间轴/章节/SRT 导出补齐、标题/Mix/播放列表/Shorts 标题、视频与频道简介及预览、频道名称、评论与社区帖子、评论/回复/直播发送前草稿），并在设置页发送前模型选择器开放三个 Gemini 选项；**明确不做**阶段三（直播聊天接收与回放接收）、全局模型选择器生产开放、自动回退、自定义模型/API 地址、多模态及设置页整体重构。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| `src/shared/constants.js` | 扩展 | 将 `MODEL_REGISTRY` 中三个 Gemini 模型的 `supportedScenarios` 更新为全部 10 个常规场景（排除 `LIVE_CHAT_RECEIVE`）；新增 `isGlobalEngineSelectable`（阶段二仅对包含 `LIVE_CHAT_RECEIVE` 的引擎返回 `true`）；收紧 `liveChatReceiveModel` 仅允许支持 `LIVE_CHAT_RECEIVE` 的引擎或 `follow-global` | 不持有凭据、不发起网络请求 | 无（冻结常量） | `globalThis.YTT` |
| `src/background/gemini.js` | 扩展 | 截断（`MAX_TOKENS`）响应附带 `splitRecommended: true` 以触发字幕/简介现有二分拆批；保持 `thinkingLevel` 与输出预算逻辑 | 不接管业务提示词、结果校验或缓存键 | 既有 `gemini.js` 状态 | `Constants`、`Messages`、`TranslationEngines` |
| `src/background/service-worker.js` | 扩展 | `requestComment` 接入 `YTT.TranslationEngines.dispatchCloud` 以支持 Gemini 评论/帖子/两类草稿；`apiAttempt` 传透场景标识；`storage.onChanged` 监听 `geminiApiKey` 变更以触发常规场景失效广播（不误取消直播接收） | 不在 Worker 内复制 Gemini REST 请求体或凭据存储 | 既有 Worker 状态 | 既有后台模块 + `gemini.js` |
| `src/background/composer-draft.js` | 扩展 | `resolveEngine` 与入口校验使用 `isModelSupportedInScenario(modelId, scenario)` 区分 `COMMENT_DRAFT` / `LIVE_CHAT_DRAFT` | 不读取真实 API Key | 无 | `Constants`、`Messages` |
| `src/background/subtitle-translation.js`、`title-translation.js`、`video-description-translation.js`、`channel-name-translation.js`、`channel-description-translation.js`、`comment-translation.js`、`community-post-translation.js` | 扩展（最小改动） | 入口校验使用 `isModelSupportedInScenario(modelId, TRANSLATION_SCENARIOS.<SCENARIO>)`，并在调用 `apiAttempt` 时附带 `scenario`（或沿用现有业务校验） | 不直接调用 `fetchGemini` 或读取 `geminiApiKey` | 各自既有业务规则与缓存键 | `Constants`、`apiAttempt` / `requestComment`、`TranslationCache`、`sharedTranslationRequests` |
| `src/content/live-chat-receiver-translation.js` | 扩展（最小守卫） | 引擎可用性判断改为检查 `isModelSupportedInScenario(engine, TRANSLATION_SCENARIOS.LIVE_CHAT_RECEIVE)`，确保阶段二误配或跟随全局时绝不误用 Gemini | 不实施阶段三直播接收适配 | 既有接收状态 | `Constants` |
| `src/settings/settings.js` | 扩展 | `#commentComposerModelId` 开放三个 Gemini 模型选项；全局 `#modelId` 保持 Gemini 选项为禁用（暂不可用）；`#liveChatReceiveModelId` 保持不包含可用 Gemini | 不重构设置页、不开放全局 Gemini | 设置页 DOM 状态 | `Constants`、`UILanguage` |

## 2. 数据流与边界变更

- **主数据流**：
  - 常规场景（字幕/标题/章节/简介/频道名/频道说明）：内容脚本 → Worker `contentRequest` → 对应场景处理器校验 `isModelSupportedInScenario` 与缓存/共享去重 → `apiAttempt` → `YTT.TranslationEngines.dispatchCloud` → `YTT.Gemini.translate`（若为 Gemini）→ 场景原有结果校验器与缓存写入。
  - 评论/帖子/发送前草稿：内容脚本/聊天框架 → Worker `contentRequest`/`chatRequest` → `comment-translation` / `community-post-translation` / `composer-draft` → `requestComment` → `YTT.TranslationEngines.dispatchCloud` → `YTT.Gemini.translate` → 原有 JSON `translation` 与占位符/长度校验。
- **新增/修改消息**：无新增消息类型或字段授权放宽；`apiAttempt` 内部参数附带 `scenario`（仅后台内部传递）。
- **新增/修改存储与缓存键**：无新增 storage 键或 IDB 结构变更；三个 Gemini 模型按各自 `cacheModelId`（`gemini-3.1-flash-lite`、`gemini-3.5-flash-lite`、`gemini-3.8-flash`）写入原有 IndexedDB 缓存并与 DeepSeek、Chrome 本地隔离，字幕原始时间轴继续跨模型复用。
- **加载顺序影响**：无（所有模块沿用阶段一 `manifest.json` 与 `importScripts` 顺序）。
- **生命周期与取消责任**：`geminiApiKey` 变更仅中止 `geminiRequests` 并广播常规场景失效通知（不影响 DeepSeek、Chrome 本地与直播接收）；共享请求协调器以 `flightScope(modelId, sender)` 隔离不同模型在途任务。

## 3. 已定决策与否决方案（防止下一任 AI 推翻重来）

- **已定**：
  - 阶段二开放全部 10 个常规文本场景，保持 `LIVE_CHAT_RECEIVE` 为未接入，因此全局 `#modelId` 在设置页继续禁用 Gemini 选项，仅在 `#commentComposerModelId` 开放三个 Gemini 选项；常规场景的 Gemini 全局路径通过受控测试夹具验证。
  - `gemini.js` 在 `finishReason === "MAX_TOKENS"` 返回 `splitRecommended: true`，复用字幕与简介现有的有界二分拆批逻辑，不无限放大 `maxOutputTokens` 或超时。
- **否决**：
  - 不在各场景处理器复制 Gemini 专用模块或单独实现 HTTP/重试逻辑。
  - 不在阶段二开放全局 Gemini 选项或直播接收 Gemini 选项，避免「跟随全局」在直播接收出现不完整行为。

## 4. 分步执行清单

- [x] Step 1：更新 `src/shared/constants.js`、`src/background/gemini.js` 与 `src/content/live-chat-receiver-translation.js`，开放 10 个常规场景注册、补充 `splitRecommended` 并保护直播接收不误用 Gemini
- [x] Step 2：更新 `src/background/service-worker.js`（`requestComment`、`apiAttempt`、`storage.onChanged`）及各常规场景处理器（`composer-draft`、`comment`、`community-post`、`title`、`video-description`、`channel-name`、`channel-description`、`subtitle`），全部经由统一引擎分发接入 Gemini
- [x] Step 3：更新 `src/settings/settings.js`，在 `#commentComposerModelId` 开放三个 Gemini 模型，保持全局与直播接收的可用边界
- [x] Step 4：新增/扩展阶段二单元测试（覆盖全部 10 个常规场景、三模型参数化协议与缓存隔离、发送前独立配置/跟随全局、凭据变更失效、非退化兼容）并运行 `bash scripts/verify-fast.sh` 及静音 Chrome `--extension-entry-only`
- [x] Step 5：同步更新 `README.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md` 与本计划状态并独立提交

## 5. 交接备注（切换 AI 时必填）

- **已完成**：10 个常规翻译场景全部通过统一云端分发接入三个 Gemini 模型，设置页开放发送前选择器，后台严格拦截直播接收误用 Gemini，`geminiApiKey` 变更按实际有效模型通知，Mock 全场景/混合配置测试与工程文档已完成。
- **当前阻塞 / 未验证项**：阶段三（直播聊天与回放接收）尚未实施；真实 Google Gemini API 端到端请求与真实 YouTube 站内实测待后续人工验收。
- **下一步最先看的文件**：`docs/plans/multi-provider-gemini-phase-two.md`、`src/shared/constants.js`、`src/background/live-chat-cloud-translation.js`。
