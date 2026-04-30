---
title: "feat: Add React playground"
type: feat
status: completed
date: 2026-04-29
origin: docs/brainstorms/react-core-first-requirements.md
---

# feat: Add React playground

## Overview

Add a first-class `apps/react-playground` Vite app that consumes the existing
`@ek-aiot/2d-editor-react` package from workspace source and gives maintainers a browser surface
for validating the React shell. The current `apps/playground` remains the Vue playground; the new
app should be a React-only host that proves the React package can render a complete editor without
pulling in `vue`, `pinia`, or `@ek-aiot/2d-editor`.

This plan scopes the missing closeout from the broader React shell parent plan, specifically Unit 7
(`React playground, docs, and validation`) in `docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`.
The React package itself already exists in `packages/editor-react`, so the work here is integration,
host controls, sample data, and documentation.

## Problem Frame

Today `pnpm dev` starts the Vue playground only. That is useful for `EditorShell`, but it does not
exercise `ReactEditorShell`, package style exports, React host props, React controller lifecycle, or
the React package boundary. As a result, maintainers can run unit tests for `packages/editor-react`,
but they cannot quickly open a browser and manually validate toolbar, CanvasHost, MaterialPanel,
RightSidebar, display mode, runtime values, and package CSS in a real React app.

The playground should be a thin host app, not another editor implementation. Its job is to compose
public React/core APIs, expose a compact set of host controls, and make regressions visible.

## Requirements Trace

- R1. A React-only playground exists under `apps/react-playground` and can run independently of
  `apps/playground`.
- R2. The React playground uses `@ek-aiot/2d-editor-react` and `@ek-aiot/2d-editor-core` public
  workspace entry points; it must not import Vue package internals.
- R3. Dev mode consumes source files through Vite aliases, including the React package style entry,
  so the playground works before `packages/editor-react/dist` exists.
- R4. The first screen renders the actual editor experience, not a landing page: toolbar, material
  panel, canvas, and right sidebar are visible in edit/full mode.
- R5. Host controls cover the main public React shell props currently available: `mode`, `layout`,
  `hotkeys`, `bindingValues`, `materials`, `materialMergeStrategy`, and sample document reset.
- R6. Sample data exercises meaningful flows: basic nodes, text, pipe styling/flow, data bindings,
  display-mode runtime values, and host-provided materials.
- R7. Documentation explains how to validate the React shell locally and clarifies the Vue/core/react
  playground split.
- R8. Existing Vue playground behavior and default `pnpm dev` behavior remain unchanged unless a
  separate script explicitly targets React.

## Scope Boundaries

- Do not reimplement editor UI in the app; all editor chrome must come from `ReactEditorShell`.
- Do not add `vue`, `pinia`, or `@ek-aiot/2d-editor` to the React playground dependency graph.
- Do not change `packages/editor-react` public props unless implementation discovers a blocking
  integration bug; such fixes should stay small and be covered in the React package tests.
- Do not replace `apps/playground`; it remains the Vue shell validation app.
- Do not introduce Playwright/Cypress as part of this unit. Browser smoke is manual unless the repo
  later chooses an end-to-end test framework.

### Deferred to Separate Tasks

- Pixel polish between Vue and React shells: track separately after the React playground exists.
- Automated browser regression screenshots/GIFs: add only after a browser test standard is chosen.
- npm publication validation for `@ek-aiot/2d-editor-react`: follow the existing publish validation
  plans rather than folding registry work into this playground task.

## Context & Research

### Relevant Code and Patterns

- `pnpm-workspace.yaml` already includes `apps/*`, so `apps/react-playground` will be discovered by
  workspace scripts.
- `apps/playground` is the Vue reference app: `apps/playground/package.json`,
  `apps/playground/vite.config.ts`, `apps/playground/src/App.vue`.
- `packages/editor-react/src/ReactEditorShell.tsx` is the supported React shell entry.
- `packages/editor-react/style.css` is the source CSS file; `@ek-aiot/2d-editor-react/style.css`
  resolves to `dist/style.css` only after package build, so dev aliases must account for this.
- `packages/editor-react/src/index.ts` exports controller/hooks/material helpers but does not
  re-export core enums, so playground code should import `EditorMode`, `EditorLayout`, schema types,
  and runtime types from `@ek-aiot/2d-editor-core`.
- `packages/editor-react/src/__tests__/panels-behavior.test.tsx` and
  `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx` show how current tests
  render `ReactEditorShell` and mock stage behavior.
- `docs/integration-react.md` currently focuses on core-only integration and should be updated to
  present `ReactEditorShell` as the recommended full-editor React path.

### Institutional Learnings

- No `docs/solutions/` directory exists in this repository. The plan relies on existing brainstorms,
  detailed plans, docs, and package tests.

### External References

- External research is not needed for this bounded app integration. The repo already has current Vite
  7, React 19, `@vitejs/plugin-react`, and Vitest patterns in `packages/editor-react` and
  `apps/playground`.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| Create `apps/react-playground` instead of extending `apps/playground` | Vue and React shells have different runtime dependencies and setup. Separate apps keep validation surfaces honest. |
| Keep root `pnpm dev` pointing at Vue playground and add an explicit React script | Preserves existing contributor muscle memory while making React validation discoverable. |
| Use Vite aliases for `@ek-aiot/2d-editor-react`, `@ek-aiot/2d-editor-react/style.css`, and `@ek-aiot/2d-editor-core` | The app should run against workspace source without requiring a prior package build. The CSS subpath needs an explicit alias because package exports point to `dist/style.css`. |
| Build the playground as a host control surface around `ReactEditorShell` | This validates public props and package integration instead of duplicating shell UI inside the app. |
| Use plain CSS for the React playground shell | `packages/editor-react` ships its own CSS; adding Tailwind to this app would add unnecessary coupling and obscure package style validation. |
| Add small app-level tests for host wiring and boundary checks | React package tests already cover component internals. Playground tests should verify that the host maps controls to public props and stays Vue-free. |

## Open Questions

### Resolved During Planning

- Should the React playground live inside the existing Vue playground? No. Separate `apps/react-playground`
  keeps dependency boundaries and dev aliases explicit.
- Should it import from built `dist`? No. Local dev should alias source files so contributors can edit
  packages and see changes immediately.
- Should it expose React package internals? No. The app should consume the same public entry points a
  downstream React app would use.

### Deferred to Implementation

- Exact sample node positions and colors: choose during implementation for readability in the browser,
  while preserving the required sample behaviors.
- Whether a small React package bug fix is needed for playground controls: handle only if the app
  exposes an integration blocker, and keep that change covered by package-level tests.
- Final visible text copy in the host control panel: keep concise and operational; avoid instructional
  marketing copy.

## Output Structure

    apps/react-playground/
      package.json
      index.html
      vite.config.ts
      vitest.config.ts
      tsconfig.json
      tsconfig.app.json
      tsconfig.node.json
      README.md
      src/
        main.tsx
        App.tsx
        sampleDocument.ts
        demoMaterials.ts
        style.css
        __tests__/
          app-host-wiring.test.tsx
          dependency-boundary.test.ts
          sampleDocument.test.ts

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  RootScripts["root package scripts"] --> ReactApp["apps/react-playground"]
  ReactApp --> HostControls["App host controls"]
  ReactApp --> SampleData["sampleDocument + demoMaterials"]
  HostControls --> Shell["ReactEditorShell"]
  SampleData --> Shell
  Shell --> ReactPkg["@ek-aiot/2d-editor-react source alias"]
  Shell --> CorePkg["@ek-aiot/2d-editor-core source alias"]
  ReactPkg --> CorePkg
```

## Implementation Units

- [x] **Unit 1: React playground scaffold and source aliases**

**Goal:** Create the standalone Vite React app and make it run against workspace source without
requiring a package build.

**Requirements:** R1, R2, R3, R8

**Dependencies:** None

**Files:**
- Create: `apps/react-playground/package.json`
- Create: `apps/react-playground/index.html`
- Create: `apps/react-playground/vite.config.ts`
- Create: `apps/react-playground/vitest.config.ts`
- Create: `apps/react-playground/tsconfig.json`
- Create: `apps/react-playground/tsconfig.app.json`
- Create: `apps/react-playground/tsconfig.node.json`
- Create: `apps/react-playground/src/main.tsx`
- Create: `apps/react-playground/src/style.css`
- Modify: `package.json`
- Test: `apps/react-playground/src/__tests__/dependency-boundary.test.ts`

**Approach:**
- Add app dependencies on `@ek-aiot/2d-editor-react`, `@ek-aiot/2d-editor-core`, `react`,
  `react-dom`, and `konva`; align dev dependency versions with `packages/editor-react`.
- Configure Vite with React plugin and aliases for React package source, React package style source,
  and core package source.
- Dedupe `react` and `react-dom` in Vite resolve config so the app and package share one React runtime.
- Add root scripts such as an explicit React dev target while preserving the existing Vue `dev` script.
- Keep app CSS responsible only for host layout; editor CSS comes from the React package style import.

**Patterns to follow:**
- `apps/playground/package.json`
- `apps/playground/vite.config.ts`
- `packages/editor-react/vite.config.ts`
- `packages/editor-react/vitest.config.ts`

**Test scenarios:**
- Happy path: dependency-boundary test reads `apps/react-playground/package.json` and confirms it
  depends on React/core/react-shell packages but not `vue`, `pinia`, or `@ek-aiot/2d-editor`.
- Happy path: dependency-boundary test reads `apps/react-playground/vite.config.ts` and confirms the
  React package CSS subpath is explicitly handled by the alias configuration.
- Error path: if a future edit adds Vue shell dependencies to the React playground package manifest,
  the boundary test fails.

**Verification:**
- The app is part of the workspace and can be started independently from the Vue playground.
- The app can consume package source and package CSS source without needing `packages/editor-react/dist`.

- [x] **Unit 2: Demo document, runtime values, and host materials**

**Goal:** Provide reusable sample data that exercises the editor shell in meaningful React playground
scenarios.

**Requirements:** R5, R6

**Dependencies:** Unit 1

**Files:**
- Create: `apps/react-playground/src/sampleDocument.ts`
- Create: `apps/react-playground/src/demoMaterials.ts`
- Test: `apps/react-playground/src/__tests__/sampleDocument.test.ts`

**Approach:**
- Build a sample `EditorDocument` with a fixed canvas, grid enabled, a basic shape, a text node, and
  a pipe node with flow settings.
- Include at least one bound node whose data binding keys match the playground runtime value controls.
- Include host-provided material definitions using data-URI SVG or simple render types so the
  playground can demonstrate `append` and `replace` material strategies without external assets.
- Export a small binding-values factory or preset object for display-mode validation.
- Keep sample data pure and serializable; do not reference DOM APIs, React components, or package
  internals from sample modules.

**Patterns to follow:**
- `packages/editor-core/src/types/schema.ts`
- `packages/editor-react/src/materials/index.ts`
- `apps/playground/src/App.vue` runtime binding value examples

**Test scenarios:**
- Happy path: sample document has `schemaVersion=1`, at least three representative nodes, and all
  nodes include required `visual` and `businessData` fields.
- Happy path: runtime binding presets include keys referenced by sample node data bindings and pipe
  flow settings.
- Edge case: host material sample includes a stable `type`, `name`, `category`, `thumbnail`, and
  `defaultVisual` so `materialMergeStrategy="replace"` can still render a usable material panel.
- Error path: sample document must not include non-serializable values such as functions, DOM objects,
  class instances, or Blob URLs.

**Verification:**
- Opening the playground with the sample document shows existing content immediately and display mode
  can render live binding values without the user first creating demo nodes.

- [x] **Unit 3: React playground host UI and shell wiring**

**Goal:** Compose the sample data and public React shell props into a practical validation surface.

**Requirements:** R4, R5, R6

**Dependencies:** Unit 1, Unit 2

**Files:**
- Create: `apps/react-playground/src/App.tsx`
- Modify: `apps/react-playground/src/style.css`
- Test: `apps/react-playground/src/__tests__/app-host-wiring.test.tsx`

**Approach:**
- Render `ReactEditorShell` as the primary first-screen experience inside a full-height host layout.
- Add compact host controls for mode, layout, hotkeys, binding-values enablement, runtime value inputs,
  material strategy, material preset, and resetting/reloading the sample document.
- Keep host state in React and pass it through public props: `mode`, `layout`, `hotkeys`,
  `bindingValues`, `materials`, `materialMergeStrategy`, and `initialDocument` or controller reset
  flow as appropriate.
- Use `onDocumentChange` to expose a small host-side status such as node count or last change source,
  without duplicating editor state management in the app.
- Ensure display mode with auto layout demonstrates canvas-only behavior, while explicit full layout
  demonstrates read-only sidebars.
- Keep UI copy terse and operational; avoid building an instructional landing page above the editor.

**Patterns to follow:**
- `apps/playground/src/App.vue` control surface pattern
- `packages/editor-react/src/ReactEditorShell.tsx` public props
- `packages/editor-react/src/__tests__/panels-behavior.test.tsx` render patterns

**Test scenarios:**
- Happy path: rendering `App` mounts one `ReactEditorShell` with the sample document and default edit/full
  control state.
- Happy path: changing mode control from edit to display passes display mode to the shell and updates the
  host's resolved-layout indicator.
- Happy path: toggling binding-values enablement passes populated values or an empty object to the shell.
- Happy path: changing material preset and merge strategy passes the expected materials array and strategy
  to the shell.
- Edge case: disabling hotkeys passes `hotkeys=false` without unmounting the shell.
- Integration: reset sample document returns the host to the known sample scenario and does not require a
  page reload.

**Verification:**
- Maintainers can use the browser to validate React toolbar, material panel, canvas interactions, right
  sidebar, mode/layout transitions, runtime values, and host material strategies.

- [x] **Unit 4: Documentation and validation notes**

**Goal:** Make the React playground discoverable and document what it proves.

**Requirements:** R7, R8

**Dependencies:** Units 1-3

**Files:**
- Create: `apps/react-playground/README.md`
- Modify: `README.md`
- Modify: `docs/README.md`
- Modify: `docs/project-structure.md`
- Modify: `docs/integration-react.md`
- Modify: `packages/editor-react/README.md`

**Approach:**
- Document that the default `pnpm dev` remains the Vue playground and that React validation has its own
  explicit workspace command.
- Update React integration docs to recommend `@ek-aiot/2d-editor-react` for full editor UX, while keeping
  the core-only CanvasHost examples as advanced/custom-shell guidance.
- Add a concise manual smoke checklist for the React playground: render, drag material, select/edit node,
  edit pipe, switch display mode, change binding values, import/export JSON, export PNG.
- Keep docs clear that the React playground validates the React shell package, not the Vue shell or npm
  publication pipeline.

**Patterns to follow:**
- `docs/integration-react.md`
- `packages/editor-react/README.md`
- `docs/project-structure.md`
- `apps/playground/README.md`

**Test scenarios:**
- Test expectation: none -- documentation-only changes. The boundary and host wiring tests from earlier
  units cover the executable contract this documentation describes.

**Verification:**
- A contributor can find the React playground from the root README/docs index and understand when to use
  React playground versus Vue playground.

## System-Wide Impact

- **Interaction graph:** root scripts point to separate Vue/React apps; React app imports React shell and
  core source aliases; React shell continues to own controller, stage bridge, toolbar, and panels.
- **Error propagation:** package-level import/export/PNG errors stay inside `ReactEditorShell`; the
  playground host should only display high-level host status and should not catch or rewrite package errors.
- **State lifecycle risks:** host state controls props, while editor document state remains inside the React
  shell/controller except for explicit reset or controlled callbacks; avoid creating two competing document
  sources of truth.
- **API surface parity:** if the playground needs a prop not currently public, first check whether that is a
  real React shell API gap. Do not import internal panel/controller modules as a shortcut.
- **Integration coverage:** package unit tests cover internals; playground tests cover host wiring and
  dependency boundaries; manual browser smoke covers Konva/DOM interactions.
- **Unchanged invariants:** core stays framework-free; Vue package and Vue playground remain available;
  React playground does not introduce Vue/Pinia runtime dependencies.

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Dev app accidentally imports built `dist` CSS and fails before build | Add explicit Vite alias for `@ek-aiot/2d-editor-react/style.css` to `packages/editor-react/style.css`. |
| React playground duplicates editor behavior instead of validating package behavior | Restrict app code to host controls, sample data, and public props; keep editor chrome inside `ReactEditorShell`. |
| App test becomes brittle by asserting package internals | Mock or observe only public props and host behavior; leave package internals to `packages/editor-react` tests. |
| Root workspace build becomes slower or flaky | Keep the app small, browser-first, and aligned with existing Vite/Vitest configs; no e2e framework in this task. |
| React and Vue playgrounds become confusing | Use distinct script names and docs language: Vue playground validates `@ek-aiot/2d-editor`; React playground validates `@ek-aiot/2d-editor-react`. |
| Sample document drifts from schema | Keep `sampleDocument.test.ts` asserting schema-critical fields and binding key consistency. |

## Documentation / Operational Notes

- The root README should mention three packages: core, Vue shell, and React shell.
- The docs index should list both integration paths: Vue full shell, React full shell, and core-only advanced
  usage.
- The React playground README should include the manual validation matrix, especially flows that jsdom cannot
  prove: drag/drop, Konva selection/transform, text editing overlay, pipe drawing/editing, and PNG export.

## Sources & References

- Origin document: `docs/brainstorms/react-core-first-requirements.md`
- Parent plan: `docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- React shell package: `packages/editor-react/src/ReactEditorShell.tsx`
- React package public API: `packages/editor-react/src/index.ts`
- React package tests: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`,
  `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`
- Vue playground reference: `apps/playground/src/App.vue`, `apps/playground/vite.config.ts`
- React integration docs: `docs/integration-react.md`
