# 06 双轴审查

固定点：`85e413ff609f3dd3fea65b5091e67049fedd12e3`。审查命令：`git diff 85e413ff609f3dd3fea65b5091e67049fedd12e3...HEAD`。初审提交：`c43c10c feat(shell): align material search and layer navigation`。

两名独立 default 子代理分别检查规范与规格。最终主线程验证发现 React 新增空画布测试误用了 reset API，已改为公开 `controller.resetDocument(document, options)`，未改变生产实现，并重跑 React 全量与全仓类型检查。

## Standards

未发现规范轴问题。

- 硬违规：无。变更符合双壳层统一交互、公开壳层验收、真实文档/历史语义、非编辑模式限制；未引入 `any`、Pinia 非 JSON 状态或越层 Konva 实例。
- 启发式气味：无。Vue/React 中相似逻辑是 ADR 要求的框架独立实现，不应按 Duplicated Code 误报。
- 未报告工单 `claimed`/未勾选状态：初审仍处审查阶段，完成后更新。

## Spec

未发现规格轴问题：无缺失/部分实现、范围扩张或实现错误。

两端均实现物料搜索与独立空态、图层搜索/层序/单选及 Shift 多选、缺失物料提示和只读限制，对应工单第 9–14 行。公共壳层测试覆盖宿主物料 append/replace、真实创建坐标、选择、历史、撤销重做、missing/empty/readonly；浏览器脚本覆盖两端四宽度原生拖放、折叠重开后再次入画、焦点、层序、多选、只读及双实例隔离，8 项结果均通过。

实现复用既有拖放/命令/权限与物料合并边界；React 仅扩展既有 `messages` 字段，符合约定，无不当 locale API 扩张。

规范轴 0 项，无最严重问题；规格轴 0 项，无最严重问题。
