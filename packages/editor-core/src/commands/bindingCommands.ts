import type { DataBindingItem, NodeInstance } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  requireNonBlankIdentity,
  type JsonIntentProjection,
} from "./contentCommandSupport";
import {
  areDataBindingItemsEqual,
  cloneDataBindingItem,
  normalizeDataBindingItem,
} from "./documentOperations";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_DATA_BINDING_NAME_FALLBACK = "New Binding";
const BINDING_DEFAULT_OFFSET_Y = -20;
const BINDING_ROW_STEP_Y = 22;
const BINDING_COL_STEP_X = 120;
const BINDING_OVERLAP_THRESHOLD_X = 90;
const BINDING_OVERLAP_THRESHOLD_Y = 18;
const BINDING_ROWS_PER_COLUMN = 4;

export type AddNodeDataBindingCommandOutput = { readonly bindingId: string };

type DataBindingIntentValue = JsonIntentProjection<DataBindingItem>;

type AddNodeDataBindingIntent = {
  readonly nodeId: string;
  readonly binding: DataBindingIntentValue;
  readonly autoPosition: boolean;
};

type UpdateNodeDataBindingIntent = {
  readonly nodeId: string;
  readonly binding: DataBindingIntentValue;
};

type RemoveNodeDataBindingIntent = {
  readonly nodeId: string;
  readonly bindingId: string;
};

export function buildDataBindingPositionPatch(
  nodes: readonly DeepReadonly<NodeInstance>[],
  { nodeId, bindingId, x, y }: { nodeId: string; bindingId: string; x: number; y: number },
): { nodeId: string; binding: DataBindingItem } | null {
  const point = nodes
    .find((node) => node.id === nodeId)
    ?.businessData.dataBindings.find((item) => item.id === bindingId);
  if (!point) return null;
  const binding = cloneDataBindingItem(point);
  binding.relativeVisual.x = x;
  binding.relativeVisual.y = y;
  return { nodeId, binding };
}

export function computeNextDataBindingPosition(
  node: DeepReadonly<Pick<NodeInstance, "visual">>,
  existingBindings: readonly DeepReadonly<DataBindingItem>[],
): { x: number; y: number } {
  const isOccupied = (x: number, y: number): boolean =>
    existingBindings.some(
      (binding) =>
        Math.abs(binding.relativeVisual.x - x) < BINDING_OVERLAP_THRESHOLD_X &&
        Math.abs(binding.relativeVisual.y - y) < BINDING_OVERLAP_THRESHOLD_Y,
    );

  const height =
    Number.isFinite(node.visual.height) && node.visual.height > 0 ? node.visual.height : 48;
  const width =
    Number.isFinite(node.visual.width) && node.visual.width > 0 ? node.visual.width : 48;

  const candidates: Array<{ x: number; y: number }> = [];
  // Prefer stacked rows above the node first.
  for (let row = 0; row < BINDING_ROWS_PER_COLUMN; row += 1) {
    candidates.push({ x: 0, y: BINDING_DEFAULT_OFFSET_Y - row * BINDING_ROW_STEP_Y });
  }
  // Then rows below the node.
  for (let row = 0; row < BINDING_ROWS_PER_COLUMN; row += 1) {
    candidates.push({ x: 0, y: Math.round(height + 8 + row * BINDING_ROW_STEP_Y) });
  }
  // Then rows to the right of the node.
  for (let row = 0; row < BINDING_ROWS_PER_COLUMN; row += 1) {
    candidates.push({ x: Math.round(width + 12), y: row * BINDING_ROW_STEP_Y });
  }
  // Additional columns above the node for dense measurement points.
  for (let col = 1; col <= 6; col += 1) {
    for (let row = 0; row < BINDING_ROWS_PER_COLUMN; row += 1) {
      candidates.push({
        x: col * BINDING_COL_STEP_X,
        y: BINDING_DEFAULT_OFFSET_Y - row * BINDING_ROW_STEP_Y,
      });
    }
  }

  for (const candidate of candidates) {
    if (!isOccupied(candidate.x, candidate.y)) {
      return candidate;
    }
  }

  const index = existingBindings.length;
  const col = Math.floor(index / BINDING_ROWS_PER_COLUMN);
  const row = index % BINDING_ROWS_PER_COLUMN;
  return {
    x: col * BINDING_COL_STEP_X,
    y: BINDING_DEFAULT_OFFSET_Y - row * BINDING_ROW_STEP_Y,
  };
}

export function createDefaultDataBindingWithIdentity(
  bindingId: string,
  params: {
    readonly propertyName?: string;
    readonly fallbackPropertyName?: string;
    readonly propertyId?: string;
    readonly unit?: string;
    readonly showLabel?: boolean;
    readonly relativeVisual?: Partial<DataBindingItem["relativeVisual"]>;
  } = {},
): DataBindingItem {
  const resolvedPropertyName =
    typeof params.propertyName === "string"
      ? params.propertyName
      : typeof params.fallbackPropertyName === "string"
        ? params.fallbackPropertyName
        : DEFAULT_DATA_BINDING_NAME_FALLBACK;

  const rv = params.relativeVisual;
  return normalizeDataBindingItem({
    id: requireNonBlankIdentity(bindingId, "Binding ID"),
    propertyId: params.propertyId ?? "",
    propertyName: resolvedPropertyName,
    relativeVisual: {
      x: typeof rv?.x === "number" && Number.isFinite(rv.x) ? rv.x : 0,
      y: typeof rv?.y === "number" && Number.isFinite(rv.y) ? rv.y : BINDING_DEFAULT_OFFSET_Y,
      fontSize: typeof rv?.fontSize === "number" && Number.isFinite(rv.fontSize) ? rv.fontSize : 13,
      fill: typeof rv?.fill === "string" ? rv.fill : "#0f172a",
      fontFamily: typeof rv?.fontFamily === "string" ? rv.fontFamily : "Arial",
      align: rv?.align ?? "left",
      visible: typeof rv?.visible === "boolean" ? rv.visible : true,
    },
    format: {
      unit: params.unit ?? "",
      precision: 1,
      ...(typeof params.showLabel === "boolean" ? { showLabel: params.showLabel } : {}),
    },
  });
}

export function projectDataBindingReplacement(binding: DataBindingItem): DataBindingItem {
  return normalizeDataBindingItem(binding);
}

function replaceNodeAt(nodes: readonly NodeInstance[], index: number, node: NodeInstance) {
  const nextNodes = [...nodes];
  nextNodes.splice(index, 1, node);
  return nextNodes;
}

export function resolveNodesWithAddedDataBinding(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<AddNodeDataBindingIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  if (nodeIndex < 0) return undefined;

  const node = nodes[nodeIndex];
  if (!node) return undefined;
  if (node.businessData.dataBindings.some((binding) => binding.id === intent.binding.id)) {
    return undefined;
  }

  const nextBinding = cloneDataBindingItem(intent.binding);
  if (intent.autoPosition) {
    const pos = computeNextDataBindingPosition(node, node.businessData.dataBindings);
    nextBinding.relativeVisual.x = pos.x;
    nextBinding.relativeVisual.y = pos.y;
  }

  const nextNode: NodeInstance = {
    ...node,
    businessData: {
      ...node.businessData,
      dataBindings: [...node.businessData.dataBindings, nextBinding],
    },
  };
  return replaceNodeAt(nodes, nodeIndex, nextNode);
}

export function resolveNodesWithUpdatedDataBinding(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<UpdateNodeDataBindingIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  if (nodeIndex < 0) return undefined;

  const node = nodes[nodeIndex];
  if (!node) return undefined;
  const bindingIndex = node.businessData.dataBindings.findIndex(
    (binding) => binding.id === intent.binding.id,
  );
  if (bindingIndex < 0) return undefined;

  const previous = node.businessData.dataBindings[bindingIndex];
  if (!previous || areDataBindingItemsEqual(previous, intent.binding)) return undefined;

  const nextBindings = [...node.businessData.dataBindings];
  nextBindings.splice(bindingIndex, 1, cloneDataBindingItem(intent.binding));
  const nextNode: NodeInstance = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  return replaceNodeAt(nodes, nodeIndex, nextNode);
}

export function resolveNodesWithRemovedDataBinding(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<RemoveNodeDataBindingIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  if (nodeIndex < 0) return undefined;

  const node = nodes[nodeIndex];
  if (!node) return undefined;
  const bindingIndex = node.businessData.dataBindings.findIndex(
    (binding) => binding.id === intent.bindingId,
  );
  if (bindingIndex < 0) return undefined;

  const nextBindings = [...node.businessData.dataBindings];
  nextBindings.splice(bindingIndex, 1);
  const nextNode: NodeInstance = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  return replaceNodeAt(nodes, nodeIndex, nextNode);
}

export function createAddNodeDataBindingCommand(input: {
  readonly nodeId: string;
  readonly propertyName?: string;
  readonly fallbackPropertyName?: string;
  readonly propertyId?: string;
  readonly unit?: string;
  readonly showLabel?: boolean;
  readonly relativeVisual?: Partial<DataBindingItem["relativeVisual"]>;
}): DocumentCommand<AddNodeDataBindingCommandOutput> {
  const nodeId = requireNonBlankIdentity(input.nodeId, "Node ID");
  const bindingId = allocateCommandIdentity("Binding ID");
  const hasExplicitPosition =
    typeof input.relativeVisual?.x === "number" &&
    Number.isFinite(input.relativeVisual.x) &&
    typeof input.relativeVisual?.y === "number" &&
    Number.isFinite(input.relativeVisual.y);
  const intent: AddNodeDataBindingIntent = {
    nodeId,
    binding: createDefaultDataBindingWithIdentity(bindingId, input),
    autoPosition: !hasExplicitPosition,
  };

  return issueDocumentCommand({ type: "node.binding.add" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithAddedDataBinding(draft.nodes, frozenIntent);
    if (!nextNodes) return {};
    draft.nodes = nextNodes;
    return { output: { bindingId: frozenIntent.binding.id } };
  });
}

export function createUpdateNodeDataBindingCommand(input: {
  readonly nodeId: string;
  readonly binding: DataBindingItem;
}): DocumentCommand {
  const binding = projectDataBindingReplacement(input.binding);
  requireNonBlankIdentity(binding.id, "Binding ID");
  const intent: UpdateNodeDataBindingIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    binding,
  };

  return issueDocumentCommand({ type: "node.binding.update" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithUpdatedDataBinding(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}

export function createRemoveNodeDataBindingCommand(input: {
  readonly nodeId: string;
  readonly bindingId: string;
}): DocumentCommand {
  const intent: RemoveNodeDataBindingIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    bindingId: requireNonBlankIdentity(input.bindingId, "Binding ID"),
  };

  return issueDocumentCommand({ type: "node.binding.remove" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithRemovedDataBinding(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}
