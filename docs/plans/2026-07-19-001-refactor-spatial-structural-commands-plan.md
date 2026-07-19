---
title: Spatial and Structural Command Migration - Plan
type: refactor
date: 2026-07-19
deepened: 2026-07-19
topic: editor-core-spatial-structural-commands
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u4
execution: code
---

# Spatial and Structural Command Migration - Plan

## Goal Capsule

- **Objective:** 细化并完成父计划 U4，把完成态视觉写入、派生几何、图层、管道、粘贴与删除迁为显式目标、批量原子、可撤销的领域 Command，并让 legacy headless 写路径暂时复用同一组 history-free primitives。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract、KTD2-KTD5、KTD8、KTD12-KTD15 与 U4 是行为权威；本文只细化 U4，不改变父计划范围。
- **Execution profile:** Deep；新增 spatial/structural command catalog，重构六个 legacy mutation modules，并建立 Manager/legacy parity，但不切换 package root、Stage、React、Vue 或 hotkey 调用方。
- **Stop conditions:** 如果实现必须改变 `EditorDocument` schema、U1 issuer/value contract、U2 Manager transition/merge contract、U3 content identity contract，或需要提前实施父 U5-U9，停止并回到父计划确认。
- **Tail ownership:** 实施者负责本文全部 U-ID、Verification Contract 与 Definition of Done；父计划 U5-U9 仍由父计划继续跟踪。
- **Open blockers:** 无。

---

## Product Contract

### Summary

本计划覆盖父计划 U4 的完整 spatial/structural command 范围：完成态 move/transform/appearance、visibility、nudge、align/distribute/match-size、layer patch/reorder/step、pipe create/geometry/style、paste 与 delete。
新 Command 通过 U2 `CommandManager` 执行，旧 headless API 在父计划 U5 删除前只作为调用同一 history-free primitive 的过渡包装器保留；copy、selection、materials、clipboard counters、Stage gesture lifecycle 与框架接线继续留在命令外。

### Problem Frame

U1-U3 已交付 deterministic document values、opaque Command issuer、唯一的 Manager 状态机以及 content/import Command catalog，但所有空间和结构编辑仍停留在 legacy `HeadlessState` mutator 上。
这些 mutator 会读取 selection、materials 或 clipboard，自行生成 ID、checkpoint、修改 selection，并在一个函数内混合 factory-time intent resolution 与 document mutation，因此无法直接进入 Manager 的 isolated draft。

U4 的职责是把这些行为拆成“创建 Command 前冻结瞬态依赖”和“execute 时只依据 frozen intent 与 current document 计算结果”两段。
迁移必须保留既有几何、图层、管道与粘贴结果，同时把合并范围缩到显式 nudge、把 paste 的全部新实体身份前置，并为父 U5-U8 留下稳定的 factory/output/selection-hint contract。

### Requirements

以下 ID 是本文局部需求；括号中的父计划 ID 保留原始追踪关系。

**Command coverage and authority**

- R1. commands layer 必须为 visual move/transform/appearance、visibility、nudge、align、distribute、match-size、layer patch/front/back/forward/backward、pipe add/geometry/style、paste 与 delete 提供具名 factory。（parent R2, R6）
- R2. 每个 factory 必须签发 U1 opaque `DocumentCommand`，且 public descriptor 不携带 mutable draft callback、generic document patch、legacy state reference 或 transient store reference。（parent R1, R6, KTD13）
- R3. 每个 executor 只能调用同步、本地、history-free primitive；不得读取 selection、materials、clipboard、runtime values，或调用 random、network、file、DOM、Konva、timer 与 framework API。（parent R5, R8）
- R4. 每个 changed execute 必须由 U2 Manager 形成一条原子 history transition、一次 revision 与一次 document event；spatial factory 不自行 checkpoint、清 redo、恢复 selection 或发布通知。（parent R7, R16-R18, R21）

**Explicit targets and visual geometry**

- R5. 所有 target-ID 输入必须在 factory 阶段验证、排序和去重；Command 创建后 selection 顺序或内容变化不得改变 move、geometry、layer 或 delete 的目标集合。（parent R6-R8, KTD2）
- R6. 完成态 move、transform 与 appearance 必须冻结显式 final patches，保留 duplicate-ID last-write-wins、invalid scalar ignore、visual clamp、scale reset 与 pipe width/height/rotation guard，并且一次 batch 只形成一条 history。（parent R7, R12）
- R7. Visibility、align、distribute、match-size 和 layer 操作必须从显式 target set 计算；missing target 可跳过，但低于本操作最小有效目标数或计算后等值时必须 no-op。（parent R10-R11）
- R8. Nudge 必须冻结有限非零 delta，只对同一 canonical target set 提供 merge metadata；重排后的相同 IDs 可以合并，不同目标、其他 changed Command、undo/redo/reset 或超出 Manager 窗口后必须分开。（parent R14-R15; parent AE3）
- R9. Match-size 必须在 factory 阶段根据 readonly node snapshot 与 material definitions 解析每个目标的 keep-ratio 决策；execute 不得读取 materials，且后续 material 变化不得改变已创建 Command。（parent R5-R8, KTD2）

**Layer and pipe behavior**

- R10. Layer reorder/step 必须保留 z-index 加 store-order tie-break、selected block order、adjacent unselected crossing 与全序列 `0..n-1` normalization；所有 layer Commands 默认不合并。（parent R6-R7）
- R11. Pipe add factory 必须在 execute 前固定 pipe ID、名称与 canonical world-point geometry；changed execute 根据 current document 取得 top z-index，返回 pipe ID 与 replace-selection hint，identity collision 或无效 geometry 必须 no-op。（parent R6-R11）
- R12. Pipe geometry update 必须一次替换 local points 与派生 visual bbox；missing/non-pipe target、少于两个 canonical finite points或等值 geometry 必须 no-op。（parent R7, R10-R12）
- R13. Pipe style factory 必须把 sparse patch 投影成 JSON-safe intent，并明确区分“未请求修改”和“清除 optional field”；其 normalization、clamp、flow-value filtering 与 optional-key cleanup 必须保持现有行为。（parent R6, R8, R10-R11）

**Paste, delete, and transient boundaries**

- R14. Copy 必须继续是 session clipboard action且不创建 Command；paste factory 接收 frozen clipboard nodes 与当前 paste count，固定有效 offset、source order以及所有新 node/binding/visual-rule IDs。（parent R5, R8, KTD2）
- R15. Paste execute 必须以 current document 的 top z-index 为基准连续放置完整 clone group；任何新 node identity collision 或 clone-group identity invariant 失败都必须使整组 no-op，不得部分插入。（parent R7, R10-R11）
- R16. Successful paste 必须返回全部新 node IDs 与 replace-selection hint；Command 不修改 clipboard 或 paste count，壳层只在 changed result 后协调 selection 与递增 paste count。（parent R5, R9, R20; parent AE5）
- R17. Delete 必须冻结 canonical target set并在一个 batch 删除所有仍存在的目标；missing IDs 可跳过，全部 missing 为 no-op，changed result不恢复或记录 selection，壳层按 committed document过滤无效 selection。（parent R7, R9, R20）

**Migration boundary and parity**

- R18. Legacy headless mutator 在父 U5 前必须保留当前 root/headless export、return 与 checkpoint behavior，但其领域计算必须改为调用 U4 history-free primitives；paste 为 cloned visual rules 分配新 IDs 是本文明确的文档值兼容例外。（parent R3, KTD12）
- R19. Commands barrel 必须显式导出 public-safe factories、command input/output types与 geometry/layer kind types，同时隐藏 target canonicalizer、identity allocator、projector、resolver、issuer、history 与 mutable draft types；package root在本文中不得新增 Manager/Command exports。（parent R1, R3, KTD12-KTD13）
- R20. 新 Command 与对应 legacy wrapper 在相同 initial document、固定 generated IDs 和等价显式输入下必须产生相同 canonical `EditorDocument`，R18 的 visual-rule identity刷新除外。（parent R2, R6, R23）
- R21. Stage preview/commit/cancel、React/Vue actions、hotkey dispatch、selection reconciliation 与 clipboard session ownership必须留给父 U5-U8；本文只交付 core factories、primitives、legacy adapters与 tests。（parent R4-R5, R12-R13）

### Key Flows

- F1. **Completed visual intent:** Stage 或 panel 在命令外完成 preview/draft，向 factory 交付 final move/transform/appearance patches；factory冻结payload，Manager一次提交整个batch。
- F2. **Derived geometry intent:** Shell从当前selection解析canonical target IDs；align/distribute/layer在execute-time current document上计算，match-size额外使用factory-time frozen keep-ratio decisions；不足目标或等值结果返回no-op。
- F3. **Nudge merge:** 每个keydown创建包含delta与canonical target key的Command；U2 Manager仅合并连续、同type/group/target且位于窗口内的changed nudge。
- F4. **Pipe commit:** 已完成的world points在factory阶段canonicalize；add固定identity，geometry/style update固定target与payload；Manager一次提交pipe points、bbox或style，不接触gesture preview。
- F5. **Paste and delete:** Copy在session channel建立clipboard snapshot；paste factory冻结clone plan与new IDs，delete factory冻结targets；Manager只提交document，壳层在changed result后处理selection与paste count。
- F6. **Legacy parity transition:** Legacy wrapper先按旧规则解析session输入与checkpoint，再调用与Command相同的history-free primitive；root callers继续编译直到父 U5-U8切换。

### Acceptance Examples

- AE1. **Covers R5-R8.** Given 同一批节点发生多次preview，when只把terminal move/transform patches创建为Command，then一次execute只产生一条history；when target ID顺序变化但集合相同的nudge发生在窗口内，then它们合并为一步。
- AE2. **Covers R7, R9.** Given match-size Command已从node/material snapshot构造，when selection或material随后变化，then execute仍作用于原canonical targets并使用创建时keep-ratio；when有效targets不足两个，then no-op且redo保持。
- AE3. **Covers R8.** Given连续nudge同一target set，when插入另一个changed Command或切换target set，then merge chain中断；failure/no-op不清redo、不递增revision，也不刷新merge anchor。
- AE4. **Covers R10.** Given nodes含相同或稀疏z-index且selection含重复/missing IDs，when执行front/back/forward/backward，then document得到稳定全序列、selected block顺序不变且只增加一条history；再次执行等值操作为no-op。
- AE5. **Covers R11-R13.** Given pipe draw/edit/style payload包含重复点、non-finite点、blank binding keys或需要清除的optional fields，when factory投影并execute，then valid intent一次原子更新，invalid/missing/non-pipe/equal intent保持Manager state不变。
- AE6. **Covers R14-R16; advances parent AE5.** Given clipboard含多个带bindings和visual rules的nodes，when paste Command创建后clipboard被修改，then execute仍按创建时snapshot/offset/new IDs一次插入整组并返回new node IDs与selection hint；undo一次移除整组。
- AE7. **Covers R15-R16.** Given paste Command的任一new node ID在execute-time document已存在，when execute，then整组no-op、无output/hint且redo/revision/event保持；不存在collision时z-index从execute-time current top连续分配。
- AE8. **Covers R5, R17.** Given delete targets包含existing、duplicate与missing IDs，when execute，then existing targets一次删除、missing被忽略且shell可过滤当前selection；undo恢复nodes但不自动恢复历史selection。
- AE9. **Covers R18-R20.** Given相同初始document、target inputs、clipboard snapshot与固定IDs，when legacy mutator和new Command分别执行等价spatial sequence，then canonical documents相等，且commands barrel不泄漏primitive或root public cutover。

### Success Criteria

- U4 范围内每个持久化意图都有 commands-layer factory、history-free primitive和Manager-level changed/no-op/undo/redo tests。
- 所有目标集合、transient material/clipboard payload、pipe points、paste offset与new IDs在factory阶段固定；execute/undo/redo不读取session或调用random。
- Final visual batches、derived geometry、layer、pipe、paste和delete各自保持现有document calculation，并在Manager中证明一意图一history；只有nudge携带merge descriptor。
- Copy、selection、materials、clipboard counters与gesture preview不进入Command/history；changed selection hints仅用于pipe create与paste。
- Legacy U4 wrappers继续供当前workspace callers使用，但只保留session resolution、return、selection与checkpoint责任；新旧canonical parity证明规则只有一份。
- Parent U5可公开完整U3+U4 command catalog并删除raw mutators，Parent U6-U8可直接消费稳定的completed-intent factories而无需重新决定target、identity、merge或hint语义。

### Scope Boundaries

本文包含 U4 的 editor-core command factories、package-private spatial primitives、legacy adapter refactor、commands barrel与core tests。

#### Deferred to Follow-Up Work

- Parent U5：root/headless public cutover、legacy mutator/history/state removal、session facade与hotkey dispatch port。
- Parent U6：Stage gesture baseline、preview-only pointermove、terminal intent discriminator、cancel/revert与duplicate-terminal latch。
- Parent U7/U8：React/Vue Manager ownership、Command creation/execute、selection-hint coordination、clipboard paste-count更新、control drafts与failed-command resync。
- Parent U9：cross-framework shared trace、negative bypass audit、architecture/integration docs与browser smoke。

本文不改变 `EditorDocument` schema、U2 history window/limit、Stage callback shape、framework action signatures、runtime connector protocol或selection model，也不新增generic arbitrary-node insert、generic document patch、macro或async Command。

### Dependencies and Assumptions

- Parent U1由 `docs/plans/2026-07-17-001-refactor-document-command-contracts-plan.md`完成；U4直接使用JSON-safe intent isolation、deep-readonly values、identity validation与private issuer。
- Parent U2由 `docs/plans/2026-07-17-002-refactor-command-manager-history-lifecycle-plan.md`完成；U4不修改Manager changed/no-op/failure、merge、history、event或lifecycle语义。
- Parent U3由 `docs/plans/2026-07-18-001-refactor-content-document-commands-plan.md`完成；U4复用`documentOperations.ts`的node/binding/rule clone/normalize能力以及现有commands barrel/contract tests。
- `commands/index.ts`仍是后续core单元可消费的唯一Command入口，package root故意保留legacy public surface直到parent U5。
- Legacy Stage只在drag/transform end和pipe commit发送完成态payload；完整cancel协议属于parent U6，但不阻塞U4验证Command只接收final values。
- Clipboard只包含document-derived canonical nodes；public paste factory仍必须防御runtime-untrusted结构并在签发前拒绝无法安全投影的payload。

### Sources

| Source | Relevance |
| --- | --- |
| `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` | Product Contract、parent KTD与U4原始范围。 |
| `docs/plans/2026-07-18-001-refactor-content-document-commands-plan.md` | 已落地的factory/primitive/legacy-wrapper迁移模板与parent U4 handoff。 |
| `packages/editor-core/src/commands/commandIssuer.ts` | U4 factories必须使用的opaque intent/executor registry。 |
| `packages/editor-core/src/commands/commandManager.ts` | changed/no-op/merge/undo/redo/event断言的唯一执行边界。 |
| `packages/editor-core/src/commands/documentOperations.ts` | Clone、normalize、equality与paste payload准备的共享canonical operations。 |
| `packages/editor-core/src/headless/nodesVisual.ts` | Visual field rules、pipe guards、legacy merge与visibility/nudge计算。 |
| `packages/editor-core/src/headless/geometry.ts` | Align/distribute/match-size算法、minimum target counts与material keep-ratio lookup。 |
| `packages/editor-core/src/headless/layer.ts` | Stable order、block/step movement、z-index normalization与legacy checkpoints。 |
| `packages/editor-core/src/headless/pipes.ts` | World-point canonicalization、pipe defaults、bbox/local-point同步与random ID。 |
| `packages/editor-core/src/headless/pipeStyle.ts` | Sparse style patch、flow-value normalization与optional cleanup。 |
| `packages/editor-core/src/headless/clipboard.ts` | Copy排序、paste offset/z-index/new IDs、selection与delete语义。 |
| `packages/editor-core/src/headless/__tests__/geometry-layer-actions.test.ts` | 当前geometry/layer characterization baseline。 |
| `packages/editor-core/src/headless/__tests__/clipboard-copy-paste.test.ts` | 当前paste order/offset/identity/history baseline。 |

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged.
本文把父计划 U4 拆成六个依赖有序的实现单元，并细化command types、canonical target identity、match-size material projection、pipe optional-field encoding、paste clone identity与legacy transition boundary。

### Key Technical Decisions

- KTD1. **沿用U3的Command与legacy共用primitive模式。** `geometryCommands.ts`、`layerCommands.ts`、`pipeCommands.ts`与`clipboardCommands.ts`各自拥有public factory和package-private pure resolver；legacy wrapper只负责读取session state、调用checkpoint与应用resolver结果，不允许Command导入`HeadlessState`或legacy history。(implements parent KTD3, KTD12-KTD13)
- KTD2. **Canonical target set只有一种编码。** Factory对target IDs执行non-blank validation、去重与stable lexical sort，但保留原始ID值；executor把它当集合并按current document order取node，避免排序改变geometry/layer计算。Nudge `targetKey`使用无分隔符碰撞的canonical serialization，而不是简单逗号join。(implements parent KTD2, KTD5)
- KTD3. **完成态visual intent按用户语义分type但共享patch resolver。** Move、transform与appearance分别使用`node.visual.move`、`node.visual.transform`与`node.visual.appearance`，visibility与nudge有独立type；public appearance factory只接受opacity/fill/stroke/strokeWidth，所有新Command的visible修改统一经visibility factory签发。底层resolver仍保留legacy raw visual patch所需的visible规则，每条public路径只投影本领域允许字段，合并duplicate-ID patch后一次构造next nodes。Move/transform/appearance/visibility默认不合并，只有nudge发布`keyboard-nudge` merge group；这保留event/history中的用户意图，又不复制field rules。(implements parent KTD5-KTD6)
- KTD4. **Final patch与derived operation采用不同execute策略。** Move/transform/appearance冻结final values并直接应用；visibility、nudge、align、distribute、match-size与layer只冻结targets/parameters，并依据execute-time current document推导next values。这样stale target自然no-op，Command仍不读取document以外的transient state。
- KTD5. **Match-size在factory阶段冻结material-dependent decision。** Factory从readonly target-node snapshot与material definitions解析`keepRatio`，intent只保存canonical target IDs及每个target的boolean decision；execute复用current dimensions计算next size，不再查materials，因为materials是transient state而非Manager authority。(implements parent KTD2)
- KTD6. **Layer type保留操作方向。** Direct patch使用`node.layer.patch`；front、back、forward与backward各有独立command type，内部仍分别复用block reorder与adjacent step算法。所有操作先构造完整ordered IDs和normalized patches，再一次替换nodes，防止逐node写入泄漏中间顺序。
- KTD7. **Pipe points在factory阶段canonicalize。** Add/update factory移除non-finite与相邻重复world points并冻结derived bbox/local points；不足两点形成inert no-op intent。Add同时冻结name与预分配pipe ID，execute只计算top z-index并在changed时返回pipe ID及replace-selection hint。(implements parent KTD2, KTD8)
- KTD8. **Pipe style使用JSON-safe field operations表达clear。** Factory把sparse runtime patch投影为一组明确的set/clear operations；未出现字段不修改，blank/empty/unsupported值按现有规则形成clear或inert operation。Intent中不保留`undefined`，因为U1 issuer拒绝它；executor一次生成canonical geometry并删除empty optional keys。
- KTD9. **Paste factory冻结完整clone plan。** Input包含readonly clipboard nodes与current paste count；factory保持clipboard order、计算effective offset、clone/normalize payload，并为每个node及其node-local bindings/visual rules预分配unique IDs。Execute只检查current document node-ID collision、计算top z-index并一次append整组；这满足parent KTD2的deterministic、batch-atomic边界。
- KTD10. **Paste changed output与session更新分离。** Changed result同时返回`nodeIds` output和相同IDs的replace-selection hint；no-op无output/hint。Clipboard内容与paste count不属于document，Command不修改它们；legacy wrapper和后续shell仅在changed后更新selection/count。(implements parent KTD8)
- KTD11. **Delete不返回selection hint。** Command只删除explicit targets；Manager changed后shell依据最新document过滤当前selection。Undo恢复snapshot中的nodes但Manager不保存selection，因此不会重新选中被恢复node。(implements parent KTD8, parent R20)
- KTD12. **Identity collision在能判断的最早边界失败且不允许partial paste。** Factory使用有限重试生成clone-group内unique IDs；execute-time node ID与current document冲突使整组no-op。Binding/rule IDs按document validator的node-local namespace检查，任何clone内部duplicate使factory拒绝而不是交给Manager产生invalid-document failure。
- KTD13. **Commands barrel扩张，package root保持不变。** U4 factories、public input/output与kind types只从`commands/index.ts`显式导出；target helpers、patch projectors、pipe normalization、paste plan builders与resolvers保持internal。Root/headless仍暴露legacy U4 symbols直到parent U5完成atomic breaking cutover。(implements parent KTD12-KTD13)
- KTD14. **Visual-rule clone identity刷新是有意的parity exception。** Legacy paste adapter改为与Command共享paste-plan builder，因此除node/binding IDs外也为copied visual rules分配新IDs；node visual/content/order仍保持legacy结果。测试和handoff必须显式记录这一差异，避免U5/U8误当回归。

### Command Catalog

| Domain | Public factories | Command types | Factory-time resolved values | Merge / changed output |
| --- | --- | --- | --- | --- |
| Final visual | `createMoveNodesCommand`, `createTransformNodesCommand`, `createPatchNodesAppearanceCommand` | `node.visual.move`, `node.visual.transform`, `node.visual.appearance` | canonical target patches、allowed field projection | no merge / none |
| Visual actions | `createSetNodesVisibleCommand`, `createNudgeNodesCommand` | `node.visual.set-visible`, `node.visual.nudge` | canonical target IDs、visible或finite delta | nudge only / none |
| Derived geometry | `createAlignNodesCommand`, `createDistributeNodesCommand`, `createMatchNodeSizesCommand` | `node.geometry.align`, `node.geometry.distribute`, `node.geometry.match-size` | target IDs、kind、match-size keep-ratio map | no merge / none |
| Layer | `createPatchNodeLayersCommand`, `createReorderNodeLayersCommand`, `createStepNodeLayersCommand` | `node.layer.patch`, `node.layer.front`, `node.layer.back`, `node.layer.forward`, `node.layer.backward` | patches或target IDs、direction | no merge / none |
| Pipe | `createAddPipeCommand`, `createUpdatePipeGeometryCommand`, `createUpdatePipeStyleCommand` | `pipe.add`, `pipe.update-geometry`, `pipe.update-style` | pipe ID、name、canonical geometry、JSON-safe style operations | no merge / add returns pipe ID + selection hint |
| Clipboard structure | `createPasteNodesCommand`, `createDeleteNodesCommand` | `node.paste`, `node.delete` | frozen clone plan、paste offset、new IDs或target IDs | no merge / paste returns node IDs + selection hint |

Command type strings与public factory names在本文实施后均视为commands-layer contract；实现可以只调整不影响语义的input type命名，不得把表内factory合并为generic document/spatial patch入口。

### High-Level Technical Design

U4期间新旧写入口汇入同一domain resolver，但只有Command路径由Manager裁决history、merge、revision与events。

```mermaid
flowchart TB
  Document[Readonly document snapshot] --> Factory[Spatial command factory]
  Session[Selection materials clipboard paste count] --> Factory
  Ids[Factory-time ID allocation] --> Factory
  Factory --> Command[Opaque frozen Command]
  Command --> Manager[CommandManager]
  Manager --> Draft[Isolated EditorDocument draft]
  Draft --> Resolver[History-free spatial resolver]
  Resolver --> Guard[Normalize validate compare]
  Guard --> Commit[History revision event]
  Legacy[Legacy headless wrapper] --> Checkpoint[Legacy checkpoint]
  Checkpoint --> Resolver
```

Final-value与derived-value Commands共享target contract，但在execute时读取的内容不同。

```mermaid
flowchart TB
  Intent[Completed user intent] --> Targets[Validate dedupe sort target IDs]
  Targets --> Kind{Intent shape}
  Kind -->|move transform appearance| Final[Freeze final patches]
  Kind -->|align distribute layer| Derived[Freeze kind and targets]
  Kind -->|match size| Material[Freeze keep-ratio decisions]
  Kind -->|nudge| Merge[Freeze delta and canonical merge key]
  Final --> Execute[Execute against current document]
  Derived --> Execute
  Material --> Execute
  Merge --> Execute
  Execute --> Enough{Enough valid targets and changed result}
  Enough -->|yes| Atomic[Replace nodes once]
  Enough -->|no| NoOp[Manager no-op]
```

Paste的document commit与session后处理分开，identity collision在append前整体裁决。

```mermaid
sequenceDiagram
  participant Shell
  participant Factory as Paste factory
  participant Manager
  participant Resolver as Paste resolver

  Shell->>Factory: clipboard snapshot plus paste count
  Factory->>Factory: clone payload allocate all IDs freeze offset
  Factory-->>Shell: opaque node.paste Command
  Shell->>Manager: execute Command
  Manager->>Resolver: current nodes plus frozen clone plan
  alt every identity is valid and available
    Resolver-->>Manager: append complete group
    Manager-->>Shell: changed output plus selection hint
    Shell->>Shell: select IDs and increment paste count
  else collision invalid group or empty plan
    Resolver-->>Manager: unchanged document
    Manager-->>Shell: no-op without output or hint
  end
```

### Sequencing

```mermaid
flowchart LR
  ParentU1[Completed parent U1 contracts] --> U1[U1 visual support and final commands]
  ParentU2[Completed parent U2 manager] --> U1
  ParentU3[Completed parent U3 content commands] --> U1
  U1 --> U2[U2 derived geometry]
  U1 --> U3[U3 layer commands]
  U1 --> U4[U4 pipe commands]
  U1 --> U5[U5 paste and delete]
  U2 --> U6[U6 catalog and parity]
  U3 --> U6
  U4 --> U6
  U5 --> U6
  U6 --> ParentU5[Parent U5 public cutover]
  U6 --> ParentU6[Parent U6 Stage protocol]
```

### System-Wide Impact

- **Core maintainers:** Spatial mutation新增或修改时必须以显式target Command表达，并把规则放在history-free resolver；selection-driven raw mutator与generic patch不能成为新入口。
- **Framework maintainers:** Parent U7/U8将获得稳定的factory、output与hint contract，但U4不改变当前controller/store API，所以本文完成后workspace仍处于legacy caller过渡期。
- **Interaction behavior:** Document结果保持现有语义；nudge从legacy所有visual patch共用merge key收窄为唯一显式merge intent，其他completed gestures由后续Stage/control层保证只提交一次。
- **Clipboard behavior:** Copy、paste count与selection保持session-only；paste document payload现在包含独立visual-rule IDs，这是为后续draft keys和deterministic replay建立的有意修正。
- **Package consumers:** 本文不产生root public API breaking change；consumer migration与legacy symbol删除仍由parent U5-U9完成。

### Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Target sorting改变distribute/layer的稳定顺序 | Intent只canonicalize ID集合；executor始终从current document order恢复items与tie-break index。 |
| Visual patch command重新引入过宽的generic mutation | 按move/transform/appearance拆command type与allowed field projector，z-index和pipe geometry只能走专用Commands。 |
| Match-size在execute读取materials或使用stale framework state | Factory接收readonly snapshots并只冻结per-target keep-ratio booleans；static audit禁止materials/session imports。 |
| Nudge targetKey分隔碰撞导致错误merge | 使用canonical serialization并覆盖包含标点、重排、duplicate和不同target set的merge tests。 |
| Pipe optional `undefined` 无法通过U1 issuer | Factory把clear变为JSON-safe field operation，测试set/clear/absent三态与canonical optional-key cleanup。 |
| Paste在中途发现identity collision后已插入部分nodes | Resolver先验证整个clone plan与current node namespace，再构造一次new array；collision test断言exact Manager snapshot不变。 |
| Paste仍在execute或redo生成random IDs | Factory-time allocation完成后开始监控random；execute/undo/redo调用数必须保持0且redo IDs不变。 |
| Legacy paste visual-rule ID变化被误判为回归 | R18、KTD14、parity fixture与legacy test都明确唯一兼容例外，并验证rule内容/顺序不变。 |
| Command与legacy wrapper复制几何或管道算法 | 每个domain只有一个resolver/projector，新旧路径使用固定IDs比较canonical document。 |
| Root提前导出半套U4 API | 只扩展commands barrel，并在runtime/type public tests中同时断言commands存在、package root不存在。 |

### Alternatives Considered

- **让Command直接调用legacy mutator:** 拒绝，因为mutator要求writable `HeadlessState`并自行读取selection/checkpoint，会在Manager内形成第二写入权威。
- **一个generic spatial patch Command:** 拒绝，因为它会混淆move、transform、appearance、layer、pipe与paste意图，削弱event identity和merge边界。
- **Factory冻结所有derived final patches:** 拒绝，因为align/distribute/layer应作用于execute-time current document；只冻结targets与参数能正确处理stale/missing targets并保持intent语义。
- **Match-size在executor查materials:** 拒绝，因为materials是transient state，不属于`EditorDocument`或Manager authority。
- **Paste复用source binding/rule IDs:** 拒绝，因为clone是新实体集合；独立factory-time IDs避免后续draft key与debug trace仍耦合source identity。
- **U4同时迁移Stage/React/Vue:** 拒绝，因为gesture cancellation、framework ownership与session reconciliation有独立依赖，父计划已放在U6-U8。

### Sources and Research

- 当前U1/U2实现确认issuer会隔离并冻结JSON-safe intent，Manager会在isolated draft执行、normalize/validate/compare后原子commit，因此U4不需要新增transaction、inverse或result协议。
- U3实现确认每个commands module可以同时拥有public factory与package-private resolver，legacy wrapper只保留checkpoint/return责任；U4沿用这条已验证路径。
- `nodesVisual.ts`与Stage callbacks证明final batch patch已经存在，但legacy `nodesVisual` merge key会跨move、transform、appearance合并；本文将merge明确收窄到nudge。
- `geometry.ts`证明align/distribute依赖document order，match-size唯一读取transient materials；这直接决定canonical target与factory-time keep-ratio分离。
- `layer.ts`证明front/back/step会重写完整z-index序列，不能被拆成逐node Commands。
- `pipes.ts`与`pipeStyle.ts`证明geometry bbox、local points和optional flow fields必须在单一pipe resolver中一起规范化。
- `clipboard.ts`证明copy排序、paste offset和z-index顺序已经稳定，但visual-rule IDs尚未刷新且random/selection/checkpoint混在document mutation中。
- 仓库没有`CONCEPTS.md`或`docs/solutions/`；本计划不引入外部库，已有U1-U3实现和多个直接domain examples足以确定方案，因此未进行外部研究。

---

## Implementation Units

### U1. Establish Spatial Target Support and Final Visual Commands

**Goal:** 建立canonical target/patch基础，并把完成态move、transform、appearance、visibility与nudge迁为具名Commands。

**Requirements:** R1-R8, R18-R20; F1, F3, F6; AE1, AE3, AE9; KTD1-KTD4, KTD13.

**Dependencies:** Parent U1-U3 completed.

**Files:**

- Create `packages/editor-core/src/commands/spatialCommandSupport.ts`.
- Create `packages/editor-core/src/commands/geometryCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/nodesVisual.ts`.
- Create `packages/editor-core/src/commands/__tests__/visual-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/nodes-visual-patch.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/history-merge-window.test.ts`.

**Approach:**

- 建立package-private target canonicalizer与collision-safe target-key encoder；blank ID在factory签发前失败，duplicate/reordered valid IDs得到同一canonical set。
- 把legacy `patchNodesVisual`的duplicate patch merge、field allowlist、clamp、pipe guard与scale reset提取成接受readonly nodes和explicit patches的next-value resolver。
- 分别签发move、transform与appearance Commands，每类只投影允许字段；appearance不接受visible，避免绕过具名visibility intent；空、missing、invalid-only与normalized-equal patches产生no-op。
- Visibility与nudge factory接收explicit target IDs；visibility计算当前不同值，nudge验证finite/non-zero delta并在execute-time current coordinates上累加。
- 只有nudge携带`keyboard-nudge` merge descriptor与canonical target key；final visual/visibility无merge。
- Legacy wrappers继续从`selectedNodeIds`解析visibility/nudge targets并按旧时点checkpoint，但应用与Commands相同的resolver；`patchNodeText`继续使用U3 node primitive，不纳入本单元。

**Execution note:** 先用legacy tests刻画duplicate patch、pipe field guard与merge baseline，再把新Command期望明确调整为only-nudge merge。

**Patterns to follow:** `canvasCommands.ts`的inert scalar projection、`nodeCommands.ts`的next-nodes resolver，以及U2 `command-manager-history.test.ts`的targetKey/merge assertions。

**Test scenarios:**

1. Move对multi-node final x/y patches一次changed，undo/redo一起恢复全部nodes；command type/event为`node.visual.move`且无merge。
2. Transform保留minimum width/height、finite rotation与scale reset；pipe只接受x/y而拒绝width/height/rotation/scale fields。
3. Appearance覆盖opacity clamp、non-empty fill/stroke与strokeWidth clamp；visible、zIndex或geometry fields不能穿透，visible只由visibility Command修改。
4. Duplicate patch IDs按input order last-write-wins，factory后修改原patch array/object不影响execute。
5. Empty、missing target、invalid-only与normalized-equal batch返回no-op，保留exact snapshot reference、redo、revision、event count与merge anchor。
6. Visibility对explicit existing targets一次修改，少于legacy batch阈值、全部missing或already-equal为no-op；selection变化不重定向已创建Command。
7. Nudge拒绝non-finite或zero delta；valid delta基于execute-time coordinates计算并形成一条history。
8. Covers AE1 / AE3. Reordered/duplicated相同targets在窗口内merge；不同targets、不同type、intervening changed、undo/redo/reset与窗口外输入不merge。
9. Target IDs包含comma、quote或其他分隔字符时canonical key不碰撞；不同ID arrays不能得到相同merge identity。
10. Legacy visual wrappers与Command在相同initial nodes和patches下产生相同canonical document，同时保留legacy checkpoint/return behavior。
11. Commands barrel只导出visual factories与必要input/kind types，不导出canonicalizer、target-key encoder、projector或resolver；package root仍不导出U4 factories。

**Verification:** Final visual Commands通过Manager证明explicit target、field isolation、batch atomicity与only-nudge merge，legacy wrappers不再拥有第二份visual calculation。

### U2. Migrate Align, Distribute, and Match-Size Commands

**Goal:** 把派生几何操作迁为基于canonical targets和current document的Commands，并在factory阶段隔离material-dependent keep-ratio。

**Requirements:** R1-R5, R7, R9, R18-R20; F2, F6; AE2, AE9; KTD1-KTD2, KTD4-KTD5, KTD13.

**Dependencies:** U1.

**Files:**

- Modify `packages/editor-core/src/commands/geometryCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/geometry.ts`.
- Create `packages/editor-core/src/commands/__tests__/geometry-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/geometry-layer-actions.test.ts`.

**Approach:**

- 把bbox、stable sort、gap calculation、aspect ratio与match patch calculation改为不依赖`HeadlessState`的package-private resolvers，并统一委托U1 visual next-value resolver。
- Align/Distribute factory冻结canonical target IDs与kind；executor从current document按store order收集valid nodes，分别要求至少2/3个有效targets。
- Match-size factory接收readonly current node snapshot、material definitions、target IDs与kind，只冻结per-target keep-ratio map；executor使用current dimensions选择max width/height并保持原aspect-ratio算法。
- Material type缺失时沿用`fallbackRenderTypeForNodeType`；Command创建后material、selection或snapshot对象变化不影响已冻结decision。
- 所有derived geometry Commands无merge；legacy wrappers继续读取selection/materials并委托相同projector/resolver。

**Patterns to follow:** 当前`geometry.ts`的bbox/sort/aspect-ratio helpers、U3 add-from-material的factory-time material projection与U1 final visual resolver。

**Test scenarios:**

1. Align覆盖left/right/top/bottom/hcenter/vcenter，按valid target bbox计算且不修改非目标nodes。
2. Distribute覆盖hspace/vspace，保留document-order tie-break、first/last位置与不同node尺寸的gap算法。
3. Match-size覆盖width/height/both；circle/polygon/image/svg保持比例，rect/text不强制比例，pipe-invalid size fields仍由visual resolver保护。
4. Covers AE2. Factory后修改materials、node snapshot或selection不改变keep-ratio/targets；execute只读取current document dimensions。
5. Target被删除或变为invalid geometry后，resolver跳过它；有效target少于2/3时返回no-op且redo/revision/event不变。
6. Reordered/duplicated target IDs产生相同document结果；计算顺序仍来自current document，不来自lexical target order。
7. Already-aligned、equal-gap与already-matched结果no-op；changed operation各只形成一条history且undo/redo恢复完整batch。
8. Missing material definition使用node-type fallback；custom image/svg material在factory时解析为keep-ratio，随后material removal不改变Command。
9. Legacy align/distribute/match wrappers与Command在相同targets/materials下产生相同canonical document并保持legacy checkpoint behavior。
10. Execute/undo/redo不访问materials store、random、selection或framework；geometry command source无`HeadlessState`与legacy history import。

**Verification:** 所有11种derived geometry intent在explicit target、material isolation、minimum cardinality、no-op与single-history语义上可由Manager独立证明。

### U3. Migrate Layer Patch, Reorder, and Step Commands

**Goal:** 把direct layer patch与front/back/forward/backward迁为稳定全序列、显式目标且一次提交的Commands。

**Requirements:** R1-R5, R7, R10, R18-R20; F2, F6; AE4, AE9; KTD1-KTD2, KTD4, KTD6, KTD13.

**Dependencies:** U1.

**Files:**

- Create `packages/editor-core/src/commands/layerCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/layer.ts`.
- Create `packages/editor-core/src/commands/__tests__/layer-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/geometry-layer-actions.test.ts`.

**Approach:**

- 提取comparable z-index、store-index tie-break、effective target resolution、block reorder、step crossing与normalized patch计算为history-free resolvers。
- Direct patch factory合并duplicate node IDs并只保留finite z-index；executor一次构造next nodes，empty/invalid/missing/equal patches为no-op。
- Front/back factory按current stable order把selected block移到边界；forward/backward factory只让selected items跨过相邻unselected items并保留selected内部顺序。
- 所有directional operations产生完整ordered IDs，再把全node z-index规范到`0..n-1`；即使目标已在边界，稀疏/重复z-index需要normalization时仍是changed。
- 所有layer Commands无merge；legacy convenience wrappers与generic apply functions委托同一resolvers并保留root signatures直到parent U5。

**Patterns to follow:** 当前`layer.ts`的ordered item与step algorithms、U1 canonical target support和U3 wrapper parity tests。

**Test scenarios:**

1. Direct patch对多个nodes一次更新z-index，duplicate IDs last-write-wins；non-finite、missing与equal entries不产生invalid document或history。
2. Front/back在selected targets含duplicate/missing IDs时只使用existing set，保持selected block的原stable order并规范所有z-index。
3. Forward/backward让每个selected item最多跨过一个相邻unselected item，不颠倒连续selected block。
4. Equal z-index按store index稳定排序，non-finite legacy z-index按现有comparable fallback处理后输出`0..n-1`。
5. Covers AE4. Sparse/duplicate z-index即使selected已位于front/back也执行normalization一次；normalized后重复操作no-op并保留redo。
6. Empty/全部missingtargets、one-node step、already-boundary normalized order为no-op，exact Manager snapshot/revision/event不变。
7. 每个directional command type准确出现在execute/undo/redo events且无merge descriptor；每次changed只有一条history。
8. Factory后selection变化不改变targets；Command创建后current document新增unselected node时reorder依据execute-time完整顺序计算。
9. Legacy layer patch/reorder/step/convenience wrappers与Command产生相同canonical z-index map并保持legacy checkpoint semantics。
10. Layer command module不导出ordered builders/resolvers，也不依赖selection state、history或framework。

**Verification:** Layer tests证明全序列normalization、block stability、adjacent step、stale targets与atomic history，同时不把z-index开放给generic visual Command。

### U4. Migrate Pipe Create, Geometry, and Style Commands

**Goal:** 把pipe creation、world-point geometry commit与style updates迁为factory-time canonical、JSON-safe且可独立撤销的Commands。

**Requirements:** R1-R4, R11-R13, R18-R20; F4, F6; AE5, AE9; KTD1, KTD7-KTD8, KTD13.

**Dependencies:** U1.

**Files:**

- Create `packages/editor-core/src/commands/pipeCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/pipes.ts`.
- Modify `packages/editor-core/src/headless/pipeStyle.ts`.
- Create `packages/editor-core/src/commands/__tests__/pipe-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/pipe-style-actions.test.ts`.

**Approach:**

- 把world-point cleaning、consecutive duplicate removal、minimum bbox padding与local-point projection提取为factory/legacy共享projector；Command intent保存canonical geometry而非raw mutable points。
- Add factory在geometry有效时解析explicit/fallback/default name并预分配pipe ID；无效geometry形成inert intent，executor不调用random且只在ID available时按current max z-index append完整pipe node。
- Successful add返回`pipeId` output与replace-selection hint；no-op不泄漏unused ID或hint。
- Geometry update factory冻结target ID与canonical geometry；executor要求existing pipe target并一次替换visual x/y/width/height与geometry points，其他style/content保持不变。
- Style factory把每个字段投影为set/clear/inert operation，覆盖dashed、cornerRadius、arrows、flow enable/bindings/values/speed mode/speed；executor一次生成next geometry并清理empty optional keys。
- Pipe visual stroke/strokeWidth/opacity/visibility继续由U1 appearance/visibility Commands处理；width/height/rotation只能由pipe geometry Command派生。
- Legacy add/edit/style wrappers保留return/checkpoint behavior并委托相同projectors/resolvers。

**Patterns to follow:** 当前`normalizePipeWorldPoints`与`patchPipeGeometryStyle`规则、U3 factory input projector以及U1 pipe visual guard。

**Test scenarios:**

1. Add移除non-finite和相邻duplicate points，至少2个canonical points时生成minimum-size bbox/local points、execute-time top z-index与preallocated ID。
2. Empty/one-point/all-invalid geometry为no-op，无history/revision/event/output/hint；ID collision同样保持exact snapshot与redo。
3. Add factory后修改points/name source不影响execute；successful output/hint deep frozen且undo/redo恢复同一pipe ID而不调用random。
4. Geometry update一次同步points与bbox，保留pipe name/style/business data；equal geometry、missing/non-pipe target与invalid points为no-op。
5. Style normalization覆盖cornerRadius booleanization、speed clamp、binding-key trim/clear、active/reverse values过滤和flowSpeedMode canonicalization。
6. Sparse style patch区分absent与clear：未出现字段保持原值，明确clear删除optional key，empty list canonicalize为absent。
7. Geometry与style分别形成独立history entries并按顺序undo/redo；appearance stroke update仍通过U1 command且不能改pipe bbox。
8. Redo available时依次执行missing/equal/invalid pipe Commands，future/revision/event保持；下一changed pipe Command只清future一次。
9. Covers AE5. Factory后监控random、file、network、DOM与gesture state，execute/undo/redo均不访问这些能力。
10. Legacy add/edit/style paths与Commands在fixed pipe ID下产生相同canonical pipe，checkpoint/return signatures保持到parent U5。
11. Commands barrel导出三个pipe factories与add output type，不导出point projector、style operations、pipe builder或resolver。

**Verification:** Pipe suite证明identity、geometry/bbox、style set/clear、selection hint与navigation全部在Manager contract内闭环，gesture lifecycle仍保持在Command外。

### U5. Migrate Paste and Delete Commands While Keeping Copy Transient

**Goal:** 建立deterministic clone-group paste与explicit-target delete Commands，并把clipboard/selection后处理留在session shell。

**Requirements:** R1-R5, R14-R20; F5-F6; AE6-AE9; KTD1-KTD2, KTD9-KTD14.

**Dependencies:** U1; Parent U3 node/binding/rule clone operations.

**Files:**

- Create `packages/editor-core/src/commands/clipboardCommands.ts`.
- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/headless/clipboard.ts`.
- Create `packages/editor-core/src/commands/__tests__/clipboard-commands.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/clipboard-copy-paste.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/clipboard-delete-selected.test.ts`.

**Approach:**

- 保持`copySelectedNodes`为legacy/session helper：按z-index与store-index稳定排序、deep clone、reset paste count，不签发Command或checkpoint。
- Paste factory验证并clone readonly clipboard nodes，冻结`PASTE_OFFSET_STEP * (pasteCount + 1)`，按clipboard order为nodes和每个node-local binding/rule namespace分配unique IDs；source device/content/style/geometry保持canonical copy。
- Empty clipboard签发一个不分配identity的inert paste Command并由Manager裁决no-op；结构错误、non-JSON nested value或无法形成valid canonical node的payload在factory签发前抛出稳定`TypeError`。
- Paste resolver在修改前验证plan非空、new node IDs在current document可用、clone-group identities有效；通过后按current max z-index连续赋值并一次append完整group。
- Changed result返回ordered new node IDs和replace-selection hint；legacy wrapper只在changed后checkpoint、应用nodes、更新selection与paste count。Command executor不接触clipboard或selection。
- Delete factory只冻结canonical target IDs；resolver按set过滤current nodes，至少命中一个才返回next array。Changed result不携带selection hint。
- Legacy delete wrapper只在changed后checkpoint并保持当前clear-selection behavior；parent U7/U8改用committed document过滤selection。
- Legacy paste从本单元起同时刷新visual-rule IDs，测试把它作为唯一有意parity exception并保持rule content/order。

**Patterns to follow:** U3 dataset duplicate的bounded unique-ID allocation、`documentOperations.ts` clone/normalize helpers与U3 add-node selection-hint contract。

**Test scenarios:**

1. Copy仍按z-index/store-index排序并deep clone，empty/missing selection无副作用且不进入Command/history。
2. First/second paste冻结对应24/48 offset，保持clipboard order并按execute-time max z-index连续置顶；Command不修改外部paste count。
3. Covers AE6. Multi-node paste一次changed并返回ordered IDs与相同selection hint；undo一次移除整组，redo恢复同一IDs且不恢复旧selection。
4. 每个pasted node、binding与visual rule使用factory-time new unique ID；source content、business data、rule cases、pipe geometry与order不丢失。
5. Factory后修改clipboard nodes、nested bindings/rules或paste count不影响既有Command；execute/undo/redo不调用random。
6. Covers AE7. 任一new node ID与execute-time document冲突时整组no-op，无partial append、output/hint、redo clear、revision或event。
7. Factory allocation反复碰撞在bounded attempts内重试；无法得到clone-group unique identity时签发前稳定失败且Manager未被调用。
8. Empty clipboard plan签发inert Command并no-op且不调用random；malformed node payload、non-JSON nested value或invalid clone namespace在factory签发前稳定失败，Manager从未被调用。
9. Covers AE8. Delete canonicalizesduplicate/reordered/missing IDs，删除所有existing targets为一条history；全部missing/empty为no-op。
10. Delete Command创建后selection变化不改变targets；changed result无hint，undo恢复nodes但不自动选择它们。
11. Legacy paste/delete wrappers保持return、checkpoint、selection与paste-count behavior；除visual-rule IDs刷新外与Command canonical document相等。
12. Clipboard command module不导入`HeadlessState`、selection、history或system clipboard API，commands barrel不导出copy Command。

**Verification:** Paste/delete tests证明clone identity、offset/top order、group collision atomicity、output/hint与selection/clipboard边界，copy仍完全留在session channel。

### U6. Publish the U4 Catalog and Prove Spatial Parity

**Goal:** 收拢U4 commands-layer API与跨domain parity fixture，证明parent U5-U8可以安全切换而不重新打开内部写能力。

**Requirements:** R1-R21; F1-F6; AE1-AE9; KTD1-KTD14.

**Dependencies:** U1-U5.

**Files:**

- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-contract.test.ts`.
- Create `packages/editor-core/src/commands/__tests__/spatial-command.fixtures.ts`.
- Create `packages/editor-core/src/commands/__tests__/spatial-command-parity.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/content-command.fixtures.ts` only if shared fixture extraction removes duplication without changing U3 coverage.
- Modify `packages/editor-core/src/headless/__tests__/headless-public-api.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-h2-public-api.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-panel-public-api.test.ts`.
- Modify `packages/editor-core/src/__tests__/public-api-exports.test.ts`.

**Approach:**

- Commands barrel用explicit exports汇总U3+U4 factories、public outputs与kind/input types；禁止wildcard把internal helpers带出。
- 扩展compile-time/runtime negative assertions，覆盖canonical target helpers、merge-key encoder、patch/geometry/layer/pipe/paste projectors、identity allocator、resolvers、issuer与mutable drafts。
- 保持package root/headless transitional contract：legacy U4 mutators与types继续存在，Manager/U3/U4 factories仍不从root导出；测试注释明确由parent U5删除。
- 建立包含rect/circle/image/pipe、bindings、visual rules、sparse z-index与clipboard的shared fixtures和fixed UUID sequence；按domain执行legacy wrapper与Manager Command并比较canonical document。
- 在同一Manager sequence覆盖move、nudge merge、align、layer、pipe create/update/style、paste/delete以及reverse undo/redo，精确断言command type、revision、event count与capabilities。
- 做source boundary audit，确保U4 command production modules不导入legacy state/history、framework、Konva、connector、file或system clipboard APIs，且random只出现在factory-time allocation path。

**Execution note:** 先跑各domain suites再收拢fixture；shared fixture只提供输入与expected trace，不复制production geometry/layer/pipe计算。

**Patterns to follow:** `content-command-parity.test.ts`的fixed-ID legacy/Manager对照、`command-contract.test.ts`的commands barrel/root negative assertions和U2 exact transition assertions。

**Test scenarios:**

1. Commands barrel包含Command Catalog全部factory，runtime keys不包含target helpers、projectors、resolvers、allocator、issuer、history ledger或draft mutation symbol。
2. Type consumer可创建每类spatial Command并传给Manager，按changed/no-op/failed narrow pipe/paste outputs与selection hints；internal helper imports在typecheck失败。
3. Package root/headless继续导出legacy U4 mutators/types/constants且不导出Manager/U4 factories，workspace现有React/Vue callers继续编译。
4. Covers AE9. 相同initial fixture、explicit targets、materials、clipboard/paste count与fixed IDs下，新旧visual/geometry/layer/pipe/paste/delete路径在每step后得到相同canonical document，KTD14 exception单独断言。
5. Mixed Manager sequence中每个changed intent产生一次revision/event；只有same-target nudge合并，其他U4 command types无merge。
6. Reverse undo/redo恢复每个expected document、command type/operation trace与capability transition，pipe/paste IDs不重新生成且selection/clipboard不在snapshot内。
7. Redo available时依次执行每个domain的missing/equal/insufficient/collision no-op，future与event count不变；随后一个changed Command清空future。
8. Factory input isolation fixture修改patches、materials、points、style patch与clipboard source，所有已创建Commands仍产生factory-time确定结果。
9. Static import audit确认U4 command production files不依赖legacy history、`HeadlessState`、selection/materials/clipboard stores、Konva、React、Vue、Pinia、runtime connectors、File/DOM或system clipboard。
10. Declaration build只包含public factories/input/output/kind types，不出现private intent shapes、field operations、executor、ID generation options或mutable `EditorDocument` callback。
11. Full core/workspace gates确认U1-U3 Command catalog、legacy Stage、React/Vue consumers与codec/runtime没有回归。

**Verification:** Parent U4在commands layer内完整可消费、legacy过渡路径有一致性证据、public/internal边界保持到U5，后续Stage/framework单元拥有稳定target、merge、identity、output与hint contract。

---

## Verification Contract

### Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| Final visual | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/visual-commands.test.ts` | Allowed fields、pipe guards、explicit targets、batch history与nudge merge。 |
| Derived geometry | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/geometry-commands.test.ts` | Align/distribute/match-size、cardinality、document order与material isolation。 |
| Layer commands | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/layer-commands.test.ts` | Stable order、full z-index normalization、block/step movement与no-op。 |
| Pipe commands | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/pipe-commands.test.ts` | Factory-time ID/points、bbox、style set/clear、output/hint与navigation。 |
| Clipboard commands | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/clipboard-commands.test.ts` | Frozen clone plan、node/binding/rule IDs、offset/top order、collision atomicity与delete。 |
| Spatial catalog parity | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/spatial-command-parity.test.ts src/commands/__tests__/command-contract.test.ts` | U4 command types、legacy parity、merge trace与public/internal exports。 |
| Legacy spatial baseline | `pnpm --filter @ek-aiot/2d-editor-core test -- src/headless/__tests__/nodes-visual-patch.test.ts src/headless/__tests__/geometry-layer-actions.test.ts src/headless/__tests__/pipe-commit-actions.test.ts src/headless/__tests__/pipe-style-actions.test.ts src/headless/__tests__/clipboard-copy-paste.test.ts src/headless/__tests__/clipboard-delete-selected.test.ts` | Wrappers在parent U5前保持signature、checkpoint、return与document semantics，并刻画visual-rule ID例外。 |
| Core full | `pnpm --filter @ek-aiot/2d-editor-core test` | U1-U3、Stage、codec、runtime、hotkeys与全部legacy behavior无回归。 |
| Core type safety | `pnpm --filter @ek-aiot/2d-editor-core typecheck` | Strict ESM、factory output narrowing与negative internal API assertions。 |
| Core declaration/build | `pnpm --filter @ek-aiot/2d-editor-core build` | ESM/d.ts生成且private primitives/issuer未泄漏。 |
| Workspace type safety | `pnpm typecheck` | React、Vue与playgrounds的legacy callers在U5-U8前继续编译。 |
| Lint | `pnpm lint` | 无explicit `any`、unused exports或跨层import。 |
| Formatting | `pnpm format:check` | 仓库格式约定。 |

### Command Matrix Gate

- Command Catalog每个type至少有changed、domain no-op、execute -> undo -> redo与factory input isolation场景。
- Explicit-target families额外断言reordered/duplicate/missing targets、minimum cardinality与post-factory selection change；nudge额外覆盖merge window与collision-safe target key。
- Pipe/paste create families额外断言factory后random call count为0、changed output/hint准确、identity collision整组no-op且redo IDs不变。
- Batch families额外断言任一changed意图只增加一个revision/event/history transition，不允许逐node中间commit。
- 每个no-op精确断言Manager snapshot reference、canRedo、documentRevision与event count不变；不使用`atLeast`计数。

### Static Boundary Gate

- U4 command production modules不得导入`HeadlessState`、`headless/history.ts`、selection/materials/clipboard store、Konva、React、Vue、Pinia、runtime connector或file/DOM/system clipboard APIs。
- `crypto.randomUUID()`不得出现在executor/resolver、undo或redo路径；pipe/paste ID必须在factory-time support完成。
- `packages/editor-core/src/commands/index.ts`不得导出canonical target helpers、merge-key encoder、patch/geometry/layer/pipe/paste projectors、identity allocator、resolver、issuer或mutable draft callback。
- `packages/editor-core/src/index.ts`与`headless/index.ts`在本文中不切换到Manager/U4 factories；legacy symbol删除仍属于parent U5。
- Selection、materials与clipboard/paste count只能作为factory输入被投影，不得出现在issued intent的外部引用或executor imports；copy不得出现Command factory。
- Stage pointer/transform/pipe preview lifecycle、framework notification与hotkey dispatch不得进入U4 modules。

### Behavioral Gate

本文没有UI或浏览器交互变化，不要求启动Vue/React playground。
行为验证由Node/jsdom下的Manager command suites、legacy characterization、canonical parity、type/export与full core tests完成；parent U6-U9负责gesture cancel、shell selection/clipboard协调与browser parity。

---

## Definition of Done

### Global Completion

- U1-U6全部完成，且没有把parent U5-U9的public cutover、Stage lifecycle或framework migration提前混入。
- Command Catalog每个spatial/structural intent都有opaque factory和一份history-free resolver；Manager是新路径唯一history、merge、revision与event authority。
- 所有target sets、material decisions、pipe geometry、paste offset与new IDs在factory创建阶段固定；execute/undo/redo不读取session、生成random或触发外部副作用。
- Final visual、derived geometry、layer、pipe、paste与delete满足本文Acceptance Examples；changed、no-op、merge、collision与undo/redo均有exact transition覆盖。
- Copy、selection、materials、clipboard counters与gesture preview保持transient；只有pipe create/paste在changed result提供selection hint。
- Legacy wrappers仍供当前workspace callers使用，但只保留adapter/checkpoint/session责任；新旧canonical parity覆盖全部U4 domains并明确visual-rule ID例外。
- Commands barrel公开完整U3+U4 factory surface且继续隐藏内部写能力；package root保持到parent U5再一次性切换。
- 所有Automated Gates、Command Matrix Gate与Static Boundary Gate通过；没有遗留generic patch escape hatch、test-only production hook、duplicate domain algorithm、temporary adapter或废弃实验代码。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | Final move/transform/appearance、visibility与nudge使用canonical targets，只有nudge合并且legacy visual rules只有一份实现。 |
| U2 | Align/distribute/match-size覆盖全部kind、minimum targets、document order与factory-time material decisions。 |
| U3 | Layer patch/front/back/forward/backward保持stable full-order normalization并各形成单条history。 |
| U4 | Pipe add/geometry/style覆盖preallocated ID、canonical points/bbox、JSON-safe set/clear、output/hint与navigation。 |
| U5 | Paste/delete覆盖clone identities、offset/top order、group collision atomicity和selection/clipboard边界，copy仍不进入Command。 |
| U6 | U4 catalog、negative exports、cross-domain parity、full core/workspace gates全部成立。 |

### Parent Plan Handoff

Parent U5开始前应能从commands barrel枚举并消费全部U3+U4 factories，同时由negative assertions证明root尚未提前切换、internal primitives仍不可获得。
Parent U6应把Stage completed callbacks映射为本文的move/transform/pipe Commands并保证preview/cancel不创建Command；Parent U7/U8随后只负责factory输入解析、Manager execute result、selection hint、clipboard paste count与failed-command resync。
