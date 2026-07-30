# 参考 Agent 服务使用 Kysely

参考 Agent 服务使用 Kysely 作为 PostgreSQL 数据访问层，并通过其 `PostgresDialect`、显式事务和参数化 SQL 实现事件追加、执行回执去重、确认状态转换与写执行租约。数据库唯一约束、事务隔离和锁仍然定义并发正确性；Kysely 只提供类型安全的薄查询边界，不承担 ORM 实体生命周期，也不掩盖 PostgreSQL 的冲突与重试语义。
