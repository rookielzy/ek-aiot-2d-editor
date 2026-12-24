# 43: 保护跨对象联动的复制与删除

**What to build:** 复制联动的泵阀机组时重映射内部目标并可修复跨图失效引用。

**Blocked by:** [29 · 跨设备独立取数与连接保护](./29-independent-inputs.md)、[36 · 让交互和宿主事件触发另一对象](./36-event-controls.md)

**Status:** ready-for-agent

[阶段 3 · 高级数据与工程配置](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[47 · 交付可嵌入的宿主动效控制示例](./47-host-integration.md)、[55 · 跨环境交付完整工程包](./55-project-package.md)、[57 · 编排跨对象顺序和并行演示](./57-sequence-steps.md)

## 验收标准

- [ ] 同图组内指向副本，组外保留原引用并提示，显示原设备并允许改绑。
- [ ] 跨图检查设备、连接与目标身份。同名不等于同一目标，缺失可重定向且不覆盖已有对象。
- [ ] 删除目标时外部规则保留失效信息，可修复、删除或撤销完整恢复。

## 验证依据

- [需求追踪](../trace.md)　Q21、Q67、Q68
- 重点场景　G 批量与引用
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-22 · Windows / Node 22.20 / Schema v6

- 0df647c，场景 G，Q21、Q67、Q68。HeadlessEditor 复制 device 与 measured 后，点击来源应为副本，修复前为 measured，修复后为新节点 ID。组外 other 保留并列入粘贴结果，原绑定 pump 保留。
- 只粘贴接收方到同名不同 ID 的图，原对象不变，来源缺失报异常。删除生命周期来源，接收方保留 measured / start，撤销后文档完整相等。相同 station ID 不同地址的跨图阀门与压缩机，修复前关位引用旧连接，修复后 open、closed 均使用新连接。
- Vue 中文、React 英文管理器从 removed 改指 destination，预览隐藏更改入口。未实测真机、真实设备和系统剪贴板。设备核对依赖宿主实时缓存，未取得匹配数据时提示待核对。使用说明见 docs/motion-events.md。
- 全仓 typecheck、lint、改动文件 Prettier 通过。按包串行 Vitest 核心 1078、Vue 240、React 211、Playground 23+15 通过。Agent Server 进程生命周期 4 项失败，65 项跳过，与 #42 记录一致。全仓 format:check 报告其他 616 个文件。
- 复审修复 1774dff。按连接及设备区分，粘贴额外报告缺失对象，修正自身来源标注。选中同源的两份副本批量换绑，原件不变，一次撤销完整恢复。Vue 和 React 从模拟设备列表选择 pump，替换 old-pump 成功。复测核心 49 项和两壳管理器各 1 项通过，全仓 typecheck、lint、变更文件 Prettier 通过。跨图使用节点 ID 判定身份，粘贴命令不联网查询设备目录。
