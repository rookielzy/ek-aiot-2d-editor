# 项目结构说明

## Monorepo 结构

本仓库使用 `pnpm workspace`：

```
.
├─ apps/
│  ├─ playground/          # Vue shell 开发/演示应用（默认 pnpm dev）
│  └─ react-playground/    # React shell 开发/演示应用（pnpm dev:react）
├─ packages/
│  ├─ editor/              # 发布包：@ek-aiot/2d-editor（Vue 壳层，ESM only）
│  ├─ editor-react/        # 发布包：@ek-aiot/2d-editor-react（React 壳层，ESM only）
│  ├─ editor-core/         # 发布包：@ek-aiot/2d-editor-core（引擎层，ESM only）
│  ├─ editor-pdf/          # 发布包：@ek-aiot/2d-editor-pdf（可选 PDF 底图渲染包）
│  ├─ editor-agent/        # 发布包：@ek-aiot/2d-editor-agent（Agent 客户端核心）
│  └─ agent-protocol/      # 发布包：@ek-aiot/agent-protocol（Agent 原生 JSON Schema 协议）
├─ scripts/
│  └─ local-data-source-server.mjs # 标准 IoT HTTP JSON 本地模拟服务（pnpm dev:data-source-server）
├─ docs/                   # 项目文档（本目录）
│  └─ examples/react-core/ # React core-only 文档片段源（可类型检查）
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

### `packages/editor-core`（发布包）

- 包名：`@ek-aiot/2d-editor-core`
- 入口：
  - 对外 export：`packages/editor-core/src/index.ts`
  - stage 入口：`packages/editor-core/src/createStage.ts`
- 构建产物：`packages/editor-core/dist/`
  - `index.js`（ESM）
  - `index.d.ts`（类型声明）
- 依赖策略：
  - `konva` 为 peerDependency（不引入 Vue/Pinia）

### `packages/editor-react`（发布包）

- 包名：`@ek-aiot/2d-editor-react`
- 入口：
  - 对外 export：`packages/editor-react/src/index.ts`
  - 主 UI 装配：`packages/editor-react/src/ReactEditorShell.tsx`
  - 样式出口：`packages/editor-react/style.css`
- 构建产物：`packages/editor-react/dist/`
  - `index.js`（ESM）
  - `index.d.ts`（类型声明）
  - `style.css`
- 依赖策略：
  - `react/react-dom/konva` 为 peerDependencies
  - `@ek-aiot/2d-editor-core` 为 dependency

### `apps/playground`（Vue 演示/联调）

- 目的：本地开发与验证编辑器能力
- 入口：
  - `apps/playground/src/App.vue`：渲染 `<EditorShell />`
  - `apps/playground/src/main.ts`：注入 Pinia
- Tailwind：
  - `apps/playground/src/styles/tailwind.css` 扫描 `packages/editor/src/**` 生成编辑器样式

### `apps/react-playground`（React 演示/联调）

- 目的：本地开发与验证 React 壳层能力
- 入口：
  - `apps/react-playground/src/App.tsx`：渲染 `<ReactEditorShell />`
  - `apps/react-playground/src/main.tsx`：React root bootstrap
- 样式：
  - `apps/react-playground/src/style.css` 引入 `@ek-aiot/2d-editor-react/style.css`
  - Vite alias 指向 `packages/editor-react/style.css`，不需要先构建 `dist`

## 关键代码入口（定位用）

- 对外 API：
  - `packages/editor-core/src/index.ts`（core exports：stage/types/runtime/utils）
  - `packages/editor/src/index.ts`
  - `packages/editor-react/src/index.ts`
- UI：
  - `packages/editor/src/app/EditorShell.vue`（布局装配：Toolbar/Material/Canvas/Sidebar）
  - `packages/editor-react/src/ReactEditorShell.tsx`（React 布局装配：Toolbar/Material/Canvas/Sidebar）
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
  - `packages/editor-core/src/types/schema.ts`（core Schema）
  - `packages/editor-core/src/utils/editorDocumentCodec.ts`（core JSON 强校验 parse）
  - `packages/editor/src/types/schema.ts`（Schema：EditorDocument/NodeInstance/DataBindingItem）
  - `packages/editor/src/utils/editorDocumentCodec.ts`（导入 JSON 强校验）
- 物料：
  - `packages/editor-core/src/materials/builtin.ts`（Vue/React 共用的默认物料清单 + assets）
  - `packages/editor/src/materials/index.ts`、`packages/editor-react/src/materials/index.ts`（本地化适配）
  - `packages/editor/src/materials/dnd.ts`（Drag&Drop payload 协议）

- 数据源与运行时：
  - `packages/editor-core/src/data-sources/*`（核心数据源服务 `CoreDataService`、请求校验、标准 IoT 设备响应校验、剪贴板/引用分析与 2D 运行态桥接）
  - `packages/editor-core/src/commands/dataSourceCommands.ts`（数据源连接、标准接口与节点设备绑定可撤销命令）
  - `packages/editor-core/src/runtime/*`（绑定键校验、`collectRequiredBindingKeys`）

## 常用命令（根目录）

- 开发：`pnpm dev`
- React playground：`pnpm dev:react`
- 本地标准 IoT 数据源服务：`pnpm dev:data-source-server`
- 构建：`pnpm build`
- 质量：`pnpm lint`、`pnpm typecheck`、`pnpm format:check`
