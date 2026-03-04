# FAQ

## 1) 导出 PNG 失败：跨域资源 / tainted canvas / SecurityError

现象：

- 报错包含 `SecurityError`、`tainted`、`cross origin` 等

原因：

- 画布中使用了跨域图片资源；浏览器会把 canvas 标记为 tainted，禁止导出像素数据

解决：

- 确保图片资源同源，或为图片服务器配置 CORS（例如返回 `Access-Control-Allow-Origin`）
- 若你无法控制图片源：只能替换为可 CORS 的资源或走同源代理

代码落点：

- 图片加载：`packages/editor/src/canvas/stage/imageCache.ts`（`crossOrigin="anonymous"`）
- 导出处理：`packages/editor/src/canvas/stage/exportPng.ts`

## 2) 编辑器“没有样式 / 很丑 / 布局不对”

原因：

- 编辑器 UI 使用 Tailwind class；本包不产出 CSS

解决：

- 让你的 Tailwind 扫描编辑器组件并生成样式（见 `docs/integration.md`）

## 3) 导入 JSON 失败：Unsupported schemaVersion / Missing field / Out of range

原因：

- `parseEditorDocumentJson()` 强校验 Schema 与字段范围

排查：

- 看错误信息里的 path（例如 `nodes[3].visual.width`）
- 确认 `schemaVersion` 与当前实现一致（`EditorSchemaVersion = 1`）

代码落点：`packages/editor/src/utils/editorDocumentCodec.ts`

## 4) `Ignored build scripts: esbuild`

原因：

- pnpm 安全策略导致 build scripts 未执行

解决：

```bash
pnpm approve-builds
```

## 5) 编辑文本时被打断

现状：

- 节点更新会触发 stage 全量重建；文本 overlay 会被 finish

相关落点：

- `packages/editor/src/canvas/CanvasHost.vue`（deep watch → `setNodes`）
- `packages/editor/src/canvas/createStage.ts`（`setNodes()` 会 `textEditOverlay.finish({ commit: false })`）
