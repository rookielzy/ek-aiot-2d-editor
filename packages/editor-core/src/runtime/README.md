# `runtime` 运行时绑定工具

本目录提供与文档绑定 key 相关的纯工具函数，不会把实时值持久化回 `EditorDocument`。
实时数据源配置、连接校验、IoT 协议解码与调度服务位于 [`../data-sources/`](../data-sources/)。

## 模块

- `bindingKey.ts`：校验 `deviceId:propertyId` 协议绑定 key 格式。
- `requiredBindingKeys.ts`：从节点数据绑定、视觉规则、管线流动配置与 `dataSources.bindings` 收集必需绑定 key。

绑定 key 的协议格式为 `deviceId:propertyId`；运行时值只允许 `null`、字符串、布尔值和有限数值。
