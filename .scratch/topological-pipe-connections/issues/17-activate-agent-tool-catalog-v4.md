# 17 — 激活工具目录 v4 并验收 Agent 运行时

**What to build:** 将已经实现并验证的拓扑工具作为工具目录 v4 正式提供给模型，完成描述、风险、回执、部分完成和端到端交互验收，同时维持现有视觉管道能力与协议 envelope 兼容。

**Blocked by:** 16 — 让 Agent 原子创建分支

**Status:** ready-for-agent

- [ ] 默认 Agent 工具目录从 v3 一次切换到 v4，包含规定的两项拓扑读工具和五项写工具；协议 envelope 版本保持 1。
- [ ] provider 只投影目录内工具，隐藏 server-owned fencing 字段，并以明确领域描述说明端口 ID、路线意图和错误语义，不再使用通用工具名描述。
- [ ] 风险策略、affected count、审批、执行回执、document commit 和重试分类覆盖节点、连接与路径效果。
- [ ] 执行批次中先成功后失败的拓扑操作产生 Partially Completed，保留已提交效果并支持既有批次撤销。
- [ ] 复合分支内部失败仍为零效果，不与执行批次级部分完成语义冲突。
- [ ] clarification 在同 revision 可继续执行，revision 变化触发过期、重新观察或 reconciliation required。
- [ ] 首期只允许工艺管道类别；电气或数据类别写入被结构化拒绝，运行流向反转不修改设计端点。
- [ ] `pipes.create(points)` 继续创建视觉管道，未获得任何隐式拓扑语义。
- [ ] protocol、provider、executor、runtime、workspace UI、typecheck、lint 和 format 全部通过，完成父规格 Agent 阶段验收。
