# 70: Agent 创建、修改和删除单项动效

**What to build:** 让 Agent 为指定泵配置运行条件、参数映射及预设，再按用户要求修改或删除。

**Blocked by:** [33 · 为规则配置受控计算](./33-safe-calculations.md)、[69 · Agent 查询对象与解释动效](./69-agent-inspect.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[71 · Agent 批量适配规则与预设](./71-agent-batch.md)、[72 · Agent 生成可回放的联动演示](./72-agent-scenarios.md)

## 验收标准

- [ ] 用真实存在的字段、部件和表达式，与人工配置在同一时刻一致。缺项不得猜测。
- [ ] 复用正式命令、写执行租约、确认门和宿主提交。删除先确认，目标或版本变化后旧授权无效。
- [ ] 只读和非编辑模式不能写。验证执行回执、失败披露及批次撤销。

## 验证依据

- [需求追踪](../trace.md)　Q12、Q16、Q17、Q64、Q73
- 重点场景　I 模式与权限
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 本地验收 · 2026-12-24（Catalog v6 / Schema v6）

Linux、Node 22.12+、pnpm 10.30.2、Vitest 4.1.5，v6 文档。

- **工具目录与协议契约（Catalog v6）**：`packages/agent-protocol` 升至 `AGENT_TOOL_CATALOG_VERSION = 6`（保留 v4 拓扑常量与 v5 只读动效常量及 V4/V5 解析器），新增 4 项语义化持久写工具：`motion.rotation.set`、`motion.style.upsert`、`motion.preset.apply`、`motion.rule.delete`（均纳入 `PERSISTENT_CANVAS_TOOL_NAMES`，server-owned `fencingToken` 不暴露给模型；`motion.rule.delete` 默认基础风险为 `approval_required`）。`motionConditionSchema` 保持顶层闭合叶节点与受控组节点，避免 `json-schema-to-ts` 递归展开导致的 `TS2589`。
- **真实字段校验与人工等价（Q12、Q16、Q17）**：Vue 与 React 双壳共享 `editor-core` 的 `prepareMotionRotationSetForAgent` / `prepareMotionStyleUpsertForAgent` / `prepareMotionPresetApplyForAgent` / `prepareMotionRuleDeleteForAgent`。缺部件、缺连接、缺设备、缺字段、类型不符、枚举越界、单位不兼容及字面除零均结构化拒绝且不改变文档 revision。Q16 受控计算（`actualPower / ratedPower`，`kW`）与人工规则一致且支持运行时除零定位；Q17 同叶轮 `directionInput` + 全部 5 类参数来源在固定时刻（`t = 0 / 1.5 / 3.0s`）下与人工配置 `evaluateRotation` / `advanceRotation` 结果一致；样式规则与 `evaluateStyleRules` 一致；Q12 独立预设、共享模板同步发布及 `detach_template` 断开同步均通过。
- **正式命令、确认门、回执与批次撤销（Q64、Q73）**：复用正式动效命令、写执行租约、`ActionProposal` 确认门与宿主 `DocumentCommitAdapter`。双壳端到端验证 `motion.rule.delete` 先请求批准；篡改 `ruleId` 或文档 revision 变化时旧授权返回 `stale_approval`；宿主提交失败自动回滚并披露 `document_commit_failed`；提交成功后产出 `tool.receipt`；批次位于历史顶部时可整体撤销。无凭证泄露，未发起任何非 GET 或设备控制请求。
- **模式与只读权限守卫（场景 I）**：双壳新增可选 `readOnly` 属性（`editable = mode === "edit" && !readOnly`），并在 `AgentClient`、`EditorToolExecutor` 与壳层 `EditorToolPort` 三层强制 `canWrite()`。验证 `edit` 可写 → `edit + readOnly` 拒绝写入（`read_only_mode`，只读 `motion.inspect` 仍可用且 React 不重建 `AgentClient`）→ `preview` / `display` 隐藏并禁用 Agent 工作区。
- **未实测范围**：未连接真实 DeepSeek API 与真实现场设备接口；未做真实浏览器像素级回归与屏幕阅读器检查；`apps/agent-server` 若缺少 PostgreSQL 容器，数据库集成用例按环境跳过或沿用既有配置。
