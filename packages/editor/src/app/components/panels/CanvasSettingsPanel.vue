<script setup lang="ts">
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { CanvasSizeMode } from "../../../types/schema";

defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();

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

function onSnappingEnabledChange(event: Event): void {
  store.setSnappingEnabled((event.target as HTMLInputElement).checked);
}

function onSnappingThresholdInput(event: Event): void {
  const threshold = Number((event.target as HTMLInputElement).value);
  store.setSnappingThresholdPx(threshold);
}
</script>

<template>
  <div class="text-xs font-semibold text-slate-700">画布设置</div>

  <div class="mt-2 space-y-3 text-xs text-slate-700" :class="!editable ? 'opacity-60' : ''">
    <label class="block">
      <div class="text-slate-600">尺寸模式</div>
      <select
        class="mt-1 w-full rounded border px-2 py-1"
        :value="store.canvas.sizeMode"
        :disabled="!editable"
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
          :disabled="!editable"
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
          :disabled="!editable"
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
        :disabled="!editable"
        :value="store.canvas.backgroundColor"
        @input="onBackgroundColorChange"
      />
    </label>

    <div class="rounded border p-2">
      <label class="flex items-center justify-between">
        <div class="text-slate-600">网格</div>
        <input
          type="checkbox"
          :disabled="!editable"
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
            :disabled="!editable"
            :value="store.canvas.grid.size"
            @input="onGridSizeInput"
          />
        </label>
        <label class="block">
          <div class="text-slate-600">颜色</div>
          <input
            class="mt-1 h-8 w-full rounded border px-2 py-1"
            type="color"
            :disabled="!editable"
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
            :disabled="!editable"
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
            :disabled="!editable"
            :value="store.canvas.grid.strokeWidth"
            @input="onGridStrokeWidthInput"
          />
        </label>
      </div>
    </div>

    <div class="rounded border p-2">
      <label class="flex items-center justify-between">
        <div class="text-slate-600">吸附</div>
        <input
          type="checkbox"
          :disabled="!editable"
          :checked="store.snapping.enabled"
          @change="onSnappingEnabledChange"
        />
      </label>

      <label class="mt-2 block">
        <div class="text-slate-600">阈值（px）</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="number"
          min="1"
          max="32"
          :disabled="!editable"
          :value="store.snapping.thresholdPx"
          @input="onSnappingThresholdInput"
        />
      </label>

      <div class="pt-2 text-[11px] text-slate-500">
        拖拽节点 / 绘制管道点位 / 拖拽管道拐点时生效；默认关闭
      </div>
      <div class="pt-1 text-[11px] text-slate-500">
        网格吸附依赖“网格”已开启；对象吸附支持节点 bbox 边/中线（管道点位不吸附管道）
      </div>
      <div class="pt-1 text-[11px] text-slate-500">业务测点文本不参与吸附边界</div>
    </div>
  </div>
</template>
