---
title: "feat: 发布 @ek-aiot/2d-editor@0.1.0 到 npm（公开包）"
type: feat
status: active
date: 2026-04-16
---

# feat: 发布 @ek-aiot/2d-editor@0.1.0 到 npm（公开包）

## Overview

将 Monorepo 中的发布包 `packages/editor`（包名 `@ek-aiot/2d-editor`）以 **ESM-only + peerDependencies** 的既定形态，发布为 npm 公开包 `@ek-aiot/2d-editor@0.1.0`，以便其它 Vue3 项目可以直接安装并使用 `EditorShell`。

## Problem Frame

- 目标：在 npm 上可安装 `@ek-aiot/2d-editor@0.1.0`，下游 Vue3 项目能以最小成本接入并运行。
- 约束：
  - 包形态固定为 ESM-only（见 `packages/editor/package.json`、`docs/decisions.md#D4`）。
  - `vue/pinia/konva` 保持为 peerDependencies，不在包内重复打包（见 `packages/editor/vite.config.ts`、`docs/decisions.md#D4`）。
  - 样式依赖 Tailwind，由使用方扫描包产物生成 CSS（见 `docs/decisions.md#D5`、`docs/integration.md`）。

## Requirements Trace

- R1. npm 上存在 `@ek-aiot/2d-editor@0.1.0`，且能正确 `import` 并提供 `.d.ts` 类型声明。
- R2. 作为 **公开 scoped 包** 发布（`@ek-aiot/*`），默认以 `latest` tag 对外可见。
- R3. 下游 Vue3 项目可按集成文档最短路径跑通：`EditorShell` 正常渲染（含基础交互）。
- R4. 下游安装后不会因 `vue/pinia/konva` 被重复打包导致版本冲突（保持 external + peerDependencies）。
- R5. 文档明确 Tailwind 扫描与 peerDependencies 安装要求，避免“能运行但无样式/缺依赖”的集成失败。

## Scope Boundaries

- 不做编辑器功能改动/重构；本计划仅覆盖“发布到 npm”所需的版本与发布配置、构建与验证。
- 不新增 CI 自动发布、变更集（changesets）等发布体系；如需要，单独立项。
- 不改变对外 API（仅允许做发布安全性增强：如 `publishConfig`、`prepack` 等）。

### Deferred to Separate Tasks

- 自动化发布：GitHub Actions 在 tag 或 release 时自动 `npm publish`。
- 版本管理：changesets/自动生成 changelog 与多包联动版本策略。

## Context & Research

### Relevant Code and Patterns

- 发布包元信息与 exports：`packages/editor/package.json`
- 构建形态（lib mode + external）：`packages/editor/vite.config.ts`
- 类型声明产物（emitDeclarationOnly 到 dist）：`packages/editor/tsconfig.build.json`
- 既定约束（ESM only + peerDeps、Tailwind 扫描）：`docs/decisions.md`（D4、D5）
- 下游集成与 Tailwind 配置：`docs/integration.md`
- 包 README（npm 页面与安装提示）：`packages/editor/README.md`

## Key Technical Decisions

- D1. 发布对象：仅发布 `packages/editor`（包名 `@ek-aiot/2d-editor`），workspace 根包保持 `private` 不发布。
- D2. 版本号：首发版本使用 `0.1.0`（已确认）。
- D3. 公开访问：建议在 `packages/editor/package.json` 固化 `publishConfig.access = "public"`，降低忘记 `--access public` 导致发布失败的概率。
- D4. 构建防呆：建议增加 `prepack`（或 `prepublishOnly`）在发布/打包前自动执行 build，避免 `dist/` 过期或缺失。

## Open Questions

### Resolved During Planning

- Q1. 发布为公开包还是私有包？A：公开包（npm public）。
- Q2. 版本号使用多少？A：`0.1.0`。

### Deferred to Implementation

- Q3. npm 账户是否强制 2FA（publish OTP）？若开启，需要将 OTP 作为发布当天的执行条件。
- Q4. `publishConfig` 与 `prepack` 是否当次发布就落地？（推荐当次落地；若追求极简，可延后到下一次发布前。）

## Implementation Units

- [ ] **Unit 1: 发布前置检查（权限/registry/包占用/2FA）**

**Goal:** 确保发布环境满足条件，减少发布当天的不可预期失败（403/404/registry 错误等）。

**Requirements:** R2

**Dependencies:** None

**Files:**
- Read: `packages/editor/package.json`

**Approach:**
- 确认当前 npm 登录用户具备 `@ek-aiot` scope 的发布权限（maintainer/owner）。
- 确认发布 registry 指向 npm 官方 registry（避免因镜像源导致 publish 异常或发布到错误 registry）。
- 确认 npm 上 `@ek-aiot/2d-editor` 的现状：
  - 若从未发布：首次发布需特别注意 public access。
  - 若已发布：确认你是维护者，并确认不存在同版本号冲突。
- 评估是否开启 npm 2FA（发布是否需要 OTP），并把 OTP 流程纳入发布执行条件。

**Test scenarios:**
- Happy path: npm 登录用户可读取并识别该包的发布信息（存在/不存在均可接受）。
- Error path: 若出现权限不足（403），在发布前就能被发现并阻断后续步骤。
- Edge case: 当前环境 registry 不是 npm 官方源时，能在发布前被发现并纠正。

**Verification:**
- 发布前检查结论明确：权限 OK、registry OK、包状态 OK、2FA/OTP 预期明确。

- [ ] **Unit 2: 版本号与发布配置固化（0.1.0 + publish 防呆）**

**Goal:** 将发布必要的版本号与默认公开访问配置固化在包元信息中，降低手误概率。

**Requirements:** R1, R2

**Dependencies:** Unit 1

**Files:**
- Modify: `packages/editor/package.json`

**Approach:**
- 将 `packages/editor/package.json#version` 更新为 `0.1.0`。
- 增加 `publishConfig.access = "public"`（scoped 公共包推荐项）。
- 增加 `prepack`（或 `prepublishOnly`）自动触发 `build`，保证发布前 `dist/` 为最新产物。
- （可选）补齐 npm 页面信息（如 `repository/homepage/bugs`），便于下游定位文档与 issue 入口。

**Test scenarios:**
- Happy path: 打包预览能体现版本号为 `0.1.0`，且发布配置对“公开 scoped 包”友好。
- Edge case: 即使执行发布时忘记额外参数，也不会因为 access 问题失败。

**Verification:**
- `packages/editor/package.json` 中的版本与发布配置与本计划一致，且不会影响现有构建与对外 exports。

- [ ] **Unit 3: 构建与打包产物验证（dist/exports/types/peerDeps）**

**Goal:** 确保发布内容正确：能 import、类型声明齐全、且 peerDependencies 未被错误打包进产物。

**Requirements:** R1, R4, R5

**Dependencies:** Unit 2

**Files:**
- Read: `packages/editor/vite.config.ts`
- Read: `packages/editor/tsconfig.build.json`
- Output: `packages/editor/dist/**`

**Approach:**
- 执行发布前的最小质量闸门：typecheck/lint/format 校验（按仓库约定脚本）。
- 执行 `packages/editor` 的 build，确认 `dist/index.js` 与 `dist/index.d.ts` 等关键产物存在且为最新。
- 使用 npm 的打包预览能力检查最终发布文件集：
  - 应包含：`dist/**`、`package.json`、以及 README（如需要在 npm 页面展示）。
  - 不应包含：源码 `src/**`、`node_modules/**`、playground 相关文件等。
- 核对 external + peerDependencies：
  - `packages/editor/vite.config.ts#build.rollupOptions.external` 包含 `vue/pinia/konva`。
  - `packages/editor/package.json#peerDependencies` 与之保持一致，避免运行时缺依赖/重复打包。
- 核对集成文档（`docs/integration.md`）对 Tailwind 扫描路径的描述与实际发布产物路径一致（以 `dist/**` 为准）。

**Test scenarios:**
- Happy path: `dist/` 中存在可运行的 ESM 入口与 `d.ts` 类型入口；打包预览文件列表符合预期。
- Error path: 若发现类型声明缺失、exports 指向错误文件、或包内容包含多余文件，发布前能被发现并阻断。
- Integration: 产物路径与 `docs/integration.md` 的 Tailwind 扫描路径一致，避免下游“无样式”问题。

**Verification:**
- 发布前产物验证通过：入口、types、文件集、peerDeps/external、文档一致性均 OK。

- [ ] **Unit 4: npm 发布与线上可见性校验（public + latest）**

**Goal:** 完成 `@ek-aiot/2d-editor@0.1.0` 的 npm 发布，并确认线上可安装可查看。

**Requirements:** R1, R2

**Dependencies:** Unit 3

**Files:**
- None (release operation)

**Approach:**
- 从 `packages/editor` 目录执行发布，确保包根正确（避免误发布 workspace 根包）。
- 以 public access 发布 scoped 包（若已固化 `publishConfig.access`，发布命令可以保持最简）。
- 若启用 2FA，按 OTP 流程完成发布。
- 发布后校验：
  - npm view/info 能看到版本为 `0.1.0`。
  - 页面展示 README（如果这是期望行为）。

**Test scenarios:**
- Happy path: npm 上可查询到 `@ek-aiot/2d-editor@0.1.0`。
- Error path: 若出现 “版本已存在（409）” 或权限不足（403），能快速定位原因并回到 Unit 2 调整版本或权限。

**Verification:**
- npm 线上可见版本为 `0.1.0`，并且包可被正常安装。

- [ ] **Unit 5: 下游 Vue3 集成冒烟（安装 + Tailwind + 运行）**

**Goal:** 在一个真实下游 Vue3 项目中验证“安装即用”的体验，并确保 Tailwind 样式链路清晰。

**Requirements:** R3, R5

**Dependencies:** Unit 4

**Files:**
- Read: `docs/integration.md`
- Read: `packages/editor/README.md`

**Approach:**
- 在下游项目安装 `@ek-aiot/2d-editor@0.1.0`，并安装 peerDependencies：`vue/pinia/konva`（版本按下游工程策略选择，但需满足 peer range）。
- 按 `docs/integration.md` 接入最短示例：
  - 注入 Pinia
  - 提供明确宽高容器
  - 渲染 `EditorShell`
- Tailwind 接入验证：
  - 确保 Tailwind 扫描 `node_modules/@ek-aiot/2d-editor/dist/**/*.js`，页面样式正常。
- 运行态基础验证（冒烟即可）：画布渲染、基础交互（如 pan/zoom）、以及 `preview/display` 模式是否可进入。

**Test scenarios:**
- Happy path: 下游项目能安装并渲染 `EditorShell`，且样式正常。
- Edge case: 若不配置 Tailwind 扫描，界面“无样式”可复现，且文档能明确指引修复。
- Integration: `mode="preview"` / `mode="display"` 能正常工作（至少进入页面并渲染）。

**Verification:**
- 下游项目可跑通最短示例，且集成失败点（peerDeps、Tailwind 扫描）均有清晰文档指引。

## System-Wide Impact

- **Exported API surface:** `packages/editor/src/index.ts` 对外导出的能力将成为下游契约；发布前需确认其与 `dist/` 入口一致。
- **Dependency model:** `vue/pinia/konva` 作为 peerDependencies + external 的组合是关键不变量（见 `docs/decisions.md#D4`）。
- **Styling pipeline:** Tailwind 扫描 `dist/**` 是下游成败的关键路径（见 `docs/decisions.md#D5`、`docs/integration.md`）。
- **Bundler compatibility:** ESM-only 可能影响旧打包链路；下游若出现 CJS/ESM 兼容问题，需要在集成指南中明确要求（或提供兼容建议）。

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| 忘记 scoped 公共包需要 public access，导致发布失败 | 在 `packages/editor/package.json` 固化 `publishConfig.access = "public"`；发布前做 Unit 1 检查 |
| 发布环境 registry 指向镜像/私服，导致发布到错误位置或失败 | Unit 1 明确校验并纠正 registry |
| `dist/` 过期或缺失导致发布不可用 | 增加 `prepack/prepublishOnly`，并在 Unit 3 做产物验证 |
| 下游“无样式”或“缺依赖”导致误判包不可用 | 强化 `docs/integration.md` 与 `packages/editor/README.md` 的 Tailwind/peerDeps 说明，并在 Unit 5 冒烟验证 |
| 版本号冲突（已存在同版本） | 发布前查询现有版本；如冲突，回到 Unit 2 调整版本号（遵循 SemVer） |

## Documentation / Operational Notes

- 发布前确保 `docs/integration.md` 与 `packages/editor/README.md` 的安装、peerDependencies、Tailwind 扫描路径描述与实际 `dist/**` 一致。
- 若这是首次公开发布，建议在 npm 页面补齐仓库链接与 issue 入口（`repository/homepage/bugs`），便于下游反馈。

## Sources & References

- `packages/editor/package.json`
- `packages/editor/vite.config.ts`
- `packages/editor/tsconfig.build.json`
- `docs/decisions.md`
- `docs/integration.md`
- `packages/editor/README.md`
