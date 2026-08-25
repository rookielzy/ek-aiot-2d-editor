# 09 — 验收 Vue/React 完整端口编辑工作流

**What to build:** 使用一组共享的用户场景验收 Vue 与 React 的完整实例连接端口编辑能力，确保 core、stage、属性区、拓扑、持久化和只读行为组成可交付工作流，并补齐 playground 冒烟与公共集成文档。

**Blocked by:** 07 — 保持端口跨复制、重载与 Agent 观察；08 — 完成编辑模式生命周期与失败恢复

**Status:** resolved

- [x] 共享验收场景从无端口矩形开始，在 Vue 和 React 中进入模式、放置端口草稿、补全角色和介质、确认后创建第一条拓扑连接。
- [x] 同一场景修改名称与描述、精确位置和方向，验证每个用户动作只有一条历史，并通过 undo/redo 恢复端口与路线的完整状态。
- [x] 场景包含已连接端口的合法重路由与无解预览恢复，证明两个壳层得到相同 canonical 文档和结构化失败结果。
- [x] 场景显式断开后删除端口、删除最后端口使对象失去可连接性，并验证物料目录刷新和文档重载不会恢复已删除端口。
- [x] 场景复制包含自定义端口的已选子图并验证 endpoint 复合身份、内部拓扑和未选中外部对象隔离。
- [x] 场景覆盖宿主自定义介质目录、默认目录、历史缺失值、旧重名端口修复以及 display/read-only 下无写入口。
- [x] Vue 与 React 公共包导出同一 core 命令、stage intent 和目录契约，两个实现都没有导入另一框架或复制领域校验。
- [x] Agent 观察能读取最终自定义端口，Agent 工具目录和版本保持没有端口写工具。
- [x] Playground 冒烟覆盖新增、选择、编辑、连接、已连接拖动、删除、复制、撤销/重做和视觉状态；没有为本功能单独引入新的浏览器 E2E 框架。
- [x] 自动验证通过仓库既有格式、类型、lint 和相关测试命令；测试主要经过 HeadlessEditor、公开 createStage 和两个壳层接口，不为内部实现新增浅接缝。
- [x] 面向宿主的 schema、集成、交互和公共接口文档与规格、ADR-0067 和实际行为一致，并明确实例级定制不是物料端口创作应用。

## Answer

Vue、React 与 core 已完成同一实例端口编辑工作流。新增 HeadlessEditor acceptance 把首端口、
拓扑、独立历史、原子重路由、无解零副作用、断开删除、子图复制、目录刷新和 codec 重载串成
一个 canonical 场景；两个壳层的公开导出测试锁定同源命令、stage intent 与目录契约。

两个 playground 均注入 `water/steam` 宿主目录并记录完整人工冒烟路径；交互、React 集成和
schema 文档已与 ADR-0067 对齐。Agent 继续只观察自定义端口，v3 目录没有端口写工具。

自动验收遵循父规格约定的三层公开接缝，而不在壳层重复领域规则：

- `instance-port-workflow.acceptance.test.ts` 经过 HeadlessEditor 串联 canonical 文档、历史、
  重路由失败、复制、删除、目录刷新和重载；既有 `connection-port-labels.test.ts` 保留默认/
  宿主目录、历史缺失值和旧重名修复的细分覆盖。
- 既有 real-Konva `createStage` 端口测试验收放置、拖动、视觉状态、合法/无解预览和恢复。
- Vue `connection-ports-panel.test.ts` 与 React `panels-behavior.test.tsx` 验收相同属性区场景；
  readonly/stage bridge 与 Agent observation 继续由各自既有公开接口测试负责。壳层按父规格
  不重复 HeadlessEditor 已拥有的 routing、history、copy 或 codec 断言。
