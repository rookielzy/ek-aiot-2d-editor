# @ek-aiot/2d-editor-react

React 壳层包。截止 **Unit 5**，本包已提供可订阅的 **editor controller + hooks**、`CanvasHost` stage
bridge、顶部 toolbar、window hotkeys、JSON 导入导出和 PNG 导出入口，用于把
`@ek-aiot/2d-editor-core` 的 headless state/actions 接入 React 渲染生命周期。

注意：MaterialPanel、RightSidebar、属性表单和运行态绑定面板仍在后续单元。

## 安装与使用

> 本包为 ESM-only library，依赖 Vite library build 产物。真正发布到 npm 前会在后续发布单元做 registry preflight。

### 1) 完整 React 壳层入口

```tsx
import { ReactEditorShell } from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";

export function App() {
  return <ReactEditorShell style={{ width: 800, height: 600 }} hotkeys />;
}
```

`ReactEditorShell` 会创建 controller/provider，渲染 toolbar + `CanvasHost`，并在内部持有 `StageHandle`
ref。编辑动作走 controller action；zoom/reset/fit 和 PNG 导出走 stage handle。

### 2) controller + hooks（自定义 UI 的唯一读写入口）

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

## 当前能力（Unit 5）

- 提供包名/exports/peerDependencies/build/typecheck/test 的完整 scaffold
- 提供可订阅的 `createEditorController`（snapshot + subscribe + actions）
- 提供 React 侧注入与订阅：`EditorControllerProvider`、`useEditorController`、`useEditorSnapshot`
- 提供 `CanvasHost`，把 controller snapshot 同步到 core `StageHandle`
- 提供 `ReactEditorShell`、`EditorToolbar` 和 `useEditorHotkeys`
- Toolbar 覆盖工具切换、undo/redo、内部 clipboard、delete、JSON 导入导出、PNG 导出和视图控制
- 提供稳定的 CSS 出口：`@ek-aiot/2d-editor-react/style.css`

## 行为边界

- Clipboard 是 headless 内部内存 clipboard，不对接系统 clipboard。
- Hotkeys 默认在 `window` 上监听；`hotkeys={false}` 可关闭。
- `display` / `preview` 等非 edit mode 会禁用编辑 toolbar 与编辑 hotkeys，但保留 zoom/reset/fit/PNG。
- JSON import 使用 core schema parser 校验，并在覆盖前调用 `window.confirm`。
- PNG 导出错误会透传 core/stage `Error.message`，常见 CORS/画布尺寸错误由 core 生成。
- `download`、`filename`、messages 等工具保持包内私有，不作为 public API。

## 非目标（Unit 5）

- 不包含 MaterialPanel、RightSidebar、属性表单、运行态绑定面板等完整侧栏交互
- 不依赖 `vue` / `pinia`，也不依赖 `@ek-aiot/2d-editor`（Vue 壳层）

## 依赖边界

- `react` / `react-dom` / `konva`：peerDependencies（由宿主应用提供）
- `@ek-aiot/2d-editor-core`：dependency（随包安装）
