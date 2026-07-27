# 包级测试

本目录覆盖无法归属于单一模块、或者需要验证包级契约的测试。局部实现测试放在各模块自己的
`__tests__` 目录。

## 测试分组

- **公开 API**：`public-api-exports.test.ts` 验证包根导出存在，并限制内部/旧 API 泄漏。
- **文档协议**：`editorDocumentCodec.test.ts` 验证 JSON 解码、规范化、未知字段处理和错误诊断。
- **运行时协议**：`protocolV1*.test.ts`、`requiredBindingKeys.test.ts` 验证消息协议和绑定 key 聚合。
- **连接与数据集**：`connectors-behavior.test.ts`、`runtime-datasets-*.test.ts` 验证轮询、WebSocket、请求构造、映射与冲突。
- **物料和工具**：`builtin-materials.test.ts`、`nodeTypes-render-dom.test.ts` 验证内置目录和纯工具。
- **舞台契约**：`createStage-contract.test.ts`、`stage-exportPng-error-messages.test.ts` 验证公共 handle 和导出错误文案。
- **渲染兼容**：`nodeTypes-render-dom.test.ts` 验证在 jsdom 环境下的节点类型与 DOM 判断。

`test-setup.ts` 提供全套测试的 jsdom/Konva 环境补丁。测试配置会自动加载该文件，新增全局
mock 时应保持可恢复，避免测试之间共享状态。
