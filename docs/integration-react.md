# React 集成指南（`@ek-aiot/2d-editor-react` / `@ek-aiot/2d-editor-core`）

> 目标读者：在 React 项目中接入完整编辑器体验，或在高级场景中直接接入 core 引擎能力。

## 1. 包定位与边界

| 包                         | 定位                            | 提供能力                                                                             | 不提供能力                                                       |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `@ek-aiot/2d-editor-core`  | 框架无关引擎层（browser-first） | `createStage`、schema/runtime types、bindingValues protocol/connectors、codec/utils  | Vue UI、Pinia store、内置 materials assets、dnd 协议、`types/ui` |
| `@ek-aiot/2d-editor`       | Vue 壳层                        | `EditorShell`、Pinia store、现成面板与交互壳层                                       | React 壳层                                                       |
| `@ek-aiot/2d-editor-react` | React 壳层                      | `ReactEditorShell`、controller/hooks、toolbar、MaterialPanel、RightSidebar、CSS 出口 | Vue/Pinia 壳层、自定义业务后端连接                               |
| `@ek-aiot/2d-editor-agent` | Agent 工具核心                  | model-free context、validation、diff、proposal 契约                                  | AI SDK、MCP transport、live apply                                |

如果你在 Vue 项目里直接使用组件，请走 `docs/integration.md`。如果你在 React 项目中需要完整编辑器 UX，优先使用 `@ek-aiot/2d-editor-react`。只有在你要自建 React UI/状态管理时，才直接使用 `@ek-aiot/2d-editor-core`。

## 2. 环境与安装

### 2.1 ESM-only

`@ek-aiot/2d-editor-react` 和 `@ek-aiot/2d-editor-core` 都是 ESM-only。Webpack 5 / CRA（react-scripts 5）可直接消费 ESM 包。

### 2.2 依赖安装

完整 React 壳层需要宿主安装 React、ReactDOM、Konva：

```bash
pnpm add @ek-aiot/2d-editor-react react react-dom konva
```

core-only advanced 接入只需要 core + Konva：

```bash
pnpm add @ek-aiot/2d-editor-core konva
```

## 3. 推荐路径：完整 ReactEditorShell

```tsx
import {
  EditorLayout,
  EditorMode,
  type BindingValues,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { ReactEditorShell } from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";

const doc: EditorDocument = {
  schemaVersion: 1,
  canvas: {
    sizeMode: "fit",
    fixedSize: { width: 1920, height: 1080 },
    backgroundColor: "#ffffff",
    grid: { enabled: true, size: 24, color: "#e2e8f0", opacity: 1, strokeWidth: 1 },
  },
  nodes: [],
};

const bindingValues: BindingValues = {};
const materials: MaterialItem[] = [];

export function ReactEditorPage() {
  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <ReactEditorShell
        initialDocument={doc}
        mode={EditorMode.EDIT}
        layout={EditorLayout.FULL}
        hotkeys
        bindingValues={bindingValues}
        materials={materials}
        materialMergeStrategy="append"
      />
    </div>
  );
}
```

`ReactEditorShell` 会渲染 toolbar、MaterialPanel、CanvasHost 和 RightSidebar。编辑态默认 `full` 布局；`display` 模式在 `layout` 未显式传入时默认解析为 `canvas-only`。

本仓库可通过 React playground 验证完整壳层：

```bash
pnpm dev:react
```

该 playground 直接消费 workspace source 和 `packages/editor-react/style.css`，不需要先构建 `packages/editor-react/dist`。

## 4. 高级路径：CanvasHost 等价结构

本仓库提供了可类型检查的 React 参考片段，建议直接拷贝后按业务裁剪：

- `docs/examples/react-core/canvas-host-like.tsx`
- `docs/examples/react-core/stage-bridge.ts`

### 4.1 页面最小接入示例

```tsx
import { EditorMode, type BindingValues, type EditorDocument } from "@ek-aiot/2d-editor-core";
import { useState } from "react";

import { CanvasHostLike } from "./canvas-host-like";

const demoDocument: EditorDocument = {
  schemaVersion: 1,
  canvas: {
    sizeMode: "fit",
    fixedSize: { width: 1920, height: 1080 },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  },
  nodes: [],
};

export function ReactCorePage(): JSX.Element {
  const [bindingValues] = useState<BindingValues>({});

  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <CanvasHostLike
        document={demoDocument}
        mode={EditorMode.EDIT}
        bindingValues={bindingValues}
      />
    </div>
  );
}
```

### 4.2 这个 `CanvasHostLike` 做了什么

`docs/examples/react-core/canvas-host-like.tsx` 已覆盖 React 宿主最关键桥接动作：

- mount 时 `createStage(container, options)`
- unmount 时 `stage.destroy()`
- `ResizeObserver` 监听容器尺寸并调用 `stage.setSize`
- React state 变化时调用 `setMode / setTool / setCanvasConfig / setNodes / setSelection / setBindingValues`
- Stage callbacks（selection / visual patch / text patch / pipe draw / pipe edit / tool request）回流为 React state patch

## 5. callbacks -> React state patch

桥接逻辑在 `docs/examples/react-core/stage-bridge.ts`：

- `createStageBridgeCallbacks(...)`：把 Stage 回调转换为 state updater
- `syncStageFromBridgeState(...)`：把 state 推送到 StageHandle
- `replaceDocumentInBridgeState(...)`：宿主切图时同步 document，同时收敛 selection

典型调用方式：

```ts
import { createStageBridgeCallbacks } from "./stage-bridge";

const stageCallbacks = createStageBridgeCallbacks({
  setBridgeState: setState,
});
```

这部分建议保持纯函数风格，便于后续迁移到 headless（Unit 5/6）。

## 6. Theme / Messages 覆写

core 提供默认值：

- `DEFAULT_STAGE_UI_THEME`
- `DEFAULT_STAGE_UI_MESSAGES`

你可以按需覆写再传给 `createStage` 或 `stage.setUiTheme/setUiMessages`：

```ts
import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  type StageUiMessages,
  type StageUiTheme,
} from "@ek-aiot/2d-editor-core";

const uiTheme: StageUiTheme = {
  ...DEFAULT_STAGE_UI_THEME,
  accent: "#0ea5e9",
};

const uiMessages: StageUiMessages = {
  ...DEFAULT_STAGE_UI_MESSAGES,
  materialWarning: {
    ...DEFAULT_STAGE_UI_MESSAGES.materialWarning,
    title: "Material Missing",
  },
};
```

## 7. Runtime connectors（可选）

当页面是 `display` 场景，需要把 runtime values 持续推到 `stage.setBindingValues`。可复用：

- `docs/examples/react-core/runtime-connectors.ts`

该文件封装了：

- `createHttpRuntimeBindingBridge(...)`
- `createWebSocketRuntimeBindingBridge(...)`
- `createHttpDatasetRuntimeBindingBridge(...)`

内部会根据 `collectRequiredBindingKeys(document)` 自动维护订阅 keys。

HTTP 示例：

```ts
import { createHttpRuntimeBindingBridge } from "./runtime-connectors";

const bridge = createHttpRuntimeBindingBridge({
  url: "/api/runtime/bindings",
  initialDocument: doc,
  onUpdate(values) {
    setBindingValues(values);
  },
  onError(error) {
    console.error("[runtime:http]", error);
  },
});

bridge.start();
// 文档切换时：bridge.setDocument(nextDoc)
// 卸载时：bridge.stop()
```

如果文档由 Vue 编辑器的“数据源”抽屉配置了 `runtimeDatasets`，React 宿主也可以使用同一个
core helper。真实变量值仍由宿主注入，不会从文档读取：

```ts
import { createHttpDatasetRuntimeBindingBridge } from "./runtime-connectors";

const bridge = createHttpDatasetRuntimeBindingBridge({
  initialDocument: doc,
  variables: {
    tenant: "acme",
    token: authToken,
  },
  onUpdate(values) {
    setBindingValues(values);
  },
  onError(error) {
    console.error("[runtime:dataset]", error);
  },
});

bridge.start();
// 文档切换时：bridge.setDocument(nextDoc)
// 变量刷新时：bridge.setVariables(nextVariables)
// 卸载时：bridge.stop()
```

## 8. 宿主职责清单（React 侧）

使用 `ReactEditorShell` 时，宿主主要负责：

- 提供容器尺寸、初始文档、运行态 `bindingValues`
- 传入宿主物料 `materials` 与 `materialMergeStrategy`
- 选择 `mode/layout/hotkeys` 等运行态 props
- 通过 `onDocumentChange` 持久化或同步文档变更

直接使用 core 时，以下能力由宿主负责：

- 状态管理：document/nodes/selection/tool/history
- UI 壳层：工具栏、面板、属性表单、反馈提示
- materials 解析：通过 `resolveMaterialByType(type)` 提供自定义 material
- 热键策略：是否启用、与页面其它热键冲突规避
- 运行时连接：轮询/WS 生命周期与错误处理

## 9. 常见问题

### 9.1 画布不显示（尺寸为 0）

`createStage` 依赖容器尺寸。请确保容器有明确宽高，且 `ResizeObserver` 正在工作。

### 9.2 切路由后内存持续增长

常见原因是忘记在 unmount 时 `stage.destroy()`。参考 `canvas-host-like.tsx` 的 cleanup 逻辑。

### 9.3 出现“物料缺失”占位框

这是预期行为：core 不内置 materials assets。需要宿主提供 `resolveMaterialByType` 或只使用基础 shape 渲染。

### 9.4 `exportPng` 报跨域污染

当节点使用了跨域图片且服务端未配置 CORS，会触发 tainted canvas。请为图片资源启用跨域可读策略。

## 10. 文档片段一致性校验

本页关键片段对应源码位于 `docs/examples/react-core/*`，可单独运行类型检查：

```bash
pnpm exec tsc -p docs/examples/react-core/tsconfig.json --noEmit
```

建议在 core exports 变更后，优先跑这条命令，先发现文档示例漂移。

## 11. 本地验证清单

React shell 完整体验：

```bash
pnpm dev:react
```

手动冒烟建议：

1. 首屏可见 toolbar、material panel、canvas、right sidebar。
2. 拖入宿主物料，选择节点并修改外观/几何。
3. 选择管道，修改样式和 flow 设置。
4. 切换 `display + auto`，确认布局变成 `canvas-only`。
5. 修改 runtime values，确认绑定文本、颜色规则、管道流动变化。
6. 导入/导出 JSON，导出 PNG。

## 12. Agent runtime（可选）

React shell 默认是 no Agent 模式。只有宿主传入 `agentRuntime` 后，`ReactEditorShell` 才显示 Agent 面板。

```tsx
import { EditorMode } from "@ek-aiot/2d-editor-core";
import { ReactEditorShell, type ReactEditorAgentRuntime } from "@ek-aiot/2d-editor-react";

const agentRuntime: ReactEditorAgentRuntime = {
  async run(request) {
    return fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }).then((response) => response.json());
  },
};

export function ReactEditorPage() {
  return <ReactEditorShell mode={EditorMode.EDIT} agentRuntime={agentRuntime} />;
}
```

安全上下文：

- request 只包含 `EditorDocument`、selected ids、mode、material summary、required binding keys、runtime
  dataset variable names 和 agent context summary
- 不包含 `bindingValues` live values、runtime dataset variable values、dataset test values、provider secrets、
  Authorization/Cookie/password/secret-like values
- `agentRuntime` 是宿主注入的 adapter；`@ek-aiot/2d-editor-react` 不内置 AI SDK、MCP SDK 或 provider SDK
- Agent 生成 candidate proposal；确认前不修改 live editor state
- 确认 apply 走 controller `applyDocument` boundary；runtime 不能直接改 controller state
- `preview` / `display` 可以 audit 和展示 proposal，但不能 apply proposal

类型检查示例见 `./examples/agent/react-host-runtime.tsx`。完整模式矩阵见 `./agent-integration.md`。

## 13. 外部 MCP server（可选）

React 宿主可以把已导出的 `EditorDocument` JSON 交给 `apps/editor-mcp-server` 做 out-of-process 检查、校验、diff 和候选变更提案。`@ek-aiot/2d-editor-react` 本身不依赖 MCP SDK，也不需要模型 provider key。

使用边界：

- MCP server 是本地 stdio 进程，不嵌入 React runtime
- 工具调用必须显式传 `documentPath` 或 `sessionId`
- allowed roots 限制本地文件访问范围
- read/validate/diff/proposal 默认只返回结构化结果，不写源文件
- write 默认禁用；启用后必须提供 baseline hash，并进行原子写入
- stdio stdout 只用于 MCP protocol messages，日志必须走 stderr
- 不要把 `bindingValues`、runtime dataset variable values、Authorization/Cookie/API key/password/secret-like values 写入文档或传给工具输出

启动示例：

```bash
pnpm dev:mcp -- --allowed-root "$PWD"
```

更多工具列表和 Inspector smoke 入口见 `apps/editor-mcp-server/README.md`。

## 14. 阶段边界与后续迁移

当前 React 推荐路径已经是 `@ek-aiot/2d-editor-react` full shell。`docs/examples/react-core/*` 保留给自定义 React 壳层或只使用 core 的高级场景。

后续阶段（Unit 5/6）会补齐 headless 能力。建议现在就把 React 宿主中的“bridge 纯函数”与“UI 壳层”分离，后续迁移成本最低。

## 15. CRA/Webpack 5 验收清单

最小验收建议按以下顺序执行：

1. 页面可创建 stage，基础节点可渲染与交互。
2. callbacks 能回流并更新宿主 state（selection / visual patch / text / pipe）。
3. 容器 resize 后画布同步更新，无裁切。
4. `exportPng` 可导出；跨域失败时错误语义可识别并可排查。
5. connectors 为可选项：不接入 runtime 时，静态文档渲染不受影响。
