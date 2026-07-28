# `commands` 文档命令系统

本目录拥有 `EditorDocument` 的权威变更路径。所有命令都在 JSON draft 上同步执行，经规范化、
Schema 校验和相等性判断后，才原子提交为新快照。

## 核心流程

```text
command factory
  -> 冻结 intent 并签发 descriptor
  -> CommandManager.execute
  -> clone draft / execute / normalize / validate
  -> changed | no-op | failed
  -> history + revision + document event + snapshot event
```

- `types.ts`：命令 descriptor、执行结果、失败原因、selection hint 和变更事件契约。
- `commandIssuer.ts`：使用私有 registry 签发命令；外部伪造 descriptor 无法执行。
- `commandManager.ts`：执行、防重入、快照、订阅、撤销/重做、重置和监听器错误隔离。
- `history.ts`：历史 ledger；最多 50 条，相同 merge 标识可在 800ms 窗口内合并。
- `documentValue.ts`、`documentValidation.ts`、`documentOperations.ts`：JSON 隔离、Schema 解码、克隆、规范化和比较。
- `contentCommandSupport.ts`、`spatialCommandSupport.ts`：内容命令和空间命令的共用投影/解析逻辑。

## Command 数量与统计口径

当前 `commands/index.ts` 公开 **49 个内置 Command factory**，分布在 10 个功能域。这些
factory 一共可能产生 **50 个唯一 `command.type`**。

| 功能域                | Factory 数 | 唯一 type 数 |
| --------------------- | ---------: | -----------: |
| Canvas 画布           |          8 |            8 |
| Node 节点内容         |          4 |            4 |
| Data Binding 数据绑定 |          7 |            7 |
| Runtime Visual Rule   |          3 |            3 |
| Runtime HTTP Dataset  |          6 |            6 |
| Document 文档         |          1 |            1 |
| Geometry 节点空间操作 |         10 |            9 |
| Pipe 管线             |          5 |            5 |
| Layer 图层            |          3 |            5 |
| Clipboard 剪贴板      |          2 |            2 |
| **合计**              |     **49** |       **50** |

Factory 数和 type 数不同有两个原因：

- `createSetNodeVisibleCommand` 和 `createSetNodesVisibleCommand` 是两个调用入口，但共用
  `node.visual.set-visible`。
- `createReorderNodeLayersCommand` 和 `createStepNodeLayersCommand` 会根据 `kind` 分别产生
  两种 type，所以 2 个 factory 对应 4 个 type。

`CommandManager` 本身不维护 `command.type` 白名单，因此从通用执行器角度看，它支持的命令
数量没有硬编码上限。不过，它只执行由 editor-core 私有 `commandIssuer` 签发的 descriptor，
外部伪造 `{ type: "..." }` 会返回 `invalid-command`。上述 49 个 factory 是当前包公开且可用的
内置 Command 目录。

`undo()`、`redo()`、`resetDocument()` 和 `breakMerge()` 是 Manager 操作，不计入 49 个
Command；整份文档替换通过 `createReplaceDocumentCommand` 计为一个 Command。

## 完整 Command 清单

### Canvas：8 个

| Factory                                 | `command.type`                 | 功能                       |
| --------------------------------------- | ------------------------------ | -------------------------- |
| `createSetCanvasSizeModeCommand`        | `canvas.set-size-mode`         | 设置画布适配或固定尺寸模式 |
| `createSetCanvasFixedSizeCommand`       | `canvas.set-fixed-size`        | 设置固定画布宽高           |
| `createSetCanvasBackgroundColorCommand` | `canvas.set-background`        | 设置画布背景色             |
| `createSetGridEnabledCommand`           | `canvas.set-grid-enabled`      | 启用或禁用网格             |
| `createSetGridSizeCommand`              | `canvas.set-grid-size`         | 设置网格间距               |
| `createSetGridColorCommand`             | `canvas.set-grid-color`        | 设置网格颜色               |
| `createSetGridOpacityCommand`           | `canvas.set-grid-opacity`      | 设置网格透明度             |
| `createSetGridStrokeWidthCommand`       | `canvas.set-grid-stroke-width` | 设置网格线宽               |

### Node：4 个

| Factory                            | `command.type`           | 功能                              |
| ---------------------------------- | ------------------------ | --------------------------------- |
| `createAddNodeFromMaterialCommand` | `node.add-from-material` | 根据物料创建节点，并返回新节点 ID |
| `createSetNodeNameCommand`         | `node.set-name`          | 更新任意节点名称                  |
| `createSetNodeTextCommand`         | `node.set-text`          | 更新文本节点内容                  |
| `createSetNodeDeviceInfoCommand`   | `node.set-device-info`   | 更新节点设备信息                  |

### Data Binding：7 个

| Factory                                      | `command.type`                 | 功能                                |
| -------------------------------------------- | ------------------------------ | ----------------------------------- |
| `createAddNodeDataBindingCommand`            | `node.binding.add`             | 新增节点数据绑定，并返回 binding ID |
| `createUpdateNodeDataBindingCommand`         | `node.binding.update`          | 替换指定数据绑定                    |
| `createRemoveNodeDataBindingCommand`         | `node.binding.remove`          | 删除指定数据绑定                    |
| `createUpsertNodeDataBindingCommand`         | `node.binding.upsert`          | 按稳定 ID 新增或替换已解析绑定      |
| `createUpsertNodePendingDataBindingCommand`  | `node.binding.pending-upsert`  | 按稳定 ID 新增或替换待绑定项        |
| `createRemoveNodePendingDataBindingCommand`  | `node.binding.pending-remove`  | 删除待绑定项                        |
| `createResolveNodePendingDataBindingCommand` | `node.binding.pending-resolve` | 原子移除待绑定项并写入已解析绑定    |

### Runtime Visual Rule：3 个

| Factory                             | `command.type`            | 功能                               |
| ----------------------------------- | ------------------------- | ---------------------------------- |
| `createAddNodeVisualRuleCommand`    | `node.visual-rule.add`    | 新增运行时视觉规则，并返回 rule ID |
| `createUpdateNodeVisualRuleCommand` | `node.visual-rule.update` | 替换指定视觉规则                   |
| `createRemoveNodeVisualRuleCommand` | `node.visual-rule.remove` | 删除指定视觉规则                   |

### Runtime HTTP Dataset：6 个

| Factory                                     | `command.type`                | 功能                          |
| ------------------------------------------- | ----------------------------- | ----------------------------- |
| `createAddRuntimeHttpDatasetCommand`        | `runtime-dataset.add`         | 新增数据集，并返回 dataset ID |
| `createUpdateRuntimeHttpDatasetCommand`     | `runtime-dataset.update`      | 替换数据集配置                |
| `createDuplicateRuntimeHttpDatasetCommand`  | `runtime-dataset.duplicate`   | 复制数据集，并返回副本 ID     |
| `createRemoveRuntimeHttpDatasetCommand`     | `runtime-dataset.remove`      | 删除数据集                    |
| `createSetRuntimeHttpDatasetEnabledCommand` | `runtime-dataset.set-enabled` | 启用或禁用数据集              |
| `createReorderRuntimeHttpDatasetCommand`    | `runtime-dataset.reorder`     | 调整数据集顺序                |

### Document：1 个

| Factory                        | `command.type`     | 功能                     |
| ------------------------------ | ------------------ | ------------------------ |
| `createReplaceDocumentCommand` | `document.replace` | 通过命令历史替换整份文档 |

### Geometry：10 个 factory、9 个 type

| Factory                             | `command.type`             | 功能                               |
| ----------------------------------- | -------------------------- | ---------------------------------- |
| `createMoveNodesCommand`            | `node.visual.move`         | 更新节点位置                       |
| `createTransformNodesCommand`       | `node.visual.transform`    | 更新位置、尺寸、旋转和缩放         |
| `createPatchNodesAppearanceCommand` | `node.visual.appearance`   | 更新透明度、填充和描边             |
| `createSetNodeVisibleCommand`       | `node.visual.set-visible`  | 设置单个节点显隐                   |
| `createSetNodesVisibleCommand`      | `node.visual.set-visible`  | 批量设置节点显隐                   |
| `createNudgeNodesCommand`           | `node.visual.nudge`        | 按增量微移一组节点                 |
| `createAlignNodesCommand`           | `node.geometry.align`      | 按边缘或中心对齐节点               |
| `createDistributeNodesCommand`      | `node.geometry.distribute` | 水平或垂直等距分布节点             |
| `createMatchNodeSizesCommand`       | `node.geometry.match-size` | 匹配宽度、高度或完整尺寸           |
| `createLayoutNodesCommand`          | `node.geometry.layout`     | 使用语义 preset 确定性布局并重路由 |

### Pipe：5 个

| Factory                           | `command.type`         | 功能                             |
| --------------------------------- | ---------------------- | -------------------------------- |
| `createAddPipeCommand`            | `pipe.add`             | 创建管线，并返回 pipe ID         |
| `createUpdatePipeGeometryCommand` | `pipe.update-geometry` | 更新管线世界坐标点               |
| `createUpdatePipeStyleCommand`    | `pipe.update-style`    | 更新管线视觉和流动样式           |
| `createConnectPortsCommand`       | `pipe.connect`         | 校验端口并原子创建语义管道与几何 |
| `createDisconnectPortsCommand`    | `pipe.disconnect`      | 按端点删除匹配的语义管段         |

### Layer：3 个 factory、5 个 type

| Factory                                           | `command.type`        | 功能                    |
| ------------------------------------------------- | --------------------- | ----------------------- |
| `createPatchNodeLayersCommand`                    | `node.layer.patch`    | 直接批量设置节点 zIndex |
| `createReorderNodeLayersCommand`，`kind: "front"` | `node.layer.front`    | 将目标节点移到最前      |
| `createReorderNodeLayersCommand`，`kind: "back"`  | `node.layer.back`     | 将目标节点移到最后      |
| `createStepNodeLayersCommand`，`kind: "forward"`  | `node.layer.forward`  | 将目标节点向前移动一层  |
| `createStepNodeLayersCommand`，`kind: "backward"` | `node.layer.backward` | 将目标节点向后移动一层  |

### Clipboard：2 个

| Factory                    | `command.type` | 功能                               |
| -------------------------- | -------------- | ---------------------------------- |
| `createPasteNodesCommand`  | `node.paste`   | 粘贴节点，返回新节点 ID 并替换选择 |
| `createDeleteNodesCommand` | `node.delete`  | 删除目标节点                       |

## 历史合并

目前只有 `createNudgeNodesCommand` 携带 merge descriptor。相同目标集合的连续键盘微移在
800ms 窗口内合并为一个历史条目；其他 Command 每次有效执行都创建独立历史条目。历史最多
保留 50 条，`no-op` 不写入历史。

## 不变量

- command intent、output、selection hint 和公开快照必须是可隔离的 JSON 值。
- `no-op` 不增加 revision、不写历史、不清空 redo。
- undo/redo 恢复已提交快照，不重新执行 command executor。
- 命令不得持有 DOM、Konva、框架 store 或外部连接，也不得把副作用放进 executor。

公开入口是 `index.ts`。实现契约测试见 [`__tests__/`](./__tests__/README.md)。
