# Agent 代码使用共享协议包和服务应用

Agent 协议放在 `packages/agent-protocol`，其中只包含原生 JSON Schema、由其推导的 TypeScript 类型以及传输契约，不依赖 Vue、Pinia、Konva、Fastify 或模型 SDK。生产形态参考服务放在 `apps/agent-server`，其 Fastify、DeepSeek、Kysely、PostgreSQL 和 pg-boss 模块先作为应用内部边界维护；Agent 面板、客户端状态和画布工具执行适配继续归属 `packages/editor`。MVP 不为每个服务端边界额外创建发布包。
