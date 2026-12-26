<script setup lang="ts">
import { computed } from "vue";
import {
  defaultFlowStyle,
  flowKinds,
  pathFields,
  pathValue,
  projectPipeFlowConditions,
  signedFlowFields,
  type FlowStyle,
  type NodeInstance,
  type PipeStylePatch,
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
import { Switch } from "../../../../../components/ui/switch";
import { useEditorScopedStore } from "../../../../../stores/editorStoreContext";
import { parseFiniteNumber } from "../../../../../utils/numberInput";
import { useControlDraftSession } from "../../../../composables/useControlDraftSession";
import { editorUiClassNames as ui } from "../../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import DataFieldPicker from "../../node/DataFieldPicker.vue";
import FlowValues from "../../node/FlowValues.vue";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

const props = defineProps<{
  node: NodeInstance;
  detail: MotionRuleDetailMeta;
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
const msg = computed(() => runtime.messages.pipeStyle);
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);

const geometry = computed(() => props.node.geometryData);
const isFlowPending = computed(() => Boolean(geometry.value?.flowPending));
const flowConfigEnabled = computed(
  () => props.editable && (Boolean(geometry.value?.flowEnabled) || isFlowPending.value),
);
const signed = computed(() => geometry.value?.flowSpeedMode === "signed");
const follow = computed(() => signed.value || geometry.value?.flowSpeedMode === "value");
const targetKey = computed(() => `node:${props.node.id}`);

const flowStyle = computed<FlowStyle>(
  () => geometry.value?.flowStyle ?? defaultFlowStyle(props.node.visual.strokeWidth),
);

const currentSpeedModeLabel = computed(() => {
  const mode = geometry.value?.flowSpeedMode ?? "fixed";
  if (mode === "signed") return msg.value.signedFlow.mode;
  if (mode === "value") return msg.value.speedModeValue;
  return msg.value.speedModeFixed;
});

const currentFlowKindLabel = computed(() => {
  const kind = flowStyle.value.kind;
  return labels.value[kind === "pulse" ? "flowPulse" : kind];
});

function patchGeometry(patch: PipeStylePatch) {
  if (!props.editable || !geometry.value) return { status: "no-op" as const };
  return store.patchPipeGeometryStyle({ id: props.node.id, patch });
}

function handleDirectionBindingChange(
  binding: Parameters<typeof patchGeometry>[0]["flowBinding"],
): void {
  patchGeometry({
    flowBinding: binding,
    flowActiveValues: [],
    flowReverseValues: [],
    ...(binding && isFlowPending.value ? { flowEnabled: true, flowPending: undefined } : {}),
  });
}

function handleSpeedBindingChange(
  binding: Parameters<typeof patchGeometry>[0]["flowSpeedBinding"],
): void {
  patchGeometry({
    flowSpeedBinding: binding,
    ...(binding && isFlowPending.value ? { flowEnabled: true, flowPending: undefined } : {}),
  });
}

function patchStyle(patch: Partial<FlowStyle>) {
  if (!flowConfigEnabled.value) return { status: "no-op" as const };
  return patchGeometry({ flowStyle: { ...flowStyle.value, ...patch } });
}

function selectFlowKind(raw: unknown): void {
  const kind = flowKinds.find((item) => item === String(raw));
  if (kind) patchStyle({ kind });
}

function selectSpeedMode(raw: unknown): void {
  const value = String(raw);
  patchGeometry(
    value === "signed"
      ? { flowSpeedMode: "signed" }
      : value === "value"
        ? { flowSpeedMode: "value" }
        : { flowSpeedMode: "fixed" },
  );
}

const flowSpeed = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowSpeed",
  enabled: flowConfigEnabled,
  canonicalValue: computed(() => String(geometry.value?.flowSpeed ?? "")),
  commit(raw) {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return patchGeometry({ flowSpeed: undefined });
    }
    const value = parseFiniteNumber(trimmed);
    return value === null ? { status: "no-op" as const } : patchGeometry({ flowSpeed: value });
  },
});

const signedSpecs = computed(() => signedFlowFields(geometry.value?.signedFlow));
const signedDrafts = signedFlowFields().map(({ key }, index) => {
  const spec = computed(() => signedSpecs.value[index]!);
  const draft = useControlDraftSession({
    targetKey,
    fieldKey: `pipe.signedFlow.${key}`,
    enabled: computed(() => flowConfigEnabled.value && signed.value),
    canonicalValue: computed(() => spec.value.value),
    commit(raw) {
      const signedFlow = spec.value.parse(raw);
      return signedFlow ? patchGeometry({ signedFlow }) : { status: "no-op" as const };
    },
  });
  return {
    key,
    draft,
    invalid: computed(() => draft.active.value && !spec.value.parse(draft.value.value)),
  };
});

const styleFieldSpecs = computed(() => pathFields(flowStyle.value));
const styleDrafts = pathFields(defaultFlowStyle(4)).map(({ key }, index) => {
  const field = computed(() => styleFieldSpecs.value[index]!);
  const draft = useControlDraftSession({
    targetKey,
    fieldKey: `flow.${key}`,
    enabled: flowConfigEnabled,
    canonicalValue: computed(() => String(field.value.value)),
    commit(raw) {
      const n = pathValue(field.value, raw);
      return n === null ? { status: "no-op" as const } : patchStyle({ [key]: n });
    },
  });
  return { key, field, draft };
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
    <template v-if="geometry">
      <p
        v-if="!geometry.flowEnabled && !isFlowPending"
        :class="ui.helperText"
        data-testid="flow-disabled-hint"
      >
        {{ msg.enableFlowHint }}
      </p>

      <!-- 1. Direction Control (Data Source Driven) -->
      <section
        v-if="!signed"
        class="ek-motion-section"
        :aria-label="msg.directionControl"
        data-testid="pipe-flow-direction-section"
      >
        <div class="ek-motion-section-title">{{ msg.directionControl }}</div>
        <DataFieldPicker
          v-slot="{ field, offline }"
          :key="JSON.stringify(geometry.flowBinding)"
          :binding="geometry.flowBinding"
          :editable="flowConfigEnabled"
          @change="handleDirectionBindingChange"
        >
          <p :class="ui.helperText">{{ msg.priority }}</p>
          <FlowValues
            v-for="row in projectPipeFlowConditions(geometry, field, msg, offline)"
            :key="row.key"
            :row="row"
            :node-id="props.node.id"
            :enabled="flowConfigEnabled"
          />
        </DataFieldPicker>
        <p v-if="!geometry.flowBinding" :class="ui.helperText">{{ msg.directionHint }}</p>
      </section>

      <!-- 2. Speed Mapping -->
      <section
        class="ek-motion-section"
        :aria-label="msg.speedMapping"
        data-testid="pipe-flow-speed-section"
      >
        <div class="ek-motion-section-title">{{ msg.speedMapping }}</div>

        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-flow-speed-mode">{{ msg.speedMode }}</label>
          <Select
            :model-value="geometry.flowSpeedMode ?? 'fixed'"
            :disabled="!flowConfigEnabled"
            @update:model-value="selectSpeedMode"
          >
            <SelectTrigger
              id="ek-flow-speed-mode"
              size="sm"
              data-testid="flow-speed-mode-select"
              :aria-label="msg.speedMode"
            >
              <SelectValue>{{ currentSpeedModeLabel }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="fixed">{{ msg.speedModeFixed }}</SelectItem>
              <SelectItem value="value">{{ msg.speedModeValue }}</SelectItem>
              <SelectItem value="signed">{{ msg.signedFlow.mode }}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <template v-if="signed">
          <p :class="ui.helperText">{{ msg.signedFlow.hint }}</p>
          <div class="ek-motion-grid-2">
            <div
              v-for="{ key, draft, invalid } in signedDrafts"
              :key="key"
              class="ek-motion-field"
              :class="key === 'segments' ? 'col-span-2' : ''"
            >
              <label class="ek-motion-field-label" :for="'ek-signed-' + key">
                {{ msg.signedFlow[key] }}
              </label>
              <Input
                :id="'ek-signed-' + key"
                size="sm"
                tabular-nums
                :type="key === 'segments' ? 'text' : 'number'"
                min="0"
                step="any"
                :disabled="!flowConfigEnabled"
                :invalid="invalid.value"
                :aria-label="msg.signedFlow[key]"
                :model-value="draft.value.value"
                @update:model-value="draft.onInput($event)"
                @blur="draft.onBlur"
                @keydown="draft.onKeydown"
              />
              <span v-if="invalid.value" :class="ui.helperText">{{ msg.signedFlow.invalid }}</span>
            </div>
          </div>
        </template>

        <DataFieldPicker
          v-if="follow"
          :key="JSON.stringify(geometry.flowSpeedBinding)"
          speed
          :binding="geometry.flowSpeedBinding"
          :editable="flowConfigEnabled"
          @change="handleSpeedBindingChange"
        />

        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-flow-speed-val">
            {{ follow ? msg.maxSpeedLabel : msg.speedLabel }}
          </label>
          <Input
            id="ek-flow-speed-val"
            size="sm"
            type="number"
            min="0"
            max="2000"
            step="1"
            tabular-nums
            data-testid="flow-speed-input"
            :disabled="!flowConfigEnabled"
            :aria-label="follow ? msg.maxSpeedLabel : msg.speedLabel"
            :model-value="flowSpeed.value.value"
            @update:model-value="flowSpeed.onInput($event)"
            @blur="flowSpeed.onBlur"
            @keydown="flowSpeed.onKeydown"
          >
            <template #suffix>px/s</template>
          </Input>
        </div>
        <p :class="ui.helperText">{{ msg.speedValueHint }}</p>
      </section>

      <!-- 3. Visual Style & Direction -->
      <section class="ek-motion-section" data-testid="pipe-flow-style-section">
        <div class="ek-motion-section-title">{{ labels.flowStyle }}</div>

        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-flow-style-kind">{{
            labels.flowStyle
          }}</label>
          <Select
            :model-value="flowStyle.kind"
            :disabled="!flowConfigEnabled"
            @update:model-value="selectFlowKind"
          >
            <SelectTrigger
              id="ek-flow-style-kind"
              size="sm"
              name="flowStyle"
              data-testid="flow-style-select"
              :aria-label="labels.flowStyle"
            >
              <SelectValue>{{ currentFlowKindLabel }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="kind in flowKinds" :key="kind" :value="kind">
                {{ labels[kind === "pulse" ? "flowPulse" : kind] }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field">
          <span class="ek-motion-field-label">{{ labels.color }}</span>
          <ColorSwatchInput
            size="sm"
            :model-value="flowStyle.color"
            :disabled="!flowConfigEnabled"
            :aria-label="labels.color"
            data-testid="flow-color-input"
            @update:model-value="patchStyle({ color: $event })"
          />
        </div>

        <div
          v-if="!geometry.flowBinding && geometry.flowSpeedMode !== 'signed'"
          class="ek-motion-row-toggle"
        >
          <span class="ek-motion-row-toggle-label">{{ labels.flowReverse }}</span>
          <Switch
            size="sm"
            :model-value="Boolean(flowStyle.reverse)"
            :disabled="!flowConfigEnabled"
            :aria-label="labels.flowReverse"
            data-testid="flow-reverse-switch"
            @update:model-value="patchStyle({ reverse: $event })"
          />
        </div>
      </section>
    </template>

    <!-- Advanced Settings Collapsible Slot: Stroke Width & Dash Spacing -->
    <template v-if="geometry" #advanced>
      <div class="ek-motion-grid-2">
        <div v-for="{ key, field, draft } in styleDrafts" :key="key" class="ek-motion-field">
          <label class="ek-motion-field-label" :for="'ek-flow-geom-' + key">
            {{ labels[key] }}
          </label>
          <Input
            :id="'ek-flow-geom-' + key"
            size="sm"
            type="number"
            step="any"
            tabular-nums
            :min="field.value.min"
            :max="field.value.max"
            :disabled="!flowConfigEnabled"
            :invalid="pathValue(field.value, draft.value.value) === null"
            :data-testid="'flow-style-' + key"
            :model-value="draft.value.value"
            @update:model-value="draft.onInput($event)"
            @blur="draft.onBlur"
            @keydown="draft.onKeydown"
          >
            <template #suffix>px</template>
          </Input>
        </div>
      </div>
    </template>
  </MotionRuleDetailLayout>
</template>
