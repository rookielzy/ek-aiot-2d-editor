---
title: Content and Document Command Migration - Plan
type: refactor
date: 2026-07-18
topic: editor-core-content-document-commands
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u3
execution: code
---

# Content and Document Command Migration - Plan

## Goal Capsule

- **Objective:** 细化并完成父计划 U3，把画布配置、节点内容、业务绑定、视觉规则、runtime datasets 与用户文档导入迁为确定性的领域 Command，并让 legacy headless 写路径暂时复用同一组 history-free primitives。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract、KTD2、KTD3、KTD8、KTD9、KTD12、KTD13、KTD15 与 U3 是行为权威；本文只细化 U3，不改变父计划范围。
- **Execution profile:** Deep；新增完整内容命令目录并重构六个 legacy mutation domain，但不迁移框架调用者、不切换 package root，也不删除旧 history。
- **Stop conditions:** 如果实现必须改变 `EditorDocument` schema、U1 issuer/value contract、U2 Manager transition contract，或需要提前迁移 geometry/layer/pipe/clipboard、public facade、Stage、React 或 Vue，停止并回到父计划确认。
- **Tail ownership:** 实施者负责本文全部 U-ID、Verification Contract 与 Definition of Done；父计划 U4-U9 仍由父计划继续跟踪。
- **Open blockers:** 无。

---

## Product Contract

### Summary

本计划覆盖父计划 U3 的完整内容型命令范围：画布配置、节点创建与文本/设备信息、数据绑定、视觉规则、runtime datasets 和用户导入。
新 Command 通过 U2 `CommandManager` 执行，旧 headless API 在父计划 U5 删除前只作为调用同一 history-free primitive 的兼容包装器保留；React、Vue、Stage 与文件 I/O 接线不在本计划中迁移。

### Problem Frame

U1/U2 已经交付 deterministic document values、opaque Command issuer 和唯一的 Manager execute/history/event 状态机，但 production domain edits 仍全部停留在 legacy `HeadlessState` mutator 上。
这些 mutator 自行读取 session state、调用 `crypto.randomUUID()`、写 checkpoint 并直接替换 state fields，因此还不能被 Manager 安全复用，也不能证明创建后 intent 不受 material、dataset draft 或其他外部对象变化影响。

U3 的职责不是删除旧 API，而是建立第一批 production domain Commands，并把业务规则从 checkpoint 机制中拆出。
这个过渡边界必须同时满足两件事：后续 U7/U8 能直接消费稳定的 command factory，当前 React/Vue 调用者又能继续通过 legacy wrappers 编译和保持既有文档结果，直到父计划 U5-U8 完成切换。

### Requirements

以下 ID 是本文局部需求；括号中的父计划 ID 保留原始追踪关系。

**Command coverage and authority**

- R1. commands layer 必须为所有 U3 持久化意图提供具名 factory：canvas settings、node add/text/device、binding CRUD、visual-rule CRUD、dataset add/update/duplicate/remove/enable/reorder 和 user document replacement。（parent R2, R6）
- R2. 每个 factory 必须签发 U1 opaque `DocumentCommand`，且 public descriptor 不携带 mutable draft callback、通用 patch 或 legacy state reference。（parent R1, R6）
- R3. 每个 executor 只能调用同步、本地、history-free document primitive；不得读取 selection、materials、clipboard、runtime values，或调用 network、file、DOM、Konva、timer 与 random APIs。（parent R5, R8）
- R4. 每个实际 changed execute 必须由 U2 Manager 形成一条原子 history transition、一次 revision 和一次 document event；U3 factory 不自行 checkpoint、清 redo 或发布通知。（parent R7, R16-R18, R21）

**Deterministic intent and identities**

- R5. Factory 必须在 execute 前投影并冻结 material、binding、rule、dataset 和 replacement document payload；调用方之后修改原对象不得改变执行结果。（parent R8, KTD2）
- R6. 新 node、binding、rule、dataset 以及 duplicated dataset request entries 的 ID 必须在 factory 创建 Command 时完成分配；execute、undo 与 redo 均不得生成身份。（parent R6, R8）
- R7. Add-from-material 可以在 execute 时依据当前 document 计算 top z-index，但 material definition、drop point、node ID 与默认文本必须在 factory 阶段固定。（parent R6-R8）
- R8. Missing target、identity collision、duplicate visual-rule target、clamped-equal reorder 和 normalized-equal payload 必须得到 deterministic no-op，不得产生部分写入、history、revision 或 event。（parent R10-R11, R17）

**Domain behavior**

- R9. Canvas Commands 必须保留 fixed-size、grid size/opacity/stroke-width 的现有 clamp 语义；snapping 继续留在 transient session channel，不得出现 canvas Command。（parent R2, R5, R11）
- R10. Node Commands 必须保留 material centering、minimum size、type-aware visual defaults、multiline fallback、text-node guard 与 device-info normalization；successful add 返回新 node ID 和 replace-selection hint。（parent R2, R6, R9）
- R11. Binding Commands 必须保留 default binding shape、normalization、node-local identity 与 add/update/remove 语义；successful add 返回预分配 binding ID。（parent R2, R6, R9）
- R12. Visual-rule Commands 必须保留每个 target 最多一条 rule、target-specific default、case normalization 与空 runtime style 清理语义；successful add 返回预分配 rule ID。（parent R2, R6, R9）
- R13. Dataset Commands 必须保留 default dataset、ordered collection、patch normalization、duplicate-after-source、index clamp、enable 与 removal 语义；duplicate 必须使用 factory-time frozen source payload并重分配 dataset/query/header IDs。（parent R2, R6-R8）
- R14. User replacement Command 必须接收已经解析的有效 `EditorDocument`，把完整 document 作为一个可撤销意图提交；equal import 是 no-op，undo/redo 恢复准确 before/after document。（parent R19, F4, AE6）

**Migration boundary and parity**

- R15. Legacy headless mutator 在父计划 U5 前必须保留当前 root/headless export、return 与 checkpoint behavior，但其领域计算必须改为调用 U3 history-free primitives；dataset duplicate 按 R13 有意刷新 copied request-entry IDs，是唯一明确的文档值兼容例外。（parent R3, R12）
- R16. Commands barrel 必须显式导出 public-safe factories 和必要 output types，同时继续隐藏 issuer、executor、ID allocator、history-free primitives 与 mutable draft types；package root 在本文中不得新增 Manager/Command exports。（parent R1, R3, R12-R13）
- R17. 新 Command 与对应 legacy wrapper 在相同初始 document、固定身份和等价输入下必须产生相同 canonical `EditorDocument`；text content 虽然当前位于 visual module，仍属于本文 node-content scope。（parent R2, R6, R23）
- R18. File selection、read、JSON parse、overwrite confirmation、import feedback、selection reconciliation 与 React/Vue wiring 必须留在 shell；本文只交付 core replace Command 及其 Manager contract tests。（parent R4-R5, R19-R20）

### Key Flows

- F1. **Create and execute content intent:** Shell 从 readonly snapshot 与 transient dependencies 构造领域 Command；factory 固定 payload/IDs；Manager 在 isolated draft 调用 primitive，并裁决 changed/no-op/failure。
- F2. **Missing or stale target:** Command 创建后目标被移除、同 target rule 已存在或新 ID 已冲突；executor 不修改 draft，Manager 返回 no-op并保持 redo/revision/event。
- F3. **Legacy parity transition:** Legacy wrapper 在 mutation 前 checkpoint，再调用与 Command 相同的 history-free primitive；新旧路径的 canonical document 结果相同，但 history authority 仍分别保留到后续 cutover。
- F4. **User import:** Shell 在 Command 外完成 file read、parse 与 confirm；有效 document 被 factory 隔离并作为一条 replacement Command execute，undo 恢复 import 前 document。
- F5. **Undo/redo:** U2 Manager 直接恢复 U3 Command history entry 的 snapshots，不重新运行 primitive、不重新分配 ID，也不重放 runtime connector 或文件副作用。

### Acceptance Examples

- AE1. **Covers R4, R8-R9.** Given redo 可用，when canvas fixed size 被 clamp 后与 current 相等或 scalar input 无法形成有效编辑，then Manager state 与 redo 保持不变；when clamp 后 changed，then只产生一条可撤销记录。
- AE2. **Covers R5-R7, R10.** Given add-node Command 已从 material 构造，when 原 material 被修改且 document 增加其他节点后再 execute，then新节点仍使用 factory-time material/default/ID，并按 execute-time current document 取得 top z-index。
- AE3. **Covers R8, R11-R12.** Given binding/rule Command 指向缺失 node、缺失 child ID 或已存在的 rule target，when execute，then返回 no-op；given合法 target，then normalized replacement 可一次 undo/redo。
- AE4. **Covers R5-R6, R13.** Given dataset 含 query/header entries，when duplicate Command 创建后原 dataset 被外部修改，then execute 插入 factory-time frozen copy，且新 dataset 与所有 entry IDs 在 execute 前已经确定。
- AE5. **Covers R4, R8.** Given redo 可用，when任一 content Command missing-target、collision 或 normalized-equal，then redo、revision 和 event count 不变；when实际 changed，then redo 被清空且 event 只发布一次。
- AE6. **Covers R14, R18; advances parent F4 / AE6.** Given shell 已得到 parsed valid document，when replacement Command execute，then一次 undo 恢复旧 document；file cancel/read/parse failure 不创建 Command并留给 U7/U8 shell tests。
- AE7. **Covers R15-R17.** Given相同初始 document 和固定 generated IDs，when legacy mutator 与新 Command 分别执行等价 canvas/node/binding/rule/dataset 操作，then两个 exported canonical documents 深相等。
- AE8. **Covers R3, R5-R6.** Given所有 Command 已构造，when测试在 execute 前开始监控 random、file、network 与 session access，then execute/undo/redo 不触发这些能力，且改变原 payload 不影响结果。

### Success Criteria

- U3 范围内每个持久化意图都有 commands-layer factory、history-free primitive 和 Manager-level changed/no-op/undo/redo tests。
- Command execute 不包含 `crypto.randomUUID()`、checkpoint、selection/material lookup 或外部副作用；所有 factory intent 都是 JSON-safe frozen values。
- Legacy U3 wrappers 的 public signature、return、checkpoint behavior 与 exports 在 U5 前继续可用；除 R13 明确要求的 copied request-entry ID 刷新外，领域文档结果由新旧 parity fixture 证明一致，且规则只有一份实现。
- User import 的 core replacement 已可撤销且与 host reset 明确分离；shell I/O 没有被错误放进 Command。
- Parent U4 可复用 node/content primitives，Parent U5 可公开完整 command catalog 并删除 wrappers，而无需重新决定 U3 的 command types、outputs、identity 或 no-op policy。

### Scope Boundaries

本文包含 U3 的 core command factories、package-private domain primitives、legacy adapter refactor、commands barrel 和 core tests。

#### Deferred to Follow-Up Work

- Parent U4：geometry、layer、pipe、paste、delete 和 multi-node structural Commands。
- Parent U5：root/headless public cutover、legacy mutator/history/apply 删除、session facade 与 hotkeys。
- Parent U6：Stage preview/commit/cancel protocol。
- Parent U7/U8：React/Vue Manager ownership、action wiring、selection reconciliation、control drafts、file import flows、runtime connector coordination，以及 Vue-only playground demo-node bypass。
- Parent U9：cross-framework parity、negative bypass audit、architecture/integration docs 和 browser smoke。

本文不改变 `EditorDocument` schema、runtime connector protocol、Command history serialization 或 async behavior，也不引入 generic patch/add-arbitrary-node Command。

### Dependencies and Assumptions

- Parent U1 已由 `docs/plans/2026-07-17-001-refactor-document-command-contracts-plan.md` 完成；U3 直接使用 document clone/normalize/validate/equal/freeze 与 package-private issuer。
- Parent U2 已由 `docs/plans/2026-07-17-002-refactor-command-manager-history-lifecycle-plan.md` 完成；U3 不修改 Manager commit、merge、history、event 或 lifecycle semantics。
- `commands/index.ts` 目前是后续 core 单元可消费的唯一 commands-layer barrel，package root 仍故意不导出 Manager。
- Legacy React/Vue production callers仍依赖 root mutator 与 writable headless/store shape，所以 U3 不删除 wrapper 或改变其公开签名。
- Runtime dataset UI drafts当前已为 query/header rows 创建 ID；U3 update factory验证并冻结这些完成态 ID，duplicate factory则为复制出的 rows 分配新 ID。

### Sources

| Source | Relevance |
| --- | --- |
| `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` | Product Contract、parent KTD 与 U3 原始范围。 |
| `docs/plans/2026-07-17-001-refactor-document-command-contracts-plan.md` | 已完成的 deterministic document、opaque issuer、JSON isolation 与 identity rules。 |
| `docs/plans/2026-07-17-002-refactor-command-manager-history-lifecycle-plan.md` | 已完成的 Manager execute/no-op/history/event/lifecycle contract。 |
| `packages/editor-core/src/headless/canvas.ts` | Canvas clamp、legacy canvas merge key 与 snapping/session boundary。 |
| `packages/editor-core/src/headless/node.ts` | Material node/default binding creation、random ID、z-index 与 device normalization。 |
| `packages/editor-core/src/headless/dataBinding.ts` | Binding CRUD、normalization 与 node-local target behavior。 |
| `packages/editor-core/src/headless/runtimeStyle.ts` | Visual-rule uniqueness/default/normalization 与 optional runtime style cleanup。 |
| `packages/editor-core/src/headless/runtimeDatasets.ts` | Dataset ordered CRUD、duplicate、normalization 与 random ID behavior。 |
| `packages/editor-core/src/headless/nodesVisual.ts` | 当前 text mutation 与 text-node guard；geometry mutations remain parent U4。 |
| `packages/editor-core/src/headless/document.ts` | Legacy document export/apply 与 selection clearing adapter。 |
| `packages/editor-core/src/commands/commandIssuer.ts` | Factory 必须使用的 private intent/executor registry。 |
| `packages/editor-core/src/commands/commandManager.ts` | U3 changed/no-op/failure、undo/redo 与 event assertions 的执行边界。 |

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged.
本文把父计划 U3 拆成六个依赖有序的实现单元，并细化 command catalog、factory-time input policy、legacy wrapper 复用方式、dataset entry identity 与 user-import shell boundary。

### Key Technical Decisions

- KTD1. **命令模块按实际领域边界拆分。** 使用 canvas、node、binding、runtime-style、runtime-dataset 与 document 六个 command modules，而不是把 binding/rules/datasets 合并成一个大型 runtime module；每个 module 同时拥有本领域 public factory 与 package-private history-free primitive，barrel 只显式导出前者。(implements parent KTD12, KTD13)
- KTD2. **Legacy wrapper 与 Command 共享 next-value primitive。** Primitive 接收 `EditorDocument` 或其窄化 document slice 加显式 payload，不接受 `HeadlessState`、history 或 selection；Command 直接在 Manager draft 调用，legacy wrapper 先按旧规则 checkpoint 再应用同一个结果。(session-settled: user-approved — chosen over deleting or rerouting legacy wrappers in U3: React/Vue callers remain on the legacy surface until parent U5-U8; implements parent KTD3)
- KTD3. **Factory 是 runtime-untrusted input 的第一道边界。** Factory 把可表达的 scalar 输入 clamp/normalize 成 JSON-safe intent；沿用 legacy silent-no-op 的 non-finite/invalid scalar 被编码为 inert intent并由 Manager裁决 no-op。无法安全投影的 structured payload、blank/duplicate completed IDs 或 non-JSON values 在 Command 签发前抛出稳定 `TypeError`，不把故意非法 draft 当控制流。(implements parent KTD2, KTD3)
- KTD4. **所有 U3 Commands 默认不合并。** Canvas、text、binding/rule/dataset drafts 和 import 都代表一次完成态意图；U7/U8 负责让连续控件只在 terminal event 提交一次，因此 U3 factory 不提供 merge descriptor，避免恢复 legacy `mergeKey=canvas` 的跨类型合并。(implements parent KTD5, KTD14)
- KTD5. **Changed create outputs 与 no-op 严格分离。** Add node/binding/rule/dataset 和 duplicate dataset 仅在 changed result返回对应新 ID；add node 额外返回 replace-selection hint。No-op 不携带预分配但未使用的 ID，也不尝试复刻 legacy duplicate-rule 返回 existing ID 的内部 convenience behavior。(implements parent KTD8)
- KTD6. **Material command 冻结 definition，执行时只读取 document。** Factory 投影 material type/name/default visual、drop point、fallback text 与 node ID；executor仅从 current draft计算 max z-index并构建 node。Node ID collision或无效 intent是 no-op，successful add一次 push并返回 output/hint。(implements parent KTD2)
- KTD7. **Binding 与 visual-rule replacement 在 factory 阶段 canonicalize。** Add factory 预建带 ID 的 default entity；update factory冻结 normalized full replacement；executor只按 node/child ID定位并原子替换。Rule add仍以 target uniqueness为业务 invariant，duplicate target no-op且不泄漏 unused ID。
- KTD8. **Dataset update 接收完成态 identity，duplicate 重建复制 identity。** Update保留 completed draft中的 dataset/query/header IDs并在签发前验证非空与各自 namespace唯一；duplicate冻结 source payload，同时预分配新 dataset ID和所有 copied query/header entry IDs。Execute要求 source ID仍存在，按其 execute-time位置插入；source missing、dataset ID与 document 内 dataset 冲突，或 copied query/header ID在各自新 collection 内重复时均 no-op；不同 dataset 或 query/header collection 之间允许复用 entry ID。(session-settled: user-approved — chosen over preserving copied request-entry IDs: every copied entity needs factory-time identity independent from its source; implements parent KTD2)
- KTD9. **User replacement 在 factory 创建时完成防御性 document准备。** Factory validate、normalize、再次 validate并冻结 replacement；executor只把完整 prepared value写入 isolated draft。Changed import无 selection hint，shell在 U7/U8 根据新 document过滤无效 selection；equal import由 Manager no-op裁决。(session-settled: user-approved — chosen over combining user import with host reset: user replacement is undoable while lifecycle reset remains a separate Manager operation; implements parent KTD9)
- KTD10. **Text content 从 visual ownership 中解耦但保留 wrapper path。** 新 text primitive和 Command属于 node module；legacy `patchNodeText` 暂留现有 module/export并委托该 primitive，geometry/appearance logic仍留给 parent U4。(session-settled: user-approved — chosen over deferring text with geometry to parent U4: text is node content even though the current wrapper is co-located with visual edits)
- KTD11. **Commands barrel 扩张，package root保持不变。** U3 factory与 public output type只从 `commands/index.ts` 可用；root/headless继续暴露 legacy API直到 parent U5。Internal primitive、ID allocation helper、issuer/resolver和mutable draft不从任一 public barrel导出。(session-settled: user-approved — chosen over publishing the partial Command surface from the package root in U3: parent U5 owns the atomic public cutover; implements parent KTD12, KTD13)
- KTD12. **外部副作用与 runtime reconciliation保持壳层责任。** Dataset Command只改变配置 document；undo/redo引发的 connector重连由后续 shell观察 committed snapshot处理。Import Command不读取文件、不解析字符串、不确认覆盖，也不触发下载或 feedback。(session-settled: user-approved — chosen over moving file I/O and runtime connector work into Commands: only deterministic document mutation belongs in history; implements parent KTD15)

### Command Catalog

| Domain | Command types | Factory-time resolved values | Changed output / hint |
| --- | --- | --- | --- |
| Canvas | `canvas.set-size-mode`, `canvas.set-fixed-size`, `canvas.set-background`, `canvas.set-grid-enabled`, `canvas.set-grid-size`, `canvas.set-grid-color`, `canvas.set-grid-opacity`, `canvas.set-grid-stroke-width` | normalized scalar/config payload | none |
| Node content | `node.add-from-material`, `node.set-text`, `node.set-device-info` | material projection, drop point, fallback text, new node ID, target ID, normalized payload | add returns node ID + replace-selection hint |
| Binding | `node.binding.add`, `node.binding.update`, `node.binding.remove` | node/binding IDs, default or normalized binding | add returns binding ID |
| Visual rule | `node.visual-rule.add`, `node.visual-rule.update`, `node.visual-rule.remove` | node/rule IDs, target, default or normalized rule | add returns rule ID |
| Runtime dataset | `runtime-dataset.add`, `runtime-dataset.update`, `runtime-dataset.duplicate`, `runtime-dataset.remove`, `runtime-dataset.set-enabled`, `runtime-dataset.reorder` | dataset and entry IDs, frozen completed payload, index/name values | add/duplicate return dataset ID |
| Document | `document.replace` | validated normalized replacement document | none |

Command type strings是 document event与history identity的一部分，在本文实施后视为 commands-layer contract；factory names可遵循仓库命名调整，但必须与上表一一对应且不得退化为 generic patch type。

### High-Level Technical Design

新旧写入口在 U3 期间汇入同一领域 primitive，但只有新路径由 Manager裁决 history与事件。

```mermaid
flowchart TB
  Snapshot[Readonly document snapshot] --> Factory[Domain command factory]
  Session[Material or completed UI draft] --> Factory
  Ids[Factory-time ID allocation] --> Factory
  Factory --> Issuer[Opaque command issuer]
  Issuer --> Manager[CommandManager]
  Manager --> Draft[Isolated EditorDocument draft]
  Draft --> Primitive[History-free domain primitive]
  Primitive --> Guard[Normalize validate compare]
  Guard --> Commit[History revision event]
  Legacy[Legacy headless wrapper] --> Checkpoint[Legacy checkpoint]
  Checkpoint --> Primitive
```

Factory与execute之间的边界保证 random/session work不延迟到 Manager mutation lifecycle。

```mermaid
sequenceDiagram
  participant Shell
  participant Factory
  participant Manager
  participant Primitive

  Shell->>Factory: completed intent plus transient inputs
  Factory->>Factory: project payload allocate IDs freeze intent
  Factory-->>Shell: opaque domain Command
  Shell->>Manager: execute Command
  Manager->>Primitive: apply to isolated draft
  alt target exists and value changes
    Primitive-->>Manager: business output and optional hint
    Manager-->>Shell: changed after commit
  else missing collision or equal
    Primitive-->>Manager: unchanged draft
    Manager-->>Shell: no-op
  else invariant violation
    Manager-->>Shell: failed with canonical state preserved
  end
```

Factory input policy区分可表达的 no-op与签发前结构错误，避免用 invalid document触发普通控制流。

```mermaid
flowchart TB
  Input[Factory input] --> Scalar{Scalar intent representable}
  Scalar -->|yes| Project[Normalize and freeze JSON intent]
  Scalar -->|legacy invalid scalar| Inert[Issue inert no-op intent]
  Scalar -->|malformed structured value| Reject[Reject before issuance]
  Project --> Command[Issued domain Command]
  Inert --> Command
  Command --> Target{Target and identities valid at execute}
  Target -->|yes| Mutate[Apply one domain primitive]
  Target -->|missing equal or collision| NoOp[Manager no-op]
```

### Expected Output Structure

```text
packages/editor-core/src/commands/
├── __tests__/
│   ├── binding-rule-commands.test.ts
│   ├── canvas-commands.test.ts
│   ├── content-command-parity.test.ts
│   ├── content-command.fixtures.ts
│   ├── document-commands.test.ts
│   ├── node-commands.test.ts
│   └── runtime-dataset-commands.test.ts
├── bindingCommands.ts
├── canvasCommands.ts
├── contentCommandSupport.ts
├── documentCommands.ts
├── nodeCommands.ts
├── runtimeDatasetCommands.ts
└── runtimeStyleCommands.ts
```

文件拆分是父计划 `canvasCommands.ts`、`nodeCommands.ts`、`runtimeCommands.ts` 与 `documentCommands.ts` 的细化；如果实现中两个小型 command modules合并后边界仍清晰，允许调整，但 command catalog、public/internal export和独立测试责任不变。

### Sequencing

```mermaid
flowchart LR
  ParentU1[Completed parent U1 contracts] --> U1[U1 support and canvas]
  ParentU2[Completed parent U2 manager] --> U1
  U1 --> U2[U2 node content]
  U2 --> U3[U3 bindings and rules]
  U1 --> U4[U4 datasets]
  U1 --> U5[U5 document replacement]
  U3 --> U6[U6 catalog and parity]
  U4 --> U6
  U5 --> U6
  U6 --> ParentU4[Parent U4 spatial commands]
  U6 --> ParentU5[Parent U5 public cutover]
```

### System-Wide Impact

- **Core maintainers:** 新增 content mutation时必须选择或新增具名 Command，并把可复用规则放在 history-free primitive；直接 checkpoint与随机 execute不再是可接受模式。
- **Framework maintainers:** U7/U8 将获得稳定的 factory/output/no-op contract，但 U3 不改变当前 controller/store API，所以本单元落地后 workspace仍处于双路径过渡期。
- **Runtime dataset behavior:** Document config undo/redo 将能够被 shell观察并协调 connector，但 network requests与binding values仍不进入历史。
- **Package consumers:** 本文不产生 root public API breaking change；真正的 consumer migration和旧 symbol删除仍由 parent U5-U9一次完成。

### Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Command与legacy wrapper复制业务规则并逐渐漂移 | 每个 domain只有一个 history-free primitive，并建立固定 ID的新旧 canonical document parity test。 |
| `issueDocumentCommand` 拒绝 optional `undefined` 或 non-JSON input | Factory先按schema投影并省略 optional empty fields，再交给issuer；malformed structured payload在签发前稳定失败。 |
| Random ID仍在executor或redo中生成 | 所有create/duplicate tests在factory后开始监控 `crypto.randomUUID()`，execute/undo/redo调用数必须保持0。 |
| Dataset duplicate复用entry ID导致draft/UI identity耦合 | Factory为copy的dataset、query和header分别预分配新ID，并测试原payload mutation不影响copy。 |
| Canvas旧merge行为被无意带入 | U3 Commands一律无merge metadata；legacy wrapper继续旧merge直到U5，后续shell用terminal commit替代跨类型merge。 |
| Text migration误带入geometry U4范围 | 只提取text-node guard/name replacement；visual patch、visibility、nudge与transform保持原module等待U4。 |
| User import被实现为host reset或携带文件副作用 | 单独 `document.replace` Command覆盖undoable import；Manager reset和shell file flow保持独立并在测试中负向断言。 |
| Root提前导出半套Command API | U3只修改commands barrel并保留root negative assertions；parent U5统一完成breaking cutover。 |

### Alternatives Considered

- **让 Command 直接调用 legacy mutator:** 拒绝，因为 mutator要求 writable `HeadlessState`并自行checkpoint，会把双history authority带入Manager execute。
- **复制 legacy logic到每个 executor:** 拒绝，因为U3到U5过渡期会存在两份规则，无法可信证明新旧结果一致。
- **一个 generic content patch Command:** 拒绝，因为它会隐藏canvas/node/binding/rule/dataset意图、弱化event identity，并重新暴露通用document写入口。
- **U3同时迁移React/Vue:** 拒绝，因为framework ownership、selection reconciliation和control draft有独立依赖，父计划已把它们放在U7/U8。
- **Dataset duplicate保留source entry IDs:** 拒绝，因为parent U3要求所有新实体身份在factory阶段解析；copy采用独立entry identity更适合作为后续draft key和事件调试依据。

### Sources and Research

- 当前 U1/U2 实现确认 `issueDocumentCommand` 会隔离并冻结 JSON-safe intent，`CommandManager` 会在 isolated draft执行、normalize/validate/compare后原子commit，因此U3无需新增transaction或result协议。
- `packages/editor-core/src/headless/canvas.ts`、`node.ts`、`dataBinding.ts`、`runtimeStyle.ts` 与 `runtimeDatasets.ts` 都把domain calculation、random ID和checkpoint混在同一函数中，是本计划primitive extraction的直接迁移源。
- `packages/editor-core/src/headless/nodesVisual.ts` 证明 text mutation与geometry共置但逻辑独立；父计划command coverage明确把text归入node content，因此本文只移动其ownership，不扩张到visual commands。
- Vue/React dataset draft代码在Command外创建query/header row IDs，toolbar在Command外完成file read/parse/confirm；这些现状支持本文的factory-time identity与external side-effect boundary。
- 仓库没有 `CONCEPTS.md` 或 `docs/solutions/`；本计划不引入外部库，现有直接代码模式和已完成U1/U2 contract足以确定实现方案，因此未进行外部研究。

---

## Implementation Units

### U1. Establish Content Command Support and Canvas Commands

**Goal:** 建立U3共享的factory-time identity/input helpers，并用canvas domain验证history-free primitive、legacy wrapper与Manager Command的完整模式。

**Requirements:** R1-R6, R8-R9, R15-R16; F1-F3; AE1, AE5, AE7-AE8; KTD1-KTD4, KTD11.

**Dependencies:** Completed parent U1 and U2.

**Files:**

- Create `packages/editor-core/src/commands/contentCommandSupport.ts`.
- Create `packages/editor-core/src/commands/canvasCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/canvas.ts`.
- Create `packages/editor-core/src/commands/__tests__/canvas-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/canvas-and-snapping-actions.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-contract.test.ts`.

**Approach:**

- 增加package-private helper用于ID分配、nonblank identity断言、optional field投影和factory input错误归类；helper可在factory创建阶段调用random，但不能进入public barrel或executor closure之外的运行时依赖。
- 把canvas clamp/next-value计算提取成只接收current canvas与显式payload的primitive；primitive不读取history/snapping，也不自行发布change。
- 为Command Catalog中八个canvas types建立factory；factory将不可表示的non-finite scalar转换为inert intent，合法值预先truncate/clamp或保留供primitive应用，且所有Command无merge descriptor。
- Legacy `setCanvas*` wrappers保留签名和`mergeKey=canvas`行为：先比较primitive结果，changed时capture旧checkpoint再写入；snapping functions保持原样且不进入commands layer。
- 从commands barrel显式导出canvas factories，internal helper和primitive仅供包内direct import；package root不变。

**Execution note:** 先把当前canvas clamp/no-op/redo测试扩展为legacy characterization，再提取primitive并加入Manager command tests，确保“共享规则”不是复制后的巧合。

**Patterns to follow:** U1 `commandIssuer.ts`的intent isolation与negative export tests；U2 Manager tests保存snapshot reference并精确断言no-op state preservation的模式。

**Test scenarios:**

1. 每个canvas factory签发对应具名Command且没有merge descriptor；changed execute产生一个history entry、revision和event，undo/redo恢复完整canvas。
2. Fixed size把finite decimals truncate并clamp到1..16384；grid size、opacity与stroke width分别保持4..512、0..1与1..8边界。
3. Covers AE1. Non-finite fixed/grid numeric input执行为no-op，保持exact Manager snapshot reference、redo capability、revision和listener count。
4. Size mode、background、grid enabled/color及所有clamped values与current相等时是no-op，不携带output或hint。
5. 在undo后执行changed canvas Command清空redo；执行inert/equal canvas Command保留redo。
6. Factory创建后修改原参数对象不能改变execute结果；execute/undo/redo不调用random、history helper或snapping action。
7. Covers AE7. 对相同initial document和input，legacy wrapper与Manager Command得到相同canonical canvas；legacy仍按旧merge key记录，Manager只按新Command entry记录。
8. Snapping enabled/threshold继续只改变session state，commands barrel不存在snapping factory，Manager document/history/revision保持不变。
9. Commands barrel导出canvas factories但不导出content support、primitive、issuer或ID allocator；package root仍不出现Manager或canvas Command factory。

**Verification:** Canvas domain证明U3 shared pattern成立：一份domain rule同时服务legacy和Command，新路径完全由Manager管理history且没有session/random execute泄漏。

### U2. Migrate Node Creation, Text, and Device Commands

**Goal:** 把material add、text content与device metadata迁为冻结完整意图的node Commands，并为后续binding/U4 node operations建立可复用node replacement primitives。

**Requirements:** R1-R8, R10, R15-R17; F1-F3, F5; AE2, AE5, AE7-AE8; KTD2-KTD7, KTD10.

**Dependencies:** U1.

**Files:**

- Create `packages/editor-core/src/commands/nodeCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/node.ts`.
- Modify `packages/editor-core/src/headless/nodesVisual.ts`.
- Create `packages/editor-core/src/commands/__tests__/node-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/material-node-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/tool-and-text-actions.test.ts`.

**Approach:**

- 将node construction改为显式接收预分配node ID、material projection、drop point、z-index与fallback text；保留minimum size、centered drop和type-aware normalized visual style。
- Add-from-material factory不接受material type lookup或materials collection，而是接收调用方从transient catalog解析出的完整material value；它省略optional `undefined`字段后冻结intent并分配node ID。
- Executor只读取draft nodes计算max z-index，发现node ID collision或inert drop intent时保持draft不变；changed时一次append并返回`{ nodeId }` output与replace-selection hint。
- Text primitive只接受node ID/text并保留text-node guard；legacy `patchNodeText`继续留在`nodesVisual.ts`导出，但改为checkpoint后委托node primitive，其他visual logic不动。
- Device primitive按node ID应用现有trim/unbind normalization；equal或missing node不替换node。
- Legacy add wrapper继续负责material catalog lookup和旧return `string|null`；它在factory/Command路径完成前保持旧random/checkpoint行为，但node value construction与新Command共用一份primitive/build rule。

**Patterns to follow:** `normalizeVisualStyleForNode`、`normalizeDeviceInfo` 与 `isTextNodeType`现有domain helpers；U1 schema-aware projection避免optional `undefined`进入Command intent。

**Test scenarios:**

1. Covers AE2. Add factory创建时调用random一次并冻结material/drop/fallback；execute时不调用random且原material mutation不改变node type/name/size/style。
2. Add到含不同z-index nodes的current document时使用execute-time max+1，同时保持factory-time node ID和drop centering。
3. Multiline material使用显式fallback，其他material使用factory-time material name；non-finite material size回退minimum size，non-finite drop执行no-op。
4. Successful add返回frozen node ID output和replace-selection hint；undo移除node、redo恢复同一ID，navigation不重新执行factory/executor。
5. Node ID collision或Command创建后document已含同ID时是no-op，不返回unused ID/hint并保留redo。
6. Text Command只更新text node name；missing ID、non-text node与equal text均no-op，空字符串仍是合法完成态文本并可undo。
7. Device Command trim device ID/name，blank device ID产生unbound shape；missing/equal target no-op并保留redo。
8. Changed add/text/device分别产生一个history entry/revision/event且没有merge metadata；任何操作均不读取selection或materials during execute。
9. Covers AE7. 固定node ID后，legacy add/text/device与新Command对相同initial document产生相同canonical nodes。
10. `nodeCommands.ts`不导入`HeadlessState`、legacy history、materials store、selection、Konva或framework modules；node primitive不从commands barrel导出。

**Verification:** Node tests证明transient material与identity在factory阶段封闭，text ownership已从visual domain分离，legacy callers仍保持现有文档结果与签名。

### U3. Migrate Binding and Visual-Rule Commands

**Goal:** 把node-local binding与visual-rule CRUD迁为完整replacement payload的具名Commands，并保留local identity、target uniqueness与normalization语义。

**Requirements:** R1-R6, R8, R11-R12, R15-R17; F1-F3, F5; AE3, AE5, AE7-AE8; KTD1-KTD5, KTD7.

**Dependencies:** U1-U2.

**Files:**

- Create `packages/editor-core/src/commands/bindingCommands.ts`.
- Create `packages/editor-core/src/commands/runtimeStyleCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/dataBinding.ts`.
- Modify `packages/editor-core/src/headless/runtimeStyle.ts`.
- Create `packages/editor-core/src/commands/__tests__/binding-rule-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`.

**Approach:**

- Binding add factory在创建阶段分配ID并构造normalized default binding；update factory以binding ID作为target并冻结normalized full binding，remove factory只冻结node/binding IDs。
- Binding primitive只操作目标node的dataBindings，保留array order；missing node/binding、ID collision或equal normalized replacement不改变draft。
- Rule add factory分配ID并按fill/stroke/opacity/visible/blink target建立empty enum default；executor仅在node存在且同target尚无rule时append。
- Rule update factory先通过`normalizeRuntimeStyle`取得合法single-rule replacement并冻结；无法产生有效rule时在签发前拒绝。Primitive按rule ID定位并保留case order与target-specific normalization；如果replacement target已被同node的另一条rule占用，则整个update deterministic no-op。
- Rule remove删除最后一项时移除optional runtimeStyle，而不是保留empty object；duplicate target与missing rule均no-op。
- Legacy binding/rule wrappers保留`string|null`/`void`签名和checkpoint timing，通过共享primitive应用结果；legacy duplicate-rule仍可返回existing ID，新Command no-op则不携带output。

**Execution note:** 对binding/rule先建立normalized-equal和missing-target redo-preservation tests，再替换手写equality，防止Manager deep equality掩盖primitive多余写入。

**Patterns to follow:** `normalizeDataBindingItem`、`areDataBindingItemsEqual`、`normalizeRuntimeStyle`与U1 node-local identity validation；optional runtimeStyle canonicalization。

**Test scenarios:**

1. Binding add使用预分配ID、default visual/format与trimmed property name；changed result返回binding ID，undo/redo保持同一ID。
2. Binding update保留ID与array position，clamp font size/precision、normalizecolor/font/alignment/prefix/suffix；normalized-equal update no-op。
3. Binding remove只删除指定node内的指定ID；另一个node复用相同binding ID不受影响，missing target no-op。
4. Rule add覆盖fill、stroke、opacity、visible与blink defaults；每个target在同一node最多一条，duplicate target no-op且无output。
5. Rule update覆盖boolean、enum、threshold三种mode及color/number/boolean target values，过滤或clamp行为与现有normalization一致并保留case order；把target改为同node已占用的target时no-op并保留redo。
6. Rule remove最后一条后`runtimeStyle`被canonicalized为absent；删除多条中的一条保持其余顺序。
7. Covers AE3 / AE5. Missing node/child ID、identity collision与normalized-equal均保留redo、revision、snapshot reference和event count；changed CRUD各产生一条history。
8. Factory创建后修改binding/rule/cases/threshold objects不影响execute；factory后监控random时execute/undo/redo调用数为0。
9. Covers AE7. 固定binding/rule IDs后，legacy与Command的add/update/remove序列得到相同canonical node business/runtime style。
10. Commands barrel只导出六个factory及必要changed output types；default entity builders、normalizers和draft primitives不公开。

**Verification:** Binding/rule command suites覆盖所有target/mode、local identity、optional cleanup、frozen payload和Manager navigation，不依赖legacy history判断新路径结果。

### U4. Migrate Runtime Dataset Commands and Entry Identity

**Goal:** 把ordered runtime dataset CRUD迁为deterministic Commands，并在factory阶段固定default/duplicate payload与所有新identity。

**Requirements:** R1-R8, R13, R15-R17; F1-F3, F5; AE4-AE5, AE7-AE8; KTD1-KTD5, KTD8, KTD12.

**Dependencies:** U1.

**Files:**

- Create `packages/editor-core/src/commands/runtimeDatasetCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/runtimeDatasets.ts`.
- Create `packages/editor-core/src/commands/__tests__/runtime-dataset-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/runtime-datasets-actions.test.ts`.

**Approach:**

- Add factory预分配dataset ID并构造现有POST/v1/default request；name按explicit、fallback、built-in顺序trim解析，changed output返回dataset ID。
- Update factory接收completed dataset replacement，normalize fields并验证dataset ID以及query/header各自namespace中的entry IDs；executor按dataset ID原位替换。
- Duplicate factory接收source dataset snapshot与source ID，先clone/normalize name suffix，再为dataset及每个query/header entry分配新ID并冻结完整copy；factory保证copied entry ID不同于其source collection中的ID且在新query/header collection各自唯一。Executor要求source仍存在并在其execute-time位置之后插入，只把dataset ID与execute-time document的dataset namespace比较；其他dataset或query/header collection复用相同entry ID仍是合法输入。
- Remove、enable和reorder factory只冻结dataset ID及完成态scalar；reorder在execute时根据current list length clamp target index并保留其他dataset order。
- 所有dataset primitive把empty collection保持为`[]`供legacy state使用；Manager的document normalization负责在canonical `EditorDocument`中省略empty optional `runtimeDatasets`。
- Legacy wrappers保留return/checkpoint behavior并委托相同primitive；runtime connector、required binding keys和polling modules不改。

**Patterns to follow:** `cloneRuntimeHttpDataset`、`normalizeRuntimeHttpDataset`、`areRuntimeHttpDatasetsEqual`与U1 dataset/query/header identity namespace validation。

**Test scenarios:**

1. Add创建现有default POST/v1 request，trim name并返回预分配dataset ID；undo/redo恢复相同ID且不调用random。
2. Update normalize name/url/query/header keys与mapping fields并保持entry order；completed blank/duplicate entry IDs在factory签发前失败且Manager未被调用。
3. Covers AE4. Duplicate对source payload进行factory-time snapshot，为dataset、每个query和每个header entry分配新ID；之后修改source object不改变copy。
4. Duplicate Command创建后source在document内更新时仍复制factory-time内容但插在source当前位置之后；source被删除时no-op。
5. 新dataset ID与execute-time document中的dataset ID冲突，或copied query/header IDs在各自新collection内重复时整个duplicate no-op，不部分插入或在execute重分配；不同dataset或query/header collection之间复用entry ID不误判为冲突。
6. Reorder将negative/oversized finite index clamp到current bounds，same index/one-item/missing dataset no-op；changed reorder形成一条history。
7. Enable equal值、remove missing ID与update normalized-equal均保留redo/revision/event；changed add/update/duplicate/remove/enable/reorder各清redo一次。
8. Empty dataset collection在Manager snapshot/export中canonicalized为optional absent；legacy state仍保持required empty array且两者export document相等。
9. Covers AE7. 使用固定dataset/entry IDs执行完整legacy与Command序列，两边dataset content/order及canonical export深相等。
10. Execute/undo/redo不访问connector、fetch、timer、binding values或random；dataset Commands只改变document config。

**Verification:** Dataset tests证明ordered CRUD、normalization、copy identity、stale source和optional-empty语义都由Manager安全执行，外部runtime行为未进入Command。

### U5. Add the Undoable User Document Replacement Command

**Goal:** 建立与host lifecycle reset分离的user-import replacement Command，并复用安全的完整document assignment primitive。

**Requirements:** R1-R5, R8, R14, R18; F1-F2, F4-F5; AE5-AE6, AE8; KTD2-KTD5, KTD9, KTD12.

**Dependencies:** U1.

**Files:**

- Create `packages/editor-core/src/commands/documentCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/document.ts`.
- Create `packages/editor-core/src/commands/__tests__/document-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/document-normalize.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/document-roundtrip.test.ts`.
- Modify `packages/editor-core/src/__tests__/editorDocumentCodec.test.ts`.

**Approach:**

- Factory只接受object-level valid `EditorDocument`，执行validate -> normalize -> validate并将prepared document交给issuer冻结；unsupported schema、duplicate/blank IDs和non-finite values在Command创建前失败。
- History-free replacement primitive覆盖draft的schemaVersion、canvas、nodes和optional runtimeDatasets，确保source中absent/empty datasets不会残留旧collection；它不接触selection或history。
- Executor不重新读取JSON、文件或shell state；Manager对prepared replacement做最终normalize/validate/equality，equal import返回no-op，changed import以`document.replace`记录一条history/event。
- Import changed result不返回selection hint；后续shell收到committed snapshot后按parent KTD8过滤无效selection，不恢复historical selection。
- Legacy `applyHeadlessDocument`继续负责runtime-untrusted validation与清空selection，但document field assignment委托同一primitive；它仍不成为Command或host reset adapter。
- Codec测试只证明parsed valid value可直接创建replacement Command；file read/cancel/confirm与UI feedback tests明确留给parent U7/U8。

**Patterns to follow:** U1 object validator/canonical pipeline、U2 `resetDocument`的外部document preparation顺序，以及legacy roundtrip对完整canvas/nodes/datasets的fixture。

**Test scenarios:**

1. Covers AE6. Parsed valid document创建一条`document.replace` Command；execute替换完整document，undo恢复import前value，redo恢复同一prepared replacement。
2. Import containingcanvas、text/pipe nodes、bindings、rules和datasets一次提交；history只有一条且event command type/operation准确。
3. Equal canonical import返回no-op，保留redo、revision、snapshot reference和event count，即使input object key order或optional empty datasets表示不同。
4. Factory创建后修改原document任意nested field/array不影响execute；execute/undo/redo不读取文件、不调用parser/random或外部callback。
5. Unsupported schema、blank/duplicate IDs、non-finite numbers与non-JSON payload在factory creation失败，Manager document/history/listeners从未变化。
6. Replacement从non-empty datasets切到absent/empty datasets会清除旧datasets；反向undo准确恢复。
7. Changed result不携带selection hint；Manager snapshots/events仍deep frozen且外部mutation不能影响current或history。
8. Legacy `applyHeadlessDocument`继续清空selection并与replacement primitive产生相同canonical document；invalid legacy apply仍原子保持state。
9. File cancellation、read failure、parse failure与overwrite rejection在本单元没有Command入口；source/static audit确认`documentCommands.ts`不包含File、Blob、window或DOM依赖。

**Verification:** Core可把一个已验证user document作为普通可撤销Command处理，同时host reset、selection和所有文件副作用仍保持独立边界。

### U6. Publish the U3 Catalog and Prove Legacy Parity

**Goal:** 收拢U3 commands-layer API与跨domain parity fixture，证明后续U4/U5可以安全消费或切换而不会重新打开内部写能力。

**Requirements:** R1-R18; F1-F5; AE1-AE8; KTD1-KTD12.

**Dependencies:** U1-U5.

**Files:**

- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-contract.test.ts`.
- Create `packages/editor-core/src/commands/__tests__/content-command.fixtures.ts`.
- Create `packages/editor-core/src/commands/__tests__/content-command-parity.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-public-api.test.ts`.
- Modify `packages/editor-core/src/__tests__/public-api-exports.test.ts`.

**Approach:**

- Commands barrel使用显式export list汇总所有U3 factories、public output types和既有Manager/value contracts；禁止wildcard把internal helpers带出。
- 扩展compile-time/runtime negative assertions，覆盖content primitives、ID allocator、default builders、issuer/resolver、mutable drafts和legacy checkpoint都不从commands barrel泄漏。
- 保持package root/headless的transitional contract：legacy mutators继续存在，Manager/U3 factories仍不从root导出；测试注释明确由parent U5删除，避免误判U3已经完成public cutover。
- 建立共享复杂document/material/binding/rule/dataset fixtures和fixed UUID sequence；对每个domain分别执行legacy wrapper与Manager Command，再比较canonical exported document。
- 在同一Manager sequence覆盖canvas、node add/text/device、binding/rule、dataset与import，精确断言command type、revision、event count、undo/redo能力和no-op redo preservation。
- 做source boundary audit，确保U3 production commands不导入legacy history/HeadlessState、framework、Konva、connector或file APIs，且random只出现在factory-time support。

**Execution note:** 在删除测试内重复fixture前先跑完整domain suites；parity fixture应复用已证明的builders，而不是成为另一套production normalization实现。

**Patterns to follow:** `command-contract.test.ts`现有commands barrel/root negative type assertions，U2 capability parity test的新旧transition对照方式。

**Test scenarios:**

1. Commands barrel包含Command Catalog全部factory，runtime keys不包含primitive、allocator、issuer、executor、history ledger或draft mutation symbol。
2. Type consumer可从commands barrel创建每类Command，传给Manager并按changed/no-op/failed exhaustively narrow create outputs；internal helper import使用`@ts-expect-error`失败。
3. Package root/headless继续导出legacy U3 mutators且不导出Manager/U3 factories，workspace现有React/Vue callers继续编译。
4. Covers AE7. 相同initial fixture、completed inputs和fixed IDs下，新旧canvas/node/binding/rule/dataset/document路径在每个step后得到深相等canonical document。
5. Mixed Manager sequence中每个changed intent产生一次revision/event，所有U3 command types无merge；reverse undo/redo恢复逐步expected documents且executor/random不重放。
6. Redo available时依次执行每个domain的missing/equal/collision no-op，future保持可用且event count不变；随后一个changed Command清空future。
7. Factory input isolation fixture修改material、binding、rule、dataset和replacement source，所有既有Commands执行结果仍匹配factory-time snapshot。
8. Static import audit确认U3 command production files不依赖legacy history、HeadlessState、selection、materials store、clipboard、runtime connectors、File/DOM、React、Vue或Konva。
9. Core build declaration仅包含public `DocumentCommand` factories/output，不出现private intent shape、executor、ID generation options或mutable `EditorDocument` draft callback。

**Verification:** Parent U3在commands layer内完整可消费、legacy过渡路径有一致性证据、public/internal边界保持到U5，且所有后续单元拥有稳定command identity和fixtures。

---

## Verification Contract

### Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| Canvas commands | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/canvas-commands.test.ts` | Canvas clamp、inert/equal no-op、history与snapping边界。 |
| Node commands | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/node-commands.test.ts` | Frozen material、factory-time ID、text/device与selection hint。 |
| Binding and rules | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/binding-rule-commands.test.ts` | Local identity、normalization、target uniqueness与optional cleanup。 |
| Dataset commands | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/runtime-dataset-commands.test.ts` | Ordered CRUD、duplicate payload/entry IDs、stale source与runtime boundary。 |
| Document replacement | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/document-commands.test.ts` | Undoable import、equal no-op、prepared document isolation与I/O exclusion。 |
| Catalog parity | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/content-command-parity.test.ts src/commands/__tests__/command-contract.test.ts` | 新旧canonical parity、完整command types与public/internal exports。 |
| Legacy domain baseline | `pnpm --filter @ek-aiot/2d-editor-core test -- src/headless/__tests__/canvas-and-snapping-actions.test.ts src/headless/__tests__/material-node-actions.test.ts src/headless/__tests__/node-business-actions.test.ts src/headless/__tests__/runtime-datasets-actions.test.ts src/headless/__tests__/tool-and-text-actions.test.ts src/headless/__tests__/document-roundtrip.test.ts` | Wrappers在parent U5前保持签名、return、checkpoint与文档结果，并显式刻画R13的copied request-entry identity变化。 |
| Core full | `pnpm --filter @ek-aiot/2d-editor-core test` | U1/U2、Stage、codec、runtime与未迁移U4 domains无回归。 |
| Core type safety | `pnpm --filter @ek-aiot/2d-editor-core typecheck` | Strict ESM、factory output narrowing与negative internal API assertions。 |
| Core declaration/build | `pnpm --filter @ek-aiot/2d-editor-core build` | ESM/d.ts生成且private primitives/issuer未泄漏。 |
| Workspace type safety | `pnpm typecheck` | React、Vue与playgrounds的legacy callers在U5-U8前继续编译。 |
| Lint | `pnpm lint` | 无explicit `any`、unused exports或跨层import。 |
| Formatting | `pnpm format:check` | 仓库格式约定。 |

### Command Matrix Gate

- Command Catalog每个type至少有changed、domain no-op、execute -> undo -> redo与factory input isolation场景。
- Create/duplicate families额外断言factory后random call count为0、changed output ID准确且no-op无output；add node额外断言selection hint。
- Update/remove families额外断言missing parent、missing child、normalized equal和identity collision不改变exact Manager snapshot reference与redo capability。
- 每个changed execute精确断言一个revision、一个document event和一个history capability transition；不使用`atLeast`计数。

### Static Boundary Gate

- U3 command production modules不得导入`HeadlessState`、`headless/history.ts`、selection/materials/clipboard state、Konva、React、Vue、Pinia、runtime connector或file/DOM APIs。
- `crypto.randomUUID()`只可从factory-time identity helper调用；任何executor/primitive、undo或redo路径不得调用random。
- `packages/editor-core/src/commands/index.ts`不得导出content primitives、ID allocator、issuer/resolver、history ledger或mutable draft callback。
- `packages/editor-core/src/index.ts`与`headless/index.ts`在本文中不切换到Manager/U3 factories；legacy symbol删除仍属于parent U5。
- `snapping`、file read/parse/confirm、selection coordination和connector side effects不得出现在U3 Command intent或executor中。

### Behavioral Gate

本文没有UI或浏览器交互变化，不要求启动Vue/React playground。
行为验证由Node/jsdom下的Manager command suites、legacy characterization、canonical parity、type/export与full core tests完成；parent U7-U9负责shell import、control commit、runtime reconciliation与browser parity。

---

## Definition of Done

### Global Completion

- U1-U6全部完成，且没有把parent U4-U9的spatial commands、public cutover、Stage或framework migration提前混入。
- Command Catalog每个content/import intent都有opaque factory和一份history-free primitive；Manager是新路径唯一history/revision/event authority。
- 所有new identity与transient payload在factory创建阶段固定；execute/undo/redo不读取session、生成random或触发外部副作用。
- Missing/equal/collision no-op、changed、undo/redo与user replacement满足本文Acceptance Examples，并在redo可用场景下证明state preservation。
- Legacy wrappers仍供当前workspace callers使用，但只保留adapter/checkpoint责任；新旧canonical parity覆盖所有U3 domains。
- Commands barrel公开完整U3 factory surface且继续隐藏内部写能力；package root保持到parent U5再一次性切换。
- 所有Automated Gates、Command Matrix Gate与Static Boundary Gate通过；没有遗留temporary generic patch、duplicate normalization、test-only production hook或废弃实验代码。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | Shared factory support与八个canvas Commands可由Manager执行，legacy canvas/snapping边界和root export保持。 |
| U2 | Add-from-material、text与device Commands冻结transient intent/ID并与legacy node结果一致。 |
| U3 | Binding/rule CRUD覆盖local identity、all rule targets/modes、normalization、no-op与optional cleanup。 |
| U4 | Dataset ordered CRUD和duplicate对dataset/query/header身份、stale source与runtime side-effect边界有完整证明。 |
| U5 | Valid user replacement是单条可撤销Command，equal/invalid与file/selection/host reset边界清晰。 |
| U6 | Commands catalog、negative exports、cross-domain parity、full core/workspace gates全部成立。 |

### Parent Plan Handoff

Parent U4开始前应能复用node/content primitives而不依赖legacy checkpoint，并能与U3 factories共同通过Manager command sequence测试。
Parent U5开始前应能从commands barrel枚举并消费全部U3 factories，同时由negative assertions证明root尚未提前切换、internal primitives仍不可获得；parent U7/U8随后可只负责shell intent resolution、execute result/selection协调与external lifecycle。
