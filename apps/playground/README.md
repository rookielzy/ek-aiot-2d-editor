# playground

本目录是 `@ek-aiot/2d-editor` 的本地联调/演示应用（Vite + Vue + Pinia + Tailwind）。

文档入口：`../../docs/README.md`

## 开发

在仓库根目录执行：

```bash
pnpm dev
```

HTTP JSON 数据源联调时，另起一个终端启动本地标准 IoT 示例服务：

```bash
pnpm dev:data-source-server
```

playground 已把 `/local-api` 代理到 `http://127.0.0.1:4310`（去除 `/local-api` 前缀），并向
`EditorShell` 注入了基于浏览器 `fetch` 的参考 `dataRequestExecutor`、`dataCredentials`
（`local-bearer` / `local-api-key`）与 `dataAuthRevision`。

在左下角打开 `Playground 控制` 点击 `Add demo data source`，即可写入一条指向 `/local-api`
并配齐 `deviceList`（`/api/devices`）与 `deviceRealtime`（`/api/devices/realtime`）的示例连接；
随后可在左侧“数据源”面板测试接口、在节点右侧“设备绑定”中选择设备，并切到 `display` 查看实时值。
如需测试 `?scenario=auth-required` 的认证暂停与恢复，可在连接中选用宿主凭证或点击
`Bump authRevision`。

## 人工拓扑验收

打开右下角 `Playground 控制`，在 `topology fixture` 中选择场景并点击
`Load topology fixture`。装载会切回单实例 edit 模式，并启用包含工艺泵、储罐、双向阀和
显式三通的 `process-topology` runtime materials。

场景包括：泵到储罐的创建/升级基线、三通分支、硬障碍无解、非连通交叉，以及 v1 视觉管道
迁移。编辑器工具栏继续分别提供拓扑连接、视觉管道绘制/编辑、undo/redo、copy/paste/delete；
`connection_route` 右侧面板提供 route mode、途经点和重新布线入口。

## 实例端口编辑冒烟

Vue playground 向 `EditorShell` 传入包含 `water` 与 `steam` 的宿主端口目录。按下面顺序完成
端口工作流，不需要额外浏览器 E2E 框架：

1. 点击 `Add demo node` 创建无端口矩形，单选后从右侧进入 `Edit Ports`。
2. 点击 `Add`，在矩形内放置草稿，选择角色与介质后确认；选择端口并逐项修改名称、描述、
   X/Y 和方向，逐项 undo/redo。
3. 为另一个矩形补兼容端口并创建拓扑；拖动已连接端口观察合法 route 预览与一次提交。
4. 加载 `硬障碍无解` fixture，拖动已连接端口制造无解预览，确认松手后端口与 route 恢复。
5. 删除 connection route 显式断开，再删除端口；复制已连接子图，确认副本只含内部连接。
6. 导出并重新导入 JSON，确认自定义端口保留、已删除端口不恢复；切到 `display` 确认无写入口。

## 说明

- 该应用会渲染 `<EditorShell />`（见 `src/App.vue`）
- Tailwind 已配置扫描 `packages/editor/src/**`（见 `src/styles/tailwind.css`）
