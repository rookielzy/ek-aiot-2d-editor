# 09 — 查询、选择和澄清画布目标

**What to build:** Agent 可以通过受限语义工具理解当前工作区和节点；目标唯一时直接选择，存在多个合理候选时在独立高亮层编号展示并等待用户澄清，而不扰动正式 selection。

**Blocked by:** 06 — 流式展示并恢复活动内容.

**Status:** ready-for-agent

- [ ] 支持工作区摘要、画布设置、节点查找与读取、当前选择、素材列表和历史摘要等全部 MVP 观察工具。
- [ ] 工具参数、结果与工具调用事件来自共享 JSON Schema；时间线默认显示摘要，并允许展开完整结构化参数和结果。
- [ ] 读工具使用字段投影、分页和最大结果数，不向模型返回完整 EditorDocument 或无界结果。
- [ ] selection、显式稳定 ID 或唯一精确匹配可以形成 Resolved Target；写入前不保留模糊名称。
- [ ] 多个候选返回 needs_clarification，并在 Agent Highlight 端口显示编号；用户选择后以原回合继续。
- [ ] Agent Highlight 不写入文档、历史或正式 selection；完成、停止、失败、切换会话、关闭面板和卸载时清除。
- [ ] selection.set 复用语义编辑器接口并验证目标 revision，不创建执行批次或 Document Commit。
- [ ] 工具执行路径不依赖 Konva、stage 节点、任意 JSON Patch 或未列入目录的编辑器能力。
