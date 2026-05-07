import type {
  BindingValues,
  RuntimeDatasetKeyConflict,
  RuntimeDatasetVariableValues,
} from "@ek-aiot/2d-editor-core";

import type {
  RuntimeDatasetTestResult,
  RuntimeDatasetTestStatus,
} from "../../hooks/useRuntimeDatasetTestSession";
import type { ReactEditorMessages } from "../../i18n/messages";

export type DatasetTestPreviewProps = {
  result: RuntimeDatasetTestResult | null;
  variables: RuntimeDatasetVariableValues;
  placeholderNames: readonly string[];
  requiredKeys: readonly string[];
  mergedValues: BindingValues;
  conflicts: readonly RuntimeDatasetKeyConflict[];
  editable: boolean;
  testing: boolean;
  messages: ReactEditorMessages;
  onSetVariable: (name: string, value: string) => void;
  onTest: () => void;
  onClearResult: () => void;
};

function statusLabel(
  messages: ReactEditorMessages["dataSources"],
  status: RuntimeDatasetTestStatus,
): string {
  if (status === "loading") return messages.loading;
  if (status === "success") return messages.success;
  if (status === "error") return messages.error;
  return messages.idle;
}

export function DatasetTestPreview({
  result,
  variables,
  placeholderNames,
  requiredKeys,
  mergedValues,
  conflicts,
  editable,
  testing,
  messages,
  onSetVariable,
  onTest,
  onClearResult,
}: DatasetTestPreviewProps) {
  const copy = messages.dataSources;
  const status = result?.status ?? "idle";
  const mappedValuesJson = JSON.stringify(result?.values ?? {}, null, 2);
  const mergedValuesJson = JSON.stringify(mergedValues, null, 2);
  const rawText = result?.rawText ?? "";

  return (
    <section className="ek-editor-react__panel-card">
      <div className="ek-editor-react__dataset-section-bar">
        <div className="ek-editor-react__dataset-test-title">
          <div className="ek-editor-react__panel-title">{copy.test}</div>
          <span
            className={[
              "ek-editor-react__dataset-status",
              `ek-editor-react__dataset-status--${status}`,
            ].join(" ")}
          >
            {statusLabel(copy, status)}
          </span>
        </div>
        <div className="ek-editor-react__dataset-actions">
          <button
            type="button"
            className="ek-editor-react__button ek-editor-react__button--primary"
            disabled={!editable || testing}
            onClick={onTest}
          >
            {copy.testDataset}
          </button>
          <button
            type="button"
            className="ek-editor-react__button ek-editor-react__button--compact"
            disabled={testing}
            onClick={onClearResult}
          >
            {copy.clearResult}
          </button>
        </div>
      </div>

      <div className="ek-editor-react__dataset-dual-grid">
        <div>
          <div className="ek-editor-react__field-label">{copy.sessionVariables}</div>
          {placeholderNames.length === 0 ? (
            <div className="ek-editor-react__helper-text ek-editor-react__dataset-empty-line">
              -
            </div>
          ) : (
            <div className="ek-editor-react__dataset-variable-grid">
              {placeholderNames.map((name) => (
                <label key={name} className="ek-editor-react__field">
                  <span className="ek-editor-react__dataset-variable-name">{name}</span>
                  <input
                    className="ek-editor-react__input ek-editor-react__input--compact"
                    type="text"
                    disabled={!editable || testing}
                    placeholder={copy.variablePlaceholder}
                    value={variables[name] == null ? "" : String(variables[name])}
                    onChange={(event) => onSetVariable(name, event.currentTarget.value)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="ek-editor-react__field-label">{copy.requiredKeys}</div>
          {requiredKeys.length === 0 ? (
            <div className="ek-editor-react__helper-text ek-editor-react__dataset-empty-line">
              {copy.noRequiredKeys}
            </div>
          ) : (
            <div className="ek-editor-react__dataset-key-list">
              {requiredKeys.map((key) => (
                <span key={key} className="ek-editor-react__dataset-key-pill">
                  {key}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {result?.requestUrl ? (
        <div>
          <div className="ek-editor-react__field-label">{copy.requestUrl}</div>
          <div className="ek-editor-react__dataset-url">{result.requestUrl}</div>
        </div>
      ) : null}

      {result?.error ? (
        <div className="ek-editor-react__dataset-error">
          <div className="ek-editor-react__dataset-error-title">
            {result.error.kind}
            {result.error.status ? ` ${result.error.status}` : ""}
          </div>
          <div className="ek-editor-react__dataset-error-body">
            {result.error.path ? `${result.error.path}: ` : ""}
            {result.error.message}
          </div>
        </div>
      ) : null}

      <div className="ek-editor-react__dataset-dual-grid">
        <div>
          <div className="ek-editor-react__field-label">{copy.mappedValues}</div>
          <pre className="ek-editor-react__dataset-pre">{mappedValuesJson}</pre>
        </div>
        <div>
          <div className="ek-editor-react__field-label">{copy.mergedValues}</div>
          <pre className="ek-editor-react__dataset-pre">{mergedValuesJson}</pre>
        </div>
      </div>

      <div>
        <div className="ek-editor-react__field-label">{copy.conflicts}</div>
        {conflicts.length === 0 ? (
          <div className="ek-editor-react__helper-text ek-editor-react__dataset-empty-line">
            {copy.noConflicts}
          </div>
        ) : (
          <div className="ek-editor-react__dataset-conflicts">
            {conflicts.map((conflict) => (
              <div key={conflict.key} className="ek-editor-react__dataset-conflict">
                <span>{conflict.key}</span>
                <span> · {conflict.datasetNames.join(" / ")}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="ek-editor-react__field-label">{copy.rawResponse}</div>
        <pre className="ek-editor-react__dataset-pre">{rawText}</pre>
      </div>
    </section>
  );
}
