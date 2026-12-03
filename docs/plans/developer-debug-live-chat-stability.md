# 计划：开发者调试模式与直播聊天发送前翻译布局稳定性保护

- **状态**：规划中（待用户确认）
- **创建日期**：2026-11-24
- **目标范围**：
  - **做什么**：
    1. 针对已从源码定位的 `live-chat-translation.js` 布局反馈循环与 `--ytt-chat-picker-x` 漂移缺陷实施最小必要性能保护与有界熔断（正常模式默认生效）。
    2. 在独立设置页底部新增可扩展的「开发者调试」入口（默认关闭），本阶段仅接入「直播聊天 · 发送前翻译」模块，支持「正常模式 / 冻结布局 / 原生对照」三种运行状态（含进入直播页前预设冻结模式）。
    3. 提供按需采集并自动复制的「复制诊断报告」功能，复用 `YTT.Logger` 清洗能力，严格排除敏感信息且不引入新的布局反馈循环。
    4. 补齐 Node 合成 DOM 回归测试、消息授权测试及文档同步。
  - **明确不做什么**：
    - 不调整现有按钮最终位置、尺寸和间距；不修复或重新设计 Tooltip；不修改翻译引擎、提示词、缓存和 API 请求机制；不开发可视化拖动编辑器；不重构无关模块；不开发字幕、评论、标题专项调试。

## 0. 开发前源码排查结论（已核验）

排查对象：`src/content/live-chat-translation.js`、`src/content/live-chat-translation.css`、`src/content/draft-composer.js`、`src/content/live-chat-receiver-translation.js`、`src/background/service-worker.js`。

- **布局状态所有者**：`src/content/live-chat-translation.js`（模块级 `observer` / `mounted` / `pageActive` 与 `createComposer` 闭包状态 `activeComposerRow` / `activeRightCol` / `activePicker` / `taggedNodes` / `stacked` / `horizontalDelta`）。
- **`--ytt-chat-picker-x` / `--ytt-chat-picker-y` 生成与消费**：
  - 写入点：`src/content/live-chat-translation.js` `syncPickerPosition()`（第 654–684 行），由 `syncLayout()`（第 793 行）和 `ensureMounted()`（第 832 行）两条路径调用。
  - 消费点：`src/content/live-chat-translation.css`（第 214 行）`#picker-buttons-container:not([hidden]) { translate: var(--ytt-chat-picker-x, 0px) var(--ytt-chat-picker-y, 0px); }`。
- **已验证的四项叠加根因**：
  1. **自触发 `MutationObserver` 微任务循环**：`observer`（第 880–913 行）监听整个 `document` 的 `childList` / `subtree` / `characterData` / `attributes`，其中 `attributeFilter` 包含 `"style"`（第 910 行）和 `"class"`（第 911 行），但过滤白名单仅排除 `yt-live-chat-item-list-renderer, .ytt-chat-composer, .ytt-chat-composer-toggle`；原生节点 `#picker-buttons-container` 和 `#send-button` 不在排除范围内。回调直接同步调用 `reconcile()` → `ensureMounted()` → `syncPickerPosition()`（无合批/无 rAF），而 `syncPickerPosition()` 无条件写入 `picker.style.setProperty(...)`，`syncLayout()` 无条件对 `#send-button` 先 `removeProperty` 再 `setProperty`，导致自身样式写入立即在下一微任务重新触发 `observer`。
  2. **无界增量累加公式导致 `--ytt-chat-picker-x` 持续漂移（解释 18px → 110px）**：`syncPickerPosition()`（第 676–683 行）采用 `x = currentX + (editorRect.right + chatRect.right - heartRect.left - heartRect.right) / 2`。一旦手动修改 CSS/按钮宽度/位置、禁用或覆盖 `translate`、出现双原生按钮（打赏+爱心）或亚像素/缩放残差导致 `heartRect` 未按 `currentX` 等幅移动，每次微任务都会将残差继续累加到 `currentX`（18px → 36px → … → 110px → 无界），且每次写入新字符串必然产生新的 `style` 变更记录，持续触发 `observer` 并每微任务执行 4 次 `getBoundingClientRect()` 强制同步回流，饿死主线程并造成 Chrome 卡死和显著发热。
  3. **缺少等值判定、缺少合批与破坏性“先删后写”**：`measureButton()`、`syncLayout()`、`syncPickerPosition()` 均未做相同值跳过；`syncLayout()` 每次先 `removeProperty("--ytt-chat-send-shift")`（第 721 行）与 `removeProperty("--ytt-chat-stack-shift")`（第 771 行）再测量写回；`MutationObserver` 与 `ResizeObserver` 均无同帧合并与自写屏蔽。
  4. **缺少偏移边界与有界熔断保护**：无偏移幅度约束、无不收敛/震荡检测、无窗口写频熔断机制；且 `live-chat-receiver-translation.js` 的 `structureObserver` 同样观察 `document` 的 `style`，也会被动放大调度压力（本次不改动接收模块，根治草稿侧自写风暴即可消除连锁触发）。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| `src/shared/developer-debug.js` | 新建 | 定义可扩展的调试模块注册表（现仅 `live-chat-composer`）、运行模式常量（`normal` / `freeze-layout` / `native-compare`）、配置归一化 `normalizeConfig` / `effectiveMode`、诊断报告白名单脱敏 `sanitizeReport` | 不直接访问 `chrome.storage`、不操作页面 DOM、不持有运行时实例 | 无（纯常量与纯函数） | `YTT.Logger`（可选按需清洗字符串） |
| `src/shared/logger.js` | 扩展 | 扩展 `SOURCES`（加入 `"live-chat-composer"`）与 `SAFE_DETAILS`（仅加入布局计数/耗时/模式/熔断等无敏感数字与枚举键） | 不改变现有字幕/请求日志格式与存储上限 | 无 | 无 |
| `src/shared/messages.js` | 扩展 | 新增 4 条消息常量：`GET_DEVELOPER_DEBUG_STATE`、`DEVELOPER_DEBUG_CHANGED`、`GET_DEVELOPER_DIAGNOSTICS`、`COLLECT_DEVELOPER_DIAGNOSTICS` | 不承载业务校验 | 无 | 无 |
| `src/shared/ui-language.js` | 扩展 | 为设置页「开发者调试」区域与反馈文案补充中/英/日/韩四语词条 | 不修改现有模块文案 | 现有语言绑定表 | 无 |
| `src/background/developer-debug.js` | 新建 | 读取归一化 `developerDebug` 存储配置；受控汇总指定模块的按需诊断快照（按活跃标签优先向匹配 YouTube 标签派发超时受限的 `COLLECT_DEVELOPER_DIAGNOSTICS`，并做二次白名单清洗） | 不接触 API Key、不读写翻译缓存、不修改设置页存储 | 无持久状态（单次请求临时数组与定时器） | `YTT.DeveloperDebug`、`YTT.Messages`、`YTT.Logger`、注入的 Chrome tabs/storage 接口 |
| `src/background/service-worker.js` | 扩展（最小接线） | `importScripts` 加载新共享/后台模块；在 `chrome.storage.onChanged` 监听 `developerDebug` 变更并广播 `DEVELOPER_DEBUG_CHANGED` 失效通知；在 `settingsRequest` 接入 `GET_DEVELOPER_DIAGNOSTICS`；在 `chatRequest`（仅实时 `/live_chat`）接入 `GET_DEVELOPER_DEBUG_STATE` | 不在 Worker 入口实现诊断采集或配置归一化细节 | 保持原有 Worker 状态 | `YTT.DeveloperDebug`、`YTT.BackgroundDeveloperDebug` |
| `src/content/live-chat-composer-debug.js` | 新建 | 为直播草稿模块提供：安全等值样式/属性写助手、有界计数/耗时/触发来源统计、有界事件环缓冲（复用 `YTT.Logger.createLog` / `sanitizeLogEntry`）、不收敛与高频写入熔断器、只读 DOM 几何/间距/越界/CSS 变量快照采集器 | 不直接注册全局 Observer、不管理草稿翻译请求、不在快照采集中修改任何 DOM 或样式 | 每个控制器实例内的有界计数器、触发日志环缓冲、熔断器状态与上次偏移采样（由 `live-chat-translation.js` 持有并随周期重置） | `YTT.DeveloperDebug`、`YTT.Logger` |
| `src/content/live-chat-translation.js` | 扩展 | 拥有草稿组件生命周期、调试模式状态机（`normal` / `freeze-layout` / `native-compare`，含初始化前等待初始调试配置）、同帧 rAF 布局合批、自写记录屏蔽、死区与边界保护、熔断降级、`COLLECT_DEVELOPER_DIAGNOSTICS` 只读应答 | 不改动翻译请求/提示词/缓存，不触碰接收翻译模块与原生聊天功能 | `debugMode` / `debugReady` / `debugRevision` / `mounted` / `observer` / `mountWaitObserver` / `pendingFrame` / 控制器实例 | `YTT.DraftComposer`、`YTT.DeveloperDebug`、`YTT.LiveChatComposerDebug`、`YTT.Messages`、`YTT.Constants`、`YTT.UILanguage` |
| `src/content/live-chat-translation.css` | 扩展（最小追加） | 仅追加 `.ytt-chat-composer-toggle[data-ytt-layout-frozen]` 的静态尺寸回退（`var(--ytt-chat-button-size, 36px)` / `var(--ytt-chat-disc-size, 24px)`），确保“进入直播页前即开启冻结模式”时文A图标无需任何 JS 布局写入即可见可用 | 不改动任何现有正常模式下的按钮位置、尺寸、间距或 Tooltip 样式 | 无 | 无 |
| `src/settings/settings.html` / `settings.js` / `settings.css` | 扩展 | 在设置页底部追加极简「开发者调试」卡片（总开关默认关闭、可扩展模块下拉框、三态分段模式选择、状态说明、「复制诊断报告」按钮与反馈行），持久化 `developerDebug` 并响应 `storage.onChanged` 同步 | 不重设计现有设置页布局，不修改其他设置项 | 设置页内调试控件 DOM 引用与串行保存队列 | `YTT.DeveloperDebug`、`YTT.Messages`、`YTT.UILanguage`、`chrome.storage.local`、`chrome.runtime.sendMessage`、`navigator.clipboard` |

## 2. 数据流与边界变更

- **主数据流（调试模式切换与进入前冻结）**：
  - 设置页交互 → `settings.js` 归一化并写入 `chrome.storage.local["developerDebug"]` → Worker `storage.onChanged` 广播失效消息 `DEVELOPER_DEBUG_CHANGED`（不携带具体设置值） → `live-chat-translation.js` 发送 `GET_DEVELOPER_DEBUG_STATE` 拉取有效模式（带 `debugRevision` 防旧响应覆盖） → 按目标模式执行 `normal` / `freeze-layout` / `native-compare` 状态切换。
  - **进入直播页前预设冻结/原生对照**：`live-chat-translation.js` 启动时先保持未挂载、不启动 `MutationObserver`/`ResizeObserver`、不写任何样式，等待首次 `GET_DEVELOPER_DEBUG_STATE` 返回后再按有效模式初始化。
    - `freeze-layout`：若原生输入区尚未就绪，仅启一个只监听 `childList` 的一次性 `mountWaitObserver`，挂载 `toggle`（带 `data-ytt-layout-frozen` 静态 CSS 回退）和 `root` 后**立即断开**该观察器；全程零自动布局计算、零布局样式写入、零 `ResizeObserver`、零属性 `MutationObserver`，同时完整保留点击展开、翻译、复制、替换、恢复能力。
    - `native-compare`：保持完全不挂载，零 DOM/CSS 修改；切回 `normal` 时走既有 `reconcile()` 重新挂载，无重复节点/监听。
- **主数据流（按需诊断报告）**：
  - 设置页点击「复制诊断报告」 → `settings.js` 发送 `{ type: GET_DEVELOPER_DIAGNOSTICS, moduleId }` → Worker `settingsRequest` 授权校验（仅 `settings.html` `frameId === 0`） → `src/background/developer-debug.js` 查询 `https://www.youtube.com/*` 标签页（活跃标签优先，最多采集 5 个实例，单标签超时 1500ms）并发送 `{ type: COLLECT_DEVELOPER_DIAGNOSTICS, moduleId }` → `live-chat-translation.js` 校验 `sender.id === chrome.runtime.id && !sender.tab` 后**纯只读**采集布局计数器、Observer/任务状态、6 类控件坐标/尺寸/间距/越界、当前生效 YTT CSS 变量及熔断状态 → Worker 二次白名单脱敏并返回 → `settings.js` 格式化 JSON 并写入剪贴板。
- **性能保护机制（正常模式默认始终启用）**：
  1. **等值跳过 + 0.25px 死区**：样式属性与布尔/数据属性仅在目标值与现值不同且超出 `0.25px` 死区时写入；移除 `--ytt-chat-send-shift` / `--ytt-chat-stack-shift` 的“先删后写”，改为基于现值与残差计算后按需更新。
  2. **同帧 rAF 合批**：`MutationObserver` 与 `ResizeObserver` 触发不再同步执行布局，而是合并为单次 `requestAnimationFrame` 任务（无 rAF 环境安全回退 `setTimeout(..., 0)`）。
  3. **自写记录屏蔽**：YTT 同步写 DOM/样式前后分别处理/清除 `observer.takeRecords()`，确保自身属性与内联样式写入永不重新触发自身 `MutationObserver`。
  4. **偏移边界与有界熔断**：
     - `--ytt-chat-picker-x` / `--ytt-chat-picker-y` 增设幅度上限 `±48px` 及连续不收敛检测（连续 4 次写入残差未收敛或同容器尺寸下持续漂移即熔断）；
     - 同几何尺寸下 1000ms 内连续发生 `>= 6` 次样式写入或震荡（A↔B 重复 `>= 4` 次），或任意情况下 1000ms 内样式写入布局次数达到硬上限 `>= 30` 次，触发有界熔断；
     - 熔断后立即取消待执行 rAF、断开 `ResizeObserver` 与布局 `MutationObserver`、停止自动布局与样式写入，保留现有界面、主动翻译及 YouTube 原生功能，并记录熔断原因；切换调试模式或重新进入正常模式/重建组件时重置熔断。
- **新增/修改消息**：
  - `GET_DEVELOPER_DEBUG_STATE`：发送方 `chatRequest`（仅实时 `/live_chat`，非回放），仅允许 `{ type }`；返回 `{ ok: true, enabled, selectedModule, mode }`。
  - `DEVELOPER_DEBUG_CHANGED`：Worker → YouTube 标签页失效广播，仅 `{ type }`。
  - `GET_DEVELOPER_DIAGNOSTICS`：发送方仅 `settingsRequest`（独立设置页 `frameId === 0`），仅允许 `{ type, moduleId }` 且 `moduleId` 必须在已注册模块表中。
  - `COLLECT_DEVELOPER_DIAGNOSTICS`：Worker → 内容脚本定向采集请求 `{ type, moduleId }`，接收方校验扩展来源且无 `sender.tab`。
- **新增/修改存储与缓存键**：
  - `chrome.storage.local` 新增键 `developerDebug`：
    ```json
    {
      "enabled": false,
      "selectedModule": "live-chat-composer",
      "modules": {
        "live-chat-composer": "normal"
      }
    }
    ```
  - 不新增/修改 IndexedDB 或缓存键，不触碰 API Key 存储。
- **加载顺序影响**：
  - `manifest.json`（`/live_chat*` ISOLATED 分组）：在 `src/shared/utils.js` 后加载 `src/shared/logger.js`、`src/shared/developer-debug.js`，在 `src/content/live-chat-translation.js` 之前加载 `src/content/live-chat-composer-debug.js`。
  - `src/background/service-worker.js`：`importScripts` 在 `../shared/logger.js` 后加载 `../shared/developer-debug.js`，在 `../background/settings.js` 后加载 `../background/developer-debug.js`。
  - `src/settings/settings.html`：在 `settings.js` 前加载 `../shared/logger.js` 和 `../shared/developer-debug.js`。
- **生命周期与取消责任**：
  - `live-chat-translation.js` 全权管理 `observer`、`mountWaitObserver`、`resize`、待执行 `rAF` 句柄、`events` AbortController、导航监听与 `language` 订阅的启停与释放；`pagehide` / `native-compare` / `dispose()` 保证全部释放且零泄漏，`pageshow` / 切回 `normal` 幂等恢复且不重复绑定。

## 3. 已定决策与否决方案（防止下一任 AI 推翻重来）

- **已定**：
  - 诊断采集采用「设置页 → Worker 授权转发 → 内容脚本只读快照 → Worker 二次脱敏」路径，不把 `chrome.storage` 暴露给内容脚本，不扩大 `chatRequest` 对日志存储的写权限。
  - 冻结模式支持两种入口：从正常模式切换（保留已应用 DOM/CSS 原地冻结）与进入直播页前预设（零自动布局计算与写入，使用 CSS 静态回退保证文A按钮可见可用）。
  - 诊断报告严格不采集聊天输入正文、聊天消息、用户名/头像/URL 查询参数、Cookie 或 API Key；仅采集结构/几何/样式变量/计数/熔断原因。
- **否决**：
  - 否决“通过定时轮询或全局高频日志兜底布局”——违反性能保护与零轮询要求。
  - 否决“在 `live-chat-translation.js` 直接读取 `chrome.storage.local`”——违反 `check-architecture.js` 安全红线。
  - 否决“为单/双原生按钮调整现有按钮布局位置或尺寸”——属于本阶段明确不开发范围，本次只做稳定性保护、冻结支持与诊断可见性。

## 4. 已有工作区改动说明（开工前核对）

当前工作区存在前序未提交改动（涵盖直播前台运行、顶部文A开关与云端准入等 27 个文件，其中包含 `manifest.json`、`src/background/service-worker.js`、`src/shared/messages.js`、`src/shared/ui-language.js`、`src/content/live-chat-translation.css`、`docs/*` 与 `tests/message-routing-tests.js`）。
- 本任务将完整保留所有已有未提交改动，绝不覆盖或回退任何无关修改。
- 提交阶段将按独立功能拆分提交（仅暂存本任务新增文件与对应 hunk，不混入无关任务改动，且不推送远程）。

## 5. 分步执行清单

- [ ] Step 1：新增 `src/shared/developer-debug.js`、`src/background/developer-debug.js`，扩展 `src/shared/logger.js`、`src/shared/messages.js`、`src/background/service-worker.js` 消息路由与失效广播，补充 `tests/message-routing-tests.js` 授权回归（commit: `待填`）
- [ ] Step 2：新增 `src/content/live-chat-composer-debug.js`，改造 `src/content/live-chat-translation.js` 与 `src/content/live-chat-translation.css`，落地同帧合批、等值跳过、自写屏蔽、偏移边界、有界熔断、三态调试切换（含进入前冻结）与只读诊断采集，并更新 `manifest.json`（commit: `待填`）
- [ ] Step 3：扩展 `src/settings/settings.html`、`src/settings/settings.js`、`src/settings/settings.css` 与 `src/shared/ui-language.js`，落地设置页底部极简「开发者调试」区域与「复制诊断报告」自动复制流程（commit: `待填`）
- [ ] Step 4：新增 `tests/developer-debug-live-chat-tests.js` 合成 DOM 完整回归测试（覆盖 8 项验收场景），执行 `bash scripts/verify-fast.sh` 及定向静音 Chrome `--live-chat-draft-only` 复验（commit: `待填`）
- [ ] Step 5：检查并同步更新 `README.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md`（与对应代码同提交或收尾提交），清理/归档本计划文件并输出交付报告

## 6. 交接备注（切换 AI 时必填）

- **已完成**：源码根因排查完成，设计计划已落盘，等待用户确认后开始编码。
- **当前阻塞 / 未验证项**：等待用户确认设计方案及对已有未提交工作区改动的提交策略；尚无代码改动。
- **下一步最先看的文件**：本计划文件、`src/content/live-chat-translation.js`、`src/background/service-worker.js`、`src/settings/settings.html`。
