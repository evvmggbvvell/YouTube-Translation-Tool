# 计划：完整国际化第三阶段 3C · 页面内容翻译

- **状态**　已完成三组实现、定向验证和最终门禁。
- **创建日期**　2026-12-09。
- **开工基线**　`main` 位于 `794072a`，开工时工作区干净。基线检查确认四语各 567 个语义 Key，零错误、零警告。
- **目标**　完成 `I18N-08` 和 `I18N-12` 的页面内容控件部分。按评论与帖子、标题与面板、简介与搜索预览分组验证和提交。发送前翻译和直播接收留待 3D。[原始审计](../../audits/YTT_I18N_AUDIT.md) · [3B 归档](i18n-phase-3b-floating-translation.md)

## 1. 模块职责与状态所有权

| 模块 | 本阶段职责 | 现有状态所有者和保留行为 |
| --- | --- | --- |
| `comment-translation.js` | 本地化进行中、带重试操作的失败提示、原译文切换。刷新已挂载的评论和回复控件。 | 评论模块拥有行身份、任务阶段、显示意图、折叠和 Shorts 批次。仅改现有用户可见文案，重试沿用原点击回调。 |
| `community-post-translation.js` | 本地化原译文和扩展自有的展开、收起控件。仅刷新当前控制按钮。 | 帖子模块拥有译文视图、正文和剪裁状态。继续沿用原生展开优先、当前显示方案和 3B 可选错误码。 |
| `video-title-translation.js` | 本地化单条标题及搜索卡片、播放列表共用控件。使用现有已挂载记录刷新标签。 | 标题模块拥有单条和共用控件的显示意图、节点及挂载。标题和简介仍各自拥有翻译结果、请求和缓存。 |
| `native-panel-translation.js`、`player-panel-host.js` | 本地化原生面板内 YTT 翻译按钮及 `aria-label`，并复用 `panel.pageTitle` 更新播放器宿主的 iframe `title`。 | 原生面板管理已注入按钮、原生节点、章节定位和点击处理；宿主管理唯一 iframe、尺寸、显隐、主题与消息。 |
| `video-description-translation.js` | 对 Watch、Shorts 的现有自有控件增加受保护的文案刷新；核查搜索预览和播放列表的共用按钮。 | 简介模块继续拥有来源、原译文意图、折叠、预览及补齐任务。共用按钮文案由标题模块维护。 |
| `channel-description-translation.js`、`channel-name-translation.js` | 复用已有语言读取与 revision 守卫，刷新已有入口、状态和失败提示。搜索卡片共用按钮随标题模块刷新。 | 两个模块各自拥有当前视图、请求、译文和显示状态。已有本地错误提示保留原始错误码供当前语言渲染，通用错误保留语义 Key。 |
| `content.js`、四语资源 | 利用现有设置读取完成点通知缺少语言接线的模块，仅增加必要的文案刷新调用。按需增加四语 Key。 | `YTT.UILanguage` 继续负责当前语言、资源缓存和在途去重；入口不接管各场景状态。 |

## 2. 数据流与边界

- **初始化和切语**　现有 `SETTINGS_UPDATED` → `GET_RUNTIME_SETTINGS` → `UILanguage.load` → 当前 revision 校验 → 设置文案查询语言并调用目标模块的文案刷新。已有独立读取的简介模块复用其原入口并补足缺失的 revision 守卫。资源未就绪或失败时沿用已有显示和英语回退能力。首次挂载和重挂读取当时的有效语言。
- **原地更新**　利用模块已有的已挂载记录、控件节点和阶段或显示状态，只在文案实际不同的时候写入 YTT 自有的文本或辅助属性。搜索和播放列表共用按钮在标题模块的已挂载集合中刷新标签，避开其布局、注册回调和恢复路径。切语不触发正文重绘、重新扫描、缓存查询或翻译入口。
- **错误反馈与迟到结果**　频道页的本地错误界面由现有响应错误码驱动，实时调用 `YTT.Utils.localTranslationError(code, locale)`。保持当前错误提示范围和通用分支，避免通过已格式化字符串猜测分类。3B 的 `includeErrorCode`、请求身份及延迟回调保持现有行为。导航和失效清理由既有所有者执行。
- **边界变更**　无新增 runtime 消息、存储键、缓存键、manifest 加载顺序或权限变更。语义 Key 优先复用 `common.*` 与现有面板和简介资源，并保留翻译、显示切换与恢复原文各自的操作语义。

## 3. 分组执行与验收

- [x] **第一组 · 评论与社区帖子。** 在现有评论和帖子夹具检查四语、失败重试、原译文、折叠、回复、动态挂载及在途切语，保留批次和错误码。通过公共静音 Chrome `--shorts-comments-only`、`--channel-home-posts-only`。提交 `a115b67`。
- [x] **第二组 · 标题、原生面板与播放器宿主。** 标题、宿主及原生面板 Node 专项通过。公共静音 Chrome `--page-content-panels-i18n-only` 通过，使用合成 Watch 夹具和 Mock 标题回包验证同一 iframe、原生章节和在途切语。提交 `74e1dc0`。
- [x] **第三组 · 简介与搜索预览。** 频道简介及视频简介 Node 专项通过。静音 Chrome `--search-results-only`、`--playlist-description-only`、`--description-only`、`--shorts-description-only`、`--channel-text-i18n-only` 通过，覆盖共用控件、状态保持、具体错误原地刷新和迟到结果。第三组与本归档同提交，可使用 `git log -1 -- docs/plans/archive/i18n-phase-3c-page-content.md` 核对。
- [x] **收尾。** 各组纳入相关资源、调用方、测试和必要文档。公共 Chrome 入口核验 `--mute-audio` 与测试视频静音。`node scripts/check-i18n.js` 零错误、零警告，`node scripts/check-i18n.test.js` 两项通过。一次 `bash scripts/verify-fast.sh` 通过，含 33 个独立 Node 入口。本机 Prettier 3.9.10 对比基线无新增格式差异，既有差异仍在。README 现有入口及验证说明仍适用。同步地图、合同和状态并归档 3C 计划。

## 4. 交接备注

- 后续从发送前翻译（`I18N-09`）、直播与回放接收（`I18N-10`）及其消息控件原地切语（`I18N-12` 剩余部分）开始。[状态页](../../STATUS.md)
- 浏览器验收采用合成页面和 Mock 响应，测试记录区分 Chrome、Node 与未验证场景。实站、付费服务、全量浏览器回归和最终多语布局不在验收范围。
