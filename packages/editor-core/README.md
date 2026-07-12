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
- Agent runtime、AI SDK、orchestration framework 或 provider SDK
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

Core owns the provider-neutral Agent contracts: runtime protocol constants, request/response types,
safe context redaction/budgeting, Canvas Intent IR, proposal compilation, stale checks, and draft
apply helpers. It does not import the runtime package, call a model, read env, expose Vue/React UI,
or save `bindingValues` live values / runtime dataset variable values.

Agent integration and release guardrails:

- `../../docs/agent-integration.md`
- `../../docs/agent-release-guardrails.md`

完整计划请查看：`../../docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
