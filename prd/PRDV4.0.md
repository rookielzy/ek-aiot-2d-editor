# PRDV4.0 需求文档（自由折线管道 + Runtime 数据通信标准 + 官方 Connector）

> 版本：PRDV4.0（增量 PRD；基线见 `prd/PRDV3.0.md`）  
> 输入：`research/202603161733Research.md`、`plans/202603162018Plan.md`、`docs/**`、`packages/editor/src/**`  
> 日期：2026-03-16

## 1. Scope and Framing（边界与前提）

### 1.1 产品目标（What / Why）

- 管道表达升级：在保持 v3“正交体验默认”的前提下，让管道可表达**任意折线（polyline）**，满足更自由的工艺走线与现场图纸复刻
- 集成维护升级：提供**统一的 runtime 数据通信标准**（HTTP 轮询 / WebSocket），降低客户接入成本与后续维护成本
- 架构目标：不破坏现有“JSON store + stage patch”模型；EditorShell 继续保持“渲染/交互组件”，数据通信能力以**官方 connector** 形式提供

### 1.2 成功指标（Success Metrics，验收型指标）

- 管道闭环：
  - `draw-pipe`：同一条管道可混合正交段与斜线段；可完成创建→吸附→导入导出→PNG 导出
  - `edit-pipe`：自由折线管道可完成“顶点拖拽 / 插点 / 删点”完整编辑闭环
  - 兼容：v3 正交管道的默认编辑体验不变（corner handles + dogleg 插入/删除）
- 数据通信闭环：
  - HTTP 轮询 connector 与 WebSocket connector 可在宿主侧稳定运行，持续输出 `bindingValues`
  - 有清晰统一的协议文档（runtime protocol v1），客户按标准即可接入
  -（可选但强建议）可从 `EditorDocument` 推导 `requiredBindingKeys[]`，辅助宿主“按需订阅/轮询”

### 1.3 明确不做（Out of Scope / Non-goals）

- 曲线编辑：自由钢笔 / Bézier / path 曲线编辑器
- 角度吸附：45°/多角度 snapping
- EditorShell 内置联网（props 配置即可连后端）
- 修改 `EditorDocument` 结构/字段集（本轮只做 runtime 协议 + connector；schemaVersion/migration 不在范围）

### 1.4 硬约束（Hard Constraints，必须满足）

- Store（Pinia）只存可序列化 JSON；禁止 Konva 实例进入 store
- 单向数据流：Store 权威；Stage 仅回流 patch / tool result；不直接改 store
- `bindingValues` 继续作为宿主 runtime-only 输入；不进入 `EditorDocument`
- 管道仍按 **node-like object** 建模；不引入 top-level `edges[]`
- `preview` 维持静态只读预览；运行态真实值与动画仅 `display` 消费
- 包形态不变：`@ek-aiot/2d-editor` ESM only；`vue/pinia/konva` peerDependencies；不强引入新三方依赖

### 1.5 关键风险（Known Risks / Tech Debt）

- 交互复杂度上升：pipe 的 draw/edit 状态机从“正交专用”扩成“正交 + 自由 polyline”
- 体验风险：正交用户 muscle memory；必须保证默认行为仍为 v3 正交
- 性能风险：connector 若高频推送 `bindingValues`，`setBindingValues()` 会触发文本/规则刷新；需节流合并

## 2. 目标用户与核心旅程（Users & Journeys）

### 2.1 目标用户

- 组态 / 实施：画设备布局、画工艺管线（含斜线/斜走线）、配置运行态规则
- 平台集成（前端）：嵌入编辑器；选择 HTTP 轮询或 WebSocket 接入 runtime 数据；按标准协议维护
- 业务查看：display 下看实时值、看流向与告警表达、导出 PNG

### 2.2 核心旅程（v4）

- 编辑旅程 A：进入 `draw-pipe` → 默认正交 click-click → 按住 Shift 临时切到自由折线加一段斜线 → 继续正交/自由混合 → 完成绘制 → 导出 JSON
- 编辑旅程 B：进入 `edit-pipe` → 选中自由折线管道 → 拖拽端点/中间点微调走线 → 双击线段插点 → 双击点删除 → 导出 PNG
- 集成旅程 C：宿主引入官方 connector → 通过协议 v1 获取 snapshot/patch → 合并为 `bindingValues` → `EditorShell mode="display"` 渲染真实值与动画

## 3. 核心需求层级列表（Hierarchical Feature List）

| L1 领域（Domain）             | L2 模块（Module）         | L3 功能（Feature）       | L4 子功能（Sub-feature）                                | 功能描述（Description）                                                             | 备注（Notes）                                   |
| ----------------------------- | ------------------------- | ------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------- |
| 1. 拓扑表达升级（M1/M2）      | 1.1 自由管道绘制          | 1.1.1 约束切换           | 默认正交；按住 Shift = 自由                              | 同一条管道允许混合正交段与斜线段（polyline）                                         | 不做角度吸附；只做“正交约束 on/off”            |
|                               |                           | 1.1.2 自由吸附            | x/y 双轴吸附（自由）                                     | 吸附开启时，自由模式下点位可同时吸附网格与节点 bbox 边/中线（x/y 都可命中）           | 正交模式仍保持轴向吸附，避免段偏斜             |
|                               | 1.2 自由管道编辑          | 1.2.1 handles 策略       | 正交：corner；polyline：全点（含端点）                   | 正交管道保持 v3 corner handles；自由折线管道显示所有顶点 handles，端点可拖拽          | pipe 类型判定以当前 points 形态为准            |
|                               |                           | 1.2.2 顶点拖拽            | 正交默认保持正交；Shift 临时自由                         | 正交管道拖拽拐点默认保持正交（v3 行为）；按住 Shift 可自由拖拽（产生斜线段，转 polyline） | 保持 v3 默认体验                                |
|                               |                           | 1.2.3 插点/删点（polyline） | 双击线段插点；双击 handle 删点                           | 自由折线管道：双击线段在最近线段投影点插入顶点；双击顶点 handle 删除该点（≥2 点约束） | 不引入“点选择态”；不做复杂编辑 UI              |
| 2. Runtime 数据通信（M3）     | 2.1 统一协议（v1）         | 2.1.1 message shape      | snapshot/patch/error                                     | 定义统一 JSON 协议；`bindingValues` 的唯一数据源可来自 HTTP/WS，但格式一致             | 版本字段 `v=1`；值类型固定                      |
|                               |                           | 2.1.2 WS subscribe        | subscribe/unsubscribe                                    | WebSocket 支持按 keys 订阅/取消订阅                                                   | keys 基于 `deviceId:propertyId`                 |
|                               | 2.2 官方 Connector         | 2.2.1 HTTP 轮询           | start/stop；节流；错误回调                               | 宿主可用轮询 connector 获取 snapshot/patch 并输出合并后的 `bindingValues`             | 不内置到 EditorShell                             |
|                               |                           | 2.2.2 WebSocket           | start/stop；重连/backoff；节流                           | 宿主可用 WS connector 订阅 keys 并持续接收 patch/snapshot，输出 `bindingValues`        | 支持重连；指数回退上限                           |
|                               | 2.3 按需订阅（可选）       | 2.3.1 keys 提取器         | `collectRequiredBindingKeys(doc)`                        | 从 `EditorDocument` 推导需要的 binding keys（测点文本/规则/pipe flow/speed）           | 降低“订阅全量”维护成本                           |
| 3. 文档与集成（M4）           | 3.1 Docs                  | 3.1.1 data-protocol 文档  | `docs/data-protocol.md`                                  | 写清 HTTP/WS 接入标准、payload 示例、错误语义、节流建议                               | 面向客户；可直接作为接入规范                     |
|                               |                           | 3.1.2 integration 更新     | `docs/integration.md` 链接与示例                         | 增加 connector 使用示例：connector → bindingValues → EditorShell(display)             | EditorShell props 契约不变                        |
|                               | 3.2 交互口径更新           | 3.2.1 interactions 更新    | draw/edit-pipe 新交互说明                                | 更新 Shift 约束切换、polyline 插点/删点交互说明                                        | 避免实现/文档漂移                                |

## 4. 功能优先级评估（Priority Table）

> 方法：MoSCoW + 里程碑。  
> 原则：先兑现“自由折线可画可改”，再兑现“标准协议 + connector 可接可用”，最后收口 docs。

| 功能（Feature）                            | Method | 优先级 | 成本 | 依赖                                 | 里程碑 | 依据（Rationale）                               |
| ------------------------------------------ | ------ | ------ | ---- | ------------------------------------ | ------ | ---------------------------------------------- |
| draw-pipe Shift 自由折线（含双轴吸附）     | MoSCoW | Must   | M    | stage tool state / snapping          | M1     | 核心价值：让管道更自由；且不破 v3 默认正交      |
| edit-pipe polyline handles + 顶点拖拽      | MoSCoW | Must   | L    | stage vertex system                  | M2     | 没有编辑能力，自由绘制不可用                   |
| polyline 插点/删点（双击线段/双击 handle） | MoSCoW | Must   | M    | polyline 线段命中/投影               | M2     | 复杂走线必须能细调                             |
| Runtime 协议 v1（TS 类型 + 文档）          | MoSCoW | Must   | M    | docs + parse/validate                | M3     | 统一标准；客户可按规范接入                     |
| HTTP 轮询 connector                        | MoSCoW | Must   | M    | fetch + 协议解析                     | M3     | 覆盖多数存量系统                               |
| WebSocket connector（含重连/backoff）      | MoSCoW | Must   | M    | WebSocket + 协议解析                 | M3     | 覆盖实时推送场景                               |
| keys 提取器 `collectRequiredBindingKeys`   | MoSCoW | Should | S    | schema 遍历                          | M3/M4  | 按需订阅；显著降低维护成本                     |
| docs/interactions + docs/integration 更新  | MoSCoW | Must   | S    | 产品定案                             | M4     | 避免后续集成方误用；保证交付可落地             |

## 5. 数据模型与协议草案（Drafts）

### 5.1 EditorDocument（不变）

- `schemaVersion=1`（保持 v3 策略）
- pipe 仍为 `NodeInstance`（`type="pipe_path"` + `geometryData.kind="pipe_path"`）
- 本轮不新增/修改 `EditorDocument` 字段集

### 5.2 Runtime 数据通信协议 v1（建议稿）

> 目标：统一 HTTP/WS 的 payload shape；宿主按协议把数据转成 `bindingValues` 喂给编辑器。

#### 值类型

- `BindingRuntimeValue = string | number | boolean | null`
- `BindingValues = Record<string, BindingRuntimeValue>`

#### key 规范

- 统一 key：`deviceId:propertyId`
- 节点类（测点文本 / visualRules）：按 schema 生成 key
- 管道类（flow/speed）：沿用现有字段（`flowBindingKey/flowSpeedBindingKey`），要求也遵循同一 key 格式（仅 trim；不做结构化校验）

#### message shape（JSON）

```ts
export type BindingValuesServerMessageV1 =
  | { v: 1; kind: "snapshot"; ts?: number; values: BindingValues }
  | { v: 1; kind: "patch"; ts?: number; values: Record<string, BindingRuntimeValue> }
  | { v: 1; kind: "error"; ts?: number; message: string; code?: string };

export type BindingValuesClientMessageV1 =
  | { v: 1; kind: "subscribe"; ts?: number; keys: string[] }
  | { v: 1; kind: "unsubscribe"; ts?: number; keys: string[] };
```

语义：

- `snapshot`：全量状态；connector 内部用其替换当前 `BindingValues`
- `patch`：增量更新；connector 内部 merge 覆盖同 key（允许 value 为 `null`）
- `error`：非致命（默认不强制断连）；宿主可按 code 做提示/告警

## 6. 模块划分与覆盖校验（Organizer Checks）

1. 模块分层是否合理：**合理**

- 把“编辑器交互升级（pipe polyline）”与“宿主接入能力（connector/protocol）”拆分，符合现有架构边界（EditorShell 不联网）。

2. 覆盖是否完整：**基本完整**

- 已覆盖：draw/edit polyline、插点删点、HTTP/WS、协议文档、按需 keys
- 仍需实现期细化：polyline 线段命中阈值、点删除防呆（≥2 点）、connector 默认节流值

3. 优先级是否合理：**合理**

- M1/M2 先兑现可画可改；M3 提供标准与 connector；M4 收口 docs，避免交付碎片化。

## 7. 验收标准（按里程碑）

### M1（自由折线可画）

- `draw-pipe` 默认正交；按住 Shift 可自由折线；允许混合段
- 吸附开启时：
  - 正交：保持轴向吸附
  - 自由：允许 x/y 双轴吸附
- 完成/取消：Enter/双击完成；Esc 取消；完成后回到 select
- 导入/导出 JSON、Undo/Redo、PNG 导出不回归

### M2（自由折线可改）

- `edit-pipe`：
  - 正交 pipe：保持 v3 corner handles + dogleg 插入/删除默认体验
  - polyline pipe：显示所有顶点 handles（含端点）；端点可拖拽
- polyline 双击交互：
  - 双击线段：插入顶点
  - 双击顶点 handle：删除该点（保证 `points.length >= 2`）

### M3（协议 + connector 可用）

- 协议文档（v1）清晰：snapshot/patch/error + WS subscribe/unsubscribe
- HTTP 轮询 connector：
  - start/stop 可控；错误可回调；可配置 headers/token
  - 支持节流合并（避免高频 setBindingValues）
- WebSocket connector：
  - start/stop；subscribe/unsubscribe；断线重连/backoff
  - 支持节流合并

### M4（文档闭环）

- `docs/data-protocol.md` 输出完成（可直接给客户作为接入规范）
- `docs/integration.md` 增补 connector 示例与链接
- `docs/interactions.md` 更新 Shift 约束切换与 polyline 插点/删点口径

## 8. 定案记录（本稿建议 / 已确认）

- Shift 语义：默认正交；按住 Shift = 自由
- polyline 删点：双击 handle 删除
- polyline 端点：端点可拖拽
- 数据通信：只做官方 connector + 统一协议；EditorShell 不内置联网；不改 EditorDocument

## 9. Open Questions / Assumptions / Out of Scope

### Assumptions

1. 宿主能够提供 fetch/WebSocket 的运行环境（浏览器为主）；SSR 场景由宿主侧做 client-only
2. 后端可按协议输出 snapshot/patch，或宿主可通过 `parseMessage` 适配后端格式

### Out of Scope

1. 曲线管道
2. 角度吸附（45°/多角度）
3. EditorShell 内置联网与连接管理

