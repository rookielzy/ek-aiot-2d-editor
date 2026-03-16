<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance, RuntimeVisualRule } from "../../../../types/schema";
import { parseFiniteNumber } from "../../../../utils/numberInput";

type RuleMode = RuntimeVisualRule["mode"];
type RuleTarget = "fill" | "stroke";
type Rule = Extract<RuntimeVisualRule, { target: RuleTarget }>;

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const store = useEditorScopedStore();

const deviceBound = computed(() => Boolean(props.node.businessData.deviceInfo.isBound));
const enabled = computed(() => props.editable && deviceBound.value);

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
  const ruleRef = computed(() => resolveRule(target));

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
  }

  function onBlur(): void {
    editingKey.value = null;
    if (!enabled.value) {
      syncFromRule(ruleRef.value);
      return;
    }
    commit();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const el = event.target;
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.blur();
      return;
    }

    if (event.key === "Escape") {
      if (event.cancelable) event.preventDefault();
      syncFromRule(ruleRef.value);
    }
  }

  function setMode(event: Event): void {
    draft.mode = (event.target as HTMLSelectElement).value as RuleMode;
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
    draft,
    onToggleEnabled,
    onFocus,
    onBlur,
    onKeydown,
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
  <div class="mt-3 rounded border p-2" :class="!enabled ? 'opacity-60' : ''">
    <div class="flex items-center justify-between">
      <div class="text-slate-600">颜色映射（display）</div>
      <div class="text-[11px] text-slate-500">key: deviceId:propertyId</div>
    </div>

    <div v-if="!deviceBound" class="mt-1 text-[11px] text-slate-500">
      请先绑定设备后再配置颜色规则
    </div>
    <div v-else-if="!props.editable" class="mt-1 text-[11px] text-slate-500">
      当前模式只读，不能修改规则
    </div>

    <div class="mt-2 space-y-2">
      <div class="rounded border p-2">
        <div class="flex items-center justify-between">
          <div class="text-slate-600">填充（fill）</div>
          <input
            type="checkbox"
            :disabled="!enabled"
            :checked="Boolean(fill.ruleRef.value)"
            @change="fill.onToggleEnabled"
          />
        </div>

        <div v-if="fill.ruleRef.value" class="mt-2 space-y-2">
          <label class="block">
            <div class="text-slate-600">propertyId</div>
            <input
              class="mt-1 w-full rounded border px-2 py-1"
              :class="fill.draft.propertyId.trim().length === 0 ? 'border-amber-400' : ''"
              type="text"
              placeholder="如 run_state"
              :disabled="!enabled"
              :value="fill.draft.propertyId"
              @focus="fill.onFocus('propertyId')"
              @input="fill.draft.propertyId = ($event.target as HTMLInputElement).value"
              @blur="fill.onBlur"
              @keydown="fill.onKeydown($event)"
            />
            <div
              v-if="fill.draft.propertyId.trim().length === 0"
              class="mt-1 text-[11px] text-amber-700"
            >
              propertyId 为空则不会命中 bindingValues
            </div>
          </label>

          <label class="block">
            <div class="text-slate-600">mode</div>
            <select
              class="mt-1 h-8 w-full rounded border px-2"
              :disabled="!enabled"
              :value="fill.draft.mode"
              @change="fill.setMode"
            >
              <option value="boolean">boolean</option>
              <option value="enum">enum</option>
              <option value="threshold">threshold</option>
            </select>
          </label>

          <div v-if="fill.draft.mode === 'boolean'" class="grid grid-cols-2 gap-2">
            <label class="block">
              <div class="text-slate-600">true</div>
              <input
                class="mt-1 h-8 w-full rounded border px-2 py-1"
                type="color"
                :disabled="!enabled"
                :value="fill.draft.booleanTrue"
                @focus="fill.onFocus('booleanTrue')"
                @input="fill.draft.booleanTrue = ($event.target as HTMLInputElement).value"
                @blur="fill.onBlur"
              />
            </label>
            <label class="block">
              <div class="text-slate-600">false</div>
              <input
                class="mt-1 h-8 w-full rounded border px-2 py-1"
                type="color"
                :disabled="!enabled"
                :value="fill.draft.booleanFalse"
                @focus="fill.onFocus('booleanFalse')"
                @input="fill.draft.booleanFalse = ($event.target as HTMLInputElement).value"
                @blur="fill.onBlur"
              />
            </label>
          </div>

          <div v-else-if="fill.draft.mode === 'enum'">
            <div class="flex items-center justify-between">
              <div class="text-slate-600">cases</div>
              <button
                type="button"
                class="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white disabled:bg-slate-300"
                :disabled="!enabled"
                @click="fill.addEnumCase"
              >
                新增
              </button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in fill.draft.enumCases"
                :key="index"
                class="grid grid-cols-[1fr_72px_40px] items-center gap-2"
              >
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="text"
                  placeholder="when（如 1 / true / running）"
                  :disabled="!enabled"
                  :value="item.when"
                  @focus="fill.onFocus(`enum:${index}:when`)"
                  @input="item.when = ($event.target as HTMLInputElement).value"
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                />
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="fill.onFocus(`enum:${index}:value`)"
                  @input="item.value = ($event.target as HTMLInputElement).value"
                  @blur="fill.onBlur"
                />
                <button
                  type="button"
                  class="rounded border px-2 py-1 text-[11px] text-slate-700 disabled:opacity-60"
                  :disabled="!enabled"
                  @click="fill.removeEnumCase(index)"
                >
                  删
                </button>
              </div>

              <div v-if="fill.draft.enumCases.length === 0" class="text-[11px] text-slate-500">
                暂无 cases
              </div>
            </div>
          </div>

          <div v-else>
            <div class="flex items-center justify-between">
              <div class="text-slate-600">cases</div>
              <button
                type="button"
                class="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white disabled:bg-slate-300"
                :disabled="!enabled"
                @click="fill.addThresholdCase"
              >
                新增
              </button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in fill.draft.thresholdCases"
                :key="index"
                class="grid grid-cols-[1fr_1fr_72px_40px] items-center gap-2"
              >
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="number"
                  placeholder="min"
                  :disabled="!enabled"
                  :value="item.min"
                  @focus="fill.onFocus(`thr:${index}:min`)"
                  @input="item.min = ($event.target as HTMLInputElement).value"
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                />
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="number"
                  placeholder="max"
                  :disabled="!enabled"
                  :value="item.max"
                  @focus="fill.onFocus(`thr:${index}:max`)"
                  @input="item.max = ($event.target as HTMLInputElement).value"
                  @blur="fill.onBlur"
                  @keydown="fill.onKeydown($event)"
                />
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="fill.onFocus(`thr:${index}:value`)"
                  @input="item.value = ($event.target as HTMLInputElement).value"
                  @blur="fill.onBlur"
                />
                <button
                  type="button"
                  class="rounded border px-2 py-1 text-[11px] text-slate-700 disabled:opacity-60"
                  :disabled="!enabled"
                  @click="fill.removeThresholdCase(index)"
                >
                  删
                </button>
              </div>

              <div v-if="fill.draft.thresholdCases.length === 0" class="text-[11px] text-slate-500">
                暂无 cases
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="showStroke" class="rounded border p-2">
        <div class="flex items-center justify-between">
          <div class="text-slate-600">描边（stroke）</div>
          <input
            type="checkbox"
            :disabled="!enabled"
            :checked="Boolean(stroke.ruleRef.value)"
            @change="stroke.onToggleEnabled"
          />
        </div>

        <div v-if="stroke.ruleRef.value" class="mt-2 space-y-2">
          <label class="block">
            <div class="text-slate-600">propertyId</div>
            <input
              class="mt-1 w-full rounded border px-2 py-1"
              :class="stroke.draft.propertyId.trim().length === 0 ? 'border-amber-400' : ''"
              type="text"
              placeholder="如 alarm_level"
              :disabled="!enabled"
              :value="stroke.draft.propertyId"
              @focus="stroke.onFocus('propertyId')"
              @input="stroke.draft.propertyId = ($event.target as HTMLInputElement).value"
              @blur="stroke.onBlur"
              @keydown="stroke.onKeydown($event)"
            />
            <div
              v-if="stroke.draft.propertyId.trim().length === 0"
              class="mt-1 text-[11px] text-amber-700"
            >
              propertyId 为空则不会命中 bindingValues
            </div>
          </label>

          <label class="block">
            <div class="text-slate-600">mode</div>
            <select
              class="mt-1 h-8 w-full rounded border px-2"
              :disabled="!enabled"
              :value="stroke.draft.mode"
              @change="stroke.setMode"
            >
              <option value="boolean">boolean</option>
              <option value="enum">enum</option>
              <option value="threshold">threshold</option>
            </select>
          </label>

          <div v-if="stroke.draft.mode === 'boolean'" class="grid grid-cols-2 gap-2">
            <label class="block">
              <div class="text-slate-600">true</div>
              <input
                class="mt-1 h-8 w-full rounded border px-2 py-1"
                type="color"
                :disabled="!enabled"
                :value="stroke.draft.booleanTrue"
                @focus="stroke.onFocus('booleanTrue')"
                @input="stroke.draft.booleanTrue = ($event.target as HTMLInputElement).value"
                @blur="stroke.onBlur"
              />
            </label>
            <label class="block">
              <div class="text-slate-600">false</div>
              <input
                class="mt-1 h-8 w-full rounded border px-2 py-1"
                type="color"
                :disabled="!enabled"
                :value="stroke.draft.booleanFalse"
                @focus="stroke.onFocus('booleanFalse')"
                @input="stroke.draft.booleanFalse = ($event.target as HTMLInputElement).value"
                @blur="stroke.onBlur"
              />
            </label>
          </div>

          <div v-else-if="stroke.draft.mode === 'enum'">
            <div class="flex items-center justify-between">
              <div class="text-slate-600">cases</div>
              <button
                type="button"
                class="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white disabled:bg-slate-300"
                :disabled="!enabled"
                @click="stroke.addEnumCase"
              >
                新增
              </button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in stroke.draft.enumCases"
                :key="index"
                class="grid grid-cols-[1fr_72px_40px] items-center gap-2"
              >
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="text"
                  placeholder="when（如 2 / false / warning）"
                  :disabled="!enabled"
                  :value="item.when"
                  @focus="stroke.onFocus(`enum:${index}:when`)"
                  @input="item.when = ($event.target as HTMLInputElement).value"
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                />
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="stroke.onFocus(`enum:${index}:value`)"
                  @input="item.value = ($event.target as HTMLInputElement).value"
                  @blur="stroke.onBlur"
                />
                <button
                  type="button"
                  class="rounded border px-2 py-1 text-[11px] text-slate-700 disabled:opacity-60"
                  :disabled="!enabled"
                  @click="stroke.removeEnumCase(index)"
                >
                  删
                </button>
              </div>

              <div v-if="stroke.draft.enumCases.length === 0" class="text-[11px] text-slate-500">
                暂无 cases
              </div>
            </div>
          </div>

          <div v-else>
            <div class="flex items-center justify-between">
              <div class="text-slate-600">cases</div>
              <button
                type="button"
                class="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white disabled:bg-slate-300"
                :disabled="!enabled"
                @click="stroke.addThresholdCase"
              >
                新增
              </button>
            </div>

            <div class="mt-2 space-y-2">
              <div
                v-for="(item, index) in stroke.draft.thresholdCases"
                :key="index"
                class="grid grid-cols-[1fr_1fr_72px_40px] items-center gap-2"
              >
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="number"
                  placeholder="min"
                  :disabled="!enabled"
                  :value="item.min"
                  @focus="stroke.onFocus(`thr:${index}:min`)"
                  @input="item.min = ($event.target as HTMLInputElement).value"
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                />
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="number"
                  placeholder="max"
                  :disabled="!enabled"
                  :value="item.max"
                  @focus="stroke.onFocus(`thr:${index}:max`)"
                  @input="item.max = ($event.target as HTMLInputElement).value"
                  @blur="stroke.onBlur"
                  @keydown="stroke.onKeydown($event)"
                />
                <input
                  class="h-8 w-full rounded border px-2 py-1"
                  type="color"
                  :disabled="!enabled"
                  :value="item.value"
                  @focus="stroke.onFocus(`thr:${index}:value`)"
                  @input="item.value = ($event.target as HTMLInputElement).value"
                  @blur="stroke.onBlur"
                />
                <button
                  type="button"
                  class="rounded border px-2 py-1 text-[11px] text-slate-700 disabled:opacity-60"
                  :disabled="!enabled"
                  @click="stroke.removeThresholdCase(index)"
                >
                  删
                </button>
              </div>

              <div
                v-if="stroke.draft.thresholdCases.length === 0"
                class="text-[11px] text-slate-500"
              >
                暂无 cases
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
