# 14 — 让 Agent 观察端口并完成目标澄清

**What to build:** Agent 能以只读方式查询连接端口和现有拓扑，并在唯一端口组合时取得明确 ID，在多个合理组合时通过现有澄清生命周期让用户选择，而不会产生任何文档变化。

**Blocked by:** 13 — 扩展但暂不激活 Agent v4 工具合同

**Status:** ready-for-agent

- [ ] 节点详情可按字段投影端口 ID、名称、描述、角色、类别、介质、世界位置、方向和占用状态。
- [ ] `connections.find/get` 支持稳定连接 ID、端点、路径引用、字段投影、分页及当前 document revision，并排除视觉管道。
- [ ] 观察阶段按存在性、占用、方向、类别和介质过滤端口；唯一组合返回明确 nodeId/portId，不直接写入。
- [ ] 多个合理组合返回至少两个 opaque candidates，并以端口覆盖层编号高亮；评分只能排序，不能自动选择。
- [ ] 现有 clarification resolve command 能把 candidate 解析回原始节点与端口，保持原工具调用关联。
- [ ] clarification 期间 revision 改变会使候选过期，清除高亮并要求重新观察或 reconciliation。
- [ ] 所有观察和澄清结果无持久画布效果、不增加 revision 或 history，并受到既有分页与上下文预算限制。
- [ ] executor、runtime 和 UI 测试覆盖唯一、多候选、无候选、过期候选及高亮清理。
