# 06 — 流式展示并恢复活动内容

**What to build:** 用户可以实时看到活动回合的 reasoning 和回复逐步出现；浏览器断线或页面刷新后，时间线从最后 cursor 和内容 offset 恢复，不丢内容也不重复拼接。

**Blocked by:** 05 — 通过持久 Worker 生成首个 Agent 回复.

**Status:** ready-for-agent

- [ ] 活动模型 attempt 产生带 blockId、attemptId、offset 的 ContentDelta，增量不推进持久事件 cursor。
- [ ] 内容完成时保存一份完整 Content Block；已完成回合不依赖历史 token 增量重建正文。
- [ ] 重连顺序为补发 cursor 后的持久事件、发送 ActiveContentSnapshot、再接续实时增量。
- [ ] 客户端按 eventId、blockId、attemptId 和 offset 去重，重复 SSE 数据不会重复显示文本或状态。
- [ ] 流中断会结束当前 attempt 并以新 attempt 重试，不把两个 attempt 的片段拼成伪造内容块。
- [ ] Reasoning 与回复始终使用不同视觉语义，且只展示模型实际返回的原始内容。
- [ ] 应用边界测试覆盖断线、刷新、通知丢失、活动快照和完成内容恢复。
