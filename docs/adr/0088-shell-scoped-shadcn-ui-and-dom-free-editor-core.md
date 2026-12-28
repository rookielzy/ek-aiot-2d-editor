# 壳层作用域 shadcn 原语承载全部动效 UI，核心包保持零原生 UI DOM

`@ek-aiot/2d-editor-core` 的 `src/runtime/` 模块严格保持纯数据、求值、校验与 ViewModel 投影，不构建也不挂载任何原生 UI DOM（如 `document.createElement`、`HTMLDialogElement` 或原生表单节点；纯 Canvas 离屏渲染导出如 `frameExport.ts` 除外）。所有动效配置面板、管理台、调试 Dock、观看控制与物料动效资源界面均由 Vue（`@ek-aiot/2d-editor`，基于 `reka-ui` + `@lucide/vue`）与 React（`@ek-aiot/2d-editor-react`，基于 `@radix-ui/react-*` + `lucide-react`）双壳层基于共享的壳层作用域 shadcn 原语与 `--ek-*` 语义 Token 实现。

## Considered Options

- **在 `editor-core` 中保留命令式原生 DOM 构建器（已放弃）**：早期实现曾在 `editor-core/src/runtime/` 维护 13 个命令式 DOM 挂载器（`motionManagerDialog.ts`、`timeline.ts`、`svgPartEditor.ts` 等），以期在双壳层间复用 UI 代码。实践中该方式绕过了框架响应式、无障碍与焦点管理，硬编码了浅色类名并破坏深浅色与多实例隔离，且原生 `<dialog>`/`<select>` 在宿主全局样式下极易串味，因此彻底移除。

## Consequences

- 新增或调整动效交互界面时，逻辑与状态投影优先沉淀到 `editor-core` 的纯 ViewModel/表单辅助模块，双壳层组件仅负责声明式渲染与命令派发，遵循 [ADR-0069](./0069-vue-and-react-shells-share-one-user-experience.md) 与 [ADR-0085](./0085-shared-motion-engine-and-host-extensions.md)。
- 所有弹层必须经壳层 Portal 挂载在 `.ek-editor` / `.ek-editor-react` 作用域内，以确保仅引入预编译 `style.css` 且无宿主 Tailwind 配置时样式隔离与主题变量完整生效。
