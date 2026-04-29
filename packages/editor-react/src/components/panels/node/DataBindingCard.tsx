import type { DataBindingItem } from "@ek-aiot/2d-editor-core";

import type {
  BindingAlign,
  DataBindingDraft,
  DataBindingDraftField,
} from "../../../hooks/useDataBindingDrafts";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { formatNumberForInput } from "../../../utils/numberInput";
import { FieldLabel, PanelCard, RowField } from "../panelShared";

export type DataBindingCardProps = {
  binding: DataBindingItem;
  draft: DataBindingDraft | null;
  enabled: boolean;
  messages: ReactEditorMessages;
  onRemove: (bindingId: string) => void;
  onFocus: (bindingId: string, field: string) => void;
  onInput: (bindingId: string, field: DataBindingDraftField, raw: string) => void;
  onAlignChange: (bindingId: string, value: BindingAlign) => void;
  onVisibleChange: (bindingId: string, visible: boolean) => void;
  onBlur: (bindingId: string) => void;
  onKeyDown: (
    event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    bindingId: string,
  ) => void;
};

type TextFieldSpec = {
  field: DataBindingDraftField;
  label: string;
  type?: "text" | "number" | "color";
  min?: number;
  step?: number;
  fallback: string;
};

function TextField({
  binding,
  spec,
  enabled,
  onFocus,
  onInput,
  onBlur,
  onKeyDown,
}: {
  binding: DataBindingItem;
  spec: TextFieldSpec;
  enabled: boolean;
  onFocus: (bindingId: string, field: string) => void;
  onInput: (bindingId: string, field: DataBindingDraftField, raw: string) => void;
  onBlur: (bindingId: string) => void;
  onKeyDown: (
    event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    bindingId: string,
  ) => void;
}) {
  return (
    <label className="ek-editor-react__field">
      <FieldLabel>{spec.label}</FieldLabel>
      <input
        className={
          spec.type === "color"
            ? "ek-editor-react__input ek-editor-react__input--compact"
            : "ek-editor-react__input"
        }
        type={spec.type ?? "text"}
        min={spec.min}
        step={spec.step}
        disabled={!enabled}
        value={spec.fallback}
        onFocus={() => onFocus(binding.id, spec.field)}
        onChange={(event) => onInput(binding.id, spec.field, event.currentTarget.value)}
        onBlur={() => onBlur(binding.id)}
        onKeyDown={(event) => onKeyDown(event, binding.id)}
      />
    </label>
  );
}

export function DataBindingCard({
  binding,
  draft,
  enabled,
  messages,
  onRemove,
  onFocus,
  onInput,
  onAlignChange,
  onVisibleChange,
  onBlur,
  onKeyDown,
}: DataBindingCardProps) {
  const msg = messages.dataBindingCard;
  const title = binding.propertyName || binding.propertyId || msg.fallbackTitle;
  const specs: TextFieldSpec[] = [
    {
      field: "propertyId",
      label: msg.propertyId,
      fallback: draft?.propertyId ?? binding.propertyId,
    },
    {
      field: "propertyName",
      label: msg.propertyName,
      fallback: draft?.propertyName ?? binding.propertyName,
    },
    {
      field: "x",
      label: "X",
      type: "number",
      fallback: draft?.x ?? formatNumberForInput(binding.relativeVisual.x),
    },
    {
      field: "y",
      label: "Y",
      type: "number",
      fallback: draft?.y ?? formatNumberForInput(binding.relativeVisual.y),
    },
    {
      field: "fontSize",
      label: msg.fontSize,
      type: "number",
      min: 8,
      step: 1,
      fallback: draft?.fontSize ?? formatNumberForInput(binding.relativeVisual.fontSize),
    },
    {
      field: "fill",
      label: msg.color,
      type: "color",
      fallback: draft?.fill ?? binding.relativeVisual.fill,
    },
    {
      field: "fontFamily",
      label: msg.fontFamily,
      fallback: draft?.fontFamily ?? binding.relativeVisual.fontFamily,
    },
    { field: "unit", label: msg.unit, fallback: draft?.unit ?? binding.format.unit },
    {
      field: "precision",
      label: msg.precision,
      type: "number",
      min: 0,
      step: 1,
      fallback: draft?.precision ?? formatNumberForInput(binding.format.precision),
    },
    { field: "prefix", label: msg.prefix, fallback: draft?.prefix ?? binding.format.prefix ?? "" },
    { field: "suffix", label: msg.suffix, fallback: draft?.suffix ?? binding.format.suffix ?? "" },
  ];

  return (
    <PanelCard>
      <div className="ek-editor-react__split-row">
        <div className="ek-editor-react__truncate-title">{title}</div>
        <button
          type="button"
          className="ek-editor-react__button ek-editor-react__button--danger"
          disabled={!enabled}
          onClick={() => onRemove(binding.id)}
        >
          {msg.remove}
        </button>
      </div>

      <div className="ek-editor-react__field-grid ek-editor-react__field-grid--2">
        {specs.map((spec) => (
          <TextField
            key={spec.field}
            binding={binding}
            spec={spec}
            enabled={enabled}
            onFocus={onFocus}
            onInput={onInput}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        ))}
        <label className="ek-editor-react__field">
          <FieldLabel>{msg.align}</FieldLabel>
          <select
            className="ek-editor-react__select"
            disabled={!enabled}
            value={draft?.align ?? binding.relativeVisual.align}
            onFocus={() => onFocus(binding.id, "align")}
            onChange={(event) =>
              onAlignChange(binding.id, event.currentTarget.value as BindingAlign)
            }
            onBlur={() => onBlur(binding.id)}
            onKeyDown={(event) => onKeyDown(event, binding.id)}
          >
            <option value="left">{msg.alignLeft}</option>
            <option value="center">{msg.alignCenter}</option>
            <option value="right">{msg.alignRight}</option>
          </select>
        </label>
        <RowField>
          <FieldLabel>{msg.visible}</FieldLabel>
          <input
            type="checkbox"
            disabled={!enabled}
            checked={draft?.visible ?? binding.relativeVisual.visible}
            onFocus={() => onFocus(binding.id, "visible")}
            onChange={(event) => onVisibleChange(binding.id, event.currentTarget.checked)}
            onBlur={() => onBlur(binding.id)}
            onKeyDown={(event) => onKeyDown(event, binding.id)}
          />
        </RowField>
      </div>
    </PanelCard>
  );
}
