import { useState } from "react";
import { AlertCircle } from "lucide-react";
import type { ConditionRow } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../i18n/messages";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { DataFieldPicker } from "./panels/node/DataFieldPicker";
import { decodeSelectValue, encodeSelectValue } from "./panels/motion/motionUiHelpers";

export interface ConditionFieldsProps {
  row: ConditionRow;
  refresh: () => void;
  messages: ReactEditorMessages;
  editable?: boolean;
  nested?: boolean;
}

export function ConditionFields({
  row,
  refresh,
  messages,
  editable = true,
  nested = false,
}: ConditionFieldsProps) {
  return (
    <article
      className={nested ? "ek-condition-node ek-condition-node--nested" : "ek-condition-node"}
      data-condition-path={row.path}
    >
      <header className="ek-condition-node-head">
        <div className="ek-condition-node-title">
          <span className="break-words">{row.title}</span>
          {row.result ? (
            <output
              className="ek-condition-node-output"
              name={`result-${row.path}`}
              data-testid={`condition-result-${row.path}`}
            >
              {row.result}
            </output>
          ) : null}
        </div>
        {row.actions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {row.actions.map((action) => (
              <Button
                key={action.name}
                type="button"
                size="sm"
                variant="outline"
                name={action.name}
                data-testid={`condition-action-${action.name}`}
                disabled={!editable}
                onClick={action.run}
              >
                {action.label}
              </Button>
            ))}
          </div>
        ) : null}
      </header>

      {row.error ? (
        <div className="ek-motion-inline-alert" role="alert">
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="break-words">{row.error}</span>
        </div>
      ) : null}

      {row.select ? (
        <DataFieldPicker
          editable={editable}
          motionSlot={row.numeric ? "parameter" : "style"}
          binding={row.binding}
          messages={messages}
          onChange={row.select}
          onSample={refresh}
        />
      ) : null}

      {row.controls.length > 0 ? (
        <div className="ek-motion-grid-2">
          {row.controls.map((ctrl) => (
            <div key={ctrl.name} className="ek-motion-field">
              <label className="ek-motion-field-label" htmlFor={`ek-cond-${ctrl.name}`}>
                <span className="truncate" title={ctrl.label}>
                  {ctrl.label}
                </span>
              </label>
              {ctrl.options ? (
                <Select
                  value={encodeSelectValue(ctrl.value)}
                  disabled={!editable}
                  onValueChange={(value) => ctrl.change(decodeSelectValue(value))}
                >
                  <SelectTrigger
                    id={`ek-cond-${ctrl.name}`}
                    size="sm"
                    name={ctrl.name}
                    data-testid={`condition-select-${ctrl.name}`}
                    aria-label={ctrl.label}
                  >
                    <SelectValue>
                      {ctrl.options.find((o) => o.key === ctrl.value)?.label ?? ""}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ctrl.options.map((option) => (
                      <SelectItem
                        key={encodeSelectValue(option.key)}
                        value={encodeSelectValue(option.key)}
                      >
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id={`ek-cond-${ctrl.name}`}
                  size="sm"
                  tabularNums
                  disabled={!editable}
                  name={ctrl.name}
                  data-testid={`condition-input-${ctrl.name}`}
                  aria-label={ctrl.label}
                  value={ctrl.value}
                  onChange={(event) => ctrl.change(event.target.value)}
                />
              )}
            </div>
          ))}
        </div>
      ) : null}

      {row.children?.length ? (
        <div className="flex flex-col gap-2">
          {row.children.map((child) => (
            <ConditionFields
              key={child.path}
              row={child}
              refresh={refresh}
              messages={messages}
              editable={editable}
              nested
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}

export function useConditionSampleRefresh() {
  const [tick, setTick] = useState(0);
  return {
    tick,
    refresh: () => setTick((value) => value + 1),
  };
}
