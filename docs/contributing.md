# 维护指南（Contributing）

## 开发环境

- Node：`>= 22.12`（见根 `package.json#engines`）
- 包管理：`pnpm`（见根 `package.json#packageManager`）

## 常用命令（根目录）

```bash
pnpm dev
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

- UI：`packages/editor/src/app/**`
- Store：`packages/editor/src/stores/**`
- Canvas Engine（Konva）：`packages/editor/src/canvas/**`
- Codec：`packages/editor/src/utils/editorDocumentCodec.ts`
- Materials：`packages/editor/src/materials/**`
- Schema：`packages/editor/src/types/schema.ts`

## 关键约束（不要破）

- TypeScript：strict；禁止 `any/unknown`
- Store：只存可序列化 JSON；禁止存 Konva 实例
- 包：ESM only；`vue/pinia/konva` 作为 peerDependencies
