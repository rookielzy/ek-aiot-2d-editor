# 集成指南（在你的项目里使用编辑器）

## 1. 你会得到什么

- 一个 Vue 组件：`EditorShell`
- 一套可序列化的数据结构：`EditorDocument`（JSON 可导入导出）
- 一组运行态输入：`mode / layout / hotkeys / bindingValues / storeId`
- 一个默认 Pinia store：`useEditorStore()`（默认 id = `editor`）
- 一个 store factory：`createEditorStore(storeId)`（多实例隔离）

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
- 规则绑定（3.1.1）：全局只使用 `bindingValues`；key 统一 `deviceId:propertyId`
  - 节点（测点文本 / 颜色规则 / 弱化规则 / blink）：`deviceId` 来自设备绑定；规则仅配置 `propertyId`
  - 管道（流向/速度）：`flowBindingKey/flowSpeedBindingKey` 直接查询 `bindingValues`（手填完整 key；仅 trim；不做结构化校验）
- 除了驱动测点文本，也可驱动管道方向控制（需 pipe 配置 `flowBindingKey/flowActiveValues/flowReverseValues`）
- 也可驱动管道速度映射（需 pipe 配置 `flowSpeedMode/flowSpeed/flowSpeedBindingKey`；value 模式要求 value 为 finite number；单位 px/s）
- 也可驱动节点颜色规则（需 node 配置 `runtimeStyle.visualRules`；仅 `display` 生效；key 同样是 `deviceId:propertyId`）
- 也可驱动节点弱化规则（需 node 配置 `runtimeStyle.visualRules`；target=`opacity/visible`；仅 `display` 生效；key 同样是 `deviceId:propertyId`）
- 也可驱动节点告警闪烁（需 node 配置 `runtimeStyle.visualRules`；target=`blink`；value=dimFactor；仅 `display` 生效；key 同样是 `deviceId:propertyId`）
- `bindingValues` 属于宿主运行态输入；不进 store，不进 `EditorDocument`

### 4.5 `storeId`

- 类型：`string | null | undefined`
- 默认：`null`（内部回退到默认 store id `editor`）
- 用途：决定当前 `EditorShell` 绑定哪一个 editor store instance
- 适用场景：同一 Vue app + 同一 Pinia 下挂多个编辑器实例

说明：

- `storeId` 只影响 store scope，不影响导出 JSON 内容
- `storeId` 应视为实例 identity；初始化后建议保持稳定
- 若要切换到另一个 `storeId`，建议通过 `:key` remount `EditorShell`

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

## 6. Tailwind（强提醒）

编辑器 UI 使用 Tailwind class；本包不产出 CSS。你需要让 Tailwind 扫描编辑器组件，生成对应样式。

### 6.1 本仓库（workspace 源码联调）

参考：`apps/playground/src/styles/tailwind.css`

```css
@source "../../packages/editor/src/**/*.{ts,tsx,vue}";
@import "tailwindcss";
```

### 6.2 外部项目（从 node_modules 扫描）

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
