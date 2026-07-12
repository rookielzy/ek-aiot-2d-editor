# Runtime 数据协议（v1）

> 面向宿主 / 集成方。说明如何通过 HTTP polling 或 WebSocket 获取 runtime 数据，并把它转换成 `bindingValues` 传给 `EditorShell mode="display"`。

## 1. 目标与边界

- 目标：统一 runtime 数据的 message shape、key 规范、错误语义与宿主接入方式
- 适用范围：HTTP polling、WebSocket push、按需订阅 keys
- 非目标：
  - 在 edit/preview 模式建立运行态连接
  - 把 runtime 值写入 store 或导出 JSON

系统边界：

- Vue `EditorShell mode="display"` 会为文档内 enabled HTTP datasets 自动建立 polling connector
- 通用 HTTP polling / WebSocket connector 仍由宿主创建、启动、停止、更新订阅 keys
- `bindingValues` 是宿主运行态输入；不进 store，不进 `EditorDocument`
- `EditorDocument.runtimeDatasets` 可以保存作者配置的数据源定义；真实变量值与运行态
  `bindingValues` 仍然只在宿主运行期存在
- Agent safe context 可以使用 required binding keys 和 runtime dataset variable names，但不能携带
  `bindingValues` live values、runtime dataset variable values、dataset test values 或 provider secrets。
  Safe context redaction/budgeting 由 core 处理；runtime prompt redaction、sanitized runtime response、
  timeline、logs 与 diagnostics 由 server runtime 处理。详见 `./agent-integration.md` 和
  `./agent-release-guardrails.md`

## 2. 核心类型

```ts
type BindingRuntimeValue = string | number | boolean | null;
type BindingValues = Record<string, BindingRuntimeValue>;
```

key 规范：

- 统一 key：`deviceId:propertyId`
- 节点测点文本、节点运行态规则：由 `deviceId + propertyId` 结构化生成
- pipe 方向 / 速度：来自 `flowBindingKey` / `flowSpeedBindingKey`

补充口径：

- pipe 在 display 运行时查询时只会 `trim()`，不会做结构化校验
- 但 WebSocket `subscribe/unsubscribe` 与 `collectRequiredBindingKeys(doc)` 要求 key 满足严格协议格式
- 因此对接服务端时，仍应统一使用协议合规 key：`deviceId:propertyId`

## 3. Server Message v1

服务端向 connector 返回的标准 message shape：

```ts
type BindingValuesServerMessageV1 =
  | { v: 1; kind: "snapshot"; ts?: number; values: BindingValues }
  | { v: 1; kind: "patch"; ts?: number; values: Record<string, BindingRuntimeValue> }
  | { v: 1; kind: "error"; ts?: number; message: string; code?: string };
```

字段说明：

- `v`：协议版本；当前固定为 `1`
- `kind`：消息类型；只允许 `snapshot` / `patch` / `error`
- `ts`：可选时间戳；若存在，必须为 finite number
- `values`：绑定值映射；value 只允许 `string | number | boolean | null`
- `message`：错误消息；仅 `kind="error"` 使用
- `code`：可选错误码；仅 `kind="error"` 使用

语义：

- `snapshot`：全量替换当前 `bindingValues`
- `patch`：按 key merge 覆盖；`null` 只是把该 key 置为 `null`，不是删除 key
- `error`：错误通知；默认视为非致命，不要求客户端必须断连

解析说明：

- `parseBindingValuesServerMessageV1(text)` 会校验 message shape
- parser 会校验 value 类型是否合法
- parser 不校验 `values` 中每个 key 是否满足 `deviceId:propertyId`

示例：snapshot

```json
{
  "v": 1,
  "kind": "snapshot",
  "ts": 1773814800000,
  "values": {
    "CHILLER_01:temp_in": 12.3,
    "CHILLER_01:temp_out": 7.1,
    "PUMP_01:running": true
  }
}
```

示例：patch

```json
{
  "v": 1,
  "kind": "patch",
  "ts": 1773814801000,
  "values": {
    "CHILLER_01:temp_out": 6.8,
    "PUMP_01:running": false
  }
}
```

示例：error

```json
{
  "v": 1,
  "kind": "error",
  "ts": 1773814802000,
  "code": "AUTH_EXPIRED",
  "message": "Token expired"
}
```

## 4. WebSocket Client Message v1

WebSocket connector 向服务端发送的订阅消息：

```ts
type BindingValuesClientMessageV1 =
  | { v: 1; kind: "subscribe"; ts?: number; keys: string[] }
  | { v: 1; kind: "unsubscribe"; ts?: number; keys: string[] };
```

校验规则：

- `keys` 必须是非空数组
- 每个 key 必须是非空字符串
- 不允许首尾空白
- 必须恰好一个 `:`
- `:` 两侧都不能为空

示例：subscribe

```json
{
  "v": 1,
  "kind": "subscribe",
  "ts": 1773814800000,
  "keys": ["CHILLER_01:temp_in", "CHILLER_01:temp_out"]
}
```

示例：unsubscribe

```json
{
  "v": 1,
  "kind": "unsubscribe",
  "ts": 1773814860000,
  "keys": ["CHILLER_01:temp_out"]
}
```

## 5. HTTP Polling Transport Contract

官方 HTTP polling connector 的 transport contract：

- method：`POST`
- request body：`{}` 或 `{ keys: string[] }`
- response body：`BindingValuesServerMessageV1`
- headers：默认带 `content-type: application/json`；宿主可额外传入 `headers`

注意：

- 这里的 request body 是 HTTP connector 的 transport contract
- 它不是 WebSocket 的 `subscribe/unsubscribe` message shape

示例：请求

```http
POST /api/runtime/bindings
Content-Type: application/json
Authorization: Bearer <token>

{
  "keys": ["CHILLER_01:temp_in", "CHILLER_01:temp_out"]
}
```

示例：响应

```json
{
  "v": 1,
  "kind": "snapshot",
  "ts": 1773814800000,
  "values": {
    "CHILLER_01:temp_in": 12.3,
    "CHILLER_01:temp_out": 7.1
  }
}
```

HTTP connector 错误类型：

- `network`
- `http`
- `parse`
- `protocol`

### 5.1 示例 HTTP 数据源服务

仓库内提供了一个 Node.js 示例服务用于测试 HTTP polling 与编辑器内 HTTP dataset 配置：

```bash
pnpm dev:http-dataset-server
```

默认监听：`http://127.0.0.1:5177`

常用接口：

- `POST /api/runtime/:tenant`：返回 v1 protocol `snapshot`
- `GET /api/runtime/:tenant?keys=DEMO_1:temp_in,DEMO_1:temp_out`：GET 版 v1 protocol
- `GET /api/runtime/:tenant/object`：返回 `{ values }`，用于 object mapping
- `GET /api/runtime/:tenant/array`：返回 `{ points: [{ key, value }] }`，用于 array mapping
- `GET /api/runtime/:tenant/error`：返回 v1 protocol error

playground 已将 `/api/runtime` 代理到该服务。点击 `Add HTTP dataset` 后，可在“数据源”的测试变量中填：

```json
{
  "tenant": "demo",
  "token": "<host-value>"
}
```

## 5.2 HTTP Dataset Config Contract

HTTP dataset config 是编辑器内“数据源”抽屉写入 `EditorDocument.runtimeDatasets` 的 authoring
metadata。它和上面的 HTTP polling connector 不同：

- 支持 `GET` 与 `POST JSON`
- 支持 URL / query / headers / JSON body 中的 `${name}` 占位符
- 支持自动携带 `collectRequiredBindingKeys(doc)` 返回的 keys
- 支持 v1 协议响应，也支持 object / array 结构化映射
- 支持多个 dataset 顺序合并，后面的 dataset 覆盖前面同名 key

Vue `EditorShell mode="display"` 会自动读取当前 store 文档里的 enabled datasets 并轮询：

```vue
<EditorShell
  mode="display"
  :runtime-dataset-variables="{ tenant: 'demo', token: '<host-value>' }"
/>
```

官方 helper：

```ts
import {
  collectRequiredBindingKeys,
  createRuntimeHttpDatasetConnector,
  type EditorDocument,
  type RuntimeDatasetVariableValues,
} from "@ek-aiot/2d-editor";

function createRuntimeBridge(doc: EditorDocument, variables: RuntimeDatasetVariableValues) {
  return createRuntimeHttpDatasetConnector({
    datasets: doc.runtimeDatasets ?? [],
    variables,
    keys: collectRequiredBindingKeys(doc),
    onUpdate(values) {
      // setBindingValues(values)
    },
    onError(error) {
      console.error("[runtime:dataset]", error);
    },
    onConflict(conflicts) {
      console.warn("[runtime:dataset:conflict]", conflicts);
    },
  });
}
```

占位符缺失属于 request build error；HTTP 非 2xx 属于 http error；响应 shape 不匹配属于
mapping/protocol error。宿主应把真实 token、tenant、cookie proxy 参数等放在 `variables` 或
后端代理中，不要把真实值写回 `runtimeDatasets`。

## 6. WebSocket Transport Contract

官方 WebSocket connector 的 transport contract：

- 建立连接后，若 keys 非空，自动发送 `subscribe`
- 服务端持续推送 `snapshot` / `patch` / `error`
- `setKeys(nextKeys)` 时：
  - 先发送 `unsubscribe(prevKeys)`
  - 再发送 `subscribe(nextKeys)`

默认重连参数：

- `reconnectBaseDelayMs = 500`
- `reconnectMaxDelayMs = 30000`

重连语义：

- 指数回退
- `protocol error` 默认只上报错误，不自动断连
- 真正触发重连的通常是 `close` 或连接建立失败

示例：连接建立后订阅

```json
{
  "v": 1,
  "kind": "subscribe",
  "ts": 1773814800000,
  "keys": ["CHILLER_01:temp_in", "CHILLER_01:temp_out"]
}
```

示例：服务端 patch

```json
{
  "v": 1,
  "kind": "patch",
  "ts": 1773814801000,
  "values": {
    "CHILLER_01:temp_out": 6.8
  }
}
```

示例：服务端 error

```json
{
  "v": 1,
  "kind": "error",
  "ts": 1773814802000,
  "code": "SUBSCRIBE_FORBIDDEN",
  "message": "Subscription rejected"
}
```

WebSocket connector 错误类型：

- `ws`
- `parse`
- `protocol`
- `client`

## 7. 错误语义与刷新建议

统一理解：

- `onError` 是错误上报通道，不等于自动断连、不等于自动清空当前值
- `error` message 默认只影响错误处理，不会进入 `bindingValues`

重要建议：

- 初次连接成功后，服务端应先补一帧 `snapshot`
- 重连成功后，服务端也应先补一帧 `snapshot`
- keys 集合切换后，也建议服务端补一帧 `snapshot`

原因：

- HTTP / WebSocket connector 都会在内部保留当前 `bindingValues`
- 如果服务端只持续发送 `patch`，旧 key 可能残留

## 8. 按需订阅：`collectRequiredBindingKeys(doc)`

公开 API：

```ts
import { collectRequiredBindingKeys, type EditorDocument } from "@ek-aiot/2d-editor";

const keys = collectRequiredBindingKeys(doc);
```

覆盖范围：

- 节点测点文本
- 节点 `runtimeStyle.visualRules`
- pipe 方向 key：`flowBindingKey`
- pipe 速度 key：`flowSpeedBindingKey`

提取规则：

- 去重
- 稳定顺序
- 只返回协议合规 key
- pipe 仅在 `flowEnabled === true` 时收集 flow key
- 仅在 `flowSpeedMode === "value"` 时收集 speed key

建议使用时机：

- 文档初次载入后
- 文档切换后
- 宿主导入新 JSON 后
- display 文档结构发生变化后

为什么推荐按需订阅：

- 降低“全量订阅 / 全量轮询”的维护成本
- 减少无效推送
- 更容易与 WebSocket `subscribe/unsubscribe` 对接

## 9. 节流建议

默认值：

- HTTP connector：`minFlushIntervalMs = 200`
- WebSocket connector：`minFlushIntervalMs = 200`

说明：

- connector 会先合并更新，再通过 `onUpdate(values)` 抛给宿主
- stage 收到新的 `bindingValues` 后不会再做二次节流

建议：

- 常规运行态场景：优先保持默认值 `200`
- 若后端推送很高频，可按场景提高到 `300~500`
- 不建议每条 patch 都立即直推 UI

## 10. 最小接入链路

推荐链路：

1. 宿主加载 `EditorDocument`
2. 宿主调用 `collectRequiredBindingKeys(doc)`
3. 宿主创建 HTTP 或 WebSocket connector
4. connector 在 `onUpdate` 中回写宿主的 `bindingValues`
5. 宿主把 `bindingValues` 传给 `<EditorShell mode="display" />`

更完整的 Vue 集成示例见 [integration.md](./integration.md)。
