# 02 验收记录

本票通过 Vue / React 公开壳层挂载真实文档，使用两包构建后的 JS 与 style.css。
宿主没有扫描编辑器源码、导入 Tailwind 或替换真实 CanvasHost。

## 验证结果

- 全量 `VITEST_MAX_WORKERS=3 pnpm test`：150 个测试文件通过，1321 个测试通过；既有服务集成测试 2 文件、65 测试按配置跳过。
- 审查修正后公共壳层、物料页签受影响测试：两端共 14 测试通过。
- `pnpm typecheck`、`pnpm lint`、两包 build、全部修改文件 Prettier 检查通过。lint 有既有测试文件的 7 条警告，无错误。
- 全仓 `pnpm format:check` 仍报告 `.agents/skills/` 下 17 个既有文档格式问题，本次没有修改这些文件。
- `check-browser.py`：两端真实 Konva 点击选择、放大/重置/适配世界、侧栏折叠保持缩放、网格草稿提交及撤销、Tooltip 键盘触达通过。
- 375、768、1024、1440 宽度无整页横向溢出；窄窗口能重开资源/属性区，关闭面板后焦点返回对应导航按钮。
- light/dark/system 切换与双实例强调色独立，壳层状态不进入文档，宿主控件样式保持一致；preview/display 可用。

## 复现

使用 Node >=22.12，先执行：

```sh
pnpm --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5187
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5188
```

在装有 Python Playwright 和 Chromium 的环境运行（浏览器路径使用本机实际路径）：

```sh
python3 .scratch/shell-ux/acceptance/02/check-browser.py \
  --vue http://127.0.0.1:5187 --react http://127.0.0.1:5188 \
  --chrome /path/to/chrome
```

页面为 `/shell-acceptance.html`，支持 `?multiple`、`?mode=preview`、`?mode=display`。
结果与截图由脚本写入本目录。

## 截图

| 场景              | Vue                        | React                          |
| ----------------- | -------------------------- | ------------------------------ |
| A 布局 / 真实选择 | [Vue](vue-A.png)           | [React](react-A.png)           |
| 深色              | [Vue](vue-dark.png)        | [React](react-dark.png)        |
| 折叠              | [Vue](vue-collapsed.png)   | [React](react-collapsed.png)   |
| 375 窄窗口        | [Vue](vue-375.png)         | [React](react-375.png)         |
| 768               | [Vue](vue-768.png)         | [React](react-768.png)         |
| 1024              | [Vue](vue-1024.png)        | [React](react-1024.png)        |
| 1440              | [Vue](vue-1440.png)        | [React](react-1440.png)        |
| 双实例            | [Vue](vue-multiple.png)    | [React](react-multiple.png)    |
| preview           | [Vue](vue-preview-375.png) | [React](react-preview-375.png) |
| display           | [Vue](vue-display-375.png) | [React](react-display-375.png) |

[结构化浏览器结果](browser-results.json) · [双轴审查](review.md)
