<script setup lang="ts">
import {
  EditorLayout,
  EditorMode,
  EditorShell,
  type BindingRuntimeValue,
  type BindingValues,
  type EditorLayoutType,
  type EditorModeType,
} from "@ek-aiot/2d-editor";
import { computed, ref } from "vue";

type LayoutControlValue = "auto" | EditorLayoutType;

const mode = ref<EditorModeType>(EditorMode.EDIT);
const hotkeys = ref(true);
const layoutSelect = ref<LayoutControlValue>("auto");
const bindingValuesEnabled = ref(true);
const multiInstance = ref(false);
const tempInInput = ref("12.3");
const tempOutInput = ref("7.1");
const emptyBindingValues: BindingValues = {};
const mainStoreId = "playground-main";
const leftStoreId = "playground-a";
const rightStoreId = "playground-b";

function parseDemoBindingValue(rawValue: string): BindingRuntimeValue {
  const trimmed = rawValue.trim();
  if (trimmed === "null") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;

  const numberValue = Number(trimmed);
  if (trimmed.length > 0 && Number.isFinite(numberValue)) return numberValue;

  return rawValue;
}

const bindingValues = computed<BindingValues>(() => {
  if (!bindingValuesEnabled.value) return emptyBindingValues;

  return {
    "DEMO_1:temp_in": parseDemoBindingValue(tempInInput.value),
    "DEMO_1:temp_out": parseDemoBindingValue(tempOutInput.value),
  };
});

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

  if (bindingValuesEnabled.value) {
    hints.push("bindingValues=true；display 下首个 demo 节点吃 `DEMO_1:*` 实时值");
  } else {
    hints.push("bindingValues=false；display 下仍回退 `--`");
  }

  if (multiInstance.value) {
    hints.push(
      `multi-instance=true；左右实例使用 \`${leftStoreId}\` / \`${rightStoreId}\` 独立 store`,
    );
  } else {
    hints.push(`single-instance=true；当前实例 store-id = \`${mainStoreId}\``);
  }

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

            <label
              class="flex min-h-11 items-center gap-3 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
            >
              <input v-model="bindingValuesEnabled" class="h-4 w-4" type="checkbox" />
              <span>bindingValues</span>
            </label>

            <label
              class="flex min-h-11 items-center gap-3 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
            >
              <input v-model="multiInstance" class="h-4 w-4" type="checkbox" />
              <span>multi-instance</span>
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
          <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
            Add demo node 后，首个 key = `DEMO_1:temp_in/out`
          </div>
          <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
            输入支持：数字 / true / false / null / 任意文本
          </div>
          <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
            `multi-instance=true` 时渲染 `playground-a / playground-b`
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label class="block text-xs font-medium text-slate-700">
            <div class="mb-1">DEMO_1:temp_in</div>
            <input
              v-model="tempInInput"
              class="min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              type="text"
            />
          </label>

          <label class="block text-xs font-medium text-slate-700">
            <div class="mb-1">DEMO_1:temp_out</div>
            <input
              v-model="tempOutInput"
              class="min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              type="text"
            />
          </label>

          <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
            <div class="font-medium text-slate-800">bindingValues</div>
            <div class="mt-1 break-all">
              {{ bindingValuesEnabled ? JSON.stringify(bindingValues) : "{}" }}
            </div>
          </div>

          <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
            <div class="font-medium text-slate-800">演示提示</div>
            <div class="mt-1">先 `Add demo node`，再切 `display` 看实时值。</div>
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
        v-if="!multiInstance"
        class="h-full min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <EditorShell
          :mode="mode"
          :layout="layout"
          :hotkeys="hotkeys"
          :binding-values="bindingValues"
          :store-id="mainStoreId"
        />
      </div>

      <div v-else class="grid h-full min-h-0 gap-3 xl:grid-cols-2">
        <section
          class="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          <div class="border-b border-slate-200 px-3 py-2 text-xs font-medium text-slate-700">
            实例 A · store-id = {{ leftStoreId }}
          </div>
          <div class="min-h-0 flex-1">
            <EditorShell
              class="h-full w-full"
              :mode="mode"
              :layout="layout"
              :hotkeys="hotkeys"
              :binding-values="bindingValues"
              :store-id="leftStoreId"
            />
          </div>
        </section>

        <section
          class="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          <div class="border-b border-slate-200 px-3 py-2 text-xs font-medium text-slate-700">
            实例 B · store-id = {{ rightStoreId }}
          </div>
          <div class="min-h-0 flex-1">
            <EditorShell
              class="h-full w-full"
              :mode="mode"
              :layout="layout"
              :hotkeys="hotkeys"
              :binding-values="bindingValues"
              :store-id="rightStoreId"
            />
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
