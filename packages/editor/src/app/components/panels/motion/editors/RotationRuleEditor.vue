<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import {
  AlertCircle,
  AlertTriangle,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Zap,
} from "@lucide/vue";
import {
  DEFAULT_ROTATION,
  MOTION_PREVIEW_SCOPES,
  ROTATION_LIMITS,
  compileConditions,
  conditionValue,
  convertSpeed,
  decodeRotationDraft,
  feedbackPending,
  getNodeDeviceBinding,
  hasExternalPivot,
  isIllustrativeRotation,
  pivotControls,
  resolvePartMaterial,
  restoredPumpRule,
  rotationDraftValues,
  rotationFeedbackOptions,
  rotationFormFields,
  rotationLimitSamples,
  rotationUsesSampleFeedback,
  rotationWithSpeed,
  rotorLabels,
  startConditions,
  triggerChoices,
  triggerForm,
  updatePolicy,
  type ConditionDraft,
  type DataParameterValue,
  type MotionPreview,
  type NodeInstance,
  type PipeDataFieldBinding,
  type PolicyRow,
  type RotationDraftValues,
  type RotationRule,
  type TemporalTrigger,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../../components/ui/badge";
import { Button } from "../../../../../components/ui/button";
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
import { useDeviceEndpoint } from "../../../../composables/useDeviceEndpoint";
import { editorUiClassNames as ui } from "../../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../../editorUiRuntimeContext";
import { motionNavigationKey } from "../../../../rotationEditor";
import DataFieldPicker from "../../node/DataFieldPicker.vue";
import IllustrationBlockedNotice from "../../node/IllustrationBlockedNotice.vue";
import PolicyFields from "../../node/PolicyFields.vue";
import ConditionBuilderDialog from "../ConditionBuilderDialog.vue";
import MappingCurveDialog from "../MappingCurveDialog.vue";
import MotionRuleDetailLayout from "../MotionRuleDetailLayout.vue";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "../motionUiHelpers";

const EMPTY_VALUE = EMPTY_SELECT_VALUE;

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
  "update:previewRate": [rate: MotionPreviewRate];
  focusFieldHandled: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const nav = inject(motionNavigationKey, null);
const msg = computed(() => runtime.messages.sidebar);
const labels = computed(() => msg.value.rotationFeedback);
const mp = computed(() => runtime.messages.motionPanel);

const layoutRef = ref<{ openAdvanced: (field?: string) => void } | null>(null);
const saved = computed(() => props.node.motion?.rotation);
const binding = computed(() =>
  getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id),
);
const sourceMaterial = computed(() =>
  store.materials.find((item) => item.type === props.node.type),
);
const resolvedMaterial = computed(() =>
  resolvePartMaterial(props.node, sourceMaterial.value, store.materials),
);
const impellerPart = computed(() => resolvedMaterial.value?.impeller);

const draft = shallowRef<RotationDraftValues>(rotationDraftValues(saved.value ?? DEFAULT_ROTATION));
let lastCommittedKey = JSON.stringify(saved.value ?? null);

// Track whether the previous committed rule was pending so transitioning to ready auto-enables cleanly.
const wasPendingOnLoad = ref(
  Boolean(
    saved.value &&
    !saved.value.enabled &&
    (feedbackPending(saved.value.feedback, Boolean(binding.value)) ||
      (saved.value.target?.kind === "valve" &&
        saved.value.parameter?.source === "linear" &&
        !saved.value.parameter.propertyId)),
  ),
);

watch(saved, (next) => {
  const nextKey = JSON.stringify(next ?? null);
  if (nextKey === lastCommittedKey) return;
  lastCommittedKey = nextKey;
  if (!next) return;
  const preservedUnit = draft.value.speedUnit;
  const fresh = rotationDraftValues(next);
  if (preservedUnit !== "perMinute" && !next.parameter) {
    fresh.speedUnit = preservedUnit;
    fresh.rpm = convertSpeed(rotationDraftValues(next), preservedUnit);
  }
  draft.value = fresh;
  wasPendingOnLoad.value =
    !next.enabled &&
    (feedbackPending(next.feedback, Boolean(binding.value)) ||
      (next.target?.kind === "valve" &&
        next.parameter?.source === "linear" &&
        !next.parameter.propertyId));
});

const conditionDialogOpen = ref(false);
const mappingDialogTarget = ref<"parameter" | "direction" | null>(null);

// Preview-specific controls owned by RotationRuleEditor
const previewScope = ref<MotionPreview["scope"]>("rule");
const previewPaused = ref(false);
const previewFeedbackSample = ref<string>("true");
const previewLimitSample = ref<string>("openLimit");
const previewNumericSample = ref<string>("50");
const previewDirectionSample = ref<string>("1");

const endpoint = {
  service: computed(() => runtime.dataSources?.service),
  revision: computed(() => runtime.dataSources?.revision ?? "0:0"),
};
const independentFeedback = computed(() => draft.value.feedback?.device);
const isNumeric = computed(() => draft.value.parameterSource !== "constant");

const remoteEndpoint = useDeviceEndpoint(
  endpoint,
  () =>
    props.editable && independentFeedback.value
      ? store.dataSources.connections[independentFeedback.value.connectionId]
      : undefined,
  "deviceRealtime",
);
const localEndpoint = useDeviceEndpoint(
  endpoint,
  () =>
    props.editable &&
    ((draft.value.feedback && !independentFeedback.value) ||
      (isNumeric.value && !draft.value.parameterDevice)) &&
    binding.value
      ? store.dataSources.connections[binding.value.connectionId]
      : undefined,
  "deviceRealtime",
);

const options = computed(() => {
  const source = binding.value;
  const sample = source && runtime.dataSources?.service.getEditRealtimeSample(source.connectionId);
  const records = localEndpoint.value?.ok ? localEndpoint.value.records : sample?.records;
  const local = rotationFeedbackOptions(
    records?.find((item) => item.deviceId === source?.deviceId),
    draft.value.feedback,
    runtime.messages.dataSources.runningStatusLabel,
    draft.value.parameterField,
  );
  const device = independentFeedback.value;
  if (!device) return local;
  const other = remoteEndpoint.value?.ok
    ? remoteEndpoint.value.records
    : runtime.dataSources?.service.getEditRealtimeSample(device.connectionId)?.records;
  return {
    ...rotationFeedbackOptions(
      other?.find((item) => item.deviceId === device.deviceId),
      draft.value.feedback,
      runtime.messages.dataSources.runningStatusLabel,
    ),
    numericFields: local.numericFields,
  };
});

const fields = computed(() =>
  rotationFormFields(
    draft.value,
    options.value,
    labels.value,
    props.node.type,
    runtime.dataSources?.service,
    impellerPart.value,
  ),
);

const pivot = computed(() =>
  pivotControls(
    draft.value,
    props.node.visual,
    resolvedMaterial.value?.[draft.value.target?.kind === "valve" ? "valveHandle" : "impeller"],
  ),
);

const restorePresetRule = computed(() =>
  restoredPumpRule(impellerPart.value, saved.value, Boolean(binding.value)),
);

const driverMode = computed<"feedback" | "numeric" | "conditions" | "auto">(() => {
  if (draft.value.conditions) return "conditions";
  if (draft.value.feedback) return "feedback";
  if (draft.value.parameterSource !== "constant") return "numeric";
  return "auto";
});

const isValve = computed(() => draft.value.target?.kind === "valve");
const isMarker = computed(() => draft.value.target?.kind === "marker");
const isValveLimits = computed(
  () => draft.value.target?.kind === "valve" && draft.value.target.mode === "limits",
);
const isIllustrative = computed(() => {
  const current = saved.value;
  return current ? isIllustrativeRotation(current) : false;
});
const isPending = computed(
  () =>
    feedbackPending(draft.value.feedback, Boolean(binding.value)) ||
    (isNumeric.value && !binding.value && !draft.value.parameterDevice) ||
    (isValve.value && !draft.value.parameterField),
);

const speedUnitSuffix = computed(() => {
  if (draft.value.speedUnit === "rps") return "rps";
  if (draft.value.speedUnit === "seconds") return "s";
  return "rpm";
});

const speedNumericValue = computed(() => {
  const n = Number(draft.value.rpm);
  return Number.isFinite(n) && n >= 0 ? n : 0;
});

const sliderMax = computed(() => {
  if (draft.value.speedUnit === "rps") return Math.max(5, Math.ceil(speedNumericValue.value));
  if (draft.value.speedUnit === "seconds") return Math.max(30, Math.ceil(speedNumericValue.value));
  return Math.max(120, Math.ceil(saved.value?.rpm ?? 0));
});

const sliderStep = computed(() => (draft.value.speedUnit === "perMinute" ? 1 : 0.1));

// Split controls cleanly between core path and advanced path
const CORE_CONTROL_KEYS = new Set([
  "rotationTarget",
  "parameterSource",
  "angle",
  "parameterField",
  "closedField",
  "inputStart",
  "inputEnd",
  "outputStart",
  "outputEnd",
  "curvePoints",
  "steps",
  "follow",
  "followMs",
]);
const DIRECTION_CONTROL_KEYS = new Set([
  "directionSource",
  "directionPoints",
  "directionLinear",
  "directionSteps",
]);

const parameterCoreControls = computed(() =>
  fields.value.controls.filter((item) => CORE_CONTROL_KEYS.has(item.key)),
);
const directionAdvancedControls = computed(() =>
  fields.value.controls.filter((item) => DIRECTION_CONTROL_KEYS.has(item.key)),
);

const showSpeedInputs = computed(
  () =>
    !isMarker.value &&
    !isValve.value &&
    draft.value.rotationTarget === "rpm" &&
    draft.value.parameterSource === "constant",
);
const showConstantDirection = computed(
  () =>
    !isMarker.value &&
    !isValve.value &&
    draft.value.rotationTarget === "rpm" &&
    draft.value.directionSource === "constant",
);
const showSpeedCoreSection = computed(
  () => showSpeedInputs.value || showConstantDirection.value || Boolean(restorePresetRule.value),
);
const showParameterInCore = computed(
  () =>
    !isMarker.value &&
    (isValve.value ||
      driverMode.value === "numeric" ||
      (driverMode.value === "auto" && draft.value.rotationTarget === "angle")),
);
const showParameterInAdvanced = computed(
  () =>
    !isMarker.value &&
    !isValve.value &&
    (driverMode.value === "feedback" ||
      driverMode.value === "conditions" ||
      (driverMode.value === "auto" && draft.value.rotationTarget === "rpm")),
);

const activeTriggerLabel = computed(() => {
  if (!draft.value.conditions || !draft.value.trigger) return labels.value.condition;
  const tf = triggerForm(
    draft.value.conditions,
    draft.value.trigger,
    labels.value.conditionLocale,
    () => {},
  );
  return (
    tf?.options.find((opt) => opt.value === draft.value.trigger?.mode)?.label ??
    labels.value.condition
  );
});

function decodeAndCommit(
  next: RotationDraftValues,
  options?: { autoEnableOnReady?: boolean },
): void {
  if (!props.editable) return;
  let candidate = next;
  const nowPending =
    feedbackPending(candidate.feedback, Boolean(binding.value)) ||
    (candidate.parameterSource !== "constant" && !binding.value && !candidate.parameterDevice) ||
    (candidate.target?.kind === "valve" && !candidate.parameterField);

  if (options?.autoEnableOnReady && wasPendingOnLoad.value && !nowPending) {
    candidate = { ...candidate, enabled: true };
  }
  draft.value = candidate;

  const decoded = decodeRotationDraft(candidate, Boolean(binding.value));
  if (!decoded) return;
  if (!nowPending) wasPendingOnLoad.value = false;
  const nextKey = JSON.stringify(decoded);
  if (nextKey === lastCommittedKey) return;
  lastCommittedKey = nextKey;
  store.setRotationRule(props.node.id, decoded);

  if (props.previewing) {
    pushRotationPreview(decoded);
  }
}

function patchDraft(
  patch: Partial<RotationDraftValues>,
  opts?: { autoEnableOnReady?: boolean },
): void {
  if (!props.editable) return;
  let nextPatch = patch;
  if (
    !patch.easing &&
    patch.parameterSource &&
    patch.parameterSource !== "constant" &&
    draft.value.easing !== "easeInOut"
  ) {
    nextPatch = { ...nextPatch, easing: "linear" };
  }
  if (patch.speedUnit) {
    nextPatch = { ...nextPatch, rpm: convertSpeed(draft.value, patch.speedUnit) };
  }
  const next = { ...draft.value, ...nextPatch };
  if (
    patch.closedField === "" &&
    (previewLimitSample.value === "conflict" || previewLimitSample.value === "closedLimit")
  ) {
    previewLimitSample.value = "unconfirmed";
  }
  decodeAndCommit(next, opts);
}

function selectDriverMode(mode: "feedback" | "numeric" | "conditions" | "auto"): void {
  if (!props.editable || isValve.value) return;
  if (mode === "auto" && draft.value.target) return;

  if (mode === "feedback") {
    const existingFeedback = draft.value.feedback ?? {};
    decodeAndCommit({
      ...draft.value,
      feedback: existingFeedback,
      conditions: undefined,
      trigger: undefined,
      parameterSource: draft.value.parameterSource,
    });
    return;
  }
  if (mode === "numeric") {
    const nextSource =
      draft.value.parameterSource === "constant" ? "linear" : draft.value.parameterSource;
    decodeAndCommit({
      ...draft.value,
      feedback: undefined,
      conditions: undefined,
      trigger: undefined,
      parameterSource: nextSource,
      easing: draft.value.easing === "easeInOut" ? "easeInOut" : "linear",
    });
    return;
  }
  if (mode === "conditions") {
    const initialConditions =
      draft.value.conditions ?? startConditions(draft.value.feedback, binding.value ?? undefined);
    decodeAndCommit({
      ...draft.value,
      feedback: undefined,
      conditions: initialConditions,
      trigger: undefined,
    });
    if (!compileConditions(initialConditions)) {
      conditionDialogOpen.value = true;
    }
    return;
  }
  // auto (illustrative)
  decodeAndCommit({
    ...draft.value,
    feedback: undefined,
    conditions: undefined,
    trigger: undefined,
    parameterSource: "constant",
    parameterDevice: undefined,
    parameterField: "",
  });
}

function handleFeedbackFieldChange(value: unknown): void {
  const key = String(value ?? "");
  const nextFeedback = key && key !== EMPTY_VALUE ? { propertyId: key } : {};
  decodeAndCommit(
    { ...draft.value, feedback: nextFeedback, conditions: undefined },
    { autoEnableOnReady: true },
  );
}

function handleFeedbackMatchChange(slot: "running" | "offline", value: unknown): void {
  const raw = String(value ?? "");
  const propertyId = draft.value.feedback?.propertyId;
  if (!propertyId) return;
  const parsed: DataParameterValue | undefined =
    raw === EMPTY_VALUE ? undefined : options.value.value(raw);
  const nextFeedback = { ...draft.value.feedback };
  if (parsed === undefined) delete nextFeedback[slot];
  else nextFeedback[slot] = parsed;
  if (nextFeedback.running === undefined || nextFeedback.running === nextFeedback.offline) {
    delete nextFeedback.offline;
  }
  decodeAndCommit(
    { ...draft.value, feedback: nextFeedback },
    { autoEnableOnReady: slot === "running" },
  );
}

function handlePolicyChange(row: PolicyRow, choice: string, text?: string): void {
  const policies = updatePolicy(draft.value.policies, row, choice, text);
  decodeAndCommit({ ...draft.value, policies });
}

function handleSourceChange(
  slot: "feedback" | "parameter" | "direction",
  sourceBinding: PipeDataFieldBinding | null,
): void {
  const device = sourceBinding
    ? { connectionId: sourceBinding.connectionId, deviceId: sourceBinding.deviceId }
    : undefined;
  const patch: Partial<RotationDraftValues> =
    slot === "direction"
      ? { directionDevice: device, directionField: sourceBinding?.propertyId ?? "" }
      : slot === "feedback"
        ? {
            feedback: sourceBinding ? { device, propertyId: sourceBinding.propertyId } : {},
          }
        : { parameterDevice: device, parameterField: sourceBinding?.propertyId ?? "" };
  decodeAndCommit({ ...draft.value, ...patch }, { autoEnableOnReady: true });
}

function handleConditionsUpdate(nextConditions: ConditionDraft): void {
  let nextTrigger = draft.value.trigger;
  if (nextTrigger) {
    const { options: allowedModes, keys } = triggerChoices(nextConditions, nextTrigger);
    if (!allowedModes.includes(nextTrigger.mode)) {
      nextTrigger = undefined;
    } else {
      const cleaned: TemporalTrigger = { mode: nextTrigger.mode };
      for (const key of keys) {
        if (nextTrigger[key] !== undefined) cleaned[key] = nextTrigger[key];
      }
      nextTrigger = cleaned;
    }
  }
  decodeAndCommit({ ...draft.value, conditions: nextConditions, trigger: nextTrigger });
}

function handleTriggerUpdate(nextTrigger: TemporalTrigger): void {
  decodeAndCommit({ ...draft.value, trigger: nextTrigger });
}

function openConditionsEditor(): void {
  if (!draft.value.conditions) {
    draft.value = {
      ...draft.value,
      feedback: undefined,
      conditions: startConditions(draft.value.feedback, binding.value ?? undefined),
      trigger: undefined,
    };
  }
  conditionDialogOpen.value = true;
}

function handleSpeedSliderInput(values: number[] | undefined): void {
  if (!props.editable || !values?.length) return;
  const val = String(values[0]!);
  draft.value = { ...draft.value, rpm: val };
  if (draft.value.speedUnit === "perMinute") {
    nav?.setQuickRotationPreview?.(props.node.id, rotationWithSpeed(saved.value, val));
  }
}

function handleSpeedSliderCommit(values: number[] | undefined): void {
  nav?.setQuickRotationPreview?.(props.node.id, null);
  if (!props.editable || !values?.length) return;
  patchDraft({ rpm: String(values[0]!) });
}

function handleRestorePreset(): void {
  if (!props.editable || !restorePresetRule.value) return;
  store.setRotationRule(props.node.id, { ...restorePresetRule.value });
}

function encodeControlVal(val: string): string {
  return encodeSelectValue(val);
}

function decodeControlVal(val: unknown): string {
  return decodeSelectValue(val);
}

// Mapping curve dialog binding
const activeMappingDialogProps = computed(() => {
  if (mappingDialogTarget.value === "parameter") {
    const src = draft.value.parameterSource;
    if (src !== "piecewise" && src !== "curve") return null;
    const unit = draft.value.rotationTarget === "rpm" ? "rpm" : "°";
    return {
      source: src,
      points: src === "curve" ? draft.value.curvePoints : draft.value.steps,
      unitLabel: unit,
      title: src === "curve" ? labels.value.curve : labels.value.piecewise,
    };
  }
  if (mappingDialogTarget.value === "direction") {
    const src = draft.value.directionSource;
    if (src !== "piecewise" && src !== "curve" && src !== "linear") return null;
    return {
      source: src,
      points:
        src === "piecewise"
          ? draft.value.directionSteps
          : src === "curve"
            ? draft.value.directionPoints
            : draft.value.directionLinear,
      unitLabel: "",
      title: labels.value.directionSource,
    };
  }
  return null;
});

function handleMappingPointsUpdate(nextPoints: string): void {
  if (mappingDialogTarget.value === "parameter") {
    patchDraft(
      draft.value.parameterSource === "curve" ? { curvePoints: nextPoints } : { steps: nextPoints },
    );
  } else if (mappingDialogTarget.value === "direction") {
    const src = draft.value.directionSource;
    patchDraft(
      src === "piecewise"
        ? { directionSteps: nextPoints }
        : src === "curve"
          ? { directionPoints: nextPoints }
          : { directionLinear: nextPoints },
    );
  }
}

// Rich isolated preview for Rotation
function buildRotationMotionPreview(rule: RotationRule): MotionPreview {
  const usesSynthetic = rotationUsesSampleFeedback(draft.value);
  let previewRule: RotationRule;
  if (
    rule.target?.kind === "valve" &&
    rule.parameter?.source === "linear" &&
    !rule.parameter.propertyId
  ) {
    previewRule = {
      ...rule,
      enabled: true,
      parameter: { ...rule.parameter, propertyId: "preview" },
    };
  } else if (usesSynthetic) {
    previewRule = {
      ...rule,
      enabled: true,
      feedback: { propertyId: "preview", running: true, offline: false },
    };
  } else {
    previewRule = { ...rule, enabled: true };
  }

  let sample: DataParameterValue | null | undefined;
  if (draft.value.conditions) {
    sample = conditionValue(draft.value.conditions);
  } else if (draft.value.feedback) {
    sample =
      previewFeedbackSample.value === "null"
        ? null
        : (fields.value.samples.value(previewFeedbackSample.value) ??
          (usesSynthetic ? true : draft.value.feedback.running));
  }

  const parsedNum = Number(previewNumericSample.value);
  const parsedDir = Number(previewDirectionSample.value);
  const validLimits = rotationLimitSamples(Boolean(draft.value.closedField));
  const limitSample =
    validLimits.find((item) => item === previewLimitSample.value) ?? validLimits[0];

  return {
    nodeId: props.node.id,
    rotation: previewRule,
    scope: previewScope.value,
    paused: previewPaused.value,
    rate: props.previewRate,
    ...(sample !== undefined ? { sample } : {}),
    numericSample: Number.isFinite(parsedNum) ? parsedNum : 0,
    directionSample: Number.isFinite(parsedDir) ? parsedDir : 1,
    limitSample,
    ...(hasExternalPivot(previewRule.target)
      ? {
          onPivot: (x: number, y: number) => {
            patchDraft({ pivotX: String(x), pivotY: String(y) });
          },
        }
      : {}),
  };
}

function pushRotationPreview(rule?: RotationRule, action?: "trigger" | "stop"): void {
  const effective = rule ?? decodeRotationDraft(draft.value, Boolean(binding.value)) ?? saved.value;
  if (!effective || !nav?.setIsolatedPreview) return;
  nav.setIsolatedPreview(
    {
      nodeId: props.node.id,
      ruleId: "rotation",
      preview: buildRotationMotionPreview(effective),
    },
    action,
  );
}

function handleToggleRotationPreview(): void {
  if (!props.editable) return;
  if (props.previewing) {
    previewPaused.value = false;
    nav?.setIsolatedPreview?.(null);
    return;
  }
  previewPaused.value = false;
  if (draft.value.feedback) {
    const usesSynthetic = rotationUsesSampleFeedback(draft.value);
    const defaultVal = usesSynthetic ? true : draft.value.feedback.running;
    previewFeedbackSample.value = defaultVal === undefined ? "true" : JSON.stringify(defaultVal);
  }
  if (isNumeric.value && !isValveLimits.value) {
    const start = Number(draft.value.inputStart);
    const end = Number(draft.value.inputEnd);
    previewNumericSample.value =
      draft.value.parameterSource === "linear" && Number.isFinite(start) && Number.isFinite(end)
        ? String((start + end) / 2)
        : "50";
  }
  previewLimitSample.value = "openLimit";
  pushRotationPreview();
}

watch(
  () => props.previewRate,
  () => {
    if (props.previewing) pushRotationPreview();
  },
);

function handlePreviewControl(action: "trigger" | "stop" | "reset" | "pauseToggle"): void {
  if (!props.previewing) return;
  if (action === "pauseToggle") {
    previewPaused.value = !previewPaused.value;
    pushRotationPreview();
  } else if (action === "reset") {
    nav?.controlIsolatedPreview?.("reset");
  } else {
    pushRotationPreview(undefined, action);
  }
}

onBeforeUnmount(() => {
  nav?.setQuickRotationPreview?.(props.node.id, null);
});
</script>

<template>
  <MotionRuleDetailLayout
    ref="layoutRef"
    :detail="props.detail"
    :editable="props.editable"
    :show-unbound-guidance="props.showUnboundGuidance"
    :can-use-independent-source="!isMarker"
    :previewing="props.previewing"
    :preview-rate="props.previewRate"
    :show-sample-input="false"
    :focus-field="props.focusField"
    @back="emit('back')"
    @toggle="emit('toggle', $event)"
    @delete="emit('delete')"
    @bind-device="emit('bindDevice')"
    @toggle-preview="handleToggleRotationPreview"
    @update:preview-rate="emit('update:previewRate', $event)"
    @focus-field-handled="emit('focusFieldHandled')"
  >
    <IllustrationBlockedNotice scope="rotation" :visible="isIllustrative" />

    <!-- Step 1: Driver Mode Segmented Switch -->
    <section v-if="!isValve" class="ek-motion-section" data-testid="rotation-driver-section">
      <div class="ek-motion-section-title">{{ mp.driverSectionLabel }}</div>
      <div
        class="ek-motion-segmented ek-motion-segmented--4"
        role="radiogroup"
        :aria-label="mp.driverSectionLabel"
        data-testid="rotation-driver-segmented"
      >
        <button
          type="button"
          role="radio"
          class="ek-motion-segmented-btn"
          :disabled="!props.editable"
          :aria-checked="driverMode === 'feedback'"
          data-testid="rotation-driver-feedback"
          @click="selectDriverMode('feedback')"
        >
          {{ mp.driverFeedback }}
        </button>
        <button
          type="button"
          role="radio"
          class="ek-motion-segmented-btn"
          :disabled="!props.editable"
          :aria-checked="driverMode === 'numeric'"
          data-testid="rotation-driver-numeric"
          @click="selectDriverMode('numeric')"
        >
          {{ mp.driverNumeric }}
        </button>
        <button
          type="button"
          role="radio"
          class="ek-motion-segmented-btn"
          :disabled="!props.editable"
          :aria-checked="driverMode === 'conditions'"
          data-testid="rotation-driver-conditions"
          @click="selectDriverMode('conditions')"
        >
          {{ mp.driverConditions }}
        </button>
        <button
          type="button"
          role="radio"
          class="ek-motion-segmented-btn"
          :disabled="!props.editable || Boolean(draft.target)"
          :aria-checked="driverMode === 'auto'"
          data-testid="rotation-driver-auto"
          @click="selectDriverMode('auto')"
        >
          {{ mp.driverAuto }}
        </button>
      </div>
    </section>

    <!-- Step 2A: Feedback Driver Core -->
    <section
      v-if="draft.feedback && !isValve"
      class="ek-motion-section"
      data-testid="rotation-feedback-section"
    >
      <div class="ek-motion-section-title">
        <span>{{ independentFeedback ? labels.independentFeedback : msg.currentDevice }}</span>
        <Button
          v-if="independentFeedback"
          type="button"
          size="sm"
          variant="ghost"
          data-ek-ui-control=""
          class="h-6 px-1.5 text-[11px]"
          @click="layoutRef?.openAdvanced()"
        >
          {{ mp.advancedSettings }}
        </Button>
      </div>

      <div v-if="independentFeedback" class="text-xs font-medium break-all">
        {{ independentFeedback.connectionId }} / {{ independentFeedback.deviceId }} /
        {{ draft.feedback.propertyId || "—" }}
      </div>

      <div v-else class="ek-motion-field">
        <label class="ek-motion-field-label" for="ek-rot-feedback-field">
          {{ msg.feedbackField }}
        </label>
        <Select
          :model-value="encodeControlVal(draft.feedback.propertyId ?? '')"
          :disabled="!props.editable"
          @update:model-value="handleFeedbackFieldChange"
        >
          <SelectTrigger
            id="ek-rot-feedback-field"
            size="sm"
            name="feedbackField"
            data-focus-field="feedbackField"
            data-testid="rotation-feedback-field"
            :aria-label="msg.feedbackField"
          >
            <SelectValue :placeholder="mp.selectPlaceholder">{{
              options.fields.find((f) => f.key === draft.feedback?.propertyId)?.label ?? "—"
            }}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem :value="EMPTY_VALUE">—</SelectItem>
            <SelectItem v-for="field in options.fields" :key="field.key" :value="field.key">
              {{ field.label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div class="ek-motion-grid-2">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-rot-running-val">
            {{ msg.runningValue }}
          </label>
          <Select
            :model-value="
              draft.feedback.running !== undefined
                ? JSON.stringify(draft.feedback.running)
                : EMPTY_VALUE
            "
            :disabled="!props.editable || !options.choices.length"
            @update:model-value="handleFeedbackMatchChange('running', $event)"
          >
            <SelectTrigger
              id="ek-rot-running-val"
              size="sm"
              name="runningValue"
              data-focus-field="runningValue"
              data-testid="rotation-running-value"
              :aria-label="msg.runningValue"
            >
              <SelectValue>{{
                draft.feedback.running !== undefined
                  ? (options.choices.find((c) => c.key === JSON.stringify(draft.feedback?.running))
                      ?.label ?? String(draft.feedback.running))
                  : "—"
              }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="EMPTY_VALUE">—</SelectItem>
              <SelectItem v-for="entry in options.choices" :key="entry.key" :value="entry.key">
                {{ entry.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-rot-offline-val">
            {{ msg.offlineValue }}
          </label>
          <Select
            :model-value="
              draft.feedback.offline !== undefined
                ? JSON.stringify(draft.feedback.offline)
                : EMPTY_VALUE
            "
            :disabled="
              !props.editable || !options.choices.length || draft.feedback.running === undefined
            "
            @update:model-value="handleFeedbackMatchChange('offline', $event)"
          >
            <SelectTrigger
              id="ek-rot-offline-val"
              size="sm"
              name="offlineValue"
              data-focus-field="offlineValue"
              data-testid="rotation-offline-value"
              :aria-label="msg.offlineValue"
            >
              <SelectValue>{{
                draft.feedback.offline !== undefined
                  ? (options.choices.find((c) => c.key === JSON.stringify(draft.feedback?.offline))
                      ?.label ?? String(draft.feedback.offline))
                  : "—"
              }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="EMPTY_VALUE">—</SelectItem>
              <SelectItem
                v-for="entry in options.choices"
                :key="entry.key"
                :value="entry.key"
                :disabled="entry.value === draft.feedback.running"
              >
                {{ entry.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <p v-if="isPending" :class="ui.helperText">{{ msg.pendingFeedback }}</p>
      <p v-if="binding && localEndpoint && !options.fields.length" :class="ui.helperText">
        {{ msg.feedbackMissing }}
      </p>
    </section>

    <!-- Step 2B: Conditions Driver Summary Card -->
    <section
      v-if="draft.conditions"
      class="ek-motion-section"
      data-testid="rotation-conditions-summary"
    >
      <div class="ek-motion-section-title">
        <span>{{ labels.conditionGroups }}</span>
        <Badge :variant="compileConditions(draft.conditions) ? 'live' : 'pending'">
          {{ activeTriggerLabel }}
        </Badge>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-ek-ui-control=""
        class="w-full"
        :disabled="!props.editable"
        data-testid="open-condition-builder"
        @click="openConditionsEditor"
      >
        <GitBranch :size="13" aria-hidden="true" />
        <span>{{ mp.editConditionsAction }}</span>
      </Button>
    </section>

    <!-- Step 2C: Numeric Parameter / Valve Core -->
    <section
      v-if="showParameterInCore && parameterCoreControls.length"
      class="ek-motion-section"
      data-testid="rotation-parameter-section"
    >
      <div class="ek-motion-section-title">
        <span>{{ isValve ? fields.title : labels.parameterSource }}</span>
      </div>
      <div class="ek-motion-grid-2">
        <div
          v-for="ctrl in parameterCoreControls"
          :key="ctrl.key"
          class="ek-motion-field"
          :class="ctrl.table || ctrl.key === 'parameterField' ? 'col-span-2' : ''"
        >
          <label class="ek-motion-field-label" :for="'ek-rot-' + ctrl.key">
            <span class="truncate">{{ ctrl.label }}</span>
          </label>
          <Select
            v-if="ctrl.choices"
            :model-value="encodeControlVal(draft[ctrl.key])"
            :disabled="!props.editable"
            @update:model-value="
              patchDraft(
                { [ctrl.key]: decodeControlVal($event) },
                { autoEnableOnReady: ctrl.key === 'parameterField' },
              )
            "
          >
            <SelectTrigger
              :id="'ek-rot-' + ctrl.key"
              size="sm"
              :name="ctrl.key"
              :data-focus-field="ctrl.key"
              :data-testid="'rotation-select-' + ctrl.key"
              :aria-label="ctrl.label"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="choice in ctrl.choices"
                :key="encodeControlVal(choice.key)"
                :value="encodeControlVal(choice.key)"
              >
                {{ choice.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <Input
            v-else
            :id="'ek-rot-' + ctrl.key"
            size="sm"
            tabular-nums
            :type="ctrl.table ? 'text' : 'number'"
            :maxlength="ctrl.table ? 2048 : undefined"
            step="any"
            :disabled="!props.editable"
            :name="ctrl.key"
            :data-focus-field="ctrl.key"
            :data-testid="'rotation-input-' + ctrl.key"
            :aria-label="ctrl.label"
            :model-value="String(draft[ctrl.key])"
            @update:model-value="patchDraft({ [ctrl.key]: $event })"
          >
            <template v-if="ctrl.key === 'followMs'" #suffix>ms</template>
            <template v-else-if="ctrl.key === 'angle'" #suffix>°</template>
          </Input>
        </div>
      </div>

      <Button
        v-if="draft.parameterSource === 'curve' || draft.parameterSource === 'piecewise'"
        type="button"
        size="sm"
        variant="outline"
        data-ek-ui-control=""
        class="w-full"
        :disabled="!props.editable"
        data-testid="open-mapping-curve-dialog"
        @click="mappingDialogTarget = 'parameter'"
      >
        <Sliders :size="13" aria-hidden="true" />
        <span>{{ mp.editMappingAction }}</span>
      </Button>

      <p v-if="isPending && isValve" :class="ui.helperText">{{ labels.pendingValve }}</p>
    </section>

    <!-- Step 3: Speed (rpm + Slider), Direction & Restore Preset -->
    <section
      v-if="showSpeedCoreSection"
      class="ek-motion-section"
      data-testid="rotation-speed-section"
    >
      <div class="ek-motion-section-title">
        <span>{{ mp.rotationCoreSection }}</span>
        <Button
          v-if="restorePresetRule"
          type="button"
          size="sm"
          variant="ghost"
          data-ek-ui-control=""
          class="h-6 px-1.5 text-[11px]"
          name="restorePump"
          data-testid="rotation-restore-preset"
          :disabled="!props.editable"
          @click="handleRestorePreset"
        >
          <RotateCcw :size="12" aria-hidden="true" />
          <span>{{
            labels[rotorLabels(props.node.type, draft.target, impellerPart).restore]
          }}</span>
        </Button>
      </div>

      <template v-if="showSpeedInputs">
        <div class="ek-motion-grid-2">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-rot-rpm">
              {{ draft.speedUnit === "seconds" ? labels.period : labels.speed }}
            </label>
            <Input
              id="ek-rot-rpm"
              size="sm"
              type="number"
              min="0"
              :max="draft.speedUnit === 'perMinute' ? ROTATION_LIMITS.rpm : undefined"
              step="any"
              tabular-nums
              name="rpm"
              data-focus-field="rpm"
              data-testid="rotation-rpm-input"
              :aria-label="msg.rpm"
              :disabled="!props.editable"
              :model-value="draft.rpm"
              @update:model-value="patchDraft({ rpm: $event })"
            >
              <template #suffix>{{ speedUnitSuffix }}</template>
            </Input>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label" for="ek-rot-speed-unit">
              {{ labels.speedUnit }}
            </label>
            <Select
              :model-value="draft.speedUnit"
              :disabled="!props.editable"
              @update:model-value="
                patchDraft({
                  speedUnit: String($event) as RotationDraftValues['speedUnit'],
                })
              "
            >
              <SelectTrigger
                id="ek-rot-speed-unit"
                size="sm"
                name="speedUnit"
                data-testid="rotation-speed-unit"
                :aria-label="labels.speedUnit"
              >
                <SelectValue>{{ labels[draft.speedUnit] }}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="perMinute">{{ labels.perMinute }}</SelectItem>
                <SelectItem value="rps">{{ labels.rps }}</SelectItem>
                <SelectItem value="seconds">{{ labels.seconds }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div class="ek-motion-slider-row">
          <Slider
            :model-value="[Math.min(sliderMax, speedNumericValue)]"
            :min="0"
            :max="sliderMax"
            :step="sliderStep"
            :disabled="!props.editable"
            :aria-label="msg.rotationRange"
            data-testid="rotation-rpm-slider"
            @update:model-value="handleSpeedSliderInput"
            @value-commit="handleSpeedSliderCommit"
          />
          <span class="ek-motion-slider-value">{{ draft.rpm || "0" }} {{ speedUnitSuffix }}</span>
        </div>
      </template>

      <div v-if="showConstantDirection" class="ek-motion-field">
        <span class="ek-motion-field-label">{{ msg.rotationDirection }}</span>
        <div
          class="ek-motion-segmented ek-motion-segmented--2"
          role="radiogroup"
          :aria-label="msg.rotationDirection"
          data-testid="rotation-direction-segmented"
        >
          <button
            type="button"
            role="radio"
            class="ek-motion-segmented-btn"
            :disabled="!props.editable"
            :aria-checked="draft.direction === 'clockwise'"
            data-testid="rotation-dir-cw"
            @click="patchDraft({ direction: 'clockwise' })"
          >
            {{ msg.clockwise }}
          </button>
          <button
            type="button"
            role="radio"
            class="ek-motion-segmented-btn"
            :disabled="!props.editable"
            :aria-checked="draft.direction === 'counterclockwise'"
            data-testid="rotation-dir-ccw"
            @click="patchDraft({ direction: 'counterclockwise' })"
          >
            {{ msg.counterclockwise }}
          </button>
        </div>
      </div>
    </section>

    <!-- Validation Notes & Errors -->
    <div v-for="note in fields.notes" :key="note" class="ek-motion-inline-warn" role="status">
      <AlertTriangle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span class="break-words">{{ note }}</span>
    </div>
    <div v-if="fields.error" class="ek-motion-inline-alert" role="alert">
      <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span class="break-words">{{ fields.error }}</span>
    </div>

    <!-- Advanced Settings Collapsible Slot -->
    <template #advanced>
      <!-- 1. Data Fallback Policies -->
      <PolicyFields
        v-if="fields.policy.rows.length"
        :rows="fields.policy.rows"
        :editable="props.editable"
        :labels="labels"
        :change="handlePolicyChange"
      />

      <!-- 2. Conditions & Trigger Dialog Entry -->
      <template v-if="!isValve">
        <Separator v-if="fields.policy.rows.length" />
        <div class="flex flex-col gap-1.5">
          <div class="ek-motion-section-title">{{ labels.conditionGroups }}</div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-ek-ui-control=""
            class="w-full"
            :disabled="!props.editable"
            data-testid="advanced-open-condition-builder"
            @click="openConditionsEditor"
          >
            <GitBranch :size="13" aria-hidden="true" />
            <span>{{ mp.editConditionsAction }}</span>
          </Button>
        </div>
      </template>

      <!-- 3. Power-user Numeric Parameter Mapping when Feedback/Conditions active -->
      <template v-if="showParameterInAdvanced && parameterCoreControls.length">
        <Separator />
        <div class="flex flex-col gap-2" data-testid="rotation-advanced-parameter">
          <div class="ek-motion-section-title">{{ labels.parameterSource }}</div>
          <div class="ek-motion-grid-2">
            <div
              v-for="ctrl in parameterCoreControls"
              :key="ctrl.key"
              class="ek-motion-field"
              :class="ctrl.table || ctrl.key === 'parameterField' ? 'col-span-2' : ''"
            >
              <label class="ek-motion-field-label" :for="'ek-rot-adv-' + ctrl.key">
                <span class="truncate">{{ ctrl.label }}</span>
              </label>
              <Select
                v-if="ctrl.choices"
                :model-value="encodeControlVal(draft[ctrl.key])"
                :disabled="!props.editable"
                @update:model-value="patchDraft({ [ctrl.key]: decodeControlVal($event) })"
              >
                <SelectTrigger
                  :id="'ek-rot-adv-' + ctrl.key"
                  size="sm"
                  :name="ctrl.key"
                  :data-focus-field="ctrl.key"
                  :data-testid="'rotation-select-' + ctrl.key"
                  :aria-label="ctrl.label"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="choice in ctrl.choices"
                    :key="encodeControlVal(choice.key)"
                    :value="encodeControlVal(choice.key)"
                  >
                    {{ choice.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Input
                v-else
                :id="'ek-rot-adv-' + ctrl.key"
                size="sm"
                tabular-nums
                :type="ctrl.table ? 'text' : 'number'"
                :maxlength="ctrl.table ? 2048 : undefined"
                step="any"
                :disabled="!props.editable"
                :name="ctrl.key"
                :data-focus-field="ctrl.key"
                :data-testid="'rotation-input-' + ctrl.key"
                :aria-label="ctrl.label"
                :model-value="String(draft[ctrl.key])"
                @update:model-value="patchDraft({ [ctrl.key]: $event })"
              />
            </div>
          </div>
          <Button
            v-if="draft.parameterSource === 'curve' || draft.parameterSource === 'piecewise'"
            type="button"
            size="sm"
            variant="outline"
            data-ek-ui-control=""
            class="w-full"
            :disabled="!props.editable"
            data-testid="advanced-open-mapping-curve"
            @click="mappingDialogTarget = 'parameter'"
          >
            <Sliders :size="13" aria-hidden="true" />
            <span>{{ mp.editMappingAction }}</span>
          </Button>
        </div>
      </template>

      <!-- 4. Independent Cross-Device Sources -->
      <div
        v-if="
          draft.feedback ||
          (isNumeric && !isValveLimits) ||
          (!isMarker &&
            !isValve &&
            draft.rotationTarget === 'rpm' &&
            draft.directionSource !== 'constant')
        "
        class="flex flex-col gap-2"
        data-testid="independent-source-section"
      >
        <Separator />
        <template v-if="draft.feedback">
          <div class="ek-motion-section-title">{{ labels.independentFeedback }}</div>
          <DataFieldPicker
            :key="JSON.stringify(['fb', draft.feedback.device, draft.feedback.propertyId])"
            motion-slot="feedback"
            :editable="props.editable"
            :binding="
              draft.feedback.device && draft.feedback.propertyId
                ? { ...draft.feedback.device, propertyId: draft.feedback.propertyId }
                : undefined
            "
            @change="handleSourceChange('feedback', $event)"
          />
        </template>
        <template v-if="isNumeric && !isValveLimits">
          <div class="ek-motion-section-title">{{ labels.independentParameter }}</div>
          <DataFieldPicker
            :key="JSON.stringify(['param', draft.parameterDevice, draft.parameterField])"
            motion-slot="parameter"
            :editable="props.editable"
            :binding="
              draft.parameterDevice
                ? { ...draft.parameterDevice, propertyId: draft.parameterField }
                : undefined
            "
            @change="handleSourceChange('parameter', $event)"
          />
        </template>
        <template
          v-if="
            !isMarker &&
            !isValve &&
            draft.rotationTarget === 'rpm' &&
            draft.directionSource !== 'constant'
          "
        >
          <div class="ek-motion-section-title">{{ msg.rotationDirection }}</div>
          <DataFieldPicker
            :key="JSON.stringify(['dir', draft.directionDevice, draft.directionField])"
            motion-slot="parameter"
            :editable="props.editable"
            :binding="
              draft.directionDevice
                ? { ...draft.directionDevice, propertyId: draft.directionField }
                : undefined
            "
            @change="handleSourceChange('direction', $event)"
          />
        </template>
      </div>

      <!-- 5. Pivot Coordinates & Target Part Fine-Tuning -->
      <template v-if="fields.fields.length">
        <Separator />
        <div class="flex flex-col gap-2" data-testid="rotation-pivot-section">
          <div class="ek-motion-section-title">
            <span>{{ mp.pivotSectionTitle }}</span>
            <Button
              v-if="pivot"
              type="button"
              size="sm"
              variant="ghost"
              data-ek-ui-control=""
              class="h-6 px-1.5 text-[11px]"
              name="resetPivot"
              data-testid="rotation-reset-pivot"
              :disabled="!props.editable"
              @click="patchDraft(pivot.reset)"
            >
              {{ labels.resetPivot }}
            </Button>
          </div>
          <template v-if="pivot">
            <p :class="ui.helperText">{{ labels.dragPivot }}</p>
            <div class="ek-motion-pivot-grid">
              <Button
                v-for="point in pivot.grid"
                :key="point.name"
                type="button"
                size="sm"
                data-ek-ui-control=""
                :name="point.name"
                :data-testid="'rotation-' + point.name"
                :variant="point.active ? 'default' : 'outline'"
                :title="point.label"
                :aria-label="point.label"
                :aria-pressed="point.active"
                :disabled="!props.editable"
                @click="patchDraft(point.values)"
              >
                {{ point.active ? "●" : "○" }}
              </Button>
            </div>
            <div class="ek-motion-grid-2">
              <div v-for="axis in pivot.local" :key="axis.name" class="ek-motion-field">
                <label class="ek-motion-field-label" :for="'ek-rot-' + axis.name">
                  {{ labels.localPivot }} {{ axis.axis }}
                </label>
                <Input
                  :id="'ek-rot-' + axis.name"
                  size="sm"
                  type="number"
                  step="any"
                  tabular-nums
                  :disabled="!props.editable"
                  :name="axis.name"
                  :data-testid="'rotation-' + axis.name"
                  :model-value="String(axis.value)"
                  @update:model-value="patchDraft(axis.change($event))"
                >
                  <template #suffix>px</template>
                </Input>
              </div>
            </div>
          </template>
          <div class="ek-motion-grid-2">
            <div v-for="key in fields.fields" :key="key" class="ek-motion-field">
              <label class="ek-motion-field-label" :for="'ek-rot-' + key">
                {{ msg[key] }}
              </label>
              <Input
                :id="'ek-rot-' + key"
                size="sm"
                type="number"
                step="any"
                tabular-nums
                :min="fields.externalPivot ? undefined : 0"
                :max="fields.externalPivot ? undefined : 100"
                :disabled="!props.editable"
                :name="key"
                :data-focus-field="key"
                :data-testid="'rotation-' + key"
                :model-value="draft[key]"
                @update:model-value="patchDraft({ [key]: $event })"
              >
                <template #suffix>%</template>
              </Input>
            </div>
          </div>
        </div>
      </template>

      <!-- 6. Dynamic Direction & Timing / Easing / Stop Mode -->
      <template v-if="directionAdvancedControls.length || fields.advanced.length">
        <Separator />
        <div
          v-if="directionAdvancedControls.length"
          class="flex flex-col gap-2"
          data-testid="rotation-direction-advanced"
        >
          <div class="ek-motion-section-title">{{ mp.directionSectionTitle }}</div>
          <div class="ek-motion-grid-2">
            <div
              v-for="ctrl in directionAdvancedControls"
              :key="ctrl.key"
              class="ek-motion-field"
              :class="ctrl.table ? 'col-span-2' : ''"
            >
              <label class="ek-motion-field-label" :for="'ek-rot-' + ctrl.key">
                {{ ctrl.label }}
              </label>
              <Select
                v-if="ctrl.choices"
                :model-value="encodeControlVal(draft[ctrl.key])"
                :disabled="!props.editable"
                @update:model-value="patchDraft({ [ctrl.key]: decodeControlVal($event) })"
              >
                <SelectTrigger
                  :id="'ek-rot-' + ctrl.key"
                  size="sm"
                  :name="ctrl.key"
                  :data-testid="'rotation-select-' + ctrl.key"
                  :aria-label="ctrl.label"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="choice in ctrl.choices"
                    :key="encodeControlVal(choice.key)"
                    :value="encodeControlVal(choice.key)"
                  >
                    {{ choice.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Input
                v-else
                :id="'ek-rot-' + ctrl.key"
                size="sm"
                tabular-nums
                :disabled="!props.editable"
                :name="ctrl.key"
                :data-testid="'rotation-input-' + ctrl.key"
                :model-value="String(draft[ctrl.key])"
                @update:model-value="patchDraft({ [ctrl.key]: $event })"
              />
            </div>
          </div>
          <Button
            v-if="
              draft.directionSource === 'curve' ||
              draft.directionSource === 'piecewise' ||
              draft.directionSource === 'linear'
            "
            type="button"
            size="sm"
            variant="outline"
            data-ek-ui-control=""
            class="w-full"
            :disabled="!props.editable"
            data-testid="open-direction-mapping-dialog"
            @click="mappingDialogTarget = 'direction'"
          >
            <Sliders :size="13" aria-hidden="true" />
            <span>{{ mp.editMappingAction }}</span>
          </Button>
        </div>

        <div
          v-if="fields.advanced.length"
          class="flex flex-col gap-2"
          data-testid="rotation-timing-section"
        >
          <div class="ek-motion-section-title">
            <span>{{ mp.timingSectionTitle }}</span>
            <span v-if="fields.summary" class="truncate text-[10px] font-normal">
              {{ fields.summary }}
            </span>
          </div>
          <div class="ek-motion-grid-2">
            <div v-for="ctrl in fields.advanced" :key="ctrl.key" class="ek-motion-field">
              <label class="ek-motion-field-label" :for="'ek-rot-' + ctrl.key">
                <span class="truncate">{{ ctrl.label }}</span>
              </label>
              <div v-if="ctrl.key === 'alternate'" class="ek-motion-row-toggle h-7 px-2">
                <span class="text-[11px]">{{
                  draft.alternate === "yes" ? labels.yes : labels.no
                }}</span>
                <Switch
                  size="sm"
                  :model-value="draft.alternate === 'yes'"
                  :disabled="!props.editable"
                  :aria-label="ctrl.label"
                  data-testid="rotation-timing-alternate"
                  @update:model-value="patchDraft({ alternate: $event ? 'yes' : 'no' })"
                />
              </div>
              <Select
                v-else-if="ctrl.choices"
                :model-value="encodeControlVal(draft[ctrl.key])"
                :disabled="!props.editable"
                @update:model-value="patchDraft({ [ctrl.key]: decodeControlVal($event) })"
              >
                <SelectTrigger
                  :id="'ek-rot-' + ctrl.key"
                  size="sm"
                  :name="ctrl.key"
                  :data-focus-field="ctrl.key"
                  :data-testid="'rotation-select-' + ctrl.key"
                  :aria-label="ctrl.label"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="choice in ctrl.choices"
                    :key="encodeControlVal(choice.key)"
                    :value="encodeControlVal(choice.key)"
                  >
                    {{ choice.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Input
                v-else
                :id="'ek-rot-' + ctrl.key"
                size="sm"
                type="number"
                step="any"
                tabular-nums
                :disabled="!props.editable"
                :name="ctrl.key"
                :data-focus-field="ctrl.key"
                :data-testid="'rotation-input-' + ctrl.key"
                :aria-label="ctrl.label"
                :model-value="String(draft[ctrl.key])"
                @update:model-value="patchDraft({ [ctrl.key]: $event })"
              />
            </div>
          </div>

          <svg
            v-if="fields.curve"
            viewBox="-2 -2 104 44"
            class="ek-motion-curve-svg"
            role="img"
            :aria-label="labels.easing"
            data-testid="rotation-easing-curve"
          >
            <path d="M0 0 V40 H100" stroke="currentColor" opacity="0.3" fill="none" />
            <polyline :points="fields.curve" stroke="currentColor" stroke-width="1.5" fill="none" />
          </svg>
        </div>
      </template>
    </template>

    <!-- Rich Rotation Preview Controls in Sticky Bottom Bar -->
    <template v-if="props.previewing" #preview-extra>
      <div class="ek-motion-grid-2">
        <div v-if="fields.limitSamples" class="ek-motion-field col-span-2">
          <label class="ek-motion-field-label" for="ek-preview-limit-sample">
            {{ mp.previewLimitSample }}
          </label>
          <Select
            :model-value="previewLimitSample"
            :disabled="!props.editable"
            @update:model-value="
              previewLimitSample = String($event);
              pushRotationPreview();
            "
          >
            <SelectTrigger
              id="ek-preview-limit-sample"
              size="sm"
              name="limitSample"
              data-testid="rotation-preview-limit-sample"
              :aria-label="mp.previewLimitSample"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="item in fields.limitSamples" :key="item.key" :value="item.key">
                {{ item.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div v-else-if="isNumeric" class="ek-motion-field col-span-2">
          <label class="ek-motion-field-label" for="ek-preview-num-sample">
            {{ mp.previewNumericSample }}
          </label>
          <Input
            id="ek-preview-num-sample"
            size="sm"
            type="number"
            step="any"
            tabular-nums
            name="numericSample"
            data-testid="rotation-preview-numeric-sample"
            :disabled="!props.editable"
            :model-value="previewNumericSample"
            @update:model-value="
              previewNumericSample = $event;
              pushRotationPreview();
            "
          />
        </div>

        <div v-if="draft.feedback" class="ek-motion-field col-span-2">
          <label class="ek-motion-field-label" for="ek-preview-fb-sample">
            {{ mp.previewFeedbackSample }}
          </label>
          <Select
            :model-value="previewFeedbackSample"
            :disabled="!props.editable"
            @update:model-value="
              previewFeedbackSample = String($event);
              pushRotationPreview();
            "
          >
            <SelectTrigger
              id="ek-preview-fb-sample"
              size="sm"
              name="feedbackSample"
              data-testid="rotation-preview-feedback-sample"
              :aria-label="mp.previewFeedbackSample"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="entry in fields.samples.choices"
                :key="entry.key"
                :value="entry.key"
              >
                {{ entry.label }}
              </SelectItem>
              <SelectItem value="null">{{ labels.empty }}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div
          v-if="draft.directionSource !== 'constant' && draft.rotationTarget === 'rpm'"
          class="ek-motion-field col-span-2"
        >
          <label class="ek-motion-field-label" for="ek-preview-dir-sample">
            {{ mp.previewDirectionSample }}
          </label>
          <Input
            id="ek-preview-dir-sample"
            size="sm"
            type="number"
            step="any"
            tabular-nums
            name="directionSample"
            data-testid="rotation-preview-direction-sample"
            :disabled="!props.editable"
            :model-value="previewDirectionSample"
            @update:model-value="
              previewDirectionSample = $event;
              pushRotationPreview();
            "
          />
        </div>

        <div class="ek-motion-field col-span-2">
          <label class="ek-motion-field-label" for="ek-preview-scope">
            {{ mp.previewScopeLabel }}
          </label>
          <Select
            :model-value="previewScope"
            :disabled="!props.editable"
            @update:model-value="
              previewScope = String($event) as MotionPreview['scope'];
              pushRotationPreview();
            "
          >
            <SelectTrigger
              id="ek-preview-scope"
              size="sm"
              name="previewScope"
              data-testid="rotation-preview-scope"
              :aria-label="msg.previewScope"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="scope in MOTION_PREVIEW_SCOPES" :key="scope" :value="scope">
                {{ msg[scope] }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div class="ek-motion-preview-btn-row">
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-ek-ui-control=""
          data-testid="rotation-preview-pause"
          @click="handlePreviewControl('pauseToggle')"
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
          data-testid="rotation-preview-reset"
          @click="handlePreviewControl('reset')"
        >
          <RotateCcw :size="12" aria-hidden="true" />
          <span>{{ mp.previewReset }}</span>
        </Button>
        <template v-if="fields.fixed">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-ek-ui-control=""
            data-testid="rotation-preview-stop-test"
            @click="handlePreviewControl('stop')"
          >
            <Square :size="11" aria-hidden="true" />
            <span>{{ mp.previewStopAction }}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-ek-ui-control=""
            data-testid="rotation-preview-trigger"
            @click="handlePreviewControl('trigger')"
          >
            <Zap :size="11" aria-hidden="true" />
            <span>{{ mp.previewTrigger }}</span>
          </Button>
        </template>
      </div>
    </template>
  </MotionRuleDetailLayout>

  <!-- Wide Expert Dialogs -->
  <ConditionBuilderDialog
    v-if="draft.conditions"
    :open="conditionDialogOpen"
    :editable="props.editable"
    :conditions="draft.conditions"
    :trigger="draft.trigger"
    @update:open="conditionDialogOpen = $event"
    @update:conditions="handleConditionsUpdate"
    @update:trigger="handleTriggerUpdate"
  />

  <MappingCurveDialog
    v-if="activeMappingDialogProps"
    :open="mappingDialogTarget !== null"
    :editable="props.editable"
    :source="activeMappingDialogProps.source"
    :points="activeMappingDialogProps.points"
    :unit-label="activeMappingDialogProps.unitLabel"
    :title="activeMappingDialogProps.title"
    @update:open="if (!$event) mappingDialogTarget = null;"
    @update:points="handleMappingPointsUpdate"
  />
</template>
