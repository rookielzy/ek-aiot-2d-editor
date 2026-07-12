# Agent Runtime Package

`@ek-aiot/2d-editor-agent-runtime` is the package-shaped v1 demo runtime. It stays outside the
published editor/core/UI packages and is currently `private: true`; the subpath API is shaped for a
future publish decision, but U6 does not publish it.

## Export Map

There is no supported root import. Use explicit subpaths:

- `@ek-aiot/2d-editor-agent-runtime/client`
- `@ek-aiot/2d-editor-agent-runtime/protocol`
- `@ek-aiot/2d-editor-agent-runtime/server/node`
- `@ek-aiot/2d-editor-agent-runtime/server/vite`
- `@ek-aiot/2d-editor-agent-runtime/providers/deepseek`

`/protocol` is browser-safe and re-exports core-owned protocol constants and types. It is not a
parallel protocol authority.

## Browser Client

Browser code imports only the client entry:

```ts
import { createAgentRuntimeClient } from "@ek-aiot/2d-editor-agent-runtime/client";

const agentRuntime = createAgentRuntimeClient({ endpoint: "/api/agent/propose" });
```

The client posts the core runtime envelope with same-origin credentials and returns sanitized runtime
responses. It does not read env, attach authorization headers, or import server/provider code.

## Server Handler

Server code composes:

- `createAgentHandler`: framework-neutral Web `Request`/`Response` handler.
- `createNodeAgentHandler`: Node `IncomingMessage`/`ServerResponse` adapter.
- `createViteAgentPlugin`: dev-server endpoint plugin for Vite.
- `createDeepSeekAdapter`: DeepSeek Chat Completions demo provider.
- `resolveDeepSeekServerConfig`: server env/config resolver.

Production hosts must provide `requestPolicy.authorizeRequest`. Production without authorization
fails closed with `agent_unauthorized`. The playground demo uses
`allowUnauthenticatedDev: true` only in development and only with local trusted Host/Origin limits.

## Server Env

Provider configuration is server runtime configuration only:

```dotenv
DEEPSEEK_API_KEY=
EK_AGENT_MODEL=deepseek-v4-pro
EK_AGENT_BASE_URL=https://api.deepseek.com
EK_AGENT_ENABLE_THINKING=0
```

Do not expose provider keys with browser env prefixes or pass them through editor shell props.

Configuration behavior:

- missing `DEEPSEEK_API_KEY` returns `agent_not_configured`;
- incompatible `agentRuntimeProtocolVersion` or `canvasIntentIrVersion` returns
  `agent_runtime_incompatible` before provider calls;
- unauthorized requests return `agent_unauthorized`;
- provider timeouts return `provider_timeout`;
- failed provider requests return `provider_request_failed`;
- malformed provider output returns `provider_invalid_response`.

## DeepSeek Demo Constraints

The v1 demo adapter uses native `fetch`, JSON mode by default, and disables thinking by default.
Strict tool mode requires the beta base URL and the supported schema subset.

Runtime responses, timeline events, diagnostics, and logs are redacted/sanitized by default. They are
not a channel for raw user prompts, raw provider responses, reasoning content, provider credentials,
live `bindingValues`, runtime dataset variable values, or dataset test responses.

## Examples

Typed runtime wiring examples live in [docs/examples/agent-runtime](./examples/agent-runtime/README.md).
Run them with:

```bash
pnpm typecheck:docs
```

See [Agent Integration Guide](./agent-integration.md) for the browser shell injection path.
