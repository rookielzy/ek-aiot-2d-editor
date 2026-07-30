# 参考 Agent Worker 使用 pg-boss

参考 Agent 服务使用 `pg-boss` 在同一 PostgreSQL 中持久化回合唤醒任务，使 HTTP API 与 Agent worker 解耦，并支持进程重启、多实例领取、退避重试和死信处理。任务载荷只引用 Agent 回合，不保存对话或执行状态；Agent 事件流仍是权威事实，worker 每次领取任务后必须重新读取回合状态并取得相应执行权，因此重复领取或补发任务不会绕过现有幂等与租约约束。由于当前 `pg-boss` 要求 Node.js 22.12 或更高版本，参考服务相应采用该最低版本。
