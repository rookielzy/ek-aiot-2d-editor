# 03 — 增加 Agent Server 可运维生命周期

**What to build:** 让运行中的 Agent Server 能够被容器编排可靠判断、停止和排障，同时避免把用户内容或凭证写入普通运行日志。

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] liveness 端点仅在进程能够处理请求时成功
- [ ] readiness 端点仅在迁移完成且 PostgreSQL 可访问后成功，不向 DeepSeek 发起探测请求
- [ ] PostgreSQL 不可用时 readiness 失败并提供可操作但不泄密的原因
- [ ] SIGINT 和 SIGTERM 会停止接收新请求，并依次关闭 HTTP、pg-boss worker 和数据库连接
- [ ] 优雅关闭具有明确上限，超时不会让进程无限挂起
- [ ] 结构化日志包含请求关联、回合状态、队列结果、模型耗时和生命周期事件
- [ ] 普通日志不包含 Cookie、API key、完整 prompt、原始 reasoning 或完整 EditorDocument
- [ ] HTTP 与进程级测试覆盖启动、就绪、依赖失败和关闭行为
