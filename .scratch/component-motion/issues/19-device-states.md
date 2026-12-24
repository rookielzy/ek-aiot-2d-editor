# 19: 主机状态图与独立信号

**What to build:** 用 I06 为主机配置图片切换、指示灯、文字、图标、部件显隐与负载表现。

**Blocked by:** [10 · 按条件变色并解释优先级](./10-style-priority.md)、[16 · 水泵叶轮独转与预设](./16-pump-impeller.md)

**Status:** ready-for-agent

[阶段 2 · 工业动效与官方物料](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[27 · 动力柜、群控柜和换热器的状态标记](./27-cabinet-signals.md)、[28 · 交付双壳智慧冷站示例](./28-industrial-demo.md)

## 验收标准

- [x] 运行、故障、检修可并存，不硬编码设备枚举。不同机型能分别映射。
- [x] 能覆盖、禁用、增加和恢复默认状态，加载失败时有占位与可定位原因。
- [x] 设备失联保持可辨，关闭动画后仍显示状态和负载，撤销不改物料库。

## 验证依据

- [需求追踪](../trace.md)　Q7、Q8、Q37、Q71
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-20 · v6 · Windows / Vitest / Chromium

实现 `e08196d`，复查修正 `2f6fec3`。静态反馈，无帧时钟依赖。操作与字段见 [Schema](../../../docs/schema.md#主机状态i06)。

| 追踪 | 输入、操作与预期 | 实际 |
| --- | --- | --- |
| Q7、Q37 | 将运行改为 mode = 7，故障、检修同时为真，负载 62%，保存、复位、撤销、重开、重做 | 四项并存，重开保留独立映射，重做恢复默认值。纯文字规则可独立保存。无效灯色拒绝。 |
| Q8 | 切图与原图加载乱序，失联后再返回旧图，模拟加载失败 | 旧响应不覆盖当前状态。失联提示通信中断并恢复原图，失败显示占位及 broken，选框不变。 |
| Q7、Q71 | 双壳键盘选择主机预设，运行、故障、检修并存后切至停机并自定义 Standby B，负载 78%。预览与展示不可应用 | Chromium 检查屏幕像素 (220,380) 红色分量 7 → 78。保留故障、检修和负载，无外部请求，未修改文档。Vue 中文 [窄屏](../acceptance/19/chiller19-vue.png) [运行](../acceptance/19/chiller19-wide-vue.png) [停机](../acceptance/19/chiller19-off-vue.png) · React 英文 [窄屏](../acceptance/19/chiller19-react.png) [运行](../acceptance/19/chiller19-wide-react.png) [停机](../acceptance/19/chiller19-off-react.png) |
| Q37 | 两壳禁用故障、增加状态、应用、恢复默认 | 六条含禁用项，恢复后五条，故障重新启用。 |

全仓按包串行 Vitest 1735 通过、65 跳过，agent-server 的 process-lifecycle.test.ts 4 项失败，与前序记录一致。复查后核心 71 项、双壳预设各 4 项通过，修复物料复制后再次复测两端主机用例与 Chromium。全仓 typecheck、lint 通过。全仓 format:check 初报 631 个文件，本次改动文件单独检查通过。未做现场设备、独立只读宿主和大规模性能验证。工单与截图依前项约定仅在本地保留。
