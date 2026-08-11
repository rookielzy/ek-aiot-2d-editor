# 18 — 接入 DeepSeek V4 Pro

**What to build:** 参考服务可以使用服务端凭证调用 DeepSeek V4 Pro，在 thinking mode 下流式保留真实 reasoning、回复和工具调用，并支持完整工具循环、停止与可解释的失败分类。

**Blocked by:** 07 — 停止、转向与活动会话导航; 17 — 构建有界模型上下文.

**Status:** ready-for-agent

- [ ] 专用模型适配器使用 Node.js 原生 fetch，不依赖通用 AI SDK，并由服务端配置 V4 Pro 模型、thinking mode 和 reasoning effort。
- [ ] 合成 SSE 帧测试覆盖 reasoning_content、content、tool call 增量、usage、正常结束、流中断和畸形响应。
- [ ] 工具循环的后续请求原样带回当前 attempt 的完整 reasoning、assistant tool calls 和 tool results，且不混入旧回合 reasoning。
- [ ] 每次请求拥有 attemptId，并正确响应 AbortSignal、超时和用户停止；不同 attempt 的内容不会拼接成一个伪造块。
- [ ] 限流和临时网络错误可受限退避重试；参数、领域约束和协议错误不会原样无限重试。
- [ ] 模型凭证只从服务端环境读取，不进入浏览器配置、EditorDocument、导出数据或应用日志。
- [ ] 默认 CI 使用记录的合成帧与假模型；显式 smoke 验证真实模型名称、thinking、reasoning、工具循环和 AbortSignal，并在缺少凭证时跳过。
