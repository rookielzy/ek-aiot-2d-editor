# 07: Agent 能看到底图但不能修改

**What to build:** Agent 能知道画布上是否有底图及其尺寸，但工具目录不提供任何修改底图的能力，现有画布设置工具也不会误改或丢掉底图。

**Blocked by:** 01 — schema v3 与画布底图命令

**Status:** resolved

- [x] 工作区摘要和 `canvas.get_settings` 的结果中包含底图信息：有没有底图、世界尺寸、页码、是否可见。不包含 `src`，因为它可能是很大的 dataURL 或敏感地址。
- [x] Agent 工具目录不新增导入、替换、移除底图或修改底图属性的工具；`canvas.update_settings` 的参数里不能出现 `underlay`。
- [x] Agent 通过 `canvas.update_settings` 修改画布尺寸、背景色、网格等设置时，`underlay` 保持不变；修改画布尺寸不会拉伸底图。
- [x] 如果现有的视觉快照能力是从画布截图，结果要包含底图；本票不新增视觉快照能力。
- [x] Vue 和 React 两套工具端口的行为一致（ADR-0064）。
- [x] 测试覆盖：摘要和设置结果中的底图字段，`src` 不泄露，更新设置后底图保留，工具目录中没有底图写工具。

## 共同约束

依据规格 [spec.md](../spec.md)、ADR-0016、ADR-0041、ADR-0064。完成时运行受影响的测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成 Agent 底图只读感知实现、双壳层共享契约测试与全仓验证：

- `packages/agent-protocol`：
  - 新增严格关闭（`additionalProperties: false`）的 `canvasUnderlaySummarySchema` / `CanvasUnderlaySummary`（仅含 `kind: "pdf"`、`width`、`height`、`page`、`visible`，从协议边界拒绝 `src` 等未声明字段），并在 `workspace.get_summary` 与 `canvas.get_settings` 结果数据中支持可空 `underlay`（无底图返回 `null`）。
  - 在 `canvas.get_settings` 的 `fields` 枚举中新增 `"underlay"`；不新增任何底图写工具，`canvas.update_settings` 保持禁止 `underlay` 参数。
- `packages/editor-agent`：
  - 在 `tool-port.ts` 新增 `EditorToolCanvasUnderlay` 与 `createEditorToolCanvasSettingsObservation`，对画布底图执行白名单脱敏投影；在 `editor-tool-executor.ts` 中通过显式字段投影把底图元数据输出到 `workspace.get_summary`（含摘要文本）与 `canvas.get_settings`（含默认字段与显式 `fields: ["underlay"]`），避免任何 `src` 泄露。
- `packages/editor` 与 `packages/editor-react`（ADR-0064）：
  - `createVueEditorToolPort` 与 `createReactEditorToolPort` 统一经由 `createEditorToolCanvasSettingsObservation(document.canvas)` 暴露画布快照；在共享契约测试 `defineEditorToolPortContract` 中验证无底图/有底图观测、隐藏底图、`src` 不泄露、`canvas.update_settings` 修改画布尺寸/背景色/网格/吸附及批次撤销后底图原样保留且不被拉伸、以及传入 `underlay` 时被协议校验拒绝。
- `apps/agent-server`：
  - `model-context.ts` 在 `WorkspaceSummaryContext` 中保留有界、脱敏的 `underlay` 字段（过滤任何意外 `src`）；在 `model-context.test.ts` 与 `deepseek-model.test.ts` 中验证模型上下文投影与 DeepSeek 工具目录/校验边界。
- 视觉快照核对：当前仓库尚无已实现的 Agent 视觉快照工具（ADR-0046），按本票约束未新增视觉快照能力。
- 全仓验证：`agent-protocol` / `editor-agent` / `editor` / `editor-react` 构建通过；`pnpm typecheck` 11/11 通过；`pnpm lint` 0 errors；`pnpm format:check` 通过；串行全仓测试 `pnpm -r --workspace-concurrency=1 test` 11/11 项目全部通过（`agent-protocol` 185/185、`agent-server` 87 passed / 2 external-env files skipped、`editor-agent` 42/42、`editor-core` 837/837、`editor` 249/249、`editor-pdf` 10/10、`editor-react` 218/218、`playground` 17/17、`react-playground` 13/13、`http-dataset-server` 3/3）。

2026-12-07：已按双轴 code-review 意见完成清理并回归验证：
- 在 `packages/agent-protocol/src/validation.ts` 中基于 `canvasUnderlaySummarySchema` 编译 Ajv 校验器，导出 `parseCanvasUnderlaySummary` 与 `projectCanvasUnderlaySummary`，移除 `apps/agent-server/src/model-context.ts` 中的手写字段校验（遵守 `GLOSSARY.md` 原生 JSON Schema 唯一事实源约束）；
- 在 `packages/editor-agent/src/tool-port.ts` 中将 `EditorToolCanvasUnderlay` 别名为 `CanvasUnderlaySummary` 并抽取 `createEditorToolCanvasUnderlayObservation`，在 `tool-port.ts` 与 `editor-tool-executor.ts` 中复用同一 5 字段白名单投影；
- 在 `packages/editor-agent/src/__tests__/contracts/editor-tool-port-contract.ts` 中抽取 `createContractCanvasUnderlay` 供 Vue 与 React 契约测试复用。
- 回归验证：`agent-protocol` / `editor-agent` / `editor` / `editor-react` 构建与单测、`apps/agent-server` 单测、`pnpm typecheck`（11/11）、`pnpm lint`（0 errors）与 `pnpm format:check` 全部通过。
