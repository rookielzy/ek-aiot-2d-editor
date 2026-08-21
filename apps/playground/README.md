# playground

本目录是 `@ek-aiot/2d-editor` 的本地联调/演示应用（Vite + Vue + Pinia + Tailwind）。

文档入口：`../../docs/README.md`

## 开发

在仓库根目录执行：

```bash
pnpm dev
```

HTTP 数据源联调时，另起一个终端启动示例服务：

```bash
pnpm dev:http-dataset-server
```

playground 已把 `/api/runtime` 代理到 `http://127.0.0.1:5177`，并向
`EditorShell` 注入了下面这组 `runtimeDatasetVariables`。点击 `Add HTTP dataset` 后，切到
`display` 即可触发轮询；也可以打开“数据源”直接测试请求：

```json
{
  "tenant": "demo",
  "token": "demo-token"
}
```

## 人工拓扑验收

打开右下角 `Playground 控制`，在 `topology fixture` 中选择场景并点击
`Load topology fixture`。装载会切回单实例 edit 模式，并启用包含工艺泵、储罐、双向阀和
显式三通的 `process-topology` runtime materials。

场景包括：泵到储罐的创建/升级基线、三通分支、硬障碍无解、非连通交叉，以及 v1 视觉管道
迁移。编辑器工具栏继续分别提供拓扑连接、视觉管道绘制/编辑、undo/redo、copy/paste/delete；
`connection_route` 右侧面板提供 route mode、途经点和重新布线入口。

## 说明

- 该应用会渲染 `<EditorShell />`（见 `src/App.vue`）
- Tailwind 已配置扫描 `packages/editor/src/**`（见 `src/styles/tailwind.css`）
