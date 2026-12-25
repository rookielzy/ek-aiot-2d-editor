# 75: 水处理系统案例

**What to build:** 让作者在同一张图上验证液位、连续阀位和双向管道。

**Blocked by:** [18 · 开关阀与调节阀姿态](./18-valve-position.md)、[20 · 双向流量与静态运行箭头](./20-signed-flow.md)、[23 · 液位、进度与储气罐压力](./23-tank-progress.md)、[38 · 保存人工模拟场景并确定性回放](./38-scenario-replay.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[83 · 验证九类案例的跨壳交付](./83-release-roundtrip.md)

## 验收标准

- [x] 超量程时液位受限且保留原读数和越界提示，缺值不显示成零。
- [x] 0–100% 映射 0–90°。阀位从 20% 向 80% 线性过渡，总时长 200 ms，100 ms 时改到 40%，从 45° 转向 36°。
- [x] 逆流转静态后保留方向与流量。修改量程再导出，另一壳重开并回放后结果相同。

## 验证依据

- [需求追踪](../trace.md)　Q7、Q24、Q59、Q65、Q71、Q72
- 重点场景　E 高频改值
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 工单 75 实现与验收

基线 `92bac45`，Linux、Node `v26.11.1`、Vitest `4.1.5`、Schema v6。使用共享文档、内置人工模拟场景与真实 Konva Stage（jsdom + 2D Canvas 替身）。使用说明见[水处理系统模拟案例](../../../apps/shared/water-system-frames/README.md)。

| 追踪 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q7、Q71 | 清水池 `rect`（`rangeFill.kind = "level"`，量程 `0–100 %`）在中英文（`zh-CN`、`en-US`）及 `full`/`static` 模式下输入 `50 / 0 / 120 / -10 / null` | 液位均值 `y = 100 / 200 / 0 / 200 / 无 .liquid-wave`；`120` 与 `-10` 分别保留原读数并提示「越界已限位」／`Out of range · Clamped`；`null` 隐藏波浪并显示「信号未知」／`Unknown signal`、测点 `-- %`（不显示为零），`inspectMotion("tank").activeEffects` 为空 |
| Q24、E | 调节阀 `0–100% → 0–90°`（`followMs = 200`）手动 `rAF` 时钟与场景回放：从 `20%` 向 `80%` 线性过渡，100 ms 时改到 `40%` | 初始 `18°`，100 ms 时 `45°`，输入 `40%` 后测点与反馈立即变为 `40 %`，200 ms 时 `40.5°`，300 ms 时到达 `36°`（未抵达 `72°`）；静态 `63% → 56.7°`，`120% → 90°` 并保留越界提示 |
| Q59、Q71 | 双向主管道 `flowSpeedMode = "signed"`（`fullScale = 100`、`flowSpeed = 120`、`start = 2`、`stop = 1`），依次测试 `+50 / -25 / +1.5 / +0.8 / -1.5 / 0 / null`、正反转相位保持与逆流转静态 | 速度分别为 `+60 / -30 / 保持正向 / 停止 / 停止 / 0 / 0`；`+25` 切 `-25` 时 `dashOffset` 保持连续并反向推进；逆流 `-25` 转 `static` 后 `.pipe-runtime-arrow` 仍指反向，`.pipe-state` 为「反向 · -25」／`Reverse · -25`，测点为 `流量 / Flow: -25 m³/h`；`0` 与 `null` 隐藏箭头并区分「停止 · 0」与「等待首包」／`-- m³/h` |
| Q65 | `createScenarioPlayer` 在预览模式按 `0 → 1000 → 1050 → 1100 → 1200 → 1300 → 2000 → 3000 → 3200 ms` 正序及乱序回放 `水处理系统工况`，并验证双 Stage 实例隔离 | 正序与乱序一致（`1100 ms` 阀位 `45°` 且读数立即 `40 %`，`3000 ms` 从 `36°` 起始关阀，`3200 ms` 到达 `0°`）；回放时 `source` 为 `"simulation"`，实例 B 定位不影响实例 A，退出清理 `.liquid-wave`；场景仅含 3 个确定性输入字段，无现场快照或凭证 |
| Q72 | `HeadlessEditor`、Vue（`createEditorStore`）与 React（`createEditorController`）将清水池 `rangeFill.max` 由 `100` 改为 `200`，撤销/重做，与规范化 `createCanonicalEditedWaterSystemJson()` 逐字节比对并导出重开回放 | 三者导出 JSON 字节一致；撤销恢复原文档、重做保持新量程；重开回放 `0 ms` 液位均值 `y = 150`、`2000 ms` 为 `y = 80`（不再越界），阀位转向与逆流转静态结果一致 |
| Q72 | `mountDemoControls` 挂载 `?demo=water` 与 `?demo=water&lang=en`，切换工况、模式与静态并调用 `/api/devices` 和实时端点 | 输出中英文摘要；`/api/devices` 返回 `tank / valve / meter` 3 台模拟设备，实时端点返回 `[]`，卸载恢复原 DOM |

核心修复（#75 回放发现）：`packages/editor-core/src/stage/createStage/runtimeDisplay.ts` 的 `clearPreview()` 此前仅重置 `movingFlowOverlays` 内管道的 `dashOffset(0)`；当场景回放从零流帧（如 `3000/3200 ms`）倒回运动帧（`1200 ms`）时，已停流管道保留了旧偏移导致相位不一致。改为遍历 `params.nodeIdToRender.values()` 重置所有 `flowOverlay` 偏移，并在 `packages/editor-core/src/__tests__/createStage-bindings.test.ts` 新增回归用例。另抽取公共测试辅助 `apps/shared/demoStageTestUtils.ts`，`airStationTestUtils.ts` 改为复用该模块。

全仓验证：`pnpm typecheck`（10 个 workspace 项目）、`pnpm lint`（`eslint .`）与改动文件 `prettier --check` 全部通过。全仓串行 Vitest：`packages/editor-core` 102 文件 1,218 项、`packages/editor` 35 文件 262 项、`packages/editor-react` 30 文件 235 项、`packages/agent-protocol` 3 文件 202 项、`packages/editor-agent` 5 文件 57 项、`packages/editor-pdf` 2 文件 10 项、`apps/playground` 9 文件 38 项、`apps/react-playground` 9 文件 21 项、`apps/agent-server` 11 通过 / 2 跳过文件（89 通过、65 跳过），合计 2,132 通过、65 跳过、0 失败。

未验证范围：未接入真实水处理 PLC/现场传感器；未在真实浏览器采集关键帧 PNG 截图（需在 `#83` 汇总前补采）；未进行人工窄屏/键盘浏览器交互、逐像素比对或读屏检查。
