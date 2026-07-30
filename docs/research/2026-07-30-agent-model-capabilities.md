# Agent 模型能力核验

日期：2026-07-30

## 问题

是否有模型供应商通过官方 API 同时明确支持：原始 reasoning 文本、结构化工具调用、图片输入和流式输出？

## 结论

在已核验的官方资料中，没有一个候选被明确证明同时满足四项硬要求。当前设计不能仅凭供应商宣传进入实现：要么放宽“原始 reasoning”，要么允许主推理模型与视觉模型分离，要么等待并实测一个新的单模型候选。

## 证据

### OpenAI

- 最新模型支持图片输入、函数工具和 Responses API 流式工作流。[Model guidance](https://developers.openai.com/api/docs/guides/latest-model)、[Models](https://developers.openai.com/api/docs/models)
- Responses API 对外明确提供 reasoning summary 事件，并可返回供后续调用复用的加密 reasoning 状态；公开资料没有对候选模型作出“返回完整原始 reasoning 明文”的稳定能力承诺。[Streaming events](https://platform.openai.com/docs/api-reference/responses-streaming/response/output_item?lang=node.js)
- 因此官方资料不足以证明满足本项目对原始 reasoning 的严格定义。

### Anthropic Claude

- Claude 支持工具调用、流式 thinking block，以及工具调用之间的 interleaved thinking。[Thinking](https://platform.claude.com/docs/en/about-claude/models/extended-thinking-models)、[Tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works)
- 当前文档说明返回的可见 thinking 是摘要，完整 reasoning 以加密 signature 保存；这不满足“未经摘要的原始 reasoning 文本”。[Extended thinking](https://platform.claude.com/docs/en/build-with-claude/extended-thinking)
- Claude 具备视觉输入，但 reasoning 输出定义不满足本项目硬要求。

### Google Gemini

- Gemini thinking 支持流式 thought summary、函数调用和图片输入。
- thought step 包含可选 summary 与加密 signature，官方明确将可见内容称为原始思考的摘要，而不是原始 reasoning。[Gemini thinking](https://ai.google.dev/gemini-api/docs/thinking)
- 因此不满足本项目对原始 reasoning 的严格定义。

### DeepSeek

- Thinking mode 通过 `reasoning_content` 返回并流式输出 CoT；thinking mode 支持多轮工具调用，工具回合要求完整回传原 reasoning。[Thinking mode](https://api-docs.deepseek.com/guides/thinking_mode/)、[Tool calls](https://api-docs.deepseek.com/guides/tool_calls)
- Chat Completion 请求把用户 `content` 定义为文本字符串，已核验的官方模型和 API 文档没有声明图片输入能力。[Chat Completion](https://api-docs.deepseek.com/api/create-chat-completion/)、[Models and pricing](https://api-docs.deepseek.com/quick_start/pricing/)
- 因此 DeepSeek 满足原始 reasoning、工具调用和流式输出，但未被官方资料证明支持本项目所需视觉输入。

## 对设计的影响

调研完成时提出过“DeepSeek 主推理模型 + 独立视觉模型”的可行路径。随后产品决定优先交付 DeepSeek V4 Pro，并将图片识别、视觉快照与视觉核验全部移出 MVP；最终范围见 ADR-0046，双模型方案仅保留为被覆盖的历史选项。

进入完整实现前仍应使用真实 API 凭证完成一次小型原型，验证 reasoning 增量、工具循环和中断行为，而不能只依赖 Schema；图片处理不属于本次验证范围。
