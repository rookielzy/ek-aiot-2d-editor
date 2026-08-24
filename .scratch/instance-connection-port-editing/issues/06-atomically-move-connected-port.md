# 06 — 原子移动已连接端口并预览重路由

**What to build:** 文档作者拖动已占用端口的位置或方向时，可以看到基于临时端口姿态的实时路线预览；只有存在合法路线时才将端口几何与关联路径作为一条原子历史提交，无解或失败则完整恢复。

**Blocked by:** 04 — 精确移动和定向未占用端口；05 — 删除未占用端口并保护已占用端口

**Status:** ready-for-agent

- [ ] 已占用端口的位置和方向手柄仍可直接操作，拖动期间 canonical 文档、revision 和历史保持不变。
- [ ] 共享 stage 会话使用现有端口姿态投影与 ConnectionRouter 持续计算预览，不在 Vue、React 或 stage 内实现第二套兼容性或路由算法。
- [ ] 有解时显示临时端口和合法连接路径；无解时端口继续跟手但端口及路线呈现明确无效状态，不能伪装成可提交结果。
- [ ] pointer 终点只提交对象 ID、端口 ID和用户编辑的局部位置或方向，不把自动生成的路线点放进公开持久意图。
- [ ] core update 命令在一个文档命令中验证占用、投影新端口姿态、重新生成关联路线，并原子写入端口与路线；成功只增加一个 revision 和一条历史。
- [ ] 路由无解返回现有结构化 route failure，端口、拓扑连接和连接路径全部保持原值，选择、clipboard 与通知遵循现有失败契约。
- [ ] 无效 pointer 终点、Escape、模式退出、callback throw、命令 no-op/failed 或提交前发生外部文档修改都会清除预览并恢复 canonical 端口和路线。
- [ ] 每次拖动最多产生一个 terminal callback；清理发生在调用 terminal callback 之前，回调重入和迟到输入不能重复提交。
- [ ] HeadlessEditor 测试覆盖位置与方向的成功重路由、无解回滚、history 和 undo/redo；真实 Konva 测试覆盖有效/无效预览、恢复和关联路线非交互状态。
- [ ] Vue 与 React 集成测试证明两个壳层对同一 stage intent 执行同一个 core 命令，并在拒绝后强制恢复 canonical 节点。
