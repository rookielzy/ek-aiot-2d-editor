---
title: Vue Command Store, Stage Bridge, and Control Draft Migration - Plan
type: refactor
date: 2026-07-20
deepened: 2026-07-20
topic: editor-vue-command-store-migration
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u8
execution: code
---

# Vue Command Store, Stage Bridge, and Control Draft Migration - Plan

## Goal Capsule

- **Objective:** 细化并完成父 U8：把 `@ek-aiot/2d-editor` 从 Pinia 可写 document、独立 history、手工 checkpoint 与组件直接 mutation 迁移到私有 `HeadlessEditor` facade；同时让 Vue CanvasHost、hotkeys、JSON import、全部持久化控件和 runtime dataset connector 遵守共享 command、preview、commit、cancel 与 document-event 契约。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract、父 KTD1-KTD15 与父 U8 是行为权威；已完成的父 U5 计划与当前 `HeadlessEditor` public API 是 framework ownership 权威；已完成的父 U6 计划与 `StageHandle.cancelActivePreview()` 是 Stage lifecycle 权威；已完成的父 U7/React 计划是行为参照，而不是 Vue 可导入的实现依赖。
- **Confirmed scope:** Vue package 全链路、Vue playground 的 breaking consumer 迁移、Vue package/jsdom tests、playground tests/build 与 Vue-only 真实浏览器冒烟均在本文范围内。
- **Execution profile:** Deep；八个有依赖顺序的 implementation units。先建立 setup-store facade、序列化投影和通知契约，再迁移 action catalog、CanvasHost、shell/hotkeys/public consumers，随后建立multi-owner control lifecycle并逐组迁移controls，最后关闭dataset connector与Vue gates。
- **Stop conditions:** 如果实现需要改变 editor-core 的 Command/Manager/facade 语义、增加 raw document mutator、修改 Stage completed callback payload、把 `cancelActivePreview()` 改回 optional/asynchronous，或引入新的 `EditorShell` document props/emits 产品契约，停止本计划并显式修订父 U1-U6 或重新确认产品范围。不得在 Vue 内创建兼容 history、第二份 canonical document 或 framework-only persistent mutation。
- **Tail ownership:** 本文完成 Vue 自身可编译、可测试、可构建和 diff-scoped browser smoke；React/Vue shared parity fixture、跨框架全 workspace closure、架构与集成文档更新仍属于父 U9。
- **Open blockers:** 无。实施验证必须使用 Node `>=22`；计划调研环境的 Node 版本为 `20.20.2`。

## Product Contract

### Summary

本计划让每个实际 Pinia store 实例私有组合一个 `HeadlessEditor`，并只向 Vue 暴露冻结的 computed document/session/capability projections 与 JSON-safe transient state。所有持久化 action、Canvas terminal 和控件 terminal 都执行共享 Commands；连续控件与 Stage 只在 Vue-owned projection 中预览，首个 terminal 提交一次，取消或失败恢复最新 canonical snapshot。

同一 Pinia 实例与同一规范化 `storeId` 继续共享一个 store/facade/history/event stream；跨 Pinia 即使 `storeId` 相同也完全隔离。多个共享 `EditorShell` 通过owner/Stage-registration registry分别管理Stage、control与callback生命周期，任一Shell卸载不得销毁另一个Shell的编辑上下文。

### Problem Frame

父 U1-U7 已删除 editor-core 的 writable headless state、raw persistent mutators 与 manual history API，并建立 `HeadlessEditor` facade、required Stage cancellation 与 React 参考实现。Vue 仍使用 options-store，把 canvas、nodes、runtime datasets、history 与 clipboard 放在 `$state`，通过分散 action 直接修改对象；`CanvasHost.vue` deep-watch 这些可写对象并在 add node/pipe 后手工选择；toolbar import 仍执行 checkpoint + apply；playground 仍调用 Vue-only `addDemoNode`。

当前 panel composables 也没有统一的 terminal 生命周期。颜色 input 可在 `input` 时直接改文档，binding/rule/dataset draft 常把整份旧对象写回，可能覆盖同级字段的最新 canonical 值。runtime dataset polling 又以响应式对象 identity/deep watch 作为重连触发，导致 selection、UI draft 或无关文档变化也可能重启 connector，且缺少旧 generation 晚到结果的统一屏蔽。

这不是兼容层建设。父计划已经选择 breaking cutover：Vue 必须直接消费父 U5/U6 的新边界，保留 Pinia store identity 和 serializable-state 特性，但删除旧 history/apply/direct-write surface，并形成与 React 等价、可由父 U9 做共享 trace 校验的行为。

### Requirements

#### Store Authority and Identity

- **R1 - Single persistent authority:** Vue production 中所有 persistent document changes 只能通过一个私有 `HeadlessEditor.execute()`、`undo()`、`redo()` 或 `resetDocument()` 到达 Manager；不得持有 writable canonical document/history 或调用 raw persistent mutator。（父 R1-R4、R21）
- **R2 - One facade per Pinia store instance:** `createEditorStore(storeId)` 可以继续缓存 Pinia definition，但 `HeadlessEditor` 必须在 setup-store 实例闭包内创建。不同 Pinia 实例使用同一 definition 时不得共享 facade、history、listeners 或 document。（父 R1、R23）
- **R3 - Serializable and bypass-resistant state:** Manager、facade、facade snapshot、listeners、Stage/Konva handles、connector、control tokens 与 canonical canvas/nodes/datasets 不得进入 `$state`。`$state` 只含 JSON-safe transient/version descriptors；公开 document/session/capabilities 是 deep-readonly computed projections。`$patch`、直接赋值或 nested mutation 尝试不得改变 export、revision、history 或 undo。（父 R1、R3、父 KTD6）
- **R4 - Stable store identity:** store identity 遵循 `(Pinia instance, normalized storeId)`：同 Pinia + 同 ID 共享 facade/history/event stream，不同 ID 或不同 Pinia 隔离。`storeId` 只在组件构造时解析，不支持运行时热切换；后挂载同 key 的 Shell 只能加入已有 store，不得隐式 reset 共享文档。（父 R23、现有 integration contract）
- **R5 - Explicit disposal:** `EditorShell` unmount只注销自己的owner、Stage registrations、document callback与connector，不调用共享store的`$dispose()`。只有宿主显式`store.$dispose()`/`disposePinia()`才退订facade、主动撤销并清理仍挂载的全部owner resources，再终止该store；之后重新实例化必须得到无旧history/listener的新facade。

#### Projection, Events, and Actions

- **R6 - Coherent Vue projection:** store 的 document、canvas、nodes、runtime datasets、selection、capabilities 与 revision 必须来自同一 facade snapshot + Vue projection transition。changed commit 在任何 public document listener 执行前先更新所有 computed 依赖，listener 内读取 store 必须看到同一 revision 的最终状态。（父 R20-R23）
- **R7 - Exact notification:** changed execute/undo/redo/reset 各转发一个 core `DocumentChangeEvent`，并只形成一个 Vue observable projection transition；failed、no-op、session change 与 `$patch` 不发 document event。listener throw/self-remove 隔离，通知期间重入继续由 facade 返回 structured failed。（父 R10-R11、R21-R22）
- **R8 - Command-backed action catalog:** 所有 persistent store actions 使用共享 command factories，在 action entry 复制/规范化 targets 与 payload，并返回 core result union 或 typed changed output；不得用 `void`、`string | null` 隐藏 failed/no-op。（父 R2、R6-R11、R16-R18）
- **R9 - Facade-owned transient coordination:** selection、tool、snapping、materials、copy/paste count 与 hotkey action mapping 直接调用 facade port。add node、add pipe 与 paste 的选择只来自 changed result 的 `selectionHint`；组件不得再手工设置选择。（父 R5、R9、R20）
- **R10 - Explicit import/reset:** 用户 JSON import 在 file read/parse/validation 后执行 `createReplaceDocumentCommand()`，形成一个可 undo entry；宿主初次项目加载与后续 lifecycle replacement均通过公开store reset method调facade reset并清history。picker cancel、读取/解析失败零操作；只有facade内建默认文档建立revision 0且不发事件，本文不新增Vue initial-document API。（父 R19、F4、AE6）
- **R11 - Breaking Vue cutover:** 删除 `history`、checkpoint、ambiguous `applyDocument`、Vue-only `addDemoNode` 与 legacy action/result exports；保留 `createEditorStore`、`useEditorStore`、`DEFAULT_EDITOR_STORE_ID` 和 `EditorStore`/`EditorStoreDefinition` 的动态 store-ID 能力。本文不增加兼容 alias，也不增加新的 `EditorShell` document-change prop/emit；宿主通过 store 的 `subscribeDocumentChanges()`、`importDocument()` 与 `resetDocument()` 集成。（父 R3、R22-R23）

#### Stage and Control Lifecycle

- **R12 - Stage terminal mapping:** `CanvasHost` 只把 completed Stage intent 映射为一个 Command：纯 `x/y` patch 使用 move command，含 size/rotation/scale 使用 transform command，text/pipe draw/pipe edit 分别使用相应 command；material drop也只执行 add command。preview/cancel 不创建 Command。（父 R4、R12、F2、AE1-AE2）
- **R13 - Owner-scoped Stage registrations:** 一个共享store可同时连接多个CanvasHost；一个Shell owner也允许注册多个Stage。每次`registerStage(owner, cancel)`产生独立opaque registration与幂等unregister，registry不得以owner作为唯一key。selection、tool、document execute/navigation、import/reset与store dispose等store-global失效先cancel全部active Stage previews；`mode`/editability变化与CanvasHost unmount只cancel/unregister对应owner/registration。旧unregister不得清除同owner后注册的Stage。（父 R12-R13、父 KTD14）
- **R14 - Readonly Stage boundary and edit gating:** Stage 接收的 canvas、nodes、snapping、binding values、materials resolver value 与 UI descriptors 都在 Vue `stageSync` adapter 边界 clone/detach。`mode !== EDIT` 时强制 tool=SELECT、selection=[] 且所有 persistent callbacks直接拒绝写入。（父 R1、R3-R5、父 KTD6）
- **R15 - Canonical Stage recovery:** failed/no-op Stage terminal、command factory throw 或未识别 patch 不 retry、不应用 selection hint、不制造假 revision；立即清除 projection并从最新 canonical snapshot force resync。changed commit只依靠一次 facade transition完成 canonical sync。（父 R10-R13、AE4）
- **R16 - One store-scoped control session:** 同一共享store同时最多一个active persistent control session。Shell owner同时就是control owner identity；token包含generation、owner、target与field。另一个control begin会取消前一个，owner unmount只能取消自己拥有的token，不得清掉另一个Shell后续创建的generation。（父 R13、父 KTD14）
- **R17 - Control classification and first terminal:** checkbox/select/button立即提交单字段 command；text/number在 blur 或 Enter 提交；color/range等连续输入只更新 control + typed Stage projection，在 change/release、keyboard keyup 或 blur 中首个合法 terminal提交一次。focus后无实际值变化的 blur 不提交。（父 R13）
- **R18 - Complete cancellation matrix:** Escape、pointercancel、另一个field begin、target/selection/document change、undo/redo/import/reset、目标删除与store dispose使相关token失效；`mode`/loss of editability与owner unmount只取消该owner拥有的token。所有取消按语义恢复，随后的blur/change/keyup必须inert；successful terminal在执行外部command前先关闭latch。（父 R13、AE2、AE4）
- **R19 - Field-scoped commit:** terminal从最新 canonical target补齐 sibling，只提交edited field所需最小patch；不得把相邻dirty fields或整份stale binding/rule/dataset对象写回。invalid input、missing target、failed/no-op恢复对应draft与Stage projection。（父 R7-R11、R13）

#### Runtime Effects and Completion

- **R20 - Dataset connector canonical source:** polling只消费已提交canonical dataset配置。start/stop由稳定semantic signature驱动，至少覆盖enabled dataset顺序、ID、name、poll interval、完整request、mapping、实际影响请求/合并的variables与required keys；排除selection、UI draft/test state、snapshot identity、总view revision与无关document fields。`fetch`与`minFlushIntervalMs`沿用当前composable的construction-time option语义，不要求挂载后动态观察identity。（父 R4-R5、F5）
- **R21 - Connector generation safety:** signature改变时先 dispose/abort旧connector，再启动新generation；旧generation晚到的values/error/conflict全部丢弃。undo/redo/import/reset只在恢复后signature实际改变时协调；Shell unmount清理timer/in-flight并屏蔽晚到回调。（父 R5、R8、R19）
- **R22 - External effects stay external:** connector request/result、dataset test session、runtime/session variables、binding values、PNG export、file IO、materials与copy均不进入 Command/history/document event。（父 R5、R18）
- **R23 - Vue completion gate:** Vue package tests/typecheck/build、Vue playground tests/typecheck/build、core regression、lint/format和定义的Vue-only browser smoke通过；U9再负责shared cross-framework fixture、全workspace parity和durable architecture/integration docs。（父 U8-U9）

### Actors

- **Vue integrator/host:** 创建 Pinia 与一个或多个 `EditorShell`，选择 `storeId`，通过公开 store API订阅document事件、导入用户文档或执行host reset。
- **Editor user:** 通过Canvas、toolbar、快捷键、properties panels与dataset drawer产生transient与persistent intents。
- **Pinia editor store:** 私有组合facade，公开readonly projections、session actions、command adapters，私有持有owner/Stage-registration registries与dispose边界，不拥有第二份canonical document/history。
- **EditorShell owner:** 拥有一个稳定owner identity，连接自己的CanvasHost registrations、control scopes、document callback和dataset connector；unmount只释放自身资源。
- **CanvasHost/Stage:** Stage本地预览并发送completed intent；CanvasHost负责command translation、cancel registration与detached canonical render sync。
- **Runtime dataset connector:** 只观察已提交当前dataset configuration，并把request结果合并到runtime binding values。

### Key Flows

- **F1 - Mount/share/dispose:** Shell解析`Pinia + storeId` -> 取得或创建store -> attach owner -> 同key共享、跨Pinia隔离 -> unmount仅detach owner；显式store dispose才释放facade和全部owners/registrations。
- **F2 - Persistent Vue action:** control/toolbar固定targets并构造Command -> store先取消冲突preview -> facade执行 -> changed时facade协调selection -> store形成coherent projection -> 转发一次document event；failed/no-op则恢复canonical且不发event。
- **F3 - Stage gesture/drop:** Stage本地多次preview -> terminal callback一次 -> CanvasHost分类为一个typed Command；changed由projection同步，cancel零Command，failed/no-op/unexpected terminal force sync。
- **F4 - Control draft:** 实际值变化时begin -> local control与typed Stage projection更新 -> 首个terminal settle后执行一个field-scoped Command；任一context invalidation先取消token，late terminal无效。
- **F5 - Import/reset:** picker cancel/read/parse failure零动作；valid user import是可撤销replace Command；宿主初次项目加载和后续host reset都先取消所有preview/control，再清history。facade默认文档初始化不发event，equal reset不发document event。
- **F6 - Dataset reconciliation:** committed canonical signature -> start connector generation；signature change/undo/redo先停旧后启新；late response丢弃；结果只进入runtime values。
- **F7 - Hotkey:** core window controller通过live enabled/mode/capability/text-selection getters resolve -> facade dispatch session action、Command或history navigation；Vue composable不复制action switch。

### Acceptance Examples

- **AE1 - Store authority:** Given一个新store，when检查`$state`并尝试`$patch({ nodes: ... })`、直接赋值或nested mutation，then`$state`仍可JSON序列化且不含Manager/函数/Map/Set，`exportDocument()`、revision、history与undo结果不变。
- **AE2 - Pinia isolation:** Given同一definition在两个Pinia中使用同一store ID，then两者facade/history/events隔离；Given同一Pinia中两个Shell使用同一ID，then它们共享document且卸载其中一个不影响另一个。
- **AE3 - Notification exactness:** Given一个changed action，thendocument listener执行时读取到同revision的document/capabilities/selection，并且只有一个event与一个projection transition；no-op/failed/session/$patch均不发event。
- **AE4 - One gesture, one command:** 连续drag/transform只有Konva preview；terminal产生一个move/transform command、一个history entry、一个document revision/event，undo原子恢复全部targets。
- **AE5 - Gesture cancellation:** Escape/pointercancel取消当前registration；mode/editability或owner unmount取消该owner的全部Stage registrations但不影响其他owner；单个CanvasHost unmount只取消并注销自己的registration；selection change、host reset等store-global变化取消全部。任一路径后的late pointerup/transformend都不提交。
- **AE6 - Failure/no-op recovery:** missing target、validation failure或未识别Stage patch返回failed/no-op；redo保留，event/revision为零，selection hint不生效，control与所有相关Stage回到canonical，execute最多一次。
- **AE7 - Paste/import/reset ownership:** paste changed后facade选择新IDs；undo删除pasted group但不恢复旧selection。valid user import可undo；file failure零操作；host reset清history并携带lifecycle reason。
- **AE8 - Control terminal latch:** 同一颜色编辑的多次input只改变control/Stage projection；change后紧接blur/keyup仍只有一个Command。Escape、target change或另一个field begin后late terminal均为no-op。
- **AE9 - Field isolation:** binding/rule/dataset的一个text draft尚未结算时，切换同对象另一个checkbox/select只提交该离散字段；随后取消的draft恢复latest canonical，不覆盖sibling。
- **AE10 - Dataset generation:** selection、control preview、node move和signature等价的配置变化不重启connector；dataset/request/mapping/required-key signature改变、undo或redo时先cleanup旧generation再start一次，旧结果不再写入values。
- **AE11 - Hotkey and public cutover:** editable target/native text selection/display mode guard保持；copy只改session，其他persistent hotkey走facade；package root与playground不再暴露/调用checkpoint、history、ambiguous apply或`addDemoNode`。
- **AE12 - Dispose/recreate:** 显式dispose后旧listener、Stage registration、control token和connector不再接收事件；重新取得同key store时创建全新facade且无旧history。

### Success Criteria

- Vue production所有persistent entry point均可追踪到shared command factory或facade navigation/reset port，公开API和Pinia mutation不存在绕过Manager的路径。
- 每个实际Pinia store只有一个facade；同key共享、跨Pinia隔离、owner unmount与显式dispose语义有自动化证据。
- `$state`保持JSON-safe，document/session/capability projections为deep-readonly且对`$patch`/nested writes具有运行时隔离。
- changed/no-op/failed/session transition的event ordering、次数、selection与recovery满足统一矩阵。
- Stage completed/cancel/failure与全部control terminal/cancel matrix有focused tests；多个Shell不会覆盖彼此cancel handle或误清新generation。
- runtime dataset connector仅随canonical semantic inputs reconcile，所有network/test/runtime values保持history之外。
- Vue package与playground在Node `>=22`环境独立全绿，并通过真实浏览器主链路冒烟。

### Scope Boundaries

#### Included

- `packages/editor/src/stores/`中的store definition、context、actions与仅服务legacy direct mutation的helpers。
- `EditorShell.vue`、`CanvasHost.vue`、global hotkeys、toolbar import/export wiring。
- 所有Vue persistent draft composables、properties panels与runtime datasets UI/polling。
- Vue package tests，以及`apps/playground`对breaking store action/public API的消费迁移。
- Vue-only、diff-scoped真实浏览器冒烟；它验证本单元实际修改的Canvas/control主链路，不替代父U9对两端证据的复跑、shared trace与最终cross-framework closure。
- 仅为父U8行为新增的package-private owner/Stage-registration registry、control coordinator、typed Stage projection与sync helper。

#### Deferred to Parent U9

- React/Vue shared command-sequence fixture与最终跨框架event trace parity。
- 全workspace typecheck/build的最终声明，以及architecture/decisions/integration docs更新。
- `packages/editor/src/canvas/stage/**`非runtime shadow tree的彻底删除或统一；父U8只避免破坏其仍被测试/引用的`stores/editor/pipe.ts`。

#### Explicitly Excluded

- 修改editor-core Manager/facade/Command或Stage callback contract；本文只能消费父U1-U6 public surface。
- 新建Vue-only Command、可写document cache、history compatibility layer或raw mutation escape hatch。
- 把control draft、Konva instance、connector handle、request/result放入core facade session或persistent schema。
- 新增`EditorShell`的`initialDocument`/`onDocumentChange` props/emits、运行时热切换`storeId`，或改变“同Pinia同ID共享store”的现有集成语义。
- 多实例下“只让当前聚焦EditorShell响应全局hotkey”的焦点仲裁；现有`docs/integration.md`已明确将它排除，宿主仍应为同页非主编辑器设置`hotkeys=false`。
- 新增validation message、toast、ARIA announcement或改变focus/caret策略；invalid/failed terminal沿用当前panel可见反馈，没有现有反馈时恢复canonical值且不新增文案。本计划只统一commit/cancel/recovery时序。
- 重设计panel信息架构、视觉样式、文案或顺带重构React。

### Dependencies and Assumptions

- 父U1-U7已完成；`createHeadlessEditor()`、全部command factories、`createWindowHotkeysController()`和required `StageHandle.cancelActivePreview()`可从`@ek-aiot/2d-editor-core` root消费。
- Pinia `3.0.4+`与Vue `3.5.25+`是当前peer range；测试继续使用现有`createApp` + jsdom harness，不新增`@vue/test-utils`依赖。
- Node `>=22`是验证前置。调研环境的Node 20只用于读取与静态审计，未将当前父U5/U6导致的Vue legacy compile failures当作产品回归。
- 当前`createEditorStore()`按normalized ID缓存definition；本文保持该public behavior，只把facade创建下沉到每个setup-store实例闭包。
- `EditorShell`当前没有document-change host callback；本文以公开store subscription作为宿主集成面，避免在U8静默扩大产品API。

### Sources

| Source | Relevance |
| --- | --- |
| `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` | 父Product Contract、KTD、U8原始范围和U9交接边界。 |
| `docs/plans/2026-07-19-002-refactor-headless-facade-hotkeys-plan.md` | 父U5 facade、selection/hotkey ownership和Vue/React handoff。 |
| `docs/plans/2026-07-20-001-refactor-stage-preview-lifecycle-plan.md` | 父U6 required cancel API、restore/discard与Vue shadow-tree边界。 |
| `docs/plans/2026-07-20-002-refactor-react-command-shell-migration-plan.md` | 父U7已完成行为矩阵、event buffer、control coordinator与connector参照。 |
| `packages/editor-core/src/headless/editor.ts` | 当前facade snapshot、document event、session coordination和typed result public contract。 |
| `packages/editor/src/stores/editor.store.ts` | 当前options-store、dynamic store-ID cache、writable document/history与public action surface。 |
| `packages/editor/src/app/EditorShell.vue` | materials、mode/hotkeys、runtime datasets、required keys、binding values和Canvas生命周期owner。 |
| `packages/editor/src/canvas/CanvasHost.vue` | 当前deep-watch、Stage callbacks、manual selection和缺失cancel/resync边界。 |
| `packages/editor/src/app/composables/useRuntimeDatasetPolling.ts` | 当前connector deep-watch/restart行为。 |
| `packages/editor/src/__tests__/`与`apps/playground/src/__tests__/` | 现有createApp/jsdom测试方式、public API与playground consumer baseline。 |

## Planning Contract

### Product Contract Preservation

- 本文local `R*`、`F*`、`AE*`只把父U8行为拆成Vue implementation checklist，不改变父requirements优先级。
- 发生冲突时遵循：父Product Contract -> 已完成父U5/U6 public contract -> 本文Planning Contract -> 已完成React行为参照 -> 当前legacy Vue behavior。
- 当前测试中依赖writable store、manual checkpoint/history、whole-object draft或deep-watch connector的断言是characterization，不是必须保留的产品契约。
- 本文新增的多Pinia/多Shell/dispose条款是对现有dynamic store identity与父“每个framework shell一个facade”约束的实现细化，不增加用户功能。

### Key Technical Decisions

- **KTD1 - Compose facade, never raw Manager:** setup-store实例直接创建一个`HeadlessEditor`，不单独创建`CommandManager`或复制mutable session。这消费父U5的framework handoff，并避免Vue重写selection hints、clipboard paste count、merge barrier与hotkey dispatch。
- **KTD2 - Definition cache is not instance cache:** `createEditorStore(id)`继续缓存Pinia definition；facade、registries和subscriptions只存在setup callback创建的store实例闭包。选择此边界是为了保持public store ID行为，同时确保跨Pinia隔离。
- **KTD3 - Private snapshot plus serializable invalidation:** facade snapshot保留在私有闭包，公开computed通过一个JSON-safe view revision重新读取它；不得公开可替换`shallowRef(snapshot)`或把canonical对象塞进`$state`。这样Pinia devtools/SSR序列化仍只看到transient descriptors，而组件仍获得稳定readonly projection。
- **KTD4 - Buffer event until Vue projection is coherent:** facade document listener只暂存event；facade snapshot listener先替换private snapshot、清理/结算control projection、递增一次view revision，再取listener副本并转发document callbacks。这样callback读取store时已看到相同documentRevision、capabilities和selection。
- **KTD5 - One transition per facade change:** action adapter不自行notify，document listener不单独递增version，facade snapshot listener是唯一Vue projection invalidator。changed commit即使同时改变document、capabilities与selection hint，也只形成一次observable transition。
- **KTD6 - Typed results and immutable intent:** persistent action返回core result union；target IDs、material payload、drop point、clipboard依赖与draft terminal payload在execute前复制/规范化。UI从changed output读取新ID，不把failed/no-op压成`null`。
- **KTD7 - Explicit import/reset surface:** `importDocument()`只执行用户replace Command，`resetDocument()`只执行host lifecycle reset。拒绝继续保留`applyDocument(historyPolicy)`，因为它会把用户意图与宿主生命周期重新混合。
- **KTD8 - Separate owner identity, Stage registration, and private runtime scope:** store为每个Shell分配opaque owner identity；每次CanvasHost registration再分配独立registration identity，同一owner可有多个Stage。setup store内部类型返回一个underscored runtime-port getter action；它是function而不进入`$state`。`editorStoreContext.ts`通过internal store type取得port并注入public store、owner ID与runtime port；package root导出的`EditorStore`/`EditorStoreDefinition`显式省略该成员，declaration negative test锁定不扩public type。selection/tool/document mutation/navigation/import/reset/dispose是store-global cancel-all；mode/editability/unmount是owner-local cancel。Store dispose先mark disposed，再关闭control、取消全部Stage、调用并清空owner cleanups与facade subscriptions；leaf action context不得反向依赖inferred `EditorStore`，避免type cycle。
- **KTD9 - One store-scoped control coordinator:** Shell owner就是control owner identity；active token包含owner、target、field、generation、baseline identity和optional typed Stage projection。各composable只管理输入显示值；begin/preview/commit/cancel/settle共享一个terminal latch。共享store中的另一个control begin显式取消前一个session。
- **KTD10 - Settle before external call:** control commit与Stage terminal在调用facade前关闭当前generation；同步facade notification、owner mode watch、unmount或`setNodes()`重入因此不能复活/重复terminal。
- **KTD11 - Restore and discard are distinct:** Escape/pointercancel恢复该session baseline；外部document/target replacement、undo/redo/import/reset采用latest canonical discard。两者都零Command，但canonical已被替换后不得写回旧baseline。
- **KTD12 - Typed Stage projection and detached sync:** control preview使用package-private discriminated descriptor表达canvas、node appearance、pipe style、binding visual或runtime-rule preview。`stageSync`从canonical + descriptor派生mutable detached值，并按`documentRevision + projectionRevision + source identity`做增量setter；不import React implementation。
- **KTD13 - Force resync is explicit:** failed/no-op/unexpected Stage terminal调用force canvas/nodes路径，绕过相同snapshot identity；不得retry、伪造revision或依赖deep watch碰巧触发。
- **KTD14 - Core owns window hotkey lifecycle:** Vue composable只创建/清理`createWindowHotkeysController()`，提供live enabled/mode/capability/text-selection getters，并把resolved action交给facade dispatch；不保留Vue action switch。
- **KTD15 - Connector is owner-owned and uses committed semantic signature:** 每个Shell从每个document revision的一份detached export派生datasets与required keys，并以自己的mode、variables、binding values和callbacks持有connector/local refs。connector lifecycle只依赖规范化semantic signature和reactive runtime variables；`fetch`、`minFlushIntervalMs`与callback functions在composable construction时固定，若宿主要改变它们则重建owner/composable。signature change采用cleanup-before-start与generation guard，object/proxy identity不是重启条件；connector output不得写入shared Pinia `$state`。
- **KTD16 - Direct breaking migration:** store、root export、tests和playground在同一计划内更新，不添加deprecated alias、compat adapter或第二write path。仍被`packages/editor/src/canvas/stage/**`使用的`stores/editor/pipe.ts`暂时保留，其余仅服务legacy actions的helpers在无引用后删除。

### Command Coverage Map

| Vue intent family | Shared command/facade owner | Target/payload source |
| --- | --- | --- |
| Canvas size/background/grid | canvas command factories | terminal value；fixed size从latest canonical补齐未编辑维度 |
| Add node/text/device | add-node、set-text、set-device command factories | frozen material/drop point、node ID、field-scoped values |
| Binding/rule CRUD | binding/rule command factories | explicit node/binding/rule IDs；terminal从latest canonical target组装 |
| Runtime datasets | dataset command factories | explicit dataset ID/index；draft terminal只提交选中dataset的edited field |
| Geometry | move、transform、align、distribute、match-size commands | Stage final patches或frozen selected IDs |
| Appearance/visibility/nudge | appearance、visibility、nudge commands | explicit node IDs和field patch |
| Layers | layer patch/reorder/step commands | frozen selected IDs和layer intent |
| Pipe | add-pipe、geometry、style commands | final normalized points或field-scoped style patch |
| Clipboard/delete/history | facade copy/paste、undo/redo；delete command | facade session/capabilities或frozen selected IDs；Vue不解释selection hint |
| Document replacement | replace command或facade reset | parsed user document vs explicit host lifecycle reason |

### High-Level Technical Design

Pinia store只有一个persistent backend；serializable transient state、control projection和owner resources围绕它组合，但不进入canonical document。

```mermaid
flowchart LR
  Host[Vue host and Pinia] --> Def[Dynamic store definition]
  Def --> Store[Setup-store instance]
  Store --> Facade[HeadlessEditor]
  Facade --> Manager[CommandManager]
  Store --> State[JSON-safe transient state]
  Store --> Projection[Readonly computed projection]
  Store --> Registry[Participant and control registry]
  ShellA[EditorShell A] -->|attach owner and Stage registrations| Registry
  ShellB[EditorShell B] -->|attach owner and Stage registrations| Registry
  Panels[Vue panels] -->|Commands or session ports| Store
  CanvasA[CanvasHost A] -->|completed intent| Store
  CanvasB[CanvasHost B] -->|completed intent| Store
  Projection --> Sync[Vue stageSync clone boundary]
  Registry --> Sync
  Sync --> Stage[Konva Stage instances]
  ShellA --> ConnectorA[Shell A dataset connector]
  Facade -->|committed semantic inputs| ConnectorA
  ConnectorA -->|values errors conflicts| LocalA[Shell A local runtime refs]
  LocalA -->|merged binding values| CanvasA
```

Ownership必须按生命周期分层；共享store不能吸收Shell-local external effects。

| Scope | Owns | Must not own |
| --- | --- | --- |
| Pinia store instance | facade/private snapshot、selection/tool/snapping/materials/clipboard projection、shared control projection、owner/Stage registration registry | Shell props、connector outputs、DOM/Stage handles in `$state` |
| EditorShell owner | mode/layout/hotkey lifecycle、base binding values、dataset variables、connector/test-session refs、error/conflict emits、registered cleanup | canonical document/history、另一个owner的Stage/control cleanup |
| CanvasHost registration | one Stage handle、applied sync state、ResizeObserver/RAF、its cancel/unregister closure | owner identity as the sole registry key、canonical readonly references |
| Control component | displayed draft refs and native event adapter | terminal authority；token/generation由store-scoped coordinator持有 |

`materials`沿用现有store-scoped shared working copy：同ID多个Shell传入不同materials时仍由宿主避免冲突；本文不把它改为owner-local或重新定义merge优先级。

facade event先被暂存；store完成combined projection后才向宿主转发document event。

```mermaid
sequenceDiagram
  participant UI as UI or CanvasHost
  participant S as Pinia store
  participant F as HeadlessEditor
  participant M as CommandManager
  participant H as Host document listener
  participant V as Vue computed consumer

  UI->>S: execute one issued Command
  S->>F: execute(command)
  F->>M: execute(command)
  M-->>F: changed result and document event
  F->>F: selection hint and combined snapshot
  F->>S: document listener buffers event
  F->>S: snapshot listener invalidates once
  S->>S: replace private snapshot and settle projection
  S->>H: forward one event
  H->>S: reads same documentRevision
  S-->>V: one reactive projection transition
```

control token把native preview与terminal外部副作用隔开；closed generation是所有late events的共同guard。

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Active: actual value change captures owner target field baseline
  Active --> Dirty: input and optional Stage projection
  Dirty --> Dirty: more preview events
  Active --> Committing: first valid terminal
  Dirty --> Committing: change release keyup blur or Enter
  Active --> Cancelling: context invalidation
  Dirty --> Cancelling: Escape pointercancel reset remove or unmount
  Committing --> Idle: close generation then execute once
  Cancelling --> Idle: close generation then restore baseline or latest canonical
  Idle --> Idle: late terminal ignored
```

dataset connector只在已提交semantic inputs改变时切换generation。

```mermaid
sequenceDiagram
  participant D as Canonical document
  participant S as Semantic signature
  participant C as Connector generation
  participant R as Runtime values

  D->>S: derive enabled datasets required keys variables
  alt signature unchanged
    S-->>C: keep current generation
  else signature changed
    S->>C: abort and dispose old generation
    S->>C: start next generation
  end
  C-->>R: accept values only from current generation
  C--xR: discard late old values error conflict
```

### Control Classification Matrix

| Control family | Owners | Preview/commit | Cancel/recovery |
| --- | --- | --- | --- |
| Canvas size/grid numbers | `CanvasSettingsPanel.vue` | local text/number；blur/Enter field-scoped canvas command | invalid/Escape/context/reset恢复canonical |
| Canvas background/grid color | `CanvasSettingsPanel.vue` | input更新typed canvas projection；首个color terminal提交一次 | Escape/pointercancel/context/reset清projection |
| Geometry x/y/width/height/rotation | `useGeometryDraft.ts`、`NodeGeometryPanel.vue`、`MultiSelectionPanel.vue` | local draft；blur/Enter提交move/transform；批量buttons立即提交 | target/render type/editability/document change取消 |
| Node opacity/stroke width | `NodeAppearancePanel.vue` | local number；blur/Enter提交appearance command | invalid/failed/no-op恢复canonical |
| Node fill/stroke color | `NodeAppearancePanel.vue` | input预览projected node；terminal一次appearance command | 完整continuous cancel matrix |
| Pipe toggles/selects | `PipeStylePanel.vue` | checkbox/select立即提交single style field | missing/failed/no-op恢复canonical |
| Pipe color | `PipeStylePanel.vue` | input预览projected pipe；terminal一次style command | 完整continuous cancel matrix |
| Pipe flow/speed text/number | new `usePipeStyleDraft.ts` | local draft；blur/Enter提交edited field所需最小patch | Escape/target/mode/document change取消 |
| Device ID/name | `useDeviceDraft.ts` | local text；blur/Enter只提交edited field与canonical sibling | Escape/selection/editability/document change取消 |
| Data binding selects/toggles | `useDataBindingDrafts.ts`及binding cards | immediate field-scoped update command | 不序列化同binding其他dirty fields |
| Data binding text/number/color | 同上 | text/number blur/Enter；color经projected binding preview后terminal一次 | binding/node删除或context change采用canonical discard |
| Runtime rule mode/toggles/selects | new `useRuntimeRuleDrafts.ts`、three rule panels | immediate field-scoped rule command | 不提交其他dirty case fields |
| Runtime rule text/number/color cases | 同上 | text/number blur/Enter；color projected rule preview后terminal一次 | rule/node删除或context change采用canonical discard |
| Dataset enable/method/mapping/entry enable | dataset hooks/components | immediate field-scoped dataset command | 只有committed semantic signature变化才restart connector |
| Dataset text/number/entry key/value | `useRuntimeDatasetDrafts.ts`及forms | local draft；blur/Enter提交当前dataset最小有效更新 | switch/remove/mode/reset/unmount取消 |
| Dataset `bodyJson` multiline textarea | `useRuntimeDatasetDrafts.ts`、`DatasetRequestForm.vue` | Enter只插入换行且不commit；blur提交一次 | Escape或context change取消 |
| Dataset CRUD/reorder/entry CRUD | drawer/list/forms | button一次一个command；changed output后更新local selected ID | failed/no-op从canonical重建list/draft |
| Mode/tool/selection/snapping/materials/copy | store/facade session | immediate transient action，无document event | context action先取消冲突persistent control/Stage preview |
| File IO/PNG/connector/test variables | toolbar/Shell/dataset test | external effect；只有valid import terminal建command | cancel/error只更新bounded UI feedback |

### Notification and Recovery Matrix

| Operation result | Document revision/event | Vue projection transition | Selection | Control/Stage recovery |
| --- | --- | --- | --- | --- |
| Command changed | `+1` / exactly one command event | exactly one coherent transition | facade applies hint/filter | clear projection in same transition；canonical sync，无retry |
| Command no-op, no active projection | unchanged / none | none | unchanged | Stage terminal按需force canonical sync |
| Command no-op with active projection | unchanged / none | one projection-clear transition | unchanged | restorelatest canonical |
| Command failed/factory throw | unchanged / none | only if dirty projection clears | unchanged | restorecanonical，执行最多一次 |
| Undo/redo changed | `+1` / one command event | one | facade filters invalid IDs only | before navigation cancel all previews；canonical sync |
| Undo/redo no-op/failed | unchanged / none | none unless pre-cancel changed view | unchanged | no retry |
| Host reset changed | `+1` / one lifecycle event | one | facade filters invalid IDs | pre-cancel all owners/registrations，adopt new canonical |
| Equal host reset | revision/event unchanged | capability/history may transition once | invalid IDs filtered | projection已在reset前取消 |
| Session/view change | unchanged / none | one only when normalized value changed | facade rule | only context-invalidating changes cancel preview |
| `$patch`/direct write attempt | unchanged / none | no canonical transition | unchanged | readonly/private boundary keeps canonical intact |

### Sequencing

```mermaid
flowchart LR
  Base[Completed parent U1-U7] --> T12[Atomic tranche]
  T12 --> U1[U1 Setup-store facade and projection]
  U1 --> U2[U2 Command actions and lifecycle]
  U1 --> U3[U3 CanvasHost and Stage bridge]
  U2 --> U3
  U1 --> U4[U4 Shell hotkeys public playground]
  U2 --> U4
  U3 --> U4
  U1 --> U5[U5 Owner-aware control coordinator]
  U3 --> U5
  U4 --> U5
  U5 --> U6[U6 Canvas geometry appearance pipe]
  U2 --> U6
  U5 --> U7[U7 Device binding runtime rules]
  U2 --> U7
  U6 --> U7
  U5 --> U8[U8 Dataset connector final gates]
  U4 --> U8
  U6 --> U8
  U7 --> U8
```

### Implementation Constraints

- TypeScript strict且不使用`any`；readonly mismatch必须在adapter boundary clone或通过public readonly types表达，不能用cast掩盖。
- `$state`与可序列化SSR/devtools snapshot不得包含facade snapshot、Map/Set、functions、DOM、Stage/Konva、AbortController、connector或opaque token object；registry/coordinator保留在setup-store closure。
- Vue `computed`公开canonical projections，不提供writable setter；`storeToRefs()`必须继续可消费这些getters而不产生mutable canonical source。
- 每个listener/owner/Stage/connector registration返回幂等cleanup；Vue effect scope与component cleanup重复调用不能影响其他owner或同owner的新registration。
- Command creation只使用package root public factories，不import editor-core internal module path或React package实现。
- 所有IDs/selected target arrays在action entry复制/规范化；不得让selection在execute前后重定向intent。
- Stage completed callback内允许同步store -> Vue watcher -> `setNodes()`重入，因此callback前必须settle，callback后不得写old preview state。
- Control preview只改变typed Stage projection，不改变`exportDocument()`、required binding keys、connector inputs、history或document callback。
- 保持当前i18n、panel layout、feedback文案与createApp/jsdom testing style；本文不借迁移重设计UI或安装新test framework。

### Risks and Mitigations

- **Pinia unwrap把private ref暴露进`$state`:** setup-store返回的ref会成为state。只返回JSON-safe refs；facade snapshot与registries留在闭包，通过readonly computed读取并以`JSON.stringify(store.$state)`和negative patch tests锁定。
- **同ID多Shell资源互相覆盖:** 单一Stage cancel slot或owner-keyed `Map`会让后注册Stage覆盖先注册。每次Stage registration使用独立identity并带owner；测试同owner两个Stage、A卸载不取消B的新session、旧unregister不清新registration、全局reset取消全部Stage。
- **Double notification/event ordering:** facade先调用document listener再调用snapshot listener。store buffer event，只在private snapshot和projection更新后flush，并用changed/no-op/failure/listener reentry测试锁定一次transition。
- **Native color event差异:** browser可能依次发`input`、`change`、keyup和blur。使用native-event adapter与first-terminal latch，分别覆盖mouse、touch、keyboard和programmatic sequences。
- **Whole-object stale overwrite:** 当前binding/rule/dataset hooks会提交整份draft。terminal重新读取canonical target并构造field-scoped patch；external document change取消stale token。
- **Hidden Stage mutation:** Stage setters接受mutable schema types。只在Vue `stageSync`clone，tests尝试修改adapter input并验证facade export/undo不变。
- **Connector restart storm与late write:** deep watch/proxy identity会让无关变化重启；semantic signature排除无关字段，cleanup-before-start + generation guard屏蔽旧结果。
- **Dispose后幽灵回调:** facade没有public dispose port，且store dispose不等于组件unmount。setup-store `onScopeDispose()`必须先revoke仍挂载owner并调用其已注册的connector/hotkey/Stage cleanup，再释放facade subscriptions；分别测试`store.$dispose()`与`disposePinia()`后旧callback/action inert和late connector result丢弃。若Pinia dispose无法可靠触发scope cleanup和同definition重建，属于stop condition而不是保留旧facade。
- **Shadow stage tree误删:** `packages/editor/src/canvas/stage/**`仍引用`stores/editor/pipe.ts`。本计划只删除确认无production/test引用的legacy helpers，shadow清理留父U9或后续独立任务。
- **Scope creep into U9:** shared fixture、architecture docs和全workspace parity仍归U9。U8只跑core regression与Vue-specific gates，不修改React实现以追求局部一致。

### Alternatives Considered

- **Pinia store直接持有CommandManager：拒绝。** 会复制父U5已实现的selection/clipboard/hotkey coordination并扩大Manager public surface。
- **把facade或snapshot放进`markRaw(shallowRef)`后返回：拒绝。** 即使不代理，也会扩大`$state`/public mutation面并让`$patch`语义不清；private closure + computed projection边界更强。
- **每个EditorShell各自创建facade：拒绝。** 破坏同Pinia同store ID共享document的现有集成契约。
- **共享store只保存一个Stage cancel callback：拒绝。** 多CanvasHost下后注册覆盖先注册，unmount/reset无法完整取消所有active previews。
- **每个draft composable独立处理Escape/blur：拒绝。** 无法跨Shell、Stage、selection、document/reset共享generation latch，也难证明late terminal为零。
- **每次color input直接execute再依赖merge：拒绝。** preview仍会污染document revision/event，merge不能把多次document event变成一个用户意图。
- **保留`applyDocument(historyPolicy)`或legacy history兼容层：拒绝。** 继续保留绕过Manager的第二authority，并混淆user import与host reset。
- **connector直接watch document/view revision：拒绝。** 无关commands、selection与preview会产生restart storm；semantic signature才表达external-effect依赖。
- **在U8增加Shell document props/emits：拒绝。** 当前需求只要求迁移已有API，公开store subscription足以表达document event；新增宿主契约需要产品决策。

### Traceability Matrix

| Requirement group | Primary units | Acceptance evidence |
| --- | --- | --- |
| R1-R5 store authority/identity/dispose | U1、U4 | AE1-AE3、AE12 |
| R6-R11 projection/events/actions/import/public cutover | U1、U2、U4 | AE3、AE6-AE7、AE11 |
| R12-R15 Stage lifecycle/recovery | U3、U5 | AE4-AE6 |
| R16-R19 control coordinator/field isolation | U5-U8 | AE6、AE8-AE9 |
| R20-R22 connector/external effects | U8 | AE10 |
| R23 Vue completion | U4、U8 | AE11及Verification Contract |
| F1 mount/share/dispose | U1、U4 | AE2、AE12 |
| F2 action/event | U1、U2 | AE3、AE6-AE7 |
| F3 Stage | U3、U5 | AE4-AE6 |
| F4 controls | U5-U8 | AE8-AE9 |
| F5 import/reset | U2、U4 | AE7 |
| F6 datasets | U8 | AE10 |
| F7 hotkeys | U4 | AE11 |

## Implementation Units

### U1. Replace the Options Store with a Private Facade-Backed Setup Store

**Goal:** 建立每个Pinia store一个私有facade、JSON-safe `$state`、readonly coherent projections、精确事件顺序和可释放资源边界，为后续action与UI迁移提供唯一authority。

**Requirements:** R1-R7；F1-F2；AE1-AE3、AE12。

**Dependencies:** 已完成父U5。

**Files:**

- Modify `packages/editor/src/stores/editor.store.ts`.
- Modify `packages/editor/src/stores/editorStoreContext.ts`.
- Create `packages/editor/src/stores/editorStoreRuntime.ts` for the package-private runtime port/internal store type and owner-scope attachment.
- Create `packages/editor/src/stores/editor/actions/actionContext.ts` as the package-private port skeleton consumed by U2.
- Create `packages/editor/src/__tests__/editor-store-facade.test.ts`.
- Create `packages/editor/src/__tests__/editor-store-notifications.test.ts`.
- Modify `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts` initially for characterization; replace its legacy-state assertions in U2.

**Approach:**

- 把dynamic definition内部改为setup-store；definition cache仍按normalized ID复用，但setup callback为每个Pinia实例创建一个`HeadlessEditor`。记录facade snapshot、pending document event、subscriber sets、owner/Stage-registration registries和cleanup handles于闭包。
- 只返回JSON-safe transient refs/version descriptors以及readonly computed：document、canvas、nodes、runtime datasets、session fields、capabilities、`canUndo/canRedo/canPaste`与revisions。computed不能返回可写canonical引用；对需要mutable schema的下游留给U3 adapter clone。
- 保存facade document subscription用于buffer，facade snapshot subscription用于单一transition：先刷新private snapshot，协调invalid control projection/selection-visible state，再增加view revision并flush document listener副本。
- `subscribeDocumentChanges()`返回幂等unsubscribe；listener throw/self-remove隔离并沿用facade diagnostic原则。action期间不额外notify。
- setup store返回一个underscored runtime-port getter action供包内`editorStoreContext.ts`附加owner scope；leaf components只能从injected internal scope取得owner/runtime port。Root `EditorStore`/definition types用显式public projection省略该getter，declarations不出现runtime port/registry/coordinator；disposed getter与全部port methods只返回inert/failed结果，不复活资源。
- 在setup-store scope注册`onScopeDispose()`：先mark disposed并使public actions/runtime callbacks inert，再取消全部control/Stage、调用并清空owner cleanups与facade unsubscribe；让Pinia原生`$dispose()`/`disposePinia()`触发scope cleanup，不改写public method。组件unmount不得触发store dispose。
- U1与U2作为一个atomic migration tranche落地：U1建立action context skeleton，U2立即绑定完整actions。因为移除writable state后legacy `this: EditorStore` actions不可运行，U2完成前不要求中间revision可编译，也不得为制造绿色中间态重新暴露legacy state。

**Patterns to follow:** `packages/editor-core/src/headless/editor.ts`的event buffer与combined snapshot；current dynamic store-ID cache；父U7 React external-store的行为，不复制React code。

**Test scenarios:**

1. 两个Pinia使用同一definition/ID得到不同facade export、history、selection与event stream；同一Pinia同一ID返回相同store。
2. `$state`可JSON序列化且不含Manager/facade snapshot/function/Map/Set/Stage/connector；document/canvas/nodes/datasets是readonly computed projections。
3. `$patch`、直接赋值与nested array/object mutation无法改变`exportDocument()`、document revision、canUndo或后续undo。
4. changed action的listener读取到同commit的document/capabilities/selection；document event一次、view transition一次。failed/no-op/session change/$patch不发document event。
5. throwing/self-removing listener不阻断其他listener或改变committed result；listener内reentry返回failed且不产生第二event。
6. 两个owner attach后卸载一个不影响另一个；`store.$dispose()`使仍挂载owner的listener/Stage/connector/action inert并丢弃late result，在同一Pinia重新useStore得到revision 0、空history的新facade；`disposePinia()`使整个旧Pinia及其stores inert，只有创建新Pinia后才能用同一definition/ID建立新facade。
7. Package-private runtime getter不进入`$state`；dispose后旧store无法重新attach owner。Root declarations、public `EditorStore`和`EditorStoreDefinition`类型不出现getter/runtime port/registry/coordinator成员。

**Verification:** U1+U2 atomic tranche完成后，Store contract tests证明facade instance边界、serializable state、private runtime scope、runtime bypass resistance、event ordering与两种dispose/recreate；不存在为了单独通过U1而保留的legacy writable state。

### U2. Migrate the Complete Store Action and Document Lifecycle Catalog

**Goal:** 把所有Vue persistent action映射到共享Command/facade ports，删除独立history、direct mutation helpers与ambiguous document apply，并保持typed results和selection ownership。

**Requirements:** R8-R11、R18-R19；F2、F5；AE3、AE6-AE7、AE11。

**Dependencies:** U1。

**Atomic tranche:** U2是U1的同一交付与验证门槛；U1只是先执行的架构子步骤。不得在U2完成前单独标记U1完成、运行最终U1 gate或提交保留legacy writable state的中间方案。

**Files:**

- Modify `packages/editor/src/stores/editor/actions/index.ts` and persistent actions under `packages/editor/src/stores/editor/actions/`.
- Complete `packages/editor/src/stores/editor/actions/actionContext.ts` and bind all public actions without importing inferred `EditorStore` back into leaf modules.
- Remove `packages/editor/src/stores/editor/actions/history.actions.ts`.
- Replace `packages/editor/src/stores/editor/actions/document.actions.ts` with explicit import/reset/export adapters or remove it after moving methods into the setup store.
- Modify or remove `packages/editor/src/stores/editor/factories.ts`, `normalize.ts`, `clone.ts`, `constants.ts`, `equality.ts`, `geometryOps.ts`, and `layerOps.ts` once no runtime callers remain.
- Preserve/minimally redirect `packages/editor/src/stores/editor/pipe.ts` while `packages/editor/src/canvas/stage/**` still consumes it.
- Replace `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts` with `packages/editor/src/__tests__/editor-store-command-catalog.test.ts`.

**Approach:**

- 用package-private action factory/context替换options-store action的`this: EditorStore`耦合；context只暴露facade execute/navigation/session ports、latest snapshot getter和preview invalidation/recovery ports，不暴露Manager或writable document。
- 以Command Coverage Map建立显式action adapter table；setup store只返回绑定后的public functions。每个entry固定targets/payload，调用一个factory和一次facade execute/navigation/reset，返回原始typed result或窄化changed output。
- session-only actions只调用facade setters/copy；paste调用facade以保留paste count和selection hint；delete/nudge/visibility等persistent hotkey targets在action entry冻结。
- add node/pipe/duplicate/paste caller只从changed output读取ID或依赖facade selection；删除Canvas/UI内manual selection follow-up。
- `exportDocument()`直接委托facade detached export；`importDocument(parsed)`创建replace Command；`resetDocument(document, reason)`先触发store-wide preview invalidation再走facade lifecycle reset。
- 任一factory throw转换为与UI可处理的structured failed，并触发对应canonical recovery；不得execute第二次。failed/no-op不应用hint、不清redo。
- action迁移与reference scan完成后删除legacy helpers；不为shadow tree做越界清理。

**Patterns to follow:** editor-core root command factories与`HeadlessEditor`typed ports；已完成React command catalog作为覆盖核对清单。

**Test scenarios:**

1. 表驱动覆盖每个旧persistent action到exact shared factory/command type；一次action只有一次execute，targets不会因execute期间selection变化而改变。
2. add node/pipe、paste、delete、geometry/layer/appearance/binding/rule/dataset commands各形成一个原子history entry，结果union不被吞成`void/null`。
3. selection hint只在changed后由facade应用；failed/no-op/add missing material不手工选择、不清redo、不增revision/event。
4. user import changed可undo，equal import no-op；宿主首次项目load与后续host reset都清history/merge并携带reason，equal reset不发document event；仅facade内建default document从revision 0开始且不发event。
5. session selection/tool/snapping/materials/copy改变view但不改document revision/event/history。
6. public store与source scan中`history`、checkpoint、ambiguous apply、raw mutator imports和`addDemoNode`为零；仅明确保留的shadow pipe helper例外有引用证据。

**Verification:** Command catalog和negative scans证明所有Vue store persistent writes已收敛到facade，legacy independent history与direct mutation helpers不再构成production bypass。

### U3. Rebuild CanvasHost and Vue Stage Sync Around Completed Intents

**Goal:** 让每个CanvasHost在Shell owner下以独立registration注册required cancellation，只把Stage completed intents翻译成Commands，并以detached增量sync/force recovery渲染canonical + control projection。

**Requirements:** R12-R15；F3；AE4-AE6。

**Dependencies:** U1-U2、已完成父U6。

**Files:**

- Modify `packages/editor/src/canvas/CanvasHost.vue`.
- Create `packages/editor/src/canvas/stageSync.ts` as the CanvasHost adapter; it is not part of the legacy `canvas/stage/**` shadow tree.
- Modify `packages/editor/src/app/resolveEditorUiTheme.ts` to import `StageUiTheme` from the editor-core public root instead of the shadow tree.
- Create `packages/editor/src/__tests__/canvas-host-stage-bridge.test.ts`.
- Create `packages/editor/src/__tests__/stage-sync-readonly-boundary.test.ts`.

**Approach:**

- CanvasHost从Shell scope取得stable owner identity，创建Stage后注册该handle的同步`cancelActivePreview()`并获得独立registration cleanup；同owner多个CanvasHost不会覆盖。unmount先取消自己的preview、unregister，再destroy。selection/tool/document mutation/navigation/import/reset由registry取消全部handles；mode/editability变化只取消该owner的handles。
- 删除canvas/nodes deep watch；集中使用`stageSync`按documentRevision、projectionRevision和source identity决定canvas/nodes/snapping/binding/material/UI setter。所有输入clone/detach，applied state只属于该CanvasHost。
- completed visual patches分类：全部只有`x/y`时构造move command；含width/height/rotation/scale等transform字段时构造transform command；混合或未知字段返回failed/recovery而不猜测。text、pipe draw/edit、material drop分别映射一个typed action。
- 删除drop/add pipe后的manual selection。changed由facade hint和projection transition同步；failed/no-op/factory throw/unknown patch调用explicit force canvas/nodes，从latest canonical恢复。
- `mode !== EDIT`同步设置display mode、SELECT tool与空selection，并在每个persistent callback入口再次guard，避免mode切换与late terminal竞态。

**Patterns to follow:** 父U6 required cancel ordering；`packages/editor-react/src/utils/stageSync.ts`的行为分类，仅作为参照；Vue独立实现typed sync helper。

**Test scenarios:**

1. 多次drag/transform preview不触发store action；completed pure move/mixed transform各一个command/event/history，cancel零command。
2. text/pipe draw/pipe edit/material drop各只调用一个typed action；changed selection由facade hint产生，CanvasHost不额外选择。
3. failed/no-op/factory throw/unknown visual patch执行至多一次并force canonical setter，即使revision/reference未变；redo、selection和event不变。
4. 传入每个Stage setter的canvas/nodes/snapping/binding/material/UI对象可被测试Stage修改，但facade export/revision/undo不变。
5. 两个CanvasHost在同store及同owner分别注册时不互相覆盖；全局reset/undo取消全部active previews，owner A的mode change只取消A，卸载A只取消/销毁A，B仍可提交。旧unregister不得清除同owner的新registration。
6. display mode一律SELECT + empty selection，persistent callbacks与late edit terminal均不执行。
7. repeated cancel/unregister/destroy幂等，resize RAF、ResizeObserver和watchers全部cleanup，无unmount callback。

**Verification:** Canvas bridge tests证明one terminal/one Command、owner/Stage-registration registry、readonly boundary、force recovery与non-edit gating；production不再deep-watch canonical canvas/nodes。

### U4. Cut Over EditorShell, Toolbar, Hotkeys, Public API, and Playground

**Goal:** 迁移Vue shell层的materials/runtime derivation、toolbar import、hotkey window lifecycle、public exports与playground consumers，关闭legacy public surface而不扩大EditorShell产品API。

**Requirements:** R4-R5、R9-R11、R14、R22-R23；F1、F5、F7；AE2、AE7、AE11-AE12。

**Dependencies:** U1-U3。

**Files:**

- Modify `packages/editor/src/app/EditorShell.vue`.
- Modify `packages/editor/src/app/components/EditorToolbar.vue`.
- Modify `packages/editor/src/app/composables/useGlobalHotkeys.ts`.
- Modify `packages/editor/src/stores/editorStoreContext.ts`.
- Modify `packages/editor/src/index.ts`.
- Modify `packages/editor/src/__tests__/useGlobalHotkeys-thin-wrapper.test.ts`.
- Modify `packages/editor/src/__tests__/editor-public-api-compat.test.ts`.
- Modify `packages/editor/src/__tests__/editor-index-export-parity.test.ts`.
- Modify `apps/playground/src/App.vue`.
- Modify `apps/playground/src/__tests__/playground-core-migration.smoke.test.ts`.

**Approach:**

- EditorShell创建stable owner scope并向CanvasHost/descendant control context提供；`storeId`只在setup时解析，后续prop变化不热切换。Shell unmount清理own owner/hotkey/connector，不dispose共享store。
- materials仍通过facade session setter；required binding keys与runtime datasets从同一canonical detached export/documentRevision派生，避免readonly cast和不同revision混合。
- Toolbar读取typed capabilities，import在命令外完成picker/read/parse，然后调用`store.importDocument()`；取消/失败不checkpoint、不reset。PNG/export/zoom保持external/session-only。
- `useGlobalHotkeys`只组合core window controller、live guards和`store.dispatchHotkeyAction()`；一个启用hotkey的Shell mount一个window listener，cleanup移除相同callback。本文不增加跨Shell焦点仲裁；同页共享store时，宿主继续按现有集成约束只为一个Shell启用hotkeys。
- Root export保留store factory/types但删除legacy history/document action types。Playground demo node改用公开`addNodeFromMaterial` typed result，不增加demo专用core/store action。
- 不新增`EditorShell`document props/emits；public subscription由宿主取得相同store后调用。

**Patterns to follow:** core `createWindowHotkeysController()`；现有store context/fallback与dynamic ID behavior；当前playground作为public consumer。

**Test scenarios:**

1. hotkey hook只创建一个core controller/window callback并在cleanup移除；editable/native selection/display/disabled guards保持，copy session-only，persistent action只dispatch一次。
2. 单个启用hotkey的Shell只注册一次并只dispatch一次；同页共享store的第二个Shell设置`hotkeys=false`时不注册/dispatch，卸载任一Shell不会移除另一Shell的listener。
3. Toolbar valid import一条replace command且可undo；picker cancel/read/parse/validation failure零checkpoint/reset/event；export/PNG不进history。
4. 同Pinia同ID的后挂载Shell不reset已有document；storeId prop运行时变化不热切换；unmount一个Shell不dispose共享store。
5. public root/declarations与playground不引用history/checkpoint/apply/`addDemoNode`；playground使用公开action的typed changed result。
6. `subscribeDocumentChanges()`的callback读取latest store值，unsubscribe/unmount后不再调用；显式store dispose后旧subscription inert。

**Verification:** Shell/hotkey/public/playground tests通过，legacy public consumer为零，同ID multi-Shell的hotkey与lifecycle行为有明确证据。

### U5. Establish the Store-Scoped Control Coordinator and Stage Projection

**Goal:** 建立所有Vue persistent controls共享的owner-aware session state machine、typed Stage projection与完整取消矩阵，消除late terminal与多Shell互相误取消。

**Requirements:** R13、R15-R19；F4；AE5-AE6、AE8-AE9。

**Dependencies:** U1、U3-U4。

**Files:**

- Create `packages/editor/src/stores/editor/controlDraftCoordinator.ts`.
- Create `packages/editor/src/stores/editor/stageProjection.ts`.
- Create `packages/editor/src/app/composables/useControlDraftSession.ts`.
- Modify `packages/editor/src/stores/editor.store.ts` and `editorStoreContext.ts` for private owner/control/runtime ports without expanding root `EditorStore`.
- Modify `packages/editor/src/canvas/CanvasHost.vue` and `canvas/stageSync.ts` to consume projection revision.
- Create `packages/editor/src/__tests__/control-draft-lifecycle.test.ts`.
- Create `packages/editor/src/__tests__/store-stage-projection.test.ts`.

**Approach:**

- coordinator保持单个active token，字段包含owner、generation、target identity、field key、baseline source identity、dirty flag和optional projection descriptor；不把token或descriptor作为writable Pinia state返回。
- `begin`只在值实际变化时创建session；新begin先取消旧session。`preview`只接受当前token并递增JSON-safe projection revision；`commit/cancel`先原子关闭token，再调用外部command或恢复逻辑。
- 定义first-terminal规则：change/release/keyup/blur/Enter中首个匹配generation者赢；Escape/pointercancel/context invalidation/target removal/unmount关闭generation，后续native terminal忽略。
- 定义restore vs discard：用户取消在canonical仍是baseline时恢复baseline；外部document/navigation/reset采用latest canonical；changed self-commit在同步document event到达前已settled，不被误取消。
- typed Stage projection只表达可预览字段和JSON-like值，不包含function/DOM/Stage/Konva/mutator；对多个CanvasHost输出相同projected view，使共享store的preview可见一致。
- failed/no-op清projection并单独产生一次view transition以恢复；changed清projection与facade commit合并为一次transition，不能先闪回canonical再commit。

**Patterns to follow:** 已完成React control coordinator的behavior matrix；父U6 Stage owner-settle-before-callback；Vue effect-scope与provide/inject owner ownership。

**Test scenarios:**

1. focus后无值变化再blur不begin/commit；多次preview不改export/revision/history/event，projection revision只在实际preview变化时增加。
2. change、pointerup、keyup、blur、Enter连续到达时首个terminal执行一次；factory/execute同步通知不复活token。
3. Escape、pointercancel、另一个field begin、selection/target/document change、undo/redo/import/reset/remove与store dispose逐项取消；owner mode/editability/unmount只取消其own token，所有late terminal inert。
4. owner A旧cleanup不能取消owner B的新generation；A/B CanvasHosts同时看到store-scoped projection；A unmount不清B-owned token。
5. changed commit清projection并只有一次combined transition；failed/no-op清projection并恢复latest canonical，不retry、不hint、不改redo。
6. nested canvas/node/pipe/binding/rule projection应用到detachedStage值，`exportDocument()`、required keys与connector signature始终只看canonical。

**Verification:** Coordinator和projection unit tests覆盖generation、owner ownership、first-terminal、完整cancel matrix、changed transition合并与failed recovery，后续controls只需适配领域payload。

### U6. Migrate Canvas, Geometry, Appearance, and Pipe Controls

**Goal:** 按Control Matrix迁移基础视觉与几何controls，确保离散字段立即提交、文本数字在terminal提交、颜色只预览后单次提交。

**Requirements:** R8-R9、R16-R19；F2、F4；AE6、AE8-AE9。

**Dependencies:** U2、U5。

**Files:**

- Modify `packages/editor/src/app/components/panels/CanvasSettingsPanel.vue`.
- Modify `packages/editor/src/app/components/panels/MultiSelectionPanel.vue`.
- Modify `packages/editor/src/app/components/panels/node/NodeGeometryPanel.vue`.
- Modify `packages/editor/src/app/components/panels/node/NodeAppearancePanel.vue`.
- Modify `packages/editor/src/app/components/panels/node/PipeStylePanel.vue`.
- Modify `packages/editor/src/app/composables/useGeometryDraft.ts`.
- Create `packages/editor/src/app/composables/usePipeStyleDraft.ts` if pipe numeric/text state cannot cleanly reuse the generic session adapter.
- Create `packages/editor/src/__tests__/panel-control-lifecycle.test.ts`.
- Modify related existing panel characterization tests under `packages/editor/src/__tests__/`.

**Approach:**

- 逐字段登记control type和command mapping，不用“panel整体保存”。Canvas size/grid number、geometry、opacity/stroke width、pipe speed/text使用local draft + blur/Enter；toggle/select/button立即执行单字段command。
- canvas/node/pipe color的native `input`只更新local value与typed Stage projection；native `change`、pointer/keyboard completion或blur中第一个terminal构造一个command。Escape/pointercancel恢复并屏蔽late change。
- geometry terminal固定selection/targets，区分move与transform；multi-selection buttons保持one-intent/one-command。target不再存在、render type变化或mode失去editable时discard stale draft。
- pipe flow相关字段terminal从latest canonical pipe补齐必要sibling，只提交最小style patch；颜色projection与flow draft共享coordinator，另一个field begin会取消前者。
- invalid parse、normalization no-op、missing target与validation failed都回到canonical并保留当前已有feedback/focus行为，不自动retry；本文不新增validation UI。

**Patterns to follow:** current domain parsing/geometry behavior；U5 generic lifecycle；React对应controls的behavior tests只作语义核对。

**Test scenarios:**

1. 每个text/number字段覆盖blur一次、Enter一次、Escape + late blur零次、focus-no-change零次、invalid值零history且恢复canonical。
2. 每个checkbox/select/button只提交自己字段/intent一次，不把同panel另一个dirty input带入payload。
3. canvas/node/pipe color在input期间control与全部Stage预览、export/revision/event不变；mouse/touch/keyboard/programmatic terminal首个只commit一次。
4. selection/target/mode/document/undo/reset/unmount取消geometry/appearance/pipe session，late terminal不复活已删除target。
5. multi-node move/transform/align/distribute/match-size各一个history entry；failed/no-op保持redo并恢复visible values。
6. multi-Shell中A编辑color时B看到projection；B开始另一个field取消A，A后续blur不提交。

**Verification:** Panel lifecycle tests逐行覆盖Canvas/geometry/appearance/pipe matrix，production template不再在`@input`直接执行persistent action或提交whole panel。

### U7. Migrate Device, Data Binding, and Runtime Rule Controls

**Goal:** 把业务字段、binding与三类runtime rules迁入共享coordinator和field-scoped Commands，避免whole-object draft覆盖与嵌套color terminal重复提交。

**Requirements:** R8、R16-R19；F2、F4；AE6、AE8-AE9。

**Dependencies:** U2、U5-U6。

**Files:**

- Modify `packages/editor/src/app/composables/useDeviceDraft.ts`.
- Modify `packages/editor/src/app/composables/useDataBindingDrafts.ts`.
- Create `packages/editor/src/app/composables/useRuntimeRuleDrafts.ts`.
- Modify `packages/editor/src/app/components/panels/node/DeviceBindingForm.vue`.
- Modify `packages/editor/src/app/components/panels/node/NodeBusinessPanel.vue`.
- Modify `packages/editor/src/app/components/panels/node/DataBindingsPanel.vue`.
- Modify `packages/editor/src/app/components/panels/node/DataBindingCard.vue`.
- Modify `packages/editor/src/app/components/panels/node/NodeBlinkRulesPanel.vue`.
- Modify `packages/editor/src/app/components/panels/node/NodeColorRulesPanel.vue`.
- Modify `packages/editor/src/app/components/panels/node/NodeWeakeningRulesPanel.vue`.
- Create `packages/editor/src/__tests__/business-control-lifecycle.test.ts`.

**Approach:**

- device ID/name分别维护field draft；terminal从latest canonical device info补齐另一个字段，只提交edited field语义，selection/node/mode/document改变取消。
- binding add/remove每次一个Command；toggle/select立即field-scoped；text/number blur/Enter；color input使用nested binding Stage projection。任何terminal不得序列化同binding其他dirty draft。
- 三个rule panels改用统一`useRuntimeRuleDrafts`，token target包含node/rule/case/field。rule mode/toggle/select立即提交；case text/number/color按draft/continuous协议。
- binding/rule/node被删除、顺序变化、selection切换或undo/reset时，从latest canonical按stable IDs重建draft map并取消不存在token；不得按array index把旧draft附到新对象。
- command changed output只更新必要local focus/selection；failed/no-op/missing target恢复受影响字段，不重建并提交整个对象。

**Patterns to follow:** core binding/rule command factories；U5 token model；existing stable IDs与UI feedback。

**Test scenarios:**

1. device ID/name dirty sibling隔离；blur/Enter一次，Escape/selection change/target remove + late blur零commit。
2. binding toggle/select立即提交一个field；另一个dirty text/color不进入payload。text/number/color分别满足draft/continuous terminal规则。
3. blink/color/weakening rule的mode/toggle/select与case fields逐类覆盖；nested color preview不改document且首terminal一次。
4. binding/rule CRUD每button一个history entry；remove后late terminal inert，undo恢复对象但不恢复旧draft token。
5. external document change/reorder按ID协调draft，不按index串位；failed/no-op保持redo并恢复latest canonical sibling。
6. multi-Shell owner ownership和另一个field begin取消规则与U5一致。

**Verification:** Business control tests证明device/binding/rule完整inventory、field isolation、stable-ID reconciliation与nested projection；旧whole-object commit helper已删除或只保留纯draft解析职责。

### U8. Migrate Dataset Drafts, Connector Reconciliation, and Close Vue Gates

**Goal:** 完成runtime dataset UI/control lifecycle和connector canonical dependency迁移，并执行Vue package/playground的自动化与真实浏览器收尾。

**Requirements:** R16-R23；F4、F6；AE6、AE8-AE10、AE12。

**Dependencies:** U4-U7。

**Files:**

- Modify `packages/editor/src/app/composables/useRuntimeDatasetDrafts.ts`.
- Modify `packages/editor/src/app/composables/useRuntimeDatasetPolling.ts`.
- Create `packages/editor/src/app/composables/runtimeDatasetPollingSignature.ts` as a pure package-private canonicalizer.
- Modify `packages/editor/src/app/composables/useRuntimeDatasetTestSession.ts` only where readonly/result props or cleanup generation require it.
- Modify `packages/editor/src/app/components/datasets/DataSourcesDrawer.vue`.
- Modify `packages/editor/src/app/components/datasets/DatasetList.vue`.
- Modify `packages/editor/src/app/components/datasets/DatasetRequestForm.vue`.
- Modify `packages/editor/src/app/components/datasets/DatasetMappingForm.vue`.
- Modify `packages/editor/src/app/components/datasets/DatasetTestPreview.vue` only if readonly/runtime result wiring requires it.
- Modify `packages/editor/src/app/EditorShell.vue`.
- Modify `packages/editor/src/__tests__/runtime-dataset-drafts.test.ts`.
- Preserve and update `packages/editor/src/__tests__/runtime-dataset-polling.test.ts` as the real timer/fetch/core-connector integration test.
- Create `packages/editor/src/__tests__/runtime-dataset-polling-lifecycle.test.ts` for mocked lifecycle/signature/generation orchestration.
- Modify `packages/editor/src/__tests__/runtime-dataset-test-session.test.ts`.

**Approach:**

- dataset single-line text/number/entry drafts接入shared coordinator；terminal只重建当前dataset的edited field/entry against latest canonical dataset，不在任意blur提交整份stale draft。`bodyJson`作为multiline subtype：Enter插入换行且不terminal，blur提交一次，Escape取消。
- enabled、method、mapping mode、include-required-keys和entry enabled立即field-scoped command；add/remove/duplicate/reorder/entry CRUD每button一个command，只在changed output后更新local selected dataset。
- dataset switch/remove、mode/editability、document revision、undo/redo/import/reset、drawer/owner unmount取消active dataset draft。External canonical update按stable dataset ID重建draft map并保留仍存在的selected ID。
- Shell在每个documentRevision上取得一份detached export，并从同一份文档派生datasets与required keys。纯canonicalizer保留enabled datasets及其name、datasets内部query/header entries的语义顺序，忽略disabled datasets，对required keys dedupe/sort、variables按key稳定化，并覆盖完整active request/mapping/poll interval。
- Connector lifecycle key就是该value-semantic signature；`fetch`、normalized `minFlushIntervalMs`与callbacks沿用当前API，在composable construction时固定而不转成新的reactive contract。selection、preview、callback closure identity与无关document changes不得restart。
- signature变化先dispose/abort old connector再start next generation。每个callback检查current generation与mounted owner；旧values/error/conflict全部丢弃。test session和connector runtime output只更新local/runtime binding values。
- 清理所有timer/in-flight/listener，运行static inventory、package/playground/core gates与Vue-only browser smoke；不提前创建父U9 shared fixture或修改React/docs。

**Patterns to follow:** core runtime connector；当前dataset test-session外部副作用边界；已完成React semantic-signature behavior。

**Test scenarios:**

1. dataset discrete字段一次一个command且不提交其他dirty fields；single-line text/number/entry字段blur或Enter一次，Escape/late blur零次；`bodyJson` Enter插入换行且零commit，blur一次commit，Escape取消。
2. dataset switch/remove/undo/redo/import/reset/mode/unmount取消dirty draft并从latest canonical重建；removed target不会被baseline复活。
3. add/duplicate changed output选择新dataset；failed/no-op不移动selected dataset。remove/reorder/entry CRUD各一个history entry。
4. selection、materials、binding values、control preview、node move、canvas change、disabled dataset编辑和required-key顺序等signature等价变化不stop/start connector。
5. active dataset ID/name/request/mapping/required-key/variable改变，以及undo、redo和host reset在semantic signature实际变化时各cleanup一次old connector并start一次；construction-time fetch/flush/callback options不建立动态watch，始终先dispose后start且最多一个active generation。
6. old generation late values/error/conflict在切换、disable、unmount与dispose后丢弃；current generation结果正常合并base binding values。
7. connector request/result/error/conflict、test variable/result与poll tick不改变document revision/event/history，也不形成feedback restart。
8. 真实integration test继续覆盖timer、fetch、placeholder与binding values输出；mock lifecycle test单独覆盖semantic equality、stop-before-start与late generation。Vue package/playground public consumers不含legacy symbols且all gates通过。

**Verification:** Dataset lifecycle与generation tests通过，Vue package/playground automated/build/browser gates关闭；剩余工作仅为父U9明确拥有的cross-framework parity与docs。

## Verification Contract

### Baseline Note

- 计划调研未执行测试或typecheck，因为当前shell为Node `20.20.2`，低于仓库要求的Node `>=22`。实施者必须切换合规Node版本后建立baseline。
- 父U5/U6 breaking cutover已经让Vue legacy imports、direct mutators和Stage mocks成为预期迁移输入；不得用这些baseline failures跳过任何Vue-specific gate。
- U8结束时Vue package和Vue playground必须独立全绿；父U9才声明全workspace与React/Vue shared parity全绿。

### Focused Automated Gates

| Gate | Test scope | Proves |
| --- | --- | --- |
| Store facade | `editor-store-facade`、`editor-store-notifications` | Pinia identity、private facade、serializable state、event exactness、dispose。 |
| Command catalog | `editor-store-command-catalog` | 完整action mapping、typed result、selection hint、import/reset与negative surface。 |
| Canvas bridge | `canvas-host-stage-bridge`、`stage-sync-readonly-boundary` | completed intent mapping、multi-owner/multi-registration cancel、force recovery、clone boundary。 |
| Shell/hotkeys/public | hotkey、public API、index export、playground smoke tests | core hotkey lifecycle、breaking exports、public consumer与shared Shell lifecycle。 |
| Control coordinator | `control-draft-lifecycle`、`store-stage-projection` | generation/owner ownership、first terminal、cancel matrix、projection isolation。 |
| Persistent panels | panel/business control lifecycle tests | Canvas/geometry/appearance/pipe/device/binding/rule field semantics。 |
| Runtime datasets | dataset draft、polling lifecycle、test session tests | field isolation、semantic signature、cleanup order与late generation guard。 |

### Package and Build Gates

| Gate | Required command | Exit condition |
| --- | --- | --- |
| Vue full tests | `pnpm --filter @ek-aiot/2d-editor test` | package tests通过，无leaked timers/listeners/unhandled Vue warnings。 |
| Vue typecheck | `pnpm --filter @ek-aiot/2d-editor typecheck` | strict readonly/public result types通过，无`any`或legacy imports。 |
| Vue build | `pnpm --filter @ek-aiot/2d-editor build` | ESM/declarations/style生成，core/Vue/Pinia/Konva externalization保持。 |
| Playground tests | `pnpm --filter playground test` | public action/store-ID/sample wiring通过。 |
| Playground typecheck | `pnpm --filter playground typecheck` | breaking consumer全部更新。 |
| Playground build | `pnpm --filter playground build` | Vite production build成功。 |
| Core regression | `pnpm --filter @ek-aiot/2d-editor-core test` | 父U5/U6 facade与Stage contract未被Vue迁移破坏。 |
| Lint | `pnpm lint` | 全仓ESLint零error。 |
| Format | `pnpm format:check` | 全仓Prettier校验通过。 |

### Static Boundary Gate

- `packages/editor/src`与`apps/playground/src`不得出现manual checkpoint/history actions、ambiguous `applyDocument`、`addDemoNode`、raw persistent mutator imports或对canonical canvas/nodes/datasets的直接赋值。
- `editor.store.ts`返回的state不得含history、canonical document object、facade snapshot、function、Map/Set、Stage、connector或control token；`JSON.stringify(store.$state)`必须成功。Package-private runtime port不得出现在root exports或public `EditorStore`类型中。
- `CanvasHost.vue`不得deep-watch canonical canvas/nodes，不得在add node/add pipe/paste后手工selection；`stageSync`不得从history length/timestamp推断document change。
- `useGlobalHotkeys.ts`不得调用pure resolver后自建action switch；必须只组合core window controller、live getters与facade dispatch。
- control preview descriptor不得包含function/DOM/Stage/Konva/object mutator，不得被`exportDocument()`、required-key计算或dataset connector读取。
- Static mutation/import bypass scan排除`packages/editor/src/canvas/stage/**`shadow tree，因为它仍被`src/**/*.ts`纳入typecheck但不是当前CanvasHost runtime owner；U8不得给该树新增依赖。`resolveEditorUiTheme.ts`等runtime外部引用改用editor-core public types；除shadow tree仍引用的`stores/editor/pipe.ts`外，无引用legacy mutation helpers应删除。
- 本计划diff不得修改`packages/editor-react/src/`、shared parity fixtures或architecture/integration docs。

### Behavioral Browser Gate

这是Vue-only、diff-scoped smoke，不替代父U9的React/Vue cross-framework closure。在Node `>=22`启动Vue playground，以真实browser自动化完成以下主链路，并在`390x844`、`640x900`、`641x900`和`1280x900`固定视口保留截图；`640/641`覆盖真实断点两侧：

1. mouse与`pointerType=touch`分别drag/resize node：preview期间export/status不变，terminal只增加一次；Escape、pointercancel与lost pointer capture分别取消另一gesture，render恢复且late pointerup不提交。
2. mouse/touch、keyboard与programmatic native events修改node/canvas/pipe color：input期间Canvas预览而document不变；首个change/blur/keyboard terminal只提交一次；Escape后恢复，late terminal无效。
3. 编辑geometry/device/binding/rule/dataset text-number字段：Enter与blur各验证单commit，Escape与selection/mode切换验证cancel和field isolation。
4. paste/add node后由facade选择新node，undo移除且不恢复旧selection；redo恢复document。
5. JSON import成功后可undo；取消picker或invalid JSON无document change。
6. 两个共享store ID的EditorShell同时挂载：编辑同步、Stage projection一致，卸载一个不影响另一个；按既有集成约束只为其中一个启用hotkeys。
7. Display模式dataset connector使用current canonical配置；编辑dataset后undo/redo可观察cleanup/restart，late old result不覆盖current values且runtime output不增加history。
8. 四个视口中toolbar、sidebar、drawer、labels与buttons无overflow/overlap，Canvas仍可操作；本计划不改变视觉设计，只防止迁移造成布局与交互回归。

### Contract Audit

- 对Command Coverage Map逐行从Vue caller追踪到shared factory/facade port，确认每个persistent path只有一个execute/navigation/reset call。
- 对Control Classification Matrix逐行记录对应test；每个persistent color input有preview/terminal/cancel evidence，每个text/number与discrete control有正确owner。
- 对Notification and Recovery Matrix逐行证明event、Vue transition、selection与recovery结果，不能只用最终document equality推断调用次数。
- 对owner/Stage lifecycle验证attach、同owner多registration、store-global cancel、owner-local cancel/unregister、旧cleanup不清新registration、Shell unmount、`store.$dispose()`后同Pinia recreate，以及`disposePinia()`后只在新Pinia recreate；不得只测试单Shell happy path或在disposed Pinia上继续useStore。
- 对connector signature逐字段核对request/mapping/order/variables/required keys/fetch options，并验证excluded fields不会重启。
- 记录父U9 handoff：Vue public store与React Controller对同一core contract的行为证据已就绪，但shared trace fixture和docs尚未在U8声明完成。

## Definition of Done

### Global Completion

- 本计划U1-U8全部完成；每个Pinia store实例只私有组合一个`HeadlessEditor`，Manager仍是document/history/revision/event唯一权威，Vue没有writable canonical副本或manual history。
- dynamic store-ID语义保持：同Pinia同ID共享、跨Pinia隔离；Shell unmount只释放owner，显式dispose完整释放并可干净重建。
- `$state`为JSON-safe，document/session/capability是readonly computed projection且不能被`$patch`/nested mutation绕过；document/view revisions分离。
- changed、no-op、failed、session、listener ordering与reentry满足Notification Matrix；每个changed只产生一次document event和一次coherent Vue transition。
- 所有persistent store/Canvas/panel/dataset entry points使用shared Commands或facade navigation/reset，targets/payloads显式，typed results不被`void/null`吞掉。
- Stage preview/cancel/completed协议与父U6一致；多CanvasHost registry、non-edit guard、detached inputs、failed/no-op force resync和cleanup顺序均有证据。
- 全部persistent controls按完整inventory归类；store-scoped owner-aware session、baseline、generation latch、first terminal、field isolation和cancel matrix均有focused evidence。
- control Stage projection只服务render；export、connector、required keys、document events和history永远观察canonical document。
- hotkey composable只组合core window controller与facade dispatch；单Shell window lifecycle和disabled secondary Shell有证据，public store subscription与cleanup稳定。
- runtime dataset connector只随committed semantic inputs reconcile；cleanup-before-start、generation guard和external-effect隔离成立。
- Vue root/declarations、production/tests/playground中legacy symbols与compat aliases为零；dead helpers删除，shadow pipe exception有明确引用。
- Vue package与playground tests/typecheck/build、core regression、lint、format和Vue-only browser gate全部通过；未将父U9 shared parity/docs混入或错误声明完成。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | 作为U1+U2 atomic tranche的前置子步骤建立facade、JSON-safe state、readonly projection、event buffering与dispose wiring；不得独立标记完成。 |
| U2 | 完成同一atomic tranche：全部actions迁移后，U1 store gates与U2 command/result/import/reset/negative API gates共同通过。 |
| U3 | CanvasHost terminal一Command、cancel零Command、multi-owner/multi-registration registry、force canonical resync和Stage clone boundary成立。 |
| U4 | Shell/public subscription、core hotkey thin wrapper、breaking root exports和playground consumers全部迁移。 |
| U5 | Store-scoped coordinator、owner generation、typed projection、first-terminal latch与完整cross-context cancel成立。 |
| U6 | Canvas/geometry/appearance/pipe controls逐项满足immediate、draft或continuous协议。 |
| U7 | Device/binding/rule field-scoped commits、nested projection、stable-ID reconciliation与readonly types成立。 |
| U8 | Dataset draft、semantic connector reconciliation和late generation guard成立，全部Vue automated/build/browser gates关闭。 |

### Parent Plan Handoff

- 父U9直接使用本父U8细化计划产出的Vue public store actions/subscription与父U7产出的React Controller；两端都先通过显式host reset建立同一frozen baseline，再从该点运行intent sequence并比较export、canUndo/canRedo、document revision delta、selection filtering与event operation/type/count。不得假定Vue具有未定义的initial-document factory option。
- 父U9执行全workspace typecheck/build/lint/format，更新`docs/architecture.md`、`docs/decisions.md`与`docs/integration.md`，说明facade ownership、Pinia serialization、event union、owner/Stage-registration cancellation、control restore/discard与connector semantic signature。
- 父U9评估并处理`packages/editor/src/canvas/stage/**`shadow tree及`stores/editor/pipe.ts`最终归属；U8不得因清理该树扩大当前迁移风险。
- 父U9开始前确认Vue static negative gate与Vue-only browser gate保持全绿，再把U7/U8 evidence合并为cross-framework parity结论。
