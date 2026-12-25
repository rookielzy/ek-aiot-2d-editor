# 76: 配电监控案例

**What to build:** 用动力柜和电表演示通断、功率方向以及宿主异常提示。

**Blocked by:** [24 · 仪表指针与测点数值](./24-meters.md)、[25 · 安全的发光、闪烁与抖动](./25-emphasis.md)、[27 · 动力柜、群控柜和换热器的状态标记](./27-cabinet-signals.md)、[38 · 保存人工模拟场景并确定性回放](./38-scenario-replay.md)、[64 · 能量传输与工艺支路追踪](./64-process-trace.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[83 · 验证九类案例的跨壳交付](./83-release-roundtrip.md)

## 验收标准

- [x] 功率符号改变时流向反转，实际数值仍可见，通断由独立反馈决定。
- [x] 模拟宿主报告已确认但仍激活的异常，提示保留。画布交互不能确认告警或切换真实开关。
- [x] 静态、无颜色和断数情况下仍能判断状态。修改一项规则后在另一壳重开并回放复核。

## 验证依据

- [需求追踪](../trace.md)　Q5、Q7、Q29、Q65、Q71、Q72
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 工单 76 实现与验收

基线 `a80d319`，实现 `03a5a42`，Linux、Node `v26.11.1`、Vitest `4.1.5`、Schema v6。使用共享文档、内置人工模拟场景与真实 Konva Stage（jsdom + 2D Canvas 替身）。使用说明见[配电监控模拟案例](../../../apps/shared/power-monitor-frames/README.md)。

> 注：本工单中 Q7/Q71 仅覆盖配电监控案例涉及的 3 类能力（`power_cabinet` 通断状态标记、`electricity_meter` 仪表指针与读数、`pipe_path` I11 有符号能量传输 `glow`）；其余设备/效果由各自工单与 `#83` 追踪。场景中 `2000 ms`（`alarmUnack`）保持 `-45 kW` 不变，因为外部 `hostAlarms` 不写入文档或场景。

| 追踪 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q7、Q71 | 展示模式手动 `rAF` 时钟：`cabinet:power = true` 下 `meter:power` 由 `60 kW` 改为 `-45 kW` 再改为 `0 kW`；再验证 `cabinet:power = false` 下 `meter:power = 0` 与 `60 kW`；静态越界 `+120 / -120 kW` | 功率符号反转时母线 I11 光点连续反向（直接验证 `flowStyle.kind = "glow"` 且 `drawScene()` 调用 `createLinearGradient` 与限流 `<= 64` 的 `arc`；`dashOffset` 按 `+60 → -45 px/s` 连续推进不归零），`.pipe-state` 始终保留有符号数值（`正向 · 60` / `反向 · -45` / `停止 · 0`），电表指针 `351° → 280.125° → 209.25°`（`200 ms` 线性过渡）且测点即时更新；动力柜通断由 `cabinet:power` 独立决定（`false` 时即使电表为 `60 kW` 仍为 `○ 断电 / Off`）；越界限位 `405° / 135°` 并保留原读数与「超限」 |
| Q5、Q29 | Vue/React 中英文（`zh-CN`、`en-US`）展示模式推送未确认告警 `{ cabinet: { active: true, acknowledged: false } }`，暂停后由宿主更新为 `{ active: true, acknowledged: true }`，恢复并切静态；对 `#cabinet`、`.host-alarm`、`.style-feedback` 与容器触发 `pointerdown/pointerup/click`；最后宿主传 `{}` | 告警从「告警 · 未确认」更新为「告警 · 已确认仍激活」（英文 `Alarm · unacknowledged` → `Alarm · acknowledged, active`），恢复播放、切静态及本地点击后均保留且动力柜仍为 `● 通电 / On`；仅宿主传入 `{}` 时清除 |
| Q7、Q29、Q71 | 中英文 `full` 与 `static` 切换 `forward`、`reverse`、`breakerOff`、`disconnected`（`null/null` + 已确认激活告警）及显式 `feedbackIssues: { cabinet: "interrupted", meter: "interrupted" }` | 静态模式保留正/反向箭头（`.pipe-runtime-arrow`）与有符号功率数字；文字与图标区分通断（`● 通电 / On`、`○ 断电 / Off`）；断数显示「信号未知 · power」／`Unknown signal · power`（无灯，不误报断电）、隐藏指针、显示「信号未知」／`-- kW` 与「等待首包」／`Waiting for data`，同时保留宿主告警；显式通信中断显示「未知 · 通信中断 · power」／`Unknown · Connection lost · power` |
| Q65 | `createScenarioPlayer` 在预览模式按 `0 → 1000 → 1100 → 1200 → 2000 → 3000 → 3200 → 4000 → 5000 ms` 正序及乱序回放 `配电监控工况`，并验证双 Stage 实例隔离 | 正序与乱序快照完全一致；`inspectMotion("meter")?.source` 为 `"simulation"`，`0 ms` 时 `activeEffects` 含 `"rangeFill"`、`5000 ms` 为空；实例 B 定位不影响实例 A；退出回放后指针清除、`source` 恢复 `"illustration"`；场景仅含 2 个确定性输入字段，无宿主告警、现场快照或凭证 |
| Q72 | Vue（`createEditorStore`）与 React（`createEditorController`）将电表量程由 `-100–100 kW` 改为 `-200–200 kW`（双壳均验证修改动力柜 `on` 规则 `signalText` 为 `合闸供电 / Closed`），撤销/重做，与规范化 `createCanonicalEditedPowerMonitorJson()` 逐字节比对后导出重开回放 | 双壳导出 JSON 均与规范化修改稿字节一致；撤销恢复原文档、重做保持新配置；重开回放 `0 ms` 指针角 `310.5°`（负载 `65%`）、`1100 ms` 为 `275.0625°`、`1200 ms` 为 `239.625°`（负载 `39%`）、`3200 ms` 为 `270°`（负载 `50%`）、`4000 ms` 断电、`5000 ms` 未知 |
| Q72 | `mountDemoControls` 挂载 `?demo=power` 与 `?demo=power&lang=en`，切换 `alarmAckActive`、`breakerOff`、`disconnected`、模式与静态并调用 `/api/devices` 与实时端点 | 控制条输出中英文摘要并将 `hostAlarms` 透传至 `DemoShellProps`（不进入文档或场景）；`/api/devices` 返回 `cabinet`、`meter` 2 台模拟设备，实时端点返回 `[]`，卸载恢复原 DOM |

复审修复：在 `apps/shared/powerMonitor.ts` 将 `power`/`kw` 重命名为 `breakerEnergized`/`meterPowerKw`（`apps/playground` 的 TS lib 目标不包含 `Object.hasOwn`，保留 `Object.prototype.hasOwnProperty.call`）；在 `apps/shared/powerMonitorTestUtils.ts` 移除冗余的 `createCanvasContextStub`/`toNodeBindingValues` 透传重导出，抽取 `findBusOverlayNode`、`getMeterRangeRule` 与 `collectEditedPowerReplaySamples` 供双壳测试共用；在 Vue 测试补充 I11 `glow` 实际渲染（`createLinearGradient` 与限流 `arc`）断言；在 React 测试补充动力柜 `setStyleRules` 修改、撤销/重做与重开对等校验（并将切回 `full` 模式后 `3000 ms` 断言对齐为过渡起点 `239.625°`）；明确标注 `2000 ms` 场景帧保持 `-45 kW` 的原因。

全仓验证：`pnpm typecheck`（10 个 workspace 项目）、`pnpm lint`（`eslint .`）与改动文件 Prettier 格式化全部通过。全仓串行 Vitest：`apps/playground` 10 文件 45 项、`apps/react-playground` 10 文件 23 项、`packages/editor-core` 102 文件 1,218 项、`packages/editor` 35 文件 262 项、`packages/editor-react` 30 文件 235 项、`packages/agent-protocol` 3 文件 202 项、`packages/editor-agent` 5 文件 57 项、`packages/editor-pdf` 2 文件 10 项、`apps/agent-server` 11 通过 / 2 跳过文件（89 通过、65 跳过），合计 2,141 通过、65 跳过、0 失败。

未验证范围：未接入真实配电柜/电表 PLC 硬件；未挂载完整 `EditorShell.vue` / `ReactEditorShell.tsx` 做端到端 UI、只读编辑态、键盘或窄屏浏览器交互检查；未在真实浏览器采集关键帧 PNG 截图（需在 `#83` 汇总前补采）；未做逐像素视觉回归、读屏检查或长稳压测。
