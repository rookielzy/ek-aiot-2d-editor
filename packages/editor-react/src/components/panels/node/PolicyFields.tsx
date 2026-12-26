import type { PolicyRow, ROTATION_FEEDBACK_LABELS } from "@ek-aiot/2d-editor-core";

import { Input } from "../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { decodeSelectValue, encodeSelectValue } from "../motion/motionUiHelpers";

export interface PolicyFieldsProps {
  rows: PolicyRow[];
  prefix?: string;
  editable?: boolean;
  labels: typeof ROTATION_FEEDBACK_LABELS.zh;
  onChange: (row: PolicyRow, choice: string, text?: string) => void;
}

function isSubstituteInvalid(row: PolicyRow): boolean {
  if (row.choice !== "substitute") return false;
  if (row.slot === "parameter") {
    return !row.text.trim() || !Number.isFinite(Number(row.text));
  }
  if (row.initial === "true" || row.initial === "false") {
    return row.text !== "true" && row.text !== "false";
  }
  if (row.initial !== "" && Number.isFinite(Number(row.initial))) {
    return !row.text.trim() || !Number.isFinite(Number(row.text));
  }
  return false;
}

export function PolicyFields({
  rows,
  prefix,
  editable = true,
  labels,
  onChange,
}: PolicyFieldsProps) {
  if (!rows.length) return null;

  function fieldName(row: PolicyRow): string {
    return prefix ? `${prefix}-${row.reason}` : row.name;
  }

  return (
    <section className="flex min-w-0 flex-col gap-2" data-testid="policy-fields">
      <div className="ek-motion-section-title">{labels.fallback}</div>
      <div className="ek-policy-grid">
        {rows.map((row) => {
          const name = fieldName(row);
          const selectedLabel = row.choices.find(([k]) => k === row.choice)?.[1] ?? "";
          return (
            <div key={name} className="ek-motion-field" data-testid={`policy-row-${name}`}>
              <label className="ek-motion-field-label" htmlFor={`ek-policy-${name}`}>
                <span className="truncate" title={row.label}>
                  {row.label}
                </span>
              </label>
              <Select
                value={encodeSelectValue(row.choice)}
                disabled={!editable}
                onValueChange={(value) => onChange(row, decodeSelectValue(value))}
              >
                <SelectTrigger
                  id={`ek-policy-${name}`}
                  size="sm"
                  name={name}
                  data-focus-field={name}
                  data-testid={`policy-select-${name}`}
                  aria-label={row.label}
                >
                  <SelectValue>{selectedLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {row.choices.map(([key, label]) => (
                    <SelectItem key={encodeSelectValue(key)} value={encodeSelectValue(key)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {row.choice === "substitute" ? (
                <Input
                  size="sm"
                  tabularNums
                  disabled={!editable}
                  invalid={isSubstituteInvalid(row)}
                  aria-label={`${row.label} · ${labels.substitute}`}
                  name={`${name}-value`}
                  data-testid={`policy-value-${name}`}
                  value={row.text}
                  onChange={(event) => onChange(row, row.choice, event.target.value)}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
