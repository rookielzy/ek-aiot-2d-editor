# PRDV2.0 需求文档（嵌入式 2D Editor：效率 / 预览 / 展示）

> 版本：PRDV2.0（增量 PRD；基线见 `prd/PRDV1.0.md`）  
> 输入：`plans/202603051000Plan.md`、`research/202603050938Research.md`、`research/202603051028Research.md`  
> 日期：2026-03-05

## 1. Scope and Framing（边界与前提）

### 1.1 产品目标（What / Why）

- 交付形态：嵌入式组件；宿主可 **编辑 / 预览 / 展示**
- 近期重心：**画图生产效率**（对齐/图层/批量操作/快捷键/视角辅助）
- 中后期重心：**运行时大屏**（外部数据注入、实时刷新；编辑态/预览态分离）

### 1.2 成功指标（Success Metrics，若无数据则先用“验收型指标”）

- 编辑效率：多选对齐/分布/图层/可见性/微移可用；常见操作“无需手工拖拽对齐”
- 可嵌入：宿主可切只读；可隐藏面板；可禁用热键；不破现有集成方式
- 展示刷新：注入实时值后，文本渲染稳定；≤300 节点、values 更新间隔 ≤ 1s 无明显卡顿
- 稳定性：同页多实例不串状态；文本编辑不被 nodes 更新打断（目标：M4 解决）

### 1.3 明确不做（Out of Scope / Non-goals）

- 节点连线引擎（明确不做）
- 多人实时协同、复杂动画、多图表关联路由（沿用 v1 的非目标）

### 1.4 硬约束（Hard Constraints，必须满足）

- Store（Pinia）只存可序列化 JSON（禁止 Konva 实例进入 store）
- 单向数据流：Store 权威；Stage 仅回流 patch（selection/visual/text）
- 包形态：`@ek-aiot/2d-editor` ESM only；`vue/pinia/konva` peerDependencies
- Tailwind：包不产 CSS；消费方扫描源码/产物生成样式

### 1.5 关键风险（Known Risks / Tech Debt）

- `setNodes()` 全量重建：大量节点/高频输入卡顿；文本 overlay 可能被 finish
- 多实例隔离：同 Pinia 下多 `EditorShell` 共享 store（需 M4 解决）

## 2. 目标用户与核心旅程（Users & Journeys）

### 2.1 目标用户

- 组态/实施：画拓扑底图、设备布局、标注测点
- 平台集成（前端）：把编辑器嵌入到宿主系统；控制 edit/preview/display；注入运行时数据
- 业务查看：只读浏览、缩放漫游、导出图片（宿主侧入口）

### 2.2 核心旅程（v2）

- 编辑效率（M1/M1.1）：多选 → 对齐/分布/等宽高 → 图层调整 → 隐藏/显示 → 键盘微移 → fit/reset
- 嵌入预览（M2）：宿主切 `preview` + `canvas-only`；禁编辑但保留 pan/zoom + 导出 PNG
- 运行时展示（M3）：宿主切 `display`；注入 `bindingValues`；格式化正确；刷新稳定；导出 PNG 呈现实时值
- 基础建设（M4）：同页多实例隔离；nodes 更新不再全量重建（性能/稳定）

## 3. 核心需求层级列表（Hierarchical Feature List）

| L1 领域（Domain）   | L2 模块（Module）              | L3 功能（Feature）      | L4 子功能（Sub-feature）             | 功能描述（Description）                                                  | 备注（Notes）                             |
| ------------------- | ------------------------------ | ----------------------- | ------------------------------------ | ------------------------------------------------------------------------ | ----------------------------------------- |
| 1. 编辑效率（M1）   | 1.1 多选几何                   | 1.1.1 对齐              | 左/右/上/下/水平中/垂直中            | ≥2 节点批量修改 `visual.x/y/width/height` 实现对齐                       | rotation≠0：按未旋转框（v2 定案）         |
|                     |                                | 1.1.2 分布              | 水平间距/垂直间距                    | ≥3 节点按 x/y 排序做等距分布                                             | 排序 tie-break 需确定；仅改 x/y           |
|                     |                                | 1.1.3 等宽高            | 等宽/等高/等宽高                     | 批量匹配尺寸（width/height）                                             | 不做多选 transformer                      |
|                     | 1.2 图层（zIndex）             | 1.2.1 置顶/置底         | 置顶/置底                            | 单选/多选调整渲染层级                                                    | 需要确定“归一化策略”保证确定性            |
|                     |                                | 1.2.2 上移/下移         | 上移/下移                            | 单选/多选在排序序列中交换层级                                            | 建议 swap + 重算连续 zIndex               |
|                     | 1.3 可见性                     | 1.3.1 visible           | 单选 toggle                          | 控制 `visual.visible`                                                    | 导出 JSON 可还原                          |
|                     |                                | 1.3.2 批量显隐          | show/hide                            | 多选批量隐藏/显示                                                        | 可选热键：H / Shift+H                     |
|                     | 1.4 键盘微移                   | 1.4.1 nudge             | 方向键                               | 方向键移动选中节点                                                       | Shift 加速；Alt 细粒度（可选）            |
|                     | 1.5 视角辅助                   | 1.5.1 视角按钮          | 放大/缩小/reset/fit                  | Toolbar 提供按钮；复用现有 clamp 逻辑                                    | fitToWorld 需 worldSize/viewport 计算     |
| 1.1 吸附（M1.1）    | 1.6 吸附与辅助线               | 1.6.1 吸附              | 网格/边缘/中心                       | 拖拽中计算 dx/dy，吸附到网格或其它节点参考线                             | 默认关闭；阈值/网格参数化                 |
|                     |                                | 1.6.2 辅助线            | guides 显示                          | 拖拽中展示参考线；结束隐藏                                               | 只在拖拽中生效                            |
| 2. 嵌入只读（M2）   | 2.1 模式与布局                 | 2.1.1 mode              | edit/preview/display                 | 同一套组件支持编辑、只读预览与运行态展示                                 | preview/display：不允许产生 store 写入    |
|                     |                                | 2.1.2 layout            | full/canvas-only                     | 宿主可隐藏左右面板，仅保留画布                                           | 嵌入式常用                                |
|                     | 2.2 交互开关                   | 2.2.1 热键开关          | hotkeys boolean                      | 宿主可禁用全局快捷键                                                     | 避免与宿主冲突                            |
|                     | 2.3 只读行为                   | 2.3.1 禁编辑            | 禁 DnD/Transformer/文本双击/属性编辑 | preview 只读渲染，保留 pan/zoom + 导出 PNG                               | Toolbar 仅保留必要按钮                    |
|                     |                                | 2.3.2 display（运行态） | 禁编辑 UI/只读渲染                   | display：默认 `canvas-only`；禁 selection 回流；保留 pan/zoom/export PNG | 承接 M3 的值注入                          |
| 2.x（可选）         | 2.4 Viewer（可选）             | 2.4.1 只读 Viewer       | 无 store 依赖                        | 宿主只展示时可更轻                                                       | 需评估 CanvasHost 与 store 解耦成本       |
| 3. 运行时展示（M3） | 3.1 值注入                     | 3.1.1 bindingValues     | push values map（方案 A）            | 外部注入 `{bindingKey -> value}` 更新文本                                | bindingKey：`deviceId:propertyId`（定案） |
|                     | 3.2 文本渲染                   | 3.2.1 格式化            | unit/precision/prefix/suffix         | 复用 binding.format 渲染 display text                                    | null/空值默认显示 `--`（与 v1 预览一致）  |
|                     |                                | 3.2.2 高频刷新          | batch update                         | 高更新频率下更新稳定、无明显卡顿                                         | ≤300 节点；values 更新间隔 ≤ 1s           |
|                     | 3.3 模式差异                   | 3.3.1 edit vs display   | 展示真实值                           | 编辑态显示配置预览；展示态显示真实值                                     | display 为第三态；独立于 preview          |
| 4. 基础建设（M4）   | 4.1 多实例隔离                 | 4.1.1 store factory     | create per instance                  | 同页多个编辑器互不串状态                                                 | 兼容旧用法                                |
|                     | 4.2 nodes 增量更新             | 4.2.1 diff update       | create/destroy/update                | 替代全量 `setNodes` 重建                                                 | 目标：文本 overlay 稳定、减少卡顿         |
|                     | 4.3 性能与稳定【暂不考虑实现】 | 4.3.1 性能基准          | node count / update rate             | 给出最低可用性能指标                                                     | ≤300 节点；values 更新间隔 ≤ 1s           |

## 4. 功能优先级评估（Priority Table）

> 方法：MoSCoW + 里程碑（数据不足时优先保证“主链路可交付”）。  
> 注：M4 为“技术债阻断项”，若 M1/M3 遇到性能/多实例需求，可能前置。

| 功能（Feature）                 | Method | 优先级 | 成本 | 依赖                     | 里程碑 | 依据（Rationale）                      |
| ------------------------------- | ------ | ------ | ---- | ------------------------ | ------ | -------------------------------------- |
| 多选对齐/分布/等宽高            | MoSCoW | Must   | M    | v1 多选选择              | M1     | 直接提升画图效率；典型高频操作         |
| 图层（zIndex）操作              | MoSCoW | Must   | M    | nodes visual.zIndex      | M1     | 处理遮挡关系；拓扑底图必需             |
| 可见性（visible）+ 批量显隐     | MoSCoW | Must   | S    | nodes visual.visible     | M1     | 大图整理必需；可配合图层               |
| 方向键微移（nudge）             | MoSCoW | Must   | S    | 全局 hotkeys             | M1     | 精细对齐；减少鼠标拖拽                 |
| 视角按钮（zoom/reset/fit）      | MoSCoW | Must   | M    | stage handle             | M1     | 大图编辑必需；降低学习成本             |
| 吸附 + 辅助线（默认关）         | MoSCoW | Should | L    | 拖拽循环改造             | M1.1   | 进一步提效；但实现量大且易“拖不准”     |
| 预览模式（preview，只读）       | MoSCoW | Should | M    | EditorShell/CanvasHost   | M2     | 宿主嵌入必需；提供“只读预览”态         |
| canvas-only 布局 + hotkeys 开关 | MoSCoW | Should | S    | UI 布局                  | M2     | 宿主适配成本下降；避免快捷键冲突       |
| 展示模式（display，运行态只读） | MoSCoW | Could  | M    | EditorShell/CanvasHost   | M3     | 运行态展示需要；与 preview 语义区分    |
| 运行时值注入（bindingValues）   | MoSCoW | Could  | L    | nodeRenderer/StageHandle | M3     | 大屏展示方向；依赖宿主数据源           |
| 多实例 store factory            | MoSCoW | Could  | L    | store 注入改造           | M4     | 嵌入式常见；解决“串状态”               |
| nodes 增量更新                  | MoSCoW | Could  | L    | stage 架构改造           | M4     | 性能/文本稳定性关键；支撑后续大屏/大图 |

## 5. 模块划分与覆盖校验（Organizer Checks）

1. 模块分层是否合理：**合理**

- 以用户价值链（编辑效率 → 嵌入只读 → 运行时展示 → 基础建设）拆分；与 Roadmap 一致。

2. 覆盖是否完整：**完整（关键定案已补齐）**

- 值注入：采用方案 A（`bindingValues` values map push）。
- 模式态：`edit / preview / display`（`display` 为第三态）。
- 空值/null：默认展示为 `--`（与 v1 预览 placeholder 一致）。
- 性能验收：≤300 节点；values 更新间隔 ≤ 1s。

3. 优先级是否合理：**合理**

- M1 直接兑现效率；M2 支撑嵌入；M3/M4 作为后续能力与技术债治理按需前置。

## 6. 验收标准（按里程碑）

### M1（编辑效率基础）

- ≥2 节点：对齐/分布/等宽高可用；Undo/Redo 正常；不影响导入导出
- 图层：置顶/置底/上移/下移可用；渲染顺序与 UI 一致
- visible：单选/多选切换生效；导出 JSON 后可还原
- 方向键微移：不干扰输入框；支持 Shift 加速
- 视角：reset/fit 按钮可用；wheel/space/右键 pan 不回归

### M2（预览模式 preview）

- preview：禁编辑；不触发 store 改动；宿主可选 canvas-only 布局；仍可 pan/zoom/export PNG

### M3（运行时数据渲染）

- display：能注入实时值（`bindingValues`）；precision/unit/prefix/suffix 格式化正确；≤300 节点、values 更新间隔 ≤ 1s 无明显卡顿

### M4（多实例 + 性能/稳定性）

- 多实例：同页多个 editor state 隔离
- 性能：节点数量上升时拖拽/编辑不明显卡顿；文本编辑不被 setNodes 打断

## 7. 定案记录（已确认）

- 值注入：方案 A（`bindingValues` values map push）
- 模式态：`edit / preview / display`（`display` 为第三态；运行态只读）
- 性能目标：≤300 节点；values 更新间隔 ≤ 1s
