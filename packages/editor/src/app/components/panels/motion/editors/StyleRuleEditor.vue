<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { AlertCircle, RotateCcw } from "@lucide/vue";
import {
  editStyle,
  getNodeDeviceBinding,
  styleForm,
  stylePolicy,
  styleRows,
  supportsDeviceStates,
  updatePolicy,
  type NodeInstance,
  type PipeDataFieldBinding,
  type PolicyRow,
  type StyleFields,
} from "@ek-aiot/2d-editor-core";

import { Button } from "../../../../../components/ui/button";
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
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

const props = defineProps<{
  node: NodeInstance;
  detail: MotionRuleDetailMeta;
  styleRuleId: string;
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

const bound = computed(() =>
  Boolean(getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)),
);
const isDeviceState = computed(() => supportsDeviceStates(props.node.type));
const isChiller = computed(() => props.node.type === "chiller");

const rows = ref<StyleFields[]>(styleRows(props.node.motion?.styles));
let lastCommittedKey = JSON.stringify(props.node.motion?.styles ?? []);

watch(
  () => props.node.motion?.styles,
  (next) => {
    const key = JSON.stringify(next ?? []);
    if (key === lastCommittedKey) return;
    lastCommittedKey = key;
    rows.value = styleRows(next);
  },
);

const rowIndex = computed(() => rows.value.findIndex((item) => item.id === props.styleRuleId));
const currentRow = computed(() => (rowIndex.value >= 0 ? rows.value[rowIndex.value] : null));

const evaluatedRows = computed(() => {
  const sample = props.sampleText.trim();
  if (!sample || rowIndex.value < 0) return rows.value;
  return editStyle(rows.value, rowIndex.value, "simulated", sample);
});

const form = computed(() =>
  styleForm(evaluatedRows.value, labels.value, bound.value, undefined, props.node.type),
);

const currentRowValid = computed(() => {
  const row = currentRow.value;
  if (!row) return true;
  return styleForm([row], labels.value, bound.value, undefined, props.node.type).valid;
});

const policyRows = computed(() =>
  currentRow.value ? stylePolicy(currentRow.value, labels.value).rows : [],
);

const decisionText = computed(() =>
  rowIndex.value >= 0 ? (form.value.reasons[rowIndex.value] ?? "") : "",
);

const opacityNumeric = computed(() => {
  const raw = currentRow.value?.opacity ?? "";
  if (!raw.trim()) return 1;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
});

function commitCurrentRow(nextRows: StyleFields[]): void {
  if (!props.editable) return;
  rows.value = nextRows;
  const idx = nextRows.findIndex((item) => item.id === props.styleRuleId);
  const edited = idx >= 0 ? nextRows[idx] : undefined;
  if (!edited) return;
  const single = styleForm([edited], labels.value, bound.value, undefined, props.node.type);
  const savedRule = single.saved[0];
  if (!single.valid || !savedRule) return;

  const existing = props.node.motion?.styles ?? [];
  const merged = existing.some((item) => item.id === savedRule.id)
    ? existing.map((item) => (item.id === savedRule.id ? savedRule : item))
    : [...existing, savedRule];
  const key = JSON.stringify(merged);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  store.setStyleRules(props.node.id, merged);
}

function updateFieldDraftOnly(key: keyof StyleFields, value: string): void {
  if (!props.editable || rowIndex.value < 0) return;
  rows.value = editStyle(rows.value, rowIndex.value, key, value);
}

function updateField(key: keyof StyleFields, value: string): void {
  if (rowIndex.value < 0) return;
  commitCurrentRow(editStyle(rows.value, rowIndex.value, key, value));
}

function handlePolicyChange(entry: PolicyRow, choice: string, text?: string): void {
  if (rowIndex.value < 0) return;
  const idx = rowIndex.value;
  const next = rows.value.map((item, i) =>
    i === idx ? { ...item, policies: updatePolicy(item.policies, entry, choice, text) } : item,
  );
  commitCurrentRow(next);
}

function handleIndependentSourceChange(binding: PipeDataFieldBinding | null): void {
  if (rowIndex.value < 0) return;
  const next = form.value.source(rowIndex.value, binding);
  commitCurrentRow(next);
}

function handleRestorePresets(): void {
  if (!props.editable) return;
  const restored = form.value.restoreStates();
  rows.value = restored;
  const evaluated = styleForm(restored, labels.value, bound.value, undefined, props.node.type);
  if (!evaluated.valid) return;
  const key = JSON.stringify(evaluated.saved);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  store.setStyleRules(props.node.id, evaluated.saved);
}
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
    <template v-if="currentRow">
      <!-- 1. Identity & Priority -->
      <section class="ek-motion-section" data-testid="style-identity-section">
        <div class="ek-motion-section-title">
          <span>{{ labels.condition }}</span>
          <Button
            v-if="form.stateTitle"
            type="button"
            size="sm"
            variant="ghost"
            data-ek-ui-control=""
            class="h-6 px-1.5 text-[11px]"
            name="restoreStates"
            data-testid="style-restore-presets"
            :disabled="!props.editable"
            @click="handleRestorePresets"
          >
            <RotateCcw :size="12" aria-hidden="true" />
            <span>{{ mp.styleRestorePreset }}</span>
          </Button>
        </div>

        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" :for="'ek-style-name-' + rowIndex">
              {{ labels.name }}
            </label>
            <Input
              :id="'ek-style-name-' + rowIndex"
              size="sm"
              :name="'style-name-' + rowIndex"
              data-testid="style-name-input"
              :disabled="!props.editable"
              :invalid="!currentRow.name.trim()"
              :model-value="currentRow.name"
              @update:model-value="updateField('name', $event)"
            />
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label" :for="'ek-style-priority-' + rowIndex">
              {{ labels.priority }}
            </label>
            <Input
              :id="'ek-style-priority-' + rowIndex"
              size="sm"
              type="number"
              step="1"
              tabular-nums
              :name="'style-priority-' + rowIndex"
              data-testid="style-priority-input"
              :disabled="!props.editable"
              :invalid="
                !currentRow.priority.trim() || !Number.isSafeInteger(Number(currentRow.priority))
              "
              :model-value="currentRow.priority"
              @update:model-value="updateField('priority', $event)"
            />
          </div>
        </div>

        <!-- Condition Field & Mode -->
        <div v-if="!currentRow.device" class="ek-motion-field">
          <label class="ek-motion-field-label" :for="'ek-style-prop-' + rowIndex">
            {{ labels.propertyId }}
          </label>
          <Input
            :id="'ek-style-prop-' + rowIndex"
            size="sm"
            :name="'style-propertyId-' + rowIndex"
            data-testid="style-property-input"
            :disabled="!props.editable"
            :invalid="!currentRow.propertyId.trim()"
            :model-value="currentRow.propertyId"
            @update:model-value="updateField('propertyId', $event)"
          />
        </div>

        <div class="ek-motion-field">
          <span class="ek-motion-field-label">{{ labels.condition }}</span>
          <div
            class="ek-motion-segmented ek-motion-segmented--2"
            role="radiogroup"
            :aria-label="labels.condition"
            data-testid="style-condition-mode"
          >
            <button
              type="button"
              role="radio"
              class="ek-motion-segmented-btn"
              :disabled="!props.editable"
              :aria-checked="currentRow.condition === 'equals'"
              data-testid="style-cond-equals"
              @click="updateField('condition', 'equals')"
            >
              {{ labels.equals }}
            </button>
            <button
              type="button"
              role="radio"
              class="ek-motion-segmented-btn"
              :disabled="!props.editable"
              :aria-checked="currentRow.condition === 'range'"
              data-testid="style-cond-range"
              @click="updateField('condition', 'range')"
            >
              {{ labels.range }}
            </button>
          </div>
        </div>

        <div v-if="currentRow.condition === 'equals'" class="ek-motion-field">
          <label class="ek-motion-field-label" :for="'ek-style-eq-' + rowIndex">
            {{ labels.equals }}
          </label>
          <Input
            :id="'ek-style-eq-' + rowIndex"
            size="sm"
            tabular-nums
            :name="'style-equals-' + rowIndex"
            data-testid="style-equals-input"
            :disabled="!props.editable"
            :invalid="!currentRow.equals.trim()"
            :model-value="currentRow.equals"
            @update:model-value="updateField('equals', $event)"
          />
        </div>
        <div v-else class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" :for="'ek-style-min-' + rowIndex">
              {{ labels.inputStart }}
            </label>
            <Input
              :id="'ek-style-min-' + rowIndex"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              :name="'style-inputStart-' + rowIndex"
              data-testid="style-min-input"
              :disabled="!props.editable"
              :model-value="currentRow.inputStart"
              @update:model-value="updateField('inputStart', $event)"
            />
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" :for="'ek-style-max-' + rowIndex">
              {{ labels.inputEnd }}
            </label>
            <Input
              :id="'ek-style-max-' + rowIndex"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              :name="'style-inputEnd-' + rowIndex"
              data-testid="style-max-input"
              :disabled="!props.editable"
              :model-value="currentRow.inputEnd"
              @update:model-value="updateField('inputEnd', $event)"
            />
          </div>
        </div>
      </section>

      <!-- 2. Visual Changes Section (ColorSwatchInput, Switch, Slider, Select) -->
      <section class="ek-motion-section" data-testid="style-visual-section">
        <div class="ek-motion-section-title">{{ mp.styleVisualSection }}</div>

        <!-- Device State Material Outputs -->
        <template v-if="isDeviceState">
          <div class="ek-motion-color-row">
            <div class="ek-motion-color-row-head">
              <span class="ek-motion-row-toggle-label">{{ mp.styleLampLabel }}</span>
              <Switch
                size="sm"
                :model-value="Boolean(currentRow.lamp)"
                :disabled="!props.editable"
                :aria-label="`${labels.styleEnabled} ${labels.lamp}`"
                data-testid="style-lamp-toggle"
                @update:model-value="updateField('lamp', $event ? '#16a34a' : '')"
              />
            </div>
            <ColorSwatchInput
              v-if="currentRow.lamp"
              size="sm"
              :model-value="currentRow.lamp"
              :disabled="!props.editable"
              :aria-label="labels.lamp"
              data-testid="style-lamp-color"
              @update:model-value="updateField('lamp', $event)"
            />
          </div>

          <div class="ek-motion-grid-2">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" :for="'ek-style-sigtext-' + rowIndex">
                {{ labels.signalText }}
              </label>
              <Input
                :id="'ek-style-sigtext-' + rowIndex"
                size="sm"
                :name="'style-signalText-' + rowIndex"
                data-testid="style-signal-text"
                :disabled="!props.editable"
                :model-value="currentRow.signalText"
                @update:model-value="updateField('signalText', $event)"
              />
            </div>
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" :for="'ek-style-sigicon-' + rowIndex">
                {{ labels.signalIcon }}
              </label>
              <Input
                :id="'ek-style-sigicon-' + rowIndex"
                size="sm"
                :name="'style-signalIcon-' + rowIndex"
                data-testid="style-signal-icon"
                :disabled="!props.editable"
                :model-value="currentRow.signalIcon"
                @update:model-value="updateField('signalIcon', $event)"
              />
            </div>
          </div>

          <template v-if="isChiller">
            <div class="ek-motion-grid-2">
              <div class="ek-motion-field">
                <label class="ek-motion-field-label" :for="'ek-style-stateimg-' + rowIndex">
                  {{ labels.stateImage }}
                </label>
                <Input
                  :id="'ek-style-stateimg-' + rowIndex"
                  size="sm"
                  :name="'style-stateImage-' + rowIndex"
                  data-testid="style-state-image"
                  :disabled="!props.editable"
                  :model-value="currentRow.stateImage"
                  @update:model-value="updateField('stateImage', $event)"
                />
              </div>
              <div class="ek-motion-field">
                <label class="ek-motion-field-label" :for="'ek-style-panelvis-' + rowIndex">
                  {{ labels.panelVisible }}
                </label>
                <Select
                  :model-value="currentRow.panelVisible"
                  :disabled="!props.editable"
                  @update:model-value="updateField('panelVisible', String($event))"
                >
                  <SelectTrigger
                    :id="'ek-style-panelvis-' + rowIndex"
                    size="sm"
                    :name="'style-panelVisible-' + rowIndex"
                    data-testid="style-panel-visible"
                    :aria-label="labels.panelVisible"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="inherit">{{ labels.inherit }}</SelectItem>
                    <SelectItem value="show">{{ labels.show }}</SelectItem>
                    <SelectItem value="hide">{{ labels.hide }}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div v-if="currentRow.condition === 'range'" class="ek-motion-row-toggle">
              <span class="ek-motion-row-toggle-label">{{ labels.loadPercent }}</span>
              <Switch
                size="sm"
                :model-value="currentRow.loadPercent === 'yes'"
                :disabled="!props.editable"
                :aria-label="labels.loadPercent"
                data-testid="style-load-percent"
                @update:model-value="updateField('loadPercent', $event ? 'yes' : 'no')"
              />
            </div>
          </template>
        </template>

        <!-- Standard Shape Outputs -->
        <template v-else>
          <div class="ek-motion-color-row">
            <div class="ek-motion-color-row-head">
              <span class="ek-motion-row-toggle-label">{{ mp.styleFillLabel }}</span>
              <Switch
                size="sm"
                :model-value="Boolean(currentRow.fill)"
                :disabled="!props.editable"
                :aria-label="`${labels.styleEnabled} ${labels.fill}`"
                data-testid="style-fill-toggle"
                @update:model-value="updateField('fill', $event ? '#16a34a' : '')"
              />
            </div>
            <ColorSwatchInput
              v-if="currentRow.fill"
              size="sm"
              :model-value="currentRow.fill"
              :disabled="!props.editable"
              :aria-label="labels.fill"
              data-testid="style-fill-color"
              @update:model-value="updateField('fill', $event)"
            />
          </div>

          <div class="ek-motion-color-row">
            <div class="ek-motion-color-row-head">
              <span class="ek-motion-row-toggle-label">{{ mp.styleStrokeLabel }}</span>
              <Switch
                size="sm"
                :model-value="Boolean(currentRow.stroke)"
                :disabled="!props.editable"
                :aria-label="`${labels.styleEnabled} ${labels.stroke}`"
                data-testid="style-stroke-toggle"
                @update:model-value="updateField('stroke', $event ? '#16a34a' : '')"
              />
            </div>
            <ColorSwatchInput
              v-if="currentRow.stroke"
              size="sm"
              :model-value="currentRow.stroke"
              :disabled="!props.editable"
              :aria-label="labels.stroke"
              data-testid="style-stroke-color"
              @update:model-value="updateField('stroke', $event)"
            />
          </div>

          <template v-if="currentRow.fill || currentRow.stroke">
            <div class="ek-motion-grid-2">
              <div class="ek-motion-field">
                <label class="ek-motion-field-label" :for="'ek-style-cmode-' + rowIndex">
                  {{ labels.colorMode }}
                </label>
                <Select
                  :model-value="currentRow.colorMode"
                  :disabled="!props.editable"
                  @update:model-value="updateField('colorMode', String($event))"
                >
                  <SelectTrigger
                    :id="'ek-style-cmode-' + rowIndex"
                    size="sm"
                    data-testid="style-color-mode"
                    :aria-label="labels.colorMode"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="solid">{{ labels.solid }}</SelectItem>
                    <SelectItem v-if="currentRow.condition === 'range'" value="gradient">
                      {{ labels.gradient }}
                    </SelectItem>
                    <SelectItem value="alternating">{{ labels.alternating }}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div v-if="currentRow.colorMode === 'alternating'" class="ek-motion-field">
                <label class="ek-motion-field-label" :for="'ek-style-period-' + rowIndex">
                  {{ labels.periodMs }}
                </label>
                <Input
                  :id="'ek-style-period-' + rowIndex"
                  size="sm"
                  type="number"
                  min="1"
                  step="any"
                  tabular-nums
                  data-testid="style-period-input"
                  :disabled="!props.editable"
                  :model-value="currentRow.periodMs"
                  @update:model-value="updateField('periodMs', $event)"
                >
                  <template #suffix>ms</template>
                </Input>
              </div>
            </div>

            <div v-if="currentRow.colorMode !== 'solid'" class="ek-motion-field">
              <span class="ek-motion-field-label">{{ labels.second }}</span>
              <ColorSwatchInput
                size="sm"
                :model-value="currentRow.second"
                :disabled="!props.editable"
                :aria-label="labels.second"
                data-testid="style-second-color"
                @update:model-value="updateField('second', $event)"
              />
            </div>
          </template>

          <div class="ek-motion-grid-2">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" :for="'ek-style-sw-' + rowIndex">
                {{ labels.strokeWidth }}
              </label>
              <Input
                :id="'ek-style-sw-' + rowIndex"
                size="sm"
                type="number"
                min="0"
                step="any"
                tabular-nums
                data-testid="style-stroke-width"
                :disabled="!props.editable"
                :model-value="currentRow.strokeWidth"
                @update:model-value="updateField('strokeWidth', $event)"
              >
                <template #suffix>px</template>
              </Input>
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label" :for="'ek-style-vis-' + rowIndex">
                {{ labels.visible }}
              </label>
              <Select
                :model-value="currentRow.visible"
                :disabled="!props.editable"
                @update:model-value="updateField('visible', String($event))"
              >
                <SelectTrigger
                  :id="'ek-style-vis-' + rowIndex"
                  size="sm"
                  data-testid="style-visible-select"
                  :aria-label="labels.visible"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="inherit">{{ labels.inherit }}</SelectItem>
                  <SelectItem value="show">{{ labels.show }}</SelectItem>
                  <SelectItem value="hide">{{ labels.hide }}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div class="ek-motion-field">
            <div class="ek-motion-field-label">
              <span>{{ labels.opacity }}</span>
              <span class="tabular-nums">{{
                currentRow.opacity.trim() ? currentRow.opacity : "—"
              }}</span>
            </div>
            <div class="ek-motion-slider-row">
              <Slider
                :model-value="[opacityNumeric]"
                :min="0"
                :max="1"
                :step="0.05"
                :disabled="!props.editable"
                :aria-label="labels.opacity"
                data-testid="style-opacity-slider"
                @update:model-value="
                  if ($event?.length) updateFieldDraftOnly('opacity', String($event[0]!));
                "
                @value-commit="if ($event?.length) updateField('opacity', String($event[0]!));"
              />
              <Input
                size="sm"
                type="number"
                min="0"
                max="1"
                step="0.05"
                tabular-nums
                class="w-16"
                data-testid="style-opacity-input"
                :disabled="!props.editable"
                :aria-label="labels.opacity"
                :model-value="currentRow.opacity"
                @update:model-value="updateField('opacity', $event)"
              />
            </div>
          </div>
        </template>

        <p v-if="decisionText" data-style-decisions="" :class="ui.helperText" class="break-words">
          {{ labels.simulated }} · {{ decisionText }}
        </p>
      </section>

      <div v-if="!currentRowValid" class="ek-motion-inline-alert" role="alert">
        <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{{ labels.invalidStyles }}</span>
      </div>
    </template>

    <!-- Advanced Settings Collapsible Slot -->
    <template v-if="currentRow" #advanced>
      <PolicyFields
        v-if="policyRows.length"
        :prefix="'style-' + rowIndex"
        :rows="policyRows"
        :editable="props.editable"
        :labels="labels"
        :change="handlePolicyChange"
      />
      <Separator v-if="policyRows.length" />
      <div class="flex flex-col gap-1.5" data-testid="independent-source-section">
        <div class="ek-motion-section-title">{{ labels.independentCondition }}</div>
        <p :class="ui.helperText">{{ mp.independentSourceHint }}</p>
        <DataFieldPicker
          :key="JSON.stringify([currentRow.id, currentRow.device, currentRow.propertyId])"
          motion-slot="style"
          :editable="props.editable"
          :binding="
            currentRow.device
              ? { ...currentRow.device, propertyId: currentRow.propertyId }
              : undefined
          "
          @change="handleIndependentSourceChange"
        />
      </div>
    </template>
  </MotionRuleDetailLayout>
</template>
