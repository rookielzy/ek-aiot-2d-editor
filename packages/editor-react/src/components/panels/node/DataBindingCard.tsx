import { Button } from "../../ui/button";
import type {
  DiscoveredDeviceRealtimeProperty,
  DataBindingItem,
  DeepReadonly,
} from "@ek-aiot/2d-editor-core";

import {
  useDataBindingDraft,
  type DataBindingDraftField,
} from "../../../hooks/useDataBindingDrafts";
import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, RowField } from "../panelShared";

type ReadonlyDataBinding = DeepReadonly<DataBindingItem>;

export type DataBindingCardProps = {
  nodeId: string;
  fields: readonly DiscoveredDeviceRealtimeProperty[];
  binding: ReadonlyDataBinding;
  enabled: boolean;
  messages: ReactEditorMessages;
  onRemove: (bindingId: string) => boolean;
};

type TextFieldSpec = {
  field: DataBindingDraftField;
  label: string;
  type?: "text" | "number" | "color";
  min?: number;
  step?: number;
};

type BindingDraftApi = ReturnType<typeof useDataBindingDraft>;

function TextField({
  spec,
  enabled,
  draft,
}: {
  spec: TextFieldSpec;
  enabled: boolean;
  draft: BindingDraftApi;
}) {
  const isColor = spec.type === "color";
  return (
    <label
      className={`ek-editor-react__field ${spec.field === "fontFamily" ? "ek-binding-field-wide" : ""}`}
    >
      <FieldLabel>{spec.label}</FieldLabel>
      <input
        className={
          isColor
            ? "ek-editor-react__input ek-editor-react__input--compact"
            : "ek-editor-react__input"
        }
        type={spec.type ?? "text"}
        min={spec.min}
        step={spec.step}
        disabled={!enabled}
        ref={isColor ? draft.fillColorInputRef : undefined}
        value={draft.draft[spec.field]}
        onFocus={isColor ? undefined : () => draft.onFocus(spec.field)}
        onChange={
          isColor ? () => {} : (event) => draft.onInput(spec.field, event.currentTarget.value)
        }
        onBlur={isColor ? undefined : () => draft.onBlur(spec.field)}
        onKeyDown={isColor ? undefined : (event) => draft.onKeyDown(spec.field, event)}
      />
    </label>
  );
}

export function DataBindingCard({
  nodeId,
  fields,
  binding,
  enabled,
  messages,
  onRemove,
}: DataBindingCardProps) {
  const controller = useEditorController();
  const draft = useDataBindingDraft({
    nodeId,
    binding,
    enabled,
    patchBinding: (nextBinding) =>
      controller.actions.patchNodeDataBinding({ nodeId, binding: nextBinding }),
    resolveFreshBinding: () =>
      controller
        .getSnapshot()
        .document.nodes.find((node) => node.id === nodeId)
        ?.businessData.dataBindings.find((item) => item.id === binding.id) ?? null,
  });
  const msg = messages.dataBindingCard;
  const title = binding.propertyName || binding.propertyId || msg.fallbackTitle;
  const specs: TextFieldSpec[] = [
    { field: "propertyName", label: msg.propertyName },
    { field: "x", label: "X", type: "number" },
    { field: "y", label: "Y", type: "number" },
    { field: "fontSize", label: msg.fontSize, type: "number", min: 8, step: 1 },
    { field: "fill", label: msg.color, type: "color" },
    { field: "fontFamily", label: msg.fontFamily },
    { field: "unit", label: msg.unit },
    { field: "precision", label: msg.precision, type: "number", min: 0, step: 1 },
    { field: "prefix", label: msg.prefix },
    { field: "suffix", label: msg.suffix },
  ];

  return (
    <section className="ek-binding-card ek-editor-react__panel-card" aria-label={title}>
      <div className="ek-binding-heading">
        <div className="ek-editor-react__truncate-title">{title}</div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!enabled}
          onClick={() => onRemove(binding.id)}
        >
          {msg.remove}
        </Button>
      </div>

      <label className="ek-editor-react__field">
        <FieldLabel>{messages.dataBindings.selectProperty}</FieldLabel>
        <select
          className="ek-editor-react__select"
          aria-label={messages.dataBindings.selectProperty}
          disabled={!enabled || !fields.length}
          value={binding.propertyId}
          onChange={(event) => draft.onPropertyChange(event.currentTarget.value)}
        >
          {!fields.some((field) => field.key === binding.propertyId) ? (
            <option value={binding.propertyId} disabled>
              {binding.propertyId || messages.dataBindings.selectProperty}
            </option>
          ) : null}
          {fields.map((field) => (
            <option key={field.key} value={field.key}>
              {field.source === "runningStatus"
                ? messages.dataSources.runningStatusLabel
                : field.label}
            </option>
          ))}
        </select>
      </label>
      <div className="ek-binding-fields">
        {specs.map((spec) => (
          <TextField key={spec.field} spec={spec} enabled={enabled} draft={draft} />
        ))}
        <label className="ek-editor-react__field">
          <FieldLabel>{msg.align}</FieldLabel>
          <select
            aria-label={msg.align}
            className="ek-editor-react__select"
            disabled={!enabled}
            value={draft.draft.align}
            onChange={(event) => draft.onAlignChange(event.currentTarget.value)}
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
            checked={draft.draft.visible}
            onChange={(event) => draft.onVisibleChange(event.currentTarget.checked)}
          />
        </RowField>
      </div>
    </section>
  );
}
