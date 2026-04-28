---
title: "feat: Detail core headless action parity unit"
type: feat
status: active
date: 2026-04-28
origin: docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md
---

# feat: Detail core headless action parity unit

## Overview

本文档细化父计划 Unit 2：`Core headless action parity for shell panels`。目标是把右侧面板、物料面板和 toolbar 会调用的纯业务 actions 从 Vue/Pinia store 中抽到 `@ek-aiot/2d-editor-core` 的 headless 层，让 Vue shell 和后续 React shell 共用同一套状态修改语义。

Unit 2 不做 React UI，不做 controller，也不改 stage 行为。它只处理“可序列化 editor state + schema types + history/selection 规则”的业务逻辑：canvas/snapping、material-driven node creation、device info、data bindings、runtime visual rules、align/distribute/match size、layer reorder、pipe style 等。

## Problem Frame

core 目前已经有 headless H1/H2 能力：document roundtrip、history、selection、clipboard、hotkeys、基础 visual patch、text patch、pipe draw/edit commit。React shell 要补右侧属性面板时，还会需要大量目前只存在于 `packages/editor/src/stores/editor/actions/*` 的 Pinia actions。

如果 React 侧直接复制这些 Pinia actions，会产生两套业务规则：输入 clamp、history checkpoint、selection 收敛、binding normalize、runtime rule normalize、pipe flow style normalize 都可能漂移。Unit 2 要先把这些纯逻辑沉到 core，再让 Vue store 保持薄包装或至少被 parity tests 约束，后续 React controller 才能安全调用 core headless。

## Requirements Trace

- R1. core headless 覆盖 React/Vue shell panels 所需的纯业务 mutators，不依赖 Vue、Pinia、DOM 或 Konva。
- R2. 新增 headless actions 复用现有 `HeadlessState` / document normalizers / history checkpoint 语义，保持 state 可序列化。
- R3. material catalog 可以作为 headless serializable state 或 action 输入使用，但 core 不内置 material assets，也不导出内置物料。
- R4. canvas setters 保持当前 Vue 行为：canvas 变更写入 history 且使用 `mergeKey = "canvas"`；snapping 变更不写入 document history。
- R5. node/business actions 覆盖 add node from material、device info、data binding add/patch/remove、runtime visual rule add/patch/remove。
- R6. geometry/layer actions 覆盖 align、distribute、match size、bring/send front/back/forward/backward，并保持无效 selection no-op。
- R7. pipe actions 覆盖 pipe style patch（dashed、cornerRadius、arrows、flow binding/values/speed），并保留已有 pipe draw/edit commit 行为。
- R8. Vue store actions 改为调用 core headless 或保持 parity tests 证明等价，确保 Vue playground 行为不回退。
- R9. core public exports 和 tests 能证明新的 panel actions 成为稳定可复用 API。

## Scope Boundaries

- 不实现 React controller、hooks、CanvasHost、toolbar、sidebars 或 panels。
- 不改变 `EditorDocument` schema，不把 materials 写入 `EditorDocument` export/import。
- 不把 `packages/editor/src/materials/assets/**` 或 `createBuiltinMaterials()` 下沉到 core。
- 不改 stage create/update/render 行为。
- 不引入系统剪贴板；clipboard 已由 core H2 覆盖。
- 不重构 Vue UI 组件结构；只允许 Vue store actions 层变薄。

### Deferred to Separate Tasks

- React controller 调用这些 headless actions：父计划 Unit 3。
- React CanvasHost bridge：父计划 Unit 4。
- React toolbar/hotkeys/export：父计划 Unit 5。
- React sidebars/panels：父计划 Unit 6。
- 将 Vue store 所有历史 H1/H2 重复逻辑彻底清理为 core wrapper：可在本 Unit opportunistically 完成，但不是阻塞目标；至少本 Unit 新下沉的 actions 必须被 wrapper 或 parity tests 覆盖。

## Context & Research

### Relevant Code and Patterns

- 父计划：`docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 1 细化计划：`docs/plans/2026-04-28-003-feat-react-package-scaffold-unit1-plan.md`
- Origin requirements：`docs/brainstorms/react-core-first-requirements.md`
- Core headless entry：`packages/editor-core/src/headless/index.ts`
- Core headless state/document/history：`packages/editor-core/src/headless/state.ts`, `packages/editor-core/src/headless/document.ts`, `packages/editor-core/src/headless/history.ts`
- Core existing mutators：`packages/editor-core/src/headless/selection.ts`, `packages/editor-core/src/headless/nodesVisual.ts`, `packages/editor-core/src/headless/clipboard.ts`, `packages/editor-core/src/headless/pipes.ts`, `packages/editor-core/src/headless/hotkeys.ts`
- Vue store actions source of truth：`packages/editor/src/stores/editor/actions/*`
- Vue helper logic to move/reuse：`packages/editor/src/stores/editor/factories.ts`, `packages/editor/src/stores/editor/normalize.ts`, `packages/editor/src/stores/editor/geometryOps.ts`, `packages/editor/src/stores/editor/layerOps.ts`, `packages/editor/src/stores/editor/equality.ts`
- Current core tests：`packages/editor-core/src/headless/__tests__/*`
- Current editor boundary tests：`packages/editor/src/__tests__/editor-core-type-identity.test.ts`, `packages/editor/src/__tests__/editor-thin-reexport-contract.test.ts`

### Existing Coverage Summary

- Already in core: document apply/export, history, selection, active tool, visual patch, text patch, pipe draw/edit commit, clipboard, hotkeys, capability selectors.
- Missing or incomplete in core: materials catalog helpers, node factory from `MaterialItem`, canvas setters, snapping setters, device info patch, data binding actions, runtime visual rule actions, align/distribute/match size helpers, layer reorder helpers, pipe style patch.
- Duplicated between Vue and core: `patchNodesVisual`, `patchNodeText`, pipe draw/edit commit, history, selection, clipboard. Unit 2 should avoid adding more duplication.

### External References

- No external framework research is needed for this unit. The implementation is repo-internal TypeScript logic and should follow existing core/headless patterns.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| Use characterization-first extraction | Pinia actions already define behavior; tests should lock current document outputs before moving logic. |
| Keep core mutators state-in/state-out and framework-free | Matches existing `clipboard.ts`, `nodesVisual.ts`, `pipes.ts`; React controller can subscribe around these mutators later. |
| Add materials as serializable headless catalog state, not document state | Vue store already keeps `materials`; React panels need the same lookup. Materials should not be exported as `EditorDocument` and should not include built-in assets in core. |
| Prefer shared helper modules over copying helper logic | `geometryOps`, `layerOps`, equality, clamp and factories should move or be mirrored into core to avoid drift. |
| Preserve existing history semantics exactly | Canvas uses merge key, visual patches use `nodesVisual`, snapping has no history, most discrete panel changes use no merge key. |
| Keep Vue actions names stable | Existing Vue UI calls should not change; actions can become thin wrappers around core functions. |
| Public core exports should be grouped by capability | Future React controller should import from top-level core without reaching into private files. |

## Open Questions

### Resolved During Planning

- Should Unit 2 add React UI? A: No. It only prepares headless mutators and Vue parity.
- Should core include built-in material assets? A: No. It may handle `MaterialItem[]` data and node creation from a supplied material catalog, but assets stay in shell packages.
- Should materials be part of `EditorDocument`? A: No. Keep materials as shell/headless catalog state separate from document import/export.
- Should existing H1/H2 duplicated Vue actions be fully migrated now? A: Only if low risk while touching adjacent files. The required outcome is that newly extracted panel actions do not create new drift.

### Deferred to Implementation

- Exact public action names: use clear names aligned with existing store action names, but final naming can adapt if collisions with current exports require suffixes.
- Whether helper modules are moved from editor to core or re-created in core first: choose the path that minimizes churn and keeps editor imports clean.
- Whether `HeadlessState` is extended directly with `materials` or a separate `HeadlessMaterialsState` interface is composed into controller/store state: the preferred direction is direct serializable catalog support, but implementation may use composition if it reduces breakage.

## Output Structure

Expected new or expanded core modules:

    packages/editor-core/src/headless/
      canvas.ts
      materials.ts
      node.ts
      geometry.ts
      layer.ts
      dataBinding.ts
      runtimeStyle.ts
      pipeStyle.ts
      equality.ts

Expected tests:

    packages/editor-core/src/headless/__tests__/
      canvas-and-snapping-actions.test.ts
      material-node-actions.test.ts
      node-business-actions.test.ts
      geometry-layer-actions.test.ts
      pipe-style-actions.test.ts
      headless-panel-public-api.test.ts

    packages/editor/src/__tests__/
      editor-store-headless-panel-parity.test.ts

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  VueActions[Vue store actions]
  Characterization[Characterization tests]
  CoreHeadless[Core headless panel actions]
  CoreTests[Core headless tests]
  VueWrappers[Vue thin wrappers]
  ReactController[Future React controller]

  VueActions --> Characterization
  Characterization --> CoreHeadless
  CoreHeadless --> CoreTests
  CoreHeadless --> VueWrappers
  CoreHeadless --> ReactController
  VueWrappers --> Characterization
```

## Implementation Units

- [ ] **Unit 2.1: Parity inventory and characterization harness**

**Goal:** 建立迁移清单和 characterization 测试框架，先锁住当前 Vue store actions 的 observable behavior。

**Requirements:** R1, R2, R8

**Dependencies:** None

**Files:**
- Create: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`
- Read: `packages/editor/src/stores/editor/actions/*`
- Read: `packages/editor/src/stores/editor/factories.ts`
- Read: `packages/editor/src/stores/editor/normalize.ts`
- Read: `packages/editor/src/stores/editor/geometryOps.ts`
- Read: `packages/editor/src/stores/editor/layerOps.ts`
- Read: `packages/editor/src/__tests__/test-setup.ts`

**Approach:**
- Build a parity matrix from current Pinia actions grouped by domain: canvas/snapping, materials/node creation, device/data binding/runtime style, geometry/layer, pipe style.
- Add an editor package test harness that can instantiate a Pinia editor store, seed deterministic nodes/materials, execute actions, and compare exported documents or state slices.
- Use stable assertions around document/state outcomes rather than implementation details.
- Use deterministic stubs for `crypto.randomUUID` where IDs are asserted.
- Record which actions are already in core and should not be re-extracted.

**Execution note:** Characterization-first. Add enough tests before moving logic so behavior changes are visible during extraction.

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/*`
- `packages/editor/src/__tests__/test-setup.ts`
- `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`

**Test scenarios:**
- Happy path: seeded store action creates the expected document/state snapshot for at least one action in each domain.
- Happy path: repeated no-op actions leave state and history unchanged.
- Edge case: invalid selection/node id/material id cases no-op without throwing.
- Integration: after later units wrap Vue actions around core, the same characterization tests still pass.

**Verification:**
- There is a clear action-by-action migration checklist and a repeatable parity test harness before core extraction begins.

- [ ] **Unit 2.2: Shared headless materials and node factory primitives**

**Goal:** Add framework-free material catalog and node factory primitives needed by material panel drop and future React controller.

**Requirements:** R1, R2, R3, R5

**Dependencies:** Unit 2.1

**Files:**
- Create or modify: `packages/editor-core/src/headless/materials.ts`
- Create or modify: `packages/editor-core/src/headless/node.ts`
- Modify: `packages/editor-core/src/headless/state.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Test: `packages/editor-core/src/headless/__tests__/material-node-actions.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-panel-public-api.test.ts`
- Modify: `packages/editor/src/stores/editor/actions/materials.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/node.actions.ts`

**Approach:**
- Add serializable material catalog support that can clone/set `MaterialItem[]` without importing built-in assets.
- Add `createDefaultDataBindingItem` and `createNodeFromMaterial` equivalents in core, using existing schema defaults and core `normalizeDataBindingItem`.
- Implement add-node-from-material mutator using current Vue semantics: finite drop point, material lookup by type, max zIndex + 1, drop centered around material dimensions, text fallback for text nodes, history checkpoint with no merge key, return created id.
- Keep `addDemoNode` out of required core scope unless React panels need it; demo-only behavior should not block parity.
- Ensure `exportHeadlessDocument` still excludes materials.

**Patterns to follow:**
- `packages/editor/src/stores/editor/factories.ts`
- `packages/editor/src/stores/editor/actions/materials.actions.ts`
- `packages/editor/src/stores/editor/actions/node.actions.ts`
- `packages/editor-core/src/headless/document.ts`

**Test scenarios:**
- Happy path: setting materials clones input so later caller mutation does not mutate state.
- Happy path: adding a rect material at world point creates a node centered at that point with expected size, zIndex and unbound business data.
- Happy path: adding `text_multi` uses the supplied multi-line text fallback.
- Edge case: unknown material type, non-finite drop coordinates, empty material catalog return `null` and do not checkpoint history.
- Integration: Vue `addNodeFromMaterial` wrapper and core action produce equivalent exported document for the same material/drop input.

**Verification:**
- Core can create nodes from supplied `MaterialItem` data without pulling in built-in material assets or Vue helpers.

- [ ] **Unit 2.3: Canvas and snapping headless actions**

**Goal:** Move canvas and snapping setters into core headless while preserving current history and clamp behavior.

**Requirements:** R1, R2, R4, R8

**Dependencies:** Unit 2.1

**Files:**
- Create or modify: `packages/editor-core/src/headless/canvas.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify: `packages/editor/src/stores/editor/actions/canvas.actions.ts`
- Test: `packages/editor-core/src/headless/__tests__/canvas-and-snapping-actions.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**
- Extract setters for canvas size mode, fixed size, background color, grid enabled/size/color/opacity/stroke width.
- Extract snapping enabled and threshold setters.
- Preserve clamp ranges: fixed canvas `1..16384`, grid size `4..512`, grid opacity `0..1`, grid stroke width `1..8`, snapping threshold `1..32`.
- Preserve history semantics: canvas changes checkpoint with `mergeKey = "canvas"`; snapping changes do not checkpoint because snapping is UI/editor state, not exported document state.
- Ensure invalid numbers no-op and same-value updates no-op.

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/canvas.actions.ts`
- `packages/editor-core/src/headless/history.ts`
- `packages/editor-core/src/headless/state.ts`

**Test scenarios:**
- Happy path: changing fixed size clamps floats/large values and records a canvas history checkpoint.
- Happy path: grid opacity clamps below 0 and above 1.
- Happy path: snapping enabled/threshold updates state without adding to history past.
- Edge case: non-finite width/height/grid size/snapping threshold no-op.
- Error path: repeated same-value updates no-op and do not clear redo history.
- Integration: Vue wrapper and core action produce equivalent canvas/snapping state for the same input sequence.

**Verification:**
- React/Vue panels can edit canvas and snapping through core headless without behavior drift.

- [ ] **Unit 2.4: Node business and data binding actions**

**Goal:** Move node device info and data binding actions into core headless for right sidebar business panels.

**Requirements:** R1, R2, R5, R8

**Dependencies:** Unit 2.1, Unit 2.2

**Files:**
- Create or modify: `packages/editor-core/src/headless/node.ts`
- Create or modify: `packages/editor-core/src/headless/dataBinding.ts`
- Create or modify: `packages/editor-core/src/headless/equality.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify: `packages/editor/src/stores/editor/actions/node.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/dataBinding.actions.ts`
- Test: `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**
- Extract `patchNodeDeviceInfo` using core `normalizeDeviceInfo`; preserve trim/unbind semantics and no-op if normalized value equals previous.
- Extract `addNodeDataBinding` using core default binding factory and return created binding id.
- Extract `patchNodeDataBinding` using core `normalizeDataBindingItem` and shared equality comparison.
- Extract `removeNodeDataBinding`, preserving no-op when binding id is missing.
- Preserve history semantics: each actual mutation checkpoints with no merge key.
- Keep all actions no-op for missing node ids.

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/node.actions.ts`
- `packages/editor/src/stores/editor/actions/dataBinding.actions.ts`
- `packages/editor/src/stores/editor/equality.ts`
- `packages/editor-core/src/headless/document.ts`

**Test scenarios:**
- Happy path: patching device id/name normalizes whitespace and marks node bound.
- Happy path: blank device id normalizes to unbound when supported by the action path.
- Happy path: adding a binding creates default relative visual and format values, returns id, and checkpoints history.
- Happy path: patching binding clamps precision/font size, validates fill/align, trims strings and preserves id.
- Edge case: missing node id or missing binding id no-op without history.
- Error path: patching a binding to the same normalized value no-ops.
- Integration: Vue wrappers produce equivalent exported document and history length for add/patch/remove binding sequences.

**Verification:**
- Right sidebar business/data binding panels can mutate nodes through core headless actions.

- [ ] **Unit 2.5: Runtime visual rule actions**

**Goal:** Move runtime visual rule add/patch/remove actions into core headless for color/blink/weakening/visibility rule panels.

**Requirements:** R1, R2, R5, R8

**Dependencies:** Unit 2.1, Unit 2.4

**Files:**
- Create or modify: `packages/editor-core/src/headless/runtimeStyle.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify: `packages/editor/src/stores/editor/actions/runtimeStyle.actions.ts`
- Test: `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**
- Extract add visual rule logic for targets `fill`, `stroke`, `opacity`, `blink`, and `visible`.
- Preserve existing behavior where adding a rule for a target that already exists returns the existing id without mutation.
- Extract patch visual rule using core `normalizeRuntimeStyle`, including mode-specific case normalization and unchanged detection.
- Extract remove visual rule, clearing `runtimeStyle` to `undefined` when no rules remain.
- Preserve history semantics: actual add/patch/remove mutations checkpoint with no merge key.
- Avoid introducing UI-specific names such as “weakening” into core action names; core should talk in schema terms.

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/runtimeStyle.actions.ts`
- `packages/editor-core/src/headless/document.ts`
- `packages/editor-core/src/types/schema.ts`

**Test scenarios:**
- Happy path: adding each target creates an enum rule with empty `propertyId` and empty cases.
- Happy path: adding duplicate target returns existing id and does not checkpoint history.
- Happy path: patching enum/boolean/threshold rule normalizes property id and cases according to target value type.
- Edge case: invalid hex color, non-finite numeric case values, invalid threshold bounds are normalized/dropped consistently.
- Error path: missing node id or rule id no-op.
- Integration: Vue wrapper and core action produce equivalent runtimeStyle for add/patch/remove sequences.

**Verification:**
- Runtime visual rule panels can rely on core headless for all rule lifecycle mutations.

- [ ] **Unit 2.6: Geometry alignment, distribution, match size, and layer actions**

**Goal:** Move geometry helper algorithms and layer reorder actions into core headless for multi-selection panels.

**Requirements:** R1, R2, R6, R8

**Dependencies:** Unit 2.1

**Files:**
- Create or modify: `packages/editor-core/src/headless/geometry.ts`
- Create or modify: `packages/editor-core/src/headless/layer.ts`
- Modify: `packages/editor-core/src/headless/nodesVisual.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify: `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/layer.actions.ts`
- Test: `packages/editor-core/src/headless/__tests__/geometry-layer-actions.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**
- Move or recreate `buildAlignPatches`, `buildDistributePatches`, and `buildMatchSizePatches` in core.
- Move or recreate layer helpers: ordered items, front/back reorder, forward/backward step move, normalized zIndex patches.
- Add mutators that derive patches from `state.nodes` + `state.selectedNodeIds` and apply them through core `patchNodesVisual` or dedicated layer patch logic.
- Preserve keep-ratio behavior in match size by resolving render type from supplied materials/fallback render type.
- Preserve no-op thresholds: align requires 2 selected valid nodes, distribute requires 3, match size requires 2, layer requires non-empty effective selection.
- Preserve history semantics: geometry visual changes merge through `nodesVisual`; layer reorder uses no merge key.

**Patterns to follow:**
- `packages/editor/src/stores/editor/geometryOps.ts`
- `packages/editor/src/stores/editor/layerOps.ts`
- `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- `packages/editor/src/stores/editor/actions/layer.actions.ts`
- `packages/editor-core/src/headless/nodesVisual.ts`
- `packages/editor-core/src/utils/render.ts`

**Test scenarios:**
- Happy path: align left/top/center adjusts only selected valid nodes.
- Happy path: horizontal/vertical distribute sorts by current position and store order tie-breaks.
- Happy path: match width/height/both uses max selected dimensions and preserves aspect ratio for render types that require it.
- Happy path: bring/send front/back and forward/backward produce normalized zIndex patches.
- Edge case: duplicate selected ids, missing ids, invalid node dimensions and too-small selection no-op.
- Error path: layer action with already-normalized order no-ops without history.
- Integration: Vue wrapper and core action produce equivalent nodes for geometry/layer sequences.

**Verification:**
- Multi-selection panels can call core headless geometry/layer actions with predictable history and selection behavior.

- [ ] **Unit 2.7: Pipe style headless actions**

**Goal:** Move pipe geometry style patching into core headless while reusing existing pipe draw/edit commit logic.

**Requirements:** R1, R2, R7, R8

**Dependencies:** Unit 2.1

**Files:**
- Create or modify: `packages/editor-core/src/headless/pipeStyle.ts`
- Modify: `packages/editor-core/src/headless/pipes.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify: `packages/editor/src/stores/editor/actions/pipe.actions.ts`
- Test: `packages/editor-core/src/headless/__tests__/pipe-style-actions.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**
- Extract `patchPipeGeometryStyle` behavior from Vue store into core.
- Preserve normalization:
  - `cornerRadius` becomes `0` or `1` based on positive value.
  - flow binding keys trim to `undefined` when blank.
  - flow active/reverse values drop blank strings and non-finite numbers.
  - `flowSpeedMode` only keeps `"value"`; other values clear it.
  - `flowSpeed` clamps to `0..2000` when finite, otherwise clears.
  - dashed/arrows/flow enabled update only when boolean.
- Preserve no-op for missing node id, non-pipe node, missing pipe geometry, unchanged patch.
- Keep existing `addPipeFromWorldPoints` / `patchPipeFromWorldPoints` tests intact.

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/pipe.actions.ts`
- `packages/editor-core/src/headless/pipes.ts`
- `packages/editor-core/src/types/schema.ts`

**Test scenarios:**
- Happy path: patching dashed, arrows and corner radius updates pipe geometry and checkpoints history.
- Happy path: patching flow binding values trims/drops invalid entries and stores normalized arrays.
- Happy path: patching flow speed mode/value/binding key normalizes each field independently.
- Edge case: non-pipe node and invalid points/style values no-op where appropriate.
- Error path: repeated patch with already-normalized values no-ops and does not add history.
- Integration: Vue wrapper and core action produce equivalent pipe geometry for a mixed style patch.

**Verification:**
- Pipe style panel can call core headless action for all pipe styling controls.

- [ ] **Unit 2.8: Vue store wrappers and public export parity**

**Goal:** Wire newly extracted core actions into Vue store actions and expose public core API for future React controller use.

**Requirements:** R1, R8, R9

**Dependencies:** Units 2.2-2.7

**Files:**
- Modify: `packages/editor/src/stores/editor/actions/canvas.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/materials.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/node.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/layer.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/dataBinding.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/runtimeStyle.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/pipe.actions.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-panel-public-api.test.ts`
- Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`
- Test: `packages/editor/src/__tests__/editor-thin-reexport-contract.test.ts`
- Test: `packages/editor/src/__tests__/editor-core-type-identity.test.ts`

**Approach:**
- Import newly extracted core actions into Vue store action files with aliases and delegate using structural state compatibility.
- Keep Vue action method names and return values unchanged.
- Update core top-level exports for all panel actions and supporting public types that React controller will need.
- Keep helper functions private unless they are useful public contract for React/controller tests.
- Update tests to confirm editor package still reuses core type identity and does not reintroduce duplicate schema types.
- If a Vue action cannot safely delegate due to missing state shape, add parity tests and record the wrapper as a deferred cleanup item.

**Patterns to follow:**
- `packages/editor/src/__tests__/editor-thin-reexport-contract.test.ts`
- `packages/editor/src/__tests__/editor-core-type-identity.test.ts`
- `packages/editor-core/src/headless/__tests__/headless-h2-public-api.test.ts`
- `packages/editor/src/app/composables/useGlobalHotkeys.ts` as an example of Vue shell using core resolver.

**Test scenarios:**
- Happy path: every new panel action is exported from core top-level API.
- Happy path: Vue action wrappers preserve method names, return ids/null where expected, and pass parity snapshots.
- Edge case: no Vue/Pinia imports appear in `packages/editor-core/src/headless/**`.
- Error path: public API test fails if a React-needed action is only available through private subpath imports.
- Integration: editor package type identity remains core-backed after action extraction.

**Verification:**
- Unit 2 leaves core as the single reusable source for panel business actions, and Vue behavior remains compatible.

## System-Wide Impact

- **Interaction graph:** Vue store actions and future React controller actions will both call core headless mutators; stage callbacks continue using existing visual/text/pipe commit mutators.
- **Error propagation:** Headless mutators should generally no-op for invalid user inputs instead of throwing, matching current Pinia action behavior.
- **State lifecycle risks:** History checkpoint semantics are the highest-risk area; each action must preserve merge/no-merge behavior and redo clearing behavior.
- **API surface parity:** New core exports become public API for React shell. Names and types should be intentionally chosen and covered by tests.
- **Integration coverage:** Core unit tests prove pure logic; editor parity tests prove Vue wrapper behavior; playground smoke remains a later verification layer.
- **Unchanged invariants:** `EditorDocument` schemaVersion remains `1`; core stays Vue/Pinia/DOM/Konva-free at headless layer; built-in material assets stay in shell package.

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Behavior drift while moving Pinia actions | Characterization-first tests and editor-store parity snapshots before/after extraction. |
| History semantics accidentally change | Each unit explicitly tests history count, merge key behavior, redo clearing, and no-op history behavior. |
| Core starts depending on shell-only assets or i18n | Material actions accept data/fallback strings; core does not import `packages/editor/src/materials` or `i18n/messages`. |
| HeadlessState expansion breaks existing tests | Add materials/catalog support carefully and ensure document export/import excludes it; update `createHeadlessState` tests. |
| Too many helpers become public API | Export only action functions/types needed by React controller; keep algorithm helpers private unless tests require public contract. |
| Vue wrapper aliases become confusing | Keep Vue method names stable and alias imported core functions locally to avoid recursive self-calls. |
| Geometry/layer actions mishandle stale selection | Reuse selection filtering patterns and add duplicate/missing selection edge cases. |
| Pipe style normalization loses fields | Test mixed patches covering all pipe flow fields and unchanged-patch no-op behavior. |

## Documentation / Operational Notes

- Update parent plan checkboxes only after implementation starts; this detailed plan is a planning artifact, not progress state.
- If implementation finds a product-level difference between Vue behavior and desired React behavior, do not silently change core behavior in Unit 2. Record it and route through `ce:brainstorm` or a follow-up plan.
- If action extraction grows too large, split implementation PRs along the units above: materials/node, canvas/snapping, business/runtime, geometry/layer, pipe style, Vue wrappers.

## Sources & References

- Parent plan: `docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 1 detail plan: `docs/plans/2026-04-28-003-feat-react-package-scaffold-unit1-plan.md`
- Origin requirements: `docs/brainstorms/react-core-first-requirements.md`
- Core headless code: `packages/editor-core/src/headless/*`
- Vue store actions: `packages/editor/src/stores/editor/actions/*`
- Vue store helpers: `packages/editor/src/stores/editor/factories.ts`, `packages/editor/src/stores/editor/normalize.ts`, `packages/editor/src/stores/editor/geometryOps.ts`, `packages/editor/src/stores/editor/layerOps.ts`, `packages/editor/src/stores/editor/equality.ts`
- Core tests: `packages/editor-core/src/headless/__tests__/*`
- Editor tests: `packages/editor/src/__tests__/*`
