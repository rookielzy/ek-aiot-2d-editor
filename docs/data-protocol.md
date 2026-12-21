# 数据源与标准 IoT 设备接口协议（Schema v6）

> 面向宿主应用与服务端对接方。说明 Schema v6 的数据源架构、宿主请求执行器与凭证安全边界、标准 HTTP JSON IoT 设备接口（`deviceList` / `deviceRealtime`）、实时轮询调度与 2D 画布消费契约。

## 1. 架构边界与安全模型

- **核心零 `fetch`、零明文密钥（ADR-0077）**：`@ek-aiot/2d-editor-core` 与 `EditorDocument` 不包含任何内置网络请求实现或明文密钥。
- **文档只存非秘密元数据**：`EditorDocument.dataSources` 仅保存连接定义（`baseUrl`、认证方式与 `credentialRef`、非秘密公共请求头、超时、`deviceList`/`deviceRealtime` 端点）以及节点设备绑定 `{ nodeId, connectionId, deviceId }`。
- **宿主拥有网络执行与密钥注入**：宿主向 Vue `EditorShell`、React `ReactEditorShell` 或 `createCoreDataService` 传入：
  - `dataRequestExecutor?: DataRequestExecutor | null`：执行已校验的 `DataRequestDescriptor`，按 `request.auth` 与 `credentialRef` 注入认证头并返回 `DataResponseDescriptor`（`{ status, body, contentType, headers }`）。
  - `dataCredentials?: readonly DataCredentialDescriptor[]`：宿主可用凭证列表（`{ ref, label, available }`），供表单选择与状态展示。
  - `dataAuthRevision?: number | string`：宿主刷新令牌后递增或变更该值，用于恢复因 HTTP 401/403 暂停的实时通道。
  - `dataMaxResponseBytes?: number`：单次响应最大字节上限（默认 `1_048_576` = 1 MiB）。
- **只读与模式隔离**：
  - `edit` / `preview` 模式 **零后台轮询**，仅在用户显式点击“运行请求”或打开设备/属性选择器时发起单次请求。
  - `display` 模式自动订阅节点和管道方向、速度明确引用且已配置实时接口的连接，切回 `edit` / `preview` 立即中止在途请求并清空数据源实时叠加，恢复宿主 `bindingValues`。

## 2. 宿主请求执行器契约：`DataRequestExecutor`

```ts
export interface DataRequestDescriptor {
  method: "GET" | "POST";
  readOnly: boolean;
  url: string;
  headers: Readonly<Record<string, string>>;
  body: JsonValue | null;
  auth:
    | { kind: "none" }
    | { kind: "bearer"; credentialRef: string }
    | { kind: "api-key"; credentialRef: string; headerName: string };
  credentialRef: string | null;
  timeoutMs: number;
  maxResponseBytes: number;
  signal: AbortSignal;
}

export interface DataResponseDescriptor {
  status: number;
  body: string;
  contentType?: string | null;
  headers?: Readonly<Record<string, string>>;
}

export type DataRequestExecutor = (
  request: DataRequestDescriptor,
) => Promise<DataResponseDescriptor> | DataResponseDescriptor;
```

宿主实现执行器时应遵循：

1. 克隆 `request.headers` 后再注入 `Authorization: Bearer <secret>` 或 `[request.auth.headerName]: <secret>`，不修改入参对象。
2. 透传 `request.signal` 给底层 `fetch` / HTTP 客户端以支持超时、取消与模式切换中断。
3. 当 `request.body !== null` 时序列化为 JSON 字符串并补充 `Content-Type: application/json`。
4. 参考实现见 `apps/playground/src/dataSourceExecutor.ts`、`apps/react-playground/src/dataSourceExecutor.ts` 与 `docs/examples/react-core/data-sources.ts`。

## 3. 标准 IoT HTTP JSON Wire Contract

一个数据源连接需同时配置 `deviceList` 与 `deviceRealtime` 两项标准接口，才可用于右侧“设备绑定”面板的设备选择。所有响应必须为 JSON（`application/json` 或 `+json`）且由核心 `validateDeviceEndpointResponse()` 严格校验。

### 3.1 设备列表：`deviceList` (`DataDeviceListItem[]`)

用于节点绑定时的虚拟化设备下拉选择（`DeviceSelect`）。返回 JSON 数组：

```ts
export interface DataDeviceListItem {
  deviceId: string; // 非空字符串，数组内唯一
  deviceName: string; // 非空字符串
  ext?: Record<string, JsonValue>; // 可选扩展对象
}
```

> 注意：`deviceList` 仅表达设备目录身份，**不包含** `runningStatus`；实时运行状态由 `deviceRealtime` 承载。

示例响应：

```json
[
  {
    "deviceId": "pump-1",
    "deviceName": "Pump 1",
    "ext": { "location": "North Pump Room" }
  },
  {
    "deviceId": "chiller-1",
    "deviceName": "Chiller 1"
  }
]
```

### 3.2 设备实时数据：`deviceRealtime` (`DataDeviceRealtimeItem[]`)

用于 `display` 模式实时渲染（测点文本、矩形旋转反馈、管道方向与速度）以及编辑时的字段选择和样例预览。返回 JSON 数组：

```ts
export interface DataDeviceRealtimeField {
  key: string; // 非空字符串，同一设备内唯一
  desc: string; // 非空展示描述
  valueType: "number" | "string" | "boolean";
  value: string | number | boolean | null; // 非 null 时必须与 valueType 严格匹配（number 必须有限）
  unit?: string; // 仅 valueType === "number" 时允许提供
  valueEnum?: readonly { value: string | number | boolean; desc: string }[]; // 可选枚举映射
  ext?: Record<string, JsonValue>;
}

export interface DataDeviceRealtimeItem {
  deviceId: string; // 非空字符串，数组内唯一
  runningStatus: number; // 整数，必须出现在 runningStatusEnum 中
  runningStatusEnum: readonly { value: number; desc: string }[];
  observedAt?: string; // 可选 UTC ISO-8601 时间戳（含合法日历日期校验）
  data: readonly DataDeviceRealtimeField[];
}
```

示例响应：

```json
[
  {
    "deviceId": "pump-1",
    "runningStatus": 42,
    "runningStatusEnum": [
      { "value": 17, "desc": "离线" },
      { "value": 42, "desc": "运行中" }
    ],
    "observedAt": "2026-12-15T00:00:00Z",
    "data": [
      {
        "key": "temperature",
        "desc": "温度",
        "valueType": "number",
        "value": 26.4,
        "unit": "°C"
      },
      {
        "key": "power",
        "desc": "开关状态",
        "valueType": "boolean",
        "value": true,
        "valueEnum": [
          { "value": true, "desc": "开启" },
          { "value": false, "desc": "关闭" }
        ]
      }
    ]
  }
]
```

校验失败时（例如顶层不是数组、重复 `deviceId`、`runningStatus` 不在 `runningStatusEnum` 中、非 `number` 字段带有 `unit` 或非法 `observedAt`），服务会返回带精确 JSON 路径的 `response-device-contract` 问题（例如 `$[0].data[1].unit`）。

## 4. 请求构造、调度与错误语义

- **路径与参数安全**：
  - `baseUrl` 仅接受 `http:` / `https:`，拒绝内嵌凭证、查询串与片段。
  - `path` 必须为相对路径，拒绝绝对 URL、协议相对地址 `//`、反斜杠与 `.` / `..` 路径穿越。
  - 参数支持 `string | number | boolean` 与 `auto | path | query | body` 位置；`GET` 拒绝 `body` 参数；`POST` 必须显式确认 `readOnly: true`。
- **实时通道调度（`CoreDataService`）**：
  - **并发队列**：全局最大 4 路并发请求，每条连接单飞去重（single-flight）。
  - **自动轮询**：仅 `GET` 接口在有活跃订阅者（`display` 模式或宿主 `subscribeNodeDeviceRealtime`）时以默认 `5000 ms` 完成间隔轮询（`DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS`）。
  - **只读 `POST`**：仅在手动测试、按需读取（`readDeviceEndpoint`）或显式刷新（`refreshDeviceRealtime`）时执行，不自动轮询或重试。
  - **退避重试**：`GET` 遇到 HTTP 408 / 429 / 5xx、超时或传输失败时按指数退避重试（上限 `60000 ms`，尊重 `Retry-After` 响应头）。
  - **认证暂停与恢复**：遇到 HTTP 401 / 403 时进入 `status: "paused"` 并停止轮询，直到宿主更新 `dataAuthRevision`（触发 `setHostCapabilities({ authRevision })`）或显式调用 `refreshDeviceRealtime(connectionId)`。

## 5. 与 2D 画布的运行态与编辑态桥接

### 5.1 `display` 模式多连接隔离与宿主叠加

`projectDataSourceRuntimeValues({ snapshot, realtimeByConnectionId, hostScopedBindingValues, hostBindingValues })` 返回四组画布数据和诊断列表 `ambiguousBindingKeys`。调用 `stage.setBindingValues(bindingValues, nodeBindingValues, nodeEnumLabels, pipeBindingValues)` 时按此顺序完整传入。

1. `bindingValues` 保留无歧义的扁平键 `deviceId:propertyId`。多条连接对应同一个键时，省略该键，避免最后一条连接覆盖其他来源。
2. `nodeBindingValues[nodeId]` 仅叠加所属连接的读数。默认情况下，接口返回的值（包括 `null`）优先于宿主同名键。
3. `nodeEnumLabels[nodeId]` 提供匹配当前值的枚举文案，测点优先显示该文案。
4. `pipeBindingValues[pipeNodeId]` 分别解析 `flowBinding`、`flowSpeedBinding` 的连接、设备和字段。方向使用原始值严格匹配，反向优先。速度只接受有限数字，单位为 px/s，超过上限按上限播放。

### 5.2 字段发现与宿主推送

选定设备后按需读取一次 `deviceRealtime`。运行状态在前，其后依次为 `data[]` 中的字段，显示名称、样例值、单位或枚举文案。读取失败时可重试。新设备有有效样例却缺少原字段时保留测点，提示更换或删除。

宿主推送只提供运行值，不产生候选设备或字段，也不进入文档。宿主用 `collectRequiredBindingSources(doc)` 获取按连接去重的需求，换图或换绑后重新计算。旧的 `collectRequiredBindingKeys(doc)` 仍可用于无歧义的扁平键。测点、已启用的矩形旋转反馈、管道方向与跟随数据项的速度共用订阅。取消显示文字测点后，已启用规则的运行条件和数值参数字段仍参与收集。请在同一快照中提供两者，数值参数只接受有限数字，字符串 "63" 会显示类型错误。含冒号的反馈字段请用完整推送，旧扁平键不能表示它。当只有来源不明的扁平值可用时，画布也会提示歧义。使用内置连接时无需另建轮询。

```ts
const hostScopedBindingValues = [
  { connectionId: "a", deviceId: "P-01", propertyId: "temp", value: 35 },
  { connectionId: "b", deviceId: "P-01", propertyId: "temp", value: 85 },
];
const projected = projectDataSourceRuntimeValues({
  snapshot: doc,
  realtimeByConnectionId,
  hostScopedBindingValues,
  hostBindingValues: { "P-01:temp": 50 },
});
```

按连接、设备、字段依次查所属接口、宿主完整推送、无歧义的旧扁平键。仅缺项时继续查找，显式 `null`、`0`、`false` 和空字符串均保留。例中接口缺项时两站各取 35、85。若 B 的接口明确返回 `null`，其测点显示 `--`，管道读取 `null`。

完整推送为当前快照，每次替换数组，同一身份重复时取最后一条未被拒绝的有效值。标识须为非空字符串，值可为有限数值、字符串、布尔值或 `null`。请传入含 `nodes` 的完整文档以识别测点、旋转反馈和管道引用。扁平键冲突时，`ambiguousBindingKeys` 给出被忽略的宿主键及候选连接，例如 `[{ key: "P-01:temp", connectionIds: ["a", "b"] }]`。可据此改用完整推送。

### 5.3 权威来源、质量与时效

在每份完整快照中随字段传入可选元数据。以下读数由网关负责，每两秒必须有一次新采样。所有时间戳使用 Unix 毫秒。

```ts
const reading: ScopedBindingValue = {
  connectionId: "a",
  deviceId: "P-01",
  propertyId: "temp",
  value: 35,
  authority: "host",
  sourceId: "gateway-1",
  sequence: 9,
  sampledAt: 1730000000000,
  receivedAt: 1730000000100,
  reporting: "periodic",
  maxAgeMs: 2000,
  quality: "good",
};
```

- `authority` 选 `host` 时仅采用该宿主字段，选 `realtime` 时仅采用该连接的实时接口。保留条目并传 `value: null` 和 `quality: "missingField"` 表示权威宿主缺项。删除条目会撤销该字段的指定并清除其排序记录。质量也可为 `bad` 或 `authPaused`。异常、过期均撤下读数，显式空值单独标记。
- 同连接、设备、字段和 `sourceId` 优先比较序号，双方没有可比序号时按可比采样时间拒绝旧包。不同来源独立计数，接收时间不参与排序。源重启并重置序号后请更换来源标识。
- `periodic` 从采样时间起算，缺少采样时间时采用接收时间。`change` 只按 `heartbeatAt` 计算，心跳时更新快照。没有时间依据或正的 `maxAgeMs` 时，时效为未知，仍按质量用值。
- Vue 监听 `@reading-diagnostics`，React 使用 `onReadingDiagnostics`，可按字段显示 `ReadingDiagnostic` 的生效来源、状态、时效和迟到拒绝原因。双壳在实时模式下自动按最近截止时间更新。直接集成核心时每个实时会话复用一个 `const project = createRuntimeProjector()`，调用 `project({ snapshot: doc, hostScopedBindingValues: [reading], now: Date.now() })`，按返回的 `nextExpiryAt` 重新投影并读取 `readingDiagnostics`。换图后调用 `project.reset()` 清空排序记录。原单次投影函数只比较本次快照内的包。

## 6. 本地标准 IoT 模拟服务（联调与验收）

仓库内置零第三方依赖的 Node ESM 模拟服务 `scripts/local-data-source-server.mjs`：

```bash
pnpm dev:data-source-server
pnpm test:data-source-server
```

- 默认监听：`http://127.0.0.1:4310`（可通过 `HOST` / `PORT` 覆盖）
- CORS：放行 `GET, POST, OPTIONS` 与 `Content-Type, Authorization, X-API-Key`
- 路由：
  - `GET /health`：服务健康检查与场景说明
  - `GET /api/devices`：返回 `DataDeviceListItem[]`（`pump-1`、`pump-2`、`chiller-1`；支持 `?deviceId=` / `?deviceIds=`）
  - `GET /api/devices/realtime`：返回带细微动态波动的标准 `DataDeviceRealtimeItem[]`
  - `GET /api/devices/:id`：单设备实时详情（不存在返回 `404`）
  - `POST /api/query`：只读 POST 查询（`{ endpoint: "deviceList" | "deviceRealtime", deviceId?, deviceIds? }`）
- 故障与边界场景（`?scenario=`）：
  - `slow`（默认延迟 1500ms）
  - `http-500`
  - `auth-required`（校验 `X-API-Key: local-fixture-key` 或 `Authorization: Bearer local-fixture-token`，不匹配返回 `401`）
  - `empty`（返回 `200 []`）
  - `missing-field`（返回契约不合规 JSON 以验证校验提示）
  - `business-error`（返回 `422`）
- Vue 与 React playground 的 Vite 开发服务器均已将 `/local-api` 代理至 `http://127.0.0.1:4310`（去除 `/local-api` 前缀）。
