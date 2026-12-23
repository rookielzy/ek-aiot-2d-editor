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
