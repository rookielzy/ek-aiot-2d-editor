# Agent Release Guardrails

Use this checklist before releasing Agent-related changes. Each item should be backed by a test,
typed example, or explicit manual verification command.

## Public API

- `@ek-aiot/2d-editor-core` owns provider-neutral Agent protocol constants, request/response types,
  Canvas Intent IR, safe context, proposal compilation, stale checks, and draft apply helpers.
- `@ek-aiot/2d-editor` and `@ek-aiot/2d-editor-react` may re-export provider-neutral Agent types.
- Published editor packages must not export Agent drawers, review hooks, DeepSeek config, runtime
  server handlers, provider adapters, raw prompt fields, raw provider response fields, reasoning
  events, or reasoning payload types.

Verification:

```bash
pnpm --filter @ek-aiot/2d-editor-core test
pnpm --filter @ek-aiot/2d-editor test
pnpm --filter @ek-aiot/2d-editor-react test
```

## Dependency Boundary

- Core, Vue editor, and React editor packages must not depend on the runtime package, provider SDKs,
  AI SDKs, LangChain, LangGraph, or MCP SDKs.
- Playground hosts may depend on `@ek-aiot/2d-editor-agent-runtime`, but browser source may import
  only `/client`.
- Server/provider imports belong in trusted server setup such as Vite `configureServer`.

Verification:

```bash
pnpm --filter @ek-aiot/2d-editor-core test
pnpm --filter @ek-aiot/2d-editor test
pnpm --filter @ek-aiot/2d-editor-react test
pnpm -C apps/playground test
pnpm -C apps/react-playground test
```

## Runtime Package Exports

- No root export is supported.
- Supported subpaths are exactly `/client`, `/protocol`, `/server/node`, `/server/vite`, and
  `/providers/deepseek`.
- `/protocol` re-exports core-owned constants and types; it must not define an independent protocol
  version or request/response shape.
- `/client` must stay browser-safe and must not import server/provider/Node code.

Verification:

```bash
pnpm --filter @ek-aiot/2d-editor-agent-runtime test
```

## Safe Context Redaction And Budgets

- Safe context redaction is configured by the host with `agentContextRedactionPolicy`.
- Safe context budgets are configured by the host with `agentContextBudgetPolicy` and
  `agentSafeSummaryBudgetPolicy`.
- Redaction metadata and budget metadata must make masking, omission, truncation, and skipped items
  visible without exposing raw sensitive values.
- Live `bindingValues`, runtime dataset variable values, dataset test responses, and provider
  credentials must not enter safe context.

Verification:

```bash
pnpm --filter @ek-aiot/2d-editor-core test
```

## Prompt Redaction, Logs, And Diagnostics

- User prompt redaction is a runtime-server concern, separate from safe context redaction.
- Raw user prompts must be redacted before provider calls unless an explicit local demo bypass is
  enabled for a trusted development request.
- Runtime responses, timeline events, logs, and diagnostics must not include raw prompts, raw
  provider responses, reasoning content, authorization headers, provider keys, full safe context, or
  runtime secrets.

Verification:

```bash
pnpm --filter @ek-aiot/2d-editor-agent-runtime test
```

## Endpoint Guards And Authorization

- Runtime requests must pass method, content-type, body-size, protocol-version, Host/Origin,
  rate-limit, and authorization checks before provider calls.
- Production must fail closed without `authorizeRequest`.
- Development unauthenticated mode requires explicit `allowUnauthenticatedDev: true` plus local
  trusted Host/Origin constraints.
- Protocol mismatch must return `agent_runtime_incompatible` before provider calls.

Verification:

```bash
pnpm --filter @ek-aiot/2d-editor-agent-runtime test
```

## Docs And Env Examples

- Current docs and env examples use `DEEPSEEK_API_KEY`, `EK_AGENT_MODEL`, `EK_AGENT_BASE_URL`, and
  `EK_AGENT_ENABLE_THINKING`.
- Provider keys are server-only. Browser docs and examples must not use browser-prefixed provider
  keys.
- Current docs must not present the old Agent package, external MCP server, old playground env names,
  raw provider data, or reasoning content as the supported v1 path.

Verification:

```bash
pnpm typecheck:docs
pnpm test:docs:agent
```

## Publishing Gate

`@ek-aiot/2d-editor-agent-runtime` remains `private: true` in U6. Before any future npm publish:

- confirm package exports remain explicit;
- confirm server/provider code is absent from browser bundles;
- confirm README and `.env.example` describe server-only config;
- run all package tests and repo-wide docs guardrails.
