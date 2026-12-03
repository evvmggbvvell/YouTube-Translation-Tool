# 计划：频道说明按需翻译

- **状态**：已完成，随功能提交归档。
- **创建日期**：2026-11-22
- **目标范围**：在频道及其子页通过原生「更多」打开的频道信息弹窗中，提供说明正文的手动翻译、原位切换和缓存恢复。

## 1. 模块职责与状态所有权

| 模块路径 | 变化 | 职责与独占状态 | 依赖 |
| --- | --- | --- | --- |
| `src/injected/youtube-channel-identity.js` | 小幅扩展 | 从当前 `ytd-browse.data` 只读提供频道说明入口的目标 ID，以及路由与频道身份所需的现有字段。频道名称的事件和应答合同沿用原样。 | YouTube 原生 browse 响应 |
| `src/content/channel-description-translation.js`、`channel-description-translation.css` | 新建 | 拥有本次弹窗、原文节点快照、长文分段映射、在途作业、译文、原文与译文切换、行内反馈及相关观察器。 | 原生弹窗、频道身份读取器、共享路由、四语词表和 runtime 消息 |
| `src/background/channel-description-translation.js` | 新建 | 拥有说明输入限额、提示词版本、分批和完整结果校验、缓存键和缓存策略适配。 | 通用设置、`apiAttempt`、`TranslationCache`、共享请求协调器 |
| `src/background/service-worker.js`、`src/shared/`、`manifest.json` | 接线 | 注册消息字段、顶层路由校验、独立取消会话、文案和脚本加载。 | 现有信任分支及加载顺序 |

频道名称模块继续拥有自己的 UI、原名、译文及任务。说明沿用视频简介的纯文本处理和失败原子性思路，使用现有共享请求与 IndexedDB 接口。

## 2. 数据流与边界变更

- **实站证据**：静音临时 Chrome 实测 `@wangzhian/featured` 和 `@GoogleJapan/featured`。页头为 `yt-description-preview-view-model`，弹窗为 `ytd-popup-container > tp-yt-paper-dialog[role="dialog"]`。其直属 `ytd-engagement-panel-section-list-renderer[dialog]` 的 `target-id` 与当前页头说明入口的 `showEngagementPanelEndpoint` 中 `targetId` 一致。原生说明异步出现于该面板内的 `ytd-about-channel-renderer > #about-container`，标题为直属 `h2.subheadline`，正文为其紧随的直属 `yt-attributed-string`。已观察到正文的 `ytAttributedStringWhiteSpacePreWrap` 文本渲染，链接与更多信息各有独立容器。Escape 关闭后 dialog 仍连接，`hidden` 仍为 false，`aria-hidden` 为 true。
- **挂载边界**：扩展允许频道根地址及 `/featured`、`/videos`、`/shorts`、`/streams`、`/playlists` 等子页，沿用当前 browse 的频道 ID、选中标签和路由匹配方式。对比当前说明入口的目标 ID、可见弹窗、唯一说明标题与正文兄弟节点。遇到无法确认归属的结构时跳过。异步渲染完成后再挂载。视频播放页及频道弹窗外保持原生行为。
- **UI 和原文**：在说明区给原生标题与按钮建立局部 flex 行，用 `align-items: flex-end` 及小间距，测量字体字形下沿校正小字。按钮用小号常规字重、YouTube 文字变量与 `:focus-visible`。首次打开默认原文。可信点击检查归属、只派发一次，加载期间保留键盘焦点，失败在入口附近用状态文案提示重试。切换时按快照写入具体文本节点，只恢复仍含本功能译文的节点，保留正文元素、链接和事件。
- **正文处理**：建立完整原文快照和可编辑文本片段映射。段落分隔、换行、首尾空白、链接节点、URL、邮箱、Emoji、@handle、Hashtag 和可识别的版权声明保留在原位置。模型根据段落上下文翻译普通文案，提示词要求保留品牌、人名、组合、节目及版权主体，遇到不确定的名称保留原写法。每个翻译片段固定 ID，限制单批输入和响应体积，完整校验后一次写入译文。模型响应当作纯文本。
- **消息**：新增 `TRANSLATE_CHANNEL_DESCRIPTION`，从普通 YouTube 顶层内容脚本发送 `routeKey`、`channelId`、`source`、`parts`、`requestId`。Worker 核对发送方、当前 tab 路由、直址 ID 和请求标识，业务模块校验输入并读取通用目标语言和模型。沿用 `GET_RUNTIME_SETTINGS`、`SETTINGS_UPDATED` 和 `CANCEL_TRANSLATION_REQUEST`。说明取消会话为 `channel-description`。
- **缓存**：显式请求先查 IndexedDB。键为 `JSON.stringify(["channel-description", promptVersion, channelId, targetLanguage, actualModelId, sourceDigest])`，摘要覆盖完整正文快照和分段。遵循缓存总开关、容量、淘汰及清理代次，关闭弹窗保留结果。缺少可验证频道 ID 时跳过挂载。缓存命中与模型响应使用同一完整译文校验。
- **生命周期**：用弹窗实例、当前频道、面板目标、正文节点和原文快照共同绑定作业。关闭、弹窗复用、正文替换、SPA 导航和离页使旧实例失效，释放观察并取消原订阅。后台抑制取消请求、设置变化和旧缓存代次的写回。重新打开一律从原文开始。模型或目标语言变化后恢复原文并丢弃已过期译文，界面语言变化仅重新渲染文案。
- **加载**：在现有 YouTube 顶层 ISOLATED 条目加入内容脚本和样式，Worker 在实例化处理器前导入后台脚本。MAIN 继续使用现有的窄范围频道身份脚本。

## 3. 已定决策

- 使用实测的面板目标和局部结构联合确认说明。弹窗文本会随语言变化。
- 链接和原生关闭按钮交由 YouTube 处理，正文切换只触及已经确认的文本节点。
- Chrome 公共入口已有 `--mute-audio` 启动与断言，统一的文档启动脚本强制 `HTMLVideoElement.muted = true`，覆盖新媒体节点。新增专项接入同一入口。
- 保留开工前 `docs/STATUS.md` 和 `docs/plans/youtube-interface.md` 的用户编辑，提交时单独暂存本功能的文档改动。提交留在本地。

## 4. 分步执行清单

- [x] 核对现有频道名称模块及公共 Chrome 启动，真实页面确认弹窗、标题和正文结构。
- [x] 用户确认支持能够打开同一原生信息弹窗且可验证频道归属的频道子页，其余设计确认。
- [x] 实现独立说明 UI 和后台处理器，完成授权、取消、缓存与局部加载接线，随本文件的归档提交 `feat: translate YouTube channel descriptions on demand`。
- [x] 加入后台与 Chrome 回归，覆盖默认原文、按钮底部对齐与焦点、缓存分隔、正文安全、失败重试、弹窗与 SPA 竞争、静音及相邻频道名称功能。用实际弹窗核对 Dingo Music 和 Google Japan，使用合成模型响应。
- [x] `bash scripts/verify-fast.sh`、本机 Prettier 3.9.10 全范围检查、Chrome 说明专项与完整模拟套件通过。组合命令的 npx 步骤遇到注册表 DNS 失败。
- [x] 同步 `README.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md`，归档本计划。

## 5. 交接备注

- 开工基线为 `e3997ff`。在基线运行 `bash scripts/verify-fast.sh`（19 个 Node 测试入口）、本机 Prettier 3.9.10 全范围检查、Chrome `--channel-name-only` 和 `--shorts-comments-only` 均通过。两个 Chrome 专项验证了启动静音及刷新、同文档导航、Shorts 切换和视频节点替换后的静音。组合命令的 npx 步骤因 npm 注册表不可达失败，已用同版本本机 CLI 补跑。
- Dingo Music「视频」和 Google Japan「Shorts」已在真实弹窗验证原位切换和关闭重开，使用合成模型响应。Dingo Music 的 2 倍像素密度截图核对两段文字的最低着色像素在同一行。真实 DeepSeek 和登录后 DOM 变体待验收。
- 续接从身份读取器、频道名称内容和后台模块、视频简介文本方案及公共 Chrome 入口开始。
