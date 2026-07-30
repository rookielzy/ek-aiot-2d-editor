# 参考 Agent HTTP 适配器使用 Fastify

Node.js 22 参考服务使用 Fastify 作为默认 HTTP 适配器，利用其 JSON Schema 请求校验、响应序列化、TypeScript 类型提供器和底层 Node stream 支持实现命令端点与事件订阅。Fastify 不进入编辑器 core、Agent 传输器语义或领域服务接口，其他宿主仍可使用 Hono、NestJS、WebSocket 或非 HTTP 实现。
