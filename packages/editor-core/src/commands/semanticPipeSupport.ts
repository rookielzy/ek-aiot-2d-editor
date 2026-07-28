import type { NodeInstance } from "../types/schema";
import type { LayoutSpacingPreset } from "../geometry/layout";
import {
  routeSemanticConnection,
  type SemanticConnectionFailureCode,
} from "../geometry/semanticRouting";
import { normalizePipeWorldPoints, resolvePipeNodeWithProjectedGeometry } from "./pipeCommands";

export type RerouteSemanticPipesResult =
  | { readonly status: "routed"; readonly nodes: readonly NodeInstance[] }
  | { readonly status: "failed"; readonly code: SemanticConnectionFailureCode };

export function rerouteSemanticPipes(input: {
  readonly nodes: readonly NodeInstance[];
  readonly canvas: { readonly width: number; readonly height: number };
  readonly spacing: LayoutSpacingPreset;
}): RerouteSemanticPipesResult {
  let nextNodes: NodeInstance[] | undefined;
  for (let index = 0; index < input.nodes.length; index += 1) {
    const pipe = input.nodes[index];
    if (!pipe?.connectionData) continue;
    const route = routeSemanticConnection({
      nodes: input.nodes,
      connection: pipe.connectionData,
      canvas: input.canvas,
      spacing: input.spacing,
      excludePipeId: pipe.id,
    });
    if (route.status === "failed") return route;
    const geometry = normalizePipeWorldPoints(route.points);
    if (!geometry) return { status: "failed", code: "ROUTE_NOT_FOUND" };
    const updated = resolvePipeNodeWithProjectedGeometry(pipe, geometry);
    if (!updated) continue;
    nextNodes ??= [...input.nodes];
    nextNodes[index] = updated;
  }
  return { status: "routed", nodes: nextNodes ?? input.nodes };
}
