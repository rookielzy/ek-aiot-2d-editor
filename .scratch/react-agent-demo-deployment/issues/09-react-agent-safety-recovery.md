# 09 — 补齐 React Agent 安全与恢复流程

**What to build:** 让 React Agent 工作区完整处理目标澄清、确认、失败分类、外部 revision、断线恢复和无法证明提交结果的状态，与 Vue 的安全语义对等。

**Blocked by:** 08 — 交付 React Agent 工作区核心流程

**Status:** ready-for-agent

- [ ] 多个合理目标会显示编号 Agent 高亮并等待用户澄清，不由模型猜测
- [ ] 高风险或大范围修改显示绑定精确提案与 revision 的确认门
- [ ] stale proposal、stale target 和外部 revision 会中断未执行工作并要求显式恢复
- [ ] 网络、模型、协议、工具和文档提交失败按现有分类显示可用动作
- [ ] 部分完成保留已提交效果，并清晰区别于完全失败
- [ ] 无法确定提交结果时进入需要核对状态，不进行猜测性重试
- [ ] SSE 断线后从最后确认游标恢复，重复事件和内容增量不会重复呈现或执行
- [ ] React 与 Vue 的安全流程通过共享状态机测试和各自薄 UI 映射测试验证
