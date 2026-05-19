---
title: "feat: Detail agent documentation examples and release guardrails unit"
type: feat
status: completed
date: 2026-05-18
origin: docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md
---

# feat: Detail agent documentation examples and release guardrails unit

## Summary

本文档细化父计划 Unit 6：在 Units 1-5 完成后，补齐 Agent 能力的对外文档、可类型检查示例、集成模式说明、
隐私/审批边界和发布前质量护栏。

Unit 6 不再新增核心功能。它的目标是让使用方能清楚区分三种接入模式：不启用 Agent、host-injected
in-app Agent、external MCP server；同时用 public API / dependency boundary / docs smoke / example
typecheck 把“发布包不携带模型运行时”“runtime values 不进入 prompt/document/log”“候选变更必须人工确认”这些
边界固定下来。

---

## Problem Frame

父计划前五个单元会引入一条跨包能力链：`packages/editor-agent` 负责领域工具，`apps/playground` 负责
AI SDK runtime，Vue/React shells 负责可选 Agent UI 和 apply boundary，`apps/editor-mcp-server` 负责外部
MCP tools。这个结构能保护发布包边界，但也让集成说明更容易被误读：

- 宿主可能以为 `@ek-aiot/2d-editor` 或 `@ek-aiot/2d-editor-react` 会自动联网、托管模型 key 或直接调用
  AI provider。
- 宿主可能把 `bindingValues`、`runtimeDatasetVariables` values、HTTP dataset token 或 dataset test
  response 当成 Agent 上下文传给 runtime。
- 用户可能以为 MCP server 会默认写文件，或会读取当前浏览器 editor state。
- 实现者可能在文档示例里写出不存在的 prop、过时的 package name 或未经过类型检查的伪代码。
- 后续发布时可能无意把 AI SDK/MCP SDK/provider SDK 加进 core/Vue/React publishable packages。

Unit 6 因此不是“写一篇介绍”，而是建立一套可维护的信息架构和发布护栏：文档要解释能力边界，示例要能跟随
repo API 变动失败，测试要防止依赖边界和 public API 漂移。

---

## Parent Unit Analysis

- 父计划 Unit 6 文件列表覆盖 `README.md`、三个 package README、`docs/agent-integration.md`、docs index、
  Vue/React integration docs 和 public API tests。细化后还需要 docs example 目录、docs smoke tests、
  package boundary tests、release checklist 和 root command guidance。
- 父计划要求“Document three integration modes”。细化后应把这三种模式作为 `docs/agent-integration.md`
  的主轴，并在 Vue/React/MCP package docs 中只放短入口，避免重复维护整篇集成说明。
- 父计划要求“Action parity checklist”。细化后应把 parity 变成一张长期维护表：UI action、Agent 能否完成、
  当前实现位置、是否需要 approval、测试覆盖路径。
- 父计划要求“privacy boundaries”。细化后需要把隐私边界拆成 document boundary、prompt/request
  boundary、audit log boundary、MCP file boundary、provider config boundary，并配套测试扫描示例。
- 父计划要求 docs examples “use repo-current names”。这要求示例不能只放 Markdown code block；关键示例应
  落到 `docs/examples/agent/*` 并被 `tsc` 或 Vitest raw-file checks 覆盖。
- Unit 6 依赖 Units 1-5；因此计划中所有 API 名称都应以“实现时以前置单元最终 public API 为准”为原则，不把
  计划阶段的方向性名称变成假承诺。

---

## Requirements

- R1. 新增 `docs/agent-integration.md`，说明三种接入模式：no Agent、host-injected in-app Agent、external
  MCP server。
- R2. 更新 `docs/README.md`、root `README.md`、`packages/editor/README.md`、
  `packages/editor-react/README.md`、`packages/editor-core/README.md`，把 Agent 能力入口和非目标边界写清楚。
- R3. 文档必须说明：模型 provider、API key、AI SDK runtime 由 host/playground/runtime 层负责，不内置在
  core/Vue/React 发布包。
- R4. 文档必须说明：`bindingValues`、runtime dataset variable values、dataset test values、provider
  secrets、Authorization/Cookie/token-like values 不应进入 `EditorDocument`、Agent request、prompt、
  audit log 或 MCP tool output。
- R5. 文档必须说明：Agent 生成的是 candidate proposal；确认前不修改 live editor state；确认应用必须走
  Vue store 或 React controller/headless apply boundary。
- R6. 文档必须说明：preview/display 可以 audit，但不能 apply proposal。
- R7. 文档必须说明：MCP server 是外部可选进程，默认 stdio、本地显式 document target、读/validate/diff/
  proposal 安全优先、写入 disabled by default。
- R8. 新增可类型检查的 examples，覆盖 Vue host-injected runtime、React host-injected runtime、safe context
  builder shape、MCP document validation 调用/配置片段。
- R9. 新增或扩展 public API / dependency boundary tests，确保 publishable packages 不引入 AI SDK、MCP SDK、
  provider SDK 或跨框架依赖。
- R10. 新增 docs smoke tests，确保文档和示例引用的 package names、props、commands、integration modes 和
  safety phrases 存在且一致。
- R11. 新增 release checklist / guardrail 文档，列出 Agent 相关发布前必须跑的命令、manual smoke 和安全检查。
- R12. 所有文档文件引用使用 repo-relative paths；不写入本地绝对路径或编辑器 URI scheme。

**Parent trace:** 本计划推进父计划 R6、R8、R9、R10，来源为
`docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`。

---

## Scope Boundaries

- 不实现新的 Agent runtime、Vue/React UI、MCP tool、provider adapter 或 apply behavior。
- 不把 docs 示例作为生产业务系统连接器；设备台账、点位模型、资产树等仍由 host 负责。
- 不在 README 中承诺自动生成完整生产组态、自动发布、自动覆盖文档或无人值守后台任务。
- 不把 provider key 示例写成真实值；`.env`/README 示例只能使用空值或明显 placeholder。
- 不复制 Units 1-5 的完整技术计划；Unit 6 文档面向使用方和发布维护者，必要时链接到详细 docs。
- 不把 MCP server 描述成 publishable npm package，除非 Unit 5 实现阶段已经做出发布策略决策。
- 不要求 docs 示例真实调用外部模型服务；自动化测试必须离线、可重复。

### Deferred to Follow-Up Work

- 正式站点/文档网站、交互式 demo、录屏/GIF、文档国际化。
- 长流程 Agent 教程：整套组态生成、多轮审批、业务系统 catalog integration。
- 自动化 release pipeline、changeset/versioning automation、CI artifact publishing。
- MCP remote Streamable HTTP deployment guide。

---

## Context & Research

### Relevant Code and Patterns

- `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`: 父计划，定义 Unit 6 初始目标。
- `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`: Unit 1 计划，定义
  `@ek-aiot/2d-editor-agent` 的 model-free 工具核心和 privacy boundary。
- `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`: Unit 2 计划，定义 playground
  AI SDK runtime、provider config、approval/denial 和 redacted audit log。
- `docs/plans/2026-05-18-003-feat-vue-agent-panel-unit3-plan.md`: Unit 3 计划，定义 Vue host-injected
  `agentRuntime`、safe request 和 store apply boundary。
- `docs/plans/2026-05-18-004-feat-react-agent-panel-unit4-plan.md`: Unit 4 计划，定义 React
  `agentRuntime`、controller apply boundary 和 dependency constraints。
- `docs/plans/2026-05-18-005-feat-mcp-server-adapter-unit5-plan.md`: Unit 5 计划，定义 local MCP server、
  stdio、document target、allowed roots、optional write guard。
- `docs/README.md`: 当前 docs index 和能力概览；需要新增 Agent integration 入口和质量命令。
- `docs/integration.md`: Vue full shell 集成说明；需要补充 optional Agent prop/runtime boundary。
- `docs/integration-react.md`: React full shell + core-only 说明；需要补充 React Agent opt-in 和 MCP
  out-of-process note。
- `README.md`: root overview；需要补充 packages/apps 列表中的 `packages/editor-agent` 和
  `apps/editor-mcp-server`，以及 Agent 非目标边界。
- `packages/editor/README.md`: Vue package README；需要强调 host-injected Agent、不携带 AI SDK/provider。
- `packages/editor-react/README.md`: React package README；需要强调 optional Agent runtime、Vue/Pinia-free 和
  provider-free。
- `packages/editor-core/README.md`: core package README；需要强调 core 仍 AI/MCP/UI-free。
- `docs/examples/react-core/tsconfig.json` 和 `docs/examples/react-core/snippets.typecheck.ts`: 当前
  typechecked docs example 模式，可为 Agent examples 复用。
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`: Vue package public API compatibility test。
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`: Vue package dependency/externalization
  raw-text checks。
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`: React public API 和 forbidden import scan。
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`: React bundle dependency
  guardrail。
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`: core public API and forbidden UI exports。

### Institutional Learnings

- `docs/solutions/` 当前不存在；本计划没有可引用的历史 learnings。

### External References

- AI SDK 6 docs keep agents/tools/provider/testing concerns in runtime integration layers. See
  `https://ai-sdk.dev/docs/agents/overview`, `https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling` and
  `https://ai-sdk.dev/docs/ai-sdk-core/testing`.
- AI SDK MCP docs describe MCP client/tool consumption at the runtime layer, not inside editor core packages. See
  `https://ai-sdk.dev/docs/ai-sdk-core/mcp-tools`.
- MCP docs define stdio as the local process transport and Streamable HTTP as the remote-capable transport, with
  logging separated from protocol output. See `https://modelcontextprotocol.io/docs/concepts/transports` and
  `https://modelcontextprotocol.io/docs/tools/debugging`.
- 2026-05-18 package check: `ai@6.0.184`, `@ai-sdk/openai@3.0.64`,
  `@modelcontextprotocol/sdk@1.29.0`, `@modelcontextprotocol/server@2.0.0-alpha.2`,
  `@modelcontextprotocol/node@2.0.0-alpha.2`.

---

## Key Technical Decisions

- **One canonical Agent integration doc.** `docs/agent-integration.md` owns the full explanation; package READMEs
  and integration docs link to it instead of duplicating all details.
- **Examples are files, not only fenced snippets.** Key TypeScript examples live under `docs/examples/agent/` and
  are typechecked, so API drift breaks tests.
- **Use dependency guardrails as release blockers.** Public packages must prove AI SDK/MCP/provider dependencies are
  absent before release.
- **Document mode behavior as a contract.** Audit is allowed in edit/preview/display; proposal apply only in edit.
- **Document request safety by allowed fields.** Examples should pass document, selected ids, mode, material summary,
  required binding keys and runtime variable names only.
- **Keep MCP docs out-of-process.** Vue/React packages can mention MCP server as an external workflow, but must not
  imply direct MCP dependency.
- **Separate docs for users and maintainers.** Integration docs explain how to use Agent safely; release guardrail
  docs explain how maintainers verify package boundaries.
- **No live provider calls in docs tests.** Typecheck/raw-file tests validate examples without requiring API keys or
  network access.

---

## Open Questions

### Resolved During Planning

- Unit 6 是否实现 Agent 功能？A：不实现。它只做文档、示例和发布护栏。
- Unit 6 是否把 AI SDK 接入发布包？A：不接入。AI SDK 只属于 host/runtime，例如 Unit 2 playground。
- Unit 6 是否需要文档化 MCP？A：需要，但作为 external MCP server 模式，明确 out-of-process 和
  disabled-by-default writes。
- Unit 6 是否可以只写 Markdown code block？A：不够。关键示例要落到可类型检查文件。
- Unit 6 是否需要完整描述每个 Unit 的内部实现？A：不需要。文档面向集成者，只链接深入计划/实现参考。

### Deferred to Implementation

- 最终 `agentRuntime` prop/type names 以 Unit 3/4 落地 public API 为准；Unit 6 实现时应从 package exports
  导入真实类型，避免计划名漂移。
- `@ek-aiot/2d-editor-agent` README 是否已在 Unit 1 创建：如果已创建，本单元只补链接和交叉引用；若未创建，
  本单元可补最小 package README。
- MCP Inspector exact command 以 Unit 5 README 和当前 SDK/Inspector 文档为准；本单元不应硬编码未经验证的
  全局安装命令。
- 是否新增 root `test:docs` / `typecheck:docs` 便利脚本：取决于现有脚本复杂度；至少文档计划要列出可直接
  运行的底层命令。

---

## Output Structure

    docs/
      README.md
      agent-integration.md
      agent-release-guardrails.md
      integration.md
      integration-react.md
      examples/
        agent/
          tsconfig.json
          snippets.typecheck.tsx
          vue-host-runtime.ts
          react-host-runtime.tsx
          mcp-validation-client.ts
          README.md
    packages/
      editor/
        README.md
        src/__tests__/
          editor-public-api-compat.test.ts
          editor-bundle-externalization.test.ts
          agent-docs-boundary.test.ts
      editor-react/
        README.md
        src/__tests__/
          editor-react-public-api.test.ts
          editor-react-bundle-externalization.test.ts
          agent-docs-boundary.test.ts
      editor-core/
        README.md
        src/__tests__/
          public-api-exports.test.ts
          agent-dependency-boundary.test.ts
      editor-agent/
        README.md
    apps/
      playground/
        README.md
      react-playground/
        README.md
      editor-mcp-server/
        README.md
    README.md

This tree is a planning target. Implementation may merge raw-file doc checks into existing package tests if that
keeps the test suite simpler, but typechecked examples and dependency boundary tests must remain explicit.

---

## High-Level Documentation Design

```mermaid
flowchart TB
  Index["docs/README.md"]
  AgentDoc["docs/agent-integration.md"]
  Guardrails["docs/agent-release-guardrails.md"]
  VueDoc["docs/integration.md"]
  ReactDoc["docs/integration-react.md"]
  Root["README.md"]
  Examples["docs/examples/agent"]
  UnitDocs["Units 1-5 docs/READMEs"]
  Tests["public API + docs smoke tests"]

  Root --> Index
  Index --> AgentDoc
  Index --> Guardrails
  AgentDoc --> VueDoc
  AgentDoc --> ReactDoc
  AgentDoc --> Examples
  AgentDoc --> UnitDocs
  Guardrails --> Tests
```

### Integration Mode Matrix

| Mode | Who uses it | Runtime/model location | Published package impact | Mutation |
|---|---|---|---|---|
| No Agent | Default Vue/React/core consumers | None | Existing behavior unchanged | Normal user actions only |
| Host-injected in-app Agent | Apps embedding Vue/React shell | Host/runtime endpoint, e.g. playground | Optional `agentRuntime` prop/types only | Confirmed proposals via store/controller |
| External MCP server | Desktop/CLI/external Agent clients | External MCP client owns model loop | Out-of-process app; no editor package dependency | Disabled by default; guarded file write |

### Safety Boundary Matrix

| Data/operation | Allowed in docs examples? | Rule |
|---|---|---|
| `EditorDocument` | Yes | Serialized authoring document only |
| selected ids / mode / material summary | Yes | Safe context fields |
| required binding keys | Yes | Derived keys, not live values |
| runtime dataset variable names | Yes | Names only |
| `bindingValues` live values | No | Display/runtime input only |
| runtime dataset variable values | No | Token/tenant/session values stay host-side |
| provider API keys | No | Server env/runtime only |
| candidate proposal | Yes | Preview first, no live mutation |
| live apply | Yes, described | Must require user confirmation and existing apply boundary |
| MCP file write | Yes, described | Disabled by default, baseline guarded |

---

## Implementation Units

### U1. Agent Documentation Information Architecture

**Goal:** Add the canonical Agent integration doc and wire it into docs/root navigation.

**Requirements:** R1, R2, R3, R5, R7, R12

**Dependencies:** Units 1-5 public names available or close enough to document.

**Files:**
- Create: `docs/agent-integration.md`
- Modify: `docs/README.md`
- Modify: `README.md`
- Read: `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`
- Read: `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`
- Read: `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`
- Read: `docs/plans/2026-05-18-003-feat-vue-agent-panel-unit3-plan.md`
- Read: `docs/plans/2026-05-18-004-feat-react-agent-panel-unit4-plan.md`
- Read: `docs/plans/2026-05-18-005-feat-mcp-server-adapter-unit5-plan.md`

**Approach:**
- Structure `docs/agent-integration.md` around:
  - package/app roles
  - integration mode matrix
  - safe context boundary
  - proposal/apply lifecycle
  - Vue integration
  - React integration
  - playground runtime
  - MCP server
  - troubleshooting and release checks
- Add `docs/README.md` navigation entry next to Vue/React integration docs.
- Update root `README.md` monorepo package/app list to include `packages/editor-agent` and
  `apps/editor-mcp-server` after those units exist.
- Keep root README concise; avoid copying full integration instructions there.

**Test scenarios:**
- Happy path: docs index links to `docs/agent-integration.md`.
- Happy path: root README lists Agent package/app roles without claiming built-in provider hosting.
- Boundary: `docs/agent-integration.md` contains all three mode labels: no Agent, host-injected in-app Agent,
  external MCP server.
- Boundary: docs use repo-relative links only.

**Verification:**
- `pnpm format:check`
- docs smoke test from U9

---

### U2. Package README Boundary Updates

**Goal:** Update package READMEs so each package states its Agent role and non-goals clearly.

**Requirements:** R2, R3, R4, R5, R7, R9

**Dependencies:** U1 and Units 1, 3, 4, 5

**Files:**
- Modify: `packages/editor/README.md`
- Modify: `packages/editor-react/README.md`
- Modify: `packages/editor-core/README.md`
- Modify or create: `packages/editor-agent/README.md`
- Modify or create: `apps/editor-mcp-server/README.md`
- Read: `packages/editor/package.json`
- Read: `packages/editor-react/package.json`
- Read: `packages/editor-core/package.json`

**Approach:**
- Vue README: document optional `agentRuntime` and store apply boundary; explicitly say no AI SDK/provider/MCP SDK.
- React README: document optional `agentRuntime`, controller apply boundary and CSS/public API expectations;
  explicitly say no Vue/Pinia/provider/MCP SDK.
- Core README: document core remains AI/MCP/UI-free and only supplies document/runtime helpers.
- Editor-agent README: document model-free context/validation/diff/tool catalog, no live mutation.
- MCP server README: link to Unit 5 details; emphasize out-of-process, explicit document target and write disabled by
  default.
- Every README should link back to `docs/agent-integration.md` instead of duplicating all examples.

**Test scenarios:**
- Happy path: each README contains an Agent role statement.
- Boundary: core README states no AI SDK/MCP SDK/model provider dependencies.
- Boundary: Vue/React READMEs state Agent runtime is host-injected and optional.
- Boundary: MCP README states no model provider key is needed by the MCP server itself.
- Security: README examples do not include real token values or live `bindingValues` payloads in Agent context.

**Verification:**
- docs smoke test from U9

---

### U3. Vue and React Integration Guide Updates

**Goal:** Extend existing Vue/React integration docs with precise Agent opt-in examples and mode behavior.

**Requirements:** R1, R3, R4, R5, R6, R8, R10

**Dependencies:** Units 3 and 4 public API stabilized

**Files:**
- Modify: `docs/integration.md`
- Modify: `docs/integration-react.md`
- Create or extend: `docs/examples/agent/vue-host-runtime.ts`
- Create or extend: `docs/examples/agent/react-host-runtime.tsx`
- Read: `packages/editor/src/index.ts`
- Read: `packages/editor-react/src/index.ts`

**Approach:**
- Vue guide should show:
  - `EditorShell` without Agent stays unchanged
  - optional `agentRuntime` prop shape
  - safe runtime adapter passing document/selected/mode/material summaries only
  - proposal confirmation applies through Vue shell, not runtime direct mutation
- React guide should show:
  - `ReactEditorShell` without Agent stays unchanged
  - optional `agentRuntime` prop shape
  - external controller remains supported
  - proposal confirmation applies through controller boundary
- Both guides must document mode policy: audit in edit/preview/display; apply only in edit.
- Use code snippets imported from or aligned with `docs/examples/agent/*`.

**Test scenarios:**
- Happy path: Vue example typechecks against package exports after Unit 3.
- Happy path: React example typechecks against package exports after Unit 4.
- Boundary: examples pass runtime dataset variable names only, not values.
- Boundary: examples do not import playground server files.
- Regression: docs still describe existing `bindingValues` / `runtimeDatasetVariables` as runtime-only inputs.

**Verification:**
- `pnpm exec tsc -p docs/examples/agent/tsconfig.json --noEmit`
- docs smoke test from U9

---

### U4. Playground Runtime and Provider Configuration Docs

**Goal:** Explain the Unit 2 playground runtime without implying provider logic belongs in publishable packages.

**Requirements:** R3, R4, R5, R8, R10, R11

**Dependencies:** Unit 2

**Files:**
- Modify: `apps/playground/README.md`
- Modify: `docs/agent-integration.md`
- Create or extend: `docs/examples/agent/snippets.typecheck.tsx`
- Read: `apps/playground/src/agent/types.ts`
- Read: `apps/playground/src/agent/client/buildPlaygroundAgentRequest.ts`
- Read: `apps/playground/.env.example`

**Approach:**
- Document `/api/agent` as local dev/runtime adapter from Unit 2, not as part of Vue package.
- Explain env/config behavior: missing provider config returns a safe “not configured” response and does not break
  editor startup.
- Document test/mocking stance: automated examples should not require real API keys.
- Add a sanitized request example that includes `EditorDocument`, selected ids, mode and runtime variable names only.
- Explicitly state provider keys stay server-side and should not be placed in browser `import.meta.env` or package
  props.

**Test scenarios:**
- Happy path: playground README links to Agent integration doc and env example.
- Boundary: docs state AI SDK/provider dependencies are playground/host-only.
- Security: docs examples do not show provider key values.
- Security: sanitized request examples exclude `bindingValues` values and runtime variable values.

**Verification:**
- docs smoke test from U9

---

### U5. External MCP Server Documentation

**Goal:** Document the Unit 5 MCP server as a separate local tool surface with strict file and logging boundaries.

**Requirements:** R1, R4, R7, R8, R10, R11

**Dependencies:** Unit 5

**Files:**
- Modify: `apps/editor-mcp-server/README.md`
- Modify: `docs/agent-integration.md`
- Modify: `docs/integration.md`
- Modify: `docs/integration-react.md`
- Create or extend: `docs/examples/agent/mcp-validation-client.ts`
- Read: `apps/editor-mcp-server/src/server.ts`
- Read: `apps/editor-mcp-server/src/tools/editorToolsAdapter.ts`

**Approach:**
- Explain MCP server purpose: expose editor document tools to external MCP clients.
- Document local stdio transport and Inspector smoke at a high level; exact command should match Unit 5 README.
- Document explicit `documentPath` / `sessionId`; no hidden browser current document.
- Document allowed roots, max file size, no arbitrary JS, no raw JSON patch.
- Document read/validate/diff/proposal default behavior and write disabled by default.
- Document stdout/stderr rule: protocol on stdout, diagnostics on stderr.
- Add a typechecked client/config example if selected SDK API is stable enough; otherwise use a raw-file smoke
  example checked for command/package names only.

**Test scenarios:**
- Happy path: MCP docs mention stdio, explicit document target and read/validate/proposal tools.
- Boundary: docs state write is disabled by default and baseline guarded when enabled.
- Boundary: docs state MCP server itself does not call model providers.
- Protocol: docs state logs must not be written to stdout in stdio mode.
- Security: docs examples do not include local absolute paths.

**Verification:**
- `pnpm exec tsc -p docs/examples/agent/tsconfig.json --noEmit` if MCP example is TypeScript
- docs smoke test from U9

---

### U6. Action Parity and Approval Lifecycle Checklist

**Goal:** Make Agent capability parity and approval behavior reviewable as the editor evolves.

**Requirements:** R5, R6, R10, R11

**Dependencies:** Units 1, 3, 4, 5

**Files:**
- Modify: `docs/agent-integration.md`
- Create: `docs/agent-release-guardrails.md`
- Read: `docs/interactions.md`
- Read: `docs/schema.md`

**Approach:**
- Add an action parity table:
  - canvas audit
  - node listing/selection-aware read
  - binding fix proposal
  - runtime style rule proposal
  - dataset validation
  - JSON import/export
  - MCP validation
  - deferred full dashboard generation
- For each action capture:
  - user-visible UI action
  - Agent equivalent
  - source package/app
  - requires approval?
  - live mutation boundary
  - test path
- Add approval lifecycle diagram: request -> tool calls -> candidate proposal -> preview -> approve/deny -> apply via
  store/controller or no mutation.
- Add explicit denial behavior: denial records status and must not retry the same write automatically.

**Test scenarios:**
- Happy path: docs include action parity rows for audit, binding fix, runtime style, MCP validation.
- Boundary: every write-like row states approval required.
- Boundary: deferred full generation is labeled outside MVP or later.
- Regression: docs mention preview/display apply is disabled.

**Verification:**
- docs smoke test from U9

---

### U7. Privacy, Security, and Data Boundary Documentation

**Goal:** Consolidate privacy/security rules across editor docs so hosts know what not to send or persist.

**Requirements:** R3, R4, R5, R7, R10, R11

**Dependencies:** Units 1-5

**Files:**
- Modify: `docs/agent-integration.md`
- Modify: `docs/data-protocol.md`
- Create or extend: `docs/agent-release-guardrails.md`
- Read: `docs/data-protocol.md`
- Read: `docs/schema.md`

**Approach:**
- Add a safety matrix covering:
  - `EditorDocument`
  - selected ids
  - material summary
  - required binding keys
  - runtime dataset variable names
  - `bindingValues`
  - runtime dataset variable values
  - dataset test values
  - provider keys
  - MCP file paths and writes
- Link data protocol’s existing runtime value boundary to Agent docs.
- Explain audit logs should store ids/hashes/tool names/status summaries, not payload dumps.
- Explain document export remains free of runtime-only values.
- Include examples of safe placeholder usage without real token values.

**Test scenarios:**
- Happy path: Agent docs and data protocol cross-link runtime-only value rules.
- Security: docs explicitly ban `bindingValues` and runtime dataset variable values from Agent requests/logs.
- Security: docs explicitly ban provider secrets from browser props and publishable packages.
- Security: docs examples use placeholder strings, not real-looking token values.

**Verification:**
- docs smoke test from U9

---

### U8. Typechecked Agent Examples

**Goal:** Add repo-current examples that fail fast when public API names drift.

**Requirements:** R8, R10, R12

**Dependencies:** Units 1-5 public exports

**Files:**
- Create: `docs/examples/agent/README.md`
- Create: `docs/examples/agent/tsconfig.json`
- Create: `docs/examples/agent/snippets.typecheck.tsx`
- Create: `docs/examples/agent/vue-host-runtime.ts`
- Create: `docs/examples/agent/react-host-runtime.tsx`
- Create: `docs/examples/agent/mcp-validation-client.ts`
- Modify: `docs/README.md`
- Read: `docs/examples/react-core/tsconfig.json`
- Read: `docs/examples/react-core/snippets.typecheck.ts`

**Approach:**
- Mirror `docs/examples/react-core/tsconfig.json` style with path aliases to package source entries.
- Keep examples small and type-focused:
  - create a safe Agent request context
  - build a Vue host runtime adapter shape
  - build a React host runtime adapter shape
  - demonstrate MCP validation client/config if SDK API is stable enough
- Use type-only imports where possible.
- Avoid real network/model calls. Stub runtime responses and document candidate shape.
- Avoid full production prompt text; examples are integration contracts, not model behavior recipes.

**Test scenarios:**
- Happy path: examples typecheck with Unit 1/3/4/5 public exports.
- Boundary: examples do not import internal source files outside documented public entries.
- Boundary: examples do not include `bindingValues` values in Agent context.
- Boundary: examples do not include fake provider API key values.
- Regression: docs index points to `docs/examples/agent/README.md`.

**Verification:**
- `pnpm exec tsc -p docs/examples/agent/tsconfig.json --noEmit`

---

### U9. Docs Smoke and Boundary Tests

**Goal:** Add automated guardrails that catch stale docs, unsafe examples and dependency leaks before release.

**Requirements:** R9, R10, R11, R12

**Dependencies:** U1-U8 and Units 1-5

**Files:**
- Modify: `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- Modify: `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- Create: `packages/editor/src/__tests__/agent-docs-boundary.test.ts`
- Modify: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- Modify: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- Create: `packages/editor-react/src/__tests__/agent-docs-boundary.test.ts`
- Modify: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Create: `packages/editor-core/src/__tests__/agent-dependency-boundary.test.ts`
- Create or extend: `packages/editor-agent/src/__tests__/agent-package-boundary.test.ts`
- Create or extend: `apps/editor-mcp-server/src/__tests__/mcp-package-boundary.test.ts`

**Approach:**
- Extend dependency tests:
  - core: no `ai`, `@ai-sdk/*`, MCP SDK, provider SDK, Vue, React, Pinia.
  - editor-agent: no `ai`, `@ai-sdk/*`, MCP SDK, provider SDK, Vue, React, Pinia.
  - Vue package: optional `@ek-aiot/2d-editor-agent` only; no AI SDK/MCP/provider SDK.
  - React package: optional `@ek-aiot/2d-editor-agent` only; no AI SDK/MCP/provider SDK/Vue/Pinia.
  - MCP app: MCP SDK allowed; AI SDK/provider SDK not allowed.
- Add docs raw-file scans:
  - no absolute local paths or editor URI schemes
  - no common fake secret values in examples
  - required safety phrases exist
  - linked docs files exist
- Add public API assertions for optional Agent types/props only after Units 3/4 have landed.
- Avoid brittle wording tests where possible; test canonical section anchors/phrases and file existence.

**Test scenarios:**
- Happy path: all docs links to local files exist.
- Happy path: docs mention three integration modes and action parity.
- Boundary: publishable packages have no AI SDK/MCP/provider dependencies.
- Boundary: docs/examples contain no local absolute path prefixes or editor URI schemes.
- Security: docs/examples contain no `demo-token`, `runtime-token`, `OPENAI_API_KEY=sk-`, bearer token value or
  `bindingValues` payload passed to Agent context.
- Regression: public API tests expose only intentional Agent integration points.

**Verification:**
- `pnpm -C packages/editor test`
- `pnpm -C packages/editor-react test`
- `pnpm -C packages/editor-core test`
- `pnpm -C packages/editor-agent test`
- `pnpm -C apps/editor-mcp-server test`

---

### U10. Release Guardrail Checklist and Final Verification Path

**Goal:** Give maintainers a concrete release-readiness checklist for Agent capabilities.

**Requirements:** R9, R10, R11

**Dependencies:** U1-U9 and Units 1-5

**Files:**
- Create: `docs/agent-release-guardrails.md`
- Modify: `docs/README.md`
- Modify: `README.md`
- Modify optional: `package.json`

**Approach:**
- Create a checklist grouped by:
  - package dependency boundaries
  - public API compatibility
  - docs/examples typecheck
  - Vue Agent smoke
  - React Agent smoke
  - playground runtime smoke
  - MCP Inspector smoke
  - privacy/security review
  - release notes/change summary
- Prefer existing root commands:
  - `pnpm lint`
  - `pnpm format:check`
  - `pnpm typecheck`
  - `pnpm build`
  - targeted package tests from Units 1-5
- If adding a convenience script, keep it a wrapper around existing commands and document the underlying checks.
- Document manual smoke without requiring real provider keys. Provider-backed smoke can be optional.
- Make the checklist a release guardrail, not a product promise.

**Test scenarios:**
- Happy path: checklist lists all Unit 1-5 package/app test commands.
- Happy path: checklist includes docs example typecheck.
- Boundary: checklist includes dependency leak checks for publishable packages.
- Boundary: checklist includes privacy review for runtime values/provider secrets.
- Regression: root README links to the guardrail doc without overloading quick start.

**Verification:**
- `pnpm lint`
- `pnpm format:check`
- `pnpm typecheck`
- `pnpm build`

---

## Sequencing

1. U1 first: establish one canonical Agent doc and navigation target.
2. U2 updates package READMEs once the canonical doc shape exists.
3. U3 and U4 document in-app Vue/React + playground runtime paths.
4. U5 documents external MCP mode after Unit 5 tool names/config are known.
5. U6 and U7 add parity, approval and privacy sections that tie all modes together.
6. U8 creates typechecked examples after public API names stabilize.
7. U9 adds automated guardrails once docs/examples exist.
8. U10 closes release checklist and final command path.

---

## System-Wide Impact

- Adds a canonical Agent integration doc and release guardrail doc.
- Adds typechecked docs examples for Agent integration surfaces.
- Updates package READMEs and integration guides to include Agent roles without changing runtime behavior.
- Extends tests to catch AI/MCP/provider dependency leaks in publishable packages.
- Establishes a repeatable release checklist for Agent safety boundaries.
- Root docs gain a clearer distinction between editor packages, playground runtime and external MCP app.

---

## Risks

| Risk | Mitigation |
|---|---|
| Docs promise APIs before Units 1-5 settle | Implement Unit 6 after public exports land; examples import real exports and typecheck |
| Duplicate docs drift | Keep `docs/agent-integration.md` canonical; READMEs link to it with concise summaries |
| Examples become stale pseudo-code | Store key examples as `.ts` / `.tsx` files and typecheck them |
| AI/MCP dependencies leak into publishable packages | Package metadata/source scans and bundle externalization tests |
| Safety language gets buried | Add safety matrices and docs smoke tests for required phrases |
| MCP docs imply browser/editor state access | Explicit document target/session wording and no hidden current document |
| Provider secrets appear in examples | Raw-file scans for token/key patterns and placeholder-only guidance |
| Release checklist becomes too expensive | Group root checks and targeted package checks; mark real-provider smoke optional |

---

## Acceptance Checklist

- `docs/agent-integration.md` exists and documents no Agent, host-injected Agent and external MCP server modes.
- Root and docs READMEs link to Agent integration and release guardrail docs.
- Vue, React, core, editor-agent and MCP README files state their Agent role and non-goals.
- Vue/React integration docs show optional Agent runtime without implying built-in provider hosting.
- Playground docs explain `/api/agent` as host/runtime only and safe missing-config behavior.
- MCP docs explain stdio, explicit document target, disabled-by-default write and stderr logging.
- Agent privacy matrix states runtime values, provider secrets and token-like values are excluded from documents,
  prompts, requests and logs.
- Action parity checklist exists and identifies approval-required operations.
- Typechecked examples under `docs/examples/agent/` pass.
- Public API / dependency boundary tests cover AI SDK, MCP SDK, provider SDK and cross-framework leaks.
- Docs smoke tests reject local absolute paths, editor URI schemes and obvious secret examples.
- Release guardrail checklist lists required root/package commands and manual smoke items.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and relevant package tests pass.
