import type { PipeConnectionData, PipeConnectionEndpoint } from "../types/schema";
import type { LayoutSpacingPreset } from "../geometry/layout";
import { routeSemanticConnection } from "../geometry/semanticRouting";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  commandInputTypeError,
  requireNonBlankIdentity,
  type JsonIntentProjection,
} from "./contentCommandSupport";
import { buildPipeNode, normalizePipeWorldPoints, resolvePipeName } from "./pipeCommands";
import type { DeepReadonly, DocumentCommand } from "./types";

export type ConnectPortsCommandInput = {
  readonly pipeId?: string;
  readonly source: PipeConnectionEndpoint;
  readonly target: PipeConnectionEndpoint;
  readonly spacing: LayoutSpacingPreset;
  readonly name?: string;
  readonly fallbackName?: string;
};

export type ConnectPortsCommandOutput = { readonly pipeId: string };

export type DisconnectPortsCommandInput = {
  readonly source: PipeConnectionEndpoint;
  readonly target: PipeConnectionEndpoint;
};

type ConnectPortsIntent = {
  readonly pipeId: string;
  readonly name: string;
  readonly connection: JsonIntentProjection<PipeConnectionData>;
  readonly spacing: LayoutSpacingPreset;
};

type DisconnectPortsIntent = {
  readonly connection: JsonIntentProjection<PipeConnectionData>;
};

function projectEndpoint(endpoint: PipeConnectionEndpoint, label: string): PipeConnectionEndpoint {
  if (typeof endpoint !== "object" || endpoint === null) {
    throw commandInputTypeError(label, "expected an object");
  }
  return {
    nodeId: requireNonBlankIdentity(endpoint.nodeId, `${label} node ID`),
    portId: requireNonBlankIdentity(endpoint.portId, `${label} port ID`),
  };
}

function projectSpacing(spacing: LayoutSpacingPreset): LayoutSpacingPreset {
  if (spacing === "compact" || spacing === "normal" || spacing === "relaxed") return spacing;
  throw commandInputTypeError("routing spacing", "expected compact, normal, or relaxed");
}

function connectionsEqual(
  left: DeepReadonly<PipeConnectionData>,
  right: DeepReadonly<PipeConnectionData>,
): boolean {
  return (
    left.source.nodeId === right.source.nodeId &&
    left.source.portId === right.source.portId &&
    left.target.nodeId === right.target.nodeId &&
    left.target.portId === right.target.portId
  );
}

export function createConnectPortsCommand(
  input: ConnectPortsCommandInput,
): DocumentCommand<ConnectPortsCommandOutput> {
  const intent: ConnectPortsIntent = {
    pipeId:
      input.pipeId === undefined
        ? allocateCommandIdentity("Pipe ID")
        : requireNonBlankIdentity(input.pipeId, "Pipe ID"),
    name: resolvePipeName(input),
    connection: {
      source: projectEndpoint(input.source, "Source endpoint"),
      target: projectEndpoint(input.target, "Target endpoint"),
    },
    spacing: projectSpacing(input.spacing),
  };
  return issueDocumentCommand({ type: "pipe.connect" }, intent, (draft, frozenIntent) => {
    if (draft.nodes.some((node) => node.id === frozenIntent.pipeId)) return {};
    const route = routeSemanticConnection({
      nodes: draft.nodes,
      connection: frozenIntent.connection,
      canvas: draft.canvas.fixedSize,
      spacing: frozenIntent.spacing,
    });
    if (route.status === "failed") throw new Error(route.code);
    const geometry = normalizePipeWorldPoints(route.points);
    if (!geometry) throw new Error("ROUTE_NOT_FOUND");
    const maxZIndex = draft.nodes.reduce(
      (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
      -1,
    );
    draft.nodes = [
      ...draft.nodes,
      buildPipeNode({
        id: frozenIntent.pipeId,
        name: frozenIntent.name,
        geometry,
        zIndex: maxZIndex + 1,
        connectionData: frozenIntent.connection,
      }),
    ];
    return {
      output: { pipeId: frozenIntent.pipeId },
      selectionHint: { kind: "replace", nodeIds: [frozenIntent.pipeId] },
    };
  });
}

export function createDisconnectPortsCommand(input: DisconnectPortsCommandInput): DocumentCommand {
  const intent: DisconnectPortsIntent = {
    connection: {
      source: projectEndpoint(input.source, "Source endpoint"),
      target: projectEndpoint(input.target, "Target endpoint"),
    },
  };
  return issueDocumentCommand({ type: "pipe.disconnect" }, intent, (draft, frozenIntent) => {
    const nextNodes = draft.nodes.filter(
      (node) =>
        !node.connectionData || !connectionsEqual(node.connectionData, frozenIntent.connection),
    );
    if (nextNodes.length !== draft.nodes.length) draft.nodes = nextNodes;
    return {};
  });
}
