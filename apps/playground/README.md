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
`@ek-aiot/2d-editor-agent` 工具目录和 AI SDK runtime adapter。它只生成 audit 结果和 pending
proposal，不会直接 apply 到 live editor state。

在 `apps/playground/.env.local` 中配置：

```bash
OPENAI_API_KEY=
PLAYGROUND_AGENT_MODEL=
OPENAI_BASE_URL=
```

`OPENAI_BASE_URL` 仅用于 OpenAI-compatible gateway。缺少 `OPENAI_API_KEY` 或
`PLAYGROUND_AGENT_MODEL` 时，endpoint 会返回 `agent_not_configured`，playground 不会崩溃。

安全边界：

- AI SDK 和 provider SDK 只在 playground 的 Node/Vite server runtime 中使用。
- `OPENAI_API_KEY`、`PLAYGROUND_AGENT_MODEL`、`OPENAI_BASE_URL` 只从 dev server 环境读取，不作为
  `EditorShell` prop 或浏览器环境变量传入。
- 浏览器请求只发送 document snapshot、selected ids、mode、material summary、dataset placeholder
  names 和 runtime variable names。
- `runtimeDatasetVariables` 的当前值、provider key、cookie、authorization header resolved value 和
  live `bindingValues` 不会进入 request、prompt 或 audit log。
- 自动化测试和 docs examples 不需要真实 provider key。缺少 provider 配置时，endpoint 返回
  `agent_not_configured`，editor 本体仍可启动。
