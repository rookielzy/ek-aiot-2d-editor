# 16 — 让 Agent 原子创建分支

**What to build:** 当分支连接件方案唯一时，Agent 可以通过一个复合工具创建连接件及全部二元拓扑连接；多种合理方案时先澄清，任何内部失败都不留下半个分支。

**Blocked by:** 15 — 让 Agent 创建和维护拓扑连接

**Status:** resolved

- [x] `connections.create_branch` 接受一个连接件物料类型、世界放置位置、连接件端口、已解析外部端口和二元连接集合。
- [x] 执行器调用唯一公共复合分支命令，不在 Agent 层重新实现放置、兼容性、占用或路由逻辑。
- [x] 唯一兼容连接件方案可进入明确写调用；多个合理物料、规格或端口映射进入目标澄清。
- [x] 成功结果返回连接件节点、全部连接和路径节点 ID，以及一次 committed document revision。
- [x] 任一物料、端点、占用、兼容、placement 或 route 错误使整个工具调用无持久效果。
- [x] 复合工具内部保持原子，但同一 Agent 执行批次中更早成功的其他操作不因它失败而回滚。
- [x] pump/tee/two-tanks runtime 测试覆盖成功、候选澄清、内部失败和前序批次效果保留。
- [x] 工具仍处于 dormant v4 合同，默认 v3 工具目录在最终激活票之前不变化。

## Answer

共享 Agent executor 现已执行 dormant v4 `connections.create_branch`：调用只携带已解析的连接件物料类型、世界放置位置、连接件端口与外部端口，并在同一 execution batch 中向 Vue 或 React Editor Tool Port 发出一个复合命令。两套适配器都只负责解析连接件物料和转换序列化 intent，实际放置、端点、占用、兼容性与路由校验继续由 editor-core 唯一公共 `createTopologyBranchCommand` 完成。

成功回执包含一次前后 document revision、连接件节点 ID、全部 connection/route-node ID 及受影响 ID。缺失连接件物料返回结构化 `fitting_material_not_found`；其他内部失败沿用 core domain error，整条 branch 不产生 document 或 history 效果。同一 batch 中更早成功的操作继续保留。pump/tee/two-tanks runtime 与 Vue/React 共享合同覆盖了候选澄清、明确写入、原子失败、batch 前序效果保留和 batch undo。默认 v3 catalog/provider projection 未修改。

验证通过：全仓 1229 项测试通过（另有 60 项按套件配置跳过）、typecheck、lint（0 errors）和 build。变更文件 Prettier 检查通过；全仓 format check 仍仅被 17 个既有 `.agents/skills/**` 文件阻塞。当前环境为 Node 20.20.2，低于仓库声明的 Node >=22.12.0。
