# 计划：多服务商基础架构与 Gemini 接入（阶段一）

- **状态**：阶段一已完成（待阶段二启动）
- **创建日期**：2026-11-26
- **目标范围**：在现有 DeepSeek 与 Chrome 本地翻译架构基础上，建立统一模型注册与引擎分发基础，接入 Google Gemini 原生 REST API（`gemini-3.1-flash-lite`、`gemini-3.5-flash-lite`、`gemini-3.8-flash`）的独立凭据管理、请求适配、连接测试与最小临时设置入口；**明确不做**阶段二（常规翻译场景实际接入）、阶段三（直播接收/回放实际接入）、多模态/OCR/语音、自定义模型 ID/API 地址、自动故障回退及设置页整体重构。

## 分阶段路线图

1. **阶段一（本次）**：模型注册与统一引擎分发基础、Gemini 原生 REST API 适配器、独立凭据管理与安全边界、连接测试（模型信息检查 + 用户主动触发的极短文本生成测试）、最小临时设置 UI（分组选择器 + Gemini 凭据区 + 四语国际化）、缓存身份与配置兼容基础、Mock 测试验收。
2. **阶段二（后续，本次不执行）**：视频字幕及完整 SRT 补全、原生文字稿/时间轴/章节、视频与播放列表标题、视频简介、频道名称与简介、搜索结果、Shorts、评论及回复阅读、社区帖子、评论及直播发送前翻译接入 Gemini。
3. **阶段三（后续，本次不执行）**：实时直播聊天与回放接收、前台自动扫描、批量请求、退避/取消/费用保护及全部场景模型选择器最终开放。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| `src/shared/constants.js` | 扩展 | 统一模型注册表（内部 ID、显示名、服务商、`apiModelId`、凭据需求、接入状态 `integrated`、能力参数、`thinkingLevel`、缓存身份、支持场景）及查询辅助函数 | 不持有凭据、不发起网络请求、不管理 UI 状态 | 无（冻结常量表） | `globalThis.YTT` |
| `src/shared/messages.js` | 扩展 | 新增服务商级凭据与连接测试消息枚举（保留原 DeepSeek 消息枚举兼容） | 不负责消息授权与字段校验 | 无 | `globalThis.YTT` |
| `src/background/gemini.js` | 新建 | Gemini `geminiApiKey` 可信存储读写/删除/脱敏状态、请求中止表、服务商级并发与预算控制、原生 REST API 请求（`models.get` 与 `generateContent`）、响应解析（分离 `thought`、多 part、安全拦截、截断、JSON 校验、错误映射） | 不持有字幕/标题/评论/直播等业务状态、不修改 DeepSeek 凭据 | `storageReady`、`credentialQueue`、`geminiRequests`、`yttGeminiBudget` | `Constants`、`Messages`、`chrome.storage`、`fetch` |
| `src/background/translation-engines.js` | 扩展 | 统一引擎分发入口（按可信模型注册信息分发至 DeepSeek、Gemini 或 Chrome 本地），校验模型接入状态与场景资格，保留 `flightScope` | 不直接管理凭据存储、不持有业务提示词与缓存规则 | 无 | `Constants`、`Messages` |
| `src/background/settings.js` | 扩展 | 按统一注册表规范化 `modelId` 与配置，保护全局默认仍为 `deepseek-flash`，安全处理历史预留 `"gemini"` 值 | 不读取凭据、不发送广播 | 无 | `Constants`、`chrome.storage.local` |
| `src/background/service-worker.js` | 扩展 | `importScripts` 加载 `gemini.js`、接线 `settingsRequest` 服务商凭据/测试分支、`apiAttempt` 委托统一引擎分发、`runtimeSettings` 按当前模型服务商返回 `apiKeyConfigured` | 不在 Worker 内硬编码 Gemini 请求 JSON、不改变现有场景业务处理职责 | 既有 Worker 状态 | 既有后台模块 + `gemini.js` |
| `manifest.json` | 扩展 | `host_permissions` 仅新增 `https://generativelanguage.googleapis.com/*` | 不新增其他主机权限、不改 content_scripts 注入与权限等级 | 无 | — |
| `src/settings/settings.html` / `settings.js` / `settings.css` | 扩展 | 分组模型下拉（阶段一未接入场景的 Gemini 选项标为暂不可用且不可激活为全局模型）、独立 Gemini API Key 管理区、连接测试（含付费提示）、四语国际化 | 不重构设置页整体布局、不修改播放器面板、不展示价格或质量排行 | 设置页表单与测试控件 DOM 状态 | `Constants`、`Messages`、`chrome.runtime`、`chrome.storage` |

## 2. 数据流与边界变更

- **主数据流**：
  - 凭据与测试：独立设置页（`frameId === 0`） → `chrome.runtime.sendMessage`（`PROVIDER_API_KEY_STATUS` / `SAVE_PROVIDER_API_KEY` / `DELETE_PROVIDER_API_KEY` / `TEST_PROVIDER_CONNECTION`） → Worker `settingsRequest` 校验发送方、服务商枚举、模型 ID 白名单及字段白名单 → `gemini.js`（或 `deepseek.js`）操作 `TRUSTED_CONTEXTS` 存储 / 发起原生 HTTPS 请求 → 返回脱敏状态或测试结果。
  - 统一引擎分发：场景处理器 → `apiAttempt` → `YTT.TranslationEngines.translate(...)` → 核对模型注册表（`integrated` / 场景资格）→ 分发至 DeepSeek / Gemini 适配器（`generateContent`）或 Chrome 本地适配器 → 返回统一结果交由场景校验器。
- **新增/修改消息**：
  - 保留原有 `API_KEY_STATUS`、`SAVE_API_KEY`、`DELETE_API_KEY`、`TEST_API_CONNECTION`（继续服务 DeepSeek，保持完全兼容）。
  - 新增服务商级消息（仅限独立设置页 `settingsRequest` 接收）：
    - `PROVIDER_API_KEY_STATUS`：`{ type, provider }`（`provider` 限 `"deepseek" | "gemini"`）→ 返回 `{ ok, provider, configured }`。
    - `SAVE_PROVIDER_API_KEY`：`{ type, provider, key }`（严格校验字段与 Key 格式）→ 返回 `{ ok, provider, configured }` 或 `INVALID_API_KEY`。
    - `DELETE_PROVIDER_API_KEY`：`{ type, provider }` → 返回 `{ ok, provider, configured: false }`。
    - `TEST_PROVIDER_CONNECTION`：`{ type, provider, modelId?, includeGenerationTest? }`（`modelId` 须属于该 `provider` 白名单；仅当用户主动点击并传入 `includeGenerationTest: true` 时执行极短文本生成测试，否则或未传时先/只检查 `models.get` 凭据与模型可访问性）→ 返回 `{ ok, code, modelCheckOk?, generationCheckOk? }`。
- **新增/修改存储与缓存键**：
  - `chrome.storage.local`（`TRUSTED_CONTEXTS`）：保留 `apiKey`（DeepSeek）与 `ystCredentialMigrated`；新增独立字段 `geminiApiKey`（不写入 `chrome.storage.sync`，不迁移或覆盖 DeepSeek 凭据）。
  - `chrome.storage.session`：新增 `yttGeminiBudget`（服务商级预算与并发隔离）。
  - IndexedDB 缓存键：不修改数据库结构或版本；DeepSeek 保持 `"deepseek-flash"`，Chrome 本地保持 `"chrome-local-translator-v1"`，三个 Gemini 模型使用各自稳定模型 ID（`"gemini-3.1-flash-lite"`、`"gemini-3.5-flash-lite"`、`"gemini-3.8-flash"`）进入缓存身份与共享请求去重键，同时扩展 `flightScope` 以包含云端模型 ID。
  - 历史预留值兼容：若旧配置中存在 `modelId: "gemini"`（历史预留键），阶段一不静默激活任何付费 Gemini 模型，规范化为安全回退（或保留展示提示但不触发 Gemini 付费调用），确保原有 DeepSeek / Chrome 本地 / 跟随全局继续稳定工作。
- **加载顺序影响**：
  - `service-worker.js` 的 `importScripts` 在 `deepseek.js` 同层新增 `"../background/gemini.js"`（位于 `constants.js`、`messages.js`、`translation-engines.js` 之后）。
- **生命周期与取消责任**：
  - 保存或删除 `geminiApiKey` 时，仅中止 `geminiRequests` 中的在途请求，不影响 DeepSeek 或 Chrome 本地任务。
  - 适配器使用 `AbortController` 绑定外部 `cancelSignal` 与 `API_TIMEOUT_MS` / `TEST_TIMEOUT_MS`，`redirect: "error"`、`credentials: "omit"`，响应体在错误路径取消读取，日志与错误结果绝不回显 API Key 或原始服务端错误正文。

## 3. 已定决策与否决方案（防止下一任 AI 推翻重来）

- **已定**：
  - 基于官方 Gemini REST API 文档核对结果：使用 `https://generativelanguage.googleapis.com/v1beta/models/{modelId}:generateContent` 与 `models.get`；认证使用 `x-goog-api-key` 请求头；Gemini 3.x 模型使用 `generationConfig.thinkingConfig.thinkingLevel`（`gemini-3.1-flash-lite` 与 `gemini-3.5-flash-lite` 最低为 `"minimal"`，`gemini-3.8-flash` 不支持 `"minimal"`，最低为 `"low"`，不可传旧版 `thinkingBudget`）；结构化输出使用 `responseMimeType: "application/json"` 与 `responseSchema`；响应解析过滤 `part.thought === true` 后拼接文本 part。
  - 阶段一在设置 UI 将 Gemini 选项标记为「暂不可用」且禁止激活为当前默认全局/发送前/直播接收引擎，直到阶段二/三对应场景接入完成；同时在 Gemini 凭据区提供模型选择与连接测试入口（含模型信息检查与用户主动触发的生成测试）。
- **否决**：
  - 不采用官方 SDK 或 npm 依赖（遵守零外部构建与经典 MV3 脚本规范）。
  - 不把 DeepSeek 的 `chat/completions` JSON 结构直接用于 Gemini，也不在 Gemini 3.x 上使用 `thinkingBudget`。
  - 不建立面向未接入服务商（OpenAI/Claude 等）的空壳抽象或占位可用选项。

## 4. 分步执行清单

- [x] Step 1：扩展 `manifest.json`、`src/shared/constants.js`、`src/shared/messages.js` 与 `src/background/settings.js`，建立统一模型注册表、消息枚举与配置兼容规则
- [x] Step 2：新建 `src/background/gemini.js`，扩展 `src/background/translation-engines.js` 与 `src/background/service-worker.js`，完成 Gemini REST API 适配、独立凭据管理、服务商级消息路由与连接测试
- [x] Step 3：扩展 `src/settings/settings.html`、`src/settings/settings.js`、`src/settings/settings.css`，完成分组模型选择器（暂不可用保护）、Gemini 凭据管理与连接测试入口及四语国际化
- [x] Step 4：补齐 Node 单元测试（模型注册、Gemini 请求/响应/思考/错误解析、凭据隔离与授权边界、配置与缓存身份兼容、UI 源码接线），运行 `bash scripts/verify-fast.sh`
- [x] Step 5：同步更新 `README.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md` 与本计划状态并独立提交

## 5. 交接备注（切换 AI 时必填）

- **已完成**：模型注册表、统一云端并发槽位与引擎分发、`gemini.js` 原生 REST 协议与独立凭据/连接测试、设置页分组选择器与 Gemini 凭据 UI（四语国际化）、Mock 单元测试与工程文档同步。
- **当前阻塞 / 未验证项**：阶段二（常规翻译场景）与阶段三（直播接收/回放）尚未接入 Gemini；真实 Google Gemini API 网络请求与设置页实机 Chrome 交互待后续或人工验收。
- **下一步最先看的文件**：`docs/plans/multi-provider-gemini-phase-one.md`、`src/shared/constants.js`、`src/background/translation-engines.js`、`src/background/gemini.js`。
