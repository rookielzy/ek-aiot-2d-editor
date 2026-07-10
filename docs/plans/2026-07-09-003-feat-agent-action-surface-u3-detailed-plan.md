---
title: "feat: Detail Agent Action Surface U3 Vue review entry"
type: feat
status: active
date: 2026-07-09
origin: docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md
architecture: docs/agent-action-surface-architecture.md
scope: U3 only
depends_on:
  - docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md
  - docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md
---

# feat: Detail Agent Action Surface U3 Vue review entry

## Overview

本文档细化父计划 U3：`Vue EditorShell Agent Review Entry`。目标是在 Vue
`@ek-aiot/2d-editor` shell 中提供第一版 Agent 审查入口：宿主注入 provider-neutral
`AgentRuntimeClient` 后，用户可以从 toolbar 打开 Agent drawer，输入 prompt，基于当前目标范围生成
safe context，调用 runtime client，展示 sanitized timeline、domain diff、unresolved、warning、error 和
stale 状态，并在用户确认后把 core executor 返回的 `nextDocument` 作为一次 history checkpoint 应用到
Vue store。

U3 不实现 provider runtime、不调用 DeepSeek、不新增服务端 endpoint，也不恢复旧
`@ek-aiot/2d-editor-agent` 包。它只消费 U1/U2 已完成的 core provider-neutral API。

## Source Documents

- 父计划：`docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md`
- 架构设计：`docs/agent-action-surface-architecture.md`
- U1 细化计划：`docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md`
- U2 细化计划：`docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md`
- 现有 editor 架构：`docs/architecture.md`

## Problem Frame

U1/U2 已经在 core 中提供了 Vue shell 可以直接消费的确定性 Agent surface：

- `AgentRuntimeClient.propose`
- `agentRuntimeProtocolVersion` / `canvasIntentIrVersion`
- `checkAgentRuntimeCompatibility`
- `buildAgentCanvasContext`
- `compileAgentProposal`
- `applyAgentProposalToDocument`
- `sanitizeAgentTimelineEvent`
- `collectUnsafeAgentRuntimePayloadIssues`
- `AgentProposal`、`AgentDomainDiff`、`AgentUnresolvedItem`、`AgentValidationIssue`

Vue shell 当前已有：

- `EditorShell.vue` 负责 store 创建、materials 解析、runtime dataset polling、toolbar/drawer/canvas 布局。
- `EditorToolbar.vue` 已有 `toolbar.agent` 文案，但还没有 Agent 入口按钮。
- `DataSourcesDrawer.vue` 提供了现有 Teleport drawer 结构、主题变量和 button/input class 约定。
- Pinia store 的 `applyDocument` 会替换 document 并清空 `selectedNodeIds`。
- `checkpointHistory` 与 `applyDocument` 需要由调用方按一次用户动作组合起来。
- `StageHandle` 当前没有公开“当前视口 world rect” API；内置 Vue Agent target 不能自动猜 explicit rect。
- Vue package tests 使用 Vitest + jsdom，现有组件/composable 测试偏 `createApp` 挂载，没有
  `@vue/test-utils`。
- `editor-bundle-externalization.test.ts` 已禁止 AI SDK、MCP SDK 和旧 agent package 进入 editor 包。

U3 要补上的是 Vue shell 用户入口与审查流，而不是新的 core 规则。核心风险是：UI 把 provider 返回值当成
可信 payload、绕过 proposal/stale/apply 边界、把 transient Agent run state 放入 Pinia 可序列化状态、或者让
Vue package 依赖 runtime/provider/server 包。

## Requirements Trace

- R1-R4：Vue drawer 从当前选区或宿主显式 `AgentCanvasTarget` 构建目标范围；空目标不能运行，范围外内容只读。
- R13-R15：用户确认前只展示 proposal/domain diff/unresolved，不修改 document，不展示 raw JSON diff。
- R16：confirm 时通过 U2 apply path 做 stale check；stale 时保持 document 不变并展示 stale 状态。
- R17：preview/display mode 不允许运行和应用 proposal；未提供 runtime 时不显示入口。
- R18-R20：展示用户可理解的 timeline；tool summary 默认折叠；不展示 raw prompt、provider raw response、reasoning、完整 safe context 或未脱敏 payload。
- R21：确认应用只走 core `applyAgentProposalToDocument` 和 Vue store 一次性 `checkpointHistory` + `applyDocument`。
- R22：一次确认只产生一次 history checkpoint，undo 能回到应用前 document。
- R23：`@ek-aiot/2d-editor` 不依赖 DeepSeek/OpenAI SDK、AI SDK、LangChain、LangGraph、MCP SDK 或
  `@ek-aiot/2d-editor-agent-runtime`。
- R24-R25：Vue shell 把 host redaction/budget policy 传给 core safe context builder，并展示 context warning/skipped summary。
- R26-R31：Vue public API 只暴露 provider-neutral core Agent 类型，不暴露 runtime package/server/provider adapter。
- AE1：stub runtime 返回小型泵站 candidate intents 时，Vue drawer 展示新增设备/管道/设备信息 diff，confirm 后 document 更新。
- AE2：runtime/core 产生 unresolved 时，drawer 把 unresolved 与 applicable diff 分开展示，仍允许应用可执行 steps。
- AE3：跨范围风险/validation issue 在风险区域展示，不进入可应用写入。
- AE5：proposal 生成后目标范围 document 变化，confirm 显示 stale 且 document 不变。
- AE6：safe context budget/redaction warning 可见，timeline 不泄漏敏感 raw payload。

## Scope Boundaries

U3 包含：

- Vue `EditorShell` 的 optional provider-neutral Agent props。
- Toolbar Agent 入口按钮与 drawer open/close wiring。
- `AgentDrawer.vue`，覆盖 prompt、timeline、domain diff、unresolved、warnings、errors、stale/apply/reject 状态。
- `useAgentReview.ts`，封装 run/proposal/apply state machine，避免把 transient run state 放入 Pinia state。
- Vue store 的窄 Agent apply action，用于一次 checkpoint + apply document，并返回 core apply result。
- i18n messages 与 UI public types 的增量扩展。
- Vue package public type exports：只 re-export provider-neutral core Agent 类型。
- Vue package bundle/dependency boundary tests，禁止 runtime package/provider/server 依赖。
- Focus/Escape/keyboard confirm/cancel 的基础可访问性测试。

U3 不包含：

- React shell Agent drawer 或 controller apply path（U4）。
- `packages/editor-agent-runtime`、DeepSeek adapter、runtime client factory、server handler、endpoint guards（U5）。
- Prompt redaction/server safe logger 的执行逻辑（U5）。
- 新建 canvas 矩形框选/explicit rect drawing 工具。
- 真实 provider smoke、playground host wiring（U5）。
- before/after 缩略图、ghost overlay、JSON diff、provider debug log。
- 删除对象、测点绑定、runtime visual rules、runtime datasets 或实时值自动化。
- 修改父计划正文或把 U3 完成状态写回父计划。

## Existing Code Context

- `packages/editor/src/app/EditorShell.vue`
  - 当前 props 已包含 `mode`、`layout`、`bindingValues`、`runtimeDatasetVariables`、`locale`、
    `messages`、`materials` 等。
  - 创建 scoped Pinia store，向 toolbar/canvas/sidebar/dataset drawer 下发状态。
  - `editable = props.mode === EditorMode.EDIT`。
- `packages/editor/src/app/components/EditorToolbar.vue`
  - 现有按钮均使用 `editorUiClassNames.buttonSecondaryToolbar` 或 active variant。
  - `toolbarMessages.agent` 已存在但未使用。
  - 只在 edit mode 显示修改类动作。
- `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`
  - 可作为 Agent drawer 的 Teleport、fixed overlay、theme vars、header、close button、responsive layout 模式参考。
  - 当前没有 focus trap；U3 至少要实现 Escape close 和 close 后 focus return，focus trap 可作为后续 polish。
- `packages/editor/src/stores/editor/actions/document.actions.ts`
  - `exportDocument` 返回 clone 后的 serializable document。
  - `applyDocument` 会 normalize 并清空 `selectedNodeIds`。
- `packages/editor/src/stores/editor/actions/index.ts`
  - 新增 `agent.actions.ts` 后需要从这里 export。
- `packages/editor/src/types/ui.ts` / `packages/editor/src/i18n/messages.ts`
  - 已有 old Agent 文案字段。U3 优先增量扩展并复用安全的通用文案，不保留旧 package/server 概念。
- `packages/editor/src/index.ts`
  - 当前 re-export 多个 core runtime dataset 类型。U3 可在这里 re-export core provider-neutral Agent 类型，但不得导出
    runtime package/server/provider adapter。
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
  - 已断言不恢复旧 `EditorAgent*` runtime 类型契约。U3 新导出的类型不要使用旧 `EditorAgent` 前缀。
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
  - 需要把 `@ek-aiot/2d-editor-agent-runtime` 加入 forbidden 依赖列表。

## Output Structure

```text
packages/editor/src/app/components/AgentDrawer.vue
packages/editor/src/app/composables/useAgentReview.ts
packages/editor/src/stores/editor/actions/agent.actions.ts
packages/editor/src/__tests__/editor-agent-review.test.ts
```

Existing files to modify:

```text
packages/editor/src/app/EditorShell.vue
packages/editor/src/app/components/EditorToolbar.vue
packages/editor/src/stores/editor/actions/index.ts
packages/editor/src/types/ui.ts
packages/editor/src/i18n/messages.ts
packages/editor/src/index.ts
packages/editor/src/__tests__/editor-public-api-compat.test.ts
packages/editor/src/__tests__/editor-bundle-externalization.test.ts
packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts
```

Optional test helper if component mounting becomes noisy:

```text
packages/editor/src/__tests__/agentReviewFixtures.ts
```

## High-Level Technical Design

```mermaid
flowchart LR
  Toolbar["EditorToolbar Agent button"]
  Shell["EditorShell props + store"]
  Drawer["AgentDrawer"]
  Review["useAgentReview"]
  StoreAction["store.applyAgentProposal"]
  CoreContext["buildAgentCanvasContext"]
  Runtime["host AgentRuntimeClient"]
  CoreProposal["compileAgentProposal"]
  CoreApply["applyAgentProposalToDocument"]
  Store["checkpointHistory + applyDocument"]

  Toolbar --> Shell
  Shell --> Drawer
  Drawer --> Review
  Review --> CoreContext
  CoreContext --> Runtime
  Runtime --> Review
  Review --> CoreProposal
  Drawer --> StoreAction
  StoreAction --> CoreApply
  CoreApply --> Store
```

关键边界：

- `AgentDrawer.vue` 只渲染 `useAgentReview` 暴露的 sanitized state，不理解 provider raw payload。
- `useAgentReview.ts` 负责 run token、runtime compatibility、safe context、runtime propose、proposal compile。
- `agent.actions.ts` 只负责 current document 上的 proposal apply + checkpoint，不持久化 proposal/run state。
- `EditorShell.vue` 只在 `agentRuntime` 存在时显示入口，并把 policies/target/extra context 透传给 composable。
- `@ek-aiot/2d-editor` 可以 import `@ek-aiot/2d-editor-core` Agent API，但不能 import
  `@ek-aiot/2d-editor-agent-runtime` 或 provider/server code。

## Contract Shape

### EditorShell Agent Props

建议在 `EditorShell.vue` 上新增 optional props：

```ts
agentRuntime?: AgentRuntimeClient | null;
agentTarget?: AgentCanvasTarget | null;
agentContextRedactionPolicy?: AgentContextRedactionPolicy;
agentContextBudgetPolicy?: Partial<AgentContextBudgetPolicy>;
agentSafeSummaryBudgetPolicy?: Partial<AgentSafeSummaryBudgetPolicy>;
agentDeviceInfoPolicy?: Partial<AgentDeviceInfoValidationPolicy>;
agentExtraContext?: readonly unknown[];
```

语义：

- 未提供 `agentRuntime` 或为 `null`：不显示 toolbar Agent 入口，不改变现有行为。
- `agentTarget` 存在时作为宿主显式目标范围，允许宿主在 EditorShell 外提供 explicit rect。
- `agentTarget` 不存在时，内置目标为 `store.selectedNodeIds`。
- 内置目标为空时，drawer 可以打开但 run/propose 按钮禁用并展示“请选择目标范围”类提示。
- `agentContextRedactionPolicy` 和 `agentContextBudgetPolicy` 直接传给 `buildAgentCanvasContext`。
- `agentSafeSummaryBudgetPolicy` 传给 `sanitizeAgentTimelineEvent`。
- `agentDeviceInfoPolicy` 传给 `compileAgentProposal`。
- `agentExtraContext` 作为 structured extra context 传给 core builder；未知/不支持结构由 core 输出 warning/skipped。

这些 prop 都是 provider-neutral，不能包含 endpoint、API key、DeepSeek config 或 runtime package 类型。

### Target Resolution

U3 的 target resolver 顺序：

1. 如果 `props.agentTarget` 非空，直接使用它。
2. 否则如果 `store.selectedNodeIds.length > 0`，使用 `{ kind: "selection", nodeIds: [...store.selectedNodeIds] }`。
3. 否则返回 `null`，禁止运行 proposal。

U3 不自动使用当前 viewport、canvas bounds 或 drag selection rectangle 推断 explicit rect，因为当前 `StageHandle` 没有公开
viewport-to-world rect API。后续如要内置 explicit rect drawing，应作为独立 stage/API 单元规划。
这也意味着：只注入 `agentRuntime` 的宿主不能在空白画布上直接运行“新建流程区域”演示；空白区域 demo 必须由宿主显式传入
`agentTarget: { kind: "rect", rect }`，或等 U5/playground wiring 提供等价 target。

### Review State Machine

`useAgentReview` 建议暴露：

```ts
type AgentReviewStatus =
  | "idle"
  | "running"
  | "partial_proposal"
  | "proposal_ready"
  | "not_configured"
  | "agent_runtime_incompatible"
  | "provider_error"
  | "apply_failed"
  | "stale"
  | "applied"
  | "rejected";
```

状态规则：

- `idle`：未运行或已 reset。
- `running`：正在构建 context 或等待 `agentRuntime.propose`。
- `proposal_ready`：有 applicable steps 或只有可审查 unresolved/risk，且没有 blocking runtime error。
- `partial_proposal`：runtime 返回 errors，但也返回 candidate intents/unresolved，compile 后仍有可审查内容。
- `not_configured`：runtime response errors 包含 `agent_not_configured`，或 runtime 抛出等价 typed error。
- `agent_runtime_incompatible`：本地请求/响应 protocol/IR version 不兼容。
- `provider_error`：runtime 抛出或返回其他 errors，且没有可审查 proposal。
- `apply_failed`：core draft executor 返回 `reason: "apply_failed"`；这是本地 deterministic apply 失败，不归类为 provider error。
- `stale`：confirm apply 返回 `reason: "stale"`。
- `applied`：apply 成功。
- `rejected`：用户主动拒绝当前 proposal。

并发规则：

- run 期间禁用再次 run 和 confirm。
- 每次 run 分配递增 `runId`；旧 promise resolve 后如果 `runId` 已过期，直接忽略，避免覆盖较新的 proposal。
- `AgentRuntimeClient` 当前没有 abort signal 参数，U3 不发明额外 wire contract。

### Runtime Response Handling

Run flow：

1. 解析 target；空 target 直接进入 idle/error hint，不调用 runtime。
2. `const document = store.exportDocument()`。
3. `buildAgentCanvasContext({ document, materials: store.materials, target, redactionPolicy, budgetPolicy, extraContext })`。
4. 追加 context warnings/skipped 到可展示 warning 区。
5. 构造 `AgentRuntimeProposeRequest`，写入 core protocol/IR version、`userPrompt`、`promptMetadata: { locale, source: "vue" }` 和 safe context。
6. 调用 `agentRuntime.propose(request)`。
7. 把 runtime result 当作 `unknown` 进入本地 normalizer；只有 required version 字段、`timeline`、`candidateIntents`、
   `unresolved`、`errors` 通过 shape validation 后，才进入 typed review state。缺字段、字段类型错误、非数组、
   非 object response 都映射为 `provider_error`，不调用 compiler/apply。
8. 对 normalized response 执行 `checkAgentRuntimeCompatibility`；不兼容时不 compile proposal。
9. 必须执行 `collectUnsafeAgentRuntimePayloadIssues(normalizedResponse)`；发现 unsafe raw field 时显示 validation issue，
   并且对应 payload 不进入 timeline/domain/error 渲染 state。
10. 所有 runtime-provided 用户可见字符串都必须经过 UI 层 `sanitizeVisibleAgentText` 或等价 helper，再进入 drawer：
    `timeline.safeSummary`、tool summaries、runtime error `safeSummary`、runtime unresolved `safeSummary` 都在范围内。
    helper 至少执行 safe-summary budget、控制字符清理，并在字符串包含当前 raw prompt、测试中标记的 raw provider
    response/reasoning 字符串、authorization/API-key-like 片段或 unsafe raw field 派生内容时替换为通用安全摘要并产生
    `unsafe_raw_field` issue。U3 这是浏览器端 defense-in-depth；完整 prompt redaction 和日志脱敏仍属于 U5 server boundary。
11. 对 response timeline 执行 `sanitizeAgentTimelineEvent`，并只渲染上一步清理后的 timeline。
12. `compileAgentProposal({ document, materials: store.materials, context, candidateIntents: response.candidateIntents, deviceInfoPolicy })`。
13. 把 runtime `unresolved/errors` 与 core proposal `unresolved/validationIssues/warnings/domainDiff` 合并进 review state。

UI 不展示：

- raw prompt。
- raw provider response。
- provider request payload。
- complete safe context。
- authorization/cookie/API key。
- reasoning/chain-of-thought。
- runtime binding values 或 dataset test responses。

### Apply Semantics

新增 store action 建议命名：

```ts
applyAgentProposal(params: {
  proposal: AgentProposal;
  materials?: readonly MaterialItem[];
}): ApplyAgentProposalResult;
```

语义：

- action 内部使用 `this.exportDocument()` 作为 current document。
- 默认使用 `params.materials ?? this.materials`。
- 调 `applyAgentProposalToDocument`。
- `ok: false` 时不调用 `checkpointHistory`，不调用 `applyDocument`，直接返回失败。
- `ok: true` 时先 `checkpointHistory()`，再 `applyDocument(nextDocument)`。
- 因为 `applyDocument` 已清空 `selectedNodeIds`，U3 不再额外手写 selection 清理。
- 一次 confirm 只产生一次 history checkpoint。

`useAgentReview.confirm()` 调用 store action 后：

- `ok: true`：状态变为 `applied`，保存 apply summary。
- `reason: "stale"`：状态变为 `stale`，保留 proposal 供用户查看但禁用再次 confirm。
- `reason: "apply_failed"`：状态变为 `apply_failed`，展示 core safe issue，document/history 保持不变。

### Drawer Rendering Contract

`AgentDrawer.vue` 渲染分区：

- Header：标题、状态摘要、close button。
- Prompt：textarea + propose button；running 时禁用；readonly/no target/no runtime 时禁用。
- Target summary：selection count 或 explicit rect summary；空目标显示 warning。
- Timeline：按 phase/status 列表展示 sanitized `safeSummary`；tool summary 使用 `<details>` 默认折叠。
- Proposal/domain diff：按 U2 `AgentDomainDiff` 分组展示：
  - created nodes
  - moved nodes
  - created pipes
  - reconnected pipes
  - text changes
  - name changes
  - device info changes
- Unresolved：与 applicable diff 分离展示。
- Warnings/Risks：context budget、redaction、validation issues、scope risk。
- Runtime errors：只展示 `safeSummary`。
- Footer：reject/cancel、confirm/apply。

交互要求：

- Drawer 使用 Teleport + fixed right panel，样式参考 `DataSourcesDrawer.vue`，不嵌套卡片过度包装。
- `role="dialog"`、`aria-modal="true"`、`aria-labelledby` 指向标题。
- 打开后 focus prompt textarea；Escape 关闭；关闭后 focus 返回 toolbar Agent 按钮。
- Confirm/reject/cancel 都可键盘触达。
- preview/display mode 禁止 run/apply；如果 drawer 已开，显示 readonly 状态而不是写入。
- not configured/incompatible/provider error 状态不崩溃 shell。

## Implementation Units

### U3.1 Public Vue agent props, type exports, and dependency guards

**Goal:** 建立 Vue shell 的 provider-neutral Agent public API，并锁住 package boundary。

**Requirements:** R17, R23-R31.

**Dependencies:** U1, U2.

**Files:**

- Modify: `packages/editor/src/app/EditorShell.vue`
- Modify: `packages/editor/src/index.ts`
- Modify/Test: `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- Modify/Test: `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`

**Approach:**

- 在 `EditorShell.vue` props 中加入 optional Agent props。
- 从 `packages/editor/src/index.ts` re-export core provider-neutral Agent 类型，例如
  `AgentRuntimeClient`、`AgentCanvasTarget`、`AgentContextRedactionPolicy`、`AgentContextBudgetPolicy`、
  `AgentSafeSummaryBudgetPolicy`、`AgentDeviceInfoValidationPolicy`。
- 不导出旧 `EditorAgent*` runtime 类型，不导出 runtime package/server/provider adapter。
- `editor-bundle-externalization.test.ts` 增加 forbidden `@ek-aiot/2d-editor-agent-runtime`。
- Public API compatibility test 断言新 provider-neutral 类型路径不恢复旧 `./types/agent`。

**Patterns to follow:**

- `packages/editor/src/index.ts`
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`

**Test scenarios:**

- Happy path: `EditorShell` 仍可不传 Agent props 使用。
- Happy path: editor root type export 能引用 core Agent provider-neutral types；该断言必须用 `expectTypeOf` 或 type-only
  compile fixture，不能用 runtime object property 检查类型导出。
- Error path: package.json dependencies/peerDependencies 不含 provider SDK、AI SDK、MCP SDK 或
  `@ek-aiot/2d-editor-agent-runtime`。
- Error path: public index 不包含旧 `EditorAgent` 前缀和 `./types/agent`。

**Execution note:** 这是 API/边界单元，先用 public API 和 package boundary tests 锁住，再接 UI。

**Verification:**

- `pnpm -C packages/editor test -- editor-public-api-compat`
- `pnpm -C packages/editor test -- editor-bundle-externalization`

### U3.2 Store apply action and history checkpoint contract

**Goal:** 提供 Vue store 的一次性 proposal apply action，保证 confirm 后只产生一次 undo checkpoint。

**Requirements:** R16, R21-R22, AE5.

**Dependencies:** U2.

**Files:**

- Create: `packages/editor/src/stores/editor/actions/agent.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/index.ts`
- Modify/Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**

- 新增 `applyAgentProposal` action，内部调用 `applyAgentProposalToDocument`。
- `ok: false` 时返回 core failure，不 checkpoint、不 apply。
- `ok: true` 时 `checkpointHistory()` 后 `applyDocument(nextDocument)`。
- 不把 proposal、timeline、runtime errors、prompt 或 transient state 写入 Pinia state。
- 使用 current `store.exportDocument()` 做 stale/apply 基线，避免调用方传入过期 document。
- 保持 `applyDocument` 清空 selection 的既有行为。

**Patterns to follow:**

- `packages/editor/src/stores/editor/actions/document.actions.ts`
- `packages/editor/src/stores/editor/actions/history.actions.ts`
- `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Test scenarios:**

- Happy path: 可执行 proposal confirm 后 document 更新，history past length 增加 1。
- Happy path: undo 回到应用前 document。
- Happy path: apply 成功后 `selectedNodeIds` 被清空。
- Edge case: proposal 生成后 live selection 改变但 document 未变，apply 仍成功。
- Error path: proposal stale 时返回 `reason: "stale"`，document 和 history 不变。
- Error path: apply failed 时 document 和 history 不变。

**Execution note:** 先在 store parity 测试里构造 core proposal fixture，观察 stale/no-history 行为失败，再实现 action。

**Verification:**

- `pnpm -C packages/editor test -- editor-store-headless-panel-parity`

### U3.3 `useAgentReview` composable run/compile/apply state machine

**Goal:** 封装 Vue Agent review 的全部非视觉状态机，连接 safe context、runtime client、proposal compiler 和 store apply action。

**Requirements:** R1-R4, R13-R20, R24-R31, AE1-AE6.

**Dependencies:** U3.1, U3.2.

**Files:**

- Create: `packages/editor/src/app/composables/useAgentReview.ts`
- Create/Test: `packages/editor/src/__tests__/editor-agent-review.test.ts`

**Approach:**

- 输入包括 store、locale、runtime ref、target resolver、redaction/budget/safe summary/device policy、extra context、editable。
- 内置 target resolver 按 `agentTarget` override -> selected IDs -> null。
- 提供 `prompt` ref、`status` ref、`timeline`、`proposal`、`runtimeErrors`、`validationIssues`、
  `warnings`、`unresolved`、`applySummary`、`canRun`、`canApply`。
- `run()` 按 Runtime Response Handling 顺序执行。
- 运行前 trim prompt；空 prompt 禁止运行。
- 每次 run 用递增 `runId` 防止旧 async response 覆盖新 state。
- `agentRuntime.propose` 的返回值先按 `unknown` normalizer 校验；normalizer 是 U3 浏览器边界的一部分，不能把
  `AgentRuntimeProposeResponse` interface 当成运行时可信证明。
- 对 runtime throw 映射为 `provider_error`，只展示 safe fallback summary。
- 对 response protocol mismatch 映射为 `agent_runtime_incompatible`，不 compile。
- 对 `agent_not_configured` 映射为 `not_configured`。
- 对 malformed response、缺少 required arrays、非数组 timeline/candidateIntents/errors/unresolved 映射为
  `provider_error`，不调用 compiler/apply。
- 对 normalized response 必做 unsafe raw field scan；所有 runtime-provided 可见字符串进入 UI state 前走
  `sanitizeVisibleAgentText` 或等价 helper。
- `reject()` 把当前 proposal 标为 rejected，不改 document。
- `confirm()` 调 store `applyAgentProposal`，处理 applied/stale/apply_failed。

**Patterns to follow:**

- `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts`
- `packages/editor/src/app/composables/useRuntimeDatasetDrafts.ts`
- `packages/editor/src/__tests__/useGlobalHotkeys-thin-wrapper.test.ts`

**Test scenarios:**

- Happy path: stub runtime 返回 timeline + candidate intents，composable 生成 proposal_ready。
- Happy path: context warning/budget skipped 被暴露给 UI state。
- Happy path: unresolved 与 applicable steps 可同时存在。
- Edge case: empty prompt 或 empty target 不调用 runtime。
- Edge case: 第二次 run 先完成时，第一次 run 的迟到结果被忽略。
- Error path: runtime response version 不匹配 -> `agent_runtime_incompatible`，不调用 compiler/apply。
- Error path: malformed runtime response、缺字段、`timeline`/`candidateIntents`/`errors`/`unresolved` 非数组 ->
  `provider_error`，不调用 compiler/apply。
- Error path: runtime error code `agent_not_configured` -> `not_configured`。
- Error path: runtime throw -> `provider_error`，不泄漏 thrown raw payload。
- Error path: unsafe raw fields 出现在 response extra payload 时，只形成 issue，不被 timeline/render state 暴露。
- Error path: raw prompt/raw provider response/reasoning 字符串嵌在 `safeSummary` 时，render state 使用安全 fallback，
  DOM 不包含这些原文。
- Error path: core apply 返回 `reason: "apply_failed"` -> `apply_failed`，document/history 不变。

**Execution note:** 先写 composable tests。这个单元是行为核心，UI 组件只消费它的 state。

**Verification:**

- `pnpm -C packages/editor test -- editor-agent-review`

### U3.4 AgentDrawer UI, i18n, and accessibility

**Goal:** 提供可审查、可键盘操作、可本地化的 Vue Agent drawer。

**Requirements:** R13-R20, R24-R25, AE1-AE6.

**Dependencies:** U3.3.

**Files:**

- Create: `packages/editor/src/app/components/AgentDrawer.vue`
- Modify: `packages/editor/src/types/ui.ts`
- Modify: `packages/editor/src/i18n/messages.ts`
- Create/Test: `packages/editor/src/__tests__/editor-agent-review.test.ts`

**Approach:**

- Drawer layout 参考 `DataSourcesDrawer.vue` 的 Teleport/right panel/theme vars。
- 使用 `ui.buttonSecondaryToolbar`、`ui.buttonPrimary`、`ui.card`、`ui.helperText` 等现有 class。
- 增量扩展 `EditorMessages.agent`，至少覆盖：
  - target/targetRequired
  - timeline/toolSummary
  - proposal/domainDiff
  - unresolved
  - warnings/risks
  - notConfigured
  - incompatible
  - stale/applied/rejected
  - run/apply/cancel/reject
- 旧 `audit`、`thinking`、`streaming` 等文案如不再使用可保留以降低 messages override 破坏，但不要在新 UI 中表达旧
  agent package/server 概念。
- Timeline item 只显示 sanitized `safeSummary`，tool summary 用 `<details>`。
- Domain diff 按 U2 groups 渲染；空 group 不占用大块空间。
- Confirm button disabled reason 明确：readonly、running、no proposal、empty steps、stale/applied/rejected。
- `apply_failed` 使用独立状态文案，不复用 provider error 文案。
- Drawer root 添加 `role="dialog"`、`aria-modal`、`aria-labelledby`。
- 打开时 focus prompt textarea；Escape 关闭；关闭后由 shell 恢复 toolbar button focus。

**Patterns to follow:**

- `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`
- `packages/editor/src/app/editorUiClassNames.ts`
- `packages/editor/src/i18n/messages.ts`
- `packages/editor/src/types/ui.ts`

**Test scenarios:**

- Happy path: proposal_ready 时显示 timeline、createdNodes、createdPipes、deviceInfoChanges。
- Happy path: unresolved 与 warnings 分区可见，且不混入 applicable diff。
- Edge case: no target 时 run button disabled 并显示 target required。
- Edge case: readonly mode 打开 drawer 时 apply disabled。
- Error path: not configured、incompatible、provider error、stale、applied、rejected 状态都有可断言文本。
- Error path: apply failed 状态有可断言文本，并展示 core safe issue。
- Accessibility: drawer 有 dialog attributes；Escape 触发 close；confirm/reject buttons 可通过键盘 click 触发。
- Safety: fixture 中包含 raw prompt/raw provider response/reasoning 字符串时，包括把这些字符串放进 `safeSummary`
  的场景，drawer 文本不包含这些 raw values。

**Execution note:** 先用 mock review state 验证渲染和可访问性，再接真实 composable。

**Verification:**

- `pnpm -C packages/editor test -- editor-agent-review`
- `pnpm -C packages/editor typecheck`

### U3.5 EditorShell and Toolbar wiring

**Goal:** 把 Agent button/drawer 接入现有 Vue shell，保持未配置 runtime 时完全无行为变化。

**Requirements:** R1-R4, R17, R23.

**Dependencies:** U3.1, U3.3, U3.4.

**Files:**

- Modify: `packages/editor/src/app/EditorShell.vue`
- Modify: `packages/editor/src/app/components/EditorToolbar.vue`
- Create/Test: `packages/editor/src/__tests__/editor-agent-review.test.ts`

**Approach:**

- `EditorToolbar` 增加 optional `agentEnabled`/`agentOpen` 或等价 props，并 emit `openAgent`。
- 只有 edit mode 且 `agentRuntime` 存在时显示 Agent button。
- Toolbar action strip 必须有明确 overflow 策略。建议沿用现有单行高度，给右侧 actions 容器加 `min-w-0`
  和 horizontal overflow/scroll，按钮 `shrink-0`，避免 Agent button 加入后在窄宽度或长 locale 文案下挤压、重叠或撑破 header。
- `EditorShell` 管理 `agentOpen` 和 `agentButtonRef`，传给 toolbar/drawer。
- `EditorShell` 创建 `useAgentReview`，把 runtime、policies、target resolver、store、locale、editable 传入。
- Drawer close 后 focus 返回 Agent toolbar button。
- 如果 `agentRuntime` 从存在变为 null，关闭 drawer 并 reset review state。
- 不影响 DataSourcesDrawer、runtime dataset polling、CanvasHost、RightSidebar 现有逻辑。

**Patterns to follow:**

- `packages/editor/src/app/EditorShell.vue`
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`

**Test scenarios:**

- Happy path: 未提供 `agentRuntime` 时 toolbar 不渲染 Agent button，现有 toolbar 行为不变。
- Happy path: edit mode + runtime 时 toolbar 渲染 Agent button，点击打开 drawer。
- Edge case: preview/display mode 不显示或禁用 Agent run/apply。
- Edge case: narrow toolbar width + long labels + io message 时，Agent button 仍可触达，controls 不重叠、不撑破 header。
- Edge case: empty canvas 且未传 `agentTarget` 时，drawer 可打开但 run disabled；传 host rect `agentTarget` 后才允许空白区域 proposal。
- Edge case: runtime prop 变为 null 后 drawer 关闭。
- Accessibility: close 后 focus 回到 Agent button。
- Integration: stub runtime 生成 proposal，confirm 后 store document 更新一次。

**Execution note:** 组件测试 mock `CanvasHost.vue`，避免在 jsdom 中启动完整 Konva stage。

**Verification:**

- `pnpm -C packages/editor test -- editor-agent-review`

### U3.6 Vue package verification matrix and cleanup

**Goal:** 收敛 U3 的测试矩阵与文案/API 清理，避免留下旧 Agent 残留或未覆盖状态。

**Requirements:** R13-R31.

**Dependencies:** U3.1-U3.5.

**Files:**

- Modify/Test: `packages/editor/src/__tests__/editor-agent-review.test.ts`
- Modify/Test: `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- Modify/Test: `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- Modify/Test: `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`
- Modify: `packages/editor/src/i18n/messages.ts`
- Modify: `packages/editor/src/types/ui.ts`

**Approach:**

- Consolidate duplicated test fixtures for materials/document/runtime response.
- Ensure all UI statuses from parent U3 are represented in tests:
  - idle
  - running
  - partial proposal
  - provider error
  - apply failed
  - not configured
  - agent runtime incompatible
  - stale
  - applied
  - rejected
- Confirm no `any` in new files; runtime response extras use `unknown` checks.
- Remove abandoned old agent wording if it directly implies audit server/package/debug payload; keep harmless old message keys only if removing them would be a breaking messages shape change.
- Verify no new import path from `packages/editor-agent-runtime`, provider SDK, AI SDK, LangChain/LangGraph, MCP SDK, or server-only modules.

**Patterns to follow:**

- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- `packages/editor/src/__tests__/test-setup.ts`

**Test scenarios:**

- Full matrix: each Agent status has at least one focused assertion.
- Boundary: editor package forbidden dependency list catches `@ek-aiot/2d-editor-agent-runtime`.
- Public API: new provider-neutral Agent type exports are present; old `EditorAgent*` contract remains absent.
- Safety: raw prompt/provider response/reasoning fixture strings do not appear in rendered DOM.
- Safety: malformed runtime response 和 unsafe `safeSummary` fixture 都不会进入 rendered DOM 或 compiler/apply path。

**Execution note:** Run focused tests first, then package typecheck. Do not broaden to U4/U5.

**Verification:**

- `pnpm -C packages/editor test -- editor-agent-review`
- `pnpm -C packages/editor test -- editor-public-api-compat`
- `pnpm -C packages/editor test -- editor-bundle-externalization`
- `pnpm -C packages/editor test -- editor-store-headless-panel-parity`
- `pnpm -C packages/editor typecheck`

## Sequencing

1. U3.1：先锁 public props/types 和 dependency boundary。
2. U3.2：实现 store apply action，证明 stale/no-history/one-checkpoint 行为。
3. U3.3：实现 composable state machine，并用 stub runtime 覆盖 run/compile/apply 前置行为。
4. U3.4：实现 drawer UI 和 i18n，先 mock state 再接 composable。
5. U3.5：接入 EditorShell/Toolbar，验证 no-runtime 不改变现有 shell。
6. U3.6：补齐状态矩阵、boundary/public API/typecheck。

U3 的实现应串行推进。U3.2-U3.5 都会修改 Vue shell/store/test 同一组文件，平行实现的合并成本高于收益。

## Verification Contract

Focused gates：

- `pnpm -C packages/editor test -- editor-agent-review`
- `pnpm -C packages/editor test -- editor-store-headless-panel-parity`
- `pnpm -C packages/editor test -- editor-public-api-compat`
- `pnpm -C packages/editor test -- editor-bundle-externalization`
- `pnpm -C packages/editor typecheck`

Package-level gates before finishing U3：

- `pnpm -C packages/editor test`
- `pnpm -C packages/editor typecheck`
- `pnpm lint`
- `pnpm format:check`

Manual smoke after U5 runtime exists：

- Vue playground 注入 browser-safe runtime client 后，edit mode 能打开 drawer；如果要在空白画布上生成流程，playground 必须显式传入
  host `agentTarget` rect。
- 缺少 provider key 时显示 not configured，不影响 editor 加载。
- Stub/real runtime 生成 pump station proposal 后，confirm 只产生一次 undo checkpoint。
- 修改目标范围后 confirm 显示 stale 且 document 不变。
- Browser DOM/timeline 不包含 raw prompt、raw provider response、reasoning 或 API key。

## Definition of Done

- 未提供 `agentRuntime` 时，Vue editor shell 与 toolbar 行为保持现状。
- 提供 `agentRuntime` 且处于 edit mode 时，toolbar 可打开 Agent drawer。
- Drawer 能输入 prompt、展示 sanitized timeline、domain diff、unresolved、warnings、runtime errors 和所有 U3 状态。
- Empty target、preview/display mode、not configured、runtime incompatible、malformed runtime response、provider error、
  apply failed、stale proposal 都不会写 document。
- Confirm 只通过 core proposal executor 和 Vue store apply action 写入，且一次 confirm 只产生一次 history checkpoint。
- Apply 成功后 selection 被清空或重置，undo 能回到 apply 前 document。
- Runtime response normalizer 把 malformed response 当作不可信输入处理；缺字段或错误字段类型不会进入 compiler/apply path。
- Runtime response 和 drawer DOM 不展示 raw prompt、raw provider response、reasoning、complete safe context、API key、authorization/cookie 或未脱敏业务 payload；
  这些 raw values 即使嵌在 `safeSummary` 中也必须被替换为安全 fallback。
- Toolbar 加入 Agent button 后，在窄宽度或长 locale 文案下 controls 不重叠、不撑破 header，Agent button 仍可触达。
- 空白画布 proposal 需要 host-supplied `agentTarget`；只传 `agentRuntime` 且没有选区时 run/propose 保持禁用。
- `@ek-aiot/2d-editor` public API 只暴露 provider-neutral Agent 类型；不依赖 runtime package/server/provider adapter。
- 新增 Vue tests 覆盖 no-runtime、happy path、unresolved、budget warning、readonly、not configured、incompatible、
  malformed response、provider error、apply failed、stale、applied、rejected、toolbar overflow、keyboard close/focus return。
- Focused verification gates 通过。

## Deferred Work

- 内置 explicit rect drawing/selection UI。U3 只支持 host-supplied `agentTarget` 或 current selected IDs。
- Drawer focus trap 和更完整的 screen reader announcement polish。
- Visual before/after preview、ghost overlay、JSON diff。
- Playground runtime client injection 和 real DeepSeek smoke（U5）。
- React parity（U4）。
