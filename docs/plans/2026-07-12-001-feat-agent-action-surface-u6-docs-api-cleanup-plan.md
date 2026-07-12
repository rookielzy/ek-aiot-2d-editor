---
title: "Agent Action Surface U6 Docs, Public API Guardrails, and Legacy Agent Cleanup"
type: feat
date: 2026-07-12
topic: agent-action-surface-u6-docs-api-cleanup
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
origin: docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md
architecture: docs/agent-action-surface-architecture.md
scope: U6 only
depends_on:
  - docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md
  - docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md
  - docs/plans/2026-07-09-003-feat-agent-action-surface-u3-detailed-plan.md
  - docs/plans/2026-07-10-001-feat-agent-action-surface-u4-react-review-entry-plan.md
  - docs/plans/2026-07-10-002-feat-agent-action-surface-u5-runtime-deepseek-demo-plan.md
---

# Agent Action Surface U6 Docs, Public API Guardrails, and Legacy Agent Cleanup

## Goal Capsule

U6 closes the v1 Agent action surface by making the completed U1-U5 implementation
documented, discoverable, and mechanically guarded. The target state is:

- Host integrators can choose between no Agent, in-app host-injected Agent, and the
  package-shaped runtime demo without following stale MCP, OpenAI SDK, or old Agent package
  instructions.
- Public API boundaries stay provider-neutral: core owns protocol/types/IR, Vue and React shells
  consume an injected `AgentRuntimeClient`, and the runtime package keeps browser client,
  server handler/plugin, and DeepSeek adapter behind explicit subpath exports.
- Docs, READMEs, `.env.example` files, and examples consistently say provider secrets are
  server-only. Browser code only imports a browser-safe client and never reads or carries provider
  credentials.
- Release guardrails are executable enough that future changes cannot silently reintroduce raw
  prompt, raw provider response, reasoning, credentials, old `PLAYGROUND_AGENT_*` env names, or
  runtime/provider dependencies into published editor packages.

This is a docs, examples, and guardrails unit. It should not reopen the U1-U5 behavior model unless
the implementation is required to satisfy the published boundaries.

## Product Contract

### Requirements Covered

- **R20:** Default analysis/review surfaces must not expose raw provider events, full prompts,
  chain-of-thought, unredacted payloads, credentials, live binding values, runtime variable values,
  or dataset test responses.
- **R23:** Agent runtime, provider SDKs, model credentials, and orchestration frameworks must stay
  outside published editor/core package dependencies.
- **R24:** Safe context supports host-configurable business identifier redaction.
- **R25:** Safe context has node/material/external-context/character budgets and visible truncation
  warnings or unresolved items.
- **R26:** Runtime integration is package-shaped with browser-safe client, server-only
  handler/plugin, server-only provider adapter, and no unsafe root export.
- **R27:** `.env` provider configuration is server runtime configuration only; browser integration
  uses an injected runtime client.
- **R28:** Runtime protocol and Canvas Intent IR versions are explicit and incompatible versions
  produce `agent_runtime_incompatible`.
- **R29:** Runtime handler exposes host-controlled authorization; production fails closed without
  `authorizeRequest`; unauthenticated dev requires explicit `allowUnauthenticatedDev: true` and
  Host/Origin limits.
- **R30:** User prompt is sensitive; runtime server applies prompt redaction before provider calls
  and raw prompt is excluded from timeline/logs/diagnostics/runtime responses by default.
- **R31:** Runtime logs and diagnostics are redacted by default and tests cover sanitized output.

### Acceptance Anchors

- **AE6:** Business identifier redaction and context budget behavior are documented for hosts and
  visible in public examples without exposing raw sensitive values.
- **AE7:** The minimum runtime package path is documented and guarded: install package, register
  server handler/plugin, configure server-only env, inject browser-safe client, and handle
  `agent_not_configured`, authorization, and protocol errors.

### Key Technical Decisions Preserved

- **KTD13:** `.env` config is server-only, not a browser integration mechanism.
- **KTD14:** Agent runtime protocol is versioned and incompatible runtimes fail before provider
  calls.
- **KTD16:** Core is the only authority for `AgentRuntimeClient`, request/response shapes, timeline
  event types, and protocol version constants.
- **KTD17:** Runtime root export is absent or browser-safe only; server/provider code is imported
  from explicit subpaths.
- **KTD18:** Prompt redaction and log redaction are runtime-server concerns separate from safe
  context redaction.

## Current State

U1-U5 have already created the main runtime architecture:

- `@ek-aiot/2d-editor-core` owns provider-neutral Agent types, runtime protocol constants, safe
  context, proposal compilation, and Canvas Intent IR.
- Vue `EditorShell` and React `ReactEditorShell` accept `agentRuntime`, `agentTarget`,
  `agentContextRedactionPolicy`, `agentContextBudgetPolicy`, `agentSafeSummaryBudgetPolicy`, and
  `agentDeviceInfoPolicy`. When `agentRuntime` is `null`, Agent entry points are disabled or reset.
- `packages/editor-agent-runtime` exists with no root export and these explicit subpaths:
  `./client`, `./protocol`, `./server/node`, `./server/vite`, and `./providers/deepseek`.
- Playground hosts import `@ek-aiot/2d-editor-agent-runtime/client` in browser code, and dynamically
  import `server/node`, `server/vite`, and `providers/deepseek` inside Vite `configureServer`.
- Existing tests already cover much of the public API and dependency boundary across core, Vue,
  React, runtime package, and playground hosts.

The gaps U6 must close are mostly documentation and guardrail gaps:

- `docs/agent-integration.md`, `docs/agent-runtime-package.md`,
  `docs/agent-release-guardrails.md`, `docs/examples/agent/README.md`,
  `docs/examples/agent-runtime/README.md`, `packages/editor-agent-runtime/README.md`, and
  `packages/editor-agent-runtime/.env.example` are missing.
- Multiple README files already link to `docs/agent-integration.md`, so the current docs navigation
  contains dead links.
- `apps/playground/README.md` and `apps/playground/.env.example` still describe old
  `OPENAI_*`, `PLAYGROUND_AGENT_*`, OpenAI-compatible adapter, and `reasoning_delta` behavior,
  while the implementation now uses server-only `DEEPSEEK_API_KEY` plus `EK_AGENT_*`.
- `docs/README.md` references `pnpm typecheck:docs`, but the root `package.json` currently has no
  such script.
- There is no dedicated docs link/env guardrail test that prevents stale Agent docs from coming
  back.

## Scope Boundaries

### In Scope

- Create the missing Agent integration, runtime package, release guardrail, and example docs.
- Update package/app READMEs and data protocol docs so they link to the new v1 docs and use current
  terms.
- Replace stale playground Agent env docs with `DEEPSEEK_API_KEY`, `EK_AGENT_MODEL`,
  `EK_AGENT_BASE_URL`, and `EK_AGENT_ENABLE_THINKING`.
- Add typed doc examples, a root `typecheck:docs` script, and a root `test:docs:agent` docs guard.
- Add guardrail tests for docs links, env names, runtime package exports, documented symbols/error
  codes, and public API dependency boundaries.
- Preserve existing compatibility surfaces unless they violate a published U6 boundary.

### Out of Scope

- Do not publish `@ek-aiot/2d-editor-agent-runtime` to npm in U6. The package may be
  publish-shaped but remains `private: true` unless a later release plan changes that.
- Do not revive `@ek-aiot/2d-editor-agent`, external MCP server instructions, OpenAI-compatible
  provider SDK setup, or `PLAYGROUND_AGENT_*` configuration as the v1 path.
- Do not delete legacy UI message keys or compatibility overrides simply because their names are
  old. U6 should clean docs and examples first; API removal needs a separate breaking-change plan.
- Do not add a new provider abstraction or streaming/reasoning UI. U6 documents and guards the U5
  DeepSeek demo that already exists.

## High-Level Technical Design

```mermaid
flowchart TB
  Parent["Parent U6 contract\nR20, R23-R31"] --> Docs["Docs and examples"]
  Architecture["Architecture doc\ncore/UI/runtime boundaries"] --> Docs
  U1U5["Completed U1-U5 implementation"] --> Docs

  Docs --> Integration["Host integration guide\nno Agent + injected Agent"]
  Docs --> Runtime["Runtime package guide\nclient + server + provider subpaths"]
  Docs --> Guardrails["Release guardrails\nAPI, deps, redaction, logs"]

  Integration --> Navigation["README and data protocol links"]
  Runtime --> Env["server-only env examples"]
  Guardrails --> Tests["docs/API/dependency guardrail tests"]

  Legacy["Old Agent docs/env wording"] --> Cleanup["README and .env cleanup"]
  Cleanup --> Tests
  Navigation --> Tests
  Env --> Tests
```

The implementation should treat docs as part of the contract, not as loose prose. If a public guide
names an import path, symbol, env variable, error code, or command, the guardrails should either
typecheck/import it or assert that the referenced symbol, script, error code, file, import path, or
env var still exists.

## Implementation Units

### U6.1 Host Integration Guide and Browser-Safe Examples

**Goal:** Create the main host-facing Agent integration guide and examples for no-Agent and
host-injected Agent modes.

**Requirements:** R20, R23-R31.  
**Depends on:** U1-U5 public Agent contracts, UI shell props, and runtime browser client.

**Files:**

- `docs/agent-integration.md`
- `docs/examples/agent/README.md`
- `docs/examples/agent/snippets.typecheck.ts`
- `docs/examples/agent/tsconfig.json`
- `package.json`

**Approach:**

- Explain the three supported v1 integration postures:
  - no Agent: omit `agentRuntime` or pass `null`; the Agent entry is unavailable and review state is
    reset when the runtime disappears.
  - in-app host-injected Agent: UI shell receives a provider-neutral `AgentRuntimeClient`.
  - package-shaped runtime demo: browser uses `@ek-aiot/2d-editor-agent-runtime/client`; server
    owns handler/plugin/provider imports.
- Document Vue and React props by their actual names:
  `agentRuntime`, `agentTarget`, `agentContextRedactionPolicy`,
  `agentContextBudgetPolicy`, `agentSafeSummaryBudgetPolicy`, and `agentDeviceInfoPolicy`.
- Document the browser rule: client code may import only public editor packages and the runtime
  `./client` entry. It must not import `./server/node`, `./server/vite`, `./providers/deepseek`,
  DeepSeek/OpenAI SDKs, LangChain/LangGraph, MCP, or read provider keys.
- Document the review workflow at the correct abstraction:
  - user prompt plus safe context go to the host runtime client;
  - runtime response is normalized and sanitized before UI rendering;
  - candidate Canvas Intents are reviewed before apply;
  - confirm/apply flows go through editor actions/checkpoints rather than direct provider diff
    application.
- Include state/error guidance for hosts:
  `agent_not_configured`, `agent_runtime_incompatible`, `agent_unauthorized`,
  `provider_timeout`, `provider_request_failed`, and `provider_invalid_response`.
- The examples should be typechecked and intentionally small. They should show:
  - a Vue playground-style `createAgentRuntimeClient({ endpoint: "/api/agent/propose" })`;
  - React shell injection with `agentRuntime` and `agentTarget`;
  - a redaction/budget policy shape imported from public editor/core types;
  - no server/provider imports in browser snippets.
- Add the initial root `typecheck:docs` script in this unit. It should include the existing
  `docs/examples/react-core/tsconfig.json` and the new `docs/examples/agent/tsconfig.json`; later
  runtime examples extend this script rather than creating it late in U6.5.

**Test Scenarios:**

- `pnpm typecheck:docs` succeeds for `docs/examples/agent/tsconfig.json`.
- A docs guard test proves `docs/agent-integration.md` exists and all README links to it resolve.
- Browser examples do not contain `DEEPSEEK_API_KEY`, `OPENAI_API_KEY`,
  `PLAYGROUND_AGENT_*`, `@ek-aiot/2d-editor-agent-runtime/server`, or
  `@ek-aiot/2d-editor-agent-runtime/providers`.

**Done When:**

- A host can read `docs/agent-integration.md` and wire a no-Agent or injected-Agent shell without
  touching server/provider docs.
- The guide names current public props and error codes, not legacy Agent package or MCP concepts.

### U6.2 Runtime Package Guide, Server Env, and Runtime Examples

**Goal:** Document the package-shaped runtime path and create the server-only env example that U5
implemented.

**Requirements:** R23, R26-R31.  
**Depends on:** U5 runtime package and playground server wiring.

**Files:**

- `docs/agent-runtime-package.md`
- `docs/examples/agent-runtime/README.md`
- `docs/examples/agent-runtime/snippets.typecheck.ts`
- `docs/examples/agent-runtime/tsconfig.json`
- `packages/editor-agent-runtime/README.md`
- `packages/editor-agent-runtime/.env.example`
- `apps/playground/.env.example`

**Approach:**

- Document runtime exports exactly as implemented:
  - `@ek-aiot/2d-editor-agent-runtime/client`
  - `@ek-aiot/2d-editor-agent-runtime/protocol`
  - `@ek-aiot/2d-editor-agent-runtime/server/node`
  - `@ek-aiot/2d-editor-agent-runtime/server/vite`
  - `@ek-aiot/2d-editor-agent-runtime/providers/deepseek`
- Explicitly state there is no supported root import for the runtime package in v1.
- Document `@ek-aiot/2d-editor-agent-runtime/protocol` as a browser-safe re-export of core-owned
  protocol constants and types, not as a parallel protocol authority.
- Document `createAgentRuntimeClient`, `createAgentHandler`, `createNodeAgentHandler`,
  `createViteAgentPlugin`, `createDeepSeekAdapter`, and `resolveDeepSeekServerConfig` at the level
  required for integration.
- Add a server-only `.env.example` with:
  - `DEEPSEEK_API_KEY=`
  - `EK_AGENT_MODEL=deepseek-v4-pro`
  - `EK_AGENT_BASE_URL=https://api.deepseek.com`
  - `EK_AGENT_ENABLE_THINKING=0`
- Update `apps/playground/.env.example` to the same current server-only names. Do not include
  `VITE_DEEPSEEK_API_KEY`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, or `PLAYGROUND_AGENT_*`.
- Explain configuration behavior:
  - missing `DEEPSEEK_API_KEY` returns `agent_not_configured`;
  - protocol mismatch returns `agent_runtime_incompatible` before provider calls;
  - production missing `authorizeRequest` fails closed;
  - development demo uses `allowUnauthenticatedDev: true` only with local trusted Host/Origin.
- Explain DeepSeek v1 demo constraints:
  - native `fetch`;
  - default JSON mode;
  - thinking disabled by default;
  - strict tool mode only with beta base URL and supported schema subset;
  - no raw reasoning or raw provider response in runtime response, timeline, diagnostics, or logs.
- Typechecked runtime examples should cover Vite dev plugin and Node handler wiring without
  requiring a real API key.
- Extend the root `typecheck:docs` script from U6.1 to include
  `docs/examples/agent-runtime/tsconfig.json`.

**Test Scenarios:**

- `pnpm typecheck:docs` succeeds for `docs/examples/agent-runtime/tsconfig.json`.
- Runtime docs and env examples mention current server-only env names.
- Guard tests fail if runtime docs or env examples mention `OPENAI_API_KEY`, `OPENAI_BASE_URL`,
  `PLAYGROUND_AGENT_*`, or browser `VITE_*` provider keys.
- Runtime export tests prove `/protocol` re-exports core protocol constants/types and does not
  define an independent protocol version or request/response shape.
- Existing runtime package tests still pass and prove the root export is absent.

**Done When:**

- `packages/editor-agent-runtime/README.md` is sufficient for package-local contributors, while
  `docs/agent-runtime-package.md` is sufficient for host integrators.
- The docs make the server/client split unambiguous.

### U6.3 Release Guardrails and Data Protocol Alignment

**Goal:** Add a release guardrail document and align core docs with the v1 Agent safety contract.

**Requirements:** R20, R23-R31.  
**Depends on:** U6.1 and U6.2 docs.

**Files:**

- `docs/agent-release-guardrails.md`
- `docs/data-protocol.md`
- `docs/README.md`
- `RESOURCES.md`

**Approach:**

- Create `docs/agent-release-guardrails.md` as a release checklist, not a narrative essay. It
  should cover:
  - public API allowed/forbidden exports;
  - dependency boundary by package;
  - runtime package subpath export rules;
  - safe context redaction and budget metadata;
  - prompt redaction before provider calls;
  - safe logger/diagnostics constraints;
  - endpoint request guards and authorization;
  - docs/example env names;
  - future npm publishing gate for the currently `private: true` runtime package.
- Update `docs/data-protocol.md` so its Agent references point to the new integration and guardrail
  docs, and so it distinguishes:
  - structured safe context redaction/budgeting;
  - runtime prompt redaction;
  - sanitized runtime response/timeline.
- Update `docs/README.md` navigation to remove the stale "external MCP server" wording from the v1
  Agent path. Future extensibility can be mentioned only as future work, not as the current
  integration guide.
- If `RESOURCES.md` is used as the repo's generated learning/reference index, add the new U6 plan
  and docs after creation.
- Keep the guardrail language tied to concrete tests and commands instead of broad warnings.

**Test Scenarios:**

- A docs guard test verifies `docs/README.md` links for Agent integration, runtime package,
  release guardrails, and examples resolve.
- Search-based guardrails find no v1 docs that tell users to use an external MCP server,
  `@ek-aiot/2d-editor-agent`, `OPENAI_*`, or `PLAYGROUND_AGENT_*` as the supported U6 path.
- `docs/data-protocol.md` mentions both safe context redaction and prompt redaction as separate
  boundaries.

**Done When:**

- A release reviewer can use `docs/agent-release-guardrails.md` as the pre-release checklist for
  Agent changes.
- Main docs navigation points to real files and describes the current v1 architecture.

### U6.4 Package and Playground README Cleanup

**Goal:** Make all package/app READMEs consistent with the current Agent architecture and remove
legacy Agent setup text.

**Requirements:** R20, R23, R26-R31.  
**Depends on:** U6.1-U6.3 docs existing as link targets.

**Files:**

- `packages/editor-core/README.md`
- `packages/editor/README.md`
- `packages/editor-react/README.md`
- `packages/editor-agent-runtime/README.md`
- `apps/playground/README.md`
- `apps/playground/.env.example`
- `apps/react-playground/README.md`
- `docs/README.md` if navigation still needs follow-up edits

**Approach:**

- Core README:
  - state that core exports provider-neutral Agent contracts and deterministic compiler/executor
    pieces only;
  - state that it has no provider/runtime/UI dependency;
  - link to integration and guardrail docs.
- Vue editor README:
  - describe in-app Agent as optional and host-injected;
  - avoid implying the package starts a provider endpoint;
  - link to `docs/agent-integration.md`.
- React editor README:
  - mirror Vue API boundaries;
  - state React public API re-exports provider-neutral Agent types but not runtime/provider/server
    code.
- Runtime package README:
  - mirror U6.2 but stay package-local and concise;
  - state `private: true` is current and npm publishing is deferred.
- Vue playground README:
  - replace old `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `PLAYGROUND_AGENT_MODEL`,
    `PLAYGROUND_AGENT_PROVIDER`, `PLAYGROUND_AGENT_DEBUG_DEEPSEEK`, OpenAI-compatible adapter, and
    `reasoning_delta` text;
  - document current DeepSeek env names, local dev endpoint, and unauthenticated dev guard;
  - state missing key returns `agent_not_configured`, not a browser error.
- React playground README:
  - document the same runtime demo path and server-only env rules as Vue playground;
  - show that React shell receives only `agentRuntime`/`agentTarget`.

**Test Scenarios:**

- `pnpm test:docs:agent` fails if the current-docs scan set recommends
  `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `PLAYGROUND_AGENT_*`, `reasoning_delta`, or
  `deepseek-reasoner` as the supported U6 path.
- README links to `docs/agent-integration.md` and runtime docs resolve.
- Playground env examples contain no provider secrets prefixed with `VITE_`.

**Done When:**

- A new contributor can start either playground using the README without seeing stale provider names
  or old Agent architecture.
- Current package READMEs do not advertise unsupported public imports.

### U6.5 Public API, Export, Dependency, and Documentation Guardrails

**Goal:** Extend existing tests so the U6 documentation and public API boundaries are enforced
automatically.

**Requirements:** R20, R23-R31.  
**Depends on:** U6.1-U6.4 docs and examples.

**Files:**

- `package.json`
- `docs/scripts/check-agent-docs.mjs`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- `packages/editor-agent-runtime/src/__tests__/package-exports-boundary.test.ts`
- `packages/editor-agent-runtime/src/__tests__/client-entry-boundary.test.ts`
- `apps/playground/src/__tests__/playground-agent-host.test.ts`
- `apps/react-playground/src/__tests__/dependency-boundary.test.ts`

**Approach:**

- U6.1 owns the initial root `typecheck:docs` script and U6.2 extends it. U6.5 should assert the
  root script still covers:
  - `docs/examples/react-core/tsconfig.json`;
  - `docs/examples/agent/tsconfig.json`;
  - `docs/examples/agent-runtime/tsconfig.json`.
- Add `docs/scripts/check-agent-docs.mjs` as the repo-wide docs/env/link guard, called by a root
  `test:docs:agent` script. Keep runtime package tests focused on runtime-local exports, client
  graph safety, and runtime-local README/env checks.
- The root docs guard should define a current-docs scan set:
  - include `docs/agent-integration.md`, `docs/agent-runtime-package.md`,
    `docs/agent-release-guardrails.md`, `docs/data-protocol.md`, `docs/examples/agent/**`,
    `docs/examples/agent-runtime/**`, package/app READMEs, `packages/editor-agent-runtime/.env.example`,
    and `apps/playground/.env.example`;
  - exclude historical `docs/plans/**`, `docs/brainstorms/**`, `reference/**`, and `lessons/**`
    unless a file is explicitly promoted into current docs navigation.
- The root docs guard should read repo files using path helpers and assert:
  - all Agent links in `docs/README.md`, package READMEs, app READMEs, and `docs/data-protocol.md`
    resolve;
  - required docs exist;
  - required env examples exist;
  - current docs/env examples use `DEEPSEEK_API_KEY`, `EK_AGENT_MODEL`, `EK_AGENT_BASE_URL`, and
    `EK_AGENT_ENABLE_THINKING`;
  - current docs/env examples do not use `OPENAI_API_KEY`, `OPENAI_BASE_URL`,
    `PLAYGROUND_AGENT_*`, `VITE_DEEPSEEK_API_KEY`, `VITE_OPENAI_API_KEY`, or
    `@ek-aiot/2d-editor-agent` as supported instructions;
  - current docs/examples do not recommend `reasoning_delta`, `deepseek-reasoner`, raw reasoning,
    raw prompt, or raw provider response as integration data. Negative safety statements such as
    "no raw reasoning" are allowed when the surrounding sentence is clearly prohibitive;
  - documented package scripts such as `typecheck:docs` and `test:docs:agent` exist in
    `package.json`;
  - documented runtime subpaths and public functions are imported by typed docs examples or checked
    by a contract fixture;
  - documented runtime error code strings, including `agent_not_configured`,
    `agent_runtime_incompatible`, `agent_unauthorized`, `provider_timeout`,
    `provider_request_failed`, and `provider_invalid_response`, are present in the current docs and
    covered by runtime/source guard checks.
- Extend `package-exports-boundary.test.ts` to assert:
  - runtime package has no root export;
  - runtime README lists exactly the supported subpath families;
  - `.env.example` does not contain browser/provider key names;
  - `/protocol` is browser-safe and re-exports core-owned protocol constants/types rather than
    defining an independent protocol.
- Keep public API tests focused:
  - core exports provider-neutral Agent types and constants only;
  - Vue/React re-export provider-neutral Agent types where intended;
  - Vue/React do not export `AgentDrawer`, `useAgentReview`, DeepSeek config, server handlers,
    provider adapters, raw prompt, raw provider response, reasoning event, or reasoning payload
    types.
- Keep dependency tests focused:
  - editor/core/UI package manifests and source graphs have no runtime package/provider/AI/MCP
    imports;
  - runtime browser client graph has no Node/server/provider imports;
  - playgrounds may depend on the runtime package, but only browser code imports `/client`.
- Avoid brittle assertions that require exact prose. Prefer checking existence, import paths,
  forbidden strings in current docs, and key headings/env names.

**Test Scenarios:**

- `pnpm --filter @ek-aiot/2d-editor-agent-runtime test` covers runtime export, protocol re-export,
  and browser-client boundary guardrails.
- `pnpm test:docs:agent` covers repo-wide docs links, env names, current-docs forbidden strings,
  documented scripts, documented imports, and documented error code guardrails.
- `pnpm --filter @ek-aiot/2d-editor-core test` covers core API/dependency guardrails.
- `pnpm --filter @ek-aiot/2d-editor test` covers Vue package public API/bundle guardrails.
- `pnpm --filter @ek-aiot/2d-editor-react test` covers React package public API/bundle guardrails.
- `pnpm -C apps/playground test` and `pnpm -C apps/react-playground test` cover host wiring and
  dependency boundaries.

**Done When:**

- Future docs or README edits cannot reintroduce stale Agent setup names without breaking tests.
- Public packages remain provider/runtime clean by test, not by convention.

## Verification Contract

Run these gates after implementing U6:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm typecheck:docs
pnpm test:docs:agent
pnpm --filter @ek-aiot/2d-editor-core test
pnpm --filter @ek-aiot/2d-editor test
pnpm --filter @ek-aiot/2d-editor-react test
pnpm --filter @ek-aiot/2d-editor-agent-runtime test
pnpm -C apps/playground test
pnpm -C apps/react-playground test
```

If package scripts differ during implementation, prefer the package-local script names already used
by the repo. Do not replace these gates with only `pnpm build`; U6 is mostly docs/API boundary work,
so docs typecheck and focused tests are the important signal.

Manual smoke checks:

- Start `pnpm dev`, open the Vue playground, and confirm the Agent endpoint returns
  `agent_not_configured` when `DEEPSEEK_API_KEY` is absent.
- Start `pnpm dev:react`, open the React playground, and confirm Agent shell injection is present
  while browser code still imports only the runtime `/client` entry.
- Read the generated docs navigation from `docs/README.md` and verify every Agent link opens.

## Definition of Done

- All missing U6 docs and examples exist.
- Current docs and examples describe only the v1 provider-neutral, host-injected, package-shaped
  runtime architecture.
- Package/app READMEs and `.env.example` files use the current server-only DeepSeek env names.
- Root `typecheck:docs` exists and covers all typed doc examples.
- Root `test:docs:agent` exists and covers current-doc links, env names, documented commands,
  documented imports, documented error codes, and current-doc forbidden-string regressions.
- Public API and dependency boundary tests pass.
- No current U6-facing docs tell users to use the old Agent package, external MCP server,
  `PLAYGROUND_AGENT_*`, OpenAI env names, browser provider keys, raw reasoning, raw prompt, or raw
  provider response as the supported integration path.
- Runtime package remains publish-shaped but not actually published unless a separate release plan
  changes `private: true`.

## Risks and Open Questions

- **Compatibility text vs. cleanup:** Some legacy message keys and compatibility overrides remain in
  code. U6 should avoid deleting them unless they are demonstrably unreachable or already forbidden
  by existing public API tests.
- **Historical docs scanning:** U6.5 defines the current-docs scan set. It is acceptable for old
  plans to mention old names as history; it is not acceptable for current integration docs, package
  READMEs, examples, or env files to recommend them.
- **Docs example depth:** Keep examples small enough to typecheck quickly. Avoid turning docs examples
  into a second playground implementation.
- **Production auth examples:** The runtime docs should show the shape of `authorizeRequest` without
  inventing a real auth scheme for hosts.

## Implementation Notes for the Executor

- Read `docs/agent-action-surface-architecture.md` before editing runtime docs. Its package boundary
  table is the source of truth.
- Prefer extending existing guard tests over adding broad file-system scans that are hard to debug.
- When adding docs link tests, normalize markdown links relative to the containing file and ignore
  external `http(s)` URLs.
- Keep test failures actionable. For forbidden string tests, report the file path and matched term.
- Do not hand-edit generated build output.
