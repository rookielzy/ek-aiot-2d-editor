# 04: 在壳层中导入和管理底图

**What to build:** 文档作者在 Vue 或 React 壳层的画布设置里导入一页 PDF 作为底图。导入后，画布自动变成图纸尺寸并缩放到整页可见；之后可以替换、移除底图，调整透明度，或切换显示。宿主可以接入自己的上传和地址解析；没有接入时退回内嵌 dataURL。playground 完整演示这条链路。

**Blocked by:** 01 — schema v3 与画布底图命令；02 — 底图渲染端口与画布显示；03 — `@ek-aiot/2d-editor-pdf` 渲染包

**Status:** resolved

- [x] Vue 与 React 壳层都接受可选的底图渲染器，以及可选的宿主扩展 `uploadUnderlay(file) => Promise<{ src }>` 和 `resolveUnderlaySrc(src)`，并透传给画布引擎。没有渲染器时，画布设置里不出现"底图"一节。
- [x] 画布设置新增"底图"一节：没有底图时显示导入按钮；有底图时显示文件名和页码，提供替换、移除、透明度滑块和显示开关。底图只能在 edit 模式下修改。
- [x] 导入流程：
  1. 选择文件后，用渲染器打开；
  2. 多页 PDF 弹出页码选择，默认第 1 页，取消不改动文档；
  3. 取得旋转后的页面尺寸；
  4. 上传文件（有 `uploadUnderlay` 时调用它，否则转成 dataURL；文件超过 10 MB 时提示但不阻止）；
  5. 调用 01 的设置底图命令；
  6. 自动缩放到整页可见。
- [x] 有密码保护、已损坏、不是 PDF 的文件，或上传失败时，给出明确的提示，文档、历史和 revision 都不变。
- [x] 替换的流程与导入相同。设置或替换命令返回越界节点时，给出非阻断提示。移除底图时画布尺寸不变。
- [x] 导入、替换、移除和属性修改都可以撤销和重做；拖动透明度滑块的过程中不逐帧写入历史，沿用现有草稿和提交边界。
- [x] 导入或替换进行中，再次操作、切换文档或卸载组件时，过期的结果不会写入文档。
- [x] 补齐中英文 i18n 文案，两个壳层的文案和交互一致；适配深色、浅色主题和窄面板。
- [x] `apps/playground` 和 `apps/react-playground` 都接入 `@ek-aiot/2d-editor-pdf`，并配置好 worker；提供一份示例平面图 PDF，可以演示导入、放置设备、在 display 模式下查看。
- [x] 两个壳层的公开壳层测试（注入假渲染器和假上传）覆盖：没有渲染器不显示入口、多页选择、上传与 dataURL 退回、10 MB 提示、失败无副作用、撤销重做、越界提示、竞态。

## 共同约束

依据规格 [spec.md](../spec.md)、ADR-0069、ADR-0070、ADR-0074、ADR-0076；本票同时交付 Vue 与 React 两个壳层。编辑器 UI 使用 Tailwind class。完成时运行受影响的测试、两个壳层的构建、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`，并在 playground 用真实浏览器冒烟，附截图。

## Comments

2026-12-07：根据已确认的规格拆分，发布为 ready-for-agent；尚未认领。

2026-12-07：已完成实现、双壳层构建与测试，以及双 playground 真实浏览器冒烟验证：

- `packages/editor-core`：
  - 新增 `UploadUnderlay` / `UploadUnderlayResult` 端口类型与框架无关的 `createUnderlayImportSession`、`UNDERLAY_DATA_URL_WARNING_BYTES`（10 MB），统一处理文件读取、渲染器打开与中途取消、多页页码选择状态（默认第 1 页，取消不改动文档）、旋转后页面尺寸读取、文档释放、`uploadUnderlay` 或 dataURL 退回（超过 10 MB 发出非阻断提示）、`setCanvasUnderlay` 命令执行（返回 `outOfBoundsNodeIds` 时发出非阻断提示）以及基于单调 `runId` 的过期结果丢弃与清理。
  - 新增单元测试 `underlay-import-session.test.ts` 与公开导出检查更新。
- Vue 壳层（`packages/editor`）与 React 壳层（`packages/editor-react`）：
  - `EditorShell.vue` / `ReactEditorShell.tsx` 接收可选 `underlayRenderer`、`uploadUnderlay`、`resolveUnderlaySrc` 并透传渲染器与 `resolveUnderlaySrc` 到 `CanvasHost` / `createStage`；未传 `underlayRenderer` 时不展示画布设置中的“底图”一节。
  - 画布设置新增“底图”卡片与多页选择弹框（`UnderlayPageDialog.vue` / `UnderlayPageDialog.tsx`），弹窗开启期间暂停画布全局热键并在关闭后恢复焦点；导入/替换成功后在 stage 同步完成画布尺寸后自动调用 `fitToWorld()`；底图修改受 `edit` 模式守卫约束。
  - 透明度滑块接入 `useControlDraftSession` 的 `rangeInputRef` 与 `canvas-underlay-opacity` 投影边界：拖动过程实时预览、不逐帧写历史，仅在 `change`/`blur`/`Enter` 提交一次（`Escape`/`pointercancel` 取消并还原）。
  - 补齐一致的中英文（Vue `zh-CN`/`en-US`，React 默认中文与 `messages` 覆盖）文案与 Tailwind / CSS 变量主题样式，适配浅色、深色与窄面板。
  - 两个壳层均补充公开壳层测试（`packages/editor/src/__tests__/canvas-underlay-shell.test.ts`、`packages/editor-react/src/__tests__/canvas-underlay-shell.test.tsx`），覆盖全部验收场景。
- 双 Playground（`apps/playground`、`apps/react-playground`、`apps/shared/underlayDemo.ts`）：
  - 接入 `@ek-aiot/2d-editor-pdf` 与 `pdfjs-dist/legacy/build/pdf.worker.min.mjs?url`，内置双页矢量 CAD 机房平面图 `public/sample-floorplan.pdf`，提供“加载示例平面图”与宿主存储模式切换（`data-url` / `host-upload`）演示导入、设备摆放与 `display` 模式运行态查看。
- 验证结果：
  - `pnpm build`（含 `@ek-aiot/2d-editor`、`@ek-aiot/2d-editor-react` 与双 playground）11/11 通过；`pnpm typecheck` 11/11 通过；`pnpm lint` 0 errors；`pnpm format:check` 通过。
  - 全仓 Vitest 全部通过（含 `editor-core` 新增 5 例、Vue 壳层新增 7 例、React 壳层新增 7 例、双 playground 冒烟与宿主接入测试）。
  - 真实浏览器冒烟（`http://localhost:5173/` Vue playground、`http://localhost:5174/` React playground，0 console/page errors）：验证空态导入入口、加载示例 PDF 底图（`sample-floorplan.pdf` 第 1 页 `1123 × 793`）与 3 台 HVAC 设备、透明度滑块（`65%` ↔ `100%`）、显隐切换、移除与撤销恢复、浅色/深色主题切换、窄视口（`1024×768`）无溢出以及 `display` 模式查看。
