---
title: "feat: Detail React material and sidebar panels unit"
type: feat
status: active
date: 2026-04-28
origin: docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md
---

# feat: Detail React material and sidebar panels unit

## Overview

本文档细化父计划 Unit 6：`Material panel and right sidebar panels`。目标是在
`packages/editor-react` 中补齐 React 壳层的左右侧栏，让 React 使用方可以完成物料添加、画布设置、
节点外观/几何、管道样式、设备绑定、数据绑定和运行态规则编辑。

Unit 6 依赖 Unit 2 下沉到 core 的 panel actions、Unit 3 的 React controller/action wrapper、
Unit 4 的 CanvasHost material drop bridge，以及 Unit 5 的 `ReactEditorShell` 顶层组合。Unit 6 的
React 组件只负责布局、表单、禁用态、draft 输入和用户事件；业务写入必须通过 controller action，
不得直接调用 Vue store、Pinia action 或 core mutator。

## Problem Frame

Unit 5 交付 toolbar、hotkeys、JSON/PNG 和基础 shell 后，React shell 已经可以进行日常顶部操作，但
仍然缺少完整编辑闭环：用户无法从左侧拖入物料，无法在右侧修改画布、节点、管道、绑定和运行态规则。

Unit 6 需要解决这些问题：

| Problem | Impact |
|---|---|
| React shell 没有 MaterialPanel | 使用方只能通过外部代码或测试 fixture 添加节点，不能完成真实编辑流程。 |
| React shell 没有 RightSidebar panels | 画布配置、节点业务属性、数据绑定、运行态规则无法编辑。 |
| Vue panels 内含大量 draft/commit 行为 | 如果 React 只做即时 `onChange` 写入，会造成无效输入丢失、history 噪声和体验漂移。 |
| panel actions 历史上在 Pinia store 中 | React 复制业务逻辑会让 clamp、normalization、history checkpoint 与 Vue 分叉。 |
| display/readonly 模式需要只读展示 | 只禁用 DOM 控件不够，事件 handler 也必须 guard，防止测试或脚本触发写入。 |
| 缺失 material、未绑定设备、非 pipe 节点等状态分支多 | 路由和禁用态不集中会产生表单错显或 no-op 行为不一致。 |

## Requirements Trace

- R1. `ReactEditorShell` 支持 full layout：左侧 `MaterialPanel`、中间 CanvasHost、右侧
  `RightSidebar`；display 默认保持 canvas-only，显式 full layout 时只能只读检查。
- R2. React package 提供 shell-local material catalog/merge 能力，MaterialPanel 能展示基础物料和宿主
  runtime materials；core 仍不包含内置物料资产。
- R3. MaterialPanel 在 edit mode 下通过 Unit 4 的 material dnd protocol 写入自定义 MIME type 和
  `text/plain` fallback；非 edit mode 禁用拖拽且不写入 payload。
- R4. CanvasSettingsPanel 覆盖 size mode、fixed size、background、grid 和 snapping，并通过 Unit 3
  controller 调用 Unit 2 core actions。
- R5. NodePropertiesPanel 根据 selection 数量和 render type 分流：空选提示、多选面板、单选节点面板、
  pipe style 面板、缺失 material warning。
- R6. 单选节点面板覆盖外观、几何、图层、设备信息、数据绑定和运行态规则；draft 输入遵守
  focus/input/blur/Enter/Escape 行为。
- R7. PipeStylePanel 覆盖 stroke、strokeWidth、dashed、rounded、arrow start/end、flow enable、
  direction binding/values 和 speed mapping。
- R8. MultiSelectionPanel 覆盖 align、distribute、match size、layer reorder 和批量 visible，disabled
  state 与选中数量一致。
- R9. `editable=false` 时所有编辑控件禁用，事件 handler 也必须 no-op；只读状态仍可展示当前属性、缺失
  material warning 和绑定/规则内容。
- R10. Unit 6 测试覆盖 material dnd、layout、canvas settings、selection routing、node/pipe panels、
  multi-selection、business/data binding、runtime rules、draft rollback 和 Vue/Pinia dependency guard。

## Scope Boundaries

- 不新增 core headless action；缺失的业务 mutator 应先回到 Unit 2 或后续 core plan。
- 不改变 `EditorDocument` schema，不把 material catalog、React UI messages 或 shell runtime 写入导出文档。
- 不实现 toolbar、hotkeys、JSON/PNG；这些属于 Unit 5。
- 不实现 CanvasHost drop 逻辑；MaterialPanel 只负责 drag source，drop 仍属于 Unit 4 CanvasHost。
- 不实现 React playground、人工浏览器冒烟或发布文档；这些属于 Unit 7。
- 不追求 Vue UI 像素级一致；行为、禁用态、数据语义和主要布局需要一致。
- 不引入表单库作为 Unit 6 前提；优先使用 React state/hooks 和 native form controls，减少新依赖。
- 不从 `packages/editor` Vue package 导入组件、composables、messages、store 或 material helpers。

### Deferred to Separate Tasks

- 完整 React playground 和端到端截图/GIF：父计划 Unit 7。
- 多实例 active editor panels/hotkeys 管理：后续独立设计。
- 更复杂的 material asset resolver 或 CDN 资产策略：如果 React package-local 内置图片资产在实现中暴露
  构建兼容问题，应拆成独立材料资产计划。
- Panel 性能优化，如 selector hooks、memoized subtrees 或虚拟列表：首版只在实际性能问题出现后处理。

## Context & Research

### Relevant Code and Patterns

- 父计划：`docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 2 细化计划：`docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`
- Unit 3 细化计划：`docs/plans/2026-04-28-005-feat-react-controller-hooks-unit3-plan.md`
- Unit 4 细化计划：`docs/plans/2026-04-28-006-feat-react-canvashost-bridge-unit4-plan.md`
- Unit 5 细化计划：`docs/plans/2026-04-28-007-feat-react-toolbar-hotkeys-export-unit5-plan.md`
- Origin requirements：`docs/brainstorms/react-core-first-requirements.md`
- Vue shell full layout：`packages/editor/src/app/EditorShell.vue`
- Vue MaterialPanel：`packages/editor/src/app/components/MaterialPanel.vue`
- Vue RightSidebar：`packages/editor/src/app/components/RightSidebar.vue`
- Vue panels：`packages/editor/src/app/components/panels/**`
- Vue draft composables：`packages/editor/src/app/composables/useGeometryDraft.ts`,
  `packages/editor/src/app/composables/useDeviceDraft.ts`,
  `packages/editor/src/app/composables/useDataBindingDrafts.ts`
- Vue material utilities：`packages/editor/src/materials/dnd.ts`,
  `packages/editor/src/materials/resolve.ts`, `packages/editor/src/materials/index.ts`
- Vue store actions to avoid copying：`packages/editor/src/stores/editor/actions/*`
- Shared helper behavior now targeted by Unit 2: `packages/editor/src/stores/editor/factories.ts`,
  `packages/editor/src/stores/editor/normalize.ts`, `packages/editor/src/stores/editor/geometryOps.ts`,
  `packages/editor/src/stores/editor/layerOps.ts`, `packages/editor/src/stores/editor/equality.ts`
- Core render helpers for React to import directly: `packages/editor-core/src/utils/render.ts`
- Vue render helper wrapper as behavior reference: `packages/editor/src/utils/render.ts`
- Editor UI message shape: `packages/editor/src/types/ui.ts`, `packages/editor/src/i18n/messages.ts`
- Editor UI class tokens: `packages/editor/src/app/editorUiClassNames.ts`

### Local Findings

- Vue sidebars are behavior-rich but structurally clear: `RightSidebar` always renders canvas settings and then
  routes selected node state through `NodePropertiesPanel`.
- Vue node forms do not commit every raw keystroke. Geometry, device fields, data bindings, pipe flow fields and
  runtime rules use draft state, commit on blur/Enter, and rollback on Escape or when disabled.
- Multi-selection behavior depends on selection count: align/match require 2 valid nodes, distribute requires 3,
  visibility requires at least 2 effective selected nodes.
- Runtime rules are split into color, weakening and blink panels in Vue, but the parent Unit 6 already allows React
  first pass to combine these into one `NodeRuntimeRulesPanel` as long as schema semantics are covered.
- `packages/editor-react` is planned but not present in the current worktree; this plan assumes Unit 1-5 have
  landed before Unit 6 implementation starts.

### Institutional Learnings

- 未发现 `docs/solutions/` 目录；本计划主要依据 origin requirements、父计划、前序 unit 计划、Vue panels
  和 Unit 2 core action parity 计划。

### External References

- React `useState` official docs: `https://react.dev/reference/react/useState`
- React `useEffect` official docs: `https://react.dev/reference/react/useEffect`
- MDN `DataTransfer.setData()` docs: `https://developer.mozilla.org/en-US/docs/Web/API/DataTransfer/setData`

Context7 lookup was attempted but unavailable because `CONTEXT7_API_KEY` is not configured. External research is
limited to official React/MDN references because Unit 6 is primarily a repo-internal UI parity task.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| Panels call Unit 3 controller actions, not core mutators directly | Controller is the React notification boundary and wraps Unit 2 core semantics. |
| React package owns its panel draft hooks | Vue composables cannot be imported; React needs hook equivalents for focus/input/blur/rollback behavior. |
| Keep panel business logic in controller/core | React components should not duplicate clamp, normalize, selection, history or zIndex algorithms. |
| Start with one `NodeRuntimeRulesPanel` | Reduces first-pass component sprawl while still covering fill/stroke/opacity/visible/blink rule semantics. |
| Material catalog stays shell-local | Origin explicitly keeps core asset-free. React package can provide basic shell materials without importing Vue package assets. |
| MaterialPanel is a drag source only | CanvasHost owns coordinate conversion and add-node action; splitting source/drop mirrors Unit 4 design. |
| `editable` gates both UI and handlers | DOM disabled state alone is not enough; tests and imperative event dispatch must still no-op. |
| RightSidebar derives selected node from controller snapshot | Avoids local duplicated selected-node state and keeps panel routing in sync with CanvasHost/stage callbacks. |
| Drafts resync on selected node id changes and when editability becomes false | Matches Vue behavior and avoids committing stale drafts after selection or mode changes. |
| No form library for first implementation | Native controlled inputs are enough and avoid adding dependency/typing surface to a publishable package. |
| Package-local messages extend Unit 5 message subset | React package must not import Vue i18n, but panels need centralized labels for tests and future overrides. |

## Open Questions

### Resolved During Planning

- Should React panels copy Pinia action logic? A: No. Unit 6 only builds UI/draft behavior; all mutations go through
  Unit 3 controller actions wrapping Unit 2 core mutators.
- Should MaterialPanel add nodes directly on click? A: No for this unit. It mirrors Vue drag source behavior; CanvasHost
  drop handles coordinate conversion and node creation.
- Should display mode show sidebars by default? A: No. Match Vue: display defaults to canvas-only. If a host forces
  full layout in non-edit mode, panels are read-only.
- Should runtime visual rules be split into Vue-equivalent color/weakening/blink components? A: Not required in first
  React pass. A single `NodeRuntimeRulesPanel` is acceptable if it preserves schema targets and tests.
- Should React import Vue messages/classes for speed? A: No. React package must stay independent from Vue package.

### Deferred to Implementation

- Exact controller action names depend on Unit 3/Unit 2 final public contracts; this plan names behavior and data flow,
  not final method identifiers.
- Exact material built-in set can start with basic shapes/text. If image/svg sample assets are copied into React package,
  use package-local URLs and keep core asset-free.
- Whether panel components are public exports or internal composition details should be finalized against Unit 5's
  public API policy. The default is to export only `ReactEditorShell` unless custom shell composition is required.
- Final CSS class names can follow Unit 1/5 style conventions. Behavior tests should use accessible labels, not class
  selectors.

## Output Structure

Expected new or expanded React package files:

    packages/editor-react/src/
      ReactEditorShell.tsx
      components/
        MaterialPanel.tsx
        RightSidebar.tsx
        panels/
          CanvasSettingsPanel.tsx
          NodePropertiesPanel.tsx
          MultiSelectionPanel.tsx
          node/
            DataBindingCard.tsx
            DataBindingsPanel.tsx
            DeviceBindingForm.tsx
            NodeAppearancePanel.tsx
            NodeBusinessPanel.tsx
            NodeGeometryPanel.tsx
            NodeRuntimeRulesPanel.tsx
            PipeStylePanel.tsx
      hooks/
        useDataBindingDrafts.ts
        useDeviceDraft.ts
        useGeometryDraft.ts
        usePipeStyleDraft.ts
        useRuntimeRuleDrafts.ts
      materials/
        index.ts
        resolve.ts
      utils/
        numberInput.ts
      __tests__/
        material-panel.test.tsx
        panel-drafts.test.ts
        panels-behavior.test.tsx

Expected modified files:

    packages/editor-react/src/i18n/messages.ts
    packages/editor-react/src/index.ts
    packages/editor-react/style.css
    packages/editor-react/README.md

This structure refines the parent Unit 6 file list by adding React-local hook, utility and material modules needed to
preserve Vue panel behavior without importing Vue package code.

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification.
> The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  Shell[ReactEditorShell]
  Controller[Unit 3 controller]
  Materials[React material catalog]
  Left[MaterialPanel]
  Canvas[Unit 4 CanvasHost]
  Right[RightSidebar]
  CanvasPanel[CanvasSettingsPanel]
  NodePanel[NodePropertiesPanel]
  DraftHooks[React draft hooks]
  Unit2[Unit 2 core panel actions]

  Shell --> Controller
  Shell --> Materials
  Materials --> Controller
  Shell --> Left
  Shell --> Canvas
  Shell --> Right
  Left --> Canvas
  Right --> CanvasPanel
  Right --> NodePanel
  CanvasPanel --> Controller
  NodePanel --> DraftHooks
  DraftHooks --> Controller
  Controller --> Unit2
  Controller --> Shell
```

## Implementation Units

```mermaid
flowchart TB
  U61[Unit 6.1: Shell layout and material messages]
  U62[Unit 6.2: MaterialPanel drag source]
  U63[Unit 6.3: RightSidebar and canvas settings]
  U64[Unit 6.4: Node routing appearance geometry]
  U65[Unit 6.5: Multi-selection panel]
  U66[Unit 6.6: Pipe style panel]
  U67[Unit 6.7: Business and data bindings]
  U68[Unit 6.8: Runtime rules and contract hardening]

  U61 --> U62
  U61 --> U63
  U63 --> U64
  U64 --> U65
  U64 --> U66
  U64 --> U67
  U67 --> U68
```

- [ ] **Unit 6.1: Shell full layout, material catalog, and panel message contract**

**Goal:** Extend `ReactEditorShell` so full layout can mount left/right sidebars, resolve materials, and provide panel
messages/styles without importing Vue package code.

**Requirements:** R1, R2, R9

**Dependencies:** Unit 3 controller materials setter; Unit 5 shell composition.

**Files:**
- Modify: `packages/editor-react/src/ReactEditorShell.tsx`
- Create: `packages/editor-react/src/materials/index.ts`
- Create: `packages/editor-react/src/materials/resolve.ts`
- Modify: `packages/editor-react/src/i18n/messages.ts`
- Modify: `packages/editor-react/style.css`
- Test: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- Add or finalize shell props for `layout`, `materials`, `materialMergeStrategy`, `messages` and edit/display mode if
  Unit 5 did not already lock them down.
- Match Vue shell layout defaults: edit mode defaults to full layout; display mode defaults to canvas-only unless a
  host explicitly requests full layout.
- Resolve package-local built-in materials plus host materials with append/replace semantics. Keep the resolved
  material list in controller runtime state via Unit 3 `setMaterials`.
- Package-local built-ins should at least cover basic shape/text materials so MaterialPanel is useful without host
  materials. Image/svg sample assets may be added only if they can live inside `packages/editor-react` without
  depending on `packages/editor`.
- Expand React-local message defaults for `materials`, `sidebar`, `canvasSettings`, `multiSelection`,
  `nodeAppearance`, `nodeGeometry`, `nodeBusiness`, `deviceBinding`, `dataBindings`, `dataBindingCard`, `pipeStyle`,
  `ruleCommon`, `runtimeRules` or equivalent grouped labels.
- Keep CSS restrained and structural: widths, borders, overflow, disabled opacity and form control basics. Avoid
  encoding behavior in CSS-only state.

**Patterns to follow:**
- `packages/editor/src/app/EditorShell.vue`
- `packages/editor/src/materials/index.ts`
- `packages/editor/src/materials/resolve.ts`
- `packages/editor/src/types/ui.ts`
- `packages/editor/src/i18n/messages.ts`
- `docs/plans/2026-04-28-007-feat-react-toolbar-hotkeys-export-unit5-plan.md`

**Test scenarios:**
- Happy path: edit-mode shell default renders full layout with left panel, CanvasHost and right sidebar placeholders.
- Happy path: display-mode shell default renders canvas-only layout and does not mount sidebars.
- Happy path: explicit full layout in display mode mounts sidebars with `editable=false`.
- Happy path: built-in basic materials and host materials are merged and passed into controller material state.
- Edge case: replace strategy omits built-ins and uses only host materials.
- Edge case: caller mutation of `materials` after render does not mutate controller material state if resolver clones input.
- Regression: importing React shell and material helpers does not import `packages/editor`, Vue or Pinia.

**Verification:**
- React shell has the structural home and runtime material/message inputs needed by Unit 6 panels.

- [ ] **Unit 6.2: MaterialPanel drag source**

**Goal:** Implement the left material list, including thumbnails, disabled state and drag payload creation.

**Requirements:** R2, R3, R9

**Dependencies:** Unit 6.1 material state; Unit 4 React `materialDnd` utility.

**Files:**
- Create: `packages/editor-react/src/components/MaterialPanel.tsx`
- Modify: `packages/editor-react/src/ReactEditorShell.tsx`
- Test: `packages/editor-react/src/__tests__/material-panel.test.tsx`

**Approach:**
- Read resolved materials from the controller snapshot instead of keeping a local material copy.
- Render material name and optional thumbnail; thumbnails must be non-draggable to avoid nested image drag payloads.
- In edit mode, mark material cards draggable and call the Unit 4 `setMaterialDragPayload` utility on dragstart.
- In non-edit mode, disable drag behavior both visually and in the handler. A synthetic dragstart event should still
  no-op.
- Do not create nodes from MaterialPanel directly. CanvasHost drop remains the only path that converts client
  coordinates and calls add-node-from-material.
- Use accessible names based on material names so tests do not rely on DOM structure or CSS classes.

**Patterns to follow:**
- `packages/editor/src/app/components/MaterialPanel.vue`
- `packages/editor/src/materials/dnd.ts`
- `docs/plans/2026-04-28-006-feat-react-canvashost-bridge-unit4-plan.md`

**Test scenarios:**
- Happy path: panel renders built-in basic materials and host-provided runtime materials from controller snapshot.
- Happy path: dragstart for a material writes the custom material MIME type, `text/plain` fallback and copy effect.
- Edge case: missing thumbnail renders name-only card without throwing.
- Edge case: `editable=false` sets draggable false and dragstart does not write any payload.
- Edge case: empty material list renders a stable empty state or simply no cards without breaking layout.
- Integration: MaterialPanel payload can be consumed by Unit 4 `getMaterialDragPayload` utility.

**Verification:**
- React shell can initiate material drag operations without knowing drop coordinates or node factory details.

- [ ] **Unit 6.3: RightSidebar shell and CanvasSettingsPanel**

**Goal:** Add the right sidebar frame and canvas/snapping settings panel wired to controller actions.

**Requirements:** R1, R4, R9

**Dependencies:** Unit 6.1 shell full layout; Unit 3 controller action wrappers for Unit 2 canvas/snapping actions.

**Files:**
- Create: `packages/editor-react/src/components/RightSidebar.tsx`
- Create: `packages/editor-react/src/components/panels/CanvasSettingsPanel.tsx`
- Test: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- `RightSidebar` should render `CanvasSettingsPanel` first and reserve the lower area for `NodePropertiesPanel`.
- Canvas settings read `canvas` and `snapping` from controller snapshot and call controller actions for:
  size mode, fixed width/height, background color, grid enabled/size/color/opacity/stroke width, snapping enabled
  and snapping threshold.
- Let Unit 2/core own clamp and history semantics. React inputs may set min/max/step for UX, but should not fork the
  business rules.
- Guard every event handler with `editable`; disabled inputs alone are not enough.
- Keep snapping controls in the same panel even though snapping is runtime/editor state and not exported document.

**Patterns to follow:**
- `packages/editor/src/app/components/RightSidebar.vue`
- `packages/editor/src/app/components/panels/CanvasSettingsPanel.vue`
- `packages/editor/src/stores/editor/actions/canvas.actions.ts`
- `docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`

**Test scenarios:**
- Happy path: changing canvas size mode calls the controller canvas size action with fit/fixed values.
- Happy path: editing fixed width/height, background, grid enabled/size/color/opacity/stroke width calls the intended
  controller actions.
- Happy path: snapping enabled and threshold update through controller without going through document export UI.
- Edge case: fixed size inputs are only visible when size mode is fixed.
- Edge case: invalid/non-finite number input is passed to controller or ignored according to controller contract, but
  does not throw in React.
- Edge case: `editable=false` disables controls and handlers no-op.
- Integration: RightSidebar renders CanvasSettingsPanel and later NodePropertiesPanel in a scrollable side region.

**Verification:**
- React right sidebar can edit canvas/snapping through the same controller/core action path that Vue uses.

- [ ] **Unit 6.4: NodeProperties routing, appearance, geometry, and geometry draft hook**

**Goal:** Implement selected-node routing and the core single-node visual/geometry editing panels.

**Requirements:** R5, R6, R9

**Dependencies:** Unit 6.3 RightSidebar; Unit 3 controller snapshot/action wrappers; Unit 2 visual/layer actions.

**Files:**
- Create: `packages/editor-react/src/components/panels/NodePropertiesPanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/NodeAppearancePanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/NodeGeometryPanel.tsx`
- Create: `packages/editor-react/src/hooks/useGeometryDraft.ts`
- Create: `packages/editor-react/src/utils/numberInput.ts`
- Test: `packages/editor-react/src/__tests__/panel-drafts.test.ts`
- Test: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- `NodePropertiesPanel` derives selected node from snapshot: no selection shows empty message; two or more selected
  routes to `MultiSelectionPanel`; single selected routes by render type.
- Resolve render type from controller materials first, then fallback render type from core render helpers. Show missing
  material warning only for node types that require material definitions.
- For pipe render type, render `PipeStylePanel` plus common appearance/geometry only where Vue does so.
- `NodeAppearancePanel` supports fill for rect/circle/polygon/text, stroke/border for rect/circle/polygon, visible and
  opacity for all relevant nodes.
- `NodeGeometryPanel` uses a React `useGeometryDraft` equivalent: sync on selected node id, preserve aspect ratio for
  circle/polygon-like render types, commit on blur/Enter, rollback on Escape, resync when editable becomes false.
- Layer buttons in single-node geometry call selected-layer controller actions, matching Vue behavior where layer
  actions operate on selection.
- React should not manually clamp width/height/opacity beyond UI hints; controller/core action owns final normalization.

**Patterns to follow:**
- `packages/editor/src/app/components/panels/NodePropertiesPanel.vue`
- `packages/editor/src/app/components/panels/node/NodeAppearancePanel.vue`
- `packages/editor/src/app/components/panels/node/NodeGeometryPanel.vue`
- `packages/editor/src/app/composables/useGeometryDraft.ts`
- `packages/editor/src/utils/render.ts`
- `packages/editor/src/utils/numberInput.ts`

**Test scenarios:**
- Happy path: empty selection shows empty-selection message and no node edit controls.
- Happy path: single rect node shows fill, border, visible, opacity and geometry controls.
- Happy path: editing fill/stroke/opacity/visible calls controller visual patch with the selected node id.
- Happy path: geometry draft commits x/y/width/height/rotation on blur and Enter.
- Happy path: circle/polygon width input updates paired height draft and commits aspect-ratio-preserving patch.
- Happy path: layer buttons call bring/send front/back/forward/backward controller actions.
- Edge case: missing material warning appears for material-backed node type without a matching material, but common
  panels still render.
- Edge case: Escape restores geometry draft from the latest node snapshot without calling controller.
- Edge case: changing selection while editing clears the old draft and syncs from the new selected node.
- Edge case: `editable=false` disables controls, resyncs drafts and prevents handler writes.
- Error path: invalid numeric geometry input rolls back to snapshot value on commit rather than writing `NaN`.

**Verification:**
- Single-node visual and geometry editing behaves like Vue while keeping all mutations behind controller actions.

- [ ] **Unit 6.5: MultiSelectionPanel geometry, layer, and visibility actions**

**Goal:** Implement multi-selection bulk actions with correct availability rules.

**Requirements:** R5, R8, R9

**Dependencies:** Unit 6.4 NodePropertiesPanel routing; Unit 3 controller wrappers for Unit 2 geometry/layer actions.

**Files:**
- Create: `packages/editor-react/src/components/panels/MultiSelectionPanel.tsx`
- Test: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- Show selected count using snapshot `selectedNodeIds.length`.
- Enable align buttons only when `editable` and at least 2 selected nodes are effectively present.
- Enable distribute only when `editable` and at least 3 selected nodes are effectively present.
- Enable match size only when `editable` and at least 2 selected nodes are effectively present.
- Layer buttons are enabled in edit mode for non-empty selection; controller/core will handle missing ids/no-op.
- Visibility buttons should disable when all selected nodes are already visible/hidden or fewer than 2 effective nodes
  are selected.
- All clicks call controller actions; the panel should not compute geometry patches itself.

**Patterns to follow:**
- `packages/editor/src/app/components/panels/MultiSelectionPanel.vue`
- `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- `packages/editor/src/stores/editor/actions/layer.actions.ts`
- `docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`

**Test scenarios:**
- Happy path: two selected nodes enable align and match size, and clicking each kind calls the corresponding
  controller action payload.
- Happy path: three selected nodes enable horizontal/vertical distribute.
- Happy path: layer buttons call send back/backward/forward/front actions for current selection.
- Happy path: show/hide buttons call selected visibility action only when they would change at least one selected node.
- Edge case: one selected node does not route to MultiSelectionPanel.
- Edge case: selected ids missing from node list reduce effective availability for visibility/geometry controls.
- Edge case: `editable=false` disables all actions and handlers no-op.

**Verification:**
- Multi-selection editing remains controller-driven and matches Vue availability rules.

- [ ] **Unit 6.6: PipeStylePanel and pipe draft behavior**

**Goal:** Implement pipe-specific style editing for stroke, line style, arrows, flow direction and flow speed mapping.

**Requirements:** R5, R7, R9

**Dependencies:** Unit 6.4 NodePropertiesPanel pipe routing; Unit 3 controller wrapper for Unit 2 pipe style action.

**Files:**
- Create: `packages/editor-react/src/components/panels/node/PipeStylePanel.tsx`
- Create: `packages/editor-react/src/hooks/usePipeStyleDraft.ts`
- Test: `packages/editor-react/src/__tests__/panel-drafts.test.ts`
- Test: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- Only enable pipe style controls when selected node has `geometryData.kind === "pipe_path"` and `editable=true`.
- Stroke color and stroke width can use the common visual patch action; stroke width UI should hint `1..16` and rely
  on controller/core normalization for final value.
- Dashed, rounded, arrow start/end and flow enabled call controller pipe-style action.
- Direction fields use drafts for binding key, forward values and reverse values. Parse comma and Chinese comma
  separated values into string/number/boolean payloads following Vue behavior.
- Speed mapping uses draft fields for speed mode, fixed/max speed and speed binding key. Invalid numeric speed should
  rollback to snapshot on blur.
- Enter blurs/commits; Escape rolls back drafts without controller writes.
- Disabling flow should disable direction/speed subcontrols but keep their current values visible.

**Patterns to follow:**
- `packages/editor/src/app/components/panels/node/PipeStylePanel.vue`
- `packages/editor/src/stores/editor/actions/pipe.actions.ts`
- `packages/editor/src/utils/numberInput.ts`
- Unit 2 pipe style plan in `docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`

**Test scenarios:**
- Happy path: toggling dashed, rounded, arrow start/end and flow enabled calls pipe style action with expected patch
  fields.
- Happy path: changing stroke color/width calls visual patch for the pipe node.
- Happy path: committing flow binding key trims through controller/core and resyncs draft from updated snapshot.
- Happy path: flow value draft parses `true, false, 1, open` into boolean/number/string values before dispatch.
- Happy path: speed mode value enables speed binding key input and dispatches speed mode patch.
- Edge case: non-pipe node does not render pipe style controls.
- Edge case: flow disabled makes direction/speed inputs disabled while preserving current display values.
- Edge case: Escape restores flow/speed drafts without dispatch.
- Error path: invalid speed number resyncs from snapshot and does not dispatch a `NaN` payload.
- Error path: missing pipe geometry no-ops even if a handler is invoked in tests.

**Verification:**
- Pipe nodes can be styled and bound to runtime flow data from React without React duplicating pipe normalization logic.

- [ ] **Unit 6.7: NodeBusinessPanel, device binding, and data binding drafts**

**Goal:** Implement device binding and data binding editing for non-pipe nodes.

**Requirements:** R5, R6, R9

**Dependencies:** Unit 6.4 single-node panel routing; Unit 3 controller wrappers for Unit 2 node/data binding actions.

**Files:**
- Create: `packages/editor-react/src/components/panels/node/NodeBusinessPanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/DeviceBindingForm.tsx`
- Create: `packages/editor-react/src/components/panels/node/DataBindingsPanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/DataBindingCard.tsx`
- Create: `packages/editor-react/src/hooks/useDeviceDraft.ts`
- Create: `packages/editor-react/src/hooks/useDataBindingDrafts.ts`
- Test: `packages/editor-react/src/__tests__/panel-drafts.test.ts`
- Test: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- Render business panels only for non-pipe render types, matching Vue routing.
- `DeviceBindingForm` uses a React draft hook: sync from node, commit device id/name on blur/Enter, rollback on Escape,
  resync after controller update and when disabled.
- Data binding controls are enabled only when `editable=true` and the node is device-bound.
- `DataBindingsPanel` adds bindings through controller action with a default property name from messages/defaults.
- `DataBindingCard` edits property id/name, relative x/y/font size/fill/font family/align/visible and format
  unit/precision/prefix/suffix via a draft per binding id.
- Draft build logic should parse finite numbers, preserve previous values on invalid number input, trim text fields
  where Vue does, and convert blank optional prefix/suffix to undefined through controller/core normalization.
- Removing a binding clears editing state if that binding was being edited.
- Use a fresh selected node from controller snapshot after add/patch/remove to resync drafts, not stale props.

**Patterns to follow:**
- `packages/editor/src/app/components/panels/node/NodeBusinessPanel.vue`
- `packages/editor/src/app/components/panels/node/DeviceBindingForm.vue`
- `packages/editor/src/app/components/panels/node/DataBindingsPanel.vue`
- `packages/editor/src/app/components/panels/node/DataBindingCard.vue`
- `packages/editor/src/app/composables/useDeviceDraft.ts`
- `packages/editor/src/app/composables/useDataBindingDrafts.ts`
- `packages/editor/src/stores/editor/actions/dataBinding.actions.ts`

**Test scenarios:**
- Happy path: editing device id/name and blurring calls controller device info action and then resyncs draft.
- Happy path: bound status text changes according to `deviceInfo.isBound`.
- Happy path: data binding add calls controller action and creates a draft for the new binding id after snapshot refresh.
- Happy path: editing property fields, relative visual fields and format fields commits a normalized binding payload.
- Happy path: align select and visible checkbox update the binding draft and commit through controller.
- Edge case: node not device-bound disables add/edit/remove binding controls and shows bind-device-first helper.
- Edge case: `editable=false` disables device and binding controls, rolls back drafts and prevents handler writes.
- Edge case: removing the currently edited binding clears that draft/editing key.
- Error path: invalid numeric input preserves previous numeric value in the payload or rolls back according to draft
  helper behavior.
- Error path: controller returns `null` from add binding; panel does not create a phantom draft.

**Verification:**
- Non-pipe nodes can be bound to device/property data through React panels with Vue-equivalent draft semantics.

- [ ] **Unit 6.8: NodeRuntimeRulesPanel and public contract hardening**

**Goal:** Implement runtime visual rule editing for fill, stroke, opacity, visible and blink targets, then tighten Unit 6
exports/docs/dependency guards.

**Requirements:** R5, R6, R9, R10

**Dependencies:** Unit 6.7 device-bound gating; Unit 3 controller wrappers for Unit 2 runtime rule actions.

**Files:**
- Create: `packages/editor-react/src/components/panels/node/NodeRuntimeRulesPanel.tsx`
- Create: `packages/editor-react/src/hooks/useRuntimeRuleDrafts.ts`
- Modify: `packages/editor-react/src/components/panels/node/NodeBusinessPanel.tsx`
- Modify: `packages/editor-react/src/i18n/messages.ts`
- Modify: `packages/editor-react/src/index.ts`
- Modify: `packages/editor-react/README.md`
- Test: `packages/editor-react/src/__tests__/panel-drafts.test.ts`
- Test: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- Render runtime rules only when the node is not a pipe and the business panel is present.
- Gate all rule edits on `editable=true` and `deviceInfo.isBound=true`; show helper text when a device must be bound
  first.
- Cover schema targets:
  - color rules for `fill` and `stroke`, with `stroke` hidden or disabled for text render type.
  - weakening rules for `opacity` and `visible`.
  - blink rule for `blink`.
- Cover rule modes: boolean, enum and threshold. Drafts should parse enum `when` values into string/number/boolean,
  parse threshold min/max to numbers or undefined, and clamp opacity/blink factors to `0..1`.
- Toggling a target on calls add visual rule; toggling off calls remove visual rule. Adding a target that already
  exists should use controller/core duplicate-target behavior.
- Empty `propertyId` should be allowed by schema but warned visually, matching Vue.
- Enter commits via blur where applicable; Escape restores draft from snapshot.
- Public exports should remain small. Export panels/hooks only if Unit 5 already decided to support custom shell
  composition; otherwise keep them internal and document `ReactEditorShell` as the supported entry.
- README should state Unit 6 behavior boundaries: internal material catalog, read-only display/full mode, controller/core
  action path, and no Vue/Pinia dependency.

**Patterns to follow:**
- `packages/editor/src/app/components/panels/node/NodeColorRulesPanel.vue`
- `packages/editor/src/app/components/panels/node/NodeWeakeningRulesPanel.vue`
- `packages/editor/src/app/components/panels/node/NodeBlinkRulesPanel.vue`
- `packages/editor/src/stores/editor/actions/runtimeStyle.actions.ts`
- `packages/editor/src/types/ui.ts`
- `docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`

**Test scenarios:**
- Happy path: enabling fill, stroke, opacity, visible and blink rules calls add-rule action with the correct target.
- Happy path: disabling an existing rule calls remove-rule action with the selected rule id.
- Happy path: boolean mode commits true/false cases with target-appropriate value types.
- Happy path: enum mode parses `true`, `false`, finite numbers and strings for `when` values.
- Happy path: threshold mode parses min/max bounds and target values, including opacity/blink clamping to `0..1`.
- Edge case: text render type hides or disables stroke color rule while fill remains available.
- Edge case: empty property id shows a warning but can still be committed for schema compatibility.
- Edge case: device-unbound and readonly states disable all rule add/edit/remove handlers.
- Edge case: Escape restores draft cases/mode/property id from current snapshot without dispatch.
- Error path: missing node or missing rule id no-ops without breaking panel rendering.
- Regression: package public entry does not accidentally export internal draft helpers unless explicitly chosen.
- Regression: dependency guard confirms Unit 6 files do not import Vue, Pinia or `@ek-aiot/2d-editor`.

**Verification:**
- React panels cover runtime visual rule editing and the package contract remains clean after adding sidebars.

## Cross-Cutting Test Matrix

| Area | Scenarios |
|---|---|
| Shell/layout | edit full layout, display canvas-only default, forced read-only full layout, material resolution. |
| MaterialPanel | basic/runtime material rendering, drag payload, disabled drag, empty material list. |
| Canvas settings | size mode, fixed size, background, grid, snapping, readonly handler guard. |
| Node routing | empty selection, multi selection, single normal node, single pipe node, missing material warning. |
| Draft hooks | focus/input/blur commit, Enter commit, Escape rollback, selection change sync, disabled sync. |
| Multi-selection | align, distribute, match size, layer, batch visibility, availability thresholds. |
| Pipe style | dashed/rounded/arrows/flow, direction values parsing, speed mapping, invalid speed rollback. |
| Business bindings | device draft, add/patch/remove binding, disabled until bound, stale binding cleanup. |
| Runtime rules | add/remove targets, boolean/enum/threshold cases, target-specific value parsing, property warning. |
| Dependency boundary | no Vue/Pinia/editor package imports, public exports remain intentional. |

## System-Wide Impact

- **Interaction graph:** MaterialPanel emits drag payload; CanvasHost receives drop and calls controller add-node; right
  panels read controller snapshot and call controller actions; controller delegates to Unit 2 core mutators and notifies
  React subscribers.
- **Error propagation:** Most invalid user inputs should be handled as draft rollback or controller/core no-op, not thrown
  UI errors.
- **State lifecycle risks:** Draft state can become stale when selection, edit mode or controller snapshot changes. Each
  draft hook must explicitly resync on those boundaries.
- **API surface parity:** Unit 6 consumes public controller/core actions; it should not reach into private core subpaths
  or Vue store action files.
- **Integration coverage:** Component tests need to prove UI event -> controller action -> snapshot update assumptions
  with mocked or real controller harness, not only isolated pure hook tests.
- **Unchanged invariants:** `EditorDocument` schemaVersion remains `1`; core remains framework/asset-free; stage/Konva
  instances remain outside controller state.

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| React panels duplicate Pinia business logic | Keep normalization/clamp/history in Unit 2 core actions and Unit 3 controller wrappers; React only builds payloads/drafts. |
| Draft behavior drifts from Vue | Add isolated tests for geometry, device, data binding, pipe and runtime draft hooks. |
| Unit 6 becomes too large to land safely | Keep implementation commits aligned to units: shell/materials, canvas, node basics, multi, pipe, business, runtime. |
| Readonly mode still mutates through handlers | Test synthetic events against disabled controls and handler guards. |
| Material assets create bundler incompatibility | Keep core asset-free and start with basic/package-local materials; defer complex asset resolver if needed. |
| Runtime rule panel loses target-specific type semantics | Test each target/mode combination that changes value types. |
| Missing material warning blocks generic editing | Route warning as informational; still render appearance/geometry/business panels where valid. |
| Public API leaks internal hooks unintentionally | Add public export tests and README/API notes after panels land. |
| Tests rely on fragile CSS selectors | Use accessible labels and stable text from message defaults. |

## Sequencing Notes

1. Extend shell layout/material/message foundations before adding concrete panels.
2. Land MaterialPanel independently because it only depends on material state and Unit 4 dnd utility.
3. Add RightSidebar + CanvasSettingsPanel before selection routing; it exercises controller panel actions with a small
   form surface.
4. Add NodeProperties routing and basic appearance/geometry draft behavior before specialized multi/pipe/business panels.
5. Add complex draft-heavy panels last: pipe flow, data bindings and runtime rules.
6. Finish with public export/dependency guard and README updates after the final intended component surface is clear.

## Readiness Checklist

- [ ] Unit 2 exposes public core actions for canvas/snapping, materials/node creation, data binding, runtime rules,
  geometry/layer and pipe style.
- [ ] Unit 3 controller wraps those Unit 2 actions and notifies React subscribers after writes.
- [ ] Unit 4 exports a React material dnd utility and CanvasHost consumes the same MIME type.
- [ ] Unit 5 `ReactEditorShell` has a stable controller/provider composition that Unit 6 can extend.
- [ ] React package test environment can render TSX components and simulate form/drag events.
- [ ] React package-local messages/styles are available or can be safely expanded without importing Vue package files.

## Done Criteria

- `ReactEditorShell` can render full layout with MaterialPanel, CanvasHost and RightSidebar.
- MaterialPanel displays resolved materials and initiates drag payloads only in edit mode.
- RightSidebar covers canvas settings, selection routing, multi-selection, single-node, pipe, business/data binding and
  runtime rule editing.
- All panel mutations go through Unit 3 controller actions; no Unit 6 component imports Vue/Pinia/editor package code.
- Draft hooks preserve blur/Enter commit, Escape rollback, selection sync and readonly sync behavior.
- Readonly/display mode disables all edit controls and guards handlers while preserving inspectability.
- Unit tests cover the feature-bearing flows in the cross-cutting matrix.
