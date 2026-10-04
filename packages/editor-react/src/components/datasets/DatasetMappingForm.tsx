import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from "react";

import type {
  RuntimeDatasetDraft,
  RuntimeDatasetTextDraftField,
} from "../../hooks/useRuntimeDatasetDrafts";
import type { ReactEditorMessages } from "../../i18n/messages";

export type DatasetMappingFormProps = {
  draft: RuntimeDatasetDraft;
  editable: boolean;
  messages: ReactEditorMessages;
  onInput: (field: RuntimeDatasetTextDraftField, value: string) => void;
  onMappingModeChange: (value: string) => void;
  onFocus: (field: RuntimeDatasetTextDraftField) => void;
  onBlur: (field: RuntimeDatasetTextDraftField) => void;
  onKeyDown: (field: RuntimeDatasetTextDraftField, event: ReactKeyboardEvent<HTMLElement>) => void;
};

export function DatasetMappingForm({
  draft,
  editable,
  messages,
  onInput,
  onMappingModeChange,
  onFocus,
  onBlur,
  onKeyDown,
}: DatasetMappingFormProps) {
  const copy = messages.dataSources;

  function onFieldInput(
    field: RuntimeDatasetTextDraftField,
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    onInput(field, event.currentTarget.value);
  }

  function renderInput(field: "arrayPath" | "keyField" | "valueField", label: string) {
    return (
      <label className="ek-editor-react__field">
        <span className="ek-editor-react__field-label">{label}</span>
        <input
          className="ek-editor-react__input"
          type="text"
          disabled={!editable}
          value={draft[field]}
          onFocus={() => onFocus(field)}
          onChange={(event) => onFieldInput(field, event)}
          onBlur={() => onBlur(field)}
          onKeyDown={(event) => onKeyDown(field, event)}
        />
      </label>
    );
  }

  return (
    <section className="ek-editor-react__panel-card" aria-label={copy.mapping}>
      <div className="ek-editor-react__panel-title">{copy.mapping}</div>

      <div className="ek-editor-react__field-grid ek-editor-react__field-grid--3">
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.mode}</span>
          <select
            aria-label={copy.mode}
            className="ek-editor-react__select"
            disabled={!editable}
            value={draft.mappingMode}
            onChange={(event) => onMappingModeChange(event.currentTarget.value)}
          >
            <option value="v1">{copy.modeV1}</option>
            <option value="object">{copy.modeObject}</option>
            <option value="array">{copy.modeArray}</option>
          </select>
        </label>

        {draft.mappingMode === "object" ? (
          <label className="ek-editor-react__field ek-editor-react__field--span-2">
            <span className="ek-editor-react__field-label">{copy.objectPath}</span>
            <input
              className="ek-editor-react__input"
              type="text"
              disabled={!editable}
              value={draft.objectPath}
              onFocus={() => onFocus("objectPath")}
              onChange={(event) => onFieldInput("objectPath", event)}
              onBlur={() => onBlur("objectPath")}
              onKeyDown={(event) => onKeyDown("objectPath", event)}
            />
          </label>
        ) : null}

        {draft.mappingMode === "array" ? (
          <>
            {renderInput("arrayPath", copy.arrayPath)}
            {renderInput("keyField", copy.keyField)}
            {renderInput("valueField", copy.valueField)}
          </>
        ) : null}
      </div>
    </section>
  );
}
