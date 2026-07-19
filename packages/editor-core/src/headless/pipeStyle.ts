import {
  projectPipeStyleOperations,
  resolveNodesWithUpdatedPipeStyle,
} from "../commands/pipeCommands";
import type { PipeStylePatch } from "../commands/pipeCommands";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function patchPipeGeometryStyle(
  state: HeadlessState,
  params: {
    id: string;
    patch: PipeStylePatch;
  },
): void {
  const nextNodes = resolveNodesWithUpdatedPipeStyle(state.nodes, {
    id: params.id,
    operations: projectPipeStyleOperations(params.patch),
  });
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const index = state.nodes.findIndex((node) => node.id === params.id);
  const nextNode = nextNodes[index];
  if (!nextNode) return;
  state.nodes.splice(index, 1, nextNode);
}
