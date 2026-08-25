# 交互说明与快捷键

## 模式差异

| 能力            | `edit`            | `preview`     | `display`                       |
| --------------- | ----------------- | ------------- | ------------------------------- |
| 物料拖拽入画    | ✅                | ❌            | ❌                              |
| 点击/框选改选中 | ✅                | ❌            | ❌                              |
| 拖拽移动        | ✅                | ❌            | ❌                              |
| Transformer     | ✅                | ❌            | ❌                              |
| 文本双击编辑    | ✅                | ❌            | ❌                              |
| 绑定值显示      | 预览文本 `--`     | 预览文本 `--` | 真实值（来自 `bindingValues`）  |
| 右侧属性编辑    | ✅                | 只读          | 只读（显式 `layout="full"` 时） |
| 全局快捷键      | 受 `hotkeys` 控制 | ❌            | ❌                              |
| Pan / Zoom      | ✅                | ✅            | ✅                              |
| 导出 PNG        | ✅                | ✅            | ✅                              |

补充：

- `preview/display` 不产生 store 写入
- `display` 默认 `canvas-only`
- `display` 不显示 selection UI
- `bindingValues` 仅 `display` 消费真实值；`edit/preview` 仍显示预览文本 `--`
- PNG 导出为“当前帧”（当前时刻画面）；不包含 selection/guide/transformer/vertex handles；不做 gif/video

## 画布

- 缩放（Zoom）：鼠标滚轮（wheel）
  - 仅在 `ctrlKey=false` 时触发（避免与浏览器缩放冲突）
- 视角按钮（Toolbar）：`放大` / `缩小` / `重置视角` / `适配画布`
  - `放大` / `缩小`：以当前 viewport 中心为锚点缩放
  - `重置视角`：回到 `scale=1`，位置按现有 clamp 语义收口
  - `适配画布`：按 `worldSize` 与 viewport 计算适配 scale；无额外边距
- 漫游（Pan）：
  - 按住 `Space` + 左键拖拽
  - 或右键拖拽（同时禁用默认右键菜单）

## 选择

仅 `edit` 支持新的选择交互：

- 单击：单选
- Shift + 单击：多选 toggle（加入/移出）
- 空白处拖拽：框选
- Shift + 框选：在“基集合”上增量合并

说明：

- 右侧属性面板：
  - 单选：常规属性编辑；外观面板支持“显示”开关；几何面板支持“置底/下移/上移/置顶”
  - 多选：支持“对齐”（左/右/上/下/水平中/垂直中）、“分布”（水平间距/垂直间距）、“等宽高”（等宽/等高/等宽高）、“图层”（置底/下移/上移/置顶）、“可见性”（显示/隐藏）
- `preview`：仍可展示 store 当前已有的选中对象信息，但不会因画布点击而改写 selection
- `display`：不显示 selection outline / transformer

## 管道绘制（draw-pipe）

仅 `edit` 支持：

- click-click 追加点位；默认正交；按住 `Shift` 临时切到自由折线；同一条 pipe 可混合正交段与斜线段（草稿预览不写 store）
- 吸附开启时：正交 = 轴向吸附；自由 = x/y 双轴吸附（网格 + 节点 bbox 边/中线）
- 完成：`Enter` / 双击；完成后自动回到选择态
- 取消：`Esc`；取消后自动回到选择态

同页多实例：按键只作用于最近交互的画布实例。

## 管道编辑（edit-pipe）

仅 `edit` 支持：

- 进入方式：Toolbar「编辑」（`edit-pipe`）
- 单选正交 pipe：出现 corner handles（白底蓝边圆点；仅拐点，不含端点）
- 单选自由折线（polyline）pipe：出现全点 handles（含端点；端点可拖拽）
- 拖拽正交 pipe 的 corner：默认保持正交，联动相邻点；按住 `Shift` 临时切到自由拖拽；mouseup 提交（写入 store，undo/redo 可回滚）
- 拖拽自由折线（polyline）pipe 的 handle：自由拖拽对应点位；mouseup 提交（写入 store，undo/redo 可回滚）
- 双击正交 pipe 线段：插入中间点（生成 dogleg；保持正交；可 undo/redo）
- 双击正交 pipe 可收口的中间段：删除中间点并收口回直线（points -2；可 undo/redo）
- 双击自由折线（polyline）pipe 线段：在最近线段投影点插入顶点（可 undo/redo）
- 双击自由折线（polyline）pipe 的 handle：删除该点（含端点；至少保留 2 个点；可 undo/redo）
- `Esc`：取消当前拖拽并退出 edit-pipe，回到选择态
- 导出 PNG：不包含 handles

## 拓扑连接与连接路径

拓扑连接工具与视觉管道工具是两个显式模式。拓扑模式从可用 source 端口开始，只能提交到
兼容且未占用的 target 端口；stage callback 只提交节点/端口 ID、route mode 与用户途经点，
自动生成的路径点不会作为交互 intent 传给宿主。

单选 `connection_route` 时可编辑 route mode 和按序途经点，并可请求重新布线。拖动端点到新
端口会原子重连；无效落点、占用、不兼容或无解路由均恢复原连接，不产生 dangling 状态。
移动、缩放、镜像或旋转端点设备时，设备变换与所有受影响路径作为一个历史操作提交或回滚。

删除连接路径会同时删除对应拓扑连接；删除设备会级联其连接与路径。复制选中子图时只复制
两端节点都在选区内的连接。路径交叉只派生 bridge/gap 呈现，不创建三通或连接事实；分支必须
放置带明确端口的连接件。

## 实例连接端口编辑

实例端口编辑是绑定单个对象的显式画布模式，不是全局工具或物料端口创作应用。仅在 `edit`
模式下，单选一个有界的 SVG/image 实例或基础矩形、圆形、polygon 后，右侧 Connection Ports
区域才提供 `Edit Ports`。文本、视觉管道、连接路径、分组和多选不能进入该模式。

进入模式后，普通选择、对象变换、文本/管道/拓扑编辑和 route 选择暂时停用；当前对象的所有
端口以屏幕稳定尺寸的 handle 呈现，选中端口显示名称与方向 handle，已占用端口有独立状态。
关联 route 继续显示上下文，但不可选择。`Done` 或 `Escape` 退出；切换选择、替换文档、切到
`preview/display`、目标消失或壳层卸载也会退出，并丢弃尚未提交的草稿和预览。已经完成的
端口命令不会因退出模式而回滚。

新增流程：

1. 在端口模式中点击 `Add`，进入一次性放置状态。
2. 点击对象局部矩形内部生成临时草稿；点击外部无效果。初始方向由最近边确定。
3. 在右侧补全非空且对象内唯一的名称、角色和受控介质。首期类别固定为
   `process-piping`；“未指定”介质会省略 `medium`。
4. `Confirm` 只提交一次 add 命令并保留端口模式；`Cancel` 不改变文档、revision 或历史。

已有端口可编辑名称、描述、角色、类别、介质、局部 X/Y 百分比和局部方向角。ID 只读且不会
随重命名变化。文本/数值控件在 Enter 或 blur 时最多提交一次，Escape 恢复 canonical 值；
角色和介质选择立即提交；位置和方向拖动只在 pointer 终点提交一次。因此每个用户完成的动作
对应一个历史条目，而不是一次模式级 Save。

占用端口仍可修改名称和描述。位置或方向拖动会保持文档不变并实时预览关联 route；可路由的
终点把端口和 route 原子写入同一 revision，无解预览、取消、回调异常或命令失败会恢复最新
canonical 端口与 route，且不增加历史。占用端口的角色、类别、介质和 Delete 均禁用；用户
必须先显式删除对应 connection route 以断开拓扑，再删除端口。删除最后端口后对象不再是
Connectable Object，后续重载或物料目录刷新不会恢复已删除端口，普通恢复方式只有 undo。

宿主提供的介质目录只控制作者选项。目录缺失的历史 category/medium 会标记为不可用并保留，
直到用户显式选择当前值；旧文档重名端口也不会静默改名。`preview/display` 隐藏或禁用全部
端口写入口，并强制 stage 的端口编辑目标为空。

## 管道样式（pipe style）

单选 `pipe_path` 时，右侧面板出现「管道样式」：

- 颜色：线条颜色
- 线宽：线条宽度
- 虚线：开关虚线渲染
- 圆角：开关圆角（Join/Cap 形态；不做真实弯头半径）
- 起点箭头：开关起点箭头
- 终点箭头：开关终点箭头

说明：

- 这些样式属于文档静态配置：导入/导出 JSON 可还原；`preview/display` 共用同一份静态样式
- 起点/终点箭头可同时开启（双向箭头）；箭头尺寸随线宽变化
- 箭头仅表达方向标识：不等于 semantic edge；也不会自动跟随 `display` 下的流向动画状态
- `preview/display` 下样式面板为只读（不会写入 store）

## 管道方向控制（display + bindingValues）

单选 `pipe_path` 时，右侧面板出现「方向控制」（仅 `edit` 可修改；`preview/display` 只读）：

- `bindingKey`：`deviceId:propertyId`（用于从 `bindingValues` 取值）
- `forward values`：命中则 forward
- `reverse values`：命中则 reverse（优先级高于 forward）

运行态语义（仅 `display`）：

- 需先开启「流向动画（flowEnabled）」才会渲染 overlay
- 未配置 `bindingKey`：默认 forward（兼容旧文档的 2.1.1 行为）
- 匹配规则：严格相等（`string/number/boolean` 不互转）；缺失/`null`/未命中 → stop（overlay 可见但不动）

> 说明：pipe 使用手填的 `bindingKey` 直接查询 `bindingValues`；不依赖设备绑定。

## 管道速度映射（display + bindingValues）

单选 `pipe_path` 时，右侧面板出现「速度映射」（仅 `edit` 可修改；`preview/display` 只读）：

- `speedMode`：`fixed | value`
- `speed / max`（单位：px/s）
  - fixed：固定速度
  - value：最大速度（max）
- `speedBindingKey`：`deviceId:propertyId`（仅 `speedMode=value` 使用；用于从 `bindingValues` 取值）

运行态语义（仅 `display`）：

- 速度单位：px/s；全局 clamp `0..2000`
- `speed` 缺失：默认 `120`
- `speed<=0`：视为 stop（overlay 可见但不动；raf 可停）
- fixed：
  - `speed = clamp(speed || 120, 0..2000)`
- value：
  - `max = clamp(speed || 120, 0..2000)`
  - 若 `speedBindingKey` 缺失/空串：`speed=0`（stop）
  - 读取 `bindingValues[speedBindingKey]`：必须是 finite number，否则 `speed=0`
  - `speed = clamp(value, 0..max)`

组合规则（方向 + 速度）：

- 方向（forward/reverse/stop）仍由「方向控制」决定
- 若方向为 stop：即使 speed>0 也不动
- 若方向为 forward/reverse 但 speed<=0：不动

## 节点编辑

仅 `edit` 支持：

- 拖拽移动：拖动节点
  - 可选吸附：默认关闭；在右侧“画布设置 -> 吸附”开启
  - 生效范围：节点拖拽、`draw-pipe` 点位、`edit-pipe` 拐点拖拽；不作用于框选 / pan / Transformer / nudge
  - 对象吸附：节点拖拽/管道点位可吸附到其它节点 bbox `边/中线`（含文本节点；管道点位不吸附管道）
  - 网格吸附：仅当“网格”已开启时生效；与当前可见 world-aligned 网格一致
  - 多选拖拽：按选中集合整体 bbox 吸附；不破坏组内相对位置
  - 旋转节点：按视觉 bbox 吸附
  - 业务测点文本：不参与吸附边界
- 变换（缩放/旋转）：单选时出现 Transformer
  - 变换结束会回写 `width/height`，并将 `scaleX/scaleY` 规整回 1（避免叠加缩放）
- 隐藏节点：保留 Store 选中状态；画布不显示节点，也不显示 Transformer

说明：

- 吸附阈值单位为屏幕 px；缩放后手感保持一致
- 命中吸附时显示 guides 辅助线；每轴仅展示当前最终命中的参考线
- 拖拽结束后立即隐藏 guides；绘制管道时随鼠标预览更新；关闭吸附时不显示
- 吸附配置属于运行时交互偏好，不写入 `EditorDocument`

## 文本节点

仅 `edit` 支持双击编辑（overlay textarea）：

- 单行文本：Enter 提交；ESC 回滚
- 多行文本：Ctrl/⌘ + Enter 提交；ESC 回滚
- blur：提交

`preview/display` 下不进入文本编辑。

## 业务属性

### 设备绑定

- 填写 `deviceId/deviceName`
- 规则：`deviceId` 为空视为“未绑定”（导出 JSON 会归一化）
- `preview/display` 下只读展示，不可修改

### 动态测点挂载

- 只有“已绑定设备”时才允许新增/编辑测点
- 每个测点配置：
  - 标识（propertyId/propertyName）
  - 相对坐标与样式（x/y/fontSize/fill/fontFamily/align/visible）
  - 格式规则（unit/precision/prefix/suffix）
- `display + bindingValues`：按 `deviceId:propertyId` 查值并渲染真实文本
- `preview/display` 下只读展示，不可增删改

### 节点颜色规则（2.2.1：颜色映射；display + bindingValues）

单选非管道节点时，右侧面板出现「颜色映射（display）」：

- 前置条件：需先完成“设备绑定”（否则禁用）
- 目标：按规则覆盖节点 `fill / stroke`（仅 `display` 生效；不写 store）
- key：`deviceId:propertyId`
  - `deviceId` 来自节点设备绑定
  - `propertyId` 来自颜色规则配置

编辑态交互（仅 `edit` 可修改；`preview/display` 只读）：

- fill/stroke：开关启用（同一节点同一 target 仅一条 rule）
- mode：`boolean | enum | threshold`
- cases：按数组顺序匹配；**首命中即返回**
- 输入提交：`blur` / `Enter`；回滚：`ESC`

运行态语义（仅 `display`）：

- 未命中：回退静态 `node.visual.fill/stroke`
- boolean：runtime value 必须为 boolean
- enum：runtime value 支持 `string|number|boolean`（严格相等，不做类型互转；number 必须 finite）
- threshold：runtime value 必须为 finite number；闭区间 `min <= value <= max`；min-only/max-only 均可
- `image/svg`：
  - fill：背景高亮（半透明）
  - stroke：状态描边（矩形边框）

### 节点弱化规则（2.2.2：opacity/visible；display + bindingValues）

单选非管道节点时，右侧面板出现「弱化规则（display）」：

- 前置条件：需先完成“设备绑定”（否则禁用）
- 目标：按规则覆盖节点 `opacity / visible`（仅 `display` 生效；不写 store）
- key：`deviceId:propertyId`
  - `deviceId` 来自节点设备绑定
  - `propertyId` 来自规则配置

编辑态交互（仅 `edit` 可修改；`preview/display` 只读）：

- opacity/visible：开关启用（同一节点同一 target 仅一条 rule）
- mode：`boolean | enum | threshold`
- cases：按数组顺序匹配；**首命中即返回**
- 输入提交：`blur` / `Enter`；回滚：`ESC`

运行态语义（仅 `display`）：

- 未命中：回退静态 `node.visual.opacity/visible`
- opacity：
  - `value`：`0..1` number（override：命中即覆盖静态 opacity）
  - 作用域：整个节点 group（含测点文本、状态高亮/描边等）
- visible：
  - `value`：boolean（override：命中即覆盖静态 visible）
  - 可在 display 显示“静态隐藏”的节点
- boolean/enum/threshold 的 runtime value 类型要求与颜色规则一致（非法值不命中）

### 节点告警效果（2.2.3：blink；display + bindingValues）

单选非管道节点时，右侧面板出现「告警效果（blink / display）」：

- 前置条件：需先完成“设备绑定”（否则禁用）
- 目标：按规则让节点闪烁（仅 `display` 生效；不写 store）
- key：`deviceId:propertyId`
  - `deviceId` 来自节点设备绑定
  - `propertyId` 来自规则配置

编辑态交互（仅 `edit` 可修改；`preview/display` 只读）：

- blink：开关启用（同一节点同一 target 仅一条 rule）
- mode：`boolean | enum | threshold`
- cases：按数组顺序匹配；**首命中即返回**
- 输入提交：`blur` / `Enter`；回滚：`ESC`

运行态语义（仅 `display`）：

- 未命中：不 blink（保持静态/弱化规则后的 opacity）
- `value`：`0..1` number（dimFactor；暗相倍率；导入 JSON 时超界报错）
- baseOpacity：`runtime opacity override ?? node.visual.opacity`
- finalOpacity：`baseOpacity * (phaseOn ? 1 : dimFactor)`（固定周期 800ms）

## 顶栏功能

`edit`：

- 撤销/重做
- 复制/粘贴/删除
- 视角按钮：放大/缩小/重置视角/适配画布
- 导入 JSON（会二次确认覆盖）
- 导出 JSON
- 导出 PNG（倍率 x1/x2/x3）

`preview/display`：

- 仅保留：放大/缩小/重置视角/适配画布/导出 PNG

## 全局快捷键

来源：`packages/editor/src/app/composables/useGlobalHotkeys.ts`

仅 `edit && hotkeys=true` 生效：

- Delete：删除
- ↑ / ↓ / ← / →：微移当前选中节点（2px）
- Alt + ↑ / ↓ / ← / →：细粒度微移（0.5px）
- Shift + ↑ / ↓ / ← / →：加速微移（20px）
- Shift + Alt + ↑ / ↓ / ← / →：组合微移（5px）
- H：多选隐藏
- Shift + H：多选显示
- Ctrl/⌘ + C：复制
- Ctrl/⌘ + V：粘贴
- Ctrl/⌘ + Z：撤销
- Ctrl + Y：重做
- Ctrl + Shift + Z：重做
- ⇧⌘Z：重做

说明：

- 当焦点在输入框/文本域/可编辑区域时，快捷键不会触发编辑器动作
- 方向键微移支持单选与多选；`Ctrl/Meta + Arrow` 不触发编辑器微移
- `H / Shift+H` 仅对多选生效；单选不触发批量显隐
- `preview/display` 下全局写型快捷键不生效；但 `Space` + 拖拽的 pan 仍可用
