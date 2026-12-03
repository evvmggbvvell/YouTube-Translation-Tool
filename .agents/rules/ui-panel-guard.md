---
trigger: glob
globs: ["src/panel/**", "src/settings/**", "src/popup/**"]
---
修改扩展 UI 前必须核对共用复用关系（见 `docs/CONTRACTS.md`「页面桥与面板桥」）：
1. `src/panel/panel.html` 与 `initializeSubtitlePanel` 同时被播放器 iframe 和独立设置页 `src/settings/settings.js` 复用，`panel.css` 同时被 Popup 引用；修改控件 ID 或样式前必须检查全部入口。
2. `panel.js` 与 `settings.js` 的字幕外观修改统一走 Worker 的 `UPDATE_SUBTITLE_APPEARANCE` 串行合并，禁止直接并发覆写 `chrome.storage.local`。
3. 独立设置页绝不回填已保存的 API Key 原值。
4. 改动后至少运行 `node tests/ui-source-tests.js` 与 `bash scripts/verify-fast.sh`。
