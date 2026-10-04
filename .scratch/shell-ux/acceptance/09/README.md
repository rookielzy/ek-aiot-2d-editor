# 09 运行时视觉规则验收

Vue 与 React 使用相同的颜色映射、弱化规则与告警效果分组，以及填充、描边、透明度、显示、闪烁目标。保留 boolean、enum、threshold 及既有 cases、真假映射、阈值协议；规则仍通过现有命令写入文档并参与撤销。运行时评估与优先关系没有改动。

补齐目标分组和字段的可访问名称，阈值条件采用两列排列，避免窄属性面板挤压。新增与删除按钮复用两端现有 shadcn primitives；显隐选项支持宿主消息覆盖。未绑定时禁用，预览和运行展示只读，文本对象不提供描边配置。

修复 React 空数值的回退不一致：boolean 真映射回退 0.2，假映射及 enum/threshold 回退 1。两端切换规则模式会重置该模式的 cases，保留规则 ID 与测点标识。Vue 修复嵌套 Ref 导致测点标识显示为 `[object Object]`；规则值输入接入现有草稿协调器，撤销、选择切换、文档替换、只读及卸载会取消旧草稿。保留动态条件的语义身份定位；颜色 input 保持草稿，change/失焦提交，Escape/指针取消丢弃。

## 验证边界

沿用规格已确认的公开 `EditorShell` / `ReactEditorShell` 入口、现有核心命令测试与真实浏览器入口。TDD 先复现不可访问的规则分组、撤销后旧 blur 误写、Vue 模式切换残留旧 cases 和 Ref 显示异常，再逐项修复。公共壳层新增覆盖五个目标、三个模式、真假映射、数值空值、条件添加、模式切换、空标识警告、消息覆盖、撤销/旧终止事件、选择切换、只读及文本描边不适用。

浏览器脚本挂载构建产物和各包 `style.css`，在 Vue/React 的 375、768、1024、1440 宽度及浅/深色主题下，通过公共壳层控件配置规则，再由宿主设置 `bindingValues`，观察真实 Konva 图元。覆盖布尔填充、枚举描边、阈值透明度上下边界及首个匹配优先、布尔显隐、闪烁与透明度相乘、无值与类型不匹配回退、编辑模式不应用运行规则、折叠面板不写文档、Escape/Delete 焦点安全和只读。所有规则控件必须位于所属分组内，页面没有横向溢出。

复跑：

```bash
pnpm --filter @ek-aiot/2d-editor-core --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5189
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5190
python3 .scratch/shell-ux/acceptance/09/check-browser.py
```

脚本接受 `--vue`、`--react`、`--chrome`。本次端口 5189/5190 已占用，使用 5191/5192；运行环境为 Node 22.23.3、Python Playwright，以及 `/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu` 的 Chromium 运行库。

## 依据与范围

需求为 [issue 09](../../issues/09-runtime-visual-rules.md)、正式规格与 ADR-0069/0070。原生控件语义核对 [React input](https://react.dev/reference/react-dom/components/input) 和 [Vue 表单绑定](https://vuejs.org/guide/essentials/forms.html)；Context7 无凭证，采用官方文档。未新增依赖、规则类型或文档 schema，未改数据源 UI 或运行时优先关系。保留工作树中用户原有 CONTEXT、其他规格、ADR 与参考资料，仅提交本票文件。

双轴审查基准为 `faaf6f58dd2cbad942500b6981caa41a990535ec`，结果见 [review.md](./review.md)。

## 检查结果

- 受影响公共壳层/面板回归 67 项通过；既有核心规则命令测试 9 项通过。审查整理后 Vue 壳层及动态条件 26 项再次通过。
- 仓库类型检查通过，lint 为 0 errors、14 项既有 Vue 多组件测试 warnings；修改文件 Prettier 校验通过。
- core、Vue 与 React 包构建通过；审查整理与按钮布局修正后两端构建再次通过。
- 全量 `pnpm -r --no-bail --workspace-concurrency=1 test` 为 1365 passed、65 skipped、1 failed。唯一失败是基准已有 React `editor-react-bundle-externalization.test.ts:56`，测试要求 wrapper 直接包含 `style.css` / `dist` 字面量，wrapper 已委托共享构建器；该测试和 wrapper 与基准完全一致，未在本票修改。
- 最终真实浏览器 8 组全部通过，pageerror 为零；截图已人工复核。阈值条件行及按钮在窄属性面板内不溢出，新增按钮至少 44px 宽；窄壳层控件 44px 高、桌面控件 32px 高。
