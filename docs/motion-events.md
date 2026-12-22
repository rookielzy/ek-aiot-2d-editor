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
