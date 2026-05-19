# Agent 发布护栏

> 面向维护者。此清单用于发布前确认 Agent 文档、示例、依赖边界和人工确认边界没有漂移；它不是产品能力承诺。

## 1. Package dependency boundaries

- `packages/editor-core`：不得依赖 Vue、Pinia、React、AI SDK、MCP SDK 或 provider SDK。
- `packages/editor-agent`：只依赖 `@ek-aiot/2d-editor-core`；不得引入 UI framework、AI SDK、MCP SDK 或 provider SDK。
- `packages/editor`：只允许依赖 `@ek-aiot/2d-editor-core` 和 model-free `@ek-aiot/2d-editor-agent`；AI SDK、MCP SDK 和 provider SDK 不得进入 dependencies / peerDependencies / source imports。
- `packages/editor-react`：只允许依赖 `@ek-aiot/2d-editor-core` 和 model-free `@ek-aiot/2d-editor-agent`；不得引入 Vue/Pinia、AI SDK、MCP SDK 或 provider SDK。
- `apps/editor-mcp-server`：可以依赖 MCP SDK；不得依赖 AI SDK 或 provider SDK。
- `apps/playground`：可以在 dev server runtime 使用 AI SDK/provider SDK；不得把 provider key 暴露给 browser props 或 publishable packages。

## 2. Public API compatibility

- Vue `EditorShell` 的 `agentRuntime` 是可选 prop；未传时 UI 行为保持 no Agent 模式。
- React `ReactEditorShell` 的 `agentRuntime` 是可选 prop；未传时 UI 行为保持 no Agent 模式。
- Vue / React Agent 类型从包 public entry 导出，且不增加运行时 symbol。
- Core public entry 不暴露 Agent UI、store、materials dnd 或 MCP transport。
- MCP server 不作为 publishable npm package 对外承诺，除非后续发布策略另行定义。

## 3. Docs and examples

```bash
pnpm typecheck:docs
```

该命令检查 `docs/examples/agent/` 中的 TypeScript 示例：

- Vue host-injected runtime contract
- React host-injected runtime contract
- safe context builder shape
- MCP validation client/config shape

示例必须只使用 repo-current public package imports；不要从 package 内部源码路径导入。

## 4. Automated checks

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
pnpm -C packages/editor test
pnpm -C packages/editor-react test
pnpm -C packages/editor-core test
pnpm -C packages/editor-agent test
pnpm -C apps/playground test
pnpm -C apps/editor-mcp-server test
```

必要时也运行：

```bash
pnpm -C apps/react-playground test
```

## 5. Manual smoke

- Vue no Agent：不传 `agentRuntime`，确认 toolbar 和编辑主链路不出现 Agent 依赖。
- Vue host-injected Agent：传入本地 runtime，确认 audit 可运行，proposal 必须 preview 后手动 approve/deny。
- React no Agent：不传 `agentRuntime`，确认 controller、toolbar、canvas 和 right sidebar 行为不变。
- React host-injected Agent：传入本地 runtime，确认 proposal apply 走 controller boundary。
- Playground runtime：不配置 provider env 时 `/api/agent` 返回 `agent_not_configured`，editor 启动不受影响。
- MCP stdio：启动 `pnpm dev:mcp -- --allowed-root "$PWD"`，通过 Inspector 或 client 调用 validate/read 工具。
- MCP write guard：默认不注册 write tool；启用 write 后必须要求 baseline hash。

## 6. Privacy and security review

- `EditorDocument` export 不包含 `bindingValues`、runtime dataset variable values、dataset test values 或 provider secrets。
- Agent request / prompt / audit log 只包含 document、selected ids、mode、material summary、required binding keys 和 runtime dataset variable names。
- Audit log 记录 id、hash、tool names、status summary；不要记录 payload dump。
- MCP stdout 保持 protocol-only；诊断、debug 和 tool error 写 stderr。
- 文档和示例不得出现本机绝对路径、editor URI scheme、真实 provider key、Authorization/Cookie 值或 token-like 假值。

## 7. Release note prompts

发布说明至少覆盖：

- 新增或调整的 Agent 集成模式。
- public API 是否变化。
- package dependency boundary 是否保持。
- docs examples 和 release guardrail 是否通过。
- 是否存在需要 host 迁移的 runtime/provider 配置变化。
