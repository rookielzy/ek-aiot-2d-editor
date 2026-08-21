# 12 — 验收完整人工拓扑工作流

**What to build:** 将端口、拓扑、路由和画布能力整理成可供宿主集成的完整人工工作流，并通过 playground 与跨模块验收证明 Phase 2 已稳定，后续 Agent 只需复用公共领域接口。

**Blocked by:** 06 — 重连并编辑连接路径；07 — 设备变换时原子维护连接路径；08 — 安全删除和复制拓扑子图；09 — 显式升级视觉连接；10 — 创建显式连接件和原子分支；11 — 呈现非连通路径交叉

**Status:** resolved

- [x] editor-core、editor 及其他公开集成面导出同一套 v2 类型、命令、路由结果和 stage intent，不要求宿主访问内部实现。
- [x] playground 提供具有入口、出口、双向端口和显式三通的工艺物料夹具，可完成创建、重连、途经点、变换、删除、复制、升级和分支主链路。
- [x] 右向泵出口到左向储罐入口的共享夹具证明一次创建、一次 revision、一次 undo 和正确占用。
- [x] 旋转设备、硬障碍无解、选中子图复制、非连通交叉及 v1 视觉管道迁移夹具按父规格验收。
- [x] 所有持久失败路径证明 document、revision、history、selection、clipboard 和通知无副作用。
- [x] 现有视觉管道绘制、编辑、flow 表现和 `pipes.create(points)` 行为保持不变。
- [x] 集成文档说明端口快照权威性、v1→v2 兼容、视觉连接与拓扑连接区别，以及首期仅启用工艺管道。
- [x] typecheck、lint、format、相关自动测试和 playground 冒烟全部通过；不为本功能单独引入 Playwright。

## Answer

Phase 2 的公开拓扑命令、路由结果与 stage intent 已在 Vue、core 和 React 根入口统一；playground
增加五个可重载的人工验收场景与工艺物料。新增 HeadlessEditor acceptance 覆盖共享泵到储罐、
旋转/复制、无解零副作用、非连通交叉和 v1 视觉管道兼容。

全仓 test、typecheck、lint、format check 通过；playground 在桌面与 375px viewport 完成一次性
浏览器 smoke，没有引入 Playwright 测试依赖或测试套件。
