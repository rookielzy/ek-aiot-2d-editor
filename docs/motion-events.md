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
