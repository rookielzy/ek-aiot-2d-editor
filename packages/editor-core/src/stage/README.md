# `stage` Konva 舞台

本目录负责编辑器画布的渲染与直接操作体验。Stage 消费宿主提供的文档快照和运行时值，内部维护
Konva 节点与交互预览，但不拥有权威 `EditorDocument`。

## 核心文件

- `nodeRenderer.ts`、`imageCache.ts`：按节点 render type 创建 Konva 图形并缓存图片。
- `transformerController.ts`：节点 resize/rotate 的基线、预览、提交、恢复和销毁。
- `textEditOverlay.ts`：DOM textarea 文字编辑终端协议和 canonical echo 协调。
- `bindingText.ts`：把运行时绑定值投影为展示文本。
- `grid.ts`、`math.ts`、`snapping.ts`：网格、坐标计算和吸附。
- `pipeVertexEdit.ts`：管线顶点编辑的几何辅助。
- `exportPng.ts`：导出画布 PNG，保留文本草稿和选择。
- `types.ts`：舞台尺寸、主题、文案及内部渲染引用。
- [`createStage/`](./createStage/README.md)：`createStage` 的模块化实现。

## 场景与状态

场景按 `gridLayer -> worldLayer -> uiLayer` 分层：网格和节点位于世界坐标，选择框、吸附线和
Transformer 位于 UI 辅助层。`StageHandle` 提供模式、工具、尺寸、画布、节点、选择、绑定值、
主题、视图变换、预览取消、PNG 导出和销毁方法。

交互开始时记录 committed baseline；拖动期间只更新 preview；成功完成后通过 options callback
上报宿主；取消、失焦、模式变化、外部快照冲突或 destroy 时恢复或丢弃预览。宿主同步回来的
canonical snapshot 始终优先。

局部终态测试见 [`__tests__/`](./__tests__/README.md)。
