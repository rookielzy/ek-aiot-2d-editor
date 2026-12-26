import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  interactionEvents,
  validMotionEvents,
  type DeepReadonly,
  type MotionEventRule,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { ColorSwatchInput } from "../../../ui/color-swatch-input";
import { Input } from "../../../ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../../../ui/select";
import { Separator } from "../../../ui/separator";
import { Slider } from "../../../ui/slider";
import { Switch } from "../../../ui/switch";
import { HelperText } from "../../panelShared";
import { MotionRuleDetailLayout } from "../MotionRuleDetailLayout";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "../motionUiHelpers";

const SCENE_EVENTS = ["scene-enter", "scene-exit"] as const;
const LIFECYCLE_EVENTS = ["start", "cycle", "complete", "stop"] as const;
const RETRIGGER_POLICIES = ["restart", "smooth", "ignore", "merge", "queue", "parallel"] as const;

interface EventDraft {
  event: MotionEventRule["event"];
  color: string;
  name: string;
  sourceId: string;
  sourceRuleId: string;
  effect: "none" | "transition" | "sweep";
  target: "body" | "whole" | "text" | "icon";
  delayMs: string;
  fade: boolean;
  slideX: string;
  slideY: string;
  scale: string;
  angle: string;
  width: string;
  intensity: string;
  intervalMs: string;
  maskLeft: string;
  maskTop: string;
  maskRight: string;
  maskBottom: string;
  durationMs: string;
  count: string;
  limit: string;
  retrigger: NonNullable<MotionEventRule["retrigger"]> | "";
}

function toDraft(rule: DeepReadonly<MotionEventRule> | null): EventDraft {
  return {
    event: rule?.event ?? "click",
    color: rule?.color ?? "#2563eb",
    name: rule?.name ?? "",
    sourceId: rule?.sourceId ?? "",
    sourceRuleId: rule?.sourceRuleId ?? "",
    effect: rule?.effect ?? "none",
    target: rule?.target ?? "body",
    delayMs: rule?.delayMs !== undefined ? String(rule.delayMs) : "0",
    fade: rule?.fade ?? true,
    slideX: rule?.slideX !== undefined ? String(rule.slideX) : "0",
    slideY: rule?.slideY !== undefined ? String(rule.slideY) : "0",
    scale: rule?.scale !== undefined ? String(rule.scale) : "1",
    angle: rule?.angle !== undefined ? String(rule.angle) : "45",
    width: rule?.width !== undefined ? String(rule.width) : "48",
    intensity: rule?.intensity !== undefined ? String(rule.intensity) : "0.6",
    intervalMs: rule?.intervalMs !== undefined ? String(rule.intervalMs) : "0",
    maskLeft: rule?.maskLeft !== undefined ? String(rule.maskLeft) : "0",
    maskTop: rule?.maskTop !== undefined ? String(rule.maskTop) : "0",
    maskRight: rule?.maskRight !== undefined ? String(rule.maskRight) : "0",
    maskBottom: rule?.maskBottom !== undefined ? String(rule.maskBottom) : "0",
    durationMs: rule?.durationMs !== undefined ? String(rule.durationMs) : "",
    count: rule?.count !== undefined ? String(rule.count) : "",
    limit: rule?.limit !== undefined ? String(rule.limit) : "",
    retrigger: rule?.retrigger ?? "",
  };
}

function parseOptionalInt(raw: string): number | undefined {
  if (!raw.trim()) return undefined;
  const n = Number(raw);
  return Number.isInteger(n) ? n : NaN;
}

function parseOptionalFloat(raw: string): number | undefined {
  if (!raw.trim()) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

export interface MotionEventRuleEditorProps {
  node: DeepReadonly<NodeInstance>;
  detail: MotionRuleDetailMeta;
  eventRuleId: string;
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

export function MotionEventRuleEditor({
  node,
  detail,
  eventRuleId,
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
}: MotionEventRuleEditorProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const mp = messages.motionPanel;
  const eventLabels = mp.eventNames;

  const savedEvents = node.motion?.events ?? [];
  const savedRule = savedEvents.find((item) => item.id === eventRuleId) ?? null;
  const savedKey = JSON.stringify(savedRule ?? null);

  const [draft, setDraft] = useState<EventDraft>(() => toDraft(savedRule));
  const lastCommittedKeyRef = useRef(savedKey);

  useEffect(() => {
    if (savedKey === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = savedKey;
    setDraft(toDraft(savedRule));
  }, [savedKey, savedRule]);

  const isSceneEvent = draft.event === "scene-enter" || draft.event === "scene-exit";
  const isLifecycleEvent = (LIFECYCLE_EVENTS as readonly string[]).includes(draft.event);
  const isLocalEvent = !isSceneEvent && draft.event !== "host";

  const otherNodes = useMemo(
    () => snapshot.document.nodes.filter((candidate) => candidate.id !== node.id),
    [snapshot.document.nodes, node.id],
  );
  const sourceMissing =
    Boolean(draft.sourceId) &&
    !snapshot.document.nodes.some((candidate) => candidate.id === draft.sourceId);

  function buildRule(candidate: EventDraft): MotionEventRule | null {
    if (!savedRule) return null;
    const candidateIsScene = candidate.event === "scene-enter" || candidate.event === "scene-exit";
    const candidateIsLifecycle = (LIFECYCLE_EVENTS as readonly string[]).includes(candidate.event);
    const candidateIsLocal = !candidateIsScene && candidate.event !== "host";

    const base: MotionEventRule = {
      id: savedRule.id,
      event: candidate.event,
      color: candidate.color,
      ...(savedRule.enabled !== undefined ? { enabled: savedRule.enabled } : {}),
    };

    if (candidate.event === "host") {
      base.name = candidate.name.trim();
    }
    if (candidateIsLocal && candidate.sourceId.trim()) {
      base.sourceId = candidate.sourceId.trim();
    }
    if (candidateIsLifecycle && candidate.sourceRuleId.trim()) {
      base.sourceRuleId = candidate.sourceRuleId.trim();
    }

    const durationMs = parseOptionalInt(candidate.durationMs);
    if (durationMs !== undefined) base.durationMs = durationMs;

    const limit = parseOptionalInt(candidate.limit);
    if (limit !== undefined) base.limit = limit;

    if (candidate.retrigger) base.retrigger = candidate.retrigger;

    if (candidateIsScene && candidate.effect !== "none") {
      base.effect = candidate.effect;
      const delayMs = parseOptionalInt(candidate.delayMs);
      if (delayMs !== undefined) base.delayMs = delayMs;
      if (candidate.effect === "transition") {
        base.target = candidate.target;
        base.fade = candidate.fade;
        const sx = parseOptionalInt(candidate.slideX);
        const sy = parseOptionalInt(candidate.slideY);
        const sc = parseOptionalFloat(candidate.scale);
        if (sx !== undefined) base.slideX = sx;
        if (sy !== undefined) base.slideY = sy;
        if (sc !== undefined) base.scale = sc;
        base.count = 1;
      } else {
        base.target = "body";
        const angle = parseOptionalInt(candidate.angle);
        const width = parseOptionalInt(candidate.width);
        const intensity = parseOptionalFloat(candidate.intensity);
        const intervalMs = parseOptionalInt(candidate.intervalMs);
        const ml = parseOptionalInt(candidate.maskLeft);
        const mt = parseOptionalInt(candidate.maskTop);
        const mr = parseOptionalInt(candidate.maskRight);
        const mb = parseOptionalInt(candidate.maskBottom);
        if (angle !== undefined) base.angle = angle;
        if (width !== undefined) base.width = width;
        if (intensity !== undefined) base.intensity = intensity;
        if (intervalMs !== undefined) base.intervalMs = intervalMs;
        if (ml !== undefined) base.maskLeft = ml;
        if (mt !== undefined) base.maskTop = mt;
        if (mr !== undefined) base.maskRight = mr;
        if (mb !== undefined) base.maskBottom = mb;
        const count = parseOptionalInt(candidate.count);
        if (count !== undefined) base.count = count;
      }
    } else {
      const count = parseOptionalInt(candidate.count);
      if (count !== undefined) base.count = count;
    }

    const nextList = savedEvents.map((item) =>
      item.id === base.id ? base : (structuredClone(item) as MotionEventRule),
    );
    return validMotionEvents(nextList) ? base : null;
  }

  const isValid = buildRule(draft) !== null;

  function patchDraft(patch: Partial<EventDraft>): void {
    if (!editable) return;
    const nextDraft: EventDraft = { ...draft, ...patch };
    if (patch.event && !["scene-enter", "scene-exit"].includes(patch.event)) {
      nextDraft.effect = "none";
    }
    setDraft(nextDraft);
    const built = buildRule(nextDraft);
    if (!built) return;
    const key = JSON.stringify(built);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    const nextList = savedEvents.map((item) =>
      item.id === built.id ? built : (structuredClone(item) as MotionEventRule),
    );
    controller.actions.setMotionEvents(node.id, nextList);
  }

  const retriggerLabelMap: Record<(typeof RETRIGGER_POLICIES)[number], string> = {
    restart: mp.eventRetriggerRestart,
    smooth: mp.eventRetriggerSmooth,
    ignore: mp.eventRetriggerIgnore,
    merge: mp.eventRetriggerMerge,
    queue: mp.eventRetriggerQueue,
    parallel: mp.eventRetriggerParallel,
  };

  const intensityNum = (() => {
    const n = Number(draft.intensity);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.6;
  })();

  const advancedContent = savedRule ? (
    <>
      {isLocalEvent ? (
        <>
          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-ev-source">
              {mp.eventSourceLabel}
            </label>
            <Select
              value={encodeSelectValue(draft.sourceId)}
              disabled={!editable}
              onValueChange={(value) => patchDraft({ sourceId: decodeSelectValue(value) })}
            >
              <SelectTrigger
                id="ek-ev-source"
                size="sm"
                data-testid="event-source-select"
                aria-label={mp.eventSourceLabel}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EMPTY_SELECT_VALUE}>{mp.eventSourceSelf}</SelectItem>
                {sourceMissing ? (
                  <SelectItem value={draft.sourceId}>{draft.sourceId}</SelectItem>
                ) : null}
                {otherNodes.map((other) => (
                  <SelectItem key={other.id} value={other.id}>
                    {other.name} · {other.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {sourceMissing ? (
              <div className="ek-motion-inline-alert" role="alert">
                <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{mp.eventSourceMissing}</span>
              </div>
            ) : null}
          </div>

          {isLifecycleEvent ? (
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-ev-srcrule">
                {mp.eventSourceRuleLabel}
              </label>
              <Input
                id="ek-ev-srcrule"
                size="sm"
                disabled={!editable}
                value={draft.sourceRuleId}
                onChange={(event) => patchDraft({ sourceRuleId: event.target.value })}
              />
            </div>
          ) : null}
          <Separator />
        </>
      ) : null}

      {isSceneEvent && draft.effect !== "none" ? (
        <>
          <div className="ek-motion-grid-2">
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-ev-delay">
                {mp.eventDelayLabel}
              </label>
              <Input
                id="ek-ev-delay"
                size="sm"
                type="number"
                min={0}
                max={60000}
                step={50}
                tabularNums
                disabled={!editable}
                value={draft.delayMs}
                suffix="ms"
                onChange={(event) => patchDraft({ delayMs: event.target.value })}
              />
            </div>
            {draft.effect === "transition" ? (
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-ev-target">
                  {mp.eventTargetLabel}
                </label>
                <Select
                  value={draft.target}
                  disabled={!editable}
                  onValueChange={(value) => patchDraft({ target: value as EventDraft["target"] })}
                >
                  <SelectTrigger id="ek-ev-target" size="sm" aria-label={mp.eventTargetLabel}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="body">{mp.eventTargetBody}</SelectItem>
                    <SelectItem value="whole">{mp.eventTargetWhole}</SelectItem>
                    <SelectItem value="text">{mp.eventTargetText}</SelectItem>
                    <SelectItem value="icon">{mp.eventTargetIcon}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-ev-interval">
                  {mp.eventIntervalLabel}
                </label>
                <Input
                  id="ek-ev-interval"
                  size="sm"
                  type="number"
                  min={0}
                  max={60000}
                  step={50}
                  tabularNums
                  disabled={!editable}
                  value={draft.intervalMs}
                  suffix="ms"
                  onChange={(event) => patchDraft({ intervalMs: event.target.value })}
                />
              </div>
            )}
          </div>

          {draft.effect === "sweep" ? (
            <div className="ek-motion-field">
              <span className="ek-motion-field-label">{mp.eventMaskLabel}</span>
              <div className="ek-motion-grid-2">
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={99}
                  tabularNums
                  disabled={!editable}
                  prefix="L"
                  value={draft.maskLeft}
                  onChange={(event) => patchDraft({ maskLeft: event.target.value })}
                />
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={99}
                  tabularNums
                  disabled={!editable}
                  prefix="R"
                  value={draft.maskRight}
                  onChange={(event) => patchDraft({ maskRight: event.target.value })}
                />
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={99}
                  tabularNums
                  disabled={!editable}
                  prefix="T"
                  value={draft.maskTop}
                  onChange={(event) => patchDraft({ maskTop: event.target.value })}
                />
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={99}
                  tabularNums
                  disabled={!editable}
                  prefix="B"
                  value={draft.maskBottom}
                  onChange={(event) => patchDraft({ maskBottom: event.target.value })}
                />
              </div>
            </div>
          ) : null}
          <Separator />
        </>
      ) : null}

      <div className="ek-motion-grid-2">
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-ev-retrigger">
            {mp.eventRetriggerLabel}
          </label>
          <Select
            value={encodeSelectValue(draft.retrigger)}
            disabled={!editable}
            onValueChange={(value) =>
              patchDraft({ retrigger: decodeSelectValue(value) as EventDraft["retrigger"] })
            }
          >
            <SelectTrigger
              id="ek-ev-retrigger"
              size="sm"
              data-testid="event-retrigger-select"
              aria-label={mp.eventRetriggerLabel}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EMPTY_SELECT_VALUE}>—</SelectItem>
              {RETRIGGER_POLICIES.map((policy) => (
                <SelectItem key={policy} value={policy}>
                  {retriggerLabelMap[policy]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-ev-limit">
            {mp.eventLimitLabel}
          </label>
          <Input
            id="ek-ev-limit"
            size="sm"
            type="number"
            min={1}
            max={8}
            step={1}
            tabularNums
            data-testid="event-limit-input"
            disabled={!editable}
            value={draft.limit}
            onChange={(event) => patchDraft({ limit: event.target.value })}
          />
        </div>
      </div>
    </>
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
      {savedRule ? (
        <>
          <section className="ek-motion-section" data-testid="event-core-section">
            <div className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor="ek-event-trigger">
                {mp.eventTriggerLabel}
              </label>
              <Select
                value={draft.event}
                disabled={!editable}
                onValueChange={(value) => patchDraft({ event: value as MotionEventRule["event"] })}
              >
                <SelectTrigger
                  id="ek-event-trigger"
                  size="sm"
                  name="eventTrigger"
                  data-testid="event-trigger-select"
                  aria-label={mp.eventTriggerLabel}
                >
                  <SelectValue>{eventLabels[draft.event]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>{mp.eventGroupInteraction}</SelectLabel>
                    {interactionEvents.map((ev) => (
                      <SelectItem key={ev} value={ev}>
                        {eventLabels[ev]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel>{mp.eventGroupScene}</SelectLabel>
                    {SCENE_EVENTS.map((ev) => (
                      <SelectItem key={ev} value={ev}>
                        {eventLabels[ev]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel>{mp.eventGroupLifecycle}</SelectLabel>
                    {LIFECYCLE_EVENTS.map((ev) => (
                      <SelectItem key={ev} value={ev}>
                        {eventLabels[ev]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel>{mp.eventGroupHost}</SelectLabel>
                    <SelectItem value="host">{eventLabels.host}</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            {draft.event === "host" ? (
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-event-name">
                  {mp.eventNameLabel}
                </label>
                <Input
                  id="ek-event-name"
                  size="sm"
                  name="eventName"
                  data-testid="event-name-input"
                  disabled={!editable}
                  invalid={!draft.name.trim()}
                  value={draft.name}
                  onChange={(event) => patchDraft({ name: event.target.value })}
                />
              </div>
            ) : null}

            {isSceneEvent ? (
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-event-effect">
                  {mp.eventEffectLabel}
                </label>
                <Select
                  value={draft.effect}
                  disabled={!editable}
                  onValueChange={(value) => patchDraft({ effect: value as EventDraft["effect"] })}
                >
                  <SelectTrigger
                    id="ek-event-effect"
                    size="sm"
                    data-testid="event-effect-select"
                    aria-label={mp.eventEffectLabel}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{mp.eventEffectNone}</SelectItem>
                    <SelectItem value="transition">{mp.eventEffectTransition}</SelectItem>
                    <SelectItem value="sweep">{mp.eventEffectSweep}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="ek-motion-field">
              <span className="ek-motion-field-label">{mp.eventColorLabel}</span>
              <ColorSwatchInput
                size="sm"
                value={draft.color}
                disabled={!editable}
                ariaLabel={mp.eventColorLabel}
                data-testid="event-color-input"
                onChange={(hex) => patchDraft({ color: hex })}
              />
            </div>

            {isSceneEvent && draft.effect === "transition" ? (
              <>
                <div className="ek-motion-row-toggle">
                  <span className="ek-motion-row-toggle-label">{mp.eventFadeLabel}</span>
                  <Switch
                    size="sm"
                    checked={draft.fade}
                    disabled={!editable}
                    aria-label={mp.eventFadeLabel}
                    onCheckedChange={(checked) => patchDraft({ fade: checked })}
                  />
                </div>
                <div className="ek-motion-grid-2">
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-ev-sx">
                      {mp.eventSlideXLabel}
                    </label>
                    <Input
                      id="ek-ev-sx"
                      size="sm"
                      type="number"
                      step={1}
                      tabularNums
                      disabled={!editable}
                      value={draft.slideX}
                      suffix="px"
                      onChange={(event) => patchDraft({ slideX: event.target.value })}
                    />
                  </div>
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-ev-sy">
                      {mp.eventSlideYLabel}
                    </label>
                    <Input
                      id="ek-ev-sy"
                      size="sm"
                      type="number"
                      step={1}
                      tabularNums
                      disabled={!editable}
                      value={draft.slideY}
                      suffix="px"
                      onChange={(event) => patchDraft({ slideY: event.target.value })}
                    />
                  </div>
                  <div className="ek-motion-field col-span-2">
                    <label className="ek-motion-field-label" htmlFor="ek-ev-scale">
                      {mp.eventScaleLabel}
                    </label>
                    <Input
                      id="ek-ev-scale"
                      size="sm"
                      type="number"
                      min={0}
                      max={10}
                      step={0.05}
                      tabularNums
                      disabled={!editable}
                      value={draft.scale}
                      onChange={(event) => patchDraft({ scale: event.target.value })}
                    />
                  </div>
                </div>
              </>
            ) : isSceneEvent && draft.effect === "sweep" ? (
              <>
                <div className="ek-motion-grid-2">
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-ev-angle">
                      {mp.eventAngleLabel}
                    </label>
                    <Input
                      id="ek-ev-angle"
                      size="sm"
                      type="number"
                      min={-360}
                      max={360}
                      step={1}
                      tabularNums
                      disabled={!editable}
                      value={draft.angle}
                      suffix="°"
                      onChange={(event) => patchDraft({ angle: event.target.value })}
                    />
                  </div>
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-ev-width">
                      {mp.eventWidthLabel}
                    </label>
                    <Input
                      id="ek-ev-width"
                      size="sm"
                      type="number"
                      min={1}
                      max={4096}
                      step={1}
                      tabularNums
                      disabled={!editable}
                      value={draft.width}
                      suffix="px"
                      onChange={(event) => patchDraft({ width: event.target.value })}
                    />
                  </div>
                </div>
                <div className="ek-motion-field">
                  <div className="ek-motion-field-label">
                    <span>{mp.eventIntensityLabel}</span>
                    <span className="tabular-nums">{draft.intensity}</span>
                  </div>
                  <Slider
                    value={[intensityNum]}
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={!editable}
                    ariaLabel={mp.eventIntensityLabel}
                    onValueChange={(vals) => {
                      if (vals.length) {
                        setDraft((prev) => ({ ...prev, intensity: String(vals[0]!) }));
                      }
                    }}
                    onValueCommit={(vals) => {
                      if (vals.length) patchDraft({ intensity: String(vals[0]!) });
                    }}
                  />
                </div>
              </>
            ) : null}

            <div className="ek-motion-grid-2">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label" htmlFor="ek-ev-dur">
                  {mp.eventDurationLabel}
                </label>
                <Input
                  id="ek-ev-dur"
                  size="sm"
                  type="number"
                  min={100}
                  max={60000}
                  step={50}
                  tabularNums
                  data-testid="event-duration-input"
                  disabled={!editable}
                  placeholder="600"
                  value={draft.durationMs}
                  suffix="ms"
                  onChange={(event) => patchDraft({ durationMs: event.target.value })}
                />
              </div>
              {!(isSceneEvent && draft.effect === "transition") ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label" htmlFor="ek-ev-count">
                    {mp.eventCountLabel}
                  </label>
                  <Input
                    id="ek-ev-count"
                    size="sm"
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    tabularNums
                    data-testid="event-count-input"
                    disabled={!editable}
                    placeholder="1"
                    value={draft.count}
                    onChange={(event) => patchDraft({ count: event.target.value })}
                  />
                </div>
              ) : null}
            </div>

            <HelperText>{mp.openMotionManagerHint}</HelperText>
          </section>

          {!isValid ? (
            <div className="ek-motion-inline-alert" role="alert">
              <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{mp.syncPendingNotice}</span>
            </div>
          ) : null}
        </>
      ) : null}
    </MotionRuleDetailLayout>
  );
}
