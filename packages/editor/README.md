# @ek-aiot/2d-editor

2D 编辑器组件库（Vue 3 + Pinia + Konva）。支持拖拽入画、属性编辑、设备绑定与测点挂载、HTTP 数据源配置、`bindingValues` 运行时值渲染、JSON 导入导出、PNG 导出，以及 `edit / preview / display` 三态。

完整文档：`../../docs/README.md`

## 安装

`@ek-aiot/2d-editor` 为 ESM only；并且 `vue/pinia/konva` 为 peerDependencies（需要由使用方安装）。

```bash
pnpm add @ek-aiot/2d-editor
pnpm add vue pinia konva
```

## 包职责边界（editor vs core）

- `@ek-aiot/2d-editor`：Vue 壳层（`EditorShell`、Pinia store、左侧数据源面板与原生 `<dialog>` 表单、`types/ui`、主题/i18n）
- `@ek-aiot/2d-editor-core`：引擎与协议能力（`createStage`、`CoreDataService`、`types/runtime/schema/interaction`、`data-sources`、codec/utils）

本包内部的 stage/types/runtime/utils 已收敛为对 core 的薄封装 re-export，用于保证 Vue 壳层与 core 能力源单一且行为一致。

## 使用

```ts
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";

createApp(App).use(createPinia()).mount("#app");
```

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

## 只读模式

```vue
<template>
  <div class="h-screen w-screen">
    <EditorShell mode="preview" />
  </div>
</template>

<script setup lang="ts">
import { EditorShell } from "@ek-aiot/2d-editor";
</script>
```

## 数据源与宿主请求执行器（Schema v4）

编辑态可通过左侧图标栏或顶部工具栏的“数据源”入口打开左侧数据源面板，管理保存到 `EditorDocument.dataSources` 的 HTTP JSON 连接（`connections`）及标准 `deviceList` / `deviceRealtime` 接口，并在节点右侧“设备绑定”中通过虚拟化 `DeviceSelect` 绑定设备（`bindings`）。

核心包与文档不内置 `fetch`、不保存明文密钥。宿主向 `EditorShell` 注入 `dataRequestExecutor`、`dataCredentials`（`{ ref, label, available }`）、`dataAuthRevision`（令牌刷新后递增以恢复 401/403 暂停通道）与 `dataMaxResponseBytes`；切到 `mode="display"` 时自动订阅已绑定连接的 `deviceRealtime`，并与宿主 `bindingValues` 叠加：

```vue
<EditorShell
  mode="display"
  :data-request-executor="dataRequestExecutor"
  :data-credentials="[{ ref: 'plant-bearer', label: 'Plant Bearer', available: true }]"
  :data-auth-revision="authRevision"
/>
```

说明：

- `mode="preview"`：只读预览；不联网，保留 pan/zoom/export PNG
- `mode="display"`：运行态只读；默认 `canvas-only`；通过数据源 `deviceRealtime` 与宿主 `bindingValues` 显示真实值
- `layout="canvas-only"`：隐藏左右面板
- `hotkeys`：仅对 `edit` 生效
- 详细协议与参考 `fetch` 执行器实现见 `../../docs/data-protocol.md` 与 `../../docs/integration.md`

```vue
<script setup lang="ts">
import { EditorShell, type BindingValues } from "@ek-aiot/2d-editor";

const bindingValues: BindingValues = {
  "CHILLER_01:temp_in": 12.3,
};
</script>

<template>
  <div class="h-screen w-screen">
    <EditorShell mode="display" :binding-values="bindingValues" />
  </div>
</template>
```

## 样式与新版壳层接入

无论宿主是否使用 Tailwind，都在入口引入完整预编译样式：

```ts
import "@ek-aiot/2d-editor/style.css";
```

CSS 限制在 `.ek-editor` 及所属弹层作用域内，不含全局 reset。宿主无需扫描包源码或
`dist/**/*.js`；仅扫描工具类无法生成完整的菜单、数据源抽屉和 Agent 样式。
为编辑器容器设置明确高度，使用独立 `storeId` 区分同页实例。

新版方案 A 使用 `theme/accentColor`、`toolbarActions`、`propertiesExtension` 与
`panels` 扩展默认壳层；不承诺保留全部旧壳层组合 API。
详见 [集成与迁移说明](../../docs/integration.md)。
