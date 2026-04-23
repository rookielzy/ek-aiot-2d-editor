---
title: "feat: Unit 1 细化——editor-core 包脚手架落地"
type: feat
status: completed
date: 2026-04-22
origin: docs/plans/2026-04-16-001-feat-editor-core-package-plan.md
---

# feat: Unit 1 细化——editor-core 包脚手架落地

## Overview

基于总计划 `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` 的 Unit 1，本文件将“新增 core 包脚手架”拆成可直接执行的原子任务，目标是在不引入业务逻辑迁移的前提下，先把 `@ek-aiot/2d-editor-core` 的包契约、构建产物和 workspace 验收闸门固定下来。

## Problem Frame

当前仓库已经存在 `packages/editor-core/src/` 目录结构，但缺少可发布包必须的元信息与构建配置文件，导致：

- workspace 无法递归构建/类型检查该包；
- 无法稳定产出 `dist/index.js` 与 `dist/index.d.ts`；
- Unit 2（核心代码落位）无法在明确的包契约上推进。

本计划聚焦“先立基线，再迁代码”，避免 Unit 2/3 同时处理“功能迁移 + 包构建问题”造成的排障耦合。

## Requirements Trace

- R1. 来自 origin 的框架无关要求：core 包不依赖 `vue/pinia`。
- R2. 来自 origin 的能力边界要求：仅建立可复用的 core 包脚手架，不引入 Vue UI 层。
- R10. 来自 origin 的导出边界前置条件：先建立稳定 ESM + d.ts 输出，再承接后续导出内容迁移。
- U1-AC1. `pnpm -r build`、`pnpm -r typecheck` 可覆盖 `@ek-aiot/2d-editor-core`。
- U1-AC2. core 产物至少包含 `dist/index.js` 与 `dist/index.d.ts`。

## Scope Boundaries

- 不在本计划内迁移 `stage/types/runtime/utils` 实现代码（对应总计划 Unit 2）。
- 不在本计划内调整 `@ek-aiot/2d-editor` 对 core 的 re-export（对应总计划 Unit 3）。
- 不在本计划内做 npm 发布策略定稿（版本协同、tag 策略等）。
- 不在本计划内引入测试框架；本阶段仅定义脚手架验收场景。

## Context & Research

### Relevant Code and Patterns

- 现有发布包范式：`packages/editor/package.json`
- 现有 lib 构建范式：`packages/editor/vite.config.ts`
- 现有声明产物范式：`packages/editor/tsconfig.build.json`
- workspace 递归命令入口：`package.json`
- workspace 包匹配规则：`pnpm-workspace.yaml`

### Institutional Learnings

- 当前仓库无 `docs/solutions/` 沉淀，采用“就近复用 editor 包现有模式”的低风险策略。

### External References

- 本次为仓内同构脚手架落地，不引入外部规范作为约束来源。

## Key Technical Decisions

- 决策 1：`@ek-aiot/2d-editor-core` 沿用 Vite lib mode + ESM-only，保持与 `@ek-aiot/2d-editor` 一致的分发形态，减少跨包心智切换成本。
- 决策 2：core 的 external 仅保留 `konva`（及 Node 内置模块），显式避免引入 `vue/pinia`。
- 决策 3：声明文件通过独立 `tsconfig.build.json` 生成到 `dist/`，将“运行时代码构建”和“类型产物生成”边界拆清，便于后续定位问题。
- 决策 4：Unit 1 阶段 `src/index.ts` 采用最小占位入口，不提前承诺 Unit 2 尚未落地的具体导出集合。

## Open Questions

### Resolved During Planning

- Q1：Unit 1 是否需要改 root workspace 配置？  
  A：不需要。`pnpm-workspace.yaml` 已覆盖 `packages/*`，新增包只需补齐自身脚本。

- Q2：Unit 1 是否引入 `style.css` 导出？  
  A：不引入。core 包定位为无 UI 样式依赖的能力层。

### Deferred to Implementation

- Q3：core 初始版本号是否直接定为 `0.1.0`，还是先以内部版本推进？  
  Deferred 原因：属于发布策略，与 Unit 1 脚手架可运行性解耦。

- Q4：是否在 Unit 1 同步加 `prepack` 防呆脚本？  
  Deferred 原因：可在实现时依据发布节奏决定；不影响本计划的最小验收目标。

## Output Structure

    packages/
      editor-core/
        package.json
        vite.config.ts
        tsconfig.json
        tsconfig.build.json
        src/
          index.ts
        README.md

## Implementation Units

- [x] **Unit 1.1: 包元数据与依赖边界固化**

**Goal:** 明确 core 包的 npm 契约、脚本入口与依赖边界，保证其能被 workspace 正常识别并执行。

**Requirements:** R1, R2, U1-AC1

**Dependencies:** None

**Files:**
- Create: `packages/editor-core/package.json`

**Approach:**
- 定义包名 `@ek-aiot/2d-editor-core`、ESM 入口、`exports` 与 `types` 指向 `dist/*`。
- 增加最小可运行脚本（`build`、`typecheck`），使 `pnpm -r` 可递归执行。
- 在依赖层面显式体现“framework-agnostic”：`konva` 作为 peerDependencies；不引入 `vue/pinia`。

**Patterns to follow:**
- `packages/editor/package.json`

**Test scenarios:**
- Happy path: workspace 递归脚本可识别并执行 `@ek-aiot/2d-editor-core` 的 `build/typecheck`。
- Edge case: `packages/editor-core/package.json` 不出现 `vue` 或 `pinia` 的 dependencies/peerDependencies。
- Error path: 若 `exports` 或 `types` 指向缺失路径，可在本地打包验证阶段被及时暴露。

**Verification:**
- 包元信息字段完整（name/type/main/module/types/exports/scripts）。
- 依赖边界符合 core 定位（仅 `konva` 作为对外 peer 约束）。

- [x] **Unit 1.2: 构建与声明产物配置落地**

**Goal:** 建立 core 包的 ESM 构建与 d.ts 产物链路，形成稳定 `dist/` 输出。

**Requirements:** R2, R10, U1-AC2

**Dependencies:** Unit 1.1

**Files:**
- Create: `packages/editor-core/vite.config.ts`
- Create: `packages/editor-core/tsconfig.json`
- Create: `packages/editor-core/tsconfig.build.json`

**Approach:**
- 复用 editor 包的 Vite lib mode 模式，入口对齐 `src/index.ts`，仅输出 ESM。
- 在 Rollup external 中保持 `konva` 外置，避免误打入产物。
- 通过 `tsconfig.build.json` 仅产出声明文件到 `dist/`，并限定 rootDir 为 `src/`，防止声明文件结构漂移。

**Patterns to follow:**
- `packages/editor/vite.config.ts`
- `packages/editor/tsconfig.json`
- `packages/editor/tsconfig.build.json`

**Test scenarios:**
- Happy path: build 后生成 `packages/editor-core/dist/index.js` 与 `packages/editor-core/dist/index.d.ts`。
- Edge case: 构建产物不应内联 `konva` 实现代码（保持 external 行为）。
- Error path: 当入口文件缺失或路径配置错误时，构建过程应立即失败并给出定位信息。

**Verification:**
- `dist/` 产物结构与 package.json 的入口声明一致。
- 构建失败场景具备可诊断性（路径错误、类型错误能够显性暴露）。

- [x] **Unit 1.3: 最小入口与文档占位**

**Goal:** 提供可导入的最小 public entry 与 README 基线，避免“包能构建但使用方无入口说明”。

**Requirements:** R2, R10

**Dependencies:** Unit 1.2

**Files:**
- Create: `packages/editor-core/src/index.ts`
- Create: `packages/editor-core/README.md`

**Approach:**
- `src/index.ts` 仅提供最小模块入口能力，不提前暴露 Unit 2 未落地 API。
- README 说明当前阶段定位（脚手架阶段）与后续承接关系（Unit 2 将补齐 stage/types/runtime/utils 导出）。
- README 明确“无 Vue/Pinia 依赖、browser-first、ESM-only”的核心约束，减少误接入。

**Patterns to follow:**
- `packages/editor/README.md`
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（Unit 2 导出范围）

**Test scenarios:**
- Happy path: 使用方可通过包主入口进行 ESM import，模块加载不报错。
- Edge case: README 中示例与当前真实导出保持一致，不出现“文档先于实现”导致的误导。

**Verification:**
- 包入口可用且无虚假 API 暴露。
- README 对当前阶段的能力边界描述清晰且可执行。

- [x] **Unit 1.4: Workspace 验收闸门与回归清单**

**Goal:** 在 Unit 1 交付时形成统一验收口径，确保新增包不会破坏现有 monorepo 开发流程。

**Requirements:** U1-AC1, U1-AC2

**Dependencies:** Unit 1.3

**Files:**
- Modify: `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md` *(执行完成后回写 Unit 1 进度状态)*

**Approach:**
- 定义 Unit 1 完成标准：core 单包构建通过 + workspace 递归构建/类型检查不回退。
- 将“依赖边界检查（无 vue/pinia）”纳入验收清单，作为每次调整 package.json 的固定检查项。
- 完成后在总计划中更新 Unit 1 勾选状态，并记录与原计划的任何偏差（若有）。

**Patterns to follow:**
- `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`（原子单位进度管理方式）

**Test scenarios:**
- Integration: `@ek-aiot/2d-editor-core` 的引入不应导致 `pnpm -r build/typecheck` 在其它包上新增失败。
- Edge case: 当 core 入口为空或仅最小占位时，构建链路仍需保持稳定可重复。
- Error path: 若验收时发现对 `vue/pinia` 的依赖泄漏，必须阻断 Unit 1 完成判定并回滚到 Unit 1.1 修正。

**Verification:**
- Unit 1 验收清单可复用、可审计，并在总计划中体现状态同步。

## System-Wide Impact

- **Interaction graph:** 本阶段仅新增包脚手架，不触及 `apps/playground` 与 `packages/editor/src/**` 运行时逻辑。
- **Error propagation:** 主要风险集中在构建链路（入口路径、类型产物路径、external 配置），不会改变编辑器运行时行为。
- **State lifecycle risks:** 无状态结构变更。
- **API surface parity:** 仅建立“包级入口契约”，暂不承诺 Unit 2 的具体 API 集。
- **Unchanged invariants:** `@ek-aiot/2d-editor` 现有导出与行为保持不变；Vue playground 行为不应受影响。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| package.json 入口与 dist 产物不一致，导致安装后 import 失败 | 在 Unit 1.2/1.4 将“入口-产物一致性”作为强制验收项 |
| external 配置遗漏导致 `konva` 被打包进产物 | 固化 `vite.config.ts` external，并在构建产物检查中验证 |
| 过早暴露未实现导出导致下游误接入 | Unit 1.3 仅保留最小入口并在 README 明确阶段边界 |
| 新包脚本缺失导致 `pnpm -r` 流程不稳定 | Unit 1.1 固化脚本字段，Unit 1.4 做递归流程回归验证 |

## Documentation / Operational Notes

- Unit 1 完成后，应在总计划中勾选对应项并附简短验收记录，确保后续 Unit 2 依赖关系清晰。
- 若实现阶段决定引入发布防呆（如 `prepack`），需同步更新本计划的 Deferred 问题状态。
- 2026-04-23 验收记录：`pnpm -r build` 与 `pnpm -r typecheck` 通过，`packages/editor-core/dist/` 生成 `index.js` 与 `index.d.ts`，且 `package.json` 无 `vue/pinia` 依赖项。
- 2026-04-23 Deferred 收敛：Q3 采用 `0.1.0` 作为初始版本号；Q4 已在 `package.json` 增加 `prepack` 防呆脚本。

## Sources & References

- **Origin plan:** `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- **Origin requirements:** `docs/brainstorms/react-core-first-requirements.md`
- `packages/editor/package.json`
- `packages/editor/vite.config.ts`
- `packages/editor/tsconfig.json`
- `packages/editor/tsconfig.build.json`
- `package.json`
- `pnpm-workspace.yaml`
