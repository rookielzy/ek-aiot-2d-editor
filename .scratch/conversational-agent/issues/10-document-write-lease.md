# 10 — 取得、续租和接管文档写租约

**What to build:** 同一 documentRef 下多个编辑器或会话可以同时查看和查询，但只有一个实例能够持有 Agent 写租约；用户可以明确取得、续租、释放或接管写执行权。

**Blocked by:** 03 — 持久化第一条会话命令与事件; 07 — 停止、转向与活动会话导航.

**Status:** ready-for-agent

- [ ] 租约记录 ownerId、单调 fencingToken、expiresAt 和 renewedAt，并通过 PostgreSQL 事务与唯一约束保证同一文档只有一个有效 owner。
- [ ] 无租约的会话仍可查看历史、规划和执行纯查询；到达写等待点时不能继续写入。
- [ ] Owner 可以续租和释放；编辑器卸载时停止续租并尽力释放，租约过期后其他实例可以取得新 token。
- [ ] 两个实例并发申请时只有一个成功，另一个收到可展示的等待或冲突结果。
- [ ] 显式接管会先终止旧 owner 的活动写回合，再向新 owner 发放更高 fencingToken。
- [ ] 租约命令和租约事件支持 commandId/eventId 去重，刷新后恢复当前 owner 与到期状态。
- [ ] 真实 PostgreSQL 测试覆盖并发取得、续租竞争、过期接管和 token 单调性。
