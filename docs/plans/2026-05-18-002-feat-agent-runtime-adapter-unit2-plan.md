---
title: "feat: Detail in-app agent runtime adapter unit"
type: feat
status: completed
date: 2026-05-18
origin: docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md
---

# feat: Detail in-app agent runtime adapter unit

## Summary

本文档细化父计划 Unit 2：在 `apps/playground` 侧接入 AI SDK v6 runtime，验证
`@ek-aiot/2d-editor-agent` 工具目录可以完成端到端只读质检、候选变更生成、approval/denial
契约和基础审计记录。

Unit 2 的边界是 host/runtime adapter，不是发布包 UI。它可以在 playground 中提供最小开发入口，
但不得把模型 provider、API key、AI SDK server runtime 或真实运行态变量值带入
`packages/editor-core`、`packages/editor`、`packages/editor-react` 或
`packages/editor-agent`。

---

## Problem Frame

父计划已经把 Unit 2 定义为 “In-App Agent Runtime Adapter”，但原始文件列表只有
`agentEndpoint.ts`、`modelProvider.ts` 和 `editorAgent.ts`，不足以表达一个关键事实：AI runtime
必须被拆成浏览器安全 client contract 和 Node/Vite dev server runtime 两层。

当前 playground 是一个 Vite + Vue + Pinia 的本地演示应用，浏览器侧已经持有
`bindingValues`、`runtimeDatasetVariables` 和 demo HTTP dataset token。若直接在浏览器代码中
导入 AI SDK provider 或把整份运行态上下文发送给模型，Unit 2 会破坏父计划 R8 的安全边界，也会让
后续 Vue/React 发布包背上不必要的模型依赖。

Unit 2 应先证明三件事：

1. 浏览器只构造安全的编辑器快照请求，不包含真实 runtime value 或 provider secret。
2. Node/Vite dev endpoint 负责模型配置、AI SDK tool loop、proposal/audit 状态和错误归一。
3. 所有编辑器领域能力复用 Unit 1 的 `@ek-aiot/2d-editor-agent`，proposal 在用户确认前不写入
   live editor state。

---

## Parent Unit Analysis

- 父计划 Unit 2 目标是验证 runtime，而不是把 Agent 面板正式接入 Vue/React 发布包。正式面板、
  change preview 和 apply wiring 属于父计划 Unit 3/4。
- 父计划建议创建 `apps/playground/src/agent/agentEndpoint.ts`。细化后应把它收敛为
  `apps/playground/src/agent/server/agentEndpoint.ts`，并通过 tsconfig 分离 Node-only 与
  browser-safe 代码。
- `apps/playground/src/App.vue` 当前会向 `EditorShell` 注入 demo `bindingValues` 和
  `runtimeDatasetVariables`；Unit 2 请求构建必须显式排除这些值，只允许发送变量名、绑定 key、
  dataset placeholder 名称和 document 中已经存在的模板字符串。
- `apps/playground/vite.config.ts` 当前已有 `/api/runtime` proxy。Unit 2 应新增 `/api/agent`
  dev middleware，不复用 runtime proxy，也不把 provider env 注入 `import.meta.env`。
- `apps/playground/vitest.config.ts` 当前只包含 `src/__tests__/**/*.test.ts`。若新增
  `src/agent/__tests__`，必须更新 include pattern 或把测试放回现有测试目录。
- 父计划提到 `ToolLoopAgent` 或 `generateText`/`streamText` 二选一。细化后建议先使用
  `generateText` + tools + bounded `stopWhen`，因为 proposal/approval 测试更确定；streaming
  可在交互 UI 成熟后再加。

---

## Requirements

- R1. AI SDK v6 依赖只加入 `apps/playground`，并且只允许 Node/Vite server runtime 文件导入
  `ai`、`@ai-sdk/*` 或模型 provider SDK。
- R2. 浏览器侧只通过 `fetch("/api/agent")` 调用本地 endpoint，不读取、不拼接、不传输模型 API key。
- R3. `@ek-aiot/2d-editor-agent` 是唯一编辑器领域工具来源；Unit 2 不复制 context、validation、
  diff 或 proposal 业务逻辑。
- R4. 支持 audit 模式：用户请求触发 read/validate tools，返回结构化 issue、摘要和工具调用记录。
- R5. 支持 proposal 模式：用户请求可生成 pending proposal、summary、risk 和 domain diff，但不改
  live store/document。
- R6. 支持缺失模型配置的 host-side 错误：返回明确错误码和可展示文案，不触发工具执行，也不改编辑器
  状态。
- R7. 支持 approval/denial 契约：denied approval 会被记录，system prompt 明确要求模型不要重试同一
  被拒绝写操作；实际 live apply deferred 到 Unit 3/4。
- R8. 记录内存审计日志：用户请求、document revision/hash、tool names、proposal id、status、error
  summary、approval status。
- R9. 审计日志、prompt messages 和 endpoint response 不得包含真实 `bindingValues`、
  `runtimeDatasetVariables` values、provider key、cookie、authorization token 或 secret header
  value。
- R10. 单元测试使用 AI SDK mock provider 或注入式 model adapter，不要求真实 API key，也不访问真实
  模型服务。
- R11. playground 的现有 `edit/preview/display`、多实例、HTTP dataset 和 smoke test 主链路必须保持
  不变。
- R12. 新增 Node-only 文件必须纳入 `pnpm -C apps/playground typecheck`，但不能被浏览器 bundle 误导入。

**Parent trace:** 本计划推进父计划 R1, R2, R3, R5, R6, R7, R8，来源为
`docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`。

---

## Scope Boundaries

- 不在 `packages/editor-core`、`packages/editor`、`packages/editor-react` 或
  `packages/editor-agent` 中添加 AI SDK、provider SDK、API key 配置或 Vite dev endpoint。
- 不实现正式 Vue/React Agent 面板；playground 只需要最小开发入口用于端到端 smoke。
- 不实现 live apply。Unit 2 最多产出 pending proposal 和 approval request/denial record。
- 不把 `bindingValues` 当前值、runtime dataset variable values、HTTP response raw values 或 dataset
  test result values 发送给模型。
- 不建立持久数据库、后台任务、长期记忆或多人协作审计。
- 不实现 MCP server；MCP adapter 是父计划 Unit 5。
- 不把工具做成 arbitrary JavaScript execution；所有工具仍来自 Unit 1 的 typed catalog。

### Deferred to Follow-Up Work

- 完整 Agent panel、change preview、确认按钮和 undoable apply：父计划 Unit 3/4。
- Streaming response UI：可在 Agent panel 有稳定消息列表后再加入。
- 外部业务系统 catalog/device API：由宿主集成提供，不在 playground Unit 2 内模拟真实生产系统。
- 长期 audit persistence：第一阶段只做内存记录和测试able redaction。

---

## Context & Research

### Relevant Code and Patterns

- `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`: 父计划和 Unit 2 初始边界。
- `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`: Unit 1 细化计划，定义
  `@ek-aiot/2d-editor-agent` 的 provider-neutral 工具核心。
- `apps/playground/package.json`: playground 当前只有 editor、Vue、Pinia、Konva runtime 依赖；AI SDK
  应只加在这里。
- `apps/playground/vite.config.ts`: 当前已有 Vue/Tailwind 插件、workspace alias 和 `/api/runtime`
  proxy；Unit 2 应在这里注册 `/api/agent` dev middleware。
- `apps/playground/tsconfig.app.json`: 当前包含 `src/**/*.ts` / `src/**/*.vue`，需要排除 Node-only
  agent server 文件，避免浏览器 tsconfig 消费 server imports。
- `apps/playground/tsconfig.node.json`: 当前只 include `vite.config.ts`，需要加入 agent server/dev plugin
  文件。
- `apps/playground/vitest.config.ts`: 当前 include 只覆盖 `src/__tests__/**/*.test.ts`，若保留
  colocated agent tests，需要扩展 include。
- `apps/playground/src/App.vue`: 当前持有 demo `bindingValues`、
  `runtimeDatasetVariables = { tenant, token }`、runtime materials 和多实例 store，是 request
  sanitization 的核心风险点。
- `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`: 现有 playground smoke test，
  Unit 2 修改 App 时必须保持通过。
- `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts`: Vue 侧 dataset test session 的
  placeholders、fetch injection、conflict state 和不持久化 runtime value 模式。
- `packages/editor-react/src/hooks/useRuntimeDatasetTestSession.ts`: React 侧同类模式，可参考注入式 fetch、
  local variables 和 derived conflict state。
- `packages/editor-react/src/controller/editorController.ts`: 后续 Unit 4 的 export/apply/snapshot 边界；
  Unit 2 只借鉴 snapshot contract，不直接依赖 React controller。

### Institutional Learnings

- `docs/solutions/` 当前不存在；本计划没有可引用的历史 learnings。

### External References

- Context7 skill 在当前环境无法运行本地脚本，因此本计划改用官方 AI SDK 文档和 npm registry 作为外部
  依据。
- AI SDK tool calling docs: tools 由 `tool({ description, inputSchema, execute })` 定义，并支持
  tool approval、multi-step loop 和 `stopWhen`。见
  `https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling`。
- AI SDK provider management docs: provider/provider registry 和 API key 配置属于 runtime 层。见
  `https://ai-sdk.dev/docs/ai-sdk-core/provider-management`。
- AI SDK testing docs: `ai/test` 提供 mock language model 与 stream simulation，适合无真实 API key 的
  tests。见 `https://ai-sdk.dev/docs/ai-sdk-core/testing`。
- AI SDK Node.js getting started docs: Node runtime 示例使用 `streamText`、`tool`、`zod` 和 env-based
  provider config。见 `https://ai-sdk.dev/docs/getting-started/nodejs`。
- 2026-05-18 npm registry 查询结果：`ai@6.0.184`、`@ai-sdk/openai@3.0.64`、`zod@4.4.3`。

---

## Key Technical Decisions

- **Split client and server files under `apps/playground/src/agent`.** Browser-safe types/client live under
  `client/` or shared `types.ts`; AI SDK runtime lives under `server/` and is excluded from browser tsconfig.
- **Use Vite dev middleware for `/api/agent`.** This keeps provider keys in Node process env and avoids a
  separate local service for the first runtime validation.
- **Use `generateText` first, not `ToolLoopAgent`.** Bounded `generateText` with tools is easier to mock,
  snapshot and reason about for audit/proposal tests. Streaming can layer on later without changing tool
  contracts.
- **Require explicit model configuration.** `modelProvider.ts` should read env such as `OPENAI_API_KEY` and
  `PLAYGROUND_AGENT_MODEL`; missing config returns `agent_not_configured` rather than silently picking a model.
- **Keep provider choice host-local.** Unit 2 may start with `@ai-sdk/openai` because playground is a local
  host integration, but no provider package may leak into editor publishable packages.
- **Map Unit 1 tool catalog into AI SDK tools at the adapter boundary.** Zod/input schemas and AI SDK `tool()`
  objects belong in `apps/playground`, while domain tool names, modes, risk and outputs remain owned by
  `@ek-aiot/2d-editor-agent`.
- **Proposal is the write boundary for Unit 2.** The model can request a candidate change and the runtime can
  return pending proposal metadata; live mutation is intentionally absent.
- **Audit log stores references and redacted summaries, not payload dumps.** Keep request text, document
  revision/hash, tool names and proposal id; do not store full prompt messages by default.
- **Tests inject the model.** `runEditorAgent` should accept a model/provider override so tests can use
  `ai/test` mocks or small local fakes without env secrets.

---

## Open Questions

### Resolved During Planning

- Unit 2 是否应把 AI SDK 放进 `packages/editor-agent`？A：不应该。Unit 1 是 provider-neutral 工具核心，
  AI SDK adapter 属于 host/runtime。
- Unit 2 是否需要正式 Agent panel？A：不需要。可以在 playground 控制抽屉里放最小开发入口；正式面板
  和 preview/apply 归 Unit 3/4。
- Unit 2 是否可以直接 apply proposal？A：不可以。只能产出 pending proposal 和 approval/denial
  契约，live mutation deferred。
- Unit 2 是否需要真实模型测试？A：不需要。自动化测试必须使用 mock provider 或注入式 model adapter。

### Deferred to Implementation

- `@ek-aiot/2d-editor-agent` 最终 proposal shape：Unit 2 应消费 Unit 1 输出，不在 runtime 里重新定义。
- `/api/agent` 是否后续拆成 `/api/agent/audit`、`/api/agent/propose`、`/api/agent/approve`：Unit 2
  可以先用一个 typed endpoint，根据 `request.kind` 路由。
- Provider 是否支持 OpenAI-compatible base URL 或 AI Gateway：可在 `modelProvider.ts` 中预留配置点，但
  不影响第一阶段本地验证。
- Playground 最小 UI 的摆放位置：优先复用控制抽屉，避免干扰主 editor layout。

---

## Output Structure

    apps/playground/
      .env.example
      package.json
      README.md
      tsconfig.app.json
      tsconfig.node.json
      vite.config.ts
      vitest.config.ts
      src/
        App.vue
        agent/
          types.ts
          client/
            agentClient.ts
            buildPlaygroundAgentRequest.ts
            usePlaygroundAgentSession.ts
          server/
            auditLog.ts
            agentEndpoint.ts
            devServerPlugin.ts
            editorAgent.ts
            editorAgentTools.ts
            modelProvider.ts
          __tests__/
            agent-boundary.test.ts
            agent-request-sanitization.test.ts
            agent-endpoint.test.ts
            editor-agent-tools.test.ts
            editor-agent-orchestration.test.ts
            agent-audit-log.test.ts
            playground-agent-session.test.ts

The tree is intentional rather than exhaustive. Implementation may merge tiny files if the code stays clearer,
but it must preserve the browser/server import boundary.

---

## High-Level Technical Design

```mermaid
flowchart TB
  App["apps/playground/src/App.vue"]
  Client["agent/client: safe request builder + session"]
  Endpoint["/api/agent Vite dev middleware"]
  Provider["modelProvider: env + AI SDK provider"]
  Runtime["editorAgent: generateText + bounded tools"]
  Adapter["editorAgentTools: AI SDK tool adapter"]
  CoreTools["@ek-aiot/2d-editor-agent"]
  Audit["auditLog: redacted in-memory records"]
  Proposal["Pending proposal response"]

  App --> Client
  Client --> Endpoint
  Endpoint --> Runtime
  Runtime --> Provider
  Runtime --> Adapter
  Adapter --> CoreTools
  Runtime --> Audit
  Runtime --> Proposal
```

### Endpoint Contract

> Directional contract only. Implementation should keep names aligned with Unit 1 output types.

| Request kind | Purpose | Live mutation |
|---|---|---|
| `audit` | Read context, validate document, explain issues | Never |
| `propose` | Generate pending candidate change and diff | Never |
| `approval_response` | Record approval/denial shape for future apply integration | No apply in Unit 2 |

### Safe Context Rules

| Data | Allowed in request/prompt? | Notes |
|---|---|---|
| `EditorDocument` | Yes, after Unit 1 context builder/sanitizer | Contains dataset templates but not runtime values |
| Selected node ids | Yes | Needed for scoped audit/proposal |
| Materials summary | Yes | Prefer type/name/category/default visual summary, not full large assets |
| Runtime dataset variable names | Yes | Names only, e.g. `tenant`, `token` |
| `runtimeDatasetVariables` values | No | `demo-token` must never be sent |
| `bindingValues` values | No | Current telemetry values are not needed for authoring proposal |
| Provider API key | No | Server env only |
| Audit log full messages | No by default | Store redacted summary and references |

---

## Implementation Units

### U1. Playground Dependency and Compile Boundary

**Goal:** Add AI runtime dependencies to playground only, and make the browser/server TypeScript boundary
explicit before runtime code exists.

**Requirements:** R1, R2, R3, R10, R12

**Dependencies:** Parent Unit 1 complete enough to expose `@ek-aiot/2d-editor-agent`.

**Files:**
- Modify: `apps/playground/package.json`
- Modify: `apps/playground/vite.config.ts`
- Modify: `apps/playground/tsconfig.app.json`
- Modify: `apps/playground/tsconfig.node.json`
- Modify: `apps/playground/vitest.config.ts`
- Create: `apps/playground/src/agent/__tests__/agent-boundary.test.ts`
- Read: `packages/editor-agent/package.json`
- Read: `packages/editor-agent/src/index.ts`

**Approach:**
- Add playground dependencies: `@ek-aiot/2d-editor-agent`, `ai`, `@ai-sdk/openai`, `zod`. Use current
  AI SDK v6 package range resolved during implementation.
- Add Vite alias/path mapping for `@ek-aiot/2d-editor-agent` to the Unit 1 source entry for local dev.
- Add `apps/playground/src/agent/server/**/*.ts` to `tsconfig.node.json`.
- Exclude Node-only server files from `tsconfig.app.json`, while keeping shared/client files in the browser
  project.
- Extend Vitest include to cover `src/agent/__tests__/**/*.test.ts`. Node-specific tests can use
  Vitest environment annotations or direct handler tests without DOM.
- Add a boundary test that scans client/shared files and `App.vue` to ensure they do not import `ai`,
  `@ai-sdk/*`, provider SDKs or Node-only server modules.

**Test scenarios:**
- Happy path: `apps/playground/package.json` contains AI dependencies only in playground and depends on
  `@ek-aiot/2d-editor-agent`.
- Happy path: `tsconfig.node.json` includes agent server files and `tsconfig.app.json` excludes them.
- Security: browser-safe files under `src/agent/client`, shared `types.ts`, `App.vue` and `main.ts` do not
  import AI SDK/provider packages.
- Edge case: a server module imported from client fails the boundary test through static import scan.

**Verification:**
- `pnpm -C apps/playground typecheck`
- `pnpm -C apps/playground test`

---

### U2. Browser-Safe Agent Request Contract and Sanitization

**Goal:** Define the request/response types and browser-side request builder that collects editor context
without leaking runtime values.

**Requirements:** R2, R4, R5, R6, R8, R9, R11

**Dependencies:** U1

**Files:**
- Create: `apps/playground/src/agent/types.ts`
- Create: `apps/playground/src/agent/client/buildPlaygroundAgentRequest.ts`
- Create: `apps/playground/src/agent/__tests__/agent-request-sanitization.test.ts`
- Read: `apps/playground/src/App.vue`
- Read: `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts`
- Read: `packages/editor-react/src/hooks/useRuntimeDatasetTestSession.ts`

**Approach:**
- Define `PlaygroundAgentRequest` as a small discriminated union: `audit`, `propose`,
  `approval_response`.
- Define `PlaygroundAgentContextInput` with document snapshot, selected ids, mode, material summaries, runtime
  dataset placeholder names, runtime dataset variable names, and optional document revision/hash.
- Do not include `bindingValues`, mapped dataset values, HTTP response text, `runtimeDatasetVariables` object or
  provider env in request types.
- Add `buildPlaygroundAgentRequest()` that accepts explicit inputs from `App.vue` rather than closing over
  global store state. This keeps tests simple and prevents accidental hidden dependencies.
- Summarize materials; avoid sending large base64/svg thumbnails unless Unit 1 context builder explicitly
  needs them.
- Provide runtime guards for endpoint input so malformed browser requests return typed errors before model
  execution.

**Test scenarios:**
- Happy path: audit request includes document snapshot, selected ids, mode and material summary.
- Happy path: proposal request includes user prompt and safe context only.
- Security: `bindingValues` values such as `12.3` / `7.1` are absent from serialized request.
- Security: `runtimeDatasetVariables.token = "demo-token"` is absent while variable name `token` may remain.
- Security: request does not include `Authorization` resolved values or provider env-like keys.
- Edge case: malformed request kind or missing document returns validation error and does not call runtime.

**Verification:**
- `pnpm -C apps/playground test -- src/agent/__tests__/agent-request-sanitization.test.ts`

---

### U3. Model Provider Configuration

**Goal:** Resolve an AI SDK language model from server-side env and fail safely when config is missing.

**Requirements:** R1, R2, R6, R9, R10

**Dependencies:** U1

**Files:**
- Create: `apps/playground/src/agent/server/modelProvider.ts`
- Create: `apps/playground/.env.example`
- Modify: `apps/playground/README.md`
- Test: `apps/playground/src/agent/__tests__/agent-endpoint.test.ts`

**Approach:**
- Read provider config only in Node server code. Initial expected env can be:
  `OPENAI_API_KEY` and `PLAYGROUND_AGENT_MODEL`.
- Return a typed result such as `configured | not_configured` rather than throwing raw env errors.
- Do not hardcode a model as a product decision. `.env.example` should show the variable names with empty
  values and point developers to choose a model supported by their provider.
- Normalize all missing-config errors to a public-safe code, e.g. `agent_not_configured`, with no key name
  values, no env dump and no stack trace in browser response.
- Accept injected model/provider in tests so CI never needs API keys.

**Test scenarios:**
- Happy path: with stubbed env, model provider returns a configured model factory.
- Edge case: missing `OPENAI_API_KEY` returns `agent_not_configured` and does not call `generateText`.
- Edge case: missing `PLAYGROUND_AGENT_MODEL` returns `agent_not_configured`.
- Security: error messages never include provider key values or process env dumps.

**Verification:**
- `pnpm -C apps/playground test -- src/agent/__tests__/agent-endpoint.test.ts`

---

### U4. AI SDK Tool Adapter Around Unit 1 Tools

**Goal:** Convert the provider-neutral Unit 1 tool catalog into AI SDK tools with schema validation and
execution tracing.

**Requirements:** R3, R4, R5, R7, R8, R9, R10

**Dependencies:** U1, U2

**Files:**
- Create: `apps/playground/src/agent/server/editorAgentTools.ts`
- Create: `apps/playground/src/agent/__tests__/editor-agent-tools.test.ts`
- Read: `packages/editor-agent/src/tools/createEditorAgentTools.ts`
- Read: `packages/editor-agent/src/types.ts`

**Approach:**
- Build a small adapter function, for example `createAiSdkEditorTools({ agentTools, context, recorder })`.
- Use AI SDK `tool()` objects in this layer only. Inputs should be validated with zod or Unit 1 schema metadata
  mapped into zod.
- Expose read tools immediately: context read, node list, document validation, required binding keys, document
  diff.
- Expose proposal tools as candidate/proposal producers only. They return proposal ids and diff summaries, not
  live state changes.
- Do not expose a live `apply` executor in Unit 2. If Unit 1 has future apply metadata, map it to an approval
  request/unsupported result, not a mutation.
- Record every tool invocation with name, mode, status, elapsed time, error summary and proposal id if present.
- Redact tool input/output before storing audit entries.

**Test scenarios:**
- Happy path: audit prompt can call read/validate tools and receives deterministic Unit 1 validation output.
- Happy path: proposal tool returns a pending proposal result with candidate metadata and diff.
- Edge case: invalid tool input returns a structured tool error and audit record.
- Edge case: Unit 1 tool failure is captured as error summary without dumping document or secrets.
- Security: serialized tool calls do not contain `bindingValues`, runtime variable values or provider keys.

**Verification:**
- `pnpm -C apps/playground test -- src/agent/__tests__/editor-agent-tools.test.ts`

---

### U5. Agent Orchestration, Prompt Policy, and Approval Shape

**Goal:** Implement the host-side runtime function that calls the model with bounded tools and returns a typed
agent response.

**Requirements:** R4, R5, R6, R7, R8, R9, R10

**Dependencies:** U2, U3, U4

**Files:**
- Create: `apps/playground/src/agent/server/editorAgent.ts`
- Create: `apps/playground/src/agent/__tests__/editor-agent-orchestration.test.ts`
- Read: `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`

**Approach:**
- Export `runEditorAgent(request, options)` where `options` can inject model, Unit 1 tools, clock/id generator
  and audit sink.
- Use `generateText` with tools and a bounded `stopWhen` policy, e.g. a small max step count. The exact count can
  be tuned during implementation, but it must be finite.
- Provide separate system instructions for `audit` and `propose`:
  - Audit may read and validate only.
  - Propose may create candidate proposal only.
  - Denied approval must not be retried; model should explain what was denied and stop.
  - Never request or reveal runtime values, API keys or token values.
- Normalize response to a discriminated union: `ok`, `not_configured`, `invalid_request`,
  `model_error`, `tool_error`.
- Return `toolCalls`, `proposal`, `auditRecordId`, `issues`, `answer` as structured fields rather than relying on
  freeform text.
- Save pending proposals in memory with short-lived ids if the endpoint needs later approval responses.

**Test scenarios:**
- Happy path: audit request causes the model to call read/validate tools and returns issue summary.
- Happy path: proposal request returns `proposal.status = "pending"` and no document mutation callback is called.
- Edge case: model attempts an unsupported apply; runtime returns unsupported/approval-required result without
  mutation.
- Edge case: denied approval is recorded and the subsequent model step does not retry the same write.
- Edge case: max step count stops runaway tool loops with a typed error.
- Security: prompt/system messages in tests do not interpolate `runtimeDatasetVariables` values.

**Verification:**
- `pnpm -C apps/playground test -- src/agent/__tests__/editor-agent-orchestration.test.ts`

---

### U6. Vite Dev Middleware and Endpoint Handler

**Goal:** Register a local `/api/agent` endpoint in playground dev server and route requests to
`runEditorAgent`.

**Requirements:** R2, R4, R5, R6, R8, R9, R11, R12

**Dependencies:** U2, U3, U5

**Files:**
- Create: `apps/playground/src/agent/server/agentEndpoint.ts`
- Create: `apps/playground/src/agent/server/devServerPlugin.ts`
- Modify: `apps/playground/vite.config.ts`
- Test: `apps/playground/src/agent/__tests__/agent-endpoint.test.ts`

**Approach:**
- Implement the endpoint as a framework-free handler that accepts Node request/response-like objects or a small
  adapter interface. This makes it testable without booting Vite.
- Register the handler in a Vite plugin under `/api/agent`, accepting only `POST`.
- Parse JSON body with a small size limit. Reject invalid JSON, wrong method and unknown kind before model
  execution.
- Return consistent JSON response with `ok`, `error.code`, `error.message`, and structured agent payload.
- Keep `/api/runtime` proxy unchanged.
- Do not expose provider env through Vite `define`, `import.meta.env` or client-side code.

**Test scenarios:**
- Happy path: `POST /api/agent` with audit request invokes injected runner and returns JSON.
- Happy path: proposal response includes pending proposal id and audit record id.
- Edge case: `GET /api/agent` returns method error and does not call runner.
- Edge case: invalid JSON returns invalid request and does not call model.
- Edge case: missing model config maps to `agent_not_configured`.
- Security: response redaction removes token-like fields from error summaries.

**Verification:**
- `pnpm -C apps/playground test -- src/agent/__tests__/agent-endpoint.test.ts`
- Manual smoke with `pnpm dev` after implementation

---

### U7. Playground Client Session and Minimal Developer UI

**Goal:** Add a small playground-only interaction path so developers can run audit/proposal requests against the
current editor document without building the formal Agent panel.

**Requirements:** R2, R4, R5, R6, R8, R9, R11

**Dependencies:** U2, U6

**Files:**
- Create: `apps/playground/src/agent/client/agentClient.ts`
- Create: `apps/playground/src/agent/client/usePlaygroundAgentSession.ts`
- Modify: `apps/playground/src/App.vue`
- Test: `apps/playground/src/agent/__tests__/playground-agent-session.test.ts`
- Test: `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`

**Approach:**
- Add a browser client function that posts typed JSON to `/api/agent` and normalizes network/endpoint errors.
- Add a small composable/session helper with `idle | loading | success | error`, latest response, latest
  proposal and latest audit id.
- In `App.vue`, add a minimal section in the existing controls drawer for:
  - audit current canvas
  - propose change from a text prompt
  - display latest issues/proposal summary/error
- Build requests from `mainEditorStore.exportDocument()`, current mode, selected ids and material summaries.
  Do not pass `bindingValues.value` or `runtimeDatasetVariables.value`.
- For multi-instance mode, either disable the agent controls with a clear local message or scope them explicitly
  to one selected store. Prefer disabling in Unit 2 unless the UI can clearly choose target instance.
- Keep the existing smoke test stable; if the new UI adds controls that affect query order, update the test to
  locate controls by label/text rather than index.

**Test scenarios:**
- Happy path: clicking audit posts a sanitized audit request and renders returned issue summary.
- Happy path: submitting proposal prompt renders pending proposal summary and does not call store apply.
- Edge case: endpoint error renders a concise playground error without breaking editor rendering.
- Edge case: multi-instance mode does not accidentally audit both documents or merge contexts.
- Regression: existing mode switching, add demo node and multi-instance smoke still pass.
- Security: mocked fetch payload excludes `bindingValues` and runtime variable values from `App.vue` path.

**Verification:**
- `pnpm -C apps/playground test`
- Manual smoke with `pnpm dev`

---

### U8. Redacted Audit Log and Playground Documentation

**Goal:** Provide minimal in-memory audit records and document how developers configure and safely use the
playground Agent runtime.

**Requirements:** R6, R8, R9, R10

**Dependencies:** U3, U4, U5, U6

**Files:**
- Create: `apps/playground/src/agent/server/auditLog.ts`
- Create or modify: `apps/playground/.env.example`
- Modify: `apps/playground/README.md`
- Test: `apps/playground/src/agent/__tests__/agent-audit-log.test.ts`

**Approach:**
- Define `AgentAuditRecord` with minimal fields: id, timestamp, request kind, prompt summary, document hash,
  selected ids count, tool names/statuses, proposal id, approval status, final status and error summary.
- Store records in memory for the dev server lifetime. No persistence and no local file writes in Unit 2.
- Implement a redaction helper for obvious secret fields and values:
  - authorization/cookie/token/apiKey/key/password/secret-like paths
  - env-like keys
  - runtime variable values supplied by playground
- README should explain:
  - required env variables
  - `/api/agent` is local dev middleware
  - missing config behavior
  - privacy boundary: runtime values and provider keys must not be sent to the model or audit log
  - Unit 2 generates proposals only; apply is handled later
- `.env.example` should contain empty placeholders only.

**Test scenarios:**
- Happy path: successful audit creates a record with tool names and status.
- Happy path: proposal creates a record with proposal id and pending status.
- Edge case: model/tool error creates a record with safe error summary.
- Security: redaction masks token-like fields in nested objects.
- Security: audit record never stores `demo-token`, `OPENAI_API_KEY` value or current `bindingValues` values.

**Verification:**
- `pnpm -C apps/playground test -- src/agent/__tests__/agent-audit-log.test.ts`
- `pnpm -C apps/playground typecheck`

---

## Sequencing

1. U1 first: dependency and compile boundary must exist before any AI SDK imports.
2. U2 next: typed request and sanitizer are the safety boundary for every later unit.
3. U3 and U4 can proceed after U2: provider config and tool adapter are independent enough to implement in
   parallel during execution, but both depend on Unit 1 outputs.
4. U5 integrates model orchestration once provider and tool adapter contracts are available.
5. U6 exposes the runtime through Vite dev middleware.
6. U7 adds a minimal playground UI/client path.
7. U8 can start with U5/U6 but should finish after endpoint response shape stabilizes.

---

## System-Wide Impact

- `apps/playground` gains local AI runtime dependencies and a dev-only endpoint.
- Published editor packages remain AI/provider-free.
- `pnpm -r typecheck` will now typecheck Node-only agent server files through `apps/playground/tsconfig.node.json`.
- Playground dev server becomes responsible for two local API surfaces: existing `/api/runtime` proxy and new
  `/api/agent` middleware.
- Existing playground demos should remain usable without model env; Agent controls should show
  `agent_not_configured` rather than failing app startup.

---

## Risks

| Risk | Mitigation |
|---|---|
| AI SDK imports leak into browser bundle | Static boundary test, tsconfig app/server split, no server imports from client files |
| Model key or runtime token leaks into prompt/audit | Request types exclude values, sanitizer tests, audit redaction tests |
| Runtime bypasses Unit 1 tool semantics | Adapter consumes `@ek-aiot/2d-editor-agent` catalog only; no duplicate validation/diff logic |
| Model mutates document before preview | Unit 2 exposes proposal-only tools and no live apply executor |
| Missing model env breaks playground startup | Lazy provider resolution inside request handler and typed `agent_not_configured` response |
| Tool loop runs too long or retries denied writes | Bounded `stopWhen`, max step tests, denial prompt policy |
| Server tests are accidentally run under browser assumptions | Use direct handler tests and per-test environment annotations where needed |
| Existing App smoke test becomes brittle | Update selectors to text/labels if new controls change element order |

---

## Acceptance Checklist

- `apps/playground` is the only package with AI SDK/provider dependencies.
- Browser-safe source files do not import `ai`, `@ai-sdk/*`, provider SDKs or Node-only server modules.
- `/api/agent` accepts audit/propose requests and returns typed JSON.
- Missing provider config produces `agent_not_configured` without editor mutation or app crash.
- Audit request calls read/validate tools and records redacted tool calls.
- Proposal request returns a pending proposal/diff and does not apply it.
- Denied approval is recorded and not retried as a live mutation.
- Tests prove `bindingValues` and `runtimeDatasetVariables` values are excluded from requests, prompts and audit.
- Existing playground smoke test still passes.
- `pnpm -C apps/playground test`, `pnpm -C apps/playground typecheck` and root format checks pass.
