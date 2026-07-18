import {
  RuntimeVisualRuleMode,
  RuntimeVisualRuleTarget,
  type NodeInstance,
  type RuntimeVisualRule,
} from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  commandInputTypeError,
  requireNonBlankIdentity,
} from "./contentCommandSupport";
import {
  areRuntimeVisualRulesEqual,
  cloneRuntimeVisualRule,
  normalizeRuntimeStyle,
} from "./documentOperations";
import type { DeepReadonly, DocumentCommand } from "./types";

export type AddNodeVisualRuleCommandOutput = { readonly ruleId: string };

type AddNodeVisualRuleIntent = {
  readonly nodeId: string;
  readonly rule: RuntimeVisualRule;
};

type UpdateNodeVisualRuleIntent = AddNodeVisualRuleIntent;

type RemoveNodeVisualRuleIntent = {
  readonly nodeId: string;
  readonly ruleId: string;
};

export function createDefaultVisualRuleWithIdentity(
  ruleId: string,
  target: RuntimeVisualRule["target"],
): RuntimeVisualRule {
  const id = requireNonBlankIdentity(ruleId, "Visual rule ID");
  switch (target) {
    case RuntimeVisualRuleTarget.FILL:
    case RuntimeVisualRuleTarget.STROKE:
    case RuntimeVisualRuleTarget.OPACITY:
    case RuntimeVisualRuleTarget.BLINK:
    case RuntimeVisualRuleTarget.VISIBLE:
      return { id, propertyId: "", target, mode: RuntimeVisualRuleMode.ENUM, cases: [] };
    default:
      throw commandInputTypeError("visual rule target", "expected a supported target");
  }
}

export function projectRuntimeVisualRuleReplacement(rule: RuntimeVisualRule): RuntimeVisualRule {
  let normalized: RuntimeVisualRule | undefined;
  try {
    normalized = normalizeRuntimeStyle({ visualRules: [rule] })?.visualRules?.[0];
  } catch {
    throw commandInputTypeError("visual rule", "expected a normalizable rule");
  }
  if (!normalized) {
    throw commandInputTypeError("visual rule", "expected a normalizable rule");
  }
  if (
    !Object.values(RuntimeVisualRuleTarget).includes(normalized.target) ||
    !Object.values(RuntimeVisualRuleMode).includes(normalized.mode)
  ) {
    throw commandInputTypeError("visual rule", "expected supported target and mode values");
  }
  return normalized;
}

function replaceNodeAt(nodes: readonly NodeInstance[], index: number, node: NodeInstance) {
  const nextNodes = [...nodes];
  nextNodes.splice(index, 1, node);
  return nextNodes;
}

export function resolveNodesWithAddedVisualRule(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<AddNodeVisualRuleIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  if (nodeIndex < 0) return undefined;

  const node = nodes[nodeIndex];
  if (!node) return undefined;
  const rules = node.runtimeStyle?.visualRules ?? [];
  if (rules.some((rule) => rule.id === intent.rule.id || rule.target === intent.rule.target)) {
    return undefined;
  }

  return replaceNodeAt(nodes, nodeIndex, {
    ...node,
    runtimeStyle: { visualRules: [...rules, cloneRuntimeVisualRule(intent.rule)] },
  });
}

export function resolveNodesWithUpdatedVisualRule(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<UpdateNodeVisualRuleIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  if (nodeIndex < 0) return undefined;

  const node = nodes[nodeIndex];
  if (!node) return undefined;
  const rules = node.runtimeStyle?.visualRules ?? [];
  const ruleIndex = rules.findIndex((rule) => rule.id === intent.rule.id);
  if (ruleIndex < 0) return undefined;
  if (rules.some((rule, index) => index !== ruleIndex && rule.target === intent.rule.target)) {
    return undefined;
  }

  const previous = rules[ruleIndex];
  if (!previous || areRuntimeVisualRulesEqual(previous, intent.rule)) return undefined;

  const nextRules = [...rules];
  nextRules.splice(ruleIndex, 1, cloneRuntimeVisualRule(intent.rule));
  return replaceNodeAt(nodes, nodeIndex, {
    ...node,
    runtimeStyle: { visualRules: nextRules },
  });
}

export function resolveNodesWithRemovedVisualRule(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<RemoveNodeVisualRuleIntent>,
): NodeInstance[] | undefined {
  const nodeIndex = nodes.findIndex((node) => node.id === intent.nodeId);
  if (nodeIndex < 0) return undefined;

  const node = nodes[nodeIndex];
  if (!node) return undefined;
  const rules = node.runtimeStyle?.visualRules ?? [];
  const ruleIndex = rules.findIndex((rule) => rule.id === intent.ruleId);
  if (ruleIndex < 0) return undefined;

  const nextRules = [...rules];
  nextRules.splice(ruleIndex, 1);
  const nextNode: NodeInstance = { ...node };
  if (nextRules.length > 0) nextNode.runtimeStyle = { visualRules: nextRules };
  else delete nextNode.runtimeStyle;
  return replaceNodeAt(nodes, nodeIndex, nextNode);
}

export function createAddNodeVisualRuleCommand(input: {
  readonly nodeId: string;
  readonly target: RuntimeVisualRule["target"];
}): DocumentCommand<AddNodeVisualRuleCommandOutput> {
  const intent: AddNodeVisualRuleIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    rule: createDefaultVisualRuleWithIdentity(
      allocateCommandIdentity("Visual rule ID"),
      input.target,
    ),
  };

  return issueDocumentCommand({ type: "node.visual-rule.add" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithAddedVisualRule(draft.nodes, frozenIntent);
    if (!nextNodes) return {};
    draft.nodes = nextNodes;
    return { output: { ruleId: frozenIntent.rule.id } };
  });
}

export function createUpdateNodeVisualRuleCommand(input: {
  readonly nodeId: string;
  readonly rule: RuntimeVisualRule;
}): DocumentCommand {
  const rule = projectRuntimeVisualRuleReplacement(input.rule);
  requireNonBlankIdentity(rule.id, "Visual rule ID");
  const intent: UpdateNodeVisualRuleIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    rule,
  };

  return issueDocumentCommand(
    { type: "node.visual-rule.update" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithUpdatedVisualRule(draft.nodes, frozenIntent);
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}

export function createRemoveNodeVisualRuleCommand(input: {
  readonly nodeId: string;
  readonly ruleId: string;
}): DocumentCommand {
  const intent: RemoveNodeVisualRuleIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    ruleId: requireNonBlankIdentity(input.ruleId, "Visual rule ID"),
  };

  return issueDocumentCommand(
    { type: "node.visual-rule.remove" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithRemovedVisualRule(draft.nodes, frozenIntent);
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}
