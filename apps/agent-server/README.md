# Agent Server

参考 Agent 服务通过 Fastify 接收命令，并通过 SSE 补发 PostgreSQL 持久事件、恢复活动内容快照及接续实时增量。

前置条件：Node.js 22.12+、PostgreSQL 13+。

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/agent \
  pnpm dev:agent-server
VITE_AGENT_SERVER_URL=/api/agent/v1 pnpm dev
```

Playground 的 Vite 代理会把 `/api/agent` 转发到 `127.0.0.1:5178`。不设置
`VITE_AGENT_SERVER_URL` 时，playground 继续使用 Fake Transport。

固定 PostgreSQL 容器验收需要 Docker：

```bash
pnpm test:agent-server:database
```
