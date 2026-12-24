# 02: 隔离同名设备的测点与管道读数

**What to build:** 宿主按连接、设备、字段推送值，两站同名泵的测点和管道使用各自来源。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

[阶段 1 · 核心与基础动效](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[06 · 用当前设备的反馈控制运行指示](./06-feedback-rule.md)

## 验收标准

- [x] 两站 P-01 分别输入 35 和 85，测点与管道都按所属连接取数。
- [x] 接口优先，缺项才补入宿主值，显式空值不回填。旧扁平键无歧义时继续可用，歧义可定位。
- [x] 在展示模式验证更换连接和双实例后无残留串值，宿主无需重复轮询。

## 验证依据

- [需求追踪](../trace.md)　Q53、Q57、Q69
- 重点场景　C 同名设备
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-18 · C 同名设备

基线 `772f431`，Schema v5，Windows、Node 22.20.0、pnpm 10.30.2、Vitest 4.1.5。核心使用固定快照，双壳在 jsdom 展示模式等待异步更新完成，检查画布收到的数值，不比较动画帧或像素。

| 决定 | 输入与操作 | 预期与实测 |
| --- | --- | --- |
| Q53 | A、B 的 P-01 温度为 35、85，旧键为 50。两测点分别引用两站，管道方向取 A、速度取 B | 核心、Vue 和 React 一致。测点为 35、85，管道收到 35、85。修复前宿主值都落到 50 |
| Q57 | 在首轮读取后撤去 A 的推送，随后交换两站绑定，同时保持另一个实例的 A 为 7 | 宿主更新前后共两次请求，每站一次。撤去后 A 清空，换绑后 85 随 B 移到首个测点和方向，速度缺失。另一实例仍为 7 |
| Q69 | A 接口缺温度，B 显式返回空。再单独传入扁平值与无冲突字段 | A 取 35，B 保留空，状态 0 未被覆盖。冲突的 P-01:temp 被忽略并报告 a、b，无冲突字段保留 false |

回归见 [核心](../../../packages/editor-core/src/data-sources/__tests__/runtime-bridge.test.ts)、[Vue](../../../packages/editor/src/__tests__/data-sources-runtime-and-binding.test.ts)、[React](../../../packages/editor-react/src/__tests__/data-sources-binding-and-realtime.test.tsx)。接入方式见[数据协议](../../../docs/data-protocol.md#52-字段发现与宿主推送)。本项只验读数，阈值规则与权威来源、时序质量由后续任务覆盖。

实现 `c4f8578`，复查修复 `0bfeb68`。在合入 Schema v6 和管道时钟的 main 上追加验证两条边界。复用外部 React controller 卸载再换站时，B 无输入，旧值 35 已清除。B 的管道停用或改为固定速度后，A 单独收到旧键 50，不再订阅 B。最终定向回归核心 16、Vue 13、React 14，全部通过。全仓类型和 lint 通过，LF 隔离工作树全仓格式检查及最终变更文件格式检查通过。

复查前在基线隔离工作树执行全仓 Vitest，1,628 通过、65 跳过、4 失败。失败均在未修改的 `apps/agent-server/src/__tests__/process-lifecycle.test.ts`，单独复跑仍出现子进程退出码为空或等待就绪超时。复查修复后仅重跑上述定向回归。
