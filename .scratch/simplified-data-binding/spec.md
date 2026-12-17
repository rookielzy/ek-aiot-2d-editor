# 极简化数据绑定重构与视觉规则移除（Schema v5）

Status: ready-for-agent

> _Supersedes ADR-0071（binding-selection-uses-a-catalog-independent-of-runtime-values），并基于 ADR-0077 进一步收口。_
> 原因：ADR-0077 已将数据源重构为标准 IoT `deviceList` / `deviceRealtime` 接口，继续在界面上并存独立的宿主 `BindingCatalog`、`ObservedBindingIndex` 以及「高级：手动绑定」，反而造成双轨认知负担。本次以“小学生也能 3 秒完成绑定”为目标，彻底统一到新版数据源体系，并移除三类复杂的运行态视觉规则。

## Problem Statement

在完成 Schema v4 数据源重构（ADR-0077）后，画布对象的数据绑定交互仍残留大量历史复杂度，导致普通用户极难上手：

1. **多轨绑定并存**：属性面板里的「设备绑定」同时堆叠了新版数据源（`dataSources`）、旧版宿主目录（`bindingCatalog`）和折叠的「高级：手动绑定」（`businessData.deviceInfo`），用户不知道该填哪套。
2. **核心流程被淹没**：右侧属性区把名称、外观、几何、连接端口、设备绑定、颜色映射、弱化规则、告警效果、动态测点全部纵向堆成一条超长列表，绑设备和加测点藏在最底部。
3. **测点配置反人类**：新增测点需要多层选择器操作，卡片一口气摊开 12 个输入框；默认位置全叠在 `(0, -20)`，无法在画布上直接点击或拖拽排版，只能盲输相对 `X/Y` 坐标；编辑态下也看不到真实格式样例和组件已绑设备状态。
4. **规则认知过重**：颜色映射、弱化规则、告警效果三类规则面板占据大量界面与核心复杂度，当前产品不需要组件承担复杂规则配置，只需要**组件关注绑定设备、测点关注绑定设备数据项**。
5. **管道绑定割裂**：管道（`pipe_path`）的流向控制与速度映射仍停留在手填 `deviceId:propertyId` 字符串和逗号列表阶段，且缺少 `connectionId` 维度，存在多数据源同名 `deviceId` 串值与删除数据源无保护的问题。

## Solution

以 **Schema v5** 做一次干净的破坏性收敛，围绕 **“组件只绑设备，测点只绑数据项”** 重建 Vue 与 React 双壳层一致的傻瓜式交互：

1. **全量移除视觉规则与旧轨绑定**：从 Schema、命令、Stage 渲染（含闪烁定时器与状态描边/填充层）、Vue/React 壳层面板及 Agent 查询投影中彻底删除颜色映射、弱化规则、告警效果（`runtimeStyle`），并彻底删除旧版 `BindingCatalog`、`ObservedBindingIndex`、`node.businessData.deviceInfo` 与手填 ID 入口；底层保留宿主 `bindingValues` 运行态叠加和 `collectRequiredBindingKeys(doc)`。
2. **右侧「数据 / 样式」双 Tab 与智能聚焦**：选中组件或管道时，右侧拆分为「数据」与「样式」两个顶层 Tab；选中设备/传感器物料、已绑定组件或测点标签时默认打开「数据」，选中未绑定的基础图形/纯文本时默认打开「样式」。
3. **两步直出绑定 + 复选框速挂测点**：
   - 第 1 步「绑定设备」：无可用数据源时大按钮一键跳去配置；仅 1 个可用数据源时自动选中直接搜选设备；绑定后呈现简洁设备卡片（支持更换 / 解除绑定）。
   - 第 2 步「勾选测点」：绑好设备后自动拉取 `deviceRealtime` 字段列表（含 `运行状态` 及全部 `data[]`，展示中文名称与当前样例值，带搜索框），**1 对 1 复选框勾选即挂上画布并自动错开排布、取消勾选即移除**。
4. **画布测点子选中与直接拖拽**：测点保持简洁纯文本渲染，编辑态悬停/点击显示浅色虚线框和抓手，支持在画布上直接拖拽定位、`Delete` 删除、随主组件自动跟随；点中测点后右侧切至带 `← 返回组件` 的精简专属视图（常用 4 项外露，进阶格式与精确坐标折叠）。
5. **编辑态一眼可见的反馈**：图层面板和画布悬停/选中时显示轻量设备名标签（不进 PNG 导出和 `display` 模式）；编辑态若已拉取到 `deviceRealtime` 样例，测点直接预览真实数值/单位/枚举文案。
6. **管道流向与速度同步升级**：管道方向控制与速度映射各自独立通过「数据源 → 设备 → 数据项」选择器绑定，枚举/布尔字段提供中文标签点选，底层升级为含 `connectionId` 的结构化引用并纳入数据源删除保护与多源隔离。

## User Stories

1. 作为文档作者，选中一台水泵或主机时，我直接看到「数据」Tab，不需要翻过外观/几何/端口才能找绑定入口。
2. 作为文档作者，如果项目里只配了 1 个可用数据源，我不用再手动选一次数据源，直接搜索设备名就能完成绑定；如果还没配数据源，点一个醒目按钮就能跳到左侧数据源管理。
3. 作为文档作者，组件绑好设备后，我能立刻看到这台设备所有数据项的中文名和当前实时样例值（如「温度 · 26.4 °C」「运行状态 · 运行中」），勾一下复选框就挂到画布上，取消勾选就移除。
4. 作为文档作者，连续勾选多个测点时，它们会自动错开摆在组件周围，不会叠成一团；我可以像拖普通标签一样在画布上直接把测点拖到顺眼的位置，按 `Delete` 就能删掉它，拖动组件时测点会自动跟着走。
5. 作为文档作者，点中某个测点后，右侧只给我看最常用的 4 项（切换数据项、改名称与「是否显示名称」开关、字号颜色、显隐），小数精度/单位/前后缀/对齐/字体/精确坐标收在「更多格式与位置」里，界面清爽不压迫。
6. 作为文档作者，换绑到另一台同类型设备时，我排好的测点位置和样式会自动保留并按字段名续接；如果新设备少了某个字段，界面会温和标红提示，我可以一键换字段或删掉它。
7. 作为文档作者，解除组件绑定时，如果挂着测点，系统先给我一个轻量确认，确认后连同测点一起干净清除，且按一次 `Ctrl+Z` 就能完整恢复。
8. 作为文档作者，在编辑态下，我从图层列表和画布悬停/选中提示里一眼就能看出哪个组件绑了哪台设备；画布上的测点能直接预览样例数值格式，且这些编辑辅助标识绝不会出现在导出的 PNG 或展示态里。
9. 作为文档作者，配置管道流向动画和速度映射时，我可以分别为流向和速度从数据源选择「设备 → 数据项」，枚举/布尔值直接点选中文选项，不再手敲 `deviceId:propertyId` 和 `1,true,forward`。
10. 作为文档作者，如果我打开以前保存的 v1–v4 旧文档，系统自动迁移到 v5：v4 已绑数据源与测点无损保留，历史颜色/弱化/告警规则及无法映射的旧手填绑定自动静默清理，不会导入失败。
11. 作为 Vue 或 React 壳层的用户，两端体验、视觉层次、键盘无障碍与中英文文案完全一致（ADR-0069）。

## Implementation Decisions

### 1. Schema v5 文档模型与迁移（`packages/editor-core`）

- **`EditorSchemaVersion` 升级为 `5`**（`export const EditorSchemaVersion = 5 as const`）。
- **彻底删除的字段与类型**：
  - 删除 `RuntimeVisualRule`、`RuntimeVisualRuleTarget`、`RuntimeVisualRuleMode`、`NodeRuntimeStyle` 以及 `NodeInstance.runtimeStyle`。
  - 删除 `NodeInstance.businessData.deviceInfo`；节点设备绑定以 `EditorDocument.dataSources.bindings[nodeId]` 为唯一事实源。
  - 删除 `PipeGeometryData.flowBindingKey` 与 `PipeGeometryData.flowSpeedBindingKey`。
  - 删除 `packages/editor-core/src/catalog/` 目录（`bindingCatalog.ts`、`bindingValidation.ts`、`deviceCatalogSession.ts`、`observedBindingCandidates.ts`）及其所有公开 re-export。
- **新增 / 演进的字段与类型**：
  - `NodeInstance.businessData` 收敛为 `{ dataBindings: DataBindingItem[] }`。
  - `DataBindingItem.format` 新增可选字段 `showLabel?: boolean`（默认 `true`）：
    - `showLabel !== false` 时，默认前缀为 `prefix ?? "${propertyName}: "`；
    - `showLabel === false` 时，不自动拼接 `"${propertyName}: "`（若用户显式设置了自定义 `prefix` 仍保留，或 `showLabel === false` 直接隐藏默认标签只展示 `prefix(若显式非空) + value + unit + suffix`；具体规则：`prefix` 仅在「更多格式」手填自定义前缀时写入，`showLabel` 控制是否展示 `propertyName + ": "`，两者解耦零歧义）。
  - 新增 `PipeDataFieldBinding`：
    ```ts
    export interface PipeDataFieldBinding {
      connectionId: DataConnectionId;
      deviceId: string;
      propertyId: string;
    }
    ```
  - `PipeGeometryData` 升级为：
    ```ts
    flowBinding?: PipeDataFieldBinding;
    flowSpeedBinding?: PipeDataFieldBinding;
    ```
  - 校验约束（v5 严格校验）：
    - `dataSources.bindings[nodeId]` 仍须指向存在且可绑定的画布节点与存在的数据源连接；
    - 未绑定设备（`!dataSources.bindings[nodeId]`）的节点在 v5 规范文档中 `dataBindings` 应为空（规范化与新建流保持一致；注意命令层强制解绑同步清空）；
    - `pipe_path` 的 `flowBinding` / `flowSpeedBinding` 若存在，其 `connectionId` 必须指向 `dataSources.connections` 中存在的连接，`deviceId` 与 `propertyId` 须为非空且无控制字符/冒号的合法标识。
- **v1–v4 → v5 自动迁移（`documentValidation.ts` + `documentOperations.ts`）**：
  - 接受 `schemaVersion` 为 `1 | 2 | 3 | 4 | 5`，产出规范化 `schemaVersion: 5` 文档。
  - 静默忽略并丢弃所有历史 `runtimeStyle` 与 `businessData.deviceInfo`。
  - v4 文档中合法的 `dataSources.connections`、`dataSources.bindings` 以及这些已绑定节点的 `businessData.dataBindings` **原样无损保留**。
  - 对于缺少 `dataSources.bindings[nodeId]` 归属的节点（例如 v1–v3 文档或 v4 仅手填 `deviceInfo` 的节点），剥离其孤立 `dataBindings`（设为空数组）。
  - 对于历史管道上的 `flowBindingKey` / `flowSpeedBindingKey` 字符串，因缺少 `connectionId` 静默剥离（保留 `flowEnabled`、`flowActiveValues`、`flowReverseValues`、`flowSpeedMode`、`flowSpeed` 等基础配置）。
  - 旧版 v4 编辑器导入 v5 文档时按 `unsupported-schema` 明确拒绝，避免悄悄丢失结构化管道绑定。

### 2. 命令、数据引用、剪贴板与运行态投影（`packages/editor-core`）

- **命令清理与增强**：
  - 移除 `runtimeStyleCommands.ts`（`add/update/remove` visual rule 命令）和 `createSetNodeDeviceInfoCommand`（`patchNodeDeviceInfo`）。
  - 增强 `createClearNodeDeviceBindingCommand`：在**同一条可撤销命令**内删除 `draft.dataSources.bindings[nodeId]` 并清空目标节点的 `businessData.dataBindings`，确保「解绑 + 清空测点」一次 `Ctrl+Z` 原子恢复。
  - 增强 `createSetNodeDeviceBindingCommand`：只写 `draft.dataSources.bindings[nodeId]`（不再同步已删除的 `deviceInfo`）。
  - 增强 `createAddNodeDataBindingCommand`：支持可选 `relativeVisual?: Partial<DataBindingItem["relativeVisual"]>`、`showLabel?: boolean`，并提供纯函数 `computeNextDataBindingPosition(node, existingBindings)` 计算不重叠的默认落点（优先在节点上方按行/列错开排布，避开已有测点位置）。
  - 升级 `createUpdatePipeStyleCommand`：支持原子设置/清除 `flowBinding` 与 `flowSpeedBinding`（含目标连接与端点合法性校验）。
- **数据源引用保护与剪贴板（`references.ts`、`workspace.ts`、`clipboard.ts`）**：
  - 清理 `dataDisplayCount` 占位，改为准确追踪 **节点设备绑定引用 (`bindingCount`)** 与 **管道流向/速度绑定引用 (`pipeBindingCount`)**。
  - 删除 `DataConnection` 时，若仍被任何节点或管道引用，拒绝删除并给出明确提示（列出引用的节点/管道名称）。
  - 复制/粘贴管道时，自动收集其 `flowBinding` / `flowSpeedBinding` 引用的连接，在目标文档中按结构去重或分配新连接 ID 并重映射引用。
- **运行态投影与宿主 `bindingValues` 保留（`runtime-bridge.ts`、`requiredBindingKeys.ts`）**：
  - `collectBoundDataConnectionIds(snapshot)` 同时收集 `dataSources.bindings` 与管道 `flowBinding` / `flowSpeedBinding` 引用的且已配 `deviceRealtime` 的连接 ID。
  - `projectDataSourceRuntimeValues` 扩展返回 `pipeBindingValues`（或按 `pipeNodeId` 隔离的 `{ flow?: BindingRuntimeValue; speed?: BindingRuntimeValue }`），优先使用所属 `connectionId` 的实时值，同 `deviceId` 继承宿主 `hostBindingValues` 叠加，彻底消除跨连接 `deviceId` 冲突。
  - `collectRequiredBindingKeys(doc)` 收集 `dataSources.bindings[node.id].deviceId + binding.propertyId` 以及管道 `flowBinding` / `flowSpeedBinding` 的 `deviceId:propertyId`，保持宿主推送契约稳定。
  - `runtime-bridge.ts` 中的属性发现类型不再依赖已删除的 `catalog/bindingCatalog.ts`，直接输出自包含的 `DiscoveredDeviceRealtimeProperty`（含 `key`、`label`、`source`、`valueType`、`unit`、`value` 当前样例值、`enumEntries`）。

### 3. 画布交互与编辑态反馈（`packages/editor-core/src/stage`）

- **彻底移除规则渲染**：删除 `runtimeVisualRules.ts`、节点 `statusFillRect` / `statusStrokeRect` 与 `blinkInterval` 定时循环。
- **测点纯文本渲染与 `showLabel` 支持（`bindingText.ts`、`nodeRenderer.ts`）**：
  - 保持纯 `Konva.Text` 渲染；每个 `Konva.Text` 携带稳定的 `bindingId` 元数据，便于指针命中检测。
  - `formatBindingRuntimeText` 支持两种模式：
    - `display` 模式：使用运行态实时值 + 枚举文案（未命中显示 `--`）；
    - `edit` / `preview` 模式：若提供了编辑态实时样例值（`editPreviewValues` / `editPreviewEnumLabels`），直接按真实精度/单位/枚举文案预览；否则回退 `--`。
  - 遵循 `format.showLabel !== false` 决定是否拼接 `${propertyName}: `。
- **画布测点子选中与直接拖拽（`input.ts`、`selection.ts`、`stageUi.ts`）**：
  - 扩展 `StageHandle` 与 `CreateStageOptions`：
    - `SelectedBindingTarget = { nodeId: string; bindingId: string } | null`
    - `StageHandle.setSelectedBinding(target: SelectedBindingTarget)`
    - `StageHandle.setEditBindingOverlays(payload)`（编辑态设备名角标映射 + 缺失字段高亮集合 + 编辑态样例值/枚举标签）
    - `CreateStageOptions.onBindingSelectionChange?: (target: SelectedBindingTarget) => void`
    - `CreateStageOptions.onBindingPositionCommit?: (payload: { nodeId: string; bindingId: string; x: number; y: number }) => void`
  - **交互规则（仅 `edit` 模式 + `SELECT` 工具）**：
    - 悬停测点文本：在 `uiLayer` 绘制浅色虚线外框，鼠标切换为 `grab`。
    - 单击测点文本：选中所属主节点并设置子选中 `selectedBinding = { nodeId, bindingId }`；隐藏主节点 `Transformer`（保留主节点虚线外框表明归属关系），在 `uiLayer` 绘制测点高亮选中框。
    - 拖拽测点文本：实时在节点本地坐标系下换算增量（正确逆变换节点旋转与缩放），仅平移该测点 `Konva.Text` 预览；松手时若位置发生变化，触发 `onBindingPositionCommit` 提交单次可撤销 `patchNodeDataBinding`；按 `Escape`、切模式/工具或文档替换时立即还原预览。
    - 按 `Escape`（无拖拽时）：退出测点子选中回到主节点选中；按 `Delete` / `Backspace`：由壳层快捷键删除当前子选中的测点（而不是删掉整个设备组件！）。
    - 点击主节点本体或其他空白处：清除测点子选中。
- **编辑态设备名角标与 PNG 导出洁净**：
  - 仅在 `edit` 模式、且节点处于悬停或选中状态时，在 `uiLayer` 渲染一个轻量设备名标签（如 `1号水泵`）；
  - `uiLayer` 辅助覆盖层全部注册进 `exportPng.ts` 的 `getTransientHiddenNodes`，确保导出 PNG 与 `display` 模式绝对干净，不出现任何编辑态角标、虚线框或缺失字段提示。

### 4. Vue 与 React 双壳层 UX 规范（ADR-0069 一致体验）

- **公共契约清理**：
  - `EditorShell.vue` / `ReactEditorShell.tsx` 移除 `bindingCatalog` prop、`ObservedBindingIndex` 与 `BindingValidationSession`；
  - 壳层内部新增瞬态 UI 状态 `selectedBinding: { nodeId: string; bindingId: string } | null`（不进文档，选中节点变化、节点被删、测点被删或退出 edit 模式时自动清空）。
  - 壳层维护轻量会话级缓存：`deviceNameByConnectionAndDevice`（随 `deviceList` 读取自动填充）与编辑态 `deviceRealtime` 样例值（随 `CoreDataService` 读取自动投影到 Stage）。
- **右侧属性面板双 Tab（`NodePropertiesPanel`）**：
  - 选中单个可绑定节点或管道时，节点名称下方展示分段 Tabs：**「数据」** | **「样式」**。
  - **智能默认 Tab 逻辑**（仅在切换选中节点或进入测点子选中时触发，用户手动切 Tab 后保持当前选择）：
    - 进入测点子选中 → 强制在「数据」Tab 显示测点专属配置视图；
    - 选中 `hvac` / `electrical` / `sensor` 等设备物料，或任意已绑定设备节点 → 默认「数据」；
    - 选中未绑定的 `basic_shape`（矩形/圆/多边形/单行文本/多行文本）→ 默认「样式」；
    - 选中 `pipe_path`：已开启流向动画或已绑流向/速度数据时默认「数据」，否则默认「样式」。
  - 「样式」Tab 包含：外观、几何、连接端口（管道为线色/线宽/虚线/圆角/箭头 + 升级连接）。
- **组件「数据」Tab — 第 1 步：绑定设备**：
  - **0 个就绪数据源**：显示清晰引导卡 + 主按钮「去配置数据源」（一键展开左侧数据源面板）。
  - **1 个就绪数据源**：默认自动选中该数据源，不要求用户先选数据源下拉框，直接展示虚拟化搜索设备选择器 `DeviceSelect`（保留小字标明当前数据源名与刷新按钮）。
  - **多个就绪数据源**：展示紧凑的数据源下拉框 + `DeviceSelect`。
  - **已绑定状态卡片**：展示设备名（+ 小号 `deviceId`）、数据源名、「更换设备」按钮（展开/聚焦选择器，选定新设备前原绑定不变）与「解除绑定」按钮。
  - **解除绑定确认**：若组件已有 ≥1 个测点，按钮触发内联/轻量二次确认（“解除绑定将同时清空当前 X 个测点，可通过 Ctrl+Z 撤销”），确认后单步原子解绑并清空测点；无测点时直接解绑。
- **组件「数据」Tab — 第 2 步：勾选测点**：
  - 绑定设备后自动单次触发 `readDeviceEndpoint(connectionId, "deviceRealtime")`（优先复用缓存，提供手动刷新按钮与加载/错误重试状态）。
  - 顶部带本地搜索框，下方展示设备全部数据项复选框清单（`运行状态` 置顶，其后按 `device.data[]` 顺序）：
    - 每行显示：`[✓]` 复选框 + 字段中文名（`desc`）+ 实时样例值（如 `26.4 °C` / `运行中`）+ 已挂载项的「配置/定位」图标按钮（点击即子选中该测点并进入专属视图）。
    - **1 对 1 规则**：勾选未挂载项 → 计算不重叠落点并新增测点；取消勾选 → 移除对应测点。
  - **换绑缺失校验**：若当前节点存在 `propertyId` 不在新设备最新 `deviceRealtime` 字段中的测点，在列表顶部展示温和的黄色/红色提醒卡，每条缺失测点提供「更换数据项」与「删除」快捷按钮。
- **测点专属配置视图（子选中态）**：
  - 顶部返回栏：`← 返回组件` + `组件名 · 设备名`。
  - **常用 4 项默认外露**：
    1. 数据项下拉选择（带名称、单位与样例值；已挂载到其他测点的字段标注“已挂载”避免重复）；
    2. 显示名称输入框 + 「显示名称」开关（`format.showLabel`）；
    3. 字号 + 文字颜色（紧凑同行）；
    4. 画布显示开关（`relativeVisual.visible`）。
  - **折叠区「更多格式与位置」**：小数精度、单位、前缀、后缀、对齐方式、字体、X / Y 坐标。
  - 底部「删除此测点」危险轮廓按钮。
- **管道「数据」Tab**：
  - 总开关：「开启流向动画」（`flowEnabled`）。
  - **方向控制卡片**：
    - 独立 `DataFieldPicker`（数据源 → 设备 → 数据项；单就绪数据源自动选中；支持一键清除）。
    - 选定数据项后，依据该字段元信息自动适配正向/反向配置控件：
      - 含 `valueEnum` 或 `runningStatusEnum`：展示可点选的中文选项芯片（如「运行中」「离线」），互斥高亮「正向」/「反向」；
      - `valueType === "boolean"`：展示「是 (true)」「否 (false)」点选芯片；
      - 其他数值/字符串或接口离线：展示简洁的值标签输入（支持逗号或回车添加）。
  - **速度映射卡片**：
    - 速度模式切换（固定速度 / 跟随数据项）；
    - 跟随数据项模式展示独立 `DataFieldPicker`（高亮数值型字段并提示非数值字段不会驱动速度）+ 最大速度上限输入。
- **图层面板反馈**：
  - 在 `MaterialPanel` 的图层列表项中，为已绑定设备的节点展示紧凑设备名徽章（优先显示已知设备名，回退 `deviceId`）。

### 5. Agent 协议与执行器

- 从 `packages/agent-protocol/src/schemas.ts`（`queryNodes` 的 `fields` 枚举及返回结构）、`packages/editor-agent/src/tool-port.ts` 与 `packages/editor-agent/src/editor-tool-executor.ts` 中移除 `runtimeStyle`。
- 本次不新增 Agent 设备/测点写工具（聚焦编辑器人工交互重构，后续如需要可按独立需求扩展）。

### 6. Playground、ADR 与文档

- 删除 `apps/shared/bindingCatalogDemo.ts` 及两端 playground 对 `bindingCatalog` 的演示接线。
- 更新两端 playground 的默认样例文档与 `shellAcceptance` 脚本至 Schema v5，接入本地标准 IoT 模拟服务（`scripts/local-data-source-server.mjs`）开箱演示。
- 新增 `docs/adr/0078-schema-v5-unified-data-binding-and-visual-rules-removal.md`（明确记录取代 ADR-0071 并演进 ADR-0077），同步更新 `GLOSSARY.md`、`docs/schema.md`、`docs/data-protocol.md`、`docs/integration.md`、`docs/integration-react.md`、`docs/architecture.md`、`docs/decisions.md`、`docs/interactions.md` 与 `docs/examples/react-core/`。

## Testing Decisions

- **分层覆盖与每票全绿**：每个拆分票完成后均须通过受影响包单测、全仓 `pnpm typecheck`、`pnpm lint` 与 `pnpm format:check`（遵循 `AGENTS.md`，重型 `typecheck` 与全量 `vitest` 串行运行）。
- **`@ek-aiot/2d-editor-core`**：
  - Schema v5 校验与 v1/v2/v3/v4 → v5 自动迁移（v4 合法绑定保留、旧 `runtimeStyle` / `deviceInfo` / 孤立 `dataBindings` / 旧 `flowBindingKey` 静默剥离）；
  - 原子解绑同时清空测点及撤销/重做；
  - 测点自动错开排布与 1:1 唯一性行为；
  - 管道结构化 `flowBinding` / `flowSpeedBinding` 校验、数据源引用保护、剪贴板连接重映射与多源同名 `deviceId` 隔离投影；
  - Stage 测点子选中、带旋转/缩放的拖拽坐标换算、`Escape` 取消还原、`exportPng` 不含编辑态角标与虚线框。
- **`@ek-aiot/2d-editor` 与 `@ek-aiot/2d-editor-react`（双壳层公开组件测试）**：
  - 智能 Tab 默认切换、0 源跳转、单源自动选中、多源切换、绑定/换绑/解绑轻确认与撤销；
  - 复选框速挂测点、搜索过滤、换绑缺失字段提示与快捷修复、点击测点进入专属视图、`← 返回组件`、常用/折叠区编辑与 `Delete` 快捷键；
  - 管道独立流向与速度 `DataFieldPicker`、枚举/布尔标签点选、展示态实时流向与速度驱动；
  - 图层面板绑定徽章与编辑态样例预览。
- **端到端浏览器验收**：启动本地模拟服务 + Vue & React playground，在亮/暗主题与窄屏下真机验证全流程与视觉呈现。

## Ticket Breakdown

| 编号 | Ticket | 依赖 | 核心交付 |
| --- | --- | --- | --- |
| 01 | [01-schema-v5-cleanup-and-binding-contract.md](./issues/01-schema-v5-cleanup-and-binding-contract.md) | None | Schema v5 升级、v1–v4 迁移、视觉规则与旧 `catalog`/`deviceInfo` 全量清理、管道结构化绑定、原子解绑、Agent 投影清理与壳层编译对齐 |
| 02 | [02-stage-measurement-point-drag-and-edit-feedback.md](./issues/02-stage-measurement-point-drag-and-edit-feedback.md) | 01 | Stage 测点悬停/子选中/画布直接拖拽、非重叠自动排布、编辑态设备名角标与实时样例预览、`exportPng` 洁净隔离 |
| 03 | [03-right-sidebar-tabs-and-device-binding-ux.md](./issues/03-right-sidebar-tabs-and-device-binding-ux.md) | 01 | Vue/React 右侧「数据 / 样式」智能双 Tab、傻瓜式第 1 步设备绑定（单源自动选、0 源跳转、解绑轻确认）、图层面板绑定徽章 |
| 04 | [04-checkbox-measurement-points-and-point-inspector.md](./issues/04-checkbox-measurement-points-and-point-inspector.md) | 02, 03 | Vue/React 第 2 步复选框速挂测点（含样例值与搜索）、换绑缺失校验修复、测点子选中专属配置视图与画布拖拽/快捷键联动 |
| 05 | [05-pipe-flow-and-speed-data-source-binding.md](./issues/05-pipe-flow-and-speed-data-source-binding.md) | 01, 03 | Vue/React 管道「数据」Tab、独立流向/速度数据源选择器、枚举/布尔标签点选、展示态按需订阅与多源隔离、数据源面板引用展示 |
| 06 | [06-playground-docs-adr-and-e2e-acceptance.md](./issues/06-playground-docs-adr-and-e2e-acceptance.md) | 04, 05 | Playground 演示重构、ADR-0078 与文档/术语表更新、中英文文案终审、全仓验证与双壳层浏览器端到端验收 |
