# 07 — 保持端口跨复制、重载与 Agent 观察

**What to build:** 文档作者创建、修改和删除的实例端口在复制子图、导出导入、撤销重做和重新加载后保持同一文档含义；现有 Agent 观察能够读取这些端口，但本功能不会扩大 Agent 写工具目录。

**Blocked by:** 02 — 为普通图形创建第一个连接端口；05 — 删除未占用端口并保护已占用端口

**Status:** ready-for-agent

- [ ] 文档作者新增或修改的端口使用现有 v2 数据形状完成 canonical export/parse round trip，不新增 provenance、catalog label、draft、angle、occupancy 或 editor-mode 字段。
- [ ] 已删除的物料端口在导出、重载和会话物料目录变化后保持删除状态；文档解析不读取当前物料目录来同步或修复实例端口。
- [ ] 复制对象生成新的对象 ID并保留其对象本地端口 ID，完整 `(nodeId, portId)` 身份因此与原对象不同且端口对应关系仍可识别。
- [ ] 复制选中子图时，只有两端对象都被复制的拓扑连接进入副本，endpoint nodeId 指向新对象且 portId 保持不变；不产生回连未选中原对象的边。
- [ ] copy/paste、undo/redo、freeze、equality、reset、revision 和导出隔离继续把端口集合当作普通 canonical 文档值处理。
- [ ] 旧 v2 文档的重名端口和目录缺失介质保持原始值，不因 round trip 自动重命名、清空或补齐来源信息。
- [ ] 现有节点与连接观察返回作者端口的名称、描述、角色、类别、介质、世界姿态、占用和稳定 `(nodeId, portId)`，与物料来源端口没有行为分支。
- [ ] Agent 工具目录不新增 port create/update/delete/move 工具，版本不因本功能变化；Agent 写端口仍被明确排除。
- [ ] HeadlessEditor 与 copy/paste 测试使用带自定义端口和内部拓扑的子图验证 identity mapping、历史和 round trip；Agent observation 测试只覆盖既有观察接口看到自定义端口。
- [ ] Schema 与集成文档说明实例快照权威、复合身份、无来源字段、无自动物料同步和 Agent 只读范围。
