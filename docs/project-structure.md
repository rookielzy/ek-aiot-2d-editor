# 项目结构说明

## Monorepo 结构

本仓库使用 `pnpm workspace`：

```
.
├─ apps/
│  └─ playground/          # 开发/演示应用（本地联调）
├─ packages/
│  └─ editor/              # 发布包：@ek-aiot/2d-editor（ESM only）
├─ docs/                   # 项目文档（本目录）
├─ research/               # 过程文档：深读/调研记录
├─ plans/                  # 过程文档：方案/计划
├─ README.md               # 仓库入口（命令 + 关键约束 + docs 指针）
└─ 需求文档.md             # MVP 需求说明
```

## 包与职责

### `packages/editor`（发布包）

- 包名：`@ek-aiot/2d-editor`
- 入口：
  - 对外 export：`packages/editor/src/index.ts`
  - 主 UI 装配：`packages/editor/src/app/EditorShell.vue`
- 构建产物：`packages/editor/dist/`
  - `index.js`（ESM）
  - `index.d.ts`（类型声明）
- 依赖策略：
  - `vue/pinia/konva` 为 peerDependencies（不打进包）

### `apps/playground`（演示/联调）

- 目的：本地开发与验证编辑器能力
- 入口：
  - `apps/playground/src/App.vue`：渲染 `<EditorShell />`
  - `apps/playground/src/main.ts`：注入 Pinia
- Tailwind：
  - `apps/playground/src/styles/tailwind.css` 扫描 `packages/editor/src/**` 生成编辑器样式

## 关键代码入口（定位用）

- 对外 API：
  - `packages/editor/src/index.ts`
- UI：
  - `packages/editor/src/app/EditorShell.vue`（布局装配：Toolbar/Material/Canvas/Sidebar）
  - `packages/editor/src/app/components/*`（各面板/组件）
  - `packages/editor/src/app/composables/*`（草稿编辑、全局快捷键）
- Store：
  - `packages/editor/src/stores/editor.store.ts`（Pinia store：state + actions）
  - `packages/editor/src/stores/editor/*`（领域纯函数：normalize/clone/factories 等）
- Canvas Engine（Konva）：
  - `packages/editor/src/canvas/CanvasHost.vue`（桥接：watch store → stage；stage callbacks → store）
  - `packages/editor/src/canvas/createStage.ts`（stage 装配 + 交互 orchestrate）
  - `packages/editor/src/canvas/stage/*`（grid/render/export/text overlay/transformer 等模块）
- 数据：
  - `packages/editor/src/types/schema.ts`（Schema：EditorDocument/NodeInstance/DataBindingItem）
  - `packages/editor/src/utils/editorDocumentCodec.ts`（导入 JSON 强校验）
- 物料：
  - `packages/editor/src/materials/index.ts`（静态物料清单 + assets）
  - `packages/editor/src/materials/dnd.ts`（Drag&Drop payload 协议）

## 常用命令（根目录）

- 开发：`pnpm dev`
- 构建：`pnpm build`
- 质量：`pnpm lint`、`pnpm typecheck`、`pnpm format:check`
