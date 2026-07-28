---
title: Canvas AI Agent - Plan
type: feat
date: 2026-07-16
updated: 2026-07-28
topic: canvas-ai-agent
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready-with-gates
execution: code
---

# Canvas AI Agent - Plan

## Goal Capsule

- **Outcome:** 运营人员输入自然语言后，系统先生成可审阅的声明式画布变更计划，经浏览器预演和确认后，通过一个可整体回滚的任务事务修改画布。
- **Primary actor:** 配置 2D 组态的运营人员。
- **MVP benchmark:** 真实项目匿名化并版本化的 HVAC 机房场景。
- **Planning boundary:** DeepSeek V4 Pro 首发；LangGraph 运行在本地开发用薄后端，只负责分析、澄清、计划生成和修订。
- **Execution boundary:** 浏览器中的 plan compiler、CommandManager 和 editor-core 是执行权威；模型不直接调用画布工具。
- **Delivery boundary:** Agent 不自动发布；运营人员检查、修正并沿用现有发布流程。
- **Hard blockers:** CommandManager 任务事务、schema v2 迁移、真实匿名化 benchmark、DeepSeek 结构化输出 probe。

## Product Contract

### Summary

本功能是一个“规划优先”的 Canvas AI Agent。它将自然语言转为版本化的 `CanvasChangePlan`，而不是让 LLM 边推理边执行命令。浏览器将计划编译为绑定当前画布 revision 的 `CompiledPlan`，完成隔离 dry-run 和风险摘要；用户确认后，多个 core command 在一个任务事务内实时执行，成功整体提交，失败整体回滚。

领域术语以 [`CONTEXT.md`](../../CONTEXT.md) 为准，架构细节以 [`docs/canvas-ai-agent-architecture.md`](../canvas-ai-agent-architecture.md) 为准。

### Key Decisions

- KD1. 使用声明式语义计划，不使用 one-tool-per-round 画布工具循环。
- KD2. 后端只生成计划；浏览器重新校验、预演、编译和执行。
- KD3. LangGraph/LangChain/provider/LangSmith 只存在于 `apps/agent-server`。
- KD4. `packages/editor-agent` 保持浏览器可用、框架无关和 provider-neutral。
- KD5. CommandManager 增加多命令任务事务，成功产生一个复合历史项。
- KD6. `EditorDocument` 升级到 schema v2；v1 几何管道不猜测端口。
- KD7. 语义拓扑与渲染几何分离，精确布局和路由由 core 确定性计算。
- KD8. 破坏性影响由 compiler/policy 判定，并要求增强确认。
- KD9. 后端规划会话只保存对话与规范化意图，不拥有画布事实。
- KD10. LangSmith 默认脱敏、fail-open；真实模型不进入 CI。
- KD11. 无鉴权 server 仅限 loopback 开发，生产必须注入宿主鉴权。
- KD12. Agent 显式配置、默认关闭；Vue 先完成参考实现，再补 React parity。

### Requirements

#### Natural Language And Clarification

- R1. 用户不需要输入 JSON、Command、坐标或管线点。
- R2. 系统必须结合当前画布规划投影和领域能力规则识别关键歧义。
- R3. 关键歧义消除前不得返回可确认计划，也不得修改画布。
- R4. 澄清回答进入同一规划会话；每轮都使用浏览器提交的最新画布 revision。
- R5. 每个编辑器实例最多一个活动规划会话。

#### Planning

- R6. 后端必须通过 LangGraph 编排 requirement analysis、clarification、plan generation 和 bounded repair。
- R7. `CanvasChangePlan` 使用版本化封闭 Schema，只包含语义操作和对象引用。
- R8. 既有对象使用稳定 node ID，新对象使用计划内 `planRef`；模型不生成最终 ID。
- R9. 计划只允许创建设备、更新设备、删除设备、语义布局、连接/断开端口和绑定增删改。
- R10. 模型输出 Schema 错误或 compiler 诊断最多自动修订 2 次，仍失败则返回 blocker。
- R11. provider、model、prompt revision 和 plan schema version 在规划会话内固定。
- R12. 计划生成后画布、物料目录或能力策略 revision 变化时，旧计划失效并生成计划修订。

#### Privacy And Provider Boundary

- R13. 模型只接收字段白名单生成的 `CanvasPlanningProjection`。
- R14. 投影不得包含 provider key、请求头、完整 URL、runtime values、图片二进制或无关业务数据。
- R15. 上下文能容纳时使用精简 full projection，超限时使用确定性 relevant topology closure。
- R16. DeepSeek key 只存在于后端环境或 Secret Manager；浏览器不接触 provider 凭据。
- R17. 首版 server 默认只绑定 loopback；没有 auth adapter 时禁止 production/non-loopback 启动。

#### Validation And Approval

- R18. 浏览器必须重新解析服务端计划，不能信任服务端已验证结论。
- R19. Plan compiler 必须校验 revision、对象引用、依赖图、能力策略、风险和级联影响。
- R20. 确认前必须在隔离文档上执行完整 dry-run，不得修改 live document 后再撤销。
- R21. dry-run 产生不可变 `CompiledPlan`，用户确认和真实执行使用同一编译结果。
- R22. 确认界面以确定性影响摘要为权威，模型说明仅为辅助。
- R23. 删除、类型变化、业务数据覆盖或级联删除要求增强确认。

#### Execution And History

- R24. `CompiledPlan` 通过 CommandManager 任务事务执行。
- R25. 子命令实时投影到画布，但不产生独立顶层历史项。
- R26. 成功任务形成一个复合历史项，一次 undo/redo 对应整个计划。
- R27. command failure、取消或基础设施错误必须停止后续 command 并整体回滚。
- R28. 执行期间拒绝外部文档 mutation、undo/redo、导入和第二个任务；selection、pan、zoom 和只读查看保持可用。
- R29. 取消在 command 边界协作生效；当前原子 command settle 后 rollback。
- R30. 真实执行失败后只能生成计划修订并重新确认，不自动重试或保留部分结果。

#### Domain Model And Geometry

- R31. EditorDocument 使用 schema v2；新编辑器可迁移 v1，旧编辑器必须拒绝未知 v2。
- R32. v1 几何管道迁移后仍是几何管道，不自动推断语义端口。
- R33. Agent 可连接物料必须具有稳定端口 ID、方向、介质、角色和归一化 anchor。
- R34. 语义管道持久化 source/target node/port；折线点是可重建几何。
- R35. 删除设备在同一 command 内级联删除关联语义管道，并进入破坏性摘要。
- R36. 布局和路由由 core 确定性算法计算；模型不得提供最终几何。
- R37. 数据绑定只引用宿主提供的安全数据点目录；不能唯一匹配时创建待绑定项。

#### UI, Observability And Delivery

- R38. Agent 使用中央工作区底部可折叠 dock；未配置时不显示、不创建 runtime、不发请求。
- R39. 后端通过 SSE 发送结构化阶段事件，不发送 reasoning content 或半成品计划。
- R40. LangSmith 生产默认隐藏输入输出，仅记录安全指标；LangSmith 故障不影响规划。
- R41. CI 使用 scripted model；真实 provider 在独立评估流程中运行。
- R42. Agent 成功后保持画布可编辑且不自动发布。

### Acceptance Examples

- AE1. **关键歧义:** 用户只说“做一个机房”且缺设备数量；系统返回结构化澄清问题，画布和 history 不变。
- AE2. **正常计划:** 用户提供完整 HVAC 需求；后端返回声明式计划，浏览器 dry-run 成功并展示影响摘要，确认后一个任务事务完成设备、布局和语义管道。
- AE3. **计划过期:** 用户在确认前移动或删除节点；`CompiledPlan` 因 revision 变化失效，系统生成修订版并重新确认。
- AE4. **破坏性计划:** 计划删除已连接设备；摘要列出设备及级联管道，只有增强确认后才能执行。
- AE5. **计划修订:** 模型引用不存在的端口；compiler 返回结构化诊断，LangGraph 在预算内修订，不向用户展示无效计划。
- AE6. **取消:** 事务已执行若干 command 时用户取消；当前 command 完成后停止后续执行，rollback 恢复文档与 history。
- AE7. **绑定缺失:** 没有唯一数据点；计划创建待绑定项并完成设备/布局/连接，不因绑定缺失整体失败。
- AE8. **迁移:** v1 文档中的手绘管道迁移为 v2 几何管道，视觉不变且不产生猜测端口。
- AE9. **单次历史:** 成功任务一次 undo 回到事务前，一次 redo 恢复完整结果。
- AE10. **Provider 故障:** DeepSeek 在规划阶段持续 5xx；有界重试后返回可恢复错误，画布没有任何变化。
- AE11. **框架等价:** 相同初始文档、计划和策略下，Vue/React 导出等价 v2 文档和任务结果。

### Success Criteria

- SC1. 所有关键歧义都在首次画布 mutation 前解决。
- SC2. 所有可确认计划通过共享 Schema、policy、dependency、dry-run 和 revision 校验。
- SC3. 用户确认的影响摘要与执行结果来自同一 `CompiledPlan`。
- SC4. 任一非成功执行终态恢复事务前 document 和 history。
- SC5. 成功任务只产生一个历史项，并支持一步 undo/redo。
- SC6. 模型不能生成 command、任意 patch、坐标或折线点。
- SC7. v1 fixture 可迁移，v2 语义拓扑和绑定状态无损 round-trip。
- SC8. 真实匿名化 HVAC benchmark 达到语义、几何和允许人工修正标准。
- SC9. 首个可见状态 <= 10 秒，计划 <= 60 秒，dry-run <= 1 秒，benchmark 执行 <= 5 秒。
- SC10. Vue 和 React 复用同一 Agent contract、compiler 和 transaction behavior。
- SC11. 生产默认 trace 不包含完整画布、用户原文、业务数据或 provider key。
- SC12. Agent 不自动发布。

## Planning Contract

### Preconditions And Stop Conditions

- P0. 当前 CommandManager 只有单 command 原子性；开始 Agent UI/server 前必须先完成 U0。
- P1. 实施 U3 前必须确定 `CanvasChangePlan` v1 的封闭 operation Schema 和 capability handshake。
- P2. 进入真实模型评估前必须提供真实项目匿名化 HVAC fixture；合成 fixture 只能用于开发。
- P3. DeepSeek adapter 必须先通过 structured tool call、JSON fallback、AbortSignal、thinking/non-thinking 和 token usage probe。
- P4. 无 auth adapter 的 server 只能 loopback 开发；任何 production/non-loopback 启动必须失败。
- P5. 任一上游 gate 未通过时暂停依赖单元，不建设旁路 history、浏览器 provider key 或模型几何 fallback。

### Package Boundaries

| Package/App | Owns | Depends on |
| --- | --- | --- |
| `packages/editor-core` | Task transaction、schema v2、ports/topology、deterministic commands | No Agent/model dependency |
| `packages/editor-agent` | Plan Schema、projection、compiler、dry-run、browser runtime/client | `editor-core`, validation library if adopted |
| `apps/agent-server` | LangGraph、prompts、provider adapters、MemorySaver、SSE、LangSmith | `editor-agent`, `@langchain/core`, `@langchain/langgraph`, provider SDK, `langsmith` |
| `packages/editor` | Vue dock and gateway | `editor-agent`, `editor-core` |
| `packages/editor-react` | React dock and gateway | `editor-agent`, `editor-core` |

### Runtime Sequence

```mermaid
sequenceDiagram
    actor User
    participant UI as Agent Dock
    participant Client as editor-agent
    participant Server as agent-server
    participant Graph as LangGraph
    participant Model as DeepSeek
    participant Compiler as Plan Compiler
    participant CM as CommandManager

    User->>UI: submit intent
    UI->>Client: submit(intent, projection, revisions)
    Client->>Server: create/continue planning session
    Server->>Graph: invoke(thread_id)
    Graph->>Model: analyze requirements
    alt critical ambiguity
        Graph-->>Client: clarification interrupt
        User->>UI: answer
        UI->>Server: resume same session
    end
    Graph->>Model: propose plan
    Graph-->>Client: CanvasChangePlan
    Client->>Compiler: validate + dry-run
    alt compiler failure and budget remains
        Compiler-->>Server: structured feedback
        Graph->>Model: repair plan
        Graph-->>Client: revised plan
        Client->>Compiler: validate + dry-run
    end
    Compiler-->>UI: CompiledPlan + impact summary
    User->>UI: approve / enhanced approve
    UI->>CM: beginTask
    loop compiled commands
        UI->>CM: executeInTask
    end
    UI->>CM: commitTask
    UI-->>User: success; no auto-publish
```

## Implementation Units

### U0. Add CommandManager Task Transactions

**Outcome:** 多个已签发 command 可以实时执行、整体提交为一个历史项或完整回滚。

**Primary files:**

- `packages/editor-core/src/commands/commandManager.ts`
- `packages/editor-core/src/commands/history.ts`
- `packages/editor-core/src/commands/types.ts`
- `packages/editor-core/src/headless/editor.ts`
- `packages/editor-core/src/index.ts`
- relevant command/history contract tests

**Implementation:**

- 增加 opaque `TaskHandle` 和 `beginTask/executeInTask/commitTask/rollbackTask`。
- 捕获 before document、revision、past/future history 和安全任务元数据。
- 复用现有 command brand、draft、normalize、validate、no-op 和 output isolation。
- 子命令提交 live document 但不 append 顶层 history。
- commit 写一个 before/after 复合 entry；rollback 恢复 document、revision 和 history。
- 活动 task 时拒绝外部 document command、undo/redo、reset/import 和第二个 task。
- 定义幂等终态、重复 handle、listener error 和 rollback failure 语义。

**Tests:**

- 成功多命令只增加一个历史项；undo/redo 整体恢复。
- 第 N 个命令失败后 rollback 等价于 before document/history。
- rollback 不清空事务前 redo。
- selection/pan/zoom 不被 task lock 阻塞。
- 非 task mutation、undo/redo 和伪造 handle 被拒绝。
- cancel 在 command 边界停止后续 command。

**Exit gate:** U0 契约测试通过，否则停止 U3-U7。

### U1. Upgrade EditorDocument To Schema V2

**Outcome:** 文档可靠持久化稳定端口、语义管道和显式绑定状态。

**Primary files:**

- `packages/editor-core/src/types/schema.ts`
- `packages/editor-core/src/utils/editorDocumentCodec.ts`
- document normalize/clone/import/export modules
- material catalog modules
- migration and round-trip fixtures/tests

**Implementation:**

- 定义 v1 input codec、v2 canonical model 和纯函数 migration。
- v1 geometry-only pipe 保持几何管道，不推断 endpoint。
- 增加 `MaterialPortDefinition`、`PipeConnectionData` 和 resolved/pending binding state。
- 验证 port uniqueness、anchor、direction、medium 和 topology references。
- 将 HVAC 物料元数据收敛到 core，Vue/React 只处理视图本地化。
- 确保旧客户端面对未知 v2 时明确失败。

**Tests:**

- v1 fixture 迁移视觉语义不变；v2 无损 round-trip。
- duplicate/empty/invalid ports 被拒绝。
- dangling/incompatible semantic connection 被拒绝。
- pending binding 与 resolved/legacy state 可区分。

**Dependencies:** None; can proceed beside U0.

### U2. Add Deterministic Domain Commands

**Status:** completed 2026-07-28.

**Outcome:** 不接模型即可通过语义输入完成创建、更新、删除、布局、连接和绑定。

**Primary files:**

- new layout/routing/port-resolution pure modules under `packages/editor-core/src/`
- new or extended node/pipe/binding command modules
- shared material selectors
- algorithm and command tests

**Implementation:**

- 实现 port-to-world transform。
- 实现 stable layered-grid 或等价布局，输入只接受 semantic presets。
- 实现有界正交 routing，固定 tie-breaker、route envelope 和 visited budget。
- 将 semantic topology 与 geometry 原子创建/更新。
- node visual change 触发关联 semantic pipe reroute。
- delete device 在同一 command 内级联 semantic pipes。
- 所有批量 command 在 mutation 前解析完整输入，失败不留部分状态。

**Tests:**

- 同输入同输出、不重叠、不越界。
- route 端点精确、正交、避障、无重复/共线冗余点。
- route/layout failure 不修改 document/history。
- delete cascade 和 reroute 保持拓扑完整性。
- v1 geometry pipes 不参与自动 reroute。

**Dependencies:** U1.

### U3. Create Framework-Neutral Editor Agent Package

**Status:** completed 2026-07-28.

**Outcome:** 浏览器可独立完成规划投影、计划校验、能力策略、dry-run、编译和状态管理。

**Primary files:**

- `packages/editor-agent/package.json` (new)
- `packages/editor-agent/src/contracts/*` (new)
- `packages/editor-agent/src/context/*` (new)
- `packages/editor-agent/src/compiler/*` (new)
- `packages/editor-agent/src/runtime/*` (new)
- `packages/editor-agent/src/client/*` (new)
- package build/public export tests

**Implementation:**

- 定义 versioned plan Schema、capability handshake、closed operations 和 error codes。
- 实现字段白名单 `CanvasPlanningProjection` 和 full/relevant context policy。
- 定义 `AgentCapabilityPolicy`、deterministic destructive classification 和 thresholds。
- 解析 existing IDs/planRefs，构建 dependency DAG 并 stable topological sort。
- 分配 ID，编译 core commands，在隔离 headless editor 上 dry-run。
- 封存 `CompiledPlan`、impact summary、result hash 和 integrity hash。
- 实现 revision/policy/catalog invalidation。
- 实现 provider-neutral browser client、SSE stage mapping 和 public snapshot。

**Tests:**

- unknown fields/operations/versions 被拒绝。
- selector/name 不能成为执行引用；ambiguous objects 返回 clarification feedback。
- policy 拒绝和 destructive classification 不依赖模型字段。
- dry-run 不触碰 live editor；真实执行与 dry-run result hash 等价。
- document/catalog/policy revision 变化使 compiled plan 失效。
- planning projection 不包含 forbidden fields。
- bundle 无 LangGraph/provider/LangSmith/Konva runtime。

**Dependencies:** U0-U2.

### U4. Add Thin Agent Server

**Outcome:** 本地开发服务使用 DeepSeek V4 Pro 完成澄清、结构化计划和有界修订，并以 SSE 报告阶段。

**Primary files:**

- `apps/agent-server/package.json` (new)
- `apps/agent-server/src/server/*` (new)
- `apps/agent-server/src/graph/*` (new)
- `apps/agent-server/src/providers/*` (new)
- `apps/agent-server/src/prompts/*` (new)
- `apps/agent-server/src/observability/*` (new)
- server tests and local config docs

**Implementation:**

- 使用 custom `StateGraph`，不使用顶层 `createAgent` 画布工具循环。
- 使用 in-memory checkpointer、stable thread ID、idle TTL 和 one active run/session。
- requirement analysis 先于 plan generation；clarification 使用 JSON interrupt。
- 优先强制单一 plan tool call，能力不足时通过 provider adapter 使用 JSON Output。
- 本地 Schema 验证；server/schema 或 browser/compiler feedback 最多 repair 2 次。
- DeepSeek V4 Pro 默认 requirement non-thinking、planning/repair thinking。
- 同模型传输错误最多重试 2 次；会话内不 fallback provider。
- SSE 只发送安全阶段事件；turn 使用 idempotency key。
- LangSmith 默认 hide inputs/outputs；开发完整 trace 显式 opt-in；trace fail-open。
- 无 auth adapter 时只监听 loopback，production/non-loopback fail closed。

**Tests:**

- interrupt 前无副作用，resume 不重复前置模型调用。
- malformed/multiple/unknown plan calls 有界修订。
- cancellation abort 当前 provider request 并停止后续 node。
- duplicate turn key 不产生第二次模型调用。
- session 固定 provider/model/prompt/schema revisions。
- trace failure 不改变 graph result；默认 trace 不含 sensitive payload。
- startup guard 拒绝无鉴权 production/non-loopback。

**Dependencies:** U3 and DeepSeek probe credentials outside CI.

### U5. Integrate Vue Reference UI

**Outcome:** Vue editor opt-in 提供完整规划、澄清、审查、增强确认、执行、取消和结果体验。

**Primary files:**

- `packages/editor/src/app/EditorShell.vue`
- new Agent dock/composable/gateway modules
- editor store/core gateway integration
- i18n/public type/bundle tests
- `apps/playground` local Agent server wiring

**Implementation:**

- 增加显式 Agent config；未配置保持当前行为。
- 在中央工作区增加可折叠 bottom dock。
- 展示 deterministic impact summary，模型说明为辅。
- destructive plan 使用增强确认。
- task 活动时同步 document mutation lock，但保留 selection/pan/zoom。
- cancel planning 与 cancel execution 映射到各自边界。
- 成功展示影响和待绑定项，不触发 publish。

**Tests:**

- no-config、display、preview、canvas-only 无入口和请求。
- clarification 前 document/history 不变。
- stale plan 自动进入 revision flow。
- destructive confirm、cancel pending、rollback failure 状态准确。
- keyboard/focus/aria-live 和窄屏布局可用。

**Dependencies:** U3-U4.

### U6. Add React Parity

**Outcome:** React 通过同一 editor-agent contract 和 fixture 获得等价行为。

**Primary files:**

- `packages/editor-react/src/ReactEditorShell.tsx`
- new Agent dock/hook/gateway modules
- controller integration
- i18n/public type/bundle tests
- `apps/react-playground` wiring

**Implementation:**

- 复用共享 runtime snapshot、compiler、policy 和 server client。
- 用 React controller gateway 接入同一 CommandManager task API。
- 保留现有 side slot 和非 Agent layout 行为。
- 使用与 Vue 相同的 scripted trajectories 和 normalized document assertions。

**Dependencies:** U3-U4; start after Vue behavior contract stabilizes.

### U7. Prove The HVAC Benchmark

**Outcome:** 真实匿名化场景证明计划质量、事务安全、跨框架一致性和交互预算。

**Primary files:**

- versioned benchmark fixture under `packages/editor-agent` or dedicated fixture directory
- `docs/benchmarks/canvas-ai-agent/hvac-room-v1.md` (new)
- scripted and live evaluation harnesses
- LangSmith dataset/evaluation config without sensitive inputs

**Implementation:**

- 从真实项目匿名化初始文档、物料/端口目录、用户目标和期望 topology。
- 固定允许人工修正项、计时起止和 failure variants。
- CI 使用 scripted model 覆盖成功、澄清、stale plan、missing port、policy reject、cancel 和 rollback。
- 独立 live evaluation 运行 DeepSeek V4 Pro，记录 revisions、token、latency、repair 和人工修正。
- 新 provider 复用同一 corpus，不改变 plan/compiler contract。

**Dependencies:** U1-U6 and real anonymized input.

## Dependency Graph

```mermaid
flowchart LR
    U0["U0 Task transactions"] --> U3["U3 Agent package"]
    U1["U1 Schema v2"] --> U2["U2 Domain commands"]
    U1 --> U3
    U2 --> U3
    U3 --> U4["U4 Agent server"]
    U3 --> U5["U5 Vue"]
    U4 --> U5
    U3 --> U6["U6 React"]
    U4 --> U6
    U5 --> U7["U7 Benchmark"]
    U6 --> U7
```

## Verification Contract

### Automated Gates

| Gate | Required evidence |
| --- | --- |
| Core transaction | commit/rollback/history/lock/cancel contract tests |
| Schema v2 | v1 migration, v2 round-trip, topology and binding validation |
| Deterministic commands | layout/routing/delete cascade/reroute atomicity |
| Agent package | Schema, projection privacy, policy, dry-run, hash and invalidation |
| Agent server | graph branches, interrupt, repair limits, SSE, retry, tracing and startup guard |
| Vue | opt-in UI, confirmation, transaction lock, cancellation and no publish |
| React | same trajectories and normalized document parity |
| Repository | `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` |

Package test scripts must be added where absent; CI command names should follow the resulting package manifests rather than this plan inventing a second test runner.

### Required Scenario Matrix

| Scenario | Expected result |
| --- | --- |
| Complete HVAC request | Valid plan, dry-run, confirmation, one task commit |
| Missing quantity/topology | Clarification before plan and mutation |
| Existing partial canvas | Stable IDs reused; intended nodes modified without duplicates |
| Ambiguous node names | No selector execution; clarification required |
| Stale document/catalog/policy | Compiled plan invalidated; revision and re-confirmation |
| Destructive delete | Cascade listed and enhanced confirmation required |
| Compiler missing port | Bounded plan repair, then blocker if unresolved |
| Missing data point | Pending binding reported; core composition can succeed |
| Planning cancellation | Provider request aborted; no canvas change |
| Execution cancellation | Current command settles; full rollback |
| Command failure | No later command; document/history restored |
| Success undo/redo | One undo/redo for whole plan |
| v1 import | v2 migration; geometry pipe remains geometry-only |
| Trace outage | Planning continues with local metrics |
| Vue/React parity | Equivalent v2 documents and terminal states |

### Live Benchmark Gate

- 真实 fixture 必须匿名化、版本化并可重复运行。
- DeepSeek adapter 先完成 no-side-effect structured output probe。
- 每个框架至少运行 3 次 live evaluation。
- 记录 model、thinking mode、prompt/schema/projection/algorithm revisions。
- 记录 plan compile rate、repair、token、阶段耗时和人工修正。
- 最终 acceptance run 满足 SC1-SC12 和 fixture 自身语义/几何标准。
- LangSmith 只保存允许的脱敏指标；完整开发 trace 必须显式 opt-in。

## Risks And Mitigations

| Risk | Mitigation |
| --- | --- |
| Task transaction corrupts existing history | U0 standalone contract gate; no Agent fallback history |
| Dry-run and execution diverge | Execute sealed CompiledPlan; bind all revisions and hashes |
| Model mislabels destructive action | Compiler/policy is risk authority |
| Backend holds stale canvas | Browser sends current projection each turn; server owns no document |
| Plan protocol drift | Capability handshake and strict incompatible-version rejection |
| DeepSeek/OpenAI compatibility gaps | Provider port and startup capability probe |
| Context leaks customer data | Field allowlist, full/relevant planning projection, redacted tracing |
| LangSmith outage affects product | Fail-open tracing and local metrics |
| Unauthenticated endpoint abused | Loopback-only default and production startup guard |
| Geometry blocks browser | Deterministic bounds, search budgets, measured Worker fallback only if required |
| Vue/React drift | Shared runtime/compiler and identical scripted trajectories |
| Synthetic benchmark overstates value | Real anonymized fixture required for acceptance |

## Definition Of Done

- U0-U7 exit gates全部满足；
- 四份 ADR 与 `CONTEXT.md` 使用一致术语；
- architecture 不再包含浏览器 LangGraph 或画布 tool loop；
- schema v2 migration 和旧客户端拒绝行为有测试；
- DeepSeek 首发但 provider 类型不泄漏到 plan/core/browser contract；
- 用户确认与执行绑定同一 `CompiledPlan`；
- 任何失败或取消恢复任务前 document/history；
- 破坏性影响确定性分类并增强确认；
- Agent 默认关闭、server 默认 loopback、LangSmith 默认脱敏；
- Vue/React parity 和真实匿名化 HVAC benchmark 有证据；
- Agent 不自动发布；
- 全仓 typecheck、lint、format、build 和新增测试通过。
