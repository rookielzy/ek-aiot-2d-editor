<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { AlertCircle } from "@lucide/vue";
import {
  decodeMechanical,
  getNodeDeviceBinding,
  isMechanical,
  mechanicalDraft,
  mechanicalKinds,
  mechanicalReady,
  type Mechanical,
  type NodeInstance,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";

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
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

const props = defineProps<{
  node: NodeInstance;
  detail: MotionRuleDetailMeta;
  editable: boolean;
  showUnboundGuidance: boolean;
  previewing: boolean;
  previewRate: MotionPreviewRate;
  focusField?: string;
}>();

const emit = defineEmits<{
  back: [];
  toggle: [enabled: boolean];
  delete: [];
  bindDevice: [];
  togglePreview: [];
  "update:previewRate": [rate: MotionPreviewRate];
  focusFieldHandled: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);
const mp = computed(() => runtime.messages.motionPanel);

const saved = computed(() => props.node.motion?.mechanical);
const draft = reactive(mechanicalDraft(props.node.type, saved.value));
let lastCommittedKey = JSON.stringify(saved.value ?? null);

watch(saved, (next) => {
  const key = JSON.stringify(next ?? null);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  Object.assign(draft, mechanicalDraft(props.node.type, next));
});

const availableKinds = computed(() => mechanicalKinds(props.node.type));
const hasDeviceSource = computed(
  () =>
    Boolean(draft.device) ||
    Boolean(getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)),
);
const ready = computed(() => hasDeviceSource.value && mechanicalReady(draft));
const previewDecoded = computed(() => decodeMechanical(props.node.type, draft));

function buildStorableMechanical(): Mechanical | null {
  const candidate = decodeMechanical(props.node.type, draft);
  if (!candidate) return null;
  const trimmedPrimary = draft.propertyId.trim();
  const wasPending = saved.value && !saved.value.enabled && !saved.value.propertyId.trim();
  const nextEnabled = ready.value ? (wasPending ? true : (saved.value?.enabled ?? true)) : false;

  let nextRule: Mechanical;
  if (candidate.kind === "compressor") {
    nextRule = {
      ...candidate,
      propertyId: trimmedPrimary,
      loadPropertyId: draft.loadPropertyId.trim(),
      enabled: nextEnabled,
    };
  } else if (candidate.kind === "dryer") {
    nextRule = {
      ...candidate,
      propertyId: trimmedPrimary,
      faultPropertyId: draft.faultPropertyId.trim(),
      enabled: nextEnabled,
    };
  } else {
    nextRule = {
      ...candidate,
      propertyId: trimmedPrimary,
      enabled: nextEnabled,
    };
  }

  const { device, ...core } = nextRule;
  if (!isMechanical(props.node.type, core)) return null;
  return device ? { ...core, device } : core;
}

function commitDraft(): void {
  if (!props.editable) return;
  const nextRule = buildStorableMechanical();
  if (!nextRule) return;
  const key = JSON.stringify(nextRule);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  store.setMechanical(props.node.id, nextRule);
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

function handleIndependentSourceChange(binding: PipeDataFieldBinding | null): void {
  if (!props.editable) return;
  draft.device = binding
    ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
    : undefined;
  draft.propertyId = binding?.propertyId ?? "";
  commitDraft();
}

const swingAmpNum = computed(() => {
  const n = Number(draft.amplitude);
  return Number.isFinite(n) ? Math.min(180, Math.max(0, n)) : 30;
});
const swingFreqNum = computed(() => {
  const n = Number(draft.frequency);
  return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : 1;
});
const beltSpeedNum = computed(() => {
  const n = Number(draft.beltSpeed);
  return Number.isFinite(n) ? Math.min(500, Math.max(0, n)) : 40;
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
    :show-sample-input="false"
    :focus-field="props.focusField"
    @back="emit('back')"
    @toggle="emit('toggle', $event)"
    @delete="emit('delete')"
    @bind-device="emit('bindDevice')"
    @toggle-preview="emit('togglePreview')"
    @update:preview-rate="emit('update:previewRate', $event)"
    @focus-field-handled="emit('focusFieldHandled')"
  >
    <!-- 1. Type & Binding Fields -->
    <section class="ek-motion-section" data-testid="mechanical-core-section">
      <div class="ek-motion-field">
        <label class="ek-motion-field-label" for="ek-mech-kind">{{ labels.mechanical }}</label>
        <Select
          :model-value="draft.kind"
          :disabled="!props.editable || availableKinds.length <= 1"
          @update:model-value="setField('kind', String($event) as Mechanical['kind'])"
        >
          <SelectTrigger
            id="ek-mech-kind"
            size="sm"
            name="mechanicalKind"
            data-testid="mechanical-kind-select"
            :aria-label="labels.mechanical"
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
          <label class="ek-motion-field-label" for="ek-mech-prop">{{ labels.runProperty }}</label>
          <Input
            id="ek-mech-prop"
            size="sm"
            name="mechanical-propertyId"
            data-testid="mechanical-property-input"
            :disabled="!props.editable"
            :invalid="!draft.propertyId.trim()"
            :model-value="draft.propertyId"
            @update:model-value="setField('propertyId', $event)"
          />
        </div>

        <div v-if="draft.kind === 'compressor'" class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-mech-load">
            {{ labels.loadPropertyId }}
          </label>
          <Input
            id="ek-mech-load"
            size="sm"
            name="mechanical-loadPropertyId"
            data-testid="mechanical-load-input"
            :disabled="!props.editable"
            :invalid="!draft.loadPropertyId.trim()"
            :model-value="draft.loadPropertyId"
            @update:model-value="setField('loadPropertyId', $event)"
          />
        </div>

        <div v-else-if="draft.kind === 'dryer'" class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-mech-fault">
            {{ labels.faultPropertyId }}
          </label>
          <Input
            id="ek-mech-fault"
            size="sm"
            name="mechanical-faultPropertyId"
            data-testid="mechanical-fault-input"
            :disabled="!props.editable"
            :invalid="!draft.faultPropertyId.trim()"
            :model-value="draft.faultPropertyId"
            @update:model-value="setField('faultPropertyId', $event)"
          />
        </div>

        <div v-else-if="draft.kind === 'belt'" class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-mech-speedprop">
            {{ labels.speedPropertyId }}
          </label>
          <Input
            id="ek-mech-speedprop"
            size="sm"
            name="mechanical-speedPropertyId"
            data-testid="mechanical-speed-prop-input"
            :disabled="!props.editable"
            :model-value="draft.speedPropertyId"
            @update:model-value="setField('speedPropertyId', $event)"
          />
        </div>
      </div>
    </section>

    <!-- 2. Motion Parameters (Swing / Belt) -->
    <section
      v-if="draft.kind === 'swing' || draft.kind === 'belt'"
      class="ek-motion-section"
      data-testid="mechanical-motion-section"
    >
      <div class="ek-motion-section-title">{{ mp.mechanicalMotionSection }}</div>

      <template v-if="draft.kind === 'swing'">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-mech-base">{{ labels.baseAngle }}</label>
          <Input
            id="ek-mech-base"
            size="sm"
            type="number"
            min="-360"
            max="360"
            step="any"
            tabular-nums
            name="mechanical-baseAngle"
            :disabled="!props.editable"
            :model-value="draft.baseAngle"
            @update:model-value="setField('baseAngle', $event)"
          >
            <template #suffix>°</template>
          </Input>
        </div>

        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.amplitude }}</span>
            <span class="tabular-nums">{{ draft.amplitude }}°</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[swingAmpNum]"
              :min="0"
              :max="180"
              :step="1"
              :disabled="!props.editable"
              :aria-label="labels.amplitude"
              @update:model-value="
                if ($event?.length) setFieldDraftOnly('amplitude', String($event[0]!));
              "
              @value-commit="if ($event?.length) setField('amplitude', String($event[0]!));"
            />
            <Input
              size="sm"
              type="number"
              min="0"
              max="180"
              step="any"
              tabular-nums
              class="w-16"
              name="mechanical-amplitude"
              :disabled="!props.editable"
              :model-value="draft.amplitude"
              @update:model-value="setField('amplitude', $event)"
            />
          </div>
        </div>

        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.frequency }}</span>
            <span class="tabular-nums">{{ draft.frequency }} Hz</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[swingFreqNum]"
              :min="0"
              :max="5"
              :step="0.1"
              :disabled="!props.editable"
              :aria-label="labels.frequency"
              @update:model-value="
                if ($event?.length) setFieldDraftOnly('frequency', String($event[0]!));
              "
              @value-commit="if ($event?.length) setField('frequency', String($event[0]!));"
            />
            <Input
              size="sm"
              type="number"
              min="0"
              max="5"
              step="any"
              tabular-nums
              class="w-16"
              name="mechanical-frequency"
              :disabled="!props.editable"
              :model-value="draft.frequency"
              @update:model-value="setField('frequency', $event)"
            />
          </div>
        </div>
      </template>

      <template v-else-if="draft.kind === 'belt'">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-mech-spacing">{{ labels.spacing }}</label>
          <Input
            id="ek-mech-spacing"
            size="sm"
            type="number"
            min="4"
            max="512"
            step="any"
            tabular-nums
            name="mechanical-spacing"
            data-testid="mechanical-spacing-input"
            :disabled="!props.editable"
            :model-value="draft.spacing"
            @update:model-value="setField('spacing', $event)"
          >
            <template #suffix>px</template>
          </Input>
        </div>

        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.beltSpeed }}</span>
            <span class="tabular-nums">{{ draft.beltSpeed }} px/s</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[beltSpeedNum]"
              :min="0"
              :max="500"
              :step="5"
              :disabled="!props.editable"
              :aria-label="labels.beltSpeed"
              @update:model-value="
                if ($event?.length) setFieldDraftOnly('beltSpeed', String($event[0]!));
              "
              @value-commit="if ($event?.length) setField('beltSpeed', String($event[0]!));"
            />
            <Input
              size="sm"
              type="number"
              min="0"
              max="2000"
              step="any"
              tabular-nums
              class="w-16"
              name="mechanical-beltSpeed"
              :disabled="!props.editable"
              :model-value="draft.beltSpeed"
              @update:model-value="setField('beltSpeed', $event)"
            />
          </div>
        </div>
      </template>

      <div class="ek-motion-row-toggle">
        <span class="ek-motion-row-toggle-label">{{ labels.flowReverse }}</span>
        <Switch
          size="sm"
          :model-value="draft.reverse"
          :disabled="!props.editable"
          :aria-label="labels.flowReverse"
          data-testid="mechanical-reverse-switch"
          @update:model-value="setField('reverse', $event)"
        />
      </div>

      <template v-if="draft.kind === 'belt'">
        <div class="ek-motion-row-toggle">
          <span class="ek-motion-row-toggle-label">{{ labels.verticalAxis }}</span>
          <Switch
            size="sm"
            :model-value="draft.axis === 'y'"
            :disabled="!props.editable"
            :aria-label="labels.verticalAxis"
            data-testid="mechanical-axis-switch"
            @update:model-value="setField('axis', $event ? 'y' : 'x')"
          />
        </div>
        <div class="ek-motion-row-toggle">
          <span class="ek-motion-row-toggle-label">{{ labels.dotTexture }}</span>
          <Switch
            size="sm"
            :model-value="draft.texture === 'dots'"
            :disabled="!props.editable"
            :aria-label="labels.dotTexture"
            data-testid="mechanical-texture-switch"
            @update:model-value="setField('texture', $event ? 'dots' : 'bars')"
          />
        </div>
      </template>
    </section>

    <div v-if="!previewDecoded" class="ek-motion-inline-alert" role="alert">
      <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{{ labels.invalidNumber }}</span>
    </div>
    <p v-else-if="!ready" :class="ui.helperText">{{ labels.mechanicalPending }}</p>

    <!-- Advanced Settings Collapsible Slot -->
    <template #advanced>
      <template v-if="draft.kind === 'swing'">
        <div class="ek-motion-section-title">{{ mp.pivotSectionTitle }}</div>
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-mech-px">{{ labels.pivotX }}</label>
            <Input
              id="ek-mech-px"
              size="sm"
              type="number"
              min="0"
              max="100"
              step="any"
              tabular-nums
              name="mechanical-pivotX"
              :disabled="!props.editable"
              :model-value="draft.pivotX"
              @update:model-value="setField('pivotX', $event)"
            >
              <template #suffix>%</template>
            </Input>
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-mech-py">{{ labels.pivotY }}</label>
            <Input
              id="ek-mech-py"
              size="sm"
              type="number"
              min="0"
              max="100"
              step="any"
              tabular-nums
              name="mechanical-pivotY"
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

      <div class="flex flex-col gap-1.5" data-testid="independent-source-section">
        <div class="ek-motion-section-title">{{ mp.independentSourceLabel }}</div>
        <p :class="ui.helperText">{{ mp.independentSourceHint }}</p>
        <DataFieldPicker
          :key="JSON.stringify(['mech', draft.device, draft.propertyId])"
          motion-slot="feedback"
          :editable="props.editable"
          :binding="draft.device ? { ...draft.device, propertyId: draft.propertyId } : undefined"
          @change="handleIndependentSourceChange"
        />
      </div>
    </template>
  </MotionRuleDetailLayout>
</template>
