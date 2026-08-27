# 15 — 让 Agent 创建和维护拓扑连接

**What to build:** Agent 可以使用已解析的稳定端口或连接 ID 创建、升级、重连和重新布线拓扑连接，编辑器继续独占兼容性与路由判断，失败时返回可重新规划的结构化信息。

**Blocked by:** 14 — 让 Agent 观察端口并完成目标澄清

**Status:** resolved

- [x] `connections.create` 从协议、执行器到 HeadlessEditor 命令贯通，只接受明确两端端口、expected revision 及可选路线模式和途经点。
- [x] `connections.promote` 要求已解析视觉管道和端口，成功原子替换，失败保留原视觉管道。
- [x] `connections.reconnect` 要求已解析连接、source/target 选择和新端口，成功原子替换，失败保留原端点与路径。
- [x] `connections.reroute` 只改变路线投影、模式或途经点，不改变拓扑端点和连接 ID。
- [x] 所有持久工具复用 expectedRevision、执行批次、写租约、server fencing、执行回执和文档提交语义。
- [x] 成功结果返回前后 revision 及受影响节点、连接和路径 ID；模型永远不提交自动拐点或完整路径数组。
- [x] 占用、不兼容、过期、缺失或无解错误不产生持久效果，并携带相关端口、途经点或障碍细节。
- [x] 工具在 dormant/显式测试目录下从 provider schema 到 executor 行为完整可验收，但默认 v3 目录仍不对模型启用。

## Answer

共享 Agent executor 现已执行 `connections.create/promote/reconnect/reroute` 四类 dormant v4 写工具：调用必须携带已解析的稳定 ID、`expectedRevision` 与执行批次，只把显式路线模式和世界坐标途经点交给编辑器命令，实际兼容性判断、自动路由和原子提交仍由 editor-core 独占。Vue 与 React HeadlessEditor 适配器均通过同一命令端口传递 Agent history batch，并保留结构化 domain error 及受影响节点、连接和路径 ID；重连现在也能在一次命令中原子更新显式路线意图。

写租约、server fencing、Execution Receipt 和文档提交继续复用既有持久工具流水线；本票只补齐 dormant v4 schema/executor/adapter 行为，不提前承担 Issue 17 的默认目录、事件和运行时激活。默认 v3 provider 非投影断言保持通过。

验证通过：全仓 1222 个测试（另有 60 个按套件配置跳过）、typecheck、lint（0 errors）、build、`git diff --check` 以及本次 13 个变更文件的 Prettier check。当前环境为 Node 20.20.2，低于仓库声明的 Node >=22.12.0；全仓 Prettier check 仍仅被 17 个既有 `.agents/skills/**` 文件阻塞。
