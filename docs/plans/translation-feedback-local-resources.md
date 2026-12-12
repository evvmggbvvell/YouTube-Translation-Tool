# 计划：翻译反馈简化与 Chrome 本地语言包管理

- **状态**：规划中，待确认
- **创建日期**：2026-12-12
- **目标范围**：简化按钮反馈并列出本次必需的原生语言包编号、名称、证据状态及准备方式。产品分两个独立提交。保留按钮位置、触发方式、各场景翻译策略及原生管理入口。无云端回退、付费调用、打包或推送。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| src/content/page-translation-button.js | 扩展 | 汇总各场景结果及十二语反馈 | 翻译执行 | 当前点击及提示期限 | 场景结果、i18n |
| src/content/local-translator.js | 复用及必要扩展 | 语言候选、检测器、语言对检查与创建、进度与受控错误 | UI 和持久化 | 每个引擎实例的译者和检测器 | Chrome 内置 API |
| src/content/chrome-local-executor.js 和各场景调用方 | 扩展 | 传递待核实的资源上下文和操作入口 | 推测底层包 | 各自当前有效任务 | 现有本地引擎及请求链 |
| src/background/service-worker.js 及现有路由 | 扩展 | 授权校验、复用设置页聚焦与定位 | 下载与翻译业务 | 短暂导航请求 | 现有设置入口 |
| src/settings/local-resources.js | 新建 | 设置页内按版本表计算并展示依赖、检查、批量准备与重试 | 持有页面翻译任务 | 文档内去重队列、状态、取消句柄 | LocalTranslator、现有语言名称和国际化 |

## 2. 数据流与边界变更

- 原按钮点击立即显示「正在翻译」，保留现有并行分发和进度回调，仅内部使用统计。聚合所有适用结果后正常成功、已译或缓存命中显示「翻译完成」。无有效内容提示「暂无可翻译内容」，全部同语提示「无需翻译」。确需展开、滚动或打开评论时提示操作。部分失败保留成功结果并指明受影响内容和可操作原因，全部失败优先展示明确原因与重试办法。忽略取消和过期结果，保留语言切换重绘、提示期限及防重入。
- 本地执行中使用实际检测或已知源语言和任务目标，混合语言收集实际遇到的组合并去重。未识别不猜测，检测器未就绪单列。页面、字幕、评论及聊天收发在现有错误区域提供「管理语言包」，不改变正常操作。只经用户点击进入设置。
- 拟新增 OPEN_LOCAL_RESOURCES，限定既有授权 YouTube 文档、聊天及播放器面板，按场景复核文档和视频身份。只收严格白名单的检测器标记及有界、校验规范化的语言对列表。沿现有本地结果链按需增加受限资源字段并同步收发校验。Worker 复用设置页打开、聚焦及并发合并，向指定可信设置文档交付一次性定位参数，兼顾冷启动与已打开页。不传原文、凭据、任意 URL 或自动下载指令。保留原 OPEN_EXTENSION_SETTINGS 合同。
- 设置页「翻译服务 → Chrome 本地翻译」展开定位，使用本地化名称如「日语 → 简体中文」。可手动多选原文语言，以当前目标为默认，带入任务时尊重实际目标。管理选择不改翻译偏好。提供重新检查、单项准备、统一准备、失败重试及原生管理入口。
- 仅 settings.html 在管理器前加载 local-translator.js，复用 createEngine、checkPairAvailability、ensureTranslator 及检测器接口。无新增存储或缓存键、权限、后台脚本或页面注入需求。
- 仅用户操作触发准备，防重复并限制并发，激活失效时明确提示再次点击继续。按组合独立处理结果，仅使用有效 downloadprogress 事件，缺失时显示不定进度，以创建成功为准。切换选择、关闭页面时取消失效工作、释放实例和监听，隔离迟到结果。聚焦时只复查。准备后提示返回原页点击原操作重试，在原上下文复核，禁止跨导航重放。

## 3. 原生语言包清单与准备方式（待确认）

### 3.1 版本依据与计算规则

本机 Google Chrome 的 Info.plist 为 158.0.8127.108。以下仅针对 Chromium 同名标签的桌面源码，内部实现可能随版本变化，不作为永久公开合同。

1. [GetBestFitLanguageCode](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.108/chrome/browser/on_device_translation/translation_manager_impl.cc#263) 先将 he 主标签转为 iw，再按支持列表做最佳匹配。[语言代码表](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.108/components/on_device_translation/public/supported_languages.cc) 区分 zh 与 zh-Hant。复用 YTT 候选探查，优先使用实际译者返回的匹配语言。创建前仅采用已在目标版本核实的匹配规则，不直接截掉地区或脚本标记。
2. [CalculateRequiredLanguagePacks](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.108/components/on_device_translation/public/language_pack.cc#60) 对匹配后的代码调用 ToSupportedLanguage。同语与未知代码均返回空集合，产品须区分无需翻译与无法映射。英语参与时取另一语言的一个键，两个不同非英语语言取各自对应键的集合。
3. 设置页管理模块内用独立纯函数按 [LanguagePackKey 和 kLanguagePackComponentConfigMap](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.108/components/on_device_translation/public/language_pack.h) 查每个键的 language1、language2，按配置顺序转为代码。禁止凭翻译方向或固定 en 前缀拼接。按包键去重，保留每个组合到必需包的关联。
4. [原生页面处理器](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.108/chrome/browser/ui/webui/on_device_translation_internals/on_device_translation_internals_page_handler_impl.cc#67) 用空格、短横线、空格连接两端代码，[原生模板](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.108/chrome/browser/resources/on_device_translation_internals/app.html.ts) 直接呈现名称。YTT 同时显示紧凑编号和可复制的原生查找文本。

以下为源码静态推导，简体中文以最终匹配 zh 为条件。未证实所有地区别名都匹配到该代码。

| 实际翻译组合 | 匹配代码 | 必需键 | 必需编号 |
| --- | --- | --- | --- |
| 日语 → 简体中文 | ja → zh | kEn_Ja、kEn_Zh | `en-ja`、`en-zh` |
| 韩语 → 简体中文 | ko → zh | kEn_Ko、kEn_Zh | `en-ko`、`en-zh` |
| 英语 → 日语 | en → ja | kEn_Ja | `en-ja` |
| 德语 → 简体中文 | de → zh | kDe_En、kEn_Zh | `de-en`、`en-zh` |

编码时为完整版本表记录标签、来源和回归样例。核实浏览器版本识别精度，不凭主版本推定所有补丁一致。版本、别名或配置无法确认时标「依赖待核实」，可列出注明参考版本的候选并引导原生核对，不宣称清单完整。目标版本无法满足编号要求时暂停并请用户确认，不以仅显示组合交付。

### 3.2 用户界面与证据

在实际组合下直接展开「本次必需语言包」。例如日语 → 简体中文匹配 ja → zh，尚无可用性证据时显示如下。

| 必需编号 | 对应语言 | Chrome 原生查找文本 | 状态 | 操作 |
| --- | --- | --- | --- | --- |
| `en-ja` | 英语 ↔ 日语 | `en - ja` | 状态未知 | 查看准备指引 |
| `en-zh` | 英语 ↔ 简体中文 | `en - zh` | 状态未知 | 查看准备指引 |

- 多选时每个包仅一行，标明哪些组合需要它，如韩语和日语译简中共用 en-zh。每行可复制原生名称并打开 chrome://on-device-translation-internals/，引导用户找到同名条目、核对状态，按需使用 Chrome 自身安装操作，返回后复查。保留现有原生管理按钮，不读取、操控或承诺自动定位内部页面。
- 必需性来自版本表，可用性来自独立证据。[Chrome 官方说明](https://developer.chrome.com/docs/ai/translator-api) 指出创建前可能隐藏下载状态。downloadable 仅表示组合待准备或确认，downloading 仅说明组合准备中，available 或创建成功仅证明对应环境的组合可用。禁止把多包组合结果或进度拆给每个包。
- 对已确认仅依赖一个包的对应语言对，若当前环境明确返回 available 或成功创建，可标「已验证可用」，注明验证语言对、环境和时间，不称已安装。「需要准备」仅在有明确单包证据时使用，例如用户从原生页核对该条目未安装后主动标记，注明用户核对、本次有效，可撤销。没有充分证据一律「状态未知」，提供核对方式。环境变化或证据冲突时清除过期结论。检测器、运行库或策略问题不得归因到具体包。
- 「一键准备所需资源」按实际翻译组合调用 Translator.create()，按已匹配的有向组合合并重复请求，串行处理共享依赖，逐项复查并跳过已就绪项。共享包只列一次，仍需分别验证不同组合。底层下载由 Chrome 管理，公开 API 无按编号安装接口。单包指引不触发组合下载。进度与失败只展示在实际操作层级，失败可单独重试。区分不支持、激活失效、权限限制、API 缺失和原因不明，不凭异常名猜测。
- 设置页准备成功后仍需原页面复核。若扩展页 API 不可用，记录证据并提出原生手动准备与原页手势方案，获确认后再调整。

### 3.3 必须通过的验收

- [ ] 目标 Chrome 实测日语译简中，对照原生页面确认完整编号、语言顺序、可读名称、必需关系和可复制查找文本。仅显示组合或缺任一必需编号均不通过。
- [ ] 四组样例逐项核对，覆盖反向、同语、不支持、未知版本、zh-CN / zh-Hans / zh、zh-TW / zh-Hant / zh-HK、he / iw 和地区变体。验证繁体包独立，未确认别名不冒充已匹配。
- [ ] 多组合共享包去重且保留关联，用户能逐包区分已验证可用、需要准备与未知并查看证据。模拟隐私遮蔽、过期和失败，downloadable 不得产生未安装结论。
- [ ] 单包指引可到原生页核对，统一准备只调用真实组合接口。覆盖重复点击、激活失效、无进度事件、失败重试和返回原页。禁止虚构百分比、单包安装接口或安装状态。

## 4. 分步执行清单

- [ ] Step 1 简化反馈并更新十二语、结果聚合回归、静音 Chrome --floating-button-i18n-only 和相关文档（commit 待填）
- [ ] Step 2 先验证版本匹配、原生编号、真实设置页 API 暴露及无下载探查，再实现管理与联动。覆盖本地引擎、路由授权、跨页定位、激活、进度、取消、失败重试及十二语，静音 Chrome --settings-2c-only、--local-engine-only 及受影响场景（commit 待填）
- [ ] 每步运行 bash scripts/verify-fast.sh、相关格式检查，检查 README、PROJECT_MAP、CONTRACTS、STATUS 并同提交更新。复核公共静音入口及刷新、SPA、Shorts、换视频静音。区分模拟、真实下载及实站验收。收尾归档计划。

## 5. 交接备注

- 已完成工作区、现有实现及官方能力调研。基线 feature/ai-captions 596cc6e，保留原未跟踪 Manrope/、YTT-icon-128.png、YTT-icon.svg。
- 待确认原生编号清单、逐包核对、组合准备与原页手动继续。尚未修改产品代码、运行测试或验证真实资源。
- 续接入口为 page-translation-button.js 的 translatePage 和 local-translator.js 的 createEngine。
