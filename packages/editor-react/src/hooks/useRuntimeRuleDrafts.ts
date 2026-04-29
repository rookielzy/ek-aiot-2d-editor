import type {
  NodeInstance,
  RuntimeVisualRule,
  RuntimeVisualRuleTargetType,
} from "@ek-aiot/2d-editor-core";
import { useCallback, useEffect, useRef, useState } from "react";

import { clamp01, parseFiniteNumber } from "../utils/numberInput";

type RuleMode = RuntimeVisualRule["mode"];
type EnumWhen = string | number | boolean;
type Target = RuntimeVisualRuleTargetType;
type RuntimeRuleValueKind = "color" | "number01" | "visible";
type VisibleDraftValue = "show" | "hide";

export interface RuntimeRuleDraft {
  propertyId: string;
  mode: RuleMode;
  booleanTrue: string;
  booleanFalse: string;
  enumCases: Array<{ when: string; value: string }>;
  thresholdCases: Array<{ min: string; max: string; value: string }>;
}

export type RuntimeCaseKind = "enum" | "threshold";
export type RuntimeCaseField = "when" | "value" | "min" | "max";

const DEFAULT_COLOR_TRUE = "#22c55e";
const DEFAULT_COLOR_FALSE = "#ef4444";
const DEFAULT_NUMBER_TRUE = "0.2";
const DEFAULT_NUMBER_FALSE = "1";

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

function visibleToDraft(value: boolean): VisibleDraftValue {
  return value ? "show" : "hide";
}

function draftToVisible(value: string): boolean {
  return value === "show";
}

function valueKindForTarget(target: Target): RuntimeRuleValueKind {
  if (target === "fill" || target === "stroke") return "color";
  if (target === "visible") return "visible";
  return "number01";
}

function defaultValueForKind(kind: RuntimeRuleValueKind, truthy: boolean): string {
  if (kind === "color") return truthy ? DEFAULT_COLOR_TRUE : DEFAULT_COLOR_FALSE;
  if (kind === "visible") return truthy ? "show" : "hide";
  return truthy ? DEFAULT_NUMBER_TRUE : DEFAULT_NUMBER_FALSE;
}

function normalizeDraftValue(kind: RuntimeRuleValueKind, raw: string, fallback: string): string {
  if (kind === "visible") return raw === "hide" ? "hide" : "show";
  if (kind === "number01") {
    const parsed = parseFiniteNumber(raw);
    if (parsed === null) return fallback;
    return String(clamp01(parsed));
  }
  return raw.trim().length > 0 ? raw : fallback;
}

function stringifyRuleCaseValue(value: string | number | boolean): string {
  if (typeof value === "boolean") return visibleToDraft(value);
  return String(value);
}

function createEmptyDraft(target: Target): RuntimeRuleDraft {
  const kind = valueKindForTarget(target);
  return {
    propertyId: "",
    mode: "enum",
    booleanTrue: defaultValueForKind(kind, true),
    booleanFalse: defaultValueForKind(kind, false),
    enumCases: [],
    thresholdCases: [],
  };
}

function resolveRule(node: NodeInstance | null, target: Target): RuntimeVisualRule | null {
  return node?.runtimeStyle?.visualRules?.find((rule) => rule.target === target) ?? null;
}

function createDraftFromRule(rule: RuntimeVisualRule | null, target: Target): RuntimeRuleDraft {
  if (!rule) return createEmptyDraft(target);

  const kind = valueKindForTarget(target);
  const draft = createEmptyDraft(target);
  draft.propertyId = rule.propertyId;
  draft.mode = rule.mode;

  if (rule.mode === "boolean") {
    const trueCase = rule.cases.find((item) => item.when === true);
    const falseCase = rule.cases.find((item) => item.when === false);
    draft.booleanTrue =
      trueCase === undefined
        ? defaultValueForKind(kind, true)
        : stringifyRuleCaseValue(trueCase.value);
    draft.booleanFalse =
      falseCase === undefined
        ? defaultValueForKind(kind, false)
        : stringifyRuleCaseValue(falseCase.value);
    return draft;
  }

  if (rule.mode === "enum") {
    draft.enumCases = rule.cases.map((item) => ({
      when: String(item.when),
      value: stringifyRuleCaseValue(item.value),
    }));
    return draft;
  }

  draft.thresholdCases = rule.cases.map((item) => ({
    min:
      typeof item.when.min === "number" && Number.isFinite(item.when.min)
        ? String(item.when.min)
        : "",
    max:
      typeof item.when.max === "number" && Number.isFinite(item.when.max)
        ? String(item.when.max)
        : "",
    value: stringifyRuleCaseValue(item.value),
  }));
  return draft;
}

function normalizePayloadValue(
  kind: RuntimeRuleValueKind,
  raw: string,
  fallback: string,
): string | number | boolean {
  if (kind === "visible") return draftToVisible(raw);
  if (kind === "number01") return Number(normalizeDraftValue(kind, raw, fallback));
  return normalizeDraftValue(kind, raw, fallback);
}

function buildRuleFromDraft(params: {
  id: string;
  target: Target;
  draft: RuntimeRuleDraft;
}): RuntimeVisualRule {
  const kind = valueKindForTarget(params.target);
  const propertyId = params.draft.propertyId;

  if (params.draft.mode === "boolean") {
    return {
      id: params.id,
      propertyId,
      target: params.target,
      mode: "boolean",
      cases: [
        {
          when: true,
          value: normalizePayloadValue(
            kind,
            params.draft.booleanTrue,
            defaultValueForKind(kind, true),
          ),
        },
        {
          when: false,
          value: normalizePayloadValue(
            kind,
            params.draft.booleanFalse,
            defaultValueForKind(kind, false),
          ),
        },
      ],
    } as RuntimeVisualRule;
  }

  if (params.draft.mode === "threshold") {
    return {
      id: params.id,
      propertyId,
      target: params.target,
      mode: "threshold",
      cases: params.draft.thresholdCases.map((item) => ({
        when: { min: parseThresholdBound(item.min), max: parseThresholdBound(item.max) },
        value: normalizePayloadValue(kind, item.value, defaultValueForKind(kind, true)),
      })),
    } as RuntimeVisualRule;
  }

  return {
    id: params.id,
    propertyId,
    target: params.target,
    mode: "enum",
    cases: params.draft.enumCases.map((item) => ({
      when: parseEnumWhen(item.when),
      value: normalizePayloadValue(kind, item.value, defaultValueForKind(kind, true)),
    })),
  } as RuntimeVisualRule;
}

export function useRuntimeRuleDraft(params: {
  node: NodeInstance | null;
  target: Target;
  enabled: boolean;
  addRule: (target: Target) => string | null;
  patchRule: (rule: RuntimeVisualRule) => void;
  removeRule: (ruleId: string) => void;
  resolveFreshNode: () => NodeInstance | null;
}) {
  const [draft, setDraft] = useState<RuntimeRuleDraft>(() =>
    createDraftFromRule(resolveRule(params.node, params.target), params.target),
  );
  const editingKeyRef = useRef<string | null>(null);

  const nodeRef = useRef(params.node);
  nodeRef.current = params.node;

  const rule = resolveRule(params.node, params.target);
  const valueKind = valueKindForTarget(params.target);

  const syncFromRule = useCallback(
    (node: NodeInstance | null) => {
      setDraft(createDraftFromRule(resolveRule(node, params.target), params.target));
    },
    [params.target],
  );

  useEffect(() => {
    editingKeyRef.current = null;
    syncFromRule(params.node);
  }, [rule?.id, syncFromRule]);

  useEffect(() => {
    if (editingKeyRef.current !== null) return;
    syncFromRule(params.node);
  }, [params.node, syncFromRule]);

  useEffect(() => {
    if (params.enabled) return;
    editingKeyRef.current = null;
    syncFromRule(params.node);
  }, [params.enabled, params.node, syncFromRule]);

  function commitDraft(nextDraft: RuntimeRuleDraft): void {
    const currentRule = resolveRule(nodeRef.current, params.target);
    if (!currentRule || !params.enabled) return;
    params.patchRule(
      buildRuleFromDraft({ id: currentRule.id, target: params.target, draft: nextDraft }),
    );
    syncFromRule(params.resolveFreshNode());
  }

  function onToggleEnabled(checked: boolean): void {
    if (!params.enabled) return;
    const currentRule = resolveRule(nodeRef.current, params.target);
    if (checked) params.addRule(params.target);
    else if (currentRule) params.removeRule(currentRule.id);
    syncFromRule(params.resolveFreshNode());
  }

  function onFocus(key: string): void {
    editingKeyRef.current = `${params.target}:${key}`;
  }

  function onFieldInput(field: "propertyId" | "booleanTrue" | "booleanFalse", value: string): void {
    setDraft((prev) => ({ ...prev, [field]: value }));
  }

  function onModeChange(mode: RuleMode): void {
    const nextDraft = { ...draft, mode };
    setDraft(nextDraft);
    commitDraft(nextDraft);
  }

  function onCaseInput(
    caseKind: RuntimeCaseKind,
    index: number,
    field: RuntimeCaseField,
    value: string,
  ): void {
    setDraft((prev) => {
      if (caseKind === "enum") {
        const enumCases = prev.enumCases.map((item, itemIndex) =>
          itemIndex === index ? { ...item, [field === "value" ? "value" : "when"]: value } : item,
        );
        return { ...prev, enumCases };
      }

      const thresholdCases = prev.thresholdCases.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      );
      return { ...prev, thresholdCases };
    });
  }

  function onBlur(): void {
    editingKeyRef.current = null;
    if (!params.enabled) {
      syncFromRule(nodeRef.current);
      return;
    }
    commitDraft(draft);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>): void {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      syncFromRule(nodeRef.current);
    }
  }

  function addCase(caseKind: RuntimeCaseKind): void {
    if (!params.enabled) return;
    const value = defaultValueForKind(valueKind, true);
    const nextDraft: RuntimeRuleDraft =
      caseKind === "enum"
        ? { ...draft, enumCases: [...draft.enumCases, { when: "", value }] }
        : {
            ...draft,
            thresholdCases: [...draft.thresholdCases, { min: "", max: "", value }],
          };
    setDraft(nextDraft);
    commitDraft(nextDraft);
  }

  function removeCase(caseKind: RuntimeCaseKind, index: number): void {
    if (!params.enabled) return;
    const nextDraft: RuntimeRuleDraft =
      caseKind === "enum"
        ? { ...draft, enumCases: draft.enumCases.filter((_, itemIndex) => itemIndex !== index) }
        : {
            ...draft,
            thresholdCases: draft.thresholdCases.filter((_, itemIndex) => itemIndex !== index),
          };
    setDraft(nextDraft);
    commitDraft(nextDraft);
  }

  return {
    rule,
    draft,
    valueKind,
    onToggleEnabled,
    onFocus,
    onFieldInput,
    onModeChange,
    onCaseInput,
    onBlur,
    onKeyDown,
    addCase,
    removeCase,
  };
}
