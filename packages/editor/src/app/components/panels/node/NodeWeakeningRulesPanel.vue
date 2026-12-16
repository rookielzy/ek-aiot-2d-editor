<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";

import { Button } from "../../../../components/ui/button";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance, RuntimeVisualRule } from "../../../../types/schema";
import { parseFiniteNumber } from "../../../../utils/numberInput";
import { getNodeDeviceBinding, type CatalogProperty } from "@ek-aiot/2d-editor-core";
import PropertyCatalogPicker from "./PropertyCatalogPicker.vue";
import {
  createRuntimeRuleCaseIdentity,
  patchRuntimeRuleDynamicCase,
  useRuntimeRuleDrafts,
  type RuntimeRuleCaseFieldPatch,
  type RuntimeRuleCaseIdentity,
} from "../../../composables/useRuntimeRuleDrafts";

type RuleMode = RuntimeVisualRule["mode"];
type OpacityRule = Extract<RuntimeVisualRule, { target: "opacity" }>;
type VisibleRule = Extract<RuntimeVisualRule, { target: "visible" }>;
type DynamicPending = {
  identity: RuntimeRuleCaseIdentity;
  mode: "enum" | "threshold";
  field: "when" | "min" | "max" | "value";
  draftIndex: number;
};

function dynamicPending(rule: RuntimeVisualRule | null, key: string): DynamicPending | null {
  const [kind, rawIndex, field] = key.split(":");
  if (!rule || (kind !== "enum" && kind !== "thr") || !field) return null;
  const index = Number(rawIndex);
  const identity = createRuntimeRuleCaseIdentity(rule, index);
  return identity
    ? {
        identity,
        mode: kind === "enum" ? "enum" : "threshold",
        field: field as DynamicPending["field"],
        draftIndex: index,
      }
    : null;
}

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const ruleCommonMessages = computed(() => uiRuntime.messages.ruleCommon);
const weakeningRulesMessages = computed(() => uiRuntime.messages.weakeningRules);

const nodeDataSourceBinding = computed(() => {
  void store.documentRevision;
  return getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id);
});
const deviceBound = computed(() =>
  Boolean(nodeDataSourceBinding.value || props.node.businessData.deviceInfo.isBound),
);
const enabled = computed(() => props.editable && deviceBound.value);
const deviceId = computed(
  () => nodeDataSourceBinding.value?.deviceId ?? props.node.businessData.deviceInfo.deviceId ?? "",
);

function isOpacityRule(rule: RuntimeVisualRule): rule is OpacityRule {
  return rule.target === "opacity";
}

function isVisibleRule(rule: RuntimeVisualRule): rule is VisibleRule {
  return rule.target === "visible";
}

function resolveOpacityRule(): OpacityRule | null {
  const rules = props.node.runtimeStyle?.visualRules ?? [];
  return rules.find(isOpacityRule) ?? null;
}

function resolveVisibleRule(): VisibleRule | null {
  const rules = props.node.runtimeStyle?.visualRules ?? [];
  return rules.find(isVisibleRule) ?? null;
}

function parseEnumWhen(raw: string): string | number | boolean {
  const trimmed = raw.trim();
  const lowered = trimmed.toLowerCase();
  if (lowered === "true") return true;
  if (lowered === "false") return false;
  const numberValue = parseFiniteNumber(trimmed);
  if (numberValue !== null) return numberValue;
  return trimmed;
}

function parseThresholdBound(raw: string): number | undefined {
  const value = parseFiniteNumber(raw);
  return value === null ? undefined : value;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function parseOpacityValue(raw: string, fallback: number): number {
  const value = parseFiniteNumber(raw);
  if (value === null) return fallback;
  return clamp01(value);
}

type ShowHide = "show" | "hide";

function showHideToBool(value: ShowHide): boolean {
  return value === "show";
}

function boolToShowHide(value: boolean): ShowHide {
  return value ? "show" : "hide";
}

function useOpacityDraft() {
  const editingKey = ref<string | null>(null);
  let pendingDynamicCase: DynamicPending | null = null;
  const ruleRef = computed(() => resolveOpacityRule());
  const ruleDrafts = useRuntimeRuleDrafts({
    nodeId: computed(() => props.node.id),
    rule: ruleRef,
    enabled,
  });
  const propertyIdSession = ruleDrafts.createTextField(
    "propertyId",
    computed(() => ruleRef.value?.propertyId ?? ""),
    (propertyId) => {
      const rule = ruleRef.value;
      if (!rule) return { status: "no-op" as const };
      return store.patchNodeVisualRule({ nodeId: props.node.id, rule: { ...rule, propertyId } });
    },
  );
  const draft = reactive({
    propertyId: "",
    mode: "enum" as RuleMode,
    booleanTrue: "0.2",
    booleanFalse: "1",
    enumCases: [] as Array<{ when: string; value: string }>,
    thresholdCases: [] as Array<{ min: string; max: string; value: string }>,
  });

  function syncFromRule(rule: OpacityRule | null): void {
    if (!rule) {
      draft.propertyId = "";
      draft.mode = "enum";
      draft.enumCases = [];
      draft.thresholdCases = [];
      return;
    }

    draft.propertyId = rule.propertyId;
    draft.mode = rule.mode;

    if (rule.mode === "boolean") {
      const trueCase = rule.cases.find((item) => item.when === true);
      const falseCase = rule.cases.find((item) => item.when === false);
      draft.booleanTrue = String(trueCase?.value ?? 0.2);
      draft.booleanFalse = String(falseCase?.value ?? 1);
      return;
    }

    if (rule.mode === "enum") {
      draft.enumCases = rule.cases.map((item) => ({
        when: String(item.when),
        value: String(item.value),
      }));
      return;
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
      value: String(item.value),
    }));
  }

  function buildRuleFromDraft(params: {
    id: string;
    propertyId: string;
    mode: RuleMode;
    booleanTrue: string;
    booleanFalse: string;
    enumCases: Array<{ when: string; value: string }>;
    thresholdCases: Array<{ min: string; max: string; value: string }>;
  }): OpacityRule {
    const propertyId = params.propertyId;

    if (params.mode === "boolean") {
      return {
        id: params.id,
        propertyId,
        target: "opacity",
        mode: "boolean",
        cases: [
          { when: true, value: parseOpacityValue(params.booleanTrue, 0.2) },
          { when: false, value: parseOpacityValue(params.booleanFalse, 1) },
        ],
      };
    }

    if (params.mode === "threshold") {
      return {
        id: params.id,
        propertyId,
        target: "opacity",
        mode: "threshold",
        cases: params.thresholdCases.map((item) => ({
          when: { min: parseThresholdBound(item.min), max: parseThresholdBound(item.max) },
          value: parseOpacityValue(item.value, 1),
        })),
      };
    }

    return {
      id: params.id,
      propertyId,
      target: "opacity",
      mode: "enum",
      cases: params.enumCases.map((item) => ({
        when: parseEnumWhen(item.when),
        value: parseOpacityValue(item.value, 1),
      })),
    };
  }

  function commit(): void {
    const rule = ruleRef.value;
    if (!rule) return;
    if (!enabled.value) return;

    store.patchNodeVisualRule({
      nodeId: props.node.id,
      rule: buildRuleFromDraft({
        id: rule.id,
        propertyId: draft.propertyId,
        mode: draft.mode,
        booleanTrue: draft.booleanTrue,
        booleanFalse: draft.booleanFalse,
        enumCases: draft.enumCases,
        thresholdCases: draft.thresholdCases,
      }),
    });

    const nextNode = store.nodes.find((item) => item.id === props.node.id) ?? null;
    const nextRule =
      (nextNode?.runtimeStyle?.visualRules?.find((item) => item.target === "opacity") as
        | OpacityRule
        | undefined) ?? null;
    syncFromRule(nextRule);
  }

  function onToggleEnabled(event: Event): void {
    if (!enabled.value) return;
    const checked = (event.target as HTMLInputElement).checked;
    const rule = ruleRef.value;
    if (checked) {
      store.addNodeVisualRule({ nodeId: props.node.id, target: "opacity" });
    } else if (rule) {
      store.removeNodeVisualRule({ nodeId: props.node.id, ruleId: rule.id });
    }
    const nextNode = store.nodes.find((item) => item.id === props.node.id) ?? null;
    const nextRule =
      (nextNode?.runtimeStyle?.visualRules?.find((item) => item.target === "opacity") as
        | OpacityRule
        | undefined) ?? null;
    syncFromRule(nextRule);
  }

  function onFocus(key: string): void {
    editingKey.value = `opacity:${key}`;
    pendingDynamicCase = dynamicPending(ruleRef.value, key);
  }

  const {
    onInput: onDraftInput,
    onBlur,
    onCancel,
    onKeydown,
  } = ruleDrafts.createCaseEditor({
    fieldKey: () => editingKey.value ?? "case",
    restore: () => {
      editingKey.value = null;
      pendingDynamicCase = null;
      syncFromRule(ruleRef.value);
    },
    commit: commitCaseDraft,
  });

  function commitCaseDraft(): void {
    const pending = pendingDynamicCase;
    pendingDynamicCase = null;
    editingKey.value = null;
    if (!enabled.value) {
      syncFromRule(ruleRef.value);
      return;
    }
    if (!pending) return commit();
    const freshRule = store.nodes
      .find((item) => item.id === props.node.id)
      ?.runtimeStyle?.visualRules?.find(
        (item): item is OpacityRule => item.id === ruleRef.value?.id,
      );
    if (!freshRule) return;
    const patch: RuntimeRuleCaseFieldPatch | null =
      pending.mode === "enum"
        ? (() => {
            const item = draft.enumCases[pending.draftIndex];
            return item
              ? pending.field === "when"
                ? { mode: "enum" as const, field: "when" as const, value: parseEnumWhen(item.when) }
                : {
                    mode: "enum" as const,
                    field: "value" as const,
                    value: parseOpacityValue(item.value, 1),
                  }
              : null;
          })()
        : (() => {
            const item = draft.thresholdCases[pending.draftIndex];
            if (!item) return null;
            if (pending.field === "min")
              return {
                mode: "threshold" as const,
                field: "min" as const,
                value: parseThresholdBound(item.min),
              };
            if (pending.field === "max")
              return {
                mode: "threshold" as const,
                field: "max" as const,
                value: parseThresholdBound(item.max),
              };
            return {
              mode: "threshold" as const,
              field: "value" as const,
              value: parseOpacityValue(item.value, 1),
            };
          })();
    if (!patch) return;
    const next = patchRuntimeRuleDynamicCase(freshRule, pending.identity, patch);
    if (!next) return;
    store.patchNodeVisualRule({ nodeId: props.node.id, rule: next });
    syncFromRule(
      store.nodes
        .find((item) => item.id === props.node.id)
        ?.runtimeStyle?.visualRules?.find(
          (item): item is OpacityRule => item.id === freshRule.id,
        ) ?? null,
    );
  }

  function selectProperty(item: CatalogProperty): void {
    if (!enabled.value) return;
    if (store.selectedNodeIds.length !== 1 || store.selectedNodeIds[0] !== props.node.id) return;
    const node = store.nodes.find((entry) => entry.id === props.node.id);
    const currentDeviceId =
      getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)?.deviceId ??
      node?.businessData.deviceInfo.deviceId;
    if (!node || currentDeviceId !== deviceId.value) return;
    const rule = node.runtimeStyle?.visualRules?.find(
      (entry): entry is OpacityRule => entry.target === "opacity",
    );
    if (!rule) return;
    propertyIdSession.cancel();
    onCancel();
    store.patchNodeVisualRule({
      nodeId: props.node.id,
      rule: { ...rule, propertyId: item.propertyId },
    });
    const nextNode = store.nodes.find((entry) => entry.id === props.node.id);
    syncFromRule(
      nextNode?.runtimeStyle?.visualRules?.find(
        (entry): entry is OpacityRule => entry.target === "opacity",
      ) ?? null,
    );
  }

  function setMode(event: Event): void {
    if ((event.target as HTMLSelectElement).value === ruleRef.value?.mode) return;
    onCancel();
    draft.mode = (event.target as HTMLSelectElement).value as RuleMode;
    pendingDynamicCase = null;
    draft.booleanTrue = "0.2";
    draft.booleanFalse = "1";
    draft.enumCases = [];
    draft.thresholdCases = [];
    if (!enabled.value) {
      syncFromRule(ruleRef.value);
      return;
    }
    commit();
  }

  function addEnumCase(): void {
    if (!enabled.value) return;
    if (draft.mode !== "enum") return;
    draft.enumCases = [...draft.enumCases, { when: "", value: "0.2" }];
    commit();
  }

  function removeEnumCase(index: number): void {
    if (!enabled.value) return;
    if (draft.mode !== "enum") return;
    const next = [...draft.enumCases];
    next.splice(index, 1);
    draft.enumCases = next;
    commit();
  }

  function addThresholdCase(): void {
    if (!enabled.value) return;
    if (draft.mode !== "threshold") return;
    draft.thresholdCases = [...draft.thresholdCases, { min: "", max: "", value: "0.2" }];
    commit();
  }

  function removeThresholdCase(index: number): void {
    if (!enabled.value) return;
    if (draft.mode !== "threshold") return;
    const next = [...draft.thresholdCases];
    next.splice(index, 1);
    draft.thresholdCases = next;
    commit();
  }

  watch(
    () => ruleRef.value?.id ?? null,
    () => {
      editingKey.value = null;
      syncFromRule(ruleRef.value);
    },
    { immediate: true },
  );

  watch(
    () => props.node,
    () => {
      if (editingKey.value !== null) return;
      syncFromRule(ruleRef.value);
    },
  );

  watch(enabled, (next) => {
    if (next) return;
    editingKey.value = null;
    syncFromRule(ruleRef.value);
  });

  return {
    ruleRef,
    propertyIdSession,
    draft,
    onToggleEnabled,
    onFocus,
    onBlur,
    onDraftInput,
    onKeydown,
    onCancel,
    selectProperty,
    setMode,
    addEnumCase,
    removeEnumCase,
    addThresholdCase,
    removeThresholdCase,
  };
}

function useVisibleDraft() {
  const editingKey = ref<string | null>(null);
  let pendingDynamicCase: DynamicPending | null = null;
  const ruleRef = computed(() => resolveVisibleRule());
  const ruleDrafts = useRuntimeRuleDrafts({
    nodeId: computed(() => props.node.id),
    rule: ruleRef,
    enabled,
  });
  const propertyIdSession = ruleDrafts.createTextField(
    "propertyId",
    computed(() => ruleRef.value?.propertyId ?? ""),
    (propertyId) => {
      const rule = ruleRef.value;
      if (!rule) return { status: "no-op" as const };
      return store.patchNodeVisualRule({ nodeId: props.node.id, rule: { ...rule, propertyId } });
    },
  );
  const draft = reactive({
    propertyId: "",
    mode: "enum" as RuleMode,
    booleanTrue: "show" as ShowHide,
    booleanFalse: "hide" as ShowHide,
    enumCases: [] as Array<{ when: string; value: ShowHide }>,
    thresholdCases: [] as Array<{ min: string; max: string; value: ShowHide }>,
  });

  function syncFromRule(rule: VisibleRule | null): void {
    if (!rule) {
      draft.propertyId = "";
      draft.mode = "enum";
      draft.enumCases = [];
      draft.thresholdCases = [];
      return;
    }

    draft.propertyId = rule.propertyId;
    draft.mode = rule.mode;

    if (rule.mode === "boolean") {
      const trueCase = rule.cases.find((item) => item.when === true);
      const falseCase = rule.cases.find((item) => item.when === false);
      draft.booleanTrue = boolToShowHide(trueCase?.value ?? true);
      draft.booleanFalse = boolToShowHide(falseCase?.value ?? false);
      return;
    }

    if (rule.mode === "enum") {
      draft.enumCases = rule.cases.map((item) => ({
        when: String(item.when),
        value: boolToShowHide(item.value),
      }));
      return;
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
      value: boolToShowHide(item.value),
    }));
  }

  function buildRuleFromDraft(params: {
    id: string;
    propertyId: string;
    mode: RuleMode;
    booleanTrue: ShowHide;
    booleanFalse: ShowHide;
    enumCases: Array<{ when: string; value: ShowHide }>;
    thresholdCases: Array<{ min: string; max: string; value: ShowHide }>;
  }): VisibleRule {
    const propertyId = params.propertyId;

    if (params.mode === "boolean") {
      return {
        id: params.id,
        propertyId,
        target: "visible",
        mode: "boolean",
        cases: [
          { when: true, value: showHideToBool(params.booleanTrue) },
          { when: false, value: showHideToBool(params.booleanFalse) },
        ],
      };
    }

    if (params.mode === "threshold") {
      return {
        id: params.id,
        propertyId,
        target: "visible",
        mode: "threshold",
        cases: params.thresholdCases.map((item) => ({
          when: { min: parseThresholdBound(item.min), max: parseThresholdBound(item.max) },
          value: showHideToBool(item.value),
        })),
      };
    }

    return {
      id: params.id,
      propertyId,
      target: "visible",
      mode: "enum",
      cases: params.enumCases.map((item) => ({
        when: parseEnumWhen(item.when),
        value: showHideToBool(item.value),
      })),
    };
  }

  function commit(): void {
    const rule = ruleRef.value;
    if (!rule) return;
    if (!enabled.value) return;

    store.patchNodeVisualRule({
      nodeId: props.node.id,
      rule: buildRuleFromDraft({
        id: rule.id,
        propertyId: draft.propertyId,
        mode: draft.mode,
        booleanTrue: draft.booleanTrue,
        booleanFalse: draft.booleanFalse,
        enumCases: draft.enumCases,
        thresholdCases: draft.thresholdCases,
      }),
    });

    const nextNode = store.nodes.find((item) => item.id === props.node.id) ?? null;
    const nextRule =
      (nextNode?.runtimeStyle?.visualRules?.find((item) => item.target === "visible") as
        | VisibleRule
        | undefined) ?? null;
    syncFromRule(nextRule);
  }

  function onToggleEnabled(event: Event): void {
    if (!enabled.value) return;
    const checked = (event.target as HTMLInputElement).checked;
    const rule = ruleRef.value;
    if (checked) {
      store.addNodeVisualRule({ nodeId: props.node.id, target: "visible" });
    } else if (rule) {
      store.removeNodeVisualRule({ nodeId: props.node.id, ruleId: rule.id });
    }
    const nextNode = store.nodes.find((item) => item.id === props.node.id) ?? null;
    const nextRule =
      (nextNode?.runtimeStyle?.visualRules?.find((item) => item.target === "visible") as
        | VisibleRule
        | undefined) ?? null;
    syncFromRule(nextRule);
  }

  function onFocus(key: string): void {
    editingKey.value = `visible:${key}`;
    pendingDynamicCase = dynamicPending(ruleRef.value, key);
  }

  const {
    onInput: onDraftInput,
    onBlur,
    onCancel,
    onKeydown,
  } = ruleDrafts.createCaseEditor({
    fieldKey: () => editingKey.value ?? "case",
    restore: () => {
      editingKey.value = null;
      pendingDynamicCase = null;
      syncFromRule(ruleRef.value);
    },
    commit: commitCaseDraft,
  });

  function commitCaseDraft(): void {
    const pending = pendingDynamicCase;
    pendingDynamicCase = null;
    editingKey.value = null;
    if (!enabled.value) {
      syncFromRule(ruleRef.value);
      return;
    }
    if (!pending) return commit();
    const freshRule = store.nodes
      .find((item) => item.id === props.node.id)
      ?.runtimeStyle?.visualRules?.find(
        (item): item is VisibleRule => item.id === ruleRef.value?.id,
      );
    if (!freshRule) return;
    const patch: RuntimeRuleCaseFieldPatch | null =
      pending.mode === "enum"
        ? (() => {
            const item = draft.enumCases[pending.draftIndex];
            return item
              ? pending.field === "when"
                ? { mode: "enum" as const, field: "when" as const, value: parseEnumWhen(item.when) }
                : {
                    mode: "enum" as const,
                    field: "value" as const,
                    value: showHideToBool(item.value),
                  }
              : null;
          })()
        : (() => {
            const item = draft.thresholdCases[pending.draftIndex];
            if (!item) return null;
            if (pending.field === "min")
              return {
                mode: "threshold" as const,
                field: "min" as const,
                value: parseThresholdBound(item.min),
              };
            if (pending.field === "max")
              return {
                mode: "threshold" as const,
                field: "max" as const,
                value: parseThresholdBound(item.max),
              };
            return {
              mode: "threshold" as const,
              field: "value" as const,
              value: showHideToBool(item.value),
            };
          })();
    if (!patch) return;
    const next = patchRuntimeRuleDynamicCase(freshRule, pending.identity, patch);
    if (!next) return;
    store.patchNodeVisualRule({ nodeId: props.node.id, rule: next });
    syncFromRule(
      store.nodes
        .find((item) => item.id === props.node.id)
        ?.runtimeStyle?.visualRules?.find(
          (item): item is VisibleRule => item.id === freshRule.id,
        ) ?? null,
    );
  }

  function selectProperty(item: CatalogProperty): void {
    if (!enabled.value) return;
    if (store.selectedNodeIds.length !== 1 || store.selectedNodeIds[0] !== props.node.id) return;
    const node = store.nodes.find((entry) => entry.id === props.node.id);
    const currentDeviceId =
      getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)?.deviceId ??
      node?.businessData.deviceInfo.deviceId;
    if (!node || currentDeviceId !== deviceId.value) return;
    const rule = node.runtimeStyle?.visualRules?.find(
      (entry): entry is VisibleRule => entry.target === "visible",
    );
    if (!rule) return;
    propertyIdSession.cancel();
    onCancel();
    store.patchNodeVisualRule({
      nodeId: props.node.id,
      rule: { ...rule, propertyId: item.propertyId },
    });
    const nextNode = store.nodes.find((entry) => entry.id === props.node.id);
    syncFromRule(
      nextNode?.runtimeStyle?.visualRules?.find(
        (entry): entry is VisibleRule => entry.target === "visible",
      ) ?? null,
    );
  }

  function setMode(event: Event): void {
    if ((event.target as HTMLSelectElement).value === ruleRef.value?.mode) return;
    onCancel();
    draft.mode = (event.target as HTMLSelectElement).value as RuleMode;
    pendingDynamicCase = null;
    draft.booleanTrue = "show";
    draft.booleanFalse = "hide";
    draft.enumCases = [];
    draft.thresholdCases = [];
    if (!enabled.value) {
      syncFromRule(ruleRef.value);
      return;
    }
    commit();
  }

  function addEnumCase(): void {
    if (!enabled.value) return;
    if (draft.mode !== "enum") return;
    draft.enumCases = [...draft.enumCases, { when: "", value: "show" }];
    commit();
  }

  function removeEnumCase(index: number): void {
    if (!enabled.value) return;
    if (draft.mode !== "enum") return;
    const next = [...draft.enumCases];
    next.splice(index, 1);
    draft.enumCases = next;
    commit();
  }

  function addThresholdCase(): void {
    if (!enabled.value) return;
    if (draft.mode !== "threshold") return;
    draft.thresholdCases = [...draft.thresholdCases, { min: "", max: "", value: "show" }];
    commit();
  }

  function removeThresholdCase(index: number): void {
    if (!enabled.value) return;
    if (draft.mode !== "threshold") return;
    const next = [...draft.thresholdCases];
    next.splice(index, 1);
    draft.thresholdCases = next;
    commit();
  }

  watch(
    () => ruleRef.value?.id ?? null,
    () => {
      editingKey.value = null;
      syncFromRule(ruleRef.value);
    },
    { immediate: true },
  );

  watch(
    () => props.node,
    () => {
      if (editingKey.value !== null) return;
      syncFromRule(ruleRef.value);
    },
  );

  watch(enabled, (next) => {
    if (next) return;
    editingKey.value = null;
    syncFromRule(ruleRef.value);
  });

  return {
    ruleRef,
    propertyIdSession,
    draft,
    onToggleEnabled,
    onFocus,
    onBlur,
    onDraftInput,
    onKeydown,
    onCancel,
    selectProperty,
    setMode,
    addEnumCase,
    removeEnumCase,
    addThresholdCase,
    removeThresholdCase,
  };
}

const opacity = useOpacityDraft();
const visible = useVisibleDraft();
</script>

<template>
  <div :class="['mt-3', ui.card, !enabled ? 'opacity-60' : '']">
    <div
      class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
    >
      <div :class="[ui.sectionTitle, 'shrink-0']">{{ weakeningRulesMessages.title }}</div>
      <div :class="ui.helperText">{{ ruleCommonMessages.keyHint }}</div>
    </div>

    <div v-if="!deviceBound" class="mt-1" :class="ui.helperText">
      {{ weakeningRulesMessages.bindDeviceFirst }}
    </div>
    <div v-else-if="!props.editable" class="mt-1" :class="ui.helperText">
      {{ ruleCommonMessages.readonly }}
    </div>

    <div class="mt-2 space-y-2">
      <div :class="ui.card" role="region" :aria-label="weakeningRulesMessages.opacity">
        <div :class="ui.rowCard">
          <div :class="ui.fieldLabel">{{ weakeningRulesMessages.opacity }}</div>
          <input
            :aria-label="weakeningRulesMessages.opacity"
            type="checkbox"
            :disabled="!enabled"
            :checked="Boolean(opacity.ruleRef.value)"
            @change="opacity.onToggleEnabled"
          />
        </div>

        <div v-if="opacity.ruleRef.value" class="mt-2 space-y-2">
          <div class="space-y-1">
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.propertyId }}</div>
            <PropertyCatalogPicker
              :device-id="deviceId"
              :connection-id="nodeDataSourceBinding?.connectionId ?? null"
              :property-id="opacity.ruleRef.value?.propertyId ?? ''"
              :name="''"
              :editable="enabled"
              :label="ruleCommonMessages.selectProperty"
              @select="opacity.selectProperty"
            />
            <details>
              <summary :class="ui.helperText">
                {{ uiRuntime.messages.deviceBinding.manualBinding }}
              </summary>
              <label class="block">
                <input
                  :aria-label="ruleCommonMessages.propertyId"
                  :class="[
                    ui.input,
                    opacity.draft.propertyId.trim().length === 0 ? ui.warningBorder : '',
                  ]"
                  type="text"
                  :placeholder="weakeningRulesMessages.propertyIdPlaceholder"
                  :disabled="!enabled"
                  :value="opacity.propertyIdSession.value.value"
                  @input="
                    opacity.propertyIdSession.onInput(($event.target as HTMLInputElement).value)
                  "
                  @blur="opacity.propertyIdSession.onBlur"
                  @keydown="opacity.propertyIdSession.onKeydown($event)"
                />
                <div
                  v-if="opacity.draft.propertyId.trim().length === 0"
                  class="mt-1"
                  :class="ui.warningText"
                >
                  {{ ruleCommonMessages.propertyIdEmptyWarning }}
                </div>
              </label>
            </details>
          </div>

          <label class="block">
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.mode }}</div>
            <select
              :aria-label="ruleCommonMessages.mode"
              :class="ui.selectCompact"
              :disabled="!enabled"
              :value="opacity.draft.mode"
              @change="opacity.setMode"
            >
              <option value="boolean">{{ ruleCommonMessages.modeBoolean }}</option>
              <option value="enum">{{ ruleCommonMessages.modeEnum }}</option>
              <option value="threshold">{{ ruleCommonMessages.modeThreshold }}</option>
            </select>
          </label>

          <div v-if="opacity.draft.mode === 'boolean'" class="grid grid-cols-2 gap-2">
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.trueLabel }}</div>
              <input
                :aria-label="ruleCommonMessages.trueLabel"
                :class="ui.inputCompact"
                type="number"
                min="0"
                max="1"
                step="0.05"
                :disabled="!enabled"
                :value="opacity.draft.booleanTrue"
                @focus="opacity.onFocus('booleanTrue')"
                @input="
                  opacity.draft.booleanTrue = ($event.target as HTMLInputElement).value;
                  opacity.onDraftInput();
                "
                @blur="opacity.onBlur"
                @keydown="opacity.onKeydown($event)"
              />
            </label>
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.falseLabel }}</div>
              <input
                :aria-label="ruleCommonMessages.falseLabel"
                :class="ui.inputCompact"
                type="number"
                min="0"
                max="1"
                step="0.05"
                :disabled="!enabled"
                :value="opacity.draft.booleanFalse"
                @focus="opacity.onFocus('booleanFalse')"
                @input="
                  opacity.draft.booleanFalse = ($event.target as HTMLInputElement).value;
                  opacity.onDraftInput();
                "
                @blur="opacity.onBlur"
                @keydown="opacity.onKeydown($event)"
              />
            </label>
          </div>

          <div v-else-if="opacity.draft.mode === 'enum'">
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button type="button" size="sm" :disabled="!enabled" @click="opacity.addEnumCase">
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in opacity.draft.enumCases"
                :key="index"
                class="grid grid-cols-[minmax(0,1fr)_4.5rem_2.75rem] items-center gap-2"
              >
                <input
                  :aria-label="`${ruleCommonMessages.caseWhen} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="text"
                  :placeholder="weakeningRulesMessages.opacityWhenPlaceholder"
                  :disabled="!enabled"
                  :value="item.when"
                  @focus="opacity.onFocus(`enum:${index}:when`)"
                  @input="
                    item.when = ($event.target as HTMLInputElement).value;
                    opacity.onDraftInput();
                  "
                  @blur="opacity.onBlur"
                  @keydown="opacity.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="opacity.onFocus(`enum:${index}:value`)"
                  @input="
                    item.value = ($event.target as HTMLInputElement).value;
                    opacity.onDraftInput();
                  "
                  @blur="opacity.onBlur"
                  @keydown="opacity.onKeydown($event)"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="opacity.removeEnumCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="opacity.draft.enumCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>

          <div v-else>
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button
                type="button"
                size="sm"
                :disabled="!enabled"
                @click="opacity.addThresholdCase"
              >
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in opacity.draft.thresholdCases"
                :key="index"
                class="grid grid-cols-2 items-center gap-2"
              >
                <input
                  :aria-label="`${ruleCommonMessages.minPlaceholder} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  :placeholder="ruleCommonMessages.minPlaceholder"
                  :disabled="!enabled"
                  :value="item.min"
                  @focus="opacity.onFocus(`thr:${index}:min`)"
                  @input="
                    item.min = ($event.target as HTMLInputElement).value;
                    opacity.onDraftInput();
                  "
                  @blur="opacity.onBlur"
                  @keydown="opacity.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.maxPlaceholder} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  :placeholder="ruleCommonMessages.maxPlaceholder"
                  :disabled="!enabled"
                  :value="item.max"
                  @focus="opacity.onFocus(`thr:${index}:max`)"
                  @input="
                    item.max = ($event.target as HTMLInputElement).value;
                    opacity.onDraftInput();
                  "
                  @blur="opacity.onBlur"
                  @keydown="opacity.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="opacity.onFocus(`thr:${index}:value`)"
                  @input="
                    item.value = ($event.target as HTMLInputElement).value;
                    opacity.onDraftInput();
                  "
                  @blur="opacity.onBlur"
                  @keydown="opacity.onKeydown($event)"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="opacity.removeThresholdCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="opacity.draft.thresholdCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div :class="ui.card" role="region" :aria-label="weakeningRulesMessages.visible">
        <div :class="ui.rowCard">
          <div :class="ui.fieldLabel">{{ weakeningRulesMessages.visible }}</div>
          <input
            :aria-label="weakeningRulesMessages.visible"
            type="checkbox"
            :disabled="!enabled"
            :checked="Boolean(visible.ruleRef.value)"
            @change="visible.onToggleEnabled"
          />
        </div>

        <div v-if="visible.ruleRef.value" class="mt-2 space-y-2">
          <div class="space-y-1">
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.propertyId }}</div>
            <PropertyCatalogPicker
              :device-id="deviceId"
              :connection-id="nodeDataSourceBinding?.connectionId ?? null"
              :property-id="visible.ruleRef.value?.propertyId ?? ''"
              :name="''"
              :editable="enabled"
              :label="ruleCommonMessages.selectProperty"
              @select="visible.selectProperty"
            />
            <details>
              <summary :class="ui.helperText">
                {{ uiRuntime.messages.deviceBinding.manualBinding }}
              </summary>
              <label class="block">
                <input
                  :aria-label="ruleCommonMessages.propertyId"
                  :class="[
                    ui.input,
                    visible.draft.propertyId.trim().length === 0 ? ui.warningBorder : '',
                  ]"
                  type="text"
                  :placeholder="weakeningRulesMessages.propertyIdPlaceholder"
                  :disabled="!enabled"
                  :value="visible.propertyIdSession.value.value"
                  @input="
                    visible.propertyIdSession.onInput(($event.target as HTMLInputElement).value)
                  "
                  @blur="visible.propertyIdSession.onBlur"
                  @keydown="visible.propertyIdSession.onKeydown($event)"
                />
                <div
                  v-if="visible.draft.propertyId.trim().length === 0"
                  class="mt-1"
                  :class="ui.warningText"
                >
                  {{ ruleCommonMessages.propertyIdEmptyWarning }}
                </div>
              </label>
            </details>
          </div>

          <label class="block">
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.mode }}</div>
            <select
              :aria-label="ruleCommonMessages.mode"
              :class="ui.selectCompact"
              :disabled="!enabled"
              :value="visible.draft.mode"
              @change="visible.setMode"
            >
              <option value="boolean">{{ ruleCommonMessages.modeBoolean }}</option>
              <option value="enum">{{ ruleCommonMessages.modeEnum }}</option>
              <option value="threshold">{{ ruleCommonMessages.modeThreshold }}</option>
            </select>
          </label>

          <div v-if="visible.draft.mode === 'boolean'" class="grid grid-cols-2 gap-2">
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.trueLabel }}</div>
              <select
                :aria-label="ruleCommonMessages.trueLabel"
                :class="ui.selectCompact"
                :disabled="!enabled"
                :value="visible.draft.booleanTrue"
                @focus="visible.onFocus('booleanTrue')"
                @change="
                  visible.draft.booleanTrue = ($event.target as HTMLSelectElement).value as
                    | 'show'
                    | 'hide';
                  visible.onDraftInput();
                  visible.onBlur();
                "
                @blur="visible.onBlur"
                @keydown="visible.onKeydown($event)"
              >
                <option value="show">{{ ruleCommonMessages.show }}</option>
                <option value="hide">{{ ruleCommonMessages.hide }}</option>
              </select>
            </label>
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.falseLabel }}</div>
              <select
                :aria-label="ruleCommonMessages.falseLabel"
                :class="ui.selectCompact"
                :disabled="!enabled"
                :value="visible.draft.booleanFalse"
                @focus="visible.onFocus('booleanFalse')"
                @change="
                  visible.draft.booleanFalse = ($event.target as HTMLSelectElement).value as
                    | 'show'
                    | 'hide';
                  visible.onDraftInput();
                  visible.onBlur();
                "
                @blur="visible.onBlur"
                @keydown="visible.onKeydown($event)"
              >
                <option value="show">{{ ruleCommonMessages.show }}</option>
                <option value="hide">{{ ruleCommonMessages.hide }}</option>
              </select>
            </label>
          </div>

          <div v-else-if="visible.draft.mode === 'enum'">
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button type="button" size="sm" :disabled="!enabled" @click="visible.addEnumCase">
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in visible.draft.enumCases"
                :key="index"
                class="grid grid-cols-[minmax(0,1fr)_4.5rem_2.75rem] items-center gap-2"
              >
                <input
                  :aria-label="`${ruleCommonMessages.caseWhen} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="text"
                  :placeholder="weakeningRulesMessages.visibleWhenPlaceholder"
                  :disabled="!enabled"
                  :value="item.when"
                  @focus="visible.onFocus(`enum:${index}:when`)"
                  @input="
                    item.when = ($event.target as HTMLInputElement).value;
                    visible.onDraftInput();
                  "
                  @blur="visible.onBlur"
                  @keydown="visible.onKeydown($event)"
                />
                <select
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.selectCompactInline"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="visible.onFocus(`enum:${index}:value`)"
                  @change="
                    item.value = ($event.target as HTMLSelectElement).value as 'show' | 'hide';
                    visible.onDraftInput();
                    visible.onBlur();
                  "
                  @blur="visible.onBlur"
                  @keydown="visible.onKeydown($event)"
                >
                  <option value="show">{{ ruleCommonMessages.show }}</option>
                  <option value="hide">{{ ruleCommonMessages.hide }}</option>
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="visible.removeEnumCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="visible.draft.enumCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>

          <div v-else>
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button
                type="button"
                size="sm"
                :disabled="!enabled"
                @click="visible.addThresholdCase"
              >
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in visible.draft.thresholdCases"
                :key="index"
                class="grid grid-cols-2 items-center gap-2"
              >
                <input
                  :aria-label="`${ruleCommonMessages.minPlaceholder} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  :placeholder="ruleCommonMessages.minPlaceholder"
                  :disabled="!enabled"
                  :value="item.min"
                  @focus="visible.onFocus(`thr:${index}:min`)"
                  @input="
                    item.min = ($event.target as HTMLInputElement).value;
                    visible.onDraftInput();
                  "
                  @blur="visible.onBlur"
                  @keydown="visible.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.maxPlaceholder} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  :placeholder="ruleCommonMessages.maxPlaceholder"
                  :disabled="!enabled"
                  :value="item.max"
                  @focus="visible.onFocus(`thr:${index}:max`)"
                  @input="
                    item.max = ($event.target as HTMLInputElement).value;
                    visible.onDraftInput();
                  "
                  @blur="visible.onBlur"
                  @keydown="visible.onKeydown($event)"
                />
                <select
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.selectCompactInline"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="visible.onFocus(`thr:${index}:value`)"
                  @change="
                    item.value = ($event.target as HTMLSelectElement).value as 'show' | 'hide';
                    visible.onDraftInput();
                    visible.onBlur();
                  "
                  @blur="visible.onBlur"
                  @keydown="visible.onKeydown($event)"
                >
                  <option value="show">{{ ruleCommonMessages.show }}</option>
                  <option value="hide">{{ ruleCommonMessages.hide }}</option>
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="visible.removeThresholdCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="visible.draft.thresholdCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
