<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { AlertCircle } from "@lucide/vue";
import {
  interactionEvents,
  validMotionEvents,
  type MotionEventRule,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { ColorSwatchInput } from "../../../../../components/ui/color-swatch-input";
import { Input } from "../../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../../../../../components/ui/select";
import { Separator } from "../../../../../components/ui/separator";
import { Slider } from "../../../../../components/ui/slider";
import { Switch } from "../../../../../components/ui/switch";
import { useEditorScopedStore } from "../../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

const NONE_OPTION = "__none__";
const SCENE_EVENTS = ["scene-enter", "scene-exit"] as const;
const LIFECYCLE_EVENTS = ["start", "cycle", "complete", "stop"] as const;
const RETRIGGER_POLICIES = ["restart", "smooth", "ignore", "merge", "queue", "parallel"] as const;

const EVENT_TEXT_ZH: Record<MotionEventRule["event"], string> = {
  click: "单击",
  dblclick: "双击",
  enter: "移入",
  leave: "移出",
  press: "按下",
  release: "松开",
  longpress: "长按",
  focus: "聚焦",
  blur: "失焦",
  confirm: "确认",
  "scene-enter": "场景进场",
  "scene-exit": "场景退场",
  start: "开始时",
  cycle: "循环时",
  complete: "完成时",
  stop: "停止时",
  host: "宿主事件",
};

const EVENT_TEXT_EN: Record<MotionEventRule["event"], string> = {
  click: "Click",
  dblclick: "Double click",
  enter: "Pointer enter",
  leave: "Pointer leave",
  press: "Press",
  release: "Release",
  longpress: "Long press",
  focus: "Focus",
  blur: "Blur",
  confirm: "Confirm",
  "scene-enter": "Scene entrance",
  "scene-exit": "Scene exit",
  start: "On start",
  cycle: "On cycle",
  complete: "On complete",
  stop: "On stop",
  host: "Host event",
};

const props = defineProps<{
  node: NodeInstance;
  detail: MotionRuleDetailMeta;
  eventRuleId: string;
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
const mp = computed(() => runtime.messages.motionPanel);
const eventLabels = computed(() => (runtime.locale === "en-US" ? EVENT_TEXT_EN : EVENT_TEXT_ZH));

const savedEvents = computed(() => props.node.motion?.events ?? []);
const savedRule = computed(
  () => savedEvents.value.find((item) => item.id === props.eventRuleId) ?? null,
);

interface EventDraft {
  event: MotionEventRule["event"];
  color: string;
  name: string;
  sourceId: string;
  sourceRuleId: string;
  effect: "none" | "transition" | "sweep";
  target: "body" | "whole" | "text" | "icon";
  delayMs: string;
  fade: boolean;
  slideX: string;
  slideY: string;
  scale: string;
  angle: string;
  width: string;
  intensity: string;
  intervalMs: string;
  maskLeft: string;
  maskTop: string;
  maskRight: string;
  maskBottom: string;
  durationMs: string;
  count: string;
  limit: string;
  retrigger: NonNullable<MotionEventRule["retrigger"]> | "";
}

function toDraft(rule: MotionEventRule | null): EventDraft {
  return {
    event: rule?.event ?? "click",
    color: rule?.color ?? "#2563eb",
    name: rule?.name ?? "",
    sourceId: rule?.sourceId ?? "",
    sourceRuleId: rule?.sourceRuleId ?? "",
    effect: rule?.effect ?? "none",
    target: rule?.target ?? "body",
    delayMs: rule?.delayMs !== undefined ? String(rule.delayMs) : "0",
    fade: rule?.fade ?? true,
    slideX: rule?.slideX !== undefined ? String(rule.slideX) : "0",
    slideY: rule?.slideY !== undefined ? String(rule.slideY) : "0",
    scale: rule?.scale !== undefined ? String(rule.scale) : "1",
    angle: rule?.angle !== undefined ? String(rule.angle) : "45",
    width: rule?.width !== undefined ? String(rule.width) : "48",
    intensity: rule?.intensity !== undefined ? String(rule.intensity) : "0.6",
    intervalMs: rule?.intervalMs !== undefined ? String(rule.intervalMs) : "0",
    maskLeft: rule?.maskLeft !== undefined ? String(rule.maskLeft) : "0",
    maskTop: rule?.maskTop !== undefined ? String(rule.maskTop) : "0",
    maskRight: rule?.maskRight !== undefined ? String(rule.maskRight) : "0",
    maskBottom: rule?.maskBottom !== undefined ? String(rule.maskBottom) : "0",
    durationMs: rule?.durationMs !== undefined ? String(rule.durationMs) : "",
    count: rule?.count !== undefined ? String(rule.count) : "",
    limit: rule?.limit !== undefined ? String(rule.limit) : "",
    retrigger: rule?.retrigger ?? "",
  };
}

const draft = reactive<EventDraft>(toDraft(savedRule.value));
let lastCommittedKey = JSON.stringify(savedRule.value ?? null);

watch(savedRule, (next) => {
  const key = JSON.stringify(next ?? null);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  Object.assign(draft, toDraft(next));
});

const isSceneEvent = computed(() => draft.event === "scene-enter" || draft.event === "scene-exit");
const isLifecycleEvent = computed(() =>
  (LIFECYCLE_EVENTS as readonly string[]).includes(draft.event),
);
const isLocalEvent = computed(() => !isSceneEvent.value && draft.event !== "host");

const otherNodes = computed(() => {
  void store.documentRevision;
  return store.nodes.filter((candidate) => candidate.id !== props.node.id);
});
const sourceMissing = computed(
  () =>
    Boolean(draft.sourceId) && !store.nodes.some((candidate) => candidate.id === draft.sourceId),
);

function parseOptionalInt(raw: string): number | undefined {
  if (!raw.trim()) return undefined;
  const n = Number(raw);
  return Number.isInteger(n) ? n : NaN;
}

function parseOptionalFloat(raw: string): number | undefined {
  if (!raw.trim()) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

function buildRule(): MotionEventRule | null {
  if (!savedRule.value) return null;
  const base: MotionEventRule = {
    id: savedRule.value.id,
    event: draft.event,
    color: draft.color,
    ...(savedRule.value.enabled !== undefined ? { enabled: savedRule.value.enabled } : {}),
  };

  if (draft.event === "host") {
    base.name = draft.name.trim();
  }
  if (isLocalEvent.value && draft.sourceId.trim()) {
    base.sourceId = draft.sourceId.trim();
  }
  if (isLifecycleEvent.value && draft.sourceRuleId.trim()) {
    base.sourceRuleId = draft.sourceRuleId.trim();
  }

  const durationMs = parseOptionalInt(draft.durationMs);
  if (durationMs !== undefined) base.durationMs = durationMs;

  const limit = parseOptionalInt(draft.limit);
  if (limit !== undefined) base.limit = limit;

  if (draft.retrigger) base.retrigger = draft.retrigger;

  if (isSceneEvent.value && draft.effect !== "none") {
    base.effect = draft.effect;
    const delayMs = parseOptionalInt(draft.delayMs);
    if (delayMs !== undefined) base.delayMs = delayMs;
    if (draft.effect === "transition") {
      base.target = draft.target;
      base.fade = draft.fade;
      const sx = parseOptionalInt(draft.slideX);
      const sy = parseOptionalInt(draft.slideY);
      const sc = parseOptionalFloat(draft.scale);
      if (sx !== undefined) base.slideX = sx;
      if (sy !== undefined) base.slideY = sy;
      if (sc !== undefined) base.scale = sc;
      base.count = 1;
    } else {
      base.target = "body";
      const angle = parseOptionalInt(draft.angle);
      const width = parseOptionalInt(draft.width);
      const intensity = parseOptionalFloat(draft.intensity);
      const intervalMs = parseOptionalInt(draft.intervalMs);
      const ml = parseOptionalInt(draft.maskLeft);
      const mt = parseOptionalInt(draft.maskTop);
      const mr = parseOptionalInt(draft.maskRight);
      const mb = parseOptionalInt(draft.maskBottom);
      if (angle !== undefined) base.angle = angle;
      if (width !== undefined) base.width = width;
      if (intensity !== undefined) base.intensity = intensity;
      if (intervalMs !== undefined) base.intervalMs = intervalMs;
      if (ml !== undefined) base.maskLeft = ml;
      if (mt !== undefined) base.maskTop = mt;
      if (mr !== undefined) base.maskRight = mr;
      if (mb !== undefined) base.maskBottom = mb;
      const count = parseOptionalInt(draft.count);
      if (count !== undefined) base.count = count;
    }
  } else {
    const count = parseOptionalInt(draft.count);
    if (count !== undefined) base.count = count;
  }

  const nextList = savedEvents.value.map((item) => (item.id === base.id ? base : item));
  return validMotionEvents(nextList) ? base : null;
}

const isValid = computed(() => buildRule() !== null);

function patchDraft(patch: Partial<EventDraft>): void {
  if (!props.editable) return;
  Object.assign(draft, patch);
  if (patch.event && !["scene-enter", "scene-exit"].includes(patch.event)) {
    draft.effect = "none";
  }
  const built = buildRule();
  if (!built) return;
  const key = JSON.stringify(built);
  if (key === lastCommittedKey) return;
  lastCommittedKey = key;
  const nextList = savedEvents.value.map((item) => (item.id === built.id ? built : item));
  store.setMotionEvents(props.node.id, nextList);
}

const retriggerLabelMap = computed<Record<(typeof RETRIGGER_POLICIES)[number], string>>(() => ({
  restart: mp.value.eventRetriggerRestart,
  smooth: mp.value.eventRetriggerSmooth,
  ignore: mp.value.eventRetriggerIgnore,
  merge: mp.value.eventRetriggerMerge,
  queue: mp.value.eventRetriggerQueue,
  parallel: mp.value.eventRetriggerParallel,
}));

const intensityNum = computed(() => {
  const n = Number(draft.intensity);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.6;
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
    <template v-if="savedRule">
      <section class="ek-motion-section" data-testid="event-core-section">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-event-trigger">
            {{ mp.eventTriggerLabel }}
          </label>
          <Select
            :model-value="draft.event"
            :disabled="!props.editable"
            @update:model-value="patchDraft({ event: String($event) as MotionEventRule['event'] })"
          >
            <SelectTrigger
              id="ek-event-trigger"
              size="sm"
              name="eventTrigger"
              data-testid="event-trigger-select"
              :aria-label="mp.eventTriggerLabel"
            >
              <SelectValue>{{ eventLabels[draft.event] }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>{{ mp.eventGroupInteraction }}</SelectLabel>
                <SelectItem v-for="ev in interactionEvents" :key="ev" :value="ev">
                  {{ eventLabels[ev] }}
                </SelectItem>
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>{{ mp.eventGroupScene }}</SelectLabel>
                <SelectItem v-for="ev in SCENE_EVENTS" :key="ev" :value="ev">
                  {{ eventLabels[ev] }}
                </SelectItem>
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>{{ mp.eventGroupLifecycle }}</SelectLabel>
                <SelectItem v-for="ev in LIFECYCLE_EVENTS" :key="ev" :value="ev">
                  {{ eventLabels[ev] }}
                </SelectItem>
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>{{ mp.eventGroupHost }}</SelectLabel>
                <SelectItem value="host">{{ eventLabels.host }}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <div v-if="draft.event === 'host'" class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-event-name">{{ mp.eventNameLabel }}</label>
          <Input
            id="ek-event-name"
            size="sm"
            name="eventName"
            data-testid="event-name-input"
            :disabled="!props.editable"
            :invalid="!draft.name.trim()"
            :model-value="draft.name"
            @update:model-value="patchDraft({ name: $event })"
          />
        </div>

        <div v-if="isSceneEvent" class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-event-effect">
            {{ mp.eventEffectLabel }}
          </label>
          <Select
            :model-value="draft.effect"
            :disabled="!props.editable"
            @update:model-value="patchDraft({ effect: String($event) as EventDraft['effect'] })"
          >
            <SelectTrigger
              id="ek-event-effect"
              size="sm"
              data-testid="event-effect-select"
              :aria-label="mp.eventEffectLabel"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{{ mp.eventEffectNone }}</SelectItem>
              <SelectItem value="transition">{{ mp.eventEffectTransition }}</SelectItem>
              <SelectItem value="sweep">{{ mp.eventEffectSweep }}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field">
          <span class="ek-motion-field-label">{{ mp.eventColorLabel }}</span>
          <ColorSwatchInput
            size="sm"
            :model-value="draft.color"
            :disabled="!props.editable"
            :aria-label="mp.eventColorLabel"
            data-testid="event-color-input"
            @update:model-value="patchDraft({ color: $event })"
          />
        </div>

        <!-- Transition effect controls -->
        <template v-if="isSceneEvent && draft.effect === 'transition'">
          <div class="ek-motion-row-toggle">
            <span class="ek-motion-row-toggle-label">{{ mp.eventFadeLabel }}</span>
            <Switch
              size="sm"
              :model-value="draft.fade"
              :disabled="!props.editable"
              :aria-label="mp.eventFadeLabel"
              @update:model-value="patchDraft({ fade: $event })"
            />
          </div>
          <div class="ek-motion-grid-2">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-ev-sx">{{ mp.eventSlideXLabel }}</label>
              <Input
                id="ek-ev-sx"
                size="sm"
                type="number"
                step="1"
                tabular-nums
                :disabled="!props.editable"
                :model-value="draft.slideX"
                @update:model-value="patchDraft({ slideX: $event })"
              >
                <template #suffix>px</template>
              </Input>
            </div>
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-ev-sy">{{ mp.eventSlideYLabel }}</label>
              <Input
                id="ek-ev-sy"
                size="sm"
                type="number"
                step="1"
                tabular-nums
                :disabled="!props.editable"
                :model-value="draft.slideY"
                @update:model-value="patchDraft({ slideY: $event })"
              >
                <template #suffix>px</template>
              </Input>
            </div>
            <div class="ek-motion-field col-span-2">
              <label class="ek-motion-field-label" for="ek-ev-scale">{{
                mp.eventScaleLabel
              }}</label>
              <Input
                id="ek-ev-scale"
                size="sm"
                type="number"
                min="0"
                max="10"
                step="0.05"
                tabular-nums
                :disabled="!props.editable"
                :model-value="draft.scale"
                @update:model-value="patchDraft({ scale: $event })"
              />
            </div>
          </div>
        </template>

        <!-- Sweep effect controls -->
        <template v-else-if="isSceneEvent && draft.effect === 'sweep'">
          <div class="ek-motion-grid-2">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-ev-angle">{{
                mp.eventAngleLabel
              }}</label>
              <Input
                id="ek-ev-angle"
                size="sm"
                type="number"
                min="-360"
                max="360"
                step="1"
                tabular-nums
                :disabled="!props.editable"
                :model-value="draft.angle"
                @update:model-value="patchDraft({ angle: $event })"
              >
                <template #suffix>°</template>
              </Input>
            </div>
            <div class="ek-motion-field">
              <label class="ek-motion-field-label" for="ek-ev-width">{{
                mp.eventWidthLabel
              }}</label>
              <Input
                id="ek-ev-width"
                size="sm"
                type="number"
                min="1"
                max="4096"
                step="1"
                tabular-nums
                :disabled="!props.editable"
                :model-value="draft.width"
                @update:model-value="patchDraft({ width: $event })"
              >
                <template #suffix>px</template>
              </Input>
            </div>
          </div>
          <div class="ek-motion-field">
            <div class="ek-motion-field-label">
              <span>{{ mp.eventIntensityLabel }}</span>
              <span class="tabular-nums">{{ draft.intensity }}</span>
            </div>
            <Slider
              :model-value="[intensityNum]"
              :min="0"
              :max="1"
              :step="0.05"
              :disabled="!props.editable"
              :aria-label="mp.eventIntensityLabel"
              @update:model-value="
                if ($event?.length) patchDraft({ intensity: String($event[0]!) });
              "
            />
          </div>
        </template>

        <!-- Duration & Count -->
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-ev-dur">{{ mp.eventDurationLabel }}</label>
            <Input
              id="ek-ev-dur"
              size="sm"
              type="number"
              min="100"
              max="60000"
              step="50"
              tabular-nums
              data-testid="event-duration-input"
              :disabled="!props.editable"
              placeholder="600"
              :model-value="draft.durationMs"
              @update:model-value="patchDraft({ durationMs: $event })"
            >
              <template #suffix>ms</template>
            </Input>
          </div>
          <div v-if="!(isSceneEvent && draft.effect === 'transition')" class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-ev-count">{{ mp.eventCountLabel }}</label>
            <Input
              id="ek-ev-count"
              size="sm"
              type="number"
              min="1"
              max="10"
              step="1"
              tabular-nums
              data-testid="event-count-input"
              :disabled="!props.editable"
              placeholder="1"
              :model-value="draft.count"
              @update:model-value="patchDraft({ count: $event })"
            />
          </div>
        </div>

        <p :class="ui.helperText">{{ mp.openMotionManagerHint }}</p>
      </section>

      <div v-if="!isValid" class="ek-motion-inline-alert" role="alert">
        <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{{ mp.syncPendingNotice }}</span>
      </div>
    </template>

    <!-- Advanced Settings Collapsible Slot -->
    <template v-if="savedRule" #advanced>
      <template v-if="isLocalEvent">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-ev-source">{{ mp.eventSourceLabel }}</label>
          <Select
            :model-value="draft.sourceId || NONE_OPTION"
            :disabled="!props.editable"
            @update:model-value="
              patchDraft({ sourceId: String($event) === NONE_OPTION ? '' : String($event) })
            "
          >
            <SelectTrigger
              id="ek-ev-source"
              size="sm"
              data-testid="event-source-select"
              :aria-label="mp.eventSourceLabel"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="NONE_OPTION">{{ mp.eventSourceSelf }}</SelectItem>
              <SelectItem v-if="sourceMissing" :value="draft.sourceId">
                {{ draft.sourceId }}
              </SelectItem>
              <SelectItem v-for="other in otherNodes" :key="other.id" :value="other.id">
                {{ other.name }} · {{ other.id }}
              </SelectItem>
            </SelectContent>
          </Select>
          <div v-if="sourceMissing" class="ek-motion-inline-alert" role="alert">
            <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{{ mp.eventSourceMissing }}</span>
          </div>
        </div>

        <div v-if="isLifecycleEvent" class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-ev-srcrule">
            {{ mp.eventSourceRuleLabel }}
          </label>
          <Input
            id="ek-ev-srcrule"
            size="sm"
            :disabled="!props.editable"
            :model-value="draft.sourceRuleId"
            @update:model-value="patchDraft({ sourceRuleId: $event })"
          />
        </div>
        <Separator />
      </template>

      <template v-if="isSceneEvent && draft.effect !== 'none'">
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-ev-delay">{{ mp.eventDelayLabel }}</label>
            <Input
              id="ek-ev-delay"
              size="sm"
              type="number"
              min="0"
              max="60000"
              step="50"
              tabular-nums
              :disabled="!props.editable"
              :model-value="draft.delayMs"
              @update:model-value="patchDraft({ delayMs: $event })"
            >
              <template #suffix>ms</template>
            </Input>
          </div>
          <div v-if="draft.effect === 'transition'" class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-ev-target">
              {{ mp.eventTargetLabel }}
            </label>
            <Select
              :model-value="draft.target"
              :disabled="!props.editable"
              @update:model-value="patchDraft({ target: String($event) as EventDraft['target'] })"
            >
              <SelectTrigger id="ek-ev-target" size="sm" :aria-label="mp.eventTargetLabel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="body">{{ mp.eventTargetBody }}</SelectItem>
                <SelectItem value="whole">{{ mp.eventTargetWhole }}</SelectItem>
                <SelectItem value="text">{{ mp.eventTargetText }}</SelectItem>
                <SelectItem value="icon">{{ mp.eventTargetIcon }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div v-else class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-ev-interval">
              {{ mp.eventIntervalLabel }}
            </label>
            <Input
              id="ek-ev-interval"
              size="sm"
              type="number"
              min="0"
              max="60000"
              step="50"
              tabular-nums
              :disabled="!props.editable"
              :model-value="draft.intervalMs"
              @update:model-value="patchDraft({ intervalMs: $event })"
            >
              <template #suffix>ms</template>
            </Input>
          </div>
        </div>

        <div v-if="draft.effect === 'sweep'" class="ek-motion-field">
          <span class="ek-motion-field-label">{{ mp.eventMaskLabel }}</span>
          <div class="ek-motion-grid-2">
            <Input
              size="sm"
              type="number"
              min="0"
              max="99"
              tabular-nums
              :disabled="!props.editable"
              :model-value="draft.maskLeft"
              @update:model-value="patchDraft({ maskLeft: $event })"
            >
              <template #prefix>L</template>
            </Input>
            <Input
              size="sm"
              type="number"
              min="0"
              max="99"
              tabular-nums
              :disabled="!props.editable"
              :model-value="draft.maskRight"
              @update:model-value="patchDraft({ maskRight: $event })"
            >
              <template #prefix>R</template>
            </Input>
            <Input
              size="sm"
              type="number"
              min="0"
              max="99"
              tabular-nums
              :disabled="!props.editable"
              :model-value="draft.maskTop"
              @update:model-value="patchDraft({ maskTop: $event })"
            >
              <template #prefix>T</template>
            </Input>
            <Input
              size="sm"
              type="number"
              min="0"
              max="99"
              tabular-nums
              :disabled="!props.editable"
              :model-value="draft.maskBottom"
              @update:model-value="patchDraft({ maskBottom: $event })"
            >
              <template #prefix>B</template>
            </Input>
          </div>
        </div>
        <Separator />
      </template>

      <div class="ek-motion-grid-2">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-ev-retrigger">
            {{ mp.eventRetriggerLabel }}
          </label>
          <Select
            :model-value="draft.retrigger || NONE_OPTION"
            :disabled="!props.editable"
            @update:model-value="
              patchDraft({
                retrigger:
                  String($event) === NONE_OPTION ? '' : (String($event) as EventDraft['retrigger']),
              })
            "
          >
            <SelectTrigger
              id="ek-ev-retrigger"
              size="sm"
              data-testid="event-retrigger-select"
              :aria-label="mp.eventRetriggerLabel"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="NONE_OPTION">—</SelectItem>
              <SelectItem v-for="policy in RETRIGGER_POLICIES" :key="policy" :value="policy">
                {{ retriggerLabelMap[policy] }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-ev-limit">{{ mp.eventLimitLabel }}</label>
          <Input
            id="ek-ev-limit"
            size="sm"
            type="number"
            min="1"
            max="8"
            step="1"
            tabular-nums
            data-testid="event-limit-input"
            :disabled="!props.editable"
            :model-value="draft.limit"
            @update:model-value="patchDraft({ limit: $event })"
          />
        </div>
      </div>
    </template>
  </MotionRuleDetailLayout>
</template>
