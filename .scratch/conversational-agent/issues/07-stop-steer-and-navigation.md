# 07 — 停止、转向与活动会话导航

**What to build:** 用户在 Agent 运行时可以发送转向说明、停止当前执行或停止后开始独立新回合；切换离开仍活动或等待中的会话前，界面要求用户明确处理当前回合。

**Blocked by:** 04 — 管理文档下的多个会话; 06 — 流式展示并恢复活动内容.

**Status:** ready-for-agent

- [ ] 活动回合中的普通发送始终创建 Steering Message，保留原 turnId，并中止旧模型 attempt 后按新方向继续。
- [ ] 用户可以显式停止当前回合，也可以选择“停止并开始新回合”建立新的回合边界。
- [ ] 停止命令先持久化停止意图，再通过 AbortSignal 尽快中断生成；通知丢失时 worker 在下一边界仍会停止。
- [ ] stopped 状态保留已经完成的消息和效果，不再启动新的模型继续生成或未来工具调用。
- [ ] 离开 running、awaiting_approval、awaiting_clarification 或 awaiting_continue 的会话前，只允许留在当前会话或停止后切换。
- [ ] 重复停止或转向命令按 commandId 去重，刷新后恢复正确的消息、attempt 和回合状态。
