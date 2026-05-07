---
title: "feat: Add HTTP dataset configuration"
type: feat
status: active
date: 2026-05-06
origin: docs/brainstorms/2026-05-06-http-datasets-requirements.md
---

# feat: Add HTTP dataset configuration

## Overview

Add document-level HTTP dataset configuration to the editor so canvas authors can define, test,
preview, export, and re-import multiple runtime data sources. The editor remains responsible for
configuration and validation; host applications remain responsible for production networking,
variable injection, and passing merged `bindingValues` into `EditorShell mode="display"` (see
origin: `docs/brainstorms/2026-05-06-http-datasets-requirements.md`).

The work should extend the existing `bindingValues` runtime model instead of creating a new data
point catalog. It should also preserve the current integration path where hosts manually pass
`bindingValues` or create existing HTTP/WebSocket connectors themselves.

| Surface | First-version behavior | Explicit boundary |
|---|---|---|
| Editor UI | Configure datasets, session variables, test requests, preview mapped values | Does not persist real secrets |
| Exported document | Stores dataset definitions and placeholder names | Does not store live `bindingValues` |
| Runtime helper | Host-created helper polls enabled datasets and emits merged `bindingValues` | `EditorShell` itself does not auto-network |

## Problem Frame

Runtime rendering already depends on `bindingValues`, and core already exposes HTTP polling,
WebSocket, protocol v1 parsing, and `collectRequiredBindingKeys`. The missing product capability is
author-time data source configuration: without it, every host must hard-code endpoints and mapping
logic outside the exported canvas JSON.

This feature changes the document contract by adding serializable dataset definitions. That makes it
cross-cutting: core schema and codec, headless document state, Vue store/history, Vue UI, public
exports, React controller preservation, playground examples, and integration docs all need to agree.

## Requirements Trace

- R1. Add a global data source entry from the top toolbar, opening a modal or drawer.
- R2. Support multiple named HTTP datasets with enabled state, ordering, edit, duplicate, and delete.
- R3. Detect duplicate output keys across enabled datasets and present them as configuration issues;
  runtime merge may still fall back to dataset order.
- R4. Persist dataset definitions through JSON export/import.
- R5. Support GET and POST JSON request configuration: URL, query, headers, JSON body, interval, and
  timeout.
- R6. Support automatically sending current `requiredKeys` collected from the document.
- R7. Store variable placeholders in the document while keeping real variable values session-only.
- R8. Support both runtime v1 responses and structured response mapping.
- R9. Reuse v1 snapshot/patch/value semantics where applicable.
- R10. Support object-path and array-path structured mapping into `bindingValues`.
- R11. Do not support custom JavaScript transformations in the first version.
- R12. Support test request and data preview inside the editor.
- R13. Keep test-time real variable values out of persistent store and export JSON.
- R14. Show raw response, mapped `bindingValues`, errors, and key conflict hints for tests.
- R15. Keep production networking outside `EditorShell`; hosts read config and inject values.
- R16. Provide an official helper for host-created dataset connectors.
- R17. Continue using `deviceId:propertyId` as the runtime key; do not introduce a data point catalog
  or per-binding dataset selection.

## Scope Boundaries

- Do not add automatic networking props to Vue or React `EditorShell`.
- Do not introduce WebSocket datasets, data point directories, point selectors, or per-binding
  `datasetId` selection in this version.
- Do not persist token, cookie, password, or session variable values in `EditorDocument`, Pinia store
  history, React controller state, or exported JSON.
- Do not support arbitrary JavaScript, JSONata, jq, or full JSONPath filters as mapping logic.
- Do not turn the data source drawer into a generic HTTP client; PUT/PATCH/DELETE, multipart,
  redirects, cookie management, and advanced auth flows stay out of scope.

### Deferred to Separate Tasks

- React data source management UI: this plan should preserve `runtimeDatasets` through React
  controller import/export, but a React toolbar/drawer can be a later parity task.
- WebSocket dataset configuration: existing WebSocket connector remains available to hosts, but the
  new author-time data source UI is HTTP-only.
- Environment-specific host proxy policy: applications decide how to solve CORS and production auth
  injection.

## Context & Research

### Relevant Code and Patterns

- `docs/schema.md` and `docs/decisions.md` document the current schema policy: keep
  `schemaVersion=1` and carry new capabilities through optional fields when possible.
- `packages/editor-core/src/types/schema.ts` defines `EditorDocument` as `schemaVersion`, `canvas`,
  and `nodes`; this is the primary contract to extend.
- `packages/editor-core/src/utils/editorDocumentCodec.ts` is the strict JSON parser and should own
  dataset import validation.
- `packages/editor-core/src/headless/document.ts`, `packages/editor-core/src/headless/state.ts`, and
  `packages/editor-core/src/headless/history.ts` define export/apply/history snapshots for
  framework-neutral document state.
- `packages/editor/src/stores/editor/actions/document.actions.ts`,
  `packages/editor/src/stores/editor/clone.ts`, and `packages/editor/src/stores/editor/normalize.ts`
  mirror document cloning and normalization for the Vue/Pinia shell.
- `packages/editor-core/src/runtime/protocolV1.ts`,
  `packages/editor-core/src/runtime/connectors/httpPolling.ts`, and
  `packages/editor-core/src/runtime/requiredBindingKeys.ts` provide the existing runtime protocol,
  HTTP polling behavior, and key collection baseline.
- `packages/editor/src/app/components/EditorToolbar.vue` is the current home for global document
  actions such as import/export and should host the data source entry.
- `packages/editor/src/i18n/messages.ts` centralizes Vue shell copy and should receive all data
  source UI text.
- `packages/editor-react/src/controller/editorController.ts` and
  `packages/editor-react/src/__tests__/editor-controller.test.ts` should verify React import/export
  preserves the new document field even before React ships matching management UI.

### Institutional Learnings

- No `docs/solutions/` directory exists in this repository. The plan relies on local code, docs, and
  prior plan conventions.

### External References

- External research is not needed for this plan. The repo already has current local patterns for
  Vite/Vitest, strict document parsing, runtime protocol reduction, and HTTP polling; this feature is
  primarily a productized extension of those patterns.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| Add optional document-level `runtimeDatasets` under `schemaVersion=1` | Matches the documented v1 optional-field strategy and keeps old documents valid. |
| Store dataset definitions as document state, but keep test variables as UI session state | Dataset definitions are author intent; real secrets are runtime/session data and must not enter export JSON. |
| Send the same collected `requiredKeys` to every enabled dataset in the first version | Requirements choose global datasets and no per-binding dataset selection, so there is no reliable way to partition keys yet. |
| Use a restricted path syntax for structured mapping | Object/array mapping needs to be understandable and safe; filters, wildcards, and scripts are unnecessary first-version complexity. |
| Add a dataset-level runtime helper instead of overloading the existing HTTP polling connector | Existing connector is POST/v1-oriented. Dataset configuration also needs GET, query/body placement, placeholder interpolation, mapping, conflicts, and multi-dataset merge. |
| Keep React UI parity deferred but preserve document and public type parity now | The exported schema is shared. React must not drop dataset config even if Vue ships the first management UI. |

## Open Questions

### Resolved During Planning

- Schema version strategy: keep `EditorSchemaVersion = 1` and parse `runtimeDatasets` as an optional
  top-level field.
- `requiredKeys` partitioning: first version passes the same required key set to every enabled
  dataset; filtering and dataset-specific key ownership are future work.
- Placeholder syntax: use `${name}`-style variables in URL/query/headers/body strings, with missing
  variable detection before test or runtime requests.
- Mapping path syntax: use a limited path syntax for object traversal and array item fields, not full
  JSONPath.
- Runtime helper shape: create a higher-level HTTP dataset connector/orchestrator that can share
  parser/reducer utilities but does not change the existing connector API.

### Deferred to Implementation

- Exact field names and component names for dataset config: choose during implementation while
  keeping the public shape consistent and documented.
- Final drawer layout details: keep the first version dense and operational; do not add marketing or
  instructional panels.
- Exact error copy and ordering: derive from parser/helper error categories and i18n conventions.
- Whether component tests require extracting more UI logic into composables: decide based on current
  Vue test dependencies during implementation.

## Output Structure

    packages/editor-core/src/runtime/datasets/
      mapping.ts
      placeholders.ts
      httpRequest.ts
      httpDatasetConnector.ts
      conflicts.ts
    packages/editor/src/app/components/datasets/
      DataSourcesDrawer.vue
      DatasetList.vue
      DatasetRequestForm.vue
      DatasetMappingForm.vue
      DatasetTestPreview.vue
    packages/editor/src/app/composables/
      useRuntimeDatasetDrafts.ts
      useRuntimeDatasetTestSession.ts

The tree declares the intended shape. Implementation may adjust file names if a smaller split fits
the code better, but the boundaries should remain: core owns portable runtime behavior; Vue owns
editing UI and session-only test state.

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  Author["Canvas author"] --> Drawer["Data source drawer"]
  Drawer --> Store["Vue/Headless document state"]
  Store --> Export["EditorDocument JSON"]
  Export --> Host["Host app"]
  Host --> Variables["Runtime variable values"]
  Host --> Helper["HTTP dataset connector helper"]
  Helper --> Remote["HTTP datasets"]
  Remote --> Mapping["v1 parser or structured mapping"]
  Mapping --> Merge["Conflict-aware bindingValues merge"]
  Merge --> Shell["EditorShell display bindingValues prop"]
```

## Implementation Units

- [x] **Unit 1: Document Schema and Roundtrip**

**Goal:** Add serializable HTTP dataset definitions to `EditorDocument` and preserve them through
core, Vue, and headless document roundtrips.

**Requirements:** R4, R7, R13, R15, R17

**Dependencies:** None

**Files:**
- Modify: `packages/editor-core/src/types/schema.ts`
- Modify: `packages/editor-core/src/utils/editorDocumentCodec.ts`
- Modify: `packages/editor-core/src/headless/document.ts`
- Modify: `packages/editor-core/src/headless/state.ts`
- Modify: `packages/editor/src/types/schema.ts`
- Modify: `packages/editor/src/stores/editor.store.ts`
- Modify: `packages/editor/src/stores/editor/actions/document.actions.ts`
- Modify: `packages/editor/src/stores/editor/clone.ts`
- Modify: `packages/editor/src/stores/editor/normalize.ts`
- Test: `packages/editor-core/src/__tests__/editorDocumentCodec.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/document-roundtrip.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**
- Add an optional top-level dataset array to the document model with defaults that keep old JSON
  imports valid.
- Treat dataset definitions as document-affecting state: export, import, history, undo/redo, and
  apply-document should all carry the field.
- Keep session-only variable values completely outside the document model and store state.
- Preserve strict parser behavior: invalid dataset structure should return a parse error instead of
  silently accepting malformed config.

**Execution note:** Add characterization coverage for old documents without datasets before changing
the parser, then add roundtrip tests for documents with datasets.

**Patterns to follow:**
- `packages/editor-core/src/utils/editorDocumentCodec.ts`
- `packages/editor-core/src/headless/document.ts`
- `packages/editor/src/stores/editor/actions/document.actions.ts`
- `docs/decisions.md` schema v1 optional-field policy

**Test scenarios:**
- Happy path: parsing an old document with only `schemaVersion`, `canvas`, and `nodes` succeeds and
  yields an empty or absent dataset collection according to the chosen model.
- Happy path: parsing a document with two HTTP datasets preserves enabled state, order, request config,
  placeholder tokens, and mapping config.
- Error path: malformed dataset method, negative timeout, invalid mapping mode, or non-array
  dataset collection returns a precise parser error.
- Integration: headless `apply -> export -> apply -> export` preserves dataset definitions exactly.
- Integration: Vue store `applyDocument`, `exportDocument`, history checkpoint, undo, and redo include
  dataset definitions without including session variable values.

**Verification:**
- Existing documents remain importable.
- Documents with datasets roundtrip through core, Vue store, and headless history without losing data.

- [x] **Unit 2: Dataset Mapping and Request Utilities**

**Goal:** Build portable core utilities for placeholder interpolation, request assembly, response
mapping, and conflict detection.

**Requirements:** R3, R5, R6, R7, R8, R9, R10, R11, R14, R17

**Dependencies:** Unit 1 document types

**Files:**
- Create: `packages/editor-core/src/runtime/datasets/placeholders.ts`
- Create: `packages/editor-core/src/runtime/datasets/httpRequest.ts`
- Create: `packages/editor-core/src/runtime/datasets/mapping.ts`
- Create: `packages/editor-core/src/runtime/datasets/conflicts.ts`
- Modify: `packages/editor-core/src/index.ts`
- Test: `packages/editor-core/src/__tests__/runtime-datasets-mapping.test.ts`
- Test: `packages/editor-core/src/__tests__/runtime-datasets-request.test.ts`

**Approach:**
- Resolve `${name}` placeholders in URL, query values, headers, and JSON body string leaves before
  making test/runtime requests.
- Build request configuration for GET and POST JSON without changing the existing
  `createHttpPollingBindingValuesConnector` contract.
- Support v1 protocol mapping by reusing the existing parser/reducer semantics.
- Support structured object mapping from a configured object path and structured array mapping from a
  configured array path plus key/value fields.
- Provide a shared conflict detector that accepts mapped values per dataset and reports duplicate
  `deviceId:propertyId` producers.

**Patterns to follow:**
- `packages/editor-core/src/runtime/protocolV1.ts`
- `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- `packages/editor-core/src/__tests__/protocolV1.test.ts`
- `packages/editor-core/src/__tests__/requiredBindingKeys.test.ts`

**Test scenarios:**
- Happy path: v1 snapshot and patch responses map to `bindingValues` with current reducer semantics.
- Happy path: object mapping reads a configured object path and keeps string, number, boolean, and
  null values.
- Happy path: array mapping reads an array path and creates keys from item fields with runtime-safe
  values.
- Happy path: GET request assembly includes interpolated query values and optional required keys.
- Happy path: POST JSON request assembly includes interpolated body values and optional required keys.
- Edge case: empty path maps from the response root when the response shape supports it.
- Edge case: missing optional body/query/header entries are omitted rather than serialized as
  undefined.
- Error path: missing placeholder values, unresolved mapping paths, non-object object mapping targets,
  non-array array mapping targets, invalid runtime value types, and malformed v1 payloads return
  structured errors.
- Error path: duplicate keys across two enabled dataset previews are reported with dataset identity
  and key.

**Verification:**
- Mapping, interpolation, and conflict logic are deterministic and reusable by both the editor test UI
  and runtime helper.

- [x] **Unit 3: Runtime Dataset Connector Helper**

**Goal:** Provide the official host-facing helper that polls enabled HTTP datasets, maps responses,
merges values, reports errors, and emits `bindingValues`.

**Requirements:** R3, R5, R6, R8, R9, R10, R15, R16, R17

**Dependencies:** Unit 2

**Files:**
- Create: `packages/editor-core/src/runtime/datasets/httpDatasetConnector.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify: `packages/editor/src/index.ts`
- Test: `packages/editor-core/src/__tests__/runtime-datasets-connector.test.ts`
- Test: `packages/editor/src/__tests__/editor-index-export-parity.test.ts`
- Test: `packages/editor/src/__tests__/editor-thin-reexport-contract.test.ts`

**Approach:**
- Add a connector/helper API that hosts create explicitly after loading an `EditorDocument`.
- The helper should accept document datasets, runtime variable values, optional required keys, update
  callback, and error callback.
- Poll enabled datasets according to each dataset's interval and timeout, without making `EditorShell`
  responsible for lifecycle.
- Merge mapped dataset outputs in document order; use shared conflict reporting so duplicates are
  visible even when the last dataset wins.
- Preserve existing HTTP polling and WebSocket connector exports and behavior.

**Patterns to follow:**
- `packages/editor-core/src/runtime/connectors/httpPolling.ts`
- `packages/editor-core/src/__tests__/connectors-behavior.test.ts`
- `packages/editor/src/__tests__/editor-index-export-parity.test.ts`

**Test scenarios:**
- Happy path: two enabled datasets poll successfully, map values, and emit a merged `bindingValues`
  object.
- Happy path: `setKeys` or equivalent key update causes later requests to use the new required key
  list without recreating the helper.
- Edge case: disabled datasets are skipped and do not produce requests or conflicts.
- Edge case: overlapping keys emit conflict diagnostics while merged values follow dataset order.
- Error path: network failure, HTTP non-2xx, timeout, missing variable, parse failure, and mapping
  failure each call the error callback without poisoning the last good values from other datasets.
- Integration: Vue package exports the helper from the same core implementation source.

**Verification:**
- Host applications can use the new helper without changing existing `EditorShell` props.
- Existing connector tests continue to characterize the old API unchanged.

- [x] **Unit 4: Dataset Editing Actions and Public State Parity**

**Goal:** Add document-affecting dataset CRUD/reorder actions that can be used by Vue UI now and React
controller or future React UI later.

**Requirements:** R2, R3, R4, R13, R15

**Dependencies:** Unit 1

**Files:**
- Create: `packages/editor-core/src/headless/runtimeDatasets.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Create: `packages/editor/src/stores/editor/actions/runtimeDataset.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/index.ts`
- Modify: `packages/editor-react/src/controller/editorController.ts`
- Test: `packages/editor-core/src/headless/__tests__/runtime-datasets-actions.test.ts`
- Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`
- Test: `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**
- Implement headless actions for add, patch, duplicate, remove, enable/disable, and reorder dataset
  definitions.
- Route Vue store actions through core headless-style helpers where practical, matching the existing
  store/headless parity pattern.
- Mark dataset edits as document-affecting so history and React `onDocumentChange` fire consistently.
- Update React controller export/apply tests so `runtimeDatasets` is preserved, while leaving React
  management UI for a later task.

**Patterns to follow:**
- `packages/editor-core/src/headless/dataBinding.ts`
- `packages/editor-core/src/headless/runtimeStyle.ts`
- `packages/editor/src/stores/editor/actions/dataBinding.actions.ts`
- `packages/editor-react/src/controller/editorController.ts`

**Test scenarios:**
- Happy path: add dataset creates a normalized default record and checkpoints history.
- Happy path: duplicate dataset copies request/mapping config with a new id and distinguishable name.
- Happy path: reorder changes dataset order and therefore conflict/merge precedence.
- Edge case: no-op patch does not create unnecessary history entries.
- Error path: removing or patching a missing dataset id is a no-op and does not corrupt document
  state.
- Integration: React controller `onDocumentChange` fires for dataset edits and exported document keeps
  the dataset field, but runtime-only `bindingValues`, materials, and mode remain excluded.

**Verification:**
- Vue and React document state APIs can preserve datasets consistently before the Vue UI is wired.

- [x] **Unit 5: Vue Data Source Drawer and Test Preview**

**Goal:** Add the author-facing Vue UI for managing HTTP datasets from the toolbar, including
session-only variables, test requests, response preview, and conflict display.

**Requirements:** R1, R2, R3, R5, R6, R7, R8, R10, R11, R12, R13, R14

**Dependencies:** Units 2 and 4

**Files:**
- Create: `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`
- Create: `packages/editor/src/app/components/datasets/DatasetList.vue`
- Create: `packages/editor/src/app/components/datasets/DatasetRequestForm.vue`
- Create: `packages/editor/src/app/components/datasets/DatasetMappingForm.vue`
- Create: `packages/editor/src/app/components/datasets/DatasetTestPreview.vue`
- Create: `packages/editor/src/app/composables/useRuntimeDatasetDrafts.ts`
- Create: `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts`
- Modify: `packages/editor/src/app/components/EditorToolbar.vue`
- Modify: `packages/editor/src/app/EditorShell.vue`
- Modify: `packages/editor/src/i18n/messages.ts`
- Modify: `packages/editor/src/types/ui.ts`
- Test: `packages/editor/src/__tests__/runtime-dataset-drafts.test.ts`
- Test: `packages/editor/src/__tests__/runtime-dataset-test-session.test.ts`

**Approach:**
- Add a toolbar button visible in editable modes that opens a right-side drawer or modal for global
  data source management.
- Use draft/commit behavior consistent with existing property panels, so partially edited fields do
  not create noisy history entries.
- Keep session variable values in component/composable state, not Pinia document state.
- Use core request/mapping utilities for test requests and preview, so editor test behavior matches
  runtime helper behavior.
- Show raw response, mapped values, structured errors, and duplicate key warnings in the drawer.
- Keep controls dense and operational; avoid explanatory landing content inside the editor.

**Patterns to follow:**
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor/src/app/components/panels/node/DataBindingsPanel.vue`
- `packages/editor/src/app/composables/useDataBindingDrafts.ts`
- `packages/editor/src/app/editorUiClassNames.ts`
- `packages/editor/src/i18n/messages.ts`

**Test scenarios:**
- Happy path: draft changes commit to store actions on blur or explicit save and preserve dataset
  order.
- Happy path: session variable values are available to test requests but absent from exported
  document state.
- Happy path: v1, object mapping, and array mapping test previews show mapped `bindingValues`.
- Edge case: empty datasets render an actionable empty state without blocking import/export.
- Edge case: disabled datasets remain editable but do not participate in preview conflict checks unless
  explicitly tested.
- Error path: missing variables, invalid JSON body, unsupported response shape, request timeout, and
  HTTP error are shown without closing the drawer.
- Integration: toolbar opens/closes the drawer without affecting selection, active tool, canvas zoom,
  or import/export flow.

**Verification:**
- A canvas author can configure two datasets, test each one, see conflicts, and export a JSON file
  without leaking variable values.

- [x] **Unit 6: Docs, Examples, and Compatibility Closeout**

**Goal:** Update public documentation, examples, and compatibility tests so dataset configuration is
discoverable and existing integration boundaries remain clear.

**Requirements:** R4, R15, R16 plus all success criteria

**Dependencies:** Units 1-5

**Files:**
- Modify: `docs/schema.md`
- Modify: `docs/data-protocol.md`
- Modify: `docs/integration.md`
- Modify: `docs/integration-react.md`
- Modify: `docs/architecture.md`
- Modify: `docs/README.md`
- Modify: `packages/editor-core/README.md`
- Modify: `packages/editor/README.md`
- Modify: `apps/playground/src/App.vue`
- Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Test: `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- Test: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`

**Approach:**
- Update schema docs to explain `runtimeDatasets`, optional schemaVersion 1 extension behavior, and
  why real runtime values remain outside the document.
- Update data protocol docs: the previous “do not modify `EditorDocument` schema” boundary should be
  reframed as “`bindingValues` values remain runtime-only; dataset definitions may be document
  authoring metadata.”
- Add Vue and React host snippets showing how to load a document, inject variables, create the
  dataset helper, collect required keys, and pass merged `bindingValues` to display mode.
- Add a playground sample or visible control path that demonstrates a configured dataset with
  placeholder variables and mapping preview.
- Confirm public exports include new core types/helpers through core, Vue, and React packages where
  appropriate.

**Patterns to follow:**
- `docs/integration.md`
- `docs/data-protocol.md`
- `docs/examples/react-core/runtime-connectors.ts`
- `apps/playground/src/App.vue`

**Test scenarios:**
- Happy path: public API export tests confirm new dataset types/helpers are exported from core and
  reachable through Vue package compatibility exports.
- Happy path: React public API tests confirm shared document types include the dataset field and React
  controller does not drop it.
- Integration: playground sample document can include dataset definitions while existing manual
  `bindingValues` controls still work.
- Error path: docs and examples distinguish missing runtime variables from parser errors so hosts know
  where to handle each failure.

**Verification:**
- Documentation no longer contradicts the new author-time dataset configuration model.
- Existing manual runtime integrations remain documented and compatible.

## System-Wide Impact

```mermaid
flowchart TB
  Schema["Core schema + codec"] --> Headless["Headless document state"]
  Schema --> Helper["Runtime dataset helper"]
  Headless --> VueStore["Vue Pinia store/history"]
  Headless --> ReactController["React controller"]
  VueStore --> VueUI["Vue data source drawer"]
  Helper --> Host["Host app bindingValues"]
  VueUI --> TestPreview["Session-only test preview"]
```

- **Interaction graph:** The change touches document parsing, headless export/apply, Vue store
  history, React controller export/apply, runtime helper exports, and Vue toolbar UI. Stage rendering
  should remain unchanged because it still consumes only `bindingValues`.
- **Error propagation:** Parser errors should surface during JSON import. Test request and helper
  errors should flow through structured dataset error objects to UI or host callbacks. `EditorShell`
  should not swallow or own network errors.
- **State lifecycle risks:** Dataset definitions are durable document state; test variables are
  ephemeral UI state. History snapshots should include datasets but never session variables.
- **API surface parity:** Core is the source of truth for types/helpers. Vue should thin-export core
  runtime helpers. React should preserve dataset fields through controller state even before matching
  management UI exists.
- **Integration coverage:** Unit tests cover codec, mapping, connector, and state parity. Manual
  playground smoke should cover drawer ergonomics, test preview, export/import, and display injection.
- **Unchanged invariants:** `bindingValues` values do not enter `EditorDocument`; `EditorShell` does
  not auto-network; existing HTTP polling/WebSocket connectors remain compatible; `schemaVersion`
  remains `1`.

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| New document field breaks old JSON imports or downstream consumers | Make the field optional, keep `schemaVersion=1`, add old-document parser and roundtrip tests. |
| Real secrets leak through export, history, or onDocumentChange | Keep variable values out of document/store/controller state and add tests that exported documents contain placeholders only. |
| Dataset helper duplicates or destabilizes existing HTTP connector behavior | Add a separate helper and leave existing connector API/tests intact. |
| Mapping UI becomes too broad and hard to validate | Limit first version to v1, object mapping, and array mapping; no scripts or full JSONPath. |
| Duplicate key precedence confuses users | Use shared conflict detection in preview and helper diagnostics; document that dataset order is only a fallback. |
| CORS/auth failures make editor testing look broken | Surface request errors clearly and document host proxy/variable responsibilities. |
| React and Vue document state drift | Add React controller preservation tests and core type identity/public export tests. |

## Documentation / Operational Notes

- Update public docs before marking the feature complete, because the current runtime docs explicitly
  say `EditorDocument` schema is not modified and `EditorShell` does not configure networking.
- Release notes should call out that documents may now include optional dataset definitions while old
  consumers can continue ignoring unknown optional fields.
- The runtime helper should be documented as opt-in host code, not as a replacement for manual
  `bindingValues` integration.

## Sources & References

- **Origin document:** `docs/brainstorms/2026-05-06-http-datasets-requirements.md`
- Schema policy: `docs/schema.md`, `docs/decisions.md`
- Runtime protocol: `docs/data-protocol.md`, `packages/editor-core/src/runtime/protocolV1.ts`
- Existing connector: `packages/editor-core/src/runtime/connectors/httpPolling.ts`
- Required key collection: `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- Core document codec: `packages/editor-core/src/utils/editorDocumentCodec.ts`
- Headless document state: `packages/editor-core/src/headless/document.ts`
- Vue shell entry: `packages/editor/src/app/components/EditorToolbar.vue`
- React controller parity: `packages/editor-react/src/controller/editorController.ts`
