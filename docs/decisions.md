# 设计决策记录（Decision Log）

> 目的：记录“当前为什么这样做”，避免后续迭代遗忘背景。

## D1：Store 只存 JSON；Konva 实例不入 Store

- 结论：Pinia store 只保存可序列化状态；Konva 实例只存在于 canvas engine
- 动机：
  - 导入/导出 JSON 闭环（可持久化、可版本化）
  - 避免不可序列化对象污染状态（Konva 节点、DOM 引用）
- 落点：
  - store：`packages/editor/src/stores/editor.store.ts`
  - Schema：`packages/editor/src/types/schema.ts`

## D2：Canvas Engine 通过 patch callback 回流状态

- 结论：Stage 不直接改 store；通过 `onNodesVisualPatch/onSelectionChange/onNodeTextPatch` 回流
- 动机：
  - 保持单向数据流：store 为唯一真相
  - 降低 UI 与 Konva 细节耦合
- 落点：
  - 桥接：`packages/editor/src/canvas/CanvasHost.vue`
  - stage：`packages/editor/src/canvas/createStage.ts`

## D3：节点更新策略：`setNodes()` 默认增量 reconcile，必要时全量兜底

- 结论：每次 nodes 变化，stage 默认按 `node.id` 做 `create / destroy / update / reorder`
- 动机：
  - 保持 `CanvasHost -> setNodes(next)` 外部契约不变
  - 减少 Konva 节点对象 churn
  - 避免无关节点更新打断文本 overlay
- 取舍：
  - `createStage.ts` 内部复杂度上升
  - 仍保留 internal full rebuild 兜底路径，处理不可安全复用的节点结构变化
- 仍会 finish overlay 的场景：
  - `mode` 切换
  - 导出 PNG
  - 当前编辑节点被删除 / 不可复用 / 不再可见
- 落点：
  - `packages/editor/src/canvas/CanvasHost.vue`
  - `packages/editor/src/canvas/createStage.ts`
  - `packages/editor/src/canvas/stage/textEditOverlay.ts`

## D4：包形态：ESM only + peerDependencies

- 结论：`@ek-aiot/2d-editor` 以 ESM 发布；`vue/pinia/konva` 由使用方提供
- 动机：
  - 避免重复打包与版本冲突
  - 让上层工程控制依赖版本
- 落点：`packages/editor/package.json`、`packages/editor/vite.config.ts`

## D5：样式策略：依赖 Tailwind（由使用方生成 CSS）

- 结论：编辑器组件内部使用 Tailwind class；默认不自动注入 CSS；同时提供预构建 CSS（`@ek-aiot/2d-editor/style.css`）供未使用 Tailwind 的项目直接引入
- 动机：
  - UI 开发效率与一致性
- 代价：
  - 若使用方不引入预构建 CSS，且也未配置 Tailwind 扫描，则会出现“无样式”
- 落点：
  - 编辑器组件：`packages/editor/src/app/**`
  - playground 示例：`apps/playground/src/styles/tailwind.css`

## D6：Schema 版本策略（已演进至 v6）

- 演进历程：
  - v1 → v2：端口快照、独立拓扑连接与一对一连接路径需要可判别的文档边界（ADR-0058、ADR-0059）。
  - v2 → v3：引入画布底图 `canvas.underlay`；为了防止旧版编辑器静默丢弃未知字段导致数据丢失，将 canonical 版本升至 v3（ADR-0072、ADR-0075）。
  - v3 → v4：以 `EditorDocument.dataSources = { connections, bindings }` 取代旧版 `runtimeDatasets`，并引入宿主请求执行器与标准 IoT 设备接口契约（ADR-0077）。
  - v4 → v5：组件的唯一设备归属在 `dataSources.bindings`，管道方向和速度各自引用完整数据项。移除独立目录、手填入口和运行态视觉规则。
  - v5 → v6：保留画布、拓扑、测点与管道配置。遇到无法无损重开的预留动效字段时拒绝导入。
- 读入 v1–v6 后只导出 v6。迁移保留有效 v4 绑定与测点，舍弃无法判断归属的历史引用。见 [Schema](./schema.md) 和 [ADR-0078](./adr/0078-schema-v5-unified-data-binding-and-visual-rules-removal.md)。

## D7：数据源采用宿主注入执行器与标准 IoT 设备接口（v4 起）

- 结论：`@ek-aiot/2d-editor-core` 不内置 `fetch` 也不持有明文密钥；宿主通过 `dataRequestExecutor`、`dataCredentials`、`dataAuthRevision`、`dataMaxResponseBytes` 提供网络执行与凭证元数据，文档只持久化连接配置、标准 `deviceList`/`deviceRealtime` 接口定义、节点设备绑定与管道数据绑定。
- 动机：
  - 保证明文 token / API Key 永远不进入 `EditorDocument`、撤销历史、剪贴板或核心包
  - 统一 Vue 与 React 壳层的数据源管理、设备选择、属性发现和 `display` 实时渲染体验（ADR-0069）
  - 保留宿主 `bindingValues`，按节点与管道隔离实时值，避免多连接同 `deviceId` 冲突
- 落点：
  - 核心引擎：`packages/editor-core/src/data-sources/`、`packages/editor-core/src/commands/dataSourceCommands.ts`
  - 双壳层接入：`packages/editor/src/app/EditorShell.vue`、`packages/editor-react/src/ReactEditorShell.tsx`
  - 契约与决策：`docs/data-protocol.md`、`docs/adr/0077-data-sources-v4-host-executor-and-iot-contract.md`
