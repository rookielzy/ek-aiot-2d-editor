# 01: 旧图升至 v6 并无损重开

**What to build:** 作者导入旧图，保存为 v6 后在另一套壳层重开，原有对象、数据和管道仍可用。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

[阶段 1 · 核心与基础动效](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[04 · 从普通图形创建首条示意旋转](./04-first-rotation.md)

## 验收标准

- [x] 用 v1 至 v5 各一份图验证先沿用 v5 迁移再升版，保留有效绑定、拓扑和底图，不恢复 runtimeStyle。
- [x] 无动效文档往返不变，不写入凭证、读数、播放器或观看偏好。
- [x] 拒绝未知未来版本，已有文档不被覆盖。补充读端先升级和备份说明，后续新增字段须防止静默丢失。

## 验证依据

- [需求追踪](../trace.md)　Q58、Q65
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-18 · Q58、Q65 验证记录

Windows、Node 22.20.0、pnpm 10.30.2。基于 `772f431` 隔离验证本任务。文档读写没有播放时间输入，未评估动画帧或长稳性能。

- **Q58**　用 v1 视觉管道、v2 端口与连接路径、v3 PDF 底图、v4 有归属及孤立测点、v5 设备测点及双管道绑定分别读入并另存重开。输出均为 v6，保留各版本可用数据，v1–v4 按原规则清理，v5 未关联测点仍在。替换可撤销、重做。凭证仅留引用，历史样式、实时值、播放头与观看偏好均未进入输出。未知版本及预留动效字段拒绝导入。与预期一致。回归用例见 `editorDocumentCodec.test.ts`、`canvas-underlay-schema.test.ts`、`document-commands.test.ts`。
- **Q65**　用 `apps/shared/sampleDocument.ts` 的泵样例作为 v5 输入，通过 Vue Store 与 React Controller 双向交换 v6 JSON。在 Chromium 的真实 Konva Stage 中加载重开结果，注入温度 24.8、运行状态 42。两方向的 JSON 一致，均保留 4 个节点、5 个订阅键及 `supply-loop` 管道，温度显示为 24.8 °C。两端再尝试写入 v7 后原图均保持不变。未连接现场设备。
- [升级与回退说明](../../../docs/schema.md#schema-版本)涵盖读端先行、原件备份、预留字段和覆盖保护。

实现提交 `464cdb4`，审查修正 `cca3fae`。全仓类型、lint、格式通过。核心相关 5 个文件的 108 项测试通过。Vue 整包首次 215/216，唯一失败为公开 API 仍断言版本 5，修正后该文件及双壳共享样例中的 Vue 6 项均复测通过。React 185/185、PDF 10/10、Vue Playground 19/19、React Playground 15/15 通过。

全仓 `pnpm test` 未全绿。Agent 服务 HTTP 超时用例单独复测通过，未改动的 `apps/agent-server/src/__tests__/process-lifecycle.test.ts` 有 4 项持续失败，3 项收到空退出码，另 1 项等待 PostgreSQL 不可用时的进程启动标记超时。全仓中断后按包补跑剩余测试。高负载期间为双壳测试进程临时放宽超时，未改动仓库超时设置。
