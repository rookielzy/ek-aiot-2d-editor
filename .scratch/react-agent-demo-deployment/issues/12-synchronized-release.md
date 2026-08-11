# 12 — 同步发布 0.2.0 npm 与 OCI 制品

**What to build:** 通过一个 Git tag 产生协议兼容的 `0.2.0` 私有 npm 包集合和 Agent Server 私有 GHCR 镜像，并从真实消费者角度验证发布内容。

**Blocked by:** 09 — 补齐 React Agent 安全与恢复流程；11 — 交付可运行的 Agent Server OCI 镜像

**Status:** resolved

- [x] Agent 协议、画布核心、Agent 客户端核心、Vue 壳层和 React 壳层版本均为 0.2.0
- [x] 内部 npm 依赖使用精确同步版本，发布包中不存在未解析的 workspace 依赖
- [x] 私有 npm 包使用 restricted access，且只包含声明的 dist、类型和样式制品
- [x] tarball 安装到临时 React 19/Konva 10 消费者后可解析 ESM、类型和 React 样式出口
- [x] tarball 安装到临时 Vue/Pinia/Konva 消费者后可解析 ESM、类型和 Vue 样式出口
- [x] Git tag 工作流在所有质量门和消费者 smoke 通过后发布 npm 包与同版本 GHCR 镜像
- [x] GHCR 镜像使用仓库 GITHUB_TOKEN 发布并提供不可变 digest
- [x] main 分支 CI 不发布制品，发布失败不会留下被标记为完整的兼容组合

## Answer

五个 npm 发布包统一为 `0.2.0`，内部包使用精确的 `workspace:0.2.0`，并由发布 smoke
验证 packed manifest 已重写为无 `workspace:` 的精确 `0.2.0`。所有发布包均为
`restricted`，tarball 内容限制在 npm 元数据和声明的 `dist` 制品。

`scripts/release-smoke.mjs` 会打出真实 tarball，并分别安装到 React 19/Konva 10 与
Vue/Pinia/Konva 临时消费者，验证 ESM、TypeScript 声明和样式出口。tag-only release workflow
在 format、lint、typecheck、build、全量测试、消费者 smoke 和 OCI smoke 后上传并发布同一批
候选制品；npm 发布支持按 tarball integrity 恢复重跑，GHCR 使用仓库 `GITHUB_TOKEN`，最终
digest 写入 release manifest。只有 npm 与 GHCR 都成功后才创建 GitHub Release 完成标记。

本地已通过 format、lint、typecheck、build、全量测试、release workflow contract 与两类
tarball consumer smoke。本机 WSL 未启用 Docker，因此 OCI smoke 在找到 `docker` 前失败；
tag workflow 的 Ubuntu runner 会强制执行该门。
