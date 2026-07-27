# `utils` 通用工具

本目录保存不拥有状态、可被多个领域复用的叶子工具：

- `editorDocumentCodec.ts`：去除 BOM/空白、解析 JSON、严格解码并规范化 `EditorDocument`，以 result union 返回错误。
- `nodeTypes.ts`：单行/多行文本类型判断和单行换行规范化。
- `render.ts`：内置节点类型的 fallback render type、物料依赖判断、保持宽高比策略和最小节点尺寸。
- `dom.ts`：识别 input、textarea、select 和 contenteditable，避免舞台快捷键拦截文本输入。

工具应保持无副作用，避免反向依赖 `headless` 或具体 Stage 子系统。若逻辑只服务于单一领域，
优先放在该领域目录，而不是继续扩充通用工具。
