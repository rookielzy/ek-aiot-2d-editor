---
title: "feat: Detail Agent Action Surface U1 core contracts"
type: feat
status: active
date: 2026-07-09
origin: docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md
architecture: docs/agent-action-surface-architecture.md
scope: U1 only
---

# feat: Detail Agent Action Surface U1 core contracts

## Overview

本文档细化父计划 U1：`Core Agent Contracts, Safe Context, and IR`。目标是在
`@ek-aiot/2d-editor-core` 中建立 provider-neutral 的 Agent 合同、Canvas Intent IR、safe
context、redaction、budget、scope/material 摘要、runtime protocol 和 timeline 类型。

U1 的交付物是“可被 UI 与 runtime package 共同依赖的 core 公共合同”，不是完整 Agent
proposal 能力。它必须让 U2 能在确定的 intent/context 合同上实现 proposal compiler、domain
diff、stale check 和 draft executor，也必须让 U5 的 runtime package 直接 import/re-export core
协议类型，而不是复制一套平行 wire protocol。

## Source Documents

- 父计划：`docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md`
- 架构设计：`docs/agent-action-surface-architecture.md`
- 现有 core 架构：`docs/architecture.md`

## Problem Frame

父计划已经明确：Agent v1 只能通过可审查 proposal 修改受限画布区域，不能直接写
`EditorDocument` JSON、Konva 对象、Pinia state、React state 或私有编辑器实现。真正接入 UI 和
provider 前，core 需要先拥有一套稳定、框架无关、provider-neutral 的动作合同。

当前仓库已有：

- `EditorDocument`、`NodeInstance`、`MaterialItem` 等 schema 类型。
- headless actions，例如新增 material node、patch device info、patch node text、add/patch pipe。
- runtime dataset 与 binding values 的既有边界。
- core dependency boundary 测试，防止 provider SDK、AI SDK、MCP SDK 进入 core。

当前仓库没有：

- `packages/editor-core/src/agent/` 模块。
- Agent safe context builder。
- Canvas Intent IR。
- runtime proposal request/response 协议版本。
- Agent timeline、validation issue、unresolved item 的统一类型。

U1 要解决的是：先把这些合同固定下来，并用测试证明它们不会泄漏运行态敏感数据，也不会引入
provider/runtime 依赖。

## Requirements Trace

- R1-R4：通过 `AgentCanvasTarget`、scope 分类和 writable/readonly summary 表达目标范围与范围外只读上下文。
- R5-R9：通过 `CanvasIntent` union 和 candidate intent validation 限定 v1 可表达动作，并拒绝删除、runtime、raw patch、Konva/store/private state intent。
- R10-R12：通过 material summary、material match result 和 unresolved item 表达材料匹配边界。
- R18-R20：通过 provider-neutral timeline event 和 safe tool summary 类型约束 UI 可展示分析过程，避免 raw provider/debug payload。
- R23：core 不 import provider SDK、AI SDK、MCP SDK、runtime package 或 UI 包。
- R24-R25：通过 redaction policy 与 budget policy 生成脱敏且预算受控的 safe context。
- R26-R29：通过 core public runtime client/protocol/version 类型为后续 runtime package 保留可发布边界。
- R30-R31：U1 只定义 prompt/log 安全相关的 protocol/timeline 禁止字段和 error shape；真正 prompt redaction 与 logger 执行留给 U5 server boundary。
- AE1-AE4：U1 提供 intent/context/material/scope 校验基础；proposal diff/apply 验收由 U2+UI 单元完成。
- AE6-AE7：U1 覆盖 safe context redaction/budget 与 protocol compatibility 的核心测试基础。

## Scope Boundaries

U1 包含：

- 新增 `packages/editor-core/src/agent/**` provider-neutral core 模块。
- 定义并导出 Agent public contract。
- 从 `EditorDocument`、materials 和 target 构建 safe context。
- 对 candidate intent 做输入级 validation/type guard。
- 对 scope、material、redaction、budget、protocol compatibility 建立单元测试。
- 更新 core public API 与 dependency boundary 测试。

U1 不包含：

- `compileAgentProposal`、domain diff、proposal stale fingerprint、draft executor。
- 新增 `patchNodeName` headless action。
- Vue/React Agent Drawer 或 store/controller apply path。
- `packages/editor-agent-runtime` 包、DeepSeek adapter、endpoint guard、prompt redaction、safe logger。
- 真实 provider 调用、prompt 模板、chain/tool orchestration。
- 文档站和旧 Agent 文档清理。

## Existing Code Context

- Schema source：`packages/editor-core/src/types/schema.ts`
  - `MaterialItem.type` 是材料可执行 key。
  - `NodeInstance.type === "pipe_path"` 且存在 `geometryData.kind === "pipe_path"` 时表示管道。
  - 当前 pipe schema 没有持久端点关系；已有管道只能基于 geometry world points/bbox 做范围摘要，不能从 document 可靠推出 from/to 节点。
  - `runtimeDatasets` 存在于 `EditorDocument`，但 runtime dataset test response 和 runtime variable values 不属于 document。
- Headless actions：`packages/editor-core/src/headless/index.ts`
  - 已有 `addNodeFromMaterial`、`patchNodeDeviceInfo`、`patchNodeText`、`addPipeFromWorldPoints`、`patchPipeFromWorldPoints`。
  - U2 如需设置 `NodeInstance.name`，再新增 editor-owned `patchNodeName`。
- Dependency guard：`packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`
  - 已扫描 core package.json 与 source imports。
- Public API guard：`packages/editor-core/src/__tests__/public-api-exports.test.ts`
  - 需要补充 Agent public contract 的存在性断言。

## Output Structure

```text
packages/editor-core/src/agent/
  types.ts
  context.ts
  scope.ts
  materials.ts
  redaction.ts
  budget.ts
  protocol.ts
  runtime.ts
  timeline.ts
  index.ts
  __tests__/
    agent-context.test.ts
    agent-context-redaction.test.ts
    agent-context-budget.test.ts
    agent-protocol.test.ts
    agent-intent-validation.test.ts
```

Existing files to modify:

```text
packages/editor-core/src/index.ts
packages/editor-core/src/__tests__/public-api-exports.test.ts
packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts
```

## High-Level Technical Design

```mermaid
flowchart LR
  Schema["EditorDocument + MaterialItem"]
  Target["AgentCanvasTarget"]
  Redaction["Redaction Policy"]
  Budget["Budget Policy"]
  Scope["scope.ts"]
  Materials["materials.ts"]
  Context["AgentCanvasContext"]
  Runtime["AgentRuntime protocol"]
  Intent["CanvasIntent IR"]
  Validate["candidate intent validation"]

  Schema --> Scope
  Target --> Scope
  Schema --> Materials
  Redaction --> Context
  Budget --> Context
  Scope --> Context
  Materials --> Context
  Context --> Runtime
  Runtime --> Intent
  Intent --> Validate
```

关键设计边界：

- `context.ts` 只生成 provider-safe 摘要，不调用 provider。
- `protocol.ts` / `runtime.ts` 是 runtime package 和 UI 的唯一 wire contract 来源。
- `types.ts` 可承载跨模块基础类型，但避免变成无边界 dump；实现 helper 放到对应模块。
- U1 的 validation 只回答“这个 candidate intent 是否属于 v1 合法输入形状和安全类别”；不生成 proposal steps。

## Contract Shape

### Canvas Intent IR

U1 定义 v1 `CanvasIntent` discriminated union，建议 kind：

| Kind | 用途 | U1 校验重点 |
| --- | --- | --- |
| `create_material_node` | 用当前 material type 创建节点 | material type 字段 shape 合法；catalog existence/ambiguity 由 U1.4/U1.6 context-aware helper 校验 |
| `move_node` | 移动已有节点 | node id 非空；目标位置 finite；范围写权限由 U2 编译时最终判断 |
| `create_pipe` | 新增管道 | points 至少两个 finite world points；可选 endpoint node ids |
| `reconnect_pipe` | 重连已有管道路径 | pipe id 非空；endpoint node ids/points shape 合法 |
| `set_node_text` | 设置文本节点内容 | node id 非空；text 字符串；是否为文本节点留给 U2 结合 document 判断 |
| `set_node_name` | 设置 `NodeInstance.name` | node id 非空；name 字符串 |
| `set_device_info` | 设置设备 ID/名称 | node id 非空；device fields 字符串；具体业务校验留给 U2 |
| `unresolved_request` | 记录不可应用请求 | reason/code/safe summary 必须脱敏且可展示，不允许 raw/source text |

明确拒绝的输入：

- `delete_node`、`delete_pipe` 或任何删除 intent。
- 修改 `runtimeDatasets`、runtime visual rules、binding values、dataset responses 的 intent。
- `raw_json_patch`、`konva_mutation`、`pinia_mutation`、`react_state_mutation` 等直接绕过动作面的 intent。
- 未知 kind。

U1 的 candidate validation 分两层：

- Shape validation：只验证 intent kind、字段类型、finite number、非空 ID 等可在 `unknown` 输入上判断的内容。
- Context-aware validation：结合 safe context/material catalog 判断 material type 是否存在、是否被 budget 裁剪、节点是否在候选范围内。U1 只提供基础 helper；是否进入 proposal applicable steps 由 U2 最终决定。

### Agent Canvas Context

`AgentCanvasContext` 应包含：

- protocol/IR version metadata。
- target summary：selected node IDs 或 explicit world rect。
- writable node summaries。
- affected pipe summaries。
- readonly external context summaries。
- material summaries。
- redaction metadata。
- budget metadata。
- warnings/skipped summaries/unresolved items。

额外业务上下文必须是结构化数组，而不是任意 JSON blob。建议 item shape 为：

- `kind`：`customer`、`site`、`asset`、`area`、`note` 等受控字符串。
- `label`：可读标签，必须走 redaction。
- `identifier`：业务标识，默认 mask/omit。
- `description`：可选短摘要，受字符预算限制。

未知嵌套 object 默认拒绝或摘要化为 skipped summary，避免 extra context 成为未脱敏 payload 通道。

不得包含：

- `bindingValues` 或任何 runtime values。
- dataset test response、request result、resolved runtime variables。
- cookies、authorization header resolved values、provider secrets。
- Konva instance、canvas transient state。
- 默认未脱敏设备 ID、设备名称、节点真实名称、客户/站点/资产标识。

### Redaction Policy

`AgentContextRedactionPolicy` 字段级支持：

- `include`：原样进入 provider context。
- `mask`：稳定占位，例如 `node-1`、`device-1`、`site-1`。
- `omit`：字段不进入 context。

覆盖字段：

- node name。
- device ID。
- device name。
- material name。
- material category。
- extra business context 中的 customer/site/asset identifiers。

默认策略：

- 业务标识默认 `mask` 或 `omit`。
- playground demo 只有显式传入 include policy 时才可原样发送演示字段。
- masking 应稳定，同一次 context build 中相同输入映射到相同占位。

### Budget Policy

`AgentContextBudgetPolicy` 只约束 safe context 构建，至少包含：

- max writable nodes。
- max readonly context nodes。
- max affected pipes。
- max materials。
- max extra context items。
- max safe context chars。

`AgentSafeSummaryBudgetPolicy` 或等价 timeline helper 约束 runtime/timeline safe summary，至少包含：

- max timeline summary chars。
- max tool input summary chars。
- max tool output summary chars。

超预算行为：

- 按稳定顺序裁剪，避免同一输入每次输出漂移。
- 产生 `context_budget_exceeded` warning。
- 被省略节点、管道、材料、extra context 进入 skipped summary。
- 如果材料因预算省略，后续 material match 可返回 unresolved。

### Runtime Protocol

U1 定义：

- `agentRuntimeProtocolVersion`
- `canvasIntentIrVersion`
- `AgentRuntimeClient`
- `AgentRuntimeProposeRequest`
- `AgentRuntimeProposeResponse`
- `AgentRuntimeError`
- `AgentSafeSummaryBudgetPolicy` 或等价 safe summary budget 类型
- `checkAgentRuntimeCompatibility`

Runtime request 必须明确包含用户 prompt，并把它标记为敏感输入：

- `userPrompt` / `prompt`：raw user prompt，只允许传到 host runtime server boundary。
- core/UI/runtime response/timeline 不得记录或回传 raw prompt。
- U5 server 在 provider call 前执行 prompt redaction；redacted prompt 才能进入 provider payload。
- `promptMetadata` 只能承载 locale、source、correlation id 等非敏感描述，不能替代 prompt 字段。

不兼容行为：

- typed issue code 为 `agent_runtime_incompatible`。
- issue 必须包含 expected/received version summary。
- U5 server/client 后续必须在不兼容时停止 provider call；U1 只提供可复用 check。

### Timeline Event

U1 timeline 是 provider-neutral UI contract，不是 provider raw event，也不是 MCP tool log。

事件建议包含：

- event id。
- phase：`read_context`、`match_materials`、`generate_layout`、`validate_scope`、`build_proposal`、`provider_call` 等。
- status：`pending`、`running`、`completed`、`warning`、`error`。
- short safe summary。
- optional safe tool summary：tool name、redacted input summary、output count、validation issue count、unresolved count。

禁止字段：

- raw prompt。
- raw provider response。
- chain-of-thought/reasoning。
- complete safe context。
- API key、authorization header、cookies。
- 未脱敏业务标识。

U1.7 应提供 timeline/safe summary sanitizer 或 truncate helper，执行 `maxTimelineSummaryChars` 一类预算；U1.6 的 context builder 只负责 safe context 自身的字符预算。

## Implementation Units

### U1.1 Public agent module scaffold and exports

**Goal:** 建立 `packages/editor-core/src/agent/` 模块骨架和 root public export，形成后续子单元稳定落点。

**Requirements:** R23, R26-R29.

**Dependencies:** None.

**Files:**

- Create: `packages/editor-core/src/agent/index.ts`
- Create: `packages/editor-core/src/agent/types.ts`
- Modify: `packages/editor-core/src/index.ts`
- Modify/Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`

**Approach:**

- 先导出最小常量与类型占位，避免后续文件互相循环依赖。
- Root API 只导出 provider-neutral 类型、常量和 pure helper。
- Public API 测试断言 Agent contract 存在，同时继续断言 UI/provider/server 符号不存在。

**Patterns to follow:**

- `packages/editor-core/src/index.ts`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`

**Test scenarios:**

- Happy path: root import 可访问 agent module entry、protocol version 和 IR version。
- Edge case: root import 不暴露 DeepSeek/provider/runtime package/server handler 符号。

**Verification:**

- `packages/editor-core/src/index.ts` 的 Agent 导出边界清晰，无内部路径导入要求。

### U1.2 CanvasIntent IR and candidate validation

**Goal:** 定义 v1 Canvas Intent IR，并提供 `unknown` 输入到 typed validation issue 的收窄路径。

**Requirements:** R5-R9, R28.

**Dependencies:** U1.1.

**Files:**

- Modify: `packages/editor-core/src/agent/types.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-intent-validation.test.ts`

**Approach:**

- 使用 discriminated union 表达 v1 intent kind。
- 增加 `AgentValidationIssue`、`AgentUnresolvedItem`、candidate validation result 类型。
- 输入解析使用 `unknown` + type guard，不使用 `any`。
- 删除、runtime binding/dataset、raw patch、Konva/store/private state 等 intent 返回 typed issue。
- 本单元只做 shape validation；material catalog existence/ambiguity 校验归 U1.4/U1.6。

**Patterns to follow:**

- `packages/editor-core/src/utils/editorDocumentCodec.ts` 的 unknown/json 收窄风格。
- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts` 对 forbidden surface 的命名方式。

**Test scenarios:**

- Happy path: 每个 v1 kind 的最小合法 candidate 可被识别。
- Edge case: non-finite point、空 node id、空 material type、points 少于两个时返回 validation issue。
- Error path: 删除、runtime dataset、binding values、raw JSON patch、Konva mutation、未知 kind 被拒绝。
- Error path: `unresolved_request` 只能携带 safe/redacted summary，不能携带 raw/source text 字段。

**Verification:**

- U2 可以直接消费 `CanvasIntent` 和 validation issue 类型，不需要重新声明 IR。

### U1.3 Scope and pipe classification

**Goal:** 从 document + target 生成范围分类，让 safe context 区分 writable 与 readonly 外部上下文。

**Requirements:** R2-R4, R8, AE3.

**Dependencies:** U1.1.

**Files:**

- Create: `packages/editor-core/src/agent/scope.ts`
- Modify/Test: `packages/editor-core/src/agent/__tests__/agent-context.test.ts`

**Approach:**

- 定义 `AgentCanvasTarget`：selected node IDs 或 world rect。
- selected IDs 模式：选中节点为 writable；未选节点作为 readonly context 候选。
- rect 模式：完整落入 rect 的非 pipe 节点为 writable；部分跨界节点只读或 skipped/risky。
- 管道通过 `type === "pipe_path"` 与 `geometryData.kind === "pipe_path"` 识别。
- 计算 pipe world points/bbox，并把路径或 bbox 跨范围的 pipe 标记为 risky/read-only。
- 不从现有 pipe geometry 猜测持久端点关系。只有 candidate intent 显式提供 endpoint node IDs 时，后续 context-aware validation 才能判断端点是否在范围内；无法判断时输出 `unknown_endpoint_relation` risk。

**Patterns to follow:**

- `packages/editor-core/src/types/schema.ts`
- `packages/editor-core/src/headless/pipes.ts`
- `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`

**Test scenarios:**

- Happy path: selected target 下选中节点 writable，范围外节点 readonly。
- Happy path: rect target 下完整落入 rect 的节点 writable。
- Edge case: pipe 路径或 bbox 跨越范围时进入 risky/read-only summary。
- Edge case: 现有 pipe 没有显式 endpoint relation 时输出 `unknown_endpoint_relation`，不臆造 from/to 节点。
- Error path: target 为空或引用不存在节点时返回 context warning，不默默扩大范围。

**Verification:**

- Scope helper 不读取 live selection，只使用调用方传入 target。

### U1.4 Material summary and match result

**Goal:** 把当前 material catalog 转成 provider-safe 摘要，并提供 material match/unresolved 的基础类型和 helper。

**Requirements:** R10-R12, AE2.

**Dependencies:** U1.1, U1.2.

**Files:**

- Create: `packages/editor-core/src/agent/materials.ts`
- Modify/Test: `packages/editor-core/src/agent/__tests__/agent-context.test.ts`

**Approach:**

- material summary 暴露 `type`、redacted name/category、default visual width/height/renderType。
- `type` 是唯一可执行 key。
- core 不做自然语言 fuzzy matching。provider/runtime 可以提出 candidate material type；core 只做 catalog existence、exact deterministic match 或 ambiguity validation。
- 缺失、多义、name-only 或 budget 裁剪导致无法确认 material type 时返回 unresolved，不生成 placeholder。
- 不把 thumbnail/src 作为必须发送字段；如保留，也必须经过 budget/redaction 并避免大 payload。

**Patterns to follow:**

- `packages/editor-core/src/types/schema.ts`
- `packages/editor-core/src/headless/materials.ts`
- `packages/editor-core/src/headless/__tests__/material-node-actions.test.ts`

**Test scenarios:**

- Happy path: material type 存在时返回 executable material type。
- Edge case: material catalog 为空或被 budget 裁剪时返回 unresolved。
- Error path: name-only、模糊 label 或多义匹配不能随意选第一个材料。

**Verification:**

- U2/U5 不需要扫描原始 material catalog 来理解可执行材料 key。

### U1.5 Redaction policy

**Goal:** 提供字段级 redaction helper，并确保默认 safe context 不泄漏业务标识。

**Requirements:** R20, R24, R30-R31, AE6.

**Dependencies:** U1.1.

**Files:**

- Create: `packages/editor-core/src/agent/redaction.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-context-redaction.test.ts`

**Approach:**

- 定义 field action：`include`、`mask`、`omit`。
- 默认策略保守处理 node name、device ID、device name、material name/category、extra business context。
- mask 输出稳定占位，不保留原始敏感字符串。
- timeline/tool summary 字符串也走安全摘要约束；U1 不处理 raw prompt redaction 执行，但类型和注释要明确 raw prompt 不进入 timeline/runtime response。
- unresolved、validation issue、runtime error 中只允许 safe/redacted summary，不允许 raw prompt、source text、raw provider message 直接回传。

**Patterns to follow:**

- `packages/editor-core/src/types/schema.ts` 中 `NodeInstance.businessData.deviceInfo`。
- `docs/agent-action-surface-architecture.md` 的 Redaction Policy 与 Prompt Redaction Policy 边界。

**Test scenarios:**

- Happy path: 默认策略下真实 node name、device ID、device name 不原样出现。
- Happy path: 显式 include policy 下演示字段可进入 safe context。
- Edge case: 相同敏感值在同一次 build 中映射到相同 mask。
- Error path: extra business context 中的 customer/site/asset 标识默认不原样出现。
- Error path: unresolved/validation issue/runtime error fixture 中出现 raw/source text 字段时被拒绝或清理为 safe summary。

**Verification:**

- Safe context redaction 和 prompt redaction 边界在类型/文档注释中清楚分开。

### U1.6 Budget policy and safe context builder

**Goal:** 串联 scope、materials、redaction 与 budget，生成稳定的 `AgentCanvasContext`。

**Requirements:** R1-R4, R18-R20, R24-R25, AE6.

**Dependencies:** U1.3, U1.4, U1.5.

**Files:**

- Create: `packages/editor-core/src/agent/budget.ts`
- Create: `packages/editor-core/src/agent/context.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-context.test.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-context-budget.test.ts`

**Approach:**

- `buildAgentCanvasContext` 接收 `EditorDocument`、materials、target、redaction policy、budget policy、optional extra business context。
- 先 redaction，再 budget。
- 输出 redaction metadata、budget metadata、warnings、skipped summary。
- 明确排除 `runtimeDatasets` request details、dataset test responses、binding values、Konva/transient state。
- total chars budget 使用稳定 JSON/string summary 近似即可；实现时以可测试、稳定为优先，不必追求 token estimator。
- extra business context 只接受受控 item array；任意 nested object、未知大字段或无法按字段脱敏的 payload 进入 skipped summary。
- U1.6 只执行 safe context 字符预算；timeline/tool summary 字符预算由 U1.7 的 sanitizer/truncate helper 执行。

**Patterns to follow:**

- `packages/editor-core/src/headless/document.ts` 的 clone/normalize 思路。
- `packages/editor-core/src/types/schema.ts` 的 schema 边界。

**Test scenarios:**

- Happy path: 小型泵站 document + material catalog 生成 writable nodes、materials、target summary。
- Edge case: 大画布/大 material catalog 稳定裁剪并产生 `context_budget_exceeded` warning。
- Edge case: 包含 `runtimeDatasets` 的 document 不把 dataset request body/header/test response 放入 context。
- Edge case: extra business context 中的 nested object 或未知字段不会原样进入 safe context。
- Error path: 缺少 target 或空 target 产生可展示 warning，不默认把全画布设为 writable。

**Verification:**

- 同一输入重复 build 输出稳定。
- Safe context 中不存在 runtime values、dataset responses、secrets 或 provider payload。

### U1.7 Protocol, runtime client, timeline, and compatibility guard

**Goal:** 定义 runtime package、UI 和 core proposal compiler 共享的协议与 timeline 合同。

**Requirements:** R18-R20, R23, R26-R31, AE7.

**Dependencies:** U1.1, U1.2, U1.6.

**Files:**

- Create: `packages/editor-core/src/agent/protocol.ts`
- Create: `packages/editor-core/src/agent/runtime.ts`
- Create: `packages/editor-core/src/agent/timeline.ts`
- Create/Test: `packages/editor-core/src/agent/__tests__/agent-protocol.test.ts`

**Approach:**

- `AgentRuntimeClient.propose` 以 sensitive user prompt + safe context + prompt metadata + protocol versions 为输入。
- Response 返回 normalized timeline events、candidate intents、unresolved/errors，不返回 raw provider payload。
- Compatibility helper 对 runtime protocol 和 IR version 分别检查。
- Timeline event/tool summary 只允许 safe summary、counts、issue/unresolved 数量。
- 提供 safe summary sanitizer/truncate helper，供 runtime package 在返回 normalized timeline 前复用。

**Patterns to follow:**

- `packages/editor-core/src/runtime/protocolV1.ts` 的 versioned protocol 常量风格。
- `docs/agent-action-surface-architecture.md` 的 Provider Interface 与安全边界。

**Test scenarios:**

- Happy path: matching versions 返回 compatible。
- Error path: runtime protocol version mismatch 返回 `agent_runtime_incompatible`。
- Error path: canvas intent IR version mismatch 返回 typed incompatible issue。
- Error path: timeline event fixture 不允许 raw prompt/raw response/reasoning 字段。
- Error path: runtime response/unresolved/error fixture 不允许 raw prompt、raw provider response 或 raw source text 字段。

**Verification:**

- U5 runtime package 能通过 type-level test 实现 `AgentRuntimeClient`，无需复制协议 shape。

### U1.8 Dependency boundary and test integration

**Goal:** 锁住 core Agent surface 的依赖边界和测试入口。

**Requirements:** R23, R26-R31.

**Dependencies:** U1.1-U1.7.

**Files:**

- Modify/Test: `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`
- Modify/Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Verify: `packages/editor-core/vitest.config.ts`

**Approach:**

- 扩展 forbidden imports，加入 `@ek-aiot/2d-editor-agent-runtime`、LangChain、LangGraph、DeepSeek/OpenAI/Anthropic/Gemini SDK 等名称。
- 保持 `src/**/__tests__/**/*.test.ts` 能覆盖 `src/agent/__tests__`。
- 确认 U1 新增模块不 import Vue、React、Pinia、provider SDK、AI SDK、MCP SDK、runtime package。

**Patterns to follow:**

- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`
- `packages/editor-core/vitest.config.ts`

**Test scenarios:**

- Happy path: core source imports remain UI-free and provider-runtime-free。
- Error path: 如果未来 core import runtime package/server/provider SDK，boundary test 失败。

**Verification:**

- U1 完成后 core 仍是 framework-agnostic/provider-neutral 包。

## Sequencing

1. U1.1 建目录和 public export 骨架。
2. U1.2 定 IR 与 candidate validation，先让 provider output 有 typed landing zone。
3. U1.3-U1.4 做 scope/material 分类，形成 context builder 输入基础。
4. U1.5-U1.6 做 redaction/budget/context builder，完成 safe context 主行为。
5. U1.7 做 runtime protocol/timeline compatibility，让 UI/runtime 后续共享合同。
6. U1.8 收口 public API 与 dependency boundary。

## Verification Matrix

| Area | Test file | Required proof |
| --- | --- | --- |
| Safe context baseline | `agent-context.test.ts` | target、writable/readonly nodes、pipes、materials summary 正确 |
| Redaction | `agent-context-redaction.test.ts` | 默认不泄漏 node/device/material/business identifiers；include opt-in 可用 |
| Budget | `agent-context-budget.test.ts` | 大画布/大 material catalog 稳定裁剪并产出 warning/skipped summary |
| Protocol | `agent-protocol.test.ts` | version compatible/incompatible 分支 typed 且清晰；request 明确包含 sensitive prompt |
| Intent validation | `agent-intent-validation.test.ts` | v1 intent 通过，删除/runtime/raw patch/unknown intent 拒绝，unresolved 不接受 raw/source text |
| Public API | `public-api-exports.test.ts` | root export 暴露 Agent contract，不暴露 UI/provider/server |
| Dependency boundary | `runtime-dependency-boundary.test.ts` | core 不依赖 provider SDK、AI SDK、MCP、runtime package、UI packages |

Suggested focused commands:

- `pnpm -C packages/editor-core test -- agent-context`
- `pnpm -C packages/editor-core test -- agent-intent-validation`
- `pnpm -C packages/editor-core test -- agent-protocol`
- `pnpm -C packages/editor-core test -- runtime-dependency-boundary`
- `pnpm -C packages/editor-core typecheck`

## Handoff Contracts

### To U2

U2 should receive:

- `CanvasIntent` union。
- `AgentCanvasContext`。
- `AgentValidationIssue`。
- `AgentUnresolvedItem`。
- scope/material helper outputs。
- protocol/IR version constants。

U2 should add:

- `AgentProposal`。
- domain diff。
- target fingerprint/stale check。
- proposal compiler。
- draft executor。
- device info validation policy。
- optional `patchNodeName` headless action。

### To U3/U4

Vue/React UI should receive:

- root-exported core Agent types。
- `buildAgentCanvasContext`。
- timeline event shape。
- typed runtime error/incompatible issue shape。
- sensitive `userPrompt` request contract，且 UI 不得把 raw prompt 写进 timeline、diagnostics 或 proposal display。

UI should not import:

- provider adapter。
- runtime server handler。
- DeepSeek/OpenAI/AI SDK/MCP packages。

### To U5

Runtime package should receive:

- `AgentRuntimeClient` interface。
- runtime request/response types。
- protocol version constants。
- timeline event and candidate intent types。
- safe summary sanitizer/truncate helper。

Runtime package must not:

- redefine wire protocol in parallel。
- return raw provider response/reasoning/raw prompt in runtime response。
- return raw/source text inside unresolved、validation issue、runtime error or timeline summary。
- rely on provider schema as the only validation layer。

## Implementation-Time Unknowns

- Final helper/function names can be adjusted to match implementation ergonomics, but root public exports must stay deliberate and documented by tests.
- Exact mask token format may be chosen during implementation, as long as it is stable and does not preserve raw identifiers.
- Exact total-character budget implementation can be approximate; stability and warning behavior are more important than perfect token accounting.
- Whether material thumbnail/src is omitted entirely or included as optional summary should be decided during implementation; default should avoid large payloads.

## Definition of Done for U1

- `packages/editor-core/src/agent/` exists with provider-neutral contracts and pure helpers.
- Core root export exposes the Agent public contract needed by U2-U5.
- Safe context builder excludes runtime values, dataset responses, provider secrets, Konva instances and unredacted business identifiers by default.
- Budget overflow is visible through warning/skipped/unresolved summaries.
- Candidate intent validation rejects non-v1, delete, runtime, raw patch and private-state mutation intents.
- Protocol compatibility helper returns typed incompatible issues.
- Runtime request contract explicitly carries sensitive user prompt while timeline/response/unresolved/error contracts forbid raw prompt, raw provider response and raw/source text summaries.
- Existing pipe context does not invent endpoint relations from geometry; unknown endpoint relation is represented as a risk until candidate intents provide explicit endpoint IDs.
- Core dependency boundary still prevents provider/runtime/UI dependency leakage.
- Focused core tests and typecheck pass.
