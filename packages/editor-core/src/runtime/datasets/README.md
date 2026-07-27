# `runtime/datasets` HTTP 数据集

本目录实现文档声明式 HTTP 数据集的完整运行链路：

```text
RuntimeHttpDataset
  -> 占位符解析
  -> Fetch Request 构造
  -> HTTP 请求 / timeout / abort
  -> v1、object 或 array 响应映射
  -> 多数据集合并与冲突报告
  -> BindingValues 更新
```

## 文件职责

- `placeholders.ts`：提取和解析 `${variable}`，缺失变量返回结构化错误。
- `httpRequest.ts`：模板化 URL、query、headers、JSON body，并追加必需 binding keys。
- `mapping.ts`：支持 `v1`、`object`、`array` 三种响应映射模式。
- `conflicts.ts`：记录同一 key 的多个生产者，并按数据集顺序合并；后者覆盖前者。
- `httpDatasetConnector.ts`：为每个启用的数据集管理 timer、abort、in-flight、timeout 和结果聚合。

## 边界

- object/array 映射负责提取标量值，不替代 v1 协议的 binding key 格式校验。
- disabled 数据集不调度请求；移除或替换数据集时必须中止旧请求和定时器。
- 冲突不会阻止更新，宿主应通过 `onConflict` 观察并决定是否提示用户。
- 请求、HTTP、网络、协议和映射错误需要保持可区分。
