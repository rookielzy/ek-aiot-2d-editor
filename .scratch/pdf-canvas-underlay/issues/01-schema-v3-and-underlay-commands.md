# 01: schema v3 与画布底图命令

**What to build:** 让画布文档能够保存一张画布底图：canonical schema 升到 v3，`canvas.underlay` 可以校验、导入导出原样保留；在 `editor-core` 中提供"设置或替换底图""移除底图""修改底图属性"三类可撤销命令，其中设置或替换底图会同时把画布改成对应的固定尺寸。本票不涉及渲染和界面。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `EditorSchemaVersion` 升为 `3`；`parseEditorDocumentJson()` 接受 v1、v2、v3，v1 和 v2 迁移为没有 `underlay` 的 canonical v3，导出始终是 v3。
- [x] `CanvasConfig.underlay?` 包含以下字段：`kind: "pdf"`、非空 `src`、从 1 开始的整数 `page`、单位为 pt 的 `pageSize`、世界尺寸 `width/height`（`1..16384`）、`opacity`（`0..1`）、`visible`、可选 `fileName`。字段非法时报错并带路径（例如 `canvas.underlay.opacity`），风格与现有校验一致。
- [x] 提供公开纯函数，把 `pageSize`（pt）换算成底图世界尺寸：乘以 96/72，任一边超过 16384 时等比缩小，宽高比误差不超过取整误差。
- [x] 设置或替换底图是一条命令：写入 `underlay`，同时把 `sizeMode` 设为 `fixed`、`fixedSize` 设为底图世界尺寸。只产生一次 revision 和一条历史记录，撤销时底图和画布尺寸一起还原，重做恢复相同内容。
- [x] 移除底图是一条可撤销命令，不改变画布尺寸；修改 `opacity` 或 `visible` 是可撤销命令，修改其他画布设置不影响 `underlay`。
- [x] 已有节点的世界坐标不随底图设置或替换而改变；命令结果返回超出新画布范围的节点 ID 列表，供壳层提示。
- [x] `underlay` 是纯 JSON，不包含 Konva 实例、Blob 或 ArrayBuffer；复制、粘贴、清空画布等现有文档操作不会意外携带或丢失底图。
- [x] 只读模式和非 edit 模式下，底图命令被现有模式守卫拒绝。
- [x] 同步更新 `docs/schema.md` 中关于版本、`CanvasConfig.underlay` 和校验边界的说明。
- [x] 用 `editor-core` 的公开 API 和 HeadlessEditor 测试覆盖：迁移、校验边界、往返导入导出、命令的撤销和重做、尺寸换算、越界检测。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0072、ADR-0075、ADR-0076。Pinia state 和文档只存可序列化 JSON。完成时运行受影响的测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`；如有既有失败，要和本票引入的回归分开记录。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成实现与全仓验证：

- `packages/editor-core`：canonical `EditorSchemaVersion = 3`，导出 `CanvasUnderlay` / `CanvasUnderlayKind`、`resolveUnderlayWorldSize` 与三条可撤销底图命令，补齐 v1/v2 迁移（含丢弃旧版 `underlay`、保留 v2 拓扑与端口）、校验边界、往返导入导出、撤销重做、越界检测及尺寸换算测试（74 文件 / 776 用例通过）。
- `packages/editor` 与 `packages/editor-react`：通过 `EditorStore` 与 `EditorController` 暴露 `setCanvasUnderlay` / `removeCanvasUnderlay` / `updateCanvasUnderlay` 并 re-export 核心类型/命令/纯函数，在两个壳层实时模式守卫（`context.edit`）接缝验证非 edit 模式拒绝修改与 edit 模式撤销重做，并适配受 v3 影响的下游测试与 playground 夹具（Vue 34/240、React 26/209、playground 5/14、react-playground 4/13、agent-protocol 2/177、editor-agent 5/41 全部通过）。
- `pnpm typecheck`：10/10 workspace 项目全部通过；`pnpm lint`：0 errors（仅有 18 条既有 `vue/one-component-per-file` 警告）。
- `prettier --check`：本票触及的全部源码、测试与文档文件均通过；全仓 `pnpm format:check` 仅剩 20 个既有未触及文件告警（17 个 `.agents/skills/` markdown 与 3 个 `.scratch/binding-selection/` / `.scratch/shell-ux/` 文件）。
