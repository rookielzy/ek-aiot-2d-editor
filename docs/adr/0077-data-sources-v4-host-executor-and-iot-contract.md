# 数据源重构为 Schema v4：宿主执行器与标准 IoT 设备接口

旧版 `EditorDocument.runtimeDatasets`、`${var}` 模板变量以及 `editor-core` 内置的 `fetch`/WebSocket 轮询器存在三类边界问题：一是核心引擎直接耦合浏览器网络传输，难以统一经过宿主网关、鉴权刷新与响应限流；二是自定义 JSON 路径映射与多数据集覆盖规则复杂度高且与设备/测点目录割裂；三是旧版未做多连接同名 `deviceId` 隔离。

因此我们以零历史包袱的方式重写数据源体系，并将 canonical Schema 升级到 `EditorSchemaVersion = 4`：

- **文档模型 (`EditorDocument.dataSources`)**：以 `{ connections, bindings }` 取代 `runtimeDatasets`。`DataConnection` 仅保存连接名称、`baseUrl`、认证方式（`none | bearer | api-key` 仅含 `credentialRef`）、非秘密公共请求头、超时以及 `deviceList` / `deviceRealtime` 标准接口配置；`NodeDeviceBinding` 仅保存 `{ nodeId, connectionId, deviceId }`，不持久化瞬态 `deviceName` 或实时值。导入 v1/v2/v3 文档时自动迁移为含空 `dataSources` 的 canonical v4（丢弃旧 `runtimeDatasets`），旧版 v3 编辑器则会明确拒绝 v4 文档而不会悄悄丢失数据源配置。
- **宿主执行与零明文密钥边界**：`@ek-aiot/2d-editor-core` 与 `EditorDocument` 中不包含任何内置 `fetch` 调用与明文密钥。宿主通过 `dataRequestExecutor`、`dataCredentials`、`dataAuthRevision`、`dataMaxResponseBytes` 注入网络执行与凭证元数据，由宿主在发送前按 `credentialRef` 注入认证头；认证失败（HTTP 401/403）暂停轮询，待宿主更新 `dataAuthRevision` 或显式刷新后恢复。
- **标准 IoT JSON 契约与双壳层一致体验（ADR-0069）**：连接通过只读 `deviceList` 与 `deviceRealtime` 接口接入设备目录与实时遥测；`edit` 模式零后台轮询（仅手动测试与按需单次读取，成功测试响应仍馈入 `ObservedBindingIndex`），`display` 模式自动轮询已绑定连接（`GET` 5s 间隔，`POST` 须显式确认 `readOnly: true` 且仅按需触发），并通过节点作用域投影（`nodeBindingValues` / `nodeEnumLabels`）与宿主 `bindingValues` 叠加并存。Vue 与 React 壳层统一采用左侧数据源面板 + 原生 `<dialog>` 弹层 + 虚拟化 `DeviceSelect`。

## Considered Options

- 在 Schema v3 中保留 `runtimeDatasets` 并并行维护两套数据源引擎：会增加文档与 UI 歧义，且旧版 v3 编辑器重新保存时会悄悄丢弃新字段。
- 在 `@ek-aiot/2d-editor-core` 内置 `fetch` 并由宿主传入明文变量表：违背宿主网关统一鉴权与“密钥不进核心/文档”的安全边界。
