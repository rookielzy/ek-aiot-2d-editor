---
title: "feat: Detail React agent panel and controller integration unit"
type: feat
status: completed
date: 2026-05-18
origin: docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md
---

# feat: Detail React agent panel and controller integration unit

## Summary

本文档细化父计划 Unit 4：为 `@ek-aiot/2d-editor-react` 提供可选 Agent 入口、React Agent 面板、候选变更
预览和基于 `createEditorController` 的确认应用流程。

Unit 4 与 Vue Unit 3 行为对齐，但实现边界不同：React 侧的读写入口是 `EditorController`，
尤其是 `controller.getSnapshot()`、`controller.exportDocument()` 和
`controller.applyDocument(candidate, { source: "user", historyPolicy: CHECKPOINT })`。React 包不创建
模型 provider，不调用 AI SDK，不持有 API key；它只消费 host 注入的 `agentRuntime`，并保持
React/ReactDOM/Konva peer dependency 姿态。

---

## Problem Frame

父计划要求 Vue 与 React shell 都能提供 Agent 原生能力：读取当前文档与选中态、执行只读质检、展示候选
变更，并在用户确认后应用。Unit 3 已把 Vue 侧拆成 host-injected runtime + session + drawer + preview
+ store apply boundary。Unit 4 需要在 React 侧实现同等能力，但不能照搬 Vue 的 Pinia 模式。

React package 当前已经围绕 `createEditorController` 建立了更清晰的 host action surface：controller
拥有 snapshot、document export/apply、binding values、materials、mode、selection 和 actions。风险在
于 snapshot 中包含 `bindingValues`，而 `ReactEditorShellContent` 还会把 runtime dataset polling values
合并进 controller。Agent 请求若直接序列化 snapshot，会把运行态值泄漏给 runtime/model。另一个风险是
外部宿主可以传入自有 controller；Agent 面板必须作用于该 controller，但不能重建、替换或重置它。

因此 Unit 4 的核心目标是：

1. React package 只增加可选 `agentRuntime` prop 和 UI，不增加 AI/model 运行时依赖。
2. Agent request 只从 `controller.exportDocument()`、选中 ids、materials、mode、required keys 和变量名
   构建安全上下文。
3. 候选 proposal 在确认前不改变 controller document；确认后通过 controller 的 document apply boundary
   产生 undoable change 和 `onDocumentChange` meta。
4. preview/display 模式允许 audit，但阻止 proposal apply。

---

## Parent Unit Analysis

- 父计划 Unit 4 原始文件列表没有包含 public types、package/vite boundary、CSS、shell integration tests
  和 controller apply/stale guard tests。React 侧这些都需要单独拆出。
- 父计划要求“保持 React package peer dependency posture”。当前 `packages/editor-react/package.json`
  只有 `@ek-aiot/2d-editor-core` dependency，`react`、`react-dom`、`konva` 为 peer；Unit 4 只能增加
  model-free `@ek-aiot/2d-editor-agent`，不能加入 AI SDK/provider SDK。
- 父计划要求“避免共享组件代码导致框架耦合”。React 侧可以复用 Unit 1/2/3 的类型和行为决策，但不应
  import Vue components/composables 或 `packages/editor`。
- `ReactEditorShell.tsx` 当前已经计算 `runtimeDatasetVariables`，但 Agent 只能发送变量名，不能发送变量
  值。
- `controller.exportDocument()` 当前测试保证不会包含 mode、bindingValues、materials；这是 Agent read
  boundary 的基础。
- `controller.applyDocument()` 支持 `ApplyDocumentHistoryPolicy.CHECKPOINT`，并触发 `onDocumentChange`
  meta；这是确认应用 proposal 的基础。
- `DataSourcesDrawer.tsx` 提供了 React drawer、controller hooks、dataset test session、runtime
  variable handling 和现有 CSS class 的参考模式。

---

## Requirements

- R1. `ReactEditorShell` 新增可选 `agentRuntime` prop；未提供时 UI、controller 行为和 bundle 行为与当前
  版本一致。
- R2. React package 可依赖模型无关的 `@ek-aiot/2d-editor-agent` 类型/契约，但不得依赖 `ai`、
  `@ai-sdk/*`、MCP SDK、provider SDK、Vue、Pinia 或 `@ek-aiot/2d-editor`。
- R3. Toolbar 在 `agentRuntime` 存在时显示 Agent 入口；入口在 edit/preview/display 均可打开，只是写入
  能力按 mode 禁用。
- R4. Agent request context 必须来自 `controller.exportDocument()`、`snapshot.selectedNodeIds`、
  `snapshot.materials` summary、`snapshot.mode`、runtime dataset variable names 和 required binding keys。
- R5. Agent request、session state、event payload 和 tests 不得包含真实 `snapshot.bindingValues`、
  `bindingValues` prop、runtime dataset variable values、polling mapped values、dataset test values 或
  provider secrets。
- R6. 支持 audit flow：调用 host runtime，展示 grouped issues、affected node names、severity/status、
  tool calls/audit id 和错误状态。
- R7. 支持 proposal flow：输入用户请求，展示 pending proposal summary、risk、affected nodes 和 domain
  diff，确认前不调用 controller 写操作。
- R8. 应用 proposal 前必须校验 candidate document 存在且合法、proposal 未过期、当前 document 仍匹配
  baseline，并且当前 mode 是 edit。
- R9. 确认应用必须调用
  `controller.applyDocument(candidateDocument, { source: "user", historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT })`。
- R10. 应用成功后必须产生 undoable change，并通过 `onDocumentChange` 暴露 `kind: "applyDocument"`、
  `source: "user"`、`historyPolicy: "checkpoint"`。
- R11. preview/display 模式禁止 apply；audit 可继续运行。
- R12. 拒绝 proposal 必须记录 denied 状态并调用 host runtime approval/denial hook（若提供），不触发
  controller mutation。
- R13. Agent UI 文案纳入 `ReactEditorMessages`，支持 host `messages` override。
- R14. 新增 Agent UI 使用 `packages/editor-react/style.css` 中的 `ek-editor-react__*` class 体系；不引入
  Tailwind、Vue CSS 或新的 UI 库。
- R15. 单元测试覆盖 public API、dependency boundary、safe session、panel UI、change preview、controller
  apply、external controller stability、readonly gating 和 leak prevention。

**Parent trace:** 本计划推进父计划 R1, R2, R3, R4, R5, R6, R8，来源为
`docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`。

---

## Scope Boundaries

- 不实现 AI SDK runtime、model provider、API key/env 配置、`/api/agent` endpoint 或 prompt loop；这些属于
  Unit 2。
- 不从 React package import playground runtime、Vue package、Vue components 或 Pinia store。
- 不实现 Vue Agent panel；Vue 侧属于 Unit 3。
- 不实现 MCP server；MCP adapter 属于 Unit 5。
- 不自动生成完整生产组态，不调用外部业务系统，不后台无人值守执行。
- 不把 `snapshot.bindingValues`、runtime dataset variable values 或 dataset test results 发送给
  `agentRuntime`。
- 不允许 raw JSON patch 直接写 controller state；React UI 只接受 Unit 1/2 契约包装后的 candidate
  proposal。
- 不把 Agent panel 的 CSS 写入独立包或 runtime style injection；继续通过 `packages/editor-react/style.css`
  和 build-style 流程产出。

### Deferred to Follow-Up Work

- Streaming assistant response、多轮消息历史和持久化 audit timeline。
- 细粒度 action-level patch apply；MVP 以 candidate `EditorDocument` 通过 `controller.applyDocument()`
  应用。
- React playground 正式接入 Unit 2 endpoint；可在 Unit 6 文档/示例阶段统一处理。
- Vue/React Agent UI 抽象成共享设计 token 或跨框架 schema；当前先保持框架内实现简单。

---

## Context & Research

### Relevant Code and Patterns

- `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`: 父计划，定义 Unit 4 初始目标。
- `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`: Unit 1 领域工具、proposal、diff 和
  privacy boundary。
- `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`: Unit 2 host runtime、approval/denial
  和 `/api/agent` contract。
- `docs/plans/2026-05-18-003-feat-vue-agent-panel-unit3-plan.md`: Unit 3 Vue 行为目标，可作为 parity
  reference，但不能作为 React implementation source。
- `packages/editor-react/src/ReactEditorShell.tsx`: React shell 入口，持有 controller provider、resolved
  materials、runtime dataset variables、binding value merge、toolbar、drawer 和 layout。
- `packages/editor-react/src/controller/editorController.ts`: React 侧 action surface；`exportDocument()`、
  `applyDocument()`、snapshot、revision、`onDocumentChange` meta 和 history policy 在这里定义。
- `packages/editor-react/src/components/EditorToolbar.tsx`: toolbar 按钮、readonly gating、import/export 和
  controller apply 示例。
- `packages/editor-react/src/components/datasets/DataSourcesDrawer.tsx`: drawer UI、controller hooks、
  dataset test session 和 runtime variable handling 的最近模式。
- `packages/editor-react/src/hooks/useRuntimeDatasetTestSession.ts`: React hook 的 fetch injection、variables、
  mapped values 和 conflicts 模式；Agent hook 应避免把这些 values 纳入 request。
- `packages/editor-react/src/i18n/messages.ts`: `ReactEditorMessages`、默认中文文案和 deep partial merge。
- `packages/editor-react/style.css`: React package 全部 UI class 和 responsive drawer/panel 样式。
- `packages/editor-react/src/__tests__/runtime-datasets-ui.test.tsx`: `createRoot` + `act` UI test 模式和
  drawer interaction 样例。
- `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`: toolbar、controller provider、mode
  gating、export/import 和 feedback 测试模式。
- `packages/editor-react/src/__tests__/editor-controller.test.ts`: `applyDocument` checkpoint、undo 和
  `onDocumentChange` meta 的现有覆盖。
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`: package/vite dependency
  boundary 测试模式。
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`: public API 和 Vue/Pinia-free source
  scan 模式。

### Institutional Learnings

- `docs/solutions/` 当前不存在；本计划没有可引用的历史 learnings。

### External References

- 未使用外部研究。Unit 4 只涉及仓库内 React shell、controller、CSS、i18n 和既有 Agent 契约；不引入新的
  外部库或 framework API。

---

## Key Technical Decisions

- **Use host-injected `agentRuntime` prop.** React package owns UI/controller apply; host owns model/runtime.
- **Model-free dependency only.** If public types need Unit 1 structures，React package may depend on
  `@ek-aiot/2d-editor-agent` and externalize it; AI SDK/provider/MCP packages remain forbidden.
- **React hook owns session state.** `useEditorAgentSession` stores request status, latest audit, latest proposal,
  stale guards and approval/denial status with `useState`/`useRef` rather than controller state.
- **Never serialize full controller snapshot.** Snapshot contains binding values; Agent request builder must pick
  safe fields deliberately.
- **Use document hash/baseline, not revision alone, for stale checks.** Controller revision changes for mode,
  binding values and non-document updates; stale proposal checks should compare exported document baseline/hash.
- **Use `controller.applyDocument` with `CHECKPOINT`.** This preserves controller semantics, undo and
  `onDocumentChange` metadata without bypassing headless normalizers.
- **Respect externally supplied controller.** Agent shell integration must use `props.controller ?? ownedController`
  exactly like the rest of shell and must not recreate it when `agentRuntime` changes.
- **CSS extends existing `ek-editor-react__*` system.** Agent drawer should look like an editor tool surface and
  reuse compact card/button/status patterns.
- **Parity via tests, not shared components.** Vue/React should expose equivalent behavior through their own UI
  implementation and shared domain/runtime contracts.

---

## Open Questions

### Resolved During Planning

- Unit 4 是否直接调用 AI SDK？A：不调用。AI SDK 属于 Unit 2 host runtime。
- Unit 4 是否共享 Vue Unit 3 组件？A：不共享组件。只共享行为契约和 Unit 1/2 类型。
- Unit 4 是否通过 `controller.actions.checkpointHistory()` 再 `applyDocument()`？A：不建议。React
  controller 已有 `applyDocument(..., historyPolicy: CHECKPOINT)`，应使用这条统一边界。
- Unit 4 是否用 controller `revision` 判定 stale？A：不能单独依赖 revision；它包含非 document 变化。
  应使用 baseline document/hash。
- Unit 4 是否能在 display mode apply proposal？A：不能。只读模式允许 audit，禁止写入。

### Deferred to Implementation

- `EditorAgentRuntime` 是否由 `packages/editor` 与 `packages/editor-react` 各自定义还是迁到
  `@ek-aiot/2d-editor-agent`：实现时以 Unit 1/3 已落地形态为准，但 React package 不应 import Vue package。
- Candidate document validation 的具体函数：若 Unit 1 提供 validator 使用 Unit 1；否则通过 core parse /
  headless apply boundary 做最小校验。
- Approval audit hook 失败是否阻塞本地 apply：建议不阻塞已确认的本地 apply，但必须显示非阻塞警告并 emit
  redacted event。
- Agent drawer 是否用 portal：当前 DataSourcesDrawer 不使用 portal，Agent 可先保持同层 fixed drawer；若
  z-index/focus 需要再评估。

---

## Output Structure

    packages/editor-react/
      package.json
      vite.config.ts
      style.css
      src/
        index.ts
        ReactEditorShell.tsx
        types/
          agent.ts
        components/
          EditorToolbar.tsx
          agent/
            AgentPanel.tsx
            AgentChangePreview.tsx
            AgentIssueList.tsx
        hooks/
          useEditorAgentSession.ts
        i18n/
          messages.ts
        __tests__/
          agent-public-api-boundary.test.ts
          agent-session.test.tsx
          agent-panel.test.tsx
          agent-change-preview.test.tsx
          agent-apply-boundary.test.ts
          react-shell-agent-integration.test.tsx

The tree is explicit for planning. Implementation may merge tiny display components if readability improves, but
the public runtime contract, controller apply boundary and dependency tests must remain separate concerns.

---

## High-Level Technical Design

```mermaid
flowchart TB
  Host["Host / React app"]
  Runtime["agentRuntime prop"]
  Shell["ReactEditorShell"]
  Controller["EditorController"]
  Toolbar["EditorToolbar Agent button"]
  Hook["useEditorAgentSession"]
  Panel["AgentPanel"]
  Preview["AgentChangePreview"]
  Apply["controller.applyDocument CHECKPOINT"]

  Host --> Runtime
  Host --> Shell
  Runtime --> Shell
  Shell --> Controller
  Shell --> Toolbar
  Shell --> Hook
  Toolbar --> Panel
  Panel --> Hook
  Hook --> Runtime
  Panel --> Preview
  Preview --> Apply
  Apply --> Controller
```

### Runtime Contract Shape

> Directional contract only. Implementation should align names with Unit 2 client and Unit 3 Vue runtime type.

| Method | Purpose | Mutation |
|---|---|---|
| `run(request)` | Send audit/proposal request to host runtime | No direct controller mutation |
| `respondToApproval(response)` | Optional approval/denial audit hook | No direct controller mutation |

### Mode Policy

| Controller mode | Open panel | Audit | Propose | Apply proposal |
|---|---|---|---|---|
| `edit` | Yes | Yes | Yes | Yes, after confirmation |
| `preview` | Yes | Yes | Optional preview-only proposal, apply disabled | No |
| `display` | Yes | Yes | Disabled by default | No |

### Safe Context Rules

| Data | Agent request allowed? | Notes |
|---|---|---|
| `controller.exportDocument()` | Yes | Clone, no runtime fields |
| `snapshot.selectedNodeIds` | Yes | Copy array |
| `snapshot.materials` summary | Yes | type/name/category/dimensions/renderType only |
| `snapshot.mode` | Yes | Used for write gating and prompt context |
| `collectRequiredBindingKeys(controller.exportDocument())` | Yes | Derived from document |
| Runtime dataset variable names | Yes | Names only |
| `snapshot.bindingValues` | No | Contains live runtime/display values |
| `bindingValues` prop / `initialBindingValues` | No | Host runtime values |
| Runtime dataset variable values | No | Includes tokens/session inputs |
| `runtimeDatasetPolling.values` | No | Current mapped telemetry |
| Dataset test session values/raw response | No | Drawer-only preview data |

---

## Implementation Units

### U1. Public Agent Contract and Dependency Boundary

**Goal:** Add React package Agent types and dependency boundary without introducing model/runtime SDKs or Vue
coupling.

**Requirements:** R1, R2, R13, R15

**Dependencies:** Parent Unit 1 for `@ek-aiot/2d-editor-agent` types; Unit 3 if sharing a compatible runtime type
shape through the domain package.

**Files:**
- Modify: `packages/editor-react/package.json`
- Modify: `packages/editor-react/vite.config.ts`
- Create: `packages/editor-react/src/types/agent.ts`
- Modify: `packages/editor-react/src/index.ts`
- Modify: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- Modify: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- Create: `packages/editor-react/src/__tests__/agent-public-api-boundary.test.ts`
- Read: `packages/editor-agent/src/types.ts`

**Approach:**
- Define/export `ReactEditorAgentRuntime`, request/response/proposal/approval UI-facing types.
- Prefer type-only imports from `@ek-aiot/2d-editor-agent` for issue/diff/proposal structures.
- If dependency is needed, add `@ek-aiot/2d-editor-agent` to dependencies and externalize it in Vite.
- Extend public API tests to assert Agent types/props are exported while Vue/Pinia remain absent.
- Add source/package scans for forbidden imports: `ai`, `@ai-sdk/*`, MCP SDK, provider SDKs, `vue`, `pinia`,
  `@ek-aiot/2d-editor`, and playground agent files.

**Test scenarios:**
- Happy path: package public API exports React Agent runtime/types and preserves existing exports.
- Happy path: package dependency/external config includes only model-free Agent package if needed.
- Security: source scans find no AI SDK/provider/MCP/Vue/Pinia/playground imports.
- Compatibility: existing React public API and bundle externalization tests remain green.

**Verification:**
- `pnpm -C packages/editor-react test -- src/__tests__/agent-public-api-boundary.test.ts`
- `pnpm -C packages/editor-react typecheck`

---

### U2. ReactEditorShell Opt-In Prop and Toolbar Entry

**Goal:** Add the optional Agent entry point to `ReactEditorShell` and `EditorToolbar` without changing default
behavior.

**Requirements:** R1, R3, R11, R13, R14, R15

**Dependencies:** U1

**Files:**
- Modify: `packages/editor-react/src/ReactEditorShell.tsx`
- Modify: `packages/editor-react/src/components/EditorToolbar.tsx`
- Modify: `packages/editor-react/src/i18n/messages.ts`
- Modify: `packages/editor-react/style.css`
- Create: `packages/editor-react/src/__tests__/react-shell-agent-integration.test.tsx`
- Read: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`

**Approach:**
- Add optional `agentRuntime?: ReactEditorAgentRuntime` prop to `ReactEditorShellProps`.
- Add optional shell events such as `onAgentError`, `onAgentAuditComplete`,
  `onAgentProposalApplied`, `onAgentProposalDenied` if the runtime/session payloads need host visibility.
- Add `agentPanelOpen` state inside `ReactEditorShellContent`.
- Pass `agentEnabled` / `onOpenAgent` to `EditorToolbar`.
- Place Agent button outside the current `!readonlyMode` editing block so audit is available in preview/display.
- Add `messages.agent` and `messages.toolbar.agent` as needed; support `messages` override through
  `resolveReactEditorMessages()`.
- Add minimal CSS for toolbar button state and panel backdrop if not covered by generic classes.

**Test scenarios:**
- Happy path: without `agentRuntime`, shell output and toolbar controls match current behavior.
- Happy path: with `agentRuntime`, toolbar renders Agent button and opens panel.
- Edge case: display mode still renders Agent entry while edit-only buttons remain hidden.
- Edge case: opening Agent panel does not open/close DataSourcesDrawer.
- I18n: custom `messages.agent.title` / toolbar label override appears in UI.

**Verification:**
- `pnpm -C packages/editor-react test -- src/__tests__/react-shell-agent-integration.test.tsx`

---

### U3. Safe React Agent Session Hook

**Goal:** Build a React hook that constructs sanitized requests, calls the injected runtime, and tracks audit /
proposal / denial state.

**Requirements:** R4, R5, R6, R7, R8, R11, R12, R15

**Dependencies:** U1, U2, Unit 2 runtime response contract.

**Files:**
- Create: `packages/editor-react/src/hooks/useEditorAgentSession.ts`
- Create: `packages/editor-react/src/__tests__/agent-session.test.tsx`
- Read: `packages/editor-react/src/hooks/useRuntimeDatasetTestSession.ts`
- Read: `packages/editor-react/src/ReactEditorShell.tsx`
- Read: `packages/editor-react/src/controller/editorController.ts`

**Approach:**
- Accept explicit safe resolvers:
  - `getDocument: () => controller.exportDocument()`
  - `getSelectedNodeIds: () => controller.getSnapshot().selectedNodeIds`
  - `getMaterials: () => controller.getSnapshot().materials`
  - `getMode: () => controller.getSnapshot().mode`
  - `getRuntimeDatasetVariableNames: () => string[]`
  - `getRequiredBindingKeys: () => readonly string[]`
- Do not accept `bindingValues`, `snapshot`, `runtimeDatasetVariables` value object or dataset test result values
  in the public hook input.
- Use `useRef` request sequence to ignore stale async responses.
- Store baseline document/hash with every proposal.
- Track `idle | loading | success | error`, latest audit result, latest pending proposal, latest audit id/tool
  calls and approval/denial state.
- Provide `runAudit()`, `requestProposal()`, `rejectProposal()`, `recordApprovalResponse()` and state reset helpers.

**Test scenarios:**
- Happy path: audit request includes safe document, selected ids, mode, material summary and required keys.
- Happy path: proposal request stores baseline document/hash and pending proposal.
- Security: serialized runtime request excludes `snapshot.bindingValues`, host `bindingValues`, runtime variable
  values and polling mapped values.
- Edge case: runtime error sets displayable error state without mutating controller.
- Edge case: older response arriving after a newer request is ignored.
- Edge case: `rejectProposal()` records denied state and calls runtime denial hook without controller writes.

**Verification:**
- `pnpm -C packages/editor-react test -- src/__tests__/agent-session.test.tsx`

---

### U4. Agent Panel Drawer and Audit UI

**Goal:** Implement the React Agent drawer with audit/proposal controls and grouped issue display.

**Requirements:** R3, R6, R7, R11, R13, R14, R15

**Dependencies:** U2, U3

**Files:**
- Create: `packages/editor-react/src/components/agent/AgentPanel.tsx`
- Create: `packages/editor-react/src/components/agent/AgentIssueList.tsx`
- Modify: `packages/editor-react/src/ReactEditorShell.tsx`
- Modify: `packages/editor-react/style.css`
- Create: `packages/editor-react/src/__tests__/agent-panel.test.tsx`
- Read: `packages/editor-react/src/components/datasets/DataSourcesDrawer.tsx`
- Read: `packages/editor-react/src/__tests__/runtime-datasets-ui.test.tsx`

**Approach:**
- Match `DataSourcesDrawer` structure: fixed backdrop, right-side drawer, header with close, compact body sections.
- Use existing `ek-editor-react__button`, `panel-card`, `helper-text`, status classes where possible.
- Provide prompt textarea, audit button and proposal button. Proposal button is disabled when mode is not edit.
- Render audit issues grouped by severity/category and resolve affected node names from `controller.getSnapshot()`.
- Render runtime/audit metadata as compact rows, not raw JSON dumps.
- Keep loading/error/empty states concise and recoverable.

**Test scenarios:**
- Happy path: drawer opens, closes and displays localized title/actions.
- Happy path: clicking audit calls session audit and renders grouped issues.
- Happy path: affected node ids resolve to current node names.
- Edge case: unknown affected node id falls back to id.
- Edge case: runtime error displays concise error and keeps controls usable.
- Mode gating: proposal button disabled in preview/display while audit remains enabled.

**Verification:**
- `pnpm -C packages/editor-react test -- src/__tests__/agent-panel.test.tsx`

---

### U5. Agent Change Preview

**Goal:** Show proposal summary, risk, affected nodes and domain diff before approval.

**Requirements:** R7, R8, R11, R13, R14, R15

**Dependencies:** U3, U4, Unit 1 proposal/diff types.

**Files:**
- Create: `packages/editor-react/src/components/agent/AgentChangePreview.tsx`
- Create: `packages/editor-react/src/__tests__/agent-change-preview.test.tsx`
- Modify: `packages/editor-react/style.css`
- Read: `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`

**Approach:**
- Accept normalized UI proposal: id, summary, risk, affected node ids/names, diff records, candidate document
  status and stale/malformed status.
- Render summary first, then grouped expandable details for canvas, nodes, bindings, rules, datasets and unknown
  categories.
- Mark high-risk operations such as delete, replace-document, bulk dataset changes and unknown diff.
- Approve button requires edit mode, valid candidate document, non-stale baseline and no active apply.
- Reject button is available for pending proposals and never mutates controller.
- Do not render whole candidate document by default.

**Test scenarios:**
- Happy path: proposal summary, risk, affected nodes and diff groups render.
- Happy path: expandable diff details show before/after summaries without dumping full document.
- Edge case: empty diff disables approve and renders no-change state.
- Edge case: high-risk/delete diff displays high-risk indicator.
- Edge case: stale or malformed proposal disables approve.
- Mode gating: approve disabled outside edit mode.

**Verification:**
- `pnpm -C packages/editor-react test -- src/__tests__/agent-change-preview.test.tsx`

---

### U6. Controller Apply Boundary and Stale Proposal Guard

**Goal:** Apply approved candidate documents through `EditorController` with checkpoint history and prove
undoability.

**Requirements:** R8, R9, R10, R11, R12, R15

**Dependencies:** U3, U5

**Files:**
- Modify: `packages/editor-react/src/hooks/useEditorAgentSession.ts`
- Modify: `packages/editor-react/src/components/agent/AgentChangePreview.tsx`
- Create: `packages/editor-react/src/__tests__/agent-apply-boundary.test.ts`
- Read: `packages/editor-react/src/controller/editorController.ts`
- Read: `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**
- Implement `applyProposal()` as a session/controller integration helper or shell callback.
- Before applying:
  - verify current mode is edit
  - verify proposal status is pending
  - verify candidate document exists and validates through Unit 1/core boundary
  - verify current exported document matches proposal baseline/hash
- Apply with:
  `controller.applyDocument(candidateDocument, { source: "user", historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT })`.
- Mark proposal applied after success and emit/call host event with redacted payload.
- Notify runtime approval hook if present. If hook fails after local apply, keep local apply and expose
  non-blocking audit warning.
- Reject/deny path must not call `controller.applyDocument()`.

**Test scenarios:**
- Happy path: approve calls `controller.applyDocument()` exactly once with `source: "user"` and
  `historyPolicy: CHECKPOINT`.
- Happy path: `controller.actions.undo()` restores pre-Agent document after apply.
- Happy path: `onDocumentChange` receives `kind: "applyDocument"`, `source: "user"` and checkpoint policy.
- Edge case: stale baseline blocks apply and leaves document unchanged.
- Edge case: malformed/missing candidate blocks apply.
- Edge case: preview/display mode blocks apply.
- Edge case: denial calls runtime approval hook but does not mutate controller.

**Verification:**
- `pnpm -C packages/editor-react test -- src/__tests__/agent-apply-boundary.test.ts`

---

### U7. React Shell Integration and External Controller Stability

**Goal:** Wire the hook, drawer, preview and events into `ReactEditorShell` while preserving owned/external
controller semantics.

**Requirements:** R1, R3, R4, R5, R7, R8, R10, R12, R15

**Dependencies:** U2, U3, U4, U5, U6

**Files:**
- Modify: `packages/editor-react/src/ReactEditorShell.tsx`
- Modify: `packages/editor-react/src/index.ts`
- Modify: `packages/editor-react/src/__tests__/react-shell-agent-integration.test.tsx`

**Approach:**
- Instantiate `useEditorAgentSession` inside `ReactEditorShellContent` only when `agentRuntime` exists.
- Pass safe resolver functions into the hook:
  - `() => controller.exportDocument()`
  - `() => controller.getSnapshot().selectedNodeIds`
  - `() => controller.getSnapshot().materials`
  - `() => controller.getSnapshot().mode`
  - `() => Object.keys(runtimeDatasetVariables)`
  - `() => requiredBindingKeys`
- Never pass `controller.getSnapshot().bindingValues` or `runtimeDatasetPolling.values`.
- Render `AgentPanel` near `DataSourcesDrawer` and control it with independent state.
- Preserve external controller identity and state across prop changes, including `agentRuntime` changes.
- Emit redacted host callbacks for audit complete, proposal applied/denied and agent errors if the public contract
  includes them.

**Test scenarios:**
- Happy path: shell with owned controller can run audit against current document.
- Happy path: shell with external controller uses that controller and does not recreate/reset it.
- Happy path: two shell instances with different external controllers keep Agent sessions/proposals separate.
- Security: shell integration never passes binding values or runtime variable values to runtime.
- Edge case: unmounting while request is pending prevents stale state updates.
- Edge case: Agent drawer and DataSourcesDrawer can open/close independently.

**Verification:**
- `pnpm -C packages/editor-react test -- src/__tests__/react-shell-agent-integration.test.tsx`

---

### U8. CSS, Public API, and Parity Regression Pass

**Goal:** Finish React package styling, exports and parity/regression coverage so the feature is shippable without
breaking existing consumers.

**Requirements:** R2, R13, R14, R15

**Dependencies:** U1-U7

**Files:**
- Modify: `packages/editor-react/style.css`
- Modify: `packages/editor-react/src/index.ts`
- Modify: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- Modify: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- Create: `packages/editor-react/src/__tests__/agent-public-api-boundary.test.ts`
- Read: `docs/plans/2026-05-18-003-feat-vue-agent-panel-unit3-plan.md`

**Approach:**
- Add responsive CSS for Agent drawer, issue groups, proposal summary, diff records, risk badges and status rows.
- Keep classes under `ek-editor-react__agent-*` and reuse existing colors/tokens.
- Ensure CSS works under mobile and desktop widths without nested cards or text overflow.
- Extend public API/bundle tests so new Agent type exports are intentional and forbidden dependencies stay absent.
- Add a lightweight parity checklist test or test comments comparing React behaviors to Unit 3 acceptance:
  opt-in runtime, audit allowed in readonly, apply only in edit, proposal not live until approved, secrets excluded.

**Test scenarios:**
- Happy path: CSS class names used by components exist in `style.css`.
- Boundary: package exports expected Agent types and no unintended internal components.
- Boundary: dependency scans stay AI SDK/provider/MCP/Vue/Pinia-free.
- Regression: existing toolbar, datasets, panels and controller tests still pass.

**Verification:**
- `pnpm -C packages/editor-react test`
- `pnpm -C packages/editor-react typecheck`
- `pnpm format:check`

---

## Sequencing

1. U1 first: public types and dependency boundary prevent runtime leakage.
2. U2 next: shell/toolbar entry gives the UI a stable mount point.
3. U3 builds safe session/request machinery before UI triggers runtime calls.
4. U4 and U5 add audit and preview surfaces.
5. U6 implements the risky write boundary and should be complete before declaring UI done.
6. U7 wires the complete flow into `ReactEditorShell` and validates external controller behavior.
7. U8 closes CSS/API/parity/regression gaps.

---

## System-Wide Impact

- `packages/editor-react` gains optional Agent runtime prop, UI components, hook, CSS and i18n copy.
- Default React shell behavior remains unchanged when `agentRuntime` is omitted.
- React package may gain model-free `@ek-aiot/2d-editor-agent` dependency and Vite external entry.
- React package remains free of Vue, Pinia, AI SDK, MCP SDK and provider SDKs.
- Approved Agent proposal application goes through `controller.applyDocument()` and produces undoable history plus
  `onDocumentChange` meta.
- Existing React playgrounds/hosts can adopt the feature by supplying `agentRuntime`; they do not need package-level
  model dependencies.

---

## Risks

| Risk | Mitigation |
|---|---|
| AI SDK/provider leaks into React package | Host-injected runtime, package/source scans, Vite externalization tests |
| React implementation imports Vue package by convenience | Explicit forbidden import tests and separate React components |
| Runtime values leak through controller snapshot | Never serialize snapshot wholesale; hook accepts safe resolvers only |
| Stale proposal overwrites later edits | Baseline document/hash check before apply |
| Controller revision causes false stale blocks | Use document baseline/hash, not revision alone |
| External controller gets reset by Agent lifecycle | Tests with supplied controller and `agentRuntime` prop changes |
| Apply bypasses history/onDocumentChange | Use `controller.applyDocument(... CHECKPOINT)` and assert undo/meta |
| Readonly modes mutate document | Mode gating in hook, preview and apply tests |
| CSS grows inconsistent with existing React UI | Reuse `ek-editor-react__*` tokens/classes and responsive drawer pattern |
| Vue/React behavior drifts | Parity checklist against Unit 3 acceptance plus shared Unit 1/2 contracts |

---

## Acceptance Checklist

- `ReactEditorShell` works unchanged without `agentRuntime`.
- `ReactEditorShell` with `agentRuntime` shows Agent entry and opens/closes the panel.
- React package has no AI SDK/provider/MCP/Vue/Pinia/playground imports.
- Agent requests include document, selected ids, mode, material summary, required binding keys and runtime variable
  names only.
- Agent requests/session/events exclude `snapshot.bindingValues`, prop `bindingValues`, runtime dataset variable
  values and polling/test values.
- Audit results render grouped issues with affected node labels.
- Proposal preview renders summary, risk and grouped domain diff.
- Approve works only in edit mode and only for valid non-stale candidate documents.
- Apply calls `controller.applyDocument()` with `source: "user"` and checkpoint history policy.
- Undo restores the pre-Agent document after approval.
- `onDocumentChange` meta reflects Agent-approved document application.
- Reject/denial never mutates controller.
- React i18n supports Agent copy and host overrides.
- Agent CSS is included in `style.css` build output.
- `pnpm -C packages/editor-react test`, `pnpm -C packages/editor-react typecheck` and format checks pass.
