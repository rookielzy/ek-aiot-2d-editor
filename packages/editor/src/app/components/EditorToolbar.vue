<script setup lang="ts">
import { computed, ref } from "vue";

import { useEditorScopedStore } from "../../stores/editorStoreContext";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
} from "../../types/interaction";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import { downloadBlob, downloadJson } from "../utils/download";
import { buildExportFilename, buildPngFilename } from "../utils/filename";

const ZOOM_STEP_MULTIPLIER = 1.05;

const props = defineProps<{
  mode: EditorModeValue;
  getPngBlob: (pixelRatio: number) => Promise<Blob>;
  zoomBy: (multiplier: number) => void;
  resetView: () => void;
  fitToWorld: () => void;
}>();

const store = useEditorScopedStore();
const nodesCount = computed(() => store.nodes.length);
const readonlyMode = computed(() => props.mode !== EditorMode.EDIT);

const pngPixelRatio = ref<number>(2);
const exportingPng = ref(false);

type IoMessage = { kind: "success" | "error"; text: string };

const ioMessage = ref<IoMessage | null>(null);
const importInputRef = ref<HTMLInputElement | null>(null);

function setIoMessage(message: IoMessage): void {
  ioMessage.value = message;
}

function clearIoMessage(): void {
  ioMessage.value = null;
}

function truncateMessage(text: string): string {
  const limit = 160;
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
}

function onExportJson(): void {
  clearIoMessage();
  const doc = store.exportDocument();
  const json = JSON.stringify(doc, null, 2);
  downloadJson(buildExportFilename(), json);
  setIoMessage({ kind: "success", text: "已导出 JSON" });
}

function onImportJsonClick(): void {
  clearIoMessage();
  importInputRef.value?.click();
}

async function onImportFileChange(event: Event): Promise<void> {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const file = target.files?.[0] ?? null;
  target.value = "";

  if (!file) return;

  let text = "";
  try {
    text = await file.text();
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法读取文件";
    setIoMessage({ kind: "error", text: truncateMessage(`导入失败：${message}`) });
    return;
  }

  const parsed = parseEditorDocumentJson(text);
  if (!parsed.ok) {
    setIoMessage({ kind: "error", text: truncateMessage(`导入失败：${parsed.error}`) });
    return;
  }

  const ok = window.confirm("导入会覆盖当前画布与节点，是否继续？");
  if (!ok) return;

  store.checkpointHistory();
  store.applyDocument(parsed.value);
  setIoMessage({ kind: "success", text: "导入成功" });
}

function onPngPixelRatioChange(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value);
  if (value === 1 || value === 2 || value === 3) pngPixelRatio.value = value;
}

async function onExportPng(): Promise<void> {
  clearIoMessage();
  exportingPng.value = true;
  try {
    const blob = await props.getPngBlob(pngPixelRatio.value);
    downloadBlob(buildPngFilename(), blob);
    setIoMessage({ kind: "success", text: "已导出 PNG" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "导出失败";
    setIoMessage({ kind: "error", text: truncateMessage(`导出失败：${message}`) });
  } finally {
    exportingPng.value = false;
  }
}

function onAddDemoNode(): void {
  store.addDemoNode();
}

function onZoomIn(): void {
  props.zoomBy(ZOOM_STEP_MULTIPLIER);
}

function onZoomOut(): void {
  props.zoomBy(1 / ZOOM_STEP_MULTIPLIER);
}
</script>

<template>
  <header class="flex h-12 items-center justify-between border-b bg-white px-3">
    <div class="text-sm font-semibold text-slate-900">2D Editor</div>
    <div class="flex items-center gap-2">
      <div class="text-xs text-slate-500">Nodes: {{ nodesCount }}</div>
      <input
        v-if="!readonlyMode"
        ref="importInputRef"
        class="hidden"
        type="file"
        accept=".json,application/json"
        @change="onImportFileChange"
      />
      <template v-if="!readonlyMode">
        <button
          type="button"
          class="rounded border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
          :class="
            store.activeTool === EditorTool.SELECT
              ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
              : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
          "
          title="选择"
          @click="store.setActiveTool(EditorTool.SELECT)"
        >
          选择
        </button>
        <button
          type="button"
          class="rounded border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
          :class="
            store.activeTool === EditorTool.DRAW_PIPE
              ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
              : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
          "
          title="管道（绘制）"
          @click="store.setActiveTool(EditorTool.DRAW_PIPE)"
        >
          管道
        </button>
        <button
          type="button"
          class="rounded border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
          :class="
            store.activeTool === EditorTool.EDIT_PIPE
              ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
              : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
          "
          title="管道（编辑）"
          @click="store.setActiveTool(EditorTool.EDIT_PIPE)"
        >
          编辑
        </button>
        <div
          v-if="store.activeTool === EditorTool.DRAW_PIPE"
          class="rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
        >
          Enter/双击完成 / Esc 取消 / Shift：临时自由
        </div>
        <div
          v-if="store.activeTool === EditorTool.EDIT_PIPE"
          class="rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
        >
          正交默认 / Shift 临时自由 / 双击线段插点 / 双击点删点 / Esc 回到选择
        </div>
        <button
          type="button"
          class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="!store.canUndo"
          title="撤销 (Ctrl/⌘+Z)"
          @click="store.undo()"
        >
          撤销
        </button>
        <button
          type="button"
          class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="!store.canRedo"
          title="重做 (Ctrl+Y / Ctrl+Shift+Z / ⇧⌘Z)"
          @click="store.redo()"
        >
          重做
        </button>
        <button
          type="button"
          class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="store.selectedNodeIds.length === 0"
          title="复制 (Ctrl/⌘+C)"
          @click="store.copySelectedNodes()"
        >
          复制
        </button>
        <button
          type="button"
          class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="!store.canPaste"
          title="粘贴 (Ctrl/⌘+V)"
          @click="store.pasteClipboard()"
        >
          粘贴
        </button>
        <button
          type="button"
          class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="store.selectedNodeIds.length === 0"
          title="删除 (Delete)"
          @click="store.deleteSelectedNodes()"
        >
          删除
        </button>
      </template>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
        title="放大"
        @click="onZoomIn"
      >
        放大
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
        title="缩小"
        @click="onZoomOut"
      >
        缩小
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
        title="重置视角"
        @click="props.resetView()"
      >
        重置视角
      </button>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
        title="适配画布"
        @click="props.fitToWorld()"
      >
        适配画布
      </button>
      <template v-if="!readonlyMode">
        <button
          type="button"
          class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
          @click="onImportJsonClick"
        >
          导入 JSON
        </button>
        <button
          type="button"
          class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
          @click="onExportJson"
        >
          导出 JSON
        </button>
      </template>
      <select
        class="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        :value="pngPixelRatio"
        :disabled="exportingPng"
        @change="onPngPixelRatioChange"
      >
        <option :value="1">PNG x1</option>
        <option :value="2">PNG x2</option>
        <option :value="3">PNG x3</option>
      </select>
      <button
        type="button"
        class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="exportingPng"
        @click="onExportPng"
      >
        导出 PNG
      </button>
      <button
        v-if="!readonlyMode"
        type="button"
        class="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
        @click="onAddDemoNode"
      >
        Add demo node
      </button>
      <div
        v-if="ioMessage"
        class="ml-2 max-w-80 truncate text-[11px] font-medium"
        :class="ioMessage.kind === 'error' ? 'text-rose-600' : 'text-emerald-600'"
        :title="ioMessage.text"
      >
        {{ ioMessage.text }}
      </div>
    </div>
  </header>
</template>
