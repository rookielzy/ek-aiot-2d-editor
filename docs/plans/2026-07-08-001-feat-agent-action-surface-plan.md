---
title: "Agent 动作面 - Plan"
type: feat
date: 2026-07-08
topic: agent-action-surface
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
---

# Agent 动作面 - Plan

## Goal Capsule

- **Objective:** 交付第一版 Intent 级 Agent 动作面与 Canvas Intent IR，让 Agent 可以通过可审查的 proposal 帮用户搭建和整理一个受限画布区域，并在 playground 中通过真实 provider adapter 完成可运行演示，同时为后续独立 npm runtime 包预留清晰边界。
- **Product authority:** 本文档记录已确认的 v1 范围，供后续实现使用。如果它与 `docs/ideation/2026-07-08-ai-agent-canvas-modification-ideation.html` 中的更宽泛设想冲突，以本文档为 v1 准。
- **Execution profile:** 软件功能工作，涉及 core 动作契约、Vue/React 审查入口、playground provider adapter、文档和依赖边界测试。
- **Stop conditions:** 不允许绕过 proposal 直接写画布，不允许把 provider SDK/API key/MCP transport 引入发布的 editor/core 包，不允许把图片/图纸解析、测点绑定或删除对象塞进 v1，不允许把未脱敏业务标识、未按策略处理的 prompt 或超预算上下文默认发给真实 provider，不允许把 `.env` 中的 provider key 暴露到浏览器包。
- **Open blockers:** 无 launch-blocking open question。首个真实 provider adapter 以 DeepSeek 为目标，具体模型 ID 由 playground/宿主配置注入；独立 npm 发布可以延后，但 v1 runtime 结构必须能平滑升级为可发布包。

---

## Product Contract

### Summary

构建第一版用于文本驱动画布搭建和整理的 Agent 动作面。Agent 为用户选区或明确指定区域生成 Intent 级变更，通过领域 diff 展示可审查 proposal，并且只有在用户确认后才应用到画布。

### Problem Frame

编辑器当前已经有可序列化的文档模型，以及用于核心画布变更的 headless/controller actions。让 Agent 直接编辑文档 JSON、Konva 实例或框架 store 会绕过这些边界，也会让错误更难审查。

第一版有价值的 Agent 体验应该先证明：Agent 可以安全地帮助用户搭建图。为此，需要把自然语言请求转成有范围约束的画布 intent，显式暴露不确定项，并在任何写入到达画布前保留用户控制权。

### Key Decisions

- **Intent 级动作面：** v1 暴露业务级画布 intent，而不是低层 UI 控件或不受约束的任务执行。这样 Agent 既能表达业务意图，又不会直接触碰编辑器内部实现。
- **先做画布搭建：** v1 优先服务流程区域的搭建和整理，而不是完整 IoT 绑定自动化。业务命名纳入范围，因为它能让生成的布局更有意义。
- **Proposal-first 应用：** 所有可写变更必须先形成 proposal，不能直接影响画布。因为 v1 允许移动已有节点和重连已有管道，审查步骤是必要的信任边界。
- **影响范围受限：** 只有用户选区或明确指定区域内的已有画布内容可以被修改。范围外对象可以参与分析，但不能被变更。
- **材料目录是唯一来源：** Agent 只能使用编辑器当前可用材料。缺失或模糊的材料必须进入 unresolved 清单，不能生成臆造占位节点。
- **Provider 中立：** Canvas Intent IR 和 proposal 生命周期不能依赖 DeepSeek、OpenAI、Anthropic、Gemini、LangChain、LangGraph 或任何特定 provider/编排框架。

```mermaid
flowchart TB
  User["画布作者输入"] --> Context["受限画布上下文 + 材料目录"]
  Context --> Agent["Provider 中立的 Agent runtime"]
  Agent --> Intent["Canvas Intent IR"]
  Intent --> Validate["校验范围、材料、几何与风险"]
  Validate --> Proposal["领域 proposal + unresolved 清单"]
  Proposal -->|用户确认| Apply["编辑器自有动作执行器"]
  Apply --> Canvas["画布文档更新"]
  Proposal -->|用户拒绝| Noop["不修改画布"]
```

### Actors

- A1. **画布作者：** 请求 Agent 搭建或整理部分图纸的用户。
- A2. **Agent runtime：** 宿主提供的模型/编排层，负责产出规范化分析事件和候选 intents。
- A3. **编辑器动作执行器：** 编辑器自有边界，负责校验 proposal，并通过受支持动作应用已确认变更。
- A4. **宿主应用：** 集成方负责提供模型 provider、凭证和可选业务上下文，同时避免运行时 secrets 泄漏进编辑器包。

### Requirements

**用户输入与影响范围**

- R1. 用户可以用自然语言请求 Agent 搭建或整理一个类似工艺流程的画布区域。
- R2. 在 Agent 修改已有画布内容前，用户必须提供活动选区或明确目标区域。
- R3. Agent 可以读取目标范围外的上下文，用于理解关系和避免不安全变更。
- R4. Agent 在生成 proposal 时必须把所有范围外对象视为只读。

**画布 intents**

- R5. v1 intent 集支持新增基于材料的节点、移动范围内已有节点、新增管道、重连范围内已有管道、设置节点文本、设置设备 ID/名称。
- R6. v1 intent 集不支持删除已有节点或管道。
- R7. v1 intent 集不支持测点绑定、runtime visual rules、HTTP dataset 配置或实时运行值变更。
- R8. 只有当受影响管道以及两个端点节点都在目标范围内时，才允许重连已有管道。
- R9. Agent 不得生成直接 patch 原始文档 JSON、Konva 对象、Pinia state、React state 或编辑器私有内部实现的 intent。

**材料匹配与 unresolved 项**

- R10. Agent 创建新节点时只能从当前材料目录中选择材料。
- R11. 当用户请求的设备类型无法可靠匹配到当前材料时，Agent 必须把它标记为 unresolved，而不是创建占位节点。
- R12. proposal 可以同时包含有效变更和 unresolved 项，但 unresolved 项必须与可应用变更清晰分离。

**Proposal 审查**

- R13. 所有可写变更必须先展示为 proposal，再允许应用。
- R14. proposal 主视图必须是领域 diff，而不是原始 JSON。
- R15. 领域 diff 必须概括新增设备、移动设备、新增管道、重连管道、文本/名称/设备信息变更、unresolved 项和风险提示。
- R16. 如果 proposal 生成后，底层目标画布范围发生变化，该 proposal 必须变为 stale 或要求重新生成。
- R17. preview 和 display 模式不得允许应用 proposal。

**分析 timeline**

- R18. Agent run 必须展示用户可理解的 timeline 阶段，例如读取上下文、匹配材料、生成布局、校验范围、构建 proposal。
- R19. timeline 条目可以展开查看安全工具摘要，包括工具名称、脱敏后的输入摘要、输出数量、校验问题和 unresolved 数量。
- R20. 默认分析视图不得暴露 provider 原始事件、完整 prompt、chain-of-thought、未脱敏 payload、凭证、实时 binding values、runtime variable values 或 dataset test responses。

**应用边界**

- R21. 应用已确认 proposal 时，必须使用编辑器自有 actions 或等价的编辑器自有执行器。
- R22. 已应用 proposal 必须可以通过编辑器正常 history/undo 行为撤销。
- R23. Agent runtime、provider SDK、模型凭证和编排框架必须保持在发布的 editor/core 包依赖之外。

**上下文安全与预算**

- R24. Safe context 必须支持宿主可配置的业务标识脱敏策略，覆盖节点名称、设备 ID、设备名称、材料名称/分类以及可选业务上下文中的客户/站点/资产标识；未明确允许的敏感标识不能默认发送给真实 provider。
- R25. Safe context 必须有节点数、材料数、外部上下文数量和字符数预算；被截断的上下文必须产生可展示的预算/截断提示或 unresolved 项，而不是静默丢失。

**独立 runtime 包预留**

- R26. Provider/runtime 集成必须按可独立发布 npm 包的边界设计，至少拆分 browser-safe client、server-only handler/plugin 和 server-only provider adapter exports；root export 必须缺省不存在或只暴露 browser-safe client/pure types；editor/core/UI 发布包不得直接依赖该 runtime 包。
- R27. “填写 `.env` 即可配置 provider”只适用于服务端 runtime handler/plugin；浏览器侧只能注入 browser-safe runtime client，不能读取或携带 provider key。
- R28. Agent runtime wire protocol、Canvas Intent IR 和 core proposal compiler 之间必须有显式兼容版本；版本不兼容时返回可理解的 `agent_runtime_incompatible` 错误，而不是继续调用 provider。
- R29. Runtime server handler/plugin 必须提供宿主可控的 request authorization hook；生产环境缺少 hook 时必须 fail closed，playground/dev 只有显式设置 `allowUnauthenticatedDev: true` 且受 Host/Origin 限制时才允许无鉴权演示。
- R30. 用户 prompt 必须视为敏感输入；runtime/server 必须支持宿主可配置的 prompt redaction policy，在调用 provider 前对自然语言 prompt 做 mask/omit/include 决策；raw prompt 默认不得写入 timeline、server log、diagnostics 或 runtime response，演示数据直传也必须显式 opt-in。
- R31. Runtime package 的日志和诊断默认必须脱敏；不得记录 API key、authorization header、raw provider response、完整 safe context、raw prompt、reasoning 内容或未脱敏业务标识，测试必须覆盖 stub logger/diagnostics 输出。

### Key Flows

- F1. **文本驱动画布搭建/整理 proposal**
  - **Trigger:** 画布作者选择或指定一个区域，并要求 Agent 搭建或整理流程。
  - **Actors:** A1, A2, A3.
  - **Steps:** Agent 读取受限上下文、匹配材料、创建 canvas intents、校验候选结果，并用 timeline 展示领域 proposal。
  - **Outcome:** 用户确认 proposal 前，不发生任何画布变更。
  - **Covers:** R1-R5, R10, R13-R21, R24-R31.

- F2. **带 unresolved 材料的部分 proposal**
  - **Trigger:** 用户 prompt 提到无法清晰映射到当前材料的设备。
  - **Actors:** A1, A2, A3.
  - **Steps:** Agent 提出可确信匹配的变更，并把未匹配设备列为 unresolved。
  - **Outcome:** 用户可以应用有效部分，也可以后续调整 prompt 或材料目录。
  - **Covers:** R10-R12, R15.

- F3. **拒绝或 stale proposal**
  - **Trigger:** 用户拒绝 proposal，或在应用前修改了目标画布范围。
  - **Actors:** A1, A3.
  - **Steps:** 编辑器阻止应用 stale 变更，并保持画布不变。
  - **Outcome:** 用户必须重新生成或修改 proposal 后，才可能产生画布变更。
  - **Covers:** R13, R16, R17, R21.

### Acceptance Examples

- AE1. **小型泵站搭建**
  - **Covers:** R1, R5, R10, R13-R15.
  - **Given:** 用户选中了目标区域，材料目录中包含泵、水箱和阀门材料。
  - **When:** 用户要求 Agent 创建“水箱到泵再到阀门”的流程。
  - **Then:** proposal 在任何画布变更前列出新增设备、管道连接、节点文本和设备名称。

- AE2. **未知材料保持 unresolved**
  - **Covers:** R10-R12.
  - **Given:** 当前材料目录中没有冷却塔材料。
  - **When:** 用户要求 Agent 添加冷却塔。
  - **Then:** proposal 把冷却塔报告为 unresolved，并且不创建通用占位节点。

- AE3. **范围外对象受保护**
  - **Covers:** R2-R4, R8.
  - **Given:** 一条管道从选区内连接到选区外节点。
  - **When:** Agent 提出布局整理 proposal。
  - **Then:** 跨范围管道不会进入可应用的重连变更，并会作为风险或跳过项提示。

- AE4. **删除请求只给建议**
  - **Covers:** R6, R13.
  - **Given:** 用户要求 Agent 删除一个废弃阀门。
  - **When:** Agent 分析该请求。
  - **Then:** Agent 可以解释删除建议，但该删除不会进入 v1 可应用 proposal。

- AE5. **Stale proposal 不可应用**
  - **Covers:** R16, R21, R22.
  - **Given:** Agent 已为一个选区生成 proposal。
  - **When:** 用户在应用 proposal 前手动修改了该区域。
  - **Then:** 编辑器阻止应用 stale proposal，并要求重新生成或修改。

- AE6. **业务标识脱敏与上下文预算**
  - **Covers:** R20, R24, R25, R30, R31.
  - **Given:** 画布中包含真实设备 ID、站点名称、大量范围外节点和完整材料目录。
  - **When:** 宿主未显式允许发送业务标识，且 safe context 超过预算。
  - **Then:** 发给 provider 的 payload 不包含未脱敏业务标识或未经策略处理的 raw prompt，并且 proposal/timeline 显示哪些上下文因预算被截断或转为 unresolved。

- AE7. **可发布 runtime 包的最小接入路径**
  - **Covers:** R23, R26-R31.
  - **Given:** 宿主安装 Agent runtime 包，并在服务端 `.env` 中配置 DeepSeek key 和模型。
  - **When:** 宿主注册包提供的 server handler/plugin，配置 request authorization hook，并把 browser-safe client 注入 Vue 或 React editor shell。
  - **Then:** provider key 只在服务端使用，浏览器 bundle 不包含 server adapter，未授权请求不会调用 provider，runtime 协议版本与 core 不兼容时会显示明确错误，并且 root export 不会把 server/provider 能力带入浏览器入口。

### Success Criteria

- 画布作者可以通过领域 diff 理解 proposal，而不需要查看原始 JSON。
- 生成的 proposal 不能修改用户选区或明确目标区域之外的对象。
- 缺失材料会显示为 unresolved 项，而不是被生成成臆造节点。
- 已接受 proposal 的应用路径可以通过编辑器正常 history 撤销。
- 发布的 editor/core 包继续保持无 provider SDK、AI SDK 和 MCP transport 依赖。
- 真实 provider 请求只接收脱敏且预算受控的 safe context，以及按 host prompt redaction policy 处理后的 prompt。
- Runtime/provider 集成可以从 workspace package 平滑升级为独立 npm 包，不需要重写 core/UI Agent 合同。

### Scope Boundaries

- v1 范围包括文本驱动的画布搭建和整理；图片、图纸、截图、CAD、OCR 和参考解析延后。
- v1 范围包括结构、布局、节点文本、设备 ID 和设备名称；测点绑定、runtime visual rules、runtime datasets 和实时值延后。
- v1 范围包括领域 diff 和安全 timeline 摘要；before/after 缩略图、ghost overlay、JSON diff 和 provider debug log 延后。
- v1 可应用 proposal 不包含删除已有画布对象。
- 直接修改文档 JSON、Konva、Pinia、React state 或编辑器私有内部实现不在范围内。
- 完整多 provider adapter 矩阵不在范围内，但动作面必须保持 provider 中立。
- 真正发布 npm 包、配置 npm publish workflow、支持所有后端框架不是 v1 必做项；但 v1 代码结构必须按可发布包边界预留。

### Dependencies / Assumptions

- 编辑器可以向 Agent runtime 提供安全的受限画布摘要和当前材料目录。
- 宿主应用负责 provider 配置、凭证、重试、限流、业务标识脱敏策略、prompt redaction policy、日志策略和编排细节；`.env` 只在服务端 runtime 中读取。
- 后续规划可以细化校验分类、proposal 分组和 timeline UI 位置，但不能改变上述产品范围。
- 现有 headless/controller 能力是预期应用基础；如果规划发现少量缺失的编辑器自有 actions，可以补足以保持同一用户行为。

### Sources / Research

- `docs/architecture.md` 记录了可序列化状态边界、runtime-only 输入和 Konva canvas 分离。
- `packages/editor-core/README.md` 记录了 core 不包含 AI/MCP/provider 的边界。
- `packages/editor-core/src/headless/index.ts` 暴露了节点、管道、设备信息、几何、层级、runtime datasets 和文档应用等现有 headless actions。
- `packages/editor-react/src/controller/editorController.ts` 展示了 React controller action 边界和 document-change metadata。
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`、`packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts` 和 `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts` 防止 AI/provider/MCP 依赖泄漏。
- `docs/ideation/2026-07-08-ai-agent-canvas-modification-ideation.html` 记录了更宽泛的 ideation 背景和延后方向。
- DeepSeek、OpenAI、Anthropic、Gemini、LangChain、LangGraph 和 MCP 仅作为 runtime/provider 集成面被考虑，不作为 v1 画布动作契约的依赖。

---

## Planning Contract

### Product Contract Preservation

本次计划调整在保持 v1 文本驱动画布搭建/整理范围不变的前提下，新增了 R24-R31 和 AE6-AE7，用于约束真实 provider 演示中的业务标识脱敏、上下文预算、可发布 runtime 包边界、endpoint 授权边界、prompt redaction 和日志脱敏。规划阶段的实现取向是：v1 可运行演示使用真实 DeepSeek provider adapter，但 adapter 只存在于独立 runtime package 形态的 server-only exports 中，不进入发布的 `@ek-aiot/2d-editor-core`、`@ek-aiot/2d-editor` 或 `@ek-aiot/2d-editor-react` 依赖。

### Plan Depth

这是 Deep 级计划。原因是工作横跨 core、Vue shell、React shell、playground server/client、文档和依赖边界测试，并且要在真实 provider 演示与发布包零 provider 依赖之间保持清晰分层。

### Key Technical Decisions

- **KTD1. Core 只拥有确定性 Agent 合同。** `@ek-aiot/2d-editor-core` 增加 Canvas Intent IR、受限上下文、材料匹配、proposal、领域 diff、stale 检测和 proposal executor。它不调用模型，不持有 prompt 模板，不包含 provider adapter。
- **KTD2. Provider adapter 是独立 runtime 包的 server-only 能力。** 首个真实 adapter 以 DeepSeek Chat Completions 为目标，放在 package-shaped `@ek-aiot/2d-editor-agent-runtime` 工作区包中。v1 可以先 `private: true` 不发布 npm，但 package exports 必须拆分 `client`、`server/*` 和 `providers/*`，防止 server adapter 被浏览器 bundle 引入。
- **KTD3. UI 包只接收 provider 中立 runtime client。** Vue/React shell 新增 Agent 审查入口，但它们只消费规范化 run events、proposal 和错误状态。它们不能直接 import DeepSeek、OpenAI SDK、LangChain、LangGraph 或 MCP transport。
- **KTD4. Proposal 应用走 document draft，一次提交。** Executor 在 core headless draft 中复用现有动作生成 next document，UI 层把 next document 作为一次受控变更提交，从而让一次已确认 proposal 对应一次可撤销历史 checkpoint。
- **KTD5. Stale 判断基于目标范围快照。** Proposal 生成时记录目标范围内节点、相关管道、材料目录版本摘要和文档 schemaVersion 的 fingerprint。应用前 fingerprint 不匹配则阻止应用并要求重新生成。
- **KTD6. Pipe 重连是几何重连，不创建隐藏关系模型。** 当前 schema 的管道是 `pipe_path` 几何对象，没有端点引用字段。IR 中可以携带端点节点 ID 用于校验和 diff，但 executor 只通过已有 pipe geometry action 更新路径。
- **KTD7. 节点文本和节点命名分开处理。** `patchNodeText` 继续只作用于文本节点；设备名称走 `patchNodeDeviceInfo`。如 proposal 需要更新 `NodeInstance.name`，补一个 editor-owned `patchNodeName` headless action，避免 raw JSON patch。
- **KTD8. Provider 输出永远再校验。** DeepSeek adapter 产出的 intent JSON 只被视为候选输入。Core compiler 必须重新做材料、范围、几何、删除禁用、runtime 数据禁用和 stale 基线校验。
- **KTD9. Timeline 展示脱敏摘要。** Provider 原始响应、完整 prompt、reasoning 内容、API key、binding runtime values 和 dataset 响应不进入 UI timeline。可见 timeline 只展示阶段、数量、错误分类和 unresolved 摘要。
- **KTD10. DeepSeek schema profile 独立维护。** Provider schema 不从 TypeScript union 盲目直出。Playground adapter 要维护 DeepSeek 兼容的 schema profile，默认使用非严格 tool/JSON 模式加本地 validator；如启用 strict tool calling，必须切换到 DeepSeek beta base URL，并只使用其支持的 JSON Schema 子集。
- **KTD11. Safe context 先脱敏再预算裁剪。** Core context builder 接收宿主 redaction policy 与 budget policy，先 mask/omit 业务标识，再按节点、材料、外部上下文和字符预算裁剪。裁剪结果必须携带可展示的 warning/unresolved，不把信息静默丢给 provider。
- **KTD12. Proposal 绑定生成时目标快照，不依赖 live selection。** UI 生成 proposal 后保存 target fingerprint 和 target summary。应用时只验证快照，不重新解释当前选区；应用成功后 Agent flow 清空或显式重置当前选择状态，避免用户继续基于过期选区操作。
- **KTD13. `.env` 是服务端配置，不是浏览器集成机制。** 可发布 runtime 包可以提供默认 env 解析和 `.env.example`，但 provider key 只允许在 server handler/plugin 中读取。前端接入的最小形态是安装包、注册 server handler/plugin、注入 browser-safe client，而不是纯浏览器只填 `.env`。
- **KTD14. Agent runtime 协议必须版本化。** Runtime client、server handler 和 core proposal compiler 交换 `agentRuntimeProtocolVersion` 与 `canvasIntentIrVersion`。版本不兼容时在 UI 显示 `agent_runtime_incompatible`，并且 server 不调用 provider。
- **KTD15. Runtime endpoint 安全交给宿主显式授权。** Package 提供 request guard 与 `authorizeRequest` hook。Playground/dev 可以使用本地受限默认策略；面向生产的 npm 接入文档必须要求宿主接入自身认证/授权，否则 endpoint 不应开放。
- **KTD16. Runtime client 与协议类型只有一个权威来源。** `AgentRuntimeClient`、request/response shape、normalized timeline event 和协议版本类型由 `@ek-aiot/2d-editor-core` 的 public Agent contract 定义。Runtime package 只能 import/re-export/implement 这些类型，不能在 `src/protocol.ts` 或 `src/client` 中重新定义一份平行协议。
- **KTD17. Runtime package root export 必须 browser-safe 或不存在。** Server handler 和 provider adapter 只能从显式 subpath 导入，例如 `./server/node`、`./server/vite`、`./providers/deepseek`。如果保留 root export，它只能导出 browser-safe client 和 pure types，不能触发 env 读取、Node-only import 或 provider adapter import。
- **KTD18. Prompt redaction 和日志脱敏独立于 safe context redaction。** Safe context redaction 只处理结构化画布摘要，不能覆盖用户自然语言 prompt 中的业务标识。Runtime server 在 provider call 前应用 host `redactPrompt`/prompt policy，并通过 sanitized logger 输出诊断；raw prompt、完整 safe context、raw provider response 和 headers 默认不落盘、不进 timeline、不回传浏览器。

### High-Level Technical Design

```mermaid
flowchart LR
  subgraph Runtime["Agent Runtime Package / 宿主服务端"]
    Provider["DeepSeek Provider Adapter"]
    Server["Agent API Endpoint"]
    Client["Browser-safe Runtime Client"]
  end

  subgraph Packages["Editor/Core Packages"]
    Core["editor-core: IR + proposal + executor"]
    Vue["Vue EditorShell: Agent Drawer"]
    React["ReactEditorShell: Agent Drawer"]
  end

  Provider --> Server
  Server --> Client
  Client --> Vue
  Client --> React
  Vue --> Core
  React --> Core
  Core --> Vue
  Core --> React
```

```mermaid
sequenceDiagram
  participant U as 画布作者
  participant UI as Vue/React Agent Drawer
  participant Core as Core Agent Surface
  participant Host as Runtime Package API
  participant DS as DeepSeek
  participant Exec as Editor Executor

  U->>UI: 输入自然语言并选择目标范围
  UI->>Core: 构建脱敏且预算受控的 safe context
  UI->>Host: prompt + safe context metadata
  Host->>Host: authorize + protocol check + prompt redaction + safe logger
  Host->>DS: Chat Completions + schema profile
  DS-->>Host: candidate intents
  Host-->>UI: 脱敏 timeline + candidate intents
  UI->>Core: compile proposal
  Core-->>UI: domain diff + unresolved + fingerprint
  U->>UI: 确认应用
  UI->>Core: verify fingerprint + build next document
  Core->>Exec: editor-owned actions on draft
  Exec-->>UI: next document
  UI-->>U: 一次 history checkpoint 后更新画布
```

### System-Wide Impact

- **Public API:** `@ek-aiot/2d-editor-core` 会新增 provider 中立 Agent 类型和函数；Vue/React 包会新增可选 runtime client prop、Agent drawer UI 和 apply proposal 入口。
- **Package boundaries:** `@ek-aiot/2d-editor-core`、`@ek-aiot/2d-editor` 和 `@ek-aiot/2d-editor-react` 继续只依赖 workspace core 和框架 peer deps。真实 provider adapter 只能在 `@ek-aiot/2d-editor-agent-runtime` 的 server-only exports 中出现；Vue/React playground 可以依赖该 workspace package 做演示，但发布的 editor/core 包不能依赖它。
- **History behavior:** 一次 proposal 应用必须可由一次 undo 回退。React controller 可用 `applyDocument` 的 checkpoint policy；Vue store 需要在 apply 前显式 checkpoint。
- **Selection behavior:** Proposal 应用以生成时 target snapshot 为准，不读取实时 selected IDs；应用成功后 Vue/React Agent flow 必须清空或重置选择状态，并用测试锁住该行为。
- **Security posture:** Safe context 不包含 runtime values、dataset test responses、cookies、authorization header resolved values 或 provider secrets；业务标识通过 host redaction policy 控制，provider payload 还必须通过 budget policy 裁剪。Prompt、logs 和 diagnostics 另走 runtime server 的 prompt redaction/safe logger 策略，不能假设 safe context 脱敏会覆盖自然语言输入。
- **Docs posture:** 旧 `docs/agent-integration.md` 引用必须恢复为新 v1 边界文档，避免 README 指向不存在或过期的 Agent 说明。

### Assumptions

- Vue 和 React 包都要提供 Agent 审查入口，因为仓库当前同时发布两套 editor shell。
- Playground 的真实 provider demo 需要覆盖默认 Vue playground 和 React playground host wiring。为避免未来从 `apps/*` 迁移到 `packages/*`，v1 runtime 直接放在 `packages/editor-agent-runtime`，但 package 可以先标记为 `private: true`，独立 npm 发布作为后续 release gate。
- DeepSeek v1 adapter 默认目标模型可设为 `deepseek-v4-pro`，但必须允许用环境变量覆盖，便于后续切到 `deepseek-v4-flash` 或其他 OpenAI-compatible provider。
- CI 和单元测试不需要真实 provider key；provider adapter 测试通过 stubbed `fetch` 和 stubbed env 完成。
- Playground 默认只使用演示数据；接入真实业务画布时，宿主必须显式配置 redaction policy 和 prompt redaction policy 后才允许发送设备 ID、设备名称、节点名称、材料名称或 prompt 中出现的业务标识。

### Risks & Mitigations

- **Provider 输出不稳定：** 使用 tool call 或 JSON 输出只降低解析风险，不能替代本地校验。Core compiler 必须能把非法 intent 转成 validation issue 或 unresolved。
- **DeepSeek schema 兼容性漂移：** DeepSeek strict tool calling 是 beta 且 schema 子集受限。默认路径不能依赖 strict；adapter 需要 schema profile 测试覆盖 strict/non-strict 两种配置和本地 validator 回退。
- **真实 provider demo 暴露敏感信息：** Server 端只返回脱敏 timeline 和候选 intent，不返回原始 response、prompt、headers 或 reasoning 内容；safe context 发送前必须应用 redaction policy，prompt 发送前必须应用 prompt redaction policy，logger 默认不得输出 raw payload。
- **Runtime endpoint 被滥用消耗 key：** Same-origin 不是足够的消费保护。Server handler/plugin 需要校验 Host/Origin、限制 body size、设置 provider timeout、提供轻量 rate limit，并暴露宿主 `authorizeRequest` hook；生产缺少 hook 时 fail closed，playground/dev 只有显式 `allowUnauthenticatedDev: true` 时才允许本地受限默认策略。
- **上下文过大导致成本和质量退化：** Safe context builder 必须有默认预算，超预算内容进入 warning/unresolved，测试覆盖大画布和大材料目录。
- **过早发布 runtime 包导致兼容承诺过重：** v1 可以实现 package-shaped workspace package 但保持 `private: true`，先用 protocol version、root/subpath exports guard、docs 和 playground smoke 证明边界，再单独做 npm 发布 gate。
- **“只填 `.env`”误导用户把 key 放进前端：** 文档和 package API 必须明确 `.env` 只由 server handler/plugin 读取；browser client 只拿 endpoint 和 protocol metadata。
- **Undo 粒度退化：** 如果 executor 逐 action 写入 live store，会产生多次 undo。必须先在 draft 生成 next document，再一次性提交。
- **管道端点语义不足：** 当前 schema 没有 pipe endpoint relation，重连校验依赖 IR 端点 ID 与几何点。diff 文案要说明是“重连路径”，不能暗示新增持久关系模型。
- **旧 Agent 残留误导实现：** 旧 README、tsconfig/vitest include 和 React 样式中有 Agent 痕迹。清理范围只服务新 v1，不恢复被移除的 `@ek-aiot/2d-editor-agent` 或外部 MCP server。

### Sequencing

1. 先做 core IR/context/proposal/executor，拿 package-level tests 锁住动作边界。
2. 再接 Vue 和 React UI，保证两个 shell 都能展示 timeline、domain diff、unresolved、stale 和 apply 禁用态。
3. 再做 package-shaped runtime 和 DeepSeek provider adapter，让 Vue/React playground 通过同一 runtime client 注入 UI。
4. 最后补文档、旧残留清理、依赖边界测试和全仓验证。

### Sources / Research

- `docs/architecture.md`: Store/Headless 是可序列化 source of truth，Konva 只在 canvas 层。
- `packages/editor-core/src/types/schema.ts`: `EditorDocument`、`MaterialItem`、`NodeInstance`、`PipeGeometryData` 的当前 schema 边界。
- `packages/editor-core/src/headless/index.ts`: 现有 node、pipe、visual、document、history actions。
- `packages/editor-react/src/controller/editorController.ts`: React controller 的 `applyDocument`、history policy 和 action wrapping。
- `packages/editor/src/stores/editor/actions/document.actions.ts`: Vue store 的 document apply 行为。
- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`: core 无 AI/provider/MCP 依赖的边界测试。
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts` 和 `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`: 发布包依赖外部化 guard。
- DeepSeek Chat Completions API: `https://api-docs.deepseek.com/api/create-chat-completion`。
- DeepSeek Tool Calls guide: `https://api-docs.deepseek.com/guides/function_calling`。

---

## Implementation Units

### U1. Core Agent Contracts, Safe Context, and IR

**Goal:** 在 core 中定义 provider 中立的 Agent 合同，让宿主和 UI 可以交换安全上下文、candidate intents、timeline event、validation issue 和 unresolved item。

**Requirements:** R1-R12, R18-R20, R23-R31.

**Dependencies:** 无。

**Files:**

- `packages/editor-core/src/agent/types.ts`
- `packages/editor-core/src/agent/context.ts`
- `packages/editor-core/src/agent/scope.ts`
- `packages/editor-core/src/agent/materials.ts`
- `packages/editor-core/src/agent/redaction.ts`
- `packages/editor-core/src/agent/budget.ts`
- `packages/editor-core/src/agent/protocol.ts`
- `packages/editor-core/src/agent/runtime.ts`
- `packages/editor-core/src/agent/timeline.ts`
- `packages/editor-core/src/agent/index.ts`
- `packages/editor-core/src/index.ts`
- `packages/editor-core/src/agent/__tests__/agent-context.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-context-redaction.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-context-budget.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-protocol.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-intent-validation.test.ts`

**Approach:**

- 定义 `CanvasIntent` discriminated union，覆盖新增材料节点、移动节点、新增管道、重连管道、设置文本、设置节点名称、设置设备信息，以及不可应用请求的 unresolved 表达。
- 定义 `AgentCanvasContext`，从 `EditorDocument`、当前材料目录和目标范围生成安全摘要。摘要可包含节点 ID、类型、脱敏后的名称、visual bbox、材料 type/脱敏名称/脱敏 category、选区/目标 rect 和只读外部上下文，但不包含 runtime values、dataset response、provider secrets 或 Konva 实例。
- 定义目标范围类型，支持 selected node IDs 和 explicit world rect。范围校验必须能判断节点是否在范围内、管道是否受影响，以及跨范围管道应被跳过。
- 定义材料匹配结果类型，使用当前材料目录的 `type` 作为最终可执行 key，材料缺失或不确定时只产生 unresolved。
- 定义 `AgentContextRedactionPolicy`，支持对节点名称、设备 ID、设备名称、材料名称、材料分类和额外业务上下文分别 `include`、`mask` 或 `omit`。默认策略对显式业务标识保守处理，playground demo 可以在仅使用演示数据时显式放开。
- 定义 `AgentContextBudgetPolicy`，限制范围内节点数、范围外上下文节点数、材料数、timeline summary 字符数和总 prompt context 字符数。超预算内容输出 `context_budget_exceeded` warning，并把被省略的材料/节点摘要计入 unresolved 或 skipped summary。
- 定义 `AgentRuntimeClient`、runtime request/response、normalized event、`agentRuntimeProtocolVersion` 与 `canvasIntentIrVersion`，并提供版本兼容检查类型，供 runtime package、UI 和 core proposal compiler 在不兼容时返回 `agent_runtime_incompatible`。
- `AgentRuntimeClient` 和 protocol 类型必须从 core public Agent contract 导出；后续 runtime package 的 `src/protocol.ts` 只能 re-export 或实现这些类型，不能复制一份平行定义。
- 定义 provider 中立 timeline event 和 safe tool summary。这里的 “tool” 是运行时可见步骤摘要，不是 MCP tool，也不是 provider 原始 event。
- 从 `packages/editor-core/src/index.ts` 导出明确 public 的 agent 类型和函数，避免下游 import 内部路径。

**Test Scenarios:**

- 从包含 runtime datasets 和 binding values 的输入构建 safe context，输出中不包含 runtime value、dataset response 或 secrets。
- redaction policy 为默认值时，设备 ID、设备名称、真实节点名称和业务上下文标识不会原样出现在 provider context。
- redaction policy 显式 include 演示字段时，字段可被发送，但 timeline summary 仍不能暴露完整 prompt 或 provider payload。
- 大画布和大材料目录超过 budget 时，context 被稳定裁剪，并产生可展示的 `context_budget_exceeded` warning/unresolved。
- runtime protocol version 或 Canvas Intent IR version 不匹配时，兼容检查返回 typed issue，不进入 provider 调用或 proposal apply。
- Runtime package client 入口的 type-level contract test 能证明其 `propose` request/response 与 core `AgentRuntimeClient` 兼容。
- 目标范围为选中节点时，范围内节点可写，范围外节点只读。
- 目标范围为 rect 时，完整落入 rect 的节点可写，跨范围管道被标记为 risky/read-only。
- 材料目录匹配成功时返回 material type；缺失或多义时返回 unresolved。
- 非 v1 intent kind、删除 intent、runtime binding intent 和 raw JSON patch intent 被拒绝。

**Verification:**

- `pnpm -C packages/editor-core test -- agent-context`
- `pnpm -C packages/editor-core test -- agent-intent-validation`
- `pnpm -C packages/editor-core typecheck`

### U2. Core Proposal Compiler, Domain Diff, Stale Check, and Executor

**Goal:** 把 candidate intents 编译成可审查 proposal，并在用户确认后通过 editor-owned draft executor 生成 next document。

**Requirements:** R5-R17, R21-R22.

**Dependencies:** U1.

**Files:**

- `packages/editor-core/src/agent/proposal.ts`
- `packages/editor-core/src/agent/diff.ts`
- `packages/editor-core/src/agent/deviceInfoValidation.ts`
- `packages/editor-core/src/agent/fingerprint.ts`
- `packages/editor-core/src/agent/apply.ts`
- `packages/editor-core/src/headless/node.ts`
- `packages/editor-core/src/headless/index.ts`
- `packages/editor-core/src/index.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-compiler.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-apply.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-stale.test.ts`

**Approach:**

- `compileAgentProposal` 接收 safe context、candidate intents、当前 document 和 materials，输出 proposal、domain diff、validation issues、unresolved items 和 target fingerprint。
- 领域 diff 分组为新增设备、移动设备、新增管道、重连管道、文本/名称/设备信息变更、unresolved 和风险提示。diff 不暴露 raw JSON。
- Proposal 记录生成时 target summary，包括 selected node IDs 或 explicit rect、范围内节点摘要、受影响管道摘要和材料目录摘要。后续应用只使用该 snapshot 做 stale 校验，不重新读取 live selection 解释目标范围。
- Stale fingerprint 覆盖 schemaVersion、目标范围内节点摘要、受影响管道摘要和材料目录摘要。应用前重新计算 fingerprint，不一致则返回 stale，不写 document。
- `applyAgentProposalToDocument` 创建 headless draft，按 proposal steps 调用已有 headless actions，必要时新增 `patchNodeName` action。函数返回 next document 和 apply summary，不直接修改 Vue/React live state。
- 设置设备 ID/名称必须经过 editor-owned validation policy。默认至少校验空值、长度、非法字符和目标文档内重复 ID；不合规的设备信息进入 validation issue/unresolved，不能直接写入 document。
- 删除 intent、范围外移动、跨范围重连、未知材料创建和 runtime 数据相关 intent 必须进入 validation issue 或 unresolved，不能进入 applicable steps。
- 如果某一步在 draft executor 中失败，返回 apply failure，不提交部分 next document。

**Test Scenarios:**

- 小型泵站 intent 生成新增节点、管道、文本/设备信息 diff，且原 document 不变。
- 缺失冷却塔材料只产生 unresolved，不产生 placeholder 节点。
- 范围外节点移动和跨范围 pipe 重连被跳过并出现在风险/validation 中。
- 删除请求不进入 applicable steps。
- 设置重复设备 ID、超长设备名称或非法字符设备 ID 时，proposal 产生 validation issue/unresolved，不写入对应字段。
- 应用前目标节点被手动移动后，proposal stale 且不返回 next document。
- Proposal 生成后 live selection 改变但目标范围文档内容未变时，apply 仍按生成时 target snapshot 校验；如果文档内容变更则 stale。
- 应用成功后 next document 能通过 headless undo/checkpoint 模拟回退。

**Verification:**

- `pnpm -C packages/editor-core test -- agent-proposal`
- `pnpm -C packages/editor-core test -- node-business-actions`
- `pnpm -C packages/editor-core test -- pipe-commit-actions`
- `pnpm -C packages/editor-core typecheck`

### U3. Vue EditorShell Agent Review Entry

**Goal:** 在 Vue editor shell 中提供 Agent drawer，接入 host-injected runtime client，展示 timeline、领域 diff、unresolved 和 apply/stale 状态。

**Requirements:** R1-R4, R13-R31.

**Dependencies:** U1, U2.

**Files:**

- `packages/editor/src/app/EditorShell.vue`
- `packages/editor/src/app/components/EditorToolbar.vue`
- `packages/editor/src/app/components/AgentDrawer.vue`
- `packages/editor/src/app/composables/useAgentReview.ts`
- `packages/editor/src/stores/editor/actions/agent.actions.ts`
- `packages/editor/src/stores/editor/actions/index.ts`
- `packages/editor/src/types/ui.ts`
- `packages/editor/src/i18n/messages.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/__tests__/editor-agent-review.test.ts`
- `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`

**Approach:**

- `EditorShell` 增加可选 provider 中立 `agentRuntime` prop。未提供时不显示 Agent 入口，避免破坏现有宿主。
- Agent drawer 只在 edit mode 允许运行和应用 proposal。preview/display 可以查看只读状态或直接禁用入口。
- Drawer 要覆盖 idle、running、partial proposal、provider error、not configured、agent runtime incompatible、stale、applied 和 rejected 状态，并具备 dialog 语义、Escape 关闭、焦点返回和键盘可达的 confirm/cancel 操作。
- Run flow 从 store 导出 document、materials、selected IDs 和目标区域，调用 core safe context builder，并传入 host/runtime 配置的 redaction policy 与 budget policy，再调用 `agentRuntime.propose` 获取 normalized events/intents，最后用 core compiler 生成 proposal。
- Drawer 主视图展示 timeline 和 domain diff；工具摘要默认折叠；unresolved 与 applicable diff 分开展示。
- Drawer 需要展示 safe context 脱敏/预算 warning，包括被省略的材料或范围外上下文数量，但不得展示完整 provider payload。
- Apply flow 先调用 core stale check 和 draft executor，再在 Vue store 中 checkpoint 一次并 `applyDocument(nextDocument)`。失败或 stale 时不写 store；应用成功后显式保持 Vue `applyDocument` 的清空选区行为，并让 proposal target snapshot 与 live selection 解耦。
- 旧 i18n 中已有 Agent 文案可复用或收敛，但不要保留指向旧 Agent package/server 的概念。

**Test Scenarios:**

- 未提供 `agentRuntime` 时，现有 EditorShell 行为和 toolbar 测试不变。
- edit mode 提供 runtime 时，用户可以输入 prompt，看到 timeline 和 proposal，确认后 document 更新。
- preview/display mode 不允许 apply proposal。
- Provider running、not configured、agent runtime incompatible、error、stale 和 applied 状态都有可断言 UI。
- Agent drawer 可通过键盘打开、关闭和确认，关闭后焦点回到入口按钮。
- Runtime 返回 unresolved 时，drawer 展示 unresolved，且可应用 steps 仍可确认。
- Safe context 超预算时，drawer 展示预算 warning，仍允许用户审查可应用 proposal。
- Proposal 生成后用户手动改动目标范围，apply 显示 stale 并保持 document 不变。
- Proposal 生成后用户改变当前选区但未修改目标范围文档内容，confirm 仍按原 target snapshot 应用；应用后选区被清空或重置。

**Verification:**

- `pnpm -C packages/editor test -- editor-agent-review`
- `pnpm -C packages/editor test -- editor-store-headless-panel-parity`
- `pnpm -C packages/editor typecheck`

### U4. ReactEditorShell Agent Review Entry

**Goal:** 在 React editor shell 中提供与 Vue 等价的 Agent drawer 和 proposal apply 行为，复用同一 core Agent 合同。

**Requirements:** R1-R4, R13-R31.

**Dependencies:** U1, U2.

**Files:**

- `packages/editor-react/src/ReactEditorShell.tsx`
- `packages/editor-react/src/components/EditorToolbar.tsx`
- `packages/editor-react/src/components/AgentDrawer.tsx`
- `packages/editor-react/src/hooks/useAgentReview.ts`
- `packages/editor-react/src/controller/editorController.ts`
- `packages/editor-react/src/i18n/messages.ts`
- `packages/editor-react/src/style.css`
- `packages/editor-react/src/index.ts`
- `packages/editor-react/src/__tests__/editor-agent-review.test.tsx`
- `packages/editor-react/src/__tests__/editor-controller.test.ts`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`

**Approach:**

- `ReactEditorShellProps` 增加可选 provider 中立 `agentRuntime`。未提供时不渲染 Agent 入口。
- Drawer 要覆盖 idle、running、partial proposal、provider error、not configured、agent runtime incompatible、stale、applied 和 rejected 状态，并具备 dialog 语义、Escape 关闭、焦点返回和键盘可达的 confirm/cancel 操作。
- Agent drawer 使用 controller snapshot、materials 和 selected IDs 构建 safe context，并传入 host/runtime 配置的 redaction policy 与 budget policy。应用时调用 core draft executor，并使用 `controller.applyDocument(nextDocument, { source: "host", historyPolicy: CHECKPOINT })` 形成一次 undo。
- Drawer 需要展示 safe context 脱敏/预算 warning，包括被省略的材料或范围外上下文数量，但不得展示完整 provider payload。
- 应用成功后 Agent flow 清空或重置 React 当前选择状态；proposal apply 不依赖 live selection，只依赖生成时 target snapshot 与 stale fingerprint。
- React 样式中已有 `ek-editor-react__agent-*` 残留可以复用，但必须对齐当前 UI，不保留旧 diff/debug 语义。
- React tests 要覆盖 controller revision/document-change meta，保证 Agent apply 是一次 document change。
- React public API 只暴露 provider 中立类型，不暴露 playground adapter 或 DeepSeek 配置。

**Test Scenarios:**

- 未提供 `agentRuntime` 时，React shell toolbar/canvas/panel 行为不变。
- Runtime 成功返回 candidate intents 后，drawer 显示 timeline、domain diff、unresolved 和 confirm action。
- Safe context 超预算时，drawer 展示预算 warning，仍允许用户审查可应用 proposal。
- Provider running、not configured、agent runtime incompatible、error、stale 和 applied 状态都有可断言 UI。
- Agent drawer 可通过键盘打开、关闭和确认，关闭后焦点回到入口按钮。
- Confirm 后 `onDocumentChange` 只收到一次 apply document meta，undo 可以回到应用前 document。
- Proposal 生成后用户改变当前选区但未修改目标范围文档内容，confirm 仍按原 target snapshot 应用；应用后选区被清空或重置。
- Stale proposal 和 preview/display mode 禁止应用。
- Bundle externalization 测试确认 React package 没有 provider SDK、AI SDK、MCP SDK 或 `@ek-aiot/2d-editor-agent-runtime` 依赖。

**Verification:**

- `pnpm -C packages/editor-react test -- editor-agent-review`
- `pnpm -C packages/editor-react test -- editor-controller`
- `pnpm -C packages/editor-react test -- editor-react-bundle-externalization`
- `pnpm -C packages/editor-react typecheck`

### U5. Publishable-Shaped Agent Runtime Package and DeepSeek Demo

**Goal:** 用 package-shaped runtime 打通真实 DeepSeek 演示，并让该 runtime 后续可以独立发布为 npm 包，而不需要重写 core/UI Agent 合同。

**Requirements:** R18-R31.

**Dependencies:** U1, U2, U3, U4.

**Files:**

- `packages/editor-agent-runtime/package.json`
- `packages/editor-agent-runtime/src/client/createAgentRuntimeClient.ts`
- `packages/editor-agent-runtime/src/server/agentHandler.ts`
- `packages/editor-agent-runtime/src/server/nodeAgentHandler.ts`
- `packages/editor-agent-runtime/src/server/promptRedaction.ts`
- `packages/editor-agent-runtime/src/server/requestGuards.ts`
- `packages/editor-agent-runtime/src/server/safeLogger.ts`
- `packages/editor-agent-runtime/src/server/viteAgentPlugin.ts`
- `packages/editor-agent-runtime/src/provider/types.ts`
- `packages/editor-agent-runtime/src/provider/deepseekSchemaProfile.ts`
- `packages/editor-agent-runtime/src/provider/deepseekAdapter.ts`
- `packages/editor-agent-runtime/src/protocol.ts`
- `packages/editor-agent-runtime/src/index.ts`
- `packages/editor-agent-runtime/src/__tests__/client-entry-boundary.test.ts`
- `packages/editor-agent-runtime/src/__tests__/deepseekSchemaProfile.test.ts`
- `packages/editor-agent-runtime/src/__tests__/deepseekAdapter.test.ts`
- `packages/editor-agent-runtime/src/__tests__/nodeAgentHandler.test.ts`
- `packages/editor-agent-runtime/src/__tests__/promptRedaction.test.ts`
- `packages/editor-agent-runtime/src/__tests__/safeLogger.test.ts`
- `packages/editor-agent-runtime/src/__tests__/viteAgentPlugin.test.ts`
- `apps/playground/package.json`
- `apps/playground/vite.config.ts`
- `apps/playground/tsconfig.node.json`
- `apps/playground/vitest.config.ts`
- `apps/playground/src/App.vue`
- `apps/playground/src/__tests__/playground-agent-host.test.ts`
- `apps/react-playground/package.json`
- `apps/react-playground/vite.config.ts`
- `apps/react-playground/src/App.tsx`
- `apps/react-playground/src/__tests__/app-host-wiring.test.tsx`

**Approach:**

- 新增 workspace package `packages/editor-agent-runtime`，包名预留为 `@ek-aiot/2d-editor-agent-runtime`。v1 可以在 `package.json` 中保持 `private: true`，但目录结构、exports、README 和测试按未来 npm 发布包设计。
- Package exports 至少拆成 `./client`、`./server/node`、`./server/vite` 和 `./providers/deepseek`。`./client` 必须 browser-safe；`./server/*` 和 `./providers/*` 才能读取 env、创建 provider adapter 或使用 Node-only 能力。Root export 缺省不开放；如果保留 root export，只能导出 `./client` 等价能力和 core-compatible pure types。
- Runtime package 直接 import core public `AgentRuntimeClient`、protocol request/response 和 version 类型；`src/protocol.ts` 只做 re-export/compat helper，不重新声明 wire protocol。增加 type-level contract test 防止 runtime client 与 core contract 漂移。
- Provider interface 暴露 `runCanvasProposal`，输入为 redacted prompt、safe context、locale、协议版本和 adapter config，输出为 normalized timeline events 和 candidate intents。Raw prompt 只允许停留在 host server 边界内，并在 provider call 前经过 prompt redaction policy。
- DeepSeek adapter 使用 native `fetch` 调用 `https://api.deepseek.com/chat/completions`，默认模型来自 `EK_AGENT_MODEL`，未设置时可用 `deepseek-v4-pro`。API key 从 server-only `DEEPSEEK_API_KEY` 读取，base URL 可用 `EK_AGENT_BASE_URL` 覆盖；playground 可以继续用本地 env alias 映射，但 package 文档使用通用 `EK_AGENT_*` 命名。
- 请求使用 DeepSeek schema profile 来约束 candidate intents：默认路径使用 `response_format: { type: "json_object" }` 加明确 JSON-only system instruction，或非严格 tool call；不把 TS union 直接生成 provider schema。无论 provider 返回什么，client 侧仍交给 core compiler 重新校验。
- 如显式启用 strict tool calling，配置必须切到 DeepSeek beta base URL，并使用 provider 支持的 schema 子集：object properties 全部 required、`additionalProperties: false`、不使用 `minLength`/`maxLength`/`minItems`/`maxItems` 等 DeepSeek strict 不支持约束。
- 请求默认显式设置 `thinking: { type: "disabled" }`，除非 `EK_AGENT_ENABLE_THINKING=1`。即使 provider 返回 reasoning 字段，也只记录“provider completed”之类脱敏 timeline，不转发 chain-of-thought。
- `agentHandler` 使用标准 Web `Request`/`Response` 作为框架无关核心；`nodeAgentHandler` 和 `viteAgentPlugin` 只是适配层。这样 v1 先支持 playground/Vite，后续 Express/Next/其他服务端适配不需要复制 provider 逻辑。
- Vite plugin 暴露 endpoint，例如 `/api/agent/propose`。Endpoint 必须 POST-only、校验 Host/Origin、限制 JSON body size、设置 provider timeout，并提供轻量 per-process rate limit。Server handler/plugin 接收宿主 `authorizeRequest` hook；生产环境缺少 hook 时初始化失败或所有请求返回 `agent_unauthorized` 且不调用 provider；playground/dev 只有显式 `allowUnauthenticatedDev: true` 时才允许本地受限默认策略。缺少 key 或模型配置时返回 `agent_not_configured`，UI 显示不可用状态但 app 仍可启动。
- Endpoint 只接受已经由 core builder 生成的 safe context；如果 browser payload 超过 body size、缺少 budget/redaction metadata 或协议版本不兼容，返回脱敏错误，不把 payload 转发给 provider。
- Endpoint 在 provider call 前应用 host `promptRedactionPolicy`/`redactPrompt` hook。默认策略可以保留语义但 mask 明显业务标识；`allowRawPromptForDemo` 只能用于演示数据，并且必须在 README 中标注不能用于生产。
- Runtime 提供 sanitized logger/diagnostics hook。默认 logger 不记录 raw prompt、完整 safe context、raw provider response、headers、authorization、API key 或 reasoning；所有错误返回只包含 typed error code、阶段、脱敏 message 和 correlation id。
- Runtime package 的最小接入口径是“安装包 + 注册 server handler/plugin + 填服务端 `.env` + 注入 browser-safe client”。不要在文档或 API 命名中暗示浏览器端只填 `.env` 即可安全接入。
- Vue playground 和 React playground 都通过同一个 runtime client 注入各自 shell。测试用 stubbed fetch，不访问真实 DeepSeek。
- 清理旧 `apps/playground/tsconfig.node.json`、`apps/playground/vitest.config.ts` 中指向已删除 `src/agent` 的 include，改为新的 package runtime 路径。

**Test Scenarios:**

- DeepSeek schema profile 输出 DeepSeek 兼容 schema；strict 模式使用 beta base URL、required/all-properties 和 `additionalProperties: false`，并拒绝 unsupported schema constraints。
- DeepSeek adapter 在 env 完整时发送正确 endpoint、model、authorization header、`response_format`/tool schema 和 explicit JSON instruction。
- DeepSeek adapter 默认发送 `thinking: { type: "disabled" }`；只有设置 `EK_AGENT_ENABLE_THINKING=1` 时才允许开启 thinking，但 reasoning 内容仍不会进入 runtime response、timeline 或日志。
- DeepSeek adapter 对非 2xx、超时、malformed JSON、无 tool call 和 finish_reason length 返回脱敏错误。
- Prompt redaction hook 会在 provider call 前执行；默认策略不会把明显业务标识原样发给 provider，显式 `allowRawPromptForDemo` 只在演示配置下生效。
- Provider 原始 response、raw prompt、authorization header、完整 safe context 和 reasoning 内容不会出现在 runtime response、browser timeline、server diagnostics 或 stub logger 输出。
- Node handler/Vite endpoint 拒绝非 POST、未授权、不匹配 Host/Origin、超大 body、缺少 safe context metadata、协议版本不兼容和超过 rate limit 的请求，且这些请求不会调用 provider fetch。
- Production 模式缺少 `authorizeRequest` 时，handler/plugin 初始化失败或请求返回 `agent_unauthorized`，不会退化为无鉴权 endpoint；dev 无鉴权必须显式 `allowUnauthenticatedDev: true`。
- Browser client import path 不包含 provider adapter、server endpoint、API key env 读取或 Node-only 代码。
- Package exports 测试证明 root export 缺省 absent 或 browser-safe-only，`./client` 不会 import `./server/*` 或 `./providers/*`，并且 editor/core/UI 包不依赖 `@ek-aiot/2d-editor-agent-runtime`。
- 缺少 `DEEPSEEK_API_KEY` 时 endpoint 返回 not configured，两个 playground 仍能加载 editor。
- Vue playground 和 React playground 都能通过 injected runtime 触发 proposal flow，测试中用 stubbed response 生成 pump station proposal。

**Verification:**

- `pnpm -C packages/editor-agent-runtime test`
- `pnpm -C packages/editor-agent-runtime typecheck`
- `pnpm -C apps/playground test -- playground-agent-host`
- `pnpm -C apps/react-playground test -- app-host-wiring`
- `pnpm -C apps/playground typecheck`
- `pnpm -C apps/react-playground typecheck`

### U6. Docs, Public API Guardrails, and Legacy Agent Cleanup

**Goal:** 让文档、导出和依赖边界与新 v1 Agent 动作面一致，清理旧 Agent 残留造成的误导。

**Requirements:** R20, R23-R31.

**Dependencies:** U1-U5.

**Files:**

- `docs/agent-integration.md`
- `docs/agent-runtime-package.md`
- `docs/agent-release-guardrails.md`
- `docs/examples/agent/README.md`
- `docs/examples/agent-runtime/README.md`
- `docs/README.md`
- `docs/data-protocol.md`
- `packages/editor-core/README.md`
- `packages/editor/README.md`
- `packages/editor-react/README.md`
- `apps/playground/README.md`
- `apps/react-playground/README.md`
- `packages/editor-agent-runtime/README.md`
- `packages/editor-agent-runtime/.env.example`
- `packages/editor-core/src/__tests__/runtime-dependency-boundary.test.ts`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- `packages/editor-agent-runtime/src/__tests__/package-exports-boundary.test.ts`
- `apps/react-playground/src/__tests__/dependency-boundary.test.ts`

**Approach:**

- 新建或恢复 `docs/agent-integration.md`，说明三层边界：core provider-neutral action surface、UI review entry、host/playground provider adapter。
- 新建 `docs/agent-runtime-package.md`，说明未来 npm 包目标、server/client exports、root export 安全策略、服务端 `.env` 口径、最小 Vite 接入和非 Vite server handler 接入。
- 新建 `docs/agent-release-guardrails.md`，列出发布包禁止依赖、safe context 禁止字段、业务标识 redaction policy、prompt redaction policy、上下文 budget policy、safe logger/diagnostics 脱敏规则、timeline 脱敏规则和真实 provider demo 的 env 配置。
- 新建 `docs/examples/agent/README.md`，给出 host-injected runtime 的最小集成示例，示例不包含真实 key。
- 新建 `docs/examples/agent-runtime/README.md`，给出 package-shaped runtime 的最小接入示例：安装包、注册 server handler/plugin、填写服务端 `.env`、注入 browser-safe client。
- 新建 `packages/editor-agent-runtime/.env.example`，只列 server-only 变量，例如 `DEEPSEEK_API_KEY`、`EK_AGENT_MODEL`、`EK_AGENT_BASE_URL`、`EK_AGENT_ENABLE_THINKING`。
- 更新 README 和 data protocol 文档，移除旧 “external MCP server/old agent package” 叙事，保留未来可扩展说明。
- 更新依赖边界测试，继续禁止 `@ek-aiot/2d-editor-agent`、provider SDK、AI SDK、MCP SDK 进入 editor/core 发布包；允许 `@ek-aiot/2d-editor-agent-runtime` 作为独立 runtime package 存在，但禁止 editor/core/UI 包依赖它。
- 文档必须明确：真实 DeepSeek adapter 是 runtime package 的 server-only 能力，不是 editor/core 包的运行时承诺。
- 文档必须明确：接入真实业务数据时，宿主需要显式决定哪些业务标识和 prompt 内容允许发送给 provider；默认示例不能鼓励把完整设备 ID、客户/站点名、raw prompt、raw provider response 或 provider debug payload 暴露到浏览器、日志或诊断输出。
- 文档必须明确：生产环境必须配置 `authorizeRequest`；缺少 hook 时 fail closed。Playground/dev 的无鉴权示例必须显式写出 `allowUnauthenticatedDev: true`，并标注只适用于本地演示。
- 文档必须明确：独立 npm 发布是后续 release gate；v1 package 可以 `private: true`，但 exports 和协议必须已经按可发布形态设计。

**Test Scenarios:**

- README 中所有 Agent 文档链接指向存在的文件。
- Editor/core/UI package.json 不声明 provider SDK、AI SDK、LangChain、LangGraph、MCP SDK 或 `@ek-aiot/2d-editor-agent-runtime`。
- Runtime package root export 缺省 absent 或 browser-safe-only；`./client` 不依赖 env、provider adapter、server endpoint 或 Node-only 代码；`./server/*` 和 `./providers/*` 不被 browser client 引入。
- Core dependency boundary scan 不出现 Vue/React/Pinia/provider/MCP imports。
- Playground docs 描述 `DEEPSEEK_API_KEY`、`EK_AGENT_MODEL` 和 not-configured 行为。
- Runtime package docs 描述 server-side `.env`、`EK_AGENT_*` 配置、`authorizeRequest` hook、`allowUnauthenticatedDev`、协议版本、not-configured 和 incompatible 行为。
- Guardrails docs 描述 redaction policy、prompt redaction policy、budget policy、safe logger/diagnostics、DeepSeek strict/non-strict schema profile、thinking 默认禁用、endpoint 防护和 runtime package 发布前检查。

**Verification:**

- `pnpm -C packages/editor-core test -- runtime-dependency-boundary`
- `pnpm -C packages/editor test -- editor-bundle-externalization`
- `pnpm -C packages/editor-react test -- editor-react-bundle-externalization`
- `pnpm -C apps/react-playground test -- dependency-boundary`
- `pnpm format:check`

---

## Verification Contract

### Automated Gates

- `pnpm -C packages/editor-core test`
- `pnpm -C packages/editor test`
- `pnpm -C packages/editor-react test`
- `pnpm -C packages/editor-agent-runtime test`
- `pnpm -C packages/editor-agent-runtime typecheck`
- `pnpm -C apps/playground test`
- `pnpm test:react`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm format:check`
- `pnpm build`

### Provider Adapter Gates

- CI tests must stub `fetch` and env; they must not require a real `DEEPSEEK_API_KEY`.
- Manual real-provider smoke uses `DEEPSEEK_API_KEY=<redacted> EK_AGENT_MODEL=deepseek-v4-pro pnpm dev` and `pnpm dev:react` as needed.
- Manual smoke covers：创建“水箱到泵再到阀门”的 proposal、未知材料 unresolved、跨范围管道保护、stale proposal 阻止应用、确认后一次 undo 回退。
- Adapter tests must prove DeepSeek request shape uses provider-compatible schema profile, default `thinking: { type: "disabled" }`, local response validation, and no reliance on strict beta behavior unless explicitly enabled.
- Endpoint guard tests must prove non-POST, invalid Host/Origin, oversized body, missing safe context metadata, timeout, and rate-limit cases do not call provider `fetch`.
- Browser/network inspection must show API key only used by dev server endpoint，不出现在 browser bundle、request payload 或 timeline。
- Runtime diagnostics/log inspection must show redaction policy、prompt redaction policy 和 budget policy applied before provider calls；真实设备 ID、设备名称、客户/站点名、raw prompt、完整 safe context 和 raw provider response 不出现在默认 timeline、runtime response、server diagnostics 或 logger 输出。

### Acceptance Trace

- AE1 由 U1、U2、U3/U4、U5 的 pump station proposal tests 覆盖。
- AE2 由 U1/U2 material unresolved tests 和 UI unresolved rendering tests 覆盖。
- AE3 由 U1 scope tests、U2 cross-scope pipe tests 和 UI risk rendering tests 覆盖。
- AE4 由 U1 invalid intent tests 和 U2 delete rejection tests 覆盖。
- AE5 由 U2 stale tests、Vue stale apply test 和 React stale apply test 覆盖。
- AE6 由 U1 redaction/budget tests、U3/U4 budget warning rendering tests、U5 prompt redaction/safe logger tests 和 provider payload guard tests 覆盖。
- AE7 由 U1 protocol compatibility tests、U5 package exports/runtime handler tests 和 U6 package docs/link tests 覆盖。

### Quality Gates

- 发布包 bundle externalization guard 继续阻止 provider SDK、AI SDK、MCP SDK 和 removed agent package。
- Runtime package exports guard 证明 root export 缺省 absent 或 browser-safe-only，browser client entry 不会 import server provider adapter 或读取 API key env。
- Provider schema guard 证明 DeepSeek strict/non-strict schema profile 与本地 validator 行为稳定。
- Protocol compatibility guard 证明 runtime/core 版本不兼容时返回 `agent_runtime_incompatible` 且不调用 provider。
- Safe context guard 证明业务标识 redaction 和 context budget 在进入 provider adapter 前已经执行。
- Prompt redaction guard 证明自然语言 prompt 在 provider call 前按 host policy 处理，demo raw prompt opt-in 不会成为默认生产行为。
- Safe logger guard 证明 raw prompt、完整 safe context、raw provider response、headers、API key 和 reasoning 不会进入日志或 diagnostics。
- Agent proposal apply 不能降低现有 headless action、controller、store parity 测试覆盖。
- 文档链接不得指向缺失的 Agent 文档。
- No `any`；新增 runtime/provider payload 解析必须使用 unknown + type guards 或显式 schema validator。

---

## Definition of Done

- Product Contract 的 R1-R31 均有实现或明确测试覆盖；Scope Boundaries 中的延后项没有混入 v1。
- Core 导出的 Agent surface provider-neutral、可类型检查、可单元测试，并且不 import UI、provider SDK、AI SDK、LangChain、LangGraph 或 MCP SDK。
- Vue 和 React shell 在提供 `agentRuntime` 时显示 Agent 审查入口；未提供时保持现有行为。
- 所有写入都先生成 proposal，用户确认前 document 不变。
- 已确认 proposal 通过 editor-owned executor 生成 next document，并作为一次 history checkpoint 应用。
- Stale proposal、preview/display mode、范围外对象、未知材料和删除请求都不会产生写入。
- Playground 可用真实 DeepSeek adapter 跑通演示；缺少 key 时有可理解的 not-configured 状态。
- `packages/editor-agent-runtime` 以可发布 npm 包的 exports 形态存在；v1 可保持 `private: true`，但 root export、browser-safe client、server handler/plugin 和 server-only provider adapter 已清晰隔离。
- Provider 原始事件、raw prompt、reasoning、API key、未脱敏业务标识、binding values、dataset responses 和完整 safe context 不出现在默认 timeline、runtime response、server diagnostics 或 logger 输出。
- DeepSeek adapter 默认禁用 thinking，使用 provider-compatible schema profile，并且所有 provider 输出经过本地 validator 和 core compiler 双重校验。
- Runtime endpoint 有 POST、authorization hook、Host/Origin、body size、timeout、rate-limit 和 protocol compatibility guard，且 guard 失败时不会调用真实 provider；生产缺少 `authorizeRequest` 时 fail closed。
- Safe context 在发送给 provider 前已按 redaction policy 和 budget policy 处理；超预算内容以 warning/unresolved 呈现。
- Prompt 在发送给 provider 前已按 host prompt redaction policy 处理；只有显式 demo opt-in 才允许 raw prompt 直传演示数据。
- `.env` 只作为 server-side runtime 配置使用；浏览器包、timeline 和 request payload 不包含 provider key。
- Agent 相关 docs 链接存在，README 与 data protocol 不再描述已删除的旧 Agent package/server。
- 全部 Verification Contract 自动化 gates 通过。
- 实现结束前清理 abandoned-attempt code、临时 debug logs、未使用旧样式和未引用类型。

---

## Appendix

### Deferred Work

- 图片、图纸、OCR、CAD/vector 解析。
- 真正 npm 发布 `@ek-aiot/2d-editor-agent-runtime`、npm publish workflow、semver/release notes 和 registry smoke。
- Vite/Node handler 之外的 Express、Next、NestJS、serverless adapter。
- 多 provider adapter 矩阵和 provider capability registry。
- LangChain/LangGraph 编排层。
- 外部 MCP server。
- before/after 缩略图、ghost overlay、JSON diff 和 provider debug log。
- 删除已有对象、测点绑定、runtime visual rules、runtime datasets 和实时运行值自动化。
