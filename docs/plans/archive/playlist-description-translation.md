# 计划：播放列表简介翻译与原文切换

- **状态**：已实施，待用户最终视觉与真实模型验收
- **创建日期**：2026-11-30
- **范围**：频道首页的单个播放列表模块、独立播放列表详情页左侧信息面板及其原生简介弹层。标题和简介共享切换按钮。

## 1. 模块职责与状态所有权

| 模块 | 职责与状态 |
| --- | --- |
| `src/content/title-detector.js` | 识别并复核频道首页模块与独立详情标题的播放列表身份，供两种正文共用。 |
| `src/content/video-title-translation.js` | 保留现有标题翻译，按已确认的播放列表渲染器及身份管理共用按钮和原文显示意图。 |
| `src/content/video-description-translation.js` | 复用现有正文拆分、文本节点编辑与恢复、模型请求、缓存查找和取消；管理简介预览、原生弹层及其节点重建。 |
| `src/background/service-worker.js`、`src/background/video-description-translation.js` | 在既有简介消息中校验播放列表身份和允许的路由，由现有处理器复用简介翻译、缓存和请求协调。 |

## 2. 数据流与接口

- 现有页面翻译入口启动标题和简介各自的请求。两个结果各自校验身份和正文，成功一项即可注册按钮，晚到的一项按当前显示意图渲染。自动恢复仍只查找缓存。
- 已实查 TED 频道首页的 `ytd-shelf-renderer`。单个播放列表链接位于 `h2`，正文为 `.grid-subheader > yt-formatted-string#subtitle`，视频由同一模块的 `#contents` 渲染。按钮在有正文时紧跟 `#subtitle`，空简介时放在标题行后。
- 已实查 TED Intersections 独立列表。`yt-page-header-view-model` 中，标题、创建者与统计、`yt-description-preview-view-model`、`yt-flexible-actions-view-model` 按顺序排列。按钮插在简介组件之后，空简介时放在标题组件下。展开仍由原生截断组件驱动，弹层正文用 `engagement-panel-page-headers-description` 下的 `ytd-message-renderer #message`，按当前列表身份和原始正文校验后应用共用的显示状态。
- 扩展 `LOOKUP_VIDEO_DESCRIPTION` / `TRANSLATE_VIDEO_DESCRIPTION` 的互斥身份字段 `playlistId`。Worker 只在频道首页或列表详情接受该字段，详情页须匹配路由 `list`。简介预览和完整正文沿用现有分段与摘要构造，使用 `playlist-description-preview` / `playlist-description` 缓存命名空间。现有视频简介消息与缓存继续按视频身份处理。
- 沿用已有标题显示模式和简介翻译设置。使用已有按钮样式、简介模型及全局缓存设置。加载顺序、存储格式与扩展权限沿用现状。
- 导航、设置变化、列表身份变化及原生节点替换时复核归属；相关请求复用现有取消机制。只还原仍为 YTT 所写的文本节点。按钮按渲染器去重，简介更新时重新确认挂载点。
- 折叠时直接处理当前可读取正文。只取到预览时使用独立预览缓存。完整正文只在用户主动打开原生弹层，且同一列表已有翻译意图时补译。切换原文、自动渲染、刷新、SPA 和节点重建只使用现有译文或查缓存。

## 3. 设计决策

- 标题及简介保持独立请求和缓存结果。切换按钮只持有显示意图，供成功的内容共同使用。
- 保留简介、原生截断和操作按钮的节点。在预览内部处理正文、原生测量文本和展开内容，保留原生展开与关闭入口。
- 标题翻译接口的单条限制为 500 字符，提示词面向标题。播放列表简介使用现有简介的分段和校验。

## 4. 验证清单

- [x] 在真实频道首页和详情页确认原生结构，包含有简介、无简介和展开弹层。
- [x] 用户确认设计，完成检测、渲染和复用链路。
- [x] 回归覆盖部分成功、共用切换、空简介、动态节点重建、SPA 过期响应和缓存恢复。
- [x] 快速门禁和相关静音 Chrome 专项通过。在上述真实页面使用模拟模型响应复查位置、切换与原生弹层。
- [x] 同步 README、项目地图、接口约定和状态。本计划随功能提交归档，可通过本文件的 Git 历史定位提交。

## 5. 交接备注

- **已查页面**：`https://www.youtube.com/@TED/featured` 和 `https://www.youtube.com/playlist?list=PLOGi5-fAu8bGbCMgtuuNf8t-kV28ZhnGa`。
- **当前阶段**：已核对原生页面和模拟模型响应。真实模型请求和用户最终视觉验收待完成。
- **续接入口**：`src/content/title-detector.js` 的 `playlistNameIdentity`、`src/content/video-title-translation.js` 的标题渲染及 `src/content/video-description-translation.js` 的简介预览翻译。
