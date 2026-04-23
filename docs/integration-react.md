# React 集成指南（`@ek-aiot/2d-editor-core`）

> 目标读者：在 React（CRA/Webpack 5 优先）中直接接入 core 引擎能力，不引入 Vue/Pinia 壳层。

## 1. 包定位与边界

| 包                        | 定位                            | 提供能力                                                                            | 不提供能力                                                       |
| ------------------------- | ------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `@ek-aiot/2d-editor-core` | 框架无关引擎层（browser-first） | `createStage`、schema/runtime types、bindingValues protocol/connectors、codec/utils | Vue UI、Pinia store、内置 materials assets、dnd 协议、`types/ui` |
| `@ek-aiot/2d-editor`      | Vue 壳层                        | `EditorShell`、Pinia store、现成面板与交互壳层                                      | React 壳层                                                       |

如果你在 Vue 项目里直接使用组件，请走 `docs/integration.md`。如果你在 React 项目中自己维护状态和 UI，请走本页。

## 2. 环境与安装

### 2.1 ESM-only

`@ek-aiot/2d-editor-core` 是 ESM-only。Webpack 5 / CRA（react-scripts 5）可直接消费 ESM 包。

### 2.2 依赖安装

`konva` 是 peer dependency，必须由宿主安装。

```bash
pnpm add @ek-aiot/2d-editor-core konva
```

## 3. 最短可跑：CanvasHost 等价结构

本仓库提供了可类型检查的 React 参考片段，建议直接拷贝后按业务裁剪：

- `docs/examples/react-core/canvas-host-like.tsx`
- `docs/examples/react-core/stage-bridge.ts`

### 3.1 页面最小接入示例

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

### 3.2 这个 `CanvasHostLike` 做了什么

`docs/examples/react-core/canvas-host-like.tsx` 已覆盖 React 宿主最关键桥接动作：

- mount 时 `createStage(container, options)`
- unmount 时 `stage.destroy()`
- `ResizeObserver` 监听容器尺寸并调用 `stage.setSize`
- React state 变化时调用 `setMode / setTool / setCanvasConfig / setNodes / setSelection / setBindingValues`
- Stage callbacks（selection / visual patch / text patch / pipe draw / pipe edit / tool request）回流为 React state patch

## 4. callbacks -> React state patch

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

## 5. Theme / Messages 覆写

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

## 6. Runtime connectors（可选）

当页面是 `display` 场景，需要把 runtime values 持续推到 `stage.setBindingValues`。可复用：

- `docs/examples/react-core/runtime-connectors.ts`

该文件封装了：

- `createHttpRuntimeBindingBridge(...)`
- `createWebSocketRuntimeBindingBridge(...)`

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

## 7. 宿主职责清单（React 侧）

使用 core 时，以下能力由宿主负责：

- 状态管理：document/nodes/selection/tool/history
- UI 壳层：工具栏、面板、属性表单、反馈提示
- materials 解析：通过 `resolveMaterialByType(type)` 提供自定义 material
- 热键策略：是否启用、与页面其它热键冲突规避
- 运行时连接：轮询/WS 生命周期与错误处理

## 8. 常见问题

### 8.1 画布不显示（尺寸为 0）

`createStage` 依赖容器尺寸。请确保容器有明确宽高，且 `ResizeObserver` 正在工作。

### 8.2 切路由后内存持续增长

常见原因是忘记在 unmount 时 `stage.destroy()`。参考 `canvas-host-like.tsx` 的 cleanup 逻辑。

### 8.3 出现“物料缺失”占位框

这是预期行为：core 不内置 materials assets。需要宿主提供 `resolveMaterialByType` 或只使用基础 shape 渲染。

### 8.4 `exportPng` 报跨域污染

当节点使用了跨域图片且服务端未配置 CORS，会触发 tainted canvas。请为图片资源启用跨域可读策略。

## 9. 文档片段一致性校验

本页关键片段对应源码位于 `docs/examples/react-core/*`，可单独运行类型检查：

```bash
pnpm exec tsc -p docs/examples/react-core/tsconfig.json --noEmit
```

建议在 core exports 变更后，优先跑这条命令，先发现文档示例漂移。

## 10. 阶段边界与后续迁移

当前阶段（core v0.1）定位是引擎层复用，不包含 headless state/history/clipboard/hotkeys 统一实现。

后续阶段（Unit 5/6）会补齐 headless 能力。建议现在就把 React 宿主中的“bridge 纯函数”与“UI 壳层”分离，后续迁移成本最低。

## 11. CRA/Webpack 5 验收清单

最小验收建议按以下顺序执行：

1. 页面可创建 stage，基础节点可渲染与交互。
2. callbacks 能回流并更新宿主 state（selection / visual patch / text / pipe）。
3. 容器 resize 后画布同步更新，无裁切。
4. `exportPng` 可导出；跨域失败时错误语义可识别并可排查。
5. connectors 为可选项：不接入 runtime 时，静态文档渲染不受影响。
