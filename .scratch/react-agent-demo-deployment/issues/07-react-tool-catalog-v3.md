# 07 — 让 React Controller 完整实现工具目录版本 3

**What to build:** 为 React Controller 提供共享 EditorToolPort 所需的 targeted commands、批次历史和恢复能力，使 React 与 Vue 对工具目录版本 3 具有相同语义。

**Blocked by:** 06 — 以共享 EditorToolPort 驱动 Vue 工具执行

**Status:** ready-for-agent

- [ ] React 工具端口可以读取受限 workspace、node、selection、material、canvas 和 history 投影
- [ ] React 工具端口可以创建节点和视觉管道，并按稳定 ID 修改、复制、删除和排列目标
- [ ] React Controller 支持 Agent 执行批次、批次撤销、最新效果回滚和已解析历史目标
- [ ] Agent 高亮独立于用户 selection，并可在操作结束或澄清取消时清除
- [ ] 工具执行只调用 Controller/command 边界，不直接操作 Konva
- [ ] Vue 与 React 对同一组版本 3 参数化契约测试返回等价结果
- [ ] React 未实现完整目录前不声明兼容；完成后能力协商可接受目录版本 3
- [ ] 现有 React 手动编辑、undo/redo 和 document change 行为无回归
