import { preflightProjectMaterials } from "../materials/projectPackage";
import { copyCondition } from "../runtime/conditions";
import { externalMotionSources } from "../runtime/motionEvents";
import {
  applyClipboardDataSourcesWithCandidates,
  type ClipboardDataConnectionCandidate,
} from "../data-sources/clipboard";
import { createEmptyDataSources } from "../data-sources/defaults";
import type { DataConnection, EditorDataSources, NodeDeviceBinding } from "../data-sources/types";
import {
  EditorSchemaVersion,
  type MaterialItem,
  type NodeInstance,
  type TopologicalConnection,
} from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateUniqueCommandIdentity,
  commandInputTypeError,
  hasValidIdentityNamespace,
  type JsonIntentProjection,
} from "./contentCommandSupport";
import { cloneAndFreezeJsonValue, validateEditorDocument } from "./documentValue";
import { cloneNodeInstance, normalizeEditorDocument } from "./documentOperations";
import { canonicalizeCommandTargetIds } from "./spatialCommandSupport";
import type { DeepReadonly, DocumentCommand } from "./types";

export const PASTE_OFFSET_STEP = 24;

const VALIDATION_CANVAS = {
  sizeMode: "fit",
  fixedSize: { width: 1280, height: 720 },
  backgroundColor: "#ffffff",
  grid: {
    enabled: true,
    size: 24,
    color: "#e2e8f0",
    opacity: 1,
    strokeWidth: 1,
  },
} as const;

type PasteNodeIntentValue = JsonIntentProjection<NodeInstance>;
type PasteConnectionIntentValue = JsonIntentProjection<TopologicalConnection>;
type PasteDataConnectionCandidateIntentValue = {
  readonly sourceConnection: JsonIntentProjection<DataConnection>;
  readonly candidateConnectionId: string;
};
type PasteDataBindingIntentValue = JsonIntentProjection<NodeDeviceBinding>;

export interface PasteNodesCommandInput {
  readonly materials?: readonly DeepReadonly<MaterialItem>[];
  readonly independentMotion?: boolean;
  readonly sequenceGroupId?: string;
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
  readonly topologicalConnections?: readonly DeepReadonly<TopologicalConnection>[];
  readonly dataSources?: DeepReadonly<EditorDataSources>;
  readonly pasteCount: number;
}

export type PasteNodesCommandOutput = {
  readonly nodeIds: string[];
  readonly connectionIds: string[];
  readonly routeNodeIds: string[];
  readonly copiedBoundDeviceIds?: string[];
  readonly externalMotionSourceIds?: string[];
  readonly missingTemplateRefs?: string[];
  readonly missingMaterialRefs?: string[];
  readonly missingMotionSourceIds?: string[];
};

export interface DeleteNodesCommandInput {
  readonly targetIds: readonly string[];
}

export type DeleteNodesCommandOutput = {
  readonly nodeIds: string[];
  readonly connectionIds: string[];
  readonly routeNodeIds: string[];
};

type PasteNodesIntent = {
  readonly nodes: PasteNodeIntentValue[];
  readonly topologicalConnections: PasteConnectionIntentValue[];
  readonly clipboardConnections: PasteDataConnectionCandidateIntentValue[];
  readonly clipboardBindings: PasteDataBindingIntentValue[];
};

type DeleteNodesIntent = {
  readonly targetIds: string[];
};

function requirePasteOffset(pasteCount: number): number {
  if (!Number.isSafeInteger(pasteCount) || pasteCount < 0) {
    throw commandInputTypeError("paste count", "expected a non-negative safe integer");
  }
  const offset = PASTE_OFFSET_STEP * (pasteCount + 1);
  if (!Number.isSafeInteger(offset)) {
    throw commandInputTypeError("paste count", "produces an unsafe paste offset");
  }
  return offset;
}

function requireCanonicalClipboardSubgraph(
  nodes: readonly DeepReadonly<NodeInstance>[],
  topologicalConnections: readonly DeepReadonly<TopologicalConnection>[],
  dataSources: DeepReadonly<EditorDataSources> | undefined,
): Pick<
  ReturnType<typeof normalizeEditorDocument>,
  "nodes" | "topologicalConnections" | "dataSources"
> {
  if (!Array.isArray(nodes)) {
    throw commandInputTypeError("clipboard nodes", "expected an array");
  }
  if (!Array.isArray(topologicalConnections)) {
    throw commandInputTypeError("clipboard topology", "expected an array");
  }

  const isolated = cloneAndFreezeJsonValue({
    nodes,
    topologicalConnections,
    ...(dataSources !== undefined ? { dataSources } : {}),
  } as unknown);
  if (!isolated.ok) {
    throw commandInputTypeError(
      "clipboard subgraph",
      `${isolated.error.category} at ${isolated.error.path}: ${isolated.error.message}`,
    );
  }
  const isolatedSubgraph = isolated.value as unknown as {
    readonly nodes: NodeInstance[];
    readonly topologicalConnections: TopologicalConnection[];
    readonly dataSources?: EditorDataSources;
  };

  const validation = validateEditorDocument({
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: isolatedSubgraph.topologicalConnections,
    canvas: VALIDATION_CANVAS,
    nodes: isolatedSubgraph.nodes,
    dataSources: isolatedSubgraph.dataSources ?? createEmptyDataSources(),
  });
  if (!validation.ok) {
    throw commandInputTypeError(
      "clipboard subgraph",
      `${validation.error.category} at ${validation.error.path}: ${validation.error.message}`,
    );
  }

  const normalized = normalizeEditorDocument(validation.value);
  return {
    nodes: normalized.nodes,
    topologicalConnections: normalized.topologicalConnections,
    dataSources: normalized.dataSources,
  };
}

export function projectPasteNodesIntent(input: PasteNodesCommandInput): PasteNodesIntent {
  const canonical = requireCanonicalClipboardSubgraph(
    input.nodes,
    input.topologicalConnections ?? [],
    input.dataSources,
  );
  const offset = requirePasteOffset(input.pasteCount);
  if (canonical.nodes.length === 0) {
    return {
      nodes: [],
      topologicalConnections: [],
      clipboardConnections: [],
      clipboardBindings: [],
    };
  }

  const identityMap = new Map<string, string>();
  const unavailableIds = new Set<string>();
  for (const node of canonical.nodes) {
    unavailableIds.add(node.id);
    for (const rule of node.motion?.styles ?? []) unavailableIds.add(rule.id);
    for (const binding of node.businessData.dataBindings) unavailableIds.add(binding.id);
    if (node.geometryData?.kind === "connection_route") {
      unavailableIds.add(node.geometryData.connectionId);
      for (const waypoint of node.geometryData.waypoints) unavailableIds.add(waypoint.id);
    }
  }
  for (const connection of canonical.topologicalConnections) unavailableIds.add(connection.id);
  for (const dataConnId of Object.keys(canonical.dataSources.connections)) {
    unavailableIds.add(dataConnId);
  }

  const remapIdentity = (sourceId: string, label: string): string => {
    const existing = identityMap.get(sourceId);
    if (existing) return existing;
    const mapped = allocateUniqueCommandIdentity(label, unavailableIds);
    identityMap.set(sourceId, mapped);
    return mapped;
  };

  const groupIds = new Map<string, string>();
  const copiedIds = new Set(canonical.nodes.map((node) => node.id));
  const group = input.sequenceGroupId;
  const stepIds =
    group === undefined
      ? copiedIds
      : new Set(
          canonical.nodes.filter((n) => n.sequence?.groups?.includes(group)).map((n) => n.id),
        );
  const clones = canonical.nodes.map((sourceNode) => {
    const clone = cloneNodeInstance(sourceNode);
    if (input.independentMotion) delete clone.motionTemplate;
    clone.id = remapIdentity(sourceNode.id, "Pasted node ID");
    // Topology may add support nodes outside the reused group.
    if (group !== undefined) {
      if (!stepIds.has(sourceNode.id)) delete clone.sequence;
      else if (clone.sequence?.groups)
        clone.sequence.groups = clone.sequence.groups.slice(clone.sequence.groups.indexOf(group));
    }
    if (clone.sequence?.groups)
      clone.sequence.groups = clone.sequence.groups.map((id) => {
        let next = groupIds.get(id);
        if (!next) {
          next = allocateUniqueCommandIdentity("Pasted sequence group", unavailableIds);
          groupIds.set(id, next);
        }
        return next;
      });
    if (clone.sequence?.after && stepIds.has(clone.sequence.after))
      clone.sequence.after = remapIdentity(clone.sequence.after, "Pasted node ID");
    if (clone.motion?.travel && copiedIds.has(clone.motion.travel.pathId))
      clone.motion.travel.pathId = remapIdentity(clone.motion.travel.pathId, "Pasted node ID");
    // Event IDs are local to their owner, including lifecycle sourceRuleId.
    for (const event of clone.motion?.events ?? [])
      if (event.sourceId && copiedIds.has(event.sourceId))
        event.sourceId = remapIdentity(event.sourceId, "Pasted node ID");
    // Linked styles use template-local IDs to retain each instance’s input on publish.
    if (!clone.motionTemplate)
      for (const rule of clone.motion?.styles ?? [])
        rule.id = allocateUniqueCommandIdentity("Pasted style rule ID", unavailableIds);
    clone.businessData.dataBindings = clone.businessData.dataBindings.map((binding) => ({
      ...binding,
      id: remapIdentity(binding.id, "Pasted binding ID"),
    }));

    const meter = clone.motion?.rangeFill;
    if (
      meter?.kind === "meter" &&
      meter.pointId &&
      sourceNode.businessData.dataBindings.some((b) => b.id === meter.pointId)
    )
      meter.pointId = identityMap.get(meter.pointId)!;
    if (clone.geometryData?.kind === "connection_route") {
      clone.geometryData.connectionId = remapIdentity(
        clone.geometryData.connectionId,
        "Pasted connection ID",
      );
      clone.geometryData.waypoints = clone.geometryData.waypoints.map((waypoint) => ({
        id: remapIdentity(waypoint.id, "Pasted waypoint ID"),
        position: {
          x: waypoint.position.x + offset,
          y: waypoint.position.y + offset,
        },
      }));
    }

    clone.visual = {
      ...clone.visual,
      x: clone.visual.x + offset,
      y: clone.visual.y + offset,
    };
    return clone;
  });

  const topologicalConnections = canonical.topologicalConnections.map((connection) => ({
    id: remapIdentity(connection.id, "Pasted connection ID"),
    source: {
      nodeId: remapIdentity(connection.source.nodeId, "Pasted node ID"),
      portId: connection.source.portId,
    },
    target: {
      nodeId: remapIdentity(connection.target.nodeId, "Pasted node ID"),
      portId: connection.target.portId,
    },
    routeNodeId: remapIdentity(connection.routeNodeId, "Pasted node ID"),
  }));

  const clipboardConnections: PasteDataConnectionCandidateIntentValue[] = Object.keys(
    canonical.dataSources.connections,
  )
    .sort((left, right) => left.localeCompare(right))
    .map((sourceConnId) => ({
      sourceConnection: canonical.dataSources.connections[
        sourceConnId
      ]! as unknown as JsonIntentProjection<DataConnection>,
      candidateConnectionId: allocateUniqueCommandIdentity(
        "Pasted data connection ID",
        unavailableIds,
      ),
    }));

  const clipboardBindings: PasteDataBindingIntentValue[] = [];
  for (const sourceNodeId of Object.keys(canonical.dataSources.bindings).sort((left, right) =>
    left.localeCompare(right),
  )) {
    const binding = canonical.dataSources.bindings[sourceNodeId];
    const mappedNodeId = identityMap.get(sourceNodeId);
    if (!binding || !mappedNodeId) continue;
    clipboardBindings.push({
      nodeId: mappedNodeId,
      connectionId: binding.connectionId,
      deviceId: binding.deviceId,
    });
  }

  return { nodes: clones, topologicalConnections, clipboardConnections, clipboardBindings };
}

function hasValidPastePlan(intent: DeepReadonly<PasteNodesIntent>): boolean {
  const { nodes, topologicalConnections } = intent;
  if (nodes.length === 0 || !hasValidIdentityNamespace(nodes)) return false;
  return (
    hasValidIdentityNamespace(topologicalConnections) &&
    nodes.every(
      (node) =>
        hasValidIdentityNamespace(node.businessData.dataBindings) &&
        (node.geometryData?.kind !== "connection_route" ||
          hasValidIdentityNamespace(node.geometryData.waypoints)),
    )
  );
}

function resolveZIndex(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

export function resolveNodesWithPastedNodes(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<PasteNodesIntent>,
): NodeInstance[] | undefined {
  if (!hasValidPastePlan(intent)) return undefined;

  const existingNodeIds = new Set(nodes.map((node) => node.id));
  if (intent.nodes.some((node) => existingNodeIds.has(node.id))) return undefined;

  const maxZIndex = nodes.reduce(
    (currentMax, node) => Math.max(currentMax, resolveZIndex(node.visual.zIndex)),
    -1,
  );
  const pastedNodes = intent.nodes.map((intentNode, index) => {
    const node = cloneNodeInstance(intentNode);
    node.visual.zIndex = maxZIndex + index + 1;
    return node;
  });
  return [...nodes, ...pastedNodes];
}

function resolveDocumentWithPastedSubgraph(
  nodes: readonly NodeInstance[],
  topologicalConnections: readonly TopologicalConnection[],
  intent: DeepReadonly<PasteNodesIntent>,
): { nodes: NodeInstance[]; topologicalConnections: TopologicalConnection[] } | undefined {
  const nextNodes = resolveNodesWithPastedNodes(nodes, intent);
  if (!nextNodes) return undefined;
  const existingConnectionIds = new Set(topologicalConnections.map((connection) => connection.id));
  if (
    intent.topologicalConnections.some((connection) => existingConnectionIds.has(connection.id))
  ) {
    return undefined;
  }
  return {
    nodes: nextNodes,
    topologicalConnections: [
      ...topologicalConnections,
      ...intent.topologicalConnections.map((connection) => ({
        id: connection.id,
        source: { ...connection.source },
        target: { ...connection.target },
        routeNodeId: connection.routeNodeId,
      })),
    ],
  };
}

function projectDeleteNodesIntent(input: DeleteNodesCommandInput): DeleteNodesIntent {
  return { targetIds: canonicalizeCommandTargetIds(input.targetIds) };
}

function resolveDocumentWithDeletedTargets(
  nodes: readonly NodeInstance[],
  topologicalConnections: readonly TopologicalConnection[],
  intent: DeepReadonly<DeleteNodesIntent>,
):
  | {
      nodes: NodeInstance[];
      topologicalConnections: TopologicalConnection[];
      output: DeleteNodesCommandOutput;
    }
  | undefined {
  if (intent.targetIds.length === 0) return undefined;
  const targetIds = new Set(intent.targetIds);
  const removedConnections = topologicalConnections.filter(
    (connection) =>
      targetIds.has(connection.source.nodeId) ||
      targetIds.has(connection.target.nodeId) ||
      targetIds.has(connection.routeNodeId),
  );
  const connectionIds = removedConnections.map((connection) => connection.id);
  const removedConnectionIds = new Set(connectionIds);
  const routeNodeIds = removedConnections.map((connection) => connection.routeNodeId);
  const removedNodeIds = new Set([...targetIds, ...routeNodeIds]);
  const nodeIds = nodes.filter((node) => removedNodeIds.has(node.id)).map((node) => node.id);
  if (nodeIds.length === 0 && connectionIds.length === 0) return undefined;

  return {
    nodes: nodes.filter((node) => !removedNodeIds.has(node.id)),
    topologicalConnections: topologicalConnections.filter(
      (connection) => !removedConnectionIds.has(connection.id),
    ),
    output: { nodeIds, connectionIds, routeNodeIds },
  };
}

export function createPasteNodesCommand(
  input: PasteNodesCommandInput,
): DocumentCommand<PasteNodesCommandOutput> {
  const intent = projectPasteNodesIntent(input);
  const missingMaterialRefs = input.materials
    ? preflightProjectMaterials(input.nodes, input.materials)
    : [];
  return issueDocumentCommand({ type: "node.paste" }, intent, (draft, frozenIntent) => {
    const library = draft.canvas.motion?.library ?? [];
    const missingTemplateRefs = [
      ...new Set(
        frozenIntent.nodes.flatMap((n) => {
          const ref = n.motionTemplate;
          return ref &&
            !library.some(
              (entry) =>
                entry.kind === "template" && entry.id === ref.id && entry.version === ref.version,
            )
            ? [ref.id + "@" + ref.version]
            : [];
        }),
      ),
    ];
    const nextDocument = resolveDocumentWithPastedSubgraph(
      draft.nodes,
      draft.topologicalConnections,
      frozenIntent,
    );
    if (!nextDocument) return {};
    const nodeIds = frozenIntent.nodes.map((node) => node.id);
    const connectionIds = frozenIntent.topologicalConnections.map((connection) => connection.id);
    const routeNodeIds = frozenIntent.topologicalConnections.map(
      (connection) => connection.routeNodeId,
    );
    draft.nodes = nextDocument.nodes;
    draft.topologicalConnections = nextDocument.topologicalConnections;

    const pastedNodeIdSet = new Set(nodeIds);
    const externalMotionSourceIds = externalMotionSources(frozenIntent.nodes, pastedNodeIdSet);
    const missing = new Set(externalMotionSourceIds);
    for (const node of draft.nodes) missing.delete(node.id);
    let copiedBoundDeviceIds: string[] = [];
    if (frozenIntent.clipboardConnections.length > 0 || frozenIntent.clipboardBindings.length > 0) {
      const merged = applyClipboardDataSourcesWithCandidates(
        draft.dataSources,
        frozenIntent.clipboardConnections as readonly ClipboardDataConnectionCandidate[],
        frozenIntent.clipboardBindings as readonly DeepReadonly<NodeDeviceBinding>[],
      );
      draft.dataSources = merged.dataSources;
      copiedBoundDeviceIds = merged.copiedBoundDeviceIds;

      for (const pastedNode of draft.nodes) {
        if (!pastedNodeIdSet.has(pastedNode.id)) continue;
        const rule = pastedNode.motion?.rotation;
        const remap = (device: import("../types/schema").MotionDevice) => ({
          ...device,
          connectionId: merged.connectionIdMap[device.connectionId] ?? device.connectionId,
        });
        for (const input of pastedNode.sequence?.inputs ?? [])
          input.connectionId = remap(input).connectionId;
        for (const input of [
          ...(pastedNode.motion?.styles ?? []),
          pastedNode.motion?.travel?.mode === "measured" ? pastedNode.motion.travel : undefined,
          pastedNode.motion?.rangeFill,
          pastedNode.motion?.mechanical,
        ])
          if (input?.device) input.device = remap(input.device);
        if (rule) {
          if (rule.target?.kind === "valve" && rule.target.device)
            rule.target = { ...rule.target, device: remap(rule.target.device) };
          if (rule.directionInput)
            rule.directionInput = {
              ...rule.directionInput,
              device: remap(rule.directionInput.device),
            };
          if (rule.conditions) rule.conditions = copyCondition(rule.conditions, remap);
          if (rule.feedback?.device)
            rule.feedback = { ...rule.feedback, device: remap(rule.feedback.device) };
          if (rule.parameter?.source !== "constant" && rule.parameter?.device)
            rule.parameter = { ...rule.parameter, device: remap(rule.parameter.device) };
        }
        const geometry = pastedNode.geometryData;
        if (!geometry) continue;
        if (
          geometry.flowBinding &&
          Object.prototype.hasOwnProperty.call(
            merged.connectionIdMap,
            geometry.flowBinding.connectionId,
          )
        ) {
          geometry.flowBinding = {
            ...geometry.flowBinding,
            connectionId: merged.connectionIdMap[geometry.flowBinding.connectionId]!,
          };
        }
        if (
          geometry.flowSpeedBinding &&
          Object.prototype.hasOwnProperty.call(
            merged.connectionIdMap,
            geometry.flowSpeedBinding.connectionId,
          )
        ) {
          geometry.flowSpeedBinding = {
            ...geometry.flowSpeedBinding,
            connectionId: merged.connectionIdMap[geometry.flowSpeedBinding.connectionId]!,
          };
        }
      }
    }

    return {
      output: {
        nodeIds,
        connectionIds,
        routeNodeIds,
        ...(missingTemplateRefs.length ? { missingTemplateRefs } : {}),
        ...(missingMaterialRefs.length ? { missingMaterialRefs: [...missingMaterialRefs] } : {}),
        ...(externalMotionSourceIds.length ? { externalMotionSourceIds } : {}),
        ...(missing.size ? { missingMotionSourceIds: [...missing] } : {}),
        ...(copiedBoundDeviceIds.length > 0 ? { copiedBoundDeviceIds } : {}),
      },
      selectionHint: { kind: "replace", nodeIds },
    };
  });
}

export function createDeleteNodesCommand(
  input: DeleteNodesCommandInput,
): DocumentCommand<DeleteNodesCommandOutput> {
  const intent = projectDeleteNodesIntent(input);
  return issueDocumentCommand({ type: "node.delete" }, intent, (draft, frozenIntent) => {
    const nextDocument = resolveDocumentWithDeletedTargets(
      draft.nodes,
      draft.topologicalConnections,
      frozenIntent,
    );
    if (!nextDocument) return {};
    draft.nodes = nextDocument.nodes;
    draft.topologicalConnections = nextDocument.topologicalConnections;
    for (const removedId of nextDocument.output.nodeIds) {
      if (Object.prototype.hasOwnProperty.call(draft.dataSources.bindings, removedId)) {
        delete draft.dataSources.bindings[removedId];
      }
    }
    return { output: nextDocument.output };
  });
}
