import type {
  AddNodeVisualRuleCommandOutput,
  DeepReadonly,
  DocumentCommandExecutionResult,
  RuntimeVisualRule,
  RuntimeVisualRuleTargetType,
} from "@ek-aiot/2d-editor-core";

import type { ControlDraftCommitResult } from "../controller/controlDraftCoordinator";
import { clamp01, parseFiniteNumber } from "../utils/numberInput";
import { useControlDraftSession } from "./useControlDraftSession";

type RuleMode = RuntimeVisualRule["mode"];
type EnumWhen = string | number | boolean;
type Target = RuntimeVisualRuleTargetType;
export type RuntimeRuleValueKind = "color" | "number01" | "visible";
export type RuntimeCaseKind = "enum" | "threshold";
export type RuntimeCaseField = "when" | "value" | "min" | "max";
export type ReadonlyRuntimeRule = DeepReadonly<RuntimeVisualRule>;

const DEFAULT_COLOR_TRUE = "#22c55e";
const DEFAULT_COLOR_FALSE = "#ef4444";
const DEFAULT_NUMBER_TRUE = 0.2;
const DEFAULT_NUMBER_FALSE = 1;
const NO_OP_RESULT: ControlDraftCommitResult = Object.freeze({ status: "no-op" });

function parseEnumWhen(raw: string): EnumWhen {
  const trimmed = raw.trim();
  const lowered = trimmed.toLowerCase();
  if (lowered === "true") return true;
  if (lowered === "false") return false;
  return parseFiniteNumber(trimmed) ?? trimmed;
}

function parseThresholdBound(raw: string): number | undefined {
  return parseFiniteNumber(raw) ?? undefined;
}

export function valueKindForTarget(target: Target): RuntimeRuleValueKind {
  if (target === "fill" || target === "stroke") return "color";
  if (target === "visible") return "visible";
  return "number01";
}

export function stringifyRuleCaseValue(value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "show" : "hide";
  return String(value);
}

function normalizeColor(raw: string, truthy = true): string {
  const value = raw.trim();
  return value.length > 0 ? value : truthy ? DEFAULT_COLOR_TRUE : DEFAULT_COLOR_FALSE;
}

function normalizeNumber(raw: string, truthy = true): number {
  const value = parseFiniteNumber(raw);
  return value === null ? (truthy ? DEFAULT_NUMBER_TRUE : DEFAULT_NUMBER_FALSE) : clamp01(value);
}

function createRuleForMode(rule: RuntimeVisualRule, mode: RuleMode): RuntimeVisualRule {
  if (rule.mode === mode) return rule;
  const base = { id: rule.id, propertyId: rule.propertyId };
  switch (rule.target) {
    case "fill":
      if (mode === "boolean") {
        return {
          ...base,
          target: "fill",
          mode,
          cases: [
            { when: true, value: DEFAULT_COLOR_TRUE },
            { when: false, value: DEFAULT_COLOR_FALSE },
          ],
        };
      }
      return { ...base, target: "fill", mode, cases: [] };
    case "stroke":
      if (mode === "boolean") {
        return {
          ...base,
          target: "stroke",
          mode,
          cases: [
            { when: true, value: DEFAULT_COLOR_TRUE },
            { when: false, value: DEFAULT_COLOR_FALSE },
          ],
        };
      }
      return { ...base, target: "stroke", mode, cases: [] };
    case "opacity":
      if (mode === "boolean") {
        return {
          ...base,
          target: "opacity",
          mode,
          cases: [
            { when: true, value: DEFAULT_NUMBER_TRUE },
            { when: false, value: DEFAULT_NUMBER_FALSE },
          ],
        };
      }
      return { ...base, target: "opacity", mode, cases: [] };
    case "blink":
      if (mode === "boolean") {
        return {
          ...base,
          target: "blink",
          mode,
          cases: [
            { when: true, value: DEFAULT_NUMBER_TRUE },
            { when: false, value: DEFAULT_NUMBER_FALSE },
          ],
        };
      }
      return { ...base, target: "blink", mode, cases: [] };
    case "visible":
      if (mode === "boolean") {
        return {
          ...base,
          target: "visible",
          mode,
          cases: [
            { when: true, value: true },
            { when: false, value: false },
          ],
        };
      }
      return { ...base, target: "visible", mode, cases: [] };
  }
}

function setCaseValue(rule: RuntimeVisualRule, caseIndex: number, raw: string): boolean {
  switch (rule.target) {
    case "fill":
    case "stroke": {
      const item = rule.cases[caseIndex];
      if (!item) return false;
      item.value = normalizeColor(raw, rule.mode !== "boolean" || item.when === true);
      return true;
    }
    case "opacity":
    case "blink": {
      const item = rule.cases[caseIndex];
      if (!item) return false;
      item.value = normalizeNumber(raw, rule.mode === "boolean" && item.when === true);
      return true;
    }
    case "visible": {
      const item = rule.cases[caseIndex];
      if (!item) return false;
      item.value = raw !== "hide";
      return true;
    }
  }
}

function appendDefaultCase(rule: RuntimeVisualRule): boolean {
  if (rule.mode === "boolean") return false;
  if (rule.mode === "enum") {
    switch (rule.target) {
      case "fill":
      case "stroke":
        rule.cases.push({ when: "", value: DEFAULT_COLOR_TRUE });
        return true;
      case "opacity":
      case "blink":
        rule.cases.push({ when: "", value: DEFAULT_NUMBER_TRUE });
        return true;
      case "visible":
        rule.cases.push({ when: "", value: true });
        return true;
    }
  }
  switch (rule.target) {
    case "fill":
    case "stroke":
      rule.cases.push({ when: {}, value: DEFAULT_COLOR_TRUE });
      return true;
    case "opacity":
    case "blink":
      rule.cases.push({ when: {}, value: DEFAULT_NUMBER_TRUE });
      return true;
    case "visible":
      rule.cases.push({ when: {}, value: true });
      return true;
  }
}

function updateCaseField(
  rule: RuntimeVisualRule,
  caseIndex: number,
  field: RuntimeCaseField,
  raw: string,
): boolean {
  if (field === "value") return setCaseValue(rule, caseIndex, raw);
  if (rule.mode === "enum" && field === "when") {
    const item = rule.cases[caseIndex];
    if (!item) return false;
    item.when = parseEnumWhen(raw);
    return true;
  }
  if (rule.mode === "threshold" && (field === "min" || field === "max")) {
    const item = rule.cases[caseIndex];
    if (!item) return false;
    const value = parseThresholdBound(raw);
    if (value === undefined) delete item.when[field];
    else item.when[field] = value;
    return true;
  }
  return false;
}

export function useRuntimeRuleFieldDraft(params: {
  nodeId: string;
  ruleId: string;
  target: Target;
  fieldKey: string;
  canonicalValue: string;
  enabled: boolean;
  caseIndex?: number;
  projectColor?: boolean;
  commit: (value: string) => ControlDraftCommitResult;
}) {
  return useControlDraftSession({
    targetKey: `rule:${params.nodeId}:${params.ruleId}:${params.target}`,
    fieldKey: params.fieldKey,
    enabled: params.enabled,
    canonicalValue: params.canonicalValue,
    createProjection:
      params.projectColor && params.caseIndex !== undefined
        ? (color) => ({
            kind: "runtime-visual-rule-case-color",
            nodeId: params.nodeId,
            ruleId: params.ruleId,
            caseIndex: params.caseIndex ?? -1,
            color,
          })
        : undefined,
    commit: params.commit,
  });
}

export function useRuntimeRuleDraft(params: {
  nodeId: string;
  rule: ReadonlyRuntimeRule | null;
  target: Target;
  enabled: boolean;
  addRule: (target: Target) => DocumentCommandExecutionResult<AddNodeVisualRuleCommandOutput>;
  patchRule: (rule: RuntimeVisualRule) => ControlDraftCommitResult;
  removeRule: (ruleId: string) => ControlDraftCommitResult;
  resolveFreshDetachedRule: () => RuntimeVisualRule | null;
}) {
  function updateCurrent(update: (rule: RuntimeVisualRule) => boolean): ControlDraftCommitResult {
    if (!params.enabled) return NO_OP_RESULT;
    const rule = params.resolveFreshDetachedRule();
    if (!rule || !update(rule)) return NO_OP_RESULT;
    return params.patchRule(rule);
  }

  return {
    rule: params.rule,
    valueKind: valueKindForTarget(params.target),
    onToggleEnabled: (checked: boolean): string | boolean | null => {
      if (!params.enabled) return null;
      if (checked) {
        const result = params.addRule(params.target);
        return result.status === "changed" && result.output ? result.output.ruleId : null;
      }
      const ruleId = params.rule?.id;
      return ruleId ? params.removeRule(ruleId).status === "changed" : false;
    },
    onModeChange: (mode: RuleMode): ControlDraftCommitResult => {
      if (!params.enabled) return NO_OP_RESULT;
      const rule = params.resolveFreshDetachedRule();
      if (!rule) return NO_OP_RESULT;
      const next = createRuleForMode(rule, mode);
      return next === rule ? NO_OP_RESULT : params.patchRule(next);
    },
    commitPropertyId: (value: string) =>
      updateCurrent((rule) => {
        rule.propertyId = value.trim();
        return true;
      }),
    commitCaseField: (caseIndex: number, field: RuntimeCaseField, value: string) =>
      updateCurrent((rule) => updateCaseField(rule, caseIndex, field, value)),
    addCase: () => updateCurrent(appendDefaultCase),
    removeCase: (caseIndex: number) =>
      updateCurrent((rule) => {
        if (caseIndex < 0 || caseIndex >= rule.cases.length) return false;
        rule.cases.splice(caseIndex, 1);
        return true;
      }),
  };
}
