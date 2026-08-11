# 15 — 自动验收内部演示主流程

**What to build:** 使用真实浏览器和确定性 fake model 自动证明内部演示从登录、手动编辑到 Agent 修改、安全控制、恢复和退出的完整用户链路。

**Blocked by:** 14 — 接通宿主 Agent 网关与 Compose

**Status:** ready-for-agent

- [ ] 浏览器测试通过真实 Nginx、认证 fixture、Agent Server 和 PostgreSQL 运行
- [ ] 未登录访问被阻止，登录后直接进入可用编辑器工作区
- [ ] 测试完成物料拖放、节点移动、属性编辑，并验证画布可见像素或等价 Stage 证据变化
- [ ] Agent 创建并修改多个设备、创建视觉管道，并呈现 reasoning、计划、工具和最终回复
- [ ] 批量删除触发绑定当前 proposal 与 revision 的确认门
- [ ] 停止运行中回合后已完成效果保留，剩余效果不再出现
- [ ] 刷新恢复当前演示文档和 Agent 时间线，不重复执行工具
- [ ] 第二个认证用户无法访问第一个用户的 documentRef
- [ ] 退出登录停止回合、关闭 SSE、销毁 sessionStorage，并阻止后续重连
- [ ] 正常 CI 全程不调用真实 DeepSeek
