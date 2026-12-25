# 自定义物料制作案例（SVG 分层、局部轴心、前盖遮挡、异形遮罩与帧序列）

在仓库根目录分别运行 `pnpm -C apps/playground dev` 和 `pnpm -C apps/react-playground dev`。从控制抽屉打开「自定义物料制作」，也可在任一地址追加 `?demo=material`，英文界面用 `?demo=material&lang=en`。窄屏可点画布下方的「适配画布」查看全图。

[共享案例](../materialDemo.ts) 的 `createMaterialDemoDocument()` 与 `createMaterialDemoMaterials()` 每次构造独立的可编辑 Schema v6 文档与自包含自定义物料目录（默认 `purpose: "process"`，内置确定性模拟场景 `自定义物料工况`），在两套壳层通过 [共享案例目录](../demoCatalog.ts) 与 [共享控制条](../materialDemoControls.ts) 挂接同一份图纸。

## 案例内容与能力覆盖

| 模块                 | 节点 ID / 物料类型                                                             | 覆盖能力                                                                        | 预期表现与复做说明                                                                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 官方水泵与宿主声明泵 | `builtin-pump` (`pump`)、`host-pump` (`host_declared_pump`)                    | 官方部件、宿主声明部件与统一运行反馈规则（Q32）                                 | 均采用 `feedback: { propertyId: "run", running: 42, offline: 17 }` 与 `40 rpm` 顺时针旋转；运行（`42`）时 `500 ms` 同速转过 `120°`，离线（`17`）与断数（`null`）清晰区分                                                                                                                                |
| 平铺 SVG 涡轮泵      | `svg-pump` (`custom_flat_svg_pump`)                                            | 未分组平铺 SVG 路径组合、局部/外部轴心校准、镜像缩放与端口保护（Q32、Q33、Q35） | 源图 `FLAT_SVG_PUMP_SOURCE` 无 `<g>` 分组，共 5 层几何；组合交错叶片路径 `[1, 3]`，保留中层轴承盖 `[2]` 与前罩 `[4]` 静止；默认轴心 `(46%, 50%)`；拖动轴心至边界外并镜像/缩放时出口 `outlet` 端口保持不变，复位后重新对齐。另提供分组样本 `GROUPED_SVG_FAN_SOURCE` 与不安全拒绝样本 `UNSAFE_SVG_SAMPLE` |
| 分层位图风机         | `bitmap-fan` (`custom_fan_cover`)                                              | 三层对齐位图（`base` / `blade` / `cover`）与前盖遮挡（Q34、Q36）                | 叶片 `custom_fan_blade` 在底层 `custom_fan_base` 与前盖 `custom_fan_front` 之间独立旋转，前盖 `zIndex` 始终高于叶片，局部换序与显隐不改画布全局层序                                                                                                                                                     |
| 异形遮罩反应釜       | `masked-vessel` (`custom_tank_shell`)                                          | 异形 SVG 路径裁剪（`parts.wave`）、前盖遮挡与玻璃/刻度保护（Q34、Q36）          | 液位波浪按异形路径 `M22 12 H78 L92 84 Q50 98 8 84 Z` 裁剪，9 道刻度与玻璃高光可见不被遮挡，前盖 `custom_tank_front` 压在液面之上；低/中/高液位均不溢出且拒绝循环部件引用                                                                                                                                |
| 三帧序列与双格精灵图 | `frame-sequence` (`custom_frame_1..3`)、`frame-sprite` (`custom_sprite_sheet`) | 有序帧序列、网格精灵图、帧率/方向/次数/停止帧与静态化（Q34、Q40）               | 默认 `2 fps` 正向循环，`500 ms` 切换至第 2 帧与精灵图右半格（`x=100, width=100`）；在 `static` / `reduced` 模式或 `monitoring` / `training` 画布用途下回退为静态封面                                                                                                                                    |
| 单图叠加与静态封面   | `bitmap-single` (`custom_single_bitmap`)                                       | 单张合成位图叠加运行标记与静态封面兼容（Q34、Q40）                              | 仅叠加运行状态标记与主体呼吸效果，不把整张位图当叶轮旋转，也不伪造遮挡背景                                                                                                                                                                                                                              |

## 复做、缺资源演练与跨壳工程包交付步骤

1. **复做路径组合、轴心、遮罩与帧序列**：切换至「编辑」模式，选中 `svg-pump` 打开 SVG 部件编辑器重新勾选交错路径并校准轴心；选中 `masked-vessel` 修改异形路径遮罩；选中 `frame-sequence` 调整帧率（如 `4 fps`）、方向（`reverse`）、次数（`2`）和停止帧（`1`）。
2. **模拟缺资源与精确重关联**：在控制条点击「模拟缺资源」，系统临时移除 `custom_fan_blade`、`custom_frame_2` 与 `custom_tank_front`：`bitmap-fan` 与 `masked-vessel` 展示静态封面和 `.bitmap-warning`，`frame-sequence` 展示 `.frame-warning` 并回退静态封面，同时文档内的部件、轴心参数与遮罩配置完整保留；再次点击「重关联恢复资源」，原部件、参数与遮罩立即恢复。
3. **无原物料目录的跨壳完整工程包重开**：在控制条或工具栏导出完整工程包（`.ekproject`，自动剥离连接凭证与私有请求头且不含实测快照）；在另一套壳层（不含原自定义物料目录）导入工程包，切换工况（待机 / 运行 / 满载 / 离线 / 断数）并编辑保存，再次重开后按 `0 / 250 / 500 / 1500 ms` 可精确重现校准后的 SVG 轴心角度、前盖遮挡、异形遮罩及序列/精灵图关键帧。

自动化回归入口：[Vue 案例测试](../../playground/src/__tests__/materialDemo.test.ts)、[React 对等测试](../../react-playground/src/__tests__/materialDemo.test.tsx) 与 [共享测试辅助](../materialDemoTestUtils.ts)。
