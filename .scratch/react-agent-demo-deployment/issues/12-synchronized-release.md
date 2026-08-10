# 12 — 同步发布 0.2.0 npm 与 OCI 制品

**What to build:** 通过一个 Git tag 产生协议兼容的 `0.2.0` 私有 npm 包集合和 Agent Server 私有 GHCR 镜像，并从真实消费者角度验证发布内容。

**Blocked by:** 09 — 补齐 React Agent 安全与恢复流程；11 — 交付可运行的 Agent Server OCI 镜像

**Status:** ready-for-agent

- [ ] Agent 协议、画布核心、Agent 客户端核心、Vue 壳层和 React 壳层版本均为 0.2.0
- [ ] 内部 npm 依赖使用精确同步版本，发布包中不存在未解析的 workspace 依赖
- [ ] 私有 npm 包使用 restricted access，且只包含声明的 dist、类型和样式制品
- [ ] tarball 安装到临时 React 19/Konva 10 消费者后可解析 ESM、类型和 React 样式出口
- [ ] tarball 安装到临时 Vue/Pinia/Konva 消费者后可解析 ESM、类型和 Vue 样式出口
- [ ] Git tag 工作流在所有质量门和消费者 smoke 通过后发布 npm 包与同版本 GHCR 镜像
- [ ] GHCR 镜像使用仓库 GITHUB_TOKEN 发布并提供不可变 digest
- [ ] main 分支 CI 不发布制品，发布失败不会留下被标记为完整的兼容组合
