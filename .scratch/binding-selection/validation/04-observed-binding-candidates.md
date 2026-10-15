# 04 数据源观测候选与目录补充：验收记录

日期：2026-10-14。比较基准：`1399969`（main HEAD）。

## 交付范围

共享层新增 `parseBindingKey`（从 `requiredBindingKeys` 抽出同一严格协议键规则）与 `createObservedBindingIndex`（按 key-set 签名 memo、容量有界、返回 `size/truncated/revision`）。`createBindingCatalogPickerSession` 新增可选观测来源：观测身份仅追加到首屏、按身份去重、目录元数据优先、后续目录页覆盖观测身份、观测不参与 `resolve`（不冒充目录确认）。两端壳层把宿主 `bindingValues` 与数据源抽屉发布的“编辑期测试成功响应”聚合成观测索引，并注入各自的目录选择控件；观测行标注“数据源观测”，另有“列表可能不完整”和“无候选时配置或刷新数据源”提示；文档切换时清理编辑期观测上下文。画布文档 schema、bindingValues 协议与实时冲突顺序未变。

## 自动化验证

- 共享核心：新增 `observed-binding-candidates.test.ts` 8 项，覆盖合法/非法键解析、设备范围、值变化不重建/键集合变化重建与容量上限、无目录仅观测、设备范围、目录元数据优先合并且同名不同 ID 不合并、观测页未命中不丢弃、后续目录页覆盖观测、观测不冒充确认、空来源 `hasQuery=false`。
- 共享核心完整套件：70 文件 / 703 项通过（含既有 `binding-catalog.test.ts` 6 项）。
- Vue 完整套件：34 文件 / 231 项通过。新增公开壳层 5 项：仅宿主值观测候选（含非法键过滤、一次撤销、未验证）、目录与观测合并及来源变更清理、观测测点选择保留自定义元数据、值变化稳定与文档替换清理、数据源测试响应生成观测候选并在文档替换后清理。
- React 完整套件：26 文件 / 200 项通过。新增公开壳层 5 项，语义与 Vue 对齐。
- Vue playground：4 文件 / 8 项通过；React playground：12 项通过，`shell-style-pipeline.test.ts` 并发运行时 5s 超时，单独运行 2.7s 通过（与第 01/02 票记录的一致，属并发负载，非回归）。
- 全仓类型检查通过（`pnpm -r --workspace-concurrency=1 typecheck`）。
- 全仓 lint：0 错误，18 条既有测试文件的 `vue/one-component-per-file` 警告（与基线一致）。
- 本票修改的源码、测试与文档格式检查通过（Prettier）。
- 串行构建通过：`editor-core`、`editor`、`editor-react`、`apps/playground`、`apps/react-playground`。

### 环境说明（非本票回归）

当前 shell 设置了 `NODE_ENV=production`，React 稳定版不导出 `act`，导致所有 React 测试在默认环境下以 `act is not a function` 失败；以 `NODE_ENV=test` 运行时全部通过。未修改测试或实现以规避该环境问题。未运行 `apps/agent-server` 套件（本票未触碰其代码）；第 01/02 票记录的 `process-lifecycle.test.ts` Windows 进程退出码失败仍属基线。

## 真实浏览器

本票未新增独立的焦点、滚动或布局机制：观测候选复用第 01–03 票已浏览器验收的同一虚拟列表与 `CatalogPicker`，差异仅为列表行内新增“数据源观测”文本与列表上方提示文本；无新增交互路径或几何变化。因此未重复进行浏览器验收，沿用已交付控件的浏览器证据（见第 01–03 票）。如需，可按 playground 三类场景（目录 `none` + 宿主值、`none` + 无值、`static` + 宿主值）人工复核“数据源观测”标注与提示。

## Standards

双轴复审（Standards）未发现仓库硬性规则违规（禁止 `any`、bindingValues 不进 store、`deviceId:propertyId` 键规范、消息 `DeepPartial` 均满足）。判定性问题已处理：React 用 `observedBindingSignature.split("\n")` 往返重建索引存在换行歧义，改为经 ref 读取键集合；文档切换清理、无候选提示此前缺失，已补。剩余为评审判断项：两端聚合算法与测试用例存在镜像重复（与第 01–03 票一致的框架内实现取舍），未提取共享封装。

## Spec

双轴复审（Spec）指出并已修正：文档切换未清理编辑期观测上下文（现两端在 `document.replace`/生命周期时清空抽屉观测值）；无候选时缺少“配置或刷新数据源”提示（新增 `noCandidatesHint`）；Vue 曾把展示模式轮询值并入观测来源，与 React/规格“宿主值 + 编辑期响应”不一致（改为仅宿主值 + 编辑期响应）。`ObservedBindingCandidate`、`hasDevice`/`hasProperty` 等未使用公开导出已删除。未发现范围扩张：协议、文档 schema 与订阅冲突语义未改动。

汇总：Standards 0 硬性违规；Spec 复审问题已全部修正，无剩余实现问题。审查员未独立操作浏览器。
