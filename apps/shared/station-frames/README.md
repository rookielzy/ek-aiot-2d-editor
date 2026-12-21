# 智慧冷站模拟案例

在仓库根目录分别运行 `pnpm -C apps/playground dev` 和 `pnpm -C apps/react-playground dev`。从控制抽屉打开「智慧冷站 · 模拟」，也可在任一地址追加 `?demo=station`，英文界面用 `?demo=station&lang=en`。窄屏可点画布下方的「适配画布」查看全图。

[共享案例](../station.ts) 的 `createStationDocument()` 每次构造独立的可编辑文档。规模测试可复用工况键和 `stationFrames[key].values`，复制到同一画布时需要同步重命名节点、连接、路由及绑定引用。宿主在内存中提供模拟读数，本地执行器提供模拟设备列表，实时端点返回空数组。展示和预览可切换工况及静态观看，编辑模式保留设计图。修改泵的旋转规则后撤销，保存 JSON 并在另一壳中导入，检查主机出口到泵入口的连接和流量测点。

## 关键帧

Chromium 1000 × 500，设备像素比 1。加载前暂停 Playwright 时钟，加载完成后推进 500 ms 记录运行画面。勾选静态，再按 running、reverse、offline、stopped、open 顺序切换，每次推进 500 ms。对比画布内状态和方向，两套工具栏高度略有差异。

| 工况    | 流量 m³/h | 开度 | 画面判据                                                      | Vue                     | React                     |
| ------- | --------: | ---: | ------------------------------------------------------------- | ----------------------- | ------------------------- |
| running |        50 |  50% | 主机绿灯、负载 65%，叶轮和风机各 30 rpm，两条路径向右 60 px/s | [运行](vue-running.png) | [运行](react-running.png) |
| reverse |       −25 |  50% | 两条路径向左，速度 −30 px/s，阀柄 45°                         | [逆流](vue-reverse.png) | [逆流](react-reverse.png) |
| offline |      缺失 | 缺失 | 主机橙灯 OFFLINE，流量缺失，无方向箭头                        | [中断](vue-offline.png) | [中断](react-offline.png) |
| stopped |         0 |   0% | 主机灰灯 OFF，流量零，阀柄归零                                | [停机](vue-stopped.png) | [停机](react-stopped.png) |
| open    |        50 |  80% | 阀柄 72°，两条路径向右                                        | [开度](vue-open.png)    | [开度](react-open.png)    |

[回归测试](../../playground/src/__tests__/station.test.ts) 通过公开求值接口验证速度、角度和主机信号，并经 HeadlessEditor 验证撤销、重做与 JSON 重开。有符号流量满量程为 100 m³/h，速度上限为 120 px/s。旧 value 映射接收负速度时停留。

场景 F 的浏览器对照可从导出的文档只保留 `pipe`、`meter` 和流量计绑定，清空拓扑连接。将版本设为 5，删除管道的 `signedFlow`、`flowStyle`，设 `flowSpeedMode` 为 `value`、`arrowEnd` 为 true。导入后切回展示模式，分别选逆流和运行。稳定 500 ms 后对管道水平段间隔 240 ms 取两帧，实测 −25 时两帧相同，+50 时不同，末端设计箭头保留。
