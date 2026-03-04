import { defineStore } from "pinia";
import { toRaw } from "vue";

import { materials } from "../materials";
import {
  CanvasSizeMode,
  EditorSchemaVersion,
  type CanvasConfig,
  type CanvasSizeMode as CanvasSizeModeType,
  type DataBindingItem,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../types/schema";

export interface EditorState {
  materials: MaterialItem[];
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  selectedNodeIds: string[];
  history: EditorHistoryState;
  clipboard: EditorClipboardState;
}

export interface EditorHistoryState {
  past: EditorDocument[];
  future: EditorDocument[];
  lastMergeKey: string | null;
  lastRecordedAt: number;
}

export interface EditorClipboardState {
  nodes: NodeInstance[];
  pasteCount: number;
}

const MIN_NODE_SIZE = 8;
const MAX_STROKE_WIDTH = 16;
const DEFAULT_STROKE_COLOR = "#000000";
const DEFAULT_STROKE_WIDTH = 0;
const DEFAULT_UNKNOWN_FILL = "#000000";
const DEFAULT_RECT_FILL = "#0ea5e9";
const DEFAULT_CIRCLE_FILL = "#22c55e";
const DEFAULT_POLYGON_FILL = "#f59e0b";
const DEFAULT_TEXT_FILL = "#0f172a";
const HISTORY_MAX = 50;
const MERGE_WINDOW_MS = 800;
const PASTE_OFFSET_STEP = 24;

function clampInt(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max);
}

function clampFloat(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isTextNodeType(type: string): boolean {
  return type === "text_single" || type === "text_multi";
}

function getDefaultTextContent(materialType: string, fallback: string): string {
  if (materialType === "text_single") return fallback;
  if (materialType === "text_multi") return "多行文本\n双击编辑";
  return fallback;
}

function getDefaultVisualStyleForType(type: string): {
  fill: string;
  stroke: string;
  strokeWidth: number;
} {
  if (type === "rect")
    return {
      fill: DEFAULT_RECT_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  if (type === "circle")
    return {
      fill: DEFAULT_CIRCLE_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  if (type === "polygon")
    return {
      fill: DEFAULT_POLYGON_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  if (isTextNodeType(type))
    return { fill: DEFAULT_TEXT_FILL, stroke: DEFAULT_STROKE_COLOR, strokeWidth: 0 };
  return { fill: DEFAULT_UNKNOWN_FILL, stroke: DEFAULT_STROKE_COLOR, strokeWidth: 0 };
}

function normalizeVisualStyleForNode(params: {
  type: string;
  visual: NodeInstance["visual"];
}): Pick<NodeInstance["visual"], "fill" | "stroke" | "strokeWidth" | "opacity"> {
  const fallback = getDefaultVisualStyleForType(params.type);

  const opacity = Number.isFinite(params.visual.opacity)
    ? clampFloat(params.visual.opacity, 0, 1)
    : 1;
  const fill = params.visual.fill ? params.visual.fill : fallback.fill;
  const stroke = params.visual.stroke ? params.visual.stroke : fallback.stroke;
  const strokeWidth = Number.isFinite(params.visual.strokeWidth)
    ? clampFloat(params.visual.strokeWidth, 0, MAX_STROKE_WIDTH)
    : fallback.strokeWidth;

  return { opacity, fill, stroke, strokeWidth };
}

function normalizeDeviceInfo(
  deviceInfo: NodeInstance["businessData"]["deviceInfo"] | null | undefined,
): NodeInstance["businessData"]["deviceInfo"] {
  const raw = deviceInfo ?? { isBound: false };
  const deviceId = typeof raw.deviceId === "string" ? raw.deviceId.trim() : "";
  const deviceName = typeof raw.deviceName === "string" ? raw.deviceName.trim() : "";

  if (deviceId.length === 0) return { isBound: false };

  return {
    isBound: true,
    deviceId,
    deviceName: deviceName.length > 0 ? deviceName : undefined,
  };
}

const DEFAULT_BINDING_FONT_SIZE = 13;
const MIN_BINDING_FONT_SIZE = 8;
const MAX_BINDING_PRECISION = 6;
const DEFAULT_BINDING_FILL = "#0f172a";
const DEFAULT_BINDING_FONT_FAMILY = "Arial";

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function normalizeDataBindingItem(
  binding: DataBindingItem | null | undefined,
): DataBindingItem {
  const raw =
    binding && typeof binding === "object" ? (binding as Partial<DataBindingItem>) : {};
  const rawRelative =
    raw.relativeVisual && typeof raw.relativeVisual === "object"
      ? (raw.relativeVisual as Partial<DataBindingItem["relativeVisual"]>)
      : {};
  const rawFormat =
    raw.format && typeof raw.format === "object"
      ? (raw.format as Partial<DataBindingItem["format"]>)
      : {};

  const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : crypto.randomUUID();
  const propertyId = typeof raw.propertyId === "string" ? raw.propertyId.trim() : "";
  const propertyName = typeof raw.propertyName === "string" ? raw.propertyName.trim() : "";

  const x =
    typeof rawRelative.x === "number" && Number.isFinite(rawRelative.x) ? rawRelative.x : 0;
  const y =
    typeof rawRelative.y === "number" && Number.isFinite(rawRelative.y) ? rawRelative.y : 0;
  const fontSize =
    typeof rawRelative.fontSize === "number" && Number.isFinite(rawRelative.fontSize)
      ? Math.max(MIN_BINDING_FONT_SIZE, rawRelative.fontSize)
      : DEFAULT_BINDING_FONT_SIZE;
  const fill =
    typeof rawRelative.fill === "string" && isHexColor(rawRelative.fill)
      ? rawRelative.fill
      : DEFAULT_BINDING_FILL;
  const fontFamily =
    typeof rawRelative.fontFamily === "string" && rawRelative.fontFamily.trim().length > 0
      ? rawRelative.fontFamily.trim()
      : DEFAULT_BINDING_FONT_FAMILY;
  const align =
    rawRelative.align === "left" || rawRelative.align === "center" || rawRelative.align === "right"
      ? rawRelative.align
      : "left";
  const visible = typeof rawRelative.visible === "boolean" ? rawRelative.visible : true;

  const unit = typeof rawFormat.unit === "string" ? rawFormat.unit.trim() : "";
  const precisionRaw =
    typeof rawFormat.precision === "number" && Number.isFinite(rawFormat.precision)
      ? Math.trunc(rawFormat.precision)
      : 0;
  const precision = clampInt(precisionRaw, 0, MAX_BINDING_PRECISION);
  const prefixRaw = typeof rawFormat.prefix === "string" ? rawFormat.prefix.trim() : "";
  const suffixRaw = typeof rawFormat.suffix === "string" ? rawFormat.suffix.trim() : "";

  return {
    id,
    propertyId,
    propertyName,
    relativeVisual: { x, y, fontSize, fill, fontFamily, align, visible },
    format: {
      unit,
      precision,
      prefix: prefixRaw.length > 0 ? prefixRaw : undefined,
      suffix: suffixRaw.length > 0 ? suffixRaw : undefined,
    },
  };
}

function normalizeBusinessData(
  businessData: NodeInstance["businessData"] | null | undefined,
): NodeInstance["businessData"] {
  const deviceInfo = normalizeDeviceInfo(businessData?.deviceInfo);
  const rawBindings = Array.isArray(businessData?.dataBindings) ? businessData.dataBindings : [];
  const dataBindings: DataBindingItem[] = [];
  for (const binding of rawBindings) dataBindings.push(normalizeDataBindingItem(binding));
  return { deviceInfo, dataBindings };
}

function createDefaultDataBindingItem(): DataBindingItem {
  return normalizeDataBindingItem({
    id: crypto.randomUUID(),
    propertyId: "",
    propertyName: "新测点",
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: DEFAULT_BINDING_FONT_SIZE,
      fill: DEFAULT_BINDING_FILL,
      fontFamily: DEFAULT_BINDING_FONT_FAMILY,
      align: "left",
      visible: true,
    },
    format: {
      unit: "",
      precision: 1,
      prefix: undefined,
      suffix: undefined,
    },
  });
}

function areDataBindingItemsEqual(a: DataBindingItem, b: DataBindingItem): boolean {
  if (a.id !== b.id) return false;
  if (a.propertyId !== b.propertyId) return false;
  if (a.propertyName !== b.propertyName) return false;

  if (a.relativeVisual.x !== b.relativeVisual.x) return false;
  if (a.relativeVisual.y !== b.relativeVisual.y) return false;
  if (a.relativeVisual.fontSize !== b.relativeVisual.fontSize) return false;
  if (a.relativeVisual.fill !== b.relativeVisual.fill) return false;
  if (a.relativeVisual.fontFamily !== b.relativeVisual.fontFamily) return false;
  if (a.relativeVisual.align !== b.relativeVisual.align) return false;
  if (a.relativeVisual.visible !== b.relativeVisual.visible) return false;

  if (a.format.unit !== b.format.unit) return false;
  if (a.format.precision !== b.format.precision) return false;
  if (a.format.prefix !== b.format.prefix) return false;
  if (a.format.suffix !== b.format.suffix) return false;

  return true;
}

function createDemoDataBindings(params: { type: string }): DataBindingItem[] {
  const yOffset = params.type === "circle" ? -18 : -20;
  return [
    {
      id: crypto.randomUUID(),
      propertyId: "temp_in",
      propertyName: "Temp In",
      relativeVisual: {
        x: -18,
        y: yOffset,
        fontSize: 13,
        fill: "#dc2626",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: {
        unit: "C",
        precision: 1,
        prefix: "In: ",
      },
    },
    {
      id: crypto.randomUUID(),
      propertyId: "temp_out",
      propertyName: "Temp Out",
      relativeVisual: {
        x: 72,
        y: yOffset,
        fontSize: 13,
        fill: "#2563eb",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: {
        unit: "C",
        precision: 1,
        prefix: "Out: ",
      },
    },
  ];
}

function createDemoNode(params: { index: number }): NodeInstance {
  const id = crypto.randomUUID();
  const type = params.index % 2 === 0 ? "rect" : "circle";
  const size = type === "circle" ? 120 : 160;
  const x = 120 + params.index * 24;
  const y = 120 + params.index * 24;
  const style = getDefaultVisualStyleForType(type);

  return {
    id,
    type,
    name: "Demo",
    visual: {
      x,
      y,
      width: size,
      height: type === "circle" ? size : 96,
      rotation: 0,
      zIndex: params.index,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: createDemoDataBindings({ type }),
    },
  };
}

function createNodeFromMaterial(params: {
  material: MaterialItem;
  dropWorld: { x: number; y: number };
  zIndex: number;
}): NodeInstance {
  const width = Number.isFinite(params.material.defaultVisual.width)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.width)
    : MIN_NODE_SIZE;
  const height = Number.isFinite(params.material.defaultVisual.height)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.height)
    : MIN_NODE_SIZE;
  const style = getDefaultVisualStyleForType(params.material.type);

  return {
    id: crypto.randomUUID(),
    type: params.material.type,
    name: getDefaultTextContent(params.material.type, params.material.name),
    visual: {
      x: params.dropWorld.x - width / 2,
      y: params.dropWorld.y - height / 2,
      width,
      height,
      rotation: 0,
      zIndex: params.zIndex,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createDefaultCanvas(): CanvasConfig {
  return {
    sizeMode: CanvasSizeMode.FIT,
    fixedSize: { width: 1920, height: 1080 },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  };
}

function createDefaultHistory(): EditorHistoryState {
  return { past: [], future: [], lastMergeKey: null, lastRecordedAt: 0 };
}

function createDefaultClipboard(): EditorClipboardState {
  return { nodes: [], pasteCount: 0 };
}

function cloneCanvasConfig(canvas: CanvasConfig): CanvasConfig {
  const rawCanvas = toRaw(canvas);
  const rawFixed = toRaw(rawCanvas.fixedSize);
  const rawGrid = toRaw(rawCanvas.grid);

  return {
    sizeMode: rawCanvas.sizeMode,
    fixedSize: { width: rawFixed.width, height: rawFixed.height },
    backgroundColor: rawCanvas.backgroundColor,
    grid: {
      enabled: rawGrid.enabled,
      size: rawGrid.size,
      color: rawGrid.color,
      opacity: rawGrid.opacity,
      strokeWidth: rawGrid.strokeWidth,
    },
  };
}

function cloneDataBindingFormat(format: DataBindingItem["format"]): DataBindingItem["format"] {
  const raw = toRaw(format);
  const next: DataBindingItem["format"] = { unit: raw.unit, precision: raw.precision };
  if (typeof raw.prefix === "string") next.prefix = raw.prefix;
  if (typeof raw.suffix === "string") next.suffix = raw.suffix;
  return next;
}

function cloneDataBindingItem(binding: DataBindingItem): DataBindingItem {
  const raw = toRaw(binding);
  const relative = toRaw(raw.relativeVisual);
  return {
    id: raw.id,
    propertyId: raw.propertyId,
    propertyName: raw.propertyName,
    relativeVisual: {
      x: relative.x,
      y: relative.y,
      fontSize: relative.fontSize,
      fill: relative.fill,
      fontFamily: relative.fontFamily,
      align: relative.align,
      visible: relative.visible,
    },
    format: cloneDataBindingFormat(raw.format),
  };
}

function cloneDeviceInfo(
  deviceInfo: NodeInstance["businessData"]["deviceInfo"],
): NodeInstance["businessData"]["deviceInfo"] {
  const raw = toRaw(deviceInfo);
  const next: NodeInstance["businessData"]["deviceInfo"] = { isBound: raw.isBound };
  if (typeof raw.deviceId === "string") next.deviceId = raw.deviceId;
  if (typeof raw.deviceName === "string") next.deviceName = raw.deviceName;
  return next;
}

function cloneNodeInstance(node: NodeInstance): NodeInstance {
  const raw = toRaw(node);
  const visual = toRaw(raw.visual);
  const business = toRaw(raw.businessData);

  return {
    id: raw.id,
    type: raw.type,
    name: raw.name,
    visual: {
      x: visual.x,
      y: visual.y,
      width: visual.width,
      height: visual.height,
      rotation: visual.rotation,
      zIndex: visual.zIndex,
      scaleX: visual.scaleX,
      scaleY: visual.scaleY,
      opacity: visual.opacity,
      visible: visual.visible,
      fill: visual.fill,
      stroke: visual.stroke,
      strokeWidth: visual.strokeWidth,
    },
    businessData: {
      deviceInfo: cloneDeviceInfo(business.deviceInfo),
      dataBindings: toRaw(business.dataBindings).map((binding) => cloneDataBindingItem(binding)),
    },
  };
}

export const useEditorStore = defineStore("editor", {
  state: (): EditorState => ({
    materials,
    canvas: createDefaultCanvas(),
    nodes: [],
    selectedNodeIds: [],
    history: createDefaultHistory(),
    clipboard: createDefaultClipboard(),
  }),
  getters: {
    canUndo: (state) => state.history.past.length > 0,
    canRedo: (state) => state.history.future.length > 0,
    canPaste: (state) => state.clipboard.nodes.length > 0,
  },
  actions: {
    resetHistoryMergeMeta(): void {
      this.history.lastMergeKey = null;
      this.history.lastRecordedAt = 0;
    },
    captureHistoryCheckpoint(params: { mergeKey: string | null }): void {
      const mergeKey =
        typeof params.mergeKey === "string" && params.mergeKey.length > 0 ? params.mergeKey : null;
      const now = Date.now();
      const shouldMerge =
        mergeKey !== null &&
        mergeKey === this.history.lastMergeKey &&
        now - this.history.lastRecordedAt <= MERGE_WINDOW_MS;

      if (!shouldMerge) {
        this.history.past.push(this.exportDocument());
        if (this.history.past.length > HISTORY_MAX) this.history.past.shift();
        this.history.lastMergeKey = mergeKey;
      }

      this.history.lastRecordedAt = now;
      this.history.future = [];
    },
    checkpointHistory(params: { mergeKey?: string | null } = {}): void {
      const mergeKey =
        typeof params.mergeKey === "string" && params.mergeKey.length > 0 ? params.mergeKey : null;
      this.captureHistoryCheckpoint({ mergeKey });
    },
    clearHistory(): void {
      this.history = createDefaultHistory();
    },
    undo(): void {
      if (this.history.past.length === 0) return;
      const prev = this.history.past.pop();
      if (!prev) return;

      const current = this.exportDocument();
      this.history.future.push(current);
      this.applyDocument(prev);
      this.resetHistoryMergeMeta();
    },
    redo(): void {
      if (this.history.future.length === 0) return;
      const next = this.history.future.pop();
      if (!next) return;

      const current = this.exportDocument();
      this.history.past.push(current);
      if (this.history.past.length > HISTORY_MAX) this.history.past.shift();
      this.applyDocument(next);
      this.resetHistoryMergeMeta();
    },
    addNodeFromMaterial(params: {
      materialType: string;
      dropWorld: { x: number; y: number };
    }): string | null {
      if (!Number.isFinite(params.dropWorld.x) || !Number.isFinite(params.dropWorld.y)) return null;

      const material = this.materials.find((item) => item.type === params.materialType);
      if (!material) return null;

      const maxZIndex = this.nodes.reduce(
        (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
        -1,
      );
      const node = createNodeFromMaterial({
        material,
        dropWorld: params.dropWorld,
        zIndex: maxZIndex + 1,
      });

      this.captureHistoryCheckpoint({ mergeKey: null });
      this.nodes.push(node);
      return node.id;
    },
    addDemoNode(): void {
      this.captureHistoryCheckpoint({ mergeKey: null });
      this.nodes.push(createDemoNode({ index: this.nodes.length }));
    },
    setSelectedNodeIds(ids: string[]): void {
      const existingIds = new Set<string>();
      for (const node of this.nodes) existingIds.add(node.id);

      const seen = new Set<string>();
      const next: string[] = [];
      for (const id of ids) {
        if (seen.has(id)) continue;
        if (!existingIds.has(id)) continue;
        seen.add(id);
        next.push(id);
      }

      this.selectedNodeIds = next;
    },
    clearSelection(): void {
      if (this.selectedNodeIds.length === 0) return;
      this.selectedNodeIds = [];
    },
    copySelectedNodes(): void {
      if (this.selectedNodeIds.length === 0) return;

      const selectedIds = new Set(this.selectedNodeIds);
      const picked = this.nodes
        .map((node, index) => ({ node, index }))
        .filter((item) => selectedIds.has(item.node.id))
        .sort((a, b) => {
          const zA = Number.isFinite(a.node.visual.zIndex) ? a.node.visual.zIndex : 0;
          const zB = Number.isFinite(b.node.visual.zIndex) ? b.node.visual.zIndex : 0;
          const zDiff = zA - zB;
          if (zDiff !== 0) return zDiff;
          return a.index - b.index;
        })
        .map((item) => cloneNodeInstance(item.node));

      if (picked.length === 0) return;

      this.clipboard.nodes = picked;
      this.clipboard.pasteCount = 0;
    },
    pasteClipboard(): string[] {
      if (this.clipboard.nodes.length === 0) return [];

      const delta = PASTE_OFFSET_STEP * (this.clipboard.pasteCount + 1);
      const maxZIndex = this.nodes.reduce(
        (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
        -1,
      );

      const nextNodes: NodeInstance[] = [];
      const nextIds: string[] = [];

      for (const sourceNode of this.clipboard.nodes) {
        const cloned = cloneNodeInstance(sourceNode);
        const id = crypto.randomUUID();
        nextIds.push(id);

        const nextBindings: DataBindingItem[] = cloned.businessData.dataBindings.map((binding) => ({
          ...binding,
          id: crypto.randomUUID(),
        }));

        nextNodes.push({
          ...cloned,
          id,
          visual: {
            ...cloned.visual,
            x: cloned.visual.x + delta,
            y: cloned.visual.y + delta,
            zIndex: maxZIndex + nextNodes.length + 1,
          },
          businessData: {
            ...cloned.businessData,
            dataBindings: nextBindings,
          },
        });
      }

      if (nextNodes.length === 0) return [];

      this.checkpointHistory();
      this.nodes.push(...nextNodes);
      this.setSelectedNodeIds(nextIds);
      this.clipboard.pasteCount += 1;
      return nextIds;
    },
    deleteSelectedNodes(): void {
      if (this.selectedNodeIds.length === 0) return;

      const selectedIds = new Set(this.selectedNodeIds);
      const nextNodes = this.nodes.filter((node) => !selectedIds.has(node.id));
      if (nextNodes.length === this.nodes.length) return;

      this.checkpointHistory();
      this.nodes = nextNodes;
      this.clearSelection();
    },
    patchNodeText(params: { id: string; text: string }): void {
      const index = this.nodes.findIndex((node) => node.id === params.id);
      if (index < 0) return;

      const node = this.nodes[index];
      if (!node || !isTextNodeType(node.type)) return;

      const nextText = params.text;
      if (nextText === node.name) return;

      this.captureHistoryCheckpoint({ mergeKey: null });
      const nextNode: NodeInstance = { ...node, name: nextText };
      this.nodes.splice(index, 1, nextNode);
    },
    patchNodeDeviceInfo(params: { id: string; deviceId: string; deviceName: string }): void {
      const index = this.nodes.findIndex((node) => node.id === params.id);
      if (index < 0) return;

      const node = this.nodes[index];
      if (!node) return;

      const nextDeviceInfo = normalizeDeviceInfo({
        isBound: true,
        deviceId: params.deviceId,
        deviceName: params.deviceName,
      });

      const prev = node.businessData.deviceInfo;
      if (
        prev.isBound === nextDeviceInfo.isBound &&
        prev.deviceId === nextDeviceInfo.deviceId &&
        prev.deviceName === nextDeviceInfo.deviceName
      )
        return;

      this.captureHistoryCheckpoint({ mergeKey: null });
      const nextNode: NodeInstance = {
        ...node,
        businessData: { ...node.businessData, deviceInfo: nextDeviceInfo },
      };
      this.nodes.splice(index, 1, nextNode);
    },
    addNodeDataBinding(params: { nodeId: string }): string | null {
      const index = this.nodes.findIndex((node) => node.id === params.nodeId);
      if (index < 0) return null;

      const node = this.nodes[index];
      if (!node) return null;

      const nextBinding = createDefaultDataBindingItem();
      const nextBindings = [...node.businessData.dataBindings, nextBinding];

      this.captureHistoryCheckpoint({ mergeKey: null });
      const nextNode: NodeInstance = {
        ...node,
        businessData: { ...node.businessData, dataBindings: nextBindings },
      };
      this.nodes.splice(index, 1, nextNode);
      return nextBinding.id;
    },
    patchNodeDataBinding(params: { nodeId: string; binding: DataBindingItem }): void {
      const nodeIndex = this.nodes.findIndex((node) => node.id === params.nodeId);
      if (nodeIndex < 0) return;

      const node = this.nodes[nodeIndex];
      if (!node) return;

      const bindingId = params.binding.id;
      const bindingIndex = node.businessData.dataBindings.findIndex((binding) => binding.id === bindingId);
      if (bindingIndex < 0) return;

      const prevBinding = node.businessData.dataBindings[bindingIndex];
      if (!prevBinding) return;

      const nextBinding = normalizeDataBindingItem(params.binding);
      if (areDataBindingItemsEqual(prevBinding, nextBinding)) return;

      const nextBindings = [...node.businessData.dataBindings];
      nextBindings.splice(bindingIndex, 1, nextBinding);

      this.captureHistoryCheckpoint({ mergeKey: null });
      const nextNode: NodeInstance = {
        ...node,
        businessData: { ...node.businessData, dataBindings: nextBindings },
      };
      this.nodes.splice(nodeIndex, 1, nextNode);
    },
    removeNodeDataBinding(params: { nodeId: string; bindingId: string }): void {
      const index = this.nodes.findIndex((node) => node.id === params.nodeId);
      if (index < 0) return;

      const node = this.nodes[index];
      if (!node) return;

      const nextBindings = node.businessData.dataBindings.filter(
        (binding) => binding.id !== params.bindingId,
      );
      if (nextBindings.length === node.businessData.dataBindings.length) return;

      this.captureHistoryCheckpoint({ mergeKey: null });
      const nextNode: NodeInstance = {
        ...node,
        businessData: { ...node.businessData, dataBindings: nextBindings },
      };
      this.nodes.splice(index, 1, nextNode);
    },
    patchNodesVisual(patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>): void {
      if (patches.length === 0) return;

      const merged = new Map<string, Partial<NodeInstance["visual"]>>();
      for (const item of patches) {
        const existing = merged.get(item.id);
        merged.set(item.id, existing ? { ...existing, ...item.patch } : item.patch);
      }
      if (merged.size === 0) return;

      let changed = false;
      const nextNodes = this.nodes.map((node) => {
        const patch = merged.get(node.id);
        if (!patch) return node;

        const nextVisual = { ...node.visual };
        let visualChanged = false;

        if (typeof patch.x === "number" && Number.isFinite(patch.x) && patch.x !== nextVisual.x) {
          nextVisual.x = patch.x;
          visualChanged = true;
        }

        if (typeof patch.y === "number" && Number.isFinite(patch.y) && patch.y !== nextVisual.y) {
          nextVisual.y = patch.y;
          visualChanged = true;
        }

        if (typeof patch.width === "number" && Number.isFinite(patch.width)) {
          const nextWidth = Math.max(MIN_NODE_SIZE, patch.width);
          if (nextWidth !== nextVisual.width) {
            nextVisual.width = nextWidth;
            visualChanged = true;
          }
        }

        if (typeof patch.height === "number" && Number.isFinite(patch.height)) {
          const nextHeight = Math.max(MIN_NODE_SIZE, patch.height);
          if (nextHeight !== nextVisual.height) {
            nextVisual.height = nextHeight;
            visualChanged = true;
          }
        }

        if (
          typeof patch.rotation === "number" &&
          Number.isFinite(patch.rotation) &&
          patch.rotation !== nextVisual.rotation
        ) {
          nextVisual.rotation = patch.rotation;
          visualChanged = true;
        }

        if (typeof patch.opacity === "number" && Number.isFinite(patch.opacity)) {
          const nextOpacity = clampFloat(patch.opacity, 0, 1);
          if (nextOpacity !== nextVisual.opacity) {
            nextVisual.opacity = nextOpacity;
            visualChanged = true;
          }
        }

        if (
          typeof patch.fill === "string" &&
          patch.fill.length > 0 &&
          patch.fill !== nextVisual.fill
        ) {
          nextVisual.fill = patch.fill;
          visualChanged = true;
        }

        if (
          typeof patch.stroke === "string" &&
          patch.stroke.length > 0 &&
          patch.stroke !== nextVisual.stroke
        ) {
          nextVisual.stroke = patch.stroke;
          visualChanged = true;
        }

        if (typeof patch.strokeWidth === "number" && Number.isFinite(patch.strokeWidth)) {
          const nextStrokeWidth = clampFloat(patch.strokeWidth, 0, MAX_STROKE_WIDTH);
          if (nextStrokeWidth !== nextVisual.strokeWidth) {
            nextVisual.strokeWidth = nextStrokeWidth;
            visualChanged = true;
          }
        }

        if (typeof patch.scaleX === "number" && nextVisual.scaleX !== 1) {
          nextVisual.scaleX = 1;
          visualChanged = true;
        }

        if (typeof patch.scaleY === "number" && nextVisual.scaleY !== 1) {
          nextVisual.scaleY = 1;
          visualChanged = true;
        }

        if (!visualChanged) return node;
        changed = true;
        return { ...node, visual: nextVisual };
      });

      if (!changed) return;
      this.captureHistoryCheckpoint({ mergeKey: "nodesVisual" });
      this.nodes = nextNodes;
    },
    setCanvasSizeMode(mode: CanvasSizeModeType): void {
      if (mode === this.canvas.sizeMode) return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, sizeMode: mode };
    },
    setCanvasFixedSize(width: number, height: number): void {
      if (!Number.isFinite(width) || !Number.isFinite(height)) return;
      const nextWidth = clampInt(width, 1, 16384);
      const nextHeight = clampInt(height, 1, 16384);
      if (
        nextWidth === this.canvas.fixedSize.width &&
        nextHeight === this.canvas.fixedSize.height
      )
        return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, fixedSize: { width: nextWidth, height: nextHeight } };
    },
    setCanvasBackgroundColor(color: string): void {
      if (color === this.canvas.backgroundColor) return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, backgroundColor: color };
    },
    setGridEnabled(enabled: boolean): void {
      if (enabled === this.canvas.grid.enabled) return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, enabled } };
    },
    setGridSize(size: number): void {
      if (!Number.isFinite(size)) return;
      const nextSize = clampInt(size, 4, 512);
      if (nextSize === this.canvas.grid.size) return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, size: nextSize } };
    },
    setGridColor(color: string): void {
      if (color === this.canvas.grid.color) return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, color } };
    },
    setGridOpacity(opacity: number): void {
      if (!Number.isFinite(opacity)) return;
      const nextOpacity = clampFloat(opacity, 0, 1);
      if (nextOpacity === this.canvas.grid.opacity) return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, opacity: nextOpacity } };
    },
    setGridStrokeWidth(strokeWidth: number): void {
      if (!Number.isFinite(strokeWidth)) return;
      const nextStrokeWidth = clampInt(strokeWidth, 1, 8);
      if (nextStrokeWidth === this.canvas.grid.strokeWidth) return;
      this.captureHistoryCheckpoint({ mergeKey: "canvas" });
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, strokeWidth: nextStrokeWidth } };
    },
    exportDocument(): EditorDocument {
      return {
        schemaVersion: EditorSchemaVersion,
        canvas: cloneCanvasConfig(this.canvas),
        nodes: toRaw(this.nodes).map((node) => cloneNodeInstance(node)),
      };
    },
    applyDocument(doc: EditorDocument): void {
      const rawDoc = toRaw(doc);
      this.canvas = cloneCanvasConfig(rawDoc.canvas);
      this.nodes = toRaw(rawDoc.nodes).map((node) => {
        const cloned = cloneNodeInstance(node);
        const style = normalizeVisualStyleForNode({ type: cloned.type, visual: cloned.visual });
        const businessData = normalizeBusinessData(cloned.businessData);
        return { ...cloned, visual: { ...cloned.visual, ...style }, businessData };
      });
      this.selectedNodeIds = [];
    },
  },
});
