# Canvas AI Agent 架构设计

> 状态：拟实施架构基线  
> 面向读者：首次参与本功能开发的前端、编辑器内核和 AI 应用开发人员  
> 最后更新：2026-07-16  
> 关联实施计划：[`docs/plans/2026-07-16-002-feat-canvas-ai-agent-plan.md`](./plans/2026-07-16-002-feat-canvas-ai-agent-plan.md)  
> 物料端点专题：[`物料端点与语义管道拓扑设计`](./material-ports-and-semantic-pipe-topology.md)  
> CommandManager 背景：[`research/202607161113Research.md`](../research/202607161113Research.md)

## 1. 文档定位

本文描述如何从零为现有 Konva.js 2D 组态编辑器建设一个浏览器端 AI Agent。它回答以下问题：

- Agent 在整个编辑器中处于哪一层；
- LLM 可以决定什么，不能决定什么；
- 自然语言如何转为可验证、可撤销的画布操作；
- Vue 3 和 React 如何共用同一套 Agent 行为；
- CommandManager、LangGraph、LangChain、Zod、Konva 分别负责什么；
- 设备、端口、管道拓扑、管道几何和数据绑定如何建模；
- 澄清、执行、取消、超时、失败和回滚如何形成完整状态机；
- 从空目录开始时应按什么顺序实现、测试和验收。

本文是架构设计，不是最终 API 声明。示例 TypeScript 用于表达契约，最终字段名应以实现时安装的依赖类型和仓库代码为准。若本文与实施计划的产品范围冲突，以实施计划中的 Product Contract 为准；若实现细节冲突，应先更新架构决策再修改代码。

## 2. 一句话方案

让 LLM 负责理解运营人员的意图和选择下一项高层操作，让确定性的编辑器命令负责设备创建、精确布局、管道路由和数据写入；所有写操作必须通过 CommandManager，并由 LangGraph 将一次自然语言任务编排成“先澄清、后执行、成功整体提交、失败整体回滚”的有界状态机。

## 3. 目标、边界与成功标准

### 3.1 核心目标

运营人员输入类似以下需求：

> 创建一个中央空调机房：2 台主机、3 台冷冻水泵、2 台冷却水泵、2 台冷却塔；主机放中间，水泵放下方，冷却塔放上方；按冷冻水和冷却水回路连接。

系统应当：

1. 结合当前画布和物料目录判断信息是否足够；
2. 信息不足时先提问，提问期间不修改画布；
3. 信息充分后创建设备；
4. 使用确定性算法完成布局；
5. 基于稳定设备端口建立语义连接并生成正交管线路径；
6. 将一次 Agent 任务作为一个历史操作提交；
7. 中途失败、取消、超时或越界时恢复任务开始前的画布；
8. 任务完成后仍允许运营人员手动调整和发布。

### 3.2 MVP 范围

包含：

- 自然语言输入和多轮澄清；
- 设备创建、自动布局、语义管道连接；
- 可选的数据绑定和明确的“待绑定”占位项；
- 浏览器端 LangGraph 状态机；
- Vue 3 与 React 的等价接入；
- 任务状态、取消、成功摘要和失败说明；
- 一次任务级 undo/redo 和整单回滚；
- 版本化中央空调机房基准。

不包含：

- 自动发布；
- 后端 Agent 服务、任务队列、跨设备恢复；
- 鉴权、权限、密钥治理和生产安全方案；
- 让模型执行任意 JavaScript 或直接控制 Konva；
- 从图片、CAD 或非结构化资料自动还原完整组态；
- 通用 CAD 级最优管道路由；
- 自动发现所有真实数据点并保证全部绑定完成。

### 3.3 成功标准

- 版本化真实中央空调机房场景从首次输入到达到可交付前检查状态不超过 10 分钟；
- 设备创建、布局和管道连接不需要运营人员逐个拖拽、逐条绘制；
- 关键歧义没有澄清前，画布零变更；
- 任何非成功终态不留下任务产生的部分结果；
- 成功任务一次 undo 全部撤销，一次 redo 全部恢复；
- Vue 和 React 对相同输入产生等价文档和事务结果；
- 数据点缺失不阻塞核心组态，且所有占位绑定可识别。

## 4. 术语表

| 术语                | 本文含义                                                              |
| ------------------- | --------------------------------------------------------------------- |
| `EditorDocument`    | 编辑器可导入、导出、存历史的 JSON 文档，是持久化事实来源              |
| 运行态              | selection、当前工具、Konva 实例、模型实例、API Key 等不进入文档的数据 |
| 物料 `MaterialItem` | 可创建某类设备的目录定义，包含稳定类型、默认视觉和可选端口元数据      |
| 节点 `NodeInstance` | 画布上的设备、图形、文本或管道实例，拥有稳定 `id`                     |
| 端口 `Port`         | 设备上的机器可读连接点，具有稳定 ID、方向、介质、角色和锚点           |
| 语义拓扑            | “哪个设备的哪个端口连接到哪个设备的哪个端口”的业务关系                |
| 管道几何            | Konva 实际渲染的折线点集合，可根据语义拓扑重新计算                    |
| Command             | 一项经过验证的编辑器领域操作，例如“创建设备”或“连接端口”              |
| CommandManager      | 命令注册、串行执行、事务、历史、undo/redo 和失败恢复的唯一写入口      |
| Canvas Tool         | 暴露给模型的少量强类型高层工具，内部调用 CommandManager               |
| Agent Runtime       | 框架无关的任务生命周期 API 和状态快照                                 |
| `StateGraph`        | LangGraph 中由状态、节点和边构成的工作流图                            |
| Checkpoint          | LangGraph 对任务状态的保存点，用于澄清暂停和恢复，不等同于编辑器历史  |
| Task Transaction    | 一次自然语言任务占有的 CommandManager 事务                            |
| Full Context        | 每轮模型调用都包含当前完整画布文档和物料摘要                          |
| Relevant Context    | 完整上下文超限后，按目标对象和拓扑闭包生成的确定性相关快照            |

## 5. 当前系统基线

现有仓库是 pnpm monorepo，Node.js 要求 `>=22`：

```text
apps/
├─ playground/             Vue 演示和联调应用
└─ react-playground/       React 演示和联调应用

packages/
├─ editor-core/            框架无关类型、headless actions、Konva stage/runtime
├─ editor/                 Vue 3 + Pinia 壳层
└─ editor-react/           React controller + React 壳层
```

当前关键事实：

- `editor-core` 是 Vue/React 共用的能力源；
- `EditorDocument` 和 headless state 只保存可序列化 JSON；
- Konva 实例只存在于 canvas 层，不能进入 store 或 Agent checkpoint；
- Vue 的 Pinia store 和 React 的 controller 最终都调用 core 的 headless actions；
- 管道目前主要保存 `PipeGeometryData.points`，还没有稳定的设备端口拓扑；
- 已有 snapshot history、undo/redo 和局部 merge，但现状调研确认还没有统一 CommandManager；
- 本架构以“完整 CommandManager 已先行实现并通过契约测试”为硬前置条件；
- Vue 已包含主机、水泵、冷却塔物料，React 目录不完全等价，需要收敛到 core；
- `schemaVersion` 当前为 `1`，codec 对已知结构做严格运行时校验。

## 6. 架构原则与不可破坏约束

### 6.1 单一事实来源

- `EditorDocument` 是持久化画布事实来源；
- Konva 是投影和交互引擎，不是业务状态来源；
- LangGraph state 保存 Agent 任务状态，不保存可替代编辑器文档的第二份可写状态；
- Canvas Tools 不维护独立历史；
- Vue 和 React 不各自实现一套 Agent 状态机。

### 6.2 模型只做语义决策

模型可以决定：

- 设备类型和数量；
- 设备语义分组；
- 分组之间的相对位置；
- 需要建立的端口连接；
- 是否需要澄清或报告无法完成。

模型不可以决定：

- 最终像素坐标；
- 折线拐点；
- A\* 搜索参数；
- 节点或管道的任意 JSON patch；
- JavaScript 代码；
- Konva 节点操作；
- 绕过 CommandManager 的状态修改。

### 6.3 所有画布写入必须命令化

调用链固定为：

```text
LLM tool call
  -> Zod 参数校验
  -> Canvas Tool
  -> EditorCanvasGateway
  -> CommandManager.execute(...)
  -> editor-core 领域命令
  -> EditorDocument 更新
  -> Vue/React 订阅更新
  -> Konva 重绘
```

任何层都不能为了方便直接执行 `state.nodes.push(...)`、`applyDocument(...)` 或操作 Konva 实例。

### 6.4 几何必须可重现

相同文档、相同命令参数和相同算法配置必须产生相同布局和管线路径。禁止把随机数、当前时间、对象遍历偶然顺序或模型生成坐标作为几何结果来源。

### 6.5 失败默认原子化

一项 command 内部不得留下半成品；一次 Agent 任务的所有 command 共同构成一个事务。只允许两种最终画布：

- 完整成功后的画布；
- 任务开始前的画布。

### 6.6 框架适配层只做适配

Vue composable 和 React hook 可以管理组件订阅与生命周期，但不能包含提示词、图分支、重试规则、工具协议或事务判断。

## 7. 总体架构

### 7.1 系统上下文

```mermaid
flowchart LR
    Operator["运营人员"] --> Shell["Vue / React 编辑器壳层"]
    Shell --> Panel["Agent 面板"]
    Panel --> Runtime["@ek-aiot/2d-editor-agent"]
    Runtime --> Graph["LangGraph StateGraph"]
    Graph --> Model["注入的 LangChain ChatModel"]
    Graph --> Tools["强类型 Canvas Tools"]
    Tools --> Gateway["EditorCanvasGateway"]
    Gateway --> Commands["CommandManager"]
    Commands --> Core["editor-core 领域命令"]
    Core --> Document["EditorDocument"]
    Document --> Stage["Konva Stage 投影"]
    Document --> Context["CanvasContextProvider"]
    Context --> Graph
```

### 7.2 容器职责

| 容器            | 负责                                                          | 不负责                                    |
| --------------- | ------------------------------------------------------------- | ----------------------------------------- |
| `editor-core`   | Schema、物料端口、语义管道、布局、路由、领域 command          | 模型、提示词、LangGraph、聊天 UI          |
| `editor-agent`  | 状态图、上下文、工具协议、任务预算、取消、指标                | Konva、Pinia、React state、供应商密钥界面 |
| `editor`        | Vue Agent 面板、Pinia/CommandManager gateway、状态展示        | 独立 Agent 算法                           |
| `editor-react`  | React Agent 面板、controller/CommandManager gateway、状态展示 | 独立 Agent 算法                           |
| 两个 playground | 模型创建、开发态凭据输入、真实浏览器验证                      | 发布包中的核心编排                        |
| 模型服务        | 语言理解、结构化输出、工具选择                                | 直接写编辑器、保存文档、计算精确几何      |

### 7.3 包依赖方向

```mermaid
flowchart BT
    Core["@ek-aiot/2d-editor-core"]
    Agent["@ek-aiot/2d-editor-agent"] --> Core
    Vue["@ek-aiot/2d-editor"] --> Agent
    Vue --> Core
    React["@ek-aiot/2d-editor-react"] --> Agent
    React --> Core
    VuePlay["Vue playground"] --> Vue
    VuePlay --> Provider["@langchain/openai"]
    ReactPlay["React playground"] --> React
    ReactPlay --> Provider
```

禁止依赖：

- `editor-core -> editor-agent`；
- `editor-agent -> editor` 或 `editor-react`；
- `editor-agent -> @langchain/openai`；
- Vue 壳层和 React 壳层相互依赖；
- core 领域命令依赖 Konva 实例。

## 8. 推荐目录结构

```text
packages/editor-core/src/
├─ agent/
│  ├─ commandIds.ts
│  ├─ commandPayloads.ts
│  ├─ commandResults.ts
│  └─ registerAgentCommands.ts
├─ headless/
│  ├─ agentLayout.ts
│  ├─ pipeConnections.ts
│  ├─ pipeRouting.ts
│  └─ ...existing files
├─ materials/
│  ├─ hvac.ts
│  └─ assets/hvac/*
└─ types/schema.ts

packages/editor-agent/
├─ package.json
├─ src/
│  ├─ context/
│  │  ├─ types.ts
│  │  ├─ fullCanvasContextProvider.ts
│  │  ├─ relevantCanvasContextProvider.ts
│  │  ├─ serializeCanvasContext.ts
│  │  └─ measureContext.ts
│  ├─ gateway/
│  │  └─ EditorCanvasGateway.ts
│  ├─ prompts/
│  │  ├─ requirements.ts
│  │  └─ execution.ts
│  ├─ runtime/
│  │  ├─ createCanvasAgentGraph.ts
│  │  ├─ createCanvasAgentRuntime.ts
│  │  ├─ limits.ts
│  │  ├─ runMetrics.ts
│  │  ├─ state.ts
│  │  └─ terminal.ts
│  ├─ tools/
│  │  ├─ createDevices.ts
│  │  ├─ layoutDevices.ts
│  │  ├─ connectDevices.ts
│  │  ├─ bindData.ts
│  │  ├─ completeTask.ts
│  │  ├─ reportBlocker.ts
│  │  ├─ result.ts
│  │  └─ schemas.ts
│  └─ index.ts
└─ vite.config.ts

packages/editor/src/app/
├─ components/agent/AgentPanel.vue
└─ composables/useCanvasAgent.ts

packages/editor-react/src/
├─ components/agent/AgentPanel.tsx
└─ hooks/useCanvasAgent.ts
```

文件边界比具体文件名更重要：领域规则进入 core，Agent 编排进入 agent 包，框架生命周期与视图留在各自壳层。

## 9. 持久化领域模型

### 9.1 为什么必须增加端口模型

仅有折线点无法回答“这根管道连接了哪两个设备”。设备移动后，几何点会过期；模型也无法可靠地从折线猜测端点。因此必须把以下两类信息分开：

- 业务事实：设备 A 的 `outlet` 端口连接设备 B 的 `inlet` 端口；
- 渲染结果：当前这条连接被画成哪些折线点。

### 9.2 物料端口

推荐类型：

```ts
export type MaterialPortDirection = "input" | "output" | "bidirectional";

export interface MaterialPortDefinition {
  id: string;
  role: string;
  medium: string;
  direction: MaterialPortDirection;
  anchor: {
    x: number; // 0..1，相对物料宽度
    y: number; // 0..1，相对物料高度
  };
}

export interface MaterialItem {
  type: string;
  name: string;
  category: MaterialCategory;
  thumbnail: string;
  defaultVisual: MaterialDefaultVisual;
  ports?: MaterialPortDefinition[];
}
```

校验规则：

- `id`、`role`、`medium` 去除首尾空白后必须非空；
- 同一物料内端口 ID 唯一；
- `anchor.x`、`anchor.y` 必须是 `[0, 1]` 内有限数；
- `direction` 只允许封闭枚举；
- 没有 `ports` 的旧物料仍可手动使用，但不能被 Agent 用于语义连线；
- clone、merge、runtime material override 必须深拷贝 `ports` 和 `anchor`。

MVP 建议将介质和回路分开：端口 `medium` 使用物理介质，例如 `water`；管道连接可额外使用 `circuit` 表示 `chilled_water` 或 `cooling_water`。这样同一种水泵可以参与不同回路，而不用复制物料类型。

### 9.3 语义管道连接

```ts
export interface NodePortReference {
  nodeId: string;
  portId: string;
}

export interface PipeConnectionData {
  source: NodePortReference;
  target: NodePortReference;
  medium: string;
  circuit?: string;
}

export interface NodeInstance {
  // existing fields...
  geometryData?: PipeGeometryData;
  connectionData?: PipeConnectionData;
}
```

约束：

- `connectionData` 只允许出现在 `type === "pipe_path"` 的节点上；
- source/target 节点必须存在且不能是管道；
- source/target 端口必须存在于对应节点类型的物料中；
- 端口介质必须兼容；
- 默认要求 source 为 `output|bidirectional`，target 为 `input|bidirectional`；
- source 和 target 不能引用完全相同的节点端口；
- `geometryData.points` 仍是 Konva 渲染输入，但不再是语义事实来源；
- 几何管道可以没有 `connectionData`，用于兼容现有手绘管道；
- 有 `connectionData` 的语义管道必须同时具有合法 `PipeGeometryData`。

### 9.4 端口世界坐标

端口锚点存储为归一化局部坐标。解析世界坐标时必须复用与渲染一致的变换语义：

1. `localX = anchor.x * visual.width`；
2. `localY = anchor.y * visual.height`；
3. 应用 `scaleX/scaleY`；
4. 围绕实际节点变换原点应用 rotation；
5. 平移 `visual.x/visual.y` 得到世界坐标。

该计算必须是 core 中的纯函数，并由渲染一致性测试验证。不能在 Agent 包或两个框架适配层各写一份。

### 9.5 数据绑定解析状态

```ts
export type DataBindingResolution = "resolved" | "placeholder";

export interface DataBindingItem {
  // existing fields...
  resolution?: DataBindingResolution;
}
```

规则：

- 旧文档没有 `resolution` 时保留旧行为；
- Agent 创建的真实绑定必须显式写入 `resolved`；
- Agent 找不到唯一数据点时必须显式写入 `placeholder`；
- 不能只通过空 `propertyId` 推断占位状态；
- 成功摘要必须列出所有新建占位项。

### 9.6 Schema 兼容策略

MVP 保持 `schemaVersion = 1`，新增字段全部可选。兼容矩阵：

| 输入                           | 新版本读取                | 旧版本读取/再导出              |
| ------------------------------ | ------------------------- | ------------------------------ |
| 旧 v1 文档                     | 必须成功，语义不变        | 原有行为                       |
| 含 ports 的 runtime materials  | 必须深拷贝并校验          | 旧版本可能忽略 ports           |
| 含 connectionData 的新 v1 文档 | 必须校验并无损 round-trip | 未经验证的旧版本可能丢失新字段 |
| 含 resolution 的新 v1 文档     | 必须保留                  | 旧版本可能退化为旧绑定语义     |

因此发布时需要一个明确限制：未经兼容测试，不允许用户用旧编辑器打开并重新保存含语义管道的新文档。保持版本 1 是 MVP 的迁移成本取舍，不代表天然获得向前兼容。

### 9.7 拓扑完整性规则

这些规则必须由 core command 保证，而不是交给 UI 猜测：

| 操作                           | 推荐 MVP 行为                                                        |
| ------------------------------ | -------------------------------------------------------------------- |
| 删除设备节点                   | 同一 command 内级联删除所有引用该节点的语义管道                      |
| 删除语义管道                   | 只删除管道，不删除端点设备                                           |
| 移动/缩放/旋转设备             | 同一 command 内重算其关联语义管道                                    |
| 复制完整闭合子图               | 复制节点和内部语义管道，重映射所有 nodeId/pipeId                     |
| 只复制设备、不含其连接另一端   | 复制为新的独立设备，不复制不完整的语义管道                           |
| 只选中语义管道或连接端点不完整 | 不复制该语义管道，并返回结构化 warning；不能制造悬空引用             |
| 粘贴闭合子图                   | 先分配全部新 ID，再一次性重写端点引用和验证拓扑                      |
| 复制几何管道                   | 按现有行为复制，因为它没有设备引用                                   |
| 手动移动导致重路由失败         | 保留旧几何并返回可见诊断；Agent 事务中同类失败视为终止错误并整单回滚 |
| 删除未知/已不存在对象          | `no_change`，不污染历史                                              |

完整性不变量：任意 command 成功返回后，文档中不能存在引用不存在节点或端口的 `connectionData`。

## 10. CommandManager 契约

### 10.1 Command 在本架构中的含义

Command 不是简单的函数名称，也不是 UI 按钮事件。它是一项具有稳定 ID、强类型参数、明确结果和统一执行语义的编辑器领域操作。

一个完整 command 至少包含：

```ts
export interface CommandDefinition<TPayload, TResult> {
  id: string;
  validate(payload: unknown): TPayload;
  execute(context: CommandContext, payload: TPayload): Promise<TResult>;
}
```

它需要满足：

- 参数在 mutation 前完成校验；
- 相同业务操作从 Vue、React、快捷键或 Agent 进入时使用同一 command；
- 成功、无变化和失败可区分；
- 异常不能留下部分文档或错误 history；
- 命令按队列串行执行；
- manager 统一拥有历史语义，handler 不自行调用旧的 `captureHistoryCheckpoint`；
- 命令 ID 稳定，可用于指标、日志和测试，但 MVP 不要求把命令本身持久化到文档。

### 10.2 Agent 所需的最小接口

本文假设先完成如下等价能力，具体方法名可不同：

```ts
export interface CommandManager<TCommandMap> {
  execute<K extends keyof TCommandMap>(
    commandId: K,
    payload: CommandPayload<TCommandMap[K]>,
    options?: CommandExecutionOptions,
  ): Promise<CommandResult<TCommandMap[K]>>;

  beginTask(metadata: TaskMetadata): Promise<TaskHandle>;
  commitTask(handle: TaskHandle): Promise<void>;
  rollbackTask(handle: TaskHandle, reason: RollbackReason): Promise<void>;

  undo(): Promise<void>;
  redo(): Promise<void>;
  getActiveTask(): TaskHandle | null;
}
```

硬性语义：

- `beginTask` 捕获事务前文档和必要 history 元数据；
- 一个任务同一时间最多存在一个活动事务；
- 事务中每个 command 的结果立即进入实时文档，因此用户能看到执行过程；
- 事务中的子命令不各自产生顶层历史项；
- `commitTask` 将整个任务形成一个复合历史项；
- `rollbackTask` 恢复开始前文档，并让 history 与任务开始前一致；
- commit/rollback 必须幂等或显式拒绝重复调用；
- command 正在执行时不能并发 undo/redo；
- 异步 command 完成前不执行下一项 command；
- command 失败时，其自身状态先恢复，再由 Agent 决定是否回滚整单。

### 10.3 推荐的任务事务状态机

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Active: beginTask
    Active --> Active: execute command success/no_change
    Active --> Failed: command throws or invariant fails
    Active --> Committed: commitTask
    Active --> RolledBack: rollbackTask
    Failed --> RolledBack: rollbackTask
    Committed --> [*]
    RolledBack --> [*]
```

Agent 不应该依赖 CommandManager 的内部快照实现，但 manager 必须保证以上可观察语义。对于当前基于 `EditorDocument` 快照的历史系统，MVP 可以在任务开始保存 `beforeDocument`，提交时形成 `before/after` 复合历史项，回滚时应用 `beforeDocument` 且不新增历史项。

### 10.4 Agent Gateway

`editor-agent` 不直接依赖 Vue store 或 React controller，而依赖窄接口：

```ts
export interface EditorCanvasGateway<TCommands extends AgentCommandMap = AgentCommandMap> {
  readDocument(): EditorDocument;
  readMaterials(): readonly MaterialItem[];
  readSelection(): readonly string[];

  beginTask(metadata: AgentTaskMetadata): Promise<AgentTaskHandle>;
  executeCommand<K extends keyof TCommands>(
    task: AgentTaskHandle,
    commandId: K,
    payload: CommandPayload<TCommands[K]>,
  ): Promise<CommandResult<TCommands[K]>>;
  commitTask(task: AgentTaskHandle): Promise<void>;
  rollbackTask(task: AgentTaskHandle, reason: AgentRollbackReason): Promise<void>;
}
```

Gateway 适配规则：

- Vue gateway 只把 Pinia 当前实例的 CommandManager 接到该接口；
- React gateway 只把当前 EditorController 的 CommandManager 接到该接口；
- gateway 不复制领域校验、布局、路由或 history 逻辑；
- `readDocument()` 返回 clone 或不可变快照，模型上下文不能修改 live state；
- gateway 层可以把框架错误映射为稳定错误码，但不能吞掉失败；
- Agent 的 mutation lock 由壳层根据 runtime snapshot 开关，不能只依赖 UI 按钮禁用来保证事务安全。

`AgentCommandMap` 在 core 中集中关联稳定 command ID、payload 和 result。调用方不能通过方法泛型自行“声明”一个并不存在的结果类型。

## 11. Core 领域命令

### 11.1 命令集合

MVP 建议只公开四个写命令给 Agent：

| Command ID              | 作用                               | 典型输出              |
| ----------------------- | ---------------------------------- | --------------------- |
| `agent.create_devices`  | 批量按稳定 material type 创建设备  | 新 node IDs、实际数量 |
| `agent.layout_devices`  | 按语义分组和相对布局进行确定性排布 | 移动 IDs、未变化 IDs  |
| `agent.connect_devices` | 校验端口并创建语义管道和几何       | pipe IDs、端点引用    |
| `agent.bind_data`       | 创建 resolved 或 placeholder 绑定  | binding IDs、占位项   |

`complete_task` 和 `report_blocker` 是 Agent 协议终止工具，不是编辑器 command，不修改文档。

### 11.2 统一结果

core command 和 Canvas Tool 均使用封闭结果联合类型：

```ts
export type OperationStatus = "success" | "no_change" | "retryable_error" | "terminal_error";

export type OperationResult<T = unknown> =
  | {
      status: "success" | "no_change";
      operation: string;
      affectedIds: string[];
      data: T;
      warnings: OperationWarning[];
    }
  | {
      status: "retryable_error" | "terminal_error";
      operation: string;
      affectedIds: string[];
      reasonCode: string;
      detail: string;
      warnings: OperationWarning[];
    };
```

状态含义：

- `success`：完成了实际文档变更；
- `no_change`：请求合法，但目标已经满足；它是正常结果，不应无限重试；
- `retryable_error`：画布没有部分变更，模型可以在剩余预算内修正一次请求；
- `terminal_error`：当前任务不能安全继续，必须回滚。

稳定错误码示例：

| 错误码                          | 分类               | 含义                           |
| ------------------------------- | ------------------ | ------------------------------ |
| `MATERIAL_NOT_FOUND`            | terminal           | 物料目录缺少稳定 type          |
| `MATERIAL_PORTS_MISSING`        | terminal           | 目标物料不可语义连线           |
| `NODE_NOT_FOUND`                | retryable/terminal | 取决于是否可能由刷新上下文修正 |
| `PORT_NOT_FOUND`                | terminal           | 指定稳定端口不存在             |
| `PORT_DIRECTION_INCOMPATIBLE`   | terminal           | 输入/输出方向不兼容            |
| `PORT_MEDIUM_INCOMPATIBLE`      | terminal           | 介质不兼容                     |
| `LAYOUT_CONSTRAINT_UNSATISFIED` | terminal           | 可用区域无法容纳目标对象       |
| `ROUTE_NOT_FOUND`               | terminal           | 有界搜索未找到合法路线         |
| `ROUTE_BUDGET_EXHAUSTED`        | terminal           | 达到搜索预算，避免阻塞浏览器   |
| `DUPLICATE_OPERATION`           | retryable          | 重复工具调用且没有进展         |
| `TRANSACTION_NOT_ACTIVE`        | terminal           | 生命周期编程错误               |
| `COMMAND_CANCELLED`             | terminal           | 取消信号已生效                 |

用户界面展示 `detail`，程序分支只依赖 `status` 和 `reasonCode`，不能解析自然语言错误文本。

## 12. 确定性设备创建

### 12.1 输入

```ts
interface CreateDevicesPayload {
  items: Array<{
    materialType: string;
    quantity: number;
    groupId: string;
    namePrefix?: string;
  }>;
}
```

输入不包含 `x/y/width/height`。命令流程：

1. 校验 items 非空、数量为合理范围内正整数；
2. 对所有 `materialType` 做一次目录解析；
3. 任一物料缺失时，在 mutation 前返回 terminal error；
4. 按输入顺序和序号生成稳定的本次结果顺序；
5. 使用 CommandManager/ID factory 生成节点 ID；
6. 先创建到确定性暂存区域，随后由布局命令排布；
7. 一次批量 command 成功或整体失败。

节点 ID 必须由编辑器生成并在结果中返回，模型不能自行发明最终 ID。模型在下一轮通过刷新后的上下文看到这些 ID。

## 13. 确定性布局

### 13.1 输入只表达相对意图

```ts
type LayoutRegion = "canvas" | "selection" | "top" | "center" | "bottom" | "left" | "right";
type LayoutDirection = "row" | "column" | "grid";

interface LayoutDevicesPayload {
  groups: Array<{
    id: string;
    nodeIds: string[];
    direction: LayoutDirection;
    order: number;
  }>;
  targetRegion: LayoutRegion;
  groupFlow: "horizontal" | "vertical";
  spacingPreset: "compact" | "normal" | "relaxed";
}
```

模型只说“主机组在中间、水泵组在下方、冷却塔在上方”。算法决定最终位置和间距。工具 schema 必须拒绝 `x`、`y`、`points` 等未知坐标字段。

### 13.2 Layered-grid 算法

推荐 MVP 算法：

1. 根据 target region 计算可用矩形；
2. 将非目标节点的 axis-aligned bounding box 膨胀一个安全间距，作为障碍；
3. 按 group `order`、输入顺序、节点 ID 形成稳定排序；
4. 依据方向和 spacing preset 生成候选格位；
5. 从期望区域中心向外，以固定顺序寻找最近无碰撞位置；
6. 对每个节点计算目标视觉 patch；
7. 全部节点都有合法位置后一次性提交 patch；
8. 与现有位置完全一致则返回 `no_change`；
9. 任一节点找不到位置则不修改文档并返回 `LAYOUT_CONSTRAINT_UNSATISFIED`。

确定性要求：

- 候选格位迭代顺序固定；
- 浮点计算使用统一精度/取整；
- 障碍排序固定；
- 不能依赖 `Set`/对象的非契约遍历顺序；
- 测试不必断言无关的精确像素，但必须断言同输入同输出、不重叠和不越界。

### 13.3 布局后的联动

布局 command 需要收集所有发生视觉变换的设备，并在同一 command 中调用共享 reroute primitive。设备 patch 和关联管道 patch 必须共同成功，避免出现新设备位置配旧管道路径的已提交状态。

## 14. 确定性管道路由

### 14.1 创建连接的步骤

1. 解析 source/target node；
2. 解析 source/target material；
3. 解析稳定 port ID；
4. 校验方向、介质和回路约束；
5. 将归一化端口锚点转换为世界坐标；
6. 计算障碍物边界并膨胀 clearance；
7. 在有界网格上执行四邻域正交 A\*；
8. 对转弯增加 bend penalty；
9. 得到路径后压缩共线点；
10. 转换为现有 `PipeGeometryData` 的局部点；
11. 原子创建 pipe node，同时写入 `connectionData` 和 `geometryData`。

### 14.2 A\* 规则

```text
cost = travelledDistance + bendPenalty + heuristicToTarget
```

- 网格大小从画布 grid 或路由配置读取，不由模型传入；
- 邻居访问顺序固定，例如右、下、左、上；
- heuristic 使用 Manhattan distance；
- 起终端口的短引出段不应穿过所属设备；
- 非管道节点是障碍，管道交叉在 MVP 中不是硬失败；
- 搜索范围限制在画布或起终点包围盒外扩后的 route envelope；
- `maxVisitedCells` 防止大画布阻塞主线程；
- 找不到路径或耗尽预算时不创建管道；
- 最终第一点和最后一点必须精确等于端口世界坐标；
- 最终每一段必须水平或垂直；
- 结果中不能有连续重复点或可合并的共线中间点。

### 14.3 重路由触发器

以下 command 成功时必须检测并重路由受影响的语义管道：

- move、nudge；
- resize、match size；
- rotate；
- 自动布局；
- 物料类型或端口元数据变化（若产品允许）；
- 粘贴完整语义子图；
- 画布导入后的显式 topology repair，不在普通渲染阶段偷偷修改文档。

Konva renderer 只消费已经计算好的 points，不负责监听拓扑并自行修改文档。

## 15. Agent 包公共 API

### 15.1 创建 Runtime

```ts
export interface CreateCanvasAgentRuntimeOptions {
  model: BaseChatModel;
  gateway: EditorCanvasGateway;
  contextProvider?: CanvasContextProvider;
  limits?: Partial<CanvasAgentLimits>;
  clock?: Clock;
  idFactory?: IdFactory;
}

export interface CanvasAgentRuntime {
  submit(input: string): Promise<void>;
  resume(input: string): Promise<void>;
  cancel(): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): CanvasAgentSnapshot;
  dispose(): Promise<void>;
}
```

依赖注入的原因：

- 测试可以使用 scripted model、fake clock 和内存 gateway；
- 发布包不读取环境变量；
- 模型供应商不进入画布领域层；
- Vue/React 可以共享完全相同的 runtime；
- 未来增加后端代理时只替换 model/gateway 边界。

### 15.2 Runtime 快照

```ts
export type CanvasAgentStatus =
  | "idle"
  | "analyzing"
  | "awaiting_input"
  | "executing"
  | "cancel_pending"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface CanvasAgentSnapshot {
  taskId: string | null;
  status: CanvasAgentStatus;
  transcript: AgentTranscriptItem[];
  pendingQuestion: AgentQuestion | null;
  progress: AgentProgress;
  summary: AgentTaskSummary | null;
  canSubmit: boolean;
  canResume: boolean;
  canCancel: boolean;
  editorMutationLocked: boolean;
}
```

快照是框架视图唯一需要读取的 Agent 数据。组件不得检查 LangGraph 内部节点名或 checkpoint 数据。

### 15.3 并发规则

- 一个 editor instance 同时只运行一个 Agent 任务；
- `submit` 只允许在 idle 或终态；
- `resume` 只允许在 `awaiting_input`；
- 运行中再次提交返回稳定的 `TASK_ALREADY_ACTIVE`；
- runtime 对 gateway command 串行调用；
- 多个 EditorShell 通过各自 store/controller/CommandManager 隔离；
- `dispose` 必须取消未完成任务、完成必要回滚并释放监听器。

## 16. 画布上下文工程

### 16.1 为什么不能只把 JSON 一股脑追加到聊天记录

如果每轮都把完整画布追加到历史，旧快照会和新快照同时存在，模型可能引用已删除节点，也会快速消耗上下文。因此每轮构造模型输入时：

- 对话和工具结果可以按策略保留；
- 当前画布快照必须替换上一轮快照；
- 快照要确定性序列化；
- 不向模型传缩略图二进制、图片 data URL、Konva 对象或无关 UI 状态；
- 模型只接收完成当前判断所需的物料摘要，而不是重复资源内容。

### 16.2 上下文契约

```ts
export interface CanvasAgentContext {
  document: EditorDocument | RelevantDocumentSnapshot;
  materials: Array<{
    type: string;
    name: string;
    category: string;
    defaultSize: { width: number; height: number };
    ports: MaterialPortDefinition[];
  }>;
  selection: string[];
  normalizedIntent: NormalizedCanvasIntent | null;
  latestToolResult: OperationResult | null;
  remainingBudget: {
    modelRounds: number;
    mutatingTools: number;
    retryableFailures: number;
    deadlineMs: number;
  };
}
```

序列化要求：

- 对 map/set 先转排序数组；
- materials 按 type 排序；
- nodes 按文档顺序或稳定 ID 排序，选定一种后固定；
- 删除 `undefined`，保留业务上有意义的空数组；
- 数值精度一致；
- 相同输入产生 byte-stable 输出；
- 上下文对象为只读 clone。

### 16.3 Phase 0 上下文门槛

完整上下文策略必须在正式实现 Agent 图之前验证，而不是等到 U3 完成后才发现不可用。Phase 0 顺序：

1. 提供匿名化、版本化真实中央空调机房 fixture；
2. 选定一个支持结构化工具调用且可从目标浏览器访问的模型；
3. 记录其上下文窗口、单次输出限制和跨域要求；
4. 在目标浏览器执行一次无画布副作用的结构化工具调用；
5. 用保守版系统提示、物料目录、工具 schema、对话和完整画布测量输入；
6. 为输出和编排预留 `max(8192 tokens, 上下文窗口的 25%)`；
7. 测量上下文构造耗时，要求基准机器 p95 小于 200 ms；
8. 所有基准轮次都满足输入预算才选择 Full Context；
9. 任一条件失败，MVP 必须实现 Relevant Context。

这解决了实施计划中“上下文门槛依赖 U3、但又要求实施前验证”的顺序问题：Phase 0 使用独立 spike 和保守 schema 做决策；U3 再把已验证策略产品化。

### 16.4 Relevant Context 算法

只有 Full Context 门槛失败时才启用。它必须是确定性选择器，不是另一次 LLM 摘要：

1. 种子集合包含用户明确提到的对象、当前 selection、本任务已创建/修改对象和最新工具 affected IDs；
2. 沿 `connectionData` 双向扩展，直到拓扑闭包；
3. 包含闭包内所有节点依赖的 material/port 定义；
4. 包含目标布局区域内的障碍节点；
5. 包含待执行连接另一端；
6. 记录被省略对象的计数和类别；
7. 无法确定某个名称对应哪个对象时返回歧义，不能静默选一个；
8. 每轮工具执行后重新计算，不复用旧闭包。

选择性快照不能破坏任务判断所需的拓扑闭合性。尤其不能只传一根 pipe 而省略其 source/target 节点。

### 16.5 Token 测量

优先级：

1. 供应商返回的 usage/tokenizer；
2. 模型兼容 tokenizer；
3. 保守字符估算器加安全系数。

指标应拆分：system prompt、tool schemas、document、materials、conversation、tool results、总输入、模型输出。只记录总 token 无法定位增长来源。

## 17. Canvas Tools

### 17.1 为什么使用少量高层工具

工具粒度过细会让模型承担编辑器脚本编排，例如“创建一个节点、移动 10 像素、再移动 20 像素”；粒度过粗又会形成难以校验的一次性 DSL。MVP 采用四个领域工具和两个终止工具：足够表达流程，同时把精确行为留给 core。

### 17.2 工具定义原则

- 使用 `snake_case` 稳定名称；
- 使用 Zod 进行运行时校验；
- schema 拒绝未知字段，防止坐标和任意 patch 混入；
- description 说明何时使用、前置条件和错误语义；
- 工具实现只调用 gateway；
- 工具返回结构化对象，不只返回自然语言；
- 每轮模型只能选择一个工具；
- 所有 mutation tool 必须处于活动事务中；
- tool call ID 和规范化参数用于重复调用检测。

官方 LangChain JavaScript API 可从 `@langchain/core/tools` 导入 `tool`；最终以安装版本的类型为准：

```ts
import { tool } from "@langchain/core/tools";
import { z } from "zod";

export const createDevicesTool = tool(
  async (payload) => gateway.executeCommand(task, "agent.create_devices", payload),
  {
    name: "create_devices",
    description: "Create one or more devices from stable material types.",
    schema: createDevicesSchema.strict(),
  },
);
```

### 17.3 工具输入示意

```ts
const createDevicesSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            materialType: z.string().min(1),
            quantity: z.number().int().min(1).max(50),
            groupId: z.string().min(1),
            namePrefix: z.string().min(1).optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

const connectDevicesSchema = z
  .object({
    connections: z
      .array(
        z
          .object({
            source: z.object({ nodeId: z.string(), portId: z.string() }).strict(),
            target: z.object({ nodeId: z.string(), portId: z.string() }).strict(),
            circuit: z.string().min(1).optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
```

数量上限、数组上限和字符串长度上限是浏览器稳定性边界，应集中配置并参与测试。

### 17.4 终止工具

```ts
interface CompleteTaskPayload {
  summary: string;
  unresolvedBindingIds: string[];
}

interface ReportBlockerPayload {
  reasonCode: string;
  detail: string;
}
```

- `complete_task` 是唯一成功提交入口；
- `report_blocker` 是模型主动确认无法继续的入口，触发 rollback；
- 普通自然语言“已完成”不能代替 `complete_task`；
- 终止工具不进入 CommandManager；
- runtime 在 commit 前自行复核事务仍活动、预算未超限且最新上下文可读取。

## 18. Prompt 架构

### 18.1 两阶段提示

将“需求是否充分”和“下一步执行什么”拆成两个阶段：

1. Requirement Analysis：事务开始前，结构化判断 ready、needs clarification 或 blocker；
2. Execution Decision：事务开始后，只能从注册工具中选择恰好一个。

这样可以严格保证关键歧义发生时不修改画布，也能避免一个大提示同时承担澄清、规划、工具调用和总结。

### 18.2 Requirement Analysis 输出

```ts
type RequirementAnalysis =
  | {
      status: "ready";
      intent: NormalizedCanvasIntent;
    }
  | {
      status: "needs_clarification";
      question: {
        id: string;
        text: string;
        missingFields: string[];
      };
    }
  | {
      status: "blocker";
      reasonCode: string;
      detail: string;
    };
```

`NormalizedCanvasIntent` 只存可复用的业务摘要，例如设备需求、语义分组、相对布局和拓扑约束。不要保存或展示模型隐藏推理过程。

### 18.3 系统提示的硬规则

执行提示必须明确：

- 当前用户是运营人员，目标是编辑现有 2D 组态；
- 只使用上下文中存在的 material type、node ID 和 port ID；
- 不得虚构对象或端口；
- 不提供像素坐标或折线点；
- 每轮只调用一个工具；
- 工具成功后依据新上下文继续；
- `no_change` 是合法进展，不能无条件重复；
- terminal error 不能重试；
- 达到目标调用 `complete_task`；
- 确认能力缺失调用 `report_blocker`；
- 不执行发布；
- 不输出或请求 API key；
- 不向用户暴露隐藏思维链。

### 18.4 Prompt 版本

系统提示需要稳定 `promptRevision`，例如 `canvas-agent-execution-v1`。基准记录模型 ID、prompt revision、工具 schema revision 和 context policy，否则不同运行无法公平比较。

## 19. LangGraph 状态设计

### 19.1 为什么使用自定义 StateGraph

本功能的关键不是普通聊天，而是明确控制：何时允许 mutation、何时暂停、何时提交、哪些异常必须回滚。自定义 `StateGraph` 能把这些边界写成可测试的节点和条件边；顶层不使用默认 `createAgent`，因为其默认循环无法直接表达本项目的任务事务语义。

### 19.2 可 checkpoint 的状态

```ts
interface CanvasAgentGraphState {
  taskId: string;
  threadId: string;
  userMessages: SerializableMessage[];
  normalizedIntent: NormalizedCanvasIntent | null;
  pendingQuestion: AgentQuestion | null;
  canvasContext: CanvasAgentContext | null;
  latestToolResult: OperationResult | null;
  lastToolFingerprint: string | null;
  repeatedCallCount: number;
  modelRounds: number;
  mutatingToolCalls: number;
  consecutiveFailures: number;
  transactionStatus: "not_started" | "active" | "committed" | "rolled_back";
  cancelRequested: boolean;
  outcome: AgentOutcome | null;
  metrics: SerializableRunMetrics;
}
```

不进入 state 的运行依赖：

- ChatModel 实例；
- gateway/CommandManager；
- AbortController；
- clock 和 ID factory；
- Vue ref、Pinia store、React controller；
- Konva 对象；
- API key。

这些依赖通过 runtime closure 或 LangGraph runtime context 注入。

### 19.3 节点与职责

| 节点                   | 只做什么                      | 允许副作用                 |
| ---------------------- | ----------------------------- | -------------------------- |
| `capture_context`      | 读取并确定性序列化当前画布    | 只读                       |
| `analyze_requirements` | 结构化判断是否需要澄清        | 模型调用，无画布 mutation  |
| `await_input`          | 发出 JSON 可序列化 interrupt  | 无；interrupt 前禁止副作用 |
| `begin_transaction`    | 开启 CommandManager task      | 一次 begin                 |
| `decide`               | 让模型选择一个工具            | 模型调用                   |
| `validate_tool_call`   | 验证零/多/未知/参数错误和预算 | 无画布 mutation            |
| `execute_tool`         | 执行一个已验证工具            | 一个 command 或终止工具    |
| `refresh_context`      | 替换当前画布快照              | 只读                       |
| `commit`               | 提交 task transaction         | 一次 commit                |
| `rollback`             | 回滚 task transaction         | 最多一次有效 rollback      |
| `finalize`             | 形成 UI 摘要、清理资源        | 无画布 mutation            |

### 19.4 状态图

```mermaid
stateDiagram-v2
    [*] --> CaptureContext
    CaptureContext --> AnalyzeRequirements
    AnalyzeRequirements --> AwaitInput: 关键歧义
    AwaitInput --> CaptureContext: resume answer
    AnalyzeRequirements --> BeginTransaction: ready
    AnalyzeRequirements --> Finalize: preflight blocker
    BeginTransaction --> Decide
    Decide --> ValidateToolCall
    ValidateToolCall --> ExecuteTool: 恰好一个合法调用
    ValidateToolCall --> Decide: 可重试协议错误且预算足够
    ValidateToolCall --> Rollback: 协议预算耗尽
    ExecuteTool --> RefreshContext: success / no_change / retryable
    RefreshContext --> Decide: 预算足够
    ExecuteTool --> Commit: complete_task
    ExecuteTool --> Rollback: terminal / report_blocker
    Decide --> Rollback: timeout / cancel / model error
    Commit --> Finalize
    Rollback --> Finalize
    Finalize --> [*]
```

### 19.5 Interrupt 规则

LangGraph 官方行为要求：

- 编译 graph 时配置 checkpointer；
- 每个任务使用稳定 `thread_id`；
- `interrupt()` payload 必须 JSON 可序列化；
- 使用 `Command({ resume: answer })` 恢复同一 thread；
- 恢复时中断节点从开头重新执行；
- `interrupt` 通过特殊异常暂停，不能被通用 `try/catch` 转换成任务失败；
- `interrupt` 前不能发送网络消息、开启编辑器事务或修改画布等非幂等副作用。

MVP 使用 `MemorySaver`/内存 checkpointer，因此刷新页面、标签页崩溃或跨设备恢复不保证。编辑器 history 和 LangGraph checkpoint 是两套不同职责：前者恢复画布，后者恢复 Agent 控制流。

### 19.6 一轮一个工具

模型返回后先验证：

- 0 个 tool call：协议错误；
- 多于 1 个：协议错误，全部不执行；
- 未注册工具：协议错误；
- 参数 schema 不合法：协议错误；
- mutation tool 但事务未活动：terminal error；
- 终止工具 payload 不合法：协议错误。

只有全部通过才执行。这避免模型一次返回多个操作时，前一个成功、后一个失败造成难以推断的局部批次。

## 20. 有界执行与重复检测

### 20.1 默认预算

| 限制                     | 默认值                     | 计时/计数起点              |
| ------------------------ | -------------------------- | -------------------------- |
| 最大模型轮次             | 10                         | 包含执行阶段所有模型决策   |
| 最大 mutation tool calls | 8                          | 事务开始后                 |
| 最大连续协议/可重试失败  | 2                          | 成功或有进展后清零         |
| 执行 deadline            | 5 分钟                     | 事务开始，不含等待用户澄清 |
| 单次 create 数量         | 由 schema 配置，建议 <= 50 | 每个工具调用               |
| A\* visited cells        | 配置上限                   | 每条路由                   |

这些值是 MVP 默认，不是永远固定。变更必须版本化、测试并记录在 benchmark evidence 中。

### 20.2 Tool fingerprint

对工具名和规范化参数生成稳定 fingerprint：

```text
fingerprint = hash(toolName + stableJson(normalizedArguments))
```

若连续出现相同 fingerprint：

- 上一次是 `no_change`：计为重复无进展；
- 上一次是相同 retryable error：计入连续失败；
- 达到阈值后 rollback，错误码 `NO_PROGRESS_LIMIT`；
- 不能仅靠模型文本不同绕过重复检测。

## 21. 执行时序

### 21.1 澄清后成功

```mermaid
sequenceDiagram
    actor User as 运营人员
    participant UI as Agent Panel
    participant RT as Agent Runtime
    participant LG as StateGraph
    participant LLM as ChatModel
    participant GW as Gateway
    participant CM as CommandManager

    User->>UI: 输入需求
    UI->>RT: submit(text)
    RT->>LG: invoke(taskId/threadId)
    LG->>GW: readDocument/readMaterials
    LG->>LLM: requirement analysis
    LLM-->>LG: needs_clarification
    LG-->>RT: interrupt(question)
    RT-->>UI: awaiting_input
    User->>UI: 补充数量
    UI->>RT: resume(answer)
    RT->>LG: Command(resume)
    LG->>GW: refresh context
    LG->>LLM: requirement analysis
    LLM-->>LG: ready(intent)
    LG->>GW: beginTask
    GW->>CM: beginTask
    loop 有界工具循环
        LG->>LLM: current context + tools
        LLM-->>LG: exactly one tool call
        LG->>GW: executeCommand
        GW->>CM: execute
        CM-->>GW: structured result
        GW-->>LG: result
        LG->>GW: refresh context
    end
    LLM-->>LG: complete_task
    LG->>GW: commitTask
    GW->>CM: commitTask
    LG-->>RT: succeeded summary
    RT-->>UI: 展示结果和待绑定项
```

### 21.2 工具终止失败

```mermaid
sequenceDiagram
    participant LG as StateGraph
    participant GW as Gateway
    participant CM as CommandManager
    participant UI as Agent Panel

    LG->>GW: execute connect_devices
    GW->>CM: execute command
    CM-->>GW: terminal_error(PORT_NOT_FOUND)
    GW-->>LG: terminal_error
    LG->>GW: rollbackTask(reason)
    GW->>CM: rollbackTask
    CM-->>GW: restored
    LG-->>UI: failed + 缺失端口说明
```

rollback 后应以 `readDocument()` 与事务前文档做等价校验。若 rollback 自身失败，这是最高优先级基础设施错误，UI 必须明确报告“画布恢复未确认”，不能假装普通任务失败。

## 22. 取消、超时与交互锁

### 22.1 取消不是立即杀死任意 JavaScript

浏览器中的同步 command 或正在执行的状态变更不能安全地从中间强制终止。取消采用协作式语义：

1. `cancel()` 同步设置 `cancelRequested`；
2. runtime 发布 `cancel_pending`；
3. 若模型请求支持 `AbortSignal`，触发 abort；
4. 不再发起新的模型或工具调用；
5. 已经开始的不可分 command 允许完成；
6. command settle 后进入统一 rollback；
7. rollback 完成后发布 `cancelled`；
8. UI 显示“已取消并回滚”。

### 22.2 不同阶段的取消

| 阶段                         | 行为                                                     |
| ---------------------------- | -------------------------------------------------------- |
| `analyzing` 且未开事务       | abort 模型请求，直接结束，无需画布 rollback              |
| `awaiting_input`             | 清理 checkpoint/runtime task，画布本来无变更             |
| `begin_transaction` 前后竞态 | begin 完成后立即 rollback，保证 task handle 生命周期闭合 |
| 模型执行中                   | abort（若支持），随后 rollback                           |
| command 执行中               | 标记 pending，等待 command 原子完成，再 rollback         |
| commit 已完成                | 取消不能把成功任务改为 cancelled；用户应使用 undo        |
| rollback 中再次取消          | 幂等 no-op，等待当前 rollback                            |

### 22.3 Mutation lock

Agent task transaction 活动时：

允许：

- pan、zoom、fit、reset view；
- selection 和只读属性查看；
- 展开/收起 Agent 面板；
- 点击取消。

禁用：

- 拖拽、缩放、旋转、删除、粘贴；
- 修改属性和数据源；
- 新建管道或节点；
- undo/redo；
- 导入或 apply document；
- 第二个 Agent submit。

锁定必须存在于 CommandManager/controller 写入口，UI disabled 只负责反馈。快捷键、Konva callback、宿主 API 等旁路同样要被拒绝。

### 22.4 超时

- 澄清等待不计入 5 分钟执行 deadline，但计入 10 分钟业务总耗时；
- deadline 在 `beginTask` 成功时记录；
- 每次模型调用前后、工具调用前后检查；
- 已超过 deadline 时不得发起新 command；
- command 执行跨过 deadline 时，command 完成后 rollback；
- 使用注入 clock 测试，禁止依靠真实 `setTimeout` 让单测等待数分钟。

## 23. 错误分类与恢复策略

| 来源           | 示例                               | 处理                              |
| -------------- | ---------------------------------- | --------------------------------- |
| 用户输入歧义   | 缺设备数量、布局方向、关键拓扑     | transaction 前 interrupt          |
| 能力缺失       | 物料/端口不存在                    | terminal，已开事务则 rollback     |
| 模型协议错误   | 零工具、多工具、未知工具、参数非法 | 不执行；预算内最多重试 2 次       |
| 可重试领域错误 | 上下文刚变化导致旧 node ID         | refresh 后预算内重试              |
| 终止领域错误   | 无路线、介质不兼容                 | 立即 rollback                     |
| 模型服务错误   | CORS、401、429、5xx、网络断开      | MVP 不做无限重试；映射后 rollback |
| 用户取消       | cancel signal                      | 停止新调用，rollback              |
| 预算耗尽       | 轮次、工具数、重复、deadline       | rollback                          |
| 编程错误       | transaction 不活动、非法状态转移   | rollback 并记录内部错误           |
| rollback 失败  | CommandManager 恢复失败            | 高优先级错误，禁止声称画布已恢复  |

重试必须由 runtime 控制，不能同时叠加供应商 SDK 自动重试、LangGraph node retry 和业务循环重试，否则可能重复执行工具。模型调用可采用很小的传输重试策略，但 mutation tool 禁止框架自动重放；command 的重复执行必须显式具备幂等键才可考虑。

## 24. Vue 3 接入

### 24.1 对外配置

在 `EditorShell` 增加可选 Agent 配置：

```ts
interface EditorAgentConfig {
  model: BaseChatModel;
  limits?: Partial<CanvasAgentLimits>;
  contextPolicy?: "auto" | "full" | "relevant";
}
```

- 不传 `agent` 时现有 UI、bundle 行为和 public API 保持兼容；
- 只在 `mode="edit"` 且 `layout="full"` 显示 Agent；
- `preview`、`display`、`canvas-only` 不创建 active runtime；
- 配置中的 model 是运行态依赖，不进入 Pinia 或 `EditorDocument`。

### 24.2 `useCanvasAgent`

composable 负责：

- 使用当前 scoped store/CommandManager 创建 gateway；
- 创建和销毁共享 runtime；
- 订阅 runtime snapshot 并转换为 Vue readonly state；
- 将 `submit/resume/cancel` 暴露给组件；
- 组件卸载或 storeId 变化时执行 dispose；
- 将 `editorMutationLocked` 同步到统一写入口。

它不负责：

- 拼 prompt；
- 解释工具结果；
- 自己开始/提交 history；
- 直接调用 Pinia mutation 完成 Agent 操作。

## 25. React 接入

### 25.1 对外配置

`ReactEditorShell` 使用与 Vue 结构等价的 `agent` prop。`useCanvasAgent`：

- 从 `EditorControllerProvider` 获取当前 controller/CommandManager；
- 创建 React gateway；
- 用 `useSyncExternalStore` 或现有订阅约定消费 runtime snapshot；
- 避免每次 render 重建 runtime；
- model、controller 或 store instance 真正变化时有明确 dispose/recreate 行为；
- 保留现有 `children` side slot，不占用它作为 Agent 的隐式专用槽位。

### 25.2 跨框架等价要求

同一初始文档、相同 materials、相同 scripted model 调用轨迹下，Vue 和 React 必须：

- 发出相同 command ID 和规范化 payload；
- 获得相同终态；
- 导出等价 `EditorDocument`；
- 具有相同的一步 undo/redo；
- 在相同阶段允许/禁止 mutation；
- 展示等价的澄清、执行、取消、成功和失败语义。

不要求组件 DOM 或 CSS 完全相同，但用户可用行为必须相同。

## 26. Agent 面板信息架构

### 26.1 布局建议

桌面 full edit 布局已存在左侧物料栏和右侧属性栏，不建议再增加第三个侧栏压缩画布。推荐：

- 在中央工作区内使用可折叠底部 dock；
- 展开高度默认约工作区 30%，最大不超过 40%；
- 收起时保留一个带状态指示的图标按钮；
- 窄屏使用全宽底部 drawer/overlay；
- 面板宽高固定约束，任务状态变化不能推动整个编辑器布局跳动；
- 取消按钮始终可见，成功/失败摘要不覆盖输入区。

### 26.2 必备内容

- 简短 transcript：用户输入、澄清问题、用户回答、工具级进度摘要；
- 多行输入框；
- 发送命令；
- awaiting input 时明确问题；
- analyzing/executing/cancel pending 状态；
- 当前步骤和已完成操作数量；
- 取消按钮；
- 成功摘要：设备数、管道数、待绑定数；
- 失败摘要：稳定原因和画布是否已恢复；
- 不显示模型隐藏推理过程。

### 26.3 交互和可访问性

- `Enter` 发送，`Shift+Enter` 换行；
- mutation lock 时编辑器写控件有 disabled 状态和一致提示；
- 状态变化通过适度的 `aria-live` 区域播报；
- 澄清发生后焦点进入回答输入框；
- 任务结束后焦点恢复到输入框或触发按钮；
- 图标按钮提供 tooltip 和 accessible name；
- 取消是带文本或清晰图标的真实 button；
- loading 状态不能造成按钮尺寸变化或文本溢出；
- 不把颜色作为成功、失败、取消的唯一信息来源。

## 27. 模型供应商边界

### 27.1 发布包保持 provider-neutral

`@ek-aiot/2d-editor-agent` 接收 LangChain `BaseChatModel` 兼容实例，不创建 `ChatOpenAI`。`@langchain/openai` 只安装在两个 playground，用于开发验证：

```ts
import { ChatOpenAI } from "@langchain/openai";

export function createBrowserModel(input: BrowserModelInput): ChatOpenAI {
  return new ChatOpenAI({
    apiKey: input.apiKey,
    model: input.model,
    temperature: 0,
    configuration: {
      baseURL: input.baseUrl,
      dangerouslyAllowBrowser: true,
    },
  });
}
```

`configuration` 会传递给官方 OpenAI 客户端；具体浏览器选项必须以安装版本的类型和供应商文档为准。若使用 OpenAI 兼容代理，还需验证其工具调用格式、CORS、stream usage 和 structured output 兼容性，不能只验证普通文本聊天。

### 27.2 目标浏览器 spike

在实现正式 Agent 前完成一次没有画布副作用的工具调用：

1. 运行时输入 API key、base URL 和 model；
2. 绑定一个 `noop_capability_probe` 工具；
3. 要求模型用严格结构参数调用它；
4. 验证浏览器网络请求没有 CORS 错误；
5. 验证 tool call name/arguments 可被 LangChain 正确解析；
6. 验证 AbortSignal；
7. 记录模型上下文和输出限制；
8. 失败则停止后续 Agent 实现，先解决供应商接入。

### 27.3 API key 处理

即使 MVP 明确不做安全治理，也应保持最小纪律：

- key 只从运行时输入，保存在组件内存；
- 不使用 `VITE_*` 把 key 写入构建产物；
- 不提交到仓库、fixture、截图、日志和 metrics；
- 不存 localStorage、IndexedDB 或 EditorDocument；
- 页面刷新后重新输入；
- UI 明确标记为开发态浏览器直连；
- 发布构建扫描常见 key 前缀。

## 28. 安全边界说明

当前产品明确接受“无鉴权、无后端、浏览器直连模型”的 MVP 风险，但架构仍禁止以下高风险能力：

- 任意 JavaScript/eval；
- 任意 HTTP tool；
- 任意文件或浏览器自动化 tool；
- 把整个 gateway 暴露给模型；
- 根据模型文本动态决定 command ID；
- 在日志中记录凭据；
- 用模型生成的 JSON 直接替换 `EditorDocument`。

此外，完整画布 JSON 会发送给模型服务。这在 MVP 范围内被接受，但进入真实客户环境前必须重新评估数据脱敏、租户隔离、审计、供应商数据政策和服务端代理。

## 29. 可观测性与指标

### 29.1 Run metrics

```ts
interface CanvasAgentRunMetrics {
  taskId: string;
  promptRevision: string;
  toolSchemaRevision: string;
  contextPolicy: "full" | "relevant";
  startedAt: number;
  transactionStartedAt: number | null;
  endedAt: number | null;
  clarificationWaitMs: number;
  executionMs: number;
  totalMs: number;
  modelRounds: number;
  mutatingToolCalls: number;
  toolStatusCounts: Record<OperationStatus, number>;
  inputTokensByRound: number[];
  outputTokensByRound: number[];
  contextAssemblyMsByRound: number[];
  terminalStatus: CanvasAgentStatus;
  terminalReasonCode: string | null;
}
```

### 29.2 事件

建议发布框架无关内部事件：

- `task_submitted`；
- `context_captured`；
- `clarification_requested`；
- `clarification_resumed`；
- `transaction_started`；
- `model_round_completed`；
- `tool_started/tool_finished`；
- `cancel_requested`；
- `transaction_committed/rolled_back`；
- `task_finalized`。

事件只记录状态和结构化元数据，不记录隐藏推理，不默认记录完整客户画布。控制台日志不能成为运行逻辑的一部分。

## 30. 测试架构

### 30.1 测试分层

| 层级               | 目标                                       | 是否真实模型    |
| ------------------ | ------------------------------------------ | --------------- |
| 纯函数单测         | schema、端口变换、布局、A\*、上下文排序    | 否              |
| command 契约测试   | 原子性、结果、事务、undo/redo、完整性      | 否              |
| Agent runtime 测试 | 图分支、interrupt、预算、取消、回滚        | scripted model  |
| adapter 测试       | Vue/React gateway、面板状态、mutation lock | scripted model  |
| 浏览器 smoke       | CORS、真实 tool call、abort、交互状态      | 是              |
| benchmark          | 业务结果、10 分钟目标、允许人工修正        | scripted + live |

### 30.2 Scripted model

CI 不依赖真实模型。实现一个按调用序列返回结构化结果的 fake：

```ts
const trajectory = [
  requirementReady(intent),
  toolCall("create_devices", createPayload),
  toolCall("layout_devices", layoutPayload),
  toolCall("connect_devices", connectPayload),
  toolCall("complete_task", completePayload),
];
```

它应记录收到的 context 和 tool schemas，使测试能够断言：

- 新建 IDs 在下一轮上下文出现；
- 旧完整画布快照没有继续累积；
- 每轮预算正确减少；
- 工具顺序和参数符合预期；
- 没有真实网络调用。

### 30.3 Core 必测场景

- 旧 schema-v1 文档仍可读取；
- 新 ports/connectionData/resolution 无损 round-trip；
- 无效锚点、重复 port ID、悬空引用被拒绝；
- 相同布局输入产生相同输出；
- 目标节点与固定障碍不重叠；
- 已满足布局返回 `no_change` 且不清空 redo；
- 路由端点精确锚定，所有段正交，避开膨胀障碍；
- no-route 和 visited-cell exhaustion 不留 pipe；
- 移动设备后语义管道重路由，undo/redo 一起恢复；
- 删除设备级联管道；
- 复制闭合子图正确 remap，非闭合 pipe 不产生悬空引用；
- command 中途抛错不改变文档和 history；
- task rollback 恢复文档和 history，commit 只形成一个历史项。

### 30.4 Runtime 必测场景

- 歧义输入在 `beginTask` 前 interrupt；
- resume 使用相同 thread，且中断节点重启不会重复副作用；
- create-layout-connect-complete 只 commit 一次；
- 零/多/未知 tool call 不执行任何 command；
- `no_change` 能继续而不是死循环；
- retryable error 在预算内恢复；
- terminal error 不能被模型重试；
- 重复 fingerprint 达到上限后 rollback；
- 模型异常、超时、轮次耗尽、工具预算耗尽都 rollback 一次；
- 分别在模型前、模型中、command 中取消；
- commit 后的 cancel 不逆转成功；
- rollback 失败被提升为恢复未确认；
- runtime dispose 不泄漏 listener/checkpoint/task handle。

### 30.5 Vue/React 必测场景

- 未传 agent prop 时布局不变；
- 非 full edit 不显示、不启动 runtime；
- 澄清时画布不变；
- executing 时所有 document mutation 入口被锁，但 pan/zoom 可用；
- cancel pending 和 terminal 状态正确；
- 成功摘要包含设备、管道和占位绑定；
- 失败/取消摘要说明 rollback；
- Vue/React 规范化文档和 command trajectory 等价；
- React 原有 children side slot 可用；
- bundle 外部化 LangGraph/Agent 依赖，没有 provider key。

### 30.6 建议验证命令

```bash
pnpm -C packages/editor-core test
pnpm -C packages/editor-agent test
pnpm -C packages/editor test
pnpm -C packages/editor-react test
pnpm -C apps/playground test
pnpm -C apps/react-playground test
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
```

真实浏览器和真实模型验证不能被 scripted test 替代；反过来，CI 也不能依赖真实模型的非确定性结果。

## 31. 中央空调机房 Benchmark

### 31.1 Fixture 必备内容

不得由开发者凭空编造验收业务数据。应从真实客户项目匿名化并版本化保存：

- fixture ID，例如 `hvac-room-v1`；
- 初始 `EditorDocument`；
- 可用 material catalog 和端口定义；
- 设备种类和数量；
- 必须存在的连接端点图；
- 允许的相对布局；
- 不重叠、端口锚定、正交管线等几何标准；
- 允许运营人员手动修正的项目和上限；
- 计时起止规则；
- 预期占位绑定；
- 不计入通过条件的视觉细节。

### 31.2 自动断言

不要断言模型的自然语言措辞或所有像素完全固定。应断言：

- 各 material type 数量；
- 节点 ID 唯一；
- 目标设备无重叠、不越界；
- connectionData 端点图等价；
- 管道端口存在、介质兼容、路径正交且不穿设备；
- 所有 placeholder 可枚举；
- 成功任务一个 history entry；
- undo 回到 initial document，redo 回到结果；
- 缺端口、取消、预算耗尽变体回到 initial document；
- Vue 和 React 规范化结果等价。

### 31.3 Live 证据

每个框架至少执行 3 次真实模型运行，记录：

- 浏览器和机器环境；
- 模型精确 ID/版本；
- base URL/供应商类别，不记录 key；
- prompt/tool schema revision；
- full/relevant context 决策；
- 每轮 token 和耗时；
- clarification 次数；
- command/tool 轨迹；
- 自动断言结果；
- 人工修正内容和耗时；
- 从首次输入到合格结果的总时长。

只有最终验收运行在 10 分钟内达到 fixture 标准，SC1 才通过。

## 32. 从零开发路线

下面顺序按依赖关系排列，不按人天估算。每个阶段都需要先绿后进入下一阶段。

### Phase 0：前置验证

目标：证明关键假设成立，避免先写大量 Agent 代码。

交付物：

- 完整 CommandManager 契约测试通过；
- 匿名化 `hvac-room-v1` fixture；
- 选定模型的上下文/输出/CORS 记录；
- 浏览器无副作用 structured tool call spike；
- full context 初步 token/latency 报告；
- 决定 full 或 relevant context。

停止条件：

- CommandManager 没有任务事务和整单 rollback；
- 模型在目标浏览器不能结构化调用工具；
- 没有真实业务 fixture；
- 上下文超限且团队拒绝实现 relevant provider。

### Phase 1：领域模型与共享物料

目标：让 core 能表达机器可读端口、语义管道和占位绑定。

实施顺序：

1. 在 `schema.ts` 增加可选类型；
2. 先补 codec 失败/round-trip 测试；
3. 扩展严格 codec；
4. 增加 material normalize/clone/selectors；
5. 将 HVAC 物料和资产收敛到 core；
6. Vue/React 用同一 metadata 加各自本地化名称；
7. 增加 public export 和 bundle 测试。

完成标志：旧文档不回归，新字段无损 round-trip，两个框架端口目录等价。

### Phase 2：确定性算法与领域命令

目标：不接 LLM，也能只用 command 完成 benchmark 的设备、布局和管道。

实施顺序：

1. 端口世界坐标纯函数；
2. layered-grid 纯函数；
3. orthogonal A\* 纯函数；
4. semantic pipe create/reroute/delete/copy 完整性；
5. 四个 Agent command 的 payload/result；
6. CommandManager 注册；
7. 事务内 create-layout-connect 集成测试；
8. undo/redo/rollback 测试。

完成标志：用静态 TypeScript 调用 command 可以产生合格 HVAC 文档，没有 LangGraph、Vue 或 React 依赖。

### Phase 3：Agent 包、工具和上下文

目标：建立框架无关、可独立测试的模型边界。

实施顺序：

1. scaffold `packages/editor-agent`；
2. 定义 gateway、runtime snapshot 和 limits；
3. 定义 Zod tool schemas 与 closed result union；
4. 实现 full context provider 和稳定序列化；
5. 按 Phase 0 决策实现/不实现 relevant provider；
6. 将上下文 gate 报告纳入 fixture metadata；
7. 验证构建 externalization 和 public exports。

完成标志：无需框架即可构造工具、读取上下文、调用 fake gateway；bundle 不含 Vue、React、Konva 或 provider SDK。

### Phase 4：LangGraph Runtime

目标：跑通澄清、事务、有界工具循环、提交和回滚。

实施顺序：

1. serializable graph state；
2. requirement structured output；
3. checkpointer/thread/interrupt/resume；
4. begin transaction 分支；
5. model bind tools 和 one-tool validator；
6. execute/refresh loop；
7. complete/blocker/terminal 汇聚；
8. timeout、重复检测、预算；
9. cancellation 和 dispose；
10. run metrics；
11. scripted benchmark trajectory。

完成标志：完全无 UI、无真实模型的测试覆盖所有终态，成功只 commit 一次，失败只 rollback 一次。

### Phase 5：Vue 与 React UI

目标：两套壳层提供同等可用的 Agent 面板。

实施顺序：

1. 先实现 Vue/React gateway 契约测试；
2. 实现 composable/hook；
3. 实现通用信息架构但各自使用框架组件；
4. 接入 shell 可选 prop；
5. 接入 mutation lock；
6. 增加 i18n 和 placeholder 展示；
7. 运行相同 scripted fixtures 做 parity；
8. 用桌面和窄屏实际浏览器检查布局与焦点。

完成标志：未开启 Agent 时无回归，开启后两个框架具有等价任务语义。

### Phase 6：Provider 与验收

目标：证明真实浏览器、真实模型和真实业务基准可用。

实施顺序：

1. 两个 playground 增加运行时 provider config；
2. 重跑 no-op tool probe；
3. 分别验证澄清、成功、取消、缺端口 rollback、undo/redo；
4. 检查 console、network、CORS 和 unhandled rejection；
5. 每框架执行至少 3 次 benchmark；
6. 记录 metrics 和人工修正；
7. 验证 10 分钟目标；
8. 运行全仓 build/typecheck/lint/format/test。

完成标志：benchmark evidence 能逐项映射全部成功标准。

## 33. 依赖与构建策略

### 33.1 建议依赖

`packages/editor-agent`：

- `@ek-aiot/2d-editor-core`；
- `@langchain/core`；
- `@langchain/langgraph`；
- `zod`。

playground：

- `@langchain/openai`。

不默认安装顶层 `langchain` 包，除非最终实现确实使用只有它提供的 API。工具可使用 `@langchain/core/tools`；状态图直接依赖 `@langchain/langgraph`。

安装时必须以官方文档和实际 package types 为准，并提交 lockfile。当前仓库使用 Node 22、TypeScript 5.9、ESM 和 Vite library build，新包应遵循相同基线。

### 33.2 构建 externalization

`editor-agent` library build 不应把以下依赖打进产物：

- `@langchain/core`；
- `@langchain/langgraph`；
- `@ek-aiot/2d-editor-core`；
- `zod`（按统一 workspace 策略决定 peer/dependency，但避免重复大包）；
- Node built-ins。

Vue/React editor 构建外部化 `@ek-aiot/2d-editor-agent`。playground 可以 bundling provider adapter，但构建产物中不能出现 API key。

### 33.3 ESM 和浏览器约束

- 不在发布运行时代码中使用 `fs`、`path`、`process.env`；
- 避免依赖 Node-only checkpointer；
- UUID 使用可注入 ID factory，生产可基于 `crypto.randomUUID()`；
- hashing/fingerprint 使用浏览器可用实现；
- 测试环境需要覆盖 Web Crypto/AbortController 差异；
- 所有公开类型通过 package `exports` 暴露，不要求消费者深路径导入。

## 34. 架构决策记录

| ID      | 决策                            | 原因                                      | 放弃方案                             |
| ------- | ------------------------------- | ----------------------------------------- | ------------------------------------ |
| ADR-001 | 新建独立 `editor-agent` 包      | Vue/React 共用行为，core 保持纯编辑器能力 | 把 LangGraph 放入 core；框架各写一套 |
| ADR-002 | 自定义 LangGraph `StateGraph`   | 明确表达澄清、事务、预算和回滚            | 顶层使用默认 `createAgent`           |
| ADR-003 | LLM 语义、算法几何              | 稳定、可测、可重现                        | 模型直接输出坐标和 points            |
| ADR-004 | 高层强类型工具循环              | 可逐步校验和刷新上下文                    | 一次生成大 DSL；任意编辑器 API tool  |
| ADR-005 | 语义 topology 与 geometry 分离  | 设备移动后可重路由                        | 从折线反推连接                       |
| ADR-006 | 所有 mutation 经 CommandManager | 一个 history 和事务事实来源               | Tool 维护第二套 undo/redo            |
| ADR-007 | 澄清后才 begin transaction      | 保证信息不足时画布零变更                  | 先试做再询问                         |
| ADR-008 | 每轮恰好一个工具                | 避免部分批次和不明确回滚                  | 并行执行模型返回的多个工具           |
| ADR-009 | Full Context 先测量再决定       | 简单清晰，同时保留超限逃生口              | 无条件完整；一开始就做复杂 RAG       |
| ADR-010 | 浏览器内存 checkpoint           | 符合无后端 MVP                            | 数据库 durable checkpoint            |
| ADR-011 | Provider 在 playground/宿主边界 | 发布包中立、便于测试                      | Agent 包直接创建 ChatOpenAI          |
| ADR-012 | Desktop 使用中央底部 dock       | 不继续压缩已有左右栏和画布                | 第三个侧栏                           |
| ADR-013 | 删除设备级联语义管道            | 永不产生悬空拓扑                          | 保留失效 connectionData              |
| ADR-014 | 仅复制闭合语义子图              | 保证 paste 后引用完整                     | 自动降级成几何管道而不提示           |

## 35. 主要风险与缓解

| 风险                              | 影响                 | 缓解                                                 |
| --------------------------------- | -------------------- | ---------------------------------------------------- |
| CommandManager 实际契约不足       | Agent 无法保证原子性 | Phase 0 硬门槛；只适配 gateway，不建第二套历史       |
| 浏览器 CORS/SDK 不支持            | 无法调用模型         | 最早做 no-op structured tool spike                   |
| 画布上下文超限                    | 模型失败或成本失控   | 独立 provider、token gate、relevant closure fallback |
| 模型重复 no-op                    | 耗尽时间和 token     | fingerprint、失败预算、one-tool protocol             |
| 取消与 command 竞态               | 留下部分变更         | command 不可分、停止新调用、settle 后 rollback       |
| 手动移动使 topology/geometry 失配 | 管道断开             | 共享 reroute primitive 和 command 内联动             |
| Vue/React 漂移                    | 维护两套行为         | 共享 runtime、共享 catalog、同一 scripted trajectory |
| v1 新字段被旧版保存丢失           | 语义拓扑丢失         | 兼容限制、round-trip fixture，后续评估 schema v2     |
| A\* 在大画布阻塞                  | UI 卡死              | route envelope、visited-cell budget、可选后续 Worker |
| 真实模型结果波动                  | benchmark 不稳定     | 语义断言、固定 revisions、多次运行、记录人工修正     |
| key 泄漏                          | 凭据风险             | 仅内存、无 VITE 常量、构建扫描、开发态标识           |
| rollback 失败被掩盖               | 用户误以为已恢复     | 独立最高级错误状态和恢复后文档校验                   |

## 36. 性能策略

MVP 优先正确性，但所有可能无界的部分必须有预算：

- 上下文构造 p95 < 200 ms；
- 每轮替换完整画布快照，避免历史线性累积；
- 路由限定 envelope 和 visited cells；
- 多条 pipe 路由按稳定顺序串行，先保证事务与结果确定性；
- 物料/节点/端口查找在单次 operation 内构建 Map；
- 只在 command 层重路由受影响 pipe，不全量重算；
- Konva 继续接收最终 points，避免引入 Agent 渲染路径；
- metrics 记录模型、上下文、工具和路由耗时，优化前先测量。

若路由证明会阻塞主线程，再将纯函数移动到 Web Worker。Worker 不是首版前置条件，因为它会增加序列化、取消和事务协调复杂度。

## 37. 发布与兼容检查

发布前确认：

- `editor-core` 不依赖 Agent/LangGraph；
- `editor-agent` 不依赖 Vue/React/Konva/provider SDK；
- Vue/React 不传 agent prop 时行为不变；
- 新文档字段有 codec 和 round-trip 测试；
- 旧文档 fixture 全部通过；
- 三个发布包 public exports 可导入；
- ESM 构建和 `.d.ts` 正常；
- 没有 API key 或真实客户数据进入 git/build；
- benchmark fixture 已匿名化；
- live evidence 记录所用模型和 revisions；
- 用户可以在成功后手动编辑、undo、redo；
- Agent 没有自动发布入口。

## 38. Definition of Done

架构落地完成必须同时满足：

- 完整 CommandManager 已验证，Agent 工具没有旁路 mutation/history；
- `@ek-aiot/2d-editor-agent` 是框架无关 ESM 包；
- 端口、语义 topology、placeholder 可持久化并向后读取旧文档；
- 布局和路由对 benchmark 确定、无重叠、端口锚定、有界失败；
- 歧义在 mutation 前澄清；
- 成功任务提交一个历史项；
- 失败、超时、预算耗尽、取消全部恢复起始文档；
- Vue/React 提供等价 opt-in 面板和 mutation lock；
- full/relevant context 由证据决定；
- 两个 playground 的真实浏览器工具调用通过；
- HVAC benchmark 在规定人工修正范围内达到 10 分钟目标；
- 自动测试、typecheck、lint、format、build 全部通过。

## 39. 端到端示例

### 39.1 用户输入

```text
帮我创建一个中央空调机房，2 台主机、3 台冷冻水泵、
2 台冷却水泵和 2 台冷却塔。主机在中间，冷却塔在上面，
水泵在下面，连接冷冻水和冷却水回路。
```

### 39.2 可观察执行轨迹

以下只展示结构化决策和结果，不展示模型隐藏推理：

```text
1. analyze_requirements -> ready
2. beginTask(agentTaskId)
3. create_devices
   -> success: 9 device IDs
4. refresh context
5. layout_devices
   -> success: 9 affected IDs
6. refresh context
7. connect_devices
   -> success: N pipe IDs
8. refresh context
9. bind_data
   -> success: M bindings, K placeholders
10. refresh context
11. complete_task
12. commitTask(agentTaskId)
13. UI: succeeded, 9 devices / N pipes / K pending bindings
```

若第 7 步发现某个主机物料缺少 `cooling_water_out`：

```text
connect_devices
-> terminal_error: PORT_NOT_FOUND
-> rollbackTask(agentTaskId)
-> verify document equals task start
-> UI: failed, 已回滚，缺少端口 cooling_water_out
```

## 40. 新增能力检查清单

### 40.1 新增一种设备物料

- 稳定 material type；
- 默认视觉尺寸和资源；
- 每个端口稳定 ID；
- port role、medium、direction、anchor；
- anchor 渲染一致性测试；
- deep clone/merge 测试；
- Vue/React 本地化名称；
- Agent context 摘要可见；
- 与允许连接设备的 compatibility 测试。

### 40.2 新增一个 Canvas Tool

- 它是否真需要模型选择，而不是应合并到已有 command；
- `snake_case` 稳定名称；
- strict Zod schema，无任意 patch/坐标；
- 是否对应注册 command；
- closed result status 和稳定错误码；
- mutation 前校验；
- transaction 和 cancel 语义；
- 重复 fingerprint；
- prompt/tool schema revision；
- scripted model 和 rollback 测试；
- Vue/React 无需添加独立业务实现。

### 40.3 新增模型供应商

- LangChain ChatModel 兼容；
- 浏览器 CORS；
- structured output；
- tool calling；
- strict schema 兼容范围；
- AbortSignal；
- token usage；
- 上下文和输出限制；
- provider-specific automatic retry；
- key 只在运行态内存；
- no-op probe 和 benchmark 证据。

## 41. 官方资料

- [LangGraph Graph API](https://docs.langchain.com/oss/javascript/langgraph/graph-api)：State、Node、Edge、StateGraph 和编译模型。
- [LangGraph Interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts)：checkpointer、`thread_id`、`Command({ resume })` 和节点重启规则。
- [LangGraph Persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence)：checkpoint/thread 以及 `MemorySaver` 的内存边界。
- [LangChain Tools](https://docs.langchain.com/oss/javascript/langchain/tools)：结构化工具、Zod schema 和 ToolNode 背景。
- [LangChain `@langchain/core/tools` reference](https://reference.langchain.com/javascript/langchain-core/tools)：框架无关 `tool` API。
- [ChatOpenAI JavaScript integration](https://docs.langchain.com/oss/javascript/integrations/chat/openai)：工具调用、结构化输出和 `configuration` 透传。

实现时必须以当时安装版本的官方文档和 TypeScript 类型为 API 权威，不能只依据本文中的示例签名。
