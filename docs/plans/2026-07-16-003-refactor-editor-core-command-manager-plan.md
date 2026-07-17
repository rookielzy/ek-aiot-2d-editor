---
title: Editor Core CommandManager - Plan
type: refactor
date: 2026-07-16
topic: editor-core-command-manager
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
---

# Editor Core CommandManager - Plan

## Goal Capsule

- **Objective:** 以 CommandManager 作为 `EditorDocument` 的唯一写入、撤销历史和变更事件边界，并一次性迁移 editor-core、Vue 与 React 的现有持久化操作。
- **Product authority:** 本文 Product Contract 定义目标行为；现有 editor-core 行为与测试只作为兼容语义基线，不保留旧写入 API。
- **Execution profile:** Deep；跨 editor-core、Stage、React、Vue 的破坏性重构，按依赖顺序直接切换，不建设兼容层。
- **Stop conditions:** 只有发现必须改变 Product Contract、无法在同步本地 Command 内表达的现有持久化操作，或与仓库并行修改发生不可安全合并的冲突时才暂停。
- **Tail ownership:** 实施者负责完成本文全部 U-ID、Verification Contract 与 Definition of Done；提交、推送和 PR 仍服从调用方当时的明确要求。
- **Open blockers:** 无。

---

## Product Contract

### Summary

editor-core 将使用领域 Command 表达一次用户编辑意图，并由 CommandManager 统一执行、记录快照历史、处理失败回滚与发布文档变更事件。
Vue、React 和 Konva Stage 的持久化提交在同一轮迁入这条链路，不再保留可绕过 Manager 的公开 mutator、手动 checkpoint 或独立 history 实现。

### Problem Frame

当前系统没有已知的用户行为故障，但持久化变更由多个 headless mutator 自行 checkpoint，React 再用 controller write wrapper 包装，Vue 仍保留独立的 history、document apply 和直接 state mutation。
新增或调整编辑操作时，调用方必须同时维护业务变更、history、redo 清理、通知和框架接线约定，唯一写入边界无法由架构强制保证。
这是一项主动的架构治理，成功标准是统一约束与行为一致性，而不是修复某个已出现的缺陷。

### Key Decisions

- **只管理持久化文档变更。** (session-settled: user-directed — chosen over routing all editor state through commands: selection, tools, viewport, snapping, materials, clipboard contents, and runtime values must not pollute document history)
- **采用领域 Command 与内部变更原语。** (session-settled: user-directed — chosen over full-logic command classes and a universal patch command: commands retain user intent while existing normalization and domain rules remain reusable)
- **直接完成破坏性迁移。** (session-settled: user-directed — chosen over a compatibility phase: old public mutators and checkpoint APIs would preserve a bypass around the new authority)
- **连续交互先预览后提交。** (session-settled: user-directed — chosen over per-update commands and manager-owned long transactions: one completed gesture should create exactly one document change and one history entry)
- **快照撤销优先。** (session-settled: user-approved — chosen over command-specific inverse logic: restoring before/after documents preserves current behavior and avoids duplicated reverse rules in the first release)
- **一次用户意图是一条原子命令。** (session-settled: user-approved — chosen over field-level or node-level history entries: multi-node and multi-field edits must undo as one action)
- **区分用户编辑与宿主生命周期替换。** (session-settled: user-approved — chosen over treating every document replacement as undoable: user import belongs in history while host replacement resets history)
- **命令可以建议选择但不拥有选择历史。** (session-settled: user-approved — chosen over snapshotting selection: selection remains transient even when an edit returns a selection hint)
- **历史保持会话级。** (session-settled: user-approved — chosen over serializing command history with the document: save, export, and reload continue to operate on `EditorDocument` only)
- **Command 只执行同步本地文档变更。** (session-settled: user-approved — chosen over mixing external side effects into commands: network, file, export, and runtime connector behavior must not replay during redo)
- **Manager 统一裁决变更结果。** (session-settled: user-approved — chosen over caller-managed checkpoint and notification rules: failure, no-op, merge, redo clearing, revision, and document-change events need one authority)

### Requirements

**Authority and coverage**

- R1. CommandManager 必须是 `EditorDocument` 的唯一可写权威，其他层只能取得只读 snapshot、selector 结果和命令执行能力。
- R2. 首次交付必须覆盖当前所有持久化操作，包括画布配置、节点生命周期与属性、业务绑定、可视规则、几何与图层、管道、持久化数据集配置、粘贴、删除和用户文档导入。
- R3. 原始文档 mutator、手动 checkpoint、旧 undo/redo 和直接可写文档 state 不得继续作为 editor-core 公共 API。
- R4. Vue store、React controller 与 Konva Stage 的持久化提交必须创建并执行共享领域 Command，不得保留独立 history 或直接文档 mutation 路径。
- R5. 选择、工具、视口、吸附配置、物料、剪贴板内容和运行值继续使用非命令状态通道；复制、PNG 导出、文件读取、网络连接与数据拉取不进入历史。

**Command contract**

- R6. 每种用户编辑意图必须由具名领域 Command 表达，Command 可复用 editor-core 内部的归一化、计算和 mutation 原语，但不得向外暴露这些可写原语。
- R7. 一次用户意图必须原子执行；删除多个节点、粘贴一组节点、批量对齐和完成一条管道都只形成一条历史记录。
- R8. Command 必须是同步、确定性的本地文档变更，不得在 execute、undo 或 redo 中触发网络、文件、系统剪贴板或其他外部副作用。
- R9. Command 执行结果可以携带结构化业务结果和一次性 `selectionHint`，但选择变化不属于 before/after 文档快照。
- R10. 执行抛错、产生非法文档或未通过文档归一化校验时，Manager 必须恢复执行前文档，并且不得写入 history、清空 redo、递增 revision 或发送 document-change 事件。
- R11. 执行前后文档相同属于成功 no-op；no-op 不进入 history、不清空 redo、不递增 revision，也不发送 document-change 事件。

**Interaction boundaries**

- R12. 拖拽、缩放与旋转在交互期间只能更新临时预览，并在 pointerup 或等价完成事件时提交一条最终 Command；取消交互不得产生文档变更或历史记录。
- R13. 滑块在释放时提交一次，文本输入在 blur 或 Enter 时提交一次，Escape 取消本次编辑；复选框、下拉框等离散控件立即提交。
- R14. 高频重复离散输入只有在 Command 显式声明相同命令类型、目标集合和合并组，且位于短合并窗口内时才可合并；默认 Command 不合并。
- R15. 合并必须保留首条 Command 的 before 与末条 Command 的 after；不同目标、不同命令类型、选择变化或其他 Command 插入后不得继续合并。

**History and lifecycle**

- R16. CommandManager 必须以执行前后的 `EditorDocument` 快照提供 undo/redo；首期不要求 Command 实现自定义逆操作。
- R17. 新的实际文档变更必须清空 redo；失败与 no-op 不得清空 redo。
- R18. History 必须有界并保持会话级，不得进入 `EditorDocument`、JSON 导入导出或持久化协议。
- R19. 用户主动导入的已校验文档必须作为一条可撤销的替换命令；初始化、宿主切换项目或外部文档同步必须走 Manager 的受控 replace/reset 通道并清空历史。
- R20. Undo、redo、用户导入和宿主替换恢复文档后必须清除无效选择；undo/redo 不恢复历史选择，撤销删除不自动选中被恢复节点。

**Events and parity**

- R21. CommandManager 必须是 document-change 事件和文档 revision 的唯一发布者，且每个实际变更的 execute、undo、redo、用户导入或宿主替换只发布一次。
- R22. 事件必须使用判别联合并携带最新只读文档：execute/undo/redo 标识操作类型与 Command 类型，宿主替换标识 lifecycle 类型与 reason；失败与 no-op 只通过执行结果反馈。
- R23. Vue 与 React 对同一初始文档执行等价 Command 序列时，必须得到相同导出文档、undo/redo 结果、history 能力状态和变更事件次数。

### Key Flows

```mermaid
flowchart TB
  UI[Vue or React intent] --> Factory[Domain Command]
  Stage[Konva commit callback] --> Factory
  Factory --> Manager[CommandManager]
  Manager --> Primitive[Internal domain primitives]
  Primitive --> Document[EditorDocument]
  Document --> History[Bounded snapshot history]
  Document --> Event[Revision and change event]
  Transient[Selection tool viewport runtime state] --> Session[Non-command session state]
```

- F1. **Discrete edit:** UI 将已经完成的用户意图转换为领域 Command；Manager 执行并比较 before/after；实际变更产生一条 history 与一次事件。
- F2. **Continuous edit:** Stage 或控件在会话内更新预览；完成时只提交最终值；取消时丢弃预览，不调用 Manager。
- F3. **Undo/redo:** Manager 在 past/future 间移动有界历史并恢复文档快照；恢复后协调无效选择并发布一次变更事件。
- F4. **Document replacement:** 文件读取和校验发生在命令外；用户导入执行可撤销替换命令，宿主生命周期替换执行清空历史的受控 reset。
- F5. **Failure/no-op:** Manager 回滚异常执行并返回结构化失败；相同文档结果返回 no-op；两者均保持 history、redo、revision 和事件不变。

### Acceptance Examples

- AE1. **Covers R12, R16, R21.** Given 用户拖动一个或多个节点，when 发生多次 pointermove，then `EditorDocument`、history 与 revision 保持不变；when pointerup，then 最终位置通过一条 Command 提交并只增加一条可撤销记录。
- AE2. **Covers R12, R13.** Given 连续交互已产生临时预览，when 用户按 Escape 或交互被取消，then 文档恢复原状且不产生 history 或 document-change 事件。
- AE3. **Covers R14, R15, R17.** Given 用户连续微移同一组节点，when Command 满足显式合并条件，then 多次输入撤销为一步；when 目标集合变化或其他 Command 插入，then 后续输入形成新的历史记录。
- AE4. **Covers R10, R11, R17.** Given redo 栈非空，when 新 Command 失败或得到相同文档，then redo 仍可用且 revision 不变；when 新 Command 实际改变文档，then redo 被清空。
- AE5. **Covers R7, R9, R20.** Given 用户粘贴多个节点，when 粘贴成功，then 所有节点原子加入并通过 `selectionHint` 选中；when undo，then 所有节点一起移除且历史选择不被恢复。
- AE6. **Covers R19, R20.** Given 文档已经被编辑，when 用户导入有效 JSON，then 一次 undo 可恢复导入前文档；when 宿主替换当前项目，then 新文档生效、选择被协调且旧历史不可撤销。
- AE7. **Covers R3, R4, R23.** Given 完成迁移后的公开 API，when Vue 或 React 执行持久化编辑，then 不存在可直接调用旧 mutator 或手动 checkpoint 的路径，且两端产生相同文档与历史结果。

### Success Criteria

- 所有当前持久化写入口均可追溯到 CommandManager，公开 API 与框架层不存在绕过路径。
- 现有文档归一化、no-op、redo 清理、有界历史和 stage 交互结束提交语义在新链路中保持或由本文明确替代。
- editor-core、Vue 和 React 对相同 Command 序列具备覆盖 execute、undo、redo、merge、failure、no-op、import 与 host reset 的一致性验证。
- 新增持久化操作时，贡献者只需定义领域 Command 与其内部变更规则，不需要在框架层自行接线 checkpoint、revision 或 document-change 事件。

### Scope Boundaries

首期包含所有现有持久化操作的完整迁移，但只建设同步、快照式、会话级命令系统。

以下内容不在首期范围：

- 自定义逆操作与基于 inverse patch 的 history。
- 异步 Command、长事务和跨外部副作用的撤销。
- Command 序列化、history 持久化与跨会话恢复。
- 宏命令或用户可编排命令序列。
- AI Agent 能力及其接入设计。

### Dependencies and Assumptions

- `EditorDocument` 继续是唯一持久化协议，当前包含 canvas、nodes 与可选 runtime datasets 配置。
- 当前 stage 已在拖拽和 transform 结束时发送最终 patch，连续交互迁移不要求改变这一用户可见行为。
- 现有快照 history 上限与短合并窗口是行为基线；具体内部存储可以在规划阶段优化，但不得改变本文的有界、原子和合并语义。
- 当前没有已知用户故障或兼容要求，允许在一个明确版本中删除旧写 API 并同步迁移整个 workspace。

### Sources

| Source | Relevance |
| --- | --- |
| `docs/architecture.md` | 定义 store、Konva 与可序列化状态边界，以及现有快照 history。 |
| `docs/decisions.md` | 定义 Stage 不直接写 store、通过 callback 回流的单向数据流。 |
| `packages/editor-core/src/headless/history.ts` | 当前 snapshot、undo/redo、history 上限与 merge window 语义。 |
| `packages/editor-core/src/headless/index.ts` | 当前公开 mutator 与手动 history API 清单。 |
| `packages/editor-core/src/stage/createStage/inputPointerMove.ts` | 当前拖拽预览与 pointerup 最终提交行为。 |
| `packages/editor-react/src/controller/editorController.ts` | React 当前 write wrapper、action 与事件发布边界。 |
| `packages/editor/src/stores/editor/actions/history.actions.ts` | Vue 当前独立 history 实现。 |

---

## Planning Contract

### Product Contract Preservation

Changed: R22 — clarify the event discriminator already required by R19's command-versus-host-lifecycle boundary; product scope and behavior are unchanged.

### Key Technical Decisions

- KTD1. **Manager 私有持有唯一规范化文档。** `CommandManager` 内部拥有当前 `EditorDocument`、有界 history、document revision、只读 snapshot 订阅与 document-change 事件；React controller 和 Vue store 只投影冻结 snapshot，不通过外部 state adapter 回写文档。(session-settled: user-directed — chosen over keeping framework-owned writable documents: the manager must be the enforceable write authority)
- KTD2. **Command 创建时冻结完整意图。** Command factory 在 execute 前解析并复制目标 ID、物料载荷、剪贴板节点和新实体 ID；目标集合排序去重，execute 不再读取 selection、materials、clipboard 或调用随机 ID 生成器。(session-settled: user-approved — chosen over resolving transient dependencies during execute: commands must stay deterministic after creation)
- KTD3. **隔离草稿后单次提交。** Manager 克隆当前规范化文档，在草稿上运行内部领域原语，再执行 normalize、object-level validation 与深比较；只有合法 changed 结果才一次替换 live document。(session-settled: user-approved — chosen over mutating live state and restoring on failure: observers must never see partial writes)
- KTD4. **History entry 保存意图元数据与双快照。** 每条记录保存 `before`、`after`、`commandType`、规范化 target key、可选 merge group 和提交时间；undo/redo 只恢复快照，不重新执行 Command。(session-settled: user-approved — chosen over command-specific inverse logic: snapshot restore preserves existing semantics without duplicate reverse rules)
- KTD5. **合并是显式且可中断的。** 仅相同 command type、target key、merge group 且在 800ms 注入时钟窗口内的连续 changed 命令可合并；选择或编辑上下文变化、其他 changed 命令、undo、redo 和 reset 会中断链，failure/no-op 不改变 merge anchor。
- KTD6. **公开值在运行时也只读。** Manager 缓存每个 document revision 对应的深克隆、深冻结 snapshot；`getSnapshot()`、change event、command business result、`selectionHint` 和 shell snapshot 都不得泄漏内部数组或嵌套对象引用。
- KTD7. **文档事件与 UI 刷新版本分离。** Manager 单独维护 `documentRevision`；React/Vue 的 session/view version 在 Manager snapshot 或任一 transient state 变化后递增并合并发布一次 UI snapshot，但这些更新不得递增 document revision 或发送 document-change 事件。
- KTD8. **选择由壳层在命令结果之后协调。** Manager 只在 changed execute 结果中返回 `selectionHint`；壳层先接收已提交文档，再应用 hint 或过滤无效 ID，最后发布组合 UI snapshot。failure/no-op 不应用 hint，undo/redo/reset 只过滤无效选择。
- KTD9. **生命周期替换与用户导入使用不同入口。** 用户导入在文件读取和解析完成后创建 `ReplaceDocumentCommand`；初始化、宿主项目切换和外部同步调用 Manager 的 host reset。构造时的 initial document 建立 revision 0 且不发事件；后续 reset 总是清空 history 与 merge，只有规范化文档实际变化时才递增 document revision 并发送一次 lifecycle document event。等值 reset 只发布 Manager snapshot/capability 变化。change event 使用判别联合，命令路径携带 `commandType`，host reset 携带 `lifecycleType` 与 reason。
- KTD10. **Manager 操作不可重入且监听器故障隔离。** execute、undo、redo、import 和 reset 的同步事件发布结束前，监听器再次发起文档操作会得到结构化失败；监听器异常通过独立错误回调报告，不会回滚已提交文档、阻断其他监听器或改变 execute 结果。
- KTD11. **热键解析与执行彻底分离。** 保留纯 `resolveHeadlessHotkey` 与 editable-target guard；执行端改为 capability getter 加 dispatch port，copy 走 session clipboard，paste/delete/nudge/visibility 创建 Command，undo/redo 调 Manager。
- KTD12. **一次性删除所有旧写入口。** root/headless exports、React `runWriteIntent`、Vue 独立 history/apply 和可写 `HeadlessState` 同步移除，公开 API 测试同时断言新能力存在与旧 symbol 不存在。(session-settled: user-directed — chosen over a compatibility bridge: any retained raw mutator would preserve a bypass)
- KTD13. **可执行 Command 由 core 工厂封闭签发。** 公共 API 只暴露不含可写 draft callback 的 opaque Command 类型和领域 factory；内部 issuer 使用未导出的运行时品牌登记实例，Manager 拒绝伪造对象，防止通用草稿写入成为新的旁路。
- KTD14. **连续表单使用可取消的 UI edit session。** focus 或 pointerdown 捕获 canonical baseline，input 只更新控件和 Stage 的 transient projection，pointerup/change、键盘 keyup 或 blur 通过 terminal latch 最多提交一次；Escape、pointercancel、上下文失效、reset 或卸载恢复 canonical projection，并吞掉随后到达的 blur/change。
- KTD15. **外部副作用不进入历史，但运行时可按当前文档协调。** Command、Manager 和 history 不调用或记录网络、文件、导出、系统剪贴板和 connector 副作用；当 execute/undo/redo 恢复 runtime dataset 配置后，壳层 connector 可以像处理任何已提交文档一样按最新配置重新连接或请求，这不是历史副作用重放。

### Command Coverage Map

| Domain | Named command intents | Inputs resolved before execute |
| --- | --- | --- |
| Canvas | size mode, fixed size, background, grid configuration | normalized scalar/config payload |
| Node lifecycle | add from material, delete, paste, text, device/business metadata | material snapshot, target IDs, complete new node IDs |
| Binding and rules | add/update/remove data binding and visual rule | node ID, binding/rule ID and normalized payload |
| Runtime datasets | add/update/duplicate/remove/enable/reorder | dataset IDs, entry IDs and complete cloned dataset payload |
| Visual geometry | move, transform, appearance, visibility, nudge, align, distribute, match size | sorted target IDs and final visual values |
| Layers | batch patch, reorder, step, front/back | sorted target IDs and explicit ordering intent |
| Pipes | create, geometry update, style update | pipe ID, final world points and normalized style |
| Document | user import replacement | parsed and validated `EditorDocument` |

Copy, selection, tool, viewport, snapping, materials, runtime binding values and file/network work remain outside this table because they do not mutate `EditorDocument`.

### High-Level Technical Design

```mermaid
flowchart LR
  Intent[Vue React or Stage completed intent] --> Factory[Domain command factory]
  Session[Selection materials clipboard ID allocator] --> Factory
  Factory --> Manager[CommandManager]
  Manager --> Draft[Isolated document draft]
  Draft --> Primitive[Internal domain primitives]
  Primitive --> Guard[Normalize validate compare]
  Guard -->|changed| Commit[Canonical document plus history]
  Guard -->|no-op or failure| Stable[State remains unchanged]
  Commit --> Event[Frozen snapshot revision event]
  Event --> React[React projection]
  Event --> Vue[Vue Pinia projection]
  Result[Changed result plus selection hint] --> React
  Result --> Vue
```

```mermaid
sequenceDiagram
  participant Shell as Vue or React shell
  participant Manager as CommandManager
  participant Command as Domain Command
  participant Primitive as Internal primitive
  participant Listener as Document listener

  Shell->>Manager: execute immutable command
  Manager->>Manager: clone before to draft
  Manager->>Command: apply draft
  Command->>Primitive: mutate draft with resolved payload
  Primitive-->>Command: business result
  Manager->>Manager: normalize validate compare
  alt changed
    Manager->>Manager: replace document and update history/revision
    Manager->>Listener: emit one frozen change event
    Manager-->>Shell: changed plus optional selectionHint
    Shell->>Shell: reconcile transient selection and notify UI
  else no-op
    Manager-->>Shell: no-op
  else thrown or invalid
    Manager-->>Shell: failed with live state untouched
  end
```

```mermaid
stateDiagram-v2
  [*] --> Clean
  Clean --> Undoable: changed execute or import
  Undoable --> Undoable: changed execute or explicit merge
  Undoable --> Redoable: undo
  Redoable --> Undoable: redo
  Redoable --> Undoable: new changed execute clears redo
  Redoable --> Redoable: failure or no-op
  Undoable --> Undoable: failure or no-op
  Clean --> Clean: failure or no-op
  Undoable --> Clean: host reset clears history
  Redoable --> Clean: host reset clears history
```

### Expected Core Layout

```text
packages/editor-core/src/commands/
├── commandManager.ts
├── documentValue.ts
├── history.ts
├── types.ts
├── canvasCommands.ts
├── nodeCommands.ts
├── runtimeCommands.ts
├── geometryCommands.ts
├── layerCommands.ts
├── pipeCommands.ts
├── clipboardCommands.ts
├── documentCommands.ts
└── index.ts
```

Existing `headless/*.ts` mutation logic remains reusable only as package-internal primitives after its history, selection lookup, ID generation and public exports are removed. Exact file splits may be adjusted during implementation, but the public/internal boundary and command-domain separation are fixed.

### Sequencing

```mermaid
flowchart LR
  U1[U1 document values and contracts] --> U2[U2 manager and history]
  U2 --> U3[U3 content commands]
  U2 --> U4[U4 spatial commands]
  U3 --> U4
  U3 --> U5[U5 public facade and hotkeys]
  U4 --> U5
  U1 --> U6[U6 Stage preview lifecycle]
  U5 --> U7[U7 React migration]
  U6 --> U7
  U5 --> U8[U8 Vue migration]
  U6 --> U8
  U7 --> U9[U9 parity docs and final gates]
  U8 --> U9
```

There is no compatibility phase. Units may land as reviewable commits, but the package is releasable only after U9 proves every persistent write path has crossed the new boundary.

### System-Wide Impact

- **Package consumers:** `@ek-aiot/2d-editor-core` users must replace raw state/mutator/checkpoint usage with manager snapshots, command factories and lifecycle methods in the same release.
- **Framework maintainers:** React controller and Vue store retain responsibility for transient state and render notifications, but no longer decide document history, revision or change events.
- **Interaction behavior:** completed edits keep their current results, while drag/transform cancellation and high-frequency form controls gain stricter commit boundaries.
- **Persistence and runtime:** `EditorDocument` schema, export payload and runtime connector protocols remain unchanged; history is still process-local and excluded from serialization.

### Planning Scope Guard

- The unused Vue-local Stage shadow tree under `packages/editor/src/canvas/stage/` predates this migration and is not a runtime write path; deleting that tree is deferred. U8 may repoint the remaining type-only import if required, but U9 cleanup is limited to legacy write paths made unreachable by this cutover and temporary code introduced during implementation.

### Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| A direct mutator or writable nested reference survives | Remove root/headless exports, reshape snapshots, add runtime mutation isolation tests and negative public API assertions. |
| Existing normalization generates random IDs during execute | Reject missing identities in document validation and allocate all new IDs while creating the Command. |
| Vue projection becomes writable through Pinia internals | Keep Manager in the setup-store closure, expose frozen/computed projections only, and test `$patch`/nested mutation cannot alter exported Manager document. |
| React transient updates stop rendering after document revision split | Keep a controller-local view version and test selection, mode, materials and runtime values independently of document revision. |
| UI inputs create one history entry per keystroke | Inventory every persistent control as discrete or draft-based; add paired Vue/React draft tests for blur, Enter, Escape and release. |
| Stage cancellation leaves Konva preview different from the document | Capture a gesture baseline and restore it on Escape, pointer cancel, blur, destroy, mode/tool switch, host reset or target removal. |
| One-round cutover leaves a temporarily uncompilable workspace | Follow U-ID dependency order and do not remove old exports until the command catalog compiles; U9 requires all workspace gates before release. |

### Alternatives Considered

- **Framework-owned document plus adapter rollback:** rejected because a failed multi-field adapter commit can leak partial state and keeps more than one writable authority.
- **Generic document patch command:** rejected because it hides user intent, weakens merge identity and would force callers to reproduce domain normalization rules.
- **Command-specific inverse methods:** deferred because snapshot restore already covers current documents and avoids maintaining forward and reverse logic in the first release.
- **Compatibility wrappers over raw mutators:** rejected because wrappers keep the bypass alive and contradict the direct migration decision.

### Sources and Research

- Repository research confirmed there is no current `Command` or `CommandManager` abstraction and that public root exports expose writable `HeadlessState`, raw mutators and history controls.
- Existing Stage code proves drag, transform, pipe edit and text edit already have useful preview/commit boundaries, but ordinary drag and transform lack a complete cancel/revert protocol.
- React currently combines document and transient notification in `runWriteIntent`; Vue separately owns history/apply and has additional direct mutations.
- No `CONCEPTS.md` or `docs/solutions/` knowledge base exists, so characterization and parity strategy is grounded in current source and tests rather than claimed institutional precedent.

---

## Implementation Units

### U1. Establish Document Values and Command Contracts

**Goal:** Provide deterministic, deeply isolated `EditorDocument` value operations and the immutable Command/result/event contracts that every later unit uses.

**Requirements:** R1, R6, R8-R11, R22; F5; AE4.

**Dependencies:** None.

**Files:**

- Create `packages/editor-core/src/commands/types.ts`.
- Create `packages/editor-core/src/commands/documentValue.ts`.
- Create `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/document.ts`.
- Modify `packages/editor-core/src/headless/equality.ts`.
- Modify `packages/editor-core/src/utils/editorDocumentCodec.ts`.
- Create `packages/editor-core/src/commands/__tests__/document-value.test.ts`.
- Modify `packages/editor-core/src/__tests__/editorDocumentCodec.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/document-normalize.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/document-roundtrip.test.ts`.

**Approach:**

- Define `DocumentCommand`, immutable metadata, optional merge descriptor, business output, `selectionHint`, and changed/no-op/failed execution result unions without exposing a mutable live document.
- Keep the executable draft callback and issuer brand package-private; public consumers receive only opaque factory-created Commands, and Manager verifies issuer membership before execution.
- Centralize clone, normalize, object-level validate, deep-equal and deep-freeze operations for JSON-safe `EditorDocument` values.
- Refactor the codec so string parsing calls the same object validator used by Manager; reject missing or invalid entity IDs instead of generating random IDs during normalization.
- Keep schema/export compatibility while making normalization deterministic and idempotent.

**Patterns to follow:** Existing schema-aware clone and normalization helpers in `packages/editor-core/src/headless/document.ts`; discriminated parse results in `packages/editor-core/src/utils/editorDocumentCodec.ts`; strict ESM and no `any`.

**Test scenarios:**

1. A valid document normalizes twice to a deeply equal value and preserves canvas, nodes and optional datasets.
2. Missing, empty or duplicate identity fields and non-finite numeric values fail object validation without generating IDs.
3. A frozen external snapshot rejects or absorbs attempted nested object/array mutation without changing the source document.
4. Deep equality reports equal cloned documents and detects nested canvas, node and dataset changes.
5. Existing JSON parse errors retain path-specific diagnostics while valid JSON returns the same normalized value as object validation.
6. Covers F5 / AE4. A normalized no-op can be distinguished from a changed draft before any history or event logic exists.
7. A structurally similar object created outside core cannot satisfy the opaque Command type or pass Manager's runtime issuer check.

**Verification:** Document helpers are deterministic in Node/jsdom, expose no internal references, and all codec/document tests pass without random UUID stubs.

### U2. Implement CommandManager, Snapshot History, and Lifecycle Events

**Goal:** Make Manager the atomic execute, history, revision, event, undo/redo, merge and host-reset authority.

**Requirements:** R1, R7, R10-R11, R14-R22; F1, F3-F5; AE3-AE4, AE6.

**Dependencies:** U1.

**Files:**

- Create `packages/editor-core/src/commands/commandManager.ts`.
- Create `packages/editor-core/src/commands/history.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Create `packages/editor-core/src/commands/__tests__/command-manager.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/history-merge-window.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/history-undo-redo.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-capability-selectors.test.ts`.

**Approach:**

- Store canonical normalized document, document revision, bounded past/future entries, merge anchor and a cached frozen public snapshot inside Manager.
- Port the behavioral assertions in the old headless history tests to Manager semantics during U2; keep the legacy module only until its remaining production callers migrate, then remove it in U5.
- Execute against an isolated draft, validate and compare before committing; preserve every Manager field on thrown, invalid and no-op outcomes.
- Keep the current history limit of 50 and merge window of 800ms, with an injected clock for deterministic tests.
- Merge only exact metadata matches, retaining the first `before` and newest `after`; expose `breakMerge()` for transient context changes.
- Undo/redo restore stored snapshots and publish one document event carrying the original entry command type. Host reset always clears both stacks and merge state; it publishes a lifecycle document event only when the normalized document changes, while an equal reset still notifies snapshot/capability subscribers.
- Reject synchronous manager reentry while dispatching a document event.

**Execution note:** Implement the manager contract test-first with fake commands before migrating any production domain mutator.

**Patterns to follow:** Existing history constants and snapshot semantics in `packages/editor-core/src/headless/history.ts`; listener snapshot caching pattern in the React controller, without sharing mutable references.

**Test scenarios:**

1. Covers F1. A changed command performs one canonical commit, creates one history entry, increments document revision once and emits one frozen event.
2. Covers F5 / AE4. A command throw, invalid draft and normalized no-op leave current document, past, future, merge metadata, revision and event count structurally unchanged.
3. Covers AE3. Same type, sorted target set, merge group and injected time window merge into one entry with first before/latest after.
4. Different type, target, group, timeout, intervening changed command, `breakMerge`, undo, redo and reset start a new merge chain; failure/no-op keep the current anchor.
5. History evicts the oldest entry after 50 changed commands while undo/redo remain symmetric.
6. A changed command after undo clears future; failure/no-op after undo preserves future.
7. Empty-stack undo/redo returns no-op without revision or event changes.
8. A non-empty undo and redo each restore the exact snapshot, increment document revision once and emit exactly one event with the original command type.
9. Covers AE6. A changed host reset commits once, clears both stacks and merge state, emits one lifecycle event and cannot restore the prior project with undo.
10. A listener attempting nested execute/undo/reset gets a structured reentry failure and cannot corrupt ordering or history.
11. A throwing listener is reported separately, other listeners still run, and the changed command remains committed with a successful result.
12. Manager construction starts at revision 0 without an event; resetting to an equal document still clears history and merge, but only snapshot/capability subscribers run and document revision/event stay unchanged.
13. Mutating a document or result obtained from Manager snapshot, event or command execution cannot change live document or stored history.

**Verification:** The manager contract proves changed/no-op/failure, bounded history, merge, undo/redo, lifecycle reset, event count and runtime read-only guarantees independently of Vue or React.

### U3. Migrate Canvas, Node Content, Binding, Rules, Datasets, and Import Commands

**Goal:** Replace content-oriented persistent mutators with named deterministic Commands backed by history-free internal primitives.

**Requirements:** R2, R6-R11, R16-R19; F1, F4-F5; AE4, AE6.

**Dependencies:** U1, U2.

**Files:**

- Create `packages/editor-core/src/commands/canvasCommands.ts`.
- Create `packages/editor-core/src/commands/nodeCommands.ts`.
- Create `packages/editor-core/src/commands/runtimeCommands.ts`.
- Create `packages/editor-core/src/commands/documentCommands.ts`.
- Modify `packages/editor-core/src/headless/canvas.ts`.
- Modify `packages/editor-core/src/headless/node.ts`.
- Modify `packages/editor-core/src/headless/dataBinding.ts`.
- Modify `packages/editor-core/src/headless/runtimeStyle.ts`.
- Modify `packages/editor-core/src/headless/runtimeDatasets.ts`.
- Modify `packages/editor-core/src/headless/document.ts`.
- Create `packages/editor-core/src/commands/__tests__/content-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/canvas-and-snapping-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/material-node-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/runtime-datasets-actions.test.ts`.

**Approach:**

- Remove checkpoint/history and selection/session reads from domain primitives; primitives receive a document draft plus explicit payload.
- Add named factories for canvas settings, node creation/text/business fields, binding CRUD, visual-rule CRUD, dataset CRUD/enable/reorder/duplicate and user document replacement.
- Allocate every node, binding, rule, dataset and dataset-entry ID while building the immutable Command; redo uses the stored after snapshot.
- Make missing targets and already-normalized values deterministic no-ops instead of partial failures.
- Keep snapping outside canvas Commands because it is transient session configuration.

**Patterns to follow:** Current normalization behavior and domain-specific tests in the corresponding `headless` modules; existing draft-based UI payload shapes where they already represent a completed intent.

**Test scenarios:**

1. Each command family covers changed, missing-target no-op, normalized no-op and execute→undo→redo document equality.
2. Add-node uses a frozen material payload and preallocated node/binding IDs; later material or selection changes cannot alter its result.
3. Binding/rule/dataset create and duplicate commands never call `crypto.randomUUID()` during execute and replay identical IDs through redo.
4. Dataset reorder and enable edits affect one intended dataset and form one history entry each.
5. Canvas grid and fixed-size updates validate boundary values and do not include snapping changes in document history.
6. Covers F4 / AE6. A parsed user import executes as one replace command, undo restores the prior document, and importing an equal document is no-op.
7. File cancellation, read failure and parse failure are proven to occur before command creation in shell integration tests; no Manager state changes here.

**Verification:** Every content-oriented raw mutator has a named Command equivalent, all generated identities are fixed before execute, and existing domain behaviors pass through Manager.

### U4. Migrate Visual Geometry, Layer, Pipe, Paste, and Delete Commands

**Goal:** Express spatial and structural edits as atomic commands with explicit target sets and group-level history.

**Requirements:** R2, R6-R17, R20; F1-F3, F5; AE1, AE3-AE5.

**Dependencies:** U1, U2; U3 for shared node creation/normalization helpers.

**Files:**

- Create `packages/editor-core/src/commands/geometryCommands.ts`.
- Create `packages/editor-core/src/commands/layerCommands.ts`.
- Create `packages/editor-core/src/commands/pipeCommands.ts`.
- Create `packages/editor-core/src/commands/clipboardCommands.ts`.
- Modify `packages/editor-core/src/headless/nodesVisual.ts`.
- Modify `packages/editor-core/src/headless/geometry.ts`.
- Modify `packages/editor-core/src/headless/layer.ts`.
- Modify `packages/editor-core/src/headless/pipes.ts`.
- Modify `packages/editor-core/src/headless/pipeStyle.ts`.
- Modify `packages/editor-core/src/headless/clipboard.ts`.
- Create `packages/editor-core/src/commands/__tests__/spatial-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/nodes-visual-patch.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/geometry-layer-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/pipe-style-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/clipboard-copy-paste.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/clipboard-delete-selected.test.ts`.

**Approach:**

- Replace selection-driven helpers with explicit sorted target IDs for move, transform, appearance, visibility, nudge, align, distribute, match-size and layer operations.
- Keep final multi-node visual patches in one Command and one history entry; declare merge metadata only for intended high-frequency commands such as nudge.
- Create and edit pipes using final validated world points and style payloads; unfinished pipe gestures never create Commands.
- Keep copy as a session clipboard action. Build paste commands from a frozen clipboard snapshot with every cloned node/binding/rule ID preallocated; return selection hints only after changed commits.
- Delete all targets atomically and let undo restore the document without restoring historical selection.

**Patterns to follow:** Current multi-node geometry calculations, layer ordering rules, pipe point normalization and paste-offset semantics; do not move these rules into framework code.

**Test scenarios:**

1. Covers AE1. A multi-node move/transform command commits final visuals once and undo restores all nodes together.
2. Covers AE3. Repeated nudge for the same canonical target set merges; reordered IDs still match, while a changed target or intervening command creates another entry.
3. Align, distribute, match-size and layer batch operations are atomic and missing/insufficient target sets are no-op.
4. Pipe create requires at least two normalized finite world points, returns the preallocated pipe ID, and pipe geometry/style updates undo independently.
5. Covers AE5. Paste adds the complete cloned group in one entry, returns a hint containing new node IDs, and undo removes the group without restoring prior selection.
6. Command creation followed by clipboard or selection changes does not redirect paste/delete/geometry targets.
7. Delete skips already-missing IDs without partially corrupting the batch and clears only invalid current selection through the shell coordinator.
8. Failure in any batch primitive leaves all targeted nodes and history unchanged.

**Verification:** All spatial/structural command tests use explicit targets, preserve existing calculation semantics and prove group atomicity, deterministic IDs, selection-hint boundaries and undo/redo.

### U5. Replace Public Headless State and Hotkey Write Paths

**Goal:** Expose a manager-backed, runtime-read-only core facade plus transient session actions, and remove every public bypass.

**Requirements:** R1-R5, R9, R20-R23; F3; AE5, AE7.

**Dependencies:** U2-U4.

**Files:**

- Modify `packages/editor-core/src/headless/state.ts`.
- Remove `packages/editor-core/src/headless/history.ts` after all command families and shell callers compile against Manager.
- Modify `packages/editor-core/src/headless/selection.ts`.
- Modify `packages/editor-core/src/headless/materials.ts`.
- Modify `packages/editor-core/src/headless/selectors.ts`.
- Modify `packages/editor-core/src/headless/hotkeys.ts`.
- Modify `packages/editor-core/src/headless/index.ts`.
- Modify `packages/editor-core/src/index.ts`.
- Modify `packages/editor-core/src/headless/__tests__/state-init.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/selection-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/tool-and-text-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/hotkeys-guard-rules.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/hotkeys-resolver.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/hotkeys-window-lifecycle.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-public-api.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-h2-public-api.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-panel-public-api.test.ts`.
- Modify `packages/editor-core/src/__tests__/public-api-exports.test.ts`.

**Approach:**

- Split document snapshot/capabilities from serializable transient session state; remove `history` and writable document fields from public `HeadlessState` or replace that type entirely.
- Publicly export Manager construction, immutable command factories, readonly snapshots, execute/undo/redo/reset/break-merge and pure selectors.
- Keep selection, active tool, snapping, materials and clipboard session actions separate; selection/context mutations call `breakMerge()` and reconcile IDs against the latest document.
- Replace hotkey functions that accept writable state with a dispatch port and capability getter. Preserve copy/session behavior and input/contenteditable guards.
- Delete raw document mutators, manual checkpoint, old history/apply functions and writable document interfaces from both headless and root exports.

**Execution note:** Add negative public API expectations before deleting exports so compilation failures identify every remaining consumer.

**Patterns to follow:** Pure hotkey resolver and guard logic already isolated in `hotkeys.ts`; package root is the only supported export path.

**Test scenarios:**

1. Covers AE7. Root/headless exports contain the new Manager/Command API and do not contain raw mutators, checkpoint, old undo/redo/apply or writable document state types.
2. Manager snapshots, event documents and composed facade snapshots cannot be mutated through nested references.
3. A forged object with command-like metadata or an `apply` callback is rejected and cannot alter the Manager document.
4. Selection, tool, snapping, materials, clipboard copy and runtime capability changes do not add history, increment document revision or emit document events.
5. Selection and tool/context changes interrupt an active merge chain without modifying document history.
6. Hotkey copy only updates clipboard; paste/delete/nudge/visibility dispatch Commands; undo/redo dispatch Manager operations.
7. Editable target, native text selection, modifier and single-window-listener guard behavior remains unchanged.
8. Undo/redo/reset filter invalid current selection but never restore selection from history.
9. The core Stage bridge turns a completed intent into one Command execution while preview-only callbacks leave Manager state unchanged.

**Verification:** No package consumer can import or obtain a writable document path from editor-core, while transient state and hotkey behavior remain available through explicit non-document channels.

### U6. Complete the Stage Preview, Commit, and Cancel Protocol

**Goal:** Ensure every continuous canvas gesture previews locally, commits one final intent, and restores its visual baseline on every cancellation path.

**Requirements:** R4, R7, R12-R13; F2; AE1-AE2. U7/U8 complete the Manager, selection and event assertions for these acceptance examples.

**Dependencies:** U1 for immutable intent payloads; may proceed in parallel with U3-U5.

**Files:**

- Modify `packages/editor-core/src/stage/createStage/input.ts`.
- Modify `packages/editor-core/src/stage/createStage/inputPointerMove.ts`.
- Modify `packages/editor-core/src/stage/createStage/pipeEdit.ts`.
- Modify `packages/editor-core/src/stage/transformerController.ts`.
- Modify `packages/editor-core/src/stage/textEditOverlay.ts`.
- Modify `packages/editor-core/src/stage/createStage/publicTypes.ts`.
- Modify `packages/editor-core/src/createStage.ts`.
- Modify `packages/editor-core/src/__tests__/createStage-contract.test.ts`.

**Approach:**

- Model node drag, transformer and pipe edit as preview sessions with captured baseline, active target set, one commit callback and idempotent cancel/revert.
- Keep pointermove/transform updates inside Konva; emit only final resolved intent payloads on pointerup/transformend/pipe finish/text blur or Enter.
- Cancel drag, transform and pipe previews on Escape, pointercancel, window blur, Stage destroy, edit-to-readonly mode, tool change or host reset. Text overlay blur, including window deactivation, remains a single commit terminal; Escape remains its cancel terminal.
- Expose one Stage handle cancellation operation so Vue/React can revert an active preview before host reset or shell teardown.
- When canonical `setNodes` arrives during a preview, Stage checks the active target IDs. If any disappeared, it terminates without commit and adopts the incoming canonical rendering instead of restoring a deleted node.
- Prevent double commit from overlapping terminal events such as pointerup plus blur or Enter plus blur.
- Stage continues to communicate through callbacks; Vue/React CanvasHost turns completed payloads into shared Commands, preserving the existing store-independent Stage boundary.

**Patterns to follow:** Existing drag preview in `inputPointerMove.ts`, pipe edit preview, and text overlay Enter/blur/Escape behavior; Stage must remain independent of Pinia and React.

**Test scenarios:**

1. Covers AE1. Repeated pointermove/transform events only change Konva preview and emit no completed intent; the terminal event emits one final payload.
2. Covers AE2. Escape during drag, transform, pipe edit or text edit restores the baseline and emits no commit callback.
3. Pointercancel, window blur, Stage destroy, mode/tool switch and host reset cancel drag/transform/pipe sessions exactly once and restore preview state.
4. Text blur or Enter commits once; Escape cancels once; a window-deactivation blur follows the commit path and a later terminal event is ignored.
5. Canonical node sync that removes any active target discards the preview without commit and leaves Stage equal to the incoming snapshot.
6. Pointerup/transformend/pipe finish/text blur or Enter each emit at most one completed intent even when another terminal event follows.
7. Pipe completion with fewer than two normalized finite points and unchanged transforms emit no persistent intent.

**Verification:** Stage contract tests prove preview emits no persistent intent, each successful gesture has one terminal payload, and every cancellation or canonical-sync path returns Konva to the correct rendering without importing Manager or framework state.

### U7. Migrate React Controller, Canvas Host, Hotkeys, and Control Drafts

**Goal:** Make the React package a thin Manager-backed shell with correct transient notifications and one-commit UI controls.

**Requirements:** R2-R5, R9, R12-R13, R19-R23; F1-F5; AE1-AE7.

**Dependencies:** U5, U6.

**Files:**

- Modify `packages/editor-react/src/controller/editorController.ts`.
- Modify `packages/editor-react/src/controller/editorControllerContext.tsx`.
- Modify `packages/editor-react/src/index.ts`.
- Modify `packages/editor-react/src/CanvasHost.tsx`.
- Modify `packages/editor-react/src/ReactEditorShell.tsx`.
- Modify `packages/editor-react/src/utils/stageSync.ts`.
- Modify `packages/editor-react/src/hooks/useEditorHotkeys.ts`.
- Modify persistent draft hooks under `packages/editor-react/src/hooks/`.
- Modify `packages/editor-react/src/hooks/useRuntimeDatasetPolling.ts`.
- Modify `packages/editor-react/src/components/EditorToolbar.tsx`.
- Modify persistent controls under `packages/editor-react/src/components/panels/` and `packages/editor-react/src/components/datasets/`.
- Modify `packages/editor-react/src/__tests__/editor-controller.test.ts`.
- Modify `packages/editor-react/src/__tests__/editor-controller-hooks.test.tsx`.
- Modify `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`.
- Modify `packages/editor-react/src/__tests__/panel-drafts.test.ts`.
- Modify `packages/editor-react/src/__tests__/panels-behavior.test.tsx`.
- Modify `packages/editor-react/src/__tests__/runtime-datasets-ui.test.tsx`.
- Modify `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`.
- Modify `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`.

**Approach:**

- Let the controller privately own one Manager and transient session state; replace `headlessState` with frozen document/session projections and Manager capabilities.
- Remove `runWriteIntent`, manual checkpoint/history policy and unconditional document notifications. Split Manager `documentRevision` from controller `viewRevision`; any Manager snapshot or transient session change invalidates the cached combined snapshot once for `useSyncExternalStore`.
- Route all controller persistent actions and CanvasHost completed Stage intents through shared Command factories; apply selection hints only after changed results.
- Replace the ambiguous `applyDocument` history policy with explicit user-import Command and host reset methods.
- Classify every persistent React control: checkbox/select commits immediately; slider/range/color input updates a transient control and Stage projection, then commits once on release/change, keyboard keyup or blur; typed text/number drafts commit on blur/Enter. Every session uses a baseline and terminal latch so Escape, target/selection/mode/document change, reset or unmount restores canonical rendering and suppresses later terminal events.
- On a failed form Command or failed Stage intent, resynchronize the affected draft/preview from the latest Manager snapshot without a second execute or selection hint.
- Let runtime dataset connectors observe each committed current configuration, including undo/redo restores, while keeping connector requests and returned runtime values outside Command/history.
- Keep PNG export, file reading, materials, binding values, copy and mode/tool state outside Manager.

**Execution note:** Characterize current controller snapshot notifications and panel draft behavior before removing `runWriteIntent`, then update expectations to the Product Contract.

**Patterns to follow:** Existing geometry, device, binding, pipe and dataset draft hooks; existing `useSyncExternalStore` listener/cached snapshot discipline.

**Test scenarios:**

1. One persistent action produces one Manager entry, one document revision, one document event and one coherent React snapshot notification.
2. Selection, mode, materials and binding-value changes refresh React views without changing document revision or document event count.
3. Covers AE1-AE2. CanvasHost drag/transform/pipe/text completed intents create one Command; cancellation creates none and restores Stage state.
4. Covers AE4. Failed/no-op actions do not emit `onDocumentChange`, clear redo or apply selection hints; failed form/Stage intents restore canonical visible values without retry.
5. Covers AE5. Paste selects new IDs after the document commit; undo removes them and does not restore old selection.
6. Covers AE6. Valid user import is undoable; file cancel/read/parse failure does nothing; host document replacement clears history.
7. Checkbox/select controls commit immediately; continuous controls visibly preview in both control and canvas without document/history/revision changes, then release/change, keyboard keyup or blur commits once.
8. Escape, pointercancel, target/selection/mode/document change, host reset and unmount restore every dirty draft/preview; subsequent blur/change cannot commit the canceled session.
9. Undo/redo of runtime dataset configuration lets the connector reconcile the restored current config, but requests/results never enter history or create another document event.
10. Hotkey guards remain intact while persistent actions route through Commands and copy remains session-only.

**Verification:** React tests and playground build pass with no imports of removed raw mutators, no document notification on transient/no-op paths, and all persistent UI controls obey one-intent/one-command behavior.

### U8. Reshape the Vue Store and Migrate Vue Canvas/UI Controls

**Goal:** Replace Vue's independent document/history implementation with a serializable Manager-backed projection and the same command/commit semantics as React.

**Requirements:** R2-R5, R9, R12-R13, R19-R23; F1-F5; AE1-AE7.

**Dependencies:** U5, U6.

**Files:**

- Modify `packages/editor/src/stores/editor.store.ts`.
- Modify `packages/editor/src/stores/editorStoreContext.ts`.
- Modify `packages/editor/src/stores/editor/actions/index.ts` and persistent actions under `packages/editor/src/stores/editor/actions/`.
- Modify `packages/editor/src/stores/editor/factories.ts`.
- Modify `packages/editor/src/stores/editor/normalize.ts`.
- Modify `packages/editor/src/canvas/CanvasHost.vue`.
- Modify `packages/editor/src/app/composables/useGlobalHotkeys.ts`.
- Modify persistent draft composables under `packages/editor/src/app/composables/`.
- Modify `packages/editor/src/app/composables/useRuntimeDatasetPolling.ts`.
- Modify `packages/editor/src/app/components/EditorToolbar.vue`.
- Modify persistent controls under `packages/editor/src/app/components/panels/` and `packages/editor/src/app/components/datasets/`.
- Remove `packages/editor/src/stores/editor/actions/history.actions.ts` after callers migrate.
- Replace `packages/editor/src/stores/editor/actions/document.actions.ts` with explicit import/reset actions or remove it.
- Modify `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`.
- Modify `packages/editor/src/__tests__/useGlobalHotkeys-thin-wrapper.test.ts`.
- Modify `packages/editor/src/__tests__/runtime-dataset-drafts.test.ts`.
- Modify `packages/editor/src/__tests__/runtime-dataset-polling.test.ts`.
- Modify `packages/editor/src/__tests__/editor-public-api-compat.test.ts`.
- Modify `packages/editor/src/__tests__/editor-index-export-parity.test.ts`.
- Modify `apps/playground/src/App.vue`.
- Modify `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`.

**Approach:**

- Convert the dynamic Pinia definition to a setup-store shape or equivalent closure so Manager is private and never enters `$state`; expose only serializable transient refs plus frozen/computed document projections and capabilities.
- Remove Vue `history`, manual checkpoint, direct canvas/node/geometry/pipe/clipboard mutations and the Vue-only `addDemoNode` bypass.
- Route store actions, playground demo-node actions, CanvasHost completed Stage intents, material drop, toolbar import and hotkeys through the same core command factories as React.
- Reconcile selection after Manager results while preserving session-only copy, tools, snapping, materials and runtime data.
- Audit all Vue persistent controls with the same discrete/draft/continuous classification, transient Stage projection, baseline, terminal latch and cancellation matrix used by React.
- On failed form/Stage Commands, restore drafts and Stage rendering from the canonical Manager snapshot without retrying; let dataset connectors reconcile restored current configurations without recording requests/results in history.

**Execution note:** Characterize the store's public projections first; then make direct `$patch`/nested document writes ineffective against Manager before deleting legacy actions.

**Patterns to follow:** Current dynamic store-ID cache and scoped store context; existing geometry, binding, device and dataset draft composables; Pinia state must stay serializable JSON.

**Test scenarios:**

1. Manager is absent from Pinia `$state`, while document/session projections used by components remain serializable and reactive.
2. Direct nested writes or `$patch` attempts cannot change Manager export, history, revision or subsequent undo result.
3. All former direct actions, including demo node, geometry, pipe, paste/delete and document import, execute named Commands.
4. Covers AE1-AE2. Vue CanvasHost commits each completed Stage gesture once and commits nothing for every cancellation path.
5. Covers AE4-AE6. failure/no-op/redo, paste selection hint, undo/redo, user import and host reset match the core contract.
6. Discrete controls commit immediately; range/color previews update control and canvas without changing Manager, then release/change, keyboard keyup or blur commits once; typed text/number commits on blur/Enter.
7. Escape, pointercancel, target/selection/mode/document change, host reset and unmount restore every dirty draft/preview; later blur/change cannot commit the canceled session.
8. Invalid values, missing targets and validation failures restore canonical form/Stage values with no history, revision, event or automatic retry.
9. Undo/redo of runtime dataset configuration reconciles the connector to the restored config without putting requests or returned values in history.
10. Hotkeys dispatch Manager operations or Commands while copy, tool and selection remain session-only.
11. Public Vue exports and all playground consumers no longer promise or call legacy raw state/history/demo actions and compile against the new editor-core API.

**Verification:** Vue package tests and playground build pass with a private Manager, serializable Pinia state, no independent history/direct document mutation and control behavior equivalent to React.

### U9. Prove Cross-Framework Parity and Update Architecture Documentation

**Goal:** Close the migration with shared contract fixtures, negative bypass checks, workspace gates and durable documentation of the new boundary.

**Requirements:** R1-R5, R21-R23; all Success Criteria; AE7.

**Dependencies:** U1-U8.

**Files:**

- Create a test-only shared command-sequence fixture under `packages/editor-core/src/__tests__/fixtures/`.
- Create `packages/editor-react/src/__tests__/command-manager-parity.test.tsx`.
- Create `packages/editor/src/__tests__/command-manager-parity.test.ts`.
- Modify test-only aliases in `packages/editor-react/vitest.config.ts` and `packages/editor/vitest.config.ts` if the shared fixture requires them.
- Modify `packages/editor-core/src/__tests__/public-api-exports.test.ts`.
- Modify `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`.
- Modify `packages/editor/src/__tests__/editor-public-api-compat.test.ts`.
- Modify `docs/architecture.md`.
- Modify `docs/decisions.md`.
- Modify `docs/integration.md`.

**Approach:**

- Run the same frozen initial document and intent payloads through React and Vue public actions: canvas edit, multi-node move, merged nudge, paste with selection hint, delete, undo/redo, user import and host reset.
- Compare exported document, canUndo/canRedo, document revision, event operation/type sequence and event count against one shared expected trace.
- Add source/public-contract checks ensuring every persistent path reaches `CommandManager.execute`, undo/redo or host reset and no old symbol is exported.
- Document public construction, command execution, import vs host reset, transient exclusions, preview-then-commit, history semantics and the breaking migration boundary.
- Run all package, workspace build and browser smoke gates; remove old write paths made unreachable by this cutover plus temporary adapters, experiments and compatibility helpers introduced during implementation.

**Patterns to follow:** Existing public export contract tests, Vue/React parity tests and architecture decision style in `docs/architecture.md` and `docs/decisions.md`.

**Test scenarios:**

1. Covers AE7. Vue and React execute the shared sequence and produce deeply equal documents after every step.
2. Both shells expose identical canUndo/canRedo transitions, document revision values and event operation/type/count traces.
3. Paste applies the same preallocated IDs and selection hint; undo/redo and import/reset coordinate selection consistently.
4. The fixture includes failure and normalized no-op with redo available; neither shell changes future, revision or event count.
5. Runtime and type-level public API checks prove raw mutators, writable document state, checkpoint and old apply/history symbols are absent.
6. Vue and React playground smoke flows cover drag commit/cancel, panel draft commit/cancel, paste/delete and undo/redo without console errors.

**Verification:** The shared scenario, full test suites, build/type/lint/format gates and both browser playgrounds agree on the new architecture with no bypass or compatibility residue.

---

## Verification Contract

### Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| Core focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__` | Document values, Manager contract and command families. |
| Core full | `pnpm --filter @ek-aiot/2d-editor-core test` | Existing Stage, codec, runtime and headless behavior after API replacement. |
| React full | `pnpm --filter @ek-aiot/2d-editor-react test` | Controller, Stage bridge, drafts, hotkeys, imports and parity. |
| Vue full | `pnpm --filter @ek-aiot/2d-editor test` | Pinia projection, CanvasHost, drafts, hotkeys, imports and parity. |
| Playground tests | `pnpm -C apps/playground test && pnpm -C apps/react-playground test` | Consumer integration against published package surfaces. |
| Type safety | `pnpm typecheck` | No legacy API callers or writable-state type leaks remain. |
| Lint | `pnpm lint` | Strict TypeScript/Vue style and no explicit `any`. |
| Formatting | `pnpm format:check` | Repository formatting contract. |
| Build | `pnpm build` | ESM packages, declaration output and both playground consumers build. |

Targeted tests should run after each U-ID. All rows are mandatory after U9; a focused pass does not replace the full package and workspace gates.

### Behavioral Browser Gate

Run `pnpm dev` for the Vue playground and `pnpm dev:react` for the React playground, using a different free port if necessary. In both shells verify:

1. Drag and transform several nodes: pointer movement previews, completion adds one undo step, and Escape/blur cancellation restores the original document.
2. Edit a text/number field and a continuous color/opacity/size control: blur/Enter or release commits once, while Escape cancels.
3. Copy/paste and delete a multi-selection: each persistent intent is atomic, selection hints apply only after success, and undo/redo restores the expected document without restoring old selection.
4. Import a valid document and undo it; then perform a host document replacement and confirm old history is unavailable.
5. Observe no console errors, duplicate commits, stale Stage preview or Vue/React behavioral difference.

### Traceability Gate

- Every R-ID must be cited by at least one U-ID; all F-ID and AE-ID behavior must appear in unit test scenarios or the shared parity fixture.
- Public API tests must contain both positive assertions for Manager/Command APIs and negative assertions for every removed mutator/history/apply symbol.
- Repository search for `checkpointHistory`, `captureHistoryCheckpoint`, `runWriteIntent`, writable `HeadlessState` document fields and direct persistent Pinia writes must return no production bypasses.

---

## Definition of Done

### Global Completion

- `CommandManager` is the only live `EditorDocument` writer and the only owner of history, document revision and document-change events.
- All existing persistent edits in core, Stage integrations, React and Vue execute named Commands or the explicit host reset lifecycle method.
- changed, no-op, failure, merge, undo, redo, user import and host reset satisfy the Product Contract and shared parity trace.
- External snapshots are runtime-read-only; selection, tools, viewport, snapping, materials, clipboard contents and runtime values remain outside document history.
- Old mutators, checkpoint/history/apply APIs, writable document state and duplicate Vue/React history/event logic are removed without compatibility wrappers.
- Every automated and browser gate in the Verification Contract passes.
- Architecture and integration docs describe the new public boundary and breaking migration semantics.
- Dead code, temporary adapters, abandoned experiments and unused compatibility helpers created during implementation are removed from the final diff.

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | Document clone/normalize/validate/equal/freeze and immutable Command contracts are deterministic and tested. |
| U2 | Manager contract proves atomic execute, bounded history, merge, revision/events, undo/redo, reset and non-reentry. |
| U3 | Canvas/content/binding/rule/dataset/import intents use named Commands with IDs fixed before execute. |
| U4 | Geometry/layer/pipe/paste/delete edits are explicit-target, batch-atomic and undoable as one intent. |
| U5 | Public core exports expose only Manager/Command/readonly/session channels and hotkeys cannot write raw document state. |
| U6 | Every continuous Stage interaction has one commit path and complete cancel/revert coverage. |
| U7 | React has no document write wrapper/history policy, separates view/document revisions and classifies all persistent controls. |
| U8 | Vue Manager stays outside serializable Pinia state, duplicate history/direct writes are gone and controls match React semantics. |
| U9 | Shared parity, negative API checks, docs, workspace gates and browser smoke all pass with no migration residue. |
