# 计划：through GitHub Releases 更新

- **状态**：代码与本地候选包已交付，真实发布验证待执行
- **创建日期**：2026-12-11
- **目标范围**：设置页检查、下载和打包 GitHub 扩展更新，保留商店构建渠道。沿用 1.1.2，不产生提交、Tag 或远端变更。

## 1. 模块职责与状态所有权

| 模块 | 职责 | 状态所有权 |
| --- | --- | --- |
| `src/shared/release-config.js` | 构建渠道、仓库及公开联系配置 | 无 |
| `src/background/update-manager.js` | 版本比较、GitHub 请求、调度、下载与缓存 | 更新缓存、尝试时间、在途请求、下载记录 |
| `src/settings/about-updates.js` | 关于页状态、原地展开、项目入口 | 只持有界面投影 |
| `scripts/release.py` | 确定性打包、Tag 验证、生成校验和及发布说明 | 发布输出 |

## 2. 数据流与边界变更

- 设置页 → 现有顶层设置页授权路由 → Worker 更新管理器 → 固定 GitHub API 或正式资产下载 → 设置页读状态。
- 新消息为 `GET_EXTENSION_UPDATE`、`CHECK_EXTENSION_UPDATE`、`SET_EXTENSION_AUTO_UPDATE`、`DOWNLOAD_EXTENSION_UPDATE`。只有设置开关包含布尔字段。
- 更新独有的本地键保存开关、元数据、尝试时间及下载记录。Chrome alarms 管理唤醒，Worker 单点合并请求，关闭自动检查时可取消未被手动检查共享的请求。
- 发布配置先于各自控制器加载。GitHub manifest 权限限于 API 主机、闹钟和原生下载状态。

## 3. 已定决策

- 只处理可映射到 Chrome 数字版本的正式扩展 Release。识别既有字体 Release。对 GitHub 重定向与来源作严格校验，更新说明以纯文本显示。
- 本地多语更新记录同时生成 GitHub 发布说明。商店构建从清单移除仅 GitHub 更新使用的权限。
- 联系邮箱缺省隐藏。现有翻译模块、图标、用户数据和隐私原文无需迁移。

## 4. 分步执行清单

- [x] A 核心管理、网络与版本测试
- [x] B 设置页、自动偏好与下载
- [x] C 多语主题、打包及安全扫描
- [x] D 运行 Chrome 专项与完整回归并记录结果

## 5. 交接备注

- 用户已授权按阶段直接实现，交付为未提交工作区。
- 更新 Node 专项 8 项、消息路由 25 项、Python 发布测试 4 项。快速门禁通过。附加格式门禁的 `npx` 无法解析 npm registry，新增 JS/MJS 以本地 Prettier 3.9.10 检查通过，同版全仓格式警告仍为基线的 56 个文件。
- 两个渠道的 ZIP 通过 SHA-256 计算与独立校验。相同 checkout 的 GitHub ZIP 两次构建逐字节一致。静音 Chrome 从两个最终 ZIP 解压路径加载验证。
- 静音 Chrome 设置 2F、共享字幕控件、评论国际化、直播与回放目标语言专项通过。完整回归两次走到字幕设置时等待 `#customAppearance` 超时，该节点在原始 HEAD 的当前设置和播放器源码中已不存在。原始 HEAD 的完整回归提前在频道夹具重载断言停止。候选与基线的播放器字幕广套件均在位置用例中停止，候选未通过坐标迁移断言，基线未通过外观状态断言。
- 当前仓库公开、默认分支为 `main`，已有 Release `font-assets-v1`。匿名 `/releases/latest` 返回 HTTP 403 限流。真实正式安装包下载、真实付费翻译以及 Chrome Web Store 实际分发仍待验证。
- 下一步先看 [扩展发布与更新](../../CONTRACTS.md#扩展发布与更新)。正式发布步骤在 [README](../../../README.md#安全扫描与发布)。
