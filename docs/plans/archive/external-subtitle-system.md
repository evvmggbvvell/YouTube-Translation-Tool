# 计划：YTT 第二阶段——外部字幕系统正式开发

- **状态**：已完成（已归档）
- **创建日期**：2026-11-28
- **目标范围**：在保留已验收的播放器主菜单、字幕来源二级页及原生字幕快捷切换基础上，正式接通 SRT/VTT 外部字幕导入与解析、IndexedDB 持久存储与三类数据域隔离、原生位置图形字幕按钮接管与 `KeyC` 快捷键、统一 `SubtitleSession` 播放/翻译/双语/实时时间轴校准（`offsetMs`）/导出，以及独立设置页「外部字幕」缓存统计与清理。**明确不做什么**：不开发 OCR、ASR、MSE Hook、音频捕获、视频上下文分析、画面翻译、多源字幕融合、ASS/SSA/ZIP 解析、云同步或完整文件管理器。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| `src/shared/messages.js` | 扩展 | 新增外部字幕存储、缓存统计/清理、云端隐私授权及面板交互消息常量与错误码 | 消息授权校验与业务逻辑 | 无（冻结常量） | 无 |
| `src/shared/ui-language.js` | 扩展 | 补充外部字幕导入、状态提示、源语言选择、云端授权确认、设置页管理四语词条 | DOM 渲染 | 无（词表） | 无 |
| `src/content/external-subtitle-parser.js` | 新建 | UTF-8/UTF-8 BOM/UTF-16 BOM 解码、SRT 解析（复用 `SubtitleParser.timeExpressionMs` / 文本清洗）、VTT 委托 `SubtitleParser.parseWebVtt`、安全限制（文件大小 ≤ 2MB、Cue ≤ 10000、单条 ≤ 2000 字符、防 HTML/脚本注入）、文件内容哈希计算 | 文件选择器 UI、IndexedDB 存储、翻译调度 | 无（纯解析与校验） | `SubtitleParser`、`YTT.Utils`、`YTT.Messages` |
| `src/background/translation-cache.js` | 扩展 | 将 IndexedDB `yst-translation-cache` 升级至 v2（保留 `entries`/`metadata` 不变），新增 `external_entries`、`external_metadata`、`external_files`、`external_bindings` 四个 store；暴露受限底层事务操作 | 外部字幕业务规则与消息路由 | A 类 `generation`/`keyRevisions`、B 类 `externalGeneration`/`externalKeyRevisions`、C 类 `externalFilesGeneration` | `YTT.Constants` |
| `src/background/external-subtitle-store.js` | 新建 | 管理 C 类外部字幕原始文件/视频关联（去重存储、引用计数防误删、替换清理旧文件）与 B 类外部译文缓存读写/独立容量淘汰/独立统计与清理；处理过期写入与跨标签页广播 | A 类普通缓存、模型请求、UI 渲染 | 外部数据域协调锁 | `TranslationCache`、`SubtitleCache`、`YTT.Constants` |
| `src/background/subtitle-translation.js` & `service-worker.js` | 扩展 | `MessageRouter` 精确授权：内容页操作当前 `videoId` 外部文件/关联与 B 类外部译文缓存；可信设置页查询三类统计、清除 B 类外部译文、删除全部 C 类外部文件；字幕翻译处理器支持 `sourceType: "external"` 独立缓存键（排除 `offsetMs`） | 修改 API Key/模型注册表/提示词或放宽页面权限 | 无（委托 `external-subtitle-store.js`） | `ExternalSubtitleStore`、`TranslationCache` |
| `src/content/youtube-player-controls.js` | 扩展 | 实现可逆外部字幕按钮适配：外部模式下隐藏原生 `.ytp-subtitles-button` 并原位挂载同尺寸标准图形字幕按钮 `#ytt-external-captions-button`（实心白底深色线=开、白轮廓白线=关，无 CC 字母/红线/红点）及接管 `KeyC` 快捷键；退出或切视频完整恢复原生按钮 | 字幕解析、翻译调度、持久存储 | 外部按钮 DOM 引用、外部模式显示回调 | 页面 `#movie_player` |
| `src/content/translation-controller.js` & `subtitle-overlay.js` & `subtitle-exporter.js` | 扩展 | 支持整数毫秒 `timelineOffsetMs`（`setTimelineOffset` 实时生效，不修改原始 Cue、不重译已完成 Cue）；`SubtitleOverlay` 在外部模式开启时可逆隐藏原生字幕层；导出使用 `offsetMs` 快照并处理负时间边界 | 持久存储读写、按钮控制 | 各自 `timelineOffsetMs` 渲染/窗口状态 | `YTT.SubtitleCache`、`YTT.Utils` |
| `src/content/subtitle-session.js` & `content.js` | 扩展 | `SubtitleSession` 统一持有当前活动来源（`youtube` / `external`）、外部文件身份、外部显示开关、`offsetMs` 与云端隐私授权门控；`content.js` 处理导航自动恢复、按钮回调接线与面板消息转发 | 独立维护第二套会话或直接操作 IDB | `session`、`externalState`（随视频生命周期同步） | `ExternalSubtitleParser`、`YouTubePlayerControls`、`TranslationController`、`SubtitleOverlay` |
| `src/panel/panel.html` / `panel.css` / `panel.js` | 扩展 | 接通主菜单「外部字幕」来源展示、二级菜单外部字幕勾选与文件名截断、三级页面原生文件选择（`<input type="file" accept=".srt,.vtt">`）、条数/源语言显示/紧凑选择、「使用外部字幕」按钮、实时偏移校准、移除确认弹窗与云端授权提示 | 直接操作 IDB 或持有 Controller 私有状态 | 面板展示态与本地文件读取临时态 | `content.js` 消息、`YTT.UILanguage` |
| `src/settings/settings.html` / `settings.js` | 扩展 | 在「数据与管理」页新增独立「外部字幕」管理卡片（文件数与容量、外部译文容量、清除外部译文、二次确认删除全部外部文件） | 播放器专属控件 | 无 | Worker `settingsRequest` |

## 2. 关键技术方案细节

### 2.1 播放器字幕按钮接管方案（第 02 节）
- **为何采用原位可逆替代按钮**：YouTube 在无原生字幕的视频上会将 `.ytp-subtitles-button` 设为禁用或由播放器内部状态周期覆写其图标与 `aria-pressed`，且部分实验 UI 使用 CC 字母图标而非图形字幕图标。
- **身份隔离与可逆接管实现**：
  - 替代按钮 `#ytt-external-captions-button` **不使用 `.ytp-subtitles-button` 类名**（避免 `nativeCaptionButton()` 与原生观察器混淆身份），而是使用 `.ytp-button.ytt-external-captions-button` 复用原生控制栏按钮尺寸、间距与悬停样式。
  - 进入外部字幕模式时，保存原生 `.ytp-subtitles-button` 的 `style.display` 与 `tabIndex` 后将其隐藏（`display: none`、`tabIndex = -1`、`aria-hidden="true"`、`data-ytt-native-hidden="true"`），紧邻其后插入 `#ytt-external-captions-button`（设置正确的 `aria-label` 与 `aria-pressed="true" | "false"`），内部仅使用标准原生图形字幕 SVG（开启：白色实心圆角矩形 + 深色字幕线条；关闭：白色矩形轮廓 + 白色字幕线条；禁止 CC 字母、红线、红点）。
  - 同一时间只有一个可见字幕按钮；点击外部按钮仅触发 `onToggle(!visible)`，绝不触发原生点击。
  - 在 `window` 捕获阶段监听 `keydown`（`code === "KeyC"`，无修饰键、非 `event.repeat` 长按重复、焦点不在 `input`/`textarea`/`select`/`isContentEditable`），外部字幕模式下拦截并切换外部字幕显示，否则放行给 YouTube 原生快捷键。
  - 切回 YouTube 字幕、移除外部字幕、播放器重建或切换视频时，立即移除 `#ytt-external-captions-button` 并完整还原原生 `.ytp-subtitles-button` 的 `display`、`tabIndex` 与 `aria-hidden`。

### 2.2 三类数据域物理隔离与持久存储方案（第 05–06 节）
- **IndexedDB `yst-translation-cache` 升级至 v2**：
  - **A 类（普通翻译缓存）**：保留原 `entries` 与 `metadata` store 及 `generation`、`keyRevisions`、`trim` 策略不变。
  - **B 类（外部字幕翻译缓存）**：新增 `external_entries`（索引 `lastUsed`、`video`、`fileHash`）与 `external_metadata`（独立 `bytes`、`clock`），使用独立 `externalGeneration`、`externalKeyRevisions` 与独立容量上限（复用 `cacheCapacityMB` 独立计算，不与 A 类混算或互相淘汰）。外部缓存键格式：`ytt-ext-sub:v1:<videoId>:<fileHash>:<sourceLanguage>:<modelId>:<targetLanguage>:<parserVersion>:<promptVersion>`（**不包含 `offsetMs`**）。
  - **C 类（外部字幕原始文件及视频关联）**：新增 `external_files`（主键 `fileHash`，存 `rawText`、`format`、`bytes`、`createdAt`）与 `external_bindings`（主键 `videoId`，索引 `fileHash`，存 `fileHash`、`fileName`、`format`、`sourceLanguage`、`offsetMs`、`activeSource`、`visible`、`updatedAt`）。**C 类绝不参与 A/B 类自动淘汰**。
- **清理合同**：
  - 清除 A 类普通缓存：仅清 `entries`，保留 B、C 类。
  - 清除 B 类外部译文：仅清 `external_entries`，保留 A、C 类。
  - 移除当前视频外部字幕：删除 `external_bindings[videoId]` 及该 `(videoId, fileHash)` 的 B 类译文；仅当无其他 `videoId` 绑定该 `fileHash` 时删除 `external_files[fileHash]`。
  - 删除全部外部字幕文件：递增 `externalFilesGeneration` 与 `externalGeneration`，清空 `external_bindings`、`external_files`、`external_entries`，保留 A 类。

### 2.3 生命周期与时间轴校准合同（第 08–12 节）
- **统一单会话**：`SubtitleSession` 根据当前视频活动来源（`youtube` / `external`）决定数据源：
  - 切至 `external` 时，无论原生 CC 或 YTT 翻译开关是否开启，只要外部字幕显示开关开启即挂载 `SubtitleOverlay` 显示原文（或开启翻译且获云端授权后显示译文/双语），并可逆隐藏原生字幕层。
  - 关闭外部字幕显示时，保留文件、校准与已完成译文，停止新翻译调度与隐藏标记。
  - 切换视频时停止旧会话并解除按钮接管，保留持久存储，新视频加载时自动查询 `external_bindings[videoId]`：若存在且 `activeSource === "external"` 则自动恢复来源、显示状态、偏移量与有效译文缓存；若 `activeSource === "youtube"` 则保持 YouTube 来源不强切。
- **实时时间轴校准**：`TranslationController` 与 `SubtitleOverlay` 均持有整数毫秒 `timelineOffsetMs`（内部以 `videoTimeMs - timelineOffsetMs` 匹配原始 Cue，不改动原始 Cue 数据），调整偏移量立即同步渲染与翻译窗口，不重建会话、不清除译文、不重译已完成 Cue；导出 SRT 使用 `offsetMs` 快照并安全钳位负时间戳（`Math.max(0, startMs + offsetMs)`）。

## 3. 分步执行清单

- [x] Step 1：外部字幕数据基础——实现 `external-subtitle-parser.js`、升级 `translation-cache.js` v2、新建 `external-subtitle-store.js`、接入 `subtitle-translation.js` 与 `service-worker.js` 授权路由
- [x] Step 2：字幕会话与播放器控制——扩展 `youtube-player-controls.js`（原位图形字幕按钮与 `KeyC`）、`translation-controller.js` / `subtitle-overlay.js` / `subtitle-exporter.js`（`timelineOffsetMs` 与原生隐藏）、`subtitle-session.js` & `content.js`（统一会话、自动恢复与来源切换）
- [x] Step 3：产品 UI 与数据管理——扩展 `messages.js`、`ui-language.js`、`panel.html`/`css`/`js`（原生文件选择、条数/源语言/云端授权/偏移校准/使用与移除确认）及 `settings.html`/`settings.js`（独立外部字幕管理区）
- [x] Step 4：验证与交付——补齐 Node 单元测试（解析/编码/安全、三类存储隔离与代次防护、按钮与会话生命周期、时间轴与导出）与静音 Chrome `--player-subtitle-only` / `--extension-entry-only` 定向验证，运行 `bash scripts/verify-fast.sh`
- [x] Step 5：同步更新 `README.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md`，归档本计划文件

## 4. 交接备注（切换 AI 时必填）

- **已完成**：开发计划已落盘，待用户确认后开始 Step 1 编码。
- **当前阻塞 / 未验证项**：等待用户确认开发计划。
- **下一步最先看的文件**：`src/content/subtitle-parser.js`、`src/background/translation-cache.js`、`src/content/youtube-player-controls.js`
