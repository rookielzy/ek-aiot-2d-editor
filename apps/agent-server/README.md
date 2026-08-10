# Agent Server

参考 Agent 服务通过 Fastify 接收命令，并通过 SSE 补发 PostgreSQL 持久事件、恢复活动内容快照及接续实时增量。

所有公开端点都要求可信代理注入 `X-Authenticated-User-Id`。该头只能由完成登录校验、并覆盖同名浏览器输入的内网网关设置；Agent Server 不应直接暴露到公网。服务端会把首个命令使用的
`documentRef` 原子绑定到该 Agent 授权主体，后续命令和 SSE 恢复只允许同一主体访问。

前置条件：Node.js 22.12+、PostgreSQL 13+。

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/agent \
  pnpm dev:agent-server
VITE_AGENT_SERVER_URL=/api/agent/v1 pnpm dev
```

默认使用不需要模型凭证的 fake model。显式启用 DeepSeek V4 Pro：

```bash
AGENT_MODEL_PROVIDER=deepseek \
DEEPSEEK_API_KEY=... \
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/agent \
pnpm dev:agent-server
```

服务端可选配置：`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`（默认
`deepseek-v4-pro`）、`DEEPSEEK_REASONING_EFFORT`（`high` 或 `max`）和
`DEEPSEEK_REQUEST_TIMEOUT_MS`。thinking mode 固定启用。凭证只由
`apps/agent-server` 的进程环境读取。

Playground 的 Vite 代理会把 `/api/agent` 转发到 `127.0.0.1:5178`。不设置
`VITE_AGENT_SERVER_URL` 时，playground 继续使用 Fake Transport。

固定 PostgreSQL 容器验收需要 Docker：

```bash
pnpm test:agent-server:database
```

真实模型 smoke 不进入默认测试；缺少凭证时自动跳过：

```bash
DEEPSEEK_API_KEY=... pnpm test:agent-server:deepseek-smoke
```
