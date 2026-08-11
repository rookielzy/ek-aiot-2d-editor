# 13 — 完成内容、外观、画布与历史工具链

**What to build:** 用户可以通过自然语言修改文本、基础外观、显隐和画布设置，也可以在明确解析历史目标后执行 undo/redo；所有持久变化继续遵守统一写入边界。

**Blocked by:** 11 — 提交第一个幂等画布写入.

**Status:** ready-for-agent

- [x] 支持 nodes.set_text、nodes.set_appearance、nodes.set_visibility 和 canvas.update_settings 的完整语义工具路径。
- [x] 外观工具只允许 MVP 的填充、描边和透明度字段；画布工具只允许背景、固定尺寸、网格和吸附设置。
- [x] 文本、外观和显隐工具只接受稳定 targetIds 与 expectedRevision，不开放任意节点 patch。
- [x] history.undo 和 history.redo 必须携带 history.get_summary 返回的 Resolved History Target 及当前 revision；裸 undo/redo 被协议拒绝。
- [x] 每个 changed 工具必须通过有效租约、Document Commit、Execution Receipt 和正常命令历史，no-op 不创建虚假文档效果。
- [x] 管线、设备绑定、数据绑定、数据集、导入、重置和模式切换能力不出现在模型工具目录。
- [x] 每项工具都有协议契约测试和客户端 Runtime 行为测试，断言文档 JSON、历史与回执而非 Konva 截图。
