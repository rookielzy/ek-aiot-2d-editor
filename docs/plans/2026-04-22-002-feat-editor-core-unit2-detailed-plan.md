---
title: "feat: Unit 2 细化——core v0.1 代码落位与 exports 收敛"
type: feat
status: completed
date: 2026-04-22
origin: docs/plans/2026-04-16-001-feat-editor-core-package-plan.md
---

# feat: Unit 2 细化——core v0.1 代码落位与 exports 收敛

## Overview

基于总计划 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 的 Unit 2，本计划聚焦把 `packages/editor/src` 中框架无关能力迁移到 `packages/editor-core/src`，并收敛为可发布的 core v0.1 exports：stage、types、runtime、utils。目标是“行为等价迁移 + 明确导出边界”，不引入 Vue/Pinia/materials 资源依赖。

## Problem Frame

当前 `packages/editor-core/src/` 仅有空目录，尚未承接任何可复用实现；而 React 侧最小可用链路依赖以下能力：

- `createStage/StageHandle` 与默认 UI token/messages；
- schema/interaction/runtime 类型；
- `bindingValues` 协议与 connectors；
- 文档 codec 与通用 utils。

若 Unit 2 只做“文件搬迁”而不收敛导出边界与行为一致性，会导致：

- core 包可编译但 API 不稳定，React 集成仍需猜测入口；
- editor 与 core 后续并行维护出现行为漂移；
- Unit 3（editor 包兼容迁移）缺少可依赖的核心契约。

## Requirements Trace

- R1. core 包保持 framework-agnostic（不引入 `vue/pinia`）。
- R2. core 导出以 stage + 纯 TS types/runtime 为主，不包含 Vue 组件。
- R4. React 可挂载/销毁 stage，并通过 set API 同步运行态输入。
- R5. core 导出默认 `StageUiTheme` / `StageUiMessages`。
- R6. React MVP 能力覆盖：选择、拖拽/缩放、文本编辑、管道绘制/编辑、PNG 导出。
- R10. core v0.1 exports 边界：stage/types/runtime/utils；不包含内置 materials/dnd/`types/ui`。
- U2-AC1. `packages/editor-core/src/index.ts` 对外导出与 R10 对齐且稳定。
- U2-AC2. 迁移后仍保持 editor 现有行为语义（为 Unit 3 re-export 做准备）。

## Scope Boundaries

- 不在本计划内改造 `packages/editor/src` 的引用方向（对应总计划 Unit 3）。
- 不在本计划内交付 React 集成文档（对应总计划 Unit 4）。
- 不在本计划内实现 headless（对应总计划 Unit 5/6）。
- 不在本计划内接入 materials 资源内置与 dnd 协议。
- 不在本计划内引入 SSR/Node 环境适配，保持 browser-first。

## Context & Research

### Relevant Code and Patterns

- 核心对外入口：`packages/editor/src/index.ts`
- stage 主入口与类型：`packages/editor/src/canvas/createStage.ts`、`packages/editor/src/canvas/stage/createStage/publicTypes.ts`
- stage 默认 token/messages：`packages/editor/src/canvas/stage/createStage/constants.ts`
- stage UI 类型：`packages/editor/src/canvas/stage/types.ts`
- runtime 协议：`packages/editor/src/runtime/protocolV1.ts`、`packages/editor/src/runtime/protocolV1Client.ts`
- runtime connectors：`packages/editor/src/runtime/connectors/httpPolling.ts`、`packages/editor/src/runtime/connectors/webSocket.ts`
- required key 收集：`packages/editor/src/runtime/requiredBindingKeys.ts`
- 类型与工具：`packages/editor/src/types/schema.ts`、`packages/editor/src/types/interaction.ts`、`packages/editor/src/types/runtime.ts`、`packages/editor/src/utils/editorDocumentCodec.ts`、`packages/editor/src/utils/nodeTypes.ts`、`packages/editor/src/utils/render.ts`、`packages/editor/src/utils/dom.ts`
- 非目标边界参考：`packages/editor/src/types/ui.ts`、`packages/editor/src/materials/**`、`packages/editor/src/canvas/CanvasHost.vue`

### Institutional Learnings

- 当前仓库没有 `docs/solutions/` 沉淀；本次采用“原路径语义等价迁移 + API 收敛”的低风险策略。
- `docs/decisions.md` 的 D1/D2/D4 对本次有效：状态 JSON 化、stage 回调回流、ESM + peerDependencies。

### External References

- 该任务在仓库内已有成熟实现模式（同源迁移），不需要额外外部调研。

## Key Technical Decisions

- 决策 1：采用“按域迁移”而非一次性全量拷贝，拆为 types/utils -> runtime -> stage -> exports 收敛，降低排障复杂度。
- 决策 2：stage 相关目录在 core 中保持与 `packages/editor/src/canvas/stage/**` 近似结构，减少相对路径重写风险和行为差异。
- 决策 3：`DEFAULT_STAGE_UI_THEME` / `DEFAULT_STAGE_UI_MESSAGES` 直接沿用现有常量结构，作为 core v0.1 稳定契约（see origin: `docs/brainstorms/react-core-first-requirements.md`）。
- 决策 4：Unit 2 期间明确“禁止导出清单”（`types/ui`、materials/dnd、Vue/Pinia store）并在导出测试中固化。
- 决策 5：对行为敏感模块采用轻量 characterization-first 执行姿态（尤其 `createStage`、`exportPng`、protocol parser）。

## Open Questions

### Resolved During Planning

- Q1：`StageUiTheme` / `StageUiMessages` 的最小集合取哪里？  
  A：使用 `packages/editor/src/canvas/stage/types.ts` + `packages/editor/src/canvas/stage/createStage/constants.ts` 的现有字段全集，先保持等价。

- Q2：stage 是否需要依赖 materials 内置资源才能在 core 可用？  
  A：不需要。继续通过 `resolveMaterialByType` 注入；无物料时走 shape fallback/warning 占位语义。

- Q3：Unit 2 是否要迁移 `types/ui`？  
  A：不迁移。`types/ui` 仍属于壳层 UI 语义，不在 core v0.1 边界。

### Deferred to Implementation

- Q4：`createStage` 内部某些 helper 是否可在迁移时顺带重构合并？  
  Deferred 原因：Unit 2 以等价迁移为首要目标，结构性重构放到行为验证完成后再评估。

- Q5：针对 connector 的测试替身（fetch/WebSocket mock）采用哪种具体实现？  
  Deferred 原因：属于实现细节，不影响当前计划的结构与覆盖范围。

## Output Structure

    packages/
      editor-core/
        src/
          index.ts
          createStage.ts
          stage/
            createStage/
              constants.ts
              helpers.ts
              input.ts
              inputPointerMove.ts
              materialResolver.ts
              modeTool.ts
              nodeRefresh.ts
              nodeRenderUpdate.ts
              nodeTheme.ts
              nodeTree.ts
              pipeAnchors.ts
              pipeDraft.ts
              pipeEdit.ts
              pipeEditDoubleClick.ts
              pipeEditDrag.ts
              pipeEditPreview.ts
              pipeSnap.ts
              publicTypes.ts
              runtimeDisplay.ts
              runtimeVisualRules.ts
              scene.ts
              selection.ts
              snapGuides.ts
              stageUi.ts
              viewTransform.ts
            bindingText.ts
            exportPng.ts
            grid.ts
            imageCache.ts
            math.ts
            nodeRenderer.ts
            pipeVertexEdit.ts
            snapping.ts
            textEditOverlay.ts
            transformerController.ts
            types.ts
          runtime/
            connectors/
              httpPolling.ts
              webSocket.ts
            protocolV1.ts
            protocolV1Client.ts
            requiredBindingKeys.ts
          types/
            schema.ts
            interaction.ts
            runtime.ts
          utils/
            editorDocumentCodec.ts
            nodeTypes.ts
            render.ts
            dom.ts
          __tests__/
            public-api-exports.test.ts
            editorDocumentCodec.test.ts
            protocolV1.test.ts
            protocolV1Client.test.ts
            requiredBindingKeys.test.ts
            createStage-contract.test.ts

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart LR
  Source["packages/editor/src (现有实现)"]
  CoreTypes["editor-core/types + utils"]
  CoreRuntime["editor-core/runtime"]
  CoreStage["editor-core/stage + createStage"]
  CoreIndex["editor-core/index.ts (公开导出面)"]
  Exclusion["排除项: types/ui, materials, dnd, vue/pinia"]

  Source --> CoreTypes
  Source --> CoreRuntime
  Source --> CoreStage
  CoreTypes --> CoreIndex
  CoreRuntime --> CoreIndex
  CoreStage --> CoreIndex
  Exclusion -. "不得进入 core exports" .-> CoreIndex
```

## Implementation Units

- [x] **Unit 2.1: 建立 Unit 2 测试与验收基线（core 包内最小测试入口）**

**Goal:** 为后续迁移建立可复用的验证入口，避免“迁移完再补测试”导致回归难定位。

**Requirements:** U2-AC1, U2-AC2

**Dependencies:** 总计划 Unit 1 完成（`packages/editor-core/package.json` 已存在并可执行脚本）

**Files:**
- Modify: `packages/editor-core/package.json`
- Create: `packages/editor-core/vitest.config.ts`
- Create: `packages/editor-core/src/__tests__/test-setup.ts`

**Approach:**
- 在 core 包内建立最小测试运行入口，优先覆盖纯逻辑与导出契约校验。
- 测试配置保持“仅 editor-core 生效”，避免影响现有仓库其它包。
- 先定义测试门槛与命名规范，后续各迁移单元直接落测试文件。

**Patterns to follow:**
- `package.json`（workspace 脚本组织方式）
- `eslint.config.mjs`（TS 规则约束）

**Test scenarios:**
- Happy path: core 包测试命令可执行并识别 `src/__tests__` 下测试文件。
- Edge case: 测试配置不应扫描 `packages/editor/src/**`，避免跨包耦合。
- Error path: 当测试环境缺失 DOM API 时，stage 相关测试应显式失败并可诊断。

**Verification:**
- core 包具备稳定测试入口；后续 Unit 2.2~2.5 可直接挂载测试用例。

- [x] **Unit 2.2: 迁移 types + utils + codec（纯逻辑域）**

**Goal:** 在 core 包内落地 schema/interaction/runtime 类型及通用工具，形成 runtime 与 stage 的基础依赖层。

**Requirements:** R1, R2, R10

**Dependencies:** Unit 2.1

**Files:**
- Create: `packages/editor-core/src/types/schema.ts`
- Create: `packages/editor-core/src/types/interaction.ts`
- Create: `packages/editor-core/src/types/runtime.ts`
- Create: `packages/editor-core/src/utils/editorDocumentCodec.ts`
- Create: `packages/editor-core/src/utils/nodeTypes.ts`
- Create: `packages/editor-core/src/utils/render.ts`
- Create: `packages/editor-core/src/utils/dom.ts`
- Test: `packages/editor-core/src/__tests__/editorDocumentCodec.test.ts`
- Test: `packages/editor-core/src/__tests__/nodeTypes-render-dom.test.ts`

**Approach:**
- 以“同名文件同语义”迁移，优先保持 API 与错误语义一致（尤其 codec 的错误消息格式）。
- 明确剔除 UI 壳层类型（`types/ui`）和 Vue 依赖路径，确保该层可被 React/其他宿主直接复用。
- 对 codec、文本类型判定、fallback render type 做优先覆盖测试，固定核心纯逻辑契约。

**Execution note:** 先补 characterization 覆盖，再做 parser/validation 分支的任何非平凡重排。

**Patterns to follow:**
- `packages/editor/src/types/schema.ts`
- `packages/editor/src/types/interaction.ts`
- `packages/editor/src/types/runtime.ts`
- `packages/editor/src/utils/editorDocumentCodec.ts`

**Test scenarios:**
- Happy path: `parseEditorDocumentJson` 可解析合法文档并保留关键字段（canvas/nodes/runtimeStyle）。
- Edge case: 单行文本类型换行归一化行为与现有实现一致。
- Error path: codec 对缺失字段、非法类型、越界值返回可预期错误信息。
- Integration: `utils/render` 的 fallback render type 与 `types/schema` 枚举组合一致，不出现无法渲染的内建类型断层。

**Verification:**
- types + utils 在 core 内可独立被 runtime/stage 引用，且测试覆盖关键分支通过。

- [x] **Unit 2.3: 迁移 runtime 协议与 connectors**

**Goal:** 在 core 包内提供完整 `bindingValues` 协议能力（解析、归约、客户端消息、HTTP/WS connectors、required keys）。

**Requirements:** R2, R10

**Dependencies:** Unit 2.2

**Files:**
- Create: `packages/editor-core/src/runtime/protocolV1.ts`
- Create: `packages/editor-core/src/runtime/protocolV1Client.ts`
- Create: `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- Create: `packages/editor-core/src/runtime/connectors/httpPolling.ts`
- Create: `packages/editor-core/src/runtime/connectors/webSocket.ts`
- Test: `packages/editor-core/src/__tests__/protocolV1.test.ts`
- Test: `packages/editor-core/src/__tests__/protocolV1Client.test.ts`
- Test: `packages/editor-core/src/__tests__/requiredBindingKeys.test.ts`
- Test: `packages/editor-core/src/__tests__/connectors-behavior.test.ts`

**Approach:**
- 协议层保持兼容：`v=1`、`snapshot/patch/error` 语义与现有实现一致。
- connectors 保持 browser-first 能力与错误分类（network/http/parse/protocol/ws/client）。
- 在 core 中继续复用 `BindingValues` 类型，不引入 UI 或 store 概念。

**Patterns to follow:**
- `packages/editor/src/runtime/protocolV1.ts`
- `packages/editor/src/runtime/protocolV1Client.ts`
- `packages/editor/src/runtime/connectors/httpPolling.ts`
- `packages/editor/src/runtime/connectors/webSocket.ts`

**Test scenarios:**
- Happy path: server `snapshot/patch` 消息可正确解析并归约为最新 `BindingValues`。
- Edge case: protocol client stringify 对 key 格式（`deviceId:propertyId`）与 ts 有效性校验保持严格。
- Error path: connectors 遇到 parse 失败、协议 error、HTTP 非 2xx、WebSocket 关闭时按既定错误类型上报。
- Integration: `requiredBindingKeys` 在包含 dataBindings + visualRules + pipe flow 配置的文档中去重输出正确 key 集合。

**Verification:**
- runtime API 在 core 内完整可用，且协议语义与现有 editor 实现一致。

- [x] **Unit 2.4: 迁移 stage 引擎与 createStage 公开契约**

**Goal:** 落地 core 的 `createStage/StageHandle` 与完整 stage 子模块，提供 React MVP 可用的画布引擎能力。

**Requirements:** R4, R5, R6, R10

**Dependencies:** Unit 2.2, Unit 2.3

**Files:**
- Create: `packages/editor-core/src/createStage.ts`
- Create: `packages/editor-core/src/stage/types.ts`
- Create: `packages/editor-core/src/stage/bindingText.ts`
- Create: `packages/editor-core/src/stage/exportPng.ts`
- Create: `packages/editor-core/src/stage/grid.ts`
- Create: `packages/editor-core/src/stage/imageCache.ts`
- Create: `packages/editor-core/src/stage/math.ts`
- Create: `packages/editor-core/src/stage/nodeRenderer.ts`
- Create: `packages/editor-core/src/stage/pipeVertexEdit.ts`
- Create: `packages/editor-core/src/stage/snapping.ts`
- Create: `packages/editor-core/src/stage/textEditOverlay.ts`
- Create: `packages/editor-core/src/stage/transformerController.ts`
- Create: `packages/editor-core/src/stage/createStage/constants.ts`
- Create: `packages/editor-core/src/stage/createStage/helpers.ts`
- Create: `packages/editor-core/src/stage/createStage/input.ts`
- Create: `packages/editor-core/src/stage/createStage/inputPointerMove.ts`
- Create: `packages/editor-core/src/stage/createStage/materialResolver.ts`
- Create: `packages/editor-core/src/stage/createStage/modeTool.ts`
- Create: `packages/editor-core/src/stage/createStage/nodeRefresh.ts`
- Create: `packages/editor-core/src/stage/createStage/nodeRenderUpdate.ts`
- Create: `packages/editor-core/src/stage/createStage/nodeTheme.ts`
- Create: `packages/editor-core/src/stage/createStage/nodeTree.ts`
- Create: `packages/editor-core/src/stage/createStage/pipeAnchors.ts`
- Create: `packages/editor-core/src/stage/createStage/pipeDraft.ts`
- Create: `packages/editor-core/src/stage/createStage/pipeEdit.ts`
- Create: `packages/editor-core/src/stage/createStage/pipeEditDoubleClick.ts`
- Create: `packages/editor-core/src/stage/createStage/pipeEditDrag.ts`
- Create: `packages/editor-core/src/stage/createStage/pipeEditPreview.ts`
- Create: `packages/editor-core/src/stage/createStage/pipeSnap.ts`
- Create: `packages/editor-core/src/stage/createStage/publicTypes.ts`
- Create: `packages/editor-core/src/stage/createStage/runtimeDisplay.ts`
- Create: `packages/editor-core/src/stage/createStage/runtimeVisualRules.ts`
- Create: `packages/editor-core/src/stage/createStage/scene.ts`
- Create: `packages/editor-core/src/stage/createStage/selection.ts`
- Create: `packages/editor-core/src/stage/createStage/snapGuides.ts`
- Create: `packages/editor-core/src/stage/createStage/stageUi.ts`
- Create: `packages/editor-core/src/stage/createStage/viewTransform.ts`
- Test: `packages/editor-core/src/__tests__/createStage-contract.test.ts`
- Test: `packages/editor-core/src/__tests__/stage-exportPng-error-messages.test.ts`

**Approach:**
- 迁移时保持 stage 目录内部依赖关系与时序逻辑不变，优先确保行为等价。
- `DEFAULT_STAGE_UI_THEME` / `DEFAULT_STAGE_UI_MESSAGES` 作为稳定导出契约一并迁移。
- `resolveMaterialByType` 延续注入式设计，确保 core 不绑定内置 materials 资源。
- 对跨域导出错误文案、selection 回调、node/pipe patch 回调做契约测试，减少回归盲区。

**Execution note:** 先写会失败的 callbacks/exportPng 契约测试，再进行 stage 文件重组，确保行为漂移可见。

**Patterns to follow:**
- `packages/editor/src/canvas/createStage.ts`
- `packages/editor/src/canvas/stage/createStage/publicTypes.ts`
- `packages/editor/src/canvas/stage/createStage/constants.ts`
- `packages/editor/src/canvas/stage/exportPng.ts`

**Test scenarios:**
- Happy path: `createStage(container)` 返回 `StageHandle`，并支持 `setNodes/setSelection/setCanvasConfig/setBindingValues` 驱动渲染状态更新。
- Edge case: `setUiTheme/setUiMessages` 后，stage helper 与 fallback 文案同步刷新且不破坏当前交互状态。
- Error path: `exportPng` 在非法尺寸/过大尺寸/跨域污染等场景返回既定错误语义。
- Integration: stage 回调（selection、nodesVisualPatch、nodeTextPatch、pipeDrawCommit、pipeEditCommit、toolRequest）可被宿主接收并形成闭环更新。

**Verification:**
- stage 能力在 core 包中独立可用，且关键回调与错误语义与现有实现对齐。

- [x] **Unit 2.5: 收敛 core 对外 exports 与边界守卫**

**Goal:** 将 Unit 2 迁移产物收敛到稳定 `index.ts` 导出面，并显式守卫“禁止导出清单”。

**Requirements:** R1, R2, R10, U2-AC1

**Dependencies:** Unit 2.2, Unit 2.3, Unit 2.4

**Files:**
- Modify: `packages/editor-core/src/index.ts`
- Modify: `packages/editor-core/README.md`
- Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`

**Approach:**
- 建立“白名单导出”：stage/types/runtime/utils 与默认 stage UI token/messages。
- 建立“黑名单守卫”：`types/ui`、`materials`、`dnd`、`stores`、Vue/Pinia 相关符号不得出现在 core 公共导出。
- README 更新 core v0.1 导出矩阵与非目标边界说明，避免下游误用内部路径。

**Patterns to follow:**
- `packages/editor/src/index.ts`
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（Unit 2 导出约束）

**Test scenarios:**
- Happy path: 顶层入口可导入 `createStage`、types、runtime connectors、codec/utils、默认 UI token/messages。
- Edge case: 导出名称冲突或重复时，可通过导出契约测试及时暴露。
- Error path: 尝试从 core 入口获取 UI/store/material 相关符号时应在编译期不可用。
- Integration: core public API 能被下游 ESM import，不依赖 `vue/pinia` 类型或运行时。

**Verification:**
- core 顶层 exports 与 R10 完全对齐，且边界守卫测试通过。

## System-Wide Impact

- **Interaction graph:** `@ek-aiot/2d-editor-core` 将成为 stage/types/runtime/utils 的新归属；Unit 3 将在此基础上把 editor 包导向 core。
- **Error propagation:** 协议解析与 connectors 错误分类进入核心 API 面，错误语义需稳定以避免下游处理逻辑漂移。
- **State lifecycle risks:** `createStage` 涉及全局监听与 overlay 生命周期；迁移中需重点关注 destroy/teardown 一致性。
- **API surface parity:** core 新导出面将被 React 直接消费；任何字段差异都会放大为外部破坏性变更。
- **Integration coverage:** 仅靠纯函数测试不足以证明 stage 回调闭环，必须保留最小集成契约测试。
- **Unchanged invariants:** `packages/editor/src` 现有对外 API 与 playground 行为在 Unit 2 不应变化；Unit 2 只在 core 包新增实现。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| 迁移过程中相对路径调整造成隐式行为变化 | 保持目录结构接近原实现，并用 contract 测试锁定关键行为 |
| core 误导出 UI/store/material 相关符号 | 在 `index.ts` 采用白名单导出并增加导出边界测试 |
| stage 模块回调语义漂移导致 React 侧集成失败 | 对 callbacks 与 exportPng 错误语义建立专门契约测试 |
| runtime connectors 在测试环境下难稳定复现 | 先覆盖 parser/reducer 纯逻辑，再对 connectors 采用可控 mock 场景 |
| Unit 1 未完成导致 Unit 2 无法串起构建与测试 | 明确 Unit 2 依赖 Unit 1，先完成脚手架与脚本基线 |

## Documentation / Operational Notes

- Unit 2 完成后，需要在总计划 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 勾选 Unit 2 并附导出矩阵快照。
- `packages/editor-core/README.md` 应同步明确 “what is included / not included”，避免 React 接入方误以为包含 materials/dnd。
- 2026-04-23 验收记录：
  - `pnpm --filter @ek-aiot/2d-editor-core test` 通过（9 个测试文件，24 条用例）。
  - `pnpm --filter @ek-aiot/2d-editor-core typecheck` 与 `pnpm --filter @ek-aiot/2d-editor-core build` 通过。
  - `pnpm typecheck`、`pnpm build`、`pnpm lint` 在 workspace 级别通过。

## Sources & References

- **Origin plan:** `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- **Origin requirements:** `docs/brainstorms/react-core-first-requirements.md`
- `packages/editor/src/index.ts`
- `packages/editor/src/canvas/createStage.ts`
- `packages/editor/src/canvas/stage/createStage/publicTypes.ts`
- `packages/editor/src/canvas/stage/createStage/constants.ts`
- `packages/editor/src/canvas/stage/types.ts`
- `packages/editor/src/runtime/protocolV1.ts`
- `packages/editor/src/runtime/protocolV1Client.ts`
- `packages/editor/src/runtime/connectors/httpPolling.ts`
- `packages/editor/src/runtime/connectors/webSocket.ts`
- `packages/editor/src/runtime/requiredBindingKeys.ts`
- `packages/editor/src/types/schema.ts`
- `packages/editor/src/types/interaction.ts`
- `packages/editor/src/types/runtime.ts`
- `packages/editor/src/utils/editorDocumentCodec.ts`
- `packages/editor/src/utils/nodeTypes.ts`
- `packages/editor/src/utils/render.ts`
- `packages/editor/src/utils/dom.ts`
- `docs/decisions.md`
