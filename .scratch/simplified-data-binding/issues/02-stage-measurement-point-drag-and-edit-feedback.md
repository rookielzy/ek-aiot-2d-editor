# 02: Stage 测点子选中、画布直接拖拽定位与编辑态反馈覆盖层

**What to build:** 在 `@ek-aiot/2d-editor-core` 的 Konva Stage 引擎（及 Vue/React 画布桥接层）中实现测点文本的编辑态悬停提示、画布子选中、直接拖拽重定位、`Escape` 取消还原、`showLabel` 渲染、编辑态实时样例值预览以及节点悬停/选中设备名角标，同时保证 PNG 导出与展示态绝对洁净。

**Blocked by:** 01

Status: ready-for-agent

## Acceptance Criteria

- [ ] **测点文本渲染升级（`bindingText.ts`、`nodeRenderer.ts`、`nodeRenderUpdate.ts`）**：
  - 测点继续保持简洁纯文本 `Konva.Text` 渲染（沿用字号、颜色、字体、对齐、显隐）。
  - 遵循 `binding.format.showLabel !== false` 规则：`showLabel` 为 `true`（默认）时展示 `${propertyName}: `（或显式自定义 `prefix`）；为 `false` 时隐藏默认名称标签只展示值、单位与自定义前后缀。
  - 每个测点 `Konva.Text` 写入稳定的自定义标识属性（如 `bindingId` 与所属 `nodeId`），支持指针精确命中。
  - 支持在 `edit` / `preview` 模式下消费编辑态实时样例值与枚举标签（有样例值时按真实精度/单位/枚举文案渲染，如 `温度: 26.4 °C` / `运行状态: 运行中`；无样例值时回退 `--`）；`display` 模式继续仅消费运行态实时数据。
- [ ] **Stage 公开契约扩展（`publicTypes.ts`、`createStage.ts`、`stageSync.ts`）**：
  - 新增 `SelectedBindingTarget = { readonly nodeId: string; readonly bindingId: string } | null`。
  - 新增 `EditBindingOverlaysPayload`：包含 `nodeDeviceLabels?: Readonly<Record<string, string>>`（编辑态设备名角标）、`missingBindingIdsByNode?: Readonly<Record<string, readonly string[]>>`（换绑缺失字段警示）与 `editPreviewValues` / `editPreviewEnumLabels`（编辑态样例值）。
  - `StageHandle` 新增 `setSelectedBinding(target: SelectedBindingTarget)` 与 `setEditBindingOverlays(payload: EditBindingOverlaysPayload | null)`。
  - `CreateStageOptions` 新增 `onBindingSelectionChange?: (target: SelectedBindingTarget) => void` 与 `onBindingPositionCommit?: (payload: { nodeId: string; bindingId: string; x: number; y: number }) => void`。
- [ ] **画布测点悬停、子选中与直接拖拽（`input.ts`、`inputPointerMove.ts`、`selection.ts`、`stageUi.ts`）**：
  - 仅在 `edit` 模式且当前工具为 `SELECT` 时生效（`preview` / `display` / 管道绘制 / 端口编辑模式下测点交互自动禁用）。
  - 悬停可见测点文本时，在 `uiLayer` 绘制浅色虚线外框与柔和抓手提示，光标切为 `grab`。
  - 单击测点文本时：选中所属主节点并触发 `onBindingSelectionChange({ nodeId, bindingId })`；隐藏主节点 `Transformer`（保留主节点选中虚线轮廓以清晰表达父子归属），在 `uiLayer` 绘制主题色高亮虚线选中框。
  - 按住测点文本拖拽超过阈值后进入测点拖拽态：将世界坐标指针增量通过主节点 `group` 的逆变换（正确处理主节点旋转与缩放）换算为 `relativeVisual.x / y` 实时预览，光标切为 `grabbing`；松手后若坐标发生变化（取整或保留 1 位小数，避免浮点噪声），触发 `onBindingPositionCommit`；按 `Escape`、窗口失焦、切换模式/工具或文档替换时立即还原预览不提交脏数据。
  - 拖动主节点时，所有附属测点随主节点 `Konva.Group` 自动同步移动，不触发测点单独拖拽。
  - 点击主节点本体（非测点文本）或画布空白处，或按下 `Escape`（无进行中拖拽）时，清除测点子选中（回到主节点选中或空选）。
- [ ] **编辑态设备名角标与缺失测点温和提示（`uiLayer`）**：
  - 在 `edit` 模式下，当节点处于选中或悬停状态且 `nodeDeviceLabels[nodeId]` 存在时，在节点顶部外侧 `uiLayer` 渲染轻量胶囊角标（如 `水泵1号`），不遮挡节点本体与端口操作。
  - 对 `missingBindingIdsByNode` 标记的缺失测点，在编辑态给予柔和警示描边提示。
  - 将测点悬停框、测点选中框、设备名角标与缺失警示覆盖层全部纳入 `exportPng.ts` 的 `getTransientHiddenNodes` 并在 `display` / `preview` 模式下彻底隐藏，确保导出 PNG 与展示态零污染。
- [ ] **双壳层画布桥接与快捷键对齐**：
  - Vue `CanvasHost.vue` 与 React `CanvasHost.tsx` 透传 `selectedBinding`、`editBindingOverlays`、`onBindingSelectionChange`、`onBindingPositionCommit`。
  - 在 Vue / React 快捷键处理中：当存在测点子选中时，按 `Delete` / `Backspace` 执行删除该测点（可撤销）而非删除整个主节点；按 `Escape` 退出测点子选中。
- [ ] **测试覆盖**：为 Stage 新增测点命中、子选中、带旋转/缩放的拖拽坐标换算、`Escape` 取消恢复、`showLabel` 与编辑态样例文本格式化、设备名角标显隐及 `exportPng` 隐藏瞬态覆盖层的单元测试。

## Scope & Key Files

- `packages/editor-core/src/stage/bindingText.ts`
- `packages/editor-core/src/stage/nodeRenderer.ts`、`types.ts`、`exportPng.ts`
- `packages/editor-core/src/stage/createStage/{publicTypes,input,inputPointerMove,selection,stageUi,nodeRenderUpdate,runtimeDisplay}.ts`
- `packages/editor-core/src/stage/createStage/bindingOverlays.ts`（新增：集中管理测点虚线框、设备名角标与缺失警示的 `uiLayer` 渲染）
- `packages/editor-core/src/createStage.ts`
- `packages/editor/src/canvas/{CanvasHost.vue,stageSync.ts}`、`packages/editor/src/app/composables/useGlobalHotkeys.ts`
- `packages/editor-react/src/canvas/CanvasHost.tsx`、`packages/editor-react/src/utils/stageSync.ts`、`packages/editor-react/src/hooks/useEditorHotkeys.ts`

## 共同约束

依据 [spec.md](../spec.md) 与 ADR-0069，所有编辑态辅助视觉元素严格限制在 `uiLayer` 且不得进入 `EditorDocument` JSON。完成后串行执行受影响包单测、全仓 `pnpm typecheck`、`pnpm lint` 与 `pnpm format:check`。

## Comments

2026-12-17：基于共识设计创建本票，依赖 Ticket 01。
