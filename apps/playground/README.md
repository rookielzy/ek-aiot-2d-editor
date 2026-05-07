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

## 说明

- 该应用会渲染 `<EditorShell />`（见 `src/App.vue`）
- Tailwind 已配置扫描 `packages/editor/src/**`（见 `src/styles/tailwind.css`）
