# 79: 自定义物料制作案例

**What to build:** 从未分组的 SVG 和图片分层开始，制作能独立旋转、裁剪与换帧的设备。

**Blocked by:** [55 · 跨环境交付完整工程包](./55-project-package.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[83 · 验证九类案例的跨壳交付](./83-release-roundtrip.md)

## 验收标准

- [x] 示例可复做路径组合、局部轴心校准、前盖遮挡、异形遮罩和帧序列播放。
- [x] 模拟缺资源时提供静态替代，重关联后原部件、参数和遮罩仍正确。
- [x] 在无原物料目录的另一壳导入完整工程包，切换工况并编辑，重开后能重现关键帧。

## 验证依据

- [需求追踪](../trace.md)　Q32、Q33、Q34、Q35、Q36、Q39、Q40、Q72
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 工单 79 实现与验收

基线 `df6e696`，实现 `2e330da`，Linux、Node `v26.11.1`、Vitest `4.1.5`、Schema v6。使用共享自定义物料制作案例文档、自包含自定义物料目录、控制条与真实 Konva Stage（jsdom + 2D Canvas 替身 + SVG 尺寸解析替身）。使用说明见[自定义物料制作案例](../../../apps/shared/material-demo-frames/README.md)。

| 追踪 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q32、Q33 | 共享 `createMaterialDemoDocument()`（`purpose: "process"`，内置场景 `自定义物料工况`）与 `createMaterialDemoMaterials()` 在同一画布放置官方水泵（`builtin-pump`）、宿主声明泵（`host-pump`）、作者平铺 SVG 涡轮泵（`svg-pump`，源图 `FLAT_SVG_PUMP_SOURCE` 无 `<g>` 分组，共 5 层几何，组合交错叶片 `[1, 3]`）；通过 `createSetSvgPartCommand` 将路径重组合为单叶片 `[1]` 再撤销；同时对分组样本 `GROUPED_SVG_FAN_SOURCE` 执行候选识别/隔离，对 `UNSAFE_SVG_SAMPLE` 执行安全拒绝检查 | `FLAT_SVG_PUMP_SOURCE` 返回 `candidates: []` 与 5 层平铺几何；`GROUPED_SVG_FAN_SOURCE` 识别 `#rotor` 并成功隔离；`UNSAFE_SVG_SAMPLE` 被 `inspectSvg` 拒绝。运行工况（`run: 42`, `40 rpm`）下 `0 → 500 ms` 三类部件同速转过 `120°`，`svg-pump` 交错组合转角为 `[0, 120, 0, 120, 0]`，重组合为单叶片 `[1]` 时切换为 `[0, 120, 0]` |
| Q35 | 选中 `svg-pump` 并打开端口编辑（`setConnectionPortEditTarget("svg-pump", "outlet")`）记录真实渲染端口句柄 `.connection-port-direction-handle` 的 `getClientRect()`；通过命令将局部轴心校准至边界外（`pivotX: -12`, `pivotY: 20`），叠加水平镜像（`scaleX: -1`）与纵向缩放（`scaleY: 1.5`），最后复位至默认轴心（`46`, `50`）与缩放（`1`, `1`） | 外部轴心偏移精确更新为 `(-19.2, 24)`、交错叶片仍同速旋转 `120°`、真实渲染端口句柄包围盒在外部轴心校准与复位前后完全一致；复位后轴心重新对齐 `(73.6, 60)` |
| Q34、Q36 | 在真实 Stage 验证分层位图风机（`bitmap-fan`：`base`/`blade`/`cover`）、异形遮罩反应釜（`masked-vessel`：SVG 路径 `M22 12 H78 L92 84 Q50 98 8 84 Z` + 前盖 `custom_tank_front`）、三帧序列（`frame-sequence`，2 fps）、双格精灵图（`frame-sprite`，2×1 @ 2 fps）及单图整图呼吸+运行标记（`bitmap-single`）；遍历 `standby (20%)` / `running (60%)` / `overload (88%)` 液位并构造循环部件遮罩（`wave → glass → wave`） | `bitmap-fan` 叶片旋转 `120°` 且 `bitmap-cover.zIndex() > bitmap-blade.zIndex()`；`masked-vessel` 具备 `clipFunc`、前盖高于液面组、9 道刻度与玻璃高光可见、画布全局 `zIndex` 不变且循环遮罩被解码拒绝；`frame-sequence` 在 `0 / 500 / 1000 ms` 依次显示第 1/2/3 帧快照；`frame-sprite` 在 `0 / 500 ms` 裁剪 `x = 0 / 100`（宽 100、高 80）；`bitmap-single` 整图呼吸在 `600 ms` 不透明度降至 `0.4`、原图不作叶轮旋转并显示运行标记 |
| Q34、Q39 | 模拟缺资源（移除 `custom_fan_blade`、`custom_frame_2`、`custom_tank_front` 及 `custom_flat_svg_pump`），尝试用错误物料 ID（`custom_fan_blade_wrong_alias`）重连，再按精确 ID 恢复；另为数据源连接写入 `bearer` 凭证与私有请求头后导出 `.ekproject` | 缺资源时 `svg-pump`、`bitmap-fan`、`masked-vessel`、`frame-sequence` 分别呈现告警占位或静态封面（`masked-vessel` 仍保持 SVG 路径裁剪），文档内 `svgPart`、轴心、分层、遮罩与帧配置完整保留；错误 ID 无法重连；按精确 ID 重关联后 `preflightProjectMaterials` 返回 `[]`，所有告警消失且部件/参数/遮罩全部恢复；工程包不含明文凭证或私有请求头且不改写源连接 |
| Q40 | 切换查看器至 `static` 模式；验证动图（`data:image/gif;base64,...`）在 Stage 的静态封面快照、原图 `src` 解绑及 `mountBitmapEditor` 兼容提示；另导出挂载未注册 Rive 扩展（`demo-rive-gauge@1`）的工程包并在卸载扩展后离线重开 | `static` 模式下 SVG 叶片、位图叶片与整图呼吸冻结零推进，帧序列与精灵图退回静态封面，状态读数与异形遮罩保持可读；GIF 动图冻结为离屏 `HTMLCanvasElement` 且原图 `src` 已剥离，编辑面板展示静态封面说明；缺少可选扩展时仅报告 `bitmap-single/demo-rive-gauge@1`，核心图纸与自定义物料完整保留 |
| Q39、Q72 | Vue（`createEditorStore`）与 React（`createEditorController`）各自在无原自定义物料目录的干净环境中通过 `openProjectPackage` 导入完整工程包，切换全部 5 组工况，执行规范编辑（`svg-pump` 轴心 `(34, 42)` / `60 rpm`、`masked-vessel` 更新异形路径、`frame-sequence` 改为 `4 fps` 反向 2 周期停第 2 帧）并验证撤销/重做与逐字节文档及 `.ekproject` 工程包一致，再次在无原目录的干净 Stage 重开回放 `0 / 250 / 500 / 1500 ms` 与内置场景 `自定义物料工况`；同时验证中英文 `?demo=material` 控制条 | 双壳导入均零错误（`issues: []`），编辑后文档与 `.ekproject` 工程包均与规范化基线逐字节一致，撤销/重做可逆；重开后 `0 / 250 / 500 / 1500 ms` 精确重现校准轴心 `(54.4, 50.4)`、`90° / 180°` 交错转角、前盖遮挡与异形遮罩、反向帧序列（帧 3 → 帧 2 → 帧 1 → 停帧 2）及精灵图裁剪（`x=0 → 100`）；中英文控制条缺资源切换、精确重关联、工程包离线重开、用途切换、重置与 `/api/devices` 模拟隔离均通过 |

复审修复：在 `apps/shared/materialDemoTestUtils.ts` 将 `KonvaInspectable.image`、`clipFunc` 与 `frameSequenceImage` 精确类型化为 `CanvasImageSource | undefined` 与裁剪回调（消除非边界 `unknown`），抽取共享离线回放验证辅助函数 `replayEditedMaterialPackageOffline` 并补充 `bitmapSingleBodyOpacity` 读取；在 `apps/shared/materialDemo.ts` 合并 `MATERIAL_DEMO_SIGNAL_SPECS` 消除重复信号表；在 `apps/shared/materialDemoControls.ts` 及双壳入口移除未使用的 `getStage` 钩子；在双壳测试补齐平铺 SVG 单叶片重组合、`setConnectionPortEditTarget` 真实渲染端口句柄不变性、单图整图呼吸与静态冻结、GIF 动图静态封面与兼容提示，以及双壳 `.ekproject` 逐字节对等断言。

全仓验证：初版提交 `2e330da` 通过全仓 10 项目 `pnpm typecheck`、`pnpm lint`、改动文件 Prettier 检查，以及 `apps/playground`（13 文件 64 项）与 `apps/react-playground`（13 文件 30 项）串行全量测试；复审修复后再次通过双壳 `typecheck`、全仓 `pnpm lint`、改动文件 Prettier 检查及双壳 `materialDemo` 全部回归测试（0 失败）。

未验证范围：未挂载完整 `EditorShell.vue` / `ReactEditorShell.tsx` 做真实浏览器端到端渲染、只读编辑态 UI、窄屏交互、读屏软件或逐像素关键帧 PNG 截图回归（留待 `#83` 汇总补采）。
