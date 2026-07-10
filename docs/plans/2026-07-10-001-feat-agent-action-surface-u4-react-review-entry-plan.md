---
title: "Agent Action Surface U4 React Review Entry - Plan"
type: feat
date: 2026-07-10
topic: agent-action-surface-u4-react-review-entry
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
origin: docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md
architecture: docs/agent-action-surface-architecture.md
scope: U4 only
depends_on:
  - docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md
  - docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md
  - docs/plans/2026-07-09-003-feat-agent-action-surface-u3-detailed-plan.md
---

# Agent Action Surface U4 React Review Entry - Plan

## Goal Capsule

- **Objective:** 在 `@ek-aiot/2d-editor-react` 中交付与 Vue U3 等价的 Agent 审查入口：宿主注入 provider-neutral `AgentRuntimeClient` 后，React 用户可以打开 Agent drawer、输入 prompt、基于选区或显式目标构建 safe context、审查 sanitized timeline/domain diff/unresolved/warnings，并在确认后以一次 React controller history checkpoint 应用 proposal。
- **Product authority:** 行为范围继承 `docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md` 和 `docs/agent-action-surface-architecture.md`。若本文与父计划冲突，以父计划的 v1 产品范围为准；若本文与旧 React Agent 文案/样式冲突，以 U1-U3 已完成的 provider-neutral Agent contract 和 Vue U3 行为为准。
- **Execution profile:** React package implementation plan。改动集中在 `packages/editor-react`，依赖已完成的 core Agent surface 和 Vue U3 模式，不改 core IR/proposal/runtime server。
- **Stop conditions:** 不允许 React 包依赖 `@ek-aiot/2d-editor-agent-runtime`、DeepSeek/OpenAI/Anthropic/Gemini SDK、AI SDK、LangChain/LangGraph、MCP SDK、Vue、Pinia 或 `@ek-aiot/2d-editor`；不允许 runtime response 未经本地 shape normalization、protocol compatibility、unsafe payload scan 和 visible text sanitization 就进入 UI；不允许 confirm 前写入 document；不允许 proposal apply 使用 controller 默认 `CLEAR` history policy；不允许把 U5 runtime/provider/playground host wiring 塞进 U4。
- **Open blockers:** 无 launch-blocking open question。默认决策是 React Agent props 完全镜像 Vue U3，React package re-export provider-neutral core Agent types，`partial_proposal` 有可应用 steps 时允许 apply，`not_configured` 不允许 apply，Close/Cancel 不等于 Reject，mode 变只读时 drawer 只读禁用 run/apply，runtime 变 `null` 时关闭并 reset。

---

## Product Contract

### Summary

U4 为 React shell 提供 Agent review entry，而不是新增模型运行时。React shell 消费 U1/U2 的 core Agent contract 和宿主注入的 provider-neutral runtime client，生成 proposal 后只展示可审查领域信息，并在用户确认后通过 React controller 一次性提交 next document。

### Problem Frame

U1/U2 已经提供 `AgentRuntimeClient` 类型、safe context builder、Canvas Intent IR、proposal compiler、domain diff、stale check 和 draft executor。U3 已经在 Vue shell 中证明了浏览器侧必须把 runtime response 当作不可信输入处理：先做 shape normalization、protocol compatibility、unsafe raw field scan 和 visible text sanitization，再 compile proposal 和渲染 UI。

React shell 目前具备 `ReactEditorShell`、`EditorToolbar`、controller provider、`useEditorSnapshot`、`DataSourcesDrawer`、public API/bundle guard 和 `controller.applyDocument` history policy，但没有 Agent props、hook、drawer 或 toolbar entry。U4 的核心风险不是 React UI 难做，而是遗漏 Vue U3 已锁住的安全状态机，或在 apply 时漏传 `ApplyDocumentHistoryPolicy.CHECKPOINT` 导致 undo 语义退化。

### Requirements

**React public contract**

- R1. `ReactEditorShellProps` 必须提供与 Vue U3 同名同语义的 optional Agent props：runtime client、target、redaction policy、context budget policy、safe summary budget policy、device info policy 和 extra context。
- R2. React package 可以 re-export provider-neutral core Agent types，不能 re-export runtime package、server handler、provider adapter、endpoint config 或 API key 相关类型。
- R3. 未提供 `agentRuntime` 或处于 preview/display mode 时，React toolbar 不显示 Agent entry；现有 shell、toolbar、canvas、panel 和 data source 行为保持不变。

**Run and review behavior**

- R4. Target resolution 必须按 host `agentTarget`、controller current `selectedNodeIds`、`null` 的顺序执行；空 target 或空 prompt 不调用 runtime。
- R5. React hook 必须用 current controller document/materials/selection 构建 safe context，传入 host policies，并向 runtime request 写入 core protocol/IR version 与 `promptMetadata.source: "react"`。
- R6. Runtime response 必须作为 `unknown` 进入本地 normalizer，通过 required field 和 array shape 校验后才可继续；malformed response、throw、version mismatch、unsafe visible text 和 `agent_not_configured` 必须映射为明确 review state。
- R7. Drawer 只展示 sanitized timeline、tool summary、domain diff、unresolved、warnings/skipped、runtime errors 和 status；不展示 raw prompt、raw provider response、authorization/API key、reasoning、完整 safe context、runtime binding values 或 dataset test responses。

**Apply behavior**

- R8. 用户确认前不得修改 controller/headless document；Reject 只标记 review 为 rejected，不写 document。
- R9. Confirm 必须先调用 core `applyAgentProposalToDocument`；成功后使用 React controller `applyDocument` 以 `source: "host"` 和 `CHECKPOINT` history policy 一次性提交 next document。
- R10. Stale、apply failed、preview/display mode、not configured、empty proposal、already applied/rejected 都不能写 document；`partial_proposal` 只有在存在 applicable steps 且 editable 时才可 apply。
- R11. Apply 成功后只产生一次 `onDocumentChange` apply-document meta，selection 通过 `applyDocument` 自然清空，undo 可以回到应用前 document。

**React UI and package boundary**

- R12. React Agent drawer 必须具备 dialog 语义、Escape 关闭、打开后 focus textarea、关闭后 focus 回 toolbar Agent button、键盘可达的 run/reject/cancel/apply 操作。
- R13. React i18n 和 `ek-editor-react__agent-*` 样式可以复用旧结构，但 UI 语义必须收敛为 U3 的 timeline/domain diff/unresolved/stale/apply review，不保留旧 audit/debug/raw diff 叙事。
- R14. React bundle/public API tests 必须阻止 provider SDK、AI SDK、LangChain/LangGraph、MCP SDK、`@ek-aiot/2d-editor-agent-runtime`、Vue、Pinia 和 Vue shell 包进入 React package。

### Key Flows

- F1. **React host enables Agent review**
  - **Trigger:** Host renders `ReactEditorShell` in edit mode and injects provider-neutral `agentRuntime`.
  - **Actors:** 画布作者、React shell、host runtime client、core Agent surface。
  - **Steps:** Toolbar shows Agent entry; user opens drawer; drawer focuses prompt textarea and summarizes target.
  - **Outcome:** No document change occurs until proposal is confirmed.
  - **Covers:** R1-R5, R12.

- F2. **Proposal run and review**
  - **Trigger:** User enters prompt and target exists.
  - **Actors:** 画布作者、React hook、runtime client、core proposal compiler。
  - **Steps:** Hook builds safe context, calls runtime with `source: "react"`, normalizes response, checks protocol, sanitizes visible text, compiles proposal, and renders timeline/domain diff/unresolved/warnings.
  - **Outcome:** User can review applicable changes and unresolved items without raw payload exposure.
  - **Covers:** R4-R7, R13.

- F3. **Confirm, stale, and reject**
  - **Trigger:** User confirms or rejects an existing proposal.
  - **Actors:** 画布作者、React hook、core draft executor、React controller。
  - **Steps:** Reject marks state only; confirm runs core apply against current document/materials; stale or failure leaves document unchanged; success applies next document as one controller checkpoint.
  - **Outcome:** Confirmed proposal is undoable as one user-visible change; failed proposals do not partially apply.
  - **Covers:** R8-R11.

### Acceptance Examples

- AE1. **No-runtime React shell remains unchanged**
  - **Covers:** R1-R3, R14.
  - **Given:** Host renders `ReactEditorShell` without `agentRuntime`.
  - **When:** User uses toolbar, canvas, panels, data sources, import/export and hotkeys.
  - **Then:** No Agent entry is rendered and existing behavior remains unchanged.

- AE2. **React pump station proposal**
  - **Covers:** R4-R9, R11-R12.
  - **Given:** Host injects `agentRuntime`, materials include pump/tank/valve, and target is a selected node set or explicit rect.
  - **When:** Runtime returns candidate intents for a small pump station.
  - **Then:** Drawer displays sanitized timeline, created nodes/pipes/device info diff, unresolved section if present, and apply writes one controller checkpoint only after confirm.

- AE3. **Untrusted runtime response is sanitized**
  - **Covers:** R6-R7, R13.
  - **Given:** Runtime returns malformed fields or safeSummary text containing raw prompt, provider raw marker, reasoning marker or API-key-like text.
  - **When:** React hook processes the response.
  - **Then:** Malformed response becomes provider error; unsafe visible text is replaced by safe fallback and the DOM does not contain raw values.

- AE4. **Stale proposal does not apply**
  - **Covers:** R8-R11.
  - **Given:** Proposal was generated from a target snapshot.
  - **When:** The target document content changes before confirm.
  - **Then:** Core apply returns stale, drawer shows stale state, controller document/history remain unchanged.

- AE5. **Mode and runtime lifecycle**
  - **Covers:** R3, R10, R12.
  - **Given:** Drawer is open in edit mode.
  - **When:** Mode changes to preview/display or `agentRuntime` becomes `null`.
  - **Then:** Preview/display disables run/apply without writing; runtime `null` closes drawer, resets review, and ignores in-flight results.

- AE6. **React package boundary holds**
  - **Covers:** R2, R14.
  - **Given:** React package builds or tests its public API and bundle externalization guards.
  - **When:** Source, package manifest and Vite config are scanned.
  - **Then:** React package depends only on core plus React/Konva peers and does not import provider/runtime/server/Vue/Pinia dependencies.

### Scope Boundaries

U4 includes:

- `ReactEditorShell` Agent prop surface and shell wiring.
- `EditorToolbar` Agent button entry and open-state styling.
- React `useAgentReview` hook with target resolution, safe context build, runtime response normalization, protocol compatibility, visible text sanitization, proposal compile, reject and confirm apply.
- React `AgentDrawer` UI for prompt, target, timeline, domain diff, unresolved, warnings/skipped, runtime errors and status actions.
- React i18n and `packages/editor-react/style.css` updates for U3-equivalent Agent review semantics.
- React public type exports for provider-neutral core Agent types.
- React package public API, bundle externalization, controller apply and Agent UI tests.

U4 does not include:

- `packages/editor-agent-runtime`, DeepSeek adapter, runtime server handler, Vite plugin, endpoint guards or prompt redaction server implementation.
- Vue shell changes beyond using Vue U3 as reference.
- `apps/playground` or `apps/react-playground` host wiring.
- Core IR/proposal/compiler/executor changes unless implementation discovers a genuine U1/U2 bug; such a bug should be treated as a blocker or separate fix, not folded silently into U4.
- New canvas explicit-rect drawing tool or stage viewport-to-world target inference.
- before/after thumbnails, ghost overlay, JSON diff, provider debug log, deletion intents, measurement binding, runtime visual rules, runtime datasets or live runtime values automation.

### Dependencies / Assumptions

- U1/U2 core Agent surface and U3 Vue review entry are complete and serve as implementation reference.
- Core exports `AgentRuntimeClient`, protocol versions, safe context builder, proposal compiler, runtime payload unsafe scanner, timeline sanitizer, proposal apply result and Agent types from `@ek-aiot/2d-editor-core`.
- React controller `applyDocument` supports `ApplyDocumentHistoryPolicy.CHECKPOINT`; default `CLEAR` must not be used for Agent apply.
- `applyHeadlessDocument` clears selection as part of applying a document, so U4 should not add a second document-affecting clear-selection write after successful apply.
- Context7 React docs were unavailable because `CONTEXT7_API_KEY` is not set; this is not load-bearing because U4 uses established local React 18/19-compatible hooks and controller patterns.

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged for v1. This plan narrows execution to parent U4 and preserves parent requirements R1-R31 by mapping the React shell subset into local R1-R14. No product behavior is added beyond React parity with completed Vue U3 and U1/U2 core contracts.

### Plan Depth

Standard. The work touches multiple React package surfaces and public package boundaries, but it is bounded to one package and uses already-completed core/Vue patterns rather than introducing a new architecture.

### Key Technical Decisions

- **KTD1. React mirrors Vue U3 Agent props.** Matching prop names and semantics avoids divergent host integration paths for explicit target, redaction, budget, safe summary, device policy and extra context.
- **KTD2. React hook owns transient Agent review state.** Prompt, run status, timeline, proposal, warnings and runtime errors stay in `useAgentReview`; controller/headless state remains the durable editor state only.
- **KTD3. Runtime response is untrusted at the React boundary.** The hook must port Vue U3's `unknown` normalizer, protocol compatibility check, unsafe payload scan and visible text sanitizer instead of trusting TypeScript interfaces at runtime.
- **KTD4. React request source is `react`.** `promptMetadata.source` must be `react` so runtime/server diagnostics can distinguish React shell calls from Vue or playground calls without React importing server code.
- **KTD5. Apply uses core executor plus controller checkpoint.** Confirm first asks core to produce `nextDocument`; only successful results call `controller.applyDocument(nextDocument, { source: "host", historyPolicy: CHECKPOINT })`.
- **KTD6. Do not step through controller actions for proposal apply.** Applying each proposal step as a controller action would create multiple document changes and undo entries; U4 must preserve one confirmed proposal as one history checkpoint.
- **KTD7. Partial proposal is reviewable; not configured is not applicable.** `partial_proposal` can apply valid steps when editable and non-empty; `not_configured` remains disabled even if runtime returned candidate content.
- **KTD8. Close/Cancel and Reject are different.** Close/Cancel only closes the drawer and preserves review state; Reject marks the proposal rejected and disables apply without document changes.
- **KTD9. Existing React Agent CSS is layout material, not behavior.** `ek-editor-react__agent-*` classes can be reused or revised, but messages and markup must express timeline/domain diff/unresolved/stale semantics rather than old audit/debug/raw diff semantics.
- **KTD10. React public API remains provider-neutral.** React can re-export core Agent types for host ergonomics, but runtime package, provider adapters, endpoint helpers and provider configs stay outside React package dependencies and exports.

### High-Level Technical Design

```mermaid
flowchart LR
  Host["Host app"]
  Shell["ReactEditorShell"]
  Toolbar["EditorToolbar Agent button"]
  Drawer["AgentDrawer"]
  Hook["useAgentReview"]
  Controller["React editor controller"]
  CoreContext["Core safe context builder"]
  Runtime["AgentRuntimeClient"]
  CoreCompiler["Core proposal compiler"]
  CoreApply["Core proposal apply"]

  Host -->|"provider-neutral props"| Shell
  Shell --> Toolbar
  Toolbar -->|"open(button)"| Shell
  Shell --> Drawer
  Drawer --> Hook
  Hook -->|"current document/materials/target"| Controller
  Hook --> CoreContext
  Hook --> Runtime
  Runtime -->|"candidate intents + timeline"| Hook
  Hook --> CoreCompiler
  Hook -->|"review state"| Drawer
  Drawer -->|"confirm"| Hook
  Hook --> CoreApply
  Hook -->|"nextDocument, CHECKPOINT"| Controller
```

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> running: run with prompt + target + runtime
  idle --> idle: empty prompt or empty target
  running --> proposal_ready: valid response, no blocking runtime errors
  running --> partial_proposal: errors plus reviewable content
  running --> not_configured: agent_not_configured
  running --> agent_runtime_incompatible: protocol mismatch
  running --> provider_error: throw or malformed response
  proposal_ready --> applied: confirm succeeds
  partial_proposal --> applied: confirm succeeds with steps
  proposal_ready --> stale: confirm stale
  partial_proposal --> stale: confirm stale
  proposal_ready --> apply_failed: deterministic apply failure
  partial_proposal --> apply_failed: deterministic apply failure
  proposal_ready --> rejected: reject
  partial_proposal --> rejected: reject
  apply_failed --> applied: retry confirm succeeds
  stale --> running: rerun
  not_configured --> running: rerun after runtime config changes
  provider_error --> running: rerun
```

### Existing Code Context

- `packages/editor/src/app/composables/useAgentReview.ts` is the parity baseline for runtime response normalization, run race handling, protocol compatibility, sanitization, proposal compile and confirm/reject state.
- `packages/editor/src/app/components/AgentDrawer.vue` is the parity baseline for drawer sections, status labels, target summary, timeline details, domain diff groups, unresolved, warnings/skipped, runtime errors and disabled apply reasons.
- `packages/editor-react/src/ReactEditorShell.tsx` already owns controller provider, materials resolution, runtime dataset polling, editable/layout decisions, toolbar callback wiring and drawer rendering location.
- `packages/editor-react/src/components/EditorToolbar.tsx` uses optional callbacks for feature-specific toolbar buttons, as shown by `onOpenDataSources`.
- `packages/editor-react/src/controller/editorController.ts` owns `applyDocument` and its history policy. Agent apply must pass `CHECKPOINT` because the default is `CLEAR`.
- `packages/editor-react/src/i18n/messages.ts` already contains `toolbar.agent` but its `agent` namespace reflects older audit/proposal wording and needs semantic cleanup.
- `packages/editor-react/style.css` already contains `ek-editor-react__agent-*` classes, but the file path is package root `style.css`, not `packages/editor-react/src/style.css`.
- `packages/editor-react/src/__tests__/*` uses Vitest, jsdom, `react-dom/client` and `act`; U4 should follow that local test style rather than adding Testing Library.

### Output Structure

```text
packages/editor-react/src/components/AgentDrawer.tsx
packages/editor-react/src/hooks/useAgentReview.ts
packages/editor-react/src/__tests__/editor-agent-review.test.tsx
```

Existing files to modify:

```text
packages/editor-react/src/ReactEditorShell.tsx
packages/editor-react/src/components/EditorToolbar.tsx
packages/editor-react/src/i18n/messages.ts
packages/editor-react/style.css
packages/editor-react/src/index.ts
packages/editor-react/src/__tests__/editor-controller.test.ts
packages/editor-react/src/__tests__/editor-react-public-api.test.ts
packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts
packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx
```

Optional test helper if fixtures become noisy:

```text
packages/editor-react/src/__tests__/agentReviewFixtures.ts
```

### Risks & Mitigations

- **Missing `CHECKPOINT` clears history:** React controller `applyDocument` defaults to clearing history. Mitigate with tests that assert one apply-document meta, undo returns to the previous document, and history is not cleared incorrectly.
- **Vue-to-React copy keeps `source: "vue"`:** This would corrupt runtime diagnostics. Mitigate with a request assertion in `editor-agent-review.test.tsx`.
- **Unsafe runtime strings reach DOM:** A runtime can return raw prompt/provider/reasoning text inside safe-looking fields. Mitigate with hook and drawer DOM tests using malicious summaries.
- **React package imports runtime/provider for convenience:** This breaks parent R23/R26-R31. Mitigate with public API and bundle externalization guards.
- **Old React Agent wording drifts product semantics:** Existing messages and CSS can make the drawer look like an audit/debug surface. Mitigate by aligning visible sections and labels with Vue U3 timeline/domain diff/unresolved/review language.
- **Duplicate Vue/React review logic drifts:** U4 should copy behavior for parity now; a later refactor may extract framework-neutral helpers into core only after both shells are stable.

### Sources / Research

- `docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md`
- `docs/agent-action-surface-architecture.md`
- `docs/plans/2026-07-09-003-feat-agent-action-surface-u3-detailed-plan.md`
- `packages/editor/src/app/composables/useAgentReview.ts`
- `packages/editor/src/app/components/AgentDrawer.vue`
- `packages/editor/src/app/EditorShell.vue`
- `packages/editor-react/src/ReactEditorShell.tsx`
- `packages/editor-react/src/components/EditorToolbar.tsx`
- `packages/editor-react/src/controller/editorController.ts`
- `packages/editor-react/src/i18n/messages.ts`
- `packages/editor-react/style.css`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- No `docs/solutions/` institutional learnings were available in this repo.
- Context7 React docs were requested through the local skill, but `CONTEXT7_API_KEY` was not configured; no external documentation shaped this plan.

---

## Implementation Units

### U4.1 React Public Agent Contract and Boundary Guards

**Goal:** Add the React package's provider-neutral Agent public contract while keeping runtime/provider/server dependencies out of `@ek-aiot/2d-editor-react`.

**Requirements:** R1-R3, R14, AE1, AE6.

**Dependencies:** Completed U1, U2, U3.

**Files:**

- `packages/editor-react/src/ReactEditorShell.tsx`
- `packages/editor-react/src/index.ts`
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Approach:**

- Extend `ReactEditorShellProps` with optional `agentRuntime`, `agentTarget`, `agentContextRedactionPolicy`, `agentContextBudgetPolicy`, `agentSafeSummaryBudgetPolicy`, `agentDeviceInfoPolicy` and `agentExtraContext`.
- Use type-only imports from `@ek-aiot/2d-editor-core` for Agent prop types.
- Re-export provider-neutral core Agent types from React `index.ts` for host ergonomics, limited to types and pure contracts.
- Do not export `AgentDrawer` or `useAgentReview` publicly in U4 unless implementation discovers a strong established React package pattern for exposing internal panels. The default contract is shell-level integration.
- Extend bundle guard tests to forbid `@ek-aiot/2d-editor-agent-runtime`, DeepSeek/OpenAI/Anthropic/Gemini SDKs, AI SDK packages, LangChain/LangGraph, MCP SDK, Vue, Pinia and `@ek-aiot/2d-editor`.

**Patterns to follow:**

- `packages/editor/src/app/EditorShell.vue` Agent props
- `packages/editor/src/index.ts` core type re-export style
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Test scenarios:**

- Happy path: `ReactEditorShell` still renders without any Agent props.
- Happy path: host TypeScript can reference React-exported provider-neutral Agent types without importing runtime package.
- Error path: React public API does not expose runtime package, server handler, provider adapter, endpoint config or old `EditorAgent*` contracts.
- Error path: `package.json`, Vite config and source scans do not include forbidden provider/runtime/Vue/Pinia dependencies.

**Verification:** `pnpm -C packages/editor-react test -- editor-react-public-api editor-react-bundle-externalization`

### U4.2 React `useAgentReview` Runtime Safety State Machine

**Goal:** Implement React hook parity with Vue U3 for target resolution, safe context build, runtime request, untrusted response handling, proposal compile and review state.

**Requirements:** R4-R7, R10, AE2, AE3, AE5.

**Dependencies:** U4.1.

**Files:**

- `packages/editor-react/src/hooks/useAgentReview.ts`
- `packages/editor-react/src/__tests__/editor-agent-review.test.tsx`

**Approach:**

- Build the hook using React `useState`, `useMemo`, `useCallback` and `useRef`, following the existing `useEditorController` and `useEditorSnapshot` model.
- Resolve target from explicit `agentTarget`, then current snapshot `selectedNodeIds`, then `null`.
- On run, read current document and materials from the controller at execution time, not from stale closures.
- Call `buildAgentCanvasContext` with current document, materials, target, redaction policy, budget policy and extra context.
- Send runtime request with `agentRuntimeProtocolVersion`, `canvasIntentIrVersion`, trimmed `userPrompt`, `promptMetadata.source: "react"`, optional locale metadata if available, and safe context.
- Treat runtime response as `unknown`; validate required fields and array shapes before using typed values.
- Run protocol compatibility check before compiling proposal.
- Run unsafe payload scan and sanitize all runtime-provided visible strings: timeline summaries, tool summaries, runtime errors and unresolved items.
- Maintain the same review statuses as Vue U3: `idle`, `running`, `partial_proposal`, `proposal_ready`, `not_configured`, `agent_runtime_incompatible`, `provider_error`, `apply_failed`, `stale`, `applied`, `rejected`.
- Use a monotonically increasing run token so late responses from earlier runs cannot overwrite newer state.

**Patterns to follow:**

- `packages/editor/src/app/composables/useAgentReview.ts`
- `packages/editor-react/src/hooks/useEditorController.ts`
- `packages/editor-react/src/__tests__/editor-controller-hooks.test.tsx`

**Test scenarios:**

- Happy path: stub runtime response creates sanitized timeline and proposal domain diff; request includes `promptMetadata.source: "react"`.
- Happy path: safe context budget warnings and skipped summaries are exposed to hook state.
- Happy path: runtime unresolved and applicable proposal steps can coexist.
- Edge case: empty prompt does not call runtime.
- Edge case: empty target does not call runtime and surfaces target warning.
- Edge case: a second run finishing first prevents the first run's later result from replacing state.
- Error path: incompatible protocol/IR version sets `agent_runtime_incompatible` and does not compile/apply.
- Error path: malformed response, missing required fields, non-array timeline/candidateIntents/unresolved/errors, or thrown runtime error maps to `provider_error`.
- Error path: `agent_not_configured` maps to `not_configured`.
- Error path: unsafe raw prompt/provider/reasoning/API-key-like text in visible summaries is replaced with safe fallback and produces validation issue.

**Execution note:** Start with failing hook tests. This is the behavioral core; UI should consume hook state rather than reimplementing runtime logic.

**Verification:** `pnpm -C packages/editor-react test -- editor-agent-review`

### U4.3 React Proposal Apply, Reject, Stale, and Checkpoint Semantics

**Goal:** Ensure React confirm/reject behavior uses the core executor and React controller history boundary exactly once.

**Requirements:** R8-R11, AE2, AE4.

**Dependencies:** U4.2.

**Files:**

- `packages/editor-react/src/hooks/useAgentReview.ts`
- `packages/editor-react/src/__tests__/editor-agent-review.test.tsx`
- `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**

- `reject()` only marks state rejected when a proposal exists; it does not write document or call runtime.
- `confirm()` calls `applyAgentProposalToDocument` with current `controller.exportDocument()` and current materials.
- On `ok: false`, preserve document and history; map `reason: "stale"` to stale state and `reason: "apply_failed"` to apply-failed state.
- On success, call controller `applyDocument` with `source: "host"` and `ApplyDocumentHistoryPolicy.CHECKPOINT`.
- Do not call controller actions step-by-step for proposal apply.
- Do not manually clear selection after `applyDocument`; assert selection is cleared by document apply.
- Preserve `applySummary` for UI display or future diagnostics, but do not persist it into controller state.

**Patterns to follow:**

- `packages/editor/src/stores/editor/actions/agent.actions.ts`
- `packages/editor-react/src/controller/editorController.ts`
- `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Test scenarios:**

- Happy path: confirm after pump proposal updates document and calls `onDocumentChange` once with `kind: "applyDocument"`, `source: "host"` and `historyPolicy: CHECKPOINT`.
- Happy path: undo after successful apply returns to the pre-apply document.
- Happy path: successful apply clears selected node IDs without a second document change.
- Edge case: proposal generated from target snapshot still applies if live selection changes but target document content is unchanged.
- Error path: stale result leaves controller document, history and `onDocumentChange` untouched.
- Error path: apply failed leaves controller document, history and `onDocumentChange` untouched.
- Error path: preview/display mode and not-configured state disable apply.
- Edge case: `partial_proposal` with applicable steps can apply; `partial_proposal` with zero steps cannot apply.

**Execution note:** Include controller-level proof because the most likely regression is forgetting `CHECKPOINT` and silently clearing history.

**Verification:** `pnpm -C packages/editor-react test -- editor-agent-review editor-controller`

### U4.4 React Agent Drawer UI, I18n, CSS, and Accessibility

**Goal:** Add the React Agent drawer and align visible UI semantics with Vue U3 review behavior.

**Requirements:** R7, R10, R12-R13, AE2, AE3, AE5.

**Dependencies:** U4.2, U4.3.

**Files:**

- `packages/editor-react/src/components/AgentDrawer.tsx`
- `packages/editor-react/src/i18n/messages.ts`
- `packages/editor-react/style.css`
- `packages/editor-react/src/__tests__/editor-agent-review.test.tsx`

**Approach:**

- Render a right-side fixed drawer using React package CSS conventions and existing `ek-editor-react__agent-*` layout classes where they still fit the review semantics.
- Add or revise messages for target summary, run/apply/cancel/reject, timeline, tool summary, domain diff groups, unresolved, warnings, skipped context, runtime errors, not configured, incompatible, provider error, apply failed, stale, applied, rejected, readonly and disabled reasons.
- Keep tool summaries collapsed with native disclosure semantics.
- Group domain diff by created nodes, moved nodes, created pipes, reconnected pipes, text changes, name changes and device info changes.
- Render unresolved separately from applicable diff.
- Render context budget/redaction warnings, validation issues, risk items and skipped summaries in a warnings area.
- Add `role="dialog"`, `aria-modal="true"` and `aria-labelledby`.
- Focus prompt textarea on open; close on Escape; let shell restore focus to the toolbar Agent button after close.
- Close/Cancel only close the drawer. Reject marks proposal rejected. Apply calls hook confirm.

**Patterns to follow:**

- `packages/editor/src/app/components/AgentDrawer.vue`
- `packages/editor-react/src/components/datasets/DataSourcesDrawer.tsx`
- `packages/editor-react/style.css`
- `packages/editor-react/src/i18n/messages.ts`

**Test scenarios:**

- Happy path: drawer displays proposal timeline, created nodes, created pipes, device info changes and apply action.
- Happy path: unresolved, warnings, skipped context and runtime errors appear in separate sections.
- Edge case: no target disables Run and displays target required message.
- Edge case: readonly mode disables Run/Apply and explains why apply is unavailable.
- Error path: not configured, incompatible, provider error, apply failed, stale, applied and rejected statuses have assertable text.
- Accessibility: dialog attributes are present, textarea receives focus on open, Escape closes drawer, run/reject/cancel/apply are button controls.
- Safety: DOM does not contain raw prompt, raw provider response, reasoning markers, authorization headers or API-key-like strings from malicious runtime summaries.

**Verification:** `pnpm -C packages/editor-react test -- editor-agent-review`

### U4.5 ReactEditorShell and Toolbar Agent Wiring

**Goal:** Wire the hook and drawer into the React shell without disturbing existing toolbar, layout, data source and canvas behavior.

**Requirements:** R1-R5, R10, R12, AE1, AE5.

**Dependencies:** U4.1-U4.4.

**Files:**

- `packages/editor-react/src/ReactEditorShell.tsx`
- `packages/editor-react/src/components/EditorToolbar.tsx`
- `packages/editor-react/src/__tests__/editor-agent-review.test.tsx`
- `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**

- Add optional `onOpenAgent` and `agentOpen` props to `EditorToolbar`, following the existing optional `onOpenDataSources` pattern.
- Toolbar should only render the Agent button when shell passes an `onOpenAgent` callback. Toolbar does not inspect runtime config.
- Shell computes `agentEnabled` as editable mode plus non-null `agentRuntime`.
- Shell stores `agentOpen` and the last Agent button ref for focus return.
- Shell creates `useAgentReview` with controller, messages/locale context, runtime, target, policies, extra context and editable flag.
- Close drawer without resetting review state unless runtime becomes `null`.
- If `agentRuntime` becomes `null`, close drawer and reset review state; in-flight runtime responses must be ignored through the hook run token.
- If mode changes to preview/display while drawer is open, keep drawer readable but disable run/apply.
- Keep toolbar layout stable by preserving existing horizontal overflow behavior and non-shrinking buttons.

**Patterns to follow:**

- `packages/editor/src/app/EditorShell.vue`
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor-react/src/ReactEditorShell.tsx`
- `packages/editor-react/src/components/EditorToolbar.tsx`

**Test scenarios:**

- Happy path: no runtime means no Agent toolbar button.
- Happy path: display/preview mode with runtime still hides Agent entry.
- Happy path: edit mode with runtime shows Agent button and opens drawer.
- Accessibility: clicking close or pressing Escape closes drawer and returns focus to Agent button.
- Lifecycle: runtime prop changes to `null` while drawer is open closes drawer and resets review.
- Lifecycle: mode changes away from edit disables run/apply without writing document.
- Regression: data source toolbar button, import/export, zoom and hotkey/export tests still pass.

**Verification:** `pnpm -C packages/editor-react test -- editor-agent-review toolbar-hotkeys-export`

### U4.6 React Verification Matrix and Drift Guard

**Goal:** Tie the React U4 implementation to the same parity and package-boundary guarantees as Vue U3.

**Requirements:** R1-R14, AE1-AE6.

**Dependencies:** U4.1-U4.5.

**Files:**

- `packages/editor-react/src/__tests__/editor-agent-review.test.tsx`
- `packages/editor-react/src/__tests__/editor-controller.test.ts`
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**

- Build fixture helpers that mirror Vue U3 test data: materials, nodes, runtime responses, timeline events, malicious summaries and pump-station candidate intents.
- Ensure hook tests and drawer/shell tests share fixtures so runtime response behavior and DOM safety stay aligned.
- Add a public API test for provider-neutral Agent type exposure without runtime/provider exports.
- Add bundle/dependency guard coverage for runtime package and provider/server libraries.
- Keep tests in the existing React style: `react-dom/client`, `act`, mocked `createStage`, DOM text/class queries and no new Testing Library dependency.

**Test scenarios:**

- Acceptance trace: AE1-AE6 each has an explicit test assertion in `editor-agent-review`, public API or bundle guard tests.
- Boundary: React source scan remains Vue/Pinia/Vue-shell-free after Agent files are added.
- Boundary: React package manifest and Vite external config do not contain runtime package or provider SDKs.
- Quality: TypeScript catches all Agent payload parsing through `unknown` plus type guards, not `any`.
- Regression: existing controller, toolbar and public API tests remain meaningful after Agent additions.

**Verification:** `pnpm -C packages/editor-react test -- editor-agent-review editor-controller editor-react-public-api editor-react-bundle-externalization toolbar-hotkeys-export`

---

## Verification Contract

### Automated Gates

- `pnpm -C packages/editor-react test -- editor-agent-review`
- `pnpm -C packages/editor-react test -- editor-controller`
- `pnpm -C packages/editor-react test -- editor-react-public-api editor-react-bundle-externalization toolbar-hotkeys-export`
- `pnpm -C packages/editor-react typecheck`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm format:check`

### Acceptance Trace

- AE1 is covered by U4.1 and U4.5 no-runtime/non-edit shell tests plus boundary tests.
- AE2 is covered by U4.2 hook happy-path tests, U4.4 drawer rendering tests and U4.3 controller apply tests.
- AE3 is covered by U4.2 sanitizer tests and U4.4 DOM safety tests.
- AE4 is covered by U4.3 stale/apply-failed no-write tests.
- AE5 is covered by U4.5 runtime-null, mode-change and focus lifecycle tests.
- AE6 is covered by U4.1/U4.6 public API and bundle externalization tests.

### Quality Gates

- React package source remains free of Vue, Pinia and `@ek-aiot/2d-editor` imports.
- React package does not import or depend on `@ek-aiot/2d-editor-agent-runtime`, provider SDKs, AI SDKs, LangChain/LangGraph or MCP SDK.
- Runtime response parsing uses `unknown` plus type guards or validators; no `any`.
- All runtime-provided visible strings are sanitized before UI state or DOM rendering.
- Confirm success creates exactly one controller document change with `CHECKPOINT`.
- Stale and apply-failed paths do not mutate document/history.
- U4 does not modify core Agent behavior or runtime package surfaces except to fix a separately identified blocker.

---

## Definition of Done

- `ReactEditorShellProps` exposes the full provider-neutral Agent prop surface needed for target, redaction, budget, safe summary, device policy and extra context.
- React package re-exports only provider-neutral core Agent types, or tests explicitly prove host integration can type against those contracts without runtime/provider exports.
- `useAgentReview` implements target resolution, context build, runtime request with `source: "react"`, response normalization, compatibility checks, unsafe payload scanning, visible text sanitization, proposal compile, run race handling, reject and confirm.
- `AgentDrawer` renders prompt, target summary, sanitized timeline, domain diff, unresolved, warnings/skipped, runtime errors and all required review statuses.
- Agent entry appears only in edit mode with a runtime; no-runtime and preview/display behavior remains unchanged.
- Confirm success applies `nextDocument` through React controller as one `CHECKPOINT` history entry with `source: "host"`, and undo returns to the pre-apply document.
- Stale, apply failed, not configured, empty proposal, readonly mode and rejected/applied states cannot write document.
- Drawer has dialog semantics, Escape close, prompt focus on open and focus return to toolbar Agent button on close.
- React i18n and CSS no longer express the old Agent audit/debug/raw diff mental model in the new drawer.
- React bundle and public API guard tests prevent runtime/provider/server/Vue/Pinia dependencies.
- All Verification Contract automated gates pass.
- Implementation ends with no abandoned debug code, temporary fixture leakage or unused old Agent styles/types.

---

## Appendix

### Deferred Work

- U5 runtime package, DeepSeek adapter, endpoint guards and playground host wiring.
- Runtime server prompt redaction, safe logger and diagnostics implementation.
- Extracting shared Vue/React Agent review helper into core after both shells stabilize.
- Explicit rect drawing/selection UI in React stage.
- React playground real-provider smoke.
- before/after thumbnails, ghost overlay, JSON diff and provider debug log.
