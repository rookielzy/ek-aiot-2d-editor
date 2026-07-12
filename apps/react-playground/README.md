# react-playground

本目录是 `@ek-aiot/2d-editor-react` 的本地联调/演示应用（Vite + React + Konva）。

文档入口：`../../docs/README.md`

Agent 集成说明：`../../docs/agent-integration.md`

## 开发

在仓库根目录执行：

```bash
pnpm dev:react
```

也可以在本目录执行：

```bash
pnpm dev
```

## 说明

- 该应用会渲染 `<ReactEditorShell />`（见 `src/App.tsx`）
- Vite alias 直接指向 `packages/editor-react/src/index.ts`、`packages/editor-react/style.css` 和 `packages/editor-core/src/index.ts`
- 该应用用于验证 React 壳层，不依赖 `vue`、`pinia` 或 `@ek-aiot/2d-editor`
- Agent runtime 由 host 注入；React package 不携带 AI SDK、runtime server handler、provider adapter 或 provider key
- 默认 `pnpm dev` 仍启动 Vue playground；React playground 需要显式使用 `pnpm dev:react`

## Agent runtime demo

React playground follows the same package-shaped runtime path as Vue playground:

- browser code imports `@ek-aiot/2d-editor-agent-runtime/client`;
- Vite `configureServer` dynamically imports server/provider subpaths;
- `ReactEditorShell` receives only `agentRuntime` and `agentTarget`;
- provider env is server-only.

Server-only env:

```bash
DEEPSEEK_API_KEY=
EK_AGENT_MODEL=deepseek-v4-pro
EK_AGENT_BASE_URL=https://api.deepseek.com
EK_AGENT_ENABLE_THINKING=0
```

Missing `DEEPSEEK_API_KEY` returns `agent_not_configured`. Development demo requests use
`allowUnauthenticatedDev: true` only with local trusted Host/Origin. Production hosts must provide
`authorizeRequest`.

## 手动冒烟清单

1. 首屏可见 toolbar、物料面板、canvas、右侧栏。
2. 拖入一个宿主物料，选择节点并修改外观/几何。
3. 选择管道节点，修改线宽、虚线、箭头、流动配置。
4. 切换 `display + auto`，确认布局解析为 `canvas-only` 且运行态值显示。
5. 修改 runtime inputs，确认 display 模式的绑定文本、颜色规则和管道流动随值变化。
6. 切换 `append / replace` 和 material preset，确认物料列表和自定义 SVG 节点可用。
7. 导入/导出 JSON，导出 PNG。
