# 02 — 按 Agent 授权主体隔离服务端数据

**What to build:** 让 Agent Server 从可信请求上下文取得 Agent 授权主体，将首次使用的演示文档引用绑定给该用户，并在命令、事件订阅和恢复路径上阻止跨用户访问。

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 身份从服务端请求适配器注入，不新增到 Agent 命令、事件或 EditorDocument Schema
- [ ] 首个经过认证的命令能够原子声明尚未归属用户的 documentRef
- [ ] 同一 Agent 授权主体可以继续发送命令、订阅 SSE 并从游标恢复
- [ ] 不同 Agent 授权主体对同一 documentRef 的命令和订阅均被拒绝
- [ ] 拒绝响应不泄漏 documentRef 是否存在、是否已有会话或属于哪个用户
- [ ] PostgreSQL 集成测试覆盖并发声明、重复声明、重启恢复和跨用户拒绝
- [ ] 未经可信身份适配器的公网请求不能绕过所有权检查
