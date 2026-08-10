# 08 — 交付 React Agent 工作区核心流程

**What to build:** 在 React 壳层中提供显式启用的桌面 Agent 工作区，让用户管理会话、发送意图、观察流式执行过程、运行画布工具并停止回合。

**Blocked by:** 05 — 将 Vue 壳层迁移到共享 Agent 客户端核心；07 — 让 React Controller 完整实现工具目录版本 3

**Status:** ready-for-agent

- [ ] React 壳层接受 documentRef、Agent Transport、服务端能力、文档提交适配器和诊断回调
- [ ] 未传 Agent 配置、配置不完整或能力不兼容时不显示不可用入口，并保持原有 React 行为
- [ ] 桌面右侧工作区支持创建、选择、重命名、归档和删除 Agent 会话
- [ ] 用户可以发送新意图，并看到用户消息、原始 reasoning、执行计划、工具过程和格式化回复
- [ ] 工具调用通过 React EditorToolPort 更新真实 Controller 与画布
- [ ] 用户可以停止活动回合，已完成效果保留且剩余工作不继续
- [ ] 组件卸载、配置变化和会话切换遵守现有前台回合与资源释放约束
- [ ] React 集成测试使用受控客户端验证渲染和用户动作，不重复共享状态机内部测试
