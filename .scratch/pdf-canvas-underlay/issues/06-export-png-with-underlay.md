# 06: 导出 PNG 包含底图

**What to build:** 导出 PNG 时，底图按导出分辨率重新渲染并包含在结果里，不使用屏幕上缓存的位图。

**Blocked by:** 02 — 底图渲染端口与画布显示

**Status:** resolved

- [x] 底图可见时，导出流程按"导出世界尺寸 × pixelRatio"通过渲染端口渲染整页底图，绘制在背景色之上、网格和节点之下，应用 `opacity`。
- [x] 导出尺寸上限沿用 16384，超出时报告现有的 `canvasTooLarge` 错误。
- [x] 底图隐藏时，导出结果不包含底图。
- [x] 底图加载失败、没有渲染器或导出时渲染失败，都报告可本地化的错误，不能静默导出一张没有底图的图片。
- [x] 导出结束后，无论成功还是失败，屏幕上的底图、视图、选择和交互覆盖层都恢复原状。
- [x] 用假渲染器测试：导出分辨率、层级、隐藏、失败路径、恢复原状。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0073。完成时运行受影响的测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成 PNG 导出包含底图的实现、契约测试与全仓验证：

- `packages/editor-core`：
  - `src/stage/types.ts`、`src/stage/createStage/constants.ts`、`src/stage/createStage/stageUi.ts`：新增可选可本地化导出错误文案 `exportPng.underlayRenderFailed`（默认“底图渲染失败”）。
  - `src/stage/createStage/underlay.ts`：新增离屏导出准备能力 `prepareExport` 与专用导出节点 `.canvas-underlay-export-image`；底图隐藏时同步返回 `null` 跳过渲染；可见时按 `底图世界尺寸 × pixelRatio` 校验 16384 上限及离屏 canvas 分配（超限报 `canvasTooLarge`），等待加载中状态，若无渲染器/加载失败/导出渲染失败则抛出可本地化错误（并中止与释放临时 canvas）；通过 `activeDocument.renderPage` 整页重渲染白底离屏位图，并在 `mount()` / `restore()` 中挂载、应用 `opacity` 并在同步捕获完成后还原屏幕底图与释放临时 canvas。
  - `src/stage/exportPng.ts`、`src/createStage.ts`：在修改舞台前完成异步底图导出准备，并在 `stage.toCanvas` 同步捕获块内重置 `underlayGroup`、`grid` 视图变换和隐藏瞬态覆盖层（含 pipe/route 编辑手柄、端口覆盖层、Agent 高亮与草稿线），确保导出层级为背景色 → 底图（含 `opacity`）→ 网格 → 节点，且无论成功或失败均在 `toBlob` 之前完整恢复屏幕底图、视图、选择与交互覆盖层（不触发多余的高清重渲染）。
  - 新增 `src/__tests__/createStage-underlay-export.test.ts`（18 项契约测试）并同步更新 `createStage-contract.test.ts` 与 `exportPng-text-terminal.test.ts`。
- `packages/editor` 与 `packages/editor-react`：
  - 补齐中英文 `feedback.exportPngUnderlayRenderFailed` 并透传至 `stage` 的 `uiMessages.exportPng.underlayRenderFailed`，更新双壳层测试。
- 全仓验证：`editor-core` / `editor` / `editor-react` 构建通过；`pnpm typecheck` 11/11 通过；`pnpm lint` 0 errors；`pnpm format:check` 通过；全仓串行 `pnpm -r --workspace-concurrency=1 test` 11/11 项目全部通过。

2026-12-07：已按双轴 code-review 意见补充清理并回归验证：
- 在 `packages/editor-core/src/stage/underlayCanvasLimits.ts` 抽取精确尺寸离屏 canvas 分配器 `allocateUnderlayExactBitmapCanvas`（统一 `UNDERLAY_PAGE_BACKING_FILL` 并复用像素回读探测以覆盖 WebKit 静默失败边界）；
- 在 `underlay.ts` 提取 `resolveExportTargetDimensions` 消除尺寸校验重复，移除 `createStage.ts` 的 `exportPng` 中转函数；
- 在 `packages/editor-react/src/ReactEditorShell.tsx` 补齐 `exportPng.unknownDetail` 透传以保持双壳层一致（ADR-0069）；
- 在 `createStage-contract.test.ts` 为捕获的 `createPngExporter` 入参补充精确类型，并在 `underlayStageTestHelpers.ts` 复用公共 canvas mock。
- 回归验证：`editor-core`（78 文件全通过）、`editor`（35 文件全通过）、`editor-react`（27 文件全通过 + 构建通过）、`pnpm typecheck`（11/11）、`pnpm lint`（0 errors）与 `pnpm format:check` 全部通过。
