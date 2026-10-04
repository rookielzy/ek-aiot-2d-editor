# 06 物料入画与图层定位验收

两端沿用公开 `EditorShell` / `ReactEditorShell`，以真实 store/controller 导出的文档、选择和历史作为观察入口。浏览器加载两包构建产物及预编译 `style.css`。

## 交付行为

- 物料按配置名称搜索，忽略首尾空白与大小写；空物料与无匹配结果有独立反馈。Vue locale 和两端 messages override 沿用既有配置契约。
- React 补齐图层搜索、无匹配反馈及唯一选中对象滚入视区；Vue 原有图层搜索保留。两端按现有 zIndex 层序展示，单选和 Shift 切换多选同步真实画布。
- append 保留内置物料，同 type 宿主物料覆盖；replace 仅保留宿主物料。公开壳层回归同时验证名称、真实创建尺寸/落点、命令历史与撤销重做。
- 资源区共用列表、搜索和滚动尺寸。窄窗口资源面板旁保留 3rem 画布空间供鼠标投放；面板折叠不重建画布或文档。375px 不承诺完整触屏创作。
- 缺失物料仍显示对象名称与未知类型，空画布显示无内容提示。preview/display 模式阻止创建和图层编辑选择。

## 真实浏览器证据

`check-browser.py` 用鼠标按下、移动、抬起触发原生 HTML5 拖放，不以脚本 drop 替代创建验收。测试矩形与单行文本，核对世界坐标、对象类型、真实选择、历史命令、撤销重做、折叠回焦及再次入画；另用外部 drop 载荷确认非编辑模式拒绝创建。

两端各覆盖 375、768、1024、1440px，无整页水平溢出或 pageerror。双实例验收确认第二实例创建不影响第一实例文档，深色与强调色保持独立。截图及 `browser-results.json` 位于本目录。

## 复跑

Node >=22.12，Python Playwright 与 Chromium。启动两个 playground 后执行：

```bash
pnpm --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5189
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5190
python3 .scratch/shell-ux/acceptance/06/check-browser.py \
  --vue http://127.0.0.1:5189 --react http://127.0.0.1:5190
```

若端口被占用，按 Vite 输出传入实际端口。`--chrome` 可以指定浏览器。此环境使用已有 `/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu` 作为 `LD_LIBRARY_PATH` 补足 Chromium 运行库，并使用实际启动的 5191/5192 端口。

## 检查与审查

Node 22.23.1 下类型检查、lint（0 errors，13 项 Vue 测试多组件警告）、两包构建、修改文件 Prettier 检查通过。公开壳层与物料面板受影响测试通过。

`pnpm -r --no-bail --workspace-concurrency=1 test` 完整运行后，其他 8 包均通过；React 新增空画布测试发现 3 项 reset API 调用错误，修正后重跑 React 全量为 154 passed、1 failed。结合其他包最终合计 1352 passed、65 skipped，仅剩 1 项既有失败。

全量测试的已知失败仍是 `editor-react-bundle-externalization.test.ts:56`：断言 wrapper 含 `style.css` / `dist` 字面量，但 wrapper 在本票之前已委托共享构建器。基准 `85e413f` 中的 wrapper 与当前完全相同，本票未修改此测试或脚本。

审查基准为本次开始时的 `85e413ff609f3dd3fea65b5091e67049fedd12e3`。只提交本票代码、测试、工单及验收记录；保留用户已有 `CONTEXT.md` 和其他规格/ADR 修改。双轴审查结果见 [review.md](./review.md)。

页签实现沿用 [Radix Tabs](https://www.radix-ui.com/primitives/docs/components/tabs) 与 [Reka Tabs](https://reka-ui.com/docs/components/tabs) 的官方契约。
