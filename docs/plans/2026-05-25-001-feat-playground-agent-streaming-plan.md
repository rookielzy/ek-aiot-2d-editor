---
title: "feat: Stream playground agent responses"
type: feat
status: completed
date: 2026-05-25
---

# feat: Stream playground agent responses

## Summary

把 playground 专用 AI Agent runtime 从“一次性等待完整 JSON 响应”升级为可感知的流式体验。服务端在保留现有最终 `PlaygroundAgentResponse`、审计日志、tool trace 和 proposal 语义的同时，向浏览器增量发送 `thinking`、文本 delta、工具进度和 final/error 事件；客户端在 playground 控制抽屉内展示 `thinking` 文案和逐步生成的 answer。

---

## Problem Frame

当前 `apps/playground` 的 Agent 交互通过 `postPlaygroundAgentRequest()` 等待 `/api/agent` 返回完整 JSON，UI 只能显示 `loading` 状态。模型工具调用、首 token 延迟和 proposal 生成期间都没有中间反馈，用户会误以为请求卡住；但这次需求只聚焦 playground 的真实 AI Runtime 和当前 playground Agent UI，不扩大到发布包的公共 `EditorAgentRuntime` 契约。

---

## Requirements

- R1. Agent 请求发起后立即进入用户可见的 `thinking` 状态，状态文案不能只停留在 `loading`。
- R2. 支持模型 answer 文本增量输出；最终仍生成完整 `PlaygroundAgentResponse`，供 audit id、issues、proposal 和 toolCalls 继续使用。
- R3. 流式实现只作用于 `apps/playground` 的真实 AI Runtime 和 playground 控制抽屉 Agent UI，不修改 `packages/editor` / `packages/editor-react` 的公共 `agentRuntime` API。
- R4. 保留现有非流式 `/api/agent` 行为，避免破坏 `EditorShell` 注入 runtime、approval response、现有测试和无 provider 配置路径。
- R5. 工具调用、proposal 捕获、max step 保护、audit log、redaction 和缺失 provider 配置语义必须与现有非流式路径一致。
- R6. 流式 endpoint 和客户端 parser 必须处理 partial chunk、无效事件、HTTP 错误、网络中断和模型异常。
- R7. 自动化测试不得依赖真实模型、真实 provider key 或外部网络。
- R8. 不把 `bindingValues` 当前值、runtime dataset variable values、provider key、Authorization/Cookie/password 等 secret-like 值通过 stream event、final response 或 audit log 泄露给浏览器。

---

## Scope Boundaries

- 不修改 `EditorAgentRuntime` / `EditorAgentResponse` 公共类型，不把 streaming callback、async iterable 或 UI message 协议加入发布包 API。
- 不要求 `packages/editor/src/app/components/agent/AgentPanel.vue` 本轮支持流式 answer；该面板继续走现有 Promise runtime。
- 不改外部 MCP server 的 transport 或协议。
- 不实现长期对话消息列表、历史记忆、后台任务、取消按钮或多请求并发队列。
- 不改变 proposal live apply 边界；用户确认前仍只产生 candidate proposal，不写 live editor state。
- 不把 AI SDK、provider SDK 或模型配置移入 `packages/editor-core`、`packages/editor`、`packages/editor-react` 或 `packages/editor-agent`。

### Deferred to Follow-Up Work

- 公共 Vue/React Agent 面板流式 API：需要单独设计兼容的 `agentRuntime` 扩展和发布包类型迁移。
- Agent 多轮对话 UI、取消按钮、消息历史和 richer tool timeline：等基础 stream 稳定后再做。
- MCP 或生产后端 streaming transport：本计划只覆盖 Vite playground dev runtime。

---

## Context & Research

### Relevant Code and Patterns

- `apps/playground/src/agent/server/editorAgent.ts` 目前用 AI SDK `generateText`、`stepCountIs` 和注入式 `generate` 适配器完成 audit/propose/approval orchestration。
- `apps/playground/src/agent/server/agentEndpoint.ts` 负责 `/api/agent` JSON endpoint、body size limit、HTTP status mapping 和 response redaction。
- `apps/playground/src/agent/server/devServerPlugin.ts` 通过 Vite middleware 注册 `/api/agent`，provider env 由 `createPlaygroundAgentRunOptions()` 从 Node/Vite server env 读取。
- `apps/playground/src/agent/client/agentClient.ts` 目前只提供非流式 POST JSON helper。
- `apps/playground/src/agent/client/usePlaygroundAgentSession.ts` 目前状态为 `idle | loading | success | error`，成功后一次性写入 response/proposal/audit id。
- `apps/playground/src/App.vue` 的 playground 控制抽屉展示 `status`、answer、audit id、tools、issues、proposal；这是本轮 UI 改造目标。
- `packages/editor/src/app/composables/useEditorAgentSession.ts` 和 `packages/editor/src/types/agent.ts` 是公共 Vue shell runtime 契约，本轮只作为“不修改”的边界参照。
- `apps/playground/src/agent/__tests__/editor-agent-orchestration.test.ts` 已通过注入式 fake model 验证 tool orchestration、proposal 捕获、max step 保护和 prompt redaction。
- `apps/playground/src/agent/__tests__/agent-endpoint.test.ts` 已覆盖 endpoint routing、invalid JSON、provider missing 和 response redaction。
- `apps/playground/src/agent/__tests__/playground-agent-session.test.ts` 已覆盖 session 成功状态和 App.vue safe payload。
- `apps/playground/src/agent/__tests__/agent-boundary.test.ts` 已约束 AI SDK 依赖只留在 playground，并禁止 browser-safe 文件导入 server/AI runtime。
- `docs/agent-integration.md` 明确 `apps/playground` 是本地开发用 runtime adapter，发布包不托管 provider key 或模型调用。

### Institutional Learnings

- `docs/solutions/` 当前不存在；本计划没有可引用的历史 learnings。

### External References

- Context7 skill 因本地 `CONTEXT7_API_KEY` 未配置无法拉取文档；本计划改用 AI SDK 官方文档作为外部依据。
- AI SDK `streamText` reference: documents `textStream`、`fullStream`、`stopWhen` and stream response helpers. See `https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text`.
- AI SDK tool calling docs: documents typed tools, tool execution, tool lifecycle and multi-step calls. See `https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling`.
- AI SDK testing docs: documents mock model and stream simulation patterns for tests without real providers. See `https://ai-sdk.dev/docs/ai-sdk-core/testing`.

---

## Key Technical Decisions

- **Use a playground-private stream endpoint instead of changing `/api/agent` JSON.** Keep `/api/agent` stable for current `EditorShell` injection and approval responses; add a private streaming path for the playground control drawer.
- **Use fetch + NDJSON events, not `EventSource`.** Agent requests are POST bodies with editor context, so fetch streaming is the right browser primitive; NDJSON keeps parsing simple and testable in Vitest.
- **Stream server-owned events plus a final typed response.** Text deltas improve perceived latency, while the final event preserves existing `PlaygroundAgentResponse` as the source of truth for issues/proposal/audit id.
- **Build streaming on AI SDK `streamText(...).fullStream`.** `fullStream` can surface text deltas, tool activity and errors while still allowing the runtime to aggregate final text/tool results into the existing response shape.
- **Introduce playground-only statuses.** `PlaygroundAgentRunStatus` can grow to `thinking` and `streaming` because it is not exported from the editor packages; public `EditorAgentRunStatus` remains unchanged.
- **Redact event payloads at the endpoint boundary.** The same redaction policy used for final JSON responses applies before emitting any final/error/tool event; intermediate tool events should carry metadata only, not tool output payloads.
- **Leave approval responses non-streaming.** Approval/denial is fast, has no model loop, and already feeds the existing audit path; streaming adds little value there.

---

## Open Questions

### Resolved During Planning

- Should this change include public Vue/React `agentRuntime` streaming? No. The confirmed scope is playground-only.
- Should the existing `/api/agent` endpoint be replaced? No. Keeping it avoids regressions in injected `EditorShell` runtime and approval paths.
- Should we use AI SDK's UI message stream response helper directly? No for this iteration. The app needs the existing final `PlaygroundAgentResponse` shape, not a new UI message protocol.

### Deferred to Implementation

- Exact stream event field names may be adjusted during implementation, but they should remain discriminated JSON records with stable `type` values.
- Exact AI SDK `fullStream` part names should be verified against the installed `ai@6.0.184` TypeScript types while coding.
- If Node/Vite response flushing has environment-specific behavior, implementation should keep tests at the handler/parser level and do a manual playground smoke.

---

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
sequenceDiagram
  participant UI as App.vue Agent controls
  participant Session as usePlaygroundAgentSession
  participant Client as streamPlaygroundAgentRequest
  participant Endpoint as /api/agent/stream
  participant Runtime as runEditorAgentStream
  participant SDK as AI SDK streamText
  participant Tools as editor agent tools

  UI->>Session: run audit/propose
  Session->>Session: status = thinking
  Session->>Client: POST safe request
  Client->>Endpoint: fetch streaming request
  Endpoint->>Runtime: validate request + resolve model
  Runtime-->>Endpoint: event status(thinking)
  Runtime->>SDK: streamText with tools + stopWhen
  SDK-->>Runtime: text deltas / tool parts
  Runtime->>Tools: execute read/proposal tools
  Runtime-->>Endpoint: text_delta / tool_call / tool_result
  Endpoint-->>Client: NDJSON events
  Client-->>Session: append answer, update status/tool traces
  Runtime-->>Endpoint: final PlaygroundAgentResponse
  Endpoint-->>Client: final event
  Client-->>Session: response/proposal/audit id committed
```

State model:

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> thinking: submit request
  thinking --> streaming: first text_delta
  thinking --> success: final without text deltas
  streaming --> success: final ok
  thinking --> error: stream error/final error
  streaming --> error: stream error/final error
  success --> thinking: next request
  error --> thinking: retry
```

---

## Implementation Units

### U1. Server-side streaming runtime

**Goal:** Add a streaming variant of the playground Agent orchestration that uses AI SDK stream output while preserving current final response semantics.

**Requirements:** R2, R5, R7, R8

**Dependencies:** None

**Files:**
- Modify: `apps/playground/src/agent/server/editorAgent.ts`
- Modify: `apps/playground/src/agent/types.ts`
- Test: `apps/playground/src/agent/__tests__/editor-agent-orchestration.test.ts`
- Test: `apps/playground/src/agent/__tests__/agent-streaming-runtime.test.ts`

**Approach:**
- Introduce playground-only stream event types such as `status`, `text_delta`, `tool_call`, `tool_result`, `final` and `error`.
- Add a `runEditorAgentStream` path beside `runEditorAgent`, not as a replacement. Approval response can continue delegating to the non-stream path or immediately emit a final event.
- Mirror existing validation, model resolution, active tool selection, proposal collection, max step handling and audit append logic.
- Use AI SDK `streamText` with the same model/tools/system/prompt/max step settings as `generateText`.
- Consume `fullStream` so text is emitted incrementally while tool call/result metadata is collected for the final response.
- Emit only metadata for intermediate tool events; keep raw tool result outputs out of the event stream.

**Execution note:** Start with characterization tests that compare the final response from the stream path to equivalent non-stream orchestration cases.

**Patterns to follow:**
- `runEditorAgent()` in `apps/playground/src/agent/server/editorAgent.ts`
- `createAiSdkEditorTools()` trace/proposal collection in `apps/playground/src/agent/server/editorAgentTools.ts`
- Existing fake model injection style in `apps/playground/src/agent/__tests__/editor-agent-orchestration.test.ts`

**Test scenarios:**
- Happy path: audit request with streamed text parts emits `status(thinking)`, multiple `text_delta` events, then a final ok response whose `answer` is the concatenated text and whose audit id is present.
- Happy path: propose request captures a proposal during a tool step and emits final response with the pending proposal unchanged from the existing non-stream contract.
- Integration: tool call/result events include tool names and status, while the final response still includes normalized `toolCalls`.
- Edge case: model produces no text deltas but finishes ok; client receives a final ok response and session can still show success.
- Error path: model throws during streaming; runtime appends an error audit record and emits a typed `model_error` final/error event without leaking the thrown message if the existing JSON path would hide it.
- Error path: configured max step limit is exceeded without proposal; stream final response matches the existing `tool_error` behavior.
- Security: prompt, stream events and final response do not contain `demo-token`, provider key strings, live `bindingValues`, or raw Authorization values.

**Verification:**
- Stream runtime tests prove parity for final response fields and coverage for incremental text events, tool events, errors and redaction.

---

### U2. Streaming HTTP endpoint and client parser

**Goal:** Expose a playground-private streaming HTTP path and parse it in the browser-safe client without disturbing the existing JSON endpoint.

**Requirements:** R2, R4, R6, R8

**Dependencies:** U1

**Files:**
- Modify: `apps/playground/src/agent/server/agentEndpoint.ts`
- Modify: `apps/playground/src/agent/server/devServerPlugin.ts`
- Modify: `apps/playground/src/agent/client/agentClient.ts`
- Test: `apps/playground/src/agent/__tests__/agent-endpoint.test.ts`
- Test: `apps/playground/src/agent/__tests__/agent-client-stream.test.ts`

**Approach:**
- Add a distinct stream handler, for example under `/api/agent/stream`, with the same method, body size and JSON parse validation as `/api/agent`.
- Return a streaming content type such as `application/x-ndjson; charset=utf-8`.
- Serialize each event as one JSON object per line. The endpoint should redact every emitted event that can contain final response data.
- Keep `postPlaygroundAgentRequest()` unchanged for non-stream callers and add a new `streamPlaygroundAgentRequest()` helper that accepts an event callback.
- Implement the client parser with `ReadableStream` + `TextDecoder`, buffering partial lines so split JSON chunks parse correctly.
- Map malformed event records, invalid JSON lines, non-ok HTTP responses and missing final events into typed playground agent errors.

**Patterns to follow:**
- Existing endpoint validation and status mapping in `handlePlaygroundAgentEndpoint()`
- Existing redaction helper `redactAgentResponse()` behavior in `apps/playground/src/agent/server/agentEndpoint.ts`
- Existing injected `fetcher` test seam in `postPlaygroundAgentRequest()`

**Test scenarios:**
- Happy path: endpoint streams multiple valid events and ends with `final`; client callback receives events in order and returns the final response.
- Edge case: a JSON event is split across multiple `Uint8Array` chunks; parser buffers and emits exactly one event.
- Error path: endpoint receives GET/invalid JSON/oversized body; stream path returns a typed error event or compatible error response without invoking the runtime.
- Error path: client receives malformed NDJSON; helper returns a `model_error` response and does not leave session stuck in thinking.
- Error path: stream ends without a final event; helper returns a typed failure.
- Security: endpoint final event redacts candidate document secret-like values using the same expectations as the existing JSON endpoint test.
- Regression: `/api/agent` JSON tests continue to pass unchanged.

**Verification:**
- Browser-safe client files still do not import AI SDK packages or server modules, and endpoint tests cover both JSON and stream routes.

---

### U3. Playground session state and UI feedback

**Goal:** Update the playground control drawer Agent experience so users see `thinking` while waiting and answer text as it streams.

**Requirements:** R1, R2, R3, R4, R6

**Dependencies:** U2

**Files:**
- Modify: `apps/playground/src/agent/client/usePlaygroundAgentSession.ts`
- Modify: `apps/playground/src/App.vue`
- Test: `apps/playground/src/agent/__tests__/playground-agent-session.test.ts`

**Approach:**
- Extend playground-only run status to include `thinking` and `streaming`; keep public editor status types unchanged.
- Add derived state for the current streamed answer text and optional streamed tool names/traces.
- On run start, clear previous error, reset current streamed answer, set status to `thinking`, and disable duplicate controls as the current `loading` logic does.
- On `text_delta`, append to streamed answer and transition to `streaming`.
- On `tool_call` or `tool_result`, update lightweight tool progress if useful, but do not require tool output payloads in UI.
- On `final`, commit `response`, `latestProposal`, `latestAuditRecordId`, `issues` and final status exactly as the current non-stream session does.
- On error or parser failure, set status `error`, expose `errorMessage`, and preserve the latest previous audit/proposal only when the existing behavior would preserve it.
- Render `thinking` copy in the status chip and show streamed answer before final response exists; after final, display the final answer value.

**Patterns to follow:**
- Current session commit behavior in `usePlaygroundAgentSession()`
- Current control drawer Agent section in `apps/playground/src/App.vue`
- Current app-level test mounting pattern in `playground-agent-session.test.ts`

**Test scenarios:**
- Happy path: session starts in `thinking`, receives two text deltas, exposes concatenated answer while request is still active, then ends in `success` with final response committed.
- Happy path: final propose response updates `latestProposal` and audit id as before.
- Edge case: final response arrives without text deltas; status moves from `thinking` to `success` and answer falls back to final response answer.
- Error path: malformed stream event sets status `error` and shows a stable error message.
- Error path: a slower previous request resolves after a newer request started; stale events do not overwrite the active session state.
- UI: App.vue displays `status: thinking` before the first text delta and displays streamed answer in the answer card before final response.
- Regression: multi-instance mode still disables playground Agent controls and does not issue stream requests.

**Verification:**
- Playground Agent controls demonstrate visible `thinking` and incremental answer text in local dev, while non-stream `EditorShell` Agent panel behavior is unchanged.

---

### U4. Documentation and boundary hardening

**Goal:** Document the playground-only streaming boundary and keep dependency/API guardrails from drifting.

**Requirements:** R3, R4, R7, R8

**Dependencies:** U1, U2, U3

**Files:**
- Modify: `docs/agent-integration.md`
- Modify: `apps/playground/README.md`
- Modify: `apps/playground/src/agent/__tests__/agent-boundary.test.ts`
- Test: `packages/editor/src/__tests__/agent-docs-boundary.test.ts`

**Approach:**
- Update docs to say playground may use a private streaming endpoint for local UX, while package-level host-injected `agentRuntime` remains Promise-based in this iteration.
- Keep docs focused on integration boundaries, not AI SDK implementation detail.
- Strengthen boundary tests if the new stream client path adds files under `src/agent/client`; browser-safe files still must not import `ai`, `@ai-sdk/*`, provider packages or `src/agent/server`.
- Ensure docs continue to state that provider keys and live runtime values stay out of browser props, prompts, logs and stream events.

**Patterns to follow:**
- Existing integration boundary wording in `docs/agent-integration.md`
- Existing dependency/import guard test in `apps/playground/src/agent/__tests__/agent-boundary.test.ts`
- Existing raw-doc assertion style in `packages/editor/src/__tests__/agent-docs-boundary.test.ts`

**Test scenarios:**
- Documentation: raw docs mention playground-private streaming without implying public Vue/React `agentRuntime` has streaming support.
- Boundary: all browser-safe playground agent files, including the stream client, pass the no-AI-runtime/no-server-import scan.
- Security: docs and tests still assert provider keys and runtime values are excluded from Agent request/prompt/log/stream surfaces.

**Verification:**
- Documentation and boundary tests keep the new streaming implementation scoped to playground runtime.

---

## System-Wide Impact

- **Interaction graph:** Adds a private path from `App.vue` playground controls to a stream client and Vite stream middleware; current `EditorShell` injected runtime continues using the JSON helper.
- **Error propagation:** Stream runtime should end every failed request with a typed error/final event so the session can leave `thinking`; parser-level failures map to the existing error response shape.
- **State lifecycle risks:** Partial streamed text is provisional until `final` arrives. The final response remains authoritative for audit id, issues, proposal and tool calls.
- **API surface parity:** Public editor package Agent types remain unchanged; only playground-local `PlaygroundAgentRunStatus` and stream event types grow.
- **Integration coverage:** Handler/parser/session tests are more important than model-provider tests because real provider streaming is not used in automation.
- **Unchanged invariants:** No live apply before user approval, no browser provider key, no model/provider dependency in publishable packages, and no runtime value leakage.

---

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| AI SDK stream part names differ from remembered docs | Verify against installed `ai@6.0.184` TypeScript types during implementation; keep the plan directional rather than copying exact part names. |
| Stream parser leaves UI stuck on malformed or interrupted streams | Require missing-final, malformed-line and network-failure tests that end in `error`. |
| Tool outputs accidentally leak sensitive data in intermediate events | Emit only tool metadata during streaming and run event payloads through endpoint redaction before writing. |
| Final response diverges between stream and non-stream paths | Characterization tests should compare final fields for audit/propose/error scenarios. |
| New endpoint accidentally changes public package contracts | Keep types and code under `apps/playground`; boundary tests scan browser-safe imports and package dependencies. |

---

## Documentation / Operational Notes

- `apps/playground/README.md` should mention that streaming requires the same server-side `OPENAI_API_KEY` and `PLAYGROUND_AGENT_MODEL` configuration as the existing Agent runtime.
- Local smoke should cover both configured provider streaming and missing-provider `agent_not_configured` behavior.
- If a provider/gateway buffers token streaming in development, UI should still show `thinking` immediately and settle on final response.

---

## Sources & References

- Related plan: `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`
- Related plan: `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`
- Related docs: `docs/agent-integration.md`
- Related code: `apps/playground/src/agent/server/editorAgent.ts`
- Related code: `apps/playground/src/agent/server/agentEndpoint.ts`
- Related code: `apps/playground/src/agent/client/usePlaygroundAgentSession.ts`
- Related code: `apps/playground/src/App.vue`
- External docs: `https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text`
- External docs: `https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling`
- External docs: `https://ai-sdk.dev/docs/ai-sdk-core/testing`
