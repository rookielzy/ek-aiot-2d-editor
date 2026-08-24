# 08 — 完成编辑模式生命周期与失败恢复

**What to build:** 端口编辑会话在选择、文档、模式、只读状态或挂载生命周期变化时确定性结束，并清除所有草稿、手柄状态和路线预览；已提交修改保留，未提交状态和迟到事件不能复活。

**Blocked by:** 02 — 为普通图形创建第一个连接端口；06 — 原子移动已连接端口并预览重路由

**Status:** ready-for-agent

- [ ] Done 与 Escape 退出端口编辑；切换选择、失去目标对象、删除目标、文档 replace/reset/import、切到 display/readonly、stage 被替换或壳层卸载也会退出。
- [ ] 退出时已完成 core 命令保持提交，不执行模式级回滚；未确认新增草稿、字段 projection、位置/方向拖动和路线预览全部丢弃。
- [ ] 退出或取消会先清理 canvas 临时节点、命中区域、hover/active 状态和 cursor，再通知外部回调或销毁资源。
- [ ] cancellation token 或等价既有机制保证迟到 pointerup、blur、change、wheel、resize、callback promise 或旧 stage cleanup 不会提交或恢复过时状态。
- [ ] callback 抛错、command failed/no-op、控制器或 store 拒绝、外部 revision 变化和回调重入都恢复最新 canonical 节点，而不是会话开始时的陈旧快照。
- [ ] display/read-only 模式隐藏或禁用属性入口、Add、Delete 与所有字段提交，并强制 stage 无活动端口编辑目标；合成事件也不能绕过。
- [ ] 画布缩放、平移、窗口 resize 和高 DPI变化保持手柄屏幕尺寸、命中范围与端口位置正确，不意外提交当前 projection。
- [ ] 端口列表的重叠端口选择具有确定顺序并可通过列表可靠选择；hover 标签、active 标签和占用呈现不会相互遮挡或改变布局尺寸。
- [ ] 真实 createStage 测试覆盖所有终止与恢复分支，Vue/React 生命周期测试覆盖 unmount、controller/store swap、readonly 和 late terminal，且不通过测试私有状态断言。
- [ ] 公共 stage interface 保持小而稳定，只暴露目标同步、一次性放置控制和 serializable intents；内部会话实现不被提升为新的外部测试接口。
