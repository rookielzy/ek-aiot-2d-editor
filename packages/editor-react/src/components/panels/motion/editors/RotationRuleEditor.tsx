import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
} from "lucide-react";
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
  type DeepReadonly,
  type MotionPreview,
  type NodeInstance,
  type PipeDataFieldBinding,
  type PolicyRow,
  type RotationDraftValues,
  type RotationRule,
  type TemporalTrigger,
} from "@ek-aiot/2d-editor-core";

import { useDataSourcesContext } from "../../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../../hooks/useDataSourcesService";
import { useEditorController, useEditorSnapshot } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { useMotionNavigation } from "../../../../motionNavigation";
import { Badge } from "../../../ui/badge";
import { Button } from "../../../ui/button";
import { Input } from "../../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../ui/select";
import { Separator } from "../../../ui/separator";
import { Slider } from "../../../ui/slider";
import { Switch } from "../../../ui/switch";
import { DataFieldPicker } from "../../node/DataFieldPicker";
import { IllustrationBlockedNotice } from "../../node/IllustrationBlockedNotice";
import { PolicyFields } from "../../node/PolicyFields";
import { HelperText } from "../../panelShared";
import { ConditionBuilderDialog } from "../ConditionBuilderDialog";
import { MappingCurveDialog } from "../MappingCurveDialog";
import {
  MotionRuleDetailLayout,
  type MotionRuleDetailLayoutHandle,
} from "../MotionRuleDetailLayout";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "../motionUiHelpers";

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

export interface RotationRuleEditorProps {
  node: DeepReadonly<NodeInstance>;
  detail: MotionRuleDetailMeta;
  editable: boolean;
  showUnboundGuidance: boolean;
  previewing: boolean;
  previewRate: MotionPreviewRate;
  focusField?: string;
  messages: ReactEditorMessages;
  onBack: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
  onBindDevice: () => void;
  onPreviewRateChange: (rate: MotionPreviewRate) => void;
  onFocusFieldHandled: () => void;
}

export function RotationRuleEditor({
  node,
  detail,
  editable,
  showUnboundGuidance,
  previewing,
  previewRate,
  focusField,
  messages,
  onBack,
  onToggle,
  onDelete,
  onBindDevice,
  onPreviewRateChange,
  onFocusFieldHandled,
}: RotationRuleEditorProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const { service } = useDataSourcesContext();
  const nav = useMotionNavigation();

  const msg = messages.sidebar;
  const labels = msg.rotationFeedback;
  const mp = messages.motionPanel;

  const layoutRef = useRef<MotionRuleDetailLayoutHandle | null>(null);
  const saved = node.motion?.rotation;
  const binding = getNodeDeviceBinding(snapshot.document, node.id);
  const sourceMaterial = useMemo(
    () => snapshot.materials.find((item) => item.type === node.type),
    [snapshot.materials, node.type],
  );
  const resolvedMaterial = useMemo(
    () => resolvePartMaterial(node, sourceMaterial, snapshot.materials),
    [node, sourceMaterial, snapshot.materials],
  );
  const impellerPart = resolvedMaterial?.impeller;

  const [draft, setDraft] = useState<RotationDraftValues>(() =>
    rotationDraftValues(saved ?? DEFAULT_ROTATION),
  );
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const savedKey = JSON.stringify(saved ?? null);
  const lastCommittedKeyRef = useRef(savedKey);
  const wasPendingOnLoadRef = useRef(
    Boolean(
      saved &&
      !saved.enabled &&
      (feedbackPending(saved.feedback, Boolean(binding)) ||
        (saved.target?.kind === "valve" &&
          saved.parameter?.source === "linear" &&
          !saved.parameter.propertyId)),
    ),
  );

  useEffect(() => {
    if (savedKey === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = savedKey;
    if (!saved) return;
    const preservedUnit = draftRef.current.speedUnit;
    const fresh = rotationDraftValues(saved);
    if (preservedUnit !== "perMinute" && !saved.parameter) {
      fresh.speedUnit = preservedUnit;
      fresh.rpm = convertSpeed(rotationDraftValues(saved), preservedUnit);
    }
    setDraft(fresh);
    wasPendingOnLoadRef.current =
      !saved.enabled &&
      (feedbackPending(saved.feedback, Boolean(binding)) ||
        (saved.target?.kind === "valve" &&
          saved.parameter?.source === "linear" &&
          !saved.parameter.propertyId));
  }, [savedKey, saved, binding]);

  const [conditionDialogOpen, setConditionDialogOpen] = useState(false);
  const [mappingDialogTarget, setMappingDialogTarget] = useState<"parameter" | "direction" | null>(
    null,
  );

  // Preview-specific controls
  const [previewScope, setPreviewScope] = useState<MotionPreview["scope"]>("rule");
  const [previewPaused, setPreviewPaused] = useState(false);
  const [previewFeedbackSample, setPreviewFeedbackSample] = useState("true");
  const [previewLimitSample, setPreviewLimitSample] = useState("openLimit");
  const [previewNumericSample, setPreviewNumericSample] = useState("50");
  const [previewDirectionSample, setPreviewDirectionSample] = useState("1");

  const independentFeedback = draft.feedback?.device;
  const isNumeric = draft.parameterSource !== "constant";

  const remoteConnection =
    editable && independentFeedback
      ? snapshot.document.dataSources.connections[independentFeedback.connectionId]
      : undefined;
  const localConnection =
    editable &&
    ((draft.feedback && !independentFeedback) || (isNumeric && !draft.parameterDevice)) &&
    binding
      ? snapshot.document.dataSources.connections[binding.connectionId]
      : undefined;

  const remoteEndpoint = useDeviceEndpoint(service, remoteConnection, "deviceRealtime", 0);
  const localEndpoint = useDeviceEndpoint(service, localConnection, "deviceRealtime", 0);

  const options = useMemo(() => {
    const sample = binding && service?.getEditRealtimeSample(binding.connectionId);
    const records = localEndpoint?.ok ? localEndpoint.records : sample?.records;
    const local = rotationFeedbackOptions(
      records?.find((item) => item.deviceId === binding?.deviceId),
      draft.feedback,
      messages.dataSources.runningStatusLabel,
      draft.parameterField,
    );
    if (!independentFeedback) return local;
    const other = remoteEndpoint?.ok
      ? remoteEndpoint.records
      : service?.getEditRealtimeSample(independentFeedback.connectionId)?.records;
    return {
      ...rotationFeedbackOptions(
        other?.find((item) => item.deviceId === independentFeedback.deviceId),
        draft.feedback,
        messages.dataSources.runningStatusLabel,
      ),
      numericFields: local.numericFields,
    };
  }, [
    binding,
    service,
    localEndpoint,
    remoteEndpoint,
    draft.feedback,
    draft.parameterField,
    independentFeedback,
    messages.dataSources.runningStatusLabel,
  ]);

  const fields = useMemo(
    () => rotationFormFields(draft, options, labels, node.type, service ?? undefined, impellerPart),
    [draft, options, labels, node.type, service, impellerPart],
  );

  const pivot = useMemo(
    () =>
      pivotControls(
        draft,
        node.visual,
        resolvedMaterial?.[draft.target?.kind === "valve" ? "valveHandle" : "impeller"],
      ),
    [draft, node.visual, resolvedMaterial],
  );

  const restorePresetRule = useMemo(
    () => restoredPumpRule(impellerPart, saved, Boolean(binding)),
    [impellerPart, saved, binding],
  );

  const driverMode: "feedback" | "numeric" | "conditions" | "auto" = draft.conditions
    ? "conditions"
    : draft.feedback
      ? "feedback"
      : draft.parameterSource !== "constant"
        ? "numeric"
        : "auto";

  const isValve = draft.target?.kind === "valve";
  const isMarker = draft.target?.kind === "marker";
  const isValveLimits = draft.target?.kind === "valve" && draft.target.mode === "limits";
  const isIllustrative = saved ? isIllustrativeRotation(saved) : false;
  const isPending =
    feedbackPending(draft.feedback, Boolean(binding)) ||
    (isNumeric && !binding && !draft.parameterDevice) ||
    (isValve && !draft.parameterField);

  const speedUnitSuffix =
    draft.speedUnit === "rps" ? "rps" : draft.speedUnit === "seconds" ? "s" : "rpm";

  const speedNumericValue = (() => {
    const n = Number(draft.rpm);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  })();

  const sliderMax =
    draft.speedUnit === "rps"
      ? Math.max(5, Math.ceil(speedNumericValue))
      : draft.speedUnit === "seconds"
        ? Math.max(30, Math.ceil(speedNumericValue))
        : Math.max(120, Math.ceil(saved?.rpm ?? 0));

  const sliderStep = draft.speedUnit === "perMinute" ? 1 : 0.1;

  const parameterCoreControls = useMemo(
    () => fields.controls.filter((item) => CORE_CONTROL_KEYS.has(item.key)),
    [fields.controls],
  );
  const directionAdvancedControls = useMemo(
    () => fields.controls.filter((item) => DIRECTION_CONTROL_KEYS.has(item.key)),
    [fields.controls],
  );

  const showSpeedInputs =
    !isMarker && !isValve && draft.rotationTarget === "rpm" && draft.parameterSource === "constant";
  const showConstantDirection =
    !isMarker && !isValve && draft.rotationTarget === "rpm" && draft.directionSource === "constant";
  const showSpeedCoreSection =
    showSpeedInputs || showConstantDirection || Boolean(restorePresetRule);
  const showParameterInCore =
    !isMarker &&
    (isValve ||
      driverMode === "numeric" ||
      (driverMode === "auto" && draft.rotationTarget === "angle"));
  const showParameterInAdvanced =
    !isMarker &&
    !isValve &&
    (driverMode === "feedback" ||
      driverMode === "conditions" ||
      (driverMode === "auto" && draft.rotationTarget === "rpm"));

  const activeTriggerLabel = useMemo(() => {
    if (!draft.conditions || !draft.trigger) return labels.condition;
    const tf = triggerForm(draft.conditions, draft.trigger, labels.conditionLocale, () => {});
    return tf?.options.find((opt) => opt.value === draft.trigger?.mode)?.label ?? labels.condition;
  }, [draft.conditions, draft.trigger, labels.condition, labels.conditionLocale]);

  const previewStateRef = useRef({
    scope: previewScope,
    paused: previewPaused,
    feedbackSample: previewFeedbackSample,
    limitSample: previewLimitSample,
    numericSample: previewNumericSample,
    directionSample: previewDirectionSample,
    rate: previewRate,
  });
  previewStateRef.current = {
    scope: previewScope,
    paused: previewPaused,
    feedbackSample: previewFeedbackSample,
    limitSample: previewLimitSample,
    numericSample: previewNumericSample,
    directionSample: previewDirectionSample,
    rate: previewRate,
  };

  const pushRotationPreviewRef = useRef<
    (
      rule?: RotationRule,
      action?: "trigger" | "stop",
      overrides?: Partial<typeof previewStateRef.current>,
    ) => void
  >(() => {});

  const decodeAndCommit = useCallback(
    (next: RotationDraftValues, opts?: { autoEnableOnReady?: boolean }) => {
      if (!editable) return;
      let candidate = next;
      const nowPending =
        feedbackPending(candidate.feedback, Boolean(binding)) ||
        (candidate.parameterSource !== "constant" && !binding && !candidate.parameterDevice) ||
        (candidate.target?.kind === "valve" && !candidate.parameterField);

      if (opts?.autoEnableOnReady && wasPendingOnLoadRef.current && !nowPending) {
        candidate = { ...candidate, enabled: true };
      }
      draftRef.current = candidate;
      setDraft(candidate);

      const decoded = decodeRotationDraft(candidate, Boolean(binding));
      if (!decoded) return;
      if (!nowPending) wasPendingOnLoadRef.current = false;
      const nextKey = JSON.stringify(decoded);
      if (nextKey === lastCommittedKeyRef.current) return;
      lastCommittedKeyRef.current = nextKey;
      controller.actions.setRotationRule(node.id, decoded);

      if (previewing) {
        pushRotationPreviewRef.current(decoded);
      }
    },
    [editable, binding, controller.actions, node.id, previewing],
  );

  const patchDraft = useCallback(
    (patch: Partial<RotationDraftValues>, opts?: { autoEnableOnReady?: boolean }) => {
      if (!editable) return;
      const current = draftRef.current;
      let nextPatch = patch;
      if (
        !patch.easing &&
        patch.parameterSource &&
        patch.parameterSource !== "constant" &&
        current.easing !== "easeInOut"
      ) {
        nextPatch = { ...nextPatch, easing: "linear" };
      }
      if (patch.speedUnit) {
        nextPatch = { ...nextPatch, rpm: convertSpeed(current, patch.speedUnit) };
      }
      const next = { ...current, ...nextPatch };
      if (
        patch.closedField === "" &&
        (previewStateRef.current.limitSample === "conflict" ||
          previewStateRef.current.limitSample === "closedLimit")
      ) {
        previewStateRef.current.limitSample = "unconfirmed";
        setPreviewLimitSample("unconfirmed");
      }
      decodeAndCommit(next, opts);
    },
    [editable, decodeAndCommit],
  );

  const buildRotationMotionPreview = useCallback(
    (rule: RotationRule, overrides?: Partial<typeof previewStateRef.current>): MotionPreview => {
      const ps = { ...previewStateRef.current, ...overrides };
      const curDraft = draftRef.current;
      const usesSynthetic = rotationUsesSampleFeedback(curDraft);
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
      if (curDraft.conditions) {
        sample = conditionValue(curDraft.conditions);
      } else if (curDraft.feedback) {
        sample =
          ps.feedbackSample === "null"
            ? null
            : (fields.samples.value(ps.feedbackSample) ??
              (usesSynthetic ? true : curDraft.feedback.running));
      }

      const parsedNum = Number(ps.numericSample);
      const parsedDir = Number(ps.directionSample);
      const validLimits = rotationLimitSamples(Boolean(curDraft.closedField));
      const limitSample = validLimits.find((item) => item === ps.limitSample) ?? validLimits[0];

      return {
        nodeId: node.id,
        rotation: previewRule,
        scope: ps.scope,
        paused: ps.paused,
        rate: ps.rate,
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
    },
    [fields.samples, node.id, patchDraft],
  );

  const pushRotationPreview = useCallback(
    (
      rule?: RotationRule,
      action?: "trigger" | "stop",
      overrides?: Partial<typeof previewStateRef.current>,
    ) => {
      const effective =
        rule ??
        decodeRotationDraft(draftRef.current, Boolean(binding)) ??
        (saved ? (structuredClone(saved) as RotationRule) : undefined);
      if (!effective || !nav?.setIsolatedPreview) return;
      nav.setIsolatedPreview(
        {
          nodeId: node.id,
          ruleId: "rotation",
          preview: buildRotationMotionPreview(effective, overrides),
        },
        action,
      );
    },
    [binding, saved, nav, node.id, buildRotationMotionPreview],
  );
  pushRotationPreviewRef.current = pushRotationPreview;

  // Keep preview rate synchronized when active
  const prevRateRef = useRef(previewRate);
  useEffect(() => {
    if (prevRateRef.current !== previewRate) {
      prevRateRef.current = previewRate;
      if (previewing) {
        pushRotationPreview(undefined, undefined, { rate: previewRate });
      }
    }
  }, [previewRate, previewing, pushRotationPreview]);

  // Clear quick rotation slider preview on unmount or node change
  const setQuickRotationPreviewRef = useRef(nav?.setQuickRotationPreview);
  setQuickRotationPreviewRef.current = nav?.setQuickRotationPreview;
  useEffect(() => {
    return () => {
      setQuickRotationPreviewRef.current?.(node.id, null);
    };
  }, [node.id]);

  function selectDriverMode(mode: "feedback" | "numeric" | "conditions" | "auto"): void {
    if (!editable || isValve) return;
    if (mode === "auto" && draft.target) return;

    if (mode === "feedback") {
      const existingFeedback = draft.feedback ?? {};
      decodeAndCommit({
        ...draft,
        feedback: existingFeedback,
        conditions: undefined,
        trigger: undefined,
        parameterSource: draft.parameterSource,
      });
      return;
    }
    if (mode === "numeric") {
      const nextSource = draft.parameterSource === "constant" ? "linear" : draft.parameterSource;
      decodeAndCommit({
        ...draft,
        feedback: undefined,
        conditions: undefined,
        trigger: undefined,
        parameterSource: nextSource,
        easing: draft.easing === "easeInOut" ? "easeInOut" : "linear",
      });
      return;
    }
    if (mode === "conditions") {
      const initialConditions =
        draft.conditions ?? startConditions(draft.feedback, binding ?? undefined);
      decodeAndCommit({
        ...draft,
        feedback: undefined,
        conditions: initialConditions,
        trigger: undefined,
      });
      if (!compileConditions(initialConditions)) {
        setConditionDialogOpen(true);
      }
      return;
    }
    decodeAndCommit({
      ...draft,
      feedback: undefined,
      conditions: undefined,
      trigger: undefined,
      parameterSource: "constant",
      parameterDevice: undefined,
      parameterField: "",
    });
  }

  function handleFeedbackFieldChange(value: string): void {
    const nextFeedback = value && value !== EMPTY_SELECT_VALUE ? { propertyId: value } : {};
    decodeAndCommit(
      { ...draft, feedback: nextFeedback, conditions: undefined },
      { autoEnableOnReady: true },
    );
  }

  function handleFeedbackMatchChange(slot: "running" | "offline", raw: string): void {
    const propertyId = draft.feedback?.propertyId;
    if (!propertyId) return;
    const parsed: DataParameterValue | undefined =
      raw === EMPTY_SELECT_VALUE ? undefined : options.value(raw);
    const nextFeedback = { ...draft.feedback };
    if (parsed === undefined) delete nextFeedback[slot];
    else nextFeedback[slot] = parsed;
    if (nextFeedback.running === undefined || nextFeedback.running === nextFeedback.offline) {
      delete nextFeedback.offline;
    }
    decodeAndCommit(
      { ...draft, feedback: nextFeedback },
      { autoEnableOnReady: slot === "running" },
    );
  }

  function handlePolicyChange(row: PolicyRow, choice: string, text?: string): void {
    const policies = updatePolicy(draft.policies, row, choice, text);
    decodeAndCommit({ ...draft, policies });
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
    decodeAndCommit({ ...draft, ...patch }, { autoEnableOnReady: true });
  }

  const handleConditionsUpdate = useCallback(
    (nextConditions: ConditionDraft) => {
      let nextTrigger = draftRef.current.trigger;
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
      decodeAndCommit({
        ...draftRef.current,
        conditions: nextConditions,
        trigger: nextTrigger,
      });
    },
    [decodeAndCommit],
  );

  const handleTriggerUpdate = useCallback(
    (nextTrigger: TemporalTrigger) => {
      decodeAndCommit({ ...draftRef.current, trigger: nextTrigger });
    },
    [decodeAndCommit],
  );

  function openConditionsEditor(): void {
    if (!draft.conditions) {
      const next = {
        ...draft,
        feedback: undefined,
        conditions: startConditions(draft.feedback, binding ?? undefined),
        trigger: undefined,
      };
      draftRef.current = next;
      setDraft(next);
    }
    setConditionDialogOpen(true);
  }

  function handleSpeedSliderInput(values: number[]): void {
    if (!editable || !values.length) return;
    const val = String(values[0]!);
    const next = { ...draftRef.current, rpm: val };
    draftRef.current = next;
    setDraft(next);
    if (draftRef.current.speedUnit === "perMinute") {
      nav?.setQuickRotationPreview?.(node.id, rotationWithSpeed(saved, val));
    }
  }

  function handleSpeedSliderCommit(values: number[]): void {
    nav?.setQuickRotationPreview?.(node.id, null);
    if (!editable || !values.length) return;
    patchDraft({ rpm: String(values[0]!) });
  }

  function handleRestorePreset(): void {
    if (!editable || !restorePresetRule) return;
    controller.actions.setRotationRule(node.id, { ...restorePresetRule });
  }

  const activeMappingDialogProps = useMemo(() => {
    if (mappingDialogTarget === "parameter") {
      const src = draft.parameterSource;
      if (src !== "piecewise" && src !== "curve") return null;
      const unit = draft.rotationTarget === "rpm" ? "rpm" : "°";
      return {
        source: src,
        points: src === "curve" ? draft.curvePoints : draft.steps,
        unitLabel: unit,
        title: src === "curve" ? labels.curve : labels.piecewise,
      };
    }
    if (mappingDialogTarget === "direction") {
      const src = draft.directionSource;
      if (src !== "piecewise" && src !== "curve" && src !== "linear") return null;
      return {
        source: src,
        points:
          src === "piecewise"
            ? draft.directionSteps
            : src === "curve"
              ? draft.directionPoints
              : draft.directionLinear,
        unitLabel: "",
        title: labels.directionSource,
      };
    }
    return null;
  }, [mappingDialogTarget, draft, labels]);

  function handleMappingPointsUpdate(nextPoints: string): void {
    if (mappingDialogTarget === "parameter") {
      patchDraft(
        draft.parameterSource === "curve" ? { curvePoints: nextPoints } : { steps: nextPoints },
      );
    } else if (mappingDialogTarget === "direction") {
      const src = draft.directionSource;
      patchDraft(
        src === "piecewise"
          ? { directionSteps: nextPoints }
          : src === "curve"
            ? { directionPoints: nextPoints }
            : { directionLinear: nextPoints },
      );
    }
  }

  function handleToggleRotationPreview(): void {
    if (!editable) return;
    if (previewing) {
      setPreviewPaused(false);
      nav?.setIsolatedPreview?.(null);
      return;
    }
    let nextFb = previewFeedbackSample;
    let nextNum = previewNumericSample;
    if (draft.feedback) {
      const usesSynthetic = rotationUsesSampleFeedback(draft);
      const defaultVal = usesSynthetic ? true : draft.feedback.running;
      nextFb = defaultVal === undefined ? "true" : JSON.stringify(defaultVal);
      setPreviewFeedbackSample(nextFb);
    }
    if (isNumeric && !isValveLimits) {
      const start = Number(draft.inputStart);
      const end = Number(draft.inputEnd);
      nextNum =
        draft.parameterSource === "linear" && Number.isFinite(start) && Number.isFinite(end)
          ? String((start + end) / 2)
          : "50";
      setPreviewNumericSample(nextNum);
    }
    setPreviewPaused(false);
    setPreviewLimitSample("openLimit");
    pushRotationPreview(undefined, undefined, {
      paused: false,
      feedbackSample: nextFb,
      numericSample: nextNum,
      limitSample: "openLimit",
    });
  }

  function handlePreviewControl(action: "trigger" | "stop" | "reset" | "pauseToggle"): void {
    if (!previewing) return;
    if (action === "pauseToggle") {
      const nextPaused = !previewPaused;
      setPreviewPaused(nextPaused);
      pushRotationPreview(undefined, undefined, { paused: nextPaused });
    } else if (action === "reset") {
      nav?.controlIsolatedPreview?.("reset");
    } else {
      pushRotationPreview(undefined, action);
    }
  }

  const advancedContent = (
    <>
      {fields.policy.rows.length > 0 ? (
        <PolicyFields
          rows={fields.policy.rows}
          editable={editable}
          labels={labels}
          onChange={handlePolicyChange}
        />
      ) : null}

      {!isValve ? (
        <>
          {fields.policy.rows.length > 0 ? <Separator /> : null}
          <div className="flex flex-col gap-1.5">
            <div className="ek-motion-section-title">{labels.conditionGroups}</div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-ek-ui-control=""
              className="w-full"
              disabled={!editable}
              data-testid="advanced-open-condition-builder"
              onClick={openConditionsEditor}
            >
              <GitBranch size={13} aria-hidden="true" />
              <span>{mp.editConditionsAction}</span>
            </Button>
          </div>
        </>
      ) : null}

      {showParameterInAdvanced && parameterCoreControls.length > 0 ? (
        <>
          <Separator />
          <div className="flex flex-col gap-2" data-testid="rotation-advanced-parameter">
            <div className="ek-motion-section-title">{labels.parameterSource}</div>
            <div className="ek-motion-grid-2">
              {parameterCoreControls.map((ctrl) => (
                <div
                  key={ctrl.key}
                  className={`ek-motion-field${ctrl.table || ctrl.key === "parameterField" ? " col-span-2" : ""}`}
                >
                  <label className="ek-motion-field-label" htmlFor={`ek-rot-adv-${ctrl.key}`}>
                    <span className="truncate">{ctrl.label}</span>
                  </label>
                  {ctrl.choices ? (
                    <Select
                      value={encodeSelectValue(draft[ctrl.key])}
                      disabled={!editable}
                      onValueChange={(value) =>
                        patchDraft({ [ctrl.key]: decodeSelectValue(value) })
                      }
                    >
                      <SelectTrigger
                        id={`ek-rot-adv-${ctrl.key}`}
                        size="sm"
                        name={ctrl.key}
                        data-focus-field={ctrl.key}
                        data-testid={`rotation-select-${ctrl.key}`}
                        aria-label={ctrl.label}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ctrl.choices.map((choice) => (
                          <SelectItem
                            key={encodeSelectValue(choice.key)}
                            value={encodeSelectValue(choice.key)}
                          >
                            {choice.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={`ek-rot-adv-${ctrl.key}`}
                      size="sm"
                      tabularNums
                      type={ctrl.table ? "text" : "number"}
                      maxLength={ctrl.table ? 2048 : undefined}
                      step="any"
                      disabled={!editable}
                      name={ctrl.key}
                      data-focus-field={ctrl.key}
                      data-testid={`rotation-input-${ctrl.key}`}
                      aria-label={ctrl.label}
                      value={String(draft[ctrl.key])}
                      onChange={(event) => patchDraft({ [ctrl.key]: event.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>
            {draft.parameterSource === "curve" || draft.parameterSource === "piecewise" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-ek-ui-control=""
                className="w-full"
                disabled={!editable}
                data-testid="advanced-open-mapping-curve"
                onClick={() => setMappingDialogTarget("parameter")}
              >
                <Sliders size={13} aria-hidden="true" />
                <span>{mp.editMappingAction}</span>
              </Button>
            ) : null}
          </div>
        </>
      ) : null}

      {draft.feedback ||
      (isNumeric && !isValveLimits) ||
      (!isMarker &&
        !isValve &&
        draft.rotationTarget === "rpm" &&
        draft.directionSource !== "constant") ? (
        <div className="flex flex-col gap-2" data-testid="independent-source-section">
          <Separator />
          {draft.feedback ? (
            <>
              <div className="ek-motion-section-title">{labels.independentFeedback}</div>
              <DataFieldPicker
                key={JSON.stringify(["fb", draft.feedback.device, draft.feedback.propertyId])}
                motionSlot="feedback"
                editable={editable}
                messages={messages}
                binding={
                  draft.feedback.device && draft.feedback.propertyId
                    ? { ...draft.feedback.device, propertyId: draft.feedback.propertyId }
                    : undefined
                }
                onChange={(nextBinding) => handleSourceChange("feedback", nextBinding)}
              />
            </>
          ) : null}
          {isNumeric && !isValveLimits ? (
            <>
              <div className="ek-motion-section-title">{labels.independentParameter}</div>
              <DataFieldPicker
                key={JSON.stringify(["param", draft.parameterDevice, draft.parameterField])}
                motionSlot="parameter"
                editable={editable}
                messages={messages}
                binding={
                  draft.parameterDevice
                    ? { ...draft.parameterDevice, propertyId: draft.parameterField }
                    : undefined
                }
                onChange={(nextBinding) => handleSourceChange("parameter", nextBinding)}
              />
            </>
          ) : null}
          {!isMarker &&
          !isValve &&
          draft.rotationTarget === "rpm" &&
          draft.directionSource !== "constant" ? (
            <>
              <div className="ek-motion-section-title">{msg.rotationDirection}</div>
              <DataFieldPicker
                key={JSON.stringify(["dir", draft.directionDevice, draft.directionField])}
                motionSlot="parameter"
                editable={editable}
                messages={messages}
                binding={
                  draft.directionDevice
                    ? { ...draft.directionDevice, propertyId: draft.directionField }
                    : undefined
                }
                onChange={(nextBinding) => handleSourceChange("direction", nextBinding)}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {fields.fields.length > 0 ? (
        <>
          <Separator />
          <div className="flex flex-col gap-2" data-testid="rotation-pivot-section">
            <div className="ek-motion-section-title">
              <span>{mp.pivotSectionTitle}</span>
              {pivot ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-ek-ui-control=""
                  className="h-6 px-1.5 text-[11px]"
                  name="resetPivot"
                  data-testid="rotation-reset-pivot"
                  disabled={!editable}
                  onClick={() => patchDraft(pivot.reset)}
                >
                  {labels.resetPivot}
                </Button>
              ) : null}
            </div>
            {pivot ? (
              <>
                <HelperText>{labels.dragPivot}</HelperText>
                <div className="ek-motion-pivot-grid">
                  {pivot.grid.map((point) => (
                    <Button
                      key={point.name}
                      type="button"
                      size="sm"
                      data-ek-ui-control=""
                      name={point.name}
                      data-testid={`rotation-${point.name}`}
                      variant={point.active ? "default" : "outline"}
                      title={point.label}
                      aria-label={point.label}
                      aria-pressed={point.active}
                      disabled={!editable}
                      onClick={() => patchDraft(point.values)}
                    >
                      {point.active ? "●" : "○"}
                    </Button>
                  ))}
                </div>
                <div className="ek-motion-grid-2">
                  {pivot.local.map((axis) => (
                    <div key={axis.name} className="ek-motion-field">
                      <label className="ek-motion-field-label" htmlFor={`ek-rot-${axis.name}`}>
                        {labels.localPivot} {axis.axis}
                      </label>
                      <Input
                        id={`ek-rot-${axis.name}`}
                        size="sm"
                        type="number"
                        step="any"
                        tabularNums
                        disabled={!editable}
                        name={axis.name}
                        data-testid={`rotation-${axis.name}`}
                        value={String(axis.value)}
                        suffix="px"
                        onChange={(event) => patchDraft(axis.change(event.target.value))}
                      />
                    </div>
                  ))}
                </div>
              </>
            ) : null}
            <div className="ek-motion-grid-2">
              {fields.fields.map((key) => (
                <div key={key} className="ek-motion-field">
                  <label className="ek-motion-field-label" htmlFor={`ek-rot-${key}`}>
                    {msg[key]}
                  </label>
                  <Input
                    id={`ek-rot-${key}`}
                    size="sm"
                    type="number"
                    step="any"
                    tabularNums
                    min={fields.externalPivot ? undefined : 0}
                    max={fields.externalPivot ? undefined : 100}
                    disabled={!editable}
                    name={key}
                    data-focus-field={key}
                    data-testid={`rotation-${key}`}
                    value={draft[key]}
                    suffix="%"
                    onChange={(event) => patchDraft({ [key]: event.target.value })}
                  />
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}

      {directionAdvancedControls.length > 0 || fields.advanced.length > 0 ? (
        <>
          <Separator />
          {directionAdvancedControls.length > 0 ? (
            <div className="flex flex-col gap-2" data-testid="rotation-direction-advanced">
              <div className="ek-motion-section-title">{mp.directionSectionTitle}</div>
              <div className="ek-motion-grid-2">
                {directionAdvancedControls.map((ctrl) => (
                  <div
                    key={ctrl.key}
                    className={`ek-motion-field${ctrl.table ? " col-span-2" : ""}`}
                  >
                    <label className="ek-motion-field-label" htmlFor={`ek-rot-${ctrl.key}`}>
                      {ctrl.label}
                    </label>
                    {ctrl.choices ? (
                      <Select
                        value={encodeSelectValue(draft[ctrl.key])}
                        disabled={!editable}
                        onValueChange={(value) =>
                          patchDraft({ [ctrl.key]: decodeSelectValue(value) })
                        }
                      >
                        <SelectTrigger
                          id={`ek-rot-${ctrl.key}`}
                          size="sm"
                          name={ctrl.key}
                          data-testid={`rotation-select-${ctrl.key}`}
                          aria-label={ctrl.label}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ctrl.choices.map((choice) => (
                            <SelectItem
                              key={encodeSelectValue(choice.key)}
                              value={encodeSelectValue(choice.key)}
                            >
                              {choice.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        id={`ek-rot-${ctrl.key}`}
                        size="sm"
                        tabularNums
                        disabled={!editable}
                        name={ctrl.key}
                        data-testid={`rotation-input-${ctrl.key}`}
                        value={String(draft[ctrl.key])}
                        onChange={(event) => patchDraft({ [ctrl.key]: event.target.value })}
                      />
                    )}
                  </div>
                ))}
              </div>
              {draft.directionSource === "curve" ||
              draft.directionSource === "piecewise" ||
              draft.directionSource === "linear" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-ek-ui-control=""
                  className="w-full"
                  disabled={!editable}
                  data-testid="open-direction-mapping-dialog"
                  onClick={() => setMappingDialogTarget("direction")}
                >
                  <Sliders size={13} aria-hidden="true" />
                  <span>{mp.editMappingAction}</span>
                </Button>
              ) : null}
            </div>
          ) : null}

          {fields.advanced.length > 0 ? (
            <div className="flex flex-col gap-2" data-testid="rotation-timing-section">
              <div className="ek-motion-section-title">
                <span>{mp.timingSectionTitle}</span>
                {fields.summary ? (
                  <span className="truncate text-[10px] font-normal">{fields.summary}</span>
                ) : null}
              </div>
              <div className="ek-motion-grid-2">
                {fields.advanced.map((ctrl) => (
                  <div key={ctrl.key} className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor={`ek-rot-${ctrl.key}`}>
                      <span className="truncate">{ctrl.label}</span>
                    </label>
                    {ctrl.key === "alternate" ? (
                      <div className="ek-motion-row-toggle h-7 px-2">
                        <span className="text-[11px]">
                          {draft.alternate === "yes" ? labels.yes : labels.no}
                        </span>
                        <Switch
                          size="sm"
                          checked={draft.alternate === "yes"}
                          disabled={!editable}
                          aria-label={ctrl.label}
                          data-testid="rotation-timing-alternate"
                          onCheckedChange={(checked) =>
                            patchDraft({ alternate: checked ? "yes" : "no" })
                          }
                        />
                      </div>
                    ) : ctrl.choices ? (
                      <Select
                        value={encodeSelectValue(draft[ctrl.key])}
                        disabled={!editable}
                        onValueChange={(value) =>
                          patchDraft({ [ctrl.key]: decodeSelectValue(value) })
                        }
                      >
                        <SelectTrigger
                          id={`ek-rot-${ctrl.key}`}
                          size="sm"
                          name={ctrl.key}
                          data-focus-field={ctrl.key}
                          data-testid={`rotation-select-${ctrl.key}`}
                          aria-label={ctrl.label}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ctrl.choices.map((choice) => (
                            <SelectItem
                              key={encodeSelectValue(choice.key)}
                              value={encodeSelectValue(choice.key)}
                            >
                              {choice.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        id={`ek-rot-${ctrl.key}`}
                        size="sm"
                        type="number"
                        step="any"
                        tabularNums
                        disabled={!editable}
                        name={ctrl.key}
                        data-focus-field={ctrl.key}
                        data-testid={`rotation-input-${ctrl.key}`}
                        aria-label={ctrl.label}
                        value={String(draft[ctrl.key])}
                        onChange={(event) => patchDraft({ [ctrl.key]: event.target.value })}
                      />
                    )}
                  </div>
                ))}
              </div>

              {fields.curve ? (
                <svg
                  viewBox="-2 -2 104 44"
                  className="ek-motion-curve-svg"
                  role="img"
                  aria-label={labels.easing}
                  data-testid="rotation-easing-curve"
                >
                  <path d="M0 0 V40 H100" stroke="currentColor" opacity="0.3" fill="none" />
                  <polyline
                    points={fields.curve}
                    stroke="currentColor"
                    strokeWidth="1.5"
                    fill="none"
                  />
                </svg>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );

  const previewExtraContent = previewing ? (
    <>
      <div className="ek-motion-grid-2">
        {fields.limitSamples ? (
          <div className="ek-motion-field col-span-2">
            <label className="ek-motion-field-label" htmlFor="ek-preview-limit-sample">
              {mp.previewLimitSample}
            </label>
            <Select
              value={previewLimitSample}
              disabled={!editable}
              onValueChange={(value) => {
                setPreviewLimitSample(value);
                pushRotationPreview(undefined, undefined, { limitSample: value });
              }}
            >
              <SelectTrigger
                id="ek-preview-limit-sample"
                size="sm"
                name="limitSample"
                data-testid="rotation-preview-limit-sample"
                aria-label={mp.previewLimitSample}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {fields.limitSamples.map((item) => (
                  <SelectItem key={item.key} value={item.key}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : isNumeric ? (
          <div className="ek-motion-field col-span-2">
            <label className="ek-motion-field-label" htmlFor="ek-preview-num-sample">
              {mp.previewNumericSample}
            </label>
            <Input
              id="ek-preview-num-sample"
              size="sm"
              type="number"
              step="any"
              tabularNums
              name="numericSample"
              data-testid="rotation-preview-numeric-sample"
              disabled={!editable}
              value={previewNumericSample}
              onChange={(event) => {
                setPreviewNumericSample(event.target.value);
                pushRotationPreview(undefined, undefined, { numericSample: event.target.value });
              }}
            />
          </div>
        ) : null}

        {draft.feedback ? (
          <div className="ek-motion-field col-span-2">
            <label className="ek-motion-field-label" htmlFor="ek-preview-fb-sample">
              {mp.previewFeedbackSample}
            </label>
            <Select
              value={previewFeedbackSample}
              disabled={!editable}
              onValueChange={(value) => {
                setPreviewFeedbackSample(value);
                pushRotationPreview(undefined, undefined, { feedbackSample: value });
              }}
            >
              <SelectTrigger
                id="ek-preview-fb-sample"
                size="sm"
                name="feedbackSample"
                data-testid="rotation-preview-feedback-sample"
                aria-label={mp.previewFeedbackSample}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {fields.samples.choices.map((entry) => (
                  <SelectItem key={entry.key} value={entry.key}>
                    {entry.label}
                  </SelectItem>
                ))}
                <SelectItem value="null">{labels.empty}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {draft.directionSource !== "constant" && draft.rotationTarget === "rpm" ? (
          <div className="ek-motion-field col-span-2">
            <label className="ek-motion-field-label" htmlFor="ek-preview-dir-sample">
              {mp.previewDirectionSample}
            </label>
            <Input
              id="ek-preview-dir-sample"
              size="sm"
              type="number"
              step="any"
              tabularNums
              name="directionSample"
              data-testid="rotation-preview-direction-sample"
              disabled={!editable}
              value={previewDirectionSample}
              onChange={(event) => {
                setPreviewDirectionSample(event.target.value);
                pushRotationPreview(undefined, undefined, { directionSample: event.target.value });
              }}
            />
          </div>
        ) : null}

        <div className="ek-motion-field col-span-2">
          <label className="ek-motion-field-label" htmlFor="ek-preview-scope">
            {mp.previewScopeLabel}
          </label>
          <Select
            value={previewScope}
            disabled={!editable}
            onValueChange={(value) => {
              const nextScope = value as MotionPreview["scope"];
              setPreviewScope(nextScope);
              pushRotationPreview(undefined, undefined, { scope: nextScope });
            }}
          >
            <SelectTrigger
              id="ek-preview-scope"
              size="sm"
              name="previewScope"
              data-testid="rotation-preview-scope"
              aria-label={msg.previewScope}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MOTION_PREVIEW_SCOPES.map((scope) => (
                <SelectItem key={scope} value={scope}>
                  {msg[scope]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="ek-motion-preview-btn-row">
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-ek-ui-control=""
          data-testid="rotation-preview-pause"
          onClick={() => handlePreviewControl("pauseToggle")}
        >
          {previewPaused ? (
            <Play size={12} aria-hidden="true" />
          ) : (
            <Pause size={12} aria-hidden="true" />
          )}
          <span>{previewPaused ? mp.previewResume : mp.previewPause}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-ek-ui-control=""
          data-testid="rotation-preview-reset"
          onClick={() => handlePreviewControl("reset")}
        >
          <RotateCcw size={12} aria-hidden="true" />
          <span>{mp.previewReset}</span>
        </Button>
        {fields.fixed ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-ek-ui-control=""
              data-testid="rotation-preview-stop-test"
              onClick={() => handlePreviewControl("stop")}
            >
              <Square size={11} aria-hidden="true" />
              <span>{mp.previewStopAction}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-ek-ui-control=""
              data-testid="rotation-preview-trigger"
              onClick={() => handlePreviewControl("trigger")}
            >
              <Zap size={11} aria-hidden="true" />
              <span>{mp.previewTrigger}</span>
            </Button>
          </>
        ) : null}
      </div>
    </>
  ) : undefined;

  return (
    <>
      <MotionRuleDetailLayout
        ref={layoutRef}
        detail={detail}
        editable={editable}
        messages={messages}
        showUnboundGuidance={showUnboundGuidance}
        canUseIndependentSource={!isMarker}
        previewing={previewing}
        previewRate={previewRate}
        showSampleInput={false}
        focusField={focusField}
        advanced={advancedContent}
        previewExtra={previewExtraContent}
        onBack={onBack}
        onToggle={onToggle}
        onDelete={onDelete}
        onBindDevice={onBindDevice}
        onTogglePreview={handleToggleRotationPreview}
        onPreviewRateChange={onPreviewRateChange}
        onFocusFieldHandled={onFocusFieldHandled}
      >
        <IllustrationBlockedNotice scope="rotation" visible={isIllustrative} messages={messages} />

        {/* Step 1: Driver Mode Segmented Switch */}
        {!isValve ? (
          <section className="ek-motion-section" data-testid="rotation-driver-section">
            <div className="ek-motion-section-title">{mp.driverSectionLabel}</div>
            <div
              className="ek-motion-segmented ek-motion-segmented--4"
              role="radiogroup"
              aria-label={mp.driverSectionLabel}
              data-testid="rotation-driver-segmented"
            >
              <button
                type="button"
                role="radio"
                className="ek-motion-segmented-btn"
                disabled={!editable}
                aria-checked={driverMode === "feedback"}
                data-testid="rotation-driver-feedback"
                onClick={() => selectDriverMode("feedback")}
              >
                {mp.driverFeedback}
              </button>
              <button
                type="button"
                role="radio"
                className="ek-motion-segmented-btn"
                disabled={!editable}
                aria-checked={driverMode === "numeric"}
                data-testid="rotation-driver-numeric"
                onClick={() => selectDriverMode("numeric")}
              >
                {mp.driverNumeric}
              </button>
              <button
                type="button"
                role="radio"
                className="ek-motion-segmented-btn"
                disabled={!editable}
                aria-checked={driverMode === "conditions"}
                data-testid="rotation-driver-conditions"
                onClick={() => selectDriverMode("conditions")}
              >
                {mp.driverConditions}
              </button>
              <button
                type="button"
                role="radio"
                className="ek-motion-segmented-btn"
                disabled={!editable || Boolean(draft.target)}
                aria-checked={driverMode === "auto"}
                data-testid="rotation-driver-auto"
                onClick={() => selectDriverMode("auto")}
              >
                {mp.driverAuto}
              </button>
            </div>
          </section>
        ) : null}

        {/* Step 2A: Feedback Driver Core */}
        {draft.feedback && !isValve ? (
          <section className="ek-motion-section" data-testid="rotation-feedback-section">
            <div className="ek-motion-section-title">
              <span>{independentFeedback ? labels.independentFeedback : msg.currentDevice}</span>
              {independentFeedback ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-ek-ui-control=""
                  className="h-6 px-1.5 text-[11px]"
                  onClick={() => layoutRef.current?.openAdvanced()}
                >
                  {mp.advancedSettings}
                </Button>
              ) : null}
            </div>

            {independentFeedback ? (
              <div className="text-xs font-medium break-all">
                {independentFeedback.connectionId} / {independentFeedback.deviceId} /{" "}
                {draft.feedback.propertyId || "—"}
              </div>
            ) : (
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-rot-feedback-field">
                  {msg.feedbackField}
                </label>
                <Select
                  value={encodeSelectValue(draft.feedback.propertyId ?? "")}
                  disabled={!editable}
                  onValueChange={handleFeedbackFieldChange}
                >
                  <SelectTrigger
                    id="ek-rot-feedback-field"
                    size="sm"
                    name="feedbackField"
                    data-focus-field="feedbackField"
                    data-testid="rotation-feedback-field"
                    aria-label={msg.feedbackField}
                  >
                    <SelectValue placeholder={mp.selectPlaceholder}>
                      {options.fields.find((f) => f.key === draft.feedback?.propertyId)?.label ??
                        "—"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>—</SelectItem>
                    {options.fields.map((field) => (
                      <SelectItem key={field.key} value={field.key}>
                        {field.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="ek-motion-grid-2">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-rot-running-val">
                  {msg.runningValue}
                </label>
                <Select
                  value={
                    draft.feedback.running !== undefined
                      ? JSON.stringify(draft.feedback.running)
                      : EMPTY_SELECT_VALUE
                  }
                  disabled={!editable || !options.choices.length}
                  onValueChange={(value) => handleFeedbackMatchChange("running", value)}
                >
                  <SelectTrigger
                    id="ek-rot-running-val"
                    size="sm"
                    name="runningValue"
                    data-focus-field="runningValue"
                    data-testid="rotation-running-value"
                    aria-label={msg.runningValue}
                  >
                    <SelectValue>
                      {draft.feedback.running !== undefined
                        ? (options.choices.find(
                            (c) => c.key === JSON.stringify(draft.feedback?.running),
                          )?.label ?? String(draft.feedback.running))
                        : "—"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>—</SelectItem>
                    {options.choices.map((entry) => (
                      <SelectItem key={entry.key} value={entry.key}>
                        {entry.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-rot-offline-val">
                  {msg.offlineValue}
                </label>
                <Select
                  value={
                    draft.feedback.offline !== undefined
                      ? JSON.stringify(draft.feedback.offline)
                      : EMPTY_SELECT_VALUE
                  }
                  disabled={
                    !editable || !options.choices.length || draft.feedback.running === undefined
                  }
                  onValueChange={(value) => handleFeedbackMatchChange("offline", value)}
                >
                  <SelectTrigger
                    id="ek-rot-offline-val"
                    size="sm"
                    name="offlineValue"
                    data-focus-field="offlineValue"
                    data-testid="rotation-offline-value"
                    aria-label={msg.offlineValue}
                  >
                    <SelectValue>
                      {draft.feedback.offline !== undefined
                        ? (options.choices.find(
                            (c) => c.key === JSON.stringify(draft.feedback?.offline),
                          )?.label ?? String(draft.feedback.offline))
                        : "—"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>—</SelectItem>
                    {options.choices.map((entry) => (
                      <SelectItem
                        key={entry.key}
                        value={entry.key}
                        disabled={entry.value === draft.feedback?.running}
                      >
                        {entry.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {isPending ? <HelperText>{msg.pendingFeedback}</HelperText> : null}
            {binding && localEndpoint && !options.fields.length ? (
              <HelperText>{msg.feedbackMissing}</HelperText>
            ) : null}
          </section>
        ) : null}

        {/* Step 2B: Conditions Driver Summary Card */}
        {draft.conditions ? (
          <section className="ek-motion-section" data-testid="rotation-conditions-summary">
            <div className="ek-motion-section-title">
              <span>{labels.conditionGroups}</span>
              <Badge variant={compileConditions(draft.conditions) ? "live" : "pending"}>
                {activeTriggerLabel}
              </Badge>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-ek-ui-control=""
              className="w-full"
              disabled={!editable}
              data-testid="open-condition-builder"
              onClick={openConditionsEditor}
            >
              <GitBranch size={13} aria-hidden="true" />
              <span>{mp.editConditionsAction}</span>
            </Button>
          </section>
        ) : null}

        {/* Step 2C: Numeric Parameter / Valve Core */}
        {showParameterInCore && parameterCoreControls.length > 0 ? (
          <section className="ek-motion-section" data-testid="rotation-parameter-section">
            <div className="ek-motion-section-title">
              <span>{isValve ? fields.title : labels.parameterSource}</span>
            </div>
            <div className="ek-motion-grid-2">
              {parameterCoreControls.map((ctrl) => (
                <div
                  key={ctrl.key}
                  className={`ek-motion-field${ctrl.table || ctrl.key === "parameterField" ? " col-span-2" : ""}`}
                >
                  <label className="ek-motion-field-label" htmlFor={`ek-rot-${ctrl.key}`}>
                    <span className="truncate">{ctrl.label}</span>
                  </label>
                  {ctrl.choices ? (
                    <Select
                      value={encodeSelectValue(draft[ctrl.key])}
                      disabled={!editable}
                      onValueChange={(value) =>
                        patchDraft(
                          { [ctrl.key]: decodeSelectValue(value) },
                          { autoEnableOnReady: ctrl.key === "parameterField" },
                        )
                      }
                    >
                      <SelectTrigger
                        id={`ek-rot-${ctrl.key}`}
                        size="sm"
                        name={ctrl.key}
                        data-focus-field={ctrl.key}
                        data-testid={`rotation-select-${ctrl.key}`}
                        aria-label={ctrl.label}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ctrl.choices.map((choice) => (
                          <SelectItem
                            key={encodeSelectValue(choice.key)}
                            value={encodeSelectValue(choice.key)}
                          >
                            {choice.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={`ek-rot-${ctrl.key}`}
                      size="sm"
                      tabularNums
                      type={ctrl.table ? "text" : "number"}
                      maxLength={ctrl.table ? 2048 : undefined}
                      step="any"
                      disabled={!editable}
                      name={ctrl.key}
                      data-focus-field={ctrl.key}
                      data-testid={`rotation-input-${ctrl.key}`}
                      aria-label={ctrl.label}
                      value={String(draft[ctrl.key])}
                      suffix={
                        ctrl.key === "followMs" ? "ms" : ctrl.key === "angle" ? "°" : undefined
                      }
                      onChange={(event) => patchDraft({ [ctrl.key]: event.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>

            {draft.parameterSource === "curve" || draft.parameterSource === "piecewise" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-ek-ui-control=""
                className="w-full"
                disabled={!editable}
                data-testid="open-mapping-curve-dialog"
                onClick={() => setMappingDialogTarget("parameter")}
              >
                <Sliders size={13} aria-hidden="true" />
                <span>{mp.editMappingAction}</span>
              </Button>
            ) : null}

            {isPending && isValve ? <HelperText>{labels.pendingValve}</HelperText> : null}
          </section>
        ) : null}

        {/* Step 3: Speed (rpm + Slider), Direction & Restore Preset */}
        {showSpeedCoreSection ? (
          <section className="ek-motion-section" data-testid="rotation-speed-section">
            <div className="ek-motion-section-title">
              <span>{mp.rotationCoreSection}</span>
              {restorePresetRule ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-ek-ui-control=""
                  className="h-6 px-1.5 text-[11px]"
                  name="restorePump"
                  data-testid="rotation-restore-preset"
                  disabled={!editable}
                  onClick={handleRestorePreset}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>{labels[rotorLabels(node.type, draft.target, impellerPart).restore]}</span>
                </Button>
              ) : null}
            </div>

            {showSpeedInputs ? (
              <>
                <div className="ek-motion-grid-2">
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-rot-rpm">
                      {draft.speedUnit === "seconds" ? labels.period : labels.speed}
                    </label>
                    <Input
                      id="ek-rot-rpm"
                      size="sm"
                      type="number"
                      min={0}
                      max={draft.speedUnit === "perMinute" ? ROTATION_LIMITS.rpm : undefined}
                      step="any"
                      tabularNums
                      name="rpm"
                      data-focus-field="rpm"
                      data-testid="rotation-rpm-input"
                      aria-label={msg.rpm}
                      disabled={!editable}
                      value={draft.rpm}
                      suffix={speedUnitSuffix}
                      onChange={(event) => patchDraft({ rpm: event.target.value })}
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-rot-speed-unit">
                      {labels.speedUnit}
                    </label>
                    <Select
                      value={draft.speedUnit}
                      disabled={!editable}
                      onValueChange={(value) =>
                        patchDraft({
                          speedUnit: value as RotationDraftValues["speedUnit"],
                        })
                      }
                    >
                      <SelectTrigger
                        id="ek-rot-speed-unit"
                        size="sm"
                        name="speedUnit"
                        data-testid="rotation-speed-unit"
                        aria-label={labels.speedUnit}
                      >
                        <SelectValue>{labels[draft.speedUnit]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="perMinute">{labels.perMinute}</SelectItem>
                        <SelectItem value="rps">{labels.rps}</SelectItem>
                        <SelectItem value="seconds">{labels.seconds}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="ek-motion-slider-row">
                  <Slider
                    value={[Math.min(sliderMax, speedNumericValue)]}
                    min={0}
                    max={sliderMax}
                    step={sliderStep}
                    disabled={!editable}
                    ariaLabel={msg.rotationRange}
                    data-testid="rotation-rpm-slider"
                    onValueChange={handleSpeedSliderInput}
                    onValueCommit={handleSpeedSliderCommit}
                  />
                  <span className="ek-motion-slider-value">
                    {draft.rpm || "0"} {speedUnitSuffix}
                  </span>
                </div>
              </>
            ) : null}

            {showConstantDirection ? (
              <div className="ek-motion-field">
                <span className="ek-motion-field-label">{msg.rotationDirection}</span>
                <div
                  className="ek-motion-segmented ek-motion-segmented--2"
                  role="radiogroup"
                  aria-label={msg.rotationDirection}
                  data-testid="rotation-direction-segmented"
                >
                  <button
                    type="button"
                    role="radio"
                    className="ek-motion-segmented-btn"
                    disabled={!editable}
                    aria-checked={draft.direction === "clockwise"}
                    data-testid="rotation-dir-cw"
                    onClick={() => patchDraft({ direction: "clockwise" })}
                  >
                    {msg.clockwise}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    className="ek-motion-segmented-btn"
                    disabled={!editable}
                    aria-checked={draft.direction === "counterclockwise"}
                    data-testid="rotation-dir-ccw"
                    onClick={() => patchDraft({ direction: "counterclockwise" })}
                  >
                    {msg.counterclockwise}
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Validation Notes & Errors */}
        {fields.notes.map((note) => (
          <div key={note} className="ek-motion-inline-warn" role="status">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="break-words">{note}</span>
          </div>
        ))}
        {fields.error ? (
          <div className="ek-motion-inline-alert" role="alert">
            <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="break-words">{fields.error}</span>
          </div>
        ) : null}
      </MotionRuleDetailLayout>

      {draft.conditions ? (
        <ConditionBuilderDialog
          open={conditionDialogOpen}
          editable={editable}
          conditions={draft.conditions}
          trigger={draft.trigger}
          messages={messages}
          onOpenChange={setConditionDialogOpen}
          onConditionsChange={handleConditionsUpdate}
          onTriggerChange={handleTriggerUpdate}
        />
      ) : null}

      {activeMappingDialogProps ? (
        <MappingCurveDialog
          open={mappingDialogTarget !== null}
          editable={editable}
          source={activeMappingDialogProps.source}
          points={activeMappingDialogProps.points}
          unitLabel={activeMappingDialogProps.unitLabel}
          title={activeMappingDialogProps.title}
          messages={messages}
          onOpenChange={(open) => {
            if (!open) setMappingDialogTarget(null);
          }}
          onPointsChange={handleMappingPointsUpdate}
        />
      ) : null}
    </>
  );
}
