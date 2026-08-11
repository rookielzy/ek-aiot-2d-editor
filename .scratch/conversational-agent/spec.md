# Conversational Agent

Status: ready-for-agent

## Problem Statement

2D 编辑器当前要求用户理解面板、属性、命令和画布交互后才能完成编辑。用户无法直接用自然语言表达“创建、查找、整理、修改或撤销画布内容”的意图，也无法让系统在多轮对话中持续理解同一份文档。

普通聊天界面不足以解决这个问题。用户需要看到 Agent 正在做什么、为什么等待、调用了哪些工具、哪些画布变化已经持久化，以及失败或断线后系统将如何继续。缺少这些信息时，自动编辑不可审计；缺少稳定工具、文档 revision、执行回执和批次历史时，重试又可能重复修改或误撤销用户工作。

宿主开发者还缺少一套可集成的协议和参考服务。浏览器不能直接持有模型凭证，组件库不能绑定某一家宿主后端，服务端也不能越过 EditorStore、HeadlessEditor 直接操作 Konva。需要在编辑器、宿主文档持久化和 Agent 服务之间建立明确边界。

## Solution

为 2D 编辑器增加显式启用的对话式 Agent。用户在右侧 Agent 工作区中通过多轮自然语言操作画布，并在统一时间线中看到用户消息、Agent 回复、DeepSeek V4 Pro 返回的原始 reasoning、公开执行计划、工具调用、工具结果、确认门和画布影响。

Agent 使用精选的语义工具目录。读工具可以查询工作区和解析模糊目标；写工具只能使用稳定节点 ID 和预期 document revision，并通过现有 EditorStore actions 或 HeadlessEditor commands 执行。Agent 不直接操作 Konva，不接受任意 JSON Patch 或整文档替换。

服务端保存追加式 Agent 事件流，并通过宿主提供的 AgentTransport 与编辑器同步。参考实现使用 TypeScript、Node.js 22.12+、Fastify、HTTP + SSE、PostgreSQL、Kysely、pg-boss 和专用 DeepSeekModelAdapter。工具效果使用稳定 toolCallId、执行回执和宿主 Document Commit 保证恢复时不会重复生效。

MVP 只支持编辑模式和文本模型能力，不包含图片识别、视觉快照或第二个视觉模型。

## User Stories

1. 作为画布用户，我希望通过自然语言描述编辑目标，从而不必先找到每个对应面板和控件。
2. 作为画布用户，我希望 Agent 能理解后续消息引用的上一轮内容，从而可以持续完善同一个设计任务。
3. 作为画布用户，我希望每条独立意图形成清晰的 Agent 回合，从而知道一次操作的开始、结束和撤销边界。
4. 作为画布用户，我希望在 Agent 运行时继续发送修正说明，从而可以立即改变尚未完成的执行方向。
5. 作为画布用户，我希望普通发送在活动回合中始终表示转向，从而不会因模型猜错意图而意外开启另一批操作。
6. 作为画布用户，我希望能够显式“停止并开始新回合”，从而把新任务与当前执行批次分开。
7. 作为画布用户，我希望看到 Agent 的流式回复，从而不必等待整个回合结束才获得反馈。
8. 作为画布用户，我希望看到 DeepSeek 实际返回的原始 reasoning，从而能够检查模型公开给出的推理过程。
9. 作为画布用户，我希望原始 reasoning 与普通回复有明确视觉区分，从而不会把模型思考误认为最终答复。
10. 作为画布用户，我希望看到公开执行计划，从而在多步骤操作开始前了解预期过程。
11. 作为画布用户，我希望看到计划步骤的实时状态，从而知道当前正在执行、已完成或被跳过的工作。
12. 作为画布用户，我希望看到重规划产生的计划版本变化，从而能够审计 Agent 如何响应新信息。
13. 作为画布用户，我希望简单、低风险操作可以直接执行，从而避免每次编辑都产生确认摩擦。
14. 作为画布用户，我希望删除、大范围修改和不明确操作执行前必须确认，从而限制误解意图时的影响。
15. 作为画布用户，我希望确认界面展示精确目标、参数和影响范围，从而知道自己实际授权了什么。
16. 作为画布用户，我希望文档发生变化后旧确认自动失效，从而不会在新画布状态上执行过期授权。
17. 作为画布用户，我希望看到每次工具调用的名称和状态，从而知道 Agent 是否正在读取、等待或修改画布。
18. 作为画布用户，我希望默认只看到工具参数和结果摘要，从而让主要对话保持易读。
19. 作为高级用户，我希望按需展开完整工具参数和结果，从而可以进行详细审计和故障排查。
20. 作为画布用户，我希望 Agent 能查询当前画布摘要，从而可以理解文档规模、选择和基础设置。
21. 作为画布用户，我希望 Agent 能按名称、类型、位置和当前选择查询节点，从而可以处理自然语言指代。
22. 作为画布用户，我希望 Agent 在目标唯一时直接解析稳定节点 ID，从而让明确操作保持流畅。
23. 作为画布用户，我希望多个节点都可能符合描述时获得编号高亮，从而由我选择正确目标。
24. 作为画布用户，我希望 Agent 高亮不改变正式 selection，从而不会让属性面板和快捷键目标跳动。
25. 作为画布用户，我希望停止、失败、完成或切换会话时清除 Agent 高亮，从而不会留下过期提示。
26. 作为画布用户，我希望通过自然语言创建素材节点，从而快速搭建画布内容。
27. 作为画布用户，我希望通过自然语言复制节点，从而快速复用现有内容和样式。
28. 作为画布用户，我希望通过自然语言移动节点，从而调整布局。
29. 作为画布用户，我希望通过自然语言缩放和旋转节点，从而调整几何表现。
30. 作为画布用户，我希望通过自然语言修改文本，从而快速替换标签和说明。
31. 作为画布用户，我希望通过自然语言修改基础填充、描边和透明度，从而调整节点外观。
32. 作为画布用户，我希望通过自然语言控制节点显隐，从而整理不同展示状态。
33. 作为画布用户，我希望通过自然语言调整节点层级，从而控制遮挡关系。
34. 作为画布用户，我希望通过自然语言对齐多个节点，从而获得整齐布局。
35. 作为画布用户，我希望通过自然语言等距分布多个节点，从而快速完成重复布局。
36. 作为画布用户，我希望通过自然语言删除已解析节点，从而不必逐个选择删除。
37. 作为画布用户，我希望通过自然语言修改背景色和固定画布尺寸，从而完成基础画布设置。
38. 作为画布用户，我希望通过自然语言修改网格和吸附设置，从而改善后续布局操作。
39. 作为画布用户，我希望 Agent 在执行 undo 或 redo 前明确历史目标，从而不会因“撤销刚才操作”误伤别人的修改。
40. 作为画布用户，我希望 Agent 写工具只作用于解析时的 document revision，从而避免在过期状态上修改错误对象。
41. 作为画布用户，我希望每个成功画布操作立即可见，从而能够实时观察 Agent 进展。
42. 作为画布用户，我希望后续步骤失败时保留此前成功结果，从而不会丢失有价值的中间工作。
43. 作为画布用户，我希望部分完成状态明确显示已完成和未完成内容，从而决定保留、重试或撤销。
44. 作为画布用户，我希望在执行批次仍位于历史顶部时一键撤销本轮，从而快速恢复到 Agent 开始前。
45. 作为画布用户，我希望后续人工修改后旧批次的一键撤销入口失效，从而避免旧快照覆盖新工作。
46. 作为画布用户，我希望停止 Agent 时只停止未来工作，从而保留已完成且可能有用的画布效果。
47. 作为画布用户，我希望正在执行的同步画布命令可以原子结束，从而不会产生半条命令状态。
48. 作为画布用户，我希望手动修改画布时立即取得控制权，从而不会与 Agent 并发写入同一 revision。
49. 作为画布用户，我希望外部文档变化后 Agent 停止并要求显式恢复，从而避免静默基于过期计划继续。
50. 作为画布用户，我希望模型或网络临时失败时看到受限重试状态，从而理解等待原因。
51. 作为画布用户，我希望参数和领域约束错误不会被原样无限重试，从而避免无效循环。
52. 作为画布用户，我希望系统无法确认写入结果时进入“需要核对”，从而不会猜测性重复执行。
53. 作为画布用户，我希望浏览器断线后重新连接可以补回缺失事件，从而继续查看完整回合。
54. 作为画布用户，我希望断线恢复不会重复移动、复制或删除，从而保证画布效果幂等。
55. 作为画布用户，我希望刷新页面后恢复会话、reasoning、计划和工具轨迹，从而继续长期设计任务。
56. 作为画布用户，我希望一个回合失控地调用过多模型或工具时自动暂停，从而避免无限循环和成本失控。
57. 作为画布用户，我希望预算暂停后可以选择继续，从而在保留原回合和批次边界的情况下完成复杂任务。
58. 作为画布用户，我希望为同一文档创建多个 Agent 会话，从而分隔不同设计任务。
59. 作为画布用户，我希望系统自动生成会话标题，从而快速识别历史任务。
60. 作为画布用户，我希望重命名会话，从而用自己的术语组织工作。
61. 作为画布用户，我希望归档暂时不用的会话，从而保持活动列表整洁。
62. 作为画布用户，我希望从归档视图恢复会话，从而重新继续旧任务。
63. 作为画布用户，我希望删除会话前获得明确确认，从而避免误删完整执行轨迹。
64. 作为画布用户，我希望删除会话不撤销画布效果，从而让对话整理与文档编辑保持独立。
65. 作为画布用户，我希望重新打开文档时恢复最近使用的会话，从而减少导航成本。
66. 作为画布用户，我希望活动回合不能在隐藏会话中继续修改画布，从而始终看到正在发生的操作。
67. 作为画布用户，我希望同一文档同时只有一个 Agent 写执行者，从而避免两个会话竞争修改。
68. 作为画布用户，我希望其他会话仍能并行查看历史或执行纯查询，从而不被写租约完全阻塞。
69. 作为画布用户，我希望接管写租约需要显式操作并终止旧回合，从而明确唯一编辑权转移。
70. 作为编辑器集成者，我希望 Agent 是可选配置，从而让现有使用方升级后行为不变。
71. 作为编辑器集成者，我希望配置缺失或能力不兼容时收到结构化诊断，从而能在集成阶段修复问题。
72. 作为编辑器集成者，我希望 Agent 只在 edit 模式出现，从而继续遵守 preview 和 display 的只读语义。
73. 作为编辑器集成者，我希望通过稳定 documentRef 关联会话，从而支持刷新、跨页面和跨设备恢复。
74. 作为编辑器集成者，我希望会话不写入 EditorDocument，从而保持画布 JSON 可移植且大小受控。
75. 作为编辑器集成者，我希望通过 AgentTransport 提供后端能力，从而能够选择 HTTP/SSE、WebSocket 或其他传输实现。
76. 作为编辑器集成者，我希望模型凭证只存在于服务端，从而不会暴露在浏览器组件中。
77. 作为编辑器集成者，我希望提供文档提交适配器，从而让 Agent 工具成功与宿主持久化成功保持一致。
78. 作为编辑器集成者，我希望提交失败时编辑器恢复最后确认文档，从而不会把内存中的短暂效果当成成功。
79. 作为编辑器集成者，我希望多编辑器实例通过各自 storeId 和 documentRef 隔离，从而不会串用会话或画布状态。
80. 作为编辑器集成者，我希望 Agent 工具复用现有语义 action 和 command，从而保持所有持久写入经过统一历史系统。
81. 作为编辑器维护者，我希望 Agent 永远不直接操作 Konva，从而维持可序列化 store 与 canvas engine 的架构边界。
82. 作为协议维护者，我希望工具、事件和命令都来自同一份 JSON Schema，从而避免运行时协议与 TypeScript 类型漂移。
83. 作为协议维护者，我希望不兼容版本在能力协商阶段失败，从而不会静默忽略关键事件。
84. 作为服务维护者，我希望 HTTP 请求与 Agent worker 解耦，从而让浏览器断开后回合仍可恢复。
85. 作为服务维护者，我希望回合任务只保存回合身份而不复制业务状态，从而让事件流保持唯一事实源。
86. 作为服务维护者，我希望重复后台任务重新读取状态并安全退出，从而容忍至少一次唤醒。
87. 作为服务维护者，我希望事件、投影更新和 worker 唤醒处于同一数据库事务，从而避免丢失执行机会。
88. 作为服务维护者，我希望使用真实 PostgreSQL 验证事件顺序、唯一约束和租约竞争，从而获得可信恢复保证。
89. 作为服务维护者，我希望模型适配器完整保留 DeepSeek 的 reasoning 和 tool call 增量，从而满足可审计时间线。
90. 作为服务维护者，我希望工具调用后的 reasoning 被正确回传 DeepSeek，从而避免工具循环请求失败。
91. 作为服务维护者，我希望停止命令能够中断正在生成的模型请求，从而尽快停止未来工作。
92. 作为服务维护者，我希望 reasoning token 增量在完成后压缩成内容块，从而兼顾实时体验和长期存储成本。
93. 作为服务维护者，我希望通知丢失时仍能从 PostgreSQL cursor 补漏，从而不把实时通知当成数据来源。
94. 作为测试维护者，我希望使用假的 DeepSeek 和假的文档提交器确定性复现边界情况，从而避免默认测试依赖外部服务。
95. 作为测试维护者，我希望真实 DeepSeek 只作为显式 smoke 测试，从而验证厂商协议而不让 CI 依赖凭证。
96. 作为测试维护者，我希望未配置 Agent 的编辑器回归测试持续通过，从而保护现有公共行为。

## Implementation Decisions

### 1. 模块与所有权

- 新建共享 Agent 协议包。它只拥有原生 JSON Schema、由 Schema 推导的 TypeScript 类型、能力协商、AgentTransport 契约和协议级工具定义。
- Vue 编辑器包拥有 Agent 面板、客户端事件投影、会话交互、风险策略、语义工具执行器、写租约客户端、临时高亮和宿主集成。
- 框架无关编辑器 core 拥有需要共享的历史批次元数据和 HeadlessEditor command 能力，不依赖 Agent 服务或模型。
- 新建可部署 Agent 服务应用。MVP 内部采用模块化单体，包含 Fastify 适配器、领域服务、PostgreSQL 仓储、worker、上下文投影和 DeepSeek 适配器，不提前拆成多个发布包。
- React 壳层不实现 Agent UI；共享协议与 HeadlessEditor 边界不得阻止未来 React 接入。

### 2. 宿主集成契约

- EditorShell 增加可选 Agent 配置。完整配置必须包含 documentRef、AgentTransport、服务端能力声明、DocumentCommitAdapter 和结构化诊断接收器。
- Agent 配置不完整、服务端不声明 rawReasoning 或协议/工具目录版本不兼容时，不显示 Agent 入口，并向宿主发出结构化集成诊断。
- Agent 只在 edit 模式和 full 布局的右侧工作区启用。窄视口可显示覆盖式抽屉。preview 和 display 不展示 Agent。
- Agent 配置、documentRef、会话和执行轨迹都不写入 EditorDocument。
- 每个 EditorShell 实例使用自己的 store owner、storeId、documentRef 和 Agent 客户端生命周期；卸载时停止订阅、释放租约并清理临时高亮。

### 3. 领域模型

- Document Reference 是宿主提供的稳定画布身份，与 storeId、文件名和 document revision 分离。
- Agent Conversation 是同一 documentRef 下可命名、切换、归档和删除的一组 Agent 回合。
- Agent Turn 由一个独立用户意图发起；确认、重试、断线恢复、预算继续和转向续接原回合。
- Steering Message 是活动回合中普通发送产生的转向指令。独立新意图只能通过“停止并开始新回合”发起。
- Execution Batch 是一个回合中所有成功画布写入的分组。纯查询回合没有批次，一个回合至多一个批次。
- Execution Plan 只在多步骤、大范围或经过确认门的回合中创建，并保留版本变化。
- Action Proposal 是精确绑定工具参数、目标 ID 集合和 document revision 的确认对象。
- Execution Receipt 证明一个 toolCallId 已产生或确定未产生持久画布效果。
- Document Commit 是宿主对 Agent 画布变化已经持久保存的确认。

### 4. 回合状态机

- 持久状态包括 queued、running、awaiting_tool_result、awaiting_approval、awaiting_clarification、awaiting_continue、interrupted、completed、partially_completed、stopped、failed 和 reconciliation_required。
- queued 只能由开始新回合或唤醒已有非终态回合产生。
- running 遇到工具执行、确认、澄清、预算继续、外部 revision 恢复或写租约时必须进入对应等待状态并退出当前 worker job。
- completed、partially_completed、stopped、failed 和 reconciliation_required 是终态；其中 reconciliation_required 只有人工核对流程可以解除，MVP 不自动继续。
- 状态转换由服务端命令处理器在数据库事务内校验。客户端不能直接覆盖回合状态。
- 任何后续人工写入或非本执行批次产生的 document revision 使回合进入 interrupted，并使旧 Action Proposal 失效。

### 5. 会话管理与界面

- 每个 documentRef 支持新建、列出、切换、自动标题、重命名、归档、恢复和删除会话。
- 归档会话默认不在活动列表显示。删除前必须确认并先停止活动回合；删除不改变画布。
- 切换离开活动、等待确认或等待继续的会话前，用户必须选择留在当前会话或停止后切换。
- 桌面端 Agent 与属性面板共享右侧工作区，并允许 Agent 视图使用更宽的可调整宽度；窄视口使用抽屉。
- 用户消息和 Agent 回复构成主线。每个回合内嵌可展开执行过程，包含 reasoning、计划、工具、确认、错误和影响摘要。
- reasoning 标记为模型实际返回的原始 reasoning。系统不得生成伪造 reasoning，也不得声称展示模型未返回的隐藏状态。
- 工具参数和结果默认摘要展示，允许按需展开完整结构化内容。

### 6. 协议 Schema 与版本

- Agent 工具参数、事件 payload、命令 payload 和 HTTP 边界以原生 JSON Schema 为唯一事实源。
- 使用 json-schema-to-ts 从 Schema 推导 TypeScript 类型。Fastify、DeepSeek tool definitions、编辑器和服务端运行时校验复用同一 Schema。
- 协议版本从 1 开始。事件 envelope 包含 protocolVersion、eventId、cursor、eventType、documentRef、conversationId、可选 turnId、可选 batchId、occurredAt、可选 causationId、可选 correlationId 和 payload。
- cursor 是客户端不透明的单调字符串；eventId 全局唯一。
- 每个 eventType 对应封闭的 payload Schema。未知关键事件、协议版本不兼容或所需能力缺失时，能力协商失败。
- 命令包含稳定 commandId 并在服务端去重。重复命令返回已接受、已完成或已拒绝的既有结果，不重复追加业务效果。

### 7. 持久事件与实时增量

- 服务端追加式 Agent Event Stream 是会话事实来源。客户端 Pinia 只保存可丢弃、可重建的投影。
- 持久事件族至少覆盖 conversation、user_message、steering_message、turn、content_block、plan、tool_call、approval、batch、document revision 和 write_lease。
- 关键持久事件包括会话创建/标题/归档/恢复/删除，回合排队/开始/等待/恢复/各种终态，内容块开始/完成，计划创建/更新，工具请求/授权/开始/完成/失败，确认请求/批准/拒绝/过期，批次开始/效果提交/关闭/撤销失效/撤销，以及租约取得/丢失/释放。
- reasoning 和回复 token 增量不作为长期会话事实。实时订阅返回持久 AgentEvent、ContentDelta 和 ActiveContentSnapshot。
- ContentDelta 包含 blockId、attemptId、offset 和文本，不推进持久 cursor。
- 内容完成后持久化完整 Content Block，记录 kind、原文、模型、attempt 和时间范围。已结束回合可以丢弃细粒度增量。
- 重连进行中回合时先补发 cursor 后的持久事件，再发送活动内容快照，最后接续实时增量。客户端按 eventId 和内容 offset 去重。

### 8. AgentTransport 与参考网络协议

- AgentTransport 只公开发送命令、按 cursor 订阅事件和能力协商，不暴露 Fastify、SSE 或模型 SDK 类型。
- 参考适配器使用普通 HTTP 命令端点与单向 SSE 订阅。
- HTTP 命令响应只表示 accepted、duplicate 或 rejected；业务状态和结果通过事件流到达。
- SSE 重连携带 afterCursor。持久事件推进 SSE 最近持久 ID，ContentDelta 不创建新持久 cursor。
- 实时通知只负责唤醒订阅，PostgreSQL 查询负责补发和正确性；通知或实例重启不得导致事件丢失。
- 宿主可以实现 WebSocket 或其他传输，只要满足同一命令、顺序、去重和恢复语义。

### 9. DeepSeek 模型适配器

- MVP 只支持 DeepSeek V4 Pro，不提供模型选择器或 fallback。
- DeepSeekModelAdapter 使用 Node.js 原生 fetch，不依赖 OpenAI SDK 或通用 AI SDK。
- 适配器负责请求构造、SSE 分帧、reasoning_content、content 与 tool call 增量组装、AbortSignal、超时和错误分类。
- thinking mode 开启，reasoning effort 为服务端可配置值，默认使用已确认的高推理设置。
- 涉及工具调用的活动模型循环必须把完整 reasoning_content、assistant tool calls 和 tool results 原样回传 DeepSeek。
- 跨已完成回合构建上下文时，历史原始 reasoning 默认不回灌模型。
- 每次模型请求都有 attemptId。流中断且尚无完整工具调用时，关闭当前 attempt 内容块并以新 attempt 重试；不得把两个 attempt 的增量拼成一个伪造内容块。
- 真实 API 凭证只由服务端读取，禁止进入 AgentTransport 配置、EditorDocument、浏览器日志或导出 JSON。

### 10. 上下文投影

- 每次模型调用只包含系统约束和工具目录、滚动会话摘要、近期用户消息和 Agent 回复、与当前意图相关的历史事实、最新 Workspace Summary，以及当前工具循环所必需的 reasoning/tool calls/tool results。
- Workspace Summary 是大小受限、带 document revision 的结构化画布概览，不是完整 EditorDocument。
- Agent 通过只读工具按 ID、名称、类型、空间范围和当前选择分页查询具体对象。
- 完整历史事件、旧 reasoning 和冗长工具结果默认不回放。受限历史查询可以按需取得相关事实。
- 上下文投影记录其覆盖的事件 cursor 和 Workspace Summary revision，便于审计摘要来源。
- MVP 的字段投影只用于上下文预算，不实现字段脱敏、敏感数据识别或安全过滤。

### 11. 自主运行预算

- 一个 Agent Turn 默认最多 24 次模型继续生成、60 次工具调用和 10 分钟累计运行时间。
- 任一额度耗尽后进入 awaiting_continue，展示已完成结果并请求用户继续。
- 用户继续仍属于原回合和执行批次，但获得一份新预算。
- 宿主可以收紧默认预算，不能通过客户端提高到超过服务端允许值。

### 12. 语义工具目录

- 观察工具为 workspace.get_summary、canvas.get_settings、nodes.find、nodes.get、selection.get、materials.list 和 history.get_summary。
- 编排工具为 plan.replace 和 plan.update_step，由服务端直接处理，不发送给编辑器执行。
- 非持久会话工具为 selection.set。它作用于已解析目标和当前编辑器实例，不写 EditorDocument、不创建 Execution Batch，也不要求 Document Commit。
- 持久画布工具为 nodes.create、nodes.duplicate、nodes.move、nodes.transform、nodes.set_text、nodes.set_appearance、nodes.set_visibility、nodes.reorder、nodes.align、nodes.distribute、nodes.delete、canvas.update_settings、history.undo 和 history.redo。
- nodes.transform 只接受明确的平移、尺寸、缩放和旋转字段；nodes.set_appearance 只接受 MVP 允许的填充、描边和透明度字段。禁止任意路径 patch。
- nodes.create 通过 materialType 和明确世界坐标创建素材，不能提交任意完整 NodeInstance。
- 所有持久画布工具都必须携带 expectedRevision。selection.set 也必须验证解析目标所属 revision，但不产生新的 document revision。作用于已有对象的工具只接受稳定 targetIds。
- 工具目录中的每项能力声明参数 Schema、基础风险、前置条件、可逆性和结果语义。
- 现有 EditorStore actions 不一对一全部暴露；管线、绑定、数据集、导入和重置 actions 不进入 MVP 工具目录。

### 13. 目标解析与高亮

- 只读查询可以使用模糊条件。写工具内部禁止再解析模糊名称。
- 当前 selection、用户直接给出的 ID 或查询得到的唯一精确匹配可以形成 Resolved Target。
- 多个合理候选返回 needs_clarification。客户端在独立 Agent Highlight 层显示编号，并等待用户选择。
- Agent Highlight 不写入 EditorDocument、不进入命令历史、不改变 selection。
- 停止、失败、完成、切换会话、关闭 Agent 面板和 EditorShell 卸载时清除所有 Agent Highlight。
- 成功工具可以通过明确 selection hint 把最终创建或修改对象设为正式 selection。

### 14. 确定性风险策略

- 模型只提出工具调用，不能决定绕过确认。
- 客户端风险策略根据工具基础风险、实际目标数量、文档对象占比和参数计算 auto、approval_required 或 rejected。
- nodes.delete 始终要求确认。未来如果开放 reset、import overwrite、binding 或 dataset，也必须确认。
- 普通写工具预计影响至少 10 个对象，或影响至少 3 个对象且达到文档对象数 25% 时升级为大范围修改并确认。新建对象计入数量。
- Action Proposal 保存规范化工具名、完整参数、目标 ID 集合、影响摘要和 document revision。
- 用户批准只授权该 proposalId。目标、参数或 revision 变化时提案立即过期，必须重新提案。
- 会话删除使用独立产品确认，不复用画布 Action Proposal。

### 15. 工具执行与结果

- EditorToolExecutor 是模型语义工具与编辑器 mutation API 之间的唯一写边界。
- Worker 直接处理编排工具；EditorToolExecutor 处理观察、非持久会话和持久画布工具，并为三类结果使用不同的完成路径。
- 工具执行器使用 EditorStore actions 或 HeadlessEditor commands，并复用 changed、no-op 和 failed 结果语义。
- EditorToolExecutor 禁止依赖 Konva 实例、canvas stage 节点或任意 JSON Patch。
- 工具结果规范化为 changed、noop、failed、rejected、revision_conflict、needs_clarification 和 reconciliation_required。
- 服务端在完整模型工具调用通过 Schema 校验后生成一次稳定内部 toolCallId，并在向客户端分发前持久化。模型供应商 tool call ID 只作为审计元数据。
- 同一 toolCallId 的重投必须携带完全相同的规范化工具和参数；参数摘要不一致时进入协议错误，不得复用回执。
- read 工具结果受到字段投影、分页和最大结果数限制。持久轨迹可以保存摘要，完整结果按保留策略处理。

### 16. Document Commit 与执行回执

- changed 写工具可以先乐观更新当前编辑器，但下一工具不得在宿主确认前开始。
- 只有改变 EditorDocument 的持久画布工具进入 Document Commit 与 Execution Receipt 流程。观察、编排和 selection.set 只产生普通 Tool Result。
- DocumentCommitAdapter 接收 toolCallId、batchId、前后 revision 和新 EditorDocument，并返回宿主提交身份或确定失败。
- 只有 Document Commit 成功后，客户端才能提交成功 Execution Receipt，服务端才能追加 tool_call.completed 和 batch.effect_committed。
- 保存失败时编辑器恢复最后宿主确认的文档状态，并返回确定失败。已有其他成功工具时回合结果为 partially_completed。
- Execution Receipt 至少记录 documentRef、toolCallId、batchId、规范化参数摘要、前后 revision、结果和宿主提交身份。
- 服务端对 documentRef + toolCallId 建立唯一约束。重复请求返回原回执，不再次执行画布命令。
- 断线后无法证明是否提交时，禁止生成新的 toolCallId 猜测重试，回合进入 reconciliation_required。

### 17. 执行批次与命令历史

- HeadlessEditor/CommandManager 历史条目增加可选 batchId 和 Agent 来源元数据，同时保持普通人工命令行为不变。
- Agent Turn 第一个 changed 写工具创建 Execution Batch；后续成功写入使用同一 batchId。
- 批次记录历史起止位置、结果和 undo 可用状态。
- 只有批次仍覆盖当前历史顶部时允许一键撤销本轮。后续任何人工或 Agent 持久写入使旧批次入口失效。
- 批次撤销按正常命令历史顺序撤销该批次条目，不使用完整文档快照覆盖后续状态。
- history.undo 和 history.redo 必须携带 history.get_summary 返回的 Resolved History Target 和当前 revision；裸 undo/redo 不向模型开放。
- 第一版不实现旧批次在后续编辑之后的字段级冲突反向应用。

### 18. 写执行租约

- 同一 documentRef 同时最多一个编辑器实例持有 Agent 写租约。其他会话可以查看历史和运行纯查询。
- 租约包含 ownerId、fencingToken、expiresAt 和 renewedAt。每次写请求和 Execution Receipt 都必须携带当前 fencingToken。
- 租约申请、续租、释放和显式接管通过 Agent 命令进行，并在 PostgreSQL 中使用唯一约束、事务和条件更新保证互斥。
- 显式接管终止旧写回合。过期 owner 的迟到执行回执被拒绝。
- 模型可以在无租约时规划和查询；到达写工具时必须等待有效租约。
- 手动画布写入中止 Agent 未执行部分，撤销待确认请求并保留已有批次效果。

### 19. Worker 执行模型

- HTTP 命令不直接运行完整模型循环。命令事务追加事实、更新投影并创建 pg-boss Turn Wake-up Job。
- 唤醒任务只包含 turnId 和必要租户/路由身份，不复制会话、计划或工具状态。
- Worker 领取任务后重新读取持久回合投影，检查终态、停止意图、预算和执行权，然后推进到完成或下一个外部等待点。
- 工具结果、确认、澄清、预算继续、外部 revision 恢复和租约变化等命令到达后创建新的唤醒任务。
- 重复唤醒任务依赖持久状态安全退出。任务投递语义不能替代 toolCallId 幂等和 fencingToken。
- 停止命令先持久化停止意图，再通知活动 worker 触发 AbortController。即时通知丢失时，worker 在下一个边界重新读取状态并停止。
- 参考服务 API 与 worker 可以在同一进程运行，也可以使用相同应用代码作为独立部署角色。

### 20. PostgreSQL 持久化

- 参考生产适配器使用 PostgreSQL 13+；内存适配器只用于开发和快速测试。
- agent_conversations 保存文档会话投影、标题和归档/删除状态，并按 documentRef 索引。
- agent_turns 保存回合状态、当前等待原因、预算和最后处理 cursor。
- agent_events 保存追加事实，具有全局唯一 eventId 和单调 cursor。
- agent_content_blocks 保存完整 reasoning/reply 内容和活动块快照。
- agent_execution_batches 保存批次状态与历史顶部撤销可用性。
- agent_tool_calls 保存规范化工具请求、expectedRevision、provider call metadata 和状态。
- agent_execution_receipts 对 documentRef + toolCallId 建唯一约束。
- agent_approval_proposals 保存精确参数、目标、revision、决定和失效原因。
- agent_write_leases 对 documentRef 建唯一活动租约约束，并保存 fencing token。
- agent_context_summaries 保存版本化滚动摘要和覆盖 cursor。
- 会话删除可以按宿主策略清理内容，但在去重有效期内保留最小墓碑和 Execution Receipt。删除永远不改变画布。
- 事件追加、相关投影更新和 pg-boss 唤醒创建必须使用同一 PostgreSQL 事务。
- Kysely 是薄类型安全查询层。唯一约束、事务隔离、行锁和条件更新定义并发正确性。

### 21. 错误分类与恢复

- 模型限流、临时网络故障和只读工具临时失败可以在受限次数内自动退避重试，并产生公开 attempt 状态。
- 参数校验、领域约束和权限拒绝不得原样自动重试。Agent 必须修正计划、请求用户输入或等待宿主恢复权限。
- revision_conflict 使未执行工具停止，旧提案失效，并要求重新观察或用户显式恢复。
- 缺少写回执时只重投同一 toolCallId 以取得既有回执。
- 无法证明写效果时进入 reconciliation_required，不允许模型继续写入。
- 浏览器断线时服务端保留等待状态；重连后按 cursor、eventId 和内容 offset 恢复。
- API 或 worker 崩溃后由 pg-boss 重新唤醒，并从持久状态继续，不依赖进程内会话。
- 部分完成保留已经 Document Commit 的画布效果，并为用户提供保留、修正后继续或历史顶部批次撤销。

### 22. 技术栈

- TypeScript strict、ESM、pnpm workspace。
- Node.js 22.12 或更高版本。
- Fastify 作为参考 HTTP 适配器。
- HTTP 命令与 SSE 事件订阅作为参考传输。
- 原生 JSON Schema 与 json-schema-to-ts。
- DeepSeek V4 Pro 与专用原生 fetch 模型适配器。
- PostgreSQL 13+、pg 驱动、Kysely 数据访问。
- pg-boss 后台唤醒任务。
- 现有 Vue、Pinia、Tailwind、EditorStore 和 HeadlessEditor 前端栈。
- Vitest 与固定版本 Testcontainers PostgreSQL。

## Testing Decisions

### 测试原则

- 测试外部可观察行为，不断言内部私有函数调用、SQL 文本形状、Vue 组件内部变量或 DeepSeek token 分片方式。
- 使用最高、最稳定的边界验证一组行为；只有错误矩阵、并发条件或纯转换无法在高层清晰定位时才增加更低层测试。
- 所有默认测试使用假的 DeepSeek 和假的外部文档持久化，不依赖公网、真实模型凭证或非确定性模型输出。
- 不通过 Konva 截图证明 Agent 工具正确性。文档 JSON、selection、历史、事件和执行回执是主要断言。
- 内存适配器测试不能替代 PostgreSQL 并发和恢复测试。

### 主接缝一：客户端 Agent Runtime

- 建立客户端 Agent Runtime 作为主要前端行为接缝。测试输入为假的 AgentTransport 事件和用户命令，使用真实 EditorStore/HeadlessEditor 与假的 DocumentCommitAdapter。
- 从该接缝验证 cursor 投影、事件去重、会话/回合状态、转向、停止、确认、目标澄清、风险升级、工具效果、文档提交等待、执行回执、部分完成、批次撤销和高亮清理。
- 该接缝不挂载 Konva，不模拟 stage 节点。需要验证临时高亮与 selection 隔离时，通过 Agent Highlight 端口观察高亮状态。
- EditorShell 只保留薄集成测试：完整配置时入口可见，缺失或不兼容时入口隐藏并产生诊断，Agent edit-only，多实例隔离，以及卸载清理。

### 主接缝二：Agent Server Application

- 通过 Fastify 应用边界发送真实 HTTP 命令并订阅 SSE，使用真实固定版本 PostgreSQL Testcontainer、真实 Kysely 仓储和 pg-boss，模型使用可编排假的 DeepSeekModelAdapter。
- 从该接缝验证事件顺序、commandId 去重、cursor 补发、活动内容快照、工具等待点、确认恢复、worker 重复唤醒、停止、预算、Execution Receipt 唯一性、写租约竞争、fencingToken、进程恢复和事务原子性。
- 数据库、HTTP/SSE 和 worker 容器测试属于 CI 必过层。

### 协议与模块测试

- 协议包对每个 JSON Schema 提供有效样例、无效样例、版本兼容和 TypeScript 类型契约测试。
- DeepSeekModelAdapter 使用记录好的合成 SSE 帧测试 reasoning、content、tool calls、usage、流中断和 AbortSignal；不把供应商分片顺序固化为业务事件。
- Context Projector 测试只断言选择了规定类别、尊重预算、保留活动工具循环 reasoning，并排除旧 reasoning 和超大结果。
- Risk Policy 使用表驱动测试覆盖 9/10 个对象边界、3 个且低于/达到 25% 边界、创建计数、删除强制确认和 revision 失效。
- EditorToolExecutor 对每个 MVP 工具验证映射到允许的 EditorStore action 或 HeadlessEditor command，并验证没有 Konva、任意 patch、导入、重置、绑定或数据集能力。
- CommandManager/History 测试覆盖 batchId 记录、历史顶部判断、后续命令使批次撤销失效、批次撤销顺序和普通人工历史回归。
- PostgreSQL 仓储测试覆盖唯一约束、事务回滚、并发 cursor、回执冲突、租约接管和迟到 fencingToken。

### 现有测试先例

- 复用现有 EditorShell 公共 API 兼容测试的“未配置功能不改变公共行为”模式。
- 复用现有 Pinia store facade 和多实例隔离测试模式。
- 复用现有 Vue createApp + provider + unmount 的组件与 composable 生命周期测试模式。
- 复用现有 EditorStore command catalog 测试对语义 action、结果 union 和禁止模糊 mutation API 的约束方式。
- 复用现有 HeadlessEditor 和 CommandManager 测试对 changed/no-op/failed、undo/redo 和历史合并的断言方式。
- 复用现有 playground shell smoke 测试验证宿主配置透传和多实例 wiring，不把完整 Agent 状态机放入 playground 测试。
- 参考现有轻量 HTTP 服务测试的请求级结构，但 Agent 服务使用 Fastify application seam 和 PostgreSQL 容器，而不是只测试单个 handler。

### 端到端验收场景

1. 查询并选择唯一节点。
2. 创建素材，并移动和缩放创建结果。
3. 对多个节点执行对齐和等距分布。
4. 修改文本、基础外观、层级和基础画布设置。
5. 多个候选目标通过独立高亮完成澄清，且不改变 selection。
6. 删除与大范围修改产生精确提案，批准后执行，revision 变化后旧提案失效。
7. 用户停止后不再产生新工具效果，已经提交的效果保留。
8. 活动回合收到转向消息后停止旧生成、保留已有结果并更新计划。
9. 中途失败形成 partially_completed，且只在历史顶部允许撤销本轮。
10. 浏览器断线重连后恢复完整事件与活动内容，写工具不重复生效。
11. 页面刷新后恢复会话、原始 reasoning、计划、工具轨迹和当前等待状态。
12. 宿主文档提交失败后恢复最后确认文档；Agent 未配置时 EditorShell 行为不变。

### 真实模型 smoke

- 提供不进入默认 CI 的显式 DeepSeek smoke，验证 V4 Pro 模型名称、thinking mode、reasoning_content 流、工具调用后 reasoning 回传、多轮工具循环和 AbortSignal。
- smoke 只读取环境提供的凭证，不记录原始密钥。失败应明确区分模型能力漂移和应用协议回归。

## Out of Scope

- 图片输入、画布截图、视觉理解、视觉核验和独立视觉模型。
- preview 或 display 模式中的 Agent 问答与编辑。
- 管线绘制和编辑。
- 设备绑定、数据绑定、运行时视觉规则和运行时数据集。
- 整文档导入覆盖、文档重置和模式切换工具。
- React 壳层 Agent UI。
- 多模型选择、供应商 fallback 和除 DeepSeek V4 Pro 外的模型适配器。
- 在后续人工修改之后反向应用旧执行批次。
- 字段脱敏、敏感数据识别、身份认证、授权、多租户隔离和数据保留产品策略。
- 完整生产运维方案，包括日志规范、指标、分布式追踪、告警、容量规划和灾难恢复目标。
- 让模型直接访问 Konva、任意 EditorStore action、任意 Headless command、JSON Patch 或完整 EditorDocument 替换。
- 把原始 reasoning 自动改写成摘要来冒充模型原始输出。

## Further Notes

- 当前规格已经完成产品、协议、上下文、工具、安全边界、持久化、MVP 和核心技术栈决策，可以直接进入 tracer-bullet ticket 拆分，不需要再次 triage。
- 规格中的执行安全边界仍属于 MVP：revision、确定性风险、确认门、toolCallId、Document Commit、Execution Receipt 和写租约不能因“安全方案延后”而删除。延后的是身份、隐私和多租户安全设计。
- 服务端事件流是会话事实来源，但 EditorDocument 仍由宿主持久化系统拥有。Agent 数据库不能成为画布文档的第二个权威副本。
- Raw Reasoning Trace 只保存并展示 DeepSeek API 实际返回的 reasoning_content。未来模型不具备这一能力时，应在能力协商阶段判定不兼容，而不是静默降级。
- 建议后续 ticket 按协议纵切、历史批次、客户端 runtime、UI、服务端事件流、worker/模型、工具目录、提交/回执、租约/恢复和端到端验收的阻塞关系拆分；每张实现 ticket 在新会话中使用 TDD 完成。
