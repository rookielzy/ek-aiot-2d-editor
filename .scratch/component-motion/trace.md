# 动效需求与任务对照

[返回 83 项编号清单](./README.md)　·　映射仅说明计划覆盖范围，验收结果待开发后记录。

## 首要验收场景

| 场景 | 相关任务 |
| --- | --- |
| A 首次配置 | [05](./issues/05-draft-preview.md)、[06](./issues/06-feedback-rule.md)、[13](./issues/13-viewer-controls.md)、[16](./issues/16-pump-impeller.md) |
| B 真实与模拟隔离 | [13](./issues/13-viewer-controls.md)、[37](./issues/37-simulate-inputs.md)、[38](./issues/38-scenario-replay.md)、[47](./issues/47-host-integration.md) |
| C 同名设备 | [02](./issues/02-scoped-readings.md)、[06](./issues/06-feedback-rule.md)、[30](./issues/30-source-quality.md)、[80](./issues/80-fault-lab.md) |
| D 规则冲突 | [10](./issues/10-style-priority.md)、[11](./issues/11-motion-composition.md)、[36](./issues/36-event-controls.md)、[39](./issues/39-rule-diagnostics.md)、[80](./issues/80-fault-lab.md) |
| E 高频改值 | [07](./issues/07-range-follow.md)、[18](./issues/18-valve-position.md)、[75](./issues/75-demo-water.md) |
| F 旧管道与新管道 | [03](./issues/03-pipe-clock.md)、[14](./issues/14-legacy-entry.md)、[20](./issues/20-signed-flow.md)、[28](./issues/28-industrial-demo.md) |
| G 批量与引用 | [41](./issues/41-copy-rules.md)、[43](./issues/43-copy-relationships.md)、[57](./issues/57-sequence-steps.md)、[71](./issues/71-agent-batch.md) |
| H 模板与物料 | [42](./issues/42-shared-templates.md)、[54](./issues/54-material-versions.md)、[55](./issues/55-project-package.md) |
| I 模式与权限 | [13](./issues/13-viewer-controls.md)、[47](./issues/47-host-integration.md)、[70](./issues/70-agent-edit.md)、[71](./issues/71-agent-batch.md)、[82](./issues/82-soak-recovery.md) |
| J 可访问性 | [13](./issues/13-viewer-controls.md)、[15](./issues/15-authoring-shortcuts.md)、[25](./issues/25-emphasis.md)、[44](./issues/44-publish-checks.md)、[77](./issues/77-demo-basics.md)、[83](./issues/83-release-roundtrip.md) |

## 逐项需求追踪

下表沿用原验收表的验证窗口。任务可能提前建立基础能力或在后续阶段复测。Q74 和 Q75 同时适用于各阶段交付核对。

| 决定 | 原验证窗口 | 验证重点 | 相关任务 |
| --- | --- | --- | --- |
| Q1 | 1–6 | 逐一打开监控、展厅与培训画面，能说明每项运动表示实测、示意或演示步骤 | [13](./issues/13-viewer-controls.md)、[28](./issues/28-industrial-demo.md)、[37](./issues/37-simulate-inputs.md)、[83](./issues/83-release-roundtrip.md) |
| Q2 | 1–2 | 依次选设备、基本图形、图片、文本、管道、连接路径、测点及部件，仅显示适用效果。底图无入口 | [09](./issues/09-body-transforms.md)、[15](./issues/15-authoring-shortcuts.md)、[21](./issues/21-route-flow.md) |
| Q3 | 1–5 | 同一对象分别以自主、数据、点击和宿主事件触发，来源可查且互不冒充 | [04](./issues/04-first-rotation.md)、[06](./issues/06-feedback-rule.md)、[36](./issues/36-event-controls.md)、[62](./issues/62-scene-entrance.md) |
| Q4 | 1–2 | 同一运行条件同时改色和旋转，解除后按当前其余规则恢复 | [06](./issues/06-feedback-rule.md)、[10](./issues/10-style-priority.md) |
| Q5 | 1–3 | 压力越限只产生视觉提示，宿主已确认但仍激活的告警不因本地点击消失 | [06](./issues/06-feedback-rule.md)、[10](./issues/10-style-priority.md)、[25](./issues/25-emphasis.md)、[27](./issues/27-cabinet-signals.md)、[76](./issues/76-demo-power.md) |
| Q6 | 1–5 | 逐项试播 B01–B12，检查各自终态，监控默认不播放强干扰效果 | [04](./issues/04-first-rotation.md)、[09](./issues/09-body-transforms.md)、[10](./issues/10-style-priority.md)、[22](./issues/22-flow-styles.md)、[25](./issues/25-emphasis.md)、[26](./issues/26-mechanical-motion.md)、[62](./issues/62-scene-entrance.md)、[77](./issues/77-demo-basics.md) |
| Q7 | 1–5 | 逐项检查 I01–I12 的业务参数、无运动替代和缺数据行为 | [16](./issues/16-pump-impeller.md)、[18](./issues/18-valve-position.md)、[19](./issues/19-device-states.md)、[20](./issues/20-signed-flow.md)、[21](./issues/21-route-flow.md)、[22](./issues/22-flow-styles.md)、[23](./issues/23-tank-progress.md)、[24](./issues/24-meters.md)、[26](./issues/26-mechanical-motion.md)、[51](./issues/51-clip-editor.md)、[63](./issues/63-path-travel.md)、[64](./issues/64-process-trace.md)、[74](./issues/74-demo-air.md)、[75](./issues/75-demo-water.md)、[76](./issues/76-demo-power.md)、[78](./issues/78-demo-process.md) |
| Q8 | 1–2、4 | 试改文字、图片、部件颜色与显隐，解除后恢复，设计几何与全局层序不变 | [10](./issues/10-style-priority.md)、[19](./issues/19-device-states.md)、[24](./issues/24-meters.md)、[25](./issues/25-emphasis.md)、[27](./issues/27-cabinet-signals.md) |
| Q9 | 1 | 运行旋转、过温边框、悬停轮廓并存，冲突仅影响对应属性 | [10](./issues/10-style-priority.md)、[11](./issues/11-motion-composition.md)、[36](./issues/36-event-controls.md) |
| Q10 | 1、5 | 同一对象并行、顺序与跨对象演示可取消，结束不改变真实设备状态 | [11](./issues/11-motion-composition.md)、[57](./issues/57-sequence-steps.md)、[59](./issues/59-timeline.md)、[61](./issues/61-nested-sequences.md)、[64](./issues/64-process-trace.md)、[78](./issues/78-demo-process.md) |
| Q11 | 1–2 | 只转叶轮时外壳、端口、测点固定，显式整体淡出才包含测点 | [04](./issues/04-first-rotation.md)、[09](./issues/09-body-transforms.md)、[16](./issues/16-pump-impeller.md)、[21](./issues/21-route-flow.md)、[24](./issues/24-meters.md)、[63](./issues/63-path-travel.md)、[64](./issues/64-process-trace.md) |
| Q12 | 2–4 | 独立预设修改不追溯，共享模板修改影响引用者，转独立后停止同步 | [41](./issues/41-copy-rules.md)、[42](./issues/42-shared-templates.md)、[54](./issues/54-material-versions.md)、[70](./issues/70-agent-edit.md)、[71](./issues/71-agent-batch.md) |
| Q13 | 1、3 | 不显示文字测点也能取数，使用另一设备压力不改变本机归属 | [06](./issues/06-feedback-rule.md)、[29](./issues/29-independent-inputs.md) |
| Q14 | 1、3 | 数字 42 与字符串 42 不混用，验证真假、空值、区间端点、字符串、多值和穿越 | [06](./issues/06-feedback-rule.md)、[07](./issues/07-range-follow.md)、[32](./issues/32-condition-groups.md)、[34](./issues/34-temporal-triggers.md) |
| Q15 | 3 | 嵌套全部、任意和取反，改变单个设备输入可见每层结果 | [32](./issues/32-condition-groups.md) |
| Q16 | 3 | 计算实际功率除以额定功率，分母为零或单位不兼容时定位到输入 | [33](./issues/33-safe-calculations.md)、[70](./issues/70-agent-edit.md) |
| Q17 | 1、3、5 | 同一叶轮分绑方向和速度，验证固定、直接、线性、分段与曲线五种参数来源 | [07](./issues/07-range-follow.md)、[20](./issues/20-signed-flow.md)、[35](./issues/35-advanced-mapping.md)、[60](./issues/60-keyframes.md)、[70](./issues/70-agent-edit.md) |
| Q18 | 1、3 | 75→82→85→88→76 只进入和退出各一次，首包 85 不重播 | [06](./issues/06-feedback-rule.md)、[34](./issues/34-temporal-triggers.md)、[36](./issues/36-event-controls.md)、[38](./issues/38-scenario-replay.md)、[58](./issues/58-sequence-waits.md) |
| Q19 | 3 | 3 秒进入延迟中途跌回取消，无后续包也按时判定。验证滞回、冷却、保持、最小变化量 | [34](./issues/34-temporal-triggers.md)、[38](./issues/38-scenario-replay.md) |
| Q20 | 1、3 | 运行、停机、空值、过期、暂停逐项测试，不能都显示成停机 | [06](./issues/06-feedback-rule.md)、[18](./issues/18-valve-position.md)、[23](./issues/23-tank-progress.md)、[30](./issues/30-source-quality.md)、[31](./issues/31-fallback-policy.md)、[63](./issues/63-path-travel.md)、[74](./issues/74-demo-air.md)、[80](./issues/80-fault-lab.md) |
| Q21 | 3、5 | 指针、触屏、键盘、场景、生命周期和外部事件可触发另一对象，编辑点击仍选中 | [36](./issues/36-event-controls.md)、[43](./issues/43-copy-relationships.md)、[57](./issues/57-sequence-steps.md) |
| Q22 | 1–5 | 调时长、延迟、次数、间隔、方向、进度、倍率和轴心，单位换算后运动一致 | [04](./issues/04-first-rotation.md)、[08](./issues/08-timing-stop.md)、[09](./issues/09-body-transforms.md)、[60](./issues/60-keyframes.md)、[62](./issues/62-scene-entrance.md) |
| Q23 | 1、5 | 预览缓动曲线，弹性或回退不得让精确指针越出有效读数 | [07](./issues/07-range-follow.md)、[08](./issues/08-timing-stop.md)、[35](./issues/35-advanced-mapping.md)、[60](./issues/60-keyframes.md) |
| Q24 | 1–2 | 阀位过渡中途换目标，从当前画面续接。转子变速与管道反向不跳回起点 | [07](./issues/07-range-follow.md)、[11](./issues/11-motion-composition.md)、[18](./issues/18-valve-position.md)、[20](./issues/20-signed-flow.md)、[24](./issues/24-meters.md)、[35](./issues/35-advanced-mapping.md)、[60](./issues/60-keyframes.md)、[63](./issues/63-path-travel.md)、[75](./issues/75-demo-water.md) |
| Q25 | 1–2、5 | 分别验证停转、清除扫光、结束进场和异常中断，保护逻辑能打断惯性效果 | [07](./issues/07-range-follow.md)、[08](./issues/08-timing-stop.md)、[09](./issues/09-body-transforms.md)、[11](./issues/11-motion-composition.md)、[26](./issues/26-mechanical-motion.md)、[31](./issues/31-fallback-policy.md)、[62](./issues/62-scene-entrance.md)、[77](./issues/77-demo-basics.md) |
| Q26 | 1 | 故障优先于高温，高温优先于正常。同级换序可见，故障退出后恢复高温 | [10](./issues/10-style-priority.md)、[11](./issues/11-motion-composition.md)、[39](./issues/39-rule-diagnostics.md)、[80](./issues/80-fault-lab.md) |
| Q27 | 1–2 | 两个相对缩放按倍率相乘，两个绝对指针角只取一个，长时间不累积漂移 | [09](./issues/09-body-transforms.md)、[11](./issues/11-motion-composition.md)、[25](./issues/25-emphasis.md) |
| Q28 | 1、3、5 | 连续点击五次验证重启、忽略、排队、合并及并行，超限有界且可诊断 | [08](./issues/08-timing-stop.md)、[22](./issues/22-flow-styles.md)、[36](./issues/36-event-controls.md)、[58](./issues/58-sequence-waits.md)、[64](./issues/64-process-trace.md) |
| Q29 | 1–3 | 暂停后仍收到故障和新读数，恢复采用最新状态，另一实例与文档不变 | [03](./issues/03-pipe-clock.md)、[13](./issues/13-viewer-controls.md)、[25](./issues/25-emphasis.md)、[28](./issues/28-industrial-demo.md)、[31](./issues/31-fallback-policy.md)、[45](./issues/45-quality-sdk.md)、[53](./issues/53-animated-images.md)、[76](./issues/76-demo-power.md)、[77](./issues/77-demo-basics.md)、[81](./issues/81-scale-benchmark.md) |
| Q30 | 5 | 拒绝依赖环与等待无限循环结束，验证超时、停止、自然完成和取消恢复 | [57](./issues/57-sequence-steps.md)、[58](./issues/58-sequence-waits.md)、[61](./issues/61-nested-sequences.md)、[72](./issues/72-agent-scenarios.md)、[78](./issues/78-demo-process.md) |
| Q31 | 2 | 叶轮有稳定身份可独立播放，普通框选和拓扑连接不会误选叶轮 | [16](./issues/16-pump-impeller.md)、[17](./issues/17-tower-pivots.md)、[49](./issues/49-part-authoring.md)、[50](./issues/50-bitmap-layers.md)、[54](./issues/54-material-versions.md) |
| Q32 | 2、4 | 同一动效分别应用到官方、宿主声明和作者自行创建的部件 | [16](./issues/16-pump-impeller.md)、[48](./issues/48-svg-import.md)、[49](./issues/49-part-authoring.md)、[79](./issues/79-demo-material.md) |
| Q33 | 4 | 导入有分组与无分组 SVG，支持确认候选、多路径组合及安全拒绝 | [48](./issues/48-svg-import.md)、[49](./issues/49-part-authoring.md)、[79](./issues/79-demo-material.md) |
| Q34 | 4 | 位图整图、分层、叠加、裁剪、序列五种路径均可验证，缺帧可静态回退 | [50](./issues/50-bitmap-layers.md)、[51](./issues/51-clip-editor.md)、[52](./issues/52-frame-assets.md)、[79](./issues/79-demo-material.md) |
| Q35 | 2、4 | 拖动轴心到边界外再镜像、缩放，恢复默认后对齐，端口不变 | [09](./issues/09-body-transforms.md)、[16](./issues/16-pump-impeller.md)、[17](./issues/17-tower-pivots.md)、[18](./issues/18-valve-position.md)、[49](./issues/49-part-authoring.md)、[79](./issues/79-demo-material.md) |
| Q36 | 2、4 | 异形罐液体受裁剪，高光与刻度不被遮挡，局部层序不改全局层序 | [23](./issues/23-tank-progress.md)、[50](./issues/50-bitmap-layers.md)、[51](./issues/51-clip-editor.md)、[79](./issues/79-demo-material.md) |
| Q37 | 2 | 不同泵枚举可分别映射，运行与故障并存，实例可覆盖、禁用、添加和复位 | [16](./issues/16-pump-impeller.md)、[19](./issues/19-device-states.md)、[27](./issues/27-cabinet-signals.md)、[49](./issues/49-part-authoring.md)、[54](./issues/54-material-versions.md) |
| Q38 | 4 | 改一台泵的轴心不影响其余实例，新物料版本须主动升级，可回退 | [16](./issues/16-pump-impeller.md)、[17](./issues/17-tower-pivots.md)、[42](./issues/42-shared-templates.md)、[54](./issues/54-material-versions.md)、[55](./issues/55-project-package.md) |
| Q39 | 4 | 跨环境打开完整工程包，缺部件时保留配置并可重连，不包含凭证或实测记录 | [54](./issues/54-material-versions.md)、[55](./issues/55-project-package.md)、[79](./issues/79-demo-material.md) |
| Q40 | 4、5 | 多层 SVG、帧序列、精灵图和动图可静态化，可选扩展缺失时核心图纸可用 | [52](./issues/52-frame-assets.md)、[53](./issues/53-animated-images.md)、[65](./issues/65-rive-adapter.md)、[66](./issues/66-lottie-adapter.md)、[79](./issues/79-demo-material.md) |
| Q41 | 1–3 | 从右侧页、右键、数据项、图层与全局入口到达同一规则，旧管道不重复 | [04](./issues/04-first-rotation.md)、[05](./issues/05-draft-preview.md)、[14](./issues/14-legacy-entry.md)、[15](./issues/15-authoring-shortcuts.md)、[40](./issues/40-global-manager.md) |
| Q42 | 1–2 | 依次从预设、单效果和空白条件创建，检查推荐、搜索及目标筛选 | [15](./issues/15-authoring-shortcuts.md) |
| Q43 | 1–5 | 快捷、抽屉与独立工作区按复杂度展开，主画布仍能观察变更 | [05](./issues/05-draft-preview.md)、[15](./issues/15-authoring-shortcuts.md)、[32](./issues/32-condition-groups.md)、[39](./issues/39-rule-diagnostics.md)、[59](./issues/59-timeline.md) |
| Q44 | 1–4 | 拖动连续预览后只撤销一次，取消不写历史，离开脏草稿有提示 | [04](./issues/04-first-rotation.md)、[05](./issues/05-draft-preview.md)、[12](./issues/12-binding-lifecycle.md)、[15](./issues/15-authoring-shortcuts.md)、[49](./issues/49-part-authoring.md) |
| Q45 | 1–3 | 三模式分别验证默认播放、输入选择、试播范围、退出还原和写限制 | [05](./issues/05-draft-preview.md)、[13](./issues/13-viewer-controls.md)、[14](./issues/14-legacy-entry.md)、[28](./issues/28-industrial-demo.md)、[37](./issues/37-simulate-inputs.md)、[38](./issues/38-scenario-replay.md)、[47](./issues/47-host-integration.md)、[56](./issues/56-still-exports.md)、[59](./issues/59-timeline.md) |
| Q46 | 3 | 模拟多设备断线和恢复，拖回再播得到同样结果，生产通道未被修改 | [37](./issues/37-simulate-inputs.md)、[38](./issues/38-scenario-replay.md)、[72](./issues/72-agent-scenarios.md) |
| Q47 | 3 | 验证缺转速和低优先级两种未生效原因均能定位配置 | [39](./issues/39-rule-diagnostics.md)、[44](./issues/44-publish-checks.md)、[47](./issues/47-host-integration.md)、[69](./issues/69-agent-inspect.md)、[80](./issues/80-fault-lab.md) |
| Q48 | 3 | 按字段反查所有规则，筛出异常、定位画布、批量禁用后可撤销 | [40](./issues/40-global-manager.md)、[42](./issues/42-shared-templates.md)、[58](./issues/58-sequence-waits.md)、[69](./issues/69-agent-inspect.md) |
| Q49 | 3 | 四台泵预检出两台兼容、一台缺字段、一台缺部件，默认只追加已选兼容项 | [41](./issues/41-copy-rules.md)、[42](./issues/42-shared-templates.md)、[71](./issues/71-agent-batch.md)、[80](./issues/80-fault-lab.md) |
| Q50 | 1、3–5 | 草稿可存待修复引用，交付检查能定位错误，宿主不能放开不安全资源 | [44](./issues/44-publish-checks.md)、[47](./issues/47-host-integration.md)、[54](./issues/54-material-versions.md)、[58](./issues/58-sequence-waits.md)、[73](./issues/73-agent-audit.md) |
| Q51 | 5 | 时间轴多轨拖动、裁剪、独播、静音、嵌套、曲线、吸附、区间回放和撤销可复现 | [59](./issues/59-timeline.md)、[60](./issues/60-keyframes.md)、[61](./issues/61-nested-sequences.md)、[67](./issues/67-frame-export.md)、[72](./issues/72-agent-scenarios.md)、[78](./issues/78-demo-process.md) |
| Q52 | 1–6 | 中英文及窄屏下双壳键盘完成首配，折叠高级项仍能看见摘要 | [05](./issues/05-draft-preview.md)、[15](./issues/15-authoring-shortcuts.md)、[40](./issues/40-global-manager.md)、[59](./issues/59-timeline.md)、[77](./issues/77-demo-basics.md)、[83](./issues/83-release-roundtrip.md) |
| Q53 | 1 | 无 DOM 环境可用核心命令创建、校验、修改、求值，双壳读到相同结果 | [02](./issues/02-scoped-readings.md)、[03](./issues/03-pipe-clock.md)、[04](./issues/04-first-rotation.md)、[47](./issues/47-host-integration.md) |
| Q54 | 1、5 | 更换插值实现时文档可重开，核心业务条件不依赖动画库对象 | [03](./issues/03-pipe-clock.md)、[04](./issues/04-first-rotation.md)、[46](./issues/46-trusted-extensions.md)、[65](./issues/65-rive-adapter.md)、[66](./issues/66-lottie-adapter.md) |
| Q55 | 1–6 | 对五档规模出具设备、帧间隔、延迟和长稳报告，不能以平均帧率代替 | [45](./issues/45-quality-sdk.md)、[73](./issues/73-agent-audit.md)、[81](./issues/81-scale-benchmark.md)、[82](./issues/82-soak-recovery.md) |
| Q56 | 1–6 | 手动与自动降级下先减装饰，状态与质量不消失，空闲无活动动画帧 | [13](./issues/13-viewer-controls.md)、[22](./issues/22-flow-styles.md)、[45](./issues/45-quality-sdk.md)、[52](./issues/52-frame-assets.md)、[64](./issues/64-process-trace.md)、[81](./issues/81-scale-benchmark.md)、[82](./issues/82-soak-recovery.md) |
| Q57 | 1、3 | 低频数据连续播放，高频更新不产生额外轮询，时间到期和事件不漏 | [02](./issues/02-scoped-readings.md)、[03](./issues/03-pipe-clock.md)、[06](./issues/06-feedback-rule.md)、[13](./issues/13-viewer-controls.md)、[29](./issues/29-independent-inputs.md)、[30](./issues/30-source-quality.md)、[34](./issues/34-temporal-triggers.md)、[45](./issues/45-quality-sdk.md)、[81](./issues/81-scale-benchmark.md)、[82](./issues/82-soak-recovery.md) |
| Q58 | 1 | v1–v5 样本迁移到 v6 后往返，未知版本拒绝，无历史视觉规则复活 | [01](./issues/01-v6-roundtrip.md)、[55](./issues/55-project-package.md)、[83](./issues/83-release-roundtrip.md) |
| Q59 | 1–2 | 旧管道正反重叠、零速、无绑定和负速度保持原语义，新有符号流量正确反向 | [03](./issues/03-pipe-clock.md)、[14](./issues/14-legacy-entry.md)、[20](./issues/20-signed-flow.md)、[21](./issues/21-route-flow.md)、[22](./issues/22-flow-styles.md)、[28](./issues/28-industrial-demo.md)、[75](./issues/75-demo-water.md) |
| Q60 | 1、3 | 宿主控播、推数、校验、事件及诊断可用，预览与展示写入被拒绝 | [13](./issues/13-viewer-controls.md)、[30](./issues/30-source-quality.md)、[36](./issues/36-event-controls.md)、[39](./issues/39-rule-diagnostics.md)、[44](./issues/44-publish-checks.md)、[45](./issues/45-quality-sdk.md)、[46](./issues/46-trusted-extensions.md)、[47](./issues/47-host-integration.md) |
| Q61 | 3–5 | 可信扩展可注册、暂停、销毁。缺少扩展保留参数且不执行陌生代码 | [46](./issues/46-trusted-extensions.md)、[47](./issues/47-host-integration.md)、[65](./issues/65-rive-adapter.md)、[66](./issues/66-lottie-adapter.md) |
| Q62 | 1–6 | 不安全 SVG、超预算工程包、事件风暴和非法运算均安全停止并指出位置 | [25](./issues/25-emphasis.md)、[33](./issues/33-safe-calculations.md)、[36](./issues/36-event-controls.md)、[44](./issues/44-publish-checks.md)、[46](./issues/46-trusted-extensions.md)、[48](./issues/48-svg-import.md)、[51](./issues/51-clip-editor.md)、[52](./issues/52-frame-assets.md)、[53](./issues/53-animated-images.md)、[55](./issues/55-project-package.md)、[65](./issues/65-rive-adapter.md)、[66](./issues/66-lottie-adapter.md)、[68](./issues/68-video-export.md)、[73](./issues/73-agent-audit.md)、[82](./issues/82-soak-recovery.md) |
| Q63 | 1、4、5 | 区别设计图、当前帧和模拟帧，验证透明输出、取消导出、敏感信息提示 | [14](./issues/14-legacy-entry.md)、[55](./issues/55-project-package.md)、[56](./issues/56-still-exports.md)、[67](./issues/67-frame-export.md)、[68](./issues/68-video-export.md)、[83](./issues/83-release-roundtrip.md) |
| Q64 | 6 | Agent 批量配置先核对目标，越权不可执行，确认后有回执、结果和撤销 | [69](./issues/69-agent-inspect.md)、[70](./issues/70-agent-edit.md)、[71](./issues/71-agent-batch.md)、[72](./issues/72-agent-scenarios.md)、[73](./issues/73-agent-audit.md) |
| Q65 | 1–6 | 固定时钟重放、视觉回归、双实例及长稳用例可复核 | [01](./issues/01-v6-roundtrip.md)、[03](./issues/03-pipe-clock.md)、[28](./issues/28-industrial-demo.md)、[38](./issues/38-scenario-replay.md)、[56](./issues/56-still-exports.md)、[67](./issues/67-frame-export.md)、[74](./issues/74-demo-air.md)、[75](./issues/75-demo-water.md)、[76](./issues/76-demo-power.md)、[78](./issues/78-demo-process.md)、[80](./issues/80-fault-lab.md)、[81](./issues/81-scale-benchmark.md)、[82](./issues/82-soak-recovery.md)、[83](./issues/83-release-roundtrip.md) |
| Q66 | 1、3 | 换绑兼容字段，保留不兼容配置，独立来源不变，连接引用受保护 | [12](./issues/12-binding-lifecycle.md)、[29](./issues/29-independent-inputs.md)、[41](./issues/41-copy-rules.md)、[71](./issues/71-agent-batch.md) |
| Q67 | 1、5 | 删除编排中间目标后不自动跳步，重定向与撤销均能恢复关系 | [12](./issues/12-binding-lifecycle.md)、[43](./issues/43-copy-relationships.md)、[57](./issues/57-sequence-steps.md)、[61](./issues/61-nested-sequences.md) |
| Q68 | 1、3–5 | 整组复制后内部联动指向新对象，外部引用提示，跨图缺失可修复 | [12](./issues/12-binding-lifecycle.md)、[42](./issues/42-shared-templates.md)、[43](./issues/43-copy-relationships.md)、[55](./issues/55-project-package.md)、[57](./issues/57-sequence-steps.md) |
| Q69 | 1、3 | 同名设备读数不同，完整来源隔离，空值不被旧缓存覆写，权威源可指定 | [02](./issues/02-scoped-readings.md)、[29](./issues/29-independent-inputs.md)、[30](./issues/30-source-quality.md)、[47](./issues/47-host-integration.md)、[80](./issues/80-fault-lab.md) |
| Q70 | 1、3、5 | 四种用途均验证真实与示意标记，生产断线不得自动进入模拟 | [04](./issues/04-first-rotation.md)、[06](./issues/06-feedback-rule.md)、[13](./issues/13-viewer-controls.md)、[31](./issues/31-fallback-policy.md)、[37](./issues/37-simulate-inputs.md)、[62](./issues/62-scene-entrance.md)、[63](./issues/63-path-travel.md)、[78](./issues/78-demo-process.md) |
| Q71 | 2 | 逐个核对 14 种内置设备及管道适配，静态老图可继续使用 | [16](./issues/16-pump-impeller.md)、[17](./issues/17-tower-pivots.md)、[18](./issues/18-valve-position.md)、[19](./issues/19-device-states.md)、[20](./issues/20-signed-flow.md)、[23](./issues/23-tank-progress.md)、[24](./issues/24-meters.md)、[26](./issues/26-mechanical-motion.md)、[27](./issues/27-cabinet-signals.md)、[28](./issues/28-industrial-demo.md)、[74](./issues/74-demo-air.md)、[75](./issues/75-demo-water.md)、[76](./issues/76-demo-power.md)、[83](./issues/83-release-roundtrip.md) |
| Q72 | 1–6 | 九类示例在双壳共用文档，均能切换工况、编辑、导出和重新导入 | [28](./issues/28-industrial-demo.md)、[74](./issues/74-demo-air.md)、[75](./issues/75-demo-water.md)、[76](./issues/76-demo-power.md)、[77](./issues/77-demo-basics.md)、[78](./issues/78-demo-process.md)、[79](./issues/79-demo-material.md)、[80](./issues/80-fault-lab.md)、[81](./issues/81-scale-benchmark.md)、[83](./issues/83-release-roundtrip.md) |
| Q73 | 1–6 | 逐项检查编辑器、SDK 和 Agent 均不承担范围外的控制、仿真或告警职责 | [44](./issues/44-publish-checks.md)、[46](./issues/46-trusted-extensions.md)、[69](./issues/69-agent-inspect.md)、[70](./issues/70-agent-edit.md)、[83](./issues/83-release-roundtrip.md) |
| Q74 | 1–6 | 六个阶段分别对照前置依赖和通过条件，安全、兼容与双壳验证不后移 | [44](./issues/44-publish-checks.md)、[83](./issues/83-release-roundtrip.md) |
| Q75 | 文档 | 核对产品范围、设计、验收和 75 项追踪记录，区分目标与现状 | [83](./issues/83-release-roundtrip.md) |

## 规格依据

[产品规格](./spec.md) · [功能矩阵](./effects.md) · [核心设计](./design.md) · [原始验收表](./acceptance.md) · [访谈记录](./discussion.md)
