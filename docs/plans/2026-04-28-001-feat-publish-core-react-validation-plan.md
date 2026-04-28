---
title: "feat: 发布 core/editor 新版本并用 React 项目验收"
type: feat
status: active
date: 2026-04-28
origin: docs/brainstorms/react-core-first-requirements.md
---

# feat: 发布 core/editor 新版本并用 React 项目验收

## Overview

将当前已完成的 core/headless 拆包成果发布到 npm，并用一个独立 React 项目从 npm registry 安装依赖后做真实消费验证。

推荐发布顺序是：

1. 首次发布 `@ek-aiot/2d-editor-core@0.1.0`。
2. 再发布依赖 core 的 Vue 壳层包 `@ek-aiot/2d-editor@0.1.2`。
3. 新建独立 React 验收项目，安装 `@ek-aiot/2d-editor-core` 与 `konva`，跑通 `createStage`、headless 状态更新、快捷键与基础交互。

## Problem Frame

React 侧复用编辑器能力的前置条件，是 npm 上存在可安装的框架无关包 `@ek-aiot/2d-editor-core`。当前仓库已经有 `packages/editor-core`，但 npm registry 查询结果显示 `@ek-aiot/2d-editor-core` 尚未发布；同时 `@ek-aiot/2d-editor` 的 npm latest 是 `0.1.1`，而本地 `packages/editor` 仍为 `0.1.1` 且已经依赖 workspace 内的 core。若直接发布 editor，会遇到版本号已存在或依赖 unpublished core 的风险。

本计划把“发布”和“React 真实消费验证”作为同一条交付链路处理：先确保 registry 上的包图完整，再用独立 React 项目验证没有 workspace alias、源码路径、Vue/Pinia 运行时等本地环境因素掩盖问题（见 origin：`docs/brainstorms/react-core-first-requirements.md`）。

## Requirements Trace

- R1. npm 上可安装 `@ek-aiot/2d-editor-core@0.1.0`，并提供 ESM 入口、类型声明、`konva` peerDependency。
- R2. 如同步更新 Vue 壳层包，npm 上可安装 `@ek-aiot/2d-editor@0.1.2`，且其发布后依赖指向已发布的 core 包，不包含 `workspace:*`。
- R3. 发布前质量闸门覆盖 core/editor 的 build、typecheck、lint、单元测试与 pack 预览，避免不可逆发布错误。
- R4. 独立 React 项目从 npm registry 安装 core 包，不安装 `vue/pinia`，能渲染画布并完成核心交互冒烟。
- R5. React 验收覆盖 `createStage` 生命周期、state -> stage 同步、stage callbacks -> state patch、headless clipboard/hotkeys、PNG 导出错误语义。
- R6. 发布与文档结果能说明包职责边界：React 用 `@ek-aiot/2d-editor-core`，Vue 用 `@ek-aiot/2d-editor`。

## Scope Boundaries

- 不在本计划中重写 React 完整壳层 UI；React 项目只做消费验证和最小可操作 demo。
- 不引入 CI 自动发布、changesets 或 release workflow；发布自动化另行立项。
- 不改变 core/headless 的公开 API 设计，除非 pack 或 React 验收发现阻断级问题。
- 不支持 SSR/Next.js 验收；本次按 browser-first React + Vite 验证。
- 不把 React 验收项目放入当前 workspace，避免 workspace 依赖解析掩盖 npm 包问题。

### Deferred to Separate Tasks

- npm 自动发布流水线：后续可基于 tag/release 增加 CI 发布。
- React 生产级 UI 壳层：后续单独设计工具栏、属性面板、物料面板与业务状态管理。
- Next.js/SSR 兼容：如有真实需求，再评估 DOM 访问隔离与动态 import 策略。

## Context & Research

### Relevant Code and Patterns

- workspace 与包管理：`package.json`、`pnpm-workspace.yaml`
- core 包元信息：`packages/editor-core/package.json`
- editor 包元信息与 core 依赖：`packages/editor/package.json`
- core 构建入口与 external：`packages/editor-core/vite.config.ts`
- editor 构建入口与 external：`packages/editor/vite.config.ts`
- core 公共 API：`packages/editor-core/src/index.ts`
- React 集成文档与可类型检查示例：`docs/integration-react.md`、`docs/examples/react-core/*`
- 已完成的 core/headless 计划与验收记录：`docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- 旧 npm 发布计划：`docs/plans/2026-04-16-002-feat-publish-editor-to-npm-plan.md`
- 包形态决策：`docs/decisions.md` D4、D5

### Registry Findings

- `@ek-aiot/2d-editor` npm latest 当前为 `0.1.1`，已存在版本 `0.1.0`、`0.1.1`。
- `@ek-aiot/2d-editor-core` 当前在 npm registry 返回 404，说明 `0.1.0` 可作为首次公开版本。
- 本地 `packages/editor/package.json` 版本仍为 `0.1.1`，但该版本在 npm 已存在，因此发布 editor 新内容需要 bump 到 `0.1.2` 或更高。
- 当前 registry 是 `https://registry.npmjs.org/`；发布前仍需确认 npm 登录用户与 2FA/OTP 状态。

### Institutional Learnings

- 当前未发现 `docs/solutions/` 沉淀；主要依据既有计划、决策文档与测试文件。

### External References

- npm 官方 scoped public package 文档要求组织 scoped 公共包发布时使用 public access 配置。
- pnpm workspace 文档说明 workspace protocol 依赖在 pack/publish 时会转换为普通 semver 依赖。
- Vite 官方指南可作为独立 React + TypeScript 验收项目的脚手架参考。

## Key Technical Decisions

- **先 core 后 editor:** `@ek-aiot/2d-editor` 本地已经依赖 `@ek-aiot/2d-editor-core`，因此必须先确保 core 在 npm 可安装，再发布 editor。
- **默认版本矩阵:** core 首发 `0.1.0`；editor 从 npm latest `0.1.1` bump 到 `0.1.2`。如果发布前又发现 npm 上已有更高版本，则顺延到下一个 patch。
- **React 验收直接消费 core:** React 项目安装 `@ek-aiot/2d-editor-core` + `konva`，不安装 `@ek-aiot/2d-editor`、`vue`、`pinia`，以验证框架无关边界。
- **发布前必须做 pack 预览:** pack 文件集和生成 manifest 是发布前的最后检查点，重点确认 `dist/**`、`.d.ts`、README、exports、peerDependencies，以及 editor 对 core 的 dependency 不再是 `workspace:*`。
- **0.x 阶段 editor 对 core 保持收敛依赖:** 当前可以接受 editor 发布后依赖精确 core 版本，降低 `0.x` API 漂移风险；未来需要更宽松升级策略时再调整 workspace protocol。
- **React 验收项目独立于本仓库:** 外部项目只从 npm registry 取包，避免本地 alias、workspace linking、源码路径与测试 alias 掩盖真实消费问题。

## Open Questions

### Resolved During Planning

- React 项目引用哪个包？A：引用 `@ek-aiot/2d-editor-core`，不是 Vue 壳层 `@ek-aiot/2d-editor`。
- 是否需要发布 editor？A：推荐同步发布 `@ek-aiot/2d-editor@0.1.2`，因为本地 editor 已迁移为依赖 core；只验证 React 时可先发布 core，但完整 npm 包图应发布两者。
- 是否使用 npm latest？A：默认使用 latest。若发布者希望先做公开 registry 灰度，可临时使用非 latest tag，React 验收通过后再提升 dist-tag。

### Deferred to Implementation

- 发布账号是否开启 publish 2FA：依赖执行当天 npm 账户状态，发布前确认并准备 OTP。
- React 验收项目最终目录名：建议使用 `ek-aiot-2d-editor-react-smoke`，但可按个人习惯调整。
- 如果发布后发现阻断缺陷：不能覆盖同版本，应修复后发布新 patch（例如 core `0.1.1`、editor `0.1.3`）。

## Output Structure

**Target repo:** `ek-aiot-2d-editor-react-smoke`（独立 React 验收项目，路径以下相对该项目）

    package.json
    vite.config.ts
    tsconfig.json
    index.html
    src/
      main.tsx
      App.tsx
      canvas-host-like.tsx
      stage-bridge.ts
      smoke-document.ts
      runtime-connectors.ts

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

```mermaid
sequenceDiagram
  participant Repo as Current workspace
  participant Npm as npm registry
  participant React as External React smoke app

  Repo->>Repo: Validate versions, build, tests, pack preview
  Repo->>Npm: Publish @ek-aiot/2d-editor-core@0.1.0
  Repo->>Npm: Publish @ek-aiot/2d-editor@0.1.2
  React->>Npm: Install @ek-aiot/2d-editor-core + konva
  React->>React: Mount createStage and headless bridge
  React->>React: Verify render, callbacks, hotkeys, exportPng
```

## Implementation Units

- [ ] **Unit 1: Release preflight and version matrix**

**Goal:** 明确发布对象、版本号、registry、权限与不可逆风险，避免发错包或撞版本。

**Requirements:** R1, R2, R3, R6

**Dependencies:** None

**Files:**
- Read: `package.json`
- Read: `pnpm-workspace.yaml`
- Read: `packages/editor-core/package.json`
- Read: `packages/editor/package.json`
- Read: `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- Read: `docs/plans/2026-04-16-002-feat-publish-editor-to-npm-plan.md`

**Approach:**
- 查询 npm registry 当前版本，确认 core 尚未发布、editor latest 为 `0.1.1`。
- 确认发布 registry 是 npm 官方 registry，且 npm 登录用户具备 `@ek-aiot` scope 发布权限。
- 锁定默认版本矩阵：core `0.1.0`，editor `0.1.2`。
- 明确 2FA/OTP 是否是执行前置条件。
- 检查工作区是否存在与发布无关的未提交变更；如有，只隔离发布相关文件，不回滚用户改动。

**Patterns to follow:**
- `docs/plans/2026-04-16-002-feat-publish-editor-to-npm-plan.md` 的发布前置检查结构。

**Test scenarios:**
- Happy path: registry 显示 core 404、editor latest `0.1.1`，默认版本矩阵无冲突。
- Edge case: 如果 core 或 editor 目标版本已存在，版本矩阵顺延到下一个 patch，且后续 units 使用更新后的版本。
- Error path: 如果 npm 用户无 scope 权限或 registry 指向非 npm 官方源，发布流程在进入 build/pack 前停止。

**Verification:**
- 发布前检查结论清晰记录：目标包、目标版本、registry、权限、2FA/OTP、是否同步发布 editor。

- [ ] **Unit 2: Publish metadata and dependency hardening**

**Goal:** 让 core/editor 的 package metadata 与本次 npm 发布目标一致，并确保 editor 对 core 的依赖在发布后可被 registry 消费。

**Requirements:** R1, R2, R3, R6

**Dependencies:** Unit 1

**Files:**
- Modify: `packages/editor-core/package.json`
- Modify: `packages/editor/package.json`
- Modify: `packages/editor-core/README.md`
- Modify: `packages/editor/README.md`
- Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Test: `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- Test: `packages/editor/src/__tests__/editor-core-type-identity.test.ts`
- Test: `packages/editor/src/__tests__/editor-index-export-parity.test.ts`

**Approach:**
- core 保持或更新为目标版本 `0.1.0`，确认 `publishConfig.access = "public"`、`files = ["dist"]`、exports、types、peerDependencies 与 README 一致。
- editor bump 到目标版本 `0.1.2`，确认 `@ek-aiot/2d-editor-core` dependency 在 pack/publish 后会转成 npm 可解析的 semver 版本。
- 保持 `vue/pinia/konva` 为 editor peerDependencies，保持 core 只有 `konva` peerDependency。
- 确认 README 清楚表达：React 用 core，Vue 用 editor。
- 如果 pack 预览显示 `workspace:*` 泄漏到发布 manifest，再调整 workspace protocol 或 dependency range。

**Patterns to follow:**
- `packages/editor/package.json` 的 ESM-only exports/publishConfig/prepack 结构。
- `packages/editor-core/package.json` 的 core-only peerDependency 边界。
- `docs/decisions.md` D4 对 peerDependencies 的约束。

**Test scenarios:**
- Happy path: core package metadata 暴露 `dist/index.js` 与 `dist/index.d.ts`，并只声明 `konva` peerDependency。
- Happy path: editor package metadata 声明 Vue 壳层入口、style export、`vue/pinia/konva` peerDependencies，以及已发布 core dependency。
- Edge case: editor pack manifest 中不得出现 `workspace:*`、源码内部 alias 或未发布包引用。
- Error path: 如果 README 示例引用了不存在的导出，public API export 测试或文档类型检查应能暴露漂移。

**Verification:**
- package metadata、README、public API 测试与发布版本矩阵一致。

- [ ] **Unit 3: Build, test, and pack preview gate**

**Goal:** 在发布前验证源码、类型、测试、打包文件集与最终 manifest，确保 npm 发布内容可消费。

**Requirements:** R1, R2, R3, R6

**Dependencies:** Unit 2

**Files:**
- Read: `packages/editor-core/vite.config.ts`
- Read: `packages/editor/vite.config.ts`
- Output: `packages/editor-core/dist/**`
- Output: `packages/editor/dist/**`
- Test: `packages/editor-core/src/__tests__/public-api-exports.test.ts`
- Test: `packages/editor-core/src/__tests__/createStage-contract.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-stage-bridge-integration.test.ts`
- Test: `packages/editor-core/src/headless/__tests__/headless-h2-public-api.test.ts`
- Test: `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- Test: `packages/editor/src/__tests__/editor-thin-reexport-contract.test.ts`
- Test: `docs/examples/react-core/tsconfig.json`

**Approach:**
- 运行仓库约定的质量闸门，覆盖 core/editor 单包测试、workspace typecheck、lint、format check 与 build。
- 对 core 和 editor 分别做 pack 预览，检查最终发布文件集只包含期望内容。
- 核对 core 产物未引入 `vue/pinia`，editor 产物将 `vue/pinia/konva/@ek-aiot/2d-editor-core` external。
- 核对 pack manifest 中 exports、types、peerDependencies、dependencies 与版本矩阵一致。
- 核对 `docs/examples/react-core/*` 的类型检查仍然通过，避免发布后 React 文档示例立刻漂移。

**Patterns to follow:**
- `packages/editor-core/vite.config.ts` 的 `konva` external 策略。
- `packages/editor/vite.config.ts` 的 `vue/pinia/konva/@ek-aiot/2d-editor-core` external 策略。
- `docs/integration-react.md` 的最短 React 消费方式。

**Test scenarios:**
- Happy path: core/editor build 后都存在 ESM 入口与 `.d.ts` 类型入口。
- Happy path: pack 预览包含 `dist/**`、package metadata、README，不包含 `src/**`、`node_modules/**`、workspace-only 文件。
- Integration: editor pack manifest 中 core dependency 是 npm 可解析 semver，不是 workspace protocol。
- Error path: 任一测试、类型检查、lint、format、pack manifest 检查失败时，不进入 publish。

**Verification:**
- 发布前质量闸门全部通过，pack 预览结果可作为发布审批依据。

- [ ] **Unit 4: npm publish and registry verification**

**Goal:** 按依赖顺序完成 npm 发布，并确认 registry 上的线上包图可安装、可查询、依赖正确。

**Requirements:** R1, R2, R3, R6

**Dependencies:** Unit 3

**Files:**
- None (release operation)

**Approach:**
- 先从 core 包目录发布 `@ek-aiot/2d-editor-core@0.1.0`。
- 发布后查询 registry，确认 core latest、exports、types、peerDependency 与 pack 预览一致。
- 再从 editor 包目录发布 `@ek-aiot/2d-editor@0.1.2`。
- 发布后查询 registry，确认 editor latest、dependencies、peerDependencies、style export 与 pack 预览一致。
- 如使用非 latest tag 做灰度，记录 tag，并在 React 验收安装时显式使用该 tag 或版本。

**Patterns to follow:**
- `packages/editor-core/package.json` 与 `packages/editor/package.json` 的 `publishConfig.access = "public"`。
- `docs/plans/2026-04-16-002-feat-publish-editor-to-npm-plan.md` 的发布后可见性校验。

**Test scenarios:**
- Happy path: npm registry 可查询到 core `0.1.0` 与 editor `0.1.2`，且 dist-tags 指向预期版本。
- Integration: editor registry metadata 中的 `@ek-aiot/2d-editor-core` dependency 能解析到已发布 core 版本。
- Error path: 409 版本冲突时停止并回到 Unit 1/2 重新确定版本；403 权限错误时停止并处理 npm org 权限。
- Edge case: 2FA OTP 超时或失败时，重新执行发布前确认，不修改 package metadata。

**Verification:**
- npm registry 线上元数据与本地版本矩阵一致，两个包都可被新项目安装。

- [ ] **Unit 5: Independent React smoke project**

**Goal:** 新建独立 React 验收项目，从 npm registry 安装 core 包，验证 React 侧真实消费体验。

**Requirements:** R4, R5, R6

**Dependencies:** Unit 4

**Files:**
- Create: `package.json` (target repo: `ek-aiot-2d-editor-react-smoke`)
- Create: `vite.config.ts` (target repo: `ek-aiot-2d-editor-react-smoke`)
- Create: `src/main.tsx` (target repo: `ek-aiot-2d-editor-react-smoke`)
- Create: `src/App.tsx` (target repo: `ek-aiot-2d-editor-react-smoke`)
- Create: `src/canvas-host-like.tsx` (target repo: `ek-aiot-2d-editor-react-smoke`)
- Create: `src/stage-bridge.ts` (target repo: `ek-aiot-2d-editor-react-smoke`)
- Create: `src/smoke-document.ts` (target repo: `ek-aiot-2d-editor-react-smoke`)
- Optional: `src/runtime-connectors.ts` (target repo: `ek-aiot-2d-editor-react-smoke`)

**Approach:**
- 使用 Vite React + TypeScript 建一个干净项目，依赖从 npm registry 安装，不使用当前 workspace 的 link/file alias。
- 安装 `@ek-aiot/2d-editor-core@0.1.0` 与 `konva`，同时安装 React 项目自身需要的 `react/react-dom`。
- 从 `docs/examples/react-core/canvas-host-like.tsx` 与 `stage-bridge.ts` 迁移最小桥接逻辑，并用一个包含基础节点、文本节点、管道节点的 smoke document 验证渲染。
- 页面中展示最少控制面板：mode/tool 切换、重置文档、导出 PNG、开启/关闭 hotkeys、显示 selection 与 history 状态。
- 明确检查依赖树：React 项目不应因 core 安装而引入 `vue` 或 `pinia`。

**Patterns to follow:**
- `docs/integration-react.md`
- `docs/examples/react-core/canvas-host-like.tsx`
- `docs/examples/react-core/stage-bridge.ts`
- `docs/examples/react-core/runtime-connectors.ts`

**Test scenarios:**
- Happy path: 页面启动后画布可见，smoke document 的节点/管道正常渲染。
- Happy path: 选中节点后拖拽或缩放，stage callback 回流到 React state，节点位置/尺寸更新且 history 可 undo/redo。
- Happy path: 文本节点编辑触发 `onNodeTextPatch`，React state 与画布显示一致。
- Happy path: 管道绘制或编辑触发对应 commit callback，React state 中 pipe geometry 正确更新。
- Happy path: 内部 clipboard 支持 copy/paste/delete，粘贴节点 id 与 binding id 不重复。
- Edge case: 输入框聚焦或页面存在文本选区时，headless hotkeys 不抢占宿主输入/复制行为。
- Error path: `exportPng` 遇到跨域或尺寸问题时，错误语义可被页面捕获并展示。
- Integration: package manager 依赖树中没有 `vue/pinia`，说明 React 消费 core 未引入 Vue 壳层。

**Verification:**
- React 验收项目能从 npm 包启动并完成人工冒烟清单；发现的问题被归类为文档问题、React 示例问题或需新 patch 发布的包问题。

- [ ] **Unit 6: Documentation and release feedback loop**

**Goal:** 将发布结果和 React 验收发现回写到文档，确保下一次使用或发布不依赖口头记忆。

**Requirements:** R4, R5, R6

**Dependencies:** Unit 5

**Files:**
- Modify: `docs/integration-react.md`
- Modify: `docs/README.md`
- Modify: `packages/editor-core/README.md`
- Modify: `packages/editor/README.md`
- Optional: `docs/faq.md`
- Test: `docs/examples/react-core/tsconfig.json`

**Approach:**
- 如果 React smoke 项目发现集成步骤缺失，将修正同步回 `docs/integration-react.md`。
- 在 README 中明确发布后的安装版本和包职责边界，避免 React 用户误装 Vue 壳层包。
- 如发现 npm pack/publish 过程中的易错点，将补充到文档或后续自动化计划中。
- 如果发布后发现包缺陷，记录新 patch 版本策略，而不是尝试覆盖既有 npm 版本。

**Patterns to follow:**
- `docs/README.md` 的包职责说明。
- `packages/editor-core/README.md` 的 Included / Not Included 边界。
- `packages/editor/README.md` 的 Vue shell 安装与样式说明。

**Test scenarios:**
- Happy path: React 集成文档中的示例仍能通过类型检查，并与 smoke 项目实际代码保持一致。
- Edge case: 文档明确“React 用 core、Vue 用 editor”，减少误安装导致的依赖膨胀。
- Error path: 若 smoke 项目暴露 API 或文档漂移，文档更新前不视为验收完成。

**Verification:**
- 文档与发布后的 npm 包状态一致；下一位开发者可按文档从零搭建 React smoke 项目。

## System-Wide Impact

- **Interaction graph:** `@ek-aiot/2d-editor` 发布后会成为依赖 `@ek-aiot/2d-editor-core` 的 Vue 壳层包；React 项目直接消费 core。
- **Public API surface:** `packages/editor-core/src/index.ts` 的导出将成为跨框架公开契约，发布后破坏性调整需要 semver 处理。
- **Dependency lifecycle:** workspace protocol 只应存在于仓库内；npm manifest 必须是 registry 可解析的 semver dependency。
- **Error propagation:** React smoke 项目需要验证 stage callbacks、headless actions 与 export errors 能被宿主捕获，不依赖 Vue store/i18n 层。
- **State lifecycle risks:** React 侧需要保持 document/headless state 为唯一真相，Konva 实例只在 stage 层存在，延续 `docs/decisions.md` D1/D2。
- **API surface parity:** Vue 包 thin re-export 需要继续与 core 类型同源，防止 editor 和 core 导出类型出现不可赋值问题。
- **Unchanged invariants:** core 不依赖 Vue/Pinia；editor 继续 peer `vue/pinia/konva`；React 验收不改变 schemaVersion。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| core 未先发布导致 editor dependency 无法安装 | 固定发布顺序：core -> editor -> React smoke |
| editor 当前本地版本 `0.1.1` 与 npm 已存在冲突 | 默认 bump 到 `0.1.2`；发布前再次查询 registry |
| pack manifest 泄漏 `workspace:*` | Unit 3 必须检查 pack manifest；必要时调整 dependency range 后重新 pack |
| npm 发布不可逆，缺陷无法覆盖同版本 | 发布前 pack/build/test gate；发布后缺陷走新 patch 版本 |
| React smoke 项目误用 workspace link | 验收项目独立于当前 workspace，依赖从 npm registry 安装 |
| React smoke 只验证静态渲染，遗漏交互问题 | Unit 5 明确覆盖 callbacks、headless hotkeys/clipboard、exportPng 与依赖树 |
| public scoped 包 access 配置错误 | 保持 `publishConfig.access = "public"`，发布前确认 npm org 权限 |

## Documentation / Operational Notes

- 发布记录应保留 registry 查询结果、pack 预览结论、React smoke 验收结论。
- React smoke 项目若只是一次性验证，可以保留为本地外部项目；若后续要持续回归，再单独计划迁入 `examples/` 或新增 e2e。
- 如用户只想验证 React，不想同步发布 Vue 壳层，可以先完成 core 发布与 Unit 5；但 editor npm latest 将仍停留在 `0.1.1`，不代表本地 Vue 壳层改造已发布。

## Sources & References

- **Origin document:** `docs/brainstorms/react-core-first-requirements.md`
- Prior implementation plan: `docs/plans/2026-04-16-001-feat-editor-core-package-plan.md`
- Prior publish plan: `docs/plans/2026-04-16-002-feat-publish-editor-to-npm-plan.md`
- Package metadata: `packages/editor-core/package.json`, `packages/editor/package.json`
- React integration docs: `docs/integration-react.md`, `docs/examples/react-core/*`
- Architecture decisions: `docs/decisions.md`
- npm registry lookup: `@ek-aiot/2d-editor` latest `0.1.1`; `@ek-aiot/2d-editor-core` 404 on 2026-04-28
- npm docs: `https://docs.npmjs.com/creating-and-publishing-an-organization-scoped-package/`
- pnpm workspaces docs: `https://pnpm.io/workspaces`
- Vite guide: `https://vite.dev/guide/`
