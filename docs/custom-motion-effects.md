# 宿主自定义效果

Vue 和 React 包都导出 `registerMotionEffect`。同一份 editor-core 模块内的画布共享可信注册表，每个节点各自创建播放器。只注册宿主审核过的实现。回调在宿主进程执行，没有沙箱，也不接收编辑器、画布实例或写接口。

```ts
import { registerMotionEffect } from "@ek-aiot/2d-editor-core";

const unregister = registerMotionEffect({
  id: "plant.level",
  version: "1",
  label: "液位指示",
  targets: ["rect"],
  fields: [{ key: "level", label: "液位 %", min: 0, max: 100, initial: 50, bindable: true }],
  create: ({ height }) => ({
    frame: (seconds, { level = 0 }) => ({
      text: level + "%",
      y: height * (1 - level / 100),
      x: 3 * Math.sin(seconds * 2),
    }),
    dispose() {},
  }),
  staticFrame: ({ level }) => String(level) + "%",
});

// 宿主卸载时调用 unregister()
```

选中矩形，打开「动效 → 自定义效果」，选择液位指示。可填常数，或勾选绑定测点并填写当前设备的数字属性 ID。应用后进入展示，或在预览中选择实时来源。裸常数只在工艺展示和混合场景播放，其他用途采用静态替代。缺读数、参数越界或版本不匹配时显示原因。

v6 每个节点可保存一项 `motion.custom`，例如 `{"id":"plant.level","version":"1","params":{"level":{"propertyId":"opening"}}}`。标识、版本和参数名以英文字母或数字开头，可含点、横线和下划线，最长 128 字符。文档不含脚本、运行读数或表单。相同标识和版本再次注册会替换旧实现，旧卸载函数不会移除新实现。

播放器按共享时钟的累计秒数返回文本或带局部位置、旋转角度和透明度的文本标记。暂停时播放时间冻结，静态模式释放播放器并调用静态替代。卸载、模式退出和画布销毁时宿主应在 `dispose` 中释放资源。

## 可选 Rive 状态机（#65）

核心、Vue 和 React 均导出 `registerRiveEffect`。宿主在审核并预加载 .riv 文件和运行时后，为每个资源版本注册一个效果。把静态封面做成普通物料，播放时画布按节点尺寸叠在封面上。透明区域会透出底图。静态模式仅显示原物料，暂停保留当前帧，恢复时应用最新有效值。

下面的 `openPump` 由宿主实现，绑定固定资源、画板和状态机。返回独立的画布、按名称索引的可写输入对象、同步推进并绘制一帧的方法和释放方法。不要启动独立播放循环。

```ts
import { registerRiveEffect, type RiveEffect } from "@ek-aiot/2d-editor-core";

export function installPump(openPump: RiveEffect["create"]) {
  return registerRiveEffect({
    id: "plant.pump",
    version: "2",
    label: "水泵",
    targets: ["rect"],
    fields: [
      {
        key: "state",
        label: "状态",
        min: 0,
        max: 2,
        initial: 0,
        bindable: true,
        input: "Running",
        equals: 2,
      },
      {
        key: "rpm",
        label: "转速",
        min: 0,
        max: 3000,
        initial: 0,
        bindable: true,
        input: "Speed",
      },
    ],
    create: openPump,
  });
}
```

在自定义效果表单中将状态绑定到模式测点，转速绑定到转速测点。状态值为 2 时写入布尔输入 Running 为真，其余有效状态写假。Speed 直接接收数值。每个输入只映射一次。首次绘制和同一时刻更新输入时，`advanceAndDraw` 收到 0 秒。宿主应在 `dispose` 释放该实例的状态机、画板和渲染资源，创建中途失败时自行清理后抛错。

工程包仅交付普通物料、效果身份和参数。接收方自行部署运行时和对应资源。缺版时按节点 ID 和效果版本定位，可从自定义效果面板更换或移除。资源打开失败或输入不兼容时显示失败提示。修复资源后重新注册相同 ID 和版本即可重试，保留原绑定。宿主卸载时调用注册返回的函数。

### 成本参考

Windows、Node 22.20.0 下，单独用 TypeScript 转译 riveEffect.ts 为 ES2023 ESM，移除注释后 1666 字节，Node gzip 默认压缩后 623 字节。未新增包依赖。两个输入每帧变化、绘制函数为空时，预热一轮再计时五轮，每轮 10 万次 frame 调用，中位数 10.0 ms。此测量仅覆盖适配器。实际部署还需计入共享 Stage 的改动、宿主运行时、文件、WASM 和绘制成本。每个活跃实例各有一张画布，按 512 × 512 RGBA 估算，单份像素缓冲约 1 MiB。

## 可选 Lottie 分段动画

核心、Vue 和 React 都导出 `registerLottieEffect`。宿主提供本地 JSON 文本和可信的纯 Canvas 播放器。使用关闭表达式、外部加载和自动播放的实现。每个节点收到独立数据，播放器同步绘制指定帧，由 Stage 控制时间。例如已有支持 `goToAndStop` 的宿主播放器时，可以这样接入。

```ts
import { registerLottieEffect, type LottieEffect } from "@ek-aiot/2d-editor-core";

export function installFlow(json: string, create: LottieEffect["create"]) {
  return registerLottieEffect({
    id: "plant.flow",
    version: "1",
    targets: ["rect"],
    label: "流量",
    json,
    playback: "segment",
    create,
  });
}
```

在 `create(target, animationData)` 内用通过检查的数据初始化播放器，返回 `{ canvas, seek: frame => player.goToAndStop(frame, true), dispose: () => player.destroy() }`。创建失败时宿主负责清理部分初始化的资源。示意动画使用工艺示意画布。静态模式释放播放器，显示原节点作为封面。卸载时调用注册返回的函数。

- 默认 `segment` 使用自定义效果表单中的整数 `start` 和 `end`，从 0 起算，相对于入点，两端均包含，按资源帧率循环。10 fps 下 3 至 8 的片段在 500 ms 到达 8，600 ms 回到 3。
- 另用独立标识注册 `progress`，将同名参数绑定到 0 至 1 的测点或填常量定位。1 对应出点前最后一帧。暂停冻结，恢复采用最新值。
- 工程包只保存身份、版本和参数。接收方需注册同版本、同模式和相同资源。缺版按预检中的节点和效果版本修复。更换资源或模式时递增版本。

注册入口接受受限的 Lottie 5.x.y 二维矢量 JSON，支持组、变换、椭圆、矩形、路径、填充和描边。仅接受白名单字段，导出时去掉额外元数据。拒绝表达式、外部资源、图片、文字、预合成、分包加载和非空标记。大小上限为 200 万 UTF-16 代码单元，最多 256 层、4096 × 4096、240 fps。注册错误指出版本、范围或不支持的字段。该检查不替代播放器的数据完整性校验。未注册无需安装播放器。
