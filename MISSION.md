# Teaching Mission

本教学 workspace 的目标是帮助维护者理解 Agent Action Surface 的分阶段实现，并能在不破坏安全边界的前提下继续迭代。

当前学习主线：

1. 理解 U1 如何定义 provider-neutral 的安全合同：safe context、CanvasIntent、runtime protocol。
2. 理解 U2 如何把 candidate intents 编译为可审查、可 stale 校验、可 draft apply 的 AgentProposal。
3. 能解释为什么 agent/provider 不能直接写 `EditorDocument`、Konva、Pinia/React state 或 runtime 数据。
4. 能根据测试矩阵定位未来改动应该落在哪个 agent/core 模块。

学习完成的判断标准：

- 能画出 U2 从 runtime candidate intents 到 `nextDocument` 的数据流。
- 能说明 `clientRef`、domain diff、target fingerprint 和 headless draft executor 分别解决什么问题。
- 能指出 compile 阶段、stale 阶段、apply 阶段各自负责拦截哪类风险。
