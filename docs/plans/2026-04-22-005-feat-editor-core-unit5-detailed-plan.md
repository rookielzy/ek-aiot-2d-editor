---
title: "feat: Unit 5 细化——Headless H1（state/history/stage callbacks）"
type: feat
status: completed
date: 2026-04-22
origin: docs/plans/2026-04-16-001-feat-editor-core-package-plan.md
---

# feat: Unit 5 细化——Headless H1（state/history/stage callbacks）

## Overview

基于总计划 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 的 Unit 5，本计划聚焦在 `@ek-aiot/2d-editor-core` 内交付 Headless H1 最小闭环：可序列化 state、document 导入导出、history checkpoint/undo/redo，以及 stage callbacks 的落库动作。目标是让 React/Vue 都可复用同一套“无框架业务层”，降低后续逻辑漂移风险。

## Problem Frame

当前编辑器业务逻辑主要分散在 `packages/editor/src/stores/editor/actions/*` 与 Pinia store 内，存在两类问题：

- 逻辑复用门槛高：React 想复用时需要绕过 Pinia/Vue 绑定；
- 维护一致性风险高：Vue 与未来 React 各自维护一份 actions，容易行为漂移。

Headless H1 的价值是先把“最核心且与 stage 回调直接相关”的逻辑抽离出来，形成可独立复用的状态与动作层，为 Unit 6（clipboard/hotkeys）和后续 Vue store 复用打基础。

## Requirements Trace

- R7. 逐步将 Pinia actions 中纯业务逻辑抽成 framework-agnostic headless 能力。
- R8. headless state 必须保持可序列化，不包含 Konva/DOM 引用。
- U5-AC1. 提供可被宿主调用的 headless state + actions（不依赖 Vue/Pinia）。
- U5-AC2. stage callbacks（selection/nodesVisual/text/pipe/tool）可直接驱动 headless state 更新。
- U5-AC3. history 语义与现有实现对齐（mergeKey、merge window、max size）。
- U5-AC4. document import/export 与当前 `EditorDocument` 语义兼容。

## Scope Boundaries

- 不在本计划内实现 clipboard 与全局快捷键（对应总计划 Unit 6）。
- 不在本计划内迁移全部 store actions（如 layer/dataBinding/runtimeStyle/materials）；H1 仅覆盖最小闭环。
- 不在本计划内引入 `types/ui` 或 i18n 依赖；默认命名由宿主传入或最小 fallback。
- 不在本计划内改造 Vue UI 组件层，只交付 core 内 headless 能力。

## Context & Research

### Relevant Code and Patterns

- store 结构与状态形状：`packages/editor/src/stores/editor.store.ts`
- history 语义：`packages/editor/src/stores/editor/actions/history.actions.ts`
- selection/tool：`packages/editor/src/stores/editor/actions/selection.actions.ts`
- nodes visual patch：`packages/editor/src/stores/editor/actions/geometry.actions.ts`
- node text patch：`packages/editor/src/stores/editor/actions/node.actions.ts`
- pipe add/edit：`packages/editor/src/stores/editor/actions/pipe.actions.ts`
- document import/export：`packages/editor/src/stores/editor/actions/document.actions.ts`
- clone/normalize 工具：`packages/editor/src/stores/editor/clone.ts`、`packages/editor/src/stores/editor/normalize.ts`
- pipe 点归一化：`packages/editor/src/stores/editor/pipe.ts`
- 现有 stage callback 消费点：`packages/editor/src/canvas/CanvasHost.vue`

### Institutional Learnings

- `document.actions.ts` 和 `clone.ts` 当前使用 `toRaw`（Vue），是 headless 化的直接阻塞点，需要替换为纯 TS clone/normalize 逻辑。
- 现有 `history.actions.ts` 的 merge 语义（`HISTORY_MAX=50`、`MERGE_WINDOW_MS=800`）是用户体验敏感项，迁移时应视为兼容契约。

### External References

- 本任务基于仓内成熟逻辑抽离，不需要外部框架实践作为主要输入。

## Key Technical Decisions

- 决策 1：H1 采用“最小闭环优先”，仅抽离 stage callbacks 所需动作 + document/history，不追求一次覆盖全部 actions。
- 决策 2：headless API 以“state + pure reducer-like actions + history 控制”组织，避免绑定任意框架状态容器。
- 决策 3：保留与现有 store 接近的状态字段语义（至少包含 nodes/selection/tool/canvas/snapping/history），降低 Vue 后续接入成本。
- 决策 4：默认命名（如新管道名称）不依赖 i18n；由宿主注入或使用最小 fallback，保证 core 边界清晰。
- 决策 5：对行为敏感动作采用 characterization-first 覆盖（history merge、patchNodesVisual、pipe commit、document apply）。

## Open Questions

### Resolved During Planning

- Q1：H1 是否要包含 clipboard 状态与动作？  
  A：状态字段可预留，动作不在 H1 实现；copy/paste/delete 归 Unit 6。

- Q2：优先抽离哪些 actions？  
  A：按 stage callback 闭环优先：`setSelectedNodeIds`、`setActiveTool`、`patchNodesVisual`、`patchNodeText`、`addPipeFromWorldPoints`、`patchPipeFromWorldPoints`、`export/applyDocument`、`history`。

- Q3：document 导入导出是否继续依赖 Vue `toRaw`？  
  A：不依赖。H1 必须改为纯 TS clone/normalize 路径。

### Deferred to Implementation

- Q4：headless 对外 API 选择“命令式实例”还是“纯函数 reducer + host store”？  
  Deferred 原因：两种形态都可满足 H1，最终取决于实现可维护性与接入成本权衡。

- Q5：历史快照是否支持可插拔存储（如外部持久化）？  
  Deferred 原因：超出 H1 范围，当前仅保证内存态历史语义兼容。

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
sequenceDiagram
  participant Host as Host(App/Framework)
  participant Stage as StageHandle callbacks
  participant Headless as headless actions/state
  participant Hist as headless history

  Host->>Headless: init state / import document
  Host->>Stage: setNodes/setSelection/setTool/...
  Stage-->>Host: onNodesVisualPatch/onSelectionChange/onPipeCommit
  Host->>Headless: dispatch callback-derived action
  Headless->>Hist: checkpoint (mergeKey-aware)
  Headless-->>Host: next serializable state
  Host->>Stage: sync updated state back to stage
```

## Implementation Units

- [x] **Unit 5.1: Headless 状态模型与初始化能力**

**Goal:** 在 core 包内定义 H1 需要的可序列化状态模型、默认值与状态创建入口。

**Requirements:** R8, U5-AC1

**Dependencies:** 总计划 Unit 2 完成

**Files:**
- Create: `packages/editor-core/src/headless/state.ts`
- Create: `packages/editor-core/src/headless/index.ts`
- Test: `packages/editor-core/src/headless/__tests__/state-init.test.ts`

**Approach:**
- 定义 headless state（最小闭环字段）并保证 JSON 可序列化。
- 提供初始化入口（空状态、可选初始 document、可选配置）。
- 明确 H1 边界：不放 Konva/DOM 引用，不放 Vue 响应式对象。

**Patterns to follow:**
- `packages/editor/src/stores/editor.store.ts`
- `packages/editor/src/stores/editor/factories.ts`

**Test scenarios:**
- Happy path: 创建默认 state 时字段完整且可序列化。
- Edge case: 传入部分初始值时，未提供字段可按默认值补齐。
- Error path: 非法初始值（非 finite 数值、非法结构）不会污染最终 state。

**Verification:**
- headless 状态模型稳定可初始化，且不依赖任何框架运行时。

- [x] **Unit 5.2: Document 导入导出与纯 TS clone/normalize**

**Goal:** 把 document import/export 语义迁移到 headless，并去除 Vue `toRaw` 依赖。

**Requirements:** R8, U5-AC4

**Dependencies:** Unit 5.1

**Files:**
- Create: `packages/editor-core/src/headless/document.ts`
- Test: `packages/editor-core/src/headless/__tests__/document-roundtrip.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/document-normalize.test.ts`

**Approach:**
- 迁移 `exportDocument/applyDocument` 逻辑，保留当前 schema 兼容语义。
- 将 clone/normalize 关键逻辑转为纯 TS 实现，避免 `vue` 依赖链。
- `applyDocument` 后保持 selection 清空等现有行为一致。

**Execution note:** 先写 roundtrip 与 normalize 的 characterization 用例，再替换 clone/document 内核。

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/document.actions.ts`
- `packages/editor/src/stores/editor/clone.ts`
- `packages/editor/src/stores/editor/normalize.ts`

**Test scenarios:**
- Happy path: `export -> apply -> export` 可得到结构稳定且语义等价的文档。
- Edge case: 文档包含 pipe geometry/runtimeStyle/dataBindings 时可被正确 clone 与 normalize。
- Error path: 非法字段值在 apply 时按既有规则归一化（而不是直接崩溃或污染状态）。
- Integration: apply 后 selection 清空、nodes/canvas 更新与现有 store 语义一致。

**Verification:**
- headless document 能独立工作且无 Vue 依赖残留。

- [x] **Unit 5.3: History 引擎（checkpoint/undo/redo）**

**Goal:** 在 headless 内实现与当前编辑器一致的历史管理语义。

**Requirements:** U5-AC3, U5-AC4

**Dependencies:** Unit 5.2

**Files:**
- Create: `packages/editor-core/src/headless/history.ts`
- Test: `packages/editor-core/src/headless/__tests__/history-merge-window.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/history-undo-redo.test.ts`

**Approach:**
- 实现 checkpoint（mergeKey + merge window + max size）与 undo/redo。
- 历史快照基于 `EditorDocument` 导出结果，确保可序列化。
- 对齐现有 `resetHistoryMergeMeta` 与 future 清空语义。

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/history.actions.ts`
- `packages/editor/src/stores/editor/constants.ts`

**Test scenarios:**
- Happy path: 连续操作可正确生成 past/future，undo/redo 后文档状态可回放。
- Edge case: 同 mergeKey 且在 merge window 内的高频操作会合并历史记录。
- Error path: 在无 past 或无 future 时调用 undo/redo 不应改变状态。
- Integration: history 操作与 document apply/export 配合时不产生快照污染。

**Verification:**
- history 行为与现有编辑器体验一致，且可在 headless 独立复用。

- [x] **Unit 5.4: Stage callbacks 对应动作模块（selection/nodesVisual/pipes/tool/text）**

**Goal:** 交付 H1 闭环所需动作模块，使宿主可直接把 stage callbacks 映射到 headless 更新。

**Requirements:** R7, U5-AC2

**Dependencies:** Unit 5.1, Unit 5.3

**Files:**
- Create: `packages/editor-core/src/headless/selection.ts`
- Create: `packages/editor-core/src/headless/nodesVisual.ts`
- Create: `packages/editor-core/src/headless/pipes.ts`
- Test: `packages/editor-core/src/headless/__tests__/selection-actions.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/nodes-visual-patch.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/tool-and-text-actions.test.ts`

**Approach:**
- 迁移并收敛 callback 直连动作：
  - `setSelectedNodeIds`
  - `setActiveTool`
  - `patchNodesVisual`
  - `patchNodeText`
  - `addPipeFromWorldPoints`
  - `patchPipeFromWorldPoints`
- 所有会改文档的动作走 history checkpoint（mergeKey 语义与现有一致）。
- 管道默认命名通过宿主参数注入；不依赖 `i18n/messages`。

**Execution note:** 先补 stage callback 映射行为测试，再逐个迁移动作函数，避免语义隐式变化。

**Patterns to follow:**
- `packages/editor/src/canvas/CanvasHost.vue`
- `packages/editor/src/stores/editor/actions/selection.actions.ts`
- `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- `packages/editor/src/stores/editor/actions/node.actions.ts`
- `packages/editor/src/stores/editor/actions/pipe.actions.ts`

**Test scenarios:**
- Happy path: 对应 stage callbacks 的 payload 可正确更新 headless state 并产生日志历史。
- Edge case: `patchNodesVisual` 在空 patch、非法值、重复 id 合并时行为与现有一致。
- Error path: pipe points 非法或不足两点时，add/patch 操作应被安全忽略。
- Integration: `onPipeDrawCommit` 产出的新节点可立即参与 selection 与后续 patch。

**Verification:**
- 宿主可把 stage callbacks 直接映射到 headless 动作并保持业务闭环。

- [x] **Unit 5.5: Headless H1 公共导出与最小集成契约**

**Goal:** 将 H1 能力通过 core 顶层导出，并提供最小集成契约验证，支撑 React/Vue 双端接入。

**Requirements:** U5-AC1, U5-AC2, U5-AC3, U5-AC4

**Dependencies:** Unit 5.2, Unit 5.3, Unit 5.4

**Files:**
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-public-api.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`
- Modify: `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`

**Approach:**
- 对外导出 H1 所需 state/actions/history/document API。
- 补最小集成测试：模拟 stage callbacks -> headless actions -> next state -> stage setters 的桥接流程。
- 完成后回写总计划 Unit 5 状态与验收结论。

**Patterns to follow:**
- `packages/editor-core/src/index.ts`（现有 core 顶层导出聚合方式）
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（Unit 5 验收要求）

**Test scenarios:**
- Happy path: 宿主可从 core 顶层入口获取 headless H1 API 并完成最小闭环。
- Edge case: 连续拖拽高频 patch 时，history merge 不会产生过量历史记录。
- Integration: callbacks 桥接链路可完成“回调落库 -> 状态回推 stage”的单次循环。
- Error path: 未知 node id/pipe id 的动作调用不会破坏当前状态。

**Verification:**
- H1 能力正式可导出、可集成、可回归验证，并与总计划状态一致。

## System-Wide Impact

- **Interaction graph:** 业务动作从 `editor` Pinia actions 向 `editor-core/headless` 集中，后续 Vue/React 都可复用同一逻辑源。
- **Error propagation:** stage callback payload 的容错逻辑将成为共享契约，错误处理需要稳定且可预测。
- **State lifecycle risks:** history 快照、document apply、pipe patch 三者耦合度高，若迁移不当会导致撤销链路异常。
- **API surface parity:** headless API 一旦暴露即成为外部契约，需谨慎控制 H1 导出范围。
- **Integration coverage:** 除纯单测外，必须保留 callback->state->stage 的最小集成测试，验证跨层闭环。
- **Unchanged invariants:** H1 不应引入 UI 主题/i18n/materials/dnd 依赖，不改变现有 editor UI 层行为定义。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| 抽离后 history 语义与当前实现偏离 | 对 merge window、undo/redo 建立 characterization 测试并对齐常量语义 |
| document clone/normalize 从 Vue 迁移到纯 TS 时行为漂移 | roundtrip + normalize 双套测试覆盖复杂节点结构 |
| stage callback 动作遗漏导致集成链路断裂 | 以 `CanvasHost.vue` 现有回调集合为基线，逐项建立映射测试 |
| 提前引入 Unit 6 范围（clipboard/hotkeys）导致范围膨胀 | 在 H1 明确只做最小闭环，clipboard/hotkeys 严格延后 |
| API 过早暴露过多能力导致后续难演进 | H1 仅导出必要能力，剩余动作后续按阶段扩展 |

## Documentation / Operational Notes

- Unit 5 完成后需在总计划中勾选并注明“已覆盖的 headless 动作清单”与“仍 deferred 的动作清单”。
- 若 H1 的公共 API 命名与总计划存在偏差，应在同一提交中更新相关计划文档，避免执行认知分叉。
- 2026-04-23 验收记录：
  - Headless H1 能力已落地：`state`、`document`、`history`、`selection`、`nodesVisual`、`pipes`，并通过 `packages/editor-core/src/headless/index.ts` + `packages/editor-core/src/index.ts` 对外导出。
  - 已覆盖 stage callbacks 映射动作清单：`setSelectedNodeIds`、`setActiveTool`、`patchNodesVisual`、`patchNodeText`、`addPipeFromWorldPoints`、`patchPipeFromWorldPoints`。
  - 已覆盖文档/历史契约：`exportHeadlessDocument`、`applyHeadlessDocument`、`captureHistoryCheckpoint`、`undoHistory`、`redoHistory`。
  - 新增测试覆盖：
    - `state-init.test.ts`
    - `document-roundtrip.test.ts`
    - `document-normalize.test.ts`
    - `history-merge-window.test.ts`
    - `history-undo-redo.test.ts`
    - `selection-actions.test.ts`
    - `nodes-visual-patch.test.ts`
    - `pipe-commit-actions.test.ts`
    - `tool-and-text-actions.test.ts`
    - `headless-public-api.test.ts`
    - `headless-stage-bridge-integration.test.ts`
  - 验证命令：`pnpm --filter @ek-aiot/2d-editor-core test`、`pnpm --filter @ek-aiot/2d-editor-core typecheck`、`pnpm --filter @ek-aiot/2d-editor-core build`、`pnpm lint`、`pnpm typecheck`。
  - Deferred（仍不在 H1 范围）：clipboard/hotkeys 动作与 window 级快捷键监听，保留到 Unit 6。

## Sources & References

- **Origin plan:** `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- **Unit 2 detailed plan:** `docs/plans/2026-04-22-002-feat-editor-core-unit2-detailed-plan.md`
- `packages/editor/src/stores/editor.store.ts`
- `packages/editor/src/stores/editor/actions/history.actions.ts`
- `packages/editor/src/stores/editor/actions/selection.actions.ts`
- `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- `packages/editor/src/stores/editor/actions/node.actions.ts`
- `packages/editor/src/stores/editor/actions/pipe.actions.ts`
- `packages/editor/src/stores/editor/actions/document.actions.ts`
- `packages/editor/src/stores/editor/clone.ts`
- `packages/editor/src/stores/editor/normalize.ts`
- `packages/editor/src/stores/editor/pipe.ts`
- `packages/editor/src/canvas/CanvasHost.vue`
