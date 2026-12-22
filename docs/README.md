# ek-aiot-2d-editor 文档

> 2D 编辑器能力栈：`@ek-aiot/2d-editor`（Vue 壳层）+ `@ek-aiot/2d-editor-react`（React 壳层）+ `@ek-aiot/2d-editor-core`（框架无关引擎层）+ `@ek-aiot/2d-editor-pdf`（可选 PDF 画布底图渲染包）。

## 体验 Schema v6 数据绑定

分别运行 `pnpm dev:data-source-server` 和 `pnpm dev`（Vue）或 `pnpm dev:react`（React）。选中循环泵，勾选压力并拖动文字。在 Playground 控制中切换到 `display`，查看读数与管道动画。两端使用同一份 [本地样例](../apps/shared/sampleDocument.ts)。

升级前请阅读 [ADR-0078](./adr/0078-schema-v5-unified-data-binding-and-visual-rules-removal.md)、[迁移规则](./schema.md#schema-版本) 和 [设备接口](./data-protocol.md)。

## 导航

- 项目结构：`./project-structure.md`
- 技术架构：`./architecture.md`
- 对话式 AI Agent 架构介绍：`./agent-architecture.md`
- 对话式 Agent 完整设计：`./agent-design.md`
- 数据 Schema：`./schema.md`
- 数据源与标准 IoT 设备接口协议：`./data-protocol.md`
- 集成指南（Vue full shell / `@ek-aiot/2d-editor`）：`./integration.md`
- 集成指南（React full shell + core-only advanced / `@ek-aiot/2d-editor-react`）：`./integration-react.md`
- 画布底图接入（PDF 平面图 / `@ek-aiot/2d-editor-pdf`）：
  - Vue 接入与宿主资源扩展：`./integration.md#画布底图接入`
  - React / core 接入：`./integration-react.md#画布底图接入pdf-平面图`
  - Schema v6 与 `CanvasUnderlay` 字段：`./schema.md#画布底图canvasunderlay`
  - 常见问题（worker、CORS、文档体积）：`./faq.md`
- [嵌入宿主动效控制示例](./motion-host.md)
- 交互与快捷键：`./interactions.md`
- FAQ：`./faq.md`
- 维护指南（可选）：`./contributing.md`
- 设计决策（可选）：`./decisions.md`

## 快速开始（本仓库）

```bash
nvm use
corepack enable
pnpm i
pnpm dev
```

本地 playground 与参考服务分工：

- `pnpm dev`：启动 Vue playground（`apps/playground`），验证 `@ek-aiot/2d-editor`
- `pnpm dev:react`：启动 React playground（`apps/react-playground`），验证 `@ek-aiot/2d-editor-react`
- `pnpm dev:data-source-server`：启动标准 IoT HTTP JSON 本地模拟服务（`scripts/local-data-source-server.mjs`，默认 `http://127.0.0.1:4310`）

如遇 `Ignored build scripts: esbuild`：

```bash
pnpm approve-builds
```

质量检查：

```bash
pnpm lint
pnpm format:check
pnpm typecheck
```

## 能力概览（当前实现）

- 画布：自适应/固定尺寸、背景色、可选 PDF 平面图画布底图（随缩放 0.1–5× 高清重渲染、不干扰设备交互、含底图 PNG 导出）、网格、缩放（wheel）、视角按钮（放大/缩小/重置/适配）、漫游（Space 或右键拖拽）
- 节点：物料拖拽入画、单选/多选/框选、拖拽移动、拖拽吸附与辅助线（默认关闭；网格/边缘/中心）、缩放/旋转（Transformer）、层级（zIndex）
- 管道：视觉 `pipe_path` 的正交/自由绘制、编辑、样式与流向动画；基于端口快照的工艺拓扑连接、自动路由、重连、途经点、显式三通与非连通交叉呈现
- 文本：单行/多行文本节点；双击编辑（overlay textarea）
- 业务：组件绑定设备后勾选测点，画布可拖动测点并预览读数。管道方向和速度分别选择数据项，展示时按连接隔离实时值。
- 数据：导入 v1–v6 JSON 并导出 v6、左侧数据源面板与标准 `deviceList` / `deviceRealtime` 接口测试配置、导出 PNG（倍率 x1/x2/x3，含高清重渲染底图）
- 效率：撤销/重做、复制/粘贴/删除（含绑定级联清理与剪贴板连接去重）、全局快捷键、方向键微移、视角辅助、拖拽吸附与辅助线
- 宿主集成（Vue）：`mode="edit|preview|display"`、`layout="full|canvas-only"`、`hotkeys`、`bindingValues`、`dataRequestExecutor`、`dataCredentials`、`dataAuthRevision`、`dataMaxResponseBytes`、`storeId`、`theme="light|dark|system"`、`locale="zh-CN|en-US"`、`messages`、`materials`、`materialMergeStrategy="append|replace"`、`underlayRenderer`、`uploadUnderlay`、`resolveUnderlaySrc`
- 宿主集成（React）：`ReactEditorShell` 支持 `mode`、`layout`、`hotkeys`、`bindingValues`、`dataRequestExecutor`、`dataCredentials`、`dataAuthRevision`、`dataMaxResponseBytes`、`shellRef`、`materials`、`materialMergeStrategy`、`controller`、`locale`、`messages`、`uiTheme`、`uiMessages`、`underlayRenderer`、`uploadUnderlay`、`resolveUnderlaySrc`
- 多实例：同一 Pinia 下可通过 `storeId` 隔离多个 `EditorShell` 状态
- Runtime 数据服务：Vue 与 React 壳层在 `display` 模式下均通过宿主注入的 `dataRequestExecutor` 驱动 `CoreDataService` 订阅已绑定连接的 `deviceRealtime`，并与宿主 `bindingValues` 叠加；core-only 宿主可直接组合 `createCoreDataService` 与 `projectDataSourceRuntimeValues`
- 对话式 Agent：Vue 与 React edit/full 壳层支持多会话、流式 reasoning、结构化画布工具、风险确认、断线恢复与宿主文档提交；详见 `./agent-architecture.md`

## 只读模式概览

- `edit`：完整编辑态；保留当前全部编辑能力（数据源不自动轮询，仅手动测试或按需读取）
- `preview`：只读预览；不写 store；保留 pan/zoom/export PNG；`full` 布局下右侧属性只读展示
- `display`：运行态只读；默认 `canvas-only`；不显示 selection UI；保留 pan/zoom/export PNG；通过已配置数据源的 `deviceRealtime` 及宿主 `bindingValues` 显示真实值

## 关键约束（必读）

- Pinia store / Controller state 只存可序列化 JSON；禁止存 Konva 实例（Konva 仅存在于 canvas engine）
- `mode/layout/hotkeys/bindingValues/dataRequestExecutor/dataCredentials/dataAuthRevision/dataMaxResponseBytes/storeId/theme/locale/messages/materials/materialMergeStrategy` 为宿主运行态输入；不进入 `EditorDocument`
- `EditorDocument.dataSources`（`connections` 与 `bindings`）是文档级数据源定义，会进入导出 JSON；明文密钥、测试参数覆盖值、实时遥测与 `bindingValues` 绝不进入文档；`@ek-aiot/2d-editor-core` 不内置 `fetch`
- `materials` 输入本身是 runtime-only；解析结果会同步到 `store.materials` 作为运行期工作副本
- 两套完整壳层均需引入各自包的 `style.css`；无需宿主 Tailwind 或源码扫描（见 `./integration.md` 与 `./integration-react.md`）
- `@ek-aiot/2d-editor`：ESM only；`vue/pinia/konva` 为 peerDependencies
- `@ek-aiot/2d-editor-react`：ESM only；`react/react-dom/konva` 为 peerDependencies；不依赖 Vue/Pinia/Vue shell
- `@ek-aiot/2d-editor-core`：ESM only；`konva` 为 peerDependency；不包含 Vue/Pinia/UI 壳层，也不依赖 `pdfjs-dist`
- `@ek-aiot/2d-editor-pdf`：ESM only；可选 PDF 画布底图渲染包，依赖 `pdfjs-dist`，由宿主显式传入 `workerSrc` 创建适配器
- 端口以 `NodeInstance.connectionPorts` 快照为权威；视觉管道与拓扑连接独立；当前仅允许创建 `process-piping`
- 内置可连接物料当前包括主机和水泵：主机分别提供冷冻水、冷却水两组 `water` 入口/出口，水泵提供吸入口/排出口；其他内置物料暂不声明连接端口

## 需求来源

- 当前 PRD：`../prd/PRDV5.0.md`
