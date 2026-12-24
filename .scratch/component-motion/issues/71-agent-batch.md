# 71: Agent 批量适配规则与预设

**What to build:** 按各自设备配置整组泵，预览兼容项、待修复项、引用变化和影响范围。

**Blocked by:** [70 · Agent 创建、修改和删除单项动效](./70-agent-edit.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　没有后续任务直接依赖本项，仍需按本阶段要求验收。

## 验收标准

- [ ] 可创建自定义预设并批量套用。20 台中两台缺字段时，预检列明 18 台兼容和 2 台待修复，确认后仅所选兼容泵采用各自的输入。
- [ ] 覆盖两条独立的确认门槛，包括至少 10 个对象，或至少 3 个且占文档对象数至少四分之一。撤回、变更目标或拒绝后不得误写。
- [ ] 执行失败诚实报告已完成与未完成项，批次仍在历史顶部时可一起撤销。

## 验证依据

- [需求追踪](../trace.md)　Q12、Q49、Q64、Q66
- 重点场景　G 批量与引用、I 模式与权限
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 本地验收 · 2026-12-24（Catalog v7 / Schema v6）

Linux、Node 22.12+、pnpm、Vitest 4.1.5，v6 文档（无画布与双壳挂载实测，固定时钟 / 无播放时钟回归）。

- **工具目录与协议契约（Catalog v7）**：`packages/agent-protocol` 升至 `AGENT_TOOL_CATALOG_VERSION = 7`（保留 v4/v5/v6 兼容常量与校验器），新增 1 项只读批量预检工具 `motion.batch.preview` 与 2 项持久写工具 `motion.preset.save`、`motion.batch.apply`；`persistentCanvasToolTargetIds` 与 `agentToolAffectedObjectCount` 精确统计单预设来源与批量目标数量，DeepSeek 适配层继续对持久写工具隐藏 server-owned `fencingToken`。
- **自定义预设、20 台批量预检与按各自设备适配（Q12、Q49、Q66、场景 G）**：Vue 与 React 双壳共享 `editor-core` 的 `previewMotionBatchForAgent`、`prepareMotionPresetSaveForAgent`、`prepareMotionBatchApplyForAgent`（复用正式 `saveMotionEntry`、`planMotionCopy`、`planMotionEntry` 与原子 `node.motion.copy` 命令）。实测创建自定义独立预设并在 20 台循环泵（2 台缺 `rpm`）上预检：准确列明 18 台兼容（逐台列出适配到自身设备 `dev-1..dev-18` 的输入与模板引用变化）和 2 台待修复（`pump-19`、`pump-20` 含缺失原因与修复提示）；混入不兼容泵时整批原子拒绝并披露 `completedTargetIds: []` 与 `incompatibleTargets`；确认后仅 18 台兼容泵写入各自设备输入，独立跨连接来源（`conn-header / header-1 / dir`）保持不变且连接引用完整列出（Q66），2 台缺字段泵保持原状；另验证 Q49 四台泵（2 兼容、1 缺字段经 `fieldMapping` 修复、1 缺叶轮部件，拦截类型/单位/枚举不匹配）及 Q12 独立预设不追溯、共享模板发布同步、跳过冲突保留与转独立断开同步。
- **双独立确认门槛与防误写守卫（Q64）**：`risk-policy`、`previewMotionBatchForAgent` 与双壳 `AgentClient` 共同验证两条独立门槛——至少 10 个对象（10/100 触发确认，9/100 自动）及至少 3 个且占文档对象数至少 25%（3/12 触发确认，3/13 与 2/4 自动）。验证拒绝（`rejectActionProposal`）、撤回（`stopTurn` / `turn.stopped`）、转向（`steering_message.created`）、篡改目标列表或参数及文档 revision 变化均触发 `stale_approval` 或阻断迟到执行，绝不误写。
- **失败诚实报告、批次撤销与只读/模式守卫（Q64、场景 I）**：验证多步骤批次（步骤 1 `motion.preset.save` 提交成功、步骤 2 `motion.batch.apply` 宿主 `DocumentCommitAdapter` 失败）自动回滚步骤 2 并返回 `document_commit_failed`，`turn.partially_completed` 诚实列明已完成项与未完成项；完整成功与部分完成批次在位于历史顶部时均可一次整体撤销回初始文档（含 JSON 往返校验通过）。验证 `edit + readOnly` 允许只读 `motion.batch.preview`（未取样时不猜测字段）、拒绝 `motion.preset.save` / `motion.batch.apply`（`read_only_mode`）且 React 切换 `readOnly` 不重建 `AgentClient`；`preview` / `display` 隐藏 Agent 入口；全程零非 GET 请求、零凭证泄露。
- **自动化回归**：全仓 `pnpm typecheck`（10/10）、`pnpm lint`、`pnpm format:check` 均通过；串行测试通过：`agent-protocol` 200/200、`editor-core` 1202/1202、`editor-agent` 52/52、`editor` 259/259、`editor-react` 232/232、`playground` 24/24、`react-playground` 17/17、`agent-server` 非 PostgreSQL 套件 89/89。
- **未实测范围**：未连接真实 DeepSeek API 与真实现场设备接口；未运行依赖外部 Docker/PostgreSQL 容器的 `agent-server.postgres.test.ts` 与 `deepseek-model.smoke.test.ts`；未做真实浏览器视觉与屏幕阅读器检查。
