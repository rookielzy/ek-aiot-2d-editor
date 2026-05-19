# @ek-aiot/2d-editor

2D 编辑器能力栈（Vue 3 / React / framework-free core + Konva）。拖拽入画 → 属性编辑（含设备绑定/测点挂载）→ JSON 导入导出 → PNG 导出。

完整文档与集成说明：`docs/README.md`

## 运行时能力

- `EditorShell` 当前支持：
  - `mode / layout / hotkeys / bindingValues / storeId`
  - `runtimeDatasetVariables`
  - `theme / locale / messages / materials / materialMergeStrategy`
- V5 产品通用化能力：
  - `theme`：`light | dark | system`
  - `locale`：`zh-CN | en-US`
  - `messages`：局部文案覆写
  - `materials`：宿主物料注入
  - `materialMergeStrategy`：`append | replace`

Monorepo（`pnpm workspace`）：

- `packages/editor`：发布包 `@ek-aiot/2d-editor`（Vue 壳层，ESM only）
- `packages/editor-react`：发布包 `@ek-aiot/2d-editor-react`（React 壳层，ESM only）
- `packages/editor-core`：发布包 `@ek-aiot/2d-editor-core`（框架无关引擎层，ESM only）
- `packages/editor-agent`：发布包 `@ek-aiot/2d-editor-agent`（model-free Agent 工具核心）
- `apps/playground`：Vue shell 开发/演示应用（默认 `pnpm dev`）
- `apps/react-playground`：React shell 开发/演示应用（显式 `pnpm dev:react`）
- `apps/http-dataset-server`：HTTP 数据源测试/示例服务（显式 `pnpm dev:http-dataset-server`）
- `apps/editor-mcp-server`：本地 external MCP server（显式 `pnpm dev:mcp`）

Agent 集成有三种模式：no Agent、host-injected in-app Agent、external MCP server。完整边界见
`docs/agent-integration.md`；发布前检查见 `docs/agent-release-guardrails.md`。

## 开发

```bash
nvm use
corepack enable
pnpm i
pnpm dev
```

HTTP 数据源联调：

```bash
pnpm dev:http-dataset-server
pnpm dev
```

React 壳层本地验证：

```bash
pnpm dev:react
```

如遇 `Ignored build scripts: esbuild`：

```bash
pnpm approve-builds
```

## 质量

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm typecheck:docs
```

## 构建

```bash
pnpm build
```

## 约束

- `packages/editor`：`vue/pinia/konva` 均为 `peerDependencies`
- `packages/editor-react`：`react/react-dom/konva` 均为 `peerDependencies`
- `packages/editor-core`：`konva` 为 `peerDependencies`，不引入 Vue/Pinia/React UI
- `packages/editor-agent`：只依赖 core，不引入 AI SDK、MCP SDK、provider SDK 或 UI framework
- AI SDK/provider runtime 只属于 host/playground runtime；MCP SDK 只属于 external MCP app
- Pinia store：只存可序列化 JSON；禁止存 Konva 实例
- `mode / layout / hotkeys / bindingValues / runtimeDatasetVariables / storeId / theme / locale / messages / materials / materialMergeStrategy` 都是宿主运行态输入；不进入 `EditorDocument`
- Agent request/prompt/audit log 只能使用安全上下文；`bindingValues` live values、runtime dataset variable values、provider secrets 和 token-like values 不进入 Agent 或 MCP 输出
- 编辑器 UI 使用 Tailwind class；你可以选择：引入预构建样式 `@ek-aiot/2d-editor/style.css`，或使用 Tailwind 扫描生成样式（见 `docs/integration.md`）
