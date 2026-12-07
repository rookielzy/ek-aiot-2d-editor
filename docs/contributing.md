# 维护指南（Contributing）

## 开发环境

- Node：`>= 22.12`（见根 `package.json#engines`）
- 包管理：`pnpm`（见根 `package.json#packageManager`）

## 常用命令（根目录）

```bash
pnpm dev
pnpm test
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
```

如遇 `Ignored build scripts: esbuild`：

```bash
pnpm approve-builds
```

## 代码结构（定位入口）

- 核心单源（`@ek-aiot/2d-editor-core`）：
  - Schema：`packages/editor-core/src/types/schema.ts`
  - Codec 与校验：`packages/editor-core/src/utils/editorDocumentCodec.ts`、`packages/editor-core/src/commands/documentValidation.ts`
  - Commands 与 Headless：`packages/editor-core/src/commands/**`、`packages/editor-core/src/headless/**`
  - Canvas Engine（Konva）：`packages/editor-core/src/createStage.ts`、`packages/editor-core/src/stage/**`
  - Materials：`packages/editor-core/src/materials/**`
- Vue 壳层（`@ek-aiot/2d-editor`）：`packages/editor/src/app/**`、`packages/editor/src/stores/**`
- React 壳层（`@ek-aiot/2d-editor-react`）：`packages/editor-react/src/**`

## 关键约束（不要破）

- TypeScript：strict；禁止 `any`（ESLint `@typescript-eslint/no-explicit-any` 强制）；`unknown` 仅用于不可信输入解码/校验边界、类型守卫与错误捕获，已知具体类型的变量与返回值写明精确类型
- Store：只存可序列化 JSON；禁止存 Konva 实例
- 包：ESM only；`vue/pinia/konva`（Vue 包）与 `react/react-dom/konva`（React 包）作为 peerDependencies
