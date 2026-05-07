# HTTP Dataset Server Example

这是给编辑器 HTTP 数据源配置使用的 Node.js 示例服务。它不依赖 Express/Koa，直接使用 Node
内置 `http` 模块，方便后续接入方复制和改造。

## 启动

仓库根目录执行：

```bash
pnpm dev:http-dataset-server
```

默认地址：`http://127.0.0.1:5177`

可通过环境变量覆盖：

```bash
HOST=0.0.0.0 PORT=5188 pnpm dev:http-dataset-server
```

## 接口

### v1 协议响应

```http
POST /api/runtime/acme
Content-Type: application/json
Authorization: Bearer demo-token

{
  "scope": "playground",
  "keys": ["DEMO_1:temp_in", "DEMO_1:temp_out"]
}
```

响应：

```json
{
  "v": 1,
  "kind": "snapshot",
  "ts": 1773814800000,
  "values": {
    "DEMO_1:temp_in": 12.3,
    "DEMO_1:temp_out": 7.1
  }
}
```

同一个 endpoint 也支持 `GET /api/runtime/acme?keys=DEMO_1:temp_in,DEMO_1:temp_out`。

### object mapping 响应

```http
GET /api/runtime/acme/object?keys=DEMO_1:temp_in,DEMO_1:temp_out
```

编辑器数据源 mapping 可配置为：

- mode：`object`
- objectPath：`values`

### array mapping 响应

```http
GET /api/runtime/acme/array?keys=DEMO_1:temp_in,DEMO_1:temp_out
```

编辑器数据源 mapping 可配置为：

- mode：`array`
- arrayPath：`points`
- keyField：`key`
- valueField：`value`

### 故障模拟

- `GET /api/runtime/acme?status=503`：返回 HTTP 503
- `GET /api/runtime/acme/error`：返回 v1 protocol error message
- `GET /api/runtime/acme?delayMs=3000`：延迟 3 秒返回，最多 10 秒
- `Authorization: Bearer expired`：返回 HTTP 401

## 与 playground 联调

`apps/playground` 已把 `/api/runtime` 代理到 `http://127.0.0.1:5177`。

启动两个进程：

```bash
pnpm dev:http-dataset-server
pnpm dev
```

在 playground 点击 `Add HTTP dataset`，打开编辑器工具栏的“数据源”，测试变量填：

```json
{
  "tenant": "demo",
  "token": "demo-token"
}
```

然后点击测试请求即可看到 v1 响应和映射后的 `bindingValues`。
