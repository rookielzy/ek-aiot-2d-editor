# 69: Agent 查询对象与解释动效

**What to build:** 在两壳用自然语言询问水泵为何不转，返回已解析目标、实际诊断和修复建议。

**Blocked by:** [39 · 解释为什么某条规则没有生效](./39-rule-diagnostics.md)、[42 · 保存独立预设与共享模板](./42-shared-templates.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[70 · Agent 创建、修改和删除单项动效](./70-agent-edit.md)、[73 · Agent 检查工程风险](./73-agent-audit.md)

## 验收标准

- [ ] 两壳共用同版本工具目录，支持查部件、规则、字段、模板和有效来源，重名目标先澄清。
- [ ] 区分缺转速、被覆盖和暂停。无原值权限时给获准摘要，不推测未授权读数。
- [ ] 纯查询无执行批次和写操作，不读取凭证，不下发设备指令。

## 验证依据

- [需求追踪](../trace.md)　Q47、Q48、Q64、Q73
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 本地验收 · 2026-12-24（Catalog v5 / Schema v6）

Linux、Node 22.12+、pnpm 10.30.2、Vitest 4.1.5，v6 文档。

- **工具目录与双壳一致性（Q48、Q64）**：`packages/agent-protocol` 升至 `AGENT_TOOL_CATALOG_VERSION = 5`，新增 4 项纯只读工具：`motion.inspect`、`motion.rules.find`、`motion.fields.list`、`motion.templates.list`（保留拓扑目录常量 v4）。Vue 与 React 双壳共享 `editor-core` 的 `inspectNodeMotionForAgent` / `findMotionRulesForAgent` / `listMotionFieldsForAgent` / `listMotionTemplatesForAgent` 并通过同一份 `EditorToolPort` 契约测试（Vue 12/12、React 15/15）。
- **重名澄清与诊断解释（Q47、Q48）**：双壳集成测试以两台同名“循环泵”节点、`runningStatus=42` + 转速 `empty`、高温（优先级 80）与故障（优先级 100）以及暂停状态验证：`motion.inspect` 先返回 `needs_clarification` 并触发画布临时高亮；解析目标后准确区分 `missing_speed`（附 `check_speed_binding` 建议）、`rule_overridden`（指向 `fault-red`）与 `playback_paused`，并支持按字段/设备/模板反查规则与模板引用/版本不匹配/缺失引用。
- **权限脱敏与纯查询边界（Q64、Q73）**：`canReadMotionValue` 返回 `false` 或质量为 `authPaused` 时省略 `value`、`degrees`、`current` 与非恒定 `parameter.value`，仅返回获准摘要；React 切换 `canReadMotionValue` 时通过 ref + memoized `agentMotionSource` 保持同一 Agent 客户端实例不重建。连接摘要仅输出 `{ id, name, enabled }`，不含 `credentialRef`、`auth`、`headers`、`baseUrl`；纯查询回合无执行批次、无写租约、无文档提交、文档 revision 不变且无设备写/控制请求。
- **未实测范围**：未连接真实 DeepSeek API 与真实现场设备接口，未做浏览器像素级窄屏与长时回归；`apps/shared/fakeAgent.ts` 已支持中英文动效诊断问句与澄清闭环供本地 Playground 演示。
