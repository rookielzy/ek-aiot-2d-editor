# 数据结构与 JSON Schema

> 源码类型：`packages/editor-core/src/types/schema.ts`
> 导入校验：`packages/editor-core/src/utils/editorDocumentCodec.ts`

## Schema 版本

- 当前 canonical 版本：`EditorSchemaVersion = 4`
- 导入时：`parseEditorDocumentJson()` 接受 v1、v2、v3 或 v4；导出始终是 canonical v4
  - v1 会迁移为没有端口快照、`topologicalConnections: []`、没有 `canvas.underlay`、且 `dataSources: { connections: {}, bindings: {} }` 的 v4
  - v2 会迁移为没有 `canvas.underlay`、且 `dataSources: { connections: {}, bindings: {} }` 的 v4
  - v3 会保留 `canvas.underlay`（如存在）、忽略旧版 `runtimeDatasets` 并迁移为 `dataSources: { connections: {}, bindings: {} }` 的 v4
  - v4 中若省略 `dataSources` 会规范化为 `{ connections: {}, bindings: {} }`；规范导出始终包含 `dataSources`
- v2、v3、v4 必须显式包含 `topologicalConnections`；没有拓扑时使用空集合
- 引入画布底图时升到 v3（ADR-0075）；引入标准数据源与设备绑定模型 `dataSources` 时升到 v4（ADR-0077）：旧版编辑器会明确拒绝 v4 文档，而不是在重新保存时悄悄丢弃 `dataSources`

## 顶层文档：`EditorDocument`

字段：

- `schemaVersion: 4`
- `canvas: CanvasConfig`
- `nodes: NodeInstance[]`
- `topologicalConnections: TopologicalConnection[]`
- `dataSources: EditorDataSources`

刻意不包含（导出不污染编辑器临时态，且绝不泄露密钥）：

- selection
- history（undo/redo）
- clipboard
- `bindingValues` 真实值与实时遥测响应
- 明文 Bearer Token / API Key 密钥（仅保存 `credentialRef`）、测试参数会话覆盖值与瞬态 `deviceName` 缓存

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
- `snapping?`：`{ enabled }`
- `underlay?: CanvasUnderlay`：画布底图（见下节）

### 画布底图：`CanvasUnderlay`

画布自身携带的一页外部图纸，是画布属性而不是画布对象（ADR-0072）：每份文档最多一张，不能被
选择、移动或组织。文档只保存引用和尺寸元数据，文件本身由宿主负责（ADR-0076）。

- `kind: "pdf"`
- `src: string`：不透明引用（URL、宿主资源 id 或 dataURL），非空；按原值保存，不做 trim
- `page: number`：从 1 开始的整数页码
- `pageSize: { width, height }`：应用页面旋转后的 CropBox 尺寸，单位 pt，正数
- `width/height`：底图绘制的世界尺寸，整数 `1..16384`；底图始终以世界坐标 (0,0) 为原点按此尺寸
  绘制，之后修改 `fixedSize` 或 `sizeMode` 不会拉伸底图
- `opacity: number`：`0..1`
- `visible: boolean`
- `fileName?: string`：仅用于界面展示

世界尺寸由公开纯函数 `resolveUnderlayWorldSize(pageSize)` 计算：`pageSize × 96/72` 后取整；任一边
超过 16384 时等比缩小到上限以内（长边恰为 16384），每边至少为 1，宽高比误差不超过取整误差。

底图只通过以下可撤销命令修改：

- `createSetCanvasUnderlayCommand({ src, page, pageSize, fileName?, opacity?, visible? })`
  （`canvas.underlay.set`）：设置或替换底图，同时把 `sizeMode` 设为 `fixed`、`fixedSize` 设为底图
  世界尺寸，只产生一次 revision 和一条历史记录。已有节点的世界坐标不变；输出
  `{ outOfBoundsNodeIds }` 列出外接框（含旋转与缩放）不完全位于新画布内的节点。非法输入在
  创建命令时抛出带路径的 `TypeError`。
- `createRemoveCanvasUnderlayCommand()`（`canvas.underlay.remove`）：移除底图，不改变画布尺寸。
- `createUpdateCanvasUnderlayCommand({ opacity?, visible? })`（`canvas.underlay.update`）：修改透明度
  （截断到 `0..1`）或显示状态；没有底图时为 no-op。

其他画布设置命令、复制粘贴和删除节点都不会携带或丢失底图。底图命令本身与模式无关，Vue
`EditorStore` 与 React `EditorController` 分别暴露对应的 `setCanvasUnderlay`、
`removeCanvasUnderlay`、`updateCanvasUnderlay` action，只读和非 edit 模式由壳层现有的模式守卫拒绝。

## 节点：`NodeInstance`

基础字段：

- `id`：UUID
- `type`：节点类型（与 `materials/index.ts` 中 `MaterialItem.type` 对齐）
- `name`：
  - 文本节点：作为文本内容（可双击编辑）
  - 其它节点：作为实例名（当前主要用于展示/默认值）
- `geometryData?`：
  - 当 `type="pipe_path"` 时为 `PipeGeometryData`
  - 当 `type="connection_route"` 时为 `ConnectionRouteGeometryData`
  - 上述两种节点均要求 geometry 与 node type 一致且必填
- `connectionPorts?: ConnectionPort[]`：从物料端口定义复制到实例的稳定端口快照

实例快照是文档拓扑的权威来源。session 中的 material 目录只决定新实例的初始快照；后续
material 定义变化不会修改、补全或重新解释已保存节点的端口。更新既有端口必须经过显式文档
命令或用户操作，不能依靠目录同步。
物料来源端口与文档作者新增端口进入实例后使用完全相同的数据形状，不保存来源、目录 label、
草稿、角度、占用或 editor mode。删除物料来源端口后，导出、重载和替换 session material
目录都不会自动恢复它。

### `ConnectionPort`

`MaterialItem.connectionPorts?` 与 `NodeInstance.connectionPorts?` 使用同一契约：

- `id`：同一物料或节点内非空且唯一的稳定 ID
- `name`、`category`：非空字符串
- `description?`、`medium?`：可选说明与介质
- `role`：`"inlet" | "outlet" | "bidirectional"`
- `position`：节点局部归一化坐标 `{ x, y }`，每轴范围均为 `0..1`
- `outward`：非零有限向量；导入后会规范化为单位向量

端口 ID 只在所属节点内稳定，完整拓扑端点身份是 `(nodeId, portId)`。复制节点会生成新的
`nodeId` 并保留对象本地 `portId`；复制内部拓扑时只重映射 endpoint 的 `nodeId`。因此副本端口
仍可与原端口对应，但不会与原节点形成同一完整身份。端口名称不是身份；旧 v2 文档中的重名
端口和当前目录中缺失的历史 medium 会按原值 round trip，不会在导入时自动改名、清空或补来源。

公开纯函数 `projectConnectionPortPose(port, node.visual)` 会应用节点尺寸、正负缩放（含镜像）、
角度制旋转和平移，返回端口世界位置与单位方向；该函数不依赖 Konva、DOM 或 session 物料目录。

### `visual`（几何 + 外观）

- 位置与尺寸：`x/y/width/height`
- 旋转：`rotation`
- 层级：`zIndex`
- 缩放：`scaleX/scaleY`
  - 当前策略：变换结束会把缩放折算回 `width/height`，并回写 `scaleX=1`、`scaleY=1`
- 可见性：`opacity/visible`
- 外观：`fill/stroke/strokeWidth`

### `PipeGeometryData`（仅 `pipe_path`）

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

### `ConnectionRouteGeometryData`（仅 `connection_route`）

连接路径是拓扑连接的一对一视觉投影，与自由绘制的 `pipe_path` 语义独立：

- `kind`：固定为 `"connection_route"`
- `connectionId`：反向引用唯一的拓扑连接
- `mode`：`"orthogonal" | "free"`
- `waypoints`：按序保存 `{ id, position: { x, y } }` 世界坐标途经点
- `points`：至少两个有限的 node-local canonical 路径点
- `clearance`：非负安全间距；首版默认 `8`
- `leadLength`：正数端口引出长度；首版默认 `16`

连接路径节点的 `visual.x/y/width/height` 由路由器返回的世界路径投影得到。自动拐点保存在
`points` 中并可重新生成；只有 `waypoints`、mode 和路由参数属于持久路线约束。

## 拓扑连接：`TopologicalConnection`

- `id`：非空且在 `topologicalConnections` 内唯一
- `source` / `target`：明确的 `{ nodeId, portId }` 引用
- `routeNodeId`：引用唯一的 `connection_route` 节点

导入要求连接与路径双向一对一引用一致。source 只允许 `outlet | bidirectional`，target 只允许
`inlet | bidirectional`；端口不可重复占用，category 必须相同，两个显式 medium 必须相同。
省略 medium 的端口按 category 级通用端口处理。视觉 `pipe_path` 不参与这些拓扑约束。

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

## 数据源与设备绑定：`dataSources`

`dataSources` 是 Schema v4 顶层必填字段（ADR-0077），保存文档级 HTTP JSON 数据源连接定义与节点设备绑定关系。文档中绝不保存明文密钥、实时遥测数据、测试参数会话覆盖值或瞬态设备名称缓存。

```ts
interface EditorDataSources {
  connections: Record<string, DataConnection>;
  bindings: Record<string, NodeDeviceBinding>;
}
```

### `DataConnection`

保存在 `dataSources.connections[connectionId]` 中（记录键必须等于 `connection.id`）：

- `id: string`：非空且在 `connections` 内唯一（拒绝 `__proto__` / `constructor` / `prototype`）
- `name: string`：非空且规范化后在 `connections` 内唯一
- `baseUrl: string`：绝对 `http://` 或 `https://` 地址，不允许嵌入 `user:pass@`、查询字符串 `?`、片段 `#` 或控制字符
- `auth: DataConnectionAuth`：
  - `{ kind: "none" }`
  - `{ kind: "bearer", credentialRef: string }`
  - `{ kind: "api-key", credentialRef: string, headerName: string }`（`headerName` 默认 `"X-API-Key"`，需为合法 HTTP header token）
- `headers: Record<string, string>`：随每次请求发送的非秘密公共请求头；禁止包含保留认证头（`authorization`、`cookie`、`proxy-authorization`、`set-cookie`）或与当前 `api-key` `headerName` 冲突（大小写不敏感）
- `timeoutMs: number`：正整数，范围 `1..600000`（默认 `10000`）
- `deviceEndpoints?: Partial<Record<"deviceList" | "deviceRealtime", DataDeviceEndpointRequest>>`：标准 IoT 设备列表与实时数据接口配置

### `DataDeviceEndpointRequest` 与 `DataQueryParameterDraft`

- `method: "GET" | "POST"`
- `readOnly: boolean`：`POST` 必须显式为 `true`（仅允许只读查询，禁止用于设备控制，且不会自动轮询）
- `path: string`：相对路径（禁止绝对 URL、协议相对 `//`、反斜杠 `\`、控制字符及 `.` / `..` 路径穿越片段）
- `parameters: DataQueryParameterDraft[]`：
  - `name: string`（唯一且合法标识符）
  - `type: "string" | "number" | "boolean"`
  - `location?: "auto" | "path" | "query" | "body"`（`GET` 拒绝 `body`；`path` 占位符 `{name}` 必须与定义双向匹配）
  - `defaultValue?: string | number | boolean`（可选；类型必须与 `type` 一致）

### `NodeDeviceBinding`

保存在 `dataSources.bindings[nodeId]` 中（封闭三元组，记录键必须等于 `binding.nodeId`）：

- `nodeId: string`：必须指向 `nodes` 中已存在且可绑定的节点（禁止绑定 `pipe_path` 与 `connection_route`）
- `connectionId: string`：非空数据源连接 ID（允许导入时存在悬空 `connectionId`，不阻断打开文档，并在属性面板呈现降级提示与“打开数据源管理”入口）
- `deviceId: string`：非空设备 ID（不持久化瞬态 `deviceName`）

与 `node.businessData.deviceInfo` 的共存与同步规则：

- 通过 `createSetNodeDeviceBindingCommand` 建立绑定时，自动同步 `node.businessData.deviceInfo = { isBound: true, deviceId }`
- 通过 `createClearNodeDeviceBindingCommand` 解绑时，删除 `dataSources.bindings[nodeId]` 并重置 `deviceInfo = { isBound: false }`，同时保留节点已配置的 `dataBindings` 与 `runtimeStyle.visualRules`
- 通过 `createSetNodeDeviceInfoCommand` 手动或从宿主 `bindingCatalog` 绑定时，自动移除该节点的 `dataSources.bindings[nodeId]`，保证每个节点只处于“数据源绑定 / 手动或目录绑定 / 未绑定”三者之一
- 删除节点会自动级联清理其 `dataSources.bindings[nodeId]`（支持撤销恢复）；复制/粘贴节点子图会自动提取所引用连接并按结构去重合并，保留绑定关系并提示副本仍关联同一设备
- 正在被 `bindings` 引用的连接无法直接删除（命令返回 `domainError.code = "data-connection-in-use"`）

运行与安全边界：

- `@ek-aiot/2d-editor-core` 不内置 `fetch`；宿主向 `EditorShell` / `ReactEditorShell`（或 `createCoreDataService`）注入 `dataRequestExecutor`、`dataCredentials`、`dataAuthRevision`、`dataMaxResponseBytes`
- 仅 `display` 模式自动订阅已绑定连接的 `deviceRealtime`（`GET` 5s 间隔，`POST` 仅按需）；`edit` / `preview` 零后台轮询
- 详细接口 wire contract 与调度规则见 `./data-protocol.md`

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
  - `canvas.underlay`（v3/v4）：`kind` 为 `"pdf"`；`src` 非空；`page` 为 `>= 1` 的整数；
    `pageSize.width/height` 为正数；`width/height` 为 `1..16384` 的整数；`opacity` 为 `0..1`；
    `visible` 为布尔值；`fileName` 可选，存在时为字符串。错误路径形如
    `canvas.underlay.opacity`、`canvas.underlay.pageSize.width`
  - `binding.format.precision`：`0..6`
  - `dataSources.connections[id]`：`baseUrl` 必须是无内嵌凭证/无查询串的 HTTP(S) URL；`timeoutMs` 为 `1..600000` 整数；`auth` 必须合法；`headers` 禁止保留认证头与原型污染键；`deviceEndpoints.deviceList` / `deviceRealtime` 校验方法、`POST` 的 `readOnly === true`、相对安全路径及参数定义
  - `dataSources.bindings[nodeId]`：`nodeId` 必须指向存在且可绑定的节点，`connectionId` 与 `deviceId` 非空（允许悬空 `connectionId` 以降级保留）

## 示例 JSON（最小可用）

> 下面示例字段与当前 `schema.ts` 对齐；你也可以先用编辑器“导出 JSON”拿到真实样例再对照。

```json
{
  "schemaVersion": 4,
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
      "connectionPorts": [
        {
          "id": "supply",
          "name": "供水口",
          "role": "outlet",
          "category": "process-piping",
          "medium": "chilled-water",
          "position": { "x": 1, "y": 0.5 },
          "outward": { "x": 1, "y": 0 }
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
  ],
  "topologicalConnections": [],
  "dataSources": {
    "connections": {
      "conn-plant-1": {
        "id": "conn-plant-1",
        "name": "Plant IoT",
        "baseUrl": "https://iot.example.com",
        "auth": { "kind": "bearer", "credentialRef": "plant-bearer" },
        "headers": {},
        "timeoutMs": 10000,
        "deviceEndpoints": {
          "deviceList": {
            "method": "GET",
            "readOnly": true,
            "path": "/api/devices",
            "parameters": []
          },
          "deviceRealtime": {
            "method": "GET",
            "readOnly": true,
            "path": "/api/devices/realtime",
            "parameters": []
          }
        }
      }
    },
    "bindings": {
      "node-uuid-1": {
        "nodeId": "node-uuid-1",
        "connectionId": "conn-plant-1",
        "deviceId": "TOWER_01"
      }
    }
  }
}
```
