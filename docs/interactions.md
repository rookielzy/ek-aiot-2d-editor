# 交互说明与快捷键

## 模式差异

| 能力            | `edit`            | `preview`   | `display`                       |
| --------------- | ----------------- | ----------- | ------------------------------- |
| 物料拖拽入画    | ✅                | ❌          | ❌                              |
| 点击/框选改选中 | ✅                | ❌          | ❌                              |
| 拖拽移动        | ✅                | ❌          | ❌                              |
| Transformer     | ✅                | ❌          | ❌                              |
| 文本双击编辑    | ✅                | ❌          | ❌                              |
| 绑定值显示      | 样例或 `--`       | 样例或 `--` | 设备实时值或宿主推送            |
| 右侧属性编辑    | ✅                | 只读        | 只读（显式 `layout="full"` 时） |
| 全局快捷键      | 受 `hotkeys` 控制 | ❌          | ❌                              |
| Pan / Zoom      | ✅                | ✅          | ✅                              |
| 导出 PNG        | ✅                | ✅          | ✅                              |

补充：

- `preview/display` 不产生 store 写入
- `display` 默认 `canvas-only`
- `display` 不显示 selection UI
- `bindingValues` 仅 `display` 消费真实值；`edit/preview` 仍显示样例或 `--`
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

## 矩形示意旋转

1. 在编辑模式选中矩形，打开右侧「动效」。画布默认为「生产监控」，即使保存并启用旋转，画面也会保持静止。
2. 需要自主播放时，将「画布用途」切换为「工艺展示」。这一步单独记入历史，对全图启用的示意旋转生效。旧管道仍沿用原有流向配置。
3. 点「添加示意旋转」，在抽屉中设置方向、转速和轴心。轴心 X、Y 各为 50% 时绕中心转。点「应用」一次保存整条规则，可一次撤销。点「取消」、按 Esc 或选中其他对象时，有修改的草稿会提示「保存」「放弃」「继续编辑」。保存始终作用于原矩形。删除目标、替换文档或切出编辑模式会结束试播。
4. 保存后，在动效页直接修改转速。输入数字时查看临时效果，按回车或移开焦点提交，按 Esc 还原。滑杆在拖动结束时提交一次。也可以启停、编辑或删除旋转，导出 JSON 后在另一套壳层重开。
5. 预览或展示时默认播放已保存的旋转。查看左上角的示意标记和方向。同图存在两种转向时，每个矩形的轴心旁会单独显示方向。15 转/分钟时一秒转过 90°。只有矩形主体转动，测点与端口保持原位。返回编辑恢复设计角度。展示模式下的 `motionPaused` 同时暂停示意旋转和管道流动。

### 在画布上试播草稿

在「工艺展示」画布的规则抽屉中点「试播」。选择「单条规则」「当前对象」或「整张画布」。当前每个矩形只有一条主体旋转，前两种范围效果相同。整图还会播放其他矩形已启用的示意旋转以及无绑定的流动管道。试播不接入实时数据，点击画布仍可选择对象。

可调整播放倍率，暂停后点「恢复」继续。点「复位」回到起始帧并保留暂停状态。点「退出试播」还原设计画面，保留抽屉中的草稿。试播和这些操作都不写文档或历史。

无画布时，对已有矩形的 `HeadlessEditor` 执行以下命令。宿主扩展通过 `context.edit` 调用相应的 `setCanvasPurpose`、`setRotationRule` 操作，预览和展示拒绝写入。

```ts
import {
  createSetCanvasPurposeCommand,
  createSetRotationRuleCommand,
  evaluateRotation,
} from "@ek-aiot/2d-editor-core";

editor.execute(createSetCanvasPurposeCommand("process"));
editor.execute(
  createSetRotationRuleCommand(rectId, {
    enabled: true,
    direction: "counterclockwise",
    rpm: 15,
    pivotX: 25,
    pivotY: 75,
  }),
);
const { canvas, nodes } = editor.getSnapshot().document;
const rect = nodes.find((node) => node.id === rectId)!;
const frame = evaluateRotation(canvas, rect, 1); // 相对设计角 −90°，轴心为局部像素坐标
```

`evaluateRotation` 接受已播放秒数。生产监控、隐藏矩形或未启用规则返回 `null`。删除时使用 `createSetRotationRuleCommand(rectId, null)`。

## 管道数据绑定

选中管道，打开「数据」并开启流向动画。已有流向动画或绑定的管道默认打开此页。外观与箭头仍在「样式」中。

1. 在「方向控制」选择数据源、设备和数据项。对运行状态、枚举或布尔值，点选正向和反向值。其他字段可用逗号或回车添加。未绑定时默认正向，已绑定但未命中时停止。历史文档如两边都命中，反向优先。
2. 在「速度映射」选择固定速度或「跟随数据项」。后者可以另选设备，用数值作为每秒移动的像素数，并设置最大速度。缺失或非数值时停止。速度范围为 0–2000 px/s，默认上限 120 px/s。
3. 切换到 `display` 查看效果。清除方向或速度绑定只影响对应设置，流动方向不改变拓扑。

展示时，宿主可以用 Vue 的 `<EditorShell mode="display" :motion-paused="paused" />` 或 React 的 `<ReactEditorShell mode="display" motionPaused={paused} />` 暂停整张画布的运动。将 `paused` 设为 `true` 后，管道覆盖线停在当前位置，测点仍刷新。改回 `false` 后按最新方向和速度继续，暂停期间停机的管道保持静止。该属性仅影响当前画布，不写入文档或历史。

直接使用 `createStage` 时，在展示模式调用 `stage.setMotionPaused(true)` 暂停，调用 `stage.setMotionPaused(false)` 恢复。离开展示会清除这次暂停。再次进入展示时，如果宿主仍传入 `motionPaused={true}`，壳层会重新应用暂停。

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

## 设备和测点

单选设备、传感器或已绑定组件时默认打开「数据」。未绑定的基础图形和文本默认打开「样式」。手动切页后，在切换组件或选中测点前保留选择。

1. **绑定设备**。没有就绪连接时点「去配置数据源」，保存设备列表和设备实时数据两个接口。只有一个就绪连接时直接搜索设备，多个时先选择来源。已绑定后可在图层或画布悬停时查看设备名。
2. **勾选测点**。搜索并勾选运行状态或其他数据项。每项对应一个文字标签，新增时自动错开，取消勾选即删除。可手动刷新样例。
3. **摆放和编辑**。用选择工具悬停文字查看虚线框，直接拖动定位。按 Escape 取消拖动。单击文字后可切换数据项、名称显示、字号、颜色和可见性。「更多格式与位置」包含小数位数、单位、前后缀、字体、对齐及相对坐标。「← 返回组件」或 Escape 退出测点选择。选中测点时 Delete 或 Backspace 仅删除该测点，Ctrl+Z 撤销。
4. **更换和解除**。选好新设备前保留原绑定。换绑后沿用测点位置与格式，针对缺失项可更换数据项或删除。有测点时解除绑定需要确认，撤销一次同时恢复设备与测点。

设备角标、悬停与选择虚线框不会进入展示模式和导出的 PNG。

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
