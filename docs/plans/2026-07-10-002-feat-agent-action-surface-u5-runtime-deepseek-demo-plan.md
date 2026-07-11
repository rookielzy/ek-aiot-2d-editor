---
title: "Agent Action Surface U5 Runtime and DeepSeek Demo - Plan"
type: feat
date: 2026-07-10
topic: agent-action-surface-u5-runtime-deepseek-demo
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
origin: docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md
architecture: docs/agent-action-surface-architecture.md
scope: U5 only
depends_on:
  - docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md
  - docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md
  - docs/plans/2026-07-09-003-feat-agent-action-surface-u3-detailed-plan.md
  - docs/plans/2026-07-10-001-feat-agent-action-surface-u4-react-review-entry-plan.md
---

# Agent Action Surface U5 Runtime and DeepSeek Demo - Plan

## Goal Capsule

- **Objective:** 新增 package-shaped `@ek-aiot/2d-editor-agent-runtime` workspace package，以 browser-safe client、server-only handler/adapters 和 DeepSeek provider adapter 打通 proposal-first 的真实模型演示；Vue 与 React playground 均能注入同一 client，而发布的 editor/core/UI 包仍不携带 provider、凭证或 server 能力。
- **Product authority:** 行为边界继承 `docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md` 与 `docs/agent-action-surface-architecture.md`。U1-U4 已提供并实现 Canvas Intent IR、safe context、proposal compiler、Vue/React review entry；本计划只能消费这些公共合同，不能重新定义或绕过它们。
- **Execution profile:** Deep 级跨 package/server/playground 工作。核心交付是未来可发布的 npm 包形状和本地可运行 DeepSeek demo，不是一次真正的 npm 发布。
- **Stop conditions:** 不允许新增 package root export；不允许 browser client import `node:`、server 或 provider modules；不允许 editor/core/UI package 声明 runtime、provider/AI SDK 或 MCP 依赖；不允许 provider output 绕过 core proposal compiler；不允许 API key、authorization/cookie、raw prompt、完整 safe context、raw provider response 或 reasoning 进入 browser response、timeline、logger 或 diagnostics；不允许生产 handler 在没有宿主授权 hook 时调用 provider。
- **Open blockers:** 无。默认采用 DeepSeek JSON mode、显式关闭 thinking；strict tool mode 仅为显式配置的 beta 路径。真实 provider 只作为显式配置后的手工 smoke，CI 使用 stubbed fetch。

---

## Product Contract

### Summary

U5 交付第一个 provider-neutral runtime package 和 DeepSeek demo。浏览器把 U1 生成的 safe context 与敏感 prompt 发送给宿主 endpoint；服务端先做授权、请求防护、协议检查、prompt redaction 和安全诊断，再调用 DeepSeek。返回浏览器的始终只是规范化 timeline、candidate intents、unresolved 项和脱敏错误，最终 proposal 编译与 apply 仍由已完成的 core/UI 路径负责。

### Problem Frame

U1-U4 已经把编辑器侧的安全边界落地，但当前只有 stub runtime，两个 playground 不能证明真实 provider 的最小接入路径。把 provider 调用直接放进浏览器、editor/core/UI 包，或让 Vite config 暴露 key，会破坏 proposal-first 和发布依赖边界。

U5 需要证明另一条更严格的路径：runtime package 可以独立演进和未来发布，server handler 可被非 Vite 宿主复用，playground 只注入 browser-safe client；DeepSeek 的不稳定或恶意输出仍只是 core compiler 的候选输入。

### Requirements

**Runtime response and safe observability**

- R18. Runtime 为模型调用返回用户可理解的规范化阶段事件，而不是 provider 原始 event。
- R19. 可见 timeline 只包含脱敏的工具或阶段摘要、数量和校验结果。
- R20. Runtime response、timeline、diagnostics 和日志默认不携带 raw prompt、reasoning、provider payload、runtime values 或 dataset responses。

**Package and dependency boundary**

- R23. Runtime/provider 集成与发布的 editor/core/UI 包保持依赖隔离。
- R26. Runtime package 具备 browser-safe client、server handler/plugin 和 server-only provider adapter 的明确子路径边界，root export 不扩大浏览器能力。
- R27. `.env` 只在服务端 Vite config/handler 路径中读取；浏览器只得到 endpoint client。
- R28. Runtime 在调用 provider 前检查 Agent runtime 与 Canvas Intent IR 版本；不兼容时返回 `agent_runtime_incompatible`。

**Endpoint and provider safety**

- R24. Endpoint 只接受具有 redaction/budget metadata 的 safe context，不能把未经策略处理的业务标识默认转发给 provider。
- R25. 预算截断 metadata 必须保留给现有 UI/proposal 流，runtime 不得静默扩张上下文。
- R29. 生产 handler 需要宿主授权 hook 才能调用 provider；无鉴权演示必须显式 opt-in 且仅限本地开发来源。
- R30. Provider call 前执行 server-side prompt redaction；raw prompt 默认不写入可见或诊断输出，演示直传必须显式 opt-in。
- R31. Logger/diagnostics 默认脱敏，不记录 key、authorization header、raw response、完整 safe context、raw prompt 或 reasoning。

### Key Flows

- F1. **真实 provider proposal：** Vue 或 React playground 创建 browser-safe runtime client；编辑器把 prompt 和 core safe context 发至同源 endpoint；handler 通过请求防护后调用 DeepSeek；UI 按 U3/U4 的不可信响应处理流程编译并审查 proposal，确认前画布不变。
- F2. **缺少配置或拒绝请求：** 缺 key、版本不兼容、未授权、来源不可信、超出 body/rate limit 或 safe context metadata 缺失时，handler 返回脱敏错误且不调用 provider；playground 本身仍可加载，drawer 显示不可用或错误状态。
- F3. **部分 proposal：** DeepSeek 返回可解析的 candidate intents 与无法满足的内容时，runtime 返回可应用候选和 unresolved；core compiler 再次执行范围、材料、几何和禁止 intent 校验。

### Acceptance Examples

- AE6. **业务标识脱敏与上下文预算：** 发送给 provider 的 context 已带 redaction/budget metadata；默认 prompt redaction、timeline 与 logger 不泄漏业务标识或原始输入；截断 warning 保持可见。
- AE7. **可发布 runtime 包的最小接入：** 宿主注册 server handler/plugin、在服务端配置 DeepSeek、提供授权策略，并向 Vue/React shell 注入 browser-safe client；key 不进入 browser bundle，协议不兼容或未授权时不调用 provider。

### Scope Boundaries

- 本计划只实现 DeepSeek 这一首个 provider adapter，不引入 OpenAI SDK、AI SDK、LangChain/LangGraph、MCP transport 或 provider registry。
- Vite adapter 是 localhost 开发 demo 的宿主接入；Vite preview/生产部署、Express/Next/Nest/serverless adapter 的完整集成留给后续，通用 Web `Request`/`Response` handler 是其预留边界。
- 不改变 U1-U4 的 Canvas Intent、safe context、proposal compiler、Vue/React drawer 或 history 语义；必要时只修正阻止 runtime 接入的已验证 defect。
- 不进行 npm publish、semver/release workflow、registry smoke 或全局 Agent 文档清理；这些由父计划 U6 和后续发布工作承担。
- 不实现 browser-only `.env` 配置、图片/CAD 解析、删除 intent、before/after overlay、raw JSON/provider debug 视图或真实 key 的 CI 测试。

### Dependencies / Assumptions

- U1-U4 已完成且其 root public Agent exports 可用：`AgentRuntimeClient`、request/response 类型、版本常量、timeline/candidate intent 类型与 core compiler。
- Node `>=22` 提供稳定的 native `fetch`、`Request`、`Response`、`AbortController` 和 Web Streams，因此 runtime 不需要引入 provider SDK 或 HTTP client dependency。
- playground 使用演示材料和显式目标区域；对真实业务画布，宿主仍要自行配置 context/prompt redaction 与 production authorization。
- DeepSeek config 由服务端读取 `DEEPSEEK_API_KEY`、`EK_AGENT_MODEL`、`EK_AGENT_BASE_URL` 和可选 runtime flags；任何 `VITE_*` provider key 都不在范围内。

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged。该细化计划只把父计划 U5 的 package boundary、DeepSeek adapter、endpoint guard 和双 playground demo 拆成可依赖排序的实现单元；不改变 v1 的 proposal-first、provider-neutral、safe-context 或 no-delete 产品范围。

### Plan Depth

这是 Deep 级计划。它新增一个未来可发布 package，跨越 browser/server 边界、外部 provider contract、secret/authorization posture、Vite dev host 与两个 editor shell 的宿主接入。错误的 module graph 或安全默认值会在发布前就造成高风险。

### Key Technical Decisions

- KTD1. **Runtime package 不提供 root export。** `@ek-aiot/2d-editor-agent-runtime` 只公开 `./client`、`./protocol`、`./server/node`、`./server/vite` 与 `./providers/deepseek`。没有 `.` export 能避免消费者误以为 server/provider 能力适合 browser import。
- KTD2. **Core 是唯一 wire protocol 权威。** Runtime 的 `protocol` entry 只 re-export core public Agent types/constants 或提供兼容 helper；不得复制 `AgentRuntimeProposeRequest`、`AgentRuntimeProposeResponse`、timeline 或 Canvas Intent 定义。
- KTD3. **browser client 是窄 HTTP transport。** client 只 POST 到同源/宿主指定 endpoint，使用 browser `fetch` 与 type-only core contract；它不读取 env、不持有 key、不执行 provider parsing，也不替代 U3/U4 对 response 的 unknown normalization。
- KTD4. **默认 DeepSeek 路径是 JSON mode。** adapter 使用 native `fetch` 请求 Chat Completions，显式传递 `response_format: { type: "json_object" }`、包含 JSON 输出说明的系统消息，并默认传递 `thinking: { type: "disabled" }`。这是当前官方文档支持且风险较低的路径。
- KTD5. **strict tool mode 只能显式开启。** strict 模式必须使用 DeepSeek beta base URL、所有 object property required、`additionalProperties: false`，并拒绝不受支持的 schema constraints。它绝不替代 local candidate shape validation 与 core semantic validation。
- KTD6. **framework-neutral handler 在 provider 前建立 trust gate。** 核心 handler 使用 Web `Request`/`Response`；Node 和 Vite 仅桥接。它在读取/转发 provider 前执行 method/content/body/origin/rate-limit/authorization/protocol/context-metadata 检查、prompt redaction 与 safe diagnostics。
- KTD7. **production fail-closed，local demo explicit opt-in。** 生产配置没有 `authorizeRequest` 时不能调用 provider。无鉴权只在显式开发配置、固定 localhost host/origin allowlist 和轻量 per-process rate limit 下成立；same-origin 本身不是授权机制。
- KTD8. **安全诊断是摘要而非 payload log。** handler 为请求生成 fresh server-side correlation id，仅用在 server-side safe logger；向 UI 返回现有 core `AgentRuntimeError` 形状，绝不以 correlation id 为由回传 raw input、headers 或 response。
- KTD9. **playground 通过 Vite server config 注入 runtime。** Vite config 仅在 dev-server 路径读取未前缀 env 并构造 Vite adapter；App 只 import `./client` client。Vue 与 React 分别传入显式 demo target，避免空选区导致合法 demo 无法运行。
- KTD10. **Vite server entry 与 browser/test graph 分开加载。** Vite config 只注册轻量 wrapper plugin；wrapper 的 `configureServer` 中才动态加载已构建的 `@ek-aiot/2d-editor-agent-runtime/server/vite` subpath 并委托 middleware。每个 playground 的 `predev` 必须先准备 runtime 及其 workspace 依赖，保证干净 checkout 不依赖偶然存在的 `dist`。浏览器与 Vitest 只 alias `@ek-aiot/2d-editor-agent-runtime/client` 到 source；应用 `tsconfig.app` 也只为该 client 加 source path，`tsconfig.node` 可为动态 server import 提供 type-only source path，绝不把 server/provider 设为 Vite browser alias。Vitest config 不再 merge 会注册 wrapper plugin 的 Vite config，而是显式复用所需 framework/client alias。这样 package 的发布入口在 dev server 中被真实消费，同时 build、preview 和 test 不会因 server-only dist 或 provider 配置而偶然耦合。

### High-Level Technical Design

```mermaid
flowchart LR
  subgraph Browser["Vue / React playground browser"]
    Shell["Completed editor shell"]
    Client["browser-safe runtime client"]
  end

  subgraph Runtime["@ek-aiot/2d-editor-agent-runtime"]
    Vite["Vite / Node adapter"]
    Handler["Web Request/Response handler"]
    Guards["authorization, redaction, limits, safe logger"]
    Adapter["DeepSeek adapter + schema profile"]
  end

  Core["editor-core public Agent contract"]
  Provider["DeepSeek Chat Completions"]

  Shell -->|safe context + prompt| Client
  Client -->|POST| Vite
  Vite --> Handler
  Handler --> Guards
  Guards --> Adapter
  Adapter --> Provider
  Provider --> Adapter
  Adapter -->|sanitized candidates/events| Handler
  Handler --> Client
  Client --> Shell
  Shell -->|compile/apply proposal| Core
  Runtime -. type-only/public contract .-> Core
```

```mermaid
sequenceDiagram
  participant UI as Playground editor shell
  participant C as Runtime client
  participant H as Server handler
  participant G as Guard and redaction
  participant D as DeepSeek adapter
  participant P as DeepSeek
  participant Core as Existing core compiler

  UI->>C: prompt + safe context
  C->>H: POST proposal request
  H->>G: validate protocol, metadata and request policy
  alt rejected or not configured
    G-->>C: sanitized typed error, no provider call
  else accepted
    G->>D: redacted prompt + safe context
    D->>P: Chat Completions request
    P-->>D: model response
    D-->>H: normalized candidates and safe timeline
    H-->>C: runtime response
    C-->>UI: untrusted response boundary
    UI->>Core: compile candidate intents locally
  end
```

### Existing Code Context

- `packages/editor-core/src/agent/protocol.ts` defines protocol version `1`, sensitive `userPrompt`, request/response envelopes and compatibility errors; `packages/editor-core/src/agent/runtime.ts` defines the single-method `AgentRuntimeClient` contract.
- `packages/editor-core/src/agent/context.ts`, `redaction.ts` and `budget.ts` ensure browser callers send a redacted, budgeted `AgentCanvasContext` with metadata. A server can validate metadata shape but cannot prove a browser constructed it, so production authorization remains required.
- `packages/editor-core/src/agent/types.ts` and `proposal.ts` own candidate parsing and semantic compilation. Runtime may normalize provider output but must not become a second proposal executor.
- `packages/editor/src/app/composables/useAgentReview.ts` and `packages/editor-react/src/hooks/useAgentReview.ts` deliberately receive runtime responses as `unknown`, normalize them, check protocol compatibility and scan unsafe fields before calling `compileAgentProposal`.
- `apps/playground/vite.config.ts` and `apps/react-playground/vite.config.ts` are Vite-only hosts with source aliases. Vue's node tsconfig/vitest config still reference deleted `src/agent` server paths and must be corrected as part of the host wiring.
- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`, `packages/editor/src/__tests__/editor-bundle-externalization.test.ts` and `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts` already reject runtime/provider dependencies in released packages; U5 adds runtime-owned export graph proof rather than weakening those guards.

### Output Structure

```text
packages/editor-agent-runtime/
  package.json
  tsconfig.json
  tsconfig.build.json
  vite.config.ts
  vitest.config.ts
  src/
    client/
      index.ts
      createAgentRuntimeClient.ts
    protocol.ts
    provider/
      types.ts
      deepseekSchemaProfile.ts
      deepseekAdapter.ts
    providers/
      deepseek.ts
    server/
      agentHandler.ts
      nodeAgentHandler.ts
      promptRedaction.ts
      requestGuards.ts
      safeLogger.ts
      viteAgentPlugin.ts
      node.ts
      vite.ts
    __tests__/
      client-entry-boundary.test.ts
      package-exports-boundary.test.ts
      deepseekSchemaProfile.test.ts
      deepseekAdapter.test.ts
      agentHandler.test.ts
      nodeAgentHandler.test.ts
      promptRedaction.test.ts
      safeLogger.test.ts
      viteAgentPlugin.test.ts
apps/playground/
  package.json
  tsconfig.app.json
  vite.config.ts
  tsconfig.node.json
  vitest.config.ts
  src/App.vue
  src/__tests__/playground-agent-host.test.ts
apps/react-playground/
  package.json
  tsconfig.app.json
  tsconfig.node.json
  vite.config.ts
  vitest.config.ts
  src/App.tsx
  src/__tests__/app-host-wiring.test.tsx
```

### Risks & Mitigations

- **Provider schema drift or malformed output:** keep JSON mode as default, cover strict/non-strict profile separately, map parse failures to safe errors, validate candidate shape locally and let core re-run semantic validation.
- **Provider key abuse:** require server-only env, POST/body/origin/rate-limit checks and authorization before provider invocation. Local unauthenticated mode must be explicit and host-bound.
- **Sensitive data leak:** treat context redaction, prompt redaction and logging redaction as separate controls; response and diagnostics tests use sentinel values to prove all three boundaries.
- **Browser bundle contamination:** omit root export, divide public subpaths, use type-only core imports in client, externalize server builtins/core in package build, and test import graph/manifest boundaries.
- **Vite demo mistaken for production server:** mark its scope as local development only; preserve generic handler/node adapter so production integrations do not copy dev policy.
- **Model cost or runtime flakiness in CI:** all automated tests stub fetch/provider; a real-key smoke is manual and opt-in, with missing configuration represented as a normal drawer state.

### Sources / Research

- Parent scope: `docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md` (U5, R18-R31, AE6-AE7).
- Architecture: `docs/agent-action-surface-architecture.md` (package topology, endpoint guards, package boundary and verification strategy).
- Upstream handoffs: `docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md` and `docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md` (runtime input/output and candidate semantics); U3/U4 plans establish the browser normalization and injected-client contract.
- DeepSeek official documentation: [Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion), [JSON Output](https://api-docs.deepseek.com/guides/json_mode), [Tool Calls](https://api-docs.deepseek.com/guides/tool_calls), [Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode), and [Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing). These sources make JSON mode, `thinking: disabled`, `deepseek-v4-pro` defaulting, and strict beta/schema constraints load-bearing decisions.
- Vite official documentation: [Plugin API](https://vite.dev/guide/api-plugin.html) confirms `configureServer` middleware is a dev-server hook, supporting the Vite-local-demo scope boundary.

---

## Implementation Units

### U5.1 Runtime Workspace Package, Subpath Exports, and Browser Client

**Goal:** Create the private workspace package with future-publishable subpath exports and a browser-safe client that implements the existing core runtime contract without importing server/provider code.

**Requirements:** R23, R26-R28, AE7.

**Dependencies:** U1, U3, U4.

**Files:**

- `packages/editor-agent-runtime/package.json`
- `packages/editor-agent-runtime/tsconfig.json`
- `packages/editor-agent-runtime/tsconfig.build.json`
- `packages/editor-agent-runtime/vite.config.ts`
- `packages/editor-agent-runtime/vitest.config.ts`
- `packages/editor-agent-runtime/src/client/index.ts`
- `packages/editor-agent-runtime/src/client/createAgentRuntimeClient.ts`
- `packages/editor-agent-runtime/src/protocol.ts`
- `packages/editor-agent-runtime/src/__tests__/client-entry-boundary.test.ts`
- `packages/editor-agent-runtime/src/__tests__/package-exports-boundary.test.ts`

**Approach:**

- Create `@ek-aiot/2d-editor-agent-runtime` as `private: true`, ESM-only workspace package. It depends at runtime only on `@ek-aiot/2d-editor-core` and has no DeepSeek/OpenAI/AI SDK dependency; Node 22 native fetch removes the need for an HTTP client dependency.
- Define only explicit `exports`: `./client`, `./protocol`, `./server/node`, `./server/vite` and `./providers/deepseek`. Omit the `.` key entirely, along with root `main`/`module`/`types` fallbacks or a root source entry. Configure Vite library entries and TypeScript declaration output for every declared subpath, with `types`/`import` export targets that agree with generated `dist` layout so the package can later be made public without an export-map rewrite.
- Make `src/protocol.ts` re-export core public request/response/types/constants. It may hold a compatibility helper, but must not declare a parallel wire type or duplicate numeric versions.
- Implement `createAgentRuntimeClient` as a narrow configurable fetch transport: endpoint URL, injectable fetch implementation for tests, same-origin credential policy, request abort/network/non-JSON failure mapping and JSON response parsing. It forwards the core request envelope; it never reads env, adds provider authorization, emits diagnostics or interprets provider semantics.
- Preserve U3/U4's defensive boundary: client return data may be typed to satisfy `AgentRuntimeClient`, but UI continues to receive it as `unknown` and normalizes it before proposal compilation.
- Configure the package build to externalize core and Node builtins from server entrypoints. Do not create `src/index.ts`; tests must prove an accidental root import fails resolution rather than loading server capability.
- Run the runtime package test suite in Node and give its typecheck/build configuration the same explicit core source/declaration path strategy used by existing workspace packages. Browser-client tests inject `fetch`, so this package does not need a DOM-only test environment.

**Patterns to follow:**

- `packages/editor-core/package.json`, `tsconfig.build.json`, `vite.config.ts` and `vitest.config.ts` for package scripts/declarations.
- `packages/editor-core/src/agent/protocol.ts` and `runtime.ts` for the authority of protocol/client types.
- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts` for source/manifest boundary scans.

**Test Scenarios:**

- Covers AE7. Importing `./client` produces an object type-compatible with core `AgentRuntimeClient`; its POST body preserves matching protocol versions, prompt metadata and safe context.
- A successful stubbed JSON response is returned to the shell boundary without client-side provider interpretation; network timeout/abort, non-OK and non-JSON responses become sanitized runtime failures rather than throwing raw response text.
- Static source/import graph checks prove `./client` and `./protocol` do not import `node:`, `server`, `provider`, `providers`, `process.env`, `DEEPSEEK_API_KEY` or provider SDK packages.
- Export-map tests prove `.` and root fallback fields are absent, only declared subpaths resolve, and server/provider entries cannot be reached through the browser client entry.
- Package-boundary tests prove existing editor/core/UI manifests still omit the runtime package and provider/AI/MCP dependencies.

**Execution note:** Start with export-map and type-identity tests. A browser-safe package graph is the invariant that makes later adapter work safe to add.

**Verification:** `pnpm -C packages/editor-agent-runtime test -- client-entry-boundary package-exports-boundary` and `pnpm -C packages/editor-agent-runtime typecheck` pass before provider implementation starts.

### U5.2 Provider Contract, DeepSeek Schema Profiles, and Adapter

**Goal:** Add a server-only provider abstraction and the first DeepSeek adapter, returning only normalized candidate intents, unresolved items, timeline events and sanitized errors.

**Requirements:** R18-R20, R23, R28, R30-R31, AE6-AE7.

**Dependencies:** U5.1, U1, U2.

**Files:**

- `packages/editor-agent-runtime/src/provider/types.ts`
- `packages/editor-agent-runtime/src/provider/deepseekSchemaProfile.ts`
- `packages/editor-agent-runtime/src/provider/deepseekAdapter.ts`
- `packages/editor-agent-runtime/src/providers/deepseek.ts`
- `packages/editor-agent-runtime/src/__tests__/deepseekSchemaProfile.test.ts`
- `packages/editor-agent-runtime/src/__tests__/deepseekAdapter.test.ts`

**Approach:**

- Define a provider-facing input that already contains redacted prompt, safe context, locale and protocol metadata. Its output is provider-neutral and contains no raw provider object, raw prompt, raw context, request headers or reasoning field.
- Build a DeepSeek schema profile rather than deriving a provider schema blindly from the TypeScript CanvasIntent union. Default profile uses JSON output with a JSON-specific system instruction and an example envelope containing candidate intents/unresolved items. Adapter validates JSON envelope and each candidate shape locally with core's `validateCanvasIntentCandidate`, then leaves material/range/geometry/forbidden-intent semantics to `compileAgentProposal`.
- Offer strict tool calling only through explicit adapter configuration. Validate beta base URL and strict-schema invariants before a network request; generate only DeepSeek-supported object/array constraints. Reject invalid configuration locally instead of silently downgrading to a different provider mode.
- Build request config from server-only values: required `DEEPSEEK_API_KEY`, default model `deepseek-v4-pro` unless `EK_AGENT_MODEL` overrides it, default `https://api.deepseek.com` base URL unless `EK_AGENT_BASE_URL` overrides it, and explicit thinking disable unless `EK_AGENT_ENABLE_THINKING=1`. Normalize base URL before appending Chat Completions path.
- Bound provider cost and parser exposure with server-only output-token and response-byte limits in addition to an `AbortController` timeout. Read/parse the response within that byte limit, then translate non-2xx, timeout/abort, oversized/empty/malformed JSON, missing completion content, missing strict tool call and truncated completion outcomes to stable, non-sensitive error codes/summaries.
- Treat local candidate validation as a gate, not an error-forwarding channel: invalid candidates and provider-authored `unresolved_request.safeSummary` map to fixed local codes/summaries, without copying validator `received` values, provider-authored free text or any raw response fragment into the runtime envelope.
- Generate timeline entries from runtime-owned stages and counts, not provider text. When thinking is explicitly enabled, discard reasoning content completely; it must never enter returned objects, safe logger input or test snapshots.

**Patterns to follow:**

- `packages/editor-core/src/agent/types.ts` for candidate intent shape validation and prohibited kinds.
- `packages/editor-core/src/agent/timeline.ts` for allowed timeline phases and safe summary boundaries.
- `packages/editor-core/src/agent/__tests__/agent-protocol.test.ts` for sentinel-based raw field assertions.

**Test Scenarios:**

- Default profile sends `response_format: json_object`, an explicit JSON instruction and `thinking: { type: "disabled" }`; model/base URL/key are selected from server-only config without exposing config in return values.
- A JSON response containing a pump-station candidate produces core-compatible candidate intents and sanitized runtime timeline; malformed candidate shapes become safe unresolved/error results and never become raw output.
- Adapter maps HTTP error, timeout, empty content, malformed JSON and truncated/no-tool response cases to typed safe errors without echoing provider body or headers.
- Adapter enforces output-token/response-byte limits; an oversized provider payload is rejected without retaining or echoing its body.
- Strict profile accepts only beta endpoint plus supported schema subset; it requires all object properties and `additionalProperties: false`, and rejects unsupported length/item constraints before fetch.
- With thinking explicitly enabled, request configuration changes as intended but a fixture containing `reasoning_content` does not appear in returned timeline, errors, unresolved values or logger payload.
- Covers AE6. Prompt/context/provider-response sentinel strings are absent from every normalized output field and serialized test snapshot.
- Invalid-candidate and provider-authored-unresolved fixtures carrying sentinel text prove the adapter returns only fixed local summaries and no validator `received` value.

**Execution note:** Implement against stubbed fetch first. Never make a real provider request part of the test suite.

**Verification:** `pnpm -C packages/editor-agent-runtime test -- deepseekSchemaProfile deepseekAdapter` passes with no provider credential present.

### U5.3 Framework-Neutral Handler, Request Guards, Prompt Redaction, and Safe Diagnostics

**Goal:** Establish the server trust boundary that validates runtime requests, applies policy before provider invocation and returns only core-compatible sanitized responses.

**Requirements:** R18-R20, R24-R25, R28-R31, AE6-AE7.

**Dependencies:** U5.1, U5.2, U1.

**Files:**

- `packages/editor-agent-runtime/src/server/agentHandler.ts`
- `packages/editor-agent-runtime/src/server/requestGuards.ts`
- `packages/editor-agent-runtime/src/server/promptRedaction.ts`
- `packages/editor-agent-runtime/src/server/safeLogger.ts`
- `packages/editor-agent-runtime/src/__tests__/agentHandler.test.ts`
- `packages/editor-agent-runtime/src/__tests__/promptRedaction.test.ts`
- `packages/editor-agent-runtime/src/__tests__/safeLogger.test.ts`

**Approach:**

- Make `agentHandler` the framework-independent engine with Web `Request`/`Response` input/output. Parse JSON from `unknown` with an actual byte ceiling, validate request envelope/array/object shapes, bounded prompt length, and both top-level and `context.protocol` runtime/IR versions. The two version pairs must match each other and the core constants before selecting a provider; also require safe-context redaction/budget metadata.
- Treat metadata validation as a transport guard, not proof of browser provenance. Production safety derives from authorization plus host trust boundaries; the handler must not claim it can reconstruct or authenticate the source document from browser-supplied safe context.
- Make request policy composable: POST-only, JSON content type, explicit trusted host/origin allowlist, configurable body limit, bounded in-memory rate limiter and a host `authorizeRequest` hook. All JSON responses carry `Cache-Control: no-store`; guard rejection must return a safe core-compatible error response and must not call adapter/fetch.
- Require `authorizeRequest` outside explicitly local development mode. The development bypass needs `allowUnauthenticatedDev: true` and fixed localhost origins/hosts; never infer permission merely because an Origin header is same-origin. Do not trust forwarded-IP headers by default when deriving a rate-limit key.
- Execute prompt redaction after authorization and before adapter invocation. Default policy performs conservative masking of obvious identifiers while preserving task wording; host may provide a stronger policy. `allowRawPromptForDemo` is accepted only in explicit local demo configuration and is still excluded from responses/logs.
- Generate a fresh server-side correlation id for logger/diagnostics; do not treat browser-supplied `promptMetadata.correlationId` as a trusted trace id or reflect it back. Send safe logger/diagnostics only fixed event names, stage, codes, counts and policy outcomes. Never accept arbitrary record objects as log payloads. Error objects returned to UI remain within the existing core runtime error envelope.

**Patterns to follow:**

- `packages/editor-core/src/agent/protocol.ts` for version incompatibility response shape.
- `packages/editor-core/src/agent/context.ts` for mandatory safe-context metadata.
- `packages/editor-core/src/agent/timeline.ts` for forbidden raw field names and summary limits.

**Test Scenarios:**

- Matching request passes through authorization, prompt redaction and provider adapter in that order; adapter receives only redacted prompt plus the submitted safe context.
- Covers AE6. Default and host-defined prompt redaction mask fixture device/site/asset markers; raw prompt is absent from response, timeline, error, safe logger and diagnostics capture.
- Invalid method/content type, body above configured limit, malformed JSON/envelope, missing context metadata, mismatched top-level/context protocol or IR versions, untrusted host/origin and exhausted rate bucket each return a typed safe error and leave provider fetch uncalled.
- Production configuration without authorization hook fails closed; explicit local demo configuration can proceed only for allowlisted localhost origin/host and still applies body/rate/prompt safeguards.
- Missing DeepSeek config returns `agent_not_configured` without calling provider and preserves a valid core response envelope for U3/U4.
- Success and error responses set `Cache-Control: no-store` without introducing CORS or provider-specific response headers.
- Stub logger/diagnostics receive no API key, authorization/cookie, raw provider response, full safe context, raw prompt or reasoning sentinel, including when provider throws or returns malformed data.
- A client-supplied correlation-id sentinel is neither trusted as server tracing input nor reflected in a browser response, logger or diagnostics payload.

**Execution note:** Begin with negative guard tests that spy on adapter/fetch. They establish the no-provider-call property before happy-path wiring is added.

**Verification:** `pnpm -C packages/editor-agent-runtime test -- agentHandler promptRedaction safeLogger` passes, with every rejected-request test asserting zero provider calls.

### U5.4 Node and Vite Server Adapters

**Goal:** Adapt the generic handler to Node middleware and a Vite localhost development endpoint without duplicating provider or security policy logic.

**Requirements:** R23, R27-R29, R31, AE7.

**Dependencies:** U5.3.

**Files:**

- `packages/editor-agent-runtime/src/server/nodeAgentHandler.ts`
- `packages/editor-agent-runtime/src/server/viteAgentPlugin.ts`
- `packages/editor-agent-runtime/src/server/node.ts`
- `packages/editor-agent-runtime/src/server/vite.ts`
- `packages/editor-agent-runtime/src/__tests__/nodeAgentHandler.test.ts`
- `packages/editor-agent-runtime/src/__tests__/viteAgentPlugin.test.ts`

**Approach:**

- Implement the Node adapter as a bounded bridge between Node request/response streams and the Web handler. Preserve method, URL, headers and remote-address metadata needed by trusted-host/rate-limit policy; copy only sanitized handler response headers/body back to Node response.
- Implement Vite plugin as a server-only `configureServer` middleware mounted on one explicit proposal endpoint. It delegates every matching request to the Node adapter, calls `next()` for unrelated paths and never imports the browser client entry.
- Treat Vite plugin as a development host integration. Its only behavior is `configureServer`, so `vite build` and `vite preview` do not create an API; the generic Web handler and Node adapter remain the supported bridge for later production hosts.
- Export these capabilities only through `./server/node` and `./server/vite`; tests must prove the browser client cannot transitively load them.

**Patterns to follow:**

- `apps/playground/vite.config.ts` and `apps/react-playground/vite.config.ts` for current Vite host conventions.
- Vite `configureServer` middleware guidance from the official Plugin API.

**Test Scenarios:**

- Node adapter forwards a valid POST into the shared handler and serializes the same status/body expected from direct Web `Request` tests.
- Node adapter preserves guard failures and does not invoke adapter/fetch for rejected requests.
- Vite plugin registers only its configured endpoint, delegates unrelated requests, and uses the same handler instance/policy rather than an independent provider path.
- Browser entry boundary remains intact when Vite/Node entries and `node:` imports are present elsewhere in the package.
- Local development configuration accepts the designated localhost origin; an alternate or untrusted origin is rejected before provider invocation.

**Verification:** `pnpm -C packages/editor-agent-runtime test -- nodeAgentHandler viteAgentPlugin client-entry-boundary` passes.

### U5.5 Vue Playground Runtime Host and Demo Wiring

**Goal:** Wire the browser-safe runtime client and Vite server adapter into the Vue playground while retaining current editor/multi-instance behavior and fixing stale test/type include paths.

**Requirements:** R18-R20, R23-R31, AE6-AE7.

**Dependencies:** U5.1, U5.4, U3.

**Files:**

- `apps/playground/package.json`
- `apps/playground/tsconfig.app.json`
- `apps/playground/vite.config.ts`
- `apps/playground/tsconfig.node.json`
- `apps/playground/vitest.config.ts`
- `apps/playground/src/App.vue`
- `apps/playground/src/__tests__/playground-agent-host.test.ts`
- `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`

**Approach:**

- Add the runtime workspace package as a Vue playground dependency. Keep `@ek-aiot/2d-editor` and core package manifests unchanged.
- Make Vite config a mode-aware factory. Use `loadEnv(mode, cwd, "")` for server configuration, but register only a wrapper plugin; its async `configureServer` dynamically loads the built `./server/vite` public subpath and creates the DeepSeek handler/plugin with explicit localhost-only demo authorization/origin policy. Do not use a `VITE_*` key or inject provider config into client defines; missing configuration must remain a handler response, not a config-load failure.
- Add `predev` preparation that builds the runtime package and its workspace dependency graph before an actual dev server invokes the wrapper's server import. In Vite/Vitest and `tsconfig.app`, alias/path-map only `@ek-aiot/2d-editor-agent-runtime/client` to workspace source. In `tsconfig.node`, add the server subpath only as a type-resolution path for the dynamic import; never add a browser server/provider alias. Make `vitest.config.ts` self-contained (Vue/Tailwind plus the client alias) instead of merging the wrapper-bearing Vite config, so app tests need neither runtime `dist` nor provider configuration.
- Construct one browser-safe client for the local proposal endpoint and pass it to every active `EditorShell`. Supply a stable host explicit rect target appropriate for the demo canvas so an empty selection does not disable Agent run; preserve existing multi-instance isolation.
- Keep missing key as runtime `not_configured`, not a Vite boot failure. Existing material presets, runtime-dataset proxy and editor controls remain independent of the agent endpoint.
- Remove stale deleted `src/agent` server include patterns from node tsconfig/vitest config, then add focused host tests for the new supported integration path.

**Patterns to follow:**

- `apps/playground/vite.config.ts` alias and Vite plugin composition.
- `apps/playground/src/App.vue` host-owned EditorShell props and multi-instance behavior.
- `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts` for Vue app mounting without a new test library.
- `packages/editor/src/__tests__/editor-agent-review.test.ts` for pump proposal fixture shape and not-configured state expectations.

**Test Scenarios:**

- Covers AE7. Vue app injects a runtime client and explicit target into each rendered editor shell while existing default edit/preview/display and multi-instance flows remain intact.
- Host test captures the injected client/target and uses a stubbed pump-station response to prove the host crosses only the runtime-client contract, never a direct provider import. U3's existing editor tests remain the proof that this contract drives the Vue drawer/review flow.
- Missing key/adapter configuration produces a normalized `agent_not_configured` response and editor loads normally.
- Config-boundary test proves the wrapper loads the server plugin only from `configureServer`, the endpoint is local, browser/test aliases expose only `./client`, and no provider key is exposed through client-facing Vite env/define configuration. It also asserts the app `predev` preparation is present so a clean `pnpm dev` has the built server subpath it requires.
- Regression: existing runtime dataset proxy remains at its prior endpoint and the new agent endpoint does not intercept unrelated API requests.
- Type/test configuration no longer includes deleted `src/agent` directories; the new focused host test is discovered by Vitest.

**Execution note:** Use a stubbed runtime response for app tests. The real provider smoke belongs after package and host tests are green.

**Verification:** `pnpm -C apps/playground test -- playground-agent-host playground-core-migration` and `pnpm -C apps/playground typecheck` pass.

### U5.6 React Playground Runtime Host and Cross-Package Demo Verification

**Goal:** Give the React playground the same safe runtime client/server host path and prove both demo applications consume the package without pulling runtime capability into released editor packages.

**Requirements:** R18-R20, R23-R31, AE6-AE7.

**Dependencies:** U5.1, U5.4, U4, U5.5.

**Files:**

- `apps/react-playground/package.json`
- `apps/react-playground/tsconfig.app.json`
- `apps/react-playground/tsconfig.node.json`
- `apps/react-playground/vite.config.ts`
- `apps/react-playground/vitest.config.ts`
- `apps/react-playground/src/App.tsx`
- `apps/react-playground/src/__tests__/app-host-wiring.test.tsx`
- `apps/react-playground/src/__tests__/dependency-boundary.test.ts`
- `packages/editor-agent-runtime/src/__tests__/package-exports-boundary.test.ts`

**Approach:**

- Add the runtime package as a React playground dependency. Apply the same mode-aware wrapper and `predev` preparation as Vue: load the built `./server/vite` subpath only inside `configureServer`, map only `./client` in browser/Vitest/app type resolution, and keep the node-only server type path and Vitest config independent from runtime server loading. Build the server adapter from server-side env/config, then create a browser client for the same local endpoint in `App.tsx`.
- Pass the client and a stable explicit target to `ReactEditorShell`; preserve the sample-document reset, material controls, document-change diagnostics and existing React-only dependency boundary.
- Extend host tests' mocked shell props to capture `agentRuntime`/target without importing the real runtime provider. Use stub transport responses to prove the app owns injection and editor-react remains only a consumer of core types; U4 remains the owner of real drawer/review behavior tests.
- Add cross-package boundary assertions in runtime-owned tests: the package exports are explicit, both playground manifests may depend on runtime, and editor/core/UI manifests continue to forbid it.
- Define the manual smoke once for both playgrounds: with a server-side key and explicit local-demo configuration, request a simple pump/pipe layout, inspect domain diff, apply once, undo once; repeat with a missing material and confirm it remains unresolved. Do not use this smoke in CI.

**Patterns to follow:**

- `apps/react-playground/vite.config.ts` for React Vite alias/dedupe conventions.
- `apps/react-playground/src/__tests__/app-host-wiring.test.tsx` for host-prop capture with `react-dom/client` and `act`.
- `apps/react-playground/src/__tests__/dependency-boundary.test.ts` for package/alias guard style.
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts` for the released-package prohibition.

**Test Scenarios:**

- Covers AE7. React playground passes a browser-safe runtime and explicit target to `ReactEditorShell`; no direct DeepSeek/provider config is a shell prop.
- Stubbed runtime response is available through the captured client injection without live provider network access; U4's existing React review tests prove response normalization and proposal-ready state.
- Missing server configuration leaves React playground usable and surfaces the existing not-configured state.
- React playground manifest/aliases permit the new workspace package while remaining Vue/Pinia-free; editor-react/core/editor manifests continue to reject runtime/provider dependencies.
- Cross-package test proves `./client` graph is browser-safe and that only playground host code imports runtime subpaths.
- Manual smoke covers both playgrounds with a real key, missing material unresolved result, stale/apply boundaries and one-undo behavior; its absence from automated test configuration is asserted by test setup and review.

**Verification:** `pnpm -C apps/react-playground test -- app-host-wiring dependency-boundary`, `pnpm -C apps/react-playground typecheck`, and package export-boundary tests pass.

---

## Verification Contract

### Automated Gates

- `pnpm -C packages/editor-agent-runtime test`
- `pnpm -C packages/editor-agent-runtime typecheck`
- `pnpm -C apps/playground test -- playground-agent-host playground-core-migration`
- `pnpm -C apps/playground typecheck`
- `pnpm -C apps/react-playground test -- app-host-wiring dependency-boundary`
- `pnpm -C apps/react-playground typecheck`
- `pnpm -C packages/editor test -- editor-agent-review editor-bundle-externalization`
- `pnpm -C packages/editor-react test -- editor-agent-review editor-react-bundle-externalization`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm format:check`
- `pnpm build`

### Acceptance Trace

- AE6 is covered by U5.2 adapter response sanitization, U5.3 prompt redaction/logger/guard tests, and both playground missing-config/no-leak host tests.
- AE7 is covered by U5.1 export/type contract tests, U5.3 production fail-closed tests, U5.4 adapter tests, U5.5 Vue injection tests and U5.6 React injection/cross-package boundary tests.
- Parent proposal-first requirements remain covered by U1-U4; U5's real-provider smoke only proves the runtime reaches their existing review boundary, not a new apply path.

### Quality Gates

- `@ek-aiot/2d-editor-agent-runtime` has no root export or root fallback fields and its client/protocol entries are browser-safe by static graph tests.
- All provider calls happen after authorization, request guard, protocol/context validation and prompt redaction; every rejection case asserts zero provider fetches.
- Runtime response, logger and diagnostics remain free of raw sensitive values, including nested/sentinel fixture fields.
- Default DeepSeek configuration sends JSON mode and disabled thinking; strict mode cannot be selected without beta-compatible configuration/schema.
- Both playgrounds can start with missing key and can run only through an injected runtime client; neither editor release package gains a runtime dependency.
- Automated test configuration never reads a real provider key or makes an Internet provider request.

### Manual Smoke

- Configure a local server-side DeepSeek key and explicit localhost-only demo authorization for one playground at a time; do not set a client-facing provider key.
- In edit mode, open Agent review with the host-provided target, request a simple material-backed pump/pipe layout, review the domain diff, apply it and undo it once.
- Request a material missing from the current catalog and confirm it is separated as unresolved rather than applied.
- Repeat with key removed to confirm the editor loads and drawer reaches not-configured without any provider attempt.

---

## Definition of Done

- A private `@ek-aiot/2d-editor-agent-runtime` workspace package builds declarations/ESM for explicit browser, protocol, Node, Vite and DeepSeek subpaths, with no root export.
- Runtime reuses core public protocol/client types instead of creating a parallel API, and the browser client has no server/provider/env/key dependency path.
- DeepSeek adapter uses native fetch, JSON mode by default, explicit disabled thinking, server-only configuration and sanitized candidate/error/timeline output.
- Strict tool calling is configuration-gated, beta-base-URL-gated and schema-profile-tested; it remains optional and never replaces local/core validation.
- Framework-neutral handler applies authorization, trusted-origin/host, method/content/body/rate/protocol/context checks and prompt redaction before provider invocation; production without authorization fails closed.
- Safe logger/diagnostics and every browser-visible runtime response exclude raw prompt, safe context, provider response, reasoning, headers/cookies and API key values.
- Node and Vite adapters delegate to the same handler; Vite integration is explicitly constrained to localhost development demo use.
- Playground `predev` scripts build the runtime dependency graph before `configureServer` loads its server export; browser and Vitest graphs resolve only the client subpath, and Vite build/preview never mount the endpoint.
- Vue and React playgrounds inject the browser-safe client and explicit demo target, remain usable when provider config is absent, and retain current non-Agent workflows.
- Released editor/core/UI manifests and source boundaries remain runtime/provider/AI/MCP-free; runtime dependency exists only in playground hosts.
- All Verification Contract automated gates pass, real-provider smoke is manual/opt-in only, and no abandoned debug endpoint, key handling, fixture or unsafe log path remains.

---

## Appendix

### Implementation-Time Unknowns

- The exact public option names for authorization, trusted origins and rate-limit key extraction can follow implementation ergonomics, but production fail-closed and explicit local demo bypass are invariant.
- The prompt redaction heuristics should be conservative and testable; production integrations may need stronger domain-specific host policy than the default identifier masker.
- The exact pnpm filter/script spelling for the playground `predev` step can follow workspace conventions, but it must build runtime dependencies before `configureServer` imports `./server/vite`; browser/test aliases remain client-only.
- The final JSON envelope wording may evolve after adapter fixture work, provided it remains a provider-internal format and core remains the Canvas Intent authority.

### Deferred Work

- npm publication, release automation, semver policy and registry installation smoke.
- Package README, `.env.example`, framework-neutral integration guide, broken legacy Agent documentation cleanup and public guardrail docs owned by U6.
- Vite preview/production deployment support and adapters for Express, Next, NestJS or serverless hosts.
- Multi-provider registry, provider selection UI, streaming responses, retries/backoff policy and durable distributed rate limiting.
- Provider debug views, raw response retention, prompt audit storage or any observability feature that would require a separate privacy/security design.
