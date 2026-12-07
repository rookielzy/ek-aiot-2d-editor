# PDF 渲染器是宿主显式接入的可选包

`editor-core` 目前只有 `konva` 这一个 peer 依赖，没有运行时依赖。`pdfjs-dist` 体积较大，还需要单独加载 worker，而 worker 地址在不同打包工具下的解析方式并不一致。因此 core 只定义框架无关的底图渲染端口；基于 PDF.js 的实现放在独立包 `@ek-aiot/2d-editor-pdf` 中。宿主显式创建适配器并传入 worker 地址，再交给 Vue 或 React 壳层；没有适配器时，壳层不显示底图导入入口。不需要平面图的宿主因此不承担任何体积和配置成本，代价是需要平面图的宿主多一步接入。

## Considered Options

- 把 `pdfjs-dist` 作为 `editor-core` 的依赖并按需动态 import：会破坏 core 的零依赖，worker 加载方式也会绑定到某种打包行为上。
