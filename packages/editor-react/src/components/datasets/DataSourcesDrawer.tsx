import type { RuntimeDatasetVariableValues, RuntimeHttpDataset } from "@ek-aiot/2d-editor-core";
import { useEffect, useMemo } from "react";

import { useEditorController } from "../../hooks/useEditorController";
import { useRuntimeDatasetDrafts } from "../../hooks/useRuntimeDatasetDrafts";
import { useRuntimeDatasetTestSession } from "../../hooks/useRuntimeDatasetTestSession";
import type { ReactEditorMessages } from "../../i18n/messages";
import { DatasetList } from "./DatasetList";
import { DatasetMappingForm } from "./DatasetMappingForm";
import { DatasetRequestForm } from "./DatasetRequestForm";
import { DatasetTestPreview } from "./DatasetTestPreview";

export type DataSourcesDrawerProps = {
  open: boolean;
  editable: boolean;
  datasets: readonly RuntimeHttpDataset[];
  datasetsRevision: number;
  requiredKeys: readonly string[];
  variables: RuntimeDatasetVariableValues;
  messages: ReactEditorMessages;
  onSetVariable: (name: string, value: string) => void;
  onClose: () => void;
};

export function DataSourcesDrawer({
  open,
  editable,
  datasets,
  datasetsRevision,
  requiredKeys,
  variables,
  messages,
  onSetVariable,
  onClose,
}: DataSourcesDrawerProps) {
  const controller = useEditorController();

  const drafts = useRuntimeDatasetDrafts({
    datasets,
    datasetsRevision,
    enabled: editable && open,
    addDataset: (params) => controller.actions.addRuntimeHttpDataset(params),
    patchDataset: (dataset) => controller.actions.patchRuntimeHttpDataset({ dataset }),
    duplicateDataset: (params) => controller.actions.duplicateRuntimeHttpDataset(params),
    removeDataset: (datasetId) => controller.actions.removeRuntimeHttpDataset({ datasetId }),
    setDatasetEnabled: (params) => controller.actions.setRuntimeHttpDatasetEnabled(params),
    reorderDataset: (params) => controller.actions.reorderRuntimeHttpDataset(params),
    resolveFreshDatasets: () => controller.exportDocument().runtimeDatasets ?? [],
  });

  const testSession = useRuntimeDatasetTestSession({
    datasets,
    datasetsRevision,
    requiredKeys,
    variables,
    setVariable: onSetVariable,
  });

  const selectedDataset =
    datasets.find((dataset) => dataset.id === drafts.selectedDatasetId) ?? null;
  const selectedDraft = drafts.selectedDraft;
  const selectedResult = drafts.selectedDatasetId
    ? (testSession.resultByDatasetId[drafts.selectedDatasetId] ?? null)
    : null;
  const selectedPlaceholders = drafts.selectedDatasetId
    ? (testSession.placeholderNamesByDatasetId[drafts.selectedDatasetId] ?? [])
    : [];

  const conflictKeysByDatasetId = useMemo<Record<string, string[]>>(() => {
    const out: Record<string, string[]> = {};
    for (const conflict of testSession.conflicts) {
      for (const datasetId of conflict.datasetIds) {
        const list = out[datasetId] ?? [];
        list.push(conflict.key);
        out[datasetId] = list;
      }
    }
    return out;
  }, [testSession.conflicts]);

  const testStatusByDatasetId = useMemo<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const dataset of datasets) {
      out[dataset.id] = testSession.resultByDatasetId[dataset.id]?.status ?? "idle";
    }
    return out;
  }, [datasets, datasetsRevision, testSession.resultByDatasetId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  async function testSelectedDataset(): Promise<void> {
    if (!selectedDataset) return;
    await testSession.testDataset(selectedDataset);
  }

  function clearSelectedResult(): void {
    if (!drafts.selectedDatasetId) return;
    testSession.clearResult(drafts.selectedDatasetId);
  }

  if (!open) return null;

  const copy = messages.dataSources;

  return (
    <div className="ek-editor-react__dataset-drawer-backdrop">
      <div className="ek-editor-react__dataset-drawer" role="dialog" aria-label={copy.title}>
        <header className="ek-editor-react__dataset-drawer-header">
          <div className="ek-editor-react__dataset-drawer-title-group">
            <div className="ek-editor-react__panel-title">{copy.title}</div>
            <div className="ek-editor-react__dataset-drawer-meta">
              {datasets.length} · {copy.outputKeys} {Object.keys(testSession.mergedValues).length}
            </div>
          </div>
          <button type="button" className="ek-editor-react__button" onClick={onClose}>
            {copy.close}
          </button>
        </header>

        <div className="ek-editor-react__dataset-drawer-body">
          <DatasetList
            datasets={datasets}
            selectedDatasetId={drafts.selectedDatasetId}
            conflictKeysByDatasetId={conflictKeysByDatasetId}
            testStatusByDatasetId={testStatusByDatasetId}
            editable={editable}
            messages={messages}
            onSelect={drafts.selectDataset}
            onAdd={drafts.addDataset}
            onSetEnabled={drafts.setDatasetEnabled}
          />

          <main className="ek-editor-react__dataset-main">
            {!selectedDraft ? (
              <div className="ek-editor-react__panel-card ek-editor-react__helper-text">
                {copy.empty}
              </div>
            ) : (
              <div className="ek-editor-react__dataset-editor-stack">
                <section className="ek-editor-react__panel-card">
                  <div className="ek-editor-react__dataset-name-row">
                    <label className="ek-editor-react__field ek-editor-react__dataset-name-field">
                      <span className="ek-editor-react__field-label">{copy.name}</span>
                      <input
                        className="ek-editor-react__input"
                        type="text"
                        disabled={!editable}
                        value={selectedDraft.name}
                        onFocus={() => drafts.onFocus("name")}
                        onChange={(event) => drafts.onInput("name", event.currentTarget.value)}
                        onBlur={() => drafts.onBlur("name")}
                        onKeyDown={(event) => drafts.onKeyDown("name", event)}
                      />
                    </label>

                    <div className="ek-editor-react__dataset-actions ek-editor-react__dataset-name-actions">
                      <button
                        type="button"
                        className="ek-editor-react__button"
                        disabled={!editable}
                        onClick={() => drafts.moveSelectedDataset(-1)}
                      >
                        {copy.moveUp}
                      </button>
                      <button
                        type="button"
                        className="ek-editor-react__button"
                        disabled={!editable}
                        onClick={() => drafts.moveSelectedDataset(1)}
                      >
                        {copy.moveDown}
                      </button>
                      <button
                        type="button"
                        className="ek-editor-react__button"
                        disabled={!editable}
                        onClick={() => drafts.duplicateSelectedDataset(" Copy")}
                      >
                        {copy.duplicate}
                      </button>
                      <button
                        type="button"
                        className="ek-editor-react__button ek-editor-react__button--danger"
                        disabled={!editable}
                        onClick={drafts.removeSelectedDataset}
                      >
                        {copy.remove}
                      </button>
                    </div>
                  </div>
                </section>

                <DatasetRequestForm
                  draft={selectedDraft}
                  editable={editable}
                  messages={messages}
                  onInput={drafts.onInput}
                  onMethodChange={drafts.onMethodChange}
                  onIncludeRequiredKeysChange={drafts.onIncludeRequiredKeysChange}
                  onAddEntry={drafts.addEntry}
                  onRemoveEntry={drafts.removeEntry}
                  onFocus={drafts.onFocus}
                  onBlur={drafts.onBlur}
                  onKeyDown={drafts.onKeyDown}
                />

                <DatasetMappingForm
                  draft={selectedDraft}
                  editable={editable}
                  messages={messages}
                  onInput={drafts.onInput}
                  onMappingModeChange={drafts.onMappingModeChange}
                  onFocus={drafts.onFocus}
                  onBlur={drafts.onBlur}
                  onKeyDown={drafts.onKeyDown}
                />

                <DatasetTestPreview
                  result={selectedResult}
                  variables={testSession.variables}
                  placeholderNames={selectedPlaceholders}
                  requiredKeys={requiredKeys}
                  mergedValues={testSession.mergedValues}
                  conflicts={testSession.conflicts}
                  editable={editable}
                  testing={selectedResult?.status === "loading"}
                  messages={messages}
                  onSetVariable={testSession.setVariable}
                  onTest={() => {
                    void testSelectedDataset();
                  }}
                  onClearResult={clearSelectedResult}
                />
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
