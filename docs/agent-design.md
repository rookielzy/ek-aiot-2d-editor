# 对话式 Agent 完整设计

状态：MVP 主干已实现，生产化能力待补齐

日期：2026-07-30

最近更新：2026-10-05（Vue 与 React 可选 Agent 工作区统一）

本文将 `GLOSSARY.md` 与 `docs/adr/0001` 至 `0057` 的决策收敛为一份实现基线。ADR 保留决策过程；本文定义当前有效方案。标记为 superseded 的视觉方案不属于 MVP。

## 1. 目标

用户通过多轮自然语言操作 2D 画布，并在同一时间线中看到：

- 用户消息与 Agent 回复；
- DeepSeek V4 Pro 实际返回的原始 `reasoning_content`；
- 执行计划及其版本变化；
- 工具调用、参数摘要、结果和画布影响；
- 确认、停止、失败、重试、断线恢复与本轮撤销状态。

Agent 只能调用结构化领域工具。画布写入最终落到现有 EditorStore actions 或 HeadlessEditor commands，禁止直接操作 Konva、任意 JSON Patch、未知 command 或整文档替换。

## 2. MVP 边界

### 2.1 包含

- Vue 与 React 壳层均在配置 Agent 且处于 `edit + full` 模式时启用；
- 两端属性/Agent 页签与窄屏工作区沿用同一客户端生命周期；草稿和发送状态属于所属实例，切换展示入口不停止回合；
- 文档级多会话：新建、切换、自动标题、重命名、归档、删除和恢复最近会话；
- 多轮上下文、活动回合转向、停止生成和预算续跑；
- 查询、选择、创建、复制、移动、缩放、旋转、文本、基础外观、显隐、层级、对齐、分布和删除；
- 已解析目标上的撤销与重做；
- 背景色、固定画布尺寸、网格配置和吸附开关；
- 视觉管道创建，以及工艺管道拓扑的观察、创建、升级、重连、重路由和复合分支创建；
- 分级自主执行、精确操作提案和大范围修改确认；
- 部分完成、批次级撤销、执行回执、文档提交、断线恢复和需要核对状态；
- DeepSeek V4 Pro 的流式 reasoning、回复和工具调用；
- 可部署的参考 Agent 服务及内存开发适配器。

### 2.2 不包含

- 图片输入、画布截图理解、视觉核验或第二个视觉模型；
- `preview`、`display` 模式中的 Agent；
- 管道专有样式编辑、设备绑定、运行时规则、运行时数据集；
- 文档导入覆盖、重置或模式切换；
- 旧执行批次在后续修改之后的冲突反向应用；
- 多模型切换和除 DeepSeek 外的模型适配器；
- 字段脱敏、敏感数据识别、访问控制、保留期限和完整安全方案。

“生产形态参考服务”表示模块边界、持久化和恢复机制可以部署，不代表完成了生产安全审查。

### 2.3 首个后续增量：Agent 管道创建

- 工具目录版本 3 增加单管道创建工具 `pipes.create`；Agent 协议版本继续为 1；
- 工具接收 2 至 50 个按序世界坐标点和可选名称，忠实创建正交或自由折线，不负责吸附、正交化、避障或自动寻路；
- 连续重复点在执行前清理；清理后不足两个不同点时返回 `failed / invalid_pipe_geometry`，不改变 document revision；
- Agent 可以根据已查询节点的位置创建视觉连接，但不保存管道与设备的拓扑关系，设备移动后管道不跟随；
- 创建使用现有默认管道样式；创建后仍可使用通用节点工具查询、选择、重命名、整体移动、显隐、调整层级、修改基础外观和删除；
- 工具复用现有管道创建 command，并遵守写执行租约、执行批次、执行回执与 Document Commit；成功结果返回新管道 ID，且执行批次位于历史顶部时支持“撤销本轮”；
- 单条创建按影响一个对象自动执行。执行批次内多次单对象创建的累计风险确认属于独立后续问题。

该增量不增加管道拐点或专有样式编辑、批量创建、自动寻路、拓扑连接、设备或数据绑定、运行时规则和流动配置。

### 2.4 第二个后续增量：工艺管道拓扑工具

- 工具目录版本 4 在 envelope 版本 1 上激活两项拓扑观察工具和五项拓扑写工具；
- 模型以端口 ID 和显式路线意图操作 `process-piping` 连接，server-owned fencing 不进入 provider schema；
- 所有写入复用风险评估、审批、执行批次、文档提交、执行回执和重试分类；
- 批次中拓扑操作失败会保留前序已提交效果并投影为部分完成，复合分支内部失败保持原子零效果；
- clarification 只在同一 document revision 上继续，revision 变化后必须重新观察或进入 reconciliation；
- 电气和数据类别写入被结构化拒绝；运行时流向反转不修改设计端点；`pipes.create` 仍不获得隐式拓扑语义。

### 2.5 第三个后续增量：动效只读查询与诊断（Catalog v5）

- 工具目录版本 5 在 envelope 版本 1/2 上新增四项纯只读动效查询工具：`motion.inspect`、`motion.rules.find`、`motion.fields.list`、`motion.templates.list`；不新增任何持久写工具（写入留给后续 `#70`/`#71`）；
- Vue 与 React 双壳共享同一套 `editor-core` 观测辅助函数（`inspectNodeMotionForAgent`、`findMotionRulesForAgent`、`listMotionFieldsForAgent`、`listMotionTemplatesForAgent`），通过 `EditorToolPort.motion` 提供部件、规则、字段、预设/模板引用与有效来源查询；
- `motion.inspect` 与 `motion.fields.list` 遇到重名候选时通过 `needs_clarification` 与临时画布高亮先澄清目标；参数互斥与成对约束在执行前校验并返回 `invalid_motion_query`；
- 诊断原因明确区分缺转速（`missing_speed`）、被覆盖（`rule_overridden`）、已暂停（`playback_paused`）、静态/减少运动、缺部件、条件延迟、授权暂停（`auth_paused`）与原值受限（`value_redacted`），并给出基于实际诊断的修复建议；
- 严格遵守只读与隐私边界：无权读取原值时省略 `value`、`degrees`、`current` 与非恒定 `parameter.value`，仅返回获准状态摘要；连接摘要仅包含 `id`、`name`、`enabled`，不暴露 `credentialRef`、`auth`、`headers` 或 `baseUrl`；纯查询回合不创建执行批次、不申请写执行租约、不调用文档提交，也不下发设备控制指令。

### 2.6 第四个后续增量：单项动效创建、修改与删除（Catalog v6）

- 工具目录版本 6 在 envelope 版本 1/2 上新增四项语义化持久动效写工具：`motion.rotation.set`、`motion.style.upsert`、`motion.preset.apply`、`motion.rule.delete`（保留 Catalog v4/v5 兼容常量与校验器）；
- 四项写工具全部纳入 `PERSISTENT_CANVAS_TOOL_NAMES`，自动复用 server-owned `fencingToken`、写执行租约、执行批次、宿主 `DocumentCommitAdapter`、执行回执与批次撤销；`motion.rule.delete` 默认基础风险为 `approval_required`，必须先经用户批准精确操作提案，目标（含 `ruleId`）或文档 revision 变化即触发 `stale_approval`；
- Vue 与 React 双壳共享 `editor-core` 的 `prepareMotionRotationSetForAgent`、`prepareMotionStyleUpsertForAgent`、`prepareMotionPresetApplyForAgent`、`prepareMotionRuleDeleteForAgent`，严格核对真实部件、数据源连接、设备、字段类型、单位与枚举值，受控计算调用 `calculate()` 校验表达式语法、单位兼容与字面除零，禁止猜测缺项；最终全部落到正式命令与 Schema v6 校验；
- 双壳新增可选 `readOnly` 属性（`editable = mode === "edit" && !readOnly`），并在 `AgentClient`、`EditorToolExecutor` 与壳层 `EditorToolPort` 三层同时强制 `canWrite()` 写守卫：只读编辑与非编辑模式拒绝任何持久写操作（返回 `read_only_mode`），只读查询（如 `motion.inspect`）仍可正常工作且 React 切换 `readOnly` 不重建 `AgentClient`。

### 2.7 第五个后续增量：批量动效适配与自定义预设（Catalog v7）

- 工具目录版本 7 在 envelope 版本 1/2 上新增一项只读批量预检工具 `motion.batch.preview` 及两项持久写工具 `motion.preset.save`、`motion.batch.apply`（保留 Catalog v4/v5/v6 兼容常量与校验器）；
- Vue 与 React 双壳共享 `editor-core` 的 `previewMotionBatchForAgent`、`prepareMotionPresetSaveForAgent`、`prepareMotionBatchApplyForAgent`，直接复用正式 `saveMotionEntry`、`planMotionCopy`、`planMotionEntry` 与原子 `node.motion.copy` 命令：
  - `motion.preset.save` 从已配置节点保存自定义独立预设（`preset`）或共享模板（`template`）到 `canvas.motion.library`；
  - `motion.batch.preview`（纯只读，只读模式下仍可用且不暴露凭证或原始读数）对节点复制、预设/模板批量套用或共享模板发布执行预检，列明兼容项（含各目标适配后的设备输入与模板引用变化）、待修复项（含问题码与修复建议）、局部/跨设备引用及连接列表，以及影响范围与大范围确认门槛；
  - `motion.batch.apply` 仅接受显式已解析的 `targetIds`，混入不兼容目标时整批原子拒绝并诚实披露 `completedTargetIds: []` 与 `incompatibleTargets`；兼容子集通过正式命令原子写入，保留各目标自身设备输入及独立跨设备来源（Q66）；
- `motion.batch.apply` 复用风险策略的两条独立确认门槛（至少 10 个对象，或至少 3 个且占文档对象数至少四分之一）；`AgentClient` 在拒绝、撤回（`stopTurn`/`turn.stopped`）、转向（`steering_message.created`）、目标或参数变更及文档 revision 变化后立即使旧授权失效，绝不误写；多步骤批次中途失败（含宿主文档提交失败自动回滚）诚实报告已完成与未完成项，批次位于历史顶部时可整体撤销。

### 2.8 第六个后续增量：可回放的联动演示与模拟场景（Catalog v8）

- 工具目录版本 8 在 envelope 版本 1/2 上新增一项只读预检工具 `motion.scenario.preview` 及两项持久写工具 `motion.sequence.apply`、`motion.scenario.save`（保留 Catalog v4/v5/v6/v7 兼容常量与校验器）；
- Vue 与 React 双壳共享 `editor-core` 的 `previewMotionScenarioForAgent`、`prepareMotionSequenceApplyForAgent`、`prepareMotionScenarioSaveForAgent`，复用正式 `createApplySequencePlanCommand`（`node.motion.sequence-plan` 原子写入与清除）、`createSaveScenarioCommand`（`canvas.save-scenario`）、`planSequence` 与 `validateEditorDocument`：
  - `motion.scenario.preview`（纯只读，`edit + readOnly` 仍可用，顶层 `arguments` 为对象并由 `plan` 区分 `sequence` / `scenario`）始终返回明确模拟标记 `simulationMarker`（`isSimulated: true`、`source: "artificial_inputs"`、`liveSnapshotIncluded: false`、`deviceControlAllowed: false`）、按时间排序的序列/场景时间线、等待信号清单与确认影响范围，并给出缺失目标、依赖环（含 `cyclePath`）、不可达等待（`finish` 等待 `cycles: 0` 或 `cycles` 越界）、冲突嵌套父组、关键帧/缓动非法、未绑定输入、故障值非空、非单调帧时间戳及同名场景冲突的具体原因与修复提示；
  - `motion.sequence.apply` 与 `motion.scenario.save` 严格禁止写入现场快照（`lookupDevice` 仅读取字段元数据，绝不读取实时 `.value`）与设备控制指令；存在任一阻断问题时整批原子拒绝并披露 `issues`；
- 风险策略在两条独立大范围门槛（至少 10 个对象，或至少 3 个且占文档对象数至少四分之一）之外，对含 `clearTargetIds` 的序列写入及 `overwriteExisting: true` 的场景覆盖升级为 `approval_required`；双壳与 `AgentClient` 复用既有确认门、写执行租约、`tool.receipt`、宿主提交失败回滚及批次撤销，且只读/非编辑模式严格禁写。

### 2.9 第七个后续增量：工程风险只读审计（Catalog v9）

- 工具目录版本 9 在 envelope 版本 1/2 上新增一项纯只读工程审计工具 `motion.audit`（保留 Catalog v4/v5/v6/v7/v8 兼容常量与校验器）；不放开任何发布安全策略，顶层参数 Schema 严格 `additionalProperties: false`（拒绝 `blockWarnings`、`allowUnsafeResources`、`activeRuleBudget`、`autoFix` 等越权参数）；
- Vue 与 React 双壳共享 `editor-core` 的 `auditMotionProjectForAgent`，同时汇总四类真实证据：
  - 全局动效管理器（`listMotionRules`）：规则总数、启用/活动/禁用/待补齐/异常统计与异常行清单；
  - 交付检查（`checkMotionPublish` 默认策略，绝不放开）：覆盖冲突、静态替代缺失、缺失绑定/单位漂移、非法计算/闪烁叠加、编排环路与超时、示意动效、过期保持及活跃规则预算，并透传 fail-closed `canRead` 防止未授权 live 值（如除零）侧信道泄露；
  - 完整工程包预检（`preflightProjectMaterials`、`PROJECT_PACKAGE_LIMIT`、`inspectSvg`、`validFrameAsset`、`validSvgPart` 与底图/连接安全检查）：缺物料/资源（通过 `affectedNodeIds` 定位所有引用节点）、缺部件、未注册自定义效果、模板缺失/版本不匹配、危险 SVG、不安全底图/连接地址及超体积预算（绝不回显原始 URL、凭证或请求头）；
  - 性能证据（实时 `StageHandle.getMotionMetrics()`）：有实测 `frameIntervalMs` 时引用实测帧间隔、更新延迟、画质等级、降级次数与原因；无实测或 `frameIntervalMs` 为 `null` 时明确标为 `evidenceBasis: "estimated"`（`isEstimate: true`、`complianceStatus: "unverified_estimate"`）且不虚报达标；
- 严格遵守只读与脱敏边界：`edit + readOnly` 下仍可执行，不申请写执行租约、不产生执行批次、不调用 `DocumentCommitAdapter`、不修改文档或发布策略；无权读取原值或质量为 `authPaused` 时彻底省略 `value`；用户要求修复时必须另走受控写工具。

## 3. 总体架构

```mermaid
flowchart LR
  U["用户"] --> UI["Agent 面板"]
  UI --> AS["Agent 客户端状态机"]
  AS --> T["AgentTransport"]
  T --> API["Fastify HTTP + SSE"]
  API --> DB["PostgreSQL 事件与投影"]
  API --> Q["pg-boss 回合唤醒任务"]
  Q --> W["Agent Worker"]
  W --> DS["DeepSeekModelAdapter"]
  DS --> M["DeepSeek V4 Pro"]
  W --> DB
  W --> T
  AS --> EX["EditorToolExecutor"]
  EX --> ST["EditorStore actions / HeadlessEditor commands"]
  ST --> C["可序列化 EditorDocument"]
  EX --> HC["宿主 DocumentCommitAdapter"]
  HC --> AS
```

职责边界：

| 模块                      | 负责                                                           | 不负责                                   |
| ------------------------- | -------------------------------------------------------------- | ---------------------------------------- |
| `packages/agent-protocol` | JSON Schema、推导类型、命令与事件契约、能力协商                | Vue、Pinia、Konva、Fastify、数据库、模型 |
| `packages/editor`         | Agent UI、客户端投影、风险策略、工具执行、临时高亮             | 模型凭证、服务端会话持久化               |
| `apps/agent-server`       | HTTP/SSE、会话、事件、上下文投影、worker、DeepSeek、PostgreSQL | 直接修改画布或依赖 Konva                 |
| 宿主                      | `documentRef`、Agent 配置、身份边界、文档持久化                | 编辑器内部状态机                         |

Agent 是显式启用能力。宿主必须提供稳定 `documentRef`、兼容 `AgentTransport`、文档提交适配器和能力声明；否则不显示入口，现有编辑器行为保持不变。
配置缺失或能力不兼容时，编辑器必须向宿主发出结构化集成诊断，但不向最终用户显示不可用入口。

## 4. 产品交互

### 4.1 布局

- 桌面端右侧工作区提供“属性 / Agent”两个视图；Agent 宽度可调整。
- 窄视口使用覆盖式抽屉，不创建固定第四栏。
- 用户消息和 Agent 回复构成主线；每个回合内嵌可展开的执行过程。
- 原始 reasoning 默认以“模型原始推理”区块流式展示；它仅表示供应商 API 返回的内容，不推断或伪造模型未返回的内部状态。
- 计划、工具状态和影响摘要常显；完整参数与完整工具结果按需展开。
- 确认门、错误和恢复操作显示在触发它们的步骤位置。

### 4.2 输入与活动回合

- 空闲时发送消息创建新的 Agent 回合。
- 活动回合中普通发送始终是转向指令：停止当前生成和未开始工具，保留已有结果，在原回合与原执行批次中重新规划。
- 独立意图必须使用“停止并开始新回合”。系统不让模型猜测回合边界。
- 活动、等待确认或等待继续的回合不能在隐藏会话中运行；切换前必须留下或停止。
- 人工画布写入优先：它中止 Agent 未执行部分，保留已完成效果，再应用人工操作。

### 4.3 停止与撤销

- “停止”取消模型生成、未开始工具和待确认提案，不自动撤销已完成效果。
- 已开始的同步画布命令允许原子完成，之后不得启动新命令。
- “撤销本轮”是独立动作，仅当执行批次仍位于历史顶部时可用。
- 删除会话必须先停止其中的活动回合并经过用户显式确认；删除或归档对话记录绝不改变画布。
- 归档会话默认不出现在活动列表中，可从归档视图恢复；删除后的内容保留期限由宿主策略决定。

## 5. 领域状态

### 5.1 聚合关系

```mermaid
flowchart TD
  D["Document Reference"] --> C1["Agent Conversation A"]
  D --> C2["Agent Conversation B"]
  C1 --> T1["Agent Turn"]
  T1 --> B["Execution Batch（可选）"]
  T1 --> P["Execution Plan（可选）"]
  T1 --> CB["Content Blocks"]
  B --> TC["Tool Calls"]
  TC --> AP["Action Proposal（可选）"]
  TC --> R["Execution Receipt"]
  R --> DC["Document Commit"]
```

- 一个文档可以有多个会话。
- 一条新意图创建一个回合；确认、重试、转向和重连续接该回合。
- 一个回合至多产生一个执行批次；纯查询回合没有批次。
- 批次内成功效果立即可见，后续失败不自动回滚。

### 5.2 回合状态

建议持久状态如下：

| 状态                      | 含义                                       |
| ------------------------- | ------------------------------------------ |
| `queued`                  | 已接受意图，等待 worker                    |
| `running`                 | worker 正在生成、规划或推进工具循环        |
| `awaiting_tool_result`    | 等待持有写租约的编辑器执行工具             |
| `awaiting_approval`       | 等待用户对精确提案作答                     |
| `awaiting_clarification`  | 等待用户选择歧义目标                       |
| `awaiting_continue`       | 自主运行预算耗尽，等待继续                 |
| `interrupted`             | 外部 revision 或用户接管中止，等待显式恢复 |
| `completed`               | 意图完成                                   |
| `partially_completed`     | 有已提交效果，但无法继续完成               |
| `stopped`                 | 被用户停止，已有效果保留                   |
| `failed`                  | 未产生需要保留的效果并终止                 |
| `reconciliation_required` | 无法证明某个写工具是否生效，禁止自动继续   |

只有非终态回合能继续。状态转换必须由命令处理器在数据库事务中校验，不能由客户端直接覆盖。

## 6. 事件与命令协议

### 6.1 唯一事实源

服务端追加式 Agent 事件流是会话事实来源。客户端 Pinia 只保存可重建、可丢弃的投影；Konva 实例仍只存在于 canvas 层。

持久事件统一使用原生 JSON Schema 定义：

```ts
type AgentEventEnvelope = {
  protocolVersion: 1;
  eventId: string;
  cursor: string;
  eventType: string;
  documentRef: string;
  conversationId: string;
  turnId?: string;
  batchId?: string;
  occurredAt: string;
  causationId?: string;
  correlationId?: string;
  payload: unknown;
};
```

`cursor` 对客户端是不透明、单调前进的字符串。`eventId` 全局唯一；`causationId` 指向产生该事件的命令或前一事实；`correlationId` 通常等于回合 ID。

### 6.2 持久事件族

| 事件族     | 代表事件                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 会话       | `conversation.created`、`title_updated`、`archived`、`restored`、`deleted`                                                         |
| 用户输入   | `user_message.created`、`steering_message.created`                                                                                 |
| 回合       | `turn.queued`、`started`、`waiting`、`resumed`、`completed`、`partially_completed`、`stopped`、`failed`、`reconciliation_required` |
| 内容       | `content_block.started`、`content_block.completed`                                                                                 |
| 计划       | `plan.created`、`plan.updated`、`plan.step_updated`                                                                                |
| 工具       | `tool_call.requested`、`authorized`、`execution_started`、`completed`、`failed`                                                    |
| 确认       | `approval.requested`、`approved`、`rejected`、`expired`                                                                            |
| 批次       | `batch.started`、`effect_committed`、`closed`、`undo_invalidated`、`undone`                                                        |
| 文档与租约 | `document.revision_observed`、`external_revision_detected`、`write_lease.acquired`、`lost`、`released`                             |

每种 `eventType` 都对应一个封闭 payload Schema。协议包从 Schema 推导 TypeScript 判别联合；未知关键事件或不兼容协议版本使能力协商失败，不能静默忽略。

### 6.3 流式增量

reasoning 与回复的 token 增量不是长期会话事实。SSE 订阅返回三类条目：

- `AgentEvent`：持久事件，推进 `cursor`；
- `ContentDelta`：仅用于实时显示，包含 `blockId`、`attemptId`、`offset` 和文本，不推进持久游标；
- `ActiveContentSnapshot`：重连进行中回合时返回当前已组装文本和下一个 offset。

一段输出结束后追加 `content_block.completed`，持久化完整原文、类型、模型、attempt 和时间范围。已结束回合可以丢弃细粒度增量。重连时先重放持久事件，再发送活动块快照，最后接续实时增量。

### 6.4 客户端命令

命令包含稳定 `commandId`，服务端按 ID 去重。基线命令包括：

- 会话：创建、重命名、归档、恢复、删除；
- 回合：开始、转向、停止、预算继续、外部 revision 后恢复；
- 确认：批准或拒绝指定 `proposalId`；
- 工具：接受执行请求、提交结果或既有执行回执；
- 历史：撤销已解析且仍在顶部的执行批次；
- 租约：申请、续租、释放和显式接管。

参考 HTTP 适配器可以使用统一命令端点，命令响应只表示已接受、重复或拒绝；业务结果仍从事件流到达。

## 7. SSE 断线恢复

- 客户端保存最后应用的持久 `cursor`。
- 重连使用 `afterCursor`；服务端先从 PostgreSQL 补发所有后续事件，再进入实时订阅。
- SSE `id` 使用最近持久 cursor；增量帧不创建新的持久 cursor。
- 通知只负责唤醒订阅，PostgreSQL 查询负责补漏，因此实例重启或通知丢失不会丢事件。
- 进行中的内容通过 `ActiveContentSnapshot` 恢复，客户端按 offset 去重。
- 重复事件按 `eventId` 去重，重复工具请求按 `toolCallId` 返回原执行回执。

参考传输使用 HTTP + SSE，但 `AgentTransport` 只公开“发送命令”和“按游标订阅”能力，宿主可以替换为 WebSocket。

## 8. 模型循环与上下文

### 8.1 DeepSeek 适配器

`DeepSeekModelAdapter` 使用 Node.js 原生 `fetch`，负责：

- DeepSeek V4 Pro 请求和 SSE 分帧；
- 分离 `reasoning_content`、`content` 和 tool call 增量；
- 通过 `AbortSignal` 中断生成；
- 超时、限流、传输错误和协议错误分类；
- 将工具调用前的完整 `reasoning_content` 原样带入后续模型请求。

活动工具循环中，DeepSeek 要求的 reasoning 必须完整回传。跨已完成回合构建上下文时，历史原始 reasoning 默认不回灌。

### 8.2 上下文投影

每次模型调用只包含：

1. 系统约束、工具目录和风险边界；
2. 滚动会话摘要；
3. 近期用户消息与 Agent 回复；
4. 与当前意图相关的持久事实；
5. 最新工作区摘要和 document revision；
6. 当前活动工具循环所必需的 reasoning、tool calls 与 tool results。

完整事件、旧原始 reasoning 和冗长工具结果不默认重放。Agent 可以通过受限历史查询取得必要事实。

工作区摘要是大小受限的结构化概览；具体节点通过查询工具按 ID、名称、类型、空间范围或当前选择分页读取。MVP 的字段投影用于控制上下文大小，不承诺脱敏。

### 8.3 自主运行预算

一个回合默认最多：

- 24 次模型继续生成；
- 60 次工具调用；
- 10 分钟累计运行时间。

任一额度耗尽后进入 `awaiting_continue`。用户继续仍属于原回合和执行批次，但获得新预算。宿主可以收紧默认值。

## 9. 工具系统

### 9.1 工具分层

工具目录分为三类：

1. 观察工具：查询工作区、节点、选择、物料、画布设置和历史摘要；
2. 编排工具：创建或更新公开执行计划；
3. 画布工具：通过 EditorStore actions 或 HeadlessEditor commands 修改文档。

当前语义目录（MVP 基线加已确认后续增量）：

| 类别       | 工具能力                                       |
| ---------- | ---------------------------------------------- |
| 工作区     | 获取摘要、读取画布设置、查询节点、读取节点详情 |
| 选择与物料 | 读取/设置选择、列出可创建物料                  |
| 创建与复制 | 创建节点、复制已解析节点                       |
| 管道       | 根据按序世界坐标点创建一条视觉管道             |
| 几何       | 移动、缩放、旋转、对齐、等距分布               |
| 内容与样式 | 修改文本、基础填充/描边/透明度、显隐           |
| 层级       | 前移、后移、置顶、置底或设置合法层级           |
| 删除       | 删除已解析节点集合                             |
| 画布       | 修改背景、固定尺寸、网格和吸附                 |
| 历史       | 查询历史摘要、撤销/重做已解析目标              |
| 计划       | 替换计划、更新步骤状态                         |

管道创建使用独立的 `pipes.create`，不把 `pipe_path` 伪装为普通物料节点。其他最终工具名可以在协议实现时确定，但参数必须保持语义化，禁止退化为通用属性 patch。

### 9.2 目标解析

- 读工具可以接收模糊名称、类型与空间条件。
- 作用于现有节点的写工具只接受稳定节点 ID 和解析时的 document revision；创建工具接受语义化创建参数和 document revision。
- 当前选择、用户给出的 ID 或唯一精确匹配可以直接解析。
- 多个合理候选时返回目标澄清，不按模型置信度猜测。
- 澄清使用独立临时高亮层和编号，不改变文档或用户 selection。
- 停止、失败、完成、切换会话或关闭 Agent 面板时清除临时高亮。

### 9.3 风险策略

模型只提出工具调用，不能自行降低风险。客户端根据工具基础风险、目标数量、文档占比和参数确定：自动执行、要求确认或拒绝。

始终确认的能力包括删除；未来若开放重置、导入覆盖、绑定和数据集，也必须确认。普通操作满足以下任一条件时升级为大范围修改：

- 预计影响至少 10 个对象；
- 预计影响至少 3 个对象且达到文档对象数的 25%。

新建对象计入数量。确认授权绑定 `proposalId`、规范化工具参数、目标 ID 集合和 document revision；任何一项变化都使授权失效。

### 9.4 工具结果

工具执行结果应显式区分：

- `changed`：产生并提交了文档变化；
- `noop`：请求合法但没有变化；
- `failed`：确定没有产生持久效果；
- `rejected`：风险、权限或前置条件不允许；
- `revision_conflict`：目标解析后的 revision 已过期；
- `needs_clarification`：目标不唯一；
- `reconciliation_required`：无法证明是否产生效果。

## 10. 画布执行与文档提交

```mermaid
sequenceDiagram
  participant W as "Agent Worker"
  participant S as "Agent 服务"
  participant E as "编辑器客户端"
  participant H as "HeadlessEditor / Store"
  participant P as "宿主文档持久化"

  W->>S: "追加 tool_call.requested"
  S-->>E: "SSE 工具请求"
  E->>E: "校验 Schema、revision 与风险"
  alt "需要确认"
    E->>S: "提交精确操作提案"
    S-->>E: "approval.requested"
    E->>S: "用户批准 proposalId"
    S-->>E: "tool_call.authorized"
  end
  E->>H: "执行 action / command"
  H-->>E: "changed / noop / failed"
  alt "changed"
    E->>P: "提交 toolCallId、batch、revision 和文档"
    P-->>E: "Document Commit"
  end
  E->>S: "提交 Execution Receipt"
  S->>W: "重新唤醒原回合"
```

写工具只有取得宿主 `Document Commit` 后才算成功。客户端可以乐观展示命令效果，但下一工具必须等待提交确认。保存失败时恢复到最后一个宿主确认状态，并按已有成功效果决定 `failed` 或 `partially_completed`。

每个写工具使用稳定内部 `toolCallId`，它不能直接依赖模型供应商生成的 tool call ID。服务端在收到完整且通过 Schema 校验的规范化调用后生成一次 ID，并在向客户端分发前持久化；后续重投始终复用该 ID，模型重试产生的不同调用则获得新 ID。执行回执至少记录参数摘要、前后 revision、batchId、结果和提交身份。

## 11. 执行批次与历史

现有命令历史需要增加批次元数据，但仍保持每条命令可单独撤销：

- Agent 回合首次成功写入时创建 `batchId`；
- 每个 Agent 命令历史条目标记该 `batchId`；
- 批次关闭时记录历史起止位置和结果；
- 只有该批次仍覆盖历史顶部时显示“一键撤销本轮”；
- 后续人工或 Agent 写入使旧入口失效；
- Agent 的自然语言 undo/redo 必须先读取历史摘要并携带已解析历史目标。

第一版不保存可跨后续修改反向应用的字段级补丁，也不使用旧文档快照覆盖新工作。

## 12. Worker 执行模型

HTTP 命令不直接持有完整 Agent 循环。命令在同一数据库事务中追加事实并创建 `pg-boss` 回合唤醒任务。

Worker 每次领取任务后：

1. 重新读取回合投影和最新事件；
2. 检查是否终态、是否已停止以及预算；
3. 取得该回合的执行权；
4. 推进模型循环，直到完成或遇到外部等待点；
5. 持久化新状态后结束当前任务。

外部等待点包括工具结果、用户确认、目标澄清、预算继续、外部 revision 后恢复和写租约。对应命令到达后再创建新的唤醒任务。这样等待用户时不会长期占用 worker。

停止命令先持久化停止意图，再通知正在运行的 worker 触发 `AbortController`；即使即时通知丢失，worker 在下一边界重新读取状态后也不得继续启动工具。

## 13. 持久化设计

PostgreSQL 保存权威事件和可重建投影。建议的逻辑表如下：

| 表                         | 用途与关键约束                                              |
| -------------------------- | ----------------------------------------------------------- |
| `agent_conversations`      | 文档会话投影；索引 `document_ref`，保存标题和归档/删除状态  |
| `agent_turns`              | 回合状态、预算、当前等待原因；每个新意图一行                |
| `agent_events`             | 追加事实；全局唯一 `event_id` 和单调 cursor                 |
| `agent_content_blocks`     | 完整 reasoning/reply 文本与活动块快照                       |
| `agent_execution_batches`  | 批次结果、history tip 可撤销状态                            |
| `agent_tool_calls`         | 规范化工具请求、预期 revision、当前状态                     |
| `agent_execution_receipts` | 唯一 `(document_ref, tool_call_id)`，保证重复请求不重复生效 |
| `agent_approval_proposals` | 精确参数、目标集合、revision、用户决定与失效原因            |
| `agent_write_leases`       | 每个 `document_ref` 最多一个有效 Agent 写租约               |
| `agent_context_summaries`  | 版本化滚动摘要及其覆盖 cursor                               |

事件追加、相关投影更新和回合唤醒任务创建必须处于同一 PostgreSQL 事务，避免“事实已写但 worker 未唤醒”或相反情况。Kysely 负责类型安全查询；唯一约束、事务隔离和锁定义正确性。

删除会话时不删除画布效果。服务端可按宿主策略清理内容，但在去重有效期内保留最小墓碑和执行回执。

## 14. 写租约与并发

- 同一 `documentRef` 同时只有一个编辑器实例能执行 Agent 写工具。
- 其他会话可查看历史和执行纯查询。
- 租约包含 owner、fencing token、过期时间和续租时间；客户端提交写回执时必须携带当前 token。
- 接管必须显式发生，并终止旧写回合；过期 owner 的迟到回执被拒绝。
- 模型规划可以在无租约时进行，但到写工具边界必须等待有效租约。
- 任意非本批次产生的 document revision 都中止未执行工具、使提案失效，并要求用户显式选择“基于最新画布继续”。

## 15. 失败与恢复矩阵

| 故障                         | 处理                                                 |
| ---------------------------- | ---------------------------------------------------- |
| 模型限流、临时网络失败       | 受限退避重试，公开显示 attempt                       |
| 模型流中断且尚无完整工具调用 | 关闭当前 attempt 内容块，使用新 attempt 重试         |
| 只读工具临时失败             | 受限重试                                             |
| 参数校验或领域约束失败       | 不原样重试；修正计划或请求用户输入                   |
| 权限拒绝                     | 不自动重试；等待宿主恢复权限或用户采取明确操作       |
| document revision 冲突       | 停止写入，重新观察或显式恢复                         |
| 写工具缺少回执               | 只重投相同 `toolCallId`，请求既有回执                |
| 无法判断写工具是否生效       | 进入 `reconciliation_required`                       |
| 宿主文档保存失败             | 恢复最后确认文档，批次失败或部分完成                 |
| 浏览器断线                   | 服务端保留等待状态；重连后按 cursor 补发并恢复活动块 |
| API/worker 进程崩溃          | pg-boss 重新唤醒；从持久状态继续，不依赖进程内会话   |
| 用户手动修改画布             | Agent 中止未执行部分，已有结果保留，用户取得控制权   |
| 用户停止                     | 取消未来工作，已有结果保留，可另行撤销批次           |

## 16. 技术栈

| 领域     | 选择                                                         |
| -------- | ------------------------------------------------------------ |
| Runtime  | TypeScript、Node.js 22.12+、ESM、pnpm workspace              |
| HTTP     | Fastify                                                      |
| 实时传输 | HTTP 命令 + SSE 事件流                                       |
| 协议     | 原生 JSON Schema + `json-schema-to-ts`                       |
| 模型     | DeepSeek V4 Pro，专用原生 `fetch` 适配器                     |
| 数据库   | PostgreSQL 13+                                               |
| 数据访问 | Kysely + `pg`                                                |
| 后台任务 | pg-boss，共用 PostgreSQL                                     |
| 前端     | 现有 Vue、Pinia、Tailwind 与 EditorStore/HeadlessEditor 边界 |
| 测试     | Vitest + Testcontainers PostgreSQL                           |

## 17. 测试与验收

测试分层：

- 协议：所有 JSON Schema 示例、无效载荷、版本和判别联合；
- 领域：回合状态机、预算、风险、确认失效、错误分类；
- 模型：假的 DeepSeek 流覆盖 reasoning、回复、工具增量、400 回传约束和停止；
- 工具：每个语义工具映射到 action/command，保证不直接访问 Konva；
- 数据库：事件顺序、唯一回执、事务原子性、租约竞争与 fencing token；
- 传输：HTTP 命令去重、SSE 补发、活动块快照和重复事件；
- worker：进程中断、重复任务、等待点退出和恢复；
- 编辑器：Agent 未配置时行为不变，临时高亮不影响 selection；
- 真实 API smoke：使用显式凭证验证 DeepSeek reasoning、工具循环和中断，不进入默认 CI。

Testcontainers 必须固定 PostgreSQL 镜像版本；数据库、传输和 worker 容器测试属于 CI 必过层，不能由内存测试替代。Agent 配置缺失、能力不兼容以及所有临时高亮清理触发条件都需要集成测试。

MVP 必须端到端通过以下场景：

1. 查询和选择唯一节点；
2. 创建素材并移动、缩放；
3. 多节点对齐与分布；
4. 修改文本、基础外观、层级和画布设置；
5. 多候选目标高亮澄清；
6. 删除和大范围修改经过精确确认；
7. 用户停止后保留已完成效果；
8. 活动回合转向并重新规划；
9. 中途失败形成部分完成，可在历史顶部撤销本轮；
10. 断线重连后事件完整且写入不重复；
11. 刷新后恢复会话、reasoning、计划与工具轨迹；
12. 宿主保存失败时恢复最后确认状态，未配置 Agent 时编辑器不变。
13. Agent 以真实管道节点创建正交和自由折线，错误几何不改变文档，成功创建归入本轮执行批次并可在历史顶部撤销。

## 18. 建议实现顺序

1. 建立 `packages/agent-protocol`，完成 Schema、类型、能力协商与协议测试。
2. 为命令历史补充执行批次元数据，并实现语义工具执行器与假传输端到端测试。
3. 在 `packages/editor` 实现 Agent 状态投影、统一时间线、停止/确认/澄清和临时高亮。
4. 建立 `apps/agent-server` 的事件仓储、Fastify 命令/SSE、Kysely 迁移和内存适配器。
5. 接入 pg-boss worker、上下文投影与假的模型适配器，先通过恢复场景。
6. 接入 DeepSeek V4 Pro，验证 reasoning 回传、工具循环和 AbortSignal。
7. 接入宿主 DocumentCommitAdapter、执行回执、写租约和需要核对状态。
8. 用 Testcontainers 和端到端场景完成并发、断线与崩溃恢复验收。

## 19. 延后决策

以下内容不阻塞 MVP，但在正式外部部署前必须另行设计：

- 身份认证、授权、多租户隔离、脱敏和数据保留；
- 日志、指标、追踪、告警、容量和灾难恢复目标；
- 视觉模型、截图协议与图像保留；
- 管道专有样式编辑、批量拓扑改写、通用避障策略、绑定、运行时数据与显示态问答；
- 多模型能力协商和 provider fallback；
- 非历史顶部批次的冲突感知反向应用。
