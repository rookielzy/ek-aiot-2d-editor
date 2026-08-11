# Agent 客户端核心是独立共享包

框架无关的 Agent 客户端核心发布为 `@ek-aiot/2d-editor-agent`，由 Vue 与 React 壳层作为传递依赖共同使用；`@ek-aiot/agent-protocol` 继续只保存协议 Schema，`@ek-aiot/2d-editor-core` 继续只负责画布领域。该决定替代 ADR-0055 中“Agent 客户端状态继续归属 `packages/editor`”的部分，但保留共享协议包与独立服务应用的边界；相比把运行时放入某个壳层或 canvas core，独立包避免框架耦合并为两个壳层提供一致语义。
