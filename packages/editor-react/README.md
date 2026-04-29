# @ek-aiot/2d-editor-react

React 壳层包（scaffold）。本包在 **Unit 1** 阶段只提供“包形态与公开契约”，不代表完整 React 编辑器能力已实现。

## 安装与使用

> 本包为 ESM-only library，依赖 Vite library build 产物。真正发布到 npm 前会在后续发布单元做 registry preflight。

```ts
import { ReactEditorShell } from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";

export function App() {
  return <ReactEditorShell style={{ width: 800, height: 600 }} />;
}
```

## 当前能力（Unit 1）

- 提供包名/exports/peerDependencies/build/typecheck/test 的完整 scaffold
- 暴露最小公共 API：`ReactEditorShell`（占位组件）
- 提供稳定的 CSS 出口：`@ek-aiot/2d-editor-react/style.css`

## 非目标（Unit 1）

- 不包含 controller、CanvasHost、toolbar、panels、hotkeys、clipboard、导入导出等行为实现
- 不依赖 `vue` / `pinia`，也不依赖 `@ek-aiot/2d-editor`（Vue 壳层）

## 依赖边界

- `react` / `react-dom` / `konva`：peerDependencies（由宿主应用提供）
- `@ek-aiot/2d-editor-core`：dependency（随包安装）
