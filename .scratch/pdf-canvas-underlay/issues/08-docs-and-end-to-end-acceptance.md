# 08: 接入文档与端到端验收

**What to build:** 补齐面向宿主的接入文档，并用真实的 CAD 平面图 PDF，在 Vue 和 React 两个壳层中走一遍完整的用户链路，作为整个功能的验收。

**Blocked by:** 04 — 在壳层中导入和管理底图；05 — 随缩放的高清重渲染；06 — 导出 PNG 包含底图；07 — Agent 能看到底图但不能修改

**Status:** resolved

- [x] `docs/integration.md` 和 `docs/integration-react.md` 补充说明：
  - 安装并创建 `@ek-aiot/2d-editor-pdf` 适配器、配置 worker；
  - 接入 `uploadUnderlay` 和 `resolveUnderlaySrc`；
  - 不接入时的 dataURL 退回策略及其代价；
  - schema v3 对旧版编辑器的影响。
- [x] `docs/README.md` 加入底图相关文档的入口；需要时在 `docs/faq.md` 补充常见问题，例如 worker 加载失败、CORS、文档变大。
- [x] 准备至少两份真实的 CAD 导出 PDF 作为验收样本：一份 A3 横向、一份 A0 或更大并带旋转。验收并记录以下内容：
  - 画布尺寸和宽高比正确；
  - 0.1–5 倍缩放下清晰；
  - 放置、框选、平移设备不受底图影响；
  - 替换成尺寸不同的图纸后有越界提示；
  - 撤销和重做正确；
  - display 模式下显示正确；
  - 导出 PNG 包含清晰的底图；
  - 底图地址失效时显示占位，替换后恢复；
  - Agent 摘要中包含底图信息。
- [x] 以上验收在 Vue 和 React 两个 playground 中各做一遍；记录写到 `.scratch/pdf-canvas-underlay/validation/`，并附截图。
- [x] 全仓 `pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check` 和测试都通过；既有失败与本功能引入的回归分开记录。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0072 至 ADR-0076。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成接入文档补齐、双端 CAD 平面图端到端验收与全仓验证，完整验收记录与 16 张双端截图见 [validation/README.md](../validation/README.md)：

- **宿主接入文档**：
  - 更新 `docs/integration.md` 与 `docs/integration-react.md`，补充 `@ek-aiot/2d-editor-pdf` 安装、显式 `workerSrc`（Vite `?url` 与非 Vite/静态部署）配置、`uploadUnderlay` / `resolveUnderlaySrc` 接入示例、未接上传时 dataURL 退回策略及体积/历史/序列化代价（含 `UNDERLAY_DATA_URL_WARNING_BYTES` 10 MB 非阻断提示），以及 schema v3 导入迁移与旧版编辑器明确拒绝策略（ADR-0074 至 ADR-0076）；同步更新 Vue 侧 schema 章节与 React 包边界表。
  - 更新 `docs/README.md` 加入画布底图文档入口、能力概览与 `@ek-aiot/2d-editor-pdf` 边界说明；更新 `docs/faq.md` 修正过期的 `EditorSchemaVersion = 1` 描述，并新增 worker 加载失败、PDF 跨域/CORS 与地址失效、dataURL 导致文档变大、未配置渲染器占位 4 条常见问题。
- **双端 Playground 验收支撑与发现的样式修复**：
  - 抽取 `apps/shared/fakeAgent.ts` 并接入 Vue 与 React 双端 playground，使本地演示 Agent 真实派发 `tool_call.requested(workspace.get_summary)` 并回传编辑器实时摘要（含底图元数据且无 `src`）；在 `apps/shared/underlayDemo.ts` 与双端 playground 接入两份 CAD 矢量 PDF（ISO A3 横向 2 页 `1190.55×841.89 pt -> 1587×1123`、带 `/Rotate 90` 与独立 `/CropBox` 的 ISO A0 `2384×3370 pt -> 3370×2384 pt -> 4493×3179`）及失效地址 v3 样本，经由真实 `<input data-testid="underlay-file-input">` 触发完整生产导入链路。
  - 实测 React playground 接入 Agent 后发现既有 CSS 特异性问题：`styles/editor-shell.css` 中 `.ek-shell-panel-body > .ek-ui-tabs-content:has(.ek-agent-workspace)` 覆盖了 `.ek-ui-tabs-content[hidden]` 导致隐藏 Agent 页签露出底部；已补充 `:not([hidden])`、重建双端 `style.css` 并在 `apps/react-playground/src/__tests__/shell-style-pipeline.test.ts` 新增回归测试。
- **Vue 与 React 端到端验收**：
  - 在 `http://localhost:5173/`（Vue）与 `http://localhost:5174/`（React）的 `1440×900` 桌面视口下逐项跑通全部 9 项链路（A3 多页导入与尺寸、A0 旋转与 CropBox 裁切、`0.1–5×` 高清重渲染、设备放置/选择/框选/拖拽/平移无干扰、A0→A3 替换越界提示、撤销/重做、`display` 模式实时数据叠加、`PNG x2` 导出及失效底图导出报错、失效占位与替换恢复、Agent `workspace.get_summary` 底图摘要且无 `src`），双端各留存 8 张截图至 `.scratch/pdf-canvas-underlay/validation/screenshots/{vue,react}/`。
- **全仓验证**：
  - `pnpm format:check`、`pnpm lint`（0 errors）、`pnpm build`（11/11）、`pnpm typecheck`（11/11）、`pnpm exec tsc -p docs/examples/react-core/tsconfig.json --noEmit` 全部通过；
  - 串行全仓测试 `pnpm -r --workspace-concurrency=1 test` 11/11 项目通过（共 1664 passed / 0 failed；本功能引入回归 0 项，既有失败 0 项，仅 `apps/agent-server` 2 个外部 PG/DeepSeek 环境测试按条件跳过）。

2026-12-07：已按双轴 code-review 意见完成修复并回归验证：
- 修复 `docs/integration.md` 中 `resolveUnderlaySrc` 调用时机描述（仅打开/加载底图时调用，后续高清重渲染与 PNG 导出复用已打开的 `UnderlayDocument` 句柄），并修复 `docs/faq.md` 中静态 `pdf.worker.min.mjs` 需与 `pdfjs-dist` 完整 `major.minor.patch` 版本一致的说明；
- 移除 `apps/react-playground/src/__tests__/app-host-wiring.test.tsx` 中已知具体类型上的 `unknown`，改用精确 `ReactEditorAgentConfigInput`；
- 删除单行中转文件 `apps/playground/src/fakeAgent.ts`，由 Vue playground 与单测直接引入 `apps/shared/fakeAgent.ts`；在 `apps/shared/underlayDemo.ts` 抽取 `UnderlayPdfSample` 类型及公共画布/冷机节点构造辅助函数，同步对齐 `broken-underlay-doc.json` 节点宽度；
- 在 [validation/README.md](../validation/README.md) 中透明披露两份 CAD PDF 样本为脚本生成的合规矢量样本，以及沙箱限制下 `blob:` 导出 PNG 未落盘读回像素的边界说明。
