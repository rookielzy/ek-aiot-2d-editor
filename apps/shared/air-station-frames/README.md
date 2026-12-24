# 空压机站模拟案例

在仓库根目录分别运行 `pnpm -C apps/playground dev` 和 `pnpm -C apps/react-playground dev`。从控制抽屉打开「空压机站 · 模拟」，也可在任一地址追加 `?demo=air`，英文界面用 `?demo=air&lang=en`。窄屏可点画布下方的「适配画布」查看全图。

[共享案例](../airStation.ts) 的 `createAirStationDocument()` 每次构造独立的可编辑 Schema v6 文档，内置确定性人工模拟场景 `空压机站工况`（`0–4000 ms`，不含现场快照与凭证）。双壳通过 [共享案例目录](../demoCatalog.ts) 与 [共享控制条](../demoControls.ts) 挂接同一份文档和工况表。

## 工况、回放时刻与诊断期望

| 时刻 (ms) | 工况键            | 名称                  | 空压机 (`run` / `load`) | 冷干机 (`run` / `fault`) | 储气罐压力 (`pressure`) | 画面与诊断判据                                                                    |
| --------: | ----------------- | --------------------- | ----------------------- | ------------------------ | ----------------------: | --------------------------------------------------------------------------------- |
|         0 | `runningUnloaded` | 运行未加载            | `true` / `false`        | `true` / `false`         |                0.35 MPa | 空压机「运行 · 卸载」，冷干机「运行 · 无故障」，进度 35%（`rangeFill` 生效）      |
|      1000 | `loaded`          | 加载                  | `true` / `true`         | `true` / `false`         |                 0.8 MPa | 空压机「运行 · 加载」，冷干机「运行 · 无故障」，进度 80%（`rangeFill` 生效）      |
|      2000 | `unloaded`        | 卸载                  | `true` / `false`        | `true` / `false`         |                 0.6 MPa | 空压机「运行 · 卸载」，冷干机「运行 · 无故障」，进度 60%（`rangeFill` 生效）      |
|      3000 | `stopped`         | 停机                  | `false` / `false`       | `false` / `false`        |                 0.2 MPa | 空压机「停机 · 卸载」，冷干机「停机 · 无故障」，进度 20%（`rangeFill` 生效）      |
|      4000 | `dryerFault`      | 冷干机故障 · 压力缺值 | `false` / `false`       | `false` / `true`         |                    缺值 | 冷干机「停机 · ⚠ 故障」，储气罐「压力 · 信号未知」，测点 `-- MPa`，无条无液位波浪 |

储气罐使用 `rangeFill.kind = "pressure"`（底部压力进度条，量程 `0–1 MPa`），不渲染 `.liquid-wave` 液位波浪；测点名称为 `压力 / Pressure`。压力越界时保留原值并提示「越界已限位」，进度条限位到满量程。冷干机故障独立于运行状态显示，停机时仍提示故障。`inspectMotion("tank")` 在显示模式（动态观看）含 `rangeFill` 活动效果（静态观看或缺值时为空），回放时 `source` 为 `"simulation"`。

## 跨壳编辑、导出与回放

1. 在预览模式点击模拟控制条加载内置场景 `空压机站工况`，分别定位 `0 / 1000 / 2000 / 3000 / 4000 ms`（以及乱序跳转），核对运行、加载、卸载、停机、冷干机故障和压力缺值表现。
2. 在编辑模式将储气罐 `rangeFill.max` 从 `1` 改为 `2`，确认撤销恢复原文档、重做保持新量程。
3. 导出 JSON 并在另一套壳层导入重开，再次回放 `1000 ms` 时储气罐压力仍为 `0.8 MPa`（测点 `压力 / Pressure: 0.80 MPa`），进度条宽度由 `128` 变为 `64`（`160 × 0.8 / 2`），`4000 ms` 仍为未知且无液位波浪。

自动化回归入口：[Vue 案例测试](../../playground/src/__tests__/airStation.test.ts)、[React 对等测试](../../react-playground/src/__tests__/airStation.test.tsx) 与 [共享测试辅助](../airStationTestUtils.ts)。关键帧浏览器 PNG 截图尚未在无头环境中采集。
