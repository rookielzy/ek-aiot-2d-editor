---
title: "feat: Detail agent tool core package unit"
type: feat
status: completed
date: 2026-05-18
origin: docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md
---

# feat: Detail agent tool core package unit

## Summary

本文档细化父计划 Unit 1：新增 `packages/editor-agent`，把 Agent 所需的编辑器上下文摘要、确定性校验、文档 diff 和工具目录先做成模型无关、UI 无关、可测试的共享核心包。该包只依赖 `@ek-aiot/2d-editor-core`，为后续 playground AI SDK runtime、Vue/React Agent 面板和 MCP server 提供同一套领域语义。

---

## Problem Frame

父计划已经确认缺口不是“接一个聊天框”，而是缺少稳定的 Agent action surface。当前 Unit 1 同时承担 package scaffold、context、validation、diff 和 tool schema 基础，若不再拆细，后续实现容易把模型 runtime、UI 状态、live apply 和纯领域分析混在一起。

Unit 1 的关键目标是先形成一个可复用的只读/提案前置核心：Agent 可以安全理解 `EditorDocument`、选中态、物料、数据源定义和绑定 key，并产出结构化问题与候选文档 diff；但它不能直接持有 Vue/React/Konva/Pinia/AI SDK/MCP runtime，也不能把 `bindingValues` 或真实变量值写进文档、日志或工具输出。

---

## Parent Unit Analysis

- 父计划 Unit 1 的文件列表过于粗：`types`、context、validation、diff 和 `createEditorAgentTools` 实际上会形成多个公共契约，必须分层测试，否则后续 UI/MCP 适配会依赖不稳定的 shape。
- 父计划把 R4 纳入 Unit 1，但 `packages/editor-agent` 没有 live store/controller，因此本单元应只定义“写入必须经由外部 apply boundary”的提案/审批契约，不实现 live mutation。真正应用变更归父计划 Unit 3/4 的 Vue/React store/controller 集成。
- 父计划提到 runtime dataset key 冲突，但 `EditorDocument.runtimeDatasets` 只保存数据源配置，不保存映射后的运行时值；因此冲突检测需要支持可选的 host/test-session mapped values 输入，不能假设文档自身能推出所有 dataset 输出 key。
- 父计划要求工具 schema MCP-compatible from day one。Unit 1 应先定义 provider-neutral tool catalog metadata、输入输出类型、风险等级和 approval policy；AI SDK zod schemas 或 MCP SDK adapter 应在后续 runtime/server 单元中从这些契约映射出来，避免本包直接依赖模型生态。
- 当前仓库已经有 core/headless/runtime 的强边界和测试习惯，Unit 1 应复用 `collectRequiredBindingKeys`、`findRuntimeDatasetKeyConflicts`、document normalize/codec 行为，而不是复制一套 schema 解释器。

---

## Requirements

- R1. 新增 `packages/editor-agent`，包名为 `@ek-aiot/2d-editor-agent`，作为 ESM-only workspace package 被 `packages/*` 自动发现。
- R2. `packages/editor-agent` 只依赖 `@ek-aiot/2d-editor-core`；不得依赖 Vue、React、Pinia、Konva DOM APIs、AI SDK、MCP SDK 或模型 provider SDK。
- R3. 定义稳定的 Agent 领域类型：context input/output、node/material/dataset/binding 摘要、validation issue、document diff record、tool definition、tool result 和 approval/risk metadata。
- R4. 上下文构建必须从 `EditorDocument`、可选 selected ids、可选 materials、可选 mode、可选 runtime dataset variable names、可选 host catalog 摘要中产出紧凑且可序列化的 Agent context。
- R5. 上下文和工具输出不得包含真实 `bindingValues`、`runtimeDatasetVariables` 值、token/cookie/secret header value 或其它会话敏感值。
- R6. 校验器必须覆盖父计划 MVP 的只读质检核心：空文档、缺失设备绑定、空测点、重复 binding key、无效 runtime rule、pipe flow key 问题、runtime dataset 配置/冲突问题、明显布局异常、隐藏节点仍有 active bindings。
- R7. 文档 diff 必须产出领域级摘要和结构化记录，覆盖 canvas、node、device binding、data binding、runtime visual rule、pipe flow、runtime dataset 的新增/删除/变更；默认不输出整份文档。
- R8. 工具目录必须把 read/validate/diff/proposal 前置工具拆成原子能力，并标明 mode、risk、是否需要 approval；Unit 1 不实现 live apply。
- R9. 所有行为必须可用 Vitest 单元测试验证，并纳入 package build/typecheck/test 的最小质量闸门。

**Parent trace:** 父计划 Unit 1 advances parent R1, R2, R4, R7, R8 from `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`.

---

## Scope Boundaries

- 不实现 AI SDK runtime、模型调用、prompt loop、approval UI 或 agent session state。
- 不实现 Vue/React Agent 面板、toolbar 入口、change preview UI 或 controller/store apply wiring。
- 不实现 MCP server、transport、Inspector 调试脚本或文件型 document store。
- 不实现自动生成完整组态、外部业务系统查询、设备台账同步或真实数据源联网。
- 不把 write/apply 工具做成可直接修改 live editor state 的函数；Unit 1 只提供提案、diff 和工具契约基础。
- 不新增 `EditorDocument` schema 字段，不升级 `schemaVersion`。
- 不把 root `package.json` 作为必改项；当前 `pnpm-workspace.yaml` 已覆盖 `packages/*`，根递归脚本会自动纳入新包。

### Deferred to Follow-Up Work

- AI SDK tool schema / zod adapter：父计划 Unit 2，在 playground/host runtime 中实现。
- Vue store apply + Agent panel：父计划 Unit 3。
- React controller apply + Agent panel：父计划 Unit 4。
- MCP server adapter：父计划 Unit 5。
- Agent integration docs and public package guidance：父计划 Unit 6。

---

## Context & Research

### Relevant Code and Patterns

- `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`: 父计划，定义 Agent-native 总体方向和 Unit 1 初始边界。
- `docs/architecture.md`: 明确 core 是能力源，store 只存可序列化 JSON，`bindingValues` / runtime variables / materials 输入不进入 `EditorDocument`。
- `docs/schema.md`: 定义 `EditorDocument`、`runtimeDatasets`、`businessData.dataBindings`、`runtimeStyle.visualRules`、pipe flow binding key 和敏感值边界。
- `docs/data-protocol.md`: 定义 runtime `bindingValues` 的 `deviceId:propertyId` key 规范，以及真实运行态值不进入 store/document 的边界。
- `packages/editor-core/src/types/schema.ts`: Agent context、validation 和 diff 的源类型。
- `packages/editor-core/src/headless/document.ts`: clone/normalize/export/apply 语义来源；Unit 1 不应复制 normalization 规则。
- `packages/editor-core/src/runtime/requiredBindingKeys.ts`: 聚合 data bindings、runtime rules 和 pipe flow keys 的既有实现。
- `packages/editor-core/src/runtime/datasets/conflicts.ts`: 多 dataset mapped values 冲突检测的既有实现。
- `packages/editor-core/src/utils/editorDocumentCodec.ts`: 导入强校验的现有模式，可作为 invalid document 输入边界的参考。
- `packages/editor-core/src/__tests__/requiredBindingKeys.test.ts`: 绑定 key 聚合测试样例。
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`: 新包边界测试可复用的 package/vite config raw-text 检查风格。
- `packages/editor-core/package.json`, `packages/editor-core/vite.config.ts`, `packages/editor-core/tsconfig*.json`, `packages/editor-core/vitest.config.ts`: framework-free package scaffold 模式。

### Institutional Learnings

- `docs/solutions/` 当前不存在；本计划没有可引用的历史 learnings。

### External References

- 未使用外部研究。Unit 1 是本地架构拆分和纯 TypeScript 包边界设计，仓库已有足够直接模式；AI SDK/MCP 的版本和 API 选择 deferred 到父计划 Unit 2/5。

---

## Key Technical Decisions

- `packages/editor-agent` 采用 `@ek-aiot/2d-editor-agent` 包名：延续 `@ek-aiot/2d-editor-core` / `@ek-aiot/2d-editor-react` 命名体系，并明确它是 editor domain 的 Agent 工具核心。
- 只依赖 core root public API：避免从 core internal path 导入导致未来重构破坏 agent 包；若 core public export 缺少必要 helper，应先补 core export 或在 agent 内做薄适配。
- Tool catalog 使用 provider-neutral metadata：Unit 1 输出工具名称、说明、input/output type、mode、risk、approval policy 和 handler；AI SDK/MCP adapter 后续再映射到各自 schema 机制。
- Context 默认是摘要而不是全文档：`read_editor_context` 给模型紧凑 inventory；只有后续 runtime 判断确有必要时才使用 `read_editor_document` 返回完整文档。
- 校验器是 deterministic lint，不是模型判断：所有 issue 都来自可复现规则，模型只负责解释和建议，不负责决定事实是否存在。
- Dataset 冲突检测支持可选 mapped values 输入：仅靠 `runtimeDatasets` config 不足以知道最终输出 key，必须允许 host/test-session 传入 dataset preview values 后复用 core conflicts helper。
- Diff 是 domain diff，不是 raw JSON diff：优先输出 affected ids、kind、path、before/after summary、risk hint；原始 candidate document 由调用方保存或预览，不在每条 diff 里重复倾倒。
- Live apply 明确不在 Unit 1：本包可以声明 `requiresApproval: true` 的未来 apply contract，但不能持有 store/controller 或修改 live state。
- 隐私边界靠类型和测试双保险：输入类型不接受真实 `runtimeDatasetVariables` values；测试覆盖 token/header/body/template 值不应进入 context/tool output。

---

## Open Questions

### Resolved During Planning

- Unit 1 是否需要直接接 AI SDK？A：不需要。AI SDK 属于 runtime adapter，父计划已要求 core/tool package 不依赖模型 provider。
- Unit 1 是否实现 `apply_editor_patch`？A：不实现 live apply。只提供提案/diff/approval metadata，真实 apply 由 Vue/React controller/store 单元完成。
- Root `package.json` 是否必须修改？A：不是必须；workspace 已覆盖 `packages/*`，根 `pnpm -r` 脚本会自动发现新包。只有需要便利脚本时才修改 root。
- Dataset key 冲突是否能仅由 `runtimeDatasets` 配置判断？A：不能。需要可选 mapped values / preview values 输入，否则只能校验配置完整性和潜在风险。

### Deferred to Implementation

- Tool input runtime validation 的具体实现形态：可先用 TypeScript 类型 + small guards；若实现发现后续 adapter 需要 JSON Schema，可新增无 provider 依赖的 schema metadata。
- Diff 记录的最大数量和截断策略：实现时根据测试样例和 UI preview 可读性确定默认上限。
- Host device catalog 的最小 shape：Unit 1 可定义轻量摘要输入，真正目录字段由后续业务系统集成再扩展。

---

## Output Structure

    packages/editor-agent/
      package.json
      tsconfig.json
      tsconfig.build.json
      vite.config.ts
      vitest.config.ts
      src/
        index.ts
        types.ts
        context/
          buildEditorAgentContext.ts
          summarizeEditorDocument.ts
          capabilityMap.ts
        validation/
          validateEditorDocumentForAgent.ts
          diffEditorDocuments.ts
        tools/
          createEditorAgentTools.ts
          readTools.ts
          validateTools.ts
          diffTools.ts
          proposalTools.ts
        __tests__/
          test-setup.ts
          agent-package-boundary.test.ts
          agent-context.test.ts
          agent-validation.test.ts
          agent-document-diff.test.ts
          agent-tools.test.ts

---

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  Host["Vue / React / MCP / Playground host"]
  Inputs["Document + selected ids + materials + mode + safe host summaries"]
  Context["buildEditorAgentContext"]
  Validate["validateEditorDocumentForAgent"]
  Diff["diffEditorDocuments"]
  Tools["createEditorAgentTools"]
  FutureRuntime["Future AI SDK / MCP adapters"]

  Host --> Inputs
  Inputs --> Context
  Inputs --> Validate
  Inputs --> Diff
  Context --> Tools
  Validate --> Tools
  Diff --> Tools
  Tools --> FutureRuntime
```

### Tool Surface Shape

| Tool | Mode | Unit 1 behavior | Approval |
|---|---|---|---|
| `read_editor_context` | read | Return compact context summary with selected nodes, materials, datasets, required keys and capability map | No |
| `read_editor_document` | read | Return normalized full document only when host enables it | No |
| `list_nodes` | read | Return node inventory with ids, names, type, bounds, device binding and data binding summaries | No |
| `validate_editor_document` | read | Return deterministic issue list and aggregate counts | No |
| `collect_required_binding_keys` | read | Return runtime keys collected by core helper with invalid-key notes where available | No |
| `diff_editor_documents` | proposal | Compare current and candidate documents into domain diff records | No |
| `describe_change_proposal` | proposal | Bundle candidate metadata, diff summary and risk labels without applying | No live mutation; future apply requires approval |

---

## Implementation Units

### U1. Package Scaffold and Boundary Tests

**Goal:** Create `@ek-aiot/2d-editor-agent` as a framework-free, ESM-only package that the workspace can build, typecheck and test.

**Requirements:** R1, R2, R9

**Dependencies:** None

**Files:**
- Create: `packages/editor-agent/package.json`
- Create: `packages/editor-agent/tsconfig.json`
- Create: `packages/editor-agent/tsconfig.build.json`
- Create: `packages/editor-agent/vite.config.ts`
- Create: `packages/editor-agent/vitest.config.ts`
- Create: `packages/editor-agent/src/index.ts`
- Create: `packages/editor-agent/src/__tests__/test-setup.ts`
- Create: `packages/editor-agent/src/__tests__/agent-package-boundary.test.ts`
- Read: `packages/editor-core/package.json`
- Read: `packages/editor-core/vite.config.ts`
- Read: `packages/editor-core/tsconfig.json`
- Read: `packages/editor-core/tsconfig.build.json`
- Read: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Approach:**
- Mirror the core package scaffold: `type: "module"`, `files: ["dist"]`, `main/module/types` pointing at `dist`, `exports["."]`, `publishConfig.access = "public"`, `build`, `typecheck`, `test`, `prepack`.
- Add `@ek-aiot/2d-editor-core` as a workspace dependency. Do not add Vue, React, Pinia, Konva, AI SDK, MCP SDK, or provider packages.
- Use Vite library mode with `src/index.ts` as the entry, `formats: ["es"]`, `publicDir: false`, and externalize `@ek-aiot/2d-editor-core` plus Node builtins.
- Use TypeScript strict settings aligned with core. Build declarations from `src/**/*.ts` and exclude tests.
- Keep package public exports minimal at first; U2-U6 expand `src/index.ts` deliberately.

**Patterns to follow:**
- `packages/editor-core/package.json`
- `packages/editor-core/vite.config.ts`
- `packages/editor-core/tsconfig*.json`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Test scenarios:**
- Happy path: package metadata declares `@ek-aiot/2d-editor-agent`, ESM-only fields, public publish config, `files = ["dist"]`, and package scripts.
- Happy path: package dependency list includes `@ek-aiot/2d-editor-core` and no UI/model/runtime SDK dependencies.
- Happy path: Vite config externalizes core and Node builtins and does not mention Vue/React/Pinia/AI SDK/MCP SDK.
- Edge case: `src/index.ts` public API test starts with only intentional exports and fails on accidental internal path exports.

**Verification:**
- The new package participates in workspace recursive build/typecheck/test without requiring host UI or model dependencies.

---

### U2. Public Agent Domain Types

**Goal:** Define the stable serializable contracts that context, validation, diff and tool modules share.

**Requirements:** R3, R5, R8

**Dependencies:** U1

**Files:**
- Create: `packages/editor-agent/src/types.ts`
- Modify: `packages/editor-agent/src/index.ts`
- Create or extend: `packages/editor-agent/src/__tests__/agent-context.test.ts`
- Create or extend: `packages/editor-agent/src/__tests__/agent-validation.test.ts`
- Create or extend: `packages/editor-agent/src/__tests__/agent-document-diff.test.ts`
- Create or extend: `packages/editor-agent/src/__tests__/agent-tools.test.ts`
- Read: `packages/editor-core/src/types/schema.ts`
- Read: `packages/editor-core/src/types/interaction.ts`
- Read: `packages/editor-core/src/types/runtime.ts`

**Approach:**
- Import core schema/runtime/interaction types from the core public API where possible; keep agent-specific types as lightweight serializable wrappers.
- Define context input/output types:
  - document, selected ids, materials, mode
  - runtime dataset variable names only, not values
  - optional host catalog summary with device/property metadata safe for prompts
  - optional dataset mapped value previews for conflict detection, with values summarized rather than persisted in tool output
- Define issue types with stable fields: `id`, `code`, `severity`, `category`, `message`, `affected`, `evidence`, `suggestion`, `risk`.
- Define diff types with stable fields: `id`, `kind`, `path`, `affected`, `beforeSummary`, `afterSummary`, `risk`, `requiresReview`.
- Define tool types with stable fields: `name`, `description`, `mode`, `risk`, `requiresApproval`, `input`, `execute`.
- Keep type names provider-neutral; avoid AI SDK, MCP, zod, JSON-RPC, prompt or chat terminology in core contracts.

**Patterns to follow:**
- `packages/editor-core/src/types/schema.ts`
- `packages/editor-core/src/headless/selectors.ts` for compact derived state shapes.
- `packages/editor-react/src/controller/editorController.ts` for serializable snapshot typing and runtime/document separation.

**Test scenarios:**
- Happy path: public type exports can be imported from `@ek-aiot/2d-editor-agent` in a type-only test without importing UI packages.
- Happy path: tool metadata supports read/proposal/write-mode classification while Unit 1 tools only expose read/proposal handlers.
- Edge case: context input has no property that can carry arbitrary `bindingValues` or runtime variable value maps.
- Error path: package boundary test fails if `vue`, `react`, `pinia`, `ai`, `mcp` or provider-specific imports appear in `src/types.ts`.

**Verification:**
- Downstream Unit 2/3/4/5 can use the exported types without referencing internal files or framework-specific symbols.

---

### U3. Context Builder and Document Summary

**Goal:** Build compact, deterministic Agent context from editor document inputs without mutating or leaking runtime-only values.

**Requirements:** R4, R5

**Dependencies:** U2

**Files:**
- Create: `packages/editor-agent/src/context/buildEditorAgentContext.ts`
- Create: `packages/editor-agent/src/context/summarizeEditorDocument.ts`
- Create: `packages/editor-agent/src/context/capabilityMap.ts`
- Modify: `packages/editor-agent/src/index.ts`
- Test: `packages/editor-agent/src/__tests__/agent-context.test.ts`
- Read: `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- Read: `packages/editor-core/src/headless/document.ts`
- Read: `packages/editor-core/src/headless/selectors.ts`
- Read: `docs/architecture.md`
- Read: `docs/schema.md`

**Approach:**
- Use `collectRequiredBindingKeys(document)` for required runtime key inventory; do not reimplement key derivation.
- Summarize document-level facts: schema version, canvas size mode/fixed size/grid state, node counts by type, hidden node count, dataset count/enabled count, selected node count.
- Summarize nodes with prompt-safe fields: id, name, type, material resolution status, visual bounds, visible/opacity, zIndex, device binding summary, data binding count/key summaries, runtime rule count/targets, pipe flow summary.
- Summarize selected nodes by preserving selected id order and dropping ids no longer present in the document.
- Summarize materials only when supplied by host; report missing material types without treating built-in core render types as necessarily unresolved.
- Include runtime dataset variable names as names only; never include variable values or test session values.
- Build a capability map that tells later adapters which capabilities are supported by this context package and which are deferred to UI/controller units.

**Execution note:** Implement context tests before broad tool wiring, because this summary becomes the prompt-facing contract used by multiple later units.

**Patterns to follow:**
- `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- `packages/editor-core/src/headless/document.ts`
- `packages/editor-react/src/controller/editorController.ts`
- `docs/architecture.md`

**Test scenarios:**
- Happy path: seeded document with two nodes, one selected id, one enabled dataset and supplied materials returns expected node inventory, selected node summary, dataset summary and required binding keys.
- Happy path: pipe node with `flowEnabled`, `flowBindingKey` and value-mode speed binding appears in required keys and pipe flow summary.
- Edge case: selected ids containing missing node ids are reported as ignored/missing without throwing.
- Edge case: no materials supplied marks material resolution as unknown rather than missing.
- Edge case: empty document returns zero counts and guidance-ready summary rather than throwing.
- Security: context built with runtime dataset variable names such as `["tenant", "token"]` includes only names and never includes supplied values.
- Integration: `collectRequiredBindingKeys` output is reused exactly for data bindings, runtime rules and pipe keys.

**Verification:**
- A host can call `buildEditorAgentContext` with only an `EditorDocument` and receive a compact JSON-safe object suitable for a read-only Agent prompt.

---

### U4. Deterministic Agent Validation

**Goal:** Implement reusable document linting that produces structured issues for the MVP canvas audit flow.

**Requirements:** R6, R5

**Dependencies:** U2, U3

**Files:**
- Create: `packages/editor-agent/src/validation/validateEditorDocumentForAgent.ts`
- Modify: `packages/editor-agent/src/index.ts`
- Test: `packages/editor-agent/src/__tests__/agent-validation.test.ts`
- Read: `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- Read: `packages/editor-core/src/runtime/datasets/conflicts.ts`
- Read: `packages/editor-core/src/runtime/datasets/mapping.ts`
- Read: `docs/schema.md`
- Read: `docs/data-protocol.md`

**Approach:**
- Validate only facts knowable from document + safe optional inputs; do not infer business intent that requires model judgment.
- Emit stable issue codes for:
  - empty document / no nodes
  - node marked bound without valid `deviceId`
  - node has data bindings or runtime rules but no usable device id
  - blank data binding `propertyId`
  - duplicate runtime keys from data bindings/rules within the same document
  - blank runtime visual rule `propertyId`
  - visual rule with empty cases or invalid threshold range
  - obvious layout anomalies such as non-positive visual size or nodes far outside fixed-size canvas
  - hidden node with visible data bindings, runtime rules or pipe flow enabled
  - pipe flow enabled with blank or invalid protocol key
  - pipe speed value mode with missing/invalid speed key
  - enabled runtime dataset with blank URL or missing required keys param when `includeRequiredKeys` is true
  - optional mapped dataset value conflicts using `findRuntimeDatasetKeyConflicts`
  - optional unresolved material type when materials are supplied
- Normalize severity consistently: errors for invalid/misleading runtime keys, warnings for incomplete binding/config, info for empty canvas guidance.
- Include affected node ids, binding ids, rule ids or dataset ids so UI preview can jump to affected objects later.
- Redact suspicious values in evidence fields. Dataset URLs may include placeholders, but header/body/token-like values should be summarized rather than copied.

**Execution note:** Add validation as a deterministic test-first unit; issue codes become a cross-surface contract for UI and MCP adapters.

**Patterns to follow:**
- `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- `packages/editor-core/src/runtime/datasets/conflicts.ts`
- `docs/data-protocol.md`
- `packages/editor/src/i18n/messages.ts` for existing user-facing warning concepts around empty property ids.

**Test scenarios:**
- Happy path: valid document with bound node, non-empty data binding, valid runtime rule and valid pipe keys returns no error-severity issues.
- Happy path: blank binding property id on a bound node emits a binding issue with node id and binding id.
- Happy path: unbound node with data binding and runtime rule emits issues explaining that keys cannot be generated.
- Happy path: mapped values from two dataset previews producing the same key emit one conflict issue with both dataset ids.
- Edge case: empty document emits an info issue and does not throw.
- Edge case: duplicate property ids on the same device produce duplicate runtime key issue even when binding ids differ.
- Edge case: visual rule threshold with `min > max` emits invalid rule issue.
- Edge case: node with non-positive visual size or far outside a fixed-size canvas emits layout anomaly warning.
- Edge case: hidden node with active data bindings/runtime rules emits a hidden-active-binding warning.
- Error path: pipe flow key with whitespace or more than one colon emits invalid protocol key issue.
- Security: validation evidence for dataset headers/body does not include token/cookie/authorization values.

**Verification:**
- `validateEditorDocumentForAgent` can power “检查这个画布有什么问题” without model calls or live editor state.

---

### U5. Domain Document Diff

**Goal:** Provide a human-reviewable diff primitive for candidate document proposals before any live apply boundary exists.

**Requirements:** R7, R5

**Dependencies:** U2, U3

**Files:**
- Create: `packages/editor-agent/src/validation/diffEditorDocuments.ts`
- Modify: `packages/editor-agent/src/index.ts`
- Test: `packages/editor-agent/src/__tests__/agent-document-diff.test.ts`
- Read: `packages/editor-core/src/headless/document.ts`
- Read: `packages/editor-core/src/utils/editorDocumentCodec.ts`
- Read: `docs/schema.md`

**Approach:**
- Accept current and candidate `EditorDocument`; return summary counts plus ordered diff records.
- Compare top-level canvas fields, runtime dataset arrays by id, nodes by id, and nested node sections by stable sub-kind.
- For nodes, split records into add/remove/reorder/name/type/visual/deviceBinding/dataBinding/runtimeRule/pipeFlow rather than one opaque node-change blob.
- For nested arrays, match by id where possible and produce add/remove/change records with affected ids.
- Keep summaries compact: before/after values for primitive fields, counts and labels for nested records, no full document payload by default.
- Include risk labels for destructive changes: node removal, dataset removal, type change, bulk hidden/visible changes, device id changes, rule removals.
- Keep ordering deterministic so tests and UI snapshots are stable.
- Optionally accept a max record limit; if exceeded, return truncation metadata for preview UI.

**Patterns to follow:**
- `packages/editor-core/src/headless/document.ts` for normalized document semantics.
- `packages/editor-core/src/headless/equality.ts` for local equality comparison style, without exporting internal helpers unless necessary.
- `docs/schema.md` for domain section boundaries.

**Test scenarios:**
- Happy path: changing canvas background, node name and device binding returns three domain diff records with clear affected ids.
- Happy path: adding one data binding and modifying one runtime visual rule returns separate binding/rule records rather than a full-node dump.
- Happy path: adding and removing runtime datasets reports dataset id/name and enabled status summary.
- Happy path: pipe flow key and speed mode changes are reported as pipeFlow diff records.
- Edge case: identical normalized documents return empty records and zero high-risk count.
- Edge case: node reorder by `zIndex` or array position reports reorder without pretending the whole node changed.
- Edge case: removed node with bindings/rules is marked destructive/high-risk.
- Error path: candidate with duplicate node ids is reported as invalid diff input or high-risk ambiguity, not silently collapsed.

**Verification:**
- A future change preview can render diff summary and affected objects without parsing raw JSON itself.

---

### U6. Provider-Neutral Tool Catalog

**Goal:** Expose the Unit 1 capabilities as atomic tool definitions that future AI SDK and MCP adapters can wrap without duplicating editor logic.

**Requirements:** R8, R3, R5

**Dependencies:** U3, U4, U5

**Files:**
- Create: `packages/editor-agent/src/tools/createEditorAgentTools.ts`
- Create: `packages/editor-agent/src/tools/readTools.ts`
- Create: `packages/editor-agent/src/tools/validateTools.ts`
- Create: `packages/editor-agent/src/tools/diffTools.ts`
- Create: `packages/editor-agent/src/tools/proposalTools.ts`
- Modify: `packages/editor-agent/src/index.ts`
- Test: `packages/editor-agent/src/__tests__/agent-tools.test.ts`
- Read: `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`

**Approach:**
- Build `createEditorAgentTools` around injected safe suppliers:
  - current document supplier
  - optional selected ids supplier
  - optional materials supplier
  - optional mode supplier
  - optional runtime dataset variable names supplier
  - optional dataset mapped values preview supplier
- Implement read tools as pure wrappers over U3 context summary and node inventory.
- Implement validation tools as pure wrappers over U4 validation.
- Implement diff/proposal tools as pure wrappers over U5 diff and candidate metadata; they do not apply candidates.
- Mark any future-looking apply descriptor as unavailable/deferred or omit it entirely in Unit 1. Do not expose a handler that mutates state.
- Add tool metadata for `mode`, `risk`, `requiresApproval`, `returnsSensitiveData`, and `mcpCompatibleName`.
- Ensure tool results are JSON-serializable and prompt-safe by construction.

**Patterns to follow:**
- Parent plan tool categories in `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`.
- `packages/editor-react/src/controller/editorController.ts` for supplier-style access to current document/snapshot.
- `packages/editor-core/src/headless/selectors.ts` for small derived read helpers.

**Test scenarios:**
- Happy path: `read_editor_context` returns the same summary as `buildEditorAgentContext` for a seeded document.
- Happy path: `list_nodes` returns compact inventory and respects selected ids when provided.
- Happy path: `validate_editor_document` returns deterministic issues and aggregate severity counts.
- Happy path: `diff_editor_documents` compares a supplied candidate and current document without mutating either input.
- Edge case: full-document read can be disabled by options; when disabled the tool returns a clear unavailable result.
- Edge case: missing optional suppliers degrade gracefully to empty/unknown context sections.
- Security: tool results do not include raw runtime variable values or mapped runtime values when only conflict summaries are needed.
- Integration: all tool definitions have stable names, descriptions, modes, risk labels and approval metadata.

**Verification:**
- Future runtime adapters can wrap the tool catalog directly and only provide schema/transport glue.

---

### U7. Public API, README, and Unit-Level Guardrails

**Goal:** Document the package boundary and add public API tests so Unit 1 remains reusable by later units without accidental coupling.

**Requirements:** R2, R5, R8, R9

**Dependencies:** U1, U2, U3, U4, U5, U6

**Files:**
- Create: `packages/editor-agent/README.md`
- Modify: `packages/editor-agent/src/index.ts`
- Create or extend: `packages/editor-agent/src/__tests__/agent-package-boundary.test.ts`
- Create or extend: `packages/editor-agent/src/__tests__/agent-tools.test.ts`
- Read: `packages/editor-core/README.md`
- Read: `packages/editor-react/README.md`
- Read: `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`

**Approach:**
- README should state:
  - this package is model-neutral and UI-neutral
  - it does not call model providers
  - it does not mutate live editor state
  - it does not store or output runtime secrets
  - Vue/React/MCP integrations are separate layers
- Public API test should assert intended runtime exports and absence of framework/provider symbols.
- Boundary test should scan package metadata and key source imports for forbidden dependencies.
- Export only stable public functions/types from `src/index.ts`; keep internal helpers unexported unless later units need them.
- Add a small usage sketch using repo-current names, but avoid implementation code that looks like a complete AI runtime.

**Patterns to follow:**
- `packages/editor-core/README.md`
- `packages/editor-react/README.md`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`

**Test scenarios:**
- Happy path: public API exposes context builder, validator, diff function, tool factory and public types.
- Happy path: README mentions model/UI neutrality, no live mutation, and secret/runtime value boundary.
- Edge case: forbidden dependency strings or imports fail the boundary test.
- Edge case: public API does not export internal test helpers or non-contract implementation helpers.
- Security: README and examples do not show passing token values, `bindingValues`, or runtime dataset variable values into persisted context.

**Verification:**
- Unit 1 leaves a documented, test-guarded package boundary ready for parent Units 2-5.

---

## System-Wide Impact

- **Interaction graph:** Unit 1 only adds a new package. Existing Vue store, React controller, core headless actions and canvas stage behavior remain unchanged.
- **Error propagation:** Validation/diff/tool functions should return structured result objects where possible; package-level build/type errors should stay compile-time. Throwing is reserved for programmer misuse that cannot be represented as an issue/result.
- **State lifecycle risks:** No live mutation occurs in Unit 1. Candidate documents are values owned by callers; future apply units must choose controller/store history policy.
- **API surface parity:** The same context/validation/diff/tool contracts are intended for playground, Vue, React and MCP surfaces. Any later UI-only behavior should be added as adapter state, not agent-core behavior.
- **Integration coverage:** Unit tests must cover cross-layer semantics that are easy to drift: required binding keys, runtime dataset conflicts, document diff shape and privacy redaction.
- **Unchanged invariants:** `EditorDocument` excludes selection/history/clipboard, real `bindingValues`, runtime dataset variable values and material runtime inputs. Core remains AI/MCP/UI free.

---

## Risks & Dependencies

| Risk | Mitigation |
|---|---|
| Agent package accidentally imports UI/model runtime dependencies | Package metadata tests, source import boundary tests and Vite externalization checks. |
| Context output leaks runtime secrets or real values | Type boundary accepts variable names only; tests assert token/header/body-like values are redacted or absent. |
| Validation duplicates core schema normalization and drifts | Reuse core helpers for required keys/dataset conflicts and treat codec/normalize behavior as source of truth. |
| Diff becomes too noisy for preview UI | Use domain diff records, risk labels and optional truncation metadata instead of raw JSON diff by default. |
| Dataset conflict checks overpromise without runtime preview values | Make mapped values an optional input and clearly distinguish config checks from observed output conflicts. |
| Later adapters need schema formats Unit 1 did not choose | Keep tool metadata provider-neutral and defer AI SDK/MCP-specific schema mapping to adapter units. |

---

## Documentation / Operational Notes

- No runtime rollout or migration is required; this is a new package.
- Package README is part of Unit 1 because dependency and privacy boundaries are product-safety constraints, not just docs polish.
- Root docs such as `docs/integration.md` can wait for parent Unit 6, after UI/runtime integration exists.

---

## Success Criteria

- `packages/editor-agent` builds, typechecks and tests as an independent workspace package.
- The package exposes context builder, validator, diff function and tool factory through stable public exports.
- A seeded IoT editor document can be summarized, validated and diffed without importing Vue/React/Pinia/Konva runtime/model SDKs.
- Validation catches missing device binding, blank property id, duplicate runtime key, invalid pipe flow key and dataset conflict cases with affected ids.
- Tool outputs are JSON-serializable, deterministic and free of real `bindingValues` / runtime variable values.
- Parent Units 2-5 can wrap this package instead of reimplementing document analysis logic.

---

## Sources & References

- **Origin document:** [docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md](docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md)
- Related architecture: `docs/architecture.md`
- Related schema docs: `docs/schema.md`
- Related runtime protocol docs: `docs/data-protocol.md`
- Related package patterns: `packages/editor-core/package.json`, `packages/editor-core/vite.config.ts`, `packages/editor-core/tsconfig.json`, `packages/editor-core/vitest.config.ts`
- Related core helpers: `packages/editor-core/src/runtime/requiredBindingKeys.ts`, `packages/editor-core/src/runtime/datasets/conflicts.ts`, `packages/editor-core/src/headless/document.ts`, `packages/editor-core/src/utils/editorDocumentCodec.ts`
- Related tests: `packages/editor-core/src/__tests__/requiredBindingKeys.test.ts`, `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
