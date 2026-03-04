# 集成指南（在你的项目里使用编辑器）

## 1. 你会得到什么

- 一个 Vue 组件：`EditorShell`
- 一套可序列化的数据结构：`EditorDocument`（JSON 可导入导出）
- 一个 Pinia store：`useEditorStore()`（编辑器状态与 actions）

对外导出见：`packages/editor/src/index.ts`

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

## 4. Tailwind（强提醒）

编辑器 UI 使用 Tailwind class；本包不产出 CSS。你需要让 Tailwind 扫描编辑器组件，生成对应样式。

### 4.1 本仓库（workspace 源码联调）

参考：`apps/playground/src/styles/tailwind.css`

```css
@source "../../packages/editor/src/**/*.{ts,tsx,vue}";
@import "tailwindcss";
```

### 4.2 外部项目（从 node_modules 扫描）

按你的 Tailwind 版本选择一种方式：

1. Tailwind v4：在入口 CSS 里追加 `@source`（示例）

```css
@source "./node_modules/@ek-aiot/2d-editor/dist/**/*.js";
@import "tailwindcss";
```

2. Tailwind v3/v4：在 `tailwind.config.*` 增加 `content`（示例）

```js
export default {
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx,vue}",
    "./node_modules/@ek-aiot/2d-editor/dist/**/*.js",
  ],
};
```

> 注意：不同工程的路径/构建产物后缀可能不同；原则是“把编辑器组件里出现的 class 字符串扫描进去”。

## 5. 多实例与状态隔离（现状说明）

- store id 固定：`defineStore("editor", ...)`
- 在同一个 Vue app + 同一个 Pinia 实例中：
  - 多个 `EditorShell` 默认共享同一份 store（状态会互相影响）
- 如需隔离：
  - 典型方式是拆成多个 Vue app（各自 `createPinia()`），或后续改造为 store factory（当前未提供）

## 6. SSR/同构提示

Konva 依赖 DOM；若在 SSR 框架中使用，需要确保编辑器只在 client 端渲染（例如 client-only 包装）。
