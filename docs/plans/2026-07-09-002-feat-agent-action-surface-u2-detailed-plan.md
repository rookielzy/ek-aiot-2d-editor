---
title: "feat: Detail Agent Action Surface U2 proposal compiler"
type: feat
status: active
date: 2026-07-09
origin: docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md
architecture: docs/agent-action-surface-architecture.md
scope: U2 only
---

# feat: Detail Agent Action Surface U2 proposal compiler

## Overview

本文档细化父计划 U2：`Core Proposal Compiler, Domain Diff, Stale Check, and Executor`。目标是在
`@ek-aiot/2d-editor-core` 中把 U1 已完成的 provider-neutral `CanvasIntent`、safe context、scope
和 material 合同，编译成可审查、可 stale 校验、可由 editor-owned headless actions 应用的
`AgentProposal`。

U2 的交付物是 deterministic core 能力，不包含 Vue/React Drawer，也不包含真实 provider runtime。
它必须让 U3/U4 可以只调用 core 的 proposal compiler 和 draft executor，把确认后的 `nextDocument`
作为一次 history checkpoint 提交给各自 shell。

## Source Documents

- 父计划：`docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md`
- 架构设计：`docs/agent-action-surface-architecture.md`
- U1 细化计划：`docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md`
- 现有 core 架构：`docs/architecture.md`

## Problem Frame

U1 已经落地：

- `packages/editor-core/src/agent/types.ts` 定义了 v1 `CanvasIntent` union 和 candidate shape validation。
- `buildAgentCanvasContext` 可以从 `EditorDocument`、materials 和 target 生成 redacted/budgeted safe context。
- `scope.ts` 能区分 writable nodes、readonly nodes、affected pipes 和 risky readonly pipes。
- `materials.ts` 能按 executable `MaterialItem.type` 做 deterministic material match。
- `protocol.ts`、`runtime.ts`、`timeline.ts` 提供 runtime client/protocol/timeline public contract。
- core public export 和 runtime dependency boundary 已经阻止 provider/UI/runtime package 依赖泄漏。

U2 要补上的不是新的 provider 能力，而是 core 本地的最终信任边界：

- runtime/provider 返回的 candidate intents 只能当作候选输入，必须在 core 中重新做语义校验。
- 用户确认前 document 不能改变。
- domain diff 必须能解释 proposal，而不是展示 raw JSON。
- apply 前必须用 proposal 生成时的 target snapshot/fingerprint 做 stale check。
- apply 必须只走 editor-owned headless actions，在 draft 上生成 `nextDocument`，不能写 live store/controller。

当前 U1 读出的一个合同缺口需要在 U2 中处理：`create_material_node` 没有用于引用“刚创建节点”的
stable client reference。如果不补这个语义，provider 无法表达“新建泵并设置设备名称/设备 ID/连管到该泵”
这种 AE1 级体验。U2 允许对 U1 IR 做一个小的向后兼容补丁：为 `create_material_node` 增加可选
`clientRef`，并规定后续 node id 字段可以引用已声明的 `clientRef`。该 ref 只存在于 proposal/apply
期间，executor 仍生成真实 document node id，不让 provider 直接写持久 id。该补丁必须明确为
`canvasIntentIrVersion: 1` 的 optional additive extension，不 bump protocol/IR version；U5 runtime
schema 可以输出该字段，但旧 runtime 不输出该字段时仍兼容。

## Requirements Trace

- R5：compiler 支持新增材料节点、移动范围内已有节点、新增管道、重连范围内已有管道、设置节点文本、设置节点名称、设置设备 ID/名称。
- R6-R7：删除、runtime visual rules、runtime datasets、binding values 等 intent 不进入 applicable steps。
- R8：重连已有管道时，受影响管道和两个端点节点都必须在目标范围内；无法证明时跳过并产生 validation/risk。
- R9：compiler/executor 不接受 raw JSON patch、Konva mutation、Pinia/React state mutation。
- R10-R12：创建节点只能使用 safe catalog 中的 material type；缺失、被 budget 省略或多义时进入 unresolved。
- R13-R15：输出 proposal-first 的 domain diff，分组展示新增设备、移动设备、新增管道、重连管道、文本/名称/设备信息变更、unresolved 和风险提示。
- R16：proposal 生成后目标范围内容、受影响管道、schemaVersion 或 materials 摘要变化时，apply 返回 stale，不写 document。
- R17：U2 提供 core apply 禁用信号；preview/display mode 的禁用由 U3/U4 UI 层消费。
- R21：apply 已确认 proposal 时只调用 editor-owned headless actions 或同等 core draft executor。
- R22：U2 返回单个 `nextDocument`；U3/U4 负责把它作为一次 history checkpoint 应用，从而保持一次 undo。
- AE1：小型泵站 proposal 在 document 不变的前提下生成新增设备、管道、文本/设备信息 diff。
- AE2：未知材料只产生 unresolved，不创建 placeholder。
- AE3：范围外节点移动和跨范围管道重连被跳过并出现在风险/validation 中。
- AE4：删除请求不进入 applicable steps。
- AE5：target fingerprint 变化时 apply 返回 stale 且无 `nextDocument`。

## Scope Boundaries

U2 包含：

- `AgentProposal`、proposal step、domain diff、apply summary、stale result 等 core public 类型。
- `compileAgentProposal`：从 safe context、candidate intents、document、materials 编译 proposal。
- context-aware semantic validation：范围、材料、管道端点、文本节点、设备信息、禁止 intent。
- target snapshot/fingerprint/stale check。
- `applyAgentProposalToDocument`：在 headless draft 中执行 applicable steps 并返回 `nextDocument`。
- `patchNodeName` headless action，用于 editor-owned 方式更新 `NodeInstance.name`。
- focused core tests 和 public export 更新。

U2 不包含：

- Vue/React Agent Drawer、toolbar entry、store/controller apply path。
- runtime package、DeepSeek adapter、endpoint guard、prompt redaction、safe logger。
- provider prompt/schema design。
- 删除已有节点或管道。
- 测点绑定、runtime visual rules、runtime datasets、binding values 或实时值自动化。
- before/after 缩略图、ghost overlay、JSON diff。
- 修改父计划正文或把 U2 完成状态写回父计划。

## Existing Code Context

- U1 `CanvasIntent` 当前 kind：
  - `create_material_node`
  - `move_node`
  - `create_pipe`
  - `reconnect_pipe`
  - `set_node_text`
  - `set_node_name`
  - `set_device_info`
  - `unresolved_request`
- U1 `validateCanvasIntentCandidate` 只做 unknown 输入 shape validation；U2 必须补 context-aware validation。
- `AgentCanvasContext` 只有 redacted/budgeted 摘要；compiler 仍应使用 live `document` 做最终校验和 fingerprint。
- `context.materials` 是 provider 实际看到的 safe material catalog；candidate material type 不在其中时不能创建节点。
- `context.skipped` 可用于区分 material 真不存在和因为 budget 被省略。
- `classifyAgentCanvasScope` 对 selection target 会把选中 pipe 视为 writable，对 rect target 会把 pipe 作为 affected readonly/risky；U2 在 candidate 显式提供 endpoint ids 时可以进一步判断是否允许重连。
- 当前 selection target 的 scope helper 会把所有 pipe 放进 `affectedPipes`。U2 fingerprint 不应无条件使用
  这个完整列表，否则无关 pipe 变更会让 proposal stale；U2 需要定义更窄的 fingerprint pipe set。
- 现有 pipe schema 没有持久端点关系。`endpointNodeIds` 只能用于 proposal 校验和 diff 文案，executor 仍通过 `patchPipeFromWorldPoints` 更新几何。
- 已有 headless actions：
  - `addNodeFromMaterial`
  - `patchNodesVisual`
  - `patchNodeText`
  - `patchNodeDeviceInfo`
  - `addPipeFromWorldPoints`
  - `patchPipeFromWorldPoints`
  - `createHeadlessState`
  - `exportHeadlessDocument`
- 缺口：
  - 没有 `patchNodeName`。
  - 多数 patch actions 返回 `void`，executor 需要执行后检查 draft 状态，而不是依赖返回值。
  - `patchNodeText` 只适用于 text node；compiler 必须先判断。
  - `patchNodeDeviceInfo` 会 normalize whitespace；compiler 必须先做更严格的业务 validation，避免非法设备信息进入 document。

## Output Structure

```text
packages/editor-core/src/agent/
  proposal.ts
  diff.ts
  deviceInfoValidation.ts
  fingerprint.ts
  apply.ts
  __tests__/
    agent-proposal-compiler.test.ts
    agent-proposal-apply.test.ts
    agent-proposal-stale.test.ts
```

Existing files to modify:

```text
packages/editor-core/src/agent/types.ts
packages/editor-core/src/agent/index.ts
packages/editor-core/src/headless/node.ts
packages/editor-core/src/headless/index.ts
packages/editor-core/src/index.ts
packages/editor-core/src/__tests__/public-api-exports.test.ts
packages/editor-core/src/headless/__tests__/node-business-actions.test.ts
```

## High-Level Technical Design

```mermaid
flowchart LR
  Context["AgentCanvasContext"]
  Intents["candidate intents unknown[]"]
  Doc["EditorDocument"]
  Materials["MaterialItem[]"]
  Validate["semantic validation"]
  Diff["domain diff"]
  Fingerprint["target snapshot + fingerprint"]
  Proposal["AgentProposal"]
  Stale["stale check"]
  Draft["headless draft executor"]
  Next["nextDocument"]

  Context --> Validate
  Intents --> Validate
  Doc --> Validate
  Materials --> Validate
  Validate --> Diff
  Validate --> Proposal
  Doc --> Fingerprint
  Materials --> Fingerprint
  Context --> Fingerprint
  Fingerprint --> Proposal
  Proposal --> Stale
  Doc --> Stale
  Materials --> Stale
  Stale --> Draft
  Draft --> Next
```

核心执行顺序：

1. 用 U1 validator 把 unknown candidate 收窄为 v1 intent；非法 shape 进入 `validationIssues`。
2. 基于 proposal 生成时的 `context.target` 重新 classify live document，得到完整 target snapshot。
3. 对每个 candidate intent 做 material/scope/device/pipe/text 语义校验。
4. 合法 intent 转成 typed `AgentProposalStep`；非法或不可执行 intent 转成 validation issue、unresolved 或 risk diff item。
5. 从 proposal steps 构建 domain diff 和 target fingerprint。
6. apply 时重新计算 fingerprint；不匹配则返回 stale。
7. 匹配时创建 headless draft，调用 editor-owned actions，执行后校验结果，成功才返回 `nextDocument`。

## Contract Shape

### Proposal

建议 U2 定义：

```ts
export interface AgentProposal {
  agentRuntimeProtocolVersion: AgentRuntimeProtocolVersion;
  canvasIntentIrVersion: CanvasIntentIrVersion;
  target: AgentTargetSummary;
  targetSnapshot: AgentProposalTargetSnapshot;
  targetFingerprint: AgentTargetFingerprint;
  steps: AgentProposalStep[];
  domainDiff: AgentDomainDiff;
  validationIssues: AgentValidationIssue[];
  unresolved: AgentUnresolvedItem[];
  warnings: AgentValidationIssue[];
}
```

`AgentProposal` 不需要在 core 内生成时间戳或随机 proposal id。U3/U4 如需 UI key，可在 shell 层生成。

### Proposal Steps

建议 proposal step 使用 executor 友好的 discriminated union：

- `create_material_node`
  - `stepId`
  - optional `clientRef`
  - `materialType`
  - `dropWorld`：节点创建中心点，对齐现有 `addNodeFromMaterial` 语义
- `move_node`
  - `nodeId`
  - `from`
  - `toVisualTopLeft`：目标 `visual.x/y`，不是中心点
- `create_pipe`
  - `points`
  - optional `endpointNodeRefs`
- `reconnect_pipe`
  - `pipeId`
  - `points`
  - `endpointNodeRefs`
- `set_node_text`
  - `nodeRef`
  - `from`
  - `to`
- `set_node_name`
  - `nodeRef`
  - `from`
  - `to`
- `set_device_info`
  - `nodeRef`
  - `from`
  - `to`

`nodeRef` 必须是 typed ref，而不是裸字符串：`{ kind: "existing", nodeId }` 或
`{ kind: "created", clientRef }`。Candidate intent 的 `nodeId` / `endpointNodeIds` 仍是字符串，
但 compiler 必须先解析成 typed ref 后才进入 proposal step。`clientRef` 必须使用 reserved prefix
（建议 `created:`），且不能与现有 document node id 冲突；发生冲突时 proposal 产生 validation issue。
Executor 不把 clientRef 写进 document，只在 draft apply 期间映射到新创建的真实 id。

### Coordinate and Target Bounds Semantics

U2 必须把坐标语义写死，避免 create/move 混用 center 与 top-left：

- `create_material_node.position` 在 candidate IR 中解释为 `dropWorld`，即新节点中心点。
- `move_node.position` 在 candidate IR 中解释为目标 `visual.x/y` 左上角。
- move validation 必须用节点当前 width/height/scale 计算移动后的完整 bounds 是否仍在目标写入范围内。
- explicit rect target 的坐标写入必须完全落在 rect 内。
- selection target 没有天然写入矩形。U2 需从 selected writable non-pipe nodes 和 selected writable pipes 推导
  `selectionWriteBounds`，coordinate-bearing intents 只能写在该 bounds 内；如果没有可推导 bounds，或候选
  坐标越界，则返回 `coordinate_out_of_target` validation issue。UI 想支持空白区域搭建时应走 explicit rect。

### Domain Diff

Domain diff 应该是 UI-ready，但不包含 raw provider payload：

- `createdNodes`
- `movedNodes`
- `createdPipes`
- `reconnectedPipes`
- `textChanges`
- `nameChanges`
- `deviceInfoChanges`
- `unresolved`
- `risks`

每个 item 至少包含：

- `id` 或 `stepId`
- `safeSummary`
- 可选 `targetId`
- 可选 `before` / `after` 展示值
- 可选 `riskCodes` / `issueCodes`

U3/U4 可以直接按这些数组渲染，不需要理解 raw `CanvasIntent`。

### Stale Fingerprint

Fingerprint 应覆盖：

- `document.schemaVersion`
- proposal 生成时的 target summary
- 完整 target scope 中的 writable node ids 与关键实际字段：
  - id、type
  - visual x/y/width/height/rotation/scale/visible
  - name
  - deviceInfo
  - dataBinding count、runtimeVisualRule count
- fingerprinted pipe ids 与关键实际字段：
  - visual bounds
  - world points
  - geometry style flags
- material catalog 摘要：
  - type
  - name/category
  - defaultVisual width/height/renderType

实现建议使用 stable JSON serialize + 简单同步 hash，保持 browser-safe、Node-safe、可测试。不需要 async Web
Crypto。Fingerprint value 不用于安全加密，只用于 stale detection。

Fingerprint 的 pipe set 必须比 U1 selection `affectedPipes` 更窄：

- always include proposal 明确引用的 existing pipe。
- include selected writable pipe。
- explicit rect target 下 include 与 rect 相交的 affected pipe。
- selection target 下不要因为 U1 scope helper 返回了所有 pipe 就全部 fingerprint；无关 pipe 变更不应让 proposal stale。

### Apply Result

建议结果类型：

```ts
export type ApplyAgentProposalResult =
  | {
      ok: true;
      nextDocument: EditorDocument;
      summary: AgentProposalApplySummary;
    }
  | {
      ok: false;
      reason: "stale" | "apply_failed";
      issues: AgentValidationIssue[];
      stale?: AgentProposalStaleDetails;
    };
```

`apply_failed` 不能返回部分修改后的 `nextDocument`。因为所有操作都在 local draft 上执行，失败时直接丢弃 draft。

## Semantic Validation Rules

### Material Creation

- `materialType` 必须存在于 `context.materials`。
- 如果 full materials 中存在但 `context.materials` 不存在，且 `context.skipped` 表明 material 被预算省略，则返回 `material_budget_omitted` unresolved。
- 如果 full materials 和 context 都不存在，则返回 `material_not_found` unresolved。
- 不创建 placeholder。
- `position` 必须 finite。
- `position` 按 create center/dropWorld 处理。explicit rect target 下，中心点和新节点默认 visual bounds 必须落在
  target rect 内；selection target 下必须落在 `selectionWriteBounds` 内，否则返回 `coordinate_out_of_target`。

### Existing Node Operations

- `move_node`、`set_node_name`、`set_device_info` 默认只允许非 pipe writable nodes。
- `set_node_text` 只允许 writable text node；非 text node 返回 validation issue，不降级为 name change。
- 目标 node 不存在返回 `node_not_found`。
- node 存在但不在 target writable set 返回 `node_not_writable`。
- 对 created node 的后续 `set_node_name` / `set_device_info` / `set_node_text` 只能引用已声明 `clientRef`。
- `move_node` 不支持 created node ref；新建节点位置由 create step 决定。
- `move_node.position` 按目标 `visual.x/y` 左上角处理；移动后的完整 node bounds 必须仍在 target write bounds 内。

### Pipe Operations

- `create_pipe`：
  - points 至少两个 finite world points。
  - explicit rect target 下，points 必须全部在 target rect 内，除非 endpoint refs 均指向 writable/planned nodes 且风险被明确记录。
  - selection target 下，points 必须全部落在 `selectionWriteBounds` 内。
  - selection target 下，如果没有 endpoint refs，返回 `unknown_endpoint_relation` validation issue 并跳过；否则 from/to 必须是 writable existing node 或 planned created node。
- `reconnect_pipe`：
  - pipe 必须存在且是 `pipe_path`。
  - points 必须存在且至少两个 finite world points；只有 endpoint refs 不足以执行，因为当前 schema 没有 endpoint relation。
  - endpoint refs 必须提供 from/to，且都在 target writable/planned set 内。
  - pipe 不能跨目标边界；cross-boundary pipe 返回 risk/validation 并跳过。
  - pipe 未被 selection 选中或不在 rect affected scope 中时返回 `pipe_not_writable`。

### Device Info

默认 validation policy：

- `deviceId` trim 后非空。
- `deviceName` trim 后非空。
- `deviceId` 长度上限建议 64。
- `deviceName` 长度上限建议 120。
- `deviceId` 只允许 ASCII 字母、数字、`_`、`-`、`.`、`:`。
- `deviceId` 不能与目标 document 中其他节点已有 bound device id 重复。
- 同一 proposal 内不能把同一个 device id 分配给多个不同节点/ref。

校验失败时返回 validation issue/unresolved，不调用 `patchNodeDeviceInfo`。

### Forbidden Intents

U1 validator 已拒绝多数禁止 kind。U2 仍应防御 unknown runtime payload：

- compile 输入建议接受 `readonly unknown[]`，内部调用 `validateCanvasIntentCandidate`。
- shape invalid、delete、runtime、raw patch、private state mutation 都只进入 validation issues。
- applicable steps 永远只来自已通过 U1 shape validation 且通过 U2 semantic validation 的 intents。

### Intent Collision Policy

U2 必须定义同一 proposal 内多个 intent 写同一目标属性时的策略，不能留给实现者猜：

- 同一 target/ref 的同一属性重复写入且值不同，返回 `intent_conflict` validation issue，不产生对应 applicable step。
- 完全相同的重复 intent 可以去重为一个 step，并产生 warning；也可以按冲突处理，但实现必须选择一种并测试锁定。
- 不同属性可以共存，例如同一节点同时 `set_node_name` 和 `set_device_info`。
- `move_node` 对同一 node/ref 重复写入按同一属性冲突处理。

## Implementation Units

### U2.1 Proposal contracts, issue codes, and generated node refs

**Goal:** 建立 proposal public contract，并修补 U1 IR 对新建节点后续引用的表达缺口。

**Requirements:** R5, R9, R13-R15, R21.

**Dependencies:** U1.

**Files:**

- Modify: `packages/editor-core/src/agent/types.ts`
- Create: `packages/editor-core/src/agent/proposal.ts`
- Create: `packages/editor-core/src/agent/diff.ts`
- Modify: `packages/editor-core/src/agent/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify/Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-proposal-compiler.test.ts`

**Approach:**

- 扩展 `AgentValidationIssueCode`，至少加入：
  - `node_not_writable`
  - `pipe_not_found`
  - `pipe_not_writable`
  - `pipe_crosses_target_boundary`
  - `pipe_points_required`
  - `pipe_endpoint_out_of_scope`
  - `coordinate_out_of_target`
  - `node_type_not_text`
  - `generated_node_ref_missing`
  - `generated_node_ref_duplicate`
  - `generated_node_ref_conflict`
  - `device_info_invalid`
  - `device_id_duplicate`
  - `intent_conflict`
  - `proposal_stale`
  - `proposal_apply_failed`
- 为 `create_material_node` 增加 optional `clientRef`，validator 保留该字段。
- 明确 `clientRef` 是 `canvasIntentIrVersion: 1` 的 optional additive extension，不 bump protocol/IR version。
- 规定 `clientRef` 使用 reserved prefix，不能与 existing document node id 冲突；后续 `nodeId` /
  `endpointNodeIds` 字符串必须先解析为 typed `AgentNodeRef`。
- 定义 `AgentNodeRef`、`AgentProposalStep`、`AgentProposal`、`AgentDomainDiff`、`AgentProposalTargetSnapshot`、
  target bounds helper 等类型。
- root public export 只暴露 provider-neutral proposal 类型和 pure helpers，不暴露 provider/runtime/server 名称。

**Patterns to follow:**

- `packages/editor-core/src/agent/types.ts`
- `packages/editor-core/src/agent/index.ts`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`

**Test scenarios:**

- Happy path: root import 能访问 `compileAgentProposal` 类型入口、proposal/apply/stale 相关 pure helper。
- Happy path: `validateCanvasIntentCandidate` 保留 `create_material_node.clientRef`。
- Happy path: optional `clientRef` 不改变 `canvasIntentIrVersion`，旧 candidate 不带 `clientRef` 仍可编译。
- Edge case: duplicate `clientRef` 在 compile 阶段形成 `generated_node_ref_duplicate`。
- Edge case: `clientRef` 与 existing node id 或 reserved prefix 规则冲突时形成 `generated_node_ref_conflict`。
- Error path: set device/name/text 引用不存在的 generated ref 时形成 `generated_node_ref_missing`。

**Execution note:** 先用 public API/validator 测试锁住 contract patch，再实现类型和导出。

**Verification:**

- `pnpm -C packages/editor-core test -- public-api-exports`
- `pnpm -C packages/editor-core test -- agent-intent-validation`

### U2.2 Target snapshot, fingerprint, and stale check

**Goal:** 在 proposal 生成时记录 target snapshot，并在 apply 前可独立判断 stale。

**Requirements:** R16, R21-R22, AE5.

**Dependencies:** U2.1.

**Files:**

- Create: `packages/editor-core/src/agent/fingerprint.ts`
- Modify: `packages/editor-core/src/agent/proposal.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-proposal-stale.test.ts`

**Approach:**

- `createAgentProposalTargetSnapshot` 使用 `context.target` 重新 classify full document，不受 budget-trimmed safe context 限制。
- `createAgentTargetFingerprint` 对 snapshot 做 stable serialize/hash。
- `checkAgentProposalStale` 接收 proposal、current document、current materials，重新计算 fingerprint。
- live selection 不参与 stale check；只能使用 proposal 中保存的 target summary/snapshot。
- selection target 下 fingerprint pipe set 不能等于 U1 `affectedPipes` 全量；只覆盖 proposal 引用或 selected writable pipes。
- material catalog 变化也应 stale，因为 created node 默认 visual/name 依赖 material。
- 输出 stale details 包含 expected/current fingerprint value 和 safe summary，不暴露 raw provider payload。

**Patterns to follow:**

- `packages/editor-core/src/agent/scope.ts`
- `packages/editor-core/src/headless/document.ts`

**Test scenarios:**

- Happy path: proposal 生成后 live selection 改变但 document/materials 不变，`checkAgentProposalStale` 仍为 false。
- Edge case: 目标节点位置变化后 stale。
- Edge case: 目标节点 device info/name 变化后 stale。
- Edge case: affected pipe world points 变化后 stale。
- Edge case: selection target 下无关 pipe 变化不 stale。
- Edge case: material default visual 或 type list 变化后 stale。
- Error path: stale issue code 为 `proposal_stale`，且 apply 不返回 `nextDocument`。

**Execution note:** 先写 stale tests，确认 selection-independent 与 document-change stale 两条路径都红，再实现 fingerprint。

**Verification:**

- `pnpm -C packages/editor-core test -- agent-proposal-stale`

### U2.3 Headless node name action and device info validation

**Goal:** 补足 editor-owned node name patch，并把设备信息 validation 独立成可测试 policy。

**Requirements:** R5, R21-R22.

**Dependencies:** U2.1.

**Files:**

- Create: `packages/editor-core/src/agent/deviceInfoValidation.ts`
- Modify: `packages/editor-core/src/headless/node.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify/Test: `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-proposal-compiler.test.ts`

**Approach:**

- 新增 `patchNodeName(state, { id, name })`：
  - missing node no-op。
  - trim name。
  - no-op 不 checkpoint。
  - changed 时 capture history checkpoint 并替换 node。
- device validation 不直接写 state，只返回 normalized value 或 typed issues。
- 默认 policy 覆盖空值、长度、非法字符、document 内重复 ID、proposal 内重复 ID。
- `patchNodeDeviceInfo` 保持现有 normalize 行为；U2 compiler 在调用前保证只传合法值。

**Patterns to follow:**

- `packages/editor-core/src/headless/node.ts`
- `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`
- `packages/editor-core/src/headless/nodesVisual.ts` 的 no-op + checkpoint 语义。

**Test scenarios:**

- Happy path: `patchNodeName` 更新 name 并产生一次 history checkpoint。
- Edge case: same trimmed name no-op，不清 redo。
- Error path: missing node no-op。
- Happy path: device info validation trim 后通过。
- Error path: blank device id/name、非法字符、超长字段、重复 device id 返回 typed issue。

**Execution note:** 先补 headless/action tests，再补 compiler 侧 validation tests。

**Verification:**

- `pnpm -C packages/editor-core test -- node-business-actions`
- `pnpm -C packages/editor-core test -- agent-proposal-compiler`

### U2.4 Proposal compiler semantic validation

**Goal:** 将 candidate intents 编译为 applicable steps、validation issues、unresolved、warnings 和 domain diff。

**Requirements:** R5-R15, AE1-AE4.

**Dependencies:** U2.1, U2.2, U2.3.

**Files:**

- Modify: `packages/editor-core/src/agent/proposal.ts`
- Modify: `packages/editor-core/src/agent/diff.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-proposal-compiler.test.ts`

**Approach:**

- `compileAgentProposal` 建议签名：

```ts
export function compileAgentProposal(options: {
  document: EditorDocument;
  materials: readonly MaterialItem[];
  context: AgentCanvasContext;
  candidateIntents: readonly unknown[];
  deviceInfoPolicy?: Partial<AgentDeviceInfoValidationPolicy>;
}): AgentProposal;
```

- 内部先调用 `validateCanvasIntentCandidate`，再做 semantic validation。
- 使用 full document + `context.target` 重新 classify scope，用于权限判断和 fingerprint。
- 使用 `context.materials` 判断 provider 可见 materials；使用 full `materials` 执行 headless draft。
- 对 create intent 建立 `clientRef -> proposal step` 映射，后续 node id 字段可解析为 existing 或 created ref。
- 解析后的 proposal step 使用 typed `AgentNodeRef`，不让 executor 处理裸字符串歧义。
- 明确 create/move 坐标语义：create `position` -> center/dropWorld；move `position` -> visual top-left。
- 根据 explicit rect 或 derived `selectionWriteBounds` 校验 coordinate-bearing intents。
- 检测同一 target/ref 同一属性的重复写入冲突。
- Applicable steps 建议按依赖排序：
  1. create material nodes
  2. existing node moves
  3. text/name/device changes
  4. create pipes
  5. reconnect pipes
- 任何非法步骤都不进入 `steps`，但必须进入 domain diff 的 risk/unresolved 或 validation item，便于 UI 解释。
- Domain diff 由 proposal steps 和 skipped/issue/unresolved 统一构建，不让 U3/U4 反推 raw intents。

**Patterns to follow:**

- `packages/editor-core/src/agent/materials.ts`
- `packages/editor-core/src/agent/scope.ts`
- `packages/editor-core/src/agent/types.ts`
- `packages/editor-core/src/headless/pipes.ts`

**Test scenarios:**

- Happy path: 小型泵站 candidate intents 生成新增水箱、泵、阀门、两条管道、名称/设备信息 diff，且原 document 不变。
- Happy path: set existing text node 生成 text diff。
- Edge case: material 缺失只产生 unresolved，不产生 create step。
- Edge case: material 被 context budget 省略时产生 `material_budget_omitted` unresolved。
- Edge case: selection target 下 create/move/pipe 坐标越过 derived write bounds 时产生 `coordinate_out_of_target`。
- Edge case: move 使用 top-left 语义，不能产生 half-width/half-height 漂移。
- Edge case: 范围外 node move/set name/set device 被跳过并产生 `node_not_writable`。
- Edge case: non-text node 的 `set_node_text` 产生 `node_type_not_text`，不改 name。
- Edge case: selection target 下 create pipe 缺少 endpoint refs 时产生 `unknown_endpoint_relation` 并跳过。
- Edge case: reconnect pipe 缺少 points 时产生 `pipe_points_required` 并跳过。
- Edge case: 跨范围 pipe reconnect 产生 risk/validation 并跳过。
- Error path: delete/raw/runtime/private-state candidate 只进入 validation issues，不进入 steps。
- Error path: duplicate generated refs 或 missing generated refs 不进入 steps。
- Error path: 同一 node/ref 的重复 move/name/device 写入值不同，产生 `intent_conflict`。

**Execution note:** 这是 U2 的核心行为单元，按 test-first 做；每个 product acceptance example 至少有一个 focused assertion。

**Verification:**

- `pnpm -C packages/editor-core test -- agent-proposal-compiler`

### U2.5 Draft executor and atomic apply

**Goal:** 应用已确认 proposal 时，在 headless draft 中执行 steps，成功返回 `nextDocument`，失败或 stale 时不返回部分结果。

**Requirements:** R13, R16, R21-R22, AE5.

**Dependencies:** U2.1-U2.4.

**Files:**

- Create: `packages/editor-core/src/agent/apply.ts`
- Modify: `packages/editor-core/src/agent/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-proposal-apply.test.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-proposal-stale.test.ts`

**Approach:**

- `applyAgentProposalToDocument` 建议签名：

```ts
export function applyAgentProposalToDocument(options: {
  proposal: AgentProposal;
  document: EditorDocument;
  materials: readonly MaterialItem[];
}): ApplyAgentProposalResult;
```

- 函数开头调用 `checkAgentProposalStale`。
- stale 时返回 `{ ok: false, reason: "stale" }`，不创建 draft、不返回 `nextDocument`。
- 非 stale 时创建 `createHeadlessState({ initialDocument: document, initialState: { materials } })`。
- 对 create node step 调用 `addNodeFromMaterial`，记录 `clientRef -> actualNodeId`。
- 对 typed existing/created node refs 解析到 actual node id 后调用 headless actions。
- 对 pipe steps 调用 `addPipeFromWorldPoints` / `patchPipeFromWorldPoints`。
- 每步执行后检查 draft 中的目标结果；如果任何一步未达到预期，返回 `apply_failed` 并丢弃 draft。
- 成功后 `exportHeadlessDocument(draft)`，返回 apply summary：
  - applied step count
  - created node ids
  - created pipe ids
  - changed node ids
  - changed pipe ids
- 不在 executor 中处理 Vue/React history；history checkpoint 由 U3/U4 一次性提交 `nextDocument` 时完成。

**Patterns to follow:**

- `packages/editor-core/src/headless/state.ts`
- `packages/editor-core/src/headless/document.ts`
- `packages/editor-core/src/headless/node.ts`
- `packages/editor-core/src/headless/pipes.ts`

**Test scenarios:**

- Happy path: pump station proposal apply 返回 next document，原 document 不变。
- Happy path: created node clientRef 可被后续 name/device/pipe steps 使用。
- Happy path: move step 按 visual top-left 应用，与 create drop center 语义分开。
- Happy path: next document 可用 headless state 模拟 apply + undo 回到应用前 document。
- Edge case: no applicable steps 时 apply 成功返回与原 document 等价的 next document，summary count 为 0。
- Error path: apply 前目标节点移动导致 stale，不返回 next document。
- Error path: apply 期间 material 不存在或 draft action 未产生预期结果，返回 `apply_failed`，不返回部分 next document。

**Execution note:** stale 和 atomicity 必须有负向测试；不要只断言 happy path document 变化。

**Verification:**

- `pnpm -C packages/editor-core test -- agent-proposal-apply`
- `pnpm -C packages/editor-core test -- agent-proposal-stale`
- `pnpm -C packages/editor-core test -- pipe-commit-actions`

### U2.6 Public API, dependency boundary, and focused core verification

**Goal:** 收口 U2 导出、依赖边界和 focused verification，确保 U2 不破坏 U1 provider-neutral contract。

**Requirements:** R9, R21-R23.

**Dependencies:** U2.1-U2.5.

**Files:**

- Modify/Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Verify/Test: `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`
- Verify: `packages/editor-core/src/agent/index.ts`
- Verify: `packages/editor-core/src/index.ts`

**Approach:**

- Root export 增加：
  - `compileAgentProposal`
  - `checkAgentProposalStale`
  - `applyAgentProposalToDocument`
  - proposal/diff/fingerprint/apply result public types
  - `patchNodeName`
- 确认不导出 provider/server/runtime package helper。
- 确认 new core files 不 import Vue/React/Pinia/provider SDK/AI SDK/MCP/runtime package。
- U2 完成后至少跑 focused core gates，再跑 typecheck。

**Patterns to follow:**

- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`

**Test scenarios:**

- Happy path: public API 暴露 U3/U4 所需 proposal/apply/stale 函数。
- Error path: core public API 仍不暴露 DeepSeek/provider/server/raw prompt/raw response 名称。
- Error path: dependency boundary 捕获任何 provider/runtime/UI import。

**Execution note:** 这是收口单元；先跑 focused tests，再跑 typecheck，不在这里引入新行为。

**Verification:**

- `pnpm -C packages/editor-core test -- public-api-exports`
- `pnpm -C packages/editor-core test -- runtime-dependency-boundary`
- `pnpm -C packages/editor-core typecheck`

## Sequencing

1. U2.1：先修 proposal 合同、issue codes、generated ref 表达，避免后续测试写在错误 API 上。
2. U2.2：实现 target snapshot/fingerprint/stale，给 compiler/apply 建立共同基线。
3. U2.3：补 headless `patchNodeName` 和 device info validation，锁住 editor-owned 写入边界。
4. U2.4：实现 compiler semantic validation 和 domain diff。
5. U2.5：实现 draft executor 和 atomic apply。
6. U2.6：收口 public API、dependency boundary 和 focused verification。

## Verification Matrix

| Area | Test file | Required proof |
| --- | --- | --- |
| Contract/public API | `public-api-exports.test.ts` | root export 暴露 proposal/apply/stale pure functions，不暴露 provider/server/raw payload |
| Generated refs | `agent-proposal-compiler.test.ts` | create node `clientRef` 可被后续 name/device/pipe steps 引用，duplicate/missing ref 被拒绝 |
| Coordinate semantics | `agent-proposal-compiler.test.ts` / `agent-proposal-apply.test.ts` | create 使用 center/dropWorld，move 使用 visual top-left，selection 越界坐标被拒绝 |
| Domain compiler | `agent-proposal-compiler.test.ts` | pump station、unknown material、scope protection、delete rejection、text/name/device diff |
| Intent collisions | `agent-proposal-compiler.test.ts` | 同一 target/ref 同一属性的冲突写入不进入 applicable steps |
| Device validation | `agent-proposal-compiler.test.ts` | blank/illegal/duplicate/too-long device info 不进入 applicable steps |
| Stale | `agent-proposal-stale.test.ts` | document/material target fingerprint 改变时 stale，live selection 和无关 pipe 改变不 stale |
| Draft apply | `agent-proposal-apply.test.ts` | apply 返回 next document，原 document 不变，failure 不返回 partial next document |
| Headless name action | `node-business-actions.test.ts` | `patchNodeName` no-op/checkpoint 行为符合 headless action patterns |
| Pipe actions parity | `pipe-commit-actions.test.ts` | U2 没有破坏现有 pipe create/patch 行为 |
| Dependency boundary | `runtime-dependency-boundary.test.ts` | core 仍不依赖 UI/provider/AI/MCP/runtime package |

Suggested focused commands:

- `pnpm -C packages/editor-core test -- agent-proposal`
- `pnpm -C packages/editor-core test -- node-business-actions`
- `pnpm -C packages/editor-core test -- pipe-commit-actions`
- `pnpm -C packages/editor-core test -- public-api-exports`
- `pnpm -C packages/editor-core test -- runtime-dependency-boundary`
- `pnpm -C packages/editor-core typecheck`

## Handoff Contracts

### To U3/U4

Vue/React UI should receive:

- `compileAgentProposal`
- `AgentProposal`
- `AgentDomainDiff`
- `checkAgentProposalStale`
- `applyAgentProposalToDocument`
- `ApplyAgentProposalResult`
- validation/unresolved/warning shape from U1/U2

UI responsibilities left for U3/U4:

- Preview/display mode 禁止 apply。
- Drawer state machine、focus management、keyboard interaction。
- 把 `nextDocument` 作为一次 Vue store checkpoint 或 React controller checkpoint 提交。
- apply 成功后清空或重置 selection。
- 不把 raw prompt/provider payload 放入 timeline 或 proposal display。

### To U5

Runtime package should receive:

- 已确定的 `CanvasIntent` semantics，包括 optional `clientRef`。
- `clientRef` 是 v1 optional additive extension；U5 schema 可以输出，但旧 runtime 不输出时仍兼容。
- `create_material_node.position` 表示 center/dropWorld；`move_node.position` 表示 target visual top-left。
- candidate intents 仍只是候选；runtime 不需要实现 core semantic validation。
- Provider schema/profile 应鼓励输出 endpoint refs 和 pipe points，特别是 selection target 下的 pipe 操作。

Runtime package must not:

- 依赖 provider schema 作为唯一 validation。
- 返回 raw provider response/reasoning/raw prompt。
- 让 provider 选择持久 document node id；只能使用 U2 `clientRef`。

### To U6

Docs should describe:

- Proposal compiler 是 core deterministic trust boundary。
- Domain diff 不是 JSON diff。
- Stale check 绑定 proposal 生成时 target snapshot，不读 live selection。
- `.env`、provider adapter、endpoint guard 均不属于 core/U2。

## Implementation-Time Unknowns

- `clientRef` 的精确字段名可调整，但必须满足：provider 不写持久 node id、compiler 能关联新建节点后续
  name/device/pipe steps、duplicate/missing/conflicting ref 有 typed issue，并且不 bump v1 protocol/IR version unless
  implementation deliberately chooses a breaking change。
- Fingerprint hash 算法只需 deterministic 和 browser-safe，不要求 cryptographic。
- Device id 默认字符集如需适配业务，可通过 policy 配置放宽；默认应保守。
- Rect target 下 create pipe points 是否必须全部落入 rect，可按实现中最安全的规则处理；如果允许端点在 planned nodes 上解释，必须产生可展示 risk。
- `set_node_name` 对 pipe node 是否允许：默认按“设备节点”语义限制为非 pipe；如实现决定允许 pipe name，必须在 domain diff 中明确区分 pipe name change，避免混淆设备名称。

## Definition of Done for U2

- Core root export 暴露 proposal compiler、domain diff、stale check 和 draft executor 的 provider-neutral public API。
- Candidate intents 经过 U1 shape validation 和 U2 semantic validation 后才可能进入 applicable steps。
- `clientRef` 语义明确、无 existing id 歧义，并保持 v1 optional additive compatibility。
- Create/move 坐标语义明确，selection target 的坐标写入不会越过 derived target write bounds。
- 同一 target/ref 同一属性的冲突写入有 deterministic policy 和测试。
- Unknown material、budget omitted material、范围外对象、跨范围 pipe、删除/runtime/raw patch/private-state intent 均不会写入 document。
- Domain diff 分组覆盖新增设备、移动设备、新增管道、重连管道、文本/名称/设备信息变更、unresolved 和风险提示。
- Proposal target fingerprint 覆盖 schemaVersion、target content、affected pipes 和 material catalog。
- Live selection 和无关 pipe 改变不影响 apply；target document/material 或 proposal 相关 pipe 变化会 stale。
- `applyAgentProposalToDocument` 只在 local headless draft 中调用 editor-owned actions，成功返回 `nextDocument`，失败/stale 不返回 partial document。
- `patchNodeName` 存在并遵循 headless no-op/checkpoint 语义。
- 设备 ID/名称 validation 覆盖空值、长度、非法字符和重复 ID。
- 原 document 在 compile 和 apply 失败/stale 路径中保持不变。
- Core dependency boundary 仍阻止 provider SDK、AI SDK、MCP、UI packages 和 runtime package 进入 core。
- Focused U2 tests 和 `packages/editor-core` typecheck 通过。
