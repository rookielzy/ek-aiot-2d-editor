# `headless` 测试地图

- `headless-editor.test.ts`：facade、文档冻结、命令结果、selection hint、历史、监听器和重入。
- `headless-editor-session.test.ts`：会话 mutation、merge barrier、物料、吸附和剪贴板。
- `session-state.test.ts`：默认值、规范化、快照 identity、冻结和复制顺序。
- `selection-actions.test.ts`：选择过滤、文档变化后的协调、绘管工具清空选择。
- `headless-capability-selectors.test.ts`：历史与 session 到 capabilities 的投影。
- `hotkeys-*.test.ts`：按键映射、可编辑目标 guard、实时能力、dispatch 和 window 生命周期。
- `headless-stage-bridge-integration.test.ts`：Stage 完成回调落 command，preview 不写入快照。
- `headless-public-api.test.ts`：公开导出和内部/旧 API 隔离。
- `connection-port-*.test.ts`：实例端口标签、受控目录、语义修改、历史值和拓扑兼容性。

快捷键测试刻意记录“同一 window 多 controller 不做仲裁”的假设；修改该行为时必须同步调整宿主
集成约定，而不只是更新单个测试。
