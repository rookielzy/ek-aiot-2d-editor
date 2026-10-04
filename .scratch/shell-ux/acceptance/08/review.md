# 08 双轴审查

基准：`fabc8825eb34919a78ab8d85a22f5d8a5b5b8093`（本票实施前 HEAD）。审查待提交工作树中的本票代码、测试和浏览器验收脚本；排除用户已有的 CONTEXT、其他规格和 ADR 改动。按 code-review 技能并行派发两个独立的只读子代理。

## Standards

子代理报告 1 项疑问：Vue 公开壳层测试解构测试夹具的 `state` 并设置 `state.mode = EditorMode.PREVIEW`，可能违反“测试不依赖组件内部状态”；建议使用公开 props 重渲染。其余未发现有证据的标准违反或值得报告的气味。草稿提交重新解析当前 binding，颜色监听覆盖 input/change/blur/keyup/pointercancel/lostpointercapture，并在 ref 更换及销毁时解除。

主代理复核：不构成违反。`mountDatasetShell` 的 `state` 是测试宿主自行创建的响应式 props，渲染函数通过 `h(EditorShell, { storeId: store.$id, ...state })` 传入公开组件；没有读取组件内部状态或实例。改变它就是公开 props 的重渲染，既有测试也使用这一边界。保留测试。

## Spec

0 项。设备约束、全部字段、命令/草稿语义、宿主 bindingValues、双端公开壳层与浏览器验收均有对应实现。Vue 字段/校验映射完整，提交时读取当前测点；React 沿用等价逻辑。未绑定和只读状态一致禁用新增、编辑与删除。宿主验收入口提供全量替换 bindingValues、选择及换文档，浏览器检查解绑、设备切换、文档切换与当前宿主新值。未见越界或新增绑定协议。

Standards：1 项疑问，经原文复核排除，剩余 0 项；Spec：0 项。
