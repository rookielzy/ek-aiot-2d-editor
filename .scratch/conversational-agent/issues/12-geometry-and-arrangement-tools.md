# 12 — 完成几何与排列工具链

**What to build:** 用户可以通过自然语言复制、移动、变换和整理已解析节点；每个操作都经过与首个写入相同的 revision、租约、提交、回执和命令历史边界，并逐步在画布上可见。

**Blocked by:** 11 — 提交第一个幂等画布写入.

**Status:** ready-for-agent

- [ ] 支持 nodes.duplicate、nodes.move、nodes.transform、nodes.reorder、nodes.align 和 nodes.distribute 的完整语义工具路径。
- [ ] 所有作用于已有对象的工具只接受稳定 targetIds 和 expectedRevision，不在写执行器内部重新解析模糊名称。
- [ ] nodes.transform 只允许明确的平移、尺寸、缩放和旋转字段，并拒绝不受支持的任意属性修改。
- [ ] 对齐、分布和层级操作复用现有编辑器语义及 changed、noop、failed 结果，不依赖 Konva 节点。
- [ ] 每个 changed 工具完成宿主提交和回执后才允许下一工具基于新的 revision 继续。
- [ ] 成功结果可以携带明确 selection hint，使最终对象成为正式 selection；无提示时不擅自改变 selection。
- [ ] 每项工具都有有效/无效 Schema 样例、协议类型契约和通过客户端 Runtime 的可观察文档/历史测试。
