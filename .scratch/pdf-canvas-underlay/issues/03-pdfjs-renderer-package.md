# 03: `@ek-aiot/2d-editor-pdf` 渲染包

**What to build:** 新建可选发布包 `packages/editor-pdf`，用 `pdfjs-dist` 实现 02 定义的底图渲染端口。宿主显式传入 worker 地址来创建适配器，然后交给编辑器使用。

**Blocked by:** 02 — 底图渲染端口与画布显示

**Status:** resolved

- [x] 新包发布名为 `@ek-aiot/2d-editor-pdf`，只发布 ESM，版本跟随 workspace；`pdfjs-dist` 作为它的依赖，并在打包时 external。`editor-core`、`editor`、`editor-react` 都不依赖 `pdfjs-dist`。
- [x] 公开工厂函数，例如 `createPdfUnderlayRenderer({ workerSrc })`，返回符合端口契约的适配器。没有传 `workerSrc` 时抛出明确的错误，不去猜测路径。
- [x] 页面尺寸按 PDF 阅读器的语义计算：应用 `/Rotate`，以 CropBox 为可见范围。
- [x] 失败分为四类并分别报告：有密码保护、文件损坏、不是 PDF、加载失败（网络错误、CORS、404 等）。
- [x] 按缩放和区域渲染时铺白底，支持中途取消；取消后不再写入目标 canvas。按 PDF 默认的可见状态渲染图层，不提供图层开关。
- [x] 释放资源后，文档和 worker 资源都被回收，重复释放是安全的。
- [x] 用小型 PDF 测试样本覆盖：单页、多页、`/Rotate 90`、CropBox 与 MediaBox 不同、有密码、已损坏、不是 PDF。
- [x] 补充包内 README，写明接入方式、worker 配置示例（Vite），以及与编辑器的组合方式。
- [x] 加入 `pnpm -r build`、`pnpm typecheck` 和 lint 的范围，并补充打包 external 测试，风格与 `editor-bundle-externalization.test.ts` 一致。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0073、ADR-0074。完成时运行该包的测试和构建，以及 `pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成实现与全仓验证：

- `packages/editor-pdf`（`@ek-aiot/2d-editor-pdf@0.2.5`，仅 ESM，依赖 `pdfjs-dist` 与 `@ek-aiot/2d-editor-core` 并在 Vite 构建中 external）：
  - 公开导出 `createPdfUnderlayRenderer({ workerSrc })` 与 `CreatePdfUnderlayRendererOptions`；未传或传入空白 `workerSrc` 时抛出明确 `TypeError`，不猜测路径。
  - 实现 `UnderlayRenderer` / `UnderlayDocument` 端口：支持 `Uint8Array`、`ArrayBuffer`（拷贝避免 worker 传输 detach 调用方 buffer）、`data:` URL 与 HTTP(S) URL；页面尺寸按 `/Rotate` + `CropBox`（含 `/UserUnit`）计算；四类结构化错误（`password-required`、`corrupted`、`not-pdf`、`load-failed`）基于 `%PDF-` 魔数头与 PDF.js 异常分类报告。
  - `renderPage` 铺 `#ffffff` 白底，支持 `scale`、旋转后坐标系 `region`（带裁剪）、PDF 默认 OCG 图层可见状态，以及通过 `AbortSignal` 中途取消并通过代理上下文保证取消后不再向目标 canvas 写入；`dispose()` 幂等回收文档与 `PDFWorker` 资源，并取消在途渲染。
  - 补充小型确定性 PDF 样本测试（单页、多页、`/Rotate 90`、CropBox != MediaBox、默认 OCG、有密码、已损坏、不是 PDF、HTTP/CORS 加载失败、取消与释放）与 `editor-pdf-bundle-externalization.test.ts`（同时验证 `editor-core`/`editor`/`editor-react` 不依赖 `pdfjs-dist`），以及包内 `README.md`（接入方式、Vite worker 配置与编辑器组合示例）。
- 全仓验证：`pnpm -r build` 11/11 项目通过；`pnpm typecheck` 11/11 项目通过；`pnpm lint` 0 errors（仅有 18 条既有 `vue/one-component-per-file` 警告）；`pnpm format:check` 全部通过；串行全仓测试 11/11 项目通过（`editor-pdf` 2/10、`editor-core` 75/793、`editor` 34/240、`editor-react` 26/209、`playground` 5/14、`react-playground` 4/13、`editor-agent` 5/41、`agent-protocol` 2/177、`agent-server` 11/85 passed + 2/65 skipped、`http-dataset-server` 3/3）。
