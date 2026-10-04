# 07 画布设置与基础属性编辑验收

两端公开 `EditorShell` / `ReactEditorShell` 交付同一套“画布设置 / 属性”页签。无选择默认显示画布设置；选择改变后切到真实对象或多选属性。用户可在保留选择的同时查看画布设置，编辑文档不会重置页签。页签和面板状态只存在于壳层。

## 实现

- 画布尺寸模式、固定宽高、背景、网格、吸附沿用原字段及命令。Vue 固定尺寸草稿仅在固定模式下启用，空数值输入恢复原值。
- 名称、填充、边框、显隐、透明度、位置、尺寸、比例锁定、角度和层序保留。外观与几何采用紧凑分组；不适用字段隐藏，缺失物料有原警告和可编辑名称，连接路径继续只显示专属面板。
- 修复 Vue 外观面板误用几何命令导致修改无效的问题，改用已有 `setNodesAppearance` / `setNodesVisibility`，并允许既有外观 action 接收 core 已支持的 `strokeWidth`。外观预览不写入文档，提交进入历史。
- 多选保留数量门槛、按未旋转框计算的原语义、匹配尺寸的比例规则和内部层序。两端共用 core 的只读层序可用性查询，边界动作禁用；该查询同样考虑原命令规范化 zIndex 的效果。
- 原生数值和颜色控件继续承载草稿事件，页签和排列按钮复用已有 shadcn / Radix / Reka primitives。Vue 几何草稿在组件卸载时取消，选择或权限变化不会把旧值写给新对象。
- 共用作用域 Tailwind 样式：桌面字段 32px，窄容器 44px；属性内容单独滚动，主题继承所属实例。业务绑定、管道与拓扑专属面板保持原入口，后续票据负责专属迁移。

## 自动化与浏览器

公开壳层回归覆盖名称/外观/几何真实修改、空值校验、草稿取消、选择切换、撤销重做、多选对齐/分布/匹配/显隐/层序及不可执行状态、圆形比例、缺失物料、连接路径分流和预览权限。沿用现有 fixture 与公开 store/controller，不断言内部组件结构或 CSS 类名。React 旧只读回归改用公开 tabpanel 中的控件定位。

`check-browser.py` 加载构建产物及各包 `style.css`，通过真实拖放创建矩形、用户字段编辑和真实 Konva 属性观察文档与画布一致，检查撤销重做、空输入、颜色预览/提交、Escape、页签键盘、长内容滚动、面板折叠恢复和预览禁用。两端各覆盖 375、768、1024、1440px；另验证同页两实例浅/深色与独立强调色、属性编辑隔离。截图和 `browser-results.json` 位于本目录。

复跑（Node >=22.12、Python Playwright 和 Chromium）：

```bash
pnpm --filter @ek-aiot/2d-editor-core --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5189
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5190
python3 .scratch/shell-ux/acceptance/07/check-browser.py
```

脚本接受 `--vue`、`--react`、`--chrome`。当前环境使用 `/tmp/node-v22.23.3-linux-x64/bin` 和 `/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu` 的 Chromium 运行库。

## 检查与审查

审查基准为本票开始时的 `1abe36178ab1d8dd3f7fbcab555b550415031c2f`。仅提交本票代码、测试、工单和验收证据，保留用户已有 CONTEXT、其他规格和 ADR 修改。

双轴审查见 [review.md](./review.md)。两端公共壳层测试共 35 项通过，React 面板回归与两端既有字段生命周期测试也通过。仓库类型检查、lint（0 errors，14 项 Vue 多组件测试警告）、本票支持格式的文件 Prettier 检查、core 与两包构建通过。审查修复后再次执行两端公共壳层测试、Vue 类型检查、修改代码 lint 和两包构建；最终浏览器重跑通过全部 10 组结果（八组宽度及两组双实例主题）。

全量命令 `pnpm -r --no-bail --workspace-concurrency=1 test` 完整运行：1364 passed、65 skipped、1 failed。唯一失败仍是 `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts:56`，要求 wrapper 中出现 `style.css` / `dist` 字面量，但 wrapper 已委托共享构建器。基准 `1abe361` 与当前该测试及 wrapper 完全相同，本票未修改两者。其他 8 包全量通过。

Python 验收脚本通过 `python3 -m py_compile`，截图按像素人工核对；Python 与 PNG 不属于 Prettier 支持格式。

组件路线依据 [shadcn/ui Input](https://ui.shadcn.com/docs/components/radix/input) 和 [shadcn-vue](https://www.shadcn-vue.com/docs/components/input)，其原生输入语义与现有颜色草稿生命周期兼容。
