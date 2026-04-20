# @ek-aiot/2d-editor

2D 编辑器（Vue 3 + Pinia + Konva）。拖拽入画 → 属性编辑（含设备绑定/测点挂载）→ JSON 导入导出 → PNG 导出。

完整文档与集成说明：`docs/README.md`

## 运行时能力

- `EditorShell` 当前支持：
  - `mode / layout / hotkeys / bindingValues / storeId`
  - `theme / locale / messages / materials / materialMergeStrategy`
- V5 产品通用化能力：
  - `theme`：`light | dark | system`
  - `locale`：`zh-CN | en-US`
  - `messages`：局部文案覆写
  - `materials`：宿主物料注入
  - `materialMergeStrategy`：`append | replace`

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
- `mode / layout / hotkeys / bindingValues / storeId / theme / locale / messages / materials / materialMergeStrategy` 都是宿主运行态输入；不进入 `EditorDocument`
- 编辑器 UI 使用 Tailwind class；你可以选择：引入预构建样式 `@ek-aiot/2d-editor/style.css`，或使用 Tailwind 扫描生成样式（见 `docs/integration.md`）
