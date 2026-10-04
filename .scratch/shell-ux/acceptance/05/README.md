# Issue 05 验收

使用两端 `shell-acceptance.html?runtime`，入口导入发布包的 `dist/index.js` 和 `style.css`，画布为真实 Konva stage。验收脚本启动临时本地 HTTP 服务，所有请求使用浏览器 fetch。

## 复跑

先构建两端包，分别启动 Vue 与 React playground（默认验收地址为 5189、5190）。Python 环境需要 Playwright 与 Chromium。

```bash
pnpm --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
python3 .scratch/shell-ux/acceptance/05/check-browser.py \
  --vue http://127.0.0.1:5189 --react http://127.0.0.1:5190
```

可通过 `--chrome` 指定 Chromium 可执行文件。脚本默认使用 Playwright 管理的浏览器。

## 行为证据

- 两端缺变量时显示 request 错误；变量只存在于会话，文档不变。
- POST、URL/body 模板、Header 与 required keys 经过 core 请求构造；结果展示映射值及原始响应。
- HTTP 503、非法响应与超时显示错误；清除与关闭后的晚到请求不恢复结果。
- 检查 375、768、1024、1440 宽度，抽屉可滚动且键盘焦点留在抽屉内；关闭回到触发按钮。
- 运行画布显示 `value: 24 °C` 与 `host: 7 °C`，证明数据源覆盖同名宿主 key，并保留其他宿主 key。
- `browser-results.json` 与两端 success/timeout/runtime 截图记录最终验收结果，无浏览器异常。

## 独立审查

规范轴初审 3 项：浏览器路径与跟踪状态已修复；共享请求会话核心的建议作为后续维护方向保留。本票沿用两端现有响应式适配器，core 继续负责请求构造、映射、冲突及轮询，避免扩大到会话模块重构。

规格轴初审 1 项：补充 1024px 后已通过浏览器复验。未发现范围扩张或实现错误。

## 检查结果

Node 22.14.0 下 `pnpm typecheck`、`pnpm lint`、修改文件 Prettier 检查及两端包构建通过；lint 有 10 项已有 Vue 测试警告。

`pnpm -r --no-bail --workspace-concurrency=1 test` 完整执行：1342 passed、65 skipped、1 failed。唯一失败是既有 `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts:56`：它检查 wrapper 脚本中的 `style.css` 字面量，但该 wrapper 在实施前已委托共享构建脚本；本票未修改相关文件。两端壳层及所有新增回归通过。此前并行全量运行中的两项 5 秒超时在串行复跑中消失。

实现审查基准为本次开始时的 `1c9175f`，审查范围为本票暂存变更；未包含用户已有的 CONTEXT.md 或其他未跟踪规格文件。
