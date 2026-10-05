# 方案 A 整批双轴审查

固定起点：`a775db07f26b28762890cd86104f27fc26add97e`。
审查快照：`34db7e7b81a5d146cca334820b0921fa72231115`。
命令：`git diff a775db07f26b28762890cd86104f27fc26add97e...HEAD`。
两名独立、只读子代理分别执行 Standards 与 Spec；主代理沿以下位置抽查。
审查之后仅补充本记录及工单关闭状态，生产代码和验收产物不变。

## Standards

**硬性文档标准违规：0 项。**
未发现违反 Pinia/Konva 边界、领域词汇、双框架统一体验或有限扩展点的改动。
发布预编译 CSS 按工单 14 的明确要求处理，不将 AGENTS 中旧的源码扫描说明记为违规。

**判断项：1 项。**

- **可能的 Duplicated Code / Shotgun Surgery**：运行时视觉规则的模式切换生命周期被复制四次。
  同一骨架为 `if (... === ruleRef.value?.mode) return; onCancel(); draft.mode = ...; pendingDynamicCase = null; ...清空 cases...; if (!enabled.value) { syncFromRule(...); return; } commit();`。
  见 `packages/editor/src/app/components/panels/node/NodeColorRulesPanel.vue:300`、
  `NodeWeakeningRulesPanel.vue:353`、`NodeWeakeningRulesPanel.vue:685` 和
  `NodeBlinkRulesPanel.vue:326`。默认颜色、透明度或显隐值不同。
  若模式切换的取消、重置或提交语义再次修正，须同步四处；可考虑收进现有 `useRuntimeRuleDrafts`
  或小型参数化 helper。此项为判断建议，不是硬违规；ADR 对 Vue/React 独立组件的允许不覆盖
  Vue 内部这四份重复。

主代理核对上述四处：生命周期形状确实重复，默认值分别属于颜色、透明度、显隐和闪烁。
当前公开壳层、运行规则浏览器回归及历史/草稿测试均通过，未发现实际语义分歧。本票保留为
非阻塞维护建议，不为发布集成扩大到业务草稿逻辑重构；以后修改模式切换时需要同时维护四处。

## Spec

**缺失或部分要求：0 项。** 34 条用户故事逐项均有对应验收入口，覆盖矩阵见
[README](README.md)。整链覆盖真实文件导入、物料、属性、历史、图层、HTTP、运行值和 PNG。
陈旧响应、焦点、快捷键、多实例、预编译样式及宿主隔离均在最终安装产物上有对应回归。

**未要求的越界行为：0 项。** 未发现 B/C 布局、原型比较器、新协议/后端、文档 schema
重写或任意区域替换框架。生产包排除验收探针、Agent fixture 和原型标记。

**看似实现但错误：0 项。** 抽查有限扩展类型
`packages/editor/src/app/hostExtensions.ts:7` 和
`packages/editor-react/src/hostExtensions.ts:6`，仅含工具栏、属性追加及面板显隐，符合 ADR-0070。
活动实例由 `packages/editor-core/src/utils/shellHotkeyScope.ts:1` 的独立注册、激活与卸载清理实现。

结合 13 套静态生产构建浏览器结果及上述抽查，未识别出未覆盖用户行为，34/34 用户故事已有覆盖。

Standards：0 项硬违规、1 项非阻塞判断建议，主要维护风险为模式切换重复；Spec：0 项发现，无阻塞项。
