# 计划：播放器字幕小面板、自由拖动与按钮提示

- **状态**：已实现并完成模拟回归，实站字幕待验证
- **创建日期**：2026-11-19
- **目标范围**：精简播放器内的字幕小面板，增加当前视频内的字幕位置调整，并更新控制条字幕翻译按钮的提示。独立设置页沿用共享结构及现有交互，页面侧边悬浮翻译按钮及字幕翻译流程维持当前行为。
- **开工基线**：`main` 的 `0c4552d`。创建计划前工作区与暂存区干净，无其他进行中的计划。编码前再次核对，只有本计划尚未提交。

## 1. 模块职责与状态所有权

| 模块路径 | 变更 | 职责及独占状态 | 允许依赖 |
| --- | --- | --- | --- |
| `src/panel/panel.{html,css,js}` | 扩展 | 按初始化上下文隐藏预览或重排同一组位置节点。管理基础卡片第四行、折叠状态和输入反馈 | SubtitleAppearance、UILanguage、现有面板桥及设置更新接口 |
| `src/content/player-panel-host.js` | 扩展 | 校验 iframe 位置编辑事件、回发开关状态及上下文标识。排除受控字幕文字热区与面板点击关闭的冲突 | 入口提供的窄回调、原有 iframe 桥 |
| `src/content/content.js`、`subtitle-session.js` | 扩展接线 | 入口单独持有当前视频的编辑许可，Session 只在当前 Overlay 上转发许可和已校验的坐标提交。会话身份和换轨仍由 Session 管理 | PlayerPanelHost、SubtitleSession、已有外观读取与更新通知 |
| `src/content/subtitle-overlay.js`、`subtitle-presentation.css` | 扩展 | Overlay 独占活动 pointer、内存坐标草稿、字幕几何和临时事件。按可见视频和实际字幕尺寸裁剪，复用现有字幕节点及原生恢复路径 | SubtitleAppearance、Session 回调、播放器和视频 DOM |
| `src/shared/subtitle-appearance.js`、`src/background/service-worker.js` | 扩展 | 共享坐标规范化。Worker 通过现有串行队列合并最小字段补丁，持有持久写入顺序 | Chrome runtime 和已有 `subtitleAppearance` |
| `src/content/youtube-player-controls.js`、`src/shared/ui-language.js` | 扩展 | 按钮模块拥有提示节点、锚点、显隐及清理。共享词表查找只作用于 YTT 节点 | 现有运行设置、UILanguage、播放器样式 |

## 2. 数据流与边界变更

- **编辑数据流**：iframe 药丸开关 → 既有 `YST_SETTINGS_PANEL` 桥 → 宿主核对 iframe window、扩展 origin、消息类型、布尔值和当前上下文 → 入口更新当前视频编辑许可 → Session 转发给 Overlay。首次打开、重开及视频切换时由宿主回复真实状态。收起小面板可保留同视频编辑许可，视频切换及 pagehide 清除许可，播放器替换清除旧手势。
- **拖动数据流**：已渲染字幕文字接收左键 Pointer Events → Overlay 捕获 pointer 并将视口位移换算成视频内坐标 → 仅在内存中重排 → 有效 pointerup 向 Worker 提交两轴 → 已有外观变更通知使内容与两个设置入口重新读取同一份数据。精确滑块即时预览并合并持久写入，重置提交默认值，外部位置更新取消冲突的未完成草稿。提交失败恢复最近有效位置。无可拖字幕时，Overlay 保持鼠标穿透。
- **新增消息**：面板桥新增位置编辑请求及状态回执。Worker 新增仅允许当前 YouTube 播放页顶层内容脚本调用的位置专用消息，核对视频 ID、字段白名单、坐标整数及范围。现有 iframe 和设置页继续使用 `UPDATE_SUBTITLE_APPEARANCE`，通用外观写入权限维持现有范围。Tooltip 补充既有运行设置的 `uiLanguage` 字段及对应设置广播。
- **坐标与兼容**：优先使用 `subtitleAppearance.positionX`（−50～50）和 `positionY`（−100～40）的整数百分比，默认 0/0。X 按视频宽度、Y 按视频高度，从现有字幕基线换算。保留普通模式 9%、全屏 10% 的底部基线。用可见画面与字幕实测尺寸裁剪，根据短字幕、换行、双语、剧院、全屏与缩放的四边极限验证旧范围和整数步长。已确认关闭自定义样式时继续应用已保存的非零位置，字体等继续走原生外观。独立设置页位置卡片、滑块范围、启用条件和预览仍按现有逻辑。
- **原生字幕**：继续使用现有原生回退、样式和隐藏 class。对实际可测量的原生字幕回退，评估用播放器作用域的临时 CSS 偏移复用已保存位置，并在停止时清除。无译文或尚无 Overlay 时保留原生显示，记录实际验证到的范围。自由拖动优先使用当前 YTT Overlay，只在可见文字上开启热区。
- **旧坐标范围验证**：横向居中基线最多向两侧各移动半个视频宽度。底部基线的向上余量小于一个视频高度，向下余量为普通 9% 或全屏 10%。短字幕、长行、双语尺寸和小尺寸纵向画面均通过整数四边回算单测。Chrome 模拟中实际鼠标拖动触达四边并自动保存。现有范围足够，继续使用旧数据。
- **取消与清理**：取消、失焦、丢失捕获、seek、视频或播放器替换、字幕消失及关闭编辑时释放活动手势。验证合成 click 不传到播放器。对完成的有效拖动只写一次，独立保存不同字段时使用 Worker 原子式串行合并。
- **面板关闭**：首行从基础设置开始，移除整个头部（含标题和 X）、底栏（含语言、模型与快捷键）及大预览和背景选择。根据实际内容缩高，继续支持外部点击和 Esc。外部关闭与活动拖动独立，保持 pointer 捕获及已保存位置；视频切换及刷新只重置临时编辑开关。
- **存储、缓存和加载**：沿用现有键、格式、CC 和译文协议。仅将已有 `ui-language.js` 挂到普通页 ISOLATED 列表，供按钮查询当前界面词条。维持既有脚本相对顺序及 manifest 权限。

## 3. 已定决策

- 小面板的基础卡片按翻译开关、节省 Token、双语、位置调整排列。位置开启后显示「现在可以自由拖动字幕」与默认折叠的「精确调整字幕位置」。继续复用同一组 X/Y 滑块和重置入口。
- Tooltip 采用播放器内随按钮挂载的半透明提示。其锚点为按钮中心，提示位于按钮上方。macOS 显示独立 `⌘`、`C`，Windows/Linux 显示现有 Alt 绑定的独立 `Alt`、`C`。现有 Meta+C、Alt+C、Esc 和复制行为保持原样。
- 排除复制共享设置 UI、持久化编辑许可、增加确认按钮、增加第二套字幕渲染和通过页面桥转发特权外观写入的方案。

## 4. 分步执行清单

- [x] 精简小面板预览、头部和底栏，验证外部关闭、独立设置页背景选择、样式同步和无占位，随改动更新文档（commit `4c9e7e3`）。
- [x] 实现位置开关、精确调整与拖动，补充坐标、授权、保存、取消及 Chrome 生命周期回归，随改动更新文档（commit `b8067d4`）。
- [x] 实现并验证播放器按钮 Tooltip，检查本地化、定位、交互和按钮重建，随改动更新文档（本文件的归档提交 `feat: refine the player subtitle tooltip`）。
- [x] 运行 `bash scripts/verify-fast.sh --format`、完整 Chrome 模拟套件和 Git 检查。同步 README、PROJECT_MAP、CONTRACTS、STATUS，记录实站结果并归档本计划。

## 5. 交接备注

- **已完成**：快速门禁及完整 Chrome 模拟套件通过。实站普通模式验证播放器按钮、Tooltip 和面板入口。
- **当前阻塞 / 未验证项**：两个实站播放页未能取得可用于直通的字幕轨，分别处于等待字幕和 `CAPTION_EMPTY_RESPONSE`。实站自由拖动、真实 DeepSeek 译文、各种原生字幕 DOM 和真实剧院／全屏仍待验收。
- **下一步入口**：`src/content/subtitle-overlay.js` 的 `getVideoFrame`、`handlePositionPointer` 和 `applyNativePosition`，`docs/CONTRACTS.md` 的播放器字幕位置约定，Chrome `--player-subtitle-only` 专项。
