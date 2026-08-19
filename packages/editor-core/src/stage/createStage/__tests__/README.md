# `createStage` 交互协议测试

本目录围绕跨子系统 preview/commit/restore/discard 协议组织测试：

- `input-preview-protocol.test.ts`：拖拽阈值、Escape、pointercancel、window blur、异常与 stage 活跃守卫。
- `modeTool-preview-lifecycle.test.ts`：模式/工具切换、同步回声和 preview 恢复。
- `nodeRefresh-preview-conflict.test.ts`：外部快照与空间/文字 preview 冲突、destroy 后 no-op。
- `pipeDraft-terminal.test.ts`：管线完成清理顺序、有限点校验、回调异常和工具失效。
- `topologyConnection-input-protocol.test.ts`：拓扑端口命中、候选状态、稳定 ID 提交载荷、取消与异常清理。
- `pipeEdit-preview-protocol.test.ts`：顶点编辑 baseline、changed/no-op、restore 和过期状态丢弃。
- `selection-preview-lifecycle.test.ts`：选择去重、重排 no-op、旧目标取消和宿主同步回声。
- `viewTransform-preview-lifecycle.test.ts`：wheel/blur 前的预览恢复与文字编辑边界。

新增交互路径时应明确其 terminal event、权威 baseline、宿主回声以及 destroy 后行为，并在这里补充
跨模块测试，而不是只测试单个 helper。
