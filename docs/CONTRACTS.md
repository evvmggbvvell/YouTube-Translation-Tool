# YTT 接口约定

本文记跨模块行为。消息字段由发送点、接收点和测试共同定义。修改边界时更新对应小节。

## 开发者执行环境快照

- [debug-context.js](../src/shared/debug-context.js) 在每个扩展隔离世界、扩展文档或 Worker 注册一次 `YTT.debug.context()`。每次调用重新读取当前路由及适用的视口，返回冻结对象。MAIN 世界的逻辑标识 `YTT.MainBridge` 通过 Sources 中的页面桥定位，沿用原有脚本与协议。
- 固定字段为 `name`、`world`、`path`、`isTopLevel`、`isExtensionIframe`、`route`、`viewport`、`version`、`responsibility`、`supported`。动态路径使用脱敏模板，无法安全归类时路径为 `null`。Worker 的顶层关系和视口为 `null`。快照及视口均冻结，且不包含查询参数、片段、业务标识或凭据。
- 普通页沿用共享路由判定，聊天场景由接收模块现有 frame 和路由校验决定。诊断直接在调用所在环境中生成。播放器宿主在创建 iframe 时设置稳定标识 `ytt-player-panel` 并保留原 ID `ytt-settings-panel-frame`、来源校验和挂载生命周期。开发者操作见 [README](../README.md#开发者执行环境定位)。

## 加载与消息授权

- [manifest.json](../manifest.json) 决定执行 world、注入顺序与聊天子框架匹配规则。使用 `YTT` 的执行环境各自初始化模块容器。Worker 由经典脚本入口同步 `importScripts` 加载，并在顶层注册 runtime 监听器。
- [messages.js](../src/shared/messages.js) 定义消息名与错误码。只处理 `sender.id === chrome.runtime.id` 且 `type` 为字符串的消息。依次识别独立设置页、播放器面板，再尝试直播聊天路由，最后按条件回退到 YouTube 顶层路由。已识别为设置页或播放器面板的发送方只进入自己的分支。
- [message-router.js](../src/background/message-router.js) 的 `YTT.MessageRouter.createListener` 接收设置页路径和四个分发函数，返回给 Worker 唯一的 `chrome.runtime.onMessage` 入口。分发函数接收原始 `message` 和 Chrome 提供的 `sender`，返回处理结果的 Promise 或表示不处理的 `null`。路由模块管理发送方识别、分发顺序、响应通道和通用异常，Worker 仍持有各分支的请求白名单、直播归属及业务路由检查。
- 调整发送方、字段或结果时，同时核对发送方、接收方与 `message-routing-tests.js`、`api-key-boundary-tests.js`。

### 后台消息授权矩阵

| 发送方 | 身份与路由条件 |
| --- | --- |
| 独立设置页 | 扩展 origin、精确的 `src/settings/settings.html` 或 `src/settings/legacy-settings.html` URL、`frameId === 0`。旧地址跳转页不加载脚本，既有授权规则保留。 |
| 播放器面板 | 扩展 origin、精确的 `src/panel/panel.html` URL、整数 tab ID，且所属 tab 的 origin 为 `https://www.youtube.com`。按原规则没有额外的 frame ID 条件。 |
| 内嵌直播聊天 | 发送方、文档 URL 和 tab URL 都属于 YouTube 同源，文档路径为 `/live_chat` 或 `/live_chat_replay`，tab、frame ID 为整数。所属 tab 必须是有效播放页，聊天 URL 若带 `v` 必须与播放页视频一致。 |
| 独立直播聊天 | 同上校验 origin 和 tab ID。顶层文档与 tab 的聊天路径相同，两者的 `v` 一致。回放需要有效视频身份、活动文档和浏览器提供的 documentId。已知顶层请求仍可按通用 YouTube 条件回退，内嵌聊天无法进入顶层分支。 |
| 普通 YouTube 顶层 | `frameId === 0`，tab ID 为整数，发送方、文档 URL 和当前 tab URL 均属于 `https://www.youtube.com`。业务路由使用当前 `sender.tab.url`，而非可能已过时的 `sender.url`。 |

| 分支 | 可接收的请求 |
| --- | --- |
| 独立设置页 | `API_KEY_STATUS`、`SAVE_API_KEY`、`DELETE_API_KEY`、`TEST_API_CONNECTION`、`PROVIDER_API_KEY_STATUS`、`SAVE_PROVIDER_API_KEY`、`DELETE_PROVIDER_API_KEY`、`TEST_PROVIDER_CONNECTION`、`UPDATE_SUBTITLE_APPEARANCE`、`GET_DIAGNOSTIC_LOGS`、`CLEAR_DIAGNOSTIC_LOGS`、`TRANSLATION_CACHE_STATUS`、`TRANSLATION_CACHE_CLEAR`、`RESET_PAGE_TRANSLATION_BUTTON_POSITION`。全局 `RESET_DEFAULT_SETTINGS` 另限新版独立设置页。 |
| 播放器面板 | `OPEN_EXTENSION_SETTINGS`、`GET_PANEL_TAB`、`UPDATE_SUBTITLE_APPEARANCE`、`GET_RUNTIME_SETTINGS`。 |
| 直播聊天 | `GET_CHAT_COMPOSER_LANGUAGE`、`SAVE_CHAT_COMPOSER_LANGUAGE`、`TRANSLATE_CHAT_DRAFT`、`GET_LIVE_CHAT_TRANSLATION_SETTINGS`、`SAVE_LIVE_CHAT_TRANSLATION_SETTINGS`、`OPEN_EXTENSION_SETTINGS`。草稿翻译请求的视频标识需与聊天所属视频匹配。接收使用 `GET_LIVE_CHAT_FOREGROUND`、`TRANSLATE_LIVE_CHAT_RECEIVE_BATCH` 与 `CANCEL_LIVE_CHAT_RECEIVE_BATCH`，另外核对有效视频 ID、受信任的 documentId 和绑定会话。 |
| 回放聊天 | 仅支持 `GET_LIVE_CHAT_TRANSLATION_SETTINGS`、`SAVE_LIVE_CHAT_TRANSLATION_SETTINGS`、`GET_LIVE_CHAT_FOREGROUND`、`TRANSLATE_LIVE_CHAT_RECEIVE_BATCH` 和 `CANCEL_LIVE_CHAT_RECEIVE_BATCH`。 |
| YouTube 顶层：通用 | `GET_RUNTIME_SETTINGS`、`GET_SUBTITLE_APPEARANCE`、`GET_POST_SETTINGS`、`GET_COMMENT_SETTINGS`、`GET_COMMENT_COMPOSER_LANGUAGE`、`SAVE_COMMENT_COMPOSER_LANGUAGE`、`GET_VIDEO_TITLE_SETTINGS`、`GET_PAGE_TRANSLATION_BUTTON_POSITION`、`SAVE_PAGE_TRANSLATION_BUTTON_POSITION`、`APPEND_DIAGNOSTIC_LOG`。普通 YouTube 顶层还可读取 `GET_YOUTUBE_INTERFACE_SETTINGS`，聊天室路径除外。 |
| YouTube 顶层：字幕、章节与缓存 | `FETCH_YOUTUBE_CAPTIONS`、`TRANSLATE_CHAPTER_TITLES`、`TRANSLATE_SUBTITLE_BATCH`、`CACHE_GET`、`CACHE_MERGE`、`CACHE_GET_CAPTIONS`、`CACHE_DELETE_CURRENT` 需匹配当前播放视频。另有 `CANCEL_TRANSLATION_REQUEST`，按 tab、请求 ID 和会话 ID 匹配在途任务。 |
| YouTube 顶层：标题 | `TRANSLATE_VIDEO_TITLES`、`LOOKUP_VIDEO_TITLES` 使用 `videoTitleRoute` 识别首页、播放页、搜索页、订阅页、观看记录页、下载内容页、个人视频或播放列表页、频道页和播放列表。Shorts 独立播放页仅允许查询或翻译当前视频的单条标题。 |
| YouTube 顶层：视频简介 | `GET_VIDEO_DESCRIPTION_SETTINGS` 支持 Watch、Shorts 播放页和搜索结果页。`LOOKUP_VIDEO_DESCRIPTION` 与 `TRANSLATE_VIDEO_DESCRIPTION` 的完整正文需匹配当前 Watch 或 Shorts 视频。预览使用 `preview: true`，搜索结果需提供有效视频 ID，Watch 与 Shorts 播放页均需匹配当前视频。可选 `diagnostic` 字段只开放给匹配视频和文档的顶层 Watch。 |
| YouTube 顶层：频道名称 | `TRANSLATE_CHANNEL_NAME` 匹配当前频道标签或搜索结果路由键。`/channel/UC…` 直址还需匹配路径中的 Channel ID。搜索结果允许显式 `lookupOnly`。 |
| YouTube 顶层：频道说明 | `TRANSLATE_CHANNEL_DESCRIPTION` 匹配当前频道标签路由并提供有效 Channel ID，直址 ID 必须一致。搜索结果仅允许与当前路由键匹配的预览请求，Channel ID 可为空或为有效 ID，并支持显式 `lookupOnly`。 |
| YouTube 顶层：帖子与评论 | `LOOKUP_COMMUNITY_POSTS`、`TRANSLATE_COMMUNITY_POST` 需匹配当前社区、频道首页或搜索结果路由键（`YTT.Utils.communityPostRoute`）。`TRANSLATE_COMMENT` 需匹配当前 Watch 或 Shorts 视频，或匹配具体帖子。`TRANSLATE_COMMENT_DRAFT` 限当前 Watch 视频或具体帖子。视频和帖子标识互斥。 |

消息还受分支自己的字段与值校验。发送方无权或没有匹配处理器时返回 `false` 且不调用 `sendResponse`。已识别的顶层请求若字段或路由校验不通过，按原规则回复 `TRANSLATION_REQUEST_FAILED`；聊天的无效请求保持无响应，设置页的无效保存请求返回 `INVALID_API_KEY`。异步处理返回 `true` 保持通道打开，由 Promise 完成后回调一次；Promise 拒绝回复 `UNKNOWN_ERROR`。同步异常立即回复 `UNKNOWN_ERROR` 并返回 `false`。

## 后台架构基线（1.4D）

下表的文件均在 `src/background/`；共享直接依赖 `Constants`、`Messages`、`Utils` 按需使用。工厂参数是函数或服务引用，不传 Worker 可变状态表。

| 模块 | 公开接口 | 直接依赖与状态所有权 |
| --- | --- | --- |
| `service-worker.js` | 唯一 runtime 监听器；四类请求分发 | 组合下列模块及共享 Logger/SubtitleAppearance、Chrome API；持有设置页打开 Promise、外观更新串行队列、设置广播及日志存储操作；保留路由字段校验、字幕抓取和 `requestComment` / `apiAttempt` 请求适配 |
| `settings.js` | `normalizeSettings`、`getSettings` | Constants、local storage；无快照缓存，普通设置规范化与旧 model 清理；场景设置响应仍由 Worker 组装 |
| `message-router.js` | `createListener` | Messages、Chrome runtime、四个分发回调；无业务状态，识别发送方和管理响应通道，业务授权仍在 Worker |
| `composer-draft.js` | `createHandler` → 草稿函数 | local storage、文本校验、`requestComment`；无持久译文或活跃请求表 |
| `comment-translation.js` | `createHandler` → 评论函数 | 设置读取、共享校验、`requestComment`、`shareTranslations`、TranslationCache；拥有评论键与读写资格规则，无独立共享状态 |
| `community-post-translation.js` | `createHandler` → 帖子查找/翻译函数 | 帖子设置、共享校验、`requestComment`、`shareTranslations`、TranslationCache；拥有帖子键与占位符规则 |
| `title-translation.js` | `createHandlers` → `translateVideoTitles`、`translateChapterTitles`；`validateResults` | 通用设置、共享校验、`shareTranslations`、`apiAttempt`、TranslationCache；拥有三类标题输入、键、提示词及部分成功规则；无独立队列 |
| `video-description-translation.js` | `getSettings`、`createHandler` → 简介查找与翻译函数 | 简介设置、TranslationCache、协调器及 `apiAttempt`；拥有简介输入、提示词、批次、结果验证与键，无独立请求表 |
| `channel-name-translation.js` | `createHandler` → 单频道名称翻译函数 | 通用设置、TranslationCache、协调器及 `apiAttempt`。拥有频道名称输入、提示词、结果校验与缓存键 |
| `channel-description-translation.js` | `createHandler` → 频道说明翻译函数 | 通用设置、TranslationCache、协调器及 `apiAttempt`。拥有说明输入、提示词、分批、完整结果校验与缓存键 |
| `subtitle-translation.js` | `createHandler` → `translateBatch`；`systemPrompt`、`validateResult` | 校验/设置回调、SubtitleCache 接口、TranslationCache、协调器、`apiAttempt`、`serviceLog`；持有单次调用的代次、重试及订阅释放职责 |
| `shared-translation-requests.js` | `createCoordinator` → `register`、`cancel`、`shareTranslations`、`pending` | `isTranslation`、Messages；唯一实例拥有活跃订阅表和共享在途表 |
| `subtitle-cache.js` | `descriptorKey`、`matchesDescriptor`、`safeCaptionData`、`createAdapter` | `isTranslation`、TranslationCache、Utils、local storage；唯一适配器拥有迁移 Promise 与清理屏障，实例方法见「持久缓存」 |
| `translation-cache.js` | `settings`、`read`、`write`、`remove`、`captions`、`usage`、`clear`、`generation`、`revision` | Constants、local storage、IndexedDB；拥有 DB 连接、事务队列、两级代次和近期访问表 |
| `deepseek.js` | 经典脚本函数 `fetchDeepSeek`、`apiKeyStatus`、`normalizeApiKey`、`updateApiKey` 等内部凭据操作 | Messages、Constants、TranslationEngines（共享云端并发槽位）、Chrome storage、fetch；拥有凭据迁移/串行队列、底层请求控制器及预算存储操作 |
| `gemini.js` | `YTT.Gemini`：`apiKeyStatus`、`normalizeApiKey`、`updateApiKey`、`buildGenerateRequestBody`、`parseGenerateResponse`、`classifyHttp`、`fetchGemini`、`translate`、`testConnection` | Messages、Constants、TranslationEngines（共享云端并发槽位）、Chrome storage、fetch；拥有 `geminiApiKey`（`TRUSTED_CONTEXTS`）、`yttGeminiBudget` 与 `geminiRequests` 中止表 |

### 加载与调用方向

- 保持现有 `importScripts` 次序：共享脚本 → 设置/路由/处理器声明 → 协调器 → IDB → 字幕缓存 → DeepSeek。SubtitleAppearance/Constants 幂等初始化 `YTT`；路由声明时读取 Messages，IDB 声明时读取 Constants。其他业务模块在调用时查找共享服务；不必为函数声明顺序重排脚本。
- 全部脚本同步加载后，Worker 才创建协调器、缓存适配器及业务处理器，最后注册唯一消息监听器；传入的 Worker 函数声明可提升，工厂初始化不发翻译请求。DeepSeek 加载时即收紧存储并注册凭据生命周期监听，保持原顺序与边界。
- 业务层 → 协调器/缓存/请求回调；协调器不读业务设置、不调用处理器；IDB 不调用字幕适配器；适配器不调用模型。Worker `apiAttempt` 调用各业务的纯结果校验，字幕请求还调用纯提示词函数，构成明确的回调往返，不会递归进入翻译处理器或形成初始化循环。
- 未发现需要合并的碎片模块、无调用方代码或可安全统一的重复业务规则。标题/字幕的不同完整性校验、路由/业务输入校验、读前/写前开关检查各有用途。共享请求与 IDB 并发机制本阶段不改。
- 后续若要移动 `requestComment` 的多场景提示词和结果策略，应单独设计评论/帖子/两类草稿边界；`apiAttempt` 的请求封装与业务校验回调也仍有耦合。当前依赖均为显式服务引用或已记录的 `YTT` 服务查找，无需为收尾引入新框架。

## 页面桥与面板桥

- [字幕页面桥](../src/injected/page-bridge.js) 在 MAIN world 单次安装只读捕获。fetch 原样返回原始 Promise，通过独立分支读取响应副本；XHR 旁听 `loadend`，记录当时的状态和响应类型。复制失败及过期页面访问的迟到响应只影响 YTT 候选。[字幕读取器](../src/content/youtube-caption-reader.js) 在 ISOLATED world 核对来源、命名空间、请求 ID、当前视频及选中轨道。桥接数据属于 YouTube 页面输入，校验后才能使用。DeepSeek 凭据和后台特权消息留在扩展侧。
- 字幕桥以实际 `getOption("captions", "track")` 的 `translationLanguage` 等轨道信息区分生效轨和自动翻译的基础轨。自动翻译期间轨列表保留人工和 ASR 原轨，选中项为空。显式选轨重新应用原轨，确认基础身份一致且自动翻译消失后才返回成功；相同且已生效的原轨重复选择直接返回。自动恢复复用 `SET_CAPTION_TRACK`，写入前再次确认对应基础轨仍在自动翻译。含 `tlang` 的原生请求不采集响应，当前处于自动翻译时也不使用文字稿回退。
- 同一 MAIN 页面桥通过 `ytt-miniplayer-title-request` / `ytt-miniplayer-title-response` 在连接中的 `ytd-miniplayer-info-bar` 上同步提供只读播放器快照。MAIN 校验顶层 YouTube origin、目标节点和 UUID，从 `#movie_player.getVideoData()` 读取 11 位视频 ID 及不超过 500 字符的原标题。隔离世界核对事件目标、请求 ID、字段与长度，再按当前路由、标题及队列进行交叉校验。桥接值属于页面输入，不涉及后台权限、凭据或字幕会话。
- [播放器宿主](../src/content/player-panel-host.js) 与 [设置 iframe](../src/panel/panel.js) 通过 `YST_SETTINGS_PANEL` 通信，并双向核对窗口及 origin。独立设置复用 `panel.html` 的控件与 `initializeSubtitlePanel`，变更控件 ID 或面板状态需验证播放器及独立设置。
- 新版设置可导入 `data-ytt-shared-group` 标记的基本设置、位置和外观控件。重置按钮归所在分组的 `reset` 插槽。播放器的导航、状态、来源与外部字幕、导出和对话框由播放器文档持有。
- `initializeSubtitlePanel({ root, settingsPage, showSettingsError, confirmCustomFontRemoval, appearancePreview, fontManagerView })` 在指定根节点内绑定控件。同一根节点复用活动实例。实际卸载时 `destroy()` 提交待写的位置补丁，释放实例订阅、计时器、观察器与预览字体。迟到读写结果只能更新原活动实例。普通分类切换及播放器关闭保留实例，往返缓存离页时提交待写位置并保留订阅。

### 播放器设置面板宿主（2.1）

- 设置语言资源通过现有修订检查后，内容入口调用宿主和原生面板的 `refreshUILanguage()`。宿主用 `panel.pageTitle` 更新当前 iframe 的 `title`；原生面板仅更新扩展创建的按钮及 `aria-label`。生命周期、面板布局消息和原生章节状态仍沿用现有路径。

- `YTT.PlayerPanelHost.create({ canOpen, onVisibilityChange })` 创建宿主实例，`canOpen()` 返回当前页面是否允许打开。`content.js` 创建唯一生产宿主及字幕编排器实例，保留当前 URL 身份与设置；字幕会话和翻译任务归 `SubtitleSession`/Controller，不向宿主传递这些可变对象。可选的 `onVisibilityChange(open)` 在实际显隐改变并写入宿主样式后通知入口，`content.js` 据此调用按钮模块的 `refreshTooltip()`。宿主不调用字幕操作；iframe 仍通过原有 runtime/tab 消息读取状态和触发用户动作。
- 公开方法为 `start()`（幂等注册宿主事件）、`setOpen(open, restoreFocus)`、`toggle()`、`refreshPlayer()`（重新观察播放器尺寸与状态标记）、`destroy()`（关闭、移除 iframe 并解除事件，可再次 `start()`）。宿主拥有 iframe、显隐、面板高度、布局帧、主题/尺寸观察器、系统主题监听及宿主窗口/文档监听器，并在面板实际可见期间为当前 `#movie_player` 维护专属类 `ytt-settings-panel-open`（关闭、切换播放器或销毁时立即移除），配合 [subtitle-presentation.css](../src/content/subtitle-presentation.css) 隐藏 `.ytp-fullscreen-quick-actions` / `yt-player-quick-action-buttons` 而不修改原生互动控件自身状态。关闭保留同一 iframe 供重开，释放外部关闭监听、主题监听、观察器和待布局帧；销毁还移除 iframe load 及常驻监听。
- `content.js` 在原初始化位置调用 `start()`，导航到其他视频或离开播放页调用 `setOpen(false)`，收到原 `OPEN_SETTINGS_PANEL` 时调用 `setOpen(true)`，播放器更换时调用 `refreshPlayer()`。导航关闭不销毁 iframe，以保留原有控件和重开行为。宿主 `pagehide` 仍关闭面板；常驻监听随页面生命周期保留，不在 SPA 导航时重复注册。
- `manifest.json` 在 ISOLATED world 的 `content.js` 前加载宿主声明；MAIN world、经典脚本与权限不变。宿主保留 `YST_SETTINGS_PANEL`、`yst-toggle-settings-panel`、iframe 资源 URL、扩展 origin 目标及当前 iframe `contentWindow`/origin/namespace/type 校验。`panel.js` 继续拥有内部控件、对话框、轮询和输入交互，独立设置页继续复用原控件。
- 播放器首页状态行呈现当前 Watch 页资格、播放器与字幕读取阶段、翻译会话及面板操作结果。有效 Watch 页的空闲状态显示已检测到视频，按钮资格取当前页面和字幕快照。轮询拒绝旧快照，操作错误保留至后续操作结果或相关会话更换。独立设置页隐藏播放器状态与动作，并通过初始化回调复用设置页的错误提示。
- 面板布局、主题和打开行为优先读宿主；按钮事件读 `youtube-player-controls.js`，内部控件与样式读 `panel.js`、`panel.html`、`panel.css`。这些任务无需通读 `content.js`；涉及页面身份和字幕动作时才定位其直接调用点。
- 播放器 iframe 首页显示三个翻译开关、字幕来源/样式/位置入口、翻译状态及三个独立操作按钮。字幕来源、样式和位置在同一 iframe 内切页（外部字幕为字幕来源下的三级页面），返回时聚焦对应入口，重开回到首页；其中字幕来源与外部字幕页标记 `data-player-only`，独立设置页不挂载。字幕来源页独立读取与切换当前视频原生字幕轨道（不依赖 `SubtitleSession` 启动，不强制开启翻译或原生 CC），多语言时仅 YouTube 字幕列表内部滚动，确认无可用字幕时压缩为单行，并将内嵌字幕识别与语音识别字幕保留为灰色不可点击的「未来开发」入口；外部字幕三级页面本阶段仅提供未接通 UI 布局。样式页展示真实视频字幕的外观控件。旧版独立设置页挂载共享控件及自己的四语预览模板和背景选择；新版独立设置页挂载共享控件及独立的文字实时预览。播放器恢复默认保留旧版独立设置页的预览场景和已保存坐标。
- 宿主承担单层无模糊的半透明底色与圆角，直接挂载于 `#movie_player` 内并以 `position: absolute; z-index: 2300` 对齐原生 `.ytp-settings-menu` 的定位基准（优先取原生菜单底边距，回退至 `.ytp-chrome-bottom` 上沿 + 3px；最大高度按播放器实际高度扣除底边距与顶部 12px 留白计算，不以滚动后剩余可视面积压缩高度；仅当 `fullscreenElement` 不包含 `#movie_player` 时回退至 `position: fixed`）。播放器部分离开视口时保持相对位置不变并随 `#movie_player` 与页面自然裁切（无 `160×125` 人为提前关闭阈值）；当播放器缺失、尺寸归零或完全离开可视区域时自动关闭面板，滚动返回后不自动重开。播放器重建时清理任何重复的 `#ytt-settings-panel-host` 节点并重新挂载宿主。iframe 画布保持透明，通过既有 `RESIZE` 报告当前页内容高度，内部负责溢出滚动。宿主继续处理关闭后的焦点恢复、面板外点击、Esc、快捷键和全屏挂载。
- YTT 和原生设置一级菜单通过 `YTT.Utils.playerRootMenuBounds` 将外框宽度限制为 360 CSS px，按可见播放器横向空间保留两侧各 12px（极窄时缩减边距）。YTT 的 `VISIBILITY` 携带当前 `layoutSession`，iframe 的 `RESIZE` 同时回传会话、递增 `sequence`、`rootView`、测量时的 iframe 视口宽度和自然高度。宿主先按一级布局准备 iframe，收到当前会话、匹配视口宽度的一级报告后才允许显示。首份报告包含 API Key 提示的高度，聚焦随实际显示发送。iframe 的 `CLOSE` 使用同一会话，拒绝旧会话的键盘关闭。YTT 子页保留原生内联宽度参考和 280px 回退。
- 字幕来源页在既有 `RESIZE` 中携带 `sourceView`，仅此页采用原生设置菜单可解析的像素 `max-height`，并受宿主可见播放器空间约束。iframe 以固定区域加最多前五条轨道的实测高度上报；列表再按 iframe 高度扣除固定区域缩小，固定区域装不下时保留一行轨道并允许面板文档滚动。列表滚动限制在 iframe 内。首次进入时仅将视口外的选中项滚入列表；轮询替换轨道节点时恢复列表滚动位置。
- 两种菜单共用 `YTT.Utils.playerSettingsMenuIsVisible` 的绘制判据。宿主经原生设置按钮请求关闭，等待原生外框实际隐藏；仅当本次打开由原生设置切换至 YTT 时，在原生外框实际隐藏且首帧尺寸就绪后再留出 70ms 视觉间隔（期间保持 `visibility: hidden` 与 `inert = true`，不拦截点击且不触发焦点/可见回调），到期后显示已测量的 YTT 首页。普通独立打开 YTT 与 YTT 切换至原生设置均不增加额外延迟。用户触发原生设置按钮时沿用面板外点击关闭，并在捕获阶段处理键盘触发的点击。快速交替、Esc、外部关闭、导航或销毁立即取消待显定时器并撤销旧的 YTT 打开意图。宿主关闭时释放 iframe 焦点，原有键盘关闭保留按钮焦点恢复。
- YTT 播放器一级菜单六个普通行各 48px（合计 288px），内边距 8px，图标画布 24px，图标及文字分别从外框内 16px 和 64px 开始，主文字 14px / 400 / 18.2px，开关 40 × 24px。外框圆角 12px，普通行圆角 8px，单层背景 rgba(0, 0, 0, 0.6)。底部区保持 1px 分隔线、20px 状态行和 33px 操作按钮，整体高度由内容与宿主可用高度决定。
- 位置页直接显示 X/Y 滑块、数值输入与重置入口。播放器和独立设置页复用外观保存通道，离开位置页时提交待写修改，重开时读取已保存位置。
- `YouTubePlayerControls.setUILanguage` 接收运行设置的界面语言，通过共享词表更新按钮及提示。模块独占提示节点和定位帧，普通播放时挂在 body，全屏时挂在全屏元素。提示无鼠标热区，按钮离开、失焦或重建时按可见状态清理。播放器子树内可见的原生菜单和已打开的 YTT 面板会抑制提示。原生菜单通过现有播放器观察器同步，面板显隐通过宿主回调同步，关闭后按仍有效的悬停或键盘焦点恢复。原 Meta+C、Alt+C、Esc 和文本复制保护由宿主及 iframe 沿用。
- Tooltip 样式参照原生字幕按钮的实测样式。内容、定位及显示生命周期仍由 YTT 管理，页面中的原生提示节点不作为运行时依赖。

### 字幕字体

- 默认 `noto`、`system`、`serif` 保持字体映射与兼容。已安装字体使用固定官方 ID 或 `custom-<sha256>`。扩展 origin 的 `ytt-subtitle-fonts` v1 以事务存储元数据和 Blob，文件上限 64 MiB，合计上限 512 MiB。翻译缓存操作不涉及此数据库。
- 独立设置页持有用户下载、导入、行内编辑和取消操作。新版在字体选择器下提供「管理字幕字体」设置行，页内分组显示官方及自定义字体。新版宿主提供按钮和展开容器，管理器复用同一组操作和修订通知。播放器 iframe 通过限定的 `GET_SUBTITLE_FONT_CHOICES` 读取 ID、名称和顺序，据此生成可选项。通过 `subtitleFontsRevision` 通知其他文档刷新，外观选择继续写入 `subtitleAppearance`。删除由可信设置页发起并与外观更新串行，当前选择先恢复默认。
- YouTube 顶层内容脚本按顺序请求当前启用的已选字体，每段最多 256 KiB 原始数据，Base64 只用于 JSON 消息传输。预览从扩展数据库读取同一份 Blob。字体加载、失败回退与释放按渲染文档管理，沿用字幕布局检测。
- 资源韩圆体与霞鹜文楷仅在用户主动点击下载后申请 `github.com` 与 `release-assets.githubusercontent.com` 的可选权限。下载来自 [YTT 固定 Release `font-assets-v1`](https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases/tag/font-assets-v1)，请求省略凭据与 Referrer。安装须通过固定来源、长度、SHA-256、容器和 Chrome FontFace 验证。两款字体均采用 SIL OFL 1.1，附件 `LICENSE.md` 对应资源韩圆体，`OFL.txt` 对应霞鹜文楷。已安装字体沿用现有身份及本地文件。

### 播放器字幕位置

- `subtitleAppearance.positionVersion = 2`。现有 `positionX`、`positionY` 共享 0–100、0.1 步长和默认 `(50, 93)`。面板滑块、数字框、重置和旧版设置预览沿用原入口。仅用户通过现有外观更新消息保存。布局、播放模式和控件变化只更新运行时几何。
- 旧版百分比描述字幕盒在播放器内的有效移动距离。现在同一百分比既确定画面中的归一化目标，也确定字幕盒内该轴的附着点，盒起点为 `画面起点 + p × 画面尺寸 − p × 字幕盒尺寸`。居中与两端语义保留。画面填满播放器时，原先全行程 4 CSS px 留白改为最终边界约束，单轴新旧差异最多 4 CSS px。由播放器黑边造成的历史位置改以实际画面为准。边缘、字幕过大和迷你控件的临时约束只改变最终绘制，每次布局仍从原始 X/Y 计算。
- `SubtitlePosition.connect(player, video, onLayout, renderer?)` 按播放器和视频共享当前几何、ResizeObserver 和最多一个待执行的布局帧。快照持有播放器内框、视频元素、视频内容盒、原始宽高比、CSS 对象区域和实际可见画面。视频区域由 `object-fit`、`object-position`、矩形 overflow 裁剪及 `inset()` 裁剪确定。视频像素自身内嵌黑边由画面保留。实际画面填满播放器时使用同值的播放器坐标路径，其余用有效视频画面。调用方通过 `place` 求目标，再以 `toRenderer` 转到字幕包含块。Overlay 使用自己的渲染节点、盒尺寸和一次最终样式提交，选择路径无需重挂载。
- 布局资源在同一播放器及视频的渲染者间复用。窗口及全屏事件、视频元数据及尺寸、播放器和迷你容器的布局变动、矩形变化和渲染节点重挂载都会重新取样。内容端用 `createNativePosition` 管理翻译会话外的可见原生字幕定位，仅在 X/Y 有自定义值时订阅。原生默认位置由 YouTube 决定，外部字幕和活跃替代层继续控制原生显隐。位置订阅与原生 CC 开关、字幕读取及翻译请求独立。退出或换节点释放旧订阅，由最后一个订阅者离开时释放共用监听和动画帧。
- Overlay 以外框和可见字幕行内片段的合并范围定位，包含背景内边距。换行上限为缩放后有效画面宽度的 96%，内容超高先放宽至整幅画面，仍放不下时整体缩小。原生字幕使用实际字幕盒测量并平移。识屏渲染入口尚属规划，独立测试渲染层验证共用接口。
- Overlay 字号设置仍为 16–38、步长 1、默认 26。排版使用固定参考画面 960 × 540 CSS px，按 `min(有效画面宽 / 960, 有效画面高 / 540)` 一次缩放整个字幕盒。已按字号使用相对单位的描边、阴影、行高、背景内边距和圆角随盒缩放。继承原生外观时用 26 作为基准字号，并先把原生计算样式的长度转为与原生字号的比例。位置及尺寸约束以最终缩放后的盒计算。
- 兼容迁移沿用已有规则。无 `positionVersion === 2` 且含旧版 `-50～50` / `-100～40` 坐标时，旧 `(0, 0)` 迁移为 `(50, 93)`，其余按旧基准线性换算至 0–100 并保留 0.1 精度。Worker 对已有外观读写和启动钩子执行幂等升级。

## 设置、凭据与模型请求

- 普通设置和字幕外观使用 `chrome.storage.local`。Worker 广播失效通知，内容脚本重新请求相应设置。凭据相关字段仅公开 `apiKeyConfigured` 状态。播放器面板与独立设置页共用 `UPDATE_SUBTITLE_APPEARANCE` 串行字段合并队列（先归一化迁移再合并补丁）；已移除顶层网页写入通道 `SAVE_SUBTITLE_POSITION`。
- [settings.js](../src/background/settings.js) 通过 `YTT.BackgroundSettings` 提供五个普通字段的规范化。纯函数 `normalizeSettings(stored)` 从传入快照返回 `enabled`、`tokenSaving`、`bilingual`、`modelId`、`targetLanguage`。通用读取 `getSettings()` 每次取一份本地快照，若其中有旧 `model` 键则等待删除后返回该快照的规范化结果。旧键不参与模型选择。
- Worker 为运行时响应补上 `apiKeyConfigured` 和公开的 `uiLanguage`，界面语言变化沿用 `SETTINGS_UPDATED`。帖子和标题仍分别一次读取各自所需的字段，在同一快照上调用 `normalizeSettings`，并由 Worker 组装原响应。普通设置模块读取的键不包含凭据，发送方授权、业务字段解释和变更广播由 Worker 处理。
- [deepseek.js](../src/background/deepseek.js) 管理可信存储、旧凭据迁移、替换或删除时中止请求，以及固定 HTTPS 端点、拒绝重定向、预算和并发限制。诊断日志只保留经清洗的字段。缓存命中不进入模型请求预算。
- [gemini.js](../src/background/gemini.js) 独立管理 `geminiApiKey`（`chrome.storage.local` + `TRUSTED_CONTEXTS`，绝不写入 `sync` 或影响 DeepSeek 凭据）、`yttGeminiBudget` 与 `geminiRequests` 中止表；仅访问 `https://generativelanguage.googleapis.com/v1beta/models/`，使用 `x-goog-api-key` 请求头、`redirect: "error"`、`credentials: "omit"`；Gemini 3.x 按模型能力配置 `thinkingLevel`（`3.1/3.5 Flash-Lite` 为 `minimal`，`3.8 Flash` 为 `low` 并预留输出预算）且过滤 `part.thought`。`testConnection` 默认仅执行 `models.get`，仅当用户显式触发 `includeGenerationTest: true` 时才发送极短生成测试。
- [translation-engines.js](../src/background/translation-engines.js) 与 [constants.js](../src/shared/constants.js) 维护统一模型注册表（区分已注册、协议就绪 `protocolReady` 与具体场景 `supportedScenarios`）及扩展级云端总并发上限（DeepSeek + Gemini 共享全局 12 / 单标签页 6 上限）；历史预留 `openai`、`gemini`、`claude` 值保持兼容且不静默切换至付费模型。阶段三已完成三个 Gemini 模型在全部常规场景及实时/回放直播接收场景（经 `live-chat-cloud-translation.js` → `dispatchCloud`）的接入，并在设置页正式开放全局、发送前与直播接收三个层级的 Gemini 选择（保留原默认值）；`live-chat-cloud-admission.js` 共享直播并发租约（全局 2 / 单 tab 1 / 单房间 1）并按服务商隔离 `pauses`、`failures` 与 `credentialRevision`；`apiKey` 与 `geminiApiKey` 变更仅按各自服务商定向失效对应任务，不互相干扰。
- 字幕要求整批结果对齐，失败可拆批或回退原文。标题允许返回成功子集。帖文占位符的内容和顺序必须保留。评论与直播草稿各自记忆目标语言，均走发布前单文本请求，译文不进持久缓存。原生发布由用户完成，直播仅填入符合要求的空白编辑器。

### 翻译引擎调度与本地任务

- 全局 `modelId` 经共享 `normalizeGlobalModelId` 保留当前注册的具体型号及历史预留字符串 `openai`、`gemini`、`claude`。未知或非字符串值按现有规则使用 Chrome 本地翻译。裸 `gemini` 沿用不可用的历史预留状态。新版设置页通过禁用的选中项回显该状态。发送前和直播接收的 `follow-global` 继承全局解析结果；无效的独立选择按各自本地默认值解析。读取和回显无需存储迁移、凭据检查或翻译请求。

- DeepSeek 与 Gemini 的翻译请求共用 `YTT.Constants.TRANSLATION_FIDELITY_INSTRUCTION`。系统提示词要求仅在准确确认专有名词的对应关系时使用官方名称或通用译名，否则保留原文，并将翻译准确性置于流畅性之前。发送前自定义指令受该规则约束。该规则在生成新译文时生效，已有缓存继续按当前缓存身份读取。Chrome 本地翻译接口只接收正文和语言参数。
- 全局仍用 `modelId`，发送前仍用 `commentComposerModelId`。新增 `chrome-local-translator`，发送前另可选 `follow-global`。两项缺省均为 Chrome 本地翻译，预留引擎返回不可用。唯一 Key 存储、连接测试和云端请求限流保留；本地任务只走隔离文档，无凭据依赖和云端回退。
- Worker 在现有授权和场景参数校验后，向原 tab 的已验证 `sender.documentId` 发 `RUN_CHROME_LOCAL_TRANSLATION`，取消用 `CANCEL_CHROME_LOCAL_TRANSLATION`。两者仅为扩展到内容脚本的定向请求。接收方确认扩展来源、当前路径、截止时间和有界输入；Worker 测试 tab 路由、响应任务、文档、逐项 ID 与受保护结构后返回场景校验。现有 MAIN、宿主权限、存储级别和设置页模式保持。
- Worker 最多四个活跃本地批次、十六个等待批次，每文档一个活跃任务。期限涵盖队列和运行，文档执行器有同一绝对期限，Worker 重启可拒绝旧文档正在执行的请求。文档离开释放实例；导航与设置变更使旧任务无效；空闲 45 秒回收。用户激活存在时交互任务可尝试准备，字幕自动任务只使用已就绪语言对。显式重新翻译、预翻译或补全导出仍需内容脚本及执行器共同确认当前激活。现有直播接收有独立执行器和开关。
- Chrome 译文用带版本的 `chrome-local-translator-v1` 替换原缓存身份中的模型字段。已授权读写继续使用同一 IndexedDB 和两级代次。DeepSeek 既有键与迁移保留，原字幕时间轴仍按视频和轨道恢复。本地在途加入文档及 tab 路由范围。源语言来自可信字幕轨或版本化自动检测，场景原文进入键。通用返回只给真实译文缓存资格；同语或非语言原样返回，低置信和未准备返回失败。

### YouTube 界面设置

- 设置页在可信的 `chrome.storage.local` 分别保存 `hideYouTubeHomeShorts` 和 `hideYouTubeGuideShorts`，仅布尔值 `true` 启用。Worker 仅向普通 YouTube 顶层内容脚本响应 `GET_YOUTUBE_INTERFACE_SETTINGS`，请求只含 `type`；`YOUTUBE_INTERFACE_SETTINGS_CHANGED` 沿用 YouTube 标签页的失效广播。响应包含两个布尔值，翻译设置的广播与此独立。
- 页面适配器在 ISOLATED world 订阅通知并读取设置，按读取版本丢弃旧快照。首页仅在路径 `/` 与活跃的原生首页容器内应用样式。纯 Shorts 区域可整体收起，混排区仅隐藏明确的 Shorts 子项。CSS 随原生动态内容匹配，关闭开关移除对应根标记。
- 侧栏作用于原生导视项的 Shorts 入口。在 MAIN world，无 `href` 的完整导视项以 `serviceEndpoint` 的 Shorts 路径及 `reelWatchEndpoint` 识别并标记。MAIN 仅读取站点组件数据，扩展设置与特权 API 仍由扩展侧处理。标记仅用于本站显示。关闭开关或本页离开时停止导航监听和导视观察，清理标记及待处理帧，BFCache 恢复重新读取设置。
- 播放器原生设置菜单（`#movie_player .ytp-popup.ytp-settings-menu`）在普通 YouTube 顶层页面（排除 `/live_chat*`）全局默认展开，不新增设置开关、持久化键、消息协议或 MAIN world 注入。[youtube-interface.js](../src/content/youtube-interface.js) 在 ISOLATED world 由相关 DOM 变化、播放器尺寸和全屏事件在绘制前同步测量当前活跃 `.ytp-panel` 真实内容高度与 `#movie_player` 安全可用高度（扣除底部控制栏与顶部 12px 安全留白），缓存当前播放器模式（`ytp-big-mode`）下的一级主菜单展开高度作为二级子菜单上限；通过 `data-ytt-settings-menu`、`data-ytt-settings-scroll`、`data-ytt-settings-panel` 与 `--ytt-settings-menu-height` / `--ytt-settings-menu-max-height` / `--ytt-settings-icon-width` 交由 [youtube-interface.css](../src/content/youtube-interface.css) 控制高度：非滚动子菜单保留原生 `display: table`，各视图保留原生行高；滚动态将 `.ytp-panel` 设为纵向 flex 分离原生透明 `.ytp-panel-header`（零抖动）与独立隐藏滚动条的 `.ytp-panel-menu`（`display: block`，菜单项 `display: flex` 且同步图标列宽保持对齐），并去除 `.ytp-panel-options` 下划线；一级宽度覆盖限当前活跃无可见标题的菜单，先应用当前视图的宽度，再测量内容高度。原生内联宽度继续由 YouTube 更新，子菜单恢复原生尺寸。只要现有面板已有可测布局，首轮同步即写入尺寸，包括原生透明度为 0 或可访问状态尚未更新时。已打开过的菜单仍以原生状态识别关闭，保留最后一次有效尺寸，实际隐藏后释放扩展约束。仅在活跃内容尚未就绪时临时裁去外框的绘制区域，保留布局和原生透明度，内容就绪或原生透明度过渡结束后解除。写属性前跳过 1px 死区（退出滚动态保留 4px 迟滞）并调用 `takeRecords()` 防止 `MutationObserver` 循环，`pagehide` 释放观察器与清理标记，`pageshow` 重新挂载同步。
- 活跃原生一级菜单的行按图标、标题、摘要与控件分配横向空间。图标列保留一级菜单缩窄规则，摘要右对齐并使用剩余宽度，文字按实际溢出省略。箭头保留原生背景和右侧内边距，开关保留自身宽度。

### Chrome 工具栏与独立设置

- `settingsBoldText` 为独立设置页的本地布尔偏好，缺省关闭，恢复默认时复位。现有偏好写入与存储事件同步界面。字重变量限于设置页，预览字幕沿用字幕外观显式字重。

- Worker 仅在首次安装事件中调用后台设置模块，在共享写入锁内按 Chrome 界面语言补齐缺失或无效的 `uiLanguage` 与 `targetLanguage`，逐项保留合法偏好。地区变体优先匹配，中文 `Hans` / `Hant` 优先于地区，港澳台归繁体；葡语界面为 `pt-BR`、目标语为 `pt`。两者按各自的支持表向基础语种及英语回退（如 `it-IT` 对应 `en` 界面及 `it` 目标语）。升级和启动不重配。发送前语言各自独立，设置选择器采用语言自称。
- 新版通用页的 `settingsWideLayout` 是 `chrome.storage.local` 布尔界面偏好。默认紧凑布局按最大 800 CSS px 居中，显式 `true` 启用宽屏布局并从左侧安全边距展开。新版根布局随用户操作、存储变更及复位同步，子页沿用同一布局。独立扩展设置页的 `uiTheme`（`"system" | "light" | "dark"`，默认 `"system"`）由 `YTT.Constants.uiTheme` 规范化并在已打开的新版设置页间实时同步（`system` 实时响应 `prefers-color-scheme`，`light`/`dark` 固定主题且不作用于 YouTube 内容端与字幕外观），随恢复默认设置复位为 `"system"`。历史 `settingsPageWidth` 及其原有显式复位值保留，新版布局忽略该键。
- 工具栏和播放器字幕面板通过 Worker 打开新版 `src/settings/settings.html`，并发调用共享同一打开请求，已存在的设置页会激活标签及聚焦所在窗口。Chrome 扩展选项通过 `options_ui` 打开同一页面。直接访问旧版 `src/settings/legacy-settings.html` 时在当前标签页转到新版，旧界面、样式和脚本保持停用。设置、凭据和缓存沿用原有数据路径。标题检测与清除标记保留开发调试消息。
- 新版「翻译服务」依次呈现全局默认设置、模型分配和翻译服务商。Chrome 本地翻译默认展开，DeepSeek 与 Gemini 默认收起并在标题显示已有配置状态。原生折叠状态属于当前设置文档。初始化与重新聚焦沿用既有的可信状态请求；只有用户显式操作才执行服务商测试或打开 Chrome 语言包管理。凭据消息和授权沿用既有合同。
- 新版设置页直接显示独立模型、直播扫描间隔、批次上限和缓存策略。「开发者工具」归属「数据与管理」，进入子页停止数据统计轮询，返回可见数据页后恢复。诊断日志继续通过既有授权按需读取或清空。
- `advancedMode` 与 `developerMode` 保留在共享默认设置中，沿用既有显式恢复默认行为。新版设置的加载、配置同步和导航均忽略这两个历史键。诊断日志采集和翻译执行独立于这两个值。

### 界面国际化与语义 Key 合同

- **公开接口与状态所有权**：`YTT.UILanguage`（[ui-language.js](../src/shared/ui-language.js)）是唯一的界面语言文案运行时，公开 `languages`、`setLocale`、`text`、`textFor`、`load`、`isLoaded`、`status`、`bind`、`initialize`、`onChange`。`setLocale(value)` 用于内容脚本等非扩展主文档场景同步更新当前激活 UI 语言标识，但不修改宿主文档的 `lang` / `dir` 或触发扩展页 DOM 绑定。不建立第二套国际化运行时，不增加用户语言存储键（继续沿用 `chrome.storage.local.uiLanguage`），不建立后台代理或持久化语言缓存库。
- **独立语言资源与按需加载**：十二语译文由 `UI_LANGUAGES` 注册，每语使用独立的 `src/locales/<lang>.json`（共享相同规范 Key 集合，随 `scripts/release.py` 的 `src` 白名单自动打包）。运行时通过 `fetch(chrome.runtime.getURL("src/locales/" + locale + ".json"))` 按需加载当前语言包（离线可用），同文档内复用内存缓存 `loadedBundles` 并对并发请求共享在途 `inFlightLoads`；普通页面只按需加载当前资源及必要回退。`manifest.json` 仅将十二份 `src/locales/*.json` 加入限定于 `https://www.youtube.com/*` 的 `web_accessible_resources`，不新增权限或扩大来源范围。
- **Chrome 元信息**：`_locales` 仅由 Chrome 解析扩展原生名称、描述与工具栏标题，`default_locale` 为 `en`，地区目录按 Chrome 使用 `zh_CN`、`zh_TW`、`pt_BR`。产品名沿用 YouTube Translation Tool。扩展原生元信息不响应 YTT 的即时切语。发布白名单包含 `_locales`，该目录不作为网页可访问资源。
- **初始化就绪、同步查询与竞态/失败回退**：`text()` 与 `textFor()` 保持同步返回字符串合同。扩展文档在 `initialize()` 中先加载目标语种再绑定与首次渲染；YouTube 内容脚本与直播聊天文档在异步读取 `uiLanguage` 后、渲染前调用 `await YTT.UILanguage.load(locale)` 与 `YTT.UILanguage.setLocale(locale)`（`subtitle-font-manager.js` 仅在导入/重命名校验保留字时按需并行加载十二语）。连续快速切语通过递增 `applyRevision` 隔离过期结果（已加载的有效语种仍缓存但不覆盖最新选择）。目标语种加载失败时自动尝试回退至 `en`，仍不可用时对语义 Key 回退最小内置 `SEMANTIC_FALLBACKS`、对未迁移旧中文 Key 回退原文键，并通过 `status(locale)`（`"idle" | "loading" | "loaded" | "error"`）区分未加载/加载失败与词条缺失。
- **界面方向**：新版设置、旧版设置与播放器面板由 `UILanguage.initialize()` 应用有效 `lang` 与 `dir`，阿拉伯语为 RTL，其余为 LTR。注入控件仅在自有文本节点设置语言或自动方向，悬浮反馈保留物理定位，聊天与评论译文继续按自身文本方向显示。凭据、日志、模型值与字幕坐标等技术字段使用 LTR，自定义指令按内容决定方向。YouTube 原生根节点及内容方向由网站管理。
- **语义 Key 命名与新旧兼容**：采用点分小写 ASCII 语义标识（`^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$`），不依赖展示文案、页面位置或 DOM 序号；同文字不同语义必须分键（如动词 `common.action.translate` vs 名词 `noun.translation`）。十二语资源共用 627 个规范语义 Key（含 GitHub 更新），旧中文 Key 兼容表 `legacyAliases` 已清空（保留结构与 `SEMANTIC_FALLBACKS` 最小内置兜底）；无法匹配的语义 Key 在 `text`/`textFor` 返回空串、在 HTML 显式绑定保留初始回退文案，禁止暴露内部 Key。动态 Key 须由有限枚举映射提供；占位符沿用 `{0}`/`{1}` 位置替换。
- **显式 HTML 绑定**：支持 `data-i18n`（文本）及 `data-i18n-title`、`data-i18n-aria-label`、`data-i18n-placeholder`（属性）。新版设置页（`src/settings/settings.html`）、旧版设置页（`src/settings/legacy-settings.html`）与播放器面板（`src/panel/panel.html`）的静态文案（含帮助、隐私说明、关于页、当前版本更新记录、`title`、`aria-label` 与动态创建分组标题）已完成 100% 显式绑定迁移（含停用旧版中为回退保留的绑定），显式绑定严格优先于旧 `TreeWalker` 扫描，并记录已绑定节点/属性避免重复处理；文本更新仅写入安全 `Text.data` 或无子元素时的 `textContent`，不使用 `innerHTML`，不破坏子图标/链接，不绑定 `<input>`/`<textarea>`/`<select>`/`<script>`/`<style>` 文本值。初始化完成后对动态挂载子树调用 `bind(root)` 会立即应用当前语言。
- **共享工具文案与语言名合同**：[utils.js](../src/shared/utils.js) 的 `YTT.Utils.localTranslationError(code, locale)` 保持同步字符串返回合同，不引入新依赖或异步请求，按当前有效 YTT 界面语言（或显式 `locale`）经 `YTT.UILanguage` 解析 6 个 `localTranslation.error.*` 语义 Key，在 `YTT.UILanguage` 缺失或尚未加载（如 Service Worker 或离线首帧）时安全回退内置英文兜底文案，未知错误码返回 `""`，且不改变错误分类与重试逻辑；`YTT.Utils.languageLabel(code, fallback, locale)` 补充 `id`（`Bahasa Indonesia`）、`vi`（`Tiếng Việt`）、`pt-BR`（`Português (Brasil)`）原生自称与 `pt-BR`/`zh-Hans`/`zh-Hant` 多子标签前缀归一化，使用 `Object.hasOwn` 原型安全查找，传入显式 `fallback` 时优先返回 `fallback`，无法识别的非空语言代码保留去空白后的原始代码，仅对空值、`und` 与 `unknown` 回退按当前界面语言本地化的 `common.value.unknownLanguage`（兜底 `"Unknown language"`）。
- **自动检查门禁与维护流程**：[check-i18n.js](../scripts/check-i18n.js) 已接入 `bash scripts/verify-fast.sh`（正反例单测见 [check-i18n.test.js](../scripts/check-i18n.test.js)），离线校验十二语资源存在性、原始 JSON 零重复键、规范 Key 集合完全一致、100% 语义 Key 命名、无空译文、占位符数量一致、`legacyAliases`/`SEMANTIC_FALLBACKS` 有效性、`manifest.json` 与 `release.py` 登记一致、Chrome 原生目录、元信息消息与发布根目录，以及 HTML `data-i18n*` 与可静态解析的 JS 调用（含三元条件分支 `YTT.UILanguage.text(cond ? "k1" : "k2")`）Key 有效性；`KNOWN_PHASE3_MISSING_CALLS` 已清零，当前门禁 0 错误、0 警告。新增词条须在全部语种 JSON 同步添加同一语义 Key；新增语言须：① 新增 `src/locales/<lang>.json` 并对齐规范 Key 集合；② 在 `manifest.json` `web_accessible_resources` 登记；③ 在 `constants.js` `UI_LANGUAGES`（及 `utils.js` `languageLabel` / 首次安装映射）注册；④ 同步 Chrome 目录与元信息并通过 `node scripts/check-i18n.js`。
- **业务状态隔离**：`uiLanguage` 仅控制 YTT 自有界面文案及扩展文档的语言和方向，初始化、按需加载、切换及重绘不得修改翻译目标语言/模型/指令、清除译文或缓存、重启字幕会话、取消/重发翻译任务或改变 YouTube 原生语言。

- 新版设置页在普通输入和输入法组合提交时尽早发起全局发送前指令写入，在设置切页、失焦、页面隐藏和离开时补交。前往旧版设置页前等待当前写入，失败时留在本页并显示错误。保存由共享设置锁串行，锁内比较复位修订和规范化值，过期编辑与同值写入跳过。浏览器终止页面时仍可能中断未完成的写入。

### 扩展发布与更新

- `release-config.js` 集中配置仓库、官方 `LICENSE` 链接、渠道和公开联系邮箱。源码为 GitHub 渠道。发布脚本的 `--channel store` 把包内配置切换到商店渠道，并移除该功能使用的 API 主机、闹钟和下载权限。商店渠道隐藏 GitHub 更新交互及提示，保留项目与许可证链接。
- 新版顶层设置页可发送 `GET_EXTENSION_UPDATE`、`CHECK_EXTENSION_UPDATE`、`DOWNLOAD_EXTENSION_UPDATE`（仅 `type`）及 `SET_EXTENSION_AUTO_UPDATE`（另含布尔 `enabled`）。更新管理器返回只读视图。内容脚本、播放器和旧地址无更新路由。设置页通过本地存储事件重新获取状态，不向 YouTube 广播。
- Worker 独占更新存储。 `extensionAutoUpdate` 默认开启，`extensionUpdateCache` 保存最后尝试、最后成功、ETag 与正式发布元数据，`extensionUpdateDownload` 保存当前跟踪的扩展下载 ID、来源 URL 与状态。安装、启动与 Alarm 恢复时根据上次尝试计算 24 小时窗口。手动检查合并在途请求，同一窗口内始终可手动检查，但相邻请求至少间隔 30 秒。关闭自动检查清理闹钟并取消纯自动请求。
- GitHub 请求使用固定 HTTPS 地址、匿名、无 Cookie、无 Referrer、拒绝 API 跳转，10 秒覆盖响应下载与必要的仓库可见性探测。404 通过仓库探测区分无正式发布和不可访问。304 只复用已验证缓存，失败保留上次成功记录。字体 `font-assets-v1` 视为非扩展发布。正式版本由 `latest` 指定，接受 Chrome 数字版本及可选 `v` 前缀。
- 新版本只匹配一个官方 Release 资产 `through-v{version}.zip`。Chrome 原生下载由固定 URL 开始，跟踪本扩展发起的 ID。Chrome 报告异常跳转时尝试取消尚未完成的下载。下载完成状态由 Chrome 确认，GitHub digest 仅是元数据。日志按限长纯文本显示，安装和重载由用户完成。
- 已安装版本记录使用十二语 `settings.about.changelogItem*`。发布工具从英文同一组记录导出 `RELEASE_NOTES.md`。正式打包要求版本 Tag 对应检出内容并生成 ZIP 与 SHA256SUMS。

### 新版字幕外观实时预览

- 新版设置「字幕 → 字幕外观」包含默认关闭的实时预览开关。同一文档切换分类时保留状态，刷新后关闭。示例使用 YTT 界面语言。未开启自定义字幕外观时展示 YTT 默认样式。关闭预览时隐藏样例、停止绘制并释放预览字体。
- 共享面板用当前规范化的外观快照和已安装字体选择更新预览。滑块、选择、外部存储同步和复位即时绘制。预览复用 `SubtitleAppearance.style` 和本地 Blob 加载器，连续选择期间同一字体失败不反复读取，切换和销毁让迟到结果失效。开关与绘制无配置写入、模型请求或字体下载。

### 新版设置危险操作确认

- 新版设置页复用恢复默认使用的原生 dialog。凭据删除、全部和分类译文清空、删除指定及全部外部字幕文件、恢复默认均先确认。一个对话框只持有一个待执行操作，取消或 Escape 清理本次操作，处理中禁止重复提交。确认后沿用原处理器和可信消息，删除范围、反馈和超时语义保持原合同。

- 新版设置宿主向共享字幕面板提供可选的自定义字体确认回调。字体管理器捕获条目 ID 与名称，确认后发送既有删除消息。使用中的字体由后台恢复为默认字体。旧版设置和播放器不传入此回调，官方字体移除继续走原路径。

### 恢复默认设置

- 新版唯一入口位于「数据与管理」主页面底部，在开发者工具入口之后。其显隐随该主页面切换，执行前沿用统一确认弹窗。
- `RESET_DEFAULT_SETTINGS` 仅接受可信扩展来源、新版独立设置页精确路径、顶层文档及仅含 `type` 的负载。Worker 调用 `BackgroundSettings.resetDefaults`。设置模块使用显式白名单及已有默认值，整体替换 `subtitleAppearance`，保留用户当前 `uiLanguage`，按首次安装的浏览器语言匹配规则恢复全局 `targetLanguage`。凭据、安全状态及缓存配置沿用各自的所有权，导入的字幕、绑定校准、字体和历史缓存继续存于原位置。
- 新版、旧版和播放器面板保留原直接保存路径。[共享写入锁](../src/shared/settings-writes.js) 将普通设置写入、后台外观合并及场景偏好写入与恢复串行化。编辑时捕获 `settingsResetRevision`，写入前在锁内比对当前持久修订。缺省修订等于首次恢复前的 0。旧异步保存无写入，返回 `{ ok: false, stale: true }`。缓存配置保存沿用原路径。
- 普通默认值和新修订在一次 `storage.local.set` 中持久化，随后 `remove` 悬浮按钮位置。两步均成功才返回 `{ ok: true }`。失败响应通过 `outcome` 区分未写入、位置未清除和结果无法确认（`failed`、`partial`、`uncertain`）。界面重新读取实际设置，失败后可重试。旧房间自动开关在读取时按修订失效，房间记录以外的会话状态继续按原合同管理。
- 现有设置广播同步页面和取消过期任务。需要重建的字幕会话等待下一次正常播放或字幕需求，恢复的设置同步无需启动翻译、连接测试或语言包下载。悬浮按钮位置沿用原有移除通知。

### 悬浮翻译按钮

- 单次点击按有效任务汇总。正常仅显示正在翻译、翻译完成，内部保留统计。评论已有译文计为成功，混合结果返回 partial。失败优先于空结果，保留已成功内容并仅提示一条必要原因。全部无需翻译、无候选和需展开或滚动分别反馈。导航后丢弃旧回调，切换界面语言不重启翻译或延长提示期限。

- 独立设置页在 `chrome.storage.local` 保存布尔键 `autoDimPageTranslationButton`，只有显式存为 `true` 才启用。Worker 通过现有 `SETTINGS_UPDATED` 通知失效，按钮读取 `GET_RUNTIME_SETTINGS` 响应中的 `settings.autoDimPageTranslationButton`。
- [按钮脚本](../src/content/page-translation-button.js) 管理同一封闭 Shadow DOM 实例及淡化计时。禁用时保持 100% 不透明；启用后，在按钮可见且结束悬停、拖动、翻译和反馈显示的 8 秒后过渡至 35%。主题和设置更新复用当前实例与位置。离开文档时释放观察器、监听器和计时器，浏览器从往返缓存恢复页面时重新读取设置。
- 实时直播与普通观看页共用挂载在 `document.documentElement` 下的悬浮按钮及位置。页面翻译分发沿用当前路由和候选筛选，聊天接收翻译由聊天室独立控制。
- 按钮从现有设置响应读取 `uiLanguage`，复用 `YTT.UILanguage` 加载和去重。仅最新设置修订可更新当前实例的路由 `aria-label`、同文 `title` 与可见状态区。目标包失败时尝试英语，两者均失败时保留最后可用文案，首帧按钮可使用通用翻译标签。状态区保存语义 Key、参数或错误码，切语不延长反馈期限，也不调用场景翻译入口。导航和原有点击归属判断继续屏蔽迟到反馈。
- 标题、帖子、频道名称、频道简介及视频简介入口可选接收 `includeErrorCode`，默认保留既有调用和返回语义。按钮显式启用时，批次汇总可提供 `errorCode`，Watch 和 Shorts 简介可在直接结算结果或既有补齐回调返回结构化的 Chrome 本地翻译错误码。按钮用现有 `YTT.Utils.localTranslationError(code, locale)` 渲染该分类。异常诊断记录、计数、请求及缓存协议沿用各自现有路径。
- 按钮与播放器设置面板共用 `YTT.Utils.youtubeTheme` 的主题判定。主题优先读取 YouTube 根节点和 `ytd-app` 的深色标记、根节点计算配色；缺少 YouTube 主题信号时跟随系统偏好。深色页面使用浅底深色图标，浅色页面使用深底浅色图标。

### 直播实时聊天本地翻译

- 独立设置页在 `chrome.storage.local` 保存 `liveChatTranslateEnabled`（默认 `false`）和数值键 `liveChatAutoTranslateIntervalMs`（允许 100、200、500、1000、2000、5000，缺省和非法值回退至 200）。`GET_LIVE_CHAT_TRANSLATION_SETTINGS` 返回房间开关及设置快照，包括规范化的 `autoIntervalMs`。开关作用域是当前 tab 与聊天，临时状态保存在 `chrome.storage.session`，同聊天 iframe 重建时继续生效。实时及回放读取规范化后的全局 `targetLanguage`，旧 `liveChatTargetLanguage` 及既有值保留并退出复位白名单。
- [接收模块](../src/content/live-chat-receiver-translation.js) 在实时和回放顶部复用同一圆形文A按钮。可信点击更新当前房间的自动翻译偏好，`aria-pressed` 反映偏好，悬停提示使用设置快照中的界面语言。满足运行资格时立即扫描，之后按间隔扫描可见区。扫描复用接收模块的共享执行器。已显示、命中缓存或已有任务的消息不占新增名额。每次最多新增 24 个不同文本任务，本地等待上限 100、运行并发 2，同文任务最多挂接 200 节点。间隔更新经既有设置通知替换单个定时器，保留有效任务。
- 当前接收控件只提供自动扫描开关。开启或恢复前台时会立即扫描。批次协议仍识别 `source: "manual"`，当前界面没有独立的一次性翻译入口。
- [前台模块](../src/background/live-chat-foreground.js) 使用 `tabs.onActivated`、`windows.onFocusChanged` 发出 Worker 专用 `LIVE_CHAT_FOREGROUND_CHANGED` 失效通知。聊天文档经 `GET_LIVE_CHAT_FOREGROUND`（仅 `type`）获取资格，Worker 校验视频和源文档，再读取对应活动 tab 与当前实际聚焦、未最小化的窗口。查询跨事件失效，资格只在运行期持有。接收模块结合顶层、聊天文档及容器可见性、房间开关与配置运行单一定时器。暂停丢弃仅自动触发的待办，保留显示、LRU 与房间开关。恢复立即扫描一次。已开始的请求允许按原身份安全结算。
- 本地翻译适配器在 ISOLATED world 使用 Chrome `Translator` 与 `LanguageDetector`，继续规范化语言码、校验语言包可用性与实例生命周期。翻译缺语言包或失败时保留原文，并通过顶部按钮悬停提示和状态区反馈。失败按消息身份至少冷却 30 秒，同语言和无法识别语言的原文在身份有效期内跳过。语言包错误可进入独立设置页的翻译服务区核对，并保留原生入口。接收翻译没有云端回退。
- 应用译文前核对任务版本、直播上下文、目标语言、消息节点和其原文身份。正文旁的原文切换保留原生正文、表情、作者和付费信息。关闭开关清理当前接收任务、还原原文并释放实例，有效近期结果可供当前 frame 的后续操作复用。换台、关键 DOM 重建或页面离开时取消过期任务。

### 直播接收多引擎与云端任务

- 已挂载消息和工具栏按当前有效界面语言重绘。反馈保留语义、现有错误码及退避时点，切语既不延长提示周期，也不改变退避和当前消息的显示意图。

- 可信偏好 `liveChatReceiveModelId` 默认 `chrome-local-translator`，另允许 `deepseek-flash`、`follow-global`。跟随时使用规范化的 `modelId`，包括暂未接入的预留值。显式选择保持独立。房间启用、Key 与独立草稿偏好继续使用各自现有状态。设置读取返回 `selection` 与 `engine`，实际云端、当前文档有资格时同时返回 `sessionId`；设置读取与切换本身不进入模型请求。通知按有效配置使旧批次失效并恢复原文。全局语言变化取消旧云端会话，接收端清除旧队列并隔离迟到结果，保留按语言区分的近期缓存。已启用的接收翻译在下一次正常扫描时处理可见消息，已关闭时保持关闭。
- 消息白名单仍由 Worker 的 `chatRequest` 所有。批请求是 `{ type, videoId, sessionId, generation, requestId, source, targetLanguage, deadline, items }`，条目仅 `{ id, text }`；取消保留同一视频、会话、generation、请求 ID。Worker 按原始 sender 绑定 tab、frame、documentId、聊天路径、视频及设置值，并在发起前向原 documentId 发送 `VERIFY_LIVE_CHAT_RECEIVE_CONTEXT` 确认仍可见、仍属原直播间及当前批次。包含自动任务的请求还核对当前房间的受信任开关，并在出站前最后核对 Worker 前台资格。回复逐项匹配并确认会话与期限，可带脱敏错误、重试时间。
- 云端专用处理器只把正文、批次内不透明 ID 和翻译参数交给 `fetchDeepSeek`；原生消息 ID、作者、时间、付款、个人链接和图片元数据不属于请求载荷。响应按 ID 映射，重复、缺失、未知、超限项不得错位；截断数据不渲染。独立直播提示词沿用 `deepseek-flash` 与原凭据承载服务。现有安全参数和非直播请求预算不受拒绝的直播申请消耗。
- 扫描登记完成后立即提交可用批次，执行期间积累下一批，结束后继续派发。共享等待上限 24、任务期限 20 秒。一批至多 20 项，单项 320、累计 2,400 UTF-16 单元，序列化 12 KiB，输出 1,024 tokens、每项 640 单元。截断后收缩后续批次大小。云端请求最长 8 秒，符合条件的服务失败至多重试一次，重试仍需有效期限和启动资格。
- [准入模块](../src/background/live-chat-cloud-admission.js) 串行维护直播并发租约（单房间和单 tab 各 1，全局 2）、凭据版本、402、429 和网络故障退避。沿用 DeepSeek 通用限流和并发边界。首次访问时清理旧累计键 `liveChatCloudUsageV1`，从 `liveChatCloudAdmissionV1` 迁移有效租约及服务退避。存储失败拒绝不确定的出站。
- 接收文档共用近期 LRU，按视频、引擎与模型版本、策略、目标、自动检测模式、原文及实际使用的正文隔离，上限为 2,000 条和键值估算 2 MiB，按 LRU 淘汰。回放后退及同文档列表重建可复用译文。已经正确渲染的消息保留对应结果，显示节点丢失时可在核对身份后恢复。译文 LRU 的有效期为当前聊天文档。聊天正文与译文不进入持久缓存、账本或常规日志。Worker 失去会话后重新取得身份，已有译文保留。重连后的自动扫描仍需前台资格。

### Chrome 本地语言包管理

- 设置页[语言包管理器](../src/settings/local-resources.js)采用单语言一键安装模型，复用 `LocalTranslator` 的规范化与候选语言码（繁体显式请求 `zh-Hant`，希伯来语请求 `he`，简体中文与繁体中文独立管理），不新增 `chrome.storage.local` 持久键。
- 探测可用性以英语（`en`）为中转调用 `Translator.availability({ sourceLanguage: "en", targetLanguage: candidate })`（兼容反向 `candidate -> en` 校验），折叠头实时展示不含内置英语的已就绪语言计数；顶部已安装区固定展示只读「英语 · 内置中转」胶囊、已就绪单语言胶囊及唯一受信任入口 `openChromeLanguagePacks`（「卸载管理 ↗」，打开 `chrome://on-device-translation-internals`）。
- 下方单语言列表排除 `en`，覆盖常用及 Chrome 设备端翻译语种，支持按界面语言名、原语名（以 `<bdi>` 隔离 RTL 方向）与语言代码实时筛选及一键清空搜索并返还焦点，默认折叠为前 6 项并支持展开全部/收起；当前全局目标语言（`targetLanguage`）与 `OPEN_LOCAL_RESOURCES` 跳转携带的非英语语言优先排在靠前位置。点击「安装」在原生用户激活手势上下文直接调用 `Translator.create()` 并监听 `downloadprogress` 原地展示进度，完成后立即调用 `translator.destroy?.()` 释放内存实例并复核归入已安装胶囊；失败在行内展示克制原因并切换为「重试」，不支持 `Translator` API 或策略受限时展示降级提示并保留唯一卸载管理入口。页面 `pagehide` 与多语言并发点击互不干扰，过期异步回调不得写回 DOM。
- 内容侧文档执行器沿用 `LocalTranslator.requiredPacks` 与既有 `OPEN_LOCAL_RESOURCES` 路由：按 Worker 下发的场景 scope 临时保留近期错误语言上下文（最多 40 项，60 秒，路由变化失效），仅由既有授权的内容、聊天、播放器面板入口发起并校验文档、视频、源标签、目标白名单和 detector 布尔值，pairs 最多 40 对；Worker 仅聚焦设置并通知，15 秒内仅对应新版设置 documentId 可取走一次，不传原文、密钥、URL、安装状态或自动执行命令。

### 通用 Chrome 本地翻译基础

- `YTT.LocalTranslator.createEngine({ maxTranslators })` 创建独立 API 生命周期实例。限容实例给串行执行宿主使用，按最近使用复用语言对、按限额释放最旧实例；`destroy()` 释放检测器和译者，并使迟到的实例创建失效。直播接收继续使用其默认实例及 `translateText`。
- `translateGeneral({ text, sourceLanguage, targetLanguage, allowDownload, signal })` 先筛出结构保护片段，使用已知源语言或带置信度阈值的 Chrome 检测；区分实际译文、同语和非语言直通。低置信、未准备、不支持和无效译文返回失败。调用方提供截止与取消，传入创建调用的临时信号在创建完成后解绑，避免旧任务取消破坏可复用实例。

### 草稿翻译处理器

- 评论与直播发送前沿用各编辑器的草稿及操作状态。文案刷新复用既有资源加载和修订检查，格式化保留的反馈参数或错误码，并在同一控件更新复制、提示与辅助属性。

- 提取前，`contentRequest` 和 `chatRequest` 分别在通过原有校验后调用 Worker 内的 `translateComposerDraft`，随后经共享 `requestComment` 调用 `fetchDeepSeek`。提取后，两条分发调用 [composer-draft.js](../src/background/composer-draft.js) 创建的同一处理器，并按 `commentComposerEnabled` / `chatComposerEnabled`（均默认 `true`）门控请求（关闭时拒绝并返回 `TRANSLATION_REQUEST_FAILED`，`COMMENT_COMPOSER_SETTINGS_CHANGED` / `CHAT_COMPOSER_SETTINGS_CHANGED` 通知前台卸载并隔离在途结果）。Worker 只向它传入现有 `validTranslationText` 与 `requestComment`，处理器由经典脚本加载，无单独消息入口。
- 处理器校验原文与可选 `customPrompt`（长度上限 `COMPOSER_CUSTOM_PROMPT_LIMIT` = 1000），读取 `commentComposerModelId` 与 `composerCustomPrompt`（`chrome.storage.local`，默认 `""`，兼容旧配置），对缺省或不支持的模型使用原默认值，原样传递消息中的原文、目标语言和调用方 tab ID。评论与回复使用 `draft`，直播使用 `chat-draft`。仅当实际有效模型支持提示词（`supportsComposerCustomPrompt(modelId)`，即 DeepSeek / Gemini，排除 `chrome-local-translator`）时向 `requestComment` 传递结构化 `{ globalPrompt, oncePrompt }`；本地翻译忽略两级指令且不自动切换云端模型。路由和语言白名单检查仍由 Worker 分支执行。
- 共享 `requestComment` 仍按场景生成提示词与请求体、处理超时并校验模型响应。无自定义指令时保持原有 `systemPrompt` 与 `userPrompt` 不变；存在指令且为草稿云端请求时，以 `<global_translation_instruction>` / `<once_translation_instruction>` 结构化注入 `systemPrompt`（内置边界与输出格式不可覆盖，单次指令优先于冲突的全局指令，非冲突全局要求保留），`userPrompt` 仍严格仅含待翻译正文 JSON。草稿成功响应保留译文空白和换行，凭据与配额仍由 `fetchDeepSeek` / `dispatchCloud` 管理。`src/content/draft-composer.js` 提供共享语言偏好、消息发送、错误文案、只读编辑器正文提取（`readEditorText`）、语言选择器、剪贴板写入、三行预览测量与公共自定义指令组件（`createCustomPromptControl` + 本地 Lucide `pen-line` SVG）。
- `GET_COMMENT_COMPOSER_LANGUAGE` 与 `GET_CHAT_COMPOSER_LANGUAGE` 均返回界面语言与实际有效 `engine`（与新版设置页共用 `YTT.Constants.resolveComposerEngine`，含 `follow-global`）。单次自定义指令仅保存在当前编辑器实例内存中（不写入 `chrome.storage`、IndexedDB、翻译缓存或诊断日志），点击 Pen Line 图标展开无按钮单框输入区（聚焦保持中性边框、图标全程无背景仅以颜色区分状态），点击非交互空白或重新点击图标时保存并收起，交互控件按本身的点击逻辑执行。翻译前保存正在编辑的值，保持面板展开；在初始空正文预设、修改非空正文、更换语言/模型、重试与替换/恢复原文（含临时 DOM 清空）期间保留，在此前非空正文被用户清空、发送成功、取消编辑、编辑器销毁或导航/刷新后清除；当实际有效模型为 `chrome-local-translator` 时隐藏 Pen Line 入口、不留占位空间并立即收起展开中的输入区（保留内存态指令待切回云端恢复）。
- `DraftComposer.createLanguageSelector()` 每次新建一组语言显示、箭头与透明原生 `select`，返回独立的 DOM 节点。评论与直播各自在编辑器控制器内更新显示、处理选择并管理语言偏好与生命周期。
- 评论、回复和社区评论由 `comment-composer-translation.js` 管理逐编辑器的翻译请求、译文、真实复制结果及填入快照。现有按钮在翻译、填入和恢复之间切换。填入核验正文、编辑器与最新译文用途后，通过共享原生选择与编辑操作写入译文。恢复时还原填入前的正文或节点快照并通知原生输入组件。失败时回滚操作前的正文，保留可重试结果。填入期间隐藏重复预览，恢复时显示原译文及此前真实复制反馈。发送由用户操作 YouTube 原生按钮。
- 评论的旧译文和恢复快照在用户编辑正文、改变语言、改动有效单次指令或实际引擎、取消、DOM 重建和 SPA 切换时失效。可信 Worker 规范化比较全局指令，并通过既有 `COMMENT_COMPOSER_SETTINGS_CHANGED` 和 `CHAT_COMPOSER_SETTINGS_CHANGED` 发送 `globalPromptChanged` 布尔通知。使用支持指令的引擎时，评论和直播发送前控制器失效当前译文、恢复状态与在途结果，保留原生草稿及单次指令；后续翻译由用户发起。全局指令正文与存储访问权限保留在可信扩展上下文。
- `GET_CHAT_COMPOSER_LANGUAGE` 在既有实时直播授权内返回独立记忆的 `targetLanguage`、扩展 `uiLanguage` 和草稿实际使用的 `engine`。直播文A图标挂在原生输入框视觉容器内、表情按钮左侧、`contenteditable` 外。面板在输入区下方，随原生表情选择器互斥切换，仅显隐时不翻译。点击「翻译」读取原生编辑器正文，成功时尝试自动写入剪贴板。失败保留有效译文并允许重试复制。译文在提示词区域下方、操作栏上方，空态预留一行。成功复制的反馈在译文末尾，复用 `DraftComposer.createCopyFeedback()`，点击仍可复制当前有效译文。共享组件只呈现调用方传入的状态。直播右侧主操作对齐可见的原生发送按钮，发送按钮隐藏时对齐可见的爱心。
- `live-chat-translation.js` 在当前实时聊天室、编辑器、原文及目标语言下持有在途请求、译文和临时原文。替换和恢复都要求可信点击，并在写入前复核绑定与当前快照。仅在可无损处理的纯文本编辑器中走原生 `insertText` 并核验实际正文。译文超出原生限制（最多 200 个 UTF-16 码元）或编辑器有表情图片等非文本内容时，保留复制预览。替换后隐藏重复预览，恢复后复用原译文。编辑、发送后原生清空、语言或引擎变化、房间切换、编辑器失效会清理对应临时状态或隔离晚到结果。只持久化原有目标语言偏好，发送由 YouTube 处理。
- 直播顶部开关与底部发送前翻译入口使用 `.ytt-live-chat-tooltip` 固定定位样式。以实际按钮矩形定位，顶部开关距按钮下缘约 7 CSS px，底部入口距按钮上缘约 16 CSS px，并按视口边界修正。发送前输入框按视觉行数切换 Grid 布局，单行对齐占位文字与编辑文字，多行随内容增高并纵向排列翻译与表情按钮。当前停用扩展的打赏按钮重排与剩余字数镜像，原生控件由 YouTube 管理。

### 评论阅读与社区帖子处理器

- 内容入口在现有设置及语言包通过 revision 检查后调用评论和帖子模块的 `refreshUILanguage()`。该调用只更新已挂载的扩展自有文案，保持当前展开、原译文及在途任务。评论重试的具体 Chrome 本地错误从当前任务错误码按有效界面语言生成。
- Worker 校验评论的视频或帖子身份及社区帖子的路由键后，分别调用后台的 [comment-translation.js](../src/background/comment-translation.js) 和 [community-post-translation.js](../src/background/community-post-translation.js)。两者负责各自的输入、缓存键和结果。Worker 提供设置读取、共享校验、`requestComment` 和在途请求合并，底层存储由 `YTT.TranslationCache` 管理。
- 评论使用全局 `targetLanguage` 与通用模型。运行时 `GET_COMMENT_SETTINGS` 的 `commentTargetLanguage` 字段是规范化后的全局语言，历史同名存储键保留并退出复位白名单。评论缓存身份沿用模型、目标语言、视频或帖子、评论 ID 和去掉首尾空白的原文，并遵循评论缓存开关。帖子使用通用目标语言和模型，缓存键包含版本及未经裁剪的占位符正文；搜索结果页（`/results`）与频道首页（`/@...`、`/@.../featured`、`/channel/...`、`/c/...`、`/user/...`，排除 `?lb` 及其他频道标签页）同步经 `YTT.Utils.communityPostRoute` 授权 `LOOKUP_COMMUNITY_POSTS` / `TRANSLATE_COMMUNITY_POST`（含 `#home-content-text` 横向帖子卡片与可选 `truncated` 布尔字段），完整正文复用 `"post"` 键跨页互通，截断预览使用独立 `"post-snippet"` 键防止污染完整正文缓存。查找只返回缓存命中或 `null`，不请求模型。命中与新译文都必须保持 `⟦YSTn⟧` 的原有个数、值和顺序，乱序结果不得写入缓存。
- 搜索结果的社区帖子在 `CommunityPostTranslation` 的 `syncView()` 统一使用原位覆盖，并保留查看原文和恢复译文。频道首页帖子卡片同样强制原位覆盖译文，不受 `postDisplayMode` 影响，且不挂载 `.ytt-post-translation` 容器或切换按钮（零额外占位、完整继承原生卡片尺寸与截断规则，保留 `edits` 原文快照与跨页共享缓存）。缓存恢复、设置刷新与重新挂载共用该规则。频道社区列表及帖子详情继续采用保存的帖子显示设置，评论与回复沿用自己的显示模式。
- `YTT.Utils.commentRoute(url, { includeShorts: true })` 识别 Shorts 评论阅读路由。相同视频的 Watch 与 Shorts 共用 `videoId`，持久化评论键与旧记录兼容。评论模块用路由和布局区分页面实例，切换时清理待发队列和已挂载的译文。
- Shorts 评论阅读范围是打开的原生评论面板中已加载的正文和展开的回复。正文永久链接须提供当前视频 ID 和评论 ID。评论模块继续按 ID 与原文绑定作业，DOM 复用时重新校验身份，异步渲染前再核对面板、节点和原文。
- 悬浮按钮点击通过 `CommentTranslation.translateLoaded` 开始一轮 Shorts 批次。评论模块固定本轮 `commentBatchSize`，已存在的作业可绑定到新节点，新作业各占一个名额，失败仍可行内重试。面板 DOM 更新时补充候选，额度用完即停止收集，并等待已登记作业结算。按钮接收独立的已翻译数、失败数、待处理数和额度快照。在额度有剩余且队列空闲时提示继续滚动。
- 面板关闭或移除、视频切换、导航、离页和全局目标语言变化时，评论模块结束旧批次并移除尚未派发的批次作业。已发请求继续走原有缓存路径，只有身份仍匹配的节点可以显示结果。语言切换通过既有 `COMMENT_SETTINGS_CHANGED` 的 `translationIdentityChanged` 标记结束批次并撤下旧译文。后续翻译由用户发起，切回原语言后可复用缓存。仅全局目标语言变更时，本地派发器取消阅读任务，独立的评论和直播草稿任务继续运行。滚动和展开回复由用户操作。

### 频道名称按需翻译

- 已挂载的频道页控件随有效界面语言更新文案。失败提示保留响应错误码并按当前语种格式化。搜索卡片的共用切换标签由标题模块更新。仅界面语言变化时保留原译文、展开状态及在途任务。

- [频道身份读取器](../src/injected/youtube-channel-identity.js) 在 MAIN 响应指定 browse 元素上的 `ytt-channel-identity-request`，以字符串形式返回该元素当前原生响应中的名称、选中标签路径、频道基址及两个候选 ID。它只读 `ytd-browse.data`。ISOLATED 的[频道模块](../src/content/channel-name-translation.js) 复核可见的原生现代频道页头、完整名称和当前频道身份，拒绝冲突的 ID。显式子页需核对选中标签，根地址采用 YouTube 实际选择的默认标签。初始 canonical 或旧页头的数据不单独用于识别。
- 频道模块独占当前按钮、反馈、在途请求、译文及展开状态。只有可信用户点击发送翻译消息。主题取原生颜色变量，标题独立保留原生字体、截断、文字和徽章。余量充足时按钮与名称底边对齐，距标题行右缘 12 CSS px。窄宽和多行时按钮自然换行。译文或反馈以纯文本显示在下方。导航开始、路由或页头变化、名称变化、页面隐藏卸载和模型或目标语变化都会取消在途工作或隔离旧响应。每个活跃页头默认收起。
- `TRANSLATE_CHANNEL_NAME` 字段为 `routeKey`、`channelId`、`sourceName`、`requestId` 及搜索页纯查询可选 `lookupOnly`。Worker 校验当前 tab 路由（频道页或 `/results` 搜索页）、字段、直址 ID 及请求身份；`lookupOnly: true` 仅在搜索页放行且只查缓存不调用模型。后台读取通用设置，缓存先查后翻，使用 `CANCEL_TRANSLATION_REQUEST` 的 `channel-name` session 释放订阅。搜索页顶部艺人/频道聚合卡片不新增独立按钮，经 `ChannelNameTranslation.translateSearchLoaded` 由悬浮按钮统一触发，并在具备稳定 `UC...` ID 时与频道页复用同一 `channel-name` 持久缓存。`CHANNEL_NAME_SETTINGS_CHANGED` 由 Worker 发出，界面语言变化只更新文案，目标语言或模型变化清除当前结果。
- IndexedDB 键为 `JSON.stringify(["channel-name", promptVersion, channelId, sourceName, targetLanguage, actualModelId])`。读写服从全局缓存、「缓存标题」、容量、淘汰及清理代次。已确认页头归属但缺少有效 Channel ID 时发送空字符串，仅由当前页保留译文，跳过持久缓存和跨标签页请求合并。提示词按实际语言含义自然翻译频道名称（含省略空格/标点/特殊排版的普通词句与混合名称），专有名称优先使用公认译名并在无可靠译名时保留或适当音译；校验单项结果，缺失、空白或多行输出视作失败。

### 频道说明按需翻译

- 频道说明弹窗在已有设置读取通过当前请求和语言资源检查后刷新文案，失败提示复用当前错误码和本地翻译词条。搜索预览的共用切换由标题模块更新。界面语言变化不触发搜索预览清理或重新请求。

- [说明内容模块](../src/content/channel-description-translation.js) 只在能确认归属的频道原生信息弹窗挂载。频道根地址和 `/featured`、`/videos`、`/shorts`、`/streams`、`/playlists` 等标签复用 `Utils.channelNameRoute`。MAIN 的 `ytt-channel-description-identity-request` 读取当前 browse 数据中的稳定 Channel ID、选中标签路径、频道基址和页头说明入口的原生面板目标 ID，经 `ytt-channel-description-identity-response` 返回。ISOLATED 复核当前频道、可见弹窗、目标 ID 与说明标题及正文的局部结构。
- 模块拥有单个弹窗实例、正文快照、原位译文、按钮、反馈和作业。说明标题与小号按钮用 flex 底部对齐，按字体的字形下沿校正按钮位置。可信点击先查缓存，完成后可本地切换。正文仅写入经过确认的文本节点，保留段落、显式换行、链接及事件、URL、邮箱、Emoji、Hashtag、@handle 和识别出的版权行。按原节点身份和当前值恢复，关闭、路由变化、正文或弹窗重建、离页、模型或目标语言变化会取消或丢弃旧结果。
- `TRANSLATE_CHANNEL_DESCRIPTION` 字段为 `routeKey`、`channelId`、`source`、`parts`、`requestId` 及搜索页预览可选 `preview`、`lookupOnly`。通用 UI 语言、目标语言与模型失效通知沿用 `SETTINGS_UPDATED`。取消使用 `CANCEL_TRANSLATION_REQUEST` 的独立 `channel-description` session。后台按相邻片段提供上下文，校验全部 ID 和单行译文后一次返回或缓存，提示词要求保留品牌、人名、组合和节目名称。
- 键为 `JSON.stringify(["channel-description", promptVersion, channelId, targetLanguage, actualModelId, sourceDigest])`，SHA-256 覆盖原文快照和分段。缓存遵循总开关、容量、淘汰和清理代次，独立于频道名称缓存。关闭弹窗重置当前展示，点击后读取仍有效的缓存。搜索结果页普通频道、主题频道（Topic）及同类频道卡片经 `preview: true` 复用同一处理器与引擎，使用独立 `"channel-description-preview"` 缓存前缀防止截断预览污染完整频道简介缓存（无稳定 Channel ID 时跳过持久化），`lookupOnly: true` 仅查缓存不调用模型；前端经 `ChannelDescriptionTranslation.translateSearchLoaded` 由悬浮按钮统一触发，并与频道名称共同接入 `YTT.SearchCardToggle` 在频道文字信息区最底部共享单个切换按钮（删除右侧独立按钮，迟到译文遵循当前卡片状态）。

### 视频、播放列表与章节标题处理器

- 设置语言变更调用标题模块的 `refreshUILanguage()`，只更新已挂载的单条、搜索卡片及播放列表控件标签。共用按钮继续由标题模块管理，原译文意图和各模块的译文、缓存与请求保持原有归属。

- 搜索结果页（`/results`）接入 `videoTitleRoute`（`pageType: "search"`，路由键规范化包含 `search_query` 与 `sp`），覆盖普通视频、直播及回放、顶部艺人/频道聚合区视频、播放列表/合集与 Shorts（横向推荐区、展开列表、网格及 Shorts 筛选结果，经 `Utils.youtubeShortsId` 提取 11 位 ID 并共用标题额度与 `["video", id]` 缓存）。广告容器（`ytd-search-pyv-renderer`、`ytd-ad-slot-renderer`、`ytd-in-feed-ad-layout-renderer`、`feed-ad-metadata-view-model`、`ad-badge-view-model` 等）与顶部频道卡由标题检测排除；自动生成 Mix 合集（`RD...`）在标题缓存键中使用 `["mix", playlistId]` 与普通播放列表 `["playlist", playlistId]` 隔离；Shorts 字面省略号截断时优先从可靠 `title` 属性恢复完整标题，无法确认完整标题时跳过以防污染缓存。
- 首页（`/`）、我的页面（`/feed/you`）、订阅页面（`/feed/subscriptions`）、观看记录（`/feed/history`）及频道首页（频道根地址或 `/featured`）启用 `titleType: "shorts"` 卡片检测，兼容现代 `ytm-shorts-lockup-view-model-v2`/`ytm-shorts-lockup-view-model`、旧版 `ytd-reel-item-renderer`、`ytd-rich-grid-slim-media` 及携带可信同源 `/shorts/{11位ID}` 标题链接的常规视频卡片，完整复用现有标题批量额度、原位替换、原文切换与 `["video", id]` 缓存，不新增缓存类型或扩大后台路由授权，并保持「隐藏首页 Shorts」隐藏元素的排除语义（取消隐藏时通过观察 `data-ytt-hide-home-shorts` 恢复既有缓存）。首页（`/`）Shorts 标题以省略号结尾时，仍按 `element` → `a[href]` → `h3` 顺序优先采用更长的完整 `title` 属性；若 YouTube 服务端已同步截断 DOM 文本与 `title` 属性（或原标题本身以省略号结尾）且省略号前存在有效文本，则回退使用当前可见文本（因标题缓存键包含精确原文，不与 `/shorts/{id}` 完整标题缓存冲突；纯省略号仍跳过），其他页面继续维持严格完整标题护栏。
- 观看记录页的检测、悬浮按钮、弹窗与 Worker 授权共用 `videoTitleRoute`。普通视频卡片链接附带 `start_radio=1` 或 `list=RD...` 参数时保留普通视频身份并正常参与翻译；真正的 Mix/电台与播放列表卡片继续由 `playlistNameIdentity`（依据合集缩略图、`ytd-radio-renderer`、`ytd-compact-radio-renderer` 等卡片结构及 `/playlist` 路由）识别为 `playlist-name`，同一卡片不产生重复视频与播放列表任务。检测限定在观看记录列表的分段内容内，标题自身必须关联同源 `/watch` 的唯一有效 11 位视频 ID 或同源 `/shorts/{11位ID}`。已加载的普通视频与 Shorts 标题沿用同一批次额度、缓存恢复及过期结果检查。
- 观看记录的原生 `ytd-video-renderer` 中，匹配 `#meta > #title-wrapper > h3.title-and-badge` 且有同层 `ytd-video-meta-block` 时，标题原文切换按钮挂在 `#title-wrapper` 下方、元数据上方。挂载、重挂和清理共用同一锚点，其他标题结构继续沿用原有规则。
- 下载内容页也共用 `videoTitleRoute`。检测限定在下载网格内的原生视频标题链接。身份取同源 `/watch` 的唯一有效 `v`，附带的 `list=PPSV` 不参与标题身份。纯 CSS 截断保留完整 DOM 原文。DOM 文字以省略号结尾时，使用同一标题链接中与可见前缀一致的完整 `title` 属性，无法确认则跳过。批次、缓存及请求校验沿用视频标题路径。浏览器报告离线时仅根据既有缓存查找结果呈现译文。
- 迷你播放器标题沿用 `videoTitleRoute` 已授权页面。信息栏仅识别可见的 `.ytdMiniplayerInfoBarTitle .ytAttributedStringHost`，原文须与实时播放器快照一致，可用的选中队列行须有相同视频 ID。队列仅识别 `ytd-playlist-panel-video-renderer[within-miniplayer] #video-title`，每行通过自身 `a#wc-endpoint` 的同源 Watch 链接确认视频，普通 Watch 队列仍校验原有布局、视频与播放列表。信息栏和队列共用既有视频标题额度和缓存身份。渲染前复核实时身份和原文，清理时仅还原仍属于扩展的文本编辑。队列已挂载的译文按连接状态、视频身份、文本编辑及原文校验，滚动裁剪和队列收起不使身份失效。标题观察器在新增子树中定向查找新队列行。路由和设置已就绪且允许自动缓存恢复时，按当前模型、目标语言、提示词版本、视频 ID 和原文同步应用内存译文，渲染仍复核节点身份及原文。队列其他变动及内存未命中沿用逐帧调度和既有纯缓存查找，异步返回后复核路由、配置、身份及当前原文。未命中时等待主动点击。信息栏仍依赖播放器事件和选中行核验。两处均只编辑原生标题文本，紧凑布局内不追加切换按钮。
- Worker 校验页面路由后，把 `TRANSLATE_VIDEO_TITLES` 和 `LOOKUP_VIDEO_TITLES` 交给 [title-translation.js](../src/background/title-translation.js)。模块校验批次，按提示词版本、模型、目标语言、视频或播放列表身份及原文构造现有缓存键。两种 ID 均存在时优先使用视频 ID。
- 纯查找只返回发生实质翻译的有效历史译文缓存命中。视频标题前端（`video-title-translation.js`）与后端（`title-translation.js`）通过 `YTT.Utils.isSameLanguageTitle` 执行品牌/产品型号/英文缩写/数字感知的主体同语言判断（Chrome 本地翻译 `local-translator.js` 的 `scriptFallback` 同步复用 `YTT.Utils.hasForeignLatinProse`），主体语言已与目标语言一致的标题直接跳过翻译请求并记为 `unchanged`（不消耗批次额度、不写入译文缓存、不标记已翻译、不挂载「查看原文」按钮），而需要翻译的混合语言标题（如含明显外语普通词组或繁简转换需求）继续提交模型；`TITLE_PROMPT_VERSION` 升级至 `"v2"` 自然隔离历史错误标题缓存而不清空全部翻译缓存。标题提示词明确要求完整忠实翻译、严禁摘要/缩写/关键词提取/标题重写/省略，并严格保留品牌名称、产品型号及具有明确含义的大小写；仅向视频/播放列表标题的 `apiAttempt` / `dispatchCloud` / `gemini.js` 传递原生 `VIDEO_TITLE_RESPONSE_SCHEMA`（`translations: [{ id, translation }]`，绝不影响章节或其他场景），模型响应项格式为 `{ id, translation }`（不输出解释、判断过程或状态字段），由 `validateVideoTitleResults` 与 `detectTitleAnomaly` 执行工程与语义完整性校验（ID 合法唯一、严格区分 `MISSING_TRANSLATION_FIELD`、`INVALID_TRANSLATION_TYPE`、`EMPTY_TRANSLATION`、`LEGACY_FIELD_TRANSLATED_TEXT`、`NON_SUBSTANTIVE_CHANGE`、`ABNORMAL_TRUNCATION`、`SEMANTIC_LOSS`、`DUPLICATE_ID`、`MISSING_IN_RESPONSE`，不单独依赖字符长度比例，绝不将 `text` 当成译文），Chrome 本地引擎确认的 `sameLanguageIds` 记为 `unchangedIds` 而非 `LOCAL_ENGINE_ECHOED`，保留有效子集，不因单条异常丢弃其他正常译文。`deepseek.js` 在 HTTP 400 时仅脱敏读取有限响应体并精确识别内容审核（`contentFiltered` → `YTT.Messages.CONTENT_FILTER`，普通 400 不误判）；`title-translation.js` 仅对云端视频标题的 `CONTENT_FILTER` / `GEMINI_SAFETY_BLOCKED` / `TRANSLATION_OUTPUT_TRUNCATED` 执行有界二分拆批（共享预算上限 9 次请求、最大深度 4，401/402/429/5xx/网络/超时/普通 400/取消不拆批），单条确认内容过滤记为 `filteredIds` 且不再自动重试，预算耗尽时未确认条目记为 `unresolvedIds`，成功子批立即校验并写入持久缓存且返回脱敏 `batchDiagnostics`。读取旧缓存时仅接受发生实质翻译的历史有效译文，拒绝原样或仅改标点/空白旧缓存而不全量清空缓存。前端 `video-title-translation.js` 仅缓存有效译文，在当前页面内以有界集合 `confirmedUnchanged` 记忆模型明确确认或同语言跳过的 `unchanged` 标题、以有界集合 `confirmedFiltered`（按 `cacheKey` 关联身份/原文/模型/目标语言/版本，绝不写入 IndexedDB 或永久拉黑视频 ID，且在模型/目标语言切换、`restoreAll` 与缓存清理时失效）跳过已确认过滤条目；不跨用户主动点击锁定普通失败标题，每次主动点击优先处理尚未尝试的标题并在额度内允许普通失败、预算耗尽或异常标题重新参与翻译（单次点击每条最多一次请求），提供纯内存脱敏只读 `lastDiagnostics()` 快照（含 `provider`、`modelId`、批次元数据 `batches` 与 `filtered`/`unresolved` 统计）与仅在用户主动触发（`exportDiagnostics()` 或页面可信快捷键 `Alt+Shift+D`）时包含问题条目原文与对应译文的本地 JSON 导出（不持久化、不上传、不含凭据），保留每个失败标题最近一次失败分类和精确原因码。Chrome 本地翻译与章节翻译保持各自既有合同不变：章节由同模块的 `translateChapterTitles` 校验并构造原 `chapter-title` 键（最多 12 项、合计 2400 字符、单项 500 字符、ID 唯一且为 `chapter-n`，必须显式匹配目标语言和模型，复用 `validateResults`），Worker 仍校验当前播放视频。两类入口经模块内部 `translateTitles` 共用设置核对、缓存读写和在途去重流程，模型请求仍调用 Worker `apiAttempt`。

### 视频简介与快捷收起

- Watch 与 Shorts 通过已有 `SETTINGS_UPDATED` 更新已挂载按钮文案并复用原布局计算。语言读取修订和页面挂起检查拒绝迟到的语言结果，原译文、展开状态与请求不经文案刷新修改。搜索预览和播放列表控件的文案随标题模块的共用按钮更新。

- 独立设置页在原标题翻译区域保存默认开启的 `translateVideoDescription`。Worker 在开关、通用模型或语言变化时广播 `VIDEO_DESCRIPTION_SETTINGS_CHANGED`，内容脚本恢复原文、丢弃旧任务并重新读取设置。关闭保留 IDB 译文，开启后仅查找匹配缓存。
- [简介内容脚本](../src/content/video-description-translation.js) 拥有普通 Watch 当前访问的正文快照、全文及预览任务、缓存查询状态、挂载映射和按视频的原译文意图（`watchDisplay`）。[MAIN world 页面桥](../src/injected/page-bridge.js) 通过 `GET_WATCH_DESCRIPTION_SOURCE` / `WATCH_DESCRIPTION_SOURCE_RESULT` 读取 `#movie_player.getPlayerResponse().videoDetails.shortDescription`。请求与响应按顶层、同源、严格 Watch 路由、当前 Watch 容器、视频 ID、UUID 及页面访问验证。响应限本次身份、来源及最多 24,000 个 UTF-16 单元的正文。匹配的 `ytInitialPlayerResponse` 仅可为初始文档备用。生产桥沿用页面数据和现有导航、播放器就绪事件。
- 取得可信全文后立即查找对应缓存。主动点击可发起单一全文任务，折叠与展开复用该结果；DOM 节点的缺失、替换、截断和映射失败不取消该任务或清除已完成的译文。播放器不可用时尝试当前视频已加载的作者正文，拒绝复用容器里属于上一视频的旧节点。仅有截断预览时，主动点击可发送 `preview: true`，保留当前访问的全文意图，可靠来源到达后自动补齐。被动查找只读缓存。用户明确选择原文后，缓存返回、挂载和布局更新均遵循该意图。
- 全文按自然段、受保护跨度和既有长度上限分片。渲染验证原文与当前 DOM 的对应关系，然后按语义跨度差量写入纯文本。同一跨度横跨相邻且样式等价的节点时，保留节点并从一个定位点写入该段译文。重写后的链接标签仅在正文位置和受保护目标可校验时映射，原生链接、监听器、段落、时间戳、Emoji 等留在原位。折叠预览复用匹配的全文语义译文，保留原生截断标志。展开正文暂时只提供可验证的前缀时可挂载这一部分。映射无法确认时保留对应原文，已完成的结果等待后续正确挂载。稳定等值时零写入，用户切换或真实失效时才写回仍属于 YTT 的修改；原生收起引发的多次预览节点替换合并至一次绘制前协调，届时重新核对所属访问、挂载节点和显示意图。异常反馈循环仍受同帧写入上限保护。前端接纳全部必要片段且当前目标具有有效呈现条件，才可返回 `done`。降级预览成功返回 `partial`，映射失败可反馈暂时无法显示。主动查看原文是正常呈现状态。
- 普通 Watch 主动操作以当前可见目标判断全文译文是否可呈现。新完成、已有译文、无需翻译、部分译文、等待正文、暂不可呈现及失败按现有提示呈现，无候选或不适用静默。等待正文时先查可用缓存，来源就绪后补齐的终态仅回传当前按钮操作，视频或操作变更时丢弃过期反馈。被动缓存恢复和 DOM 重挂载不产生提示。
- 普通 Watch 的原生频道卡片可在当前受保护的正文位置将播放器的 YouTube `/@handle` 与锚点的 `/channel/<ID>` 对齐。原生链接和内联图标标记、可见 handle、无障碍标签及频道目标必须同时吻合。同一正文内 handle 与频道 ID 存在冲突时拒绝映射。会员路径和其他链接类型沿用原比较规则。外链卡片比较原文受保护 URL 与 YouTube 重定向解出的目标。URL 内的 `@` 属于地址的一部分，显式 URL 不进入邮箱补全。
- 顶部快捷收起优先匹配当前 `expander` 自有的 `#collapse`（排除嵌套折叠组件与无关区域）并委托点击，只在原生收起控件实际可见时显示；「收起」「查看简介原文」「显示简介译文」经 `YTT.UILanguage` 四语国际化，随 `SETTINGS_UPDATED` 同步刷新，并复用原生 `#collapse` 字体、字重、颜色变量（优先 `--ytd-text-inline-expander-button-color` 并回退 `--yt-spec-text-primary` 与深浅色默认）、行高、字距、圆角、最小点击盒模型及无下划线悬停/焦点态，以共同 `#description` 容器及底部原生 `#collapse` 为基准动态保持顶部对角对称（误差 ≤ 1 CSS px）、双按钮垂直居中且左侧切换按钮不影响收起边距，同时为 `ytd-watch-info-text` 预留末尾内边距避免窄窗口下与播放量/发布日期重叠。已渲染的播放页容器或祖先由隐藏转为可见以及窗口/缩放变化时，重新对齐并挂载快捷入口。导航、正文身份改变、设置失效及文档离开会使旧结果失效，显式翻译通过现有取消消息退出订阅。
- 简介查找与翻译请求字段包含 `videoId`、`source`、`parts`、`modelId`、`targetLanguage`；显式翻译另带唯一 `requestId`，使用 `video-description` 会话取消。后台检查设置及输入上限，在单次共享工作中分批请求，提供相邻原文和上一批译文作为上下文。每批回传 ID 必须精确匹配且单行译文非空；全部批次通过才展示或缓存。
- 键为 `["description", Prompt 版本, 视频 ID, 模型, 目标语言, 原文与片段 SHA-256]`，普通 Watch 播放器全文将换行规范化，使用 `watch-description-v1:` 加全文作为 `source`，折叠、展开及节点重建复用同一身份。DOM 降级可按原结构键查找。规范键未命中时，只有已挂载完整正文、能准确重建旧键且旧片段与新跨度逐一等价，才查找旧结构键。无法验证的旧条目由原缓存策略管理。后台遵循总缓存开关、容量、淘汰及清空代次。搜索结果页普通视频下方简介预览通过 `preview: true` 授权复用同一设置与分批处理器，使用独立 `["description-preview", Prompt 版本, 视频 ID, 模型, 目标语言, 原文与片段 SHA-256]` 缓存键，绝不写入或污染播放页完整简介缓存；内容端经 `VideoDescriptionTranslation.translateSearchPreviews` 由悬浮按钮统一触发并自动恢复预览缓存，覆盖编辑状态独立存放于 `searchEdits` 避免与播放页 `reconcile` 互相抹除，仅在译文非直通且实际可见渲染成功时计入成功。搜索页普通视频、直播及回放卡片通过 `YTT.SearchCardToggle` 在文字信息区最底部维护单个统一切换按钮（「查看原文 / 查看译文」，统一原位替换呈现，不再提供下方双显），同步控制标题与简介预览且迟到译文遵循当前卡片状态；搜索频道名称与频道简介预览同样统一原位替换并复用频道卡片底部 `YTT.SearchCardToggle`；Shorts、播放列表/Mix、帖子及其他页面保持原有交互不变。查询命中返回译文数组，未命中返回 `null`，纯查询不会调用模型。
- Shorts 独立播放页（`/shorts/{videoId}`）复用 [简介内容脚本](../src/content/video-description-translation.js) 与 `translateVideoDescription` 开关，经现有悬浮按钮与评论翻译并行触发且互不阻塞（评论面板未打开时可独立翻译说明）。定位基于可见 `ytd-shorts:not([hidden])` 内的视口主导活跃 `ytd-reel-video-renderer`（兼容无 `is-active`、无 `video-id` 的现代 `#reel-overlay-container > ytd-reel-video-renderer#reel-video-renderer` 与旧版 `[is-active]`，排除非视口预加载项、冲突视频身份及切换期并列歧义），匹配现代 `yt-shorts-video-title-view-model h1.ytShortsVideoTitleViewModelShortsVideoTitle`（支持受前缀约束的 `aria-label` 截断回退）及右侧独立说明面板的现代 `yt-video-title-header-view-model h2.ytVideoTitleHeaderViewModelTitle` 与 `ytd-expandable-video-description-body-renderer` 作者正文（折叠态若 `#expanded` 已有完整正文则直接读取完整原文翻译并按对齐前缀渲染到 `#formatted-snippet-text`，展开/收起零新请求；若 `#expanded` 尚未填充则先以 `preview: true` 翻译可见折叠片段写入隔离 `"description-preview"` 缓存，不污染完整 `"description"` 缓存，展开后自动补齐完整正文；排除频道名、点赞/观看/日期 `#factoids` 与音乐区），并通过面板 `video-id`/链接冲突检查、底部标题交叉核对与 `priorShortsPanel` 节点守卫拒绝切换期过期面板。标题走 `LOOKUP/TRANSLATE_VIDEO_TITLES` 复用 `["video", videoId]` 缓存，作者正文走 `LOOKUP/TRANSLATE_VIDEO_DESCRIPTION` 复用 `["description", ...]` 缓存，两处同文共享同一译文，作者正文唯一可译片段与标题一致时直接复用标题译文（保留换行与话题链接）不重复请求且不混淆缓存类型；底部字面截断且无可靠完整属性时不写入完整缓存并登记延迟意图。主动点击为当前 `videoId` 与 `generation` 保留有效翻译意图（即便底部完整标题已译完，随后主动展开说明面板时自动补齐未翻译的作者正文而不重复翻译标题）；被动缓存恢复绝不创建主动意图；切换视频（`currententrychange` / `yt-navigate-*` / `popstate`）、离页、关开关或更改模型/目标语立即失效旧意图并取消在途正文请求。底部严格原位替换文本节点保留原生样式与点击展开；右侧说明面板内唯一原文切换按钮复用 `button.ytt-video-title-original-toggle.ytt-shorts-description-toggle`（文案经 `UiLanguage` 国际化为「查看原文 / 显示译文」，左对齐挂载于 `ytd-expandable-video-description-body-renderer` 正下方，无简介时挂载于 `#factoids`/页头下方且不创建空白容器），同步切换面板标题、正文与底部标题且零新请求，用户处于查看原文态时迟到正文译文不强制切回译文。Worker 对 `/shorts/{shortsId}` 仅最小放行当前视频的 `GET_VIDEO_DESCRIPTION_SETTINGS`、`LOOKUP/TRANSLATE_VIDEO_DESCRIPTION`（含当前视频折叠片段 `preview: true`，严格要求 `message.videoId === shortsId`）及单条 `LOOKUP/TRANSLATE_VIDEO_TITLES`（`itemsToTranslate.length === 1 && videoId === shortsId && playlistId == null`）。

### 播放列表简介与共用切换

- 频道首页只处理标题链接直接指向播放列表的 `ytd-shelf-renderer`，独立详情页只处理与当前 `list` 对应的可见原生页头。标题与简介复用同一列表身份；详情页支持原生标题与简介处于同一页头的不同子容器。
- 悬浮翻译按钮并列调度标题和已读取的简介。简介遵循现有简介开关、模型、目标语言、全局缓存设置及标题批量大小。只取得折叠预览时直接翻译预览，用户主动打开原生详情后可补齐经原文前缀核对的正文。自动恢复、改换页面及重建节点只查缓存。标题、预览和全文各自校验；等候回包时切到原文，迟到译文保持隐藏。
- `LOOKUP_VIDEO_DESCRIPTION` 和 `TRANSLATE_VIDEO_DESCRIPTION` 在这两类页面可携带 `playlistId`，与 `videoId` 和 Watch 诊断字段互斥。详情页的 `playlistId` 须等于当前路由的 `list`。沿用原请求限制、分段、去重与 `video-description` 取消会话。缓存使用 `["playlist-description" 或 "playlist-description-preview", Prompt 版本, 播放列表 ID, 模型, 目标语言, 原文与片段 SHA-256]`。
- 标题模块按渲染单元持有原文/译文意图和共用按钮，复用现有按钮样式；所有标题及关联简介统一采用原位替换加「查看原文 / 查看译文」（单条标题为「查看原文 / 显示译文」），已退役 `titleReplaceOriginal` 与 `titleReplaceSidebar` 配置键（安装/启动迁移时安全清理，历史任意值均按替换处理，不影响其他设置）。简介模块管理原生预览与弹层的正文呈现，只编辑对应文本节点，恢复时核对原写入值。按钮位于简介区下方、原生视频列表或操作按钮上方；无简介时紧跟标题。作者、统计、播放操作和列表视频各自的标题切换沿用原生或既有安排。

### 普通 Watch 简介专项诊断

- `YTT.WatchDescriptionDiagnostics.start()` 和 `download()` 只在顶层 Watch 扩展上下文工作。采集从手动启动开始，按当前视频和文档隔离，最多保留 450 条事件并合并短时间内的重复状态。导出、导航或重启会话清理监听和待采样任务，记录丢弃数量及导出时仍在途的操作。
- 简介请求可携带 `diagnostic: { sessionId, operationId }`。两项均为随机 UUID，主动翻译的 `operationId` 必须等于已有 `requestId`。Worker 通过 `WATCH_DESCRIPTION_DIAGNOSTIC_EVENT` 仅向发送文档投递，内容端校验扩展来源、会话及字段。批次的派发时间取自服务商请求或本地执行器投递边界。加入已有共享工作时，当前会话可见订阅结果和已有证据，缺失的引擎记录保留未知。
- MAIN world 的 `GET_WATCH_DESCRIPTION_DIAGNOSTICS` 与 `WATCH_DESCRIPTION_DIAGNOSTICS_RESULT` 只交换会话关联信息、匹配状态、长度和指纹，与生产正文消息分开。正文完整性采用指纹及已验证的前缀证据，长度覆盖率只辅助比较。
- JSON 版本 2 保留来源、请求、缓存、验证、反馈归属和可见采样，新增 `firstFullRequest`（时间、是否展开、采用来源）、`firstExpandedAt`、`domWrites`（实际补写与恢复计数）和可见挂载映射状态。通过各 scope 的请求数可核对展开是否复用。报告仅含受控元数据，无文案正文、链接、凭据、Cookie 或模型原始响应。

### 字幕后台批次

- Worker 以当前播放视频、`requestId`、`sessionId`、`generation` 和 descriptor 的原有规则校验 `TRANSLATE_SUBTITLE_BATCH`，再交给 [subtitle-translation.js](../src/background/subtitle-translation.js)。模块负责字幕输入校验、提示词、结果校验、批次重试、缓存命中和写入条件；descriptor 匹配与缓存读写使用 `subtitle-cache.js` 的接口。Worker 的 `apiAttempt` 仍负责请求体、模型调用与共享错误处理。
- 多 Cue 响应必须数量一致，ID 无缺失、未知或重复。模型返回乱序时按请求顺序恢复。单 Cue 保留用请求 ID 回填的兼容规则。成功返回完整批次，缓存命中项不请求模型。
- Worker 保留唯一消息入口、发送方授权、输入校验和 `CANCEL_TRANSLATION_REQUEST` 分发。活跃请求表及共享在途表由 [shared-translation-requests.js](../src/background/shared-translation-requests.js) 的同一个 `createCoordinator({ isTranslation })` 实例持有，经经典 `importScripts` 加载，无独立监听器。
- `register(tabId, requestId, sessionId)` 拒绝同 tab 同 requestId 的重复订阅，返回 `{ signal, release }`；字幕处理器在 `finally` 调用 `release()`。`cancel(tabId, requestId, sessionId)` 仅取消身份匹配的调用方。`shareTranslations(items, epoch, request, signal, cached, requireComplete)` 保留原有签名、结果组装和错误合同；`pending()` 只返回 flights、subscribers（条目订阅数）和 active 计数，供并发诊断，不暴露表或控制器。
- 去重键为 `[epoch, 业务键]`，字幕业务键仍包含 descriptor revision。同一底层批次按条目累计订阅，部分重叠的调用方也必须保留整批请求。单个订阅退出只减少自己的计数，最后一个订阅退出才中止底层请求；结束后移除取消监听器，底层回调结算后释放在途记录。已中止任务可被同键新任务替代，旧任务结算不得删除替代任务。
- 协调器只传递捕获的代次和共享批次 signal，不读取设置或决定业务缓存格式。字幕处理器保留代次捕获、descriptor revision 组键和写入开关检查；字幕缓存层继续核对两级代次，跳过尚未开始的取消写入并中止未提交事务。仍有有效订阅者时允许返回旧结果，但过期代次不得写回。超时、重试、配额和模型请求仍由原业务及请求层负责。
- 两张表仅在当前 Worker 内存中；重启创建空协调器，持久缓存及迁移仍走原有路径，不从内存恢复任务。

## 会话和页面身份

- 播放覆盖层跟随扩展开关和原生 CC，扩展不主动开启 CC。没能提供覆盖译文时恢复原生字幕。原生时间轴或文字稿可以单独产生字幕需求，章节单独请求标题翻译。
- 已知轨道语言先按共享语言匹配规则与目标语言比较。同语会话直接用当前 Cue 的原文绘制一行，沿用字幕样式并跳过模型检查与翻译请求；控制器继续记录 Cue 完成态供状态及 SRT 导出使用。简体与繁体的匹配规则保持独立。
- 字幕由视频、轨道、会话及 generation 区分。seek、切轨和导航时保留现有批次取消与迟返回检查。标题、帖子和评论在应用或还原时使用各自的路由、节点与原文检查。

### 字幕会话边界基线（2.2A）

2.2A 建立边界和回归基线；2.2B-1 已将核心生命周期迁入 `subtitle-session.js`。经典脚本在 `content.js` 前声明 `YTT.SubtitleSession`，2.2B-2 将 SRT 编排收口到会话导出方法；依赖顺序、消息字段和缓存身份保持原样。

| 状态 / 资源 | 当前唯一所有者 | 职责与约束 |
| --- | --- | --- |
| 当前视频身份、导航事件 | `content.js` 的 `getVideoId`、`getPlaybackVideoId`、`handleNavigation`；`YouTubePlayerControls` 读取实际迷你播放器 | Watch 工具和授权沿用路由身份。字幕会话查询当前播放资格与视频身份，每次异步应用重新核对；面板宿主只查询 Watch 打开资格 |
| 原生 CC | `YouTubePlayerControls` 的播放器/按钮观察器、`lastCaptionsState`；content 保存通知快照 | 控件只报告状态和播放器更换，不主动开启 CC。编排器消费 `settings.enabled && youtubeCaptionsEnabled` 的播放需求 |
| 字幕来源、轨道身份 | `YouTubeCaptionReader` 的选轨、`getTracksState`、`selectTrack`、原生捕获、文字稿/直连/离线回退；`SubtitleSession` 保存 `selectedTrack`、`trackKey`、组合 `trackIdentity` | 读取器决定来源与轨道，过滤 `tlang` 自动翻译轨，区分有轨、确认无轨（`NO_CAPTION_TRACKS`）与读取失败，并通过 `SET_CAPTION_TRACK` 在写入后二次核对真实选轨；编排器比较返回身份并决定重启（`notifyTrackSelection` 在满足需求时按现有换轨语义重调度且保留旧轨道缓存，不强制开启 CC 或翻译）。组合身份包含视频、trackKey/fingerprint、languageCode、vssId/id、kind、name；同语言人工/自动轨不可合并 |
| 会话、generation、创建序号 | `SubtitleSession` 的 `session`、`generation`、`translationSessionNumber`、`createSession` | 编排器独占可变会话。每次创建递增 generation，检查 sessionId + videoId + generation + 未停止 + 当前播放身份；禁止暴露可写会话对象 |
| 启动、换轨轮询与短期保留 | `SubtitleSession` 的 `startPromise`、`startingVideoId`、启动合并定时器、轨道订阅/轮询、`retainedSubtitles` | 编排器管理重复启动、停止、重启与同步播放需求。仅同视频、同轨、同 video 元素、同目标语和模型复用已完成结果；不复用停止的控制器实例。启用 YTT、打开原生 CC 且使用 YouTube 来源时，启动和既有轮询恢复可靠识别的原轨。无法确认或恢复失败时保留原生显示；一次连续的失败状态仅尝试一次自动恢复。已读取的相同原轨可复用当前会话及译文。外部字幕与仅文字稿面板需求不触发自动写轨 |
| 读取异步任务 | Reader 的 pending 桥接请求、captureWaiters；`SubtitleSession.waitForPlayer` 与 content 的 `bridgePing` | Reader 管自己的超时及捕获检查器；每个 await 后守卫会话。播放器等待属于编排器，桥探活属于页面入口。当前桥请求无主动取消接口，旧视频回复被忽略后等原超时释放，不能宣称停止即中止全部桥请求 |
| 批次与控制器 | `TranslationController` 的队列、缓存恢复、在途/取消集合、pumpTimer、video/online/offline 监听 | 控制器负责调度与取消，编排器创建实例并调用 `start/stop`，不复制队列或缓存规则。取消只发送现有 requestId/sessionId 消息；在途表在响应结算后释放，迟到结果不能更新译文 |
| 播放时间同步 | Controller 的 `currentTime`、seeking/seeked/timeupdate/loadedmetadata/ratechange 监听；Overlay 的 rAF 及索引重置监听 | 会话 `syncPlayback` 只协调播放需求和 Overlay 生命周期。Controller 更新翻译窗口，Overlay 读取 video 时间渲染；没有第二份会话播放时钟，不新增跨模块可写时间状态，各自 stop 释放监听/rAF |
| Overlay 与原生字幕恢复 | 编排器持有 Overlay；`SubtitleOverlay` 管理字幕 DOM、绘制帧、时间轴和原生显隐。几何监听由 `SubtitlePosition` 按播放节点共享 | 当前会话的完整译文或同语原文实际可见，且 Overlay 位于当前播放器内时，才用 Overlay 替代所选原生轨道的字幕。内容为空、Overlay 不可见、渲染失败、seek 与停止时恢复原生字幕。CC 开关由 YouTube 控制，外部字幕仍遵守其独立来源互斥规则 |
| 导出任务 | `SubtitleSession.exportOriginal/exportTranslated` 管导出资格、模式、文件名和异步归属；Controller 持有共享导出 Promise、完成标记及额外全量需求；Exporter 只生成 SRT | content 只转发参数和回复，Panel 负责交互和下载。完整导出补全由 Controller 调度，重复请求共享结算；停止清除 Promise、回调及 `exportInProgress`，致命翻译失败也结算并释放导出，直通轨启动完成会结算启动期间收到的导出。文件生成前复核会话身份，不能混用新旧视频或轨道 |
| 原生面板字幕需求 | `NativePanelTranslation` 管面板发现、可见 Cue；content 保存 `panelSubtitleDemand` | 总需求为播放需求 **或** 面板需求。面板可在扩展开关/CC 关闭时独立读取及翻译；被动读取不打开文字稿面板，禁止将它并入 CC 开关。移除需求后允许已有面板批次结算，再停止无需求会话 |
| 设置面板 UI 宿主 | `PlayerPanelHost` | 仅管理 iframe、显隐、布局和宿主监听；不保存视频/轨道/generation，不发起或停止字幕任务 |

#### 2.2B-2 当前公开接口

经典脚本声明 `YTT.SubtitleSession.create(dependencies)`，工厂只创建实例，不自动启动。生产入口只创建一个实例；会话可变对象、generation、Controller、Overlay 和保留结果均不回传入口。

依赖为 `getVideoId/getSettings/getPlaybackDemand/getPanelDemand/getAppearance/isNativePanelEnabled` 查询，以及 `onSubtitlesInvalidated/onSubtitlesUpdated/applyNativeAppearance` 回调。Reader、Controller、Overlay、SubtitleExporter、Utils、Logger、Constants 和 Messages 沿用现有 `YTT` 服务，不依赖整个 NativePanel 或 PlayerPanelHost 实例。

生命周期接口：

- `start(reason)`：按播放需求 **或** 面板需求启动/同步；同视频重复启动等待已有任务，并立即同步已有 Overlay/Controller 的播放需求。无需求时保留原有短期结果策略，允许独立面板在途批次结算。
- `stop(reason)`：幂等停止、清除短期保留及待启动定时器。释放播放器等待、换轨订阅/轮询/80ms 检查、Controller 和 Overlay；非播放页同时清除当前会话。Reader 自有桥请求仍按原有超时结算。
- `restart(reason)`：强制停止旧会话并创建新 generation；`scheduleStart(force, reason)` 合并延迟启动，换轨 40ms、其他事件 150ms。换轨、导航及身份设置变化先清除保留结果。
- `snapshot()`：返回当前播放视频的会话身份、轨道/来源、状态、统计和 `diagnostic` 的值副本。无匹配会话时返回空闲值和当前 generation。入口的面板状态仍从当前 `/watch?v=…` 补充页面资格和路由视频 ID，以及设置、CC、online 和 bridgeAlive。播放器尚未加载或 CC 尚未开启时，分别给出原有等待状态。

接线所需的窄能力：

- `getSubtitles()`：检查当前身份、面板需求和非 transcript-panel 来源，返回当前会话内身份稳定的冻结能力对象：`cues`（冻结副本）、`translationMode`、`getTranslation(id)`、`setPanelCueIds(ids)`。旧能力失效后不能追加任务。
- `setTokenSaving(enabled)`、`applyAppearance()`、`playerChanged(player, video)`：分别转发控制器设置、更新已有 Overlay 外观、在播放器或其 video 节点替换时立即释放旧会话并合并重建。发现没有活动 Overlay 的播放器时，Session 通过 Overlay 清除随节点复制的译文层、隐藏标记与位置偏移。独立原生样式继续由 content 应用。
- `pretranslateAll()`、`retryFailed()`：保持原有动作结果，通过当前 Controller 执行，不暴露 Controller。
- `prepareCacheDeletion(reason)`：清除短期保留；有 Controller 时捕获原 descriptor 并停止，返回 descriptor 值。入口继续发送既有删除消息并安排重建；无 Controller 时返回 null，保留原错误/重试分支。
- `exportOriginal()`：同步返回 `{ ok, filename, srt }` 或 `{ ok: false, code }`；要求字幕数据存在、当前 URL/会话/generation 匹配且未停止，文件名仍为 `<videoId>-original.srt`。
- `exportTranslated(mode)`：Promise 返回同样的结果形状。不传模式且译文不足时仍返回 `PARTIAL_TRANSLATION` 及 `translatedCount/cueCount`；`partial` 只编码已有译文，文件名仍为 `-translated-partial.srt`；`full` 调用 Controller 补全后编码为 `-translated.srt`。已完整时直接编码。生成 SRT 前再次检查原会话；不向外暴露 Cue、session、Controller 或导出任务能力。
- 导出资格不足仍返回 `CAPTIONS_DATA_UNAVAILABLE`，补全中停止返回 `SESSION_STOPPED`；翻译已结算但生成文件前过期返回 `STALE_SESSION`。失败继续使用 `TRANSLATION_INCOMPLETE` 等既有错误码，致命失败的 runtime 状态仍保留原 API 错误。移除临时 `captureExport()`。

Controller 的 `translateAllForExport()` 只负责补齐译文；同一在途导出返回同一个 Promise，无重复导出轮询。`finishExport(ok, code)` 结算并清空 Promise/回调/标记，已失效的 Controller 不能标记完成；`stop()` 立即拒绝并清空导出状态。seek 或批次取消仍按原规则丢弃迟到结果并重新调度，不改变请求或时间轴。`SubtitleExporter.buildSrt(cues, textForCue)`、`srtTime(ms)` 保持纯编码接口。

#### 保留页面入口

`content.js` 保留 URL/导航、CC/播放器事件、runtime 消息、设置/外观 revision、桥探活、原生外观样式及两个面板的构建和接线。字幕启动、停止、换轨排查优先读 `subtitle-session.js`、Reader、Controller、PlayerControls 和生命周期测试；仅在怀疑事件或消息未送达时读取 content 对应入口，无需通读。

`EXPORT_ORIGINAL_SUBTITLES` 和 `EXPORT_TRANSLATED_SUBTITLES` 的 Chrome 监听、mode 参数转发和结果响应留在入口；`retranslateCurrent` 与清缓存消息的发送/回复接线也继续留在入口，捕获 descriptor 和停止顺序由窄接口保证。后续修改导出优先读会话的两个导出方法、Controller 的 `translateAllForExport/finishExport`、Exporter 和生命周期/导出测试；只有改变消息接线或下载交互时才读 content 或 Panel。本阶段不修改后台及其他字幕之外的业务模块。

#### 生命周期回归与清理判据

- `subtitle-session-lifecycle-tests.js` 在隔离 VM 中运行实际 content、SubtitleSession、PlayerControls、Controller、Overlay 和 Exporter；外部 Reader、原生面板与宿主用受控替身，虚拟时钟推进等待，读取器/缓存/批次可延迟结算。覆盖 CC 开关重开、同视频人工/自动轨、SPA 前进后退及迟到结果、seek/暂停/离线恢复、播放器缺席/更换、来源失败/文字稿结果、独立面板需求与部分/完整/并发导出取消。2.2B-1 增加重复启动等待/监听器去重、快照及能力隔离、立即释放等待/换轨/启动定时器、迟到选轨禁止继续读取、缓存启动期间切换 CC 的同步回归。2.2B-2 增加导出资格/实际 URL 守卫、换轨中导出、重复导出成功/停止的立即结算、致命/可重试失败及重试、取消/迟到结果、完成到 SRT 续体之间停止、新会话重开及直通轨缓存持久化期间导出回归。
- `caption-reader-lifecycle-tests.js` 运行实际 Reader/Parser，验证原生捕获超时后的文字稿/直连回退、CC 关闭/导航后捕获等待清理、被动直连、旧视频桥回复拒绝及超时释放。页面级 message dispatcher 保留一个；捕获 timeout/checker 和 pending timeout 必须归零。既有轨道身份、离线缓存、控制器、Overlay 和 SRT 单测继续运行。
- `subtitle-session-browser-tests.mjs` 由完整 Chrome 入口调用，使用合成轨与实际 DOM/MutationObserver 验证 CC 重开、人工/自动轨、播放器替换、旧控制器/Overlay 清理及 SRT；其他跨场景回归继续走原套件。合成页面不等于真实 YouTube 验收。
- 资源清理分层断言：旧控制器的 video/online/offline 监听和 pumpTimer 解除，Overlay DOM、绘制帧、位置订阅和隐藏 class 释放，换轨订阅/轮询退出，导出回调与标记清空；批次迟到结算后 active/pending/cancelled 集合归零。同视频新会话可以合法持有新的监听器，不能要求共享 video 上的监听总数为零。
- 页面级 800ms 导航/面板发现轮询与 Reader message dispatcher 随文档存活。停止立即释放播放器等待与已安排的换轨检查；选轨和 Reader 桥请求靠身份守卫忽略晚到结果，并按原有超时释放。`yt-navigate-start` 先使旧的迷你播放器授权失效，之后按实际播放身份决定会话是否延续。`pagehide` 停止当前字幕会话并释放原生面板，持久化 `pageshow` 走导航初始化流程恢复会话。

#### 原生迷你播放器字幕

- Watch 仍以路由视频作为页面工具身份。迷你态以可见原生信息栏、`#movie_player` 的视频节点和实际播放器视频 ID 确认字幕播放上下文。媒体事件和既有 800ms 导航检查处理同节点换片；短暂隐藏留出转场时间，持续不可用时释放会话。文档失焦仍沿用原有后台播放策略。
- 同视频及同播放器／视频节点继续使用活动会话、轨道、既有译文及 Controller。真实身份变化停止旧会话，仍由 Session 管理 generation。设置面板、文字稿回退、预翻译、导出和外部字幕管理保留 Watch 资格。已启用外部字幕带着同视频绑定和时间轴偏移进入迷你态，播放时显隐切换只影响当前会话。
- Worker 对 Watch 继续核对 `sender.tab.url` 中唯一的 Watch 视频。非 Watch 仅为字幕批次、字幕直连、字幕缓存读取、原生解析时间轴写入和外部绑定读取启用附加守卫。仍需通过扩展 ID、顶层 frame、YouTube 同源和消息字段校验，且 Chrome 传入的文档生命周期须为 `active`。该字段表示当前有效文档，标签页前台状态不参与授权。
- `GET_MINIPLAYER_SUBTITLE_CONTEXT` 只从 Worker 发向同 tab 的指定 `documentId`。内容端同步复核当前路由、迷你画面和实际 ID，并交叉核对可用的原生队列／播放器响应。Worker 在 750ms 内核对返回身份、导航 revision 和真实标签页路由；字幕批次与时间轴写入还绑定有效 session 和 generation。授权按请求即时复核。导航和关闭标签页中止在途授权，字幕批次仍由共享请求的订阅取消和缓存代次守卫隔离。非 Watch 的直连 URL 还须包含唯一且匹配的 `v` 参数。
- 普通、剧院、全屏与迷你 Overlay 共用固定参考画面和有效画面缩放。可见迷你控件与字幕实际重叠时临时限制绘制区域，控件隐藏或退出迷你播放器时恢复目标锚点与按当前画面计算的缩放。迷你态沿用已采样的原生外观或基准样式。
- Cue 或外观变化时从当前已缩放的 DOM 尺寸反算排版尺寸。有效测量完成后统一应用缩放、平移和可见性。零尺寸、未确定的转场态和失效会话隐藏译文层并沿用原生回退规则，等待现有布局事件更新。

## 持久缓存

- 新版设置页的 `EXTERNAL_SUBTITLE_LIST_FILES` 仅返回文件哈希、当前删除确认标识、绑定视频 ID 和各自文件名。可信顶层新版设置页才可读取和按 `EXTERNAL_SUBTITLE_DELETE_FILE` 删除整份文件。标识与当前 Worker、目标和关联快照绑定，关联变化后须重新确认。删除在同一 IDB 事务更新原文、该文件的全部视频绑定和校准、对应译文及分项用量。播放器现有移除仍只解除当前视频绑定。事务后发出对应视频的失效通知，由原字幕会话回退。请求捕获当前视频绑定代次，同文件重新导入也不会复活此前在途译文。

- 普通缓存按总开关及场景分类控制。标题分类涵盖视频、播放列表和章节标题及频道名称；评论分类涵盖评论与回复；字幕分类涵盖视频字幕与外部字幕译文。视频简介、频道说明及社区帖子只依赖总开关。旧版普通统计接口继续返回普通占用字节。新版设置的 `TRANSLATION_CACHE_USAGE` 从同一 IDB 只读事务返回两分项，另返回容量设置与文件/绑定计数。任一分项或旧 local 状态无法确认时保留有效部分并标记总量未知。普通与外部字幕译文同享一个容量上限，按统一 LRU 或 FIFO 顺序淘汰。外部字幕原始文件、绑定与校准不参与计量和淘汰。

- `TranslationCache` 按两份用途元数据计量并在同一事务写入、裁剪和更新用量。全局排序时钟随事务持久化。旧 FIFO 分类内沿用原写入顺序，分类之间用旧序号和稳定规则合并。旧 LRU 分类内沿用原顺序，有可靠访问时间时比较两类候选。正常写入或用户显式调容量时收敛，统计及启动阶段不触发裁剪。显式调容量在缓存关闭时仍有效。超大条目跳过持久化，事务失败回滚。
- 新版 `TRANSLATION_CACHE_CLEAR_ALL` 在同一 IDB 事务清理两类译文并推进两类代次。普通与外部分类清理继续保留。旧 local 字幕缓存独立清理，返回当前普通、外部和早期缓存的实际结果。清空 IDB 时写入本地历史清理标记，只有旧副本清理确认后才解除，防止失败或 Worker 重启时重新导入旧译文。删除原始外部字幕文件仍是独立操作。统计、主动清理和恢复默认复用现有的独立权限及数据边界。
- [translation-cache.js](../src/background/translation-cache.js) 管 IndexedDB、容量与两级代次；[subtitle-cache.js](../src/background/subtitle-cache.js) 管字幕 descriptor 键、业务数据清洗、读写合并、旧 local 迁移及清理协调。Worker 经经典 `importScripts` 在 IDB 模块之后加载适配器模块，创建唯一生产实例，并保留消息授权与清空成功后的标签页通知。适配器没有消息监听器，不调用模型。
- `descriptorKey(descriptor)` 沿用 `ystTranslation:` 和 8 个 URI 编码字段的原顺序：视频、轨道、内容哈希、源语言、模型、目标语言、解析器版本、提示词版本。每个字段仍为非空且不超过 100 字符的字符串；不改变既有宽松校验。`matchesDescriptor(descriptor, message, settings)` 保留原字幕批次的关联校验，轨道和内容哈希由 descriptor 键隔离，不重新读取前端字幕或重算在线请求的哈希。前端 descriptor 生成与 `YTT.Utils.captionHash` 保持原位置。
- `createAdapter({ isTranslation })` 返回 `cacheGet`、`cacheMerge`、`mergeSubtitleEntry`、`cacheGetCaptions`、`cacheDelete`、`translationCacheStatus`、`clearTranslationCache`。迁移 Promise 与清理屏障封装在实例内；生产调用必须复用 Worker 的同一实例。标题（含章节）、简介、评论和帖子的键由各自处理器维护。简介缓存详见[视频简介与快捷收起](#视频简介与快捷收起)。通用 `cacheIdentity` 同时用于请求与会话授权字段，继续留在 Worker。
- 迁移核对旧索引键与条目 descriptor，清洗字幕原文并重新派生内容哈希；无有效原文或身份不符的旧条目沿用原清理规则。迁移先成功写入 IDB，再移除对应 local 条目；失败保留可重试条目与索引，释放失败的迁移 Promise，下次访问重试。迁移合并优先保留 IDB 中已有译文与时间轴，普通合并以新数据覆盖同 Cue，保留其他 Cue；普通单次最多处理 15 个译文、迁移最多 50000 个，仍过滤无效 Cue ID 和空译文并沿用长度限制。
- 离线时间轴经 `safeCaptionData` 校验视频、Cue 数量/字段和整体大小，清除 `selectedTrack.baseUrl`。`cacheGetCaptions` 保留视频校验及全局/字幕开关，等待迁移后调用 IDB 的 `captions(videoId, trackKey)`；IDB 使用原视频索引从最近记录倒序查找，有轨道条件时精确匹配 `captionData.trackKey`，省略轨道时返回该视频最近可用时间轴。
- 字幕处理器接收批次、缓存适配器接收 `CACHE_MERGE` 时，在异步读取设置或迁移前记录全量代次和该 descriptor 的独立代次。单条删除在排入 IndexedDB 队列时推进该条代次，写事务核对两级代次。字幕在同代内继续共享请求；删除后的新批次不加入旧任务，仍有效的旧订阅者可以收到译文，但其过期结果不再回填。其他 descriptor 和已渲染译文不受单条删除影响。
- 两级代次仅保存在当前 Worker 内存中；`yst-translation-cache` v3 为 v2 的两类译文补充 FIFO 索引，完整保留既有 A 类 `entries`/`metadata` 和物理隔离的 B 类外部字幕译文缓存（`external_entries` / `external_metadata`，独立代次 `externalGeneration` / `externalKeyRevisions` 及独立字节分项，键前缀 `ytt-ext-sub:v1:` 不含 `offsetMs`）及 C 类外部字幕原始文件/视频关联（`external_files` / `external_bindings`，不参与 A/B 自动淘汰；移除或替换单一视频绑定时删除该视频专属关联与 B 类译文，仅当无其他视频引用 `fileHash` 时清理共享文件）。外部字幕取消独立云端隐私授权（历史 `externalSubtitleCloudConsent` 键在安装/启动时安全清理）与手动源语言选择控件（保留数据库 `external_bindings.sourceLanguage` 兼容字段而不清理已有文件或缓存，运行时忽略历史手动语言覆盖并以 `"und"` 启动外部会话），与原生字幕共用同一翻译开关、当前生效模型（DeepSeek / Gemini / Chrome 本地）、播放需求及智能分段省流触发链路，导入界面保留非阻塞式隐私说明。云端模型以 `"und"` 自动识别源语言；Chrome 本地模型仅在存在有效翻译需求时，由 `TranslationController.prepareLocalSourceAndCache` 经 `LocalTranslator.detectRepresentativeLanguage` 对多条代表性非空字幕执行一次性识别并在有效会话内复用及按识别语种隔离缓存（文件替换、来源切换、停用或会话失效时中止并丢弃过期识别，检测不可靠或本地模型不可用时中止翻译、绝不回退云端模型，且持续保留原文显示、按钮开关、时间轴校准与 `exportOriginal()`）。
- 外部字幕模式下，`YouTubePlayerControls.setExternalCaptionsMode` 优先复用可用的真实 YouTube 原生 `.ytp-subtitles-button`（保留原 DOM 元素、样式、Tooltip 与位置，接管其点击与非编辑态 `KeyC` 捕获并同步 `aria-pressed` / `data-ytt-external-captions` 以及已确认匹配的 `.ytp-subtitles-button-icon` 现代 24x24 SVG `path[d]` 到外部显示状态，不强制覆盖未知图标变体，通过自写入记录区分扩展自身修改与 YouTube 重写，且不污染 `lastCaptionsState` / `youtubeCaptionsEnabled`）；仅当页面不存在可用的原生字幕按钮（缺失、禁用或原生隐藏）时才可逆隐藏不可用原生按钮并挂载兼容按钮 `#ytt-external-captions-button`（不使用 `.ytp-subtitles-button` 类名）。外部模式通过 `#movie_player.ytt-external-captions-active` 持续抑制 `.ytp-caption-window-container`（与外部字幕开关或 Cue 间隙解耦），退出外部模式、移除外部字幕或离开当前视频后完整恢复原生按钮 `aria-pressed`、`path[d]`、状态及原生开关控制。`SubtitleOverlay` 与 `TranslationController` 共用整数毫秒 `timelineOffsetMs` 实时生效，外部字幕不参与原生文字稿 `getSubtitles()` 匹配，且原生字幕捕获取轨事件在外部模式下不干扰外部会话（移除 `SubtitleSession.setExternalSourceLanguage`）。

## 第 0.5 阶段命名兼容

产品名为 YTT，模块容器为 `globalThis.YTT`。自有 CSS 和 DOM 标识使用 `ytt-`、`--ytt-` 或 `data-ytt-`。下表列出检索到的旧标识和保留原因。

| 标识 | 用途与原因 |
| --- | --- |
| `ystCredentialMigrated` | 本地凭据迁移标记，避免已删除的旧同步 Key 重新迁入。 |
| `ystDeepSeekBudget`、`ystLogs:{tabId}` | 原有会话存储键，确保日志和配额状态仍可按原键读写。 |
| `yst-translation-cache` | 非破坏性升级至 IndexedDB v2，保留原 v1 对象存储 `entries`/`metadata` 与记录结构，并增量新增 `external_entries`/`external_metadata`/`external_files`/`external_bindings`。 |
| `ystTranslation:`、`ystTranslation:index` | 字幕 descriptor 前缀与旧 local 缓存索引，供当前 IDB 查询和既有旧缓存迁移使用。 |
| `YST_PAGE_BRIDGE`、`YST_NATIVE_CAPTION_RESPONSE` | MAIN world 与隔离世界的字幕桥命名空间和响应类型，含对应的消息枚举成员。 |
| `YST_SETTINGS_PANEL`、`yst-toggle-settings-panel` | 播放器面板的 iframe 通道和打开面板的 DOM 事件，发送端与接收端沿用原协议。 |
| `YST_NATIVE_CAPTION_CAPTURE_INSTALLED`、`__ystCapturedCaptions` | MAIN world 的安装标记和捕获 Map。成对保留可避免已有页面重复包装 fetch/XHR，或读取不到旧闭包仍写入的捕获记录。 |
| `⟦YSTn⟧`（如 `⟦YST0⟧`） | 帖子占位符。内容脚本、后台和模型沿用同一格式，旧缓存键及译文内的占位符也能继续匹配。 |
| `data-yst-panel-debug`、`YST_CHROME_BIN` | 兼容已在使用的诊断命令和测试环境。首选 `data-ytt-panel-debug` 和 `YTT_CHROME_BIN`。 |
| 升级测试里的 `YST`、`yst-player-button`、`yst-page-translation-button`、`yst-video-title-translation`、`yst-settings-panel-host`、`yst-post-translation` 和旧显示名 | 用于调用旧基线、核对固定桥接协议、确认刷新后没有旧全局和旧 DOM 控件。 |
| 根目录名 `YST`，以及 V1 交接与 Git 历史中的原名 | 原路径用于保持现有未打包安装的身份，历史快照保留当时的文案和标识。 |

Storage 的 `apiKey` 和所有普通设置键继续沿用，缓存键的结构及解析器/提示词版本也沿用原值。本阶段仅切换品牌与内部命名，原有数据由同一扩展身份直接读取。升级后刷新现有 YouTube 标签页，让页面重新加载整套脚本与样式。

可从根目录复查活跃源码、测试和文档中的旧标识。包含 `system-ui`、`keyStatus` 等子串的普通词不属于曾用名。

```sh
rg -n -i '(?<![a-z])yst|__yst|data-yst' --pcre2 src tests docs README.md AGENTS.md
```
