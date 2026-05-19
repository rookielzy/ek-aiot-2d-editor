# @ek-aiot/2d-editor-core

`@ek-aiot/2d-editor-core` 是 2D 编辑器的框架无关能力层（browser-first，ESM-only）。

当前版本：`v0.1.x`

## Included（公开导出）

- `stage`
  - `createStage`
  - `StageHandle`、`CreateStageOptions`、`ExportPngOptions`
  - `DEFAULT_STAGE_UI_THEME`、`DEFAULT_STAGE_UI_MESSAGES`
- `types`
  - `schema`：`CanvasConfig`、`NodeInstance`、`EditorDocument`、`MaterialCategory` 等
  - `interaction`：`EditorMode`、`EditorTool`、`SnappingConfig` 等
  - `runtime`：`BindingValues`、`BindingRuntimeValue`
- `runtime`
  - `protocolV1` 解析与归约
  - `protocolV1Client` 序列化
  - connectors：HTTP polling / WebSocket
  - HTTP dataset utilities：request build、response mapping、conflict detection、dataset connector
  - `collectRequiredBindingKeys`
- `utils`
  - `parseEditorDocumentJson`
  - `nodeTypes` / `render` / `dom` 通用工具

## Not Included（非目标边界）

- `types/ui`
- `materials` 内置资源与 dnd 协议
- Vue/Pinia store 与 UI 壳层组件
- React UI shell / controller UI
- Agent runtime、AI SDK、MCP transport 或 provider SDK
- live apply 审批 UI

## Usage

```ts
import {
  createStage,
  DEFAULT_STAGE_UI_THEME,
  parseEditorDocumentJson,
  createRuntimeHttpDatasetConnector,
  createWebSocketBindingValuesConnector,
} from "@ek-aiot/2d-editor-core";
```

## Agent boundary

Core 保持 AI/MCP/UI-free。Agent 相关 package 会读取 core 的 `EditorDocument`、runtime helper 和 schema
类型来构造安全上下文，但 core 自身不调用模型、不注册 MCP tool、不暴露 Vue/React UI，也不保存
`bindingValues` live values 或 runtime dataset variable values。

Agent 集成说明见：`../../docs/agent-integration.md`

完整计划请查看：`../../docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
