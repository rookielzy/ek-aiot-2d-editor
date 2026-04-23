---
title: "feat: Unit 4 细化——React 集成文档与仓库文档同步"
type: feat
status: completed
date: 2026-04-22
origin: docs/plans/2026-04-16-001-feat-editor-core-package-plan.md
---

# feat: Unit 4 细化——React 集成文档与仓库文档同步

## Overview

基于总计划 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 的 Unit 4，本计划聚焦把 `@ek-aiot/2d-editor-core` 的 React（CRA/Webpack 5 优先）接入路径文档化，并同步更新仓库导航与架构文档，避免“core 已可用但接入方式不明确”导致落地成本过高。

## Problem Frame

当前文档体系主要围绕 `@ek-aiot/2d-editor`（Vue + Pinia）展开，缺少对 `@ek-aiot/2d-editor-core` 的 React 集成说明。直接后果是：

- 使用方不清楚 core 与 editor 包职责边界；
- 不清楚 `createStage` 在 React 中的 mount/unmount 与状态同步方式；
- 不清楚 materials、bindingValues connectors、stage callbacks 在 React 侧应如何组织；
- 容易误以为 core 也提供 Vue 壳层能力（或内置 materials/dnd）。

Unit 4 目标是交付“最短可跑 + 边界清晰 + 与实际 exports 对齐”的文档闭环。

## Requirements Trace

- R9. 提供 React 集成文档，明确阶段 1（core）与阶段 2（headless）能力边界与迁移路径。
- R4. 文档应覆盖 React 侧 CanvasHost 等价物：stage mount/unmount 与输入同步。
- R5. 文档应说明默认 `StageUiTheme/StageUiMessages` 的使用与覆写方式。
- R6. 文档应覆盖 React MVP 可达能力：节点交互、文本编辑、管道绘制/编辑、PNG 导出。
- R10. 文档需明确 core v0.1 导出边界与非目标清单（不含 materials assets、dnd、`types/ui`、Vue/Pinia）。
- U4-AC1. 新文档与实际 core exports 一致，不引用不存在符号。
- U4-AC2. docs 导航可快速区分“Vue editor 包集成”与“React core 集成”。
- U4-AC3. 按文档步骤可在干净 CRA/Webpack 5 项目跑通最小示例。

## Scope Boundaries

- 不在本计划内实现 React UI 壳层（Toolbar/MaterialPanel/RightSidebar）。
- 不在本计划内引入 SSR/Next.js 集成方案（保持 browser-first）。
- 不在本计划内新增正式 React 示例工程；以文档+代码片段方式交付。
- 不在本计划内定义 headless API 细节，仅说明与阶段 2 的衔接关系。

## Context & Research

### Relevant Code and Patterns

- 现有文档入口：`docs/README.md`
- 现有集成文档（Vue）：`docs/integration.md`
- 现有架构文档：`docs/architecture.md`
- 项目结构文档：`docs/project-structure.md`
- core 目标能力（来源计划）：`docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- core 细化范围：`docs/plans/2026-04-22-002-feat-editor-core-unit2-detailed-plan.md`

### Institutional Learnings

- 当前 `docs/integration.md` 内容较长且偏 Vue 语境，新增 React 路线应采用独立文档，避免混杂。
- 文档导航层（`docs/README.md`）需要显式区分目标人群：Vue 使用者 vs React/core 使用者。

### External References

- 本任务以仓内能力与既有规划为准，不引入外部框架教程作为主约束。

## Key Technical Decisions

- 决策 1：新增独立文档 `docs/integration-react.md`，不把 React 内容直接塞进 `docs/integration.md`，降低阅读干扰。
- 决策 2：文档结构按“先最短可跑、再能力映射、再常见坑位”组织，优先帮助首次接入者跑通。
- 决策 3：明确“core 提供引擎能力，不提供 UI 壳层与内置 materials/dnd”，并给出 React 宿主职责清单。
- 决策 4：在文档中提供可复用的 `CanvasHost` 等价结构（mount/unmount、ResizeObserver、props -> stage setters、callbacks -> state patch）。
- 决策 5：新增文档片段一致性校验机制（示例片段源文件 + 类型检查），减少后续文档与导出漂移风险。

## Open Questions

### Resolved During Planning

- Q1：React 文档主目标构建链路选哪个？  
  A：主目标 CRA/Webpack 5，Vite 作为补充说明（与 origin 一致）。

- Q2：是否把 React 内容并入现有 `docs/integration.md`？  
  A：不并入。采用独立 `docs/integration-react.md`，并在导航处建立双入口。

- Q3：是否在 Unit 4 详细描述 headless API？  
  A：不详细展开，仅说明阶段边界与后续迁移方向，避免文档超前于实现。

### Deferred to Implementation

- Q4：是否在仓库内追加可运行 React sandbox（如 `apps/react-playground`）？  
  Deferred 原因：会扩大本单元范围与维护成本，后续可独立立项。

- Q5：Webpack 之外是否同步验证 Rspack/VitePress 等构建链路？  
  Deferred 原因：当前需求主目标是 CRA/Webpack 5，其他链路可后续补充兼容章节。

## Implementation Units

- [x] **Unit 4.1: 新增 React 集成主文档（最短可跑 + 能力映射）**

**Goal:** 交付 `docs/integration-react.md`，覆盖从安装到最小可编辑画布的完整接入路径。

**Requirements:** R9, R4, R5, R6, U4-AC1, U4-AC3

**Dependencies:** 总计划 Unit 2 完成（core exports 稳定）

**Files:**
- Create: `docs/integration-react.md`

**Approach:**
- 文档章节建议：
  - 包定位与边界（core vs editor）
  - 安装与依赖（ESM-only、`konva` peer）
  - 最短可跑 `CanvasHost` 等价组件
  - stage callbacks 到 React state 的 patch 映射
  - `DEFAULT_STAGE_UI_THEME/DEFAULT_STAGE_UI_MESSAGES` 覆写示例
  - runtime connectors 接入入口（HTTP/WS 可选）
  - 常见问题（尺寸为 0、忘记 destroy、materials 缺失占位、跨域 PNG）
- 对“宿主必须提供的能力”单列清单：materials resolver、状态管理、快捷键（当前阶段可选宿主实现）。

**Patterns to follow:**
- `docs/integration.md`（现有集成文档结构与语气）
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（R10 导出边界）

**Test scenarios:**
- Happy path: 按文档步骤创建 React 页面后，可成功创建 stage 并渲染基础节点。
- Edge case: 容器尺寸变化时，stage 可通过 ResizeObserver 同步 size，不出现画布裁切。
- Error path: `exportPng` 遇到跨域污染时，文档给出明确排查路径与预期错误语义。
- Integration: 文档中 callbacks（selection/nodesVisual/text/pipe/tool）与 React state 回流链路闭环可落地。

**Verification:**
- 文档步骤完整且可执行；关键术语与 core 实际 API 一致。

- [x] **Unit 4.2: 文档示例片段源文件与类型一致性校验**

**Goal:** 为 React 文档代码片段建立“可检查源”，避免文档示例长期失真。

**Requirements:** U4-AC1

**Dependencies:** Unit 4.1

**Files:**
- Create: `docs/examples/react-core/canvas-host-like.tsx`
- Create: `docs/examples/react-core/stage-bridge.ts`
- Create: `docs/examples/react-core/runtime-connectors.ts`
- Create: `docs/examples/react-core/tsconfig.json`
- Create: `docs/examples/react-core/snippets.typecheck.ts`
- Create: `docs/examples/react-core/react-shim.d.ts`

**Approach:**
- 将 `docs/integration-react.md` 中关键片段落地为独立示例源文件，文档引用这些片段而非手写重复版本。
- 使用独立 `tsconfig` 做类型检查，确保片段中的导入名与 core exports 同步。
- 片段只覆盖契约，不追求完整业务工程结构。

**Patterns to follow:**
- `docs/integration.md`（示例表达风格）
- `packages/editor/src/canvas/CanvasHost.vue`（桥接语义参考）

**Test scenarios:**
- Happy path: 所有片段文件对 core 导入可通过类型检查。
- Edge case: 当 core API 变更时，片段类型检查能第一时间暴露文档失配。
- Integration: `canvas-host-like.tsx` 中 mount/unmount + setter/callback 流程与文档主流程一致。

**Verification:**
- 文档片段具备“可编译验证”的单一事实来源，降低漂移风险。

- [x] **Unit 4.3: 仓库文档导航与架构分层同步**

**Goal:** 更新仓库文档入口，使读者能快速理解 core 与 editor 的分工，以及各自文档入口。

**Requirements:** R9, R10, U4-AC2

**Dependencies:** Unit 4.1

**Files:**
- Modify: `docs/README.md`
- Modify: `docs/project-structure.md`
- Modify: `docs/architecture.md`
- Optional: `docs/integration.md`

**Approach:**
- 在 `docs/README.md` 导航中新增 React/core 入口，并标注“Vue 集成”与“React 集成”适用范围。
- 在 `docs/project-structure.md` 增加 `packages/editor-core` 结构与职责描述。
- 在 `docs/architecture.md` 增加“core 能力层 vs editor 壳层”关系段落与迁移语义说明。
- 如需，`docs/integration.md` 增加短链接跳转：React 场景请查 `integration-react.md`。

**Patterns to follow:**
- `docs/README.md`（现有导航风格）
- `docs/project-structure.md`（目录树表达方式）
- `docs/architecture.md`（分层说明风格）

**Test scenarios:**
- Test expectation: none -- 文档结构与导航更新，不新增运行时代码行为。

**Verification:**
- 新读者可在 1 次跳转内找到对应栈的集成文档，且不混淆 core/editor 职责。

- [x] **Unit 4.4: CRA/Webpack 5 文档可执行性验收与计划回写**

**Goal:** 用最小可执行验收清单确认文档可落地，并同步总计划 Unit 4 状态。

**Requirements:** U4-AC3

**Dependencies:** Unit 4.2, Unit 4.3

**Files:**
- Modify: `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- Modify: `docs/plans/2026-04-22-004-feat-editor-core-unit4-detailed-plan.md`

**Approach:**
- 制定固定验收清单：
  - 干净 CRA/Webpack 5 项目按文档完成安装与最小页面挂载；
  - 可创建 stage、渲染节点、执行基本交互；
  - callbacks 可回流到宿主状态；
  - PNG 导出可用并包含常见失败说明。
- 记录验收结果与偏差（若有），并回写总计划 Unit 4 勾选状态。

**Patterns to follow:**
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（Unit 4 验收标准）

**Test scenarios:**
- Happy path: 文档步骤在 CRA/Webpack 5 下可完整跑通最小示例。
- Edge case: 缺少 material resolver 时，文档能解释 warning placeholder 属于预期行为。
- Integration: connectors（HTTP/WS）接入为可选，不影响无运行时数据场景的基本渲染。

**Verification:**
- Unit 4 文档不仅“可读”，而且“可执行验证”，并在总计划中留有追踪记录。

## System-Wide Impact

- **Interaction graph:** 新增 React 文档会成为 core 外部集成入口，直接影响下游接入认知与实施路径。
- **Error propagation:** 文档中的错误排查口径（导出、跨域、容器尺寸）会影响用户定位问题效率。
- **API surface parity:** 文档与导出面必须同步；任何示例失配都会被放大为“API 不可信”。
- **Integration coverage:** 通过片段类型校验 + CRA smoke 验收覆盖文档正确性，减少回归。
- **Unchanged invariants:** Unit 4 不改变 editor/core 运行时代码行为，仅新增与更新文档资产。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| 文档示例与真实 exports 漂移 | 引入示例源文件与类型检查，避免手写片段长期失真 |
| React 文档与 Vue 文档边界不清导致误导 | 在导航与文档开头显式标注适用范围与非目标清单 |
| 文档只“看起来合理”但无法落地 | 增加 CRA/Webpack 5 最小可执行验收清单 |
| 过度承诺 headless 能力造成预期偏差 | 在文档中明确阶段边界，仅说明迁移方向不承诺未实现 API |

## Documentation / Operational Notes

- Unit 4 完成后，需要回写总计划 Unit 4 状态，并保持 `docs/README.md` 导航与实际文件一致。
- 若后续引入 `apps/react-playground`，应将其作为独立任务并在本计划的 Deferred 区域升级为正式后续项。
- 2026-04-23 验收记录：
  - React 集成主文档已新增：`docs/integration-react.md`。
  - 文档片段源码已落地并可类型检查：`docs/examples/react-core/*`。
  - 导航与架构文档已同步：`docs/README.md`、`docs/project-structure.md`、`docs/architecture.md`、`docs/integration.md`。
  - 验证命令：`pnpm exec tsc -p docs/examples/react-core/tsconfig.json --noEmit`、`pnpm lint`、`pnpm typecheck`、`pnpm exec prettier --check`（本单元改动文件集合）。
  - 说明：仓库全量 `pnpm format:check` 仍受历史 Prettier 差异文件影响，本单元以改动文件级格式检查作为验收口径。

## Sources & References

- **Origin plan:** `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- **Unit 2 detailed plan:** `docs/plans/2026-04-22-002-feat-editor-core-unit2-detailed-plan.md`
- `docs/README.md`
- `docs/integration.md`
- `docs/architecture.md`
- `docs/project-structure.md`
