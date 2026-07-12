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

## Agent runtime demo

The Vue playground injects `agentRuntime` from
`@ek-aiot/2d-editor-agent-runtime/client`. Browser code talks to `/api/agent/propose` only; Vite
`configureServer` dynamically imports the runtime server, Vite plugin, and DeepSeek provider
subpaths.

Server-only env:

```bash
DEEPSEEK_API_KEY=
EK_AGENT_MODEL=deepseek-v4-pro
EK_AGENT_BASE_URL=https://api.deepseek.com
EK_AGENT_ENABLE_THINKING=0
```

缺少 `DEEPSEEK_API_KEY` 时，endpoint 返回 `agent_not_configured`，playground 不会崩溃。开发 demo
显式启用 `allowUnauthenticatedDev: true`，并限制本地 trusted Host/Origin；生产 host 必须提供
`authorizeRequest`。

安全边界：

- Provider config only lives in the Node/Vite server runtime. It is not an `EditorShell` prop and is
  not exposed through browser env.
- Browser requests send the core runtime envelope: user prompt, safe context, protocol versions, and
  prompt metadata.
- `runtimeDatasetVariables` 的当前值、provider key、cookie、authorization header resolved value 和
  live `bindingValues` 不会进入 safe context、runtime response、timeline、diagnostics 或 logs。
- Runtime response and timeline are sanitized; they do not expose raw prompts, raw provider response,
  or reasoning content.
- 自动化测试和 docs examples 不需要真实 provider key。缺少 provider 配置时，endpoint 返回
  `agent_not_configured`，editor 本体仍可启动。

Runtime package docs: `../../docs/agent-runtime-package.md`
