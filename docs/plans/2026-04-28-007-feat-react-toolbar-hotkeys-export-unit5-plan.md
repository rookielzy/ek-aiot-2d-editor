---
title: "feat: Detail React toolbar hotkeys export unit"
type: feat
status: active
date: 2026-04-28
origin: docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md
---

# feat: Detail React toolbar hotkeys export unit

## Overview

本文档细化父计划 Unit 5：`Toolbar, hotkeys, clipboard, import/export, and PNG`。目标是让
`packages/editor-react` 从“有 controller 和 CanvasHost 的底层桥接”进入“React 项目可以日常使用的
编辑器壳层”：具备顶部工具栏、编辑快捷键、内部 clipboard 入口、JSON 导入导出、PNG 导出和基础视图
控制。

Unit 5 依赖 Unit 3 的 React controller/hooks 和 Unit 4 的 CanvasHost/`StageHandle` bridge。它不
再直接调用 core mutator 或 stage internals，而是把用户操作分流到两个稳定边界：编辑类操作通过
controller action 通知 React render；视图和 PNG 操作通过 `StageHandle` ref 调用 core stage API。

## Problem Frame

前序 Unit 3/4 可以让 React 侧拥有 headless state、订阅模型和画布生命周期，但用户仍缺少编辑器产品
日常入口：无法点击工具切换、无法用快捷键复制粘贴/撤销重做/删除/微调、无法导入导出文档，也无法从
React 壳层触发 PNG 导出。

Unit 5 需要解决这些问题：

| Problem | Impact |
|---|---|
| controller/stage 能力没有 UI 入口 | React 使用方仍需要自己写 toolbar glue code，行为容易偏离 Vue shell。 |
| hotkeys 如果调用 core `createWindowHotkeysController` | core 会直接 mutate state，绕过 React controller revision/subscription。 |
| JSON/PNG 依赖浏览器 API 和 stage readiness | 错误处理不集中时会导致无反馈、对象 URL 泄漏或异常中断当前编辑状态。 |
| readonly/display 模式边界分散 | 非编辑模式可能误触发 copy/paste/delete/nudge 等编辑行为。 |
| React shell 缺少第一个组合入口 | 后续 Unit 6 面板没有稳定的上层布局和 controller/provider 容器可接入。 |

## Requirements Trace

- R1. `ReactEditorShell` 组合 Unit 3 controller/provider、Unit 4 CanvasHost 和 Unit 5 toolbar，形成
  React 包内第一个可用编辑器壳层入口。
- R2. Toolbar 的 tool、undo、redo、copy、paste、delete、visibility、JSON import/export 等编辑动作
  全部走 controller action，不直接 mutate core state。
- R3. `useEditorHotkeys` 使用 core `resolveHeadlessHotkey` 的匹配规则，但执行动作必须通过
  controller dispatcher，确保 revision、subscription 和 `onDocumentChange` 规则生效。
- R4. Hotkeys 保持 origin R11-R14 语义：内部 clipboard、window 全局监听、同屏单实例假设、输入框
  和文本选区保护。
- R5. JSON export 使用 controller/core 的 document export 结果，输出格式化 JSON；JSON import 使用
  core `parseEditorDocumentJson`，确认覆盖后才调用 controller `applyDocument`。
- R6. PNG export 和 zoom/reset/fit 通过 Unit 4 暴露的 `StageHandle` 执行；stage 未就绪和 stage 导出
  错误需要展示有界反馈。
- R7. readonly/display 等非 edit 模式禁用或隐藏编辑按钮和编辑 hotkeys，但保留 zoom、reset、fit 和
  PNG 导出能力。
- R8. Unit 5 测试覆盖 toolbar 操作、hotkey guard、clipboard/history/delete/nudge、JSON/PNG 成功与
  失败、download utility、effect cleanup 和 public exports。

## Scope Boundaries

- 不实现 MaterialPanel、RightSidebar、属性表单、运行态绑定面板或侧栏布局细节；这些属于父计划 Unit 6。
- 不对接系统 clipboard；copy/paste 继续使用 headless 内部内存 clipboard。
- 不改变 `EditorDocument` schema，也不把 materials、bindingValues 或 shell runtime 写入 JSON export。
- 不修改 core hotkey resolver、PNG export 或 document codec 的行为；如发现缺口，应另开 core 计划。
- 不实现多编辑器 active-instance 管理；延续 origin 的“同屏单实例 + 宿主可关闭 hotkeys”假设。
- 不做 playground 集成和人工浏览器冒烟；这些属于父计划 Unit 7。
- 不引入 Vue 包作为 React toolbar 的实现依赖；React 包只可复用 core 和本包内工具。

### Deferred to Separate Tasks

- 左侧物料拖拽 UI 和右侧属性面板：父计划 Unit 6。
- React playground 示例、截图/GIF 和人工端到端验证：父计划 Unit 7。
- 多实例 hotkeys active target、SSR/Next.js dynamic import 策略：后续独立评估。
- 更完整的 i18n 消息扩展和宿主自定义文案策略：可在 Unit 6 面板扩展时一起收敛。

## Context & Research

### Relevant Code and Patterns

- 父计划：`docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Unit 3 细化计划：`docs/plans/2026-04-28-005-feat-react-controller-hooks-unit3-plan.md`
- Unit 4 细化计划：`docs/plans/2026-04-28-006-feat-react-canvashost-bridge-unit4-plan.md`
- Origin requirements：`docs/brainstorms/react-core-first-requirements.md`
- Vue shell 组合：`packages/editor/src/app/EditorShell.vue`
- Vue toolbar 行为基准：`packages/editor/src/app/components/EditorToolbar.vue`
- Vue hotkeys wrapper：`packages/editor/src/app/composables/useGlobalHotkeys.ts`
- Vue download/filename 工具：`packages/editor/src/app/utils/download.ts`,
  `packages/editor/src/app/utils/filename.ts`
- Vue message shape：`packages/editor/src/i18n/messages.ts`, `packages/editor/src/types/ui.ts`
- Core hotkey resolver：`packages/editor-core/src/headless/hotkeys.ts`
- Core document codec：`packages/editor-core/src/utils/editorDocumentCodec.ts`
- Core stage PNG export：`packages/editor-core/src/stage/exportPng.ts`
- Core `StageHandle` contract：`packages/editor-core/src/stage/createStage/publicTypes.ts`
- Existing hotkey tests：`packages/editor-core/src/headless/__tests__/hotkeys-resolver.test.ts`,
  `packages/editor-core/src/headless/__tests__/hotkeys-guard-rules.test.ts`,
  `packages/editor/src/__tests__/useGlobalHotkeys-thin-wrapper.test.ts`

### Local Findings

- Vue toolbar already defines the target behavior for JSON import/export, PNG ratio selection, view controls,
  edit-mode hiding, feedback truncation and hidden file input reset.
- Core `resolveHeadlessHotkey` covers copy, paste, delete, undo, redo, h/Shift+h visibility and arrow nudge,
  including `Alt` fine nudge and `Shift` accelerated nudge.
- Core `createWindowHotkeysController` is useful for non-React direct core usage, but it calls
  `dispatchHeadlessHotkey` against mutable state. React must use the resolver path and execute through the
  Unit 3 controller instead.
- Core `exportPng` already clamps pixel ratio to x1/x2/x3, validates export bounds, finishes active text edit
  and maps tainted-canvas/security failures to CORS-oriented messages. React toolbar should surface those
  messages instead of reinterpreting them.
- `packages/editor-react` is planned but not present in the current worktree; Unit 5 assumes Unit 1, Unit 3
  and Unit 4 have landed before implementation starts.

### Institutional Learnings

- 未发现 `docs/solutions/` 目录；本计划主要依据 origin requirements、父计划、Vue shell 实现和 core
  contracts。

### External References

- React `useEffect` official docs: `https://react.dev/reference/react/useEffect`
- MDN `File.text()` docs: `https://developer.mozilla.org/en-US/docs/Web/API/File/text`
- MDN `URL.createObjectURL()` docs: `https://developer.mozilla.org/en-US/docs/Web/API/URL/createObjectURL_static`
- MDN `HTMLAnchorElement.download` docs:
  `https://developer.mozilla.org/en-US/docs/Web/API/HTMLAnchorElement/download`

Context7 lookup was attempted but unavailable because `CONTEXT7_API_KEY` is not configured. External research is
limited to official React and MDN documentation because Unit 5 primarily mirrors existing repo behavior.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| `ReactEditorShell` owns the `StageHandle` ref | Toolbar needs zoom/reset/fit/export PNG, but `StageHandle` must stay out of controller/headless state. |
| Toolbar receives shell callbacks for view/PNG and controller actions for edits | This keeps the stage API boundary and editor mutation boundary explicit. |
| Hotkeys use `resolveHeadlessHotkey`, not `createWindowHotkeysController` | Resolver preserves shared behavior while controller dispatch preserves React notification. |
| Default hotkeys attach to `window` in an effect | Matches Vue/origin semantics and keeps DOM access out of render/module import. |
| JSON import parses and confirms before applying | Failed reads/parse/cancel must leave current state untouched. |
| JSON import creates a history checkpoint before document replacement when controller supports it | Vue currently checkpoints before import; React should preserve the ability to undo user-initiated import. |
| Feedback is local UI state, not controller state | Success/error banners are shell concerns and should not affect document snapshots or exported JSON. |
| Download utility owns object URL creation/revocation | Centralizing this prevents object URL leaks and gives tests one small surface to mock. |
| PNG pixel ratio UI is restricted to 1, 2 and 3 | Matches Vue UI and core export clamping behavior. |
| Non-edit mode disables edit controls and edit hotkeys but leaves view/PNG available | Matches the product expectation that display mode can inspect/export without mutating the document. |
| React package may add a minimal message module for toolbar feedback | Avoid importing Vue i18n while keeping labels/errors centralized enough for later Unit 6 expansion. |

## Open Questions

### Resolved During Planning

- Should Unit 5 call core `createWindowHotkeysController` directly? A: No. It bypasses React controller
  notification; use `resolveHeadlessHotkey` plus controller action dispatch.
- Should JSON import replace state immediately after parse? A: No. Match Vue: read file, parse/validate, ask
  for overwrite confirmation, then checkpoint/apply.
- Should display mode still allow PNG export and view controls? A: Yes. Only editing actions and hotkeys are
  disabled; view inspection/export remains useful.
- Should toolbar feedback live in controller snapshot? A: No. It is transient shell UI state and should not
  participate in document export or undo/redo.
- Should React package import Vue toolbar messages? A: No. React package must not depend on Vue package; copy or
  define a minimal package-local message subset if labels are needed.

### Deferred to Implementation

- Exact `ReactEditorShell` props should align with Unit 3 controller options and Unit 4 CanvasHost props after
  those units land.
- Exact controller method names for `executeHotkeyAction`, `checkpointHistory`, `applyDocument` and action
  adapters should follow Unit 3's public contract; this plan names responsibilities, not final identifiers.
- Whether `EditorToolbar` is fully controlled by props or reads controller hooks internally can be decided during
  implementation. Prefer the shape that keeps tests simple and avoids prop drilling through future panels.
- If Unit 3 does not expose an import history policy yet, JSON import should call the closest public controller
  document-replacement API and document the resulting undo behavior for follow-up.

## Output Structure

Expected new or expanded React package files:

    packages/editor-react/src/
      ReactEditorShell.tsx
      components/
        EditorToolbar.tsx
      hooks/
        useEditorHotkeys.ts
      i18n/
        messages.ts
      utils/
        download.ts
        filename.ts
      __tests__/
        toolbar-hotkeys-export.test.tsx
        download-filename.test.ts

Expected modified files:

    packages/editor-react/src/index.ts
    packages/editor-react/README.md

`packages/editor-react/src/i18n/messages.ts` and `packages/editor-react/README.md` are optional refinements if
Unit 1/3 already established equivalent message and public API documentation locations. If they are omitted, the
same message/default/export expectations still need to be captured in the implemented public contract.

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification.
> The implementing agent should treat it as context, not code to reproduce.*

```mermaid
sequenceDiagram
  participant Host as React host app
  participant Shell as ReactEditorShell
  participant Controller as Unit 3 controller
  participant Toolbar as EditorToolbar
  participant Hotkeys as useEditorHotkeys
  participant Canvas as Unit 4 CanvasHost
  participant Stage as StageHandle

  Host->>Shell: render document/options
  Shell->>Controller: create/provide controller
  Shell->>Canvas: render with stage-ready callback
  Canvas-->>Shell: provide StageHandle ref
  Shell->>Toolbar: pass snapshot + edit/view/export callbacks
  Toolbar->>Controller: edit actions
  Toolbar->>Stage: zoom/reset/fit/exportPng
  Hotkeys->>Controller: read snapshot capabilities
  Hotkeys->>Hotkeys: resolveHeadlessHotkey
  Hotkeys->>Controller: dispatch resolved action
  Controller-->>Shell: notify snapshot revision
```

## Implementation Units

```mermaid
flowchart TB
  U51[Unit 5.1: Shell composition]
  U52[Unit 5.2: Toolbar edit and view controls]
  U53[Unit 5.3: Hotkeys hook]
  U54[Unit 5.4: Download and filename utilities]
  U55[Unit 5.5: JSON import and export]
  U56[Unit 5.6: PNG export and view feedback]
  U57[Unit 5.7: Public exports and docs]

  U51 --> U52
  U51 --> U53
  U52 --> U55
  U52 --> U56
  U54 --> U55
  U54 --> U56
  U53 --> U57
  U55 --> U57
  U56 --> U57
```

- [ ] **Unit 5.1: ReactEditorShell composition and StageHandle bridge**

**Goal:** Add the first React package shell entry that wires controller provider, CanvasHost, toolbar and
`StageHandle` ownership together.

**Requirements:** R1, R6, R7

**Dependencies:** Unit 3 controller/context/hooks; Unit 4 CanvasHost stage-ready callback.

**Files:**
- Create: `packages/editor-react/src/ReactEditorShell.tsx`
- Modify: `packages/editor-react/src/index.ts`
- Test: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**
- `ReactEditorShell` should create or accept the Unit 3 controller according to the Unit 3 public contract, then
  provide it to descendant React components.
- Render a compact shell layout with toolbar above CanvasHost. Left/right panels remain deferred, but the shell
  should leave a clear slot or structural seam for Unit 6 to add them without rewriting controller ownership.
- Keep `StageHandle` in a `useRef`, updated by Unit 4 CanvasHost's ready callback. Do not write it into
  controller state or document data.
- Define shell callbacks for `zoomBy`, `resetView`, `fitToWorld` and `getPngBlob`. They should call the current
  stage handle when ready and report a bounded local error when the stage is missing.
- Accept a `hotkeys` flag, defaulting to enabled in browser use. Pass edit-mode state into `useEditorHotkeys`.
- Keep render-time DOM access out of the component. `window`, file input and object URL work belongs in event
  handlers or effects.

**Patterns to follow:**
- `packages/editor/src/app/EditorShell.vue`
- `docs/plans/2026-04-28-005-feat-react-controller-hooks-unit3-plan.md`
- `docs/plans/2026-04-28-006-feat-react-canvashost-bridge-unit4-plan.md`
- React `useEffect` docs for side-effect setup/cleanup.

**Test scenarios:**
- Happy path: rendering `ReactEditorShell` creates/provides the controller and renders toolbar plus CanvasHost.
- Happy path: CanvasHost ready callback stores a mocked `StageHandle`, and toolbar view/PNG callbacks use that
  handle.
- Edge case: stage handle is not ready when a view or PNG command is triggered; shell/toolbar shows a readable
  error and does not throw through React.
- Edge case: `hotkeys={false}` prevents the window listener from executing edit actions.
- Edge case: unmounting shell cleans up hotkey listener and does not leave stale stage callbacks reachable.

**Verification:**
- React consumers have a single package-level shell entry for toolbar + canvas usage, with stage objects kept out
  of serializable editor state.

- [ ] **Unit 5.2: EditorToolbar edit and view controls**

**Goal:** Implement the toolbar surface for tools, history, clipboard, delete, JSON, PNG and view controls with
mode-aware enabled/disabled state.

**Requirements:** R2, R6, R7

**Dependencies:** Unit 5.1 shell composition; Unit 3 controller snapshot capabilities.

**Files:**
- Create: `packages/editor-react/src/components/EditorToolbar.tsx`
- Create or extend: `packages/editor-react/src/i18n/messages.ts`
- Test: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**
- Mirror the Vue toolbar's behavioral groups: brand/nodes count, tool buttons, undo/redo, copy/paste/delete,
  zoom out/in, reset, fit, JSON import/export, PNG ratio and PNG export.
- Use controller snapshot values for active tool, selected count, node count, `canUndo`, `canRedo` and `canPaste`.
- Edit-only controls should be hidden or disabled when mode is not edit. Prefer matching Vue's behavior: edit
  group absent in readonly/display while view and PNG controls remain visible.
- Tool buttons should call controller actions for select, draw pipe and edit pipe. If Unit 3 exposes a generic
  `setTool`, use that; otherwise use the public action names it provides.
- Undo/redo/copy/paste/delete buttons should be disabled when controller capabilities say the action is not
  possible.
- Toolbar owns transient IO feedback state or receives it from shell. Feedback text should be truncated to a
  consistent limit so long parse/export errors do not break layout.

**Patterns to follow:**
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor/src/types/ui.ts`
- `packages/editor/src/i18n/messages.ts`

**Test scenarios:**
- Happy path: clicking select/draw pipe/edit pipe calls the corresponding controller tool action and reflects
  active tool state.
- Happy path: undo/redo/copy/paste/delete buttons call controller actions when enabled.
- Edge case: disabled undo/redo/paste/delete buttons do not call actions.
- Edge case: display mode hides or disables edit controls while leaving zoom/reset/fit/PNG controls available.
- Edge case: feedback text longer than the chosen limit is truncated before rendering.
- Accessibility check: controls have stable accessible names so tests and consumers do not depend on CSS classes.

**Verification:**
- React toolbar presents the same daily editing command surface as Vue without directly depending on Vue code.

- [ ] **Unit 5.3: useEditorHotkeys resolver and controller dispatcher**

**Goal:** Add a React hook that installs the window keydown listener, uses core hotkey matching rules and executes
resolved actions through the controller.

**Requirements:** R3, R4, R7

**Dependencies:** Unit 3 controller action dispatcher; Unit 5.1 shell hotkeys flag.

**Files:**
- Create: `packages/editor-react/src/hooks/useEditorHotkeys.ts`
- Test: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**
- Install a `keydown` listener in an effect and remove it on cleanup. The hook should no-op when no window is
  available.
- Resolve events with core `resolveHeadlessHotkey`, passing current controller capabilities, selected count,
  editable-target guard and text-selection guard.
- Use the same guard semantics as Vue: editable targets do not trigger editor hotkeys; `Ctrl/Cmd+C` should not
  steal copy when the page has a non-empty text selection.
- Respect an `enabled` predicate that combines the shell `hotkeys` prop and edit mode. Non-edit mode should
  produce no matched edit action.
- If resolver returns `matched` with `preventDefault`, call `event.preventDefault()` only when the event is
  cancelable.
- If resolver returns an action, call the Unit 3 controller's hotkey/action dispatcher. Do not call
  `executeHeadlessHotkeyAction`, `dispatchHeadlessHotkey` or direct core mutators from this hook.

**Patterns to follow:**
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`
- `packages/editor-core/src/headless/hotkeys.ts`
- `packages/editor-core/src/headless/__tests__/hotkeys-resolver.test.ts`
- `packages/editor-core/src/headless/__tests__/hotkeys-guard-rules.test.ts`

**Test scenarios:**
- Happy path: `Ctrl/Cmd+C`, `Ctrl/Cmd+V`, `Delete`, undo, redo and arrow nudge dispatch the same action kinds and
  payloads as core resolver.
- Happy path: arrow nudge supports base, `Alt` fine and `Shift` accelerated distances through resolver output.
- Happy path: `h` and `Shift+h` dispatch selected visibility actions when selected count is high enough.
- Edge case: input, textarea, select and contenteditable targets do not dispatch edit actions.
- Edge case: non-empty text selection prevents editor copy hotkey from dispatching.
- Edge case: no selection arrow keys can still prevent default when resolver says matched, but dispatch no action.
- Edge case: `hotkeys={false}` and display mode both prevent edit actions.
- Cleanup: unmount removes the window listener and later keydown events do not dispatch.

**Verification:**
- React hotkeys match shared core behavior while preserving the React controller notification path.

- [ ] **Unit 5.4: Download and filename utilities**

**Goal:** Add small browser utilities for JSON/Blob downloads and deterministic editor filenames.

**Requirements:** R5, R6, R8

**Dependencies:** None beyond browser APIs available to toolbar event handlers.

**Files:**
- Create: `packages/editor-react/src/utils/download.ts`
- Create: `packages/editor-react/src/utils/filename.ts`
- Test: `packages/editor-react/src/__tests__/download-filename.test.ts`

**Approach:**
- Mirror Vue's `downloadJson` and `downloadBlob`: create a Blob or use the provided Blob, create an object URL,
  click a temporary anchor and revoke the URL.
- JSON downloads should use `application/json;charset=utf-8`.
- Filename helpers should match existing Vue naming:
  `ek-aiot-2d-editor.schema1.<timestamp>.json` and `ek-aiot-2d-editor.<timestamp>.png`, with ISO timestamp
  colons replaced by hyphens.
- Keep utilities browser-event oriented. They should not be called during SSR render or module import side effects.

**Patterns to follow:**
- `packages/editor/src/app/utils/download.ts`
- `packages/editor/src/app/utils/filename.ts`
- MDN object URL and anchor download references.

**Test scenarios:**
- Happy path: `downloadJson` creates a JSON Blob with expected MIME type, assigns anchor `download`, clicks it and
  revokes the object URL.
- Happy path: `downloadBlob` uses the provided Blob, assigns filename and revokes the object URL.
- Edge case: filename helpers replace `:` in ISO timestamps and keep the expected schema/package prefixes.
- Cleanup: tests verify object URLs are revoked even when multiple downloads happen in sequence.

**Verification:**
- JSON and PNG download behavior is package-local, tested and not duplicated in toolbar code.

- [ ] **Unit 5.5: JSON import and export flow**

**Goal:** Wire toolbar JSON export/import to controller document APIs and core validation while preserving current
state on failures.

**Requirements:** R2, R5, R7, R8

**Dependencies:** Unit 3 controller document APIs; Unit 5.2 toolbar; Unit 5.4 download utilities.

**Files:**
- Create or extend: `packages/editor-react/src/components/EditorToolbar.tsx`
- Create or extend: `packages/editor-react/src/i18n/messages.ts`
- Test: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**
- JSON export should call the controller's document export API, stringify the document with two-space
  indentation and pass it to `downloadJson(buildExportFilename(), json)`.
- JSON import should use a hidden file input accepting `.json,application/json`, reset the input value after
  reading the selected file, and no-op when no file is selected.
- Use `File.text()` to read content. If reading fails, show an import failure message and do not mutate state.
- Use core `parseEditorDocumentJson` to validate JSON and schema shape. If parse fails, show the parser error in
  truncated feedback and preserve the current state.
- Ask for overwrite confirmation before applying a valid document. Cancel should preserve current state and avoid
  success feedback.
- Apply the parsed document through controller. If Unit 3 exposes checkpoint/history policy, use the Vue-equivalent
  “checkpoint before user import” behavior.
- JSON import/export should be unavailable in non-edit mode unless product requirements later say display mode may
  export JSON. For Unit 5, follow Vue: edit group includes JSON controls and is hidden outside edit mode.

**Patterns to follow:**
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor-core/src/utils/editorDocumentCodec.ts`
- `packages/editor-core/src/headless/document.ts`

**Test scenarios:**
- Happy path: JSON export downloads formatted JSON from the controller export API and shows success feedback.
- Happy path: selecting a valid JSON file, confirming overwrite and applying succeeds through controller
  `applyDocument`.
- Happy path: input value is reset after file selection so the same file can be selected again.
- Edge case: no file selected does nothing.
- Edge case: user cancels overwrite confirmation; controller state is not replaced.
- Error path: `File.text()` rejection shows truncated import failure feedback and does not call `applyDocument`.
- Error path: invalid JSON or invalid schema shows core parser error feedback and does not call `applyDocument`.
- Error path: controller apply failure, if possible through its contract, is shown as feedback and preserves the
  previous valid state according to Unit 3 policy.

**Verification:**
- React shell can round-trip editor documents through the same schema validation path as Vue/core.

- [ ] **Unit 5.6: PNG export and view controls**

**Goal:** Wire toolbar view commands and PNG export to the current `StageHandle`, with bounded loading/error
feedback.

**Requirements:** R6, R7, R8

**Dependencies:** Unit 4 `StageHandle` bridge; Unit 5.1 shell ref ownership; Unit 5.4 download utilities.

**Files:**
- Create or extend: `packages/editor-react/src/components/EditorToolbar.tsx`
- Create or extend: `packages/editor-react/src/ReactEditorShell.tsx`
- Test: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**
- Toolbar should keep a PNG pixel ratio state with options 1, 2 and 3, defaulting to 2.
- PNG export should set an exporting state, call shell `getPngBlob(pixelRatio)`, download with
  `downloadBlob(buildPngFilename(), blob)`, then show success feedback.
- If stage is missing, shell should reject with the same kind of “canvas not ready” message Vue shows.
- If `StageHandle.exportPng` rejects, surface the error message from core when it is an `Error`; otherwise use a
  generic export failure detail. Truncate before display.
- Disable the PNG export button while export is pending to avoid parallel downloads against the same stage state.
- View buttons call `zoomBy(1.05)`, `zoomBy(1 / 1.05)`, `resetView()` and `fitToWorld()`.
- View and PNG controls remain available outside edit mode because they do not mutate the document.

**Patterns to follow:**
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor/src/app/EditorShell.vue`
- `packages/editor-core/src/stage/exportPng.ts`

**Test scenarios:**
- Happy path: selecting PNG x1/x2/x3 calls `StageHandle.exportPng({ pixelRatio })` with the selected ratio.
- Happy path: successful PNG export downloads a Blob and shows success feedback.
- Happy path: zoom in/out, reset and fit buttons call the expected stage view methods.
- Edge case: changing ratio to an unsupported value is ignored or coerced to the supported set before export.
- Edge case: PNG export button is disabled while the export promise is pending.
- Edge case: display mode still allows zoom/reset/fit/PNG export.
- Error path: missing stage handle shows canvas-not-ready feedback and does not call download.
- Error path: rejected PNG export shows truncated error feedback and leaves current document/controller state
  unchanged.

**Verification:**
- React shell exposes the same browser-facing view and PNG export affordances as Vue, backed by the core stage API.

- [ ] **Unit 5.7: Public exports, README notes and integration guardrails**

**Goal:** Make Unit 5 APIs discoverable from `@ek-aiot/2d-editor-react` while keeping internal helpers private where
appropriate.

**Requirements:** R1, R8

**Dependencies:** Unit 5.1-5.6.

**Files:**
- Modify: `packages/editor-react/src/index.ts`
- Modify: `packages/editor-react/README.md`
- Test: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**
- Export `ReactEditorShell`, `EditorToolbar` only if it is intended as an advanced composition primitive, and
  `useEditorHotkeys` only if consumers may build custom shells.
- Keep `download.ts`, `filename.ts` and local message defaults internal unless there is a clear consumer need.
- Document the important behavior boundaries: internal clipboard only, window hotkeys default, non-edit mode edit
  actions disabled, JSON schema validation, PNG CORS/stage errors surfaced through feedback.
- If Unit 1 README already defines a public API table, extend it instead of adding a second source of truth.
- Ensure package exports continue to avoid Vue/Pinia dependencies.

**Patterns to follow:**
- `packages/editor-react/src/index.ts`
- `packages/editor-react/README.md`
- `docs/integration-react.md`

**Test scenarios:**
- Happy path: public index exports the intended shell/hook/component symbols.
- Edge case: utility internals are not accidentally exposed if the chosen API keeps them private.
- Regression: importing the React package entry in tests does not pull Vue or Pinia modules.
- Documentation check: README describes hotkeys/clipboard/JSON/PNG boundaries consistently with the plan.

**Verification:**
- Consumers can import the React shell and, when needed, build custom toolbar/hotkey composition without relying on
  private files.

## Cross-Cutting Test Matrix

| Area | Scenarios |
|---|---|
| Toolbar actions | Tool changes, undo/redo, copy/paste/delete, disabled states, display-mode protection. |
| Hotkeys | Copy/paste/delete/undo/redo/nudge/visibility, text selection guard, editable target guard, cleanup. |
| JSON | Formatted export, valid import, cancel, file read failure, parse/schema failure, input reset. |
| PNG | Ratio selection, stage handle call, download success, pending disabled, missing stage, export rejection. |
| Download utilities | Blob creation, object URL creation, anchor download, revoke, filename timestamps. |
| Public contract | Package exports, no Vue/Pinia dependency leakage, README/API notes. |

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Hotkeys mutate state without React re-render | Use core resolver only; execute actions through Unit 3 controller dispatcher. |
| StageHandle leaks into serializable state | Store it only in React refs and shell callbacks. |
| JSON import corrupts current document on invalid input | Read, parse, validate and confirm before calling controller apply. |
| Object URLs leak during JSON/PNG downloads | Centralize download utility and always revoke after anchor click. |
| Display mode accidentally edits document | Gate toolbar edit group and `useEditorHotkeys` with `mode === edit`. |
| Toolbar scope expands into Unit 6 panels | Keep Unit 5 to top toolbar and shell/canvas composition; leave sidebars deferred. |
| Browser APIs break tests or SSR import | Access `window`, `document`, file input and object URLs only in effects/event handlers and mock them in tests. |
| PNG error messages diverge from core | Surface `Error.message` from `StageHandle.exportPng` and keep React fallback text minimal. |

## Sequencing Notes

1. Start with `ReactEditorShell` and `StageHandle` ref ownership so toolbar callbacks have a stable host.
2. Add toolbar edit/view controls against mocked controller and mocked stage handle.
3. Add `useEditorHotkeys` only after controller action dispatcher names are final.
4. Add download/filename utilities before JSON/PNG flows so side effects are isolated.
5. Add JSON flow and PNG flow separately; both should preserve state on errors.
6. Finish by tightening public exports and README notes.

## Readiness Checklist

- [ ] Unit 3 exposes controller action APIs for tool, history, clipboard, delete, visibility, nudge, document export
  and document apply.
- [ ] Unit 4 exposes a CanvasHost stage-ready callback or equivalent shell-accessible `StageHandle` bridge.
- [ ] React package test environment can mock `window.confirm`, `URL.createObjectURL`, `HTMLAnchorElement.click`,
  `File.text()` and `StageHandle.exportPng`.
- [ ] Toolbar labels/feedback either use a package-local message module or an already established React package
  message contract.
- [ ] No Unit 5 implementation imports from `packages/editor` Vue package paths.

## Done Criteria

- `ReactEditorShell` renders toolbar + CanvasHost and owns a stage ref without storing stage objects in controller
  state.
- Toolbar buttons call controller/stage APIs through the intended boundaries and reflect disabled/display-mode
  state.
- `useEditorHotkeys` matches core resolver behavior and cleans up its window listener.
- JSON import/export and PNG export have success, cancel and failure feedback paths.
- Download/filename helpers are tested independently.
- `packages/editor-react/src/index.ts` exports the intended public React shell APIs.
- Unit tests cover all feature-bearing flows listed above.
