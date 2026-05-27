# playground

本目录是 `@ek-aiot/2d-editor` 的本地联调/演示应用（Vite + Vue + Pinia + Tailwind）。

文档入口：`../../docs/README.md`

Agent 集成说明：`../../docs/agent-integration.md`

## 开发

在仓库根目录执行：

```bash
pnpm dev
```

HTTP 数据源联调时，另起一个终端启动示例服务：

```bash
pnpm dev:http-dataset-server
```

playground 已把 `/api/runtime` 代理到 `http://127.0.0.1:5177`，并向
`EditorShell` 注入了下面这组 `runtimeDatasetVariables`。点击 `Add HTTP dataset` 后，切到
`display` 即可触发轮询；也可以打开“数据源”直接测试请求：

```json
{
  "tenant": "demo",
  "token": "<host-value>"
}
```

## 说明

- 该应用会渲染 `<EditorShell />`（见 `src/App.vue`）
- Tailwind 已配置扫描 `packages/editor/src/**`（见 `src/styles/tailwind.css`）

## Agent runtime

playground 提供本地 dev-only `/api/agent` middleware，用于验证
`@ek-aiot/2d-editor-agent` 工具目录和 AI SDK runtime adapter。控制抽屉和注入给
`EditorShell` 的 Vue `agentRuntime.stream()` 都使用 playground-private `/api/agent/stream` NDJSON
endpoint 展示 `thinking`、文本 delta 和工具进度；最终事件仍携带与 `/api/agent` 一致的 response shape。
它只生成 audit 结果和 pending proposal，不会直接 apply 到 live editor state。

`/api/agent/stream` endpoint 本身仍是 playground-private；发布包只暴露模型无关的 Vue
`EditorAgentRuntime.stream` 可选 callback 契约。旧 host 只实现 `run()` 时继续走非流式 JSON，
React shell 仍是 Promise-based；approval response 继续走非流式 JSON helper。

在 `apps/playground/.env.local` 中配置：

```bash
PLAYGROUND_AGENT_PROVIDER=openai
OPENAI_API_KEY=
PLAYGROUND_AGENT_MODEL=
OPENAI_BASE_URL=
```

`PLAYGROUND_AGENT_PROVIDER` 默认是 `openai`。`OPENAI_BASE_URL` 仅用于 OpenAI-compatible gateway。
缺少 `OPENAI_API_KEY` 或 `PLAYGROUND_AGENT_MODEL` 时，endpoint 会返回 `agent_not_configured`，
playground 不会崩溃。

DeepSeek profile 仍只在 dev server runtime 中读取 key：

```bash
PLAYGROUND_AGENT_PROVIDER=deepseek
DEEPSEEK_API_KEY=
PLAYGROUND_AGENT_MODEL=deepseek-v4-pro
DEEPSEEK_BASE_URL=https://api.deepseek.com
# 可选：打印 DeepSeek 请求/错误摘要，不包含 key、完整 prompt 或 document。
PLAYGROUND_AGENT_DEBUG_DEEPSEEK=1
```

`PLAYGROUND_AGENT_PROVIDER` 可显式设为 `deepseek`；未设置时，`PLAYGROUND_AGENT_MODEL=deepseek-*`
也会自动走 DeepSeek profile。

DeepSeek thinking/reasoning 内容会作为 playground-private `reasoning_delta` stream event 进入控制抽屉的折叠
`thinking` 区域；最终 `answer` 仍只包含模型正文，不混入 reasoning。当前 profile 会把
`deepseek-v4-flash` / `deepseek-v4-pro` 标记为 thinking-capable，并在 OpenAI-compatible adapter 调用中启用
DeepSeek thinking 参数。旧 `deepseek-reasoner` 仍作为兼容 profile 保留，但会被标记为不支持 tool calling，
因此 audit/propose 这类依赖 editor tools 的请求会在 provider 调用前返回 `agent_not_configured`。

安全边界：

- AI SDK 和 provider SDK 只在 playground 的 Node/Vite server runtime 中使用。
- `OPENAI_API_KEY`、`DEEPSEEK_API_KEY`、`PLAYGROUND_AGENT_MODEL`、`OPENAI_BASE_URL`、
  `DEEPSEEK_BASE_URL` 只从 dev server 环境读取，不作为 `EditorShell` prop 或浏览器环境变量传入。
- 浏览器请求只发送 document snapshot、selected ids、mode、material summary、dataset placeholder
  names 和 runtime variable names。
- `runtimeDatasetVariables` 的当前值、provider key、cookie、authorization header resolved value 和
  live `bindingValues` 不会进入 request、prompt、audit log 或 stream event。
- Stream event 在 endpoint 边界做与 JSON response 一致的 redaction；中间工具事件只包含工具名、状态和
  错误摘要等 metadata，不发送 raw tool output。`reasoning_delta` 使用同一套敏感文本 redaction，且只有
  声明支持该事件的 playground stream client 才会收到。
- 自动化测试和 docs examples 不需要真实 provider key。缺少 provider 配置时，endpoint 返回
  `agent_not_configured`，editor 本体仍可启动。
