# 47: 交付可嵌入的宿主动效控制示例

**What to build:** 不依赖内置工具栏，在同一个宿主示例中查询、控播、推送、模拟、诊断、校验并监听事件。

**Blocked by:** [38 · 保存人工模拟场景并确定性回放](./38-scenario-replay.md)、[39 · 解释为什么某条规则没有生效](./39-rule-diagnostics.md)、[43 · 保护跨对象联动的复制与删除](./43-copy-relationships.md)、[44 · 在交付前检查整张图](./44-publish-checks.md)、[45 · 按终端性能调整画质并监测播放](./45-quality-sdk.md)、[46 · 注册与卸载可信自定义效果](./46-trusted-extensions.md)

**Status:** ready-for-agent

[阶段 3 · 高级数据与工程配置](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　没有后续任务直接依赖本项，仍需按本阶段要求验收。

## 验收标准

- [ ] Vue 与 React 各运行相同输入脚本，HeadlessEditor 在无画布下复核规则结果。
- [ ] 演示只读预览和展示可临时控播但不可写入，未授权取样被拒，交互不产生设备指令。
- [ ] 销毁重建后无重复事件。交付公开能力清单、错误处理和嵌入说明，新增扩展不依赖壳层私有状态。
- [ ] 在嵌入示例中注册、试播和移除自定义效果，查询并修复失效的跨对象引用，读取实际降级原因。

## 验证依据

- [需求追踪](../trace.md)　Q45、Q47、Q50、Q53、Q60、Q61、Q69
- 重点场景　B 真实与模拟隔离、I 模式与权限
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-22 · 宿主示例验收

实现 748e60b，复审修复 cbdc002。Windows、Node 22.20.0、Edge 无头浏览器，v6 冷站文档，使用浏览器实际帧时钟，诊断每 200 ms 刷新。Vue 和 React 均执行 scripts/motion-host.mjs。公开接口与复测方法见 docs/motion-host.md。

| 追踪 | 输入、操作及预期 | 实际 |
| --- | --- | --- |
| Q45、Q60、I | 展示和预览暂停、继续、修复引用。拒写并保持 old-pump，未授权取样无原始值 | 两壳均返回 read-only，Stage 为 paused，反馈输入 visible=false 且无 value。英文 390×844 用 Enter 暂停通过 |
| Q47、Q53、Q69、B | 泵 run 为 true，预览模拟 false，恢复后再次模拟，推送 null 并直接切展示。期望依次运行、停机、运行、停机、空值 | Stage 与无画布规则返回 running、stopped、running、stopped、empty，退出模拟使用最新推送 |
| Q50、Q53 | 编辑修复 valve.follow，保留 locate，撤销、重做并保存重开 | 两壳返回 changed，缺失引用消失。HeadlessEditor 复核修复、历史与 JSON 往返通过 |
| Q60、Q61 | 阀门开度 50，注册试播后移除，静态降级，发送定位并重建 | 两壳显示 frame 50%、disposed、static · manual。定位收到 complete，重建前后各一次 host。脚本未捕获非 GET 请求 |
| Q60 | Stage 未就绪先点击，预期等待提示 | 复审发现按钮文字遮蔽翻译函数，失败测试复现，修复后显示等待画布并可卸载 |

仅验收示例路径。未接真实设备，未测独立只读编辑角色、Agent、后台恢复、屏幕阅读器、逐帧像素、同名设备跨站竞争与全部诊断原因。不能据此推断第三阶段整体验收通过。
全仓 typecheck、lint 通过，改动文件 ESLint、Prettier 通过。全仓 format:check 报告 617 个文件。pnpm test 在 agent-server 提前中止，后续按包串行补跑，磁盘空间不足未加载的 21 个核心文件迁移临时目录后全过。双壳超时文件与 HTTP 用例延长超时复测通过，agent-server 的 process-lifecycle.test.ts 仍有 4 项失败，65 项测试跳过。
