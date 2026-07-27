# `runtime/connectors` 实时连接器

本目录提供两种 `BindingValues` 数据源：

- `httpPolling.ts`：周期 POST `{ keys }`，解析 v1 协议，节流更新；支持 start、stop、setKeys 和 AbortController 取消。
- `webSocket.ts`：连接后订阅 key，接收 v1 消息；setKeys 时退订/重订，并使用指数退避自动重连。

## 生命周期约定

- `start()` / `stop()` 必须可重复调用；停止后旧异步回调不得继续发布值。
- `setKeys()` 更新后续订阅范围，不修改文档，也不负责重新计算必需 key。
- snapshot 替换当前值，patch 合并当前值，协议 `error` 不改变当前值。
- 更新可由 `minFlushIntervalMs` 节流；错误通过分类回调报告。

连接器面向单一协议 endpoint。需要文档级多数据集轮询时使用
[`../datasets/`](../datasets/README.md)。
