# 03: Vue/React 右侧「数据 / 样式」双 Tab、傻瓜式第 1 步设备绑定与图层标识

**What to build:** 在 Vue 与 React 双壳层中将单节点属性面板拆分为「数据」和「样式」两个顶层 Tab（含按组件类型与绑定状态的智能默认切换），重写第 1 步「绑定设备」交互（0 源直达配置、单源自动选中、已绑设备卡片、换绑与带轻确认的原子解绑），并在左侧图层面板展示节点已绑定设备标识。

**Blocked by:** 01

Status: ready-for-agent

## Acceptance Criteria

- [ ] **右侧单节点面板「数据 / 样式」双 Tab 架构（Vue `NodePropertiesPanel.vue` & React `NodePropertiesPanel.tsx`）**：
  - 选中单个可绑定组件（非 `connection_route`）时，节点名称输入框下方展示分段 Tabs：**「数据」** | **「样式」**（`connection_route` 与多选维持现有面板，不显示空「数据」Tab）。
  - **智能默认 Tab 切换**（切换选中节点或进入测点子选中时评估；同一节点内用户手动切换 Tab 后保留当前 Tab）：
    - 存在测点子选中 → 切至「数据」；
    - 节点物料分类为设备/传感器类（非 `basic_shape`）或节点已绑定设备（`dataSources.bindings[node.id]` 存在）→ 默认「数据」；
    - 节点为未绑定的基础图形/文本（`rect` / `circle` / `polygon` / `text_single` / `text_multi`）→ 默认「样式」（用户仍可手动切到「数据」绑定设备）；
    - 节点为 `pipe_path`：已开启 `flowEnabled` 或已配置 `flowBinding`/`flowSpeedBinding` 时默认「数据」，否则默认「样式」。
  - **「样式」Tab**：收拢外观（`NodeAppearancePanel`）、几何（`NodeGeometryPanel`）、连接端口（`ConnectionPortsPanel`）；管道为线色/线宽/虚线/圆角/箭头与升级连接（`VisualConnectionPromotionPanel`）。
  - **「数据」Tab**：只呈现清晰的两步流程（① 绑定设备 → ② 测点挂载区，测点区在本票预留/接入并在 Ticket 04 完整落地），绝不再出现任何旧版视觉规则、宿主目录或手动填 ID 表单。
- [ ] **傻瓜式第 1 步：设备绑定（Vue `DeviceBindingSection.vue` & React `DeviceBindingSection.tsx`）**：
  - **无就绪数据源（0 个）**：展示简洁引导卡与主按钮「去配置数据源」（点击直接打开左侧数据源管理面板；区分“还没有数据源”与“已有数据源但未配齐设备列表/实时数据接口”两句大白话提示）。
  - **仅有 1 个就绪数据源**：自动静默选中该数据源，省去用户再点一次数据源下拉框的步骤，直接展示可搜索的虚拟化设备选择器 `DeviceSelect`（附小号数据源名称与刷新列表按钮）。
  - **多个就绪数据源**：展示紧凑的数据源选择器 + `DeviceSelect`。
  - **已绑定设备卡片**：展示当前设备名称（优先展示从 `deviceList` 缓存解析的 `deviceName`，回退 `deviceId`）、所属数据源名称，以及「更换设备」和「解除绑定」两个明确操作按钮：
    - 点击「更换设备」展开/聚焦设备选择区域（提供「取消更换」；选定新设备前原绑定保持不变，选定后立即更新并触发一次可撤销提交）；
    - 点击「解除绑定」：
      - 若组件当前有 0 个测点：直接执行 `clearNodeDeviceBinding`（可撤销）；
      - 若组件当前有 ≥1 个测点：展示轻量内联确认条（“解除绑定将同时清空当前 X 个测点，可通过撤销恢复” +「确认解绑」/「取消」），确认后执行原子解绑并清空测点，单次 `Ctrl+Z` 全部还原。
  - **异常韧性提示**：保存的 `connectionId` 缺失、接口未配齐、或 `deviceId` 暂未出现在最新 `deviceList` 中时，使用通俗易懂的提示保留原绑定并提供「重试」/「去配置数据源」/「解除绑定」按钮。
- [ ] **会话级设备名称缓存与图层面板徽章（Vue `MaterialPanel.vue` & React `MaterialPanel.tsx`）**：
  - 在壳层数据源运行时中维护轻量会话级设备名缓存（`connectionId + deviceId -> deviceName`，在 `deviceList` 测试或读取成功时自动填充，不写入文档）。
  - 图层面板中每个已绑定设备的节点项展示紧凑的绑定徽章（带图标 + 设备名或 `deviceId`），让用户一眼扫清画布上哪些组件已绑定。
- [ ] **中英文 i18n 与无障碍**：双壳层同步补齐简洁直观的中英文文案，Tab 与内联确认满足键盘可达与 `aria-*` 语义，窄屏与亮/暗主题显示清晰。
- [ ] **双壳层公开组件测试**：在 Vue 与 React 测试中覆盖智能默认 Tab、0 源跳转、单源自动选中、多源切换、绑定/换绑/带测点解绑轻确认与撤销、只读模式禁用以及图层面板绑定徽章。

## Scope & Key Files

- `packages/editor/src/app/components/panels/NodePropertiesPanel.vue`
- `packages/editor/src/app/components/panels/node/{NodeBusinessPanel.vue,DeviceBindingForm.vue}`（重构为清晰的双 Tab 与第 1 步绑定卡片）
- `packages/editor/src/app/components/MaterialPanel.vue`
- `packages/editor/src/app/composables/useDataSourcesService.ts`、`packages/editor/src/i18n/messages.ts`
- `packages/editor-react/src/components/panels/NodePropertiesPanel.tsx`
- `packages/editor-react/src/components/panels/node/{NodeBusinessPanel.tsx,DeviceBindingForm.tsx}`
- `packages/editor-react/src/components/MaterialPanel.tsx`
- `packages/editor-react/src/hooks/useDataSourcesService.ts`、`packages/editor-react/src/i18n/messages.ts`

## 共同约束

依据 [spec.md](../spec.md) 及 ADR-0069，本票必须在 Vue 与 React 双壳层同步完成等价体验，严禁只改单端。完成后串行运行受影响包单测、全仓 `pnpm typecheck`、`pnpm lint` 与 `pnpm format:check`。

## Comments

2026-12-17：基于共识设计创建本票，依赖 Ticket 01。
