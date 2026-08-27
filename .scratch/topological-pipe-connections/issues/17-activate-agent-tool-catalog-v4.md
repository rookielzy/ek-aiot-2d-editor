# 17 — 激活工具目录 v4 并验收 Agent 运行时

**What to build:** 将已经实现并验证的拓扑工具作为工具目录 v4 正式提供给模型，完成描述、风险、回执、部分完成和端到端交互验收，同时维持现有视觉管道能力与协议 envelope 兼容。

**Blocked by:** 16 — 让 Agent 原子创建分支

**Status:** resolved

- [x] 默认 Agent 工具目录从 v3 一次切换到 v4，包含规定的两项拓扑读工具和五项写工具；协议 envelope 版本保持 1。
- [x] provider 只投影目录内工具，隐藏 server-owned fencing 字段，并以明确领域描述说明端口 ID、路线意图和错误语义，不再使用通用工具名描述。
- [x] 风险策略、affected count、审批、执行回执、document commit 和重试分类覆盖节点、连接与路径效果。
- [x] 执行批次中先成功后失败的拓扑操作产生 Partially Completed，保留已提交效果并支持既有批次撤销。
- [x] 复合分支内部失败仍为零效果，不与执行批次级部分完成语义冲突。
- [x] clarification 在同 revision 可继续执行，revision 变化触发过期、重新观察或 reconciliation required。
- [x] 首期只允许工艺管道类别；电气或数据类别写入被结构化拒绝，运行流向反转不修改设计端点。
- [x] `pipes.create(points)` 继续创建视觉管道，未获得任何隐式拓扑语义。
- [x] protocol、provider、executor、runtime、workspace UI、typecheck、lint 和 format 全部通过，完成父规格 Agent 阶段验收。

## Answer

默认 Agent 工具目录已切换到 v4，协议 envelope 继续为 1。活动目录包含
`connections.find/get` 与五项拓扑写工具；模型 provider 使用无 fencing 的领域 schema 和明确描述，
server 在执行前注入 fencing。原 dormant v4 导出保留为 deprecated 兼容别名，内部代码改用正式 topology
命名。

拓扑写入现已纳入统一 affected count、风险审批、Execution Batch、Document Commit、Execution
Receipt 和失败分类。Vue runtime 验收覆盖真实重路由提交/回执，以及先移动成功、后拓扑失败产生
Partially Completed 并保留前序效果；既有分支用例继续证明复合操作内部失败零效果和批次可撤销。
Clarification resolve 新增可选观察 revision：客户端在选择前比较当前 revision，变化时发送
`stale_clarification / reconciliation_required`，服务端也在锁内拒绝与候选 revision 不符的选择。

协议、provider、executor、runtime、Vue/React workspace fixture 与集成文档均已更新。验证结果：
`pnpm test` 通过 1231 条测试（60 条数据库集成测试按现有配置跳过），`pnpm typecheck`、`pnpm
lint`、`pnpm build` 和本次改动文件的 Prettier check 通过。全仓 `pnpm format:check` 仍只被 17 个
既有 `.agents/skills/**` 文件阻塞；lint 仅报告 7 条既有 Vue 测试 warning。当前运行环境 Node
20.20.2 低于仓库要求的 22.12.0，但上述验证均完成。Standards 与 Spec 并行复审最终无 findings。
