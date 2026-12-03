---
name: new-feature
description: 在 YTT 仓库中按架构规范规划并实现新功能，确保不破坏模块化边界并同步更新所有文档与测试。
---
执行新功能开发时，严格按以下阶段推进，不得跳步：

1. **Pre-flight 同步**：运行 `git status --short` 与 `git log -n 5 --stat`，读取 `AGENTS.md`、`docs/STATUS.md` 和 `docs/PROJECT_MAP.md` 任务索引。严禁读取 `docs/snapshots/`。
2. **定位与边界核对**：按分级阅读原则只读目标模块、直接调用点及 `docs/CONTRACTS.md` 相关章节。检查是否可复用现有模块或接口，不向 `service-worker.js` / `content.js` 追加独立业务。
3. **落盘设计计划**：若涉及跨模块、新消息/缓存键、新文件或多提交，先复制 `docs/plans/_TEMPLATE.md` 生成 `docs/plans/<feature>.md`，向用户汇报模块归属、状态所有权、数据流与潜在架构影响，**等待用户确认后再写代码**。
4. **最小范围实现**：按根目录 Prettier 规范（2 空格、100 列、JS 花括号换行、CSS 每声明一行）在目标模块实现，同时维护 `manifest.json` / `importScripts` 加载顺序与清理逻辑。
5. **测试与架构校验**：补充针对性单元测试或回归测试，执行 `bash scripts/verify-fast.sh`；如涉及消息、注入、跨页 UI 或 IDB 竞争，补充运行 Chrome 模拟套件。
6. **文档同提交同步**：按变动类型同步更新 `docs/PROJECT_MAP.md`、`docs/CONTRACTS.md`、`docs/STATUS.md` 及计划进度，确保文档与代码在同一独立 commit 提交，最后汇报改动范围、实际验证命令与未验证范围。
