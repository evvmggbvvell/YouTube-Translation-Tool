# 当前状态

2026-12-12 · 整理并发布 v1.1.3。

- 将 [manifest.json](../manifest.json) 版本号由 `1.1.2` 升至 `1.1.3`，同步更新 [settings.html](../src/settings/settings.html) 与十二语词表中的 `settings.about.changelogItem1`–`4`（汇总自 `v1.1.2` 以来的个人非商业许可、设置页粗体文本开关、页面翻译十二语反馈简化、Chrome 本地翻译单语言一键安装与服务商 UI 打磨及「关于」页英文品牌标语），同步更新 [title-detection-browser-tests.mjs](../tests/title-detection-browser-tests.mjs) 版本断言。

2026-12-12 · 独立设置页「关于」版权标志上方新增固定英文品牌 Slogan。

- 在 [settings.html](../src/settings/settings.html) `#section-about .about-credit` 内 `© 2026 evvmggbvvell` 上方新增 `<p class="about-credit-slogan" lang="en">through language, into the world</p>`，不参与四语/十二语词表本地化；在 [settings.css](../src/settings/settings.css) 新增严格限定于 `.settings-page .about-credit-slogan` 的样式（`13px` 正体无衬线、柔和 `--ink` 透明度、`letter-spacing: 0.015em`、`margin: 0 0 10px`），保持与版权两行及上方隐私说明卡片的视觉层级。
- `bash scripts/verify-fast.sh`（含 `check-docs.js`、`check-i18n.js`、`check-architecture.js`、全量独立 Node 测试与 `git diff --check`）与公共静音 Chrome（验证 `--mute-audio` 启动）`--extension-entry-only` 全部通过。真实 Chrome 深浅色主题下的设置页「关于」页脚人工目视验收未执行。

2026-12-12 · 独立设置页「翻译服务商」折叠箭头与「Chrome 本地翻译」视觉细节打磨完成。

- 三个服务商折叠项（`Chrome 本地翻译`、`DeepSeek`、`Google Gemini`）统一隐藏原生 `<summary>` 黑三角并改用右侧 15px 细线旋转折角 SVG（展开旋转 `90deg`，`prefers-reduced-motion` 下关闭过渡），标题与展开卡片内部保持左齐平；「卸载管理」入口移除文本内置 `↗` 并改用 13px 细线外链 SVG（12 语词表同步清理）。
- 落地 4 项界面微调：去除「展开全部（剩余 X 种）」多余左内边距使其与语言行左齐平；为「安装」/「重试」按钮在浅色（白底 + 柔和浅灰描边）与深色（微亮表面 + 半透明描边）模式下区分只读胶囊材质；收紧语言列表行距（约 42–44px）并将默认展示项由 8 项调整为 6 项；为语言搜索框新增内嵌清空 `×` 按钮（补齐 12 语 `localPacks.clearSearch`，共 618 个语义 Key，清空后恢复列表并聚焦输入框）及原语名 `<bdi>` RTL 方向隔离。
- `bash scripts/verify-fast.sh`（含 `check-docs.js`、`check-i18n.js`、`check-architecture.js`、全量独立 Node 测试与 `git diff --check`）全部通过；公共静音 Chrome（验证 `--mute-audio` 启动）`--extension-entry-only` 全部通过。真机高分屏/不同缩放比人工视觉、十二语人工通览及真实 Chrome 在线拉取语言包进度未实测。

2026-12-12 · 独立设置页「Chrome 本地翻译」重构为单语言一键安装界面。

- 彻底移除旧的「原文语言 → 目标语言」成对选择器、添加/重新检查/全部准备按钮、已添加语言对卡片、必需语言包二级区、手动核对复选框及重复原生管理页按钮；保留折叠项头部实时就绪计数、顶部只读「英语 · 内置中转」+ 已就绪单语言胶囊与唯一「卸载管理 ↗」入口、下方搜索过滤/默认 8 项折叠单语言列表（含全局目标语言优先置顶与 `zh-CN`/`zh-TW` 独立管理）、原地 `downloadprogress` 进度与重试及不支持环境降级；同步更新十二语词表（移除 26 个旧 `resources.*` 词条、保留 `resources.detector`、新增 20 个 `localPacks.*` 词条，共 617 个语义 Key）。
- `bash scripts/verify-fast.sh`（含 `check-docs.js`、`check-i18n.js`、`check-architecture.js`、全量独立 Node 测试与 `git diff --check`）全部通过；定向公共静音 Chrome（验证 `--mute-audio` 启动与 `HTMLVideoElement.muted = true` 保护）`--local-resources-only`、`--settings-entry-retirement-only`、`--settings-2f-only` 全部通过。真实 Chrome 个人配置在线下载离线语言包、原生页面卸载后切回设置页复核及全量无关浏览器套件未执行。

2026-12-12 · 独立设置页新增 Chrome 本地语言包管理与翻译异常入口。[实施与验证记录](plans/archive/translation-feedback-local-resources.md)

- 真实 Chrome 158.0.8127.108 临时配置核对 38 个原生名称、实际下载进度、激活失效与重试。日语译简中组合准备成功，返回 YouTube 仍可能需重新授权。140.0.7339.80 仅源码对照，其他版本按参考清单展示。实站全流程和其他系统待验收。
- 静音 Chrome 模拟专项 local-resources、local-engine、channel-text-i18n、floating-button-i18n、shorts-comments、comment-composer-i18n、cache-management-phase5 通过。设置 2C 套件在旧缓存控件为空处失败，live-chat 和 live-chat-header 分别在输入按钮几何与 1.25 倍缩放检查超时。三套均未完整通过。

2026-12-12 · 页面翻译按钮已简化十二语进度及结果提示，保留操作指引与失败原因。静音 Chrome 悬浮按钮、简介和 Shorts 评论模拟专项通过，真实 YouTube 视觉效果待验收。

2026-12-12 · 独立设置「通用 → 语言与外观」在主题下方提供默认关闭的粗体文本。复用本地偏好及恢复默认机制，覆盖十二语。真实 Windows/Linux 字形和系统缩放待验收。

2026-12-11 · through GitHub 更新第一阶段已实现，仍为 1.1.2。[实施记录](plans/archive/github-release-updates.md)

- 新版「关于」页支持按需检查、后台自动检查、更新提示和原生下载。保留当前版本记录、隐私原文与品牌 SVG。新增 37 个文案键、覆盖十二语。商店构建切换渠道并移除 GitHub 更新权限。
- 快速门禁、Python 发布测试、更新与路由 Node 专项通过。GitHub 与商店本地候选包均通过安全扫描、校验和及 Chrome 解压加载。GitHub 包双设置页、十二语、深浅及系统主题、重启后闹钟、模拟凭据、设置和 IndexedDB 留存通过。无登录关联的 GitHub 请求在当前网络返回限流，仓库现有发布仅包含字幕字体。真实正式扩展包下载和真实 YouTube 保留验收项。
- 静音 Chrome `--settings-2f-only`、`--shared-subtitle-settings-only`、`--comment-composer-i18n-only` 与 `--live-global-language-only` 通过。完整套件与播放器字幕专项仍有阻塞，详见实施记录。没有执行提交、Tag 或远端发布。

2026-12-11 · 1.1.2：新版设置页左上角采用 through 字标，随包提供 Manrope SemiBold 600 与 SIL OFL 1.1。「关于」页使用现有本地化绑定展示此次更新。静音 Chrome 设置页及共享字幕专项通过，临时 ZIP 候选含字体及授权。发布扫描仍报告既有文案键误报。

2026-12-11 · 新版设置页侧栏和「关于」页共用矢量品牌图标，分别保持 24 和 48 CSS px。静音 Chrome `--settings-2f-only` 覆盖深浅主题、DPR 1/2 和 100%/125%/150%/200% 页面缩放，核对图标尺寸、透明圆角和颜色。`bash scripts/verify-fast.sh` 通过。

2026-12-11 · 更新 YTT 品牌图标。Chrome 扩展和新版设置页沿用原图标路径，替换为新 SVG 原稿及 16、32、48、128px PNG。已核对清单、PNG 尺寸和透明通道，
`bash scripts/verify-fast.sh` 通过。浏览器工具栏显示待人工确认。

2026-12-09 · 官方字幕字体统一使用 [YTT 固定 Release `font-assets-v1`](https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases/tag/font-assets-v1)。资源韩圆体 0.990 已接通下载，霞鹜文楷 1.530 已迁址，两者的 ID、字节数和 SHA-256 沿用已验证值。

- Release API 元数据与本机原始字体逐项一致。匿名 HEAD 和 Range GET 与现有重定向校验匹配，两个许可证附件已核对。发布脚本的打包目录没有字体二进制。
- 公共静音 Chrome `--subtitle-fonts-only` 通过，使用本机真实字体作为 Mock 响应验证安装、校验失败与重试、设置页实时预览、字幕字形、持久化与删除回退。真实 Chrome 权限提示和完整网络下载未重测。

2026-12-09 · 独立设置入口统一至新版。新版取消旧版切换。直接访问旧地址时在原标签页转到新版，不加载旧版样式或执行初始化。旧版源码和资源保留用于回退。工具栏和播放器入口沿用 Worker 聚焦与去重，Chrome 扩展选项沿用 `options_ui`。

- 专项静音 Chrome `--settings-entry-retirement-only` 与 `--reset-settings-only` 通过，覆盖标签页聚焦及去重、Chrome 扩展选项 API、旧地址同页转至新版、播放器设置按钮、设置读写与隔离配置中的模拟凭据和缓存保留。工具栏点击注册由 Node 路由测试覆盖。真实 YouTube 和用户浏览器数据未实测。

2026-12-09 · 完整国际化第三阶段 3D 与第四阶段完成。[统一计划归档](plans/archive/i18n-phase-3d-4.md)

- 3D 在 3C 的 569 个 Key 上新增 21 个。补齐评论与直播发送前翻译（`I18N-09`）、直播与回放接收（`I18N-10`）和上述已挂载控件的即时切语（`I18N-12`）。草稿、复制状态、已有译文及在途任务沿用原状态。聊天退避时间按有效界面语言格式化。直播间隔模板已统一为位置占位符（`I18N-16` 的占位符部分）。
- 词表冻结后增加繁中、德、法、西、巴葡、俄、阿和印地语。十二语各 590 个语义 Key，共 7,080 条译文。首次安装独立匹配界面和全局目标语言，逐项保留合法设置。恢复默认保留界面语言，按 Chrome 语言恢复全局目标。加载继续按需，字体保留名称校验按操作读取全部词表。
- Chrome 元信息（`I18N-11`）接入 `_locales`，英文回退。发布构建器的临时 ZIP 含两组各 12 份资源，与源码逐字节一致。正式 ZIP 输出仍被原扫描器拦截，三个文件在 3C 基线已有的语义 Key 映射被误报为凭据。扫描逻辑保持原样。
- 基础方向覆盖三个自有扩展文档、悬浮反馈、字幕控制提示及草稿和聊天室文本。阿语启用 RTL，其他语言恢复 LTR。新版设置补繁中、阿语、印地语的系统字体回退，API Key、模型、日志与字幕坐标隔离方向。YouTube 原生根节点与内容保留原方向。
- 十二语门禁 0 错误、0 警告，311 处 HTML 显式绑定、140 处静态 JS 调用，门禁自测 3 项。消息路由 24 项、文案与相关专项通过。`bash scripts/verify-fast.sh` 统一执行一次并通过，含 33 个 Node 入口、文档、架构和 Git 空白检查。使用本机 Prettier 3.9.10 对 52 个源码、资源和测试文件比较 `588e225`，既有格式差异从 440 处降至 437 处，无文件新增差异。
- 静音 Chrome `--twelve-interface-languages-only`、`--reset-settings-only`、`--comment-composer-i18n-only`、`--live-chat-prompt-only`、`--live-global-language-only` 通过。合成页面和 Mock 覆盖两版设置、播放器、悬浮反馈、阿语切语、SPA、刷新、草稿与已译聊天；核验启动静音及测试视频静音。较宽的旧 `--comment-composer-only` 在评论段通过后，后续直播悬停夹具超时。
- 第五阶段待验收真实 YouTube、十二语人工审校、全视口 RTL 和长文案（`I18N-13`），以及按实站证据决定的数字/复数本地化、术语一致性、频道版权行与原生时间戳适配（`I18N-16`–`I18N-19` 剩余部分）。原始审计保留。真实付费 API 和全浏览器回归未执行。

2026-12-09 · 完整国际化第三阶段 3C 完成。

- `I18N-08` 完成，`I18N-12` 的页面内容控件部分完成。评论及回复、社区帖、单条标题及共用搜索和播放列表控件、原生面板按钮、播放器 iframe 标题、Watch 和 Shorts 简介、频道名称及简介控件按生效语种原地刷新。保留原译文、展开和在途身份，具体本地错误按响应码重绘。新增 `comment.action.retryTranslation` 和 `nativePanel.action.translateVideoContents`，每语共 569 个 Key、合计 2,276 条译文。
- 静音 Chrome 的 `--shorts-comments-only`、`--channel-home-posts-only`、`--page-content-panels-i18n-only`、`--search-results-only`、`--playlist-description-only`、`--description-only`、`--shorts-description-only`、`--channel-text-i18n-only` 通过。组合覆盖在途切语、迟到的语言包、字幕控制 iframe 节点、原译文和原生展开状态、错误码、缓存与 SPA。使用合成页面和 Mock 响应，核验公共启动的 `--mute-audio` 与测试视频静音。真实 YouTube、真实模型、全浏览器回归、完整多语布局及 YouTube 原生非 ASCII 时间戳识别未验收。
- 3D 续接评论与直播发送前翻译（`I18N-09`）、直播与回放接收（`I18N-10`）及其已挂载消息按钮刷新（`I18N-12` 剩余部分）。元信息、全局布局及其他格式与原生多语适配仍按各自后续范围处理。[3C 归档计划](plans/archive/i18n-phase-3c-page-content.md)
- `node scripts/check-i18n.js` 零错误、零警告，`node scripts/check-i18n.test.js` 两项通过，`bash scripts/verify-fast.sh` 通过，含 33 个独立 Node 入口。用本机 Prettier 3.9.10 对比 `794072a`，本次范围无新增格式差异，既有差异仍在。

2026-12-09 · 完整国际化第三阶段 3C 第二组已验证。单条标题和搜索、播放列表共用控件支持原地切语。原生章节面板的自有按钮与播放器 iframe 辅助标题同步刷新。新增 1 个无障碍语义 Key，每语共 569 个 Key。`title-detector-tests.js`、`title-translation-tests.js`、`native-panel-translation-tests.js` 与 `player-panel-host-tests.js` 通过。静音 Chrome `--page-content-panels-i18n-only` 通过，覆盖模拟 Watch 标题在途切语、原译文保持、原生章节文本及 iframe 和按钮身份。

2026-12-09 · 完整国际化第三阶段 3C 第一组已验证。评论、回复及帖子阅读控件支持四语原地刷新，新增 1 个评论重试操作词条，每语共 568 个 Key。现有原译文、折叠、在途翻译和请求数量按原路径保留。静音 Chrome `--shorts-comments-only` 与 `--channel-home-posts-only` 通过，并使用模拟模型。

2026-12-09 · 完整国际化第三阶段 3B 完成。完成 `I18N-07` 和 `I18N-12` 的悬浮按钮部分。迁移 7 种路由标签与 45 条状态、进度或结果表达，另将汇总分隔符入库。四语各新增 51 个语义 Key，共 567 个 Key、2,268 条译文。按钮原地重绘标签和有效反馈，保留显示期限及在途点击。现有场景的本地翻译错误按需传递错误码。Node 覆盖路由标签、各类反馈、加载竞态与隔离。静音 Chrome `--floating-button-i18n-only` 通过，覆盖合成 Watch 与首页、四语标签与反馈、深浅主题、在途切语、SPA、重载和拖动位置。页面翻译使用 Mock，模型域名已屏蔽。未做真实 YouTube 验收、全浏览器回归或最终多语言布局验收。直播接收和搜索预览、播放列表各自的原译文控件刷新仍属 `I18N-12` 后续范围，其余审计项目及 3C 未在本阶段处理。[3B 归档计划](plans/archive/i18n-phase-3b-floating-translation.md)

- `node scripts/check-i18n.js` 零错误、零警告，`node scripts/check-i18n.test.js` 两项通过，`bash scripts/verify-fast.sh` 通过，含 33 个独立 Node 入口。本机 Prettier 3.9.10 检查本次源码及测试改动，较 `db5f50d` 无新增格式差异，仍有既存格式差异。

2026-12-08 · 完整国际化第三阶段 3A（设置页、播放器面板及共享文案补齐）完成：完成审计项 `I18N-06`（新版设置页、旧版设置页与播放器面板静态文本、辅助说明、按钮、标题/`aria-label`、帮助页、关于页与隐私说明、当前版本更新记录及动态缺失词条 `panel.noVideoDetected`/`settings.diagnostics.couldNotReadTabList` 等）、`I18N-05`（[utils.js](../src/shared/utils.js) 的 `localTranslationError` 改用 6 个 `localTranslation.error.*` 语义 Key 与 `YTT.UILanguage` 同步查询，保留同步签名及 SW/未加载场景英文回退）与 `I18N-14`（`utils.js` 的 `languageLabel` 补齐 `id`/`vi`/`pt-BR` 自称与多子标签前缀归一、原型安全查询、保留未知原始语言代码及仅对空值/`und`/`unknown` 回退本地化 `common.value.unknownLanguage`），并为内容脚本补齐 `YTT.UILanguage.setLocale` 最小接线以保证共享工具读取当前 YTT 界面语言。四语资源在 469 个语义 Key 基线之上新增 47 个规范语义 Key（总计 516 个语义 Key、2,064 项译文），扩展 HTML 显式 `data-i18n*` 绑定增至 311 处，[check-i18n.js](../scripts/check-i18n.js) 的 `KNOWN_PHASE3_MISSING_CALLS` 已清零（0 错误、0 警告）并新增三元条件 JS 调用检查，同步修正 [title-detection-browser-tests.mjs](../tests/title-detection-browser-tests.mjs) `--settings-2f-only` 中 2 处历史遗留断言（`6dc3cfb` 后的 `#appearanceSettings` `0px` 左内边距与 `5c44f7da` 后的 `#resetAppearance` 可见 `innerText.trim()`），并同步更新[界面国际化与语义 Key 合同](CONTRACTS.md#界面国际化与语义-key-合同)与[项目地图](PROJECT_MAP.md)。`node scripts/check-i18n.js`、`node scripts/check-i18n.test.js`、`bash scripts/verify-fast.sh` 全量通过；静音 Chrome（`--mute-audio` 核验通过）`--settings-select-only`、`--shared-subtitle-settings-only` 与 `--settings-2f-only` 全部通过。未新增界面语言，未进入第三阶段 3B/4/5 剩余范围（`I18N-07`–`I18N-13`、`I18N-16`–`I18N-19`，含页面标题/悬浮按钮/频道与视频简介/评论与社区/直播聊天/静态诊断与实验开关剩余硬编码文案），未在真实 YouTube 页面人工实测。

2026-12-08 · 完整国际化第二阶段 2B-3（全量语义 Key 迁移与自动检查门禁）完成：将 `src/locales/{zh-CN,en,ja,ko}.json` 剩余 454 条旧中文键无损迁移至稳定语义 Key（全量 469 个语义 Key、1,876 项译文逐条核验 100% 一致，零中文键残留），同步迁移 3 份扩展 HTML 文档至 271 处显式 `data-i18n*` 绑定及 17 个已接入国际化 JS 模块的静态/动态调用，清空 `legacyAliases` 并保留 `SEMANTIC_FALLBACKS` 与未知 Key 安全回退；新增离线自动检查门禁 [check-i18n.js](../scripts/check-i18n.js) 及正反例测试 [check-i18n.test.js](../scripts/check-i18n.test.js) 并接入 [verify-fast.sh](../scripts/verify-fast.sh)，同步更新[界面国际化与语义 Key 合同](CONTRACTS.md#界面国际化与语义-key-合同)与[项目地图](PROJECT_MAP.md)。`bash scripts/verify-fast.sh`、`node scripts/check-i18n.test.js` 全量通过；静音 Chrome（`--mute-audio` 核验通过）`--settings-select-only`、`--shared-subtitle-settings-only`、`--live-global-language-only` 全部通过。未新增语言、未补齐第三阶段尚未国际化的硬编码文案，未访问真实 YouTube。

2026-12-08 · 完整国际化第二阶段 2B-2（语言资源拆分与按需加载）完成：以机械化脚本将 [ui-language.js](../src/shared/ui-language.js) 内联四语词典无损拆分为 `src/locales/{zh-CN,en,ja,ko}.json`（各 469 个规范唯一键、1,876 项逐条核验 100% 一致，单语体积 30–37 KB），`ui-language.js` 改为按需 `fetch` 本地静态资源（内存缓存、并发在途去重、`applyRevision` 竞态保护、失败自动回退 `en` + 最小内置语义兜底、`status`/`isLoaded` 状态区分），保留 `text`/`textFor` 同步合同与 2A/2B-1 全部兼容机制；仅在 [manifest.json](../manifest.json) `web_accessible_resources`（限定 `https://www.youtube.com/*`）开放 4 份语言 JSON（`scripts/release.py` 沿用 `src` 白名单自动包含）；完成 8 个内容脚本与 [subtitle-font-manager.js](../src/settings/subtitle-font-manager.js) 最小异步预载接线，同步更新[界面国际化与语义 Key 合同](CONTRACTS.md#界面国际化与语义-key-合同)与[项目地图](PROJECT_MAP.md)。`bash scripts/verify-fast.sh` 全量通过；静音 Chrome（`--mute-audio` 核验通过）`--settings-select-only`、`--shared-subtitle-settings-only`、`--live-global-language-only` 全部通过（覆盖设置页四语、播放器面板 iframe、内容脚本、直播/回放聊天及译文隔离；`--settings-2f-only` 在既有 `892028e` 已移除的 `.language-setting [lang=en]` 历史断言处停止）。未进行全量语义 Key 迁移、未新增语种，未访问真实 YouTube。

2026-12-08 · 完整国际化第二阶段 2B-1（语义 Key 与兼容基础设施）完成：在既有 [ui-language.js](../src/shared/ui-language.js) 架构上建立稳定语义 Key 规范、单向 `legacyAliases` 新旧键兼容映射（唯一译文真源、未知语义 Key 安全回退、零循环别名）与显式 HTML 绑定（`data-i18n` / `data-i18n-title` / `data-i18n-aria-label` / `data-i18n-placeholder`，优先于 `TreeWalker`、保留子图标且不覆盖输入框与用户输入），并公开 `YTT.UILanguage.bind`；完成 13 条代表性词条试点迁移（覆盖 [settings.html](../src/settings/settings.html)、[panel.html](../src/panel/panel.html)、[panel.js](../src/panel/panel.js) 动态占位符及 [comment-composer-translation.js](../src/content/comment-composer-translation.js) / [live-chat-translation.js](../src/content/live-chat-translation.js)），同步写入[界面国际化与语义 Key 合同](CONTRACTS.md#界面国际化与语义-key-合同)与[项目地图](PROJECT_MAP.md)。`bash scripts/verify-fast.sh` 全量通过；未拆分语言资源、未新增语言、未做全量词条迁移，Chrome 模拟套件与实站未运行。

2026-12-08 · 完整国际化第二阶段 2A（现有国际化缺陷修复）完成：按[国际化专项审计报告](audits/YTT_I18N_AUDIT.md)修复 `I18N-01`（[channel-description-translation.js](../src/content/channel-description-translation.js) 仅在 `translationIdentityChanged` 或 `resetRevision` 时清理搜索结果页频道简介译文，提交 `136fa79`）、`I18N-02`（[settings.js](../src/background/settings.js) 恢复默认设置保留当前 `uiLanguage` 并同步[恢复默认设置合同](CONTRACTS.md#恢复默认设置)，提交 `fd9d45d`）、`I18N-03`（[ui-language.js](../src/shared/ui-language.js) 静态 HTML 绑定折叠连续空白，修复 `settings.html` 4 处 Prettier 换行失配，提交 `1330ed2`）及 `I18N-04`（清理 `ui-language.js` 全部 7 处重复键，拆分动词 `翻译 -> Translate` 与名词 `noun.translation -> Translation`、单文件与全量删除失败键 `externalSubtitles.deleteAllFailed`，提交 `3a7c234`）。`bash scripts/verify-fast.sh` 全量通过（含新增 Node 回归覆盖搜索页语言切换隔离、四语复位保留、四处换行正文绑定与零重复键校验）；Chrome 模拟套件（含已同步断言的 `reset-settings-browser-tests.mjs` 与 `live-chat-browser-tests.mjs`）及真实 YouTube 实站未运行。其余审计问题（`I18N-05`–`I18N-20`）留待后续阶段处理。

2026-12-08 · 完整国际化第一阶段（国际化专项审计）完成：基于 `892028e` 完成现有 `UILanguage` 架构、24 项功能模块覆盖、词表统计（467 唯一键、7 重复键、4 处 HTML 换行失配、43 条未引用废弃键、36 处 HTML 静态未入库、95 处 JS 硬编码）、三套语言系统隔离、YouTube 原生语言兼容性、UI 布局风险及 12 语扩展/默认语言策略评估，交付[国际化专项审计报告](audits/YTT_I18N_AUDIT.md)（P0 0 项、P1 2 项、P2 12 项、P3 6 项）。本阶段未修改生产代码、未新增语言包、未运行全量测试套件或 Chrome 自动化，仅执行 `node scripts/check-docs.js` 与 `git diff --check`，等待用户确认设计决策后进入第二阶段。

2026-12-08 · 新版设置通用页优化：移除「界面语言」下方英文副标签 `Language` 及 `.language-icon` 双行跨度，并在「界面语言」与「宽屏布局」之间新增「界面主题」（`uiTheme`：`system` / `light` / `dark`，默认 `system`，仅作用于独立扩展设置页 `settings.html` 与 `legacy-settings.html`），支持即时切换、持久化、跨设置页同步、系统深浅色响应及恢复默认设置，详见[归档计划](plans/archive/settings-ui-theme.md)。`bash scripts/verify-fast.sh` 全量通过；静音 Chrome `--settings-2b-only` 中 2B 通用设置段（无 `Language`、三态切换、系统主题变化、重载持久化、跨页存储同步与重置）通过（后续 2D 既有清理按钮断言因前一轮合并清理入口已移除而停止）。

2026-12-08 · 新版设置第五阶段已收尾。[归档计划](plans/archive/settings-external-subtitle-cache-phase-5.md) 记录 5A–5D 的实现、独立提交和隔离验证。整体回归增加全部清理的双仓库回滚与两类旧代次写入隔离。第四阶段人工验收结果沿用，浏览器预览与字体管理原有未覆盖范围保留。

2026-12-08 · 新版设置 5C。数据与管理展示一个总量及两类译文明细，独立显示原始字幕数量和视频关联。支持全部与分类译文清理，单独反馈统计失败、旧 local 部分清理和超时。快速门禁和获授权的静音 Chrome `--cache-management-phase5-only` 通过，覆盖真实 IDB 清理范围、隐私数据与导入资产保留、确认和轮询、恢复默认、四语和代表性深浅色/紧凑宽屏组合。

2026-12-08 · 新版设置 5B。两类持久译文共享一个容量和跨类 LRU/FIFO。现有 IDB 增补 FIFO 索引，用户资产独立。快速门禁通过，Node 覆盖小容量跨类排序、并发、读/删异常、上限变化及重启。静音 Chrome `--shared-cache-capacity-only` 通过真实 IDB 的失败回滚、跨类 LRU、用量与重启。真实 YouTube 和模型请求未测试。

2026-12-08 · 新版设置 5A。资料库按文件内容分组并显示各视频关联。指定文件删除经过确认，事务内清理该文件、关联校准和对应译文，并通知活动播放器回退。快速门禁通过。静音 Chrome `--external-subtitle-library-only` 首次因夹具假定文件名顺序失败，修正后通过，覆盖列表、链接、删除取消与确认、播放器回退、目标隔离及空/失败状态。未访问真实 YouTube。

2026-12-08 · 新版设置第四阶段 4C：字体选择器下新增「管理字幕字体」设置行，页内显示官方及自定义字体、操作和进度。沿用原有字体数据、操作及统一删除确认。

- 用户已确认第四阶段人工验收通过。按用户最新指示以人工验收收尾，本轮未追加测试。4C 与 4D 随同一次独立提交交付，见[第四阶段归档](plans/archive/settings-subtitles-phase-4.md)。
- 前一轮 `bash scripts/verify-fast.sh` 通过，覆盖文档、架构、33 个独立 Node 测试入口和 Git 空白检查。离线 `--format` 未能通过 `npx` 解析 Prettier（`ENOTCACHED`）。直接运行本机 Prettier 3.9.10，全范围报告 49 个文件有格式问题。与当前 `HEAD` 逐一比较，4C 改动的源码和测试没有文件从通过变为失败，新 Node 测试文件通过。

- 第三次静音 Chrome `--subtitle-phase4-only` 的预览场景通过，字体场景已走过官方未接通提示、模拟下载拒绝/失败/取消、无效及有效导入、改名、预置官方字体显示和移除回退。首次挂载播放器字体选择器时，测试夹具缺少原生 CC 按钮导致超时。夹具已补齐，三次预算已用完。定向 Node 补测前端删除回调、失败回滚、指定目标删除、默认字体回退及恢复设置保留其他字体。浏览器中的确认键盘行为、播放器字体同步及复位保留仍缺少自动化通过记录。

2026-12-08 · 新版设置第四阶段 4B：字幕外观新增默认关闭的四语实时文字预览。滑块即时反馈，复用字幕样式和本地字体加载。

- 通过快速门禁及 Node 预览专项，覆盖关闭时不渲染、共享样式、默认外观、切换时的字体回退、失败去重和迟到结果。静音 Chrome `--subtitle-phase4-only` 中的预览场景通过，覆盖开关无额外写入、38px 即时变化、跨页同步、重置、四语、深浅色、窄宽窗口及刷新默认关闭。

2026-12-08 · 新版设置第四阶段 4A：按模板声明挂载基本设置、位置和外观。共享控制器限制根节点范围，支持销毁、重挂载和待写位置提交。

- 快速门禁及静音 Chrome `--shared-subtitle-settings-only` 通过。覆盖新旧入口、跨入口位置更新与重置、迟到读取隔离、销毁时提交及普通和全屏菜单。较广的 `--player-subtitle-only` 通过原生 CC 回退、状态行、SRT 和菜单操作，随后在既有坐标迁移断言处停止，实站待验证。

2026-12-08 · 新版设置页注释说明文字精简：按用户要求移除 [settings.html](../src/settings/settings.html)、[settings.css](../src/settings/settings.css) 与 [settings.js](../src/settings/settings.js) 中的普通辅助说明文字及 `.info-btn` / `#infoPopover` 气泡机制；保留侧边栏「关于」苹果风格圆形衬线 `i` 图标、固定英文 `Language` 副标签、模型不可用/凭据状态与反馈、`#geminiPrivacyHint`、云端/不可用直播接收警告、`#titleTranslateStatus`、`#composerCustomPromptLocalHint`、缓存用量与 `#cacheTypes`、外部字幕统计与清理反馈、`#resetSettingsDialog`、帮助页正文及关于页核心信息。

- `bash scripts/verify-fast.sh`（含 [ui-source-tests.js](../tests/ui-source-tests.js) 静态边界断言）全部通过。未运行 Chrome 自动化套件、真实 YouTube 或真实模型请求。

2026-12-07 · 新版设置页「内容翻译」侧边栏图标优化：将 [settings.html](../src/settings/settings.html) 中 `data-nav="content"` 的侧边栏 SVG 替换为左对齐不等长文本横线路径（`<path d="M4 6h16M4 10h10M4 14h16M4 18h10"></path>`），移除矩形外框，沿用 `.nav-icon` 既有尺寸、描边、圆润线端、`currentColor` 继承、深浅色与悬停/选中态；其余侧边栏图标、文字、布局、旧版设置及翻译逻辑均未修改。

- `bash scripts/verify-fast.sh` 全量通过（含 `check-docs.js`、`check-architecture.js`、全部独立 Node 单元测试及 `git diff --check`）。未运行 Chrome 自动化套件、真实 YouTube 或真实模型请求，视觉效果待用户验收。

2026-12-07 · 新版设置页字幕外观重置按钮调整：在 [settings.js](../src/settings/settings.js) `loadPanel()` 中将 `#resetAppearance` 文案改为「重置外观」并移入「字幕外观」分组 `.group-header-row` 右侧，复用 `btn-secondary`、`btn-compact` 与 `createSubtitleGroup` 布局并移除内部 `.appearance-heading` 及 [settings.css](../src/settings/settings.css) 中对应的冗余规则；在 [ui-language.js](../src/shared/ui-language.js) 补充「重置外观」四语词条，保留原有重置逻辑、播放器面板与旧版设置不变。

- `bash scripts/verify-fast.sh` 与公共静音 Chrome `--settings-2f-only` 通过，覆盖 `640/800/1280/1920px`、双布局、深浅色、四语文案与标题行样式/对齐/间距一致性校验。未运行全量 Chrome 套件、真实 YouTube 或真实模型请求。

2026-12-07 · 新版设置页下拉选择器视觉优化：在 [settings.css](../src/settings/settings.css) 统一使用 `appearance: none`、12×16px 上下双 Chevron SVG（`1.5px` 描边、深浅色自适应、禁用态 `0.45` 透明度）及 `field-sizing: content` 半动态宽度（`min-width: 68px`、`max-width: min(250px, 100%)`、`padding: 4px 36px 4px 14px`、`text-overflow: ellipsis`），移除选择器自身的 `:focus` / `:focus-visible` 外部白色高亮框（`outline: 0`）并保持原有背景、边框、圆角、右侧对齐与 `< 600px` 窄屏全宽布局，同时保留页面其他控件的全局 `:focus-visible` 焦点环。

- `bash scripts/verify-fast.sh` 与公共静音 Chrome `--settings-select-only` 通过，覆盖短/中/超长选项切换、右对齐、禁用态、点击与选择后无外部焦点框、键盘 `ArrowDown` / `Tab` 焦点保留、`500/800/1280/1920px` 视口、四语及深浅色主题。未运行全量 Chrome 套件、真实 YouTube 或真实模型请求。

2026-12-07 · 新版设置第三阶段任务 1。Watch、Shorts 和社区评论及回复阅读统一使用全局语言。新版移除评论接收语言控件，旧版显示四语提示，保留历史值。现有译文和旧批次随语言切换失效，缓存按语言复用，发送前本地任务继续运行。

- `bash scripts/verify-fast.sh` 和静音 Chrome `--shorts-comments-only` 通过。专项覆盖 Shorts 回复、Watch 缓存共享、历史键隔离、迟到响应、手动触发及按语言回用缓存。未运行实站或真实模型。

2026-12-07 · 新版设置 2F：统一发送前目标语言、字幕外观子组及缓存容量的无竖线缩进，保留独立分组与分隔。关于页保留一处产品名称、Logo 和版本，移除重复副标题。2A–2E 的相关区域无需进一步调整。

- 快速门禁和公共静音 Chrome `--settings-2f-only` 通过。隔离设置页专项复验 640、800、1280、1920px、四语、深浅色、双布局、子设置项的间距与禁用态、服务商展开、恢复默认入口及关于页。未运行全量 Chrome 或真实服务。

2026-12-07 · 新版设置 2E：恢复默认入口移入「数据与管理」主页面，位于开发者工具入口之后，随主页面显隐。既有确认弹窗、复位白名单及数据保留机制沿用原实现。

- `bash scripts/verify-fast.sh` 与静音 Chrome `--settings-2e-only` 通过。覆盖各主页面和开发者工具的入口显隐、取消与 Escape、单次确认、跨页同步和紧凑布局恢复。隔离配置复验 IndexedDB 普通缓存、外部字幕译文及绑定校准、字体、凭据与缓存偏好保留。

2026-12-07 · 新版设置 2D：七项危险操作复用恢复默认 dialog。两家凭据、三类清理、指定自定义字体及恢复默认继续使用原处理器及数据范围。详见[归档计划](plans/archive/settings-danger-confirmation-2d.md)。

- 快速门禁和公共静音 Chrome `--settings-2d-only` 通过。隔离配置覆盖取消、键盘 Escape、确认去重、两个凭据目标隔离、外部清理成败及超时反馈、统计、字体目标与回退、保留数据、四语及代表性窗口布局。未运行全量 Chrome、真实 YouTube 或云服务。

2026-12-07 · 新版设置 2C：翻译服务侧栏改为文A图标，服务商与凭据子页合并到翻译服务。Chrome 本地翻译默认展开，两家云端服务商默认收起并显示凭据配置状态。详见[归档计划](plans/archive/settings-translation-service-2c.md)。

- 快速门禁与公共静音 Chrome `--settings-2c-only` 通过。隔离配置覆盖凭据保存、删除和焦点同步，确认合成连接与生成测试仅由显式操作触发；验证原生语言包入口、四语、双布局、窄窗口及 1A–2B 相关回归。未访问真实 YouTube、云服务或下载语言包。

2026-12-07 · 新版设置第二阶段 2B：通用页新增地球图标和固定英文 Language，首次安装映射 Chrome 界面语言并保留已有有效偏好。静态主题行及连续宽度滑块改为默认紧凑、可切换宽屏的双布局。详见[归档计划](plans/archive/settings-general-2b.md)。

- `bash scripts/verify-fast.sh` 通过。合成安装事件覆盖四语、英语回退、升级与启动、已有偏好及翻译语言隔离。
- 公共静音 Chrome `--settings-2b-only` 通过。隔离安装读取到简体中文，浏览器专项覆盖 640、800、1280、1920px、深浅色、125% 缩放、四语、两个子页、刷新、跨页同步、历史宽度值与恢复默认。合并回归包含 1A/1B/1C/2A。未运行全量 Chrome、实站或真实模型请求。

2026-12-07 · 新版设置第二阶段 2A：取消高级模式和开发者模式入口，直接显示模型、直播扫描间隔与缓存策略，保留三个批次上限。开发者工具迁至数据与管理。历史界面偏好默认值及现有诊断行为继续沿用。

- `bash scripts/verify-fast.sh` 与公共静音 Chrome `--settings-2a-only` 通过。合并专项覆盖历史模式两种取值、诊断导航和日志操作、模型继承与 1A/1C、扫描间隔和批次配置回显、1B 缓存联动与轮询、旧版往返。合成模型请求计数为零。

2026-12-07 · 新版设置第一阶段 1C：全局历史预留标识以选中的禁用选项回显，保持后台不可用状态和场景继承。全局及场景解析共用现有默认值和类型检查。新版不可用提示完成四语更新。详见[归档计划](plans/archive/settings-model-compatibility-1c.md)。

- `bash scripts/verify-fast.sh` 与公共静音 Chrome `--composer-prompt-settings-only` 通过，覆盖历史预留值、异常值、有效 Gemini、场景继承、1A 指令及 1B 缓存联动。模拟模型请求为零。未执行全量 Chrome、实站、真实模型或语言包下载。

2026-12-06 · 修复视频标题翻译语义丢失及同语言混合品牌重复翻译问题：在 [utils.js](../src/shared/utils.js) 新增品牌/型号/缩写/数字感知的 `isSameLanguageTitle` 与 `hasForeignLatinProse`，修复 [local-translator.js](../src/content/local-translator.js) 对同语言含英文品牌型号（如 `iPad mini 8`、`iPhone 18 Pro`）误回退至 `en` 导致 Chrome 本地引擎截断原文的问题；在 [video-title-translation.js](../src/content/video-title-translation.js) 与 [title-translation.js](../src/background/title-translation.js) 跳过主体语言与目标语言一致的标题请求（不标记已翻译、不显示「查看原文」、不写缓存、不消耗额度），优化标题提示词禁止摘要/重写/省略并要求保留品牌型号与大小写，新增 `detectTitleAnomaly` 拦截异常截断（`ABNORMAL_TRUNCATION`）与严重语义丢失（`SEMANTIC_LOSS`），并将 [constants.js](../src/shared/constants.js) 的 `TITLE_PROMPT_VERSION` 升至 `"v2"` 自然隔离历史错误标题缓存而不清空全部翻译缓存。

- `bash scripts/verify-fast.sh` 全量通过（含 `tests/title-translation-tests.js`、`tests/title-detector-tests.js`、`tests/local-translator-tests.js`、`tests/api-key-boundary-tests.js` 等全部独立 Node 测试、文档与架构检查及 `git diff --check`）。Chrome 自动化套件与真实 YouTube/真实付费模型实测未运行。

2026-12-06 · 新版设置第一阶段 1B：对齐缓存分类与用量说明，关闭缓存时锁定策略控件并保留数据管理。外部字幕清理显示行内结果，数据页统计按可见性刷新并隔离过期响应。详见[归档计划](plans/archive/settings-cache-management-1b.md)。

- `bash scripts/verify-fast.sh` 与公共静音 Chrome `--cache-management-settings-only` 通过。模拟验证包含存储同步、明确失败、通信异常、空响应、超时、重复提交及导航与隐藏期间的统计隔离。未执行全量 Chrome、真实 YouTube 或真实模型请求。

2026-12-06 · 第一阶段 1A 自定义翻译指令修复：新版设置页按发送前实际模型切换指令输入状态；全局指令变化使评论与直播发送前的旧译文和在途结果失效；已提交输入尽早通过设置写入锁保存。详见[草稿翻译合同](CONTRACTS.md#草稿翻译处理器)和[归档计划](plans/archive/settings-composer-prompt-1a.md)。

- `bash scripts/verify-fast.sh` 通过（31 个独立 Node 测试入口）。静音 Chrome `--composer-prompt-settings-only`、`--comment-composer-prompt-only`、`--live-chat-prompt-only` 通过，覆盖模型与存储联动、旧任务失效、切页、清空、中日韩组合输入、刷新及复位竞争。较广的 `--comment-editor-only`、`--reset-settings-only` 在未修改基线也分别停于默认模型和主题断言。全仓 Prettier 告警文件与基线相同（49 个）。未执行完整 Chrome 套件、实站或真实模型请求，浏览器强制终止仍可打断未完成写入。

2026-12-05 · 新版独立设置页支持[恢复默认设置](CONTRACTS.md#恢复默认设置)。经过确认后恢复普通偏好，保留凭据、缓存及其配置和导入数据。批量写入与悬浮按钮位置移除分别确认结果，已有窗口按存储事件同步，旧编辑按持久修订失效。

- `bash scripts/verify-fast.sh` 及静音 Chrome `--reset-settings-only` 通过。覆盖四语深浅色、二次确认、连续确认及部分失败和重试、授权、跨窗口和播放器面板写入竞争、刷新与重启、模拟凭据和真实 IndexedDB 夹具、旧本地缓存及导入资源保护。恢复期间模拟 Worker 的模型网络请求和本地翻译任务均为零。真实 YouTube、付费模型及语言包实际下载未纳入本次测试。

2026-12-04 · 字幕样式随实际视频画面缩放。[字幕 Overlay](../src/content/subtitle-overlay.js) 复用定位模块的有效画面，以 960 × 540 CSS px 为固定基准，整盒一次缩放。移除迷你播放器的 Watch 尺寸历史。自定义字号、X/Y 和持久配置沿用原字段。继承原生外观时，先把已计算的尺寸换回相对字号，保留非尺寸样式。

- 同一隔离静音 Chrome 实站视频 `8XgLD4Rp0ms`、暂停在约 0.241 秒、使用同一条固定测试译文。设置始终为字号 26、X/Y 31.7/62.3。普通 996 × 560 为 1.037 倍 / 26.96 px，剧院 1300 × 731 为 1.354 倍 / 35.20 px，全屏 1440 × 810 为 1.500 倍 / 39.00 px，退出全屏恢复 35.20 px。窗口缩窄后的实际画面 900 × 506 为 0.937 倍 / 24.36 px，迷你 400 × 225 为 0.417 倍 / 10.83 px。各态锚点误差小于 0.01 CSS px，扩展翻译请求为零。
- `bash scripts/verify-fast.sh` 和静音 Chrome `--player-subtitle-only`、`--miniplayer-subtitle-only`、`--miniplayer-subtitle-layout-only`、`--subtitle-fonts-only` 通过。覆盖 10 轮模式往返、字号和 X/Y、描边、阴影、行高、背景内边距与圆角、排版宽度、缩放后的边界和已安装字体。实站使用固定测试译文，模型输出质量沿用既有链路。Prettier 3.9.10 的全仓告警列表与基线相同，`verify-fast.sh --format` 的 `npx` 路径的离线 registry 缓存限制仍在。

2026-12-04 · 字幕位置与翻译会话解耦。[共享定位](../src/content/subtitle-position.js) 同时测量播放器内框和实际视频画面，将同一 X/Y 锚点映射到当前字幕包含块。关闭普通字幕翻译时仍可保存位置、移动可见原生字幕，并且不改变 CC 或启动翻译。旧版有效移动距离通过对应比例的盒内附着点兼容。迷你播放时控件避让可逆，画面黑边和 CSS 裁剪按几何测量。

- `bash scripts/verify-fast.sh` 和静音 Chrome `--player-subtitle-only`、`--miniplayer-subtitle-only`、`--miniplayer-subtitle-layout-only` 通过。四模式 10 轮、单至三行、约束解除与重挂载的无约束误差均小于 0.01 CSS px。共享测试层在翻译及 CC 均关闭时可应用位置。Watch 与迷你往返和调位后，模拟翻译调用数维持初始一次。
- 隔离静音 Chrome 使用实际 YouTube 视频 `8XgLD4Rp0ms` 和固定测试字幕，验证普通、剧院、全屏、900 px 窗口与原生迷你播放器，最大锚点误差小于 0.01 CSS px，持久值均为 `31.7 / 62.3`，扩展翻译请求为零。逐态几何见[验收记录](plans/archive/subtitle-position-coordinate-systems.md#验收记录)。真实识屏渲染端和真实模型字幕未纳入实站样本。
- `verify-fast.sh --format` 的 `npx` 入口缺少 registry 元数据缓存。使用本地 Prettier 3.9.10 对基线和工作区执行相同检查，两者为完全相同的 50 个历史告警文件。

2026-12-04 · 修复字幕来源与 YouTube 自动翻译冲突：[页面桥](../src/injected/page-bridge.js) 根据播放器有效轨的 `translationLanguage` 核对原轨，以真实选轨确认显式切换和自动恢复。[字幕会话](../src/content/subtitle-session.js) 仅在启用 YouTube 字幕翻译且原生 CC 打开时自动恢复已确认的基础轨，保留同轨已经读取的字幕和译文。实站 `mY50nS0CdyU` 验证同一 `a.ko` 可处于韩语原轨或实时英语翻译状态，显式重选及启用 YTT 后恢复韩语原轨，关闭后原生自动翻译可以生效。临时配置下原生请求出现空响应、中止或限流，实站有效原文与运行中稳定播放下的译文待验收；相应数据链路由静音 Chrome 模拟回归覆盖，零真实付费调用。

- 字幕读取、身份、解析、离线缓存、会话专项和 `bash scripts/verify-fast.sh` 通过。静音 Chrome `--player-subtitle-only` 覆盖重复点击已选原轨、启用时及运行中恢复 ASR、同轨复用会话与只向模拟模型提交一次原始韩语字幕。Prettier 3.9.10 的全仓告警文件与修复前基线相同。

2026-12-03 · Watch 播放页窄窗口推荐标题翻译修复：
- **问题登记（2026-12-03，P2）**：普通 Watch 播放页在浏览器缩窄、右侧推荐转为播放器下方卡片布局时，部分推荐标题无法翻译却提示「当前已加载标题已翻译完成」。
- **根因与修复**：实测真实 YouTube Watch 窄窗口下 `ytd-watch-flexy` 将 `#related` 从 `#secondary` 移入 `#primary #primary-inner #below`（800 px 为双列网格、480 px 为单列网格，且窄态仅展示前 9 张可见卡片并重建内部 `a.ytLockupMetadataViewModelTitle`）。[title-detector.js](../src/content/title-detector.js) 原硬编码 `#secondary #related` 导致窄态推荐及 Mix/播放列表卡片全部漏检，仅剩主标题时触发「当前已加载标题已翻译完成」。现将 Watch 推荐识别与校验范围放宽为 `ytd-watch-flexy #related`；[video-title-translation.js](../src/content/video-title-translation.js) 的 `reconcile` 改用 `includeLoaded: true` 以在视口外卡片被重建时同步保留原译文与切换状态；[page-translation-button.js](../src/content/page-translation-button.js) 为「当前已加载标题已翻译完成」补充无 `applied`/`cached`/`unchanged`/`invalid`/`deferred`/`filtered`/`unresolved`/`failed` 的防误报守卫并显式提示 `filtered`/`unresolved`。
- **已验证**：`node tests/title-detector-tests.js`（11/11，含宽/窄 `#related` 互切与重建回归）、`node tests/title-translation-tests.js`（7/7）、`bash scripts/verify-fast.sh` 及静音 Chrome `--radio-title-only`；静音 Chrome 真实 YouTube Watch（`8XgLD4Rp0ms`，本地模拟 DeepSeek 回包、零真实付费请求）通过 1400 px 宽态（21/21）、800 px 双列（9/9 可见卡零请求恢复）、480 px 单列（9/9 保留）、回宽 1400 px（20/20 零请求恢复）、窄态刷新缓存恢复、滚动后增量翻译及 SPA 切换隔离。真实付费 API 与人工视觉待最终确认。

2026-12-03 · 普通 Watch 简介收起渲染修复：在下一次绘制前合并原生预览子树重建，并以当前访问和显示意图渲染。静音简介专项覆盖一帧内 30 次替换只写最终节点一次。同一 IVE OFF 实页使用隔离配置的预置缓存复采，三轮展开与收起中译文写入由 129 降至 51，诊断不再出现 `native-write-cycle`，18 次收起后可见预览采样均显示译文。全程一次全文缓存命中、零简介翻译请求。用户正常 Chrome 配置的既有译文和人工视觉验收待复验。

2026-12-03 · 普通 Watch 简介富文本映射修复：[IVE OFF](https://www.youtube.com/watch?v=8XgLD4Rp0ms) 实页中六个原生社媒卡片将作者正文从 528 缩为 427 个 UTF-16 单元。首次失败位于 TikTok 卡片，含 `@` 的原 URL 误走邮箱补全路径。映射现继续使用重定向的实际目标核验，全文缓存和分片不变。

2026-12-03 · 修复同语字幕显示：[字幕会话](../src/content/subtitle-session.js) 先判断同语再检查模型，[字幕层](../src/content/subtitle-overlay.js) 直接绘制当前原文，双语模式只显示一份。替代所选原生轨道的字幕仅在 Overlay 可见时隐藏。`bash scripts/verify-fast.sh` 与静音 Chrome `--player-subtitle-only` 通过。回归覆盖简中、英语、韩语零翻译批次、繁中／英语转简中、字幕来源与目标切换、字幕样式、原生回退及缓存写入期间的显示与导出。Prettier 3.9.10 仍报告基线已有的 50 个文件差异，本次改动未增加格式差异。真实 YouTube 验收待复验。

2026-12-03 · 字幕翻译默认开启：将 [constants.js](../src/shared/constants.js) 中 `DEFAULT_SETTINGS.enabled` 由 `false` 改为 `true`，同步更新 `normalizeCoreSubtitleSettings` 为 `source.enabled !== false`（缺失或非布尔值时回退 `true`，已保存的 `false`/`true` 完整保留），并将 [content.js](../src/content/content.js) 初始 `settings.enabled` 设为 `true`（与后台及面板共享默认一致，原有 YouTube 原生 CC 启动条件不变，不自动开启原生 CC）。已验证：`bash scripts/verify-fast.sh` 全量通过（含 `tests/background-settings-tests.js` 与 `tests/message-routing-tests.js` 默认值、缺失键、已保存 `false`/`true` 保留回归）。Chrome 自动化套件与真实 YouTube 首次安装实测待用户人工验收。

2026-12-03 · 字幕本地翻译用户激活与语言包就绪恢复修复：核查确认字幕链路无遗留 `apiKeyConfigured` 阻断，无任何云端 API Key 时 `chrome-local-translator` 可正常建立会话并翻译；上一轮 `057371a` 仅在 Worker `apiAttempt` 放行 `allowDownload: true`，未解决跨 iframe/异步读字幕导致内容端 `chrome-local-executor.js` 中 `navigator.userActivation.isActive` 失效（未下载语言包持续报 `LOCAL_LANGUAGE_PACK_REQUIRED` 停滞）及 `LOCAL_LANGUAGE_PACK_DOWNLOADING` 停滞后不自动恢复的问题。现于 [panel.js](../src/panel/panel.js) 在用户主动开启字幕翻译（`#enabled`）、点击重新翻译（`#retrySession`）或启用态切换字幕轨道的真实用户激活周期内按 Chrome Translator API 规范准备 `downloadable` 语言包（`available`/`downloading` 不重复下载，去重并销毁临时实例，就绪后通过既有 `RETRY_FAILED_SUBTITLES` 恢复因语言包停滞的会话）；并于 [translation-controller.js](../src/content/translation-controller.js) 为 `LOCAL_LANGUAGE_PACK_DOWNLOADING` 增加有限低频 `checkPairAvailability` 观察（上限 24 次、每 2.5s 一次，`stop()`/`setTranslationEnabled(false)`/`retryFailed()` 立即清理），语言包就绪后自动恢复翻译、不可用/未下载时更新准确状态。已验证：`node tests/translation-controller-tests.js`、`bash scripts/verify-fast.sh` 全量通过（含云端凭据隔离与多引擎回归）、静音 Chrome `--local-engine-only`（新增无 DeepSeek/Gemini API Key 完整字幕会话与 Overlay 渲染、语言包就绪/下载中→就绪自动恢复/不可用/引擎异常及零云端请求验证）；真实 YouTube 观看页（`bQsYj3cHgag`）在无登录/无 PO Token 临时档案中已实测 `Translator`/`LanguageDetector` 可用性（`ja->zh-CN` 为 `downloadable`）及日语自动生成轨道识别，但 `/api/timedtext` 仍返回空响应（`NATIVE_CAPTURE_EMPTY`），已登录真实 Chrome 中的实站端到端字幕翻译与真实语言包下载待用户人工验收。

2026-12-03 · 字幕面板定位对齐 YouTube 原生行为：修复 [player-panel-host.js](../src/content/player-panel-host.js) 原先挂在 `document.body` 下以 `position: fixed` 和视口裁剪矩形计算位置与高度导致页面滚动时面板顶边贴视口、高度被压缩及在 `160×125` 阈值处提前关闭的问题；现对齐真实 YouTube 原生 `.ytp-settings-menu` 机制，直接挂载于 `#movie_player` 内使用 `position: absolute; z-index: 2300`，以播放器实际尺寸计算宽度/最大高度与控制栏底边距，部分滚出视口时自然裁切且相对坐标零偏移，仅在播放器缺失、归零或完全离开视口时自动关闭（返回不重开），并在播放器重建时清理重复宿主节点。已验证：`node tests/player-panel-host-tests.js`、`bash scripts/verify-fast.sh`、静音 Chrome `--player-subtitle-only` 及真实 YouTube（`bQsYj3cHgag`）普通/剧院/缩放/滚动/完全离视口/点击外部/SPA 切换实测与截图（滚动全程相对偏移 0.00 px）；全屏实站最终可见帧与长子菜单实站滚动待人工在有界面 Chrome 中复核。

2026-12-03 · 字幕本地翻译语言包触发修复：在 [service-worker.js](../src/background/service-worker.js) `apiAttempt` 中为 `chrome-local-translator` 统一放行 `allowDownload: true`（由内容端 [chrome-local-executor.js](../src/content/chrome-local-executor.js) 继续以 `navigator.userActivation?.isActive` 保护实际下载），修复默认模型切换为本地翻译后未下载语言包时字幕自动翻译直接报 `LOCAL_LANGUAGE_PACK_REQUIRED` 的问题。已验证：`bash scripts/verify-fast.sh` 全量通过；真实 YouTube 观看页（`bQsYj3cHgag`）在无登录/无 PO Token 的临时 Chrome 档案中 `/api/timedtext` 返回空响应（`CAPTION_EMPTY_RESPONSE`），实站完整字幕翻译与本地语言包下载待用户在已登录真实 Chrome 中验收。

2026-12-03 · 字幕面板滚动关闭回归修复：修复 [player-panel-host.js](../src/content/player-panel-host.js) 在播放器滚出可视区域时仍回退至视口右下角悬浮显示并遮挡页面悬浮翻译按钮的问题；现当 `#movie_player` 缺失或滚出可视区时自动关闭面板（滚动返回不自动重开，不影响运行中的字幕翻译）。已验证：`node tests/player-panel-host-tests.js`、`bash scripts/verify-fast.sh`、静音 Chrome `--player-subtitle-only` 及真实 YouTube 观看页（`bQsYj3cHgag`）滚动至评论区自动关闭与返回不重开。

2026-11-19 · 主要模块化重构已完成，进入维护、UI 优化、Bug 修复与功能迭代阶段。后台场景处理器、共享请求协调器及字幕缓存适配器已独立，前端已分离播放器面板宿主和字幕会话；当前以实际代码和[接口约定](CONTRACTS.md) 为准，入口与测试见[项目地图](PROJECT_MAP.md)。

此前完成的 2.2B-2 将 SRT 资格、模式、文件命名与异步归属收口到 `SubtitleSession.exportOriginal/exportTranslated`；content 仅转发消息，Controller 负责导出补齐，Exporter 负责 SRT 编码。播放同步仍由 Controller/Overlay 各自负责，会话仅协调需求和生命周期。未改变既有 CC、时间轴、Cue ID、缓存身份及消息协议；详细接口不在本页重复维护。

长期开发规则及提交前文档影响检查见根目录 `AGENTS.md`，专项检查范围见[文档一致性检查](PROJECT_MAP.md#文档一致性检查)。新需求按授权范围进入迭代，不自动启动下一轮重构。

## 默认配置统一优化（2026-12-03）

- **默认模型统一**：将全局 `modelId`、发送前 `commentComposerModelId`、`liveChatEffectiveModel` 缺省回退及前后台默认常量（[constants.js](../src/shared/constants.js)、[settings.js](../src/background/settings.js)、[service-worker.js](../src/background/service-worker.js)、[settings.js](../src/settings/settings.js)、[legacy-settings.js](../src/settings/legacy-settings.js)、[content.js](../src/content/content.js)、[translation-controller.js](../src/content/translation-controller.js)）统一设为 `chrome-local-translator`（`liveChatReceiveModelId` 原即默认 `chrome-local-translator`）。无云端 API Key 时本地翻译不被凭据校验阻断，且保留已有用户配置与云端凭据校验。
- **默认显示模式与原生按钮**：将 `DEFAULT_COMMENT_SETTINGS.commentDisplayMode` 与 `DEFAULT_POST_SETTINGS.postDisplayMode` 默认改为 `"replace"`，将 `DEFAULT_COMMENT_SETTINGS.hideNativeCommentTranslation` 默认改为 `true`；同步修复后台 `getCommentSettings` / `getPostSettings` 的缺省/非法值回退以及新旧设置页 `storage.onChanged` 中 `"below"` 广播被误覆盖为默认值的逻辑。字幕 `bilingual` 保持默认 `false`（仅显示译文）；其余场景（标题、简介、频道名称/说明、直播接收、原生面板）均已采用原位替换/覆盖，发送前草稿保留现有预览与替换流程。
- **设置页下拉选项保护**：修复新旧设置页 `commentComposerModel` 直接复用 `defaults.commentComposerModelId` 导致切换默认值后丢失 DeepSeek 选项并重复添加 Chrome 本地翻译的问题，改回显式添加 `DEEPSEEK_MODEL_ID`。
- **已验证**：`bash scripts/verify-fast.sh` 全量通过（含 `tests/background-settings-tests.js` 与 `tests/message-routing-tests.js` 新增的无 API Key 本地默认、覆盖模式、隐藏原生按钮、用户配置保留及非法值回退回归）。Chrome 模拟套件未运行；全新安装加载及真实 YouTube 各场景视觉与本地语言包翻译待人工实站验收。

## 独立源码发布准备（2026-12-03）

- 独立源码的维护导航改为指向现有合同与状态文档。README 描述当前设置入口、开发检查、安全扫描与打包方式。
- 发布工具验证独立 Git 仓库完整性，并继续扫描工作区、Git 对象和 ZIP。一次性、无提交的测试仓库已使用正式命令完成打包。测试凭据在运行时生成，发布扫描规则沿用原值。
- 已核对 24px 与 40px 翻译图标的 Google Material Symbols 来源。来源、修改及品牌矢量稿用途见[图标说明](../icons/SOURCES.md)。项目级许可证与真实 YouTube 验收待确认。
- 接管复验：`bash scripts/verify-fast.sh`、`node scripts/check-docs.test.js`、`python3 scripts/release.py --files` 及临时独立 Git 仓库打包与凭据拦截验证通过；已同步 [title-detection-browser-tests.mjs](../tests/title-detection-browser-tests.mjs) 中 `openSourcePage`、设置页 v5 `.setting-card`/`.cache-progress` 高度与移除 `#subtitlePreview`/`scene`/`.status-row` 的过时断言，并修复 `panelVisible()` 就绪判定；完整 Chrome 套件运行至 `tests/comment-composer-browser-tests.mjs:1081`（既有 `8.05 !== 8` 行数断言，见下文记录）停止，专项 `--channel-home-posts-only`、`--live-chat-prompt-only`、`--community-comment-editor-only`、`--extension-entry-only`、`--miniplayer-subtitle-only` 通过。

## 字幕来源面板（2026-12-03）

- 字幕来源列表以实测五条轨道为上限，随播放器可用空间收缩。固定区域超出视口时可滚动整个面板。进入时定位当前轨道，轮询保留浏览位置。
- 在 48 条真实 YouTube 字幕轨道上测得宽屏、影院、全屏及 125% 页面缩放下列表为五行，窄视口时列表继续收缩，极小视口使用整面板滚动。用真实页面的 Chrome 滚轮输入验证了列表滚动、边界不传递给网页及轮询不回跳。实机触控板、滚动条拖拽及最终视觉待复验。
- 隔离副本的 `bash scripts/verify-fast.sh` 通过，`--format` 的 47 处全仓告警均可在原基线复现。静音 Chrome 播放器专项最终通过。较早一轮的后段样式页宽度断言超时，原基线复现了相同超时。

## 字幕字体管理（2026-12-03）

- 字体管理与样式选择共用扩展本地字体目录。文楷按需下载，自定义字体支持导入、重命名和删除。当时圆体尚待可信下载地址，现已接入上方固定 Release。快速门禁、静音 Chrome 字体与播放器专项通过。文楷在预授予下载域名的 Chrome 测试副本中完成真实下载。源码与验收范围见 [实施归档](plans/archive/subtitle-fonts.md)。

## 新版设置页外观（2026-12-03）

- 独立设置页使用双色分区和无外框分组卡片，保留行间分隔线及系统主题跟随。外壳随窗口与宽度偏好在 12–20 CSS px 间变化，低于 600 CSS px 时贴合视口。低于 400 CSS px 时继续使用折叠菜单和文档滚动。
- `bash scripts/verify-fast.sh` 和静音 Chrome `--extension-entry-only` 通过。已在实际扩展设置页采集宽屏浅色、宽屏深色、普通与窄窗口截图，待用户最终视觉验收。

## 新版设置页宽度（2026-12-03）

- 通用页支持实时调整并保存整体宽度，范围 800–1400 CSS px，默认 1000；窄屏继续按视口适配。`bash scripts/verify-fast.sh` 和静音 Chrome `--extension-entry-only` 通过；最终视觉由用户验收。

## 频道名称翻译提示词更新（2026-12-02）

- 更新 [channel-name-translation.js](../src/background/channel-name-translation.js) 提示词并递增 `promptVersion` 至 `2`（使旧提示词下的未翻译缓存自然失效），按频道名称实际语言含义自然翻译普通词语、短语、完整句子及省略空格/标点/特殊排版名称；专有名词优先使用广泛认可译名并在无可靠译名时保留或适当音译，混合名称保留/规范翻译专有名词并翻译其余内容，保持既有 JSON 输出格式与校验。
- 已验证：`bash scripts/verify-fast.sh` 通过。真实模型译文质量待实站验收。

## 频道首页社区帖子翻译适配（2026-12-02）

- 在 [utils.js](../src/shared/utils.js) 新增 `communityPostRoute`，将频道首页（`/@...`、`/@.../featured`、`/channel/...`、`/c/...`、`/user/...`，排除 `?lb` 及 `/videos` 等其他频道标签页）纳入现有社区帖子路由识别、悬浮按钮分发（[page-translation-button.js](../src/content/page-translation-button.js)，非独立社区页无新帖子时不误报「没有新的帖子正文译文」）及后台 `LOOKUP_COMMUNITY_POSTS` / `TRANSLATE_COMMUNITY_POST` 最小授权范围（[service-worker.js](../src/background/service-worker.js)）。
- 在 [community-post-translation.js](../src/content/community-post-translation.js) 复用既有 `ytd-post-renderer` / `#home-content-text` 识别、截断预览隔离（`"post-snippet"`）与完整正文跨页共享缓存（`"post"`），并补充可见正文节点校验与横向视口优先级；频道首页卡片在 `syncView()` 中强制采用原位覆盖译文并移除 `.ytt-post-translation` 容器（不受 `postDisplayMode` 影响、无切换按钮及占位、保留 `edits` 原文快照、继承原生卡片尺寸与截断避免遮挡底部操作栏），独立帖子标签页与帖子详情页保持原有显示模式及查看原文功能。
- 已验证：`bash scripts/verify-fast.sh`（含 `tests/message-routing-tests.js` 频道首页授权与非首页拒绝回归）及静音 Chrome `--channel-home-posts-only`、`--search-results-only` 通过（覆盖 `below`/`replace` 双设置下频道首页纯译文覆盖与零按钮占位、长译文 2 行截断与卡片高度不变、窄宽适配、底部操作栏零重叠、切换显示模式零重复请求、独立帖子页双语保留、帖子详情页查看原文、截断隔离、缓存共享、动态追加、SPA 往返与视频静音）。真实 YouTube 频道首页实站视觉与交互待用户验收。

## 原生迷你播放器字幕（2026-12-02）

- 同一视频在 Watch 与迷你播放器之间延续字幕会话、已译缓存和节省 Token 调度；同节点换片按实际 ID 作废旧会话，关闭后清理 Overlay 及会话资源。Worker 按活动文档及实时播放器身份复核非 Watch 的字幕请求。
- 用户实站记录验证了故障基线：约 400 × 225 CSS px 的可见迷你态继续使用原视频节点和开启的原生 CC，但 Overlay 消失。换片及关闭仍可能复用节点。修复后的实站字幕和控件布局待人工验收。
- 快速门禁及静音 Chrome `--miniplayer-subtitle-only` 通过。Chrome 专项以合成 YouTube 页面、字幕和模型响应验证会话延续、SPA、跳转、换片、回退、缓存和关闭。活动文档授权、后台标签页及过期结果另有 Node 回归。见[实施归档](plans/archive/miniplayer-subtitles.md)。
- 动态缩放使用 Watch 有效画面及字幕盒为基准，按迷你画面的宽高比例整体缩放。Node Overlay 专项及静音 Chrome `--miniplayer-subtitle-layout-only` 通过。用同一句双语字幕测量普通和影院基准、多种迷你尺寸、零尺寸过渡、CSS 和页面缩放、同节点换纵向视频、反复往返与全屏。修复后的真实 YouTube 视觉比例待人工验收。
- 位置与闪烁修复：按 Watch 的实际视频画面映射字幕盒中心，仅在画面边界和可见控件冲突时约束。迷你态无效布局保持隐藏；测量期间保留已提交的缩放，统一更新尺寸、位置和显隐。静音布局夹具复现了旧版位置偏高和零尺寸时取消缩放，并验证了修复后的单语／双语 Cue、外观更新、回退、节点重建和反复往返。真实 YouTube 视觉待复验。

## 云端翻译专有名词规则（2026-12-01）

- DeepSeek 和 Gemini 新生成的译文使用统一的专有名词忠实规则。Node 模拟请求检查两家服务商的系统提示词，真实模型的译文质量待验证。

## 标题及关联简介显示模式精简（第一阶段，2026-11-30）

- 取消全部视频/播放列表/Mix/Shorts 卡片标题、Watch 主标题与右侧推荐、搜索结果视频/频道名称与简介预览以及播放列表折叠简介与原生弹层的下方双显模式，统一为原位替换并保留「查看原文 / 查看译文（或显示译文）」本地切换与原文备份恢复。
- 正式退役 `titleReplaceOriginal`、`titleReplaceSidebar`，从 `DEFAULT_TITLE_SETTINGS`、`GET_VIDEO_TITLE_SETTINGS`、新版 `settings.html`/`settings.js`、旧版 `legacy-settings.html`/`legacy-settings.js` 与 `ui-language.js` 清理对应控件、文案和传播链；在 `service-worker.js` `onInstalled`/`onStartup` 迁移中安全移除历史键，无论历史值为 `true`/`false`/缺失/非法值均统一采用原位替换且不影响其他设置。
- 删除已无消费者的 `.ytt-video-title-translation` CSS、`syncLineStyle`、`syncMode`、`replacesOriginal` 及四处下方追加行渲染分支；保留 `commentDisplayMode`、`postDisplayMode`、`bilingual`、全部启用开关及 `button.ytt-video-title-original-toggle` 共享样式。
- 已验证：`bash scripts/verify-fast.sh` 全量通过；静音 Chrome `--playlist-description-only`、`--search-results-only`、`--shorts-list-titles-only`、`--radio-title-only`、`--description-only`、`--shorts-description-only`、`--shorts-comments-only`、`--player-subtitle-only` 通过。真实 YouTube 各页面视觉密度、按钮落点与交互待人工实站验收。

## 第一阶段显示模式遗留问题（2026-12-01）

- 字幕来源二级菜单（2026-12-02）：修复 [panel.js](../src/panel/panel.js) 在 `source` 视图受 `max-height: 100vh` 约束时直接上报 `getBoundingClientRect().height` 导致宿主高度卡在旧值（如加载/空状态紧凑高度）并裁切轨道文字的问题；现补回被裁切的轨道滚动区与视图溢出高度，并为 `.source-track-row` 增加 `flex: none` 防止单行压缩。已验证：`bash scripts/verify-fast.sh` 及静音 Chrome `--player-subtitle-only`（新增空状态紧凑高度过渡至单条「韩语（自动生成）」轨道完整显示与 13 条轨道滚动零重叠校验）。真实 YouTube 实机视觉待人工验收。
- 全屏播放器左上角标题（2026-12-02）：三次修复经静音 Chrome 真实 YouTube 完整链路诊断确认，现代播放器将标题包在 `yt-player-overlay-video-details-renderer[role="button"]` 内导致 `titleNodes()` 按外层 `[role='button']` 过滤掉全部文本节点；现将 `#movie_player .ytp-fullscreen-metadata` 纳入 `titleNodes()` 外层按钮豁免范围，复用主标题译文与缓存直接原位替换，无切换按钮且零额外请求。已验证：真实 YouTube 静音 Chrome（本地模拟模型回包）实测 DOM 文本替换 + `bash scripts/verify-fast.sh`（含 `tests/title-detector-tests.js` 带 `role="button"` 外层回归）。真实付费 API 与人工视觉待验收。
- 播放列表收起状态（2026-12-02）：按真实 YouTube DOM（`h3#next-video-title > span#next-label + yt-formatted-string`）匹配下一视频标题节点，并在随机播放、循环回到首项或跳过不可用视频时按非当前播放队列行精确核验 `videoId` 与原文；保留已验收的播放列表名称替换及收起区零占位隐藏切换按钮逻辑。已验证：真实 YouTube 静音 Chrome（本地模拟模型回包）实测收起态 `#next-video-title yt-formatted-string` 译文替换与零切换按钮 + `bash scripts/verify-fast.sh`（含 `tests/title-detector-tests.js` 顺播/循环/初始收起回归）。真实付费 API 与人工视觉待验收。
- 迷你播放器播放列表名称（2026-12-02）：在 [page-bridge.js](../src/injected/page-bridge.js) 的 `ytt-miniplayer-title-response` 补充可选校验后的 `playlistId`（来自 `#movie_player.getPlaylistId()` 或 `getVideoData().list`），在 [title-detector.js](../src/content/title-detector.js) 新增 `miniplayer-playlist` 检测匹配 `ytd-miniplayer-info-bar.ytdMiniplayerInfoBarHasPlaylistData .ytdMiniplayerInfoBarSubtitle .ytdMiniplayerInfoBarSubtitleText`（并回退核对 `[within-miniplayer]` 队列行一致的 `list` 参数；非播放列表频道副标题跳过），直接原位替换且无切换按钮、复用播放列表缓存，保留既有迷你播放器当前标题与展开队列逻辑。已验证：`bash scripts/verify-fast.sh`（含 `tests/title-detector-tests.js` 迷你播放器播放列表名称与频道副标题隔离回归）及静音 Chrome `--miniplayer-titles-only`。真实 YouTube 迷你播放器视觉与交互待人工验收。

- 频道首页及观看记录现通过既有 Shorts 标题检测分支处理候选卡片，共用标题批次及缓存。静音 Chrome `--history-titles-only` 通过，覆盖混排批次、刷新缓存及 SPA 动态挂载。真实 YouTube 卡片结构、视觉及交互待人工复验。
- 搜索结果社区帖子始终原位显示译文，保留原文切换。频道社区和帖子详情继续采用全局帖子显示设置。静音 Chrome `--search-results-only` 通过，涵盖两种设置、缓存刷新、链接、原生按钮及 SPA 往返。真实 YouTube 长文、原生折叠及操作栏待验收。
- 依据用户采集的 `/feed/playlists` 实站 DOM 和切换快照，适配迷你播放器当前标题及队列标题。静音 Chrome `--miniplayer-titles-only` 覆盖非 Watch 识别、同视频去重、不同步换片、迟到响应、缓存、关闭及普通 Watch 推荐与播放列表。修复后的真实 YouTube 显示与原生交互、无队列单视频结构待人工验收。见[专项计划](plans/phase-one-display-regressions.md)。
- YTT-04 补修队列滚动后译文丢失。静音 Chrome 专项复现旧版裁剪区原文回写后译文未恢复，覆盖修复后的双向滚动、重建、复用、收起及刷新后的纯缓存恢复。真实 YouTube 滚动待人工验收。
- YTT-04-R2 在现有观察器回调中恢复新插入队列行的热缓存译文。静音 Chrome 专项在基线的微任务和首帧采样都读到原文，修复后连续三次重建的两处采样都读到正确译文，身份不匹配的标题保持原文。真实 YouTube 屏幕绘制待人工验收。
- YTT-05 按用户提供的观看记录 DOM 将原文切换按钮移到标题横排与视频元数据之间。静音 Chrome `--history-titles-only` 在 560、764 和 1120 px 合成视口验证标题宽度及菜单位置不变，并验证切换、重复翻译、刷新缓存、节点复用和 SPA 清理。真实页面含浏览器侧栏的布局待人工验收。
- YTT-06 修复首页部分 Shorts 标题漏译：实站采集确认 YouTube 首页 `ytm-shorts-lockup-view-model-v2` 卡片的 `overlayMetadata.primaryText.content`、`a[title]` 与 DOM 文本均可能由服务端直接截断为 `…` 结尾（或原标题自带省略号），此前 `shortsOriginalText()` 在找不到更长无省略号 `title` 属性时返回空串并在检测阶段静默丢弃卡片。现改为依次检查 `element` / `a[href]` / `h3` 的可靠完整 `title` 属性，首页无更长完整属性且省略号前非空时回退使用可见文本（缓存键含精确原文，不污染完整标题缓存；纯省略号仍跳过），非首页路由保持原护栏。已验证：`bash scripts/verify-fast.sh`、静音 Chrome `--shorts-list-titles-only` / `--search-results-only` 及静音 Chrome 真实 YouTube 首页（本地模拟模型回包，10/10 Shorts 识别含 4/4 `…` 截断韩语卡、原译切换、零重挂与刷新零请求缓存恢复）。真实付费 API 翻译质量与实站人工验收待用户执行。

## 播放列表简介与共用切换（2026-11-30）

- 频道首页的播放列表模块与独立详情页可直接翻译已加载的简介。每个渲染单元共用一个原文切换按钮，标题、简介与原生弹层沿用共同显示意图。折叠预览可以先翻译，用户打开原生弹层时按当前身份补齐全文。导航、刷新与节点重建只自动读取已有缓存。
- 静音 Chrome 专项覆盖折叠翻译、共用切换、两种显示模式、标题或简介单独成功、节点重建、缓存恢复与 SPA 取消。搜索结果页共用切换回归通过。用本地模拟模型响应在真实 TED 频道首页和 TED Intersections 详情页核对了按钮位置、原生截断和弹层开关，以及右侧视频标题按钮。最终视觉与真实模型翻译由用户验收。

## 播放器字幕定位与安全区（2026-11-30）

- YTT 字幕及非默认位置的原生字幕改用播放器内框定位，包含视频画面外的黑边。四边目标间距为 4 CSS px，现有坐标和存储版本继续使用。正常换行仍按有效画面宽度的 96% 排版。
- Node 覆盖 923 px 内高、66 px 字幕盒和 Y = 100% 时顶边 853 px。静音 Chrome 合成夹具覆盖黑边落点、四角与居中、双语换行和整盒缩放、控制栏显隐、普通/影院尺寸/全屏、原生回退及保存恢复。修复后的真实 YouTube 视觉效果待验收。

## 发送前翻译两级自定义指令（2026-11-29）

- **全局自定义指令**：启用 [settings.html](../src/settings/settings.html)「内容翻译 → 发送翻译 → 自定义翻译指令」多行文本框（`#composerCustomPrompt`，移除「暂未开发」字样），接入 [settings.js](../src/settings/settings.js) 自动保存至 `chrome.storage.local` 的 `composerCustomPrompt`（默认 `""`，最长 `1000` 字符，经 `YTT.Constants.normalizeComposerCustomPrompt` 规范化），四语词条同步更新于 [ui-language.js](../src/shared/ui-language.js)。
- **单次自定义指令与本地翻译隐藏**：在 [draft-composer.js](../src/content/draft-composer.js) 新增公共 `createCustomPromptControl` 与本地 Lucide `pen-line` SVG；分别在 [comment-composer-translation.js](../src/content/comment-composer-translation.js) 与 [live-chat-translation.js](../src/content/live-chat-translation.js) 目标语言选择器右侧挂载无背景 Pen Line 图标（非空已保存显示亮蓝 `#065FD4` / `#3EA6FF`，无角标或文字提示），正文与操作栏之间原位展开无取消/保存按钮的输入框（深浅主题均保持常态的浅淡单层边框，焦点以轻微底色反馈），点击空白或再次点击图标时保存并收起，点击「翻译」时保存并保持展开。单次指令仅存编辑器实例内存，初始空正文预设、重试及替换/恢复期间保留，非空正文清空、发送、取消、销毁或导航后清除。当实际有效模型（含 `follow-global`）为 `chrome-local-translator` 时隐藏入口、收起编辑区并保留内存指令，切回云端恢复。
- **后台分离与多模型适配**：`GET_COMMENT_COMPOSER_LANGUAGE` 统一返回 `engine`；`TRANSLATE_COMMENT_DRAFT` 与 `TRANSLATE_CHAT_DRAFT` 白名单放行可选 `customPrompt`。[composer-draft.js](../src/background/composer-draft.js) 与 [service-worker.js](../src/background/service-worker.js) `requestComment` 仅在支持自定义指令的云端模型（DeepSeek / Gemini）下以 `<global_translation_instruction>` / `<once_translation_instruction>` 结构化注入 `systemPrompt`（内置边界不可覆盖，单次优先于冲突全局要求），无指令时保持原提示词不变，`userPrompt` 仅含待翻译正文；Chrome 本地翻译与非草稿场景完全隔离。
- **已验证**：`bash scripts/verify-fast.sh`（含 `ui-source-tests.js`、`comment-composer-tests.js`、`message-routing-tests.js`、`gemini-phase-two-tests.js` 及全部 28 个独立 Node 测试、文档/架构/空白检查）通过；静音 Chrome `--extension-entry-only` 通过；静音 Chrome `--comment-composer-only` 中 `comment-composer-browser-tests.mjs` 全量通过，随后在 `live-chat-browser-tests.mjs` 既有 `checkButtonGeometry` 处超时（`--live-chat-draft-only` 同处超时，非本次改动引入）。
- **评论及回复布局复修**：以原生下划线底边及首个可见的下方内容或操作控件顶部居中指令框，保留原布局高度。评论铅笔连同 28×28 px 热区左移 2 px，图形再左移 4 px。静音 Chrome 评论专项子夹具通过，覆盖操作栏内边距、Shadow DOM 插槽、深浅色焦点边框、修复前后展开态坐标对照及点击外保存。组合专项仍在直播 `checkButtonGeometry` 超时。
- **展开指令与译文同时显示**：用户已确认实站两个收起状态。展开且有译文时，改用首行可见译文字形上沿定位指令框，无译文时沿用操作控件上沿。静音 Chrome `--comment-editor-only` 覆盖普通评论与回复的四种状态。双展开时上下间距分别为 4.00 / 3.98 px 和 3.72 / 3.72 px，译文、操作栏与编辑区高度和同状态对照一致，收起后恢复各自的布局。
- **局部视觉统一**：评论及回复的指令框始终使用各主题原聚焦底色，空值、非空、聚焦和失焦共用原单层边框。译文末尾复制状态继承译文字体并对齐基线，前置间距仍为 5.4 px。静音 Chrome `--comment-editor-only` 验证四态。同一回复夹具无译文时上下各 8.00 px，有译文时上下各 3.72 px。两态下方可见参照不同，在固定外部边界和输入框高度时无法兼得态内等距和跨态等距，因此保留各态等距布局。
- **未验证**：本轮真实 YouTube 展开态复验、直播聊天实站交互及 DeepSeek/Gemini 真实付费 API 翻译质量。

## 发送前翻译单击、填入与恢复（2026-11-29）

- 静音 Chrome 的原生鼠标按下和释放复现旧版首击收起指令框且零请求。修复后，首次点击保留展开并用最新单次指令发送一次 Mock 请求。直播专项同时覆盖原生表情和已有替换、恢复流程。
- 评论编辑器以同一按钮完成翻译、填入及恢复。原生正文、换行及图片表情在恢复后核验一致。模拟部分填入、部分恢复均回滚至操作前正文，用户手动编辑后清除过期快照。复制反馈跟在译文末尾，剪贴板失败仍可填入。
- 静音 Chrome `--comment-editor-only`、`--community-comment-editor-only` 和 `--live-chat-prompt-only` 通过。评论覆盖四态间距、深浅主题、剪贴板失败、全局指令通知、引擎切换和晚到响应。直播既有几何套件未重跑。真实 YouTube 原生编辑器和付费模型未实测。

## 直播聊天发送前操作栏统一（2026-11-29）

- 直播与评论及回复共用语言选择器的 DOM、透明原生 `select` 和视觉样式。两处各自保存目标语言。直播现有布局同步以原生爱心按钮的实测中心定位底部主操作，并按可用宽度为较长文案换行。
- 静音 Chrome `--live-chat-prompt-only` 通过。376 CSS px 夹具中，爱心中心为 349 CSS px，原翻译按钮中心为 357 CSS px。修复后，四种界面语言及翻译、替换、恢复状态的主按钮中心均为 349 CSS px。覆盖深浅色、下拉悬停、原生键盘选择、独立语言记忆、单次指令、替换及恢复。
- `bash scripts/verify-fast.sh` 通过。`--comment-editor-only` 的长译文行数断言在工作区及保留手动 CSS 的原 HEAD 副本同样收到 8.05 行（预期 8）。真实 YouTube 登录态视觉验收待复核。

## 直播聊天发送前译文布局（2026-11-29）

- 译文移至操作栏上方，与评论共用译文末尾的复制反馈组件。直播点击反馈可再次复制当前译文，剪贴板失败仍可重试。右侧主操作优先与可见的原生发送按钮同轴，其次与原生爱心同轴。
- 静音 Chrome 合成夹具宽 376 CSS px、英文界面、爱心可见时，原空态高 95.69 CSS px。增加经确认的 12.84 CSS px 一行预留后，空态和单行态均高 108.53，输入框顶边均为 236，操作栏顶边均为 288.84。三行折叠预览使发送区增至 167.22，清除后恢复。提示词展开时，空态和单行态均为 170.53，提示词顶边均为 270。
- `--live-chat-prompt-only` 测量四种界面语言、翻译、替换、恢复、深浅色与窄宽。爱心中心为 349，发送按钮中心在 376 和 320 CSS px 宽下分别为 337.32 和 281.32，上下按钮中心差低于 0.02 CSS px。复制成功、失败后重试及再次复制均按预期执行。
- 静音 Chrome `--community-comment-editor-only` 通过；`--comment-editor-only` 在既有长译文行数断言处停止，实测仍为 8.05 行（预期 8）。真实 YouTube 登录态布局与剪贴板待验收。

## 原生设置切换至 YTT 菜单节奏修复（2026-11-29）

- 基于真实 YouTube 全屏（894×923px）双菜单同步采样（原生 → YTT 约 32ms、YTT → 原生约 123ms，零重叠、YTT 首次可见 360×421px）及用户满意的 70ms 临时实验，在 [player-panel-host.js](../src/content/player-panel-host.js) 中仅针对「原生设置菜单 → YTT 字幕翻译菜单」切换路径，在原生外框实际隐藏且 YTT 后台尺寸准备完成后引入 70ms 视觉显示间隔（`NATIVE_SWITCH_REVEAL_DELAY_MS = 70`）。
- 70ms 等待期间宿主保持 `visibility: hidden` 与 `inert = true`，不拦截鼠标操作也不提前触发焦点或可见回调；普通独立打开 YTT 与 YTT → 原生设置反向切换保持原有零额外延迟；快速交替点击、Esc、外部关闭、点击原生设置按钮、SPA 导航、`pagehide` 及 `destroy()` 均立即取消待显定时器并按 `layoutSession` 隔离过期回调。
- 已验证：`bash scripts/verify-fast.sh`（含扩展后的 `tests/player-panel-host-tests.js` 覆盖冷/热切换 70ms、等待期 Resize 不重复计时、独立打开零延迟及各类取消路径）与静音 Chrome `--player-subtitle-only`（1100×900、894×923 与 1083×923 全屏下原生 → YTT 间隔均测得约 100ms 且间隔帧全程 `inert = true`、零重叠，独立打开与反向切换不变，等待期中途点击原生设置按钮取消回归通过）。真实 YouTube 站内最终体感验收待用户执行。

## 原生设置菜单首次可见尺寸（2026-11-29）

- 用户提供的 136 条实站 rAF 记录覆盖普通播放模式 8 次打开，错误尺寸在非零透明度时可见，尺寸修正时间集中在 115–119ms。7 次完整关闭的尺寸稳定。实站记录没有 ARIA 字段，也没有全屏样本。
- 合成夹具在整个淡入期间保留 8 项、400px 自然内容，原生内联 367×330，透明度过渡 100ms，并模拟迟到的可访问状态和淡入中的样式更新。旧版在约 33ms 以 367×330、透明度 0.166 首次出现，共有 6 个错误尺寸的非零透明度采样，透明度从 0.666 回落到 0.332。约 133ms 才测得 360×397。
- 修复后约 16ms 在透明度 0 时已准备 360×397，约 33ms 首个非零透明度采样仍为 360×397，错误尺寸采样为 0，淡入单调，关闭前末帧保持 360×397，透明度归零后释放覆盖。尺寸来自内容测量与既有可用高度限制。夹具 rAF 读取计算样式和布局，真实屏幕合成结果待用户复验。
- 静音 Chrome `--youtube-interface-only`、`--player-subtitle-only` 及 `bash scripts/verify-fast.sh` 通过。全屏、快速开关、子页、SPA 和互斥属于合成回归。附加格式命令的离线 npm 索引缺失，本机 Prettier 3.9.10 用于检查本次改动。

## 播放器菜单实站验收失败专项修复（2026-11-29）

- 静音 Chrome `--youtube-interface-only` 合成基线重现 152px 字幕摘要在 360px 菜单内只有 101px 可用。修复后同一夹具字幕和画质摘要分别获得 182px、218px 可用空间，均完整显示。缩窄至 226px 时两个超长摘要均按溢出省略，原生式箭头槽保持 28px，开关保持 40px 宽。子菜单及滚动回归通过。实站摘要 DOM、箭头样式及语言变体待人工验收。
- 旧版合成对照记录到三种生命周期问题：普通模式原生菜单关闭时从 360×416 跳到 247×114 后隐藏。894×923 全屏中，原生一级菜单先出现 247×114 的旧子页外框，YTT 冷启动先出现 360×360 临时外框。点击文 A 时旧版还有原生与 YTT 同时可见的帧。
- 原生菜单现于绘制前选择就绪的面板，关闭时保留最后一次有效尺寸，实际隐藏后释放约束。YTT 以当前会话和视口宽度核对含配置提示的自然高度，等原生实际退出后显示，随后聚焦。样式和业务设计沿用现有约定。
- 修复后，普通 1100×900 夹具的原生一级菜单首帧和关闭前末帧均为 360×416。两种全屏尺寸（894×923、1083×923）均为 360×496，后者另覆盖仅通过 CSS 淡出结束关闭。YTT 有配置提示时首末帧均为 360×452，无提示时测得 360×421。双向切换没有重叠帧，快速交替以最后操作为准。复验 226px 收窄与 360px 恢复、两种菜单子页、SPA 换视频后重开、Esc、快捷键、焦点及静音。
- `bash scripts/verify-fast.sh` 和静音 Chrome `--player-subtitle-only`、`--youtube-interface-only` 通过。附加格式门禁的 npm 离线索引缺失，直接调用本机 Prettier 3.9.10 得到与前一提交一致的 44 个既有警告文件。真实 YouTube 的首末帧、关闭动画、焦点和菜单结构变体待用户人工验收。
- [实施计划及逐帧记录](plans/archive/player-menu-real-site-regressions.md)。

## 播放器一级菜单尺寸与视觉校准（2026-11-29）

- YTT 与 YouTube 原生设置一级菜单共用 360 CSS px 宽度目标和可见空间约束。YTT 宿主区分各视图并拒绝旧会话与旧序号的尺寸报告。原生菜单沿用高度同步和活跃面板识别。详细规则及行高、图标和底部区参数见[播放器面板宿主](CONTRACTS.md#播放器设置面板宿主21)。
- `bash scripts/verify-fast.sh`、静音 Chrome `--player-subtitle-only` 和 `--youtube-interface-only` 通过。Node 重现 894 × 923 和 1083 × 923 全屏下均为 360px，并验证极窄范围、视图切换及重开/重载时的旧尺寸报告。Chrome 合成页面两种一级菜单均为 360px，在 250px 播放器中收窄至 226px，再恢复至 360px。YTT 六行各 48px，六个图标均为 24 × 24px，图标和文字起点为 16px 和 64px，开关 40 × 24px，三个底部按钮各 33px。开启配置提示的夹具中 YTT 自然高度约 451.2px。
- 合成截图可通过设置 `YTT_PLAYER_MENU_SCREENSHOT_DIR` 后执行上述两个专项生成。原生夹具使用示意图标和文字。真实 YouTube 的样式变体、图标视觉、原生动画和长语言摘要仍待实站人工核对。格式门禁的 npm 离线启动缺少包索引，本机 Prettier 3.9.10 检查报告 45 个既有文件警告，原始 HEAD 基线为 47 个。
- [实施计划归档](plans/archive/player-root-menu-calibration.md)。

## 开发者执行环境标识（2026-11-29）

- 扩展隔离世界、自有文档和 Worker 可读取冻结的 `YTT.debug.context()` 快照。主页面、聊天与回放按现有路由定位，MAIN 保持原有安全边界。播放器面板定位见 [开发者指南](../README.md#开发者执行环境定位)。
- 定向 Node、`bash scripts/verify-fast.sh` 和静音 Chrome `--debug-context-only`、`--player-subtitle-only` 通过。Chrome 158.0.8127.89 的有界面专项 `--debug-context-only --inspect-debug-context` 实测 Console 菜单可选中 `ytt-player-panel (panel.html)`，主页面与内嵌聊天仍分别显示 `YTT`。无头专项单独验证 CDP 归属、重开、SPA、刷新、全屏、聊天与回放。
- 既有 `--live-chat-header-only` 的草稿输入行高度断言（实际 42 px，期望 26 px）在原 HEAD 和本次改动中均失败。附加 Prettier 全仓检查的警告文件清单与原 HEAD 一致。真实 YouTube、其他 Chrome 版本及用户原始约 11 个上下文的逐项归属未验证。

## 普通 Watch 简介频道链接映射与反馈修复（2026-12-01）

- Watch 作者正文将有原生标记且身份一致的频道卡片与播放器正文中的受保护 handle 对齐。英文大小写、韩文 URL 编码、同正文多个卡片、挂载期间恢复及冲突拒绝由静音 Chrome 简介专项覆盖。
- 再次点击时按可见正文判断已有译文能否显示，挂载失败复用「暂时无法显示简介译文」且保留缓存。主动补齐的终态归属发起操作，过期反馈丢弃。标题的「无需翻译」「已跳过」继续独立统计。
- 真实 YouTube 配合本地模拟回包验证异常 BESTie（`IWzNzAvSDsY`）、正常 SBS Radio BESTie（`G0k1jkPWAmY`）、同频道 ITZY 彩领（`dFkn_jEWMpQ`）及 RESCENE（`4KDX8QhknBY`）。核心样本验证折叠和先展开首译、两态切换、原生收起与悬停帧、刷新及站内导航。已有译文时新增模型批次为 0。真实模型和其他 YouTube 卡片变体未验证。

## 普通 Watch 简介播放器全文与挂载（2026-11-29）

- 当前访问的播放器作者全文经页面桥读取，折叠态直接走完整任务与缓存。全文任务、缓存查找、挂载映射和显示意图各自保留状态。旧实站诊断中折叠时发出 1 次预览请求，展开后才发出 1 次全文请求，并记录 31 次原文恢复写入。
- 静音 Chrome 回放脱敏数据形状：4,730 字符全文、63 字符预览及完整截断序列。折叠时发出 1 次全文请求、0 次预览请求，5 个 Mock 模型批次。截断序列 9 次文本补写、0 次原文恢复，采集全程 38 次译文写入。刷新、SPA 回访和可验证旧缓存恢复均为零模型请求。回归覆盖富文本保护、展开正文渐进挂载、主动查看原文、失败反馈与挂载恢复。
- 静音 Chrome `--description-only`、`--shorts-description-only`、`--search-results-only` 和 `bash scripts/verify-fast.sh` 通过。真实 YouTube 长简介及原生悬停仍待用[专项诊断](../README.md#普通-watch-简介专项诊断)复采。本轮未调用付费 API。

## 普通 Watch 视频简介专项诊断（2026-11-29，初版基线）

- 普通 Watch 页可通过 YTT 扩展 Console 上下文启动会话并下载脱敏 JSON。报告关联生产来源、播放器对照、字符覆盖率、完整和预览身份、批次与缓存、提示任务、前端接纳和可见渲染。当前生产读取与报告字段见上节、[操作步骤](../README.md#普通-watch-简介专项诊断)和[诊断合同](CONTRACTS.md#普通-watch-简介专项诊断)。
- `bash scripts/verify-fast.sh` 与静音 Chrome `--description-only` 通过。合成测试实际下载并检查 JSON，验证预览成功提示时完整正文未发起、展开后的多批完整结果、缓存类型隔离、悬停、收起重展开和报告脱敏。Node 覆盖部分批次成功后整项校验失败及消息授权。真实 YouTube 样本和实际引擎端到端结果仍待用户完成一次采集。

## 普通 Watch 长视频简介展开后显示原文及闪烁修复（2026-11-29）

- **问题根因**：① `reconcile()` 在展开后首次读取到 `#expanded` 时即提前清空 `waitingFor = null`，若展开过渡期 YouTube/Polymer 渐进更新或重建 `#expanded`（导致 `view.source` 变更并触发 `cancelView()`），重建后的 `view` 失去主动翻译意图而仅执行缓存查询（未命中），导致完整长正文永久停留在原文；且当 `view` 已有在途纯缓存查询（`view.job`）时 `!view.job` 守卫阻断了主动续译。② `render(previewView)` 仅渲染隐藏的 `#attributed-snippet-text` 而不对齐渲染展开区 `#expanded` 前缀，导致展开等待完整分片期间已译开头立即闪回原文；同时 `renderControls()` 在展开态无条件回退到 `previewView`，导致完整正文仍为原文或翻译失败时右上角仍错误显示「查看简介原文」。③ `MutationObserver` 回调此前在展开查缓存路径经 `reconcile(false)` + `setTimeout(0)` 延迟触发查询。
- **修复内容**：① 在 [video-description-translation.js](../src/content/video-description-translation.js) 重构 `waitingFor` 完整翻译意图生命周期，仅在完整正文翻译成功、无可译内容、终态失败、切换视频/设置/清缓存时清空（预览完成、展开过渡期 `#expanded` 变更或纯查询被覆盖均保留意图），并新增 `previewView.attempted` 防止失败预览无限重试、`fullSource` 祖先隐藏判定及 `TRANSLATION_CACHE_CHANGED` 清理 `waitingFor`；② 新增 `activeWatchView()` 与 `alignedPreviewLimit()`，展开态仅在完整译文就绪或完整翻译进行中且前缀对齐时提供渲染与切换入口（完整翻译进行中稳定保持 `#expanded` 已译开头、尾部保留原文并在 `applyEntries` 中干净剥离尾部省略号，完整译文返回后单次原子更新全部正文；完整正文未译或失败时隐藏切换按钮，杜绝按钮与内容不一致）；③ `MutationObserver` 微任务内同步执行 `reconcile(true)` 即时恢复已有译文或发起完整正文缓存查询。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（全部独立 Node 入口、文档/架构/空白检查）及静音 Chrome `--description-only`（新增折叠预览 → 渐进展开 → 人为延迟多分片长正文完整翻译 → 中间帧稳定性与零开头闪回 → 缓存复展开零原文帧零新请求 → 翻译中切换原文保意图 → 失败隐藏按钮与观察器收敛专项用例）、`--shorts-description-only`、`--search-results-only` 全部通过；真实 YouTube 站内长视频简介实机效果待人工验收。

## 普通 Watch 视频简介显示状态与悬停稳定性修复（2026-11-29）

- **问题根因**：① 此前 `view` 与 `previewView` 各自持有 `showTranslation`，缺少按 `videoId` 统一的显示意图，且首次折叠态 `previewView` 在鼠标悬停简介区域触发原生 `#snippet` 瞬态重绘/截断微调时，会因 `reconcile()` 中的 `cancelPreview()` 被销毁，而微任务内同步调用的 `reconcile(false)` 不再重查缓存，导致悬停时持续显示原文或来回闪烁（展开一次后 `#expanded` 被填充转为 `view`，故不再受 `#snippet` 悬停影响）；② 同步 `reconcile(false)` 若在展开过渡期新建尚未查缓存的 `view`，此前未补触发 `schedule()`，且 `syncWatchControlsLayout` 会重复写入 `--ytt-description-actions-reserve`。
- **修复内容**：① 在 [video-description-translation.js](../src/content/video-description-translation.js) 建立按 `videoId` 统一的 `watchDisplay` 显示意图（`shouldShowWatchTranslation` / `ensureWatchDisplay` / `toggleWatchDisplay`），仅「查看简介原文 / 显示简介译文」按钮可变更用户意图，悬停、展开、收起、预览向完整过渡、缓存恢复与 DOM 重建均不覆盖；② `reconcile()` 在 `expander` 仍连接时不因瞬态空预览或前缀对齐的截断微调销毁 `previewView`，`render()` 对 `previewView` 也按对齐前缀渲染，并保证 `MutationObserver` 同步恢复后若存在未查缓存的新 `view`/`previewView` 立即补调度 `schedule()`；③ `syncWatchControlsLayout` 仅在值变化时更新 `--ytt-description-actions-reserve`。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh` 及静音 Chrome `--description-only`（新增首次折叠态鼠标持续停留 + 瞬态 `#snippet` 重绘零原文帧与观察器收敛校验、折叠切换原文后跨展开保持意图、刷新已缓存视频零请求自动恢复）、`--shorts-description-only`、`--search-results-only` 全部通过；真实 YouTube 站内实机视觉与交互待人工验收。

## 普通 Watch 视频简介翻译触发与原文闪烁修复（2026-11-28）

- **问题根因**：① `fullSource(expander)` 跳过 `body.hidden` 导致部分折叠态已加载完整正文无法读取，且 `#expanded` 为空仅剩截断预览时 `translateLoaded()` 仅登记 `waitingFor` 而不立即翻译预览；② `reconcile()` 在 `#expanded` 暂空或从预览过渡到完整正文时直接调用 `cancel()` + `restoreEdits()` 清空译文并恢复原文，且 `MutationObserver` 回调通过 `setTimeout(..., 0)` 宏任务异步调度 `reconcile()`，使浏览器在节点重建或文本重置后先绘制出原文中间帧；③ `service-worker.js` 此前未对 Watch 路由放行 `preview: true`。
- **修复内容**：① [video-description-translation.js](../src/content/video-description-translation.js) 优先读取已加载的完整作者正文（含折叠态 `hidden` 节点），仅当 `#expanded` 确实为空时立即以 `preview: true` 翻译截断预览（隔离 `"description-preview"` 缓存）并保留 `waitingFor` 主动意图待展开后自动补齐完整正文；② 分离 `view` 与 `previewView`，完整译文未就绪前保留已有预览译文，同视频同容器折叠/展开过渡期不再因 `#expanded` 暂空而销毁 `view`，并在 `MutationObserver` 微任务内对已有译文或主动续译意图同步执行 `reconcile(false)` 避免原文中间帧闪烁；③ [service-worker.js](../src/background/service-worker.js) 仅对匹配当前 Watch `videoId` 放行 `preview: true` 描述查询与翻译。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含更新后的 `tests/message-routing-tests.js` 与全部独立 Node 入口、文档/架构/空白检查）及静音 Chrome `--description-only`（含折叠预览立即翻译与展开自动补齐、折叠态预加载完整正文零展开立即翻译、悬停/反复展开收起/文本节点重置的 `requestAnimationFrame` 零原文中间帧探测、链接/换行/深浅色/SPA 导航与静音）、`--shorts-description-only`、`--search-results-only` 全部通过；真实 YouTube 站内普通 Watch 页面实机效果待人工验收。

## 播放器字幕菜单视觉原生化优化（2026-11-28）

- **已完成**：在 [panel.css](../src/panel/panel.css) 的 `.player-panel` 作用域内对播放器字幕菜单进行保守视觉原生化（零改动功能、顺序、交互、DOM/iframe 架构及独立设置页）：复用 `"YouTube Noto", Roboto, Arial, Helvetica, system-ui, sans-serif` 字体栈（`14px / 400 / 18.2px` 行高）、主菜单图标 `24×24px`、左侧内边距 `8px`、图标与文字间距 `24px`、右侧辅助文字 `14px / 400` 与 `24×24px` 箭头、开关 `40×24px`（`12px` 圆角、`20×20px` 滑块、`2px` 内边距、`16px` 位移、`rgba(0, 0, 0, 0.3)` / `rgba(255, 255, 255, 0.3)` 轨道、`rgba(255, 255, 255, 0.7)` / `#fff` 滑块及 `80ms cubic-bezier(0.4, 0, 1, 1)` 动画，保留 `prefers-reduced-motion`）、以及「字幕来源」二级菜单左侧 `35px` 预留与对勾对齐、右侧 `20px` 内边距；同步更新 [title-detection-browser-tests.mjs](../tests/title-detection-browser-tests.mjs) 中播放器开关选中态轨道色值断言。
- **保护保留项**：为保护整体高度与既有布局，未将所有菜单行强制拉高至 `48px`（保留主菜单 `44px`、子菜单轨道 `40px`），底部翻译状态与重新翻译/导出按钮区保持原有结构与样式不变，字幕样式与字幕位置自定义控件界面不强行套用。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含文档、架构、全部独立 Node 入口与 `git diff --check`）与静音 Chrome `--player-subtitle-only`（含 `--mute-audio`、面板样式、高度与交互、原生互动按钮显隐协调及字幕来源 E2E）全部通过；真实 YouTube 站内普通/全屏模式视觉效果待人工实站验收。

## 播放器字幕菜单与原生互动控件显隐协调修复（2026-11-28）

- **问题根因与实现**：打开 YTT 字幕菜单时，YouTube 现代播放器内的点赞、点踩、评论、分享及更多互动按钮（`.ytp-fullscreen-quick-actions` / `yt-player-quick-action-buttons`）未随 YTT 面板隐藏，透过半透明菜单背景产生视觉重叠与误触风险。由 `panelOpen` 所有者 [player-panel-host.js](../src/content/player-panel-host.js) 在打开、全屏切换及 `refreshPlayer()` 时为当前 `#movie_player` 同步专属状态类 `ytt-settings-panel-open`（关闭、切走、播放器替换、`pagehide` 及 `destroy()` 时立即清理），并在 [subtitle-presentation.css](../src/content/subtitle-presentation.css) 仅对 `#movie_player.ytt-settings-panel-open` 下的 `.ytp-fullscreen-quick-actions` 与 `yt-player-quick-action-buttons` 应用 `display: none !important; pointer-events: none !important;`，不修改原生控件自身状态或影响其他播放器控件。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含扩展后的 `tests/player-panel-host-tests.js` 与全部独立 Node 入口、文档/架构/空白检查）及静音 Chrome `--player-subtitle-only`（含 `--mute-audio`、新增 `testPlayerQuickActionsCoordination` 覆盖一级/二级菜单隐藏与不可点击、原生设置按钮切换、Esc 关闭及 `#movie_player` DOM 重建恢复）全部通过。
- **未验证与待人工实站验收**：真实 YouTube 站内全屏/剧场模式下打开 YTT 一级与二级字幕菜单、切换原生设置菜单及视频切换时的互动按钮显隐表现待人工实站验收。

## 标题翻译可靠性修复：Gemini 输出协议与 DeepSeek 批次失败隔离（2026-11-28）

- **Commit 1（Gemini 标题原生结构化输出协议）**：在 [title-translation.js](../src/background/title-translation.js) 仅针对视频/播放列表标题构造 `VIDEO_TITLE_RESPONSE_SCHEMA` 并经 [service-worker.js](../src/background/service-worker.js) `apiAttempt` 透传至 `dispatchCloud` / `gemini.js`（章节标题及其他 9 个场景均不套用），优化标题提示词明确 `text` 输入与 `translation` 输出字段约束；`validateVideoTitleResults` 精确区分 `MISSING_TRANSLATION_FIELD`（含模型误返回 `text` 字段）、`INVALID_TRANSLATION_TYPE` 与真实 `EMPTY_TRANSLATION`，绝不将 `text` 当成译文或写入缓存。
- **Commit 2（DeepSeek 批次失败隔离与会话过滤跳过）**：正式登记 `YTT.Messages.CONTENT_FILTER`，在 [deepseek.js](../src/background/deepseek.js) 针对 HTTP 400 安全脱敏读取有限响应体并精确识别内容审核（普通 400 不误判）；在 [title-translation.js](../src/background/title-translation.js) 为云端视频标题实现共享预算有界二分拆批（硬上限 9 次请求、最大深度 4；401/402/429/5xx/网络/超时/普通 400/取消不拆批），单条确认过滤不再重试并记入 `filteredIds`，预算耗尽记入 `unresolvedIds`，成功子批立即保留并写入缓存；在 [video-title-translation.js](../src/content/video-title-translation.js) 新增有界会话 `confirmedFiltered` 状态与脱敏批次元数据诊断，重复点击跳过已确认过滤条目，模型/目标语言切换、`restoreAll` 与缓存清理时失效。
- **已验证（Mock / Node）**：`node tests/gemini-phase-one-tests.js`、`node tests/gemini-phase-two-tests.js`、`node tests/deepseek-model-tests.js`、`node tests/title-translation-tests.js` 与 `bash scripts/verify-fast.sh`（全部独立 Node 入口、文档/架构/空白检查）通过。
- **未验证与待人工实站验收**：未运行 Chrome 模拟测试，未执行真实付费 Gemini / DeepSeek API 网络请求；真实 YouTube 站内 `gemini-3.5-flash-lite` 标题结构化输出及 DeepSeek 触发内容审核时的实际拆批恢复效果待人工实站验收。

## 全局完整展开 YouTube 播放器原生设置菜单（2026-11-28）

- **已完成**：在普通 YouTube 顶层页面（排除 `/live_chat*`）的 [youtube-interface.js](../src/content/youtube-interface.js) 与 [youtube-interface.css](../src/content/youtube-interface.css) 全局默认启用播放器原生设置菜单（`#movie_player .ytp-popup.ytp-settings-menu`）展开优化，不新增设置开关、存储键、消息协议或 MAIN world 注入。经 `rAF` 批处理先激活状态标记再测量当前可见活跃 `.ytp-panel` 真实内容高度与 `#movie_player` 安全可用高度（扣除底部控制栏与顶部 12px 留白），缓存当前播放器模式（`ytp-big-mode`）下的一级主菜单展开高度作为二级菜单上限；非滚动态保留 `.ytp-panel-menu` 原生 `display: table` 与自然行高，短二级菜单（含 `.ytp-panel-footer`）自然收缩；滚动态将 `.ytp-panel` 设为纵向 flex 彻底分离原生透明 `.ytp-panel-header`（非 `sticky`、零黑底、零抖动）与独立滚动容器 `.ytp-panel-menu`（隐藏原生滚动条、菜单项 `display: flex` 配合 `--ytt-settings-icon-width` 保持对齐且不横向溢出），同时全局去除 `.ytp-panel-options` 下划线；写属性跳过 1px 死区（退出滚动态保留 4px 迟滞）并调用 `takeRecords()` 防止 `MutationObserver` 循环，`pagehide`/`pageshow` 完整清理与恢复。
- **已验证（Mock / 静音 Chrome）**：`bash scripts/verify-fast.sh` 通过；静音 Chrome `--player-subtitle-only`（含 `--mute-audio`、原生菜单宽度对齐、Tooltip 抑制、位置与字幕来源 E2E）全部通过；静音 Chrome `--youtube-interface-only` 中升级后的 `testYouTubeSettingsMenu`（覆盖一级完整展开、3 项 + footer + 隐藏主面板短二级菜单自然收缩与 40px 行高、25 项长二级菜单顶栏与 `.ytp-panel-menu` 滚动区分离、透明顶栏零位移、隐藏滚动条、`--ytt-settings-icon-width` 对齐、`.ytp-panel-options` 无下划线、矮播放器边界回退、`ytp-big-mode` 与 SPA 导航、零震荡及 `pagehide`/`pageshow` 清理恢复）全部通过，随后在既有 Shorts 四语用例 `youtubeInterfaceHeading` 处因新版 `settings.html` 已移除该 ID（基线既有问题）中止。
- **待人工实站验收**：真实 YouTube 播放页（普通/剧院/全屏、顶栏透明无黑块、「选项」无下划线、长字幕列表丝滑滚动无抖动、右侧无大滚动条、音轨短菜单自然收缩与行距对齐、拖动窗口变矮等）实机视觉与交互验收。

## 外部字幕原生按钮视觉状态与自动源语言优化（2026-11-28）

- **Commit 1（原生按钮视觉状态同步）**：YouTube 现代 `.ytp-delhi-modern` 播放器隐藏了经典 `::after` 底部红线并依赖 `.ytp-subtitles-button-icon svg path[d]` 切换空心（OFF）/实心（ON）图标；`YouTubePlayerControls` 现同步维护真实原生按钮的 `aria-pressed` 与已确认匹配现代 24x24 图标的 `path[d]`（不强行覆盖未知图标变体），通过自写入追踪防止 `MutationObserver` 循环与原始态污染，并在切回 YouTube、移除外部字幕或离开视频时完整恢复原生图标与状态。
- **Commit 2（取消手动源语言选择与自动语言处理）**：移除 `panel.html`/`panel.css`/`panel.js`/`ui-language.js` 中的手动源语言选择器及文案（不新增替代选项或弹窗）；保留数据库 `external_bindings.sourceLanguage` 字段与已有文件/缓存结构，运行时忽略历史手动语言覆盖并以 `"und"` 启动；云端模型继续通过 `"und"` 提示词自识别；Chrome 本地翻译新增 `LocalTranslator.detectRepresentativeLanguage` 对多条代表性非空字幕做单次检测，由 `TranslationController.prepareLocalSourceAndCache` 仅在实际需要翻译时懒触发并在有效会话内复用、按检测语种隔离缓存、失效时中止旧检测并在检测失败时保持原文显示（绝不回退云端模型）。
- **已验证（Commit 1 + Commit 2 / Mock & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含 `subtitle-session-lifecycle-tests.js` 32 场景、`local-translator-tests.js`、`ui-source-tests.js` 及全部独立 Node 入口、文档/架构/空白检查）通过；静音 Chrome `--player-subtitle-only` 验证真实 `svg path[d]` / 透明度 / `::after` 视觉切换与恢复、无手动源语言 UI、历史 `"zh-CN"` 绑定不阻断云端翻译及 Chrome 本地失败保持原文且零云端请求全部通过。
- **待人工实站验收**：真实 YouTube 站内同时具有原生字幕与外部字幕的视频实测（原生按钮点击/`C` 键视觉图标切换与切回 YouTube 恢复、多语种外部字幕在 DeepSeek/Gemini 与可用 Chrome 本地模型下的实站自动识别与翻译）。

## 外部字幕原生按钮复用与字幕来源互斥修复（2026-11-28）

- **问题根因**：① `YouTubePlayerControls.syncExternalCaptionButton` 在外部模式下无条件隐藏原生 `.ytp-subtitles-button` 并替换为 `#ytt-external-captions-button`，未区分「存在可用原生按钮」与「无可用原生按钮」；② 原生 `.ytp-caption-window-container` 的视觉抑制仅由 `SubtitleOverlay` 的 `ytt-native-captions-hidden:has(> #ytt-subtitle-overlay)` 承担，且 `forceHideNative` 绑定 `isCaptionsEnabled()`，导致关闭外部字幕显示销毁 Overlay 后错误解除抑制、放出原生字幕；③ 外部模式 `KeyC` 仅调用 `stopPropagation()` 未调用 `stopImmediatePropagation()` 且未按编辑态 Shadow DOM / `composedPath` 完整防护，存在原生与扩展同时处理按键风险，且 `SubtitleSession` 的 `syncPlayback` 未向新建 Overlay 同步 `timelineOffsetMs`、`notifyTrackSelection` 未拦截外部模式下的原生捕获取轨事件、`handleNavigation` 未等待 `restoreExternalSubtitle` 完成即安排启动。
- **修复内容**：① `YouTubePlayerControls` 新增 `isUsableNativeCaptionButton` 与 `reusedNativeButton` 状态追踪，有可用原生 `.ytp-subtitles-button` 时直接复用原 DOM 元素并通过 `window`/元素捕获监听（`preventDefault` + `stopPropagation` + `stopImmediatePropagation` + `WeakSet` 去重）接管点击与非编辑态 `KeyC`，独立维护 `nativeAriaPressed` 与外部 `appliedAriaPressed`，绝不把外部显示态写入 `youtubeCaptionsEnabled`；仅在无可用原生按钮时回退 `#ytt-external-captions-button`。退出外部模式后完整恢复原生 `aria-pressed`、监听及开关控制。② 新增 `#movie_player.ytt-external-captions-active` 生命周期抑制类（`classList.contains` 守卫避免无效 class 变更触发 `MutationObserver` 循环），并与 `SubtitleOverlay` 的 `forceHideNative` 协同保证外部模式下关闭字幕或 Cue 间隙均严格不泄露原生字幕；修复 `SubtitleSession.syncPlayback` 同步 `timelineOffsetMs`、`notifyTrackSelection` 外部模式拦截、`content.js` 导航等待外部恢复与 `handleYoutubeCaptionsState` 隔离。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含 `subtitle-session-lifecycle-tests.js` 28 场景与全部独立 Node 入口、文档/架构/空白检查）通过；静音 Chrome `--player-subtitle-only`（含 `--mute-audio`、有原生字幕视频的 6 态矩阵、原生按钮复用、点击与 `KeyC` 开关及编辑态防护、关闭外部字幕不泄露原生字幕、暂停/Seek/偏移与刷新恢复、SPA 往返、切回 YouTube 后原生按钮与 `KeyC` 连续开关恢复、无可用原生按钮时 `#ytt-external-captions-button` 回退）全部通过。
- **待人工实站验收**：真实 YouTube 站内同时具有原生字幕与外部字幕的视频实测（普通/剧场/全屏、点击与 `C` 键、切回 YouTube 字幕开关及刷新恢复）及无原生字幕视频实站复验。

## 第二阶段：外部字幕系统正式接入（2026-11-28）

- **已完成**：
  - **数据基础与三类隔离**：新建 `src/content/external-subtitle-parser.js`（支持 UTF-8 / UTF-8 BOM / UTF-16 LE & BE BOM 解码、SRT 与 VTT 解析、安全限制与 HTML/脚本清洗、SHA-256 `fileHash`）；非破坏性升级 `yst-translation-cache` 至 v2，新建 `src/background/external-subtitle-store.js` 实现 A 类（普通缓存）、B 类（外部译文缓存 `external_entries`/`external_metadata`）、C 类（外部原始文件与视频关联 `external_files`/`external_bindings`）物理 store 隔离、引用计数删除与过期写回防护。
  - **统一会话与原生按钮接管**：`YouTubePlayerControls` 实现原位可逆图形字幕按钮 `#ytt-external-captions-button`（不使用 `.ytp-subtitles-button` 类、标准实心/空心原生图形 SVG、无 CC 字母/红线/红点）与非编辑态 `KeyC` 快捷键接管，退出或移除后完整恢复原生按钮；`SubtitleOverlay` 与 `TranslationController` 支持整数毫秒 `timelineOffsetMs` 实时同步、`fallbackToOriginal` 原文回退及外部模式原生字幕可逆隐藏；`SubtitleSession` 统一管理外部字幕生命周期、刷新/导航自动恢复、来源互切、校准 SRT 导出及原生文字稿隔离；外部字幕取消独立云端隐私授权拦截（安全清理历史 `externalSubtitleCloudConsent` 键），与原生字幕统一按翻译开关、当前模型（DeepSeek / Gemini / Chrome 本地）、播放需求及智能分段省流自动触发翻译。
  - **产品 UI 与独立管理**：接通 `panel.html`/`panel.js` 外部字幕三级页面原生文件选择、条数/源语言显示与切换、「使用外部字幕」、`-0.5s`/`-0.1s`/`+0.1s`/`+0.5s` 与重置、二次确认移除，以及导入前可见的四语非阻塞式隐私说明（并同步更新设置页隐私说明）；在独立设置页 `settings.html`/`settings.js` 「数据与管理」新增「外部字幕」独立管理区（真实文件数与容量、外部译文容量、清除外部译文、二次确认删除全部外部文件）。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含新增 `tests/external-subtitle-foundation-tests.js` 与全部独立 Node 入口、文档/架构/空白检查）通过；静音 Chrome `--player-subtitle-only`（含无原生字幕视频导入 `.srt`、原生按钮隐藏与替代按钮视觉/状态、翻译关闭显示外部原文、点击开关、实时 `+0.5s` 偏移及移除后恢复原生按钮）与 `--extension-entry-only` 全部通过。
- **未验证与已知限制**：真实 YouTube 站内不同播放器按钮变体、系统原生文件选择器实机交互、真实 DeepSeek/Gemini 外部字幕端到端翻译与跨标签页/重启后实站恢复效果，仍待人工实站验收。

## 新版字幕来源 UI 与原生字幕快捷切换（2026-11-28）

- **已完成**：
  - 主菜单在「字幕翻译」与「双语字幕」之间新增「字幕来源」入口（`data-player-only`，独立设置页不挂载），其余主菜单视觉与功能保持不变；新增文案已接入 `zh-CN`、`en`、`ja`、`ko` 四语国际化。
  - 新增「字幕来源」二级页面：固定顶部返回栏与底部入口，中间「YouTube 字幕」区域按原生顺序展示人工与自动生成字幕（过滤 `tlang` 自动翻译轨、区分同语言多轨道、无「跟随 YouTube」或虚构语言），多语言时仅列表内部滚动；严格区分读取中、读取失败（带重试）与已确认无可用字幕（单行压缩 `YouTube 字幕　　无可用字幕`）。底部提供「外部字幕 >」及低强调度灰色的「内嵌字幕识别」「语音识别字幕」（`disabled`、「未来开发」）。
  - 实现 YouTube 原生字幕双向快捷切换：不依赖 `SubtitleSession` 启动，YTT 翻译或原生 CC 关闭时仍可读取与选轨；`page-bridge.js` 执行 `SET_CAPTION_TRACK` 后二次核对实际 `selectedTrack`（不强制开启 CC 或翻译，失败保留真实状态），`YouTubeCaptionReader.selectTrack` 隔离快速连续选轨竞态，确认切换且满足翻译需求时由 `SubtitleSession.notifyTrackSelection` 按现有换轨机制切换翻译来源并保留旧轨道缓存。
  - 新增「外部字幕」三级页面 UI 骨架（未导入态「选择字幕文件」+「支持格式：SRT、VTT」，以及紧凑已导入目标布局的 `-0.5s`/`-0.1s`/`+0.1s`/`+0.5s`、重置与移除控件），明确提示暂未接通，生产默认不伪造已导入文件。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含扩展后的 `caption-reader-lifecycle-tests.js` 8 场景、`subtitle-session-lifecycle-tests.js` 26 场景、`ui-source-tests.js` 与全部独立 Node 入口、文档/架构/空白检查）通过；静音 Chrome `--player-subtitle-only`（含 `--mute-audio`、主菜单顺序、翻译/CC 关闭时读取与切轨、13 轨内部滚动与 `tlang` 过滤、原生选轨轮询同步、单行无可用字幕及外部字幕三级页面未导入/已导入布局夹具）通过。
- **未接通与待验证事项**：外部字幕文件真实解析/播放/时间轴同步暂未接通；内嵌字幕识别与语音识别字幕仅保留灰色「未来开发」入口（未开发 OCR/ASR/MSE）；真实 YouTube 站内各视频的原生 `movie_player.setOption("captions", "track", ...)` 实机兼容性仍待人工验收。

## Watch 视频简介顶部快捷收起与布局回归修复（2026-11-28）

- **问题排查与根因**：核对 Git 历史（`681e5f1`、`2040fc5`、`83264c4`、`ebadfec`、`e643fa2`..`50749bc`）与源码确认，设置 UI 重构并未删除 `.ytt-description-collapse` 或 `#collapse` 委托逻辑；实际隐患来自四处：① `nativeCollapse(expander)` 使用宽泛的 `expander.querySelector("#collapse")`，若结构化简介/嵌套组件先出现隐藏 `#collapse` 则误判收起态，且 `observer` 未监听 `expander` 祖先节点（`ytd-watch-metadata` / `#description` / `#description-inner`）的 `hidden` 属性恢复；② `video-description-translation.js` 误写 `YTT.UiLanguage`（应为 `YTT.UILanguage`），`ui-language.js` 缺失「收起 / 查看简介原文 / 显示简介译文」词条且语言更新未刷新 Watch 控件；③ `.ytt-description-actions` 采用 `align-items: baseline` 与静态 `0px` 偏移，`.ytt-description-collapse` 未复用原生 `#collapse` 盒模型（`inline-flex`、`min-width`、`padding` 等），且未为 `ytd-watch-info-text` 预留末尾空间导致窄屏重叠风险；④ `tests/video-description-browser-tests.mjs` 存在第五轮设置改版后的 `#titlesHeading` 旧断言及标题 Mock 旧字段 `translatedText` 基线失配，导致回归门禁长期未能运行通过。
- **修复与验证**：修复 `nativeCollapse` 归属过滤与祖先可见性监听，接入 `YTT.UILanguage` 四语词条并修复 `YTT.UILanguage` 拼写与 `SETTINGS_UPDATED` 刷新，新增 `syncWatchControlsLayout` 与 `ResizeObserver` / `resize` 对齐机制以原生 `#collapse` 与共同 `#description` 容器为基准实现严格对角对称（≤ 1 CSS px）、垂直居中、原生盒模型复用及窄窗非重叠；按 Chrome DevTools 实测原生 `tp-yt-paper-button#collapse` 补齐 `.ytt-description-collapse` 完整原生视觉属性（含 `letter-spacing: normal`、`border-radius: 3px`、`text-decoration: none`、`text-shadow: none`、`text-transform: none`、`box-shadow: none`、`user-select: none`、`-webkit-font-smoothing: antialiased`、优先复用 `--ytd-text-inline-expander-button-color`、移除悬停下划线并保留 `:focus-visible` 键盘焦点框与多语自然展宽）；同步修复并扩展 `tests/video-description-browser-tests.mjs`。已通过 `bash scripts/verify-fast.sh`、静音 Chrome `--description-only`、`--shorts-description-only` 及公开 Watch 实页（`HAnw168huqA` Mock 译文，实测对角四边距均为 12px、垂直中心差 0px、40×20 盒模型与样式全匹配）；仍待用户在真实登录态 YouTube 各种实验布局下复验。

## 设置体系重构第一阶段与新旧版共存（2026-11-27）

- **已完成**：
  - 重构独立设置页（`src/settings/settings.html` / `settings.css` / `settings.js`）为原生极简左侧 9 项一级导航（通用、翻译、字幕、页面翻译、评论与交流、直播与回放、数据与管理、帮助、关于）及二级子页（服务商与凭据、开发者工具），支持深浅色与四语界面。
  - 完整保留旧版独立设置页为 `src/settings/legacy-settings.html` / `legacy-settings.css` / `legacy-settings.js`，支持同一标签页内双向切换；`MessageRouter` 精确授权两个可信设置页 URL，共享全部设置键、模型注册表、凭据与 IndexedDB 缓存；工具栏与播放器面板默认打开新版。
  - 解决 A01（`panel.js` `initializeSubtitlePanel({ root, settingsPage, showSettingsError })` 显式挂载解耦，不再依赖隐藏的播放器按钮与导出弹窗）与 A02（统一 `normalizeCoreSubtitleSettings` 处理 `tokenSaving !== false` 与初始化竞争，修复播放器面板在 `geminiApiKey`/`modelId` 变更时的状态同步，错误文案服务商中立化）。
  - 接通悬浮按钮位置重置（`RESET_PAGE_TRANSLATION_BUTTON_POSITION` / `PAGE_TRANSLATION_BUTTON_POSITION_RESET`）、评论与直播发送前目标语言设置、DeepSeek 连接检查（复用 `TEST_API_CONNECTION`）、高级模式与受限开发者诊断日志读取/清理、本地帮助教程与关于页（读取 manifest 版本）。未实现能力仅作预留展示，仅接通 `modelId`、`commentComposerModelId`、`liveChatReceiveModelId` 三个模型层级。
  - 第二轮全宽布局与统一黑白灰视觉体系优化：取消居中限宽，左侧 `220px` 固定导航贴合左边缘，右侧内容区独立滚动并采用双列响应式网格（通用四组双列、字幕左控右实时预览、翻译/页面翻译/评论/数据合理分区）；九项导航统一 18px 单色线性图标；全部布尔开关统一为 `38×22px` 中性灰阶滑动开关，覆盖原蓝色强调色；隐藏未实现功能占位行，保留 12 组模型归属只读说明。
  - 第三轮内容翻译页面合并与功能精简（2026-11-27）：一级导航精简为 7 项（通用、翻译服务、字幕、内容翻译、数据与管理、帮助、关于），「内容翻译」双列组织五个功能组（标题与简介、评论翻译、社区帖子、直播与回放、发送翻译），并在「发送翻译」底部增加不可编辑的「自定义翻译指令（暂未开发）」视觉预留；新增 `titleTranslateEnabled` 统一控制已适配页面标题翻译（兼容历史混合配置与旧版独立开关，不影响频道/简介/字幕），新增 `commentComposerEnabled` 与 `chatComposerEnabled` 独立开关（默认开启，前后台门控、关闭卸载并隔离在途结果，旧版同步反映禁用状态并支持一键恢复）。
  - 第四轮字体体系与视觉细节优化及新版字幕预览移除（2026-11-27）：在 [settings.css](../src/settings/settings.css) 建立按 `:lang(zh-CN/ja/ko/en)` 适配的系统原生无衬线字体回退栈，统一字号与标准字重层级（标题 `26px/500`、分组 `14px/500`、设置项 `14px/400`、说明 `12.5px/400`）；「内容翻译」左列调整「社区帖子」至「直播与回放」下方；移除新版设置页中的字幕预览模板、四语示例、背景选择器及相关布局容器（旧版 `legacy-settings.*`、播放器面板及共享图片资源完整保留），[panel.js](../src/panel/panel.js) 增加无预览节点安全守卫。
  - 第五轮设置体系重构·阶段 A 视觉骨架重构（2026-11-27）：详见 [第五轮重构计划](plans/settings-v5-redesign.md)。取消全宽双列发散布局，改为 `220px` 固定导航外剩余区域 `720px` 居中单栏卡片布局（`.settings-shell` 对齐顶栏 `#pageTitle` 与 `#switchToLegacySettings` 至主内容左右边缘）；按正式深浅色变量落地浅灰/深灰画布与分组卡片（`12px` 圆角、`1px` 边框、卡片外 `13px/500` 分组标题、卡片内缩进 `1px` 分割线、深色开关明暗反转），统一 macOS 柔和分段选择器与字幕颜色圆点半透明描边；七页全部转为单栏适配，「内容翻译」按「标题与简介 → 评论翻译 → 直播与回放 → 社区帖子 → 发送翻译」单栏排序，字幕页按「基本设置 / 字幕位置 / 字幕外观」单栏卡片组织并保持无预览；父子设置项增加左缩进与弱引导线，外观主题维持只读「跟随系统」，未提前实施阶段 B/C 功能。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（全部 28 个独立 Node 入口、文档/架构/空白检查）通过；静音 Chrome `--extension-entry-only`（含 `1280×900` 桌面 `720px` 居中与顶栏对齐、浅/深色正式变量与切换、`600×800` 窄屏无溢出不重叠、7 项导航、字幕 3 卡无预览与色块描边校验、内容翻译 5 组顺序与新旧版双向切换）及 `--player-subtitle-only`（播放器面板、位置控制、刷新与重启持久化）均通过。
- **未验证事项**：阶段 A 真实扩展界面人工视觉验收（待用户确认截图与实机效果后方可开启阶段 B）、四语界面人工通览、DeepSeek/Gemini 真实 API 连接与生成测试、全量 Chrome 回归及 `verify-fast.sh --format`（本机未安装 Prettier npm 包且部分既有文件存在历史格式差异）。

## 第一阶段功能冻结声明（2026-11-26）

- **状态**：Gemini 多模型接入（阶段一～三）已完成工程开发，并通过用户人工验收（实际翻译效果良好，可正确处理 `RESCENE` 等专有名称）。从当前节点（基线 `19c017b`）起，第一阶段进入**新增功能冻结状态**（不代表第一阶段已正式对外发布）。当前模型与场景规则见[接口约定](CONTRACTS.md)。
- **允许范围**：缺陷修复、必要的安全及稳定性修复、产品功能与设置体系梳理、设置 UI 设计与重构、质量验收及发布准备。
- **暂缓范围**：Qwen、MiniMax、MiMo、GLM、OpenAI 等其他服务商；新增翻译模型；内嵌字幕 OCR；本地语音识别；视频封面文字识别；自定义 API 服务商；其他未确认的新功能。

## Gemini 直播接收与回放接入（阶段三，2026-11-26）

- **已完成（直播接收与全部选择器正式开放）**：三个 Gemini 模型（`gemini-3.1-flash-lite`、`gemini-3.5-flash-lite`、`gemini-3.8-flash`）已接入实时直播与回放接收（`live-chat-cloud-translation.js` → `dispatchCloud`），保留现有前景资格、文档证明、队列/字节/期限上限及按 `engine` 隔离的房间内存 LRU；`live-chat-cloud-admission.js` 继续共享直播全局 2 / 单 tab 1 / 单房间 1 租约并按服务商隔离 `pauses`、`failures`、`credentialRevision`（历史 DeepSeek 退避仅迁移至 `deepseek`）；`storage.onChanged` 按服务商定向失效对应直播会话。`MODEL_REGISTRY` 已开放全部文本翻译场景，设置页正式开放全局、发送前与直播接收三个层级的 Gemini 选择（保留原默认值）。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含新增 `tests/gemini-phase-three-tests.js` 与全部 28 个独立 Node 入口、文档/架构/空白检查）通过；静音 Chrome `--live-cloud-only` 与 `--extension-entry-only` 通过。
- **未验证事项**：真实 Google Gemini API 端到端网络请求、真实 YouTube 站内各场景与直播间实测，以及 `gemini-3.8-flash` 在真实网络下是否稳定满足直播 8 秒请求期限，均待后续真实 Gemini 专项人工验收。详情见[阶段三计划](plans/multi-provider-gemini-phase-three.md)。

## Gemini 常规翻译场景接入（阶段二，2026-11-26）

- **已完成（常规场景接入与设置开放边界）**：三个 Gemini 模型（`gemini-3.1-flash-lite`、`gemini-3.5-flash-lite`、`gemini-3.8-flash`）已通过统一云端分发接入全部 10 个常规翻译场景（字幕/文字稿/时间轴/章节/SRT 补齐、标题/Mix/播放列表/Shorts、视频与频道简介及预览、频道名称、评论与社区帖子、评论与直播发送前草稿），保持各场景提示词、输出合同校验、模型 ID 缓存隔离及 `MAX_TOKENS` 有界二分拆批；`geminiApiKey` 变更仅按实际有效模型通知，不干扰 DeepSeek、Chrome 本地及直播接收。设置页仅开放发送前独立选择器中的 Gemini 选项，全局与直播接收选择器及后台守卫继续拒绝 Gemini。
- **已验证（Mock / Node & 静音 Chrome）**：`bash scripts/verify-fast.sh`（含新增 `tests/gemini-phase-two-tests.js` 全部 10 场景、三模型参数化协议、混合配置、Key 变更隔离与直播守卫，及全部 27 个独立 Node 入口、文档/架构/空白检查）通过；静音 Chrome `--extension-entry-only` 通过。
- **未接入与待验证**：阶段三（直播聊天与回放接收）尚未接入 Gemini；真实 Google Gemini API 端到端请求与真实 YouTube 页面各常规场景实测待后续人工验收。详情见[阶段二计划](plans/multi-provider-gemini-phase-two.md)。

## 多服务商基础架构与 Gemini 接入（阶段一，2026-11-26）

- **已完成（基础设施与协议）**：在 `src/shared/constants.js` 建立统一 `MODEL_REGISTRY`（`deepseek-flash`、`gemini-3.1-flash-lite`、`gemini-3.5-flash-lite`、`gemini-3.8-flash`、`chrome-local-translator`），明确区分已注册、协议就绪 `protocolReady` 与具体场景 `supportedScenarios`，保留历史 `openai` / `gemini` / `claude` 兼容且不静默切换至付费模型。新建 `src/background/gemini.js` 实现独立 `geminiApiKey`（`TRUSTED_CONTEXTS`）、`yttGeminiBudget`、Gemini `v1beta` 原生 REST API（`x-goog-api-key`、`thinkingLevel` 按模型区分并预留 `3.8 Flash` 思考输出预算、过滤 `part.thought`、连接检查 `models.get` 与用户主动触发的生成测试分离），并与 `deepseek.js` 经 `translation-engines.js` 共享扩展级云端并发上限（全局 12 / 单标签页 6）。扩展 `settings.html`/`settings.js`/`settings.css` 与四语国际化，提供分组下拉（阶段一 Gemini 选项标为暂不可用且不可激活）与独立 Gemini 凭据及测试入口。
- **已验证（Mock / Node）**：`bash scripts/verify-fast.sh`（含 `tests/gemini-phase-one-tests.js`、`tests/message-routing-tests.js`、`tests/ui-source-tests.js` 及全部 26 个独立 Node 入口、文档检查、架构守卫与空白检查）通过。
- **未接入与待验证**：阶段二（常规翻译场景）与阶段三（直播接收/回放）尚未接入 Gemini，真实 Google Gemini API 网络请求及设置页 Chrome 实机交互待后续或人工验收。详情见[阶段一计划](plans/multi-provider-gemini-phase-one.md)。

## Shorts 播放页面说明翻译适配（2026-11-26）

- 在 `/shorts/{videoId}` 独立播放页接入视频说明翻译：复用 [video-description-translation.js](../src/content/video-description-translation.js) 与 `translateVideoDescription` 开关，点击现有悬浮按钮时与 Shorts 评论翻译并行触发且互不阻塞（评论面板未打开时可独立翻译说明）。
- 覆盖视频底部活跃 `ytd-reel-video-renderer[is-active]` 说明（标题）与右侧展开的完整说明面板（标题 + `ytd-expandable-video-description-body-renderer` 作者正文），排除频道名、点赞/观看/日期与音乐区。标题复用 `LOOKUP/TRANSLATE_VIDEO_TITLES` 与 `["video", videoId]` 缓存，作者正文复用 `LOOKUP/TRANSLATE_VIDEO_DESCRIPTION` 与 `["description", ...]` 缓存，两处同文共享同一译文；底部字面截断不写入完整缓存并保留延迟意图；底部完整标题译完后仍保留本轮视频与代次绑定的翻译意图，用户随后主动打开说明面板时自动补齐未翻译的作者正文而不重复翻译标题（被动缓存恢复不产生主动意图）；右侧面板原文切换同步更新底部标题与面板且零新请求。Worker 仅最小放行当前顶层 `/shorts/{videoId}` 的说明设置、当前视频非预览说明及单条当前视频标题消息。
- `bash scripts/verify-fast.sh`（含 `tests/message-routing-tests.js` 17/17）与静音 Chrome `--shorts-description-only`、`--shorts-comments-only`、`--shorts-list-titles-only` 全部通过。静音 Chrome `--description-only` 在 `tests/video-description-browser-tests.mjs` L125 超时，定位为既有测试 Mock 对标题仍返回旧字段 `translatedText`（现校验要求 `translation`），属既有测试基线问题，未修改无关测试。真实 YouTube `/shorts/{videoId}` 页面的实站 DOM 变体及真实 DeepSeek / Chrome 本地翻译端到端效果仍待实站人工验收。
- 同日实站验收发现提交 `e619cff` 未通过真实 YouTube `/shorts/G3x54fzQRgc` 验证（未开面板误报「请先打开 Shorts 评论面板」，开评论/说明面板仍无法翻译）。依据用户 DevTools 采集的 4 类真实 DOM 定位 4 处根因并修复：① 真实 `#reel-overlay-container > ytd-reel-video-renderer#reel-video-renderer` 无 `is-active`/`video-id` 属性，改为在可见 `ytd-shorts:not([hidden])` 内结合视口主导重叠面积、视频身份冲突校验与切换歧义暂缓定位活跃容器；② 底部标题为现代 `yt-shorts-video-title-view-model h1.ytShortsVideoTitleViewModelShortsVideoTitle`（附 `aria-label`），而非 `h2`；③ 右侧独立说明面板标题为 `yt-video-title-header-view-model h2.ytVideoTitleHeaderViewModelTitle`，并补齐切换期面板标题交叉核对与 `priorShortsPanel` 过期节点守卫；④ 右侧作者正文在未折叠时位于 `ytd-text-inline-expander#inline-expander #formatted-snippet-text`，补齐 `#expand` 折叠态与省略号拦截，并在唯一可译正文与标题一致时直接复用标题译文（保留换行与话题链接、不混淆缓存）。已按真实 DOM 更新 `--shorts-description-only` 夹具并复验 `bash scripts/verify-fast.sh`、静音 Chrome `--shorts-description-only`、`--shorts-comments-only`、`--shorts-list-titles-only` 全部通过；仍待用户再次实站验收通过后方可标记本阶段完成。
- 同日针对实站测试反馈继续修复两项问题：① 长篇折叠简介此前因跳过带 `[hidden]` 的 `#expanded` 且在折叠态直接拒绝 `#formatted-snippet-text` 导致必须点击「更多」才能看到译文；现改为优先读取 `#expanded` 完整正文（含折叠态）并按对齐前缀渲染折叠译文到 `#formatted-snippet-text`（展开/收起零新请求），若 `#expanded` 初始为空则先以当前视频 `preview: true`（隔离 `"description-preview"` 缓存，不污染完整 `"description"` 缓存）翻译可见折叠片段，展开后自动补齐完整正文；② 将右侧说明面板原文切换按钮移出顶部标题区，统一左对齐挂载于 `ytd-expandable-video-description-body-renderer` 正下方（无简介时挂载于 `#factoids` 下方且不创建空白容器），复用 `button.ytt-video-title-original-toggle` 样式与 `UiLanguage` 国际化文案「查看原文 / 显示译文」，全板唯一且同步切换底部标题、面板标题与正文。`bash scripts/verify-fast.sh` 与静音 Chrome `--shorts-description-only`、`--shorts-comments-only`、`--shorts-list-titles-only` 全部通过；仍待用户实站验收。
- 同日微调 Shorts 右侧说明面板「查看原文 / 显示译文」的间距与对齐：通过 `:has(+ button.ytt-shorts-description-toggle:not([hidden]))` 消除原生简介容器 `margin-block-end` 叠加，结合 `syncShortsToggleLayout` 动态写入 `--ytt-shorts-toggle-gap-top` 与 `--ytt-shorts-toggle-inset-start`，使按钮距灰色简介容器底部实际间距为 4 CSS px 且文字与灰色容器内正文左对齐（不修改全局 `.ytt-video-title-original-toggle`）。`bash scripts/verify-fast.sh` 与静音 Chrome `--shorts-description-only` 全部通过，实站视觉效果待用户复验。

## Shorts 列表视频标题翻译兼容性修复（2026-11-26）

- 修复首页（`/`）、我的页面（`/feed/you`，不含 `/feed/playlists`）与订阅页面（`/feed/subscriptions`）中 Shorts 卡片标题无法翻译的问题：在 `title-detector.js` 中按页面白名单启用 `titleType: "shorts"`，兼容 `ytm-shorts-lockup-view-model-v2`/`ytm-shorts-lockup-view-model`、`ytd-reel-item-renderer`、`ytd-rich-grid-slim-media` 及携带可信 `/shorts/{11位ID}` 标题链接的常规卡片，修正字面截断时 `h3[title]` 的完整标题回退查找；在 `video-title-translation.js` 观察 `data-ytt-hide-home-shorts` 属性变化以便取消隐藏首页 Shorts 后自动恢复既有缓存。不新增缓存类型或扩大后台路由授权。
- `bash scripts/verify-fast.sh`（含新增的 `tests/title-detector-tests.js` 3 页 Shorts 专项用例）与静音 Chrome `--shorts-list-titles-only`、`--youtube-interface-only`、`--search-results-only` 全部通过，验证了共享批量额度、覆盖/下方模式与深浅色样式、查看原文/显示译文切换、跨页同 `videoId` 缓存零请求恢复、隐藏首页 Shorts 排除、DOM 节点复用迟到响应丢弃及非目标页排除。提交 `69e7ca4` 已获用户真实页面验收通过。

## 搜索页面综合翻译适配（2026-11-26）

- 已全面适配 YouTube 搜索结果页面（`/results`），悬浮翻译按钮不再提示「当前页面不支持翻译」，且不新增设置项或独立按钮。基于 `MKBHD`、`lofi girl live playlist`、`cat shorts`（含 `Shorts` 筛选）与 `aespa` 的实站 DOM 调查，同时兼容新版 `yt-lockup-view-model` / `yt-official-card-view-model` / `grid-shelf-view-model` / `ytm-shorts-lockup-view-model-v2` / `ytd-post-renderer[surface="backstage-surface-type-search"]`（`#home-content-text`）与旧版渲染器。
- 路由接入 `videoTitleRoute`（规范化包含 `search_query` 与 `sp` 筛选参数），支持滚动加载、横向滑动、展开列表、搜索筛选、连续搜索与 SPA 导航；加载与导航时自动恢复已有缓存且绝不自动调用模型。普通视频、直播/回放、顶部频道聚合视频、播放列表/合集与 Shorts 共用标题翻译数量额度；自动生成 Mix（`RD...`）使用独立 `["mix", playlistId]` 缓存身份与普通播放列表隔离；Shorts 优先采用可靠完整 `title` 属性并跳过不可确认的字面截断以防污染完整标题缓存；广告卡片与无关元素已排除。
- 搜索页社区帖子使用独立额度，完整正文复用 `post` 缓存，截断预览隔离写入 `post-snippet`；顶部艺人/频道聚合卡片经 `ChannelNameTranslation.translateSearchLoaded` 统一触发并与频道页复用 `channel-name` 缓存；普通视频下方简介预览经 `VideoDescriptionTranslation.translateSearchPreviews` 统一触发并隔离写入 `description-preview`，不污染播放页完整简介 `description` 缓存。
- `bash scripts/verify-fast.sh`（文档检查、架构守卫、25 个独立 Node 入口与 `git diff --check`）与静音 Chrome `--search-results-only`（验证 `--mute-audio`、页面/刷新/SPA 视频 `muted = true`、6 类搜索结果翻译、广告排除、缓存隔离与刷新零请求恢复）全部通过。真实 YouTube 搜索页上加载扩展并执行真实 DeepSeek / Chrome 本地翻译的端到端视觉与交互效果仍待实站人工验收。
- 同日修复搜索页简介预览覆盖编辑被播放页 `reconcile` 误还原及未校验实际可见即计入成功的根因，并为 `/results` 普通视频、直播及回放卡片落地统一原文切换按钮（方案 C：`YTT.SearchCardToggle` 置于文字区最底部 6px 间距，覆盖模式「查看原文 / 查看译文」、下方模式「隐藏译文 / 查看译文」，支持迟到译文遵循当前卡片状态，不改变 Shorts/播放列表/Mix/帖子/频道名及其他页面交互）。`bash scripts/verify-fast.sh` 与静音 Chrome `--search-results-only` 全部通过。
- 同日补齐 `/results` 普通频道、Topic 主题频道及同类频道卡片的简介预览翻译（复用 `channel-description-translation.js` 前后台与 `channel-description-preview` 独立缓存隔离，强化频道名专有名词保留提示词），并移除频道卡片右侧独立切换按钮，复用 `YTT.SearchCardToggle` 在频道文字信息区最底部共用单个切换按钮。`bash scripts/verify-fast.sh` 与静音 Chrome `--search-results-only` 全部通过。

## 实时直播聊天发送前翻译（2026-11-24）

- 原生输入框下方使用单行优先的无卡片面板，与表情选择器互斥。支持自动复制、再次复制以及纯文本草稿的主动替换和恢复。长译文按三行折叠。
- 登录态实站测得原生表情点击区约 36×36 CSS px、SVG 画布约 24×24、可见外圆约 22–24px。发送前按钮外层保持 36×36，选中实心圆匹配可见外圆，内部图标在默认、悬停、按下、展开及收起状态下统一按内圆 0.66 比例定尺寸（24px 外圆对应 15.84×15.84），不随状态缩放跳动。空闲态 `#picker-buttons-container` 由 48×36 收紧至 36×36（保留 36×36 爱心点击区），为 `#input-container` 与编辑区净释放 12px 宽度。多行时沿用原生表情的对齐与自动外边距。实站样本的编辑器滚动量约 44 px，已到原生滚动区底部。
- 静音 Chrome `--live-chat-draft-only`、`--comment-composer-only` 通过，覆盖内嵌和弹出式合成聊天室、浅深色、窄宽、剪贴板失败、编辑器失效，以及始终隐藏输入区当前用户头像、439px 下字数/发送/替换/翻译前按钮共用 412px 中心线与已复制 385px 右缘对齐、318px 下 `#picker-buttons-container` 48→36px 释放 12px 宽度与全状态统一 15.84×15.84 图标尺寸、20px 行高双行纵向排列（按钮与原生表情 SVG 中心偏差 < 1px、临界防抖及 tooltip 防遮挡）。真实登录聊天室的按钮布局和原生编辑器行为待验收。详见[草稿契约](CONTRACTS.md#草稿翻译处理器)。

- 草稿控件收尾：爱心按输入框右边缘与聊天室右边界的中点定位，垂直对齐原生笑脸。翻译入口使用原生 `tp-yt-paper-tooltip`，组件未注册时使用同位置的 CSS 提示。静音 Chrome `--live-chat-draft-only` 复验通过。318px 合成聊天室中，输入框为 X=10–276，翻译、笑脸、爱心中心依次为 X=210、258、297，爱心与笑脸垂直中心差 0px，爱心点击区 36×36px，输入区保留 12px 宽度增益。CSS 提示高度 34px，距按钮上缘 16px。真实登录态的爱心布局和原生提示仍待验收。
- 2026-11-25 直播聊天输入区域布局兼容性修复：移除按钮内嵌 `tp-yt-paper-tooltip` 与原生 `title`，改为挂载于 `document.body` 的 `.ytt-live-chat-tooltip`（按真实按钮边界定位，顶部正下方、底部正上方均保留 7px 间距并支持视口边缘修正及深浅主题）；单行输入框修正为约 36px 高度与 18px 圆角垂直居中，保留多行自动增高；针对真实存在且原生可用的 `#product-picker` 直播间，在发送前翻译面板开启且输入非空时恢复被原生隐藏的打赏按钮（36×36）置于原生发送按钮（40×40）上方同轴排列，并将原生剩余字数与超限警告颜色同步至底部右侧按钮组前约 8px 处，清空文字、关闭面板或处于无打赏房间时完整恢复原生控件位置与状态。`bash scripts/verify-fast.sh`、Prettier 格式检查与静音 Chrome `--live-chat-draft-only`、`--comment-composer-only` 全部通过；真实登录态 YouTube 有/无打赏直播间的实站交互仍待人工验收。

- 2026-11-25 手动修复发送前输入框 Grid、视觉行数切换、原生按钮间距和占位文字对齐。底部 Tooltip 距按钮约 16 CSS px，沿用视口边界修正；扩展的打赏重排及字数镜像停用。用户已在真实页面验证。既有草稿模拟用例仍期望约 7 px 和打赏重排，本次未运行。

## 直播与回放顶部文A自动翻译开关（2026-11-24）

- 实时和回放接收入口合为一个圆形文A开关。开关沿用房间偏好，状态用反色及 `aria-pressed` 表示，悬停文案随界面语言更新。
- 静音 Chrome `--live-chat-header-only` 在首个浅色实时场景通过了高度相等、28 CSS px 按钮、键盘开启、控件命中以及 Mock 接收翻译断言。随后在空白草稿的翻译按钮等待处超时，未输出完整高度矩阵。后续要先输入草稿，再等待翻译按钮启用。窄宽、主题切换、缩放、前台恢复及实站待验收。

## 直播接收可见扫描与前台运行（2026-11-24）

- 直播和回放使用同一个顶部自动翻译开关，开启或恢复前台时立即扫描可见消息。旧的一次性手动翻译按钮已移除。云端自然合批，使用并发租约、通用限流与真实服务退避。后台暂停保留偏好、译文及缓存。见[直播接收合同](CONTRACTS.md#直播实时聊天本地翻译)。

- 快速门禁通过（24 个独立 Node 入口），本机 Prettier 3.9.10 全范围检查通过。静音 Chrome `--live-cloud-only` 通过，覆盖旧额度、429、后台零新增请求与 503 后零后台重试、回前台，以及回放接收。
- 静音 Chrome `--live-chat-only` 通过入口对照、100 条同文合并、超过 24 条的持续处理、回放隐藏与恢复、2,000 条计数及 LRU 淘汰。专项随后在 2 MiB 长译文夹具等待渲染时超时。最终整项未通过，后续内嵌聊天及 Chrome 重启断言未到达。详情见[前台运行计划](plans/live-chat-foreground.md)。
- 用户确认接收翻译改造已测试通过，具体环境和覆盖范围未记录。已安装语言包的本地翻译、真实 DeepSeek 与系统应用切换保留专项验收记录。

## 直播聊天定时翻译与回放初版（2026-11-24）

- 实时直播和回放共用手动与定时接收翻译、同文在途任务及 2,000 条 / 2 MiB 会话 LRU。默认每 200 ms 检查增量候选，设置即时生效。本地等待上限 100、增量候选上限 200、并发 2。云端继续使用原有批处理和预算。
- 回放接收沿用源文档、视频和会话校验。发送前翻译仍由实时直播提供。实站直播、回放和设备吞吐量待用户验收。见[聊天接收合同](CONTRACTS.md#直播实时聊天本地翻译)。
- `bash scripts/verify-fast.sh` 与 Prettier 3.9.10 格式检查通过。静音 Chrome `--live-chat-only`、`--live-cloud-only` 通过，见[定时翻译与回放计划归档](plans/archive/live-chat-auto-replay.md)。

## 第三阶段直播接收多引擎（2026-11-24）

- 直播接收新增独立引擎选择，Chrome 本地为升级默认，DeepSeek 与跟随全局共用原实时和手动入口。云端使用收集窗口、文档会话核对、共享 DeepSeek 请求及独立直播预算。本地近期 LRU 仍为聊天室文档状态。详见[第三阶段计划](plans/live-chat-multi-engine-phase-three.md)及[云端任务合同](CONTRACTS.md#直播接收多引擎与云端任务)。
- 合成专项已覆盖两种触发、正文最小化、生产预算边界、429、跨场景竞争及 10／50／100 条负载。正式持续负载结果未验收，真实场景由用户手动验收。

## 第二阶段 Chrome 本地翻译（2026-11-24）

- 2A 技术验证在 Chrome 158 通过。用原生页面准备英西语包并重启临时配置后，真实 YouTube ISOLATED 文档成功检测和翻译；无 Key、无激活的 Worker 定向探针成功，测试页网络被 DevTools 禁用后仍成功，DeepSeek 请求为 0。通用底层适配已建立，场景接入与交付验收进行中。见[第二阶段计划](plans/chrome-local-multi-engine-phase-two.md)。

- 2B–2E 已接入全局、Watch 字幕及各草稿场景。Chrome 158 真实首页标题及合成 Watch 路由 Cue 通过真实译文探针，无 Key 和测试页离线路径复验通过。新增静音 Chrome 专项验证各场景、旧缓存、清空、删除、取消、同文档 SPA 与 Worker 重启。完整 Chrome 158 套件仍在原有频道说明 CSS 差异处停止，实站各场景和全面验收待闭环。

## 第一阶段直播交互与扩展入口（2026-11-24）

- 直播观看页恢复原悬浮翻译组件。Chrome 合成页覆盖聊天展开、关闭与重开，滚动后翻译新增可见的右侧推荐，以及普通播放页 SPA。公开 Sky News、Al Jazeera English 和 Lofi Girl 的播放页样本显示悬浮入口，但临时配置未加载原生聊天室。
- 原生聊天菜单旁挂载实时开关与手动翻译图标。开关按当前 tab 和直播间隔离。Chrome 合成页覆盖同房间重新加载、切换模式、关闭过期任务、当前可见历史消息、连续点击去重、原文恢复和资源释放。40 条突发合成负载的队列峰值为 24。
- 直播草稿图标移至输入区内表情入口左侧。合成页面验证空白、单行、长文本、表情及发送控件，并覆盖草稿面板、复制和填入；实际登录后的 YouTube 输入框、长文本和表情控件布局待验收。
- 工具栏复用独立设置打开及聚焦流程。Popup 整体删除，按用户确认移除批量恢复入口。Node 核对工具栏监听及打开请求去重，Chrome 验证设置页的复用与聚焦，原生工具栏物理点击待验收。标题检测与清除标记继续由开发调试消息覆盖。
- 全局翻译设置新增 Chrome 本地语言包入口。已在 Chrome 157.0.8103.80 与 158.0.8127.37 的独立设置页实点打开 `chrome://on-device-translation-internals/`。真实语言包下载、卸载及安装语言包后的 YouTube 本地翻译待验收。
- `bash scripts/verify-fast.sh --format` 通过（Prettier 使用本机缓存的 3.9.10 CLI）。`--live-chat-only`、`--extension-entry-only` 和 `--comment-composer-only` 通过。完整 Chrome 回归在 157 通过，解析器 21 项通过。Chrome 更新至 158 后，完整回归停在频道说明的 CSS 计算值断言，开工基线 `9c32176` 的 `--channel-description-only` 在同版本复现。共用测试入口检查启动及重启的 `--mute-audio` 并覆盖页面内视频静音。真实聊天顶部、面板原生折叠、已安装语言包的端到端翻译和真实登录发送前交互尚待复验。见[第一阶段计划](plans/live-chat-phase-one.md)。

## 直播翻译 UI 优化与本地实时聊天翻译（2026-11-23）

- **直播观看页翻译按钮重定位**：`page-translation-button.js` 在实时直播观看页（存在未隐藏且非回放的 `ytd-live-chat-frame` 或播放器处于 `.ytp-live` 状态）自动将页面翻译入口切换为内联操作栏模式（`data-ytt-live-inline`），挂载于 `ytd-watch-metadata #actions` 操作区，不遮挡视频画面、播放器控件或直播聊天室；离开直播观看页回到普通视频或非直播页时，自动恢复 `document.documentElement` 下的 `position: fixed` 可拖动悬浮按钮、位置记忆及自动淡化。
- **Chrome 本地实时聊天接收翻译与顶部工具行**：新增 `local-translator.js` 与 `live-chat-receiver-translation.js`，在直播聊天室（内嵌 `/live_chat` 与弹出 `/live_chat`，排除 `/live_chat_replay` 与 `[is-replay]`）的 `yt-live-chat-header-renderer` 正下方挂载极简翻译工具行，保留底部原有发送前翻译功能且不增加重复图标。接收翻译开关首次默认关闭（`liveChatTranslateEnabled: false`，独立于普通评论翻译），默认使用 Chrome 内置 `Translator` 与 `LanguageDetector` API，任何情况下均不静默调用 DeepSeek API。
- **语言代码兼容、手势下载边界与生命周期**：在 Chrome 157 ISOLATED world 与内嵌直播 iframe 实测确认 `Translator` / `LanguageDetector` 可用且 Permissions Policy 允许调用；对 `zh-CN`、`zh-Hans`、`zh`、`zh-TW`、`zh-Hant` 实现候选映射与 `create()` 实测回退；无用户手势的消息流自动检测绝不自动调用 `create()` 触发未安装语言包的后台下载，对未就绪语言保留原文并在工具行显示待下载语言提示与操作按钮；支持原文/译文切换，完整保留原始 `#message` DOM、自定义表情 `<img>`、作者名、徽章、付费金额与原生菜单交互；关闭开关、节点复用、SPA 换台或 frame 销毁时立即清理并调用 `destroy()` 释放底层实例。
- **高频有界队列合成负载实测（1、5、20 条/秒）**：队列容量上限 24、并发上限 2、同文去重合并与视口优先淘汰。Chrome 实测指标：`1 条/秒`（注入 3 条，耗时 80 ms，队列峰值 1，翻译 3 条，溢出丢弃 0）；`5 条/秒`（注入 10 条，耗时 265 ms，队列峰值 1，入队 8 条、同文合并 2 条，溢出丢弃 0）；`20 条/秒`（突发 40 条，耗时 523 ms，队列峰值严格受限于 24，入队 31 条、同文合并 9 条、有界淘汰 5 条、完成翻译 26 条）。
- **验证与未验证项**：`bash scripts/verify-fast.sh`（22 个独立 Node 测试入口、文档与架构检查、Git 空白检查）、Prettier 格式检查、Chrome `--live-chat-only` 及完整 Chrome 模拟套件全部通过；公共 Chrome 入口全程强制 `--mute-audio` 并锁定 `HTMLVideoElement.prototype.muted = true` / `defaultMuted = true`。在全新临时 Chrome Profile 下，由于无头测试环境未预装 Chrome On-Device Translation 离线语言包组件，`Translator.availability({ sourceLanguage: "ko", targetLanguage: "zh-CN" })` 返回 `"downloadable"` 且 `Translator.create()` 等待后台组件下载超时，因此完整的 `create() -> monitor -> translate() -> destroy()` 链路在自动化测试中通过受控本地引擎桩验证，**已下载真实 Chrome 离线韩语语言包后的实站端到端翻译效果仍待在已安装语言包的用户真实 Chrome 配置中人工验收**。

## 评论及回复发送前翻译原生融合重构（2026-11-22）

- 移除评论/回复发送前翻译的旧独立面板（大灰卡片、「评论翻译」标题与折叠箭头、「翻译为」标签、独立原文输入框、译文卡片、常驻「复制译文」按钮及「文A」图标），改为直接读取 YouTube 原生 `contenteditable` 输入框并将控件融入原生编辑器。
- 底部左侧在原生表情按钮右侧挂载语言选择器与绿色「✓ 已复制」状态（仅在剪贴板写入成功后出现）；底部右侧在原生「取消」与「评论」之间插入「翻译」次级按钮（悬停提示「翻译并自动复制」，加载中保持「翻译」字样并附紧凑加载指示）；译文以无标题无背景无边框的独立只读 DOM 插入原生输入区下方、操作栏上方，按真实渲染高度执行三行折叠与「展开译文」/「收起译文」切换并随宽度重算。保留 `DraftComposer.createPanel` 与 `.ytt-comment-composer` 样式供直播聊天继续使用，未改后台翻译、凭据、缓存或消息授权。
- `bash scripts/verify-fast.sh`（含新增 `tests/comment-composer-tests.js` 在内的 21 个 Node 测试入口、文档与架构检查、Git 空白检查）、本机离线 Prettier 3.9.10 全范围检查、Chrome `--comment-composer-only` 与完整 Chrome 模拟套件全部通过（解析器 21 项通过）。公共入口在启动及重启时核对 `--mute-audio`，共享页面脚本保持 `video.muted = true`。
- 真实登录态 YouTube 播放页与社区帖子页的主评论、楼中回复、实站原生 DOM 变体及真实 DeepSeek 请求尚未实站验收。
- 2026-11-23 收紧长译文的独立展开／收起行。八行译文折叠时正文占三行（60 CSS px），展开占八行（160 CSS px），按钮前的额外布局空白由 2 px 降为 0，按钮盒由 20 px 降为 18 px。实站组件的焦点下划线按实际绘制的子节点计量。公开播放页手动挂载的原生主评论和回复组件使用合成译文复验，长译文横线上下的字形间距差在 2 CSS px 内。短译文的原始 C 定义仍待布局确认，真实登录态及真实 DeepSeek 未复验。
- 2026-11-23 修复译文上边距（B）因原文 DOM 结构分叉。`syncAreaMetrics()` 原先用 `Range.getClientRects()` 量原文底部与译文顶部，Range 在 `<div>` 行、`<br>`、表情 `<img>` 下返回块盒或行盒（高 20 px），纯文本返回字体盒（高 16 px），同一段文字的补偿因此在 3 px 与 5 px 间分叉。改为按首/末行真实字形计量（逐字符取行，再用 canvas 在同字体下取 ascent/descent），图片按其盒子计入，末尾空行回退内容区底部。Chrome 合成页五种原生结构的 B 均为 9.0、A 为 8.8（表情图片行 A=B=4.0）；修复前 `<div>` 行 B 为 7，表情行 B 为 7 而 A 为 4。同时修正 `footerGapBalanced`：C 终点改为语言标签的字形顶部（原为选择器盒子顶部，少算约 11 px），合成页 C=20.2，C 比 A 大 11.2 px。**C 仍未修复**，测试只报告差额（`KNOWN ISSUE (C pending)`），设置 `YTT_REQUIRE_EQUAL_C=1` 才强制等距，留待第二阶段。真实登录态页面修复后的复测及真实 DeepSeek 未执行。

## 频道说明按需翻译（2026-11-22）

- 频道原生「更多」弹窗内新增「翻译说明」，覆盖可核对频道和面板归属的频道标签。每次打开显示原文，点击优先查说明缓存，完成后原位切换。保护正文链接、换行、Emoji、Hashtag 和版权行。消息、缓存和生命周期见[频道说明约定](CONTRACTS.md#频道说明按需翻译)。
- Chrome 说明专项覆盖窄宽及 100%、125%、150% 缩放、深浅色、焦点、缓存、失败重试、正文复制重建及迟到响应。公共入口断言启动静音，专项断言刷新和新的媒体节点仍静音。Node 覆盖分批、结果校验、缓存代次和频道子页授权。
- `bash scripts/verify-fast.sh` 的 20 个 Node 入口、文档与架构检查、Git 空白检查及完整 Chrome 模拟套件通过。组合命令的 npm 格式步骤遇到注册表 DNS 失败，本机 Prettier 3.9.10 全范围复验通过。Chrome 启动和重启均核对 `--mute-audio`，说明及 Shorts 回归覆盖辅助静音。
- 静音临时 Chrome 在真实 Dingo Music「视频」和 Google Japan「Shorts」弹窗复验默认原文、原位切换、原生链接节点及重开缓存，使用合成模型响应。Dingo Music 的 2 倍像素密度截图中，两段文字最下方的着色像素位于同一行。真实 DeepSeek、登录后页面变体和逐个子页的实站验收仍待验证。

## 频道名称按需翻译（2026-11-22）

- 原生现代频道页头新增「翻译频道」。首次进入和站内切换后默认收起，点击后缓存优先，名称、认证徽章和 `@handle` 保留。身份、缓存、授权和清理规则见[频道名称约定](CONTRACTS.md#频道名称按需翻译)。
- 在静音临时 Chrome 核对 `@GoogleJapan/videos` 到 `/featured` 再到 `@YouTube` 的 SPA，确认旧选中标签短暂滞留、同频道 ID 保持、跨频道 ID 更新且文档未重建。以捕获的公开频道响应和原生 SPA 复验 `@GAMDANGGANEUNGHANAHYUN` 根地址默认选中「视频」，切到 Shorts 后仍只有一个按钮。合成模型响应验证原名保留、折叠、跨标签点击命中缓存及跨频道默认收起。
- 在截图所示 `@wangzhian` 页头中测得按钮距标题行右缘 12 CSS px、底边差为 0。临时移除 YTT 控件前后，原生认证徽章的坐标与 24×24 CSS px 尺寸完全一致。模拟切换 YouTube 有效主题时，按钮前景色由 `#606060` 变为 `#aaa`。
- `bash scripts/verify-fast.sh --format`、Chrome `--channel-name-only` 和完整模拟套件通过，解析器 21 项通过。专项覆盖初始及刷新零翻译消息、深浅色、窄宽、多语和特殊字符、错误重试、名称变化、同名频道、无稳定 ID、缓存清理竞争、前进后退、页头重建和迟到结果。公共入口核对 `--mute-audio`，频道专项断言文档加载、同文档导航及媒体节点替换后的静音。真实 DeepSeek、已登录自有频道和其他页头变体待验收。缺少选中标签路径或历史别名无法确认归属的样本仍会跳过入口。

## 下载内容标题翻译（2026-11-22）

- `/feed/downloads` 接入既有标题翻译和缓存。已在登录后的 Premium 页面核对「智能下载」的三个普通视频卡片，确认原生标题链接、`list=PPSV`、完整标题属性及两行 CSS 截断。实站完整翻译链路、手动下载列表和真正断网后的页面恢复待验收。
- `bash scripts/verify-fast.sh --format` 和 Chrome `--downloads-titles-only` 通过。合成回归覆盖视频身份、两类标题截断、离线缓存与未命中、双语与覆盖、刷新及前进后退、列表增删重排和复用、批次上限及恢复原文。前置首页、观看记录及 Shorts 评论静音回归随专项执行。

## 观看记录标题翻译（2026-11-22）

- `/feed/history` 接入现有一键标题翻译和缓存恢复。已在登录后的真实 YouTube 核对「全部」「视频」筛选中的普通视频卡片和标题链接 DOM，用户反馈页面效果正常。实站刷新、滚动和 SPA 往返未逐项验收。
- Chrome `--history-titles-only` 合成回归覆盖悬浮按钮派发、双语与覆盖、查看和恢复原文、缓存刷新与后退、筛选重绘、追加内容、单次额度、节点复用、迟到响应和空列表反馈。Node 覆盖普通 YouTube 顶层观看记录的缓存查找授权及相邻路由拒绝。
- `bash scripts/verify-fast.sh --format` 和 Chrome 观看记录专项通过。公共 Chrome 入口验证 `--mute-audio`，并复验 Watch 和 Shorts 刷新、SPA 与视频节点替换后的静音。
- 完整 Chrome 套件在本修复和基线 `76550cf` 上均停在重启后的检查，未取得完整通过结果。

## 字幕位置边距（2026-11-22）

- Chrome 字幕专项测量左右 2%、上下 3% 的字幕边界，覆盖单语四边、16／26／38px 双语、粗描边和背景框、小画面里的整盒缩放、控制栏显隐、普通／剧院尺寸／全屏、原生 CC 回退、复位及 SPA、刷新和重启后的位置恢复。真实 YouTube 上的字幕布局仍待验收。

## 原生字幕回退（2026-11-22）

- Chrome 合成页在旧版复现译文层不可见或移除后仍隐藏原生 CC。修复后用计算样式复验译文替换、不可见及节点移除后的回退。复制整个播放器时确认旧译文层和隐藏标记可能随节点复制，播放器发现路径会清理这些残留。Node 覆盖 API 超时和错误、原轨加载失败、开关与独立外观、换轨和跳播、视频节点重建、页面恢复事件以及迟到结果。受控 fetch/XHR 测试验证捕获副本失败及过期访问时原生结果保持原样。
- 公开未登录样本 `HAnw168huqA` 的四组对照均看到 CC 开启，均未出现原生字幕文本节点或 YTT 隐藏标记。开启翻译、关闭翻译、Chrome 管理页彻底停用 YTT 并重新导航，以及无扩展隔离上下文共观察到 6 个 `/api/timedtext` 响应，均为 HTTP 200，解码后正文均为 0 字节。用户账号及普通 Chrome 配置中的间歇性故障尚未定位。

## Watch 页字幕状态（2026-11-22）

- 旧版在有效 Watch 合成页上返回 `isWatchPage: true`、`IDLE` 及 CC 开启，面板却显示「等待进入 YouTube 视频页」。在 SPA URL 已更新而导航事件尚未送达时，也可读到旧视频的字幕数据。修复后页面资格和视频 ID 跟随当前 `/watch`，会话快照按当前视频过滤。面板在空闲、播放器等待、字幕读取失败与翻译失败时显示对应状态。真实用户截图路径待复验。
- 在同一公开 YouTube 样本验证正常挂载的真实播放器和面板。关闭 YTT 翻译、开启 CC 后，运行时返回正确视频 ID、`isWatchPage: true` 和 `IDLE`，实际面板显示「已检测到 YouTube 视频」。样本未产生原生字幕文本节点。
- `bash scripts/verify-fast.sh --format` 通过 19 个 Node 测试入口，其中 25 个会话场景和 7 个 Reader/桥接场景通过。Chrome 字幕专项、Shorts 评论专项和完整模拟套件通过，解析器 21 项通过。共享测试入口读取 Chrome 实际启动参数并核对 `--mute-audio`，断言 Watch 与 Shorts 的视频静音在刷新、SPA、视频节点替换及浏览器重启后有效。

## Shorts 评论阅读翻译（2026-11-21）

Shorts 的悬浮按钮按本轮额度翻译展开面板中已加载的评论和回复。额度有剩余时，用户滚动加载更多评论后自动续接。待加载状态显示已翻译数和额度。关闭面板或切换页面结束旧批次。同一视频在 Watch 和 Shorts 共用持久缓存。详情见[评论阅读约定](CONTRACTS.md#评论阅读与社区帖子处理器)。

- `bash scripts/verify-fast.sh`、本机 Prettier 3.9.10 全范围检查、Chrome `--shorts-comments-only` 和完整套件复跑通过。专项覆盖屏幕内 3 条且 DOM 有 20 条、初始 5 条再处理 15 条、额度停止、节点复用、关闭、历史导航、迟到响应隔离、失败重试及 Watch 缓存复用。Chrome 入口统一静音，专项覆盖刷新和 SPA 换视频时的 `muted` 属性。完整套件复验 Watch 与社区评论、字幕同步及重启。
- 在公开 YouTube Shorts 样本加载本次扩展及本地合成模型响应。面板初始有 20 条评论节点，滚动区域内有 5 条。滚动前完成首批 20 条，滚动后 DOM 增至 40 条且保留原有 20 个节点，同一轮续到上限 30 条。真实 DeepSeek 和实站快速切换待验证。

## YouTube 界面（2026-11-21）

「隐藏首页 Shorts」和「隐藏侧边栏 Shorts」已接入独立设置页，默认关闭，支持四语、当前标签页即时恢复及持久保存。设置、授权及注入边界见 [YouTube 界面设置](CONTRACTS.md#youtube-界面设置)。

- `bash scripts/verify-fast.sh` 和本机 Prettier 3.9.10 全范围检查通过。完整 Chrome 模拟套件通过，解析器 21 项通过。Chrome 专项 `--youtube-interface-only` 覆盖无链接完整导视、混排区域、滚动加载、SPA、四语、两标签页、标题识别和重启。
- 真实 Chrome 157 加载扩展后，在公开 YouTube 首页确认完整和迷你侧栏的隐藏、换栏和恢复，在公开播放页确认侧栏 Shorts 隐藏且首页入口保留。公开首页未提供推荐，横栏及独立 Shorts 卡片实际隐藏效果仍待有推荐的实站样本验收。
- 系统外观第二阶段在已登录订阅页的设备主题模式复现双向停滞。YouTube 收到实际 macOS 外观事件后，现有文档的有效主题和配色保持旧值，手动刷新后的新文档应用当前外观。安全的无刷新整站入口仍待验证，开关暂缓。证据见[界面开发计划](plans/youtube-interface.md#系统外观)。

## 播放器字幕面板（2026-11-19）

2026-11-21 修复播放器按钮提示与菜单的互斥。Chrome 模拟回归覆盖原生设置及字幕子菜单、其他播放器弹出菜单、YTT 面板、原地悬停恢复、键盘焦点、控件及播放器重建、全屏。公开 YouTube 播放页本轮未能加载播放器，实站交互待验收。

2026-11-21 播放器字幕面板移除导出按钮下方的反馈区，首页进度行统一显示翻译、部分失败、整体失败及操作反馈。Chrome 模拟回归覆盖旧快照、恢复、设置页保存错误、SRT 确认和实际文件落盘。真实 YouTube 与 DeepSeek 的端到端行为仍待验收。

2026-11-20 播放器面板回归修复。位置页进入即显示 X/Y 滑块、数值输入和重置，样式页保留外观控件，预览模板及背景选择只由独立设置页加载。两个子页共用宿主底色和既有外观保存流程。修复小播放器触发视口回退时读取不存在的控制条导致面板打不开的问题。

- 真实 YouTube 通过 Chrome DevTools 对照普通、剧院和全屏，确认宿主使用 60% 黑色、12 px 圆角、无模糊，iframe 画布透明。浅深主题、鼠标点击无开关描边、Tab 可见行焦点、位置保存与重置及样式应用到播放器均已复验。
- `bash scripts/verify-fast.sh --format`、完整 Chrome 模拟套件及 `--player-subtitle-only` 通过。覆盖子页切换、独立预览、设置同步、位置边界、重启和原生字幕回退。真实 DeepSeek 翻译与实站 SRT 下载仍待验收。

2026-11-20 播放器字幕面板改为五行首页菜单、字幕样式页和字幕位置页。首页保留动态状态和三个独立操作按钮。二级页在同一 iframe 内切换，复用进度、外观与位置原有流程。独立设置页直接渲染共享控件。

- 公开 YouTube 样本实站 DevTools 对照：最终复验普通、剧院和全屏下原生菜单与 YTT 均宽 274 px、距右 12 px、距底 62 px，基础视觉均为 60% 黑色、12 px 圆角、无阴影。原生样本无模糊，YTT 宿主使用 4 px 模糊，iframe 在浅深主题下保持透明。原生首页宽度未生成时，YTT 以 280 px 为回退并受播放器可用宽度约束。
- `bash scripts/verify-fast.sh --format` 通过文档、架构、19 个 Node 测试入口及 Prettier 3.9.10 检查。完整 Chrome 模拟套件和 `--player-subtitle-only` 均通过，覆盖面板导航、焦点、跨入口预览、位置迁移与写回、重置、全屏和重启。真实 DeepSeek 翻译及实站 SRT 下载待验证。

2026-11-20 优化播放器字幕设置面板（`.player-panel` 与宿主容器 `#ytt-settings-panel-host`）视觉样式为无边框 macOS 原生风格：在 `src/panel/panel.css` 引入仅作用于 `.player-panel` 的浅/深色 `--ytt-*` 语义变量，移除外层容器、设置分组卡片、次级按钮、数字输入框及导出弹窗的可见外边框与多余阴影，统一开关（白圆滑块 + 强调色/中性灰轨道）、主按钮（实心强调色）、次级按钮（中性灰填充）、分段选择器（中性轨道 + 亮灰/白色选中块）及文字按钮配色，未改动独立设置页其他模块与工具栏弹窗样式，亦未改动布局与交互逻辑。`bash scripts/verify-fast.sh`、本地 Prettier `--check` 与完整 Chrome 模拟套件（含浅/深色播放器面板计算样式及零边框回归，21 项通过）全部通过；真实 YouTube 站内实测待验证。

2026-11-20 移除字幕自由拖动，并重建统一的 `0～100%`（`0.1%` 精度）有效移动区域百分比坐标系（`positionVersion: 2`，默认 `X=50%、Y=93%`，水平 `5%` / 垂直 `3%` 安全边距）。开启「字幕位置调整」后直接展开 X/Y 滑块、紧凑可编辑数字输入框与重置入口；移除拖动提示、折叠详情、Pointer Capture/手势协调与顶层写入口 `SAVE_SUBTITLE_POSITION`。旧版 `(0, 0)` 迁移为 `(50, 93)`，其余旧坐标按基准线性映射并幂等持久化。独立设置页已同步新坐标范围、预览位置计算及跨入口同步。`bash scripts/verify-fast.sh --format` 与完整 Chrome 模拟套件（含四角/边中点/中心边界、0.1% 微调、非法输入保护、Cue 换行与双语稳定性、v1→v2 迁移、原生回退、普通/剧院/全屏及重启持久化）全部通过；真实 YouTube 站内实测待验证。

2026-11-20 修复位置编辑遮挡问题。实站播放器复现字幕层级从 2147483646 降到 1，落到层级为 10 的视频下面。改为保留绘制层级并按现有字幕文字委托命中。实站播放器用合成译文及可信鼠标复验可见位移、位置写回和播放不中断。Node 回归覆盖空时间轴启动。Chrome 合成轨覆盖加载期间的原生回退、双层互斥、普通／全屏／模拟剧院尺寸拖动、滑块同步、取消、切换视频及重启恢复。实站原生字幕和真实译文的端到端拖动尚待验收。

同日按真实 YouTube 普通模式的原生字幕 Tooltip 实测结果校正 YTT 样式，并将 `#ytt-player-tooltip` 字重从 500 调整为 400（配合 `-webkit-font-smoothing: antialiased`）以减轻中文标签过粗观感；两者高 27 px，距按钮上缘 22 px，使用 30% 不透明度背景、8 px 圆角和透明底键帽，字号 13 px。四语、键帽、全屏定位、深浅色及原有快捷键通过 Chrome 模拟回归；真实 YouTube 视觉对照仍待验收。

小面板直接显示字幕设置，移除头部、底栏、大预览和背景选择。Chrome 模拟页面已验证 iframe 无预览占位、独立设置页保留背景选择、两处外观同步及点击外部关闭。真实 YouTube 的面板视觉和主题仍待验收。

播放器按钮使用半透明「字幕翻译」提示和独立键帽。Chrome 专项验证悬停、键盘聚焦、按钮上方居中、深浅主题、全屏及尺寸变化、四语切换、控制条重建及原快捷键。键帽分别使用运行环境的 macOS 平台和模拟 Windows 平台验证。

- `bash scripts/verify-fast.sh --format` 通过文档与架构检查、19 个 Node 测试入口、Git 空白检查和本地 Prettier 3.9.10。架构守卫报告 Worker 行数软阈值预警。新增 Worker 代码只接线位置授权、串行合并和界面语言。
- 完整 Chrome 模拟套件退出码为 0，解析器 21 项通过。独立设置页、拖动生命周期、重启时位置保留、CC、换轨、SRT 及 Tooltip 回归均通过。
- 在两个未登录的真实 YouTube 播放页验证了按钮悬停、提示上方居中（8 px 间距）、macOS 键帽和点击打开面板。启用原生 CC 后，第一个样本仍在等待字幕，第二个返回 `CAPTION_EMPTY_RESPONSE`。实站自由拖动、真实译文、深浅主题、剧院和全屏仍待验收。Windows/Linux 键帽仍待原机验证。

## 视频简介（2026-11-19）

播放页简介新增顶部「收起」、原位翻译和独立的原文/译文切换。设置页在标题翻译区域新增默认开启的开关，开关与已缓存译文独立。详见[简介接口约定](CONTRACTS.md#视频简介与快捷收起)。

- `bash scripts/verify-fast.sh --format` 通过文档、架构、19 个独立 Node 测试入口、Git 空白及 Prettier 3.9.10 检查。
- 完整 [Chrome 模拟套件](PROJECT_MAP.md#chrome-模拟页面) 退出码为 0，解析器 21 项通过。简介用例覆盖原生展开与收起、主题文字颜色、翻译任务隔离、长文本与受保护内容、缓存与开关、动态节点、SPA 及迟到响应。测试使用合成凭据和模型响应。

快捷收起补修的 Chrome 专项回归覆盖了已渲染但隐藏的播放页容器恢复可见时的按钮挂载，以及展开后委托原生收起。简介翻译补修的完整 Chrome 模拟回归覆盖了跨视频复用正文容器时拒绝旧节点和迟到结果，以及重建相同文字的节点后继续翻译。

已在公开 YouTube 播放页观察原生简介结构、播放量行和展开/收起时正文节点的变化。真实页面加载本次扩展后的布局、不同页面变体及真实 DeepSeek 翻译待验证。

## 悬浮翻译按钮可见性（2026-11-19）

新增默认关闭的「自动淡化悬浮按钮」。开启后闲置 8 秒过渡到 35%，悬停、拖动、翻译和反馈期间恢复全亮。配色随 YouTube 主题切换，设置即时同步并由 Chrome 持久保存。设置键和生命周期见[悬浮翻译按钮约定](CONTRACTS.md#悬浮翻译按钮)。

- `bash scripts/verify-fast.sh --format` 通过文档、架构、18 个独立 Node 测试脚本、Git 空白与 Prettier 3.9.10 检查。Prettier 使用临时 npm 缓存离线执行。
- 完整 [Chrome 模拟套件](PROJECT_MAP.md#chrome-模拟页面) 退出码为 0，解析器 21 项通过。悬浮按钮用例覆盖默认关闭、闲置时限与 35% 不透明度、悬停与离开、拖动和位置恢复、点击翻译与反馈、动态主题、即时设置、SPA、刷新、全屏及 Chrome 重启。真实 YouTube 的主题对比度、页面交互和真实翻译请求仍待人工验证。

## 最近生产代码测试基线（2026-11-18）

以下保留 2.2B-2 完成时的实际记录，不表示后续文档维护重新运行了生产测试。完整 Node 套件 **18 个独立入口通过**（Node.js v24.18.0）：

```sh
for f in tests/*-tests.js; do
  case "$f" in
    tests/parser-tests.js|tests/service-worker-cache-tests.js) continue ;;
  esac
  node "$f" || exit
done
```

其中会话生命周期 **22 组**、Reader 生命周期 **6 组**；覆盖身份/换轨/导航、取消与迟到结果、导出补齐/失败恢复及资源释放，另有控制器、字幕缓存、Overlay 和 SRT 回归。具体断言见[生命周期回归与清理判据](CONTRACTS.md#生命周期回归与清理判据)。

完整 Chrome 模拟套件退出码 **0**：字幕 CC/轨道/播放器/清理/SRT、其他页面功能、授权、IndexedDB 竞争及重启回归通过；解析器 **21 项通过、0 失败**。

```sh
YTT_CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node tests/title-detection-browser-tests.mjs
```

沙箱内启动出现 `Chrome exited: null`；沙箱外使用临时配置运行成功。测试只使用合成字幕、凭据和响应，没有调用真实 DeepSeek。通过本机 npm 缓存的 Prettier 3.9.10 CLI，对 README 所列全部自维护源码、测试、图标和 manifest/config 执行 `--check`，全部通过；`git diff --check` 通过。核对 manifest 的 Exporter → Controller → SubtitleSession → content 经典脚本加载顺序，manifest 未改动。

## 当前文档维护验证（2026-11-19）

`node scripts/check-docs.js` 通过：本地链接/章节锚点、地图文件引用及限定目录内的模块登记有效；`node scripts/check-docs.test.js` 的 16 组临时目录用例通过。检查器源码的 Prettier 3.9.10 检查及 `git diff --check` 通过。本次仅修改文档和专项检查文件，未重跑生产代码测试；不据此扩大上述生产基线或实站验收范围。

双 AI 治理维护验证（2026-11-19）：新增 `.agents/`、`docs/plans/_TEMPLATE.md`、`scripts/check-architecture.js` 和 `scripts/verify-fast.sh`，历史快照归档至 `docs/snapshots/`。`node scripts/check-architecture.js`、`npx --yes prettier@3.9.10 --write scripts/check-architecture.js`、`node scripts/check-docs.test.js`（16 组）及 `bash scripts/verify-fast.sh --format`（18 个独立 Node 测试脚本）均通过，Prettier 使用本机 npm 缓存离线执行。

Git 开发基线 `baseline-2026-11-19` 指向 `36491d1`。在该提交重新通过文档与架构检查、18 个独立 Node 测试脚本及 Git 空白检查，并使用本机已有的 Prettier 3.9.10 CLI 完成格式检查。Chrome 模拟结果沿用上方生产代码基线，本次未重跑。提交与回滚步骤见 [AGENTS.md](../AGENTS.md#git-回滚)。

## 待验证范围

- 未验证真实 YouTube 的 CC、人工/自动轨、SPA/播放器重建、断网恢复、原生时间轴/文字稿与导出组合；Chrome 生命周期用例仍为合成中文轨，异步翻译竞争由 Node 受控响应覆盖。
- Reader 已发出桥请求仍无主动取消接口，迟到结果靠身份守卫丢弃，再由原有超时清理。页面级导航/面板发现轮询和 Reader dispatcher 随文档存活；未改写 pagehide/BFCache 恢复。
