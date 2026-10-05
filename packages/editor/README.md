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

- `@ek-aiot/2d-editor`：Vue 壳层（`EditorShell`、Pinia store、`types/ui`、主题/i18n）
- `@ek-aiot/2d-editor-core`：引擎与协议能力（`createStage`、`types/runtime/schema/interaction`、runtime connectors、codec/utils）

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

## HTTP 数据源配置

编辑态顶部工具栏提供“数据源”入口，可配置多个 HTTP dataset 并保存到导出 JSON 的
`runtimeDatasets` 字段。测试请求时填写的 `${token}`、`${tenant}` 等变量真实值只存在于当前
UI 会话，不会进入 Pinia document state 或导出 JSON。

Vue `EditorShell mode="display"` 会自动轮询当前 store 文档中的 enabled HTTP datasets。宿主只需通过
`runtimeDatasetVariables` 注入 `${token}`、`${tenant}` 等真实变量值；这些变量不会进入导出 JSON。

```vue
<EditorShell
  mode="display"
  :runtime-dataset-variables="{ tenant: 'acme', token: 'runtime-token' }"
/>
```

说明：

- `mode="preview"`：只读预览；保留 pan/zoom/export PNG
- `mode="display"`：运行态只读；默认 `canvas-only`；可通过 `bindingValues` 或 HTTP datasets 显示真实值
- `layout="canvas-only"`：隐藏左右面板
- `hotkeys`：仅对 `edit` 生效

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
