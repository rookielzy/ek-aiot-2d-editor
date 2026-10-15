# 05 切换设备后的绑定验证：验收记录

日期：2026-10-15。比较基准：`c3d0dc5`（本票改动前的工作树）。

## 交付范围

共享层新增 `createBindingValidationSession`（`packages/editor-core/src/catalog/bindingValidation.ts`）：只经 `catalog.resolveProperty` 做独立于搜索分页的精确身份解析；按 `deviceId + propertyId` 合并同一身份的并发请求；成功/确认缺失结果进入有界 LRU 缓存（`DEFAULT_BINDING_VALIDATION_CACHE_LIMIT = 200`），失败与 `unknown` 不入缓存，可重试；并发受 `DEFAULT_BINDING_VALIDATION_CONCURRENCY = 4` 限制；同步抛错不会拖垮队列；`invalidate(deviceId?)` 用于刷新/重试；`dispose()` 中止在途请求。缓存与在途键按设备+测点区分，旧设备的迟到响应不会落到新设备。

两端壳层把该会话作为shell 级临时状态注入选择控件，测点选择控件在目录/设备/来源变化时用它解析已选项，未知/失败显示“未验证”、确认缺失显示“需重新选择”、存在显示“目录已确认”；打开控件或点“刷新目录”会先 `invalidate` 再解析。设备选择控件仍用各自的设备解析。画布文档 schema、bindingValues 协议与实时冲突顺序未变；验证只改临时状态，不写文档、不新增历史、不覆盖名称/单位、不删除绑定、不停用运行效果。为消除两端壳层重复，核心导出 `toCatalogPickerItem` / `projectCatalogResolution` 供设备与测点选择控件共用。

改动文件：

- `packages/editor-core/src/catalog/bindingValidation.ts`（新增）
- `packages/editor-core/src/catalog/deviceCatalogSession.ts`、`packages/editor-core/src/index.ts`
- `packages/editor/src/app/editorUiRuntimeContext.ts`、`packages/editor/src/app/EditorShell.vue`
- `packages/editor/src/app/components/panels/node/CatalogPicker.vue`
- `packages/editor-react/src/catalog/BindingCatalogContext.tsx`
- `packages/editor-react/src/components/panels/node/CatalogPicker.tsx`
- 测试：`packages/editor-core/src/__tests__/binding-validation.test.ts`（新增）、`packages/editor/src/__tests__/device-catalog.test.ts`、`packages/editor-react/src/__tests__/device-catalog.test.tsx`
- playground：`apps/shared/bindingCatalogDemo.ts`（新增 `validation` 目录模式）、`apps/playground/src/topologyFixtures.ts`（新增 `binding-validation` fixture）、`apps/playground/src/App.vue`、`apps/react-playground/src/App.tsx`、`apps/playground/src/__tests__/{topologyFixtures,bindingCatalogDemo}.test.ts`

## 自动化验证

- 共享核心新增 `binding-validation.test.ts` 7 项：并发同身份合并为一次解析、命中缓存后不重复请求、无解析能力/失败/部分结果均为 `unknown` 且不入缓存（重试会再请求）、仅经 `resolveProperty` 解析（不拉取目录页）、同标识符跨设备隔离、最大并发为 2（注入 `concurrency: 2`）、缓存按上限淘汰与按设备/整体 `invalidate`、`dispose` 后停止解析、宿主机**同步抛错**不拖垮后续身份解析。
- Vue 公开壳层新增 6 项（`device-catalog.test.ts` 由 24 → 30 项）：切换设备后保留全部测点/规则/显示配置，且同一测点被绑定与规则两处引用时**合并为一次**解析；切换后按新设备显示存在/确认缺失/未验证三态；空搜索页与搜索无命中**不判为缺失**（保留“目录已确认”）；设备切换撤销重做后验证对象与文档一致；高级手填测点按相同存在性语义显示（部分结果 → 未验证）；宿主忽略取消时旧设备的迟到响应不覆盖当前设备（断言设备仍为新设备且状态不变）。
- React 公开壳层新增 6 项，语义与 Vue 对齐。
- 完整套件：共享核心 71 文件 / 710 项通过；Vue 34 文件 / 237 项通过；React 26 文件 / 206 项通过；Vue playground 5 文件 / 10 项通过；React playground 4 文件 / 13 项通过。
- 全仓类型检查通过（`pnpm -r --workspace-concurrency=1 typecheck`）。
- `pnpm lint`：0 错误，18 条既有测试文件的 `vue/one-component-per-file` 警告（与基线一致）。
- 改动文件 `prettier --check` 全部通过。
- 串行构建通过：`editor-core`、`editor`、`editor-react`、`apps/playground`、`apps/react-playground`；仅有既有的大 chunk 提示。

### 环境说明（非本票回归）

当前 shell 的 `NODE_ENV=production` 会让 React 生产构建不导出 `act`（React 测试报 `act is not a function`），并让部分 Node 环境测试无法解析 `node:` 内置模块（`No such built-in module: node:`）。以 `NODE_ENV=test` 运行时全部通过；未改动仓库测试配置。完整套件并发运行时个别大壳层用例超过默认 5s（与第 01/02 票记录一致的并发负载，单独运行均通过）；本次以 `--testTimeout=30000` 复跑得到上述通过数，未改仓库默认超时。

## 真实浏览器

本会话未安装浏览器自动化通道（`agent-browser` 未安装）。本票未新增焦点、滚动、虚拟窗口或布局代码：验证状态复用第 01–03 票已做真实浏览器验收的同一选择控件（打开/搜索/遍历/确认/Escape、44px 行高与 10 行有界窗口、浅/深色与窄面板），差异仅为“在打开控件或刷新时再解析一次已选项”。因此沿用既有控件的浏览器证据。

playground 已可演示三类状态：

- Vue：设备目录选“切换设备验证（存在 / 缺失 / 未验证）”，`topology fixture` 选“切换设备绑定验证”并加载；节点绑定 `DEMO_1`，含 `temp_in`（绑定 + 填充规则）、`temp_out`（透明度规则）、`alarm`（闪烁规则）。在设备绑定处改用 `SWITCH_1`：`temp_in` 显示“目录已确认”、`temp_out` 显示“需重新选择”、`alarm` 显示“未验证”；此时自定义的测点名称（“进水温度（自定义）”）、单位/精度/前缀、相对布局与三条规则的条件/效果均保持不变（仅临时状态变化，导出文档不被改写）。
- React：设备目录选“切换设备验证”，选中 `ahu-card` 后把设备改为 `SWITCH_1`：`temp_in` → 目录已确认、`temp_out` → 需重新选择、`status` → 未验证。
- 确定性校验由 `apps/playground/src/__tests__/bindingCatalogDemo.test.ts` 断言（`SWITCH_1` 下 `temp_in=found`、`temp_out=missing`、`alarm=unknown`，以及 fixture 的自定义元数据与规则标识符）。

## Standards

双轴复审（Standards）未发现仓库硬性规则违规（禁止 `any/unknown`、Pinia 只存可序列化 JSON、验证状态不进 store、`deviceId:propertyId` 键语义均满足）。判定性问题已处理：核心已导出 `toCatalogPickerItem`/`projectCatalogResolution`，消除两端壳层重复的 `CatalogProperty → CatalogPickerItem` 投影（原属核心知识的 Feature Envy）。剩余为评审判断项：`AGENTS.md`“当前未配置 Vitest”一句在早前票次已过时（非本票引入）；两端壳层与测试的镜像重复属 ADR-0069“各自实现组件”的既有取舍，与第 01–04 票一致；`concurrency`/`cacheLimit` 选项为验证“并发与缓存有界”所必需的测试旋钮，未视为投机抽象。

## Spec

双轴复审（Spec）指出并已修正：(1) `bindingValidation.ts` 原实现未隔离宿主机**同步抛错**，会中断队列并导致 `active` 不回收——已改为 try/catch 包裹宿主调用并补核心测试；(2) “部分结果”`{status:"unknown"}` 缺端到端覆盖——两端“高级手填”用例改为返回 `unknown` 并断言“未验证”；(3) 缺“宿主忽略取消时旧验证不覆盖当前状态”的测试——两端各补一项迟到响应用例。另补开放控件时再解析已选项（未知/失败会重试的刷新路径）。未发现越界改动：协议、文档 schema 与订阅冲突语义未改；`unknown` 语义解析仍只由目录 `resolveProperty` 回答，未凭搜索页或运行时值推断缺失。审查员未独立操作浏览器。
