import {
  DATA_QUERY_PROBLEM_MESSAGE_KEYS,
  DATA_QUERY_RUN_STATUS_MESSAGE_KEYS,
  PARAMETER_TYPE_MESSAGE_KEYS,
  dataQueryProblemMessageValues,
  type DataBindingProblem,
  type DataBindingProblemCode,
  type DataConnectionProblem,
  type DataConnectionProblemCode,
  type DataParameterType,
  type DataQueryProblem,
  type DataQueryProblemCode,
  type DataQueryRunStatus,
} from "@ek-aiot/2d-editor-core";

export interface DataSourcesMessages {
  panelLabel: string;
  panelCount: string;
  searchLabel: string;
  searchPlaceholder: string;
  newConnection: string;
  emptyTitle: string;
  emptyDescription: string;
  noMatches: string;
  listLabel: string;
  listRowLabel: string;
  authNone: string;
  authBearer: string;
  authApiKey: string;
  authHeader: string;
  credential: string;
  credentialMissing: string;
  timeoutSeconds: string;
  boundObjectsOne: string;
  boundObjectsOther: string;
  dataDisplaysOne: string;
  dataDisplaysOther: string;
  appliedTo: string;
  headersCount: string;
  referenced: string;
  unreferenced: string;
  edit: string;
  editAria: string;
  duplicate: string;
  duplicateAria: string;
  delete: string;
  deleteAria: string;
  deleteReferencedReason: string;
  deleteReferencedByDataDisplaysReason: string;
  deleteReferencedByBindingsAndDataDisplaysReason: string;
  formNewTitle: string;
  formEditTitle: string;
  sectionConnection: string;
  sectionAuthentication: string;
  sectionHeaders: string;
  name: string;
  baseUrl: string;
  baseUrlHint: string;
  auth: string;
  apiKeyHeader: string;
  apiKeyHeaderHint: string;
  credentialLabel: string;
  credentialPlaceholder: string;
  credentialEmpty: string;
  credentialMissingRef: string;
  credentialUnavailable: string;
  headers: string;
  headersHint: string;
  headersEmpty: string;
  headerName: string;
  headerValue: string;
  addHeader: string;
  removeHeader: string;
  removeHeaderAria: string;
  discardTitle: string;
  discardDescription: string;
  discardKeep: string;
  discardConfirm: string;
  timeout: string;
  save: string;
  cancel: string;
  problemsTitle: string;
  statusSaved: string;
  statusUpdated: string;
  statusDuplicated: string;
  statusDeleted: string;
  copySuffix: string;
  endpointDeviceList: string;
  endpointDeviceRealtime: string;
  endpointDeviceListAria: string;
  endpointDeviceRealtimeAria: string;
  endpointSave: string;
  endpointSaved: string;
  endpointRecordCount: string;
  requestLabel: string;
  requestClose: string;
  requestConnectionSection: string;
  requestSection: string;
  requestResultSection: string;
  requestNoResult: string;
  requestDiscardDescription: string;
  requestUnavailable: string;
  requestExecutorMissing: string;
  requestMethod: string;
  requestReadOnlyConfirm: string;
  requestPostManualHint: string;
  requestPath: string;
  requestPathPlaceholder: string;
  requestBodyPreview: string;
  requestParameters: string;
  requestParametersEmpty: string;
  requestParametersAdd: string;
  requestParameterName: string;
  requestParameterGroup: string;
  requestParameterType: string;
  requestParameterLocation: string;
  requestLocationAuto: string;
  requestLocationPath: string;
  requestLocationQuery: string;
  requestLocationBody: string;
  requestParameterDefault: string;
  requestParameterUseDefault: string;
  requestParameterOverride: string;
  requestParameterTestValue: string;
  requestParameterRemove: string;
  requestParameterLabelDefault: string;
  requestParameterLabelOverride: string;
  requestParameterLabelRemove: string;
  typeString: string;
  typeNumber: string;
  typeBoolean: string;
  booleanTrue: string;
  booleanFalse: string;
  requestPreview: string;
  requestPreviewPending: string;
  requestRun: string;
  requestCancel: string;
  requestRunning: string;
  requestResult: string;
  requestResultRevision: string;
  requestProblemsTitle: string;
  requestSummary: string;
  summaryMethod: string;
  summaryUrl: string;
  summaryHeaders: string;
  summaryTimeout: string;
  summaryTimeoutValue: string;
  summaryCredential: string;
  summaryParameters: string;
  summaryBody: string;
  summaryNone: string;
  responseTitle: string;
  responseStatus: string;
  responseContentType: string;
  responseDurationValue: string;
  responseRaw: string;
  responseRawLabel: string;
  responseJson: string;
  responseJsonLabel: string;
  responseEmpty: string;
  sessionOnly: string;
  statusRunning: string;
  statusSuccess: string;
  statusError: string;
  statusCancelled: string;
  runningStatusLabel: string;
  connectionProblems: Record<DataConnectionProblemCode, string>;
  queryProblems: Record<DataQueryProblemCode, string>;
}

export interface DataBindingMessages {
  sectionLabel: string;
  sectionDescription: string;
  noReadySourcesTitle: string;
  noReadySourcesEmpty: string;
  noReadySourcesIncomplete: string;
  openDataSources: string;
  source: string;
  sourcePlaceholder: string;
  device: string;
  deviceSearch: string;
  deviceEmpty: string;
  deviceListEmpty: string;
  deviceLoading: string;
  deviceRefresh: string;
  deviceRetry: string;
  deviceLoadFailed: string;
  deviceSwitchHint: string;
  currentLabel: string;
  currentSource: string;
  currentDevice: string;
  currentDeviceId: string;
  unbind: string;
  statusSaved: string;
  statusUpdated: string;
  statusRemoved: string;
  noticeMissingInList: string;
  noticeConnectionMissing: string;
  noticeEndpointsIncomplete: string;
  copyNotice: string;
  dismissNotice: string;
  propertyLoading: string;
  propertyOffline: string;
  propertyMissingDevice: string;
  propertyFieldOmitted: string;
  propertyRefresh: string;
  propertyRetry: string;
  problems: Record<DataBindingProblemCode, string>;
}

export const ZH_CN_DATA_SOURCES_MESSAGES: DataSourcesMessages = {
  panelLabel: "数据源",
  panelCount: "{visibleCount}/{totalCount}",
  searchLabel: "搜索连接",
  searchPlaceholder: "名称、地址、凭证",
  newConnection: "新建连接",
  emptyTitle: "还没有连接",
  emptyDescription: "添加 HTTP JSON 数据源并配置设备列表和设备实时数据接口。",
  noMatches: "没有匹配的连接，请调整搜索。",
  listLabel: "连接列表",
  listRowLabel: "{name} 连接",
  authNone: "无认证",
  authBearer: "Bearer 令牌",
  authApiKey: "API Key 请求头",
  authHeader: "认证头：{name}",
  credential: "凭证：{label}",
  credentialMissing: "凭证不可用",
  timeoutSeconds: "{seconds} 秒",
  boundObjectsOne: "1 个设备绑定",
  boundObjectsOther: "{count} 个设备绑定",
  dataDisplaysOne: "1 张数据展示卡片",
  dataDisplaysOther: "{count} 张数据展示卡片",
  appliedTo: "应用于 {names}",
  headersCount: "{count} 个请求头",
  referenced: "使用中",
  unreferenced: "未使用",
  edit: "编辑",
  editAria: "编辑 {name}",
  duplicate: "复制",
  duplicateAria: "复制 {name}",
  delete: "删除",
  deleteAria: "删除 {name}",
  deleteReferencedReason: "请先移除引用该数据源的设备绑定。",
  deleteReferencedByDataDisplaysReason: "请先移除引用该数据源的数据展示卡片。",
  deleteReferencedByBindingsAndDataDisplaysReason: "请先移除引用该数据源的设备绑定和数据展示卡片。",
  formNewTitle: "新建连接",
  formEditTitle: "编辑连接",
  sectionConnection: "连接",
  sectionAuthentication: "认证设置",
  sectionHeaders: "公共请求头",
  name: "连接名称",
  baseUrl: "服务地址",
  baseUrlHint: "HTTP 或 HTTPS 基础地址，可包含固定路径前缀。",
  auth: "认证方式",
  apiKeyHeader: "API Key 请求头名称",
  apiKeyHeaderHint: "密钥由宿主注入此请求头，公共头不能覆盖它。",
  credentialLabel: "凭证",
  credentialPlaceholder: "选择宿主凭证",
  credentialEmpty: "宿主未提供凭证。可保存为无认证，或在宿主中配置凭证。",
  credentialMissingRef: "缺失凭证：{ref}",
  credentialUnavailable: "{label}（不可用）",
  headers: "公共请求头",
  headersHint: "随每次请求发送的非秘密请求头。",
  headersEmpty: "没有公共请求头。",
  headerName: "请求头名称",
  headerValue: "请求头值",
  addHeader: "添加请求头",
  removeHeader: "移除",
  removeHeaderAria: "移除请求头 {index}",
  discardTitle: "放弃未保存的更改？",
  discardDescription: "连接更改尚未保存。",
  discardKeep: "继续编辑",
  discardConfirm: "放弃修改",
  timeout: "超时（秒）",
  save: "保存连接",
  cancel: "取消",
  problemsTitle: "连接问题",
  statusSaved: "已保存连接，可撤销。",
  statusUpdated: "已更新连接，可撤销。",
  statusDuplicated: "已复制为 {name}。",
  statusDeleted: "已删除连接，可撤销恢复。",
  copySuffix: "{name} 副本",
  endpointDeviceList: "设备列表",
  endpointDeviceRealtime: "设备实时数据",
  endpointDeviceListAria: "配置 {name} 的设备列表接口",
  endpointDeviceRealtimeAria: "配置 {name} 的设备实时数据接口",
  endpointSave: "保存接口",
  endpointSaved: "接口已保存。",
  endpointRecordCount: "{count} 条记录",
  requestLabel: "接口请求",
  requestClose: "关闭请求",
  requestConnectionSection: "连接",
  requestSection: "请求",
  requestResultSection: "测试结果",
  requestNoResult: "尚无测试结果。运行请求以验证此连接。",
  requestDiscardDescription: "此未保存的请求草稿将被丢弃。",
  requestUnavailable: "此编辑器未公开 core 数据服务。",
  requestExecutorMissing: "未配置宿主请求执行器。创建 editor 时提供执行器才能发送真实请求。",
  requestMethod: "方法",
  requestReadOnlyConfirm: "我确认此 POST 仅用于读取数据",
  requestPostManualHint:
    "只读 POST 接口仅在手动测试、按需读取或显式刷新时执行，不用于设备控制，也不会自动轮询或重试。",
  requestPath: "请求路径",
  requestPathPlaceholder: "/devices/{deviceId}",
  requestBodyPreview: "解析后的 JSON 请求体",
  requestParameters: "参数",
  requestParametersEmpty: "没有参数。",
  requestParametersAdd: "添加参数",
  requestParameterName: "参数 {index} 名称",
  requestParameterGroup: "参数 {index}",
  requestParameterType: "参数 {index} 类型",
  requestParameterLocation: "参数 {index} 位置",
  requestLocationAuto: "自动",
  requestLocationPath: "路径",
  requestLocationQuery: "查询字符串",
  requestLocationBody: "JSON 请求体",
  requestParameterDefault: "参数 {index} 默认值",
  requestParameterUseDefault: "参数 {index} 使用默认值",
  requestParameterOverride: "覆盖参数 {index}",
  requestParameterTestValue: "参数 {index} 测试值",
  requestParameterRemove: "移除参数 {index}",
  requestParameterLabelDefault: "默认值",
  requestParameterLabelOverride: "测试值",
  requestParameterLabelRemove: "移除",
  typeString: "字符串",
  typeNumber: "数字",
  typeBoolean: "布尔",
  booleanTrue: "是",
  booleanFalse: "否",
  requestPreview: "解析后的请求",
  requestPreviewPending: "补全路径和参数定义后可预览请求。",
  requestRun: "运行请求",
  requestCancel: "取消请求",
  requestRunning: "正在运行请求…",
  requestResult: "请求结果",
  requestResultRevision: "配置修订 {revision}",
  requestProblemsTitle: "请求问题",
  requestSummary: "请求摘要",
  summaryMethod: "方法",
  summaryUrl: "地址",
  summaryHeaders: "请求头",
  summaryTimeout: "超时",
  summaryTimeoutValue: "{milliseconds} 毫秒",
  summaryCredential: "凭证引用",
  summaryParameters: "解析参数",
  summaryBody: "请求体",
  summaryNone: "无",
  responseTitle: "响应",
  responseStatus: "状态",
  responseContentType: "内容类型",
  responseDurationValue: "{milliseconds} 毫秒",
  responseRaw: "原始响应",
  responseRawLabel: "原始响应正文",
  responseJson: "解析后的 JSON",
  responseJsonLabel: "解析后的 JSON 正文",
  responseEmpty: "响应正文为空。",
  sessionOnly: "仅当前会话",
  statusRunning: "运行中",
  statusSuccess: "成功",
  statusError: "失败",
  statusCancelled: "已取消",
  runningStatusLabel: "运行状态",
  connectionProblems: {
    "name-required": "请输入连接名称。",
    "name-duplicate": "已存在同名连接。",
    "base-url-required": "请输入服务地址。",
    "base-url-invalid": "请使用完整的 HTTP 或 HTTPS 地址。",
    "base-url-credentials": "请移除地址中嵌入的凭证。",
    "base-url-query": "请移除服务地址中的查询字符串和片段。",
    "auth-invalid": "认证方式必须是 none、bearer 或 API Key 请求头。",
    "credential-required": "请选择凭证或关闭认证。",
    "timeout-invalid": "请输入大于零的超时时间。",
    "headers-invalid": "连接请求头无效。",
    "header-reserved": "认证请求头不能作为公共请求头。",
    "connection-not-found": "连接不存在。",
    "connection-in-use": "数据源正在被使用，请先移除引用它的设备绑定或数据展示卡片。",
    "command-failed": "无法保存连接：{detail}",
    "endpoint-invalid": "接口配置无效。{detail}",
  },
  queryProblems: {
    "connection-not-found": "连接不存在。",
    "credential-unavailable": "凭证 {credentialRef} 不可用。",
    "executor-unavailable": "未配置宿主请求执行器。",
    "header-invalid": "请求头无效。",
    "header-reserved": "认证请求头不能被公共头覆盖。",
    "method-invalid": "请求方法无效。",
    "post-read-only-required": "请先确认此 POST 仅用于读取数据，再执行。",
    "parameter-location-invalid": "参数 {parameterName} 不能发送到配置的位置。",
    "path-required": "请输入相对请求路径。",
    "path-absolute": "请使用相对路径，不要使用绝对地址。",
    "path-protocol-relative": "请使用相对路径，不要使用协议相对地址。",
    "path-traversal": "请求路径必须位于服务前缀下。",
    "path-invalid": "请求路径无效。",
    "parameter-definition-invalid": "参数定义无效。",
    "parameter-duplicate": "参数名称必须唯一。",
    "parameter-missing": "请为 {parameterName} 输入值。",
    "parameter-type": "{parameterName} 的值与类型不匹配。",
    "path-parameter-missing": "请定义路径中使用的参数 {parameterName}。",
    "request-timeout": "请求超时。",
    "request-aborted": "请求已取消。",
    "request-failed": "请求失败：{detail}",
    "response-invalid": "宿主返回了无效响应。",
    "response-auth": "服务以 HTTP {status} 拒绝凭证。请修复凭证后重试。",
    "response-http": "服务返回 HTTP {status}。",
    "response-json-invalid": "响应正文不是有效 JSON。",
    "response-not-json": "响应内容类型不是 JSON。",
    "response-too-large": "响应超过宿主大小限制。",
    "response-device-contract": "响应的 {path} 不符合设备接口规范。",
    "service-disposed": "编辑器数据服务已销毁。",
  },
};

export const EN_US_DATA_SOURCES_MESSAGES: DataSourcesMessages = {
  panelLabel: "Data sources",
  panelCount: "{visibleCount}/{totalCount}",
  searchLabel: "Search connections",
  searchPlaceholder: "Name, address, credential",
  newConnection: "New connection",
  emptyTitle: "No connections yet",
  emptyDescription:
    "Add an HTTP JSON data source and configure its device list and real-time endpoints.",
  noMatches: "No matching connections. Adjust the search.",
  listLabel: "Connections",
  listRowLabel: "{name} connection",
  authNone: "No authentication",
  authBearer: "Bearer token",
  authApiKey: "API key header",
  authHeader: "Auth header: {name}",
  credential: "Credential: {label}",
  credentialMissing: "Credential unavailable",
  timeoutSeconds: "{seconds} s",
  boundObjectsOne: "1 device binding",
  boundObjectsOther: "{count} device bindings",
  dataDisplaysOne: "1 data display card",
  dataDisplaysOther: "{count} data display cards",
  appliedTo: "Applied to {names}",
  headersCount: "{count} headers",
  referenced: "In use",
  unreferenced: "Unused",
  edit: "Edit",
  editAria: "Edit {name}",
  duplicate: "Duplicate",
  duplicateAria: "Duplicate {name}",
  delete: "Delete",
  deleteAria: "Delete {name}",
  deleteReferencedReason: "Remove the device bindings using this data source first.",
  deleteReferencedByDataDisplaysReason:
    "Remove the data display cards using this data source first.",
  deleteReferencedByBindingsAndDataDisplaysReason:
    "Remove the device bindings and data display cards using this data source first.",
  formNewTitle: "New connection",
  formEditTitle: "Edit connection",
  sectionConnection: "Connection",
  sectionAuthentication: "Authentication settings",
  sectionHeaders: "Public headers",
  name: "Connection name",
  baseUrl: "Service URL",
  baseUrlHint: "HTTP or HTTPS base address, optionally with a fixed path prefix.",
  auth: "Authentication",
  apiKeyHeader: "API key header name",
  apiKeyHeaderHint: "The host injects the secret into this non-overridable header.",
  credentialLabel: "Credential",
  credentialPlaceholder: "Select a host credential",
  credentialEmpty:
    "The host provides no credentials. Save without authentication or configure credentials in the host.",
  credentialMissingRef: "Missing credential: {ref}",
  credentialUnavailable: "{label} (unavailable)",
  headers: "Public headers",
  headersHint: "Non-secret headers sent with every request.",
  headersEmpty: "No public headers.",
  headerName: "Header name",
  headerValue: "Header value",
  addHeader: "Add header",
  removeHeader: "Remove",
  removeHeaderAria: "Remove header {index}",
  discardTitle: "Discard unsaved changes?",
  discardDescription: "Your connection changes have not been saved.",
  discardKeep: "Keep editing",
  discardConfirm: "Discard changes",
  timeout: "Timeout (seconds)",
  save: "Save connection",
  cancel: "Cancel",
  problemsTitle: "Connection problems",
  statusSaved: "Connection saved. Undo to discard.",
  statusUpdated: "Connection updated. Undo to revert.",
  statusDuplicated: "Duplicated as {name}.",
  statusDeleted: "Connection deleted. Undo to restore.",
  copySuffix: "{name} copy",
  endpointDeviceList: "Device list",
  endpointDeviceRealtime: "Device realtime data",
  endpointDeviceListAria: "Configure device list for {name}",
  endpointDeviceRealtimeAria: "Configure device realtime data for {name}",
  endpointSave: "Save endpoint",
  endpointSaved: "Endpoint saved.",
  endpointRecordCount: "{count} records",
  requestLabel: "Endpoint request",
  requestClose: "Close request",
  requestConnectionSection: "Connection",
  requestSection: "Request",
  requestResultSection: "Test result",
  requestNoResult: "No test result yet. Run the request to verify this connection.",
  requestDiscardDescription: "This unsaved request draft will be lost.",
  requestUnavailable: "This editor does not expose the core data service.",
  requestExecutorMissing:
    "No host request executor is configured. Provide one when creating the editor to send real requests.",
  requestMethod: "Method",
  requestReadOnlyConfirm: "I confirm this POST only reads data",
  requestPostManualHint:
    "Read-only POST endpoints run only on demand or explicit refresh. They are not device control and never poll or retry automatically.",
  requestPath: "Request path",
  requestPathPlaceholder: "/devices/{deviceId}",
  requestBodyPreview: "Resolved JSON body",
  requestParameters: "Parameters",
  requestParametersEmpty: "No parameters.",
  requestParametersAdd: "Add parameter",
  requestParameterName: "Parameter {index} name",
  requestParameterGroup: "Parameter {index}",
  requestParameterType: "Parameter {index} type",
  requestParameterLocation: "Parameter {index} location",
  requestLocationAuto: "Automatic",
  requestLocationPath: "Path",
  requestLocationQuery: "Query string",
  requestLocationBody: "JSON body",
  requestParameterDefault: "Parameter {index} default",
  requestParameterUseDefault: "Use default for parameter {index}",
  requestParameterOverride: "Override parameter {index}",
  requestParameterTestValue: "Parameter {index} test value",
  requestParameterRemove: "Remove parameter {index}",
  requestParameterLabelDefault: "Default",
  requestParameterLabelOverride: "Test value",
  requestParameterLabelRemove: "Remove",
  typeString: "String",
  typeNumber: "Number",
  typeBoolean: "Boolean",
  booleanTrue: "True",
  booleanFalse: "False",
  requestPreview: "Resolved request",
  requestPreviewPending: "Complete the path and parameter definitions to preview the request.",
  requestRun: "Run request",
  requestCancel: "Cancel request",
  requestRunning: "Running request…",
  requestResult: "Request result",
  requestResultRevision: "Config revision {revision}",
  requestProblemsTitle: "Request problems",
  requestSummary: "Request summary",
  summaryMethod: "Method",
  summaryUrl: "URL",
  summaryHeaders: "Headers",
  summaryTimeout: "Timeout",
  summaryTimeoutValue: "{milliseconds} ms",
  summaryCredential: "Credential reference",
  summaryParameters: "Resolved parameters",
  summaryBody: "Body",
  summaryNone: "None",
  responseTitle: "Response",
  responseStatus: "Status",
  responseContentType: "Content type",
  responseDurationValue: "{milliseconds} ms",
  responseRaw: "Raw response",
  responseRawLabel: "Raw response body",
  responseJson: "Parsed JSON",
  responseJsonLabel: "Parsed JSON body",
  responseEmpty: "No response body.",
  sessionOnly: "Session only",
  statusRunning: "Running",
  statusSuccess: "Success",
  statusError: "Failed",
  statusCancelled: "Cancelled",
  runningStatusLabel: "Running status",
  connectionProblems: {
    "name-required": "Enter a connection name.",
    "name-duplicate": "A connection with this name already exists.",
    "base-url-required": "Enter a service URL.",
    "base-url-invalid": "Use an absolute HTTP or HTTPS URL.",
    "base-url-credentials": "Remove embedded credentials from the URL.",
    "base-url-query": "Remove query strings and fragments from the service URL.",
    "auth-invalid": "Authentication must be none, bearer, or an API key header.",
    "credential-required": "Select a credential or disable authentication.",
    "timeout-invalid": "Enter a positive timeout.",
    "headers-invalid": "Connection headers are invalid.",
    "header-reserved": "Authentication headers cannot be set as public or query headers.",
    "connection-not-found": "Connection not found.",
    "connection-in-use":
      "Data source is in use. Remove its device bindings or data display cards first.",
    "command-failed": "Could not save the connection: {detail}",
    "endpoint-invalid": "Invalid endpoint configuration. {detail}",
  },
  queryProblems: {
    "connection-not-found": "Connection not found.",
    "credential-unavailable": "Credential {credentialRef} is unavailable.",
    "executor-unavailable": "No host request executor is configured.",
    "header-invalid": "A request header is invalid.",
    "header-reserved": "Authentication headers cannot be overridden by public headers.",
    "method-invalid": "The request method is invalid.",
    "post-read-only-required": "Confirm that this POST only reads data before running it.",
    "parameter-location-invalid":
      "Parameter {parameterName} cannot be sent in its configured location.",
    "path-required": "Enter a relative request path.",
    "path-absolute": "Use a relative path, not an absolute URL.",
    "path-protocol-relative": "Use a relative path, not a protocol-relative URL.",
    "path-traversal": "The request path must stay under the service prefix.",
    "path-invalid": "The request path is invalid.",
    "parameter-definition-invalid": "A parameter definition is invalid.",
    "parameter-duplicate": "Parameter names must be unique.",
    "parameter-missing": "Enter a value for {parameterName}.",
    "parameter-type": "The value for {parameterName} does not match its type.",
    "path-parameter-missing": "Define parameter {parameterName} used in the path.",
    "request-timeout": "The request timed out.",
    "request-aborted": "The request was cancelled.",
    "request-failed": "The request failed: {detail}",
    "response-invalid": "The host returned an invalid response.",
    "response-auth":
      "The service rejected the credentials with HTTP {status}. Fix credentials, then retry.",
    "response-http": "The service returned HTTP {status}.",
    "response-json-invalid": "The response body is not valid JSON.",
    "response-not-json": "The response content type is not JSON.",
    "response-too-large": "The response exceeded the host size limit.",
    "response-device-contract": "Response does not match the device interface at {path}.",
    "service-disposed": "The editor data service has been disposed.",
  },
};

export const ZH_CN_DATA_BINDING_MESSAGES: DataBindingMessages = {
  sectionLabel: "设备数据",
  sectionDescription: "将已配置数据源中的一台设备绑定到此节点。",
  noReadySourcesTitle: "暂无可用数据源",
  noReadySourcesEmpty:
    "请先在数据源管理中添加数据源，并配齐「设备列表」和「设备实时数据」两项标准接口。",
  noReadySourcesIncomplete:
    "数据源必须同时配齐「设备列表」和「设备实时数据」两项标准接口后，才可用于设备绑定。",
  openDataSources: "打开数据源管理",
  source: "数据源",
  sourcePlaceholder: "选择数据源",
  device: "设备",
  deviceSearch: "按设备名称或设备 ID 搜索",
  deviceEmpty: "未找到匹配的设备。",
  deviceListEmpty: "该数据源暂未返回任何设备。",
  deviceLoading: "正在加载设备列表...",
  deviceRefresh: "刷新列表",
  deviceRetry: "重试",
  deviceLoadFailed: "无法加载设备列表：{detail}",
  deviceSwitchHint: "在从「{source}」选定新设备前，原设备绑定保持不变。",
  currentLabel: "当前设备绑定",
  currentSource: "数据源",
  currentDevice: "设备",
  currentDeviceId: "设备 ID",
  unbind: "解除绑定",
  statusSaved: "设备绑定已生效，可撤销。",
  statusUpdated: "设备绑定已更新，可撤销。",
  statusRemoved: "已解除设备绑定，可撤销恢复。",
  noticeMissingInList:
    "最新设备列表中未找到已保存的设备 {deviceId}。原绑定已保留，可刷新重试或重新选择设备。",
  noticeConnectionMissing:
    "原数据源（{connectionId}）已不存在。原绑定已保留，可重新绑定或解除绑定。",
  noticeEndpointsIncomplete:
    "数据源「{name}」尚未配齐「设备列表」或「设备实时数据」接口，请前往数据源管理补齐配置或重新绑定。",
  copyNotice: "此副本仍关联同一设备：{devices}。如需更换，请在“设备数据”中修改。",
  dismissNotice: "关闭提示",
  propertyLoading: "正在从数据源读取设备实时测点...",
  propertyOffline: "无法读取设备实时数据：{detail}。已保存的测点标识已保留。",
  propertyMissingDevice: "设备实时数据中未找到设备 {deviceId}，已保存的测点标识已保留。",
  propertyFieldOmitted: "最新设备实时数据中未包含测点 {propertyId}，已保存配置保持不变。",
  propertyRefresh: "刷新测点",
  propertyRetry: "重试",
  problems: {
    "target-not-found": "请选择一个已存在的节点。",
    "target-unsupported": "此节点类型不支持设备绑定。",
    "connection-not-found": "请选择一个已配置的数据源。",
    "connection-endpoints-incomplete": "所选数据源必须同时配齐设备列表和设备实时数据接口。",
    "device-required": "请选择要绑定的设备。",
    "binding-invalid": "设备绑定配置无效。",
    "binding-not-found": "此节点尚未配置设备绑定。",
    "command-failed": "无法保存设备绑定：{detail}",
  },
};

export const EN_US_DATA_BINDING_MESSAGES: DataBindingMessages = {
  sectionLabel: "Device data",
  sectionDescription: "Bind a device from a configured data source to this node.",
  noReadySourcesTitle: "No ready data sources",
  noReadySourcesEmpty:
    "Configure a data source with both Device list and Device realtime data endpoints in Data sources first.",
  noReadySourcesIncomplete:
    "Data sources must configure both Device list and Device realtime data endpoints before binding devices.",
  openDataSources: "Open Data sources",
  source: "Data source",
  sourcePlaceholder: "Select a data source",
  device: "Device",
  deviceSearch: "Search by device name or ID",
  deviceEmpty: "No matching devices.",
  deviceListEmpty: "This data source returned no devices.",
  deviceLoading: "Loading device list...",
  deviceRefresh: "Refresh list",
  deviceRetry: "Retry",
  deviceLoadFailed: "Could not load device list: {detail}",
  deviceSwitchHint: "Existing binding is kept until you pick a device from {source}.",
  currentLabel: "Current binding",
  currentSource: "Data source",
  currentDevice: "Device",
  currentDeviceId: "Device ID",
  unbind: "Unbind",
  statusSaved: "Device bound. Undo to discard.",
  statusUpdated: "Device binding updated. Undo to revert.",
  statusRemoved: "Device binding removed. Undo to restore.",
  noticeMissingInList:
    "Saved device {deviceId} was not found in the latest device list. The binding is preserved; refresh or select another device.",
  noticeConnectionMissing:
    "The saved data source ({connectionId}) no longer exists. The binding is preserved; rebind or unbind.",
  noticeEndpointsIncomplete:
    "Data source {name} is missing the Device list or Device realtime data endpoint. Complete its setup in Data sources or rebind.",
  copyNotice:
    "This copy stays linked to the same device: {devices}. Change it in Device data if needed.",
  dismissNotice: "Dismiss notice",
  propertyLoading: "Loading device realtime fields...",
  propertyOffline: "Could not read device realtime data: {detail}. Saved property ID is preserved.",
  propertyMissingDevice:
    "Device {deviceId} was not returned in realtime data. Saved property ID is preserved.",
  propertyFieldOmitted:
    "Property {propertyId} was omitted from the latest realtime response. Saved configuration is preserved.",
  propertyRefresh: "Refresh fields",
  propertyRetry: "Retry",
  problems: {
    "target-not-found": "Select an existing node.",
    "target-unsupported": "This node type cannot carry a device binding.",
    "connection-not-found": "Select a configured data source.",
    "connection-endpoints-incomplete":
      "The selected data source must configure both Device list and Device realtime data endpoints.",
    "device-required": "Select a device to bind.",
    "binding-invalid": "The device binding is invalid.",
    "binding-not-found": "No device binding exists for this node.",
    "command-failed": "Could not save the device binding: {detail}",
  },
};

export function formatMessage(
  template: string,
  values?: Readonly<Record<string, string | number>>,
): string {
  if (!values) return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match,
  );
}

const QUERY_PROBLEM_KEY_CHECK: Record<DataQueryProblemCode, string> =
  DATA_QUERY_PROBLEM_MESSAGE_KEYS;

export function formatDataQueryProblem(
  messages: DataSourcesMessages,
  problem: DataQueryProblem,
): string {
  const _key = QUERY_PROBLEM_KEY_CHECK[problem.code];
  void _key;
  const template = messages.queryProblems[problem.code] ?? problem.message;
  return formatMessage(template, dataQueryProblemMessageValues(problem));
}

export function formatDataQueryRunStatus(
  messages: DataSourcesMessages,
  status: Exclude<DataQueryRunStatus, "stale">,
): string {
  switch (DATA_QUERY_RUN_STATUS_MESSAGE_KEYS[status]) {
    case "dataSources.request.status.running":
      return messages.statusRunning;
    case "dataSources.request.status.success":
      return messages.statusSuccess;
    case "dataSources.request.status.error":
      return messages.statusError;
    case "dataSources.request.status.cancelled":
      return messages.statusCancelled;
  }
}

export function formatParameterTypeLabel(
  messages: DataSourcesMessages,
  type: DataParameterType,
): string {
  switch (PARAMETER_TYPE_MESSAGE_KEYS[type]) {
    case "dataSources.request.type.string":
      return messages.typeString;
    case "dataSources.request.type.number":
      return messages.typeNumber;
    case "dataSources.request.type.boolean":
      return messages.typeBoolean;
  }
}

export function formatDataConnectionProblem(
  messages: DataSourcesMessages,
  problem: DataConnectionProblem,
): string {
  const template = messages.connectionProblems[problem.code] ?? problem.message;
  return formatMessage(template, { detail: problem.message });
}

export function formatDataBindingProblem(
  messages: DataBindingMessages,
  problem: DataBindingProblem,
): string {
  const template = messages.problems[problem.code] ?? problem.message;
  return formatMessage(template, { detail: problem.message });
}
