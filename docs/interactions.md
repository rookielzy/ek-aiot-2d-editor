# 交互说明与快捷键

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

- 单击：单选
- Shift + 单击：多选 toggle（加入/移出）
- 空白处拖拽：框选
- Shift + 框选：在“基集合”上增量合并

说明：

- 右侧属性面板：
  - 单选：常规属性编辑；外观面板支持“显示”开关；几何面板支持“置底/下移/上移/置顶”
  - 多选：支持“对齐”（左/右/上/下/水平中/垂直中）、“分布”（水平间距/垂直间距）、“等宽高”（等宽/等高/等宽高）、“图层”（置底/下移/上移/置顶）、“可见性”（显示/隐藏）
- 分布：至少 3 个图元；按未旋转框做等间距分布
- 等宽/等高：至少 2 个图元；取集合最大尺寸统一
- 等宽高：至少 2 个图元；同时统一 `width/height`
- 多选图层：
  - `置顶/置底`：按当前渲染顺序保留选中集合内部顺序
  - `上移/下移`：按当前排序序列做相邻交换；连续选中块整体移动一步
- 多选显隐：
  - `显示`：将选中集合统一设为 `visual.visible=true`
  - `隐藏`：将选中集合统一设为 `visual.visible=false`
  - 批量隐藏后保留 selection；可通过右侧“显示”或 `Shift+H` 恢复

## 节点编辑

- 拖拽移动：拖动节点
- 变换（缩放/旋转）：单选时出现 Transformer
  - 变换结束会回写 `width/height`，并将 `scaleX/scaleY` 规整回 1（避免叠加缩放）
- 隐藏节点：保留 Store 选中状态；画布不显示节点，也不显示 Transformer

## 文本节点

- 双击文本节点进入编辑（overlay textarea）
- 提交/回滚：
  - 单行文本：Enter 提交；ESC 回滚
  - 多行文本：Ctrl/⌘ + Enter 提交；ESC 回滚
  - blur：提交

## 业务属性

### 设备绑定

- 填写 `deviceId/deviceName`
- 规则：`deviceId` 为空视为“未绑定”（导出 JSON 会归一化）

### 动态测点挂载

- 只有“已绑定设备”时才允许新增/编辑测点
- 每个测点配置：
  - 标识（propertyId/propertyName）
  - 相对坐标与样式（x/y/fontSize/fill/fontFamily/align/visible）
  - 格式规则（unit/precision/prefix/suffix）

## 顶栏功能

- 撤销/重做
- 复制/粘贴/删除
- 视角按钮：放大/缩小/重置视角/适配画布
- 导入 JSON（会二次确认覆盖）
- 导出 JSON
- 导出 PNG（倍率 x1/x2/x3）

## 全局快捷键

来源：`packages/editor/src/app/composables/useGlobalHotkeys.ts`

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
