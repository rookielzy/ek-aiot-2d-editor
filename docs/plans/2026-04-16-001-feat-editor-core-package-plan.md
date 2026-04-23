---
title: "feat: 新增 @ek-aiot/2d-editor-core（React 可用 Core + Headless 路线）"
type: feat
status: active
date: 2026-04-16
origin: docs/brainstorms/react-core-first-requirements.md
---

# feat: 新增 @ek-aiot/2d-editor-core（React 可用 Core + Headless 路线）

## Overview

在 `packages/` 下新增发布包 `@ek-aiot/2d-editor-core`，将编辑器中“框架无关”的能力（Konva stage 引擎、Schema/Runtime types、bindingValues 协议/连接器、文档 codec、通用 utils）抽成单独的 core 包，供 React（CRA/Webpack 5 优先）直接使用，不再依赖 `vue/pinia`。

在 core 稳定后（同一份包内）逐步补齐 headless 能力层：先做 H1（state+history+stage 回调落库），再做 H2（内部 clipboard + 全局快捷键，语义与现有 Vue 版本一致），让 Vue/React 共享同一套“编辑器能力”实现，避免逻辑漂移。

## Problem Frame

当前 `@ek-aiot/2d-editor` 以 Vue3 + Pinia 的组件库交付（对外导出 `EditorShell`），React 项目若要复用只能“引入 Vue 运行时”或“重写引擎与业务能力”。本计划通过拆分 core 包，使 React 能直接复用 Konva stage 引擎与协议能力，并为后续 headless 抽离铺路（见 origin：`docs/brainstorms/react-core-first-requirements.md`）。

## Requirements Trace

- R1/R2/R10. 新增框架无关 core 包，并明确导出边界（不引入 Vue/Pinia，不包含 materials assets/dnd，不包含 `types/ui`）。
- R3. 现有 Vue 使用方式保持兼容（playground 与对外 API 不回退）。
- R4/R5/R6. React 侧可用 `createStage/StageHandle` 搭建 CanvasHost 等价物，并可使用 core 提供的默认 `StageUiTheme/StageUiMessages`。
- R7/R8/R11/R12/R13/R14. Headless 路线：内部 clipboard、快捷键行为与 Vue 一致、同屏单实例、`window` 全局监听、宿主可开关启用。

## Scope Boundaries

- 不在本计划中重写 Vue UI（Toolbar/MaterialPanel/RightSidebar 等）为 React。
- `@ek-aiot/2d-editor-core` v0.1 不包含内置 materials（尤其是 `new URL(..., import.meta.url)` 资源）与 dnd 协议；React 侧自行提供 materials 与拖拽逻辑。
- 不引入 SSR/Next.js 兼容；core 以 browser-first 为前提（包含 DOM 访问与 `window` 监听）。
- 不实现系统剪贴板（OS clipboard）读写；保持“编辑器内部 clipboard”语义。
- 不处理同屏多实例快捷键路由（默认单实例）。

## Context & Research

### Relevant Code and Patterns

- 现有包构建方式：`packages/editor/vite.config.ts`（Vite lib mode，ESM-only）。
- 现有对外导出：`packages/editor/src/index.ts`（导出 `EditorShell`、store factory、types、runtime 协议与 connectors 等）。
- 引擎入口与类型：`packages/editor/src/canvas/createStage.ts`、`packages/editor/src/canvas/stage/**`、`packages/editor/src/canvas/stage/createStage/publicTypes.ts`。
- runtime 协议与连接器：`packages/editor/src/runtime/protocolV1.ts`、`packages/editor/src/runtime/protocolV1Client.ts`、`packages/editor/src/runtime/connectors/*`、`packages/editor/src/runtime/requiredBindingKeys.ts`。
- 文档强校验 codec：`packages/editor/src/utils/editorDocumentCodec.ts`（仅 parse）。
- 通用 utils：`packages/editor/src/utils/nodeTypes.ts`、`packages/editor/src/utils/render.ts`、`packages/editor/src/utils/dom.ts`。
- 现有快捷键行为：`packages/editor/src/app/composables/useGlobalHotkeys.ts`（全局 window 监听 + 输入框/文本选区拦截）。

### Institutional Learnings

- 当前仓库未发现 `docs/solutions/` 形式的沉淀；以现有实现文件与 `docs/architecture.md` 为主要参考。

### External References

- 本次拆包与导出边界以仓库现有 Vite lib 构建模式为主，不需要额外外部资料；如后续要支持 SSR/Jest/CJS，再补充外部调研。

## Key Technical Decisions

- 新包形态：新增独立包 `packages/editor-core`，发布为 `@ek-aiot/2d-editor-core`（ESM-only）。
- peerDependencies：core 仅要求 `konva`（由使用方安装）；不引入 `vue/pinia/react` 等框架依赖。
- core v0.1 exports（见 origin R10）：stage + types(schema/interaction/runtime) + runtime(protocol/connectors/collectRequiredBindingKeys) + utils(editorDocumentCodec/nodeTypes/render/dom)，并导出 `DEFAULT_STAGE_UI_THEME/DEFAULT_STAGE_UI_MESSAGES` 供 React 侧局部覆写。
- Vue 兼容策略：`@ek-aiot/2d-editor` 对外 API 不变；优先通过“薄封装 re-export / internal redirect”方式逐步让 editor 包消费 core，避免双份实现长期漂移。
- Headless 策略：优先在 core 包内新增 `headless` 模块（不另起包），避免版本对齐成本；其默认定位为 browser-first（可使用 DOM/`window`）。
- i18n/默认文案：headless 不依赖 `packages/editor/src/i18n/*` 与 `types/ui`；任何默认名字（如 pipeName、新测点名）由宿主传入或由 headless 使用最小内置 fallback。

## Open Questions

### Resolved During Planning

- React 环境：主目标 CRA/Webpack 5，其次 Vite；不需要 SSR；不需要 Jest/Node 直接 import 包。
- Headless：H2 优先剪贴板/快捷键；内部 clipboard；快捷键全量复刻 Vue；同屏单实例；`window` 全局监听。

### Deferred to Implementation

- 版本策略：`@ek-aiot/2d-editor` 与 `@ek-aiot/2d-editor-core` 是否保持同版本号、以及发布时的变更管理策略（workspace protocol 与 npm 发布策略）。
- `crypto.randomUUID()` 的兼容策略（是否需要 fallback/文档提示）。
- 是否补一套最轻量的自动化测试（例如仅覆盖 `editorDocumentCodec`/history/clipboard 的纯逻辑）以降低回归风险（当前仓库未配置测试框架）。

## Output Structure

    packages/
      editor/
        src/
          app/
          canvas/
          runtime/
          stores/
          types/
          utils/
      editor-core/
        src/
          index.ts
          createStage.ts
          stage/
            createStage/
            ...
          runtime/
            connectors/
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
          headless/           # phase 2
            ...
        package.json
        vite.config.ts
        tsconfig.json
        tsconfig.build.json
        README.md
        dist/                 # build output
    docs/
      integration.md
      integration-react.md    # new
      architecture.md         # update
      project-structure.md    # update

## High-Level Technical Design

> *此处用于说明整体形状（directional guidance），不是实现代码规范。*

```mermaid
flowchart LR
  ReactUI["React UI（自定义壳层）"]
  Headless["Headless（state/actions/hotkeys/clipboard）"]
  Bridge["Stage Bridge（watch state -> stage / callbacks -> actions）"]
  Stage["Konva StageHandle（createStage）"]
  Runtime["bindingValues connectors（http/ws）"]

  ReactUI -->|"dispatch/actions"| Headless
  Headless -->|"state subscribe"| Bridge
  Bridge -->|"setNodes/setSelection/..."| Stage
  Stage -->|"callbacks"| Bridge
  Runtime -->|"onUpdate(values)"| ReactUI
  Runtime -->|"onUpdate(values)"| Bridge
```

## Implementation Units

- [x] **Unit 1: 新增 core 包脚手架（packages/editor-core）**

**Goal:** 建立 `@ek-aiot/2d-editor-core` 的发布与构建骨架（ESM-only + d.ts 产物）。

**Requirements:** R1, R2, R10

**Dependencies:** None

**Files:**
- Create: `packages/editor-core/package.json`
- Create: `packages/editor-core/vite.config.ts`
- Create: `packages/editor-core/tsconfig.json`
- Create: `packages/editor-core/tsconfig.build.json`
- Create: `packages/editor-core/src/index.ts`
- Create: `packages/editor-core/README.md`

**Approach:**
- 复用 `packages/editor/vite.config.ts` 的 lib mode 结构，但 external 仅保留 `konva`（以及 node 内置模块）。
- 采用与现有包一致的产物结构：`dist/index.js`（ESM）+ `dist/index.d.ts`（声明）。
- workspace 脚本对齐：提供 `build` / `typecheck`，保证 `pnpm -r build/typecheck` 可运行。

**Patterns to follow:**
- `packages/editor/package.json`
- `packages/editor/vite.config.ts`
- `packages/editor/tsconfig.build.json`

**Test scenarios:**
- Happy path: core 包可单独 build，并产出 `dist/index.js` 与 `dist/index.d.ts`。
- Edge case: core 包不应出现对 `vue/pinia` 的直接依赖（package.json 与编译产物均不应引入）。

**Verification:**
- monorepo 全量 build/typecheck/lint 通过，且 core 包 dist 产物可被 ESM import。
- 2026-04-23 验收记录：`pnpm -r build` 与 `pnpm -r typecheck` 已通过；`packages/editor-core/dist/index.js` / `index.d.ts` 产物已生成；`package.json` 未引入 `vue/pinia`。

- [x] **Unit 2: core v0.1 代码落位与 exports 收敛**

**Goal:** 将 stage/types/runtime/utils 按 R10 导出边界落到 `packages/editor-core/src/**`，并确保无 Vue/Pinia/materials 依赖。

**Requirements:** R4, R5, R6, R10

**Dependencies:** Unit 1

**Files:**
- Create: `packages/editor-core/src/createStage.ts`
- Create: `packages/editor-core/src/stage/**`
- Create: `packages/editor-core/src/types/schema.ts`
- Create: `packages/editor-core/src/types/interaction.ts`
- Create: `packages/editor-core/src/types/runtime.ts`
- Create: `packages/editor-core/src/runtime/protocolV1.ts`
- Create: `packages/editor-core/src/runtime/protocolV1Client.ts`
- Create: `packages/editor-core/src/runtime/requiredBindingKeys.ts`
- Create: `packages/editor-core/src/runtime/connectors/httpPolling.ts`
- Create: `packages/editor-core/src/runtime/connectors/webSocket.ts`
- Create: `packages/editor-core/src/utils/editorDocumentCodec.ts`
- Create: `packages/editor-core/src/utils/nodeTypes.ts`
- Create: `packages/editor-core/src/utils/render.ts`
- Create: `packages/editor-core/src/utils/dom.ts`
- Modify: `packages/editor-core/src/index.ts`

**Approach:**
- 从现有实现“等价搬迁”，优先保持模块结构与行为一致，避免引擎行为差异（尤其是 selection、transform、pipe edit、text overlay、exportPng、runtimeDisplay）。
- 明确导出 `DEFAULT_STAGE_UI_THEME/DEFAULT_STAGE_UI_MESSAGES`（来自 stage constants），并允许宿主 override。
- runtime/connectors 保持 browser-first：使用 `fetch`/`WebSocket`，并沿用现有错误语义。
- codec 保持强校验 parse（`parseEditorDocumentJson`），用于 React 侧导入 JSON。

**Patterns to follow:**
- `packages/editor/src/canvas/createStage.ts`
- `packages/editor/src/canvas/stage/**`
- `packages/editor/src/runtime/**`
- `packages/editor/src/utils/editorDocumentCodec.ts`

**Test scenarios:**
- Happy path: React 侧可通过 `createStage(container)` 创建 stage，并能调用 `setNodes/setCanvasConfig/setSelection/setBindingValues` 驱动渲染。
- Integration: stage callbacks（selection、nodesVisualPatch、nodeTextPatch、pipeDrawCommit、pipeEditCommit、toolRequest）可被宿主接收并用于更新状态。
- Error path: `exportPng` 在跨域资源污染时返回明确错误文案（使用默认 messages 或宿主传入 messages）。

**Verification:**
- core 包 build/typecheck 通过；对外 exports 与 R10 对齐；无 `vue/pinia/materials` 依赖残留。
- 2026-04-23 验收记录：`packages/editor-core/src/index.ts` 已收敛为 `stage/types/runtime/utils` 白名单导出；`pnpm --filter @ek-aiot/2d-editor-core test/typecheck/build` 通过；workspace 级 `pnpm typecheck`、`pnpm build`、`pnpm lint` 通过。

- [x] **Unit 3: editor 包对 core 的兼容迁移（避免双份实现漂移）**

**Goal:** 保持 `@ek-aiot/2d-editor` 对外 API 与 playground 行为不变，并逐步让 editor 包复用 core 的实现（至少 stage/types/runtime/utils）。

**Requirements:** R3, R10

**Dependencies:** Unit 2

**Files:**
- Modify: `packages/editor/package.json`
- Modify: `packages/editor/vite.config.ts`
- Modify: `packages/editor/src/index.ts`
- Modify: `packages/editor/src/canvas/createStage.ts`
- Modify: `packages/editor/src/runtime/**` *(选择性：改为 re-export 或直接从 core re-export)*
- Modify: `packages/editor/src/types/schema.ts`
- Modify: `packages/editor/src/types/interaction.ts`
- Modify: `packages/editor/src/types/runtime.ts`
- Modify: `packages/editor/src/utils/editorDocumentCodec.ts`
- Modify: `packages/editor/src/utils/nodeTypes.ts`
- Modify: `packages/editor/src/utils/render.ts`
- Modify: `packages/editor/src/utils/dom.ts`
- Verify: `apps/playground/**`（不预期改动，仅验证）

**Approach:**
- editor 包新增对 core 的依赖（普通 dependency），并在构建时将 `@ek-aiot/2d-editor-core` 设为 external（避免重复打包）。
- 优先采用“薄封装 re-export”策略：保留 editor 包原有路径（如 `packages/editor/src/types/schema.ts`），但其内容改为从 core re-export，从而避免全仓库大规模改 import。
- `packages/editor/src/index.ts` 继续对外导出原有 API（EditorShell + store），同时对外导出的 stage/types/runtime/utils 指向 core 的实现，确保两端类型与行为一致。

**Patterns to follow:**
- `packages/editor/src/index.ts` 当前导出风格（集中 re-export）。

**Test scenarios:**
- Happy path: `apps/playground` 在不改代码的情况下仍可正常启动与编辑（编辑/预览/display）。
- Integration: 导入/导出 JSON、PNG 导出、管道绘制/编辑、文本双击编辑、快捷键（现有 Vue 逻辑）均不回退。
- Edge case: editor 包对外导出的 type（`EditorDocument/NodeInstance/...`）与 core 保持一致（避免出现双份 type 定义导致的 assignability 问题）。

**Verification:**
- monorepo build/typecheck/lint 通过；playground 冒烟通过；对外导出未破坏。
- 2026-04-23 验收记录：`packages/editor/src/canvas/createStage.ts`、`runtime/*`、`types/{schema,interaction,runtime}.ts`、`utils/*` 已切换为 core 薄封装 re-export；`packages/editor/package.json` 已新增 `@ek-aiot/2d-editor-core` dependency 且 `vite.config.ts` external 覆盖 core。
- 2026-04-23 验证命令：`pnpm --filter @ek-aiot/2d-editor test`、`pnpm --filter playground test`、`pnpm typecheck`、`pnpm build`、`pnpm lint` 通过。

- [x] **Unit 4: React（CRA/Webpack 5）集成文档与 repo 文档更新**

**Goal:** 提供 React 使用 `@ek-aiot/2d-editor-core` 的最短可跑示例与集成约束说明，并更新仓库文档导航与结构说明。

**Requirements:** R9

**Dependencies:** Unit 2（文档引用真实 exports）

**Files:**
- Create: `docs/integration-react.md`
- Modify: `docs/README.md`
- Modify: `docs/project-structure.md`
- Modify: `docs/architecture.md`
- Optional: `docs/integration.md`（补充“Vue 包 vs core 包”的定位说明）

**Approach:**
- `docs/integration-react.md` 以 CRA/Webpack 5 为主：说明 ESM-only、peerDependencies（konva）、`createStage` 的 mount/unmount、ResizeObserver 同步 size、如何接入 bindingValues（可选 connectors）、以及如何处理 stage callbacks（patch 落到 React state）。
- 文档中明确：core 不提供 materials assets；React 需自行提供 material resolver（或只用基础 shape fallback）。

**Test scenarios:**
- Happy path: 按文档步骤在一个干净的 CRA/Webpack 5 项目中可跑通最小示例（创建 stage、渲染 1~2 个节点、可拖拽/缩放、导出 PNG）。

**Verification:**
- 文档与实际 exports 对齐（示例代码不引用不存在的导出）；docs 导航可找到新增文档。
- 2026-04-23 验收记录：`docs/integration-react.md` 已新增；`docs/examples/react-core/{canvas-host-like.tsx,stage-bridge.ts,runtime-connectors.ts,snippets.typecheck.ts,react-shim.d.ts}` 已作为文档片段源落地。
- 2026-04-23 验证命令：`pnpm exec tsc -p docs/examples/react-core/tsconfig.json --noEmit`、`pnpm lint`、`pnpm typecheck` 通过；`pnpm exec prettier --check`（本单元改动文件集合）通过。
- 说明：仓库当前存在历史 `prettier --check` 差异文件，`pnpm format:check` 全量检查未作为本单元通过性判定。

- [x] **Unit 5: Headless H1（state + history + stage callbacks 落库）**

**Goal:** 在 core 包内新增 headless 能力层的最小闭环：可序列化 state、导入导出（document）、history checkpoint/undo/redo、以及承接 stage callbacks 的 state 更新动作。

**Requirements:** R7, R8

**Dependencies:** Unit 2

**Files:**
- Create: `packages/editor-core/src/headless/index.ts`
- Create: `packages/editor-core/src/headless/state.ts`
- Create: `packages/editor-core/src/headless/history.ts`
- Create: `packages/editor-core/src/headless/selection.ts`
- Create: `packages/editor-core/src/headless/nodesVisual.ts`
- Create: `packages/editor-core/src/headless/pipes.ts`
- Create: `packages/editor-core/src/headless/document.ts`
- Modify: `packages/editor-core/src/index.ts`

**Approach:**
- Headless state 保持可序列化，字段语义尽量贴近现有 `EditorState`（nodes/selection/snapping/canvas/history/clipboard/tool 等），避免 Vue/React 两端各自“重新发明状态结构”。
- history 行为对齐现有实现（mergeKey + merge window + max size）。
- stage callbacks 对应的动作（selection change / nodesVisualPatch / nodeTextPatch / pipe commits / tool request）提供“可直接复用”的处理函数，宿主可在回调内直接调用。
- 避免引入 `types/ui` 与 `i18n/messages`：所有默认命名/文案由宿主传入或提供最小 fallback。

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/history.actions.ts`
- `packages/editor/src/stores/editor/actions/selection.actions.ts`
- `packages/editor/src/stores/editor/actions/geometry.actions.ts`（patchNodesVisual 的合并与校验逻辑）
- `packages/editor/src/stores/editor/actions/pipe.actions.ts`（pipe points normalize 与 patch）
- `packages/editor/src/stores/editor/actions/document.actions.ts`（export/apply 语义；注意去除 `toRaw` 依赖）

**Test scenarios:**
- Happy path: 从空 state 导入一个 `EditorDocument`，随后通过 stage callbacks 产生的 patch 更新 nodes/selection，并可 undo/redo 回到预期快照。
- Edge case: 连续拖拽产生高频 patch 时，history mergeKey 生效（不会产生过多 history 记录）。

**Verification:**
- headless API 可被 React 使用（不需要 Pinia/Vue）；现有 Vue store 后续可迁移到复用同一套逻辑。
- 2026-04-23 验收记录：
  - 已交付模块：`packages/editor-core/src/headless/{state,document,history,selection,nodesVisual,pipes,index}.ts`。
  - 已覆盖动作：`setSelectedNodeIds`、`setActiveTool`、`patchNodesVisual`、`patchNodeText`、`addPipeFromWorldPoints`、`patchPipeFromWorldPoints`。
  - 已覆盖文档/历史：`exportHeadlessDocument`、`applyHeadlessDocument`、`captureHistoryCheckpoint`、`undoHistory`、`redoHistory`。
  - 已完成顶层导出：`packages/editor-core/src/index.ts` 暴露 Headless H1 公共 API。
  - 回归测试：`packages/editor-core/src/headless/__tests__/*.test.ts`（11 个新增用例文件）全部通过。
  - 验证命令：`pnpm --filter @ek-aiot/2d-editor-core test`、`pnpm --filter @ek-aiot/2d-editor-core typecheck`、`pnpm --filter @ek-aiot/2d-editor-core build`、`pnpm lint`、`pnpm typecheck`。
  - Deferred 清单：clipboard/hotkeys 相关动作与全局监听仍保留在 Unit 6 实现。

- [x] **Unit 6: Headless H2（内部 clipboard + 全局快捷键，语义与 Vue 一致）**

**Goal:** 在 headless 层补齐内部 clipboard（copy/paste/delete）与全局快捷键处理，做到与当前 Vue 行为一致，并提供 enable 开关。

**Requirements:** R11, R12, R13, R14

**Dependencies:** Unit 5

**Files:**
- Create: `packages/editor-core/src/headless/clipboard.ts`
- Create: `packages/editor-core/src/headless/hotkeys.ts`
- Modify: `packages/editor-core/src/headless/index.ts`
- Modify: `packages/editor-core/src/index.ts`
- Optional: `packages/editor/src/app/composables/useGlobalHotkeys.ts`（改为 thin wrapper 调用 headless hotkeys，减少双份逻辑）

**Approach:**
- clipboard：对齐现有语义（内部内存 clipboard；paste 时新 id/new binding id；zIndex 提升；粘贴偏移步进）。
- hotkeys：完全复刻 `packages/editor/src/app/composables/useGlobalHotkeys.ts` 的行为与拦截策略：
  - 输入框/可编辑元素不触发（复用 `isEditableTarget`）
  - 存在文本选区时不触发 copy
  - 箭头键 nudge：`alt` 精细、`shift` 加速
  - `delete` 删除、`h/shift+h` visible 切换
  - `cmd/ctrl + c/v/z/y` 与 `cmd/ctrl + shift + z` redo
- 默认 window 全局监听，但暴露 `enabled()` 或 start/stop 以便宿主控制。

**Patterns to follow:**
- `packages/editor/src/stores/editor/actions/clipboard.actions.ts`
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`
- `packages/editor/src/utils/dom.ts`

**Test scenarios:**
- Happy path: 选中节点后 `Ctrl/Cmd+C` + `Ctrl/Cmd+V` 粘贴成功，且新节点 id 与 binding id 不重复；多次粘贴位置递增偏移。
- Integration: `Ctrl/Cmd+Z`/redo 命中 history，且不会在输入框/textarea 里误触发。
- Edge case: 文本选区存在时按 `Ctrl/Cmd+C` 不会覆盖宿主文本复制行为；在编辑器外输入框中键入时编辑器快捷键不生效。

**Verification:**
- Vue playground 与 React 集成场景下快捷键语义一致；宿主可禁用快捷键以避免与页面其它快捷键冲突。
- 2026-04-23 验收记录：
  - 已交付 H2 模块：`packages/editor-core/src/headless/{selectors,clipboard,hotkeys}.ts`。
  - 已补齐 H2 动作：`copySelectedNodes`、`pasteClipboard`、`deleteSelectedNodes`、`nudgeSelectedNodes`、`setSelectedNodesVisible`。
  - 已补齐 hotkeys 生命周期控制：`createWindowHotkeysController`（`start/stop/isActive`）与 `enabled` 动态短路语义。
  - 已完成 H2 导出：`packages/editor-core/src/headless/index.ts` 与 `packages/editor-core/src/index.ts` 暴露 clipboard/hotkeys/selectors 公共 API。
  - 已采用 Vue 薄封装：`packages/editor/src/app/composables/useGlobalHotkeys.ts` 转发至 core hotkey resolver；测试态通过 `packages/editor/vitest.config.ts` alias 直连 core 源码，避免依赖 dist 预构建时序。
  - 新增测试：
    - core: `headless-capability-selectors`、`clipboard-copy-paste`、`clipboard-delete-selected`、`hotkeys-resolver`、`hotkeys-guard-rules`、`hotkeys-window-lifecycle`、`hotkeys-single-instance-assumption`、`headless-h2-public-api`
    - editor: `useGlobalHotkeys-thin-wrapper`
  - 验证命令：`pnpm --filter @ek-aiot/2d-editor-core test`、`pnpm --filter @ek-aiot/2d-editor test`、`pnpm --filter @ek-aiot/2d-editor-core typecheck`、`pnpm --filter @ek-aiot/2d-editor typecheck`、`pnpm --filter @ek-aiot/2d-editor-core build`、`pnpm --filter @ek-aiot/2d-editor build`、`pnpm lint`、`pnpm typecheck`、`pnpm build`。

## System-Wide Impact

- **Interaction graph:** `@ek-aiot/2d-editor` 的 stage/types/runtime/utils 将逐步指向 core；playground 与下游集成将间接依赖 `@ek-aiot/2d-editor-core`。
- **API surface:** 新增公开包与公开 exports；需要明确 semver 与文档入口，避免下游误用内部路径。
- **State lifecycle risks:** headless 引入后，Vue Pinia store 与 headless 逻辑的边界需要清晰，否则可能出现“双份状态源”。
- **Global listeners:** stage 输入模块与 hotkeys 都会注册 `window` 监听；需要确保 teardown 完整、enabled 开关可靠，避免页面级副作用。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| ESM-only 包在部分工具链中兼容性不一致 | 以 CRA/Webpack 5 + Vite 为目标验证；文档中明确 ESM-only 约束与已验证范围 |
| editor 与 core 出现双份 types/实现漂移 | 通过 editor 内部 re-export/redirect 指向 core，避免重复维护 |
| `crypto.randomUUID()` 在目标浏览器缺失 | 在文档中声明最低浏览器要求；必要时在实现中提供 fallback |
| 全局快捷键与宿主页面冲突 | 提供 enabled 开关；保持输入框/文本选区拦截；必要时允许宿主自定义 keymap |

## Documentation / Operational Notes

- 新增 `docs/integration-react.md`，并在 `docs/README.md` 中加入导航入口。
- `docs/project-structure.md`/`docs/architecture.md` 需要体现 core 包层级与职责变化。

## Sources & References

- **Origin document:** `docs/brainstorms/react-core-first-requirements.md`
- 相关实现：
  - `packages/editor/src/canvas/createStage.ts`
  - `packages/editor/src/runtime/connectors/httpPolling.ts`
  - `packages/editor/src/runtime/connectors/webSocket.ts`
  - `packages/editor/src/utils/editorDocumentCodec.ts`
  - `packages/editor/src/app/composables/useGlobalHotkeys.ts`
