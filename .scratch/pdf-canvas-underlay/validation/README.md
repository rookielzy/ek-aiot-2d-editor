# PDF 平面图画布底图 — 端到端验收记录

- 日期：2026-12-07
- 依据规格：[spec.md](../spec.md)、ADR-0072 至 ADR-0076、工单 [08-docs-and-end-to-end-acceptance.md](../issues/08-docs-and-end-to-end-acceptance.md)
- 验收环境：Chromium（`1440×900` 桌面视口）、Vue playground（`apps/playground`，`http://localhost:5173/`）、React playground（`apps/react-playground`，`http://localhost:5174/`）

## 1. 验收样本

> 说明：由于仓库及当前环境中未附带外部商业 CAD 软件导出的原始 `.pdf` 图纸，以下两份验收 PDF 样本为按 PDF 1.4 规范脚本生成的 CAD 风格矢量平面图（精确覆盖 ISO A3 横向 2 页、ISO A0 `/Rotate 90` + 独立 `/CropBox` 裁切、多层级细线与微字标注；文件体积为 41 KB / 73 KB，而非典型 5–50 MB 商业导出文件）。若后续拿到客户真实 AutoCAD/Revit 导出的大体积图纸，可直接拖入/导入双端 playground 复核加载与内存表现。

样本位于 `./samples/`，两份 CAD 矢量 PDF 已同步接入双端 playground（`public/` 与“Playground 控制”抽屉），经由真实 `<input data-testid="underlay-file-input">` 触发完整的壳层导入/替换链路，并用 `pdfjs-dist` 预先校验几何参数：

| 样本文件 | 规格与特征 | `pdfjs-dist` 解析结果 | 预期画布世界尺寸（`× 96/72`） |
| --- | --- | --- | --- |
| [`samples/cad-a3-landscape-chiller-plant.pdf`](./samples/cad-a3-landscape-chiller-plant.pdf) | ISO A3 横向（420×297 mm），2 页（第 1 页 B1F 冷机房平面图含轴网/墙体/柱网/冷机/水泵/管路/门弧/楼梯/细线测试框/标题栏；第 2 页设备表） | `numPages: 2`，`/Rotate 0`，`MediaBox = CropBox = [0, 0, 1190.55, 841.89]` pt | `1587 × 1123`（宽高比 `1.4132`，符合 A3 `1.4142` 取整误差范围） |
| [`samples/cad-a0-rotated-campus-plant.pdf`](./samples/cad-a0-rotated-campus-plant.pdf) | ISO A0（841×1189 mm），`/Rotate 90`，`MediaBox [0, 0, 2484, 3470]` 含外圈洋红出血条，`CropBox [50, 50, 2434, 3420]`（`2384×3370` pt），含 6 台冷机、8 台冷却塔、8 台水泵、变配电区与高频细线标注 | `numPages: 1`，`/Rotate 90`，旋转后可见尺寸 `3370 × 2384` pt | `4493 × 3179`（超过 4096 px 常驻基础位图上限，触发缩放高清重渲染） |
| [`samples/broken-underlay-doc.json`](./samples/broken-underlay-doc.json) | Schema v3 文档，底图引用指向不可达地址 `http://127.0.0.1:1/expired-cad-floorplan.pdf`，含 1 台 `1# 冷水主机` 节点 | 触发 `load-failed` 占位 | `1587 × 1123` |

## 2. Vue 与 React 双端端到端验收矩阵

| # | 验收项 | Vue Playground (`:5173`) | React Playground (`:5174`) |
| --- | --- | --- | --- |
| 1 | 画布尺寸与宽高比正确（A3 横向 + A0 `/Rotate 90` + `/CropBox`） | **PASS**：A3 弹出 2 页选择框默认第 1 页，导入后切换固定尺寸 `1587 × 1123` 并自动适配；替换为 A0 旋转图无多页弹窗，自动切换 `4493 × 3179`、文字正向水平显示且洋红出血边完全被 CropBox 裁切 | **PASS**：与 Vue 完全一致（A3 多页弹窗默认第 1 页 → `1587 × 1123`；A0 旋转图直接导入 → `4493 × 3179`、正向水平、零洋红出血泄漏、首次自动适配完整展示四边虚线框） |
| 2 | `0.1–5×` 缩放下清晰（含超 4096 px A0） | **PASS**：A3 在 `0.1×` 整图清晰、`1×` 清晰、`5×` 锁定上限且 150 ms 防抖高清重渲染后线条与微字锐利；A0（`4493×3179`）在 `5×` 下双线墙体、轴线与 `ZONE 4: 10KV SUBSTA` 锐利无模糊 | **PASS**：A3 在 `0.1× / 1× / 5×` 清晰（24 px 网格在 5× 呈 120 px，上限锁定 5×）；A0（`4493×3179`）在 `5×` 高清重渲染后双线与标注文字锐利无模糊 |
| 3 | 放置、框选、平移设备不受底图影响 | **PASS**：从左栏拖入 `主机` 至 A0 底图，点击选中、拖拽移动（`(1965.82, 1205.69) -> (2244.54, 1400.80)`）、点击空地取消选择、框选仅命中设备、Space+拖拽平移画布均顺畅，底图不可选中且不移动 | **PASS**：拖入 `主机` 至 A0 底图（`图元: 4 -> 5`），点击选中、拖拽移动（`(2188.80, 1414.73) -> (2523.26, 1637.71)`）、空地取消选择、框选仅命中设备、Space+拖拽平移顺畅，底图零干扰 |
| 4 | 替换成尺寸不同的图纸后有越界提示 | **PASS**：将 `主机` 设为 `X=2800, Y=1800`（A0 内、A3 外），由 A0 替换为 A3 后尺寸变为 `1587 × 1123`，`图元: 1` 保留原坐标，底图区显示琥珀色非阻断提示：`有 1 个节点位于新画布范围外，原有位置已保留。` | **PASS**：将 `主机` 设为 `X=2800, Y=1800`，由 A0 替换为 A3 后尺寸变为 `1587 × 1123`，`图元: 5` 保留原坐标，底图区显示一致的非阻断提示：`有 1 个节点位于新画布范围外，原有位置已保留。` |
| 5 | 撤销和重做正确 | **PASS**：撤销替换一次原子还原 `cad-a0-rotated-campus-plant.pdf` 与 `4493 × 3179` 并清除提示；重做原子回到 A3 `1587 × 1123`；显示开关切换与撤销/重做正确；移除底图保留画布尺寸 `1587 × 1123`，撤销完整恢复底图 | **PASS**：撤销替换原子还原 A0 与 `4493 × 3179`；重做原子回到 A3 `1587 × 1123`；显隐开关撤销/重做正确；移除底图保留画布尺寸 `1587 × 1123`，撤销完整恢复底图 |
| 6 | `display` 模式下显示正确 | **PASS**：切至 `display` 自动进入 `canvas-only` 布局，隐藏侧栏与选中态，A3 CAD 底图位于 3 台 HVAC 设备之下，`1# 冷水主机` 正常叠加实时值 `冷冻回水: 12.3 °C` / `冷冻出水: 7.1 °C` | **PASS**：切至 `display` 自动进入 `canvas-only` 布局，A3 CAD 底图位于 3 台 HVAC 设备之下，`1# 冷水主机` 正常叠加实时值 `冷冻回水: 22.4 °C` / `冷冻出水: 16.8 °C` |
| 7 | 导出 PNG 包含清晰的底图 | **PASS（含沙箱边界说明）**：A3 + 3 台设备在 `PNG x2` 下走真实 PDF.js + Konva 导出链路触发下载 `ek-aiot-2d-editor.*.png`，工具栏提示 `已导出 PNG`、零报错；失效底图状态下点击 `导出 PNG` 明确报 `导出失败: 底图加载失败`，不静默导出无底图图片（像素落盘复核受沙箱 `blob:` 下载限制，见第 4 节） | **PASS（含沙箱边界说明）**：A3 + 3 台设备在 `PNG x2` 下触发下载 `ek-aiot-2d-editor.*.png` 并显示 `已导出 PNG`；失效底图状态下报 `导出失败: 底图加载失败`，替换恢复后再次导出 `PNG x2` 成功并清除告警（见第 4 节） |
| 8 | 底图地址失效时显示占位，替换后恢复 | **PASS**：加载 `expired-cad-floorplan.pdf`（预期网络失败 `ERR_UNSAFE_PORT`）后画布显示琥珀色虚线告警框与居中 `底图加载失败`，`1# 冷水主机` 仍可选中编辑，画布设置保留文件名与“替换”按钮；替换为 A3 后立即恢复正常渲染 | **PASS**：加载 `expired-cad-floorplan.pdf` 后画布显示琥珀色虚线告警框与 `底图加载失败`，`1# 冷水主机` 保持可选中编辑，画布设置保留文件名与“替换”按钮；替换为 A3 后立即恢复正常渲染与导出 |
| 9 | Agent 摘要中包含底图信息（不泄露 `src`） | **PASS**：在 Agent 面板发送“查看当前工作区摘要”，`workspace.get_summary` 返回并展示：`工作区包含 1 个节点，当前选择 1 个，含 PDF 底图（1587×1123，第 1 页，可见）。`，不含 `data:application/pdf` 或任何 `src` | **PASS**：在 Agent 面板触发 `workspace.get_summary`，摘要与展开 JSON 均展示 `underlay: { kind: "pdf", width: 1587, height: 1123, page: 1, visible: true }`，确认无 `src` / `base64` / `data:` 字段泄露 |

## 3. 验收截图

### Vue Playground (`apps/playground`)

| 场景 | 截图 |
| --- | --- |
| 1. A3 横向 CAD 导入与自动适配（`1587 × 1123`） | ![Vue A3 imported](./screenshots/vue/01-a3-imported.png) |
| 2. A3 横向 `5×` 高清重渲染清晰度 | ![Vue A3 5x](./screenshots/vue/02-a3-zoom-5x.png) |
| 3. A0 `/Rotate 90` + `/CropBox` 完整适配（`4493 × 3179`，无洋红出血） | ![Vue A0 rotated fit](./screenshots/vue/03-a0-rotated-fit.png) |
| 4. A0 `/Rotate 90` 在 `5×` 下高清重渲染 | ![Vue A0 rotated 5x](./screenshots/vue/04-a0-rotated-zoom-5x.png) |
| 5. 设备放置后由 A0 替换为 A3 触发越界提示 | ![Vue replace OOB](./screenshots/vue/05-replace-oob-notice.png) |
| 6. `display` 运行态实时数据叠加与 PNG x2 导出反馈 | ![Vue display mode](./screenshots/vue/06-display-mode.png) |
| 7. 底图地址失效告警占位与节点保持可编辑 | ![Vue broken placeholder](./screenshots/vue/07-broken-placeholder.png) |
| 8. 失效底图导出报错 → 替换恢复 + Agent `workspace.get_summary` 底图摘要 | ![Vue recovered and agent](./screenshots/vue/08-recovered-and-agent-summary.png) |

### React Playground (`apps/react-playground`)

| 场景 | 截图 |
| --- | --- |
| 1. A3 横向 CAD 导入与自动适配（`1587 × 1123`） | ![React A3 imported](./screenshots/react/01-a3-imported.png) |
| 2. A3 横向 `5×` 高清重渲染清晰度 | ![React A3 5x](./screenshots/react/02-a3-zoom-5x.png) |
| 3. A0 `/Rotate 90` + `/CropBox` 完整适配（`4493 × 3179`，无洋红出血） | ![React A0 rotated fit](./screenshots/react/03-a0-rotated-fit.png) |
| 4. A0 `/Rotate 90` 在 `5×` 下高清重渲染 | ![React A0 rotated 5x](./screenshots/react/04-a0-rotated-zoom-5x.png) |
| 5. 设备放置后由 A0 替换为 A3 触发越界提示 | ![React replace OOB](./screenshots/react/05-replace-oob-notice.png) |
| 6. `display` 运行态实时数据叠加与 PNG x2 导出反馈 | ![React display mode](./screenshots/react/06-display-mode.png) |
| 7. 底图地址失效告警占位与节点保持可编辑 | ![React broken placeholder](./screenshots/react/07-broken-placeholder.png) |
| 8. 替换恢复、PNG 导出恢复 + Agent `workspace.get_summary` 展开 JSON 校验无 `src` | ![React recovered and agent](./screenshots/react/08-recovered-and-agent-summary.png) |

## 4. 验收中发现并修复的问题与环境说明

- **发现并修复的既有样式缺陷**：在 React playground 接入 Agent 面板后，实测发现 `styles/editor-shell.css` 中 `.ek-shell-panel-body > .ek-ui-tabs-content:has(.ek-agent-workspace)`（特异性 `0,3,0`）高于 `.ek-ui-tabs-content[hidden]`（`0,2,0`），导致“属性”页签激活时隐藏的 Agent 页签仍以 `display: flex` 露在底部。已为两条 `:has(...)` 选择器补充 `:not([hidden])`，重新构建双端 `style.css`，在 `apps/react-playground/src/__tests__/shell-style-pipeline.test.ts` 增加回归测试，并在 React 浏览器复验确认彻底消除。
- **验收支撑边界说明**：
  - 两份 CAD 矢量 PDF 样本为脚本生成的合规矢量图纸（非客户商业 CAD 导出的 5–50 MB 原始文件）；
  - 受当前 WSL/Windows 跨 OS 浏览器沙箱限制，本地文件选择器无法直接读取 Linux 侧 `browser_sandbox/uploads/`，因此将两份 CAD PDF 样本接入双端 playground 并经由 `DataTransfer` 派发至真实 `<input data-testid="underlay-file-input">` 执行完整生产导入链路，同时在双端 playground 接入可真实派发 `workspace.get_summary` 的本地演示 Agent，以便同时在 Vue 与 React playground 中完整验收第 9 项；
  - 浏览器沙箱对客户端 `blob:` 下载返回 `dl.path() === null`，无法直接从磁盘读取导出的 `.png` 文件做人工像素肉眼复核；当前通过双端真实运行 `stage.exportPng({ pixelRatio: 2 })`（验证导出成功下载事件、无报错以及失效底图明确报错）与 `packages/editor-core/src/__tests__/createStage-underlay-export.test.ts`（18 项导出分辨率/层级/透明度/恢复契约测试）及 `packages/editor-pdf/src/__tests__/pdfUnderlayRenderer.test.ts`（真实 `pdfjs-dist` 渲染测试）共同验证，真机浏览器下人工打开导出的 PNG 仍建议作为交付前快速目检。

## 5. 全仓构建、静态检查与测试汇总

全部命令均串行执行，零回归、零失败：

| 检查项 | 命令 | 结果 |
| --- | --- | --- |
| 格式校验 | `pnpm format:check` | **PASS**（全部文件符合 `.prettierrc.json`） |
| 静态检查 | `pnpm lint` | **PASS**（0 errors） |
| 全仓构建 | `pnpm build` | **PASS**（11/11 workspace 项目全部构建成功） |
| 全仓类型检查 | `pnpm typecheck` | **PASS**（11/11 workspace 项目全部通过） |
| React core 文档片段类型检查 | `pnpm exec tsc -p docs/examples/react-core/tsconfig.json --noEmit` | **PASS** |
| 全仓串行测试 | `pnpm -r --workspace-concurrency=1 test` | **PASS**（11/11 项目退出码 0，共 **1664 passed / 0 failed**） |

各包测试明细：

| 包 / 应用 | 测试文件 | 用例结果 |
| --- | --- | --- |
| `apps/http-dataset-server` | 1 | 3 passed |
| `packages/agent-protocol` | 2 | 185 passed |
| `apps/agent-server` | 11 passed / 2 skipped | 87 passed / 65 skipped（外部环境测试：`agent-server.postgres.test.ts` 与 `deepseek-model.smoke.test.ts`） |
| `packages/editor-agent` | 5 | 42 passed |
| `packages/editor-core` | 78 | 837 passed |
| `packages/editor` | 35 | 249 passed |
| `packages/editor-pdf` | 2 | 10 passed |
| `packages/editor-react` | 27 | 218 passed |
| `apps/playground` | 6 | 20 passed |
| `apps/react-playground` | 4 | 13 passed |

### 既有失败 vs 本功能引入回归

- **本功能引入的回归**：**0 项**。
- **既有失败**：**0 项**（仅 `apps/agent-server` 中依赖外部 PostgreSQL 与 `DEEPSEEK_API_KEY` 的 2 个集成/smoke 测试文件按环境条件跳过，属于既有的外部环境门控行为）。
