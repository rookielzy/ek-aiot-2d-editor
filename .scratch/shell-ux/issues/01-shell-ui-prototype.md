# 验证双壳层体验原型

Type: prototype
Status: resolved

原型问题：参考图的布局与视觉是否适合现有组态任务，以及应选择或组合 A/B/C 哪些部分。

## Answer

用户已明确选择“采用方案A”。正式改造采用窄图标导航、左侧资源区、中央画布、右侧常驻属性区、顶部主工具栏和画布浮动工具；数据源从右侧抽屉打开。此前已确认的双框架、主题、扩展点与发布样式方向继续适用。

原始设计证据保存在分支 `codex/prototype-shell-ux`，提交 `194a512`；该分支的
`.scratch/shell-ux/prototype.md` 包含运行方式、截图与验证记录。工作目录为
`/home/slimj/.codex/worktrees/shell-ux-prototype/ek-aiot-2d-editor`。

- [Vue 预览](http://localhost:5185/?prototype=shell-ux&variant=A)
- [React 预览](http://localhost:5186/?prototype=shell-ux&variant=A)
- [已确认设计方向](../grilling.md)

技术核验已通过，布局选型已完成。原型包含内存演示数据和 SVG 画布，未接入真实后端、
Agent 或正式文档修改。后续规格与实现任务应引用此分支，正式实现不直接推广临时代码。

## Comments

2026-10-04：按用户选择锁定 A，后续实施依据为 [正式规格](../spec.md)。本事项解决原型选型问题，正式壳层迁移另行实施。
