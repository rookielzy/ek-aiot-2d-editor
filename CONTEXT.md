# 2D Editor

面向用户通过直接操作或对话式 Agent 创建、组织和调整二维画布内容的领域。

## Language

**Agent 回合（Agent Turn）**：
由一条新的用户意图发起，直到 Agent 完成、被停止或被放弃的一段连续协作；确认、重试和断线恢复都续接原回合。
_Avoid_: 请求、对话轮次、模型调用

**转向指令（Steering Message）**：
用户在 Agent 回合运行期间通过普通发送提交的消息；它中止尚未完成的工作并在原回合与执行批次内触发重新规划。独立的新意图必须通过“停止并开始新回合”显式发起。
_Avoid_: 新回合、追加消息、重试

**Agent 会话（Agent Conversation）**：
关联到同一文档引用的一系列 Agent 回合；一份文档可以拥有多个可命名、切换、归档和删除的会话。
_Avoid_: 聊天、任务、执行批次

**执行批次（Execution Batch）**：
Agent 在一个 Agent 回合中为完成用户编辑意图而执行的一组画布操作；其中已成功的操作会立即保留，批次仍处于文档历史顶部时可作为整体撤销。纯查询回合没有执行批次。
_Avoid_: 事务、步骤组、工具调用组

**部分完成（Partially Completed）**：
执行批次在至少一个画布操作成功后未能继续完成目标的终止状态；已成功的操作仍然保留并归属于该批次。
_Avoid_: 失败、回滚、半成功

**用户接管（User Takeover）**：
用户或外部来源在 Agent 回合进行期间改变画布，从而中止该回合未执行部分并重新取得唯一编辑权的行为；回合中已经完成的操作仍归属于原执行批次。
_Avoid_: 并发编辑、抢占、强制停止

**工作区摘要（Workspace Summary）**：
Agent 回合开始时获得的、大小受限的当前画布概览；具体对象信息由 Agent 在需要时另行查询，MVP 不承诺对摘要内容进行脱敏。
_Avoid_: 完整文档、系统提示词、画布快照

**Agent 传输器（Agent Transport）**：
由宿主提供、连接编辑器内 Agent 能力与宿主服务端的边界；编辑器不拥有模型凭证、用户身份或持久化设施。
_Avoid_: LLM 客户端、API 封装、模型适配器

**文档引用（Document Reference）**：
宿主为一份可跨页面和设备识别的画布文档提供的稳定身份；Agent 会话通过它关联文档，但它不属于可导入导出的画布内容。
_Avoid_: storeId、文件名、文档 revision

**Agent 事件流（Agent Event Stream）**：
宿主服务端保存的、按顺序追加的 Agent 会话事实记录；客户端对话界面可依据游标从中重建并继续同步。
_Avoid_: 聊天记录、日志、消息列表

**内容块（Content Block）**：
Agent 事件流中一段完整的原始 reasoning 或回复内容；增量用于实时传输，内容块完成后成为持久文本事实。
_Avoid_: token、消息、流式事件

**格式化回复（Formatted Reply）**：
Agent 最终回复在会话主线中的格式化呈现；用户消息和原始推理记录始终按字面文本呈现，不属于格式化回复。
_Avoid_: 富文本消息、格式化内容块、Markdown 消息

**协议 Schema（Protocol Schema）**：
以原生 JSON Schema 表达的 Agent 工具参数、事件载荷和传输边界结构；它是运行时校验、DeepSeek 工具定义与 TypeScript 类型推导的唯一事实源。
_Avoid_: TypeScript 接口、Zod Schema、模型参数类型

**原始推理记录（Raw Reasoning Trace）**：
DeepSeek V4 Pro 在响应中通过 `reasoning_content` 实际返回、未经另行生成或改写的 reasoning 内容。
_Avoid_: 推理摘要、工作说明、模拟思考

**模型上下文投影（Model Context Projection）**：
服务端从持久会话事实和当前工作区中为一次模型调用选取的有限上下文；它不是 Agent 事件流的完整重放。
_Avoid_: 会话历史、完整事件、工作区摘要

**模型适配器（Model Adapter）**：
服务端连接特定模型协议并将其流式响应转换为内部模型事件的边界；MVP 的实现直接适配 DeepSeek V4 Pro，并完整保留 `reasoning_content`、回复和工具调用增量。
_Avoid_: Agent 传输器、OpenAI SDK、LLM 客户端

**执行计划（Execution Plan）**：
Agent 为多步骤、大范围或需要确认的回合公开维护的工作步骤；简单明确的低风险操作不要求创建计划。
_Avoid_: 操作提案、工具列表、内部思考

**自主运行预算（Autonomy Budget）**：
一个 Agent 回合在再次征求用户继续之前可使用的模型生成、工具调用和运行时间额度。
_Avoid_: 配额、限流、超时

**执行过程（Execution Trace）**：
一个 Agent 回合中原始推理记录、计划版本、工具调用、画布效果、确认和错误组成的可展开时间线。
_Avoid_: 日志、思考过程、调试面板

**写执行租约（Write Execution Lease）**：
宿主授予某个已连接编辑器实例、使其成为特定文档唯一 Agent 写工具执行者的临时权利。
_Avoid_: 文档锁、会话锁、编辑权限

**回合唤醒任务（Turn Wake-up Job）**：
后台执行器用于可靠发现并继续某个待运行 Agent 回合的持久任务；它只携带回合身份，不复制会话状态，重复投递时仍由回合状态和执行租约决定能否运行。
_Avoid_: Agent 回合、事件、执行计划

**Agent 工具目录（Agent Tool Catalog）**：
面向模型公开的精选画布能力集合；每项工具具有稳定语义、结构化参数、风险级别、前置条件、可逆性和结果定义。
_Avoid_: store actions、命令列表、插件 API

**风险策略（Risk Policy）**：
模型之外用于确定工具调用能否自主执行、是否必须经过确认门或应被拒绝的一组可测试规则。
_Avoid_: 模型判断、权限提示、工具白名单

**大范围修改（Large Change）**：
预计影响至少十个对象，或者预计影响至少三个且达到当前文档对象总数四分之一的画布修改；新建对象计入影响数量。
_Avoid_: 批量操作、大改、复杂操作

**已解析目标（Resolved Target）**：
Agent 通过观察阶段确定、由稳定节点 ID 和对应文档 revision 标识的画布对象；写工具只能作用于已解析目标。
_Avoid_: 节点描述、查询条件、图片坐标

**已解析历史目标（Resolved History Target）**：
Agent 从当前历史摘要中明确识别、且仍处于合法撤销或重做位置的历史条目或执行批次。
_Avoid_: 上一步、刚才的修改、裸 undo

**目标澄清（Target Clarification）**：
多个对象都合理符合用户指代时，Agent 通过非持久的画布高亮和编号让用户明确目标的交互。
_Avoid_: 目标确认、模型猜测、选择节点

**Agent 高亮（Agent Highlight）**：
Agent 在观察、计划和执行期间用于标示关注对象的临时画布覆盖层；它不改变用户选择，也不属于文档内容。
_Avoid_: selection、节点状态、画布标注

**执行回执（Execution Receipt）**：
客户端对某个工具调用已产生或确定未产生持久画布效果的证明；重复收到同一调用时返回原回执而不再次执行。
_Avoid_: 工具结果、确认响应、操作日志

**文档提交（Document Commit）**：
宿主对一次 Agent 画布修改及其执行身份已经持久保存的确认；写工具只有取得该确认后才算成功。
_Avoid_: 本地命令、自动保存、执行回执

**需要核对（Reconciliation Required）**：
系统无法证明某次工具调用是否已影响画布，因而必须停止自动执行并等待核对的回合状态。
_Avoid_: 失败、重试中、未知错误

**被用户停止（Stopped by User）**：
用户要求 Agent 不再继续当前回合的终止状态；已经完成的画布操作继续保留在原执行批次中。
_Avoid_: 撤销、取消修改、暂停

**确认门（Approval Gate）**：
Agent 在执行高风险、大范围或意图不明确的操作前，必须取得用户明确授权的边界。
_Avoid_: 二次确认、弹窗确认

**操作提案（Action Proposal）**：
Agent 在确认门前提交的、目标与影响范围明确的一组高风险画布操作；用户授权只对该提案及其对应的文档状态有效。
_Avoid_: 执行计划、工具调用、确认内容
