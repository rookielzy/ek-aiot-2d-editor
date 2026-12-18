# react-playground

本目录是 `@ek-aiot/2d-editor-react` 的本地联调/演示应用（Vite + React + Konva）。

文档入口：`../../docs/README.md`

## 开发

在仓库根目录执行：

```bash
pnpm dev:react
```

也可以在本目录执行：

```bash
pnpm dev
```

HTTP JSON 数据源联调时，另起一个终端启动本地标准 IoT 示例服务：

```bash
pnpm dev:data-source-server
```

React playground 已把 `/local-api` 代理到 `http://127.0.0.1:4310`（去除 `/local-api` 前缀），并向
`ReactEditorShell` 注入参考 `dataRequestExecutor`、`dataCredentials`（`local-bearer` / `local-api-key`）
与 `dataAuthRevision`。

默认 v5 样例已连接 `/local-api`。启动 `pnpm dev:data-source-server` 后选中循环泵，勾选压力并拖动测点。管道用 Pump 1 的运行状态控制方向，用温度数值演示速度映射。切换到 `display` 可看实时更新。

## 说明

- 该应用会渲染 `<ReactEditorShell />`（见 `src/App.tsx`）
- Vite alias 直接指向 `packages/editor-react/src/index.ts`、`packages/editor-react/style.css` 和 `packages/editor-core/src/index.ts`
- 该应用用于验证 React 壳层，不依赖 `vue`、`pinia` 或 `@ek-aiot/2d-editor`
- 默认 `pnpm dev` 仍启动 Vue playground；React playground 需要显式使用 `pnpm dev:react`

## 手动冒烟清单

1. 首屏可见 toolbar、物料面板、canvas、右侧栏。
2. 选择默认无端口矩形，进入 `Edit Ports`，放置草稿并补全角色与 `water/steam` 介质后确认。
3. 选择端口并逐项修改名称、描述、X/Y 和方向，逐项 undo/redo；为第二个对象补端口并创建拓扑。
4. 拖动已连接端口观察合法 route 预览与一次提交；制造无解预览并确认恢复 canonical 状态。
5. 删除 connection route 显式断开，再删除端口；复制已连接子图，确认只复制内部拓扑。
6. 导出并重新导入 JSON，确认自定义端口保留、已删除端口不恢复。
7. 切换 `display + auto`，确认布局解析为 `canvas-only`、运行态值显示且无端口写入口。
8. 确认 display 下测点和管道实时刷新，关闭服务后可勾选 bindingValues 测试宿主备用值。
9. 切换 `append / replace` 和 material preset，确认物料列表和自定义 SVG 节点可用。
10. 选择管道节点，修改线宽、虚线、箭头、流动配置，并导出 PNG。
