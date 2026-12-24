<script setup lang="ts">
import {
  exportFrames,
  type FrameSettings,
  parseStillSource,
  stillPngFilename,
  stillPngOptions,
  type ExportPngOptions,
  exportProjectPackage,
  readProjectImage,
  importProjectFile,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { computed, ref, onBeforeUnmount, watch } from "vue";

import { useEditorScopedStore } from "../../stores/editorStoreContext";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
} from "../../types/interaction";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import { downloadBlob, downloadJson } from "../utils/download";
import { buildExportFilename, buildPngFilename } from "../utils/filename";
import { editorUiClassNames as ui } from "../editorUiClassNames";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../../components/ui/dropdown-menu";

import ToolbarAvailability from "./ToolbarAvailability.vue";

const ZOOM_STEP_MULTIPLIER = 1.05;

const props = defineProps<{
  mode: EditorModeValue;
  allowSimulation?: boolean;
  showViewControls?: boolean;
  getPngBlob: (pixelRatio: number, request?: ExportPngOptions) => Promise<Blob>;
  zoomBy: (multiplier: number) => void;
  resetView: () => void;
  fitToWorld: () => void;
}>();

const emit = defineEmits<{
  project: [items: MaterialItem[]];
  openDataSources: [];
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodesCount = computed(() => store.nodes.length);
const readonlyMode = computed(() => props.mode !== EditorMode.EDIT);
const shellMessages = computed(() => uiRuntime.messages.shell);
const toolbarMessages = computed(() => uiRuntime.messages.toolbar);
const feedbackMessages = computed(() => uiRuntime.messages.feedback);

const pngPixelRatio = ref<number>(2);
const pngSource = ref("current"),
  pngTime = ref(0),
  transparent = ref(false);
const job = ref<AbortController>();
const exportingPng = computed(() => !!job.value);
const scenarios = computed(() =>
  props.allowSimulation && props.mode !== EditorMode.DISPLAY
    ? (store.canvas.motion?.scenarios ?? [])
    : [],
);
const simulationSelected = computed(() =>
  scenarios.value.some((s) => "simulation:" + s.name === pngSource.value),
);
const choice = computed(() => parseStillSource(pngSource.value, pngTime.value, scenarios.value));

const format = ref<"png" | FrameSettings["format"]>("png");
const animation = computed(() => simulationSelected.value && format.value !== "png");
const end = ref(1000),
  fps = ref(10),
  loops = ref(1),
  progress = ref("");
onBeforeUnmount(cancelPng);
watch(() => [props.mode, props.allowSimulation], cancelPng);
function cancelPng() {
  job.value?.abort();
  job.value = undefined;
}

type IoMessage = { kind: "success" | "error"; text: string };

const ioMessage = ref<IoMessage | null>(null);
const projectInput = ref<HTMLInputElement | null>(null);
const importInputRef = ref<HTMLInputElement | null>(null);
const toolbarToolButtonActiveClass =
  "rounded border border-[var(--ek-accent)] bg-[var(--ek-accent)] px-3 py-1.5 text-xs font-medium text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60";
const toolbarHintClass =
  "rounded bg-[var(--ek-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--ek-text-muted)]";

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

type ToolbarActionResult =
  | ReturnType<typeof store.undo>
  | ReturnType<typeof store.copySelectedNodes>
  | ReturnType<typeof store.pasteClipboard>
  | ReturnType<typeof store.deleteSelectedNodes>;

function onPaste() {
  clearIoMessage();
  const result = store.pasteClipboard();
  if (result.status === "failed")
    setIoMessage({ kind: "error", text: truncateMessage(result.message) });
  if (result.status !== "changed") return;
  const missing = [
    ...(result.output?.missingMaterialRefs ?? []),
    ...(result.output?.missingTemplateRefs ?? []),
  ];
  if (missing.length)
    setIoMessage({
      kind: "error",
      text: toolbarMessages.value.missingProject + " · " + missing.join(", "),
    });
}
function runEditorAction(action: () => ToolbarActionResult): void {
  clearIoMessage();
  const result = action();
  if (result.status === "failed") {
    setIoMessage({ kind: "error", text: truncateMessage(result.message) });
  }
}

function onViewAction(action: () => void): void {
  clearIoMessage();
  try {
    action();
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : feedbackMessages.value.exportPngUnknownDetail;
    setIoMessage({
      kind: "error",
      text: truncateMessage(`${feedbackMessages.value.exportPngFailedFallback}: ${detail}`),
    });
  }
}

function onExportJson(): void {
  clearIoMessage();
  try {
    const doc = store.exportDocument();
    downloadJson(buildExportFilename(), JSON.stringify(doc, null, 2));
    setIoMessage({ kind: "success", text: feedbackMessages.value.exportJsonSuccess });
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : feedbackMessages.value.exportJsonUnknownDetail;
    setIoMessage({
      kind: "error",
      text: truncateMessage(`${feedbackMessages.value.exportJsonFailedFallback}: ${detail}`),
    });
  }
}

async function onExportProject() {
  try {
    const data = await exportProjectPackage(
      store.exportDocument(),
      store.materials,
      readProjectImage,
    );
    downloadJson(buildExportFilename().replace(/\.json$/, ".ekproject"), data);
    setIoMessage({ kind: "success", text: toolbarMessages.value.exportProject });
  } catch (error) {
    setIoMessage({
      kind: "error",
      text: truncateMessage(toolbarMessages.value.exportProject + " · " + String(error)),
    });
  }
}
async function onProjectFile(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const issues = await importProjectFile(
      file,
      store,
      () => store.materials,
      () =>
        projectInput.value?.isConnected === true &&
        !readonlyMode.value &&
        window.confirm(feedbackMessages.value.importOverwriteConfirm),
      (items) => emit("project", items),
      (ids) => store.setSelectedNodeIds(ids),
    );
    if (issues)
      setIoMessage(
        issues.length
          ? {
              kind: "error",
              text: toolbarMessages.value.missingProject + " · " + issues.join(", "),
            }
          : { kind: "success", text: feedbackMessages.value.importSuccess },
      );
  } catch (error) {
    setIoMessage({
      kind: "error",
      text: truncateMessage(feedbackMessages.value.importFailedPrefix + " · " + String(error)),
    });
  }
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

  const result = store.importDocument(parsed.value);
  if (result.status !== "failed") {
    setIoMessage({ kind: "success", text: feedbackMessages.value.importSuccess });
    return;
  }

  setIoMessage({
    kind: "error",
    text: truncateMessage(`${feedbackMessages.value.importFailedPrefix}: ${result.message}`),
  });
}

function onPngPixelRatioChange(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value);
  if (value === 1 || value === 2 || value === 3) pngPixelRatio.value = value;
}

async function onExportPng(): Promise<void> {
  if (!choice.value) return;
  clearIoMessage();
  const controller = new AbortController();
  job.value = controller;
  try {
    const request = stillPngOptions(
      store.document,
      choice.value,
      transparent.value,
      pngPixelRatio.value,
      controller.signal,
    );

    progress.value = "";
    const blob =
      format.value !== "png" && request.source === "simulation"
        ? await exportFrames(
            request,
            {
              format: format.value,
              end: end.value,
              fps: fps.value,
              loops: loops.value,
            },
            (frame) => props.getPngBlob(pngPixelRatio.value, frame),
            (done, total) => {
              progress.value = done + "/" + total;
            },
          )
        : await props.getPngBlob(pngPixelRatio.value, request);
    if (controller.signal.aborted) return;
    downloadBlob(
      animation.value
        ? "simulation." + format.value
        : stillPngFilename(buildPngFilename(), request),
      blob,
    );
    setIoMessage({
      kind: "success",
      text: animation.value
        ? toolbarMessages.value.frameSaved
        : request.source === "current"
          ? feedbackMessages.value.exportPngSuccess
          : toolbarMessages.value.pngSaved,
    });
  } catch (error) {
    if (controller.signal.aborted) return;
    const message =
      error instanceof Error ? error.message : feedbackMessages.value.exportPngUnknownDetail;
    setIoMessage({
      kind: "error",
      text: truncateMessage(`${feedbackMessages.value.exportPngFailedFallback}: ${message}`),
    });
  } finally {
    if (!controller.signal.aborted) job.value = undefined;
  }
}

function onZoomIn(): void {
  onViewAction(() => props.zoomBy(ZOOM_STEP_MULTIPLIER));
}

function onZoomOut(): void {
  onViewAction(() => props.zoomBy(1 / ZOOM_STEP_MULTIPLIER));
}
</script>

<template>
  <header
    class="flex min-h-12 flex-wrap items-center gap-2 justify-between border-b border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3"
  >
    <div class="text-sm font-semibold text-[var(--ek-text-primary)]">
      {{ shellMessages.brand }}
    </div>
    <div class="flex min-w-0 flex-wrap items-center gap-2">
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
      <input
        v-if="!readonlyMode"
        ref="projectInput"
        hidden
        type="file"
        accept=".ekproject"
        @change="onProjectFile"
      />
      <template v-if="!readonlyMode">
        <button
          type="button"
          :class="
            store.activeTool === EditorTool.SELECT
              ? toolbarToolButtonActiveClass
              : ui.buttonSecondaryToolbar
          "
          :aria-pressed="store.activeTool === EditorTool.SELECT"
          :title="toolbarMessages.select"
          @click="store.setActiveTool(EditorTool.SELECT)"
        >
          {{ toolbarMessages.select }}
        </button>
        <button
          type="button"
          :class="
            store.activeTool === EditorTool.DRAW_PIPE
              ? toolbarToolButtonActiveClass
              : ui.buttonSecondaryToolbar
          "
          :aria-pressed="store.activeTool === EditorTool.DRAW_PIPE"
          :title="toolbarMessages.pipeDraw"
          @click="store.setActiveTool(EditorTool.DRAW_PIPE)"
        >
          {{ toolbarMessages.pipeDraw }}
        </button>
        <button
          type="button"
          :class="
            store.activeTool === EditorTool.EDIT_PIPE
              ? toolbarToolButtonActiveClass
              : ui.buttonSecondaryToolbar
          "
          :aria-pressed="store.activeTool === EditorTool.EDIT_PIPE"
          :title="toolbarMessages.pipeEdit"
          @click="store.setActiveTool(EditorTool.EDIT_PIPE)"
        >
          {{ toolbarMessages.pipeEdit }}
        </button>
        <button
          type="button"
          :class="
            store.activeTool === EditorTool.CONNECT_TOPOLOGY
              ? toolbarToolButtonActiveClass
              : ui.buttonSecondaryToolbar
          "
          :aria-pressed="store.activeTool === EditorTool.CONNECT_TOPOLOGY"
          :title="toolbarMessages.topologyConnect"
          @click="store.setActiveTool(EditorTool.CONNECT_TOPOLOGY)"
        >
          {{ toolbarMessages.topologyConnect }}
        </button>
        <div v-if="store.activeTool === EditorTool.DRAW_PIPE" :class="toolbarHintClass">
          {{ toolbarMessages.drawPipeHint }}
        </div>
        <div v-if="store.activeTool === EditorTool.EDIT_PIPE" :class="toolbarHintClass">
          {{ toolbarMessages.editPipeHint }}
        </div>
        <div v-if="store.activeTool === EditorTool.CONNECT_TOPOLOGY" :class="toolbarHintClass">
          {{ toolbarMessages.topologyConnectHint }}
        </div>
        <ToolbarAvailability :disabled="!store.canUndo" :reason="toolbarMessages.noUndo">
          <button
            type="button"
            :class="ui.buttonSecondaryToolbar"
            :disabled="!store.canUndo"
            :title="!store.canUndo ? toolbarMessages.noUndo : toolbarMessages.undo"
            @click="runEditorAction(() => store.undo())"
          >
            {{ toolbarMessages.undo }}
          </button>
        </ToolbarAvailability>
        <ToolbarAvailability :disabled="!store.canRedo" :reason="toolbarMessages.noRedo">
          <button
            type="button"
            :class="ui.buttonSecondaryToolbar"
            :disabled="!store.canRedo"
            :title="!store.canRedo ? toolbarMessages.noRedo : toolbarMessages.redo"
            @click="runEditorAction(() => store.redo())"
          >
            {{ toolbarMessages.redo }}
          </button>
        </ToolbarAvailability>
        <ToolbarAvailability
          :disabled="store.selectedNodeIds.length === 0"
          :reason="toolbarMessages.noSelection"
        >
          <button
            type="button"
            :class="ui.buttonSecondaryToolbar"
            :disabled="store.selectedNodeIds.length === 0"
            :title="
              store.selectedNodeIds.length === 0
                ? toolbarMessages.noSelection
                : toolbarMessages.copy
            "
            @click="runEditorAction(() => store.copySelectedNodes())"
          >
            {{ toolbarMessages.copy }}
          </button>
        </ToolbarAvailability>
        <ToolbarAvailability :disabled="!store.canPaste" :reason="toolbarMessages.emptyClipboard">
          <button
            type="button"
            :class="ui.buttonSecondaryToolbar"
            :disabled="!store.canPaste"
            :title="!store.canPaste ? toolbarMessages.emptyClipboard : toolbarMessages.paste"
            @click="onPaste"
          >
            {{ toolbarMessages.paste }}
          </button>
        </ToolbarAvailability>
        <ToolbarAvailability
          :disabled="store.selectedNodeIds.length === 0"
          :reason="toolbarMessages.noSelection"
        >
          <button
            type="button"
            :class="ui.buttonSecondaryToolbar"
            :disabled="store.selectedNodeIds.length === 0"
            :title="
              store.selectedNodeIds.length === 0
                ? toolbarMessages.noSelection
                : toolbarMessages.delete
            "
            @click="runEditorAction(() => store.deleteSelectedNodes())"
          >
            {{ toolbarMessages.delete }}
          </button>
        </ToolbarAvailability>
        <button
          type="button"
          :class="ui.buttonSecondaryToolbar"
          :title="toolbarMessages.dataSources"
          @click="emit('openDataSources')"
        >
          {{ toolbarMessages.dataSources }}
        </button>
      </template>
      <template v-if="props.showViewControls !== false">
        <button
          type="button"
          :class="ui.buttonSecondaryToolbar"
          :title="toolbarMessages.zoomIn"
          @click="onZoomIn"
        >
          {{ toolbarMessages.zoomIn }}
        </button>
        <button
          type="button"
          :class="ui.buttonSecondaryToolbar"
          :title="toolbarMessages.zoomOut"
          @click="onZoomOut"
        >
          {{ toolbarMessages.zoomOut }}
        </button>
        <button
          type="button"
          :class="ui.buttonSecondaryToolbar"
          :title="toolbarMessages.resetView"
          @click="onViewAction(props.resetView)"
        >
          {{ toolbarMessages.resetView }}
        </button>
        <button
          type="button"
          :class="ui.buttonSecondaryToolbar"
          :title="toolbarMessages.fitToWorld"
          @click="onViewAction(props.fitToWorld)"
        >
          {{ toolbarMessages.fitToWorld }}
        </button>
      </template>
      <DropdownMenu v-if="!readonlyMode">
        <DropdownMenuTrigger as-child>
          <button type="button" :class="ui.buttonSecondaryToolbar">
            {{ toolbarMessages.document }}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent class="ek-shell-document-menu" :side-offset="4" align="end">
          <DropdownMenuItem as-child @select="onImportJsonClick">
            <button type="button">{{ toolbarMessages.importJson }}</button>
          </DropdownMenuItem>
          <DropdownMenuItem as-child @select="onExportJson">
            <button type="button">{{ toolbarMessages.exportJson }}</button>
          </DropdownMenuItem>
          <DropdownMenuItem as-child @select="projectInput?.click()"
            ><button type="button">{{ toolbarMessages.importProject }}</button></DropdownMenuItem
          >
          <DropdownMenuItem as-child @select="onExportProject"
            ><button type="button">{{ toolbarMessages.exportProject }}</button></DropdownMenuItem
          >
        </DropdownMenuContent>
      </DropdownMenu>
      <select
        :class="ui.buttonSecondaryToolbar"
        :aria-label="toolbarMessages.pngRatio"
        :value="pngPixelRatio"
        :disabled="exportingPng"
        @change="onPngPixelRatioChange"
      >
        <option :value="1">PNG x1</option>
        <option :value="2">PNG x2</option>
        <option :value="3">PNG x3</option>
      </select>
      <select
        v-model="pngSource"
        :class="ui.buttonSecondaryToolbar"
        class="max-w-56"
        :disabled="exportingPng"
        :aria-label="toolbarMessages.pngSource"
      >
        <option value="current">{{ toolbarMessages.pngCurrent }}</option>
        <option value="design">{{ toolbarMessages.pngDesign }}</option>
        <option v-for="s in scenarios" :key="s.name" :value="'simulation:' + s.name">
          {{ toolbarMessages.pngSimulation }} · {{ s.name }}
        </option>
      </select>

      <template v-if="simulationSelected">
        <select v-model="format" :aria-label="toolbarMessages.frameFormat" :disabled="exportingPng">
          <option value="png">PNG</option>
          <option value="zip">PNG ZIP</option>
          <option value="gif">GIF</option>
          <option value="webm">WebM</option>
          <option value="mp4">MP4</option>
        </select>
        <label
          >{{ format === "png" ? toolbarMessages.pngTime : toolbarMessages.frameStart }}
          <input
            v-model.number="pngTime"
            type="number"
            min="0"
            class="w-24"
            :disabled="exportingPng"
        /></label>
        <div v-if="format !== 'png'" class="flex flex-wrap items-center gap-2">
          <label
            >{{ toolbarMessages.frameEnd
            }}<input
              v-model.number="end"
              class="w-24"
              type="number"
              min="1"
              :disabled="exportingPng"
          /></label>
          <label
            >FPS<input
              v-model.number="fps"
              class="w-14"
              type="number"
              min="1"
              max="50"
              :disabled="exportingPng"
          /></label>
          <label
            >{{ toolbarMessages.frameLoops
            }}<input
              v-model.number="loops"
              class="w-16"
              type="number"
              min="1"
              max="65535"
              :disabled="exportingPng"
          /></label>
          <span>{{ toolbarMessages.frameHint }}</span
          ><output v-if="exportingPng">{{ progress }}</output>
        </div>
      </template>
      <label v-if="!animation || format === 'zip'" class="inline-flex items-center gap-1"
        ><input
          v-model="transparent"
          type="checkbox"
          :disabled="exportingPng"
          :aria-label="toolbarMessages.pngTransparent"
        />{{ toolbarMessages.pngTransparent }}</label
      >
      <button
        v-if="exportingPng"
        type="button"
        :class="ui.buttonSecondaryToolbar"
        @click="cancelPng"
      >
        {{ toolbarMessages.pngCancel }}
      </button>
      <button
        type="button"
        :class="ui.buttonSecondaryToolbar"
        :disabled="exportingPng || !choice"
        :title="pngSource === 'current' ? toolbarMessages.pngFrameHint : undefined"
        :aria-description="pngSource === 'current' ? toolbarMessages.pngFrameHint : undefined"
        @click="onExportPng"
      >
        {{ animation ? toolbarMessages.frameExport : toolbarMessages.exportPng }}
      </button>
      <slot />
      <div
        v-if="ioMessage"
        :role="ioMessage.kind === 'error' ? 'alert' : 'status'"
        class="ml-2 max-w-80 truncate text-[11px] font-medium"
        :class="ioMessage.kind === 'error' ? 'text-[var(--ek-danger)]' : 'text-[var(--ek-success)]'"
        :title="ioMessage.text"
      >
        {{ ioMessage.text }}
      </div>
    </div>
  </header>
</template>
