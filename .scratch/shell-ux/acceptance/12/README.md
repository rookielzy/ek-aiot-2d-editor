# 12：可选 Agent 工作区验收

两端沿用真实 Agent client，通过可控 Transport 与宿主 commit 边界验收；fixture 不请求模型服务。React 补齐思考设置、独立新回合、显式会话切换与删除确认、窄屏工作区；Vue 补齐空态与断线重连，两端使用现有 Dialog primitives 管理确认和焦点。

## 自动验证

- 全仓测试：1,386 passed，65 skipped（现有服务集成测试配置）。
- `pnpm typecheck`、`pnpm lint`（0 errors、18 既有 warnings）、修改文件 Prettier check、`pnpm -r --workspace-concurrency=1 build`。
- 审查修正后再次通过目标测试：React 17、Vue 35；类型检查、两端构建和跨断点浏览器验收通过。
- 公共壳层测试覆盖真实会话发送/转向、租约、管道写入、commit 确认后 receipt、切页签/折叠不停止、不重建 client、卸载清理、设置失败和导航拒绝。

## 浏览器

运行 Vue 与 React playground 的 `shell-acceptance.html?agent`，用 `?agent&multiple` 验证多实例。浏览器脚本可通过参数指定两端 URL 与 Chromium 路径：

```sh
python3 .scratch/shell-ux/acceptance/12/check-browser.py --vue http://127.0.0.1:5189 --react http://127.0.0.1:5190 --chrome /path/to/chromium
```

本机 Chromium 的动态库通过 `LD_LIBRARY_PATH=/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu` 提供。

两端 375、768、1024、1440px 验收通过：发送与转向、思考设置、两次真实文档提交及风险批准、commit/receipt 时序、节点与端口澄清覆盖层不进入文档或 selection、澄清选择、输入快捷键隔离、弹层焦点圈定与 Escape 回焦、主题变量与双实例隔离、断线重连。无浏览器 pageerror，唯一预期 diagnostic 为主动断线产生的 transport_error。

详细结果见 [browser-results.json](./browser-results.json)，截图见本目录 `vue-agent-*` 与 `react-agent-*`。

## Standards

审查发现 1 项：设计与架构文档仍声明 React Agent UI 未实现。已同步双端支持、工作区生命周期与 React 代码导航；未发现需阻断的 baseline smell。

## Spec

审查发现 1 项：桌面与窄屏组件各自保存草稿和发送状态，跨断点后可能丢失输入并允许重复发送。已把 composer 状态提升到所属实例共享；浏览器增加跨断点草稿保留与 Transport pending 时两入口同时禁用断言。确认弹层仍由当前展示入口管理，切换展示不会提交确认动作。

两轴各发现 1 项，均已修正；Standards 最严重项为文档基线矛盾，Spec 最严重项为响应式切换的草稿与发送状态分离。
