# 70: Agent 创建、修改和删除单项动效

**What to build:** 让 Agent 为指定泵配置运行条件、参数映射及预设，再按用户要求修改或删除。

**Blocked by:** [33 · 为规则配置受控计算](./33-safe-calculations.md)、[69 · Agent 查询对象与解释动效](./69-agent-inspect.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[71 · Agent 批量适配规则与预设](./71-agent-batch.md)、[72 · Agent 生成可回放的联动演示](./72-agent-scenarios.md)

## 验收标准

- [ ] 用真实存在的字段、部件和表达式，与人工配置在同一时刻一致。缺项不得猜测。
- [ ] 复用正式命令、写执行租约、确认门和宿主提交。删除先确认，目标或版本变化后旧授权无效。
- [ ] 只读和非编辑模式不能写。验证执行回执、失败披露及批次撤销。

## 验证依据

- [需求追踪](../trace.md)　Q12、Q16、Q17、Q64、Q73
- 重点场景　I 模式与权限
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments
