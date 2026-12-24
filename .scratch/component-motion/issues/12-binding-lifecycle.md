# 12: 换绑、解绑与复制时保护已有规则

**What to build:** 作者替换设备、解除绑定、删除或复制单个对象时，能预见受影响的动效并恢复。

**Blocked by:** [06 · 用当前设备的反馈控制运行指示](./06-feedback-rule.md)

**Status:** ready-for-agent

[阶段 1 · 核心与基础动效](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[24 · 仪表指针与测点数值](./24-meters.md)、[29 · 跨设备独立取数与连接保护](./29-independent-inputs.md)

## 验收标准

- [x] 自动适配兼容字段。缺字段、类型或枚举含义改变保留待修复，解绑停用依赖项并清理原测点，一次撤销恢复。
- [x] 删除对象清除其专属配置，复制生成独立实例 ID 并提示仍引用原设备。
- [x] 禁止删除仍被引用的连接，列出具体使用处。撤销、重做、导入后反向引用正确。

## 验证依据

- [需求追踪](../trace.md)　Q44、Q66、Q67、Q68
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 2026-12-20 · 单对象引用生命周期

基线 `443daa1`，实现 `396b6fb`。Schema v6，Windows，Node 22.20.0、pnpm 10.30.2、Vitest 4.1.5。HeadlessEditor 与 Vue、React 公开操作，测试设备响应来自本地固定样例，不使用真实设备或播放时钟。使用说明见 [设备绑定](../../../docs/interactions.md)。

| 需求 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q44、Q66 | pump 换至 other，运行 42 含义一致，温度 t 分别缺失、单位 C 改 F、数字改字符串。另让 42 变为停止 | 兼容的旋转保持启用，异常温度样式保留范围并停用。枚举含义变化仅停用旋转。一次撤销恢复原设备与启用状态，重做恢复新状态 |
| Q67、Q68 | 复制含温度样式的对象，JSON 重开，删除副本、撤销、重做，尝试删除连接 | 副本样式有新 ID，设备仍为 pump。重开时两处引用阻止删除。删除副本只余原对象，撤销恢复两份配置，重做只余原对象。删除最后一个对象后连接可删除 |
| Q66 | 管道方向 pump / on、速度 meter / flow 共用一个连接，清除方向 | 双壳分列设备、字段及槽位，删除按钮禁用。清除后仅剩速度引用 |

范围限于当前设备与现有管道槽位。独立输入、跨对象编排、组内重映射分别由后续工单覆盖。未做窄屏实机、逐像素或长稳验收。

Q44、Q66（双壳）用 End、Enter 把 pump 换到 other，二者都把数值 42 定义为 Running。运行规则保持启用。零测点解绑弹窗列出 runningStatus，确认后停用，切至中文仍显示字段。原有复制提示、预览禁用编辑和测点清理用例通过。React 取消后再次打开换绑并延迟实时响应，首次复现设备选项过早可用，复审修复 `2afff5b` 后等待最新响应再允许选择。

自动化入口为核心 `bindingLifecycle.test.ts`、`rotation.test.ts` 及双壳 `data-sources-runtime-and-binding.test.ts`、`data-sources-binding-and-realtime.test.tsx`。全仓按包串行 Vitest（threads、3 workers、30 秒超时），1710 通过、65 跳过、5 失败。其中 4 项为未修改的 Agent Server process-lifecycle.test.ts，Windows 退出码为 null，与工单 11 相同。另 1 项为运行期间加入的 React 延迟响应回归。修复后定向复跑核心 51、Vue 19、React 21 全过。全仓 lint 通过，复审改动另过 ESLint。全仓 format:check 报告 635 个变更外的文件，本次涉及的 16 个文件单独通过。

复审修复后全仓 pnpm typecheck 通过，完整 React 包复跑 25 个文件、191 项全部通过。未再次执行全仓 Vitest。
