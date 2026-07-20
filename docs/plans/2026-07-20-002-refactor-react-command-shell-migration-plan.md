---
title: React Command Shell, Stage Bridge, and Control Draft Migration - Plan
type: refactor
date: 2026-07-20
deepened: 2026-07-20
topic: editor-react-command-shell-migration
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u7
execution: code
---

# React Command Shell, Stage Bridge, and Control Draft Migration - Plan

## Goal Capsule

- **Objective:** 细化并完成父 U7，把 `@ek-aiot/2d-editor-react` 从已删除的 writable headless state、手工 history 与无条件通知路径迁移到一个私有 `HeadlessEditor` facade；同时让 CanvasHost、hotkeys、JSON import、所有持久化控件和 runtime dataset connector 遵守 command、preview、commit、cancel 与 document-event 契约。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract、父 KTD1-KTD15 与父 U7 是行为权威；已完成的父 U5 计划和当前 `HeadlessEditor` public API 是 framework ownership 权威；已完成的父 U6 计划和当前 `StageHandle.cancelActivePreview()` 是 Stage lifecycle 权威。本文只细化父 U7，不重新解释或放宽上游契约。
- **Confirmed scope:** React package 全链路、React playground 的 breaking consumer 迁移、React package/jsdom tests、playground tests/build 和真实浏览器冒烟均在本文范围内。
- **Execution profile:** Deep；八个有依赖顺序的 implementation units。先恢复 Controller 的单一 facade 与通知契约，再迁移 command adapters、CanvasHost、shell/hotkeys，随后建立统一 control-draft lifecycle 并逐组迁移 controls，最后关闭 dataset connector 与 React gates。
- **Stop conditions:** 如果实现需要改变 editor-core 的 Command/Manager/facade 语义、增加 raw document mutator、修改 Stage completed callback payload，或把 `cancelActivePreview()` 改回 optional/asynchronous，停止本计划并为父 U1-U6 建立显式修订；不得在 React 内创建兼容 history、第二份 canonical document 或 framework-only persistent mutation。
- **Tail ownership:** 本文完成 React 自身可编译、可测试、可构建和 diff-scoped browser smoke；Vue store/UI 迁移属于父 U8，React/Vue shared parity、跨框架 browser closure、全 workspace 绿灯和架构/集成文档更新属于父 U9。

## Product Contract

### Summary

本计划让 React Controller 成为 `HeadlessEditor` 的稳定 external-store 投影，并让 CanvasHost、hotkeys 与全部持久化控件只提交共享 Commands。React 内新增统一、可取消的 control-draft 协议，使颜色等连续控件只预览 Stage、terminal 时提交一次，同时保持 connector 和其他 runtime effects 只观察已提交文档。

### Problem Frame

父 U1-U6 已经删除 editor-core 的 writable `HeadlessState`、raw persistent mutators、manual checkpoint/history API，并建立了 `HeadlessEditor` facade 与完整 Stage preview lifecycle。React Controller 仍导入这些已删除 symbols，以 `runWriteIntent()` 包裹 mutable state，并在所有 document-affecting 调用后无条件发送旧式 `(doc, meta)` callback。这个模型无法区分 changed、no-op 和 failed，也无法保证一次 Manager document event 对应一次 coherent React notification。

React 的 Stage 同步仍从 legacy history 数组和时间戳推断 document change；CanvasHost 在 add node/pipe 后手工设置 selection；hotkey hook 重复实现 core 已提供的 window lifecycle；各 panel draft hook 又分别处理 blur、Enter、Escape 和 canonical refresh。它们缺少跨 Stage、target、mode、document reset 与 unmount 的统一 terminal latch，颜色输入也会直接写 canonical document，无法满足 preview-then-commit。

这不是兼容性修补。父计划已经选择 breaking cutover：React 必须直接消费父 U5/U6 的新边界，移除旧 public history/apply shape，并在父 U7 结束时成为后续 Vue parity 的一个可信实现参照。

### Requirements

- **R1 - Single persistent authority:** React production 中所有 persistent document changes 只能通过 `HeadlessEditor.execute()`、`undo()`、`redo()` 或 `resetDocument()` 到达 Manager；不得持有 writable document/history 或调用 raw persistent mutator。（父 R1-R4、R21）
- **R2 - One facade per controller:** 每个 `EditorController` closure 私有持有且只持有一个 `HeadlessEditor`。React 不重复实现 selection hint、invalid-ID filtering、clipboard paste count、merge barrier、capability 或 hotkey action mapping。（父 R3-R5、R9、R20、R23）
- **R3 - Readonly coherent snapshot:** Controller snapshot 暴露 deep-readonly `document`、`session`、`capabilities`、selected projections 与 Stage projection；不再暴露 `headlessState`、history 或 mutable arrays。`getSnapshot()` 在没有 observable change 时必须返回同一引用。（父 R3、R21-R23）
- **R4 - Revision split:** `documentRevision` 完全镜像 facade/Manager；Controller `revision` 表示 React 可观察 view 变化。selection、tool、mode、snapping、materials、binding values 与 control preview 只增加 view revision，不增加 document revision 或 document event。（父 R4-R5、R21）
- **R5 - Event exactness:** changed execute/undo/redo/reset 各转发一个 core `DocumentChangeEvent`；failed、no-op 和纯 transient change 不发送 document event。事件 listener 读取 `controller.getSnapshot()` 时必须看到同一已提交 revision，throwing/self-removing listener 不得改变 commit 或阻断其他 listeners。（父 R10-R11、R21-R22）
- **R6 - Stable React external store:** `subscribe`、`getSnapshot` 与 server snapshot reference 稳定，snapshot cache 只在 observable transition 时失效；React Strict Mode 的 effect setup/cleanup 重放不得复制 facade、window listener、connector 或 Stage handle registration。（父 R21、R23）
- **R7 - Command-backed action catalog:** 所有 persistent Controller actions 使用共享 command factories、在 command creation 前冻结显式 targets/payload，并返回 core result union 或其 typed changed output；不得以 `void` 隐藏 failed/no-op。（父 R2、R6-R11、R16-R18）
- **R8 - Facade-owned session coordination:** selection/tool/snapping/materials/copy/paste/hotkey 都调用 facade port。add node、add pipe 与 paste 的 selection 只能来自 changed result 的 selection hint，不得由 CanvasHost 或 panel 再发一次 selection action。（父 R5、R9、R20）
- **R9 - Explicit import/reset:** 用户 JSON import 经 `createReplaceDocumentCommand()` 形成一个可 undo entry；宿主 lifecycle replacement 经 `resetDocument(document, { lifecycleType, reason })` 清 history/merge。取消 file picker、读取失败、parse/validation 失败均发生在创建 Command 之前。（父 R19、F4、AE6）
- **R10 - Stage terminal mapping:** CanvasHost 只把父 U6 completed callbacks 映射为一个 Command：纯 `x/y` patches 使用 move command，含 size/rotation/scale 的 patches 使用 transform command，text/pipe draw/pipe edit 分别使用相应 command。preview callback 不存在，cancel 不创建 Command。（父 R4、R12、F2、AE1-AE2）
- **R11 - Stage lifecycle ordering:** selection、mode、tool、document replacement/reset 和 CanvasHost unmount 在 context invalidation 前同步调用已注册的 `cancelActivePreview()`；destroy 前显式 cancel，重复 cancel/destroy 不产生 callback。（父 R12-R13、父 KTD14）
- **R12 - Canonical recovery:** failed/no-op Stage terminal 或 form commit 不 retry、不应用 selection hint、不发 document event；Stage 和 control 必须立即从最新 canonical snapshot 恢复。changed commit 则只依靠 facade notification 驱动 canonical resync。（父 R10-R13、AE4）
- **R13 - One active control session:** 一个 React controller tree 同时最多有一个 active persistent control session；session 捕获 target/field/baseline/generation，所有 commit/cancel terminal 先关闭 latch，再执行外部 command 或恢复 projection，使 late blur/change/keyup 成为 no-op。（父 R13、父 KTD14）
- **R14 - Control classification:** checkbox/select/button 立即提交单字段 command；text/number draft 在 blur 或 Enter 提交；现有 color inputs 在 control 与 Stage 中 transient preview，并在 change/release、keyboard keyup 或 blur 中最先到达的 terminal 提交一次。本计划不为满足协议而新增 slider；若现存/并发分支出现 persistent range input，必须接入同一 continuous 协议。（父 R13）
- **R15 - Complete cancellation matrix:** Escape、pointercancel、target/selection/mode/document change、host reset、loss of editability 和 unmount 取消 dirty control session、恢复 canonical control/Stage，并抑制后续 terminal。自身 successful commit 先 settle session，不能被随后的 document event 误判为外部取消。（父 R13、AE2、AE4）
- **R16 - Field-scoped commits:** 离散或单字段 terminal 只根据最新 canonical target 和当前字段构造 patch，不得把同 panel 其他 dirty fields 批量带入。invalid input、missing target、failed/no-op 都回滚受影响 draft。（父 R7-R11、R13）
- **R17 - Hotkey thin wrapper:** React hook 使用 core `createWindowHotkeysController()`，通过 live getter 提供 enabled/mode/capabilities/text selection，并把 resolved action 交给 facade dispatch；一个 mount 只注册一个 listener，cleanup 移除同一 callback。（父 R5、R23、AE7）
- **R18 - Shell callback parity:** `ReactEditorShell.onDocumentChange` 接受 core discriminated event，并通过 `controller.subscribeDocumentChanges()` 订阅 owned 或 external controller；callback prop 更新不能重建 controller，external controller 也不能漏报事件。（父 R22-R23）
- **R19 - Runtime dataset canonical source:** polling connector 只消费已提交 document 派生的 datasets 和 required keys。`documentRevision` 只触发 canonical inputs 重算，真正的 stop/start 只由稳定的有效 dataset/required-key/variable/fetch-option semantic signature 改变触发；undo/redo 恢复相关配置后 connector 必须 reconcile，view-only change 与无关 persistent command 均不得 restart connector。（父 R4-R5、F5）
- **R20 - External effects stay external:** HTTP request/result/conflict/error、dataset test session/variables、binding runtime values、PNG export、file IO、materials 和 clipboard copy 不进入 Command/history/document event。（父 R5、R18）
- **R21 - Readonly Stage boundary:** Stage 所需 mutable `CanvasConfig`、`NodeInstance[]` 和 `MaterialItem[]` 在 `stageSync` 边界 clone/detach；Konva/Stage 不得获得 facade canonical readonly object 的可写引用。（父 R1、R3、父 KTD6）
- **R22 - Breaking public cutover:** 从 React root exports、props、tests 和 playground 删除 `ApplyDocumentHistoryPolicy`、`EditorDocumentChangeMeta`、`applyDocument`、`initialHeadlessState` 与旧 `headlessState` snapshot shape；不建立 deprecated alias、compat adapter 或第二 export path。（父 R3、R22-R23、AE7）
- **R23 - React completion gate:** React package tests/typecheck/build、React playground tests/typecheck/build、format 和定义的 React-only browser smoke 通过；必须运行全仓 `pnpm lint` 并保证本计划 touched files 零错误，精确记录的父 U8 baseline error 不阻塞本计划，也不声称全 workspace 或跨框架 browser parity 已恢复。（父 U7、父 U9 scope）

### Actors

- **React integrator/host:** 创建 owned controller 或传入 external controller，订阅判别式文档事件，显式调用 host reset。
- **Editor user:** 通过 Canvas、toolbar、快捷键、properties panels 与 dataset drawer 产生 transient 与 persistent intents。
- **React Controller:** 组合 facade、React-only view state、control session 和 Stage projection，但不拥有第二份 canonical document/history。
- **CanvasHost/Stage:** Stage 本地预览并发送 completed intent；CanvasHost 负责 command translation、cancel registration 与 canonical render sync。
- **Runtime dataset connector:** 只观察已提交的当前 dataset configuration，并把 request results 合并到 runtime binding values。

### Key Flows

- **F1 - Persistent React action:** control/toolbar 构造显式 Command -> Controller 调用 facade -> Manager changed commit -> facade 协调 selection -> Controller 构建 coherent snapshot -> 转发一个 document event 和一个 external-store invalidation。
- **F2 - Stage gesture:** Stage 本地多次 preview -> terminal callback 一次 -> CanvasHost 映射一个 Command -> changed 时 snapshot 驱动 canonical sync；failed/no-op 时 CanvasHost 直接强制 canonical resync；cancel 时零 Command。
- **F3 - Continuous control:** focus/input 建立 baseline -> local control 与 typed Stage projection 更新 -> document/history/event 不变 -> 首个 terminal settle -> 一个 field-scoped Command；Escape/context change/reset/unmount 则 cancel 并恢复。
- **F4 - Import/reset:** file picker/read/parse/confirm 在 shell 外部副作用阶段完成 -> user import 执行 replace Command 并可 undo；host reset 先取消 Stage/control，再调用 lifecycle reset 清 history。
- **F5 - Hotkey:** core window controller 用 live mode/capability/guard resolve -> facade dispatch session action、Command 或 navigation；React 不复制 action mapping。
- **F6 - Dataset reconciliation:** committed document revision 改变 -> 从 detached canonical document 重算 dataset/required-key semantic signature -> signature 未变则保持当前 connector，改变才 cleanup old config 并以新 inputs 启动；undo/redo 同路径，runtime output 只更新 binding values/view revision。
- **F7 - External controller callback:** Shell effect 订阅当前 controller document events -> callback ref 调用最新 host handler；controller prop 变化先 unsubscribe old，再 subscribe new，不创建或重置 facade。

### Acceptance Examples

- **AE1 - One gesture, one command:** 连续 drag/transform 只有 Konva preview；terminal 产生一个 move/transform command、一个 history entry、一个 document revision/event，undo 原子恢复所有 targets。
- **AE2 - Gesture cancellation:** Escape、pointercancel、mode/selection change、host reset 或 unmount 先恢复 Stage baseline，late pointerup/transformend 不提交。
- **AE3 - Notification split:** selection、mode、materials、binding values 与 color preview 各自刷新 React view，但 document revision/event/history 均不变。
- **AE4 - Failure/no-op recovery:** missing target 或 validation failure 返回 typed failed/no-op；redo 保留，event 为零，selection hint 不生效，control 与 Stage 回到 canonical rendering，且 execute 只调用一次。
- **AE5 - Paste hint ownership:** paste changed 后 facade 选择新 IDs；undo 移除 pasted group 但不恢复旧 selection；CanvasHost/toolbar 不再额外设置 selection。
- **AE6 - Import/reset distinction:** valid user import 可 undo；equal import no-op；picker cancel/read/parse failure 零操作；host reset 清 history，并发布一个带 lifecycle reason 的 event。
- **AE7 - Hotkey guards:** editable target/native text selection/disabled/non-edit mode 保持 guard；copy 只改变 session，paste/delete/nudge/visibility/undo/redo 走 facade 映射。
- **AE8 - Color terminal latch:** 同一颜色编辑的多次 input 只改变 control/Stage projection；change 后紧接 blur/keyup 仍只有一个 Command。Escape 后 late change/blur 均为 no-op。
- **AE9 - Field isolation:** 一个 text/number draft 尚未结算时，单独切换 checkbox/select 不会把其他 dirty fields 合并进该 command；任何被取消字段恢复当前 canonical 值。
- **AE10 - Dataset undo/redo:** 编辑并提交 dataset 后 connector 使用新配置；undo 停止它并使用旧配置，redo 再恢复新配置；每个 document revision 最多重算一次 semantic signature，只有 signature 改变才 restart，HTTP values 不进入 history。
- **AE11 - External controller event:** 传入 `controller` prop 时，Shell host 仍收到 changed command/undo/reset event；更新 callback prop 后只调用新 callback，unmount 后不再调用。
- **AE12 - Readonly isolation:** 修改 React snapshot、document event、selected node/material 或传给 Stage 前的对象不能改变 facade export、history 或后续 undo/redo 结果。

### Success Criteria

- React production 对父 U5 已移除 symbols 的 import 为零，Controller 中 `runWriteIntent`、manual checkpoint/history 和 `headlessState` 消失。
- 每类 React persistent entry point 都可追踪到 shared command factory 或 facade navigation/reset port；每类 transient/external entry point 都有明确非-history owner。
- `useSyncExternalStore` snapshot identity、event ordering、no-op/failure、listener cleanup 与 Strict Mode 行为有自动化证据。
- Stage completed/cancel/failure 和全部 control terminal/cancel matrix 有 focused tests，不依赖人工推断。
- React package 与 React playground 在 Node `>=22` 环境独立全绿，并通过真实浏览器主链路冒烟。

### Scope Boundaries

#### Included

- `packages/editor-react/src/controller/`、Controller context/hooks、root public exports。
- `CanvasHost.tsx`、`utils/stageSync.ts`、hotkey hook、toolbar import/export wiring。
- 所有 React persistent draft hooks、properties panels 与 runtime datasets UI/polling。
- React package tests，以及 `apps/react-playground` 对 breaking event/public API 的编译消费迁移。
- 仅为父 U7 行为新增的 package-private control coordinator、Stage projection 与 focused tests。

#### Deferred to Follow-Up Work

- Vue Pinia/store、Vue CanvasHost、Vue controls 与 Vue playground 迁移：父 U8。
- React/Vue shared command-sequence parity fixture、全 workspace typecheck/build、architecture/integration docs：父 U9。
- 发布、版本号、changelog、migration guide 与 npm release：不属于本计划。

#### Explicitly Excluded

- 修改 editor-core Manager/facade/Command 或 Stage callback contract；本计划只能消费父 U1-U6 public surface。
- 新建 React-only Command、可写 document cache、history compatibility layer 或 raw mutation escape hatch。
- 把 React control draft、Konva instance、connector handle、request/result 放入 core facade session 或 document schema。
- 为现有 UI 新增 slider、改变 panel 信息架构、重设计视觉样式或顺带重构 Vue。
- 依赖 prop object identity 自动推断 host document reset；host replacement 必须调用显式 Controller reset API。

### Dependencies and Assumptions

- 父 U1-U6 已完成，`createHeadlessEditor()`、所有 command factories、`createWindowHotkeysController()` 和 required `StageHandle.cancelActivePreview()` 可从 `@ek-aiot/2d-editor-core` root 使用。
- React peer range继续为 18.2/19.x；实现不得依赖 React 19-only API。
- Node `>=22` 是验证前置。当前调研环境为 Node 20，因此 baseline typecheck 的 engine warning 不属于父 U7 产品缺陷，但实施验证必须切换到仓库要求版本。
- 父 U5 breaking cutover 已使 React package 当前无法 typecheck；已观察到的错误集中在 legacy imports、readonly inference 和 StageHandle mocks，均由本计划 units 接管。

### Sources

- `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md`：父 Product Contract、父 U7 原始 scope 和父 U8/U9 边界。
- `docs/plans/2026-07-19-002-refactor-headless-facade-hotkeys-plan.md`：父 U5 public facade、hotkey 与 framework handoff。
- `docs/plans/2026-07-20-001-refactor-stage-preview-lifecycle-plan.md`：父 U6 Stage restore/discard/public cancel 与 framework handoff。
- `packages/editor-core/src/headless/editor.ts`、`packages/editor-core/src/commands/index.ts`、`packages/editor-core/src/headless/hotkeys.ts`：当前可消费 public ports。
- `packages/editor-react/src/controller/editorController.ts`、`CanvasHost.tsx`、`utils/stageSync.ts` 与 `hooks/use*Draft*.ts`：legacy ownership、通知与 draft baseline。
- [React `useSyncExternalStore` reference](https://react.dev/reference/react/useSyncExternalStore)：stable/cached snapshot 与 subscribe cleanup 契约。
- [React `useEffect` reference](https://react.dev/reference/react/useEffect)：external-system setup/cleanup 与 Strict Mode development replay 契约。

## Planning Contract

### Product Contract Preservation

- 本文 local `R*`、`F*`、`AE*` 只把父 U7 行为拆成 React implementation checklist，不改变父 requirements 的优先级。
- 发生冲突时遵循：父 Product Contract -> 已完成的父 U5/U6 public contract -> 本文 Planning Contract -> 当前 legacy React behavior。
- 当前测试中依赖无条件 notification、legacy history stamp、manual selection 或 whole-object draft commit 的断言是 characterization，不是要保留的产品契约；迁移时更新为 changed/no-op/failure 与 terminal matrix。

### Key Technical Decisions

- **KTD1 - Compose the facade, not Manager:** Controller 直接创建一个 `HeadlessEditor`，不单独创建 `CommandManager` 或 mutable session。选择 facade 是已完成父 U5 的 framework handoff；拒绝 raw Manager + React 重组 session，因为它会复制 selection/clipboard/hotkey 协调。
- **KTD2 - Buffer document event until combined snapshot is ready:** facade 的 document listener 只暂存 event；facade snapshot listener 读取最新 facade snapshot、结算 React view/control projection、更新 Controller cache 后，再向 Controller document listeners 与 external-store listeners 发布。这样 host callback 与 React render 观察同一 revision。
- **KTD3 - One Controller invalidation per facade transition:** facade changed execute 可同时改变 document、capabilities 与 selection hint，但 Controller 只增加一次 view revision。Controller 不在 action adapter、document callback 和 facade subscriber 三处重复 notify。
- **KTD4 - Core event is the React public event:** 删除 `(doc, EditorDocumentChangeMeta)`，直接暴露/转发 `DocumentChangeEvent`。user import 由 command event 的 `commandType` 表示，host reset 由 lifecycle event 的 `lifecycleType/reason` 表示，不建立 React-only event taxonomy。
- **KTD5 - Explicit action results:** persistent action 返回 core `DocumentCommandExecutionResult<T>`/navigation/lifecycle result；add/duplicate callers 从 changed output 取 ID。Controller 不把 failed/no-op 压成 `null` 或 `void`，但 UI 可在 adapter 层把结果翻译成现有 feedback。
- **KTD6 - Typed Stage projection, never arbitrary mutation:** active continuous control 用 package-private discriminated descriptor 表达 canvas color、node appearance/pipe style、binding visual 或 runtime-rule color preview。Controller 从 canonical document 派生 detached Stage projection；descriptor 不接收 callback/mutator，也不替换 canonical document。
- **KTD7 - Single control-session coordinator:** Controller 内部控制端口保存一个 active token、baseline identity、target/field、generation 和 optional Stage projection。各 hook 只保存输入显示值；begin/preview/commit/cancel/settle 共享同一 latch。Controller lifecycle 另持有一个可替换的 Stage cancel slot，CanvasHost mount/unmount 注册/清除该 slot；不为单一 Stage consumer建立通用 callback registry。
- **KTD8 - Settle before external calls:** control commit 与 Stage terminal 在调用 facade 前关闭 active generation；父 U6 Stage owner也已在 callback前关闭本地 session。同步 document notification、`setNodes()`、mode change 或 unmount 因而不能复活/重复 terminal。
- **KTD9 - Restore cancel and canonical discard remain distinct:** 用户 Escape/pointercancel 恢复 session baseline；外部 document/target replacement 采用最新 canonical 值。两者都零 Command，但不能在 canonical supersede 后写回旧 baseline。
- **KTD10 - Stage clone at adapter boundary:** Controller snapshot保持 readonly；`stageSync` 只在实际 canvas/nodes/material change 时 clone并调用 Stage。Stage applied-state 以 `documentRevision`、`stageProjectionRevision` 与 reference identity判断，不再从 history arrays/timestamps猜测。
- **KTD11 - Forced canonical resync on Stage rejection:** Stage terminal returned failed/no-op 时 facade不会 notification，CanvasHost 立即用 latest controller snapshot 调用 detached sync helper 的 explicit force target，绕过unchanged revision/reference判定并重建 `StageSyncAppliedState`。不得制造假 revision、retry command或依赖普通增量sync碰巧恢复。
- **KTD12 - Core owns hotkey resolution and dispatch mapping:** React 只提供 live `enabled && mode === edit` 与 capability getters，创建/销毁 core window controller。resolved action交给 `HeadlessEditor.dispatchHotkeyAction()`，不保留 React switch。
- **KTD13 - Connector restarts by semantic input signature:** `documentRevision` 只使Shell重新派生detached canonical datasets和required keys；connector start/stop effect只依赖有效dataset configuration、required keys、variables与fetch options的stable semantic signatures，不直接依赖 `documentRevision` 或 combined `revision`。当前 `collectRequiredBindingKeys()`/connector mutable input types由每个document revision的一份detached export适配，不以cast泄露readonly canonical refs；cleanup先于新start，Strict Mode重放不留下双实例。
- **KTD14 - Host reset is imperative and explicit:** `initialDocument` 只用于 owned controller creation；不会把后续 prop object identity 当作 reset。宿主通过 `controller.resetDocument()` 提供 lifecycle type/reason并接收 result。
- **KTD15 - Direct breaking migration:** root export和playground同 unit更新，不添加 `legacy`、`compat`、deprecated alias 或 dual callback signature。这延续父计划 breaking migration，避免父 U9 仍需清理 React 过渡层。

### Command Coverage Map

| React intent family | Shared command/facade owner | Target/payload source |
| --- | --- | --- |
| Canvas size/background/grid | `createSetCanvasSizeModeCommand`、`createSetCanvasFixedSizeCommand`、`createSetCanvasBackgroundColorCommand`、`createSetGridEnabledCommand`、`createSetGridSizeCommand`、`createSetGridColorCommand`、`createSetGridOpacityCommand`、`createSetGridStrokeWidthCommand` | terminal control value；fixed size从当前 canonical补齐未编辑维度 |
| Add node/text/device | `createAddNodeFromMaterialCommand`、`createSetNodeTextCommand`、`createSetNodeDeviceInfoCommand` | frozen material/drop point、node ID、field-scoped values |
| Binding/rule CRUD | `createAddNodeDataBindingCommand`、`createUpdateNodeDataBindingCommand`、`createRemoveNodeDataBindingCommand`、`createAddNodeVisualRuleCommand`、`createUpdateNodeVisualRuleCommand`、`createRemoveNodeVisualRuleCommand` | explicit node/binding/rule IDs；terminal时从 canonical target组装 |
| Runtime datasets | `createAddRuntimeHttpDatasetCommand`、`createUpdateRuntimeHttpDatasetCommand`、`createDuplicateRuntimeHttpDatasetCommand`、`createRemoveRuntimeHttpDatasetCommand`、`createReorderRuntimeHttpDatasetCommand`、`createSetRuntimeHttpDatasetEnabledCommand` | explicit dataset ID/index；draft terminal只提交选中dataset |
| Geometry | `createMoveNodesCommand`、`createTransformNodesCommand`、`createAlignNodesCommand`、`createDistributeNodesCommand`、`createMatchNodeSizesCommand` | Stage final patches或 frozen selected target IDs |
| Appearance/visibility/nudge | `createPatchNodesAppearanceCommand`、`createSetNodesVisibleCommand`、`createNudgeNodesCommand` | explicit node IDs和field patch |
| Layers | `createPatchNodeLayersCommand`、`createReorderNodeLayersCommand`、`createStepNodeLayersCommand` | frozen selected IDs和layer intent |
| Pipe | `createAddPipeCommand`、`createUpdatePipeGeometryCommand`、`createUpdatePipeStyleCommand` | final normalized points或field-scoped style patch |
| Clipboard/delete/history | facade copy/paste、undo/redo；`createDeleteNodesCommand` | facade session/capabilities或frozen selected IDs；不由 React解释 selection hint |
| Document replacement | replace command或facade reset | parsed user document vs explicit host lifecycle |

### High-Level Technical Design

Controller只有一个 persistent backend；React-only view state和control projection围绕它组合，不进入 core document/session。

```mermaid
flowchart LR
  Host[React host] --> Shell[ReactEditorShell]
  Shell --> Provider[Controller provider]
  Provider --> Controller[EditorController external store]
  Controller --> Facade[HeadlessEditor]
  Facade --> Manager[CommandManager]
  Controller --> ViewState[mode binding values control session]
  ViewState --> Projection[typed Stage projection]
  Provider --> Panels[Toolbar and panels]
  Provider --> CanvasHost[CanvasHost]
  Panels -->|Commands or session ports| Controller
  CanvasHost -->|completed intent| Controller
  Projection --> StageSync[stageSync clone boundary]
  Facade --> StageSync
  StageSync --> Stage[Konva Stage]
  Stage -->|local preview then terminal callback| CanvasHost
  Shell --> Connector[Runtime dataset connector]
  Facade -->|canonical inputs and semantic signature| Connector
  Connector -->|runtime values only| ViewState
```

Facade document event先被暂存，直到Controller snapshot已经可供host/React读取，再发布一次。

```mermaid
sequenceDiagram
  participant UI as UI or CanvasHost
  participant C as EditorController
  participant F as HeadlessEditor
  participant M as CommandManager
  participant H as Host document listener
  participant R as React external-store listener

  UI->>C: execute one issued Command
  C->>F: execute(command)
  F->>M: execute(command)
  M-->>F: changed result and document event
  F->>F: selection hint and combined snapshot
  F->>C: document listener buffers event
  F->>C: snapshot listener invalidates once
  C->>C: build coherent snapshot and close transition
  C->>H: forward one event
  H->>C: getSnapshot sees same documentRevision
  C->>R: notify once
  R->>C: getSnapshot returns cached snapshot
```

Control session把 input preview和terminal外部副作用隔开；closed generation是所有late events的共同guard。

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Active: focus or continuous begin captures baseline
  Active --> Dirty: input and optional Stage projection
  Dirty --> Dirty: more preview events
  Active --> Committing: blur Enter change release or keyup
  Dirty --> Committing: first commit terminal
  Active --> Cancelling: Escape context change reset or unmount
  Dirty --> Cancelling: Escape pointercancel context change reset or unmount
  Committing --> Idle: close generation then execute once
  Cancelling --> Idle: close generation then restore baseline or canonical
  Idle --> Idle: late blur change keyup is ignored
```

### Control Classification Matrix

| Control family | Owners | Preview/commit | Cancel/recovery |
| --- | --- | --- | --- |
| Canvas size/grid numbers | `CanvasSettingsPanel` | local text/number；blur/Enter field-scoped canvas command | invalid/Escape/context/reset恢复canonical |
| Canvas background/grid color | `CanvasSettingsPanel` | input更新typed canvas projection；首个color terminal提交一次 | Escape/pointercancel/context/reset清projection |
| Geometry x/y/width/height/rotation | `useGeometryDraft`、`NodeGeometryPanel` | local draft；blur/Enter提交move或transform；ratio patch保持原规则 | target/material render type/editability/document change取消 |
| Node opacity/stroke width | `NodeAppearancePanel` | local number；blur/Enter提交appearance command | invalid/failed/no-op恢复canonical |
| Node fill/stroke color | `NodeAppearancePanel` | input预览projected node；terminal一次appearance command | 完整continuous cancel matrix |
| Pipe toggles/selects | `PipeStylePanel` | checkbox/select立即提交single style field | missing/failed/no-op恢复canonical |
| Pipe color | `PipeStylePanel` | input预览projected pipe；terminal一次style command | 完整continuous cancel matrix |
| Pipe flow/speed text/number | `usePipeStyleDraft` | local draft；blur/Enter提交edited field/group所需最小patch | Escape/target/mode/document change取消 |
| Device ID/name | `useDeviceDraft` | local text；blur/Enter只提交edited field与canonical sibling | Escape/selection/editability/document change取消 |
| Data binding selects/toggles | `useDataBindingDrafts`、`DataBindingCard` | immediate field-scoped update command | 不序列化同binding其他dirty fields |
| Data binding text/number/color | 同上 | text/number blur/Enter；color通过projected binding preview后terminal一次 | binding/node删除或context change采用canonical discard |
| Runtime rule mode/toggles/selects | `useRuntimeRuleDrafts`、`NodeRuntimeRulesPanel` | immediate field-scoped rule command | 不提交其他dirty case fields |
| Runtime rule text/number/color cases | 同上 | text/number blur/Enter；color projected rule preview后terminal一次 | rule/node删除或context change采用canonical discard |
| Dataset enable/method/mapping/entry enable | dataset hooks/components | immediate field-scoped dataset command | document revision重算signature；只有semantic inputs改变才restart connector |
| Dataset text/number/body/entry key/value | `useRuntimeDatasetDrafts`及forms | local draft；blur/Enter提交当前dataset最小有效更新 | dataset switch/remove/mode/reset/unmount取消；textarea Enter规则保持现有UX |
| Dataset add/remove/duplicate/reorder/entry CRUD | dataset drawer/forms | button一次一个command；changed output更新local selected dataset | failed/no-op从canonical重建list/draft |
| Mode/tool/selection/snapping/materials/binding values/copy | Controller/facade session | immediate transient view action，无document event | context action先cancel active persistent control/Stage preview |
| File IO/PNG/connector/test variables | toolbar/dataset shell | external effect，不创建history；只有valid import terminal建command | cancel/error只更新bounded UI feedback |

### Notification and Recovery Matrix

| Operation result | Document revision/event | Controller view notification | Selection | Control/Stage recovery |
| --- | --- | --- | --- | --- |
| Command changed | `+1` / exactly one command event | exactly one combined invalidation | facade applies hint/filter | canonical snapshot sync；no direct retry |
| Command no-op, no active projection | unchanged / none | none | unchanged | Stage terminal direct canonical sync if needed |
| Command no-op with active control projection | unchanged / none | one projection-clear invalidation | unchanged | clear draft projection and restore canonical |
| Command failed | unchanged / none | only if dirty projection must clear | unchanged | restore canonical，surface existing feedback if applicable |
| Undo/redo changed | `+1` / one command event | one | facade filters invalid IDs only | cancel active previews before navigation；canonical sync |
| Undo/redo no-op/failed | unchanged / none | none unless cancellation changed view | unchanged | no retry |
| Host reset changed | `+1` / one lifecycle event | one | facade filters invalid IDs | pre-cancel Stage/control，then adopt new canonical |
| Equal host reset | document revision/event unchanged | capability/history snapshot may invalidate once | invalid IDs filtered | projection已在reset前取消 |
| Session/view change | unchanged / none | one only when normalized value changed | facade/session rule | active persistent preview取消 when context-invalidating |

### Sequencing

```mermaid
flowchart LR
  Base[Completed parent U1-U6] --> U1[U1 Controller facade and snapshot]
  U1 --> U2[U2 Command actions and document lifecycle]
  U1 --> U3[U3 CanvasHost and Stage bridge]
  U2 --> U3
  U1 --> U4[U4 Shell hotkeys and public cutover]
  U2 --> U4
  U1 --> U5[U5 Control session and projection]
  U3 --> U5
  U5 --> U6[U6 Canvas geometry appearance pipe controls]
  U2 --> U6
  U5 --> U7[U7 Device binding and runtime rule controls]
  U2 --> U7
  U6 --> U7
  U5 --> U8[U8 Dataset drafts connector and final gates]
  U4 --> U8
  U6 --> U8
  U7 --> U8
```

### Implementation Constraints

- TypeScript strict且不使用 `any`；readonly mismatch必须在 adapter boundary clone或收窄类型，不能用 cast 消除。
- Controller/Coordinator不得保存 React SyntheticEvent、HTMLElement、Stage/Konva instance到公开 snapshot；只保存 JSON-like descriptor、tokens和一个package-private可替换Stage cancel slot。
- React state/effect保持 React 18兼容；effect cleanup可重复，listener/connector/Stage registration必须幂等。
- Command creation使用 package root public factories，不import editor-core internal module path。
- 所有 IDs/selected target arrays在 action entry时复制/规范化；不得让 selection在execute前后重定向 intent。
- Stage completed callback内允许同步 Controller -> React snapshot -> `setNodes()` 重入，因此 callback返回后CanvasHost不得再写old render state。
- Control preview只改变Stage projection，不改变 `exportDocument()`、connector inputs、required binding keys或host document callback。
- 保持当前 i18n、panel layout和feedback文案；本文不借迁移重设计UI。

### Risks and Mitigations

- **Readonly type cascade:** legacy components期望 mutable `NodeInstance`/`MaterialItem`，可能诱发casts。通过本计划 U1先定义readonly snapshot、本计划 U3集中clone Stage输入、各hook props改为deep-readonly来控制扩散。
- **Double notification/event ordering:** facade先调用document listener再调用snapshot listener。通过本计划 KTD2 buffer event，并用changed/no-op/failure和listener reentry tests锁定一次通知。
- **Browser color event差异:** React synthetic `onChange` 可能归一为native input，不能直接代表color picker terminal。用native-event adapter明确区分native `input` preview与native `change`/blur/keyboard completion terminal，再由generation latch保证“首个terminal赢”；mouse、touch、keyboard和programmatic序列分别测试。
- **Draft whole-object overwrite:** current binding/rule/dataset hooks从整份draft重建对象，可能覆盖并发canonical变化。terminal时重新读取canonical target并应用field-scoped patch；document change取消stale session。
- **Connector restart storm:** combined view revision与无关persistent commands都可能让Shell重算inputs。`documentRevision`只驱动detached canonical derivation；connector start/stop effect只依赖stable semantic signatures，并测试selection、preview、node move与canvas change均不restart。
- **Hidden Stage mutation:** Stage setters接受mutable schema types。只在stageSync clone，tests尝试mutate adapter input并验证facade document不变。
- **Strict Mode duplicate resources:** shell/controller/provider effects会development replay。所有subscribe/start/register配对cleanup并测试单listener/单connector/单Stage handle。
- **Scope creep into parent U8/U9:** root workspace gates仍可能因Vue legacy consumers失败。本计划记录React-specific gates，不修改Vue或提前创建shared parity fixture/docs。

### Alternatives Considered

- **Controller直接持有CommandManager并自己组合session：拒绝。** 与父 U5 facade handoff冲突，并复制selection hints、clipboard与hotkey mapping。
- **保留`applyDocument(historyPolicy)`兼容层：拒绝。** user import与host reset语义继续含混，违反父breaking cutover和negative public API gate。
- **每个draft hook继续独立处理Escape/blur：拒绝。** 无法跨Stage、selection、document/reset/unmount共享terminal latch，也难以证明late event为零。
- **每次color input直接execute，再依赖merge：拒绝。** preview会污染document revision/event，merge也不能把多个document events变成一个intent。
- **把preview document写入Controller可写副本：拒绝。** 容易成为第二canonical document并泄露给export/connector；typed projection只服务Stage。
- **继续从history length/timestamp推断Stage sync：拒绝。** 父 U5已移除history shape，且capability变化、undo/redo和equal reset无法由heuristic可靠区分。
- **让connector依赖Controller `revision`：拒绝。** selection、materials、binding values和preview会造成无意义restart。

### Traceability Matrix

| Contract | Primary units | Evidence |
| --- | --- | --- |
| R1-R5, F1, AE3/AE12 | 本计划 U1 | Controller snapshot/event/external-store tests |
| R6 | 本计划 U1/U3/U4/U8 | External-store、Stage slot、window listener和connector Strict Mode lifecycle tests |
| R7-R9, F1/F4, AE4-AE6 | 本计划 U2 | Command catalog/import/reset tests和negative API assertions |
| R10-R12, F2, AE1-AE2/AE4 | 本计划 U3 | CanvasHost Stage bridge tests |
| R17-R18, F5/F7, AE7/AE11 | 本计划 U4 | Shell/hotkey/public API/playground tests |
| R13-R16, F3, AE8-AE9 | 本计划 U5 | Coordinator state-machine和projection tests |
| R13-R16, AE8-AE9 | 本计划 U6/U7 | Panel behavior/control lifecycle tests |
| R19-R20, F6, AE10 | 本计划 U8 | Dataset UI/polling cleanup tests |
| R21-R23 | 本计划 U1/U3/U4/U8 | readonly/static boundaries、package/playground gates和React-only browser smoke |

## Implementation Units

### U1. Replace the Legacy Controller with a Facade-Backed External Store

**Goal:** 建立一个只持有 `HeadlessEditor` 的 React Controller，并先锁定 readonly coherent snapshot、revision split、event buffering 与 listener lifecycle。

**Requirements:** R1-R6、R21；F1；AE3、AE12。

**Dependencies:** 父 U5、父 U6 已完成。

**Files:**

- Modify `packages/editor-react/src/controller/editorController.ts`.
- Modify `packages/editor-react/src/controller/editorControllerContext.tsx`.
- Modify `packages/editor-react/src/hooks/useEditorController.ts`.
- Modify `packages/editor-react/src/__tests__/editor-controller.test.ts`.
- Modify `packages/editor-react/src/__tests__/editor-controller-hooks.test.tsx`.
- Create `packages/editor-react/src/__tests__/editor-controller-notifications.test.ts`.

**Approach:**

- 在Controller construction时调用一次 `createHeadlessEditor()`；把旧 `initialHeadlessState` 输入迁移为明确的 `initialSession`，materials归入 facade session，mode/binding values仍由React view state持有并clone/freeze。
- 用 `HeadlessEditorSnapshot` 作为canonical source，构建稳定缓存的 `EditorControllerSnapshot`：`revision`、`documentRevision`、readonly `document/session/capabilities`、mode/binding values、selected nodes/material和初始无preview的Stage projection。
- 删除 `createHeadlessState`、`selectHeadlessCapabilities`、`runWriteIntent`、manual cache invalidation散点和所有history字段读取。
- 同时订阅facade document/snapshot channels：document channel只缓存event；snapshot channel读取facade最新snapshot、增加一次Controller revision、重建cache，然后依次隔离调用Controller document listeners与snapshot listeners。
- normalized same-value mode/binding value写入不notify；facade session same-value行为直接沿用facade boolean result。listener iteration使用snapshot，支持unsubscribe/self-unsubscribe且单个throw不阻断后续listener。
- `useEditorSnapshot()`继续以同一 `getSnapshot` 作为client/server snapshot；Provider/controller identity变化由React effect正确unsubscribe/resubscribe。

**Test scenarios:**

1. Controller只创建一个facade；初始revision/documentRevision为0，初始construction无event，`getSnapshot()`连续调用同一reference。
2. 一个changed command即使同时改变document、capabilities和selection，也只产生一个Controller snapshot notification，listener读取到新documentRevision。
3. Facade document event先暂存后转发；document listener中的`getSnapshot()`与event document/revision一致，随后React listener读取同一cache。
4. failed/no-op facade mutation没有document event或snapshot notification；same mode/binding values/session update也不notify。
5. selection、tool、snapping、materials、copy、mode和binding values只改变view revision；document revision/export/event保持不变。
6. unsubscribe/self-unsubscribe/throwing listener不破坏其他listeners、committed snapshot或后续transition；reentrant mutation返回core structured failure。
7. React Strict Mode下Provider/hook mount-cleanup-remount不复制subscription，未变化snapshot不会触发无限render。
8. snapshot/document/session/selected projections为deep-readonly且不能通过nested mutation改变facade export或undo baseline。

**Verification:** Controller tests证明一个facade、stable snapshot、一次transition一次notification、document/view revision分离和event/snapshot coherent ordering；production不再引用legacy writable state/history。

### U2. Migrate the Complete Controller Action and Document Lifecycle Catalog

**Goal:** 将所有persistent action改为shared Command或facade navigation/reset，并把user import、host reset、typed results与selection hint ownership切换为新public contract。

**Requirements:** R7-R9、R12、R16、R22；F1、F4；AE4-AE6。

**Dependencies:** 本计划 U1。

**Files:**

- Modify `packages/editor-react/src/controller/editorController.ts`.
- Modify `packages/editor-react/src/components/EditorToolbar.tsx`.
- Modify `packages/editor-react/src/index.ts`.
- Modify `packages/editor-react/src/__tests__/editor-controller.test.ts`.
- Create `packages/editor-react/src/__tests__/editor-controller-command-catalog.test.ts`.
- Modify `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`.
- Modify `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`.

**Approach:**

- 按Command Coverage Map逐项替换action；selection-driven geometry/layer/delete/nudge/visibility在adapter入口复制当前canonical selected IDs，match-size/add-node等需要materials或source object的command在creation时传readonly frozen payload。
- `patchNodesVisual`拆成move、transform、appearance明确ports；保留面板友好action names时也必须由唯一command factory实现，不保留generic raw patch fallback。
- persistent actions返回core result。add node/binding/rule/dataset/pipe/duplicate/paste的UI从`status === "changed"`的typed output读取ID；selection hint完全由facade协调。
- copy、paste、undo、redo、selection、tool、snapping、materials和hotkey action调用facade现有methods；删除checkpoint/clearHistory actions。
- 增加明确 `importDocument(document)`，只execute `createReplaceDocumentCommand()`；增加 `resetDocument(document, options)`，先触发registered preview cancellation，再调用facade lifecycle reset。`exportDocument()`继续返回detached mutable clone供下载/host使用。
- 在Controller lifecycle内定义package-private、可替换的Stage cancel slot；`resetDocument()`、selection/tool/mode context mutation和后续control coordinator调用统一的cancel orchestration。此unit只建立slot及幂等set/clear/call语义，U3再由CanvasHost注册真实Stage callback。
- Toolbar保持file picker/read/parse/confirm为外部流程；只有valid confirmed document调用 `importDocument()`。根据changed/no-op/failed result显示既有bounded feedback，不catch后重试。
- Root exports移除old policy/meta，导出core `DocumentChangeEvent`引用所需的Controller types；negative tests检查removed runtime/type/source symbols和legacy imports。

**Test scenarios:**

1. 每个action family至少覆盖changed、missing-target no-op或invalid failed，以及execute->undo->redo equality；一个changed action对应一个history entry/revision/event。
2. selected-target action在creation前冻结IDs；同步或随后selection变化不重定向command。
3. add node/pipe/paste只由facade selection hint更新selection且Controller只notify一次；undo不恢复历史selection。
4. failed/no-op不清redo、不应用hint、不发event、不产生多余view notification。
5. copy只改变session；paste使用facade clipboard count并返回typed new IDs；delete/visibility/nudge使用explicit targets。
6. valid user import为一个replace command且可undo；equal import no-op；file cancel/read/parse/confirm cancel均未调用Controller mutation。
7. host reset先调用preview cancellation，再清history/merge；changed reset发一个lifecycle event，equal reset只按facade contract更新capability snapshot。
8. Stage cancel slot在尚未注册、注册、替换、清除和重复清除时均幂等；reset/context mutation只调用当前slot一次且不保存Stage handle。
9. React root runtime/type declarations中不存在old policy/meta/apply/headless state symbols，production无raw mutator import。

**Verification:** Controller action catalog可从每个persistent UI intent追踪到一个public command/facade port；import/reset和selection hint边界满足父契约且negative API gate通过。

### U3. Rebuild CanvasHost and Stage Sync Around Completed Intents

**Goal:** 让CanvasHost消费U6 Stage lifecycle，把每个completed payload翻译成一个Command，并以readonly canonical/projection和detached clone完成可靠Stage同步与失败恢复。

**Requirements:** R6、R8、R10-R12、R21；F2；AE1-AE2、AE4-AE5、AE12。

**Dependencies:** 本计划 U1、本计划 U2、父 U6。

**Files:**

- Modify `packages/editor-react/src/CanvasHost.tsx`.
- Modify `packages/editor-react/src/utils/stageSync.ts`.
- Modify `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`.
- Create `packages/editor-react/src/__tests__/stage-sync-readonly-boundary.test.ts`.

**Approach:**

- 删除legacy `DocumentStamp`和history-derived change detection；`StageSyncAppliedState`记录mode/tool、documentRevision、stageProjectionRevision、readonly source references和已detach的applied identity。
- `stageSync`从snapshot `document/session`读取canvas、nodes、snapping、selection和materials；只有对应source变化才clone并调用Stage setter。`documentRevision`变化或active projection变化驱动`setNodes/setCanvasConfig`，binding values和theme/messages保持独立更新。
- CanvasHost mount后写入U2定义的单一Stage cancel slot；cleanup顺序为调用current slot、清除同一registration、notify null，再destroy。Stage handle replacement和Strict Mode replay不留stale callback，也不引入通用participant set。
- `onNodesVisualPatch`检查patch keys：全部限于`x/y`映射move，否则只允许transform field set并映射transform；unexpected field返回failed path/开发断言，不能降级raw patch。
- text、pipe draw、pipe edit分别调用text/add-pipe/update-pipe command action。material drop使用add-node changed output；删除add node/pipe后的手工selection。
- terminal action result为changed时等待facade snapshot sync；no-op/failed时立刻从`controller.getSnapshot()`调用sync helper的explicit `forceCanvas`/`forceNodes` target，绕过source/revision equality、clone并重新调用对应Stage setter，成功后重建`StageSyncAppliedState`。该resync不增加revision、不retry、不提示selection。
- selection/tool callback保持session-only并遵守edit mode；context mutation由Controller先调用current Stage cancel slot。

**Test scenarios:**

1. StageHandle mocks补required `cancelActivePreview`；mount初次sync、resize和unmount严格执行register/cancel/destroy cleanup。
2. 多次Stage preview不进入CanvasHost callback；drag final `x/y` payload只execute一个move command，多target为一个history entry。
3. resize/rotate/scale final payload只execute一个transform command；text、pipe draw/edit各一次一个对应command。
4. Stage cancel/public cancel零command；late terminal在U6 latch后不能调用Controller。
5. failed/no-op terminal只execute一次并以force target强制canonical Stage resync；即使document/projection revision和source reference完全不变也必须调用对应setter、更新applied state，event/selection hint为零且redo保持。
6. add pipe与material drop changed后selection由facade hint完成；CanvasHost不调用第二次selection action。
7. mode/selection/tool/document reset在facade mutation前调用Stage cancel；same-value context no-op不重复cancel或sync。
8. `documentRevision`不变的binding values/theme change不setNodes；selection/control projection按各自setter最小更新。
9. Stage对传入canvas/nodes/materials执行nested mutation不能改变Controller snapshot/export/history；下一次canonical sync恢复正确值。
10. completed callback中同步Controller notification和`setNodes()`后，CanvasHost没有callback-return后的old projection write。

**Verification:** CanvasHost tests证明preview零写、terminal一command、cancel零command、rejection canonical recovery、hint ownership和readonly clone boundary，且不再读取history或raw state。

### U4. Cut Over Shell, Hotkeys, Public API, and Playground Consumers

**Goal:** 完成React shell的owned/external controller生命周期、core hotkey window port、判别式document callback和所有编译消费端breaking迁移。

**Requirements:** R6、R9、R17-R18、R22；F4-F5、F7；AE6-AE7、AE11。

**Dependencies:** 本计划 U1、本计划 U2；可与本计划 U3后半并行。

**Files:**

- Modify `packages/editor-react/src/ReactEditorShell.tsx`.
- Modify `packages/editor-react/src/controller/editorControllerContext.tsx`.
- Modify `packages/editor-react/src/hooks/useEditorHotkeys.ts`.
- Modify `packages/editor-react/src/components/EditorToolbar.tsx`.
- Modify `packages/editor-react/src/index.ts`.
- Modify `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`.
- Modify `packages/editor-react/src/__tests__/editor-controller-hooks.test.tsx`.
- Modify `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`.
- Modify `apps/react-playground/src/App.tsx`.
- Modify `apps/react-playground/src/__tests__/app-host-wiring.test.tsx`.

**Approach:**

- `ReactEditorShellProps`将`initialHeadlessState`替换为`initialSession`，`onDocumentChange`替换为 `(event: DocumentChangeEvent) => void`；`initialDocument`只初始化owned controller。
- owned controller只在首次render创建。单独effect对当前owned/external controller调用mode/materials/binding values ports；controller prop切换时不复用old subscriptions或reset新controller。
- Shell用effect订阅 `controller.subscribeDocumentChanges()`，callback ref始终指向最新prop；不把callback只注入owned controller constructor，从而修复external controller漏报。
- `useEditorHotkeys`在effect内创建core `createWindowHotkeysController()`，live getters读取controller ref的最新snapshot/mode与enabled prop，dispatch直接调用facade-backed controller hotkey port；effect只随explicit window identity重建。
- Toolbar导入调用U2 `importDocument()`，undo/redo/copy/paste/delete调用新result-aware actions；保留view/PNG/file副作用在Manager外。
- 更新root runtime/type exports，移除旧policy/meta；playground状态从core event的document/command/lifecycle fields生成source标签，host wiring mock采用新callback。

**Test scenarios:**

1. Owned controller在Strict Mode或callback prop变化时只创建一次；controlled mode/materials/binding values的same-value update不notify。
2. External controller changed/undo/reset均触发Shell host callback；callback prop替换后只调用新handler，controller prop切换/unmount正确cleanup。
3. Core window hotkey controller只start一次/stop一次，读取live enabled/mode/capabilities；editable/text selection/native guards保持。
4. copy只改变session；paste/delete/nudge/visibility/undo/redo通过facade action mapping，React hook无switch/resolver duplication。
5. Toolbar file cancel/read/parse/confirm cancel零mutation；valid import一次replace command，failed/no-op显示有界feedback且不重试。
6. Public runtime/type/source不存在legacy policy/meta/apply/initialHeadlessState/headlessState；new event与readonly Controller types从package root可用。
7. Playground接收command/lifecycle events并更新document status；reset sample的remount/host scenario继续工作，不依赖旧meta。
8. React playground host wiring tests在新callback shape下覆盖mode/layout/materials/binding values/hotkey props。
9. Toolbar与drawer commands有稳定accessible name/label；disabled/readOnly使用原生语义，纯键盘操作、Escape取消后的focus保持和drawer关闭后的trigger focus return不因迁移退化。

**Verification:** React shell对owned/external controller行为一致，hotkeys为thin core wrapper，public API与playground完全切换且无兼容alias。

### U5. Establish the Shared Control Draft and Stage Projection Lifecycle

**Goal:** 提供所有persistent React controls共享的single-active-session、typed Stage projection、terminal latch和cross-context cancellation基础。

**Requirements:** R4、R12-R16、R21；F3；AE3-AE4、AE8-AE9。

**Dependencies:** 本计划 U1、本计划 U3。

**Files:**

- Create `packages/editor-react/src/controller/controlDraftCoordinator.ts`.
- Create `packages/editor-react/src/hooks/useControlDraftSession.ts`.
- Modify `packages/editor-react/src/controller/editorController.ts`.
- Modify `packages/editor-react/src/controller/editorControllerContext.tsx`.
- Modify `packages/editor-react/src/utils/stageSync.ts`.
- Create `packages/editor-react/src/__tests__/control-draft-lifecycle.test.tsx`.
- Create `packages/editor-react/src/__tests__/controller-stage-projection.test.ts`.

**Approach:**

- 定义package-private coordinator port：begin返回generation token；preview只接受discriminated projection descriptor；settle/commit/cancel按token幂等。Coordinator复用U2的current Stage cancel slot进行cross-context cancel，不定义callback set或第二套CanvasHost registration。
- 一个新begin先结算/取消旧active session；token绑定target key、field key、baseline document revision和restore strategy。所有terminal第一步原子关闭active token，外部command/event回来后不能再次settle。
- Controller snapshot增加readonly `stageProjection`和独立 `stageProjectionRevision`。无active preview时projection指向canonical canvas/nodes语义；active时只clone受影响branch并deep-freeze，export/connector仍读取`document`。
- projection descriptor至少覆盖canvas background/grid color、node appearance、pipe style、data binding relative visual和runtime visual rule case color；拒绝unknown target/missing target并取消session。
- Controller context change分类：selection/tool/mode/editability/document navigation/import/reset/unmount先cancel control + registered Stage participants；自身commit先mark settled，changed document event只刷新canonical draft，不重复cancel。
- `useControlDraftSession`把React input handlers归一为begin/input/commit/Escape，保存display draft但不保存SyntheticEvent。对于color input使用DOM ref/native-event adapter：native `input`只preview，native `change`、blur和明确keyboard completion竞争first terminal；不得把React synthetic `onChange`直接当terminal。late blur/change/key up按closed token no-op；invalid parse和failed/no-op走canonical restore callback。
- 测试工具提供mouse、touch/pointerType、keyboard和programmatic native color terminal组合，不在production增加test-only bypass。

**Test scenarios:**

1. Coordinator同一时刻只有一个active token；begin B取消A并恢复A，A的late blur/change无法commit B或自己。
2. 多次preview只增加view/stage projection revision，document revision/event/export/history/connector input不变。
3. change->blur、keyup->change、release->blur等terminal序列只有首个执行commit；commit调用外部action前token已closed。
4. Escape、pointercancel、selection/target/mode/document/reset/unmount分别取消、恢复canonical projection并使late terminal no-op。
5. 自身changed commit的同步document event不会把settled session当作external cancel；只产生facade一次notification。
6. failed/no-op commit清projection并恢复latest canonical，execute调用一次、selection hint/event为零。
7. projection只clone受影响branch；missing/deleted target采用incoming canonical discard，不恢复stale baseline。
8. snapshot/projection被consumer或Stage尝试修改不能改变facade document；unknown descriptor不开放arbitrary callback/mutator。
9. Strict Mode effect replay和Provider/controller change正确set/clear native color listeners与单一Stage cancel slot，无stale callback。
10. Touch color input与touch Stage gesture覆盖native input->change单commit、pointercancel/lost pointer capture零commit和取消后的late change/pointerup no-op。

**Verification:** Pure coordinator和React hook tests证明single active session、first terminal wins、complete cancellation matrix和preview isolation；Stage projection是readonly派生值而非第二canonical document。

### U6. Migrate Canvas, Geometry, Appearance, and Pipe Controls

**Goal:** 将Canvas、node geometry/appearance和pipe style controls接入U5 lifecycle，并确保discrete、typed与color controls分别遵守立即提交、blur/Enter和preview-then-commit。

**Requirements:** R12-R16、R21；F3；AE4、AE8-AE9。

**Dependencies:** 本计划 U2、本计划 U5。

**Files:**

- Modify `packages/editor-react/src/components/panels/CanvasSettingsPanel.tsx`.
- Modify `packages/editor-react/src/components/panels/NodePropertiesPanel.tsx`.
- Modify `packages/editor-react/src/components/panels/node/NodeGeometryPanel.tsx`.
- Modify `packages/editor-react/src/components/panels/node/NodeAppearancePanel.tsx`.
- Modify `packages/editor-react/src/components/panels/node/PipeStylePanel.tsx`.
- Modify `packages/editor-react/src/hooks/useGeometryDraft.ts`.
- Modify `packages/editor-react/src/hooks/usePipeStyleDraft.ts`.
- Modify `packages/editor-react/src/__tests__/panel-drafts.test.ts`.
- Modify `packages/editor-react/src/__tests__/panels-behavior.test.tsx`.
- Create `packages/editor-react/src/__tests__/panel-control-lifecycle.test.tsx`.

**Approach:**

- Canvas size/grid number、geometry、opacity/stroke width、pipe flow/speed使用shared typed draft；Enter通过同一commit terminal结算而不是依赖额外blur，Escape只cancel一次。
- Geometry terminal从latest canonical node组装field patch，保持现有render-type keep-ratio规则；x/y使用move command，width/height/rotation使用transform command。
- Canvas background/grid、node fill/stroke和pipe stroke color通过native adapter使`input`只更新local value与typed Stage projection；native `change`、release、keyboard keyup和blur共享first-terminal latch并提交一个command，React synthetic `onChange`不直接作为terminal。
- Canvas size mode/grid enabled、node visible/border等checkbox/select以及pipe dashed/rounded/arrows/flow enabled/speed mode立即提交single field；不得把flow或appearance其他dirty values一起序列化。
- target/material render type/selection/mode/document变化调用coordinator canonical discard；invalid number、missing node、failed/no-op result恢复latest canonical draft和Stage projection。
- 保持readonly UI disabled/read-only语义、现有i18n与layout；不新增slider或改变控件类型。

**Test scenarios:**

1. 每个discrete checkbox/select一次interaction只产生一个field-scoped command；同值no-op无event。
2. Canvas/geometry/appearance/pipe text-number draft在blur或Enter提交一次；Enter后的blur为no-op，Escape后的blur为no-op。
3. width/height keep-ratio terminal产生一个atomic transform command；invalid/negative normalization遵循core result并恢复canonical。
4. 每个color family的mouse/touch/keyboard/programmatic native input序列只更新control与Stage；document/export/history/event不变，首个native change/blur/keyboard terminal产生一个command。
5. selection、target、mode、material render type、external document/reset和unmount取消dirty draft/projection，late terminal零command。
6. failed/no-op appearance/pipe/canvas command恢复canonical visible value和Stage，无retry/hint/event。
7. immediate control不会把同panel另一个dirty text/number/color field打包进command；document change后stale draft不覆盖新canonical。
8. readonly/display模式所有handlers保持no-op，切换到readonly前先cancel active preview。
9. Input label/accessible name、原生disabled/readOnly和键盘focus顺序保持现有语义；Enter/Escape terminal后focus不丢失且不会额外提交。

**Verification:** Panel tests以真实React事件序列证明三类control semantics、field isolation、color Stage preview、完整cancel matrix与canonical failure recovery。

### U7. Migrate Device, Data Binding, and Runtime Rule Controls

**Goal:** 将business/device、data binding和runtime visual rule hooks从whole-object/local terminal逻辑迁移到shared coordinator与field-scoped commands，覆盖nested color projection和target deletion。

**Requirements:** R12-R16、R21；F3；AE4、AE8-AE9。

**Dependencies:** 本计划 U2、本计划 U5、本计划 U6。

**Files:**

- Modify `packages/editor-react/src/hooks/useDeviceDraft.ts`.
- Modify `packages/editor-react/src/hooks/useDataBindingDrafts.ts`.
- Modify `packages/editor-react/src/hooks/useRuntimeRuleDrafts.ts`.
- Modify `packages/editor-react/src/components/panels/node/DeviceBindingForm.tsx`.
- Modify `packages/editor-react/src/components/panels/node/DataBindingsPanel.tsx`.
- Modify `packages/editor-react/src/components/panels/node/DataBindingCard.tsx`.
- Modify `packages/editor-react/src/components/panels/node/NodeBusinessPanel.tsx`.
- Modify `packages/editor-react/src/components/panels/node/NodeRuntimeRulesPanel.tsx`.
- Modify `packages/editor-react/src/__tests__/panel-drafts.test.ts`.
- Modify `packages/editor-react/src/__tests__/panels-behavior.test.tsx`.
- Modify `packages/editor-react/src/__tests__/panel-control-lifecycle.test.tsx`.

**Approach:**

- Device ID/name terminal重新读取canonical node，只将edited field与canonical sibling组成device command input，避免另一个dirty field覆盖external update。
- Binding/rule add/remove使用typed changed output；selection/expanded local UI仅在changed后调整。patch terminal以node ID + binding/rule ID定位latest canonical target，再应用单字段或该case最小patch。
- Binding/rule checkbox/select立即提交；text/number blur/Enter提交；binding relative fill与rule fill/stroke case color通过nested projected node在Stage预览，terminal一次update command。
- Add/remove target、selection/node type/editability/document change取消对应active session；target已删除时采用canonical discard，绝不重新插入baseline object。
- 修复readonly inference使map/find callback参数来自deep-readonly schema type，不用`any`或mutable cast。
- 保持当前rule normalization、enum/threshold parsing、binding alignment与visual defaults；这些domain规则不迁到coordinator。

**Test scenarios:**

1. Device两个字段独立提交；一个dirty时canonical sibling变化不会被old draft覆盖，Escape/selection change恢复latest values。
2. Binding/rule add changed output提供ID；failed/no-op不改变expanded/selected local UI或selection hint。
3. Binding/rule discrete field立即一个command，其他dirty field不被提交；missing binding/rule no-op后draft清理。
4. Text/number case与binding fields blur/Enter一次commit，invalid value按现有normalization或canonical restore，无double blur commit。
5. Binding/rule color input多次只更新Stage projection；terminal一个update command，Escape/context change零command并恢复runtime rendering。
6. Active target被remove、undo、import/reset或node type change时采用canonical discard；late event不能复活binding/rule。
7. Display/readonly mode transition先cancel session；所有disabled handlers无persistent action。
8. Strict TypeScript readonly consumers通过，无`any`、mutable assertion或nested canonical write。

**Verification:** Device/binding/rule tests覆盖field-scoped commit、nested color projection、target lifecycle与readonly boundary，不再由各hook独立实现冲突的terminal状态机。

### U8. Migrate Dataset Drafts, Connector Reconciliation, and Close React Gates

**Goal:** 完成runtime dataset UI/control lifecycle和connector canonical dependency迁移，并执行React package/playground的自动化与真实浏览器收尾。

**Requirements:** R6、R13-R16、R19-R20、R22-R23；F3、F6；AE4、AE9-AE10。

**Dependencies:** 本计划 U4-U7。

**Files:**

- Modify `packages/editor-react/src/hooks/useRuntimeDatasetDrafts.ts`.
- Modify `packages/editor-react/src/hooks/useRuntimeDatasetPolling.ts`.
- Modify `packages/editor-react/src/hooks/useRuntimeDatasetTestSession.ts`.
- Modify `packages/editor-react/src/components/datasets/DataSourcesDrawer.tsx`.
- Modify `packages/editor-react/src/components/datasets/DatasetList.tsx`.
- Modify `packages/editor-react/src/components/datasets/DatasetRequestForm.tsx`.
- Modify `packages/editor-react/src/components/datasets/DatasetMappingForm.tsx`.
- Modify `packages/editor-react/src/components/datasets/DatasetTestPreview.tsx` only if readonly/result props require it.
- Modify `packages/editor-react/src/ReactEditorShell.tsx`.
- Modify `packages/editor-react/src/__tests__/runtime-datasets-ui.test.tsx`.
- Create `packages/editor-react/src/__tests__/runtime-dataset-draft-lifecycle.test.tsx`.
- Create `packages/editor-react/src/__tests__/runtime-dataset-polling-lifecycle.test.tsx`.
- Modify `apps/react-playground/src/__tests__/app-host-wiring.test.tsx`.

**Approach:**

- Dataset text/number/body/entry drafts接入shared coordinator；terminal只重建当前dataset的edited field/entry against latest canonical dataset，不再在任意blur提交整份stale draft。
- enabled、method、mapping mode、include required keys和entry enabled立即field-scoped command；add/remove/duplicate/reorder/entry CRUD每个button一个command，并只在changed output后更新local selected dataset。
- Dataset switch、remove、mode/editability、document revision、undo/redo、import/reset和drawer unmount取消active dataset draft。External canonical update重建draft map但保留仍有效的selected dataset ID。
- `documentRevision`只触发一次canonical connector input重算。由于当前`collectRequiredBindingKeys()`与connector接受mutable schema inputs，Shell在该revision上获取一份detached export并从中同时派生datasets与required keys；不得cast readonly snapshot或把detached对象写回Controller。
- Connector start/stop effect只依赖enabled dataset configuration、required keys、variables和fetch options的stable semantic signatures，不直接依赖documentRevision、view revision或control draft。Required keys先dedupe/sort，variable object按key稳定序列化；enabled dataset顺序因冲突优先级保留，disabled dataset编辑不进入active signature。无关persistent command可重算相同signature但不得cleanup/restart。
- Connector cleanup old instance再start new instance；undo/redo与reset走同一路径。request result/conflict/error和test session继续只更新React local state/binding values，不调用persistent action。
- 完成static negative scan、React/full tests、package/playground typecheck/build与React-only browser smoke；只记录父 U8仍待处理的Vue errors，不修改Vue。本unit证据不替代父 U9的跨框架browser parity。

**Test scenarios:**

1. Dataset discrete fields一次一个command且不提交其他dirty fields；text/number/body/entry字段blur/Enter一次commit，Escape/late blur零commit。
2. Dataset switch/remove/undo/redo/import/reset/mode/unmount取消dirty draft并从latest canonical重建；removed target不被baseline复活。
3. add/duplicate changed output选择新dataset；failed/no-op不移动selection或重建不存在的ID。remove/reorder/entry CRUD各一个history entry。
4. Control preview、selection、materials、binding values等view-only changes不stop/start connector；node move、canvas color、disabled dataset编辑和required-key顺序变化等不改变有效semantic inputs的persistent command也不restart。
5. Dataset或required-key相关changed commit、undo、redo和host reset各自cleanup一次old connector并用current semantic config start一次；Strict Mode无双active connector。
6. Connector request/result/conflict/error/test variable只更新runtime state；document revision/event/history不变。
7. Polling结果与base binding values合并不形成feedback loop或connector restart；required keys只随canonical document改变。
8. React package与playground所有public consumer不含legacy symbols，focused/full gates通过；browser smoke覆盖command、Stage cancel、color cancel/import undo与dataset undo/redo。
9. Data Sources drawer可从trigger纯键盘打开并完成主要字段编辑；关闭后focus返回trigger，disabled/readOnly fields保留原生状态和可访问标签。

**Verification:** Dataset tests证明draft lifecycle与connector canonical reconciliation；全部React-specific automated/browser gates通过，剩余workspace缺口只属于父 U8/U9。

## Verification Contract

### Baseline Note

- 计划调研时 `pnpm --filter @ek-aiot/2d-editor-react typecheck` 在Node 20环境失败：主要为父 U5已删除legacy exports、父 U6新增required `cancelActivePreview` mocks、readonly callback inference；这些是本计划 U1-U8的已知迁移输入。
- 实施验证必须使用Node `>=22`。不得以当前baseline failures跳过任何React-specific gate，也不得把待父 U8的Vue failures算作父 U7 regression。

### Focused Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| Controller core | `pnpm --filter @ek-aiot/2d-editor-react test -- src/__tests__/editor-controller.test.ts src/__tests__/editor-controller-notifications.test.ts src/__tests__/editor-controller-command-catalog.test.ts` | Facade ownership、snapshot/event exactness、action catalog、import/reset。 |
| React external store | `pnpm --filter @ek-aiot/2d-editor-react test -- src/__tests__/editor-controller-hooks.test.tsx` | `useSyncExternalStore` identity、Provider lifecycle和Strict Mode cleanup。 |
| Canvas bridge | `pnpm --filter @ek-aiot/2d-editor-react test -- src/__tests__/canvas-host-stage-bridge.test.tsx src/__tests__/stage-sync-readonly-boundary.test.ts` | completed intent mapping、cancel/rejection recovery、clone boundary。 |
| Shell/hotkeys/import | `pnpm --filter @ek-aiot/2d-editor-react test -- src/__tests__/toolbar-hotkeys-export.test.tsx src/__tests__/editor-react-public-api.test.ts` | core hotkey wrapper、owned/external shell、breaking public API、file boundaries。 |
| Control lifecycle | `pnpm --filter @ek-aiot/2d-editor-react test -- src/__tests__/control-draft-lifecycle.test.tsx src/__tests__/controller-stage-projection.test.ts src/__tests__/panel-control-lifecycle.test.tsx` | state machine、Stage projection、terminal/cancel matrix。 |
| Existing panels | `pnpm --filter @ek-aiot/2d-editor-react test -- src/__tests__/panel-drafts.test.ts src/__tests__/panels-behavior.test.tsx` | Domain parsing与所有panel command/draft behavior。 |
| Runtime datasets | `pnpm --filter @ek-aiot/2d-editor-react test -- src/__tests__/runtime-datasets-ui.test.tsx src/__tests__/runtime-dataset-draft-lifecycle.test.tsx src/__tests__/runtime-dataset-polling-lifecycle.test.tsx` | Dataset control、connector cleanup与undo/redo reconciliation。 |
| Playground host | `pnpm --filter react-playground test -- src/__tests__/app-host-wiring.test.tsx` | New event/public API consumer wiring。 |

### Package and Build Gates

| Gate | Command | Exit condition |
| --- | --- | --- |
| React full tests | `pnpm --filter @ek-aiot/2d-editor-react test` | 所有React package tests通过，无leaked timers/listeners/act warnings。 |
| React typecheck | `pnpm --filter @ek-aiot/2d-editor-react typecheck` | Strict readonly/public result types通过，无`any`/legacy export errors。 |
| React build | `pnpm --filter @ek-aiot/2d-editor-react build` | ESM/declarations/style产物生成，core/React/Konva保持external。 |
| Playground tests | `pnpm --filter react-playground test` | Host/sample/dependency tests通过。 |
| Playground typecheck | `pnpm --filter react-playground typecheck` | Breaking callback/export consumer全部更新。 |
| Playground build | `pnpm --filter react-playground build` | Vite production build成功。 |
| Core regression | `pnpm --filter @ek-aiot/2d-editor-core test` | 父 U5/U6 facade/Stage contracts未被React迁移破坏。 |
| Lint | `pnpm lint` | 必须运行全仓ESLint；本计划touched files零error。若只剩已精确记录的父 U8 baseline error，本计划可完成，但不得声称全仓lint green。 |
| Format | `pnpm format:check` | 新计划外的本计划implementation files和tests均符合Prettier。 |

### Static Boundary Gate

- `packages/editor-react/src`与`apps/react-playground/src`中不得出现 `createHeadlessState`、`HeadlessState`、`applyHeadlessDocument`、`checkpointHistory`、`clearHistory`、`undoHistory`、`redoHistory` 或raw persistent mutator imports。
- React public/production中不得出现 `ApplyDocumentHistoryPolicy`、`EditorDocumentChangeMeta`、`applyDocument`、`initialHeadlessState` 或snapshot `.headlessState`。
- `useEditorHotkeys.ts`不得调用 `resolveHeadlessHotkey`或实现action switch；必须只组合 `createWindowHotkeysController` + live getters + facade dispatch。
- `stageSync.ts`不得读取history length/timestamp；CanvasHost不得在add node/add pipe/paste后手工调用selection。
- Control preview descriptor不得包含function/DOM/Stage/Konva/object mutator，不得被 `exportDocument()`、required-key calculation或dataset connector读取。
- 本计划diff不得修改 `packages/editor-core/src/`、`packages/editor/src/`、Vue playground或architecture/integration docs；确需上游修订时触发Goal Capsule stop condition。

### Behavioral Browser Gate

这是本计划的React-only、diff-scoped browser smoke，不替代父 U9的React/Vue cross-framework closure。在Node `>=22`下运行 `pnpm dev:react`，使用真实browser自动化完成以下主链路，并在`390x844`、`640x900`、`641x900`和`1280x900`固定视口保留截图；`640/641`必须覆盖`style.css`的真实断点两侧：

1. 使用mouse和`pointerType=touch`分别drag/resize一个node：移动过程中host document status不变，terminal只增加一次；Escape、`pointercancel`和lost pointer capture分别取消另一gesture，status不变、render恢复且late `pointerup`不提交。
2. 使用mouse/touch、keyboard和programmatic native events修改node/canvas/pipe color：native `input`期间Canvas预览、exported document/status不变；native `change`、blur或keyboard terminal中最先到达者只增加一次；Escape后颜色和Canvas恢复，late `change`/blur不再提交。
3. 编辑geometry/device/binding/rule/dataset text-number字段：Enter与blur各验证一次单commit，Escape与selection/mode切换验证cancel。
4. Paste后新node被选中，undo移除且不恢复旧selection；redo恢复document。
5. JSON import成功后可undo；取消picker或导入invalid JSON无document change。
6. Display模式dataset connector使用当前配置；编辑dataset后切换配置，undo/redo可观察connector cleanup/restart且runtime result不增加history。
7. 纯键盘操作toolbar、panel和Data Sources drawer：可访问名称/label存在，原生disabled/readOnly正确，Enter/Escape不丢失focus；关闭drawer后focus返回trigger。
8. 在四个固定视口检查toolbar、sidebar、drawer、input labels和buttons没有overflow/overlap，最长文案不遮挡相邻控件，Canvas仍可操作。

### Contract Audit

- 对Command Coverage Map逐行从UI caller追踪到shared factory/facade port，并确认每个persistent path只有一个execute/navigation/reset call。
- 对Control Classification Matrix逐行记录对应test；现有每个persistent color input必须有preview/terminal/cancel evidence，每个text/number与discrete control必须有正确owner。
- 对Notification and Recovery Matrix逐行证明event、Controller notification、selection与recovery结果；不得只靠最终document equality推断调用次数。
- 记录父 U8/U9 handoff：React snapshot/public event/control coordinator语义可供Vue parity参考，但不要求Vue复用React code。

## Definition of Done

### Global Completion

- 本计划 U1-U8全部完成，React Controller只私有组合一个`HeadlessEditor`；Manager仍是document/history/revision/event唯一权威，React没有writable canonical副本或manual history。
- React snapshot为deep-readonly stable external-store value，document/view revisions分离；changed、no-op、failed、session和listener ordering满足Notification Matrix。
- 全部persistent Controller/Canvas/panel/dataset entry points使用shared Commands或facade navigation/reset，target/payload显式且results不被`void`吞掉。
- Stage preview/cancel/completed协议与父 U6一致；host context/reset/unmount先public cancel，terminal一Command，failed/no-op canonical resync且无retry/manual hint。
- 所有persistent controls按完整inventory归类；single active session、baseline、generation latch、first terminal、field isolation和cancel matrix均有focused evidence。
- Control Stage projection只服务render且readonly/detached；export、connector、required keys、document events和history永远观察canonical document。
- Hotkey hook只组合core window controller和facade dispatch；owned/external Shell都转发core discriminated document events且cleanup稳定。
- Runtime dataset connector只随canonical inputs reconcile；HTTP/test/runtime values保持history之外。
- React root、declarations、production/tests/playground中legacy symbols和compat aliases为零；dead adapters、test-only production hooks和废弃实验代码已删除。
- React package与playground tests/typecheck/build、core regression、format和React-only browser gate通过；`pnpm lint`已运行且本计划touched files零error，任何父 U8 baseline error已精确记录；未将父 U8/U9工作混入或错误声明workspace全绿。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | 一个facade、readonly stable snapshot、event buffering、revision split和single notification在React external-store tests中成立。 |
| U2 | 每个persistent action映射到shared Command/facade port，typed result、selection hint、import/reset和negative public API gates成立。 |
| U3 | CanvasHost terminal一Command、cancel零Command、rejection canonical resync、Stage clone boundary和cleanup顺序成立。 |
| U4 | Shell owned/external callback parity、core hotkey window lifecycle、breaking root exports和playground consumers全部迁移。 |
| U5 | Single control coordinator、typed projection、first-terminal latch、完整cross-context cancel与preview isolation成立。 |
| U6 | Canvas/geometry/appearance/pipe三类controls逐项满足immediate、draft或continuous协议。 |
| U7 | Device/binding/rule field-scoped commits、nested color projection、target discard与readonly types成立。 |
| U8 | Dataset draft和connector canonical reconciliation成立，全部React automated/build/browser gates关闭。 |

### Parent Plan Handoff

- 父 U8应复用editor-core `HeadlessEditor`/Command/Stage public contract和本文行为矩阵，但不import React coordinator或React snapshot；Pinia保持serializable state。
- 父 U9应新增React/Vue shared command-sequence parity fixture，运行全workspace gates，并更新architecture/integration docs说明facade ownership、event union、Stage restore/discard和control preview protocol。
- 父 U9开始前应确认React static negative gate保持为零、父 U8 consumer inventory归零，并把本计划browser evidence纳入cross-framework parity检查。
