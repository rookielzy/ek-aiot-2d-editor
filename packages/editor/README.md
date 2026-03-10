# @ek-aiot/2d-editor

2D 编辑器组件库（Vue 3 + Pinia + Konva）。支持拖拽入画、属性编辑、设备绑定与测点挂载、`bindingValues` 运行时值渲染、JSON 导入导出、PNG 导出，以及 `edit / preview / display` 三态。

完整文档：`../../docs/README.md`

## 安装

`@ek-aiot/2d-editor` 为 ESM only；并且 `vue/pinia/konva` 为 peerDependencies（需要由使用方安装）。

```bash
pnpm add @ek-aiot/2d-editor
pnpm add vue pinia konva
```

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

说明：

- `mode="preview"`：只读预览；保留 pan/zoom/export PNG
- `mode="display"`：运行态只读；默认 `canvas-only`；可通过 `bindingValues` 显示真实值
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

## Tailwind（必读）

编辑器 UI 使用 Tailwind class；本包不产出 CSS。你需要让 Tailwind 扫描编辑器组件生成样式。

详见：`../../docs/integration.md`
