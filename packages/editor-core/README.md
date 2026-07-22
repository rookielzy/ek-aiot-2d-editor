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
- `materials`
  - `createBuiltinMaterials`、`DEFAULT_MATERIAL_ICON_URLS`
  - Vue/React 共用的默认设备图标与物料目录

## Not Included（非目标边界）

- `types/ui`
- `materials` 的 dnd 协议与壳层交互
- Vue/Pinia store 与 UI 壳层组件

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

完整计划请查看：`../../docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
