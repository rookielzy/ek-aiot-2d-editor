# 11 — 提交第一个幂等画布写入

**What to build:** 用户可以要求 Agent 创建一个素材节点；该写入使用稳定工具身份、文档 revision 和写租约执行，经宿主确认持久化后才被视为成功，并且任何重投都不会重复创建节点。

**Blocked by:** 01 — 扩展批次化命令历史; 09 — 查询、选择和澄清画布目标; 10 — 取得、续租和接管文档写租约.

**Status:** ready-for-agent

- [x] nodes.create 只接受 materialType、明确世界坐标和允许的初始参数，不能提交任意完整节点或 JSON Patch。
- [x] 服务端在完整工具调用通过 Schema 校验后生成稳定内部 toolCallId，并在向客户端分发前持久化规范化请求。
- [x] 写请求必须携带 expectedRevision 和当前 fencingToken；revision 冲突或租约失效时不执行编辑器命令。
- [x] EditorToolExecutor 只通过允许的 EditorStore action 或 HeadlessEditor command 执行创建，并保留 changed、noop 和 failed 语义。
- [x] 第一个 changed 写入创建本回合唯一 Execution Batch，并把 batchId 与 Agent 来源写入命令历史。
- [x] changed 结果可以先在当前编辑器可见，但下一工具必须等待 DocumentCommitAdapter 确认宿主持久化。
- [x] 宿主提交成功后才发送 Execution Receipt 并完成工具事件；回执对 documentRef 与 toolCallId 唯一，重复请求返回原结果而不重复创建。
- [x] 宿主提交确定失败时恢复最后确认的 EditorDocument，并返回确定失败而非成功回执。
- [x] 客户端 Runtime 与真实 PostgreSQL 应用测试覆盖成功、no-op、revision 冲突、提交失败、重复分发和重复回执。
