# 05: 固化回合设置并保持 DeepSeek 工具循环可恢复

**What to build:** 让每个 Agent 回合从创建开始固定使用一份思考模式与强度。无论回合经历工具继续、受限重试、重复唤醒或 Worker 重启，模型请求都不会改读会话的新偏好；thinking 和 non-thinking 工具循环都保持真实、可恢复且不静默降级。

**Blocked by:** 02: 让用户按 Agent 会话开关思考模式.

**Status:** resolved

- [x] 普通开始回合和“停止并开始新回合”都在创建回合的事务中固化当时的会话模式与强度。
- [x] 回合快照只包含供应商无关的模式和强度，不包含 API key、base URL、供应商请求对象或完整模型审计信息。
- [x] Worker 的每次模型生成显式使用回合快照，不重新读取会话当前设置，也不依赖模型实例构造时的全局 thinking 值。
- [x] 会话设置在旧回合创建后改变时，旧回合继续使用旧快照，新回合使用新设置。
- [x] 首次生成、工具继续、预算继续、可重试失败、重复唤醒和 Worker 重启恢复均保持同一快照。
- [x] enabled 工具循环完整回传 DeepSeek 实际返回的 reasoning_content、assistant tool calls 和 tool results。
- [x] non-thinking 工具循环使用相同工具目录并可得到最终回复，但不生成、要求或回传伪造的 reasoning_content。
- [x] disabled 请求始终省略 reasoning_effort；enabled 请求在回合内每次都发送快照中的准确强度。
- [x] 供应商配置类拒绝明确使回合失败，且不会以 enabled、disabled 或其他强度进行隐藏重试。
- [x] 现有临时错误重试策略可以继续使用，但每次尝试仍采用同一回合快照。
- [x] 真实 PostgreSQL + fresh Worker 集成测试和 DeepSeek fake fetch 测试覆盖两条回合创建路径、重启、重试及两种工具闭环。
