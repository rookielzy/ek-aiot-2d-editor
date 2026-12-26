import {
  defaultTrace,
  pathFields,
  pathValue,
  type DeepReadonly,
  type NodeInstance,
  type PathTrace,
} from "@ek-aiot/2d-editor-core";

import { useControlDraftSession } from "../../../../hooks/useControlDraftSession";
import { useEditorController } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { ColorSwatchInput } from "../../../ui/color-swatch-input";
import { Input } from "../../../ui/input";
import { Slider } from "../../../ui/slider";
import { Switch } from "../../../ui/switch";
import { IllustrationBlockedNotice } from "../../node/IllustrationBlockedNotice";
import { HelperText } from "../../panelShared";
import { MotionRuleDetailLayout } from "../MotionRuleDetailLayout";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

type TraceFieldSpec = ReturnType<typeof pathFields>[number];

function TraceNumberField({
  nodeId,
  field,
  canEdit,
  label,
  onCommitValue,
}: {
  nodeId: string;
  field: TraceFieldSpec;
  canEdit: boolean;
  label: string;
  onCommitValue: (
    value: number,
  ) =>
    | ReturnType<ReturnType<typeof useEditorController>["actions"]["setTrace"]>
    | { readonly status: "no-op" };
}) {
  const unit = field.key === "width" ? "px" : "%";
  const draft = useControlDraftSession({
    targetKey: `node:${nodeId}`,
    fieldKey: `trace.${field.key}`,
    enabled: canEdit,
    canonicalValue: String(field.value),
    commit(raw) {
      const n = pathValue(field, raw);
      return n === null ? { status: "no-op" as const } : onCommitValue(n);
    },
  });

  const sliderVal = Number.isFinite(Number(draft.value)) ? Number(draft.value) : field.value;

  return (
    <div className="ek-motion-field">
      <div className="ek-motion-field-label">
        <label htmlFor={`ek-trace-${field.key}`}>{label}</label>
        <span className="tabular-nums">
          {draft.value} {unit}
        </span>
      </div>
      <div className="ek-motion-slider-row">
        <Slider
          value={[sliderVal]}
          min={field.min}
          max={field.max}
          step={1}
          disabled={!canEdit}
          ariaLabel={label}
          data-testid={`trace-slider-${field.key}`}
          onValueChange={(vals) => {
            if (vals.length) draft.onInput(String(vals[0]!));
          }}
          onValueCommit={(vals) => {
            if (vals.length) {
              draft.onInput(String(vals[0]!));
              draft.commit();
            }
          }}
        />
        <Input
          id={`ek-trace-${field.key}`}
          size="sm"
          type="number"
          step="any"
          tabularNums
          className="w-20"
          min={field.min}
          max={field.max}
          disabled={!canEdit}
          invalid={pathValue(field, draft.value) === null}
          name={`trace-${field.key}`}
          data-testid={`trace-input-${field.key}`}
          value={draft.value}
          suffix={unit}
          onChange={(event) => draft.onInput(event.target.value)}
          onBlur={draft.onBlur}
          onKeyDown={draft.onKeyDown}
        />
      </div>
    </div>
  );
}

export interface PathTraceRuleEditorProps {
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

export function PathTraceRuleEditor({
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
}: PathTraceRuleEditorProps) {
  const controller = useEditorController();
  const labels = messages.sidebar.rotationFeedback;

  const savedTrace = node.motion?.trace;
  const rule: PathTrace = savedTrace ? (structuredClone(savedTrace) as PathTrace) : defaultTrace;
  const canEdit = editable && Boolean(savedTrace);

  function updateTrace(patch: Partial<PathTrace>) {
    if (!canEdit) return { status: "no-op" as const };
    return controller.actions.setTrace(node.id, { ...rule, ...patch });
  }

  const fields = pathFields(rule);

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
      {savedTrace ? (
        <>
          <IllustrationBlockedNotice scope="trace" messages={messages} />

          <section className="ek-motion-section" data-testid="trace-core-section">
            <HelperText>{labels.traceHint}</HelperText>

            <div className="ek-motion-field">
              <span className="ek-motion-field-label">{labels.color}</span>
              <ColorSwatchInput
                size="sm"
                value={rule.color}
                disabled={!canEdit}
                ariaLabel={labels.color}
                data-testid="trace-color-input"
                onChange={(hex) => updateTrace({ color: hex })}
              />
            </div>

            <div className="ek-motion-row-toggle">
              <span className="ek-motion-row-toggle-label">{labels.flowReverse}</span>
              <Switch
                size="sm"
                checked={rule.reverse}
                disabled={!canEdit}
                aria-label={labels.flowReverse}
                data-testid="trace-reverse-switch"
                onCheckedChange={(checked) => updateTrace({ reverse: checked })}
              />
            </div>

            {fields.map((field) => (
              <TraceNumberField
                key={field.key}
                nodeId={node.id}
                field={field}
                canEdit={canEdit}
                label={labels[field.key]}
                onCommitValue={(n) => updateTrace({ [field.key]: n })}
              />
            ))}
          </section>
        </>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
