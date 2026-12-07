# 07: Agent 能看到底图但不能修改

**What to build:** Agent 能知道画布上是否有底图及其尺寸，但工具目录不提供任何修改底图的能力，现有画布设置工具也不会误改或丢掉底图。

**Blocked by:** 01 — schema v3 与画布底图命令

**Status:** ready-for-agent

- [ ] 工作区摘要和 `canvas.get_settings` 的结果中包含底图信息：有没有底图、世界尺寸、页码、是否可见。不包含 `src`，因为它可能是很大的 dataURL 或敏感地址。
- [ ] Agent 工具目录不新增导入、替换、移除底图或修改底图属性的工具；`canvas.update_settings` 的参数里不能出现 `underlay`。
- [ ] Agent 通过 `canvas.update_settings` 修改画布尺寸、背景色、网格等设置时，`underlay` 保持不变；修改画布尺寸不会拉伸底图。
- [ ] 如果现有的视觉快照能力是从画布截图，结果要包含底图；本票不新增视觉快照能力。
- [ ] Vue 和 React 两套工具端口的行为一致（ADR-0064）。
- [ ] 测试覆盖：摘要和设置结果中的底图字段，`src` 不泄露，更新设置后底图保留，工具目录中没有底图写工具。

## 共同约束

依据规格 [spec.md](../spec.md)、ADR-0016、ADR-0041、ADR-0064。完成时运行受影响的测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。
