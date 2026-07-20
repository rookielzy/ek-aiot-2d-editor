---
title: Stage Preview, Commit, and Cancel Protocol - Plan
type: refactor
date: 2026-07-20
deepened: 2026-07-20
topic: editor-core-stage-preview-lifecycle
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u6
execution: code
---

# Stage Preview, Commit, and Cancel Protocol - Plan

## Goal Capsule

- **Objective:** 细化并完成父计划 U6，使 node drag、Transformer resize/rotate、pipe vertex edit 与 text overlay edit 都具有明确的 baseline、transient preview、单次 commit、restore cancel 和 canonical discard 协议，并通过一个 framework-agnostic Stage operation 供后续 host reset 与 teardown 使用。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract、KTD14 与 U6 是行为权威；本文以已完成的 U1-U5 代码为实施基线，只补足 Stage lifecycle，不改变 Command、Manager 或 callback payload contract。
- **Execution profile:** Deep；改动集中在 editor-core Stage，但跨越 DOM/window 事件、Konva Transformer、增量 node reconcile、异步 PNG 导出和多个重叠 terminal，任何遗漏都可能产生重复提交、陈旧覆盖或取消后视觉残留。
- **Stop conditions:** 如果实现必须改变 Stage callback payload、pipe draw 的既有完成语义、U1-U5 的 Command/Manager contract，或必须提前迁移 React/Vue document ownership 才能让 editor-core 自身通过，停止并回到父计划确认。
- **Tail ownership:** 实施者负责本文全部 U-ID、Verification Contract 与 Definition of Done；父 U7/U8 负责在 React/Vue host reset、selection/document context change 和 unmount 前调用新 Stage operation，父 U9 负责跨框架 browser parity 与架构文档收尾。
- **Open blockers:** 无。

---

## Product Contract

### Summary

Stage 中的连续编辑必须只在 Konva 或 textarea 中预览，首个有效完成事件最多发布一次现有 callback payload，任何取消都不发布 callback。
用户或上下文取消恢复会话开始时的 canonical baseline；新的 `setNodes()` 快照则直接取代本地 spatial preview，Stage 不得先恢复旧 baseline，也不得让迟到的 terminal 复活或覆盖 canonical 数据。
Text overlay 保留 blur 提交语义，包括窗口失活造成的 blur；公共取消、mode/tool/selection context invalidation、destroy 和目标失效仍以无提交取消结束。

### Problem Frame

U1-U5 已经让 completed Stage payload 可以由 shell 转换为 opaque Command，并让 Manager 成为 document/history/event 的唯一权威，但 Stage 自身仍没有完整的连续会话协议。
Node drag 只在 pointer state 中保存起点，现有 reset 只清字段和 guides，不恢复 Konva group；callback 发生后才清 session，因此同步 `setNodes()` 或 destroy 可以在旧 session 仍活跃时重入。
Transformer 只有 `transformend` handler，没有 `transformstart` baseline、active target 或 cancellation handle；Konva `10.2.0` 的 `stopTransform()` 会同步进入 `transformend`，错误的取消顺序会把取消变成提交。
Pipe vertex edit 已有 start points 和局部 cancel，但 restore 会重新读取可能已被 canonical sync 替换的 model；`setNodes()` 目前只 abort pipe drag，没有统一处理 node drag、Transformer 和 text target conflict。
Text overlay 已采用正确的“先清 active，再 teardown”局部 latch，但 window blur、mode/tool/context cancel 与 PNG export 的延迟 text patch 尚未形成一个无陈旧提交的完整矩阵。

### Requirements

**Shared session and terminal contract**

- R1. Node drag、Transformer、pipe vertex edit 与 text overlay 必须由各自 owner 持有 typed session，session 至少固定 canonical baseline、active target ID 集合和 terminal state，不把 Konva/DOM 引用写入 document、Manager 或 framework state。（parent R1, R4-R5, R12）
- R2. Pointer move、Konva transform 和 textarea input 只更新本地 projection，不调用 `onNodesVisualPatch`、`onPipeEditCommit` 或 `onNodeTextPatch`，也不创建 Command、history 或 document revision。（parent R12; parent F2）
- R3. Commit、restore cancel 与 canonical discard 必须遵守 first-terminal-wins；owner 在 callback、`stopTransform()`、DOM teardown 或外部同步之前先关闭 session，并在 completed callback 前完成 listener/DOM/guides/native state cleanup、render normalization 与 draw scheduling。Completed callback 是 owner 的最后一个副作用，返回后不得再访问 render、DOM 或 Stage；随后到达的 mouseup、pointerup、transformend、blur 或 key event 必须 no-op。（parent R7, R12-R13）
- R4. 只有完整、finite、normalized 且相对 baseline 实际变化的 final payload 才能回调一次；缺 callback、缺 target、部分 target 无效、unchanged 或 normalization 失败均不得发布 completed intent。（parent R7, R10-R12）
- R5. Callback 保持同步 `void` port；callback 抛错可以向外传播，但 Stage 必须已经处于 idle，不能留下可再次提交的 session。Manager failure/no-op 后的 canonical resync 由父 U7/U8 负责。（parent R4, R10-R11）

**Node drag and Transformer**

- R6. Node drag 只有越过 drag threshold 后才进入 active；开始时冻结完整目标集合及每个目标的 `x/y` baseline，取消恢复全部仍存在的 render，完成则以同一目标集合原子发布 final patches。（parent R7, R12; parent AE1-AE2）
- R7. Multi-node drag 中任一目标丢失、render 不可用或 final coordinate 非 finite 时，整次 gesture 不得降级为部分 callback；armed 但未越过 threshold 的状态可直接清理且无需 render rollback。（parent R7, R10, R12）
- R8. Transformer 在 `transformstart` 固定单一 target 及完整 visual baseline，过程只保留 Konva native preview；`transformend` 归一化 width/height/rotation/scale 后只发布一次 changed patch，unchanged transform 不回调。（parent R12; parent AE1-AE2）
- R9. Transformer 取消必须先关闭 session，再停止 Konva active transform，最后恢复 baseline 并 `forceUpdate()`；同步产生的 `transformend` 不得观察到有效 session。（parent R12）

**Pipe and text editing**

- R10. Pipe vertex drag 必须从捕获的 `startPointsWorld` 计算每一帧、restore 和 equality，不能在取消时重新读取可能已变化的 canonical model；valid changed completion 最多发布一次，少于两个 normalized finite points、invalid 或 unchanged 均不回调。（parent R7, R12）
- R11. Pipe double-click 插点、删点和 dogleg 调整仍是离散操作，不纳入连续 session；pipe draw draft 保留 Enter/double-click/既有 tool-transition 完成、Escape 取消和少于两个有效点不回调的现有行为。（parent R2, R7）
- R12. Text overlay 的 textarea 是唯一 transient projection；单行 Enter、多行 Ctrl/Meta+Enter 与 blur 提交 changed text 一次，Escape 恢复 initial text，Enter/Escape 后的后续 blur 必须 no-op。（parent R13）
- R13. Window deactivation 造成的 textarea blur 必须走 text commit；全局 window-blur handler 只取消 spatial session，不得抢先取消 active text overlay。（parent R13）
- R14. PNG export 若遇到 active text edit，必须在任何异步 canvas 工作和 temporary Stage mutation 前同步完成同一 text terminal；取得detached canvas后必须在进入`toBlob()` Promise前同步恢复temporary Stage layout。导出成功、失败、期间reset或destroy都不得在Promise settle时补发陈旧text callback或访问旧Konva references。（parent R8, R13）

**Context invalidation and canonical authority**

- R15. Escape、pointercancel 和 window blur 必须 restore node drag、Transformer 与 pipe vertex session，并清除 armed drag、selection marquee、panning 和 guides；只有 active Stage 消费 spatial Escape，idle 时继续遵守 editable-target guard。Wheel zoom、`setSize()`、`setCanvasConfig()`、`zoomBy()`、`resetView()` 与 `fitToWorld()` 等会改变 Stage/world mapping 的路径必须先 restore-cancel active spatial session，再改变映射；active text overlay不取消但必须按新映射刷新位置。（parent R12; parent AE2）
- R16. 实际 mode change、实际 tool change、active-target selection change、公开 Stage cancel 和 destroy 必须 restore 所有受影响的 active session；重复设置相同 mode/tool/selection 不得终止会话。（parent R4, R12-R13）
- R17. Tool change 必须取消 active text、node drag、Transformer 和 pipe vertex edit，但不得把统一取消错误地应用到 pipe draw 的既有 valid-draft completion path；public cancel、window blur 与 destroy 清理 pipe draw 时不提交。（parent R2, R12-R13）
- R18. `StageHandle` 必须公开一个同步、幂等、无 callback 的 cancellation operation，供父 U7/U8 在 host reset、document replacement 和 shell teardown 前恢复 active projection。（parent R4, R19）
- R19. 任一 spatial session 活跃时收到 canonical `setNodes()`，Stage 必须在 node reconcile 前 discard session 并直接采用 incoming snapshot；无论 active target 是否仍存在，都不得沿用旧 baseline 或重放迟到 terminal，目标被删除时尤其不得复活 render。（parent R1, R12, R19; parent AE2）
- R20. Text edit 仅在 incoming `setNodes()` 删除 active target、使其不再是可见可编辑文本或改变该 target 的 canonical text 时 discard；只更新无关节点时保留 textarea，并按新 render position 刷新 overlay。（parent R12-R13）
- R21. Selection sync 先按首次出现顺序去重，再以同一 normalized IDs 执行集合相等判断、state storage、outline、Transformer 与 pipe handle attach；只有新集合不再等于 active target 集合时才 restore cancel。Stage 自身 selection callback 的同集合 echo 不得误取消刚开始的 drag、Transformer、pipe 或 text session，也不得因重复 ID 误 detach Transformer。（parent R5, R12-R13）
- R22. `refreshMaterialDependentNodes()` 在 rebuild render tree 前必须 discard 依赖旧 render reference 的 spatial 与 text session，关闭 DOM/native state但不向即将销毁的旧 render恢复 baseline；新 tree只从当前 canonical nodes与material resolver建立。Destroy必须先完成 cancellation，再移除 DOM/window/Konva listeners并销毁Stage，迟到事件不得回调。（parent R1, R12）

**Architecture and evidence boundary**

- R23. Stage 继续只通过现有 callbacks 发布 completed intent，不得 import `CommandManager`、Command factories、HeadlessEditor、Pinia、Vue 或 React，也不得改变 selection、tool、viewport、snapping 和 runtime value 的非文档边界。（parent R1, R4-R5）
- R24. U6 必须以 owner-focused tests 证明每类 baseline/preview/commit/cancel/discard/duplicate-terminal，并以 `createStage` contract tests 证明 public cancel、canonical wrapper、mode/tool/selection、destroy 和 callback reentry 的组合顺序；mock-only wiring test 不能作为唯一行为证据。（parent R12-R13, R23）

### Key Flows

- F1. **Spatial commit:** owner 捕获 canonical baseline 和 target IDs；move/transform 只更新 render；terminal 校验完整 final；先关闭 session、完成辅助 UI 与 render cleanup，再把一个 existing callback payload作为owner最后一步发布。
- F2. **User or context cancel:** Escape、pointercancel、spatial window blur、mode/tool/selection invalidation 或 public cancel 命中对应active session；先关闭terminal latch，再恢复baseline；text window blur仍按F4提交，任何late terminal无重复callback。
- F3. **Canonical supersede:** `setNodes()` 在 node reconcile 前 discard spatial session；incoming nodes 更新/删除 render；旧 pointerup 或 transformend 因 session 已关闭而 no-op。
- F4. **Text terminal:** textarea blur/Enter 先关闭 edit 并 teardown，再更新 text render 与发布一次 patch；Escape/context cancel 恢复 initial text；window deactivation blur仍走 commit。
- F5. **Teardown/reset handoff:** shell 先调用 public Stage cancel，再执行 host reset/setNodes 或 unmount；Stage destroy 复用同一 cancel path并移除所有 listeners；Manager 与 framework state 始终在 Stage 外。
- F6. **Session begin reentry:** owner 在调用 selection/tool request 等外部 port 前完整安装 baseline 与 generation；外部调用返回后重新校验 generation、Stage alive、context 与 targets，失效时不得继续写 render或复活session。

### Acceptance Examples

- AE1. **Covers R2-R7.** Given 多节点 drag 已越过 threshold，when 连续发生多次 mousemove，then 只有 Konva group positions 变化且 callback count 为 0；when 首个 mouseup 到达，then 完整 target set 只发布一次 final patches，window mouseup 不再重复发布。
- AE2. **Covers R3, R6-R10, R15-R16.** Given drag、resize/rotate 或 pipe vertex preview 已改变 render，when Escape、pointercancel、window blur、mode/tool/selection invalidation 或 public cancel 发生，then baseline 完整恢复且 callback count 为 0；later mouseup/transformend 同样为 0。
- AE3. **Covers R8-R9.** Given Transformer 正在 resize，when cancellation 先使 session terminal 再调用 `stopTransform()`，then Konva 同步发出的 `transformend` 不产生 patch，group/shape/outline 恢复 baseline，Transformer 与 render 尺寸一致。
- AE4. **Covers R10-R11.** Given pipe vertex 多次 preview，when final normalized points 有效且变化，then回调一次 detached points；when 少于两个点、非 finite、unchanged 或 target 缺失，then回调 0 次并恢复或采用 canonical rendering。
- AE5. **Covers R12-R14.** Given text overlay 已编辑，when Enter 后 blur 或 blur 后其他 terminal，then只回调一次；when Escape 后 blur，then回调 0 次并恢复 initial text；when window deactivation 触发 blur，then按 commit path 回调一次。
- AE6. **Covers R3-R5, R19-R20.** Given spatial preview 活跃，when callback 或外部同步立即调用 `setNodes()`，then旧 session 已关闭且 incoming snapshot成为唯一 rendering；when incoming snapshot 删除 active target，then迟到 terminal不回调也不复活节点。
- AE7. **Covers R14.** Given export 开始时存在 dirty text overlay，when detached canvas已经取得且PNG Promise尚未settle就发生reset或destroy，then text terminal只在export start结算一次，temporary Stage layout已经恢复，Promise settle不再发布旧patch或访问Stage。
- AE8. **Covers R16-R18, R21-R24.** Given shell 使用同一 selection echo 或重复 mode/tool value同步Stage，when active session继续，then不会被误取消；when host显式调用public cancel后reset或destroy，then所有active projection恢复且不存在Manager/framework import或额外callback。
- AE9. **Covers R3, R15, R21-R22.** Given session begin或completed callback同步触发`setNodes()`、view transform或destroy，when外部port返回，then旧owner不再写render/DOM/Stage；given selection含相同ID的重复项或不同顺序，then normalized state与Transformer attachment保持一致；given material rebuild，then旧session只discard且new render完全来自canonical nodes。

### Success Criteria

- 四类连续 Stage edit 都有可定位的 baseline、active target、first-terminal latch、changed-only commit、restore cancel 和 canonical discard evidence。
- Pointermove/transform/input preview 永远不进入 callback；每个有效 completed gesture最多产生一个 detached final payload。
- Escape、pointercancel、window blur、view mapping change、mode/tool/selection invalidation、canonical sync、material rebuild、public cancel和destroy均有明确且互不冲突的终止语义。
- Konva `stopTransform()` 同步 `transformend`、content/window mouseup、Enter/Escape 后 blur、callback 内同步 `setNodes()`和async PNG export都由测试证明不会重复或陈旧提交。
- `StageHandle` 为父 U7/U8 提供幂等取消能力，Stage仍独立于Manager及Vue/React，editor-core focused/full gates通过。

### Scope Boundaries

本文包含 editor-core runtime source中的 node drag、Transformer、pipe vertex、pipe draw terminal guard、text overlay、PNG text settlement、mode/tool/selection/canonical/material/destroy lifecycle与Stage public cancel contract。

#### Deferred to Follow-Up Work

- Parent U7：React `CanvasHost` 在 selection/document context change、host reset和unmount前调用public Stage cancel，并在Stage callback Command失败时用最新facade snapshot resync。
- Parent U8：Vue `CanvasHost` 采用同一调用顺序，并迁移Pinia direct writes与panel draft sessions。
- Parent U9：Vue/React browser smoke、cross-framework parity、`docs/architecture.md`、`docs/decisions.md`与integration migration文档。

本文不迁移React/Vue panel controls，不改变Command/Manager/history，不把callback合并为新discriminated event，不增加async callback result，不建设touch gesture或把现有mouse input整体改写为Pointer Events。
Pipe double-click插删、selection marquee、pan/zoom、material drop和runtime binding display不是连续document preview，不纳入新session；只保证global cancellation不会破坏其现有行为。
`packages/editor/src/canvas/createStage.ts`已经薄re-export core；`packages/editor/src/canvas/stage/**`是非运行时Vue shadow tree，本计划不做同步复制或清理。

### Dependencies and Assumptions

- Parent U1-U4 已交付 immutable intent values、Manager atomic history和move/transform/pipe/text Commands；U6只产生这些factory需要的existing callback payload，不在Stage创建Command。
- Parent U5 已交付readonly HeadlessEditor facade与completed Stage bridge evidence；U6可依赖callback无framework state，但不能读取facade execute结果。
- `packages/editor-core/package.json`锁定Konva `^10.2.0`，当前workspace解析为`10.2.0`；本计划按该版本`stopTransform()`同步进入`transformend`的行为编排并用focused test锁定顺序。
- Stage selection当前只向Transformer attach单节点；node drag仍必须支持多目标原子preview和commit。
- Host reset的跨层顺序必须是public Stage cancel、Manager reset、canonical `setNodes()`；U6提供并验证Stage端能力，完整host调用由U7/U8落地。

### Sources

| Source | Relevance |
| --- | --- |
| `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` | Product Contract、KTD14、parent U6 scope和U7/U8 handoff。 |
| `docs/plans/2026-07-19-002-refactor-headless-facade-hotkeys-plan.md` | 已完成U5 facade、Stage callback bridge和framework migration边界。 |
| `packages/editor-core/src/stage/createStage/input.ts` | 当前window/content listener、Escape guard和只清不恢复的drag reset。 |
| `packages/editor-core/src/stage/createStage/inputPointerMove.ts` | 当前drag baseline、preview、partial final patch和callback-before-reset顺序。 |
| `packages/editor-core/src/stage/transformerController.ts` | 当前transformend-only commit和缺失的baseline/cancel handle。 |
| `packages/editor-core/src/stage/createStage/pipeEdit.ts` | 最接近目标协议的start points、preview、commit和revert实现。 |
| `packages/editor-core/src/stage/textEditOverlay.ts` | 现有先关闭active再teardown的terminal latch参考。 |
| `packages/editor-core/src/stage/exportPng.ts` | 当前把pending text patch延迟到async finally的陈旧提交风险。 |
| `packages/editor-core/src/stage/createStage/nodeRefresh.ts` | 当前canonical refresh只abort pipe drag的冲突缺口。 |
| `packages/editor-core/src/stage/createStage/modeTool.ts` | Pipe draw tool-transition与mode/tool context invalidation的真实顺序。 |
| `packages/editor-core/src/stage/createStage/selection.ts` | Selection state、Transformer/pipe attach与同步callback的reentry边界。 |
| `packages/editor-core/src/stage/createStage/viewTransform.ts` | Public zoom/reset/fit和Stage/world mapping变更入口。 |
| [Konva Transformer API](https://konvajs.org/api/Konva.Transformer.html) | `transformstart`/`transformend`、`isTransforming()`和`stopTransform()` public contract。 |

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged.
本文只把父计划U6拆成五个依赖有序的实现单元，并裁决canonical supersede、selection invalidation、Transformer stop顺序、window blur text例外和PNG export text terminal。

### Key Technical Decisions

- KTD1. **Session由交互owner持有，Stage只做显式编排。** Node drag、Transformer、pipe和text保留各自typed baseline与render logic，并暴露最小active-target/restore/discard能力；`createStage.ts`组合这些handles，不引入第二个Manager式Stage transaction或能写document的generic callback。
- KTD2. **Preview永不穿过callback边界。** 每次pointer/transform/input更新只改变Konva或DOM，terminal才构造detached final payload。(session-settled: user-directed — chosen over per-update Commands and Manager-owned long transactions: 一个完成手势只应形成一次document change和history entry；see origin: `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md`)
- KTD3. **Owner-local null/token是terminal latch，completed callback是最后一个副作用。** Commit先捕获detached payload并关闭session，再完成listener/DOM/guides/native state cleanup、render normalization与draw scheduling，最后才调用callback；callback返回后owner不再访问render、DOM或Stage。Transformer cancel在`stopTransform()`前关闭，text在DOM teardown前关闭；这让同步reentry、callback throw和迟到事件都只看到idle且无法覆盖新canonical render。
- KTD4. **Restore与discard是不同终态。** Escape、spatial window blur和context cancel按captured baseline恢复；text window blur按KTD7提交。Canonical `setNodes()`在node reconcile前只丢弃spatial session并采用incoming nodes，不从旧baseline重建任何render。
- KTD5. **Spatial `setNodes()`采用supersede，不做rebase。** 任一active drag/transform/pipe vertex session遇到canonical snapshot都终止；即使target仍存在也不把旧delta重放到新canonical，避免stale overwrite与target-level merge规则。
- KTD6. **Text保留增量reconcile优势。** Unrelated `setNodes()`不结束textarea；只有active target删除、失去可编辑性/可见性或canonical text变化才discard，继续遵守现有“无关节点更新不打断overlay”的架构决策。
- KTD7. **Window blur按interaction kind分流。** Spatial和pipe draw被取消；textarea blur仍是一次commit terminal。Public cancel、mode/tool/selection invalidation和destroy则显式取消text，避免依赖浏览器焦点事件顺序。
- KTD8. **Pipe draw不是pipe vertex session。** 保留valid draft在现有finish/tool-transition上的完成语义，统一取消只在Escape、window blur、public cancel和destroy清draft；pipe double-click edits继续作为一次离散callback。
- KTD9. **Selection在一个canonicalization边界完成去重、比较和存储。** 输入按首次出现顺序去重；normalized IDs同时用于set equality、state、outline和Transformer/pipe attach。新selection与active target set相同是Stage callback echo，不取消也不重挂；目标集合变化先restore cancel再attach新的handles。
- KTD10. **PNG export在异步边界前同步结算text并结束Stage mutation。** Export先完成active text terminal及其至多一次patch，再在同步`try/finally`内隐藏UI、调整Stage并取得detached canvas；Stage layout在调用异步`toBlob()`前已恢复。Promise settle只处理detached canvas/result，不再持有pending text intent或写Konva references。
- KTD11. **保留mouse input，只增加pointer cancellation信号。** U6监听并清理`pointercancel`，但不把现有mouse drag/pan/selection重写为full Pointer Events或扩大touch支持；这是独立后续能力。
- KTD12. **测试按owner contract、canonical conflict、Stage wiring三层组织。** 真实owner tests证明baseline和terminal，node refresh tests证明discard顺序，mocked `createStage-contract.test.ts`只证明public composition和destroy/reentry顺序；Stage tests不importManager或framework。
- KTD13. **Session begin与terminal同样需要reentry barrier。** 任意时刻至多一个render-mutating spatial owner active；新owner begin先完整安装baseline与generation，再调用可能同步进入shell的selection/tool request。返回后必须重验generation、Stage alive、mode/tool/selection和target，失败时不得恢复旧token或继续preview。
- KTD14. **坐标系变化是spatial cancellation boundary。** Internal wheel与public view/size operations在改变scale、position或Stage size前restore-cancel active spatial owner，避免frozen baseline与latest pointer落在不同映射；text overlay保持active并在变换后refresh position。
- KTD15. **Material rebuild是canonical discard boundary。** Rebuild先关闭所有绑定旧Konva/DOM reference的spatial与text sessions，不restore旧render，再从`nodesState`与新material resolver建立tree、selection、Transformer、pipe handles和runtime overlays。

### High-Level Technical Design

每个owner保留render-specific baseline和final projection，Stage composer只发出restore/discard lifecycle，不取得document write能力。

```mermaid
flowchart TB
  Public[StageHandle cancel setNodes setSelection destroy] --> Composer[createStage lifecycle composer]
  Events[Escape pointercancel window blur] --> Composer
  Context[mode tool selection material refresh] --> Composer
  Composer --> Drag[Input node drag session]
  Composer --> Transform[Transformer session handle]
  Composer --> Pipe[Pipe vertex and draw handles]
  Composer --> Text[Text overlay handle]
  Sync[Canonical setNodes] --> Discard[Discard spatial session]
  Discard --> Tree[Node refresh and reconcile]
  Drag --> Callback[Existing completed intent callbacks]
  Transform --> Callback
  Pipe --> Callback
  Text --> Callback
  Callback --> Shell[Vue or React command bridge in U7 U8]
```

连续session共有五个逻辑状态；terminal分支的区别在于是否恢复baseline或采用incoming canonical。

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Armed: node pointer start below threshold
  Armed --> Active: threshold crossed and baseline captured
  Idle --> Active: transformstart pipe handle text start
  Active --> Active: local preview updates
  Active --> Committing: valid changed completion
  Active --> Cancelling: Escape spatial blur context or public cancel
  Active --> Discarding: canonical supersede
  Committing --> Idle: close latch then callback once
  Cancelling --> Idle: close latch then restore baseline
  Discarding --> Idle: close latch then apply incoming canonical
  Armed --> Idle: cancel without render rollback
```

Callback和canonical sync允许同步重入，因此commit关闭顺序是协议而不是实现细节。

```mermaid
sequenceDiagram
  participant Event as Terminal event
  participant Owner as Preview owner
  participant Stage as Stage composer
  participant Shell as Callback shell
  participant Refresh as setNodes reconcile

  Event->>Owner: request commit
  Owner->>Owner: validate complete finite changed final
  Owner->>Owner: close active session and clear guides
  Owner->>Owner: normalize render and finish all local cleanup
  Owner->>Shell: emit one existing final payload
  Shell->>Stage: optional synchronous setNodes
  Stage->>Owner: discard is a no-op because session is closed
  Stage->>Refresh: apply canonical nodes
  Event->>Owner: late mouseup transformend or blur
  Owner-->>Event: no active session no callback
```

### Interaction Terminal Matrix

| Interaction | Baseline | Local preview | Commit terminal | Restore cancel | Canonical sync |
| --- | --- | --- | --- | --- | --- |
| Node drag | Frozen target IDs and every `x/y` | Konva group positions and guides | First content/window mouseup with complete changed patches | Escape, pointercancel, window blur, view mapping change, mode/tool/selection change, public cancel, destroy | Discard on any `setNodes()` before reconcile |
| Transformer | Fixed node ID and full visual geometry | Konva group scale/position/rotation | `transformend` after finite render-type normalization | Same spatial matrix; latch closes before `stopTransform()` | Discard on any `setNodes()` before reconcile |
| Pipe vertex | Pipe ID and copied world points | Pipe group/line/handles and guides | First valid changed pointer completion | Same spatial matrix | Discard on any `setNodes()` before reconcile |
| Text overlay | Node ID/type and canonical initial text | Textarea value while Konva text is hidden | Single-line Enter, multiline Ctrl/Meta+Enter, blur, export-start | Escape, mode/tool/selection change, public cancel, destroy | Preserve unrelated nodes; discard invalid/removed/changed target |
| Pipe draw | Copied draft world points | Draft line and snap guides | Enter, double-click, existing valid tool-transition path | Escape, window blur, public cancel, destroy | Keep draft but invalidate snap references; host reset must public-cancel first |

### Sequencing

```mermaid
flowchart LR
  Parent[Completed parent U1-U5] --> U1[U1 node drag protocol]
  Parent --> U2[U2 Transformer protocol]
  Parent --> U3[U3 pipe protocol]
  Parent --> U4[U4 text and export protocol]
  U1 --> U5[U5 lifecycle composition]
  U2 --> U5
  U3 --> U5
  U4 --> U5
  U5 --> React[Parent U7 React host]
  U5 --> Vue[Parent U8 Vue host]
```

U1-U4可分别形成reviewable commits，但U5完成前`StageHandle`不能视为具备完整U6 contract。

### System-Wide Impact

- **Core maintainers:** 新增continuous Stage behavior时必须选择typed baseline、preview-only更新和明确terminal，不得从mousemove/transform/input直接创建Command或写document。
- **Framework maintainers:** U7/U8获得一个取消operation和稳定的callback终态；host在reset、document replacement和unmount时必须先取消Stage，再切换Manager document。
- **End users:** 正常drag/resize/pipe/text完成结果保持；新增可观察修正是Escape/blur/context cancellation可靠回滚、unchanged gesture不产生undo step、canonical变化不会被迟到gesture覆盖。
- **Package consumers:** `StageHandle`增加required method；尚未迁移的React测试mocks和Vue/React host调用由父U7/U8更新，U6不以兼容optional method隐藏handoff。
- **Runtime/performance:** 每个active session只保存当前target baseline和latest projection，不复制整份`EditorDocument`，preview频率不增加Manager、clone或deep-compare工作。

### Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| `stopTransform()`同步发`transformend`把cancel变commit | Owner先关闭session，再stop，再restore；focused test对Konva 10.2锁定exact callback count。 |
| content与window mouseup各自完成同一drag | 首个terminal在callback前清session；第二次只执行idle no-op。 |
| Multi-drag某target消失后提交剩余patch | Commit先验证完整frozen target set；任一缺失整次无callback，canonical sync提前discard。 |
| `setNodes()`覆盖preview后late move按旧baseline跳回 | Spatial session在任何canonical reconcile前discard；不做delta rebase。 |
| Selection echo误取消新drag | Active target与incoming selection按canonical set比较，同集合不取消。 |
| Window失活先触发global cancel导致text丢失 | Global blur排除text；textarea自己的blur负责commit并由latch去重。 |
| Tool切换统一取消破坏pipe draw自动完成 | Pipe draw与pipe vertex分流，valid draw completion保持原modeTool顺序。 |
| PNG Promise finally向reset后的document提交旧text或恢复旧Stage snapshot | Text terminal与temporary Stage mutation都在异步`toBlob()`前同步结束；Promise只持有detached canvas。 |
| Material rebuild持有已销毁render reference | Rebuild前discard所有render-bound owner且不restore旧refs，再从canonical nodes重建tree与handles。 |
| Callback抛错后session仍可二次提交 | Session/guides/pointer state在callback前关闭；异常路径断言Stage保持idle。 |
| Callback同步`setNodes()`或destroy后owner继续写旧render | Completed callback放在owner terminal最后；reentry tests断言callback返回后零render/DOM/Stage访问。 |
| Drag/pipe中途zoom或resize使pointer delta换坐标系 | 所有view mapping变更先restore-cancel spatial owner，text overlay随后refresh position。 |
| Selection/tool request同步重入后begin逻辑复活session | Begin先安装generation，外部port返回后重验alive/context/targets，失效token不得继续。 |
| 新StageHandle method导致downstream structural mocks报错 | 将错误记录为父U7/U8迁移inventory，不把method设optional或加compatibility wrapper。 |

### Alternatives Considered

- **一个generic Stage transaction manager持有所有baseline:** 拒绝，因为drag/transform/pipe/text的render state和terminal不同，会把typed owner logic搬进新的中央可写抽象；显式handles与composer足以统一lifecycle。
- **只在active target被删除时取消`setNodes()`:** 拒绝，因为target存在但canonical字段改变时仍需rebase或字段级merge；spatial supersede更可预测且不会覆盖新canonical。
- **让Manager接收preview updates或长事务:** 拒绝，因为这违反父计划“连续交互先预览后提交”和一次gesture一条history的session-settled决策。
- **把Stage inputs整体迁为Pointer Events:** 拒绝，因为U6只缺pointer cancellation，全面迁移会扩大touch、capture、mouse compatibility与selection/pan回归面。
- **保留PNG finally中的pending text callback并加generation:** 拒绝，因为会引入跨async lifecycle token、baseline restore和reset race；export-start同步结算更直接并保持“导出会提交当前文本”的结果。
- **把public cancel设为optional:** 拒绝，因为host reset和unmount需要可强制依赖的contract；optional method会让U7/U8继续存在遗漏路径。

---

## Implementation Units

### U1. Make Node Drag a Restoreable Atomic Preview Session

**Goal:** 把现有threshold drag改为具备完整target baseline、changed-only commit、atomic rollback和duplicate-terminal latch的owner-local session。

**Requirements:** R1-R7, R15, R19, R23-R24; F1-F3, F6; AE1-AE2, AE6, AE9; KTD1-KTD5, KTD11-KTD14.

**Dependencies:** Parent U1-U5.

**Files:**

- Modify `packages/editor-core/src/stage/createStage/helpers.ts`.
- Modify `packages/editor-core/src/stage/createStage/input.ts`.
- Modify `packages/editor-core/src/stage/createStage/inputPointerMove.ts`.
- Create `packages/editor-core/src/stage/createStage/__tests__/input-preview-protocol.test.ts`.

**Approach:**

- 扩展drag session使target IDs和每个start position在越过threshold时一次冻结；只有完整target集合都能解析为finite baseline才进入active。
- 将当前`resetNodeDragGesture()`职责拆成state-only settle、restore cancel和discard terminal；restore从captured start positions恢复现存render、更新single-target Transformer、清guides并draw，discard只关session等待canonical reconcile。
- Mouseup先读取并验证完整final target set，再比较baseline；changed时先关闭pointer/session/guides，再发布一个完整patch array。Unchanged、invalid、missing callback或任一target缺失均不发布部分payload。
- Armed状态、selection marquee和panning保持非document transient，但必须可由global cancel清理；editable-target guard只在没有active spatial session时阻止Escape。
- 越过threshold后先完整安装baseline与generation，再调用可能同步进入shell的selection callback；返回后重验generation、Stage alive、mode/tool、normalized selection和所有targets，失效时不恢复旧session或继续move。
- 向Stage composer暴露幂等spatial restore terminal；owner完成baseline恢复、guides清理和draw后保持idle，供U5在任何view mapping变化前调用。Completed callback仍只作为正常commit的最后一步跨边界发布。

**Execution note:** 先为现有callback-before-reset、partial target和cancel-no-restore行为添加失败测试，再改session顺序；不要用Manager no-op代替Stage changed-only断言。

**Patterns to follow:** `pipeEdit.ts`的captured start state，以及`textEditOverlay.finish()`先清active再调用外部逻辑的latch顺序。

**Test scenarios:**

1. Covers AE1. Drag未越过threshold时mousemove/mouseup不预览、不回调；越过后多次move只改变groups/guides，callback仍为0。
2. 首个content或window mouseup发布完整multi-target patches一次；第二个mouseup、重复mouseup和later pointer event均不再回调。
3. Final positions全部回到baseline时回调0次，groups与transformer保持canonical尺寸。
4. 任一target render缺失、start/final coordinate非finite或callback缺失时整次取消，不提交剩余target的partial patch。
5. Escape、pointercancel和window blur恢复所有target start positions并清armed/selection/pan/guides；later mouseup callback为0。
6. Mode/tool/selection/public cancel调用owner restore多次仍只执行一次observable rollback，不调用completed callback。
7. Canonical discard关闭session但不写回start positions；随后node reconcile可删除target，late mouseup不复活或回调。
8. Callback同步触发`setNodes()`或destroy时，callback内部已idle且owner返回后不再写groups/guides/Stage；callback抛错时cleanup与final render也已完成，重复terminal不执行。
9. Selection callback在drag begin同步触发`setNodes()`、mode change或destroy时，返回后旧generation不建立或复活drag session。
10. Stage composer调用owner restore handle时，active drag恢复baseline并结束session；late mouseup回调0次。Wheel、size和fit等public入口组合由U5验证。

**Verification:** Focused input tests证明drag lifecycle不依赖Manager、framework或real timer，完整target set在preview、commit、restore和discard之间保持一致。

### U2. Add Transformer Baseline, Terminal Latch, and Cancellation Handle

**Goal:** 将transformend-only handler改为可查询、可restore、可discard并能安全停止Konva native transform的session handle。

**Requirements:** R1-R5, R8-R9, R15-R16, R19, R22-R24; F1-F3, F6; AE2-AE3, AE6, AE9; KTD1-KTD5, KTD9, KTD12-KTD15.

**Dependencies:** Parent U1-U5; may proceed in parallel with U1, U3 and U4.

**Files:**

- Modify `packages/editor-core/src/stage/transformerController.ts`.
- Modify `packages/editor-core/src/stage/createStage/nodeRenderUpdate.ts` only if canonical render helpers need a shared restore entrypoint.
- Create `packages/editor-core/src/stage/__tests__/transformerController.test.ts`.

**Approach:**

- 让Transformer attachment返回handle并注册`transformstart`、`transformend`和destroy cleanup；`transformstart`固定当前single target ID、canonical visual baseline和render-type information，commit不再从later selection推导业务target。
- 保留现有rect/circle/text/polygon/image/svg normalization结果，但把final projection与callback terminal分开；所有相关字段finite且相对baseline changed时，先完成group/shape/outline normalization、`forceUpdate()`和draw scheduling，最后才发布一次patch。
- Restore cancel先使session invalid，再调用`transformer.stopTransform()`，随后用canonical render updater恢复group、primary shape和selection outline，最后`forceUpdate()`和draw。
- Discard只关闭session并停止native transform，不恢复旧render；incoming `setNodes()`负责下一步canonical render。
- Destroy移除该controller添加的Konva listeners；late native transformend在closed session上no-op。

**Execution note:** 使用workspace解析的Konva 10.2行为写characterization；取消测试必须真实证明`stopTransform()`同步transformend不会触发callback，不能只mock掉该事件。

**Patterns to follow:** `nodeRenderUpdate.ts`的canonical group/shape/outline更新，以及owner-localhandle模式。

**Test scenarios:**

1. `transformstart`只为一个有效attached group建立session并固定ID；空nodes、多nodes、missing model/render不进入active。
2. 多次transform event只改变Konva preview；一次changed transformend发布一个normalized patch并把scale按render-type contract归一。
3. Covers AE3. Cancel先关闭latch再stop；同步transformend和later transformend均回调0次，baseline geometry、shape、outline和Transformer box恢复。
4. Rotation-only、resize-only和combined transform分别产生finite final fields；rect/circle/text/polygon/image/svg沿用现有size规则。
5. Unchanged、non-finite、target changed/missing或callback absent的普通terminal都restore baseline且回调0次；只有`setNodes()`或material rebuild等canonical boundary使用discard。
6. Selection/mode/tool/public cancel多次调用幂等；相同selection echo不取消，target集合变化后late transformend不提交旧ID。
7. Canonical discard后`setNodes()`删除或更新target，old baseline不被写回；commit callback同步`setNodes()`时session已关闭。
8. Controller destroy解除listeners并停止active transform，destroy后发transformend不回调。
9. Callback同步`setNodes()`或destroy以及callback throw时，normalization、native cleanup、`forceUpdate()`和draw已完成；返回或抛错后controller不再访问old render。
10. Stage composer调用owner restore handle时，active transform先走latch-before-stop restore；同步与late transformend均不回调。Public view入口顺序由U5验证。

**Verification:** Transformer tests锁定start target、render-type normalization、stop ordering、restore/discard和listener lifecycle，现有completed visual payload shape不变。

### U3. Harden Pipe Vertex and Pipe Draw Terminal Semantics

**Goal:** 让pipe vertex drag遵守同一restore/discard/changed-only协议，并在统一lifecycle下保留pipe draw和double-click的既有离散语义。

**Requirements:** R1-R5, R10-R11, R15-R19, R22-R24; F1-F3, F6; AE2, AE4, AE6, AE9; KTD1-KTD5, KTD7-KTD9, KTD11-KTD15.

**Dependencies:** Parent U1-U5; may proceed in parallel with U1, U2 and U4.

**Files:**

- Modify `packages/editor-core/src/stage/createStage/pipeEdit.ts`.
- Modify `packages/editor-core/src/stage/createStage/pipeEditPreview.ts` if a shared baseline restore/equality helper is needed.
- Modify `packages/editor-core/src/stage/createStage/pipeDraft.ts`.
- Modify `packages/editor-core/src/stage/createStage/modeTool.ts`.
- Create `packages/editor-core/src/stage/createStage/__tests__/pipeEdit-preview-protocol.test.ts`.
- Create `packages/editor-core/src/stage/createStage/__tests__/pipeDraft-terminal.test.ts`.

**Approach:**

- 把`abortDrag()`与`cancelDrag({ revert })`收敛为明确restore/discard terminals；restore只使用deep-copied `startPointsWorld`，同步group、line、outline、handles和guides，不重新读取mutable canonical model作为baseline。
- Commit从latest pointer计算一次final points，经finite/normalization/equality验证后先清drag和guides，再发布detached points；invalid、unchanged和missing callback恢复且不发布。
- 保持double-click插点/删点/dogleg为单次离散callback，不为其制造长session；其payload仍需detached、valid且one event/one callback。
- Pipe draw的finish先复制和清空draft，再验证至少两个normalized finite points并发布一次；Enter/double-click触发finish后request tool不会通过modeTool再提交同一draft。
- `modeTool`按source语义排序：离开DRAW_PIPE时先复制valid draft、清draft、关闭transition state并取消其他active previews，完成全部本地与跨owner cleanup后，最后以detached payload调用既有callback；callback返回后不再访问Stage。Window blur/public cancel/destroy直接clear draft且不借tool switch提交。

**Execution note:** 先保留pipe现有orthogonal/free/Shift/snap behavior的characterization，只修改session ownership与terminal顺序；不要把double-click geometry logic并入preview coordinator。

**Patterns to follow:** `computePipeEditDragPreview()`始终从start points计算，`pipeDraft.finish()`现有clear-before-callback结构。

**Test scenarios:**

1. Pipe handle start固定ID和copied start points；多次move与Shift切换只更新line/handles/guides，callback为0。
2. Valid changed pointer completion发布detached normalized points一次；content/window双mouseup和later terminal不重复。
3. Escape、pointercancel、window blur、mode/tool/selection/public cancel恢复exact start geometry并清guides；later pointerup回调0次。
4. Canonical discard不从start points重建pipe；incoming update/delete后late terminal回调0次且handles只反映new canonical。
5. 少于两个points、non-finite、normalization failure、unchanged、missing target/render或callback absent均回调0次，不留下local preview。
6. Enter和double-click完成pipe draw各回调一次并只request SELECT一次；finish后的tool transition不重复提交。
7. Escape、window blur、public cancel和destroy清pipe draft且回调0次；外部valid tool transition保持当前一次完成语义。
8. Double-click insert/remove/dogleg仍是一个event一个callback，并且不创建可被Escape再次取消的active drag session。
9. Pipe vertex与draw callback同步`setNodes()`、`setTool()`或destroy以及callback throw时，本地drag/draft/guides已关闭，返回或抛错后不再访问old render且只提交一次。
10. Stage composer调用owner restore handle时，active pipe vertex恢复start points并清guides；late pointer terminal回调0次。Public view入口顺序由U5验证。

**Verification:** Pipe focused tests覆盖vertex preview contract和draw terminal parity，现有snap、orthogonal/free与tool request行为不因统一cancellation发生变化。

### U4. Complete Text Overlay and PNG Export Terminals

**Goal:** 固化text overlay的first-terminal行为、context/canonical cancellation和window blur例外，并消除PNG Promise finally中的悬空text intent。

**Requirements:** R1-R5, R12-R14, R16-R18, R20-R24; F2-F5; AE2, AE5, AE7, AE9; KTD1-KTD4, KTD6-KTD7, KTD9-KTD10, KTD12, KTD14-KTD15.

**Dependencies:** Parent U1-U5; may proceed in parallel with U1-U3.

**Files:**

- Modify `packages/editor-core/src/stage/textEditOverlay.ts`.
- Modify `packages/editor-core/src/stage/createStage/nodeTree.ts`.
- Modify `packages/editor-core/src/stage/exportPng.ts`.
- Create `packages/editor-core/src/stage/__tests__/textEditOverlay.test.ts`.
- Modify `packages/editor-core/src/__tests__/stage-exportPng-error-messages.test.ts`.
- Create `packages/editor-core/src/stage/__tests__/exportPng-text-terminal.test.ts`.

**Approach:**

- 保留`activeTextEdit = null`先于teardown的正确顺序，并让handle能查询active target/baseline、restore cancel和canonical target compatibility；所有DOM listener teardown保持对称。
- Enter/blur commit在normalized text changed时先更新text render、完成draw scheduling和cursor cleanup，最后发布一次patch；unchanged不回调。Escape、mode/tool/selection/public cancel/destroy恢复initial text并让移除textarea引发的blur no-op。
- Node reconcile在active target删除、type/render不兼容、不可见或incoming canonical text不同于baseline时先discard overlay；unrelated node sync继续保留textarea并刷新position/theme。
- Window blur不直接调用text cancel；浏览器产生的textarea blur继续走commit。Programmatic context cancel显式调用restore，不依赖blur事件先后。
- PNG export先结算active text；随后在同步`try/finally`中保存layout、隐藏UI、调整Stage、取得detached canvas并完整恢复layout/selection/Transformer，再单独进入`toBlob()` Promise。异步settle不持有或补发pending text patch，也不写Stage。

**Execution note:** Add characterization coverage for Enter+blur, Escape+blur和current export error paths before changing export timing；导出失败仍应保留已经完成的text commit，与当前finally提交结果一致。

**Patterns to follow:** 现有text `finish()` latch、nodeTree incremental reconcile和export try/finally视觉恢复。

**Test scenarios:**

1. Single-line Enter和multi-line Ctrl/Meta+Enter各提交changed normalized text一次；随后blur回调count不变。
2. Escape恢复initial text、显示Konva text并移除textarea；teardown或later blur不回调。
3. Plain blur和window-deactivation blur各提交一次；global spatial blur callback不抢先cancel text。
4. Unchanged text、missing callback和repeated finish不发布patch，render保持canonical baseline。
5. Mode/tool/selection target change、public cancel和destroy restore一次；相同selection/mode/tool echo保持active。
6. Incoming nodes删除target、改为不可编辑/不可见或改变canonical text时discard且0 callback；无关node update保留textarea并refresh position。
7. Covers AE7. Export开始时active dirty text同步callback一次，随后deferred blob resolve/reject、reset或destroy均不再callback。
8. Invalid size、too-large canvas、SecurityError、generic error和successful export都恢复Stage layout/selection/transformer；`toCanvas()`返回后、`toBlob()`settle前已恢复，text terminal timing不改变既有error message contract。
9. Text callback同步`setNodes()`或destroy以及callback throw时，textarea teardown、text render、draw与cursor cleanup已完成；owner返回或抛错后不再访问old DOM/Konva references。
10. Stage composer调用text `refreshPosition()` handle时，active textarea按current mapping更新且session保持；material discard handle则关闭overlay且不restore即将销毁的text node。Public view/material入口顺序由U5验证。

**Verification:** Text与export tests证明DOM/window/async terminals无重复或悬空intent，增量setNodes仍不会因无关node变化打断正常text edit。

### U5. Compose Public Cancellation, Canonical Supersede, and Lifecycle Matrix

**Goal:** 在`createStage`中组合四类owner handle，接通input/window、mode/tool/selection、node refresh、material rebuild、public handle和destroy，并以integration contract封闭U6。

**Requirements:** R1-R24; F1-F6; AE1-AE9; all Success Criteria; KTD1-KTD15.

**Dependencies:** U1-U4.

**Files:**

- Modify `packages/editor-core/src/createStage.ts`.
- Modify `packages/editor-core/src/stage/createStage/publicTypes.ts`.
- Modify `packages/editor-core/src/stage/createStage/input.ts`.
- Modify `packages/editor-core/src/stage/createStage/modeTool.ts`.
- Modify `packages/editor-core/src/stage/createStage/selection.ts`.
- Modify `packages/editor-core/src/stage/createStage/nodeRefresh.ts`.
- Modify `packages/editor-core/src/stage/createStage/viewTransform.ts` only if cancellation/position-refresh hooks belong at the mapping owner rather than the public wrapper.
- Create `packages/editor-core/src/stage/createStage/__tests__/modeTool-preview-lifecycle.test.ts`.
- Create `packages/editor-core/src/stage/createStage/__tests__/selection-preview-lifecycle.test.ts`.
- Create `packages/editor-core/src/stage/createStage/__tests__/viewTransform-preview-lifecycle.test.ts`.
- Create `packages/editor-core/src/stage/createStage/__tests__/nodeRefresh-preview-conflict.test.ts`.
- Modify `packages/editor-core/src/__tests__/createStage-contract.test.ts`.

**Approach:**

- `createStage.ts`持有input、Transformer、pipe和text handles并组合restore-all、spatial-only restore、canonical discard和public cancel；composer只调用owner methods，不保存另一份geometry或document。
- `InputHandle`增加active spatial Escape、pointercancel和window blur路由，并成对注册/移除window listeners。Active pointer session优先消费Escape；idle时继续忽略editable target。
- Mode/tool实际变化前按KTD7-KTD8终止对应session；selection先稳定去重，并以同一normalized IDs完成比较、存储和handles attach，同集合echo继续。
- Wheel与所有public size/view operations在改变mapping前restore-cancel spatial owners，变换后refresh active text position；snapping config变化不终止session。
- Material rebuild前discard所有依赖old render的spatial/text sessions并关闭native/DOM state，不restore旧render；rebuild后所有handles只引用new tree。
- `nodeRefresh.setNodes()`在任何node tree mutation前调用spatial discard并完成text target preflight；incoming canonical rendering、selection/Transformer/pipe handles和runtime overlays随后按现有顺序reconcile。
- `StageHandle.cancelActivePreview()`同步、幂等、无callback，恢复active spatial/text并clear pipe draft/armed UI；父U7/U8可在reset和teardown前无条件调用。
- Destroy先调用同一public cancellation，再标记destroyed、停止Transformer、移除input/DOM/window listeners、销毁runtime和Stage；重复destroy不重新回调或恢复。
- 扩展mocked contract harness使每个owner的cancel/discard/destroy均可观测，并模拟completed callback内同步`setNodes()`验证composition；真实`modeTool`、`selection`和view transform tests负责行为与terminal顺序，mocked harness不作为这些语义的唯一证据。

**Execution note:** 先让U1-U4 focused tests稳定，再编排cross-owner cancellation；不要在`createStage.ts`复制owner baseline、normalization或render restore逻辑。

**Patterns to follow:** 现有`createStage.ts`handle composition、`nodeRefresh`prepare/finish reconcile phases和`modeTool.attach()`依赖注入。

**Test scenarios:**

1. `StageHandle`包含`cancelActivePreview()`，重复调用无callback；root/editor thin type identity自动反映required method且core exports无需新增runtime symbol。
2. Escape只在active Stage spatial session时preventDefault并restore；idle editable input不被Stage劫持，text Escape由textarea owner处理。
3. Pointercancel/window blur取消drag/transform/pipe、清pipe draw/armed selection/pan/guides；window blur不调用text cancel。
4. Mode、tool和selection相同值是no-op；实际context change在attach新target或tool前restore旧session，pipe draw valid tool transition仍只commit一次。
5. Selection输入不同顺序或重复ID时按首次出现顺序稳定去重；normalized state、outline、Transformer与pipe handles一致，同集合echo不取消或detach。
6. `setNodes()`在nodeTree之前discard spatial session；target存在、更新或删除三种incoming snapshot都成为最终render，late terminal回调0次。
7. Text target preflight对removed/incompatible/hidden/changed text执行discard，对unrelated update保持overlay并refresh。
8. `refreshMaterialDependentNodes()`在rebuild前discard old render sessions而不restore旧refs，完成后selection/Transformer/pipe/runtime overlays只引用new render tree。
9. Wheel、`setSize()`、`setCanvasConfig()`、`zoomBy()`、`resetView()`和`fitToWorld()`取消active spatial session后才改变mapping，并刷新active text位置。
10. Public cancel后host reset顺序的Stage侧模拟恢复projection、清session，再采用new nodes；old pointerup/transformend/blur callback均为0。
11. Completed callback内部同步调用`setNodes()`或destroy时owner已完成全部本地副作用，canonical sync不被返回后的旧render写覆盖且不会触发第二callback。
12. Selection/tool request在session begin期间同步`setNodes()`、context change或destroy时，返回后generation revalidation阻止session复活。
13. Destroy取消所有session后按顺序移除input、Transformer、text和runtime listeners再销毁Konva；重复destroy和late events无callback。
14. Static dependency test或source audit证明Stage production files不importManager、commands、headless、Vue、React或Pinia。

**Verification:** Core Stage contract tests证明每个成功gesture只有一个terminal payload，每个cancel/discard路径回到正确render，public lifecycle可供U7/U8使用且没有跨层依赖。

---

## Verification Contract

### Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| Node drag focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/stage/createStage/__tests__/input-preview-protocol.test.ts` | Threshold、multi-target baseline、atomic commit、restore/discard和double mouseup。 |
| Transformer focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/stage/__tests__/transformerController.test.ts` | Transformstart target、normalization、stopTransform同步terminal、restore/discard和listener cleanup。 |
| Pipe focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/stage/createStage/__tests__/pipeEdit-preview-protocol.test.ts src/stage/createStage/__tests__/pipeDraft-terminal.test.ts` | Vertex preview、changed-only commit、draw/double-click parity和tool-transition去重。 |
| Text/export focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/stage/__tests__/textEditOverlay.test.ts src/stage/__tests__/exportPng-text-terminal.test.ts src/__tests__/stage-exportPng-error-messages.test.ts` | Enter/blur/Escape、window blur、canonical target invalidation和async export无悬空patch。 |
| Real context lifecycle | `pnpm --filter @ek-aiot/2d-editor-core test -- src/stage/createStage/__tests__/modeTool-preview-lifecycle.test.ts src/stage/createStage/__tests__/selection-preview-lifecycle.test.ts src/stage/createStage/__tests__/viewTransform-preview-lifecycle.test.ts` | Mode/tool callback reentry、selection canonicalization、same-set attach和view mapping cancellation顺序。 |
| Stage lifecycle integration | `pnpm --filter @ek-aiot/2d-editor-core test -- src/stage/createStage/__tests__/nodeRefresh-preview-conflict.test.ts src/__tests__/createStage-contract.test.ts` | Public cancel、setNodes、material discard、destroy和callback reentry composition；mocked contract只证明wiring。 |
| Existing Stage bridge | `pnpm --filter @ek-aiot/2d-editor-core test -- src/headless/__tests__/headless-stage-bridge-integration.test.ts` | Completed payload仍可转换为U1-U5 Commands，preview-only路径不执行facade。 |
| Core full | `pnpm --filter @ek-aiot/2d-editor-core test` | Stage changes不回归commands、facade、runtime、codec和export behavior。 |
| Core type safety | `pnpm --filter @ek-aiot/2d-editor-core typecheck` | New handles、public Stage method和strict readonly/event types成立。 |
| Core declaration/build | `pnpm --filter @ek-aiot/2d-editor-core build` | ESM与d.ts包含required `StageHandle` cancellation contract。 |
| Lint | `pnpm lint` | Listener cleanup、strict TypeScript和无explicit `any`。 |
| Formatting | `pnpm format:check` | Repository formatting contract。 |

`pnpm typecheck`不是U6独立pass gate，因为U5 public cutover和新增required `StageHandle` method会继续暴露父U7/U8负责的React/Vue旧consumer与structural mock迁移。
实施者仍应运行它生成downstream inventory；任何新增错误若不位于父U7/U8明确的CanvasHost/controller/store/tests范围，都属于U6 regression。

### Session Transition Gate

- 对每类owner逐项断言idle/armed/active/committed/cancelled/discarded转换，测试观察callback count、active target、render projection、guides、DOM overlay与listener cleanup，而不是只检查方法被调用。
- Commit、restore和discard都必须覆盖terminal后紧接第二terminal；关键组合包括content+window mouseup、pointercancel+mouseup、window blur+mouseup、cancel+sync transformend、Enter/Escape+blur和setNodes+late terminal。
- 所有completed callback reentry tests在callback内部立即调用`setNodes()`、public cancel或destroy，第一次外部代码执行时owner必须已idle且本地cleanup/render normalization已完成；callback返回后不得再访问render、DOM或Stage。
- Selection/tool request等session-begin ports同步触发`setNodes()`、context change或destroy后，generation revalidation必须阻止旧session建立或复活。
- Callback throw tests在drag、Transformer、pipe和text各自owner suite中断言异常可以传播，但session、guides、DOM、native transform、render normalization与draw scheduling均已完成，之后不能重放payload。
- View mapping tests覆盖active drag/transform/pipe期间wheel、size、canvas config、zoom/reset/fit，以及active text position refresh；mapping变化前spatial restore已经完成。

### Canonical Conflict Gate

- Spatial `setNodes()`覆盖active target unchanged、changed、removed和unrelated node changed四种输入；四者均discard当前spatial session并以incoming snapshot为最终render。
- Multi-target drag删除任一target时不发布partial patch；node tree reconcile后remaining nodes等于incoming snapshot，deleted ID不在render/selection/Transformer/handles中。
- Text `setNodes()`分别覆盖unrelated update保留overlay、target text changed、target removed、type changed和visible false；只有第一种继续active。
- Selection echo使用相同ID不同array order/duplicate输入时先稳定去重；比较、stored state、outline与Transformer/pipe attach共享同一normalized IDs，实际target set change先取消旧session再attach新target。
- Material rebuild证明旧session被discard而不是restore；material rebuild与destroy后old Konva references都不再被owner cleanup或late terminal访问。

### Static Boundary Gate

- `packages/editor-core/src/createStage.ts`和`stage/**`不得import `commands/**`、`headless/**`、`packages/editor/**`或`packages/editor-react/**`。
- Preview paths不得调用completed callbacks；只有owner terminal functions可引用`onNodesVisualPatch`、`onPipeEditCommit`或`onNodeTextPatch`。
- `packages/editor/src/canvas/stage/**`不在U6 diff中；Vue通过thin `packages/editor/src/canvas/createStage.ts`取得core实现。
- 所有新增window/content/Konva/textarea listeners都有同callback identity的remove path，destroy后事件无observable effect。

### Behavioral Handoff Gate

U6不要求启动Vue/React playground，因为host仍由父U7/U8迁移。
在U6完成时，以editor-core jsdom/Konva tests证明：多次preview无callback、成功terminal一次、每种取消零次且restore、canonical sync零次且adopt incoming、text window blur一次、public cancel后late event零次。
U7/U8必须消费public cancel并补真实CanvasHost browser tests后，父U9才能声明端到端行为完成。

---

## Definition of Done

### Global Completion

- U1-U5全部完成，且没有把父U7-U9的framework document ownership、panel drafts、parity fixture或documentation收尾提前混入。
- Node drag、Transformer、pipe vertex和text overlay各自持有typed baseline/active target/terminal latch；Stage composer不复制document或成为第二写入权威。
- Preview-only updates不回调；valid changed completion最多回调一次；unchanged、invalid、missing target/callback和partial target均不回调。
- Restore cancel与canonical discard语义分离，Escape、pointercancel、window blur、view mapping change、mode/tool/selection change、setNodes、material rebuild、public cancel和destroy矩阵全部有focused及integration evidence。
- Completed callback前已完成全部owner-local副作用，callback后无render/DOM/Stage访问；session-begin外部port返回后执行generation/context revalidation。
- Transformer cancel顺序对Konva 10.2同步transformend安全，所有listeners与DOM overlay在destroy后彻底清理。
- Text window blur保持commit，context cancel保持restore；PNG export在异步`toBlob()`前已同步结算text并恢复temporary Stage layout，Promise settle不再触碰Stage。
- `StageHandle.cancelActivePreview()`为required、同步、幂等、无callback，供父U7/U8在reset/replacement/unmount前使用。
- Stage production无Manager、Command或framework依赖；Vue shadow tree未复制修改，dead adapter、temporary hook、兼容optional method和废弃实验代码不留在最终diff。
- Editor-core focused/full test、typecheck、build、lint和format gates通过；workspace剩余错误只属于父U7/U8记录的迁移范围。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | Node drag冻结完整target baseline，preview-only，begin reentry不复活session，changed terminal最后一步回调，restore/discard与view cancel原子。 |
| U2 | Transformer拥有start target和cancel handle，normalization在callback前完成，latch-before-stop阻止同步transformend误提交。 |
| U3 | Pipe vertex从start points恢复/比较，pipe draw在callback前cleardraft，invalid/unchanged/double/reentrant terminal不重复回调。 |
| U4 | Text Enter/blur/Escape/context/canonical矩阵成立，unrelated reconcile保持overlay，PNG异步边界前完成text terminal和Stage layout恢复。 |
| U5 | Public/view cancel、normalized selection、setNodes、material discard和destroy完成组合，真实context tests、Stage contract与static boundary全部通过。 |

### Parent Plan Handoff

Parent U7/U8必须在framework context invalidation前调用`cancelActivePreview()`：selection/document切换、host reset和unmount先取消Stage，再更新facade/Manager并推送canonical snapshot。
CanvasHost收到completed payload后只创建并execute一次U1-U5 Command；failed/no-op结果用最新readonly snapshot调用`setNodes()`，不得retry callback或自行恢复Konva baseline。
Parent U9在Vue/React browser中复验drag/transform/pipe/text完成与取消，并更新架构文档说明restore cancel、canonical discard和host reset顺序。
