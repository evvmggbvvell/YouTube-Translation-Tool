# 计划：新版设置「通用 → 语言与外观」移除 Language 副标签并新增界面主题设置

- **状态**：进行中（用户已确认仅作用于独立扩展设置界面）
- **创建日期**：2026-12-08
- **目标范围**：
  1. 移除新版设置页「通用 → 语言与外观 → 界面语言」下方的英文辅助文字 `Language`，并将该行高度恢复为与普通设置行一致。
  2. 在「界面语言」与「宽屏布局」之间新增「界面主题」（`uiTheme`：`system` 跟随系统默认 / `light` 浅色模式 / `dark` 深色模式），**仅作用于独立扩展设置界面**（`settings.html` 及 `legacy-settings.html`），实时生效、跨页同步、持久化并接入恢复默认设置；**明确不修改** YouTube 原生页面、内容端自有 UI（播放器面板/悬浮按钮/评论与聊天草稿）及用户自定义字幕外观样式。

## 1. 模块职责与状态所有权

| 模块路径 | 新建/扩展 | 负责什么 | 明确不负责什么 | 独占可变状态 | 允许依赖 |
| --- | --- | --- | --- | --- | --- |
| `src/shared/constants.js` | 扩展 | 在 `DEFAULT_SETTINGS_UI_PREFERENCES` 新增 `uiTheme: "system"`，定义 `UI_THEMES` 与 `uiTheme(value)` 规范化 | DOM 主题应用与存储读写 | 无（只读常量/纯函数） | 无 |
| `src/background/settings.js` | 扩展 | 在 `defaultPreferences()` 包含 `uiTheme: "system"`，接入 `resetDefaults()` 恢复默认设置 | 主题 DOM 渲染 | `chrome.storage.local.uiTheme` 唯一持久事实 | `constants.js` |
| `src/shared/ui-language.js` | 扩展 | 补充「界面主题 / 跟随系统 / 浅色模式 / 深色模式」四语词条 | 主题状态存储与切换 | 词典常量 | 无 |
| `src/settings/settings.html` / `settings.css` / `settings.js` | 扩展 | 移除 `Language` 副标签与 `.language-icon { grid-row: span 2 }`; 新增 `#uiTheme` 下拉选择；读取/保存 `uiTheme` 并实时应用 `:root[data-theme]`（响应 `matchMedia` 与 `storage.onChanged`） | YouTube 内容端或播放器面板主题 | 设置页当前主题偏好 `currentUiTheme` | `constants.js`、`ui-language.js` |
| `src/settings/legacy-settings.js` | 扩展 | 读取 `uiTheme`（含 `system` 跟随 `matchMedia`）与监听 `storage.onChanged` 同步 `:root[data-theme]` | 旧版新增主题控件 | 旧版页当前主题偏好 | `constants.js` |

## 2. 数据流与边界变更

- **主数据流**：
  1. 用户在设置页更改 `#uiTheme` → `settings.js` 立即更新 `document.documentElement.dataset.theme` 并通过 `savePreferences({ uiTheme })` 写入 `chrome.storage.local`。
  2. `chrome.storage.onChanged` 触发：同源设置页窗口（`settings.js`、`legacy-settings.js`）即时同步 `:root[data-theme]` 与控件值。
  3. `uiTheme === "system"` 时，通过 `matchMedia("(prefers-color-scheme: dark)")` 的 `change` 监听实时响应系统深浅色切换；`light`/`dark` 时忽略系统变化并保持固定主题。
  4. 「恢复默认设置」通过 `YTT.BackgroundSettings.resetDefaults()` 将 `uiTheme` 复位为 `"system"`，保留 API Key、翻译缓存与字幕外观。
- **新增/修改消息**：无（纯扩展设置页偏好读写，复用 `chrome.storage.local` 与 `RESET_DEFAULT_SETTINGS`）。
- **新增/修改存储与缓存键**：`chrome.storage.local` 新增 `uiTheme`（合法值 `"system" | "light" | "dark"`，缺省或旧版本无此键时回退 `"system"`，不丢失已有设置）。
- **加载顺序影响**：无。
- **生命周期与取消责任**：`settings.js`、`legacy-settings.js` 各自管理其 `matchMedia` 与 `storage.onChanged` 同步逻辑。

## 3. 已定决策与否决方案

- **已定**：
  - 按用户明确确认，主题设置仅作用于独立扩展设置界面（`settings.html` 与 `legacy-settings.html`），复用现有 `:root[data-theme="dark"]` 变量体系。
  - 在 `constants.js` 提供唯一的 `uiTheme(value)` 规范化入口，默认 `"system"`。
- **否决**：
  - 不修改 YouTube 内容端及播放器面板（`player-panel-host.js`、`panel.js`、`page-translation-button.js`、`comment-composer-translation.js`、`live-chat-translation.js`）。

## 4. 分步执行清单

- [x] Step 1：确认方案与范围（仅独立扩展设置界面）
- [ ] Step 2：更新 `constants.js`、`background/settings.js`、`ui-language.js`（commit: `待填`）
- [ ] Step 3：更新 `settings.html`、`settings.css`、`settings.js`、`legacy-settings.js`（commit: `待填`）
- [ ] Step 4：补充 Node 单元测试与静音 Chrome 浏览器验证，运行 `bash scripts/verify-fast.sh`（commit: `待填`）
- [ ] Step 5：同步更新 `docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md`，归档本计划文件

## 5. 交接备注

- **已完成**：范围已按用户指示收口为仅独立扩展设置界面。
- **当前阻塞 / 未验证项**：待实现并验证。
- **下一步最先看的文件**：`src/shared/constants.js`、`src/background/settings.js`、`src/settings/settings.html`。
