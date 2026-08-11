# DeepSeek 适配器使用原生 fetch

参考 Agent 服务通过专用 `DeepSeekModelAdapter` 和 Node.js 原生 `fetch` 调用 DeepSeek V4 Pro，不通过 OpenAI SDK 或通用 AI SDK。适配器负责请求与流式分帧、`reasoning_content` 和工具调用增量的无损转换、超时与 `AbortSignal`、错误分类以及工具调用后 reasoning 的正确回传；其输出是服务端内部模型事件，不把 DeepSeek 传输结构泄漏给编辑器 `AgentTransport`。
