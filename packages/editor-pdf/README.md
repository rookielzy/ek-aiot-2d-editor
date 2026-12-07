# `@ek-aiot/2d-editor-pdf`

`@ek-aiot/2d-editor-pdf` 是 2D 编辑器的可选 PDF 画布底图渲染包（仅 ESM），基于 `pdfjs-dist` 实现 `@ek-aiot/2d-editor-core` 定义的 `UnderlayRenderer` 端口（ADR-0074）。

不需要 PDF 底图能力的宿主无需安装本包；`@ek-aiot/2d-editor-core`、`@ek-aiot/2d-editor` 与 `@ek-aiot/2d-editor-react` 均不依赖 `pdfjs-dist`。

## 安装

```bash
pnpm add @ek-aiot/2d-editor-pdf @ek-aiot/2d-editor-core
```

`pdfjs-dist` 是 `@ek-aiot/2d-editor-pdf` 的运行时依赖，在库构建时保持 external，不会被打进 `@ek-aiot/2d-editor-pdf` 的产物中。

## Worker 配置（Vite）

宿主创建适配器时必须显式传入 `workerSrc`（字符串或 `URL`）。本包不会猜测 worker 路径；未传或传入空白值时将立即抛出 `TypeError`。

在 Vite 项目中，推荐使用 `?url` 资源导入把 PDF.js worker 作为独立静态资源交给 Vite 打包和哈希命名：

```ts
import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";

export const underlayRenderer = createPdfUnderlayRenderer({
  workerSrc: pdfWorkerSrc,
});
```

也可以传入 `URL` 实例或自行托管的静态资源地址：

```ts
const underlayRenderer = createPdfUnderlayRenderer({
  workerSrc: new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url),
});
```

> 说明：本包默认使用 `pdfjs-dist/legacy/build/pdf.mjs` 以兼顾 Node 22 与更广泛的浏览器版本。若宿主只面向最新常青浏览器，也可搭配 `pdfjs-dist/build/pdf.worker.min.mjs?url`。

## 与编辑器组合使用

### 与 `@ek-aiot/2d-editor-core` 组合

把创建的 `underlayRenderer` 传给 `createStage`，并在需要签名地址或鉴权请求时同时传入 `resolveUnderlaySrc`：

```ts
import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import {
  createHeadlessEditor,
  createSetCanvasUnderlayCommand,
  createStage,
  resolveUnderlayWorldSize,
} from "@ek-aiot/2d-editor-core";
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";

const underlayRenderer = createPdfUnderlayRenderer({
  workerSrc: pdfWorkerSrc,
});

const editor = createHeadlessEditor();
const stage = createStage(container, {
  underlayRenderer,
  resolveUnderlaySrc: async (src) => {
    // 宿主可在此将资源 ID 换为签名 URL 或带鉴权拉取的 ArrayBuffer
    return src;
  },
});

// 导入示例：打开 PDF，读取应用旋转后的 CropBox 尺寸（pt），再写入画布底图
const doc = await underlayRenderer.open(pdfBytes);
try {
  const pageSize = await doc.getPageSize(1);
  const worldSize = resolveUnderlayWorldSize(pageSize);
  editor.execute(
    createSetCanvasUnderlayCommand({
      kind: "pdf",
      src: uploadedSrc,
      page: 1,
      pageSize,
      width: worldSize.width,
      height: worldSize.height,
      opacity: 1,
      visible: true,
      fileName: "floorplan.pdf",
    }),
  );
} finally {
  await doc.dispose();
}
```

Vue（`@ek-aiot/2d-editor`）与 React（`@ek-aiot/2d-editor-react`）壳层复用同一个 `UnderlayRenderer` 适配器实例；宿主在应用入口创建一次并传入壳层即可。

## 行为与契约

- **页面尺寸**：按 PDF 阅读器语义计算，自动应用页面 `/Rotate` 并以 `CropBox` 作为可见范围（单位 `pt`）。
- **四类结构化失败**：打开失败时抛出 `@ek-aiot/2d-editor-core` 的 `UnderlayRendererError`，按 `code` 区分：
  - `password-required`：PDF 有密码保护；
  - `corrupted`：具备 PDF 文件头但结构损坏或无有效页面；
  - `not-pdf`：内容不是 PDF 文件；
  - `load-failed`：网络错误、CORS 拦截、HTTP 非 2xx（如 404）或非法地址。
- **渲染与取消**：渲染时铺白底（`#ffffff`），支持按 `scale` 与可选 `region` 绘制，按 PDF 默认的 OCG 图层可见状态渲染（不提供图层开关），支持通过 `AbortSignal` 中途取消且取消后不再向目标 `canvas` 写入。
- **资源回收**：调用 `doc.dispose()` 会回收 PDF 文档与 worker 资源；重复或并发调用 `dispose()` 均为幂等安全操作。

## 开发与验证

```bash
pnpm --filter @ek-aiot/2d-editor-pdf test
pnpm --filter @ek-aiot/2d-editor-pdf typecheck
pnpm --filter @ek-aiot/2d-editor-pdf build
```
