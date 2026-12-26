<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { AlertCircle } from "@lucide/vue";
import {
  decodeFill,
  fillDraft,
  fillKinds,
  getNodeDeviceBinding,
  liquidEditor,
  numericPolicy,
  updatePolicy,
  type NodeInstance,
  type PipeDataFieldBinding,
  type PolicyRow,
  type RangeFill,
} from "@ek-aiot/2d-editor-core";

import { ColorSwatchInput } from "../../../../../components/ui/color-swatch-input";
import { Input } from "../../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../../components/ui/select";
import { Separator } from "../../../../../components/ui/separator";
import { Slider } from "../../../../../components/ui/slider";
import { Switch } from "../../../../../components/ui/switch";
import { useEditorScopedStore } from "../../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import DataFieldPicker from "../../node/DataFieldPicker.vue";
import PolicyFields from "../../node/PolicyFields.vue";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "../motionUiHelpers";

const props = defineProps<{
  node: NodeInstance;
  detail: MotionRuleDetailMeta;
  editable: boolean;
  showUnboundGuidance: boolean;
  previewing: boolean;
  previewRate: MotionPreviewRate;
  sampleText: string;
  focusField?: string;
}>();

const emit = defineEmits<{
  back: [];
  toggle: [enabled: boolean];
  delete: [];
  bindDevice: [];
  togglePreview: [];
  "update:previewRate": [rate: MotionPreviewRate];
  "update:sampleText": [value: string];
  focusFieldHandled: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);
const mp = computed(() => runtime.messages.motionPanel);

const saved = computed(() => props.node.motion?.rangeFill);
const draft = reactive(fillDraft(props.node.type, saved.value));
let lastCommittedKey = JSON.stringify(saved.value ?? null);

watch(saved, (next) => {
  const key = JSON.stringify(next ?? null);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  Object.assign(draft, fillDraft(props.node.type, next));
});

const availableKinds = computed(() => fillKinds(props.node.type));
const isLiquid = computed(() => draft.kind === "level" || draft.kind === "volume");
const isMeter = computed(() => draft.kind === "meter");
const masks = computed(() => liquidEditor(draft.parts, labels.value));
const policyRows = computed(() => numericPolicy(draft.policies, labels.value).rows);

const missingPoint = computed(
  () =>
    Boolean(draft.pointId) &&
    !props.node.businessData.dataBindings.some((binding) => binding.id === draft.pointId),
);
const hasDeviceSource = computed(
  () =>
    Boolean(draft.device) ||
    Boolean(getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)),
);
const ready = computed(
  () => hasDeviceSource.value && Boolean(draft.propertyId.trim()) && !missingPoint.value,
);

const decodedRule = computed(() => decodeFill(props.node.type, draft));

function commitDraft(): void {
  if (!props.editable || missingPoint.value) return;
  const candidate = decodeFill(props.node.type, draft);
  if (!candidate) return;
  const trimmedProp = draft.propertyId.trim();
  const wasPending = saved.value && !saved.value.enabled && !saved.value.propertyId.trim();
  const nextEnabled = ready.value ? (wasPending ? true : (saved.value?.enabled ?? true)) : false;
  const nextRule: RangeFill = {
    ...candidate,
    propertyId: trimmedProp,
    enabled: nextEnabled,
  };
  const key = JSON.stringify(nextRule);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  store.setRangeFill(props.node.id, nextRule);
}

function setFieldDraftOnly<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]): void {
  if (!props.editable) return;
  draft[key] = value;
}

function setField<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]): void {
  if (!props.editable) return;
  draft[key] = value;
  commitDraft();
}

function handlePolicyChange(entry: PolicyRow, choice: string, text?: string): void {
  if (!props.editable) return;
  draft.policies = updatePolicy(draft.policies, entry, choice, text);
  commitDraft();
}

function handleIndependentSourceChange(binding: PipeDataFieldBinding | null): void {
  if (!props.editable) return;
  draft.device = binding
    ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
    : undefined;
  draft.propertyId = binding?.propertyId ?? "";
  commitDraft();
}

const amplitudeNum = computed(() => {
  const n = Number(draft.amplitude);
  return Number.isFinite(n) ? Math.min(20, Math.max(0, n)) : 3;
});
const waveSpeedNum = computed(() => {
  const n = Number(draft.speed);
  return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : 1;
});
</script>

<template>
  <MotionRuleDetailLayout
    :detail="props.detail"
    :editable="props.editable"
    :show-unbound-guidance="props.showUnboundGuidance"
    :can-use-independent-source="true"
    :previewing="props.previewing"
    :preview-rate="props.previewRate"
    :show-sample-input="true"
    :sample-text="props.sampleText"
    :focus-field="props.focusField"
    @back="emit('back')"
    @toggle="emit('toggle', $event)"
    @delete="emit('delete')"
    @bind-device="emit('bindDevice')"
    @toggle-preview="emit('togglePreview')"
    @update:preview-rate="emit('update:previewRate', $event)"
    @update:sample-text="emit('update:sampleText', $event)"
    @focus-field-handled="emit('focusFieldHandled')"
  >
    <!-- 1. Kind, Field & Range -->
    <section class="ek-motion-section" data-testid="range-fill-core-section">
      <div class="ek-motion-field">
        <label class="ek-motion-field-label" for="ek-fill-kind">
          {{
            props.node.type === "air_receiver_tank"
              ? labels.pressure
              : isMeter
                ? labels.meter
                : labels.rangeFill
          }}
        </label>
        <Select
          :model-value="draft.kind"
          :disabled="!props.editable || availableKinds.length <= 1"
          @update:model-value="setField('kind', String($event) as RangeFill['kind'])"
        >
          <SelectTrigger
            id="ek-fill-kind"
            size="sm"
            name="fillKind"
            data-testid="fill-kind-select"
            :aria-label="labels.rangeFill"
          >
            <SelectValue>{{ labels[draft.kind] }}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="kind in availableKinds" :key="kind" :value="kind">
              {{ labels[kind] }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div class="ek-motion-grid-2">
        <div v-if="!draft.device" class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-fill-prop">
            {{ labels.parameterField }}
          </label>
          <Input
            id="ek-fill-prop"
            size="sm"
            name="fill-propertyId"
            data-testid="fill-property-input"
            :disabled="!props.editable"
            :invalid="!draft.propertyId.trim()"
            :model-value="draft.propertyId"
            @update:model-value="setField('propertyId', $event)"
          />
        </div>
        <div class="ek-motion-field" :class="draft.device ? 'col-span-2' : ''">
          <label class="ek-motion-field-label" for="ek-fill-unit">
            {{ labels.fillUnit }}
          </label>
          <Input
            id="ek-fill-unit"
            size="sm"
            name="fill-unit"
            data-testid="fill-unit-input"
            :disabled="!props.editable"
            :model-value="draft.unit"
            @update:model-value="setField('unit', $event)"
          />
        </div>
      </div>

      <div class="ek-motion-grid-2">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-fill-min">{{ labels.fillMin }}</label>
          <Input
            id="ek-fill-min"
            size="sm"
            type="number"
            step="any"
            tabular-nums
            name="fill-min"
            data-testid="fill-min-input"
            :disabled="!props.editable"
            :invalid="!decodedRule && Number(draft.min) >= Number(draft.max)"
            :model-value="draft.min"
            @update:model-value="setField('min', $event)"
          />
        </div>
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-fill-max">{{ labels.fillMax }}</label>
          <Input
            id="ek-fill-max"
            size="sm"
            type="number"
            step="any"
            tabular-nums
            name="fill-max"
            data-testid="fill-max-input"
            :disabled="!props.editable"
            :invalid="!decodedRule && Number(draft.min) >= Number(draft.max)"
            :model-value="draft.max"
            @update:model-value="setField('max', $event)"
          />
        </div>
      </div>
    </section>

    <!-- 2A. Liquid / Volume Wave & Mask Parts -->
    <template v-if="isLiquid">
      <section class="ek-motion-section" data-testid="range-fill-liquid-section">
        <div class="ek-motion-row-toggle">
          <span class="ek-motion-row-toggle-label">{{ labels.flowReverse }}</span>
          <Switch
            size="sm"
            :model-value="draft.reverse"
            :disabled="!props.editable"
            :aria-label="labels.flowReverse"
            data-testid="fill-reverse-switch"
            @update:model-value="setField('reverse', $event)"
          />
        </div>

        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.waveHeight }}</span>
            <span class="tabular-nums">{{ draft.amplitude }} px</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[amplitudeNum]"
              :min="0"
              :max="20"
              :step="0.5"
              :disabled="!props.editable"
              :aria-label="labels.waveHeight"
              data-testid="fill-amplitude-slider"
              @update:model-value="
                if ($event?.length) setFieldDraftOnly('amplitude', String($event[0]!));
              "
              @value-commit="if ($event?.length) setField('amplitude', String($event[0]!));"
            />
            <Input
              size="sm"
              type="number"
              min="0"
              max="20"
              step="any"
              tabular-nums
              class="w-16"
              name="fill-amplitude"
              :disabled="!props.editable"
              :model-value="draft.amplitude"
              @update:model-value="setField('amplitude', $event)"
            />
          </div>
        </div>

        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.waveSpeed }}</span>
            <span class="tabular-nums">{{ draft.speed }}</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[waveSpeedNum]"
              :min="0"
              :max="5"
              :step="0.1"
              :disabled="!props.editable"
              :aria-label="labels.waveSpeed"
              data-testid="fill-speed-slider"
              @update:model-value="
                if ($event?.length) setFieldDraftOnly('speed', String($event[0]!));
              "
              @value-commit="if ($event?.length) setField('speed', String($event[0]!));"
            />
            <Input
              size="sm"
              type="number"
              min="0"
              max="5"
              step="any"
              tabular-nums
              class="w-16"
              name="fill-speed"
              :disabled="!props.editable"
              :model-value="draft.speed"
              @update:model-value="setField('speed', $event)"
            />
          </div>
        </div>
      </section>

      <section class="ek-motion-section" data-testid="range-fill-liquid-masks">
        <div class="ek-motion-section-title">{{ mp.fillLiquidMasks }}</div>
        <div
          v-for="row in masks.rows"
          :key="row.id"
          class="flex flex-col gap-1.5 rounded-md border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-2"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium">{{ masks.names[row.id] }}</span>
            <div class="flex items-center gap-1.5">
              <span class="text-[11px] text-[var(--ek-text-muted)]">{{ masks.hide }}</span>
              <Switch
                size="sm"
                :model-value="Boolean(row.hidden)"
                :disabled="!props.editable"
                :name="'hide-' + row.id"
                :data-testid="'fill-hide-' + row.id"
                :aria-label="`${masks.hide} · ${masks.names[row.id]}`"
                @update:model-value="setField('parts', row.toggle())"
              />
            </div>
          </div>

          <div class="ek-motion-field">
            <Select
              :model-value="row.kind"
              :disabled="!props.editable"
              @update:model-value="setField('parts', row.select(String($event)))"
            >
              <SelectTrigger
                size="sm"
                :name="'clip-' + row.id"
                :data-testid="'fill-clip-' + row.id"
                :aria-label="masks.names[row.id]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="(name, key) in masks.kinds" :key="key" :value="key">
                  {{ name }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div v-if="row.hint" class="ek-motion-field">
            <label class="ek-motion-field-label" :for="'ek-clipdata-' + row.id">
              {{ row.hint }}
            </label>
            <Select
              v-if="row.kind === 'part'"
              :model-value="row.data"
              :disabled="!props.editable"
              @update:model-value="setField('parts', row.change(String($event)))"
            >
              <SelectTrigger
                :id="'ek-clipdata-' + row.id"
                size="sm"
                :name="'clipData-' + row.id"
                :data-testid="'fill-clipdata-' + row.id"
                :aria-label="row.hint"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="(name, key) in masks.names"
                  :key="key"
                  :value="key"
                  :disabled="key === row.id"
                >
                  {{ name }}
                </SelectItem>
              </SelectContent>
            </Select>
            <Input
              v-else
              :id="'ek-clipdata-' + row.id"
              size="sm"
              tabular-nums
              :name="'clipData-' + row.id"
              :data-testid="'fill-clipdata-' + row.id"
              :disabled="!props.editable"
              :model-value="row.data"
              @update:model-value="setField('parts', row.change($event))"
            />
          </div>
        </div>
        <div v-if="masks.error" class="ek-motion-inline-alert" role="alert">
          <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{{ masks.error }}</span>
        </div>
      </section>
    </template>

    <!-- 2B. Meter Dial & Measurement Point Roll Text -->
    <template v-if="isMeter">
      <section class="ek-motion-section" data-testid="range-fill-meter-section">
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-meter-start">{{
              labels.meterStart
            }}</label>
            <Input
              id="ek-meter-start"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              name="fill-startAngle"
              data-testid="fill-start-angle"
              :disabled="!props.editable"
              :model-value="draft.startAngle"
              @update:model-value="setField('startAngle', $event)"
            >
              <template #suffix>°</template>
            </Input>
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-meter-end">{{ labels.meterEnd }}</label>
            <Input
              id="ek-meter-end"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              name="fill-endAngle"
              data-testid="fill-end-angle"
              :disabled="!props.editable"
              :invalid="Number(draft.startAngle) === Number(draft.endAngle)"
              :model-value="draft.endAngle"
              @update:model-value="setField('endAngle', $event)"
            >
              <template #suffix>°</template>
            </Input>
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-meter-prec">{{
              labels.meterPrecision
            }}</label>
            <Input
              id="ek-meter-prec"
              size="sm"
              type="number"
              min="0"
              max="6"
              step="1"
              tabular-nums
              name="fill-precision"
              :disabled="!props.editable"
              :model-value="draft.precision"
              @update:model-value="setField('precision', $event)"
            />
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-meter-dur">{{
              labels.meterDuration
            }}</label>
            <Input
              id="ek-meter-dur"
              size="sm"
              type="number"
              min="0"
              max="10000"
              step="any"
              tabular-nums
              name="fill-durationMs"
              :disabled="!props.editable"
              :model-value="draft.durationMs"
              @update:model-value="setField('durationMs', $event)"
            >
              <template #suffix>ms</template>
            </Input>
          </div>
        </div>
      </section>

      <section class="ek-motion-section" data-testid="range-fill-meter-point-section">
        <div class="ek-motion-section-title">{{ mp.fillMeterTextSection }}</div>
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-meter-point">{{ labels.meterPoint }}</label>
          <Select
            :model-value="encodeSelectValue(draft.pointId)"
            :disabled="!props.editable"
            @update:model-value="setField('pointId', decodeSelectValue($event))"
          >
            <SelectTrigger
              id="ek-meter-point"
              size="sm"
              name="meterPoint"
              data-testid="fill-meter-point"
              :aria-label="labels.meterPoint"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="EMPTY_SELECT_VALUE">{{ labels.meterNone }}</SelectItem>
              <SelectItem v-if="missingPoint" :value="draft.pointId">
                {{ draft.pointId }}
              </SelectItem>
              <SelectItem
                v-for="point in props.node.businessData.dataBindings"
                :key="point.id"
                :value="point.id"
              >
                {{ point.propertyName }} ({{ point.propertyId }})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div v-if="missingPoint" class="ek-motion-inline-alert" role="alert">
          <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{{ labels.meterMissing }} · {{ draft.pointId }}</span>
        </div>
        <p :class="ui.helperText">{{ labels.meterHint }}</p>

        <template v-if="draft.pointId && !missingPoint">
          <div class="ek-motion-grid-2">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-meter-prefix">{{
                labels.meterPrefix
              }}</label>
              <Input
                id="ek-meter-prefix"
                size="sm"
                name="pointPrefix"
                :disabled="!props.editable"
                :model-value="draft.pointPrefix"
                @update:model-value="setField('pointPrefix', $event)"
              />
            </div>
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-meter-size">{{
                labels.meterSize
              }}</label>
              <Input
                id="ek-meter-size"
                size="sm"
                type="number"
                min="8"
                max="128"
                tabular-nums
                name="pointSize"
                :disabled="!props.editable"
                :model-value="draft.pointSize"
                @update:model-value="setField('pointSize', $event)"
              >
                <template #suffix>px</template>
              </Input>
            </div>
          </div>

          <div class="ek-motion-color-row">
            <div class="ek-motion-color-row-head">
              <span class="ek-motion-row-toggle-label">{{ labels.meterColor }}</span>
              <Switch
                size="sm"
                :model-value="Boolean(draft.pointColor)"
                :disabled="!props.editable"
                :aria-label="labels.meterColor"
                data-testid="fill-meter-color-toggle"
                @update:model-value="setField('pointColor', $event ? '#0f172a' : '')"
              />
            </div>
            <ColorSwatchInput
              v-if="draft.pointColor"
              size="sm"
              :model-value="draft.pointColor"
              :disabled="!props.editable"
              :aria-label="labels.meterColor"
              data-testid="fill-meter-color"
              @update:model-value="setField('pointColor', $event)"
            />
          </div>

          <div class="ek-motion-row-toggle">
            <span class="ek-motion-row-toggle-label">{{ labels.meterBold }}</span>
            <Switch
              size="sm"
              :model-value="draft.bold"
              :disabled="!props.editable"
              :aria-label="labels.meterBold"
              data-testid="fill-meter-bold"
              @update:model-value="setField('bold', $event)"
            />
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-meter-roll">{{ labels.meterRoll }}</label>
            <Input
              id="ek-meter-roll"
              size="sm"
              type="number"
              min="0"
              max="10000"
              tabular-nums
              name="meterRoll"
              :disabled="!props.editable"
              :model-value="draft.rollMs"
              @update:model-value="setField('rollMs', $event)"
            >
              <template #suffix>ms</template>
            </Input>
          </div>
        </template>
      </section>
    </template>

    <!-- Validation Feedback -->
    <div v-if="!missingPoint && !decodedRule" class="ek-motion-inline-alert" role="alert">
      <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{{ labels.invalidNumber }}</span>
    </div>
    <p v-else-if="!missingPoint && !ready" :class="ui.helperText">
      {{ labels.fillPending }}
    </p>

    <!-- Advanced Settings Collapsible Slot -->
    <template #advanced>
      <template v-if="isMeter">
        <div class="ek-motion-section-title">{{ mp.pivotSectionTitle }}</div>
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-meter-px">{{ labels.pivotX }}</label>
            <Input
              id="ek-meter-px"
              size="sm"
              type="number"
              min="1"
              max="99"
              step="any"
              tabular-nums
              name="fill-pivotX"
              :disabled="!props.editable"
              :model-value="draft.pivotX"
              @update:model-value="setField('pivotX', $event)"
            >
              <template #suffix>%</template>
            </Input>
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-meter-py">{{ labels.pivotY }}</label>
            <Input
              id="ek-meter-py"
              size="sm"
              type="number"
              min="1"
              max="99"
              step="any"
              tabular-nums
              name="fill-pivotY"
              :disabled="!props.editable"
              :model-value="draft.pivotY"
              @update:model-value="setField('pivotY', $event)"
            >
              <template #suffix>%</template>
            </Input>
          </div>
        </div>
        <Separator />
      </template>

      <PolicyFields
        v-if="policyRows.length"
        prefix="fill"
        :rows="policyRows"
        :editable="props.editable"
        :labels="labels"
        :change="handlePolicyChange"
      />
      <Separator v-if="policyRows.length" />
      <div class="flex flex-col gap-1.5" data-testid="independent-source-section">
        <div class="ek-motion-section-title">{{ labels.independentParameter }}</div>
        <p :class="ui.helperText">{{ mp.independentSourceHint }}</p>
        <DataFieldPicker
          :key="JSON.stringify(['fill', draft.device, draft.propertyId])"
          motion-slot="parameter"
          :editable="props.editable"
          :binding="draft.device ? { ...draft.device, propertyId: draft.propertyId } : undefined"
          @change="handleIndependentSourceChange"
        />
      </div>
    </template>
  </MotionRuleDetailLayout>
</template>
