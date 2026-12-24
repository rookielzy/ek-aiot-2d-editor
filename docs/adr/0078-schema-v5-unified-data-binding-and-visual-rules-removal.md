# Schema v5 统一设备、测点与管道绑定，移除运行态视觉规则

> 后续的[动效规则设计（ADR-0079）](./0079-motion-rules-and-host-alarm-ownership.md)调整了运行态外观与告警显示的职责边界。本文仍描述 Schema v5 的实际行为及迁移规则。

本决策取代 ADR-0071 的独立绑定目录，沿用并扩展 ADR-0077 的标准 IoT 接口与宿主执行器。两套壳层遵循 ADR-0069。

## 背景

同一台设备曾经可以来自宿主目录、已观测到的值或手填 ID。实时值只能说明某次收到了数据，无法表示完整设备清单。相同设备 ID 还可能出现在多条连接中，旧管道字符串无法确定归属。继续维护多套选择入口会让换绑、删除连接和复制节点产生歧义。

## 决策

- 设备来自连接的 `deviceList`。组件只在 `dataSources.bindings[nodeId]` 保存设备归属。移除 `BindingCatalog`、`ObservedBindingIndex`、手填 ID 入口和 `businessData.deviceInfo`。宿主保留 `bindingValues` 与 `collectRequiredBindingKeys(doc)`，推送值不产生候选设备。
- 「数据」页按需读取 `deviceRealtime`。运行状态及每个数据项对应一个复选框，同一组件每项只挂一个测点。新增时错开位置，直接拖拽修改相对坐标。换绑按字段键保留测点，缺项提示修复。解除绑定与清空测点共用一次撤销。设备角标和选中框只在编辑时显示。
- 管道在 `geometryData.flowBinding` 与 `flowSpeedBinding` 中分别保存 `{ connectionId, deviceId, propertyId }`。方向按原始值匹配正反向，速度只接受有限数值。连接删除保护、复制重映射和按需订阅覆盖这两处引用，运行时按管道隔离。
- 移除 `runtimeStyle`、颜色映射、弱化规则和告警效果，包括写命令、Agent 查询投影、渲染层与闪烁定时器。节点外观取自静态样式。需要业务告警的宿主应在自己的界面呈现。

## 兼容性与升级

`EditorSchemaVersion = 5`。导入 v1–v4 时静默迁移，导出只写 v5。v1 补空拓扑，v3 起保留底图，v1–v3 初始化空数据源。v4 保留有效连接、节点设备绑定及其测点、格式和位置。忽略历史视觉规则和旧设备信息，清空没有设备归属的旧测点。旧 `flowBindingKey` 和 `flowSpeedBindingKey` 缺少连接身份，迁移时舍弃，保留动画开关、正反向值和速度设置。

旧版读者会以 `unsupported-schema` 拒绝 v5。先升级读取端，备份旧文档再保存。需要恢复旧手填关系或管道控制时，请在「数据」页重新选择设备与数据项。自动猜测连接可能把另一套系统的读数显示在当前图纸上。
