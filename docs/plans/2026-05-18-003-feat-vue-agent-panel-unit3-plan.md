---
title: "feat: Detail Vue agent panel and change preview unit"
type: feat
status: completed
date: 2026-05-18
origin: docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md
---

# feat: Detail Vue agent panel and change preview unit

## Summary

本文档细化父计划 Unit 3：在 Vue `EditorShell` 中加入可选 Agent 面板入口，支持画布质检、候选变更预览、
人工确认应用和基础审计状态展示。

Unit 3 的核心边界是 Vue 发布包 UI + store apply boundary。它不创建模型 provider，不调用 AI SDK，不
持有 API key；它只通过 host 注入的 `agentRuntime` 调用 Unit 2 runtime，并通过
`@ek-aiot/2d-editor-agent` 的领域类型理解 issue、proposal 和 diff。确认应用时必须走现有 Pinia
store 的 `checkpointHistory()` + `applyDocument()`，保持 normalize、history 和 selection 语义一致。

---

## Problem Frame

父计划已经要求第一阶段支持“AI 画布质检 + 变更建议 + 人工确认应用”。Unit 1/2 分别解决了领域工具核心
和 playground runtime adapter；Unit 3 要把这些能力放到 Vue `EditorShell` 的实际编辑工作流里。

风险点在于 Vue shell 同时持有编辑器状态、运行态数据值、数据源会话变量和 UI 操作入口。如果 Agent
面板直接读取所有 props/computed state，容易把 `bindingValues`、`runtimeDatasetVariables` values、
dataset 测试结果或模型 runtime 依赖带进发布包。另一方面，如果候选变更直接写入 store，会绕过用户确认
和 diff 预览，破坏父计划 R3/R5。

因此 Unit 3 需要形成一个明确的 UI 协议：

1. Agent runtime 由宿主注入，Vue 包只消费结构化函数接口。
2. 面板请求只包含安全 editor snapshot，不包含真实运行态值。
3. Proposal 在预览确认前只是 pending state；确认后通过现有 document apply boundary 写入。
4. preview/display 模式允许只读质检，但禁止应用变更。

---

## Parent Unit Analysis

- 父计划 Unit 3 原始文件列表只包含 `EditorShell.vue`、`EditorToolbar.vue`、`AgentPanel.vue`、
  `AgentChangePreview.vue`、`useEditorAgentSession.ts` 和 i18n。细化后还需要公开 runtime 类型、apply
  guard、package dependency/bundle 边界测试和 shell 集成测试。
- 父计划 Unit 3 依赖 Unit 2，但不能依赖 Unit 2 的具体 playground endpoint 文件。Vue 包应定义稳定的
  `EditorAgentRuntime` prop；playground 或宿主负责把它适配到 `/api/agent`。
- 父计划要求 R4“应用变更必须走 core/headless 或 controller/store actions”。Vue 侧的最直接边界是
  `store.checkpointHistory()` 后调用 `store.applyDocument(candidateDocument)`。
- `EditorShell.vue` 当前会合并 `props.bindingValues` 和 runtime dataset polling values 传给
  `CanvasHost`。Unit 3 的 Agent 请求构建不能使用 `resolvedBindingValues`。
- `EditorShell.vue` 当前把 `props.runtimeDatasetVariables` 和 drawer 会话变量合并为
  `runtimeDatasetVariables`。Agent 请求只能发送变量名，不能发送变量值。
- `DataSourcesDrawer.vue` 已经提供了 Teleport side drawer、theme css vars、scoped store、
  composable-driven state 和 no-runtime-value-persistence 的模式；Agent 面板应复用这一类结构。
- 现有 package tests 没有 `@vue/test-utils`，多使用 Pinia/composable 测试和少量 `createApp` 手动挂载。
  Unit 3 测试不应为了面板引入新的测试框架，除非实现中确有必要。

---

## Requirements

- R1. `EditorShell` 新增可选 `agentRuntime` prop；未提供时 UI 和 bundle 行为与当前版本一致。
- R2. `packages/editor` 可以依赖模型无关的 `@ek-aiot/2d-editor-agent` 类型/契约，但不得依赖 `ai`、
  `@ai-sdk/*`、MCP SDK 或任何 provider SDK。
- R3. Toolbar 只在 `agentRuntime` 存在时显示 Agent 入口；面板打开/关闭不影响 canvas、selection、
  data source drawer 或 hotkeys 主链路。
- R4. Agent request context 必须来自 `store.exportDocument()`、`store.selectedNodeIds`、
  resolved materials summary、current mode、runtime dataset variable names 和 required binding keys。
- R5. Agent request、session state 和 emitted events 不得包含真实 `bindingValues`、runtime dataset
  variable values、HTTP dataset test mapped values 或 provider secrets。
- R6. 面板支持 audit flow：发起质检、显示 grouped issues、affected node names、severity/status、
  tool/audit id 和错误状态。
- R7. 面板支持 proposal flow：输入用户请求、显示 pending proposal summary、risk、affected nodes 和
  domain diff，确认前不改 live store。
- R8. 确认应用 proposal 时必须先校验 candidate document 与请求基线仍匹配；过期、缺失或 malformed
  proposal 不能应用。
- R9. 确认应用必须调用 `store.checkpointHistory()` 后再调用 `store.applyDocument()`，使 undo 能恢复到
  应用前状态。
- R10. preview/display 模式下禁止 proposal apply；只读 audit 可以继续使用。
- R11. 拒绝 proposal 必须记录 denied 状态并通知 host runtime（若 runtime 提供 approval/denial hook），
  且不能触发任何 store mutation。
- R12. Agent UI 文案纳入 `EditorMessages`，支持 `zh-CN` 与 `en-US`，并允许宿主通过 `messages` 覆盖。
- R13. 新增组件必须复用现有 theme tokens、`editorUiClassNames` 和 Tailwind class，不新增包级 CSS 输出。
- R14. 单元测试覆盖 session、sanitization、panel rendering、change preview、apply boundary、
  public API 和 dependency boundary。

**Parent trace:** 本计划推进父计划 R1, R2, R3, R4, R5, R6, R8，来源为
`docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`。

---

## Scope Boundaries

- 不实现 AI SDK runtime、model provider、API key/env 配置或 `/api/agent` endpoint；这些属于 Unit 2。
- 不在 Vue package 中导入 playground runtime 文件。
- 不实现 React Agent panel；React 对齐属于 Unit 4。
- 不实现 MCP server；MCP adapter 属于 Unit 5。
- 不实现自动生成完整生产组态、外部业务系统查询或后台无人值守执行。
- 不把 `bindingValues` 当前值、runtime dataset variable values 或 dataset test results 显示或发送给
  Agent runtime。
- 不允许模型返回的 raw JSON patch 直接修改 store；Unit 3 只接受经过 Unit 1/2 契约包装的 proposal。
- 不为 Agent 面板新增独立设计系统；它是编辑器工具面板，沿用当前紧凑工作台视觉语言。

### Deferred to Follow-Up Work

- Streaming assistant messages 和多轮对话历史持久化：等待 Unit 2 streaming/agent loop 稳定后再加。
- 细粒度 patch apply：第一阶段优先应用候选 `EditorDocument`，后续可映射到更小的 headless actions。
- 更完整的 keyboard/focus trap 抽屉基础设施：本单元先补足 Escape/close/aria，通用 modal 框架可另开任务。
- Playground 正式演示接线：若 Unit 2 已提供 `agentClient`，Unit 3 可轻量接入；否则保持 host-injected
  runtime 文档化即可。

---

## Context & Research

### Relevant Code and Patterns

- `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`: 父计划，定义 Agent-native 总体方向和
  Unit 3 初始边界。
- `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`: Unit 1 细化计划，定义
  `@ek-aiot/2d-editor-agent` 的 context、validation、diff 和 proposal 类型边界。
- `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`: Unit 2 细化计划，定义
  host-side `/api/agent` runtime、approval/denial 契约和 redacted audit log。
- `packages/editor/src/app/EditorShell.vue`: Vue shell 入口，拥有 scoped store、resolved materials、
  runtime dataset variables、required binding keys、toolbar/drawer 布局和 `CanvasHost`。
- `packages/editor/src/app/components/EditorToolbar.vue`: 当前 toolbar 操作和 `openDataSources` emit 模式；
  Agent 入口应作为可选按钮接入这里。
- `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`: Teleport drawer、theme css vars、
  scoped store 和 composable-driven state 的最近参考。
- `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts`: 会话变量只参与请求、不进入 document
  state 的模式；Agent session 应遵守同样边界。
- `packages/editor/src/stores/editor/actions/document.actions.ts`: `exportDocument()` clone document，
  `applyDocument()` normalize document 并清空 selection。
- `packages/editor/src/stores/editor/actions/history.actions.ts`: `checkpointHistory()`、undo/redo 语义；Agent
  apply 必须在应用前创建 history checkpoint。
- `packages/editor/src/i18n/messages.ts` 和 `packages/editor/src/types/ui.ts`: 新增 Agent 文案必须同步
  `EditorMessages`、中英文默认 messages 和 `resolveEditorMessages()` merge。
- `packages/editor/src/app/editorUiClassNames.ts`: Agent 面板应复用 button/card/input/status class。
- `packages/editor/src/__tests__/runtime-dataset-test-session.test.ts`: composable test 风格和 secret-like
  runtime variable 测试模式。
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`: package dependency/externalization
  raw-text 检查模式。
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`: 新增公共类型导出后需要维持 API 兼容测试。

### Institutional Learnings

- `docs/solutions/` 当前不存在；本计划没有可引用的历史 learnings。

### External References

- 未使用外部研究。Unit 3 只涉及仓库内 Vue shell、Pinia store、i18n 和已有 editor-agent/runtime 契约；
  不新增未知外部库或框架。

---

## Key Technical Decisions

- **Use host-injected `agentRuntime` prop.** Vue package owns UI and apply boundary; host owns model/runtime.
  This keeps publishable editor bundle AI/provider-free.
- **Add `@ek-aiot/2d-editor-agent` as model-free dependency only if runtime types are needed at declaration time.**
  It is acceptable because Unit 1 has no AI/Vue/React/Konva dependency; still externalize it in the Vue package
  build.
- **Keep request construction in `useEditorAgentSession`.** `EditorShell` supplies explicit safe inputs; the
  composable builds audit/proposal/approval requests and owns loading/error/proposal state.
- **Do not pass `resolvedBindingValues` into Agent code.** The canvas needs runtime values for display; the Agent
  authoring context needs binding keys and variable names only.
- **Treat proposal apply as a local approval boundary.** Runtime can record approval/denial, but the actual Vue
  document mutation happens only after UI validation and explicit user confirmation.
- **Reject stale proposals.** The session should capture a baseline document snapshot/fingerprint at request time
  and refuse apply when the current exported document no longer matches that baseline.
- **Use document-level apply for MVP.** Applying candidate `EditorDocument` through `store.applyDocument()` is
  simpler and preserves normalizer semantics. Finer action-level patches can be added after proposal format is
  proven.
- **Panel is a dense editor drawer.** Use side drawer/tabbed or sectioned layout, compact status chips and
  expandable diff details; avoid chat-page or landing-page composition.
- **Tests own the safety boundary.** Secret exclusion, AI dependency exclusion, stale proposal rejection and
  undoability need direct tests, not just UI snapshots.

---

## Open Questions

### Resolved During Planning

- Unit 3 是否直接调用 `/api/agent`？A：不直接。Vue 包定义 runtime interface；playground/host 负责 fetch
  adapter。
- Unit 3 是否引入 AI SDK？A：不引入。AI SDK 属于 Unit 2 runtime adapter。
- Unit 3 是否允许 preview/display 模式应用 proposal？A：不允许。只读模式可以 audit，但不能写入。
- Unit 3 是否必须支持 streaming chat？A：不必须。MVP 使用 request/response 的 audit/proposal flow。
- Unit 3 是否直接改 JSON patch？A：不直接。MVP 接受 candidate document/proposal，经预览确认后
  `applyDocument()`。

### Deferred to Implementation

- `EditorAgentRuntime` 的最终方法名与 Unit 2 client 是否完全一致：实现时应对齐 Unit 2 已落地的
  `agentClient`，但不要让 Vue 包 import playground code。
- Proposal fingerprint 由 Unit 1/2 提供还是 Unit 3 自己保存 baseline JSON：优先使用 Unit 2 response
  中的 base hash；若没有，则 Unit 3 session 用请求时的 exported document baseline 做 stale check。
- Diff 细节默认展开几条：由实际 Unit 1 diff 记录数量和 UI 可读性决定，但必须支持完整展开。
- Approval audit failure 是否阻塞本地 apply：实现时需选择一致策略；建议本地 apply 成功后通过 emit 和
  runtime hook 记录，记录失败显示非阻塞警告。

---

## Output Structure

    packages/editor/
      package.json
      vite.config.ts
      src/
        index.ts
        types/
          agent.ts
          ui.ts
        i18n/
          messages.ts
        app/
          EditorShell.vue
          components/
            EditorToolbar.vue
            agent/
              AgentPanel.vue
              AgentChangePreview.vue
              AgentIssueList.vue
          composables/
            useEditorAgentSession.ts
        __tests__/
          agent-public-api-boundary.test.ts
          agent-session.test.ts
          agent-panel.test.ts
          agent-change-preview.test.ts
          agent-apply-boundary.test.ts
          editor-shell-agent-integration.test.ts

The tree is intentionally explicit. Implementation may merge tiny display components if the resulting component
stays readable, but it must preserve the public runtime contract and safety tests.

---

## High-Level Technical Design

```mermaid
flowchart TB
  Host["Host / playground"]
  Runtime["agentRuntime prop"]
  Shell["EditorShell"]
  Toolbar["EditorToolbar Agent button"]
  Session["useEditorAgentSession"]
  Panel["AgentPanel"]
  Preview["AgentChangePreview"]
  Store["Pinia editor store"]
  Apply["checkpointHistory + applyDocument"]

  Host --> Runtime
  Runtime --> Shell
  Shell --> Toolbar
  Shell --> Session
  Toolbar --> Panel
  Panel --> Session
  Session --> Runtime
  Session --> Preview
  Preview --> Apply
  Apply --> Store
```

### Runtime Contract Shape

> Directional contract only. Implementation should align names with Unit 2 client and Unit 1 proposal types.

| Method | Purpose | Mutation |
|---|---|---|
| `run(request)` | Send audit/proposal request to host runtime | No direct editor mutation |
| `respondToApproval(response)` | Optional approval/denial audit hook | No direct editor mutation |

### Mode Policy

| Editor mode | Open panel | Audit | Propose | Apply proposal |
|---|---|---|---|---|
| `edit` | Yes | Yes | Yes | Yes, after confirmation |
| `preview` | Yes if runtime exists | Yes | Allowed to request preview only, apply disabled | No |
| `display` | Yes if runtime exists | Yes | Disabled by default | No |

### Safe Context Rules

| Data | Agent request allowed? | Notes |
|---|---|---|
| `store.exportDocument()` | Yes | Baseline captured before request |
| `store.selectedNodeIds` | Yes | Copy array, no live reference |
| `resolvedMaterials` summary | Yes | Prefer type/name/category/dimensions/renderType |
| `requiredBindingKeys` | Yes | Derived from document, not runtime values |
| Runtime dataset variable names | Yes | Names only |
| `props.runtimeDatasetVariables` values | No | Never serialize values |
| `runtimeDatasetSessionVariables` values | No | Drawer session values are secrets |
| `resolvedBindingValues` | No | Current telemetry/display values stay canvas-only |
| Dataset test results/mapped values | No | Not part of authoring proposal |

---

## Implementation Units

### U1. Public Agent Runtime Contract and Bundle Boundary

**Goal:** Add the Vue package public types and dependency boundary for optional Agent integration without pulling
model/runtime SDKs into the editor bundle.

**Requirements:** R1, R2, R5, R12, R14

**Dependencies:** Parent Unit 1 for `@ek-aiot/2d-editor-agent` types.

**Files:**
- Modify: `packages/editor/package.json`
- Modify: `packages/editor/vite.config.ts`
- Create: `packages/editor/src/types/agent.ts`
- Modify: `packages/editor/src/index.ts`
- Modify: `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- Create: `packages/editor/src/__tests__/agent-public-api-boundary.test.ts`
- Read: `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- Read: `packages/editor-agent/src/types.ts`

**Approach:**
- Define `EditorAgentRuntime`, `EditorAgentRequest`, `EditorAgentResponse`,
  `EditorAgentProposal`, `EditorAgentApprovalResponse` and related UI-facing status types.
- Use type-only imports from `@ek-aiot/2d-editor-agent` for domain issue/diff/proposal structures where possible.
- Add `@ek-aiot/2d-editor-agent` as a dependency only if generated declarations require it.
- Externalize `@ek-aiot/2d-editor-agent` in Vite build if it becomes a runtime dependency.
- Export public Agent types from `packages/editor/src/index.ts`; do not export internal components unless needed.
- Add boundary tests that fail if `packages/editor` package/config/source imports `ai`, `@ai-sdk/*`, MCP SDK or
  provider packages.

**Test scenarios:**
- Happy path: public API exports Agent runtime/types while preserving existing exports.
- Happy path: package dependency list contains `@ek-aiot/2d-editor-agent` only if needed and contains no AI SDK or
  provider packages.
- Happy path: Vite external config includes `@ek-aiot/2d-editor-agent` when it is a runtime dependency.
- Security: source scan finds no imports from `ai`, `@ai-sdk/*`, MCP SDK or provider SDKs.
- Compatibility: existing `editor-public-api-compat.test.ts` continues passing.

**Verification:**
- `pnpm -C packages/editor test -- src/__tests__/agent-public-api-boundary.test.ts`
- `pnpm -C packages/editor typecheck`

---

### U2. EditorShell Opt-In Prop and Toolbar Entry

**Goal:** Wire a visible, optional Agent entry point into Vue `EditorShell` without changing default shell behavior.

**Requirements:** R1, R3, R10, R12, R13

**Dependencies:** U1

**Files:**
- Modify: `packages/editor/src/app/EditorShell.vue`
- Modify: `packages/editor/src/app/components/EditorToolbar.vue`
- Modify: `packages/editor/src/types/ui.ts`
- Modify: `packages/editor/src/i18n/messages.ts`
- Create: `packages/editor/src/__tests__/editor-shell-agent-integration.test.ts`

**Approach:**
- Add optional `agentRuntime?: EditorAgentRuntime` prop to `EditorShell`.
- Add local `agentPanelOpen` state and open/close handlers in `EditorShell`.
- Pass `agentEnabled` and `agentPanelOpen` state/handlers into `EditorToolbar`.
- Add a compact toolbar button, e.g. localized “Agent” / “智能助手”, visible only when `agentRuntime` exists.
- Preserve existing `openDataSources` emit and toolbar layout. Agent button should not affect import/export,
  zoom, runtime dataset drawer or readonly gating.
- Add `agent` message group to `EditorMessages` and merge it in `resolveEditorMessages()`.

**Test scenarios:**
- Happy path: without `agentRuntime`, toolbar output and shell behavior match current behavior.
- Happy path: with `agentRuntime`, toolbar renders Agent button and clicking it opens the panel.
- Edge case: panel close restores `agentPanelOpen = false` without closing `DataSourcesDrawer`.
- Edge case: preview/display mode still shows read-capable Agent entry but apply controls will be disabled later.
- I18n: `zh-CN`, `en-US` and `messages.agent` overrides resolve correctly.

**Verification:**
- `pnpm -C packages/editor test -- src/__tests__/editor-shell-agent-integration.test.ts`

---

### U3. Safe Agent Session Composable

**Goal:** Create `useEditorAgentSession` to build sanitized requests, call the injected runtime and manage audit /
proposal / error state.

**Requirements:** R4, R5, R6, R7, R8, R10, R11, R14

**Dependencies:** U1, U2, parent Unit 2 runtime response contract.

**Files:**
- Create: `packages/editor/src/app/composables/useEditorAgentSession.ts`
- Create: `packages/editor/src/__tests__/agent-session.test.ts`
- Read: `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts`
- Read: `packages/editor/src/app/EditorShell.vue`
- Read: `packages/editor/src/stores/editor/actions/document.actions.ts`

**Approach:**
- Accept explicit inputs: runtime, mode, exported document resolver, selected ids resolver, materials resolver,
  required binding keys resolver, runtime dataset variable names resolver and current document baseline resolver.
- Build audit/proposal requests without accepting `bindingValues` or variable value objects in the function
  signature. This makes leaks harder to introduce.
- Capture a baseline document snapshot/fingerprint when each proposal request starts. Store it with the pending
  proposal for stale checks.
- Track `idle | loading | success | error` plus latest audit result, latest proposal, latest tool calls/audit id
  and latest error.
- Support cancellation/ignore-stale-response semantics: if request B starts after request A, A's later response
  must not overwrite current state.
- Provide `rejectProposal()` and `recordApprovalResponse()` helpers that call runtime approval hook when present
  and never mutate the store.

**Test scenarios:**
- Happy path: audit request includes document, selected ids, mode, required binding keys and material summary.
- Happy path: proposal request records baseline snapshot and stores pending proposal.
- Security: serialized request excludes `bindingValues`, runtime variable values and dataset test values.
- Edge case: runtime rejects with typed error and session exposes localized-displayable error state.
- Edge case: stale earlier response is ignored after a newer request starts.
- Edge case: `rejectProposal()` records denied state and never calls apply.

**Verification:**
- `pnpm -C packages/editor test -- src/__tests__/agent-session.test.ts`

---

### U4. Agent Panel Drawer and Audit Result UI

**Goal:** Implement the Vue drawer surface for prompt input, audit execution and issue/result display.

**Requirements:** R3, R6, R10, R12, R13, R14

**Dependencies:** U2, U3

**Files:**
- Create: `packages/editor/src/app/components/agent/AgentPanel.vue`
- Create: `packages/editor/src/app/components/agent/AgentIssueList.vue`
- Modify: `packages/editor/src/app/EditorShell.vue`
- Create: `packages/editor/src/__tests__/agent-panel.test.ts`
- Read: `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`
- Read: `packages/editor/src/app/editorUiClassNames.ts`

**Approach:**
- Use Teleport side drawer matching `DataSourcesDrawer`: fixed overlay, max-width panel, header with close button,
  theme css vars and compact sections.
- Provide a text input/textarea for user request, an audit action and a proposal action. Proposal action is
  disabled outside edit mode.
- Render audit issues grouped by severity/category with affected node names resolved from current store nodes.
- Render tool/audit metadata as compact status rows, not raw JSON dumps.
- Provide empty, loading and error states without large explanatory copy. This is a tool surface, not a help page.
- Support Escape/close and accessible button labels/titles using i18n messages.

**Test scenarios:**
- Happy path: drawer opens, renders localized title/actions and closes.
- Happy path: clicking audit calls session audit and renders returned grouped issues.
- Happy path: issue list resolves affected node ids to node names when available.
- Edge case: unknown affected node id falls back to id without throwing.
- Edge case: runtime error renders concise error state and keeps panel usable.
- Mode gating: proposal button disabled in preview/display while audit remains available.

**Verification:**
- `pnpm -C packages/editor test -- src/__tests__/agent-panel.test.ts`

---

### U5. Change Preview Component

**Goal:** Show candidate proposal summary, risk, affected nodes and domain diff before the user can approve it.

**Requirements:** R5, R7, R8, R10, R12, R13, R14

**Dependencies:** U3, U4, Unit 1 diff/proposal types.

**Files:**
- Create: `packages/editor/src/app/components/agent/AgentChangePreview.vue`
- Create: `packages/editor/src/__tests__/agent-change-preview.test.ts`
- Read: `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`

**Approach:**
- Accept a normalized UI proposal object with proposal id, summary, risk, affected node ids/names, diff records,
  candidate document availability and stale/malformed status.
- Render a compact summary first, then expandable grouped diff sections for canvas, nodes, bindings, rules,
  datasets and other categories Unit 1 exposes.
- Show high-risk labels for deletes, replace-document, bulk dataset changes or unknown/malformed diff.
- Approve button requires edit mode, non-stale proposal, valid candidate document and no active apply operation.
- Reject button is available for any pending proposal and never mutates store.
- Avoid rendering whole candidate document by default; raw details should be expandable only when useful.

**Test scenarios:**
- Happy path: proposal summary, risk and affected nodes render.
- Happy path: diff records are grouped by kind/category and can be expanded.
- Edge case: empty diff renders a safe “no changes” state and disables approve.
- Edge case: high-risk/delete diff displays high-risk indicator.
- Edge case: stale or malformed proposal disables approve and shows reason.
- Mode gating: approve disabled outside edit mode.

**Verification:**
- `pnpm -C packages/editor test -- src/__tests__/agent-change-preview.test.ts`

---

### U6. Approval Apply Boundary and Stale Proposal Guard

**Goal:** Apply approved candidate documents through the existing store/document boundary and prove undoability.

**Requirements:** R7, R8, R9, R10, R11, R14

**Dependencies:** U3, U5

**Files:**
- Modify: `packages/editor/src/app/composables/useEditorAgentSession.ts`
- Modify: `packages/editor/src/app/components/agent/AgentChangePreview.vue`
- Create: `packages/editor/src/__tests__/agent-apply-boundary.test.ts`
- Read: `packages/editor/src/stores/editor/actions/document.actions.ts`
- Read: `packages/editor/src/stores/editor/actions/history.actions.ts`
- Read: `packages/editor/src/utils/editorDocumentCodec.ts`

**Approach:**
- Add an `applyProposal()` path that receives current store and mode from `EditorShell`.
- Before applying:
  - verify mode is `edit`
  - verify proposal status is pending
  - verify candidate document exists and passes document validation/normalization boundary
  - verify current document still matches the baseline captured when proposal was requested
- Apply by calling `store.checkpointHistory()` then `store.applyDocument(candidateDocument)`.
- After successful apply, mark proposal as applied, emit a shell event, and notify runtime approval hook if
  provided.
- If runtime approval recording fails after local apply, keep the applied state and expose a non-blocking audit
  warning instead of silently rolling back.
- Reject/deny path marks proposal denied and calls runtime hook if provided, with no store mutation.

**Test scenarios:**
- Happy path: approved proposal calls `checkpointHistory()` before `applyDocument()` exactly once.
- Happy path: undo after apply restores the previous exported document.
- Edge case: stale proposal is rejected when the current document changed after proposal generation.
- Edge case: malformed/missing candidate document produces error and no mutation.
- Edge case: preview/display mode cannot apply even when proposal is valid.
- Edge case: denial records denied status and leaves store document unchanged.
- Audit: successful apply emits/records proposal id, applied status and document hash/reference without secrets.

**Verification:**
- `pnpm -C packages/editor test -- src/__tests__/agent-apply-boundary.test.ts`

---

### U7. EditorShell Integration Events and Host Wiring Contract

**Goal:** Connect session, panel and apply flow inside `EditorShell`, and expose host-observable events without
coupling to playground internals.

**Requirements:** R1, R3, R4, R5, R6, R8, R11, R14

**Dependencies:** U2, U3, U4, U5, U6

**Files:**
- Modify: `packages/editor/src/app/EditorShell.vue`
- Modify: `packages/editor/src/index.ts`
- Create or modify: `packages/editor/src/__tests__/editor-shell-agent-integration.test.ts`

**Approach:**
- Instantiate `useEditorAgentSession` in `EditorShell` only when `agentRuntime` exists.
- Pass safe resolvers into the session:
  - `() => store.exportDocument()`
  - `() => [...store.selectedNodeIds]`
  - `() => resolvedMaterials.value`
  - `() => props.mode`
  - `() => Object.keys(runtimeDatasetVariables.value)`
  - `() => requiredBindingKeys.value`
- Do not pass `resolvedBindingValues`.
- Render `AgentPanel` alongside `DataSourcesDrawer` as a separate drawer controlled by `agentPanelOpen`.
- Add emits such as `agent-error`, `agent-audit-complete`, `agent-proposal-applied` and
  `agent-proposal-denied` if useful for host audit. Keep payloads redacted and typed.
- Ensure `storeId` scoped stores continue to work; Agent panel always acts on the scoped store of that
  `EditorShell`.

**Test scenarios:**
- Happy path: `EditorShell` with `agentRuntime` can run audit against the scoped store document.
- Happy path: two `EditorShell` instances with different `storeId`s do not share Agent session/proposal state.
- Security: shell integration never passes `bindingValues` or runtime variable values to session/runtime.
- Edge case: opening Agent panel and DataSourcesDrawer independently does not corrupt either state.
- Edge case: unmounting shell while request is in-flight prevents stale state updates.

**Verification:**
- `pnpm -C packages/editor test -- src/__tests__/editor-shell-agent-integration.test.ts`

---

### U8. Playground Demonstration Hook and Regression Smoke

**Goal:** Optionally wire the Unit 2 playground runtime into the Vue `EditorShell` prop so the new panel can be
manually smoked in the existing playground.

**Requirements:** R1, R3, R5, R10, R11

**Dependencies:** U1-U7, parent Unit 2 client runtime.

**Files:**
- Modify: `apps/playground/src/App.vue`
- Modify: `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`
- Read: `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`

**Approach:**
- If Unit 2 has a browser-safe `agentClient`, create a small `agentRuntime` adapter in playground and pass it to
  the main `EditorShell`.
- If Unit 2 has not been implemented yet, skip this code change during execution and keep Unit 3 package tests as
  the completion signal. The plan remains valid because host injection is the contract.
- Avoid passing runtime to multi-instance shells unless the playground can clearly scope the target instance.
- Update smoke test selectors if adding Agent controls changes button/select order.

**Test scenarios:**
- Happy path: playground can render `EditorShell` with `agentRuntime` prop without breaking current controls.
- Edge case: missing model config from Unit 2 surfaces in Agent panel and does not crash playground.
- Regression: existing edit/preview/display and multi-instance smoke still pass.
- Security: playground adapter sends sanitized request via Unit 2 client and excludes demo token/runtime values.

**Verification:**
- `pnpm -C apps/playground test`
- Manual smoke with `pnpm dev`

---

## Sequencing

1. U1 first: public types and dependency boundary define what Vue package can safely import.
2. U2 next: toolbar/shell entry gives the rest of the UI a stable mount point.
3. U3 builds the session and safe request machinery before any panel triggers runtime calls.
4. U4 and U5 can be implemented after U3; audit UI and change preview are separate display surfaces.
5. U6 should happen before declaring UI done, because approval/apply is the riskiest behavior.
6. U7 integrates all pieces and covers scoped store behavior.
7. U8 is conditional on Unit 2 implementation state and is useful for manual smoke, but not required to keep the
   Vue package contract complete.

---

## System-Wide Impact

- `packages/editor` gains optional Agent integration types, UI components and i18n messages.
- `EditorShell` public prop surface expands with `agentRuntime`; default behavior remains unchanged when omitted.
- `packages/editor` may gain a model-free dependency on `@ek-aiot/2d-editor-agent`.
- `packages/editor` must remain free of AI SDK/provider dependencies.
- Confirmed Agent changes become undoable document replacements through existing store history.
- Playground may optionally pass Unit 2 runtime into Vue shell for manual validation.

---

## Risks

| Risk | Mitigation |
|---|---|
| AI/runtime dependency leaks into Vue package | Host-injected runtime, boundary tests, package/vite scans |
| Runtime values leak into prompt/session | Session signature excludes values, integration tests assert serialized payload |
| User applies stale proposal over newer edits | Baseline snapshot/fingerprint check before apply |
| Proposal bypasses editor normalizer/history | Always `checkpointHistory()` then `applyDocument()` |
| Readonly modes mutate document | Mode gating in preview and apply tests |
| Diff preview overwhelms user | Summary-first UI with grouped expandable details |
| Two shell instances share proposal state | Scoped session per `EditorShell`, multi-instance tests |
| New toolbar controls break existing smoke tests | Text/label-based test selectors and regression coverage |
| Approval audit fails after local apply | Emit applied event and show non-blocking audit warning |

---

## Acceptance Checklist

- `EditorShell` works unchanged without `agentRuntime`.
- `EditorShell` with `agentRuntime` shows Agent entry and opens/closes panel.
- Vue package does not import AI SDK/provider/MCP packages.
- Agent requests include document, selected ids, mode, material summary, required binding keys and runtime variable
  names only.
- Agent requests/session/events exclude `bindingValues` and runtime dataset variable values.
- Audit results render grouped issues with affected node labels.
- Proposal preview renders summary, risk and grouped domain diff.
- Approve applies only in edit mode, only for valid non-stale candidate documents.
- Apply path creates undoable history checkpoint and uses `store.applyDocument()`.
- Reject path records denial and does not mutate store.
- i18n supports `zh-CN`, `en-US` and host overrides for Agent UI.
- `pnpm -C packages/editor test`, `pnpm -C packages/editor typecheck` and format checks pass.
