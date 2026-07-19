import {
  normalizePipeWorldPoints,
  resolveNodesWithAddedPipe,
  resolveNodesWithUpdatedPipeGeometry,
  resolvePipeName,
} from "../commands/pipeCommands";
import type { PipePoint } from "../types/schema";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export { normalizePipeWorldPoints } from "../commands/pipeCommands";

export function addPipeFromWorldPoints(
  state: HeadlessState,
  params: { points: PipePoint[]; name?: string; fallbackName?: string },
): string | null {
  const normalized = normalizePipeWorldPoints(params.points);
  if (!normalized) return null;
  const id = crypto.randomUUID();
  const nextNodes = resolveNodesWithAddedPipe(state.nodes, {
    pipe: { id, name: resolvePipeName(params), geometry: normalized },
  });
  if (!nextNodes) return null;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const node = nextNodes.at(-1);
  if (!node) return null;
  state.nodes.push(node);
  return id;
}

export function patchPipeFromWorldPoints(
  state: HeadlessState,
  params: { id: string; pointsWorld: PipePoint[] },
): void {
  const normalized = normalizePipeWorldPoints(params.pointsWorld);
  if (!normalized) return;
  const nextNodes = resolveNodesWithUpdatedPipeGeometry(state.nodes, {
    id: params.id,
    geometry: normalized,
  });
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const index = state.nodes.findIndex((node) => node.id === params.id);
  const nextNode = nextNodes[index];
  if (!nextNode) return;
  state.nodes.splice(index, 1, nextNode);
}
