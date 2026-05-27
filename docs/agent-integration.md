# Agent 集成指南

> 面向宿主应用、发布维护者和外部 Agent client。本文是 Agent 能力的唯一集成入口；包 README 只保留职责摘要并链接回这里。

## 1. 三种接入模式

| 模式                       | 使用方                             | runtime / model 所在位置                             | 对发布包的影响                        | 写入边界                                             |
| -------------------------- | ---------------------------------- | ---------------------------------------------------- | ------------------------------------- | ---------------------------------------------------- |
| no Agent                   | 默认 Vue / React / core 使用方     | 无                                                   | 既有行为不变                          | 只有用户手动编辑动作                                 |
| host-injected in-app Agent | 嵌入 Vue 或 React shell 的宿主应用 | 宿主 runtime，例如 `apps/playground` 的 `/api/agent` | 只出现可选 `agentRuntime` prop 和类型 | candidate proposal 经用户确认后走 store / controller |
| external MCP server        | 桌面、CLI 或外部 MCP Agent client  | 外部 MCP client 持有 model loop                      | 独立本地进程，不进入 editor 包依赖    | write 默认禁用；启用后仍有 baseline guard            |

默认安装 `@ek-aiot/2d-editor`、`@ek-aiot/2d-editor-react` 或 `@ek-aiot/2d-editor-core` 时不会自动联网，不会托管 provider key，也不会调用模型服务。

## 2. 包与应用职责

| 路径                     | 职责                                                                                             | 不负责                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `packages/editor`        | Vue `EditorShell`、Pinia store、可选 `agentRuntime` UI 接入                                      | AI SDK、MCP SDK、provider key、模型调用           |
| `packages/editor-react`  | React `ReactEditorShell`、controller/hooks、可选 `agentRuntime` UI 接入                          | Vue/Pinia、AI SDK、MCP SDK、provider key          |
| `packages/editor-core`   | framework-free schema、runtime helpers、stage/headless 能力                                      | UI shell、Agent runtime、MCP transport            |
| `packages/editor-agent`  | model-free 文档摘要、校验、diff、工具目录和 proposal 描述                                        | live apply、模型调用、Vue/React UI、MCP transport |
| `apps/playground`        | 本地开发用 `/api/agent` runtime adapter、playground-private `/api/agent/stream` 和 provider 配置 | 发布包能力承诺、生产 provider 托管                |
| `apps/editor-mcp-server` | out-of-process MCP stdio server，暴露 document read / validate / diff / proposal 工具            | 浏览器当前状态读取、默认写文件、模型调用          |

## 3. 安全上下文边界

Agent request、prompt、audit log 和 stream event 只能携带可审查的 authoring context 和结构化摘要。运行态真实值和 secret-like 值留在 host/runtime 层。

| 数据或操作                                             | 可进入 Agent request / prompt / log / MCP output | 规则                                                 |
| ------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------- |
| `EditorDocument`                                       | 可以                                             | 仅作者文档；不包含运行态输入                         |
| selected ids / mode / material summary                 | 可以                                             | 只传 id、mode 和物料摘要                             |
| required binding keys                                  | 可以                                             | 传 key 名称，不传当前值                              |
| runtime dataset variable names                         | 可以                                             | 只传变量名，例如 `tenant`、`token`                   |
| `bindingValues` live values                            | 不可以                                           | 只用于 display 渲染                                  |
| runtime dataset variable values                        | 不可以                                           | token、tenant/session 等真实值留在 host              |
| dataset test values / response payload                 | 不可以                                           | 测试面板值和响应不写入 prompt 或 audit log           |
| provider API keys                                      | 不可以                                           | 只能在 server/runtime env 中使用                     |
| Authorization / Cookie / password / secret-like values | 不可以                                           | 不进入 document、request、prompt、log 或 tool output |
| candidate proposal                                     | 可以                                             | 仅作为待确认候选变更                                 |
| live apply                                             | 仅确认后                                         | 必须经用户确认并走既有 apply boundary                |

`docs/data-protocol.md` 记录了 `bindingValues` 与 runtime dataset variables 的运行态边界；Agent 集成必须沿用同一边界。

## 4. Proposal 与审批生命周期

```mermaid
flowchart LR
  Request["host creates safe request"] --> Tools["model/runtime calls model-free tools"]
  Tools --> Proposal["candidate proposal"]
  Proposal --> Preview["preview diff and issues"]
  Preview --> Decision{"user decision"}
  Decision -->|approve| Apply["apply through Vue store or React controller"]
  Decision -->|deny| Deny["record denied status; no automatic retry"]
```

Agent 生成的是 candidate proposal。确认前不修改 live editor state；确认后也不能绕过现有 UI apply boundary：

- Vue：`EditorShell` 的 Agent 面板通过 Pinia store 的文档应用路径提交。
- React：`ReactEditorShell` 的 Agent 面板通过 controller `applyDocument` 边界提交。
- preview / display：可以 audit、展示 issue 和 diff，但不能 apply proposal。
- denial：记录 denied 状态和原因，不应自动重试同一个写入 proposal。

## 5. Vue host-injected Agent

Vue shell 默认不启用 Agent。宿主传入 `agentRuntime` 后才显示 Agent 面板和 toolbar 入口：

```vue
<script setup lang="ts">
import { EditorShell } from "@ek-aiot/2d-editor";
import type { EditorAgentRuntime } from "@ek-aiot/2d-editor";

const agentRuntime: EditorAgentRuntime = {
  async run(request) {
    return fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }).then((response) => response.json());
  },
};
</script>

<template>
  <EditorShell mode="edit" :agent-runtime="agentRuntime" />
</template>
```

`run()` 是兼容性基线；旧 host 只实现 `run()` 时，面板仍按完整响应更新。Vue `EditorAgentRuntime`
也支持可选 `stream(request, options)`，仅用于 `audit` / `propose`。它返回同一个最终
`EditorAgentResponse`，并可通过 `options.onEvent` 推送 `thinking`、`streaming`、`text_delta`、
`tool_call`、`tool_result`、`final` 和 `error` 事件；内置 Agent 面板会用这些事件展示增量回答和工具进度。
playground 自己的 `/api/agent/stream` 还有私有 `reasoning_delta` 事件，用于本地控制抽屉展示 thinking；
它不是发布包 `EditorAgentRuntime.stream` 的公共事件。reasoning 不能并入最终 `answer`。approval response 仍走
`respondToApproval()` 或 `run({ kind: "approval_response" })`，不要求流式。

运行时 request 由 shell 收集 safe context：`document`、`selectedNodeIds`、`mode`、material summary、required binding keys、runtime dataset placeholder names 和 runtime dataset variable names。它不会传入 `bindingValues` 的当前值，也不会传入 runtime dataset variables 的真实值。

类型检查示例见：

- `docs/examples/agent/vue-host-runtime.ts`
- `docs/examples/agent/snippets.typecheck.tsx`

## 6. React host-injected Agent

React shell 同样默认不启用 Agent。宿主传入 `agentRuntime` 后，Agent 面板使用 controller snapshot 创建 safe context：

```tsx
import { EditorMode } from "@ek-aiot/2d-editor-core";
import { ReactEditorShell, type ReactEditorAgentRuntime } from "@ek-aiot/2d-editor-react";

const agentRuntime: ReactEditorAgentRuntime = {
  async run(request) {
    const response = await fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    return response.json();
  },
};

export function ReactEditorPage() {
  return <ReactEditorShell mode={EditorMode.EDIT} agentRuntime={agentRuntime} />;
}
```

React apply 只走 controller boundary；React package 不导入 Vue/Pinia，也不导入 AI SDK、MCP SDK 或 provider SDK。类型检查示例见 `docs/examples/agent/react-host-runtime.tsx`。

## 7. Playground runtime

`apps/playground` 提供本地开发用 `/api/agent` middleware，用来验证 `@ek-aiot/2d-editor-agent` 工具目录和 AI SDK runtime adapter。playground 控制抽屉和 Vue `EditorShell` 注入的 runtime 都可以使用 playground-private `/api/agent/stream`，以 NDJSON 事件展示 `thinking`、文本 delta、工具进度和最终 response。

`/api/agent/stream` 是 playground 的私有 endpoint；发布包只暴露模型无关的 Vue `EditorAgentRuntime.stream`
可选 callback 契约，不内置 transport、AI SDK 或 provider。React shell 仍保持 Promise-based
`ReactEditorAgentRuntime`。`/api/agent` JSON endpoint 继续保留，用于旧 runtime fallback 和 approval response。

边界：

- AI SDK 和 provider SDK 只存在于 playground 的 Node/Vite server runtime。
- `OPENAI_API_KEY`、`DEEPSEEK_API_KEY`、`PLAYGROUND_AGENT_MODEL`、`OPENAI_BASE_URL`、`DEEPSEEK_BASE_URL` 从 dev server 环境读取，不作为浏览器 prop。
- 缺少 provider 配置时返回 `agent_not_configured`，不会影响 editor 启动。
- Stream event 在 endpoint 边界做同等 redaction；中间工具事件只携带工具名、状态和错误摘要等 metadata，不携带 raw tool output。
- 自动化测试和 docs examples 不需要真实 provider key，也不发起外部模型调用。

Provider profile:

```bash
# OpenAI-compatible default
PLAYGROUND_AGENT_PROVIDER=openai
OPENAI_API_KEY=
PLAYGROUND_AGENT_MODEL=
OPENAI_BASE_URL=

# DeepSeek thinking profile
PLAYGROUND_AGENT_PROVIDER=deepseek
DEEPSEEK_API_KEY=
PLAYGROUND_AGENT_MODEL=deepseek-v4-pro
DEEPSEEK_BASE_URL=https://api.deepseek.com
PLAYGROUND_AGENT_DEBUG_DEEPSEEK=1 # optional redacted request/error diagnostics
```

DeepSeek profile 使用 OpenAI-compatible adapter，默认 base URL 为 `https://api.deepseek.com`。DeepSeek
reasoning 内容如果被当前 AI SDK adapter 暴露为 reasoning stream part，会经 `/api/agent/stream` 转为
playground-private `reasoning_delta`，并在 playground 控制抽屉中折叠展示；最终 response 的 `answer` 仍只包含正文。
未显式设置 `PLAYGROUND_AGENT_PROVIDER` 时，`deepseek-*` 模型名会自动走 DeepSeek profile。当前 profile 会把
`deepseek-v4-flash` / `deepseek-v4-pro` 识别为 thinking-capable，并在 OpenAI-compatible adapter 调用中启用
DeepSeek thinking 参数。`deepseek-reasoner` 仅作为 legacy compatibility profile 保留。

限制和排障：

- `deepseek-reasoner` 被标记为不支持 Function Calling；当前 audit/propose 依赖 editor tools，
  因此会在 provider 调用前返回 `agent_not_configured`，避免工具循环静默失效。需要 thinking + tools 时使用
  `deepseek-v4-flash` 或 `deepseek-v4-pro`。
- 没有 reasoning 展示时，先确认 provider/model 确实发出 reasoning stream part；否则 runtime 会按普通
  text/tool stream 继续工作。
- provider key 只能放在 dev server env；不要放进浏览器 env、editor props、document、audit log 或 stream
  event。

## 8. External MCP server

`apps/editor-mcp-server` 是外部可选进程，MVP transport 为本地 stdio。它让外部 MCP client 对显式 document target 执行 read / validate / diff / proposal 工具。

关键边界：

- MCP server 不读取浏览器里的当前 editor state；每次调用必须显式传 `documentPath` 或 `sessionId`。
- `documentPath` 只能落在启动时配置的 allowed roots 内。
- read / validate / diff / proposal 默认不写源文件。
- write 默认禁用；启用后仍需要 `baselineHash`，并在写入前重新读取源文件校验。
- stdout 只承载 MCP protocol messages；诊断和日志必须写 stderr。
- MCP server 本身不调用模型 provider，也不需要 provider API key。

本地启动：

```bash
pnpm dev:mcp -- --allowed-root "$PWD"
```

MCP client 类型检查示例见 `docs/examples/agent/mcp-validation-client.ts`。完整工具列表见 `apps/editor-mcp-server/README.md`。

## 9. Action parity 与审批表

| 用户可见动作            | Agent 等价能力                        | 来源                                   | 需要 approval      | live mutation boundary       | 测试路径                                                                 |
| ----------------------- | ------------------------------------- | -------------------------------------- | ------------------ | ---------------------------- | ------------------------------------------------------------------------ |
| 画布健康检查            | audit document/context                | `packages/editor-agent`                | 否                 | 无写入                       | `packages/editor-agent/src/__tests__/agent-tools.test.ts`                |
| 节点列表和选择感知读取  | `list_editor_nodes` / context summary | agent core + MCP adapter               | 否                 | 无写入                       | `apps/editor-mcp-server/src/__tests__/mcp-read-validate-tools.test.ts`   |
| 绑定问题修复建议        | binding fix proposal                  | `packages/editor-agent` proposal tools | 是                 | Vue store / React controller | `packages/editor/src/__tests__/agent-apply-boundary.test.ts`             |
| runtime style rule 建议 | candidate document diff               | `packages/editor-agent` diff/proposal  | 是                 | Vue store / React controller | `packages/editor-react/src/__tests__/agent-apply-boundary.test.tsx`      |
| dataset 配置校验        | deterministic validation              | agent core + playground runtime        | 否                 | 无写入                       | `apps/playground/src/agent/__tests__/agent-request-sanitization.test.ts` |
| JSON import/export 检查 | validate / diff exported document     | core + MCP server                      | 写入导出文件时需要 | MCP write guard              | `apps/editor-mcp-server/src/__tests__/mcp-write-guard.test.ts`           |
| MCP validation          | `validate_editor_document`            | `apps/editor-mcp-server`               | 否                 | 无写入                       | `apps/editor-mcp-server/src/__tests__/mcp-server-smoke.test.ts`          |
| 完整 dashboard 自动生成 | deferred full generation              | 后续工作                               | 是                 | 未纳入 MVP                   | 无                                                                       |

所有 write-like 行为必须先生成 candidate proposal，再由用户确认。preview/display 可以运行 audit 和展示 proposal，但 apply disabled。

## 10. 发布前检查入口

发布 Agent 相关改动前至少运行：

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm typecheck:docs
pnpm -C packages/editor test
pnpm -C packages/editor-react test
pnpm -C packages/editor-core test
pnpm -C packages/editor-agent test
pnpm -C apps/editor-mcp-server test
```

更完整的发布护栏见 `docs/agent-release-guardrails.md`。

## 11. 常见误读

- `@ek-aiot/2d-editor` 和 `@ek-aiot/2d-editor-react` 不会自动联网；联网只发生在宿主注入的 runtime。
- `bindingValues`、runtime dataset variable values 和 dataset test response 不属于 prompt 上下文。
- MCP server 是外部进程，不是浏览器内 React/Vue plugin。
- Agent proposal 不是 live mutation；用户确认前只能 preview / deny。
- provider key 不能出现在 package props、浏览器 env、`EditorDocument`、audit log、stream event 或 MCP tool output。
