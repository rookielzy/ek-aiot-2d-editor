# 15 — 让 Agent 创建和维护拓扑连接

**What to build:** Agent 可以使用已解析的稳定端口或连接 ID 创建、升级、重连和重新布线拓扑连接，编辑器继续独占兼容性与路由判断，失败时返回可重新规划的结构化信息。

**Blocked by:** 14 — 让 Agent 观察端口并完成目标澄清

**Status:** ready-for-agent

- [ ] `connections.create` 从协议、执行器到 HeadlessEditor 命令贯通，只接受明确两端端口、expected revision 及可选路线模式和途经点。
- [ ] `connections.promote` 要求已解析视觉管道和端口，成功原子替换，失败保留原视觉管道。
- [ ] `connections.reconnect` 要求已解析连接、source/target 选择和新端口，成功原子替换，失败保留原端点与路径。
- [ ] `connections.reroute` 只改变路线投影、模式或途经点，不改变拓扑端点和连接 ID。
- [ ] 所有持久工具复用 expectedRevision、执行批次、写租约、server fencing、执行回执和文档提交语义。
- [ ] 成功结果返回前后 revision 及受影响节点、连接和路径 ID；模型永远不提交自动拐点或完整路径数组。
- [ ] 占用、不兼容、过期、缺失或无解错误不产生持久效果，并携带相关端口、途经点或障碍细节。
- [ ] 工具在 dormant/显式测试目录下从 provider schema 到 executor 行为完整可验收，但默认 v3 目录仍不对模型启用。
