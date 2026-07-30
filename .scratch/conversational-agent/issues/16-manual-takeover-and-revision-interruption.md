# 16 — 人工编辑接管并中断过期执行

**What to build:** 用户手动画布编辑或宿主文档在 Agent 批次之外发生变化时，人工操作立即取得控制权；Agent 停止尚未执行的工作、保留已提交效果，并要求在新 revision 上显式恢复。

**Blocked by:** 07 — 停止、转向与活动会话导航; 10 — 取得、续租和接管文档写租约; 14 — 确认高风险修改与删除; 15 — 处理部分完成并撤销本轮.

**Status:** ready-for-agent

- [ ] 非当前 Agent 批次产生的 document revision 会把活动回合推进到 interrupted，并停止未来模型和工具工作。
- [ ] 正在执行的同步编辑器命令可以原子结束；尚未开始的工具不会执行，已经 Document Commit 的效果继续保留。
- [ ] 手动编辑会取消等待中的 Action Proposal、澄清和未执行请求，并使其无法在新 revision 上继续使用。
- [ ] Agent 写租约被释放或失效，人工编辑不会与 Agent 并发写入同一 revision。
- [ ] 外部 revision 变化后，用户必须显式选择重新观察并继续；系统不得基于旧计划静默恢复。
- [ ] 中断、停止、失败和会话切换都会清理 Agent Highlight，正式 selection 仍由正常编辑器行为决定。
- [ ] 时间线展示已保留效果、中断原因和恢复入口；刷新后仍恢复 interrupted 状态。
- [ ] 多实例 Runtime 测试覆盖人工接管、外部 revision、等待确认失效和已提交批次保留。
