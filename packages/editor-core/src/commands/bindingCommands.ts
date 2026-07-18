import type { DataBindingItem, NodeInstance } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import { allocateCommandIdentity, requireNonBlankIdentity } from "./contentCommandSupport";
import {
  areDataBindingItemsEqual,
  cloneDataBindingItem,
  normalizeDataBindingItem,
} from "./documentOperations";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_DATA_BINDING_NAME_FALLBACK = "New Binding";

export type AddNodeDataBindingCommandOutput = { readonly bindingId: string };

type DataBindingIntentValue = {
  id: string;
  propertyId: string;
  propertyName: string;
  relativeVisual: {
    x: number;
    y: number;
    fontSize: number;
    fill: string;
    fontFamily: string;
    align: "left" | "center" | "right";
    visible: boolean;
  };
  format: {
    unit: string;
    precision: number;
    prefix?: string;
    suffix?: string;
  };
};

type AddNodeDataBindingIntent = {
  readonly nodeId: string;
  readonly binding: DataBindingIntentValue;
};

type UpdateNodeDataBindingIntent = AddNodeDataBindingIntent;

type RemoveNodeDataBindingIntent = {
  readonly nodeId: string;
  readonly bindingId: string;
};

export function createDefaultDataBindingWithIdentity(
  bindingId: string,
  params: { readonly propertyName?: string; readonly fallbackPropertyName?: string } = {},
): DataBindingItem {
  const resolvedPropertyName =
    typeof params.propertyName === "string"
      ? params.propertyName
      : typeof params.fallbackPropertyName === "string"
        ? params.fallbackPropertyName
        : DEFAULT_DATA_BINDING_NAME_FALLBACK;

  return normalizeDataBindingItem({
    id: requireNonBlankIdentity(bindingId, "Binding ID"),
    propertyId: "",
    propertyName: resolvedPropertyName,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: 13,
      fill: "#0f172a",
      fontFamily: "Arial",
      align: "left",
      visible: true,
    },
    format: { unit: "", precision: 1 },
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

  const nextNode: NodeInstance = {
    ...node,
    businessData: {
      ...node.businessData,
      dataBindings: [...node.businessData.dataBindings, cloneDataBindingItem(intent.binding)],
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
}): DocumentCommand<AddNodeDataBindingCommandOutput> {
  const nodeId = requireNonBlankIdentity(input.nodeId, "Node ID");
  const bindingId = allocateCommandIdentity("Binding ID");
  const intent: AddNodeDataBindingIntent = {
    nodeId,
    binding: createDefaultDataBindingWithIdentity(bindingId, input),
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
