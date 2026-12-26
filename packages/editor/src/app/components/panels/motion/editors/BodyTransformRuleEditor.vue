<script setup lang="ts">
import { computed, inject, ref, watch } from "vue";
import { AlertCircle, Pause, Play, RotateCcw } from "@lucide/vue";
import {
  MOTION_PREVIEW_SCOPES,
  transformEffects,
  transformFields,
  transformForm,
  transformModes,
  updateTransform,
  type BodyTransform,
  type MotionPreview,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { Button } from "../../../../../components/ui/button";
import { Input } from "../../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../../components/ui/select";
import { Slider } from "../../../../../components/ui/slider";
import { Switch } from "../../../../../components/ui/switch";
import { useEditorScopedStore } from "../../../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import { motionNavigationKey } from "../../../../rotationEditor";
import IllustrationBlockedNotice from "../../node/IllustrationBlockedNotice.vue";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

const props = defineProps<{
  node: NodeInstance;
  detail: MotionRuleDetailMeta;
  transformIndex: number;
  editable: boolean;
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
const nav = inject(motionNavigationKey, null);
const msg = computed(() => runtime.messages.sidebar);
const labels = computed(() => msg.value.rotationFeedback);
const mp = computed(() => runtime.messages.motionPanel);

const previewPaused = ref(false);
const previewScope = ref<MotionPreview["scope"]>("rule");

watch(
  () => props.previewing,
  (active) => {
    if (!active) {
      previewPaused.value = false;
      previewScope.value = "rule";
    }
  },
);

function togglePreviewPause(): void {
  if (!props.previewing) return;
  previewPaused.value = !previewPaused.value;
  nav?.controlIsolatedPreview?.({ paused: previewPaused.value });
}

function resetPreview(): void {
  if (!props.previewing) return;
  nav?.controlIsolatedPreview?.("reset");
}

function setPreviewScope(scope: MotionPreview["scope"]): void {
  previewScope.value = scope;
  if (props.previewing) {
    nav?.controlIsolatedPreview?.({ scope });
  }
}

const effects = computed(() => transformEffects(props.node.motion?.transform));
const currentEffect = computed(() => effects.value[props.transformIndex]);

const values = ref(transformFields(currentEffect.value));
let lastCommittedKey = JSON.stringify(currentEffect.value ?? null);

watch(currentEffect, (next) => {
  const key = JSON.stringify(next ?? null);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  values.value = transformFields(next);
});

const isEnabled = computed(() => currentEffect.value?.enabled ?? true);
const form = computed(() => transformForm(values.value, labels.value, isEnabled.value));
const availableModes = computed(() => transformModes(values.value.kind, values.value.space));

function patchValuesDraftOnly(patch: Partial<ReturnType<typeof transformFields>>): void {
  if (!props.editable) return;
  values.value = { ...values.value, ...patch };
}

function patchValues(patch: Partial<ReturnType<typeof transformFields>>): void {
  if (!props.editable) return;
  const next = { ...values.value, ...patch };
  values.value = next;
  const evaluated = transformForm(next, labels.value, isEnabled.value);
  if (!evaluated.rule) return;
  const key = JSON.stringify(evaluated.rule);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  store.setBodyTransform(
    props.node.id,
    updateTransform(props.node.motion?.transform, props.transformIndex, evaluated.rule),
  );
}

const minOpacityNum = computed(() => {
  const n = Number(values.value.min);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.3;
});
const maxOpacityNum = computed(() => {
  const n = Number(values.value.max);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
});
const turnDegNum = computed(() => {
  const n = Number(values.value.degrees);
  return Number.isFinite(n) ? Math.min(360, Math.max(-360, n)) : 90;
});
</script>

<template>
  <MotionRuleDetailLayout
    :detail="props.detail"
    :editable="props.editable"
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
    <IllustrationBlockedNotice scope="transform" :visible="effects.length > 0" />

    <!-- Core Effect Parameters -->
    <section class="ek-motion-section" data-testid="transform-core-section">
      <div class="ek-motion-section-title">{{ mp.transformCoreSection }}</div>

      <div class="ek-motion-grid-2">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-tf-kind">{{ labels.kind }}</label>
          <Select
            :model-value="values.kind"
            :disabled="!props.editable"
            @update:model-value="patchValues({ kind: String($event) as BodyTransform['kind'] })"
          >
            <SelectTrigger
              id="ek-tf-kind"
              size="sm"
              name="transformKind"
              data-testid="transform-kind-select"
              :aria-label="labels.kind"
            >
              <SelectValue>{{ labels[values.kind] }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="breathe">{{ labels.breathe }}</SelectItem>
              <SelectItem value="scale">{{ labels.scale }}</SelectItem>
              <SelectItem value="move">{{ labels.move }}</SelectItem>
              <SelectItem value="opacity">{{ labels.opacity }}</SelectItem>
              <SelectItem value="turn">{{ labels.turn }}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-tf-period">{{ labels.periodMs }}</label>
          <Input
            id="ek-tf-period"
            size="sm"
            type="number"
            min="100"
            step="50"
            tabular-nums
            name="transformPeriodMs"
            data-testid="transform-period-input"
            :disabled="!props.editable"
            :model-value="values.periodMs"
            @update:model-value="patchValues({ periodMs: $event })"
          >
            <template #suffix>ms</template>
          </Input>
        </div>
      </div>

      <div v-if="values.kind !== 'breathe'" class="ek-motion-row-toggle">
        <span class="ek-motion-row-toggle-label">{{ labels.alternate }}</span>
        <Switch
          size="sm"
          :model-value="values.alternate === 'yes'"
          :disabled="!props.editable"
          :aria-label="labels.alternate"
          data-testid="transform-alternate-switch"
          @update:model-value="patchValues({ alternate: $event ? 'yes' : 'no' })"
        />
      </div>

      <!-- Move -->
      <template v-if="values.kind === 'move'">
        <div class="ek-motion-field">
          <span class="ek-motion-field-label">{{ labels.space }}</span>
          <div
            class="ek-motion-segmented ek-motion-segmented--2"
            role="radiogroup"
            :aria-label="labels.space"
            data-testid="transform-space-segmented"
          >
            <button
              type="button"
              role="radio"
              class="ek-motion-segmented-btn"
              :disabled="!props.editable"
              :aria-checked="values.space === 'relative'"
              data-testid="transform-space-relative"
              @click="patchValues({ space: 'relative' })"
            >
              {{ labels.relative }}
            </button>
            <button
              type="button"
              role="radio"
              class="ek-motion-segmented-btn"
              :disabled="!props.editable"
              :aria-checked="values.space === 'absolute'"
              data-testid="transform-space-absolute"
              @click="patchValues({ space: 'absolute' })"
            >
              {{ labels.absolute }}
            </button>
          </div>
        </div>

        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-tf-fromX">{{ labels.fromX }}</label>
            <Input
              id="ek-tf-fromX"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              name="transformFromX"
              :disabled="!props.editable"
              :model-value="values.fromX"
              @update:model-value="patchValues({ fromX: $event })"
            >
              <template #suffix>px</template>
            </Input>
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-tf-fromY">{{ labels.fromY }}</label>
            <Input
              id="ek-tf-fromY"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              name="transformFromY"
              :disabled="!props.editable"
              :model-value="values.fromY"
              @update:model-value="patchValues({ fromY: $event })"
            >
              <template #suffix>px</template>
            </Input>
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-tf-toX">{{ labels.toX }}</label>
            <Input
              id="ek-tf-toX"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              name="transformToX"
              :disabled="!props.editable"
              :model-value="values.toX"
              @update:model-value="patchValues({ toX: $event })"
            >
              <template #suffix>px</template>
            </Input>
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-tf-toY">{{ labels.toY }}</label>
            <Input
              id="ek-tf-toY"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              name="transformToY"
              :disabled="!props.editable"
              :model-value="values.toY"
              @update:model-value="patchValues({ toY: $event })"
            >
              <template #suffix>px</template>
            </Input>
          </div>
        </div>
      </template>

      <!-- Scale -->
      <template v-else-if="values.kind === 'scale'">
        <div class="ek-motion-row-toggle">
          <span class="ek-motion-row-toggle-label">{{ labels.linked }}</span>
          <Switch
            size="sm"
            :model-value="values.linked === 'yes'"
            :disabled="!props.editable"
            :aria-label="labels.linked"
            data-testid="transform-linked-switch"
            @update:model-value="patchValues({ linked: $event ? 'yes' : 'no' })"
          />
        </div>
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field" :class="values.linked === 'yes' ? 'col-span-2' : ''">
            <label class="ek-motion-field-label" for="ek-tf-x">{{ labels.x }}</label>
            <Input
              id="ek-tf-x"
              size="sm"
              type="number"
              step="0.05"
              tabular-nums
              name="transformX"
              :disabled="!props.editable"
              :model-value="values.x"
              @update:model-value="patchValues({ x: $event })"
            >
              <template #suffix>×</template>
            </Input>
          </div>
          <div v-if="values.linked !== 'yes'" class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-tf-y">{{ labels.y }}</label>
            <Input
              id="ek-tf-y"
              size="sm"
              type="number"
              step="0.05"
              tabular-nums
              name="transformY"
              :disabled="!props.editable"
              :model-value="values.y"
              @update:model-value="patchValues({ y: $event })"
            >
              <template #suffix>×</template>
            </Input>
          </div>
        </div>
      </template>

      <!-- Opacity -->
      <template v-else-if="values.kind === 'opacity'">
        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.min }}</span>
            <span class="tabular-nums">{{ values.min }}</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[minOpacityNum]"
              :min="0"
              :max="1"
              :step="0.05"
              :disabled="!props.editable"
              :aria-label="labels.min"
              @update:model-value="
                if ($event?.length) patchValuesDraftOnly({ min: String($event[0]!) });
              "
              @value-commit="if ($event?.length) patchValues({ min: String($event[0]!) });"
            />
            <Input
              size="sm"
              type="number"
              min="0"
              max="1"
              step="0.05"
              tabular-nums
              class="w-16"
              name="transformMin"
              data-testid="transform-min-input"
              :disabled="!props.editable"
              :model-value="values.min"
              @update:model-value="patchValues({ min: $event })"
            />
          </div>
        </div>
        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.max }}</span>
            <span class="tabular-nums">{{ values.max }}</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[maxOpacityNum]"
              :min="0"
              :max="1"
              :step="0.05"
              :disabled="!props.editable"
              :aria-label="labels.max"
              @update:model-value="
                if ($event?.length) patchValuesDraftOnly({ max: String($event[0]!) });
              "
              @value-commit="if ($event?.length) patchValues({ max: String($event[0]!) });"
            />
            <Input
              size="sm"
              type="number"
              min="0"
              max="1"
              step="0.05"
              tabular-nums
              class="w-16"
              name="transformMax"
              data-testid="transform-max-input"
              :disabled="!props.editable"
              :model-value="values.max"
              @update:model-value="patchValues({ max: $event })"
            />
          </div>
        </div>
      </template>

      <!-- Turn -->
      <template v-else-if="values.kind === 'turn'">
        <div class="ek-motion-field">
          <div class="ek-motion-field-label">
            <span>{{ labels.degrees }}</span>
            <span class="tabular-nums">{{ values.degrees }}°</span>
          </div>
          <div class="ek-motion-slider-row">
            <Slider
              :model-value="[turnDegNum]"
              :min="-360"
              :max="360"
              :step="5"
              :disabled="!props.editable"
              :aria-label="labels.degrees"
              @update:model-value="
                if ($event?.length) patchValuesDraftOnly({ degrees: String($event[0]!) });
              "
              @value-commit="if ($event?.length) patchValues({ degrees: String($event[0]!) });"
            />
            <Input
              size="sm"
              type="number"
              step="any"
              tabular-nums
              class="w-20"
              name="transformDegrees"
              :disabled="!props.editable"
              :model-value="values.degrees"
              @update:model-value="patchValues({ degrees: $event })"
            >
              <template #suffix>°</template>
            </Input>
          </div>
        </div>
      </template>
    </section>

    <div v-if="!form.rule" class="ek-motion-inline-alert" role="alert">
      <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{{ labels.invalidTransform }}</span>
    </div>

    <!-- Advanced Settings Collapsible Slot: Composition, Target, Scale Pivot -->
    <template #advanced>
      <div class="ek-motion-section-title">{{ mp.transformAdvancedSection }}</div>
      <div class="ek-motion-grid-2">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-tf-target">{{ labels.target }}</label>
          <Select
            :model-value="values.target"
            :disabled="!props.editable"
            @update:model-value="patchValues({ target: String($event) as BodyTransform['target'] })"
          >
            <SelectTrigger
              id="ek-tf-target"
              size="sm"
              name="transformTarget"
              data-testid="transform-target-select"
              :aria-label="labels.target"
            >
              <SelectValue>{{ labels[values.target] }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="body">{{ labels.body }}</SelectItem>
              <SelectItem value="whole">{{ labels.whole }}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-tf-comp">{{ labels.composition }}</label>
          <Select
            :model-value="form.composition"
            :disabled="!props.editable"
            @update:model-value="
              patchValues({
                composition: String($event) as NonNullable<BodyTransform['composition']>,
              })
            "
          >
            <SelectTrigger
              id="ek-tf-comp"
              size="sm"
              name="transformComposition"
              data-testid="transform-composition-select"
              :aria-label="labels.composition"
            >
              <SelectValue>{{ labels[form.composition] }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="mode in availableModes" :key="mode" :value="mode">
                {{ labels[mode] }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div v-if="form.composition === 'replace'" class="ek-motion-field">
        <label class="ek-motion-field-label" for="ek-tf-priority">{{ labels.priority }}</label>
        <Input
          id="ek-tf-priority"
          size="sm"
          type="number"
          step="1"
          tabular-nums
          name="transformPriority"
          :disabled="!props.editable"
          :model-value="values.priority"
          @update:model-value="patchValues({ priority: $event })"
        />
      </div>

      <div v-if="values.kind === 'scale'" class="ek-motion-grid-2">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-tf-px">{{ labels.pivotX }}</label>
          <Input
            id="ek-tf-px"
            size="sm"
            type="number"
            min="0"
            max="100"
            step="any"
            tabular-nums
            name="transformPivotX"
            :disabled="!props.editable"
            :model-value="values.pivotX"
            @update:model-value="patchValues({ pivotX: $event })"
          >
            <template #suffix>%</template>
          </Input>
        </div>
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-tf-py">{{ labels.pivotY }}</label>
          <Input
            id="ek-tf-py"
            size="sm"
            type="number"
            min="0"
            max="100"
            step="any"
            tabular-nums
            name="transformPivotY"
            :disabled="!props.editable"
            :model-value="values.pivotY"
            @update:model-value="patchValues({ pivotY: $event })"
          >
            <template #suffix>%</template>
          </Input>
        </div>
      </div>
    </template>

    <!-- Preview Extra Controls: Scope, Pause/Resume, Reset -->
    <template v-if="props.previewing" #preview-extra>
      <div class="flex flex-wrap items-center gap-1.5" data-testid="transform-preview-controls">
        <div class="ek-motion-segmented ek-motion-segmented--2 flex-1">
          <button
            v-for="scope in MOTION_PREVIEW_SCOPES"
            :key="scope"
            type="button"
            class="ek-motion-segmented-btn"
            :aria-checked="previewScope === scope"
            :data-testid="'transform-preview-scope-' + scope"
            @click="setPreviewScope(scope)"
          >
            {{ msg[scope] }}
          </button>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-ek-ui-control=""
          class="h-7 px-2 text-xs"
          :name="previewPaused ? 'resumeTransform' : 'pauseTransform'"
          data-testid="transform-preview-pause"
          @click="togglePreviewPause"
        >
          <Play v-if="previewPaused" :size="12" aria-hidden="true" />
          <Pause v-else :size="12" aria-hidden="true" />
          <span>{{ previewPaused ? mp.previewResume : mp.previewPause }}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-ek-ui-control=""
          class="h-7 px-2 text-xs"
          name="resetTransform"
          data-testid="transform-preview-reset"
          @click="resetPreview"
        >
          <RotateCcw :size="12" aria-hidden="true" />
          <span>{{ mp.previewReset }}</span>
        </Button>
      </div>
    </template>
  </MotionRuleDetailLayout>
</template>
