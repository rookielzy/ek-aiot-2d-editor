# 09 双轴代码审查

基准：`faaf6f58dd2cbad942500b6981caa41a990535ec`。实现提交：`c4191ce`。两名独立 default 子代理分别审查 Standards 与 Spec；主代理负责修改及最终验证。

## Standards

硬违规：无发现。改动符合 AGENTS.md 的状态和分层约束，以及 ADR-0069/0070 的一致体验和有限扩展边界。

判断性气味：Duplicated Code。Vue 三组面板重复 `onDraftInput → beginCaseField`、`onBlur → commitCaseField`、`onCancel → cancelCaseField` 和 Enter/Escape 终结逻辑。新增逻辑包含 `ruleDrafts.beginCaseField(editingKey.value ?? "case", ...)` 与 `ruleDrafts.commitCaseField(commitCaseDraft)`。建议统一到 `useRuntimeRuleDrafts`，面板保留字段解析和命令工厂。

处理：在复核阶段提炼 `createCaseEditor`，统一输入、终结、取消和键盘行为；面板仅提供当前字段、恢复草稿及提交回调。pending semantic identity 与目标值解析仍由原有面板承担。Vue 公开壳层及动态条件回归 26 项通过。

## Spec

需求交付部分缺失：审查时已提交的公共壳层单元测试止于文档和 UI，没有设置 bindingValues 或观察画布。规格要求“两端公共壳层测试覆盖……配置到运行呈现路径”，且“通过宿主 bindingValues 验证规则变化”。真实链路位于尚未提交的 `check-browser.py`，必须一并交付脚本和结果，或补同等真实画布自动测试。

处理：交付本目录浏览器脚本、八组结果和截图。脚本通过构建产物的公开 `EditorShell` / `ReactEditorShell` 配置规则，再由宿主 bindingValues 驱动真实 Konva 填充、描边、透明度、显隐和闪烁；观察包含阈值边界、首个匹配优先、叠加、无值和类型不匹配回退。单元测试沿用既有公开壳层挂载，不把 mocked stage 当成真实运行呈现证据。

## 汇总

Standards：0 项硬违规，1 项判断性重复代码，已处理。Spec：1 项验收资产交付缺口，已通过纳入浏览器验收资产处理。无剩余发现。
