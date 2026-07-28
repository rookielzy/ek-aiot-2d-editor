# @ek-aiot/2d-editor-agent

与 UI 框架和模型厂家无关的画布 Agent 浏览器运行时。该包把不可信的声明式计划编译为
`@ek-aiot/2d-editor-core` 命令，在隔离的 headless editor 上 dry-run，并在用户确认后作为单个
事务执行。

## 边界

该包包含：

- 严格、版本化的 `CanvasChangePlan` 与能力协商；
- 脱敏的 `CanvasPlanningProjection`；
- 确定性的计划编译、影响分析、完整性校验和事务执行；
- provider-neutral HTTP/SSE client 与可订阅 runtime snapshot。

该包不包含模型 SDK、LangChain、LangGraph、LangSmith、Konva、Vue 或 React。模型密钥和规划
编排必须留在服务端。

## 基本流程

```ts
import {
  compileCanvasChangePlan,
  createCanvasAgentRuntime,
  createHttpCanvasAgentClient,
  executeCompiledPlan,
} from "@ek-aiot/2d-editor-agent";

const client = createHttpCanvasAgentClient({ endpoint: "/agent/turns" });

const runtime = createCanvasAgentRuntime({
  client,
  compilePlan: (plan) =>
    compileCanvasChangePlan({ plan, editor, materialCatalog, safeDataPointCatalog, policy }),
  executePlan: (compiledPlan, signal) =>
    executeCompiledPlan({
      compiledPlan,
      editor,
      materialCatalogRevision: materialCatalog.revision,
      safeDataPointCatalogRevision: safeDataPointCatalog.revision,
      policyRevision: policy.revision,
      signal,
    }),
});
```

组件只应订阅 `runtime.getSnapshot()` / `runtime.subscribe()`，不应检查服务端 graph 节点或模型
响应。
