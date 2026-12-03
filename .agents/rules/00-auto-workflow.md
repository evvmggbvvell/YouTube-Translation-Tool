---
trigger: always_on
---
本仓库由 Codex 与 Antigravity 交替开发。每次会话无需用户手动输入 `/new-feature` 或 `/handoff-check`，必须默认自动遵守根目录 `AGENTS.md` 顶部的「默认自动执行协议」：
1. 动代码前自动核对 `git status --short`、`git log -n 5 --stat`、`docs/STATUS.md` 与 `docs/plans/`，不读 `docs/snapshots/`。
2. 遇跨模块新功能或需多步提交的任务，自动先落盘 `docs/plans/<feature>.md` 并等用户确认后再编码。
3. 改动完成后自动运行 `bash scripts/verify-fast.sh`、同步更新 `docs/` 导航与合同文档，并在回复末尾给出简短交接摘要。
