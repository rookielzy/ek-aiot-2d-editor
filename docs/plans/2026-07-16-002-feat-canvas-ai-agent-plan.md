---
title: Canvas AI Agent - Plan
type: feat
date: 2026-07-16
deepened: 2026-07-16
topic: canvas-ai-agent
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
---

# Canvas AI Agent - Plan

## Goal Capsule

- **Outcome:** 为运营人员提供一个运行在浏览器内的画布 AI Agent，通过自然语言完成设备创建、自动布局和管道连接，将典型中央空调机房组态从至少 60 分钟缩短到 10 分钟以内。
- **Primary actor:** 根据项目需求为客户配置 2D 组态的运营人员。
- **MVP boundary:** Agent 负责澄清需求、规划语义结构并调用确定性画布工具；数据点缺失时允许创建待处理占位绑定；发布仍由运营人员手动完成。
- **Architecture decision:** 使用自定义 LangGraph.js `StateGraph` 编排有界工具循环，使用 LangChain 的模型与工具抽象；Agent 通过成熟的 CommandManager 修改画布，不直接操作 Konva 或编辑器状态。
- **Product authority:** 本文中的范围、取舍与成功标准已由用户确认。
- **Open blockers:** 需求层面无待确认问题；进入实现前必须完成 CommandManager 能力核验、匿名化真实基准固化和目标浏览器结构化工具调用验证。

---

## Product Contract

### Summary

在现有 Konva.js 编辑器中增加一个框架无关的浏览器端 AI Agent。运营人员描述目标组态后，Agent 在需求充分时直接执行，在需求不足时先提问，并以可回滚的一次任务完成设备创建、布局和管道连接。

### Problem Frame

运营人员当前需要手动从物料库拖入主机、水泵、冷却塔等设备，再逐一调整布局、绘制管道、绑定数据并发布。一个中央空调机房组态通常至少需要 60 分钟，其中大量时间消耗在重复创建、排布与连线，而非需要人工判断的最终校验。

本次 MVP 要验证的核心假设是：LLM 负责理解用户意图、决定设备语义组成与连接拓扑，编辑器中的确定性工具负责精确几何计算和可靠状态变更，两者结合可以在不引入后端的前提下，将典型任务压缩到 10 分钟以内，并保持可撤销、可回滚、可人工修正。

### Key Decisions

- 采用“受控工具循环”，而不是一次性生成整份操作 DSL，也不是允许模型自由操作任意编辑器 API。
- 使用自定义 LangGraph.js `StateGraph` 表达澄清、调用模型、执行工具、刷新上下文、完成或回滚等状态，不以 LangChain `createAgent` 作为 MVP 的顶层编排器。
- LangChain 仅承担模型与工具抽象，画布能力通过少量强类型 Canvas Tools 暴露给 Agent。
- Agent 默认在每轮获得当前完整画布 JSON，并在每次工具执行后重新读取；该策略必须先通过代表性场景的上下文与延迟验证，未通过时改用可覆盖当前任务所需对象的选择性画布快照。
- LLM 决定设备类型、数量、分组与连接拓扑；布局坐标和管线路径由确定性算法计算。
- 工具必须经由 CommandManager 执行；一次 Agent 任务形成统一事务，成功整体提交，失败或越界整体回滚。
- 画布在执行过程中实时显示变化，运营人员在任务完成后可以继续手动调整。
- MVP 运行在浏览器中，不建设 Agent 后端；已接受浏览器直连模型服务的开发阶段限制。
- 不沿用仓库中的现有 Agent draft，避免让历史试验约束本次架构。

### Actors

- A1. **运营人员:** 输入客户的组态需求，回答澄清问题，检查 Agent 结果并手动发布。
- A2. **Canvas AI Agent:** 管理对话与状态流，解释需求，选择工具，判断任务完成或失败。
- A3. **编辑器执行层:** 提供 CommandManager、设备目录、布局算法、管道路由算法和画布序列化能力。
- A4. **模型服务:** 在浏览器会话中完成自然语言理解、结构规划和工具选择。

### Requirements

#### Interaction And Clarification

R1. 系统必须允许运营人员使用自然语言描述要创建或修改的组态，而不要求用户编写 JSON、DSL 或精确坐标。

R2. Agent 必须根据用户输入与当前画布判断执行所需信息是否充分。设备类型、关键数量、布局意图或连接拓扑存在会显著改变结果的歧义时，必须先向用户提问，且在得到明确回答前不得修改画布。

R3. 用户补充信息后，Agent 必须将补充内容并入同一任务上下文，不要求用户重新描述完整需求。

R4. 需求充分后，Agent 必须能够在无需逐步人工确认的情况下开始执行设备创建、布局和管道连接。执行期间必须向用户显示任务状态并提供明确的取消操作；收到取消后，Agent 必须停止发起新的模型和工具调用，等待当前不可中断操作结束，按照 R20 回滚整个任务，并显示“已取消并回滚”的结果。

#### Agent Orchestration And Context

R5. Agent 必须作为浏览器端、框架无关的核心能力运行，并能由现有 Vue 3 与 React 适配层共同使用。

R6. Agent 必须使用自定义 LangGraph.js `StateGraph` 管理任务状态，至少覆盖需求澄清、模型决策、工具执行、上下文刷新、成功提交和失败回滚。

R7. Agent 必须使用 LangChain 的模型与工具抽象接入模型服务和 Canvas Tools，模型供应商不得成为画布能力的直接依赖。

R8. Agent 默认在首次模型决策前读取完整画布 JSON，并在每次画布工具执行后重新读取，再进行下一轮决策。若 D4 的实施前验证未通过，Agent 必须改用确定性生成的任务相关画布快照；该快照必须包含用户指定、工具影响、拓扑关联和当前任务判断所需的全部对象，并保持相同的逐轮刷新要求。

R9. Agent 工具循环必须是有界的。实现计划必须确定最大模型轮次、最大工具调用数、超时、取消和无法继续执行时的终止规则。

R10. Agent 必须只通过注册的、强类型 Canvas Tools 修改画布，不得生成或执行任意 JavaScript，不得直接操作 Konva 节点，也不得绕过编辑器状态层。

R11. 每个 Canvas Tool 必须返回结构化结果，使 Agent 能区分成功、无变更、可重试失败和终止性失败，并能获得本次操作影响的对象标识。

#### Semantic Planning And Deterministic Geometry

R12. LLM 必须负责从用户意图中确定设备类型、数量、语义分组、相对布局意图和连接拓扑。

R13. 设备创建必须通过编辑器设备目录中的稳定标识选择物料，并为新对象产生可供后续布局、连线和人工检查使用的稳定对象标识。

R14. 精确位置、间距、对齐和避免重叠必须由确定性布局能力计算；LLM 不得承担最终像素坐标计算。

R15. 编辑器必须提供机器可读的物料端口定义和端口语义。每条管道必须持久化起止设备与稳定端口引用，将连接拓扑作为语义关系保存；折线路径和基本避障则由确定性管道路由能力计算并作为视觉几何结果保存。LLM 只提供要连接的设备、端口语义和管道关系。当设备移动或布局变化时，编辑器必须能够根据持久化拓扑重新计算管道路径。

R16. 若设备目录、端口定义或拓扑约束无法支持用户要求，Agent 必须将其视为终止性失败，停止整个 Agent 任务，说明具体缺口，并按照 R20 回滚本次任务产生的全部画布变更；不得猜测不存在的设备或端口。

#### Command And Transaction Behavior

R17. 所有画布变更必须通过完整的 CommandManager 执行，并进入编辑器统一的 undo/redo 历史；Canvas Tools 不得维护第二套平行历史。

R18. 一次 Agent 任务必须作为一个可识别的事务运行。工具执行期间，用户可以在画布上看到实时结果。

R19. Agent 成功完成任务时，事务必须作为一个连贯的历史操作提交，使用户能够通过一次任务级撤销恢复到执行前状态。

R20. Agent 任务因工具失败、达到循环上限、超时、用户取消或模型无法继续而终止时，必须回滚该任务造成的全部画布变更，恢复到任务开始前状态。

R21. Agent 结束后，运营人员必须能够继续使用现有编辑器能力手动调整设备、布局和管道，不得将结果锁定为 Agent 专用状态。

#### Data Binding And Delivery Boundary

R22. 当现有数据目录中存在可明确识别的数据点时，Agent 可以为设备创建数据绑定。

R23. 当真实数据点缺失或无法唯一确定时，Agent 必须创建带有明确“待绑定”标记的占位绑定，并向运营人员汇总未解决项；该情况不得阻止设备创建、布局和管道连接的完成。

R24. MVP 的核心成功判定不得依赖真实数据绑定全部完成。

R25. Agent 不得自动发布组态；运营人员检查并修正结果后，继续使用现有发布流程完成交付。

### Key Flows

#### F1. Clarify And Build A Composition

1. A1 输入中央空调机房的自然语言需求。
2. A2 结合 R8 定义的当前画布上下文判断设备数量、布局或拓扑是否存在关键歧义。
3. 若信息不足，A2 提问并等待 A1 回答，期间不产生画布变更。
4. 信息充分后，A2 开启 CommandManager 任务事务并进入有界工具循环。
5. A2 显示任务执行状态和取消操作；若 A1 取消，A2 停止发起新调用并进入 F3 回滚流程。
6. A2 决定语义结构，调用设备创建、自动布局和管道连接工具。
7. A3 通过 CommandManager 执行变更，并在需要时调用确定性布局或路由能力。
8. A2 获取结构化工具结果与刷新后的画布上下文，再决定下一步。
9. 达到目标后，A2 提交任务事务并向 A1 汇总完成结果和待人工处理项。

#### F2. Continue With Placeholder Bindings

1. A2 在组态过程中尝试匹配设备所需数据点。
2. 数据点无法明确匹配时，A2 调用绑定工具创建待处理占位绑定。
3. A2 继续完成设备、布局和管道任务。
4. 任务完成后，A2 向 A1 列出所有待绑定项，由 A1 后续处理。

#### F3. Roll Back A Failed Task

1. A2 已经执行一个或多个画布工具，但后续工具返回终止性失败，或任务达到终止条件。
2. A2 停止继续调用画布工具。
3. A3 通过 CommandManager 回滚当前 Agent 事务的全部变更。
4. A2 向 A1 说明失败原因和未满足的前置条件，画布保持任务开始前状态。

### Agent State Flow

```mermaid
flowchart TB
    A["运营人员输入需求"] --> B["按 R8 读取画布上下文"]
    B --> C{"需求是否充分"}
    C -- "否" --> D["提出澄清问题"]
    D --> A
    C -- "是" --> E["开启 CommandManager 事务"]
    E --> F["LLM 决定语义结构与下一工具"]
    F --> G{"任务是否完成"}
    G -- "是" --> H["提交任务事务"]
    H --> I["汇总结果与待处理项"]
    G -- "否" --> J["调用强类型 Canvas Tool"]
    J --> K["CommandManager 执行命令"]
    K --> L["确定性布局或管道路由"]
    L --> M{"结构化结果"}
    M -- "成功或无变更" --> N["按 R8 刷新画布上下文"]
    N --> F
    M -- "终止性失败" --> O["回滚整个任务事务"]
    O --> P["报告失败原因"]
    F -- "超时、取消或达到上限" --> O
```

### Acceptance Examples

AE1. **完整中央空调机房需求:** 给定一个可编辑画布，以及已经明确的主机、水泵、冷却塔数量、相对布局要求和连接关系；当运营人员提交需求时；则 Agent 自动创建对应设备，使用确定性布局排布对象，完成要求的管道连接，并将任务作为一个历史操作提交。

AE2. **关键数量缺失:** 给定用户只说“帮我做一个中央空调机房”，且当前画布和上下文不能推断关键设备数量；当 Agent 处理输入时；则 Agent 先询问设备数量或可接受的默认配置，不得在用户回答前修改画布。

AE3. **数据点缺失:** 给定设备、布局和管道信息充分，但真实数据点不存在；当 Agent 执行任务时；则 Agent 创建明确标记的待绑定占位项，继续完成三项核心能力，并在结果摘要中列出待绑定项。

AE4. **中途连接失败:** 给定 Agent 已创建并布局设备，但管道路由因缺失端口定义而终止；当任务结束时；则本次 Agent 创建、移动和连接产生的全部变更被回滚，画布恢复到任务开始前状态，并报告缺失的端口定义。

AE5. **单步工具返回无变更:** 给定目标设备已经处于期望位置；当布局工具返回无变更时；则 Agent 将其作为有效结果处理，不重复执行同一操作直至耗尽循环上限。

AE6. **人工交付边界:** 给定 Agent 已成功完成设备、布局和管道；当任务提交时；则组态保持可编辑，Agent 不触发发布，运营人员可以手动校验、修正和发布。

AE7. **框架适配一致性:** 给定相同的编辑器状态、用户需求和模型决策；当 Vue 3 或 React 宿主启动 Agent 任务时；则二者通过同一个框架无关 Agent 核心与 Canvas Tool 契约获得等价的画布结果和事务行为。

AE8. **用户取消执行:** 给定 Agent 已经通过一个或多个工具修改画布且仍在运行；当运营人员发起取消时；则 Agent 不再发起新的模型或工具调用，等待当前不可中断操作结束，回滚本次任务的全部变更，并明确显示任务已取消且画布已恢复。

### Benchmark Scenario

实施开始前必须从真实客户项目中确定至少一个版本化的中央空调机房验收基准。基准必须固定记录设备种类与数量、预期连接拓扑、初始画布、可用物料、布局与管道合格条件、允许的人工修正范围，以及从首次输入到达到合格结果的总耗时。基准发生变化时必须产生新版本，避免不同版本的结果被直接比较。

### Success Criteria

- SC1. 在版本化中央空调机房验收基准上，从运营人员首次输入需求，到设备、布局和管道达到基准定义的合格条件（包含允许范围内的人工修正），总耗时不超过 10 分钟。
- SC2. 在信息充分且设备目录与端口定义完整的场景中，设备创建、自动布局和管道连接均由 Agent 完成，无需运营人员逐个拖放或逐条绘管。
- SC3. 需求存在关键歧义时，首次画布变更发生在运营人员完成必要澄清之后。
- SC4. 失败、取消、超时或达到循环上限的任务不会在画布中留下该任务产生的部分变更。
- SC5. 成功任务可通过一次任务级撤销恢复到执行前状态，并可通过重做恢复结果。
- SC6. 缺少真实数据点不会导致 MVP 核心任务失败，所有占位绑定均可被运营人员明确识别。
- SC7. Vue 3 与 React 宿主复用同一个 Agent 核心、状态图和 Canvas Tool 契约，不产生两套行为实现。

### Scope Boundaries

#### In Scope

- 运营人员自然语言输入与多轮澄清。
- 浏览器端 LangGraph.js 状态图和有界工具循环。
- LangChain 模型与工具抽象。
- 框架无关 Agent 核心以及 Vue 3、React 接入能力。
- 设备创建、确定性自动布局和确定性管道连接工具。
- 机器可读的物料端口定义、设备端口引用和持久化连接拓扑。
- 默认使用完整画布 JSON 的逐轮读取与刷新；若 D4 验证未通过，则包含满足当前任务所需全部对象的选择性画布快照也在范围内。
- CommandManager 任务事务、任务级提交、撤销、重做和整单回滚的集成。
- 可选的现有数据点匹配，以及真实数据点缺失时必须创建的待绑定占位项。
- 中央空调机房作为 MVP 的首个端到端验收场景。

#### Out Of Scope

- CommandManager 本身的设计、补全或迁移；本文假设其已经成熟可用。
- 自动发布和交付审批。
- 鉴权、权限控制、密钥保护、数据脱敏和其他生产安全治理。
- Agent 后端、服务端会话、远程任务队列和跨设备恢复。
- 创建真实数据源、自动发现全部数据点或保证所有绑定最终完成。
- 针对超大画布的通用摘要、检索、分块或增量上下文优化；D4 验证触发的代表性 MVP 场景选择性快照除外。
- 从任意截图、CAD 文件或非结构化文档自动还原组态。
- 沿用或迁移仓库中的现有 Agent draft。

### Dependencies And Assumptions

- D1. 完整 CommandManager 在 Agent 实现前已经可用，至少支持命令注册与执行、异步串行化、任务事务、任务级提交、整单回滚、undo 和 redo。该能力是本计划的前置依赖，不是本计划的交付内容。
- D2. 编辑器能够以稳定、可供模型理解的结构序列化完整画布 JSON，并能在每次工具执行后重新读取。
- D3. 设备目录为主机、水泵、冷却塔等物料提供稳定标识；端口和连接关系模型由 R15 及 In Scope 定义，不作为已有能力假设。
- D4. 实施开始前必须使用版本化验收基准中的代表性画布验证完整上下文策略：统计画布 JSON、系统提示、设备目录和工具定义的总 token 体积，确认符合所选模型的上下文限制并保留实现计划定义的输出余量，同时测量典型多轮工具循环能否满足 SC1。若任一条件未通过，选择性画布快照必须纳入 MVP 实现。
- D5. 所选模型服务支持浏览器访问、结构化工具调用以及项目需要的跨域配置。MVP 接受浏览器端凭据暴露风险。
- D6. 确定性布局与管道路由能力作为 Agent 功能的一部分提供，并通过 Canvas Tools 与 CommandManager 接入；模型不生成最终几何结果。
- D7. 用户在 Agent 任务执行过程中不同时进行会与该任务冲突的手动画布操作；具体交互锁定策略由实现计划确定。
- D8. 中央空调机房的业务语义、常用拓扑和物料约束可以通过提示上下文、设备元数据与工具描述充分表达，无需在 MVP 中建设独立知识库。

### Sources And Research

- `research/202607161113Research.md` - CommandManager 调研及编辑器命令体系背景。
- `docs/plans/2026-04-22-005-feat-editor-core-unit5-detailed-plan.md` - 现有编辑器 `state + reducer-like actions + history` 架构背景。
- [LangGraph overview](https://docs.langchain.com/oss/javascript/langgraph/overview) - LangGraph 的底层状态编排定位。
- [LangGraph Graph API](https://docs.langchain.com/oss/javascript/langgraph/graph-api) - `StateGraph`、节点、边和状态更新模型。
- [LangChain tools](https://docs.langchain.com/oss/javascript/langchain/tools) - 强类型工具定义和结构化调用结果。
- [LangChain agents](https://docs.langchain.com/oss/javascript/langchain/agents) - LangChain Agent 与 LangGraph 的关系，用于确认本项目采用自定义图而非默认 `createAgent`。
- [LangChain frontend overview](https://docs.langchain.com/oss/javascript/langchain/frontend/overview) - 前端 Agent 集成的官方架构背景；本 MVP 有意选择浏览器直连、无后端的简化边界。

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged。以下 Planning Contract 只补充实现方式、依赖顺序和验证门槛，不改变既有 R、F、AE 与 SC 的含义。

### Preconditions

- P1. 在开始 U2 之前，`@ek-aiot/2d-editor-core` 必须已经公开完整 CommandManager 契约，并通过事务开始、命令执行、任务级提交、整单回滚、undo、redo 和异步串行化测试；若该前置条件未满足，应暂停 Agent 实现并先完成 CommandManager 工作。
- P2. 在开始 U3 的上下文门槛与基准实现之前，团队必须提供一份匿名化真实中央空调机房基准，包含固定设备数量、设备类型、连接拓扑、初始画布、可用物料、允许人工修正项和计时规则。计划不虚构这些业务数据。
- P3. 在锁定完整画布上下文策略之前，必须选定一个 OpenAI 兼容模型，记录其上下文窗口、单次输出上限和跨域要求，并在目标浏览器中完成一次无画布副作用的结构化工具调用；该验证失败时不得进入 U3。
- P4. 浏览器刷新、标签页崩溃和跨设备恢复不在 MVP 保证范围内；运行中的 Agent 任务只使用内存状态和内存 checkpoint。

### High-Level Technical Design

```mermaid
flowchart LR
    UI["Vue / React Agent Panel"] --> RT["@ek-aiot/2d-editor-agent runtime"]
    RT --> LG["LangGraph StateGraph"]
    LG --> MODEL["Injected LangChain chat model"]
    LG --> TOOLS["Typed Canvas Tools"]
    TOOLS --> GW["EditorCanvasGateway"]
    GW --> CM["CommandManager task transaction"]
    CM --> CORE["editor-core domain commands"]
    CORE --> DOC["EditorDocument + material catalog"]
    CORE --> GEO["Deterministic layout and routing"]
    DOC --> CTX["Canvas context provider"]
    CTX --> LG
```

#### Package Boundaries

| Package | Responsibility | Explicit non-responsibility |
| --- | --- | --- |
| `packages/editor-core` | Persisted schema, material ports, semantic pipe topology, deterministic layout/routing primitives, Agent-facing domain commands | LangGraph, prompts, model SDKs, conversation UI |
| `packages/editor-agent` | StateGraph, model/tool protocol, context assembly, execution budgets, cancellation, task transaction coordination, run metrics | Konva node mutation, Vue/React state ownership, provider-specific credential UI |
| `packages/editor` | Vue shell integration, Agent panel, runtime-to-Pinia/CommandManager adapter, placeholder binding presentation | Independent Agent state machine |
| `packages/editor-react` | React shell integration, Agent panel, runtime-to-controller/CommandManager adapter, placeholder binding presentation | Independent Agent state machine |
| `apps/playground` and `apps/react-playground` | Browser model construction, development-only credentials, live smoke testing and benchmark execution | Published Agent orchestration logic |

#### Persisted Domain Model

- `MaterialItem.ports?` is an optional list of stable port definitions. Each port has a stable `id`, business `role`, `medium`, flow `direction` and normalized anchor position. Optionality preserves existing custom material callers; Agent-connectable materials must provide ports.
- `NodeInstance.connectionData?` is allowed only on `pipe_path` nodes and stores source/target `{ nodeId, portId }` references. `PipeGeometryData.points` remains the rendered route rather than the source of truth.
- `DataBindingItem.resolution?` distinguishes `resolved` from `placeholder`. Legacy items without the field retain their current behavior; Agent-created unresolved bindings must write `placeholder` explicitly.
- `schemaVersion` remains `1` because all new persisted fields are additive and optional. The codec must validate fields when present and continue parsing/exporting legacy documents without migration.
- Existing manually drawn geometry-only pipes remain valid. Only pipes with `connectionData` participate in automatic rerouting.

#### Agent Runtime Contract

- `createCanvasAgentRuntime` receives an injected LangChain chat model, an `EditorCanvasGateway`, context policy, execution limits and a clock. It does not construct provider clients or read credentials.
- The runtime exposes `submit`, `resume`, `cancel`, `subscribe` and `getSnapshot`. Vue and React panels render the same framework-neutral snapshot states: `idle`, `analyzing`, `awaiting_input`, `executing`, `cancel_pending`, `succeeded`, `failed`, `cancelled`.
- The gateway exposes current document/material reads and CommandManager task methods: begin, execute registered command, commit and rollback. It is the only mutation dependency available to Canvas Tools.
- Tool results use a closed status union: `success`, `no_change`, `retryable_error`, `terminal_error`; all results include an operation name and affected IDs, while errors also include a stable reason code and user-safe detail.
- Run metrics record total elapsed time, clarification wait, execution time, model rounds, tool calls, tool statuses and context-size measurements. Metrics contain no hidden reasoning and are sufficient for the benchmark gate.

#### Graph And Side-Effect Boundaries

```mermaid
stateDiagram-v2
    [*] --> CaptureContext
    CaptureContext --> AnalyzeRequirements
    AnalyzeRequirements --> AwaitInput: key requirement ambiguity
    AwaitInput --> CaptureContext: resume answer
    AnalyzeRequirements --> BeginTransaction: requirements ready
    BeginTransaction --> Decide
    Decide --> ExecuteTool: exactly one canvas tool call
    ExecuteTool --> RefreshContext: success / no change / retryable
    RefreshContext --> Decide: budget remains
    Decide --> Commit: complete task call
    Decide --> Rollback: blocker / invalid protocol / budget exhausted
    ExecuteTool --> Rollback: terminal error
    Decide --> Rollback: timeout / cancelled
    Commit --> [*]
    Rollback --> [*]
```

- Requirement analysis uses structured output before any transaction begins. Missing material information produces one JSON-serializable LangGraph `interrupt` payload and no editor side effect.
- The clarification node performs no mutation before `interrupt`, because LangGraph resumes by restarting that node. The same task resumes with the same `thread_id` through `Command({ resume })` and an in-memory checkpointer.
- After requirements are ready, the model is bound to mutation tools plus explicit `complete_task` and `report_blocker` terminal tools. Every model round must contain exactly one recognized tool call; zero, multiple or malformed calls are protocol failures and never execute a partial batch.
- Default limits are 10 model rounds, 8 mutating tool calls, 2 consecutive protocol/retryable failures and a 5-minute execution deadline beginning at transaction start. Clarification wait is excluded from the runtime deadline but remains included in SC1's human workflow timing.
- A cancellation signal aborts a pending model request when the provider supports it, prevents new model/tool calls, lets an already-started indivisible editor command finish, then rolls back the task transaction.
- The UI disables mutating editor controls while an Agent transaction is active. Selection, pan and zoom may remain available because they do not enter the document transaction.

#### Deterministic Geometry

- Layout uses a stable layered-grid algorithm driven by semantic groups, group direction/order, spacing and an optional target region. Input order and IDs are deterministic tie-breakers; model-generated pixel coordinates are rejected.
- Layout treats non-target nodes as inflated axis-aligned obstacles and selects the nearest valid slots. If the requested set cannot fit in the canvas/region without overlap, the command returns a terminal constraint error.
- Pipe routing uses a four-neighbor orthogonal A* grid with stable neighbor ordering, inflated non-pipe node bounds and bend penalties. It resolves exact world endpoints from material port anchors, compresses collinear segments and returns terminal failure when no valid path exists.
- Pipe-to-pipe crossing minimization and general CAD routing are not acceptance requirements. Existing semantic pipes reroute after node visual changes through the shared reroute primitive; a missing material or port keeps the previous geometry for manual actions but is terminal inside an Agent task.

#### Canvas Context Policy

- A model round receives the current `EditorDocument`, available material/port summaries, current selection, normalized user intent, latest tool result and remaining budgets. Previous full canvas snapshots are replaced rather than appended to message history.
- `FullCanvasContextProvider` is the default. Context serialization is deterministic so identical editor states produce byte-stable snapshots for tests and caching.
- The gate reserves the larger of 8,192 tokens or 25% of the selected model context window for output and orchestration overhead. Full context passes only when every benchmark round remains below the remaining input budget and context assembly stays below 200 ms at p95 on the benchmark machine.
- If the gate fails, `RelevantCanvasContextProvider` becomes part of MVP. It seeds from explicitly named/selected/affected nodes, expands through persisted topology until closure, includes all relevant materials/ports and reports ambiguity instead of silently dropping required objects.
- Token measurement prefers provider/model usage or tokenizer support. A conservative character estimator with a documented safety multiplier is allowed only when exact counting is unavailable.

### Key Technical Decisions

- KTD1. Introduce `@ek-aiot/2d-editor-agent` as a separate framework-neutral package. LangGraph dependencies do not enter `editor-core`.
- KTD2. Depend directly on `@langchain/langgraph` and `@langchain/core`; use `zod` for graph/tool schemas. Do not add the top-level `langchain` package unless an implemented API actually requires it.
- KTD3. Keep model construction provider-neutral in published packages. `@langchain/openai` is a playground dependency used to demonstrate a browser-compatible OpenAI client.
- KTD4. Store pipe semantics outside rendered geometry in `NodeInstance.connectionData`; geometry can be deterministically regenerated from stable device/port references.
- KTD5. Keep document schema version 1 and make new persisted fields optional for backward compatibility; strict validation applies when fields are present.
- KTD6. Use a custom `StateGraph` with a dedicated clarification interrupt and an explicit one-tool-per-round protocol instead of `createAgent` or a generated operation DSL.
- KTD7. Start the CommandManager task transaction only after clarification. Success commits one composite history entry; every non-success terminal path calls rollback exactly once.
- KTD8. Implement layout and orthogonal routing as pure deterministic core functions, then expose them through registered commands. Canvas Tools never call headless mutations directly.
- KTD9. Treat full context as a measured default, not an unconditional architectural commitment. The context-provider interface and sizing telemetry exist before the full/selective gate is run.
- KTD10. Share runtime behavior and snapshot contracts across Vue and React while allowing each framework to own its view component and editor-state adapter.
- KTD11. Keep real-provider calls out of deterministic CI. CI uses scripted models; live browser runs provide CORS, tool-calling, latency and 10-minute benchmark evidence.
- KTD12. Limit MVP geometry guarantees to the versioned HVAC benchmark and documented constraints; unsupported materials, ports and topologies fail visibly and atomically.

### Decision Rationale And Rejected Alternatives

| Decision | Why it wins here | Rejected alternative |
| --- | --- | --- |
| Separate Agent package | Keeps optional orchestration dependencies above the serializable editor engine and gives Vue/React one shared runtime | Putting LangGraph in `editor-core` would couple every core consumer to model/runtime concerns; two framework-specific Agents would drift |
| Custom `StateGraph` | Makes clarification, transaction start, bounded retries and every rollback edge explicit and testable | `createAgent` hides lifecycle choices needed for task-level atomicity; a generated operation DSL adds a second planner/executor protocol before the MVP proves value |
| Semantic `connectionData` plus derived geometry | Stable node/port references survive layout changes and allow deterministic rerouting | Treating polyline points as topology cannot identify endpoints reliably; persisting only model intent would leave the renderer without reproducible geometry |
| Additive schema-v1 fields | Existing documents and callers remain valid while new Agent-created objects carry richer semantics | A schema-v2 migration would add conversion/rollout work without a breaking representation change; inferring new semantics from legacy fields would remain ambiguous |
| Core-owned deterministic layout/routing | The same inputs produce reviewable geometry in both frameworks and all mutations remain command-controlled | LLM pixel coordinates are unstable; a general CAD solver is outside the benchmark scope and adds a large dependency/behavior surface |
| Measured full context with a provider abstraction | Starts with the clearest context contract while preserving a deterministic escape hatch before limits are hit | Always-full without a gate can fail late; summary-only from day one adds omission risk and complexity before representative measurements exist |
| In-memory checkpointing | Matches the explicitly browser-only, no-backend MVP and supports clarification resume in one tab | Durable checkpoints require a persistence service and crash-recovery product semantics that are out of scope |

### Dependency And Compatibility Notes

- Add `packages/editor-agent` to the existing `packages/*` workspace glob; no workspace configuration change is required.
- `packages/editor-agent/package.json` owns `@langchain/core`, `@langchain/langgraph`, `zod` and `@ek-aiot/2d-editor-core`. Its Vite library build externalizes all four package families and Node built-ins, matching existing library-package practice.
- Vue and React editor packages add `@ek-aiot/2d-editor-agent` as a workspace dependency and externalize it in their Vite builds. Agent UI is opt-in through an `agent` prop; existing consumers without the prop retain current behavior.
- Both playgrounds add `@langchain/openai` and create the injected model at the application edge. The key is entered at runtime and held in memory; no key is committed or embedded as a `VITE_*` build constant.
- Install versions compatible with the repository's Node 22, TypeScript 5.9 and ESM configuration, then commit the resolved `pnpm-lock.yaml`. At planning time, the npm registry reports `@langchain/langgraph` 1.4.8; implementation must still use the installed package types as the API authority.

### System-Wide Impact

- **Document compatibility:** Exported documents may contain optional `connectionData` and binding-resolution fields. Import remains backward compatible, but downstream consumers that preserve unknown fields must be checked with round-trip fixtures.
- **Material API:** `MaterialItem` gains optional port metadata, and built-in HVAC assets/catalog move to core. Runtime material suppliers remain valid, but Agent connection requests against materials without ports fail explicitly.
- **History and editor lifecycle:** One Agent run spans multiple asynchronous model turns but owns one CommandManager task transaction. Framework adapters must block competing document mutations without blocking view-only canvas interaction.
- **Rendering:** Konva continues rendering `PipeGeometryData.points`; it does not resolve semantic topology. Rerouting happens before state reaches the stage, preserving the current headless-to-stage boundary.
- **Package distribution:** The new dependency direction is `editor/editor-react -> editor-agent -> editor-core`; core never imports upward. Build externalization and public-export tests guard against cycles and accidental provider bundling.
- **Runtime memory:** Messages, checkpoints and metrics live for one browser task/session. Terminal cleanup releases runtime references; refresh/crash recovery and long-term conversation memory remain outside the contract.
- **Performance:** Context assembly and A* routing receive explicit size/search budgets. Exceeding either produces a measured fallback or terminal constraint result instead of an unbounded browser task.
- **Operations:** Live provider and benchmark runs are manual release evidence because CI has no credentials and network determinism. The evidence document records the environment and model revision needed to interpret regressions.

### Risks And Mitigations

| Risk | Mitigation / gate |
| --- | --- |
| Assumed CommandManager contract differs from the eventual implementation | P1 is a hard gate; adapt only `EditorCanvasGateway`, never create a second history/transaction system |
| Browser model access fails because of CORS or provider SDK behavior | P3 validates a minimal structured tool call before Agent package implementation; U7 repeats it in both integrated playgrounds |
| Full canvas context grows beyond model limits | KTD9 context sizing, reserved output budget and deterministic selective-provider fallback |
| Model repeats a no-op or emits invalid/multiple tool calls | Stable call fingerprinting, consecutive-failure budget and one-tool validation before execution |
| Cancellation races with an editor mutation | Commands are indivisible; cancellation blocks subsequent calls and rolls back after the current command settles |
| Semantic pipes become stale after manual device movement | Shared reroute hook in node visual commands plus persisted endpoints; failure preserves old geometry and surfaces diagnostics |
| Vue and React drift | Shared runtime contract, shared HVAC catalog, equivalent adapter tests and the same scripted benchmark trajectory |
| Real benchmark cannot be reproduced | Version the anonymized fixture and record model, prompt revision, context policy, run metrics and permitted manual corrections |

### Planning Research

- [LangGraph Graph API](https://docs.langchain.com/oss/javascript/langgraph/graph-api) supports custom state, nodes, conditional edges and controlled loops, which is the basis for KTD6.
- [LangGraph interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts) requires a checkpointer and stable `thread_id`, and restarts the interrupted node when resumed; this drives the no-side-effect-before-interrupt rule.
- [LangGraph persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence) documents `MemorySaver` as in-memory only, matching the browser-session boundary in P4.
- [LangChain tools](https://docs.langchain.com/oss/javascript/langchain/tools) provides typed schema validation and structured tool-call handling for the Canvas Tool layer.
- [ChatOpenAI integration](https://docs.langchain.com/oss/javascript/integrations/chat/openai) documents tool calling, structured output and passthrough client configuration used by the playground provider adapter.
- [@langchain/langgraph on npm](https://www.npmjs.com/package/%40langchain/langgraph) confirms the package's current JavaScript/TypeScript distribution and version baseline.

### Open Questions

No unresolved product decision remains. P1-P3 are implementation inputs with explicit stop conditions; failure to satisfy them blocks the dependent unit rather than authorizing an inferred replacement.

---

## Implementation Units

### U1. Extend The Core Domain Model And Shared HVAC Catalog

**Outcome:** The editor can describe stable material ports, persist semantic pipe endpoints, identify placeholder bindings and expose the same Agent-connectable HVAC materials to Vue and React without breaking legacy documents.

**Traces to:** R13-R16, R22-R23, AE3-AE4, AE7, KTD4-KTD5.

**Files:**

- `packages/editor-core/src/types/schema.ts`
- `packages/editor-core/src/utils/editorDocumentCodec.ts`
- `packages/editor-core/src/headless/document.ts`
- `packages/editor-core/src/headless/materials.ts`
- `packages/editor-core/src/materials/hvac.ts` (new)
- `packages/editor-core/src/materials/assets/hvac/chiller.png` (move from Vue package)
- `packages/editor-core/src/materials/assets/hvac/pump.png` (move from Vue package)
- `packages/editor-core/src/materials/assets/hvac/tower.png` (move from Vue package)
- `packages/editor-core/src/index.ts`
- `packages/editor/src/materials/index.ts`
- `packages/editor/src/materials/resolve.ts`
- `packages/editor-react/src/materials/index.ts`
- `packages/editor-react/src/materials/resolve.ts`
- `packages/editor-core/src/__tests__/editorDocumentCodec.test.ts`
- `packages/editor-core/src/headless/__tests__/document-roundtrip.test.ts`
- `packages/editor-core/src/headless/__tests__/material-ports.test.ts` (new)
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- `packages/editor/src/__tests__/editor-index-export-parity.test.ts`
- `packages/editor-react/src/__tests__/material-panel.test.tsx`

**Implementation:**

- Add the optional port, connection and binding-resolution types defined in the Planning Contract. Validate non-empty IDs, unique port IDs per material, normalized anchors and source/target reference structure.
- Parse legacy documents without new fields and round-trip new fields without changing `schemaVersion`. Reject connection data on non-pipe nodes and malformed endpoint references.
- Centralize chiller, pump and cooling-tower material definitions and image assets in core. Define stable HVAC port roles/medium/directions and let both shells supply localized names while consuming identical metadata.
- Update every material clone/merge path to deep-copy ports so runtime material overrides cannot mutate shared definitions.
- Add helper selectors for material/port lookup and explicit placeholder detection; do not overload an empty `propertyId` as the only marker for newly created Agent placeholders.

**Tests:**

- A legacy schema-v1 document without the new fields parses and exports unchanged in meaning.
- A semantic pipe round-trips both endpoint references and rendered geometry; invalid node/port shapes fail with path-specific codec errors.
- Duplicate material port IDs, invalid anchors and empty roles are rejected by the material normalizer.
- Vue and React built-in catalogs expose the same HVAC material types and port metadata.
- An Agent placeholder is distinguishable from a resolved binding and from a legacy binding with no explicit resolution field.

**Dependencies:** None.

**Exit criteria:** Public core types and helpers compile, existing document fixtures remain compatible, and both shells can resolve Agent-connectable HVAC materials with stable ports.

### U2. Add Deterministic Layout, Routing And Agent Domain Commands

**Outcome:** Strongly typed editor commands can create devices, lay them out, connect stable ports, reroute semantic pipes and create resolved/placeholder bindings without accepting model-generated geometry.

**Traces to:** R10-R21, AE1, AE4-AE5, KTD7-KTD8-KTD12.

**Files:**

- `packages/editor-core/src/headless/agentLayout.ts` (new)
- `packages/editor-core/src/headless/pipeRouting.ts` (new)
- `packages/editor-core/src/headless/pipeConnections.ts` (new)
- `packages/editor-core/src/headless/nodesVisual.ts`
- `packages/editor-core/src/headless/pipes.ts`
- `packages/editor-core/src/headless/dataBinding.ts`
- `packages/editor-core/src/headless/index.ts`
- `packages/editor-core/src/agent/commands.ts` (new)
- `packages/editor-core/src/index.ts`
- `packages/editor-core/src/headless/__tests__/agent-layout.test.ts` (new)
- `packages/editor-core/src/headless/__tests__/agent-pipe-routing.test.ts` (new)
- `packages/editor-core/src/headless/__tests__/agent-pipe-connections.test.ts` (new)
- `packages/editor-core/src/headless/__tests__/agent-commands.test.ts` (new)
- `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`
- `packages/editor-core/src/headless/__tests__/history-undo-redo.test.ts`

**Implementation:**

- Implement pure layered-grid layout with deterministic ordering, obstacle inflation, bounds checks and explicit no-change/constraint results.
- Implement port-to-world coordinate resolution including node scale and rotation, then orthogonal grid A* routing with stable tie-breakers, bend penalties, obstacle clearance and collinear-point compression. Bound the search to the canvas/route envelope and a configurable maximum visited-cell budget.
- Create/patch semantic pipes atomically so `connectionData` and `geometryData` cannot diverge. Add rerouting for affected semantic pipes after node visual mutations; leave geometry-only pipes untouched.
- Register Agent domain commands for create-devices, layout-devices, connect-devices and bind-data against the assumed CommandManager public API. Command handlers return affected IDs and stable error reasons.
- Keep pure algorithms free of history writes. Only registered command handlers participate in CommandManager transactions; do not call `captureHistoryCheckpoint` as an Agent-specific fallback.

**Tests:**

- Identical layout input produces identical coordinates, does not overlap target/fixed nodes and reports `no_change` when already satisfied.
- Routing starts/ends at resolved ports, avoids inflated device bounds, is orthogonal and deterministic. No-route and search-budget exhaustion cases fail without leaving a pipe or blocking the browser.
- Moving or relaying a connected device reroutes its semantic pipes; undo/redo restores device and pipe geometry together.
- Unknown materials, missing ports, incompatible medium/direction and missing node references return terminal errors before mutation.
- A batch command failure followed by terminal task handling leaves no partial nodes or pipes after the CommandManager transaction rolls back.

**Dependencies:** U1 and P1.

**Exit criteria:** Core can produce the benchmark's device/layout/topology result through commands alone, with no LangGraph or framework dependency and with task-compatible undo/redo behavior.

### U3. Create The Framework-Neutral Agent Package, Tool Contracts And Context Gate

**Outcome:** A publishable Agent package provides validated tools, a CommandManager gateway, deterministic context providers, execution limits and benchmark/context measurement infrastructure before orchestration is added.

**Traces to:** R5, R7-R11, R13-R16, D4-D5, KTD1-KTD3-KTD9.

**Files:**

- `packages/editor-agent/package.json` (new)
- `packages/editor-agent/tsconfig.json` (new)
- `packages/editor-agent/tsconfig.build.json` (new)
- `packages/editor-agent/vite.config.ts` (new)
- `packages/editor-agent/src/index.ts` (new)
- `packages/editor-agent/src/contracts.ts` (new)
- `packages/editor-agent/src/canvas/EditorCanvasGateway.ts` (new)
- `packages/editor-agent/src/tools/schemas.ts` (new)
- `packages/editor-agent/src/tools/createCanvasTools.ts` (new)
- `packages/editor-agent/src/context/CanvasContextProvider.ts` (new)
- `packages/editor-agent/src/context/serializeCanvasContext.ts` (new)
- `packages/editor-agent/src/context/selectRelevantCanvas.ts` (conditional new)
- `packages/editor-agent/src/benchmark/hvac-room-v1.ts` (new, populated from P2)
- `packages/editor-agent/src/benchmark/measureContext.ts` (new)
- `packages/editor-agent/src/__tests__/canvas-tools.test.ts` (new)
- `packages/editor-agent/src/__tests__/canvas-context.test.ts` (new)
- `packages/editor-agent/src/__tests__/context-gate.test.ts` (new)
- `packages/editor-agent/src/__tests__/bundle-externalization.test.ts` (new)
- `pnpm-lock.yaml`

**Implementation:**

- Scaffold `@ek-aiot/2d-editor-agent` as an ESM library and externalize LangChain, core, Zod and Node built-ins. Export only framework-neutral contracts.
- Define Zod schemas for create-devices, layout-devices, connect-devices, bind-data, complete-task and report-blocker. Inputs contain semantic references and constraints, never arbitrary commands, JavaScript or final coordinates.
- Implement tools as thin gateway calls. Validate the complete call before opening a domain command and normalize command results into the closed tool-result union.
- Implement deterministic full-context serialization and the token/latency measurement report. Replace prior snapshots in prompt assembly rather than accumulating them.
- Check in the anonymized versioned benchmark contract from P2. Run the context gate with the selected model limits from P3; add the selective provider only if the documented gate fails, and record the decision in the benchmark fixture metadata.

**Tests:**

- Invalid IDs, quantities, unsupported coordinate fields and multiple-operation payloads are rejected before gateway invocation.
- Every gateway status maps to the expected tool status and carries affected IDs/reason codes.
- Context serialization is stable, includes document/material ports/budgets and does not retain stale full snapshots across rounds.
- The full-context gate produces a reproducible pass/fail report; if selective mode is active, topology closure never omits a connected endpoint or required material.
- The built Agent bundle leaves external dependencies unbundled and contains no Vue, React, Konva or provider client.

**Dependencies:** U1, U2 and P2-P3.

**Exit criteria:** Tool and context contracts are independently usable, the P3-validated model has a recorded context decision, and full/selective behavior is not left implicit.

### U4. Implement The LangGraph Task Runtime And Atomic Execution Lifecycle

**Outcome:** Natural-language requests flow through clarification, bounded tool execution, context refresh, task commit or complete rollback with observable status and cancellation.

**Traces to:** R1-R11, R17-R21, F1-F3, AE1-AE5, AE8, KTD6-KTD7-KTD11.

**Files:**

- `packages/editor-agent/src/runtime/state.ts` (new)
- `packages/editor-agent/src/runtime/createCanvasAgentRuntime.ts` (new)
- `packages/editor-agent/src/runtime/createCanvasAgentGraph.ts` (new)
- `packages/editor-agent/src/runtime/limits.ts` (new)
- `packages/editor-agent/src/runtime/runMetrics.ts` (new)
- `packages/editor-agent/src/prompts/requirements.ts` (new)
- `packages/editor-agent/src/prompts/execution.ts` (new)
- `packages/editor-agent/src/__tests__/requirements-clarification.test.ts` (new)
- `packages/editor-agent/src/__tests__/tool-loop.test.ts` (new)
- `packages/editor-agent/src/__tests__/transaction-lifecycle.test.ts` (new)
- `packages/editor-agent/src/__tests__/cancellation.test.ts` (new)
- `packages/editor-agent/src/__tests__/run-limits.test.ts` (new)

**Implementation:**

- Define a serializable StateGraph state containing conversation input, normalized intent, pending question, current context, latest tool result, counters, deadline, transaction status, outcome and metrics. Keep model/gateway instances in runtime dependencies, not checkpoint state.
- Use structured requirement analysis and a single interrupt per clarification node. Resume with the same task ID/checkpoint and re-read the current canvas before deciding readiness.
- Begin the gateway transaction only on the ready branch. Bind the model to the validated tool set and reject zero/multiple/unknown tool calls before any execution.
- Refresh context after every successful, no-change or retryable command. Fingerprint normalized tool calls to detect repeated no-ops and count all rounds/failures against the configured limits.
- Centralize terminal handling so commit occurs once only after `complete_task`, while cancellation, timeout, terminal tool failure, reported blocker, model error and exhausted budgets all converge on idempotent rollback.
- Keep LangGraph interrupt control flow outside generic error-to-rollback handling. An interrupt is a paused task, not a failed transaction, and resuming its node must not duplicate model calls or editor side effects.
- Publish runtime snapshots before/after nodes so both frameworks can show analyzing, awaiting input, executing, cancel pending and terminal summaries without inspecting LangGraph internals.

**Tests:**

- An ambiguous request interrupts before `beginTask`; resuming incorporates the answer and begins exactly one transaction.
- Resuming a clarification restarts the interrupting node without duplicating pre-interrupt work; the interrupt signal is never converted into a failure result.
- A scripted create-layout-connect-complete trajectory commits once and yields one task-level undo/redo entry.
- Multiple tool calls, malformed arguments, repeated no-op calls, model rejection, timeout and limit exhaustion execute no unvalidated calls and roll back once.
- Cancellation before a model call, during a model call and during an indivisible command prevents later calls and restores the starting document.
- Retryable results can recover within budget; terminal results cannot be retried by the model.
- Context refresh exposes newly created IDs and updated topology to the next scripted model round.

**Dependencies:** U3 and P1.

**Exit criteria:** All Product Contract terminal paths have deterministic tests, and the runtime can complete the HVAC scripted trajectory without a framework or real provider.

### U5. Integrate The Shared Agent Runtime Into The Vue Editor

**Outcome:** Vue editor consumers can opt into a complete Agent panel that asks for clarification, shows execution state, cancels tasks and presents results while using the existing editor state/CommandManager.

**Traces to:** R1-R5, R17-R25, AE2-AE3, AE6-AE8, KTD10.

**Files:**

- `packages/editor/package.json`
- `packages/editor/vite.config.ts`
- `packages/editor/src/app/EditorShell.vue`
- `packages/editor/src/app/components/agent/AgentPanel.vue` (new)
- `packages/editor/src/app/composables/useCanvasAgent.ts` (new)
- `packages/editor/src/stores/editor.store.ts`
- `packages/editor/src/i18n/messages.ts`
- `packages/editor/src/types/ui.ts`
- `packages/editor/src/app/components/panels/node/DataBindingCard.vue`
- `packages/editor/src/index.ts`
- `packages/editor/src/__tests__/agent-panel.test.ts` (new)
- `packages/editor/src/__tests__/agent-shell-integration.test.ts` (new)
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`

**Implementation:**

- Add an optional `agent` configuration prop containing the injected model and optional runtime limits/context policy. When absent, render and bundle behavior remain compatible with current consumers.
- Adapt the Vue editor's assumed CommandManager/store to `EditorCanvasGateway`; do not duplicate transaction or mutation logic in the composable.
- Add a compact docked panel in full edit layout with transcript/input, pending question, progress state, cancellation control and final summary. Hide it in display/canvas-only layouts and disable mutation controls during an active task.
- Route user follow-up through `resume` only when awaiting input. Route new requests through `submit`; prevent concurrent tasks in one editor instance.
- Add localized strings and explicit placeholder-binding presentation, including a final unresolved-binding count.

**Tests:**

- Without Agent configuration the shell renders exactly the existing layout and exposes no active runtime.
- Ambiguous input shows the scripted clarification and leaves the document unchanged; answering resumes the same task.
- Executing state disables document mutations, exposes cancel, still permits non-document navigation and restores controls on every terminal status.
- Success summary lists affected devices/pipes and placeholders; failure/cancel summaries reflect rollback.
- The Vue bundle externalizes `@ek-aiot/2d-editor-agent` and public types remain importable.

**Dependencies:** U4.

**Exit criteria:** The Vue playground host can drive the full scripted flow through UI controls with behavior equivalent to the framework-neutral runtime tests.

### U6. Integrate The Shared Agent Runtime Into The React Editor

**Outcome:** React editor consumers receive the same opt-in Agent behavior and visual states through the existing controller architecture.

**Traces to:** R1-R5, R17-R25, AE2-AE3, AE6-AE8, KTD10.

**Files:**

- `packages/editor-react/package.json`
- `packages/editor-react/vite.config.ts`
- `packages/editor-react/src/ReactEditorShell.tsx`
- `packages/editor-react/src/components/agent/AgentPanel.tsx` (new)
- `packages/editor-react/src/hooks/useCanvasAgent.ts` (new)
- `packages/editor-react/src/controller/editorController.ts`
- `packages/editor-react/src/i18n/messages.ts`
- `packages/editor-react/src/components/panels/node/DataBindingCard.tsx`
- `packages/editor-react/src/index.ts`
- `packages/editor-react/src/__tests__/agent-panel.test.tsx` (new)
- `packages/editor-react/src/__tests__/agent-shell-integration.test.tsx` (new)
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`

**Implementation:**

- Add the same structural Agent configuration and runtime snapshot behavior as Vue, adapting `EditorController`/CommandManager through `EditorCanvasGateway`.
- Render a React Agent panel with the same state, input, cancellation and summary semantics; do not share framework component code or introduce a second graph.
- Preserve the existing `children` side slot and layout behavior. Agent UI is present only for configured full edit layouts.
- Apply the same mutation lock and placeholder-binding presentation rules as U5.

**Tests:**

- Repeat the Vue clarification, success, failure, cancellation, concurrent-submit and layout-visibility cases using the same scripted runtime fixtures.
- Verify equivalent command sequence and exported document for Vue and React adapter fixtures.
- Verify the existing side slot remains usable and the Agent panel does not appear in display/canvas-only modes.
- Verify package public API and bundle externalization include the Agent boundary without bundling LangGraph/provider code.

**Dependencies:** U4.

**Exit criteria:** React produces the same scripted document, transaction outcomes and user-visible task states as Vue.

### U7. Wire Browser Models, Run Both Playgrounds And Prove The HVAC Benchmark

**Outcome:** Both playgrounds run the live browser Agent, and the versioned real HVAC scenario demonstrates functional parity, context viability, atomic history and the 10-minute target.

**Traces to:** SC1-SC7, AE1-AE8, D4-D5, KTD3-KTD9-KTD11-KTD12.

**Files:**

- `apps/playground/package.json`
- `apps/playground/src/App.vue`
- `apps/playground/src/agent/createBrowserModel.ts` (new)
- `apps/playground/src/__tests__/agent-host-wiring.test.ts` (new)
- `apps/react-playground/package.json`
- `apps/react-playground/src/App.tsx`
- `apps/react-playground/src/agent/createBrowserModel.ts` (new)
- `apps/react-playground/src/__tests__/agent-host-wiring.test.tsx` (new)
- `packages/editor-agent/src/benchmark/hvac-room-v1.ts`
- `packages/editor-agent/src/__tests__/hvac-benchmark.test.ts` (new)
- `docs/benchmarks/canvas-ai-agent/hvac-room-v1.md` (new)
- `pnpm-lock.yaml`

**Implementation:**

- Build a small provider adapter in each playground using `ChatOpenAI` and pass through the official OpenAI client browser option via `configuration`. Accept API key, base URL and model at runtime; keep them in component memory only.
- Repeat the P3 no-op structured-tool spike in each integrated playground before allowing a live task to open a CommandManager transaction.
- Support a scripted model fixture for deterministic local/CI flows and a live provider mode for browser validation. Published packages remain unaware of provider credentials.
- Run the same versioned benchmark intent and initial document through both frameworks. Record context mode, model identifier, prompt revision, run metrics, final document assertions and allowed human corrections.
- Keep automated benchmark assertions semantic: required device counts/types, non-overlap, expected endpoint graph, route validity, placeholder visibility, one-step undo/redo and rollback cases. Do not assert model wording or exact nonessential pixel coordinates.
- Perform at least three live runs per framework. Each successful run must stay within model/context limits; the final acceptance run must meet SC1's total user-workflow time and the fixture's correction allowance.

**Tests:**

- Playground host tests prove configuration reaches the shared runtime without real network calls and no key is embedded in built output.
- The scripted benchmark completes create-layout-connect, satisfies semantic/geometry invariants and produces equivalent Vue/React documents after normalization.
- Missing port, cancellation and model-budget benchmark variants restore the initial document.
- Live browser smoke proves CORS, structured tool calling, status updates, clarification resume, cancellation and task-level undo/redo in both playgrounds.

**Dependencies:** U5, U6 and P2-P3.

**Exit criteria:** The benchmark evidence document records a passing context decision and both framework runs; all success criteria have automated or recorded manual evidence.

### Unit Dependency Graph

```mermaid
flowchart LR
    U1["U1 Domain model"] --> U2["U2 Geometry and commands"]
    U1 --> U3["U3 Agent package and context"]
    U2 --> U3
    U3 --> U4["U4 LangGraph runtime"]
    U4 --> U5["U5 Vue integration"]
    U4 --> U6["U6 React integration"]
    U5 --> U7["U7 Playgrounds and benchmark"]
    U6 --> U7
```

---

## Verification Contract

### Automated Gates

Run after dependencies are installed and after each affected unit; the final branch must pass the complete set.

| Gate | Command | Required evidence |
| --- | --- | --- |
| Core domain and algorithms | `pnpm -C packages/editor-core test` | Legacy codec compatibility, port/topology validation, layout/routing determinism, rerouting, command/history behavior |
| Agent package | `pnpm -C packages/editor-agent test` | Tool validation, context gate, graph branches, transaction lifecycle, cancellation, scripted HVAC benchmark |
| Vue adapter | `pnpm -C packages/editor test` | Shell opt-in behavior, Agent panel states, placeholder UI, public API and externalization |
| React adapter | `pnpm -C packages/editor-react test` | Equivalent adapter/panel behavior, public API and externalization |
| Vue host | `pnpm -C apps/playground test` | Provider/scripted runtime wiring without real network access |
| React host | `pnpm -C apps/react-playground test` | Provider/scripted runtime wiring without real network access |
| Type safety | `pnpm typecheck` | Strict TypeScript succeeds across all packages/apps with no `any` escape hatch |
| Lint and format | `pnpm lint` and `pnpm format:check` | Repository conventions and generated plan/code formatting pass |
| Distribution build | `pnpm build` | ESM libraries, declarations, styles and both playgrounds build; no provider key embedded |

### Required Scenario Matrix

| Scenario | Expected result |
| --- | --- |
| Complete HVAC request on empty benchmark canvas | Devices, deterministic layout and semantic pipes are created; one transaction commits |
| Missing quantity/layout/topology information | Agent interrupts before mutation and resumes the same task after an answer |
| Existing partial canvas | Context includes existing nodes; tools add/reuse only intended objects and preserve unrelated content |
| Missing material or port | Terminal error identifies the gap and restores the initial document |
| Layout already satisfied | `no_change` advances the graph without a retry loop |
| Missing real data point | Explicit placeholder binding is created and reported without failing core composition |
| User cancellation at each execution phase | No later calls occur; all task changes roll back; UI returns to editable state |
| Invalid/multiple model tool calls | No call executes; bounded retry or rollback follows protocol rules |
| Timeout/model rejection/tool budget exhaustion | Transaction rolls back once and reports a stable terminal reason |
| Success undo/redo | One undo restores the start document and one redo restores the Agent result |
| Vue/React parity | Normalized final documents, command trajectory and terminal status are equivalent |

### Context Gate

- Record selected model context window and reserved output budget.
- Measure serialized document, material catalog, system prompt, tool schemas and conversation separately for every benchmark round.
- Pass full context only when all rounds fit the defined budget and p95 context assembly is below 200 ms.
- If full context fails, enable and test relevant-context closure before proceeding to live benchmark acceptance.
- Preserve the resulting measurements and decision in `docs/benchmarks/canvas-ai-agent/hvac-room-v1.md`.

### Live Browser And Benchmark Gate

- Start `pnpm -C apps/playground dev` and `pnpm -C apps/react-playground dev` on separate available ports.
- In each playground, perform clarification, complete execution, cancellation, missing-port rollback, task-level undo and redo using the selected live model.
- Inspect browser console/network output for CORS errors, unhandled rejections, duplicate tool calls and leaked build-time credentials.
- Run the versioned real benchmark at least three times in each framework and record raw run metrics. SC1 passes only when the acceptance run reaches the fixture's semantic/layout/pipe criteria, including allowed human corrections, within 10 minutes from first input.
- A scripted-model pass is necessary for CI but cannot substitute for the live browser/context/latency evidence.

### Product Traceability Gate

- R1-R4 and AE2/AE8 are covered by clarification, status and cancellation UI/runtime tests.
- R5-R11 and AE7 are covered by package-boundary, context, tool-schema and parity tests.
- R12-R16 and AE1/AE4/AE5 are covered by catalog, layout, route and terminal-constraint tests.
- R17-R21 and F3 are covered by CommandManager transaction, rollback and undo/redo tests.
- R22-R25 and AE3/AE6 are covered by placeholder-binding and non-publish boundary tests.
- SC1-SC7 are recorded in the benchmark evidence document with links to automated tests or live observations.

---

## Definition of Done

- The complete CommandManager precondition is verified and Agent tools use it exclusively; no parallel mutation/history path exists.
- `@ek-aiot/2d-editor-agent` is published as a framework-neutral ESM package using a custom LangGraph `StateGraph`, LangChain model/tool abstractions and validated Zod schemas.
- Legacy schema-v1 documents remain readable, while Agent-connectable materials expose stable ports and semantic pipes persist stable endpoint references independently of geometry.
- Deterministic layout and routing pass non-overlap, port anchoring, obstacle avoidance, rerouting and terminal-failure tests for the versioned HVAC benchmark.
- Ambiguous requests cannot mutate the canvas before clarification; successful requests commit as one history operation; every failed, timed-out, exhausted or cancelled request restores the start document.
- Vue and React expose equivalent opt-in Agent panels, execution/cancel states, placeholder summaries and post-task editability through the same runtime contract.
- Full versus selective context is decided by recorded token/latency evidence, not assumption, and every model round refreshes the current context without accumulating stale canvas copies.
- Both playgrounds complete live browser tool calls with the selected model and pass clarification, cancellation, rollback, undo and redo smoke checks.
- The anonymized real HVAC benchmark is versioned, reproducible and records a successful end-to-end result within 10 minutes under its stated correction allowance.
- All commands in Automated Gates pass, the working tree contains no generated secrets, and `docs/benchmarks/canvas-ai-agent/hvac-room-v1.md` maps SC1-SC7 to evidence.
