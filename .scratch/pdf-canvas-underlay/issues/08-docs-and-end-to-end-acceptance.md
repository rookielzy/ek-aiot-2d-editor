# 08: 接入文档与端到端验收

**What to build:** 补齐面向宿主的接入文档，并用真实的 CAD 平面图 PDF，在 Vue 和 React 两个壳层中走一遍完整的用户链路，作为整个功能的验收。

**Blocked by:** 04 — 在壳层中导入和管理底图；05 — 随缩放的高清重渲染；06 — 导出 PNG 包含底图；07 — Agent 能看到底图但不能修改

**Status:** ready-for-agent

- [ ] `docs/integration.md` 和 `docs/integration-react.md` 补充说明：
  - 安装并创建 `@ek-aiot/2d-editor-pdf` 适配器、配置 worker；
  - 接入 `uploadUnderlay` 和 `resolveUnderlaySrc`；
  - 不接入时的 dataURL 退回策略及其代价；
  - schema v3 对旧版编辑器的影响。
- [ ] `docs/README.md` 加入底图相关文档的入口；需要时在 `docs/faq.md` 补充常见问题，例如 worker 加载失败、CORS、文档变大。
- [ ] 准备至少两份真实的 CAD 导出 PDF 作为验收样本：一份 A3 横向、一份 A0 或更大并带旋转。验收并记录以下内容：
  - 画布尺寸和宽高比正确；
  - 0.1–5 倍缩放下清晰；
  - 放置、框选、平移设备不受底图影响；
  - 替换成尺寸不同的图纸后有越界提示；
  - 撤销和重做正确；
  - display 模式下显示正确；
  - 导出 PNG 包含清晰的底图；
  - 底图地址失效时显示占位，替换后恢复；
  - Agent 摘要中包含底图信息。
- [ ] 以上验收在 Vue 和 React 两个 playground 中各做一遍；记录写到 `.scratch/pdf-canvas-underlay/validation/`，并附截图。
- [ ] 全仓 `pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check` 和测试都通过；既有失败与本功能引入的回归分开记录。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0072 至 ADR-0076。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。
