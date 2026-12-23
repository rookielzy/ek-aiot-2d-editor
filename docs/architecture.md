# 技术架构说明

## TL;DR

- `@ek-aiot/2d-editor-core` 提供 stage、types、data-sources、runtime 和 utils 模块。核心与框架无关，不内置 `fetch`，不存储明文密钥。
- Store（Pinia，Vue）与 `EditorController`（React）：唯一权威状态；只存可序列化 JSON
- Canvas Engine（Konva）：只管渲染与交互临时态；通过 callback 回流 patch 到 store/controller
- `CanvasHost`：桥接层；监听文档快照与运行态遥测 → 推送到 stage；stage → 回调 patch 给 store/controller
- `mode / layout / hotkeys / bindingValues / dataRequestExecutor / dataCredentials / dataAuthRevision / dataMaxResponseBytes / storeId / theme / locale / messages / materials / materialMergeStrategy`：宿主运行态输入；不进 `EditorDocument`
- `dataSources`（`connections` + `bindings`）：文档级数据源连接与节点设备绑定定义；进 `EditorDocument`（Schema v6），但明文密钥、测试参数覆盖值、实时遥测与 `bindingValues` 不进文档

## core 与 editor 分层

`@ek-aiot/2d-editor-core` 是统一能力源，`@ek-aiot/2d-editor` 负责 Vue/Pinia 壳层与对外 UI 组装。

```mermaid
flowchart LR
  HostVue["Vue Host"]
  HostReact["React Host"]
  Editor["`@ek-aiot/2d-editor`\n(UI + store)"]
  Core["`@ek-aiot/2d-editor-core`\n(stage + types + runtime + utils)"]

  HostVue --> Editor
  Editor --> Core
  HostReact --> Core
```

当前 editor 包内的 `createStage/runtime/types/utils` 已迁移为薄封装 re-export，能力实现来源收敛到 core；因此 React 与 Vue 共享同一套底层行为语义。

## 分层与职责

- Core（框架无关）：`packages/editor-core/src/**`
  - commands / headless：`packages/editor-core/src/commands/**`、`packages/editor-core/src/headless/**`
  - data-sources：`packages/editor-core/src/data-sources/**`（`CoreDataService`、校验、查询构造、设备响应校验、2D 运行态桥接）
  - stage：`packages/editor-core/src/createStage.ts` + `packages/editor-core/src/stage/**`
  - 运行时绑定键收集位于 `packages/editor-core/src/runtime/**`
  - types / utils：`packages/editor-core/src/types/**`、`packages/editor-core/src/utils/**`
- UI（Vue）：`packages/editor/src/app/**`
  - 布局装配：`packages/editor/src/app/EditorShell.vue`
  - 面板组件：`packages/editor/src/app/components/**`
  - 草稿/快捷键：`packages/editor/src/app/composables/**`
- Store（Pinia）：`packages/editor/src/stores/**`
  - 主 store：`packages/editor/src/stores/editor.store.ts`
  - 领域模块：`packages/editor/src/stores/editor/**`
- Canvas Engine（Konva）：`packages/editor/src/canvas/**`
  - 桥接：`packages/editor/src/canvas/CanvasHost.vue`
  - stage 装配：`packages/editor/src/canvas/createStage.ts`
  - 子模块：`packages/editor/src/canvas/stage/**`
- Codec（导入 JSON 强校验）：`packages/editor/src/utils/editorDocumentCodec.ts`
- Materials（物料定义与 DnD 协议）：`packages/editor/src/materials/**`

## 数据流（单向数据 + patch 回流）

```mermaid
flowchart LR
  Shell["EditorShell"]
  Runtime["宿主 bindingValues"]
  RuntimeUi["宿主 theme / locale / messages / materials / materialMergeStrategy"]
  UiRuntime["UI runtime context"]
  UI["Vue UI 组件与表单"] -->|actions| Store["Pinia: scoped editor store"]
  Store -->|watch: canvas, nodes, selection| Host["CanvasHost"]
  Host -->|setCanvasConfig, setNodes, setSelection| Stage["Konva StageHandle"]
  Runtime --> Shell
  RuntimeUi --> Shell
  Shell -->|storeId -> createEditorStore| Store
  Shell -->|resolved theme / themeTokens / locale / messages / cssVars| UiRuntime
  UiRuntime --> UI
  UiRuntime --> Host
  Shell -->|resolved materials -> store.materials| Store
  Shell --> Host
  Host -->|setBindingValues| Stage
  Stage -->|callbacks: selection, nodesVisual, textPatch| Host
  Host -->|edit mode only| Store
  UI -->|import, export JSON| Store
  UI -->|data sources panel & modals| Store
  UI -->|export PNG| Stage
```

要点：

- Store / Controller：唯一“权威状态”（JSON）；Vue 可按 `storeId` 解析为 scoped instance
- Stage：Konva 实例 + 手势状态 + 文本编辑 overlay（不可序列化）
- `bindingValues`：宿主 runtime-only 输入；不进 store，不进 `EditorDocument`
- `dataSources`：文档级连接与节点设备绑定状态（Schema v6）；参与导入导出、历史快照、删除级联与剪贴板连接去重
- 宿主执行器与凭证密钥：由宿主通过 `dataRequestExecutor` / `dataCredentials` / `dataAuthRevision` 注入，绝不进入 store、history 或导出 JSON
- `storeId`：宿主 runtime-only 输入；仅决定当前 `EditorShell` 绑定哪一个 editor store instance
- `theme / locale / messages`：宿主 runtime-only 输入；由 `EditorShell` 解析后通过 UI runtime context 下发
- `materials / materialMergeStrategy`：宿主 runtime-only 输入；解析结果同步到 `store.materials` 工作副本
- 回流只用 patch（例如 `{id, {x,y,width,height,...}}`），不回传 Konva 实例
- readonly 的 root-cause 修复点不在 store，而在 `CanvasHost/createStage` 与壳层 `context.edit` 的回流总闸

## 数据源架构（Schema v6，Vue / React 双壳层一致）

Vue 与 React 壳层在编辑态均通过左侧图标栏与顶部工具栏的“数据源”入口切换左侧 `DataSourcesPanel`，并以壳层根内原生 `<dialog>` 承载连接配置（`DataConnectionForm`）与标准接口测试器（`DataQueryTester`）：

- **Store / Controller / Core Commands**：通过 `dataSourceCommands.ts` 维护 `EditorDocument.dataSources = { connections, bindings }`，支持创建/更新/复制/删除连接（引用保护 `data-connection-in-use`）、保存 `deviceList`/`deviceRealtime` 端点、节点绑定与原子解绑（同步清空测点）、节点删除级联清理及剪贴板连接结构去重。
- **Core Data Service (`createCoreDataService`)**：框架无关、零 `fetch` 的查询执行与 `deviceRealtime` 调度引擎；仅接收宿主注入的 `DataRequestExecutor`、`DataCredentialDescriptor[]`、`authRevision` 与 `maxResponseBytes`。
- **编辑态** 通过 `DeviceSelect` 搜索设备，按需读取实时接口提供复选框和样例值。管道用两个独立的 `DataFieldPicker`。设备名、样例值、缺失字段和当前测点选择均为瞬态信息。
- **画布** 在 `edit` 的选择工具下命中测点文本，将屏幕拖动换算为组件本地坐标。松手提交一次可撤销的位置变更，取消则回滚预览。角标与虚线框位于辅助层，导出 PNG 时隐藏。
- **连接生命周期** 同时统计节点和管道引用。删除仍在使用的连接会被拒绝，粘贴时按连接配置去重并改写节点、流向和速度的连接 ID。
- **实时输入** 双壳层在展示模式或预览显式选择只读实时来源时订阅已绑定连接（及管道流向、速度引用的连接）的 `deviceRealtime`，由 `projectDataSourceRuntimeValues` 投影为 `(bindingValues, nodeBindingValues, nodeEnumLabels, pipeBindingValues)` 下发给 `StageHandle.setBindingValues()`，与宿主 `bindingValues` 叠加并隔离多连接同名 `deviceId`。退出实时输入时退订并恢复宿主 `bindingValues`。
- **宿主只读遥测入口**：双壳层均通过壳层扩展上下文及实例 ref/expose 暴露只读 `dataService`（`getDeviceRealtime`、`getNodeDeviceRealtime`、`subscribeNodeDeviceRealtime`、`listNodeDeviceBindings`、`findBoundNodeIdsByDevice`）。

## 模式层（`mode / layout / hotkeys / bindingValues / dataRequestExecutor / dataCredentials / dataAuthRevision / dataMaxResponseBytes / storeId / theme / locale / messages / materials / materialMergeStrategy`）

### `EditorShell`

`packages/editor/src/app/EditorShell.vue` 是宿主入口：

- `mode="edit|preview|display"`
- `layout="full|canvas-only"`
- `hotkeys`
- `bindingValues`
- `storeId`
- `theme="light|dark|system"`
- `locale="zh-CN|en-US"`
- `messages`
- `materials`
- `materialMergeStrategy="append|replace"`

职责：

- 解析默认布局：`display` 未显式传 `layout` 时默认 `canvas-only`
- 解析当前实例 store：`createEditorStore(storeId)`；并通过内部 context 下发到子树
- 将 readonly 语义向 `Toolbar / MaterialPanel / RightSidebar / CanvasHost` 传递
- 将 `bindingValues` 作为 runtime-only 输入透传到 `CanvasHost`
- 将 `theme / locale / messages` 解析后通过 UI runtime context 下发
- `theme="system"` 时，在浏览器环境下监听 `prefers-color-scheme`，动态解析为 `light | dark`
- 将 `materials + materialMergeStrategy` 解析后同步到 `store.materials` 工作副本
- 保持默认 `<EditorShell />` 行为与旧版本一致（`edit + full + hotkeys=true`）

### 为什么不进 store

原因：

- 这是宿主运行态输入，不是文档内容
- 不能污染导出 JSON
- 同一份 `EditorDocument` 可以在不同宿主场景下以不同 mode 打开

例外口径：

- `materials` 的输入仍是 runtime-only
- 但解析结果会同步到 `store.materials` 作为运行期工作副本
- 这样可以最小改动延续现有 `MaterialPanel / CanvasHost / NodePropertiesPanel / addNodeFromMaterial` 查找链路

### UI runtime context

`EditorShell` 在 V5.0 / 1.1.1 新增一层 UI runtime context：

- 内容：
  - `themeMode`
  - `resolvedTheme`
  - `locale`
  - `messages`
  - `themeTokens`
  - `cssVars`
- 用途：
  - 为 app chrome、CanvasHost 与 stage helper UI 提供统一 theme / i18n 入口
  - 避免把 `theme / locale / messages` 下沉进 store
- 当前落点：
  - `EditorToolbar`、`MaterialPanel`、`RightSidebar` 及其 panel / form / rule editor 已消费 runtime theme / messages
  - `CanvasHost` 与 stage helper UI 会消费 `themeTokens.canvas`、默认文本 fallback、warning / export 文案
  - `EditorShell` 会用 resolved messages 派生 builtin material labels
  - 也就是说，theme / locale / messages 已覆盖 editor chrome、panel 表单、默认命名、内置物料名，以及 stage helper 文案

### scoped store 解析

- 默认：`<EditorShell />` -> 绑定默认 store id `editor`
- 多实例：`<EditorShell store-id="editor-a" />`、`<EditorShell store-id="editor-b" />`
- `EditorShell` 根部负责：
  - 解析 `createEditorStore(storeId)()`
  - `provide` 当前实例 store
  - 子组件统一通过 `useEditorScopedStore()` 读取当前实例 store

收益：

- 同一 Vue app + 同一 Pinia 下，多个 `EditorShell` 可隔离 `nodes / selection / history / clipboard / canvas / snapping`
- 默认 `useEditorStore()` 旧路径继续保留
- 同一 `storeId` 下，`store.materials` 也会共享；这是为兼容 `MaterialPanel / CanvasHost / NodePropertiesPanel / addNodeFromMaterial` 查找链路而保留的运行期工作副本设计，若需切换整套 runtime materials，建议 remount
- 若同一应用里需要不同 locale 的 builtin material labels，建议分离 `storeId` 或直接 remount

## Canvas Engine（Konva）内部结构

### Stage / Layer / Group

```mermaid
flowchart TB
  Stage[Konva.Stage]
  Stage --> GridLayer[gridLayer]
  Stage --> WorldLayer[worldLayer]
  Stage --> UiLayer[uiLayer]

  GridLayer --> Background[background rect]
  GridLayer --> Grid[grid shape]

  WorldLayer --> WorldGroup[worldGroup]
  WorldGroup --> Bounds[worldBoundsRect]
  WorldGroup --> Nodes[nodesGroup]

  UiLayer --> SelectRect[selectionRect]
  UiLayer --> Transformer[transformer]
```

落点：

- stage 装配：`packages/editor/src/canvas/createStage.ts`
- 网格：`packages/editor/src/canvas/stage/grid.ts`

### Node 渲染：`Konva.Group` + 相对测点随动

- 每个节点一个 `Konva.Group`
  - group 的 `x/y/rotation/opacity/visible` 来自 `node.visual`
  - 主图元（rect/circle/polygon/text/image/svg）作为 group 子节点
  - 每个 `dataBindings` 生成一个 `Konva.Text`，用 `relativeVisual.x/y` 放在 group 内部坐标系
- `display` 下，绑定文本按节点作用域中的数据项 局部刷新，不重建整棵节点树
- 关键收益：主节点移动/变换时，测点文本天然随动（相对坐标挂载）

落点：

- 渲染器：`packages/editor/src/canvas/stage/nodeRenderer.ts`
- Schema：`packages/editor/src/types/schema.ts`

## 只读总闸：`CanvasHost`

`packages/editor/src/canvas/CanvasHost.vue` 在只读模式承担两个动作：

1. **显式写入口断开**
   - 禁 `drop`
   - 禁 stage callback 回写 store

2. **Stage 视觉收口**
   - `preview`：允许展示 store 当前 selection，但不允许新的 selection 回流
   - `display`：向 stage 强制传空 selection，隐藏 selection UI
   - `bindingValues`：直接下发给 stage，局部刷新绑定文本，不写 store

这层是 `preview/display` “不写 store”的主守卫。

## 交互机制（按能力）

### 选择 / 多选 / 框选

- `edit`：单击 / Shift 单击 / 框选 / Shift 框选
- `preview`：不接收新的 selection 回流
- `display`：不显示 selection UI

落点：`packages/editor/src/canvas/createStage.ts`

### 拖拽移动（patch 回流）

- drag 达到阈值后开始移动（按当前缩放换算 world delta）
- 若启用吸附：
  - 基于 drag session 起点做累计位移计算（不是上一帧增量叠加）
  - 通过 `packages/editor/src/canvas/stage/snapping.ts` 计算网格 / 对象吸附修正量与命中 guide
  - 对象边界取 primary shape 的视觉 bbox；不含业务测点文本
- mouseup 收集 `x/y` patch，调用 `onNodesVisualPatch`
- `preview/display`：不进入拖拽落盘链路

落点：`packages/editor/src/canvas/createStage.ts`

补充：

- `createStage.ts` 在 `uiLayer` 上渲染临时 guides；拖拽结束隐藏
- snapping config 为 runtime-only state；不进入 `EditorDocument`
- 导出 PNG 时会临时隐藏 guides，避免导出交互辅助 UI

### Transformer：缩放/旋转（回写 width/height，清 scale）

- 单选 attach transformer；多选 detach
- `transformend`：
  - 计算新的 width/height
  - 将 group 的 `scaleX/scaleY` 清回 1（避免叠加缩放）
  - 回流 patch 到 store
- `preview/display`：不 attach transformer

落点：`packages/editor/src/canvas/stage/transformerController.ts`

### Zoom / Pan（worldGroup）

- wheel 缩放：以鼠标点为中心；scale clamp
- Pan：Space + 左键拖拽，或右键拖拽
- `clampWorldPosition`：防止 world 完全移出视口
- grid 视觉层按 world transform 重算可见网格线；保证可见网格与网格吸附语义一致
- 三种 mode 都保留这条链路

落点：

- 手势：`packages/editor/src/canvas/createStage.ts`
- 数学/夹取：`packages/editor/src/canvas/stage/math.ts`
- snapping 计算：`packages/editor/src/canvas/stage/snapping.ts`

### 文本编辑（overlay textarea）

- `edit`：双击文本节点创建 `textarea`（fixed 定位覆盖在文本上）
- 单行：Enter 提交；多行：Ctrl/⌘+Enter 提交；ESC 回滚；blur 提交
- `preview/display`：不进入文本编辑；mode 切换时强制 finish 且不提交
- 绑定文本不是 overlay 编辑对象；它在 `display` 下由 runtime values 驱动

落点：`packages/editor/src/canvas/stage/textEditOverlay.ts`

### PNG 导出（导出 worldSize，状态恢复）

- 导出目标：worldSize（不是当前 viewport）
- 导出前：
  - 工具栏显式传入来源。设计图和模拟帧在独立 Stage 上渲染，模拟帧按保存的输入调用 `seekSimulation`。仅旧版省略来源的调用保留结束文本编辑的行为。
  - 隐藏辅助 UI（selectionRect/transformer/selection outlines/bounds）
  - stage size 临时切换为 worldSize；worldGroup 临时归零/归一
- 导出后：try/finally 恢复现场；必要时回灌 pending text patch
- 跨域：若包含跨域图片，可能触发 tainted canvas（提示配置 CORS）

落点见 `packages/editor-core/src/createStage.ts` 和 `packages/editor-core/src/stage/exportPng.ts`。

## Store（Pinia）关键机制

### 只存 JSON（硬约束）

- 不保存 Konva 实例
- 导入/导出只针对 `EditorDocument`（不含 selection/history/clipboard）

落点：

- store：`packages/editor/src/stores/editor.store.ts`
- Schema：`packages/editor/src/types/schema.ts`

### Undo/Redo（快照）

- `history.past` / `history.future` 存 `EditorDocument` 快照
- checkpoint 支持 merge window（减少高频输入产生的历史噪音）

落点：`packages/editor/src/stores/editor.store.ts`

## 已知取舍（写清现状，避免踩坑）

- `CanvasHost` 对 `nodes` 使用 deep watch；每次变更仍调用 `stage.setNodes(next)`
- `stage.setNodes()` 当前默认策略是“按 node id 增量 reconcile”
  - 覆盖：`create / destroy / update / reorder`
  - 目标：减少 Konva 节点重建；避免无关节点更新打断文本 overlay
  - 兜底：必要时仍允许退回内部 full rebuild
- `bindingValues` 不走 `setNodes()`；走 `StageHandle.setBindingValues()` 局部刷新绑定文本
- 文本 overlay 只在必要场景 finish：`mode` 切换、导出 PNG、当前编辑节点被删除 / 不可复用 / 不再可见
- `preview` 不支持本地独立 selection；只展示 store 现有 selection
- `display` 默认 `canvas-only`；若宿主显式传 `layout="full"`，右侧面板仍是只读展示

落点：

- `packages/editor/src/canvas/CanvasHost.vue`
- `packages/editor/src/canvas/createStage.ts`
