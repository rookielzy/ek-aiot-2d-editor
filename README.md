# @ek-aiot/2d-editor

2D 编辑器（Vue 3 + Pinia + Konva）。拖拽入画 → 属性编辑（含设备绑定/测点挂载）→ JSON 导入导出 → PNG 导出。

文档入口：`docs/README.md`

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
- 编辑器 UI 使用 Tailwind class；本包不产出 CSS，样式由使用方生成（见 `docs/integration.md`）
