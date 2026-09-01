# 03: 让用户选择并保留思考强度

**What to build:** 在已经可开关的会话设置上增加低、高和最高三档思考强度。用户的强度选择按会话持久化；关闭思考只暂停使用该强度，重新开启后恢复原选择，并让下一回合的 DeepSeek 请求使用准确值。

**Blocked by:** 02: 让用户按 Agent 会话开关思考模式.

**Status:** ready-for-agent

- [ ] DeepSeek v2 capability 公布 low、high、max 三个规范强度及部署默认强度，不公布 medium 或 xhigh 兼容别名。
- [ ] Agent 设置区在 enabled 时提供低、高、最高三段选择，并将完整模式与强度作为一次设置更新发送。
- [ ] disabled 时三段控件保留当前选中值但不可操作，模式重新 enabled 后恢复该值。
- [ ] 会话切换、刷新、归档恢复和多次开关不会重置已确认强度。
- [ ] low、high、max 均通过协议校验并能持久化；未知强度和额外字段在协议边界被拒绝。
- [ ] enabled + low/high/max 分别生成准确的 DeepSeek reasoning_effort，不发生供应商兼容别名映射。
- [ ] disabled 请求无论保留了哪个会话强度，都完全省略 reasoning_effort。
- [ ] 新会话显示 capability 公布的默认强度，旧会话显示升级时固化的默认强度。
- [ ] UI 控件具有稳定尺寸、正确选中状态和键盘可操作语义，不因最长标签或禁用状态改变布局。
- [ ] 协议、会话投影、Runtime、DeepSeek 请求体和 Vue DOM 行为测试覆盖三个强度及关闭后恢复。
