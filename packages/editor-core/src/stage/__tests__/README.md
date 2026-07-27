# `stage` 单元测试

本目录覆盖独立于总装配器的舞台终态组件：

- `transformerController.test.ts`：transform 基线、归一化、同步回声、restore/discard、异常和销毁。
- `textEditOverlay.test.ts`：Enter、Ctrl+Enter、Escape、blur、无变化、回声冲突和 teardown 顺序。
- `exportPng-text-terminal.test.ts`：导出前文字编辑终态、同步 destroy、异步 canvas 编码成功/失败。

这些测试重点验证终态只有一次、旧回调不会污染新生命周期，以及异常后仍能完成清理。
`createStage` 的跨子系统预览协议测试位于 [`../createStage/__tests__/`](../createStage/__tests__/README.md)。
