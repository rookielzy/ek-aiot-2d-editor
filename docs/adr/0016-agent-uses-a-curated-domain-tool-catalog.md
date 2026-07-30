# Agent 使用精选的领域工具目录

Agent 只通过语义明确的领域工具读取和修改画布；每项工具定义结构化参数、风险级别、前置条件、可逆性和结果语义，内部再复用现有 EditorStore actions 或 HeadlessEditor commands。现有 action 不按一对一方式全部暴露，并禁止任意 JSON Patch、完整文档替换和直接执行未知 command。该边界以较小而稳定的模型协议换取更可控的规划、确认与错误处理。
