# 03 验收记录

Vue `EditorShell` 与 `ReactEditorShell` 接入 Reka / Radix 模态 Sheet，保留既有数据源表单、草稿、校验及历史语义。壳层通过既有 hotkeys enabled 谓词接入共享活动实例仲裁，headless 多控制器行为保持原契约。

## 验证结果

- 两端公开壳层通过图层界面选择真实文档对象；断言活动实例 Delete / 撤销、宿主输入框保护、弹层保护、回焦、切换预览再返回编辑、部分实例卸载后重新激活、全部卸载后的文档结果。
- 审查修正后数据源、控制草稿与公开壳层相关测试：12 文件、35 测试通过。
- 全仓 `VITEST_MAX_WORKERS=3 pnpm -r --no-bail test` 已完成：Vitest 149 文件通过、1 文件失败、2 文件按配置跳过；1322 测试通过、1 失败、65 跳过。HTTP 数据源服务另有 3 个 Node 测试通过。
- 唯一失败为已有 `editor-react-bundle-externalization.test.ts:56`：测试要求包内构建脚本文本包含 `style.css/dist`，但基线 `312f100` 中该脚本已经委托共享 `scripts/build-editor-style.mjs`。相关脚本与断言未被本票修改。审查后的 Vue 全包 171 测试通过，React 全包 139 通过、上述同一个失败。
- `pnpm typecheck` 与两端包构建通过。`pnpm lint` 无错误，有测试 fixture 的 9 条 `vue/one-component-per-file` 警告（原有 7 条、新增双实例 fixture 2 条）。修改文件格式检查通过。
- 全仓 `pnpm format:check` 的 `.agents/skills/` 下 17 个既有技能文档格式问题保留；本票修改文件已单独格式化并校验。
- 使用构建产物与各自 `style.css`、真实 Konva，在 Chromium 中检查两份真实文档 Delete / 撤销隔离、宿主 input / textarea / contenteditable 的 Delete / 撤销 / 复制 / 粘贴、页签方向键归属。
- 两端打开抽屉自动进入关闭控件；连续 20 次 Tab 与 20 次 Shift+Tab 保持在弹层内。名称草稿第一次 Escape 取消且保持打开，第二次 Escape 关闭并回到精确触发点；触发点移除时回到所属壳层。
- 两端 Portal / Teleport 抽屉覆盖视口并固定在右侧，分别继承 light / dark 与独立强调色；无浏览器运行错误。人工复查截图后修正了 React 遮罩的 CSS 作用域容器。

## 复现

使用 Node >=22.12：

```sh
pnpm --filter @ek-aiot/2d-editor-core build
pnpm --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5189
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5190
```

在 Python Playwright / Chromium 环境运行：

```sh
LD_LIBRARY_PATH=/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu \
  python3 .scratch/shell-ux/acceptance/03/check-browser.py \
  --vue http://127.0.0.1:5189 --react http://127.0.0.1:5190 \
  --chrome /home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome
```

浏览器路径与动态库路径按实际机器调整。

## 证据

| 弹层主题 | Vue                         | React                         |
| -------- | --------------------------- | ----------------------------- |
| light    | [截图](vue-light-sheet.png) | [截图](react-light-sheet.png) |
| dark     | [截图](vue-dark-sheet.png)  | [截图](react-dark-sheet.png)  |

[结构化浏览器结果](browser-results.json) · [双轴审查及处置](review.md)
