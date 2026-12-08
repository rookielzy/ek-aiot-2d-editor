# ek-aiot-2d-editor 文档

> 2D 编辑器能力栈：`@ek-aiot/2d-editor`（Vue 壳层）+ `@ek-aiot/2d-editor-react`（React 壳层）+ `@ek-aiot/2d-editor-core`（框架无关引擎层）+ `@ek-aiot/2d-editor-pdf`（可选 PDF 画布底图渲染包）。

## 导航

- 项目结构：`./project-structure.md`
- 技术架构：`./architecture.md`
- 对话式 AI Agent 架构介绍：`./agent-architecture.md`
- 对话式 Agent 完整设计：`./agent-design.md`
- 数据 Schema：`./schema.md`
- Runtime 数据协议：`./data-protocol.md`
- 集成指南（Vue full shell / `@ek-aiot/2d-editor`）：`./integration.md`
- 集成指南（React full shell + core-only advanced / `@ek-aiot/2d-editor-react`）：`./integration-react.md`
- 画布底图接入（PDF 平面图 / `@ek-aiot/2d-editor-pdf`）：
  - Vue 接入与宿主资源扩展：`./integration.md#画布底图接入`
  - React / core 接入：`./integration-react.md#画布底图接入pdf-平面图`
  - Schema v3 与 `CanvasUnderlay` 字段：`./schema.md#画布底图canvasunderlay`
  - 常见问题（worker、CORS、文档体积）：`./faq.md`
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

本地 playground 分工：

- `pnpm dev`：启动 Vue playground（`apps/playground`），验证 `@ek-aiot/2d-editor`
- `pnpm dev:react`：启动 React playground（`apps/react-playground`），验证 `@ek-aiot/2d-editor-react`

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
- 业务：设备绑定（deviceId/deviceName）、动态测点挂载（相对坐标随动、样式与格式规则）、`display + bindingValues` 运行时值渲染、节点颜色规则（fill/stroke；display）、节点弱化规则（opacity/visible；display）、节点告警闪烁（blink；display）
- 数据：导入 v1/v2/v3 JSON 并导出 canonical v3、HTTP 数据源配置与测试预览、导出 PNG（倍率 x1/x2/x3，含高清重渲染底图）
- 效率：撤销/重做、复制/粘贴/删除、全局快捷键、方向键微移、视角辅助、拖拽吸附与辅助线
- 宿主集成（Vue）：`mode="edit|preview|display"`、`layout="full|canvas-only"`、`hotkeys`、`bindingValues`、`runtimeDatasetVariables`、`storeId`、`theme="light|dark|system"`、`locale="zh-CN|en-US"`、`messages`、`materials`、`materialMergeStrategy="append|replace"`、`underlayRenderer`、`uploadUnderlay`、`resolveUnderlaySrc`
- 宿主集成（React）：`ReactEditorShell` 支持 `mode`、`layout`、`hotkeys`、`bindingValues`、`materials`、`materialMergeStrategy`、`controller`、`messages`、`uiTheme`、`uiMessages`、`underlayRenderer`、`uploadUnderlay`、`resolveUnderlaySrc`
- 多实例：同一 Pinia 下可通过 `storeId` 隔离多个 `EditorShell` 状态
- Runtime helper：Vue display 会自动轮询文档内 enabled HTTP datasets；React/core 可由宿主创建 HTTP dataset connector，输出合并后的 `bindingValues`
- 对话式 Agent：Vue edit/full 壳层支持多会话、流式 reasoning、结构化画布工具、风险确认、断线恢复与宿主文档提交；详见 `./agent-architecture.md`

## 只读模式概览

- `edit`：完整编辑态；保留当前全部编辑能力
- `preview`：只读预览；不写 store；保留 pan/zoom/export PNG；`full` 布局下右侧属性只读展示
- `display`：运行态只读；默认 `canvas-only`；不显示 selection UI；保留 pan/zoom/export PNG；可通过 `bindingValues` 或 HTTP datasets 显示真实值

## 关键约束（必读）

- Pinia store 只存可序列化 JSON；禁止存 Konva 实例（Konva 仅存在于 canvas engine）
- `mode/layout/hotkeys/bindingValues/runtimeDatasetVariables/storeId/theme/locale/messages/materials/materialMergeStrategy` 为宿主运行态输入；不进入 `EditorDocument`
- `runtimeDatasets` 是文档级数据源定义，会进入 `EditorDocument`；真实 token/tenant 等变量值、测试结果和 `bindingValues` 不进入导出 JSON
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
