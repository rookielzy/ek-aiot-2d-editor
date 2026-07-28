# Repository Guidelines

（仓库贡献指南）

## 项目结构与模块组织

- `packages/editor/`：发布包 `@ek-aiot/2d-editor`（ESM-only）；源码在 `packages/editor/src/`
  - `app/`：UI 壳层/面板/components/composables
  - `canvas/`：Konva canvas engine（stage/host/交互）
  - `stores/`：Pinia stores 与 actions
  - `runtime/`：`bindingValues` 协议 + connectors（`runtime/connectors/*`）
  - `types/`：Schema/Runtime/UI/Interaction 类型
- `apps/playground/`：本地联调/演示应用（Vite）；开发入口
- `docs/`：文档入口 `docs/README.md`；集成细节见 `docs/integration.md`
- 资源：`packages/editor/src/materials/assets/`、各包 `public/`

## 构建、测试与本地开发命令

前置：Node `>=22`；Corepack：`corepack enable`。

- `pnpm i`：安装 workspace 依赖
- `pnpm dev`：启动 playground（脚本指向 `apps/playground`）
- `pnpm build`：递归构建（`pnpm -r build`）
- `pnpm typecheck`：`vue-tsc -b`
- `pnpm lint`：ESLint 扫描全仓库（flat config）
- `pnpm format` / `pnpm format:check`：Prettier 写入/校验

如遇 `Ignored build scripts: esbuild`，执行 `pnpm approve-builds`。

## 代码风格与命名规范

- TypeScript `strict`；禁止 `any`（`@typescript-eslint/no-explicit-any`）
- 格式化以 Prettier 为准：分号、双引号、`trailingComma: all`、`printWidth=100`
- 命名建议：组件 `PascalCase.vue`；composable `useXxx.ts`；store `*.store.ts`

## 测试指南

当前未配置 Vitest/Jest/Playwright/Cypress。提交前最小验证：

- `pnpm typecheck`、`pnpm lint`、`pnpm format:check`
- `pnpm dev`（playground 冒烟，覆盖 UI/交互主链路）

## Commit 与 Pull Request

- Commit message：Conventional Commits（`feat:`/`fix:`/`refactor(scope):`/`docs:`）
- PR：说明变更点；关联 issue/PRD（如 `prd/`）；UI 变更附截图/GIF
- 合并前确保通过：`pnpm lint`、`pnpm format:check`、`pnpm typecheck`

## 架构与集成提示

- Pinia state 只存可序列化 JSON；Konva 实例仅存在于 canvas 层
- 编辑器 UI 使用 Tailwind class；本包不产出 CSS；使用方需扫描 `packages/editor/src/**`

## Agent skills

### Issue tracker

Issues are tracked as local Markdown under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the five default canonical triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

Use the single-context domain documentation layout. See `docs/agents/domain.md`.
