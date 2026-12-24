# 动效持久化采用 Schema v6，旧管道保持原有播放语义

动效引入实例配置、物料版本引用、共享模板、跨对象编排和人工模拟场景。沿用 v5 会让旧读者在再次保存时丢失新配置，因此正式交付时升至 v6。当前仓库仍按 [Schema v5](../schema.md) 读写，本决策不代表迁移已实现。

- v1–v4 先沿用 [ADR-0078](./0078-schema-v5-unified-data-binding-and-visual-rules-removal.md) 迁移至 v5，再进入 v6。保留 v5 原有画布、绑定和管道语义，不恢复历史 `runtimeStyle`。未知未来版本明确拒绝。
- 现有管道保留专用配置体验，逐步使用[统一动效引擎](./0085-shared-motion-engine-and-host-extensions.md)。新旧入口操作同一份配置，同一条管道只播放一次。新增流量映射不自动改写已有方向和速度规则。
- 文档保存稳定引用和作者明确创建的人工模拟场景，排除设备凭证、真实运行数据、播放头、当前帧、计时器和观看者临时偏好。物料资源的交付见 [ADR-0083](./0083-versioned-motion-materials-and-project-packages.md)。
