# 03: `@ek-aiot/2d-editor-pdf` 渲染包

**What to build:** 新建可选发布包 `packages/editor-pdf`，用 `pdfjs-dist` 实现 02 定义的底图渲染端口。宿主显式传入 worker 地址来创建适配器，然后交给编辑器使用。

**Blocked by:** 02 — 底图渲染端口与画布显示

**Status:** ready-for-agent

- [ ] 新包发布名为 `@ek-aiot/2d-editor-pdf`，只发布 ESM，版本跟随 workspace；`pdfjs-dist` 作为它的依赖，并在打包时 external。`editor-core`、`editor`、`editor-react` 都不依赖 `pdfjs-dist`。
- [ ] 公开工厂函数，例如 `createPdfUnderlayRenderer({ workerSrc })`，返回符合端口契约的适配器。没有传 `workerSrc` 时抛出明确的错误，不去猜测路径。
- [ ] 页面尺寸按 PDF 阅读器的语义计算：应用 `/Rotate`，以 CropBox 为可见范围。
- [ ] 失败分为四类并分别报告：有密码保护、文件损坏、不是 PDF、加载失败（网络错误、CORS、404 等）。
- [ ] 按缩放和区域渲染时铺白底，支持中途取消；取消后不再写入目标 canvas。按 PDF 默认的可见状态渲染图层，不提供图层开关。
- [ ] 释放资源后，文档和 worker 资源都被回收，重复释放是安全的。
- [ ] 用小型 PDF 测试样本覆盖：单页、多页、`/Rotate 90`、CropBox 与 MediaBox 不同、有密码、已损坏、不是 PDF。
- [ ] 补充包内 README，写明接入方式、worker 配置示例（Vite），以及与编辑器的组合方式。
- [ ] 加入 `pnpm -r build`、`pnpm typecheck` 和 lint 的范围，并补充打包 external 测试，风格与 `editor-bundle-externalization.test.ts` 一致。

## 共同约束

依据规格 [spec.md](../spec.md) 和 ADR-0073、ADR-0074。完成时运行该包的测试和构建，以及 `pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。
