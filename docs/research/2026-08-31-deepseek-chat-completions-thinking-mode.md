# DeepSeek Chat Completions thinking mode 核验

日期：2026-08-31

## 问题

截至核验日期，DeepSeek 官方 Chat Completions API 中：

- thinking mode 如何按请求启用或关闭；
- `reasoning_effort` 支持哪些值、默认值及组合限制；
- 关闭 thinking 后是否支持工具调用与多轮 tool-call loop；
- thinking 配置是否可以按单次请求设置。

## 结论

`POST /chat/completions` 的请求体可携带 `thinking: { type: "enabled" | "disabled" }`；默认是
`enabled`。`reasoning_effort` 的规范值为 `low`、`high`、`max`，默认 `high`；兼容输入
`medium` 和 `xhigh` 均实际映射为 `high`。因此开关与强度都是单次请求参数，可在每次请求中独立设置。

关闭 thinking 后仍支持工具调用。官方 Tool Calls 指南的 non-thinking 章节完成了“请求 -> 模型返回
tool call -> 回传 tool result -> 再次请求 -> 模型最终回答”的完整闭环，并明确说 strict tool calling 同时
支持 thinking 与 non-thinking。Chat Completions 是无状态 API，调用方每次回传完整
`messages`；据此可以在客户端反复执行同一模式形成多轮 tool-call loop。不过，官方 non-thinking 示例只展示
了一次工具调用后得到最终回答，没有单独承诺一次用户轮次内工具调用次数上限或展示连续两次以上 tool call，
所以“可任意多次循环”属于基于公开协议的实现推论，不是官方逐字保证。

## 证据

### 启用、关闭与默认值

- Chat Completions 请求 Schema 将 `thinking` 定义为可空对象，`type` 只允许 `enabled` 或
  `disabled`，默认 `enabled`；`disabled` 使用 non-thinking model。[Chat Completions API：thinking](https://api-docs.deepseek.com/api/create-chat-completion/#request-body)
- 官方 Thinking Mode 指南同样给出 OpenAI 格式的开关
  `{"thinking":{"type":"enabled/disabled"}}`，并说明 thinking 默认开启、默认 effort 为
  `high`。[Thinking Mode：开关与强度](https://api-docs.deepseek.com/guides/thinking_mode/#thinking-mode-toggle-and-effort-control)
- 使用 OpenAI SDK 时，官方要求通过 `extra_body={"thinking":{"type":"enabled"}}` 传入 DeepSeek
  扩展字段；直接调用 HTTP API 时，它就是该次 Chat Completions 请求体中的字段。[Thinking Mode：OpenAI SDK 示例](https://api-docs.deepseek.com/guides/thinking_mode/#thinking-mode-toggle-and-effort-control)

启用和关闭的请求体示意：

```json
{ "model": "deepseek-v4-pro", "messages": [], "thinking": { "type": "enabled" } }
```

```json
{ "model": "deepseek-v4-pro", "messages": [], "thinking": { "type": "disabled" } }
```

### `reasoning_effort` 的值与映射

官方 Chat Completions API Schema 列出的规范值是 `low`、`high`、`max`，默认值是 `high`；官方指南还
列出兼容输入的完整实际映射：[Chat Completions API：reasoning_effort](https://api-docs.deepseek.com/api/create-chat-completion/#request-body)、[Thinking Mode：effort 映射](https://api-docs.deepseek.com/guides/thinking_mode/#thinking-mode-toggle-and-effort-control)

| 请求值 | 实际 effort | 说明 |
| --- | --- | --- |
| `low` | `low` | 规范值 |
| `medium` | `high` | 兼容输入 |
| `high` | `high` | 规范值、默认值 |
| `xhigh` | `high` | 兼容输入 |
| `max` | `max` | 规范值 |

该映射对 `deepseek-v4-flash` 和 `deepseek-v4-pro` 相同。[Thinking Mode：effort 映射](https://api-docs.deepseek.com/guides/thinking_mode/#thinking-mode-toggle-and-effort-control)

### 组合限制

- thinking mode 下不支持 `temperature`、`top_p`、`presence_penalty`、`frequency_penalty`；传入不会
  报错，但不会生效。[Thinking Mode：输入输出参数](https://api-docs.deepseek.com/guides/thinking_mode/#input-and-output-parameters)
- 官方示例在同一请求中组合 `thinking.type=enabled` 与 `reasoning_effort=high`，因此这两个字段可以一起
  使用。[Thinking Mode：OpenAI SDK 示例](https://api-docs.deepseek.com/guides/thinking_mode/#thinking-mode-toggle-and-effort-control)
- 官方资料没有说明 `thinking.type=disabled` 与非默认 `reasoning_effort` 同时出现时是报错、忽略 effort，
  还是由某字段优先。若要关闭 thinking，应只设置 `thinking.type=disabled`，不要依赖未记录的冲突处理行为。
- 官方资料也没有把 `medium`、`xhigh` 列入 API Schema 的枚举；它们仅作为兼容输入记录在说明和映射表中。

### 关闭 thinking 后的工具调用与循环

- Tool Calls 指南专设 **Non-thinking Mode** 示例。它向 Chat Completions 传入 `tools`，接收
  `message.tool_calls[0]`，把 assistant tool call 与对应 `role: "tool"` 结果追加进 `messages`，再发起
  请求并获得最终自然语言回答。[Tool Calls：Non-thinking Mode](https://api-docs.deepseek.com/guides/tool_calls/#non-thinking-mode)
- 同一官方指南明确说明 strict mode 同时支持 thinking 和 non-thinking mode，这直接确认 non-thinking
  模式可使用工具调用。[Tool Calls：strict Mode](https://api-docs.deepseek.com/guides/tool_calls/#strict-mode-beta)
- Chat Completions Schema 的 `tools`、`tool_choice`、assistant `tool_calls`、tool message
  `tool_call_id` 并不限定为 thinking mode；`tool_choice=auto` 在提供 tools 时为默认值，结束原因也包括
  `tool_calls`。[Chat Completions API：tools 与响应](https://api-docs.deepseek.com/api/create-chat-completion/)
- DeepSeek 官方说明 `/chat/completions` 是无状态 API：服务端不保存上下文，调用方必须把历史消息拼接后
  随每次请求提交。[Multi-round Conversation](https://api-docs.deepseek.com/guides/multi_round_chat/)

因此可以确认 non-thinking 模式支持标准工具结果回传闭环。客户端可在每次响应仍含 `tool_calls` 时继续执行
工具、追加 assistant/tool 消息并重新请求；这是由上述请求/响应协议和无状态上下文规则直接导出的循环实现。
但现有官方 non-thinking 示例没有展示一次用户轮次内连续两次以上 tool call，文档也未明确给出该循环的最大
轮数，应用层仍应设置自己的轮数或预算上限。

该 non-thinking 示例本身没有显式传入 `thinking: {"type":"disabled"}`，这与当前 API Schema 所写的
thinking 默认启用存在表面不一致。章节标题和 strict mode 的明确说明仍能证明能力支持，但不能把示例中省略
开关的写法当作当前版本可靠的关闭方法；实现时应显式传 `thinking.type=disabled`。

thinking 模式的差异是：只要请求携带 `tools`，后续所有请求都必须完整回传历史
`reasoning_content`，即使某轮没有实际调用工具；否则 API 返回 400。non-thinking 模式没有
`reasoning_content` 回传要求。[Thinking Mode：Tool Calls](https://api-docs.deepseek.com/guides/thinking_mode/#tool-calls)

## 单次请求配置判断

这是请求级配置，而不是模型账号级或会话级配置：`thinking` 和 `reasoning_effort` 都位于
`POST /chat/completions` 请求体 Schema 中，官方 SDK 示例也在每次
`client.chat.completions.create(...)` 调用时传入它们。[Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/)、[Thinking Mode 示例](https://api-docs.deepseek.com/guides/thinking_mode/#multi-turn-conversation)

由于 API 无状态，下一次请求不会继承服务端会话配置；若调用方希望后续请求继续采用同一 thinking 设置，
应在每次请求中再次显式传入。省略时则回到该请求的默认行为：thinking 开启、effort 为 `high`。

## 未确认事项

- `thinking.type=disabled` 与 `reasoning_effort` 同传时的校验和优先级，官方文档未说明。
- non-thinking 模式在一次用户轮次内连续工具调用的服务端硬上限，官方文档未说明；仅能确认协议允许客户端
  继续回传工具结果并再次请求。
- Tool Calls 的 non-thinking 示例省略了 `thinking.type=disabled`，与当前 Schema 的默认启用说明存在表面
  不一致；本文不据此推断省略开关会关闭 thinking。
- 本文只核验公开官方文档与 API Schema，未使用真实 API 凭证做行为测试。
