# 21: 拓扑连接路径流动

**What to build:** 给连接路径提供与管道一致的运行流向配置，路径重算后继续跟随同一连接。

**Blocked by:** [20 · 双向流量与静态运行箭头](./20-signed-flow.md)

**Status:** ready-for-agent

[阶段 2 · 工业动效与官方物料](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[22 · 管道流动样式与路径描边](./22-flow-styles.md)、[63 · 沿路径展示位置反馈与演示行程](./63-path-travel.md)

## 验收标准

- [ ] 移动端点、修改途经点后沿新路径绘制，反向不交换设计端口。
- [ ] 路径交叉不生成分支。重路由失败后路径和动画一同恢复。
- [ ] 移除、撤销连接时清理或恢复相应效果，管道与路径各只有一个控制来源。
- [ ] 与自由管道并排播放，连接路径的基础正反流向、静态箭头和设计箭头各自独立。

## 验证依据

- [需求追踪](../trace.md)　Q2、Q7、Q11、Q59
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

2026-12-20 · Windows，Node 22.20.0，Vitest 4.1.5，Chromium，v6 文档。见 [使用说明](../../../docs/interactions.md#拓扑连接与连接路径) 和 [字段](../../../docs/schema.md#connectionroutegeometrydata仅-connection_route)。

| 追踪 | 输入、操作与预期 | 实际 |
| --- | --- | --- |
| Q2、Q7 | 选连接路径，动效选择器仅列流动。键盘提交固定速度 65，数据页同值，只读不允许开启。480×800 双壳改为有符号，输入启动 2、停止 1、分段 50=80，切换模式后仍保留 | 面板测试通过。Chromium 中两壳导出相同参数，均未发出数据请求。[Vue 中文](../acceptance/21/vue.png) · [React 英文](../acceptance/21/react.png) |
| Q11 | HeadlessEditor 移动 tank 至 x=200，途经点改为 (100,80)，再尝试穿过设备 (20,20)，预期失败且原连接与流动一致。删除、撤销、保存重开、重做 | 端口与路径 ID 不变，失败前后文档一致。删除后订阅来源为空，撤销恢复，重开后 −25 求值得 −30 px/s，重做移除连接 |
| Q7、Q59 | Stage 手动时钟 0、100 ms，自由管道和连接路径各 40 px/s，正反并排。延长纵段 40 → 160，预期相位连续，静态换向不改设计箭头 | 虚线偏移 20、4，路径重算后仍为 4，静态箭头沿纵段从 y=90 指向 70，换向后反转。删除全部节点无待执行帧，恢复路径仅一个待执行帧 |
| Q11、Q59 | Chromium 展示切静态。模拟宿主每 200 ms 依次输入 50、1.5、0.8、−1.5、−25、0、null，自由管道固定 +50。加入另一交叉连接，预期不产生分支 | 两壳依次为正、正、停、停、反、停、等待，自由管道始终正向。设计箭头独立。[Vue](../acceptance/21/static-vue.png) · [React](../acceptance/21/static-react.png)。交叉时保持两条连接、一个跨线桥和三个运行箭头实例。[Vue 交叉](../acceptance/21/crossing-vue.png) · [React 交叉](../acceptance/21/crossing-react.png) |

只用模拟数据。重算回滚由命令测试和独立 Stage 测试验证，未接现场设备或进行长稳测试。工单与截图留在本地。

实现 bcd3ae9。全仓串行 Vitest 首轮 1747 通过、65 跳过、5 失败。React 旋转用例触发 5 秒超时，按原时限单独重跑该文件 30 项全过。agent-server 的 process-lifecycle.test.ts 仍有 4 项失败，与 #20 Windows 基线一致。全仓 typecheck 和 lint 通过，format:check 报告 619 个改动外文件，本次 32 个文件单独 Prettier 检查通过。

复查修复 c4456e5。Q11、Q59 追加两条路径正中相交的验证。修复前静态箭头端点距交点仅 10 px，跨线桥可能遮挡箭头。改为在交点分隔出的最长区间绘制。Stage 和双壳 Chromium 验证两侧箭头端点均距交点超过 24 px，移除交叉后 Stage 恢复居中。[Vue 正中交叉](../acceptance/21/center-vue.png) · [React 正中交叉](../acceptance/21/center-react.png)。复查后全仓 typecheck、139 项定向回归以及修复文件 ESLint 和 Prettier 均通过。
