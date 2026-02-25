<script setup lang="ts">
import { computed } from "vue";

import CanvasHost from "../canvas/CanvasHost.vue";
import { useEditorStore } from "../stores/editor.store";

const store = useEditorStore();
const nodesCount = computed(() => store.nodes.length);

function onAddDemoNode(): void {
  store.addDemoNode();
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
            class="rounded border px-2 py-1 text-xs text-slate-700"
          >
            {{ m.name }}
          </div>
        </div>
      </aside>

      <main class="min-w-0 flex-1">
        <CanvasHost class="h-full w-full" />
      </main>

      <aside class="w-72 shrink-0 border-l bg-white p-3">
        <div class="text-xs font-semibold text-slate-700">属性</div>
        <div class="mt-2 text-xs text-slate-500">占位</div>
      </aside>
    </div>
  </div>
</template>
