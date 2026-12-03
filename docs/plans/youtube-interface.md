# 计划：YouTube 界面设置

- **状态**：Shorts 已提交。系统外观已在设备主题下复现，安全的无刷新入口尚未找到，交付暂停。
- **创建日期**：2026-11-21
- **目标范围**：独立设置页新增「YouTube 界面」，依次显示「自动同步系统外观」「隐藏首页 Shorts」「隐藏侧边栏 Shorts」。三个四语开关默认关闭，各自持久保存并同步至已打开的 YouTube 页面。

## 1. 模块职责与状态所有权

| 模块 | 变化 | 职责及状态所有权 |
| --- | --- | --- |
| `src/settings/settings.html`、`settings.js`、`settings.css`、`src/shared/ui-language.js` | 扩展 | 独立设置页复用开关行、强调色和次级文字样式，按顺序排列标题和说明，沿用输入初始化、保存反馈及存储变化回显。词表维护简体中文、英语、日语和韩语。 |
| `src/shared/constants.js`、`src/shared/messages.js`、`src/background/service-worker.js` | 扩展 | 定义设置默认值及专用读取、失效通知。持久配置归可信上下文的 `chrome.storage.local`。Worker 沿用普通 YouTube 顶层授权和现有广播路径，只返回三个布尔值。 |
| `src/content/youtube-interface.js` | 新建 | 页面内唯一设置适配实例。归属包括已应用设置、异步读取版本、路由标记及生命周期。Shorts 样式和主题适配只消费各自的开关。 |
| `src/content/youtube-interface.css` | 新建 | 在首页和原生导视范围内应用可逆的隐藏规则。 |
| `src/injected/youtube-guide-shorts.js` | 新建 | MAIN 内只读完整导航的原生端点，负责无链接导航项的标记及对应观察生命周期。 |
| `src/content/player-panel-host.js`、`src/shared/utils.js` 及现有组件样式 | 复用 | 宿主继续读取网站有效主题并将颜色传给播放器 iframe。其他 YTT 界面继续沿用现有 DOM 观察和主题样式。仅针对复现的主题回归调整所属组件。 |

字幕会话、翻译、缓存、凭据和播放器状态仍由现有模块负责。

## 2. 数据流与边界

- **读取与通知**：设置页按行写入本地布尔键 → Worker 发现相关变化 → 现有 YouTube 广播发送 `YOUTUBE_INTERFACE_SETTINGS_CHANGED` → 页面通过 `GET_YOUTUBE_INTERFACE_SETTINGS` 读取最新快照 → 各开关分别应用。专用通知独立于 `SETTINGS_UPDATED`，避免唤起翻译设置和字幕会话路径。
- **消息合同**：读取请求只含 `type`，在现有 `contentRequest` 严格字段检查和普通 YouTube 顶层来源分支处理。内容脚本只接受来自本扩展的失效通知。设置页通过可信存储写入。渲染脚本以显式 `true` 启用。
- **存储键**：已交付 `hideYouTubeHomeShorts` 和 `hideYouTubeGuideShorts`，默认均为 `false`。`syncYouTubeSystemAppearance` 为后续候选键，待外观功能满足验收条件后引入。
- **注入**：在 manifest 现有普通 YouTube 顶层 ISOLATED 条目加载适配脚本及样式，复用该条目的域名和直播聊天室排除范围。若确认某个原生步骤须在 MAIN 执行，使用独立、窄职责的页面脚本和固定的开关信号。页面信号最多影响本页显示，运行时设置及扩展 API 只在扩展侧处理。
- **生命周期**：初始化先订阅变更再取设置，读取用版本丢弃迟到结果。SPA 路由使用本页现有事件，必要时结合当前 URL 和已激活的首页容器。关闭对应开关即时撤销其标记和监听。页面卸载释放观察器和排队工作，BFCache 恢复时重新读取。简单结构由 CSS 响应，确需读组件身份的分支仅观察相关容器并合并更新。

## 3. 原生行为与实现条件

### 系统外观

- 打开开关后，监听 `matchMedia('(prefers-color-scheme: dark)')` 的变化。调用前确认 YouTube 当前明确为「使用设备主题」，调用经真实页面复验的原生主题流程。「浅色」和「深色」固定偏好由 YouTube 决定。模式或入口无法确认时保留页面现状。
- 实站样本的外观菜单只列出固定深浅色。浏览器通过 DevTools 媒体模拟在浅色、深色间切换，`matchMedia` 正常变化，`html` 和 `ytd-app` 均保持浅色。该结果只覆盖当前固定浅色样本。页面内省发现 `getThemeSettingsToLog()` 将设备模式编码成 `os-dark` 或 `os-light`，仍需用实际启用设备模式的变体验证。已观察到的 `onDeviceThemeChanged` 写入 YouTube 偏好，`onDarkModeToggledAction` 构造带 `themeRefresh` 的 URL 且涉及播放续接。二者均不作为实现入口。
- 2026-11-21 提交 Shorts 后，用临时 Chrome 157 配置复查公开首页和播放页。两页的外观菜单均只有「深色主题」「浅色主题」。在固定浅色和固定深色下反复模拟系统变化，媒体查询的匹配值正确变化，两种固定外观均保持。公开首页通过原生菜单选择深色后，URL 出现 `themeRefresh`，`performance.timeOrigin` 变化，确认这条切换路径替换了文档。
- 第二阶段在已登录 YouTube 的外观菜单看到「使用设备主题」「深色主题」「浅色主题」，当前选项为设备主题。Chrome 订阅页的 `getThemeSettingsToLog().prefsTheme` 与菜单和实际系统外观一致。
- 实测 macOS 深转浅、浅转深，Chrome 的 `matchMedia` 读数和 `change` 事件均变化。DevTools 捕获 YouTube 的 `onDeviceThemeChanged` 收到 `MediaQueryListEvent`。两个方向的站点有效主题、`html` 的 `dark` 属性、`html`／`ytd-app` 实际背景、导航的主题变量，直到事件后的绘制和稳定采样仍维持旧值。深转浅保持背景 `#0f0f0f` 和主文字 `#f1f1f1`，浅转深保持 `#fff` 和 `#0f0f0f`。两次文档都未被替换。隔离 Chrome 的未登录固定浅色播放页也收到真实系统切换事件，并继续呈现浅色。
- 在同一个无播放测试订阅页手动刷新作为对照，文档时间原点变化，新文档按 `os-light` 初始化，背景 `#fff`、主文字 `#0f0f0f`。已登录样本的方法体显示，系统回调只保存设备外观记录，有效主题仍读取根节点。主题更新停在现有文档的有效主题状态，尚未进入组件重绘。
- 已登录样本的原生选项入口写入主题偏好，并在有效主题需变化时分发 `yt-dark-mode-toggled-action`。处理器构造 `themeRefresh` URL，播放页分支还读取播放位置以续接。已核对的 `setMastheadTheme` 只更新顶栏，无法作为整站更新入口。测试期间保留 YouTube 的设备主题选择，结束后恢复 macOS 原先的「自动」外观并关闭测试标签页。
- 源码核查可确认 `PlayerPanelHost` 和悬浮按钮观察 `html`、`ytd-app` 并使用 `YTT.Utils.youtubeTheme` 读取有效主题，面板向现有 iframe 转发 `THEME`。样本的 `--yt-spec-text-primary` 为空，同时提供 `--yt-sys-color-baseline--text-primary` 和 `--yt-sys-color-baseline--base-background`。检查既有回退和相关控件对比度，再决定是否需要调整共享主题读取。播放器关闭期间由原观察生命周期处理，重新打开时读取当时主题。
- 原生路径的验收覆盖双方主题切换、快速切换、三种 YouTube 外观模式、关闭开关、SPA、面板开关，以及页面背景、导航、文字、图标、菜单、评论、播放器周边和播放连续性。DevTools 媒体模拟用于定位，另在实际 macOS 外观切换下验收。
- 禁用页面刷新、偏好写入、大范围颜色覆盖和只切换根 `dark` 属性的方案。若无法识别设备主题或验证原生更新，记录限制并提交替代设计供确认。

### 首页 Shorts

- 同时约束首页路由和当前的 `ytd-browse[page-subtype="home"]`。推荐横栏按专有组件和短视频身份识别，独立卡片按卡片容器及其主链接 `/shorts/<视频 ID>` 识别。横栏整体收起前确认容器只承载 Shorts，混排结构仅处理明确的短视频项。以真实 DOM 样本决定选择器或必要的标记。
- 使用 `display: none` 从布局中隐藏已识别的渲染单元。滚动加载、渲染单元复用及 SPA 往返时复验识别和排列。关闭设置即恢复原节点。实站同时检查普通视频、搜索、频道、Shorts 直达及标题翻译入口。

### 侧边栏 Shorts

- 仅匹配 `ytd-guide-renderer` 中的完整导航项和 `ytd-mini-guide-renderer` 中的迷你导航项。优先使用该导航位置和同源 Shorts 入口链接的组合。实测未登录首页的迷你入口为 `a#endpoint[href="/shorts/"]`。完整导航的 `a#endpoint` 缺少 `href`，其组件数据包含图标身份 `TAB_SHORTS_CAIRO`、`serviceEndpoint.reelWatchEndpoint` 及 `serviceEndpoint.commandMetadata.webCommandMetadata.url === "/shorts/"`。
- 缺少链接时，在 MAIN 只读已确认的原生组件数据，要求对应渲染项和导航容器、Shorts 命令及其入口 URL 一致。只给命中的原生节点设置 YTT 显示标记，由局部样式消费。文字和无范围约束的祖先匹配均不作为识别条件。复验展开、收起、重新挂载、SPA 跳转及关闭恢复。

## 4. 分步执行清单

- [x] 用户确认优先独立交付两个 Shorts 开关。外观功能单独验证，遇到安全无刷新路径的技术阻碍时暂停该功能并等待用户确认替代方案。
- [x] 实现并验证两个 Shorts 开关，独立提交 `285b134 feat: hide YouTube home and guide Shorts`。Chrome 专项及完整套件通过，真实首页两种侧栏隐藏及恢复通过，真实播放页侧栏隐藏通过。首页推荐卡片目前有模拟覆盖。
- [x] 在已登录设备主题样本和隔离未登录样本核对系统事件、原生回调、实际配色及刷新对照。
- [ ] 系统外观交付暂停。待验证可保留当前文档、播放与主题偏好的整站更新路径后，再另行实现和提交开关。
- [x] Shorts 通过 `bash scripts/verify-fast.sh`、本机 Prettier 3.9.10 全范围检查、文档检查、Git 空白检查及 Chrome 专项与完整套件。外观若实现，重复相关验证并补齐实站验收。
- [ ] 对照验收条件，更新 `README.md`、`docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md` 和计划进度。确认 Git 暂存范围后分别提交，通过本地 Git 核对交接状态。

## 5. 交接备注

- **已完成**：Shorts 功能及相关文档在 `285b134`。开工前的 `docs/STATUS.md` 编辑仍在未暂存区。实站和模拟结果见状态页。
- **第二阶段验证**：重新确认隔离未登录样本的固定深浅色均不随 DevTools 媒体切换。现有仓库通过 `bash scripts/verify-fast.sh --format`、`node scripts/check-docs.js`、`git diff --check`，以及 Chrome `--youtube-interface-only` 和 `--player-subtitle-only`。播放器专项首次在重启后等待位置控件可见时超时，单独复跑通过。功能暂停期间只补充调查记录。
- **当前待验证**：真实首页推荐横栏和卡片、实际 YouTube SPA 中完整覆盖，以及系统外观的无刷新更新路径和开关验收。
- **续接入口**：本计划第 3 节记录设备主题实站基线。当前可在用户主动刷新订阅页等无播放页面时应用系统外观，播放期间可等结束再刷新。若确认缩小范围，可单独核验 YTT 自身组件跟随 YouTube 已生效主题的颜色与对比度，入口为 `PlayerPanelHost`、`YTT.Utils.youtubeTheme` 及相应视图。整站实时同步仍待独立验收。
