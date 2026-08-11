# Agent 测试使用 Vitest 和 Testcontainers

Agent 协议、编辑器集成和参考服务统一使用仓库现有的 Vitest。纯领域逻辑、模型循环和传输状态机通过内存仓储、假的模型适配器与假的画布工具执行器快速测试；数据库迁移、事件追加顺序、并发幂等、写执行租约、pg-boss 恢复和 HTTP/SSE 集成测试使用 Testcontainers 启动固定版本的 PostgreSQL。需要容器的测试可以单独运行，但属于 CI 的必过验收层，不能由内存测试替代。
