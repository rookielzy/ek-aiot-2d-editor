<script setup lang="ts">
import { computed } from "vue";

import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import type { AlignKind, DistributeKind, MatchSizeKind } from "../../../stores/editor/geometryOps";

const props = defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();

const canAlign = computed(() => props.editable && store.selectedNodeIds.length >= 2);
const canDistribute = computed(() => props.editable && store.selectedNodeIds.length >= 3);
const canMatchSize = computed(() => props.editable && store.selectedNodeIds.length >= 2);
const selectedNodes = computed(() => {
  const selectedIds = new Set(store.selectedNodeIds);
  return store.nodes.filter((node) => selectedIds.has(node.id));
});
const canBatchVisibility = computed(() => props.editable && selectedNodes.value.length >= 2);
const allSelectedVisible = computed(
  () => canBatchVisibility.value && selectedNodes.value.every((node) => node.visual.visible),
);
const allSelectedHidden = computed(
  () => canBatchVisibility.value && selectedNodes.value.every((node) => !node.visual.visible),
);

function align(kind: AlignKind): void {
  if (!canAlign.value) return;
  store.alignSelectedNodes({ kind });
}

function distribute(kind: DistributeKind): void {
  if (!canDistribute.value) return;
  store.distributeSelectedNodes({ kind });
}

function matchSize(kind: MatchSizeKind): void {
  if (!canMatchSize.value) return;
  store.matchSelectedSizes({ kind });
}

function sendToBack(): void {
  if (!props.editable) return;
  store.sendSelectedToBack();
}

function sendBackward(): void {
  if (!props.editable) return;
  store.sendSelectedBackward();
}

function bringForward(): void {
  if (!props.editable) return;
  store.bringSelectedForward();
}

function bringToFront(): void {
  if (!props.editable) return;
  store.bringSelectedToFront();
}

function showSelected(): void {
  if (!canBatchVisibility.value) return;
  store.setSelectedNodesVisible(true);
}

function hideSelected(): void {
  if (!canBatchVisibility.value) return;
  store.setSelectedNodesVisible(false);
}
</script>

<template>
  <div class="text-xs font-semibold text-slate-700">多选</div>
  <div class="text-xs text-slate-500">已选 {{ store.selectedNodeIds.length }} 个图元</div>

  <div class="pt-2 text-xs font-semibold text-slate-700">对齐</div>

  <div class="grid grid-cols-3 gap-2">
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canAlign"
      @click="align('left')"
    >
      左
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canAlign"
      @click="align('hcenter')"
    >
      水平中
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canAlign"
      @click="align('right')"
    >
      右
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canAlign"
      @click="align('top')"
    >
      上
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canAlign"
      @click="align('vcenter')"
    >
      垂直中
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canAlign"
      @click="align('bottom')"
    >
      下
    </button>
  </div>

  <div class="pt-2 text-xs font-semibold text-slate-700">分布</div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canDistribute"
      @click="distribute('hspace')"
    >
      水平间距
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canDistribute"
      @click="distribute('vspace')"
    >
      垂直间距
    </button>
  </div>

  <div class="pt-2 text-xs font-semibold text-slate-700">尺寸</div>

  <div class="grid grid-cols-3 gap-2">
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canMatchSize"
      @click="matchSize('width')"
    >
      等宽
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canMatchSize"
      @click="matchSize('height')"
    >
      等高
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canMatchSize"
      @click="matchSize('both')"
    >
      等宽高
    </button>
  </div>

  <div class="pt-2 text-xs font-semibold text-slate-700">图层</div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!props.editable"
      @click="sendToBack"
    >
      置底
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!props.editable"
      @click="sendBackward"
    >
      下移
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!props.editable"
      @click="bringForward"
    >
      上移
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!props.editable"
      @click="bringToFront"
    >
      置顶
    </button>
  </div>

  <div class="pt-2 text-xs font-semibold text-slate-700">可见性</div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canBatchVisibility || allSelectedVisible"
      @click="showSelected"
    >
      显示
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!canBatchVisibility || allSelectedHidden"
      @click="hideSelected"
    >
      隐藏
    </button>
  </div>

  <div class="pt-2 text-[11px] text-slate-500">至少 3 个图元；按未旋转框等间距分布</div>
  <div class="pt-2 text-[11px] text-slate-500">至少 2 个图元；等宽/等高取集合最大尺寸</div>
  <div class="pt-2 text-[11px] text-slate-500">
    图片/多边形等图元：等宽/等高保持比例；等宽高直接匹配尺寸
  </div>
  <div class="pt-2 text-[11px] text-slate-500">旋转节点按未旋转框对齐</div>
  <div class="pt-2 text-[11px] text-slate-500">
    多选图层：置顶/置底按当前渲染顺序保留选中集合内部顺序
  </div>
  <div class="pt-2 text-[11px] text-slate-500">
    上移/下移：按相邻交换移动一步；连续选中块整体移动一步
  </div>
  <div class="pt-2 text-[11px] text-slate-500">
    批量显隐：隐藏后保留选中，可用“显示”或 Shift+H 恢复
  </div>
</template>
