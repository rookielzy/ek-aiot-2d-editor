# 72: Agent 生成可回放的联动演示

**What to build:** 用自然语言生成泵阀演示、人工输入与故障恢复序列，先检查目标和依赖再提交。

**Blocked by:** [61 · 在时间轴组合和嵌套序列](./61-nested-sequences.md)、[70 · Agent 创建、修改和删除单项动效](./70-agent-edit.md)

**Status:** done

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　没有后续任务直接依赖本项，仍需按本阶段要求验收。

## 验收标准

- [x] 明确模拟标记及时间顺序，缺失目标、循环和不可达等待给出具体原因。
- [x] 生成的场景可编辑、回放和撤销，不能保存现场快照或控制设备。
- [x] 双壳固定时钟与人工结果一致，超出权限走现有确认流程。

## 验证依据

- [需求追踪](../trace.md)　Q30、Q46、Q51、Q64
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 本地验收 · 2026-12-24（Catalog v8 / Schema v6）

Linux、Node 22.12+、pnpm、Vitest 4.1.5，v6 文档（无画布、固定时钟 `createStage` 与双壳挂载实测）。

- **工具目录与协议契约（Catalog v8）**：`packages/agent-protocol` 升至 `AGENT_TOOL_CATALOG_VERSION = 8`（保留 v4/v5/v6/v7 兼容常量与校验器），新增 1 项只读预检工具 `motion.scenario.preview`（顶层 `arguments` 为对象，`plan` 区分 `sequence`/`scenario`，满足 DeepSeek tool schema 约束）与 2 项持久写工具 `motion.sequence.apply`、`motion.scenario.save`（均隐藏 server-owned `fencingToken`）；`persistentCanvasToolTargetIds` 与 `agentToolAffectedObjectCount` 精确去重统计 `steps` + `clearTargetIds`（场景保存计 1）。拒绝 `sampled`、`liveSnapshot`、`deviceCommand` 等越界字段及越界贝塞尔曲线参数。
- **模拟标记、时间顺序与阻断诊断（Q30、Q46）**：`editor-core` 新增原子命令 `createApplySequencePlanCommand`（`node.motion.sequence-plan`）与共享模块 `motionAgentScenario.ts`。`motion.scenario.preview` 始终返回明确模拟标记（`isSimulated: true`、`source: "artificial_inputs"`、`liveSnapshotIncluded: false`、`deviceControlAllowed: false`）与按时间排序的序列/场景时间线、等待信号清单。实测准确拦截并给出具体原因与修复提示：缺失目标（`missing_target`）、2/3 节点依赖环（`dependency_cycle` 含 `cyclePath`）、等待无限循环完成或周期越界（`unreachable_wait`）、冲突嵌套父组（`inconsistent_group_parent`）、非单调帧（`non_monotonic_frames`）、未绑定输入（`unbound_input`）、故障值非空（`invalid_fault_value`）及未启用 `overwriteExisting` 的同名场景冲突（`scenario_already_exists`）；`timeoutStop` 作为 `warning` 不阻断合法演示。
- **可编辑、确定性回放、禁止快照/控设备（Q46、Q51）**：`lookupDevice` 仅通过 `discoverDeviceRealtimeProperties` 读取字段元数据，绝不读取实时 `.value`；实测设备实时值 `99999` 未进入任何生成的序列步骤或场景帧，数据请求执行器零非 GET/设备控制调用。生成的泵→管（含数值关键帧与三次贝塞尔缓动）→阀嵌套序列与故障恢复场景（`t = 0` 正常、`t = 1000` `offline`/`expired`、`t = 2500` 恢复）均通过 Schema v6 JSON 往返校验，可用正式 `createSequenceGroupCommand` / `createSetSequenceStepCommand` 编辑并撤销，支持 `createScenarioPlayer` 确定性回放与往返定位（`0 → 1000 → 2500 → 1000 → 2500 ms` 结果完全一致），批次位于历史顶部时可一次整体撤销回初始文档。
- **双壳固定时钟等价与权限确认门（Q51、Q64）**：Vue `EditorShell` 与 React `ReactEditorShell` 使用相同 4 节点泵-管-阀样例验证：3/4 ≥ 25% 触发既有 `ActionProposal` 确认门，`clearTargetIds` 与 `overwriteExisting: true` 均升级为 `approval_required`（拒绝、篡改目标/参数或文档 revision 变化返回 `stale_approval` 且零写入）；批准后经宿主 `DocumentCommitAdapter` 提交并产出 `tool.receipt`，提交失败自动回滚并披露 `document_commit_failed`。固定时钟 `t = 0 / 499 / 500 / 600 / 1000 ms` 下双壳叶轮角度、管道 `dashOffset` 与阀柄显隐/角度均与人工配置逐时刻一致。`edit + readOnly` 允许只读 `motion.scenario.preview`、拒绝两项写操作（`read_only_mode`，React 切换 `readOnly` 不重建 `AgentClient`）；`preview` / `display` 隐藏 Agent 工作区。
- **自动化回归**：全仓 `pnpm typecheck`（10/10，含修复 `vue-tsc -b` 兼容的 `.at(-1)`）、`pnpm lint`、`pnpm format:check` 均通过；串行测试通过：`agent-protocol` 201/201、`editor-core` 1207/1207、`editor-agent` 55/55、`editor` 260/260、`editor-react` 233/233、`playground` 24/24、`react-playground` 17/17、`agent-server` 非 DB/非 smoke 套件 11/11 文件 89/89 通过（2 文件 / 65 项因缺少 PostgreSQL 容器与真实 DeepSeek 凭证跳过）。
- **未实测范围**：未连接真实 DeepSeek API 与真实现场设备接口；未运行依赖外部 Docker/PostgreSQL 容器的 `agent-server.postgres.test.ts` 与 `deepseek-model.smoke.test.ts`；未做真实浏览器像素级视觉回归、窄屏触控与屏幕阅读器检查。
- **审查修复（`code-review`）**：基于 `ef14867..43ababe` 完成 Standards 与 Spec 双轴审查后，补齐了 `motionAgentScenario.ts` 字段元数据投影（缓存不再保留实时 `value`）、阻止因前驱自身校验失败而误报 `missing_predecessor`、校验直接核心调用下的空 `frame.inputs`、将非名称类校验错误码由 `invalid_scenario_name` 修正为 `invalid_sequence_step`、提取 `invalidScenarioFailure` 与 `finalizeScenarioOutputResult` 消除重复代码，并新增 Agent 生成序列的运行时 `timeoutStop`、`timeout continue`、自然完成及手动停止/取消清理回归用例（Q30）。
