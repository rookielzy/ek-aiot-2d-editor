---
title: "feat: Detail React CanvasHost bridge unit"
type: feat
status: active
date: 2026-04-28
origin: docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md
---

# feat: Detail React CanvasHost bridge unit

## Overview

本文档细化父计划 Unit 4：`React CanvasHost bridge and material drop`。目标是把
`docs/examples/react-core/*` 中的 React 参考桥接升级为 `packages/editor-react` 包内正式
CanvasHost 组件，让 React shell 具备与 Vue CanvasHost 等价的画布生命周期、状态同步、
stage callback 回流、resize 管理和物料 drop 能力。

Unit 4 的边界是“画布组件和 stage bridge”，不是完整 React shell。它应消费 Unit 3 提供的
controller/context/hooks，把 controller snapshot 同步到 core `StageHandle`，并把 core stage
callbacks 转换为 controller actions。`StageHandle`、`ResizeObserver`、drag/drop event 和
DOM refs 都只留在 CanvasHost 组件层，不进入 headless/controller state。

## Problem Frame

React 端当前已有 `docs/examples/react-core/canvas-host-like.tsx` 和 `stage-bridge.ts`，但它们是
文档示例：示例内部维护局部 `useState`，直接 patch React state，并复制了 pipe/node patch 逻辑。
这对验证 core stage 能力足够，但不适合作为正式 React shell 的画布层。

正式 CanvasHost 需要解决四个问题：

| Problem | Impact |
|---|---|
| 示例桥接不走 Unit 3 controller | stage callbacks 会绕过 controller revision/subscription，React toolbar/panels 可能读到旧状态。 |
| stage lifecycle 分散在示例代码中 | 后续 `ReactEditorShell` 无法稳定拿到 `StageHandle` 做 zoom/reset/fit/export PNG。 |
| resize、drag/drop、DOM event 是不可序列化对象 | 这些对象如果进入 controller/headless state，会破坏 origin 的可序列化 state 边界。 |
| display/preview/edit 模式保护不集中 | selection、node patch、pipe edit、material drop 在非 edit 模式下可能误改 document。 |

Unit 4 应把这些 bridge 责任集中到一个 React CanvasHost 中，同时保留 core 的框架无关边界。

## Requirements Trace

- R1. `CanvasHost` 是 `packages/editor-react` 的正式组件，依赖 Unit 3 controller/hooks，不直接
  维护独立 editor document state。
- R2. mount 时创建 core `StageHandle`，unmount 时 destroy；`ResizeObserver` 和
  `requestAnimationFrame` 只存在于组件内并被完整清理。
- R3. controller snapshot 到 stage 的同步覆盖 mode、tool、canvas、snapping、nodes、selection、
  bindingValues、uiTheme、uiMessages 和 materials refresh。
- R4. display/preview 等非 edit 模式下，stage selection 应同步为空，tool 应同步为 select，
  且 stage callbacks/drop 不得改写 controller document。
- R5. stage callbacks 必须调用 controller actions：selection、nodes visual patch、text patch、
  pipe draw commit、pipe edit commit、tool request，不得直接调用 core mutators。
- R6. 物料 drag/drop 使用 React 包内 `materialDnd` 工具：dragstart 写入自定义 MIME type 和
  `text/plain` fallback；CanvasHost drop 时通过 `clientToWorldPoint` 得到 world 坐标并调用
  controller 的 add-node-from-material action。
- R7. `StageHandle` 只通过组件 ref/callback 暴露给 shell 层；不得写入 controller/headless state。
- R8. Unit 4 测试覆盖 stage lifecycle、snapshot sync、callback bridge、mode guard、material dnd、
  drop no-op 和 cleanup。

## Scope Boundaries

- 不实现 toolbar、hotkeys window listener、JSON import/export UI、PNG download UI、left panel、
  right sidebar 或表单。
- 不实现 material panel UI；Unit 4 只提供 `materialDnd` utility 和 CanvasHost drop 接收路径。
- 不改变 core `createStage` 或 `StageHandle` contract；如发现 stage contract 缺口，应另开计划。
- 不把 built-in materials 资源下沉到 core 或 React controller；CanvasHost 只使用 snapshot
  中的 material catalog 做 resolver。
- 不处理 SSR/Next.js 完整兼容；本阶段按 browser-first React component 设计，但 module import
  和 render 阶段不得访问 DOM/window。
- 不做像素级 UI 样式；CanvasHost 只需要稳定占满父容器并提供 className/style 扩展点。

### Deferred to Separate Tasks

- Toolbar 使用 `StageHandle` 做 zoom/reset/fit/export PNG：父计划 Unit 5。
- MaterialPanel 调用 `setMaterialDragPayload` 发起拖拽：父计划 Unit 6。
- ReactEditorShell 布局组合 CanvasHost、toolbar、sidebars：父计划 Unit 5/6。
- React playground 和人工冒烟验证：父计划 Unit 7。
- SSR/Next.js dynamic import 策略：后续独立评估。

## Context & Research

### Relevant Code and Patterns

- 父计划：`docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 3 细化计划：`docs/plans/2026-04-28-005-feat-react-controller-hooks-unit3-plan.md`
- Origin requirements：`docs/brainstorms/react-core-first-requirements.md`
- Vue CanvasHost 行为基准：`packages/editor/src/canvas/CanvasHost.vue`
- Vue material dnd utility：`packages/editor/src/materials/dnd.ts`
- Vue material panel dragstart：`packages/editor/src/app/components/MaterialPanel.vue`
- Core stage public contract：`packages/editor-core/src/stage/createStage/publicTypes.ts`
- Core stage defaults：`packages/editor-core/src/stage/createStage/constants.ts`
- React reference CanvasHost：`docs/examples/react-core/canvas-host-like.tsx`
- React reference bridge helpers：`docs/examples/react-core/stage-bridge.ts`
- Core bridge test precedent：`packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`
- Core pipe commit tests：`packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`
- Unit 2 material action plan：`docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`

### Local Findings

- `StageHandle` already exposes every CanvasHost needs to sync: `setMode`, `setTool`, `setSize`,
  `setCanvasConfig`, `setSnappingConfig`, `setNodes`, `setSelection`, `setBindingValues`,
  `setUiTheme`, `setUiMessages`, `refreshMaterialDependentNodes`, `clientToWorldPoint`, view
  controls, PNG export and `destroy`.
- Vue CanvasHost uses edit-mode guards for every mutating callback and drop path. React should mirror
  that behavior, including clearing stage selection outside edit mode.
- Existing React examples are useful for lifecycle shape, but their local state patch helpers should not be
  copied into package code. The formal bridge should call Unit 3 controller actions instead.
- `packages/editor-react` is planned but not present in the current worktree; this plan assumes Unit 1 and
  Unit 3 have landed before implementation begins.

### Institutional Learnings

- 未发现 `docs/solutions/` 目录；本计划主要依据 existing plans、Vue CanvasHost、core stage contract
  和 React examples。

### External References

- React `useEffect` official docs: `https://react.dev/reference/react/useEffect`
- MDN `DataTransfer.setData()` docs: `https://developer.mozilla.org/en-US/docs/Web/API/DataTransfer/setData`
- MDN `ResizeObserver` docs: `https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver`

Context7 lookup was attempted but unavailable because `CONTEXT7_API_KEY` is not configured. External
research is limited to official React and MDN documentation because Unit 4 is otherwise repo-internal
bridge work.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| CanvasHost consumes Unit 3 controller, not document props | Controller is the single React state/write boundary; duplicating document state in CanvasHost would recreate the example-code problem. |
| Create stage inside effect only | React render/module import must remain DOM-safe; stage needs a real container and should be created after mount. |
| Keep `StageHandle` in React refs/callbacks only | Preserves origin R8: Konva/stage instances are not serializable and must not enter controller/headless state. |
| Sync stage by comparing previous applied slices | Controller revision may change for selection/tool/runtime-only updates; calling every stage setter on every snapshot risks extra work and callback loops. |
| Use a latest-materials ref for `resolveMaterialByType` | `createStage` receives resolver once, but material catalog changes later. A ref-backed resolver plus `refreshMaterialDependentNodes` avoids recreating stage. |
| Treat only edit mode as mutating | Mirrors Vue `editable = mode === edit`; preview/display render stage state but do not accept callbacks/drop mutations. |
| Material dnd protocol lives in React package utility | Unit 6 MaterialPanel and Unit 4 CanvasHost need the same MIME type; keeping it package-local avoids importing Vue materials code. |
| Drop path depends on Unit 2 add-node action exposed through Unit 3 | CanvasHost should not know node factory details. It converts client coordinates to world coordinates, then delegates add-node behavior to controller. |
| React examples become advanced core-only references | Once formal CanvasHost exists, examples should clarify they are for custom core integration, not the recommended React shell path. |

## Open Questions

### Resolved During Planning

- Should CanvasHost keep local React document state? A: No. Unit 3 controller is the only editor state source for React shell.
- Should CanvasHost recreate stage when materials change? A: No. Use a latest-materials resolver ref and call `refreshMaterialDependentNodes`.
- Should display/preview callbacks mutate state? A: No. Match Vue: only edit mode can mutate selection/nodes/tool/drop.
- Should material drop parse `text/plain` fallback? A: No for package-internal drops. Fallback is written for browser/debug interoperability, but trusted React package drop should require the custom MIME type.
- Should CanvasHost expose PNG/zoom APIs directly? A: It should expose `StageHandle` via callback/ref so Unit 5 toolbar can call those APIs, but Unit 4 does not implement toolbar controls.

### Deferred to Implementation

- Exact CanvasHost prop names for stage-ready callback and optional controller override: align with Unit 3 exported types and Unit 5 shell composition.
- Whether `stageSync` helper is a separate file or private function in `CanvasHost.tsx`: prefer a testable helper if implementation grows, but keep public exports minimal.
- Exact testing strategy for React StrictMode double effect behavior: tests should assert cleanup idempotence, but implementation can choose whether to include a StrictMode-specific test.
- If Unit 2 add-node wrapper is not yet available when Unit 4 starts, implement lifecycle/sync/callback bridge first and leave material drop subunit blocked until the controller action exists.

## Output Structure

Expected new or expanded React package files:

    packages/editor-react/src/
      CanvasHost.tsx
      utils/
        materialDnd.ts
        stageSync.ts
      __tests__/
        canvas-host-stage-bridge.test.tsx
        material-dnd.test.ts

Expected modified files:

    packages/editor-react/src/index.ts
    docs/examples/react-core/canvas-host-like.tsx
    docs/examples/react-core/stage-bridge.ts

`packages/editor-react/src/utils/stageSync.ts` may remain internal to the package. If the final implementation
keeps the helper inside `CanvasHost.tsx`, the same scenarios still need coverage through the CanvasHost test.

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
sequenceDiagram
  participant Controller as Unit 3 controller
  participant React as React CanvasHost
  participant Stage as core StageHandle
  participant Dnd as materialDnd

  React->>Controller: read snapshot via hook
  React->>Stage: createStage(container, callbacks)
  React->>Stage: sync mode/tool/canvas/nodes/selection/runtime
  Stage-->>React: selection / visual / text / pipe / tool callbacks
  React->>Controller: controller actions when mode is edit
  Controller-->>React: notify snapshot revision
  React->>Stage: apply changed snapshot slices
  Dnd-->>React: material type on drop
  React->>Stage: clientToWorldPoint(client)
  React->>Controller: add node from material at world point
```

## Implementation Units

```mermaid
flowchart TB
  U41[Unit 4.1: Component contract and stage lifecycle]
  U42[Unit 4.2: Resize management]
  U43[Unit 4.3: Snapshot to stage sync]
  U44[Unit 4.4: Stage callbacks to controller]
  U45[Unit 4.5: Material drag/drop]
  U46[Unit 4.6: Public exports and examples]

  U41 --> U42
  U41 --> U43
  U43 --> U44
  U44 --> U45
  U45 --> U46
```

- [ ] **Unit 4.1: CanvasHost component contract and stage lifecycle**

**Goal:** Add the formal React CanvasHost component, create/destroy core stage at the correct lifecycle points, and expose `StageHandle` to shell code without storing it in controller state.

**Requirements:** R1, R2, R7

**Dependencies:** Unit 3 controller/context/hooks. Unit 1 package scaffold must already exist.

**Files:**
- Create: `packages/editor-react/src/CanvasHost.tsx`
- Modify: `packages/editor-react/src/index.ts`
- Test: `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`

**Approach:**
- CanvasHost should read controller and snapshot through Unit 3 hooks/context, with an optional explicit controller path only if Unit 3 makes that pattern public.
- Component props should cover container styling, stage UI theme/messages overrides, and a stage-ready callback/ref handoff for later toolbar actions.
- Create core stage only after a real container ref is mounted; never create stage during render or module import.
- Pass default `DEFAULT_STAGE_UI_THEME` and `DEFAULT_STAGE_UI_MESSAGES` when no overrides are provided.
- Store `StageHandle` in component refs only. On unmount, call `destroy`, clear refs, and notify the ready callback if the chosen public contract needs a null/cleanup signal.
- Do not expose internal `createStage` injection as public API unless testing cannot be handled through module mocks.

**Patterns to follow:**
- `packages/editor/src/canvas/CanvasHost.vue`
- `docs/examples/react-core/canvas-host-like.tsx`
- `packages/editor-core/src/stage/createStage/publicTypes.ts`
- React `useEffect` docs for setup/cleanup lifecycle.

**Test scenarios:**
- Happy path: mounting CanvasHost under a controller provider calls core `createStage` once with the container and expected initial options.
- Happy path: initial stage options include mode, uiTheme, uiMessages, material resolver and all callback handlers.
- Happy path: stage-ready callback receives the created `StageHandle`.
- Edge case: importing CanvasHost or rendering before effects run does not access DOM-only globals beyond React refs.
- Edge case: unmount calls `stage.destroy()` exactly once and clears ready state according to the documented contract.
- Error path: if the container ref is unavailable during effect setup, CanvasHost should not throw and should not create stage.

**Verification:**
- React shell has a package-owned CanvasHost that safely owns `StageHandle` lifecycle without leaking stage objects into serializable state.

- [ ] **Unit 4.2: ResizeObserver and container sizing**

**Goal:** Keep stage size aligned to the CanvasHost container and clean up all resize resources.

**Requirements:** R2, R8

**Dependencies:** Unit 4.1

**Files:**
- Modify: `packages/editor-react/src/CanvasHost.tsx`
- Test: `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`

**Approach:**
- Instantiate `ResizeObserver` only after both container and stage exist.
- On resize, set stage size from the container or observer entry with a minimum width/height of `1`.
- Prefer requestAnimationFrame coalescing if multiple resize notifications can fire in one frame, mirroring Vue CanvasHost’s resize scheduling.
- On unmount, disconnect observer and cancel any pending animation frame before destroying stage.
- Keep observer and RAF ids in refs/local variables only; do not write them to controller.

**Patterns to follow:**
- `packages/editor/src/canvas/CanvasHost.vue`
- `docs/examples/react-core/canvas-host-like.tsx`
- MDN `ResizeObserver` docs.

**Test scenarios:**
- Happy path: resize observer callback calls `stage.setSize` with positive rounded dimensions.
- Happy path: zero or negative observed dimensions are clamped to `1`.
- Edge case: repeated resize notifications before a scheduled frame do not produce duplicate `setSize` calls if RAF coalescing is used.
- Error path: resize callback after unmount or after stage ref is cleared is a no-op.
- Integration: unmount disconnects `ResizeObserver`, cancels pending RAF work and still destroys stage.

**Verification:**
- CanvasHost keeps the core stage visible and correctly sized while avoiding resize leaks after unmount.

- [ ] **Unit 4.3: Controller snapshot to StageHandle synchronization**

**Goal:** Synchronize controller snapshot slices into StageHandle setters with display/preview normalization and material refresh behavior.

**Requirements:** R3, R4, R7, R8

**Dependencies:** Units 4.1-4.2

**Files:**
- Create: `packages/editor-react/src/utils/stageSync.ts`
- Modify: `packages/editor-react/src/CanvasHost.tsx`
- Test: `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`

**Approach:**
- Build a small internal sync layer that compares the last applied snapshot/options with the next snapshot/options and calls only necessary stage setters.
- Sync these slices:
  - mode -> `stage.setMode`
  - tool -> `stage.setTool`, but force select outside edit mode
  - canvas -> `stage.setCanvasConfig`
  - snapping -> `stage.setSnappingConfig`
  - nodes -> `stage.setNodes`
  - selection -> `stage.setSelection`, but force empty selection outside edit mode
  - bindingValues -> `stage.setBindingValues`
  - uiTheme -> `stage.setUiTheme`
  - uiMessages -> `stage.setUiMessages`
  - materials change -> update resolver ref and call `stage.refreshMaterialDependentNodes`
- Use reference comparison where controller guarantees stable snapshot slices; use narrowly scoped comparison only when required by Unit 3 snapshot shape.
- Ensure initial sync happens immediately after stage creation before resize-only behavior is relied on.
- Keep material resolver backed by a latest snapshot/materials ref so stage can resolve newly added/updated materials without stage recreation.

**Patterns to follow:**
- `docs/examples/react-core/stage-bridge.ts`
- `packages/editor/src/canvas/CanvasHost.vue`
- `packages/editor-core/src/stage/createStage/publicTypes.ts`

**Test scenarios:**
- Happy path: initial sync calls `setNodes`, `setBindingValues`, `setCanvasConfig`, `setSnappingConfig`, `setTool`, `setSelection`, `setUiTheme` and `setUiMessages` with values from snapshot/options.
- Happy path: changing only bindingValues calls `setBindingValues` without re-calling unrelated setters.
- Happy path: changing nodes calls `setNodes`; changing materials calls `refreshMaterialDependentNodes` and the resolver returns the new material.
- Edge case: display mode sync calls `setSelection([])` and `setTool(select)` even if controller snapshot has selected ids or draw-pipe active.
- Edge case: repeated render with unchanged snapshot/options does not call stage setters again.
- Error path: sync is a no-op when stage is not ready.

**Verification:**
- Stage state remains a projection of controller snapshot and shell options, with no parallel document state inside CanvasHost.

- [ ] **Unit 4.4: Stage callbacks to controller actions**

**Goal:** Route all mutating stage callbacks through Unit 3 controller actions and enforce edit-mode guards.

**Requirements:** R4, R5, R8

**Dependencies:** Units 4.1 and 4.3. Requires Unit 3 action wrappers for stage callback actions.

**Files:**
- Modify: `packages/editor-react/src/CanvasHost.tsx`
- Test: `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`

**Approach:**
- Create stable stage callbacks that read latest controller/mode from refs to avoid stale closures without recreating stage for every snapshot.
- In edit mode:
  - `onSelectionChange` delegates to controller selection action.
  - `onNodesVisualPatch` delegates to controller visual patch action.
  - `onNodeTextPatch` delegates to controller text patch action.
  - `onPipeDrawCommit` delegates to controller pipe draw action and selects the created pipe through controller behavior.
  - `onPipeEditCommit` delegates to controller pipe edit action.
  - `onToolRequest` delegates to controller tool action.
- Outside edit mode, every mutating callback should no-op.
- Do not call raw core headless mutators from CanvasHost.
- Avoid creating update loops by letting controller notification drive the subsequent stage sync, rather than manually patching stage and controller in the same callback.

**Patterns to follow:**
- `packages/editor/src/canvas/CanvasHost.vue`
- `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`
- Unit 3 action adapter plan in `docs/plans/2026-04-28-005-feat-react-controller-hooks-unit3-plan.md`

**Test scenarios:**
- Happy path: stage selection callback in edit mode calls controller selection action and later sync applies the selected ids to stage.
- Happy path: visual patch, text patch, pipe draw, pipe edit and tool request callbacks each call the matching controller action.
- Happy path: pipe draw callback creates/selects the pipe through controller semantics and does not duplicate node factory logic in CanvasHost.
- Edge case: display and preview mode callbacks no-op for selection, visual patch, text patch, pipe draw/edit and tool request.
- Edge case: callback functions remain usable after controller snapshot changes because they read latest refs.
- Error path: controller action returning `null` for invalid pipe draw or missing target should not throw from CanvasHost.

**Verification:**
- All stage-originated mutations enter the same controller revision/subscription path as toolbar and panel mutations.

- [ ] **Unit 4.5: Material drag/drop protocol and drop-to-add behavior**

**Goal:** Add React package material dnd helpers and wire CanvasHost drop events to controller add-node-from-material behavior.

**Requirements:** R5, R6, R8

**Dependencies:** Units 4.1-4.4. Requires Unit 2 add-node-from-material action exposed through Unit 3 controller for the final drop behavior.

**Files:**
- Create: `packages/editor-react/src/utils/materialDnd.ts`
- Modify: `packages/editor-react/src/CanvasHost.tsx`
- Test: `packages/editor-react/src/__tests__/material-dnd.test.ts`
- Test: `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`

**Approach:**
- Mirror Vue dnd semantics with a React-package-owned MIME type such as `application/x-ek-editor-material`.
- `setMaterialDragPayload` writes the custom MIME type, writes `text/plain` fallback, and sets `effectAllowed = "copy"`.
- `getMaterialDragPayload` reads only the custom MIME type and returns `null` when absent or blank.
- CanvasHost `dragover` in edit mode prevents default and sets `dropEffect = "copy"` when a DataTransfer exists.
- CanvasHost `drop` in edit mode:
  - prevents default
  - reads material payload
  - requires ready stage handle
  - converts `clientX/clientY` through `stage.clientToWorldPoint`
  - calls controller add-node-from-material action with material type, world point and text fallback message
  - relies on controller action to select the created node and notify React
- In display/preview mode, dragover/drop should not allow document mutation.

**Patterns to follow:**
- `packages/editor/src/materials/dnd.ts`
- `packages/editor/src/canvas/CanvasHost.vue`
- `packages/editor/src/app/components/MaterialPanel.vue`
- MDN `DataTransfer.setData()` docs.

**Test scenarios:**
- Happy path: `setMaterialDragPayload` writes custom MIME data, `text/plain`, and copy effect; `getMaterialDragPayload` returns the material type.
- Happy path: edit-mode dragover prevents default and sets copy dropEffect.
- Happy path: edit-mode drop with a valid payload and world point calls controller add-node action with the expected material type and world coordinates.
- Edge case: missing DataTransfer, missing custom MIME type, blank material type, stage not ready, or `clientToWorldPoint` returning null all no-op without throwing.
- Edge case: display/preview mode dragover/drop does not prevent default for editing and does not call controller add-node action.
- Error path: add-node action returning `null` or failing to create a node does not call any extra selection logic from CanvasHost.

**Verification:**
- React CanvasHost can accept future MaterialPanel drags without duplicating node factory logic or bypassing controller state.

- [ ] **Unit 4.6: Public exports, example updates, and bridge test hardening**

**Goal:** Export the formal CanvasHost when appropriate, update React examples to avoid conflicting guidance, and make tests protect the bridge boundary.

**Requirements:** R1, R2, R5, R8

**Dependencies:** Units 4.1-4.5

**Files:**
- Modify: `packages/editor-react/src/index.ts`
- Modify: `docs/examples/react-core/canvas-host-like.tsx`
- Modify: `docs/examples/react-core/stage-bridge.ts`
- Test: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- Test: `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`

**Approach:**
- Export CanvasHost and material dnd helpers only if they are intended for custom shell composition. If CanvasHost remains internal, document that decision and keep `ReactEditorShell` as the public entry later.
- Public API tests should verify the chosen export surface and continue checking no Vue/Pinia dependency leakage.
- Update `docs/examples/react-core/*` comments/docs so they remain useful for `@ek-aiot/2d-editor-core` custom integration, while pointing React shell users toward `@ek-aiot/2d-editor-react` once the package UI lands.
- Avoid rewriting examples to depend on `packages/editor-react`; these examples document core-only usage and should stay framework-shell independent.
- Keep `canvas-host-stage-bridge.test.tsx` as the main behavioral contract for lifecycle/sync/callback/drop behavior.

**Patterns to follow:**
- `packages/editor-react/src/index.ts` from Unit 1/3
- `docs/integration-react.md`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`

**Test scenarios:**
- Happy path: top-level package entry exposes CanvasHost and/or material dnd helpers according to the chosen public contract.
- Happy path: examples still typecheck as core-only reference snippets and do not import React shell internals.
- Edge case: public exports do not include private stage sync helpers unless intentionally documented.
- Error path: package boundary tests fail if CanvasHost imports `vue`, `pinia`, `@ek-aiot/2d-editor`, or Vue material utilities.
- Integration: CanvasHost test covers mount -> initial sync -> callback mutation -> snapshot sync -> unmount cleanup.

**Verification:**
- The React package has a clear CanvasHost bridge contract and the old examples no longer compete with it as the recommended shell path.

## System-Wide Impact

```mermaid
flowchart TB
  Controller["Unit 3 controller"]
  CanvasHost["React CanvasHost"]
  Stage["core StageHandle"]
  Toolbar["Future toolbar"]
  MaterialPanel["Future MaterialPanel"]
  State["serializable headless state"]

  Controller --> CanvasHost
  CanvasHost --> Stage
  Stage --> CanvasHost
  CanvasHost --> Controller
  Toolbar --> Stage
  MaterialPanel --> CanvasHost
  Controller --> State
```

- **Interaction graph:** CanvasHost becomes the only React package bridge between controller state and core stage callbacks. Toolbar will use the stage handle exposed by CanvasHost; MaterialPanel will use `materialDnd` to initiate drops.
- **Error propagation:** invalid callbacks/drop payloads should no-op at CanvasHost/controller boundaries. Stage creation/export errors are not handled in Unit 4 beyond lifecycle safety; PNG errors belong to Unit 5.
- **State lifecycle risks:** `StageHandle`, ResizeObserver, RAF ids, DataTransfer and DOM events remain outside controller/headless state and must be cleaned up on unmount.
- **API surface parity:** Any public CanvasHost export becomes part of `@ek-aiot/2d-editor-react`; keep props narrow and avoid exposing testing-only injection points.
- **Integration coverage:** Unit tests should mock core `createStage` and verify the full bridge loop. Browser/playground smoke remains Unit 7 because jsdom cannot faithfully validate Konva rendering.
- **Unchanged invariants:** core remains framework-free; Vue CanvasHost behavior should not change; materials remain shell/runtime catalog data, not document export data.

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Stage callbacks bypass controller and React does not re-render | CanvasHost calls only Unit 3 controller actions for mutations; tests assert callback-to-controller wiring. |
| Stage is recreated on every snapshot/material change | Create stage once per container/options lifecycle; use refs for latest controller/materials and explicit sync setters. |
| Display/preview mode accidentally edits document | Central edit-mode guard covers callbacks and drop; sync forces selection empty and tool select outside edit mode. |
| ResizeObserver leaks after unmount | Cleanup disconnects observer, cancels pending RAF and destroys stage; tests cover unmount. |
| Material resolver captures stale catalog | Resolver reads latest materials ref and material changes call `refreshMaterialDependentNodes`. |
| Drop coordinates are wrong | Use `stage.clientToWorldPoint` with event client coordinates; no manual DOM offset math in CanvasHost. |
| CanvasHost duplicates node factory or pipe creation logic | Delegate material add and pipe actions to controller/core headless wrappers. |
| Public API grows too quickly | Export only CanvasHost/material dnd helpers if needed for composition; keep stage sync internals private. |
| jsdom tests overstate canvas behavior | Mock stage contract for unit coverage and leave real Konva interaction smoke to Unit 7 playground. |

## Documentation / Operational Notes

- This detailed plan supersedes the parent plan’s Unit 4 details where it is more specific, especially the latest-materials resolver ref, display/preview guard rules and stage sync helper boundary.
- Unit 4 should not claim the React shell is complete. The expected state after this unit is “React package has a formal CanvasHost bridge; toolbar, panels and playground still need later units.”
- If implementation finds the controller lacks a needed action for material drop or pipe commit, extend Unit 3/controller against public core exports instead of adding local document mutation code to CanvasHost.
- If React StrictMode exposes lifecycle duplication issues, fix cleanup/idempotence in CanvasHost rather than disabling StrictMode in tests.

## Sources & References

- Parent plan: `docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 3 detail plan: `docs/plans/2026-04-28-005-feat-react-controller-hooks-unit3-plan.md`
- Unit 2 detail plan: `docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`
- Origin requirements: `docs/brainstorms/react-core-first-requirements.md`
- Vue CanvasHost: `packages/editor/src/canvas/CanvasHost.vue`
- Vue material dnd: `packages/editor/src/materials/dnd.ts`
- Vue MaterialPanel: `packages/editor/src/app/components/MaterialPanel.vue`
- Core stage contract: `packages/editor-core/src/stage/createStage/publicTypes.ts`
- Core stage defaults: `packages/editor-core/src/stage/createStage/constants.ts`
- React examples: `docs/examples/react-core/canvas-host-like.tsx`,
  `docs/examples/react-core/stage-bridge.ts`
- Core bridge tests: `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`,
  `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`
- React docs: `https://react.dev/reference/react/useEffect`
- MDN docs: `https://developer.mozilla.org/en-US/docs/Web/API/DataTransfer/setData`,
  `https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver`
