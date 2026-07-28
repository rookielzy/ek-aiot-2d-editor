# Canvas AI Agent 架构设计

> 状态：已确认的实施基线
>
> 最后更新：2026-07-28
>
> 领域语言：[`CONTEXT.md`](../CONTEXT.md)
>
> 实施计划：[`docs/plans/2026-07-16-002-feat-canvas-ai-agent-plan.md`](./plans/2026-07-16-002-feat-canvas-ai-agent-plan.md)

## 1. 文档定位

本文定义现有 2D 编辑器的 AI 规划与执行架构。目标流程不是让 LLM 逐轮操作画布，而是：

```text
自然语言
  -> 后端分析与澄清
  -> 声明式 CanvasChangePlan
  -> 浏览器校验、预演与编译
  -> 用户确认
  -> CommandManager 任务事务
  -> 可撤销的画布结果
```

本文替代旧版文档中的以下假设：

- LangGraph 不再运行于浏览器；
- LLM 不再进入 one-tool-per-round 的画布工具执行循环；
- Agent 后端不再被排除在 MVP 外；
- `EditorDocument` 不再通过 v1 可选字段承载新语义，而是升级为 schema v2；
- 当前 `CommandManager` 不是已满足前置条件，它缺少任务事务，必须首先补齐。

## 2. 已确认方案

1. LLM 生成可审阅的声明式语义计划，不生成 Command ID、坐标、折线点或 JSON Patch。
2. 浏览器基于最新画布事实校验计划，在隔离文档上完成 dry-run，并封存为 `CompiledPlan`。
3. 计划生成后若画布或物料目录 revision 变化，旧计划失效；后端基于最新状态生成计划修订并重新确认。
4. 普通计划确认一次；删除、类型变更、业务数据覆盖和级联删除需要增强确认。
5. `CompiledPlan` 通过多命令任务事务实时投影到画布；成功产生一个历史项，任一失败整体回滚。
6. 后端使用 LangGraph 编排分析、澄清、计划生成和有界修订；LangSmith 仅承担可选观测与评估。
7. DeepSeek V4 Pro 是首个 provider；规划会话内固定 provider、model、prompt revision 和 plan schema version。
8. 首版采用通用协议完成真实匿名化 HVAC 机房基准，不自动发布。

相关 ADR：

- [`ADR-0001`](./adr/0001-use-declarative-plans-before-execution.md)
- [`ADR-0002`](./adr/0002-run-model-orchestration-in-a-thin-backend.md)
- [`ADR-0003`](./adr/0003-add-command-manager-task-transactions.md)
- [`ADR-0004`](./adr/0004-upgrade-editor-document-to-schema-v2.md)

## 3. 目标与边界

### 3.1 核心目标

- 运营人员用自然语言创建或修改组态，无需提供 JSON、精确坐标或管线点。
- 关键歧义在计划生成前完成澄清，期间画布零变更。
- 用户确认的影响摘要与实际执行来自同一份 `CompiledPlan`。
- 成功任务一次 undo 全部撤销、一次 redo 全部恢复。
- 失败、取消、超时和执行异常不留下任务产生的部分结果。
- DeepSeek V4 Pro 首发，但计划协议、编译器和画布执行不依赖模型厂商。
- Vue 与 React 最终共享同一套框架无关行为。

### 3.2 MVP 能力

首版使用封闭的计划操作集合：

- 创建设备；
- 更新既有设备；
- 删除设备；
- 语义布局；
- 建立或断开端口连接；
- 创建、更新或删除数据绑定。

首版允许修改既有节点，包括删除和覆盖绑定，但必须遵守宿主注入的 `AgentCapabilityPolicy` 和分级确认。

### 3.3 MVP 不包含

- 自动发布；
- 模型直接执行画布工具；
- 模型生成 JavaScript、Command ID、任意 patch、像素坐标或管线点；
- 模型创建数据源、访问任意 HTTP 服务或读取运行时数据值；
- 多个并行规划会话；
- 规划会话跨服务重启恢复；
- 公网无鉴权部署；
- 通用 CAD 级最优布局或管线路由；
- 从截图、CAD 或非结构化文件还原完整组态。

## 4. 当前系统基线

当前代码已经具备：

- `EditorDocument` 是唯一持久化画布事实；
- Pinia/React 投影最终由 headless editor 驱动；
- 所有文档写入均通过 editor-core 签发的 `DocumentCommand`；
- 单个 command 在 clone draft 上同步执行，经 normalize、validate 后原子提交；
- undo/redo 基于文档快照，history 默认最多 50 条；
- 设备、视觉、图层、管线、绑定和运行时数据集已有命令工厂。

当前缺口：

- 无 `beginTask/commitTask/rollbackTask`；
- 多个 command 无法合并为一个历史项；
- 分步失败无法恢复事务前 history；
- 管道主要保存几何点，没有稳定端口拓扑；
- schema v1 不能安全表达新语义的兼容边界；
- 仓库没有 Agent package、Agent server 或模型依赖。

因此实现顺序必须从 core 契约开始，而不是从 LangGraph UI 开始。

## 5. 架构原则

### 5.1 单一画布事实来源

- 浏览器内的 `EditorDocument` 是画布事实来源；
- 后端规划会话不保存可写画布副本；
- 每轮规划由浏览器提交最新 `CanvasPlanningProjection` 与 document revision；
- LangGraph checkpoint 保存规划控制流，不等同于编辑器历史；
- LangSmith trace 不参与业务状态恢复。

### 5.2 模型只做语义规划

模型可以决定：

- 用户意图是否存在关键歧义；
- 目标物料、数量和计划内局部引用；
- 既有对象的稳定 ID 引用；
- 语义分组、相对布局和端口连接意图；
- 绑定意图或待绑定项；
- 对编译诊断的计划修订。

模型不能决定：

- 最终对象 ID；
- 最终坐标、尺寸求解结果或管线路径点；
- command ID、执行顺序或底层 payload；
- 风险等级和授权结果；
- 画布 revision 是否仍可执行；
- 发布行为。

### 5.3 服务输出不可信

后端即使完成 Schema 校验，浏览器也必须：

1. 使用共享版本 Schema 重新解析；
2. 结合最新画布和物料目录解析引用；
3. 应用宿主能力策略；
4. 由确定性规则计算风险和级联影响；
5. 在隔离文档上 dry-run；
6. 只执行通过完整性校验的 `CompiledPlan`。

### 5.4 确定性执行

相同基准文档、物料目录、计划、策略和算法版本必须产生相同语义结果。禁止把随机数、时间、对象偶然遍历顺序或模型生成几何作为执行依据。

## 6. 总体架构

```mermaid
flowchart LR
    User["运营人员"] --> UI["Vue / React Agent Dock"]
    UI --> Client["@ek-aiot/2d-editor-agent"]
    Client --> Server["apps/agent-server"]
    Server --> Graph["LangGraph StateGraph"]
    Graph --> Model["Provider Adapter / DeepSeek V4 Pro"]
    Graph -. optional .-> Smith["LangSmith"]
    Server --> Client
    Client --> Compiler["Plan Compiler + Dry Run"]
    Compiler --> Gateway["Editor Gateway"]
    Gateway --> CM["CommandManager Task Transaction"]
    CM --> Core["editor-core Commands"]
    Core --> Doc["EditorDocument v2"]
    Doc --> Projection["Canvas Planning Projection"]
    Projection --> Client
```

### 6.1 包与应用职责

| 边界           | 负责                                                                                       | 明确不负责                                     |
| -------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `editor-core`  | schema v2、语义端口/管道、确定性布局与路由、领域 command、任务事务                         | Prompt、LangGraph、模型 SDK、对话 UI           |
| `editor-agent` | 计划 Schema、规划投影、上下文预算、浏览器 client、plan compiler、dry-run、runtime snapshot | 模型凭据、LangGraph、LangSmith、Konva 直接操作 |
| `agent-server` | LangGraph、规划会话、provider adapter、Prompt、修订预算、SSE、LangSmith                    | 画布执行、历史、发布、可写文档副本             |
| `editor`       | Vue dock、core gateway、状态订阅、确认与 mutation lock                                     | 独立规划协议或状态图                           |
| `editor-react` | React dock、controller gateway、状态订阅、确认与 mutation lock                             | 独立规划协议或状态图                           |
| playgrounds    | 本地服务配置、scripted/live 验证                                                           | 发布包中的模型密钥和编排                       |

### 6.2 依赖方向

```mermaid
flowchart BT
    Core["@ek-aiot/2d-editor-core"]
    Agent["@ek-aiot/2d-editor-agent"] --> Core
    Vue["@ek-aiot/2d-editor"] --> Agent
    Vue --> Core
    React["@ek-aiot/2d-editor-react"] --> Agent
    React --> Core
    Server["apps/agent-server"] --> Agent
    Server --> LangGraph["@langchain/langgraph"]
    Server --> LangCore["@langchain/core"]
    Server --> Provider["@langchain/openai or provider adapter"]
    Server --> LangSmith["langsmith"]
```

禁止依赖：

- `editor-core -> editor-agent`；
- `editor-agent -> @langchain/langgraph`；
- `editor-agent -> provider SDK`；
- `editor/editor-react -> apps/agent-server` 源码；
- `agent-server -> Vue/React/Konva`；
- 模型输出直接进入 `CommandManager.execute()`。

## 7. 端到端生命周期

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Analyzing: submit intent
    Analyzing --> AwaitingClarification: critical ambiguity
    AwaitingClarification --> Analyzing: answer
    Analyzing --> Planning: requirements ready
    Planning --> Repairing: server schema failure
    Repairing --> Planning: retry within budget
    Planning --> BrowserValidation: valid CanvasChangePlan
    BrowserValidation --> Repairing: compiler feedback
    BrowserValidation --> AwaitingApproval: dry-run succeeds
    AwaitingApproval --> Planning: document, catalog or policy revision changed
    AwaitingApproval --> Executing: approval
    Executing --> Cancelling: cancel requested
    Executing --> Succeeded: commitTask
    Executing --> RolledBack: command failure
    Cancelling --> RolledBack: rollbackTask
    RolledBack --> Planning: user requests revision
    Succeeded --> [*]
```

关键语义：

- 每个编辑器最多一个活动规划会话和一个任务事务；
- 澄清、规划、修订期间不修改 live document；
- 计划 approval 只对绑定 document、catalog 和 policy revision 的 `CompiledPlan` 有效；
- destructive plan 需要增强确认；
- 执行成功后不自动发布。

## 8. CanvasChangePlan 协议

### 8.1 版本与能力握手

浏览器创建规划会话时提交：

```ts
interface PlanningCapabilities {
  supportedPlanSchemaVersions: readonly number[];
  supportedOperations: readonly CanvasPlanOperationKind[];
  documentSchemaVersion: 2;
  editorVersion: string;
  materialCatalogRevision: string;
  promptLocale: string;
}
```

后端只能选择双方共同支持的计划版本。没有交集时返回 `PLAN_SCHEMA_INCOMPATIBLE`，不得忽略未知字段或降级执行。

### 8.2 顶层结构

字段名以实现时 Schema 为准，但语义固定：

```ts
interface CanvasChangePlanV1 {
  schemaVersion: 1;
  planId: string;
  planningSessionId: string;
  baseDocumentRevision: number;
  baseMaterialCatalogRevision: string;
  intentSummary: string;
  operations: CanvasPlanOperation[];
  unresolvedBindings: PendingBindingIntent[];
}
```

计划不包含 model/provider、command、坐标、路径点、风险等级、执行状态或 approval 状态。这些属于会话、编译或执行层。

### 8.3 对象引用

```ts
type ExistingNodeRef = { nodeId: string };
type NewNodeRef = { planRef: string };
type CanvasNodeRef = ExistingNodeRef | NewNodeRef;
```

- 既有对象只能引用规划投影中存在的稳定 ID；
- 新对象使用计划内唯一的 `planRef`；
- 真实 node ID 由浏览器编译器调用 editor-core ID factory 分配；
- 名称、类型或自然语言描述不能作为执行时选择器；
- 名称匹配不唯一时必须回到澄清。

### 8.4 封闭操作集合

```ts
type CanvasPlanOperation =
  | CreateDevicesOperation
  | UpdateDevicesOperation
  | DeleteDevicesOperation
  | LayoutDevicesOperation
  | ConnectPortsOperation
  | DisconnectPortsOperation
  | UpsertBindingsOperation
  | DeleteBindingsOperation;
```

每个 operation 具有稳定 `operationId`，并通过 plan reference 表达依赖。编译器构建依赖图、拒绝循环，再按固定 tie-breaker 拓扑排序。模型不能直接提交底层执行顺序。

### 8.5 关键歧义与默认值

- 每种 operation 由 capability registry 定义不可安全默认的必需字段；
- LangGraph 先做结构化 requirement analysis；
- 任一关键歧义未解决时只返回澄清问题，不返回可确认计划；
- 间距、布局密度、名称模板和管线样式使用版本化领域 preset；
- 模型选择 `compact|normal|relaxed` 等语义 preset，不生成具体几何参数；
- 实际采用的默认项进入 dry-run 影响摘要。

## 9. 规划上下文与隐私

### 9.1 CanvasPlanningProjection

规划投影使用字段白名单，不直接序列化整个 `EditorDocument`。默认包含：

- document revision、schema version 和 canvas bounds；
- node ID、名称、类型、视觉边界和必要视觉状态；
- material type、默认尺寸和稳定端口元数据；
- 语义管道端点；
- selection；
- 安全数据点目录中的 opaque ID、显示名、数据类型和设备语义；
- 与当前能力相关的脱敏业务字段。

明确排除：

- API key、Authorization、Cookie 和请求头；
- 完整 URL、数据源连接配置；
- runtime values 和实时遥测；
- 图片二进制、data URL、Konva 对象；
- 无关业务数据、客户标识和 UI 临时状态。

### 9.2 自适应上下文

1. 对当前 provider/model 记录上下文和输出预算；
2. 预留 `max(8192 tokens, context window 的 25%)` 给输出与编排；
3. 精简完整投影能容纳时使用 full policy；
4. 超限时使用 deterministic relevant policy；
5. relevant seeds 包含用户明确对象、selection、上轮受影响对象和编译诊断对象；
6. 沿语义管道扩展到拓扑闭包，并包含所需 material/port；
7. 每轮替换旧画布投影，不能把历史快照持续追加到消息中。

## 10. Agent Server

### 10.1 规划会话

后端会话保存：

```ts
interface PlanningSessionState {
  planningSessionId: string;
  providerId: string;
  modelId: string;
  promptRevision: string;
  planSchemaVersion: number;
  conversation: SerializableMessage[];
  normalizedIntent: NormalizedCanvasIntent | null;
  pendingClarification: ClarificationQuestion | null;
  latestCompilerFeedback: PlanCompilerFeedback | null;
  repairAttempts: number;
  status: PlanningStatus;
}
```

画布投影只作为当前 turn 输入，不作为后端事实长期保存。首版使用内存 checkpointer 和 idle TTL；服务重启、页面刷新或跨设备恢复不在保证范围内。checkpointer 通过接口注入，后续可替换持久化实现。

### 10.2 LangGraph 边界

推荐节点：

| 节点                   | 职责                                  | 允许副作用 |
| ---------------------- | ------------------------------------- | ---------- |
| `validate_turn`        | 校验会话、capability 和 turn sequence | 无         |
| `analyze_requirements` | 结构化提取意图与关键歧义              | 模型调用   |
| `await_clarification`  | 发出 JSON interrupt                   | 无         |
| `generate_plan`        | 生成声明式计划                        | 模型调用   |
| `validate_plan`        | 服务端 Schema 校验                    | 无         |
| `repair_plan`          | 用结构化诊断修订计划                  | 模型调用   |
| `finalize_turn`        | 输出计划或稳定错误                    | 无         |

LangGraph 不包含 `beginTask`、`executeCommand`、`commitTask` 或 `rollbackTask` 节点。画布事务完全在浏览器内运行。

interrupt 必须遵守：

- graph 使用 checkpointer 和稳定 `thread_id`；
- payload 仅包含 JSON 可序列化澄清问题；
- interrupt 前不执行非幂等副作用；
- 恢复时节点会从头执行，因此 interrupt 前逻辑必须可重放；
- 不能用通用 `try/catch` 把 interrupt 转换为普通失败。

### 10.3 结构化输出与修订

- 优先强制单一 `propose_canvas_change_plan` tool call；
- provider 支持时启用 strict tool schema；
- 无论 strict 与否，都使用服务端本地 Schema 校验；
- 不支持严格工具调用的 provider 可降级 JSON Output；
- Schema 或 browser compiler 诊断最多自动修订 2 次；
- 仍失败则返回稳定 blocker，不无限重试。

### 10.4 Provider adapter

业务 graph 只依赖自有端口：

```ts
interface PlanningModelPort {
  analyzeRequirements(input: RequirementInput, signal: AbortSignal): Promise<RequirementResult>;
  proposePlan(input: PlanningInput, signal: AbortSignal): Promise<unknown>;
}
```

DeepSeek adapter 初始配置：

- OpenAI-compatible base URL `https://api.deepseek.com`；
- model `deepseek-v4-pro`；
- requirement analysis 默认 non-thinking；
- plan generation/repair 默认 thinking；
- tool call 和 JSON Output 能力启动时 probe；
- 传输级 429、5xx 或网络错误最多重试 2 次；
- 会话内不自动切换模型。

若 `ChatOpenAI` 对某项 DeepSeek 扩展兼容不足，adapter 可以使用官方 OpenAI-compatible client，但仍实现同一 `PlanningModelPort`。LangChain 类型不能泄漏到计划协议。

### 10.5 服务传输

- 浏览器通过请求创建/继续/取消 planning session；
- 后端通过 SSE 只推送结构化阶段事件；
- 允许的阶段包括 analyzing、awaiting_clarification、planning、validating、repairing、ready、failed；
- 不流式发送 reasoning content、半成品 JSON 或隐藏思维链；
- 每个 turn 使用 idempotency key 和严格递增序号，网络重试不得触发第二次模型运行；
- 显式 cancel 触发当前模型 AbortSignal，并终止后续 graph 节点。

### 10.6 开发部署边界

首版服务无内建鉴权，但只允许本地开发：

- 默认仅绑定 loopback；
- production mode 或非 loopback 地址在没有 auth adapter 时拒绝启动；
- DeepSeek/LangSmith key 由服务端环境或 Secret Manager 提供；
- 浏览器不接触 provider key；
- 生产鉴权复用宿主身份与租户系统，不在 Agent 内建设账号体系。

## 11. Browser Agent Runtime

### 11.1 公共快照

```ts
type CanvasAgentStatus =
  | "idle"
  | "analyzing"
  | "awaiting_clarification"
  | "planning"
  | "validating"
  | "awaiting_approval"
  | "executing"
  | "cancel_pending"
  | "succeeded"
  | "failed"
  | "cancelled";

interface CanvasAgentSnapshot {
  planningSessionId: string | null;
  status: CanvasAgentStatus;
  transcript: readonly AgentTranscriptItem[];
  pendingQuestion: ClarificationQuestion | null;
  proposedPlan: CanvasChangePlanV1 | null;
  compiledPlan: CompiledPlan | null;
  impactSummary: PlanImpactSummary | null;
  error: AgentError | null;
  editorMutationLocked: boolean;
}
```

Vue/React 组件只消费该快照，不检查 LangGraph 节点或 provider 响应。

### 11.2 Plan compiler 与 dry-run

编译流程：

1. 重新解析共享 Plan Schema；
2. 校验 base document/material revision；
3. 校验所有 existing node IDs 和 plan references；
4. 应用 `AgentCapabilityPolicy`；
5. 由确定性规则计算 destructive classification 和级联影响；
6. 构建依赖图并稳定拓扑排序；
7. 分配真实 IDs，构造规范化 core commands；
8. 在隔离 headless editor/document 上运行完整任务；
9. 收集 command outcomes、warnings 和 before/after diff；
10. 生成不可变 `CompiledPlan` 与完整性 hash。

dry-run 不得先修改 live document 再撤销。

### 11.3 CompiledPlan

```ts
interface CompiledPlan {
  compiledPlanId: string;
  planId: string;
  baseDocumentRevision: number;
  baseMaterialCatalogRevision: string;
  policyRevision: string;
  algorithmRevision: string;
  commands: readonly CompiledCommandDescriptor[];
  impactSummary: PlanImpactSummary;
  resultDocumentHash: string;
  integrityHash: string;
}
```

执行时使用同一份封存结果，不能重新编译后静默执行。任一基准 revision、policy revision 或 integrity hash 不匹配时，`CompiledPlan` 失效并进入计划修订。

### 11.4 计划确认

确认界面以确定性影响摘要为权威，按以下类别展示：

- 新增；
- 修改；
- 删除；
- 新建/断开连接；
- 新建/覆盖/删除绑定；
- 级联影响；
- 领域默认值；
- warnings 和待绑定项。

模型自然语言说明只是辅助。包含 destructive change 时要求额外确认，不能靠模型提供的风险字段决定。

## 12. CommandManager 任务事务

### 12.1 最小接口

具体签名以实现为准，必须具备等价能力：

```ts
interface CommandManager {
  beginTask(metadata: TaskMetadata): TaskHandle;
  executeInTask(task: TaskHandle, command: DocumentCommand): CommandOutcome;
  commitTask(task: TaskHandle): TaskCommitOutcome;
  rollbackTask(task: TaskHandle, reason: TaskRollbackReason): TaskRollbackOutcome;
}
```

`TaskHandle` 必须是 opaque capability，不能由调用方伪造。

### 12.2 事务语义

- 同一 manager 同时最多一个活动 task；
- `beginTask` 捕获 before document、revision、past/future history 和任务元数据；
- 子命令仍使用现有 command brand、normalize、validate 和 no-op 语义；
- 子命令成功后实时更新 live document，但不产生顶层 history entry；
- `commitTask` 将 before/after 作为一个复合 history entry；
- `rollbackTask` 恢复 before document 和事务前 history，不新增 history；
- commit/rollback 必须幂等或返回稳定的重复终态；
- 活动事务期间拒绝外部 document mutation、undo/redo、导入和第二个 task；
- selection、pan、zoom 和只读查看不属于文档事务，可以继续。

### 12.3 取消与失败

- 取消在 command 边界协作生效；
- 已开始的原子 command 完成后不再启动下一条；
- runtime 进入 `cancel_pending`，随后 rollback；
- command failure 立即停止剩余命令并 rollback；
- rollback 失败是最高级别基础设施错误，UI 必须显示“恢复未确认”；
- 真实执行失败后只能生成计划修订并重新确认，不能自动重试或保留部分结果。

### 12.4 历史元数据

复合历史项可以保存：

- task ID、plan ID、plan hash；
- provider/model、prompt/schema revision；
- 影响计数和安全摘要。

不得保存用户原文、完整规划投影、隐藏推理、API 响应或 provider key。`EditorDocument` 导出不携带规划会话和 Agent transcript。

## 13. EditorDocument schema v2

### 13.1 升级原因

语义端口连接和待绑定状态改变了文档可表达的业务事实。继续标记为 v1 会让旧编辑器打开并重新保存时静默丢失语义，因此新文档升级为 v2。

兼容规则：

- 新编辑器读取 v1，并通过纯函数迁移到 v2；
- 新编辑器导出 v2；
- 旧编辑器必须拒绝未知 v2；
- migration fixture 必须版本化；
- v1 几何管道迁移后仍是几何管道，不猜测端口。

### 13.2 物料端口

```ts
interface MaterialPortDefinition {
  id: string;
  role: string;
  medium: string;
  direction: "input" | "output" | "bidirectional";
  anchor: { x: number; y: number };
}
```

- 同一物料内 port ID 唯一；
- role、medium 和 ID 非空；
- anchor 为 `[0, 1]` 有限数；
- Agent 可连接物料必须提供 ports；
- clone、merge 和 runtime override 深拷贝 ports/anchor。

### 13.3 语义管道

```ts
interface PipeConnectionData {
  source: { nodeId: string; portId: string };
  target: { nodeId: string; portId: string };
  medium: string;
  circuit?: string;
}
```

- 连接事实与 `PipeGeometryData.points` 分离；
- source/target 节点和端口必须存在；
- direction、medium 和 circuit 必须兼容；
- 删除设备在同一 command 内级联删除相关语义管道；
- 删除语义管道不删除设备；
- 移动、缩放、旋转或布局设备时重路由关联语义管道；
- 几何管道仍合法，但不参与自动重路由；
- 任一成功 command 后不得存在悬空连接引用。

### 13.4 数据绑定状态

v2 显式区分 resolved binding 与 pending binding。模型只引用 `SafeDataPointCatalog` 中的 opaque ID；无法唯一匹配时创建可枚举的待绑定项，不通过空字段猜测状态。

## 14. 确定性领域能力

### 14.1 布局

- 模型只表达分组、相对区域、方向和 spacing preset；
- core 使用稳定排序和固定精度计算坐标；
- 非目标节点是膨胀障碍；
- 不重叠、不越界；
- 无可行布局时 command 原子失败；
- 相同输入产生相同输出。

首版可采用 layered-grid；算法实现可替换，但必须保留 `algorithmRevision` 和契约测试。

### 14.2 管线路由

- 从端口归一化 anchor 解析精确世界坐标；
- 使用固定邻居顺序的正交 A\* 或等价确定性算法；
- 节点 bounds 膨胀为障碍；
- 路径限制 envelope、visited cells 和时间预算；
- 首尾点精确锚定端口；
- 每段水平或垂直；
- 压缩重复点和共线点；
- 无路线时不修改文档。

## 15. UI 与交互

### 15.1 布局

- full edit 模式使用中央工作区底部可折叠 dock；
- 不增加第三侧栏；
- 窄屏使用全宽 bottom drawer；
- 未配置 Agent 时不显示入口、不创建 runtime、不发网络请求；
- display、preview 和 canvas-only 不启动 Agent。

### 15.2 必备状态

- 输入与简短 transcript；
- 结构化澄清问题；
- SSE 阶段进度；
- 影响摘要与增强确认；
- cancel/cancel pending；
- 成功摘要、待绑定项；
- 失败原因和画布恢复状态；
- 不显示隐藏推理。

### 15.3 跨框架顺序

先稳定 `editor-agent` 和 Vue 参考实现，再使用相同 scripted fixture 完成 React 等价适配。React parity 通过前，不宣告跨框架 MVP 完成。

## 16. LangSmith 与本地观测

LangSmith 是可选、fail-open 的观测层：

- 生产默认隐藏 inputs/outputs，只记录结构、耗时、token、版本、状态、错误码、plan hash 和影响计数；
- 不记录完整画布、用户原文、业务数据或 provider key；
- 开发者可以显式开启完整 Prompt/Response trace；
- 支持按请求禁用追踪；
- trace 上传失败不影响规划结果；
- 本地结构化指标始终保留，不依赖 LangSmith 可用性。

关键指标：

- requirement/plan/repair 调用次数；
- input/output token；
- full/relevant context 决策和投影大小；
- 首次可见状态、计划生成、dry-run 和执行耗时；
- plan schema/compile success rate；
- repair attempts；
- destructive operations 和 confirmation；
- terminal reason；
- 人工修正时间。

## 17. 预算与可靠性

默认目标：

- 首个可见状态或澄清问题：10 秒内；
- 完整计划：60 秒内；
- browser dry-run：1 秒内；
- HVAC 基准事务执行：5 秒内；
- 自动计划修订：最多 2 次；
- 模型传输重试：最多 2 次；
- 一个 editor：一个活动规划会话；
- planning session 使用 idle TTL；
- 所有模型调用和浏览器执行都支持显式取消。

这些值必须集中配置、记录 revision，并由 benchmark 验证。达到预算后返回稳定错误，不无限重试。

## 18. 测试与评估

### 18.1 确定性 CI

CI 使用 scripted model，不调用真实 DeepSeek。覆盖：

- requirement analysis 与多轮澄清；
- Schema 错误和最多两次修订；
- compiler feedback 回流；
- revision 变化导致计划失效；
- destructive risk 与 policy 拒绝；
- dry-run 与真实执行结果一致；
- task commit/rollback/undo/redo；
- 取消发生在规划、预演和 command 执行阶段；
- Vue/React parity；
- bundle 不含 LangGraph/provider key。

### 18.2 Core 契约测试

- task 子命令不产生顶层 history；
- commit 只形成一个历史项；
- rollback 恢复 document、revision、past/future；
- 外部 mutation/undo/redo 在 task 活动时被拒绝；
- v1 -> v2 migration；
- 语义连接完整性与设备删除级联；
- 布局、路由和重路由确定性；
- pending binding round-trip。

### 18.3 真实模型评估

真实 DeepSeek 不作为合并门禁，而是独立评估流程：

- 使用版本化、匿名化真实 HVAC 机房场景；
- 固定 model、prompt/schema、projection 和 algorithm revision；
- 断言设备数量、对象匹配、端口拓扑、风险识别和 plan compile；
- 断言无重叠、管线正交、删除级联、回滚和一次 undo/redo；
- 记录 token、延迟、repair、人工修正和总耗时；
- 不断言自然语言措辞或无关像素完全一致；
- 新 provider 必须通过相同 corpus。

## 19. 分阶段实施门槛

1. **Core transaction gate**：任务事务和历史契约全部通过。
2. **Schema/domain gate**：v2 migration、端口、语义管道和绑定状态通过。
3. **Deterministic execution gate**：无 LLM 即可用静态计划完成 HVAC fixture。
4. **Plan gate**：Schema、projection、compiler、dry-run、policy 和 revision 失效通过。
5. **Server gate**：LangGraph 澄清/计划/修订、DeepSeek probe、SSE 和脱敏 trace 通过。
6. **Vue gate**：完整 scripted UI flow 通过。
7. **React parity gate**：与 Vue 导出等价文档和任务结果。
8. **Live benchmark gate**：真实模型和真实匿名化场景达到成功标准。

任一 gate 未通过时停止依赖它的后续层，不用临时旁路掩盖缺口。

## 20. Definition of Done

- 自然语言先经过关键歧义检查，澄清前画布零变更；
- 后端只生成声明式计划，不执行画布 command；
- 浏览器对服务输出重新校验并完成完整 dry-run；
- 用户确认内容与执行内容来自同一 `CompiledPlan`；
- revision/policy/catalog 变化使计划失效并重新确认；
- destructive changes 使用确定性风险规则和增强确认；
- CommandManager 支持独占任务事务、整体 commit/rollback 和一次 undo/redo；
- EditorDocument v2 持久化语义管道与绑定状态，v1 可迁移；
- DeepSeek V4 Pro 通过结构化输出、取消和延迟 probe；
- LangSmith 默认脱敏且故障不影响规划；
- Agent 默认关闭，无鉴权 server 只能本地开发；
- Vue 与 React 通过相同 scripted fixture；
- 真实匿名化 HVAC benchmark 可复现并记录证据；
- Agent 不自动发布。

## 21. 官方资料

- [DeepSeek Tool Calls](https://api-docs.deepseek.com/guides/tool_calls)
- [DeepSeek JSON Output](https://api-docs.deepseek.com/guides/json_mode/)
- [DeepSeek Models](https://api-docs.deepseek.com/api/list-models)
- [LangGraph Persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence)
- [LangGraph Interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts)
- [LangGraph Streaming](https://docs.langchain.com/oss/javascript/langgraph/streaming)
- [LangChain Chat Model Integrations](https://docs.langchain.com/oss/javascript/integrations/chat)
- [LangSmith Sensitive Data Masking](https://docs.langchain.com/langsmith/mask-inputs-outputs)

实现时以安装版本的官方 TypeScript 类型为 API 权威。架构示例只表达职责与可观察契约，不能替代版本核验。
