import { useEffect, useState } from "react";
import {
  changeEmphasis,
  emphasisFields,
  emphasisKinds,
  emphasisOptions,
  type DeepReadonly,
  type Emphasis,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { ColorSwatchInput } from "../../../ui/color-swatch-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../ui/select";
import { Slider } from "../../../ui/slider";
import { IllustrationBlockedNotice } from "../../node/IllustrationBlockedNotice";
import { HelperText } from "../../panelShared";
import { MotionRuleDetailLayout } from "../MotionRuleDetailLayout";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

const ACTIVE_EMPHASIS_KINDS = ["glow", "blink", "shake"] as const;

export interface EmphasisRuleEditorProps {
  node: DeepReadonly<NodeInstance>;
  detail: MotionRuleDetailMeta;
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

export function EmphasisRuleEditor({
  node,
  detail,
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
}: EmphasisRuleEditorProps) {
  const controller = useEditorController();
  const labels = messages.sidebar.rotationFeedback;
  const rule = node.motion?.emphasis;
  const subOption = rule ? emphasisOptions(rule) : null;
  const subOptionLabel = subOption
    ? (() => {
        const matched = subOption.options.find(([k]) => k === subOption.value);
        return matched ? labels[matched[1]] : "";
      })()
    : "";
  const sliderFields = rule ? emphasisFields(rule) : [];

  const [draggingValues, setDraggingValues] = useState<Record<string, number>>({});
  const ruleKey = JSON.stringify(rule ?? null);

  useEffect(() => {
    setDraggingValues({});
  }, [ruleKey]);

  function displaySliderValue(field: { key: string; value: number }): number {
    return draggingValues[field.key] ?? field.value;
  }

  function updateEmphasis(key: string, value: string): void {
    if (!editable || !rule) return;
    const next = changeEmphasis(structuredClone(rule) as Emphasis, key, value);
    if (next) {
      controller.actions.setEmphasis(
        node.id,
        rule.enabled === false ? { ...next, enabled: false } : next,
      );
    }
  }

  function handleSliderDrag(key: string, values: number[]): void {
    if (!editable || !values.length) return;
    setDraggingValues((prev) => ({ ...prev, [key]: values[0]! }));
  }

  function handleSliderCommit(key: string, values: number[]): void {
    if (!editable || !values.length) return;
    setDraggingValues((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    updateEmphasis(key, String(values[0]!));
  }

  return (
    <MotionRuleDetailLayout
      detail={detail}
      editable={editable}
      messages={messages}
      previewing={previewing}
      previewRate={previewRate}
      showSampleInput={false}
      focusField={focusField}
      onBack={onBack}
      onToggle={onToggle}
      onDelete={onDelete}
      onBindDevice={onBindDevice}
      onTogglePreview={onTogglePreview}
      onPreviewRateChange={onPreviewRateChange}
      onFocusFieldHandled={onFocusFieldHandled}
    >
      {rule ? (
        <>
          <IllustrationBlockedNotice scope="emphasis" messages={messages} />

          <section className="ek-motion-section" data-testid="emphasis-core-section">
            <HelperText>{labels.emphasisHint}</HelperText>

            <div className="ek-motion-grid-2">
              <div className={`ek-motion-field${!subOption ? " col-span-2" : ""}`}>
                <label className="ek-motion-field-label" htmlFor="ek-emphasis-kind">
                  {labels.emphasis}
                </label>
                <Select
                  value={rule.kind}
                  disabled={!editable}
                  onValueChange={(value) => updateEmphasis("kind", value)}
                >
                  <SelectTrigger
                    id="ek-emphasis-kind"
                    size="sm"
                    name="emphasis"
                    data-testid="emphasis-kind-select"
                    aria-label={labels.emphasis}
                  >
                    <SelectValue>{labels[emphasisKinds[rule.kind]]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ACTIVE_EMPHASIS_KINDS.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {labels[emphasisKinds[kind]]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {subOption ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label" htmlFor="ek-emphasis-sub">
                    {labels[emphasisKinds[rule.kind]]}
                  </label>
                  <Select
                    value={subOption.value}
                    disabled={!editable}
                    onValueChange={(value) => updateEmphasis(subOption.key, value)}
                  >
                    <SelectTrigger
                      id="ek-emphasis-sub"
                      size="sm"
                      data-testid="emphasis-sub-select"
                      aria-label={labels[emphasisKinds[rule.kind]]}
                    >
                      <SelectValue>{subOptionLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {subOption.options.map(([key, labelKey]) => (
                        <SelectItem key={key} value={key}>
                          {labels[labelKey]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>

            <div className="ek-motion-field">
              <span className="ek-motion-field-label">{labels.color}</span>
              <ColorSwatchInput
                size="sm"
                value={rule.color}
                disabled={!editable}
                ariaLabel={labels.color}
                data-testid="emphasis-color-input"
                onChange={(hex) => updateEmphasis("color", hex)}
              />
            </div>

            {sliderFields.map((field) => (
              <div key={field.key} className="ek-motion-field">
                <div className="ek-motion-field-label">
                  <span>{labels[field.label]}</span>
                  <span className="tabular-nums">{displaySliderValue(field)}</span>
                </div>
                <Slider
                  value={[displaySliderValue(field)]}
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  disabled={!editable}
                  ariaLabel={labels[field.label]}
                  data-testid={`emphasis-slider-${field.key}`}
                  onValueChange={(vals) => handleSliderDrag(field.key, vals)}
                  onValueCommit={(vals) => handleSliderCommit(field.key, vals)}
                />
              </div>
            ))}
          </section>
        </>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
