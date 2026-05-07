---
date: 2026-05-06
topic: http-datasets
---

# 编辑器内置 HTTP 数据集配置

## Problem Frame

当前编辑器已经支持 `display + bindingValues` 运行态渲染，也提供 HTTP polling / WebSocket connector 给宿主接入数据。但数据源配置目前完全在宿主代码中完成，画布作者无法在编辑器里配置、测试、预览 HTTP 数据源，也无法把数据源意图随画布 JSON 一起交付。

本次能力目标是让编辑器提供类似可视化组态平台的数据集配置体验：画布作者可以在编辑器内配置多个 HTTP 数据集、测试响应、预览映射结果，并把配置随画布导出。运行时仍由宿主负责注入敏感变量、创建连接并把最终 `bindingValues` 传给编辑器。

## Requirements

**数据集管理体验**

- R1. 编辑器必须提供全局“数据源”入口，第一版从顶部工具栏打开弹窗或抽屉，不依附于单个节点属性面板。
- R2. 一个画布必须支持配置多个 HTTP 数据集，每个数据集可命名、启用/停用、调整顺序，并能被编辑、复制或删除。
- R3. 多个启用数据集产出同一个 `deviceId:propertyId` 时，编辑器必须提示 key 冲突；运行时合并可按数据集顺序兜底覆盖，但冲突应被视为配置问题。
- R4. 数据集配置必须随画布 JSON 导出和导入，画布作品可以在其他宿主环境中复用同一套数据源定义。

**HTTP 请求配置**

- R5. 第一版 HTTP 数据集必须支持 `GET` 与 `POST` JSON 请求，覆盖 URL、query、headers、JSON body、轮询间隔和超时配置。
- R6. 数据集请求必须支持自动携带当前画布需要的 `requiredKeys`，由现有绑定关系收集 `deviceId:propertyId`；`POST` 默认可放入 JSON body，`GET` 可放入 query。
- R7. 配置中允许使用变量占位符表达敏感值或环境差异，例如 token、租户、域名片段；导出的画布 JSON 不得保存真实敏感值。

**响应映射**

- R8. 第一版必须同时支持现有 runtime v1 协议响应，以及结构化字段映射。
- R9. v1 协议模式应复用现有 `snapshot` / `patch` / `values` 语义，最终产出 `bindingValues`。
- R10. 结构化映射必须覆盖两类常见响应：从对象路径读取 `{ key: value }`，以及从数组路径读取列表并按 key 字段、value 字段转换为 `bindingValues`。
- R11. 第一版不支持自定义 JavaScript 转换函数；映射配置应可视化、可校验、可预览。

**测试与预览**

- R12. 编辑器内必须支持测试请求和数据预览，测试时可临时填写变量占位符对应的真实值。
- R13. 测试用真实变量值只能保存在当前编辑器会话中，不进入 store 持久化状态，不进入导出 JSON。
- R14. 测试结果必须展示原始响应、映射后的 `bindingValues` 预览、错误状态和 key 冲突提示。

**运行时交付**

- R15. `EditorShell` 不应直接内置真实联网能力；运行时仍由宿主读取导出的数据集配置、注入变量值、启动连接并传入 `bindingValues`。
- R16. 包内必须提供官方 helper，帮助宿主根据导出的 HTTP 数据集配置创建运行时 connector、处理轮询、映射、合并和错误回调，降低集成成本。
- R17. 数据集产物必须继续沿用现有 `deviceId:propertyId` 作为运行态 key；第一版不引入独立数据点目录，也不要求节点或测点显式选择 dataset。

## Success Criteria

- 画布作者可以在编辑器内新增两个 HTTP 数据集，分别配置请求、测试响应、预览映射结果，并导出画布 JSON。
- 导入同一画布 JSON 后，数据源配置保持可编辑，但真实 token 等敏感值不会出现。
- 宿主可以使用官方 helper 读取导出的数据集配置，并把合并后的 `bindingValues` 注入 `EditorShell mode="display"`。
- 现有手动传入 `bindingValues`、HTTP polling connector、WebSocket connector 的集成方式保持兼容。
- 当两个数据集映射到同一个 `deviceId:propertyId`，编辑器能明确提示冲突，避免用户误以为运行态值来源唯一。

## Scope Boundaries

- 第一版不在 `EditorShell` 内部自动联网，不新增联网 prop 让 Vue/React shell 直接托管数据请求。
- 第一版不引入独立数据点目录、点位表、点号选择器或 datasetId 级绑定模型。
- 第一版不支持自定义 JavaScript 转换函数。
- 第一版不把真实 token、cookie、密钥或其他敏感值保存进导出 JSON。
- 第一版不把数据源面板做成通用 HTTP 调试器；不覆盖 PUT/PATCH/DELETE、文件上传、multipart、复杂认证流程等 Postman 类能力。
- 第一版不要求后端必须改造成 v1 协议；普通 JSON 响应可通过结构化映射接入。

## Key Decisions

- **采用“编辑器配置，宿主联网”边界**：既能让画布作品携带数据源意图，又避免编辑器壳层耦合鉴权、安全策略和部署环境。
- **支持多个全局数据集**：更符合真实项目中多接口来源的需求，也比“每个绑定自带请求”更易维护。
- **继续使用 `deviceId:propertyId`**：复用当前绑定模型和 `bindingValues` 协议，避免第一版同时引入数据点目录和绑定模型迁移。
- **v1 协议与结构化映射并存**：标准后端可以直接返回 v1；既有后端可以通过对象/数组映射接入。
- **敏感值使用占位符 + 会话变量**：导出 JSON 可安全流转，同时保留编辑器内测试请求体验。
- **提供运行 helper 但不让 shell 自动联网**：把集成复杂度收进包内可复用能力，同时保持 `EditorShell` 现有职责清晰。

## Dependencies / Assumptions

- 当前运行态渲染仍以 `bindingValues` 为唯一输入，`edit/preview` 不消费真实值，`display` 消费真实值。
- 当前仓库已有 runtime v1 协议、HTTP polling connector、WebSocket connector 和 `collectRequiredBindingKeys` 能力，可作为后续计划的基础。
- 当前导出文档主要由 canvas 与 nodes 组成；数据集配置会成为新的文档级配置能力，具体字段设计留给计划阶段。
- 宿主运行环境负责处理 CORS、代理、真实鉴权变量注入和部署环境差异。

## Outstanding Questions

### Resolve Before Planning

- 无。

### Deferred to Planning

- [Affects R4][Technical] 文档级数据集配置如何做 schema 版本兼容、导入降级和旧文档默认值？
- [Affects R6][Technical] `requiredKeys` 在多个数据集间是否需要过滤或分组，还是第一版所有启用数据集都接收同一组 keys？
- [Affects R7][Technical] 占位符语法、变量校验和会话变量存储边界如何定义，才能同时适配测试请求和运行 helper？
- [Affects R10][Technical] 对象路径与数组路径采用哪种受限路径语法，以及如何展示映射失败的具体原因？
- [Affects R16][Technical] 官方 helper 应复用现有 HTTP polling connector 还是抽出更高层的 dataset connector 编排器？

## Next Steps

-> /ce:plan for structured implementation planning.
