# @ek-aiot/2d-editor-agent-runtime

Private package-shaped Agent runtime for the editor playground demos. It is `private: true` today;
publishing is deferred to a separate release plan.

## Subpath API

There is no root export. Import explicit subpaths:

- `@ek-aiot/2d-editor-agent-runtime/client`
- `@ek-aiot/2d-editor-agent-runtime/protocol`
- `@ek-aiot/2d-editor-agent-runtime/server/node`
- `@ek-aiot/2d-editor-agent-runtime/server/vite`
- `@ek-aiot/2d-editor-agent-runtime/providers/deepseek`

`/client` is browser-safe. `/protocol` re-exports core-owned protocol constants and types.
`/server/*` and `/providers/*` are server-only.

## Server Env

Copy `.env.example` into the server runtime environment:

```dotenv
DEEPSEEK_API_KEY=
EK_AGENT_MODEL=deepseek-v4-pro
EK_AGENT_BASE_URL=https://api.deepseek.com
EK_AGENT_ENABLE_THINKING=0
```

Provider keys stay on the server. Browser code injects an `AgentRuntimeClient` into the shell and
does not read provider env.

## Local Checks

```bash
pnpm --filter @ek-aiot/2d-editor-agent-runtime test
pnpm --filter @ek-aiot/2d-editor-agent-runtime typecheck
```

Host-facing docs are in `../../docs/agent-runtime-package.md`.
