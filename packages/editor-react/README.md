# @ek-aiot/2d-editor-react

React 壳层包。截止 **Unit 3**，本包已提供可订阅的 **editor controller + hooks**（外部 store 契约），用于把
`@ek-aiot/2d-editor-core` 的 headless state/actions 接入 React 渲染生命周期。

注意：**CanvasHost、toolbar、panels、window hotkeys listener 等完整编辑器 UX 仍在后续单元**。

## 安装与使用

> 本包为 ESM-only library，依赖 Vite library build 产物。真正发布到 npm 前会在后续发布单元做 registry preflight。

### 1) 最小壳层（占位组件）

```ts
import { ReactEditorShell } from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";

export function App() {
  return <ReactEditorShell style={{ width: 800, height: 600 }} />;
}
```

### 2) Unit 3：controller + hooks（推荐作为后续 UI 的唯一读写入口）

```tsx
import React from "react";
import {
  EditorControllerProvider,
  createEditorController,
  useEditorController,
  useEditorSnapshot,
} from "@ek-aiot/2d-editor-react";

const controller = createEditorController();

function Toolbar() {
  const snapshot = useEditorSnapshot();
  const controller = useEditorController();

  return (
    <button onClick={() => controller.actions.undo()} disabled={!snapshot.capabilities.canUndo}>
      Undo
    </button>
  );
}

export function App() {
  return (
    <EditorControllerProvider controller={controller}>
      <Toolbar />
    </EditorControllerProvider>
  );
}
```

## 当前能力（Unit 3）

- 提供包名/exports/peerDependencies/build/typecheck/test 的完整 scaffold
- 提供可订阅的 `createEditorController`（snapshot + subscribe + actions）
- 提供 React 侧注入与订阅：`EditorControllerProvider`、`useEditorController`、`useEditorSnapshot`
- `ReactEditorShell` 仍为占位组件（不代表完整编辑器已实现）
- 提供稳定的 CSS 出口：`@ek-aiot/2d-editor-react/style.css`

## 非目标（Unit 3）

- 不包含 CanvasHost、toolbar、panels、window hotkeys listener、clipboard UI、导入导出 UI 等完整交互
- 不依赖 `vue` / `pinia`，也不依赖 `@ek-aiot/2d-editor`（Vue 壳层）

## 依赖边界

- `react` / `react-dom` / `konva`：peerDependencies（由宿主应用提供）
- `@ek-aiot/2d-editor-core`：dependency（随包安装）
