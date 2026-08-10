# 01 — 建立共享 Agent 客户端核心

**What to build:** 建立可由 Vue 和 React 共同使用的 `@ek-aiot/2d-editor-agent`，让现有 Agent 状态机、风险策略和执行协调通过框架无关的快照与订阅契约运行，同时保持现有 Vue 实现暂时可用。

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 新包具有可构建、可测试、ESM-only 的公共入口，并保持 Agent 协议与画布核心的既有边界
- [ ] 公共客户端状态使用框架无关的 snapshot、subscribe 和 dispose 契约，不暴露 Vue ref、Pinia store、React hook 或 Konva 实例
- [ ] Agent 配置、诊断、风险策略、提案校验和回合状态机由共享包提供
- [ ] fake Agent Transport 可以驱动会话创建、发送、事件投影、停止、恢复和释放生命周期
- [ ] 原有 Agent runtime 行为测试在共享客户端接缝通过，且现有 Vue 消费者仍保持绿色
- [ ] 共享包不依赖 Vue、Pinia、React、Konva、Fastify 或模型 SDK
