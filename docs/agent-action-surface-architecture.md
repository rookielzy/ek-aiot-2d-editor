# Agent 动作面架构设计

本文档整理自 `docs/plans/2026-07-08-001-feat-agent-action-surface-plan.md`，描述 v1 Agent Action Surface + Canvas Intent IR 的目标架构。它是实现前的架构设计文档，不表示这些 API 已经发布。

## TL;DR

- v1 只做文本驱动的画布搭建和整理，不做图片/图纸解析、删除对象、测点绑定或 runtime 数据自动化。
- `@ek-aiot/2d-editor-core` 拥有 provider-neutral 的 Agent 合同、safe context、Canvas Intent IR、proposal、domain diff、stale check 和 draft executor。
- Vue/React editor shell 只提供 Agent 审查入口，消费宿主注入的 provider-neutral `agentRuntime`，不直接依赖 DeepSeek、OpenAI SDK、LangChain、LangGraph 或 MCP。
- 真实 provider adapter 只存在于独立 runtime package 的 server-only exports；v1 demo 使用 DeepSeek Chat Completions，但模型 ID、base URL 和 adapter 都必须可替换。该 package v1 可以先 `private: true`，后续再作为 npm 包发布。
- `AgentRuntimeClient`、runtime request/response 和 protocol version 类型只有一个权威来源：`@ek-aiot/2d-editor-core` 的 public Agent contract。Runtime package 只能实现或 re-export 这些类型，不能复制一套平行协议。
- 所有写入必须 proposal-first：Agent 只能产出 candidate intents，core 本地重新校验，用户确认后才通过 editor-owned executor 一次性应用为 history checkpoint。
- Safe context 必须先按 host redaction policy 脱敏，再按 budget policy 裁剪。用户 prompt、logs 和 diagnostics 另走 runtime server 的 prompt redaction/safe logger 策略。未脱敏业务标识、raw prompt、runtime values、dataset test responses、provider 原始响应、reasoning 和 API key 不进入 timeline、runtime response、server diagnostics 或日志。

## 目标与非目标

### 目标

- 让用户用自然语言请求 Agent 搭建或整理一个受限画布区域。
- 把模型输出约束到业务级 Canvas Intent IR，避免 raw JSON patch、Konva 操作或框架 store 操作。
- 为用户展示可理解的分析 timeline、domain diff、unresolved 清单和风险提示。
- 让 proposal 应用具备明确的范围保护、材料约束、stale 保护和一次 undo 回退能力。
- 在 playground 中通过 package-shaped runtime 提供真实 DeepSeek provider adapter 演示，同时保持 editor/core/UI 发布包零 provider 依赖。

### 非目标

- 不解析图片、截图、CAD、OCR 或图纸参考。
- 不删除已有节点或管道。
- 不自动配置测点绑定、runtime visual rules、runtime datasets 或实时运行值。
- 不提供完整多 provider adapter 矩阵。
- 不把 LangChain/LangGraph 作为 v1 必需运行时。
- 不暴露 provider debug log、raw prompt、完整 safe context、JSON diff、before/after 缩略图或 ghost overlay。

## 总体分层

```mermaid
flowchart LR
  subgraph RuntimePkg["Agent Runtime Package"]
    RuntimeClient["Agent Runtime Client\nbrowser-safe"]
    Endpoint["Agent API Endpoint\nserver-only"]
    Provider["Provider Adapter\nDeepSeek v1 demo"]
  end

  subgraph Shells["发布 UI 包"]
    Vue["2d-editor package\nVue Agent Drawer"]
    React["2d-editor-react package\nReact Agent Drawer"]
  end

  subgraph Core["editor-core package"]
    Context["Safe Context\nredaction + budget"]
    IR["Canvas Intent IR"]
    Compiler["Proposal Compiler\nvalidation + domain diff"]
    Executor["Draft Executor\neditor-owned actions"]
  end

  Provider --> Endpoint
  Endpoint --> RuntimeClient
  RuntimeClient --> Vue
  RuntimeClient --> React
  Vue --> Context
  React --> Context
  Context --> RuntimeClient
  Vue --> Compiler
  React --> Compiler
  Compiler --> Executor
```

核心约束是单向依赖：

- `packages/editor-agent-runtime` 可以依赖 core provider-neutral 类型，但 editor/core/UI 发布包不能依赖它。
- Vue/React shell 可以依赖 core Agent 合同，但不能 import provider/server/runtime helper。
- Core 可以定义 provider-neutral 类型和 deterministic executor，但不能调用模型、持有 prompt、读取 env 或引入 provider SDK。
- Provider adapter 输出永远是候选输入，不能绕过 core compiler 和 executor。
- Runtime package root export 必须缺省不存在或 browser-safe-only；server/provider 能力只允许从显式 subpath 导入。

## 模块职责

### Core Agent Surface

目标路径：

- `packages/editor-core/src/agent/types.ts`
- `packages/editor-core/src/agent/context.ts`
- `packages/editor-core/src/agent/scope.ts`
- `packages/editor-core/src/agent/materials.ts`
- `packages/editor-core/src/agent/redaction.ts`
- `packages/editor-core/src/agent/budget.ts`
- `packages/editor-core/src/agent/protocol.ts`
- `packages/editor-core/src/agent/runtime.ts`
- `packages/editor-core/src/agent/timeline.ts`
- `packages/editor-core/src/agent/proposal.ts`
- `packages/editor-core/src/agent/diff.ts`
- `packages/editor-core/src/agent/fingerprint.ts`
- `packages/editor-core/src/agent/apply.ts`

职责：

- 定义 `CanvasIntent`、`AgentCanvasContext`、`AgentRuntimeClient`、runtime request/response、`AgentTimelineEvent`、`AgentProposal`、`AgentDomainDiff`、`AgentValidationIssue`、`AgentUnresolvedItem` 等 provider-neutral 合同。
- 定义 `agentRuntimeProtocolVersion` 和 `canvasIntentIrVersion`，作为 runtime package、UI 和 core compiler 的唯一协议版本来源。
- 从 `EditorDocument`、materials、selection 或 explicit rect 构建 safe context。
- 应用 host redaction policy 和 budget policy。
- 判断目标范围、只读范围外上下文、跨范围管道风险和材料匹配结果。
- 编译 provider candidate intents，生成 proposal、domain diff、validation issues、unresolved items 和 target fingerprint。
- 在用户确认后通过 headless draft 调用 editor-owned actions，生成 `nextDocument`，不直接修改 live Vue/React state。

Core 不负责：

- 调 provider。
- 保存 API key。
- 处理 LangChain/LangGraph/MCP transport。
- 展示 UI。
- 写入 Pinia store 或 React controller。

### Vue Agent Review Entry

目标路径：

- `packages/editor/src/app/EditorShell.vue`
- `packages/editor/src/app/components/AgentDrawer.vue`
- `packages/editor/src/app/composables/useAgentReview.ts`
- `packages/editor/src/stores/editor/actions/agent.actions.ts`

职责：

- 通过可选 `agentRuntime` prop 打开 Agent 入口。未提供时不显示入口。
- 从当前 store 导出 document、materials、selected IDs 或 explicit rect。
- 调 core safe context builder，并传入 host/runtime 配置的 redaction policy 与 budget policy。
- 调 `agentRuntime.propose` 获取 normalized timeline events 与 candidate intents。
- 调 core compiler 生成可审查 proposal。
- 展示 timeline、domain diff、unresolved、warning、provider error、not configured、stale、applied/rejected 状态。
- 用户确认后调用 core draft executor，再由 Vue store checkpoint + `applyDocument(nextDocument)` 一次性提交。

Vue shell 不负责 provider 调用，也不应 import playground server code。

### React Agent Review Entry

目标路径：

- `packages/editor-react/src/ReactEditorShell.tsx`
- `packages/editor-react/src/components/AgentDrawer.tsx`
- `packages/editor-react/src/hooks/useAgentReview.ts`
- `packages/editor-react/src/controller/editorController.ts`

职责与 Vue 等价：

- 通过可选 `agentRuntime` prop 打开 Agent 入口。
- 使用 controller snapshot、materials 和 selection 构建 safe context。
- 应用时调用 core draft executor。
- 使用 `controller.applyDocument(nextDocument, { source: "host", historyPolicy: CHECKPOINT })` 形成一次 undo。
- 保证 `onDocumentChange` 只收到一次 apply document meta。

React public API 只暴露 provider-neutral 类型，不暴露 DeepSeek 配置或 playground adapter。

### Agent Runtime Package

目标路径：

- `packages/editor-agent-runtime/src/client/createAgentRuntimeClient.ts`
- `packages/editor-agent-runtime/src/server/agentHandler.ts`
- `packages/editor-agent-runtime/src/server/nodeAgentHandler.ts`
- `packages/editor-agent-runtime/src/server/promptRedaction.ts`
- `packages/editor-agent-runtime/src/server/viteAgentPlugin.ts`
- `packages/editor-agent-runtime/src/server/requestGuards.ts`
- `packages/editor-agent-runtime/src/server/safeLogger.ts`
- `packages/editor-agent-runtime/src/provider/types.ts`
- `packages/editor-agent-runtime/src/provider/deepseekSchemaProfile.ts`
- `packages/editor-agent-runtime/src/provider/deepseekAdapter.ts`
- `packages/editor-agent-runtime/src/protocol.ts`

职责：

- 提供 browser-safe runtime client，供 Vue/React playground 或宿主应用注入 editor shell。
- 提供基于标准 Web `Request`/`Response` 的 server-only handler，并提供 Node handler 和 Vite endpoint 适配，例如 `/api/agent/propose`。
- 在 server 端读取 `DEEPSEEK_API_KEY`、`EK_AGENT_MODEL`、`EK_AGENT_BASE_URL`、timeout 等配置。
- 封装 DeepSeek Chat Completions 请求、schema profile、response parsing 和脱敏错误映射。
- 暴露宿主 `authorizeRequest` hook；生产环境缺少 hook 时 fail closed，playground/dev 只有显式 `allowUnauthenticatedDev: true` 才可使用本地受限默认策略。
- 在 provider call 前执行 host prompt redaction policy；raw prompt 默认不进入 provider payload、timeline、runtime response、server diagnostics 或日志。
- 提供 sanitized logger/diagnostics hook；默认不记录 API key、authorization header、raw provider response、完整 safe context、raw prompt 或 reasoning。
- 保证 client/server entrypoints 分离，避免 API key/env/provider adapter 被浏览器 bundle 引入；root export 缺省 absent 或只暴露 browser-safe client/pure types。
- Runtime 的 `src/protocol.ts` 只能 re-export core public protocol 类型或提供兼容 helper，不能重新定义 wire protocol。
- v1 可以保持 `private: true`，但 package exports 和文档按未来 npm 发布包设计。

## 运行流程

```mermaid
sequenceDiagram
  participant User as 画布作者
  participant UI as Vue/React Agent Drawer
  participant Core as Core Agent Surface
  participant Runtime as Runtime Package Client
  participant API as Runtime Package API
  participant Model as DeepSeek Adapter
  participant Store as Vue Store / React Controller

  User->>UI: 输入自然语言并指定目标范围
  UI->>Core: buildAgentCanvasContext(document, materials, target, policies)
  Core-->>UI: safe context + warnings + target summary
  UI->>Runtime: propose(prompt, safe context, locale)
  Runtime->>API: POST /api/agent/propose
  API->>API: authorize + request guards + protocol validation
  API->>API: prompt redaction + safe logger policy
  API->>Model: redacted prompt + safe context + schema profile
  Model-->>API: candidate intents / provider error
  API-->>Runtime: normalized timeline + candidate intents
  Runtime-->>UI: normalized run result
  UI->>Core: compileAgentProposal(candidate intents, document, materials, target snapshot)
  Core-->>UI: proposal + domain diff + unresolved + fingerprint
  User->>UI: 确认应用
  UI->>Core: applyAgentProposalToDocument(proposal, current document)
  Core-->>UI: nextDocument / stale / apply failure
  UI->>Store: one checkpoint applyDocument(nextDocument)
  Store-->>User: 画布更新，可一次 undo
```

关键点：

- 模型调用发生在 proposal 生成前，但模型结果只是候选 intents。
- 编译 proposal 和最终 apply 都在 core deterministic path 中完成。
- 用户确认前 document 不变。
- 应用前重新计算 fingerprint；不一致则 stale，不写入。
- 应用按 proposal 生成时的 target snapshot 校验，不重新解释 live selection。

## Core 合同设计

### CanvasIntent IR

v1 intent 是业务级动作，而不是 UI 操作或文档 patch。候选 intent kind 包括：

- 新增基于材料的节点。
- 移动范围内已有节点。
- 新增管道。
- 重连范围内已有管道。
- 设置节点文本。
- 设置节点名称。
- 设置设备 ID/名称。
- 记录不可应用请求为 unresolved。

明确禁止：

- 删除节点或管道。
- 修改 runtime visual rules、runtime datasets、HTTP dataset 配置或实时运行值。
- 原始 JSON patch。
- Konva object mutation。
- Pinia/React private state mutation。

### AgentCanvasContext

Safe context 是发给 runtime/provider 的唯一画布摘要来源。它由 core builder 从当前 `EditorDocument`、materials 和目标范围生成。

应包含：

- 目标范围类型：selected node IDs 或 explicit world rect。
- 范围内可写节点摘要。
- 范围内或受影响管道摘要。
- 范围外只读上下文摘要。
- material `type` 和脱敏后的 name/category。
- visual bbox、节点类型、可安全展示的文本/名称摘要。
- redaction metadata、budget metadata 和 warnings。

不得包含：

- runtime binding values。
- dataset test responses。
- cookies、authorization header resolved values。
- provider secrets。
- Konva 实例或 canvas transient state。
- 默认未脱敏的真实设备 ID、设备名称、客户/站点/资产标识。

### Redaction Policy

`AgentContextRedactionPolicy` 由宿主配置，core 执行。建议字段级策略：

- `include`：允许原样进入 provider context。
- `mask`：保留可理解占位，例如 `device-1`、`site-1`。
- `omit`：完全省略该字段。

覆盖范围：

- 节点名称。
- 设备 ID。
- 设备名称。
- 材料名称。
- 材料分类。
- 可选业务上下文中的客户、站点、资产标识。

默认策略应保守：真实业务标识默认 mask 或 omit；playground 只有在使用演示数据时才显式 include。

### Prompt Redaction Policy

用户自然语言 prompt 也可能包含设备 ID、站点名、客户名或其他业务标识，不能因为 safe context 已脱敏就默认原样发送给 provider。

Prompt redaction 属于 runtime server 边界：

- Server handler 接收 raw prompt 后，在 provider call 前调用 host `promptRedactionPolicy` 或 `redactPrompt` hook。
- 默认策略应保留任务语义，但 mask 明显业务标识，例如设备 ID、站点/客户/资产名。
- `allowRawPromptForDemo` 只能用于演示数据，并且必须显式配置；生产文档不得把它作为默认接入路径。
- Raw prompt 默认不得进入 timeline、runtime response、server diagnostics、logger 输出或错误对象。

### Budget Policy

`AgentContextBudgetPolicy` 防止真实画布把过多上下文发送给 provider。

建议预算维度：

- 范围内节点数。
- 范围外只读节点数。
- 管道摘要数。
- materials 数量。
- 单条 timeline/tool summary 字符数。
- safe context 总字符数。

超预算行为：

- 稳定裁剪，避免每次生成上下文顺序漂移。
- 产生 `context_budget_exceeded` warning。
- 被省略材料或上下文进入 skipped summary 或 unresolved。
- UI 必须展示预算 warning，但不展示完整 provider payload。

### Target Snapshot 与 Stale Fingerprint

Proposal 生成时保存 target snapshot：

- selected node IDs 或 explicit rect。
- 范围内节点摘要。
- 受影响管道摘要。
- materials 摘要。
- `schemaVersion`。

应用时：

- 不重新读取 live selection 来解释目标范围。
- 重新计算 fingerprint。
- fingerprint 不一致则返回 stale，不写 document。
- live selection 改变但目标范围文档内容未变时，可以按原 snapshot 应用。
- 应用成功后 Vue/React Agent flow 清空或重置选择状态。

### Proposal 与 Domain Diff

`compileAgentProposal` 输出：

- applicable steps。
- domain diff。
- validation issues。
- unresolved items。
- warnings。
- target fingerprint。

Domain diff 必须面向用户而不是面向 JSON：

- 新增设备。
- 移动设备。
- 新增管道。
- 重连管道。
- 文本/名称/设备信息变更。
- unresolved 项。
- 风险和跳过项。

### Draft Executor

`applyAgentProposalToDocument` 在 core headless draft 中执行 proposal steps：

- 复用已有 headless actions，例如新增节点、patch visual、patch device info、patch node text、add/patch pipe。
- 如需更新 `NodeInstance.name`，补 editor-owned `patchNodeName`，不允许 raw JSON patch。
- 任一步失败时返回 apply failure，不提交部分 next document。
- 返回 `nextDocument` 和 apply summary，由 UI shell 一次性提交给 store/controller。

## UI 状态模型

Agent Drawer 至少覆盖：

- `idle`
- `running`
- `partial proposal`
- `provider error`
- `not configured`
- `stale`
- `applied`
- `rejected`

交互要求：

- edit mode 才允许运行和应用 proposal。
- preview/display mode 禁止 apply。
- 工具摘要默认折叠。
- unresolved 与 applicable diff 分开展示。
- warning 可见，特别是 context budget/redaction 相关 warning。
- Drawer 具备 dialog 语义、Escape 关闭、焦点返回和键盘可达 confirm/cancel。

## Provider Adapter 架构

### Provider Interface

Provider adapter 对上暴露 provider-neutral 结果：

- 输入：redacted prompt、safe context、locale、runtime protocol version、adapter config。
- 输出：normalized timeline events、candidate intents、unresolved 或脱敏错误。

Provider adapter 不返回：

- 原始 response。
- raw prompt。
- authorization header。
- API key。
- 完整 safe context。
- reasoning content。
- provider debug payload。

### DeepSeek v1 Demo

DeepSeek adapter 通过 native `fetch` 调用 Chat Completions：

- 默认 base URL：`https://api.deepseek.com/chat/completions`。
- `DEEPSEEK_API_KEY`：server-only。
- `EK_AGENT_MODEL`：默认可为 `deepseek-v4-pro`，但必须可覆盖。
- `EK_AGENT_BASE_URL`：可覆盖 base URL。
- `EK_AGENT_ENABLE_THINKING=1`：才允许开启 thinking。

默认请求策略：

- 使用 DeepSeek schema profile，不从 TypeScript union 盲目直出 provider schema。
- 默认显式设置 `thinking: { type: "disabled" }`。
- 默认走非 strict tool/JSON 模式加本地 validator。
- 若使用 `response_format: { type: "json_object" }`，system instruction 必须明确要求只输出 JSON。
- Provider payload 只能使用 server redaction 后的 prompt 和 core builder 输出的脱敏/预算后 safe context。
- `finish_reason=length`、malformed JSON、无 tool call、非 2xx、超时都映射为脱敏错误或 unresolved，不进入可应用 steps。

Strict tool calling 只作为显式配置：

- 必须切到 DeepSeek beta base URL。
- schema profile 只使用 DeepSeek 支持的 JSON Schema 子集。
- object properties 全部 required。
- `additionalProperties: false`。
- 不使用 `minLength`、`maxLength`、`minItems`、`maxItems` 等不支持约束。

### Endpoint Guards

Runtime endpoint 是 server-only 边界，v1 提供 Node handler 和 Vite plugin。即使 v1 先用于 playground，也必须防止 key 被轻易滥用：

- POST-only。
- 宿主 `authorizeRequest` hook；生产缺少 hook 时初始化失败或返回 `agent_unauthorized`，不调用 provider。
- Playground/dev 无鉴权演示必须显式 `allowUnauthenticatedDev: true`，并受本地 Host/Origin 限制。
- 校验 Host/Origin。
- 限制 JSON body size。
- 设置 provider timeout。
- 轻量 per-process rate limit。
- 缺少 safe context budget/redaction metadata 时拒绝。
- runtime/core 协议版本不兼容时拒绝。
- provider call 前执行 prompt redaction。
- diagnostics/logger 默认脱敏。
- guard 失败时不调用 provider `fetch`。

## 安全边界

```mermaid
flowchart TB
  Browser["Browser\nVue/React Shell"]
  Core["Core\nsafe context builder"]
  Endpoint["Server Endpoint\nrequest guards + prompt redaction"]
  Adapter["Provider Adapter\nDeepSeek"]
  Provider["External Provider"]

  Browser --> Core
  Core -->|"脱敏 + 预算后的 safe context"| Browser
  Browser -->|"raw prompt to host endpoint + safe context metadata"| Endpoint
  Endpoint -->|"redacted prompt + validated safe context"| Adapter
  Adapter --> Provider
  Provider --> Adapter
  Adapter -->|"candidate intents + sanitized timeline"| Endpoint
  Endpoint --> Browser

  Secrets["API key / headers / raw prompt / raw response / reasoning"]
  Secrets -. "server-only, never browser" .- Endpoint
```

默认不进入 runtime response、timeline、server diagnostics 或 logger 输出：

- API key。
- authorization header。
- provider raw response。
- raw prompt。
- 完整 safe context。
- reasoning/chain-of-thought。
- runtime binding values。
- dataset test responses。
- 未脱敏业务标识。

## Package Boundary

| 层                                                    | 允许依赖                                          | 禁止依赖                                                               |
| ----------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------- |
| `@ek-aiot/2d-editor-core`                             | TypeScript、core 内部 headless/types/utils        | Vue、React、Pinia、provider SDK、AI SDK、LangChain、LangGraph、MCP     |
| `@ek-aiot/2d-editor`                                  | Vue/Pinia/Konva peer、core                        | DeepSeek/OpenAI SDK、agent runtime package、server endpoint            |
| `@ek-aiot/2d-editor-react`                            | React/Konva peer、core                            | Vue/Pinia、DeepSeek/OpenAI SDK、agent runtime package、server endpoint |
| `@ek-aiot/2d-editor-agent-runtime`                    | absent 或 browser-safe client/pure types          | server/provider/env/Node-only code                                     |
| `@ek-aiot/2d-editor-agent-runtime/client`             | browser-safe fetch client、provider-neutral types | env/API key、provider adapter、Node-only code                          |
| `@ek-aiot/2d-editor-agent-runtime/server/*`           | request guards、Node server primitives            | browser-only code                                                      |
| `@ek-aiot/2d-editor-agent-runtime/providers/deepseek` | provider adapter、schema profile、server env      | browser client exports                                                 |

## 验证策略

Core tests：

- safe context 不包含 runtime value、dataset response、secrets。
- `AgentRuntimeClient`、protocol request/response 和 version 类型从 core public Agent contract 导出，并被 runtime package 以 type-level contract test 消费。
- redaction 默认不泄漏设备 ID、设备名称、真实节点名称和业务上下文标识。
- budget 超限会稳定裁剪并产生 warning/unresolved。
- 非 v1 intent、删除 intent、runtime binding intent、raw JSON patch intent 被拒绝。
- scope、跨范围 pipe、材料缺失、stale、draft executor failure 都有测试。

UI tests：

- 未提供 `agentRuntime` 时现有行为不变。
- running、not configured、error、partial proposal、stale、applied/rejected 状态可断言。
- domain diff、timeline、unresolved、budget warning 可见。
- preview/display mode 禁止 apply。
- confirm 后只产生一次 document change / history checkpoint。
- live selection 改变不影响已生成 proposal 的 target snapshot；应用成功后 selection 清空或重置。

Provider runtime tests：

- DeepSeek schema profile 覆盖 strict/non-strict。
- 默认请求含 `thinking: { type: "disabled" }`。
- malformed JSON、finish length、超时、非 2xx、无 tool call 返回脱敏错误。
- prompt redaction hook 在 provider call 前执行，默认不把明显业务标识原样发给 provider。
- safe logger/stub diagnostics 不含 raw prompt、完整 safe context、raw response、authorization header、API key、reasoning。
- runtime response/timeline 不含 raw prompt、raw response、authorization header、reasoning。
- endpoint guard 拒绝非法方法、未授权、Host/Origin、超大 body、缺少 metadata、协议版本不兼容和 rate limit，并且不调用 provider fetch。
- production 缺少 `authorizeRequest` 时 fail closed；dev 无鉴权必须显式 `allowUnauthenticatedDev: true`。
- package exports guard 证明 root export 缺省 absent 或 browser-safe-only，且 `./client` 不 import `./server/*` 或 `./providers/*`。

Dependency boundary tests：

- editor/core/UI package.json 不声明 provider SDK、AI SDK、LangChain、LangGraph、MCP SDK 或 `@ek-aiot/2d-editor-agent-runtime`。
- core dependency scan 不出现 Vue/React/Pinia/provider/MCP imports。
- browser client entry 不 import server provider adapter 或读取 API key env。

## 扩展点

后续可以扩展，但不能破坏 v1 边界：

- 多 provider adapter 和 provider capability registry。
- 真正 npm 发布 `@ek-aiot/2d-editor-agent-runtime`、publish workflow、semver/release notes 和 registry smoke。
- Vite/Node 之外的 Express、Next、NestJS、serverless adapter。
- LangChain/LangGraph 作为宿主运行时内部编排，而不是 core/UI 包依赖。
- 图片、图纸、OCR、CAD/vector 解析作为新的输入预处理层。
- before/after 缩略图、ghost overlay、JSON diff、provider debug log。
- 删除对象、测点绑定、runtime visual rules、runtime datasets 和实时运行值自动化。

## 与实施单元的对应关系

- U1：Core Agent contracts、safe context、redaction、budget、IR。
- U2：Proposal compiler、domain diff、stale check、draft executor。
- U3：Vue Agent Drawer 与 store apply path。
- U4：React Agent Drawer 与 controller apply path。
- U5：Playground real provider adapter、DeepSeek schema profile、endpoint guard、runtime client。
- U6：集成文档、发布护栏、旧 Agent 残留清理和依赖边界测试。
