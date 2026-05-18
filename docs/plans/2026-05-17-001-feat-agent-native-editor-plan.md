---
title: "feat: Add agent-native editor capabilities"
type: feat
status: active
date: 2026-05-17
---

# feat: Add agent-native editor capabilities

## Overview

为 2D 编辑器增加 Agent 原生能力，使 AI 可以理解、检查并在用户确认后修改
`EditorDocument`。第一阶段聚焦“AI 画布质检 + 变更建议 + 人工确认应用”，后续再扩展到
组态生成、设备绑定推荐、运行态规则生成、数据源配置辅助，以及对外 MCP server。

技术路线采用 TypeScript-first：应用内 Agent 使用 AI SDK 6 的 agent/tool 能力，编辑器领域工具层
复用现有 `@ek-aiot/2d-editor-core` headless actions 和 document/runtime helpers；对外集成按
MCP 工具边界设计，等内部工具稳定后再导出远程或本地 MCP server。

## Problem Frame

当前编辑器已经具备 Agent 化的基础：`EditorDocument` 是可序列化 JSON，core/headless 覆盖了
document roundtrip、history、selection、materials、node mutations、runtime visual rules、
runtime datasets、hotkeys 和 controller 可订阅状态。缺口不是“接一个聊天框”，而是缺少一个
稳定的 Agent action surface：

- Agent 需要读到与 UI 等价的画布上下文、选中态、物料、数据绑定、运行态数据源和校验结果。
- Agent 需要通过受控工具生成变更，而不是绕过 headless actions 直接改 Konva 或 UI 内部状态。
- 高风险写操作需要用户确认，且确认前必须展示可理解的变更摘要或 document diff。
- 对外 Agent 生态需要标准接口，避免每个宿主、每个 LLM client 都重新适配编辑器协议。

## Requirements Trace

- R1. 支持应用内 Agent 面板或命令入口，能读取当前文档、选中节点、物料、运行态数据源和绑定 key。
- R2. 支持只读质检：未绑定设备、空测点、重复 runtime key、无效规则、数据源冲突、布局异常。
- R3. 支持 Agent 生成候选变更，并在用户确认前不写入编辑器状态。
- R4. 应用变更必须走 core/headless 或 controller/store actions，保持 history、selection 和
  document normalize 语义一致。
- R5. 支持变更预览：展示摘要、影响节点、风险级别、可回滚方式，以及结构化 diff。
- R6. 支持基础工具审计日志：用户请求、工具调用、结果、是否应用、错误原因。
- R7. 工具设计保持原子化：读文档、列节点、校验、生成 patch、应用 patch、导出文档等分开。
- R8. 不把模型 API key、生产 token、runtimeDatasetVariables 或真实 `bindingValues` 写入
  `EditorDocument`。
- R9. 对外 MCP server 复用同一套领域工具核心，不复制一套编辑器业务逻辑。
- R10. 第一阶段不自动生成完整生产组态，不自动联网查询真实业务系统，不自动发布或覆盖用户文档。

## Scope Boundaries

- 不在 editor/core 包内内置具体模型供应商 key 或云端配置。
- 不把 AI SDK 依赖加入 `@ek-aiot/2d-editor-core`；core 继续保持框架无关、模型无关。
- 不让 Agent 直接持有 Konva、DOM、Pinia store 或 React component refs。
- 不在第一阶段实现长期记忆、多人协作、自动定时任务或后台无人值守执行。
- 不在第一阶段把每个 UI 控件都做成独立 Agent tool；先覆盖高价值 document-level 和 node-level 能力。
- 不使用 arbitrary JavaScript 让模型执行转换逻辑；所有写入仍通过受类型约束的工具和现有 normalizer。

### Deferred to Separate Tasks

- 外部业务系统连接器：设备台账、点位模型、告警规则库、资产树等需要宿主系统提供 API。
- 长流程 Agent：多轮生成整套组态、分阶段审批、失败恢复，可在 MVP 验证后评估 LangGraph 或持久工作流。
- 自动化运营：周期性质检、自动修复建议推送、变更报告生成。
- Agent 自定义 prompt / persona 管理：先用内置 prompt，后续再开放宿主覆盖。

## Context & Research

### Relevant Code and Patterns

- `docs/architecture.md` 定义了当前分层：core/headless 是能力源，store 只存可序列化 JSON，Konva
  实例只在 canvas 层。
- `docs/schema.md` 定义 `EditorDocument`、`runtimeDatasets`、`businessData.dataBindings`、
  `runtimeStyle.visualRules` 和 pipe flow binding 的文档协议。
- `docs/data-protocol.md` 定义 runtime `bindingValues`、HTTP polling、WebSocket 和 HTTP dataset
  映射协议；Agent 质检应复用这些 key 规范。
- `packages/editor-core/src/headless/*` 已有可复用 mutators：document、history、selection、node、
  data binding、runtime style、runtime datasets、geometry、layer、pipes。
- `packages/editor-react/src/controller/editorController.ts` 已经提供可订阅 controller、snapshot、
  `exportDocument()`、`applyDocument()` 和统一 actions，适合 React 侧 Agent 入口复用。
- `packages/editor/src/app/EditorShell.vue` 负责 Vue 壳层 store、materials、runtime dataset polling 和
  数据源抽屉入口；Vue 侧 Agent 入口应在 shell 层接入，不下沉到 core。
- `packages/editor-react/src/ReactEditorShell.tsx` 已经承担 React 壳层布局和 controller 注入；
  React 侧 Agent 面板可按相同 controller/provider 模式接入。
- `packages/editor-core/src/runtime/datasets/*` 和 `collectRequiredBindingKeys` 是数据源质检、
  key 收集和冲突检测的现有基础。

### Existing Capability Baseline

| Capability | Current source | Agent use |
|---|---|---|
| 导出/导入文档 | core headless + Vue store + React controller | 读取上下文、生成候选 document、应用确认后的变更 |
| 节点创建和修改 | core headless node/actions | Agent patch 不直接改 JSON 细节 |
| 设备和测点绑定 | core headless data binding actions | 绑定建议、空测点质检 |
| 运行态视觉规则 | core headless runtime style actions | 异常变色/闪烁建议 |
| HTTP datasets | core runtime dataset helpers + Vue/React UI | 数据源配置检查、key 冲突分析 |
| binding key 收集 | `collectRequiredBindingKeys` | 分析画布需要哪些实时数据 |
| React controller | `packages/editor-react/src/controller/editorController.ts` | 最自然的 Agent action surface |

### External References

- AI SDK 6 docs: agents are LLMs using tools in a loop, and `ToolLoopAgent` handles loop/context/stopping
  behavior. See `https://ai-sdk.dev/docs/agents/overview`.
- AI SDK tool calling docs: tools use schema-validated inputs, optional execution, strict mode, approval
  flow, dynamic tools, and lifecycle callbacks. See `https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling`.
- AI SDK MCP docs: AI SDK can connect to MCP servers and recommends HTTP transport for production MCP
  deployments. See `https://ai-sdk.dev/docs/ai-sdk-core/mcp-tools`.
- MCP docs: MCP is an open standard for connecting AI applications to external systems, tools, data
  sources, and prompts. See `https://modelcontextprotocol.io/docs/getting-started/intro`.
- MCP debugging docs recommend Inspector, structured logging, and log sanitization when developing MCP
  integrations. See `https://modelcontextprotocol.io/docs/tools/debugging`.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| Use AI SDK for the in-app Agent runtime | TypeScript-first, supports agents/tools/approval/MCP integration, and fits the existing Vite + Vue/React workspace. |
| Keep model runtime outside `@ek-aiot/2d-editor-core` | core should remain model/framework/provider agnostic; Agent runtime belongs in app/shell or a separate integration package. |
| Build a shared editor-agent tool core before UI-specific wrappers | Vue Agent panel, React Agent panel, playground demos, and future MCP server should reuse the same document/tool semantics. |
| Treat tools as primitives, not workflows | `validate_document` and `apply_document_patch` are reusable; `generate_complete_iot_dashboard` is a prompt/workflow, not a primitive tool. |
| Require approval for write tools in MVP | Editor document changes are visible and mostly reversible, but wrong changes can destroy authoring work. Preview + confirm is the right first safety boundary. |
| Use document patch or proposed document as the write boundary | Candidate changes can be inspected, validated, diffed, and rejected before they touch live store/controller state. |
| Apply changes through controller/store/headless actions | Preserves normalize, history, selection, and cross-framework parity; avoids bypassing current architecture. |
| Design tool schemas MCP-compatible from day one | A stable internal tool catalog can later be exposed through MCP without rethinking names, inputs, and outputs. |
| Make host-provided business context explicit | Device catalogs, point models, auth, and tenant-specific semantics are not editor-core responsibilities. |

## Proposed Package Shape

    packages/editor-agent/
      src/
        index.ts
        context/
          buildEditorAgentContext.ts
          summarizeEditorDocument.ts
          capabilityMap.ts
        validation/
          validateEditorDocumentForAgent.ts
          diffEditorDocuments.ts
        tools/
          createEditorAgentTools.ts
          readTools.ts
          validateTools.ts
          proposalTools.ts
          applyTools.ts
        prompts/
          systemPrompt.ts
          auditPrompt.ts
          changeProposalPrompt.ts
        types.ts
      package.json

    apps/playground/src/agent/
      agentEndpoint.ts
      modelProvider.ts

    packages/editor/src/app/components/agent/
      AgentPanel.vue
      AgentChangePreview.vue

    packages/editor-react/src/components/agent/
      AgentPanel.tsx
      AgentChangePreview.tsx

    apps/editor-mcp-server/
      src/
        server.ts
        editorToolsAdapter.ts
      package.json

The tree declares the intended boundaries. Implementation may adjust file names if a smaller split
fits the code better, but model/runtime dependencies should stay out of `packages/editor-core`.

## High-Level Technical Design

```mermaid
flowchart TB
  User["Canvas author"] --> AgentPanel["Agent Panel / Command Bar"]
  AgentPanel --> AgentApi["Host Agent API"]
  AgentApi --> AiSdk["AI SDK Agent Runtime"]
  AiSdk --> Tools["Editor Agent Tools"]
  Tools --> Context["Read Context / Validate / Propose"]
  Tools --> Proposal["Candidate Patch or Candidate Document"]
  Proposal --> Preview["Change Preview + Approval"]
  Preview --> Apply["Apply via Controller / Store / Headless"]
  Apply --> Document["EditorDocument + History"]
  Tools --> AuditLog["Agent Audit Log"]
  Tools -. future .-> McpServer["MCP Server"]
```

### Agent Tool Categories

| Tool | Mode | Purpose |
|---|---|---|
| `read_editor_context` | read | Return document summary, selected nodes, materials, datasets, required keys, and mode. |
| `read_editor_document` | read | Return full `EditorDocument` when the task genuinely needs detail. |
| `list_nodes` | read | Return compact node inventory with ids, names, types, device binding, data bindings, bbox. |
| `validate_editor_document` | read | Return structured issues with severity, affected ids, and suggested fixes. |
| `collect_required_binding_keys` | read | Return runtime keys needed by bindings/rules/pipes. |
| `propose_editor_patch` | proposal | Create a candidate patch or candidate document, without mutating live state. |
| `diff_editor_documents` | proposal | Compare current vs candidate and produce human-readable summary plus structured diff. |
| `apply_editor_patch` | write | Apply approved changes through controller/store/headless boundary. Requires approval. |
| `export_editor_document` | read | Return normalized exported document after changes. |

### Suggested Approval Policy

| Action | Approval |
|---|---|
| Read context, list nodes, validate document | No approval |
| Generate candidate patch/document | No approval, but no live mutation |
| Apply patch/document | Required |
| Delete nodes, replace document, bulk rewrite datasets | Required with high-risk label |
| Export document | No approval |

## Capability Map

| UI action | Existing surface | Agent capability | MVP status |
|---|---|---|---|
| 导出 JSON | Toolbar / controller export | `read_editor_document`, `export_editor_document` | Required |
| 导入 JSON | Toolbar / controller apply | `apply_editor_patch` or `apply_document` after approval | Required |
| 添加物料节点 | MaterialPanel / CanvasHost | Candidate change uses headless `addNodeFromMaterial` semantics | Later MVP+ |
| 修改节点几何和样式 | RightSidebar / stage callbacks | `propose_editor_patch` then `apply_editor_patch` | Required |
| 设备绑定 | NodePropertiesPanel | Patch device info and binding items | Required |
| 测点挂载 | Data binding panel | Add/patch/remove binding items | Required |
| 运行态视觉规则 | Runtime rule panel | Add/patch/remove visual rules | Required |
| HTTP 数据源 | DataSourcesDrawer | Validate datasets, suggest mapping fixes | Required read; write later |
| 对齐/层级/分布 | MultiSelectionPanel | Candidate geometry/layer patch | Later |
| 管道流向/速度 | Pipe panel | Validate and patch pipe flow config | Required read; write later |

## Implementation Units

- [ ] **Unit 1: Shared Agent Tool Core Package**

**Goal:** 新增 `packages/editor-agent`，提供模型无关、UI 无关的 Agent context、validation、diff 和
tool schema 基础。

**Requirements:** R1, R2, R4, R7, R8

**Dependencies:** None

**Files:**
- Create: `packages/editor-agent/package.json`
- Create: `packages/editor-agent/src/index.ts`
- Create: `packages/editor-agent/src/types.ts`
- Create: `packages/editor-agent/src/context/buildEditorAgentContext.ts`
- Create: `packages/editor-agent/src/context/summarizeEditorDocument.ts`
- Create: `packages/editor-agent/src/context/capabilityMap.ts`
- Create: `packages/editor-agent/src/validation/validateEditorDocumentForAgent.ts`
- Create: `packages/editor-agent/src/validation/diffEditorDocuments.ts`
- Create: `packages/editor-agent/src/tools/createEditorAgentTools.ts`
- Modify: `package.json`
- Test: `packages/editor-agent/src/__tests__/agent-context.test.ts`
- Test: `packages/editor-agent/src/__tests__/agent-validation.test.ts`
- Test: `packages/editor-agent/src/__tests__/agent-document-diff.test.ts`

**Approach:**
- Keep `packages/editor-agent` dependent on `@ek-aiot/2d-editor-core`, not on Vue, React, Pinia, Konva DOM
  APIs, or model providers.
- Define serializable input/output types for context summaries, validation issues, change proposals, and
  diff records.
- Build context from `EditorDocument`, optional selected ids, optional materials, optional mode, optional
  runtime dataset variable names, and optional host-provided device catalog.
- Implement deterministic validation first: missing device ids, blank property ids, duplicate binding keys,
  runtime dataset key conflicts, invalid-looking pipe flow binding keys, hidden nodes with active bindings,
  and empty documents.
- Implement diff as a review primitive: node added/removed/changed, binding changed, rule changed, dataset
  changed, canvas changed.

**Patterns to follow:**
- `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- `packages/editor-core/src/runtime/datasets/conflicts.ts`
- `packages/editor-core/src/headless/document.ts`
- `packages/editor-core/src/utils/editorDocumentCodec.ts`

**Test scenarios:**
- Happy path: summary returns compact node, binding, dataset, and required key inventories for a seeded document.
- Happy path: validation detects blank binding property id and missing device id without mutating input.
- Edge case: empty document returns low-severity guidance rather than throwing.
- Edge case: duplicate runtime keys across enabled datasets produce issue records with affected dataset ids.
- Edge case: candidate diff reports changed nested data binding and visual rule without dumping the whole document.

**Verification:**
- `pnpm -C packages/editor-agent test`
- `pnpm -C packages/editor-agent typecheck`

- [ ] **Unit 2: In-App Agent Runtime Adapter**

**Goal:** 在 playground 侧接入 AI SDK Agent runtime，验证端到端工具调用、只读质检和候选变更生成。

**Requirements:** R1, R2, R3, R5, R6, R7, R8

**Dependencies:** Unit 1

**Files:**
- Modify: `apps/playground/package.json`
- Create: `apps/playground/src/agent/agentEndpoint.ts`
- Create: `apps/playground/src/agent/modelProvider.ts`
- Create: `apps/playground/src/agent/editorAgent.ts`
- Create: `apps/playground/src/agent/__tests__/editor-agent-tools.test.ts`
- Modify: `apps/playground/src/main.ts` or existing playground entry as needed

**Approach:**
- Add AI SDK dependencies only to the playground or a host integration package first, not to editor/core.
- Configure a local Agent runtime around Unit 1 tools. Read tools execute immediately; write tools produce
  approval requests or pending proposals.
- Use environment variables for model provider configuration. Do not commit secrets, and do not pass
  runtime dataset variable values into persisted messages.
- Capture minimal audit records in memory for MVP: request text, selected document revision, tool names,
  proposal id, approval status, and error summary.
- Use `ToolLoopAgent` or `generateText`/`streamText` with tools depending on how much control the MVP UI needs.
  Prefer explicit `generateText`/`streamText` if approval handling is easier to keep deterministic.

**Patterns to follow:**
- `apps/playground/package.json`
- `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts`
- `packages/editor-react/src/controller/editorController.ts`

**Test scenarios:**
- Happy path: user asks for a canvas audit and the Agent calls read/validate tools without write tools.
- Happy path: user asks for a binding fix and the Agent returns a pending proposal, not a live mutation.
- Edge case: missing model configuration returns a clear host-side error and keeps editor state untouched.
- Edge case: denied approval is recorded and the model is instructed not to retry the same write.
- Security: audit log and messages do not include runtime dataset secret variable values.

**Verification:**
- `pnpm -C apps/playground test`
- Manual smoke with `pnpm dev`

- [ ] **Unit 3: Vue Agent Panel and Change Preview**

**Goal:** 在 Vue `EditorShell` 中提供可选 Agent 面板入口，支持只读问答、质检结果、候选变更预览和人工确认应用。

**Requirements:** R1, R2, R3, R4, R5, R6, R8

**Dependencies:** Unit 1, Unit 2

**Files:**
- Modify: `packages/editor/src/app/EditorShell.vue`
- Modify: `packages/editor/src/app/components/EditorToolbar.vue`
- Create: `packages/editor/src/app/components/agent/AgentPanel.vue`
- Create: `packages/editor/src/app/components/agent/AgentChangePreview.vue`
- Create: `packages/editor/src/app/composables/useEditorAgentSession.ts`
- Modify: `packages/editor/src/i18n/messages.ts`
- Test: `packages/editor/src/__tests__/agent-panel.test.ts`
- Test: `packages/editor/src/__tests__/agent-change-preview.test.ts`

**Approach:**
- Add an opt-in prop such as `agent` or `agentRuntime` so the published Vue package does not force every
  consumer to bundle AI dependencies.
- The panel reads context from the scoped store via `store.exportDocument()`, current selection, resolved
  materials, mode, and runtime dataset metadata.
- Confirmed changes apply through existing store actions or `store.applyDocument()` with a clear history
  policy. Do not write raw JSON into state from the component.
- Change preview shows a compact summary first, then expandable structured diff.
- Keep the UI operational and dense; this is an editor tool surface, not a marketing chat page.

**Patterns to follow:**
- `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor/src/stores/editor/actions/document.actions.ts`
- `packages/editor/src/__tests__/runtime-dataset-test-session.test.ts`

**Test scenarios:**
- Happy path: toolbar opens/closes Agent panel in edit mode.
- Happy path: audit result renders grouped issues and affected node names.
- Happy path: approved proposal calls the apply boundary once and creates an undoable change.
- Edge case: preview/display mode hides or disables write actions.
- Edge case: malformed proposal is rejected with visible error and no document mutation.

**Verification:**
- `pnpm -C packages/editor test`
- `pnpm -C packages/editor typecheck`

- [ ] **Unit 4: React Agent Panel and Controller Integration**

**Goal:** 为 React shell 提供同等 Agent 入口，并把变更应用到 `createEditorController` 的统一 action/document boundary。

**Requirements:** R1, R2, R3, R4, R5, R6, R8

**Dependencies:** Unit 1, Unit 2

**Files:**
- Modify: `packages/editor-react/src/ReactEditorShell.tsx`
- Modify: `packages/editor-react/src/components/EditorToolbar.tsx`
- Create: `packages/editor-react/src/components/agent/AgentPanel.tsx`
- Create: `packages/editor-react/src/components/agent/AgentChangePreview.tsx`
- Create: `packages/editor-react/src/hooks/useEditorAgentSession.ts`
- Modify: `packages/editor-react/src/i18n/messages.ts`
- Test: `packages/editor-react/src/__tests__/agent-panel.test.tsx`
- Test: `packages/editor-react/src/__tests__/agent-change-preview.test.tsx`

**Approach:**
- Use controller snapshot and `controller.exportDocument()` as the read boundary.
- Apply approved proposals via controller actions or `controller.applyDocument()` with explicit history policy.
- Preserve React package peer dependency posture; AI runtime should be host-injected or optional.
- Keep UI behavior aligned with Vue, but avoid sharing component code if it introduces framework coupling.

**Patterns to follow:**
- `packages/editor-react/src/components/datasets/DataSourcesDrawer.tsx`
- `packages/editor-react/src/controller/editorController.ts`
- `packages/editor-react/src/__tests__/runtime-datasets-ui.test.tsx`

**Test scenarios:**
- Happy path: React toolbar opens Agent panel and passes controller context.
- Happy path: approved proposal updates controller revision and emits `onDocumentChange`.
- Edge case: externally supplied controller is not replaced or reset by Agent panel lifecycle.
- Edge case: readonly/display mode blocks write application while still allowing audits.

**Verification:**
- `pnpm -C packages/editor-react test`
- `pnpm -C packages/editor-react typecheck`

- [ ] **Unit 5: MCP Server Adapter**

**Goal:** 将稳定后的 `packages/editor-agent` 工具导出为 MCP server，使外部 Agent client 可以读取、检查并生成编辑器文档变更。

**Requirements:** R7, R8, R9

**Dependencies:** Unit 1

**Files:**
- Create: `apps/editor-mcp-server/package.json`
- Create: `apps/editor-mcp-server/src/server.ts`
- Create: `apps/editor-mcp-server/src/editorToolsAdapter.ts`
- Create: `apps/editor-mcp-server/src/documentStore.ts`
- Create: `apps/editor-mcp-server/src/__tests__/mcp-tools.test.ts`
- Modify: `package.json`
- Modify: `docs/integration.md`
- Modify: `docs/integration-react.md`

**Approach:**
- Start with local stdio transport for development and MCP Inspector testing; design so Streamable HTTP can be
  added without changing tool semantics.
- Keep document storage explicit: file path or in-memory session for local dev; no hidden global state.
- Expose read/validate/propose tools first. Write/apply tools require explicit document target and return a
  candidate document unless the caller has opted into mutation.
- Sanitize logs and avoid printing credentials or runtime variables.

**Patterns to follow:**
- `apps/http-dataset-server/package.json`
- `packages/editor-agent/src/tools/createEditorAgentTools.ts`
- `docs/data-protocol.md`

**Test scenarios:**
- Happy path: MCP tool reads a document file, validates it, and returns structured issues.
- Happy path: proposal tool returns candidate document without writing source file.
- Edge case: missing or invalid document path returns protocol error with no partial output.
- Security: logs redact variable-like fields and never write to stdout in stdio mode except protocol messages.
- Integration: MCP Inspector can discover tool names and invoke read/validate tools.

**Verification:**
- `pnpm -C apps/editor-mcp-server test`
- Manual MCP Inspector smoke

- [ ] **Unit 6: Documentation, Examples, and Release Guardrails**

**Goal:** 文档化 Agent 能力、集成方式、安全边界和测试方法，避免宿主误以为编辑器包会自动联网或托管模型密钥。

**Requirements:** R6, R8, R9, R10

**Dependencies:** Units 1-5

**Files:**
- Modify: `README.md`
- Modify: `packages/editor/README.md`
- Modify: `packages/editor-react/README.md`
- Modify: `packages/editor-core/README.md`
- Create: `docs/agent-integration.md`
- Modify: `docs/README.md`
- Modify: `docs/integration.md`
- Modify: `docs/integration-react.md`
- Test: `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- Test: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`

**Approach:**
- Document three integration modes: no Agent, host-injected in-app Agent, external MCP server.
- Include an action parity checklist for future UI features: every user-visible editor action should identify
  whether the Agent can achieve the same outcome.
- Document privacy boundaries: model provider calls are host responsibility; runtime values and secrets must
  not enter exported documents or audit logs.
- Add examples for canvas audit, binding fix proposal, runtime style rule proposal, and MCP validation.

**Test scenarios:**
- Public API tests confirm core remains AI dependency free.
- Public API tests confirm Vue/React shells only expose optional Agent integration points.
- Docs examples use repo-current names and do not reference non-existent props or packages.

**Verification:**
- `pnpm lint`
- `pnpm format:check`
- `pnpm typecheck`

## Cross-Cutting Risks

| Risk | Mitigation |
|---|---|
| Agent bypasses editor invariants by editing raw JSON | Apply through headless/controller boundaries and validate candidate documents before approval. |
| AI dependencies bloat core/editor bundles | Keep AI SDK in playground/host integration or optional package; core stays dependency-free. |
| Secrets leak into prompts or logs | Context builder excludes runtime variable values by default; audit log redacts variable-like fields. |
| Diff preview becomes unreadable | Use compact domain diff: affected node/rule/dataset summaries before raw JSON details. |
| Vue and React Agent behavior drifts | Shared `packages/editor-agent` tool core owns context, validation, diff, and tool semantics. |
| MCP server becomes a second implementation | MCP adapter delegates to `packages/editor-agent`; it should not duplicate validation or mutation logic. |
| Agent over-promises full automatic generation | MVP copy and prompts should frame write behavior as proposals requiring review. |

## Open Questions

### Resolved During Planning

- Framework choice: use AI SDK for in-app Agent runtime; use MCP-compatible tool schemas and later MCP server
  adapter for external clients.
- First valuable product slice: AI audit + candidate change proposal + approval-based apply.
- Core dependency boundary: `@ek-aiot/2d-editor-core` should not depend on AI SDK or MCP packages.
- Write safety: all live mutations require approval in MVP.

### Deferred to Implementation

- Exact package manager dependency versions: resolve during implementation with current official package docs and
  lockfile constraints.
- Exact UI placement: toolbar drawer, right-side panel, or command bar can be chosen during implementation, but
  it must be optional and not disrupt existing full/canvas-only layouts.
- Exact proposal representation: JSON Patch, domain patch, or full candidate document. Prefer the smallest
  representation that can be validated and diffed reliably.
- Whether Vue and React consume the same backend endpoint during playground demos or each owns a small adapter.
- Whether MCP server should be published as a package or kept as an example app after MVP validation.

## Success Criteria

- A user can ask “检查这个画布有什么问题”，Agent returns actionable structured issues without mutating state.
- A user can ask “把选中设备的温度超限规则改成红色闪烁”，Agent returns a candidate change and preview.
- Confirming the proposal applies an undoable editor change through the existing store/controller boundary.
- Denying the proposal leaves document, selection, history, and runtime values unchanged.
- Core package remains free of AI SDK, MCP, Vue, React, Pinia, and provider-specific dependencies.
- The same validation/tool core can be used by Vue shell, React shell, and MCP server adapter.
