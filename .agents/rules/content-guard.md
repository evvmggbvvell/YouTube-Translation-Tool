---
trigger: glob
globs: ["src/content/**", "src/injected/**"]
---
修改 `src/content/**` 或 `src/injected/**` 前必须遵守以下红线（细则见根目录 `AGENTS.md` 与 `docs/CONTRACTS.md`）：
1. 字幕/面板改动先读 `docs/CONTRACTS.md` 对应小节；禁止将独立业务重新塞回 `content.js`，禁止暴露 `SubtitleSession` / `TranslationController` 的内部可变对象。
2. 严守 world 与凭据隔离：页面脚本与 `page-bridge.js` 禁止直接读写 `chrome.storage` 或触碰 API Key，所有后台能力必须走受控 runtime 消息。
3. 严禁删除或改名 `docs/CONTRACTS.md` 中声明保留的旧 `YST` 兼容标识；新增自有 DOM/CSS 一律使用 `ytt-`、`data-ytt-`、`--ytt-`。
4. 新增前端脚本必须核对 `manifest.json` 经典脚本注入顺序（确保 `subtitle-exporter → translation-controller → subtitle-session → content` 及 `player-panel-host → content` 不被破坏），并在 `docs/PROJECT_MAP.md` 登记。
5. 改动完成后必须运行 `bash scripts/verify-fast.sh`。
