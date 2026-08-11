---
status: superseded by ADR-0046
---

# MVP 原计划要求单模型具备完整多模态能力

原计划要求一个模型同时支持流式输出、结构化工具调用、原始 reasoning 和图片输入。官方能力核验未找到能够明确满足全部要求的候选，期间考虑过 ADR-0045 的双模型方案；MVP 最终按 ADR-0046 取消视觉能力，只保留 DeepSeek V4 Pro 的文本、reasoning 和工具调用闭环。
