# 计划：一键恢复默认设置

- **状态**　已完成，已按 2026-12-05 修正指令验收。
- **创建日期**　2026-12-05。
- **目标范围**　在新版独立设置页主内容最底部提供恢复入口。二次确认后恢复普通偏好，保留凭据、翻译缓存、缓存管理配置及用户导入的数据。

## 1. 模块职责与状态所有权

| 模块 | 变更 | 职责及状态所有权 |
| --- | --- | --- |
| `src/settings/settings.html`、`settings.js`、`settings.css`、`src/shared/ui-language.js` | 扩展 | 在切换分类时仍可到达的主内容末尾放置一个无外框区块。`dialog` 使用现有主题和按钮样式，初始焦点落在「取消」，支持 Esc。页面持有确认及提交状态，沿用顶栏反馈和简中、英、日、韩词表。成功后按实际存储值回显。 |
| `src/background/settings.js` | 扩展 | 持有恢复字段白名单和有序写入。复用现有默认值源、规范化和外观串行写入约束，批量覆盖普通设置。 |
| `src/background/service-worker.js`、`src/shared/messages.js` | 扩展 | 在现有路由进行来源、负载和值校验，调用设置模块。使用现有 `storage.onChanged` 按场景广播和取消旧任务。房间临时开关继续由现有房间状态管理。 |
| 独立设置、旧版设置、共享字幕面板及现有场景偏好写入方 | 定向扩展 | 保存携带产生该编辑时的恢复修订号。当修订更新时，丢弃旧计划中的延迟保存、外观补丁及过期回包，重新读取已存快照。普通网页和播放器面板继续只拥有其当前场景的能力。 |

## 2. 数据流与边界变更

- **主数据流**　打开确认框 → 用户确认 → Worker 校验新版独立设置页的扩展来源、顶层 frame、精确路径和仅含 `type` 的消息 → 设置模块在串行队列执行恢复 → 现有存储通知和场景广播 → 页面刷新控件及反馈。非成功回复或存储异常显示失败，允许重试。取消确认时没有恢复写入。
- **新增及修改消息**　新增 `RESET_DEFAULT_SETTINGS`，仅在现有可信设置路由中接收，额外限定 `src/settings/settings.html`。可信扩展文档保留直接保存，通过扩展范围的 Web Lock 将设置写入与恢复串行化。外观、浮动按钮位置、评论及直播发送前默认语言和临时房间自动翻译沿用各自的授权入口，增加修订校验。
- **新增及修改存储键**　新增一个非敏感的本地恢复修订号，与普通默认值合并写入，便于拒绝 Worker 重启前产生的旧编辑。`pageTranslationButtonPosition` 沿用移除键合同，纳入同一写入队列。仅在两步存储均成功后反馈成功。第一步明确失败、位置移除失败、结果无法确认分别反馈失败、部分失败及待重试，按实际存储回显。缓存及数据库键、版本和代次沿用现有合同。
- **生命周期与取消**　先前已进入队列的保存先完成，之后执行默认值覆盖。跨越恢复边界的旧保存、延迟提交与异步响应按捕获的修订拒绝。家族内一致性通过现有设置变更事件维持，直播旧房间偏好按修订失效并使用已恢复的全局默认。保持视频时间轴、原生 CC、原生草稿及文档。由现有场景失效机制隔离旧翻译结果。恢复不进入付费请求、连接测试或下载路径。
- **加载顺序**　共享写入锁在 Worker、两套独立设置页和播放器面板加载，位于调用方之前。

## 3. 依据当前源码确认的范围

| 设置归属 | 恢复的实际字段 |
| --- | --- |
| 界面与通用 | `uiLanguage`、`advancedMode`、`developerMode`、`settingsPageWidth` |
| 基础字幕及全局翻译 | `enabled`、`tokenSaving`、`bilingual`、`modelId`、`targetLanguage` |
| 字幕外观与位置 | 整体替换 `subtitleAppearance`，包含 `enabled`、`font`、`size`、`weight`、`outline`、`box`、`color`、`shadow`、`scene`、`positionVersion`、`positionX`、`positionY` |
| 标题与简介 | `titleTranslateEnabled`、`titleTranslateMain`、`titleTranslateSidebar`、`titleBatchSize`、`translateVideoDescription`。频道名称、频道说明及同用全局配置的场景沿用恢复后的全局语言与模型。 |
| 评论与帖子 | `commentTargetLanguage`、`commentBatchSize`、`commentDisplayMode`、`hideNativeCommentTranslation`、`postDisplayMode`、`postBatchSize` |
| 发送前翻译 | `commentComposerEnabled`、`chatComposerEnabled`、`commentComposerModelId`、`commentComposerTargetLanguage`、`chatComposerTargetLanguage`、`composerCustomPrompt` |
| 直播与回放 | `liveChatTranslateEnabled`、`liveChatAutoTranslateIntervalMs`、`liveChatReceiveModelId`、`liveChatTargetLanguage`。已打开房间的旧临时自动翻译覆盖值失效。 |
| 悬浮按钮和 YouTube 界面 | `autoDimPageTranslationButton`、`pageTranslationButtonPosition`（移除）、`hideYouTubeHomeShorts`、`hideYouTubeGuideShorts` |

- **保留字段和数据**　`apiKey`（含尚存于旧同步区的值）、`geminiApiKey`、`ystCredentialMigrated`、其他现有或未来凭据与安全状态。`cacheEnabled`、`cacheCapacityMB`、`cacheStrategy`、`cacheTitles`、`cacheComments`、`cacheSubtitles` 全部保留。保留 IndexedDB 翻译条目和原始字幕时间轴、包含 `ystTranslation:index` 的历史缓存数据、外部字幕文件及绑定、已安装字幕字体、Chrome 已下载的语言包、会话诊断及兼容数据。单条草稿内的临时编辑与源正文继续由当前编辑器持有。Gemini 连接测试选项是当前页面的临时工具输入；普通模型选择为三个已列出的持久字段。
- **方案约束**　恢复路径只读取或修改明确列出的普通字段和修订号，以白名单封闭未来字段。缓存配置走原保存路径，避免触发容量变更、淘汰或迁移。旧版存储迁移仍由既有读取路径处理。播放器与旧版设置页仅同步恢复结果。

## 4. 分步执行清单

- [x] 实现白名单、并发写入保护、授权路由及既有广播接线。（见本功能提交）
- [x] 实现入口、四语确认和反馈，复核新旧设置页、面板和已打开页面的回显及过期状态隔离。（见本功能提交）
- [x] 补充定向 Node 及静音 Chrome 回归，验证普通偏好逐项复位，凭据及历史／当前缓存完整，缓存配置一致，取消、连点、竞态、失败、重启、授权与四语主题。验证零付费请求、零语言包下载、零缓存清理，运行 `bash scripts/verify-fast.sh`。（见本功能提交）
- [x] 更新 README、项目地图、接口约定及状态，归档计划并完成单一独立本地提交。（见本功能提交）

## 5. 交接备注

- **已完成**　开工前工作区干净，`main` 位于 `9d731fe`；已实现并验证场景。静音 Chrome 专项以隔离临时配置、模拟凭据和真实 IndexedDB 夹具核对存储边界。
- **当前阻塞 / 未验证项**　真实 YouTube、付费模型和语言包实际下载未纳入验收。全仓 Prettier 的 `npx` 入口离线缺少 registry 缓存，使用本地 Prettier 3.9.10 复核，基线 50 个告警文件，本次 49 个，未新增告警文件。
- **下一步最先看的文件**　`src/background/settings.js`、`src/background/service-worker.js`、`src/settings/settings.js`、`src/panel/panel.js`。

- 定向核对结果：`commentTypography(body)` 仅读取原生评论计算样式用于渲染，无持久化偏好，外部字幕 `offsetMs` 归特定视频的绑定记录所有并保留。
