---
title: "feat: Support DeepSeek thinking mode in playground agent runtime"
type: feat
status: completed
date: 2026-05-26
---

# feat: Support DeepSeek thinking mode in playground agent runtime

## Summary

给当前 AI Agent 增加 DeepSeek thinking 模式支持，但只落在 host/playground runtime 层：新增 DeepSeek provider profile、reasoning stream event、模型能力护栏和文档说明。发布包继续保持模型无关，不把 DeepSeek SDK、provider key、thinking 协议或工具调用策略下沉到 `packages/editor` / `packages/editor-react` / `packages/editor-agent`。

## Problem Frame

当前 Agent runtime 已经能通过 AI SDK `generateText` / `streamText` 使用 OpenAI-compatible provider，并通过 `/api/agent/stream` 向 playground UI 输出 `thinking`、文本 delta、tool progress 和最终 response。用户希望启用 DeepSeek thinking 以提升模型输出质量，但 DeepSeek thinking 不只是替换模型名：它涉及 reasoning 内容流式输出、多轮消息中 `reasoning_content` 的保留/移除规则，以及 thinking 模型与 tool calling 的兼容边界。

本计划把 DeepSeek thinking 作为 playground/host runtime 的 provider 能力接入，避免破坏既有 Agent 安全边界和公共包职责。

## Requirements

- R1. 支持通过 server-side env 选择 OpenAI 或 DeepSeek provider，默认行为保持兼容现有 OpenAI 配置。
- R2. DeepSeek provider 配置不得泄露 API key、Authorization、Cookie、runtime dataset values 或 `bindingValues` 当前值。
- R3. playground stream 协议支持 reasoning 增量事件，reasoning 内容不能混入最终 `answer`。
- R4. UI 能显示或折叠 reasoning 内容，让用户区分“思考过程”和最终回答。
- R5. 对不支持 tool calling 的 DeepSeek thinking 模型提供明确护栏，不能让当前工具循环静默进入不可用状态。
- R6. 现有 `/api/agent` JSON endpoint、`/api/agent/stream` final response、proposal、audit log、redaction 和 max step 行为保持兼容。
- R7. 自动化测试不依赖真实 DeepSeek/OpenAI key、真实 provider 网络或外部模型调用。
- R8. 文档说明推荐配置、限制、风险和故障排查路径。

## Scope Boundaries

- 不修改 `@ek-aiot/2d-editor` / `@ek-aiot/2d-editor-react` 的公共 `agentRuntime` API，除非只是同步类型中已有 stream event 的内部镜像。
- 不把 AI SDK、DeepSeek SDK、provider SDK 或模型配置移入 `packages/editor-core`、`packages/editor`、`packages/editor-react` 或 `packages/editor-agent`。
- 不改 external MCP server 的模型调用能力；MCP server 仍然不持有 model loop。
- 不实现长期多轮对话记忆；本轮只处理单次 request 的 streaming reasoning 展示和安全 redaction。
- 不承诺所有 DeepSeek 模型都能同时 thinking + tool call；不支持的组合必须明确失败或降级。
- 不直接展示 raw tool result output；stream 中仍只允许 metadata。

## Context and Existing Patterns

- `apps/playground/src/agent/server/modelProvider.ts` 当前使用 `createOpenAI({ apiKey, baseURL })`，读取 `OPENAI_API_KEY`、`PLAYGROUND_AGENT_MODEL` 和 `OPENAI_BASE_URL`。
- `apps/playground/src/agent/server/editorAgent.ts` 当前把 AI SDK `streamText(...).fullStream` 转为 playground-private stream event，并保留最终 `PlaygroundAgentResponse`。
- `apps/playground/src/agent/types.ts` 和 `apps/playground/src/agent/client/agentClient.ts` 定义并校验 NDJSON event 协议。
- `apps/playground/src/agent/client/usePlaygroundAgentSession.ts` 只聚合 `text_delta` 为 answer，适合新增独立 reasoning buffer。
- `apps/playground/src/App.vue` 已展示 stream 状态、answer、tool names、issues、proposal 和 audit id。
- `docs/agent-integration.md` 明确 provider key 与模型调用只在 playground/host runtime 层，发布包不会自动联网。
- `docs/plans/2026-05-25-001-feat-playground-agent-streaming-plan.md` 是本计划的直接前置上下文：当前 stream 设计是 playground-private endpoint + final typed response。

## External Research Notes

- DeepSeek reasoning model 文档说明 `deepseek-reasoner` 会输出 `reasoning_content`，最终回答仍在 `content`。
- DeepSeek 文档说明多轮请求中不应把上一轮 `reasoning_content` 回传给 API。
- DeepSeek 官方文档显示 `deepseek-reasoner` 存在 function calling 不支持的限制；因此当前 AI SDK tool loop 不能默认假设所有 DeepSeek thinking 模型可用。
- DeepSeek API 兼容 OpenAI Chat Completions 风格，当前 `createOpenAI({ baseURL })` provider 形态可作为最小接入路径，但 reasoning stream part 的具体暴露形状需要以已安装 AI SDK 类型和实际 provider response 适配结果为准。

## Key Technical Decisions

- **Provider profile 先行。** 用 `PLAYGROUND_AGENT_PROVIDER=openai|deepseek` 选择 provider，而不是用 `OPENAI_BASE_URL` 的隐式约定代表 DeepSeek。这样配置错误和测试断言更清晰。
- **DeepSeek 使用 OpenAI-compatible adapter 起步。** 继续使用 `@ai-sdk/openai` 的 `createOpenAI({ baseURL })`，避免新增 provider SDK 依赖；如果 AI SDK 后续对 DeepSeek reasoning parts 支持不足，再在实施阶段评估薄 adapter。
- **新增 `reasoning_delta`，不复用 `text_delta`。** reasoning 是辅助过程，不应进入 `answer`、proposal rationale 或最终 `PlaygroundAgentResponse.answer`。
- **模型能力用 profile 表达。** 每个 provider/model 解析结果带 capability metadata，例如 `supportsReasoningStream`、`supportsTools`、`reasoningMode`。runtime 根据 capability 决定允许、降级或返回配置错误。
- **不支持工具的 thinking 模型要显式挡住。** 当前 audit/propose 都可能依赖 tools；如果模型不支持 tools，返回 `agent_not_configured` 或新的配置类错误，比运行到 provider 400 更可控。
- **reasoning 展示默认折叠。** playground 可以保留 reasoning 文本用于调试体验，但默认不把它当主回答，避免 UI 噪音和潜在敏感内容扩大展示面。

## High-Level Design

> This is directional guidance, not implementation specification.

```mermaid
flowchart LR
  Env["server env"] --> Provider["resolvePlaygroundAgentModel"]
  Provider --> Cap["model + capability profile"]
  Cap --> Runtime["runEditorAgent / runEditorAgentStream"]
  Runtime --> SDK["AI SDK generateText / streamText"]
  SDK --> Parts["text / reasoning / tool parts"]
  Parts --> Events["NDJSON stream events"]
  Events --> Client["agentClient parser"]
  Client --> Session["usePlaygroundAgentSession"]
  Session --> UI["App.vue agent controls"]
```

Proposed capability shape:

```ts
type PlaygroundAgentProviderId = "openai" | "deepseek";

interface PlaygroundAgentModelCapabilities {
  provider: PlaygroundAgentProviderId;
  modelId: string;
  supportsTools: boolean;
  supportsReasoningStream: boolean;
  reasoningMode: "none" | "deepseek";
}
```

Proposed stream event addition:

```ts
{ type: "reasoning_delta"; text: string }
```

## Implementation Units

### U1. Provider profile and configuration guardrails

**Goal:** Add explicit OpenAI/DeepSeek provider selection and return model capability metadata to the runtime.

**Requirements:** R1, R2, R5, R7

**Files:**
- Modify: `apps/playground/src/agent/server/modelProvider.ts`
- Modify: `apps/playground/src/agent/server/runOptions.ts`
- Modify: `apps/playground/src/agent/server/editorAgent.ts`
- Test: `apps/playground/src/agent/__tests__/agent-endpoint.test.ts`
- Test: `apps/playground/src/agent/__tests__/editor-agent-orchestration.test.ts`

**Approach:**
- Add `PLAYGROUND_AGENT_PROVIDER` with default `openai`.
- Keep current OpenAI env names working unchanged: `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `PLAYGROUND_AGENT_MODEL`.
- Add DeepSeek env names: `DEEPSEEK_API_KEY`, optional `DEEPSEEK_BASE_URL`, and `PLAYGROUND_AGENT_MODEL`.
- For `deepseek`, create an OpenAI-compatible provider with base URL defaulting to DeepSeek API endpoint.
- Return capabilities alongside `model` and `modelId`.
- Add capability guard in runtime before model execution: if active tools are required but `supportsTools` is false, return a typed configuration error and append an audit error record.

**Test scenarios:**
- Existing OpenAI env config still resolves as configured and keeps provider metadata as OpenAI.
- DeepSeek env config resolves as configured without exposing `DEEPSEEK_API_KEY` in serialized errors.
- Missing DeepSeek key/model returns `agent_not_configured` with a safe message.
- `PLAYGROUND_AGENT_PROVIDER` unknown returns `agent_not_configured` or `invalid_request` style configuration error without leaking env values.
- A no-tools-supported model used for `audit` or `propose` fails before provider execution with a clear message.
- Existing injected `model` test path remains supported; tests can inject default capabilities or use safe defaults.

### U2. Reasoning stream event plumbing

**Goal:** Carry DeepSeek reasoning deltas through server endpoint and browser parser without mixing them into final answer text.

**Requirements:** R3, R6, R7

**Files:**
- Modify: `apps/playground/src/agent/types.ts`
- Modify: `apps/playground/src/agent/server/editorAgent.ts`
- Modify: `apps/playground/src/agent/server/agentEndpoint.ts`
- Modify: `apps/playground/src/agent/client/agentClient.ts`
- Test: `apps/playground/src/agent/__tests__/agent-streaming-runtime.test.ts`
- Test: `apps/playground/src/agent/__tests__/agent-client-stream.test.ts`
- Test: `apps/playground/src/agent/__tests__/agent-endpoint.test.ts`

**Approach:**
- Add `reasoning_delta` to `PlaygroundAgentStreamEvent`.
- Extend endpoint redaction so reasoning text is redacted with the same sensitive-text rules as `text_delta`.
- Extend client parser validation to accept `reasoning_delta`.
- Extend `streamGenerateText()` to detect AI SDK fullStream reasoning parts. Implementation should first inspect installed AI SDK part names/types; support the observed shape with a small helper like `readReasoningText(part)`.
- Do not push reasoning parts into `textParts`; final `generated.text` and `answer` stay content-only.

**Test scenarios:**
- Runtime emits `reasoning_delta` when fake stream yields a reasoning part.
- Final response `answer` excludes reasoning text.
- Endpoint redacts token-like content inside `reasoning_delta`.
- Client parser accepts `reasoning_delta` events in order.
- Malformed `reasoning_delta` event is rejected like other malformed events.
- Existing `text_delta`, `tool_call`, `tool_result`, `final`, and `error` tests continue to pass.

### U3. Client session and playground UI reasoning display

**Goal:** Show thinking content in playground without polluting current answer or proposal flow.

**Requirements:** R4, R6, R8

**Files:**
- Modify: `apps/playground/src/agent/client/usePlaygroundAgentSession.ts`
- Modify: `apps/playground/src/App.vue`
- Test: `apps/playground/src/agent/__tests__/playground-agent-session.test.ts`

**Approach:**
- Add a `currentReasoning` computed/ref to `usePlaygroundAgentSession`.
- Append only `reasoning_delta` to reasoning buffer and only `text_delta` to answer buffer.
- Reset reasoning buffer between runs and ignore stale reasoning events using the existing `activeRunId` guard.
- In `App.vue`, render reasoning in a compact collapsible area under status/answer. Keep it visually secondary.
- If no reasoning was emitted, the UI should remain unchanged.

**Test scenarios:**
- Session accumulates reasoning deltas separately from answer text.
- Stale reasoning events from an older run do not overwrite the latest run.
- App.vue displays streamed reasoning text before final response when reasoning events arrive.
- App.vue still displays normal streamed answer text when no reasoning events arrive.
- Reset clears reasoning text.

### U4. Docs and examples

**Goal:** Document how to enable DeepSeek thinking mode and what limitations apply.

**Requirements:** R1, R5, R8

**Files:**
- Modify: `docs/agent-integration.md`
- Modify: `apps/playground/README.md`
- Modify: `docs/examples/agent/README.md` if examples mention provider setup
- Test: `pnpm typecheck:docs`

**Approach:**
- Add a “DeepSeek provider profile” subsection to playground runtime docs.
- Show env examples for OpenAI and DeepSeek separately.
- Explain that provider keys stay in dev server env only.
- Explain reasoning display semantics: reasoning stream is debug/assistive content; final answer remains content-only.
- Document the tool-calling caveat and the recommended model/profile choice.
- Add troubleshooting notes for missing provider config, unsupported thinking+tools combination, and no reasoning stream emitted.

**Test scenarios:**
- Documentation examples typecheck where applicable.
- Docs do not imply the published editor package calls models directly.
- Docs do not instruct users to put provider keys in browser env or editor props.

## Sequencing

1. Implement U1 first so provider choice and capability guardrails exist before reasoning UI is exposed.
2. Implement U2 next to carry reasoning safely through the streaming protocol.
3. Implement U3 after event plumbing is stable.
4. Finish with U4 docs and run the focused test set plus repository-level checks.

## Verification

Minimum verification before merging:

```bash
pnpm -C apps/playground test
pnpm typecheck
pnpm lint
pnpm format:check
pnpm typecheck:docs
```

For a manual smoke test with real provider credentials:

```bash
PLAYGROUND_AGENT_PROVIDER=deepseek \
DEEPSEEK_API_KEY=... \
PLAYGROUND_AGENT_MODEL=<chosen-deepseek-model> \
pnpm dev
```

Then open playground, run an audit request, and verify:
- status enters `thinking`
- reasoning appears separately when provider emits it
- final answer is clean content
- tool progress still appears
- proposal flow still requires user approval

## Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| AI SDK fullStream does not expose DeepSeek reasoning parts through the OpenAI-compatible adapter | Keep reasoning extraction isolated in `readReasoningText(part)`; if unavailable, provider still works as normal text/tool runtime and docs note that reasoning display depends on adapter support. |
| DeepSeek chosen model does not support tool calling | Capability guard fails early with a clear configuration error; docs list recommended supported profile. |
| Reasoning text leaks sensitive content | Apply the same `redactSensitiveText` path as `text_delta`; do not persist reasoning in audit records unless explicitly added later with redaction review. |
| Public package API drifts toward provider-specific behavior | Keep all DeepSeek-specific code in `apps/playground`; public packages remain model-free. |
| UI becomes noisy | Reasoning display is secondary and collapsible; answer remains the main output. |

## Open Questions for Implementation

- Which exact DeepSeek model should be recommended for “thinking + tools” in this project after checking the current DeepSeek docs and a real smoke test?
- What exact AI SDK fullStream part shape carries reasoning for DeepSeek through `@ai-sdk/openai`? Implementation should verify against installed types and a mocked adapter before wiring broadly.
- Should unsupported thinking+tool combinations return `agent_not_configured` or introduce a more specific `unsupported_model_capability` error code? The plan allows either, but a specific code may improve UX.
