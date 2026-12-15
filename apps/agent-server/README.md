# Agent Server

参考 Agent 服务通过 Fastify 接收命令，并通过 SSE 补发 PostgreSQL 持久事件、恢复活动内容快照及接续实时增量。

所有 Agent 业务端点都要求可信代理注入 `X-Authenticated-User-Id`。该头只能由完成登录校验、并覆盖同名浏览器输入的内网网关设置；Agent Server 不应直接暴露到公网。服务端会把首个命令使用的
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

## OCI 镜像

生产镜像使用 Node.js 22 运行编译后的服务，以非特权 `node` 用户启动，且不包含 workspace
源码、TypeScript、Vitest 或其他开发依赖。构建时必须提供版本、源码仓库和提交身份：

```bash
docker build -f apps/agent-server/Dockerfile \
  --build-arg VERSION=0.1.0 \
  --build-arg SOURCE=https://github.com/rookielzy/ek-aiot-2d-editor \
  --build-arg REVISION="$(git rev-parse HEAD)" \
  -t ek-aiot-agent-server:0.1.0 .
```

数据库和模型配置只在启动容器时通过环境或部署平台的 secret 注入，不作为 build arg：

```bash
docker run --rm -p 5178:5178 \
  --env-file /run/secrets/agent-server.env \
  ek-aiot-agent-server:0.1.0
```

镜像 healthcheck 调用 `/health/ready`。PostgreSQL 暂时不可用时，HTTP liveness 仍可用于诊断，
readiness 返回 `migrations_pending`；服务按固定间隔重试迁移，数据库恢复后再启动 pg-boss worker
并转为 ready。容器收到 `SIGTERM` 后按 HTTP、worker、数据库的顺序关闭。

需要 Docker 的完整黑盒验收会构建镜像、检查 OCI metadata 与 production dependency closure，
再通过临时 PostgreSQL 验证迁移、能力协商、命令、SSE 和 fake-model Agent 回合：

```bash
pnpm test:agent-server:oci
```

服务端可选配置：`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`（默认
`deepseek-v4-pro`）、`DEEPSEEK_REASONING_EFFORT`（`low`、`high` 或 `max`，默认
`high`）和 `DEEPSEEK_REQUEST_TIMEOUT_MS`。该值用于固化新会话和升级时旧会话的默认思考强度；
之后用户可按会话修改模式与强度。凭证只由 `apps/agent-server` 的进程环境读取。

## Agent 回合并发

pg-boss worker 同时最多处理三个 Agent 回合。额外的回合继续以 `queued` 状态保存在
PostgreSQL 和 pg-boss 中，不会提前调用模型、消耗模型预算或取得写执行租约；worker 释放容量后
按持久队列继续处理。停止排队中的回合会使后续唤醒任务直接结束，进程重启则通过持久回合状态
补发仍需运行的唤醒任务。

## 健康检查与关闭

- `GET /health/live`：进程已监听且未开始关闭时返回 `200`，不要求 Agent 授权主体。
- `GET /health/ready`：迁移完成且 PostgreSQL 探针在 1 秒内成功时返回 `200`；失败返回
  `503` 和固定原因码，不探测 DeepSeek，也不回显数据库错误。

`SIGINT` 和 `SIGTERM` 会先使健康检查失败并停止接收新请求，再依次关闭 HTTP（包括活动
SSE）、pg-boss worker 和 Kysely/PostgreSQL 连接。默认总上限为 30 秒，三个阶段平分预算；
超时或关闭失败时进程以非零状态退出。

可选运维配置：

- `AGENT_SERVER_SHUTDOWN_TIMEOUT_MS`：关闭总上限，默认 `30000`。
- `AGENT_SERVER_DATABASE_CONNECTION_TIMEOUT_MS`：新建 PostgreSQL 连接的上限，默认 `5000`。
- `AGENT_SERVER_DEPENDENCY_RETRY_MS`：启动时重试 PostgreSQL 迁移的间隔，默认 `5000`。

## 演示数据保留

Agent Server 通过 PostgreSQL 中持久化的 pg-boss 计划每小时检查一次演示数据。只有整个
`documentRef` 下的回合都已处于完成、停止、失败、部分完成或需要核对状态至少 24 小时，且没有
仍有效的写执行租约时，才会在单个数据库事务中删除会话、事件、内容、回执、提案、上下文、租约、
命令墓碑和 Agent 授权主体。活动、排队、等待用户操作或可恢复的中断回合始终保留。

Agent 回合唤醒任务和清理任务完成后同样保留 24 小时，之后由 pg-boss 清除。清理结果日志只包含
删除计数、耗时和 pg-boss job ID，不包含消息、reasoning 或模型上下文。

## 运维日志

服务端向 stdout 写入每行一个 JSON 对象的结构化日志，覆盖请求关联、Agent 回合状态、队列
结果、模型请求耗时和生命周期事件。请求关联 ID 同时通过 `X-Request-Id` 响应头返回。

普通日志采用固定字段白名单，不记录 Cookie、API key、完整 prompt、原始 reasoning、完整
`EditorDocument`、请求/响应 body、HTTP headers、数据库错误消息或 stack。

Vue 与 React Playground 的 Vite 代理会把 `/api/agent` 转发到 `127.0.0.1:5178`（可通过
`AGENT_SERVER_PROXY_TARGET` 覆盖），并注入本地调试用的 `X-Authenticated-User-Id`（默认为
`playground-dev`，可通过 `AGENT_DEV_USER_ID` 覆盖）。不设置 `VITE_AGENT_SERVER_URL` 时，
playground 继续使用 Fake Transport。

固定 PostgreSQL 容器验收需要 Docker：

```bash
pnpm test:agent-server:database
```

真实模型 smoke 不进入默认测试；缺少凭证时自动跳过：

```bash
DEEPSEEK_API_KEY=... pnpm test:agent-server:deepseek-smoke
```
