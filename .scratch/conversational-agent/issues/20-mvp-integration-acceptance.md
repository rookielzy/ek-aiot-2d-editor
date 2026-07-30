# 20 — 完成 MVP 集成验收

**What to build:** 集成者可以在 playground 中显式配置完整的对话式 Agent，使用参考服务完成规格约定的文本多轮画布编辑主链路；所有默认验证使用确定性假模型和假宿主提交器，未配置 Agent 的编辑器保持原样。

**Blocked by:** 08 — 公开计划与预算继续; 16 — 人工编辑接管并中断过期执行; 18 — 接入 DeepSeek V4 Pro; 19 — 从崩溃和不确定回执中恢复.

**Status:** ready-for-agent

- [ ] 端到端验收覆盖唯一节点查询/选择、创建后移动缩放、多节点对齐分布、文本/外观/层级/画布设置。
- [ ] 验收覆盖多候选独立高亮澄清且不改变 selection，以及删除和大范围修改的精确提案、批准和 revision 失效。
- [ ] 验收覆盖停止后无新工具效果、活动回合 steering 更新方向和计划、已提交结果保持可见。
- [ ] 验收覆盖中途失败形成 partially_completed，并且只有位于历史顶部的执行批次能够一键撤销。
- [ ] 验收覆盖断线、刷新、API/worker 恢复，完整还原会话、原始 reasoning、计划、工具轨迹和等待状态且写入不重复。
- [ ] 验收覆盖宿主提交失败后恢复最后确认文档，并确认 Agent 数据从不写入 EditorDocument。
- [ ] EditorShell 薄集成验证配置诊断、edit-only、多实例隔离、卸载清理，以及未配置时的公共行为回归。
- [ ] 默认 CI 使用固定 PostgreSQL 容器、真实 Fastify/Kysely/pg-boss、假 DeepSeek 和假 Document Commit；真实模型 smoke 保持显式运行。
- [ ] 集成文档说明宿主配置、参考服务启动、模型凭证、恢复语义和 MVP 限制；不宣称支持图片、React UI 或规格明确排除的工具。
- [ ] 全仓类型检查、lint、格式检查、构建和相关自动化测试通过。
