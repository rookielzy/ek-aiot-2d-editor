# 16 — 部署并演练真实 DeepSeek 演示环境

**What to build:** 通过手动 GitHub Actions 将已验收的宿主和匹配 Agent 制品部署到带域名与 HTTPS 的 Linux 主机，并验证真实 DeepSeek、容量边界和可回滚性。

**Blocked by:** 12 — 同步发布 0.2.0 npm 与 OCI 制品；15 — 自动验收内部演示主流程

**Status:** ready-for-agent

- [ ] 手动部署工作流选择明确的宿主版本、npm 兼容组合和 Agent 镜像 digest
- [ ] 演示服务器使用只读 GHCR 凭证拉取镜像，不保存 npm 发布凭证或源码构建环境
- [ ] 域名、TLS、Secure Cookie、身份服务、数据库 volume 和服务端 secrets 配置通过部署前检查
- [ ] 部署过程等待 readiness，并在失败时保持或恢复上一套可用制品
- [ ] 显式 DeepSeek smoke 验证真实 reasoning 流、回复和至少一个受限工具循环
- [ ] 十个连接用户下页面与 SSE 保持可用，三个 Agent 回合并行且额外回合可靠排队
- [ ] 真实演示脚本完成手动编辑、Agent 多步修改、确认、停止、刷新和退出
- [ ] 回滚演练恢复上一套宿主与匹配 Agent digest，且不在服务器现场重新构建
- [ ] 部署与演练日志不暴露模型、npm、GHCR、Cookie 或 TLS 私钥
