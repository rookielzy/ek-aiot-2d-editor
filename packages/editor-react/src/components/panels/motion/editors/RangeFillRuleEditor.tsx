import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  decodeFill,
  fillDraft,
  fillKinds,
  getNodeDeviceBinding,
  liquidEditor,
  numericPolicy,
  updatePolicy,
  type DeepReadonly,
  type NodeInstance,
  type PipeDataFieldBinding,
  type PolicyRow,
  type RangeFill,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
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
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "../motionUiHelpers";

type FillDraftState = ReturnType<typeof fillDraft>;

export interface RangeFillRuleEditorProps {
  node: DeepReadonly<NodeInstance>;
  detail: MotionRuleDetailMeta;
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

export function RangeFillRuleEditor({
  node,
  detail,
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
}: RangeFillRuleEditorProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const labels = messages.sidebar.rotationFeedback;
  const mp = messages.motionPanel;

  const saved = node.motion?.rangeFill;
  const savedKey = JSON.stringify(saved ?? null);
  const [draft, setDraft] = useState<FillDraftState>(() => fillDraft(node.type, saved));
  const lastCommittedKeyRef = useRef(savedKey);

  useEffect(() => {
    if (savedKey === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = savedKey;
    setDraft(fillDraft(node.type, saved));
  }, [savedKey, saved, node.type]);

  const availableKinds = useMemo(() => fillKinds(node.type), [node.type]);
  const isLiquid = draft.kind === "level" || draft.kind === "volume";
  const isMeter = draft.kind === "meter";
  const masks = useMemo(() => liquidEditor(draft.parts, labels), [draft.parts, labels]);
  const policyRows = useMemo(
    () => numericPolicy(draft.policies, labels).rows,
    [draft.policies, labels],
  );

  const missingPoint =
    Boolean(draft.pointId) &&
    !node.businessData.dataBindings.some((binding) => binding.id === draft.pointId);
  const hasDeviceSource =
    Boolean(draft.device) || Boolean(getNodeDeviceBinding(snapshot.document, node.id));
  const ready = hasDeviceSource && Boolean(draft.propertyId.trim()) && !missingPoint;

  const decodedRule = useMemo(() => decodeFill(node.type, draft), [node.type, draft]);

  function commitNext(nextDraft: FillDraftState): void {
    if (!editable) return;
    setDraft(nextDraft);
    const nextMissingPoint =
      Boolean(nextDraft.pointId) &&
      !node.businessData.dataBindings.some((binding) => binding.id === nextDraft.pointId);
    if (nextMissingPoint) return;
    const candidate = decodeFill(node.type, nextDraft);
    if (!candidate) return;
    const trimmedProp = nextDraft.propertyId.trim();
    const nextHasSource =
      Boolean(nextDraft.device) || Boolean(getNodeDeviceBinding(snapshot.document, node.id));
    const nextReady = nextHasSource && Boolean(trimmedProp);
    const wasPending = saved && !saved.enabled && !saved.propertyId.trim();
    const nextEnabled = nextReady ? (wasPending ? true : (saved?.enabled ?? true)) : false;
    const nextRule: RangeFill = {
      ...candidate,
      propertyId: trimmedProp,
      enabled: nextEnabled,
    };
    const key = JSON.stringify(nextRule);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    controller.actions.setRangeFill(node.id, nextRule);
  }

  function setFieldDraftOnly<K extends keyof FillDraftState>(
    key: K,
    value: FillDraftState[K],
  ): void {
    if (!editable) return;
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function setField<K extends keyof FillDraftState>(key: K, value: FillDraftState[K]): void {
    if (!editable) return;
    commitNext({ ...draft, [key]: value });
  }

  function handlePolicyChange(entry: PolicyRow, choice: string, text?: string): void {
    if (!editable) return;
    commitNext({ ...draft, policies: updatePolicy(draft.policies, entry, choice, text) });
  }

  function handleIndependentSourceChange(binding: PipeDataFieldBinding | null): void {
    if (!editable) return;
    commitNext({
      ...draft,
      device: binding
        ? { connectionId: binding.connectionId, deviceId: binding.deviceId }
        : undefined,
      propertyId: binding?.propertyId ?? "",
    });
  }

  const amplitudeNum = (() => {
    const n = Number(draft.amplitude);
    return Number.isFinite(n) ? Math.min(20, Math.max(0, n)) : 3;
  })();
  const waveSpeedNum = (() => {
    const n = Number(draft.speed);
    return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : 1;
  })();

  const advancedContent = (
    <>
      {isMeter ? (
        <>
          <div className="ek-motion-section-title">{mp.pivotSectionTitle}</div>
          <div className="ek-motion-grid-2">
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-meter-px">
                {labels.pivotX}
              </label>
              <Input
                id="ek-meter-px"
                size="sm"
                type="number"
                min={1}
                max={99}
                step="any"
                tabularNums
                name="fill-pivotX"
                disabled={!editable}
                value={draft.pivotX}
                suffix="%"
                onChange={(event) => setField("pivotX", event.target.value)}
              />
            </div>
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-meter-py">
                {labels.pivotY}
              </label>
              <Input
                id="ek-meter-py"
                size="sm"
                type="number"
                min={1}
                max={99}
                step="any"
                tabularNums
                name="fill-pivotY"
                disabled={!editable}
                value={draft.pivotY}
                suffix="%"
                onChange={(event) => setField("pivotY", event.target.value)}
              />
            </div>
          </div>
          <Separator />
        </>
      ) : null}

      {policyRows.length > 0 ? (
        <PolicyFields
          prefix="fill"
          rows={policyRows}
          editable={editable}
          labels={labels}
          onChange={handlePolicyChange}
        />
      ) : null}
      {policyRows.length > 0 ? <Separator /> : null}
      <div className="flex flex-col gap-1.5" data-testid="independent-source-section">
        <div className="ek-motion-section-title">{labels.independentParameter}</div>
        <HelperText>{mp.independentSourceHint}</HelperText>
        <DataFieldPicker
          key={JSON.stringify(["fill", draft.device, draft.propertyId])}
          motionSlot="parameter"
          editable={editable}
          messages={messages}
          binding={draft.device ? { ...draft.device, propertyId: draft.propertyId } : undefined}
          onChange={handleIndependentSourceChange}
        />
      </div>
    </>
  );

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
      {/* 1. Kind, Field & Range */}
      <section className="ek-motion-section" data-testid="range-fill-core-section">
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-fill-kind">
            {node.type === "air_receiver_tank"
              ? labels.pressure
              : isMeter
                ? labels.meter
                : labels.rangeFill}
          </label>
          <Select
            value={draft.kind}
            disabled={!editable || availableKinds.length <= 1}
            onValueChange={(value) => setField("kind", value as RangeFill["kind"])}
          >
            <SelectTrigger
              id="ek-fill-kind"
              size="sm"
              name="fillKind"
              data-testid="fill-kind-select"
              aria-label={labels.rangeFill}
            >
              <SelectValue>{labels[draft.kind]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {availableKinds.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {labels[kind]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="ek-motion-grid-2">
          {!draft.device ? (
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-fill-prop">
                {labels.parameterField}
              </label>
              <Input
                id="ek-fill-prop"
                size="sm"
                name="fill-propertyId"
                data-testid="fill-property-input"
                disabled={!editable}
                invalid={!draft.propertyId.trim()}
                value={draft.propertyId}
                onChange={(event) => setField("propertyId", event.target.value)}
              />
            </div>
          ) : null}
          <div className={`ek-motion-field${draft.device ? " col-span-2" : ""}`}>
            <label className="ek-motion-field-label" htmlFor="ek-fill-unit">
              {labels.fillUnit}
            </label>
            <Input
              id="ek-fill-unit"
              size="sm"
              name="fill-unit"
              data-testid="fill-unit-input"
              disabled={!editable}
              value={draft.unit}
              onChange={(event) => setField("unit", event.target.value)}
            />
          </div>
        </div>

        <div className="ek-motion-grid-2">
          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-fill-min">
              {labels.fillMin}
            </label>
            <Input
              id="ek-fill-min"
              size="sm"
              type="number"
              step="any"
              tabularNums
              name="fill-min"
              data-testid="fill-min-input"
              disabled={!editable}
              invalid={!decodedRule && Number(draft.min) >= Number(draft.max)}
              value={draft.min}
              onChange={(event) => setField("min", event.target.value)}
            />
          </div>
          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-fill-max">
              {labels.fillMax}
            </label>
            <Input
              id="ek-fill-max"
              size="sm"
              type="number"
              step="any"
              tabularNums
              name="fill-max"
              data-testid="fill-max-input"
              disabled={!editable}
              invalid={!decodedRule && Number(draft.min) >= Number(draft.max)}
              value={draft.max}
              onChange={(event) => setField("max", event.target.value)}
            />
          </div>
        </div>
      </section>

      {/* 2A. Liquid / Volume Wave & Mask Parts */}
      {isLiquid ? (
        <>
          <section className="ek-motion-section" data-testid="range-fill-liquid-section">
            <div className="ek-motion-row-toggle">
              <span className="ek-motion-row-toggle-label">{labels.flowReverse}</span>
              <Switch
                size="sm"
                checked={draft.reverse}
                disabled={!editable}
                aria-label={labels.flowReverse}
                data-testid="fill-reverse-switch"
                onCheckedChange={(checked) => setField("reverse", checked)}
              />
            </div>

            <div className="ek-motion-field">
              <div className="ek-motion-field-label">
                <span>{labels.waveHeight}</span>
                <span className="tabular-nums">{draft.amplitude} px</span>
              </div>
              <div className="ek-motion-slider-row">
                <Slider
                  value={[amplitudeNum]}
                  min={0}
                  max={20}
                  step={0.5}
                  disabled={!editable}
                  ariaLabel={labels.waveHeight}
                  data-testid="fill-amplitude-slider"
                  onValueChange={(values) => {
                    if (values.length) setFieldDraftOnly("amplitude", String(values[0]!));
                  }}
                  onValueCommit={(values) => {
                    if (values.length) setField("amplitude", String(values[0]!));
                  }}
                />
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={20}
                  step="any"
                  tabularNums
                  className="w-16"
                  name="fill-amplitude"
                  disabled={!editable}
                  value={draft.amplitude}
                  onChange={(event) => setField("amplitude", event.target.value)}
                />
              </div>
            </div>

            <div className="ek-motion-field">
              <div className="ek-motion-field-label">
                <span>{labels.waveSpeed}</span>
                <span className="tabular-nums">{draft.speed}</span>
              </div>
              <div className="ek-motion-slider-row">
                <Slider
                  value={[waveSpeedNum]}
                  min={0}
                  max={5}
                  step={0.1}
                  disabled={!editable}
                  ariaLabel={labels.waveSpeed}
                  data-testid="fill-speed-slider"
                  onValueChange={(values) => {
                    if (values.length) setFieldDraftOnly("speed", String(values[0]!));
                  }}
                  onValueCommit={(values) => {
                    if (values.length) setField("speed", String(values[0]!));
                  }}
                />
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={5}
                  step="any"
                  tabularNums
                  className="w-16"
                  name="fill-speed"
                  disabled={!editable}
                  value={draft.speed}
                  onChange={(event) => setField("speed", event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="ek-motion-section" data-testid="range-fill-liquid-masks">
            <div className="ek-motion-section-title">{mp.fillLiquidMasks}</div>
            {masks.rows.map((row) => (
              <div
                key={row.id}
                className="flex flex-col gap-1.5 rounded-md border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">{masks.names[row.id]}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[var(--ek-text-muted)]">{masks.hide}</span>
                    <Switch
                      size="sm"
                      checked={Boolean(row.hidden)}
                      disabled={!editable}
                      name={`hide-${row.id}`}
                      data-testid={`fill-hide-${row.id}`}
                      aria-label={`${masks.hide} · ${masks.names[row.id]}`}
                      onCheckedChange={() => setField("parts", row.toggle())}
                    />
                  </div>
                </div>

                <div className="ek-motion-field">
                  <Select
                    value={row.kind}
                    disabled={!editable}
                    onValueChange={(value) => setField("parts", row.select(value))}
                  >
                    <SelectTrigger
                      size="sm"
                      name={`clip-${row.id}`}
                      data-testid={`fill-clip-${row.id}`}
                      aria-label={masks.names[row.id]}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(masks.kinds).map(([key, name]) => (
                        <SelectItem key={key} value={key}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {row.hint ? (
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor={`ek-clipdata-${row.id}`}>
                      {row.hint}
                    </label>
                    {row.kind === "part" ? (
                      <Select
                        value={row.data}
                        disabled={!editable}
                        onValueChange={(value) => setField("parts", row.change(value))}
                      >
                        <SelectTrigger
                          id={`ek-clipdata-${row.id}`}
                          size="sm"
                          name={`clipData-${row.id}`}
                          data-testid={`fill-clipdata-${row.id}`}
                          aria-label={row.hint}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(masks.names).map(([key, name]) => (
                            <SelectItem key={key} value={key} disabled={key === row.id}>
                              {name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        id={`ek-clipdata-${row.id}`}
                        size="sm"
                        tabularNums
                        name={`clipData-${row.id}`}
                        data-testid={`fill-clipdata-${row.id}`}
                        disabled={!editable}
                        value={row.data}
                        onChange={(event) => setField("parts", row.change(event.target.value))}
                      />
                    )}
                  </div>
                ) : null}
              </div>
            ))}
            {masks.error ? (
              <div className="ek-motion-inline-alert" role="alert">
                <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{masks.error}</span>
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      {/* 2B. Meter Dial & Measurement Point Roll Text */}
      {isMeter ? (
        <>
          <section className="ek-motion-section" data-testid="range-fill-meter-section">
            <div className="ek-motion-grid-2">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-meter-start">
                  {labels.meterStart}
                </label>
                <Input
                  id="ek-meter-start"
                  size="sm"
                  type="number"
                  step="any"
                  tabularNums
                  name="fill-startAngle"
                  data-testid="fill-start-angle"
                  disabled={!editable}
                  value={draft.startAngle}
                  suffix="°"
                  onChange={(event) => setField("startAngle", event.target.value)}
                />
              </div>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-meter-end">
                  {labels.meterEnd}
                </label>
                <Input
                  id="ek-meter-end"
                  size="sm"
                  type="number"
                  step="any"
                  tabularNums
                  name="fill-endAngle"
                  data-testid="fill-end-angle"
                  disabled={!editable}
                  invalid={Number(draft.startAngle) === Number(draft.endAngle)}
                  value={draft.endAngle}
                  suffix="°"
                  onChange={(event) => setField("endAngle", event.target.value)}
                />
              </div>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-meter-prec">
                  {labels.meterPrecision}
                </label>
                <Input
                  id="ek-meter-prec"
                  size="sm"
                  type="number"
                  min={0}
                  max={6}
                  step="1"
                  tabularNums
                  name="fill-precision"
                  disabled={!editable}
                  value={draft.precision}
                  onChange={(event) => setField("precision", event.target.value)}
                />
              </div>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-meter-dur">
                  {labels.meterDuration}
                </label>
                <Input
                  id="ek-meter-dur"
                  size="sm"
                  type="number"
                  min={0}
                  max={10000}
                  step="any"
                  tabularNums
                  name="fill-durationMs"
                  disabled={!editable}
                  value={draft.durationMs}
                  suffix="ms"
                  onChange={(event) => setField("durationMs", event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="ek-motion-section" data-testid="range-fill-meter-point-section">
            <div className="ek-motion-section-title">{mp.fillMeterTextSection}</div>
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-meter-point">
                {labels.meterPoint}
              </label>
              <Select
                value={encodeSelectValue(draft.pointId)}
                disabled={!editable}
                onValueChange={(value) => setField("pointId", decodeSelectValue(value))}
              >
                <SelectTrigger
                  id="ek-meter-point"
                  size="sm"
                  name="meterPoint"
                  data-testid="fill-meter-point"
                  aria-label={labels.meterPoint}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EMPTY_SELECT_VALUE}>{labels.meterNone}</SelectItem>
                  {missingPoint ? (
                    <SelectItem value={draft.pointId}>{draft.pointId}</SelectItem>
                  ) : null}
                  {node.businessData.dataBindings.map((point) => (
                    <SelectItem key={point.id} value={point.id}>
                      {point.propertyName} ({point.propertyId})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {missingPoint ? (
              <div className="ek-motion-inline-alert" role="alert">
                <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  {labels.meterMissing} · {draft.pointId}
                </span>
              </div>
            ) : null}
            <HelperText>{labels.meterHint}</HelperText>

            {draft.pointId && !missingPoint ? (
              <>
                <div className="ek-motion-grid-2">
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-meter-prefix">
                      {labels.meterPrefix}
                    </label>
                    <Input
                      id="ek-meter-prefix"
                      size="sm"
                      name="pointPrefix"
                      disabled={!editable}
                      value={draft.pointPrefix}
                      onChange={(event) => setField("pointPrefix", event.target.value)}
                    />
                  </div>
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-meter-size">
                      {labels.meterSize}
                    </label>
                    <Input
                      id="ek-meter-size"
                      size="sm"
                      type="number"
                      min={8}
                      max={128}
                      tabularNums
                      name="pointSize"
                      disabled={!editable}
                      value={draft.pointSize}
                      suffix="px"
                      onChange={(event) => setField("pointSize", event.target.value)}
                    />
                  </div>
                </div>

                <div className="ek-motion-color-row">
                  <div className="ek-motion-color-row-head">
                    <span className="ek-motion-row-toggle-label">{labels.meterColor}</span>
                    <Switch
                      size="sm"
                      checked={Boolean(draft.pointColor)}
                      disabled={!editable}
                      aria-label={labels.meterColor}
                      data-testid="fill-meter-color-toggle"
                      onCheckedChange={(checked) =>
                        setField("pointColor", checked ? "#0f172a" : "")
                      }
                    />
                  </div>
                  {draft.pointColor ? (
                    <ColorSwatchInput
                      size="sm"
                      value={draft.pointColor}
                      disabled={!editable}
                      ariaLabel={labels.meterColor}
                      data-testid="fill-meter-color"
                      onChange={(hex) => setField("pointColor", hex)}
                    />
                  ) : null}
                </div>

                <div className="ek-motion-row-toggle">
                  <span className="ek-motion-row-toggle-label">{labels.meterBold}</span>
                  <Switch
                    size="sm"
                    checked={draft.bold}
                    disabled={!editable}
                    aria-label={labels.meterBold}
                    data-testid="fill-meter-bold"
                    onCheckedChange={(checked) => setField("bold", checked)}
                  />
                </div>

                <div className="ek-motion-field">
                  <label className="ek-motion-field-label" htmlFor="ek-meter-roll">
                    {labels.meterRoll}
                  </label>
                  <Input
                    id="ek-meter-roll"
                    size="sm"
                    type="number"
                    min={0}
                    max={10000}
                    tabularNums
                    name="meterRoll"
                    disabled={!editable}
                    value={draft.rollMs}
                    suffix="ms"
                    onChange={(event) => setField("rollMs", event.target.value)}
                  />
                </div>
              </>
            ) : null}
          </section>
        </>
      ) : null}

      {/* Validation Feedback */}
      {!missingPoint && !decodedRule ? (
        <div className="ek-motion-inline-alert" role="alert">
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{labels.invalidNumber}</span>
        </div>
      ) : !missingPoint && !ready ? (
        <HelperText>{labels.fillPending}</HelperText>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
