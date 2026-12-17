# 04: Vue/React 第 2 步复选框速挂测点、换绑校验与测点子选中专属配置视图

**What to build:** 在 Vue 与 React 双壳层中落地第 2 步「勾选测点」交互（绑定设备后自动拉取实时数据项清单并展示中文名与样例值，复选框 1 对 1 勾选即上画布且自动错开排布）、换绑缺失字段温和提醒与快捷修复、点击测点进入带 `← 返回组件` 的精简专属配置视图，并接通 Ticket 02 的画布子选中、拖拽落点提交、编辑态设备名角标与实时样例预览。

**Blocked by:** 02, 03

Status: ready-for-agent

## Acceptance Criteria

- [ ] **第 2 步「勾选测点」清单（Vue `DataBindingsPanel.vue` & React `DataBindingsPanel.tsx`）**：
  - 组件尚未绑定设备时，仅展示温和的一句话引导（“先在上方选择一台设备，即可勾选要显示的测点”），不渲染空操作按钮。
  - 组件绑好设备后，自动触发单次 `readDeviceEndpoint(connectionId, "deviceRealtime")`（优先使用缓存数据避免闪烁，同时提供刷新按钮、加载态、失败重试提示与空字段提示）。
  - 清单顶部提供轻量本地搜索框（按字段中文名或 `key` 即时过滤），下方列出该设备的全部数据项（`运行状态` 置顶，随后为 `device.data[]`）：
    - 每行清晰呈现：`[✓]` 复选框 + 字段中文名称（如「温度」「运行状态」）+ 当前样例值（含单位或枚举中文，如 `26.4 °C` / `运行中`）；
    - 已勾选行右侧提供「设置」图标按钮（点击即子选中该测点并进入专属视图，画布同步高亮该测点）。
  - **1 对 1 复选框挂载语义**：
    - 勾选未挂载项：调用 `addNodeDataBinding` 自动带入 `propertyName`、`unit`、`showLabel: true`，并由 `computeNextDataBindingPosition` 自动计算不与已有测点重叠的 `relativeVisual.x / y` 落点；
    - 取消勾选已挂载项：调用 `removeNodeDataBinding` 移除该测点（若因历史文档存在同 `propertyId` 重复项，允许逐条定位与删除）；
    - 每次勾选 / 取消勾选均为一次可撤销操作。
- [ ] **换绑设备后的缺失字段校验与修复**：
  - 当组件更换到另一台设备并成功拉取新设备的 `deviceRealtime` 后，自动比对当前 `node.businessData.dataBindings`：
    - 同 `propertyId` 字段自动保持挂载并展示新设备的样例值；
    - 新设备中不存在的 `propertyId` 在清单顶部集中呈现「以下测点在新设备中未找到」温和警示区，每条缺失测点提供「更换数据项」（跳转该测点配置并聚焦数据项下拉）和「删除」两个一键操作；
    - 将缺失测点 ID 集合同步给 Stage `editBindingOverlays.missingBindingIdsByNode`，在编辑态画布上给予柔和提示。
- [ ] **测点子选中专属配置视图（Vue `MeasurementPointInspector.vue` & React `MeasurementPointInspector.tsx`）**：
  - 点击画布上的测点标签或点击清单中已挂载项的「设置」按钮时，右侧「数据」Tab 切入该测点的专属视图（画布同步子选中）。
  - 顶部面包屑栏：`← 返回组件` 按钮 + 当前所属组件名与设备名。
  - **默认外露 4 项常用控制**：
    1. **数据项切换下拉框**：列出所属设备当前全部可用数据项（显示中文名 + 样例值/单位）；已被同一组件下其他测点占用的字段标注「已挂载」并禁用，防止重复冲突；切换后自动更新默认名称与单位（未手动改过时平滑替换）；
    2. **显示名称 + 「显示名称」开关**：输入框编辑 `propertyName`，右侧紧凑开关控制 `format.showLabel`（关闭时画布只显示值与单位）；
    3. **字号与颜色**：同行紧凑布局编辑 `fontSize` 与 `fill`；
    4. **画布显示开关**：控制 `relativeVisual.visible`。
  - **折叠区「更多格式与位置」**（默认收起）：小数精度（`precision`）、单位（`unit`）、前缀（`prefix`）、后缀（`suffix`）、对齐方式（`align`）、字体（`fontFamily`）、精确 `X` / `Y` 数值输入。
  - 底部提供「删除此测点」按钮（删除后自动返回组件视图并清除画布子选中）。
- [ ] **壳层与 Stage 全链路联动**：
  - `EditorShell.vue` / `ReactEditorShell.tsx` 管理瞬态 `selectedBinding` 状态：
    - 画布点击测点 → 更新 `selectedBinding` 并切到右侧「数据」Tab 测点视图；
    - 画布拖拽测点松手 → 提交可撤销 `patchNodeDataBinding` 更新 `relativeVisual.x / y`；
    - 选中节点变更、目标测点被删除、撤销致测点不存在、文档替换或退出 `edit` 模式 → 自动清空 `selectedBinding`。
  - 壳层向 Stage 下发 `editBindingOverlays`：
    - `nodeDeviceLabels`：从会话设备名缓存拼接 `nodeId -> deviceName || deviceId`，供画布悬停/选中时显示设备名角标；
    - `editPreviewValues` / `editPreviewEnumLabels`：从 `CoreDataService` 已缓存的编辑态 `deviceRealtime` 结果投影，供画布编辑态实时预览测点格式（`edit` 模式仍严守零后台轮询，仅复用用户按需触发读取的结果）。
- [ ] **双壳层公开组件测试**：在 Vue 与 React 测试中贯通复选框勾选/取消与不重叠排布、搜索过滤、换绑缺失校验与一键修复、画布点击子选中与 `← 返回组件`、常用 4 项与折叠区编辑、画布拖拽坐标提交、`Delete` 删测点与撤销恢复、以及编辑态样例预览。

## Scope & Key Files

- `packages/editor/src/app/EditorShell.vue`、`packages/editor/src/app/editorUiRuntimeContext.ts`
- `packages/editor/src/app/components/panels/NodePropertiesPanel.vue`
- `packages/editor/src/app/components/panels/node/{DataBindingsPanel.vue,DataBindingCard.vue}`（重构为复选框清单 + 独立 `MeasurementPointInspector.vue`）
- `packages/editor/src/app/composables/{useDataBindingDrafts.ts,useDataSourcesService.ts}`、`packages/editor/src/i18n/messages.ts`
- `packages/editor-react/src/ReactEditorShell.tsx`、`packages/editor-react/src/dataSources/DataSourcesContext.tsx`
- `packages/editor-react/src/components/panels/NodePropertiesPanel.tsx`
- `packages/editor-react/src/components/panels/node/{DataBindingsPanel.tsx,DataBindingCard.tsx}`（重构为复选框清单 + 独立 `MeasurementPointInspector.tsx`）
- `packages/editor-react/src/hooks/{useDataBindingDrafts.ts,useDataSourcesService.ts}`、`packages/editor-react/src/i18n/messages.ts`

## 共同约束

依据 [spec.md](../spec.md) 与 ADR-0069 / ADR-0077，确保 `edit` 模式零后台轮询、Vue 与 React 壳层体验严格一致、所有文档写操作均走可撤销命令且受 `editable` 只读守卫保护。完成后串行运行受影响包单测、全仓 `pnpm typecheck`、`pnpm lint` 与 `pnpm format:check`。

## Comments

2026-12-17：基于共识设计创建本票，依赖 Ticket 02 与 Ticket 03。
