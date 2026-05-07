import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from "react";

import type {
  RuntimeDatasetDraft,
  RuntimeDatasetDraftEntryField,
  RuntimeDatasetDraftField,
  RuntimeDatasetEntryTarget,
} from "../../hooks/useRuntimeDatasetDrafts";
import type { ReactEditorMessages } from "../../i18n/messages";

export type DatasetRequestFormProps = {
  draft: RuntimeDatasetDraft;
  editable: boolean;
  messages: ReactEditorMessages;
  onSetField: (field: RuntimeDatasetDraftField, value: string | boolean) => void;
  onSetEntryField: (params: {
    target: RuntimeDatasetEntryTarget;
    entryId: string;
    field: RuntimeDatasetDraftEntryField;
    value: string | boolean;
  }) => void;
  onAddEntry: (target: RuntimeDatasetEntryTarget) => void;
  onRemoveEntry: (target: RuntimeDatasetEntryTarget, entryId: string) => void;
  onFocus: (field: string) => void;
  onBlur: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
};

function entryTargetTitle(
  messages: ReactEditorMessages["dataSources"],
  target: RuntimeDatasetEntryTarget,
): string {
  return target === "query" ? messages.query : messages.headers;
}

function addEntryLabel(
  messages: ReactEditorMessages["dataSources"],
  target: RuntimeDatasetEntryTarget,
): string {
  return target === "query" ? messages.addQuery : messages.addHeader;
}

export function DatasetRequestForm({
  draft,
  editable,
  messages,
  onSetField,
  onSetEntryField,
  onAddEntry,
  onRemoveEntry,
  onFocus,
  onBlur,
  onKeyDown,
}: DatasetRequestFormProps) {
  const copy = messages.dataSources;

  function onFieldInput(
    field: RuntimeDatasetDraftField,
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ): void {
    onSetField(field, event.currentTarget.value);
  }

  function onFieldSelect(
    field: RuntimeDatasetDraftField,
    event: ChangeEvent<HTMLSelectElement>,
  ): void {
    onSetField(field, event.currentTarget.value);
  }

  function onEntryInput(
    target: RuntimeDatasetEntryTarget,
    entryId: string,
    field: RuntimeDatasetDraftEntryField,
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    onSetEntryField({
      target,
      entryId,
      field,
      value: event.currentTarget.value,
    });
  }

  function onEntryEnabled(
    target: RuntimeDatasetEntryTarget,
    entryId: string,
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    onSetEntryField({
      target,
      entryId,
      field: "enabled",
      value: event.currentTarget.checked,
    });
  }

  function renderEntries(target: RuntimeDatasetEntryTarget) {
    const entries = draft[target];
    return (
      <div>
        <div className="ek-editor-react__dataset-section-bar">
          <div className="ek-editor-react__field-label">{entryTargetTitle(copy, target)}</div>
          <button
            type="button"
            className="ek-editor-react__button ek-editor-react__button--compact"
            disabled={!editable}
            onClick={() => onAddEntry(target)}
          >
            {addEntryLabel(copy, target)}
          </button>
        </div>
        <div className="ek-editor-react__dataset-entry-stack">
          {entries.map((entry) => (
            <div key={entry.id} className="ek-editor-react__dataset-entry-row">
              <input
                type="checkbox"
                disabled={!editable}
                checked={entry.enabled}
                onChange={(event) => onEntryEnabled(target, entry.id, event)}
                onBlur={onBlur}
              />
              <input
                className="ek-editor-react__input ek-editor-react__input--compact-inline"
                type="text"
                disabled={!editable}
                placeholder={copy.key}
                value={entry.key}
                onFocus={() => onFocus(`${target}:${entry.id}:key`)}
                onChange={(event) => onEntryInput(target, entry.id, "key", event)}
                onBlur={onBlur}
                onKeyDown={onKeyDown}
              />
              <input
                className="ek-editor-react__input ek-editor-react__input--compact-inline"
                type="text"
                disabled={!editable}
                placeholder={copy.value}
                value={entry.value}
                onFocus={() => onFocus(`${target}:${entry.id}:value`)}
                onChange={(event) => onEntryInput(target, entry.id, "value", event)}
                onBlur={onBlur}
                onKeyDown={onKeyDown}
              />
              <button
                type="button"
                className="ek-editor-react__button ek-editor-react__button--danger ek-editor-react__button--compact"
                disabled={!editable}
                onClick={() => onRemoveEntry(target, entry.id)}
              >
                {copy.removeEntry}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="ek-editor-react__panel-card">
      <div className="ek-editor-react__dataset-section-bar">
        <div className="ek-editor-react__panel-title">{copy.request}</div>
        <label className="ek-editor-react__dataset-check-label">
          <input
            type="checkbox"
            disabled={!editable}
            checked={draft.includeRequiredKeys}
            onChange={(event) => onSetField("includeRequiredKeys", event.currentTarget.checked)}
            onBlur={onBlur}
          />
          {copy.includeRequiredKeys}
        </label>
      </div>

      <div className="ek-editor-react__dataset-request-grid">
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.method}</span>
          <select
            className="ek-editor-react__select"
            disabled={!editable}
            value={draft.method}
            onFocus={() => onFocus("method")}
            onChange={(event) => onFieldSelect("method", event)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
          </select>
        </label>
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.url}</span>
          <input
            className="ek-editor-react__input"
            type="text"
            disabled={!editable}
            value={draft.url}
            onFocus={() => onFocus("url")}
            onChange={(event) => onFieldInput("url", event)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        </label>
      </div>

      <div className="ek-editor-react__field-grid ek-editor-react__field-grid--3">
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.requiredKeysParamName}</span>
          <input
            className="ek-editor-react__input"
            type="text"
            disabled={!editable}
            value={draft.requiredKeysParamName}
            onFocus={() => onFocus("requiredKeysParamName")}
            onChange={(event) => onFieldInput("requiredKeysParamName", event)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        </label>
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.intervalMs}</span>
          <input
            className="ek-editor-react__input"
            type="number"
            min={1}
            step={100}
            disabled={!editable}
            value={draft.intervalMs}
            onFocus={() => onFocus("intervalMs")}
            onChange={(event) => onFieldInput("intervalMs", event)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        </label>
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.timeoutMs}</span>
          <input
            className="ek-editor-react__input"
            type="number"
            min={1}
            step={100}
            disabled={!editable}
            value={draft.timeoutMs}
            onFocus={() => onFocus("timeoutMs")}
            onChange={(event) => onFieldInput("timeoutMs", event)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        </label>
      </div>

      <div className="ek-editor-react__dataset-dual-grid">
        {renderEntries("query")}
        {renderEntries("headers")}
      </div>

      {draft.method === "POST" ? (
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.bodyJson}</span>
          <textarea
            className="ek-editor-react__textarea"
            disabled={!editable}
            value={draft.bodyJson}
            onFocus={() => onFocus("bodyJson")}
            onChange={(event) => onFieldInput("bodyJson", event)}
            onBlur={onBlur}
            onKeyDown={(event) => event.stopPropagation()}
          />
        </label>
      ) : null}
    </section>
  );
}
