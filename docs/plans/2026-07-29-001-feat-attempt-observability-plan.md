---
title: "feat: Add attempt-level planning observability"
date: 2026-07-29
type: feat
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-plan-bootstrap
execution: code
---

# Attempt-Level Planning Observability

## Goal Capsule

- Give developers enough evidence to explain why all three plan attempts failed without exposing provider reasoning.
- Correlate the final UI error, development logs, and LangSmith records with one opaque diagnostic identifier.
- Preserve fail-open observability and production payload redaction.
- Stop if implementation requires exposing model chain-of-thought or changing canvas execution semantics.

---

## Product Contract

### Summary

The Agent Server records every initial plan and repair attempt as a structured observation after validation. Developers can inspect attempt number, purpose, duration, validation outcome, issue codes, and issue paths by default; candidate plans and full feedback remain available only through explicit development payload opt-in.

### Problem Frame

The current `planning.turn` trace is written only after a terminal event and contains the request plus emitted SSE events. Invalid candidate plans and their validation feedback remain inside LangGraph state, so a terminal `PLAN_VALIDATION_FAILED` cannot be explained from either the UI or the existing LangSmith run.

### Requirements

- R1. Record attempts `0`, `1`, and `2` after validation with purpose `plan` or `repair`, duration, outcome, issue count, issue codes, and issue paths.
- R2. Use one opaque `diagnosticId` to correlate the turn, every attempt, structured development logs, and terminal failure shown to the user.
- R3. Keep production and default LangSmith records payload-free; include candidate plans, previous plans, and compiler feedback only when development full-payload tracing is explicitly enabled.
- R4. Emit single-line structured development logs only when explicitly enabled, and use the same full-payload gate for sensitive plan content.
- R5. Observability failures remain fail-open and never change planning, repair, cancellation, idempotency, or execution behavior.
- R6. Never record provider chain-of-thought; only structured plan objects, validation feedback, identifiers, timings, and outcomes may cross the observability boundary.
- R7. A terminal non-cancellation planning failure exposes `diagnosticId` through the strict SSE protocol and Agent Dock so operators can correlate it with server evidence.

### Scope Boundaries

- No new telemetry vendor or dependency.
- No production endpoint for downloading raw plans or traces.
- No display of candidate plans, validation internals, prompts, or hidden reasoning in the normal conversation UI.
- No change to the two-repair limit or plan validation rules.

---

## Planning Contract

### Key Technical Decisions

- KTD1. Keep LangGraph provider-neutral by emitting an attempt observation through a turn-scoped callback; the session layer owns LangSmith and console adapters.
- KTD2. Write one `planning.attempt` LangSmith run per validated candidate and correlate it with `diagnosticId` metadata. Parent-child trace restructuring is deferred because metadata correlation satisfies the debugging requirement without changing the existing terminal turn lifecycle.
- KTD3. Treat issue code/path/count and timing as redacted metadata. Messages, candidate plans, previous plans, and compiler feedback are payloads guarded by development-only full tracing.
- KTD4. Make development diagnostics opt-in with `AGENT_DIAGNOSTIC_LOGS=true`. Logs are single-line JSON with a stable prefix so they can be filtered and captured without parsing human prose.
- KTD5. Add optional `diagnosticId` only to failure errors. The identifier is opaque, contains no business data, and does not weaken strict SSE field validation.

### High-Level Technical Design

```mermaid
sequenceDiagram
  participant Model as Planning model
  participant Graph as LangGraph
  participant Session as Planning session
  participant Trace as LangSmith sink
  participant Log as Development logger
  participant UI as Agent Dock
  Model->>Graph: candidate plan
  Graph->>Graph: validate candidate
  Graph->>Session: attempt observation
  Session-->>Trace: redacted attempt run
  Session-->>Log: structured attempt line
  alt valid
    Graph-->>UI: ready plan
  else invalid after attempt 2
    Graph-->>UI: failed + diagnosticId
  end
```

### Assumptions

- LangSmith runs can be filtered by metadata, so `diagnosticId` is sufficient correlation for this increment.
- Existing `AGENT_TRACE_FULL_PAYLOADS` remains the single authority for recording full plan payloads.

---

## Implementation Units

### U1. Define observability contracts and configuration

- **Goal:** Add typed attempt records, payloads, diagnostic logger port, and development-only configuration.
- **Requirements:** R1, R3, R4, R6.
- **Dependencies:** None.
- **Files:** `apps/agent-server/src/observability/types.ts`, `apps/agent-server/src/observability/diagnostic-logger.ts`, `apps/agent-server/src/observability/__tests__/diagnostic-logger.test.ts`, `apps/agent-server/src/config/startup.ts`, `apps/agent-server/src/config/__tests__/startup.test.ts`, `apps/agent-server/.env.example`.
- **Approach:** Define a provider-neutral attempt observation and separate trace metadata from optional payload. Gate diagnostics to development plus explicit opt-in; reuse full-trace configuration for payload inclusion.
- **Patterns to follow:** Existing `PlanningTraceSink`, `resolveAgentServerConfig`, and fail-closed startup tests.
- **Test scenarios:** Development opt-in enables logs; production forces logs and payloads off; redacted logger output omits plan data; full development output includes structured candidate and feedback; logger serialization failure does not throw.
- **Verification:** Configuration and logger tests prove both redacted and full-payload modes.

### U2. Observe every validated planning attempt

- **Goal:** Emit deterministic attempt observations from the graph and attach the turn diagnostic identifier to terminal validation failure.
- **Requirements:** R1, R2, R5, R6, R7.
- **Dependencies:** U1.
- **Files:** `apps/agent-server/src/graph/planning-graph.ts`, `apps/agent-server/src/graph/__tests__/planning-graph.test.ts`.
- **Approach:** Measure model-call duration, retain it in graph state, and invoke a turn-scoped callback after validation. The callback receives attempt input/output and validation result but cannot affect graph progress.
- **Execution note:** Start with a failing graph test that expects three observations for three invalid plans.
- **Patterns to follow:** Existing repair counter and `validationFeedback` result.
- **Test scenarios:** Valid first attempt records one success; three invalid candidates record attempts `0/1/2` with `plan/repair/repair`; callback failure is isolated; terminal failure contains the supplied diagnostic ID.
- **Verification:** Graph tests prove ordering, payload shape, duration, and fail-open behavior.

### U3. Fan out attempts to LangSmith and development logs

- **Goal:** Correlate turn and attempt records and preserve payload redaction and fail-open semantics.
- **Requirements:** R1, R2, R3, R4, R5, R6.
- **Dependencies:** U1, U2.
- **Files:** `apps/agent-server/src/observability/langsmith.ts`, `apps/agent-server/src/observability/__tests__/langsmith.test.ts`, `apps/agent-server/src/sessions/planning-session.ts`, `apps/agent-server/src/sessions/__tests__/planning-session.test.ts`, `apps/agent-server/src/main.ts`.
- **Approach:** Allocate `diagnosticId` at turn start, pass an observer into the graph, then independently submit `planning.attempt` traces and diagnostic log entries. Add the same ID to the terminal `planning.turn` metadata.
- **Patterns to follow:** Existing asynchronous `traceFailOpen` and session `idFactory` injection.
- **Test scenarios:** Redacted attempt run has empty inputs/outputs and safe metadata; full development trace contains structured attempt payload; trace and logger failures do not affect ready/failed events; all records share one diagnostic ID.
- **Verification:** Sink unit tests and session integration tests prove correlation and failure isolation.

### U4. Surface correlation ID and document operations

- **Goal:** Let an operator copy the diagnostic identifier from the failed request and know how to enable and query diagnostics.
- **Requirements:** R2, R3, R4, R7.
- **Dependencies:** U3.
- **Files:** `packages/editor-agent/src/client/types.ts`, `packages/editor-agent/src/client/http-client.ts`, `packages/editor-agent/src/client/__tests__/http-client.test.ts`, `packages/editor/src/app/components/agent/AgentDock.vue`, `packages/editor/src/i18n/messages.ts`, `packages/editor/src/types/ui.ts`, `packages/editor/src/__tests__/editor-agent-dock.test.ts`, `apps/agent-server/README.md`, `docs/integration.md`.
- **Approach:** Extend only the failed error schema with optional `diagnosticId`, render it separately from the user-facing message, and document LangSmith filters and JSON log fields.
- **Patterns to follow:** Strict known-field SSE parsing and existing localized Agent Dock error rendering.
- **Test scenarios:** Parser accepts a valid diagnostic ID and rejects unknown error fields; Dock renders the localized label only when an ID exists; ordinary failures remain unchanged.
- **Verification:** Client and component tests prove strict protocol compatibility and conditional rendering.

---

## Verification Contract

| Gate | Applies to | Done signal |
|---|---|---|
| Focused observability and graph tests | U1-U3 | Attempt metadata, payload gates, correlation, and fail-open scenarios pass |
| Client and editor tests | U4 | Strict SSE parsing and conditional diagnostic UI pass |
| `pnpm typecheck` | All units | Workspace TypeScript and Vue types pass |
| `pnpm lint` | All units | No lint errors |
| Changed-file Prettier check | All units | Every modified tracked file is formatted |
| `pnpm build` | All units | All workspace packages and applications build |

---

## Definition of Done

- Every model candidate produces one attempt observation after validation.
- LangSmith shows redacted `planning.attempt` records correlated with the terminal turn by `diagnosticId`.
- Explicit development diagnostics emit searchable JSON without full plan payloads by default.
- Full candidate and feedback payloads require both development mode and explicit full-payload opt-in.
- Failed UI requests show a diagnostic identifier without exposing internal plans or reasoning.
- Trace and logger failures do not alter Agent behavior.
- Tests, type checking, linting, formatting, and build gates pass.

---

## Sources & Research

- Existing repository patterns: `apps/agent-server/src/graph/planning-graph.ts`, `apps/agent-server/src/sessions/planning-session.ts`, `apps/agent-server/src/observability/langsmith.ts`.
- LangSmith official run data documentation confirms that runs expose metadata and hierarchy fields; this plan deliberately uses metadata correlation for the first increment.
- Product Contract unchanged; this plan was bootstrapped directly from the requested observability outcome.
