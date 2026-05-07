import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from "react";

import type {
  RuntimeDatasetDraft,
  RuntimeDatasetDraftField,
} from "../../hooks/useRuntimeDatasetDrafts";
import type { ReactEditorMessages } from "../../i18n/messages";

export type DatasetMappingFormProps = {
  draft: RuntimeDatasetDraft;
  editable: boolean;
  messages: ReactEditorMessages;
  onSetField: (field: RuntimeDatasetDraftField, value: string | boolean) => void;
  onFocus: (field: string) => void;
  onBlur: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
};

export function DatasetMappingForm({
  draft,
  editable,
  messages,
  onSetField,
  onFocus,
  onBlur,
  onKeyDown,
}: DatasetMappingFormProps) {
  const copy = messages.dataSources;

  function onInput(field: RuntimeDatasetDraftField, event: ChangeEvent<HTMLInputElement>): void {
    onSetField(field, event.currentTarget.value);
  }

  return (
    <section className="ek-editor-react__panel-card">
      <div className="ek-editor-react__panel-title">{copy.mapping}</div>

      <div className="ek-editor-react__field-grid ek-editor-react__field-grid--3">
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.mode}</span>
          <select
            className="ek-editor-react__select"
            disabled={!editable}
            value={draft.mappingMode}
            onFocus={() => onFocus("mappingMode")}
            onChange={(event) => onSetField("mappingMode", event.currentTarget.value)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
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
              onChange={(event) => onInput("objectPath", event)}
              onBlur={onBlur}
              onKeyDown={onKeyDown}
            />
          </label>
        ) : null}

        {draft.mappingMode === "array" ? (
          <>
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{copy.arrayPath}</span>
              <input
                className="ek-editor-react__input"
                type="text"
                disabled={!editable}
                value={draft.arrayPath}
                onFocus={() => onFocus("arrayPath")}
                onChange={(event) => onInput("arrayPath", event)}
                onBlur={onBlur}
                onKeyDown={onKeyDown}
              />
            </label>
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{copy.keyField}</span>
              <input
                className="ek-editor-react__input"
                type="text"
                disabled={!editable}
                value={draft.keyField}
                onFocus={() => onFocus("keyField")}
                onChange={(event) => onInput("keyField", event)}
                onBlur={onBlur}
                onKeyDown={onKeyDown}
              />
            </label>
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{copy.valueField}</span>
              <input
                className="ek-editor-react__input"
                type="text"
                disabled={!editable}
                value={draft.valueField}
                onFocus={() => onFocus("valueField")}
                onChange={(event) => onInput("valueField", event)}
                onBlur={onBlur}
                onKeyDown={onKeyDown}
              />
            </label>
          </>
        ) : null}
      </div>
    </section>
  );
}
