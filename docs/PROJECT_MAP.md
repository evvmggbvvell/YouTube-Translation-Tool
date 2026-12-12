# YTT 项目地图

本扩展可从项目根目录直接加载。以 [manifest.json](../manifest.json) 为准，脚本在各执行环境内按声明顺序加载。

设置界面重构前可查阅[第一阶段工程架构审计](audits/YTT_PHASE1_ARCHITECTURE_AUDIT.md)，其中记录了共享控件边界、历史验收证据和待验证项。国际化开发基线与多语扩展规划见[国际化专项审计](audits/YTT_I18N_AUDIT.md)。

| 执行环境 | 入口 |
| --- | --- |
| YouTube 普通页 MAIN world，`document_start` | [page-bridge.js](../src/injected/page-bridge.js) 捕获原生字幕请求的响应副本并处理页面桥接 |
| YouTube 普通页 ISOLATED world，`document_start` | `src/shared/` 提供 `YTT` 模块，[content.js](../src/content/content.js) 接页面事件和消息，[subtitle-session.js](../src/content/subtitle-session.js) 管字幕会话，[player-panel-host.js](../src/content/player-panel-host.js) 管播放器设置面板宿主，其他功能按 manifest 单独加载 |
| `/live_chat*`，ISOLATED world，`document_idle` | [local-translator.js](../src/content/local-translator.js) 封装 Chrome 内置本地翻译，[live-chat-translation.js](../src/content/live-chat-translation.js) 与 `DraftComposer` 处理发送前草稿，[live-chat-receiver-translation.js](../src/content/live-chat-receiver-translation.js) 管直播与回放接收控件、候选调度和译文缓存 |
| 经典 MV3 Service Worker | [service-worker.js](../src/background/service-worker.js) 以 `importScripts` 加载共享模块、DeepSeek 和缓存 |
| 扩展文档 | 唯一正式设置页为 `src/settings/settings.html`，旧地址 `src/settings/legacy-settings.html` 在当前标签跳转，旧界面与脚本不加载；播放器 iframe 使用 `src/panel/panel.html` |

执行环境定位见 [README 开发者指南](../README.md#开发者执行环境定位)。[共享诊断模块](../src/shared/debug-context.js) 在扩展隔离世界、扩展文档与 Worker 提供 `YTT.debug.context()`。聊天入口复用接收模块的 `readLiveContext()`，播放器 iframe 标识由宿主创建时设置。

## 按任务查找

表中的 Node 测试从项目根目录以 `node tests/<文件名>` 运行。文中的 Chrome 指[同一个模拟页面入口](#chrome-模拟页面)。未带目录的源码名按负责模块定位；同名的前后台模块使用完整路径。先读公开接口，内部函数仅用于实现排查。

| 任务 | 首读文件或符号 | 相邻依赖与针对性测试 | 接口合同 |
| --- | --- | --- | --- |
| 字幕抓取、格式或同视频换轨 | `youtube-caption-reader.js` 的 `load`、`chooseTrack`、`getTracksState`、`selectTrack`，`subtitle-parser.js` | `page-bridge.js`（含 `GET_CAPTION_TRACKS`/`SET_CAPTION_TRACK`）读取生效轨及基础轨，`subtitle-session.js` 的 `readEffectiveTrack`、`startTrackWatcher` 负责自动恢复与会话同步。运行 `caption-reader-lifecycle-tests.js`、`caption-track-identity-tests.js`、`parser-node-smoke-tests.js`、`offline-caption-cache-tests.js`。同轨自动翻译状态回归同时覆盖于 `subtitle-session-lifecycle-tests.js` 和 Chrome `--player-subtitle-only`。XML 等格式用 Chrome 或 `tests/parser-tests.html` | [读取桥](CONTRACTS.md#页面桥与面板桥) |
| 字幕会话边界、CC/导航生命周期 | `subtitle-session.js` 的公开 `start/stop/restart/scheduleStart`、`snapshot`；内部 `createSession/runSession/startCurrent/stopSession` 仅供排查 | `content.js` 负责事件接线，相邻为 `translation-controller.js`、`youtube-caption-reader.js`、`youtube-player-controls.js`。运行 `subtitle-session-lifecycle-tests.js`、`caption-reader-lifecycle-tests.js`；完整 Chrome 入口包含 `subtitle-session-browser-tests.mjs`。无需通读 content 或后台 | [会话接口](CONTRACTS.md#22b-2-当前公开接口) |
| Watch 页面识别、状态轮询与字幕动作可用性 | `content.js` 的 `getVideoId`、`runtimeStatus`、`handleNavigation`，`panel.js` 的 `refreshStatus`、`statusText`、`paintStatus` | Session 快照按当前视频过滤，Panel 读取现有 `GET_RUNTIME_STATUS`。运行 `subtitle-session-lifecycle-tests.js`、`message-routing-tests.js` 与 Chrome `--player-subtitle-only` | [会话接口](CONTRACTS.md#22b-2-当前公开接口) |
| 原生迷你播放器字幕与视频身份 | `content.js` 的 `getPlaybackVideoId` / `readMiniplayerContext`，`youtube-player-controls.js` 的 `getMiniplayerContext`，`page-bridge.js` 的 `captionVideoId` | Worker `miniplayerSubtitleRequest` 按活动文档复核授权。实际画面排版见 `subtitle-overlay.js` 的 `getMiniplayerSafeFrame`。运行 `message-routing-tests.js`、字幕生命周期与 Overlay 测试，Chrome `--miniplayer-subtitle-only` | [迷你播放器字幕合同](CONTRACTS.md#原生迷你播放器字幕) |
| 字幕位置与各播放模式字号 | `subtitle-position.js` 的 `connect`、`place` 和 `createNativePosition`，`subtitle-overlay.js` 的 `handleLayout` 和 `getMiniplayerSafeFrame` | 按播放节点复用布局观察器，独立接入原生字幕。运行 `subtitle-overlay-tests.js` 和静音 Chrome `--player-subtitle-only`、`--miniplayer-subtitle-layout-only` | [播放器字幕位置](CONTRACTS.md#播放器字幕位置) |
| 字幕 CC、seek、批次、覆盖、外部字幕或 SRT | `subtitle-session.js` 的公开 `start/stop`、`setExternalSubtitle/setExternalOffset/switchSource/clearExternalSubtitle`、`exportOriginal/exportTranslated`；`external-subtitle-parser.js` 管 SRT/VTT 解析与安全校验；`translation-controller.js` 的 `planWindow`、`buildNextBatch`、`setTimelineOffset`、`prepareLocalSourceAndCache`、`translateAllForExport/finishExport` | `content.js` 转发动作和导出回复，`panel.js` 交互与下载；相邻为 `local-translator.js`（`detectRepresentativeLanguage` 外部字幕本地代表性语种检测）、`youtube-player-controls.js`（含原生按钮复用、回退图形按钮与 `KeyC`）、`subtitle-overlay.js`、`subtitle-exporter.js`。运行 `external-subtitle-foundation-tests.js`、`local-translator-tests.js`、`subtitle-session-lifecycle-tests.js`、`translation-controller-tests.js`、`translation-id-tests.js`、`subtitle-overlay-tests.js`、`subtitle-exporter-tests.js` | [会话与导出](CONTRACTS.md#22b-2-当前公开接口) |
| 字幕后端批次、校验或重试 | [subtitle-translation.js](../src/background/subtitle-translation.js) 的公开 `createHandler` → `translateBatch`、`systemPrompt/validateResult`；内部 `requestSubtitleBatch` | Worker 负责处理器创建、消息校验、取消入口和 `apiAttempt`，字幕缓存读写与 descriptor 匹配由 `subtitle-cache.js` 提供，共享在途请求见下行。运行 `translation-id-tests.js`、`deepseek-model-tests.js`、`translation-controller-tests.js`、`offline-caption-cache-tests.js` 和 Chrome | [字幕批次](CONTRACTS.md#字幕后台批次) |
| 共享请求、订阅退出与底层中止 | [shared-translation-requests.js](../src/background/shared-translation-requests.js) 的 `createCoordinator`、`shareTranslations`、`register`、`cancel` | Worker 只创建实例和转发取消；字幕处理器注册及释放调用方、传入 descriptor revision；其他业务传入原有键及 epoch。先运行 `shared-translation-requests-tests.js`、`translation-id-tests.js`，再运行 Chrome `--subtitle-cache-only`（真实 IDB 的代次、取消、配额及重启断言）和完整 Chrome | [订阅与取消](CONTRACTS.md#字幕后台批次) |
| 原生时间轴、文字稿或章节 | `native-panel-translation.js` 的 `matchCues`、`NativePanelTranslation` | `subtitle-session.js` 的公开 `getSubtitles/start` 与内部 `subtitleDemand`；`content.js` 的 `panelSubtitleDemand` 接线，后台 `title-translation.js` 的 `translateChapterTitles`。运行 `native-panel-translation-tests.js`，跨入口改动加 Chrome | [字幕需求与身份](CONTRACTS.md#会话和页面身份) |
| 标题检测、覆盖、调试或缓存恢复（含搜索结果、首页/我的/订阅页/频道首页/观看记录 Shorts、下载内容） | `title-detector.js`、`video-title-translation.js` 的 `restoreCached`、`translateLoaded`、`lastDiagnostics`、`exportDiagnostics` | `utils.js` 的 `videoTitleRoute`、`youtubeShortsId`，`title-debug.js`、`title-registry.js`。`refreshUILanguage` 切语时仅更新已有标题切换标签。运行 `title-detector-tests.js`、`title-translation-tests.js`、`message-routing-tests.js` 和 Chrome `--shorts-list-titles-only`、`--search-results-only`、`--radio-title-only` | [标题处理器](CONTRACTS.md#视频播放列表与章节标题处理器) |
| 迷你播放器及队列标题 | `title-detector.js` 识别信息栏、选中行与 `[within-miniplayer]` 队列行，`video-title-translation.js` 在现有观察器中优先恢复新插入队列行的内存译文，其余恢复沿用逐帧调度 | [MAIN 页面桥](../src/injected/page-bridge.js) 只读当前播放器身份与原标题。公共 Chrome 入口 `--miniplayer-titles-only` 覆盖重建后的微任务与首帧采样、滚动裁剪、原文回写、行复用、缓存、不同步换片、SPA 及普通 Watch 回归 | [标题处理器](CONTRACTS.md#视频播放列表与章节标题处理器) |
| 视频与播放列表标题后台翻译 | [标题处理器](../src/background/title-translation.js) 的 `createHandlers`、`translateVideoTitles`、`translateChapterTitles`、`validateResults`、`validateVideoTitleResults` | 设置核对、缓存和提示词见同模块内部 `translateTitles`，请求适配见 Worker 的 `apiAttempt`。运行 `title-translation-tests.js`、`api-key-boundary-tests.js`、`message-routing-tests.js` 和 Chrome | [标题处理器](CONTRACTS.md#视频播放列表与章节标题处理器) |
| 视频简介、Shorts 播放页说明、原文切换、顶部收起 | [内容模块](../src/content/video-description-translation.js) 的 `translateLoaded`、`translateSearchPreviews`，内部 `reconcile`、`reconcileShorts` 和 `renderControls`，文案刷新入口为 `refreshUiLanguage` | 简介样式见 [video-description-translation.css](../src/content/video-description-translation.css)，悬浮按钮并列调度，设置页持久保存。运行 `message-routing-tests.js` 和 Chrome `--shorts-description-only`、`--description-only` | [视频简介](CONTRACTS.md#视频简介与快捷收起) |
| 简介分批、缓存和授权 | [后台简介处理器](../src/background/video-description-translation.js) 的 `createHandler`、`getSettings` | Worker 校验实际播放页、转发取消，`apiAttempt` 承载模型请求。运行 [Node 简介测试](../tests/video-description-translation-tests.js)、`message-routing-tests.js` 和 Chrome | [视频简介](CONTRACTS.md#视频简介与快捷收起) |
| 频道首页播放列表模块、独立播放列表简介与共用切换 | [标题检测](../src/content/title-detector.js) 的 `playlistUnit`、[标题翻译](../src/content/video-title-translation.js) 的 `PlaylistTranslationToggle`、[简介翻译](../src/content/video-description-translation.js) 的 `translatePlaylistDescriptions` | [悬浮按钮](../src/content/page-translation-button.js) 并列调度标题和简介。运行 `message-routing-tests.js`、`video-description-translation-tests.js` 和 Chrome `--playlist-description-only`。有限实站检查用 `--playlist-description-live`，模型响应由测试本地模拟 | [播放列表简介](CONTRACTS.md#播放列表简介与共用切换) |
| 普通 Watch 简介播放器全文与挂载 | [页面桥](../src/injected/page-bridge.js) 的 `replyDescriptionSource`，[内容模块](../src/content/video-description-translation.js) 的 `probeWatchSource`、`currentSource`、`alignWatchText` 和 `renderWatch` | 内容模块持有全文任务、原译文意图和当前访问的补齐操作；`alignWatchText` 验证正文范围、频道卡片及外链的实际目标，`translateLoaded` 返回当前呈现结果，悬浮按钮显示补齐终态。运行 [Chrome 简介回归](../tests/video-description-browser-tests.mjs) 所在入口的 `--description-only`，覆盖真实诊断截断长度、收起期间同帧节点替换、逐帧呈现、请求数、恢复与实际写入数 | [视频简介](CONTRACTS.md#视频简介与快捷收起) |
| 普通 Watch 简介诊断 | [诊断会话与导出](../src/content/watch-description-diagnostics.js)、[操作步骤](../README.md#普通-watch-简介专项诊断) | 页面桥单独返回播放器摘要，悬浮按钮记录反馈归属，Worker 按文档回传后台批次和缓存元数据。报告汇总首个全文请求、首次展开与 DOM 写入。验证 `message-routing-tests.js`、`video-description-translation-tests.js` 和 Chrome `--description-only` | [专项诊断合同](CONTRACTS.md#普通-watch-简介专项诊断) |
| 频道名称入口、身份和译文 | [频道内容模块](../src/content/channel-name-translation.js) 的 `locate`、`reconcile`、`toggle`，[频道样式](../src/content/channel-name-translation.css) | [频道身份读取器](../src/injected/youtube-channel-identity.js) 在 MAIN 读取当前 browse 响应，`Utils.channelNameRoute` 供内容端及 Worker 校验。运行 [频道 Chrome 专项](../tests/channel-name-browser-tests.mjs) | [频道名称](CONTRACTS.md#频道名称按需翻译) |
| 频道名称提示词、缓存及授权 | [后台频道处理器](../src/background/channel-name-translation.js) 的 `createHandler` | Worker 校验实际标签页和字段，复用 `apiAttempt`、共享订阅与 IndexedDB。运行 [消息授权测试](../tests/message-routing-tests.js) 和 Chrome `--channel-name-only` | [频道名称](CONTRACTS.md#频道名称按需翻译) |
| 频道信息弹窗、说明入口和原位切换 | [说明内容模块](../src/content/channel-description-translation.js) 的 `locate`、`reconcile`、`toggle` 和[说明样式](../src/content/channel-description-translation.css) | [频道身份读取器](../src/injected/youtube-channel-identity.js) 核对当前原生说明面板目标。运行 [Chrome 说明专项](../tests/channel-description-browser-tests.mjs) 或用公共入口 `--channel-text-i18n-only` 合并复验频道名称和说明的文案与错误刷新 | [频道说明](CONTRACTS.md#频道说明按需翻译) |
| 频道说明提示词、分批、缓存及授权 | [后台说明处理器](../src/background/channel-description-translation.js) 的 `createHandler` | Worker 检查频道标签路由、稳定 Channel ID 和授权字段。运行 [Node 说明专项](../tests/channel-description-translation-tests.js)、`message-routing-tests.js` 和 Chrome `--channel-description-only` | [频道说明](CONTRACTS.md#频道说明按需翻译) |
| 帖文正文、链接或折叠 | `src/content/community-post-translation.js` 的 `readBody`、`syncView`、`translateLoaded` | [帖子后台处理器](../src/background/community-post-translation.js) 管缓存键和占位符校验，`refreshUILanguage` 更新现有控件文案，路由使用 `YTT.Utils.communityPostRoute`（涵盖社区、频道首页与搜索结果）。样式见 `comment-translation.css`。运行 `api-key-boundary-tests.js`、`message-routing-tests.js` 和 Chrome `--channel-home-posts-only`、`--search-results-only` | [帖子处理器](CONTRACTS.md#评论阅读与社区帖子处理器) |
| 播放页、Shorts 和具体帖子的评论及回复阅读翻译 | `src/content/comment-translation.js` 的 `translateLoaded`、`viewportCandidates`、`collectShortsBatch`、`pump` | `YTT.Utils.commentRoute` 提供 Shorts 路由。评论模块确认展开面板和链接中的视频归属，掌管每轮额度及懒加载续接，`refreshUILanguage` 更新现有控件文案，悬浮按钮展示进度，Worker 核对当前 tab 路由。[评论后台处理器](../src/background/comment-translation.js) 管评论语种和缓存范围。样式见 `comment-translation.css`。运行 `message-routing-tests.js`、`api-key-boundary-tests.js` 和 Chrome `--shorts-comments-only` | [评论处理器](CONTRACTS.md#评论阅读与社区帖子处理器) |
| 草稿原文校验与模型选择 | [后台草稿处理器](../src/background/composer-draft.js) 的 `createHandler` → `translateComposerDraft` | Worker 创建处理器，`contentRequest/chatRequest` 通过授权后调用；上限和默认模型见 `src/shared/constants.js`。提示词、请求和响应校验见 Worker 的 `requestComment`。运行 `api-key-boundary-tests.js` 和 Chrome | [草稿处理器](CONTRACTS.md#草稿翻译处理器) |
| 评论及回复的发送前翻译 | `comment-composer-translation.js`、`comment-composer-translation.css`、`draft-composer.js` | 将控件融入原生 `#footer` 与输入区下方，评论控制器管理翻译、受控填入/恢复和译文末尾复制反馈；`DraftComposer` 提供单次指令和原生编辑操作；消息入口为 Worker 的 `contentRequest` 中的 `TRANSLATE_COMMENT_DRAFT`（可选 `customPrompt`）。运行 `comment-composer-tests.js`、`gemini-phase-two-tests.js`，以及 Chrome `--comment-composer-prompt-only`、`--comment-editor-only`、`--community-comment-editor-only` 或 `--comment-composer-only`（含直播回归） | [草稿边界](CONTRACTS.md#草稿翻译处理器) |
| 直播聊天发送前翻译 | `live-chat-translation.js` 的 `chatContextAdapter`、`createComposer`，`live-chat-translation.css` | 原生表情按钮左侧入口，输入区下方面板与表情互斥。当前房间和编辑器内管理预览、受控替换/恢复及单次自定义指令（本地翻译隐藏）。语言选择器与复制反馈复用 `DraftComposer.createLanguageSelector`、`createCopyFeedback` 及 `comment-composer-translation.css`。译文行在操作栏上方，右侧主操作在 `syncLayout` 中优先对齐可见发送按钮，其次对齐爱心。其余接线沿用共享草稿与指令组件及 Worker 的 `chatRequest`。运行 `message-routing-tests.js`、`gemini-phase-two-tests.js`、`live-chat-browser-tests.mjs` 的 Chrome `--live-chat-prompt-only`、`--live-chat-draft-only` 及 `--comment-composer-only` | [草稿契约](CONTRACTS.md#草稿翻译处理器) |
| 直播与回放接收翻译 | [live-chat-receiver-translation.js](../src/content/live-chat-receiver-translation.js) 的 `translateVisibleMessages`、`enqueueMessageItem`、`reconcile`、`stopAndReset`，[local-translator.js](../src/content/local-translator.js) 的 `translateText` | 实时和回放顶部共用圆形文A自动开关，样式在 `live-chat-translation.css`，提示用 `ui-language.js`。Worker 的 `chatRequest` 校验 `GET_LIVE_CHAT_TRANSLATION_SETTINGS` / `SAVE_LIVE_CHAT_TRANSLATION_SETTINGS`，临时开关按 tab 和直播间匹配，目标语言、默认开关和自动间隔在独立设置保存。运行 `local-translator-tests.js`、`message-routing-tests.js` 和 Chrome `--live-chat-only`，覆盖候选与队列上限、LRU、回放和设置重启持久性。用 `--live-chat-header-only` 测量原生高度、主题、窄宽、缩放和按钮状态 | [直播实时聊天翻译](CONTRACTS.md#直播实时聊天本地翻译) |
| 直播与回放前台资格 | `src/background/live-chat-foreground.js`、接收模块的 `syncAutoTimer` | Worker 监听标签页活动和窗口焦点，经直播授权路由返回临时资格并在传输前复核。聊天文档结合页面和容器可见性管理定时器。运行 `live-chat-cloud-tests.js`、`message-routing-tests.js` 和两项直播 Chrome 专项 | [直播前台运行](CONTRACTS.md#直播实时聊天本地翻译) |
| 直播接收云端引擎、协议与准入 | `src/content/live-chat-cloud-receiver.js`、`src/background/live-chat-cloud-translation.js`、`src/background/live-chat-cloud-admission.js` | `src/shared/live-chat-cloud-protocol.js` 定义批限与正文。前端使用接收模块队列和缓存，Worker 通过既有 `chatRequest`、共享租约与服务商隔离退避经 `dispatchCloud` / `deepseek.js` 授权及出站（支持 DeepSeek 与三个 Gemini 模型）。运行 `live-chat-cloud-tests.js`、`gemini-phase-three-tests.js`、Chrome `--live-cloud-only` | [直播多引擎](CONTRACTS.md#直播接收多引擎与云端任务) |
| 新版设置页发送前自定义指令 | `src/settings/settings.js`、`settings.html`、`src/shared/constants.js` 的 `resolveComposerEngine` | 设置页与后台草稿处理器共用实际模型解析，跟随存储变化调整输入框可用性。运行 Chrome `--composer-prompt-settings-only` | [草稿契约](CONTRACTS.md#草稿翻译处理器) |
| 新版设置页缓存与数据管理 | `src/settings/settings.js`、`settings.html`、`src/shared/ui-language.js` | 存储变更同步缓存配置，数据页可见时运行统计轮询。清理沿用 Worker 消息，状态与反馈由 settings 页管理。运行公共 Chrome 入口 `--cache-management-settings-only` | [持久缓存](CONTRACTS.md#持久缓存) |
| 新版设置页历史模型回显 | `src/settings/settings.js` 的 `selectGlobalModel`、`src/shared/constants.js` 的 `normalizeGlobalModelId` | 与后台配置解析共用注册表和默认值。运行 `background-settings-tests.js`、静音 Chrome `--composer-prompt-settings-only` | [翻译引擎调度](CONTRACTS.md#翻译引擎调度与本地任务) |
| 新版设置页直显与开发者工具导航 | `src/settings/settings.html`、`settings.js` 的 `SUBPAGE_PARENTS` | 模型、扫描间隔、批次上限和缓存策略直接可见。开发者工具从数据页进入并返回，复用原日志操作。合并回归用公共 Chrome 入口 `--settings-2a-only` | [Chrome 工具栏与独立设置](CONTRACTS.md#chrome-工具栏与独立设置) |
| 新版设置界面语言、独立语言包与安装初始化 | `src/settings/settings.html`、`src/shared/ui-language.js`、`src/shared/utils.js`、`src/locales/zh-CN.json`、`src/background/settings.js` 的 `initializeInstalledLanguages` | 十二语译文位于 `src/locales/`（每语 618 个规范语义 Key）并经 `manifest.json` 受限开放；`ui-language.js` 提供按需 `load`/`isLoaded`/`status`、`setLocale`、内存缓存、竞态保护、`legacyAliases` 兼容映射与 `data-i18n*` 显式绑定；`utils.js` 的 `localTranslationError`/`languageLabel` 提供同步本地错误文案与多子标签/未知语言安全回退；Worker 首次安装各自匹配界面与全局目标语言，恢复默认沿用相同目标语匹配。运行 `scripts/check-i18n.js`、`ui-source-tests.js`、`message-routing-tests.js` 与静音 Chrome `--settings-select-only`、`--shared-subtitle-settings-only`、`--settings-2f-only`、`--live-global-language-only` | [界面国际化与语义 Key 合同](CONTRACTS.md#界面国际化与语义-key-合同) |
| 阿拉伯语基础方向与十二语切换 | `src/shared/ui-language.js`、新版设置、播放器面板、悬浮按钮、发送前与聊天反馈 | 扩展文档由既有绑定更新 `lang/dir`；YouTube 只更新 YTT 自有文本。技术字段方向隔离，字幕坐标和悬浮定位沿用物理方向。静音 Chrome `--twelve-interface-languages-only`、`--comment-composer-i18n-only`、`--live-global-language-only`、`--live-chat-prompt-only` | [界面国际化与语义 Key 合同](CONTRACTS.md#界面国际化与语义-key-合同) |
| Chrome 扩展元信息与打包 | `manifest.json`、`LICENSE`、`_locales/<chrome-locale>/messages.json`、`scripts/release.py` | Chrome 自行解析扩展名称、描述及工具栏标题。发布白名单同时包含根目录 `LICENSE`、YTT 界面资源和 Chrome 元信息；`scripts/check-i18n.js` 核对两套资源及开放范围 | [界面国际化与语义 Key 合同](CONTRACTS.md#界面国际化与语义-key-合同) |
| through GitHub 更新 | [更新管理器](../src/background/update-manager.js)、[渠道配置](../src/shared/release-config.js)、[关于页控制器](../src/settings/about-updates.js) | Worker 管理匿名检查、闹钟、缓存和原生下载。关于页展示状态和更新，不介入翻译路径。运行 `update-manager-tests.js`、`message-routing-tests.js`、静音 Chrome `--release-updates-only` 与 `python3 tests/release-tests.py` | [扩展发布与更新](CONTRACTS.md#扩展发布与更新) |
| 新版设置页视觉层级 | `src/settings/settings.css` 的 `is-child-row` 与独立字幕外观子组，`settings.html` 的关于页 | 以缩进和留白表达父子层级。侧栏的 through 字标使用 [本地 Manrope](../src/settings/assets/Manrope-SemiBold.ttf)，关于页使用 [品牌 SVG](../icons/icon.svg)。通过公共静音 Chrome `--settings-2f-only` 检查双布局、合并区块和关于页 | [Chrome 工具栏与独立设置](CONTRACTS.md#chrome-工具栏与独立设置) |
| 独立设置页粗体文本 | `src/settings/settings.html`、`settings.css`、`settings.js` | 通用页主题下方开关，沿用偏好持久化及跨标签同步。用静音 Chrome `--settings-2f-only` 与 `--reset-settings-only` 验证 | [独立设置合同](CONTRACTS.md#chrome-工具栏与独立设置) |
| 新版设置页双布局 | `src/settings/settings.html`、`settings.css`、`settings.js` 的 `renderSettingsLayout` | 通用页开关即时生效，沿用共享偏好写入及跨标签同步；恢复默认回到紧凑布局。运行 `ui-source-tests.js` 和公共静音 Chrome `--settings-2b-only` | [Chrome 工具栏与独立设置](CONTRACTS.md#chrome-工具栏与独立设置) |
| 新版设置危险操作确认 | `src/settings/settings.html` 的 dialog 与 `src/settings/settings.js` 的 `openDangerousAction` | 页面持有一次确认的回调，凭据、清理与复位继续走各自的原处理器。自定义字体通过新版宿主回调接入共享字体管理器。通过公共静音 Chrome `--settings-2d-only` 验证 | [危险操作确认](CONTRACTS.md#新版设置危险操作确认) |
| 一键恢复默认设置 | 新版「数据与管理」主页面底部入口、[后台设置](../src/background/settings.js) 的 `resetDefaults`、[共享写入锁](../src/shared/settings-writes.js) | Worker 通过可信顶层设置页路由授权。普通偏好按白名单批量复位，通过现有存储变更通知同步。运行 [消息路由](../tests/message-routing-tests.js) 与 Chrome `--settings-2e-only`、`--reset-settings-only` 的 [恢复专项](../tests/reset-settings-browser-tests.mjs) | [恢复设置合同](CONTRACTS.md#恢复默认设置) |
| 独立设置入口 | Worker 的 `openSettings`、`manifest.json` 的 `action` / `options_ui`、`panel.js` 的 `openSettings` 按钮 | 工具栏和播放器面板共用 Worker 的打开与聚焦流程，扩展选项由 Chrome 打开，旧地址直接转至新版。运行 `message-routing-tests.js`、`ui-source-tests.js` 和 Chrome `--settings-entry-retirement-only` | [Chrome 工具栏与独立设置](CONTRACTS.md#chrome-工具栏与独立设置) |
| 多引擎选择、文档推理与取消 | `src/background/translation-engines.js`、`src/background/chrome-local-dispatch.js`、`src/content/chrome-local-executor.js` | Worker 现有授权后分派，扩展级云端并发槽位（DeepSeek + Gemini 共享上限），ISOLATED 端限容推理。共享 `src/shared/local-translation-protocol.js` 校验批次与结构。运行 `chrome-local-dispatch-tests.js`、`gemini-phase-one-tests.js`、Chrome `--local-engine-only` 和场景专项 | [翻译引擎调度](CONTRACTS.md#翻译引擎调度与本地任务) |
| 云端翻译的专有名词忠实规则 | `src/shared/constants.js` 的 `TRANSLATION_FIDELITY_INSTRUCTION` | Worker 的 `apiAttempt`、`requestComment` 和 `src/background/live-chat-cloud-translation.js` 的 `systemPrompt` 组装系统提示词。运行 `deepseek-model-tests.js`、`gemini-phase-two-tests.js`、`gemini-phase-three-tests.js` 和 `live-chat-cloud-tests.js` | [翻译引擎调度](CONTRACTS.md#翻译引擎调度与本地任务) |
| Gemini 原生 REST 适配与独立凭据 | [gemini.js](../src/background/gemini.js) 的 `apiKeyStatus`、`updateApiKey`、`translate`、`testConnection` | 独立管理 `geminiApiKey`（`TRUSTED_CONTEXTS`）与 `yttGeminiBudget`，经 `translation-engines.js` 共享云端并发上限，Worker `settingsRequest` 路由 `PROVIDER_*` 凭据与测试消息，覆盖全部常规场景。运行 `gemini-phase-one-tests.js`、`gemini-phase-two-tests.js`、`message-routing-tests.js`、`ui-source-tests.js` | [设置、凭据与模型请求](CONTRACTS.md#设置凭据与模型请求) |
| Chrome 通用本地翻译基础 | `local-translator.js` 的 `createEngine`、`translateGeneral` | 复用浏览器 API 与语言对探查。通用实例供串行宿主使用，调用方持有任务取消与空闲回收。运行 `local-translator-tests.js` | [通用本地翻译](CONTRACTS.md#通用-chrome-本地翻译基础) |
| 新版翻译服务商与语言包入口 | `src/settings/settings.html`、`settings.css` 与 `settings.js` 的 `refreshKey`、`refreshGeminiKey` | 翻译服务页内通过折叠区访问三家服务商的配置（统一使用右侧细线旋转 SVG 折角与隐藏原生标记），[语言包管理器](../src/settings/local-resources.js) 以英语（`en`）为中转调用 `Translator.availability()` / `Translator.create()`，在折叠头实时显示已就绪语言计数，上方展示只读内置英语及已就绪单语言胶囊与唯一外链 SVG 卸载管理入口 `openChromeLanguagePacks`，下方提供带清空按钮的搜索过滤、`<bdi>` 原语名方向隔离、6 项折叠展开与原地一键安装进度/重试及不支持降级。错误入口在 `chrome-local-executor.js`，`service-worker.js` 的 `openLocalResources` 路由至设置文档并优先置顶相关语言。专项 `ui-source-tests.js`、`local-translator-tests.js`、`message-routing-tests.js`、静音 Chrome `--local-resources-only`、`--extension-entry-only`、`--settings-entry-retirement-only`、`--settings-2f-only` | [Chrome 工具栏与独立设置](CONTRACTS.md#chrome-工具栏与独立设置) |
| 悬浮按钮（含直播观看页）、淡化、主题、功能分发与反馈 | [page-translation-button.js](../src/content/page-translation-button.js) 的 `renderPosition`、`resetIdleTimer`、`watchTheme`、`translatePage` | `settings.html` / `settings.js` 保存开关，Worker 的 `runtimeSettings` 与 `SETTINGS_UPDATED` 接通设置；`utils.js` 提供主题判断和路由，按钮通过 `summarize` 聚合结果并复用 `YTT.UILanguage` 原地重绘简洁反馈，场景模块继续负责翻译。运行 `ui-source-tests.js`、`message-routing-tests.js` 和公共静音 Chrome `--floating-button-i18n-only` | [悬浮按钮设置](CONTRACTS.md#悬浮翻译按钮) |
| 首页和侧边栏 Shorts 隐藏、播放器原生设置菜单完整展开 | [youtube-interface.js](../src/content/youtube-interface.js) 拥有配置读取、路由标记与播放器 `.ytp-settings-menu` 一级宽度、测高与生命周期控制，[youtube-interface.css](../src/content/youtube-interface.css) 应用可逆样式、菜单展开高度与 `.ytp-panel-header` 吸顶 | [youtube-guide-shorts.js](../src/injected/youtube-guide-shorts.js) 在 MAIN 只读无 `href` 的导视命令，独立设置页保存 Shorts 布尔值；设置菜单展开全局默认生效（无开关/存储/消息）。运行 `message-routing-tests.js` 和 Chrome `--youtube-interface-only`，含原生淡入逐帧、一级摘要宽度、箭头占位及子菜单滚动 | [YouTube 界面设置](CONTRACTS.md#youtube-界面设置) |
| 播放器面板布局、透明背景、打开与关闭 | [player-panel-host.js](../src/content/player-panel-host.js) 的公开 `create` → `start/setOpen/toggle/refreshPlayer/destroy`；内部 `setPanelOpen/layoutPanel/updatePanelTheme` | `content.js` 创建宿主并接导航、打开消息和播放器更换；`youtube-player-controls.js` 发送兼容切换事件，`panel.js` 的 `connectPlayerPanel` 接收主题/显隐，报告当前视图、视口宽度与自然高度，宿主协调原生设置关闭和 YTT 首帧。两个一级菜单共用 `utils.js` 的 `playerRootMenuBounds` 及原生外框绘制判据。运行 `player-panel-host-tests.js`、`ui-source-tests.js` 和 Chrome `--player-subtitle-only`、`--page-content-panels-i18n-only`。后者核对 Watch 标题在途切语、原生面板按钮和同一 iframe 的四语辅助标题。无需通读 content | [宿主接口](CONTRACTS.md#播放器设置面板宿主21) |
| 播放器字幕翻译按钮、快捷键提示 | [youtube-player-controls.js](../src/content/youtube-player-controls.js) 的 `createButton`、`positionTooltip`、`refreshTooltip` | `subtitle-presentation.css` 定义提示，`ui-language.js` 提供文案。`content.js` 连接宿主显隐回调，按钮模块观察原生菜单。运行 `player-panel-host-tests.js` 和 Chrome `--player-subtitle-only` | [宿主接口](CONTRACTS.md#播放器设置面板宿主21) |
| 字幕位置直接调整、0～100% 坐标与保存 | `panel.js` 的共享位置控件、`subtitle-appearance.js` 的 `normalize`、[几何模块](../src/content/subtitle-position.js) 的 `place` | 位置控件向 Worker 的 `updateSubtitleAppearance` 串行提交补丁。内容页以独立定位订阅应用可见原生字幕，译文 Overlay 共用几何。运行 `subtitle-overlay-tests.js`、`player-panel-host-tests.js`、`message-routing-tests.js`、`ui-source-tests.js` 和 Chrome `--player-subtitle-only` | [位置合同](CONTRACTS.md#播放器字幕位置) |
| 字幕来源、样式、位置子页及共享设置 | [panel.html](../src/panel/panel.html) 声明 `core`、`position`、`appearance` 及插槽。[settings.js](../src/settings/settings.js) 按声明挂载控件；[panel.js](../src/panel/panel.js) 持有每根节点的设置控制器及播放器专属子页 | 与旧版共用 `panel.css`、`subtitle-appearance.js`、`ui-language.js`。共享分组、双向同步及实例销毁使用 `ui-source-tests.js` 和 Chrome `--shared-subtitle-settings-only`；字幕来源及外部字幕的播放器入口仍用 `--player-subtitle-only` | [控件复用与桥](CONTRACTS.md#页面桥与面板桥) |
| 新版字幕外观实时预览 | [subtitle-appearance-preview.js](../src/settings/subtitle-appearance-preview.js) 与新版设置页中的预览控件 | 接收共享面板的外观快照，复用 `SubtitleAppearance.style`、已安装字体加载器和四语文案。运行 `subtitle-appearance-preview-tests.js` 及公共 Chrome `--subtitle-phase4-only` | [预览合同](CONTRACTS.md#新版字幕外观实时预览) |
| 字幕字体管理 | [设置页管理](../src/settings/subtitle-font-manager.js)、[共享存储](../src/shared/subtitle-font-store.js)、[字体验证与加载](../src/shared/subtitle-fonts.js)、[后台读取与删除](../src/background/subtitle-fonts-handler.js) | 在新版字体选择器下展开管理。官方圆体与文楷均由注册表指定 YTT 固定 Release，播放器使用共享选择器。运行 `subtitle-font-manager-tests.js` 及 Chrome `--subtitle-phase4-only`。持有四个实际字体样本时可另跑 `--subtitle-fonts-only` 验证完整字体栈。 | [字体合同](CONTRACTS.md#字幕字体) |
| 普通设置默认值、规范化与读取 | [后台设置模块](../src/background/settings.js) 的 `normalizeSettings`、`getSettings`、`constants.js` 的 `normalizeCoreSubtitleSettings` | 默认值和允许值见 `src/shared/constants.js`（含 `DEFAULT_SETTINGS_UI_PREFERENCES`）。Worker 的 `runtimeSettings`、`getPostSettings`、`getVideoTitleSettings` 负责各自的响应。运行 `background-settings-tests.js`，跨入口改动加 Chrome | [设置读取](CONTRACTS.md#设置凭据与模型请求) |
| 消息发送方身份、分发顺序与响应通道 | [message-router.js](../src/background/message-router.js) 的 `createListener`、[授权矩阵](CONTRACTS.md#后台消息授权矩阵) | Worker 注册唯一监听器并传入四个分发函数。运行 `message-routing-tests.js` 和 Chrome | [路由授权](CONTRACTS.md#加载与消息授权) |
| 消息字段、当前页面路由或处理器接入 | `service-worker.js` 的 `contentRequestFields`、`contentRequest`、`chatRequest`、`panelRequest`、`settingsRequest` | 对照 `messages.js` 和发送端。运行 `message-routing-tests.js`、`api-key-boundary-tests.js` 和对应业务测试 | [消息约束](CONTRACTS.md#加载与消息授权) |
| 设置广播或凭据 | `service-worker.js` 的 `chrome.storage.onChanged`、`settingsRequest`、`deepseek.js` | 运行 `api-key-boundary-tests.js`、`ui-source-tests.js`，跨入口改动加 Chrome | [凭据边界](CONTRACTS.md#设置凭据与模型请求) |
| 模型请求、结果合同或日志 | `service-worker.js` 的 `requestComment`、`apiAttempt`、`appendLog`；字幕 `translateBatch` 由 `subtitle-translation.js` 的 `createHandler` 返回 | Worker 创建字幕处理器并在 `contentRequest` 分发；`deepseek.js` 管模型请求与凭据，相邻为 `utils.js` 的 `validateTranslations`、`logger.js`。运行 `deepseek-model-tests.js`、`translation-id-tests.js`、`api-key-boundary-tests.js` | [模型请求](CONTRACTS.md#设置凭据与模型请求) |
| 字幕缓存业务键、descriptor、旧数据迁移与离线时间轴 | [subtitle-cache.js](../src/background/subtitle-cache.js) 的 `descriptorKey`、`matchesDescriptor`、`safeCaptionData`、`createAdapter` | 适配器管理字幕读写、合并、删除、迁移与旧 local 清理；Worker 只接线及广播。先运行 `subtitle-cache-tests.js`、`translation-id-tests.js`、`offline-caption-cache-tests.js`，再运行 Chrome `--subtitle-cache-only` 的 [历史键、迁移恢复、并发及重启测试](../tests/subtitle-cache-race-browser-tests.mjs) | [字幕适配器](CONTRACTS.md#持久缓存) |
| 新版译文缓存管理 | [新版设置页](../src/settings/settings.js) 的用量轮询与危险操作，[字幕缓存适配器](../src/background/subtitle-cache.js) 的 `cacheManagementUsage`、`clearTranslationCache` | 数据页单一容量条及两类明细，错误时保留已知数据。全部清理共用 IDB 事务并分报早期 local 清理；统一为一个全量清理入口（保留底层分类清理接口）。运行 `external-subtitle-foundation-tests.js` 和 Chrome `--cache-management-phase5-only`。 | [持久缓存](CONTRACTS.md#持久缓存) |
| 外部字幕资料库 | [新版资料库控制器](../src/settings/external-subtitle-library.js)、[外部字幕存储](../src/background/external-subtitle-store.js) | 新版「数据与管理」按需显示文件与视频关联，删除通过可信设置页消息和 2D 确认。运行 `external-subtitle-foundation-tests.js`、`message-routing-tests.js` 和 Chrome `--external-subtitle-library-only`。 | [持久缓存](CONTRACTS.md#持久缓存) |
| IndexedDB、容量、代次、外部字幕存储或缓存删除竞争 | [translation-cache.js](../src/background/translation-cache.js) 的 `write`、`remove`、`clear`、`captions`（v3 保留原仓库，增补 FIFO 索引）；[external-subtitle-store.js](../src/background/external-subtitle-store.js) 管 `external_files` / `external_bindings`（C 类）与 `external_entries` / `external_metadata`（B 类） | 字幕处理器和缓存适配器捕获写入代次，IDB 层核对代次并在同一事务跨类裁剪。共享请求协调器只传递代次。静音 Chrome `--shared-cache-capacity-only` 验证真实事务和重启。运行 `external-subtitle-foundation-tests.js`、上述字幕缓存测试与完整 Chrome | [事务与代次](CONTRACTS.md#持久缓存) |
| 命名与升级兼容 | `manifest.json`、[命名兼容约定](CONTRACTS.md#第-05-阶段命名兼容) | 运行 Chrome 和[旧版原地升级验证](#旧版原地升级验证) | [兼容标识](CONTRACTS.md#第-05-阶段命名兼容) |

## 尚未实现领域的接入定位

以下仅提供评估起点，不表示已有功能；实现后须在上方任务索引登记负责模块、接线、合同及测试。

| 未来需求 | 可复用入口与必须评估的边界 |
| --- | --- |
| 新翻译服务 | 从 Worker 的 `apiAttempt/requestComment`、`deepseek.js` 及场景处理器定位请求与结果适配。先评估凭据隔离、端点/权限、模型与设置、错误/取消/配额、缓存身份及消息兼容，不把 DeepSeek 实现当作通用服务接口；见[请求边界](CONTRACTS.md#设置凭据与模型请求)、[后台依赖方向](CONTRACTS.md#加载与调用方向) |

## 文档一致性检查

文档、模块路径或接口相关变化时运行 [check-docs.js](../scripts/check-docs.js)，无需启动浏览器、安装依赖或访问网络：

```sh
node scripts/check-docs.js
```

检查器自身变更时，另运行 `node scripts/check-docs.test.js`；用临时目录验证失效链接、错误锚点、漏登与同名模块等反例，不修改工作区文件。

- 检查 `AGENTS.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md` 中简单 Markdown 行内链接和链接定义的相对文件目标，以及 Markdown ATX 标题的章节锚点（含中文和重复标题）。跳过代码围栏中的示例链接；不检查外链。
- 检查地图行内代码中明确的源码/测试文件引用；带目录的路径按仓库根定位，简写文件名在现有源码目录及 `tests/` 中查找。模板、通配符和纯函数名不作为文件引用。
- 仅枚举 `src/background/`、`src/content/` 直属 `.js` 文件，检查是否在「按任务查找」登记；同名模块须使用完整路径或相对文件链接区分。此项能发现该范围内新增模块漏登，不证明功能描述正确，也不验证是否已接入加载。
- 不覆盖子目录或其他目录的新模块发现、任意 Markdown 语法（如 Setext/HTML 自定义锚点、嵌套括号链接）、符号存在性、职责、依赖或接口语义。公开接口和加载顺序仍须按任务核对实际源码、manifest、`importScripts` 及相关测试；检查不递归读取业务源码或历史。
- 架构边界、加载顺序、子目录登记、安全隔离与旧标识守卫由 [check-architecture.js](../scripts/check-architecture.js) 检查；国际化资源完整性、语义 Key 规范、显式绑定与登记一致性由 [check-i18n.js](../scripts/check-i18n.js) 检查（正反例单测见 [check-i18n.test.js](../scripts/check-i18n.test.js)）；双 AI 提交前统一快速门禁为 [verify-fast.sh](../scripts/verify-fast.sh)（运行 `bash scripts/verify-fast.sh`，加 `--format` 附带 Prettier 格式检查）。
- 发布命令见 [README](../README.md#安全扫描与发布)。`scripts/release.py` 扫描工作区、独立 Git 仓库及生成的 ZIP；没有首个提交的独立仓库仍执行 Git 完整性与对象扫描。

## Chrome 模拟页面

入口为 [title-detection-browser-tests.mjs](../tests/title-detection-browser-tests.mjs)：

```sh
YTT_CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node tests/title-detection-browser-tests.mjs
```

入口会加载未打包扩展、创建临时 Chrome 配置，并调用[简介回归](../tests/video-description-browser-tests.mjs)及字幕会话生命周期、帖子、评论草稿、直播和后台缓存的测试模块。`--player-subtitle-only` 测量实际视频画面边界、黑边场景落点、双语字幕盒、控制栏显隐和普通／剧院尺寸／全屏布局，复验位置保存、重置及刷新后的绘制，逐帧记录普通与全屏下两种菜单首末帧和互斥，并验证原生 CC 与译文的计算可见性、译文层失效或移除时的回退、状态轮询、SRT 确认和下载，以及字幕来源 UI、原生轨道双向同步、有原生字幕时真实 `.ytp-subtitles-button` 复用与双来源严格互斥（6 态矩阵、点击/`KeyC`、切回 YouTube 连续开关恢复）和无可用原生按钮时 `#ytt-external-captions-button` 回退方案。独立设置页用例验证共享控件的保存错误反馈。套件还验证悬浮按钮的主题、淡化、交互及重启持久化，比较重启前后的设置快照，以及设置页和普通 YouTube 顶层的消息回复、错误与无响应情况。`tests/parser-tests.html` 也在其中运行。复现启动失败可查 [状态](STATUS.md)。

执行环境专项运行 `node tests/debug-context-tests.js` 和公共 Chrome 入口的 `--debug-context-only`，覆盖 [frame 归属与面板生命周期](../tests/debug-context-browser-tests.mjs)。加 `--inspect-debug-context` 使用有界面的 Chrome，对已打开的 DevTools Console 下拉菜单单独核验。两种 Chrome 启动方式共用静音保护。

[Shorts 回归](../tests/youtube-interface-browser-tests.mjs) 可通过同一入口加 `--youtube-interface-only` 运行，覆盖两个开关、四语设置、跨标签页、SPA、动态挂载、标题识别及 Chrome 重启。

同一入口加 `--extension-entry-only` 检查设置页打开合并、焦点恢复，以及真实 Chrome 中的语言包页面跳转。工具栏事件注册另由 Node 路由测试覆盖。用 `--settings-entry-retirement-only` 单独检查新版入口、同页跳转及旧版停用、设置持久化和播放器设置按钮。

同一入口加 `--channel-name-only` 运行[频道名称专项](../tests/channel-name-browser-tests.mjs)，覆盖点击前零翻译请求、布局和主题、缓存与目标语言、身份冲突、换页取消、错误重试、节点重建及同文档和刷新静音。

同一入口加 `--channel-description-only` 运行[频道说明专项](../tests/channel-description-browser-tests.mjs)，覆盖弹窗身份、文字底边对齐、键盘焦点及主题、原位纯文本、正文保护、缓存、失败重试、多标签、弹窗重建、迟到响应和静音。

同一入口加 `--history-titles-only` 可定向复验观看记录普通视频和 Shorts 混排，覆盖原文切换按钮在标题横排与元数据之间的挂载、窄宽视口、缓存恢复、节点复用及 SPA 清理。该专项也覆盖 SPA 进入频道首页后动态新增 Shorts 和重建节点。观看记录筛选、续载、节点复用和批次上限用例也保留在完整入口。

同一入口加 `--downloads-titles-only` 可复验下载页及前置标题场景，覆盖 `list=PPSV` 视频身份、完整标题、离线缓存、前进后退、列表增删和重排、节点复用、单次额度及原文恢复。

同一入口加 `--search-results-only` 可复验搜索结果页综合翻译场景，覆盖顶部艺人/频道聚合区与 Topic 主题频道简介预览（`channel-description-preview` 缓存隔离与底部统一切换按钮）、普通视频/直播、播放列表与自动生成 Mix 身份区分、Shorts 网格与完整标题保护、横向带图社区帖子强制覆盖、原译切换、截断缓存隔离及社区页 SPA 转场、视频简介预览独立缓存与原位替换渲染稳定性、普通视频卡片底部统一切换按钮（「查看原文 / 查看译文」、零双显附加行、迟到译文遵循当前卡片状态）、广告排除、刷新零模型请求自动恢复缓存、SPA 筛选切换及全程视频静音。

同一入口加 `--shorts-comments-only` 可运行全局语言与 Shorts 评论阅读专项，覆盖历史键隔离、语言切换、旧请求迟到及按语言复用缓存，并覆盖屏幕外已加载评论、懒加载续接、名额上限、节点复用、关闭、迟到响应、显示模式、重试、历史导航及 Watch 缓存复用。完整套件同时包含 Watch 和社区评论用例。共享 Chrome 入口通过 DevTools 核对每次启动及重启的 `--mute-audio`。共享页面初始化脚本设置 `video.muted`，专项断言刷新、Watch SPA、Shorts 换视频与播放器节点替换后的静音状态。

同一入口加 `--live-global-language-only` 可用少量合成聊天消息核对实时及回放接收的全局语言、开关、旧云端请求失效、正常定时扫描、语言缓存复用、历史键及发送前语言隔离。

## 旧版原地升级验证

```sh
YTT_CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node tests/title-detection-browser-tests.mjs --upgrade-from 27aedf6
```

入口调用 [naming-upgrade-browser-tests.mjs](../tests/naming-upgrade-browser-tests.mjs)，在单独的临时 Chrome 配置中加载指定 Git 基线并写入合成数据。关闭 Chrome 后在原临时路径替换扩展文件，再用同一配置启动，验证扩展 ID、API Key 状态、设置、旧缓存命中以及模拟页面刷新后的脚本和控件。

入口、文件职责或测试路径变化时，更新对应行。持续维护以本文档、[接口约定](CONTRACTS.md)与[当前状态](STATUS.md)为准。

## 后台开发阅读范围

职责、直接依赖与状态所有权见 [后台架构基线](CONTRACTS.md#后台架构基线14d)。以下任务均无需通读整个 Worker，也无可比较的 Token 使用记录。

| 典型任务 | 优先读取 | Worker 阅读范围与边界 |
| --- | --- | --- |
| 评论翻译提示词或结果处理 | `src/background/comment-translation.js`、Worker 的 `requestComment`、`tests/api-key-boundary-tests.js` | 提示词/JSON 结果在 `requestComment` 的 comment 分支，帖子和两类草稿也复用该函数，修改公共解析需核对这三个分支及对应测试；涉及缓存结果再读评论处理器，涉及 HTTP 错误再读 `classifyHttp` |
| 字幕缓存身份或旧迁移 | `src/background/subtitle-cache.js`、合同「持久缓存」、`tests/subtitle-cache-tests.js`、`tests/subtitle-cache-race-browser-tests.mjs` | Worker 只需核对顶部适配器接线及 `contentRequest` 的 CACHE/字幕授权分支；涉及写入资格或代次再读 `subtitle-translation.js`、`translation-cache.js`；涉及前端身份生成按上表定位 |
| 共享请求取消与订阅 | `src/background/shared-translation-requests.js`、`tests/shared-translation-requests-tests.js`、`subtitle-translation.js` 的注册/释放及共享调用、`tests/translation-id-tests.js` | Worker 只需顶部唯一实例及 `CANCEL_TRANSLATION_REQUEST` 分支；传播到底层时读 `apiAttempt` 的取消监听和 `deepseek.js`；并发持久化回归读 Chrome 缓存竞争测试 |
