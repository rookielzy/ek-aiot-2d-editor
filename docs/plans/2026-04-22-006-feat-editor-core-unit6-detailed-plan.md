---
title: "feat: Unit 6 细化——Headless H2（clipboard + 全局 hotkeys）"
type: feat
status: active
date: 2026-04-22
origin: docs/plans/2026-04-16-001-feat-editor-core-package-plan.md
---

# feat: Unit 6 细化——Headless H2（clipboard + 全局 hotkeys）

## Overview

基于总计划 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 的 Unit 6，本计划聚焦在 `@ek-aiot/2d-editor-core` 内补齐 Headless H2：内部内存 clipboard（copy/paste/delete）与全局快捷键（window keydown）能力，并保持与现有 Vue 行为语义一致。目标是让 React/Vue 共用同一套快捷键与剪贴板逻辑，避免交互行为分叉。

## Problem Frame

当前快捷键与剪贴板逻辑分布在：

- `packages/editor/src/stores/editor/actions/clipboard.actions.ts`
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`

问题在于：

- 逻辑绑定 Vue/Pinia，React 侧无法直接复用；
- 键位与拦截语义若双端各写一份，极易漂移；
- 全局监听（window）属于高风险副作用，如果无统一实现，冲突与泄漏难排查。

H2 目标是把这部分“行为契约”抽到 headless，并给宿主暴露可控启停开关。

## Requirements Trace

- R11. 剪贴板采用编辑器内部内存语义，不强制对接系统剪贴板。
- R12. 快捷键行为与现有 Vue 版本一致（copy/paste/delete/undo/redo/nudge/visible）。
- R13. 默认按同屏单实例设计，不实现多实例激活路由。
- R14. 默认 window 全局监听，宿主可通过开关控制启用。
- U6-AC1. clipboard 行为与现有 store 语义一致（新 id/new binding id/offset/zIndex/history）。
- U6-AC2. hotkeys 拦截策略与现有 `useGlobalHotkeys` 一致（editable target、文本选区、modifier 判定）。
- U6-AC3. headless 导出可被 React/Vue 直接复用，且可禁用/释放全局监听。
- U6-AC4. 与 Unit 5 的 history/state 能力闭环协同，不破坏 undo/redo 语义。

## Scope Boundaries

- 不在本计划内实现系统剪贴板（OS clipboard）读写。
- 不在本计划内实现多实例激活仲裁（active-instance 管理）；保持单实例假设。
- 不在本计划内扩展新增快捷键集合（严格对齐现有键位与行为）。
- 不在本计划内改造 stage 输入系统；仅处理 headless 业务动作与 global hotkeys 绑定。

## Context & Research

### Relevant Code and Patterns

- clipboard 现有语义：`packages/editor/src/stores/editor/actions/clipboard.actions.ts`
- hotkeys 现有语义：`packages/editor/src/app/composables/useGlobalHotkeys.ts`
- editable target 判断：`packages/editor/src/utils/dom.ts`
- nudge/visible 动作：`packages/editor/src/stores/editor/actions/geometry.actions.ts`
- selection/tool 动作：`packages/editor/src/stores/editor/actions/selection.actions.ts`
- history 动作：`packages/editor/src/stores/editor/actions/history.actions.ts`
- 常量（粘贴偏移等）：`packages/editor/src/stores/editor/constants.ts`
- 交互文档口径：`docs/interactions.md`

### Institutional Learnings

- 当前 hotkeys 在 `EditorShell` 中通过 `enabled: () => editable && hotkeys` 控制，说明“监听存在但按条件短路”已被验证可用。
- 现有 `copy` 逻辑包含 zIndex 排序、clone、pasteCount 归零；这是体验细节，迁移时应视为兼容契约。
- `Ctrl/Meta + Arrow` 不触发 nudge（当前实现通过 modifier 判定实现），需要保留该行为。

### External References

- 本任务为仓内行为抽离与统一，不需要额外外部规范。

## Key Technical Decisions

- 决策 1：hotkeys 拆成“纯键位解释器 + window 监听适配层”，前者可单测，后者可控启停。
- 决策 2：clipboard 继续使用内存态，复制源按 zIndex+原序排序，粘贴时生成新 node/binding id。
- 决策 3：H2 复用 Unit 5 的 history/document/state 机制，不再在 hotkeys 内部直接维护独立历史。
- 决策 4：单实例假设通过“一个 controller 管一个监听器”落地，不引入 active-instance 协议。
- 决策 5：保留可选薄封装：`packages/editor/src/app/composables/useGlobalHotkeys.ts` 可转发到 core hotkeys，减少双份逻辑。

## Open Questions

### Resolved During Planning

- Q1：H2 是否需要支持系统剪贴板同步？  
  A：不需要。仅内部 clipboard（与 R11 一致）。

- Q2：hotkeys 是否默认全局监听 window？  
  A：是，保持与现有行为一致，并提供 enabled/start/stop 控制。

- Q3：是否覆盖 Mac/Windows redo 差异？  
  A：覆盖，保持 `Meta+Shift+Z`、`Ctrl+Y`、`Ctrl+Shift+Z` 三条通路。

### Deferred to Implementation

- Q4：hotkeys 对外 API 采用 class/controller 还是工厂函数返回 handle？  
  Deferred 原因：两者都能满足 H2，选择实现阶段定型即可。

- Q5：是否提供可配置 keymap（自定义键位）？  
  Deferred 原因：不在当前需求范围，先保证语义一致性。

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart LR
  Keydown["window keydown"]
  Guard["guards: enabled / editable target / text selection"]
  Resolve["hotkey resolver"]
  Action["headless actions\n(copy/paste/delete/nudge/visible/undo/redo)"]
  State["headless state + history"]

  Keydown --> Guard
  Guard --> Resolve
  Resolve --> Action
  Action --> State
```

## Implementation Units

- [x] **Unit 6.1: H2 状态扩展与能力选择器**

**Goal:** 为 clipboard/hotkeys 增加所需状态字段与能力判定（canPaste/canUndo/canRedo 等）入口。

**Requirements:** R11, U6-AC3, U6-AC4

**Dependencies:** 总计划 Unit 5 已完成

**Files:**
- Modify: `packages/editor-core/src/headless/state.ts`
- Create: `packages/editor-core/src/headless/selectors.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-capability-selectors.test.ts`

**Approach:**
- 在 headless state 中补齐 clipboard 字段（nodes/pasteCount）与必要默认值。
- 提供能力选择器，供 hotkeys resolver 使用，避免在事件处理里散落状态判断。
- 保证新增状态字段可序列化、可重建。

**Patterns to follow:**
- `packages/editor/src/stores/editor.store.ts`（canUndo/canRedo/canPaste 语义）
- `packages/editor/src/stores/editor/factories.ts`（clipboard 默认值）

**Test scenarios:**
- Happy path: 默认 state 下 capability selectors 返回与预期一致（无 clipboard/无 history）。
- Edge case: state 更新后 selector 结果可即时反映（例如 pasteCount 增长但 canPaste 不变）。
- Error path: clipboard/state 缺失或异常结构时 selector 能安全回退默认判定。

**Verification:**
- H2 所需能力判断可统一复用，不依赖 UI 层 getter。

- [x] **Unit 6.2: Clipboard 动作迁移（copy/paste/delete）**

**Goal:** 在 headless 层落地内部剪贴板动作，行为对齐现有 Vue store。

**Requirements:** R11, U6-AC1, U6-AC4

**Dependencies:** Unit 6.1

**Files:**
- Create: `packages/editor-core/src/headless/clipboard.ts`
- Modify: `packages/editor-core/src/headless/state.ts`
- Modify: `packages/editor-core/src/headless/nodesVisual.ts`
- Test: `packages/editor-core/src/headless/__tests__/clipboard-copy-paste.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/clipboard-delete-selected.test.ts`

**Approach:**
- 迁移 `copySelectedNodes/pasteClipboard/deleteSelectedNodes`：
  - copy：按 zIndex + 原序排序后 clone，重置 pasteCount；
  - paste：基于 `PASTE_OFFSET_STEP` 偏移，生成新 node id 与 binding id，zIndex 抬升；
  - delete：删除选中节点并清空 selection。
- 复用 Unit 5 history checkpoint，保持 undo/redo 回滚链路可用。

**Execution note:** 先写复制/粘贴顺序与 id 重建的 characterization 用例，再迁移动作实现。

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/clipboard.actions.ts`
- `packages/editor/src/stores/editor/constants.ts`

**Test scenarios:**
- Happy path: 选中节点后 copy+paste 生成新节点，且 node id 与 dataBinding id 全部重建。
- Edge case: 多次 paste 的位移按步进递增，zIndex 顺序稳定。
- Error path: 无选中时 copy/delete 无副作用；clipboard 为空时 paste 返回空结果。
- Integration: paste 与 delete 动作均可被 undo/redo 正确回滚。

**Verification:**
- clipboard 语义与现有编辑器保持一致，且完全脱离 Pinia/Vue。

- [x] **Unit 6.3: Hotkey 行为解释器（纯逻辑）**

**Goal:** 实现与现有快捷键一致的键位解释器，输出可执行动作而非直接耦合 DOM 生命周期。

**Requirements:** R12, R13, U6-AC2

**Dependencies:** Unit 6.1, Unit 6.2

**Files:**
- Create: `packages/editor-core/src/headless/hotkeys.ts`
- Modify: `packages/editor-core/src/headless/selection.ts`
- Modify: `packages/editor-core/src/headless/nodesVisual.ts`
- Test: `packages/editor-core/src/headless/__tests__/hotkeys-resolver.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/hotkeys-guard-rules.test.ts`

**Approach:**
- 抽象 keydown 解释逻辑并保持现有行为：
  - editable target 拦截；
  - 文本选区存在时不触发 copy；
  - arrow nudge（alt 精细、shift 加速、带 ctrl/meta 不触发）；
  - delete、`h/Shift+h`、copy/paste、undo/redo。
- 为 hotkeys 提供 host 可注入判定函数（enabled、hasTextSelection、isEditableTarget），以便不同框架复用。
- 补齐 H2 需要但 H1 未覆盖的动作（如 nudge、多选显隐切换）到 headless 模块。

**Patterns to follow:**
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`
- `packages/editor/src/utils/dom.ts`
- `docs/interactions.md`（快捷键对外口径）

**Test scenarios:**
- Happy path: 各快捷键映射到正确动作（含 mac/windows redo 差异）。
- Edge case: `H/Shift+H` 仅在多选时生效，单选/空选不触发。
- Error path: 焦点在 input/textarea/contenteditable 或文本选区存在时，不误触发编辑器动作。
- Integration: resolver 输出动作与 state capability（canUndo/canRedo/canPaste）联动一致。

**Verification:**
- 快捷键解释逻辑可纯单测验证，且行为契约与现有实现一致。

- [x] **Unit 6.4: Window 监听适配层与生命周期控制**

**Goal:** 提供 window 全局监听的可控适配层，支持 start/stop 或 enabled 控制并确保 teardown 完整。

**Requirements:** R13, R14, U6-AC2, U6-AC3

**Dependencies:** Unit 6.3

**Files:**
- Modify: `packages/editor-core/src/headless/hotkeys.ts`
- Test: `packages/editor-core/src/headless/__tests__/hotkeys-window-lifecycle.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/hotkeys-single-instance-assumption.test.ts`

**Approach:**
- 在 hotkeys 模块实现 window 监听绑定 handle：
  - `start()` 注册；
  - `stop()` 解绑；
  - `enabled()` 动态短路；
  - 销毁后无残留监听器。
- 保持单实例假设，不实现实例仲裁；由宿主自行决定当前激活控制器。
- 明确监听层与解释层职责分离，方便未来拓展 keymap。

**Execution note:** 先落生命周期测试（重复 start/stop、卸载后无响应），再实现监听适配。

**Patterns to follow:**
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`（onMounted/onBeforeUnmount 生命周期模式）

**Test scenarios:**
- Happy path: start 后可响应 keydown，stop 后立即停止响应。
- Edge case: 重复 start 或重复 stop 不应导致重复监听或异常。
- Error path: 非浏览器环境（无 window）下应安全退化，不抛未捕获错误。
- Integration: enabled=false 时监听存在但动作被短路，符合现有 EditorShell 语义。

**Verification:**
- 全局监听具备可控启停与完整清理能力，满足页面级副作用管理要求。

- [x] **Unit 6.5: 公共导出、Vue 薄封装复用与计划回写**

**Goal:** 将 H2 API 纳入 core 顶层导出，并可选让 editor composable 转发到 core hotkeys 实现，收敛双份逻辑。

**Requirements:** U6-AC3, U6-AC4

**Dependencies:** Unit 6.2, Unit 6.3, Unit 6.4

**Files:**
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Optional: `packages/editor/src/app/composables/useGlobalHotkeys.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-h2-public-api.test.ts`
- Test: `packages/editor/src/__tests__/useGlobalHotkeys-thin-wrapper.test.ts`
- Modify: `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`

**Approach:**
- 对外导出 clipboard/hotkeys 相关 headless API 与类型。
- 可选将 Vue `useGlobalHotkeys` 改为薄封装调用 core hotkeys，避免双份维护。
- 完成后回写总计划 Unit 6 勾选状态，并记录是否采用了可选薄封装路径。

**Patterns to follow:**
- `packages/editor-core/src/index.ts`（core 导出聚合方式）
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`（现有调用点）

**Test scenarios:**
- Happy path: core 顶层可导入 H2 API 并完成最小 clipboard+hotkeys 闭环。
- Edge case: 启用薄封装时，EditorShell 的 `enabled: () => editable && hotkeys` 语义保持不变。
- Integration: hotkeys 触发 copy/paste/delete/undo/redo/nudge 后，state 与 history 闭环一致。
- Error path: API 调用顺序异常（未 start 先 stop、重复 stop）不会破坏后续可用性。

**Verification:**
- H2 能力可被 React/Vue 一致复用；总计划状态与实际实现路径一致。
- 2026-04-23 验收记录：
  - 已新增 `packages/editor-core/src/headless/{selectors,clipboard,hotkeys}.ts`，并在 `nodesVisual.ts` 补齐 `nudgeSelectedNodes/setSelectedNodesVisible`。
  - 已完成 H2 顶层导出收敛：`packages/editor-core/src/headless/index.ts` 与 `packages/editor-core/src/index.ts` 暴露 clipboard/hotkeys/selectors API 与类型。
  - 已采用 Vue 薄封装路径：`packages/editor/src/app/composables/useGlobalHotkeys.ts` 改为复用 core `resolveHeadlessHotkey` 解释器，仅保留 store action 转发。
  - 新增测试覆盖：
    - `headless-capability-selectors.test.ts`
    - `clipboard-copy-paste.test.ts`
    - `clipboard-delete-selected.test.ts`
    - `hotkeys-resolver.test.ts`
    - `hotkeys-guard-rules.test.ts`
    - `hotkeys-window-lifecycle.test.ts`
    - `hotkeys-single-instance-assumption.test.ts`
    - `headless-h2-public-api.test.ts`
    - `packages/editor/src/__tests__/useGlobalHotkeys-thin-wrapper.test.ts`
  - 验证命令：`pnpm --filter @ek-aiot/2d-editor-core test`、`pnpm --filter @ek-aiot/2d-editor test`、`pnpm --filter @ek-aiot/2d-editor-core typecheck`、`pnpm --filter @ek-aiot/2d-editor typecheck`、`pnpm --filter @ek-aiot/2d-editor-core build`、`pnpm --filter @ek-aiot/2d-editor build`、`pnpm lint`、`pnpm typecheck`、`pnpm build`。

## System-Wide Impact

- **Interaction graph:** 快捷键与剪贴板逻辑将从 editor app/store 下沉到 core/headless，成为跨框架共享能力。
- **Error propagation:** hotkeys 误触发会直接影响文档状态与历史记录，guard 逻辑必须稳定。
- **State lifecycle risks:** copy/paste/delete 与 history 紧密耦合，若 checkpoint 位置错误会导致撤销链路异常。
- **Global listeners:** window 监听属于全局副作用，若 teardown 失败会污染页面其它交互。
- **API surface parity:** H2 导出后成为外部契约，键位语义变化需谨慎并保持文档同步。
- **Unchanged invariants:** 仍保持内部 clipboard 语义；不引入系统剪贴板与多实例激活协议。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| 快捷键行为与现有 Vue 语义不一致 | 以 `useGlobalHotkeys.ts` 为基线建立对照测试并逐项验证 |
| 全局监听清理不彻底引发副作用 | 通过 lifecycle 测试覆盖 start/stop/重复调用与销毁场景 |
| 复制粘贴后 ID/层级处理漂移 | 固化 copy 排序与 paste 重建规则的契约测试 |
| Unit 5 动作覆盖不足导致 H2 无法闭环 | 在 Unit 6.3 明确补齐 nudge/visible 等动作并纳入测试 |
| 单实例假设在复杂宿主场景冲突 | 文档与 API 明确声明假设，后续多实例路由另行立项 |

## Documentation / Operational Notes

- Unit 6 完成后，建议同步检查 `docs/interactions.md` 与 `docs/integration-react.md` 的快捷键口径是否与实现一致。
- 若采用了 Vue 薄封装方案，应在变更记录中注明“逻辑源已切到 core/headless”以便后续维护。

## Sources & References

- **Origin plan:** `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- **Unit 5 detailed plan:** `docs/plans/2026-04-22-005-feat-editor-core-unit5-detailed-plan.md`
- `packages/editor/src/stores/editor/actions/clipboard.actions.ts`
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`
- `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- `packages/editor/src/stores/editor/actions/selection.actions.ts`
- `packages/editor/src/stores/editor/actions/history.actions.ts`
- `packages/editor/src/stores/editor/constants.ts`
- `packages/editor/src/utils/dom.ts`
- `docs/interactions.md`
