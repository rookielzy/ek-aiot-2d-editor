# `stage/createStage` 舞台子系统

本目录把 `createStage.ts` 的复杂职责拆成可独立组合的子系统。它们共享 node id 映射、场景引用
和生命周期 generation，由根装配器决定创建与销毁顺序。

## 子系统地图

| 模块                                                   | 职责                                                                         |
| ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `scene.ts`                                             | 创建 Stage、grid/world/ui layers、world group、选择框、guides 和 Transformer |
| `viewTransform.ts`                                     | 缩放、平移、坐标转换、reset 和 fit-to-canvas                                 |
| `input.ts`、`inputPointerMove.ts`                      | 指针/键盘输入、框选、拖拽、平移和取消终态                                    |
| `modeTool.ts`                                          | edit/preview/display 与各独立画布工具的切换                                  |
| `selection.ts`                                         | 稳定选择集合、Transformer 目标和 selection preview                           |
| `nodeTree.ts`、`nodeRefresh.ts`、`nodeRenderUpdate.ts` | 节点增删、快照刷新、渲染属性更新与预览冲突处理                               |
| `nodeTheme.ts`、`stageUi.ts`                           | 节点状态和舞台辅助 UI 的主题/文案更新                                        |
| `materialResolver.ts`                                  | 解析节点对应物料及缺失状态                                                   |
| `pipeDraft.ts`、`pipeSnap.ts`、`pipeAnchors.ts`        | 自由/正交管线绘制、端点吸附和锚点                                            |
| `topologyConnectionDraft.ts`                           | 拓扑连接端口命中、候选状态、路径预览和稳定 ID 提交载荷                       |
| `pipeEdit*.ts`                                         | 管线顶点拖拽、双击、preview、commit 和 restore                               |
| `runtimeDisplay.ts`、`runtimeVisualRules.ts`           | DISPLAY 模式视觉规则、blink 和管线流动动画                                   |
| `snapGuides.ts`                                        | 节点拖动时的吸附线                                                           |
| `constants.ts`、`helpers.ts`、`publicTypes.ts`         | 常量、共享辅助和 `StageHandle` 公共类型                                      |

## 生命周期规则

- 任何影响坐标或交互语义的外部更新，都先结束或恢复当前 preview。
- 完成回调可触发宿主同步回声，内部处理必须防止重入和过期 generation 回调。
- `destroy()` 先使旧生命周期失效，再结束文字/空间预览、移除监听、停止动画并销毁 Stage。
- 子模块是内部实现；包使用者只通过根 `createStage` 与 `StageHandle` 接入。

协议测试见 [`__tests__/`](./__tests__/README.md)。
