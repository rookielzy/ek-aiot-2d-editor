# `headless` 无 UI 编辑器

本目录把 `CommandManager`、瞬态会话状态和输入动作组合成稳定的 `HeadlessEditor` 门面，供任意
框架或宿主应用接入。它不依赖 Konva，也不渲染 DOM。

## 核心模块

- `editor.ts`：创建 facade，协调文档命令、selection hint、撤销/重做、订阅和文档导出。
- `state.ts`、`sessionInternals.ts`：会话默认值、规范化、冻结快照和 identity 缓存。
- `selection.ts`：选择去重、按当前文档过滤，以及工具切换时的选择协调。
- `materials.ts`、`snapping.ts`：物料目录和吸附配置的会话 mutation。
- `clipboard.ts`：隔离复制选区内部拓扑子图并生成粘贴输入。
- `selectors.ts`：从文档历史与会话状态派生 `canUndo`、`canPaste` 等能力。
- `hotkeys.ts`：快捷键解析、guard、action dispatch 和 window listener 生命周期。
- `index.ts`：headless 子模块公开入口。

## 状态模型

`HeadlessEditorSnapshot` 同时给出：

- `document` 与 `documentRevision`：来自 `CommandManager` 的持久编辑状态。
- `session`：selection、active tool、snapping、materials、clipboard 等瞬态状态。
- `capabilities`：根据当前快照派生的动作可用性。
- `revision`：文档或会话任一部分变化时递增的 facade revision。

所有快照均为深冻结值；`exportDocument()` 返回隔离副本。值相同的会话 mutation 应返回 no-op，
不触发无意义通知。

## 与 Stage 的边界

Stage 的完成回调应转换成 command 并交给 `editor.execute()`；preview 回调只更新舞台临时画面，
不进入 headless 快照。宿主负责把新的 committed snapshot 同步回 Stage。

快捷键 controller 不负责同一 window 上多个编辑器实例的仲裁；多实例宿主必须自行决定哪个实例
处于激活状态。测试说明见 [`__tests__/`](./__tests__/README.md)。
