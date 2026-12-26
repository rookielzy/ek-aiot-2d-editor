<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { AlertCircle } from "@lucide/vue";
import {
  buildTravelRule,
  createSetTravelCommand,
  createTravelDraft,
  listTravelEditorOptions,
  type NodeInstance,
  type PipeDataFieldBinding,
  type TravelDraft,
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

const NONE_OPTION = "__none__";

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
const mp = computed(() => runtime.messages.motionPanel);

const options = computed(() => {
  void store.documentRevision;
  return listTravelEditorOptions(store.document);
});

const saved = computed(() => props.node.motion?.travel);
const draft = reactive<TravelDraft>(createTravelDraft(store.document, props.node.id));
let lastCommittedKey = JSON.stringify(saved.value ?? null);

watch(saved, (next) => {
  const key = JSON.stringify(next ?? null);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  Object.assign(draft, createTravelDraft(store.document, props.node.id));
});

const validation = computed(() => buildTravelRule(draft, saved.value));

function commitDraft(): void {
  if (!props.editable) return;
  const result = buildTravelRule(draft, saved.value);
  if (!result.ok) return;
  const key = JSON.stringify(result.rule);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  store.executeMotionCommand(createSetTravelCommand(props.node.id, result.rule));
}

function patchDraft(patch: Partial<TravelDraft>): void {
  if (!props.editable) return;
  Object.assign(draft, patch);
  if (patch.pathId) draft.pathMissing = false;
  commitDraft();
}

function handleDataPickerChange(binding: PipeDataFieldBinding | null): void {
  if (!props.editable) return;
  if (!binding) {
    patchDraft({ connectionId: "", deviceId: "", propertyId: "" });
    return;
  }
  patchDraft({
    connectionId: binding.connectionId,
    deviceId: binding.deviceId,
    propertyId: binding.propertyId,
  });
}

const currentPickerBinding = computed<PipeDataFieldBinding | undefined>(() =>
  draft.connectionId && draft.deviceId && draft.propertyId
    ? {
        connectionId: draft.connectionId,
        deviceId: draft.deviceId,
        propertyId: draft.propertyId,
      }
    : undefined,
);
</script>

<template>
  <MotionRuleDetailLayout
    :detail="props.detail"
    :editable="props.editable"
    :show-unbound-guidance="props.showUnboundGuidance"
    :can-use-independent-source="draft.mode === 'measured'"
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
    <section class="ek-motion-section" data-testid="travel-core-section">
      <p :class="ui.helperText">{{ mp.travelHint }}</p>

      <!-- Mode Segmented Control -->
      <div class="ek-motion-field">
        <span class="ek-motion-field-label">{{ mp.travelModeLabel }}</span>
        <div
          class="ek-motion-segmented ek-motion-segmented--2"
          role="radiogroup"
          :aria-label="mp.travelModeLabel"
          data-testid="travel-mode-segmented"
        >
          <button
            type="button"
            role="radio"
            class="ek-motion-segmented-btn"
            :disabled="!props.editable"
            :aria-checked="draft.mode === 'measured'"
            data-testid="travel-mode-measured"
            @click="patchDraft({ mode: 'measured' })"
          >
            {{ mp.travelModeMeasured }}
          </button>
          <button
            type="button"
            role="radio"
            class="ek-motion-segmented-btn"
            :disabled="!props.editable"
            :aria-checked="draft.mode === 'demo'"
            data-testid="travel-mode-demo"
            @click="patchDraft({ mode: 'demo' })"
          >
            {{ mp.travelModeDemo }}
          </button>
        </div>
      </div>

      <!-- Reference Path -->
      <div class="ek-motion-field">
        <label class="ek-motion-field-label" for="ek-travel-path">{{ mp.travelPathLabel }}</label>
        <Select
          :model-value="draft.pathId || NONE_OPTION"
          :disabled="!props.editable || !options.pathNodes.length"
          @update:model-value="
            patchDraft({ pathId: String($event) === NONE_OPTION ? '' : String($event) })
          "
        >
          <SelectTrigger
            id="ek-travel-path"
            size="sm"
            name="travelPath"
            data-testid="travel-path-select"
            :aria-label="mp.travelPathLabel"
          >
            <SelectValue :placeholder="mp.selectPlaceholder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem :value="NONE_OPTION">
              {{
                draft.pathMissing
                  ? `${mp.travelMissingPath} · ${saved?.pathId ?? "—"}`
                  : mp.selectPlaceholder
              }}
            </SelectItem>
            <SelectItem
              v-for="pathNode in options.pathNodes"
              :key="pathNode.id"
              :value="pathNode.id"
            >
              {{ pathNode.name }} · {{ pathNode.id }}
            </SelectItem>
          </SelectContent>
        </Select>
        <p v-if="!options.pathNodes.length" :class="ui.helperText">{{ mp.travelNoPathsHint }}</p>
      </div>

      <!-- Demo Mode Parameters -->
      <template v-if="draft.mode === 'demo'">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-travel-dur">
            {{ mp.travelDurationLabel }}
          </label>
          <Input
            id="ek-travel-dur"
            size="sm"
            type="number"
            min="100"
            max="86400000"
            step="100"
            tabular-nums
            name="travelDuration"
            data-testid="travel-duration-input"
            :disabled="!props.editable"
            :model-value="String(draft.durationMs)"
            @update:model-value="patchDraft({ durationMs: Number($event) })"
          >
            <template #suffix>ms</template>
          </Input>
        </div>

        <div class="ek-motion-row-toggle">
          <span class="ek-motion-row-toggle-label">{{ mp.travelLoopLabel }}</span>
          <Switch
            size="sm"
            :model-value="draft.loop"
            :disabled="!props.editable"
            :aria-label="mp.travelLoopLabel"
            data-testid="travel-loop-switch"
            @update:model-value="patchDraft({ loop: $event })"
          />
        </div>
      </template>

      <!-- Measured Mode Parameters -->
      <template v-else>
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-travel-prop">
              {{ mp.travelFieldLabel }}
            </label>
            <Input
              id="ek-travel-prop"
              size="sm"
              name="travelProperty"
              data-testid="travel-property-input"
              :disabled="!props.editable"
              :invalid="!draft.propertyId.trim()"
              :model-value="draft.propertyId"
              @update:model-value="patchDraft({ propertyId: $event })"
            />
          </div>
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-travel-max">
              {{ mp.travelMaxLabel }}
            </label>
            <Input
              id="ek-travel-max"
              size="sm"
              type="number"
              min="0.0001"
              step="any"
              tabular-nums
              name="travelMax"
              data-testid="travel-max-input"
              :disabled="!props.editable"
              :invalid="!(Number.isFinite(draft.max) && draft.max > 0)"
              :model-value="String(draft.max)"
              @update:model-value="patchDraft({ max: Number($event) })"
            />
          </div>
        </div>
      </template>

      <div class="ek-motion-row-toggle">
        <span class="ek-motion-row-toggle-label">{{ mp.travelFollowLabel }}</span>
        <Switch
          size="sm"
          :model-value="draft.follow"
          :disabled="!props.editable"
          :aria-label="mp.travelFollowLabel"
          data-testid="travel-follow-switch"
          @update:model-value="patchDraft({ follow: $event })"
        />
      </div>
    </section>

    <div v-if="!validation.ok" class="ek-motion-inline-alert" role="alert">
      <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{{ mp.syncPendingNotice }}</span>
    </div>

    <!-- Advanced Settings Collapsible Slot: Offset, Endpoint, Cross-device Source -->
    <template #advanced>
      <div class="ek-motion-field">
        <label class="ek-motion-field-label" for="ek-travel-offset">{{
          mp.travelOffsetLabel
        }}</label>
        <Input
          id="ek-travel-offset"
          size="sm"
          type="number"
          min="-100000"
          max="100000"
          step="any"
          tabular-nums
          name="travelOffset"
          data-testid="travel-offset-input"
          :disabled="!props.editable"
          :model-value="String(draft.offset)"
          @update:model-value="patchDraft({ offset: Number($event) })"
        >
          <template #suffix>px</template>
        </Input>
      </div>

      <div class="ek-motion-field">
        <div class="ek-motion-field-label">
          <span>{{ mp.travelEndLabel }}</span>
          <span class="tabular-nums">{{ draft.end }}%</span>
        </div>
        <div class="ek-motion-slider-row">
          <Slider
            :model-value="[
              Math.min(100, Math.max(0, Number.isFinite(draft.end) ? draft.end : 100)),
            ]"
            :min="0"
            :max="100"
            :step="1"
            :disabled="!props.editable"
            :aria-label="mp.travelEndLabel"
            @update:model-value="if ($event?.length) patchDraft({ end: $event[0]! });"
          />
          <Input
            size="sm"
            type="number"
            min="0"
            max="100"
            step="any"
            tabular-nums
            class="w-16"
            name="travelEnd"
            :disabled="!props.editable"
            :model-value="String(draft.end)"
            @update:model-value="patchDraft({ end: Number($event) })"
          />
        </div>
      </div>

      <template v-if="draft.mode === 'measured'">
        <Separator />
        <div class="flex flex-col gap-2" data-testid="independent-source-section">
          <div class="ek-motion-section-title">{{ mp.independentSourceLabel }}</div>
          <div class="ek-motion-grid-2">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-travel-conn">
                {{ mp.travelConnectionLabel }}
              </label>
              <Select
                :model-value="draft.connectionId || NONE_OPTION"
                :disabled="!props.editable || !options.connections.length"
                @update:model-value="
                  patchDraft({
                    connectionId: String($event) === NONE_OPTION ? '' : String($event),
                  })
                "
              >
                <SelectTrigger
                  id="ek-travel-conn"
                  size="sm"
                  data-testid="travel-connection-select"
                  :aria-label="mp.travelConnectionLabel"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem :value="NONE_OPTION">—</SelectItem>
                  <SelectItem v-for="conn in options.connections" :key="conn.id" :value="conn.id">
                    {{ conn.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-travel-dev">
                {{ mp.travelDeviceLabel }}
              </label>
              <Input
                id="ek-travel-dev"
                size="sm"
                data-testid="travel-device-input"
                :disabled="!props.editable"
                :model-value="draft.deviceId"
                @update:model-value="patchDraft({ deviceId: $event })"
              />
            </div>
          </div>

          <DataFieldPicker
            :key="JSON.stringify(['travel', currentPickerBinding])"
            motion-slot="parameter"
            :editable="props.editable"
            :binding="currentPickerBinding"
            @change="handleDataPickerChange"
          />
        </div>
      </template>
    </template>
  </MotionRuleDetailLayout>
</template>
