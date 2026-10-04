# 04 数据源配置抽屉验收

Vue `EditorShell` 与 `ReactEditorShell` 采用一致的数据源列表、请求/映射分组和操作路径。配置通过已有数据源命令写入文档与历史；选择、草稿、主题及请求测试状态留在壳层。

## 交付

- 列表使用独立的原生选择按钮与启停控件，提供可访问名称和 `aria-pressed`，排序边界禁用；删除后选择下一项，否则上一项，空列表明确呈现。
- Query / Headers 字段具有稳定可访问标签，两端新增条目采用相同的唯一默认 key；请求、方法、JSON body、required keys、间隔/超时、映射模式及路径接入真实配置。
- 鼠标离散操作在 blur 之前取消脏草稿；字段 blur / Enter 提交、Escape 取消，JSON body 使用 Shift+Enter 换行。切换、关闭、撤销、文档替换、权限变化和卸载取消失效草稿。
- 修复 Vue 取消草稿后使用旧对象导致离散更新丢失的问题；空名称和非法数字恢复 canonical。移除无 token 的迟到 blur 提交。
- 修复核心数据源校验结果将缺省 bodyJson 写为 undefined 导致 GET 更新命令被拒绝的问题，保持可选字段及文档 schema 不变。
- 两端浅深主题、窄窗口列表与配置区分别滚动，字段/操作焦点可见；既有 Reka / Radix Sheet、快捷键仲裁和请求测试入口继续使用。

## 验证

- 公开壳层测试覆盖真实文档全部配置字段、复制/排序/删除及选择回退、Enter 单次历史项、启停、撤销重做、取消/非法值、目标切换、关闭、文档替换、编辑/预览/显示模式和 canvas-only 布局、卸载后的晚到 blur。
- 最终受影响测试：Vue 5 文件 21 测试、React 5 文件 19 测试通过，包含草稿、抽屉隔离及运行请求/轮询回归。
- 全仓测试完成：149 文件通过、1 文件失败、2 文件跳过；1330 测试通过、1 失败、65 跳过。HTTP 数据源服务的 3 个 Node 测试通过。
- 唯一失败为 03 票已记录的 `editor-react-bundle-externalization.test.ts:56`，旧断言要求包内构建脚本文本包含 style.css/dist，当前基线脚本已经委托共享构建脚本；本票未修改该脚本或断言。
- `pnpm typecheck`、两端构建通过；lint 无错误，10 条 Vue 测试 fixture 的单文件多组件警告（基线 9 条，本票新增 1 条）。修改文件格式单独校验；全仓仍保留 `.agents/skills/` 下 17 个既有格式问题。
- Chromium 使用构建产物与预编译 style.css、真实 Konva，两框架各覆盖浅深主题及 375/768/1024/1440 宽度。校验实际鼠标 focus/blur 顺序、焦点圈定/回焦、无横向溢出、滚动可达、真实文档与历史结果；显式关闭、Escape 及点击遮罩关闭均丢弃失效草稿。
- 浏览器请求测试访问脚本启动的真实本地 HTTP 服务，断言 query/header/JSON body 与服务返回映射；没有浏览器 pageerror。结构化结果见 [browser-results.json](browser-results.json)。

## 复现

```sh
pnpm --filter @ek-aiot/2d-editor-core build
pnpm --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5189
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5190
```

```sh
LD_LIBRARY_PATH=/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu \
  python3 .scratch/shell-ux/acceptance/04/check-browser.py
```

Python 需已有 Playwright；Chromium 路径可通过 `--chrome` 指定。脚本启动并关闭本地 HTTP 服务，退出时生成结果及两端各主题/宽度截图。

## 截图

| 场景     | Vue                        | React                        |
| -------- | -------------------------- | ---------------------------- |
| 浅色桌面 | [1440](vue-light-1440.png) | [1440](react-light-1440.png) |
| 深色桌面 | [1440](vue-dark-1440.png)  | [1440](react-dark-1440.png)  |
| 窄窗口   | [375](vue-light-375.png)   | [375](react-light-375.png)   |

其他宽度与主题截图保存在本目录。

## 审查

[双轴 code-review](review.md)：Standards 0 项；Spec 初次报告 0 项，主代理补验发现 1 项遮罩关闭草稿缺陷，已修复。真实鼠标回归验证脏名称不进入文档，最终无未解决发现。
