# 05 — 在画布上绘制拓扑连接

**What to build:** 用户可以进入独立的拓扑连接模式，从可用端口开始并在兼容端口结束，实时看到端口状态和连接路径预览；视觉管道绘制模式继续保持原行为。

**Blocked by:** 04 — 创建首条拓扑连接和连接路径

**Status:** resolved

- [x] 拓扑连接模式与现有视觉管道模式是两个明确工具状态，不共享提交语义。
- [x] 开始连接后显示候选端口，并区分可连接、已占用、方向错误、类别或介质不兼容状态。
- [x] 画布命中和提交载荷只包含稳定节点/端口 ID、路线模式和用户途经点，不提交自动生成的完整路径点。
- [x] 合法端口对通过公共命令创建真实拓扑连接并渲染 `connection_route`；连接路径 renderer 不伪装成物料或视觉管道。
- [x] 空白、无效端口、Escape、pointer cancel、blur 或 callback 异常不会产生文档变化，并清除所有覆盖层、吸附指示和路径预览。
- [x] 创建成功后 stage 与 committed document 同步，端口占用和选择状态及时更新。
- [x] 真实 Konva 输入协议测试覆盖命中、预览、提交、取消、重入和异常清理；领域校验不在 Canvas 层重复实现。

## Answer

新增独立 `connect-topology` 画布工具、拓扑连接草稿生命周期和端口候选状态，并把稳定端点意图交给公共 `createTopologyConnectionCommand` 原子创建拓扑事实及 `connection_route` 投影。连接路径由专用 Konva renderer 绘制，Vue/React 宿主均同步 committed document、占用状态和选择；真实 `Konva.Stage` 输入协议测试覆盖提交、取消、滚轮/模式重入与异常清理，视觉 `pipe_path` 工具保持原语义。
