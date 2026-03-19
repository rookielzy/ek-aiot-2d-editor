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
import { useEditorUiRuntime } from "../editorUiRuntimeContext";

const ZOOM_STEP_MULTIPLIER = 1.05;

const props = defineProps<{
  mode: EditorModeValue;
  getPngBlob: (pixelRatio: number) => Promise<Blob>;
  zoomBy: (multiplier: number) => void;
  resetView: () => void;
  fitToWorld: () => void;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodesCount = computed(() => store.nodes.length);
const readonlyMode = computed(() => props.mode !== EditorMode.EDIT);
const shellMessages = computed(() => uiRuntime.messages.shell);
const toolbarMessages = computed(() => uiRuntime.messages.toolbar);
const feedbackMessages = computed(() => uiRuntime.messages.feedback);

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
  setIoMessage({ kind: "success", text: feedbackMessages.value.exportJsonSuccess });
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
    const message =
      error instanceof Error ? error.message : feedbackMessages.value.readFileFailedFallback;
    setIoMessage({
      kind: "error",
      text: truncateMessage(`${feedbackMessages.value.importFailedPrefix}: ${message}`),
    });
    return;
  }

  const parsed = parseEditorDocumentJson(text);
  if (!parsed.ok) {
    setIoMessage({
      kind: "error",
      text: truncateMessage(`${feedbackMessages.value.importFailedPrefix}: ${parsed.error}`),
    });
    return;
  }

  const ok = window.confirm(feedbackMessages.value.importOverwriteConfirm);
  if (!ok) return;

  store.checkpointHistory();
  store.applyDocument(parsed.value);
  setIoMessage({ kind: "success", text: feedbackMessages.value.importSuccess });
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
    setIoMessage({ kind: "success", text: feedbackMessages.value.exportPngSuccess });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : feedbackMessages.value.exportPngFailedFallback;
    setIoMessage({
      kind: "error",
      text: truncateMessage(`${feedbackMessages.value.exportPngFailedFallback}: ${message}`),
    });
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
  <header
    class="flex h-12 items-center justify-between border-b border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3"
  >
    <div class="text-sm font-semibold text-[var(--ek-text-primary)]">
      {{ shellMessages.brand }}
    </div>
    <div class="flex items-center gap-2">
      <div class="text-xs text-[var(--ek-text-muted)]">
        {{ shellMessages.nodesCount }}: {{ nodesCount }}
      </div>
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
              ? 'border-[var(--ek-accent)] bg-[var(--ek-accent)] text-white hover:bg-[var(--ek-accent-hover)]'
              : 'border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]'
          "
          :title="toolbarMessages.select"
          @click="store.setActiveTool(EditorTool.SELECT)"
        >
          {{ toolbarMessages.select }}
        </button>
        <button
          type="button"
          class="rounded border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
          :class="
            store.activeTool === EditorTool.DRAW_PIPE
              ? 'border-[var(--ek-accent)] bg-[var(--ek-accent)] text-white hover:bg-[var(--ek-accent-hover)]'
              : 'border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]'
          "
          :title="toolbarMessages.pipeDraw"
          @click="store.setActiveTool(EditorTool.DRAW_PIPE)"
        >
          {{ toolbarMessages.pipeDraw }}
        </button>
        <button
          type="button"
          class="rounded border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
          :class="
            store.activeTool === EditorTool.EDIT_PIPE
              ? 'border-[var(--ek-accent)] bg-[var(--ek-accent)] text-white hover:bg-[var(--ek-accent-hover)]'
              : 'border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]'
          "
          :title="toolbarMessages.pipeEdit"
          @click="store.setActiveTool(EditorTool.EDIT_PIPE)"
        >
          {{ toolbarMessages.pipeEdit }}
        </button>
        <div
          v-if="store.activeTool === EditorTool.DRAW_PIPE"
          class="rounded bg-[var(--ek-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--ek-text-muted)]"
        >
          Enter/双击完成 / Esc 取消 / Shift：临时自由
        </div>
        <div
          v-if="store.activeTool === EditorTool.EDIT_PIPE"
          class="rounded bg-[var(--ek-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--ek-text-muted)]"
        >
          正交默认 / Shift 临时自由 / 双击线段插点 / 双击点删点 / Esc 回到选择
        </div>
        <button
          type="button"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="!store.canUndo"
          :title="toolbarMessages.undo"
          @click="store.undo()"
        >
          {{ toolbarMessages.undo }}
        </button>
        <button
          type="button"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="!store.canRedo"
          :title="toolbarMessages.redo"
          @click="store.redo()"
        >
          {{ toolbarMessages.redo }}
        </button>
        <button
          type="button"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="store.selectedNodeIds.length === 0"
          :title="toolbarMessages.copy"
          @click="store.copySelectedNodes()"
        >
          {{ toolbarMessages.copy }}
        </button>
        <button
          type="button"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="!store.canPaste"
          :title="toolbarMessages.paste"
          @click="store.pasteClipboard()"
        >
          {{ toolbarMessages.paste }}
        </button>
        <button
          type="button"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="store.selectedNodeIds.length === 0"
          :title="toolbarMessages.delete"
          @click="store.deleteSelectedNodes()"
        >
          {{ toolbarMessages.delete }}
        </button>
      </template>
      <button
        type="button"
        class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]"
        :title="toolbarMessages.zoomIn"
        @click="onZoomIn"
      >
        {{ toolbarMessages.zoomIn }}
      </button>
      <button
        type="button"
        class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]"
        :title="toolbarMessages.zoomOut"
        @click="onZoomOut"
      >
        {{ toolbarMessages.zoomOut }}
      </button>
      <button
        type="button"
        class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]"
        :title="toolbarMessages.resetView"
        @click="props.resetView()"
      >
        {{ toolbarMessages.resetView }}
      </button>
      <button
        type="button"
        class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]"
        :title="toolbarMessages.fitToWorld"
        @click="props.fitToWorld()"
      >
        {{ toolbarMessages.fitToWorld }}
      </button>
      <template v-if="!readonlyMode">
        <button
          type="button"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]"
          @click="onImportJsonClick"
        >
          {{ toolbarMessages.importJson }}
        </button>
        <button
          type="button"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)]"
          @click="onExportJson"
        >
          {{ toolbarMessages.exportJson }}
        </button>
      </template>
      <select
        class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-2 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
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
        class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="exportingPng"
        @click="onExportPng"
      >
        {{ toolbarMessages.exportPng }}
      </button>
      <button
        v-if="!readonlyMode"
        type="button"
        class="rounded bg-[var(--ek-accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--ek-accent-hover)]"
        @click="onAddDemoNode"
      >
        Add demo node
      </button>
      <div
        v-if="ioMessage"
        class="ml-2 max-w-80 truncate text-[11px] font-medium"
        :class="ioMessage.kind === 'error' ? 'text-[var(--ek-danger)]' : 'text-[var(--ek-success)]'"
        :title="ioMessage.text"
      >
        {{ ioMessage.text }}
      </div>
    </div>
  </header>
</template>
