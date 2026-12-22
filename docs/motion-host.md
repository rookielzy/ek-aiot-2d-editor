# 在宿主页面控制动效

在仓库根目录分别运行以下命令。打开任一开发服务器的 `/?demo=motion-host`，英文版追加 `&lang=en`。页面采用 `canvas-only` 布局，所有按钮都在编辑器外。示例用人工冷站数据代替设备接入。

```sh
pnpm -C apps/playground dev --port 5481
pnpm -C apps/react-playground dev --port 5482
```

## 嵌入

[Vue 入口](../apps/playground/src/mountMotionShell.ts) 创建独立 Pinia，初始化文档后通过组件 ref 和 `stage-ready` 获取两个句柄。[React 入口](../apps/react-playground/src/main.tsx) 传入 `initialDocument`，使用 `shellRef` 和 `onStageHandleChange`。保留各入口的样式导入，给容器分配高度。

两个入口共用 [mountMotionHost](../apps/shared/motionHostControls.ts)。挂载适配器接收初始文档、受控属性和 Stage 回调，返回读取壳实例的函数、更新属性的函数和卸载函数。在单页应用移除容器前调用 `mountMotionHost` 的返回函数，清除诊断定时器、监听、效果和框架实例。示例的「重建」会丢弃本次编辑，重新加载初始文档。

## 公开接口与错误处理

| 操作       | 接口与边界                                                                                                                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 查询与检查 | 壳实例 `exportDocument()` 返回快照。把它传给 core 的 `listMotionRules` 和 `checkMotionPublish`。悬停检查结果查看所有问题，正式交付还需传入实际物料及设备目录。                                             |
| 修复       | `setMotionEvents(nodeId, events)` 替换该对象的事件规则列表，需保留其他规则。每次调用都检查当前模式和挂载状态。返回 `undefined` 表示拒写，`failed` 读取 message，`no-op` 表示未变化，`changed` 后重新查询。 |
| 控播与画质 | 传入 `motionViewer.paused`、`quality`、`previewSource`。从 Stage 的 `getMotionMetrics()` 读取实际 level 和 reason。切换静态会显示 manual，自动模式没有降级时 reason 为空。                                 |
| 推送与模拟 | 工况更新 `bindingValues`，这里设备 ID 唯一。跨连接同名设备使用 `scopedBindingValues`。预览用 `projectScenarioInputs` 构造独立帧，调用 Stage 的 `setMotionSimulation`，传 null 恢复最新推送。展示拒绝模拟。 |
| 诊断与取样 | `inspectMotion("pump")` 未就绪时可能为空。示例的 `canReadMotionValue` 拒绝取样，只有输入不可见且无 value 字段才显示 redacted。请在上游实施数据授权，传给页面的数据仍可由宿主访问。                         |
| 事件       | `motionEvents.emit("valve", "locate")` 只触发视觉定位。`subscribe` 监听宿主事件及规则生命周期，替换 Stage 前调用退订函数。示例没有设备写入通道。                                                           |
| 自定义效果 | [注册可信效果](./custom-motion-effects.md) 后在展示模式观察阀门开度。移除时调用注销函数，播放器释放会显示 disposed。文档只保存版本和参数引用。                                                             |

## 验证

[无画布测试](../apps/react-playground/src/__tests__/motion-host.test.ts) 用 HeadlessEditor 加载 v6 文档，用 core 的 evaluateRotationFeedback 复核泵反馈。页面斜线左边是 Stage 实测，右边是初始规则对相同输入的预期结果。只比较反馈，不预测逐帧角度。

[浏览器脚本](../scripts/motion-host.mjs) 需要 Playwright Core 和 Edge，可在仓库外安装运行。启动两个开发服务器后，在仓库根目录执行以下 PowerShell 命令。使用 Chrome 时设置 `$env:CHANNEL="chrome"`。

```powershell
$runner = Join-Path $env:TEMP "motion-host-check"
npm install --prefix $runner playwright-core
Copy-Item scripts/motion-host.mjs $runner
node "$runner/motion-host.mjs" http://localhost:5481 http://localhost:5482
```

展示和预览尝试修复应显示 read-only。预览模拟停机再恢复，反馈从 running 变为 stopped 再回到 running。编辑修复 old-pump 后，回到展示点击泵可高亮阀门。定位按钮在重建前后每次只计一个 host 事件。断数应显示 empty，不能自动切换到模拟。
