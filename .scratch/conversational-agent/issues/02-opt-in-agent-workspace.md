# 02 — 通过 Fake Transport 跑通可选 Agent 工作区

**What to build:** 集成者显式提供完整 Agent 配置后，编辑模式中的用户可以打开 Agent 工作区、发送一条消息，并通过假的传输端到端看到用户消息、模型实际提供的 reasoning 和 Agent 回复；未配置或不兼容时编辑器行为不变。

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] 最小版本化协议以 JSON Schema 为事实源，并推导类型、校验事件与命令、拒绝未知关键事件或不兼容能力。
- [ ] AgentTransport 契约只暴露能力协商、发送命令和按 cursor 订阅事件，不泄漏具体网络框架或模型类型。
- [ ] 完整配置时 Agent 入口只在 edit 模式和 full 布局可用；窄视口使用覆盖式工作区，preview 和 display 不显示入口。
- [ ] Fake Transport 驱动的时间线能展示用户消息、明确标记的原始 reasoning、Agent 回复，以及可折叠的执行过程区域。
- [ ] 缺少 documentRef、传输、服务端能力、文档提交适配器或诊断接收器时隐藏入口，并向宿主发送结构化诊断。
- [ ] 多个编辑器实例的会话投影和生命周期相互隔离；卸载实例会停止订阅并清理 Agent 临时状态。
- [ ] 未配置 Agent 的现有 EditorShell 公共行为和回归测试保持不变。
