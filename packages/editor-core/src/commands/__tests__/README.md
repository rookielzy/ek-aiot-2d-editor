# `commands` 测试地图

本目录验证文档命令系统的事务语义和全部领域 command factory。

## 分层

- `command-contract.test.ts`、`document-value.test.ts`：descriptor、JSON 隔离、冻结和失败分类。
- `command-manager-*.test.ts`：构造、执行、历史导航、生命周期、重入和监听器语义。
- `command-history-ledger.test.ts`：50 条上限、800ms merge 窗口、redo 清理和 merge barrier。
- `canvas/node/document/geometry/layer/pipe/clipboard-commands.test.ts`：编辑内容与空间操作。
- `binding-rule-commands.test.ts`：数据绑定和运行时视觉规则。
- `data-source-commands.test.ts`：数据源连接、标准设备端点、节点绑定、级联删除与剪贴板去重重映射命令。
- `content-command-parity.test.ts`、`spatial-command-parity.test.ts`：跨领域 catalog、undo/redo/no-op 一致性和静态依赖边界。

`*.fixtures.ts` 负责构造稳定文档夹具，`testAssertions.ts` 集中复用断言。新增 command factory 时，
至少补充领域行为测试，并更新相应 parity 测试以证明它进入完整命令目录。
