# 11 工具栏与文档工作流验收

Vue 与 React 使用同一操作路径：顶部切换编辑工具、执行剪贴板与历史命令、打开数据源抽屉；文档菜单提供 JSON 导入与导出，PNG 默认 x2 并可切换 x1/x3。视角操作仍集中在浮动画布工具。菜单使用 Reka / Radix primitives，内容保留在所属壳层 DOM 内以继承主题、样式作用域和活动实例规则。

沿用 core codec、文档替换命令、真实 Stage PNG exporter 和文件名。Vue 的重复导入现在与 React 一致报告成功；两端提供当前工具 aria-pressed、禁用原因和 status/alert IO 反馈，Vue 补齐编辑命令失败反馈。展示模式保留视角与 PNG，编辑/文档入口遵守原有权限边界。

公开壳层测试验证 v1/v2 导入、重复导入、复制粘贴、删除、撤销重做和导出内容，以及导入失败保持当前文档；Vue 新增 PNG 等待/失败反馈、倍率和展示模式测试，React 保留既有 PNG、快捷键及导入取消测试。

## 浏览器复跑

使用 Node >=22.12、Python Playwright 与 Chromium：

```bash
pnpm --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5187
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5188
python3 .scratch/shell-ux/acceptance/11/check-browser.py
```

可通过 `--vue`、`--react`、`--chrome` 覆盖地址与浏览器。此环境使用 `LD_LIBRARY_PATH=/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu` 补足已有 Chromium 运行库。

脚本从两包构建产物挂载公开壳层，通过真实文件选择器导入 v1/v2，执行复制粘贴及撤销重做，捕获下载并核对 JSON 文档内容；非法文件保留文档。验证菜单内 Delete/Ctrl+Z/C/V 不触发画布、Escape 回焦、第二实例深色与强调色、第一实例操作不改变第二实例。display 下真实 Stage PNG x1/x2/x3 检查 PNG 签名、320×240 世界尺寸对应的像素倍率及既有文件名；375/768/1024/1440 检查菜单可见和整页不溢出。

结果与截图保存在本目录。未为此次工具栏改造增加文档 schema 或宿主业务扩展接口。

## 双轴审查

### Standards

首轮无可行动问题。菜单内容留在所属实例 DOM，共享样式及 issue 文件格式符合仓库约定。复核发现 JSON 失败反馈复用 PNG 命名字段，已新增 JSON 专属消息字段，并通过宿主文案覆盖测试验证。

### Spec

首轮发现三项并已修复；复核无明确 Spec 问题：禁用原因仅在 disabled 按钮 title 中、JSON 下载异常缺少反馈、v1 样例未省略 v2 字段。两端增加可聚焦的禁用原因 Tooltip 并屏蔽其画布快捷键；JSON 导出捕获异常并给出 alert；公开壳层复用 core 的旧版视觉管道 fixture，浏览器也覆盖无 topology/runtimeDatasets 字段的旧版管道迁移，不将其升级为拓扑连接。

## 最终验证

Node 22.23.3 下全仓串行测试通过：1383 项通过、65 项依赖外部环境的测试按原配置跳过。全仓 typecheck、lint（0 errors，18 项既有 Vue 测试警告）、修改文件 Prettier 检查及两包构建通过。首次高并发测试曾超时，最终串行运行正常；React 的既有构建契约测试同步改为检查实际共享样式脚本。

两端真实浏览器最终复跑通过，无 pageerror。禁用原因以键盘焦点显示 Tooltip，并通过可访问名称与 aria-describedby 暴露；提示焦点上的 Delete 不触发画布。Reka 的描述节点使用 aria-hidden 的 sr-only tooltip span，因此脚本分别断言实际可见文本及描述关系。
