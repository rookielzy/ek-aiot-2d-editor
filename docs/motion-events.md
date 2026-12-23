## 整图动效交付检查（v6）

在动效管理器点击「交付检查」。检查范围是当前整张图，搜索、选中和分组不影响结果。按错误和警告查看对象与原因。编辑模式下点击定位，修复后再次检查。预览中可以查看结果。检查不会写入文档、发起设备请求或启动播放。

```ts
import { checkMotionPublish } from "@ek-aiot/2d-editor-core";

const report = checkMotionPublish(editor.exportDocument(), {
  materials,
  lookup: (connectionId, deviceId) => cache.get(connectionId)?.get(deviceId) ?? null,
  activeRuleBudget: 60,
  blockWarnings: true,
});
```

宿主可用 `issues` 中的 `code`、`severity`、`detail` 和可选的 `nodeId`、`ruleKey` 关联管理器。结构校验失败时只返回首个错误路径，修复后再查。缺部件、事件来源、绑定、运算错误和单位不符会使 `canPublish` 为假。合法草稿仍可导出 JSON。未提供物料或没有匹配设备快照时提示待核对。提供的设备快照应包含完整字段列表。

默认只有错误阻断发布。宿主可用 `blockWarnings` 将警告一起阻断。检查会提示可能的属性覆盖、失效时保留或替代读数、示意运动、静态判读风险、多处启用闪烁与启用规则数超预算。默认预算 100 条，可调低。规则数与闪烁位置用于筛查，仍需在目标设备上验证帧耗时、整屏叠加和静态可读性。

## 事件高亮（v6）

在目标节点的 `motion.events` 中配置规则。以下示例让泵的点击和宿主定位分别高亮阀门。使用核心包的可撤销命令，传空数组清除规则。

```ts
editor.execute(
  createSetMotionEventsCommand("valve", [
    { id: "pump-click", sourceId: "pump", event: "click", color: "#00aacc" },
    { id: "locate", event: "host", name: "locate", color: "#ff9900" },
  ]),
);
const unsubscribe = handle.motionEvents.subscribe((event) => console.log(event));
handle.motionEvents.emit("valve", "locate");
handle.motionEvents.stop("valve", "locate");
unsubscribe();
```

通过 Vue 的 `@stage-ready` 或 React 的 `onStageHandleChange` 获取 StageHandle。实例销毁时自动取消订阅。宿主事件按目标节点 ID 和事件名匹配，不写设备。仅在展示、预览或整图试播中启用。

- 交互支持 `click`、`dblclick`、`enter`、`leave`、`press`、`release`、`longpress`、`focus`、`blur`、`confirm`。来源默认为自身。进入和聚焦的轮廓维持到移出和失焦。用 Tab 聚焦，Enter 或空格确认。
- `scene-enter` 和 `scene-exit` 表示场景边界。事件高亮的 `start`、`cycle`、`complete`、`stop` 可以按来源节点和可选的 `sourceRuleId` 联动。退出时释放当前场景的全部轮廓。
- `durationMs` 每轮默认 1000 毫秒，`count` 默认 1。`retrigger` 可选 restart、ignore、queue、smooth（默认，从当前亮度重新开始）、merge（合为一次待播）和 parallel。queue 的等待数与 parallel 的活动数由 `limit` 限定，默认 2，最多 8。

需要可见的退场高亮时，先调用 `handle.motionEvents.leaveScene()`，收到对应规则的 `complete` 后再切换模式或销毁。直接卸载会同步停止并清理，无法显示退出帧。静态观看或暂停时请直接卸载。每个实例每秒最多处理 256 次规则触发，同时最多 128 个高亮，联动链禁止重复规则且最多 12 层。监听 `limited` 的 `reason` 可区分循环、频率、活动数和队列等限制。

## 复制与修复事件联动

选中整组对象复制时，组内事件来源指向新实例。事件规则 ID 只在所属节点内有效，生命周期联动保留来源规则 ID。只复制接收方时，工具栏的「动效管理」会显示选区外的来源 ID 和动效所用设备。在「动效管理」中按原连接和设备选择「换绑选中对象」，核对对象范围后，从目标连接的设备列表选择设备。无法确认兼容的随设备动效会停用，一次撤销可恢复整组。独立输入需单独核对连接及设备。

跨图粘贴按节点 ID 和规则 ID 识别来源，同名对象不会替代缺失来源。连接配置冲突时，副本使用重映射后的连接。管理器中「设备待核对」表示暂时没有匹配的实时设备信息，离线也可能出现。删除来源后，接收方保留原 ID。打开「动效管理」，筛选「异常」，选择「更改事件来源」指定新对象或生命周期规则。也可以搜索并核对删除范围后删除失效规则，或撤销删除恢复原关联。

## 播放画质与监测（v6）

预览或展示时，在「观看控制」里切换画质。画质对整张画布生效，保存在当前实例。Vue 和 React 宿主可传入 `motionViewer` 接管观看控制。通过 Vue 的 `@stage-ready` 或 React 的 `onStageHandleChange` 取得句柄。

```ts
handle.setMotionViewer({ quality: "auto", previewSource: "live" });
const stop = handle.observeMotionMetrics?.((metrics) => console.log(metrics));
const snapshot = handle.getMotionMetrics?.();
// 不再需要监测时取消订阅
stop?.();
```

每次设置传入完整观看偏好。高质量（`high`）保留原装饰预算。均衡（`balanced`）简化管道绘制，停用动态波浪和描边。性能优先（`performance`）再停用强调动画。静态（`static`）直接呈现当前读数、状态和方向。局部暂停、系统减少运动仍然生效。

默认自动（`auto`）从高质量开始。连续 12 个帧间隔超过 33.4 ms 降一级，在性能优先与静态之间还会经过只保留数值过渡的 `transitions`。连续 120 帧低于 25 ms 回升一级。停帧后可在 5 秒后随新数据探测恢复，不增加轮询。缩放小于 35% 时自动档最多保留性能优先的细节。画布移出浏览器视口或标签页进入后台时停播，恢复时使用最新数据。

- `activeCount` 是正在推进的动效轨道数，同一对象可以有多条。停帧后保留最近一次有效帧间隔。
- `frameIntervalMs` 取相邻播放帧时间戳之差。`updateLatencyMs` 从 Stage 收到实时数据到世界图层完成首次绘制，合并更新时从最早一包计算。没有样本时为 `null`。不含网络、采样和屏幕合成。
- `level` 是当前画质，`reason` 标识手选、慢帧、低缩放、后台或屏外，`degradations` 统计本实例自动慢帧降档次数。订阅按绘制节流，连续播放时约每半秒更新。需要逐帧采样时读取快照。

### 标准机房初测（Q55、Q56、Q57）

2026-12-22，Windows，i5-4590，Headless Chromium 148.0.7778.96，1920 × 1080，DPR 1，100% 缩放，实测刷新节奏约 60 Hz。单 Stage 展示模式，25 列 × 20 行，全部可见。每五个对象含一条 54 px 箭头管道（宽 4，间距 18），其余四个为纯色矩形。5 Hz 同步切换 100 条管道的正反向和速度（40–49 px/s）。预热 2 秒，采样 10 秒。

| 指标               | 初测结果                                                             |
| ------------------ | -------------------------------------------------------------------- |
| 活动轨道与画质     | 全程 100，自动档保持高质量，降级 0 次                                |
| 播放帧             | 600 帧，59.98 FPS，间隔 P95 16.7 ms，最大 16.8 ms，超过 50 ms 的帧 0 |
| 收数至世界图层绘制 | 50 包，P95 17.8 ms，最大 18.5 ms                                     |
| JS 堆起止          | 7.88 → 8.89 MB                                                       |
| 手动静态           | 活动数归零，保留「正向 · 40」                                        |

本次短测满足 30 FPS 与更新延迟 P95 ≤ 200 ms 的初测目标。样本使用简单矢量图形，未测复杂物料、交互响应、4K、长稳或真实显示器呈现时间。Q29、Q56、Q60 的双实例、后台与屏外恢复、低缩放、慢帧和双壳切档回归见 `createStage-bindings.test.ts` 与两壳的 `editor-shell-layout-theme-canvas` 测试。

## 跨对象演示编排

在 Vue 或 React 编辑模式打开「模拟工况」。每个有绑定输入的对象可记录一个步骤，所有步骤组成一条演示。先配置水泵的运行反馈、管道的方向和流速、阀柄的开度映射，再按下列顺序操作。每次保存会退出模拟，重新打开即可继续。

1. 手动填写水泵运行值，选择泵和「从头开始」，点击「记录对象模拟值」。取自最近样例的值会被排除。
2. 填写管道的正向值和流速，选择管道，前一步选泵，关系选「开始后」，延迟和持续都填 500 ms。
3. 填写阀门开度 80%，选择阀门，前一步选管道，关系选「完成后」，延迟填 0。选择「只更新时序」可以保留已有模拟值。
4. 点击「播放 · 演示编排」。管道在 500 ms 开始，阀门在 1000 ms 收到模拟开度。改成「同时」后阀门和管道都在 500 ms 开始。

持续时间按演示时钟计算，决定完成时点。各对象从开始时保持模拟输入，直到最后一步结束。停止、异常中断或自然完成都会释放模拟输入并恢复原来源，停止不会触发后续步骤。主动模拟的「离线」是设备输入，演示会继续，以便展示故障恢复。播放器丢失画布或渲染抛错时才按异常中断处理。演示不会写入设备，展示模式不播放。宿主可通过 `allowSimulation` 关闭模拟。

Schema v6 的 `nodes[].sequence` 以对象 ID 引用前一步。复制组内对象时内部依赖跟随副本，组外引用保留并在粘贴结果中列出。缺少前一步、绑定失效或循环依赖都会阻止播放。可撤销删除，或选中受影响对象，重新指定前一步并更新时序。无画布时可用 `createSetSequenceStepCommand` 编辑，用 `planSequence` 检查依赖和开始时点。
