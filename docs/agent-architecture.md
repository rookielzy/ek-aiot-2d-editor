# 对话式 AI Agent 架构介绍

本文面向第一次接触本项目 Agent 系统的开发者，说明当前实现的模块边界、核心数据流和可靠性机制。更完整的产品行为与设计约束见[《对话式 Agent 完整设计》](./agent-design.md)，宿主接入方式见[《集成指南》](./integration.md#10-对话式-agent-集成)。完整设计是实现基线，实际协议与能力以当前源码为准。

> 本文中的 AI Agent 指编辑器产品内的对话式 Agent 运行时，不是 `.agents/skills/` 下用于开发仓库的工程 Agent 工作流。

## 1. 一句话架构

系统将一次自然语言编辑拆成三个权责域：

- **Agent 服务端**负责会话事实、模型循环、计划和工具请求；
- **编辑器客户端**负责解析风险并通过公开编辑命令执行画布工具；
- **宿主应用**负责文档身份、持久化、用户身份和部署安全边界。

三者通过 `packages/agent-protocol` 中的原生 JSON Schema 契约通信。模型不直接接触 Konva，不持有文档写权限，也不能通过任意 JSON Patch 或整文档替换绕过编辑器领域命令。

## 2. 总体结构

```mermaid
flowchart LR
  User["用户"] --> UI["AgentWorkspace"]

  subgraph Editor["packages/editor / packages/editor-react"]
    UI --> Binding["EditorAgentRuntime\nVue / React 响应式绑定"]
    Binding --> Adapter["Vue / React EditorToolPort 适配器"]
    Adapter --> Store["EditorStore / EditorController / HeadlessEditor"]
    Store --> Document["EditorDocument"]
  end

  subgraph ClientCore["packages/editor-agent"]
    Client["AgentClient\n事件投影、恢复与执行协调"] --> Risk["RiskPolicy\n风险与确认门"]
    Client --> Executor["EditorToolExecutor\n工具目录 v3"]
  end

  Binding <--> Client
  Executor --> Adapter
  Client <--> Transport["AgentTransport"]

  subgraph Server["apps/agent-server"]
    Transport <--> API["Fastify\nHTTP 命令 + SSE"]
    API <--> PG["PostgreSQL\n事件与投影"]
    API --> Queue["pg-boss\n回合唤醒任务"]
    Queue --> Worker["TurnWorker"]
    Worker <--> Context["Model Context Projection"]
    Context <--> PG
    Worker <--> Model["DeepSeekModelAdapter"]
  end

  Model <--> DeepSeek["DeepSeek V4 Pro"]
  Client --> Commit["DocumentCommitAdapter"]
  Commit --> Host["宿主文档持久化"]
  Host --> Client
```

这套结构最重要的边界是：**服务端可以决定请求什么工具，但只有当前编辑器实例能够执行画布写入；编辑器可以产生本地变化，但只有宿主确认文档提交后，该工具才算成功。**

## 3. 模块职责

| 模块                      | 主要职责                                                                                     | 明确不负责                                               |
| ------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `packages/agent-protocol` | 协议与工具目录版本、JSON Schema、TypeScript 推导类型、运行时校验、`AgentTransport` 接口      | UI、数据库、模型调用和具体网络实现                       |
| `packages/editor-agent`   | 客户端事件投影、风险策略、恢复、执行协调、共享工具执行器、plain snapshot 与订阅              | Vue、Pinia、React、Konva 和具体画布命令                  |
| `packages/editor`         | Vue Agent 面板、响应式绑定、目标高亮和基于编辑器命令的 `EditorToolPort` 适配器               | Agent 状态机、工具目录分派、模型凭证、服务端持久化和身份 |
| `apps/agent-server`       | 命令处理、事件流、会话与回合状态机、上下文投影、worker、DeepSeek 适配、PostgreSQL 持久化     | 直接操作画布、依赖 Konva、替宿主持久化 `EditorDocument`  |
| `apps/playground`         | Fake Transport、参考 HTTP/SSE Transport、本地集成演示                                        | 可复用的生产宿主 SDK                                     |
| 宿主应用                  | 稳定 `documentRef`、Transport、服务端能力、`DocumentCommitAdapter`、诊断接收、身份与安全策略 | 编辑器内部 Agent 状态机                                  |

### 3.1 协议层

`@ek-aiot/agent-protocol` 是跨进程契约的唯一事实源。当前 Agent 协议版本为 `1`，工具目录版本为 `4`。包内 Schema 同时用于：

- 校验客户端命令、服务端事件和流式条目；
- 推导 TypeScript 判别联合；
- 描述提供给模型的结构化工具；
- 在能力协商时阻止不兼容的客户端和服务端连接。

协议将通信分为三类：

- **Command**：客户端发往服务端的意图，使用稳定 `commandId` 去重；
- **AgentEvent**：服务端追加的持久事实，使用 `eventId` 去重并通过单调 `cursor` 恢复；
- **ContentDelta / ActiveContentSnapshot**：reasoning 与回复的实时增量和重连快照，不改变持久事件游标。

实际事件名、命令名和工具参数应以 [`packages/agent-protocol/src/schemas.ts`](../packages/agent-protocol/src/schemas.ts) 为准。

### 3.2 编辑器客户端

`EditorShell` 只在 `mode="edit"`、`layout="full"` 且宿主 Agent 配置完整时显示 Agent 工作区。缺少配置或协议不兼容时，入口保持隐藏，并通过结构化诊断通知宿主，不影响原有编辑能力。

客户端内部有三个边界：

1. `@ek-aiot/2d-editor-agent` 的 `AgentClient` 订阅事件流，通过 plain snapshot 与 subscription 契约公开会话、活动回合、时间线、计划、确认、澄清、预算和租约投影；共享风险策略、恢复和执行协调也位于此包；
2. Vue 的 `EditorAgentRuntime` 将共享客户端快照投影为只读 ref，React 的 `ReactAgentRuntime` 创建客户端并由工作区订阅 plain snapshot；两端均把启停与组件生命周期连接起来；
3. 共享 `EditorToolExecutor` 依赖框架无关的 `EditorToolPort` 执行工具目录版本 4，包括视觉管道和工艺管道拓扑读写；Vue 适配器只把端口快照和 targeted commands 映射到 `EditorStore` 或 `HeadlessEditor` 的公开能力。

Agent 临时高亮属于独立覆盖层，不进入 `EditorDocument`，也不改变用户 selection。所有持久画布状态仍遵守现有编辑器边界：Pinia 只保存可序列化 JSON，Konva 实例只存在于 canvas 层。

### 3.3 Agent 服务端

参考服务由四部分组成：

- **Fastify API**：`POST /v1/commands` 接收命令，`GET /v1/events` 通过 SSE 重放并跟随事件，`GET /v1/capabilities` 返回能力；
- **Application 层**：在 PostgreSQL 事务中校验状态转换、更新投影、追加事件并发布回合唤醒任务；
- **Turn Worker**：重新读取权威状态，推进模型循环，遇到工具结果、确认、澄清、预算或租约等外部等待点便退出；
- **Model Adapter**：把 DeepSeek 流式响应转换为 reasoning、回复和工具调用增量，并负责中断与错误分类。

HTTP 请求不会长期占有一次完整 Agent 循环。`pg-boss` 任务只携带 `turnId`，worker 每次醒来都从 PostgreSQL 重读状态，因此任务重复投递或进程重启不会依赖旧的内存会话。

## 4. 核心领域模型

```mermaid
flowchart TD
  DocumentRef["Document Reference"] --> Conversation["Agent Conversation"]
  Conversation --> Turn["Agent Turn"]
  Turn --> Plan["Execution Plan（可选）"]
  Turn --> Blocks["Content Blocks"]
  Turn --> Batch["Execution Batch（写回合可选）"]
  Batch --> ToolCall["Tool Call"]
  ToolCall --> Proposal["Action Proposal（可选）"]
  ToolCall --> Receipt["Execution Receipt"]
  Receipt --> Commit["Document Commit"]
```

- **Document Reference**：宿主提供的稳定文档身份，不进入导出的画布 JSON；
- **Agent Conversation**：同一文档下可命名、切换、归档的多轮会话；
- **Agent Turn**：由一条新用户意图发起，确认、重试、转向和断线恢复仍续接同一回合；
- **Execution Batch**：一个写回合产生的画布操作集合，已成功效果立即保留；
- **Execution Receipt**：证明某个 `toolCallId` 已经产生或确定没有产生效果；
- **Document Commit**：宿主已经持久保存该画布变化的确认。

术语的完整定义见根目录 [`GLOSSARY.md`](../GLOSSARY.md)。

## 5. 一次 Agent 回合如何运行

### 5.1 启动与同步

1. 宿主向 `EditorShell` 注入 `documentRef`、Transport、服务端能力、Document Commit 适配器和诊断处理器；
2. 客户端协商协议版本、工具目录版本和 `rawReasoning` 能力；
3. 客户端使用上次持久 `cursor` 订阅事件；
4. 服务端先补发 PostgreSQL 中缺失的事件，再发送活动内容快照，最后进入实时增量；
5. 客户端仅保存可重建投影，服务端事件流始终是会话事实源。

### 5.2 生成与工具循环

```mermaid
sequenceDiagram
  participant U as 用户
  participant E as 编辑器 Runtime
  participant S as Agent 服务
  participant W as Turn Worker
  participant M as 模型

  U->>E: 发送自然语言意图
  E->>S: turn.start(commandId)
  S->>S: 事务写事件与投影
  S->>W: 发布 turnId 唤醒任务
  W->>S: 重读回合与上下文投影
  W->>M: 系统约束 + 有限上下文 + 工具目录
  M-->>W: reasoning / reply / tool call
  W->>S: 持久化内容或 tool_call.requested
  S-->>E: SSE 事件与增量
```

模型上下文不是完整事件回放，而是一个有大小上限的投影：系统约束、滚动摘要、近期消息、相关事实、工作区摘要、当前 revision，以及活动工具循环所需的 reasoning 和工具结果。需要具体对象时，模型必须调用只读工具查询。

默认自主运行预算为 24 次模型继续、60 次工具调用和 10 分钟累计运行时间。耗尽后回合进入等待继续状态，而不是无界运行。

### 5.3 画布写入

```mermaid
sequenceDiagram
  participant W as Turn Worker
  participant E as 编辑器客户端
  participant R as RiskPolicy
  participant X as EditorToolExecutor
  participant H as 宿主持久化
  participant S as Agent 服务

  W->>E: tool_call.requested(toolCallId, expectedRevision)
  E->>R: 校验目标、revision 与影响范围
  alt 需要确认
    E->>S: 提交精确 Action Proposal
    S-->>E: 等待用户批准
  end
  E->>X: 执行语义化 action / command
  X-->>E: changed / noop / failed / conflict ...
  alt changed
    E->>H: commitAgentDocument(...)
    H-->>E: commitId + revision
  end
  E->>S: 提交 Execution Receipt
  S->>W: 重新唤醒同一回合
```

写工具只接受稳定节点 ID 和解析时的 document revision。多个候选目标会进入目标澄清，不允许模型按置信度猜测。删除始终需要确认；普通操作影响至少 10 个对象，或影响至少 3 个且达到文档对象数 25% 时，也升级为大范围修改确认。

## 6. 一致性与安全机制

系统不是用一个大事务覆盖模型、浏览器和宿主存储，而是用多层身份与状态校验建立可恢复的一致性：

| 机制                       | 解决的问题                                            |
| -------------------------- | ----------------------------------------------------- |
| `commandId`                | 客户端重试命令时服务端不重复接受意图                  |
| `eventId` + `cursor`       | SSE 重连、重复帧和跨进程补发                          |
| 内部 `toolCallId`          | 模型重试或工具请求重投时不重复修改画布                |
| `expectedRevision`         | 目标解析后画布已变化时阻止过期写入                    |
| 写执行租约 + fencing token | 同一文档只允许一个编辑器实例执行 Agent 写工具         |
| Action Proposal            | 用户授权精确绑定参数、目标集合与 revision，变化即失效 |
| Execution Receipt          | 证明工具已经执行或确定未产生效果                      |
| Document Commit            | 只有宿主持久化成功后，写工具才被视为成功              |
| Execution Batch            | 保留部分完成效果，并在历史顶部提供整批撤销            |

如果系统无法证明写工具是否已经产生持久效果，回合进入 `reconciliation_required`，禁止自动重试。宿主保存失败时，客户端恢复到最后一个宿主确认的文档状态；若此前已有成功操作，则回合表现为部分完成，而不是假装原子回滚整个回合。

## 7. 工具目录

当前工具目录包含三类能力：

- **观察工具**：工作区摘要、画布设置、节点查询与详情、selection、物料和历史摘要；
- **计划工具**：替换公开执行计划、更新步骤状态；
- **画布工具**：selection、节点创建/复制/移动/变换/样式/显隐/层级/对齐/分布/删除、画布设置、历史撤销重做，以及 `pipes.create`。

`pipes.create` 接收 2 至 50 个按序世界坐标点，创建视觉管道节点。它不负责自动寻路、设备拓扑、绑定或设备移动后的跟随。

工具是稳定的领域能力，不是底层 Store action 的一一暴露。新增工具时应先扩展协议 Schema，再实现编辑器执行映射、风险策略、服务端工具目录和分层测试。

## 8. 当前实现边界

截至 2026-10-05，协议包、共享 Agent 客户端核心、Vue 与 React Agent UI 及响应式绑定、语义工具执行器、风险/确认/澄清、写租约、执行回执、PostgreSQL 事件与投影、pg-boss worker、HTTP/SSE 参考传输、Fake Model 和 DeepSeek 适配器均已在仓库中落地并有测试覆盖。

以下仍属于明确边界或后续工作：

- Vue `EditorShell` 与 React `ReactEditorShell` 均在配置 Agent 且处于 `edit + full` 模式时启用；`preview` 和 `display` 不提供 Agent UI；
- 参考服务尚未提供认证、授权、多租户隔离、字段脱敏、保留策略和完整生产安全方案；
- 日志、指标、追踪、告警、容量与灾难恢复目标尚未形成生产实现；
- 当前参考 SSE 服务通过轮询 PostgreSQL 跟随事件，持久 cursor 仍负责补漏和恢复；
- 不支持图片输入、画布截图理解、视觉核验、多模型切换，以及绑定、运行时规则或数据集编辑；
- `AgentTransport` 是宿主接口，仓库中的 HTTP/SSE Transport 位于 playground，尚不是独立的生产客户端包。

因此，`apps/agent-server` 应被视为**可部署的参考服务**，而不是已经完成生产安全审查的托管平台。

## 9. 代码导航

| 关注点                 | 入口                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 协议 Schema 与工具目录 | [`packages/agent-protocol/src/schemas.ts`](../packages/agent-protocol/src/schemas.ts)                                           |
| 协议校验               | [`packages/agent-protocol/src/validation.ts`](../packages/agent-protocol/src/validation.ts)                                     |
| Transport 接口         | [`packages/agent-protocol/src/transport.ts`](../packages/agent-protocol/src/transport.ts)                                       |
| 共享客户端核心         | [`packages/editor-agent/src/client.ts`](../packages/editor-agent/src/client.ts)                                                 |
| 共享客户端配置         | [`packages/editor-agent/src/config.ts`](../packages/editor-agent/src/config.ts)                                                 |
| 共享风险策略           | [`packages/editor-agent/src/risk-policy.ts`](../packages/editor-agent/src/risk-policy.ts)                                       |
| Vue Agent 配置绑定     | [`packages/editor/src/app/agent/editorAgentConfig.ts`](../packages/editor/src/app/agent/editorAgentConfig.ts)                   |
| Vue 响应式绑定         | [`packages/editor/src/app/agent/editorAgentRuntime.ts`](../packages/editor/src/app/agent/editorAgentRuntime.ts)                 |
| 画布工具执行器         | [`packages/editor/src/app/agent/editorToolExecutor.ts`](../packages/editor/src/app/agent/editorToolExecutor.ts)                 |
| Vue Agent UI           | [`packages/editor/src/app/components/agent/AgentWorkspace.vue`](../packages/editor/src/app/components/agent/AgentWorkspace.vue) |
| 服务端入口             | [`apps/agent-server/src/main.ts`](../apps/agent-server/src/main.ts)                                                             |
| 命令与状态机           | [`apps/agent-server/src/application.ts`](../apps/agent-server/src/application.ts)                                               |
| HTTP/SSE               | [`apps/agent-server/src/server.ts`](../apps/agent-server/src/server.ts)                                                         |
| Worker                 | [`apps/agent-server/src/turn-worker.ts`](../apps/agent-server/src/turn-worker.ts)                                               |
| 模型上下文投影         | [`apps/agent-server/src/model-context.ts`](../apps/agent-server/src/model-context.ts)                                           |
| DeepSeek 适配器        | [`apps/agent-server/src/deepseek-model.ts`](../apps/agent-server/src/deepseek-model.ts)                                         |
| 参考 HTTP Transport    | [`apps/playground/src/httpAgentTransport.ts`](../apps/playground/src/httpAgentTransport.ts)                                     |

React 的对应入口为 [`ReactAgentRuntime.tsx`](../packages/editor-react/src/agent/ReactAgentRuntime.tsx)、[`editorToolPort.ts`](../packages/editor-react/src/agent/editorToolPort.ts) 和 [`AgentWorkspace.tsx`](../packages/editor-react/src/components/agent/AgentWorkspace.tsx)。两端均调用共享客户端、工具执行器与宿主提交边界；窄屏弹层和桌面工作区切换不会创建额外客户端。

## 10. 本地运行与验证

不启动服务端时，playground 默认使用 Fake Transport：

```bash
pnpm dev
```

连接参考服务需要 PostgreSQL：

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/agent \
  pnpm dev:agent-server
VITE_AGENT_SERVER_URL=/api/agent/v1 pnpm dev
```

参考服务默认使用 Fake Model。启用 DeepSeek 时，仅在服务端进程设置 `AGENT_MODEL_PROVIDER=deepseek` 和 `DEEPSEEK_API_KEY`，不要把模型凭证传入浏览器或 `EditorDocument`。

playground 的 HTTP Agent 配置使用演示用 `DocumentCommitAdapter`，只返回固定格式的提交结果，不会真正持久化文档。接入真实宿主时必须替换该适配器，并以 `toolCallId` 作为提交幂等键推进宿主 revision。

主要验证命令：

```bash
pnpm test:agent-mvp
pnpm typecheck
pnpm lint
pnpm format:check
```

数据库集成测试依赖 Docker 和固定 PostgreSQL 容器。真实 DeepSeek smoke test 需要显式凭证，不进入默认 CI。

## 11. 延伸阅读

- [对话式 Agent 完整设计](./agent-design.md)：产品行为、状态、失败恢复和验收基线；
- [Agent 集成指南](./integration.md#10-对话式-agent-集成)：宿主配置、Transport 与 Document Commit 示例；
- [`GLOSSARY.md`](../GLOSSARY.md)：Agent 领域术语；
- [`docs/adr/`](./adr/)：关键取舍及其决策过程；
- [编辑器技术架构](./architecture.md)：Store、Canvas、Runtime 与宿主边界。
