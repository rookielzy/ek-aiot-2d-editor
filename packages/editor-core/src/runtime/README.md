# `runtime` 运行时数据

本目录负责把外部实时数据转换成 `BindingValues`。它定义传输协议、连接器和 HTTP 数据集能力，
但不会把值持久化回 `EditorDocument`。

## 根模块

- `protocolV1.ts`：解析服务端 `snapshot`、`patch`、`error` 消息并归约绑定值。
- `protocolV1Client.ts`：序列化 `subscribe` / `unsubscribe` 客户端消息。
- `requiredBindingKeys.ts`：从节点数据绑定、视觉规则和管线流动配置收集必需 key。

绑定 key 的协议格式为 `deviceId:propertyId`；运行时值只允许 `null`、字符串、布尔值和有限数值。

## 子目录

- [`connectors/`](./connectors/README.md)：单一 binding endpoint 的 HTTP 轮询和 WebSocket 生命周期。
- [`datasets/`](./datasets/README.md)：文档中多个 HTTP 数据集的请求模板、响应映射和聚合。

协议错误、网络错误和映射错误应通过结构化回调交给宿主处理。runtime 只维护内存中的当前值，
不拥有通知 UI 的展示策略。
