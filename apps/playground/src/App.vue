<script setup lang="ts">
import {
  EditorLayout,
  EditorMode,
  EditorShell,
  type EditorLayoutType,
  type EditorModeType,
} from "@ek-aiot/2d-editor";
import { computed, ref } from "vue";

type LayoutControlValue = "auto" | EditorLayoutType;

const mode = ref<EditorModeType>(EditorMode.EDIT);
const hotkeys = ref(true);
const layoutSelect = ref<LayoutControlValue>("auto");

const layout = computed<EditorLayoutType | null>(() => {
  return layoutSelect.value === "auto" ? null : layoutSelect.value;
});

const resolvedLayoutPreview = computed<EditorLayoutType>(() => {
  if (layout.value) return layout.value;
  return mode.value === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL;
});

const behaviorHints = computed<string[]>(() => {
  const hints: string[] = [];

  if (mode.value === EditorMode.EDIT) {
    hints.push("编辑态；物料拖拽、属性编辑、写型快捷键可用");
  } else if (mode.value === EditorMode.PREVIEW) {
    hints.push("预览态；只读，不产生 store 写入");
    hints.push("保留 pan / zoom / export PNG");
  } else {
    hints.push("展示态；只读，不显示 selection UI");
    hints.push("layout=auto 时默认解析为 canvas-only");
  }

  hints.push(
    resolvedLayoutPreview.value === EditorLayout.CANVAS_ONLY
      ? "当前结构：toolbar + canvas"
      : "当前结构：toolbar + material + canvas + sidebar",
  );

  hints.push(hotkeys.value ? "hotkeys=true；仅 edit 生效" : "hotkeys=false；写型全局快捷键关闭");

  return hints;
});
</script>

<template>
  <div class="flex h-screen w-screen flex-col bg-slate-100">
    <section class="border-b border-slate-200 bg-white px-3 py-3 sm:px-4">
      <div class="flex flex-col gap-3">
        <div class="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <label class="block text-xs font-medium text-slate-700">
              <div class="mb-1">mode</div>
              <select
                v-model="mode"
                class="min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option :value="EditorMode.EDIT">edit</option>
                <option :value="EditorMode.PREVIEW">preview</option>
                <option :value="EditorMode.DISPLAY">display</option>
              </select>
            </label>

            <label class="block text-xs font-medium text-slate-700">
              <div class="mb-1">layout</div>
              <select
                v-model="layoutSelect"
                class="min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="auto">auto</option>
                <option :value="EditorLayout.FULL">full</option>
                <option :value="EditorLayout.CANVAS_ONLY">canvas-only</option>
              </select>
            </label>

            <label
              class="flex min-h-11 items-center gap-3 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
            >
              <input v-model="hotkeys" class="h-4 w-4" type="checkbox" />
              <span>hotkeys</span>
            </label>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:max-w-md">
            <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
              <span class="font-medium text-slate-800">resolvedLayout：</span>
              <span>{{ resolvedLayoutPreview }}</span>
            </div>
            <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
              <span class="font-medium text-slate-800">layout prop：</span>
              <span>{{ layout ?? "null(auto)" }}</span>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-2 text-xs text-slate-600 lg:grid-cols-2">
          <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
            `auto` = 不传 `layout`
          </div>
          <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
            `display + auto` 预期 = `canvas-only`
          </div>
          <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
            `canvas-only` 当前口径 = toolbar + canvas
          </div>
          <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
            `hotkeys` 仅 `edit` 生效
          </div>
        </div>

        <ul class="grid grid-cols-1 gap-2 text-xs text-slate-600 xl:grid-cols-2">
          <li
            v-for="hint in behaviorHints"
            :key="hint"
            class="rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
          >
            {{ hint }}
          </li>
        </ul>
      </div>
    </section>

    <main class="min-h-0 flex-1 p-3 sm:p-4">
      <div
        class="h-full min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <EditorShell :mode="mode" :layout="layout" :hotkeys="hotkeys" />
      </div>
    </main>
  </div>
</template>
