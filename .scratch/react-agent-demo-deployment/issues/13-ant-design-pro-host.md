# 13 — 创建经过身份保护的 Ant Design Pro 编辑器宿主

**What to build:** 创建长期维护的独立 Ant Design Pro V6 宿主，让内部用户通过现有身份服务登录后使用正式 npm 版 React 编辑器，并在当前标签页中恢复或销毁演示文档会话。

**Blocked by:** 12 — 同步发布 0.2.0 npm 与 OCI 制品

**Status:** ready-for-agent

- [ ] 新私有宿主使用 Ant Design Pro V6、React 19 和 Umi Max 4，并安装正式公开 npm 制品
- [ ] 未登录或用户信息返回 401 时进入登录流程，已登录时显示稳定用户身份
- [ ] 用户信息接口 JSON 与可信 userId 响应头契约得到集成验证
- [ ] 编辑器页面使用稳定全高桌面布局，支持拖放、选择、移动、属性编辑和 undo/redo
- [ ] 演示文档会话生成随机 documentRef，并在 sessionStorage 保存文档、revision、commit 与 toolCallId 去重记录
- [ ] 刷新同一标签页恢复相同文档和 revision
- [ ] stale revision 和重复 toolCallId 分别被拒绝或复用既有提交结果
- [ ] 退出登录先清理演示文档会话，再调用现有登出接口并返回登录页
- [ ] 宿主不包含后端 EditorDocument 存储或通用 BFF
