# Agent Integration Guide

This guide is for host applications that embed the editor and want to choose the v1 Agent posture.
The Agent surface is optional and provider-neutral: editor packages never read provider credentials,
never import provider SDKs, and never apply model output directly to the document.

## Supported Postures

### No Agent

Omit `agentRuntime` or pass `agentRuntime={null}` / `:agent-runtime="null"`.

When the runtime is absent, the Agent entry is unavailable. If a runtime disappears while a review
is open, the shell resets the Agent review state instead of keeping a stale proposal.

### Host-Injected Agent

Use this when your application already owns an Agent endpoint or orchestration layer. The editor
shell receives only a provider-neutral `AgentRuntimeClient`:

```ts
import type { AgentRuntimeClient } from "@ek-aiot/2d-editor-core";

const agentRuntime: AgentRuntimeClient = {
  propose(request) {
    return fetch("/api/agent/propose", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }).then((response) => response.json());
  },
};
```

The browser client may import public editor packages and, for the package demo path,
`@ek-aiot/2d-editor-agent-runtime/client`. It must not import runtime server/provider entries,
provider SDKs, orchestration frameworks, MCP transports, or read provider credentials.

### Runtime Package Demo

Use this when you want the repository's package-shaped DeepSeek demo. Browser code imports only:

```ts
import { createAgentRuntimeClient } from "@ek-aiot/2d-editor-agent-runtime/client";

const agentRuntime = createAgentRuntimeClient({ endpoint: "/api/agent/propose" });
```

Server code owns the runtime handler, Vite plugin, provider adapter, authorization, prompt
redaction, safe diagnostics, and provider env. See [Agent Runtime Package](./agent-runtime-package.md)
for that server-side path.

## Shell Props

Vue `EditorShell` and `ReactEditorShell` use the same Agent boundary:

- `agentRuntime`: `AgentRuntimeClient | null`; omit or pass `null` to disable Agent.
- `agentTarget`: optional selected-node or world-rect target.
- `agentContextRedactionPolicy`: host policy for safe context business identifiers.
- `agentContextBudgetPolicy`: host budgets for node, material, external context, pipe, and character
  limits.
- `agentSafeSummaryBudgetPolicy`: host budgets for timeline/tool safe summaries.
- `agentDeviceInfoPolicy`: host validation policy for Agent-proposed device IDs and names.

The typed examples in [docs/examples/agent](./examples/agent/README.md) show the props for Vue-style
and React-style hosts.

## Browser-Safe Rules

Browser code may:

- import `@ek-aiot/2d-editor`, `@ek-aiot/2d-editor-react`, or `@ek-aiot/2d-editor-core`;
- import `@ek-aiot/2d-editor-agent-runtime/client` for the demo client;
- pass provider-neutral policies and targets to the shell;
- handle sanitized runtime errors and proposal review state.

Browser code must not:

- import `@ek-aiot/2d-editor-agent-runtime/server/node`;
- import `@ek-aiot/2d-editor-agent-runtime/server/vite`;
- import `@ek-aiot/2d-editor-agent-runtime/providers/deepseek`;
- import provider SDKs, MCP transports, LangChain, or LangGraph;
- read provider API keys or carry provider credentials through props, browser env, local storage, or
  runtime request payloads.

## Review Workflow

The v1 workflow is proposal-first:

1. The user prompt and core-built safe context are sent to the injected runtime client.
2. The runtime server applies authorization, protocol checks, prompt redaction, provider calls, and
   sanitized response normalization.
3. The UI receives sanitized timeline events, candidate Canvas Intents, unresolved items, and
   runtime errors.
4. Core compiles candidate intents into a reviewable proposal with domain diff, validation issues,
   unresolved items, and a target fingerprint.
5. The user confirms before apply.
6. Apply uses editor-owned actions and one checkpoint; provider output never mutates canvas state
   directly.

## Safety Boundaries

Safe context redaction and budgeting happen before the runtime call. They can mask or omit node
names, device IDs, device names, material names, and host-supplied business identifiers. Budget
metadata records truncated or skipped context so hosts can see when context was constrained.

Prompt redaction is a separate server-side runtime concern. Raw user prompts, raw provider responses,
reasoning content, provider credentials, live `bindingValues`, runtime dataset variable values, and
dataset test responses are not integration data for browser UI, timeline, diagnostics, or runtime
responses by default.

## Runtime Errors

Hosts should handle these current v1 codes:

- `agent_not_configured`: provider server env is missing or invalid for the selected runtime path.
- `agent_runtime_incompatible`: runtime protocol or Canvas Intent IR version mismatch; fail before
  provider calls.
- `agent_unauthorized`: host authorization rejected the request.
- `provider_timeout`: provider call timed out.
- `provider_request_failed`: provider request failed before a valid proposal was returned.
- `provider_invalid_response`: provider returned data that could not be normalized into the runtime
  response contract.

Additional runtime guard failures use sanitized summaries and should be shown as non-raw user-facing
errors.

## Related Docs

- [Agent Runtime Package](./agent-runtime-package.md)
- [Agent Release Guardrails](./agent-release-guardrails.md)
- [Agent Action Surface Architecture](./agent-action-surface-architecture.md)
- [Agent typed examples](./examples/agent/README.md)
