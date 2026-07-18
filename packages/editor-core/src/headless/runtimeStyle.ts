import type { RuntimeVisualRule } from "../types/schema";
import {
  createDefaultVisualRuleWithIdentity,
  projectRuntimeVisualRuleReplacement,
  resolveNodesWithAddedVisualRule,
  resolveNodesWithRemovedVisualRule,
  resolveNodesWithUpdatedVisualRule,
} from "../commands/runtimeStyleCommands";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function addNodeVisualRule(
  state: HeadlessState,
  params: { nodeId: string; target: RuntimeVisualRule["target"] },
): string | null {
  const node = state.nodes.find((item) => item.id === params.nodeId);
  if (!node) return null;

  const existingRules = node.runtimeStyle?.visualRules ?? [];
  const existing = existingRules.find((rule) => rule.target === params.target) ?? null;
  if (existing) return existing.id;

  const nextRule = createDefaultVisualRuleWithIdentity(crypto.randomUUID(), params.target);
  const nextNodes = resolveNodesWithAddedVisualRule(state.nodes, {
    nodeId: params.nodeId,
    rule: nextRule,
  });
  if (!nextNodes) return null;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
  return nextRule.id;
}

export function patchNodeVisualRule(
  state: HeadlessState,
  params: { nodeId: string; rule: RuntimeVisualRule },
): void {
  const node = state.nodes.find((item) => item.id === params.nodeId);
  if (!node) return;
  if (!node.runtimeStyle?.visualRules?.some((rule) => rule.id === params.rule.id)) return;

  const rule = projectRuntimeVisualRuleReplacement(params.rule);
  const nextNodes = resolveNodesWithUpdatedVisualRule(state.nodes, {
    nodeId: params.nodeId,
    rule,
  });
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}

export function removeNodeVisualRule(
  state: HeadlessState,
  params: { nodeId: string; ruleId: string },
): void {
  const nextNodes = resolveNodesWithRemovedVisualRule(state.nodes, params);
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}
