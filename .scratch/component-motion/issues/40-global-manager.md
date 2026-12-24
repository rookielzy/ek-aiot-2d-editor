# 40: 全画布检索和管理动效

**What to build:** 通过工具栏打开管理器，按对象、图层、设备和字段找到规则并定位目标。

**Blocked by:** [15 · 通过快捷入口创建和搜索动效](./15-authoring-shortcuts.md)、[29 · 跨设备独立取数与连接保护](./29-independent-inputs.md)

**Status:** ready-for-agent

[阶段 3 · 高级数据与工程配置](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[42 · 保存独立预设与共享模板](./42-shared-templates.md)、[44 · 在交付前检查整张图](./44-publish-checks.md)

## 验收标准

- [x] 可搜索、筛选、分组、统计生效和异常状态，从单个字段反查全部使用处。
- [x] 在过滤结果上批量启停、删除前展示范围，整批可撤销，隐藏行不误改。
- [x] 待配置或已失效目标仍能找到。只读可查不可写，窄屏下键盘可返回原焦点。

## 验证依据

- [需求追踪](../trace.md)　Q41、Q48、Q52
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-21 · Windows / Node 22.20 / v6

- Q41、Q48：同一对象上 station/pump/t 和 station/other/t 同名字段，精确反查前者命中旋转和样式。停用、撤销、重做均保留后者。移除部件、缺失运行值仍可查。旧流向、事件、强调、描边停用后重开、删除与撤销通过。画布试播 4000 → 4250 ms 时 free 管道在生效列表。
- Q48、Q52：Vue 中文、React 英文使用独立 runningStatus 旋转和 focus 事件。选字段由两条变一条，确认前文档不变，确认后仅停用旋转。定位选中 device，预览隐藏写操作，Esc 恢复工具栏焦点。Edge 320×600 iframe 独立加载共享对话框和两套产物 CSS，长字段下均 scrollWidth = clientWidth = 280，初始搜索框焦点、Esc 关闭及焦点恢复通过。未做完整壳层真机触控测试。
- 回归：rotation.test.ts、createStage-bindings.test.ts 和双壳 editor-shell-layout-theme-canvas。核心 1061、Vue 240 分包通过，复查修改后定向核心 148、Vue 51、React 全包 211 通过。全仓类型检查、lint、两套样式构建通过。全仓 test 因 Agent Server 失败中断，隔离后 HTTP 21 通过，process-lifecycle 4 项仍因子进程退出码为 null 失败。format:check 616 个文件报警，本次变更单独检查通过。使用说明见 docs/interactions.md。
