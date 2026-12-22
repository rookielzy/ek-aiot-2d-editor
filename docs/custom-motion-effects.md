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
