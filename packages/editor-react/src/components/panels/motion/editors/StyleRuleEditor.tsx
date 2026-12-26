import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import {
  editStyle,
  getNodeDeviceBinding,
  styleForm,
  stylePolicy,
  styleRows,
  supportsDeviceStates,
  updatePolicy,
  type DeepReadonly,
  type NodeInstance,
  type PipeDataFieldBinding,
  type PolicyRow,
  type StyleFields,
  type StyleRule,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { Button } from "../../../ui/button";
import { ColorSwatchInput } from "../../../ui/color-swatch-input";
import { Input } from "../../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../ui/select";
import { Separator } from "../../../ui/separator";
import { Slider } from "../../../ui/slider";
import { Switch } from "../../../ui/switch";
import { DataFieldPicker } from "../../node/DataFieldPicker";
import { PolicyFields } from "../../node/PolicyFields";
import { HelperText } from "../../panelShared";
import { MotionRuleDetailLayout } from "../MotionRuleDetailLayout";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

export interface StyleRuleEditorProps {
  node: DeepReadonly<NodeInstance>;
  detail: MotionRuleDetailMeta;
  styleRuleId: string;
  editable: boolean;
  showUnboundGuidance: boolean;
  previewing: boolean;
  previewRate: MotionPreviewRate;
  sampleText: string;
  focusField?: string;
  messages: ReactEditorMessages;
  onBack: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
  onBindDevice: () => void;
  onTogglePreview: () => void;
  onPreviewRateChange: (rate: MotionPreviewRate) => void;
  onSampleTextChange: (value: string) => void;
  onFocusFieldHandled: () => void;
}

export function StyleRuleEditor({
  node,
  detail,
  styleRuleId,
  editable,
  showUnboundGuidance,
  previewing,
  previewRate,
  sampleText,
  focusField,
  messages,
  onBack,
  onToggle,
  onDelete,
  onBindDevice,
  onTogglePreview,
  onPreviewRateChange,
  onSampleTextChange,
  onFocusFieldHandled,
}: StyleRuleEditorProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const labels = messages.sidebar.rotationFeedback;
  const mp = messages.motionPanel;

  const bound = Boolean(getNodeDeviceBinding(snapshot.document, node.id));
  const isDeviceState = supportsDeviceStates(node.type);
  const isChiller = node.type === "chiller";

  const savedStyles = node.motion?.styles;
  const savedKey = JSON.stringify(savedStyles ?? []);
  const [rows, setRows] = useState<StyleFields[]>(() => styleRows(savedStyles));
  const lastCommittedKeyRef = useRef(savedKey);

  useEffect(() => {
    if (savedKey === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = savedKey;
    setRows(styleRows(savedStyles));
  }, [savedKey, savedStyles]);

  const rowIndex = rows.findIndex((item) => item.id === styleRuleId);
  const currentRow = rowIndex >= 0 ? rows[rowIndex]! : null;

  const evaluatedRows = useMemo(() => {
    const sample = sampleText.trim();
    if (!sample || rowIndex < 0) return rows;
    return editStyle(rows, rowIndex, "simulated", sample);
  }, [rows, rowIndex, sampleText]);

  const form = useMemo(
    () => styleForm(evaluatedRows, labels, bound, undefined, node.type),
    [evaluatedRows, labels, bound, node.type],
  );

  const currentRowValid = useMemo(() => {
    if (!currentRow) return true;
    return styleForm([currentRow], labels, bound, undefined, node.type).valid;
  }, [currentRow, labels, bound, node.type]);

  const policyRows = useMemo(
    () => (currentRow ? stylePolicy(currentRow, labels).rows : []),
    [currentRow, labels],
  );

  const decisionText = rowIndex >= 0 ? (form.reasons[rowIndex] ?? "") : "";

  const opacityNumeric = (() => {
    const raw = currentRow?.opacity ?? "";
    if (!raw.trim()) return 1;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
  })();

  function commitCurrentRow(nextRows: StyleFields[]): void {
    if (!editable) return;
    setRows(nextRows);
    const idx = nextRows.findIndex((item) => item.id === styleRuleId);
    const edited = idx >= 0 ? nextRows[idx] : undefined;
    if (!edited) return;
    const single = styleForm([edited], labels, bound, undefined, node.type);
    const savedRule = single.saved[0];
    if (!single.valid || !savedRule) return;

    const existing = (savedStyles ?? []).map((item) => structuredClone(item) as StyleRule);
    const merged = existing.some((item) => item.id === savedRule.id)
      ? existing.map((item) => (item.id === savedRule.id ? savedRule : item))
      : [...existing, savedRule];
    const key = JSON.stringify(merged);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    controller.actions.setStyleRules(node.id, merged);
  }

  function updateFieldDraftOnly(key: keyof StyleFields, value: string): void {
    if (!editable || rowIndex < 0) return;
    setRows(editStyle(rows, rowIndex, key, value));
  }

  function updateField(key: keyof StyleFields, value: string): void {
    if (rowIndex < 0) return;
    commitCurrentRow(editStyle(rows, rowIndex, key, value));
  }

  function handlePolicyChange(entry: PolicyRow, choice: string, text?: string): void {
    if (rowIndex < 0) return;
    const next = rows.map((item, i) =>
      i === rowIndex
        ? { ...item, policies: updatePolicy(item.policies, entry, choice, text) }
        : item,
    );
    commitCurrentRow(next);
  }

  function handleIndependentSourceChange(binding: PipeDataFieldBinding | null): void {
    if (rowIndex < 0) return;
    const next = form.source(rowIndex, binding);
    commitCurrentRow(next);
  }

  function handleRestorePresets(): void {
    if (!editable) return;
    const restored = form.restoreStates();
    setRows(restored);
    const evaluated = styleForm(restored, labels, bound, undefined, node.type);
    if (!evaluated.valid) return;
    const key = JSON.stringify(evaluated.saved);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    controller.actions.setStyleRules(node.id, evaluated.saved);
  }

  const advancedContent = currentRow ? (
    <>
      {policyRows.length > 0 ? (
        <PolicyFields
          prefix={`style-${rowIndex}`}
          rows={policyRows}
          editable={editable}
          labels={labels}
          onChange={handlePolicyChange}
        />
      ) : null}
      {policyRows.length > 0 ? <Separator /> : null}
      <div className="flex flex-col gap-1.5" data-testid="independent-source-section">
        <div className="ek-motion-section-title">{labels.independentCondition}</div>
        <HelperText>{mp.independentSourceHint}</HelperText>
        <DataFieldPicker
          key={JSON.stringify([currentRow.id, currentRow.device, currentRow.propertyId])}
          motionSlot="style"
          editable={editable}
          messages={messages}
          binding={
            currentRow.device
              ? { ...currentRow.device, propertyId: currentRow.propertyId }
              : undefined
          }
          onChange={handleIndependentSourceChange}
        />
      </div>
    </>
  ) : undefined;

  return (
    <MotionRuleDetailLayout
      detail={detail}
      editable={editable}
      messages={messages}
      showUnboundGuidance={showUnboundGuidance}
      canUseIndependentSource
      previewing={previewing}
      previewRate={previewRate}
      showSampleInput
      sampleText={sampleText}
      focusField={focusField}
      advanced={advancedContent}
      onBack={onBack}
      onToggle={onToggle}
      onDelete={onDelete}
      onBindDevice={onBindDevice}
      onTogglePreview={onTogglePreview}
      onPreviewRateChange={onPreviewRateChange}
      onSampleTextChange={onSampleTextChange}
      onFocusFieldHandled={onFocusFieldHandled}
    >
      {currentRow ? (
        <>
          {/* 1. Identity & Priority */}
          <section className="ek-motion-section" data-testid="style-identity-section">
            <div className="ek-motion-section-title">
              <span>{labels.condition}</span>
              {form.stateTitle ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-ek-ui-control=""
                  className="h-6 px-1.5 text-[11px]"
                  name="restoreStates"
                  data-testid="style-restore-presets"
                  disabled={!editable}
                  onClick={handleRestorePresets}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>{mp.styleRestorePreset}</span>
                </Button>
              ) : null}
            </div>

            <div className="ek-motion-grid-2">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor={`ek-style-name-${rowIndex}`}>
                  {labels.name}
                </label>
                <Input
                  id={`ek-style-name-${rowIndex}`}
                  size="sm"
                  name={`style-name-${rowIndex}`}
                  data-testid="style-name-input"
                  disabled={!editable}
                  invalid={!currentRow.name.trim()}
                  value={currentRow.name}
                  onChange={(event) => updateField("name", event.target.value)}
                />
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor={`ek-style-priority-${rowIndex}`}>
                  {labels.priority}
                </label>
                <Input
                  id={`ek-style-priority-${rowIndex}`}
                  size="sm"
                  type="number"
                  step="1"
                  tabularNums
                  name={`style-priority-${rowIndex}`}
                  data-testid="style-priority-input"
                  disabled={!editable}
                  invalid={
                    !currentRow.priority.trim() ||
                    !Number.isSafeInteger(Number(currentRow.priority))
                  }
                  value={currentRow.priority}
                  onChange={(event) => updateField("priority", event.target.value)}
                />
              </div>
            </div>

            {!currentRow.device ? (
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor={`ek-style-prop-${rowIndex}`}>
                  {labels.propertyId}
                </label>
                <Input
                  id={`ek-style-prop-${rowIndex}`}
                  size="sm"
                  name={`style-propertyId-${rowIndex}`}
                  data-testid="style-property-input"
                  disabled={!editable}
                  invalid={!currentRow.propertyId.trim()}
                  value={currentRow.propertyId}
                  onChange={(event) => updateField("propertyId", event.target.value)}
                />
              </div>
            ) : null}

            <div className="ek-motion-field">
              <span className="ek-motion-field-label">{labels.condition}</span>
              <div
                className="ek-motion-segmented ek-motion-segmented--2"
                role="radiogroup"
                aria-label={labels.condition}
                data-testid="style-condition-mode"
              >
                <button
                  type="button"
                  role="radio"
                  className="ek-motion-segmented-btn"
                  disabled={!editable}
                  aria-checked={currentRow.condition === "equals"}
                  data-testid="style-cond-equals"
                  onClick={() => updateField("condition", "equals")}
                >
                  {labels.equals}
                </button>
                <button
                  type="button"
                  role="radio"
                  className="ek-motion-segmented-btn"
                  disabled={!editable}
                  aria-checked={currentRow.condition === "range"}
                  data-testid="style-cond-range"
                  onClick={() => updateField("condition", "range")}
                >
                  {labels.range}
                </button>
              </div>
            </div>

            {currentRow.condition === "equals" ? (
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor={`ek-style-eq-${rowIndex}`}>
                  {labels.equals}
                </label>
                <Input
                  id={`ek-style-eq-${rowIndex}`}
                  size="sm"
                  tabularNums
                  name={`style-equals-${rowIndex}`}
                  data-testid="style-equals-input"
                  disabled={!editable}
                  invalid={!currentRow.equals.trim()}
                  value={currentRow.equals}
                  onChange={(event) => updateField("equals", event.target.value)}
                />
              </div>
            ) : (
              <div className="ek-motion-grid-2">
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label" htmlFor={`ek-style-min-${rowIndex}`}>
                    {labels.inputStart}
                  </label>
                  <Input
                    id={`ek-style-min-${rowIndex}`}
                    size="sm"
                    type="number"
                    step="any"
                    tabularNums
                    name={`style-inputStart-${rowIndex}`}
                    data-testid="style-min-input"
                    disabled={!editable}
                    value={currentRow.inputStart}
                    onChange={(event) => updateField("inputStart", event.target.value)}
                  />
                </div>
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label" htmlFor={`ek-style-max-${rowIndex}`}>
                    {labels.inputEnd}
                  </label>
                  <Input
                    id={`ek-style-max-${rowIndex}`}
                    size="sm"
                    type="number"
                    step="any"
                    tabularNums
                    name={`style-inputEnd-${rowIndex}`}
                    data-testid="style-max-input"
                    disabled={!editable}
                    value={currentRow.inputEnd}
                    onChange={(event) => updateField("inputEnd", event.target.value)}
                  />
                </div>
              </div>
            )}
          </section>

          {/* 2. Visual Changes Section */}
          <section className="ek-motion-section" data-testid="style-visual-section">
            <div className="ek-motion-section-title">{mp.styleVisualSection}</div>

            {isDeviceState ? (
              <>
                <div className="ek-motion-color-row">
                  <div className="ek-motion-color-row-head">
                    <span className="ek-motion-row-toggle-label">{mp.styleLampLabel}</span>
                    <Switch
                      size="sm"
                      checked={Boolean(currentRow.lamp)}
                      disabled={!editable}
                      aria-label={`${labels.styleEnabled} ${labels.lamp}`}
                      data-testid="style-lamp-toggle"
                      onCheckedChange={(checked) => updateField("lamp", checked ? "#16a34a" : "")}
                    />
                  </div>
                  {currentRow.lamp ? (
                    <ColorSwatchInput
                      size="sm"
                      value={currentRow.lamp}
                      disabled={!editable}
                      ariaLabel={labels.lamp}
                      data-testid="style-lamp-color"
                      onChange={(hex) => updateField("lamp", hex)}
                    />
                  ) : null}
                </div>

                <div className="ek-motion-grid-2">
                  <div className="ek-motion-field">
                    <label
                      className="ek-motion-field-label"
                      htmlFor={`ek-style-sigtext-${rowIndex}`}
                    >
                      {labels.signalText}
                    </label>
                    <Input
                      id={`ek-style-sigtext-${rowIndex}`}
                      size="sm"
                      name={`style-signalText-${rowIndex}`}
                      data-testid="style-signal-text"
                      disabled={!editable}
                      value={currentRow.signalText}
                      onChange={(event) => updateField("signalText", event.target.value)}
                    />
                  </div>
                  <div className="ek-motion-field">
                    <label
                      className="ek-motion-field-label"
                      htmlFor={`ek-style-sigicon-${rowIndex}`}
                    >
                      {labels.signalIcon}
                    </label>
                    <Input
                      id={`ek-style-sigicon-${rowIndex}`}
                      size="sm"
                      name={`style-signalIcon-${rowIndex}`}
                      data-testid="style-signal-icon"
                      disabled={!editable}
                      value={currentRow.signalIcon}
                      onChange={(event) => updateField("signalIcon", event.target.value)}
                    />
                  </div>
                </div>

                {isChiller ? (
                  <>
                    <div className="ek-motion-grid-2">
                      <div className="ek-motion-field">
                        <label
                          className="ek-motion-field-label"
                          htmlFor={`ek-style-stateimg-${rowIndex}`}
                        >
                          {labels.stateImage}
                        </label>
                        <Input
                          id={`ek-style-stateimg-${rowIndex}`}
                          size="sm"
                          name={`style-stateImage-${rowIndex}`}
                          data-testid="style-state-image"
                          disabled={!editable}
                          value={currentRow.stateImage}
                          onChange={(event) => updateField("stateImage", event.target.value)}
                        />
                      </div>
                      <div className="ek-motion-field">
                        <label
                          className="ek-motion-field-label"
                          htmlFor={`ek-style-panelvis-${rowIndex}`}
                        >
                          {labels.panelVisible}
                        </label>
                        <Select
                          value={currentRow.panelVisible}
                          disabled={!editable}
                          onValueChange={(value) => updateField("panelVisible", value)}
                        >
                          <SelectTrigger
                            id={`ek-style-panelvis-${rowIndex}`}
                            size="sm"
                            name={`style-panelVisible-${rowIndex}`}
                            data-testid="style-panel-visible"
                            aria-label={labels.panelVisible}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="inherit">{labels.inherit}</SelectItem>
                            <SelectItem value="show">{labels.show}</SelectItem>
                            <SelectItem value="hide">{labels.hide}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {currentRow.condition === "range" ? (
                      <div className="ek-motion-row-toggle">
                        <span className="ek-motion-row-toggle-label">{labels.loadPercent}</span>
                        <Switch
                          size="sm"
                          checked={currentRow.loadPercent === "yes"}
                          disabled={!editable}
                          aria-label={labels.loadPercent}
                          data-testid="style-load-percent"
                          onCheckedChange={(checked) =>
                            updateField("loadPercent", checked ? "yes" : "no")
                          }
                        />
                      </div>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : (
              <>
                <div className="ek-motion-color-row">
                  <div className="ek-motion-color-row-head">
                    <span className="ek-motion-row-toggle-label">{mp.styleFillLabel}</span>
                    <Switch
                      size="sm"
                      checked={Boolean(currentRow.fill)}
                      disabled={!editable}
                      aria-label={`${labels.styleEnabled} ${labels.fill}`}
                      data-testid="style-fill-toggle"
                      onCheckedChange={(checked) => updateField("fill", checked ? "#16a34a" : "")}
                    />
                  </div>
                  {currentRow.fill ? (
                    <ColorSwatchInput
                      size="sm"
                      value={currentRow.fill}
                      disabled={!editable}
                      ariaLabel={labels.fill}
                      data-testid="style-fill-color"
                      onChange={(hex) => updateField("fill", hex)}
                    />
                  ) : null}
                </div>

                <div className="ek-motion-color-row">
                  <div className="ek-motion-color-row-head">
                    <span className="ek-motion-row-toggle-label">{mp.styleStrokeLabel}</span>
                    <Switch
                      size="sm"
                      checked={Boolean(currentRow.stroke)}
                      disabled={!editable}
                      aria-label={`${labels.styleEnabled} ${labels.stroke}`}
                      data-testid="style-stroke-toggle"
                      onCheckedChange={(checked) => updateField("stroke", checked ? "#16a34a" : "")}
                    />
                  </div>
                  {currentRow.stroke ? (
                    <ColorSwatchInput
                      size="sm"
                      value={currentRow.stroke}
                      disabled={!editable}
                      ariaLabel={labels.stroke}
                      data-testid="style-stroke-color"
                      onChange={(hex) => updateField("stroke", hex)}
                    />
                  ) : null}
                </div>

                {currentRow.fill || currentRow.stroke ? (
                  <>
                    <div className="ek-motion-grid-2">
                      <div className="ek-motion-field">
                        <label
                          className="ek-motion-field-label"
                          htmlFor={`ek-style-cmode-${rowIndex}`}
                        >
                          {labels.colorMode}
                        </label>
                        <Select
                          value={currentRow.colorMode}
                          disabled={!editable}
                          onValueChange={(value) => updateField("colorMode", value)}
                        >
                          <SelectTrigger
                            id={`ek-style-cmode-${rowIndex}`}
                            size="sm"
                            data-testid="style-color-mode"
                            aria-label={labels.colorMode}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="solid">{labels.solid}</SelectItem>
                            {currentRow.condition === "range" ? (
                              <SelectItem value="gradient">{labels.gradient}</SelectItem>
                            ) : null}
                            <SelectItem value="alternating">{labels.alternating}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {currentRow.colorMode === "alternating" ? (
                        <div className="ek-motion-field">
                          <label
                            className="ek-motion-field-label"
                            htmlFor={`ek-style-period-${rowIndex}`}
                          >
                            {labels.periodMs}
                          </label>
                          <Input
                            id={`ek-style-period-${rowIndex}`}
                            size="sm"
                            type="number"
                            min={1}
                            step="any"
                            tabularNums
                            data-testid="style-period-input"
                            disabled={!editable}
                            value={currentRow.periodMs}
                            suffix="ms"
                            onChange={(event) => updateField("periodMs", event.target.value)}
                          />
                        </div>
                      ) : null}
                    </div>

                    {currentRow.colorMode !== "solid" ? (
                      <div className="ek-motion-field">
                        <span className="ek-motion-field-label">{labels.second}</span>
                        <ColorSwatchInput
                          size="sm"
                          value={currentRow.second}
                          disabled={!editable}
                          ariaLabel={labels.second}
                          data-testid="style-second-color"
                          onChange={(hex) => updateField("second", hex)}
                        />
                      </div>
                    ) : null}
                  </>
                ) : null}

                <div className="ek-motion-grid-2">
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor={`ek-style-sw-${rowIndex}`}>
                      {labels.strokeWidth}
                    </label>
                    <Input
                      id={`ek-style-sw-${rowIndex}`}
                      size="sm"
                      type="number"
                      min={0}
                      step="any"
                      tabularNums
                      data-testid="style-stroke-width"
                      disabled={!editable}
                      value={currentRow.strokeWidth}
                      suffix="px"
                      onChange={(event) => updateField("strokeWidth", event.target.value)}
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor={`ek-style-vis-${rowIndex}`}>
                      {labels.visible}
                    </label>
                    <Select
                      value={currentRow.visible}
                      disabled={!editable}
                      onValueChange={(value) => updateField("visible", value)}
                    >
                      <SelectTrigger
                        id={`ek-style-vis-${rowIndex}`}
                        size="sm"
                        data-testid="style-visible-select"
                        aria-label={labels.visible}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inherit">{labels.inherit}</SelectItem>
                        <SelectItem value="show">{labels.show}</SelectItem>
                        <SelectItem value="hide">{labels.hide}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="ek-motion-field">
                  <div className="ek-motion-field-label">
                    <span>{labels.opacity}</span>
                    <span className="tabular-nums">
                      {currentRow.opacity.trim() ? currentRow.opacity : "—"}
                    </span>
                  </div>
                  <div className="ek-motion-slider-row">
                    <Slider
                      value={[opacityNumeric]}
                      min={0}
                      max={1}
                      step={0.05}
                      disabled={!editable}
                      ariaLabel={labels.opacity}
                      data-testid="style-opacity-slider"
                      onValueChange={(values) => {
                        if (values.length) updateFieldDraftOnly("opacity", String(values[0]!));
                      }}
                      onValueCommit={(values) => {
                        if (values.length) updateField("opacity", String(values[0]!));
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
                      data-testid="style-opacity-input"
                      disabled={!editable}
                      aria-label={labels.opacity}
                      value={currentRow.opacity}
                      onChange={(event) => updateField("opacity", event.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {decisionText ? (
              <p data-style-decisions="" className="ek-editor-react__helper-text break-words">
                {labels.simulated} · {decisionText}
              </p>
            ) : null}
          </section>

          {!currentRowValid ? (
            <div className="ek-motion-inline-alert" role="alert">
              <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{labels.invalidStyles}</span>
            </div>
          ) : null}
        </>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
