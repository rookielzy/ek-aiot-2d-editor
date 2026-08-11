# PRDV3.0 需求文档（工业态语义表达：管道 / 流向 / 状态规则）

> 版本：PRDV3.0（增量 PRD；基线见 `prd/PRDV2.0.md`）  
> 输入：`research/202603121045Research.md`、`plans/202603121115Plan.md`、`docs/**`、`packages/editor/src/**`  
> 日期：2026-03-12

## 1. Scope and Framing（边界与前提）

### 1.1 产品目标（What / Why）

- 交付形态：继续保持嵌入式组件；宿主可 `edit / preview / display`
- 本轮重心：从“静态设备拓扑 + 测点文本”升级到“可表达连接关系与运行状态的工业态 2D 图”
- 编辑态目标：支持直接绘制管道/连接，不再依赖矩形/线条伪装工艺走线
- 展示态目标：支持流向动画、节点状态视觉规则，让图本身表达运行状态，而不只依赖文本数值
- 架构目标：在不破坏现有 JSON store + stage patch 模型的前提下完成升级，避免把 v3.0 做成一次 graph engine 重写

### 1.2 成功指标（Success Metrics，先用验收型指标）

- 编辑闭环：单条多段管道可完成“创建 → 调整 → 吸附 → 配样式 → 导入导出 → PNG 导出”完整流程
- 编辑效率：常见工艺连接可直接在编辑器内完成；无需再借助基础图元拼接伪装管线
- 展示表达：`display` 下流向动画与节点状态规则渲染正确；流向/停滞/反向状态可一眼识别
- 兼容性：现有 `schemaVersion=1` 文档可导入；导出文档保持 `schemaVersion=1`（通过可选字段扩展实现 v3 能力；不做 migration）
- 嵌入稳定：不破现有 `mode / layout / hotkeys / bindingValues / storeId` 集成方式
- 性能：中等规模画布（TBD：约 `300` 节点 + `50~100` 管道对象）下，`bindingValues` 更新间隔 ≤ `1s` 时无明显卡顿；最终口径以 playground 现场验证为准

### 1.3 明确不做（Out of Scope / Non-goals）

- 真正 graph 语义级 `edge / port / auto-route`
- 设备移动后，管道自动重布线 / 自动跟随
- 时间轴 / 关键帧动画编辑器
- 多人实时协同
- 复杂组件系统 / 复合 Symbol 系统
- 自由钢笔 / Bézier 曲线路径编辑器

### 1.4 硬约束（Hard Constraints，必须满足）

- Store（Pinia）只存可序列化 JSON；禁止 Konva 实例进入 store
- 单向数据流：Store 权威；Stage 仅回流 patch / tool result；不直接改 store
- `bindingValues` 继续作为宿主 runtime-only 输入；不进入 `EditorDocument`
- v3.0 的管道对象按 **node-like object** 建模，不引入 top-level `edges[]`
- `preview` 维持只读静态预览语义；运行态动画默认只在 `display` 播放
- PNG 导出仅导出当前帧；不输出 gif/video
- 包形态不变：`@ek-aiot/2d-editor` ESM only；`vue/pinia/konva` peerDependencies
- Tailwind 策略不变：包不产 CSS；样式由消费方生成

### 1.5 关键风险（Known Risks / Tech Debt）

- 交互复杂度上升：当前 stage 交互以“节点选择/拖拽/变换”为中心；加入绘制管道、顶点编辑后，状态机会明显扩展
- Schema 升级风险：`schemaVersion` 升级将牵动 codec、文档、导入兼容与旧 JSON 回放
- 动画性能风险：display 下新增 raf 动画循环，若无活动对象管理不当，可能增加无意义重绘
- 语义误解风险：v3.0 的管道是图元级表达，不是真正 topology edge；必须在 PRD 与 docs 中写清

## 2. 目标用户与核心旅程（Users & Journeys）

### 2.1 目标用户

- 组态 / 实施：画设备布局、画工艺管线、标注方向、配置状态规则
- 平台集成（前端）：把编辑器嵌入宿主系统，注入运行时数据，控制 edit/preview/display
- 业务查看：查看大屏、观察流向、识别报警/异常状态、导出截图

### 2.2 核心旅程（v3）

- 编辑旅程 A：选择“绘制管道” → click-click 形成正交折线 → 完成绘制 → 调整样式 → 与节点边缘/网格吸附对齐
- 编辑旅程 B：选中管道 → 拖动整体 / 拖动拐点 / 插入或删除中间点 → 微调走线 → 导出 JSON
- 配置旅程 C：选中节点/管道 → 配置 runtime 规则（颜色映射 / 流向状态 / 速度 / 显隐） → 切换 display 验证效果
- 展示旅程 D：宿主切 `display` → 注入 `bindingValues` → 管道按状态流动 / 反向 / 停止，节点按规则变色或弱化 → 导出 PNG 当前帧

## 3. 核心需求层级列表（Hierarchical Feature List）

| L1 领域（Domain）      | L2 模块（Module）        | L3 功能（Feature） | L4 子功能（Sub-feature）                 | 功能描述（Description）                             | 备注（Notes）                      |
| ---------------------- | ------------------------ | ------------------ | ---------------------------------------- | --------------------------------------------------- | ---------------------------------- |
| 1. 拓扑表达（M1/M2）   | 1.1 管道绘制             | 1.1.1 绘制工具     | `select / draw-pipe / edit-pipe`         | 顶栏提供绘制管道工具；进入独立编辑模式              | tool state 不进 `EditorDocument`   |
|                        |                          | 1.1.2 正交绘制     | click-click 多段折线                     | 创建横/纵向多段管道                                 | 不做自由曲线                       |
|                        |                          | 1.1.3 结束/取消    | Enter / DoubleClick / ESC                | 完成或取消当前绘制                                  | 完成后自动回到选择态               |
|                        | 1.2 管道编辑             | 1.2.1 整体移动     | group drag                               | 把整条管道当对象移动                                | 复用现有节点拖拽能力               |
|                        |                          | 1.2.2 顶点拖拽     | vertex handles                           | 允许拖拽拐点修改走线                                | v3 核心编辑能力                    |
|                        |                          | 1.2.3 拐点增删     | 插入 / 删除中间点                        | 优化复杂走线                                        | M2 收口                            |
|                        | 1.3 管道样式             | 1.3.1 基础样式     | 线宽 / 颜色 / 虚线 / 圆角                | 配置静态视觉表现                                    | `preview/display` 共用静态样式     |
|                        |                          | 1.3.2 方向标识     | 起点箭头 / 终点箭头                      | 用箭头表达单向语义                                  | 不等于真正 edge 语义               |
|                        | 1.4 管道吸附             | 1.4.1 网格吸附     | world grid                               | 创建/编辑点位时可吸附网格                           | 与现有 grid 对齐                   |
|                        |                          | 1.4.2 伪锚点吸附   | 节点边 / 中点                            | 点位可吸附到节点 bbox 边/中点                       | 不做端口系统                       |
| 2. 运行态视觉（M3）    | 2.1 管道动画             | 2.1.1 流向动画     | dash offset                              | 管道在 display 下可播放流向动画                     | 仅 display 默认播放                |
|                        |                          | 2.1.2 方向控制     | forward / reverse / stop                 | 根据 runtime value 控制方向与停止                   | key 规则沿用 `deviceId:propertyId` |
|                        |                          | 2.1.3 速度映射     | fixed / value                            | 动画速度可固定或由值映射                            | 首版可先 fixed                     |
|                        | 2.2 节点状态规则         | 2.2.1 颜色映射     | fill / stroke                            | 节点按布尔/阈值/枚举值变色                          | Must                               |
|                        |                          | 2.2.2 弱化规则     | opacity / visible                        | 异常、离线、关闭等状态可弱化/隐藏                   | Should                             |
|                        |                          | 2.2.3 告警效果     | blink                                    | 告警节点闪烁                                        | Could；避免首版过重                |
| 3. 配置与集成（M3/M4） | 3.1 Runtime 规则         | 3.1.1 规则绑定     | `deviceId:propertyId`                    | 管道与节点视觉规则继续复用现有 runtime key 体系     | 不新增第二套宿主输入协议           |
|                        | 3.2 模式语义             | 3.2.1 模式差异     | edit / preview / display                 | `edit` 配置、`preview` 静态只读、`display` 播放动画 | 保持 `preview != display`          |
|                        | 3.3 导出                 | 3.3.1 PNG 当前帧   | export current frame                     | 导出当前时刻画面                                    | 明确不做 gif/video                 |
| 4. 基础建设（M4）      | 4.1 Schema 策略/口径收口 | 4.1.1 文档版本     | `schemaVersion=1`                        | 不升级版本号；以可选字段扩展承载管道与 runtime 规则 | 仍强校验 v1；不做 migration        |
|                        | 4.2 Docs 对齐            | 4.2.1 文档更新     | schema / interaction / integration / faq | 同步更新 docs，避免实现/文档漂移                    | Must                               |

## 4. 功能优先级评估（Priority Table）

> 方法：MoSCoW + 里程碑。  
> 原则：优先保证“能画管道 + 能在 display 表达流向与状态”；真正 graph 语义延后。

| 功能（Feature）                            | Method | 优先级 | 成本 | 依赖                                | 里程碑 | 依据（Rationale）                        |
| ------------------------------------------ | ------ | ------ | ---- | ----------------------------------- | ------ | ---------------------------------------- |
| 正交管道绘制                               | MoSCoW | Must   | M    | stage tool state / schema 扩展      | M1     | v3 的最核心价值；没有它就没有“连接表达”  |
| 管道整体移动 + 选中 + 导入导出             | MoSCoW | Must   | M    | node-like object 建模               | M1     | 决定该能力是否真正进入主系统             |
| 管道基础样式（颜色/线宽/虚线/圆角）        | MoSCoW | Must   | S    | nodeRenderer 新 render 分支         | M1     | 没有样式能力，工艺表达不完整             |
| 顶点拖拽编辑                               | MoSCoW | Must   | M    | stage 顶点 handles / bbox normalize | M2     | 决定“能画”是否升级为“好画”               |
| 管道网格吸附                               | MoSCoW | Must   | M    | snapping 扩展到点位                 | M2     | 工艺图要求走线整齐                       |
| 伪锚点吸附                                 | MoSCoW | Should | M    | 节点 bbox 参考点                    | M2     | 提升连接贴边体验；但不引入完整 port 系统 |
| display 流向动画                           | MoSCoW | Must   | M    | runtime rule + animation loop       | M3     | 是“运行态语义”最直观的能力               |
| 管道方向/停止状态映射                      | MoSCoW | Must   | S    | `bindingValues` 规则复用            | M3     | 没有状态控制，动画只是装饰               |
| 节点颜色规则                               | MoSCoW | Must   | M    | runtime style evaluator             | M3     | 让节点状态表达从“文本”升级到“视觉”       |
| 节点 opacity/visible 规则                  | MoSCoW | Should | M    | runtime style evaluator             | M3     | 适合离线/停用等弱化语义                  |
| blink 告警效果                             | MoSCoW | Could  | M    | animation loop                      | M3     | 有价值，但首版易带来干扰与性能风险       |
| Schema v1 扩字段（保持 `schemaVersion=1`） | MoSCoW | Must   | S    | codec 默认值/字段校验               | M4     | 避免 PRD/Docs/实现漂移                   |
| docs / integration / faq 更新              | MoSCoW | Must   | S    | 产品定案                            | M4     | 避免后续集成方误用                       |

## 5. 核心数据模型草案（Schema Draft）

> 本节是 PRD 级别的数据结构草案；最终以实现期 `schema.ts` / codec 为准。  
> 定案方向：继续保持 top-level `nodes[]`，但扩展 node 的 geometry/runtime 配置。
> 注：当前实现（schema v1）中 pipe 的 flow 配置位于 `geometryData.*`，并以 `flowBindingKey/flowSpeedBindingKey` 直接查询 `bindingValues`；本节草案中的 `runtimeStyle.flow` 属于潜在 schema v2 演进方向，非本轮档 A 范围。

### 5.1 版本策略

- 当前：`schemaVersion = 1`
- 本轮：保持 `schemaVersion = 1`（v3.0 能力以可选字段扩展承载；不做 migration）
- 未来：若要升级到 `schemaVersion = 2`，需另起任务同步 codec/migration/docs（不在本轮范围）

### 5.2 关键类型草案

```ts
export type MaterialRenderType =
  | "image"
  | "svg"
  | "rect"
  | "circle"
  | "polygon"
  | "text"
  | "pipe_path";

interface PipePoint {
  x: number;
  y: number;
}

interface PipeGeometryData {
  kind: "pipe_path";
  points: PipePoint[];
  cornerRadius: number;
  dashed: boolean;
  arrowStart: boolean;
  arrowEnd: boolean;
}

interface PipeFlowRule {
  propertyId: string;
  activeValues?: Array<string | number | boolean>;
  reverseValues?: Array<string | number | boolean>;
  speedMode: "fixed" | "value";
  speed: number;
}

interface RuntimeVisualRule {
  id: string;
  propertyId: string;
  target: "fill" | "stroke" | "opacity" | "visible";
  mode: "boolean" | "enum" | "threshold";
  cases: Array<{
    when: string | number | boolean | { min?: number; max?: number };
    value: string | number | boolean;
  }>;
}

interface NodeInstance {
  id: string;
  type: string;
  name: string;
  visual: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    zIndex: number;
    scaleX: number;
    scaleY: number;
    opacity: number;
    visible: boolean;
    fill: string;
    stroke: string;
    strokeWidth: number;
  };
  geometryData?: PipeGeometryData;
  runtimeStyle?: {
    flow?: PipeFlowRule;
    visualRules?: RuntimeVisualRule[];
  };
  businessData: {
    deviceInfo: {
      isBound: boolean;
      deviceId?: string;
      deviceName?: string;
    };
    dataBindings: DataBindingItem[];
  };
}
```

### 5.3 建模原则

- `pipe` 仍属于 `NodeInstance`
- `visual.x/y/width/height` 作为 pipe group 的 bbox；`geometryData.points` 为 local points 真相
- `runtimeStyle` 存配置，不存运行态值
- `bindingValues` 继续由宿主注入，不进入 store / document

## 6. 模块划分与覆盖校验（Organizer Checks）

1. 模块分层是否合理：**合理**

- 以“拓扑表达 → 运行态视觉 → 集成与约束 → 基础建设”组织，比继续按单纯编辑器能力拆分更符合 v3 价值链。

2. 覆盖是否完整：**基本完整（仍有少量定案待拍板）**

- 已覆盖：绘制、编辑、样式、display 动画、runtime 规则、schema 升级、docs 对齐
- 尚待定：
  - `preview` 是否允许 mock 动画
  - blink 是否进首版 Must/Should
  - pipe 速度映射首版是否必须进入

3. 优先级是否合理：**合理**

- 先保 `M1/M2` 的“能画、好画”，再做 `M3` 的“能动、能表达”，最后收口 `M4` 的 schema/docs/兼容，节奏清晰。

## 7. 验收标准（按里程碑）

### M1（管道基础可画）

- Toolbar 可进入/退出绘制管道模式
- 单条多段正交管道可创建、选中、整体移动、删除、复制/粘贴
- 管道可配置基础样式（颜色 / 线宽 / 虚线 / 圆角）
- 导入/导出 JSON、Undo/Redo、PNG 导出不回归

### M2（管道编辑可用）

- 管道拐点可拖拽编辑
- 可插入/删除中间拐点
- 点位可吸附网格；至少支持吸附到节点 bbox 边/中点
- 不影响已有节点拖拽吸附与多选能力

### M3（display 运行态视觉）

- `display` 下可根据 runtime value 播放正向 / 反向 / 停止的流向动画
- 节点可根据 runtime value 应用颜色规则；规则结果稳定可预期
- `edit / preview` 不误触发 runtime 动画写入或异常交互
- PNG 导出可导出当前时刻画面，无 selection/guide/vertex handle 污染

### M4（Schema 口径收口 + 文档闭环）

- 现有 `schemaVersion=1` 文档可导入成功（缺失新字段时按默认值补齐）
- 导出文档保持 `schemaVersion=1`（字段集与 `docs/schema.md` 对齐）
- `docs/README.md`、`docs/schema.md`、`docs/interactions.md`、`docs/integration.md`、`docs/faq.md` 更新完成
- FAQ 明确说明：pipe 非 semantic edge、preview 默认静态、PNG 只导出当前帧

## 8. 定案记录（本稿建议）

- v3.0 的管道按 **node-like object** 建模；不引入 top-level `edges[]`
- v3.0 的动画采用 **状态驱动动画**；不做 timeline / keyframe 编辑器
- `preview` 保持静态只读预览；runtime 动画默认只在 `display` 播放
- 规则绑定（3.1.1）：宿主仅提供 `bindingValues`；key 统一 `deviceId:propertyId`
  - 节点：`deviceId` 来自设备绑定；规则仅存 `propertyId`，运行态用两者拼 key
  - 管道：方向/速度绑定使用 `flowBindingKey/flowSpeedBindingKey`（手填完整 key；仅 trim；不做结构化校验）
- PNG 导出当前帧；不做 gif/video

## 9. Open Questions / Assumptions / Out of Scope

### Open Questions

1. `preview` 是否需要“可选打开 mock 动画”能力，还是始终静态？
2. 节点 `blink` 是否进入 v3.0 首版，还是延后到 v3.1？
3. 管道速度映射首版是否必须支持 `speedMode = value`，还是先只做 fixed speed？
4. 伪锚点吸附是否只做 bbox 边/中点，还是要额外给业务物料预设锚点集？

### Assumptions

1. v3.0 优先满足 IIoT 工艺图 / 监控大屏场景，不追求通用图形设计器完整性。
2. 宿主可以继续通过现有 `bindingValues` 组织 runtime 数据，不要求新的 runtime API。
3. 现阶段用户更在意“能快速画管道并看流向”，而不是“完整拓扑语义与自动路由”。

### Out of Scope

1. 真正 edge / port 系统
2. 自动路由
3. 节点移动后自动带动管道 endpoint
4. 时间轴动画
5. 协同编辑
