# 03 — 持久化第一条会话命令与事件

**What to build:** 用户可以通过参考 HTTP/SSE 传输创建会话并发送消息，这些操作作为追加式事件持久保存到 PostgreSQL；刷新或重新订阅后能够从 cursor 恢复同一条消息，重复命令不会产生重复事实。

**Blocked by:** 02 — 通过 Fake Transport 跑通可选 Agent 工作区.

**Status:** ready-for-agent

- [ ] 参考服务使用 Fastify、Kysely 和 PostgreSQL 13+ 接受创建会话与发送用户消息命令，并返回 accepted、duplicate 或 rejected。
- [ ] 每个命令携带稳定 commandId；重复提交返回既有处理结果，不重复创建会话、回合或用户消息事件。
- [ ] 事件 envelope 包含版本、全局 eventId、单调不透明 cursor、文档与会话身份、时间和相关性字段，并通过共享 Schema 校验。
- [ ] 事件追加和对应会话/回合投影更新处于同一数据库事务，失败时不留下半完成状态。
- [ ] SSE 订阅支持 afterCursor，能够按确定顺序补发持久事件并按 eventId 去重。
- [ ] 客户端通过真实参考传输创建会话、发送消息并在刷新后重建时间线，Agent 数据不写入 EditorDocument。
- [ ] 固定版本 PostgreSQL 容器测试覆盖 cursor 顺序、唯一约束、事务回滚和 commandId 去重。
