import {
  defaultFlowStyle,
  flowKinds,
  pathFields,
  pathValue,
  projectPipeFlowConditions,
  signedFlowFields,
  type DeepReadonly,
  type FlowStyle,
  type NodeInstance,
  type PipeStylePatch,
} from "@ek-aiot/2d-editor-core";

import { useControlDraftSession } from "../../../../hooks/useControlDraftSession";
import { useEditorController } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { parseFiniteNumber } from "../../../../utils/numberInput";
import { ColorSwatchInput } from "../../../ui/color-swatch-input";
import { Input } from "../../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../ui/select";
import { Switch } from "../../../ui/switch";
import { DataFieldPicker } from "../../node/DataFieldPicker";
import { FlowValues } from "../../node/FlowValues";
import { HelperText } from "../../panelShared";
import { MotionRuleDetailLayout } from "../MotionRuleDetailLayout";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

type SignedFieldSpec = ReturnType<typeof signedFlowFields>[number];
type StyleFieldSpec = ReturnType<typeof pathFields>[number];

function SignedFlowInput({
  nodeId,
  spec,
  enabled,
  label,
  invalidHint,
  onPatch,
}: {
  nodeId: string;
  spec: SignedFieldSpec;
  enabled: boolean;
  label: string;
  invalidHint: string;
  onPatch: (
    patch: PipeStylePatch,
  ) =>
    | ReturnType<ReturnType<typeof useEditorController>["actions"]["patchPipeGeometryStyle"]>
    | { readonly status: "no-op" };
}) {
  const draft = useControlDraftSession({
    targetKey: `node:${nodeId}`,
    fieldKey: `pipe.signedFlow.${spec.key}`,
    enabled,
    canonicalValue: spec.value,
    commit(raw) {
      const signedFlow = spec.parse(raw);
      return signedFlow ? onPatch({ signedFlow }) : { status: "no-op" as const };
    },
  });
  const invalid = draft.active && !spec.parse(draft.value);

  return (
    <div className={`ek-motion-field${spec.key === "segments" ? " col-span-2" : ""}`}>
      <label className="ek-motion-field-label" htmlFor={`ek-signed-${spec.key}`}>
        {label}
      </label>
      <Input
        id={`ek-signed-${spec.key}`}
        size="sm"
        tabularNums
        type={spec.key === "segments" ? "text" : "number"}
        min={0}
        step="any"
        disabled={!enabled}
        invalid={invalid}
        aria-label={label}
        value={draft.value}
        onChange={(event) => draft.onInput(event.target.value)}
        onBlur={draft.onBlur}
        onKeyDown={draft.onKeyDown}
      />
      {invalid ? <HelperText>{invalidHint}</HelperText> : null}
    </div>
  );
}

function FlowStyleGeometryInput({
  nodeId,
  field,
  enabled,
  label,
  onCommitValue,
}: {
  nodeId: string;
  field: StyleFieldSpec;
  enabled: boolean;
  label: string;
  onCommitValue: (
    value: number,
  ) =>
    | ReturnType<ReturnType<typeof useEditorController>["actions"]["patchPipeGeometryStyle"]>
    | { readonly status: "no-op" };
}) {
  const draft = useControlDraftSession({
    targetKey: `node:${nodeId}`,
    fieldKey: `flow.${field.key}`,
    enabled,
    canonicalValue: String(field.value),
    commit(raw) {
      const n = pathValue(field, raw);
      return n === null ? { status: "no-op" as const } : onCommitValue(n);
    },
  });

  return (
    <div className="ek-motion-field">
      <label className="ek-motion-field-label" htmlFor={`ek-flow-geom-${field.key}`}>
        {label}
      </label>
      <Input
        id={`ek-flow-geom-${field.key}`}
        size="sm"
        type="number"
        step="any"
        tabularNums
        min={field.min}
        max={field.max}
        disabled={!enabled}
        invalid={pathValue(field, draft.value) === null}
        data-testid={`flow-style-${field.key}`}
        value={draft.value}
        suffix="px"
        onChange={(event) => draft.onInput(event.target.value)}
        onBlur={draft.onBlur}
        onKeyDown={draft.onKeyDown}
      />
    </div>
  );
}

export interface PipeFlowRuleEditorProps {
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

export function PipeFlowRuleEditor({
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
}: PipeFlowRuleEditorProps) {
  const controller = useEditorController();
  const msg = messages.pipeStyle;
  const labels = messages.sidebar.rotationFeedback;

  const geometry = node.geometryData;
  const isFlowPending = Boolean(geometry?.flowPending);
  const flowConfigEnabled = editable && (Boolean(geometry?.flowEnabled) || isFlowPending);
  const signed = geometry?.flowSpeedMode === "signed";
  const follow = signed || geometry?.flowSpeedMode === "value";

  const flowStyle: FlowStyle = geometry?.flowStyle
    ? (structuredClone(geometry.flowStyle) as FlowStyle)
    : defaultFlowStyle(node.visual.strokeWidth);

  const currentSpeedModeLabel = (() => {
    const mode = geometry?.flowSpeedMode ?? "fixed";
    if (mode === "signed") return msg.signedFlow.mode;
    if (mode === "value") return msg.speedModeValue;
    return msg.speedModeFixed;
  })();

  const currentFlowKindLabel = labels[flowStyle.kind === "pulse" ? "flowPulse" : flowStyle.kind];

  function patchGeometry(patch: PipeStylePatch) {
    if (!editable || !geometry) return { status: "no-op" as const };
    return controller.actions.patchPipeGeometryStyle({ id: node.id, patch });
  }

  function handleDirectionBindingChange(binding: PipeStylePatch["flowBinding"]): void {
    patchGeometry({
      flowBinding: binding,
      flowActiveValues: [],
      flowReverseValues: [],
      ...(binding && isFlowPending ? { flowEnabled: true, flowPending: undefined } : {}),
    });
  }

  function handleSpeedBindingChange(binding: PipeStylePatch["flowSpeedBinding"]): void {
    patchGeometry({
      flowSpeedBinding: binding,
      ...(binding && isFlowPending ? { flowEnabled: true, flowPending: undefined } : {}),
    });
  }

  function patchStyle(patch: Partial<FlowStyle>) {
    if (!flowConfigEnabled) return { status: "no-op" as const };
    return patchGeometry({ flowStyle: { ...flowStyle, ...patch } });
  }

  function selectFlowKind(raw: string): void {
    const kind = flowKinds.find((item) => item === raw);
    if (kind) patchStyle({ kind });
  }

  function selectSpeedMode(raw: string): void {
    patchGeometry(
      raw === "signed"
        ? { flowSpeedMode: "signed" }
        : raw === "value"
          ? { flowSpeedMode: "value" }
          : { flowSpeedMode: "fixed" },
    );
  }

  const flowSpeed = useControlDraftSession({
    targetKey: `node:${node.id}`,
    fieldKey: "pipe.flowSpeed",
    enabled: flowConfigEnabled,
    canonicalValue: String(geometry?.flowSpeed ?? ""),
    commit(raw) {
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        return patchGeometry({ flowSpeed: undefined });
      }
      const value = parseFiniteNumber(trimmed);
      return value === null ? { status: "no-op" as const } : patchGeometry({ flowSpeed: value });
    },
  });

  const signedSpecs = signedFlowFields(geometry?.signedFlow);
  const styleFieldSpecs = pathFields(flowStyle);

  const advancedContent = geometry ? (
    <div className="ek-motion-grid-2">
      {styleFieldSpecs.map((field) => (
        <FlowStyleGeometryInput
          key={field.key}
          nodeId={node.id}
          field={field}
          enabled={flowConfigEnabled}
          label={labels[field.key]}
          onCommitValue={(n) => patchStyle({ [field.key]: n })}
        />
      ))}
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
      onBack={onBack}
      onToggle={onToggle}
      onDelete={onDelete}
      onBindDevice={onBindDevice}
      onTogglePreview={onTogglePreview}
      onPreviewRateChange={onPreviewRateChange}
      onFocusFieldHandled={onFocusFieldHandled}
    >
      {geometry ? (
        <>
          {!geometry.flowEnabled && !isFlowPending ? (
            <p className="ek-editor-react__helper-text" data-testid="flow-disabled-hint">
              {msg.enableFlowHint}
            </p>
          ) : null}

          {/* 1. Direction Control */}
          {!signed ? (
            <section
              className="ek-motion-section"
              aria-label={msg.directionControl}
              data-testid="pipe-flow-direction-section"
            >
              <div className="ek-motion-section-title">{msg.directionControl}</div>
              <DataFieldPicker
                key={JSON.stringify(geometry.flowBinding)}
                binding={geometry.flowBinding}
                editable={flowConfigEnabled}
                messages={messages}
                onChange={handleDirectionBindingChange}
              >
                {(field, offline) => (
                  <>
                    <HelperText>{msg.priority}</HelperText>
                    {projectPipeFlowConditions(geometry, field, msg, offline).map((row) => (
                      <FlowValues
                        key={row.key}
                        row={row}
                        nodeId={node.id}
                        enabled={flowConfigEnabled}
                        messages={messages}
                      />
                    ))}
                  </>
                )}
              </DataFieldPicker>
              {!geometry.flowBinding ? <HelperText>{msg.directionHint}</HelperText> : null}
            </section>
          ) : null}

          {/* 2. Speed Mapping */}
          <section
            className="ek-motion-section"
            aria-label={msg.speedMapping}
            data-testid="pipe-flow-speed-section"
          >
            <div className="ek-motion-section-title">{msg.speedMapping}</div>

            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-flow-speed-mode">
                {msg.speedMode}
              </label>
              <Select
                value={geometry.flowSpeedMode ?? "fixed"}
                disabled={!flowConfigEnabled}
                onValueChange={selectSpeedMode}
              >
                <SelectTrigger
                  id="ek-flow-speed-mode"
                  size="sm"
                  data-testid="flow-speed-mode-select"
                  aria-label={msg.speedMode}
                >
                  <SelectValue>{currentSpeedModeLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fixed">{msg.speedModeFixed}</SelectItem>
                  <SelectItem value="value">{msg.speedModeValue}</SelectItem>
                  <SelectItem value="signed">{msg.signedFlow.mode}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {signed ? (
              <>
                <HelperText>{msg.signedFlow.hint}</HelperText>
                <div className="ek-motion-grid-2">
                  {signedSpecs.map((spec) => (
                    <SignedFlowInput
                      key={spec.key}
                      nodeId={node.id}
                      spec={spec}
                      enabled={flowConfigEnabled && signed}
                      label={msg.signedFlow[spec.key]}
                      invalidHint={msg.signedFlow.invalid}
                      onPatch={patchGeometry}
                    />
                  ))}
                </div>
              </>
            ) : null}

            {follow ? (
              <DataFieldPicker
                key={JSON.stringify(geometry.flowSpeedBinding)}
                speed
                binding={geometry.flowSpeedBinding}
                editable={flowConfigEnabled}
                messages={messages}
                onChange={handleSpeedBindingChange}
              />
            ) : null}

            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-flow-speed-val">
                {follow ? msg.maxSpeedLabel : msg.speedLabel}
              </label>
              <Input
                id="ek-flow-speed-val"
                size="sm"
                type="number"
                min={0}
                max={2000}
                step={1}
                tabularNums
                data-testid="flow-speed-input"
                disabled={!flowConfigEnabled}
                aria-label={follow ? msg.maxSpeedLabel : msg.speedLabel}
                value={flowSpeed.value}
                suffix="px/s"
                onChange={(event) => flowSpeed.onInput(event.target.value)}
                onBlur={flowSpeed.onBlur}
                onKeyDown={flowSpeed.onKeyDown}
              />
            </div>
            <HelperText>{msg.speedValueHint}</HelperText>
          </section>

          {/* 3. Visual Style & Direction */}
          <section className="ek-motion-section" data-testid="pipe-flow-style-section">
            <div className="ek-motion-section-title">{labels.flowStyle}</div>

            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-flow-style-kind">
                {labels.flowStyle}
              </label>
              <Select
                value={flowStyle.kind}
                disabled={!flowConfigEnabled}
                onValueChange={selectFlowKind}
              >
                <SelectTrigger
                  id="ek-flow-style-kind"
                  size="sm"
                  name="flowStyle"
                  data-testid="flow-style-select"
                  aria-label={labels.flowStyle}
                >
                  <SelectValue>{currentFlowKindLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {flowKinds.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {labels[kind === "pulse" ? "flowPulse" : kind]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="ek-motion-field">
              <span className="ek-motion-field-label">{labels.color}</span>
              <ColorSwatchInput
                size="sm"
                value={flowStyle.color}
                disabled={!flowConfigEnabled}
                ariaLabel={labels.color}
                data-testid="flow-color-input"
                onChange={(hex) => patchStyle({ color: hex })}
              />
            </div>

            {!geometry.flowBinding && geometry.flowSpeedMode !== "signed" ? (
              <div className="ek-motion-row-toggle">
                <span className="ek-motion-row-toggle-label">{labels.flowReverse}</span>
                <Switch
                  size="sm"
                  checked={Boolean(flowStyle.reverse)}
                  disabled={!flowConfigEnabled}
                  aria-label={labels.flowReverse}
                  data-testid="flow-reverse-switch"
                  onCheckedChange={(checked) => patchStyle({ reverse: checked })}
                />
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
