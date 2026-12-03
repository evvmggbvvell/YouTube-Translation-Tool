# 计划：开发者执行环境标识

- **状态**：已完成
- **创建日期**：2026-11-29
- **目标范围**：为现有运行入口提供按需的只读环境诊断，为播放器 iframe 提供稳定的 DevTools 定位线索。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 职责 | 可变状态与依赖 |
| --- | --- | --- | --- |
| `src/shared/debug-context.js` | 新建 | 注册一次 `YTT.debug.context()` 并投影最小快照 | 只保存当前世界的识别函数，读取现有路由辅助函数与运行时版本 |
| `src/content/live-chat-receiver-translation.js` | 扩展 | 在已有的场景守卫前接入诊断，由现有 `readLiveContext()` 提供 live/replay/unsupported | 聊天身份仍归接收模块，只有情境类型进入诊断 |
| `src/content/player-panel-host.js`、`src/panel/panel.html`、`src/settings/settings.html` | 扩展 | 设置自有 iframe 的固定 name/title 以及文档标题 | 现有宿主持有 iframe 和生命周期 |
| `src/background/service-worker.js` | 接线 | 加载共享诊断 | Worker 只使用运行时版本和自身路径 |
| `src/injected/page-bridge.js` | 保留 | 以 Sources 中的脚本路径和默认页面执行环境识别为 `YTT.MainBridge` | 沿用 MAIN 边界，不注册诊断全局或消息接口 |

## 2. 数据流与边界变更

- Console 调用 → 读取命名空间下的只读函数 → 就地获取当前路由、frame 关系和尺寸 → 返回新建并冻结的快照。Worker 的 frame 和尺寸字段不适用。
- 普通页面复用现有 Watch、Shorts、标题、社区、频道等路由辅助函数。路径采用固定路由片段或脱敏模板，例如 `/shorts/:id`、`/@:handle`，无法安全归类时省略原始路径。查询、片段、频道身份、视频身份均不进入返回值。
- 扩展文档根据自身扩展 origin 和精确路径识别。播放器 iframe 使用现有 ID `ytt-settings-panel-frame`，计划使用 `ytt-player-panel` 作为 name，title 保留已有中文职责并追加逻辑标识。
- 新增消息、存储与缓存键、Chrome 权限均为零。共享脚本加入已有普通和聊天 ISOLATED 入口、播放器与设置页以及 Worker。已有脚本相对顺序、匹配范围、世界和 run_at 不变。播放器引用的共享文件沿用已有 YouTube WAR 范围。
- 诊断按调用读取，不监听导航或全屏，不新增日志、计时器、观察器或网络请求。快照只接收白名单字段，因此无需新增 Logger 或写入日志。

## 3. 调查结论与设计取舍

- manifest 的 MAIN 与普通 ISOLATED 均为顶层、document_start，匹配 YouTube 并排除 `/live_chat*`。聊天 ISOLATED 为 document_idle、all_frames，匹配该前缀，业务再做精确路径和嵌入归属检查。扩展 panel、settings 和 Worker 各有独立入口。多个脚本属于同一世界时，脚本数量不能用来推断 Console 上下文数量。
- Chromium 普通扩展隔离世界的名字由注入宿主设置。DevTools Console 先用执行上下文标签，必要时回退到 frame 显示名及 origin。子 frame 显示名可包含 frame name 和 URL 显示片段。iframe title 和 document.title 分别帮助在 Elements 和文档层定位，Console 选择器的 frame 回退逻辑不读取这两个 title。
- 播放器宿主按宿主实例复用已创建的 iframe，关闭时隐藏。静态检查未看到每次打开都新建 iframe 的路径。尚无用户所见约 11 项的 frame/context 实测映射，无法据此判断重复挂载或泄漏。后续合成 Chrome 使用 frameId 与执行上下文配对，单独记录实际菜单显示验证情况。
- 不使用扩展全局改名、网页 MAIN 全局、额外世界、后台转发或调整 YouTube 自有 frame 属性。优先用 Elements 搜索现有 ID，接着用 Console 中的 frame name 或 Application 的 Frames 核对 `panel.html`。

## 4. 分步执行清单

- [x] 核对仓库和 Chromium/DevTools 实现，建立计划。
- [x] 获确认后实现诊断入口、只读快照和自有文档标识。
- [x] 执行定向 Node、公共静音 Chrome 合成验证与 `bash scripts/verify-fast.sh`。覆盖同名隔离世界与 frame 的归属、面板开关/SPA/全屏、直播和回放及敏感数据边界。
- [x] 更新 README 开发者指南、项目地图、接口合同与状态页。归档计划并独立本地提交。

## 5. 交接备注

- Chrome 158 原生 Console 菜单已选中 `ytt-player-panel (panel.html)`。静音合成页面通过 CDP 核对归属与生命周期。
- 既有直播草稿输入行高度断言在原 HEAD 复现。其他结果与接续入口见 [状态页](../../STATUS.md#开发者执行环境标识2026-11-29)及 [开发者指南](../../../README.md#开发者执行环境定位)。
- 本归档随独立功能提交保存。其他工作区变更保留。
