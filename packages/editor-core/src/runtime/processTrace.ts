import type { ReadonlyEditorDocument } from "../commands/types";

export const traceLimits = { steps: 256, minMs: 100, maxMs: 60000, defaultMs: 1000 } as const;

/** Connection IDs in design direction. Never infer adjacency from drawing coordinates. */
export function planProcessTrace(
  doc: Pick<ReadonlyEditorDocument, "nodes" | "topologicalConnections">,
  ids: readonly string[],
): { routes: string[] } | { brokenAt: number; reason?: "limit" } {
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
