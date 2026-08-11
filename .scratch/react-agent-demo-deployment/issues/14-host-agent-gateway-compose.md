# 14 — 接通宿主 Agent 网关与 Compose

**What to build:** 让已登录宿主用户通过同源 Nginx 网关使用 React Agent，并以宿主/Nginx、Agent Server 和 PostgreSQL 的 Compose 组合完成真实 HTTP/SSE 画布修改。

**Blocked by:** 13 — 创建经过身份保护的 Ant Design Pro 编辑器宿主

**Status:** ready-for-agent

- [ ] Nginx 使用身份服务鉴权子请求保护 Agent capabilities、commands 和 events
- [ ] Nginx 丢弃浏览器提供的内部身份头，并只转发鉴权响应中的稳定 userId
- [ ] SSE 代理关闭缓冲和不合适的转换，连接超时长于回合预算
- [ ] React Agent Transport 使用同源 HTTP/SSE，并至少每 15 分钟重连以重新鉴权
- [ ] React 壳层获得 documentRef、transport、能力声明和演示文档提交适配器后显示 Agent 工作区
- [ ] Compose 运行宿主/Nginx、版本固定的 Agent 镜像和带 named volume 的 PostgreSQL
- [ ] Agent 与 PostgreSQL 只暴露在 Compose 网络，浏览器不能绕过 Nginx 直接访问
- [ ] fake model 下可以从宿主发送意图、接收事件、执行画布工具并取得文档提交回执
- [ ] 不同登录用户不能命令或订阅彼此的演示 documentRef
