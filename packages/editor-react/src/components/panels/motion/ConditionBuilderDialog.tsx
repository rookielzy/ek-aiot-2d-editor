import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  compileConditions,
  conditionForm,
  triggerForm,
  validTrigger,
  type ConditionDraft,
  type TemporalTrigger,
} from "@ek-aiot/2d-editor-core";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { ConditionFields } from "../../ConditionFields";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import { Input } from "../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { Separator } from "../../ui/separator";

export interface ConditionBuilderDialogProps {
  open: boolean;
  editable: boolean;
  conditions: ConditionDraft;
  trigger?: TemporalTrigger;
  messages: ReactEditorMessages;
  onOpenChange: (open: boolean) => void;
  onConditionsChange: (draft: ConditionDraft) => void;
  onTriggerChange: (trigger: TemporalTrigger) => void;
}

export function ConditionBuilderDialog({
  open,
  editable,
  conditions,
  trigger,
  messages,
  onOpenChange,
  onConditionsChange,
  onTriggerChange,
}: ConditionBuilderDialogProps) {
  const { service } = useDataSourcesContext();
  const mp = messages.motionPanel;
  const labels = messages.sidebar.rotationFeedback;
  const [sampleTick, setSampleTick] = useState(0);
  const handleSampleRefresh = useCallback(() => {
    setSampleTick((value) => value + 1);
  }, []);

  const rootRow = useMemo(() => {
    void sampleTick;
    return conditionForm(
      conditions,
      labels.conditionLocale,
      service ?? undefined,
      onConditionsChange,
    );
  }, [sampleTick, conditions, labels.conditionLocale, service, onConditionsChange]);

  const triggerState = useMemo(
    () => triggerForm(conditions, trigger, labels.conditionLocale, onTriggerChange),
    [conditions, trigger, labels.conditionLocale, onTriggerChange],
  );

  const triggerModeLabel =
    triggerState?.options.find((o) => o.value === triggerState.mode)?.label ?? "";

  const compiled = useMemo(() => compileConditions(conditions), [conditions]);
  const triggerValid = useMemo(() => {
    if (!compiled) return false;
    if (!trigger) return true;
    return validTrigger(trigger, compiled);
  }, [compiled, trigger]);
  const allValid = Boolean(compiled && triggerValid);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="ek-motion-wide-dialog"
        data-testid="condition-builder-dialog"
        closeLabel={mp.closeDialog}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{mp.conditionDialogTitle}</span>
            <Badge variant={allValid ? "live" : "pending"} data-testid="condition-dialog-validity">
              {rootRow.result}
            </Badge>
          </DialogTitle>
          <DialogDescription>{mp.conditionDialogDesc}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
          <ConditionFields
            row={rootRow}
            refresh={handleSampleRefresh}
            messages={messages}
            editable={editable}
          />

          {triggerState ? (
            <>
              <Separator />
              <section className="ek-motion-section" data-testid="condition-trigger-section">
                <div className="ek-motion-section-title">{triggerState.title}</div>
                <div className="ek-motion-grid-2">
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label" htmlFor="ek-trigger-mode">
                      {triggerState.title}
                    </label>
                    <Select
                      value={triggerState.mode}
                      disabled={!editable}
                      onValueChange={(value) => triggerState.select(value)}
                    >
                      <SelectTrigger
                        id="ek-trigger-mode"
                        size="sm"
                        name="triggerMode"
                        data-testid="trigger-mode-select"
                        aria-label={triggerState.title}
                      >
                        <SelectValue>{triggerModeLabel}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {triggerState.options.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {triggerState.inputs.map((field) => (
                    <div key={field.key} className="ek-motion-field">
                      <label className="ek-motion-field-label" htmlFor={`ek-trigger-${field.key}`}>
                        {field.label}
                      </label>
                      <Input
                        id={`ek-trigger-${field.key}`}
                        size="sm"
                        type="number"
                        step="any"
                        tabularNums
                        disabled={!editable}
                        invalid={!triggerValid && field.value !== ""}
                        name={field.key}
                        data-testid={`trigger-input-${field.key}`}
                        aria-label={field.label}
                        value={String(field.value)}
                        onChange={(event) => field.input(event.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </section>
            </>
          ) : null}
        </div>

        <DialogFooter className="justify-between">
          <div
            className={`flex items-center gap-1.5 text-[11px] ${
              allValid ? "text-[var(--ek-text-muted)]" : "text-[var(--ek-warning)]"
            }`}
            role="status"
            data-testid="condition-sync-status"
          >
            {allValid ? (
              <CheckCircle2 size={13} className="shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
            )}
            <span>{allValid ? mp.syncActiveNotice : mp.syncPendingNotice}</span>
          </div>
          <Button
            type="button"
            size="sm"
            data-testid="condition-dialog-close"
            onClick={() => onOpenChange(false)}
          >
            {mp.closeDialog}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
