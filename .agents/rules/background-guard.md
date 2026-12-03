---
trigger: glob
globs: ["src/background/**"]
---
修改 `src/background/**` 前必须遵守以下红线（细则见根目录 `AGENTS.md` 与 `docs/CONTRACTS.md`）：
1. 先读 `docs/CONTRACTS.md` 的「后台架构基线」与「后台消息授权矩阵」，不得越过 `MessageRouter` 与四分支授权规则。
2. 严禁把独立场景业务规则、状态表或缓存迁移搬回 `service-worker.js`；修改 `requestComment` 或 `apiAttempt` 必须核对全部复用分支。
3. 严守依赖方向：协调器不反调处理器、`translation-cache.js` 不反调 `subtitle-cache.js`、`subtitle-cache.js` 不调用模型。
4. 新增后台 `.js` 模块必须在 `service-worker.js` 的 `importScripts` 按依赖顺序加载，并在 `docs/PROJECT_MAP.md` 登记。
5. 改动完成后必须运行 `bash scripts/verify-fast.sh`。
