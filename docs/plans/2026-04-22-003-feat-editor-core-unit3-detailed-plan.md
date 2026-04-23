---
title: "feat: Unit 3 细化——editor 包兼容迁移到 core"
type: feat
status: completed
date: 2026-04-22
origin: docs/plans/2026-04-16-001-feat-editor-core-package-plan.md
---

# feat: Unit 3 细化——editor 包兼容迁移到 core

## Overview

基于总计划 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 的 Unit 3，本计划聚焦在 **不改变 `@ek-aiot/2d-editor` 对外使用方式** 的前提下，将 editor 包内部的 stage/types/runtime/utils 实现切换为对 `@ek-aiot/2d-editor-core` 的薄封装 re-export。目标是避免双份实现长期漂移，并为后续 headless 与 React 路线提供统一能力源。

## Problem Frame

如果 Unit 2 完成后 editor 仍保留自己的一份 stage/types/runtime/utils 实现，会出现以下问题：

- 同一能力在 `editor` 与 `editor-core` 双份维护，容易行为漂移；
- bug 修复需要双边修改，维护成本和回归风险上升；
- Unit 4/5/6 后续演进会被“先改哪一份”持续阻塞。

Unit 3 的核心不是新增功能，而是“依赖方向纠偏”：让 `@ek-aiot/2d-editor` 成为 `UI + store` 壳层，core 成为能力底座。

## Requirements Trace

- R3. `@ek-aiot/2d-editor` 现有 API 与 playground 行为保持兼容。
- R10. editor 包消费 core 的 stage/types/runtime/utils，实现边界一致且避免重复实现。
- U3-AC1. editor 包构建产物不内联 core 实现，依赖关系清晰可追踪。
- U3-AC2. editor 对外导出的类型在 assignability 上与 core 一致，不出现双份类型漂移。
- U3-AC3. `apps/playground` 不改业务代码即可完成编辑/预览/display 主链路冒烟。

## Scope Boundaries

- 不在本计划内新增 React 文档或示例（对应总计划 Unit 4）。
- 不在本计划内实现 headless state/history/clipboard/hotkeys（对应总计划 Unit 5/6）。
- 不在本计划内改变 EditorShell 组件 API、store 行为与 UI 交互语义。
- 不在本计划内调整 `types/ui` 与 i18n 体系（仍留在 editor 包壳层）。

## Context & Research

### Relevant Code and Patterns

- editor 顶层导出：`packages/editor/src/index.ts`
- editor stage 入口：`packages/editor/src/canvas/createStage.ts`
- editor runtime：`packages/editor/src/runtime/protocolV1.ts`、`packages/editor/src/runtime/protocolV1Client.ts`、`packages/editor/src/runtime/requiredBindingKeys.ts`、`packages/editor/src/runtime/connectors/httpPolling.ts`、`packages/editor/src/runtime/connectors/webSocket.ts`
- editor types：`packages/editor/src/types/schema.ts`、`packages/editor/src/types/interaction.ts`、`packages/editor/src/types/runtime.ts`
- editor utils：`packages/editor/src/utils/editorDocumentCodec.ts`、`packages/editor/src/utils/nodeTypes.ts`、`packages/editor/src/utils/render.ts`、`packages/editor/src/utils/dom.ts`
- 关键消费点：`packages/editor/src/canvas/CanvasHost.vue`、`packages/editor/src/app/EditorShell.vue`
- 包构建配置：`packages/editor/package.json`、`packages/editor/vite.config.ts`

### Institutional Learnings

- `docs/decisions.md` D4（ESM only + peerDependencies）要求 Unit 3 继续保持 external 策略，避免重复打包依赖。
- 当前 editor 内部大量代码通过本地路径引用 `types/*`、`utils/*`、`canvas/createStage`，适合“保留路径 + 文件级薄封装 re-export”策略，减少全仓 import 改动面。

### External References

- 本任务属于仓内架构收敛，不依赖外部最佳实践检索。

## Key Technical Decisions

- 决策 1：采用“文件级薄封装 re-export”，保留 editor 现有文件路径，不做全仓 import 改写。
- 决策 2：`packages/editor` 新增对 `@ek-aiot/2d-editor-core` 的 runtime dependency，同时在 Vite 构建中将其 external，避免打包重复。
- 决策 3：editor 顶层导出保持兼容优先，不在 Unit 3 扩展新公共 API；仅将既有 stage/types/runtime/utils 指向 core 实现。
- 决策 4：通过契约测试锁定“导出兼容 + 类型同一性 + playground 主链路不回退”三类风险。

## Open Questions

### Resolved During Planning

- Q1：是“全仓改 import 到 core”还是“本地路径薄封装”？  
  A：选择薄封装。理由：改动面小、可渐进、对 playground 与现有模块最小扰动。

- Q2：editor 是否继续维护 `types/ui`？  
  A：继续维护。`types/ui` 属于壳层语义，不在 core v0.1 目标边界。

### Deferred to Implementation

- Q3：`@ek-aiot/2d-editor-core` 在 editor 包中使用 `workspace:*` 还是固定 semver 范围？  
  Deferred 原因：涉及发布节奏与版本策略，应结合实际发包窗口决定。

- Q4：兼容测试放在 editor 包内还是根级统一测试目录？  
  Deferred 原因：属于测试工程组织选择，不影响 Unit 3 的架构方向。

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart LR
  UI["EditorShell + Pinia Store (editor)"]
  Bridge["CanvasHost / app composables (editor)"]
  LocalPaths["editor 本地路径模块\n(types/runtime/utils/createStage)"]
  Core["@ek-aiot/2d-editor-core"]
  Dist["@ek-aiot/2d-editor dist (external core)"]

  UI --> Bridge
  Bridge --> LocalPaths
  LocalPaths -->|"thin re-export"| Core
  UI -->|"index.ts 兼容导出"| Dist
  Dist -. "运行时依赖" .-> Core
```

## Implementation Units

- [x] **Unit 3.1: 兼容迁移基线与验证入口**

**Goal:** 在迁移前先建立“兼容性基线”，确保后续每步改造都可被验证，不靠人工记忆判断是否回归。

**Requirements:** R3, U3-AC2, U3-AC3

**Dependencies:** 总计划 Unit 2 已完成且 core 导出稳定

**Files:**
- Modify: `packages/editor/package.json`
- Create: `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- Create: `packages/editor/src/__tests__/editor-core-type-identity.test.ts`
- Create: `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`

**Approach:**
- 为 editor 包增加最小兼容测试入口，覆盖“顶层导出不破坏”和“关键类型同一性”。
- playground 侧增加主链路 smoke 用例（编辑/预览/display），用于兜底行为回归。
- 测试优先聚焦契约，不在 Unit 3 扩展新功能测试。

**Patterns to follow:**
- `apps/playground/src/App.vue`（现有联调用例入口）
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（Unit 3 验证标准）

**Test scenarios:**
- Happy path: editor 顶层既有导出（EditorShell/store/runtime/types）保持可用。
- Edge case: `EditorDocument`、`NodeInstance`、`BindingValues` 等类型与 core 版本可相互赋值，不出现双份定义冲突。
- Integration: playground 在不改页面业务代码时可正常初始化画布并完成基础编辑交互。

**Verification:**
- 迁移前后同一套兼容测试可重复执行，且结果可对比。

- [x] **Unit 3.2: 包依赖与打包边界切换**

**Goal:** 明确 editor -> core 的包依赖关系，并确保构建产物不把 core 再打进 editor。

**Requirements:** R3, R10, U3-AC1

**Dependencies:** Unit 3.1

**Files:**
- Modify: `packages/editor/package.json`
- Modify: `packages/editor/vite.config.ts`
- Test: `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`

**Approach:**
- editor 包新增 `@ek-aiot/2d-editor-core` 依赖（发布可解析）。
- Vite external 加入 core 包名，保证 editor dist 保持轻量且单一能力来源。
- 通过产物/导入行为测试防止“本地开发正常、发包后重复打包”问题。

**Patterns to follow:**
- `packages/editor/vite.config.ts`（现有 external 配置方式）
- `docs/decisions.md`（D4）

**Test scenarios:**
- Happy path: editor build 产物中保留对 `@ek-aiot/2d-editor-core` 的外部导入引用。
- Edge case: core 依赖存在时，editor 仍维持 `vue/pinia/konva` 的 peer 模型不变化。
- Error path: 若 external 漏配导致 core 被打入产物，应在打包校验测试中显式失败。

**Verification:**
- editor 包依赖图清晰：UI 壳层依赖 core，且构建层面未重复打包。

- [x] **Unit 3.3: 本地路径薄封装 re-export（createStage/runtime/types/utils）**

**Goal:** 将 editor 现有能力模块切换为“同路径 re-export core”，在不改业务层 import 的情况下完成能力源替换。

**Requirements:** R3, R10, U3-AC2

**Dependencies:** Unit 3.2

**Files:**
- Modify: `packages/editor/src/canvas/createStage.ts`
- Modify: `packages/editor/src/runtime/protocolV1.ts`
- Modify: `packages/editor/src/runtime/protocolV1Client.ts`
- Modify: `packages/editor/src/runtime/requiredBindingKeys.ts`
- Modify: `packages/editor/src/runtime/connectors/httpPolling.ts`
- Modify: `packages/editor/src/runtime/connectors/webSocket.ts`
- Modify: `packages/editor/src/types/schema.ts`
- Modify: `packages/editor/src/types/interaction.ts`
- Modify: `packages/editor/src/types/runtime.ts`
- Modify: `packages/editor/src/utils/editorDocumentCodec.ts`
- Modify: `packages/editor/src/utils/nodeTypes.ts`
- Modify: `packages/editor/src/utils/render.ts`
- Modify: `packages/editor/src/utils/dom.ts`
- Test: `packages/editor/src/__tests__/editor-thin-reexport-contract.test.ts`

**Approach:**
- 保留文件路径与导出符号名，文件内容改为从 core 顶层入口 re-export。
- 优先处理被 `CanvasHost.vue` 与 store/actions 高频引用模块，减少中间状态不一致。
- 通过契约测试验证关键模块在 editor 路径下的行为语义与类型签名不变。

**Execution note:** 先让 re-export 契约测试失败，再逐批替换模块，降低批量迁移的回归定位成本。

**Patterns to follow:**
- `packages/editor/src/index.ts`（当前集中导出风格）
- `packages/editor/src/canvas/CanvasHost.vue`（createStage 消费路径）

**Test scenarios:**
- Happy path: `CanvasHost` 通过 `./createStage` 仍可拿到可用 `StageHandle` 并驱动 stage。
- Edge case: editor 内部多个模块同时引用 `types/*` 与 `utils/*` 时，不出现循环依赖或类型丢失。
- Error path: 若某个符号未在 core 顶层导出，应在编译期或契约测试中立即暴露。
- Integration: runtime connectors 与 protocol 在 editor 路径导入下仍能按既有错误语义运行。

**Verification:**
- editor 内部 import 路径基本不变，但底层实现已统一指向 core。

- [x] **Unit 3.4: 顶层 index 导出兼容收敛**

**Goal:** 保持 `@ek-aiot/2d-editor` 既有公共 API 不破坏，同时确保所有 core 相关导出都由 core 实现提供。

**Requirements:** R3, R10, U3-AC2

**Dependencies:** Unit 3.3

**Files:**
- Modify: `packages/editor/src/index.ts`
- Modify: `packages/editor/README.md`
- Test: `packages/editor/src/__tests__/editor-index-export-parity.test.ts`

**Approach:**
- 保留 `EditorShell`、store、`types/ui` 等 editor 壳层导出。
- runtime/types 相关导出通过本地薄封装路径间接指向 core，确保外部调用方无感。
- README 补充“editor 与 core 的职责边界”，避免下游误解导出来源。

**Patterns to follow:**
- `packages/editor/src/index.ts`（现有 API 面）
- `docs/architecture.md`（壳层 vs 引擎分层描述）

**Test scenarios:**
- Happy path: 现有基于 `@ek-aiot/2d-editor` 顶层入口的导入语句无需改动即可通过编译。
- Edge case: `types/ui` 导出保持在 editor 包，不被错误迁移到 core。
- Error path: 顶层导出遗漏或重名冲突会在导出 parity 测试中失败。
- Integration: editor 顶层 runtime 导入路径与 thin re-export 路径保持一致，不出现双源。

**Verification:**
- 顶层 API 兼容稳定，且导出实现来源已收敛到“UI/store 在 editor，能力在 core”。

- [x] **Unit 3.5: Playground 回归验证与总计划状态回写**

**Goal:** 用 playground 主链路确认兼容迁移无行为回退，并将 Unit 3 结果回写总计划。

**Requirements:** U3-AC3

**Dependencies:** Unit 3.4

**Files:**
- Test: `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`
- Modify: `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`

**Approach:**
- 按总计划定义的关键链路执行回归：编辑、预览、display、导入导出、PNG、管道绘制/编辑、文本编辑、快捷键。
- 对发现的差异按“core 行为变化 / editor 壳层变化 / 集成配置问题”分类记录。
- 验证通过后更新总计划 Unit 3 勾选状态与验收备注，确保后续 Unit 4/5 依赖可追踪。

**Patterns to follow:**
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（Unit 3 验收要求）
- `apps/playground/src/App.vue`（实际交互入口）

**Test scenarios:**
- Happy path: playground 主流程在不改业务代码时保持可用。
- Edge case: display 模式下 runtime binding values 与 visual rules 仍能正确驱动渲染。
- Integration: JSON 导入导出与 PNG 导出语义不回退，pipe/text 编辑回调仍闭环。

**Verification:**
- Unit 3 迁移完成后，playground 与对外 API 均稳定，且总计划状态同步更新。

## System-Wide Impact

- **Interaction graph:** editor 的 `CanvasHost -> createStage` 调用链将由本地实现切换到 core 实现，但调用点不变。
- **Error propagation:** runtime/protocol 的错误语义从 core 统一提供，editor 不再维护独立错误分支。
- **State lifecycle risks:** 若 createStage 回调语义漂移，可能影响 store patch 行为；需以 playground 集成回归兜底。
- **API surface parity:** 对外 `@ek-aiot/2d-editor` 顶层导出必须保持兼容，这是本单元最关键外部契约。
- **Integration coverage:** 仅靠单元测试不足以覆盖 Vue 壳层 + core 引擎联动，必须保留 playground 主链路 smoke。
- **Unchanged invariants:** EditorShell props/events、Pinia store 结构、UI 组件行为、`types/ui` 导出在 Unit 3 不应变化。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| editor 与 core 出现版本错配导致运行时失败 | 在 package 依赖策略中固化可解析版本关系，并将错配作为回归检查项 |
| external 配置遗漏导致 core 被重复打包 | 在构建配置单元加入产物 externalization 校验测试 |
| 薄封装遗漏符号导致编译或运行时断裂 | 为关键路径（createStage/runtime/types/utils/index）建立契约测试 |
| playground 仅做静态构建通过但交互回退 | 保留带交互语义的 smoke 场景（编辑/preview/display/导出） |
| 迁移期间同时改动过多文件导致定位困难 | 按单元分批迁移并维持“先测后改”的节奏 |

## Documentation / Operational Notes

- Unit 3 完成后，应在 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 勾选对应任务并记录验证结果。
- 若 Unit 3 引入了测试脚本/依赖，需同步说明在 `packages/editor/README.md` 或仓库文档中，避免 CI/本地命令认知不一致。
- 2026-04-23 验收记录：
  - `pnpm --filter @ek-aiot/2d-editor test` 通过（5 个测试文件，5 条用例）。
  - `pnpm --filter playground test` 通过（1 个 smoke 文件，1 条用例）。
  - `pnpm typecheck`、`pnpm build`、`pnpm lint` 在 workspace 级别通过。

## Sources & References

- **Origin plan:** `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- **Unit 2 detailed plan:** `docs/plans/2026-04-22-002-feat-editor-core-unit2-detailed-plan.md`
- `packages/editor/package.json`
- `packages/editor/vite.config.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/canvas/createStage.ts`
- `packages/editor/src/canvas/CanvasHost.vue`
- `packages/editor/src/runtime/protocolV1.ts`
- `packages/editor/src/runtime/protocolV1Client.ts`
- `packages/editor/src/runtime/connectors/httpPolling.ts`
- `packages/editor/src/runtime/connectors/webSocket.ts`
- `packages/editor/src/runtime/requiredBindingKeys.ts`
- `packages/editor/src/types/schema.ts`
- `packages/editor/src/types/interaction.ts`
- `packages/editor/src/types/runtime.ts`
- `packages/editor/src/utils/editorDocumentCodec.ts`
- `packages/editor/src/utils/nodeTypes.ts`
- `packages/editor/src/utils/render.ts`
- `packages/editor/src/utils/dom.ts`
- `docs/decisions.md`
