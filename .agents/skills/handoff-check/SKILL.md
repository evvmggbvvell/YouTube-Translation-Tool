---
name: handoff-check
description: 每次完成阶段任务或准备从当前 AI 切换到另一个 AI（Codex / Antigravity）前执行全面交接检查。
---
在结束本轮开发或准备切换 AI 前，按顺序执行以下核查：

1. **检查工作区**：运行 `git status --short` 与 `git diff --stat`，确认无遗留调试代码、无关格式化改动或未跟踪临时文件。
2. **运行硬门禁**：执行 `bash scripts/verify-fast.sh --format`，确保文档一致性、架构红线、Node 测试、Prettier 格式和 diff 空白检查全部通过。
3. **核对文档同步**：
   - 新增/移动模块、入口或测试路径 → 是否已更新 `docs/PROJECT_MAP.md`？
   - 公开接口、状态所有权、依赖方向、消息或缓存键变更 → 是否已更新 `docs/CONTRACTS.md`？
   - 当前阶段、测试基线或待验证范围实质变化 → 是否已更新 `docs/STATUS.md`？
4. **更新计划与交接**：若存在进行中的 `docs/plans/<feature>.md`，勾选已完成步骤、填入 commit hash，并填写第 5 节「交接备注」；若整个功能已闭环，删除或归档该计划文件。
5. **输出交接简报**：向用户简洁汇报：① 本次 commit hash 与改动摘要；② 通过的验证命令；③ 仍未实站验证的范围；④ 下一个 AI 接手时应首先读取的文件。
