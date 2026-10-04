import { computed, onScopeDispose, watch, type ComputedRef } from "vue";

import type { RuntimeVisualRule } from "../../types/schema";
import type { ControlDraftToken } from "../../stores/editor/controlDraftCoordinator";
import { useEditorScopedOwner, useEditorScopedStore } from "../../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../../stores/editorStoreRuntime";
import { useControlDraftSession } from "./useControlDraftSession";

export type RuntimeRuleCaseIdentity = {
  readonly whenKey: string;
  readonly occurrence: number;
};

export type RuntimeRuleCaseFieldPatch =
  | {
      readonly mode: "enum";
      readonly field: "when" | "value";
      readonly value: string | number | boolean;
    }
  | {
      readonly mode: "threshold";
      readonly field: "min" | "max" | "value";
      readonly value: string | number | boolean | undefined;
    };

function semanticKey(value: unknown): string {
  return JSON.stringify(value);
}

export function createRuntimeRuleCaseIdentity(
  rule: RuntimeVisualRule,
  caseIndex: number,
): RuntimeRuleCaseIdentity | null {
  const item = rule.cases[caseIndex];
  if (!item) return null;
  const whenKey = semanticKey(item.when);
  let occurrence = 0;
  for (let index = 0; index < caseIndex; index += 1) {
    if (semanticKey(rule.cases[index]?.when) === whenKey) occurrence += 1;
  }
  return { whenKey, occurrence };
}

function acceptsValue(rule: RuntimeVisualRule, value: unknown): boolean {
  if (rule.target === "fill" || rule.target === "stroke") return typeof value === "string";
  if (rule.target === "visible") return typeof value === "boolean";
  return typeof value === "number" && Number.isFinite(value);
}

/** Updates one latest-canonical dynamic case without persisting an array index in the token. */
export function patchRuntimeRuleDynamicCase(
  rule: RuntimeVisualRule,
  identity: RuntimeRuleCaseIdentity,
  patch: RuntimeRuleCaseFieldPatch,
): RuntimeVisualRule | null {
  if (rule.mode !== patch.mode) return null;
  let occurrence = 0;
  const caseIndex = rule.cases.findIndex((item) => {
    if (semanticKey(item.when) !== identity.whenKey) return false;
    if (occurrence === identity.occurrence) return true;
    occurrence += 1;
    return false;
  });
  if (caseIndex < 0) return null;
  const next = structuredClone(rule) as RuntimeVisualRule;
  const target = next.cases[caseIndex] as unknown as { when: unknown; value: unknown };
  if (!target) return null;
  if (patch.mode === "enum") {
    if (patch.field === "when") target.when = patch.value;
    else if (acceptsValue(rule, patch.value)) target.value = patch.value;
    else return null;
    return next;
  }
  if (patch.field === "value") {
    if (!acceptsValue(rule, patch.value)) return null;
    target.value = patch.value;
  } else {
    if (
      patch.value !== undefined &&
      (typeof patch.value !== "number" || !Number.isFinite(patch.value))
    )
      return null;
    const currentWhen = target.when as { min?: number; max?: number };
    target.when = { ...currentWhen, [patch.field]: patch.value };
  }
  return next;
}

/**
 * Builds stable-ID rule sessions. Rule panels supply their field parser and command factory so
 * a terminal never serializes a sibling draft or attaches to a reordered case index.
 */
export function useRuntimeRuleDrafts(params: {
  nodeId: ComputedRef<string | null>;
  rule: ComputedRef<RuntimeVisualRule | null>;
  enabled: ComputedRef<boolean>;
}) {
  const store = useEditorScopedStore();
  const owner = useEditorScopedOwner();
  const coordinator = getEditorStoreRuntime(store)?.controlDraftCoordinator;
  let caseToken: ControlDraftToken | null = null;
  const targetKey = computed(() => {
    const nodeId = params.nodeId.value ?? "missing";
    const ruleId = params.rule.value?.id ?? "missing";
    return `node:${nodeId}:rule:${ruleId}`;
  });

  function createTextField<TResult extends { readonly status: "changed" | "no-op" | "failed" }>(
    fieldKey: string,
    canonicalValue: ComputedRef<string>,
    commit: (value: string) => TResult,
  ) {
    return useControlDraftSession({
      targetKey,
      fieldKey,
      enabled: params.enabled,
      canonicalValue,
      commit,
    });
  }

  function createCaseColorField<
    TResult extends { readonly status: "changed" | "no-op" | "failed" },
  >(caseIndex: number, canonicalValue: ComputedRef<string>, commit: (color: string) => TResult) {
    return useControlDraftSession({
      targetKey,
      fieldKey: `case:${caseIndex}:color`,
      enabled: params.enabled,
      canonicalValue,
      createProjection: (color) => {
        const rule = params.rule.value;
        const nodeId = params.nodeId.value;
        if (!rule || !nodeId || (rule.target !== "fill" && rule.target !== "stroke")) {
          return {
            kind: "runtime-visual-rule-case-color" as const,
            nodeId: "missing",
            ruleId: "missing",
            caseIndex: -1,
            color,
          };
        }
        return {
          kind: "runtime-visual-rule-case-color" as const,
          nodeId,
          ruleId: rule.id,
          caseIndex,
          color,
        };
      },
      commit,
    });
  }

  function cancelCaseField(): void {
    if (caseToken) coordinator?.cancel(caseToken);
    caseToken = null;
  }

  // Existing case editors keep their typed drafts and semantic case identity. Register their
  // input with the same owner/revision lifecycle as text fields so late terminals are inert.
  function beginCaseField(fieldKey: string, restore: () => void): void {
    if (!params.enabled.value || !coordinator) return;
    if (caseToken && coordinator.isActive(caseToken)) return;
    caseToken = coordinator.begin({
      owner,
      targetKey: targetKey.value,
      fieldKey,
      changed: true,
      restore: () => {
        caseToken = null;
        restore();
      },
    });
  }

  function commitCaseField(commit: () => void): void {
    const token = caseToken;
    caseToken = null;
    if (!token) return;
    if (!params.enabled.value) {
      coordinator?.cancel(token);
      return;
    }
    coordinator?.commit(token, () => {
      const before = store.revision;
      commit();
      return { status: store.revision === before ? "no-op" : "changed" };
    });
  }

  function createCaseEditor(options: {
    fieldKey: () => string;
    restore: () => void;
    commit: () => void;
  }) {
    function onCancel(): void {
      cancelCaseField();
      options.restore();
    }
    function onKeydown(event: KeyboardEvent): void {
      if (event.key === "Enter") {
        if (event.cancelable) event.preventDefault();
        const element = event.target;
        if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement)
          element.blur();
      } else if (event.key === "Escape") {
        if (event.cancelable) event.preventDefault();
        onCancel();
      }
    }
    return {
      onInput: () => beginCaseField(options.fieldKey(), options.restore),
      onBlur: () => commitCaseField(options.commit),
      onCancel,
      onKeydown,
    };
  }

  watch([targetKey, params.enabled], cancelCaseField);
  onScopeDispose(cancelCaseField);
  return {
    targetKey,
    createTextField,
    createCaseColorField,
    createCaseEditor,
  };
}
