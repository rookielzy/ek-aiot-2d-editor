<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";

import CanvasHost from "../canvas/CanvasHost.vue";
import type { StageHandle } from "../canvas/createStage";
import { setMaterialDragPayload } from "../materials/dnd";
import { useEditorStore } from "../stores/editor.store";
import {
  CanvasSizeMode,
  type DataBindingItem,
  type MaterialItem,
  type MaterialRenderType,
  type NodeInstance,
} from "../types/schema";
import { parseEditorDocumentJson } from "../utils/editorDocumentCodec";

const store = useEditorStore();
const nodesCount = computed(() => store.nodes.length);
const stageHandle = ref<StageHandle | null>(null);
const pngPixelRatio = ref<number>(2);
const exportingPng = ref(false);

function onCanvasReady(handle: StageHandle): void {
  stageHandle.value = handle;
}

const selectedNode = computed(() => {
  if (store.selectedNodeIds.length !== 1) return null;
  const id = store.selectedNodeIds[0];
  return store.nodes.find((node) => node.id === id) ?? null;
});

function resolveRenderTypeForNodeType(type: string): MaterialRenderType | null {
  const material = store.materials.find((m) => m.type === type);
  if (material) return material.defaultVisual.renderType;

  if (type === "rect") return "rect";
  if (type === "circle") return "circle";
  if (type === "polygon") return "polygon";
  if (type === "text_single" || type === "text_multi") return "text";
  return null;
}

const selectedRenderType = computed(() => {
  const node = selectedNode.value;
  if (!node) return null;
  return resolveRenderTypeForNodeType(node.type);
});

const canEditFill = computed(() => {
  const renderType = selectedRenderType.value;
  return (
    renderType === "rect" ||
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "text"
  );
});

const canEditStroke = computed(() => {
  const renderType = selectedRenderType.value;
  return renderType === "rect" || renderType === "circle" || renderType === "polygon";
});

const borderEnabled = computed(() => {
  const node = selectedNode.value;
  if (!node) return false;
  return node.visual.strokeWidth > 0;
});

const DEFAULT_BORDER_WIDTH = 2;

function patchSelectedVisual(patch: Partial<NodeInstance["visual"]>): void {
  const node = selectedNode.value;
  if (!node) return;
  store.patchNodesVisual([{ id: node.id, patch }]);
}

type GeometryField = "x" | "y" | "width" | "height" | "rotation";

const geometryDraft = reactive<Record<GeometryField, string>>({
  x: "",
  y: "",
  width: "",
  height: "",
  rotation: "",
});

const geometryEditingField = ref<GeometryField | null>(null);

function clearGeometryDraft(): void {
  geometryDraft.x = "";
  geometryDraft.y = "";
  geometryDraft.width = "";
  geometryDraft.height = "";
  geometryDraft.rotation = "";
}

function parseFiniteNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  return value;
}

function formatNumberForInput(value: number): string {
  if (!Number.isFinite(value)) return "";
  return String(value);
}

function syncGeometryDraftFromNode(node: NodeInstance): void {
  geometryDraft.x = formatNumberForInput(node.visual.x);
  geometryDraft.y = formatNumberForInput(node.visual.y);
  geometryDraft.width = formatNumberForInput(node.visual.width);
  geometryDraft.height = formatNumberForInput(node.visual.height);
  geometryDraft.rotation = formatNumberForInput(node.visual.rotation);
}

function shouldKeepRatioForRenderType(renderType: MaterialRenderType | null): boolean {
  return (
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "image" ||
    renderType === "svg"
  );
}

function resolveAspectRatio(node: NodeInstance, renderType: MaterialRenderType | null): number {
  if (renderType === "circle" || renderType === "polygon") return 1;

  const width = node.visual.width;
  const height = node.visual.height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width === 0) return 1;

  const ratio = height / width;
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return ratio;
}

const geometryKeepRatio = computed(() => shouldKeepRatioForRenderType(selectedRenderType.value));

function onGeometryFocus(field: GeometryField): void {
  geometryEditingField.value = field;
}

function onGeometryDraftInput(field: GeometryField, raw: string): void {
  geometryDraft[field] = raw;

  const node = selectedNode.value;
  if (!node) return;

  if (field !== "width" && field !== "height") return;
  const renderType = selectedRenderType.value;
  if (!shouldKeepRatioForRenderType(renderType)) return;

  const value = parseFiniteNumber(raw);
  if (value === null) return;

  const ratio = resolveAspectRatio(node, renderType);
  if (field === "width") {
    geometryDraft.height = formatNumberForInput(value * ratio);
  } else {
    geometryDraft.width = formatNumberForInput(value / ratio);
  }
}

function commitGeometryField(field: GeometryField): void {
  const node = selectedNode.value;
  if (!node) return;

  const patch: Partial<NodeInstance["visual"]> = {};

  if (field === "x" || field === "y" || field === "rotation") {
    const value = parseFiniteNumber(geometryDraft[field]);
    if (value === null) {
      syncGeometryDraftFromNode(node);
      return;
    }

    patch[field] = value;
  }

  if (field === "width" || field === "height") {
    const value = parseFiniteNumber(geometryDraft[field]);
    if (value === null) {
      syncGeometryDraftFromNode(node);
      return;
    }

    const renderType = selectedRenderType.value;
    if (shouldKeepRatioForRenderType(renderType)) {
      const ratio = resolveAspectRatio(node, renderType);
      if (field === "width") {
        patch.width = value;
        patch.height = value * ratio;
      } else {
        patch.height = value;
        patch.width = value / ratio;
      }
    } else {
      patch[field] = value;
    }
  }

  patchSelectedVisual(patch);
}

function onGeometryBlur(field: GeometryField): void {
  geometryEditingField.value = null;
  commitGeometryField(field);
}

function onGeometryKeydown(_field: GeometryField, event: KeyboardEvent): void {
  if (event.key === "Enter") {
    if (event.cancelable) event.preventDefault();
    const target = event.target;
    if (target instanceof HTMLInputElement) target.blur();
    return;
  }

  if (event.key === "Escape") {
    if (event.cancelable) event.preventDefault();
    const node = selectedNode.value;
    if (node) syncGeometryDraftFromNode(node);
    else clearGeometryDraft();
  }
}

watch(
  () => store.selectedNodeIds,
  (ids) => {
    geometryEditingField.value = null;
    if (ids.length !== 1) {
      clearGeometryDraft();
      return;
    }

    const id = ids[0];
    if (!id) {
      clearGeometryDraft();
      return;
    }

    const node = store.nodes.find((item) => item.id === id);
    if (!node) {
      clearGeometryDraft();
      return;
    }

    syncGeometryDraftFromNode(node);
  },
  { immediate: true },
);

watch(selectedNode, (next) => {
  if (!next) return;
  if (geometryEditingField.value !== null) return;
  syncGeometryDraftFromNode(next);
});

type DeviceField = "deviceId" | "deviceName";

const deviceDraft = reactive<Record<DeviceField, string>>({
  deviceId: "",
  deviceName: "",
});

const deviceEditingField = ref<DeviceField | null>(null);

function clearDeviceDraft(): void {
  deviceDraft.deviceId = "";
  deviceDraft.deviceName = "";
}

function syncDeviceDraftFromNode(node: NodeInstance): void {
  deviceDraft.deviceId = node.businessData.deviceInfo.deviceId ?? "";
  deviceDraft.deviceName = node.businessData.deviceInfo.deviceName ?? "";
}

function commitDeviceInfo(): void {
  const node = selectedNode.value;
  if (!node) return;

  store.patchNodeDeviceInfo({
    id: node.id,
    deviceId: deviceDraft.deviceId,
    deviceName: deviceDraft.deviceName,
  });

  const nextNode = store.nodes.find((item) => item.id === node.id);
  if (nextNode) syncDeviceDraftFromNode(nextNode);
}

function onDeviceFocus(field: DeviceField): void {
  deviceEditingField.value = field;
}

function onDeviceDraftInput(field: DeviceField, raw: string): void {
  deviceDraft[field] = raw;
}

function onDeviceBlur(): void {
  deviceEditingField.value = null;
  commitDeviceInfo();
}

function onDeviceKeydown(_field: DeviceField, event: KeyboardEvent): void {
  if (event.key === "Enter") {
    if (event.cancelable) event.preventDefault();
    const target = event.target;
    if (target instanceof HTMLInputElement) target.blur();
    return;
  }

  if (event.key === "Escape") {
    if (event.cancelable) event.preventDefault();
    const node = selectedNode.value;
    if (node) syncDeviceDraftFromNode(node);
    else clearDeviceDraft();
  }
}

watch(
  () => store.selectedNodeIds,
  (ids) => {
    deviceEditingField.value = null;
    if (ids.length !== 1) {
      clearDeviceDraft();
      return;
    }

    const id = ids[0];
    if (!id) {
      clearDeviceDraft();
      return;
    }

    const node = store.nodes.find((item) => item.id === id);
    if (!node) {
      clearDeviceDraft();
      return;
    }

    syncDeviceDraftFromNode(node);
  },
  { immediate: true },
);

watch(selectedNode, (next) => {
  if (!next) return;
  if (deviceEditingField.value !== null) return;
  syncDeviceDraftFromNode(next);
});

type BindingAlign = DataBindingItem["relativeVisual"]["align"];

interface DataBindingDraft {
  propertyId: string;
  propertyName: string;
  x: string;
  y: string;
  fontSize: string;
  fill: string;
  fontFamily: string;
  align: BindingAlign;
  visible: boolean;
  unit: string;
  precision: string;
  prefix: string;
  suffix: string;
}

type DataBindingDraftField =
  | "propertyId"
  | "propertyName"
  | "x"
  | "y"
  | "fontSize"
  | "fill"
  | "fontFamily"
  | "unit"
  | "precision"
  | "prefix"
  | "suffix";

const bindingDraftById = reactive<Record<string, DataBindingDraft>>({});
const editingBindingKey = ref<string | null>(null);

const dataBindingsEnabled = computed(() => {
  const node = selectedNode.value;
  return Boolean(node && node.businessData.deviceInfo.isBound);
});

function clearBindingDrafts(): void {
  for (const key of Object.keys(bindingDraftById)) delete bindingDraftById[key];
}

function createBindingDraft(binding: DataBindingItem): DataBindingDraft {
  return {
    propertyId: binding.propertyId,
    propertyName: binding.propertyName,
    x: formatNumberForInput(binding.relativeVisual.x),
    y: formatNumberForInput(binding.relativeVisual.y),
    fontSize: formatNumberForInput(binding.relativeVisual.fontSize),
    fill: binding.relativeVisual.fill,
    fontFamily: binding.relativeVisual.fontFamily,
    align: binding.relativeVisual.align,
    visible: binding.relativeVisual.visible,
    unit: binding.format.unit,
    precision: formatNumberForInput(binding.format.precision),
    prefix: binding.format.prefix ?? "",
    suffix: binding.format.suffix ?? "",
  };
}

function syncBindingDraftsFromNode(node: NodeInstance): void {
  const nextIds = new Set<string>();
  for (const binding of node.businessData.dataBindings) {
    nextIds.add(binding.id);
    bindingDraftById[binding.id] = createBindingDraft(binding);
  }

  for (const existingId of Object.keys(bindingDraftById)) {
    if (nextIds.has(existingId)) continue;
    delete bindingDraftById[existingId];
  }
}

function rollbackBindingDraft(bindingId: string): void {
  const node = selectedNode.value;
  if (!node) return;
  const binding = node.businessData.dataBindings.find((item) => item.id === bindingId);
  if (!binding) return;
  bindingDraftById[bindingId] = createBindingDraft(binding);
}

function onBindingFocus(bindingId: string, field: string): void {
  editingBindingKey.value = `${bindingId}:${field}`;
}

function onBindingDraftInput(bindingId: string, field: DataBindingDraftField, raw: string): void {
  const draft = bindingDraftById[bindingId];
  if (!draft) return;
  draft[field] = raw;
}

function onBindingAlignChange(bindingId: string, event: Event): void {
  const draft = bindingDraftById[bindingId];
  if (!draft) return;

  const value = (event.target as HTMLSelectElement).value;
  if (value === "left" || value === "center" || value === "right") draft.align = value;
  else draft.align = "left";
}

function onBindingVisibleChange(bindingId: string, event: Event): void {
  const draft = bindingDraftById[bindingId];
  if (!draft) return;
  draft.visible = (event.target as HTMLInputElement).checked;
}

function buildBindingFromDraft(params: {
  id: string;
  draft: DataBindingDraft;
  prev: DataBindingItem;
}): DataBindingItem {
  const propertyId = params.draft.propertyId.trim();
  const propertyName = params.draft.propertyName.trim();

  const x = parseFiniteNumber(params.draft.x) ?? params.prev.relativeVisual.x;
  const y = parseFiniteNumber(params.draft.y) ?? params.prev.relativeVisual.y;
  const fontSize = parseFiniteNumber(params.draft.fontSize) ?? params.prev.relativeVisual.fontSize;

  const fill = params.draft.fill.trim().length > 0 ? params.draft.fill.trim() : params.prev.relativeVisual.fill;
  const fontFamily =
    params.draft.fontFamily.trim().length > 0
      ? params.draft.fontFamily.trim()
      : params.prev.relativeVisual.fontFamily;

  const unit = params.draft.unit.trim();
  const precisionRaw = parseFiniteNumber(params.draft.precision);
  const precision = precisionRaw === null ? params.prev.format.precision : Math.trunc(precisionRaw);

  const prefixRaw = params.draft.prefix.trim();
  const suffixRaw = params.draft.suffix.trim();

  return {
    id: params.id,
    propertyId,
    propertyName,
    relativeVisual: {
      x,
      y,
      fontSize,
      fill,
      fontFamily,
      align: params.draft.align,
      visible: params.draft.visible,
    },
    format: {
      unit,
      precision,
      prefix: prefixRaw.length > 0 ? prefixRaw : undefined,
      suffix: suffixRaw.length > 0 ? suffixRaw : undefined,
    },
  };
}

function commitBinding(bindingId: string): void {
  const node = selectedNode.value;
  if (!node) return;
  if (!node.businessData.deviceInfo.isBound) return;

  const prev = node.businessData.dataBindings.find((item) => item.id === bindingId);
  if (!prev) return;

  const draft = bindingDraftById[bindingId];
  if (!draft) return;

  const nextBinding = buildBindingFromDraft({ id: bindingId, draft, prev });
  store.patchNodeDataBinding({ nodeId: node.id, binding: nextBinding });

  const nextNode = store.nodes.find((item) => item.id === node.id);
  if (nextNode) syncBindingDraftsFromNode(nextNode);
}

function onBindingBlur(bindingId: string): void {
  editingBindingKey.value = null;
  commitBinding(bindingId);
}

function onBindingKeydown(bindingId: string, event: KeyboardEvent): void {
  if (event.key === "Enter") {
    if (event.cancelable) event.preventDefault();
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) target.blur();
    return;
  }

  if (event.key === "Escape") {
    if (event.cancelable) event.preventDefault();
    rollbackBindingDraft(bindingId);
  }
}

function onAddDataBinding(): void {
  const node = selectedNode.value;
  if (!node) return;
  if (!node.businessData.deviceInfo.isBound) return;

  const bindingId = store.addNodeDataBinding({ nodeId: node.id });
  if (!bindingId) return;

  const nextNode = store.nodes.find((item) => item.id === node.id);
  if (nextNode) syncBindingDraftsFromNode(nextNode);
}

function onRemoveDataBinding(bindingId: string): void {
  const node = selectedNode.value;
  if (!node) return;
  if (!node.businessData.deviceInfo.isBound) return;

  store.removeNodeDataBinding({ nodeId: node.id, bindingId });
  const nextNode = store.nodes.find((item) => item.id === node.id);
  if (nextNode) syncBindingDraftsFromNode(nextNode);

  if (editingBindingKey.value?.startsWith(`${bindingId}:`)) editingBindingKey.value = null;
}

watch(
  () => store.selectedNodeIds,
  (ids) => {
    editingBindingKey.value = null;
    if (ids.length !== 1) {
      clearBindingDrafts();
      return;
    }

    const id = ids[0];
    if (!id) {
      clearBindingDrafts();
      return;
    }

    const node = store.nodes.find((item) => item.id === id);
    if (!node) {
      clearBindingDrafts();
      return;
    }

    syncBindingDraftsFromNode(node);
  },
  { immediate: true },
);

watch(selectedNode, (next) => {
  if (!next) return;
  if (editingBindingKey.value !== null) return;
  syncBindingDraftsFromNode(next);
});

function onAddDemoNode(): void {
  store.addDemoNode();
}

type IoMessage = { kind: "success" | "error"; text: string };

const ioMessage = ref<IoMessage | null>(null);
const importInputRef = ref<HTMLInputElement | null>(null);

function setIoMessage(message: IoMessage): void {
  ioMessage.value = message;
}

function clearIoMessage(): void {
  ioMessage.value = null;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") return true;
  return target.isContentEditable;
}

function hasTextSelection(): boolean {
  const selection = window.getSelection();
  if (!selection) return false;
  return selection.toString().trim().length > 0;
}

function onGlobalKeyDown(event: KeyboardEvent): void {
  if (isEditableTarget(event.target)) return;

  const key = event.key.toLowerCase();

  if (key === "delete") {
    if (store.selectedNodeIds.length === 0) return;
    if (event.cancelable) event.preventDefault();
    store.deleteSelectedNodes();
    return;
  }

  const modifierPressed = event.metaKey || event.ctrlKey;

  if (modifierPressed && key === "c") {
    if (hasTextSelection()) return;
    if (store.selectedNodeIds.length === 0) return;
    if (event.cancelable) event.preventDefault();
    store.copySelectedNodes();
    return;
  }

  if (modifierPressed && key === "v") {
    if (!store.canPaste) return;
    if (event.cancelable) event.preventDefault();
    store.pasteClipboard();
    return;
  }

  if (event.metaKey) {
    if (key === "z" && !event.shiftKey) {
      if (!store.canUndo) return;
      if (event.cancelable) event.preventDefault();
      store.undo();
      return;
    }

    if (key === "z" && event.shiftKey) {
      if (!store.canRedo) return;
      if (event.cancelable) event.preventDefault();
      store.redo();
    }
    return;
  }

  if (!event.ctrlKey) return;

  if (key === "z" && !event.shiftKey) {
    if (!store.canUndo) return;
    if (event.cancelable) event.preventDefault();
    store.undo();
    return;
  }

  const redoHit = key === "y" || (key === "z" && event.shiftKey);
  if (!redoHit) return;
  if (!store.canRedo) return;
  if (event.cancelable) event.preventDefault();
  store.redo();
}

function truncateMessage(text: string): string {
  const limit = 160;
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
}

function downloadJson(filename: string, content: string): void {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildExportFilename(): string {
  const timestamp = new Date().toISOString().replace(/[:]/g, "-");
  return `ek-aiot-2d-editor.schema1.${timestamp}.json`;
}

function buildPngFilename(): string {
  const timestamp = new Date().toISOString().replace(/[:]/g, "-");
  return `ek-aiot-2d-editor.${timestamp}.png`;
}

function onExportJson(): void {
  clearIoMessage();
  const doc = store.exportDocument();
  const json = JSON.stringify(doc, null, 2);
  downloadJson(buildExportFilename(), json);
  setIoMessage({ kind: "success", text: "已导出 JSON" });
}

function onPngPixelRatioChange(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value);
  if (value === 1 || value === 2 || value === 3) pngPixelRatio.value = value;
}

async function onExportPng(): Promise<void> {
  clearIoMessage();
  const handle = stageHandle.value;
  if (!handle) {
    setIoMessage({ kind: "error", text: "画布未就绪" });
    return;
  }

  exportingPng.value = true;
  try {
    const blob = await handle.exportPng({ pixelRatio: pngPixelRatio.value });
    downloadBlob(buildPngFilename(), blob);
    setIoMessage({ kind: "success", text: "已导出 PNG" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "导出失败";
    setIoMessage({ kind: "error", text: truncateMessage(`导出失败：${message}`) });
  } finally {
    exportingPng.value = false;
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

function onFillChange(event: Event): void {
  const node = selectedNode.value;
  if (!node) return;
  const fill = (event.target as HTMLInputElement).value;
  patchSelectedVisual({ fill });
}

function onStrokeChange(event: Event): void {
  const node = selectedNode.value;
  if (!node) return;
  const stroke = (event.target as HTMLInputElement).value;
  const patch: Partial<NodeInstance["visual"]> = { stroke };
  if (node.visual.strokeWidth <= 0) patch.strokeWidth = DEFAULT_BORDER_WIDTH;
  patchSelectedVisual(patch);
}

function onBorderEnabledChange(event: Event): void {
  const enabled = (event.target as HTMLInputElement).checked;
  patchSelectedVisual({ strokeWidth: enabled ? DEFAULT_BORDER_WIDTH : 0 });
}

function onOpacityInput(event: Event): void {
  const opacity = Number((event.target as HTMLInputElement).value);
  patchSelectedVisual({ opacity });
}

onMounted(() => {
  window.addEventListener("keydown", onGlobalKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onGlobalKeyDown);
});
</script>

<template>
  <div class="flex h-full w-full flex-col">
    <header class="flex h-12 items-center justify-between border-b bg-white px-3">
      <div class="text-sm font-semibold text-slate-900">2D Editor</div>
      <div class="flex items-center gap-2">
        <div class="text-xs text-slate-500">Nodes: {{ nodesCount }}</div>
        <input
          ref="importInputRef"
          class="hidden"
          type="file"
          accept=".json,application/json"
          @change="onImportFileChange"
        />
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
        <CanvasHost class="h-full w-full" @ready="onCanvasReady" />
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
        <div class="mt-2 space-y-3 text-xs text-slate-700">
          <template v-if="store.selectedNodeIds.length === 0">
            <div class="text-xs text-slate-500">请选择一个图元</div>
          </template>
          <template v-else-if="store.selectedNodeIds.length !== 1">
            <div class="text-xs text-slate-500">多选暂不支持编辑</div>
          </template>
          <template v-else-if="selectedNode">
            <div class="text-xs font-semibold text-slate-700">外观</div>

            <label v-if="canEditFill" class="block">
              <div class="text-slate-600">填充</div>
              <input
                class="mt-1 h-8 w-full rounded border px-2 py-1"
                type="color"
                :value="selectedNode.visual.fill"
                @input="onFillChange"
              />
            </label>

            <div v-if="canEditStroke" class="rounded border p-2">
              <label class="flex items-center justify-between">
                <div class="text-slate-600">边框</div>
                <input type="checkbox" :checked="borderEnabled" @change="onBorderEnabledChange" />
              </label>

              <label class="mt-2 block">
                <div class="text-slate-600">边框色</div>
                <input
                  class="mt-1 h-8 w-full rounded border px-2 py-1"
                  type="color"
                  :value="selectedNode.visual.stroke"
                  @input="onStrokeChange"
                />
              </label>
            </div>

            <label class="block">
              <div class="text-slate-600">透明度</div>
              <input
                class="mt-1 w-full rounded border px-2 py-1"
                type="number"
                min="0"
                max="1"
                step="0.05"
                :value="selectedNode.visual.opacity"
                @input="onOpacityInput"
              />
            </label>

            <div class="pt-2 text-xs font-semibold text-slate-700">几何</div>

            <div v-if="geometryKeepRatio" class="text-xs text-slate-500">保持比例：锁定</div>

            <div class="grid grid-cols-2 gap-2">
              <label class="block">
                <div class="text-slate-600">X</div>
                <input
                  class="mt-1 w-full rounded border px-2 py-1"
                  type="number"
                  :value="geometryDraft.x"
                  @focus="onGeometryFocus('x')"
                  @input="onGeometryDraftInput('x', ($event.target as HTMLInputElement).value)"
                  @blur="onGeometryBlur('x')"
                  @keydown="onGeometryKeydown('x', $event)"
                />
              </label>
              <label class="block">
                <div class="text-slate-600">Y</div>
                <input
                  class="mt-1 w-full rounded border px-2 py-1"
                  type="number"
                  :value="geometryDraft.y"
                  @focus="onGeometryFocus('y')"
                  @input="onGeometryDraftInput('y', ($event.target as HTMLInputElement).value)"
                  @blur="onGeometryBlur('y')"
                  @keydown="onGeometryKeydown('y', $event)"
                />
              </label>
              <label class="block">
                <div class="text-slate-600">W</div>
                <input
                  class="mt-1 w-full rounded border px-2 py-1"
                  type="number"
                  min="8"
                  :value="geometryDraft.width"
                  @focus="onGeometryFocus('width')"
                  @input="onGeometryDraftInput('width', ($event.target as HTMLInputElement).value)"
                  @blur="onGeometryBlur('width')"
                  @keydown="onGeometryKeydown('width', $event)"
                />
              </label>
              <label class="block">
                <div class="text-slate-600">H</div>
                <input
                  class="mt-1 w-full rounded border px-2 py-1"
                  type="number"
                  min="8"
                  :value="geometryDraft.height"
                  @focus="onGeometryFocus('height')"
                  @input="onGeometryDraftInput('height', ($event.target as HTMLInputElement).value)"
                  @blur="onGeometryBlur('height')"
                  @keydown="onGeometryKeydown('height', $event)"
                />
              </label>
            </div>

            <label class="block">
              <div class="text-slate-600">角度</div>
              <input
                class="mt-1 w-full rounded border px-2 py-1"
                type="number"
                :value="geometryDraft.rotation"
                @focus="onGeometryFocus('rotation')"
                @input="onGeometryDraftInput('rotation', ($event.target as HTMLInputElement).value)"
                @blur="onGeometryBlur('rotation')"
                @keydown="onGeometryKeydown('rotation', $event)"
              />
            </label>

            <div class="pt-4 text-xs font-semibold text-slate-700">业务属性</div>

            <div class="rounded border p-2">
              <div class="flex items-center justify-between">
                <div class="text-slate-600">设备绑定</div>
                <div
                  class="text-[11px] font-medium"
                  :class="
                    selectedNode.businessData.deviceInfo.isBound
                      ? 'text-emerald-600'
                      : 'text-slate-500'
                  "
                >
                  {{ selectedNode.businessData.deviceInfo.isBound ? "已绑定" : "未绑定" }}
                </div>
              </div>

              <div class="mt-2 space-y-2">
                <label class="block">
                  <div class="text-slate-600">设备 ID</div>
                  <input
                    class="mt-1 w-full rounded border px-2 py-1"
                    type="text"
                    placeholder="如 TOWER_01"
                    :value="deviceDraft.deviceId"
                    @focus="onDeviceFocus('deviceId')"
                    @input="
                      onDeviceDraftInput('deviceId', ($event.target as HTMLInputElement).value)
                    "
                    @blur="onDeviceBlur"
                    @keydown="onDeviceKeydown('deviceId', $event)"
                  />
                  <div class="mt-1 text-[11px] text-slate-500">用于数据订阅唯一标识</div>
                </label>

                <label class="block">
                  <div class="text-slate-600">设备名称</div>
                  <input
                    class="mt-1 w-full rounded border px-2 py-1"
                    type="text"
                    placeholder="如 1号冷却塔"
                    :value="deviceDraft.deviceName"
                    @focus="onDeviceFocus('deviceName')"
                    @input="
                      onDeviceDraftInput('deviceName', ($event.target as HTMLInputElement).value)
                    "
                    @blur="onDeviceBlur"
                    @keydown="onDeviceKeydown('deviceName', $event)"
                  />
                </label>
              </div>
            </div>

            <div class="mt-3 rounded border p-2" :class="!dataBindingsEnabled ? 'opacity-60' : ''">
              <div class="flex items-center justify-between">
                <div class="text-slate-600">动态测点挂载</div>
                <button
                  type="button"
                  class="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white disabled:bg-slate-300"
                  :disabled="!dataBindingsEnabled"
                  @click="onAddDataBinding"
                >
                  新增测点
                </button>
              </div>

              <div v-if="!dataBindingsEnabled" class="mt-1 text-[11px] text-slate-500">
                请先绑定设备后再配置测点
              </div>

              <div class="mt-2 space-y-2">
                <div
                  v-if="selectedNode.businessData.dataBindings.length === 0"
                  class="text-[11px] text-slate-500"
                >
                  暂无测点
                </div>

                <div
                  v-for="binding in selectedNode.businessData.dataBindings"
                  :key="binding.id"
                  class="rounded border p-2"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-700">
                      {{ binding.propertyName || binding.propertyId || "测点" }}
                    </div>
                    <button
                      type="button"
                      class="text-[11px] font-medium text-rose-600 hover:text-rose-700 disabled:text-slate-400"
                      :disabled="!dataBindingsEnabled"
                      @click="onRemoveDataBinding(binding.id)"
                    >
                      删除
                    </button>
                  </div>

                  <div class="mt-2 grid grid-cols-2 gap-2">
                    <label class="block">
                      <div class="text-slate-600">测点标识</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="text"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.propertyId ?? binding.propertyId"
                        @focus="onBindingFocus(binding.id, 'propertyId')"
                        @input="
                          onBindingDraftInput(
                            binding.id,
                            'propertyId',
                            ($event.target as HTMLInputElement).value,
                          )
                        "
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                    <label class="block">
                      <div class="text-slate-600">测点名称</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="text"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.propertyName ?? binding.propertyName"
                        @focus="onBindingFocus(binding.id, 'propertyName')"
                        @input="
                          onBindingDraftInput(
                            binding.id,
                            'propertyName',
                            ($event.target as HTMLInputElement).value,
                          )
                        "
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                  </div>

                  <div class="mt-2 grid grid-cols-2 gap-2">
                    <label class="block">
                      <div class="text-slate-600">X</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="number"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.x ?? formatNumberForInput(binding.relativeVisual.x)"
                        @focus="onBindingFocus(binding.id, 'x')"
                        @input="onBindingDraftInput(binding.id, 'x', ($event.target as HTMLInputElement).value)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                    <label class="block">
                      <div class="text-slate-600">Y</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="number"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.y ?? formatNumberForInput(binding.relativeVisual.y)"
                        @focus="onBindingFocus(binding.id, 'y')"
                        @input="onBindingDraftInput(binding.id, 'y', ($event.target as HTMLInputElement).value)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                    <label class="block">
                      <div class="text-slate-600">字号</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="number"
                        min="8"
                        step="1"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.fontSize ?? formatNumberForInput(binding.relativeVisual.fontSize)"
                        @focus="onBindingFocus(binding.id, 'fontSize')"
                        @input="
                          onBindingDraftInput(
                            binding.id,
                            'fontSize',
                            ($event.target as HTMLInputElement).value,
                          )
                        "
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                    <label class="block">
                      <div class="text-slate-600">对齐</div>
                      <select
                        class="mt-1 w-full rounded border px-2 py-1"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.align ?? binding.relativeVisual.align"
                        @focus="onBindingFocus(binding.id, 'align')"
                        @change="onBindingAlignChange(binding.id, $event)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      >
                        <option value="left">左</option>
                        <option value="center">中</option>
                        <option value="right">右</option>
                      </select>
                    </label>
                  </div>

                  <div class="mt-2 grid grid-cols-2 gap-2">
                    <label class="block">
                      <div class="text-slate-600">颜色</div>
                      <input
                        class="mt-1 h-8 w-full rounded border px-2 py-1"
                        type="color"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.fill ?? binding.relativeVisual.fill"
                        @focus="onBindingFocus(binding.id, 'fill')"
                        @input="onBindingDraftInput(binding.id, 'fill', ($event.target as HTMLInputElement).value)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                    <label class="flex items-center justify-between rounded border p-2">
                      <div class="text-slate-600">显示</div>
                      <input
                        type="checkbox"
                        :disabled="!dataBindingsEnabled"
                        :checked="bindingDraftById[binding.id]?.visible ?? binding.relativeVisual.visible"
                        @focus="onBindingFocus(binding.id, 'visible')"
                        @change="onBindingVisibleChange(binding.id, $event)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                  </div>

                  <label class="mt-2 block">
                    <div class="text-slate-600">字体</div>
                    <input
                      class="mt-1 w-full rounded border px-2 py-1"
                      type="text"
                      :disabled="!dataBindingsEnabled"
                      :value="bindingDraftById[binding.id]?.fontFamily ?? binding.relativeVisual.fontFamily"
                      @focus="onBindingFocus(binding.id, 'fontFamily')"
                      @input="
                        onBindingDraftInput(
                          binding.id,
                          'fontFamily',
                          ($event.target as HTMLInputElement).value,
                        )
                      "
                      @blur="onBindingBlur(binding.id)"
                      @keydown="onBindingKeydown(binding.id, $event)"
                    />
                  </label>

                  <div class="mt-2 grid grid-cols-2 gap-2">
                    <label class="block">
                      <div class="text-slate-600">单位</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="text"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.unit ?? binding.format.unit"
                        @focus="onBindingFocus(binding.id, 'unit')"
                        @input="onBindingDraftInput(binding.id, 'unit', ($event.target as HTMLInputElement).value)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                    <label class="block">
                      <div class="text-slate-600">精度</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="number"
                        min="0"
                        step="1"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.precision ?? formatNumberForInput(binding.format.precision)"
                        @focus="onBindingFocus(binding.id, 'precision')"
                        @input="
                          onBindingDraftInput(
                            binding.id,
                            'precision',
                            ($event.target as HTMLInputElement).value,
                          )
                        "
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                  </div>

                  <div class="mt-2 grid grid-cols-2 gap-2">
                    <label class="block">
                      <div class="text-slate-600">前缀</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="text"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.prefix ?? (binding.format.prefix ?? '')"
                        @focus="onBindingFocus(binding.id, 'prefix')"
                        @input="onBindingDraftInput(binding.id, 'prefix', ($event.target as HTMLInputElement).value)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                    <label class="block">
                      <div class="text-slate-600">后缀</div>
                      <input
                        class="mt-1 w-full rounded border px-2 py-1"
                        type="text"
                        :disabled="!dataBindingsEnabled"
                        :value="bindingDraftById[binding.id]?.suffix ?? (binding.format.suffix ?? '')"
                        @focus="onBindingFocus(binding.id, 'suffix')"
                        @input="onBindingDraftInput(binding.id, 'suffix', ($event.target as HTMLInputElement).value)"
                        @blur="onBindingBlur(binding.id)"
                        @keydown="onBindingKeydown(binding.id, $event)"
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>
      </aside>
    </div>
  </div>
</template>
