# 11 — 交付可运行的 Agent Server OCI 镜像

**What to build:** 将完整 Agent Server 构建为可重复运行的版本化 OCI 镜像，并以真实 PostgreSQL 和 fake model 从容器外验证启动、迁移、健康和 HTTP/SSE 回合。

**Blocked by:** 02 — 按 Agent 授权主体隔离服务端数据；04 — 限制三个并行 Agent 回合；10 — 清理超过 24 小时的演示 Agent 数据

**Status:** ready-for-agent

- [ ] 镜像使用 Node.js 22 运行构建后的服务，不依赖 workspace 源码或开发依赖
- [ ] 镜像以非特权用户运行，并正确响应 SIGTERM
- [ ] OCI metadata 包含版本、源码仓库和提交身份
- [ ] 容器通过环境或 secret 接收数据库与模型配置，不把凭证写入镜像层
- [ ] 临时 PostgreSQL 启动后，Agent 容器能够完成迁移并转为 ready
- [ ] 黑盒 smoke 通过 HTTP 能力协商、命令、SSE 和 fake-model 回合验证运行制品
- [ ] 数据库不可用时容器保持可诊断且 readiness 失败
- [ ] 镜像构建、启动和 smoke 可在 CI 重复执行
