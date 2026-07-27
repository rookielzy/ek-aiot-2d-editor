# `materials` 内置物料

本目录提供框架无关的默认物料目录。`builtin.ts` 将基础图形和设备 SVG 组装成 `MaterialItem[]`，
供 headless session 或宿主物料面板使用。

## 组成

- 5 个基础物料：矩形、圆形、多边形、单行文本、多行文本。
- 11 个设备物料：HVAC、电气和传感器/仪表设备。
- `DEFAULT_MATERIAL_ICON_URLS`：冻结的设备图标 URL 表。
- `BuiltinMaterialLabels`：允许宿主注入 16 个物料的显示名称。
- `createBuiltinMaterials(labels)`：生成完整内置目录，并填充缩略图和默认视觉尺寸。

SVG 文件位于 [`assets/`](./assets/README.md)，通过 `new URL(..., import.meta.url)` 纳入构建。
本目录不包含拖放事件、面板 UI 或框架组件。
