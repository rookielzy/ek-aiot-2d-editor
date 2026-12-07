# 02: 底图渲染端口与画布显示

**What to build:** 在 `editor-core` 中定义框架无关的底图渲染端口；画布引擎拿到渲染器后，把文档中的底图以基础位图的形式画在正确的层级，并在加载中、加载失败、未配置渲染器时显示对应的占位。本票用假的渲染器验证，不引入 `pdfjs-dist`，也不做随缩放的高清重渲染。

**Blocked by:** 01 — schema v3 与画布底图命令

**Status:** resolved

- [x] 定义底图渲染端口并从 `editor-core` 公开导出。端口至少能够：
  - 打开字符串地址或二进制数据，返回页数，并区分密码保护、文件损坏、不是 PDF、加载失败这几类失败；
  - 读取指定页旋转后的尺寸（pt）；
  - 按给定缩放和页面区域，把指定页渲染到给定 canvas，支持通过 `AbortSignal` 取消；
  - 释放资源。
- [x] `createStage` 接受可选的底图渲染器和可选的 `resolveUnderlaySrc(src) => Promise<string | ArrayBuffer>`；不提供解析函数时，直接把 `src` 当作 URL 或 dataURL 使用。
- [x] 绘制层级从下到上依次是：背景色 → 底图 → 网格 → 节点 → 交互覆盖层。底图不响应指针事件，点空白处取消选择、框选、平移等现有行为不变。
- [x] 底图以世界坐标 (0,0) 为原点、按 `underlay.width/height` 绘制，铺白底，应用 `opacity` 和 `visible`。之后修改 `fixedSize` 或 `sizeMode` 时底图不被拉伸。
- [x] 基础位图长边不超过 4096 px，且不超过当前设备的 canvas 尺寸上限。
- [x] 加载中显示与底图同尺寸的白色占位和加载指示；加载失败或未配置渲染器时显示占位和可本地化的错误文案，保留文档中的引用，不阻断其他编辑。
- [x] 文档里的底图被设置、替换、移除或修改属性（包括撤销和重做）时，画布同步更新；替换或销毁时取消进行中的加载并释放旧资源，过期的加载结果不能覆盖当前底图。
- [x] edit、preview、display 三种模式下表现一致。
- [x] 使用假渲染器，通过 `createStage` 的公开契约测试：层级、事件穿透、占位状态、竞态与释放、模式一致性。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0072、ADR-0073、ADR-0074。Konva 实例只存在于画布层，`editor-core` 不新增运行时依赖。完成时运行受影响的测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成实现与全仓验证：

- `packages/editor-core`：
  - 新增框架无关底图渲染端口 `src/underlay/rendererPort.ts` 并公开导出 `UnderlayRenderer`、`UnderlayDocument`、`UnderlaySource`、`ResolveUnderlaySrc`、`UnderlayOpenOptions`、`UnderlayRenderRegion`、`UnderlayRenderPageOptions`、`UnderlayRendererErrorCode`、`UnderlayRendererError`、`isUnderlayRendererError` 与 `StageUnderlayUiMessages`。
  - 在 `scene.ts` / `viewTransform.ts` / `stage/createStage/underlay.ts` / `stage/underlayCanvasLimits.ts` 中将底图挂载于 `gridLayer` 内背景色之上、网格之下，全链路 `listening: false`、与 `worldGroup` 同步变换，按世界坐标 `(0, 0)` 与 `underlay.width/height` 铺白底渲染基础位图，限制长边不超过 4096 px 且遵守设备 canvas 尺寸与面积上限。
  - 实现加载中白色占位、未配置渲染器占位及四类失败可本地化文案占位（支持 `setUiMessages`/`setUiTheme` 动态刷新），替换/移除/销毁时通过 `AbortSignal` 取消在途加载并释放旧文档资源，拦截过期异步结果，保持 edit/preview/display 三模式一致。
  - 补充 `src/__tests__/createStage-underlay.test.ts`（10 用例）与公开导出测试；`editor-core` 全量测试 75 文件 / 793 用例通过，包构建通过，无新增运行时依赖。
- `packages/editor` 与 `packages/editor-react`：在 `stageSync.ts` 中同步浅克隆可选 `uiMessages.underlay`。
- 全仓验证：`pnpm typecheck` 10/10 项目通过；`pnpm lint` 0 errors（18 条既有 `vue/one-component-per-file` 警告）；`pnpm format:check` 全部通过；全仓测试全部通过（`editor-core` 75/793、`editor` 34/240、`editor-react` 26/209、`playground` 5/14、`react-playground` 4/13、`editor-agent` 5/41、`agent-protocol` 2/177、`agent-server` 11/85 passed + 2/65 skipped、`http-dataset-server` 3/3）。
