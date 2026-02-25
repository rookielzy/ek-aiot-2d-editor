# @ek-aiot/2d-editor

Monorepo（`pnpm workspace`）：

- `packages/editor`：发布包（ESM only）
- `apps/playground`：开发/演示应用（本地联调）

## 开发

```bash
nvm use
corepack enable
pnpm i
pnpm dev
```

如遇 `Ignored build scripts: esbuild`：

```bash
pnpm approve-builds
```

## 质量

```bash
pnpm lint
pnpm format:check
pnpm typecheck
```

## 构建

```bash
pnpm build
```

## 约束

- `packages/editor`：`vue/pinia/konva` 均为 `peerDependencies`
- Pinia store：只存可序列化 JSON；禁止存 Konva 实例
