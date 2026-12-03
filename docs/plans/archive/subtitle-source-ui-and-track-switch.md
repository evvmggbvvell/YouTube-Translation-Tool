# 计划：YTT 新版字幕来源 UI 与原生字幕快捷切换

- **状态**：已完成（已归档）
- **创建日期**：2026-11-28
- **目标范围**：在完全保留现有播放器字幕翻译主菜单视觉与功能的基础上，新增「字幕来源」菜单入口、字幕来源二级页面（YouTube 字幕列表/无可用字幕单行状态、外部字幕入口、内嵌字幕识别/语音识别字幕「未来开发」只读入口）、YouTube 原生字幕双向快捷切换及外部字幕三级页面 UI 骨架。**明确不做什么**：不开发外部字幕真实解析/播放/翻译/时间轴逻辑，不开发 OCR、ASR、MSE Hook、音频采集、视频上下文分析或多源字幕融合，不修改独立设置页布局、模型注册表、API Key 管理或翻译提示词。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| `src/shared/messages.js` | 扩展 | 定义原生选轨与轨道列表桥接/面板消息常量及错误码 | 消息授权与业务逻辑 | 无（冻结常量） | 无 |
| `src/shared/ui-language.js` | 扩展 | 补充字幕来源、无可用字幕、外部字幕、时间轴校准、未来开发等四语词条 | DOM 渲染与状态判断 | 无（词表） | 无 |
| `src/injected/page-bridge.js` | 扩展 | 区分有轨/确认无轨/读取失败，执行 `SET_CAPTION_TRACK` 并核对 `selectedTrack` | 翻译会话、缓存、强制开启 CC | `captures`、桥接请求处理 | 页面 `movie_player` |
| `src/content/youtube-caption-reader.js` | 扩展 | 提供 `getTracksState(videoId)` 与 `selectTrack(videoId, track)`，过滤 `isTranslatedTrack`、按 `trackKey` 区分同语言轨道 | 翻译调度、UI 状态维护 | `pending`、`captureWaiters`、`trackListeners` | `page-bridge.js`、`YTT.Utils`、`YTT.Messages` |
| `src/content/subtitle-session.js` | 扩展 | 提供 `notifyTrackSelection(selectedTrack)`，在满足翻译需求时按现有换轨语义重调度（保留旧译文缓存，隔离过期会话） | 独立维护轨道列表、强制开启翻译/CC | `session`、`generation`、`retainedSubtitles` | `YouTubeCaptionReader`、`TranslationController`、`SubtitleOverlay` |
| `src/content/content.js` | 扩展 | 响应面板 `GET_CAPTION_TRACK_LIST` 与 `SELECT_CAPTION_TRACK`，校验当前 Watch 视频并协调 Reader 与 Session | 轨道列表 UI 状态、直接调用 `movie_player` | 当前页 `videoId`、导航与设置快照 | `YouTubeCaptionReader`、`SubtitleSession`、`PlayerPanelHost` |
| `src/panel/panel.html` / `panel.css` / `panel.js` | 扩展 | 渲染主菜单「字幕来源」行（`data-player-only`）、二级「字幕来源」页与三级「外部字幕」UI；仅在播放器面板生效，独立设置页自动剔除 | 持有翻译会话/Controller 私有状态、伪造导入或选轨成功、真实外部字幕解析 | 面板视图状态（`main`/`source`/`external`）、当前轨道列表展示缓存、外部字幕预览夹具状态（生产默认为空） | `content.js` 消息、`YTT.UILanguage`、`PlayerPanelHost`（`RESIZE`/`CLOSE`） |

## 2. 数据流与边界变更

- **主数据流**：
  1. **读取轨道状态**：Panel 打开或 750ms 轮询 → `content.js`（`GET_CAPTION_TRACK_LIST`）→ `YouTubeCaptionReader.getTracksState(videoId)` → `page-bridge.js`（`GET_CAPTION_TRACKS`）→ 过滤 `tlang` 自动翻译轨后返回 `ready` / `empty` / `error` 及真实 `isSelected` 状态 → Panel 更新主菜单语言标签与二级菜单列表。
  2. **主动切换原生轨道**：用户点击二级菜单轨道 → Panel 发送 `SELECT_CAPTION_TRACK` → `content.js` 校验当前 Watch `videoId` → `YouTubeCaptionReader.selectTrack` → `page-bridge.js`（`SET_CAPTION_TRACK`）尝试 `player.setOption("captions", "track", ...)` 并二次核对 `selectedTrack(player)` → 成功则更新菜单选中态、返回主菜单，并通知 `SubtitleSession.notifyTrackSelection` 在满足翻译条件时自动切换翻译来源（保留旧轨道 IDB 缓存）；失败则保留真实选中状态并提示。
  3. **原生菜单被动切换**：用户在 YouTube 原生设置切换轨道 → `SubtitleSession` 的 `startTrackWatcher`（翻译运行中）或 Panel 轮询（面板打开时）读取最新 `isSelected` → 同步更新菜单与翻译会话。
- **新增/修改消息**：
  - `GET_CAPTION_TRACK_LIST`（Panel → `content.js`，不经过 Worker）
  - `SELECT_CAPTION_TRACK`（Panel → `content.js`，校验 `videoId` 与 `track` 身份，不经过 Worker）
  - `SET_CAPTION_TRACK` / `CAPTION_TRACK_SET_RESULT`（`YouTubeCaptionReader` ↔ `page-bridge.js`，校验 `namespace`、`origin`、`source === window`、`requestId`、`videoId`）
  - 错误码：`TRACK_NOT_FOUND`、`PLAYER_TRACK_SWITCH_UNSUPPORTED`、`TRACK_SWITCH_NOT_APPLIED`
  - **Worker 授权矩阵**：无变更（不新增后台消息或权限）。
- **新增/修改存储与缓存键**：无（旧轨道翻译缓存复用现有 IDB 缓存与 `descriptor`，不新增存储键）。
- **加载顺序影响**：无（全部在现有文件中扩展，`manifest.json` 注入顺序不变）。
- **生命周期与取消责任**：
  - `YouTubeCaptionReader` 负责桥接请求超时与 `videoId` 归属校验，忽略过期视频或过期 `requestId` 回复。
  - `SubtitleSession` 负责在换轨时清理旧控制器、Overlay、监听器和定时器，递增 `generation` 隔离迟到批次。
  - `panel.js` 在面板关闭或视图切换时重置/保留合理视图状态，关闭时回到 `main` 视图。

## 3. 已定决策与否决方案（防止下一任 AI 推翻重来）

- **已定**：
  1. 复用现有 `YTT_PAGE_BRIDGE` 与 `movie_player.getOption/setOption("captions", "track")` 能力，并在写入后二次核对实际 `selectedTrack`；不支持或未生效时明确报错并保留真实状态。
  2. `page-bridge.js` 在确认 `playerResponse` 已就绪且匹配当前 `videoId` 但无可用 `captionTracks` 时，快速返回 `NO_CAPTION_TRACKS`，与 `PLAYER_NOT_READY` / `BRIDGE_TIMEOUT` 等读取失败明确区分。
  3. 仅在 `YouTube 字幕` 列表容器内部开启 `overflow-y: auto`，顶部标题栏与底部「外部字幕 / 内嵌字幕识别 / 语音识别字幕」固定可见；菜单总高度继续由 `PlayerPanelHost` 的可用空间约束。
  4. 所有新增 UI 元素均带 `data-player-only`，独立设置页（`settings.js` / `legacy-settings.js`）保持完全隔离。
- **否决**：
  - 不添加「跟随 YouTube」选项、不复制 YouTube 自动翻译目标语言列表、不按 `languageCode` 合并同语言不同轨道。
  - 不在生产界面伪造外部字幕已导入状态；不实现真实文件解析、OCR、ASR 或音频捕获。
  - 不新增播放器控制栏图标，不接管原生 CC 按钮，选轨时不强制开启原生 CC 或 YTT 翻译开关。

## 4. 分步执行清单

- [x] Step 1：扩展 `messages.js`、`page-bridge.js`、`youtube-caption-reader.js`、`subtitle-session.js` 与 `content.js`，实现轨道状态区分（读取中/失败/无字幕/有轨）与原生字幕双向切换及缓存隔离
- [x] Step 2：扩展 `ui-language.js`、`panel.html`、`panel.css`、`panel.js`，实现主菜单「字幕来源」行、二级「字幕来源」页（含内部滚动、单行无字幕、未来开发只读入口）与三级「外部字幕」页面 UI
- [x] Step 3：补齐 Node 单元测试（轨道区分、消息/选轨、会话换轨、UI 源码边界）与静音 Chrome 定向回归（`--player-subtitle-only` 及专项用例），运行 `bash scripts/verify-fast.sh`
- [x] Step 4：同步更新 `docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md`，归档本计划文件

## 5. 交接备注（切换 AI 时必填）

- **已完成**：计划草案已创建，待用户确认后开始编码。
- **当前阻塞 / 未验证项**：等待用户确认设计草案。
- **下一步最先看的文件**：`src/injected/page-bridge.js`、`src/content/youtube-caption-reader.js`、`src/panel/panel.html`
