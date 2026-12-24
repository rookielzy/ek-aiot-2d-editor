# 74: 空压机站案例

**What to build:** 用可编辑的机组图分别观察运行、加载、卸载和储气罐压力。

**Blocked by:** [23 · 液位、进度与储气罐压力](./23-tank-progress.md)、[26 · 机械摆动、输送带与空压设备](./26-mechanical-motion.md)、[38 · 保存人工模拟场景并确定性回放](./38-scenario-replay.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[83 · 验证九类案例的跨壳交付](./83-release-roundtrip.md)

## 验收标准

- [x] 切换运行未加载、加载、卸载和停机，运行标记与加载标记各自正确。
- [x] 压力随样例变化，缺值时显示未知，不画成液位。冷干机可独立显示故障。
- [x] 两壳回放同一人工输入，修改一项映射、导出并交叉重开后结果一致。

## 验证依据

- [需求追踪](../trace.md)　Q7、Q20、Q65、Q71、Q72
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 工单 74 实现与验收

基线 `6e9bd88`，实现 `413d7b9`，Linux、Node `v26.11.1`、Vitest `4.1.5`、Schema v6。使用共享文档、内置人工模拟场景与真实 Konva Stage（jsdom + 2D Canvas 替身）。使用说明见[空压机站模拟案例](../../../apps/shared/air-station-frames/README.md)。

| 追踪 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q7、Q71 | Vue/React 中英文（`zh-CN`、`en-US`）在 `full` 与 `static` 观看模式切换 `runningUnloaded`、`loaded`、`unloaded`、`stopped`、`dryerFault` | 空压机分别为「运行 · 卸载」「运行 · 加载」「运行 · 卸载」「停机 · 卸载」「停机 · 卸载」（英文 `Running/Stopped · Loaded/Unloaded`），冷干机停机故障仍独立显示「停机 · ⚠ 故障」／`Stopped · ⚠ Fault` |
| Q20、Q71 | 储气罐量程 `0–1 MPa`，输入 `0.35 / 0.8 / 0.6 / 0.2 / null / 1.2`；空压机 `load: null`、冷干机运行且 `fault: true` | 进度条宽 `56 / 128 / 96 / 32 / 无 / 160`（1.2 提示「越界已限位」），测点显示 `压力 / Pressure: 0.35–0.80 MPa` 与 `-- MPa`，全程无 `.liquid-wave` 液位波浪；`load: null` 显示「运行 · 负载未知」，冷干机运行故障显示「运行 · ⚠ 故障」 |
| Q65 | `createScenarioPlayer` 在预览模式按 `0 → 1000 → 2000 → 3000 → 4000 ms` 及乱序 `4000 → 1000 → 0 → 3000 → 2000 ms` 回放内置场景 `空压机站工况`，并并行验证双 Stage 实例隔离 | 正序与乱序结果一致，测点带「模拟 · 」前缀，诊断 `source` 为 `"simulation"`、`activeEffects` 含 `rangeFill`；实例 B 定位不影响实例 A，退出清理 `.range-bar`；场景仅含 5 个确定性输入字段，无现场快照或凭证 |
| Q72 | Vue（`createEditorStore` / `HeadlessEditor`）与 React（`createEditorController`）将储气罐 `max` 由 `1` 改为 `2`，撤销/重做，与规范化 `createCanonicalEditedAirStationJson()` 逐字节比对后导出重开回放 | 双壳导出 JSON 均与规范化修改稿字节一致；撤销恢复原文档、重做恢复新量程；重开回放 `1000 ms` 进度条宽由 `128` 变为 `64`（`0.8 / 2 × 160`），`4000 ms` 仍为未知且无液位 |
| Q72 | `mountDemoControls` 挂载 `?demo=air` 与 `?demo=air&lang=en`，切换工况、模式、静态并执行 `/api/devices` 与实时端点 | 控制条输出中英文摘要（缺值统一为 `-- MPa`），`getDemoCase` 使用 `hasOwnProperty` 防原型键；`/api/devices` 返回 3 台模拟设备、实时端点返回 `[]`，卸载恢复原容器节点 |

首轮全仓验证：`pnpm typecheck`（10 个 workspace 项目）与 `pnpm lint`（`eslint .`）通过。自动化测试：`apps/playground` 8 文件 31 项、`apps/react-playground` 8 文件 19 项、`packages/agent-protocol` 202 项、`packages/editor-agent` 57 项、`packages/editor-core` 1217 项、`packages/editor-pdf` 10 项、`packages/editor` 262 项、`packages/editor-react` 235 项、`apps/agent-server` 89 项通过／65 项跳过（合计 2,122 通过、65 跳过、0 失败；注：初次并行 `pnpm -r test` 时 `apps/agent-server` 因 CPU 竞争出现 6 项超时，串行复跑全部通过）。

复审修复：移除无调用方的 `apps/shared/stationControls.ts`；将 `airStationFrames` 改为由 `AIR_STATION_FRAME_TABLE` 派生并复用管道几何工厂；`demoControls.ts` 使用 `DemoLocale` 并校验 `EditorMode`；`demoCatalog.ts` 使用 `hasOwnProperty` 查找；抽取共享测试辅助 `apps/shared/airStationTestUtils.ts` 并补充双实例隔离、诊断断言与 React 英文静态验证；统一缺值格式 `-- MPa` 与测点双语名 `压力 / Pressure`；修正基线提交号为 `6e9bd88`。

未验证范围：未接入真实空压机/PLC 硬件；未在真实浏览器采集关键帧 PNG 截图（需在 `#83` 汇总前补采）；未进行人工窄屏/键盘浏览器交互、逐像素比对或读屏检查。
