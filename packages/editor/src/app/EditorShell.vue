<script setup lang="ts">
import { computed } from "vue";

import CanvasHost from "../canvas/CanvasHost.vue";
import { setMaterialDragPayload } from "../materials/dnd";
import { useEditorStore } from "../stores/editor.store";
import { CanvasSizeMode, type MaterialItem } from "../types/schema";

const store = useEditorStore();
const nodesCount = computed(() => store.nodes.length);

function onAddDemoNode(): void {
  store.addDemoNode();
}

function onCanvasSizeModeChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value === CanvasSizeMode.FIT) store.setCanvasSizeMode(CanvasSizeMode.FIT);
  if (value === CanvasSizeMode.FIXED) store.setCanvasSizeMode(CanvasSizeMode.FIXED);
}

function onFixedWidthInput(event: Event): void {
  const width = Number((event.target as HTMLInputElement).value);
  store.setCanvasFixedSize(width, store.canvas.fixedSize.height);
}

function onFixedHeightInput(event: Event): void {
  const height = Number((event.target as HTMLInputElement).value);
  store.setCanvasFixedSize(store.canvas.fixedSize.width, height);
}

function onBackgroundColorChange(event: Event): void {
  store.setCanvasBackgroundColor((event.target as HTMLInputElement).value);
}

function onGridEnabledChange(event: Event): void {
  store.setGridEnabled((event.target as HTMLInputElement).checked);
}

function onGridSizeInput(event: Event): void {
  const size = Number((event.target as HTMLInputElement).value);
  store.setGridSize(size);
}

function onGridColorChange(event: Event): void {
  store.setGridColor((event.target as HTMLInputElement).value);
}

function onGridOpacityInput(event: Event): void {
  const opacity = Number((event.target as HTMLInputElement).value);
  store.setGridOpacity(opacity);
}

function onGridStrokeWidthInput(event: Event): void {
  const strokeWidth = Number((event.target as HTMLInputElement).value);
  store.setGridStrokeWidth(strokeWidth);
}

function onMaterialDragStart(material: MaterialItem, event: DragEvent): void {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return;
  setMaterialDragPayload({ dataTransfer, materialType: material.type });
}
</script>

<template>
  <div class="flex h-full w-full flex-col">
    <header class="flex h-12 items-center justify-between border-b bg-white px-3">
      <div class="text-sm font-semibold text-slate-900">2D Editor</div>
      <div class="flex items-center gap-2">
        <div class="text-xs text-slate-500">Nodes: {{ nodesCount }}</div>
        <button
          type="button"
          class="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          @click="onAddDemoNode"
        >
          Add demo node
        </button>
      </div>
    </header>

    <div class="flex min-h-0 flex-1 overflow-hidden bg-slate-50">
      <aside class="w-60 shrink-0 border-r bg-white p-3">
        <div class="text-xs font-semibold text-slate-700">物料</div>
        <div class="mt-2 space-y-1">
          <div
            v-for="m in store.materials"
            :key="m.type"
            class="cursor-grab rounded border px-2 py-1 text-xs text-slate-700 active:cursor-grabbing"
            draggable="true"
            @dragstart="onMaterialDragStart(m, $event)"
          >
            <div class="flex items-center gap-2">
              <img
                v-if="m.thumbnail"
                :src="m.thumbnail"
                :alt="m.name"
                class="h-6 w-6 shrink-0 rounded object-contain"
                draggable="false"
              />
              <div class="min-w-0 flex-1 truncate">
                {{ m.name }}
              </div>
            </div>
          </div>
        </div>
      </aside>

      <main class="min-w-0 flex-1">
        <CanvasHost class="h-full w-full" />
      </main>

      <aside class="w-72 shrink-0 overflow-auto border-l bg-white p-3">
        <div class="text-xs font-semibold text-slate-700">画布设置</div>

        <div class="mt-2 space-y-3 text-xs text-slate-700">
          <label class="block">
            <div class="text-slate-600">尺寸模式</div>
            <select
              class="mt-1 w-full rounded border px-2 py-1"
              :value="store.canvas.sizeMode"
              @change="onCanvasSizeModeChange"
            >
              <option :value="CanvasSizeMode.FIT">自适应</option>
              <option :value="CanvasSizeMode.FIXED">固定</option>
            </select>
          </label>

          <div v-if="store.canvas.sizeMode === CanvasSizeMode.FIXED" class="grid grid-cols-2 gap-2">
            <label class="block">
              <div class="text-slate-600">宽</div>
              <input
                class="mt-1 w-full rounded border px-2 py-1"
                type="number"
                min="1"
                :value="store.canvas.fixedSize.width"
                @input="onFixedWidthInput"
              />
            </label>
            <label class="block">
              <div class="text-slate-600">高</div>
              <input
                class="mt-1 w-full rounded border px-2 py-1"
                type="number"
                min="1"
                :value="store.canvas.fixedSize.height"
                @input="onFixedHeightInput"
              />
            </label>
          </div>

          <label class="block">
            <div class="text-slate-600">背景色</div>
            <input
              class="mt-1 h-8 w-full rounded border px-2 py-1"
              type="color"
              :value="store.canvas.backgroundColor"
              @input="onBackgroundColorChange"
            />
          </label>

          <div class="rounded border p-2">
            <label class="flex items-center justify-between">
              <div class="text-slate-600">网格</div>
              <input
                type="checkbox"
                :checked="store.canvas.grid.enabled"
                @change="onGridEnabledChange"
              />
            </label>

            <div class="mt-2 grid grid-cols-2 gap-2">
              <label class="block">
                <div class="text-slate-600">间距</div>
                <input
                  class="mt-1 w-full rounded border px-2 py-1"
                  type="number"
                  min="4"
                  :value="store.canvas.grid.size"
                  @input="onGridSizeInput"
                />
              </label>
              <label class="block">
                <div class="text-slate-600">颜色</div>
                <input
                  class="mt-1 h-8 w-full rounded border px-2 py-1"
                  type="color"
                  :value="store.canvas.grid.color"
                  @input="onGridColorChange"
                />
              </label>
              <label class="block">
                <div class="text-slate-600">透明度</div>
                <input
                  class="mt-1 w-full rounded border px-2 py-1"
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  :value="store.canvas.grid.opacity"
                  @input="onGridOpacityInput"
                />
              </label>
              <label class="block">
                <div class="text-slate-600">线宽</div>
                <input
                  class="mt-1 w-full rounded border px-2 py-1"
                  type="number"
                  min="1"
                  step="1"
                  :value="store.canvas.grid.strokeWidth"
                  @input="onGridStrokeWidthInput"
                />
              </label>
            </div>
          </div>
        </div>

        <div class="mt-6 text-xs font-semibold text-slate-700">属性</div>
        <div class="mt-2 text-xs text-slate-500">占位</div>
      </aside>
    </div>
  </div>
</template>
