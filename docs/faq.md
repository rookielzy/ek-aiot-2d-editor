# FAQ

## 1) 导出 PNG 失败：跨域资源 / tainted canvas / SecurityError

现象：

- 报错包含 `SecurityError`、`tainted`、`cross origin` 等

原因：

- 画布中使用了跨域图片资源；浏览器会把 canvas 标记为 tainted，禁止导出像素数据

解决：

- 确保图片资源同源，或为图片服务器配置 CORS（例如返回 `Access-Control-Allow-Origin`）
- 若你无法控制图片源：只能替换为可 CORS 的资源或走同源代理

补充：

- 导出失败提示的展示语言会跟随 `locale / messages`
- 但根因仍然是跨域资源 / tainted canvas / CORS 配置问题

代码落点：

- 图片加载：`packages/editor/src/canvas/stage/imageCache.ts`（`crossOrigin="anonymous"`）
- 导出处理：`packages/editor/src/canvas/stage/exportPng.ts`

## 2) 编辑器“没有样式 / 很丑 / 布局不对”

原因：

- 编辑器 UI 使用 Tailwind class；本包不产出 CSS

解决：

- 让你的 Tailwind 扫描编辑器组件并生成样式（见 `docs/integration.md`）

## 3) 切换 dark theme 后，图纸背景 / 节点颜色为什么没有一起变暗

原因：

- `theme` 只影响 editor chrome 与 canvas 交互辅助 UI
- 图纸内容仍以 `EditorDocument` 和运行态业务规则为准

说明：

- 不会因为切换 `light / dark / system` 自动覆盖：
  - `canvas.backgroundColor`
  - `node.visual.fill/stroke`
  - `pipe` 静态样式
  - `runtimeStyle.visualRules` 命中的业务色
- 若你希望图纸内容跟随宿主主题变化，需要由宿主显式修改文档数据

## 4) 导入 JSON 失败：Unsupported schemaVersion / Missing field / Out of range

原因：

- `parseEditorDocumentJson()` 强校验 Schema 与字段范围

排查：

- 看错误信息里的 path（例如 `nodes[3].visual.width`、`canvas.underlay.opacity`、`dataSources.connections.conn-1.baseUrl`）
- 确认 `schemaVersion` 与当前实现兼容：当前 `EditorSchemaVersion = 4`，导入接受 v1/v2/v3/v4 并迁移导出为 canonical v4（旧版 v1–v3 的 `runtimeDatasets` 会在迁移时忽略并初始化为空 `dataSources`）；旧版（v1/v2/v3）编辑器会明确拒绝 v4 文档，需先升级编辑器包

代码落点：`packages/editor-core/src/utils/editorDocumentCodec.ts`

## 5) `Ignored build scripts: esbuild`

原因：

- pnpm 安全策略导致 build scripts 未执行

解决：

```bash
pnpm approve-builds
```

## 6) 编辑文本时被打断

当前语义：

- 普通节点更新默认走增量 reconcile；无关节点变化不会再主动打断文本 overlay
- 仍会结束文本编辑的场景：`mode` 切换、导出 PNG、当前编辑节点被删除 / 不可复用 / 不再可见

相关落点：

- `packages/editor/src/canvas/CanvasHost.vue`（deep watch → `setNodes`）
- `packages/editor/src/canvas/createStage.ts`（增量 reconcile + 必要时 `textEditOverlay.finish(...)`）
- `packages/editor/src/canvas/stage/exportPng.ts`（导出时 finish + 延迟回灌 patch）

## 7) `display` 下节点变透明 / 被隐藏（或静态隐藏但又显示出来）

原因：

- 节点配置了运行态弱化规则：`runtimeStyle.visualRules`（target=`opacity/visible`）
- `mode="display"` 下会消费宿主传入的 `bindingValues` 并应用规则（不写 store）

说明：

- `edit/preview` 不会应用运行态规则，会回退到静态 `visual.opacity/visible`
- 弱化规则为 override 语义：命中即可覆盖静态值；因此也可能在 display 显示“静态隐藏”的节点

## 8) `display` 下节点闪烁（blink）

原因：

- 节点配置了运行态 blink 规则：`runtimeStyle.visualRules`（target=`blink`；value=dimFactor）
- `mode="display"` 下会消费宿主传入的 `bindingValues` 并应用 blink（不写 store）

说明：

- blink 通过 opacity 闪烁：`finalOpacity = baseOpacity * (phaseOn ? 1 : dimFactor)`（固定周期 800ms）
- PNG 导出是“当前帧”：可能导出到明/暗相位（正常）
- PNG 导出不包含 selection/guide/transformer/vertex handles（预期行为）

## 9) `replace` 下为什么节点变成“物料缺失”告警占位

原因：

- 宿主传了 `materialMergeStrategy="replace"`
- 当前 runtime `materials` 没有覆盖文档里该节点的 `type`
- 该节点又不属于编辑器内建 renderer 可直接处理的基础类型

说明：

- `replace` 是严格语义：不会偷偷回退到内置物料
- 基础类型（如 `rect / circle / polygon / text_single / text_multi / pipe_path`）因为有 intrinsic fallback，可能继续显示
- 依赖 material 解析的自定义 `image/svg` 类型，在缺失定义时会显示 warning placeholder，并在右侧属性区提示缺失 material

解决：

- 在宿主 `materials` 中补齐该 `type`
- 或切回 `materialMergeStrategy="append"`

## 10) 切 `locale` 后，旧图纸里的名字 / 文本为什么没有自动变成英文

原因：

- `locale` 只影响 editor UI chrome、默认命名、内置物料名、提示反馈
- 历史文档中的用户内容仍以 `EditorDocument` 为准

说明：

- 不会自动翻译：
  - `node.name`
  - 文本节点正文
  - `deviceName`
  - `propertyName`
- 这属于 runtime-only locale 边界，不是国际化失效
- 若你需要这些内容切换语言，需要由宿主自己维护多语言文档或转换逻辑

## 11) `messages` 是否必须传完整语言包

不需要。

- `messages` 是 `DeepPartial<EditorMessages>`
- 编辑器会基于当前 `locale` 的内置消息包做 deep partial merge
- 你只需要传要改的字段，例如品牌词、panel 标题、反馈文案

## 12) 同一 `storeId` 下为什么切 `materials` / `locale` 会互相影响

原因：

- `materials` 的解析结果会同步到同一实例 store 的 `store.materials`
- 同一 `storeId` 下，多个 `EditorShell` 会共享同一份运行期工作副本
- builtin material labels 又会跟随当前 shell 的 `locale / messages.materials.*` 派生

建议：

- 若同一应用里需要不同的一整套 runtime materials，使用不同 `storeId`
- 若同一应用里需要不同 locale 的 builtin material labels，使用不同 `storeId` 或在切换时 remount `EditorShell`

## 13) PDF 底图加载失败：worker 加载失败 / 初始化报错

现象：

- 调用 `createPdfUnderlayRenderer` 时立即抛出 `TypeError`，或导入/打开 PDF 底图时一直加载失败，控制台出现 worker 404、`Failed to fetch dynamically imported module`、`SecurityError`、CSP 拒绝或 `API version does not match Worker version`

原因与排查：

- **未传 `workerSrc`**：`@ek-aiot/2d-editor-pdf` 不猜测打包器路径，必须显式传入非空 `workerSrc`。
- **路径失效或 MIME 类型不对**：确认静态托管返回的是 JS 模块（`text/javascript`）而非 SPA fallback 的 `index.html`（200 HTML）。Vite 推荐 `import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"`。
- **跨源或 CSP 拦截**：浏览器对模块 Worker 有同源与 `worker-src` / `script-src` 策略限制；请将 worker 文件与宿主同源部署，或在 CSP 中放行 `worker-src 'self'`（及使用 `blob:` 时放行相应源）。
- **版本不匹配**：手动拷贝静态 `pdf.worker.min.mjs` 时，必须确保它与宿主/包安装的 `pdfjs-dist` 完整版本（`major.minor.patch`）完全一致，否则 PDF.js 会拒绝初始化。

代码落点：`packages/editor-pdf/src/createPdfUnderlayRenderer.ts`

## 14) PDF 底图跨域加载失败（CORS）或地址失效

现象：

- 打开带底图的文档时，画布底图区域显示告警占位（“底图加载失败”），控制台出现 `CORS`、`Failed to fetch` 或 HTTP 401/403/404；文档仍可继续编辑，但导出 PNG 时报错

原因：

- `@ek-aiot/2d-editor-pdf` 在加载 URL 字符串 `src` 时通过浏览器 `fetch(url)` 拉取 PDF 二进制字节；如果目标存储桶/CDN 未返回允许宿主来源的 `Access-Control-Allow-Origin` 响应头，或签名链接已过期、需要鉴权头，就会触发 `load-failed`。

解决：

- 为承载 PDF 的对象存储或 CDN 配置正确的 CORS 响应头（必要时含预检与鉴权头）；
- 或接入宿主 `resolveUnderlaySrc(src)`：在其中向同源后端代理发起带鉴权的 `fetch` 并返回 `ArrayBuffer`，或换取短时效可跨域访问的签名 URL；
- 若文档指向的历史地址已永久失效，可在 `edit` 模式下于画布设置中点击“替换”重新选择图纸，文档即可恢复正常显示与导出。

代码落点：`packages/editor-pdf/src/sourceLoader.ts`、`packages/editor-core/src/stage/createStage/underlay.ts`

## 15) 导入 PDF 底图后文档 JSON 变得很大

现象：

- 导出 JSON、保存接口请求体明显变大，甚至在导入大于 10 MB 的 PDF 时收到体积提醒

原因：

- 宿主未向 `EditorShell` / `ReactEditorShell` 传入 `uploadUnderlay`，壳层按退回策略把整个 PDF 编码为 `data:application/pdf;base64,...` 内嵌进 `canvas.underlay.src`（base64 会比原文件膨胀约 33%）。

解决：

- 接入 `uploadUnderlay(file) => Promise<{ src }>`，将 PDF 上传到宿主文件/对象存储，仅把轻量 URL 或资源 ID 写入文档；
- 如需鉴权或资源 ID 换址，配合接入 `resolveUnderlaySrc(src)`（见 `docs/integration.md#画布底图接入` 与 `docs/integration-react.md#画布底图接入pdf-平面图`）。

## 16) 为什么画布设置里看不到“底图”入口，或打开文档显示“未配置底图渲染器”

原因：

- 宿主未向 `EditorShell` / `ReactEditorShell` 传入 `underlayRenderer`。PDF 渲染是显式接入的可选能力（ADR-0074）：未传渲染器时，导入入口隐藏；若文档已包含 `canvas.underlay`，画布会显示“未配置底图渲染器”占位并保留原引用，且导出 PNG 会明确报错而不静默导出无底图图片。

解决：

- 安装 `@ek-aiot/2d-editor-pdf` 与 `pdfjs-dist`，创建 `createPdfUnderlayRenderer({ workerSrc })` 并传给壳层的 `underlayRenderer` prop。
