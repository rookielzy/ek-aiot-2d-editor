---
title: "feat: Detail React package scaffold unit"
type: feat
status: active
date: 2026-04-28
origin: docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md
---

# feat: Detail React package scaffold unit

## Overview

本文档细化父计划 Unit 1：`React package scaffold and public contract`。目标是在不实现 controller、CanvasHost、toolbar、panels 的前提下，先让 `packages/editor-react` 作为一个可被 workspace 识别、可构建、可类型检查、可测试、可发布预览的 React 壳层包成立。

Unit 1 的交付物是“包壳和公开契约”，不是完整 React 编辑器。它应提供稳定的包名、exports、peerDependencies、TypeScript/JSX 配置、Vite library build、CSS 出口、Vitest 测试入口、边界测试和 README 骨架，为后续 Unit 3-6 提供安全落点。

## Problem Frame

父计划已经决定新增 `@ek-aiot/2d-editor-react`，避免 React 项目继续只消费 core 造成 canvas-only 体验，也避免把 Vue/Pinia 壳层包装进 React。真正开始写 controller 和 UI 前，需要先把包边界固定下来，否则后续功能单元会在 package metadata、构建 external、测试 alias、样式出口和公开 API 上反复补洞。

Unit 1 的关键问题是：怎样建立一个足够薄但正确的 React 包，使它能通过 workspace 基础质量闸门，并明确“不依赖 Vue/Pinia、不包含完整功能实现、只声明未来 React shell 的公共入口”。

## Requirements Trace

- R1. 新增 `packages/editor-react`，包名为 `@ek-aiot/2d-editor-react`，并被现有 `pnpm-workspace.yaml` 的 `packages/*` 自动纳入 workspace。
- R2. React 包 package metadata 明确 public ESM-only library 形态，包含 JS/types/style exports、`files = ["dist"]`、`publishConfig.access = "public"`。
- R3. React 包依赖边界清晰：`react`、`react-dom`、`konva` 为 peerDependencies，`@ek-aiot/2d-editor-core` 为 workspace dependency；不得依赖 `vue` / `pinia`。
- R4. React 包提供 TypeScript strict + JSX 配置，能生成 `.d.ts`，并与仓库 `pnpm -r typecheck` / `pnpm -r build` 约定兼容。
- R5. React 包 Vite library build external 掉 React、React DOM、Konva、core 和 Node builtins，不把这些运行时重复打入 bundle。
- R6. React 包建立最小 public API 与 CSS 出口，允许后续 units 在不改包形态的前提下补 `ReactEditorShell`、controller、hooks 和组件。
- R7. React 包包含 public API 与 externalization 边界测试，防止未来误引入 Vue/Pinia、漏 external、或导出路径漂移。
- R8. README 和文档说明 Unit 1 只是 scaffold，不代表 React full shell 已可用。

## Scope Boundaries

- 不实现 editor controller、React context、CanvasHost、toolbar、hotkeys、clipboard、sidebars、panels 或 playground。
- 不下沉 Pinia actions 到 core；这是父计划 Unit 2。
- 不发布 npm 包；Unit 1 只保证本地包形态和发布前置 metadata 合理。
- 不升级全仓库 Vite/Vitest/TypeScript 主版本；如发现最新版本与现有仓库版本不同，默认记录并继续沿用仓库当前版本。
- 不引入 Tailwind 扫描要求；React 包样式出口先采用包内 CSS artifact，后续 UI 单元再补具体样式。

### Deferred to Separate Tasks

- React controller/hooks：父计划 Unit 3。
- React CanvasHost bridge：父计划 Unit 4。
- Toolbar/hotkeys/export：父计划 Unit 5。
- Material/right sidebar panels：父计划 Unit 6。
- React playground 和完整文档：父计划 Unit 7。
- npm 发布计划：后续基于实际完成版本另开发布计划。

## Context & Research

### Relevant Code and Patterns

- 父计划：`docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Origin requirements：`docs/brainstorms/react-core-first-requirements.md`
- Workspace 包发现：`pnpm-workspace.yaml`
- 根质量闸门：`package.json`
- Vue shell package metadata：`packages/editor/package.json`
- Core package metadata：`packages/editor-core/package.json`
- Vue package Vite lib build：`packages/editor/vite.config.ts`
- Core package Vite lib build：`packages/editor-core/vite.config.ts`
- Vue package TS/Vitest patterns：`packages/editor/tsconfig*.json`, `packages/editor/vitest.config.ts`
- Core package TS/Vitest patterns：`packages/editor-core/tsconfig*.json`, `packages/editor-core/vitest.config.ts`
- Existing boundary tests：`packages/editor/src/__tests__/editor-bundle-externalization.test.ts`, `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- ESLint flat config：`eslint.config.mjs`

### External / Registry Notes

- Context7 is unavailable in this environment because `CONTEXT7_API_KEY` is not configured; this plan uses official docs and npm registry lookup instead.
- npm lookup on 2026-04-28: React `19.2.5`, React DOM `19.2.5`, `@types/react` `19.2.14`, `@types/react-dom` `19.2.3`, `@vitejs/plugin-react` `6.0.1`, `@testing-library/react` `16.3.2`, `@testing-library/user-event` `14.6.1`, Vite `8.0.10`, Vitest `4.1.5`, TypeScript `6.0.3`, jsdom `29.1.0`.
- 当前仓库已使用 Vite `^7.3.1`、Vitest `^4.1.5`、TypeScript `~5.9.3`、jsdom `^29.0.2`。Unit 1 不做 Vite 8 / TypeScript 6 升级。
- React official docs describe `useSyncExternalStore` as the React API for subscribing to external stores; this supports the parent plan’s controller direction but Unit 1 only prepares exports/config for it.
- Vite library mode docs emphasize `build.lib` and externalizing dependencies that should not be bundled into a library; this directly shapes the externalization test.
- Vitest docs confirm `jsdom` as a browser-like test environment and configurable include globs; this matches existing package tests.

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| 包名固定为 `@ek-aiot/2d-editor-react` | 与 core/editor 命名体系一致，并清楚表达 React shell 定位。 |
| 初始版本使用 `0.1.0` 作为本地 metadata 起点 | 这是新包首个版本；真正发布前仍需 registry preflight。 |
| React peer range 支持 React 18 和 19 | 降低 React 项目接入门槛；Unit 1 devDependencies 可用当前 React 19 做本地测试。 |
| 不升级现有 Vite/Vitest/TypeScript 主版本 | Unit 1 是新增包 scaffold，不应扩大成全仓库工具链升级。 |
| CSS source 放在 `packages/editor-react/style.css`，而不是 `src/style.css` | 跟随 `packages/editor/style.css` 的已发布样式出口模式，便于构建 `dist/style.css`。 |
| `src/index.ts` 只导出占位公共契约，不导出内部实现细节 | 后续 units 可以补真实组件；Unit 1 先锁定 export shape 和测试边界。 |
| externalization 测试读取 package/vite config 文本 | 复用已有 editor 包测试模式，低成本守住依赖边界。 |

## Open Questions

### Resolved During Planning

- Unit 1 是否需要实现 `ReactEditorShell`？A：只需要最小占位导出或 public API 契约；真实组件行为归后续 units。
- React 包是否应依赖 `@ek-aiot/2d-editor`？A：不应依赖，避免把 Vue/Pinia 壳层带进 React。
- 是否要同步升级 Vite 8 或 TypeScript 6？A：不在 Unit 1 范围内，保持现有 workspace 工具链主版本。
- CSS 源文件放哪里？A：优先使用 package root `packages/editor-react/style.css`，与 Vue package 的 style export 模式一致。

### Deferred to Implementation

- `@vitejs/plugin-react` 与当前 Vite 7 的最终兼容版本：实现时根据 peer range 和 lockfile 选择，不在计划中锁死。
- 是否增加 React Hooks ESLint 插件：如果 Unit 1 只有占位组件可暂缓；若 scaffold 已引入 hooks，则同单元补齐 root ESLint 依赖和 flat config。
- CSS 构建采用专用 `build:style` 脚本还是 Vite CSS emission：实现时以能稳定产出 `dist/style.css` 且不自动要求 JS import CSS 为准。

## Output Structure

    packages/editor-react/
      package.json
      README.md
      tsconfig.json
      tsconfig.build.json
      vite.config.ts
      vitest.config.ts
      style.css
      src/
        index.ts
        ReactEditorShell.tsx
        __tests__/
          editor-react-public-api.test.ts
          editor-react-bundle-externalization.test.ts
          test-setup.ts

Optional if the chosen CSS build path needs a separate processor:

    packages/editor-react/
      scripts/
        build-style.mjs

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  Metadata[package metadata]
  TS[TypeScript configs]
  Vite[Vite library build]
  Source[Minimal public source]
  CSS[Style source/export]
  Tests[Boundary tests]
  Workspace[Workspace gates]

  Metadata --> Vite
  Metadata --> Tests
  TS --> Source
  Source --> Vite
  CSS --> Vite
  Vite --> Workspace
  Tests --> Workspace
```

## Implementation Units

- [ ] **Unit 1.1: Package metadata and dependency boundary**

**Goal:** Create package metadata for `@ek-aiot/2d-editor-react` with the right public package identity, dependency model, scripts, exports, and publish shape.

**Requirements:** R1, R2, R3

**Dependencies:** None

**Files:**
- Create: `packages/editor-react/package.json`
- Read: `packages/editor/package.json`
- Read: `packages/editor-core/package.json`
- Read: `pnpm-workspace.yaml`
- Test: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Approach:**
- Follow `packages/editor/package.json` for ESM-only package fields: `type`, `files`, `main`, `module`, `types`, `exports`, `publishConfig`, `scripts`.
- Add `./style.css` as a public export from day one, even if CSS starts minimal.
- Set `@ek-aiot/2d-editor-core` as a workspace dependency, not a peer, matching the Vue shell package’s current dependency on core.
- Use peerDependencies for `react`, `react-dom`, and `konva`; do not list `vue` or `pinia` anywhere.
- Keep devDependencies local to `packages/editor-react` where possible; only add root devDependencies when a root-level shared tool such as ESLint config needs them.
- Include `prepack` aligned with build output so publish preview cannot skip build artifacts.

**Patterns to follow:**
- `packages/editor/package.json`
- `packages/editor-core/package.json`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`

**Test scenarios:**
- Happy path: package metadata has `name = @ek-aiot/2d-editor-react`, `type = module`, `files = ["dist"]`, JS/types/style exports, and public publish config.
- Happy path: metadata declares `react`, `react-dom`, and `konva` peerDependencies, and declares `@ek-aiot/2d-editor-core` dependency.
- Edge case: metadata must not include `vue`, `pinia`, `@ek-aiot/2d-editor`, or workspace-only source paths.
- Error path: if `./style.css` export points to a file that the build cannot produce, the scaffold is incomplete.

**Verification:**
- Package metadata can be used by workspace recursive build/test and has no Vue/Pinia dependency leakage.

- [ ] **Unit 1.2: TypeScript and JSX project configuration**

**Goal:** Add TS configs that support strict React TSX source, declaration output, Vite config typing, and root recursive typecheck.

**Requirements:** R4, R6

**Dependencies:** Unit 1.1

**Files:**
- Create: `packages/editor-react/tsconfig.json`
- Create: `packages/editor-react/tsconfig.build.json`
- Read: `packages/editor/tsconfig.json`
- Read: `packages/editor/tsconfig.app.json`
- Read: `packages/editor/tsconfig.node.json`
- Read: `packages/editor-core/tsconfig.json`
- Read: `packages/editor-core/tsconfig.build.json`

**Approach:**
- Use strict compiler options consistent with core/editor: DOM libs, bundler module resolution, `verbatimModuleSyntax`, no unused locals/parameters, and declaration build output to `dist`.
- Include `src/**/*.ts`, `src/**/*.tsx`, and package config files where appropriate.
- Configure JSX for React’s modern JSX transform without requiring every source file to import React for JSX.
- Exclude tests from declaration build.
- Decide whether a split `tsconfig.app.json` / `tsconfig.node.json` structure is necessary. For a package library, mirroring core’s simpler `tsconfig.json` + `tsconfig.build.json` is likely enough unless Vite config typing needs separation.

**Patterns to follow:**
- `packages/editor-core/tsconfig.json`
- `packages/editor-core/tsconfig.build.json`
- `packages/editor/tsconfig.app.json`

**Test scenarios:**
- Happy path: `src/index.ts` and `src/ReactEditorShell.tsx` typecheck under strict mode.
- Happy path: declaration build emits `.d.ts` for public exports and excludes tests.
- Edge case: TS config includes DOM types for React/jsdom usage without leaking test-only globals into build declarations.
- Error path: TS config should reject unused exports or accidental `any` once lint/typecheck runs.

**Verification:**
- The package can participate in workspace typecheck and later emit declarations during package build.

- [ ] **Unit 1.3: Vite library build and externalization**

**Goal:** Add Vite library build config for ESM output, CSS artifact handling, and external dependency boundaries.

**Requirements:** R2, R3, R5, R6

**Dependencies:** Unit 1.1, Unit 1.2

**Files:**
- Create: `packages/editor-react/vite.config.ts`
- Optional create: `packages/editor-react/scripts/build-style.mjs`
- Read: `packages/editor/vite.config.ts`
- Read: `packages/editor-core/vite.config.ts`
- Test: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Approach:**
- Use library mode with `packages/editor-react/src/index.ts` as the entry and ESM output named consistently with existing packages.
- Externalize `react`, `react-dom`, `react/jsx-runtime`, `react-dom/client`, `konva`, `@ek-aiot/2d-editor-core`, and Node builtins.
- Keep `publicDir: false` to match package builds.
- Decide CSS artifact strategy:
  - Preferred: package root `style.css` plus a small style build/copy path that produces `dist/style.css`, matching `packages/editor`.
  - Acceptable only if stable: Vite CSS output from a CSS import, provided it still supports explicit `./style.css` package export without forcing CSS side effects into JS consumers.
- Avoid any build config that requires Vue plugin.

**Patterns to follow:**
- `packages/editor/vite.config.ts`
- `packages/editor-core/vite.config.ts`
- Vite library mode docs on dependency externalization.

**Test scenarios:**
- Happy path: Vite config text contains every expected external package and does not contain `vue` / `pinia`.
- Happy path: build output includes an ESM JS entry and type entry compatible with package exports.
- Happy path: build output includes `dist/style.css` when style export is declared.
- Edge case: subpath imports such as `react/jsx-runtime` and `@ek-aiot/2d-editor-core/...` are externalized, not just package root ids.
- Error path: accidental inclusion of Vue plugin or Vue external entries should fail the package boundary test.

**Verification:**
- Library build shape is compatible with npm package consumption and does not duplicate host-provided dependencies.

- [ ] **Unit 1.4: Minimal public source surface**

**Goal:** Add the smallest source files needed for public API tests, declaration output, and later units to attach real implementation without changing export names.

**Requirements:** R6, R7

**Dependencies:** Unit 1.2, Unit 1.3

**Files:**
- Create: `packages/editor-react/src/index.ts`
- Create: `packages/editor-react/src/ReactEditorShell.tsx`
- Test: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`

**Approach:**
- Export a `ReactEditorShell` symbol from `src/index.ts`. It may be a documented placeholder in Unit 1, but it must be shaped so future implementation can replace internals without changing import paths.
- Export initial prop/type aliases only when they can be supported without inventing behavior. Prefer a narrow public surface over broad speculative exports.
- Re-export selected core enums/types only if the React shell API needs them immediately. Otherwise keep core imports explicit for consumers to avoid API surface inflation.
- Do not export internal test helpers or future component paths.

**Patterns to follow:**
- `packages/editor/src/index.ts`
- `packages/editor-core/src/index.ts`
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`

**Test scenarios:**
- Happy path: importing from `packages/editor-react/src/index.ts` exposes `ReactEditorShell` and any deliberately public types.
- Edge case: public API test confirms no accidental Vue/Pinia symbols are exported.
- Edge case: placeholder component does not access DOM, window, or stage at import time.
- Error path: importing the package source in a jsdom test should not require `@ek-aiot/2d-editor` or Vue runtime.

**Verification:**
- Future units can implement internals while preserving top-level import path and public symbol names.

- [ ] **Unit 1.5: Style source and package CSS export**

**Goal:** Establish the package-level CSS source and export path without designing the final React UI yet.

**Requirements:** R2, R6, R8

**Dependencies:** Unit 1.1, Unit 1.3

**Files:**
- Create: `packages/editor-react/style.css`
- Optional create: `packages/editor-react/scripts/build-style.mjs`
- Test: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Approach:**
- Start with minimal `.ek-editor-react` shell variables/reset hooks, not full toolbar/panel styling.
- Ensure the build process produces `dist/style.css` if package metadata exports `./style.css`.
- Keep CSS scoped to React shell class names so it does not collide with Vue `.ek-editor` styles.
- Do not require consumers to configure Tailwind scanning in Unit 1.
- If a future design system emerges, it can replace this CSS internals while keeping the style export stable.

**Patterns to follow:**
- `packages/editor/style.css`
- `packages/editor/scripts/build-style.mjs`
- `docs/decisions.md` D5

**Test scenarios:**
- Happy path: package metadata and build strategy agree on a stable `./style.css` export.
- Happy path: CSS selectors are scoped under a React-specific root class.
- Edge case: CSS source does not reference Vue shell class names as if they were React shell roots.
- Error path: package boundary test should fail if style export is declared but no corresponding dist artifact strategy exists.

**Verification:**
- Consumers have a predictable CSS import path before real React UI components are implemented.

- [ ] **Unit 1.6: Vitest setup and scaffold boundary tests**

**Goal:** Add test config and first tests that lock the package’s public API and dependency boundaries.

**Requirements:** R7

**Dependencies:** Unit 1.1, Unit 1.3, Unit 1.4

**Files:**
- Create: `packages/editor-react/vitest.config.ts`
- Create: `packages/editor-react/src/__tests__/test-setup.ts`
- Create: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- Create: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- Read: `packages/editor/vitest.config.ts`
- Read: `packages/editor-core/vitest.config.ts`

**Approach:**
- Use `jsdom` environment because this package will become browser/React UI code, while keeping Unit 1 tests mostly import/metadata based.
- Alias `@ek-aiot/2d-editor-core` to `packages/editor-core/src/index.ts` in tests, matching the editor package’s current source alias pattern.
- Public API test verifies top-level exports and absence of Vue/Pinia shell symbols.
- Externalization test reads package/vite config raw text, following the existing editor test pattern.
- Keep React Testing Library setup minimal; if no rendered behavior is tested in Unit 1, do not add heavy testing helpers prematurely.

**Patterns to follow:**
- `packages/editor/vitest.config.ts`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Vitest docs for `jsdom` environment and include globs.

**Test scenarios:**
- Happy path: public API test imports package source and sees only intended scaffold exports.
- Happy path: externalization test detects React, React DOM, Konva, and core boundary declarations.
- Edge case: tests should fail if `vue`, `pinia`, or `@ek-aiot/2d-editor` appears in dependencies or public exports.
- Error path: missing `@ek-aiot/2d-editor-core` alias should fail fast during tests rather than silently resolving a published package.

**Verification:**
- Unit 1 includes tests that protect the scaffold from the two highest-risk regressions: wrong exports and wrong dependency boundary.

- [ ] **Unit 1.7: README, root tooling touchpoints, and handoff notes**

**Goal:** Document the scaffold’s current status, clarify that React shell behavior lands in later units, and make any required root tooling changes explicit.

**Requirements:** R8

**Dependencies:** Units 1.1-1.6

**Files:**
- Create: `packages/editor-react/README.md`
- Optional modify: `package.json`
- Optional modify: `eslint.config.mjs`
- Optional modify: `docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`

**Approach:**
- README should include package purpose, install shape, CSS import shape, current scaffold status, dependency boundary, and links back to parent plan.
- If root `package.json` needs convenience scripts or root-level lint dependencies, keep changes minimal and justified. The default expectation is that `pnpm -r build/typecheck/test` picks up the package through workspace discovery.
- If `eslint.config.mjs` needs React-specific config, scope it to `packages/editor-react/**/*.{ts,tsx}` and avoid affecting Vue files.
- If implementation chooses root `style.css` instead of parent plan’s earlier `src/style.css`, optionally update the parent plan output tree or leave a note in this detailed plan as the authoritative Unit 1 refinement.

**Patterns to follow:**
- `packages/editor/README.md`
- `packages/editor-core/README.md`
- `docs/integration-react.md`
- `eslint.config.mjs`

**Test scenarios:**
- Happy path: README tells users that Unit 1 scaffold is not yet the full React editor and points to later units for functionality.
- Happy path: root tooling changes, if any, do not break Vue/core lint or typecheck assumptions.
- Edge case: docs should not claim toolbar/sidebar/hotkeys are implemented after Unit 1.
- Error path: adding React ESLint rules globally should be treated as incorrect if it causes Vue files to be linted under React assumptions.

**Verification:**
- A developer can inspect `packages/editor-react` and understand package purpose, current limits, and where the next implementation units attach.

## System-Wide Impact

- **Interaction graph:** This unit introduces a new workspace package but no runtime editor behavior yet. Future React runtime surfaces attach to `packages/editor-react/src/index.ts`.
- **Dependency lifecycle:** New package adds React-related dependencies and a core workspace dependency; it must not perturb core/editor package metadata.
- **Build surface:** `pnpm -r build`, `pnpm -r typecheck`, and package-level tests will include the new package once metadata and scripts exist.
- **Public API surface:** `@ek-aiot/2d-editor-react` becomes a new public contract even before npm publish; top-level exports should be intentionally small.
- **Style surface:** `./style.css` becomes a public import path and should remain stable even if CSS internals change later.
- **Unchanged invariants:** `@ek-aiot/2d-editor-core` remains Vue/Pinia-free; `@ek-aiot/2d-editor` remains the Vue shell; no schema/runtime behavior changes in Unit 1.

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Unit 1 accidentally expands into React UI implementation | Keep source surface to placeholder/public contract only; defer controller/CanvasHost/toolbar/panels to parent units. |
| New package pulls Vue/Pinia into React dependency graph | Boundary tests assert no Vue/Pinia dependencies, exports, or build plugin usage. |
| Dependency versions trigger repo-wide toolchain churn | Use existing workspace Vite/Vitest/TypeScript major versions; record latest lookup without upgrading in this unit. |
| CSS export is declared but no artifact is emitted | Unit 1.3/1.5 require an explicit `dist/style.css` strategy before scaffold is complete. |
| React peer range is too narrow for consuming projects | Use a peer range that supports React 18 and 19 unless implementation finds a concrete API requiring newer React. |
| Public placeholder API becomes misleading | README and docs state scaffold status clearly; tests verify only contract availability, not full behavior. |
| Root ESLint changes affect Vue files | Scope any React-specific lint config to `packages/editor-react/**/*.{ts,tsx}` only. |

## Documentation / Operational Notes

- This detailed plan supersedes the parent plan’s Unit 1 file list where it is more specific, especially the decision to prefer `packages/editor-react/style.css` over `packages/editor-react/src/style.css`.
- Do not mark the React shell as usable after Unit 1. The expected user-facing state is “package scaffold exists; full editor behavior lands in later units.”
- If implementation discovers that package scaffold requires a dependency upgrade, pause and split that into a separate toolchain/dependency plan rather than hiding it inside Unit 1.

## Sources & References

- Parent plan: `docs/plans/2026-04-28-002-feat-react-editor-shell-plan.md`
- Origin requirements: `docs/brainstorms/react-core-first-requirements.md`
- Package metadata patterns: `packages/editor/package.json`, `packages/editor-core/package.json`
- Build patterns: `packages/editor/vite.config.ts`, `packages/editor-core/vite.config.ts`
- TypeScript patterns: `packages/editor/tsconfig*.json`, `packages/editor-core/tsconfig*.json`
- Test patterns: `packages/editor/vitest.config.ts`, `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`, `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Style pattern: `packages/editor/style.css`, `packages/editor/scripts/build-style.mjs`
- React docs: `https://react.dev/reference/react/useSyncExternalStore`
- Vite docs: `https://vite.dev/guide/build`
- Vitest docs: `https://vitest.dev/config/environment.html`, `https://vitest.dev/config/include`
