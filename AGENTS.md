# Repository Guidelines

## Workspace 结构与模块归属

- `packages/editor-core/`（`@ek-aiot/2d-editor-core`）：框架无关核心单源
  - `src/types/schema.ts`、`src/utils/editorDocumentCodec.ts`、`src/commands/documentValidation.ts`：文档 Schema 与导入校验
  - `src/commands/`、`src/headless/`：可撤销命令与 `HeadlessEditor`
  - `src/createStage.ts`、`src/stage/`：Konva Stage 渲染与画布交互引擎
  - `src/data-sources/`、`src/runtime/`、`src/catalog/`：数据源服务（零内置 `fetch`）与标准 IoT 契约、绑定键收集、绑定目录
- `packages/editor/`（`@ek-aiot/2d-editor`，ESM-only）：Vue 3 + Pinia 壳层（`src/app/EditorShell.vue`、`src/stores/editor.store.ts`、`src/stores/editor/actions/actionContext.ts`）；核心类型与能力薄 re-export 自 `editor-core`
- `packages/editor-react/`（`@ek-aiot/2d-editor-react`）：React 壳层（`src/ReactEditorShell.tsx`、`src/controller/editorController.ts`），与 Vue 壳层保持体验一致（ADR-0069）
- `packages/editor-agent/`、`packages/agent-protocol/`、`packages/uuid/`：Agent 客户端核心、原生 JSON Schema 协议与 UUID 工具
- `apps/playground/`（Vue）、`apps/react-playground/`（React）、`apps/agent-server/`、`scripts/local-data-source-server.mjs`：本地演示与参考服务

## 架构边界与模式守卫

- 文档与 Pinia / Controller state 只存可序列化 JSON；Konva 实例仅存在于 stage/canvas 层
- `HeadlessEditor` 与核心命令与模式无关；只读及非 edit 模式的实时写守卫位于双壳层 `context.edit`（`EditorShell.vue` / `ReactEditorShell.tsx`）与面板 `editable` 边界
- 编辑器 UI 使用 Tailwind class；使用方需引入预构建样式（`@ek-aiot/2d-editor/style.css`）或扫描包源码

## 开发、测试与验证

前置：Node `>= 22.12`、Corepack（`corepack enable`）；完整脚本列表见根 `package.json`。如遇 `Ignored build scripts: esbuild`，执行 `pnpm approve-builds`。

- 全仓已配置 Vitest：单包运行 `pnpm -C <package-dir> test`，全仓运行 `pnpm test`
- 合并与提交前最小验证：受影响包测试、`pnpm typecheck`（跨 10 个 workspace 项目）、`pnpm lint`、`pnpm format:check`；修改 `editor-core` 时必须运行全仓 `pnpm typecheck`，避免下游包与 playground 类型回归
- 重型 `pnpm typecheck` 与全量 `vitest` 建议串行运行，避免 CPU 竞争触发性能用例超时

## 代码风格、提交与文档入口

- TypeScript `strict`；禁止 `any`（ESLint `@typescript-eslint/no-explicit-any` 强制）；`unknown` 仅用于不可信输入解码/校验边界、类型守卫与错误捕获，已知具体类型的变量与返回值写明精确类型
- 格式化规则以 `.prettierrc.json` 为准；组件 `PascalCase.vue`/`PascalCase.tsx`、composable/hook `useXxx.ts`、store `*.store.ts`
- Commit message 使用 Conventional Commits（`feat:`/`fix:`/`refactor(scope):`/`docs:`）
- 文档指针：总入口 `docs/README.md`；维护与约束 `docs/contributing.md`；架构与决策 `docs/architecture.md`、`docs/decisions.md`；文档 Schema `docs/schema.md`；领域术语与 ADR 见 `GLOSSARY.md` 与 `docs/adr/`

## Agent skills

### Issue tracker

Issues and specs are tracked as local Markdown files under `.scratch/`. See
`docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default canonical triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

Uses a single-context layout. See `docs/agents/domain.md`.
