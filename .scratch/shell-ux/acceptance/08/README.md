# 08 设备绑定与动态测点验收

Vue 与 React 公开壳层统一设备绑定和动态测点分组、两列字段、字体整行、操作按钮及主题。保留设备 ID、名称、绑定状态和测点全部原有字段；测点依旧由设备 ID 与测点标识构成订阅键。未绑定时明确提示并禁用测点操作，预览与运行展示保持只读。

Vue 测点改用已有 `useControlDraftSession`，每个字段有独立草稿，提交前重新解析当前测点。输入不会写入文档，Enter/失焦提交；Escape、选择变化、撤销、文档替换和卸载取消草稿。颜色沿用原生 input 预览、change/失焦提交及取消生命周期，不增加 schema 或绑定协议。React 保留已有对应机制。

## 测试

沿用规格预先确认的公共 `EditorShell` / `ReactEditorShell` 边界，观察用户操作与导出文档。新增回归先复现 Vue 撤销后旧 blur 误写测点名称，再实现修复。两端覆盖设备 ID/名称 trim、未绑定约束、添加/删除、字段写入、空精度回滚、撤销、颜色预览和提交、选择切换取消、解绑后保留配置及只读权限。

真实浏览器脚本使用各包构建产物与 style.css，检查四种宽度（375、768、1024、1440）、浅/深色主题、标题不竖排、控件密度、全部字段、焦点输入 Delete/Escape、测点删除撤销及真实 Konva 文本。宿主全量提供 bindingValues 即可显示值；验证值更新、解绑、换设备和换文档不显示前一目标值。不同文档若使用同一绑定键，宿主提供的当前同键值仍属于合法输入，不引入文档身份绑定协议。

复跑：

```bash
pnpm --filter @ek-aiot/2d-editor-core --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5189
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5190
python3 .scratch/shell-ux/acceptance/08/check-browser.py
```

脚本接受 `--vue`、`--react`、`--chrome`。本环境使用 Node 22.23.3、Python Playwright 和 `/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu` 的 Chromium 运行库。浏览器结果与截图位于本目录。

## 审查与范围

双轴审查见 [review.md](./review.md)。基准为 `fabc8825eb34919a78ab8d85a22f5d8a5b5b8093`，保留用户已有 CONTEXT、其他规格和 ADR 改动，仅提交本票文件。

原生输入语义依据 [shadcn/ui Input](https://ui.shadcn.com/docs/components/radix/input) 与 [shadcn-vue Input](https://www.shadcn-vue.com/docs/components/input)，按钮复用仓库现有 Radix / Reka primitives。Context7 无凭证，本次通过官方文档核对。

## 检查结果

- 受影响公开壳层及面板回归 63 项通过；最终布局修正后，两端公开壳层 37 项再次通过。
- 仓库类型检查通过；lint 为 0 errors、14 项既有 Vue 多组件测试 warnings；修改文件 Prettier 校验通过。Python 验收脚本通过 py_compile。
- core 和两包构建通过；最终标题行修正后两包重新构建通过。
- 最终真实浏览器 8 组结果全部通过，console 无错误。375/768/1024 视口下壳层实际宽度不足 64rem，控件为 44px；1440 视口下为 32px。截图人工复核并修复标题被新增按钮挤成竖排的问题。
- 全量 `pnpm -r --no-bail --workspace-concurrency=1 test` 首轮为 1365 passed、65 skipped、2 failed。其中 Vue 既有数据源测试在并发负载下超过 5 秒；用 `pnpm --filter @ek-aiot/2d-editor exec vitest run --maxWorkers=2` 复跑全部 192 项均通过。
- 唯一剩余失败为 React 的 `editor-react-bundle-externalization.test.ts:56`，要求构建 wrapper 含 `style.css` / `dist` 字面量；wrapper 已委托共享构建器。基准与本票工作树中的测试和 wrapper 完全一致，本票没有修改它们。按各包结果及 Vue 复跑合计为 1366 passed、65 skipped、1 项既有失败。
