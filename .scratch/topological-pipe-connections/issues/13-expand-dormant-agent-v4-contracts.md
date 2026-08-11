# 13 — 扩展但暂不激活 Agent v4 工具合同

**What to build:** 在不向默认模型暴露未实现能力的前提下，一次性定义完整拓扑观察与写入协议，使后续 Agent tickets 可以逐个实现稳定合同，最终再统一激活工具目录 v4。

**Blocked by:** 12 — 验收完整人工拓扑工作流

**Status:** ready-for-agent

- [ ] 原生 JSON Schema 增加端口投影、拓扑连接分页结果和全部拓扑工具参数、结果及结构化错误合同。
- [ ] 读工具合同包含 `connections.find`、`connections.get`，节点详情投影可请求连接端口与世界姿态。
- [ ] 写工具合同包含 `connections.create`、`connections.promote`、`connections.reconnect`、`connections.reroute` 和 `connections.create_branch`。
- [ ] 所有写入参数要求明确 node/port 或 connection IDs、`expectedRevision` 及规定的可选路线模式和途经点；不接受完整自动路径点。
- [ ] 澄清候选扩展端口 ID、标签、角色、类别、介质、占用和世界位置，同时保持现有 opaque candidate 与 resolve command 生命周期。
- [ ] Schema 拒绝缺失必需字段、越界数组、未知字段、任意 patch、隐式目标和模型提供的 fencing token。
- [ ] 协议 envelope 版本保持 1；默认工具目录和版本暂时保持 v3，provider 不会自动投影这些 dormant 工具。
- [ ] 合同测试锁定未来 v4 的完整工具集合和结果语义，且现有 v3 客户端与 `pipes.create` 全部保持兼容。
