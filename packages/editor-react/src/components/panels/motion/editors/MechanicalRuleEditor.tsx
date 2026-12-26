import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  decodeMechanical,
  getNodeDeviceBinding,
  isMechanical,
  mechanicalDraft,
  mechanicalKinds,
  mechanicalReady,
  type DeepReadonly,
  type Mechanical,
  type NodeInstance,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { Input } from "../../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../ui/select";
import { Separator } from "../../../ui/separator";
import { Slider } from "../../../ui/slider";
import { Switch } from "../../../ui/switch";
import { DataFieldPicker } from "../../node/DataFieldPicker";
import { HelperText } from "../../panelShared";
import { MotionRuleDetailLayout } from "../MotionRuleDetailLayout";
import type { MotionPreviewRate, MotionRuleDetailMeta } from "../motionUiHelpers";

type MechanicalDraftState = ReturnType<typeof mechanicalDraft>;

export interface MechanicalRuleEditorProps {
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
  onTogglePreview: () => void;
  onPreviewRateChange: (rate: MotionPreviewRate) => void;
  onFocusFieldHandled: () => void;
}

export function MechanicalRuleEditor({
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
  onTogglePreview,
  onPreviewRateChange,
  onFocusFieldHandled,
}: MechanicalRuleEditorProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const labels = messages.sidebar.rotationFeedback;
  const mp = messages.motionPanel;

  const saved = node.motion?.mechanical;
  const savedKey = JSON.stringify(saved ?? null);
  const [draft, setDraft] = useState<MechanicalDraftState>(() => mechanicalDraft(node.type, saved));
  const lastCommittedKeyRef = useRef(savedKey);

  useEffect(() => {
    if (savedKey === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = savedKey;
    setDraft(mechanicalDraft(node.type, saved));
  }, [savedKey, saved, node.type]);

  const availableKinds = useMemo(() => mechanicalKinds(node.type), [node.type]);
  const hasDeviceSource =
    Boolean(draft.device) || Boolean(getNodeDeviceBinding(snapshot.document, node.id));
  const ready = hasDeviceSource && mechanicalReady(draft);
  const previewDecoded = useMemo(() => decodeMechanical(node.type, draft), [node.type, draft]);

  function buildStorableMechanical(nextDraft: MechanicalDraftState): Mechanical | null {
    const candidate = decodeMechanical(node.type, nextDraft);
    if (!candidate) return null;
    const trimmedPrimary = nextDraft.propertyId.trim();
    const nextHasSource =
      Boolean(nextDraft.device) || Boolean(getNodeDeviceBinding(snapshot.document, node.id));
    const nextReady = nextHasSource && mechanicalReady(nextDraft);
    const wasPending = saved && !saved.enabled && !saved.propertyId.trim();
    const nextEnabled = nextReady ? (wasPending ? true : (saved?.enabled ?? true)) : false;

    let nextRule: Mechanical;
    if (candidate.kind === "compressor") {
      nextRule = {
        ...candidate,
        propertyId: trimmedPrimary,
        loadPropertyId: nextDraft.loadPropertyId.trim(),
        enabled: nextEnabled,
      };
    } else if (candidate.kind === "dryer") {
      nextRule = {
        ...candidate,
        propertyId: trimmedPrimary,
        faultPropertyId: nextDraft.faultPropertyId.trim(),
        enabled: nextEnabled,
      };
    } else {
      nextRule = {
        ...candidate,
        propertyId: trimmedPrimary,
        enabled: nextEnabled,
      };
    }

    const { device, ...core } = nextRule;
    if (!isMechanical(node.type, core)) return null;
    return device ? { ...core, device } : core;
  }

  function commitNext(nextDraft: MechanicalDraftState): void {
    if (!editable) return;
    setDraft(nextDraft);
    const nextRule = buildStorableMechanical(nextDraft);
    if (!nextRule) return;
    const key = JSON.stringify(nextRule);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    controller.actions.setMechanical(node.id, nextRule);
  }

  function setFieldDraftOnly<K extends keyof MechanicalDraftState>(
    key: K,
    value: MechanicalDraftState[K],
  ): void {
    if (!editable) return;
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function setField<K extends keyof MechanicalDraftState>(
    key: K,
    value: MechanicalDraftState[K],
  ): void {
    if (!editable) return;
    commitNext({ ...draft, [key]: value });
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

  const swingAmpNum = (() => {
    const n = Number(draft.amplitude);
    return Number.isFinite(n) ? Math.min(180, Math.max(0, n)) : 30;
  })();
  const swingFreqNum = (() => {
    const n = Number(draft.frequency);
    return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : 1;
  })();
  const beltSpeedNum = (() => {
    const n = Number(draft.beltSpeed);
    return Number.isFinite(n) ? Math.min(500, Math.max(0, n)) : 40;
  })();

  const advancedContent = (
    <>
      {draft.kind === "swing" ? (
        <>
          <div className="ek-motion-section-title">{mp.pivotSectionTitle}</div>
          <div className="ek-motion-grid-2">
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-mech-px">
                {labels.pivotX}
              </label>
              <Input
                id="ek-mech-px"
                size="sm"
                type="number"
                min={0}
                max={100}
                step="any"
                tabularNums
                name="mechanical-pivotX"
                disabled={!editable}
                value={draft.pivotX}
                suffix="%"
                onChange={(event) => setField("pivotX", event.target.value)}
              />
            </div>
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-mech-py">
                {labels.pivotY}
              </label>
              <Input
                id="ek-mech-py"
                size="sm"
                type="number"
                min={0}
                max={100}
                step="any"
                tabularNums
                name="mechanical-pivotY"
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

      <div className="flex flex-col gap-1.5" data-testid="independent-source-section">
        <div className="ek-motion-section-title">{mp.independentSourceLabel}</div>
        <HelperText>{mp.independentSourceHint}</HelperText>
        <DataFieldPicker
          key={JSON.stringify(["mech", draft.device, draft.propertyId])}
          motionSlot="feedback"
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
      {/* 1. Type & Binding Fields */}
      <section className="ek-motion-section" data-testid="mechanical-core-section">
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-mech-kind">
            {labels.mechanical}
          </label>
          <Select
            value={draft.kind}
            disabled={!editable || availableKinds.length <= 1}
            onValueChange={(value) => setField("kind", value as Mechanical["kind"])}
          >
            <SelectTrigger
              id="ek-mech-kind"
              size="sm"
              name="mechanicalKind"
              data-testid="mechanical-kind-select"
              aria-label={labels.mechanical}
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
              <label className="ek-motion-field-label" htmlFor="ek-mech-prop">
                {labels.runProperty}
              </label>
              <Input
                id="ek-mech-prop"
                size="sm"
                name="mechanical-propertyId"
                data-testid="mechanical-property-input"
                disabled={!editable}
                invalid={!draft.propertyId.trim()}
                value={draft.propertyId}
                onChange={(event) => setField("propertyId", event.target.value)}
              />
            </div>
          ) : null}

          {draft.kind === "compressor" ? (
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-mech-load">
                {labels.loadPropertyId}
              </label>
              <Input
                id="ek-mech-load"
                size="sm"
                name="mechanical-loadPropertyId"
                data-testid="mechanical-load-input"
                disabled={!editable}
                invalid={!draft.loadPropertyId.trim()}
                value={draft.loadPropertyId}
                onChange={(event) => setField("loadPropertyId", event.target.value)}
              />
            </div>
          ) : draft.kind === "dryer" ? (
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-mech-fault">
                {labels.faultPropertyId}
              </label>
              <Input
                id="ek-mech-fault"
                size="sm"
                name="mechanical-faultPropertyId"
                data-testid="mechanical-fault-input"
                disabled={!editable}
                invalid={!draft.faultPropertyId.trim()}
                value={draft.faultPropertyId}
                onChange={(event) => setField("faultPropertyId", event.target.value)}
              />
            </div>
          ) : draft.kind === "belt" ? (
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-mech-speedprop">
                {labels.speedPropertyId}
              </label>
              <Input
                id="ek-mech-speedprop"
                size="sm"
                name="mechanical-speedPropertyId"
                data-testid="mechanical-speed-prop-input"
                disabled={!editable}
                value={draft.speedPropertyId}
                onChange={(event) => setField("speedPropertyId", event.target.value)}
              />
            </div>
          ) : null}
        </div>
      </section>

      {/* 2. Motion Parameters (Swing / Belt) */}
      {draft.kind === "swing" || draft.kind === "belt" ? (
        <section className="ek-motion-section" data-testid="mechanical-motion-section">
          <div className="ek-motion-section-title">{mp.mechanicalMotionSection}</div>

          {draft.kind === "swing" ? (
            <>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-mech-base">
                  {labels.baseAngle}
                </label>
                <Input
                  id="ek-mech-base"
                  size="sm"
                  type="number"
                  min={-360}
                  max={360}
                  step="any"
                  tabularNums
                  name="mechanical-baseAngle"
                  disabled={!editable}
                  value={draft.baseAngle}
                  suffix="°"
                  onChange={(event) => setField("baseAngle", event.target.value)}
                />
              </div>

              <div className="ek-motion-field">
                <div className="ek-motion-field-label">
                  <span>{labels.amplitude}</span>
                  <span className="tabular-nums">{draft.amplitude}°</span>
                </div>
                <div className="ek-motion-slider-row">
                  <Slider
                    value={[swingAmpNum]}
                    min={0}
                    max={180}
                    step={1}
                    disabled={!editable}
                    ariaLabel={labels.amplitude}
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
                    max={180}
                    step="any"
                    tabularNums
                    className="w-16"
                    name="mechanical-amplitude"
                    disabled={!editable}
                    value={draft.amplitude}
                    onChange={(event) => setField("amplitude", event.target.value)}
                  />
                </div>
              </div>

              <div className="ek-motion-field">
                <div className="ek-motion-field-label">
                  <span>{labels.frequency}</span>
                  <span className="tabular-nums">{draft.frequency} Hz</span>
                </div>
                <div className="ek-motion-slider-row">
                  <Slider
                    value={[swingFreqNum]}
                    min={0}
                    max={5}
                    step={0.1}
                    disabled={!editable}
                    ariaLabel={labels.frequency}
                    onValueChange={(values) => {
                      if (values.length) setFieldDraftOnly("frequency", String(values[0]!));
                    }}
                    onValueCommit={(values) => {
                      if (values.length) setField("frequency", String(values[0]!));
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
                    name="mechanical-frequency"
                    disabled={!editable}
                    value={draft.frequency}
                    onChange={(event) => setField("frequency", event.target.value)}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-mech-spacing">
                  {labels.spacing}
                </label>
                <Input
                  id="ek-mech-spacing"
                  size="sm"
                  type="number"
                  min={4}
                  max={512}
                  step="any"
                  tabularNums
                  name="mechanical-spacing"
                  data-testid="mechanical-spacing-input"
                  disabled={!editable}
                  value={draft.spacing}
                  suffix="px"
                  onChange={(event) => setField("spacing", event.target.value)}
                />
              </div>

              <div className="ek-motion-field">
                <div className="ek-motion-field-label">
                  <span>{labels.beltSpeed}</span>
                  <span className="tabular-nums">{draft.beltSpeed} px/s</span>
                </div>
                <div className="ek-motion-slider-row">
                  <Slider
                    value={[beltSpeedNum]}
                    min={0}
                    max={500}
                    step={5}
                    disabled={!editable}
                    ariaLabel={labels.beltSpeed}
                    onValueChange={(values) => {
                      if (values.length) setFieldDraftOnly("beltSpeed", String(values[0]!));
                    }}
                    onValueCommit={(values) => {
                      if (values.length) setField("beltSpeed", String(values[0]!));
                    }}
                  />
                  <Input
                    size="sm"
                    type="number"
                    min={0}
                    max={2000}
                    step="any"
                    tabularNums
                    className="w-16"
                    name="mechanical-beltSpeed"
                    disabled={!editable}
                    value={draft.beltSpeed}
                    onChange={(event) => setField("beltSpeed", event.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className="ek-motion-row-toggle">
            <span className="ek-motion-row-toggle-label">{labels.flowReverse}</span>
            <Switch
              size="sm"
              checked={draft.reverse}
              disabled={!editable}
              aria-label={labels.flowReverse}
              data-testid="mechanical-reverse-switch"
              onCheckedChange={(checked) => setField("reverse", checked)}
            />
          </div>

          {draft.kind === "belt" ? (
            <>
              <div className="ek-motion-row-toggle">
                <span className="ek-motion-row-toggle-label">{labels.verticalAxis}</span>
                <Switch
                  size="sm"
                  checked={draft.axis === "y"}
                  disabled={!editable}
                  aria-label={labels.verticalAxis}
                  data-testid="mechanical-axis-switch"
                  onCheckedChange={(checked) => setField("axis", checked ? "y" : "x")}
                />
              </div>
              <div className="ek-motion-row-toggle">
                <span className="ek-motion-row-toggle-label">{labels.dotTexture}</span>
                <Switch
                  size="sm"
                  checked={draft.texture === "dots"}
                  disabled={!editable}
                  aria-label={labels.dotTexture}
                  data-testid="mechanical-texture-switch"
                  onCheckedChange={(checked) => setField("texture", checked ? "dots" : "bars")}
                />
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {!previewDecoded ? (
        <div className="ek-motion-inline-alert" role="alert">
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{labels.invalidNumber}</span>
        </div>
      ) : !ready ? (
        <HelperText>{labels.mechanicalPending}</HelperText>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
