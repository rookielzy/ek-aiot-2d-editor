# 17 — 构建有界模型上下文

**What to build:** 长会话继续运行时，模型只接收完成当前意图需要且受预算约束的对话、画布和工具事实；旧 reasoning 与超大工具结果不会无限回灌，同时上下文来源可被审计。

**Blocked by:** 04 — 管理文档下的多个会话; 09 — 查询、选择和澄清画布目标.

**Status:** ready-for-agent

- [ ] 每次模型调用包含系统约束和工具目录、滚动摘要、近期用户/Agent 消息、相关历史事实、最新 Workspace Summary 和当前工具循环必要状态。
- [ ] Workspace Summary 有明确大小限制并携带 document revision，不包含完整 EditorDocument。
- [ ] 已完成旧回合的原始 reasoning 和冗长工具结果默认不进入新请求；相关事实可通过受限查询重新取得。
- [ ] 当前尚未完成的工具循环保留供应商需要的 reasoning、assistant tool calls 和 tool results。
- [ ] 滚动摘要记录覆盖的事件 cursor，Workspace Summary 记录对应 revision；刷新或 worker 重启后可以重建同等语义上下文。
- [ ] 上下文超过预算时按规定类别和优先级裁剪，不截断成无效工具协议或遗漏当前用户意图。
- [ ] 使用可捕获模型请求的假适配器验证长会话、相关事实、预算裁剪、旧 reasoning 排除和活动工具循环保留。
