# 14 — 确认高风险修改与删除

**What to build:** 低风险、小范围编辑可以直接执行；删除、大范围修改或无法安全确定的操作会展示绑定精确目标、参数和 revision 的确认提案，只有用户批准该提案后才能执行。

**Blocked by:** 12 — 完成几何与排列工具链; 13 — 完成内容、外观、画布与历史工具链.

**Status:** ready-for-agent

- [ ] 客户端 Risk Policy 根据工具基础风险、实际目标数、文档对象占比和参数确定 auto、approval_required 或 rejected，模型不能覆盖结果。
- [ ] nodes.delete 始终要求确认；普通写工具影响至少 10 个对象，或至少 3 个且达到文档对象数 25% 时要求确认。
- [ ] 新建对象计入影响数量，表驱动测试覆盖 9/10、低于/达到 25% 和删除强制确认边界。
- [ ] Action Proposal 保存规范化工具名、完整参数、目标 ID 集合、影响摘要、document revision 和唯一 proposalId。
- [ ] 时间线确认门显示准确目标和影响，支持批准或拒绝；批准只授权该 proposalId，不能泛化为后续类似操作。
- [ ] 参数、目标或 document revision 变化会使旧提案过期并要求重新提案；过期批准不能触发画布写入。
- [ ] 批准后的删除和大范围操作仍完整经过租约、Document Commit、Execution Receipt 与批次历史。
- [ ] 会话删除继续使用独立产品确认，不复用画布 Action Proposal。
