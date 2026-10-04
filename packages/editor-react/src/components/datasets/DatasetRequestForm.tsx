import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from "react";

import { useEditorController } from "../../hooks/useEditorController";
import {
  useRuntimeDatasetEntryDraft,
  type RuntimeDatasetDraft,
  type RuntimeDatasetDraftEntry,
  type RuntimeDatasetEntryTarget,
  type RuntimeDatasetEntryTextField,
  type RuntimeDatasetTextDraftField,
} from "../../hooks/useRuntimeDatasetDrafts";
import type { ReactEditorMessages } from "../../i18n/messages";

export type DatasetRequestFormProps = {
  draft: RuntimeDatasetDraft;
  editable: boolean;
  messages: ReactEditorMessages;
  onInput: (field: RuntimeDatasetTextDraftField, value: string) => void;
  onMethodChange: (value: string) => void;
  onIncludeRequiredKeysChange: (value: boolean) => void;
  onAddEntry: (target: RuntimeDatasetEntryTarget) => void;
  onRemoveEntry: (target: RuntimeDatasetEntryTarget, entryId: string) => void;
  onFocus: (field: RuntimeDatasetTextDraftField) => void;
  onBlur: (field: RuntimeDatasetTextDraftField) => void;
  onKeyDown: (field: RuntimeDatasetTextDraftField, event: ReactKeyboardEvent<HTMLElement>) => void;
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

function DatasetEntryRow(props: {
  datasetId: string;
  target: RuntimeDatasetEntryTarget;
  entry: RuntimeDatasetDraftEntry;
  index: number;
  editable: boolean;
  messages: ReactEditorMessages;
  onRemove: () => void;
}) {
  const controller = useEditorController();
  const entryDraft = useRuntimeDatasetEntryDraft({
    datasetId: props.datasetId,
    target: props.target,
    entry: props.entry,
    enabled: props.editable,
    patchDataset: (dataset) => controller.actions.patchRuntimeHttpDataset({ dataset }),
    resolveFreshDatasets: () => controller.exportDocument().runtimeDatasets ?? [],
  });
  const copy = props.messages.dataSources;

  function onInput(
    field: RuntimeDatasetEntryTextField,
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    entryDraft.onInput(field, event.currentTarget.value);
  }

  return (
    <div className="ek-editor-react__dataset-entry-row">
      <input
        type="checkbox"
        disabled={!props.editable}
        checked={entryDraft.draft.enabled}
        aria-label={`${entryTargetTitle(copy, props.target)} ${entryDraft.draft.key || copy.key} ${copy.enabled}`}
        onChange={(event) => entryDraft.onEnabledChange(event.currentTarget.checked)}
      />
      <input
        className="ek-editor-react__input ek-editor-react__input--compact-inline"
        type="text"
        disabled={!props.editable}
        placeholder={copy.key}
        aria-label={`${entryTargetTitle(copy, props.target)} ${copy.key} ${props.index + 1}`}
        value={entryDraft.draft.key}
        onFocus={() => entryDraft.onFocus("key")}
        onChange={(event) => onInput("key", event)}
        onBlur={() => entryDraft.onBlur("key")}
        onKeyDown={(event) => entryDraft.onKeyDown("key", event)}
      />
      <input
        className="ek-editor-react__input ek-editor-react__input--compact-inline"
        type="text"
        disabled={!props.editable}
        placeholder={copy.value}
        aria-label={`${entryTargetTitle(copy, props.target)} ${copy.value} ${props.index + 1}`}
        value={entryDraft.draft.value}
        onFocus={() => entryDraft.onFocus("value")}
        onChange={(event) => onInput("value", event)}
        onBlur={() => entryDraft.onBlur("value")}
        onKeyDown={(event) => entryDraft.onKeyDown("value", event)}
      />
      <button
        type="button"
        className="ek-editor-react__button ek-editor-react__button--danger ek-editor-react__button--compact"
        aria-label={`${entryTargetTitle(copy, props.target)} ${props.index + 1} ${copy.removeEntry}`}
        disabled={!props.editable}
        onClick={props.onRemove}
      >
        {copy.removeEntry}
      </button>
    </div>
  );
}

export function DatasetRequestForm({
  draft,
  editable,
  messages,
  onInput,
  onMethodChange,
  onIncludeRequiredKeysChange,
  onAddEntry,
  onRemoveEntry,
  onFocus,
  onBlur,
  onKeyDown,
}: DatasetRequestFormProps) {
  const copy = messages.dataSources;

  function onFieldInput(
    field: RuntimeDatasetTextDraftField,
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ): void {
    onInput(field, event.currentTarget.value);
  }

  function renderEntries(target: RuntimeDatasetEntryTarget) {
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
          {draft[target].map((entry, index) => (
            <DatasetEntryRow
              key={entry.id}
              datasetId={draft.id}
              target={target}
              entry={entry}
              index={index}
              editable={editable}
              messages={messages}
              onRemove={() => onRemoveEntry(target, entry.id)}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="ek-editor-react__panel-card" aria-label={copy.request}>
      <div className="ek-editor-react__dataset-section-bar">
        <div className="ek-editor-react__panel-title">{copy.request}</div>
        <label className="ek-editor-react__dataset-check-label">
          <input
            type="checkbox"
            disabled={!editable}
            checked={draft.includeRequiredKeys}
            onChange={(event) => onIncludeRequiredKeysChange(event.currentTarget.checked)}
          />
          {copy.includeRequiredKeys}
        </label>
      </div>

      <div className="ek-editor-react__dataset-request-grid">
        <label className="ek-editor-react__field">
          <span className="ek-editor-react__field-label">{copy.method}</span>
          <select
            aria-label={copy.method}
            className="ek-editor-react__select"
            disabled={!editable}
            value={draft.method}
            onChange={(event) => onMethodChange(event.currentTarget.value)}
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
            onBlur={() => onBlur("url")}
            onKeyDown={(event) => onKeyDown("url", event)}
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
            onBlur={() => onBlur("requiredKeysParamName")}
            onKeyDown={(event) => onKeyDown("requiredKeysParamName", event)}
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
            onBlur={() => onBlur("intervalMs")}
            onKeyDown={(event) => onKeyDown("intervalMs", event)}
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
            onBlur={() => onBlur("timeoutMs")}
            onKeyDown={(event) => onKeyDown("timeoutMs", event)}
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
            aria-label={copy.bodyJson}
            className="ek-editor-react__textarea"
            disabled={!editable}
            value={draft.bodyJson}
            onFocus={() => onFocus("bodyJson")}
            onChange={(event) => onFieldInput("bodyJson", event)}
            onBlur={() => onBlur("bodyJson")}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.shiftKey) {
                event.stopPropagation();
                return;
              }
              onKeyDown("bodyJson", event);
            }}
          />
        </label>
      ) : null}
    </section>
  );
}
