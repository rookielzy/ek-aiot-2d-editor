# 78: 工艺编排演示案例

**What to build:** 回放泵阀启停、指定支路追踪与路径运动，作者可修改时间轴。

**Blocked by:** [60 · 编辑关键帧与贝塞尔缓动](./60-keyframes.md)、[61 · 在时间轴组合和嵌套序列](./61-nested-sequences.md)、[62 · 场景进退场与扫光](./62-scene-entrance.md)、[63 · 沿路径展示位置反馈与演示行程](./63-path-travel.md)、[64 · 能量传输与工艺支路追踪](./64-process-trace.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[83 · 验证九类案例的跨壳交付](./83-release-roundtrip.md)

## 验收标准

- [x] 覆盖顺序、并行、嵌套、条件等待及超时，分支只沿选定路径运行。
- [x] 拖动关键帧后定位到同一时刻可复现。跳至终态、取消和切换回实时数据后无多余事件。
- [x] 两壳重开同一导出文档后按相同输入回放，演示来源清楚，现场反馈未被改写。

## 验证依据

- [需求追踪](../trace.md)　Q7、Q10、Q30、Q51、Q65、Q70、Q72
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 工单 78 实现与验收

基线 `7c75896`，实现 `3257461`，Linux、Node `v26.11.1`、Vitest `4.1.5`、Schema v6。使用共享工艺编排文档、控制条与真实 Konva Stage（jsdom + 2D Canvas 替身）。使用说明见[工艺编排演示案例](../../../apps/shared/process-demo-frames/README.md)。

| 追踪 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q7、Q10 | 共享 `createProcessDemoDocument()`（`purpose: "process"`，内置场景 `工艺编排工况`）挂载循环泵（I01）、分流集管、支路 A/B 调节阀（I05）与工艺罐（I03）、主/支路连接路径（I11/I02）、交叉未连通排污管（`conn-cross`）、实测/示意双路径运动载体（I08）及错峰进退场/扫光（B11/B12）；执行 `planProcessTrace` 与 Stage `setProcessTrace`（支路 A、支路 B、相交断路 `["conn-main","conn-cross"]`，以及 `performance` 静态同时展示） | 支路 A 按 `500 ms` 依次仅高亮 `route-main → route-a1 → route-a2` 并在 `1500 ms` 清除全部 `.process-trace`（支路 B 全程零覆盖）；支路 B 仅高亮 `route-main → route-b1 → route-b2`；相交排污管 `conn-cross` 返回 `{ brokenAt: 1 }` 且 `setProcessTrace` 返回 `false`、拓扑连接未被改写；`performance` 模式下同时静态展示全部所选支路且停止即清、`pending.size === 0` |
| Q10、Q30 | 手动 `rAF` 时钟测试有限嵌套编排（`process-startup › supply-stage / branch-a-stage`，覆盖 `start`/`progress`/`same`/`finish`）、条件等待 `pressureReady`（提前释放、暂停冻结且忽略暂停期信号、超时继续、超时停止），并构造循环依赖与等待无限循环结束 | 条件释放后 `valve-a` 准时开启至 `72°` 并在完成后恢复实时；暂停期发出的条件被忽略；超时继续在 `800 ms` 自动推进至完成；超时停止在 `800 ms` 中止编排（`outcome: "timedOut"`）、`valve-a` 保持 `0°`、恢复实时且后续信号无副作用；依赖环与等待无限循环分别返回 `error: "cycle"` 与 `error: "unreachable"` |
| Q51、Q10、Q30 | 在 Vue（`createEditorStore`）与 React（`createEditorController`）挂接真实 `attachTimeline` 与 Stage，拖动 `valve-a` 关键帧（`1000 → 500 ms`），多次定位至 `1100 ms`，执行撤销/重做与嵌套组 `branch-a-stage` 解组/撤销，再点击「跳至终态」（`2600 ms`）、取消并切回实时与 `DISPLAY` 模式，全程订阅 `motionEvents` | 拖动后每次定位 `1100 ms` 均复现 `72°`；撤销恢复原三次贝塞尔插值角度，重做恢复 `72°`；解组与撤销保持关键帧与嵌套组；跳至终态与取消返回实时期间 `motionEvents` 通知严格为空（`0` 条多余进退场事件），现场支路 B 读数（`valve-b = 67.5°`）原样恢复、输入对象未被改写 |
| Q7、Q65、Q70 | 逐一验证 4 种 `CanvasPurpose`（`monitoring`、`training`、`process`、`mixed`）在 `disconnected`（全 `null`）输入下的 I08 实测/示意与 B11/B12 行为；验证 `skipEntrance()`、`leaveScene()` 与双 Stage 实例隔离 | 仅 `process`/`mixed` 启用 `carrier-demo`（「示意」）与 B11/B12 进场；`monitoring`/`training` 下禁用示意且断数显示「未知 · 空值」、不回退示意或模拟；Stage B 定位模拟与支路追踪完全不影响 Stage A 的实时状态与测点 |
| Q72 | Vue（`createEditorStore`）与 React（`createEditorController`）分别修改 `valve-a` 关键帧（`1000 → 500 ms`, `easeInOut`）与 `carrier-measured` 路径运动（`end: 100 → 80`, `offset: 0 → 8`），校验撤销/重做及与 `createCanonicalEditedProcessDemoJson()` 逐字节一致，导出后在另一壳重开并正/逆序回放 `0 / 600 / 1100 / 1600 / 2600 ms` 及内置场景 `工艺编排工况`；同时挂载中英文 `?demo=process` 控制条 | 双壳导出 JSON 与规范化修改稿逐字节一致；重开后正/逆序回放快照完全相等（`1100 ms` `valve-a = 72°`，`2600 ms` 载体精确到达 `(498, 138)`、`source: "simulation"`）；退出模拟后来源清晰恢复 `"live"`、支路 B 实测开度 `67.5°` 未被改写；控制条中英文来源徽标与断路提示正常，`/api/devices` 仅返回模拟设备、实时端点返回 `[]`；`checkMotionPublish` 零错误零 `flash` 警告 |

核心修复：`packages/editor-core/src/stage/createStage/runtimeDisplay.ts`、`eventPlayback.ts` 与 `scenePlayback.ts` 修复 `seekSimulation` 与 `setMotionSimulation(null)` 期间无条件触发 `events.exit()`、`tick()` 在 `replay` 中推进 `events.advance()`、未完成进场层在跳转模拟时冻结不可见，以及编辑态非重放 `setMotionSimulation` 触发进退场事件的问题（回归用例见 `packages/editor-core/src/__tests__/createStage-bindings.test.ts`）。

复审修复：在 `apps/shared/processDemoTestUtils.ts` 将 `getAbsoluteTransform(top?)` 精确类型化为 `DemoShape` 并移除多余的 `createProcessDemoStage` 透传包装；在 `apps/shared/processDemo.ts` 去除未使用的 `routeNodeIds`、为支路 A 下游 `route-a2` 补充编排步骤并抽取本地构建辅助函数消除重复；在 `apps/shared/processDemoControls.ts` 将 `seqOutcome` 类型化为 `ScenarioState["outcome"]`、切至 `EDIT` 模式时同步取消模拟、通过 `onSetPurpose` 保留作者已编辑内容；在双壳测试补齐静默结算未完成进场、静态/减少动效替代（I01/I05/I08/B11/B12）、时间轴静音/裁剪/撤销、`Esc` 与全套控制条交互及 React 完全对等回归。

全仓验证：初版提交 `3257461` 运行全仓串行 Vitest 合计 2,161 通过、65 跳过、0 失败；复审修复后再次通过全仓 10 项目 `pnpm typecheck`、`pnpm lint`、改动文件 Prettier 格式检查，以及 `packages/editor-core`（102 文件 1,220 项）、`apps/playground`（12 文件 58 项）、`apps/react-playground`（12 文件 28 项）全量测试。

未验证范围：未挂载完整 `EditorShell.vue` / `ReactEditorShell.tsx` 做端到端浏览器可视化、只读编辑态 UI、窄屏视口拖拽、读屏软件或逐像素视觉回归检查；未在真实浏览器采集关键帧 PNG 截图（需在 `#83` 汇总前补采）。
