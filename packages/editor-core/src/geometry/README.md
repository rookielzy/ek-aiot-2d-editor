# `geometry` 确定性领域几何

本目录提供不依赖 Konva、框架或模型的纯几何能力：

- `ports.ts`：按节点左上角局部原点执行 scale、rotation、translation，解析端口世界坐标和节点世界包围盒；
- `layout.ts`：`layered-grid-v1`，按稳定 node ID、语义方向/区域/间距 preset 布局，并把非目标节点视为障碍；
- `routing.ts`：`orthogonal-visibility-v1`，在固定 envelope 和 visited budget 内生成精确端点、无冗余共线点的正交路径；
- `semanticRouting.ts`：校验端口存在性、方向、介质和占用，再调用正交路由器。

纯函数失败使用稳定 code，例如 `LAYOUT_NOT_FOUND`、`ROUTE_NOT_FOUND`、`PORT_NOT_FOUND` 和
`PORT_ALREADY_CONNECTED`。Command executor 仍遵守 `CommandManager` 的通用错误遮蔽契约。

空间领域 Command 会先在独立节点数组中完成布局或视觉变更，再重路由全部语义管道；只有全部
成功才把结果赋给 document draft。没有 `connectionData` 的自由管道不参与自动重路由。
