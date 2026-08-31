# 01: 扩展 Agent 协议 v1/v2 兼容骨架

**What to build:** 在保持现有 v1 基础 Agent 契约可用的同时，扩展出封闭的 v2 协议契约，为会话级思考设置提供能力声明、命令和事件。升级后的客户端必须能够明确协商 v1 基础模式、v2 基础模式或 v2 思考设置模式，且不会把 v2 字段误当作 v1 的可选扩展。

**Blocked by:** None (can start immediately).

**Status:** resolved

- [x] 现有合法 v1 capability、command 和 event 样本继续按原契约通过解析，v1 不接受任何 v2 专属字段。
- [x] v2 capability 可以选择性声明思考设置，并封闭表达支持模式、支持强度、默认模式和默认强度。
- [x] v2 定义完整的会话设置更新命令、设置更新事件，以及携带初始设置的会话创建事件。
- [x] capability 默认模式和默认强度必须属于各自支持集合；未知枚举、缺失必要字段和额外字段被拒绝。
- [x] capability 声明支持 enabled 时必须同时声明能够传输真实原始推理记录，否则协商失败。
- [x] 升级客户端把 v1 协商为基础 Agent 模式，把不含 thinking capability 的 v2 协商为 v2 基础模式，把合法 v2 thinking 声明协商为思考设置模式。
- [x] 升级客户端只向 v2 思考设置模式发送设置命令；v1 和 v2 基础模式不暴露该命令能力。
- [x] 只支持 v1 的旧客户端明确拒绝 v2 服务，升级客户端明确拒绝 v1/v2 以外的未知版本。
- [x] 协议版本升级不改变 Agent 工具目录版本。
- [x] 协议版本矩阵和所有正反 capability 组合由公开 parser/negotiation 行为测试覆盖。
