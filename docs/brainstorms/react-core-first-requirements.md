---
date: 2026-04-16
topic: react-core-first
---

# React 项目复用 2D Editor（Core 优先，逐步 Headless）

## Problem Frame

当前 `@ek-aiot/2d-editor` 以 Vue3 + Pinia 组件库形式交付（对外导出 `EditorShell`），导致在 React 项目中复用成本高：要么引入 Vue 运行时，要么重写大量能力。

本次改造目标是把“画布引擎与协议能力”抽成 **框架无关 core**，让 React 可以在不引入 Vue/Pinia 的情况下直接使用；并在此基础上逐步把现有编辑器能力（undo/redo、clipboard、selection 等）抽成 **headless 能力层**，供 Vue/React 共用。

## Requirements

**Packaging / 依赖边界**
- R1. 提供一个框架无关的 core 入口，React 项目可在不安装 `vue` / `pinia` 的情况下使用。
- R2. core 对外暴露的能力以“Konva stage + DOM 容器 + 纯 TS types/runtime”为主，不包含 Vue 组件。
- R3. 现有 Vue 使用方式保持兼容（现有 `apps/playground` 与文档示例不需要立刻重写）。
- R10. `@ek-aiot/2d-editor-core` v0.1 export 范围：
  - stage：`createStage/StageHandle`（含 `DEFAULT_STAGE_UI_THEME/DEFAULT_STAGE_UI_MESSAGES`）
  - types：`types(schema/interaction/runtime)`
  - runtime：`protocol + connectors + collectRequiredBindingKeys`
  - utils：`editorDocumentCodec + nodeTypes + render + dom`
  - 不包含：内置 materials（含资源）、dnd、`types/ui`（编辑器壳层文案/主题）、Vue/Pinia store 与 UI。

**Core（阶段 1：最小可用）**
- R4. React 能以“CanvasHost 等价物”的方式挂载/销毁 stage，并在 props/state 变化时同步：`mode`、`nodes`、`selection`、`canvasConfig`、`snappingConfig`、`bindingValues`、`materials`、`tool` 等。
- R5. core 需提供并导出默认的 `StageUiTheme` / `StageUiMessages`（或等价默认值），让 React MVP 能先跑起来并支持局部覆写。
- R6. React MVP 至少支持：节点渲染、选择、拖拽/缩放（由 stage 触发 `onNodesVisualPatch`）、文本编辑（`onNodeTextPatch`）、管道绘制/编辑（`onPipeDrawCommit`/`onPipeEditCommit`）、PNG 导出（`exportPng`）。

**Headless（阶段 2：逐步抽离编辑器能力）**
- R7. 将当前 Pinia actions 中的“纯业务逻辑”逐步抽成 framework-agnostic 的 headless 能力（例如：history、clipboard、node/pipe patch、document import/export），并能被 Vue/React 双端复用。
- R8. Headless 的状态应保持可序列化（沿用当前 `EditorDocument` 思路），不将 Konva 实例或 DOM 引用塞入状态。
- R11. Headless 的剪贴板为“编辑器内部内存 clipboard”（与现有 Vue 语义一致），不强制对接系统剪贴板（OS clipboard）。
- R12. Headless 提供与现有 Vue 版本一致的快捷键行为（copy/paste/delete/undo/redo/nudge/visible 等），并在输入框、可编辑元素或存在文本选区时避免误触发。
- R13. 阶段 2 快捷键默认按“同屏单实例”场景设计（无需激活实例管理）；如未来需要多实例，再扩展为可注入 active-instance 机制。
- R14. 阶段 2 快捷键默认采用 `window` 全局监听（与现有 Vue 版本一致），由宿主通过开关控制是否启用。

**Migration / 开发者体验**
- R9. 提供 React 集成文档（最短可跑示例 + 推荐的状态组织方式），并明确阶段 1 与阶段 2 的能力边界与迁移路径。

## Success Criteria
- React 项目只安装 `konva`（以及 core 包）即可跑通“可编辑画布”的最短示例，不需要引入 `vue/pinia`。
- 现有 Vue playground 行为保持一致（至少编辑、导入导出、PNG 导出、display 运行态不回退）。
- core/headless 的 API 在一个小版本周期内保持稳定可用（不频繁破坏性变更）。

## Scope Boundaries
- 不追求阶段 1 就在 React 里实现与 Vue UI 组件“像素级一致”的完整壳层（工具栏/物料面板/右侧属性面板等由 React 自己实现）。
- 不在本次改造中引入新的后端协议或存储方案（仍沿用现有 `runtime/*` 与 `EditorDocument` 体系）。

## Key Decisions
- **采用“先 Core、后 Headless”两阶段路径**：先让 React 能跑通引擎能力，再把 Pinia actions 抽成可复用的能力层，降低一次性重构风险。
- **core 与 Vue UI 解耦**：core 不依赖 Vue/Pinia，Vue 组件后续可依赖 core，而不是反过来。
- **新增独立包 `@ek-aiot/2d-editor-core`（优先方案）**：React/跨框架场景直接依赖 core；原 `@ek-aiot/2d-editor`（Vue）后续改为基于 core 继续对外提供 Vue UI 与 Pinia store。
- **Headless H2 优先做剪贴板/快捷键**：在 H1（state + history + stage callbacks）之后，优先抽离 copy/paste/delete 与快捷键处理，提升 React 端落地速度。
- **剪贴板语义保持“内部 clipboard”**：copy/paste 只作用于编辑器实例内存（不做系统剪贴板 JSON 读写）。
- **快捷键行为保持与现有 Vue 一致**：按现有键位与拦截规则（输入框/文本选区等）实现跨框架一致体验。
- **快捷键监听范围为 `window`**：与现有 Vue 版本一致，默认全局生效（宿主可通过开关禁用）。

## Dependencies / Assumptions
- `konva` 仍作为底层画布引擎。
- React 项目允许使用 DOM API（非纯 SSR-only）。
- 优先兼容 CRA / Webpack，其次兼容 Vite。
- 阶段 1 默认按“纯浏览器运行（no-SSR）”假设推进；如需要 Next.js/SSR 需额外评估并在设计上显式隔离 DOM 访问。
- 主目标环境为 Webpack 5（CRA/Webpack）。
- 不要求在 Jest/Node 环境下直接 import core/headless 包进行单测（阶段 1 可以保持浏览器优先的实现）。

## Outstanding Questions

### Resolve Before Planning
- （已确认）采用新增独立包 `@ek-aiot/2d-editor-core`。

### Deferred to Planning
- [Affects R5][Technical] 默认 `StageUiTheme/StageUiMessages` 的“最小集合”应该是什么（哪些 token/文案必须在 core 暴露）？
- [Affects R7][Technical] 现有 `stores/editor/actions/*` 中哪些逻辑应优先 headless（按价值/依赖/耦合度排序）？
- [Affects R9][Needs research] 内置 materials 资源（`new URL(..., import.meta.url)`）在不同 React 构建链路的兼容策略如何定（是否需要可插拔的 asset resolver）？

## Next Steps
-> /ce:plan（进入落地实现计划：包拆分、导出边界、React 最短可跑示例、以及 headless 抽离路线）
