# 原生 JSON Schema 定义 Agent 协议

Agent 工具参数、事件载荷和 HTTP 传输边界以原生 JSON Schema 作为唯一事实源，并使用 `json-schema-to-ts` 推导 TypeScript 类型。同一份 Schema 直接提供给 DeepSeek 工具调用、Fastify 校验与序列化以及编辑器客户端运行时校验，避免在 TypeScript 类型、模型工具定义和网络协议之间手工同步，也不引入 Zod 或 TypeBox 到 JSON Schema 的转换层。
