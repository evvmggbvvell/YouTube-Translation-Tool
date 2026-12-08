# YTT 完整国际化 · 第一阶段：国际化专项审计报告

> 审计性质：定向源码审计与静态分析（不修改生产代码、不新增语言包、不调用付费 API、不运行全量套件或未授权 Chrome 自动化）。

---

## 1. 当前源码基线与审计范围

- **仓库分支与基线提交**：`main` @ `892028e6c3be6ec7857cda8ca5a33b961684533f`（`feat: remove Language sublabel and add uiTheme setting for settings pages`，2026-12-08）
- **工作区状态**：审计开工前 `git status --short` 为空（干净工作区，无未提交修改）
- **审计范围**：
  - 扩展清单：`manifest.json`（确认无 `_locales/` 目录与 `default_locale` 字段）
  - 共享国际化与常量：`src/shared/ui-language.js`、`src/shared/constants.js`、`src/shared/utils.js`、`src/shared/logger.js`、`src/shared/subtitle-fonts.js`
  - 独立设置页（新版与旧版）：`src/settings/settings.html`、`settings.js`、`settings.css`、`legacy-settings.html`、`legacy-settings.js`、`legacy-settings.css`、`external-subtitle-library.js`、`subtitle-appearance-preview.js`、`subtitle-font-manager.js`
  - 播放器面板：`src/panel/panel.html`、`panel.js`、`panel.css`
  - 后台服务：`src/background/service-worker.js`、`settings.js` 及各翻译场景处理器（仅区分提示词/协议与用户可见文案）
  - 内容脚本与页面桥：`src/content/*`（26 个 `.js`、10 个 `.css`）与 `src/injected/*`（3 个 `.js`）
- **判定口径**：严格区分**用户可见 YTT 界面文案**与**模型系统提示词**、**用户自定义指令**、**YouTube 原始内容/译文**、**内部错误码/消息类型/存储键**及**开发日志/注释**。除特别标注「静态推断风险」或「待实站验证」外，其余结论均来自当前源码直接核验。

---

## 2. 现有国际化架构说明

### 2.1 核心设计与现状

| 维度 | 当前实现（源码依据） |
|---|---|
| 实际支持界面语言 | 4 种：`zh-CN`（简体中文）、`en`（English）、`ja`（日本語）、`ko`（한국어），定义于 `src/shared/constants.js:305` `UI_LANGUAGES` 与 `src/shared/ui-language.js:4` `translatedLanguages` |
| 存储位置、默认值与回退 | 存储于 `chrome.storage.local` 的 `uiLanguage` 键；代码级默认常量 `DEFAULT_UI_LANGUAGE = "zh-CN"`（`src/shared/constants.js:304`）；无效或缺失值在 `ui-language.js:1354` 回退至 `DEFAULT_UI_LANGUAGE`（`"zh-CN"`）；查不到词条或指定语种空值时 `textFor()`（`ui-language.js:1328`）回退至 `source`（即简体中文原文键） |
| 首次安装与升级策略 | 首次安装（`onInstalled` `reason === "install"`）调用 `YTT.BackgroundSettings.initializeInstalledUILanguage()`（`src/background/settings.js:54-70`，由 `service-worker.js:2322` 接线）：读取 `chrome.i18n.getUILanguage()`，若存储中已有合法 `uiLanguage` 则不覆盖；否则 `zh-CN`/`zh-SG`/`zh-Hans*`（不含 `hant`）映射为 `zh-CN`，`en`/`ja`/`ko` 映射为对应语种，其余回退 `en`。旧版升级不触发该函数，保留原配置。**注意**：`resetDefaults()`（`src/background/settings.js:77`）会将 `uiLanguage` 重置为 `"zh-CN"`（见第 10 节） |
| 词表组织方式 | 单文件内联对象 `var strings = { "<中文原文>": [en, ja, ko, (可选 zh-CN 覆写)] }`（`src/shared/ui-language.js:5-1318`，共 1395 行、约 52 KB）。除 `"聊天发送前翻译"`（L517）提供第 4 项 `zh-CN` 覆写 `"翻译消息"` 外，其余 466 个唯一键均为 3 元数组，中文直接使用键名本身 |
| 静态 HTML 文案机制 | 仅扩展文档（`settings.html`、`legacy-settings.html`、`panel.html`）在 `UILanguage.initialize()`（`ui-language.js:1373-1387`）中通过 `TreeWalker(NodeFilter.SHOW_TEXT)` 遍历 `document.head` 与 `document.body`，对 `node.data.trim()` 以及 `[aria-label], [title], [placeholder]` 属性值做精确查表并缓存至 `bindings` 数组 |
| JS 动态文案机制 | 扩展文档通过 `UILanguage.text(source, ...values)` 查表；内容脚本（普通页与直播聊天 iframe）**不调用** `UILanguage.initialize()`，而是各模块自行维护局部 `uiLanguage` 变量并调用 `UILanguage.textFor(uiLanguage, source, ...values)` |
| 动态参数与格式 | `textFor()` 支持 `{0}`、`{1}` 位置占位符正则替换（`ui-language.js:1329-1331`）；不支持单复数、性别或命名参数。`settings.js:1118` 与 `legacy-settings.js:534` 对 `"{seconds} 秒"` 使用手工 `.replace("{seconds}", ...)`，与 `{0}` 机制不统一 |
| 多上下文加载方式 | `manifest.json` 在普通 YouTube 页（`document_start`）、`/live_chat*`（`document_idle`）均直接注入 `src/shared/ui-language.js`；`panel.html` 通过 `web_accessible_resources` 加载；`settings.html` / `legacy-settings.html` 通过 `<script>` 加载；Service Worker **未加载** `ui-language.js` |
| 语言切换通知与重渲染 | 扩展文档：监听 `chrome.storage.onChanged`（`area === "local" && changes.uiLanguage`），触发 `apply()` 更新 `document.documentElement.lang`、全量刷新 `bindings` 并回调 `UILanguage.onChange` 订阅者。<br>YouTube 内容脚本：由 `service-worker.js` 在 `storage.onChanged` 中分别广播 `SETTINGS_UPDATED`、`COMMENT_COMPOSER_SETTINGS_CHANGED`、`CHANNEL_NAME_SETTINGS_CHANGED`、`LIVE_CHAT_TRANSLATION_SETTINGS_CHANGED`，各内容模块各自再发消息拉取 `uiLanguage` 并局部重绘（存在遗漏与过度清理，见第 6 节） |
| Chrome 原生 i18n 使用 | 仅在 `src/background/settings.js:60` 调用 1 次 `chrome.i18n.getUILanguage()`；仓库**不存在** `_locales/` 目录，`manifest.json` 未声明 `default_locale`，未调用 `chrome.i18n.getMessage()` |

### 2.2 架构可行性评价

- **结论：建议复用并渐进演进现有 `YTT.UILanguage` 架构，不建议推倒重建或全面替换为 `chrome.i18n`。**
- **核心理由**：
  1. Chrome 原生 `chrome.i18n.getMessage()` 强制绑定浏览器界面语言，**无法支持 YTT 已有的扩展内实时手动切换界面语言**；因此 `_locales` 只应用于 `manifest.json` 元信息，运行时 UI 必须保留自托管词表体系。
  2. 现有 `YTT.UILanguage` 已具备 `initialize` / `onChange` / `text` / `textFor` 清晰接口与极低耦合度，契合 MV3 经典脚本与零构建工具栈。
  3. 但若直接按当前形态扩至 12 语，将面临三个明确瓶颈：**中文展示文案作 key 引发的静默覆盖与翻译歧义**（已复现 `"翻译"` 动/名词冲突）、**单文件全语种内联导致内容脚本每次注入解析全部 12 语**、以及**HTML `TreeWalker` 依赖空白完全一致导致格式化后静默失配**（已复现 4 处）。下一阶段应在保持 `YTT.UILanguage` 公开契约平滑兼容的前提下，引入稳定语义化 key（或分阶段双轨过渡）、空白规范化/显式 `data-i18n` 绑定、以及按语种拆分资源（详见第 9 节）。

---

## 3. 全部功能模块的国际化覆盖矩阵

状态说明：`完整` = 静态与动态文案均接入且四语齐全；`部分` = 已接入但存在缺漏/硬编码/未刷新；`未接入` = 完全硬编码中文；`不适用` = 当前源码无用户可见文案或未实现。

| 功能模块 | 主要源码文件 | 接入状态 | 覆盖现状与主要问题摘要 |
|---|---|---|---|
| 独立设置页（新版） | `src/settings/settings.html` / `settings.js` / `external-subtitle-library.js` / `subtitle-appearance-preview.js` / `subtitle-font-manager.js` | **部分** | 核心配置项大多已接入四语；但 `settings.html` 有 **32 处未入库中文**（含 `<title>`、8 处控件/子标题、帮助页与关于页大段正文）及 **4 处 Prettier 换行导致的绑定失配**；`settings.js:924` 缺 1 词条；`external-subtitle-library.js` 通过外部回调传 `text` 正常覆盖 |
| 独立设置页（旧版） | `src/settings/legacy-settings.html` / `legacy-settings.js` | **部分** | 主体已接入；`<title>` 与 2 条新版关闭迁移提示硬编码中文；`"{seconds} 秒"` 手工替换 |
| 播放器面板 | `src/panel/panel.html` / `panel.js` | **部分** | 80 处静态文本与 14 处属性已绑定；`<title>` 未入库；`panel.js:1558` `"当前页面未检测到视频"` 缺词条；`localTranslationError` 6 条错误硬编码中文；外部字幕与轨道列表整体较完整 |
| 播放器翻译按钮 | `src/content/youtube-player-controls.js` | **完整** | `字幕翻译`、`外部字幕` 均接入 `UILanguage.textFor`，`setUILanguage()` 同步更新 `aria-label` 与悬浮 tooltip |
| 悬浮翻译按钮 | `src/content/page-translation-button.js` | **部分（重度缺失）** | 仅 Watch 简介 7 条结果反馈走 `UILanguage.textFor`；其余 **52 处**（按钮 7 种路由标签、进度条、各类型计数/失败反馈、诊断导出反馈）全硬编码中文；切换语言后未调用 `syncLabel()` |
| 视频标题 | `src/content/video-title-translation.js` | **未接入** | `查看译文` / `显示译文` / `查看原文`（L160, L410）虽在词典中有四语，但模块未调用 `UILanguage` 且不监听语言切换；`localTranslationError` 返回中文 |
| 视频简介 | `src/content/video-description-translation.js` | **部分** | Watch/Shorts 按钮（`查看简介原文`、`显示简介译文`、`收起`、`查看原文`、`显示译文`）已接入 `uiText()`；但 `refreshUiLanguage()` 不刷新搜索预览/播放列表简介切换按钮；`localTranslationError` 返回中文 |
| 播放列表 | `title-detector.js` / `video-title-translation.js` / `video-description-translation.js` | **部分** | 共用标题切换按钮未接入 `UILanguage`；悬浮按钮中的播放列表简介反馈（L595-602）硬编码中文 |
| 频道名称 | `src/content/channel-name-translation.js` | **部分** | 频道页按钮与状态（`翻译频道`、`翻译中…`、`收起译文`、`名称无需翻译` 等）已接入并响应 `CHANNEL_NAME_SETTINGS_CHANGED`；`localTranslationError` 返回中文 |
| 频道说明 | `src/content/channel-description-translation.js` | **部分** | 频道弹窗按钮与状态已接入；但搜索页收到 `SETTINGS_UPDATED` 时误触发 `clearSearch()`（**P1**）；`localTranslationError` 返回中文 |
| 搜索结果 | `video-title-translation.js` / `video-description-translation.js` / `channel-name-translation.js` / `channel-description-translation.js` / `page-translation-button.js` | **部分** | 卡片切换按钮走 `video-title-translation.js`（未接入）或简介模块；悬浮按钮搜索页标签与汇总反馈全硬编码中文 |
| Shorts | `video-description-translation.js` / `comment-translation.js` / `video-title-translation.js` / `page-translation-button.js` | **部分** | Shorts 说明弹窗切换按钮已接入；Shorts 标题/评论/悬浮按钮进度与提示（含 `"请先打开 Shorts 评论面板"`）未接入 |
| 评论与回复 | `src/content/comment-translation.js` | **未接入** | `正在翻译`、`翻译失败 · 重试`、`显示译文`、`查看原文`（L473-505）全硬编码中文；`retry.title` 复用 `localTranslationError` 硬编码中文 |
| 社区帖子 | `src/content/community-post-translation.js` | **未接入** | `收起`、`展开`、`显示译文`、`查看原文`（L497-501）虽在词典中有四语，但模块未调用 `UILanguage` |
| 发送前翻译（评论/直播） | `src/content/draft-composer.js` / `comment-composer-translation.js` / `live-chat-translation.js` | **部分** | 按钮与指令弹窗主体已接入，但因 `"翻译"` 重复键覆盖导致英文按钮错显 `Translation`；`draft-composer.js` 8 条云端/保存错误及 `comment-composer-translation.js` 2 处提示硬编码中文；紧凑语言缩写含 `"简中"/"繁中"/"日"` |
| 直播聊天（接收） | `src/content/live-chat-receiver-translation.js` | **部分** | 仅顶部自动开关提示与 `aria-label` 已接入；单条消息 `原文`/`译文` 切换按钮及 12 条本地/云端错误与退避提示硬编码中文，且切换语言不刷新已挂载消息按钮 |
| 直播回放 | `src/content/live-chat-receiver-translation.js` | **部分** | 与直播聊天接收共用同一实现，存在相同的消息切换按钮与错误提示硬编码问题 |
| 原生时间轴 / 文字稿 / 章节 | `src/content/native-panel-translation.js` | **未接入** | 按钮文案 `"翻译"` 与 `aria-label` `"翻译在此视频中的内容"`（L210, L215）硬编码中文 |
| 模型管理 | `settings.html` / `settings.js` / `constants.js` | **部分** | 服务商折叠区与模型说明大多已接入；`settings.html` 中 `"全局默认设置"`、`"发送前翻译模型（评论与直播草稿）"`、`"直播与回放接收模型"` 未入库 |
| API Key 管理 | `settings.html` / `settings.js` / `legacy-settings.js` | **完整** | 配置、保存、删除确认、连接测试、生成测试及状态反馈均已接入四语（注：`settings.html` 帮助页中的配置指南段落存在换行失配与未入库） |
| Chrome 本地翻译 | `settings.html` / `settings.js` / `panel.js` / `utils.js` / `live-chat-receiver-translation.js` | **部分** | 设置页「管理语言包」入口与错误提示已接入；但共享 `Utils.localTranslationError()` 6 条核心状态/错误提示及直播接收 3 条本地提示全部硬编码中文 |
| 缓存管理 | `settings.html` / `settings.js` / `external-subtitle-library.js` | **完整** | 容量、总用量、分类明细、清理确认、超时与部分失败反馈均已接入四语（英文单复数与数字本地化属 P3 优化） |
| 恢复默认设置 | `settings.html` / `settings.js` / `src/background/settings.js` | **部分（策略缺陷）** | 按钮、确认弹窗与结果提示四语完整；但执行复位后 `uiLanguage` 被硬重置为 `"zh-CN"`（**P1**） |
| YouTube 界面增强 | `settings.html` / `youtube-interface.js` | **完整** | 设置页中「隐藏首页 Shorts」「隐藏侧边栏 Shorts」等开关已接入四语；播放器原生菜单展开增强无自有用户可见文案 |
| 扩展元信息 | `manifest.json` | **未接入** | 无 `_locales/` 与 `default_locale`；`description` 硬编码中文，`name` / `action.default_title` 硬编码英文 |
| 其他：内嵌字幕识别 / 语音识别 | `src/panel/panel.html` | **不适用（占位项）** | 仅播放器来源子页保留「未来开发」占位标签，该标签已接入四语；功能本体尚未实现 |
| 其他：标题调试 / 简介诊断 / 日志 | `title-debug.js` / `watch-description-diagnostics.js` / `logger.js` | **部分（开发者工具）** | 开发者工具面板入口文案部分未入库（`"基础诊断日志"`、`"目标 YouTube 标签页"`、`"无法读取标签页列表"`）；内部日志事件文本（`logger.js`、各模块 `log(...)`）归类为开发日志，不判定为面向普通用户的 i18n 缺陷 |

---

## 4. 当前语言包词条完整性统计

### 4.1 统计口径说明

以下数据均由只读脚本直接解析 `src/shared/ui-language.js`（1395 行）并扫描全部 `src/**/*.{js,html,css}` 源码得出，不作估算或编造百分比：

| 统计维度 | 数值 | 口径说明 |
|---|---|---|
| 词典原始声明条目数 | **474** | `ui-language.js` 中 `var strings = { ... }` 顶层属性声明总数 |
| 词典唯一词条数（Unique Keys） | **467** | 运行时 JS 对象去重后的有效键总数 |
| 重复定义键数 | **7** | 同一键在 `strings` 中出现 2 次，后者静默覆盖前者（3 处译文存在语义/措辞冲突） |
| 各语种词典内缺失译文数（en / ja / ko / zh-CN） | **0 / 0 / 0 / 0** | 467 个唯一键在 `en`、`ja`、`ko` 三个槽位均非空；`zh-CN` 使用键名本身（1 条含第 4 项覆写 `"聊天发送前翻译" -> "翻译消息"`） |
| 词典内占位符数量/序号不一致数 | **0** | 467 个唯一键的 `{0}`/`{1}`/`{2}` 占位符在 4 语间完全一致（注：`"{seconds} 秒"` 使用命名占位符 `{seconds}`，4 语内部一致但不符合 `{0}` 规范） |
| 源码中实际引用的唯一词条数 | **420**（含 4 条换行失配键实际仅 416 条运行时生效） | 在 `src/` 除 `ui-language.js` 外全部 `.js`/`.html` 中出现过精确匹配的唯一键数 |
| 源码中总引用出现次数 | **2,245** | 上述 420 个键在 `src/` 中的精确出现总次（含 HTML 静态绑定与 JS 调用） |
| HTML 换行导致的运行时绑定失配键数 | **4** | `settings.html` 中 4 段帮助页正文在词典中存在完整四语译文，但因 Prettier 换行插入 `\n` 与缩进空格导致 `node.data.trim()` 匹配失败 |
| 确认无引用的疑似废弃词条数 | **43** | 467 − 420 − 4 = 43 条（多为旧版设置页重构、缓存入口合并或文案精简后遗留的历史词条，例如 `"外部字幕文件选择与时间轴同步暂未接通，后续版本可用。"`、`"设置模式"`、`"开发者模式"`、`"此模型暂未接入，请选择 DeepSeek 进行翻译。"` 等） |
| JS 已调用但词典缺失的 Key 数 | **2** | `src/panel/panel.js:1558` `"当前页面未检测到视频"`、`src/settings/settings.js:924` `"无法读取标签页列表"` |
| HTML 静态未入库用户可见中文位置数 | **36** | `settings.html` 32 处 + `legacy-settings.html` 3 处 + `panel.html` 1 处（已排除多语示例句与纯数字/符号） |
| JS 硬编码用户可见中文位置数（含未接入模块） | **95** | 详见第 5 节按模块统计（已排除模型系统提示词、内部日志、正则、协议常量与注释） |
| CSS `content:` 伪元素可见文字数 | **0** | 全部 12 份 `.css` 文件中无包含自然语言文字的伪元素 `content` |

### 4.2 词典中 7 处重复键明细

| 词条键 | 行号 | 冲突情况与实际影响 |
|---|---|---|
| `"翻译"` | L519 / L1045 | **语义冲突（确认 Bug）**：L519 为动词 `["Translate", "翻訳", "번역"]`，被 L1045 名词 `["Translation", "翻訳", "번역"]` 覆盖；英文界面所有发送前「翻译」按钮错误显示 `Translation` |
| `"删除外部字幕文件失败。"` | L111 / L938 | **单复数冲突**：L111 `...file.` 被 L938 `...files.` 覆盖，单文件删除失败时英文误用复数 |
| `"跟随系统"` | L819 / L1120 | **日/韩措辞冲突**：L819 `システムに合わせる` / `시스템 설정 따르기` 被 L1120 `システムに従う` / `시스템 설정 따름` 覆盖 |
| `"取消"` | L493 / L1229 | 译文一致，纯冗余 |
| `"翻译目标语言"` | L518 / L959 | 译文一致，纯冗余 |
| `"字幕"` | L914 / L1046 | 译文一致，纯冗余 |
| `"保存"` | L967 / L1230 | 译文一致，纯冗余 |

---

## 5. 按模块分类的缺失文案清单

> 以下仅统计**面向用户的 YTT 界面文案**；明确**排除** `src/background/*.js` 中的大模型系统提示词（`title-translation.js`、`subtitle-translation.js`、`channel-name-translation.js`、`channel-description-translation.js`、`video-description-translation.js`、`live-chat-cloud-translation.js`、`service-worker.js:884-933`）、`constants.js:417-420` 专有名词忠实规则、以及内部诊断日志（`logger.js`、`content.js:976`、`subtitle-overlay.js`、`translation-controller.js`、`youtube-caption-reader.js`、`page-bridge.js`、`watch-description-diagnostics.js`）。

1. **独立设置页（新版）`src/settings/settings.html` & `settings.js`**（32 处未入库 + 4 处换行失配 + 1 处缺键）
   - 文档标题：`"YTT.Settings · YouTube Translation Tool 设置"`
   - 控件/分组标签与提示（8 处）：`"按钮位置"`、`"全局默认设置"`、`"发送前翻译模型（评论与直播草稿）"`、`"直播与回放接收模型"`、`"当前主标题与推荐标题开启状态不同，切换后将统一同步。"`、`"自动扫描间隔"`、`"基础诊断日志"`、`"目标 YouTube 标签页"`
   - 帮助页与关于页（23 处未入库 + 4 处换行失配）：`"以下使用说明内置于本地扩展中，不会发起任何网络请求。"`、`"快速入门"`、入门步骤 2–3、`"DeepSeek API Key 配置"`、`"Gemini API Key 配置"`、`"Chrome 本地翻译与语言包"`、字幕/页面/评论/直播/常见问题说明、`"当前版本："`、`"当前版本更新记录"` 及 4 条更新项、`"隐私与数据处理说明"` 及正文；另有 4 段已入库但因 HTML 换行导致绑定失败的段落（`settings.html` 帮助页）
   - JS 缺键（1 处）：`settings.js:924` `locale.text("无法读取标签页列表")`
2. **独立设置页（旧版）`src/settings/legacy-settings.html`**（3 处）
   - `<title>`：`"YTT.Settings · YouTube Translation Tool 旧版设置"`
   - 迁移提示：`"标题翻译总开关已在新版设置中关闭，开启下方任一开关即可恢复。"`、`"发送前翻译已在新版设置中关闭。"`
3. **播放器面板 `src/panel/panel.html` & `panel.js` & `src/content/player-panel-host.js`**（3 处）
   - `panel.html` `<title>`：`"YTT.PlayerPanel · YTT 字幕控制面板"`
   - `panel.js:1558`：`t("当前页面未检测到视频")`（词典无此 key）
   - `player-panel-host.js:352`：`frame.title = "YTT 字幕控制面板（YTT.PlayerPanel）"`
4. **共享本地翻译错误与语言名 `src/shared/utils.js`**（7 处，跨 9 个模块生效）
   - `localTranslationError()`（L130-147）：6 条 Chrome 本地翻译错误（繁忙、不可用、不支持语言对、无法识别原文语言、模型尚未就绪、正在准备本地模型）
   - `languageLabel()`（L203）：兜底回退 `"未知语言"` 未走 `UILanguage`
5. **悬浮翻译按钮 `src/content/page-translation-button.js`**（52 处）
   - 按钮标签与 `aria-label`（L130-140，7 处）：`"翻译帖子和评论"`、`"翻译帖子正文"`、`"翻译标题和评论"`、`"翻译搜索结果"`、`"翻译说明和评论"`、`"翻译视频标题"`、`"翻译已加载的评论"`
   - 状态与进度（L368-376，4 处）：`"正在翻译"`、`" · ${failed} 条失败"`、`"继续滚动可翻译更多"`、`"已翻译 ${translated}/${limit}${failures} · ${next}"`
   - 标题/简介/Shorts/帖子/评论/频道名/频道简介/简介预览/播放列表简介结果反馈（L451-602，39 处）：含大量中文拼接（如 `"已翻译 " + applied + " 个标题"`、`cached + " 个使用缓存"` 等）
   - 诊断导出反馈（L652-656，2 处）：`"暂无可导出的标题诊断记录"`、`"已导出标题诊断 JSON（共 ${detail.count} 条，异常/失败 ${detail.problemCount} 条）"`
6. **评论阅读 `src/content/comment-translation.js`**（4 处）
   - L473 `"正在翻译"`、L477 `"翻译失败 · 重试"`、L505 `"显示译文"` / `"查看原文"`
7. **社区帖子 `src/content/community-post-translation.js`**（4 处）
   - L497-501 `"收起"` / `"展开"` / `"显示译文"` / `"查看原文"`
8. **视频/播放列表标题 `src/content/video-title-translation.js`**（4 处）
   - L160 `"查看译文"` / `"查看原文"`、L410 `"显示译文"` / `"查看原文"`
9. **原生时间轴/文字稿/章节 `src/content/native-panel-translation.js`**（2 处）
   - L210 `aria-label="翻译在此视频中的内容"`、L215 `"翻译"`
10. **发送前翻译 `src/content/draft-composer.js` & `comment-composer-translation.js`**（13 处）
    - `draft-composer.js:8-18, 214`（9 处）：7 条云端错误提示、通用 `"翻译失败，请重试。"`、`"目标语言保存失败，请重新选择。"`
    - `comment-composer-translation.js:33-36, 433, 1085`（4 处）：紧凑语言缩写 `"简中"`/`"繁中"`/`"日"`、`"翻译目标语言："` + 语言名拼接、`"评论超过 ${COMMENT_COMPOSER_TEXT_LIMIT} 字上限，请精简后再翻译。"`
11. **直播与回放接收 `src/content/live-chat-receiver-translation.js`**（16 处）
    - 消息级切换按钮（L344-365，4 处）：`"原文"` / `"译文"`、`aria-label` `"查看原文"` / `"查看译文"`
    - 错误与退避反馈（L435, 557, 608-612, 630-641, 1098, 1212，12 处）：含本地翻译失败/语言包未就绪、云端退避/余额/Key/限流/截断提示、以及 `"，" + new Date(result.retryAt).toLocaleString() + " 后可重试"`
12. **扩展元信息 `manifest.json`**（1 处中文 + 2 处固定英文）
    - `manifest.json:6` `description` 硬编码简体中文；`name` / `action.default_title` 无本地化

---

## 6. 国际化架构与状态隔离问题（三套语言系统审计）

### 6.1 三套语言系统边界核查

- **YTT 界面语言**：`chrome.storage.local.uiLanguage`（仅影响 YTT 自身 UI 文案与 `<html lang>`）。
- **YTT 各场景翻译目标语言**：`targetLanguage`（全局阅读/字幕/标题/简介/频道/评论/帖子/直播接收）、`commentComposerTargetLanguage`、`chatComposerTargetLanguage`（独立配置，不随 `uiLanguage` 变化）。
- **YouTube 原生界面语言**：YouTube 站点自身语言（控制原生按钮文字、轨道显示名、`aria-label` 等）。

### 6.2 切换 `uiLanguage` 时的全链路影响核查

| 检查项 | 当前实际表现（源码调用链） | 是否隔离 |
|---|---|---|
| 字幕会话重启 / 字幕译文清除 | `service-worker.js:194-204` 广播 `SETTINGS_UPDATED`（`translationIdentityChanged: false`）→ `content.js:319-329` 判定 `identityChanged = false`，**不停止/不重启 `subtitleSession`**，仅调用 `playerControls?.setUILanguage()` | **安全隔离** |
| 评论 / 帖子 / 标题 / 简介译文清除 | `service-worker.js:206-273` 不广播 `COMMENT_SETTINGS_CHANGED` / `POST_SETTINGS_CHANGED` / `VIDEO_TITLE_SETTINGS_CHANGED` / `VIDEO_DESCRIPTION_SETTINGS_CHANGED`；`video-description-translation.js:3781` 收到 `SETTINGS_UPDATED` 仅调用 `refreshUiLanguage()` | **安全隔离** |
| **频道说明（搜索结果页）译文清除** | `service-worker.js:194` 广播 `SETTINGS_UPDATED` → **`channel-description-translation.js:1054-1063` 未判断 `message.translationIdentityChanged`，直接执行 `if (currentSearchRoute()) { clearSearch(); scheduleSearch(); }`**，清空搜索结果页全部已译频道简介预览！ | **隔离破坏（P1）** |
| 频道名称译文清除 | `service-worker.js:274-278` 广播 `CHANNEL_NAME_SETTINGS_CHANGED` 且 `resetTranslation: false` → `channel-name-translation.js:716` 跳过重置，仅刷新 `locale` | **安全隔离** |
| 直播自动翻译中断 / 本地实例销毁 | `service-worker.js:285-329` 不取消云端会话，`LIVE_CHAT_TRANSLATION_SETTINGS_CHANGED` 中 `reset: false` → `live-chat-receiver-translation.js:1327,1199` 不调用 `stopAndReset()`，仅更新 `uiLanguage` 并 `updateControls()` | **安全隔离** |
| 发送前草稿与自定义指令丢失 | `comment-composer-translation.js:1479-1488` 收到 `localeChanged: true` 仅调用 `syncComposerEnabled()` 更新 `uiLanguage` 与 `controller.syncLocale()`，不调用 `invalidate()`；`live-chat-translation.js:1508` 仅 `language.refresh()` | **安全隔离** |
| 翻译缓存失效 / 额外云端请求 | `uiLanguage` 不参与任何缓存键或 `cacheModelId` 计算，不触发 `TRANSLATION_CACHE_CHANGED`，不发起任何云端 API 请求 | **安全隔离** |
| 其他设置被意外修改 | 切换 `uiLanguage` 仅写 `chrome.storage.local.set({ uiLanguage })`。**但反向操作「恢复默认设置」会覆盖 `uiLanguage` 为 `"zh-CN"`**（`src/background/settings.js:77`） | **反向风险（P1）** |
| 控件重复创建 / 面板异常重建 | 各模块均为原地更新 `textContent` / `aria-label` 或 `bindings` 刷新，不重建 DOM 或 iframe | **安全隔离** |

### 6.3 建议修复方向

1. 在 `channel-description-translation.js:1060` 仅当 `message.translationIdentityChanged === true`（或 `message.credentialsChanged`）时才对搜索页执行 `clearSearch()`；或将 `uiLanguage` 变更拆分为独立的轻量化呈现层通知消息（例如 `UI_LANGUAGE_CHANGED`），避免与业务 `SETTINGS_UPDATED` 耦合。
2. 补齐 `page-translation-button.js`、`live-chat-receiver-translation.js`、`video-description-translation.js`（搜索/播放列表）及 4 个未接入内容模块在 `uiLanguage` 变化时的原地重绘。

---

## 7. YouTube 原生语言兼容性审计

按审计规范将全部 YouTube DOM/数据识别逻辑归类如下：

| 类别 | 源码位置与识别机制 | 评估与建议 |
|---|---|---|
| **1. 语言无关的稳定结构/状态识别**（主体） | - `page-bridge.js:492,565,861,869,904`：字幕自动轨用 `kind === "asr" \|\| /^a\./.test(vssId)`，原生自动翻译用 `[?&]tlang=`，文字稿面板用 `target-id="engagement-panel-searchable-transcript"` / `"PAmodern_transcript_view"` 与 `ytd-video-description-transcript-section-renderer`<br>- `youtube-guide-shorts.js:30-39`：导视 Shorts 用 `entry.data?.serviceEndpoint?.reelWatchEndpoint` 与 `url === "/shorts"`<br>- `youtube-interface.js:267,427`：播放器设置菜单用 `.ytp-settings-button[aria-expanded]` 与 `.ytp-popup.ytp-settings-menu`<br>- `comment-translation.js:198-204,538` & `community-post-translation.js:137-140,327-374`：折叠/展开用 `#more`/`#less`/`#expand`/`#collapse`、`collapsed`/`expanded`/`aria-expanded`；隐藏原生评论翻译用结构属性 `data-ytt-hide-native-comment-translation`<br>- `native-panel-translation.js:5-27`：章节与文字稿用 `target-id` 与 `transcript-segment-view-model`<br>- `title-detector.js` & `channel-name-translation.js` & `channel-description-translation.js`：均使用元素标签名、`id`、URL 路由与 `UC...` Channel ID | **表现优秀**，无需改动。说明 YTT 的 YouTube 适配层整体已具备良好的跨站点语言健壮性。 |
| **2. 已存在多语言兼容的识别** | - `channel-description-translation.js:23`：免译版权行正则包含 `Copyright`、`all rights reserved`、`©`、`℗`、`版权所有`、`著作権`、`저작권`<br>- `video-description-translation.js:1805`：频道卡片 `@handle` 提取兼容英文冒号 `:` 与全角冒号 `：`（`/(?:^\|[\s:：])(@\S+)\s*$/u`）<br>- `comment-translation.js:148`：首句拆分同时支持中文 `[。！？]` 与西文 `[.!?]` | 已兼顾中/英/日/韩；其中版权正则可按需补充西/法/德/俄/葡常见词（`©`/`℗` 已跨语言生效，属 P3 低优先级）。 |
| **3. 确实依赖特定自然语言的识别** | **未发现阻断核心功能的硬编码特定自然语言 DOM 按钮/菜单匹配**（无依赖 `"Show more"` / `"展开"` / `"Transcript"` / `"Shorts"` 文本定位控件的代码） | — |
| **4. 仅在结构识别失败后使用的语言回退** | - `video-description-translation.js:2877-2880` & `title-detector.js:96,115,492`：省略号截断时读取原生 `title`/`aria-label` 核对完整原标题（与 YouTube 原生界面语言无关，属内容本身属性） | 合理设计，无需改动。 |
| **5. 证据不足、需实站验证的识别** | - `native-panel-translation.js:39`：时间戳正则 `/^(?:\d+:)?\d+:[0-5]\d$/` 仅匹配 ASCII 数字；在非拉丁数字区域设置（如部分阿拉伯语/印地语 YouTube 界面）下是否仍输出 ASCII 时间戳需实站核对<br>- `video-description-translation.js:1805`：不同 YouTube 原生语言下频道卡片 `aria-label` 末尾是否始终以 `@handle` 结尾，需在非中/英 YouTube 界面抽样验证<br>- `panel.js:1357`：YouTube 字幕轨道名 `track.name` 直接来自 YouTube 原生语言（如英语界面显示 `Korean (auto-generated)`，中文界面显示 `韩语（自动生成）`），与 YTT 界面语言混显属预期行为，但需确认无截断问题 | 标记为后续实站抽样验证项，不扩大为 DOM 适配重构。 |

---

## 8. 国际化布局风险审计（静态分析）

在保持当前极简视觉体系（无外框分组卡片、居中紧凑布局、播放器原生风格面板）的前提下，基于当前 CSS 识别以下静态风险位置，供后续阶段重点验证：

| 风险位置 | 源码依据 | 潜在问题（面向英/德/法/西/葡/俄/印尼/越等长文案语言） |
|---|---|---|
| 设置页全局字体栈 | `src/settings/settings.css:3-4` | `--settings-font-sans` 将 `"PingFang SC"`, `"Hiragino Sans GB"`, `"Microsoft YaHei UI"`, `"Noto Sans SC"` 排在 `system-ui` 之前且无 `:lang()` 分语种回退；在 `zh-TW`、`ja`、`ko` 界面下易导致汉字以简中字形渲染（Han unification 错字形），且未显式覆盖西里尔/越南语扩展拉丁字体的最佳回退顺序 |
| 设置页侧边栏宽度 | `src/settings/settings.css:5, 132, 325` | `--settings-nav-width: 220px` 固定宽度，配合 `white-space: nowrap`；德语/俄语/法语/西班牙语较长导航项（如「内容翻译」「数据与管理」「翻译服务」）可能贴边或溢出 |
| 设置页下拉框最大宽度 | `src/settings/settings.css:552-562` | `max-width: min(250px, 100%)` + `text-overflow: ellipsis` + `white-space: nowrap`；长选项（如模型名 + 说明、部分欧洲语言的「仅在原文下方显示译文」）在 `800px` 紧凑布局与 `<600px` 窄屏下易被截断 |
| 设置页按钮与控件行 | `src/settings/settings.css:593` | 按钮 `white-space: nowrap`；若德/俄/葡语按钮文字显著变长（如「恢复默认设置」「管理语言包 ↗」「清空全部翻译缓存」），在紧凑模式或 125%/150% 缩放下可能挤压左侧 `.setting-label` |
| 播放器面板宽度与子菜单 | `src/panel/panel.css:347, 632-633, 663, 688` | 面板 `width: min(100%, 290px)`，轨道行与操作按钮含多处 `white-space: nowrap`；德/俄/法语长按钮文案（如「翻译完整字幕后导出」「重新翻译当前视频」「切换 YouTube 原生字幕轨道失败…」）在 290px 宽度下存在溢出或撑高滚动区的风险 |
| 评论与直播发送前操作栏 | `src/content/comment-composer-translation.css:166, 188, 262, 310` & `src/content/live-chat-translation.css:70, 81, 93, 127, 641-642, 709, 745` | 空间高度受限（直播聊天 iframe 宽度常仅 300–400px），多处 `white-space: nowrap` 与固定高度 `32px`/`36px`；较长目标语言名（如 `Bahasa Indonesia`、`Português — Brasil`）及较长按钮文案（如俄/德语「翻译并自动复制」「恢复原文」）极易挤压原生发送/表情按钮或被截断 |
| 频道页行内按钮 | `src/content/channel-name-translation.js:488-489` | `fits = title.height <= lineHeight + 1 && room >= button.offsetWidth + titleGap` 已具备自动换行退避，但在长按钮文案下可能更频繁触发换行，需视觉复核 |

---

## 9. 后续 12 种语言扩展可行性评估

评估目标语言：`zh-CN`、`zh-TW`、`en`、`ja`、`ko`、`es`、`fr`、`de`、`pt-BR`、`ru`、`id`、`vi`（暂不涉及 RTL 与移动端）。

| 评估维度 | 结论与工程建议 |
|---|---|
| 现有词表能否直接扩展 | **不建议在现有结构上直接扩到 12 语**。当前 4 语 467 键已达 1,395 行 / 52 KB；补齐缺失文案后总键数预计约 **580–620 键**，若继续单文件内联 12 语，文件将膨胀至 **4,500+ 行 / ~180–220 KB**，维护冲突与评审成本极高。 |
| 是否适合拆分独立语言资源 | **适合且强烈建议**。建议按 `src/locales/<lang>.json`（或经典脚本 `src/locales/<lang>.js`）拆分 12 份独立语种文件，保留 `en` 作为兜底基准语种。 |
| 加载性能与注入体积风险 | 当前 `ui-language.js` 作为 `content_scripts` 在每个 YouTube 页面 `document_start` 同步注入。若全量内联 12 语，每个标签页都会解析 ~200 KB 未使用的 11 语数据。拆分为独立 JSON 后，可通过 `fetch(chrome.runtime.getURL("src/locales/" + lang + ".json"))`（纳入 `web_accessible_resources`）仅按需加载**当前 1 种语言 + 英文兜底**，单次仅 ~15–20 KB，且不增加 MV3 构建步骤。 |
| 语义化词条标识 | **必须引入**。中文原文作 key 已导致 `"翻译"` 动/名词覆盖 Bug、`"删除外部字幕文件失败。"` 单复数覆盖、以及修改中文措辞即破坏全部译文映射。建议采用分模块稳定语义 key（如 `composer.action.translate` vs `settings.nav.translation`），并在迁移期支持「语义 key 优先、旧中文 key 兼容映射」的平滑过渡，避免一次性大爆炸重构。 |
| 统一动态参数与单复数 | 建议统一使用命名占位符（如 `{count}`、`{used}`、`{limit}`）或严格统一 `{0}`/`{1}` 并淘汰 `"{seconds} 秒"` 的手工 `.replace()`；针对英/欧/俄语数量文案，提供轻量复数辅助（如 `Intl.PluralRules(locale)` + `one`/`few`/`many`/`other` 键后缀，零外部依赖）以及统一的 `Intl.NumberFormat(locale)` / `Intl.DateTimeFormat(locale)` 封装。 |
| Chrome 元信息 `_locales` 与运行时词表防重复 | `_locales/<chrome_locale>/messages.json` **仅维护 manifest 所需的 2–3 个元信息键**（`extName`、`extDescription`、`actionTitle`），不把 600 条运行时 UI 文案复制进 `_locales`；通过轻量 Node 脚本从单一真源（或校验脚本）确保 `_locales` 与 12 语清单同步，彻底避免双套词表漂移。注意 Chrome `_locales` 目录名使用下划线（如 `zh_CN`、`zh_TW`、`pt_BR`）。 |
| 低成本自动化检查 | 新增 `scripts/check-i18n.js` 并接入 `verify-fast.sh`：静态校验 12 语键集 100% 对齐、零重复键、占位符完全一致、无空译文、无源码未定义 key、HTML `data-i18n` 100% 命中、无遗留孤立键，零网络/零浏览器成本（<100ms）。 |
| 伪本地化（Pseudo-localization） | 建议在开发/测试模式支持轻量伪本地化（如将英文基准文案按 1.35×–1.5× 长度拉长并包裹 `[!! ... !!]` 与重音字符），无需生成全部 12 语即可提前暴露第 8 节中的全部溢出、截断与硬编码遗漏。 |
| 已有用户偏好保留 | 继续复用 `chrome.storage.local.uiLanguage` 键名及现有合法值（`zh-CN`、`en`、`ja`、`ko`），新增 8 种语言代码直接并入 `UI_LANGUAGES`，老用户升级零迁移风险。 |
| 目标语言名称表同步 | `src/shared/utils.js:179` `languageLabel()` 需补齐 `id`（`Bahasa Indonesia`）、`vi`（`Tiếng Việt`）、`pt-BR`（`Português (Brasil)`）等母语端名（Endonym），与 `UI_LANGUAGES` 保持一致。 |

---

## 10. 默认语言及回退机制评估

针对拟议策略（首次安装匹配 Chrome 首选界面语言、不支持回退英语、正确处理地区变体、已安装用户保留偏好、主动选择不被覆盖、不影响翻译目标语言）逐项评估：

1. **首次安装匹配 Chrome 语言与回退英语**：
   - 现状：`src/background/settings.js:54-70` `initializeInstalledUILanguage()` 已在 `onInstalled` (`reason === "install"`) 接线，已实现匹配 `zh-CN`/`en`/`ja`/`ko` 与不支持时回退 `"en"`，且在写入前通过 `YTT.SettingsWrites.run` 与 `Object.hasOwn(UI_LANGUAGES, uiLanguage)` 保护已有偏好。
   - 风险点 1：**地区变体映射需扩展**。当前仅对 `zh` 判断 `hans`/`cn`/`sg`（且 `zh-TW`/`zh-HK`/`zh-MO`/`zh-Hant` 现回退为 `en`）。扩至 12 语后需完善 BCP-47 映射：`zh-TW`/`zh-HK`/`zh-MO`/`zh-Hant*` → `zh-TW`；`zh-CN`/`zh-SG`/`zh-Hans*`/裸 `zh` → `zh-CN`；`pt-BR` 及裸 `pt` / `pt-PT`（需用户确认 `pt-PT` 是否回退 `pt-BR` 还是 `en`）；`es-*` → `es`；`fr-*` → `fr`；`de-*` → `de`；`ru-*` → `ru`；`id`/`in`（历史码）→ `id`；`vi-*` → `vi`；其余 → `en`。
   - 风险点 2：**代码级兜底默认值与首次安装回退值不一致**。当前 `DEFAULT_UI_LANGUAGE = "zh-CN"`（`constants.js:304`），且 `service-worker.js:455,1535,1544`、`background/settings.js:36,45`、`content/video-description-translation.js:58`、`comment-composer-translation.js:57`、`page-translation-button.js:157`、`youtube-player-controls.js:25` 均将未读取到存储时的初始/兜底值硬编码为 `"zh-CN"`。若在 `initializeInstalledUILanguage()` 完成前发生读取或出现非法值，非中文用户会短暂闪烁中文。后续建议统一由 `UILanguage` 提供规范化回退（兜底 `"en"`，但**升级迁移绝不改动已存储的 `"zh-CN"`**）。
2. **「恢复默认设置」与默认语言策略的直接冲突（已确认 P1）**：
   - `src/background/settings.js:77` `defaultPreferences()` 写入 `uiLanguage: c.DEFAULT_UI_LANGUAGE`（即 `"zh-CN"`）。
   - 这意味着英文/日文/韩文（及未来其他 8 语）用户点击「恢复默认设置」后，界面会突然变成简体中文。建议由用户在设计决策中明确：**恢复默认设置时应保留当前 `uiLanguage`，或按 Chrome 浏览器语言重新匹配**（推荐保留当前 `uiLanguage`）。
3. **升级保留与翻译目标语言隔离**：
   - `onInstalled` 仅在 `reason === "install"` 调用 `initializeInstalledUILanguage()`，老用户升级保留现有 `uiLanguage`；`uiLanguage` 变更完全不修改 `targetLanguage`、`commentComposerTargetLanguage`、`chatComposerTargetLanguage`。
   - **待确认边界**：首次安装时 `DEFAULT_SETTINGS.targetLanguage` 目前仍固定为 `"zh-CN"`（`constants.js:328`），是否保持不变（严格遵守「界面语言不影响翻译目标语言」）或在首次安装时独立评估，需由用户决策。

---

## 11. P0—P3 问题清单（按根因合并）

| 编号 | 优先级 | 状态类型 | 所属模块 | 源码位置 | 问题描述与触发条件 | 影响语言与范围 | 建议修复方向 | 需实站/Chrome 验证 |
|---|---|---|---|---|---|---|---|---|
| `I18N-01` | **P1** | 源码已确认 | 频道说明 / 状态隔离 | `src/content/channel-description-translation.js:1054-1063`、`src/background/service-worker.js:194` | 仅切换 `uiLanguage` 时 Worker 广播 `SETTINGS_UPDATED`（`translationIdentityChanged: false`），频道说明模块未检查该标志直接执行 `clearSearch(); scheduleSearch();`，清空搜索结果页已翻译的频道简介预览 | 全部语言；YouTube 搜索结果页 | 仅在 `translationIdentityChanged` 或 `credentialsChanged` 为真时清理搜索缓存；或拆分独立的 `UI_LANGUAGE_CHANGED` 通知 | 是（模拟 Chrome `--search-results-only`） |
| `I18N-02` | **P1** | 源码已确认 | 恢复默认设置 / 默认语言 | `src/background/settings.js:77`、`src/shared/constants.js:304` | 执行「恢复默认设置」时将 `uiLanguage` 强制重置为 `"zh-CN"`，导致非中文用户界面突变为简体中文，违背首次安装跟随 Chrome 语言与不覆盖用户偏好的原则 | 全部非 `zh-CN` 语种；设置页 | 恢复默认时保留当前 `uiLanguage`（或按 Chrome 语言重新解析，待用户确认） | 是（模拟 Chrome `--reset-settings-only`） |
| `I18N-03` | **P2** | 源码已确认 | 国际化基础设施 / 设置页 | `src/shared/ui-language.js:1338`、`src/settings/settings.html` 帮助页 4 段 | `bind()` 仅做 `node.data.trim()` 未折叠换行与连续空格，Prettier 换行后的 4 段帮助页正文虽在词典中有四语译文但运行时失配，始终显示中文 | 全部非 `zh-CN` 语种；设置页帮助栏 | 改用显式 `data-i18n` 绑定（或至少将 `trim()` 改为 `.replace(/\s+/g, " ").trim()`） | 否（Node 单测 + 静态检查可证） |
| `I18N-04` | **P2** | 源码已确认 | 国际化词表 | `src/shared/ui-language.js:111/938, 493/1229, 518/959, 519/1045, 819/1120, 914/1046, 967/1230` | 词典存在 7 处重复键，后项静默覆盖前项；其中 `"翻译"`（L519 `Translate` 被 L1045 `Translation` 覆盖）导致英文界面发送前翻译按钮错显名词 `Translation`；另有单复数与日韩措辞冲突 | `en` / `ja` / `ko`；发送前翻译、设置页 | 去重并迁移至语义化 key，彻底区分动词与名词；加入重复键自动化检测 | 否（Node 单测可证） |
| `I18N-05` | **P2** | 源码已确认 | Chrome 本地翻译（共享） | `src/shared/utils.js:130-147`（被 9 个模块调用） | `localTranslationError(code)` 直接返回 6 条硬编码中文错误，未接入 `UILanguage`，导致所有 Chrome 本地翻译异常提示在非中文界面均显示中文 | 全部非 `zh-CN` 语种；字幕、标题、简介、评论、帖子、频道、草稿 | 改为返回错误键或通过 `UILanguage.textFor(locale, key)` 解析并补全词条 | 否（Node 单测可证） |
| `I18N-06` | **P2** | 源码已确认 | 设置页与播放器面板 | `settings.html`（32 处）、`legacy-settings.html`（3 处）、`panel.html`（1 处）、`settings.js:924`、`panel.js:1558` | 36 处 HTML 静态中文未入库（含 `<title>`、8 处设置控件标签、帮助与关于页正文）及 2 处 JS 调用了词典不存在的 key | 全部非 `zh-CN` 语种；设置页、面板 | 补齐全部词条并接入语义 key；用 `check-i18n.js` 阻断缺键 | 否（静态检查 + 模拟设置页复核） |
| `I18N-07` | **P2** | 源码已确认 | 悬浮翻译按钮 | `src/content/page-translation-button.js:130-140, 368-376, 451-602, 652-656` | 除 Watch 简介 7 条外，其余 52 处按钮标签、进度与各场景结果汇总全部硬编码中文，且采用中文语序字符串拼接 | 全部非 `zh-CN` 语种；全部 YouTube 页面 | 全部改为参数化词条调用 `UILanguage.textFor`，消除字符串拼接 | 是（模拟 Chrome 抽样） |
| `I18N-08` | **P2** | 源码已确认 | 评论 / 帖子 / 标题 / 原生面板 / 面板宿主 | `comment-translation.js:473-505`、`community-post-translation.js:497-501`、`video-title-translation.js:160,410`、`native-panel-translation.js:210,215`、`player-panel-host.js:352` | 5 个内容模块完全未接入 `UILanguage`，按钮与无障碍标签硬编码中文，切换界面语言不更新 | 全部非 `zh-CN` 语种；评论、帖子、标题、文字稿/章节、播放器 iframe | 统一接入内容端共享 `uiLanguage` 订阅机制并原地刷新控件文案 | 是（模拟 Chrome 抽样） |
| `I18N-09` | **P2** | 源码已确认 | 发送前翻译 | `draft-composer.js:8-18,214`、`comment-composer-translation.js:33-36,433,1085` | 9 条云端/保存错误及 2 处评论草稿提示硬编码中文；紧凑模式 `SHORT_LANGUAGE_LABELS` 混用汉字缩写（`"简中"`/`"繁中"`/`"日"`） | 全部非 `zh-CN` 语种；评论与直播发送前翻译 | 全部接入 `UILanguage.textFor`；紧凑缩写改用统一语言码或本地化短名 | 否（Node 单测 + 模拟 Chrome） |
| `I18N-10` | **P2** | 源码已确认 | 直播与回放接收 | `src/content/live-chat-receiver-translation.js:344-365, 435-641, 1098, 1212` | 消息级「原文/译文」按钮与 12 条本地/云端错误及退避时间提示硬编码中文；L630 将浏览器 OS 区域 `toLocaleString()` 与中文 `"后可重试"` 拼接 | 全部非 `zh-CN` 语种；实时直播与回放聊天室 | 全部接入 `UILanguage.textFor`；退避时间改用 `Intl.DateTimeFormat(uiLanguage, ...)` 参数化 | 是（模拟 Chrome `--live-chat-only`） |
| `I18N-11` | **P2** | 源码已确认 | 扩展元信息 | `manifest.json:4,6,8` | 未配置 `default_locale` 与 `_locales/`，`description` 硬编码中文，`name` / `action.default_title` 硬编码英文 | 全部非 `zh-CN` 语种；Chrome 扩展管理页与工具栏 | 启用 `default_locale: "en"` 与 `_locales/<lang>/messages.json`（仅放元信息 3 键） | 是（实机加载扩展检查） |
| `I18N-12` | **P2** | 源码已确认 | 语言切换实时更新 | `page-translation-button.js:194`、`live-chat-receiver-translation.js:1181`、`video-description-translation.js:67-73` | 切换 `uiLanguage` 后，`page-translation-button` 未刷新按钮 `aria-label`/`title`；直播接收未刷新已挂载消息的原文/译文按钮；简介模块未刷新搜索预览/播放列表切换按钮 | 全部语种；已打开的 YouTube 页面 | 统一内容端语言变更回调，语言变化时原地刷新所有已挂载控件 | 是（模拟 Chrome 切语验证） |
| `I18N-13` | **P2** | 静态推断风险 | UI 布局与字体回退 | `settings.css:3-4,5,552-562,593`、`panel.css:347,632-688`、`live-chat-translation.css`、`comment-composer-translation.css` | 简中字体优先于 `system-ui` 影响繁中/日/韩字形；固定侧栏 220px、下拉 250px、面板 290px 及多处 `nowrap` 在欧洲长文案语言下有截断/溢出风险 | `zh-TW`/`ja`/`ko`（字形）及 `de`/`ru`/`fr`/`es`/`pt-BR`/`id`/`vi`（长文案） | 增加 `:lang()` 字体回退；先用伪本地化在紧凑/窄屏/290px 面板/直播 iframe 定位真实溢出点后再做最小 CSS 弹性微调 | 是（Chrome 多视口/伪本地化实测） |
| `I18N-14` | **P2** | 源码已确认 | 语言名称表 | `src/shared/utils.js:179-205` | `languageLabel()` 未知语言兜底硬编码 `"未知语言"`；`known` 映射缺少 `id`、`vi`、`pt-BR` | 全部非 `zh-CN` 语种及新增 3 语 | 兜底接入 `UILanguage`，补全 12 语端名映射 | 否（Node 单测） |
| `I18N-15` | **P3** | 源码已确认 | 词表维护与加载架构 | `src/shared/ui-language.js`（1,395 行） | 存在 43 条确认无引用的历史废弃词条；单文件全语种内联在扩至 12 语后会带来显著解析体积与维护冲突 | 维护成本与页面加载性能 | 清理废弃词条，按语种拆分独立 JSON 资源并按需加载 | 否 |
| `I18N-16` | **P3** | 源码已确认 | 参数与本地化格式 | `settings.js:1118`、`legacy-settings.js:534`、`ui-language.js:145,824` | `"{seconds} 秒"` 占位符与 `{0}` 不一致；缺少单复数处理（如 `1 files`）；容量 `MB` 未走 `Intl.NumberFormat` | `en` 及欧洲/俄语等有复数与小数点习惯语种 | 统一占位符规范，补充轻量 `Intl.PluralRules` 复数与数字格式工具 | 否 |
| `I18N-17` | **P3** | 源码已确认 | 术语一致性与解耦 | `video-title-translation.js`、`video-description-translation.js`、`subtitle-session.js:202,294,1087` | 同义按钮混用 `"查看译文"` / `"显示译文"`；Shorts 混用 `"视频说明"` / `"视频简介"`；`subtitle-session.js` 输出中文展示文案而非状态码 | 全部语种 | 制定统一术语表；`subtitle-session` 改为输出状态枚举或语义 key | 否 |
| `I18N-18` | **P3** | 源码已确认 | YouTube 频道说明适配 | `src/content/channel-description-translation.js:23` | 版权免译正则仅含英/中/日/韩词条（`©`/`℗` 已跨语言） | 德/法/西/葡/俄频道说明无符号版权行 | 按需补充常见多语版权词（低优先级） | 否 |
| `I18N-19` | **P3** | 静态推断风险 | YouTube 原生语言适配 | `src/content/native-panel-translation.js:39`、`src/content/comment-translation.js:148` | 时间戳正则仅匹配 ASCII 数字；首句截断标点仅含中/英常见句末符 | 非 ASCII 数字/特殊标点 YouTube 界面 | 后续按实站反馈决定是否扩展，不提前过度设计 | 是（实站抽样） |
| `I18N-20` | **P3** | 源码已确认 | 工程门禁 | `scripts/`、`scripts/verify-fast.sh` | 缺少 i18n 自动化校验（重复键、缺键、占位符、HTML 绑定、废弃键） | 长期维护 | 新增 `scripts/check-i18n.js` 并接入 `verify-fast.sh` | 否 |

---

## 12. 推荐的后续分阶段开发路线

遵循「先修基础设施与隔离缺陷 → 再补齐现有 4 语覆盖 → 再做架构拆分与伪本地化布局验证 → 最后批量接入 12 语与元信息」的渐进路线，避免一次性大范围改动：

- **第二阶段（P1 修复 + i18n 基础设施升级与契约收口）**：
  1. 修复 `I18N-01`（搜索页频道说明切换 `uiLanguage` 误清译文）与 `I18N-02`（恢复默认设置语言策略）。
  2. 升级 `YTT.UILanguage`：引入显式 `data-i18n`（及 `data-i18n-attr`）静态绑定 + 文本空白折叠兜底（解决 `I18N-03`）；去重并引入稳定语义化 key 与按语种拆分 `src/locales/<lang>.json` 按需加载（解决 `I18N-04`、`I18N-15`）；统一占位符与轻量 `Intl.PluralRules` / `Intl.NumberFormat` 工具（解决 `I18N-16`）；为内容脚本提供统一的语言变更订阅能力，避免各模块重复拉取 `GET_RUNTIME_SETTINGS`。
  3. 新增 `scripts/check-i18n.js` 并接入 `verify-fast.sh`（解决 `I18N-20`）。
- **第三阶段（现有 4 语全模块补齐与实时切换修复）**：
  1. 补齐 `I18N-05`（`Utils.localTranslationError`）、`I18N-06`（设置页/面板 36+2 处）、`I18N-07`（悬浮按钮 52 处）、`I18N-08`（评论/帖子/标题/原生面板/面板宿主）、`I18N-09`（发送前翻译）、`I18N-10`（直播与回放接收）、`I18N-12`（切换语言实时原地更新）、`I18N-14`（`languageLabel`）及 `I18N-17`（术语统一）。
  2. 使现有 4 语（`zh-CN`/`en`/`ja`/`ko`）达到 100% UI 覆盖并通过四语自动化与伪本地化检查。
- **第四阶段（布局弹性微调、字体栈优化与伪本地化验证）**：
  1. 修复 `I18N-13`：按 `:lang()` 优化 `settings.css` 字体回退；使用伪本地化在紧凑/宽屏设置页、290px 播放器面板、评论与直播 iframe 下执行静音 Chrome 多视口验证，仅对实测溢出点做最小 CSS 调整（保持极简 UI 不变）。
- **第五阶段（12 语语言包落地 + `_locales` 元信息 + 默认语言地区映射扩展）**：
  1. 扩展 `initializeInstalledUILanguage()` 的 BCP-47 地区变体映射与 `UI_LANGUAGES` 12 语列表。
  2. 接入 `manifest.json` `default_locale: "en"` 与 `_locales/<chrome_locale>/messages.json`（仅 3 个元信息键，`I18N-11`）。
  3. 落地新增 8 语（`zh-TW`、`es`、`fr`、`de`、`pt-BR`、`ru`、`id`、`vi`）语言包，经 `check-i18n.js` 全量校验与代表性语种（德/俄/繁中/越）静音 Chrome 视觉复核。

---

## 13. 各阶段预计修改范围、依赖关系与测试成本等级

| 阶段 | 预计修改范围 | 前置依赖 | 测试成本等级与验证方式 |
|---|---|---|---|
| **第二阶段**（基础设施与 P1 修复） | `src/shared/ui-language.js`、`src/locales/`、`src/background/settings.js`、`src/background/service-worker.js`、`src/content/channel-description-translation.js`、`scripts/check-i18n.js`、`manifest.json`（`web_accessible_resources`）及对应文档 | 第一阶段审计确认与用户设计决策 | **中**：`verify-fast.sh` + 新增 i18n 单测 + 定向静音 Chrome（`--search-results-only`、`--reset-settings-only`、`--settings-2b-only`） |
| **第三阶段**（4 语全模块补齐） | `settings.html`/`settings.js`/`legacy-settings.html`/`panel.html`/`panel.js`、`utils.js`、悬浮按钮/评论/帖子/标题/简介/原生面板/发送前/直播接收内容脚本、4 语词表 | 第二阶段语义 key 与资源加载机制完成 | **中**：`verify-fast.sh`（含 `check-i18n.js`）+ 定向静音 Chrome（设置页、播放器面板、直播聊天、搜索/评论/帖子切语抽样） |
| **第四阶段**（字体与长文案布局） | `settings.css`、`panel.css`、`comment-composer-translation.css`、`live-chat-translation.css`（仅实测溢出点） | 第三阶段 4 语全覆盖完成 | **中**：伪本地化 + 静音 Chrome 多视口（640/800/1280/1920px、125% 缩放、直播窄列） |
| **第五阶段**（12 语扩展与 `_locales`） | `manifest.json`、`_locales/*`、`src/locales/*`（新增 8 语）、`constants.js`、`utils.js`、`background/settings.js` | 第二至四阶段完成 | **低–中**：`verify-fast.sh`（`check-i18n.js` 全 12 语校验）+ 代表性长文案语种（`de`/`ru`/`zh-TW`/`vi`）静音 Chrome 抽样 + 实机加载验证扩展管理页元信息 |

---

## 14. 未验证事项与需要用户确认的设计决策

### 14.1 本阶段未验证事项

1. **未执行 Chrome 自动化与真实 YouTube 实站验证**（按第一阶段成本控制规范）：
   - 非中/英 YouTube 原生界面下的 `native-panel-translation.js` 时间戳数字格式与 `video-description-translation.js` 频道卡片 `aria-label` 末尾 `@handle` 提取。
   - 欧洲长文案（德/俄/法/西/葡）在设置页紧凑模式、播放器 290px 面板及直播聊天窄 iframe 下的实际视觉截断/溢出表现。
   - Chrome 扩展管理页（`chrome://extensions`）启用 `_locales` 后的本地化显示效果。
2. **未执行全量生产测试套件**（本阶段未改动生产代码，按成本控制仅执行 `node scripts/check-docs.js` 与 `git diff --check`）。

### 14.2 需要用户确认的设计决策（进入第二阶段前）

1. **「恢复默认设置」对界面语言的行为**：
   - 选项 A（推荐）：恢复默认设置时**保留用户当前的 `uiLanguage`**（与保留凭据/缓存同理，避免非中文用户复位后界面突变为其他语言）。
   - 选项 B：恢复默认设置时按 Chrome 首选语言重新匹配（不支持则回退英语）。
2. **语义化 key 迁移方式**：
   - 选项 A（推荐）：第二阶段直接引入独立语义 key + `src/locales/<lang>.json` 分语种按需加载（同时在过渡期保留旧中文 key 兼容映射，第三阶段清理完毕）。
   - 选项 B：继续保持单文件中文 key 结构，仅修补重复键与空白折叠（开发更快，但扩至 12 语后体积与维护风险显著偏高）。
3. **旧版设置页（`legacy-settings.html`）的 12 语投入范围**：
   - 选项 A（推荐）：旧版设置页复用新版相同的语义 key 词表（顺带补齐其 3 处缺失静态文案），但不为旧版单独做复杂多语布局重构。
   - 选项 B：旧版设置页保持现状仅维护既有 4 语。
4. **地区语言变体细则**：
   - `pt-PT`（欧洲葡萄牙语）在首次安装自动匹配时，是回退至 `pt-BR`（推荐，可读性更高）还是回退至 `en`？
   - 首次安装时，**翻译目标语言**（`DEFAULT_SETTINGS.targetLanguage`）是否继续保持固定 `"zh-CN"`（严格隔离界面语言与翻译目标语言），还是在后续独立讨论？
5. **帮助页与关于页（含更新记录）的翻译策略**：
   - 帮助页与隐私说明纳入 12 语完整翻译；「当前版本更新记录」4 条版本日志是否同步纳入 12 语，或仅保留精简产品信息以降低后续每次发版的 12 语同步成本？
