# 06 — 以共享 EditorToolPort 驱动 Vue 工具执行

**What to build:** 将 Agent 工具执行器改为依赖框架无关的 EditorToolPort，并通过 Vue 适配器继续完整执行 Agent 工具目录版本 3。

**Blocked by:** 05 — 将 Vue 壳层迁移到共享 Agent 客户端核心

**Status:** ready-for-agent

- [ ] EditorToolPort 描述读取当前文档、revision、selection、materials、history 和画布设置所需的最小能力
- [ ] EditorToolPort 描述 targeted commands、批次历史、回滚、文档提交和 Agent 高亮所需的最小能力
- [ ] 共享工具执行器不再引用 Pinia store 类型或 Vue 响应式类型
- [ ] Vue 适配器完整实现工具目录版本 3 的读、创建、管道、修改、排列、删除、画布和历史语义
- [ ] 工具执行保持已解析目标、expected revision、risk policy、批次和幂等回执约束
- [ ] 参数化契约测试能够针对任意 EditorToolPort 实现运行
- [ ] 现有 Vue Agent 端到端工具流程保持绿色
