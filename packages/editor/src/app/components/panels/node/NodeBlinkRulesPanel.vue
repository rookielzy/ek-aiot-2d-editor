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
type BlinkRule = Extract<RuntimeVisualRule, { target: "blink" }>;

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const blinkRulesMessages = computed(() => uiRuntime.messages.blinkRules);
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

function resolveBlinkRule(): BlinkRule | null {
  const rules = props.node.runtimeStyle?.visualRules ?? [];
  return rules.find((rule): rule is BlinkRule => rule.target === "blink") ?? null;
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

function parseDimFactor(raw: string, fallback: number): number {
  const value = parseFiniteNumber(raw);
  if (value === null) return fallback;
  return clamp01(value);
}

function buildRuleFromDraft(params: {
  id: string;
  propertyId: string;
  mode: RuleMode;
  booleanTrue: string;
  booleanFalse: string;
  enumCases: Array<{ when: string; value: string }>;
  thresholdCases: Array<{ min: string; max: string; value: string }>;
}): BlinkRule {
  const propertyId = params.propertyId;

  if (params.mode === "boolean") {
    return {
      id: params.id,
      propertyId,
      target: "blink",
      mode: "boolean",
      cases: [
        { when: true, value: parseDimFactor(params.booleanTrue, 0.2) },
        { when: false, value: parseDimFactor(params.booleanFalse, 1) },
      ],
    };
  }

  if (params.mode === "threshold") {
    return {
      id: params.id,
      propertyId,
      target: "blink",
      mode: "threshold",
      cases: params.thresholdCases.map((item) => ({
        when: { min: parseThresholdBound(item.min), max: parseThresholdBound(item.max) },
        value: parseDimFactor(item.value, 1),
      })),
    };
  }

  return {
    id: params.id,
    propertyId,
    target: "blink",
    mode: "enum",
    cases: params.enumCases.map((item) => ({
      when: parseEnumWhen(item.when),
      value: parseDimFactor(item.value, 1),
    })),
  };
}

const editingKey = ref<string | null>(null);
let pendingDynamicCase: {
  readonly identity: RuntimeRuleCaseIdentity;
  readonly mode: "enum" | "threshold";
  readonly field: "when" | "min" | "max" | "value";
  readonly draftIndex: number;
} | null = null;
const ruleRef = computed(() => resolveBlinkRule());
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

function syncFromRule(rule: BlinkRule | null): void {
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
    nextNode?.runtimeStyle?.visualRules?.find(
      (item): item is BlinkRule => item.target === "blink",
    ) ?? null;
  syncFromRule(nextRule);
}

function onToggleEnabled(event: Event): void {
  if (!enabled.value) return;
  const checked = (event.target as HTMLInputElement).checked;
  const rule = ruleRef.value;
  if (checked) {
    store.addNodeVisualRule({ nodeId: props.node.id, target: "blink" });
  } else if (rule) {
    store.removeNodeVisualRule({ nodeId: props.node.id, ruleId: rule.id });
  }
  const nextNode = store.nodes.find((item) => item.id === props.node.id) ?? null;
  const nextRule =
    nextNode?.runtimeStyle?.visualRules?.find(
      (item): item is BlinkRule => item.target === "blink",
    ) ?? null;
  syncFromRule(nextRule);
}

function onFocus(key: string): void {
  editingKey.value = `blink:${key}`;
  const [kind, rawIndex, field] = key.split(":");
  if ((kind !== "enum" && kind !== "thr") || !field) return;
  const rule = ruleRef.value;
  const index = Number(rawIndex);
  const identity = rule ? createRuntimeRuleCaseIdentity(rule, index) : null;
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
  if (pending) {
    const freshNode = store.nodes.find((item) => item.id === props.node.id);
    const freshRule = freshNode?.runtimeStyle?.visualRules?.find(
      (item): item is BlinkRule => item.id === ruleRef.value?.id,
    );
    if (!freshRule) return;
    const patch: RuntimeRuleCaseFieldPatch | null =
      pending.mode === "enum"
        ? (() => {
            const draftCase = draft.enumCases[pending.draftIndex];
            if (!draftCase) return null;
            return pending.field === "when"
              ? {
                  mode: "enum" as const,
                  field: "when" as const,
                  value: parseEnumWhen(draftCase.when),
                }
              : {
                  mode: "enum" as const,
                  field: "value" as const,
                  value: parseDimFactor(draftCase.value, 1),
                };
          })()
        : (() => {
            const draftCase = draft.thresholdCases[pending.draftIndex];
            if (!draftCase) return null;
            if (pending.field === "min")
              return {
                mode: "threshold" as const,
                field: "min" as const,
                value: parseThresholdBound(draftCase.min),
              };
            if (pending.field === "max")
              return {
                mode: "threshold" as const,
                field: "max" as const,
                value: parseThresholdBound(draftCase.max),
              };
            return {
              mode: "threshold" as const,
              field: "value" as const,
              value: parseDimFactor(draftCase.value, 1),
            };
          })();
    if (!patch) return;
    const next = patchRuntimeRuleDynamicCase(freshRule, pending.identity, patch);
    if (!next) return;
    store.patchNodeVisualRule({ nodeId: props.node.id, rule: next });
    const nextNode = store.nodes.find((item) => item.id === props.node.id);
    const nextRule = nextNode?.runtimeStyle?.visualRules?.find(
      (item): item is BlinkRule => item.id === freshRule.id,
    );
    syncFromRule(nextRule ?? null);
    return;
  }
  commit();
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
    (entry): entry is BlinkRule => entry.target === "blink",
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
      (entry): entry is BlinkRule => entry.target === "blink",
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
</script>

<template>
  <div :class="['mt-3', ui.card, !enabled ? 'opacity-60' : '']">
    <div
      class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
    >
      <div :class="[ui.sectionTitle, 'shrink-0']">{{ blinkRulesMessages.title }}</div>
      <div :class="ui.helperText">{{ ruleCommonMessages.keyHint }}</div>
    </div>

    <div v-if="!deviceBound" class="mt-1" :class="ui.helperText">
      {{ blinkRulesMessages.bindDeviceFirst }}
    </div>
    <div v-else-if="!props.editable" class="mt-1" :class="ui.helperText">
      {{ ruleCommonMessages.readonly }}
    </div>

    <div role="region" :aria-label="blinkRulesMessages.blink" :class="['mt-2', ui.card]">
      <div :class="ui.rowCard">
        <div :class="ui.fieldLabel">{{ blinkRulesMessages.blink }}</div>
        <input
          :aria-label="blinkRulesMessages.blink"
          type="checkbox"
          :disabled="!enabled"
          :checked="Boolean(ruleRef)"
          @change="onToggleEnabled"
        />
      </div>

      <div v-if="ruleRef" class="mt-2 space-y-2">
        <div class="space-y-1">
          <div :class="ui.fieldLabel">{{ ruleCommonMessages.propertyId }}</div>
          <PropertyCatalogPicker
            :device-id="deviceId"
            :connection-id="nodeDataSourceBinding?.connectionId ?? null"
            :property-id="ruleRef?.propertyId ?? ''"
            :name="''"
            :editable="enabled"
            :label="ruleCommonMessages.selectProperty"
            @select="selectProperty"
          />
          <details>
            <summary :class="ui.helperText">
              {{ uiRuntime.messages.deviceBinding.manualBinding }}
            </summary>
            <label class="block">
              <input
                :aria-label="ruleCommonMessages.propertyId"
                :class="[ui.input, draft.propertyId.trim().length === 0 ? ui.warningBorder : '']"
                type="text"
                :placeholder="blinkRulesMessages.propertyIdPlaceholder"
                :disabled="!enabled"
                :value="propertyIdSession.value.value"
                @input="propertyIdSession.onInput(($event.target as HTMLInputElement).value)"
                @blur="propertyIdSession.onBlur"
                @keydown="propertyIdSession.onKeydown($event)"
              />
              <div v-if="draft.propertyId.trim().length === 0" class="mt-1" :class="ui.warningText">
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
            :value="draft.mode"
            @change="setMode"
          >
            <option value="boolean">{{ ruleCommonMessages.modeBoolean }}</option>
            <option value="enum">{{ ruleCommonMessages.modeEnum }}</option>
            <option value="threshold">{{ ruleCommonMessages.modeThreshold }}</option>
          </select>
        </label>

        <div v-if="draft.mode === 'boolean'" class="grid grid-cols-2 gap-2">
          <label class="block">
            <div :class="ui.fieldLabel">{{ blinkRulesMessages.trueDim }}</div>
            <input
              :aria-label="blinkRulesMessages.trueDim"
              :class="ui.inputCompact"
              type="number"
              min="0"
              max="1"
              step="0.05"
              :disabled="!enabled"
              :value="draft.booleanTrue"
              @focus="onFocus('booleanTrue')"
              @input="
                draft.booleanTrue = ($event.target as HTMLInputElement).value;
                onDraftInput();
              "
              @blur="onBlur"
              @keydown="onKeydown($event)"
            />
          </label>
          <label class="block">
            <div :class="ui.fieldLabel">{{ blinkRulesMessages.falseDim }}</div>
            <input
              :aria-label="blinkRulesMessages.falseDim"
              :class="ui.inputCompact"
              type="number"
              min="0"
              max="1"
              step="0.05"
              :disabled="!enabled"
              :value="draft.booleanFalse"
              @focus="onFocus('booleanFalse')"
              @input="
                draft.booleanFalse = ($event.target as HTMLInputElement).value;
                onDraftInput();
              "
              @blur="onBlur"
              @keydown="onKeydown($event)"
            />
          </label>
        </div>

        <div v-else-if="draft.mode === 'enum'">
          <div
            class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
          >
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
            <Button type="button" size="sm" :disabled="!enabled" @click="addEnumCase">
              {{ ruleCommonMessages.add }}
            </Button>
          </div>

          <div class="mt-2 space-y-2">
            <div
              v-for="(item, index) in draft.enumCases"
              :key="index"
              class="grid grid-cols-[minmax(0,1fr)_4.5rem_2.75rem] items-center gap-2"
            >
              <input
                :aria-label="`${ruleCommonMessages.caseWhen} ${index + 1}`"
                :class="ui.inputCompactInline"
                type="text"
                :placeholder="blinkRulesMessages.whenPlaceholder"
                :disabled="!enabled"
                :value="item.when"
                @focus="onFocus(`enum:${index}:when`)"
                @input="
                  item.when = ($event.target as HTMLInputElement).value;
                  onDraftInput();
                "
                @blur="onBlur"
                @keydown="onKeydown($event)"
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
                @focus="onFocus(`enum:${index}:value`)"
                @input="
                  item.value = ($event.target as HTMLInputElement).value;
                  onDraftInput();
                "
                @blur="onBlur"
                @keydown="onKeydown($event)"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                :disabled="!enabled"
                @click="removeEnumCase(index)"
              >
                {{ ruleCommonMessages.removeShort }}
              </Button>
            </div>

            <div v-if="draft.enumCases.length === 0" :class="ui.helperText">
              {{ ruleCommonMessages.emptyCases }}
            </div>
          </div>
        </div>

        <div v-else>
          <div
            class="ek-binding-heading ek-rule-heading flex flex-wrap items-center justify-between gap-2"
          >
            <div :class="ui.fieldLabel">{{ ruleCommonMessages.cases }}</div>
            <Button type="button" size="sm" :disabled="!enabled" @click="addThresholdCase">
              {{ ruleCommonMessages.add }}
            </Button>
          </div>

          <div class="mt-2 space-y-2">
            <div
              v-for="(item, index) in draft.thresholdCases"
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
                @focus="onFocus(`thr:${index}:min`)"
                @input="
                  item.min = ($event.target as HTMLInputElement).value;
                  onDraftInput();
                "
                @blur="onBlur"
                @keydown="onKeydown($event)"
              />
              <input
                :aria-label="`${ruleCommonMessages.maxPlaceholder} ${index + 1}`"
                :class="ui.inputCompactInline"
                type="number"
                :placeholder="ruleCommonMessages.maxPlaceholder"
                :disabled="!enabled"
                :value="item.max"
                @focus="onFocus(`thr:${index}:max`)"
                @input="
                  item.max = ($event.target as HTMLInputElement).value;
                  onDraftInput();
                "
                @blur="onBlur"
                @keydown="onKeydown($event)"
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
                @focus="onFocus(`thr:${index}:value`)"
                @input="
                  item.value = ($event.target as HTMLInputElement).value;
                  onDraftInput();
                "
                @blur="onBlur"
                @keydown="onKeydown($event)"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                :disabled="!enabled"
                @click="removeThresholdCase(index)"
              >
                {{ ruleCommonMessages.removeShort }}
              </Button>
            </div>

            <div v-if="draft.thresholdCases.length === 0" :class="ui.helperText">
              {{ ruleCommonMessages.emptyCases }}
            </div>
          </div>
        </div>

        <div :class="ui.helperText">{{ blinkRulesMessages.valueHelper }}</div>
      </div>
    </div>
  </div>
</template>
