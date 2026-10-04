# 10 管道与拓扑属性验收

补齐 React 公开控制器 `promoteVisualConnection` 与属性区升级入口。两端均由用户显式选择源/目标对象和稳定端口 ID，使用既有分类器过滤可用端口，并通过 core promotion 命令原子替换视觉管道；成功后选中连接路径，可一次撤销恢复原管道。复用现有拓扑模型及命令，不依赖坐标或名称推断端口。

两端连接路径属性区显示重路由失败诊断，保留失败前文档与历史；选择另一条路径后不残留旧诊断。端口及升级下拉框、速度字段补齐可访问名称。Vue 管道颜色/线宽改为使用既有外观命令，修复原几何变换命令忽略外观字段的问题；空线宽取消草稿，保留既有值。

测试沿用规格已确认的公开 `EditorShell` / `ReactEditorShell` 边界。TDD 先复现 React 缺失升级入口、两端重路由诊断缺失与 Vue 管道外观提交无效。公共壳层测试观察端口稳定 ID、历史不可用值、显式端点、路径模式、失败原子性及单次撤销；现有端口与核心命令测试覆盖占用约束、全部管道几何/流向字段和端口生命周期。

浏览器脚本通过两端已构建的发布包及 `style.css` 挂载真实壳层，在 375、768、1024、1440 宽度和浅/深色主题下验证：

- 关闭侧面板后在真实对象范围内点击放置端口，确认前不写文档，命名、角色、介质、相对位置、方向、删除/撤销保持稳定 ID。
- 管道颜色、线宽、虚线、圆角、双端箭头写入文档并影响真实 Konva 图元；方向绑定、正反值与速度配置驱动动画反转及速度归零。
- 显式端点升级，未选齐时禁用；输入焦点 Delete 不删除画布对象；成功后仅展示适用的连接路径属性。
- 路由模式变更与重新布线，撤销/重做保留正确连接事实；占用端口禁用语义修改和删除。
- 障碍中的途经点导致清晰失败诊断，原路径和历史不变；预览只读，页面无横向溢出，pageerror 为零。

复跑：

```bash
pnpm --filter @ek-aiot/2d-editor-core --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5191
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5192
LD_LIBRARY_PATH=/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu python3 .scratch/shell-ux/acceptance/10/check-browser.py
pnpm --filter @ek-aiot/2d-editor exec vitest run editor-shell-layout-theme-canvas visual-connection-promotion-panel connection-ports-panel
pnpm --filter @ek-aiot/2d-editor-react exec vitest run editor-shell-layout-theme-canvas panels-behavior
pnpm --filter @ek-aiot/2d-editor-core exec vitest run topology-connection instance-port-workflow.acceptance pipe-commands
```

使用 Node 22.23.3，脚本可通过 `--vue`、`--react`、`--chrome` 覆盖环境路径。未安装新依赖；Context7 无凭证，表单语义参考 [React select 官方文档](https://react.dev/reference/react-dom/components/select)。需求依据为 [issue 10](../../issues/10-pipes-topology-properties.md)、正式规格与 ADR-0069/0070。审查基准为 `e3a12a85355cfb0357567ce9d09c26f31ff6e690`。

## 验证结果

- 受影响两端壳层/面板测试 62 项及 core 测试 50 项通过。
- 仓库类型检查通过；lint 为 0 errors、18 项 Vue 测试多组件 warnings（沿用已有 ResizeObserver 测试模式）。修改文件 Prettier 校验通过。
- core、Vue、React 包构建通过；Vue 外观修复后再次构建通过。
- 全量 `pnpm -r --no-bail --workspace-concurrency=1 test`：1374 passed、65 skipped、1 failed。唯一失败为基准已有 React `editor-react-bundle-externalization.test.ts:56`：断言 wrapper 直接包含 `style.css` / `dist`，但 wrapper 已委托共享构建器。测试和 wrapper 与基准一致，本票未修改。
- 真实浏览器 8 组全部通过、pageerror 为零；截图已人工复核。结果见 [browser-results.json](./browser-results.json)。
- [双轴审查](./review.md)：Standards 0 项、Spec 0 项。保留用户原有 CONTEXT、规格、ADR 与其他资料，仅提交本票文件。
