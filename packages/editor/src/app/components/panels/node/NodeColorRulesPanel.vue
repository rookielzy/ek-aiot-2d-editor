<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";

import { Button } from "../../../../components/ui/button";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance, RuntimeVisualRule } from "../../../../types/schema";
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
type RuleTarget = "fill" | "stroke";
type Rule = Extract<RuntimeVisualRule, { target: RuleTarget }>;

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const colorRulesMessages = computed(() => uiRuntime.messages.colorRules);
const ruleCommonMessages = computed(() => uiRuntime.messages.ruleCommon);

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

function resolveRule(target: RuleTarget): Rule | null {
  const rules = props.node.runtimeStyle?.visualRules ?? [];
  return rules.find((rule): rule is Rule => rule.target === target) ?? null;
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

function buildRuleFromDraft(params: {
  id: string;
  target: RuleTarget;
  propertyId: string;
  mode: RuleMode;
  booleanTrue: string;
  booleanFalse: string;
  enumCases: Array<{ when: string; value: string }>;
  thresholdCases: Array<{ min: string; max: string; value: string }>;
}): Rule {
  const propertyId = params.propertyId;

  if (params.mode === "boolean") {
    return {
      id: params.id,
      propertyId,
      target: params.target,
      mode: "boolean",
      cases: [
        { when: true, value: params.booleanTrue },
        { when: false, value: params.booleanFalse },
      ],
    };
  }

  if (params.mode === "threshold") {
    return {
      id: params.id,
      propertyId,
      target: params.target,
      mode: "threshold",
      cases: params.thresholdCases.map((item) => ({
        when: { min: parseThresholdBound(item.min), max: parseThresholdBound(item.max) },
        value: item.value,
      })),
    };
  }

  return {
    id: params.id,
    propertyId,
    target: params.target,
    mode: "enum",
    cases: params.enumCases.map((item) => ({ when: parseEnumWhen(item.when), value: item.value })),
  };
}

function useRuleDraft(target: RuleTarget) {
  const editingKey = ref<string | null>(null);
  let pendingDynamicCase: {
    readonly identity: RuntimeRuleCaseIdentity;
    readonly mode: "enum" | "threshold";
    readonly field: "when" | "min" | "max" | "value";
    readonly draftIndex: number;
  } | null = null;
  const ruleRef = computed(() => resolveRule(target));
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
    booleanTrue: "#22c55e",
    booleanFalse: "#ef4444",
    enumCases: [] as Array<{ when: string; value: string }>,
    thresholdCases: [] as Array<{ min: string; max: string; value: string }>,
  });

  function syncFromRule(rule: Rule | null): void {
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
      draft.booleanTrue = trueCase?.value ?? "#22c55e";
      draft.booleanFalse = falseCase?.value ?? "#ef4444";
      return;
    }

    if (rule.mode === "enum") {
      draft.enumCases = rule.cases.map((item) => ({
        when: String(item.when),
        value: item.value,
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
      value: item.value,
    }));
  }

  function commit(): void {
    const rule = ruleRef.value;
    if (!rule) return;
    if (!enabled.value) return;

    store.patchNodeVisualRule({
      nodeId: props.node.id,
      rule: buildRuleFromDraft({
        id: rule.id,
        target,
        propertyId: draft.propertyId,
        mode: draft.mode,
        booleanTrue: draft.booleanTrue,
        booleanFalse: draft.booleanFalse,
        enumCases: draft.enumCases,
        thresholdCases: draft.thresholdCases,
      }),
    });

    const nextNode = store.nodes.find((item) => item.id === props.node.id) ?? null;
    if (!nextNode) return;
    const nextRule =
      nextNode.runtimeStyle?.visualRules?.find((item): item is Rule => item.target === target) ??
      null;
    syncFromRule(nextRule);
  }

  function onToggleEnabled(event: Event): void {
    if (!enabled.value) return;
    const checked = (event.target as HTMLInputElement).checked;
    const rule = ruleRef.value;
    if (checked) {
      store.addNodeVisualRule({ nodeId: props.node.id, target });
    } else if (rule) {
      store.removeNodeVisualRule({ nodeId: props.node.id, ruleId: rule.id });
    }
    const nextNode = store.nodes.find((item) => item.id === props.node.id) ?? null;
    const nextRule =
      nextNode?.runtimeStyle?.visualRules?.find((item): item is Rule => item.target === target) ??
      null;
    syncFromRule(nextRule);
  }

  function onFocus(key: string): void {
    editingKey.value = `${target}:${key}`;
    const [kind, rawIndex, field] = key.split(":");
    if ((kind !== "enum" && kind !== "thr") || !field) return;
    const index = Number(rawIndex);
    const identity = ruleRef.value ? createRuntimeRuleCaseIdentity(ruleRef.value, index) : null;
    if (!identity) return;
    pendingDynamicCase = {
      identity,
      mode: kind === "enum" ? "enum" : "threshold",
      field: field as "when" | "min" | "max" | "value",
      draftIndex: index,
    };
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
      ?.runtimeStyle?.visualRules?.find((item): item is Rule => item.id === ruleRef.value?.id);
    if (!freshRule) return;
    const patch: RuntimeRuleCaseFieldPatch | null =
      pending.mode === "enum"
        ? (() => {
            const item = draft.enumCases[pending.draftIndex];
            if (!item) return null;
            return pending.field === "when"
              ? { mode: "enum" as const, field: "when" as const, value: parseEnumWhen(item.when) }
              : { mode: "enum" as const, field: "value" as const, value: item.value };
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
            return { mode: "threshold" as const, field: "value" as const, value: item.value };
          })();
    if (!patch) return;
    const next = patchRuntimeRuleDynamicCase(freshRule, pending.identity, patch);
    if (!next) return;
    store.patchNodeVisualRule({ nodeId: props.node.id, rule: next });
    syncFromRule(
      store.nodes
        .find((item) => item.id === props.node.id)
        ?.runtimeStyle?.visualRules?.find((item): item is Rule => item.id === freshRule.id) ?? null,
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
      (entry): entry is Rule => entry.target === target,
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
        (entry): entry is Rule => entry.target === target,
      ) ?? null,
    );
  }

  function setMode(event: Event): void {
    if ((event.target as HTMLSelectElement).value === ruleRef.value?.mode) return;
    onCancel();
    draft.mode = (event.target as HTMLSelectElement).value as RuleMode;
    pendingDynamicCase = null;
    draft.booleanTrue = "#22c55e";
    draft.booleanFalse = "#ef4444";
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
    draft.enumCases = [...draft.enumCases, { when: "", value: "#22c55e" }];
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
    draft.thresholdCases = [...draft.thresholdCases, { min: "", max: "", value: "#22c55e" }];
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

const fill = useRuleDraft("fill");
const stroke = useRuleDraft("stroke");

const showStroke = computed(() => props.renderType !== "text");
</script>

<template>
  <div :class="['mt-3', ui.card, !enabled ? 'opacity-60' : '']">
    <div
      class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
    >
      <div :class="[ui.sectionTitle, 'shrink-0']">{{ colorRulesMessages.title }}</div>
      <div :class="ui.helperText">{{ ruleCommonMessages.keyHint }}</div>
    </div>

    <div v-if="!deviceBound" class="mt-1" :class="ui.helperText">
      {{ colorRulesMessages.bindDeviceFirst }}
    </div>
    <div v-else-if="!props.editable" class="mt-1" :class="ui.helperText">
      {{ ruleCommonMessages.readonly }}
    </div>

    <div class="mt-2 space-y-2">
      <div :class="ui.card" role="region" :aria-label="colorRulesMessages.fill">
        <div :class="ui.rowCard">
          <div :class="ui.fieldLabel">{{ colorRulesMessages.fill }}</div>
          <input
            :aria-label="colorRulesMessages.fill"
            type="checkbox"
            :disabled="!enabled"
            :checked="Boolean(fill.ruleRef.value)"
            @change="fill.onToggleEnabled"
          />
        </div>

        <div v-if="fill.ruleRef.value" class="mt-2 space-y-2">
          <div class="space-y-1">
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.propertyId }}</div>
            <PropertyCatalogPicker
              :device-id="deviceId"
              :connection-id="nodeDataSourceBinding?.connectionId ?? null"
              :property-id="fill.ruleRef.value?.propertyId ?? ''"
              :name="''"
              :editable="enabled"
              :label="ruleCommonMessages.selectProperty"
              @select="fill.selectProperty"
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
                    fill.draft.propertyId.trim().length === 0 ? ui.warningBorder : '',
                  ]"
                  type="text"
                  :placeholder="colorRulesMessages.propertyIdPlaceholder"
                  :disabled="!enabled"
                  :value="fill.propertyIdSession.value.value"
                  @input="fill.propertyIdSession.onInput(($event.target as HTMLInputElement).value)"
                  @blur="fill.propertyIdSession.onBlur"
                  @keydown="fill.propertyIdSession.onKeydown($event)"
                />
                <div
                  v-if="fill.draft.propertyId.trim().length === 0"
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
              :value="fill.draft.mode"
              @change="fill.setMode"
            >
              <option value="boolean">{{ ruleCommonMessages.modeBoolean }}</option>
              <option value="enum">{{ ruleCommonMessages.modeEnum }}</option>
              <option value="threshold">{{ ruleCommonMessages.modeThreshold }}</option>
            </select>
          </label>

          <div v-if="fill.draft.mode === 'boolean'" class="grid grid-cols-2 gap-2">
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.trueLabel }}</div>
              <input
                :aria-label="ruleCommonMessages.trueLabel"
                :class="ui.inputCompact"
                type="color"
                :disabled="!enabled"
                :value="fill.draft.booleanTrue"
                @focus="fill.onFocus('booleanTrue')"
                @input="
                  fill.draft.booleanTrue = ($event.target as HTMLInputElement).value;
                  fill.onDraftInput();
                "
                @blur="fill.onBlur"
                @keydown="fill.onKeydown($event)"
                @keyup="fill.onKeydown($event)"
                @pointercancel="fill.onCancel"
                @change="fill.onBlur"
              />
            </label>
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.falseLabel }}</div>
              <input
                :aria-label="ruleCommonMessages.falseLabel"
                :class="ui.inputCompact"
                type="color"
                :disabled="!enabled"
                :value="fill.draft.booleanFalse"
                @focus="fill.onFocus('booleanFalse')"
                @input="
                  fill.draft.booleanFalse = ($event.target as HTMLInputElement).value;
                  fill.onDraftInput();
                "
                @blur="fill.onBlur"
                @keydown="fill.onKeydown($event)"
                @keyup="fill.onKeydown($event)"
                @pointercancel="fill.onCancel"
                @change="fill.onBlur"
              />
            </label>
          </div>

          <div v-else-if="fill.draft.mode === 'enum'">
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button type="button" size="sm" :disabled="!enabled" @click="fill.addEnumCase">
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in fill.draft.enumCases"
                :key="index"
                class="grid grid-cols-[minmax(0,1fr)_4.5rem_2.75rem] items-center gap-2"
              >
                <input
                  :aria-label="`${ruleCommonMessages.caseWhen} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="text"
                  :placeholder="colorRulesMessages.fillWhenPlaceholder"
                  :disabled="!enabled"
                  :value="item.when"
                  @focus="fill.onFocus(`enum:${index}:when`)"
                  @input="
                    item.when = ($event.target as HTMLInputElement).value;
                    fill.onDraftInput();
                  "
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="fill.onFocus(`enum:${index}:value`)"
                  @input="
                    item.value = ($event.target as HTMLInputElement).value;
                    fill.onDraftInput();
                  "
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                  @keyup="fill.onKeydown($event)"
                  @pointercancel="fill.onCancel"
                  @change="fill.onBlur"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="fill.removeEnumCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="fill.draft.enumCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>

          <div v-else>
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button type="button" size="sm" :disabled="!enabled" @click="fill.addThresholdCase">
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in fill.draft.thresholdCases"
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
                  @focus="fill.onFocus(`thr:${index}:min`)"
                  @input="
                    item.min = ($event.target as HTMLInputElement).value;
                    fill.onDraftInput();
                  "
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.maxPlaceholder} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  :placeholder="ruleCommonMessages.maxPlaceholder"
                  :disabled="!enabled"
                  :value="item.max"
                  @focus="fill.onFocus(`thr:${index}:max`)"
                  @input="
                    item.max = ($event.target as HTMLInputElement).value;
                    fill.onDraftInput();
                  "
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="fill.onFocus(`thr:${index}:value`)"
                  @input="
                    item.value = ($event.target as HTMLInputElement).value;
                    fill.onDraftInput();
                  "
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                  @keyup="fill.onKeydown($event)"
                  @pointercancel="fill.onCancel"
                  @change="fill.onBlur"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="fill.removeThresholdCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="fill.draft.thresholdCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="showStroke" :class="ui.card" role="region" :aria-label="colorRulesMessages.stroke">
        <div :class="ui.rowCard">
          <div :class="ui.fieldLabel">{{ colorRulesMessages.stroke }}</div>
          <input
            :aria-label="colorRulesMessages.stroke"
            type="checkbox"
            :disabled="!enabled"
            :checked="Boolean(stroke.ruleRef.value)"
            @change="stroke.onToggleEnabled"
          />
        </div>

        <div v-if="stroke.ruleRef.value" class="mt-2 space-y-2">
          <div class="space-y-1">
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.propertyId }}</div>
            <PropertyCatalogPicker
              :device-id="deviceId"
              :connection-id="nodeDataSourceBinding?.connectionId ?? null"
              :property-id="stroke.ruleRef.value?.propertyId ?? ''"
              :name="''"
              :editable="enabled"
              :label="ruleCommonMessages.selectProperty"
              @select="stroke.selectProperty"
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
                    stroke.draft.propertyId.trim().length === 0 ? ui.warningBorder : '',
                  ]"
                  type="text"
                  :placeholder="colorRulesMessages.propertyIdPlaceholder"
                  :disabled="!enabled"
                  :value="stroke.propertyIdSession.value.value"
                  @input="
                    stroke.propertyIdSession.onInput(($event.target as HTMLInputElement).value)
                  "
                  @blur="stroke.propertyIdSession.onBlur"
                  @keydown="stroke.propertyIdSession.onKeydown($event)"
                />
                <div
                  v-if="stroke.draft.propertyId.trim().length === 0"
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
              :value="stroke.draft.mode"
              @change="stroke.setMode"
            >
              <option value="boolean">{{ ruleCommonMessages.modeBoolean }}</option>
              <option value="enum">{{ ruleCommonMessages.modeEnum }}</option>
              <option value="threshold">{{ ruleCommonMessages.modeThreshold }}</option>
            </select>
          </label>

          <div v-if="stroke.draft.mode === 'boolean'" class="grid grid-cols-2 gap-2">
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.trueLabel }}</div>
              <input
                :aria-label="ruleCommonMessages.trueLabel"
                :class="ui.inputCompact"
                type="color"
                :disabled="!enabled"
                :value="stroke.draft.booleanTrue"
                @focus="stroke.onFocus('booleanTrue')"
                @input="
                  stroke.draft.booleanTrue = ($event.target as HTMLInputElement).value;
                  stroke.onDraftInput();
                "
                @blur="stroke.onBlur"
                @keydown="stroke.onKeydown($event)"
                @keyup="stroke.onKeydown($event)"
                @pointercancel="stroke.onCancel"
                @change="stroke.onBlur"
              />
            </label>
            <label class="block">
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.falseLabel }}</div>
              <input
                :aria-label="ruleCommonMessages.falseLabel"
                :class="ui.inputCompact"
                type="color"
                :disabled="!enabled"
                :value="stroke.draft.booleanFalse"
                @focus="stroke.onFocus('booleanFalse')"
                @input="
                  stroke.draft.booleanFalse = ($event.target as HTMLInputElement).value;
                  stroke.onDraftInput();
                "
                @blur="stroke.onBlur"
                @keydown="stroke.onKeydown($event)"
                @keyup="stroke.onKeydown($event)"
                @pointercancel="stroke.onCancel"
                @change="stroke.onBlur"
              />
            </label>
          </div>

          <div v-else-if="stroke.draft.mode === 'enum'">
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button type="button" size="sm" :disabled="!enabled" @click="stroke.addEnumCase">
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in stroke.draft.enumCases"
                :key="index"
                class="grid grid-cols-[minmax(0,1fr)_4.5rem_2.75rem] items-center gap-2"
              >
                <input
                  :aria-label="`${ruleCommonMessages.caseWhen} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="text"
                  :placeholder="colorRulesMessages.strokeWhenPlaceholder"
                  :disabled="!enabled"
                  :value="item.when"
                  @focus="stroke.onFocus(`enum:${index}:when`)"
                  @input="
                    item.when = ($event.target as HTMLInputElement).value;
                    stroke.onDraftInput();
                  "
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="stroke.onFocus(`enum:${index}:value`)"
                  @input="
                    item.value = ($event.target as HTMLInputElement).value;
                    stroke.onDraftInput();
                  "
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                  @keyup="stroke.onKeydown($event)"
                  @pointercancel="stroke.onCancel"
                  @change="stroke.onBlur"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="stroke.removeEnumCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="stroke.draft.enumCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>

          <div v-else>
            <div
              class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
            >
              <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
              <Button type="button" size="sm" :disabled="!enabled" @click="stroke.addThresholdCase">
                {{ ruleCommonMessages.add }}
              </Button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in stroke.draft.thresholdCases"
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
                  @focus="stroke.onFocus(`thr:${index}:min`)"
                  @input="
                    item.min = ($event.target as HTMLInputElement).value;
                    stroke.onDraftInput();
                  "
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.maxPlaceholder} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="number"
                  :placeholder="ruleCommonMessages.maxPlaceholder"
                  :disabled="!enabled"
                  :value="item.max"
                  @focus="stroke.onFocus(`thr:${index}:max`)"
                  @input="
                    item.max = ($event.target as HTMLInputElement).value;
                    stroke.onDraftInput();
                  "
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                />
                <input
                  :aria-label="`${ruleCommonMessages.caseValue} ${index + 1}`"
                  :class="ui.inputCompactInline"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="stroke.onFocus(`thr:${index}:value`)"
                  @input="
                    item.value = ($event.target as HTMLInputElement).value;
                    stroke.onDraftInput();
                  "
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                  @keyup="stroke.onKeydown($event)"
                  @pointercancel="stroke.onCancel"
                  @change="stroke.onBlur"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  :disabled="!enabled"
                  @click="stroke.removeThresholdCase(index)"
                >
                  {{ ruleCommonMessages.removeShort }}
                </Button>
              </div>

              <div v-if="stroke.draft.thresholdCases.length === 0" :class="ui.helperText">
                {{ ruleCommonMessages.emptyCases }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
