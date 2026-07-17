---
title: Document Value and Command Contracts - Plan
type: refactor
date: 2026-07-17
topic: editor-core-command-contracts
origin: docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: parent-plan-u1
execution: code
---

# Document Value and Command Contracts - Plan

## Goal Capsule

- **Objective:** 细化并完成总计划 U1，为后续 `CommandManager` 提供唯一、确定性的 `EditorDocument` 值管线，以及不可伪造、不可泄漏可写 draft 的 Command/result/event 契约。
- **Product authority:** `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md` 的 Product Contract 与 KTD 是行为权威；本文只细化其 U1，不改变父计划范围。
- **Execution profile:** Standard；变更集中在 editor-core，但会收紧导入校验、调整现有 normalization 语义并建立后续所有命令单元共享的内部协议。
- **Stop conditions:** 如果实现需要改变 `EditorDocument` schema、父计划的 snapshot/opaque Command 决策、现有 canonical JSON 的 roundtrip 结果，或必须在 U1 引入 Manager/history/领域命令，停止并回到父计划确认。
- **Tail ownership:** 实施者负责本文全部 U-ID、Verification Contract 与 Definition of Done；父计划的 U2-U9 仍由父计划继续跟踪。
- **Open blockers:** 无。

---

## Product Contract

### Summary

本计划建立两组基础能力。
第一组把 `EditorDocument` 视为 JSON-safe value，通过同一个对象解码器完成路径化校验，再提供确定性的 clone、normalize、equal 与 clone-and-freeze snapshot 操作。
第二组定义 opaque `DocumentCommand`、同步执行结果、一次性 `selectionHint` 和 document-change event，并通过未公开的 issuer registry 将公共命令描述与可写 draft executor 隔离。

### Problem Frame

当前文档能力分散在 `headless/document.ts`、`headless/equality.ts` 与 `utils/editorDocumentCodec.ts`：codec 对 JSON 字符串做严格字段校验，headless apply 走另一套宽松 normalization，document-level equality 和 deep-freeze snapshot 尚不存在。
`normalizeDataBindingItem` 还会在缺失 ID 时调用 `crypto.randomUUID()`，因此相同输入可能产生不同输出，也使 Manager 无法区分命令是否在创建前冻结了完整意图。

Command 侧目前没有类型或运行时边界。
如果公共对象直接携带 draft callback，或者只靠结构类型识别 Command，外部调用者就能重新获得通用文档写入口，破坏父计划要求的唯一写入权威。

### Requirements

以下 ID 引用父计划；正文描述 U1 对它们交付的前置能力，而不是重定义父计划的完整要求。

**Document authority and determinism**

- R1. 文档 clone、normalize、validate、equal 与 snapshot 必须共享明确的值语义，不向调用方返回内部可写引用，为 Manager 成为唯一写入权威提供基础。
- R6. `DocumentCommand` 必须保留具名领域意图，但公共契约不得暴露 mutable draft callback 或通用 patch 能力。
- R8. 内部 executor 契约必须是同步、本地且确定性的；类型层不得允许 Promise 结果或外部副作用句柄成为 Command 执行协议的一部分。

**Results, failures, and events**

- R9. changed 结果可以携带 JSON-safe business output 与一次性 replace-selection hint；两者必须是深只读值，且选择不进入文档快照。
- R10. 契约必须能区分伪造 Command、执行异常、非法文档与重入失败，并让 U2 在失败时保持 live document、history、redo、revision 和事件不变。
- R11. 契约必须把成功 no-op 与 changed、failed 区分；document equality 是 U2 裁决 no-op 的唯一值依据。
- R22. document-change event 必须是 command operation 与 host lifecycle 两类判别联合，并始终携带当前 revision 对应的深只读文档。

### Acceptance Examples

- AE1. **Covers R1, R11.** Given 一个包含 canvas、nodes、runtime rules、bindings、pipe geometry 与 datasets 的合法文档，when 连续 normalize 两次并分别 clone，then 两次结果深相等、数组顺序保持且没有调用随机 ID 生成器。
- AE2. **Covers R1, R10.** Given node、binding、visual rule、dataset 或 request entry 的 ID 缺失、空白或在其身份命名空间内重复，when 对象校验或 JSON 解析执行，then 返回指向第二个冲突位置的稳定错误且不生成替代 ID。
- AE3. **Covers R1, R9, R22.** Given 从 canonical document、business output 或 selection hint 创建公开值，when 调用方修改原输入或尝试修改返回值的任意嵌套对象/数组，then Manager 后续可持有的源值保持不变，返回值的所有可达容器均已冻结。
- AE4. **Covers R10, R11; advances parent F5 / AE4.** Given 两个 canonical documents，when 仅克隆或对象键插入顺序不同，then equality 判定相等；when canvas、node、rule、binding、pipe point 或 dataset 的任一嵌套值或数组顺序改变，then equality 判定 changed。
- AE5. **Covers R6, R8, R10.** Given 外部构造一个字段形状与 Command 相似的对象，when 包内 issuer guard 检查它，then 返回未签发；given core factory 通过 package-private issuer 创建 Command，then descriptor 可识别但枚举属性和公共类型中不存在 executor。
- AE6. **Covers R9, R22.** Given changed/no-op/failed result 与 execute/undo/redo/lifecycle event，when TypeScript 按 discriminator 收窄，then 每个分支只能访问本分支允许的数据，no-op/failed 不携带 selection hint，lifecycle event 不伪造 command type。

### Scope Boundaries

本文包含：

- schema v1 对象级解码、路径化诊断和身份唯一性校验；
- 确定性 document clone、normalize、validate、equal、deep-freeze snapshot；
- public-safe Command metadata、merge descriptor、business output、selection hint、execution result 与 event types；
- package-private issuer/executor registry 及其类型、运行时边界测试；
- 现有 codec/headless document 测试迁移到同一值语义。

本文不包含：

- `CommandManager`、history entry、merge window、revision、订阅或非重入状态机；
- canvas/node/runtime/geometry/layer/pipe/document 等领域 Command factory；
- React、Vue、Stage、hotkey 或 public root exports 的切换；
- `EditorDocument` schemaVersion 变更、旧文档 migration 或 history 序列化；
- UI、浏览器交互或 runtime connector 行为调整。

### Dependencies and Assumptions

- `EditorDocument` 继续是 schema v1，数组顺序对 nodes、rules、bindings、pipe points、datasets 与 request entries 都具有语义。
- 当前 codec 忽略未知字段并重建已知 schema；新对象解码器保留此兼容行为，不把未知字段带入 canonical document。
- ID 只要求是 trim 后非空的字符串，不静默 trim 或重写合法 ID；唯一性按保留后的精确字符串比较。
- U1 可以删除 normalization 中的随机 ID fallback，因为所有新身份将在父计划 U3/U4 的 Command 创建阶段分配；当前 core 创建 helper 已在调用 normalization 前提供 ID。
- `Object.freeze` 提供运行时只读保证，TypeScript deep-readonly type 提供编译期保证；两者都必须存在。

---

## Planning Contract

### Product Contract Preservation

Product Contract unchanged.
本文把父计划 U1 拆成四个依赖有序的实现单元，并具体化身份命名空间、codec 兼容边界、snapshot 语义和 issuer 交接面。

### Key Technical Decisions

- KTD1. **一个对象解码器是结构校验的唯一来源。** `unknown -> validation result` 负责字段类型、范围、optional/default 规则、已知字段投影和路径诊断；`parseEditorDocumentJson` 只负责 BOM/空白处理、`JSON.parse` 和错误文本适配，然后调用同一对象入口。(implements parent KTD3)
- KTD2. **身份校验按领域命名空间执行。** node ID 与 dataset ID 分别在 document 范围唯一；binding ID 与 visual-rule ID 分别在所属 node 内唯一；query entry ID 与 header entry ID 分别在所属 dataset collection 内唯一。重复错误指向第二次出现的路径并保留首次路径供诊断。
- KTD3. **Normalization 不分配身份。** normalize 只执行既有 trim、default、clamp、非法 rule case 过滤和 optional-empty canonicalization；缺失或空白 ID 原样进入 validator 并失败，所有 ID 分配留给后续 Command factory。(implements parent KTD2)
- KTD4. **不对有序集合排序。** canonicalization 保留所有 schema 数组顺序，只统一缺省/空 optional 字段和对象字段投影；document equality 对数组顺序敏感，但不依赖输入对象的键插入顺序。
- KTD5. **公开 snapshot 总是 clone 后 freeze。** snapshot helper 不冻结调用方对象本身，而是先按 schema 深克隆，再递归冻结所有可达 object/array，并返回 deep-readonly `EditorDocument`；U2 负责按 revision 缓存，U1 不引入 cache。(implements parent KTD6)
- KTD6. **Command descriptor 与私有 intent/executor 分离存储。** 公共 descriptor 只包含冻结的 command type 和可选 merge metadata；package-private issuer 校验、复制并冻结 JSON-safe intent payload，再由 registry 将 readonly intent 与 mutable draft executor 关联到 descriptor。guard 只接受 registry 签发实例，intent/executor 都不进入 enumerable keys、公共 barrel 或 package root declaration。(implements parent KTD2, KTD13)
- KTD7. **Merge descriptor 表达显式同类目标。** 可选 metadata 同时携带非空 merge group 与由 factory 规范化的 target key；缺失 descriptor 表示默认不合并。目标集合的排序、去重与 key 生成属于后续领域 factory，U1 只固定契约。
- KTD8. **Selection hint 是完整替换意图。** changed result 可携带一次 `replace` hint 和冻结的 node ID 列表；缺失 hint 表示壳层只过滤当前选择，空列表表示清空选择。no-op、failed、undo、redo 与 lifecycle event 不携带 hint。(implements parent KTD8)
- KTD9. **结果和事件使用互斥判别联合。** execute result 只有 changed/no-op/failed；failed reason 至少覆盖 invalid-command、execution-error、invalid-document 与 reentrant。document event 分为 command execute/undo/redo 和 host lifecycle replace/reset，公共分支共享 revision 与 frozen document，但不共享不适用字段。
- KTD10. **U1 不提前扩张 package root。** `commands/index.ts` 只选择性汇总 public-safe types/value types供包内后续单元使用，issuer/executor 不进入 barrel；Manager 与首批 factory 完成后再由父计划 U2/U5 一次性调整 `packages/editor-core/src/index.ts`。

### High-Level Technical Design

文档值能力分开处理不可信输入与已受类型约束的内部 draft，但最终汇入同一 validator 与 canonical value。

```mermaid
flowchart TB
  Json[JSON text] --> Parse[JSON parse]
  Unknown[Unknown object] --> Decode[Schema object decoder]
  Parse --> Decode
  Decode -->|invalid| Diagnostic[Path-aware validation error]
  Decode -->|valid known fields| Normalize[Deterministic normalize]
  Draft[Typed mutable draft from future Manager] --> Normalize
  Normalize --> Validate[Shared object validation]
  Validate -->|invalid| Diagnostic
  Validate -->|valid| Canonical[Canonical EditorDocument]
  Canonical --> Equal[Document equality]
  Canonical --> CloneFreeze[Schema clone then deep freeze]
  CloneFreeze --> Snapshot[Readonly document snapshot]
```

Command issuance keeps the only writable capability behind a package-private boundary.

```mermaid
flowchart TB
  Factory[Future domain command factory] --> Resolve[Resolve IDs payload targets]
  Resolve --> Issuer[Package-private issuer]
  Issuer --> Descriptor[Frozen opaque descriptor]
  Issuer --> Registry[Private frozen intent and executor registry]
  Consumer[External consumer] --> Descriptor
  Counterfeit[Structural counterfeit] --> Guard{Issuer guard}
  Descriptor --> Guard
  Guard -->|issued| FutureManager[Future CommandManager]
  Guard -->|not issued| Failure[invalid-command result]
  FutureManager --> Registry
  Registry --> Draft[Mutable isolated draft]
```

### Expected Output Structure

```text
packages/editor-core/src/commands/
├── __tests__/
│   ├── command-contract.test.ts
│   └── document-value.test.ts
├── commandIssuer.ts
├── documentValue.ts
├── index.ts
└── types.ts
```

`commandIssuer.ts` 是对父计划 Expected Core Layout 的细化，用于让 writable executor 不与 public-safe types 混放。
最终文件拆分可在不改变 barrel、registry 与测试边界的前提下微调。

### Sequencing

```mermaid
flowchart LR
  U1[U1 shared validator] --> U2[U2 deterministic values]
  U2 --> U3[U3 readonly snapshots]
  U3 --> U4[U4 command contracts and issuer]
  U4 --> ParentU2[Parent U2 CommandManager]
```

### Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| 收紧 ID 校验后拒绝过去被错误接受的文档 | 对每个身份命名空间增加合法、空白、重复 fixture；保留 schemaVersion 与已知合法 JSON 的解析结果，并把行为变化记录为父计划允许的 breaking cutover。 |
| codec 与 normalization 再次形成两套规则 | codec 只能调用对象解码入口；测试对同一对象的 string/object 入口结果与错误路径做成对断言。 |
| deep freeze 漏掉 rule case、pipe values 或 dataset entry | 使用覆盖全部 optional branches 的复杂 fixture，递归断言每个可达容器 `Object.isFrozen`，并从多层数组尝试 mutation。 |
| equality 误用 `JSON.stringify` 导致键顺序假 changed | 使用 schema-aware/JSON-value recursive comparison，并加入相同值不同键插入顺序的测试。 |
| issuer 只提供 TypeScript 伪 nominal，运行时仍可伪造 | 同时保留不可构造的 compile-time brand 与 package-private runtime registry，分别做负向类型和运行时测试。 |
| issuer helper 经 barrel 或声明文件泄漏 | `commands/index.ts` 采用显式 export list；构建后检查 package root declaration 不出现 issuer、executor、mutable draft callback。 |
| U1 为方便测试提前实现 mini Manager | 测试只调用 object/value helper 与 issuer guard；changed/no-op/failed 的状态转移、history 和事件发布全部留给父计划 U2。 |

### Sources and Research

- `docs/plans/2026-07-16-003-refactor-editor-core-command-manager-plan.md`：父计划 Product Contract、KTD1-KTD6、KTD8、KTD10、KTD13 与 U1 原始边界。
- `packages/editor-core/src/headless/document.ts`：现有 schema-aware clone/normalize、optional dataset export 与随机 binding ID fallback。
- `packages/editor-core/src/utils/editorDocumentCodec.ts`：现有路径化 schema v1 字符串解析与范围校验，是对象解码器的迁移源。
- `packages/editor-core/src/headless/equality.ts`：现有 binding/dataset 局部 equality，可作为 document-level equality 的语义参考。
- `packages/editor-core/src/headless/__tests__/document-normalize.test.ts` 与 `document-roundtrip.test.ts`：当前 normalization、selection reset、optional datasets 与 roundtrip 基线。
- `docs/architecture.md` 与 `docs/decisions.md`：可序列化 document、单向 patch 回流与 schemaVersion 1 约束。
- 仓库没有 `CONCEPTS.md` 或 `docs/solutions/`；本计划不引入外部依赖，现有直接代码模式足以支撑实现决策。

---

## Implementation Units

### U1. Extract the Shared Object Validator and Identity Rules

**Goal:** 将 codec 的字段解码提升为 string/object 共用的 `EditorDocument` 对象校验入口，并补齐所有实体身份约束。

**Requirements:** R1, R10; AE2; KTD1, KTD2.

**Dependencies:** None.

**Files:**

- Create `packages/editor-core/src/commands/documentValue.ts`.
- Create `packages/editor-core/src/commands/__tests__/document-value.test.ts`.
- Modify `packages/editor-core/src/utils/editorDocumentCodec.ts`.
- Modify `packages/editor-core/src/__tests__/editorDocumentCodec.test.ts`.

**Approach:**

- 把现有 `parseCanvas`、node/rule/binding/dataset parser 与 path helper 收敛到一个接受 `unknown` 的对象解码流程；流程重建 schema 已知字段，因此未知字段仍按当前行为被忽略。
- 返回判别式 validation result，错误至少保留 category、path 与人类可读 message；string codec 将其适配成现有 `ParseEditorDocumentResult.error` 字符串，保持既有错误文案类别和路径。
- 对 node、binding、visual rule、dataset、query entry、header entry 的 ID 统一执行 string、trim 后非空校验，并按 KTD2 检测重复。
- 重复项诊断以第二项 path 为主并携带首次 path，不对 ID 做 trim、UUID 格式强制、自动修复或重命名。
- JSON syntax error、空文本、BOM、root 非 object、schemaVersion 不匹配仍由 `parseEditorDocumentJson` 保持当前入口语义。

**Execution note:** 先为现有 codec 成功/失败 fixture 增加 object-entry characterization，再提取 parser，确保重构没有丢失路径诊断。

**Patterns to follow:** `packages/editor-core/src/utils/editorDocumentCodec.ts` 的 `pathKey`/`pathIndex`/`require*` 诊断模式；runtime parser 的判别结果模式。

**Test scenarios:**

1. Happy path: 同一个完整 schema v1 object 通过 object validator 与 JSON string parser 得到深相等的已知字段投影，且保留 nodes/datasets/rules/bindings/pipe fields 的顺序。
2. Compatibility: BOM、首尾空白、optional `runtimeDatasets` 缺失和未知 extra keys 继续按当前 codec 语义处理。
3. Error path: root、schemaVersion、canvas、node visual、pipe geometry、rule case、binding format 与 dataset request 的现有非法 fixture 继续返回包含原字段 path 的诊断。
4. Covers AE2. node ID 缺失、非 string、空字符串和全空白字符串分别失败，并指向 `nodes[index].id`。
5. Covers AE2. 第二个重复 node/dataset ID 失败，错误同时标识冲突 path 与首次出现 path。
6. Covers AE2. 同一 node 内重复 binding ID 或 visual-rule ID 失败；不同 node 复用局部 ID 不失败。
7. Covers AE2. 同一 dataset 的 query 内或 headers 内重复 entry ID 失败；query 与 header 之间复用 ID 按不同 collection namespace 处理。
8. Error path: 任意 schema 数字为 `NaN`、`Infinity` 或 `-Infinity` 的 object input 都失败，不被 JSON stringify 的 `null` 行为掩盖。

**Verification:** string/object 两个入口只存在一个字段校验实现；所有错误均可定位到 repo 使用者能理解的 schema path，validator 不调用随机数、时钟、DOM 或 Konva。

### U2. Build Deterministic Canonical Document Operations

**Goal:** 建立无随机性、幂等且 order-preserving 的 clone/normalize/equal 管线，并让 legacy headless adapter 与 codec 使用同一组 document primitives。

**Requirements:** R1, R10, R11; AE1, AE4; KTD3, KTD4.

**Dependencies:** U1.

**Files:**

- Modify `packages/editor-core/src/commands/documentValue.ts`.
- Modify `packages/editor-core/src/headless/document.ts`.
- Modify `packages/editor-core/src/headless/equality.ts`.
- Modify `packages/editor-core/src/utils/editorDocumentCodec.ts`.
- Modify `packages/editor-core/src/commands/__tests__/document-value.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/document-normalize.test.ts`.
- Modify `packages/editor-core/src/headless/__tests__/document-roundtrip.test.ts`.
- Modify `packages/editor-core/src/__tests__/editorDocumentCodec.test.ts`.

**Approach:**

- 将 schema-aware document clone、完整 document normalize 与 document equality 的底层所有权移到 `documentValue.ts`；`headless/document.ts` 只保留 legacy state adapter 和必要 re-export，避免两模块相互 import 或复制第二套字段逻辑。
- 从 `normalizeDataBindingItem` 删除 `crypto.randomUUID()` fallback；normalization 保留传入 ID，validator 负责拒绝缺失/空白身份。
- canonicalization 保留数组顺序，省略空 `runtimeDatasets`、空 `runtimeStyle.visualRules` 和值为 `undefined` 的 optional keys，使同一语义只产生一种 document shape。
- codec 对不可信 object 先严格解码，再 normalize 并复验 canonical output；future Manager 可对内部 draft 先 normalize 再 validate，两个调用顺序共享同一 primitives。
- document equality 比较 schema 值而非对象引用或 `JSON.stringify` 文本；所有数组 order-sensitive，object key insertion order 不影响结果。
- legacy `applyHeadlessDocument` 先在隔离值上完成 normalize 和 validate，失败时抛出带路径的稳定错误且不修改 state/selection，成功后才一次写入并清空 selection；`exportHeadlessDocument` 委托共享 clone/canonical shape 并保持无 datasets 时不增加空字段。这些公开 adapter 的删除仍属于父计划 U5。

**Execution note:** 删除随机 fallback 前先定位所有 `normalizeDataBindingItem` caller；只允许 entity factory 生成 ID，normalizer 不再承担构造职责。

**Patterns to follow:** `cloneNodeInstance`、`cloneRuntimeHttpDatasets`、`normalizeRuntimeStyle`、`normalizeBusinessData` 的显式 schema 投影；`areDataBindingItemsEqual` 与 `areRuntimeHttpDatasetsEqual` 的值比较。

**Test scenarios:**

1. Covers AE1. 完整文档 normalize 两次得到深相等结果，且测试 stub `crypto.randomUUID` 为抛错时仍可完成 clone/normalize/validate。
2. Covers AE1. 合法 binding ID、rule ID、node ID 和 dataset entry ID 在 normalize 后逐字保留，不 trim、不替换。
3. Compatibility: visual/business/runtime 的既有 trim、clamp、default 和 invalid-case filtering 保持当前结果；fixture 改用固定合法 binding ID，不再断言随机补 ID。
4. Compatibility: export/apply/export roundtrip 保持 canvas、nodes、pipe、rules、bindings 和 datasets；selection 仍在 apply 后清空。
5. Edge case: 缺失或空 `runtimeDatasets`、`visualRules` 与 optional pipe flow fields 归一为唯一 shape，反复 roundtrip 不增删有语义的字段。
6. Covers AE4. 深克隆、键插入顺序不同但 schema 值相同的 documents 判等。
7. Covers AE4. 分别改变 canvas scalar、node scalar、binding、rule case、pipe point、dataset mapping 或任一数组顺序，document equality 判定不等。
8. Error path: normalize 后仍含非法 ID、非有限 geometry/visual 数字或重复身份时，共享 validator 拒绝 canonical candidate。
9. Error path: legacy apply 收到 normalize 后仍非法的 document 时抛出路径化错误，原 canvas/nodes/datasets/selection 保持逐层相等。

**Verification:** `documentValue.ts` 是 document-level clone/normalize/equal 的组合入口；normalization 路径中没有 ID/时钟生成，codec 与 headless roundtrip 测试无随机 UUID stub。

### U3. Add Deep-Readonly Snapshot and JSON Value Isolation

**Goal:** 同时建立编译期与运行时深只读保证，使未来 Manager snapshot、event、business output 和 selection hint 不泄漏内部引用。

**Requirements:** R1, R9, R22; AE3; KTD5, KTD8.

**Dependencies:** U2.

**Files:**

- Modify `packages/editor-core/src/commands/documentValue.ts`.
- Create `packages/editor-core/src/commands/types.ts`.
- Modify `packages/editor-core/src/commands/__tests__/document-value.test.ts`.

**Approach:**

- 定义可用于 `EditorDocument` 与 command payload/output 的 JSON-safe value 类型及 deep-readonly 映射；functions、class instances、DOM/Konva objects 和 `undefined` array items 不属于公开 command value contract。
- snapshot helper 先通过 schema clone 断开输入引用，再递归 freeze；不得原地冻结 future Manager 的 canonical mutable document 或调用方传入对象。
- 为 command business output 和 selection hint 提供相同的 runtime JSON validator 与 clone-and-freeze value primitive；入口接受 `unknown` 并返回判别结果，避免类型断言绕过后泄漏 function、class instance 或含 `undefined` 的数组，也避免 U2 Manager 为不同公开通道重复实现 isolation。
- deep-freeze 遍历全部 own JSON containers；primitive 原样返回，optional property 由 canonicalization 决定是否存在。
- U1 helper 不实现 revision cache；父计划 U2 在 commit 后每个 revision 只创建一次 frozen snapshot。

**Patterns to follow:** schema-aware clone 先隔离、再暴露值的现有 document export 思路；TypeScript strict/no `any` 约束。

**Test scenarios:**

1. Covers AE3. snapshot 与源 document 的 root、canvas、nodes、visual、business data、rule cases、pipe points、datasets、query/header 和 mapping 均不共享对象/数组引用。
2. Covers AE3. snapshot 创建后修改源 document 的任意嵌套值不会改变 snapshot。
3. Covers AE3. 对 snapshot 的 nested assignment、array push/splice 或 optional collection mutation 不会改变 snapshot 或源 document；测试同时断言所有可达容器 `Object.isFrozen`。
4. Happy path: primitive、object、nested array 组成的 business output 经 clone-and-freeze 后值不变且引用隔离。
5. Edge case: 空 selection replacement list 被保留为 frozen empty array，而 absent hint 与 empty hint 在类型和值层保持可区分。
6. Type contract: readonly document、output 和 node ID list 的写入在 TypeScript 检查中失败，不依赖 runtime exception 才发现。
7. Error path: function、Date、Map、DOM node、cyclic object 或含 `undefined` array item 的 unknown output 被 runtime JSON validator 拒绝且不返回部分 frozen value。

**Verification:** 对外值具备 deep-readonly 声明与 deep-freeze runtime guarantee；测试不依赖引擎是否对 frozen assignment 抛出特定错误，只验证冻结状态和值隔离。

### U4. Define Opaque Command, Result, Event, and Issuer Contracts

**Goal:** 固定父计划 U2-U8 共用的 Command/result/event 协议，并建立公共 descriptor 与 package-private mutable executor 之间的不可绕过边界。

**Requirements:** R6, R8-R11, R22; AE5, AE6; KTD6-KTD10.

**Dependencies:** U3.

**Files:**

- Modify `packages/editor-core/src/commands/types.ts`.
- Create `packages/editor-core/src/commands/commandIssuer.ts`.
- Create `packages/editor-core/src/commands/index.ts`.
- Create `packages/editor-core/src/commands/__tests__/command-contract.test.ts`.

**Approach:**

- 定义 compile-time opaque `DocumentCommand` descriptor；公共字段只有 immutable command type 与可选 merge descriptor，不包含 `apply`、draft、undo 或外部 side-effect callback。
- issuer 接受已解析的 public metadata、JSON-safe private intent payload 与同步 internal executor；它防御性复制并冻结 descriptor 和 private intent，再把 readonly intent/executor 保存在 package-private runtime registry。guard/resolve 仅供 future Manager 与包内测试导入。
- issuer runtime membership 是执行资格来源；prototype、字段相同、symbol 猜测或对象 spread 产生的副本均不得通过。
- changed result 携带 frozen business output 与可选 replace-selection hint；no-op 只表达成功无变更；failed 携带稳定 reason 与诊断，三者字段互斥。
- command event 的 operation 仅为 execute/undo/redo 并携带 command type；lifecycle event 携带 lifecycle type 与 reason，不携带虚假 command metadata；二者共享 revision 与 readonly document。
- internal executor 只接受 mutable isolated draft 与 registry 持有的 readonly intent，并同步返回 package-internal outcome；不得通过闭包依赖调用方可变 payload，Promise、Manager、history、event emitter 与 framework state 也不进入该协议。
- `commands/index.ts` 使用显式 export list 暴露 public-safe types/value types，明确不 re-export issuer、registry、executor 或 mutable draft aliases；本单元不修改 package root `index.ts`。

**Execution note:** 以负向契约测试先固定“外部能看到什么、不能构造什么”，再实现最小 issuer registry；不要为测试创建临时 CommandManager。

**Patterns to follow:** core 现有 discriminated result unions；`src/index.ts` 与 `headless/index.ts` 的显式 ESM exports；package `exports` 仅允许 root subpath 的边界。

**Test scenarios:**

1. Covers AE5. package-private test issuer 创建的 descriptor 通过 runtime guard，并可由 internal resolver 取回原同步 executor。
2. Covers AE5. plain object、spread clone、prototype clone 和字段相同的 frozen object 都无法通过 issuer guard。
3. Covers AE5. `Object.keys`、property descriptors 与 public type surface 看不到 executor、mutable draft callback 或 registry token。
4. Runtime isolation: issuer 冻结 command type、merge group、target key 与任何公开 metadata；签发后修改输入 metadata 不改变 descriptor。
5. Intent isolation: 签发后修改原 private payload 的嵌套对象/数组不改变 registry intent，executor 取得的 intent 深冻结且 public descriptor 无法访问它。
6. Type contract: 外部风格的结构对象不能赋给 opaque `DocumentCommand`，公共字段不可写，internal executor 不能返回 Promise。
7. Covers AE6. changed/no-op/failed result 可穷尽收窄；only changed 可访问 output/selection hint，only failed 可访问 failure reason。
8. Covers AE6. execute/undo/redo event 必须带 command type；lifecycle event 必须带 lifecycle type/reason，错误组合在 TypeScript 检查中失败。
9. JSON safety: function、Date、Map、DOM node 或含 `undefined` array item 的 intent/business output/metadata 无法进入 public value contract；U3 的 runtime validator 对类型断言绕过返回结构化错误，供 issuer 或父计划 U2 映射为 failed result。
10. Build boundary: package declaration/root export 中不存在 issuer、intent、executor 或 mutable draft；`commands/index.ts` 的 public-safe exports 可被父计划 U2 直接消费。

**Verification:** future Manager 获得一个明确的 issued-command guard、executor resolver、result/event union 与 readonly snapshot 类型，不需要修改 U1 契约即可实现 execute/no-op/failure/undo/redo/reset。

---

## Verification Contract

### Automated Gates

| Gate | Command | Proves |
| --- | --- | --- |
| U1 focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/document-value.test.ts src/__tests__/editorDocumentCodec.test.ts` | string/object validator、身份规则、路径诊断与 codec 兼容。 |
| U2 focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__/document-value.test.ts src/headless/__tests__/document-normalize.test.ts src/headless/__tests__/document-roundtrip.test.ts` | normalization 幂等、无随机 ID、equality 与 legacy adapter roundtrip。 |
| U3-U4 focused | `pnpm --filter @ek-aiot/2d-editor-core test -- src/commands/__tests__` | deep-freeze isolation、opaque type、issuer guard、result/event contracts。 |
| Core full | `pnpm --filter @ek-aiot/2d-editor-core test` | codec/headless/stage/runtime 既有行为没有被基础层重构破坏。 |
| Core type safety | `pnpm --filter @ek-aiot/2d-editor-core typecheck` | negative type assertions、同步 executor 与 readonly contracts 成立。 |
| Declaration/build | `pnpm --filter @ek-aiot/2d-editor-core build` | ESM 与 d.ts 可生成，internal issuer 未从 package root 泄漏。 |
| Workspace type safety | `pnpm typecheck` | Vue、React 与 playground 当前调用者仍可编译，或所有预期 breaking caller 已在本文范围内同步调整。 |
| Lint | `pnpm lint` | strict TypeScript、无 explicit `any`、import/export 边界符合仓库规则。 |
| Formatting | `pnpm format:check` | 仓库格式约定。 |

### Static Contract Gates

- `packages/editor-core/src/commands/documentValue.ts`、`packages/editor-core/src/headless/document.ts` 与 `packages/editor-core/src/utils/editorDocumentCodec.ts` 的 normalization/validation 路径不得调用 `crypto.randomUUID`、`Date.now` 或 DOM API。
- field parser 只能有一个 object-level 入口；`parseEditorDocumentJson` 不复制 canvas/node/rule/binding/dataset 字段校验。
- `packages/editor-core/src/commands/index.ts` 与构建后的 root declaration 不得导出 issuer registry、executor、mutable draft callback 或通用 patch function。
- 本文新增测试不得创建 Manager/history stub 来模拟父计划 U2 行为。

### Behavioral Gate

本计划没有 UI 或浏览器交互变化，不要求 playground 浏览器冒烟。
行为验证由 Node/jsdom 下的 value、codec、type 与 package boundary tests 完成；父计划 U6-U9 负责真实交互链路。

---

## Definition of Done

### Global Completion

- U1-U4 全部完成，且没有把父计划 U2-U9 的实现提前混入本变更。
- string JSON 与 unknown object 共享一个 schema v1 validator，现有诊断保持路径化，新身份错误覆盖所有已定义命名空间。
- document clone/normalize/validate/equal/freeze 均确定性、幂等、order-aware，normalization 不生成任何 ID。
- readonly snapshot、business output 与 selection hint 在 TypeScript 和 runtime 两层都不泄漏嵌套写引用。
- public Command descriptor 不暴露 draft executor，结构伪造对象无法通过 package-private issuer guard。
- changed/no-op/failed result 与 command/lifecycle event 契约足以让父计划 U2 直接实现状态机，无需重新定义 discriminator 或字段归属。
- 所有 Automated Gates 与 Static Contract Gates 通过；没有遗留临时 parser、重复 clone/equality、测试专用 public export 或废弃实验代码。

### Per-Unit Completion

| Unit | Done when |
| --- | --- |
| U1 | object/string 校验共享字段 parser，路径诊断与全部身份命名空间的空白/重复测试通过。 |
| U2 | clone/normalize/equal 统一、无随机 ID、legacy apply/export 与 codec roundtrip 使用同一 document value 语义。 |
| U3 | snapshot/output/hint 完成 clone-and-freeze，所有可达容器冻结且 deep-readonly 类型阻止写入。 |
| U4 | opaque descriptor、private issuer registry、同步 executor、result/event unions 和负向 export/type 测试全部成立。 |

### Parent Plan Handoff

父计划 U2 开始前必须能直接取得以下已验证能力：canonical document 构造与校验、document equality、readonly snapshot、issued-command guard、internal executor resolver、execution result types 和 document event types。
U2 只负责把这些能力组合成 Manager lifecycle；如果 U2 仍需修改身份规则、snapshot 语义或 result/event discriminator，视为本文契约未完成而不是 U2 的普通实现细节。
