import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  effectKey,
  motionEffects,
  observeMotionEffects,
  resolveEffect,
  type CustomEffect,
  type DeepReadonly,
  type MotionEffect,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../../i18n/messages";
import { Input } from "../../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../ui/select";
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

interface FieldDraftEntry {
  bound: boolean;
  value: string;
}

function buildFieldDrafts(
  def: MotionEffect | undefined,
  rule: DeepReadonly<CustomEffect> | undefined,
): Record<string, FieldDraftEntry> {
  const next: Record<string, FieldDraftEntry> = {};
  if (!def) return next;
  const matched = rule && effectKey(rule) === effectKey(def) ? rule : undefined;
  for (const field of def.fields) {
    const prior = matched?.params[field.key];
    const isBound = Boolean(field.bindable && prior && typeof prior === "object");
    next[field.key] = {
      bound: isBound,
      value: isBound
        ? typeof prior === "object"
          ? prior.propertyId
          : ""
        : String(typeof prior === "number" ? prior : field.initial),
    };
  }
  return next;
}

function sliderStep(field: MotionEffect["fields"][number]): number {
  const span = field.max - field.min;
  if (span <= 2) return 0.05;
  if (span <= 20) return 0.5;
  return 1;
}

export interface CustomEffectRuleEditorProps {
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

export function CustomEffectRuleEditor({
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
}: CustomEffectRuleEditorProps) {
  const controller = useEditorController();
  const labels = messages.sidebar.rotationFeedback;
  const mp = messages.motionPanel;

  const [registeredEffects, setRegisteredEffects] = useState<readonly MotionEffect[]>(() =>
    motionEffects(),
  );

  useEffect(() => {
    setRegisteredEffects(motionEffects());
    return observeMotionEffects(() => {
      setRegisteredEffects(motionEffects());
    });
  }, []);

  const saved = node.motion?.custom;
  const availableEffects = useMemo(
    () => registeredEffects.filter((effect) => effect.targets.includes(node.type)),
    [registeredEffects, node.type],
  );

  const initialKey = saved ? effectKey(saved) : "";
  const [selectedKey, setSelectedKey] = useState(initialKey);
  const selectedDef = useMemo(
    () => availableEffects.find((effect) => effectKey(effect) === selectedKey),
    [availableEffects, selectedKey],
  );
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, FieldDraftEntry>>(() =>
    buildFieldDrafts(
      availableEffects.find((effect) => effectKey(effect) === initialKey),
      saved,
    ),
  );
  const savedKey = JSON.stringify(saved ?? null);
  const lastCommittedKeyRef = useRef(savedKey);
  const selectedDefKey = selectedDef ? effectKey(selectedDef) : "";
  const hydratedDefKeyRef = useRef(selectedDefKey);

  useEffect(() => {
    if (savedKey === lastCommittedKeyRef.current) {
      if (selectedDef && selectedDefKey !== hydratedDefKeyRef.current) {
        hydratedDefKeyRef.current = selectedDefKey;
        setFieldDrafts(buildFieldDrafts(selectedDef, saved));
      }
      return;
    }
    lastCommittedKeyRef.current = savedKey;
    const nextKey = saved ? effectKey(saved) : "";
    setSelectedKey(nextKey);
    const nextDef = availableEffects.find((effect) => effectKey(effect) === nextKey);
    hydratedDefKeyRef.current = nextDef ? effectKey(nextDef) : "";
    setFieldDrafts(buildFieldDrafts(nextDef, saved));
  }, [savedKey, saved, availableEffects, selectedDef, selectedDefKey]);

  const savedStatusError = useMemo(() => {
    if (!saved || effectKey(saved) !== selectedKey) return null;
    const resolved = resolveEffect(saved, node.type, () => undefined);
    if (typeof resolved === "string" && resolved !== "waitingEffect") {
      return `${labels[resolved]} · ${selectedKey}`;
    }
    return null;
  }, [saved, selectedKey, node.type, labels]);

  function isFieldInvalid(field: MotionEffect["fields"][number]): boolean {
    const entry = fieldDrafts[field.key];
    if (!entry) return true;
    if (entry.bound) {
      return !entry.value.trim() || entry.value.includes("\0");
    }
    const n = Number(entry.value);
    return !entry.value.trim() || !Number.isFinite(n) || n < field.min || n > field.max;
  }

  function commitIfValid(def: MotionEffect, drafts: Record<string, FieldDraftEntry>): void {
    if (!editable) return;
    const params: CustomEffect["params"] = {};
    for (const field of def.fields) {
      const entry = drafts[field.key];
      if (!entry) return;
      if (entry.bound) {
        const prop = entry.value.trim();
        if (!prop || prop.includes("\0")) return;
        params[field.key] = { propertyId: prop };
      } else {
        const n = Number(entry.value);
        if (!entry.value.trim() || !Number.isFinite(n) || n < field.min || n > field.max) return;
        params[field.key] = n;
      }
    }
    const nextRule: CustomEffect = { id: def.id, version: def.version, params };
    const key = JSON.stringify(nextRule);
    if (key === lastCommittedKeyRef.current) return;
    lastCommittedKeyRef.current = key;
    controller.actions.setCustomEffect(node.id, nextRule);
  }

  function handleSelectExtension(raw: string): void {
    if (!editable) return;
    const nextKey = decodeSelectValue(raw);
    if (!nextKey) {
      setSelectedKey("");
      setFieldDrafts({});
      return;
    }
    setSelectedKey(nextKey);
    const def = availableEffects.find((effect) => effectKey(effect) === nextKey);
    const nextDrafts = buildFieldDrafts(def, saved);
    setFieldDrafts(nextDrafts);
    if (def) commitIfValid(def, nextDrafts);
  }

  function toggleFieldBind(field: MotionEffect["fields"][number], bound: boolean): void {
    if (!editable || !selectedDef) return;
    const current = fieldDrafts[field.key];
    const prior = saved && effectKey(saved) === selectedKey ? saved.params[field.key] : undefined;
    const nextValue = bound
      ? typeof prior === "object"
        ? prior.propertyId
        : ""
      : String(typeof prior === "number" ? prior : field.initial);
    const nextDrafts: Record<string, FieldDraftEntry> = {
      ...fieldDrafts,
      [field.key]: { bound, value: current && current.bound === bound ? current.value : nextValue },
    };
    setFieldDrafts(nextDrafts);
    commitIfValid(selectedDef, nextDrafts);
  }

  function updateFieldValueDraftOnly(field: MotionEffect["fields"][number], value: string): void {
    if (!editable || !selectedDef) return;
    const current = fieldDrafts[field.key] ?? { bound: false, value: "" };
    setFieldDrafts({
      ...fieldDrafts,
      [field.key]: { ...current, value },
    });
  }

  function updateFieldValue(field: MotionEffect["fields"][number], value: string): void {
    if (!editable || !selectedDef) return;
    const current = fieldDrafts[field.key] ?? { bound: false, value: "" };
    const nextDrafts: Record<string, FieldDraftEntry> = {
      ...fieldDrafts,
      [field.key]: { ...current, value },
    };
    setFieldDrafts(nextDrafts);
    commitIfValid(selectedDef, nextDrafts);
  }

  function sliderNumeric(field: MotionEffect["fields"][number]): number {
    const raw = Number(fieldDrafts[field.key]?.value);
    if (!Number.isFinite(raw)) return field.initial;
    return Math.min(field.max, Math.max(field.min, raw));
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
      <section className="ek-motion-section" data-testid="custom-effect-core-section">
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor="ek-custom-ext">
            {labels.customEffect}
          </label>
          <Select
            value={encodeSelectValue(selectedKey)}
            disabled={!editable}
            onValueChange={handleSelectExtension}
          >
            <SelectTrigger
              id="ek-custom-ext"
              size="sm"
              name="customEffect"
              data-testid="custom-effect-select"
              aria-label={labels.customEffect}
            >
              <SelectValue placeholder={mp.customNoneOption}>
                {selectedDef
                  ? `${selectedDef.label} · ${effectKey(selectedDef)}`
                  : selectedKey || mp.customNoneOption}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EMPTY_SELECT_VALUE}>{mp.customNoneOption}</SelectItem>
              {availableEffects.map((choice) => (
                <SelectItem key={effectKey(choice)} value={effectKey(choice)}>
                  {choice.label} · {effectKey(choice)}
                </SelectItem>
              ))}
              {selectedKey && !selectedDef ? (
                <SelectItem value={selectedKey}>{selectedKey}</SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </div>

        {savedStatusError ? (
          <div className="ek-motion-inline-alert" role="status" data-testid="custom-effect-status">
            <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="break-words">{savedStatusError}</span>
          </div>
        ) : null}

        {!availableEffects.length && !savedStatusError ? (
          <HelperText>{mp.customNoExtensionsHint}</HelperText>
        ) : null}

        {selectedDef
          ? selectedDef.fields.map((field) => {
              const entry = fieldDrafts[field.key];
              const isBound = Boolean(entry?.bound);
              return (
                <div
                  key={field.key}
                  className="flex flex-col gap-1.5 rounded-md border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-2"
                  data-testid={`custom-field-${field.key}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className="ek-motion-field-label"
                      htmlFor={`ek-custom-param-${field.key}`}
                    >
                      <span>{field.label}</span>
                      <span className="text-[10px] font-normal text-[var(--ek-text-muted)] tabular-nums">
                        ({field.min} – {field.max})
                      </span>
                    </label>
                    {field.bindable ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[var(--ek-text-muted)]">
                          {isBound ? mp.customBindField : mp.customStaticValue}
                        </span>
                        <Switch
                          size="sm"
                          checked={isBound}
                          disabled={!editable}
                          name={`bind-${field.key}`}
                          data-testid={`custom-bind-${field.key}`}
                          aria-label={`${labels.bindEffect} · ${field.label}`}
                          onCheckedChange={(checked) => toggleFieldBind(field, checked)}
                        />
                      </div>
                    ) : null}
                  </div>

                  {isBound ? (
                    <Input
                      id={`ek-custom-param-${field.key}`}
                      size="sm"
                      type="text"
                      name={`custom-${field.key}`}
                      data-testid={`custom-input-${field.key}`}
                      disabled={!editable}
                      invalid={isFieldInvalid(field)}
                      placeholder={labels.parameterField}
                      value={entry?.value ?? ""}
                      onChange={(event) => updateFieldValue(field, event.target.value)}
                    />
                  ) : (
                    <div className="ek-motion-slider-row">
                      <Slider
                        value={[sliderNumeric(field)]}
                        min={field.min}
                        max={field.max}
                        step={sliderStep(field)}
                        disabled={!editable}
                        ariaLabel={field.label}
                        data-testid={`custom-slider-${field.key}`}
                        onValueChange={(vals) => {
                          if (vals.length) updateFieldValueDraftOnly(field, String(vals[0]!));
                        }}
                        onValueCommit={(vals) => {
                          if (vals.length) updateFieldValue(field, String(vals[0]!));
                        }}
                      />
                      <Input
                        id={`ek-custom-param-${field.key}`}
                        size="sm"
                        type="number"
                        step="any"
                        tabularNums
                        className="w-20"
                        min={field.min}
                        max={field.max}
                        name={`custom-${field.key}`}
                        data-testid={`custom-input-${field.key}`}
                        disabled={!editable}
                        invalid={isFieldInvalid(field)}
                        value={entry?.value ?? ""}
                        onChange={(event) => updateFieldValue(field, event.target.value)}
                      />
                    </div>
                  )}
                </div>
              );
            })
          : null}
      </section>
    </MotionRuleDetailLayout>
  );
}
