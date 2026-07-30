# 05 — 通过持久 Worker 生成首个 Agent 回复

**What to build:** 用户发送消息后，独立于 HTTP 请求生命周期的后台 worker 可以从持久回合状态调用可编排假模型，保存模型实际返回的 reasoning 与最终回复，并把回合推进到可恢复的终态。

**Blocked by:** 03 — 持久化第一条会话命令与事件.

**Status:** ready-for-agent

- [ ] 发送新回合命令在同一 PostgreSQL 事务中追加事实、更新投影并创建只携带回合身份的 pg-boss 唤醒任务。
- [ ] Worker 每次领取任务都重新读取持久状态，按 queued、running 和终态规则推进，不依赖 HTTP 进程内会话。
- [ ] 可编排假模型返回的 reasoning 与普通回复保存为不同内容块，并在时间线中明确区分。
- [ ] 模型未返回 reasoning 时不生成或伪造 reasoning 内容。
- [ ] 重复唤醒同一回合会识别已经处理的状态并安全退出，不重复生成内容块或终态事件。
- [ ] 模型确定失败会产生公开错误和 failed 终态；成功则产生 completed 终态，刷新后均可完整恢复。
- [ ] 真实 PostgreSQL 应用测试验证事件、投影和 pg-boss 唤醒的事务原子性。
