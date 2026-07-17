---
title: CommandManager Snapshot History and Lifecycle - Plan
type: refactor
date: 2026-07-17
topic: editor-core-command-manager-history-lifecycle
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u2
execution: code
---

# CommandManager Snapshot History and Lifecycle - Plan

## Goal Capsule

- **Objective:** 细化并完成父计划 U2，在 U1 已交付的 document value 与 opaque Command 契约之上，实现 `CommandManager` 的原子执行、有界快照历史、merge、undo/redo、revision、事件、订阅、host reset 与非重入边界。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract、KTD1、KTD3-KTD10 与 U2 是行为权威；本文只细化该单元，不改变父计划范围。
- **Execution profile:** Standard；变更集中在 editor-core 的 `commands` 层，但建立后续领域 Command、公共 facade、Vue 与 React 共同依赖的状态机契约。
- **Stop conditions:** 如果实现必须改变 U1 的身份规则、snapshot 语义、opaque issuer、execute result 或 document event discriminator，或必须提前迁移领域 Command、public root/headless API、Stage、React 或 Vue，停止并回到父计划确认。
- **Tail ownership:** 实施者负责本文全部 U-ID、Verification Contract 与 Definition of Done；父计划 U3-U9 仍由父计划继续跟踪。
- **Open blockers:** 无。

---

## Product Contract

### Summary

本计划在 editor-core 内建立唯一的 canonical document owner，并用同一个 guarded mutation lifecycle 处理 Command execute、快照 history、undo/redo、host reset、revision 与通知。
它保留 legacy headless history 到父计划 U5，但把历史行为基线迁到 Manager，使后续领域 Command 和框架迁移无需再决定 checkpoint、redo 清理或事件发布规则。

### Problem Frame

U1 已经提供确定性的 document clone、normalize、validate、equal、deep-freeze snapshot，以及不可伪造的同步 `DocumentCommand` issuer registry。
这些能力仍是彼此独立的 primitives：当前没有对象拥有 canonical document，也没有统一的执行、提交、history、revision 或事件状态机。

现有 `headless/history.ts` 在 mutator 执行前由调用方保存单个 before snapshot，并用自由字符串 merge key 和 `Date.now()` 决定合并。
它不能判断执行是否失败或 no-op，也不能在一个边界内隔离非法 draft、business output、redo 清理和通知。
React 另有 controller listener/revision，Vue 另有独立 history；父计划后续迁移需要先得到一个不依赖任何框架的 Manager contract。

### Requirements

**Canonical ownership and execution**

- R1. `CommandManager` 必须私有持有唯一的 normalized canonical `EditorDocument`，外部只能取得稳定缓存的深只读 Manager snapshot。
- R2. Manager 只能执行 U1 issuer registry 签发的同步 Command，并必须在隔离 draft 上完成 executor、normalize、validate、equality 与公开结果隔离后再提交。
- R3. forged Command 必须映射为 `invalid-command`，非法 draft 映射为 `invalid-document`，busy mutation 映射为 `reentrant`，executor/outcome/clock 的其他提交前异常映射为 `execution-error`；所有 failure 都必须保持 document、history、merge、revision、缓存与通知次数不变。
- R4. normalize 后与当前 canonical document 相等的 execute 必须返回 no-op，不清空 redo、不更新时间窗口、不递增 revision，也不通知任何 listener。
- R5. changed execute 必须一次替换 canonical document、一次更新 history、一次递增 document revision，并返回与 Manager 内部值无引用共享的 frozen output 与可选 selection hint。

**History and merge**

- R6. 每条 history entry 必须保存 first before、latest after、command type、可选 merge descriptor 与最后提交时间；undo/redo 只恢复 entry snapshot，不重新运行 executor。
- R7. History 必须限制为 50 条 past entries；新增 changed execute 清空 future，failure/no-op 保留 future，undo/redo 在 past/future 间对称移动同一 entry。
- R8. 只有 command type、merge group、target key 都相同且连续 changed execute 的注入时钟间隔位于 0 到 800ms 时才可合并；其他 changed command、超时、时钟倒退、`breakMerge`、undo、redo 与 reset 必须中断 merge chain。
- R9. 合并必须保留首条 entry 的 before 和最新 execute 的 after；每次实际 changed execute 即使被合并，仍递增 revision 并发布一次 document change。

**Lifecycle and observation**

- R10. 非空 undo/redo 必须恢复准确 snapshot、递增 revision、更新 capability snapshot，并发布一次携带原 entry command type 的 command event；空栈操作必须是完全无副作用的 no-op。
- R11. 有效 host reset 必须清空 past、future 与 merge state；document 实际变化时递增 revision 并发布一次 lifecycle event，document 相等时保持 revision/event 不变但仍刷新一次 Manager snapshot subscriber。
- R12. Manager snapshot 必须包含 frozen document、document revision、`canUndo` 与 `canRedo`；重复读取在无可观察变化时返回同一对象引用，document 未变但 history reset 时只替换 snapshot wrapper。
- R13. Snapshot invalidation subscriber 与 document-change event listener 必须是分离通道；listener throw 不能阻断后续 listener、回滚已提交状态或改变操作结果，并通过独立错误观察通道报告。
- R14. execute、undo、redo 与 host reset 从状态准备到同步 listener dispatch 完成前不得重入；nested mutation 返回结构化 reentrant failure 且不改变任何状态。`breakMerge()` 是唯一允许在 dispatch 期间调用的幂等控制操作，只能清除 merge anchor。

**Migration boundary**

- R15. U2 只从 `commands` barrel 暴露 Manager 及 public-safe Manager types；package root、headless raw mutator、legacy history module、framework state 和 selection coordination 保持到父计划后续单元迁移。
- R16. 旧 merge-window、history-limit、undo/redo 与 capability 测试必须迁为 Manager contract 基线，同时保留足够 legacy 覆盖，保证 U2 不提前破坏仍在使用的生产调用点。

### Key Flows

- F1. **Execute changed:** Manager 验证 issued Command，在 isolated draft 执行并准备所有 public values；candidate 合法且与 current 不同时原子提交、记录或合并 history、递增 revision、发布通知并返回 changed result。
- F2. **Execute rejected or no-op:** forged/throw/invalid 返回 failed，normalized-equal 返回 no-op；两条路径均保留 current、past、future、merge anchor、revision 与缓存引用。
- F3. **Undo/redo:** Manager 移动一个双快照 entry 并从 before/after 恢复 canonical document；executor 不重放，revision/event 各变化一次，merge chain 被中断。
- F4. **Host reset:** Manager canonicalize 新文档后清空完整 history；changed reset 发布 lifecycle event，equal reset 只刷新 capability snapshot，invalid reset 原子失败。
- F5. **Listener dispatch:** Manager 在 mutation guard 内按订阅快照逐个调用 listener；nested mutation 被拒绝，单个 listener throw 被隔离并报告，其他 listener 继续接收同一次提交。

### Acceptance Examples

- AE1. **Covers R1-R5.** Given 一个合法 issued Command 会修改 draft 并返回 output/hint，when execute，then canonical document 只提交一次，result/event/snapshot 全部 frozen 且无法反向修改 live document 或 history。
- AE2. **Covers R3-R4, R7.** Given future 非空，when Command forged、抛错、产生非法文档、返回非法公开值或 normalize 后相等，then future、merge anchor、revision、snapshot 引用和 listener count 全部不变。
- AE3. **Covers R6-R9.** Given 相同 type/group/target 的连续 changed Command 在窗口内执行，when undo，then 一步恢复第一条 before；when 目标、类型、group、时间或上下文改变，then 后续 changed execute 建立新 entry。
- AE4. **Covers R7, R10.** Given 超过 50 个未合并 changed executes，when 连续 undo/redo，then 只保留最近 50 个 entry 且每个方向都恢复精确 snapshot、产生一次 revision/event；空栈不产生任何变化。
- AE5. **Covers R11-R12.** Given history 非空，when host reset 到相等 document，then history 与 merge 清空、`canUndo/canRedo` 刷新且 snapshot subscriber 运行一次，但 frozen document 引用、document revision 与 event count 不变。
- AE6. **Covers R11.** Given host reset 到不同的合法 document，when apply，then new document 成为 revision+1 的 canonical value，past/future 不可恢复旧项目，并发布一次带 lifecycle type/reason 的 event。
- AE7. **Covers R13-R14.** Given 一个 listener 抛错且另一个 listener 尝试 nested execute/undo/reset，when changed operation dispatch，then 原操作保持成功、其他 listener 继续、nested operation 返回 reentrant failure，错误观察通道得到 listener error。
- AE8. **Covers R8, R12-R14.** Given `breakMerge`、failure/no-op、undo/redo/reset 与时钟倒退，when 下一条 mergeable Command 执行，then 只有 failure/no-op 保留原 anchor，其他中断条件均创建新 entry，且 merge-only 变化不误发 document event。

### Success Criteria

- fake issued Commands 独立证明 changed、no-op、failure、invalid public values、bounded history、merge、undo/redo、host reset、revision/event、snapshot caching、listener isolation 与 non-reentry。
- Manager 的任何公开 document、event、snapshot、output 或 selection hint 都不能修改 canonical document 或已存 history。
- legacy headless production API 和当前 Vue/React 调用者在 U2 后仍可编译，但新 Manager 行为测试已经成为父计划后续迁移的权威基线。
- 父计划 U3/U4 可以只新增领域 Command factory，父计划 U5-U8 可以只迁移调用者，不需要重新实现 history 或事件政策。

### Scope Boundaries

本文包含：

- core-only `CommandManager`、private bounded history ledger 与 Manager-specific public-safe result/snapshot/listener types；
- execute/no-op/failure、merge、undo/redo、host reset、revision、document events、snapshot subscribers、listener error isolation 与 non-reentry；
- fake Command 驱动的 contract tests，以及旧 history/capability 行为向 Manager 的 characterization 迁移；
- `commands/index.ts` 的包内公开面，供父计划 U3/U4 直接消费。

本文不包含：

- canvas、node、binding、rule、dataset、geometry、layer、pipe、paste、delete 或 user-import Command factory；
- `packages/editor-core/src/index.ts`、`headless/index.ts`、raw mutator、manual checkpoint 或 legacy history 的删除；
- selection reconciliation、selection hint 应用、hotkey、Stage、React、Vue 或 playground 迁移；
- async Command、command replay redo、自定义 inverse、history serialization、task transaction 或 AI Agent gateway；
- UI、浏览器交互、runtime connector 请求或外部副作用协调。

### Dependencies and Assumptions

- 父计划 U1 已由 `docs/plans/2026-07-17-001-refactor-document-command-contracts-plan.md` 完成；U2 直接消费 canonical document operations、readonly snapshot、JSON value isolation、issued-command guard/resolver 与 result/event unions。
- `DocumentCommandExecutionResult` 与 `DocumentChangeEvent` 的现有 discriminator 是固定前置；history navigation、host lifecycle apply、Manager snapshot 与 listener error 使用 U2 新增的 Manager-specific types，不改写 U1 union。
- Legacy `headless/history.ts` 在父计划 U5 前仍有大量 core、React 和 Vue 生产调用点；U2 不把它接入 Manager，也不让 Manager 依赖该 module。
- 时钟以同步函数注入，生产默认取当前毫秒时间；测试不用 fake global clock 即可精确覆盖边界与倒退时间。
- 本计划不增加外部依赖，也不改变 `EditorDocument` schema、JSON export 或 runtime dataset 协议。

### Sources

| Source | Relevance |
| --- | --- |
| `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` | Product Contract、父计划 KTD 与 U2 原始范围。 |
| `docs/plans/2026-07-17-001-refactor-document-command-contracts-plan.md` | 已完成 U1 的 verified handoff 与不可回扩边界。 |
| `packages/editor-core/src/commands/types.ts` | execute result、readonly document、selection hint 与 document event discriminator。 |
| `packages/editor-core/src/commands/commandIssuer.ts` | 唯一可执行 Command 的 runtime membership 与 package-private executor resolver。 |
| `packages/editor-core/src/commands/documentValue.ts` | canonical document 与 public JSON value isolation primitives。 |
| `packages/editor-core/src/headless/history.ts` | 现有 50-entry snapshot history、800ms merge 与 undo/redo 行为基线。 |
| `packages/editor-react/src/controller/editorController.ts` | 现有 stable snapshot cache、listener set copy 与 `useSyncExternalStore` 风格订阅模式。 |

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged.
本文把父计划 U2 拆成五个依赖有序的实现单元，并具体化 Manager operation results、双层 snapshot cache、history ledger、listener dispatch 与 legacy test migration。

### Key Technical Decisions

- KTD1. **Manager 私有持有 canonical document 与所有 document capabilities。** 外部只取得 frozen document、revision、`canUndo`、`canRedo` 和操作能力，不提供 writable state adapter。(session-settled: user-directed — chosen over keeping framework-owned writable documents: the manager must be the enforceable write authority; implements parent KTD1)
- KTD2. **所有 execute 可失败步骤都在 commit point 之前完成。** Manager 先验证 issuer、复制 draft、运行 executor、normalize、validate、compare，并隔离 output/hint；只有完整 candidate 和 public result 都准备成功才替换 live state。issuer membership、candidate document、busy guard 分别映射为 `invalid-command`、`invalid-document`、`reentrant`，其他 executor/outcome/clock failure 映射为 `execution-error`。构造和 host reset 的外部 document 先经 object-level validation 得到隔离的 typed value，再 normalize 并二次 validate；command draft 已从 canonical document 克隆，保持父计划规定的 normalize-then-validate 顺序。(session-settled: user-approved — chosen over mutating live state and restoring on failure: observers must never see partial writes; implements parent KTD3)
- KTD3. **History ledger 私有保存双 canonical snapshots。** Entry 保存 first before 与 latest after，undo/redo 通过 clone restore，不执行 Command；history object、entry 和 document references 都不进入 public snapshot。(session-settled: user-approved — chosen over command-specific inverse logic: snapshot restore preserves existing semantics without duplicate reverse rules; implements parent KTD4)
- KTD4. **execute 与非 Command 操作使用不同结果协议。** `execute` 继续返回 U1 的 changed/no-op/failed union；undo/redo 使用 navigation result，host reset 使用 applied result 并显式区分 document changed 与 equal apply，避免把“文档未变但历史已清空”误报成 Command no-op。
- KTD5. **Merge anchor 指向最近一次可合并 changed entry。** 匹配 type/group/target 且 elapsed 位于 0..800ms 时更新同一 entry 的 after/timestamp；failure/no-op 不读写 anchor，任何其他 committed history transition 清空或替换 anchor。(implements parent KTD5)
- KTD6. **Frozen document cache 与 Manager snapshot cache 分层。** document revision 未变时复用同一个 deep-frozen document；任何 document/history capability 的可观察变化使 Manager snapshot wrapper 失效，因此 equal reset 可刷新 capabilities 而不重克隆文档或伪增 revision。(implements parent KTD6, KTD7)
- KTD7. **Document events 与 snapshot invalidation 是两个 listener channel。** changed document operation 创建一个 frozen event；snapshot subscriber 只收到 invalidation 并重新读取 stable snapshot。两组 listener arrays 必须在首个 callback 前同时从各自 set 复制，随后在 operation guard 内依次运行；任一 callback 引发的 subscribe/unsubscribe 都只影响下一次 operation。
- KTD8. **提交、revision、history 与通知由同一 mutation lifecycle 裁决。** 所有内部状态先提交，再依次发布 document event 与 snapshot invalidation，最后返回 result；caller 不参与 checkpoint、redo clearing 或 event count 决策。(session-settled: user-approved — chosen over caller-managed checkpoint and notification rules: failure, no-op, merge, redo clearing, revision, and document-change events need one authority)
- KTD9. **Host reset 是 valid-document apply，不是 Command。** Invalid reset 原子失败；valid reset 无条件清空 past/future/merge，并以 document equality 决定是否递增 revision/发送 lifecycle event，同时总是产生一次 Manager snapshot invalidation。(implements parent KTD9)
- KTD10. **Mutation guard 覆盖同步 listener dispatch。** execute、undo、redo 和 reset 在 listener 全部完成前保持 busy；nested mutation 返回各自协议的 reentrant failure。`breakMerge()` 不改变 document/history stacks/revision，允许在 busy 期间幂等清除 anchor，以支持 listener 驱动的选择或上下文失效。listener error 被转换成独立 frozen diagnostic，error observer 自身抛错则被吞掉，绝不回滚已提交 document。(implements parent KTD5, KTD10)
- KTD11. **U2 只扩张 commands barrel。** `CommandManager` 和 Manager-specific public-safe types 从 `commands/index.ts` 可用，internal history entry/ledger、issuer resolver 与 mutable draft 仍不导出；package root cutover 留到父计划 U5。

### High-Level Technical Design

Manager 是 U1 primitives 与后续领域 Commands 之间唯一持有状态的层。

```mermaid
flowchart TB
  Issued[Issued DocumentCommand] --> Manager[CommandManager mutation guard]
  Manager --> Draft[Isolated EditorDocument draft]
  Draft --> Executor[Package-private executor]
  Executor --> Canonical[Normalize validate compare]
  Canonical -->|changed| Ledger[Private bounded history ledger]
  Canonical -->|failed or no-op| Stable[All Manager state preserved]
  Ledger --> Current[Canonical document and revision]
  Current --> FrozenDoc[Frozen document cache]
  FrozenDoc --> Snapshot[Manager snapshot cache]
  Current --> Event[Document change event channel]
  Snapshot --> Subscriber[Snapshot invalidation channel]
```

Execute 在单一 commit point 前准备所有可能失败的值。

```mermaid
sequenceDiagram
  participant Caller
  participant Manager
  participant Issuer
  participant Executor
  participant Ledger
  participant Listeners

  Caller->>Manager: execute issued command
  Manager->>Issuer: resolve membership and executor
  Manager->>Executor: apply isolated draft
  Executor-->>Manager: untrusted internal outcome
  Manager->>Manager: normalize validate compare isolate result
  alt failed or no-op
    Manager-->>Caller: failed or no-op with prior state intact
  else changed
    Manager->>Ledger: append or merge before and after
    Manager->>Manager: replace current increment revision invalidate caches
    Manager->>Listeners: document event then snapshot invalidation
    Manager-->>Caller: frozen changed result
  end
```

History entry 在 past/future 间移动，host reset 终止任何旧文档历史。

```mermaid
stateDiagram-v2
  [*] --> Clean
  Clean --> Undoable: changed execute
  Undoable --> Undoable: changed execute or merge
  Undoable --> Redoable: undo restores before
  Redoable --> Undoable: redo restores after
  Redoable --> Undoable: new changed execute clears future
  Undoable --> Clean: host reset clears history
  Redoable --> Clean: host reset clears history
  Clean --> Clean: equal or changed host reset
  Clean --> Clean: failed no-op or empty navigation
  Undoable --> Undoable: failed or no-op
  Redoable --> Redoable: failed or no-op
```

### Observable Transition Matrix

| Operation | Result | Document | History/future | Merge anchor | Revision/event | Snapshot subscriber |
| --- | --- | --- | --- | --- | --- | --- |
| changed execute | changed | replace once | append/merge; future cleared | update to eligible entry or clear | +1 / one command event | once |
| failed execute | failed | unchanged | unchanged | unchanged | unchanged / none | none |
| normalized-equal execute | no-op | unchanged | unchanged | unchanged | unchanged / none | none |
| non-empty undo/redo | changed navigation | restore before/after | move one entry | clear | +1 / one command event | once |
| empty undo/redo | no-op navigation | unchanged | unchanged | unchanged | unchanged / none | none |
| changed host reset | applied, changed | replace once | clear both | clear | +1 / one lifecycle event | once |
| equal host reset | applied, equal | reuse document | clear both | clear | unchanged / none | once |
| invalid/reentrant operation | failed | unchanged | unchanged | unchanged | unchanged / none | none |
| `breakMerge`，包括 busy dispatch 内调用 | void/idempotent | unchanged | unchanged | clear | unchanged / none | none |

### Manager Contract Shape

U1 固定以下 commands-layer surface，后续单元只补行为，不再重新设计 discriminator 或订阅职责：

```ts
export interface CommandManagerSnapshot {
  readonly document: ReadonlyEditorDocument;
  readonly documentRevision: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export type CommandManagerNavigationResult =
  | { readonly status: "changed" }
  | { readonly status: "no-op" }
  | { readonly status: "failed"; readonly reason: "reentrant"; readonly message: string };

export type CommandManagerLifecycleResult =
  | { readonly status: "applied"; readonly documentChanged: boolean }
  | {
      readonly status: "failed";
      readonly reason: "invalid-document" | "reentrant";
      readonly message: string;
    };

export interface CommandManagerListenerError {
  readonly channel: "document-change" | "snapshot-invalidation";
  readonly operation: "execute" | "undo" | "redo" | "reset";
  readonly message: string;
}
```

`CommandManager` 的 public methods 固定为 `getSnapshot()`、generic `execute(command)`、`undo()`、`redo()`、`resetDocument(document, { lifecycleType, reason })`、`breakMerge()`、`subscribe(listener)` 与 `subscribeDocumentChanges(listener)`；constructor options 只允许注入同步 `now()` 和单个 `onListenerError(diagnostic)` observer。`subscribe` 是 snapshot invalidation channel，两个 subscribe 方法都返回幂等 unsubscribe；`breakMerge()` 返回 `void`。构造非法 initial document 直接抛带 validation path 的 `TypeError`，因为对象尚未建立；构造完成后的所有 mutation 都返回对应 frozen result union，不用异常表达预期失败。

### Expected Output Structure

```text
packages/editor-core/src/commands/
├── __tests__/
│   ├── command-contract.test.ts
│   └── command-manager.test.ts
├── commandIssuer.ts
├── commandManager.ts
├── documentOperations.ts
├── documentValidation.ts
├── documentValue.ts
├── history.ts
├── index.ts
└── types.ts
```

`history.ts` 是 package-private ledger，不从 `commands/index.ts` 导出 entry、stack 或 mutation helper。
`commandManager.ts` 定义 public Manager runtime 与其 snapshot/navigation/lifecycle/listener types；现有 U1 result/event unions 保持不变。

### Sequencing

```mermaid
flowchart LR
  U1[U1 ledger and Manager contracts] --> U2[U2 atomic execute pipeline]
  U2 --> U3[U3 merge and navigation]
  U3 --> U4[U4 reset events and listeners]
  U4 --> U5[U5 legacy baseline migration and barrel]
  U5 --> ParentU3[Parent U3 and U4 domain commands]
  U5 --> ParentU5[Parent U5 public facade cutover]
```

### System-Wide Impact

- **editor-core:** 获得第一个持有 `EditorDocument` 的长期对象，但 legacy `HeadlessState` 仍临时并存；两者不得互相 adapter 或共享可写引用。
- **后续领域 Command:** 只需通过 U1 issuer 签发 intent/executor；Manager 统一提供 changed/no-op/failure、history 与 events。
- **React/Vue:** U2 不改调用者，但固定后续 shell 所依赖的 stable snapshot、capability 与 change-event semantics。
- **Public package:** U2 不改变 `@ek-aiot/2d-editor-core` root export；这是有意的中间状态，不是兼容层最终设计。

### Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| output/hint 在 document commit 后才发现非法，迫使回滚 | 把 outcome extraction、JSON isolation 与 selection hint validation 放在 commit point 前，并为每种非法公开值断言所有 Manager 字段不变。 |
| equal reset 的 revision 不变导致 capability snapshot 被错误缓存 | 分离 frozen document cache 与 Manager snapshot cache；equal reset 复用 document reference 但强制替换 wrapper 并通知一次。 |
| history snapshot 与 current 或外部 snapshot 共享引用 | ledger 只接收 canonical clone，restore 再 clone；public document 始终由 `createReadonlyEditorDocumentSnapshot` 单独生成。 |
| merge 因时钟倒退、no-op 或目标排序差异跨越错误边界 | Manager 只比较 issuer 已规范化 metadata，要求 elapsed 非负且不超过 800ms；failure/no-op 不触碰 timestamp。 |
| listener reentry 在已提交后插入第二次 mutation，打乱 event order | busy guard 覆盖全部 listener dispatch；nested operation 返回 reentrant failure，不能排队或抛出到原 caller。 |
| listener throw 让调用方误以为 changed execute 失败 | committed result 与 listener errors 分离；错误 observer 只报告 diagnostic，不能改变 result 或停止后续 listener。 |
| U2 为方便迁移提前修改 root/headless API | static export tests限定 U2 只改 commands barrel；legacy production imports 保持到父计划 U5。 |
| legacy history 与新 Manager 基线短期并存产生语义漂移 | 把 50/800、undo/redo 与 capability tests 迁到 Manager，并在 U2 文档中标明 legacy 只为未迁移调用者保留。 |

### Alternatives Considered

- **复用 `headless/history.ts` 作为 Manager backend:** 拒绝，因为它保存 caller checkpoint、只有 before snapshot，并把 no-op、redo clearing 与 merge 判断放在 mutator 之外。
- **redo 重新执行原 Command:** 拒绝，因为 executor 可能依赖后来改变的内部实现；父计划要求 snapshot restore，且外部副作用不得重放。
- **一个 listener channel 同时承担 UI snapshot 与 document-change:** 拒绝，因为 equal reset 需要刷新 capabilities 但不能伪造 document event，transient shell 也需要独立组合通知。
- **listener throw 使 execute 返回 failed 并回滚:** 拒绝，因为 document 已经原子提交，回滚会让前面已运行的 listener 与 revision/event 观察产生矛盾。
- **equal reset 返回 Command no-op:** 拒绝，因为它仍清空 history/merge 并要求 snapshot invalidation；使用 lifecycle applied result 才能表达该状态。

### Sources and Research

- `packages/editor-core/src/commands/commandIssuer.ts` 已证明 descriptor/intent 冻结与 registry membership，可直接为 Manager 提供 fake issued Commands 和 production resolver。
- `packages/editor-core/src/commands/documentValue.ts` 已提供 commit 前所需的 document 与 JSON-safe output/hint isolation，无需引入 immutable-state 库。
- `packages/editor-core/src/headless/__tests__/history-merge-window.test.ts` 与 `history-undo-redo.test.ts` 固定 50-entry、800ms、LIFO replay 和非法 snapshot 原子性基线。
- `packages/editor-react/src/controller/editorController.ts` 提供稳定 cached snapshot 与 copied listener set 的本地先例，但其 document/transient revision 混合语义不会被复制进 Manager。
- 仓库没有 `docs/solutions/` 或 `CONCEPTS.md`，且本单元不引入外部技术；本计划的 load-bearing choices 由父计划与当前代码直接约束。

---

## Implementation Units

### U1. Establish the Private History Ledger and Manager Contracts

**Goal:** 建立不泄漏 entry/document 引用的 bounded dual-snapshot ledger，并固定 Manager construction、snapshot 与非 Command operation result contract。

**Requirements:** R1, R6-R8, R12, R15; AE3-AE5.

**Dependencies:** Parent plan U1 is complete.

**Files:**

- Create `packages/editor-core/src/commands/history.ts`.
- Create `packages/editor-core/src/commands/commandManager.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-contract.test.ts`.
- Create `packages/editor-core/src/commands/__tests__/command-manager.test.ts`.

**Approach:**

- 在 `history.ts` 定义 package-private entry、past/future ledger 与 merge anchor，entry 保存 before、after、command type、可选 merge identity 和 committed-at timestamp。
- Ledger 只提供 append-or-merge、peek navigation、commit navigation、clear、break-merge 与 capability query；不接收 listener、不递增 revision，也不导出到 commands barrel。
- 在 `commandManager.ts` 定义 public Manager snapshot、history navigation result、lifecycle apply result、listener error diagnostic 与 construction options；不更改 U1 `DocumentCommandExecutionResult` 或 `DocumentChangeEvent`。
- Manager construction 先以 `validateEditorDocument(initialDocument)` 把 runtime-untrusted input 解码为隔离 typed value，再执行 normalize 与二次 validate；非法 initial document 以带 schema path 的 `TypeError` 失败，合法 initial value 建立 revision 0、空 history、一个 frozen document cache 和一个 stable Manager snapshot，不发送事件。
- 时钟通过 options 注入；history limit 与 merge window 固定为 50/800，不暴露可导致 consumer 语义分叉的 runtime 配置。

**Execution note:** 先用纯 fake documents/entries 写 ledger state-transition tests，再接 Manager；history object 永远不作为测试可写 escape hatch 暴露。

**Patterns to follow:** `packages/editor-core/src/headless/history.ts` 的 LIFO/limit 基线；`packages/editor-react/src/controller/editorController.ts` 的 cached snapshot 与 copied listener-set pattern；U1 public/internal barrel boundary。

**Test scenarios:**

1. Construction with a valid non-canonical document produces a normalized frozen snapshot at revision 0 with `canUndo=false` and `canRedo=false`, and no listener/event side effect.
2. Repeated `getSnapshot` without an observable transition returns the same wrapper and frozen document references.
3. Invalid initial structure, missing/duplicate identity or non-finite value fails construction with the validation path and does not expose a partial Manager.
4. Ledger append stores isolated before/after values, caps past at 50 and evicts the oldest whole entry without mutating surviving snapshots.
5. Type contract: Manager snapshot fields are deep readonly; navigation/lifecycle/error result unions narrow exhaustively and cannot be confused with `DocumentCommandExecutionResult`.
6. Internal boundary: history entry, stack mutation helpers, issuer resolver and mutable documents are absent from `commands/index.ts` and package-root types.

**Verification:** A Manager can be constructed and read safely, ledger transitions are deterministic under an injected clock, and no public API can inspect or edit past/future entries.

### U2. Implement the Atomic Execute Pipeline

**Goal:** 将 U1 issuer、document operations 与 JSON isolation 组合成一个 prepare-then-commit execute boundary，完整实现 changed/no-op/failed semantics。

**Requirements:** R1-R5, R7, R12; F1-F2; AE1-AE2.

**Dependencies:** U1.

**Files:**

- Modify `packages/editor-core/src/commands/commandManager.ts`.
- Modify `packages/editor-core/src/commands/history.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-manager.test.ts`.

**Approach:**

- execute 先拒绝 busy 或非 issued object，再通过 package-private resolver 取得 frozen intent 与 synchronous executor；guard 与 resolve 之间不得把 descriptor 交还外部代码。
- 从 canonical current clone isolated draft，在 try boundary 中运行 executor、normalize、validate 与 equality；normalization throw 映射为 invalid-document failure，不把 draft 或原始 error object 放进 public result。
- 把 executor outcome 当作 runtime-untrusted value：每个字段只读取一次，business output 使用 U1 JSON isolation，selection hint 只接受 `replace` 加非空 string ID array，并在 commit 前 clone-and-freeze。
- candidate equal 时返回 no-op 并复用原 snapshot/cache；changed 时把 current before 与 candidate after 交给 ledger，清空 future、替换 canonical current、递增 revision 并刷新 caches。
- changed result wrapper 自身冻结；failure/no-op wrapper 不携带不适用字段。此单元先记录可观察 state，listener dispatch 在 U4 接入。

**Execution note:** 以 parent AE4 风格先写 redo-available 的 failure/no-op tests；任何新增 commit 前步骤都必须加入“全部 Manager 字段不变”断言。

**Patterns to follow:** `resolveIssuedDocumentCommand` 的 private registry；`cloneAndFreezeJsonValue` 的 runtime validation；`normalizeEditorDocument` -> `validateEditorDocument` -> `areEditorDocumentsEqual` 的 U1 canonical pipeline。

**Test scenarios:**

1. Covers F1 / AE1. A valid changed fake command commits exactly once, returns frozen isolated output/hint, sets `canUndo=true`, clears future and increments revision once.
2. Forged plain/spread/prototype command returns `invalid-command` and preserves exact snapshot reference, ledger capabilities, revision and clock usage.
3. Executor throw or accessor/proxy outcome failure returns `execution-error`; draft partial writes and raw exception objects never escape.
4. Invalid normalized draft returns `invalid-document` with a stable diagnostic; current document, past/future, merge and cache references remain unchanged.
5. Invalid function/Date/Map/cyclic output, invalid hint kind, blank/non-string node ID or throwing outcome property maps to `execution-error` before commit with no selection hint.
6. Injected clock throw or non-finite timestamp maps to `execution-error` before the changed commit and preserves the prior Manager snapshot and history.
7. Covers F2 / AE2. A draft that mutates then normalizes back to current returns no-op, preserves redo and merge anchor, does not increment revision, and returns no output/hint.
8. Mutating the original initial document, original command intent, execute result, output, hint or current Manager snapshot after execute cannot change current or any later undo result.
9. A changed command after a prior undo clears future; each failure/no-op variant after undo preserves future and leaves `canRedo=true`.

**Verification:** Every possible failure before commit is atomic, every changed execute has one state transition, and no public value shares a mutable reference with canonical current or ledger entries.

### U3. Complete Merge, Undo, Redo, and Revision Semantics

**Goal:** 实现 exact-metadata merge 与 symmetric snapshot navigation，使每个实际 document transition 具有确定的 history、revision 与 command identity。

**Requirements:** R6-R10, R12, R14; F3; AE3-AE4, AE8.

**Dependencies:** U2.

**Files:**

- Modify `packages/editor-core/src/commands/history.ts`.
- Modify `packages/editor-core/src/commands/commandManager.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-manager.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/history-merge-window.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/history-undo-redo.test.ts`.

**Approach:**

- changed execute 根据 command type、merge group、target key 与 injected now 计算 eligibility；elapsed 必须非负且不超过 800ms，merge 更新 last entry after/timestamp 并保留 first before。
- 无 merge descriptor 的 changed execute 清空 anchor；不同 metadata、超时、时钟倒退或 intervening changed execute 建立新 entry，并把新 entry 设为 anchor only when it is mergeable。
- `breakMerge` 返回 `void`，只清 anchor，不修改 document、history stacks、revision 或 snapshot；它在 busy listener dispatch 内也允许调用，且重复调用幂等。failure/no-op 完全不读取或更新时间。
- undo 仅在 past 非空时 pop 一条 entry、clone restore before、push future、清 anchor、递增 revision；redo 对同一 entry 执行反向移动并 clone restore after。
- Navigation restore 使用 ledger 内已经 canonicalized 的 snapshots，不再 normalize，不运行 executor，也不携带 historical output/selection hint。
- 把旧 history merge/undo/redo assertions 复制为 fake issued Command 驱动的 Manager characterization；在父计划 U5 删除 legacy module 前，原文件仍保留精简的 legacy direct regression，特别覆盖 merge window、limit 与非法 replay 不先 pop stack 的原子性。

**Patterns to follow:** 旧 history 的 50-entry/LIFO expectations 与 U1 后加固的“失败 replay 不先 pop stack”原子顺序；父计划 exact merge identity 与 snapshot redo decision。

**Test scenarios:**

1. Covers AE3. Same type/group/target at elapsed 0, 1 and 800ms merges into one entry; one undo restores the first before and redo restores the latest after.
2. Elapsed 801ms, negative elapsed, different type/group/target, absent descriptor, intervening changed command and `breakMerge` each start a new chain.
3. Reordered target IDs match only when the factory already supplied the same target key; Manager does not reinterpret or sort metadata.
4. Failure/no-op between eligible changed commands preserves the anchor but consumes no history and does not refresh the anchor timestamp.
5. History keeps the latest 50 unmerged entries; merge at the limit updates the final entry without evicting another, and a new entry evicts exactly the oldest.
6. Covers F3 / AE4. Undo/redo move the same entry symmetrically, restore full canvas/nodes/datasets values and increment revision once per non-empty navigation.
7. Empty undo/redo returns navigation no-op with the exact same Manager snapshot reference and no clock, revision or capability change.
8. Undo/redo always clear merge; a subsequent mergeable command creates a fresh entry even when metadata and time otherwise match.
9. Changed execute after undo clears all future entries; repeated undo followed by partial redo preserves correct LIFO order before the branch.
10. Executor invocation count stays unchanged across any number of undo/redo operations, proving snapshot replay rather than Command re-execution.
11. A listener-time `breakMerge()` call clears the just-committed anchor without producing reentrant failure, snapshot invalidation or a second document event; repeated calls remain no-ops.

**Verification:** Manager replaces all behavioral assertions previously owned only by legacy history tests and proves bounded, branch-safe, merge-aware navigation without exposing stacks.

### U4. Add Host Reset, Events, Subscribers, and Non-Reentry

**Goal:** 完成 Manager lifecycle observation contract，使每个 committed operation 只发布正确通知，并隔离 listener failure 与 nested mutation。

**Requirements:** R10-R14; F3-F5; AE4-AE8.

**Dependencies:** U3.

**Files:**

- Modify `packages/editor-core/src/commands/commandManager.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-manager.test.ts`.

**Approach:**

- 为 document-change 与 snapshot invalidation 维护独立 listener sets；subscribe 返回幂等 unsubscribe。每次通知在首个 callback 前同时复制两个 sets，先运行 document callbacks，再运行 snapshot callbacks；本轮内的订阅变化只影响下一次 operation。
- 每次 changed execute/undo/redo/reset 先完成 canonical state、ledger、revision 与 cache commit，再创建一个 frozen `DocumentChangeEvent`，随后发布 document event 和一次 snapshot invalidation。
- Command event 的 execute/undo/redo 携带当前 operation 与原 entry command type；lifecycle event 只携带 caller 提供的 lifecycle type/reason，不伪造 command type。
- Host reset 先以 object-level validation 隔离 runtime-untrusted document，再 normalize 并二次 validate；任何一步失败都返回 `invalid-document`。valid apply 无条件清 history/merge。equal apply 复用 frozen document/revision 但替换 Manager snapshot wrapper 并只通知 snapshot subscribers；changed apply 同时发布 lifecycle event。
- busy guard 覆盖 prepare、commit、document listeners、snapshot listeners 与 listener-error reporting；所有 public mutation 在 guard 内被调用时返回 reentrant failure，read-only snapshot/capability reads 仍允许。
- 捕获 listener throw 后继续剩余 callbacks，并向 error observer 发送 frozen channel/operation/error-message diagnostic；message 提取必须处于独立 try boundary，遇到 throwing getter/proxy 或非 `Error` throw 时使用稳定 fallback，绝不把原始 thrown value 暴露给 observer。error observer throw 被吞掉且不能递归报告。

**Execution note:** 先固定 notification matrix 与 listener order，再接入 callbacks；不要用 event queue、microtask 或 Promise 绕开同步 non-reentry contract。

**Patterns to follow:** React controller 的 copied listener array 与 stable snapshot read；runtime connectors 的 error-isolation思路，但不引入 connector protocol 或异步调度。

**Test scenarios:**

1. Changed execute, undo and redo each emit one frozen command event with current revision/document and notify snapshot subscribers exactly once.
2. Changed host reset clears both stacks/merge, increments revision once, emits one lifecycle event with exact lifecycle type/reason and notifies snapshot subscribers once.
3. Covers AE5. Equal host reset after edits clears history, keeps document revision/event count/frozen document reference, replaces snapshot wrapper and notifies snapshot subscribers once.
4. Equal host reset on already-empty history still performs one explicit lifecycle snapshot invalidation while leaving document event/revision unchanged.
5. Invalid host reset returns failed and preserves document, history, merge, revision, both cache references and all listener counts.
6. Failed/no-op execute and empty navigation emit neither document event nor snapshot invalidation.
7. Event document, event wrapper and Manager snapshot are frozen; attempted nested mutation cannot affect current, history or a later listener's observation.
8. A document or snapshot listener attempting nested execute, undo, redo or reset receives reentrant failure; a nested `breakMerge()` remains allowed and only clears the anchor. The original operation remains successful and event ordering stays single-pass.
9. One throwing listener is reported on the correct channel, later listeners still run, unsubscribe remains idempotent, and listeners added or removed from either channel during document dispatch only affect the next operation.
10. Error observer throw is swallowed without an extra diagnostic, rollback, duplicate listener call or changed public operation result.
11. Listener callbacks may synchronously call `getSnapshot` and observe the already-committed revision/document/capabilities.
12. Throwing `message` getters, proxy errors and non-`Error` thrown values produce a frozen fallback diagnostic without interrupting later listeners or leaking the raw value.

**Verification:** The transition matrix is proven operation by operation, notification counts cannot be influenced by callers, and listener behavior cannot corrupt committed state or reenter Manager mutations.

### U5. Publish the Commands-Layer API and Lock the Migration Baseline

**Goal:** 让父计划 U3/U4 可直接消费 Manager，同时证明 U2 没有提前暴露 internal ledger 或破坏 legacy callers。

**Requirements:** R15-R16; all Success Criteria.

**Dependencies:** U1-U4.

**Files:**

- Modify `packages/editor-core/src/commands/index.ts`.
- Modify `packages/editor-core/src/commands/__tests__/command-contract.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/headless-capability-selectors.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/history-merge-window.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/history-undo-redo.test.ts`.

**Approach:**

- 从 `commands/index.ts` 显式导出 Manager runtime、Manager snapshot/navigation/lifecycle/listener public types；不导出 history entries/stacks、ledger helpers、issuer/resolver、executor 或 mutable document aliases。
- 扩充负向 API/type tests，证明 command barrel 既可构造/读取 Manager，又不能取得 universal draft mutation、history mutation 或内部 listener dispatch。
- 在 capability selector test 中增加 transitional parity block：对等 Manager transitions 的 `canUndo/canRedo` 与 legacy selector 结果一致，但不修改 `headless/selectors.ts` 或让 Manager 依赖 legacy state shape。
- 保留 package root 与 `headless/index.ts` 的现有 exports，明确 U2 完成不代表 breaking public cutover；父计划 U5 才移除 raw mutators/history 并 re-export Manager。
- 对旧 history tests 做最终命名和断言清理：Manager sections 是未来行为权威，legacy sections 只保护尚未迁移的生产调用点并标明由父计划 U5 删除。

**Patterns to follow:** U1 `commands/index.ts` 的 explicit public-safe export list、`command-contract.test.ts` 的 negative TypeScript assertions 和 root-leak checks。

**Test scenarios:**

1. Commands barrel exports `CommandManager` and all intended public-safe Manager types/values, while runtime keys contain no ledger, stack, raw draft, issuer or resolver symbol.
2. Compile-time consumers can execute an issued Command and exhaustively narrow execute/navigation/lifecycle results without importing internal modules.
3. Package root remains unchanged during U2 and does not accidentally expose Manager or private commands-layer internals before parent U5.
4. Equivalent initial/changed/undo/redo/reset sequences produce the expected `canUndo/canRedo` transitions in Manager and legacy capability selectors.
5. Legacy headless domain tests still compile and pass against unchanged `headless/history.ts`; no production file outside `commands` imports the new Manager in this unit.
6. Repository search confirms `commandManager.ts` and `history.ts` do not import `headless/history.ts`, `HeadlessState`, React, Vue, Pinia or Konva.

**Verification:** Parent U3/U4 can import the commands-layer Manager and issue fake or domain Commands, while package consumers remain on the old root API until the planned U5 cutover.

---

## Verification Contract

### Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| Manager focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/command-manager.test.ts` | execute、failure/no-op、history、merge、navigation、reset、events、subscriptions 与 non-reentry。 |
| Command contracts | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/command-contract.test.ts src/commands/__tests__/document-value.test.ts` | U1 contract 未回归，Manager public/internal exports 与 readonly value isolation 成立。 |
| History baseline | `pnpm --filter @ek-aiot/2d-editor-core test -- src/headless/__tests__/history-merge-window.test.ts src/headless/__tests__/history-undo-redo.test.ts src/headless/__tests__/headless-capability-selectors.test.ts` | 50/800、undo/redo 与 capability 迁移基线。 |
| Core full | `pnpm --filter @ek-aiot/2d-editor-core test` | legacy headless、Stage、codec 与 runtime behavior 在并存阶段未被破坏。 |
| Core type safety | `pnpm --filter @ek-aiot/2d-editor-core typecheck` | result/event narrowing、deep readonly、negative internal API assertions 与 strict ESM imports。 |
| Core declaration/build | `pnpm --filter @ek-aiot/2d-editor-core build` | ESM/d.ts 可生成且 private ledger/issuer 不从 package root 泄漏。 |
| Workspace type safety | `pnpm typecheck` | React、Vue 与 playground 的 legacy callers 在父计划 U5 前继续编译。 |
| Lint | `pnpm lint` | strict TypeScript、无 explicit `any`、listener/error code 符合仓库规范。 |
| Formatting | `pnpm format:check` | 仓库格式约定。 |

### State-Transition Gate

- 对 Observable Transition Matrix 的每一行至少有一个 test，changed execute、undo、redo、changed reset 与 equal reset 分别断言 document、past/future capability、merge、revision、event、snapshot subscriber 和 result。
- 所有 failure/no-op 测试在操作前保存 Manager snapshot reference 与可观察计数，操作后逐项断言 exact preservation，而不只比较 document value。
- Merge tests 使用 injected numeric clock 覆盖 0、800、801 与负 elapsed；不得依赖 fake global timers 或真实等待。
- Listener tests 同时覆盖 document channel、snapshot channel 与 error channel；每个 committed operation 的通知次数必须是 exact count，不使用 `atLeast`。

### Static Boundary Gate

- `packages/editor-core/src/commands/commandManager.ts` 与 `history.ts` 不得导入 `headless/history.ts`、`HeadlessState`、Konva、Pinia、React 或 Vue。
- `packages/editor-core/src/commands/index.ts` 与构建 declaration 不得导出 internal ledger、history entry、stack mutation、issuer resolver、executor 或 mutable draft。
- `packages/editor-core/src/index.ts` 与 `packages/editor-core/src/headless/index.ts` 在本文中不修改；root public cutover 仍属于父计划 U5。
- U2 production code 不包含 Promise、async listener queue、Command replay redo、selection state 或外部副作用调用。

### Behavioral Gate

本文没有 UI 或浏览器交互变化，不要求 playground 浏览器冒烟。
行为验证由 Node/jsdom 下的 Manager state-machine、type/export 与 legacy compatibility tests 完成；父计划 U6-U9 负责 Stage、React、Vue 和 browser parity。

---

## Definition of Done

### Global Completion

- U1-U5 全部完成，且没有把父计划 U3-U9 的领域命令、public cutover 或 framework migration 提前混入。
- `CommandManager` 是新 commands-layer 唯一 canonical `EditorDocument` owner，并且唯一裁决 execute、history、merge、redo clearing、revision、events 与 host reset。
- changed/no-op/failed、50-entry bounded history、0..800ms exact merge、undo/redo、changed/equal/invalid reset 与 listener failure/reentry 全部满足本文 transition matrix。
- 每个外部 document、snapshot、event、result、business output 与 selection hint 都 deep readonly 且 runtime isolated；history stack 与 mutable draft 不可从 public API 取得。
- Legacy headless history 与 root exports 仍可供未迁移 callers 使用，但 Manager tests 已成为父计划后续单元的行为权威，且新 Manager 不依赖 legacy module。
- 所有 Automated Gates、State-Transition Gate 与 Static Boundary Gate 通过；没有遗留临时 adapter、公开测试后门、重复 Manager stub 或废弃实验代码。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | private ledger、Manager construction/snapshot/result contracts 与 stable revision-0 cache 经过测试且 internal stacks 不泄漏。 |
| U2 | issued fake Command 的 changed/no-op/all-failure paths 在单一 commit point 下原子且 output/hint 完全隔离。 |
| U3 | 50/800 merge、branch-safe undo/redo、revision 与 snapshot replay 对称成立，executor 在 navigation 时不重放。 |
| U4 | changed/equal/invalid reset、两类 listeners、error channel 与 mutation non-reentry 精确满足 transition matrix。 |
| U5 | commands barrel public-safe、legacy capability/history baseline 已迁移、root/headless public API 保持到父计划 U5。 |

### Parent Plan Handoff

父计划 U3/U4 开始前必须能通过 `commands` layer 构造 Manager、签发并执行 fake Command、读取 frozen snapshot/capabilities、undo/redo、host reset、订阅 document changes 与 snapshot invalidation，并观察结构化 listener errors。
父计划 U5 开始前必须有负向 export tests 证明 internal history/issuer 仍未泄漏，同时 legacy root/headless callers 仍可编译，便于在一个后续 cutover 中删除旧写入口。
