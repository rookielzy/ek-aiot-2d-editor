# 14 — 让 Agent 观察端口并完成目标澄清

**What to build:** Agent 能以只读方式查询连接端口和现有拓扑，并在唯一端口组合时取得明确 ID，在多个合理组合时通过现有澄清生命周期让用户选择，而不会产生任何文档变化。

**Blocked by:** 13 — 扩展但暂不激活 Agent v4 工具合同

**Status:** resolved

- [x] 节点详情可按字段投影端口 ID、名称、描述、角色、类别、介质、世界位置、方向和占用状态。
- [x] `connections.find/get` 支持稳定连接 ID、端点、路径引用、字段投影、分页及当前 document revision，并排除视觉管道。
- [x] 观察阶段按存在性、占用、方向、类别和介质过滤端口；唯一组合返回明确 nodeId/portId，不直接写入。
- [x] 多个合理组合返回至少两个 opaque candidates，并以端口覆盖层编号高亮；评分只能排序，不能自动选择。
- [x] 现有 clarification resolve command 能把 candidate 解析回原始节点与端口，保持原工具调用关联。
- [x] clarification 期间 revision 改变会使候选过期，清除高亮并要求重新观察或 reconciliation。
- [x] 所有观察和澄清结果无持久画布效果、不增加 revision 或 history，并受到既有分页与上下文预算限制。
- [x] executor、runtime 和 UI 测试覆盖唯一、多候选、无候选、过期候选及高亮清理。

## Answer

共享 Agent executor 现可从 Vue 与 React 的真实文档快照中观察端口和拓扑连接；节点端口支持完整字段投影，`connections.find/get` 支持过滤、空间查询、字段投影和分页。`resolveTarget` 会仅从存在、空闲、方向正确且类别/介质兼容的端口生成组合：唯一组合返回明确端点，多个组合进入既有 opaque clarification 生命周期并显示编号端口覆盖层，无组合返回空结果。服务端解析会保留原工具调用并返回所选 nodeId/portId，revision 变化继续沿用既有过期与高亮清理机制。

验证通过：全仓 1204 个测试、typecheck、lint（0 errors）以及本次变更文件的 Prettier check。PostgreSQL clarification 集成测试已补充端口解析断言，但当前 Node 20 环境无法启动 Testcontainers；仓库要求 Node >=22.12.0。全仓 Prettier check 仍被 17 个既有 `.agents/skills/**` 文件阻塞。
