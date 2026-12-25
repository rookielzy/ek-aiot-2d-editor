# 80: 交付故障模拟中心与固定时钟回归

**What to build:** 在两壳重放同一份故障样例，逐项验证断线、恢复、规则冲突与来源隔离。

**Blocked by:** [18 · 开关阀与调节阀姿态](./18-valve-position.md)、[38 · 保存人工模拟场景并确定性回放](./38-scenario-replay.md)、[39 · 解释为什么某条规则没有生效](./39-rule-diagnostics.md)、[42 · 保存独立预设与共享模板](./42-shared-templates.md)、[44 · 在交付前检查整张图](./44-publish-checks.md)

**Status:** ready-for-agent

[阶段 6 · Agent 与产品完善](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　[83 · 验证九类案例的跨壳交付](./83-release-roundtrip.md)

## 验收标准

- [x] 两站 P-01 分别上报 35 和 85，扁平值 50，阈值 80，仅后者过温。后者显式为空时不能回退 50。重放阀位中途改值、故障覆盖过温和 0–6 秒泵转速样本，记录预期与实际。
- [x] 整段播放和拖动到相同时刻得到一致状态和解释，能单步定位字段、覆盖和失效。
- [x] 模拟可修改、导出和重开，不夹带真实数据。保存后在两壳验证独立预设与模板差异，并从交付检查定位故意失效的绑定。
- [x] 固定时钟依次验证 0 秒等待首包、1 秒运行 30 rpm、2 秒约 180°、3 秒平滑切到 60 rpm、4 秒缺速但仍运行、5 秒断线未知、6 秒首包离线且不补播。

## 验证依据

- [需求追踪](../trace.md)　Q20、Q26、Q47、Q49、Q65、Q69、Q72
- 重点场景　C 同名设备、D 规则冲突
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 工单 80 实现与验收

基线 `d045300`，实现 `282a21b`，Linux、Node `v26.11.1`、Vitest `4.1.5`、Schema v6。使用共享故障模拟中心文档（`apps/shared/faultLab.ts`）、共享控制条（`apps/shared/faultLabControls.ts`）、共享测试辅助（`apps/shared/faultLabTestUtils.ts`）与真实 Konva Stage（jsdom + 2D Canvas 替身）。使用说明见[故障模拟中心与固定时钟回归](../../../apps/shared/fault-lab-frames/README.md)。

| 追踪 | 输入与操作 | 预期与实际 |
| --- | --- | --- |
| Q69、场景 C | 共享 `createFaultLabDocument()`（`purpose: "monitoring"`）配置双连接 `station-a` / `station-b`，同名设备 `P-01` 分别绑定 `station-a-p01` / `station-b-p01`（阈值 `80°C`）。依次推送：(1) A 站 `35°C`、B 站 `85°C` 与扁平 `"P-01:temperature": 50`；(2) B 站显式 `null` 与扁平 `50`；(3) 仅扁平 `50`；(4) `authority: "host"` 序号回退（`sequence: 9 < 10`）与 `maxAgeMs: 500` 超时过期 | (1) `station-a-p01` 显示 `35.0 °C` 正常绿（`#dcfce7`），仅 `station-b-p01` 显示 `85.0 °C` 过温橙（`#f97316`），`ambiguousBindingKeys` 标记 `P-01:temperature`；(2) B 站显式 `null` 显示 `--` 且 `quality: "empty"`、背景保持 `#f8fafc`，未回退 `50`；(3) 仅扁平 `50` 时双站测点均为 `--` 且 `readingDiagnostics` 均为 `status: "ambiguous"`；(4) 迟到包被拒（`rejected: "late"`）并保持 `88`，超时后诊断转为 `status: "expired"` |
| Q26、Q47、场景 D | `conflict-unit` 配置运行绿（50）、过温橙（80）、故障红（100）与独立悬停描边（60，`#0284c7`）。依次验证全命中、解除故障、同级优先级（`overtemp=80` vs `fault=80`）及未授权 `canRead: () => false` | 全命中时填充 `#dc2626` 且描边 `#0284c7` 并存，`inspectMotion` 指出 `overtemp` 被 `fault` 按 `priority` 覆盖；解除故障后恢复过温橙 `#f97316` 与蓝描边；同级时按 `order` 裁决；未授权时诊断隐藏 `value`（`visible: false`）且不改画布状态 |
| Q20、Q24、Q47、Q65 | 在两壳通过 `createScenarioPlayer` 与固定 `rAF` 时钟整段播放内置 0–6000 ms 场景 `故障模拟中心固定时钟回放`，并与正序/逆序直接拖动至 `[0, 1000, 1100, 1200, 1300, 2000, 3000, 3250, 4000, 4500, 5000, 6000]` ms 逐项比对状态、诊断与单步定位链接；另在双壳真实 Stage 验证 `pumpExpired` 过期态、`setMotionPaused(true)` 暂停观看（停转且继续接收实时状态更新）、静态模式冻结与双 Stage 实例隔离 | 整段播放、正序拖动与逆序拖动在全部 12 个时刻的视觉状态、`inspectMotion` 报告与 `observeMotion` 解释及链接完全相等，停播与退出后 `rAF` 挂起数为 `0`。阀位 `20%→80%`（200 ms）于 `1100 ms` 中点 `45°` 改值 `40%`，真实读数即时显示 `40`，经 `1200 ms` `40.5°` 至 `1300 ms` 达 `36°` 且全程未达 `72°`。固定时钟水泵：`0s` 等待首包（`0°`）、`1s` 运行 `30 rpm`、`2s` 相位 `180°`、`3s` 连续切 `60 rpm`（`3.25s` 达 `90° mod 360`）、`4s` 缺速停转但保留运行反馈（`parameterIssue: "missingField"`，可单步定位 `parameterField` 与 `parameter-missingField`）、`4.5s` 角度冻结、`5s` 断线未知（`quality: "interrupted"`，可定位 `feedbackField`）、`6s` 重连首包离线（`17`）且角度不补播；数据过期显示「过期」（区别于停机/离线，`feedback-expired` 可定位）；暂停观看冻结叶轮但实时故障解除仍即时生效；静态模式冻结旋转且保留故障色彩，双实例互不串扰 |
| Q12、Q47、Q49、Q50、Q72 | 在 Vue（`createEditorStore`）与 React（`createEditorController`）分别验证：(1) `captureScenarioFrame` 排除 `sampled: true` 真实采样行，通过 `createCanonicalEditedFaultLabCommand()` 追加 `7000 ms` 恢复帧，校验撤销/重做、无真实快照与密钥泄露、与规范化基线逐字节一致并在另一壳重开回放；(2) 重开后从 `template-pump-1` 发布共享模板变更（`48 rpm / counterclockwise`），解绑 `template-pump-2` 后再发布（`55 rpm`）；(3) 对 4 目标执行 `planMotionCopy` 预检；(4) `checkMotionPublish` 定位 `broken-binding-node`（`station-a / UNIT-01 / missing_pressure`）并修复重查；(5) 挂载中英文 `?demo=fault-lab` 控制条 | (1) 真实采样行被自动剔除，导出 JSON 无凭证密文与实时快照，双壳与 `createCanonicalEditedFaultLabDocument()` 逐字节一致，撤销/重做可逆，重开后 `7000 ms` 精确复现 `45 rpm`、绿填充 `#16a34a` 及阀位即时读数 `50%`；(2) 发布仅同步 `template-pump-1`/`#2`，独立预设 `preset-pump-3` 保持 `30 rpm / clockwise`，解绑 `#2` 后再发布仅更新 `#1`；(3) 4 目标预检识别 2 兼容、1 缺字段（`speed`）、1 缺部件（`impeller`），仅选兼容项应用不改其余节点；(4) 交付检查阻断并定位 `broken-binding-node`（`code: "binding"`），修复字段为 `run` 后 `canPublish` 恢复 `true`；(5) 中英文控制条从 `DISPLAY` 直接跳里程碑同步切至 `PREVIEW`、样式覆盖（`overtemp <- fault`）与字段失效单步定位、实时暂停切换、交付检查定位、`Esc` 退出切回实时及 `/api/devices` 模拟隔离全部通过 |

复审修复：在 `apps/shared/faultLab.ts` 新增 `pumpExpired` 过期工况与共享单次诊断读取辅助 `readSingleShotMotionView`；在 `apps/shared/faultLabControls.ts` 补齐样式覆盖（`overridden`）与失效样式字段（`degraded`）的单步定位按钮及可见定位详情栏、新增「暂停观看」切换按钮、合并 `ensurePreviewForSimulation` 在 `DISPLAY → PREVIEW` 跳转前同步更新 `stage.setMode(EditorMode.PREVIEW)` 避免异步渲染丢失 `seekSimulation`、移除未使用的 `onLocateField` 与死闭包 `stopObserver`；在 `apps/shared/faultLabTestUtils.ts` 抽取双壳共用的 `assertFaultLabIsolationExpiredAndPaused` 与 `assertFaultLabTemplatePresetAndPublishChecks` 并补齐 `pendingAfterStop`/`pendingAfterClose === 0` 断言，消除双壳测试重复并使 React 对等覆盖过期、暂停、解绑后再发布、未授权诊断、静态与双实例隔离；清理 `apps/shared/demoStageTestUtils.ts` 未使用字段 `strokeWidth` 与 `apps/shared/demoCatalog.ts` 硬编码帧参数。

全仓验证：初版提交 `282a21b` 通过全仓 10 项目 `pnpm typecheck`、`pnpm lint`、改动文件 Prettier 格式检查，以及 `apps/playground`（14 文件 70 项，其中 `processDemo.test.ts` 首次 5098 ms 超时后以 15 s 上限复测 7/7 通过）与 `apps/react-playground`（14 文件 33 项）全量串行测试；复审修复后再次通过双壳 `typecheck`、全仓 `pnpm lint`、改动文件 Prettier 检查，以及双壳 `faultLab` 全部回归测试（Vue 6/6、React 3/3，0 失败）。

未验证范围：未挂载完整 `EditorShell.vue` / `ReactEditorShell.tsx` 做真实浏览器端到端渲染、只读编辑态 UI、窄屏视口拖拽、读屏软件或逐像素关键帧 PNG 截图对比（留待 `#83` 汇总补采）。
