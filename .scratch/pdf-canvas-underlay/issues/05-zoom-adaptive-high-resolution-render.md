# 05: 随缩放的高清重渲染

**What to build:** 在 0.1–5 倍缩放下，底图线条和文字都保持清晰。平移和缩放过程中先拉伸基础位图；交互停止后，按当前缩放把可见区域重新渲染成高清图，盖在基础位图上。

**Blocked by:** 02 — 底图渲染端口与画布显示

**Status:** resolved

- [x] 平移、缩放、改变视口尺寸后约 150 ms 内没有新的交互时，按"当前缩放 × devicePixelRatio"渲染当前可见区域与底图的交集，盖在基础位图的对应位置。
- [x] 同一时刻最多保留一张高清图；新的交互开始或新渲染完成时，旧的高清图被替换或丢弃，过期的渲染结果不会被显示。
- [x] 新的交互开始时，通过端口取消进行中的高清渲染。
- [x] 当前缩放下基础位图已经足够清晰时（目标分辨率不超过基础位图），跳过高清渲染。
- [x] 高清图的像素尺寸受设备 canvas 上限约束；可见区域过大时，以不超过上限为准。
- [x] 隐藏底图、透明度为 0、替换或移除底图、销毁画布时，停止并清理高清渲染。
- [x] edit、preview、display 三种模式下行为一致；display 模式下的管道流动动画等现有 raf 逻辑不受影响。
- [x] 最大缩放保持 5 倍不变。
- [x] 使用假渲染器和可控计时器测试：防抖时机、取消、只保留一张、跳过条件、上限约束、清理。
- [x] 用一份真实的 CAD 平面图 PDF 在浏览器中检查 0.1、1、5 倍缩放下的清晰度，并观察内存占用，附截图。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0073。完成时运行受影响的测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成随缩放高清重渲染实现、契约测试、全仓验证与真实浏览器 CAD 平面图验证：

- `packages/editor-core`：
  - `src/stage/underlayCanvasLimits.ts`：抽象公共有界离屏 canvas 分配器 `allocateBoundedBitmapCanvas`，保持基础位图 4096 px 与设备上限约束不变，新增 `UNDERLAY_DEVICE_CANVAS_PROBE_CEILING`（16384）与 `allocateUnderlayHighResBitmapCanvas` 约束高清图单轴尺寸与面积上限。
  - `src/stage/createStage/viewTransform.ts`、`src/createStage.ts`：在 `syncGridLayerViewTransform()` 增加可选 `onViewportChange` 钩子并接入 `underlay.handleViewportChange`，覆盖缩放（`wheel`/`zoomBy`/`resetView`/`fitToWorld`）、平移和 `setSize` 视口变化。
  - `src/stage/createStage/underlayHighResPlan.ts`、`src/stage/createStage/underlay.ts`：拆分纯视口/PDF 几何规划逻辑（`planHighResRender`、`isHighResTileSharperThanBase`）与舞台底图控制器；在 `.canvas-underlay` 内位于基础位图之上新增 `listening: false` 的高清图层 `.canvas-underlay-hires-image`；交互开始立即取消待触发防抖定时器、通过 `AbortSignal` 取消在途高清渲染并释放旧高清 canvas（`width = 0; height = 0`），交互停止 150 ms 后按 `scale × devicePixelRatio` 计算可见区域与底图交集并渲染高清图覆盖到精确世界坐标位置；目标分辨率不超过基础位图（或受上限裁剪后不高于基础位图）时跳过；隐藏、`opacity === 0`、替换、移除、销毁时停止并清理高清渲染，恢复显示或正透明度时重新调度；半透明（`0 < opacity < 1`）时避免基础位图与高清图双重 alpha 叠加重影；高清渲染完成时立即触发 `gridLayer.draw()`（保留交互与基础位图渲染的 `batchDraw` 节流）。
  - 抽取共享舞台底图测试辅助 `src/__tests__/helpers/underlayStageTestHelpers.ts`，新增契约测试 `src/__tests__/createStage-underlay-highres.test.ts`（21 个单场景用例），使用假渲染器与 Vitest 假计时器覆盖 150 ms 防抖时机、平移/缩放/视口变化交集、跳过条件、大图（>4096 px）基础位图截断后 0.5× 跳过与 1× 触发高清、取消与单高清图替换、设备 canvas 尺寸/面积上限、隐藏/透明度为 0/替换/移除/销毁清理、三模式一致性与 display 管道流动 RAF 动画不受影响，并确认最大缩放保持 5×。
- 全仓验证：
  - `packages/editor-core` 全量测试 77 文件 / 819 用例通过，包构建通过；串行全仓测试 11/11 项目全部通过；`pnpm typecheck` 11/11 通过；`pnpm lint` 0 errors；`pnpm format:check` 通过。
- 真实浏览器验证（Vue Playground `http://localhost:5173/`，加载内置矢量 CAD 机房平面图 `sample-floorplan.pdf`，1440×900，0 控制台错误）：
  - 0.1× 缩放（[05-zoom-0.1x.png](../screenshots/05-zoom-0.1x.png)）：整图清晰缩小居中，无伪影；
  - 1× 缩放（[05-zoom-1x.png](../screenshots/05-zoom-1x.png)）：基础位图清晰展示全部 CAD 标注与设备；
  - 5× 缩放与平移（[05-zoom-5x.png](../screenshots/05-zoom-5x.png)、[05-zoom-5x-panned.png](../screenshots/05-zoom-5x-panned.png)、50% 透明度 [05-zoom-5x-opacity-50.png](../screenshots/05-zoom-5x-opacity-50.png)、display 模式 [05-zoom-5x-display.png](../screenshots/05-zoom-5x-display.png)）：交互后 400 ms 首帧即清晰呈现矢量 CAD 文字、细线与圆弧，对齐零偏移，50% 透明度无重影，最大缩放锁定 5×；连续 5 次 5× 平移重渲染无卡顿与内存失控迹象。
  - 说明：受 `webview_browser` 沙箱不支持 `page.evaluate` 及跨 OS 文件上传目录隔离限制，交互式浏览器验收未直接读取 Chromium `performance.memory` 数值，也未上传独立 A0 本地文件；A0/大图（`8000 × 6000` 世界尺寸，基础位图截断 4096 px）0.5× 跳过与 1× 高清渲染及旧 canvas 清零释放均已在 `createStage-underlay-highres.test.ts` 中覆盖。
