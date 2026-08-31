# 06: 验收完整的 Agent 会话思考设置体验

**What to build:** 将模式、强度、并发可靠性和回合快照整合成完整可交付体验，并从真实 Agent 面板与参考服务主链路验证桌面、移动端、键盘、辅助技术和兼容降级。该票只修复验收中发现的跨层缺口，不复制前序票已经覆盖的底层组合矩阵。

**Blocked by:** 03: 让用户选择并保留思考强度; 04: 让设置保存跨客户端和失败保持一致; 05: 固化回合设置并保持 DeepSeek 工具循环可恢复.

**Status:** resolved

- [x] 会话 A 使用 enabled + max、会话 B 使用 disabled；切换、刷新、归档恢复和事件重放后两者保持独立。
- [x] disabled 会话完成一次工具调用和最终回复，执行过程没有 reasoning 内容块但保留计划、工具轨迹、回复和错误能力。
- [x] enabled + low 会话的每次模型请求都使用 low，工具继续时完整回传真实 reasoning_content。
- [x] 当前标签和另一个标签都无法在活跃回合中修改设置；回合终止后更新成功且只影响下一回合。
- [x] Worker 重启并且会话当前设置改变后，恢复中的旧回合仍使用创建时快照。
- [x] 设置保存被拒绝或网络失败时 UI 回退、局部报错且不产生错误的持久设置事件。
- [x] 升级客户端连接 v1 服务或无 thinking capability 的 v2 服务时仍可正常对话，设置入口隐藏且不会发送设置命令。
- [x] 合法 v2 thinking 服务启用完整设置体验；旧客户端拒绝 v2，未知版本继续明确失败。
- [x] 供应商拒绝固化配置时回合明确失败，没有其他模式或强度的 fallback 请求。
- [x] 设置图标具有 tooltip 和可访问名称，开关、三段控件、pending、禁用和局部错误具有正确辅助技术语义。
- [x] 桌面右栏和移动端全屏面板中没有横向溢出、Header 重排、标签截断冲突或不足的触摸目标，键盘可以完成全部设置操作。
- [x] 不支持设置时现有 Agent 消息、会话、计划、工具和画布操作回归行为保持不变。
- [x] 默认测试不访问公网或真实 DeepSeek 凭证；相关测试、typecheck、lint 和格式检查全部通过。
- [x] 集成文档准确说明会话作用域、部署默认值、能力协商、模式/强度行为和不静默降级规则。

## Acceptance evidence

- Playground Fake Transport 公布 v2 thinking capability；公共 transport 测试覆盖默认设置、设置
  更新，以及 disabled 工具回合保留工具与回复但不产生 reasoning 内容块。
- 通过隔离 Chrome/CDP 在 375x812、414x896、768x1024 和 1440x900 视口验收真实
  playground Agent 面板。所有视口的页面、可见工作区、Header 和设置区均满足
  `scrollWidth === clientWidth`，Header 高度稳定为 44px；开关与三段选项高度均为 44px。
- 键盘实测 Space 可以切换思考模式，disabled 时三段选项原生禁用；重新 enabled 后方向键可从
  high 切换到 low。移动 dialog 的初始焦点、Tab 焦点环、Escape 关闭和入口焦点恢复由 DOM 测试
  覆盖。
