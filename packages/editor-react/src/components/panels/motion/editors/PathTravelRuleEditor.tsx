import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  buildTravelRule,
  createSetTravelCommand,
  createTravelDraft,
  listTravelEditorOptions,
  type DeepReadonly,
  type NodeInstance,
  type PipeDataFieldBinding,
  type TravelDraft,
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
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "../motionUiHelpers";

type NumericDraftKey = "durationMs" | "max" | "offset" | "end";

interface NumericTextState {
  durationMs: string;
  max: string;
  offset: string;
  end: string;
}

function numericTextFromDraft(draft: TravelDraft): NumericTextState {
  return {
    durationMs: String(draft.durationMs),
    max: String(draft.max),
    offset: String(draft.offset),
    end: String(draft.end),
  };
}

export interface PathTravelRuleEditorProps {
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

export function PathTravelRuleEditor({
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
}: PathTravelRuleEditorProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const mp = messages.motionPanel;

  const options = useMemo(() => listTravelEditorOptions(snapshot.document), [snapshot.document]);

  const saved = node.motion?.travel;
  const savedKey = JSON.stringify(saved ?? null);
  const [draft, setDraft] = useState<TravelDraft>(() =>
    createTravelDraft(snapshot.document, node.id),
  );
  const [numericText, setNumericText] = useState<NumericTextState>(() =>
    numericTextFromDraft(draft),
  );
  const lastCommittedKeyRef = useRef(savedKey);

  useEffect(() => {
    if (savedKey === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = savedKey;
    const fresh = createTravelDraft(snapshot.document, node.id);
    setDraft(fresh);
    setNumericText(numericTextFromDraft(fresh));
  }, [savedKey, snapshot.document, node.id]);

  function commitNext(nextDraft: TravelDraft): void {
    if (!editable) return;
    const result = buildTravelRule(nextDraft, saved);
    if (!result.ok) return;
    const key = JSON.stringify(result.rule);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    controller.actions.executeMotionCommand(createSetTravelCommand(node.id, result.rule));
  }

  function patchDraft(patch: Partial<TravelDraft>): void {
    if (!editable) return;
    const nextDraft: TravelDraft = {
      ...draft,
      ...patch,
      ...(patch.pathId ? { pathMissing: false } : {}),
    };
    setDraft(nextDraft);
    commitNext(nextDraft);
  }

  function updateNumericField(key: NumericDraftKey, raw: string, commit = true): void {
    if (!editable) return;
    setNumericText((prev) => ({ ...prev, [key]: raw }));
    const trimmed = raw.trim();
    if (!trimmed) {
      setDraft((prev) => ({ ...prev, [key]: Number.NaN }));
      return;
    }
    const parsed = Number(trimmed);
    const nextDraft: TravelDraft = { ...draft, [key]: parsed };
    setDraft(nextDraft);
    if (commit && Number.isFinite(parsed)) {
      commitNext(nextDraft);
    }
  }

  function isNumericInvalid(key: NumericDraftKey): boolean {
    const trimmed = numericText[key].trim();
    if (!trimmed) return true;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return true;
    if (key === "max") return parsed <= 0;
    if (key === "durationMs") return parsed < 100 || parsed > 86400000;
    if (key === "end") return parsed < 0 || parsed > 100;
    return false;
  }

  const currentPathLabel = (() => {
    if (!draft.pathId) {
      return draft.pathMissing
        ? `${mp.travelMissingPath} · ${saved?.pathId ?? "—"}`
        : mp.selectPlaceholder;
    }
    const matched = options.pathNodes.find((item) => item.id === draft.pathId);
    return matched ? `${matched.name} · ${matched.id}` : draft.pathId;
  })();

  const currentConnectionLabel = (() => {
    if (!draft.connectionId) return "—";
    const matched = options.connections.find((item) => item.id === draft.connectionId);
    return matched ? matched.name : draft.connectionId;
  })();

  const validation = useMemo(() => buildTravelRule(draft, saved), [draft, saved]);

  function handleDataPickerChange(binding: PipeDataFieldBinding | null): void {
    if (!editable) return;
    if (!binding) {
      patchDraft({ connectionId: "", deviceId: "", propertyId: "" });
      return;
    }
    patchDraft({
      connectionId: binding.connectionId,
      deviceId: binding.deviceId,
      propertyId: binding.propertyId,
    });
  }

  const currentPickerBinding: PipeDataFieldBinding | undefined =
    draft.connectionId && draft.deviceId && draft.propertyId
      ? {
          connectionId: draft.connectionId,
          deviceId: draft.deviceId,
          propertyId: draft.propertyId,
        }
      : undefined;

  const advancedContent = (
    <>
      <div className="ek-motion-field">
        <label className="ek-motion-field-label" htmlFor="ek-travel-offset">
          {mp.travelOffsetLabel}
        </label>
        <Input
          id="ek-travel-offset"
          size="sm"
          type="number"
          min={-100000}
          max={100000}
          step="any"
          tabularNums
          name="travelOffset"
          data-testid="travel-offset-input"
          disabled={!editable}
          invalid={isNumericInvalid("offset")}
          value={numericText.offset}
          suffix="px"
          onChange={(event) => updateNumericField("offset", event.target.value)}
        />
      </div>

      <div className="ek-motion-field">
        <div className="ek-motion-field-label">
          <span>{mp.travelEndLabel}</span>
          <span className="tabular-nums">{numericText.end || "—"}%</span>
        </div>
        <div className="ek-motion-slider-row">
          <Slider
            value={[Math.min(100, Math.max(0, Number.isFinite(draft.end) ? draft.end : 100))]}
            min={0}
            max={100}
            step={1}
            disabled={!editable}
            ariaLabel={mp.travelEndLabel}
            onValueChange={(vals) => {
              if (vals.length) updateNumericField("end", String(vals[0]!), false);
            }}
            onValueCommit={(vals) => {
              if (vals.length) updateNumericField("end", String(vals[0]!), true);
            }}
          />
          <Input
            size="sm"
            type="number"
            min={0}
            max={100}
            step="any"
            tabularNums
            className="w-16"
            name="travelEnd"
            disabled={!editable}
            invalid={isNumericInvalid("end")}
            value={numericText.end}
            onChange={(event) => updateNumericField("end", event.target.value)}
          />
        </div>
      </div>

      {draft.mode === "measured" ? (
        <>
          <Separator />
          <div className="flex flex-col gap-2" data-testid="independent-source-section">
            <div className="ek-motion-section-title">{mp.independentSourceLabel}</div>
            <div className="ek-motion-grid-2">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-travel-conn">
                  {mp.travelConnectionLabel}
                </label>
                <Select
                  value={encodeSelectValue(draft.connectionId)}
                  disabled={!editable || !options.connections.length}
                  onValueChange={(value) => patchDraft({ connectionId: decodeSelectValue(value) })}
                >
                  <SelectTrigger
                    id="ek-travel-conn"
                    size="sm"
                    data-testid="travel-connection-select"
                    aria-label={mp.travelConnectionLabel}
                  >
                    <SelectValue>{currentConnectionLabel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>—</SelectItem>
                    {options.connections.map((conn) => (
                      <SelectItem key={conn.id} value={conn.id}>
                        {conn.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-travel-dev">
                  {mp.travelDeviceLabel}
                </label>
                <Input
                  id="ek-travel-dev"
                  size="sm"
                  data-testid="travel-device-input"
                  disabled={!editable}
                  value={draft.deviceId}
                  onChange={(event) => patchDraft({ deviceId: event.target.value })}
                />
              </div>
            </div>

            <DataFieldPicker
              key={JSON.stringify(["travel", currentPickerBinding])}
              motionSlot="parameter"
              editable={editable}
              messages={messages}
              binding={currentPickerBinding}
              onChange={handleDataPickerChange}
            />
          </div>
        </>
      ) : null}
    </>
  );

  return (
    <MotionRuleDetailLayout
      detail={detail}
      editable={editable}
      messages={messages}
      showUnboundGuidance={showUnboundGuidance}
      canUseIndependentSource={draft.mode === "measured"}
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
      <section className="ek-motion-section" data-testid="travel-core-section">
        <HelperText>{mp.travelHint}</HelperText>

        {/* Mode Segmented Control */}
        <div className="ek-motion-field">
          <span className="ek-motion-field-label">{mp.travelModeLabel}</span>
          <div
            className="ek-motion-segmented ek-motion-segmented--2"
            role="radiogroup"
            aria-label={mp.travelModeLabel}
            data-testid="travel-mode-segmented"
          >
            <button
              type="button"
              role="radio"
              className="ek-motion-segmented-btn"
              disabled={!editable}
              aria-checked={draft.mode === "measured"}
              data-testid="travel-mode-measured"
              onClick={() => patchDraft({ mode: "measured" })}
            >
              {mp.travelModeMeasured}
            </button>
            <button
              type="button"
              role="radio"
              className="ek-motion-segmented-btn"
              disabled={!editable}
              aria-checked={draft.mode === "demo"}
              data-testid="travel-mode-demo"
              onClick={() => patchDraft({ mode: "demo" })}
            >
              {mp.travelModeDemo}
            </button>
          </div>
        </div>

        {/* Reference Path */}
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-travel-path">
            {mp.travelPathLabel}
          </label>
          <Select
            value={encodeSelectValue(draft.pathId)}
            disabled={!editable || !options.pathNodes.length}
            onValueChange={(value) => patchDraft({ pathId: decodeSelectValue(value) })}
          >
            <SelectTrigger
              id="ek-travel-path"
              size="sm"
              name="travelPath"
              data-testid="travel-path-select"
              aria-label={mp.travelPathLabel}
            >
              <SelectValue placeholder={mp.selectPlaceholder}>{currentPathLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EMPTY_SELECT_VALUE}>
                {draft.pathMissing
                  ? `${mp.travelMissingPath} · ${saved?.pathId ?? "—"}`
                  : mp.selectPlaceholder}
              </SelectItem>
              {options.pathNodes.map((pathNode) => (
                <SelectItem key={pathNode.id} value={pathNode.id}>
                  {pathNode.name} · {pathNode.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!options.pathNodes.length ? <HelperText>{mp.travelNoPathsHint}</HelperText> : null}
        </div>

        {/* Demo Mode Parameters */}
        {draft.mode === "demo" ? (
          <>
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-travel-dur">
                {mp.travelDurationLabel}
              </label>
              <Input
                id="ek-travel-dur"
                size="sm"
                type="number"
                min={100}
                max={86400000}
                step={100}
                tabularNums
                name="travelDuration"
                data-testid="travel-duration-input"
                disabled={!editable}
                invalid={isNumericInvalid("durationMs")}
                value={numericText.durationMs}
                suffix="ms"
                onChange={(event) => updateNumericField("durationMs", event.target.value)}
              />
            </div>

            <div className="ek-motion-row-toggle">
              <span className="ek-motion-row-toggle-label">{mp.travelLoopLabel}</span>
              <Switch
                size="sm"
                checked={draft.loop}
                disabled={!editable}
                aria-label={mp.travelLoopLabel}
                data-testid="travel-loop-switch"
                onCheckedChange={(checked) => patchDraft({ loop: checked })}
              />
            </div>
          </>
        ) : (
          <div className="ek-motion-grid-2">
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-travel-prop">
                {mp.travelFieldLabel}
              </label>
              <Input
                id="ek-travel-prop"
                size="sm"
                name="travelProperty"
                data-testid="travel-property-input"
                disabled={!editable}
                invalid={!draft.propertyId.trim()}
                value={draft.propertyId}
                onChange={(event) => patchDraft({ propertyId: event.target.value })}
              />
            </div>
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-travel-max">
                {mp.travelMaxLabel}
              </label>
              <Input
                id="ek-travel-max"
                size="sm"
                type="number"
                min={0.0001}
                step="any"
                tabularNums
                name="travelMax"
                data-testid="travel-max-input"
                disabled={!editable}
                invalid={isNumericInvalid("max")}
                value={numericText.max}
                onChange={(event) => updateNumericField("max", event.target.value)}
              />
            </div>
          </div>
        )}

        <div className="ek-motion-row-toggle">
          <span className="ek-motion-row-toggle-label">{mp.travelFollowLabel}</span>
          <Switch
            size="sm"
            checked={draft.follow}
            disabled={!editable}
            aria-label={mp.travelFollowLabel}
            data-testid="travel-follow-switch"
            onCheckedChange={(checked) => patchDraft({ follow: checked })}
          />
        </div>
      </section>

      {!validation.ok ? (
        <div className="ek-motion-inline-alert" role="alert">
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{mp.syncPendingNotice}</span>
        </div>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
