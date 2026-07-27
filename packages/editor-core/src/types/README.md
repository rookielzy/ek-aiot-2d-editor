# `types` 共享协议

本目录定义 editor-core 各层共同使用的可序列化数据协议，不包含运行时行为。

- `schema.ts`：`EditorDocument`、`CanvasConfig`、`NodeInstance`、物料、数据绑定、运行时视觉规则、管线和 HTTP 数据集。
- `interaction.ts`：编辑模式、编辑工具、布局和吸附配置。
- `runtime.ts`：`BindingRuntimeValue` 与 `BindingValues`。

## 设计约束

- 文档和会话可持久字段必须保持 JSON 可序列化，不得加入 Konva、DOM、函数或框架实例。
- `schema.ts` 是持久化兼容边界；增加字段时需要同步文档解码/规范化、命令克隆逻辑和测试。
- 运行时绑定值只允许 `null`、字符串、布尔值和有限数值。
- UI 面板专属状态不属于本目录，应留在上层 editor 包。
