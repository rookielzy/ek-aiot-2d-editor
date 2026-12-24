# 06: 用当前设备的反馈控制运行指示

**What to build:** 选择设备枚举或布尔条件，同一规则既显示状态标记，又控制旋转，无需创建文字测点。

**Blocked by:** [02 · 隔离同名设备的测点与管道读数](./02-scoped-readings.md)、[04 · 从普通图形创建首条示意旋转](./04-first-rotation.md)

**Status:** ready-for-agent

[阶段 1 · 核心与基础动效](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[07 · 按数值映射旋转速度和绝对角度](./07-range-follow.md)、[10 · 按条件变色并解释优先级](./10-style-priority.md)、[12 · 换绑、解绑与复制时保护已有规则](./12-binding-lifecycle.md)、[13 · 静态观看、模式切换与临时控播](./13-viewer-controls.md)、[15 · 通过快捷入口创建和搜索动效](./15-authoring-shortcuts.md)、[30 · 权威来源、质量与迟到包处理](./30-source-quality.md)

## 验收标准

- [x] 数值 42 运行、17 离线、字符串 42 未匹配，零与假均可作为匹配值。无首包、空值和通信中断停掉相关运动并给出不同原因。
- [x] 首包恢复状态，同值不重启，重连不补播。取消文字测点仍收集字段且不多开轮询。
- [x] 未完成绑定允许保存为禁用待配置。故障只改变显示，不产生业务告警或设备写入。

## 验证依据

- [需求追踪](../trace.md)　Q3、Q4、Q5、Q13、Q14、Q18、Q20、Q57、Q70
- 重点场景　A 首次配置、C 同名设备
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-18 · 当前设备反馈

基线 `68f8f90`，Schema v6。Windows，Node 22.20.0、pnpm 10.30.2、Vitest 4.1.5。使用 HeadlessEditor、真实 Konva Stage 和手动帧时钟。Chromium 通过两个 playground 验收页加载本地源码和已有样式包，拦截标准设备请求提供固定响应，未连接现场设备。使用说明见[当前设备反馈](../../../docs/interactions.md#用当前设备反馈控制旋转)。

| 需求 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q3、Q4、Q14、Q70 | 生产监控矩形无文字测点，Vue 中文和 React 英文，选运行 42、离线 17，30 rpm，试播 42、17、空值。展示接口返回 17 | 两壳 0、1000 ms 相对角 0°、180°。离线和空值停止并显示不同文字，展示只取真实通道的 17。布尔字段可保存 false。核心数字 0、false、字符串 "0" 可分别命中，字符串 "42" 不匹配数字 42 |
| Q13、Q57 | 用正式命令删除测点、JSON 重开、解除设备绑定、撤销。两站同名 P-01 同时请求同一字段，传入旧扁平值 42 | 有无测点均只收集同一来源一次。解绑后规则保留且禁用，撤销恢复。同名时不借旧值，收集 A、B 两个来源。双壳试播无新增请求，进入展示各新增一次读取 |
| Q18、Q20 | 等待、运行、同值、未匹配、空值、撤去输入、重连和暂停时离线。另让第二台设备连续运行，第一台中断后在 1500 ms 恢复，2000 ms 再采帧 | 初始等待首包，同值运行 1 秒仍为 180°。显式空与通信中断原因不同，重连首帧 0°。双设备初测恢复帧多转 90°，修复后两台分别为 0° 和 270°，下一帧为 90° 和 0°，仅一个时钟 |
| Q5、Q20、Q70 | 两站 P-01，A 持续 17，B 首次 503，重试返回 42。浏览器核对画布与文档、请求方法和卸载 | 两壳均只有 B 从通信中断恢复到运行，A 始终离线。B 收到两次 GET，所有观测请求均为 GET，无设备写入或告警操作。两壳文档未变，卸载后无 Stage。 [Vue](../acceptance/06/feedback06-vue-pair.png) · [React](../acceptance/06/feedback06-react-pair.png) |
| A 首次配置 | 缺字段先保存。480×800 下用键盘打开抽屉、试播、应用，撤销、重做，Vue 文档交给 React | 未完成规则禁用，无法直接开启。试播期间文档和历史不变，应用可一次撤销，重做及跨壳重开一致。[Vue 字段](../acceptance/06/feedback06-vue-fields.png) · [React 字段](../acceptance/06/feedback06-react-fields.png) · [Vue 试播](../acceptance/06/feedback06-vue-panel.png) · [React 试播](../acceptance/06/feedback06-react-panel.png) |

自动化回归见核心 `headless/__tests__/rotation.test.ts`、`runtime-bridge.test.ts`、`createStage-bindings.test.ts` 与双壳 `editor-shell-layout-theme-canvas.test.*`。本项只验证矩形主体、当前设备和固定示意速度。未执行长稳、性能基准或逐像素比较。

复查与回归

- 两壳均验证布尔字段 `active:low` 可保存为运行值 false。旧扁平输入歧义且无其他可用来源时，核心为两个同名站点返回来源不明。解除绑定后已保存的字段与运行值仍能模拟，正式规则保持禁用。更换设备或连接时先禁用，撤销恢复。自动适配兼容字段属于工单 12。
- 定向回归实测单台断线时另一台状态标记保持原对象，连续播放不受影响。试播明确标注模拟。浏览器重跑以上两个场景通过，[Vue 展示](../acceptance/06/feedback06-vue-display.png) 和 [React 展示](../acceptance/06/feedback06-react-display.png) 均使用展示通道的离线值。
- 按包串行全仓 Vitest（threads，3 个 worker，超时 30 秒），1,663 通过、65 跳过、4 失败。未修改的 `apps/agent-server/src/__tests__/process-lifecycle.test.ts` 4 项退出码均为 null，前置工单也记录了此现象。全仓执行期间补充了双设备共享时钟边界，复查后重新运行 15 个相关文件，核心 66、Vue 63、React 56 全部通过。
- 全仓默认 `pnpm format:check` 报告 639 个未修改文件，按 `--end-of-line auto` 复核通过。复查后本项全部 42 个文件按默认格式检查通过。
- 实现 `56000ff`，复查修复 `be30e30`。修复后全仓 `pnpm typecheck` 和 `pnpm lint` 通过。
