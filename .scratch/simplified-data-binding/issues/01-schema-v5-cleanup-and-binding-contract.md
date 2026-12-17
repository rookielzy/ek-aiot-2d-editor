# 01: Schema v5 升级、视觉规则与旧轨绑定清理、管道结构化绑定契约

**What to build:** 将文档 canonical Schema 升级到 `v5`，从核心引擎、命令、运行态投影、Stage 渲染及 Agent 协议中全量移除视觉规则（颜色映射/弱化/告警闪烁）、旧版宿主目录（`bindingCatalog` / `ObservedBindingIndex`）、`node.businessData.deviceInfo` 与旧管道字符串键，落地管道结构化数据绑定、原子解绑清空测点及 v1–v4 → v5 自动迁移，并同步清理两端壳层中已删除的旧面板与旧 props，使全仓保持编译与测试全绿。

**Blocked by:** None (can start immediately)

Status: ready-for-agent

## Acceptance Criteria

- [ ] **Schema v5 类型定义（`packages/editor-core/src/types/schema.ts`）**：
  - `EditorSchemaVersion` 升级为 `5`。
  - 删除 `RuntimeVisualRuleTarget`、`RuntimeVisualRuleMode`、`RuntimeVisualRule`、`NodeRuntimeStyle` 与 `NodeInstance.runtimeStyle`。
  - 删除 `NodeInstance.businessData.deviceInfo`，`businessData` 收敛为 `{ dataBindings: DataBindingItem[] }`。
  - `DataBindingItem.format` 新增可选 `showLabel?: boolean`（默认 `true`），并在 `documentOperations.ts` 与 `documentValidation.ts` 中规范化与校验。
  - 新增 `PipeDataFieldBinding = { connectionId: DataConnectionId; deviceId: string; propertyId: string }`，将 `PipeGeometryData.flowBindingKey` / `flowSpeedBindingKey` 替换为 `flowBinding?: PipeDataFieldBinding` / `flowSpeedBinding?: PipeDataFieldBinding`。
- [ ] **v1–v4 → v5 自动迁移与 v5 严格校验（`documentValidation.ts`、`documentOperations.ts`、`editorDocumentCodec.ts`）**：
  - 接受 `schemaVersion` 为 `1 | 2 | 3 | 4 | 5`，产出 canonical `schemaVersion: 5` 文档；未知或更高版本报错 `unsupported-schema`。
  - 无损保留 v4 文档中合法的 `dataSources.connections`、`dataSources.bindings` 以及已绑定节点的全部 `dataBindings`。
  - 静默剥离历史 `runtimeStyle`、`deviceInfo`、缺少 `dataSources.bindings[nodeId]` 归属的孤立 `dataBindings` 以及管道上的旧 `flowBindingKey` / `flowSpeedBindingKey`，导入成功不报错。
  - 严格校验管道 `flowBinding` / `flowSpeedBinding` 引用的 `connectionId` 存在、`deviceId` 与 `propertyId` 非空且不含非法控制字符或冒号。
- [ ] **旧目录与规则模块全量删除**：
  - 删除 `packages/editor-core/src/catalog/`（`bindingCatalog.ts`、`bindingValidation.ts`、`deviceCatalogSession.ts`、`observedBindingCandidates.ts`）以及 `editor-core` / `editor` / `editor-react` 的相关公开导出。
  - 删除 `packages/editor-core/src/commands/runtimeStyleCommands.ts`、`packages/editor-core/src/stage/createStage/runtimeVisualRules.ts`，清理 `nodeCommands.ts` 中 `createSetNodeDeviceInfoCommand` 与 `HeadlessEditor` / Vue Store / React Controller 上对应的方法。
  - 从 `packages/editor-core/src/stage/nodeRenderer.ts`、`nodeRenderUpdate.ts`、`runtimeDisplay.ts` 中彻底移除 `statusFillRect`、`statusStrokeRect` 与 `blinkInterval` 定时循环。
- [ ] **核心命令、引用保护、剪贴板与运行态桥接**：
  - `createClearNodeDeviceBindingCommand` 在单条可撤销命令内同时删除 `dataSources.bindings[nodeId]` 并清空目标节点的 `businessData.dataBindings`（撤销一次全部还原）。
  - `createAddNodeDataBindingCommand` 支持可选 `relativeVisual`、`showLabel` 与默认不重叠落点计算辅助函数 `computeNextDataBindingPosition`。
  - `createUpdatePipeStyleCommand` 支持原子设置/清除 `flowBinding` 与 `flowSpeedBinding`，并校验目标连接存在且配齐标准接口。
  - `data-sources/references.ts`、`workspace.ts` 与 `createDeleteDataConnectionCommand` 同时统计并保护节点绑定（`bindingCount`）与管道流向/速度绑定（`pipeBindingCount`），清理无用的 `dataDisplayCount: 0` 占位。
  - `data-sources/clipboard.ts` 与 `clipboardCommands.ts` 支持复制/粘贴管道时携带、去重与重映射 `flowBinding` / `flowSpeedBinding` 指向的数据源连接，移除 `runtimeStyle` 与 `deviceInfo` 处理逻辑。
  - `data-sources/runtime-bridge.ts`：
    - 移除对 `catalog/bindingCatalog.ts` 的依赖，`DiscoveredDeviceRealtimeProperty` 新增字段 `value: string | number | boolean | null` 以便 UI 与画布展示样例值；
    - `collectBoundDataConnectionIds` 同时覆盖节点绑定与管道 `flowBinding` / `flowSpeedBinding`；
    - `projectDataSourceRuntimeValues` 输出管道作用域运行态值（隔离多连接同名 `deviceId` 冲突，同时保留宿主 `hostBindingValues` 叠加）；`runtimeDisplay.ts` 使用管道作用域值驱动流向与速度动画。
  - `runtime/requiredBindingKeys.ts` 仅从 `dataSources.bindings` + `dataBindings` 以及管道 `flowBinding` / `flowSpeedBinding` 收集必需绑定键。
- [ ] **Agent 协议清理**：
  - 从 `packages/agent-protocol/src/schemas.ts`、`packages/editor-agent/src/tool-port.ts` 与 `packages/editor-agent/src/editor-tool-executor.ts` 移除 `runtimeStyle` 枚举值、类型与投影。
- [ ] **双壳层与 Playground 编译桥接（确保本票全仓绿灯）**：
  - 删除 Vue / React 中已废弃的视觉规则面板与旧目录选择器文件（`NodeColorRulesPanel.vue`、`NodeWeakeningRulesPanel.vue`、`NodeBlinkRulesPanel.vue`、`NodeRuntimeRulesPanel.tsx`、`useRuntimeRuleDrafts.ts`、`useDeviceDraft.ts`、`CatalogPicker.*`、`DeviceCatalogPicker.*`、`PropertyCatalogPicker.*`）。
  - 从 `EditorShell.vue`、`ReactEditorShell.tsx`、`editorUiRuntimeContext.ts`、`apps/playground`、`apps/react-playground` 移除 `bindingCatalog` prop 与旧 `ObservedBindingIndex` 接线（删除 `apps/shared/bindingCatalogDemo.ts`）。
  - 在本票保持现有 `DeviceBindingForm`、`DataBindingsPanel`、`PipeStylePanel` 按 v5 类型最小可编译且可用（完整新交互由 03 / 04 / 05 票交付）。
- [ ] **测试覆盖**：新增并更新核心单测覆盖 v1–v4 → v5 迁移、原子解绑撤销、管道结构化绑定与多连接隔离投影、连接删除保护、剪贴板重映射与 Agent 协议校验。

## Scope & Key Files

- `packages/editor-core/src/types/schema.ts`、`types/runtime.ts`
- `packages/editor-core/src/commands/{documentValidation,documentOperations,dataSourceCommands,bindingCommands,nodeCommands,pipeCommands,clipboardCommands}.ts`
- `packages/editor-core/src/data-sources/{types,bindings,references,workspace,clipboard,runtime-bridge,commands}.ts`
- `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- `packages/editor-core/src/stage/{bindingText,nodeRenderer,types}.ts`、`stage/createStage/{nodeRenderUpdate,runtimeDisplay}.ts`
- `packages/editor-core/src/headless/`、`packages/editor-core/src/index.ts`
- `packages/agent-protocol/src/schemas.ts`、`packages/editor-agent/src/{tool-port,editor-tool-executor}.ts`
- `packages/editor/`、`packages/editor-react/`、`apps/playground/`、`apps/react-playground/`（删除旧规则/目录文件并完成 v5 编译对齐）

## 共同约束

依据 [spec.md](../spec.md) 及 ADR-0069 / ADR-0077 推进，严守零 `any`、零内置 `fetch`、零明文密钥与文档纯 JSON 边界。修改 `editor-core` 后必须串行运行受影响包单测、全仓 `pnpm typecheck`、`pnpm lint` 与 `pnpm format:check`，不将验证推迟至后续票据。

## Comments

2026-12-17：根据用户确认的共识设计创建本票，标记为 `ready-for-agent`。
