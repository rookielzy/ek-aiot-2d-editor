# 04 — 创建首条拓扑连接和连接路径

**What to build:** 用户能够通过公共 HeadlessEditor 命令把两个明确端口连接起来，系统在一次历史变更中创建独立拓扑连接及其一对一连接路径，并拒绝任何不合法或无法布线的请求。

**Blocked by:** 02 — 让物料端口成为可见、可变换的实例能力；03 — 建立确定性的 ConnectionRouter

**Status:** resolved

- [x] v2 文档可持久化独立拓扑连接、`connection_route` 节点、双向一对一引用和 canonical 路径几何。
- [x] 创建命令只接受明确的源/目标节点与端口 ID，并按存在性、占用、方向、类别、介质和路由顺序校验。
- [x] 源端只允许出口或双向，目标端只允许入口或双向；一个端口最多参与一条拓扑连接。
- [x] 类别必须一致；两个显式介质必须一致，未声明介质作为类别级通用端口处理。
- [x] 成功创建连接与路径只增加一次 revision 和一条历史记录，并返回新连接、路径节点及受影响 ID。
- [x] 任一校验或路由失败返回规定的结构化领域错误，且 document、revision、history、selection、clipboard 和通知均不变化。
- [x] undo/redo 同时恢复连接、路径、端口占用及选择提示，不产生 route-less 或 dangling 中间状态。
- [x] import 校验拒绝缺失端口、重复占用、不兼容端点及连接/路径引用不一致；视觉 `pipe_path` 仍保持独立语义。

## Answer

已通过公共 HeadlessEditor 命令实现首条 process-piping 拓扑连接创建。命令按约定顺序校验端点、占用、方向、类别、介质与路由，在一次历史提交中写入拓扑事实及其一对一 `connection_route` 投影，并以结构化领域错误保持失败原子性。v2 codec 现可 round-trip canonical 路径状态并拒绝 dangling 或不兼容拓扑；undo/redo 会原子恢复连接、路径、占用与该命令的选择提示，视觉 `pipe_path` 语义保持独立。
