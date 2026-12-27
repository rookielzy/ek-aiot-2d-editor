import type { ReadonlyEditorDocument } from "../commands/types";

export const traceLimits = { steps: 256, minMs: 100, maxMs: 60000, defaultMs: 1000 } as const;

export type ProcessTracePlanResult = { routes: string[] } | { brokenAt: number; reason?: "limit" };

export interface ProcessTraceConnectionOption {
  readonly id: string;
  readonly sourceNodeId: string;
  readonly sourceNodeName: string;
  readonly sourcePortId: string;
  readonly sourcePortName: string;
  readonly targetNodeId: string;
  readonly targetNodeName: string;
  readonly targetPortId: string;
  readonly targetPortName: string;
  readonly label: string;
  readonly shortLabel: string;
}

export interface ProcessTraceStepView {
  readonly index: number;
  readonly connectionId: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly broken: boolean;
  readonly afterBreak: boolean;
}

export type ProcessTraceStatusKind =
  | "empty"
  | "ready"
  | "broken"
  | "at_limit"
  | "over_limit"
  | "invalid_dwell";

export interface ProcessTraceViewModel {
  readonly options: readonly ProcessTraceConnectionOption[];
  readonly steps: readonly ProcessTraceStepView[];
  readonly plan: ProcessTracePlanResult;
  readonly brokenAt: number | null;
  readonly atStepLimit: boolean;
  readonly overStepLimit: boolean;
  readonly dwellValid: boolean;
  readonly canPlay: boolean;
  readonly status: ProcessTraceStatusKind;
}

/** Connection IDs in design direction. Never infer adjacency from drawing coordinates. */
export function planProcessTrace(
  doc: Pick<ReadonlyEditorDocument, "nodes" | "topologicalConnections">,
  ids: readonly string[],
): ProcessTracePlanResult {
  if (ids.length > traceLimits.steps) return { brokenAt: traceLimits.steps, reason: "limit" };
  if (!ids.length) return { brokenAt: 0 };
  const nodes = new Map(doc.nodes.map((node) => [node.id, node]));
  const links = new Map(doc.topologicalConnections.map((link) => [link.id, link]));
  const routes: string[] = [];
  let previous: string | undefined;
  for (const [i, id] of ids.entries()) {
    const link = links.get(id);
    if (!link || (previous !== undefined && previous !== link.source.nodeId))
      return { brokenAt: i };
    const route = nodes.get(link.routeNodeId);
    if (
      !route?.visual.visible ||
      route.geometryData?.kind !== "connection_route" ||
      route.geometryData.connectionId !== id ||
      ![link.source, link.target].every((end) =>
        nodes.get(end.nodeId)?.connectionPorts?.some((port) => port.id === end.portId),
      )
    )
      return { brokenAt: i };
    routes.push(route.id);
    previous = link.target.nodeId;
  }
  return { routes };
}

export function listProcessTraceConnections(
  doc: Pick<ReadonlyEditorDocument, "nodes" | "topologicalConnections">,
): ProcessTraceConnectionOption[] {
  const nodesById = new Map(doc.nodes.map((node) => [node.id, node]));
  return doc.topologicalConnections.map(({ id, source, target }) => {
    const sourceNode = nodesById.get(source.nodeId);
    const targetNode = nodesById.get(target.nodeId);
    const sourceNodeName = sourceNode?.name?.trim() || source.nodeId;
    const targetNodeName = targetNode?.name?.trim() || target.nodeId;
    const sourcePortName =
      sourceNode?.connectionPorts?.find((port) => port.id === source.portId)?.name?.trim() ||
      source.portId;
    const targetPortName =
      targetNode?.connectionPorts?.find((port) => port.id === target.portId)?.name?.trim() ||
      target.portId;
    const shortLabel = `${sourceNodeName} (${sourcePortName}) → ${targetNodeName} (${targetPortName})`;
    return {
      id,
      sourceNodeId: source.nodeId,
      sourceNodeName,
      sourcePortId: source.portId,
      sourcePortName,
      targetNodeId: target.nodeId,
      targetNodeName,
      targetPortId: target.portId,
      targetPortName,
      shortLabel,
      label: `${shortLabel} · ${id}`,
    };
  });
}

export function parseProcessTraceDwell(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  return Number(trimmed);
}

export function isValidProcessTraceDwell(dwellMs: number): boolean {
  return Number.isInteger(dwellMs) && dwellMs >= traceLimits.minMs && dwellMs <= traceLimits.maxMs;
}

export function evaluateProcessTraceState(
  doc: Pick<ReadonlyEditorDocument, "nodes" | "topologicalConnections">,
  chosen: readonly string[],
  dwellMs: number,
): ProcessTraceViewModel {
  const options = listProcessTraceConnections(doc);
  const optionMap = new Map(options.map((opt) => [opt.id, opt]));
  const plan = planProcessTrace(doc, chosen);
  const dwellValid = isValidProcessTraceDwell(dwellMs);
  const overStepLimit = chosen.length > traceLimits.steps;
  const atStepLimit = chosen.length >= traceLimits.steps;
  const brokenAt =
    chosen.length > 0 && "brokenAt" in plan && plan.reason !== "limit" ? plan.brokenAt : null;

  const steps: ProcessTraceStepView[] = chosen.map((connectionId, index) => {
    const opt = optionMap.get(connectionId);
    return {
      index,
      connectionId,
      label: opt?.label ?? connectionId,
      shortLabel: opt?.shortLabel ?? connectionId,
      broken: brokenAt === index || (overStepLimit && index >= traceLimits.steps),
      afterBreak: brokenAt !== null && index > brokenAt,
    };
  });

  const canPlay = chosen.length > 0 && "routes" in plan && dwellValid;

  let status: ProcessTraceStatusKind;
  if (chosen.length === 0) {
    status = dwellValid ? "empty" : "invalid_dwell";
  } else if (overStepLimit) {
    status = "over_limit";
  } else if (brokenAt !== null) {
    status = "broken";
  } else if (!dwellValid) {
    status = "invalid_dwell";
  } else if (chosen.length === traceLimits.steps) {
    status = "at_limit";
  } else {
    status = "ready";
  }

  return {
    options,
    steps,
    plan,
    brokenAt,
    atStepLimit,
    overStepLimit,
    dwellValid,
    canPlay,
    status,
  };
}
