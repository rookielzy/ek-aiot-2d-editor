# 05: Vue/React 管道流向与速度数据源化改造、枚举点选与展示态多源隔离

**What to build:** 在 Vue 与 React 双壳层中将管道（`pipe_path`）的流向控制和速度映射升级为与组件一致的「数据」Tab 傻瓜式交互：流向和速度各自独立选择「数据源 → 设备 → 数据项」（单源自动选中），枚举/布尔字段提供中文标签点选正向/反向条件，展示态仅按需订阅实际被引用的连接并严格隔离多源同名 `deviceId`，数据源面板准确展示管道引用数量与删除保护。

**Blocked by:** 01, 03

Status: ready-for-agent

## Acceptance Criteria

- [ ] **管道「数据 / 样式」双 Tab 拆分（Vue & React）**：
  - 选中 `pipe_path` 节点时，右侧同样展示「数据」与「样式」两个顶层 Tab：
    - **「样式」Tab**：颜色、线宽、虚线、圆角、起点/终点箭头、升级拓扑连接（`VisualConnectionPromotionPanel`）；
    - **「数据」Tab**：流向动画总开关（`flowEnabled`）+ 方向控制卡片 + 速度映射卡片。
- [ ] **可复用级联字段选择器（Vue `DataFieldPicker.vue` & React `DataFieldPicker.tsx`）**：
  - 统一用于管道方向控制（`flowBinding`）与速度映射（`flowSpeedBinding`）：
    - 无就绪数据源时展示「去配置数据源」快捷按钮；
    - 仅 1 个就绪数据源时自动选中，跳过选源一步直接选设备 → 选数据项；
    - 多个就绪数据源时依次选数据源 → 虚拟化搜索设备（`DeviceSelect`）→ 数据项下拉（显示中文 `desc`、当前样例值、单位与类型；速度映射模式下优先高亮/标注数值型字段）；
    - 已选定时清晰展示「数据源 / 设备名 / 数据项名」，支持「更换」与「清除」；
    - 引用连接缺失或字段在最新实时接口中缺失时保留原配置并给出温和提示。
- [ ] **正向 / 反向条件傻瓜式配置（枚举/布尔点选）**：
  - 选定方向控制数据项后，根据实时接口返回的字段元数据自适应呈现条件配置：
    - 字段含 `runningStatusEnum` 或 `valueEnum`：以可点击的中文标签芯片分别选择「正向触发值」和「反向触发值」（如点选「运行中」为正向），且同一枚举值设为正向时自动从反向移除（互斥防呆，反向优先语义保持清晰）；
    - 字段为 `valueType === "boolean"`：提供「是 (true)」「否 (false)」点选芯片；
    - 字段为普通数值/文本或接口暂不可用：提供简洁的值输入控件（支持添加/移除值标签，清晰提示当前已配置的值）；
    - 未绑定方向数据项时，温和说明“未绑定方向数据项时，开启流向动画将默认保持正向流动”。
- [ ] **速度映射清晰化**：
  - 支持「固定速度」与「跟随数据项」两种模式切换；
  - 「固定速度」只显示速度（px/s）输入；
  - 「跟随数据项」显示独立的 `DataFieldPicker`（允许选择不同于方向控制的另一台设备，如流量计）+ 最大速度（px/s）输入，若所选字段为非数值型给出温和提示。
- [ ] **展示态精确订阅与数据源管理面板联动**：
  - Vue 与 React 的 `useDataSourcesService` 在 `display` 模式下，直接使用 `collectBoundDataConnectionIds({ dataSources: store.dataSources, nodes: store.nodes })`，仅订阅被节点绑定或管道 `flowBinding` / `flowSpeedBinding` 引用的连接（移除旧版 `hasFlowBoundPipe` 触发轮询所有连接的粗放逻辑）。
  - `DataSourcesPanel.vue` / `DataSourcesPanel.tsx` 的连接使用计数同时展示已绑定设备数与管道流向绑定数（如「2 个设备绑定 · 1 条管道流向」），删除按钮在被节点或管道任一引用时均给出准确原因并禁止删除。
- [ ] **双壳层公开组件测试**：在 Vue 与 React 测试中覆盖管道独立绑定不同设备的方向与速度、单源自动选中、枚举/布尔标签互斥点选与提交撤销、展示态多连接同名 `deviceId` 隔离驱动流向与速度、数据源面板管道引用计数与删除保护。

## Scope & Key Files

- `packages/editor/src/app/components/panels/node/{PipeStylePanel.vue,PipeDataPanel.vue,DataFieldPicker.vue}`
- `packages/editor/src/app/components/dataSources/DataSourcesPanel.vue`
- `packages/editor/src/app/composables/useDataSourcesService.ts`、`packages/editor/src/i18n/messages.ts`
- `packages/editor-react/src/components/panels/node/{PipeStylePanel.tsx,PipeDataPanel.tsx,DataFieldPicker.tsx}`
- `packages/editor-react/src/components/dataSources/DataSourcesPanel.tsx`
- `packages/editor-react/src/hooks/useDataSourcesService.ts`、`packages/editor-react/src/i18n/messages.ts`

## 共同约束

依据 [spec.md](../spec.md) 及 ADR-0069 / ADR-0077，确保 Vue 与 React 双壳层等价落地、零 `any`、零硬编码密钥或 `fetch`。完成后串行运行受影响包单测、全仓 `pnpm typecheck`、`pnpm lint` 与 `pnpm format:check`。

## Comments

2026-12-17：基于共识设计创建本票，依赖 Ticket 01 与 Ticket 03。
