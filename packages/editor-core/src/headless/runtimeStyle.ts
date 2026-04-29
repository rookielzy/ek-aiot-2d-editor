import type { NodeInstance, RuntimeVisualRule } from "../types/schema";

import { normalizeRuntimeStyle } from "./document";
import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function addNodeVisualRule(
  state: HeadlessState,
  params: { nodeId: string; target: RuntimeVisualRule["target"] },
): string | null {
  const index = state.nodes.findIndex((node) => node.id === params.nodeId);
  if (index < 0) return null;

  const node = state.nodes[index];
  if (!node) return null;

  const existingRules = node.runtimeStyle?.visualRules ?? [];
  const existing = existingRules.find((rule) => rule.target === params.target) ?? null;
  if (existing) return existing.id;

  const id = crypto.randomUUID();
  const target = params.target;

  let nextRule: RuntimeVisualRule;
  if (target === "fill") nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
  else if (target === "stroke") nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
  else if (target === "opacity") nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
  else if (target === "blink") nextRule = { id, propertyId: "", target, mode: "enum", cases: [] };
  else nextRule = { id, propertyId: "", target: "visible", mode: "enum", cases: [] };

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextRules = [...existingRules, nextRule];
  const nextNode: NodeInstance = {
    ...node,
    runtimeStyle: { visualRules: nextRules },
  };
  state.nodes.splice(index, 1, nextNode);
  return nextRule.id;
}

export function patchNodeVisualRule(
  state: HeadlessState,
  params: { nodeId: string; rule: RuntimeVisualRule },
): void {
  const index = state.nodes.findIndex((node) => node.id === params.nodeId);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node) return;

  const existingRules = node.runtimeStyle?.visualRules ?? [];
  const ruleIndex = existingRules.findIndex((rule) => rule.id === params.rule.id);
  if (ruleIndex < 0) return;

  const prevRule = existingRules[ruleIndex];
  if (!prevRule) return;

  const normalized = normalizeRuntimeStyle({
    visualRules: [params.rule],
  })?.visualRules?.[0];
  if (!normalized) return;

  const nextRule = normalized;
  const unchanged =
    nextRule.id === prevRule.id &&
    nextRule.propertyId === prevRule.propertyId &&
    nextRule.target === prevRule.target &&
    nextRule.mode === prevRule.mode &&
    (() => {
      if (nextRule.mode === "boolean") {
        if (prevRule.mode !== "boolean") return false;
        if (nextRule.cases.length !== prevRule.cases.length) return false;
        for (const [caseIndex, item] of nextRule.cases.entries()) {
          const other = prevRule.cases[caseIndex];
          if (!other) return false;
          if (item.when !== other.when) return false;
          if (item.value !== other.value) return false;
        }
        return true;
      }

      if (nextRule.mode === "enum") {
        if (prevRule.mode !== "enum") return false;
        if (nextRule.cases.length !== prevRule.cases.length) return false;
        for (const [caseIndex, item] of nextRule.cases.entries()) {
          const other = prevRule.cases[caseIndex];
          if (!other) return false;
          if (item.when !== other.when) return false;
          if (item.value !== other.value) return false;
        }
        return true;
      }

      if (prevRule.mode !== "threshold") return false;
      if (nextRule.cases.length !== prevRule.cases.length) return false;
      for (const [caseIndex, item] of nextRule.cases.entries()) {
        const other = prevRule.cases[caseIndex];
        if (!other) return false;
        if (item.when.min !== other.when.min) return false;
        if (item.when.max !== other.when.max) return false;
        if (item.value !== other.value) return false;
      }
      return true;
    })();

  if (unchanged) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextRules = [...existingRules];
  nextRules.splice(ruleIndex, 1, nextRule);

  const nextNode: NodeInstance = {
    ...node,
    runtimeStyle: nextRules.length > 0 ? { visualRules: nextRules } : undefined,
  };
  state.nodes.splice(index, 1, nextNode);
}

export function removeNodeVisualRule(
  state: HeadlessState,
  params: { nodeId: string; ruleId: string },
): void {
  const index = state.nodes.findIndex((node) => node.id === params.nodeId);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node) return;

  const existingRules = node.runtimeStyle?.visualRules ?? [];
  if (existingRules.length === 0) return;

  const nextRules = existingRules.filter((rule) => rule.id !== params.ruleId);
  if (nextRules.length === existingRules.length) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    runtimeStyle: nextRules.length > 0 ? { visualRules: nextRules } : undefined,
  };
  state.nodes.splice(index, 1, nextNode);
}
