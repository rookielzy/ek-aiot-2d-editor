# 77: 基础动效展示墙

**What to build:** 在两套 Playground 逐项选择、编辑、试播和停止 B01–B12。

**Blocked by:** [22 · 管道流动样式与路径描边](./22-flow-styles.md)、[25 · 安全的发光、闪烁与抖动](./25-emphasis.md)、[26 · 机械摆动、输送带与空压设备](./26-mechanical-motion.md)、[62 · 场景进退场与扫光](./62-scene-entrance.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[83 · 验证九类案例的跨壳交付](./83-release-roundtrip.md)

## 验收标准

- [x] 每一项显示适用目标、可调参数、停止行为及静态对照。
- [x] 在播放、停播与减少动效之间切换，检查扫光清除、抖动复位及进场跳过。强干扰效果不自动叠加。
- [x] 键盘可完成选择和试播。修改参数、导出并在另一壳重开后可继续编辑。

## 验证依据

- [需求追踪](../trace.md)　Q6、Q25、Q29、Q52、Q72
- 重点场景　J 可访问性
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 工单 77 实现与验收

基线 `5f81033`，实现 `32fed7f`，Linux、Node `v26.11.1`、Vitest `4.1.5`、Schema v6。使用共享展示墙文档与控制条，以及真实 Konva Stage（jsdom + 2D Canvas 替身）。使用说明见[基础动效展示墙](../../../apps/shared/basic-motion-wall-frames/README.md)。

| 追踪 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q6、Q29 | 共享 `createBasicMotionWallDocument()`（`purpose: "process"`）挂载 B01–B12 与 12 块无动效静态对照块（`b01-static`–`b12-static`）及静态对照标识（`b01-static-cue`–`b12-static-cue`，含 `↻ 0° 示意`、`◆ 常亮警示`、`◆ 原位静止` 等）；在预览模式执行「全部播放」与「单项试播」，以及切至 `purpose: "monitoring"` | 「全部播放」时 B01（`22.5° / 250 ms`）、B02（`scaleX > 1`）、B03（`offsetX > 0`）、B04（`opacity < 1`）、B05（渐变填充与 `运行渐变色 / Active gradient`）、B08（`30°` 与 `运行`）、B10（虚线描边）、B11（`.scene-sweep`/`.scene-mask`）与 B12（`.scene-transition`）正常推进；强干扰 B06/B07/B09 不自动叠加（B06 保持 `#f59e0b` 固定边框且 `shadowBlur = 0`，B07 保持可见，B09 保持原位 `(0, -24)`）。单项试播（`createWallMotionViewer({ scope: "solo" })`）可分别验证 B06 光晕（`shadowBlur = 12, shadowOpacity = 0.75`）、B07 闪烁（半周期隐藏、停播/减少动效立即恢复可见）与 B09 抖动（`x = 4`）。切至 `monitoring` 用途后即使单项试播强干扰效果也不播放 |
| Q25、Q29 | 手动 `rAF` 时钟逐项切换播放、停播、减少动效、系统 `matchMedia("(prefers-reduced-motion: reduce)")` 与静态对照；验证暂停期间推送新读数（`b05:level = 100`、`b08:run = false → true`）后恢复、双 Stage 实例隔离与文档只读；验证 B09 抖动复位、B11 扫光清除、B12 `skipEntrance()` 后刷新/缩放不重播，以及从 `EDIT` 模式点击「触发退场」按钮 | 暂停期间更新的 `b05`/`b08` 状态即时可见，恢复后采用最新状态推进且另一 Stage 实例与原文档未受影响；系统 `prefers-reduced-motion` 切换后立即复位 B09 `(0, -24)`、清除 B11 扫光/遮罩与 B12 进场且零挂起帧；`skipEntrance()` 后清除进场且刷新数据与 `zoomBy(1.2)` 不重播；从 `EDIT` 模式点「触发退场」自动切至预览、选中并解除暂停 `b12`，半程透明度 `0.5`；`stopped` 输入与 `static` 模式下 B05 恢复底色 `#e0f2fe`、B08 摆臂归 `0°` 显示「停机」、B10 切完整静态轮廓（`dash = []`） |
| Q52、J 可访问性 | 在中英文（`?demo=basics`、`?demo=basics&lang=en`）挂载 `mountBasicMotionWallControls`，检验 12 项 `role="option"` 按钮、适用目标/可调参数/停止行为/静态对照四栏文案，以及纯键盘流程（`ArrowRight`/`End`/`ArrowLeft` 切换、`Space` 单项试播、`Escape` 停播并跳过进场、`preference` 切换减少动效） | 每项均完整输出中英文四项说明与强干扰安全提示；方向键/Home/End 移动焦点并同步画布选中节点，`Space` 启动 B11/B12 单项试播（`objects[selectedId] = full`、其余 `paused + static`），`Escape` 与「跳过进场」按钮立即清除 `.scene-sweep` / `.scene-transition`；模拟执行器仅列出 `b05`/`b08` 两个绑定设备，实时端点返回 `[]`，卸载后无残留 DOM |
| Q72 | Vue（`createEditorStore`）与 React（`createEditorController`）分别修改 B01 `rpm`（`15 → 30`）、B09 `amplitude`（`4 → 5`）与 B11 `angle/width`（`45/24 → 60/32`），校验撤销/重做及与 `createCanonicalEditedBasicWallJson()` 逐字节一致；导出 JSON 并在另一壳导入重开，继续编辑 B08 `amplitude`（`30 → 45`）与 B10 `length`（`30 → 50`）并在 Stage 回放验证；同时验证内置场景 `基础动效展示墙工况` 在 `0 / 1000 / 2000 ms` 确定性回放 | 双壳导出 JSON 与规范化修改稿逐字节一致，撤销恢复初态、重做恢复修改；重开后可继续编辑 B08/B10 并立即在 Stage 生效（B01 `45° / 250 ms`、B08 `45°`、B09 单项抖动 `x = 5` 且切 `reduced` 复位 `0`、全播时仍禁止强干扰叠加）；`checkMotionPublish(doc, { materials })` 零错误零 `flash` 警告 |

核心修复：`packages/editor-core/src/stage/createStage/emphasis.ts` 修复 `emphasis.enabled === false` 仍计入场景并发强调计数的问题，并按 `rate(id)` 区分暂停/静态节点与活跃节点，确保全部播放时强干扰效果仍严格禁止自动叠加，而通过 `motionViewer.objects` 单独试播任一强调项时可独立播放且切换单项时不互相覆盖（回归用例见 `createStage-bindings.test.ts`）。

复审修复：修复 `apps/shared/basicMotionWallControls.ts` 的 `onLeaveSceneClick` 在 `EDIT` 模式或停播/非 `b12` 单项状态下触发退场无效的问题（自动选中并解冻 `b12`、同步切换 Stage 模式后再触发 `leaveScene()`）；在 `apps/shared/basicMotionWall.ts` 为每块静态对照补齐可视化静标节点（`b01-static-cue`–`b12-static-cue`）并抽取 `WallMotionPreference` 类型别名；从 `apps/shared/demoControls.ts` 共享 `parseDemoMode` 与 `createDemoDeviceExecutor`，从 `apps/shared/basicMotionWallTestUtils.ts` 抽取 `createManualFrames` 与 `getBasicWallCanonicalEdits` 消除测试重复；修正 `apps/playground/src/main.ts` 初始选中节点的异步竞态；补充 Q29 暂停收数恢复、双 Stage 实例隔离、系统 `matchMedia("(prefers-reduced-motion: reduce)")` 与「触发退场」按钮回归用例。

全仓验证：全仓 10 个 workspace 项目 `pnpm typecheck` 通过、`pnpm lint`（0 errors、0 warnings）与全部改动文件 Prettier 格式检查通过。全仓串行 Vitest：`apps/playground` 11 文件 51 项、`apps/react-playground` 11 文件 25 项、`packages/editor-core` 102 文件 1,219 项、`packages/editor` 35 文件 262 项、`packages/editor-react` 30 文件 235 项（`--maxWorkers=2 --testTimeout=20000`）、`packages/agent-protocol` 3 文件 202 项、`packages/editor-agent` 5 文件 57 项、`packages/editor-pdf` 2 文件 10 项、`apps/agent-server` 11 通过 / 2 跳过文件（89 通过、65 跳过，`--maxWorkers=2 --testTimeout=20000`），合计 2,150 通过、65 跳过、0 失败。

未验证范围：未挂载完整 `EditorShell.vue` / `ReactEditorShell.tsx` 做端到端浏览器可视化、只读编辑态 UI、窄屏视口拖拽、读屏软件或逐像素视觉回归检查；未在真实浏览器采集关键帧 PNG 截图（需在 `#83` 汇总前补采）。
