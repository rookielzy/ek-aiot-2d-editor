import { defineStore } from "pinia";
import { toRaw } from "vue";

import { createBuiltinMaterials } from "../materials";
import { cloneMaterials } from "../materials/resolve";
import { ZH_CN_MESSAGES } from "../i18n/messages";
import {
  EditorSchemaVersion,
  type CanvasConfig,
  type CanvasSizeMode as CanvasSizeModeType,
  type DataBindingItem,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type PipeGeometryData,
  type PipePoint,
  type RuntimeVisualRule,
} from "../types/schema";
import {
  EditorTool,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../types/interaction";
import { isTextNodeType } from "../utils/nodeTypes";
import {
  fallbackRenderTypeForNodeType,
  MIN_NODE_SIZE,
  shouldKeepRatioForRenderType,
} from "../utils/render";

import { cloneCanvasConfig, cloneNodeInstance } from "./editor/clone";
import { clampFloat, clampInt } from "./editor/clamp";
import {
  HISTORY_MAX,
  MAX_STROKE_WIDTH,
  MERGE_WINDOW_MS,
  PASTE_OFFSET_STEP,
} from "./editor/constants";
import { areDataBindingItemsEqual } from "./editor/equality";
import {
  createDefaultCanvas,
  createDefaultClipboard,
  createDefaultDataBindingItem,
  createDefaultHistory,
  createDemoNode,
  createNodeFromMaterial,
  createDefaultSnappingConfig,
} from "./editor/factories";
import { normalizePipeWorldPoints } from "./editor/pipe";
import {
  buildAlignPatches,
  buildDistributePatches,
  buildMatchSizePatches,
  type AlignKind,
  type DistributeKind,
  type MatchSizeKind,
} from "./editor/geometryOps";
import {
  buildLayerReorderPatches,
  buildLayerStepMovePatches,
  type LayerPatch,
  type LayerReorderKind,
  type LayerStepMoveKind,
} from "./editor/layerOps";
import {
  normalizeBusinessData,
  normalizeDataBindingItem,
  normalizeDeviceInfo,
  normalizeRuntimeStyle,
  normalizeVisualStyleForNode,
} from "./editor/normalize";

export interface EditorState {
  materials: MaterialItem[];
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  selectedNodeIds: string[];
  activeTool: EditorToolValue;
  snapping: SnappingConfig;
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

export const DEFAULT_EDITOR_STORE_ID = "editor";

function normalizeEditorStoreId(storeId?: string | null): string {
  if (typeof storeId !== "string") return DEFAULT_EDITOR_STORE_ID;
  const trimmedStoreId = storeId.trim();
  return trimmedStoreId.length > 0 ? trimmedStoreId : DEFAULT_EDITOR_STORE_ID;
}

function createEditorStoreDefinition(storeId: string) {
  return defineStore(storeId, {
    state: (): EditorState => ({
      materials: createBuiltinMaterials(),
      canvas: createDefaultCanvas(),
      nodes: [],
      selectedNodeIds: [],
      activeTool: EditorTool.SELECT,
      snapping: createDefaultSnappingConfig(),
      history: createDefaultHistory(),
      clipboard: createDefaultClipboard(),
    }),
    getters: {
      canUndo: (state) => state.history.past.length > 0,
      canRedo: (state) => state.history.future.length > 0,
      canPaste: (state) => state.clipboard.nodes.length > 0,
    },
    actions: {
      setMaterials(nextMaterials: MaterialItem[]): void {
        this.materials = cloneMaterials(nextMaterials);
      },
      resetHistoryMergeMeta(): void {
        this.history.lastMergeKey = null;
        this.history.lastRecordedAt = 0;
      },
      captureHistoryCheckpoint(params: { mergeKey: string | null }): void {
        const mergeKey =
          typeof params.mergeKey === "string" && params.mergeKey.length > 0
            ? params.mergeKey
            : null;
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
          typeof params.mergeKey === "string" && params.mergeKey.length > 0
            ? params.mergeKey
            : null;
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
        textMultiFallback?: string;
      }): string | null {
        if (!Number.isFinite(params.dropWorld.x) || !Number.isFinite(params.dropWorld.y))
          return null;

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
          textMultiFallback: params.textMultiFallback,
        });

        this.captureHistoryCheckpoint({ mergeKey: null });
        this.nodes.push(node);
        return node.id;
      },
      addDemoNode(): void {
        this.captureHistoryCheckpoint({ mergeKey: null });
        this.nodes.push(createDemoNode({ index: this.nodes.length }));
      },
      addPipeFromWorldPoints(params: { points: PipePoint[]; name?: string }): string | null {
        const normalized = normalizePipeWorldPoints(params.points);
        if (!normalized) return null;

        const maxZIndex = this.nodes.reduce(
          (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
          -1,
        );
        const node: NodeInstance = {
          id: crypto.randomUUID(),
          type: "pipe_path",
          name: params.name ?? ZH_CN_MESSAGES.defaults.pipeName,
          visual: {
            x: normalized.visual.x,
            y: normalized.visual.y,
            width: normalized.visual.width,
            height: normalized.visual.height,
            rotation: 0,
            zIndex: maxZIndex + 1,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            visible: true,
            fill: "#000000",
            stroke: "#0f172a",
            strokeWidth: 4,
          },
          geometryData: {
            kind: "pipe_path",
            points: normalized.localPoints,
            cornerRadius: 0,
            dashed: false,
            arrowStart: false,
            arrowEnd: false,
          },
          businessData: {
            deviceInfo: { isBound: false },
            dataBindings: [],
          },
        };

        this.captureHistoryCheckpoint({ mergeKey: null });
        this.nodes.push(node);
        return node.id;
      },
      patchPipeFromWorldPoints(params: { id: string; pointsWorld: PipePoint[] }): void {
        const index = this.nodes.findIndex((node) => node.id === params.id);
        if (index < 0) return;

        const node = this.nodes[index];
        if (!node) return;
        if (node.type !== "pipe_path") return;

        const geometry = node.geometryData;
        if (!geometry || geometry.kind !== "pipe_path") return;

        const normalized = normalizePipeWorldPoints(params.pointsWorld);
        if (!normalized) return;

        const nextGeometryPoints = normalized.localPoints;

        let geometryChanged = geometry.points.length !== nextGeometryPoints.length;
        if (!geometryChanged) {
          for (const [i, prevPoint] of geometry.points.entries()) {
            const nextPoint = nextGeometryPoints[i];
            if (!nextPoint) {
              geometryChanged = true;
              break;
            }
            if (prevPoint.x !== nextPoint.x || prevPoint.y !== nextPoint.y) {
              geometryChanged = true;
              break;
            }
          }
        }

        const prevVisual = node.visual;
        const nextVisualBase = normalized.visual;
        const visualChanged =
          prevVisual.x !== nextVisualBase.x ||
          prevVisual.y !== nextVisualBase.y ||
          prevVisual.width !== nextVisualBase.width ||
          prevVisual.height !== nextVisualBase.height;

        if (!geometryChanged && !visualChanged) return;

        this.captureHistoryCheckpoint({ mergeKey: null });
        const nextNode: NodeInstance = {
          ...node,
          visual: { ...node.visual, ...normalized.visual },
          geometryData: { ...geometry, points: nextGeometryPoints },
        };
        this.nodes.splice(index, 1, nextNode);
      },
      patchPipeGeometryStyle(params: {
        id: string;
        patch: Partial<
          Pick<
            PipeGeometryData,
            | "dashed"
            | "cornerRadius"
            | "arrowStart"
            | "arrowEnd"
            | "flowEnabled"
            | "flowBindingKey"
            | "flowActiveValues"
            | "flowReverseValues"
            | "flowSpeedMode"
            | "flowSpeed"
            | "flowSpeedBindingKey"
          >
        >;
      }): void {
        const index = this.nodes.findIndex((node) => node.id === params.id);
        if (index < 0) return;

        const node = this.nodes[index];
        if (!node || node.type !== "pipe_path") return;

        const geometry = node.geometryData;
        if (!geometry || geometry.kind !== "pipe_path") return;

        const patch = params.patch;
        const nextGeometry: PipeGeometryData = { ...geometry };

        type FlowValueList = NonNullable<PipeGeometryData["flowActiveValues"]>;

        function areFlowValueListsEqual(
          left: FlowValueList | undefined,
          right: FlowValueList | undefined,
        ): boolean {
          if (!left || left.length === 0) return !right || right.length === 0;
          if (!right || right.length === 0) return false;
          if (left.length !== right.length) return false;
          for (const [index, value] of left.entries()) {
            if (right[index] !== value) return false;
          }
          return true;
        }

        function normalizeFlowValues(values: FlowValueList): FlowValueList | undefined {
          const next: Array<string | number | boolean> = [];
          for (const value of values) {
            if (typeof value === "number") {
              if (!Number.isFinite(value)) continue;
              next.push(value);
              continue;
            }
            if (typeof value === "string") {
              const trimmed = value.trim();
              if (trimmed.length === 0) continue;
              next.push(trimmed);
              continue;
            }
            next.push(value);
          }
          return next.length > 0 ? next : undefined;
        }

        let changed = false;

        if (typeof patch.dashed === "boolean" && patch.dashed !== nextGeometry.dashed) {
          nextGeometry.dashed = patch.dashed;
          changed = true;
        }

        if (typeof patch.cornerRadius === "number" && Number.isFinite(patch.cornerRadius)) {
          const nextCornerRadius = patch.cornerRadius <= 0 ? 0 : 1;
          if (nextCornerRadius !== nextGeometry.cornerRadius) {
            nextGeometry.cornerRadius = nextCornerRadius;
            changed = true;
          }
        }

        if (typeof patch.arrowStart === "boolean" && patch.arrowStart !== nextGeometry.arrowStart) {
          nextGeometry.arrowStart = patch.arrowStart;
          changed = true;
        }

        if (typeof patch.arrowEnd === "boolean" && patch.arrowEnd !== nextGeometry.arrowEnd) {
          nextGeometry.arrowEnd = patch.arrowEnd;
          changed = true;
        }

        if (
          typeof patch.flowEnabled === "boolean" &&
          patch.flowEnabled !== nextGeometry.flowEnabled
        ) {
          nextGeometry.flowEnabled = patch.flowEnabled;
          changed = true;
        }

        if (typeof patch.flowBindingKey === "string") {
          const trimmed = patch.flowBindingKey.trim();
          const nextFlowBindingKey = trimmed.length > 0 ? trimmed : undefined;
          if (nextFlowBindingKey !== nextGeometry.flowBindingKey) {
            nextGeometry.flowBindingKey = nextFlowBindingKey;
            changed = true;
          }
        }

        if (patch.flowActiveValues !== undefined) {
          const nextFlowActiveValues = normalizeFlowValues(patch.flowActiveValues);
          if (!areFlowValueListsEqual(nextFlowActiveValues, nextGeometry.flowActiveValues)) {
            nextGeometry.flowActiveValues = nextFlowActiveValues;
            changed = true;
          }
        }

        if (patch.flowReverseValues !== undefined) {
          const nextFlowReverseValues = normalizeFlowValues(patch.flowReverseValues);
          if (!areFlowValueListsEqual(nextFlowReverseValues, nextGeometry.flowReverseValues)) {
            nextGeometry.flowReverseValues = nextFlowReverseValues;
            changed = true;
          }
        }

        if ("flowSpeedMode" in patch) {
          const nextFlowSpeedMode = patch.flowSpeedMode === "value" ? "value" : undefined;
          if (nextFlowSpeedMode !== nextGeometry.flowSpeedMode) {
            nextGeometry.flowSpeedMode = nextFlowSpeedMode;
            changed = true;
          }
        }

        if ("flowSpeed" in patch) {
          const nextFlowSpeed =
            typeof patch.flowSpeed === "number" && Number.isFinite(patch.flowSpeed)
              ? clampFloat(patch.flowSpeed, 0, 2000)
              : undefined;
          if (nextFlowSpeed !== nextGeometry.flowSpeed) {
            nextGeometry.flowSpeed = nextFlowSpeed;
            changed = true;
          }
        }

        if (typeof patch.flowSpeedBindingKey === "string") {
          const trimmed = patch.flowSpeedBindingKey.trim();
          const nextFlowSpeedBindingKey = trimmed.length > 0 ? trimmed : undefined;
          if (nextFlowSpeedBindingKey !== nextGeometry.flowSpeedBindingKey) {
            nextGeometry.flowSpeedBindingKey = nextFlowSpeedBindingKey;
            changed = true;
          }
        }

        if (!changed) return;

        this.captureHistoryCheckpoint({ mergeKey: null });
        const nextNode: NodeInstance = { ...node, geometryData: nextGeometry };
        this.nodes.splice(index, 1, nextNode);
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
      setActiveTool(tool: EditorToolValue): void {
        if (tool === this.activeTool) return;
        this.activeTool = tool;
        if (tool === EditorTool.DRAW_PIPE) this.selectedNodeIds = [];
      },
      alignSelectedNodes(params: { kind: AlignKind }): void {
        if (this.selectedNodeIds.length < 2) return;

        const selectedIds = new Set(this.selectedNodeIds);
        const selectedNodes = this.nodes.filter((node) => selectedIds.has(node.id));
        if (selectedNodes.length < 2) return;

        const patches = buildAlignPatches({ nodes: selectedNodes, kind: params.kind });
        if (patches.length === 0) return;

        this.patchNodesVisual(patches);
      },
      distributeSelectedNodes(params: { kind: DistributeKind }): void {
        if (this.selectedNodeIds.length < 3) return;

        const selectedIds = new Set(this.selectedNodeIds);
        const selectedItems = this.nodes
          .map((node, sortIndex) => ({ node, sortIndex }))
          .filter((item) => selectedIds.has(item.node.id));
        if (selectedItems.length < 3) return;

        const patches = buildDistributePatches({
          items: selectedItems,
          kind: params.kind,
        });
        if (patches.length === 0) return;

        this.patchNodesVisual(patches);
      },
      matchSelectedSizes(params: { kind: MatchSizeKind }): void {
        if (this.selectedNodeIds.length < 2) return;

        const selectedIds = new Set(this.selectedNodeIds);
        const selectedItems = this.nodes
          .filter((node) => selectedIds.has(node.id))
          .map((node) => {
            const material = this.materials.find((item) => item.type === node.type);
            const renderType = material
              ? material.defaultVisual.renderType
              : fallbackRenderTypeForNodeType(node.type);

            return {
              node,
              keepRatio: shouldKeepRatioForRenderType(renderType),
            };
          });
        if (selectedItems.length < 2) return;

        const patches = buildMatchSizePatches({
          items: selectedItems,
          kind: params.kind,
        });
        if (patches.length === 0) return;

        this.patchNodesVisual(patches);
      },
      setSelectedNodesVisible(visible: boolean): void {
        if (this.selectedNodeIds.length < 2) return;

        const selectedIds = new Set(this.selectedNodeIds);
        const patches = this.nodes
          .filter((node) => selectedIds.has(node.id) && node.visual.visible !== visible)
          .map((node) => ({
            id: node.id,
            patch: { visible },
          }));

        if (patches.length === 0) return;
        this.patchNodesVisual(patches);
      },
      nudgeSelectedNodes(params: { dx: number; dy: number }): void {
        const { dx, dy } = params;
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
        if (dx === 0 && dy === 0) return;
        if (this.selectedNodeIds.length === 0) return;

        const selectedIds = new Set(this.selectedNodeIds);
        const patches = this.nodes
          .filter((node) => selectedIds.has(node.id))
          .map((node) => ({
            id: node.id,
            patch: {
              x: node.visual.x + dx,
              y: node.visual.y + dy,
            },
          }));

        if (patches.length === 0) return;
        this.patchNodesVisual(patches);
      },
      applyLayerPatches(patches: LayerPatch[]): void {
        if (patches.length === 0) return;

        const nextZIndexById = new Map<string, number>();
        for (const patch of patches) nextZIndexById.set(patch.id, patch.zIndex);

        let changed = false;
        const nextNodes = this.nodes.map((node) => {
          const nextZIndex = nextZIndexById.get(node.id);
          if (nextZIndex === undefined || node.visual.zIndex === nextZIndex) return node;
          changed = true;
          return {
            ...node,
            visual: {
              ...node.visual,
              zIndex: nextZIndex,
            },
          };
        });

        if (!changed) return;
        this.captureHistoryCheckpoint({ mergeKey: null });
        this.nodes = nextNodes;
      },
      applyLayerReorder(kind: LayerReorderKind): void {
        if (this.selectedNodeIds.length === 0) return;

        const patches = buildLayerReorderPatches({
          nodes: this.nodes,
          selectedNodeIds: this.selectedNodeIds,
          kind,
        });
        this.applyLayerPatches(patches);
      },
      applyLayerStepMove(kind: LayerStepMoveKind): void {
        if (this.selectedNodeIds.length === 0) return;

        const patches = buildLayerStepMovePatches({
          nodes: this.nodes,
          selectedNodeIds: this.selectedNodeIds,
          kind,
        });
        this.applyLayerPatches(patches);
      },
      bringSelectedToFront(): void {
        this.applyLayerReorder("front");
      },
      sendSelectedToBack(): void {
        this.applyLayerReorder("back");
      },
      bringSelectedForward(): void {
        this.applyLayerStepMove("forward");
      },
      sendSelectedBackward(): void {
        this.applyLayerStepMove("backward");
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

          const nextBindings: DataBindingItem[] = cloned.businessData.dataBindings.map(
            (binding) => ({
              ...binding,
              id: crypto.randomUUID(),
            }),
          );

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
      addNodeVisualRule(params: {
        nodeId: string;
        target: RuntimeVisualRule["target"];
      }): string | null {
        const index = this.nodes.findIndex((node) => node.id === params.nodeId);
        if (index < 0) return null;

        const node = this.nodes[index];
        if (!node) return null;

        const existingRules = node.runtimeStyle?.visualRules ?? [];
        const existing = existingRules.find((rule) => rule.target === params.target) ?? null;
        if (existing) return existing.id;

        const id = crypto.randomUUID();
        const target = params.target;

        let nextRule: RuntimeVisualRule;
        if (target === "fill") nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
        else if (target === "stroke")
          nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
        else if (target === "opacity")
          nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
        else if (target === "blink")
          nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
        else nextRule = { id, propertyId: "", target: "visible", mode: "enum", cases: [] };

        this.captureHistoryCheckpoint({ mergeKey: null });
        const nextRules = [...existingRules, nextRule];
        const nextNode: NodeInstance = {
          ...node,
          runtimeStyle: { visualRules: nextRules },
        };
        this.nodes.splice(index, 1, nextNode);
        return nextRule.id;
      },
      patchNodeVisualRule(params: { nodeId: string; rule: RuntimeVisualRule }): void {
        const index = this.nodes.findIndex((node) => node.id === params.nodeId);
        if (index < 0) return;

        const node = this.nodes[index];
        if (!node) return;

        const existingRules = node.runtimeStyle?.visualRules ?? [];
        const ruleIndex = existingRules.findIndex((rule) => rule.id === params.rule.id);
        if (ruleIndex < 0) return;

        const prevRule = existingRules[ruleIndex];
        if (!prevRule) return;

        const normalized = normalizeRuntimeStyle({
          visualRules: [params.rule],
        })?.visualRules?.[0];
        if (!normalized) return;

        const nextRule = normalized;
        const unchanged =
          nextRule.id === prevRule.id &&
          nextRule.propertyId === prevRule.propertyId &&
          nextRule.target === prevRule.target &&
          nextRule.mode === prevRule.mode &&
          (() => {
            if (nextRule.mode === "boolean") {
              if (prevRule.mode !== "boolean") return false;
              if (nextRule.cases.length !== prevRule.cases.length) return false;
              for (const [i, item] of nextRule.cases.entries()) {
                const other = prevRule.cases[i];
                if (!other) return false;
                if (item.when !== other.when) return false;
                if (item.value !== other.value) return false;
              }
              return true;
            }

            if (nextRule.mode === "enum") {
              if (prevRule.mode !== "enum") return false;
              if (nextRule.cases.length !== prevRule.cases.length) return false;
              for (const [i, item] of nextRule.cases.entries()) {
                const other = prevRule.cases[i];
                if (!other) return false;
                if (item.when !== other.when) return false;
                if (item.value !== other.value) return false;
              }
              return true;
            }

            if (prevRule.mode !== "threshold") return false;
            if (nextRule.cases.length !== prevRule.cases.length) return false;
            for (const [i, item] of nextRule.cases.entries()) {
              const other = prevRule.cases[i];
              if (!other) return false;
              if (item.when.min !== other.when.min) return false;
              if (item.when.max !== other.when.max) return false;
              if (item.value !== other.value) return false;
            }
            return true;
          })();

        if (unchanged) return;

        this.captureHistoryCheckpoint({ mergeKey: null });
        const nextRules = [...existingRules];
        nextRules.splice(ruleIndex, 1, nextRule);

        const nextNode: NodeInstance = {
          ...node,
          runtimeStyle: nextRules.length > 0 ? { visualRules: nextRules } : undefined,
        };
        this.nodes.splice(index, 1, nextNode);
      },
      removeNodeVisualRule(params: { nodeId: string; ruleId: string }): void {
        const index = this.nodes.findIndex((node) => node.id === params.nodeId);
        if (index < 0) return;

        const node = this.nodes[index];
        if (!node) return;

        const existingRules = node.runtimeStyle?.visualRules ?? [];
        if (existingRules.length === 0) return;

        const nextRules = existingRules.filter((rule) => rule.id !== params.ruleId);
        if (nextRules.length === existingRules.length) return;

        this.captureHistoryCheckpoint({ mergeKey: null });
        const nextNode: NodeInstance = {
          ...node,
          runtimeStyle: nextRules.length > 0 ? { visualRules: nextRules } : undefined,
        };
        this.nodes.splice(index, 1, nextNode);
      },
      addNodeDataBinding(params: { nodeId: string; propertyName?: string }): string | null {
        const index = this.nodes.findIndex((node) => node.id === params.nodeId);
        if (index < 0) return null;

        const node = this.nodes[index];
        if (!node) return null;

        const nextBinding = createDefaultDataBindingItem({
          propertyName: params.propertyName,
        });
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
        const bindingIndex = node.businessData.dataBindings.findIndex(
          (binding) => binding.id === bindingId,
        );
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
      patchNodesVisual(
        patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
      ): void {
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

          const isPipe = node.type === "pipe_path" || node.geometryData?.kind === "pipe_path";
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

          if (!isPipe && typeof patch.width === "number" && Number.isFinite(patch.width)) {
            const nextWidth = Math.max(MIN_NODE_SIZE, patch.width);
            if (nextWidth !== nextVisual.width) {
              nextVisual.width = nextWidth;
              visualChanged = true;
            }
          }

          if (!isPipe && typeof patch.height === "number" && Number.isFinite(patch.height)) {
            const nextHeight = Math.max(MIN_NODE_SIZE, patch.height);
            if (nextHeight !== nextVisual.height) {
              nextVisual.height = nextHeight;
              visualChanged = true;
            }
          }

          if (
            !isPipe &&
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

          if (typeof patch.visible === "boolean" && patch.visible !== nextVisual.visible) {
            nextVisual.visible = patch.visible;
            visualChanged = true;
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

          if (!isPipe && typeof patch.scaleX === "number" && nextVisual.scaleX !== 1) {
            nextVisual.scaleX = 1;
            visualChanged = true;
          }

          if (!isPipe && typeof patch.scaleY === "number" && nextVisual.scaleY !== 1) {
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
        this.canvas = {
          ...this.canvas,
          grid: { ...this.canvas.grid, strokeWidth: nextStrokeWidth },
        };
      },
      setSnappingEnabled(enabled: boolean): void {
        if (enabled === this.snapping.enabled) return;
        this.snapping = { ...this.snapping, enabled };
      },
      setSnappingThresholdPx(thresholdPx: number): void {
        if (!Number.isFinite(thresholdPx)) return;
        const nextThresholdPx = clampInt(thresholdPx, 1, 32);
        if (nextThresholdPx === this.snapping.thresholdPx) return;
        this.snapping = { ...this.snapping, thresholdPx: nextThresholdPx };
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
          const runtimeStyle = normalizeRuntimeStyle(cloned.runtimeStyle);
          return { ...cloned, visual: { ...cloned.visual, ...style }, businessData, runtimeStyle };
        });
        this.selectedNodeIds = [];
      },
    },
  });
}

export type EditorStoreDefinition = ReturnType<typeof createEditorStoreDefinition>;
export type EditorStore = ReturnType<EditorStoreDefinition>;

const editorStoreDefinitionCache = new Map<string, EditorStoreDefinition>();

export function createEditorStore(storeId?: string | null): EditorStoreDefinition {
  const resolvedStoreId = normalizeEditorStoreId(storeId);
  const cachedStoreDefinition = editorStoreDefinitionCache.get(resolvedStoreId);
  if (cachedStoreDefinition) return cachedStoreDefinition;

  const storeDefinition = createEditorStoreDefinition(resolvedStoreId);
  editorStoreDefinitionCache.set(resolvedStoreId, storeDefinition);
  return storeDefinition;
}

export const useEditorStore = createEditorStore(DEFAULT_EDITOR_STORE_ID);
