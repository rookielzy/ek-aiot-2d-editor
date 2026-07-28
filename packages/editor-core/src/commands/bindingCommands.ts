import type { DataBindingItem, NodeInstance, PendingDataBindingItem } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  requireNonBlankIdentity,
  type JsonIntentProjection,
} from "./contentCommandSupport";
import {
  areDataBindingItemsEqual,
  cloneDataBindingItem,
  clonePendingDataBindingItem,
  normalizeDataBindingItem,
  normalizePendingDataBindingItem,
} from "./documentOperations";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_DATA_BINDING_NAME_FALLBACK = "New Binding";

export type AddNodeDataBindingCommandOutput = { readonly bindingId: string };

type DataBindingIntentValue = JsonIntentProjection<DataBindingItem>;
type PendingDataBindingIntentValue = JsonIntentProjection<PendingDataBindingItem>;

type AddNodeDataBindingIntent = {
  readonly nodeId: string;
  readonly binding: DataBindingIntentValue;
};

type UpdateNodeDataBindingIntent = AddNodeDataBindingIntent;

type RemoveNodeDataBindingIntent = {
  readonly nodeId: string;
  readonly bindingId: string;
};

type UpsertNodePendingDataBindingIntent = {
  readonly nodeId: string;
  readonly binding: PendingDataBindingIntentValue;
};

type RemoveNodePendingDataBindingIntent = RemoveNodeDataBindingIntent;

type ResolveNodePendingDataBindingIntent = {
  readonly nodeId: string;
  readonly pendingBindingId: string;
  readonly binding: DataBindingIntentValue;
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

function arePendingBindingsEqual(
  left: DeepReadonly<PendingDataBindingItem>,
  right: DeepReadonly<PendingDataBindingItem>,
): boolean {
  return (
    left.id === right.id &&
    left.status === right.status &&
    left.propertyName === right.propertyName &&
    left.propertyIdHint === right.propertyIdHint &&
    left.reason === right.reason
  );
}

function upsertDataBinding(
  bindings: readonly DataBindingItem[],
  binding: DeepReadonly<DataBindingItem>,
): DataBindingItem[] | undefined {
  const index = bindings.findIndex((candidate) => candidate.id === binding.id);
  if (index < 0) return [...bindings, cloneDataBindingItem(binding)];
  const previous = bindings[index];
  if (previous && areDataBindingItemsEqual(previous, binding)) return undefined;
  const next = [...bindings];
  next[index] = cloneDataBindingItem(binding);
  return next;
}

export function resolveNodesWithUpsertedDataBinding(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<UpdateNodeDataBindingIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  const node = nodes[nodeIndex];
  if (!node) return undefined;
  const dataBindings = upsertDataBinding(node.businessData.dataBindings, intent.binding);
  if (!dataBindings) return undefined;
  return replaceNodeAt(nodes, nodeIndex, {
    ...node,
    businessData: { ...node.businessData, dataBindings },
  });
}

export function resolveNodesWithUpsertedPendingDataBinding(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<UpsertNodePendingDataBindingIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  const node = nodes[nodeIndex];
  if (!node) return undefined;
  const pendingBindings = node.businessData.pendingBindings ?? [];
  const bindingIndex = pendingBindings.findIndex((binding) => binding.id === intent.binding.id);
  if (bindingIndex >= 0) {
    const previous = pendingBindings[bindingIndex];
    if (previous && arePendingBindingsEqual(previous, intent.binding)) return undefined;
  }
  const nextPending = [...pendingBindings];
  const binding = clonePendingDataBindingItem(intent.binding);
  if (bindingIndex < 0) nextPending.push(binding);
  else nextPending[bindingIndex] = binding;
  return replaceNodeAt(nodes, nodeIndex, {
    ...node,
    businessData: { ...node.businessData, pendingBindings: nextPending },
  });
}

export function resolveNodesWithRemovedPendingDataBinding(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<RemoveNodePendingDataBindingIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  const node = nodes[nodeIndex];
  if (!node?.businessData.pendingBindings) return undefined;
  const nextPending = node.businessData.pendingBindings.filter(
    (binding) => binding.id !== intent.bindingId,
  );
  if (nextPending.length === node.businessData.pendingBindings.length) return undefined;
  const businessData = { ...node.businessData };
  if (nextPending.length > 0) businessData.pendingBindings = nextPending;
  else delete businessData.pendingBindings;
  return replaceNodeAt(nodes, nodeIndex, { ...node, businessData });
}

export function resolveNodesWithResolvedPendingDataBinding(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<ResolveNodePendingDataBindingIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  const node = nodes[nodeIndex];
  if (!node?.businessData.pendingBindings?.some((item) => item.id === intent.pendingBindingId)) {
    return undefined;
  }
  const dataBindings =
    upsertDataBinding(node.businessData.dataBindings, intent.binding) ??
    node.businessData.dataBindings.map(cloneDataBindingItem);
  const pendingBindings = node.businessData.pendingBindings.filter(
    (item) => item.id !== intent.pendingBindingId,
  );
  const businessData: NodeInstance["businessData"] = { ...node.businessData, dataBindings };
  if (pendingBindings.length > 0) businessData.pendingBindings = pendingBindings;
  else delete businessData.pendingBindings;
  return replaceNodeAt(nodes, nodeIndex, { ...node, businessData });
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

export function createUpsertNodeDataBindingCommand(input: {
  readonly nodeId: string;
  readonly binding: DataBindingItem;
}): DocumentCommand {
  const binding = projectDataBindingReplacement(input.binding);
  requireNonBlankIdentity(binding.id, "Binding ID");
  const intent: UpdateNodeDataBindingIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    binding,
  };
  return issueDocumentCommand({ type: "node.binding.upsert" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithUpsertedDataBinding(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}

export function createUpsertNodePendingDataBindingCommand(input: {
  readonly nodeId: string;
  readonly binding: PendingDataBindingItem;
}): DocumentCommand {
  const binding = normalizePendingDataBindingItem(input.binding);
  requireNonBlankIdentity(binding.id, "Pending binding ID");
  const intent: UpsertNodePendingDataBindingIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    binding,
  };
  return issueDocumentCommand(
    { type: "node.binding.pending-upsert" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithUpsertedPendingDataBinding(draft.nodes, frozenIntent);
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}

export function createRemoveNodePendingDataBindingCommand(input: {
  readonly nodeId: string;
  readonly bindingId: string;
}): DocumentCommand {
  const intent: RemoveNodePendingDataBindingIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    bindingId: requireNonBlankIdentity(input.bindingId, "Pending binding ID"),
  };
  return issueDocumentCommand(
    { type: "node.binding.pending-remove" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithRemovedPendingDataBinding(draft.nodes, frozenIntent);
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}

export function createResolveNodePendingDataBindingCommand(input: {
  readonly nodeId: string;
  readonly pendingBindingId: string;
  readonly binding: DataBindingItem;
}): DocumentCommand {
  const binding = projectDataBindingReplacement(input.binding);
  requireNonBlankIdentity(binding.id, "Binding ID");
  const intent: ResolveNodePendingDataBindingIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    pendingBindingId: requireNonBlankIdentity(input.pendingBindingId, "Pending binding ID"),
    binding,
  };
  return issueDocumentCommand(
    { type: "node.binding.pending-resolve" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithResolvedPendingDataBinding(draft.nodes, frozenIntent);
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}
