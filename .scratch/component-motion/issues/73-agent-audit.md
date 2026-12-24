# 73: Agent 检查工程风险

**What to build:** 询问冲突、缺失绑定和性能风险时，引用管理器、交付检查及帧耗时的实际证据。

**Blocked by:** [45 · 按终端性能调整画质并监测播放](./45-quality-sdk.md)、[55 · 跨环境交付完整工程包](./55-project-package.md)、[69 · Agent 查询对象与解释动效](./69-agent-inspect.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　没有后续任务直接依赖本项，仍需按本阶段要求验收。

## 验收标准

- [ ] 能定位受影响对象并解释覆盖冲突、静态替代、工程包缺资源与潜在性能风险。
- [ ] 无实测时标明是估计，不虚报达标。无原值授权时不传真实读数。
- [ ] 仅检查不修改文档或发布策略，用户要求修复时另走受控写工具。

## 验证依据

- [需求追踪](../trace.md)　Q50、Q55、Q62、Q64
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 本地验收 · 2026-12-24（Catalog v9 / Schema v6）

Linux、Node 22.12+、Vitest 4.1.5，Schema v6 文档 / Agent 工具目录 v9。使用说明见 `docs/agent-design.md` 第 2.9 节。

- **证据整合与问题定位（Q50、Q62）**：`packages/agent-protocol` 升至 `AGENT_TOOL_CATALOG_VERSION = 9`，新增纯只读工具 `motion.audit`（顶层参数严格 `additionalProperties: false`，拒绝 `blockWarnings`、`allowUnsafeResources`、`activeRuleBudget`、`autoFix` 等越权参数，保留 Catalog v4–v8 兼容常量与校验器）。Vue 与 React 双壳共享 `editor-core` 的 `auditMotionProjectForAgent`，汇聚动效管理器（`listMotionRules`）、交付检查（`checkMotionPublish` 默认策略）、完整工程包预检（`preflightProjectMaterials`、`PROJECT_PACKAGE_LIMIT`、`inspectSvg`、`validFrameAsset`、`validSvgPart`、底图与连接 URL 安全检查）及实时帧耗时（`StageHandle.getMotionMetrics()`），精准定位覆盖冲突、静态替代缺失、缺失绑定/单位漂移、非法计算/闪烁叠加、缺物料（通过 `affectedNodeIds` 归因全部引用节点）、缺部件、未注册扩展、模板缺失/版本不匹配、危险 SVG、不安全底图/连接地址及超体积预算。
- **估计/实测区分与脱敏边界（Q55、Q62、Q64）**：无 `getMotionMetrics` 或 `frameIntervalMs === null` 时明确标记 `evidenceBasis: "estimated"`、`isEstimate: true`、`complianceStatus: "unverified_estimate"` 并附免责声明，绝不虚报达标；存在慢帧/降级/高延迟实测时报告精确 `frameIntervalMs`、`updateLatencyMs`、`level`、`reason`、`degradations`；单次健康帧耗时明确标注不等同于五档规模压测或长稳达标。`checkMotionPublish` 新增可选 `canRead` 守卫并由 `auditMotionProjectForAgent` 传入 fail-closed `effectiveCanRead`（未授权或 `authPaused` 时不读取实时值，阻断除零侧信道同时保留字面 `A/0` 与元数据单位漂移检测）；`bindingDiagnostics` 无权限时彻底省略 `value`；连接与底图安全告警不回显原始 URL、`username`/`password`、`credentialRef`、`auth` 或 `headers`。
- **只读与受控修复（Q64）**：`motion.audit` 在 `edit + readOnly` 模式下仍可用，零写租约、零执行批次、零 `DocumentCommitAdapter` 调用、文档 `revision` 与发布策略不变；用户要求修复时另走受控写工具（双壳均验证 `motion.style.upsert` 经写租约、宿主提交与 `undoBatch`）。React 切换 `canReadMotionValue` 时保持同一 `AgentClient` 实例不重建。
- **验证结果**：`pnpm typecheck`（10/10 项目）、`pnpm lint` 及 30 个改动文件 Prettier 检查全部通过。串行全量测试：`agent-protocol` 202/202、`editor-agent` 57/57、`editor-core` 1216/1216（102 文件）、`agent-server` 89/89（65 跳过，2 文件跳过）、`editor`（Vue）262/262（35 文件）、`editor-react`（React）235/235（30 文件）、`playground` 25/25、`react-playground` 17/17 全部通过（注：并行 `pnpm -r test` 时 `agent-server` 因 CPU 竞争触发 5 秒超时，串行复测全部通过）。
- **未实测范围**：未连接真实 DeepSeek API 与现场设备接口，未执行浏览器像素级视觉/窄屏/多语言操作、五档规模压测或长时稳定性回归；`apps/shared/fakeAgent.ts` 已支持中英文工程风险审计问句与证据摘要格式供本地 Playground 演示。
- **复审修正**：依据 Standards / Spec 双轴评审收敛 `MotionAuditResult` 精确错误类型（移除 `Record<string, unknown>`），复用 `projectPackage.ts` 与 `motionAgentObservation.ts` 共享辅助函数消除重复与漂移，修正同优先级规则靠前获胜说明、区分设备状态节点与普通图形的静态替代修复提示、将 `motion.transform` 冲突改为手动修复提示、补齐仅模板库引用物料的安全校验与事件风暴/循环检测（`event_storm_risk` / `event_cycle`），阻止无读取记录时探测 `prop.value` 空值侧信道并修正零输入时的 `rawValuesRedacted` 标记；`motionAgentAudit` / `projectPackage` / `motionAgentObservation`（23/23）、Vue/React 审计集成测试、`pnpm typecheck`（10/10）、`pnpm lint` 及改动文件 Prettier 全部复测通过。
