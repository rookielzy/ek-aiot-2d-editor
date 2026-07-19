---
title: Headless Facade and Hotkey Write Path Cutover - Plan
type: refactor
date: 2026-07-19
topic: editor-core-headless-facade-hotkeys
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u5
execution: code
deepened: 2026-07-19
---

# Headless Facade and Hotkey Write Path Cutover - Plan

## Goal Capsule

- **Objective:** 细化并完成父计划 U5，用私有持有 `CommandManager` 与 transient session 的只读 `HeadlessEditor` facade 替换公开可写 `HeadlessState`，将热键执行改为 capability getter 与 dispatch port，并从 editor-core root/headless surface 删除所有 legacy document mutator、history 与 apply bypass。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract、KTD1、KTD5-KTD13、KTD15 与 U5 是行为权威；本文只细化 U5，不改变父计划范围。
- **Execution profile:** Deep；这是 editor-core 的一次破坏性 public API cutover，涉及组合快照、session 协调、热键路由、旧模块删除和声明面审计，但不迁移 Stage gesture lifecycle、React controller 或 Vue store。
- **Stop conditions:** 如果实现必须改变 U1 opaque Command/value contract、U2 Manager transition/event contract、U3/U4 command factory 语义，或必须提前实施父 U6-U9 才能让 editor-core 自身通过，停止并回到父计划确认。
- **Tail ownership:** 实施者负责本文全部 U-ID、Verification Contract 与 Definition of Done；父计划 U6-U9 继续负责 Stage、React、Vue、跨框架验证与文档收尾。
- **Open blockers:** 无。

---

## Product Contract

### Summary

本计划把 editor-core 的公开 headless 模型从“调用方持有并直接修改 document/history/session 混合对象”切换为“facade 私有持有 Manager 与 session，调用方只读 snapshot 并提交 Command 或受控 session action”。
Root 与 headless barrel 将一次性公开 U1-U4 的 Manager、Command contracts 和完整领域 factory catalog，同时删除旧 document mutator、checkpoint、legacy undo/redo、apply/export state adapter 与可写 state types。
热键解析规则保持纯函数，浏览器监听器只通过实时 capability getter 解析动作，并通过 dispatch port 执行；默认 facade dispatcher 保证 copy 只改 session，而 paste、delete、nudge、visibility、undo 与 redo 全部穿过 Manager 权威边界。

### Problem Frame

U1-U4 已交付 deterministic document values、opaque Command、`CommandManager`、snapshot history 和全部 content/spatial command families，但这些能力仍只从 `packages/editor-core/src/commands/index.ts` 可见。
包 root 继续公开 `HeadlessState`、`createHeadlessState`、`applyHeadlessDocument`、raw mutators、manual checkpoint 与 legacy history；任何消费者仍可绕过 Manager 修改 `canvas`、`nodes`、`runtimeDatasets` 或 history stacks。

当前 `HeadlessState` 把持久化 document、选择、工具、吸附、materials、clipboard 和 history 放在同一个可写 plain object 中。
`executeHeadlessHotkeyAction`、`dispatchHeadlessHotkey` 与 `createWindowHotkeysController` 直接接收该对象，热键执行因而继续调用 legacy mutator，而不是 Command factories 与 Manager。

U5 必须关闭 core 层的全部旁路，并给 direct-core、React 与 Vue 留下一份可复用的只读 facade/session/hotkey contract。
由于父计划选择一次性破坏性迁移，U5 完成后 editor-core 必须独立全绿，但仍使用旧 root API 的 React/Vue 调用点会保持为父 U7/U8 的显式迁移队列；本计划不以兼容别名、internal legacy subpath 或临时 adapter 掩盖该边界。

### Requirements

以下 ID 是本文局部需求；括号中的父计划 ID 保留原始追踪关系。

**Facade authority and initialization**

- R1. 新 `HeadlessEditor` facade 必须私有持有一个 `CommandManager` 与一份 transient session state，且不得公开 Manager instance、可写 document、history stack、mutable draft 或 session backing object。（parent R1, R3; KTD1, KTD12-KTD13）
- R2. Facade 初始化必须只接受完整 `initialDocument` 与独立的 session 初值；旧 `initialState.canvas/nodes/runtimeDatasets` partial-document 入口必须删除，缺省初始化通过一个 canonical empty document 完成。（parent R1, R3）
- R3. `HeadlessEditorSnapshot` 必须包含 readonly document、`documentRevision`、独立 view revision、readonly session projection 与 derived capabilities；同一 view revision 返回稳定引用，所有可达对象与数组均 deep-frozen 且不能反向修改内部状态。（parent R1, R5, R21; KTD6-KTD7）
- R4. Facade 必须公开受控的 execute、undo、redo、host reset、break-merge、document export、combined-snapshot subscribe 与 document-change subscribe 能力；document export 返回 detached mutable clone，其他读取面保持 runtime readonly。（parent R1, R16, R19, R21）
- R5. Facade 的 changed execute、changed undo/redo 与 changed/equal reset 必须在 Manager transition 完成后协调 session、重建 combined snapshot，再原样转发 Manager 产生的 document event 并对 combined snapshot 最多发布一次；document listener 在回调中读取 facade snapshot 必须看到最终 document/selection/capabilities。Manager 仍是 document event 的唯一创建者和 document revision authority，facade 只延迟转发；整个 facade transition 与两类通知期间的嵌套 document/session 写入都必须被拒绝。（parent R20-R21; KTD7-KTD10）
- R6. Failed/no-op execute 与 failed/no-op undo/redo 不得应用 selection hint、过滤 selection、递增 view/document revision或发布 combined/document event；equal host reset 只有在 history capability 或 session reconciliation 可观察变化时才发布一次 combined snapshot。（parent R10-R11, R17, R21）

**Transient session behavior**

- R7. Session 只包含 selection、active tool、snapping、materials 与 in-memory clipboard nodes/paste count；canvas、nodes、runtime datasets、history、document revision 与 runtime binding values 不得进入 session。（parent R3, R5, R18）
- R8. Session action 必须 clone/normalize 输入并只在可观察值变化时递增 view revision；任何 session action都不得改变 Manager document/history/document revision或发送 document-change event。（parent R5, R21）
- R9. Selection、active tool、snapping、materials 或 clipboard 上下文发生实际变化时必须调用 Manager `breakMerge()`；session no-op 不得发布 snapshot，successful copy 即使内容等值也视为一次用户上下文边界并中断 merge。（parent R14-R15; KTD5）
- R10. Selection set 必须按输入顺序去重并依据最新 Manager document 过滤 missing IDs；切换到 draw-pipe tool 原子清空 selection；execute changed 的 `selectionHint` 只在 commit 后应用，其他 changed execute、undo、redo 与 reset 只过滤失效 ID。（parent R9, R20; KTD8）
- R11. Copy 必须按 z-index 加 document order 从当前 readonly document 克隆已选 nodes、写入 session clipboard 并把 paste count 归零；copy 不创建 Command、history、document revision 或 document event。（parent R5, R8）
- R12. Paste 只有在 `createPasteNodesCommand` 返回 changed 后才递增 paste count并应用其 selection hint；no-op/failed paste 保持 clipboard、selection 与 session revision 不变。（parent R7, R9-R11, R20; parent AE5）

**Hotkey resolution and dispatch**

- R13. `resolveHeadlessHotkey` 必须保持现有 copy/paste/delete/undo/redo、H/Shift+H、arrow nudge、Ctrl/Meta 差异、Alt fine step、Shift acceleration、editable target、native text selection 与 no-selection arrow guard 语义。（parent R4-R5; KTD11）
- R14. `dispatchHeadlessHotkey` 与 window controller 必须改为读取实时 capability getter 并调用 dispatch port，不得接收 `HeadlessState`、Manager、session backing object 或 document mutator。（parent R1, R3-R4; KTD11-KTD12）
- R15. Facade hotkey dispatcher 必须把 copy 映射到 session copy，把 paste/delete/nudge/visibility 映射到显式 target 的 U4 Commands，把 undo/redo 映射到 Manager navigation；action 创建后不得重新读取另一组 target或 clipboard payload。（parent R4-R9; KTD2, KTD11）
- R16. Window controller 必须保持 start/stop 幂等、动态 enabled、无 window 安全退化、单 controller 单 listener 与多 controller 各自响应的现有生命周期语义。（parent R4）

**Public cutover and removal**

- R17. `packages/editor-core/src/index.ts` 与 `headless/index.ts` 必须公开 `CommandManager`、public-safe Manager/Command types、U3/U4 factories、readonly facade/session snapshots、pure selectors 与 port-based hotkeys。（parent R1-R4; parent AE7）
- R18. Root/headless runtime 与 declaration surface 必须删除 `HeadlessState`、`createHeadlessState`、writable document interfaces、raw document mutators、manual checkpoint/history functions、legacy history constants/stacks、state-based hotkey executor 和 apply/export state adapters，且不得提供 deprecated alias。（parent R3; KTD12）
- R19. Root/headless surface 必须继续隐藏 issuer registry、executor、mutable draft、history ledger/entry、intent/projector/resolver、identity allocator 与 generic document patch；结构伪造 Command 仍由 Manager 拒绝。（parent R1, R6, R10; KTD13）
- R20. Legacy headless production modules和只证明旧 mutator/history 的 tests 必须在对应 U1-U4 Manager/Command 场景核对后删除；仍有独立价值的 session、hotkey、mixed command sequence 与 Stage bridge assertions 必须迁入新 contract，而不是随文件一起丢失。（parent R2-R4, R23）
- R21. U5 完成时 editor-core focused/full tests、typecheck、build、lint 与 format 必须通过；workspace typecheck 的剩余错误只能来自父 U7/U8 已列出的旧 core imports，不得来自 core、Stage、runtime、codec 或新增 facade contract。（parent R4, R23）

### Key Flows

- F1. **Command execute:** 调用方从 readonly snapshot/session inputs 创建 Command并交给 facade；facade委托 Manager commit，changed 后应用 selection hint 或过滤 selection，再发布一个 combined snapshot。
- F2. **Navigation and reset:** Facade 调用 Manager undo/redo/reset；changed document 恢复后仅过滤当前 selection，equal reset 同样清 history capability；combined view 只在最终协调状态下发布。
- F3. **Session edit:** Selection/tool/snapping/materials/copy action只更新私有 session，必要时中断 Manager merge chain并发布一个 view revision，不发送 document event。
- F4. **Hotkey:** Resolver根据事件与实时 capabilities返回 action；dispatch port交给 facade执行，copy留在session，其他持久化动作创建 Command或调用 Manager navigation。
- F5. **Breaking export cutover:** Root/headless barrel从 legacy state/mutators切到 commands/facade/readonly/session/hotkey surface，同一原子变更删除 legacy modules并把正负 API assertions反转到新契约。

### Acceptance Examples

- AE1. **Covers R1-R4.** Given facade 已初始化，when 调用方尝试修改 snapshot document、session materials、clipboard node或selected IDs，then 运行时写入失败或不生效，后续 snapshot/export/undo 结果保持不变。
- AE2. **Covers R5-R6, R10.** Given selection 包含将被删除的 node，when delete Command changed，then Manager 先提交 document，facade 再过滤 selection并只发布一个 combined snapshot；when Command no-op/failed，then snapshot reference、revisions、selection、redo 与事件计数均不变。
- AE3. **Covers R6, R10.** Given history 可 undo 且当前 selection 在恢复后的 document 仍有效，when undo/redo，then selection 保留；when target 不再存在，then 只移除失效 ID；host reset 不恢复任何历史 selection。
- AE4. **Covers R8-R11.** Given 连续 nudge 已建立 merge anchor，when selection/tool/snapping/materials或clipboard context实际变化，then后续同 target nudge形成新 history entry；when session setter为no-op，then view revision和merge anchor均不变。
- AE5. **Covers R11-R12, R15.** Given clipboard 含多个 nodes，when paste hotkey changed，then一条 paste Command插入完整组、paste count增加一次且selection由hint替换；when collision导致no-op，thenclipboard、paste count、selection、redo、revisions与events保持。
- AE6. **Covers R13-R16.** Given editable input、native text selection、disabled listener、missing capability或无window环境，when触发对应按键，then resolver/window guard保持现有匹配与preventDefault语义，dispatch port只在存在action时被调用一次。
- AE7. **Covers R17-R19.** Given package root/headless runtime keys和生成的declaration，when审计public surface，then Manager、Command factories、facade与port hotkeys存在，所有legacy mutator/history/state symbols和internal executors/resolvers均不存在。
- AE8. **Covers R20-R21.** Given legacy tests与modules删除，when运行editor-core gates并检查下游迁移清单，then所有保留行为由Manager/Command/session/hotkey tests证明，剩余旧API consumer只位于父U7/U8明确负责的React/Vue文件。

### Success Criteria

- Direct-core consumer 可以只通过 `HeadlessEditor` readonly snapshot、session actions、Command factories 与 lifecycle/navigation methods完成无框架编辑闭环。
- editor-core 公开面没有任何可写 document/history 引用、raw mutator、checkpoint、legacy apply 或 state-based hotkey executor。
- Facade 对每个 changed Manager transition 只发布一个协调后的 view snapshot；document event只由Manager创建、document revision只由Manager维护，facade仅在协调完成后原样转发event。
- Selection、tool、snapping、materials 与 clipboard保持session-only；copy不进history，paste的session后处理只发生在changed结果之后。
- 热键resolver规则保持，window binding不再知道state shape，所有持久化热键都可追溯到Command或Manager navigation。
- Legacy headless实现与characterization被移除而不丢失独立行为证据；root declaration只包含public-safe contracts。
- editor-core全部门禁通过，下游breaking errors被精确限定到父U7/U8迁移范围，且没有兼容旁路。

### Scope Boundaries

本文包含 editor-core facade/session contract、session coordination、hotkey dispatch port、root/headless public cutover、legacy module/test cleanup和core-only integration evidence。

#### Deferred to Follow-Up Work

- Parent U6：Stage drag/transform/pipe/text preview baseline、terminal intent、cancel/revert和duplicate-terminal latch。
- Parent U7：React controller私有facade/Manager接线、`runWriteIntent`删除、control drafts、React hotkeys和document event projection。
- Parent U8：Vue Pinia setup-store/closure接线、独立history/direct writes删除、Vue hotkeys和control drafts。
- Parent U9：cross-framework shared trace、architecture/integration文档、workspace全绿、browser smoke与发布收尾。

本文不改变 `EditorDocument` schema、Manager history limit/merge window、Command type/factory payload、Stage callback shape、React/Vue public action shape、runtime connector protocol或UI control commit timing。
本文不增加兼容层、legacy subpath、generic patch command、async Command、system clipboard、多实例hotkey仲裁或Manager序列化。

### Dependencies and Assumptions

- Parent U1由 `docs/plans/2026-07-17-001-refactor-document-command-contracts-plan.md` 完成；U5复用readonly document/value isolation和opaque issuer guard，不修改其契约。
- Parent U2由 `docs/plans/2026-07-17-002-refactor-command-manager-history-lifecycle-plan.md` 完成；U5把Manager作为唯一document/history/event authority，不复制transition logic。
- Parent U3由 `docs/plans/2026-07-18-001-refactor-content-document-commands-plan.md` 完成；全部content/import intent已有public-safe factories与Manager coverage。
- Parent U4由 `docs/plans/2026-07-19-001-refactor-spatial-structural-commands-plan.md` 完成；全部spatial/structural intent、paste/delete与selection hint已有stable factory contract。
- `commands/index.ts` 当前已是完整public-safe commands barrel；U5只把该surface提升到root/headless，不把production module中的所有`export`自动视为public。
- Root package只有 `.` export，因此删除root symbol会立即破坏React/Vue旧import；这是父计划选择的一轮cutover，不通过增加temporary package subpath规避。

### Sources

| Source | Relevance |
| --- | --- |
| `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` | Product Contract、parent KTD与U5原始范围。 |
| `docs/plans/2026-07-17-002-refactor-command-manager-history-lifecycle-plan.md` | Manager snapshot、navigation、reset、event、merge与non-reentry契约。 |
| `docs/plans/2026-07-18-001-refactor-content-document-commands-plan.md` | Content command catalog、legacy wrapper handoff与root cutover前置条件。 |
| `docs/plans/2026-07-19-001-refactor-spatial-structural-commands-plan.md` | Spatial command catalog、copy/paste/delete session边界与U5 handoff。 |
| `packages/editor-core/src/headless/state.ts` | 当前document/history/session混合的公开可写状态与partial-document initialization。 |
| `packages/editor-core/src/headless/hotkeys.ts` | 当前纯resolver、state-based executor、window lifecycle与guard规则。 |
| `packages/editor-core/src/headless/index.ts` | 当前全部raw mutator/history/type headless exports。 |
| `packages/editor-core/src/index.ts` | 唯一package export entry和breaking cutover目标。 |
| `packages/editor-core/src/commands/commandManager.ts` | Facade必须组合而不能复制的document authority与event lifecycle。 |
| `packages/editor-core/src/commands/index.ts` | 已验证public-safe、待提升到root/headless的Manager/Command catalog。 |
| `packages/editor-react/src/controller/editorController.ts` | U7负责的最大legacy root consumer与U5 downstream break inventory。 |
| `packages/editor/src/app/composables/useGlobalHotkeys.ts` | U8负责的Vue resolver/action mapping consumer。 |

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged.
本文把父计划 U5 拆成五个依赖有序的实现单元，并细化facade ownership、combined notification sequencing、session merge barriers、clipboard terminal rules、hotkey ports、legacy evidence迁移和breaking export gate。

### Key Technical Decisions

- KTD1. **使用私有 `HeadlessEditor` facade，不公开可写 session container。** Facade在closure或class private fields中组合一个Manager与session backing state，对外只给snapshot和受控methods；这比公开`HeadlessSessionState`再要求调用方正确协调merge/selection/notifications更能强制父KTD1与KTD8。
- KTD2. **Document和session初始化从类型层分开。** 新options只接受完整`initialDocument`及`initialSession`中的materials、selected IDs、active tool、snapping；clipboard总是empty start，旧partial canvas/nodes/runtimeDatasets入口删除。Default path先构造canonical empty document再创建Manager，避免第二套document normalization入口。
- KTD3. **Facade snapshot采用document/session双版本。** `documentRevision`直接投影Manager；`revision`表示combined view。Manager snapshot reference或session observable value变化才增加view revision，`getSnapshot()`在其间返回同一deep-frozen object；capabilities从同一document/session快照派生，避免tearing。
- KTD4. **Facade自己拥有Manager mutation sequencing，并延迟转发Manager document event。** Facade只在Manager上注册一个内部document listener来捕获原始event，不公开Manager snapshot subscription或同步直通listener。Execute/navigation/reset先让Manager同步完成，再应用selection hint或reconcile session、重建combined snapshot，随后按“原始document event、一次combined invalidation”的顺序通知外部subscriber；因此document listener在回调中读取facade snapshot时也不会看到“新document+旧selection”。Facade不得创建、改写或重新编号event。
- KTD5. **Facade generic execute只对changed结果做session协调。** Changed result先应用`selectionHint`，没有hint时过滤invalid selection；failed/no-op完全保持session。Undo/redo/reset不接受hint，只按最终document过滤；equal reset如果清除了history capability，也作为一个Manager snapshot change参与单次view notification。
- KTD6. **所有session写入都有actual-change与merge-barrier两道裁决。** Selection/tool/snapping/materials只在normalized值变化时更新并`breakMerge()`；successful copy始终是用户context barrier，但只有clipboard projection变化才发布view snapshot。Tool切换到draw-pipe时的tool与selection变化合并为一次session transition。
- KTD7. **Clipboard只在facade内部保存detached canonical nodes。** Copy按z-index/document order clone当前selection并重置paste count；paste factory从当次clipboard snapshot和count构造Command。只有changed paste更新count，selection交给Command hint；failure/no-op不产生session side effect。
- KTD8. **Hotkey基础设施只认识port。** `resolveHeadlessHotkey`保持纯函数；dispatch helper和window controller接收`getCapabilities`与`dispatch(action)`，每次keydown实时读取。`HeadlessEditor`提供default dispatcher把action映射为session action、Command或Manager navigation，React/Vue仍可用同一port接入自己的lifecycle。
- KTD9. **Root/headless以commands barrel为allowlist来源。** U5提升`commands/index.ts`已经验证的exports，并显式叠加facade/session/hotkey APIs；不使用对production command modules的wildcard export，防止projector/resolver/issuer/history helper泄漏。
- KTD10. **Legacy implementation与tests按证据迁移后删除。** U3/U4 domain tests成为persistent behavior authority；legacy parity tests保留其mixed Manager sequence部分并删除legacy branch，session/copy/snapping/hotkey/Stage bridge场景改写到新facade。只保护旧checkpoint/mutator的files整文件删除。
- KTD11. **U5允许封闭的downstream red，不允许compatibility green。** Core package必须test/typecheck/build全绿；workspace typecheck在U7/U8前不是U5 pass gate。剩余错误必须形成精确清单且只指向父计划已分配的React/Vue legacy imports，不能新增deprecated alias或internal subpath使其暂时通过。
- KTD12. **Facade事务边界覆盖commit、session协调和全部外部通知。** Facade维护自己的idle/mutating/notifying phase；在document或combined listener内再次调用execute/navigation/reset/session action时，document方法返回与Manager既有contract一致的reentrant failure，session方法返回no change，且不得修改merge anchor、revision、snapshot或事件计数。只读getters和unsubscribe仍可在通知期间调用。

### Public Surface Matrix

| Surface | U5 public outcome | Explicitly excluded |
| --- | --- | --- |
| Manager | `CommandManager`、snapshot/navigation/lifecycle/listener public types | ledger、entries、stack mutation、listener dispatch internals |
| Commands | `DocumentCommand`、results/events、全部U3/U4 factories及public input/output/kind types | issuer、executor、intent、projector、resolver、identity allocator、generic patch |
| Facade | `HeadlessEditor` construction、readonly combined snapshot、execute/navigation/reset/export/subscribe与session methods | backing Manager、mutable document、mutable session、history state |
| Session | readonly selection/tool/snapping/materials/clipboard projection与derived capabilities | canvas、nodes、runtime datasets、history、binding values、Konva/DOM |
| Hotkeys | pure resolver、capability/dispatch port、window lifecycle、text-selection helper | state-based executor、raw mutator dispatch、framework store reference |
| Document values | readonly types和detached clone/validated normalize能力已由commands barrel允许的部分 | `applyHeadlessDocument`、writable state adapter、generic assignment target |

### High-Level Technical Design

Facade把document authority与transient session组合为一个只读view，但两类状态仍保持不同owner与revision。

```mermaid
flowchart TB
  Consumer[Direct core React or Vue shell] --> Facade[HeadlessEditor facade]
  Facade --> Manager[Private CommandManager]
  Facade --> Session[Private transient session]
  Factory[Public domain factories] --> Command[Opaque Command]
  Command --> Facade
  Manager --> Document[Readonly document snapshot]
  Session --> SessionView[Readonly session snapshot]
  Document --> Combined[Cached combined snapshot]
  SessionView --> Combined
  Combined --> Consumer
  Manager --> DocEvent[Original document change event]
  DocEvent --> Facade
```

Facade必须把Manager commit与session后处理收敛成一个combined notification。

```mermaid
sequenceDiagram
  participant Shell
  participant Facade as HeadlessEditor
  participant Manager as CommandManager
  participant Session
  participant View as Combined subscriber

  Shell->>Facade: execute opaque Command
  Facade->>Manager: execute
  alt changed
    Manager-->>Facade: capture original document event
    Manager-->>Facade: changed plus optional selection hint
    Facade->>Session: apply hint or filter invalid IDs
    Facade->>Facade: cache coherent combined snapshot
    Facade-->>Shell: relay original document event
    Facade->>View: invalidate once with coherent snapshot
    Facade-->>Shell: changed result
  else no-op or failed
    Manager-->>Facade: unchanged result
    Facade-->>Shell: same result, no session/view change
  end
```

Hotkey resolver与executor通过port隔离，只有facade default dispatcher知道session/Command映射。

```mermaid
flowchart TB
  Keydown[Window keydown] --> Guards[Editable text enabled guards]
  Guards --> Capabilities[Capability getter]
  Capabilities --> Resolver[Pure hotkey resolver]
  Resolver --> Match{Action exists}
  Match -->|no| Stop[No dispatch]
  Match -->|yes| Port[Dispatch port]
  Port --> Kind{Action kind}
  Kind -->|copy| Copy[Session copy]
  Kind -->|paste delete nudge visibility| Factory[Create domain Command]
  Kind -->|undo redo| Navigation[Manager navigation]
  Factory --> Execute[Facade execute]
```

### Expected Core Layout

```text
packages/editor-core/src/headless/
├── editor.ts
├── state.ts
├── selection.ts
├── snapping.ts
├── materials.ts
├── clipboard.ts
├── selectors.ts
├── hotkeys.ts
└── index.ts
```

`headless/`在U5后只承载facade、transient session和hotkey composition。
Persistent document algorithms继续位于`commands/`，原`headless/{history,document,canvas,node,dataBinding,runtimeStyle,runtimeDatasets,nodesVisual,geometry,layer,pipes,pipeStyle,equality}.ts`不保留兼容wrapper。

### Sequencing

```mermaid
flowchart LR
  Parent[Completed parent U1-U4] --> U1[U1 session values]
  U1 --> U2[U2 manager-backed facade]
  U2 --> U3[U3 port-based hotkeys]
  U2 --> U4[U4 evidence migration]
  U3 --> U4
  U4 --> U5[U5 atomic public cutover]
  U5 --> ParentU6[Parent U6 Stage lifecycle]
  U5 --> ParentU7[Parent U7 React migration]
  U5 --> ParentU8[Parent U8 Vue migration]
```

U1-U4在legacy root仍存在时建立新contract与证据；U5才在一个原子变更中删除production wrappers、切换barrels并反转public API assertions。
任何可发布或合并到稳定分支的状态仍需继续完成父U6-U9；U5不是独立发布点。

### System-Wide Impact

- **Direct core consumers:** 必须从可写`HeadlessState`和raw mutators迁到facade snapshot、Command factories与受控session methods；旧import在类型与运行时同时消失。
- **React maintainers:** `editorController.ts`、`stageSync.ts`与hotkey hook会在U5后暴露breaking compile queue，父U7将其改为facade/Manager projection并删除`runWriteIntent`。
- **Vue maintainers:** 当前store仍有独立document/history，只有少数actions导入core mutator；父U8负责完整迁移，不能在U5中用legacy root回补。
- **Stage/runtime/codec:** Public stage、runtime connector、schema和codec surface不变；U5只改Stage bridge characterization，不改变真实callback protocol。
- **Release management:** U5只能作为父重构链的一部分落地；package root已发生breaking change但workspace尚未达到发布门槛。

### Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Manager同步notification使外部listener读到未协调的selection/capabilities | Facade只用内部listener捕获Manager event；Manager method return后完成hint/reconcile与snapshot cache，再原样转发event并只发布一次view invalidation。 |
| Facade snapshot嵌套值仍泄漏可写引用 | 对session每个输入clone，对combined snapshot deep-freeze并测试document、materials、clipboard和selected IDs；export只返回detached clone。 |
| Equal reset清history但facade误判为no change | 以Manager snapshot reference/capability变化而非`documentChanged`单独判断view invalidation。 |
| Session no-op错误中断merge或增加view revision | 每个setter先normalize/compare；只有actual change调用breakMerge，successful copy作为单独明确的context barrier。 |
| Paste failure仍递增count或改变selection | Paste session后处理只挂在changed result；no-op/failed exact snapshot preservation测试覆盖collision与empty clipboard。 |
| Root提升commands时泄漏internal production exports | 只re-export现有`commands/index.ts` allowlist，并用runtime keys、type-negative imports和build declaration三层审计。 |
| 删除legacy tests造成domain回归盲区 | 建立逐文件evidence map；只删已被U1-U4 scenarios覆盖的断言，mixed sequence/session/hotkey/Stage bridge先迁移再删源文件。 |
| U5后workspace全局类型检查失败范围扩散 | 保存React/Vue旧symbol consumer清单；core gates必须全绿，新增错误超出父U7/U8 files即视为U5阻塞。 |

### Alternatives Considered

- **只公开 `CommandManager`，让每个shell自行组合session：** 拒绝，因为selection hint、invalid-ID reconciliation、merge barrier和combined notification会在direct core、React与Vue重复实现并重新产生语义漂移。
- **公开mutable `HeadlessSessionState`但删除document fields：** 拒绝，因为调用方可绕过facade更新selection/context而不break merge或通知view，仍无法强制KTD5/KTD8。
- **保留legacy exports并标记deprecated直到U7/U8：** 拒绝，因为任何raw mutator都继续构成Manager旁路，违背父计划的直接破坏性迁移决定。
- **让window hotkey controller直接持有facade：** 拒绝，因为React/Vue需要自己的listener生命周期和mode guard；capability/dispatch port既保留复用，也不耦合具体owner。
- **在U5同时迁移React与Vue：** 拒绝，因为会混合core contract cutover、Stage cancel protocol和两套framework UI draft，失去父U6-U8的可审查边界。

### Sources and Research

- 本仓库已有四份连续U1-U4细化计划与对应实现，直接提供value/Manager/factory/legacy-transition模式；相关层具有充足本地先例，不需要外部研究。
- 当前`commands/index.ts`已通过negative export tests证明public-safe，但多个command tests明确断言root仍不可见；U5必须系统反转这些transitional expectations，而不是只修改两个barrel。
- Legacy headless production modules已全部退化为U3/U4 primitives外层的checkpoint/session adapters，commands production code不依赖`headless/`；因此删除旁路不会破坏Manager内部依赖图。
- 当前React controller仍集中导入绝大多数legacy root symbols，Vue仍维护独立history/direct writes；这验证了U5后的downstream red是已知父U7/U8工作，而不是通过兼容层可安全消除的偶发错误。

---

## Implementation Units

### U1. Define Private Session Values and Readonly Projections

**Goal:** 把selection、tool、snapping、materials与clipboard从legacy mixed state提取为可规范化、可比较、可冻结的private session contract。

**Requirements:** R2-R3, R7-R11; F3; AE1, AE4.

**Dependencies:** Parent U1-U4.

**Files:**

- Modify `packages/editor-core/src/headless/state.ts`.
- Modify `packages/editor-core/src/headless/selection.ts`.
- Create `packages/editor-core/src/headless/snapping.ts`.
- Modify `packages/editor-core/src/headless/materials.ts`.
- Modify `packages/editor-core/src/headless/clipboard.ts`.
- Modify `packages/editor-core/src/headless/selectors.ts`.
- Replace `packages/editor-core/src/headless/__tests__/state-init.test.ts` with `packages/editor-core/src/headless/__tests__/session-state.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/selection-actions.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-capability-selectors.test.ts`.

**Approach:**

- 将`HeadlessState`替换为package-private mutable backing shape和public readonly `HeadlessSessionSnapshot`；backing shape不从barrel导出。
- Session initializer只接收materials、selected IDs、active tool与snapping；clipboard固定从empty开始，document初值由U2 facade单独处理。
- Selection helper接收最新readonly document和candidate IDs，保持输入顺序、去重并过滤missing；tool change与draw-pipe clear作为一个projected next session计算。
- Snapping helper保留enabled与threshold `1..32` integer clamp；materials与clipboard使用commands document-value clone能力或等价唯一clone路径，不保留外部nested引用。
- Copy helper只接收readonly document、selected IDs与current clipboard，按legacy z-index/document-order生成detached clipboard projection；不调用Manager或Command。
- Selectors改为对readonly combined/session+Manager projection做强类型推导，不再从`unknown.history.past/future`猜测legacy state shape。

**Execution note:** 先写session snapshot mutation-isolation与selector contract，再移除`HeadlessState`继承关系；这能在document facade尚未完成时固定transient boundary。

**Patterns to follow:** `commands/documentValue.ts`的clone/freeze value boundary、`commands/documentOperations.ts`的node/material JSON cloning、现有selection dedupe与copy z-index/document-order规则。

**Test scenarios:**

1. Default session包含empty selection/materials/clipboard、select tool与default snapping，且不包含canvas、nodes、runtimeDatasets、history或document revision。
2. Initial selected IDs按输入顺序去重并依据readonly document过滤missing；非法tool与non-finite snapping threshold回落default。
3. Materials、snapping、selected IDs和clipboard nested nodes在snapshot中deep-frozen；修改initializer source或returned snapshot不影响后续session projection。
4. 相同normalized selection/tool/snapping/materials输入返回no change；实际变化返回single next projection，draw-pipe同时清selection。
5. Copy从混合z-index与document order的selection生成稳定detached nodes并把paste count归零；empty/fully missing selection不改clipboard。
6. Capability selectors组合Manager canUndo/canRedo与session clipboard/selection，准确返回canPaste、hasSelection、hasMultiSelection和selectedCount。
7. Malformed structural legacy objects不再是selector public contract；TypeScript consumer只能传入readonly facade/session snapshot。

**Verification:** Session helpers不导入legacy history、document writable state、Command executor、DOM或framework；所有snapshot values均可JSON序列化且runtime readonly。

### U2. Implement the Manager-Backed HeadlessEditor Facade

**Goal:** 提供唯一组合Manager与session的core facade，并保证每个document/session transition只发布一个coherent view snapshot。

**Requirements:** R1-R6, R8-R12; F1-F3; AE1-AE5.

**Dependencies:** U1.

**Files:**

- Create `packages/editor-core/src/headless/editor.ts`.
- Modify `packages/editor-core/src/headless/state.ts`.
- Modify `packages/editor-core/src/headless/selection.ts`.
- Modify `packages/editor-core/src/headless/materials.ts`.
- Modify `packages/editor-core/src/headless/clipboard.ts`.
- Modify `packages/editor-core/src/headless/selectors.ts`.
- Create `packages/editor-core/src/headless/__tests__/headless-editor.test.ts`.
- Create `packages/editor-core/src/headless/__tests__/headless-editor-session.test.ts`.

**Approach:**

- Facade私有创建Manager和U1 session backing state，构造时用完整initial document或canonical empty document；不返回Manager或backing state reference。
- Combined snapshot包含view revision、Manager document/documentRevision、readonly session与derived capabilities；以Manager snapshot reference加session revision缓存，同状态`getSnapshot()`保持identity稳定。
- Facade在Manager上安装单一内部document listener，只捕获当次transition生成的原始event；不把外部listener直接订阅到Manager，也不转发Manager snapshot subscription。
- Execute委托Manager；changed后优先应用selection hint，否则过滤invalid IDs，再一次性重建combined snapshot，原样转发捕获的document event并通知view subscribers。原始changed result原样返回，不把session metadata写回Command result或document event。
- Undo/redo changed与reset applied后依据final document过滤selection；failed/no-op保持combined snapshot identity。Equal reset即使document不变，只要history capability被清除就通知一次。
- Session methods通过U1 helpers比较actual change，按KTD6调用`breakMerge()`并只通知一次。Explicit `breakMerge()`本身没有view变化，不发布snapshot。
- `exportDocument()`从Manager readonly document返回detached mutable clone；document-change与combined subscription都由facade登记并隔离listener异常，前者只延迟转发Manager创建的原始event。
- Facade以自己的idle/mutating/notifying phase包围Manager调用、session协调和两类通知；通知中的嵌套document write返回既有reentrant failure，嵌套session write返回no change，只读snapshot/export与unsubscribe保持可用。
- Facade paste helper从当前clipboard/count创建U4 paste Command；只有changed结果才递增count，selection由generic execute的hint路径处理。

**Execution note:** 对每个operation先保存Manager snapshot、combined snapshot和通知计数，使用exact preservation/one-notification assertions；不要用“至少一次”掩盖中间态发布。

**Patterns to follow:** `CommandManager`的stable snapshot cache、exact listener count、failure/no-op preservation和listener isolation；React controller现有cached snapshot discipline只作为consumer需求，不复制其`runWriteIntent`策略。

**Test scenarios:**

1. Construction用canonical empty/default或valid initial document建立document revision 0、view revision 0、empty history/session且不发送事件。
2. Invalid initial document拒绝构造；initial session source后续变异不改变facade。
3. Changed execute无hint时commit document、过滤invalid selection、增加一次document revision和一次view revision，并分别发送exact one document/combined notification。
4. Changed execute有replace hint时在commit后过滤并应用hint；subscriber首次读取combined snapshot即看到new document与final selection，没有intermediate snapshot。
5. Document listener收到的event与Manager创建对象保持identity/content不变，且其首次调用`getSnapshot()`已看到同revision document、final selection和final capabilities；document event先于single combined invalidation。
6. Forged Command、executor throw、invalid document/output/hint与domain no-op保持Manager/combined snapshot reference、selection、redo、revisions和event counts不变。
7. Undo/redo保留仍有效的current selection并过滤失效ID，不恢复历史selection；navigation no-op/failed不通知view。
8. Changed host reset替换document、清history、过滤selection并各发一次document/view event；equal reset无document event，但history capability变化时发一次view notification。
9. Selection/tool/snapping/materials actual changes不改变document revision/history/event，分别中断nudge merge；normalized no-op不增加view revision或通知。
10. Successful copy只改变session并中断merge；copy source与snapshot互不共享nested引用，undo capability保持。
11. Successful paste产生一条history、一次revision/event/view notification、一次paste-count增加和hint selection；empty/collision no-op保持全部session与Manager observable state。
12. `exportDocument()`可被调用方修改而不影响facade；combined snapshot中document/session的nested mutation无法影响后续execute/undo。
13. Throwing document/combined subscriber不阻断其他subscriber、不改变committed result，也不回滚Manager或session coordination；任一subscriber中的嵌套execute/navigation/reset/session action均被拒绝且observable state不变。

**Verification:** Direct-core consumer只使用facade与public Command factory即可完成execute/copy/paste/undo/redo/reset和订阅闭环，且无法取得任何可写document/history/session backing reference。

### U3. Replace State-Based Hotkey Execution with Ports

**Goal:** 保留纯热键规则和window lifecycle，同时让所有执行只经过capability getter与dispatch port。

**Requirements:** R13-R16; F4; AE5-AE6.

**Dependencies:** U2.

**Files:**

- Modify `packages/editor-core/src/headless/hotkeys.ts`.
- Modify `packages/editor-core/src/headless/editor.ts`.
- Modify `packages/editor-core/src/headless/__tests__/hotkeys-guard-rules.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/hotkeys-resolver.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/hotkeys-window-lifecycle.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/hotkeys-single-instance-assumption.test.ts`.
- Create `packages/editor-core/src/headless/__tests__/hotkeys-dispatch-port.test.ts`.

**Approach:**

- 保持`HeadlessHotkeyEvent`、capabilities、action union与resolver branching；只调整执行相关options/types。
- Dispatch helper在每次event时调用`getCapabilities()`，完成guard/resolution/preventDefault后，仅当action存在时调用`dispatch(action)`一次；port返回值不用于篡改resolver的matched/preventDefault语义。
- Window controller只闭包port与guard getters，保留动态enabled、text selection、editable target、window resolution和listener lifecycle；不import `HeadlessEditor`或任何state type。
- Facade实现默认action dispatcher：copy走session method；paste/delete/nudge/visibility用dispatch时捕获的selected IDs/clipboard创建Command；undo/redo走facade navigation。
- 删除接受`HeadlessState`的`executeHeadlessHotkeyAction`、`resolveHotkeyCapabilitiesFromState`与旧dispatch overload，不提供deprecated compatibility signature。

**Patterns to follow:** 现有`resolveHeadlessHotkey`纯resolver与`isEditableTarget` guard；React/Vue当前“resolver后交给owner action”的薄wrapper模式证明port边界可行。

**Test scenarios:**

1. 现有resolver matrix全部保持：copy/paste/delete、platform undo/redo、H/Shift+H、arrow方向、Alt 0.5、default 2与Shift x10。
2. Editable target、native text selection、disabled、missing capability和Ctrl/Meta arrow不dispatch且保持现有matched/preventDefault结果。
3. No-selection arrow仍matched并preventDefault，但action为null且dispatch port不调用。
4. Capability getter每次keydown重新读取；undo/redo/paste能力在controller start后变化能立即影响下一次解析，无需重绑listener。
5. Cancelable matched action只preventDefault一次并dispatch一次；non-cancelable event仍dispatch但不调用preventDefault。
6. Facade copy hotkey只更新session；paste/delete/visibility/nudge分别发布预期Command type，undo/redo发布对应Manager operation。
7. Paste/delete/nudge/visibility action在dispatch开始时冻结target/payload；随后selection或clipboard变化不重定向已创建Command。
8. Window controller start/stop幂等、无window安全、多controller独立响应且stop后不再调用capability/dispatch port。
9. Port或facade action得到no-op/failed结果时hotkey dispatch本身仍报告action已提交给port，但Manager/session observable state遵守U2 preservation contract。

**Verification:** `hotkeys.ts` production code不导入legacy mutators、`HeadlessState`、Command primitives、React/Vue/Pinia或framework controller；只有facade default dispatcher负责action到Command/session的映射。

### U4. Migrate Behavioral Evidence off Legacy Headless Modules

**Goal:** 在production cutover前把仍有价值的characterization迁到Manager/facade contract，并删除只保护legacy旁路的重复测试。

**Requirements:** R20-R21; F1-F4; AE2-AE6, AE8.

**Dependencies:** U2-U3.

**Files:**

- Modify `packages/editor-core/src/commands/__tests__/content-command-parity.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/spatial-command-parity.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/canvas-and-snapping-actions.test.ts` after moving snapping scenarios to `session-state.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/clipboard-copy-paste.test.ts` after moving copy/session scenarios to `headless-editor-session.test.ts` and retaining paste coverage in command/facade tests.
- Remove `packages/editor-core/src/headless/__tests__/clipboard-delete-selected.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/document-normalize.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/document-roundtrip.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/geometry-layer-actions.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/history-merge-window.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/history-undo-redo.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/material-node-actions.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/nodes-visual-patch.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/pipe-commit-actions.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/pipe-style-actions.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/runtime-datasets-actions.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/tool-and-text-actions.test.ts`.

**Approach:**

- 为每个待删test建立scenario-to-U1/U2/U3/U4 evidence map；缺少对应new assertion时先补到domain command、session或facade test，再删除legacy file。
- Content/spatial parity tests移除legacy state/mutator side，保留跨domain Manager command sequence、factory input isolation、exact no-op/redo preservation与reverse undo/redo trace；按最终职责重命名describe或test title，不再声称legacy parity。
- Stage bridge integration用facade、当前completed Stage callback payload和public factories模拟selection、visual patch、text、pipe add/edit与tool request；preview/cancel lifecycle仍明确留给parent U6。
- History limit/window、normalization、document roundtrip和domain calculation分别由U1/U2/U3/U4 tests作为唯一权威，不在headless目录保留第二套快照实现。
- 保留pure resolver、session、capability、facade与hotkey lifecycle tests；U5不以减少test数量作为目标，而是消除只为已删除API存在的重复证据。

**Execution note:** 先让替代证据通过并记录映射，再删除legacy tests；如果某一旧scenario无法指向明确new owner，视为coverage gap而不是可直接丢弃的历史包袱。

**Patterns to follow:** U3/U4 command matrix tests的changed/no-op/undo/redo/input-isolation结构，以及U2 exact transition count和snapshot-reference assertions。

**Test scenarios:**

1. 每个legacy persistent domain test至少映射到一个现存command test的changed、no-op、undo/redo或normalization场景；evidence map没有“implicitly covered”。
2. Mixed content sequence只使用Manager+public factories，在每一步断言canonical document、revision、history capabilities与event count，reverse undo/redo恢复全部expected snapshots。
3. Mixed spatial sequence覆盖nudge merge、geometry/layer/pipe/paste/delete，factory后selection/material/clipboard source变化不改变已创建Command。
4. Stage completed visual/text/pipe payload各创建并execute一条Command；selection/tool request只走session，sync到fake stage时使用readonly combined snapshot。
5. Preview-only callback simulation不execute Command、不改变Manager；完整Escape/pointercancel/revert不在本unit伪造，继续由parent U6负责。
6. Test inventory中不再import`headless/history.ts`、legacy mutator或writable document state；删除tests的独立行为均能定位到保留文件。

**Verification:** 在legacy production exports尚未切换时，新facade/command test suite已经独立证明U5所需行为；U5不依赖旧test通过来证明新contract。

### U5. Atomically Cut Over Public Exports and Delete Legacy Writers

**Goal:** 一次性发布Manager/Command/facade API，删除所有legacy production bypass并锁定runtime、type与declaration边界。

**Requirements:** R17-R21; F5; AE7-AE8; all Success Criteria.

**Dependencies:** U1-U4.

**Files:**

- Modify `packages/editor-core/src/headless/index.ts`.
- Modify `packages/editor-core/src/index.ts`.
- Remove `packages/editor-core/src/headless/history.ts`.
- Remove `packages/editor-core/src/headless/document.ts`.
- Remove `packages/editor-core/src/headless/equality.ts`.
- Remove `packages/editor-core/src/headless/canvas.ts`.
- Remove `packages/editor-core/src/headless/node.ts`.
- Remove `packages/editor-core/src/headless/dataBinding.ts`.
- Remove `packages/editor-core/src/headless/runtimeStyle.ts`.
- Remove `packages/editor-core/src/headless/runtimeDatasets.ts`.
- Remove `packages/editor-core/src/headless/nodesVisual.ts`.
- Remove `packages/editor-core/src/headless/geometry.ts`.
- Remove `packages/editor-core/src/headless/layer.ts`.
- Remove `packages/editor-core/src/headless/pipes.ts`.
- Remove `packages/editor-core/src/headless/pipeStyle.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-public-api.test.ts`.
- Remove `packages/editor-core/src/headless/__tests__/headless-h2-public-api.test.ts` after consolidating assertions.
- Remove `packages/editor-core/src/headless/__tests__/headless-panel-public-api.test.ts` after consolidating assertions.
- Modify `packages/editor-core/src/__tests__/public-api-exports.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-contract.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/canvas-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/node-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/binding-rule-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/document-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/visual-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/runtime-dataset-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/geometry-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/layer-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/pipe-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/clipboard-commands.test.ts`.
- Modify `packages/editor-core/src/commands/__tests__/spatial-command-parity.test.ts`.

**Approach:**

- `headless/index.ts`只导出U1-U3 facade/session/hotkey APIs和`commands/index.ts` allowlist；root显式提升同一public-safe surface并保留现有stage/types/runtime/utils/codec exports。
- 把所有command domain tests中的“root仍不可见”transitional assertions改为“root/headless均存在”positive assertions；internal helper negative assertions继续成立并同时覆盖root/headless。
- Public API tests维护明确的legacy forbidden manifest，覆盖state、document mutators、history/checkpoint、apply/export adapter、state-based hotkey executor与writable types；runtime keys、TypeScript `@ts-expect-error`和build declaration均使用同一分类。
- 删除全部legacy production modules，不保留deprecated alias、compatibility wrapper或test-only re-export。Pure normalization/clone helpers只能从已经允许的commands/document-value surface按其真实public status导出。
- 静态搜索root/headless与production imports，确认editor-core内部无raw document writer；记录React/Vue剩余consumer作为parent U7/U8 migration inventory，不修改其实现。
- 运行core full gates并检查构建产物declaration；任何core failure或下游错误落在U7/U8文件清单之外都阻止U5完成。

**Execution note:** Export切换、legacy production deletion和正负API assertions必须作为同一原子变更完成；不要提交一个既删除旧symbol又尚未公开new factory的中间package surface。

**Patterns to follow:** `commands/index.ts` explicit allowlist、`command-contract.test.ts` type-negative internal leak assertions、`public-api-exports.test.ts` runtime root audit和package唯一`.` export约束。

**Test scenarios:**

1. Covers AE7. Root与headless runtime keys包含`CommandManager`、facade construction、全部content/spatial factories、pure selectors与port hotkeys。
2. External-style TypeScript consumer可创建facade/Manager、创建每类Command、execute并穷尽result/navigation/lifecycle unions；readonly snapshot字段不可赋值。
3. Root/headless runtime keys和declaration均不存在`HeadlessState`、create/apply/export legacy state、raw mutators、checkpoint/history stacks、legacy undo/redo与state-based hotkey execution symbols。
4. Root/headless继续不存在issuer、executor、history ledger/entry、mutable draft、intent/projector/resolver、identity allocator与generic patch。
5. Forged structural Command不能赋给opaque type，runtime Manager/facade execute返回invalid-command且document/session不变。
6. Core production search只有`commands/commandManager.ts`持有canonical document writer/history；session modules不能赋值canvas/nodes/runtimeDatasets或importlegacy history。
7. Build declaration只暴露Public Surface Matrix；removed source modules不存在且无test或production import残留。
8. Core focused/full test、typecheck和build通过；workspace remaining old-symbol imports只位于`packages/editor-react/src/controller/editorController.ts`及父U8负责的Vue store/actions/hotkey文件，不出现新的core或playground直接旁路。

**Verification:** Editor-core消费者只能通过Manager/Command或facade受控methods改变document，hotkeys无法取得raw state，所有legacy symbol在运行时、类型和源文件三层同时消失。

---

## Verification Contract

### Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| Facade/session focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/headless/__tests__/session-state.test.ts src/headless/__tests__/selection-actions.test.ts src/headless/__tests__/headless-capability-selectors.test.ts src/headless/__tests__/headless-editor.test.ts src/headless/__tests__/headless-editor-session.test.ts` | Readonly session、combined snapshots、merge barriers、selection coordination、copy/paste与exact notifications。 |
| Hotkeys focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/headless/__tests__/hotkeys-resolver.test.ts src/headless/__tests__/hotkeys-guard-rules.test.ts src/headless/__tests__/hotkeys-dispatch-port.test.ts src/headless/__tests__/hotkeys-window-lifecycle.test.ts src/headless/__tests__/hotkeys-single-instance-assumption.test.ts` | Resolver parity、port dispatch、live capabilities与window lifecycle。 |
| Command sequences | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/content-command-parity.test.ts src/commands/__tests__/spatial-command-parity.test.ts src/headless/__tests__/headless-stage-bridge-integration.test.ts` | Legacy evidence迁移、mixed Manager traces与completed Stage intent bridge。 |
| Public boundary | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/command-contract.test.ts src/headless/__tests__/headless-public-api.test.ts src/__tests__/public-api-exports.test.ts` | New positive exports、legacy negative manifest与internal leak prevention。 |
| Core full | `pnpm --filter @ek-aiot/2d-editor-core test` | Stage、runtime、codec、document values、Manager、commands、facade与hotkeys无回归。 |
| Core type safety | `pnpm --filter @ek-aiot/2d-editor-core typecheck` | Deep-readonly/type-negative assertions、port contracts与removed types成立。 |
| Core declaration/build | `pnpm --filter @ek-aiot/2d-editor-core build` | ESM/d.ts生成且最终package surface与Public Surface Matrix一致。 |
| Lint | `pnpm lint` | Strict TypeScript、无explicit `any`、deleted imports或跨层依赖。 |
| Formatting | `pnpm format:check` | 仓库格式约定。 |

`pnpm typecheck`不是U5独立pass gate，因为root breaking cutover会让尚未执行父U7/U8的React/Vue legacy imports失败。
实施者仍应运行它来生成downstream migration inventory；除父U7/U8明确文件外出现任何错误，都属于U5 regression而非可延期项。

### Facade Transition Gate

- 对execute changed/no-op/failed、undo/redo changed/no-op、changed/equal/invalid reset和每类session action分别断言Manager snapshot reference、combined snapshot reference、document/view revisions、capabilities、selection、document event与view notification exact counts。
- 所有changed execute在combined subscriber首次读取时必须已经完成selection hint/reconciliation；测试不得观察到new document配old invalid selection的intermediate facade snapshot。
- Document listener必须收到Manager创建的原始event，且其回调第一次读取facade snapshot即看到最终selection/capabilities；event relay与combined notification期间的嵌套document/session写入必须返回reentrant/no-change并保持全部observable state。
- Equal reset必须覆盖有history和无history两种输入；前者只更新capabilities/view一次，后者保持combined snapshot identity。
- Merge barrier使用injected Manager clock覆盖session actual change与session no-op；successful copy单独证明context barrier，不能用真实timer等待。
- Snapshot isolation必须覆盖document、canvas nested grid、nodes、runtime datasets、materials、clipboard nodes、selected IDs与snapping；只冻结顶层对象不算通过。

### Hotkey Contract Gate

- Resolver action matrix和guard matrix保持现有全部platform/modifier语义；port重构不得用integration tests替代pure resolver assertions。
- 每个persistent action精确断言Command type和factory-time target/payload；copy断言无Command，undo/redo断言executor不replay。
- Window listener在start后只注册一次、stop后移除同一callback；capability和enabled getter每次event实时读取。
- `hotkeys.ts`不得import`HeadlessEditor`、`CommandManager`、legacy mutator或session backing types；facade到hotkey的依赖方向只能是facade实现dispatch port。

### Static Boundary Gate

- `packages/editor-core/src/index.ts`与`headless/index.ts`只从`commands/index.ts`提升allowlisted command API，不直接export production command modules。
- Editor-core production中不得出现`HeadlessState`、`HeadlessDocumentWritableState`、`HeadlessHistoryState`、`captureHistoryCheckpoint`、`checkpointHistory`、`undoHistory`、`redoHistory`、`applyHeadlessDocument`或raw persistent mutator调用。
- `packages/editor-core/src/headless/`剩余files不得写入`EditorDocument` fields；只有`commands/commandManager.ts`可以替换canonical document并维护history/revision/events。
- Removed legacy module/test paths不存在，保留tests不import这些paths；commands production依旧不import`headless/`。
- React/Vue旧API consumer清单必须与父U7/U8 files对应，不创建`legacy`、`compat`、deprecated alias或非`.` package export。

### Behavioral Gate

本文不改变真实UI或Stage gesture lifecycle，不要求启动Vue/React playground。
行为验证由Node/jsdom下的facade、hotkey、Manager command sequence和completed Stage callback integration完成；父U6-U9负责preview/cancel、framework controls、cross-framework parity与browser smoke。

---

## Definition of Done

### Global Completion

- U1-U5全部完成，且没有把父U6-U9的Stage lifecycle、React/Vue wiring、control drafts或documentation提前混入。
- `HeadlessEditor`私有组合Manager/session，外部只能获得deep-readonly coherent snapshot、detached export和受控methods；没有可写document/history/session backing引用。
- Manager仍是document、history、merge、revision和document-event唯一权威；facade只负责session协调与single combined notification。
- Execute/navigation/reset、selection hint、invalid-ID reconciliation、session actions、copy/paste count和merge barrier满足本文Acceptance Examples与exact transition gates。
- Hotkey resolver行为不变，dispatch/window controller只依赖capability getter和dispatch port；default facade mapping中所有persistent action都创建Command或调用Manager navigation。
- Root/headless公开完整public-safe Manager/Command/facade surface，并在runtime、types、declaration和source层删除所有legacy state/mutator/history/apply旁路。
- Legacy production modules和重复tests已删除，所有独立场景迁入明确new owner；没有dead adapter、temporary export、test-only production hook或废弃实验代码。
- Editor-core automated、type、build、lint与format gates通过；workspace剩余breaking errors只有父U7/U8接管的已记录consumer，且本unit不声称workspace全绿或package可发布。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | Session backing/public snapshot分离，selection/tool/snapping/materials/copy均detached、normalized、readonly且capabilities不读legacy history shape。 |
| U2 | Facade完成Manager/session ownership、stable combined snapshot、single notification、hint/reconciliation、copy/paste和detached export。 |
| U3 | Resolver matrix保持，dispatch/window只用live capability+port，facade action全部映射到session/Command/navigation正确边界。 |
| U4 | 每个legacy test场景有new evidence owner，mixed command/Stage bridge保留价值，纯legacy history/mutator tests删除。 |
| U5 | Root/headless原子切换到public-safe新API，legacy production files/symbols彻底消失，core gates与downstream break inventory成立。 |

### Parent Plan Handoff

Parent U6可继续只依赖Stage callback与public Command factories：preview期间不调用facade，terminal payload交给facade execute，cancel不产生Command。
Parent U7/U8应各自在framework closure中持有一个`HeadlessEditor`，把combined snapshot投影为React external-store或Pinia computed/serializable refs，并删除旧document/history policy；不应重新实现selection hint、invalid-ID filtering、copy/paste count、merge barrier或hotkey action mapping。
Parent U9必须把`pnpm typecheck`、React/Vue/package builds、shared parity、docs与browser gates恢复为全绿，确认U5记录的downstream break inventory归零后才能发布。
