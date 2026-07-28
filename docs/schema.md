# 数据结构与 JSON Schema

> 源码类型：`packages/editor-core/src/types/schema.ts`
> 导入校验：`packages/editor-core/src/utils/editorDocumentCodec.ts`

## Schema 版本

- 当前 canonical 版本：`EditorSchemaVersion = 2`
- 导入时：`parseEditorDocumentJson()` 接受 v1/v2；v1 会确定性迁移为 v2
- v1 的纯几何管道迁移后仍是自由管道，不推断 `connectionData`
- 大于 v2 的未知版本会明确报错；旧客户端也必须拒绝未知的 v2 语义

## 顶层文档：`EditorDocument`

字段：

- `schemaVersion: 2`
- `canvas: CanvasConfig`
- `nodes: NodeInstance[]`
- `runtimeDatasets?: RuntimeHttpDataset[]`

刻意不包含（导出不污染编辑器临时态）：

- selection
- history（undo/redo）
- clipboard
- `bindingValues` 真实值
- HTTP 数据源测试时填写的 token / tenant / cookie 等会话变量真实值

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
- `ports?: MaterialPortDefinition[]`：从物料创建节点时持久化的稳定端口快照
- `geometryData?`：
  - 仅当 `type="pipe_path"` 时允许
  - 当 `type="pipe_path"` 时必填（否则导入报错）
- `connectionData?`：仅 `pipe_path` 可用；存在时该节点是语义管道

### `ports?`（持久化端口）

- `id`：节点内稳定且唯一的端口 ID
- `direction`：`"input" | "output" | "bidirectional"`
- `medium`：非空介质标识，例如 `water`
- `role`：非空业务角色，例如 `chilled-water-supply`
- `anchor`：归一化 `{ x, y }`，两个分量都必须在 `[0, 1]`

节点持久化端口快照，因此文档导入、拓扑校验和 Agent 规划不依赖当前运行时物料目录。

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

### `connectionData?`（仅 `pipe_path`）

- `source: { nodeId, portId }`
- `target: { nodeId, portId }`

存在 `connectionData` 时，source 必须引用 output/bidirectional 端口，target 必须引用
input/bidirectional 端口，且两端 `medium` 必须一致。端点节点或端口缺失时文档导入失败。

说明：

- `display` 下：若开启 `flowEnabled`，overlay 可见；未配置 `flowBindingKey` 时默认 forward（兼容旧文档）
- `flowBindingKey/flowSpeedBindingKey` 直接作为 `bindingValues` 的 key 使用（仅 trim；不做结构化校验；不使用 pipe 自身 `deviceInfo` 拼 key）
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

### `runtimeStyle?`（运行态视觉规则配置；导入/导出可复现）

用于描述“运行态视觉（M3）”的配置项（规则本身会进 JSON），但**运行态值不进入文档**：

- 运行态值由宿主通过 `bindingValues` 注入（见 `docs/integration.md#4.4 bindingValues`）
- 规则仅在 `mode="display"` 时生效；离开 `display` 会回退到静态 `visual.fill/stroke/opacity/visible`（并停止 blink）

#### `runtimeStyle.visualRules?: RuntimeVisualRule[]`（2.2.1/2.2.2/2.2.3：fill/stroke/opacity/visible/blink）

字段：

- `id: string`：规则 id
- `propertyId: string`：测点标识（会 trim）
  - 为空串时等价于“未配置”，不会命中任何 `bindingValues`
  - 绑定 key：`deviceId` 来自节点设备绑定；若节点未绑定设备（缺少 `deviceId`），则无法生成 `bindingKey`，规则不会命中任何 `bindingValues`
- `target: "fill" | "stroke" | "opacity" | "visible" | "blink"`：影响目标
- `mode: "boolean" | "enum" | "threshold"`：匹配模式
- `cases: Array<{ when, value }>`：匹配列表（按数组顺序，**首命中即返回**）

约束：

- `target="fill|stroke"`：`value` 只允许 `#RRGGBB`
- `target="opacity"`：`value` 为 `0..1` number（导入 JSON 时超界会报错）
- `target="visible"`：`value` 为 boolean
- `target="blink"`：`value` 为 `0..1` number（导入 JSON 时超界会报错；语义为 dimFactor）
- 匹配顺序：同一 target 若存在多条 rule，按 `visualRules` 数组顺序依次尝试，首命中返回
- 非法值策略：缺失/`null`/`undefined`/`NaN`/非预期类型时不命中，回退静态样式

`mode` 语义：

- boolean：
  - `when: boolean`
  - `bindingValues[bindingKey]` 必须是 boolean 才会参与匹配
- enum：
  - `when: string | number | boolean`（严格相等，不做类型互转）
  - runtime value 为 number 时必须是 finite number
  - `when` 为 string 时会 trim；空串视为不命中
- threshold：
  - `when: { min?: number; max?: number }`
  - runtime value 必须是 finite number
  - 判定为闭区间：`min <= value <= max`（min/max 任一缺失则按单边区间处理）
  - `min/max` 都缺失 或 `min>max` 时该 case 不命中

渲染说明（`image/svg`）：

- fill：以“背景高亮（半透明）”呈现
- stroke：以“状态描边（矩形边框）”呈现

补充（弱化规则）：

- opacity：命中时覆盖节点 `visual.opacity`（作用于整个节点 group）
- visible：命中时覆盖节点 `visual.visible`（可在 display 显示“静态隐藏”的节点）

补充（blink）：

- blink：命中时按相位对节点 group 做 opacity 闪烁
  - `dimFactor`：暗相倍率（0..1）
  - `baseOpacity`：`runtime opacity override ?? visual.opacity`
  - `finalOpacity`：`baseOpacity * (phaseOn ? 1 : dimFactor)`（固定周期 800ms）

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
- `status` 为 `"legacy" | "resolved"`；缺失时 canonical normalize 补为 `legacy`

#### `pendingBindings?: PendingDataBindingItem[]`

用于保存无法从安全数据点目录唯一解析的待绑定项，不参与运行态 key 收集或渲染：

- `id`：与同节点 `dataBindings` 共用唯一 ID 命名空间
- `status`：固定为 `"pending"`
- `propertyName`：期望绑定的数据点名称
- `propertyIdHint?`：可选的稳定标识提示
- `reason`：`"no-match" | "ambiguous-match"`

## HTTP 数据源：`runtimeDatasets?`

`runtimeDatasets` 是文档级可选字段，用于保存作者配置的 HTTP 数据源定义。它属于可序列化
authoring metadata，会随 JSON 导入/导出；但数据源测试变量值、生产环境 token、以及运行态
`bindingValues` 仍然不进入文档。

字段：

- `id: string`
- `name: string`
- `enabled: boolean`
- `request: RuntimeHttpDatasetRequest`
- `mapping: RuntimeHttpDatasetMapping`

### `RuntimeHttpDatasetRequest`

- `method: "GET" | "POST"`
- `url: string`：支持 `${name}` 占位符
- `query: RuntimeHttpDatasetEntry[]`
- `headers: RuntimeHttpDatasetEntry[]`
- `bodyJson?: string`：仅 POST 使用；必须是 JSON object 文本
- `includeRequiredKeys: boolean`：是否自动携带 `collectRequiredBindingKeys(doc)` 的结果
- `requiredKeysParamName: string`：默认 `"keys"`
- `intervalMs: number`
- `timeoutMs: number`

`RuntimeHttpDatasetEntry`：

- `id: string`
- `key: string`
- `value: string`：支持 `${name}` 占位符
- `enabled: boolean`

### `RuntimeHttpDatasetMapping`

- `{ mode: "v1" }`：响应体使用 Runtime 数据协议 v1
- `{ mode: "object", objectPath: string }`：读取对象路径，将对象字段转成 `bindingValues`
- `{ mode: "array", arrayPath: string, keyField: string, valueField: string }`：读取数组路径，
  每个元素按 key/value 字段转成 `bindingValues`

结构化路径是受限的点号路径，例如 `data.values`、`items`、`value`。第一版不支持 JS、
JSONPath filter、通配符或表达式。

运行边界：

- Vue `EditorShell mode="display"` 会为当前 store 文档内 enabled `runtimeDatasets` 自动轮询
- 宿主通过 `runtimeDatasetVariables` 注入 `${tenant}`、`${token}` 等真实变量值；这些值不进入
  schema
- React / framework-free core 场景由宿主读取文档、注入变量、创建官方 helper，并把合并后的
  `bindingValues` 传给渲染层
- 多个 enabled dataset 映射出相同 key 时，UI 会提示冲突；运行 helper 合并时按 dataset 顺序
  后者覆盖前者

## 测点：`DataBindingItem`

- `id`：UUID
- `status`：`"legacy" | "resolved"`；canonical v2 输出总是显式存在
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
  - `ports[].anchor.x/y`：`0..1`
  - 端口 ID 唯一、方向合法、介质/角色非空
  - 语义管道端点存在、方向兼容且介质一致
  - `runtimeDatasets[].request.method`：`GET | POST`
  - `runtimeDatasets[].request.intervalMs/timeoutMs`：正数
  - `runtimeDatasets[].mapping.mode`：`v1 | object | array`

## 示例 JSON（最小可用）

> 下面示例字段与当前 `schema.ts` 对齐；你也可以先用编辑器“导出 JSON”拿到真实样例再对照。

```json
{
  "schemaVersion": 2,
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
      "ports": [
        {
          "id": "inlet",
          "direction": "input",
          "medium": "water",
          "role": "cooling-water-return",
          "anchor": { "x": 0, "y": 0.5 }
        },
        {
          "id": "outlet",
          "direction": "output",
          "medium": "water",
          "role": "cooling-water-supply",
          "anchor": { "x": 1, "y": 0.5 }
        }
      ],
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
      "runtimeStyle": {
        "visualRules": [
          {
            "id": "rule-uuid-1",
            "propertyId": "run_state",
            "target": "fill",
            "mode": "enum",
            "cases": [
              { "when": "running", "value": "#22c55e" },
              { "when": "stopped", "value": "#ef4444" }
            ]
          },
          {
            "id": "rule-uuid-2",
            "propertyId": "alarm_level",
            "target": "stroke",
            "mode": "threshold",
            "cases": [
              { "when": { "min": 1 }, "value": "#f59e0b" },
              { "when": { "min": 2 }, "value": "#ef4444" }
            ]
          }
        ]
      },
      "businessData": {
        "deviceInfo": { "isBound": true, "deviceId": "TOWER_01", "deviceName": "1号冷却塔" },
        "dataBindings": [
          {
            "id": "binding-uuid-1",
            "status": "resolved",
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
