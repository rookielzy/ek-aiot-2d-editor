# 集成指南（在你的项目里使用编辑器）

## 1. 你会得到什么

- 一个 Vue 组件：`EditorShell`
- 一套可序列化的数据结构：`EditorDocument`（JSON 可导入导出）
- 一组运行态输入：`mode / layout / hotkeys / bindingValues / dataRequestExecutor / dataCredentials / dataAuthRevision / dataMaxResponseBytes / storeId / theme / locale / messages / materials / materialMergeStrategy / bindingCatalog / connectionPortCatalog / underlayRenderer / uploadUnderlay / resolveUnderlaySrc / agent`
- 一个默认 Pinia store：`useEditorStore()`（默认 id = `editor`）
- 一个 store factory：`createEditorStore(storeId)`（多实例隔离）

对外导出见：`packages/editor/src/index.ts`

> React 场景请使用 `@ek-aiot/2d-editor-core`，并参考 `./integration-react.md`。

## 2. 环境与依赖

### 2.1 ESM only

`@ek-aiot/2d-editor` 为 ESM only（`packages/editor/package.json#type = "module"`）。

### 2.2 peerDependencies（必须由使用方安装）

以当前 `packages/editor/package.json#peerDependencies` 为准：

- `vue`（`^3.5.25`）
- `pinia`（`^3.0.4`）
- `konva`（`^10.2.0`）

## 3. 最短可跑示例

### 3.1 注入 Pinia

```ts
import { createPinia } from "pinia";
import { createApp } from "vue";

import App from "./App.vue";

createApp(App).use(createPinia()).mount("#app");
```

### 3.2 使用 `EditorShell`

外层容器需要明确宽高（否则画布尺寸为 0）。

```vue
<template>
  <div class="h-screen w-screen">
    <EditorShell />
  </div>
</template>

<script setup lang="ts">
import { EditorShell } from "@ek-aiot/2d-editor";
</script>
```

## 4. `EditorShell` props

### 4.1 `mode`

- `edit`：默认；完整编辑态
- `preview`：只读预览；不写 store；保留 pan/zoom/export PNG
- `display`：运行态只读；默认 `canvas-only`；不显示 selection UI；保留 pan/zoom/export PNG

补充口径：

- `preview`：静态只读；不消费 `bindingValues` 的真实值；不播放 runtime 动画
- `display`：运行态只读；消费 `bindingValues`；播放 runtime 动画（如管道流向、节点 blink）

### 4.2 `layout`

- `full`：顶部工具栏 + 左物料 + 中央画布 + 右侧面板
- `canvas-only`：仅保留顶部工具栏与中央画布

说明：

- 默认：`edit -> full`
- 默认：`display -> canvas-only`
- 你也可以显式传 `layout="full"` 覆盖 display 默认值

### 4.3 `hotkeys`

- 默认：`true`
- 仅对 `edit` 生效
- `preview/display` 下不会触发写型全局快捷键

### 4.4 `bindingValues`

- 类型：`Record<string, string | number | boolean | null>`
- key：`deviceId:propertyId`
- 仅 `display` 消费真实值
- `edit/preview` 仍显示预览文本 `--`
- PNG 导出：导出当前帧（当前时刻画面）；不包含 selection/guide/transformer/vertex handles；不做 gif/video
- 规则绑定（runtime）：全局只使用 `bindingValues`；key 统一 `deviceId:propertyId`
  - 节点（测点文本 / 颜色规则 / 弱化规则 / blink）：`deviceId` 来自设备绑定；规则仅配置 `propertyId`
  - 管道（流向/速度）：`flowBindingKey/flowSpeedBindingKey` 直接查询 `bindingValues`（手填完整 key；仅 trim；不做结构化校验）
- 除了驱动测点文本，也可驱动管道方向控制（需 pipe 配置 `flowBindingKey/flowActiveValues/flowReverseValues`）
- 也可驱动管道速度映射（需 pipe 配置 `flowSpeedMode/flowSpeed/flowSpeedBindingKey`；value 模式要求 value 为 finite number；单位 px/s）
- 也可驱动节点颜色规则（需 node 配置 `runtimeStyle.visualRules`；仅 `display` 生效；key 同样是 `deviceId:propertyId`）
- 也可驱动节点弱化规则（需 node 配置 `runtimeStyle.visualRules`；target=`opacity/visible`；仅 `display` 生效；key 同样是 `deviceId:propertyId`）
- 也可驱动节点告警闪烁（需 node 配置 `runtimeStyle.visualRules`；target=`blink`；value=dimFactor；仅 `display` 生效；key 同样是 `deviceId:propertyId`）
- `bindingValues` 属于宿主运行态输入；不进 store，不进 `EditorDocument`
- 标准 HTTP JSON IoT 数据源架构、宿主执行器契约与 wire contract，见 `./data-protocol.md`
- 若当前文档已配置 `EditorDocument.dataSources` 并将节点绑定至数据源连接，且宿主传入了 `dataRequestExecutor`，`EditorShell mode="display"` 会自动订阅已绑定连接的 `deviceRealtime`，并与外部 `bindingValues` 叠加（同节点同测点实时接口值优先；多连接同 `deviceId` 自动按节点隔离）

#### 4.4.1 使用文档内数据源与宿主请求执行器（Schema v4）

编辑态通过左侧图标栏或顶部工具栏的“数据源”入口打开左侧数据源面板，将连接与标准 `deviceList` / `deviceRealtime` 接口保存到 `EditorDocument.dataSources.connections`，并在节点右侧“设备绑定”中将节点绑定保存到 `EditorDocument.dataSources.bindings`。

`@ek-aiot/2d-editor-core` 与文档不内置 `fetch`、不保存明文密钥（ADR-0077）。宿主向 `EditorShell` 注入：

- `dataRequestExecutor`：接收 `DataRequestDescriptor`，在克隆的请求头中按 `credentialRef` 注入认证密钥，执行真实 HTTP 请求并返回 `DataResponseDescriptor`
- `dataCredentials`：宿主可用凭证描述符列表（`{ ref, label, available }`）
- `dataAuthRevision`：宿主令牌刷新后递增/变更，触发已暂停的 401/403 实时通道恢复
- `dataMaxResponseBytes`：单次响应最大字节数（默认 `1_048_576`）

```vue
<script setup lang="ts">
import { ref } from "vue";
import {
  EditorShell,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
} from "@ek-aiot/2d-editor";

const authRevision = ref(0);
const dataCredentials: readonly DataCredentialDescriptor[] = [
  { ref: "plant-bearer", label: "Plant IoT Bearer", available: true },
];

const dataRequestExecutor: DataRequestExecutor = async (request) => {
  const headers: Record<string, string> = { ...request.headers };
  if (request.auth.kind === "bearer" && request.auth.credentialRef === "plant-bearer") {
    const token = window.sessionStorage.getItem("plantBearerToken");
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const body = request.body !== null ? JSON.stringify(request.body) : undefined;
  if (body && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(request.url, {
    method: request.method,
    headers,
    body,
    signal: request.signal,
  });
  const responseHeaders: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    responseHeaders[name] = value;
  });
  return {
    status: response.status,
    body: await response.text(),
    contentType: response.headers.get("content-type"),
    headers: responseHeaders,
  };
};
</script>

<template>
  <EditorShell
    mode="display"
    :data-request-executor="dataRequestExecutor"
    :data-credentials="dataCredentials"
    :data-auth-revision="authRevision"
  />
</template>
```

也可以继续显式传 `bindingValues`，它会作为宿主基础叠加值；数据源 `deviceRealtime` 返回同测点时覆盖该测点，宿主独有键保留不变。

说明：

- 明文密钥仅保存在宿主侧，通过 `credentialRef` 在执行器中注入；不要写入公共请求头或 `EditorDocument`
- `edit` / `preview` 模式零后台轮询；测试器“运行请求”的参数覆盖值仅存于当前会话，不写入文档
- 仅 `GET` 接口在 `display` 模式自动按 5 秒完成间隔轮询；只读 `POST`（需显式确认 `readOnly: true`）仅在手动测试、按需读取或显式刷新时执行
- 壳层扩展上下文 `EditorShellContext.dataService` 与组件实例 `defineExpose({ dataService })` 均提供只读遥测查询与订阅（`getNodeDeviceRealtime`、`subscribeNodeDeviceRealtime` 等），供宿主自定义弹窗/告警复用
- React 与 core-only 场景见 `./integration-react.md`

### 4.5 `storeId`

- 类型：`string | null | undefined`
- 默认：`null`（内部回退到默认 store id `editor`）
- 用途：决定当前 `EditorShell` 绑定哪一个 editor store instance
- 适用场景：同一 Vue app + 同一 Pinia 下挂多个编辑器实例

说明：

- `storeId` 只影响 store scope，不影响导出 JSON 内容
- `storeId` 应视为实例 identity；初始化后建议保持稳定
- 若要切换到另一个 `storeId`，建议通过 `:key` remount `EditorShell`

### 4.6 `theme`

- 类型：`"light" | "dark" | "system"`
- 默认：`"system"`
- 语义：宿主运行态主题输入；不进 store，不进 `EditorDocument`

当前口径：

- `EditorShell` 会解析 `theme`
- `theme="system"` 时，在浏览器环境下会读取并监听 `prefers-color-scheme`
- 编辑器挂载后，系统亮暗切换会驱动 editor chrome 与 canvas 交互辅助 UI 跟随更新
- 非浏览器环境或无法解析时回退 `light`
- 解析结果会作为 UI runtime context 的一部分下发
- `theme` 仍属于宿主 runtime-only 输入；不进 store，不进 `EditorDocument`

影响范围：

- editor chrome
- canvas 交互辅助 UI（如 selection / guide / transformer / textarea overlay / placeholder）

不会自动覆盖：

- `canvas.backgroundColor`
- `node.visual.fill/stroke`
- `pipe` 静态样式
- `runtimeStyle.visualRules` 命中的业务色

说明：

- 主题切换后，图纸内容仍以当前 `EditorDocument` 与运行态业务规则为准
- 若你希望图纸背景或节点静态颜色跟随宿主主题变化，需要由宿主显式改文档数据，而不是依赖 `theme` 自动映射

`accentColor?: string` 接受 CSS 颜色，覆盖该实例壳层的强调色。两端默认跟随系统，导航底部可选择浅色、深色或跟随系统；宿主更新 `theme` 时重新应用该输入。主题选择和侧栏折叠不写入文档。强调色只调整壳层；Stage 的辅助 UI 颜色由已解析主题提供，图纸背景和业务色继续由文档决定。

### 4.7 `locale`

- 类型：`"zh-CN" | "en-US"`
- 默认：`"zh-CN"`
- 语义：宿主运行态语言输入；不进 store，不进 `EditorDocument`

当前口径：

- `EditorShell` 会按 `locale` 解析内置消息包
- 解析结果会作为 UI runtime context 的一部分下发
- 当前已接上的消费点包括：
  - toolbar 主按钮与工具提示
  - material panel 标题与内置物料名
  - sidebar 标题与空态
  - canvas settings / multi selection / node panels / rule panels
  - 新管道 / 新测点 / 新文本默认值
  - canvas 文本 fallback
  - import overwrite confirm / success / error wrapper
  - export PNG success / error wrapper / failure detail

### 4.8 `messages`

- 类型：`DeepPartial<EditorMessages>`
- 默认：`{}`
- 语义：对当前 `locale` 的内置消息包做局部覆写；不要求宿主传完整语言包
- 边界：属于宿主运行态输入；不进 store，不进 `EditorDocument`

当前口径：

- `EditorShell` 会将内置消息包与 `messages` 做 deep partial merge
- merge 后的结果会作为 UI runtime context 的一部分下发
- 当前可局部覆写的消费面包括：
  - toolbar
  - material panel / 内置物料名 / sidebar
  - canvas settings / multi selection / node panels / pipe style / rule panels
  - 默认命名与 canvas 文本 fallback
  - import/export feedback
- import codec 校验错误仍保持原始 message 透传；UI 层只加本地化前缀 / wrapper

最短示例：

```ts
import type { DeepPartial, EditorMessages } from "@ek-aiot/2d-editor";

const messages = {
  shell: {
    brand: "Energy Editor",
  },
  feedback: {
    importSuccess: "Diagram imported",
  },
} satisfies DeepPartial<EditorMessages>;
```

- 不需要复制整份 `zh-CN` 或 `en-US` 消息包
- 未覆写字段仍回退到当前 `locale` 的内置消息包

### 4.9 `materials`

- 类型：`MaterialItem[]`
- 默认：`[]`
- 语义：宿主在运行态扩展或替换内置物料；不进 `EditorDocument`

解析口径：

- `materials` 输入来源是 runtime-only
- builtin materials 来自 core 的共享默认物料目录，并随当前 `locale` 与 `messages.materials.*` 解析名称
- 解析后的结果会同步到 `store.materials`，作为当前实例运行期工作副本
- 这样可以复用现有 `MaterialPanel / addNodeFromMaterial / CanvasHost / NodePropertiesPanel` 查找链路

说明：

- `store.materials` 仍不属于导出 JSON 内容
- builtin material 的显示名与基于内置物料创建的默认节点名称，会跟随当前 shell 的解析结果
- 当前实例的 resolved materials 发生变化时，左侧物料面板、新拖拽入画节点、右侧 renderType 判断，以及 Canvas 上已存在节点的 material-dependent 渲染都会刷新到最新定义
- 同一 `storeId` 下，多个 `EditorShell` 会共享同一个 `store.materials` 工作副本
- 若要切换整套 materials，或同一应用里需要不同 locale 的 builtin material labels，建议 remount `EditorShell` 或改用新的 `storeId`

### 4.10 `materialMergeStrategy`

- 类型：`"append" | "replace"`
- 默认：`"append"`

语义：

- `append`
  - 基于内置物料集
  - 同 `type` 宿主物料覆盖内置物料
  - 新 `type` 追加到末尾
- `replace`
  - 严格使用宿主传入物料
  - 不隐式补 built-in fallback

宿主责任边界：

- `replace` 下，宿主需要对当前文档会用到的 `type` 负责
- `replace` 不会把内置物料重新并回 runtime materials
- 若某个节点 `type` 仍有编辑器内建 renderer（如 `rect / circle / polygon / text_single / text_multi / pipe_path`），即使 runtime materials 中缺少该记录，节点仍可能继续显示
- 若某个节点 `type` 需要依赖 material 才能解析（典型如 custom `image/svg`），而当前 runtime materials 未覆盖该 `type`，Canvas 会显示 warning placeholder，右侧属性区也会提示缺失 material
- 这属于 `replace` 的预期严格语义，不会自动回退到内置物料

### 4.11 `connectionPortCatalog`

- 类型：`ConnectionPortCatalog`
- 默认：`createDefaultConnectionPortCatalog()`；介质选项只有“未指定”和稳定 ID `water`
- 语义：宿主拥有的运行态连接端口作者目录；Vue 与 React 使用同一 core 契约

目录项把写入文档的稳定 `id` 与本地化 `label` 分开：

```ts
import type { ConnectionPortCatalog } from "@ek-aiot/2d-editor";

const connectionPortCatalog = {
  categories: [{ id: "process-piping", label: "工艺管道" }],
  media: [
    { id: "water", label: "水" },
    { id: "steam", label: "蒸汽" },
  ],
} satisfies ConnectionPortCatalog;
```

Vue 使用 `<EditorShell :connection-port-catalog="connectionPortCatalog" />`；React 使用
`<ReactEditorShell connectionPortCatalog={connectionPortCatalog} />`。两者只会把
`process-piping`、`water`、`steam` 等 ID 写入 `NodeInstance.connectionPorts`，不会写入 label。

作者与历史值规则：

- “未指定”不是目录 ID，也不使用特殊字符串；选择它会省略 `ConnectionPort.medium`。
- 宿主未传目录时，壳层按当前 locale 生成 label，但可选介质 ID 仍只有 `water`。
- 首期新增端口和显式类别修改只允许 `process-piping`。目录可以为其他历史类别提供 label，
  但这些类别仍是只读历史值，不会因此启用兼容、路由或作者能力。
- 文档中的 category/medium ID 若不在当前目录，属性区会保留并标记为不可用历史值；它不会
  出现在新增选项中。编辑名称、描述或其他字段不会改写该 ID；用户只有显式选择当前有效项
  （介质也可选“未指定”）才会替换它。
- 空 ID、重复 ID、空 label、缺少 `process-piping` 的目录会被
  `resolveConnectionPortCatalog()` 以有界 `TypeError` 拒绝。core 命令另以稳定 domain error
  拒绝无效角色、未启用类别或目录外介质。

`connectionPortCatalog` 只控制作者选择。它不参与 `parseEditorDocumentJson()`，不自动改写
实例端口快照，也不是 material 或 schema migration 机制；连接兼容性始终由 core 对文档中
持久化的 category/medium ID 做确定性判断。

### 4.12 组合使用示例

下面这段示例把 V5 新增 runtime props 串在一起：

```vue
<script setup lang="ts">
import {
  EditorLocale,
  EditorShell,
  EditorThemeMode,
  MaterialCategory,
  MaterialMergeStrategy,
  type DeepPartial,
  type ConnectionPortCatalog,
  type EditorMessages,
  type MaterialItem,
} from "@ek-aiot/2d-editor";

const messages = {
  shell: { brand: "Energy Editor" },
  materials: { title: "Asset Library" },
} satisfies DeepPartial<EditorMessages>;

const brandMaterials: MaterialItem[] = [
  {
    type: "brand_pump",
    name: "Brand Pump",
    category: MaterialCategory.HVAC,
    thumbnail: "/assets/brand-pump.svg",
    defaultVisual: {
      width: 160,
      height: 120,
      renderType: "svg",
      src: "/assets/brand-pump.svg",
    },
  },
];

const connectionPortCatalog = {
  categories: [{ id: "process-piping", label: "Process piping" }],
  media: [{ id: "water", label: "Water" }],
} satisfies ConnectionPortCatalog;
</script>

<template>
  <div class="h-screen w-screen">
    <EditorShell
      store-id="energy-editor"
      :theme="EditorThemeMode.SYSTEM"
      :locale="EditorLocale.EN_US"
      :messages="messages"
      :materials="brandMaterials"
      :connection-port-catalog="connectionPortCatalog"
      :material-merge-strategy="MaterialMergeStrategy.APPEND"
    />
  </div>
</template>
```

推荐理解方式：

- `theme / locale / messages`：控制 editor chrome、默认文案、内置物料名与提示反馈
- `materials / materialMergeStrategy`：控制当前实例的运行期物料集合
- `connectionPortCatalog`：控制端口作者选项和本地化 label，不改变文档中的既有端口快照
- 这些配置都属于 runtime-only 输入；若宿主要切整套 runtime 组合，建议把 `storeId` 策略想清楚，必要时 remount `EditorShell`

## 5. 常见用法

### 5.1 只读预览

```vue
<template>
  <div class="h-screen w-screen">
    <EditorShell mode="preview" />
  </div>
</template>
```

### 5.2 只保留画布的预览

```vue
<template>
  <div class="h-screen w-screen">
    <EditorShell mode="preview" layout="canvas-only" :hotkeys="false" />
  </div>
</template>
```

### 5.3 运行态展示

```vue
<script setup lang="ts">
import { EditorShell, type BindingValues } from "@ek-aiot/2d-editor";

const bindingValues: BindingValues = {
  "CHILLER_01:temp_in": 12.3,
  "CHILLER_01:temp_out": 7.1,
};
</script>

<template>
  <div class="h-screen w-screen">
    <EditorShell mode="display" :binding-values="bindingValues" />
  </div>
</template>
```

说明：

- `bindingValues` 的 key 固定为 `deviceId:propertyId`
- 缺失 key / `null` / 空串 / 非法 number 会回退显示 `--`
- `display` 显示真实值；`edit/preview` 仍显示预览文本 `--`

### 5.4 同页多实例

```vue
<template>
  <div class="grid h-screen w-screen gap-4 xl:grid-cols-2">
    <EditorShell store-id="editor-a" />
    <EditorShell store-id="editor-b" />
  </div>
</template>

<script setup lang="ts">
import { EditorShell } from "@ek-aiot/2d-editor";
</script>
```

说明：

- `editor-a` 与 `editor-b` 各自拥有独立 `nodes / selection / history / clipboard / canvas / snapping`
- 不传 `store-id` 时，默认仍绑定 `editor`

### 5.5 外部直接访问某个实例 store

```ts
import { createEditorStore } from "@ek-aiot/2d-editor";

const useEditorAStore = createEditorStore("editor-a");
const useEditorBStore = createEditorStore("editor-b");
```

说明：

- 宿主若同时使用 `<EditorShell store-id="editor-a" />`，两边会绑定到同一实例 store
- 不需要额外创建私有 Pinia；仍使用宿主 app 已注入的 Pinia

### 5.6 Schema v4、迁移与拓扑连接集成

宿主导入 JSON 时应先调用 `parseEditorDocumentJson()`。当前 canonical 版本为 `EditorSchemaVersion = 4`：
导入接受 v1、v2、v3 与 v4，成功结果始终是 canonical v4；导出始终写出 v4。v1 的视觉 `pipe_path` 原样保留、
节点不会被猜测性补充端口且 `topologicalConnections` 初始化为空集合；v1、v2 迁移后不含 `canvas.underlay`，
v1–v3 迁移后均初始化空 `dataSources: { connections: {}, bindings: {} }`（丢弃旧版 `runtimeDatasets`；详见
[画布底图接入](#画布底图接入)、`./schema.md` 与 ADR-0077）。

`MaterialItem.connectionPorts` 只为新实例提供默认端口定义。实例创建时会把有效定义复制到
`NodeInstance.connectionPorts`；从此文档内的实例快照是端口几何、兼容性和拓扑解析的唯一
权威来源。宿主替换运行时 material 目录不会回写或重新解释既有实例，端口升级必须作为显式
文档命令完成；`connectionPortCatalog` 同样不参与导入、迁移或快照重写。

实例端口不保存来源、catalog label、草稿、角度、占用或 editor mode。拓扑端点使用完整
`{ nodeId, portId }` 身份：复制对象只生成新 `nodeId`，保留对象本地 `portId`；复制子图也只
复制两端对象都在选区内的拓扑连接。已删除的物料快照端口、旧 v2 的重名端口以及当前目录中
缺失的历史 medium 都以文档值为准，导出、导入和重载不会自动修复、重命名或补齐。

视觉连接与拓扑连接是两套并存的领域对象：

- `pipe_path` / `pipes.create(points)` 保存世界坐标折线，不保存端口引用，设备变换后不跟随。
- `TopologicalConnection` 保存明确的 `{ nodeId, portId }` 两端事实；其 `connection_route` 是
  一对一、可重新生成的路径投影。
- 空间接近、视觉重合和路径交叉都不会创建拓扑。视觉管道只有通过
  `createPromoteVisualConnectionCommand()` 并明确指定两端端口，才能原子升级。

宿主可从 `@ek-aiot/2d-editor`、`@ek-aiot/2d-editor-core` 或
`@ek-aiot/2d-editor-react` 根入口取得同一套 v2 类型、`ConnectionRouter` 结果、拓扑命令与
stage callback payload。写操作统一通过 HeadlessEditor/Store 的命令边界执行；失败的拓扑命令
不会改变 document revision、history、selection 或 clipboard，也不会发送 document change。

当前唯一允许创建的连接类别是导出的 `FIRST_ENABLED_CONNECTION_CATEGORY`，值为
`"process-piping"`。类型模型仍保留结构化 category 以便后续扩展，但 electrical/data 在具备
各自兼容、路由与呈现规则前不可创建。

## 6. 样式（Tailwind / 非 Tailwind）

编辑器 UI 使用 Tailwind class。

默认完整壳层采用方案 A，含窄导航、资源、属性和浮动视角工具。侧栏可折叠，窄容器以覆盖面板重新打开；`mode / layout` 权限语义保持不变。所有宿主都需要引入预编译样式：

### 6.1 外部项目（不使用 Tailwind）：直接引入预构建 CSS（推荐）

在入口引入：

```ts
import "@ek-aiot/2d-editor/style.css";
```

说明：

- 适合 Vue CLI / 传统工程等“没有 Tailwind”但希望直接获得正确样式的场景
- 无需配置 Tailwind 扫描
- 该 CSS 已做 `.ek-editor` 作用域隔离，尽量避免影响宿主全局样式

### 6.2 外部项目（已使用 Tailwind）

同样引入 `@ek-aiot/2d-editor/style.css`，不需要扫描库源码。仅扫描 class 无法生成壳层和 primitives 的完整样式。包样式不含全局 reset，提示和现有数据源弹层使用所属实例的主题与作用域。

## 7. 多实例与状态隔离

- 默认行为：
  - `<EditorShell />` 与 `useEditorStore()` 仍绑定默认 store id `editor`
  - 所以同页多个**未传** `store-id` 的 `EditorShell`，仍会共享默认 store
- 隔离方式：
  - 给每个 `EditorShell` 传唯一 `store-id`
  - 宿主若要外部访问对应实例 store，使用同一个 `createEditorStore(storeId)`
- 当前范围：
  - 已解决 store 级状态隔离
  - 多实例下更细粒度的“只命中当前聚焦实例”的 hotkeys/focus 管理，不在本轮范围

## 8. SSR/同构提示

Konva 依赖 DOM；若在 SSR 框架中使用，需要确保编辑器只在 client 端渲染（例如 client-only 包装）。

## 9. Runtime 数据接入（数据源服务与宿主 `bindingValues`）

`@ek-aiot/2d-editor` 与 `@ek-aiot/2d-editor-core` 本身不内置 `fetch` 或 WebSocket 连接，宿主可根据自身系统形态选择以下两种互补模式之一（或同时叠加使用）：

### 9.1 标准数据源模式（推荐）：向 `EditorShell` 注入 `dataRequestExecutor`

当后端实现了标准 HTTP JSON `deviceList` / `deviceRealtime` 接口（见 `./data-protocol.md`）时：

1. 在宿主侧实现 `DataRequestExecutor`（参考 `apps/playground/src/dataSourceExecutor.ts`），负责凭 `credentialRef` 注入认证头与调度 HTTP 请求。
2. 将 `dataRequestExecutor`、`dataCredentials` 与 `dataAuthRevision` 传入 `<EditorShell />`。
3. 作者在 `edit` 模式左侧“数据源”面板配置连接并绑定设备；运行态切到 `mode="display"` 后，壳层自动订阅已绑定连接的 `deviceRealtime` 并将结果投影至画布。
4. 宿主若需在自定义弹窗或外部面板读取同一份实时数据，可直接通过 `EditorShellContext.dataService` 或 `editorShellRef.value?.dataService` 调用 `getNodeDeviceRealtime(nodeId)` / `subscribeNodeDeviceRealtime(nodeId, cb)`。

### 9.2 宿主推送模式：自定义传输层 + `collectRequiredBindingKeys(doc)` -> `bindingValues`

如果宿主已有既有 WebSocket / MQTT / SSE / 自定义轮询通道，也可以由宿主自行维护连接并把扁平 `BindingValues` 传给 `<EditorShell mode="display" :binding-values="bindingValues" />`：

```vue
<script setup lang="ts">
import {
  EditorShell,
  collectRequiredBindingKeys,
  type BindingValues,
  type EditorDocument,
} from "@ek-aiot/2d-editor";
import { computed, onBeforeUnmount, ref, watch } from "vue";

const doc = ref<EditorDocument | null>(null);
const bindingValues = ref<BindingValues>({});

const requiredKeys = computed(() => {
  return doc.value ? collectRequiredBindingKeys(doc.value) : [];
});

let timer: ReturnType<typeof setInterval> | null = null;

async function pullValues(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const response = await fetch("/api/host-telemetry/snapshot", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ keys }),
  });
  if (!response.ok) return;
  bindingValues.value = (await response.json()) as BindingValues;
}

watch(
  requiredKeys,
  (keys) => {
    if (timer) clearInterval(timer);
    void pullValues(keys);
    timer = setInterval(() => void pullValues(keys), 3000);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <div class="h-screen w-screen">
    <EditorShell mode="display" :binding-values="bindingValues" />
  </div>
</template>
```

### 9.3 本地联调示例服务

仓库提供标准 IoT 模拟服务 `scripts/local-data-source-server.mjs`：

```bash
pnpm dev:data-source-server
pnpm dev
```

默认监听 `http://127.0.0.1:4310`，playground 已将 `/local-api` 代理到该地址；详细路由与 `?scenario=` 故障模拟见 `./data-protocol.md#6-本地标准-iot-模拟服务联调与验收`。

### 9.4 生命周期与多实例建议

- 保持 `dataRequestExecutor` 引用稳定（模块级单例或组件外创建），避免无谓重设宿主能力。
- 若同页有多个 `store-id`，每个 `EditorShell` 实例各自持有独立的 `CoreDataService` 与实时订阅。
- `preview` / `edit` 不自动轮询实时数据；组件卸载时壳层会自动销毁 `CoreDataService` 并中止在途请求。
- 文档切换、导入新 JSON 后，壳层会自动重置设备读取缓存并重建订阅；若使用宿主自建通道，请同步重新计算 `collectRequiredBindingKeys(doc)`。

## 10. 对话式 Agent 集成

Agent 是显式启用的宿主能力，仅在 `mode="edit"` 且 `layout="full"` 时显示。未传
`agent`、配置不完整或服务端能力不兼容时，编辑器保持原有行为，并通过结构化诊断通知宿主。

### 10.1 宿主配置

宿主需要为每个编辑器实例提供稳定的 `documentRef`、`AgentTransport`、服务端能力、
`DocumentCommitAdapter` 和诊断接收器：

```ts
import type { EditorAgentConfigInput } from "@ek-aiot/2d-editor";
import type { AgentTransport } from "@ek-aiot/agent-protocol";

export async function createEditorAgentConfig(
  documentRef: string,
  transport: AgentTransport,
): Promise<EditorAgentConfigInput> {
  return {
    documentRef,
    transport,
    serverCapabilities: await transport.negotiateCapabilities(),
    documentCommitAdapter: {
      async commitAgentDocument(request) {
        const response = await fetch(`/api/documents/${encodeURIComponent(documentRef)}`, {
          method: "PUT",
          headers: {
            "content-type": "application/json",
            "idempotency-key": request.toolCallId,
          },
          body: JSON.stringify({
            batchId: request.batchId,
            beforeRevision: request.beforeRevision,
            afterRevision: request.afterRevision,
            document: request.document,
          }),
        });
        if (!response.ok) throw new Error(`Document Commit failed: ${response.status}`);
        return (await response.json()) as { commitId: string; revision: number };
      },
    },
    onDiagnostic(diagnostic) {
      console.error("[editor-agent]", diagnostic);
    },
  };
}
```

```vue
<EditorShell
  mode="edit"
  layout="full"
  store-id="editor-a"
  :agent="agentConfig"
  @agent-diagnostic="reportAgentDiagnostic"
/>
```

`AgentTransport` 负责命令发送、能力协商和按游标订阅事件。参考 HTTP + SSE 实现见
`apps/playground/src/httpAgentTransport.ts`；宿主也可以实现相同接口并使用 WebSocket。
同页多实例应分别使用不同的 `storeId`、`documentRef` 和 transport 实例。组件卸载时编辑器会
取消订阅并释放本实例的临时 Agent 状态。

`DocumentCommitAdapter` 必须先把新 `EditorDocument` 与 `toolCallId` 持久保存，再返回
`commitId` 和宿主 revision。`toolCallId` 应作为宿主提交幂等键。Agent 会话、原始 reasoning、
计划、工具轨迹、执行回执和等待状态都不属于 `EditorDocument`，不得写进导出 JSON。

### 10.2 启动参考服务

前置条件是 Node.js 22.12+ 和 PostgreSQL 13+。默认 fake model 不需要模型凭证：

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/agent \
  pnpm dev:agent-server
VITE_AGENT_SERVER_URL=/api/agent/v1 pnpm dev
```

Playground 会把 `/api/agent` 代理到本地参考服务。未设置 `VITE_AGENT_SERVER_URL` 时，
playground 使用确定性的 Fake Transport。

显式启用 DeepSeek V4 Pro：

```bash
AGENT_MODEL_PROVIDER=deepseek \
DEEPSEEK_API_KEY=... \
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/agent \
pnpm dev:agent-server
```

模型凭证只允许进入服务端环境，不能放入 `agent` prop、浏览器日志或 `EditorDocument`。
可选服务端变量包括 `DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`、
`DEEPSEEK_REASONING_EFFORT` 和 `DEEPSEEK_REQUEST_TIMEOUT_MS`。真实模型 smoke 需显式运行：

```bash
DEEPSEEK_API_KEY=... pnpm test:agent-server:deepseek-smoke
```

### 10.3 会话思考设置

思考模式和思考强度是 Agent 会话偏好，不属于 `EditorDocument`、用户全局偏好或单条消息。
每个会话始终保存完整的 `{ thinkingMode, reasoningEffort }`：模式为 `enabled` 或 `disabled`，
强度为 `low`、`high` 或 `max`。关闭模式时仍保留强度，重新开启后继续使用原值；计划、工具
调用、画布操作、回复与错误能力不受影响，既有原始 reasoning 记录也不会被隐藏或改写。

参考服务的新会话默认使用 `enabled`。`DEEPSEEK_REASONING_EFFORT` 决定新会话的默认强度，
未配置时为 `high`。创建会话时，服务会把当前部署默认值固化到会话及持久事件；数据库升级时
也会把当时的部署默认值一次性固化到旧会话。之后改变环境变量不会改变既有会话。会话归档、
恢复、页面刷新和事件重放均保留各自设置。

每个 Agent 回合在创建时再次固化该会话当时的模式和强度。同一回合中的首次模型调用、工具
继续、预算继续、受限重试、重复唤醒和 Worker 重启都只使用这份回合快照。服务端会拒绝在会话
存在非终态回合时更新设置，因此多标签页不能绕过 UI 的禁用状态；回合结束后更新只影响之后
创建的新回合。

设置入口由能力协商控制：

- 升级客户端连接受支持的 v1 服务，或连接未公布 `thinking` capability 的 v2 服务时，基础
  Agent 仍可正常对话，设置入口隐藏，客户端不会发送设置命令。
- 合法 v2 `thinking` capability 公布支持的模式、强度和默认值；只有此时客户端才启用完整
  设置体验。声明支持 `enabled` 时还必须声明 `rawReasoning: true`。
- 仅支持 v1 的旧客户端会拒绝 v2 服务；v1/v2 之外的未知协议版本继续明确失败，不做猜测性
  兼容。

供应商参数只由服务端模型适配器拥有。`enabled` 回合的每次 DeepSeek 请求显式发送固化的模式
和强度；`disabled` 回合显式关闭 thinking 并省略 `reasoning_effort`。供应商拒绝这份固化配置
时回合明确失败，不会改用其他模式或强度重试；限流或网络故障等现有可重试错误仍可重试，但
重试必须保持同一回合快照。

### 10.4 恢复语义

- 浏览器断线后，transport 使用最后持久 cursor 重新订阅；服务端先补发事件和活动内容快照，
  再接续实时增量。客户端按 `eventId`、内容 offset 和 `toolCallId` 去重。
- 页面刷新后，宿主用同一 `documentRef` 重新创建配置。服务端事件流恢复会话、原始 reasoning、
  计划、工具轨迹与等待状态；画布文档仍由宿主自己的文档存储恢复。
- API 或 worker 重启后，pg-boss 从 PostgreSQL 中的回合投影重新唤醒。已经存在的执行回执
  会直接复用，不会再次移动、创建、复制或删除。
- 宿主明确拒绝 Document Commit 时，编辑器恢复最后确认文档；无法确认提交是否发生时，
  回合进入 `reconciliation_required`，不会猜测性重试写入。
- 用户停止只阻止后续模型和工具效果，已经完成 Document Commit 的结果继续可见。

### 10.5 MVP 与管道增量限制

工具目录版本 2 对应的原 MVP 基线不支持图片输入、画布截图理解或视觉核验；不在 `preview`、
`display` 模式提供 Agent；不包含管道创建或专用编辑、设备绑定、运行时规则、运行时数据集、
整文档导入/重置工具；也不提供 React Agent UI、多模型选择或非 DeepSeek 模型适配器。Agent
不直接访问 Konva，不接受任意 JSON Patch 或完整 `EditorDocument` 替换。

工具目录版本 3 在该 MVP 基线上增加 `pipes.create`。Agent 可以用 2 至 50 个按序世界坐标点和
可选名称创建一条正交或自由折线管道，创建结果进入当前执行批次并遵守写租约、执行回执和
Document Commit。该能力只创建独立的视觉连接：不提供自动寻路、拓扑连接、拐点或管道专有
样式编辑、批量创建、设备或数据绑定以及运行时流动配置。

同一 v3 观察接口的 `nodes.get` 可请求 `connectionPorts` 详情，取得端口名称、描述、角色、
类别、可选介质、世界位置与方向、占用连接，以及稳定的 `{ nodeId, portId }`。观察不区分端口
来自物料快照还是文档作者。此能力保持只读：工具目录不包含端口 create、update、move 或
delete 工具，也不会因此提升工具目录版本。

工具目录版本 4 保留上述视觉管道语义，并增加 `connections.find`、`connections.get` 两项拓扑
观察工具，以及 `connections.create`、`connections.promote`、`connections.reconnect`、
`connections.reroute`、`connections.create_branch` 五项拓扑写工具。模型参数使用稳定的
`{ nodeId, portId }` 端点和显式 `routeMode` / `waypoints` 路线意图；server 注入写租约 fencing，
不把该字段暴露给模型。拓扑写复用风险评估、Action Proposal、Execution Batch、Document Commit
与 Execution Receipt；批次后续操作失败时保留已提交效果，复合分支自身失败则保持零效果。

v4 首期只写入 `process-piping` 类别；电气和数据连接返回结构化领域错误。运行时流向反转不改变
设计态 source/target，`pipes.create(points)` 仍只创建视觉管道。宿主 Agent 客户端与服务端必须
同时支持工具目录版本 4；版本不匹配时能力协商失败，编辑器不会显示 Agent 入口。协议 envelope
按能力协商选择 v1 基础 Agent 或 v2 思考设置契约，工具目录版本不因思考设置单独递增。

## 有限宿主扩展（新版壳层 API）

完整 `EditorShell` 提供 `toolbarActions`、`propertiesExtension` 具名插槽和 `panels`。
不传它们即可使用完整默认壳层；扩展内容追加在内置属性之后，不替换画布、物料或属性编辑器。
公开类型为 `EditorToolbarAction`、`EditorShellContext` 和 `EditorShellPanels`。

```vue
<script setup lang="ts">
import { ref } from "vue";
import {
  EditorShell,
  createEditorStore,
  type EditorToolbarAction,
  type EditorShellPanels,
} from "@ek-aiot/2d-editor";
import "@ek-aiot/2d-editor/style.css";

// 在已安装 Pinia 的宿主 setup 内取得与壳层相同 ID 的 store。
const store = createEditorStore("business-editor")();
const panels = ref<EditorShellPanels>({ resources: true, properties: true });
const actions: EditorToolbarAction[] = [
  {
    id: "publish",
    label: (context) => (context.locale === "en-US" ? "Publish" : "发布"),
    disabled: (context) => !context.selectedNodes.length,
    onInvoke: (context) => publishDocument(context.document),
  },
];
function publishDocument(document: ReturnType<typeof store.exportDocument>) {
  console.log("交给宿主业务流程", document);
}
</script>

<template>
  <EditorShell
    store-id="business-editor"
    v-model:panels="panels"
    :toolbar-actions="actions"
    locale="zh-CN"
    theme="dark"
    accent-color="#087e72"
  >
    <template #propertiesExtension="context">
      <button
        :disabled="!context.editable || context.selectedNodes.length !== 1"
        @click="
          context.edit((store) =>
            store.setNodesName({ targetIds: context.selectedNodeIds, name: '业务设备' }),
          )
        "
      >
        重命名 {{ context.selectedNodes[0]?.name ?? "所选对象" }}
      </button>
    </template>
  </EditorShell>
</template>
```

上下文包含当前 `document`、`selectedNodeIds`、`selectedNodes`、`mode`、`editable`、实例
`locale/messages/theme` 及 `edit` 编辑入口。无选择时两个选择数组为空，多选时按选择顺序提供所有对象。
投影用于读取；修改使用 `context.edit((store) => store.someAction(...))`，在调用时检查所属壳层当前 mode，再委托原有 store actions；非 edit 或壳层卸载后返回 undefined，不调用操作。此入口用于同步修改，异步业务完成后应重新调用 edit。由既有 actions 保留校验、草稿协调和历史语义。
工具栏动作默认仅在 `edit` 出现；查看类业务动作可通过 `modes: ["edit", "preview", "display"]`
显式开放。`disabled` 可为布尔值或上下文函数，禁用时不会调用 `onInvoke`。标签由宿主提供，可依据实例语言生成。
属性插槽在完整布局的预览/展示模式仍可呈现，宿主需依据 `editable` 禁用编辑控件；即使宿主忘记禁用控件，`edit` 也会阻止预览/展示模式的修改。
扩展区继承所属实例主题、焦点样式和控件样式，区内键盘事件不会触发画布快捷键。
自建 Portal/Teleport 弹层时应保留实例主题作用域并管理焦点和可访问名称。

`panels.resources/properties` 的每个已传字段为受控可见状态。导航按钮和折叠按钮通过
`update:panels` 请求下一份完整状态；使用 `v-model:panels` 即可同时支持宿主和用户切换。
未传字段使用壳层内部状态及窄屏自动折叠；受控字段优先于响应式默认值。
隐藏焦点所在面板会回焦到所属导航按钮，画布依据实际容器重新测量，不修改文档或视角。
`layout="canvas-only"` 仍决定是否呈现面板，显隐不能代替权限控制。

迁移时继续用 `storeId` 对应 `createEditorStore(id)`，将额外业务工具栏移入 `toolbarActions`，
将额外属性 UI 移入 `propertiesExtension`。主题、语言、messages、materials、append/replace、bindingValues、
数据源和 Agent 诊断保持既有接入方式。无需保留一套旧壳层组合实现。
可运行的构建产物宿主示例：playground 的 `/shell-acceptance.html?extensions&multiple`，
两实例使用不同语言、主题和强调色，动作计数与文档修改各自独立。

## 发布包验收与旧宿主重新接入

发布包只携带 `dist`，根导出为 ESM 与类型声明；CSS 是独立的 `./style.css` 子路径。
宿主安装 `@ek-aiot/2d-editor` 及 peers `vue/pinia/konva`，在应用安装 Pinia 后挂载
`EditorShell`。不需要自行安装 shadcn-vue、Reka 或 Tailwind；这些依赖由包声明及构建负责。
完整壳层需要容器的明确高度（例如 `height: 100vh`）和可收缩宽度（`min-width: 0`）。

重新接入步骤：

1. 删除旧的库源码扫描配置，在应用入口引入 `@ek-aiot/2d-editor/style.css`。
2. 用完整 `EditorShell` 承载方案 A。每个实例使用独立 `storeId`，保留既有 JSON 导入与 store actions；不要把主题或面板状态写入图纸。
3. 按上节示例把业务按钮迁入 `toolbarActions`、业务属性迁入 `propertiesExtension`；使用 `v-model:panels` 控制显隐。旧壳层区域完全替换不属于新版契约。
4. 配置 `theme="system"`（默认）及 `accent-color`；图纸和 Stage 辅助 UI 分别继续使用文档字段及 `uiTheme`。
5. 保留 `materials/materialMergeStrategy`、`locale/messages`、`bindingValues`、`dataRequestExecutor/dataCredentials/dataAuthRevision` 与可选 Agent 配置。隐藏面板不代替 `mode` 权限。
6. 以已有文档确认导入、撤销、数据源及 Agent；小屏以预览和运行展示验收。

默认壳层内部菜单、提示和抽屉会继承所属实例主题并协调焦点与快捷键。宿主自建弹层仍需自行
管理焦点及实例作用域。CSS 隔离保护宿主控件，不能抵御宿主针对编辑器的高优先级选择器或
`!important` 覆盖。窄窗口支持折叠/覆盖面板，不承诺完整触屏创作。PNG 导出仍受跨域图片
CORS 限制；Agent 传输、身份及持久化由宿主提供。

维护者运行 `pnpm build && pnpm test:release`，会 pack 六个候选包，在仓库外新建 npm
消费者，验证根导出、严格类型及 Vue/React 生产构建。两端都只通过包名和 `style.css` 子路径
接入，无 Tailwind 插件或源码 alias。离线 registry 尚未发布候选依赖时，验收显式安装六个本地
tarball 中各端需要的依赖闭包，不把本地候选误写成 npm 已发布版本。
设置 `RELEASE_BROWSER_DIR` 为一个尚不存在的绝对目录可保留两套消费者；随后运行
`python3 scripts/packaged-acceptance/run.py --consumers <目录> --chrome <Chromium 路径>`，
在其静态生产构建上完成整链和已有壳层回归。脚本要求 Python Playwright。
详见[发布集成验收记录](../.scratch/shell-ux/acceptance/14/README.md)。

## 设备与测点绑定目录

`EditorShell` 和 `ReactEditorShell` 均接受 `bindingCatalog?: BindingCatalog | null`。
类型和 `createStaticBindingCatalog` 由 core、Vue、React 三个包导出。
目录独立于 `bindingValues`，服务、缓存和验证状态不会进入文档。

小型**完整**目录可使用本地适配：

```ts
import { createStaticBindingCatalog } from "@ek-aiot/2d-editor-core";

const bindingCatalog = createStaticBindingCatalog({
  devices: [
    { deviceId: "TOWER_01", name: "冷却塔" },
    { deviceId: "TOWER_02", name: "冷却塔" },
  ],
  properties: {
    TOWER_01: [{ propertyId: "temperature", name: "出水温度", unit: "°C" }],
    TOWER_02: [{ propertyId: "temperature", name: "出水温度", unit: "°C" }],
  },
});
// Vue: <EditorShell :binding-catalog="bindingCatalog" />
// React: <ReactEditorShell bindingCatalog={bindingCatalog} />
```

大型目录由宿主实现 `BindingCatalog.queryDevices({ search, cursor, pageSize, signal })`，
返回 `{ items: [{ deviceId, name? }], nextCursor? }`；按名称和 ID 搜索由服务完成，
游标是不透明字符串，末页省略 `nextCursor`。宿主应遵守页大小并响应取消信号；
编辑器也会隔离忽略取消信号的旧响应。请保持目录对象引用稳定，替换引用表示更换来源。
鉴权、权限和网络请求由宿主负责。

编辑器以 200 ms 防抖查询，每页请求 50 项，虚拟列表最多渲染 10 行。
成功页面缓存限制为每个来源/对象/文档上下文 32 页；失败不缓存，刷新会重新请求。
首次加载完成即可使用，继续滚动或“加载更多设备”按需请求后续页。
切换对象、文档、来源和卸载会取消旧上下文，取消浏览不会修改文档。

可选 `resolveDevice({ deviceId, signal })` 用于独立精确解析，返回
`{ status: "found", item }`、`{ status: "missing" }` 或 `{ status: "unknown" }`。
仅精确解析能确认不存在；缺少解析、请求失败或只在分页中未找到时显示“未验证”。
本地完整设备目录可以确认缺失。既有绑定始终保留。
测点控件使用 `queryProperties({ deviceId, search, cursor, pageSize, signal })`，
返回 `{ items: [{ propertyId, name?, unit? }], nextCursor? }`，按当前设备隔离搜索、分页和缓存。
`resolveProperty({ deviceId, propertyId, signal })` 同样返回上述三态解析结果；
只有完整目录的精确解析可以显示“需重新选择”，缺少解析能力或失败时保持“未验证”。
本地适配只有在显式提供完整 `properties` 时才启用测点查询和解析。

选择设备一次提交 ID 及可用名称，可撤销/重做，保留测点、格式和视觉规则。
无名称时保留自定义名称；设备名称仍可编辑。手填 ID 位于“高级：手动绑定”。
新增测点先选择再创建完整绑定，取消和查询失败不留空项，一次选择对应一次撤销。
名称和单位缺失时使用新增默认值；更换已有测点保留用户显示配置，只更新身份及实际提供的元数据。
高级手动新增需要显式确认非空、不含冒号的标识符；已有手动编辑继续使用既有草稿提交方式。
运行时目标仍为当前设备 ID 与测点标识符组成的 `deviceId:propertyId`。

### 统一契约与两端一致行为

`BindingCatalog` 是框架无关的宿主契约：core、Vue、React 三个包导出同一类型与
`createStaticBindingCatalog`。Vue 通过 `:binding-catalog`、React 通过 `bindingCatalog`
注入；两端共享同一身份语义、查询/分页/缓存/取消、候选合并与验证规则，仅控件实现各自独立。
目录与 `bindingValues` 相互独立：`deviceId:propertyId` 仍是运行时身份，目录查询、取消信号、
分页结果、缓存与验证状态都不会写入 `EditorDocument`，也不改变实时值冲突顺序。

### 已观测绑定候选（无完整目录时）

除目录外，编辑器会把宿主 `bindingValues` 中的合法 `deviceId:propertyId` 键，以及编辑期左侧数据源
面板中 `deviceRealtime` 测试成功返回的响应，聚合为已观测绑定候选（界面上以“数据源观测”标注）：设备候选取观测到的
设备 ID，测点候选取当前设备下观测到的测点标识符。已观测绑定候选：

- 与完整目录按身份合并去重，目录元数据优先，同名不同 ID 不合并；目录某页未命中不会丢弃观测身份。
- 明确标注“数据源观测”，并提示列表可能不完整。
- 只证明曾收到该身份，不参与精确解析，因此不会显示“目录已确认”。
- 索引只在键集合变化时重建，数值高频变化不会反复重建，容量有界（默认 500 键）。
- 按会话与来源隔离，替换来源、切换文档或卸载时清理。

没有目录也没有观测候选时，控件提示“配置或刷新数据源”；高级手动绑定始终可用。
观测发现复用已有授权请求与测试结果，不会为发现目录发起全量遥测下载。

### 来源失效、只读与旧文档兼容

- **来源失效**：替换 `bindingCatalog` 引用即视为更换目录来源。切换对象、设备、文档、来源及卸载
  都会取消旧查询与旧验证；即使宿主忽略取消信号，编辑器也会用查询身份隔离迟到响应，不污染当前目标、
  不提交旧选择。
- **只读**：`mode="preview" | "display"` 下选择控件与高级手动绑定均禁用；已绑定对象及其验证状态仍
  显示，只读浏览不会修改文档或历史。
- **旧文档兼容**：只提供 `bindingValues`、没有 `bindingCatalog` 的宿主保持既有行为——显示原绑定、
  提供“高级：手动绑定”，不改变 `deviceId:propertyId` 运行时取值语义。目录是新增能力，不改变画布
  文档 schema，旧文档导入导出不受影响。
- **鉴权由宿主承担**：目录服务的鉴权、权限过滤与网络请求全部由宿主负责；编辑器只消费 `BindingCatalog`
  返回值，自身不发起任何目录网络请求。

两个 playground 的“设备目录”控制均可切换静态完整目录、十万设备及单设备一万测点远程分页、首次失败、
切换设备验证和无目录演示。“远程延迟（模拟）”“目录错误”可分别切换模拟延迟与失败策略（首次/每次）；
抽屉里的“设备请求 / 测点请求 / 模拟远程等待”统计显示请求量受页大小与操作范围约束。以上演示均为
确定性本地服务，不依赖任何生产凭证。

## 画布底图接入

画布底图（CAD 导出的 PDF 平面图）是画布属性而不是画布对象（ADR-0072）：每份文档最多一张，绘制在背景色之上、
网格与全部画布对象之下，不能被选中或拖动，且在 `edit / preview / display` 三种模式下保持一致显示，缩放
`0.1–5×` 时自动按可见区域高清重渲染（ADR-0073）。PDF 渲染能力位于可选包 `@ek-aiot/2d-editor-pdf`（ADR-0074），
不需要底图的宿主不安装、不传入 `underlayRenderer` 即可零成本关闭入口。

### 1. 安装依赖并创建 PDF 渲染器

在宿主项目中安装可选渲染包与 `pdfjs-dist`（显式声明 `pdfjs-dist` 以便打包器直接解析其 worker 模块路径）：

```bash
pnpm add @ek-aiot/2d-editor-pdf pdfjs-dist
```

创建适配器时必须显式传入非空 `workerSrc`（字符串或 `URL`），否则 `createPdfUnderlayRenderer()` 会抛出
`TypeError`；该包不会猜测打包器路径。

Vite 工程推荐通过 `?url` 引入与当前依赖版本匹配的 worker：

```ts
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";
import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

export const underlayRenderer = createPdfUnderlayRenderer({
  workerSrc: pdfWorkerSrc,
});
```

非 Vite 工程（Webpack 5 / 静态资源部署）可使用原生资产 URL 或将 `pdfjs-dist/legacy/build/pdf.worker.min.mjs`
复制到同源静态目录后传入地址：

```ts
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";

// 方式 A：由打包器处理模块资源 URL
const workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url);
// 方式 B：构建阶段复制到宿主静态目录，确保与已安装 pdfjs-dist 版本一致
// const workerSrc = "/assets/pdf.worker.min.mjs";

export const underlayRenderer = createPdfUnderlayRenderer({ workerSrc });
```

### 2. 接入 `uploadUnderlay` 与 `resolveUnderlaySrc`

文档只保存不透明引用 `canvas.underlay.src`、页码与尺寸元数据，文件上传、鉴权和持久化由宿主负责（ADR-0076）：

- `uploadUnderlay(file: File) => Promise<{ src: string }>`：用户导入或替换 PDF 时由壳层调用，返回写入文档的引用（URL 或资源 ID）。
- `resolveUnderlaySrc(src: string) => Promise<string | ArrayBuffer>`：画布打开/加载底图时调用，可把资源 ID 换为临时签名地址，或附带鉴权头拉取后直接返回 `ArrayBuffer`（后续随缩放高清重渲染与导出 PNG 重渲染直接复用已打开的 `UnderlayDocument` 句柄，不会重复调用）。未传时，`src` 会直接作为 URL 或 dataURL 交给渲染器。

相关类型（`UnderlayRenderer`、`UploadUnderlay`、`ResolveUnderlaySrc`）与阈值常量
`UNDERLAY_DATA_URL_WARNING_BYTES` 同时由 `@ek-aiot/2d-editor-core`、`@ek-aiot/2d-editor` 与
`@ek-aiot/2d-editor-react` 导出。

```vue
<script setup lang="ts">
import { EditorShell, type ResolveUnderlaySrc, type UploadUnderlay } from "@ek-aiot/2d-editor";
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";
import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

const underlayRenderer = createPdfUnderlayRenderer({ workerSrc: pdfWorkerSrc });

const uploadUnderlay: UploadUnderlay = async (file) => {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/assets/underlays", { method: "POST", body: form });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  const { assetId } = (await res.json()) as { assetId: string };
  return { src: `asset://${assetId}` };
};

const resolveUnderlaySrc: ResolveUnderlaySrc = async (src) => {
  if (!src.startsWith("asset://")) return src;
  const assetId = encodeURIComponent(src.slice("asset://".length));
  const res = await fetch(`/api/assets/underlays/${assetId}`, { credentials: "include" });
  if (!res.ok) throw new Error(`Resolve underlay failed: ${res.status}`);
  return await res.arrayBuffer();
};
</script>

<template>
  <div class="h-screen w-screen">
    <EditorShell
      :underlay-renderer="underlayRenderer"
      :upload-underlay="uploadUnderlay"
      :resolve-underlay-src="resolveUnderlaySrc"
    />
  </div>
</template>
```

运行与交互边界：

- 请保持 `underlayRenderer` 引用稳定（例如模块级单例），避免每次渲染重建并重复加载底图。
- 未传 `underlayRenderer` 时，画布设置中不显示“底图”入口；打开已有 `canvas.underlay` 的文档时，画布会显示“未配置底图渲染器”占位并保留文档引用，不影响其他编辑，但导出 PNG 会明确报错而不会静默丢失底图。
- 导入、替换、移除和透明度/显隐修改只在 `mode="edit"` 下开放，且均走可撤销命令；`preview` / `display` 保持只读显示与高清重渲染。
- 底图加载失败（例如地址失效、404 或跨域被拒）时，画布显示告警占位、保留原引用且不阻断编辑，作者在 `edit` 模式下替换底图即可恢复。

### 3. 不接入 `uploadUnderlay` 时的 dataURL 退回策略与代价

当宿主传入了 `underlayRenderer` 但省略 `uploadUnderlay` 时，壳层会自动退回把 PDF 编码为内嵌
`data:application/pdf;base64,...` 写入 `canvas.underlay.src`。这便于 playground 或小型无后端场景开箱即用，但有以下代价：

- **体积膨胀约 33%**：base64 编码会显著放大原始 PDF 体积（CAD 平面图常见 5–50 MB，编码后文档 JSON 可达数十 MB）。
- **序列化与传输开销**：导出 JSON、宿主保存接口请求体以及浏览器内存中的撤销/重做历史快照都会携带该 `src` 字符串。
- **超阈值提示不阻断**：退回 dataURL 且文件大于 `10 MB`（`UNDERLAY_DATA_URL_WARNING_BYTES`）时，界面会展示非阻断体积提示，但仍允许导入。
- **Agent 上下文隔离**：即便使用 dataURL，Agent 的工作区摘要与 `canvas.get_settings` 也仅暴露尺寸、页码和可见性，绝不泄露 `src`。

生产宿主处理真实 CAD 图纸时，建议始终接入 `uploadUnderlay` + `resolveUnderlaySrc`，让文档只保留轻量引用。

### 4. Schema v3/v4 对旧版编辑器的影响

引入 `canvas.underlay` 将版本提升为 v3（ADR-0075），随后引入 `dataSources` 将当前 canonical `EditorSchemaVersion` 提升为 `4`（ADR-0077）：

- **向后兼容旧文档**：当前版本 `parseEditorDocumentJson()` 接受 v1、v2、v3 与 v4，自动把 v1/v2 迁移为不含 `canvas.underlay` 且含空 `dataSources` 的 canonical v4，把 v3 迁移为保留 `canvas.underlay` 且含空 `dataSources` 的 canonical v4；导出始终写出 `schemaVersion: 4`。
- **旧版编辑器明确拒绝新版本**：仍停留在 v1/v2/v3 的旧版编辑器打开 v4 文档时会直接校验失败并报错，而不会在加载时悄悄丢弃 `canvas.underlay` 或 `dataSources`。
- **升级顺序建议**：如果同一份文档在多个前端应用（例如编辑端、大屏展示端、后端校验工具）之间流转，请先将所有消费方升级到支持 schema v4 的编辑器包版本，再在生产环境写出并分发 v4 文档。

详细字段与校验规则见 `./schema.md#画布底图canvasunderlay`；常见问题排查（worker 加载失败、CORS、文档变大等）见 `./faq.md`。
