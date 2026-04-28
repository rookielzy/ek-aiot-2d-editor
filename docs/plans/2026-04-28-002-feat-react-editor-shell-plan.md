---
title: "feat: Add React editor shell package"
type: feat
status: active
date: 2026-04-28
origin: docs/brainstorms/react-core-first-requirements.md
deepened: 2026-04-28
---

# feat: Add React editor shell package

## Overview

当前 React 项目只展示中间画布，是 `@ek-aiot/2d-editor-core` 阶段的预期结果：core 按 origin 要求只提供框架无关 stage、types、runtime 与 headless 能力，不包含 Vue 壳层、Pinia store、物料面板、右侧属性面板或工具栏（see origin: `docs/brainstorms/react-core-first-requirements.md`）。

下一步应新增 React 壳层包 `@ek-aiot/2d-editor-react`，让 React 项目可以直接使用完整编辑器体验，同时继续保持 core 的框架无关边界。React 壳层负责布局、工具栏、左右侧边栏、hotkeys 生命周期、clipboard 入口、PNG/JSON 导入导出、物料拖拽和面板表单；底层状态与业务修改尽量复用或继续抽到 core headless，避免 React 和 Vue 各维护一套编辑器业务逻辑。

## Problem Frame

React 试验已经证明 core 的画布能力可用，但用户面对的是“画布引擎可用、编辑器产品不可用”的落差：没有顶部工具栏就无法切换选择/管道工具、undo/redo、导入导出和 PNG 导出；没有左侧物料面板就无法拖入设备/基础图形；没有右侧属性面板就无法编辑画布、节点、管道、绑定和运行态规则；没有 hotkeys/clipboard wiring 就无法获得与 Vue 版本一致的日常编辑效率。

这不是把 Vue 组件塞回 core 的问题，而是需要一个 React-first shell：用 React 组件和 hook 接住 core/headless API，并把 Vue 壳层中仍然有价值的纯业务 actions 下沉到 core headless。这样 React 项目不需要安装 `vue/pinia`，Vue 壳层也能逐步变成 core/headless 的薄封装。

## Requirements Trace

- R1. React 项目使用一个现成 React 壳层后，默认展示完整布局：顶部工具栏、左侧物料面板、中间画布、右侧属性面板。
- R2. React 壳层不依赖 `vue` / `pinia`，只依赖 React、React DOM、Konva 与 `@ek-aiot/2d-editor-core`。
- R3. React 壳层的 hotkeys、clipboard、undo/redo、delete、nudge、显隐等行为与当前 Vue 壳层一致，遵守输入框和文本选区保护规则（see origin: R11-R14）。
- R4. React 壳层支持 PNG 导出、JSON 导入导出、zoom、reset view、fit to world，并能把 stage error 反馈给宿主 UI。
- R5. React 壳层的状态仍保持可序列化 JSON；Konva、DOM、Blob URL、event listener 等对象只存在于组件/适配层，不进入 headless state（see origin: R8）。
- R6. 左右侧栏复用现有 schema/material/runtime 语义，能覆盖物料拖拽、画布设置、节点几何/外观、管道样式、业务绑定与运行态规则编辑。
- R7. Vue playground 行为不回退；被下沉到 core 的纯业务逻辑必须由 Vue store 继续复用或保持等价测试。
- R8. 文档明确三层包职责：React 用 `@ek-aiot/2d-editor-react`，只要画布引擎时用 `@ek-aiot/2d-editor-core`，Vue 用 `@ek-aiot/2d-editor`。

## Scope Boundaries

- 不把 Vue SFC、Pinia store 或 Vue runtime 包进 React 壳层。
- 不把工具栏/侧边栏放进 `@ek-aiot/2d-editor-core`；core 继续只承载框架无关 engine/headless 能力。
- 不引入系统剪贴板读写；clipboard 仍是编辑器内部内存语义（see origin: R11）。
- 不处理 SSR/Next.js 首屏渲染；本阶段按 browser-first React 组件设计。
- 不要求第一版做到 Vue 壳层像素级一致，但交互能力和数据语义必须一致。

### Deferred to Separate Tasks

- 发布 `@ek-aiot/2d-editor-react` 到 npm：本计划先完成仓库内包、playground 和文档，发布可沿用已有 npm 发布计划另起执行。
- 多编辑器实例 active-instance hotkeys 管理：当前延续 origin 中“同屏单实例 + 宿主可关闭 hotkeys”的假设。
- SSR/Next.js 兼容：如目标 React 项目需要，再单独评估 DOM 访问隔离和 dynamic import 策略。

## Context & Research

### Relevant Code and Patterns

- Vue shell 入口与布局：`packages/editor/src/app/EditorShell.vue`
- Vue CanvasHost bridge：`packages/editor/src/canvas/CanvasHost.vue`
- Vue toolbar 行为：`packages/editor/src/app/components/EditorToolbar.vue`
- Vue left/right panels：`packages/editor/src/app/components/MaterialPanel.vue`, `packages/editor/src/app/components/RightSidebar.vue`, `packages/editor/src/app/components/panels/**`
- Vue hotkeys wrapper：`packages/editor/src/app/composables/useGlobalHotkeys.ts`
- Vue store actions inventory：`packages/editor/src/stores/editor/actions/*`
- Core public exports：`packages/editor-core/src/index.ts`
- Core headless state/history/clipboard/hotkeys：`packages/editor-core/src/headless/*`
- Core stage contract：`packages/editor-core/src/stage/createStage/publicTypes.ts`
- React reference snippets：`docs/examples/react-core/canvas-host-like.tsx`, `docs/examples/react-core/stage-bridge.ts`
- React integration doc：`docs/integration-react.md`
- Package decisions：`docs/decisions.md` D1-D6
- Existing validation plan：`docs/plans/2026-04-28-001-feat-publish-core-react-validation-plan.md`

### Institutional Learnings

- 未发现 `docs/solutions/` 目录；本计划主要依据现有 brainstorm、plans、decision log 和测试文件。

### External References

- React `useSyncExternalStore` docs: `https://react.dev/reference/react/useSyncExternalStore`
- React `useEffect` docs: `https://react.dev/reference/react/useEffect`
- MDN `DataTransfer.setData()` docs: `https://developer.mozilla.org/en-US/docs/Web/API/DataTransfer/setData`

## Key Technical Decisions

| Decision | Rationale |
|---|---|
| 新增 `packages/editor-react`，而不是扩展 core | core 已被定义为框架无关引擎层；React 完整编辑器体验属于 framework shell。 |
| React 壳层使用 controller + subscription，而不是把 headless state 直接塞进 `useState` | core headless actions 当前以可变 plain object 为主；controller 可以集中封装 mutator、通知订阅和 React snapshot，避免到处手动 clone。 |
| controller 首版放在 React 包内，必要时再提升到 core | 这样不急着扩大 core 公共 API；如果 Vue/React 都需要同一 controller，再抽成 framework-agnostic core helper。 |
| 复杂业务 actions 先下沉 core headless，再给 React 面板调用 | 避免 React 面板复制 Pinia actions；同时让 Vue store 可逐步变薄，降低双端语义漂移。 |
| hotkeys 使用 core resolver，但由 React controller 执行动作并通知订阅者 | `createWindowHotkeysController` 会直接 mutate state；React 需要在执行后触发 store snapshot 更新。 |
| React 包提供预构建 CSS 和 CSS variables，不要求宿主配置 Tailwind 扫描 | 当前 Vue 包已有预构建 CSS 出口；React 用户通常期望安装包后引入样式即可看到完整壳层。 |
| StageHandle 只保存在 React CanvasHost/EditorShell ref 中 | 延续 D1/D2：state 是唯一可序列化真相，Konva 实例只存在于 canvas 层。 |

## Alternative Approaches Considered

| Approach | Why not chosen |
|---|---|
| 继续让 React 项目直接消费 core 并在业务仓库里临时补 toolbar/panels | 能最快补洞，但会把 hotkeys、clipboard、panel actions 和 stage bridge 变成业务项目私有 glue code，后续难以回流和复用。 |
| 把现有 Vue `EditorShell` 包成 Web Component 或 React wrapper | 表面上能复用 UI，但会把 Vue/Pinia 重新带进 React 项目，违背 origin 的框架无关目标。 |
| 把工具栏和侧边栏直接加入 `@ek-aiot/2d-editor-core` | 会污染 core 边界，让 core 不再是 engine/headless 层，也会增加非 React/Vue 消费者的包体和样式负担。 |
| 先一次性完整复刻 Vue 所有 panels 再交付 | 能减少能力差异，但风险集中且反馈慢；本计划用阶段交付先解决 React 项目当前阻塞能力，再补齐高级面板。 |

## Open Questions

### Resolved During Planning

- React 中为什么只有画布？A：core v0.1 按 origin 只提供 canvas engine/headless 能力，完整 UI 壳层不在 core 范围内。
- 要不要把 Vue 壳层包装成 React 可用组件？A：不要。这样会重新引入 Vue/Pinia，违背 React core-first 目标。
- hotkeys/clipboard 应该在 core 还是 React 包？A：识别和纯业务动作在 core；事件监听生命周期和 React render 通知在 React 包。

### Deferred to Implementation

- React 包首发版本号：依赖发布时 registry 状态；仓库实现阶段只需 package metadata 合理。
- 右侧面板第一版是否完整覆盖所有业务表单：实现时可按 React 项目真实需求裁剪，但任何裁剪必须在 docs 中标明能力差异。
- CSS 产物最终文件名：由 Vite package build 产物决定，package exports 只需保持稳定。

## Output Structure

    packages/editor-react/
      package.json
      README.md
      tsconfig.json
      tsconfig.build.json
      vite.config.ts
      vitest.config.ts
      src/
        index.ts
        style.css
        ReactEditorShell.tsx
        CanvasHost.tsx
        controller/
          editorController.ts
          editorControllerContext.tsx
        hooks/
          useEditorController.ts
          useEditorHotkeys.ts
        components/
          EditorToolbar.tsx
          MaterialPanel.tsx
          RightSidebar.tsx
          panels/
            CanvasSettingsPanel.tsx
            NodePropertiesPanel.tsx
            MultiSelectionPanel.tsx
            node/
              NodeAppearancePanel.tsx
              NodeGeometryPanel.tsx
              PipeStylePanel.tsx
              NodeBusinessPanel.tsx
              DataBindingsPanel.tsx
              NodeRuntimeRulesPanel.tsx
        utils/
          download.ts
          filename.ts
          materialDnd.ts
        __tests__/
          editor-react-public-api.test.ts
          editor-react-bundle-externalization.test.ts
          editor-controller.test.ts
          canvas-host-stage-bridge.test.tsx
          toolbar-hotkeys-export.test.tsx
          panels-behavior.test.tsx

    apps/react-playground/
      package.json
      index.html
      vite.config.ts
      src/
        main.tsx
        App.tsx
        sampleDocument.ts
        style.css

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
flowchart TB
  Shell[ReactEditorShell]
  Toolbar[EditorToolbar]
  Left[MaterialPanel]
  Right[RightSidebar]
  Host[React CanvasHost]
  Controller[Editor controller]
  CoreHeadless[core headless actions]
  Stage[core createStage]
  State[serializable HeadlessState]

  Shell --> Toolbar
  Shell --> Left
  Shell --> Right
  Shell --> Host
  Shell --> Controller
  Toolbar --> Controller
  Left --> Host
  Right --> Controller
  Controller --> CoreHeadless
  CoreHeadless --> State
  Host --> Stage
  Stage --> Host
  Host --> Controller
  Controller --> Host
```

## Implementation Units

```mermaid
flowchart TB
  U1[Unit 1: Package scaffold]
  U2[Unit 2: Core headless parity]
  U3[Unit 3: React controller/hooks]
  U4[Unit 4: CanvasHost bridge]
  U5[Unit 5: Toolbar/hotkeys/export]
  U6[Unit 6: Sidebars/panels]
  U7[Unit 7: Playground/docs/validation]

  U1 --> U3
  U2 --> U3
  U2 --> U6
  U3 --> U4
  U4 --> U5
  U4 --> U6
  U5 --> U7
  U6 --> U7
```

- [ ] **Unit 1: React package scaffold and public contract**

**Goal:** 新增 `packages/editor-react`，定义 React 壳层包的边界、exports、peerDependencies、build/test 配置和公开入口。

**Requirements:** R1, R2, R8

**Dependencies:** None

**Files:**
- Create: `packages/editor-react/package.json`
- Create: `packages/editor-react/README.md`
- Create: `packages/editor-react/tsconfig.json`
- Create: `packages/editor-react/tsconfig.build.json`
- Create: `packages/editor-react/vite.config.ts`
- Create: `packages/editor-react/vitest.config.ts`
- Create: `packages/editor-react/src/index.ts`
- Create: `packages/editor-react/src/style.css`
- Create: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- Create: `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- Modify: `package.json`
- Modify: `eslint.config.mjs`

**Approach:**
- 将 `react`、`react-dom`、`konva` 设为 peerDependencies；将 `@ek-aiot/2d-editor-core` 作为 workspace dependency，并在 Vite lib build 中 external。
- 公开 `ReactEditorShell`、controller/hook 类型、样式入口 `./style.css`，不导出内部面板实现细节，除非 React 项目明确需要自行组合。
- 保持 ESM-only，与 core/editor 包形态一致。
- 若引入 `@vitejs/plugin-react`、React Testing Library 或 jsdom 测试辅助，放在 `packages/editor-react` devDependencies，避免污染 core 包。
- CSS 采用包内预构建样式和 CSS variables，避免要求 React 宿主配置 Tailwind 扫描。

**Patterns to follow:**
- `packages/editor/package.json` 的 ESM exports、style export、publishConfig。
- `packages/editor/vite.config.ts` 的 external 策略。
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts` 的 metadata 断言方式。

**Test scenarios:**
- Happy path: `packages/editor-react/src/index.ts` 导出 `ReactEditorShell` 和公开 types，测试能 import 并识别组件/函数。
- Happy path: package metadata 声明 `react/react-dom/konva` peerDependencies 和 core dependency。
- Edge case: Vite external 列表覆盖 `react/jsx-runtime`、`react-dom/client`、`konva`、`@ek-aiot/2d-editor-core` 子路径，避免重复打包。
- Error path: package exports 中不得出现 Vue、Pinia、内部源码 alias 或 workspace-only 路径。

**Verification:**
- React 包可独立 build/typecheck/test；产物只暴露 React shell API 与 CSS。

- [ ] **Unit 2: Core headless action parity for shell panels**

**Goal:** 将右侧面板和物料/画布编辑所需的纯业务 actions 下沉到 core headless，React 和 Vue 共享同一套状态修改语义。

**Requirements:** R3, R5, R6, R7

**Dependencies:** Unit 1 can run in parallel for scaffold; this unit must complete before full panel parity.

**Files:**
- Modify: `packages/editor-core/src/headless/index.ts`
- Create or modify: `packages/editor-core/src/headless/canvas.ts`
- Create or modify: `packages/editor-core/src/headless/materials.ts`
- Create or modify: `packages/editor-core/src/headless/node.ts`
- Create or modify: `packages/editor-core/src/headless/geometry.ts`
- Create or modify: `packages/editor-core/src/headless/layer.ts`
- Create or modify: `packages/editor-core/src/headless/dataBinding.ts`
- Create or modify: `packages/editor-core/src/headless/runtimeStyle.ts`
- Modify: `packages/editor/src/stores/editor/actions/canvas.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/node.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/geometry.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/layer.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/dataBinding.actions.ts`
- Modify: `packages/editor/src/stores/editor/actions/runtimeStyle.actions.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-panel-actions.test.ts`
- Test: `packages/editor/src/__tests__/editor-thin-reexport-contract.test.ts`
- Test: `packages/editor/src/__tests__/editor-core-type-identity.test.ts`

**Approach:**
- 以 Pinia actions 为行为源，抽出只依赖 JSON state 和 schema types 的逻辑；Vue actions 改为薄包装或保持等价调用。
- 覆盖 canvas config、snapping、add node from material、node device info、visual style、geometry alignment/distribution、layer reorder、data binding、runtime visual rules、pipe style 等 panel 所需操作。
- 保留现有 history checkpoint/merge 语义；输入 clamp、默认值、id 生成和 selection 收敛必须与 Vue 现状一致。
- 不把 materials 资源文件下沉到 core；core 只处理 `MaterialItem` 数据和节点创建语义。

**Execution note:** 对每类下沉 action 先加 characterization 测试，锁住当前 Vue store 行为，再抽到 core。

**Patterns to follow:**
- `packages/editor-core/src/headless/clipboard.ts` 的 state-in/state-out mutator 风格。
- `packages/editor/src/stores/editor/actions/*` 的现有 clamp、history 和 selection 规则。
- `docs/decisions.md` D1、D2、D6。

**Test scenarios:**
- Happy path: 修改 canvas size/background/grid/snapping 后 state 更新并写入 history。
- Happy path: 从 `MaterialItem` 添加节点时，节点尺寸、renderType、zIndex、文本 fallback、selection 与 Vue 行为一致。
- Happy path: 修改节点几何/外观/设备信息/data bindings/runtime rules 时，目标节点正确更新且无关节点不变。
- Happy path: layer reorder、align/distribute、match size 对多选节点生效，并保持不可见/不存在节点边界行为。
- Edge case: 非法数字、空绑定 key、重复 binding id、缺失 material、空 selection 不应破坏 state。
- Error path: 对不存在节点或不匹配 geometry kind 的操作 no-op，不写入 history。
- Integration: Vue store actions 调用后与 core headless action 对同一输入产生等价 document 输出。

**Verification:**
- core headless 覆盖 React panels 所需业务能力；Vue playground 既有行为不回退。

- [ ] **Unit 3: React editor controller and hooks**

**Goal:** 建立 React 可订阅 controller，将 core headless 的可变 state、actions、snapshot 和 React render 生命周期连接起来。

**Requirements:** R2, R3, R5

**Dependencies:** Unit 1, Unit 2 for full action surface

**Files:**
- Create: `packages/editor-react/src/controller/editorController.ts`
- Create: `packages/editor-react/src/controller/editorControllerContext.tsx`
- Create: `packages/editor-react/src/hooks/useEditorController.ts`
- Create: `packages/editor-react/src/__tests__/editor-controller.test.ts`

**Approach:**
- controller 内部持有 `HeadlessState`、revision、listeners；所有 action 通过 controller 执行 core mutator 后统一通知订阅者。
- React hook 使用 `useSyncExternalStore` 订阅 controller snapshot；snapshot 至少包含 state、capabilities、selected node/material 派生信息和 revision。
- 提供 `applyDocument`、`exportDocument`、`setMode`、`setBindingValues`、`setMaterials` 等 shell 层需要的入口；state 中不保存 DOM、Konva、Blob 或 timer。
- controller 支持受控/非受控两种宿主模式的基础设计：首版可先实现非受控内部 state，但 public props 预留 `document/onDocumentChange` 或等价回调边界，避免后续破坏性改造。

**Patterns to follow:**
- `packages/editor-core/src/headless/state.ts`
- `packages/editor-core/src/headless/selectors.ts`
- React `useSyncExternalStore` 官方文档中“集成外部 store”的订阅模型。

**Test scenarios:**
- Happy path: 创建 controller 后 snapshot 反映 initial document、capabilities 和默认 tool/snapping。
- Happy path: 执行 copy/paste/delete/undo/redo/nudge 后 revision 增加，订阅者被通知，snapshot 与 document 输出一致。
- Happy path: `applyDocument` 会收敛 selection、清理 history 或按设计保留 history，并通知 React。
- Edge case: action no-op 时不应产生不必要通知，或必须以文档化规则通知；实现需选择并测试一致语义。
- Error path: 传入非法 document 或 material list 时走 core normalize/parse 路径，不让 React controller 崩溃。

**Verification:**
- React 组件可以通过 hook 稳定读取 editor state，并通过 controller actions 更新 state。

- [ ] **Unit 4: React CanvasHost bridge and material drop**

**Goal:** 将 React CanvasHost 从文档示例升级为包内正式组件，负责 createStage 生命周期、state -> stage 同步、stage callbacks -> controller actions、resize 和物料 drop。

**Requirements:** R1, R2, R5, R6

**Dependencies:** Unit 3

**Files:**
- Create: `packages/editor-react/src/CanvasHost.tsx`
- Create: `packages/editor-react/src/utils/materialDnd.ts`
- Create: `packages/editor-react/src/__tests__/canvas-host-stage-bridge.test.tsx`
- Modify: `docs/examples/react-core/canvas-host-like.tsx`
- Modify: `docs/examples/react-core/stage-bridge.ts`

**Approach:**
- 复用 `docs/examples/react-core/*` 的桥接经验，但正式组件以 controller 为唯一状态入口。
- mount 时创建 stage，unmount 时 destroy；ResizeObserver 只存在于组件内，避免写入 state。
- 监听 controller snapshot，将 mode/tool/canvas/snapping/nodes/selection/bindingValues/material theme/messages 同步到 StageHandle。
- stage callbacks 调用 controller actions：selection、nodes visual patch、text patch、pipe draw/edit、tool request。
- 物料 panel dragstart 写入自定义 MIME type；CanvasHost drop 时用 `clientToWorldPoint` 转换坐标并调用 add-node action。
- display mode 下清空 stage selection，且不执行编辑 callbacks。

**Patterns to follow:**
- `packages/editor/src/canvas/CanvasHost.vue`
- `docs/examples/react-core/canvas-host-like.tsx`
- `docs/examples/react-core/stage-bridge.ts`
- MDN `DataTransfer.setData()` 的 drag/drop 数据传递语义。

**Test scenarios:**
- Happy path: mount 后调用 `createStage`，并把初始 canvas/nodes/selection/tool/bindingValues 同步到 stage。
- Happy path: stage selection/visual/text/pipe callbacks 通过 controller 更新 state，并再次同步 stage。
- Happy path: material drop 使用 client 坐标转换到 world 坐标，新增节点并选中。
- Edge case: display mode 不允许 selection callback、drop、pipe edit 或 node patch 改写 state。
- Error path: stage 未 ready 或 `clientToWorldPoint` 返回 null 时 drop no-op。
- Integration: unmount 后移除 ResizeObserver、event listener，并调用 `stage.destroy()`。

**Verification:**
- React shell 的画布层不再依赖示例代码，具备与 Vue CanvasHost 等价的生命周期和交互桥接。

- [ ] **Unit 5: Toolbar, hotkeys, clipboard, import/export, and PNG**

**Goal:** 补齐 React 项目当前最明显缺失的顶部工具栏、hotkeys、clipboard、JSON/PNG 导出和视图控制能力。

**Requirements:** R1, R3, R4, R5

**Dependencies:** Unit 3, Unit 4

**Files:**
- Create: `packages/editor-react/src/ReactEditorShell.tsx`
- Create: `packages/editor-react/src/components/EditorToolbar.tsx`
- Create: `packages/editor-react/src/hooks/useEditorHotkeys.ts`
- Create: `packages/editor-react/src/utils/download.ts`
- Create: `packages/editor-react/src/utils/filename.ts`
- Create: `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`
- Modify: `packages/editor-react/src/index.ts`

**Approach:**
- `ReactEditorShell` 管理 `StageHandle` ref，向 toolbar 提供 zoom/reset/fit/exportPng 操作。
- Toolbar 提供 select/draw pipe/edit pipe、undo/redo、copy/paste/delete、JSON import/export、PNG ratio、export status 和 error message。
- Hotkeys hook 使用 core `resolveHeadlessHotkey` 或 controller 封装后的 dispatcher；执行后必须通过 controller 通知 React render。
- JSON import 使用 core `parseEditorDocumentJson`，确认覆盖当前文档后调用 controller `applyDocument`。
- PNG export 调用 `stage.exportPng({ pixelRatio })`，复用 core export error messages，成功后用浏览器下载工具保存 Blob。
- readonly/display mode 隐藏或禁用编辑按钮和 hotkeys，但保留视图控制和 PNG 导出。

**Patterns to follow:**
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor/src/app/composables/useGlobalHotkeys.ts`
- `packages/editor/src/app/utils/download.ts`
- `packages/editor/src/app/utils/filename.ts`
- `packages/editor-core/src/headless/hotkeys.ts`
- `packages/editor-core/src/stage/exportPng.ts`

**Test scenarios:**
- Happy path: 点击 toolbar 的 tool/undo/redo/copy/paste/delete 按钮会调用对应 controller action，并正确反映 disabled 状态。
- Happy path: keyboard `Ctrl/Cmd+C`, `Ctrl/Cmd+V`, `Delete`, `Ctrl/Cmd+Z`, redo 和箭头 nudge 与 core resolver 结果一致。
- Happy path: PNG x1/x2/x3 调用 StageHandle `exportPng`，成功后触发下载并展示成功反馈。
- Happy path: JSON export 输出 `exportHeadlessDocument` 的格式化文档；JSON import 成功后替换 state。
- Edge case: 输入框聚焦或页面有文本选区时，copy/hotkeys 不抢占宿主输入。
- Edge case: display mode 不执行编辑 hotkeys，toolbar 编辑动作禁用。
- Error path: PNG 导出失败、JSON 文件读取失败、JSON parse 失败时展示截断后的错误反馈，不破坏当前 state。

**Verification:**
- React 项目具备与 Vue shell 日常编辑一致的顶部操作能力。

- [ ] **Unit 6: Material panel and right sidebar panels**

**Goal:** 补齐左右侧栏，让 React 壳层可完成物料添加、画布设置、节点属性、管道样式、业务绑定与运行态规则编辑。

**Requirements:** R1, R5, R6, R7

**Dependencies:** Unit 2, Unit 3, Unit 4

**Files:**
- Create: `packages/editor-react/src/components/MaterialPanel.tsx`
- Create: `packages/editor-react/src/components/RightSidebar.tsx`
- Create: `packages/editor-react/src/components/panels/CanvasSettingsPanel.tsx`
- Create: `packages/editor-react/src/components/panels/NodePropertiesPanel.tsx`
- Create: `packages/editor-react/src/components/panels/MultiSelectionPanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/NodeAppearancePanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/NodeGeometryPanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/PipeStylePanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/NodeBusinessPanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/DataBindingsPanel.tsx`
- Create: `packages/editor-react/src/components/panels/node/NodeRuntimeRulesPanel.tsx`
- Create: `packages/editor-react/src/__tests__/panels-behavior.test.tsx`

**Approach:**
- 以 Vue panels 为行为基准，React 组件只负责表单、禁用态、用户输入和 controller action 调用。
- MaterialPanel 读取 controller materials，dragstart 写入 material type；CanvasHost 负责 drop 后新增节点。
- CanvasSettingsPanel 覆盖 size mode、fixed size、background、grid、snapping。
- NodePropertiesPanel 根据 selection 数量和 renderType 分流：空选提示、多选面板、单选节点面板、pipe style 面板、缺失 material warning。
- 第一版可合并 color/blink/weakening 规则为一个 `NodeRuntimeRulesPanel`，但数据语义必须覆盖 Vue 对应字段。
- editable=false 时所有编辑控件禁用，但仍可展示当前属性。

**Patterns to follow:**
- `packages/editor/src/app/components/MaterialPanel.vue`
- `packages/editor/src/app/components/RightSidebar.vue`
- `packages/editor/src/app/components/panels/**`
- `packages/editor/src/materials/dnd.ts`
- `packages/editor/src/materials/resolve.ts`
- `packages/editor/src/utils/render.ts`

**Test scenarios:**
- Happy path: MaterialPanel 渲染基础物料和宿主传入物料，dragstart 设置自定义 MIME type 和 `text/plain` fallback。
- Happy path: CanvasSettingsPanel 修改 size/background/grid/snapping 后 controller state 更新并触发 history。
- Happy path: 单选基础节点时，外观、几何、设备信息、data binding、runtime rules 表单更新目标节点。
- Happy path: 单选 pipe 节点时，显示 pipe style 表单并更新 dashed/arrow/flow/corner/stroke 等字段。
- Happy path: 多选时展示 multi selection 能力，批量 visible/layer/align 类动作只影响选中节点。
- Edge case: 缺失 material 的 image/svg 节点展示 warning，但仍允许编辑通用属性。
- Edge case: 空 selection 时不渲染节点编辑表单；输入非法数字时按 core clamp 规则收敛。
- Error path: 删除最后一个 binding/rule 或编辑不存在节点时 no-op，不破坏 document。

**Verification:**
- React 壳层左右侧栏覆盖 Vue shell 的主要编辑闭环，React 项目不再只是 canvas-only。

- [ ] **Unit 7: React playground, docs, and validation**

**Goal:** 增加本仓库内 React playground 与文档，验证 React shell 包能被真实 React 应用使用，并明确 core/editor/react 三层使用路径。

**Requirements:** R1, R2, R3, R4, R8

**Dependencies:** Unit 5, Unit 6

**Files:**
- Create: `apps/react-playground/package.json`
- Create: `apps/react-playground/index.html`
- Create: `apps/react-playground/vite.config.ts`
- Create: `apps/react-playground/src/main.tsx`
- Create: `apps/react-playground/src/App.tsx`
- Create: `apps/react-playground/src/sampleDocument.ts`
- Create: `apps/react-playground/src/style.css`
- Modify: `docs/integration-react.md`
- Modify: `docs/README.md`
- Modify: `docs/project-structure.md`
- Modify: `packages/editor-react/README.md`
- Test: `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`

**Approach:**
- `apps/react-playground` 使用 workspace 内 `@ek-aiot/2d-editor-react`，但不依赖 `@ek-aiot/2d-editor`、`vue`、`pinia`。
- sample document 覆盖基础图形、文本、管道、图片/svg material 缺失 warning、bindingValues display。
- 文档给出三条路径：只要画布引擎用 core；React 完整编辑器用 react package；Vue 完整编辑器用 editor package。
- 更新 React 集成文档，把原来的 CanvasHost 示例降级为“自定义壳层/高级用法”，把 ReactEditorShell 作为推荐入口。
- 验证 package build 后 dependency tree 不把 Vue/Pinia 带入 React playground。

**Patterns to follow:**
- `apps/playground/src/App.vue`
- `docs/integration-react.md`
- `packages/editor-core/README.md`
- `packages/editor/README.md`

**Test scenarios:**
- Happy path: React playground 首屏展示完整 shell，左右侧栏和 toolbar 可见。
- Happy path: 添加物料、选择/拖拽/缩放节点、编辑文本、画管道、编辑管道、undo/redo、copy/paste/delete 均可工作。
- Happy path: PNG 导出、JSON 导出、JSON 导入成功路径可人工冒烟。
- Edge case: display mode 下侧栏/编辑按钮按设计隐藏或禁用，画布显示不回退。
- Integration: React playground dependency graph 中没有 `vue` / `pinia`，证明 React shell 没有引入 Vue 壳层。
- Error path: 缺失 material 或 PNG CORS 错误能在 UI 中显示可理解反馈。

**Verification:**
- 仓库内存在可运行 React playground，文档从 React 用户视角解释“为什么 core 只有画布”和“如何获得完整编辑器”。

## System-Wide Impact

```mermaid
flowchart TB
  Core["@ek-aiot/2d-editor-core"]
  Vue["@ek-aiot/2d-editor"]
  ReactPkg["@ek-aiot/2d-editor-react"]
  VueApp["apps/playground"]
  ReactApp["apps/react-playground"]

  Core --> Vue
  Core --> ReactPkg
  Vue --> VueApp
  ReactPkg --> ReactApp
```

- **Interaction graph:** toolbar/panels/hotkeys call controller actions; CanvasHost calls stage APIs and forwards callbacks to controller; controller delegates pure mutations to core headless.
- **Error propagation:** parse/import/export errors stay in shell UI feedback; stage export errors come from core `StageUiMessages.exportPng`; controller mutator no-ops should not throw for normal invalid user input.
- **State lifecycle risks:** controller owns serializable state and revision; StageHandle, ResizeObserver, DataTransfer, Blob URL and window keydown listener stay outside state and must be cleaned up.
- **API surface parity:** adding `@ek-aiot/2d-editor-react` creates a new public package surface; core exports added for headless parity must remain framework-agnostic.
- **Integration coverage:** unit tests must cover action parity and bridge behavior; playground/manual smoke must cover canvas interactions that jsdom cannot faithfully prove.
- **Unchanged invariants:** core remains Vue/Pinia-free; Vue package keeps existing public exports; schemaVersion remains `1`.

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| React shell scope grows into a full rewrite of Vue UI | Deliver in ordered units: package/controller/canvas first, then toolbar, then panels; document any panel gaps explicitly. |
| React and Vue duplicate business actions and drift | Unit 2 extracts pure actions to core before React panels rely on them; Vue store remains parity-tested. |
| Headless mutability causes stale React render | Use controller revision + `useSyncExternalStore`; all mutators notify through one path. |
| Stage callbacks and React effects create update loops | CanvasHost compares previous snapshot refs before calling stage setters, following existing React example pattern. |
| Hotkeys mutate state without React notification | React hook resolves hotkeys then calls controller actions, not raw mutators that bypass subscription. |
| PNG export fails because of tainted image canvas | Preserve core `exportPng` error messages and surface CORS-specific feedback in toolbar. |
| React package accidentally pulls in Vue/Pinia | Bundle externalization test and playground dependency check guard package boundaries. |
| Tests cannot fully validate Konva/browser drag behavior in jsdom | Keep core logic unit-tested and require playground smoke for drag/drop/export/stage interactions. |
| CSS strategy diverges from Vue shell | Share CSS variables/message concepts; treat pixel-level polish as follow-up, not a blocker for capability parity. |

## Phased Delivery

### Phase 1: React shell minimum usable editor

- Land Units 1, 3, 4, and 5 with only the core/headless actions already available today.
- Outcome: React 项目不再 canvas-only，具备 toolbar、hotkeys、clipboard、history、PNG/JSON、stage bridge 和基础 material drop。

### Phase 2: Panel parity through shared headless actions

- Land Unit 2 and Unit 6, extracting pure Pinia actions to core before React panels depend on them.
- Outcome: right sidebar 和 material panel 的主要编辑语义与 Vue 版本保持一致。

### Phase 3: Documentation and validation

- Land Unit 7 and run playground/manual smoke.
- Outcome: 文档把 core-only 与 React full shell 的入口讲清楚，后续可单独进入 npm 发布计划。

## Documentation / Operational Notes

- `docs/integration-react.md` should start by explaining that core is intentionally canvas/headless only; users wanting full editor should install React shell.
- `packages/editor-react/README.md` should include install, CSS import, basic `ReactEditorShell` usage, controlled/uncontrolled notes, peer dependencies, and capability matrix.
- If React package will be published later, create a separate publish plan that extends `docs/plans/2026-04-28-001-feat-publish-core-react-validation-plan.md` instead of folding npm release into implementation.
- If the consuming React project only needs quick local delivery, Units 3-5 can be implemented app-local first, but any reusable logic should still flow back into `packages/editor-react` to avoid throwaway glue code.

## Sources & References

- **Origin document:** `docs/brainstorms/react-core-first-requirements.md`
- Previous validation plan: `docs/plans/2026-04-28-001-feat-publish-core-react-validation-plan.md`
- React integration docs: `docs/integration-react.md`, `docs/examples/react-core/*`
- Vue shell code: `packages/editor/src/app/EditorShell.vue`, `packages/editor/src/canvas/CanvasHost.vue`, `packages/editor/src/app/components/**`
- Core headless code: `packages/editor-core/src/headless/*`
- Core stage contract: `packages/editor-core/src/stage/createStage/publicTypes.ts`
- Decision log: `docs/decisions.md`
- React docs: `https://react.dev/reference/react/useSyncExternalStore`, `https://react.dev/reference/react/useEffect`
- MDN drag/drop docs: `https://developer.mozilla.org/en-US/docs/Web/API/DataTransfer/setData`
