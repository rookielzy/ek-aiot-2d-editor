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

## D6：Schema 版本策略：保持 `schemaVersion=1`（已被 D7 取代）

- 结论：`EditorSchemaVersion` 保持为 `1`；不做 v1→v2 migration
- 动机：
  - 当前能力通过可选字段扩展即可承载（pipe + runtime 规则）
  - 避免引入版本迁移链路与外部联动成本
- 代价：
  - 外部不能用版本号判断字段集变化；需按字段 presence 适配
- 未来：
  - 若要升 `schemaVersion=2`，需同步 codec/migration/docs（另起里程碑）

## D7：Schema v2 持久化端口、语义管道和绑定状态

- 结论：`EditorSchemaVersion = 2`；新编辑器确定性迁移 v1，未知的更高版本明确失败
- 动机：
  - v1 无法安全表达持久化端口、语义管道端点和 pending binding
  - 旧编辑器必须通过版本号拒绝未知语义，不能重新保存后静默丢失拓扑
- 兼容：
  - v1 纯几何管道保持自由管道，不猜测端点
  - v1 既有数据绑定迁移为显式 `legacy` 状态
- ADR：`docs/adr/0004-upgrade-editor-document-to-schema-v2.md`
