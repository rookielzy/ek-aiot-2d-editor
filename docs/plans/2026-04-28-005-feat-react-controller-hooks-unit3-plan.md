---
title: "feat: Detail React editor controller and hooks unit"
type: feat
status: active
date: 2026-04-28
origin: docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md
---

# feat: Detail React editor controller and hooks unit

## Overview

本文档细化父计划 Unit 3：`React editor controller and hooks`。目标是在
`packages/editor-react` 中建立一个 React 可订阅的 editor controller，把
`@ek-aiot/2d-editor-core` 的 mutable headless state、headless actions、derived snapshot
和 React render 生命周期接起来。

Unit 3 不实现 CanvasHost、toolbar、hotkeys window listener、sidebars 或 panels。它交付的是
React shell 的状态与动作中枢：controller 持有可序列化 state，所有写操作通过 controller
action 入口调用 core headless mutator，controller 统一更新 revision、通知订阅者，并通过 hook
让 React 组件用 `useSyncExternalStore` 稳定读取 snapshot。后续 Unit 4-6 的 CanvasHost、
toolbar 和 panels 都应只依赖这个 controller，而不是直接 mutate core state。

## Problem Frame

core 当前 headless 能力以“plain object state + mutator function”为主：这很适合框架无关复用，
但 React 需要一个明确的外部 store 契约，否则组件直接调用 core mutator 后不会自动 re-render。
如果每个 React 组件自己维护 `useState` 或手动 clone state，会很快产生三类问题：

| Problem | Impact |
|---|---|
| mutable headless state 缺少订阅边界 | core action 已经改了 state，但 React UI 不知道何时重绘。 |
| toolbar、CanvasHost、panels 各自调用 core mutator | revision、document change callback、controlled/uncontrolled 语义会漂移。 |
| hotkeys 或 stage callbacks 绕过 React 通知路径 | copy/paste/delete/nudge/pipe draw 等动作可能更新 state 但 UI 保持旧 snapshot。 |

Unit 3 要把这些问题集中在一个 controller 层解决：core 继续保持框架无关；React shell 只通过
controller action 写 state；React 组件只通过 controller snapshot 读 state。

## Requirements Trace

- R1. React controller 必须只依赖 React、React DOM 类型测试环境和
  `@ek-aiot/2d-editor-core`，不得依赖 `vue` / `pinia` / `@ek-aiot/2d-editor`。
- R2. controller 内部 state 保持可序列化：`HeadlessState`、materials、bindingValues、mode
  等可以存在；Konva、DOM、Blob、timer、event listener、StageHandle 不得进入 controller state。
- R3. controller 必须提供 stable subscription contract：`subscribe` 返回 cleanup，
  `getSnapshot` 在 revision 未变化时返回同一个 snapshot object，变化后返回新 snapshot。
- R4. snapshot 至少包含 revision、headless state 读视图、mode、bindingValues、materials、
  capabilities、selection 派生信息和单选节点对应 material 派生信息。
- R5. controller action surface 必须覆盖当前 core H1/H2 actions，并为 Unit 2 下沉的 panel
  actions 留出同一包装路径，避免 React panels 复制 Pinia 业务逻辑。
- R6. `applyDocument` / `exportDocument` / `setMode` / `setBindingValues` / `setMaterials`
  等 shell 层入口必须通过 controller 通知 React，并明确 document history 与
  `onDocumentChange` 触发规则。
- R7. React context/hooks 必须使用 `useSyncExternalStore` 订阅 controller snapshot，组件
  unmount 后不再收到 listener 回调。
- R8. Unit 3 的测试要覆盖 initial snapshot、revision、subscribe/unsubscribe、document apply、
  material/runtime setter、core action dispatch、hotkey action dispatch、hook re-render 和边界导出。

## Scope Boundaries

- 不实现 `ReactEditorShell` 的最终布局；Unit 1 可能已有 placeholder，本单元只在需要时接入
  controller 创建/注入点。
- 不实现 `CanvasHost` 或 stage bridge；stage lifecycle 属于父计划 Unit 4。
- 不实现 window-level hotkeys hook；Unit 3 只提供 controller action/hotkey action dispatch
  能力，真实 listener 属于父计划 Unit 5。
- 不实现 toolbar、import/export UI、PNG download、left/right panels 或表单。
- 不把 controller 提升到 core；首版 controller 留在 React 包内。
- 不改变 `EditorDocument` schema，也不把 materials/bindingValues 写入 document export。

### Deferred to Separate Tasks

- React CanvasHost 调用 controller：父计划 Unit 4。
- Toolbar、window hotkeys、clipboard buttons、JSON/PNG UI：父计划 Unit 5。
- Material panel 和 right sidebar panels 调用 Unit 2 action wrappers：父计划 Unit 6。
- 如果 Vue 未来也需要同一 controller，再单独评估是否抽到 core headless helper。

## Context & Research

### Relevant Code and Patterns

- 父计划：`docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 1 细化计划：`docs/plans/2026-04-28-003-feat-react-package-scaffold-unit1-plan.md`
- Unit 2 细化计划：`docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`
- Origin requirements：`docs/brainstorms/react-core-first-requirements.md`
- Core headless state：`packages/editor-core/src/headless/state.ts`
- Core headless document/history/selectors：`packages/editor-core/src/headless/document.ts`,
  `packages/editor-core/src/headless/history.ts`, `packages/editor-core/src/headless/selectors.ts`
- Current core mutators：`packages/editor-core/src/headless/selection.ts`,
  `packages/editor-core/src/headless/nodesVisual.ts`,
  `packages/editor-core/src/headless/clipboard.ts`,
  `packages/editor-core/src/headless/pipes.ts`,
  `packages/editor-core/src/headless/hotkeys.ts`
- Core public exports：`packages/editor-core/src/index.ts`
- Vue store shape to mirror conceptually：`packages/editor/src/stores/editor.store.ts`
- Vue hotkeys thin wrapper：`packages/editor/src/app/composables/useGlobalHotkeys.ts`
- Vue shell and CanvasHost wiring：`packages/editor/src/app/EditorShell.vue`,
  `packages/editor/src/canvas/CanvasHost.vue`
- React reference bridge examples：`docs/examples/react-core/canvas-host-like.tsx`,
  `docs/examples/react-core/stage-bridge.ts`
- Existing React integration docs：`docs/integration-react.md`
- Current core tests for behavior expectations：`packages/editor-core/src/headless/__tests__/*`

### Local Findings

- `packages/editor-react` is planned by Unit 1 but is not yet present in the current worktree.
  Unit 3 assumes Unit 1 creates package metadata, `src/index.ts`, test config and CSS export.
- Current core headless mutators mostly return `void` and do not report whether they changed state.
  Controller notification semantics therefore need to be explicit rather than inferred.
- Unit 2 may land before or after the minimal controller. The controller can be implemented with
  currently available H1/H2 actions first, then extend the same action adapter with Unit 2 panel
  actions once those exports exist.

### External References

- React `useSyncExternalStore` official docs: `https://react.dev/reference/react/useSyncExternalStore`
- React `useEffect` official docs: `https://react.dev/reference/react/useEffect`

Context7 lookup was attempted but unavailable because `CONTEXT7_API_KEY` is not configured. The
plan therefore relies on local code patterns plus official React documentation for the external
store and effect cleanup model.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| Keep controller in `packages/editor-react`, not core | The controller is React subscription glue. Core should remain framework-free unless both Vue and React later need the same abstraction. |
| Use `useSyncExternalStore` for React reads | React documents this as the external store subscription API; it gives stable semantics for concurrent rendering and avoids ad hoc `useState` mirrors. |
| Cache snapshot object per revision | `getSnapshot` must not create a fresh object when the store has not changed, otherwise React can re-render unnecessarily or warn about unstable snapshots. |
| Expose writes only through controller actions | Direct core mutator calls would bypass revision and subscriptions. Controller actions become the only supported write path for React shell code. |
| Notify after every controller write-intent core action | Current core mutators do not return changed metadata. A consistent write-intent notification is safer than brittle deep diffing of mutable state. Controller-owned simple setters may still skip notify on same-value updates. |
| Separate document changes from UI/runtime changes | `onDocumentChange` should fire for document-affecting actions, but not for selection-only, tool-only, bindingValues, material catalog, or mode changes unless implementation intentionally documents otherwise. |
| `applyDocument` supports explicit history policy | Host-driven document replacement should clear or preserve history; user-driven JSON import should be able to checkpoint first so undo can restore the previous document. |
| Materials and bindingValues are controller/runtime state, not document state | This preserves the origin requirement that exported documents stay schema/runtime focused and do not include shell-only catalogs or live runtime values. |
| Unit 2 panel actions attach through the same adapter pattern | React panels should call controller wrappers around core exports, never copy Vue/Pinia action logic. |

## Open Questions

### Resolved During Planning

- Should the React hook subscribe to raw `HeadlessState` with `useState`? A: No. Use a controller-backed external store and `useSyncExternalStore`.
- Should Unit 3 use core `createWindowHotkeysController` directly? A: No. It mutates state internally and would bypass React notification. Unit 5 can use the core resolver, then execute actions through controller.
- Should no-op core actions be deep-compared before notification? A: No for this unit. The chosen rule is write-intent notification for controller action wrappers, because existing mutators do not expose changed flags.
- Can Unit 3 start before Unit 2? A: The minimal controller can cover existing H1/H2 actions after Unit 1. Full panel action wrappers depend on Unit 2 exports and can be added under the same adapter subunit.

### Deferred to Implementation

- Exact Unit 2 action names: import only public core exports after Unit 2 lands; do not reach into private core files.
- Whether Unit 2 adds materials directly to `HeadlessState` or exposes a companion material catalog state: controller should adapt to the final public API while keeping `EditorDocument` export clean.
- Final React shell prop names for controlled mode: Unit 3 should provide controller options and callback meta; Unit 5/7 can decide exact `ReactEditorShell` prop naming.
- Selector hook optimization: first version can expose whole snapshot; selector-based hooks can be added later if panel render performance requires it.

## Output Structure

Expected new or expanded React package files:

    packages/editor-react/src/
      controller/
        editorController.ts
        editorControllerContext.tsx
      hooks/
        useEditorController.ts
      __tests__/
        editor-controller.test.ts
        editor-controller-hooks.test.tsx

Expected modified files:

    packages/editor-react/src/index.ts
    packages/editor-react/README.md

`packages/editor-react/README.md` is optional if Unit 1 already makes clear that behavioral APIs land
later. If controller becomes public in Unit 3, document the controller/hook entry points there.

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  ReactComponents[React components]
  Hooks[useEditorController / useEditorSnapshot]
  Context[EditorControllerContext]
  Controller[Editor controller]
  Snapshot[Cached snapshot + revision]
  CoreActions[core headless mutators]
  HeadlessState[serializable HeadlessState]
  RuntimeState[mode / materials / bindingValues]

  ReactComponents --> Hooks
  Hooks --> Context
  Context --> Controller
  Hooks --> Snapshot
  Controller --> Snapshot
  Controller --> CoreActions
  CoreActions --> HeadlessState
  Controller --> RuntimeState
  HeadlessState --> Snapshot
  RuntimeState --> Snapshot
  Snapshot --> ReactComponents
```

## Implementation Units

```mermaid
flowchart TB
  U31[Unit 3.1: Controller contract]
  U32[Unit 3.2: Snapshot subscription]
  U33[Unit 3.3: Document runtime setters]
  U34[Unit 3.4: Headless action adapter]
  U35[Unit 3.5: React context hooks]
  U36[Unit 3.6: Public exports docs tests]

  U31 --> U32
  U32 --> U33
  U32 --> U34
  U33 --> U35
  U34 --> U35
  U35 --> U36
```

- [ ] **Unit 3.1: Controller public contract and state ownership**

**Goal:** Define the React controller contract, construction options, internal state ownership, and public read/write boundaries.

**Requirements:** R1, R2, R5, R6

**Dependencies:** Parent Unit 1 package scaffold. Unit 2 is not required for the minimal contract, but affects later action wrappers.

**Files:**
- Create: `packages/editor-react/src/controller/editorController.ts`
- Modify: `packages/editor-react/src/index.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**
- Add a controller factory that creates one controller instance around core `createHeadlessState`.
- Controller construction options should cover initial document/state, initial mode, initial bindingValues,
  initial materials, and an optional document-change callback.
- Keep DOM/Konva/stage concerns out of the controller. `StageHandle`, ResizeObserver, DataTransfer,
  Blob and event listeners belong to later CanvasHost/toolbar/hotkeys units.
- Expose a narrow public controller object: subscription/snapshot reads, document import/export helpers,
  runtime setters, and an action namespace for mutations.
- Treat the mutable core state as controller-owned internals. Snapshot may expose a readonly view for
  components, but React shell code should mutate only through controller actions.
- Do not import from `@ek-aiot/2d-editor`, `vue`, `pinia`, or private core subpaths.

**Patterns to follow:**
- `packages/editor-core/src/headless/state.ts`
- `packages/editor-core/src/headless/index.ts`
- `packages/editor/src/stores/editor.store.ts` for state categories, not implementation framework.
- `docs/plans/2026-04-28-003-feat-react-package-scaffold-unit1-plan.md`

**Test scenarios:**
- Happy path: creating a controller with an initial document produces a snapshot with normalized canvas,
  nodes, empty selection, default active tool, default snapping, revision `0`, and expected capabilities.
- Happy path: creating a controller with initial mode, bindingValues and materials exposes those values
  in snapshot without writing them into exported document.
- Edge case: omitted options use core defaults and do not require DOM/window at import or construction time.
- Error path: package/source imports for controller do not resolve `vue`, `pinia`, or `@ek-aiot/2d-editor`.

**Verification:**
- A React package consumer can create a controller instance without mounting React components or creating a stage.

- [ ] **Unit 3.2: Cached snapshot, revision, and subscription semantics**

**Goal:** Implement the external store mechanics that let React read controller state through a stable snapshot contract.

**Requirements:** R3, R4, R7

**Dependencies:** Unit 3.1

**Files:**
- Modify: `packages/editor-react/src/controller/editorController.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**
- Controller owns `revision`, listener set, and cached snapshot object.
- `getSnapshot` returns the cached snapshot while revision is unchanged; after notify, it rebuilds derived data once
  and returns a new snapshot object.
- Snapshot should include:
  - revision
  - readonly headless state view
  - mode
  - bindingValues
  - materials
  - capabilities from core `selectHeadlessCapabilities`
  - selected node ids
  - selected node instances
  - single selected node when exactly one node is selected
  - material resolved for the single selected node type when available
- Listener notification should copy or otherwise stabilize the listener list before iterating, so unsubscribe
  during notification cannot skip unrelated listeners.
- Keep derived snapshot values JSON-friendly where practical. Avoid putting `Map`, DOM nodes or class instances
  into snapshot.

**Patterns to follow:**
- `packages/editor-core/src/headless/selectors.ts`
- React `useSyncExternalStore` docs on cached snapshots and subscribe cleanup.

**Test scenarios:**
- Happy path: repeated `getSnapshot` calls without a state change return the same object reference.
- Happy path: after a controller action notifies, revision increments and `getSnapshot` returns a new object.
- Happy path: `subscribe` listener fires exactly once per controller notification and `unsubscribe` prevents later calls.
- Edge case: a listener that unsubscribes itself during notification does not break notification of other listeners.
- Edge case: selected ids that no longer match nodes resolve to an empty selected node list after document apply or selection normalization.
- Error path: snapshot construction must not throw when materials are empty or selected material is missing.

**Verification:**
- React has a stable external-store snapshot source that can drive renders without cloning the whole document on every read.

- [ ] **Unit 3.3: Document, mode, bindingValues, and materials lifecycle**

**Goal:** Add controller-owned setters for document replacement and shell/runtime state, with explicit history and callback behavior.

**Requirements:** R2, R4, R6

**Dependencies:** Unit 3.2

**Files:**
- Modify: `packages/editor-react/src/controller/editorController.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**
- `exportDocument` should delegate to core `exportHeadlessDocument` and return a cloned document suitable for JSON export or `onDocumentChange`.
- `applyDocument` should delegate to core `applyHeadlessDocument` and support an explicit history policy:
  - host-driven replace: clear history by default so external prop changes do not become undo entries.
  - user-driven import: allow checkpoint-before-apply so undo can restore the previous document.
  - advanced internal flow: preserve history only when caller explicitly opts in.
- `applyDocument` should clear or normalize selection through core behavior and notify subscribers.
- `setMode` should update controller runtime mode and notify only when the mode changes.
- `setBindingValues` should update runtime values and notify when the reference or accepted value changes; it must not call `onDocumentChange`.
- `setMaterials` should use Unit 2 material catalog helper if available; otherwise clone/store supplied `MaterialItem[]`
  in controller runtime state. It must not write materials into `EditorDocument`.
- Document-affecting controller methods should call the optional document-change callback with exported document and lightweight metadata. Selection/tool/runtime-only changes should not call it.

**Patterns to follow:**
- `packages/editor-core/src/headless/document.ts`
- `packages/editor-core/src/headless/history.ts`
- `packages/editor/src/app/components/EditorToolbar.vue` for JSON import/export history intent.
- `packages/editor/src/app/EditorShell.vue` for bindingValues/materials as shell props.

**Test scenarios:**
- Happy path: `exportDocument` returns a document clone; mutating the returned object does not mutate controller state.
- Happy path: applying a new document replaces canvas/nodes, clears invalid selection, notifies subscribers and updates snapshot revision.
- Happy path: applying a user-import document with checkpoint policy allows a later undo action to restore the previous exported document.
- Happy path: `setMode`, `setBindingValues`, and `setMaterials` update snapshot and notify subscribers without changing exported document.
- Edge case: calling `setMode` with the current mode or `setBindingValues` with the same accepted reference follows the documented same-value no-notify rule.
- Edge case: empty material list yields no selected material but keeps selected node information intact.
- Error path: invalid or malformed JSON text is not accepted by this layer; callers should parse with core `parseEditorDocumentJson` before `applyDocument`.

**Verification:**
- Controller can serve both uncontrolled internal shell state and future controlled document prop synchronization without mixing runtime data into exported document.

- [ ] **Unit 3.4: Headless action adapter and write notification policy**

**Goal:** Wrap core headless actions behind controller actions so every React-visible mutation flows through one notification path.

**Requirements:** R3, R5, R6, R8

**Dependencies:** Unit 3.2. Unit 2 is required for full panel action wrappers; existing H1/H2 wrappers can land before Unit 2.

**Files:**
- Modify: `packages/editor-react/src/controller/editorController.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**
- Add an internal write-intent runner that executes a core mutator, increments revision, rebuilds snapshot lazily,
  notifies subscribers, and invokes document-change callback only when the action is document-affecting.
- Wrap currently available core H1/H2 actions:
  - selection/tool: set selected ids, clear selection, set active tool
  - stage callback actions: visual patch, text patch, pipe draw commit, pipe edit commit
  - clipboard/history: copy, paste, delete, undo, redo
  - nudge/visibility: nudge selected nodes, set selected nodes visible
  - hotkey execution: execute resolved `HeadlessHotkeyAction` through controller, not through a window listener
- After Unit 2 lands, add wrappers for panel actions through public core exports only:
  - canvas/snapping setters
  - add node from material
  - device info/data bindings/runtime style
  - geometry/layer actions
  - pipe style patch
- Document the chosen notification policy in tests: core action wrappers notify on write intent, even when a
  specific mutator no-ops internally, unless the wrapper can cheaply and safely prove same-value no-op.
- Do not expose raw mutable state as the supported mutation path. Any internal escape hatch should stay private
  to the package.

**Patterns to follow:**
- `packages/editor-core/src/headless/selection.ts`
- `packages/editor-core/src/headless/nodesVisual.ts`
- `packages/editor-core/src/headless/clipboard.ts`
- `packages/editor-core/src/headless/pipes.ts`
- `packages/editor-core/src/headless/hotkeys.ts`
- Unit 2 planned public exports in `docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`

**Test scenarios:**
- Happy path: set selection, set tool, visual patch, text patch, pipe draw and pipe edit update snapshot and notify subscribers.
- Happy path: copy then paste updates clipboard/pasted nodes, capabilities and revision through controller notifications.
- Happy path: delete, undo, redo and nudge produce exported document changes and document-change callback metadata.
- Happy path: executing a resolved hotkey action through controller produces the same state mutation as calling the corresponding controller action directly.
- Edge case: a core no-op write intent follows the documented notification policy consistently.
- Edge case: action wrappers do not fire document-change callback for copy-only, selection-only, tool-only, mode-only or bindingValues-only changes.
- Error path: missing node id, invalid pipe points, unknown selected ids or disabled panel-action prerequisites should not throw from the controller.
- Integration: after Unit 2 lands, every React-needed panel action is reachable through controller wrappers without importing private core files.

**Verification:**
- Toolbar, CanvasHost and panels can share one action surface and cannot accidentally mutate headless state without React notification.

- [ ] **Unit 3.5: React context provider and hooks**

**Goal:** Provide React accessors for the controller and snapshot, using the external-store contract instead of component-local state mirrors.

**Requirements:** R1, R3, R7, R8

**Dependencies:** Units 3.1-3.4

**Files:**
- Create: `packages/editor-react/src/controller/editorControllerContext.tsx`
- Create: `packages/editor-react/src/hooks/useEditorController.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller-hooks.test.tsx`

**Approach:**
- Add a React context for `EditorController`.
- Provider should accept an existing controller instance. If it also supports creating from options, it must create only once
  per intended controller lifecycle and avoid recreating controller on every render.
- `useEditorController` should return the current controller and throw a clear error when called outside the provider.
- Add a snapshot hook in the same hook module that calls `useSyncExternalStore` with controller `subscribe` and
  `getSnapshot`. If a server snapshot fallback is needed, it should return the same current snapshot and avoid DOM access.
- Keep hook code free of stage, window keydown, ResizeObserver, download, file input or drag/drop behavior.
- If selector hooks are added, they must preserve the base whole-snapshot hook and should not become a blocker for Unit 3.

**Patterns to follow:**
- React `useSyncExternalStore` docs for external store subscription.
- React `useEffect` docs for cleanup semantics when provider-owned lifecycle effects are introduced.
- `packages/editor/src/stores/editorStoreContext.ts` for scoped store injection concept, not Vue implementation.

**Test scenarios:**
- Happy path: a test component under provider reads the initial snapshot and re-renders after a controller action.
- Happy path: `useEditorController` returns the same controller instance supplied to provider.
- Happy path: component unmount unsubscribes from controller and no longer re-renders after later notifications.
- Edge case: hook called outside provider throws the documented error.
- Edge case: provider re-render with the same controller does not reset editor state or revision.
- Error path: hook module import does not access `window`, `document`, stage or browser-only APIs at module evaluation time.

**Verification:**
- React components can consume controller state/actions through idiomatic hooks without creating parallel state stores.

- [ ] **Unit 3.6: Public exports, README notes, and controller tests as contract**

**Goal:** Make the controller/hook surface importable from the React package and document the boundary for later units.

**Requirements:** R1, R7, R8

**Dependencies:** Units 3.1-3.5

**Files:**
- Modify: `packages/editor-react/src/index.ts`
- Modify: `packages/editor-react/README.md`
- Test: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller.test.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller-hooks.test.tsx`

**Approach:**
- Export the controller factory, controller types, provider and hooks from the package entry only if they are intended
  public API for composed/custom React shells.
- Keep internal helper functions private. Avoid exporting partial implementation details just because tests use them.
- Update README to explain that Unit 3 provides controller/hooks, while full shell UI still depends on Units 4-6.
- Public API tests should prove top-level imports work and dependency boundaries remain Vue/Pinia-free.
- If Unit 1 used placeholder `ReactEditorShell`, do not claim it is fully functional after Unit 3 unless it actually creates
  and provides controller in a minimal documented way.

**Patterns to follow:**
- `packages/editor-react/src/index.ts` from Unit 1
- `packages/editor-core/src/headless/__tests__/headless-public-api.test.ts`
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`

**Test scenarios:**
- Happy path: top-level React package entry exports controller factory, provider and hooks that are intentionally public.
- Happy path: public API import test can create a controller and read snapshot without mounting a stage.
- Edge case: package entry does not export internal action runner, listener set, snapshot builder or private mutable state helpers.
- Edge case: boundary test still rejects `vue`, `pinia`, and `@ek-aiot/2d-editor` dependencies/imports.
- Error path: README must not state that toolbar, CanvasHost, panels or full React editor UX are complete after Unit 3.

**Verification:**
- Unit 3 leaves a stable, documented controller/hook contract for Unit 4-6 to consume.

## System-Wide Impact

```mermaid
flowchart TB
  Core["@ek-aiot/2d-editor-core"]
  Controller["React controller"]
  Hooks["React hooks/context"]
  CanvasHost["Future CanvasHost"]
  Toolbar["Future toolbar/hotkeys"]
  Panels["Future panels"]
  ReactShell["Future ReactEditorShell"]

  Core --> Controller
  Controller --> Hooks
  Hooks --> CanvasHost
  Hooks --> Toolbar
  Hooks --> Panels
  CanvasHost --> ReactShell
  Toolbar --> ReactShell
  Panels --> ReactShell
```

- **Interaction graph:** future CanvasHost, toolbar and panels should all read from hooks and write through controller actions.
- **Error propagation:** controller should no-op or surface predictable callback metadata for normal invalid editor actions; JSON parse errors stay outside controller and use core codec before document apply.
- **State lifecycle risks:** listener cleanup, revision increments and snapshot caching become the primary correctness boundary for React renders.
- **API surface parity:** controller wrappers must use public core exports. Unit 2 action names become part of the controller action surface once exposed.
- **Integration coverage:** controller unit tests prove pure action/render notification behavior; hook tests prove React subscription; later CanvasHost/toolbar/panel tests prove cross-layer integration.
- **Unchanged invariants:** core remains Vue/Pinia-free and framework-agnostic; React package does not depend on Vue shell; `EditorDocument` export excludes materials and bindingValues.

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| React renders stale UI after mutable core action | All shell writes go through controller actions that increment revision and notify subscribers. |
| `getSnapshot` creates a new object every call | Cache snapshot per revision and test object identity between unchanged reads. |
| Controller over-notifies on core no-op actions | Document write-intent notification policy and keep same-value suppression only where controller can prove it cheaply. |
| Controlled document callback loops | Separate host-driven `applyDocument` from user-driven document-changing actions and include callback metadata so React shell can avoid echo loops. |
| Unit 2 action names drift while Unit 3 is implemented | Build H1/H2 wrappers first; add panel wrappers only through Unit 2 public exports after they land. |
| Consumers mutate snapshot state directly | Type snapshot state as readonly and document controller actions as the supported write path; exported document remains cloned. |
| Hook/provider recreates controller during parent render | Provider should accept a stable controller or create once per lifecycle, with tests guarding state reset. |
| Materials or bindingValues accidentally enter exported document | Tests assert document export excludes runtime/material catalog state after setter calls. |
| React package accidentally imports Vue shell | Public API and boundary tests continue checking no `vue` / `pinia` / `@ek-aiot/2d-editor` imports. |

## Documentation / Operational Notes

- This detailed plan supersedes the parent plan’s Unit 3 details where it is more specific, especially the explicit
  write-intent notification policy and split between minimal H1/H2 wrappers and Unit 2 panel wrappers.
- Unit 3 should not mark React full shell usable. The expected user-facing state is “controller/hooks exist; CanvasHost,
  toolbar and panels still need later units.”
- If implementation discovers that precise no-op suppression is required for performance, prefer adding mutation result
  metadata to core actions in a separate plan rather than adding expensive document-wide deep comparisons inside the controller.
- If the React package decides not to expose controller publicly, still keep internal hook/controller tests as package
  contract for later units and update README accordingly.

## Sources & References

- Parent plan: `docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 1 detail plan: `docs/plans/2026-04-28-003-feat-react-package-scaffold-unit1-plan.md`
- Unit 2 detail plan: `docs/plans/2026-04-28-004-feat-core-headless-action-parity-unit2-plan.md`
- Origin requirements: `docs/brainstorms/react-core-first-requirements.md`
- Core headless code: `packages/editor-core/src/headless/*`
- Core public API: `packages/editor-core/src/index.ts`
- Vue store and shell patterns: `packages/editor/src/stores/editor.store.ts`,
  `packages/editor/src/app/EditorShell.vue`, `packages/editor/src/canvas/CanvasHost.vue`
- React reference examples: `docs/examples/react-core/canvas-host-like.tsx`,
  `docs/examples/react-core/stage-bridge.ts`
- React docs: `https://react.dev/reference/react/useSyncExternalStore`,
  `https://react.dev/reference/react/useEffect`
