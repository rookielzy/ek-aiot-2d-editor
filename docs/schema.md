# 数据结构与 JSON Schema

> 源码类型：`packages/editor/src/types/schema.ts`  
> 导入校验：`packages/editor/src/utils/editorDocumentCodec.ts`

## Schema 版本

- 当前：`EditorSchemaVersion = 1`
- 导入时：`parseEditorDocumentJson()` 会强校验 `schemaVersion`，不匹配则报错

## 顶层文档：`EditorDocument`

字段：

- `schemaVersion: 1`
- `canvas: CanvasConfig`
- `nodes: NodeInstance[]`

刻意不包含（导出不污染编辑器临时态）：

- selection
- history（undo/redo）
- clipboard

## 画布：`CanvasConfig`

- `sizeMode`：`"fit"`（自适应）或 `"fixed"`（固定）
- `fixedSize`：`{ width, height }`（仅 `sizeMode="fixed"` 时生效）
- `backgroundColor`：背景色
- `grid`：
  - `enabled`
  - `size`
  - `color`
  - `opacity`
  - `strokeWidth`

## 节点：`NodeInstance`

基础字段：

- `id`：UUID
- `type`：节点类型（与 `materials/index.ts` 中 `MaterialItem.type` 对齐）
- `name`：
  - 文本节点：作为文本内容（可双击编辑）
  - 其它节点：作为实例名（当前主要用于展示/默认值）
- `geometryData?`：
  - 仅当 `type="pipe_path"` 时允许
  - 当 `type="pipe_path"` 时必填（否则导入报错）

### `visual`（几何 + 外观）

- 位置与尺寸：`x/y/width/height`
- 旋转：`rotation`
- 层级：`zIndex`
- 缩放：`scaleX/scaleY`
  - 当前策略：变换结束会把缩放折算回 `width/height`，并回写 `scaleX=1`、`scaleY=1`
- 可见性：`opacity/visible`
- 外观：`fill/stroke/strokeWidth`

### `geometryData`（仅 `pipe_path`）

用于描述管道的折线路径与样式开关。

- `kind`：固定为 `"pipe_path"`
- `points: PipePoint[]`：local points（相对该 node 的 local 坐标）
  - `points.length >= 2`
  - world 坐标：`worldX = visual.x + point.x`、`worldY = visual.y + point.y`
- `cornerRadius: number`：圆角开关
  - 当前实现只做 join/cap 形态切换：`0` 表示圆角、`>0` 表示直角（不做真实弯头半径）
- `dashed: boolean`：是否虚线
- `arrowStart: boolean`：起点箭头（可与 `arrowEnd` 同时开启）
- `arrowEnd: boolean`：终点箭头
- `flowEnabled: boolean`：是否开启流向动画渲染（仅 `display` 生效；`edit/preview` 不播放）
- `flowBindingKey?: string`：方向控制绑定 key（格式：`deviceId:propertyId`）
- `flowActiveValues?: Array<string | number | boolean>`：命中则 **forward**
- `flowReverseValues?: Array<string | number | boolean>`：命中则 **reverse**（与 active 重叠时 reverse 优先）
- `flowSpeedMode?: "fixed" | "value"`：速度映射模式（缺省视为 fixed）
- `flowSpeed?: number`：速度配置（单位 px/s）
  - fixed：表示固定速度
  - value：表示最大速度（max）
- `flowSpeedBindingKey?: string`：速度控制绑定 key（格式：`deviceId:propertyId`；仅 `flowSpeedMode="value"` 生效）

说明：

- `display` 下：若开启 `flowEnabled`，overlay 可见；未配置 `flowBindingKey` 时默认 forward（兼容旧文档）
- 匹配规则：严格相等（`string/number/boolean` 不互转）；缺失/`null`/未命中 → stop（overlay 可见但不动）
- 速度单位：px/s；全局 clamp `0..2000`
  - 若 `flowSpeed` 缺失：默认 `120`
  - `flowSpeedMode="value"`：读取 `bindingValues[flowSpeedBindingKey]`（需为 finite number），并 clamp 到 `0..max`
  - 最终 `speed<=0` 视为 stop（overlay 可见但不动；不进入 moving set；raf 可停）

导入默认值（字段缺失时）：

- `cornerRadius -> 0`
- `dashed -> false`
- `arrowStart -> false`
- `arrowEnd -> false`
- `flowEnabled -> false`
- `flowSpeedMode -> fixed`

### `businessData`（业务绑定）

#### `deviceInfo`

- `isBound: boolean`
- `deviceId?: string`
- `deviceName?: string`

当前 normalize 规则（写入 store 前会规整）：

- `deviceId` 为空 → `isBound=false`
- `deviceName` 为空 → 置为 `undefined`

#### `dataBindings: DataBindingItem[]`

用于挂载动态测点（文本随主节点联动）。

说明：

- 运行态真实值 `bindingValues` 不属于 `EditorDocument`
- 它由宿主在 `display` 模式通过 `bindingKey = deviceId:propertyId` 注入

## 测点：`DataBindingItem`

- `id`：UUID
- `propertyId`：测点标识（可为空字符串）
- `propertyName`：测点名称

### `relativeVisual`（相对坐标与样式）

- `x/y`：相对父节点 group 的偏移
- `fontSize/fill/fontFamily`
- `align`：`"left" | "center" | "right"`
- `visible`

### `format`（展示规则）

- `unit: string`
- `precision: number`
- `prefix?: string`
- `suffix?: string`

## 导入校验（`parseEditorDocumentJson` 摘要）

特点：

- 错误信息带路径（例如 `nodes[3].visual.width`）
- 关键范围校验（当前实现）：
  - `canvas.fixedSize.width/height`：`1..16384`
  - `canvas.grid.size`：`4..512`
  - `canvas.grid.opacity`：`0..1`
  - `canvas.grid.strokeWidth`：`1..8`
  - `binding.format.precision`：`0..6`

## 示例 JSON（最小可用）

> 下面示例字段与当前 `schema.ts` 对齐；你也可以先用编辑器“导出 JSON”拿到真实样例再对照。

```json
{
  "schemaVersion": 1,
  "canvas": {
    "sizeMode": "fit",
    "fixedSize": { "width": 1920, "height": 1080 },
    "backgroundColor": "#ffffff",
    "grid": {
      "enabled": true,
      "size": 24,
      "color": "#e2e8f0",
      "opacity": 1,
      "strokeWidth": 1
    }
  },
  "nodes": [
    {
      "id": "node-uuid-1",
      "type": "cooling_tower",
      "name": "1号冷却塔",
      "visual": {
        "x": 500,
        "y": 300,
        "width": 150,
        "height": 150,
        "rotation": 0,
        "zIndex": 0,
        "scaleX": 1,
        "scaleY": 1,
        "opacity": 1,
        "visible": true,
        "fill": "#0ea5e9",
        "stroke": "#000000",
        "strokeWidth": 0
      },
      "businessData": {
        "deviceInfo": { "isBound": true, "deviceId": "TOWER_01", "deviceName": "1号冷却塔" },
        "dataBindings": [
          {
            "id": "binding-uuid-1",
            "propertyId": "temp_in",
            "propertyName": "进水温度",
            "relativeVisual": {
              "x": -20,
              "y": -30,
              "fontSize": 13,
              "fill": "#dc2626",
              "fontFamily": "Arial",
              "align": "left",
              "visible": true
            },
            "format": { "unit": "°C", "precision": 1, "prefix": "进水:" }
          }
        ]
      }
    },
    {
      "id": "pipe-uuid-1",
      "type": "pipe_path",
      "name": "管道",
      "visual": {
        "x": 300,
        "y": 200,
        "width": 220,
        "height": 120,
        "rotation": 0,
        "zIndex": 1,
        "scaleX": 1,
        "scaleY": 1,
        "opacity": 1,
        "visible": true,
        "fill": "#000000",
        "stroke": "#0f172a",
        "strokeWidth": 4
      },
      "geometryData": {
        "kind": "pipe_path",
        "points": [
          { "x": 0, "y": 0 },
          { "x": 220, "y": 0 },
          { "x": 220, "y": 120 }
        ],
        "cornerRadius": 0,
        "dashed": false,
        "arrowStart": true,
        "arrowEnd": true,
        "flowEnabled": true,
        "flowBindingKey": "TOWER_01:flow_state",
        "flowActiveValues": [1, true, "forward"],
        "flowReverseValues": [-1, "reverse"]
      },
      "businessData": { "deviceInfo": { "isBound": false }, "dataBindings": [] }
    }
  ]
}
```
