# Agent examples

这些示例用于类型检查文档中的 Agent 集成契约，不会调用外部模型服务，也不需要 provider key。

运行：

```bash
pnpm typecheck:docs
```

文件：

- `snippets.typecheck.tsx`：safe context builder 和基础 `EditorDocument` shape。
- `vue-host-runtime.ts`：Vue `EditorShell` 的 host-injected `EditorAgentRuntime` shape。
- `react-host-runtime.tsx`：React `ReactEditorShell` 的 host-injected `ReactEditorAgentRuntime` shape。
- `mcp-validation-client.ts`：外部 MCP client 连接本地 stdio server 并调用 `validate_editor_document` 的 shape。

示例只传 runtime dataset variable names，不传 runtime dataset variable values；也不把 `bindingValues` live values 放进 Agent context。
