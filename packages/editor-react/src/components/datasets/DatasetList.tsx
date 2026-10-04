import type { RuntimeHttpDataset } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../i18n/messages";

export type DatasetListProps = {
  datasets: readonly RuntimeHttpDataset[];
  selectedDatasetId: string | null;
  conflictKeysByDatasetId: Record<string, string[]>;
  testStatusByDatasetId: Record<string, string>;
  editable: boolean;
  messages: ReactEditorMessages;
  onSelect: (datasetId: string) => void;
  onAdd: () => void;
  onSetEnabled: (datasetId: string, enabled: boolean) => void;
};

function statusLabel(messages: ReactEditorMessages["dataSources"], status: string): string {
  if (status === "loading") return messages.loading;
  if (status === "success") return messages.success;
  if (status === "error") return messages.error;
  return messages.idle;
}

function outputCount(
  messages: ReactEditorMessages["dataSources"],
  dataset: RuntimeHttpDataset,
  conflictKeysByDatasetId: Record<string, string[]>,
): string {
  const conflicts = conflictKeysByDatasetId[dataset.id]?.length ?? 0;
  return conflicts > 0 ? `${messages.conflicts}: ${conflicts}` : messages.noConflicts;
}

export function DatasetList({
  datasets,
  selectedDatasetId,
  conflictKeysByDatasetId,
  testStatusByDatasetId,
  editable,
  messages,
  onSelect,
  onAdd,
  onSetEnabled,
}: DatasetListProps) {
  const copy = messages.dataSources;

  return (
    <aside className="ek-editor-react__dataset-list" aria-label={copy.title}>
      <div className="ek-editor-react__dataset-list-header">
        <div className="ek-editor-react__panel-title">{copy.title}</div>
        <button
          type="button"
          className="ek-editor-react__button ek-editor-react__button--primary ek-editor-react__button--compact"
          disabled={!editable}
          onClick={onAdd}
        >
          {copy.add}
        </button>
      </div>

      <div className="ek-editor-react__dataset-list-body">
        {datasets.length === 0 ? (
          <div className="ek-editor-react__panel-card ek-editor-react__helper-text">
            {copy.empty}
          </div>
        ) : (
          <div className="ek-editor-react__dataset-items">
            {datasets.map((dataset) => {
              const selected = dataset.id === selectedDatasetId;
              const status = testStatusByDatasetId[dataset.id] ?? "idle";
              return (
                <div
                  key={dataset.id}
                  className={[
                    "ek-editor-react__dataset-item",
                    selected ? "ek-editor-react__dataset-item--active" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <button
                    type="button"
                    className="ek-editor-react__dataset-select"
                    aria-label={dataset.name || dataset.id}
                    aria-pressed={selected}
                    onClick={() => onSelect(dataset.id)}
                  >
                    <div className="ek-editor-react__dataset-item-copy">
                      <div className="ek-editor-react__truncate-title">
                        {dataset.name || dataset.id}
                      </div>
                      <div className="ek-editor-react__dataset-item-meta">
                        {dataset.request.method} ·{" "}
                        {outputCount(copy, dataset, conflictKeysByDatasetId)}
                      </div>
                    </div>
                    <span
                      className={[
                        "ek-editor-react__dataset-status",
                        `ek-editor-react__dataset-status--${status}`,
                      ].join(" ")}
                    >
                      {statusLabel(copy, status)}
                    </span>
                  </button>
                  <input
                    type="checkbox"
                    aria-label={`${dataset.name || dataset.id} ${copy.enabled}`}
                    disabled={!editable}
                    checked={dataset.enabled}
                    title={dataset.enabled ? copy.enabled : copy.disabled}
                    onChange={(event) => onSetEnabled(dataset.id, event.currentTarget.checked)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
