# PRDV5.0 需求文档（产品通用化：主题 / 国际化 / 物料扩展 / 壳层收口）

> 版本：PRDV5.0（增量 PRD；基线见 `prd/PRDV4.0.md`）  
> 输入：`research/202603181527Research.md`、`plans/202603181538Plan.md`、`docs/**`、`packages/editor/src/**`  
> 日期：2026-03-18

## 1. Scope and Framing（边界与前提）

### 1.1 产品目标（What / Why）

- 交付形态继续保持嵌入式组件；宿主仍通过 `EditorShell` 集成，不改变 v2~v4 的主链路
- 本轮重心从“工业能力继续外扩”切到“产品通用化基础设施升级”
- 目标一：让编辑器能自然嵌入亮色 / 暗色 / 跟随系统主题的宿主系统
- 目标二：让编辑器 UI chrome 支持中英文切换，并允许宿主局部覆写文案
- 目标三：让编辑器不再被当前内置工业物料集强绑定，宿主可注入自定义物料
- 目标四：去掉正式编辑器壳层中的 demo 感与工程感残留，提升产品完整度

### 1.2 成功指标（Success Metrics，验收型）

- 主题：
  - `EditorShell` 支持 `theme="light|dark|system"`
  - toolbar / material panel / sidebar / 表单控件 / canvas 交互辅助 UI 均能跟随主题切换
  - 主题切换不影响用户图纸内容色值，不污染 `EditorDocument`
- 国际化：
  - `EditorShell` 支持 `locale="zh-CN|en-US"`
  - 编辑器 UI chrome 不再残留中文硬编码或中英混搭
  - `messages` 支持局部覆写，不要求宿主传完整语言包
- 物料扩展：
  - 宿主可通过 `materials + materialMergeStrategy` 扩展或替换内置物料
  - 物料拖拽入画、右侧属性、Canvas 渲染、导入导出 JSON 主链路不回归
- 兼容性：
  - 现有 `<EditorShell />` 默认行为不变
  - `schemaVersion=1` 保持不变，不做 migration

### 1.3 明确不做（Out of Scope / Non-goals）

- schema v2 升级
- graph / edge / port 语义
- auto-route
- 插件系统
- 物料搜索 / 收藏 / 最近使用
- 自动翻译已有图纸内容（如 `node.name`、文本节点正文、`deviceName`、`propertyName`）
- EditorShell 内建联网

### 1.4 硬约束（Hard Constraints，必须满足）

- Store（Pinia）只存可序列化 JSON；禁止 Konva 实例进入 store
- 单向数据流不变：Store 权威；Stage 仅回流 patch / tool result；不直接改 store
- `theme / locale / messages / materials / materialMergeStrategy` 为宿主 runtime-only 输入；不进入 `EditorDocument`
- `schemaVersion=1` 保持不变；导入 / 导出 JSON 结构不因 V5.0 新能力发生变化
- 包形态不变：`@ek-aiot/2d-editor` ESM only；`vue/pinia/konva` 仍为 peerDependencies
- Tailwind 策略不变：包不产出 CSS；样式仍由消费方扫描源码 / dist 生成
- `MaterialItem` 基础类型保持兼容；首版不引入新的插件协议或扩展 schema

### 1.5 关键风险（Known Risks / Tech Debt）

- 当前 UI 与 stage 层存在较多颜色 / 文案硬编码；若主题与国际化只做一半，最终体验会明显穿帮
- 当前 `store.materials` 被多处读路径依赖；物料扩展若边界不清，容易把 runtime 配置与 store 生命周期缠在一起
- locale 切换只影响 UI 与未来新建默认值，不影响历史文档内容；若文档口径没写清，容易被误解为“国际化未生效”
- `system` 主题依赖浏览器环境；SSR / 非浏览器环境要有稳定回退策略

## 2. 目标用户与核心旅程（Users & Journeys）

### 2.1 目标用户

- 平台集成（前端）：把编辑器嵌入宿主系统，要求主题、语言、品牌风格一致
- 组态 / 实施：继续使用编辑器配置拓扑、管道、运行态规则，但希望工具更通用、更专业
- 业务查看：在不同系统、大屏、区域化场景下查看同一份图纸，不因宿主差异产生违和感

### 2.2 核心旅程（v5）

- 旅程 A：宿主在英文暗色系统中嵌入 `EditorShell`，传 `theme="dark"`、`locale="en-US"`，编辑器 UI 与宿主风格对齐
- 旅程 B：宿主只想替换少量品牌词，传 `messages` 局部覆写，编辑器其它文案仍复用内置语言包
- 旅程 C：宿主传入自定义 `materials`，以 `append` 方式扩展内置物料，组态人员可拖拽新增业务图元入画
- 旅程 D：宿主以 `replace` 方式只保留自己的物料集，编辑器仍能完成画布编辑、属性编辑、导入导出与运行态展示
- 旅程 E：同一份 `EditorDocument` 在 `zh-CN + light` 与 `en-US + dark` 两个宿主中打开，图纸本身不被改写，只有编辑器壳层体验发生变化

## 3. 核心需求层级列表（Hierarchical Feature List）

| L1 领域（Domain）     | L2 模块（Module）    | L3 功能（Feature）             | L4 子功能（Sub-feature）                                                          | 功能描述（Description）                  | 备注（Notes）          |
| --------------------- | -------------------- | ------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------- |
| 1. 壳层基础设施（M1） | 1.1 Runtime UI 输入  | 1.1.1 `EditorShell` props 扩展 | `theme / locale / messages / materials / materialMergeStrategy`                   | 宿主可通过运行态输入控制主题、语言、物料 | 不进 `EditorDocument`  |
|                       | 1.2 Runtime Context  | 1.2.1 UI context               | provider / injector                                                               | 下发 resolved theme、messages、css vars  | 类似现有 store context |
| 2. 主题能力（M1/M2）  | 2.1 主题模型         | 2.1.1 模式                     | `light / dark / system`                                                           | 支持显式主题与跟随系统                   | `system` 为推荐默认    |
|                       | 2.2 Chrome 主题化    | 2.2.1 壳层组件                 | toolbar / material panel / sidebar / button / input / hint                        | 编辑器 UI 壳层统一走主题 token           | 不改布局结构           |
|                       | 2.3 Canvas UI 主题化 | 2.3.1 交互辅助 UI              | selection / guide / transformer / vertex handles / textarea overlay / placeholder | Canvas 交互辅助视觉跟随主题              | 不改业务图元静态色     |
|                       | 2.4 主题边界         | 2.4.1 文档内容隔离             | canvas 背景 / node fill / stroke / runtime rules                                  | 主题不自动覆盖用户图纸内容               | Must                   |
| 3. 国际化（M2/M3）    | 3.1 语言包           | 3.1.1 内置 locale              | `zh-CN / en-US`                                                                   | 内置两套语言包                           | 类型严格               |
|                       | 3.1 语言包           | 3.1.2 局部覆写                 | `messages` partial merge                                                          | 宿主可局部替换文案                       | 品牌词入口             |
|                       | 3.2 文案覆盖         | 3.2.1 UI chrome                | label / tooltip / helper / button                                                 | 覆盖组件层主文案                         | 清理中文硬编码         |
|                       | 3.2 文案覆盖         | 3.2.2 提示反馈                 | confirm / success / error wrapper                                                 | 导入导出、提示反馈可本地化               | codec 原始错误可透传   |
|                       | 3.3 默认命名         | 3.3.1 新建对象默认值           | 新管道 / 新测点 / 空文本 fallback / 内置物料名                                    | 新建默认值跟随 locale                    | 不回写历史文档         |
| 4. 通用化（M4）       | 4.1 物料扩展         | 4.1.1 append                   | 宿主增补 / 覆盖内置物料                                                           | 兼容现有内置工业物料集                   | 同 type 宿主优先       |
|                       | 4.1 物料扩展         | 4.1.2 replace                  | 宿主完全替换内置物料                                                              | 适配非工业或品牌定制场景                 | Must                   |
|                       | 4.2 壳层收口         | 4.2.1 demo 清理                | 移除正式 toolbar 的 `Add demo node`                                               | 降低 demo 感与工程残留                   | playground 承接        |
| 5. 交付收口（M4）     | 5.1 Playground       | 5.1.1 演示入口                 | theme / locale / materials / demo node 控制                                       | 用于联调与验证对外 API                   | 本地演示应用           |
|                       | 5.2 Docs             | 5.2.1 文档更新                 | README / architecture / integration / faq                                         | 明确新增 props、边界、约束               | Must                   |

## 4. 功能优先级评估（Priority Table）

> 方法：MoSCoW + 里程碑。  
> 原则：先补 runtime 基础层与 token/message 基础层，再批量替换壳层与 stage，最后收口物料扩展、playground 与 docs。

| 功能（Feature）                  | Method | 优先级 | 成本 | 依赖            | 里程碑   | 依据（Rationale）                |
| -------------------------------- | ------ | ------ | ---- | --------------- | -------- | -------------------------------- |
| `EditorShell` runtime props 扩展 | MoSCoW | Must   | M    | 无              | M1       | 所有 V5.0 能力入口               |
| Runtime UI context               | MoSCoW | Must   | S    | props 扩展      | M1       | 降低后续组件改造耦合             |
| Theme token + CSS vars           | MoSCoW | Must   | M    | runtime context | M1       | 主题能力的长期基础               |
| Canvas UI 主题化                 | MoSCoW | Must   | M    | theme token     | M2       | 不做会出现明显视觉穿帮           |
| 内置 `zh-CN / en-US` 语言包      | MoSCoW | Must   | M    | runtime context | M2       | 国际化最小可用交付               |
| UI 文案覆盖                      | MoSCoW | Must   | M    | 消息包          | M3       | 清理当前硬编码主战场             |
| 默认命名国际化                   | MoSCoW | Must   | M    | 消息包          | M3       | 避免新增对象仍是中文硬编码       |
| 物料 `append / replace`          | MoSCoW | Must   | M    | runtime props   | M4       | 直接决定“是否更通用”             |
| demo 按钮移出正式 toolbar        | MoSCoW | Should | S    | playground 调整 | M4       | 提升产品完成度                   |
| docs / playground 更新           | MoSCoW | Must   | M    | 功能定案        | M4       | 对外可交付闭环                   |
| 物料搜索 / 收藏 / 最近使用       | MoSCoW | Could  | M    | 物料扩展        | Deferred | 有价值，但不宜把 V5.0 拉成大重构 |

## 5. 对外 API 与数据策略（API / Data Contract）

### 5.1 `EditorShell` 新增 runtime props（草案）

```ts
export type EditorThemeMode = "light" | "dark" | "system";
export type EditorLocale = "zh-CN" | "en-US";

interface EditorShellProps {
  mode?: "edit" | "preview" | "display";
  layout?: "full" | "canvas-only" | null;
  hotkeys?: boolean;
  bindingValues?: BindingValues;
  storeId?: string | null;
  theme?: EditorThemeMode;
  locale?: EditorLocale;
  messages?: DeepPartial<EditorMessages>;
  materials?: MaterialItem[];
  materialMergeStrategy?: "append" | "replace";
}
```

默认行为：

- `theme` 默认 `system`
- `locale` 默认 `zh-CN`
- `messages` 默认空对象（不覆写）
- `materials` 默认空数组
- `materialMergeStrategy` 默认 `append`

兼容性：

- 若宿主完全不传新 props，现有行为应保持与 v4 一致

### 5.2 主题策略（Theme Strategy）

- 主题只影响 editor chrome 与 canvas 交互辅助 UI
- 主题不进入 `EditorDocument`
- 主题不自动改写：
  - `canvas.backgroundColor`
  - `node.visual.fill / stroke`
  - `pipe` 静态样式
  - runtime visual rules 的业务色
- `system` 语义：
  - 浏览器环境优先读取 `prefers-color-scheme`
  - 无法解析时默认回退 `light`

### 5.3 国际化策略（I18n Strategy）

- 内置语言包：
  - `zh-CN`
  - `en-US`
- `messages` 只做 deep partial merge；宿主只需覆写关心的文案
- locale 影响：
  - editor UI chrome
  - tooltip / helper / confirm / success / error 包装文案
  - 内置物料显示名
  - 后续新建对象的默认命名
- locale 不影响：
  - 历史文档中的用户内容
  - `node.name`
  - 文本节点正文
  - `deviceName`
  - `propertyName`

### 5.4 物料扩展策略（Materials Strategy）

- `materials` 属于 runtime 配置，不进入 `EditorDocument`
- 首版支持两种合并策略：
  - `append`
    - 内置物料 + 宿主物料
    - 若 `type` 冲突，宿主物料覆盖内置物料
  - `replace`
    - 完全使用宿主物料
- `MaterialItem` 基础结构保持不变，避免引入新的物料协议复杂度
- `store.materials` 保留，但仅作为 runtime 注入后的工作副本，便于延续现有查找链路

### 5.5 Schema / Codec 策略

- `schemaVersion=1` 保持不变
- 导入 / 导出 JSON 不新增与主题 / 国际化 / 物料输入相关字段
- codec 强校验逻辑不因 V5.0 发生结构升级
- 导入错误仍可保留原始错误信息；UI 层只负责加本地化前缀 / 包装

## 6. 模块划分与覆盖校验（Organizer Checks）

1. 模块分层是否合理：**合理**

- 先 runtime 基础设施，再主题 / 国际化 / 物料扩展，再 docs/playground 收口，符合当前代码结构依赖关系

2. 覆盖是否完整：**完整（按 V5.0 目标）**

- 已覆盖主题、国际化、物料扩展、壳层收口、集成文档
- 有意不把物料搜索、插件系统、schema 升级等更大改造塞进 V5.0

3. 优先级是否合理：**合理**

- M1/M2 先完成基础设施与主题；M3 收国际化硬编码；M4 再补物料扩展与交付收口，节奏清晰

## 7. 验收标准（按里程碑）

### M1（Runtime 基础设施）

- `EditorShell` 新 props 可解析：`theme / locale / messages / materials / materialMergeStrategy`
- 新增 UI runtime context，可向 app 组件与 `CanvasHost` 下发 resolved theme / messages
- 不传新 props 时，现有 `<EditorShell />` 行为不回归

### M2（主题能力）

- `theme="light|dark|system"` 可用
- toolbar / material panel / right sidebar / 表单控件跟随主题切换
- selection / guide / transformer / vertex handles / textarea overlay / placeholder 跟随主题切换
- 用户图纸静态样式不被主题自动覆盖

### M3（国际化能力）

- `locale="zh-CN|en-US"` 可用
- UI chrome 无中文硬编码残留
- `messages` 可局部覆写文案
- 新建管道 / 新增测点 / 文本 fallback / 内置物料名随 locale 变化
- locale 切换不回写历史文档内容

### M4（物料扩展 + 壳层收口 + 文档闭环）

- `materials + append` 可扩展 / 覆盖内置物料
- `materials + replace` 可完全替换内置物料
- 拖拽入画、属性面板 renderType 查找、Canvas 渲染不回归
- 正式 toolbar 不再出现 `Add demo node`
- playground 可独立演示 theme / locale / materials / demo node
- `README.md`、`docs/README.md`、`docs/architecture.md`、`docs/integration.md`、`docs/faq.md` 更新完成

## 8. 定案记录（本稿确认）

- V5.0 定位：**产品通用化基础设施升级**
- `theme / locale / messages / materials / materialMergeStrategy` 全部按 runtime-only 输入处理，不进 `EditorDocument`
- 主题模式：`light / dark / system`
- locale 首版：`zh-CN / en-US`
- 国际化边界：只覆盖 UI chrome、提示反馈、默认命名、内置物料名；不自动翻译历史图纸内容
- 物料扩展首版：只做 `append / replace`；不做插件系统
- `store.materials` 保留为 runtime 工作副本
- 正式 toolbar 移除 `Add demo node`；playground 承接 demo 能力
- `schemaVersion=1` 保持不变

## 9. Open Questions / Assumptions / Out of Scope

### Open Questions

1. 本轮无阻断实现的开放问题；物料搜索 / 收藏 / 最近使用留待后续版本评估

### Assumptions

1. 宿主在同一 `storeId` 下应保持 runtime 配置（尤其 `materials`）稳定；如需切换整套物料，建议 remount `EditorShell`
2. 宿主具备浏览器运行环境；`system` 主题解析以浏览器 `prefers-color-scheme` 为主
3. 当前更重要的是“壳层通用化”，而不是继续扩大工业语义能力边界

### Out of Scope

1. 物料搜索 / 收藏 / 最近使用
2. 插件系统
3. schema v2
4. 自动翻译既有业务图纸内容
5. EditorShell 内建联网
