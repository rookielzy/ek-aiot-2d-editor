# 04 双轴审查

基准：任务开始时 `961add361b3dbfa6887b5e36f53b10988d15df6d`。审查提交：`4a2fbab76d508718dcdfedda171b417e269755e8`。两个独立 default 子代理并发读取 `git diff 961add3...HEAD`；主代理负责实现和最终验证。

## Standards

未发现明确的仓库约定违反。两端采用相同交互契约并保留各自组件实现，符合 ADR-0069。离散操作在 pointerdown 阶段取消草稿；Vue 对目标切换、文档变化、权限变化和卸载恢复 canonical。核心校验及 GET 草稿构造省略缺省 bodyJson 属性，保持可选字段语义。

新增测试通过公开壳层操作并断言导出文档、undo/redo 和生命周期结果，没有读取组件内部状态。跨框架相似测试用于统一体验核验，不属于需要提取共享 UI 的重复代码。未发现足够成立的 baseline smell。

结果：0 项硬约定违反，0 项可报告 smell。

## Spec

未发现可报告的规格偏差。全部请求及映射字段、CRUD、排序边界、删除选择回退通过真实命令实现；字段 terminal 和离散操作取消遵守既有 coordinator/token 语义。权限在壳层入口与 mutation handler 双层约束，显示/预览/canvas-only 保留原能力边界。

公开壳层测试覆盖字段、文档历史和草稿失效；浏览器使用构建产物、真实 Konva 与真实 HTTP 服务，覆盖焦点、浅深主题和四种宽度。

审查备注：遮罩关闭原先未单独验收，属于覆盖疑点，子代理未报告为缺陷。主代理随后加入真实鼠标路径，复现了遮罩关闭前 blur 提交脏名称的问题。修复是在遮罩 pointerdown 捕获阶段取消草稿，并保留 primitive 的 outside-pointer 取消处理；Radix 的 outside-dismiss 可延迟到 click，仅在 primitive 通知时取消不足以保护先发生的 blur。回归保留在真实浏览器测试，避免 jsdom 模拟的事件时序替代实际顺序。

初次子代理结果：0 项缺失/错误实现，0 项范围扩张。主代理补验：1 项草稿关闭缺陷，已修复。

Standards：0 项，无最严重问题；Spec：补验发现 1 项，修复后无剩余问题。
