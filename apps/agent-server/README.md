# Canvas Agent Server

面向 `@ek-aiot/2d-editor-agent` 浏览器运行时的薄服务端。它负责需求分析、声明式计划生成与修复，
不加载编辑器 core，也不直接执行画布命令。

## 运行

要求 Node.js 22+。至少配置 `DEEPSEEK_API_KEY`：

```bash
DEEPSEEK_API_KEY=your-key pnpm dev:agent-server
```

默认监听 `http://127.0.0.1:8787`，接口为：

- `POST /agent/turns`：接收严格的 `AgentTurnRequest` JSON，返回 SSE 规划事件；
- `POST /agent/sessions/:sessionId/cancel`：协作式取消当前规划；
- `GET /health`：进程健康检查。

完整配置见 `.env.example`。development + loopback 可以不配置认证；production 或非 loopback
必须设置至少 32 字符的 `AGENT_SERVER_BEARER_TOKEN`，否则启动会 fail closed。HTTP 层也接受自定义
`AgentAuthAdapter`，便于宿主替换为自己的身份系统。

## 编排边界

- 自定义 LangGraph `StateGraph` + `MemorySaver`，不使用通用 tool loop；
- requirement analysis 使用非思考模式，plan/repair 使用思考模式；
- SSE 公开 `analysis_summary`、每次完整 `plan_candidate` 和对应 `validation_feedback`，用于还原规划与修复过程；
- provider 的隐藏推理或 chain-of-thought 不进入 SSE；检测到明显推理标记时改用确定性摘要；
- 优先要求一次 plan tool call，不支持时降级到 JSON output；
- schema 校验失败或浏览器返回 compiler feedback 时最多修复两次；
- 每个 planning session 固定 provider、model、prompt revision 与 plan schema；
- 同一 session 只允许一个 active run，完成的幂等 turn 可直接重放；
- projection 只存在于当前运行上下文，不写入 checkpoint；
- LangSmith 默认隐藏输入输出，仅 development 显式设置
  `AGENT_TRACE_FULL_PAYLOADS=true` 时记录完整 payload，追踪失败不影响规划。

## 规划诊断

每个经过校验的候选计划都会生成一条 `planning.attempt` LangSmith run。默认只记录以下安全元数据：

- `diagnosticId`、`planningSessionId`、`turnId`；
- `attempt`（从 `0` 开始）与 `purpose`（`plan` 或 `repair`）；
- `outcome`、`durationMs`、`issueCount`、`issueCodes`、`issuePaths`。

终态 `planning.turn` run 和同一轮的所有 attempt 共享 `diagnosticId`。非取消类失败也会把该编号返回
给 Agent Dock，可直接用它筛选 LangSmith run。

开发环境可显式开启单行 JSON 诊断日志：

```bash
AGENT_DIAGNOSTIC_LOGS=true pnpm dev:agent-server
```

输出以 `[canvas-agent:attempt]` 开头，默认不包含候选计划、反馈消息或画布投影。只有在
`NODE_ENV=development` 且同时设置以下变量时，LangSmith 和诊断日志才会包含完整候选与结构化反馈：

```bash
AGENT_DIAGNOSTIC_LOGS=true \
AGENT_TRACE_FULL_PAYLOADS=true \
pnpm dev:agent-server
```

完整 payload 可能包含业务画布数据，只应在受控开发环境短时启用。诊断边界不会记录 provider
隐藏推理或 chain-of-thought。

浏览器仍负责将 `CanvasChangePlan` 编译为确定性命令、展示影响摘要、获取用户确认并执行事务。
Agent Dock 会按实际顺序保留用户输入、公开分析、计划候选、验证反馈、澄清问答和最终计划说明；
计划候选与验证反馈默认展开，也可以在长会话中手动折叠。
