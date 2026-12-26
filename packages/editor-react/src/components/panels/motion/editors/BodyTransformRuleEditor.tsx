import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Pause, Play, RotateCcw } from "lucide-react";
import {
  MOTION_PREVIEW_SCOPES,
  transformEffects,
  transformFields,
  transformForm,
  transformModes,
  updateTransform,
  type BodyTransform,
  type DeepReadonly,
  type MotionPreview,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { useMotionNavigation } from "../../../../motionNavigation";
import { Button } from "../../../ui/button";
import { Input } from "../../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../ui/select";
import { Slider } from "../../../ui/slider";
import { Switch } from "../../../ui/switch";
import { IllustrationBlockedNotice } from "../../node/IllustrationBlockedNotice";
import { MotionRuleDetailLayout } from "../MotionRuleDetailLayout";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

type TransformFieldsState = ReturnType<typeof transformFields>;

export interface BodyTransformRuleEditorProps {
  node: DeepReadonly<NodeInstance>;
  detail: MotionRuleDetailMeta;
  transformIndex: number;
  editable: boolean;
  previewing: boolean;
  previewRate: MotionPreviewRate;
  focusField?: string;
  messages: ReactEditorMessages;
  onBack: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
  onBindDevice: () => void;
  onTogglePreview: () => void;
  onPreviewRateChange: (rate: MotionPreviewRate) => void;
  onFocusFieldHandled: () => void;
}

export function BodyTransformRuleEditor({
  node,
  detail,
  transformIndex,
  editable,
  previewing,
  previewRate,
  focusField,
  messages,
  onBack,
  onToggle,
  onDelete,
  onBindDevice,
  onTogglePreview,
  onPreviewRateChange,
  onFocusFieldHandled,
}: BodyTransformRuleEditorProps) {
  const controller = useEditorController();
  const nav = useMotionNavigation();
  const msg = messages.sidebar;
  const labels = msg.rotationFeedback;
  const mp = messages.motionPanel;

  const [previewPaused, setPreviewPaused] = useState(false);
  const [previewScope, setPreviewScope] = useState<MotionPreview["scope"]>("rule");

  useEffect(() => {
    if (!previewing) {
      setPreviewPaused(false);
      setPreviewScope("rule");
    }
  }, [previewing]);

  const effects = useMemo(() => transformEffects(node.motion?.transform), [node.motion?.transform]);
  const currentEffect = effects[transformIndex];
  const effectKeyStr = JSON.stringify(currentEffect ?? null);
  const [values, setValues] = useState<TransformFieldsState>(() => transformFields(currentEffect));
  const lastCommittedKeyRef = useRef(effectKeyStr);

  useEffect(() => {
    if (effectKeyStr === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = effectKeyStr;
    setValues(transformFields(currentEffect));
  }, [effectKeyStr, currentEffect]);

  const isEnabled = currentEffect?.enabled ?? true;
  const form = useMemo(() => transformForm(values, labels, isEnabled), [values, labels, isEnabled]);
  const availableModes = useMemo(
    () => transformModes(values.kind, values.space),
    [values.kind, values.space],
  );

  function togglePreviewPause(): void {
    if (!previewing) return;
    const nextPaused = !previewPaused;
    setPreviewPaused(nextPaused);
    nav?.controlIsolatedPreview?.({ paused: nextPaused });
  }

  function resetPreview(): void {
    if (!previewing) return;
    nav?.controlIsolatedPreview?.("reset");
  }

  function handleSetPreviewScope(scope: MotionPreview["scope"]): void {
    setPreviewScope(scope);
    if (previewing) {
      nav?.controlIsolatedPreview?.({ scope });
    }
  }

  function patchValuesDraftOnly(patch: Partial<TransformFieldsState>): void {
    if (!editable) return;
    setValues((prev) => ({ ...prev, ...patch }));
  }

  function patchValues(patch: Partial<TransformFieldsState>): void {
    if (!editable) return;
    const next = { ...values, ...patch };
    setValues(next);
    const evaluated = transformForm(next, labels, isEnabled);
    if (!evaluated.rule) return;
    const key = JSON.stringify(evaluated.rule);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    const clonedTransform = node.motion?.transform
      ? (structuredClone(node.motion.transform) as BodyTransform)
      : undefined;
    controller.actions.setBodyTransform(
      node.id,
      updateTransform(clonedTransform, transformIndex, evaluated.rule),
    );
  }

  const minOpacityNum = (() => {
    const n = Number(values.min);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.3;
  })();
  const maxOpacityNum = (() => {
    const n = Number(values.max);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
  })();
  const turnDegNum = (() => {
    const n = Number(values.degrees);
    return Number.isFinite(n) ? Math.min(360, Math.max(-360, n)) : 90;
  })();

  const advancedContent = (
    <>
      <div className="ek-motion-section-title">{mp.transformAdvancedSection}</div>
      <div className="ek-motion-grid-2">
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-tf-target">
            {labels.target}
          </label>
          <Select
            value={values.target}
            disabled={!editable}
            onValueChange={(value) => patchValues({ target: value as BodyTransform["target"] })}
          >
            <SelectTrigger
              id="ek-tf-target"
              size="sm"
              name="transformTarget"
              data-testid="transform-target-select"
              aria-label={labels.target}
            >
              <SelectValue>{labels[values.target]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="body">{labels.body}</SelectItem>
              <SelectItem value="whole">{labels.whole}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-tf-comp">
            {labels.composition}
          </label>
          <Select
            value={form.composition}
            disabled={!editable}
            onValueChange={(value) =>
              patchValues({
                composition: value as NonNullable<BodyTransform["composition"]>,
              })
            }
          >
            <SelectTrigger
              id="ek-tf-comp"
              size="sm"
              name="transformComposition"
              data-testid="transform-composition-select"
              aria-label={labels.composition}
            >
              <SelectValue>{labels[form.composition]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {availableModes.map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {labels[mode]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {form.composition === "replace" ? (
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-tf-priority">
            {labels.priority}
          </label>
          <Input
            id="ek-tf-priority"
            size="sm"
            type="number"
            step="1"
            tabularNums
            name="transformPriority"
            disabled={!editable}
            value={values.priority}
            onChange={(event) => patchValues({ priority: event.target.value })}
          />
        </div>
      ) : null}

      {values.kind === "scale" ? (
        <div className="ek-motion-grid-2">
          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-tf-px">
              {labels.pivotX}
            </label>
            <Input
              id="ek-tf-px"
              size="sm"
              type="number"
              min={0}
              max={100}
              step="any"
              tabularNums
              name="transformPivotX"
              disabled={!editable}
              value={values.pivotX}
              suffix="%"
              onChange={(event) => patchValues({ pivotX: event.target.value })}
            />
          </div>
          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-tf-py">
              {labels.pivotY}
            </label>
            <Input
              id="ek-tf-py"
              size="sm"
              type="number"
              min={0}
              max={100}
              step="any"
              tabularNums
              name="transformPivotY"
              disabled={!editable}
              value={values.pivotY}
              suffix="%"
              onChange={(event) => patchValues({ pivotY: event.target.value })}
            />
          </div>
        </div>
      ) : null}
    </>
  );

  const previewExtraContent = previewing ? (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="transform-preview-controls">
      <div className="ek-motion-segmented ek-motion-segmented--2 flex-1">
        {MOTION_PREVIEW_SCOPES.map((scope) => (
          <button
            key={scope}
            type="button"
            className="ek-motion-segmented-btn"
            aria-checked={previewScope === scope}
            data-testid={`transform-preview-scope-${scope}`}
            onClick={() => handleSetPreviewScope(scope)}
          >
            {msg[scope]}
          </button>
        ))}
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-ek-ui-control=""
        className="h-7 px-2 text-xs"
        name={previewPaused ? "resumeTransform" : "pauseTransform"}
        data-testid="transform-preview-pause"
        onClick={togglePreviewPause}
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
        className="h-7 px-2 text-xs"
        name="resetTransform"
        data-testid="transform-preview-reset"
        onClick={resetPreview}
      >
        <RotateCcw size={12} aria-hidden="true" />
        <span>{mp.previewReset}</span>
      </Button>
    </div>
  ) : undefined;

  return (
    <MotionRuleDetailLayout
      detail={detail}
      editable={editable}
      messages={messages}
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
      onTogglePreview={onTogglePreview}
      onPreviewRateChange={onPreviewRateChange}
      onFocusFieldHandled={onFocusFieldHandled}
    >
      <IllustrationBlockedNotice
        scope="transform"
        visible={effects.length > 0}
        messages={messages}
      />

      <section className="ek-motion-section" data-testid="transform-core-section">
        <div className="ek-motion-section-title">{mp.transformCoreSection}</div>

        <div className="ek-motion-grid-2">
          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-tf-kind">
              {labels.kind}
            </label>
            <Select
              value={values.kind}
              disabled={!editable}
              onValueChange={(value) => patchValues({ kind: value as BodyTransform["kind"] })}
            >
              <SelectTrigger
                id="ek-tf-kind"
                size="sm"
                name="transformKind"
                data-testid="transform-kind-select"
                aria-label={labels.kind}
              >
                <SelectValue>{labels[values.kind]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="breathe">{labels.breathe}</SelectItem>
                <SelectItem value="scale">{labels.scale}</SelectItem>
                <SelectItem value="move">{labels.move}</SelectItem>
                <SelectItem value="opacity">{labels.opacity}</SelectItem>
                <SelectItem value="turn">{labels.turn}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-tf-period">
              {labels.periodMs}
            </label>
            <Input
              id="ek-tf-period"
              size="sm"
              type="number"
              min={100}
              step={50}
              tabularNums
              name="transformPeriodMs"
              data-testid="transform-period-input"
              disabled={!editable}
              value={values.periodMs}
              suffix="ms"
              onChange={(event) => patchValues({ periodMs: event.target.value })}
            />
          </div>
        </div>

        {values.kind !== "breathe" ? (
          <div className="ek-motion-row-toggle">
            <span className="ek-motion-row-toggle-label">{labels.alternate}</span>
            <Switch
              size="sm"
              checked={values.alternate === "yes"}
              disabled={!editable}
              aria-label={labels.alternate}
              data-testid="transform-alternate-switch"
              onCheckedChange={(checked) => patchValues({ alternate: checked ? "yes" : "no" })}
            />
          </div>
        ) : null}

        {values.kind === "move" ? (
          <>
            <div className="ek-motion-field">
              <span className="ek-motion-field-label">{labels.space}</span>
              <div
                className="ek-motion-segmented ek-motion-segmented--2"
                role="radiogroup"
                aria-label={labels.space}
                data-testid="transform-space-segmented"
              >
                <button
                  type="button"
                  role="radio"
                  className="ek-motion-segmented-btn"
                  disabled={!editable}
                  aria-checked={values.space === "relative"}
                  data-testid="transform-space-relative"
                  onClick={() => patchValues({ space: "relative" })}
                >
                  {labels.relative}
                </button>
                <button
                  type="button"
                  role="radio"
                  className="ek-motion-segmented-btn"
                  disabled={!editable}
                  aria-checked={values.space === "absolute"}
                  data-testid="transform-space-absolute"
                  onClick={() => patchValues({ space: "absolute" })}
                >
                  {labels.absolute}
                </button>
              </div>
            </div>

            <div className="ek-motion-grid-2">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-tf-fromX">
                  {labels.fromX}
                </label>
                <Input
                  id="ek-tf-fromX"
                  size="sm"
                  type="number"
                  step="any"
                  tabularNums
                  name="transformFromX"
                  disabled={!editable}
                  value={values.fromX}
                  suffix="px"
                  onChange={(event) => patchValues({ fromX: event.target.value })}
                />
              </div>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-tf-fromY">
                  {labels.fromY}
                </label>
                <Input
                  id="ek-tf-fromY"
                  size="sm"
                  type="number"
                  step="any"
                  tabularNums
                  name="transformFromY"
                  disabled={!editable}
                  value={values.fromY}
                  suffix="px"
                  onChange={(event) => patchValues({ fromY: event.target.value })}
                />
              </div>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-tf-toX">
                  {labels.toX}
                </label>
                <Input
                  id="ek-tf-toX"
                  size="sm"
                  type="number"
                  step="any"
                  tabularNums
                  name="transformToX"
                  disabled={!editable}
                  value={values.toX}
                  suffix="px"
                  onChange={(event) => patchValues({ toX: event.target.value })}
                />
              </div>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-tf-toY">
                  {labels.toY}
                </label>
                <Input
                  id="ek-tf-toY"
                  size="sm"
                  type="number"
                  step="any"
                  tabularNums
                  name="transformToY"
                  disabled={!editable}
                  value={values.toY}
                  suffix="px"
                  onChange={(event) => patchValues({ toY: event.target.value })}
                />
              </div>
            </div>
          </>
        ) : values.kind === "scale" ? (
          <>
            <div className="ek-motion-row-toggle">
              <span className="ek-motion-row-toggle-label">{labels.linked}</span>
              <Switch
                size="sm"
                checked={values.linked === "yes"}
                disabled={!editable}
                aria-label={labels.linked}
                data-testid="transform-linked-switch"
                onCheckedChange={(checked) => patchValues({ linked: checked ? "yes" : "no" })}
              />
            </div>
            <div className="ek-motion-grid-2">
              <div className={`ek-motion-field${values.linked === "yes" ? " col-span-2" : ""}`}>
                <label className="ek-motion-field-label" htmlFor="ek-tf-x">
                  {labels.x}
                </label>
                <Input
                  id="ek-tf-x"
                  size="sm"
                  type="number"
                  step="0.05"
                  tabularNums
                  name="transformX"
                  disabled={!editable}
                  value={values.x}
                  suffix="×"
                  onChange={(event) => patchValues({ x: event.target.value })}
                />
              </div>
              {values.linked !== "yes" ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label" htmlFor="ek-tf-y">
                    {labels.y}
                  </label>
                  <Input
                    id="ek-tf-y"
                    size="sm"
                    type="number"
                    step="0.05"
                    tabularNums
                    name="transformY"
                    disabled={!editable}
                    value={values.y}
                    suffix="×"
                    onChange={(event) => patchValues({ y: event.target.value })}
                  />
                </div>
              ) : null}
            </div>
          </>
        ) : values.kind === "opacity" ? (
          <>
            <div className="ek-motion-field">
              <div className="ek-motion-field-label">
                <span>{labels.min}</span>
                <span className="tabular-nums">{values.min}</span>
              </div>
              <div className="ek-motion-slider-row">
                <Slider
                  value={[minOpacityNum]}
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={!editable}
                  ariaLabel={labels.min}
                  onValueChange={(vals) => {
                    if (vals.length) patchValuesDraftOnly({ min: String(vals[0]!) });
                  }}
                  onValueCommit={(vals) => {
                    if (vals.length) patchValues({ min: String(vals[0]!) });
                  }}
                />
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={1}
                  step="0.05"
                  tabularNums
                  className="w-16"
                  name="transformMin"
                  data-testid="transform-min-input"
                  disabled={!editable}
                  value={values.min}
                  onChange={(event) => patchValues({ min: event.target.value })}
                />
              </div>
            </div>
            <div className="ek-motion-field">
              <div className="ek-motion-field-label">
                <span>{labels.max}</span>
                <span className="tabular-nums">{values.max}</span>
              </div>
              <div className="ek-motion-slider-row">
                <Slider
                  value={[maxOpacityNum]}
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={!editable}
                  ariaLabel={labels.max}
                  onValueChange={(vals) => {
                    if (vals.length) patchValuesDraftOnly({ max: String(vals[0]!) });
                  }}
                  onValueCommit={(vals) => {
                    if (vals.length) patchValues({ max: String(vals[0]!) });
                  }}
                />
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={1}
                  step="0.05"
                  tabularNums
                  className="w-16"
                  name="transformMax"
                  data-testid="transform-max-input"
                  disabled={!editable}
                  value={values.max}
                  onChange={(event) => patchValues({ max: event.target.value })}
                />
              </div>
            </div>
          </>
        ) : values.kind === "turn" ? (
          <div className="ek-motion-field">
            <div className="ek-motion-field-label">
              <span>{labels.degrees}</span>
              <span className="tabular-nums">{values.degrees}°</span>
            </div>
            <div className="ek-motion-slider-row">
              <Slider
                value={[turnDegNum]}
                min={-360}
                max={360}
                step={5}
                disabled={!editable}
                ariaLabel={labels.degrees}
                onValueChange={(vals) => {
                  if (vals.length) patchValuesDraftOnly({ degrees: String(vals[0]!) });
                }}
                onValueCommit={(vals) => {
                  if (vals.length) patchValues({ degrees: String(vals[0]!) });
                }}
              />
              <Input
                size="sm"
                type="number"
                step="any"
                tabularNums
                className="w-20"
                name="transformDegrees"
                disabled={!editable}
                value={values.degrees}
                suffix="°"
                onChange={(event) => patchValues({ degrees: event.target.value })}
              />
            </div>
          </div>
        ) : null}
      </section>

      {!form.rule ? (
        <div className="ek-motion-inline-alert" role="alert">
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{labels.invalidTransform}</span>
        </div>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
