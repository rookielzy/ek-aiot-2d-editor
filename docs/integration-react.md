# React 集成指南（`@ek-aiot/2d-editor-react` / `@ek-aiot/2d-editor-core`）

> 目标读者：在 React 项目中接入完整编辑器体验，或在高级场景中直接接入 core 引擎能力。

## 1. 包定位与边界

| 包                         | 定位                            | 提供能力                                                                                                     | 不提供能力                                              |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `@ek-aiot/2d-editor-core`  | 框架无关引擎层（browser-first） | `createStage`、schema/runtime types、`CoreDataService` 与标准 IoT 校验/桥接、codec/utils、默认设备物料图标库 | Vue UI、Pinia store、内置 `fetch`、dnd 协议、`types/ui` |
| `@ek-aiot/2d-editor`       | Vue 壳层                        | `EditorShell`、Pinia store、现成面板/数据源 UI 与交互壳层                                                    | React 壳层                                              |
| `@ek-aiot/2d-editor-react` | React 壳层                      | `ReactEditorShell`、controller/hooks、toolbar、MaterialPanel、DataSourcesPanel、RightSidebar、CSS 出口       | Vue/Pinia 壳层、自定义业务后端执行器                    |
| `@ek-aiot/2d-editor-pdf`   | 可选 PDF 底图渲染包（ESM-only） | `createPdfUnderlayRenderer`（基于 `pdfjs-dist` 实现 `UnderlayRenderer` 端口）                                | 打包器 worker 自动猜测、文件上传/持久化                 |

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
  EditorSchemaVersion,
  createEmptyDataSources,
  type BindingValues,
  type ConnectionPortCatalog,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { ReactEditorShell } from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";

const doc: EditorDocument = {
  schemaVersion: EditorSchemaVersion,
  canvas: {
    sizeMode: "fit",
    fixedSize: { width: 1920, height: 1080 },
    backgroundColor: "#ffffff",
    grid: { enabled: true, size: 24, color: "#e2e8f0", opacity: 1, strokeWidth: 1 },
  },
  nodes: [],
  topologicalConnections: [],
  dataSources: createEmptyDataSources(),
};

const bindingValues: BindingValues = {};
const materials: MaterialItem[] = [];
const connectionPortCatalog = {
  categories: [{ id: "process-piping", label: "工艺管道" }],
  media: [
    { id: "water", label: "水" },
    { id: "steam", label: "蒸汽" },
  ],
} satisfies ConnectionPortCatalog;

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
        connectionPortCatalog={connectionPortCatalog}
        materialMergeStrategy="append"
      />
    </div>
  );
}
```

`ReactEditorShell` 会渲染 toolbar、MaterialPanel、CanvasHost 和 RightSidebar。编辑态默认 `full` 布局；`display` 模式在 `layout` 未显式传入时默认解析为 `canvas-only`。

`connectionPortCatalog` 与 Vue 壳层使用同一个 core 契约。文档只保存稳定 category/medium ID，
不保存宿主 label；未传目录时默认只提供 `process-piping`、未指定介质和 `water`。目录中已删除
但仍存在于文档的历史值会保留并标记为不可用，不会在打开文档时自动清空。目录只控制作者
选项，不参与 schema parse，也不会把物料端口定义重新同步到实例。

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
import {
  EditorMode,
  EditorSchemaVersion,
  createEmptyDataSources,
  type BindingValues,
  type EditorDocument,
} from "@ek-aiot/2d-editor-core";
import { useState } from "react";

import { CanvasHostLike } from "./canvas-host-like";

const demoDocument: EditorDocument = {
  schemaVersion: EditorSchemaVersion,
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
  topologicalConnections: [],
  dataSources: createEmptyDataSources(),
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
- 实例端口编辑由受控 `setConnectionPortEditTarget(...)`、
  `setConnectionPortOverlayContext(...)` 与 `onConnectionPortEditIntent` 桥接；intent 只包含稳定
  对象/端口身份和作者输入，不包含自动生成的 route points

自建壳层应把端口 intent 委托给根入口导出的
`createAddInstanceConnectionPortCommand()`、`createUpdateInstanceConnectionPortCommand()` 和
`createDeleteInstanceConnectionPortCommand()`，并在 command failed/no-op 后把最新 canonical nodes
重新同步给 stage。不要直接修改 `NodeInstance.connectionPorts`。`preview/display` 必须把端口编辑
target 设为 `null`，并拒绝合成 intent 绕过只读边界。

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

## 7. 数据源接入（Schema v6：`ReactEditorShell` 与 core-only）

### 7.1 `ReactEditorShell` 注入执行器与凭证（推荐）

`ReactEditorShell` 与 Vue `EditorShell` 共享同一套 Schema v6 数据源契约（ADR-0069、ADR-0077、ADR-0078）：核心包不内置 `fetch`，宿主传入 `dataRequestExecutor`、`dataCredentials`、`dataAuthRevision` 与可选 `dataMaxResponseBytes`，并可通过 `shellRef` 或扩展上下文的 `dataService` 只读订阅节点实时数据：

```tsx
import { useRef, useState } from "react";
import {
  EditorMode,
  ReactEditorShell,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type ReactEditorShellHandle,
} from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";

const credentials: readonly DataCredentialDescriptor[] = [
  { ref: "plant-api-key", label: "Plant IoT Key", available: true },
];

const executor: DataRequestExecutor = async (request) => {
  const headers: Record<string, string> = { ...request.headers };
  if (request.auth.kind === "api-key" && request.auth.credentialRef === "plant-api-key") {
    headers[request.auth.headerName] = "local-fixture-key";
  }
  const body = request.body !== null ? JSON.stringify(request.body) : undefined;
  if (body && !Object.keys(headers).some((name) => name.toLowerCase() === "content-type")) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(request.url, {
    method: request.method,
    headers,
    body,
    signal: request.signal,
  });
  const responseHeaders: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    responseHeaders[name] = value;
  });
  return {
    status: response.status,
    body: await response.text(),
    contentType: response.headers.get("content-type"),
    headers: responseHeaders,
  };
};

export function DisplayWithDataSources() {
  const shellRef = useRef<ReactEditorShellHandle>(null);
  const [authRevision, setAuthRevision] = useState(0);

  return (
    <ReactEditorShell
      shellRef={shellRef}
      mode={EditorMode.DISPLAY}
      dataRequestExecutor={executor}
      dataCredentials={credentials}
      dataAuthRevision={authRevision}
    />
  );
}
```

### 7.2 Core-only 场景：`createCoreDataService` 运行态桥接

如果自建 React 壳层并直接驱动 `StageHandle`，可复用类型检查通过的参考桥接：

- `docs/examples/react-core/data-sources.ts`

该文件封装了：

- `createFetchDataRequestExecutor(...)`
- `createDataSourceRuntimeBridge(...)`（组合 `createCoreDataService`、`collectBoundDataConnectionIds` 与 `projectDataSourceRuntimeValues`）

```ts
import { createDataSourceRuntimeBridge, createFetchDataRequestExecutor } from "./data-sources";

const executor = createFetchDataRequestExecutor({
  credentials: { "plant-api-key": "local-fixture-key" },
});

const bridge = createDataSourceRuntimeBridge({
  initialDocument: doc,
  executor,
  credentials: [{ ref: "plant-api-key", label: "Plant IoT Key", available: true }],
  authRevision: 0,
  hostBindingValues: { "pump-1:host_override": 24.5 },
  onUpdate(projected) {
    stage.setBindingValues(
      projected.bindingValues,
      projected.nodeBindingValues,
      projected.nodeEnumLabels,
      projected.pipeBindingValues,
    );
  },
});

bridge.start();
// 文档切换时：bridge.setDocument(nextDoc)
// 令牌刷新后：bridge.setAuthRevision(nextRevision)
// 离开 display 时：bridge.stop()
// 卸载时：bridge.dispose()
```

本地联调标准 IoT 模拟服务：`pnpm dev:data-source-server`（默认 `http://127.0.0.1:4310`，React playground 已通过 `/local-api` 代理）；详细 wire contract 见 `./data-protocol.md`。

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

这是预期行为：节点类型不在当前运行时物料集中。core 提供默认设备物料图标库；自定义类型仍需要宿主通过 `materials` 提供定义，或只使用基础 shape 渲染。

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
3. 选择无端口矩形，进入 `Edit Ports`，放置端口，补全角色和介质并确认；选择、修改名称、
   描述、X/Y 和方向后逐项 undo/redo。
4. 为第二个对象补端口并创建拓扑；拖动已连接端口验证合法 route 预览与提交，再制造无解预览
   并确认恢复 canonical 状态。
5. 显式删除 connection route 后删除端口；复制已连接子图，确认副本端口与内部拓扑独立。
6. 切换 `display + auto`，确认布局变成 `canvas-only` 且没有端口写入口。
7. 启动本地数据服务，确认测点读数刷新，管道按运行状态和温度流动。
8. 导入/导出 JSON，确认自定义/已删除端口 round trip，再导出 PNG。

## 12. 阶段边界与后续迁移

当前 React 推荐路径已经是 `@ek-aiot/2d-editor-react` full shell。`docs/examples/react-core/*` 保留给自定义 React 壳层或只使用 core 的高级场景。

HeadlessEditor 已提供与 Vue/React 壳层同源的命令、历史和 codec 能力。React 宿主仍应把
“bridge 纯函数”与“UI 壳层”分离，让自定义 UI 只投递 serializable intent，并以 canonical
document 作为持久化边界。

## 13. CRA/Webpack 5 验收清单

最小验收建议按以下顺序执行：

1. 页面可创建 stage，基础节点可渲染与交互。
2. callbacks 能回流并更新宿主 state（selection / visual patch / text / pipe）。
3. 容器 resize 后画布同步更新，无裁切。
4. `exportPng` 可导出；跨域失败时错误语义可识别并可排查。
5. connectors 为可选项：不接入 runtime 时，静态文档渲染不受影响。

## 方案 A 壳层与实例主题

`ReactEditorShell` 提供窄图标导航、可折叠资源和属性面板、真实画布与浮动视角工具。窄容器通过导航重新打开覆盖面板。现有 `mode / layout`、物料、messages、数据源和可选 Agent 语义保持不变。

```tsx
import "@ek-aiot/2d-editor-react/style.css";

<ReactEditorShell theme="system" accentColor="#3155ff" />;
<ReactEditorShell theme="dark" accentColor="#087e72" />;
```

`theme` 为 `light | dark | system`，默认 `system`，监听系统亮暗变化。导航内的选择只作用于当前实例；宿主修改 `theme` 后重新应用输入。`accentColor` 接受 CSS 颜色并只覆盖壳层强调色。`uiTheme` 继续专门覆盖 Stage 辅助 UI，未提供时由壳层亮暗主题提供默认值；主题不修改图纸或业务色。

主题和侧栏状态不进入文档或历史。样式必须从包的 `style.css` 引入，无需 Tailwind 或库源码扫描；样式作用域限制在编辑器内，提示也留在所属实例中继承主题。

浏览器验收入口 `/shell-acceptance.html` 消费包构建产物和 `dist/style.css`，支持 `?multiple`、`?mode=preview` 和 `?mode=display`。

## 有限宿主扩展（新版壳层 API）

`ReactEditorShell` 支持 `toolbarActions`、`renderPropertiesExtension` 和 `panels/onPanelsChange`。
不传扩展项即可使用完整默认壳层。公开类型为 `ReactEditorToolbarAction`、
`ReactEditorShellContext` 和 `ReactEditorShellPanels`，框架 UI 类型不会进入 core。

```tsx
import { useState } from "react";
import {
  ReactEditorShell,
  createEditorController,
  type ReactEditorShellPanels,
} from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";

export function BusinessEditor() {
  const [controller] = useState(() => createEditorController());
  const [panels, setPanels] = useState<ReactEditorShellPanels>({
    resources: true,
    properties: true,
  });
  return (
    <ReactEditorShell
      controller={controller}
      theme="dark"
      accentColor="#087e72"
      panels={panels}
      onPanelsChange={setPanels}
      toolbarActions={[
        {
          id: "publish",
          label: "发布",
          disabled: (context) => !context.selectedNodes.length,
          onInvoke: (context) => console.log("交给宿主业务流程", context.document),
        },
      ]}
      renderPropertiesExtension={(context) => (
        <button
          disabled={!context.editable || context.selectedNodes.length !== 1}
          onClick={() =>
            context.edit((actions) =>
              actions.setNodesName({
                targetIds: context.selectedNodeIds,
                name: "业务设备",
              }),
            )
          }
        >
          重命名 {context.selectedNodes[0]?.name ?? "所选对象"}
        </button>
      )}
    />
  );
}
```

回调上下文包含当前 `document`、`selectedNodeIds`、`selectedNodes`、`mode`、`editable`、实例
`messages/theme` 和 `edit` 编辑入口。无选择返回空数组，多选提供全部对象，内容追加在内置属性之后。
render 回调应保持纯渲染；需要 hooks 时返回宿主组件。通过 `context.edit((actions) => actions.someAction(...))` 在调用时检查当前 mode，再委托原有 controller.actions。非 edit 或壳层卸载后返回 undefined，不调用操作。此入口用于同步修改，异步业务完成后需重新调用 edit。既有 actions 保留校验、草稿协调和历史语义，避免直接修改投影。
工具栏动作默认仅在 `edit` 显示；查看类业务动作可通过 `modes: ["edit", "preview", "display"]`
开放其他模式。`disabled` 支持布尔值或上下文函数，禁用动作不调用 `onInvoke`。
标签为宿主提供的字符串或上下文函数，React 继续通过 `messages` 配置语言。
属性扩展在完整布局的预览/展示模式仍可显示，宿主按 `editable` 禁用编辑控件；即使宿主未禁用控件，`edit` 也会阻止预览/展示模式的修改。
扩展区继承实例主题和焦点样式，区内按键不会触发画布快捷键；自建 Portal 弹层需继承实例主题并管理焦点及可访问名称。

每个已传 `panels.resources/properties` 字段为受控可见状态，导航/折叠按钮用 `onPanelsChange`
请求下一份完整状态。未传字段保持内部状态与窄屏自动折叠；已传字段优先。
隐藏焦点所在面板会回焦至所属导航按钮，画布根据实际容器更新尺寸，保留文档与视角。
`layout="canvas-only"` 仍决定面板是否存在。面板显隐不能代替 mode 权限。

迁移：原有 `controller` 直接传给完整壳层，业务按钮移至 `toolbarActions`；原先通用侧栏
`children` 已移除，业务属性内容移至 `renderPropertiesExtension`。画布单独组合仍使用 `CanvasHost`
和 `EditorControllerProvider`。主题、messages、物料及 append/replace、绑定值与数据源/Agent 诊断配置保持原义。
可运行的构建产物示例为 React playground 的 `/shell-acceptance.html?extensions&multiple`，
两实例分别使用中文/英文扩展区、浅色/深色及不同强调色。

## 发布包验收与旧宿主重新接入

安装 `@ek-aiot/2d-editor-react` 及 peers `react/react-dom/konva`，入口引入
`@ek-aiot/2d-editor-react/style.css`。包只发布 `dist`，提供 ESM 根导出、类型声明和独立
CSS 子路径。无需安装 Vue/Pinia、shadcn registry 或 Tailwind；Radix 依赖由发布包处理。
编辑器容器需明确高度及 `min-width: 0`，每个实例保持稳定且独立的 controller。

重新接入步骤：

1. 删除旧的库源码扫描配置，始终引入包的 `style.css`。
2. 将已有 controller 传给 `ReactEditorShell`，用 `initialDocument/resetDocument` 接入原有 JSON；完整壳层默认提供方案 A。
3. 按上节示例把业务按钮移到 `toolbarActions`，把旧侧栏 `children` 改为 `renderPropertiesExtension`。通过 `panels/onPanelsChange` 控制显隐；不提供任意区域替换接口。
4. 使用 `theme`（默认 `system`）和 `accentColor` 配置实例；Stage 辅助 UI 保持 `uiTheme`，图纸业务色仍来自文档。
5. 保留 `messages`、`materials/materialMergeStrategy`、`bindingValues`、`dataRequestExecutor/dataCredentials/dataAuthRevision` 与可选 Agent 配置。语言通过 `locale` / `messages` 设置，主题、语言及面板状态不进入文档。
6. 用 `mode` 控制编辑/预览/运行展示权限，用 `layout="canvas-only"` 显式只显示画布；面板隐藏不能代替权限检查。

宿主自建 Portal 需继承实例主题并管理焦点。CSS 不含全局 reset，但不承诺抵御宿主
针对编辑器的高优先级选择器或 `!important` 覆盖。窄窗口支持折叠与覆盖面板，小屏优先
预览/展示；完整触屏创作、所有旧壳层 API、跨域图片无 CORS 的 PNG 导出不在承诺内。
Agent 的认证、传输与持久化仍由宿主负责。

`pnpm build && pnpm test:release` 会在仓库外安装本地候选 tarball，校验公开导出与类型，
再构建两端独立宿主。没有 workspace source alias 或 Tailwind 配置；候选内部包按本地依赖
闭包安装，不代表其版本已发布 npm。设置 `RELEASE_BROWSER_DIR` 为尚不存在的绝对目录
保留宿主，再运行
`python3 scripts/packaged-acceptance/run.py --consumers <目录> --chrome <Chromium 路径>`
验证静态生产构建。脚本需要 Python Playwright。
详见[双端验收记录](../.scratch/shell-ux/acceptance/14/README.md)。

## 设备与测点绑定

v5 移除了 `bindingCatalog` 属性与手填 ID 入口。升级时，把设备清单接到 `deviceList`，把运行状态、数据项、单位和枚举说明接到 `deviceRealtime`。配置好两个接口后，作者在「数据」中搜索设备、勾选测点。具体步骤见 [交互说明](./interactions.md#设备和测点)。

设备归属由 `dataSources.bindings[nodeId]` 唯一确定。换绑保留测点，解绑时一起清空。管道的 `flowBinding` 与 `flowSpeedBinding` 独立保存 `{ connectionId, deviceId, propertyId }`。宿主用 `collectRequiredBindingSources(doc)` 获取按连接去重的需求，换图或换绑后重新计算。旧的 `collectRequiredBindingKeys(doc)` 仍可用于无歧义的扁平键。

多连接宿主使用 `<ReactEditorShell mode="display" scopedBindingValues={readings} onBindingAmbiguities={handleIssues} />`。传入 `readonly ScopedBindingValue[]` 快照，冲突列表变化时回调接收 `readonly AmbiguousBindingKey[]`，冲突解除后接收空数组。示例与取值顺序见[数据协议](./data-protocol.md#52-字段发现与宿主推送)。

## 画布底图接入（PDF 平面图）

React 壳层与 Vue 壳层共享同一套画布底图契约、渲染引擎、缩放高清重渲染和导出 PNG 重渲染语义（ADR-0069、ADR-0072 至 ADR-0076）。
不需要 PDF 底图的宿主无需安装 `@ek-aiot/2d-editor-pdf`，不传 `underlayRenderer` 时不承担体积成本，画布设置中也不会显示底图入口。

### 1. 安装依赖与配置 worker

```bash
pnpm add @ek-aiot/2d-editor-pdf pdfjs-dist
```

使用 `createPdfUnderlayRenderer({ workerSrc })` 创建适配器时必须显式提供非空 `workerSrc`（字符串或 `URL`）。
Vite 工程通过 `?url` 引入；Webpack 5 / CRA 可使用 `new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url)`
或将与当前 `pdfjs-dist` 同版本的 `pdf.worker.min.mjs` 复制到静态目录并传入同源 URL。

### 2. 在 `ReactEditorShell` 中接入渲染器与宿主资源扩展

```tsx
import {
  ReactEditorShell,
  type ResolveUnderlaySrc,
  type UploadUnderlay,
} from "@ek-aiot/2d-editor-react";
import "@ek-aiot/2d-editor-react/style.css";
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";
import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

// 模块级单例，避免 React 重渲染时重复初始化并重新加载底图
const underlayRenderer = createPdfUnderlayRenderer({ workerSrc: pdfWorkerSrc });

const uploadUnderlay: UploadUnderlay = async (file) => {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/assets/underlays", { method: "POST", body: form });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  const { assetId } = (await res.json()) as { assetId: string };
  return { src: `asset://${assetId}` };
};

const resolveUnderlaySrc: ResolveUnderlaySrc = async (src) => {
  if (!src.startsWith("asset://")) return src;
  const assetId = encodeURIComponent(src.slice("asset://".length));
  const res = await fetch(`/api/assets/underlays/${assetId}`, { credentials: "include" });
  if (!res.ok) throw new Error(`Resolve underlay failed: ${res.status}`);
  return await res.arrayBuffer();
};

export function FloorplanEditorPage() {
  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <ReactEditorShell
        underlayRenderer={underlayRenderer}
        uploadUnderlay={uploadUnderlay}
        resolveUnderlaySrc={resolveUnderlaySrc}
      />
    </div>
  );
}
```

如果使用高级路径（直接调用 `createStage` / `CanvasHost`），把 `underlayRenderer` 和 `resolveUnderlaySrc`
直接传给 `createStage(container, { ..., underlayRenderer, resolveUnderlaySrc })` 或 `<CanvasHost>`；
自建导入表单还可复用 `@ek-aiot/2d-editor-core` 导出的 `createUnderlayImportSession`、`createSetCanvasUnderlayCommand`、
`createUpdateCanvasUnderlayCommand` 与 `createRemoveCanvasUnderlayCommand`。

### 3. dataURL 退回策略与代价

省略 `uploadUnderlay` 时，`ReactEditorShell` 会退回到将选中的 PDF 转为内嵌
`data:application/pdf;base64,...` 写入 `canvas.underlay.src`（未传 `resolveUnderlaySrc` 时也会直接消费 URL 或 dataURL）：

- base64 编码会让文件体积膨胀约 33%，导出 JSON、持久化请求体与内存撤销历史都会随之增大；
- 文件超过 `10 MB`（`UNDERLAY_DATA_URL_WARNING_BYTES`）时界面会给出非阻断提示但不阻止导入；
- Agent 摘要与画布设置查询只暴露底图尺寸、页码和可见性，不暴露 `src`。

生产环境承载真实 CAD 平面图（通常 5–50 MB）时，建议始终提供 `uploadUnderlay` 与 `resolveUnderlaySrc`。

### 4. 版本兼容

读入 v1–v6 后统一保存为 v6。v3 起保留底图，v4 起保留有效数据源和设备绑定。保存前先升级全部读取端并备份原图。旧手填关系和管道字符串需要重新绑定，详见 [迁移规则](./schema.md#schema-版本)。

更多细节见 [Vue 集成指南 · 画布底图接入](./integration.md#画布底图接入)、[数据结构与 Schema](./schema.md#画布底图canvasunderlay) 与 [FAQ](./faq.md)。
