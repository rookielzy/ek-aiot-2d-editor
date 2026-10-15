import type {
  BindingValues,
  RuntimeDatasetVariableValues,
  RuntimeHttpDataset,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { Sheet, SheetPortal, SheetOverlay, SheetContent, SheetTitle } from "../ui/sheet";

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
  onObservedValuesChange: (values: BindingValues) => void;
  onClose: () => void;
  onRestoreFocus: () => void;
  theme: string;
  cssVars: CSSProperties;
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
  onObservedValuesChange,
  onClose,
  onRestoreFocus,
  theme,
  cssVars,
}: DataSourcesDrawerProps) {
  const controller = useEditorController();
  const closeButton = useRef<HTMLButtonElement>(null);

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

  useLayoutEffect(() => {
    testSession.cancelPendingTests();
  }, [open, drafts.selectedDatasetId]);

  // Successful edit-time test responses become observed binding candidates for the pickers.
  const observedValues = testSession.mergedValues;
  useEffect(() => {
    onObservedValuesChange(observedValues);
  }, [onObservedValuesChange, observedValues]);
  useEffect(() => () => onObservedValuesChange({}), [onObservedValuesChange]);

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

  async function testSelectedDataset(): Promise<void> {
    if (!selectedDataset) return;
    await testSession.testDataset(selectedDataset);
  }

  function clearSelectedResult(): void {
    if (!drafts.selectedDatasetId) return;
    testSession.clearResult(drafts.selectedDatasetId);
  }

  const copy = messages.dataSources;
  const selectedIndex = datasets.findIndex((dataset) => dataset.id === drafts.selectedDatasetId);

  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <SheetPortal>
        <div
          className="ek-editor-react"
          style={{ ...cssVars, display: "contents" }}
          data-ek-theme={theme}
        >
          <SheetOverlay
            className="ek-editor-react__dataset-drawer-backdrop"
            onPointerDownCapture={(event) => {
              if (event.target === event.currentTarget) drafts.cancelActiveDraft();
            }}
          >
            <SheetContent
              aria-modal="true"
              className="ek-editor-react__dataset-drawer"
              aria-describedby={undefined}
              onPointerDownCapture={(event) => {
                if (
                  event.target instanceof Element &&
                  event.target.closest('button, select, input[type="checkbox"]')
                )
                  drafts.cancelActiveDraft();
              }}
              onPointerDownOutside={() => {
                drafts.cancelActiveDraft();
              }}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                closeButton.current?.focus();
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                onRestoreFocus();
              }}
              onEscapeKeyDown={(event) => {
                // Radix handles Escape in capture, before the field keydown handler.
                if (drafts.cancelActiveDraft()) event.preventDefault();
              }}
            >
              <header className="ek-editor-react__dataset-drawer-header">
                <div className="ek-editor-react__dataset-drawer-title-group">
                  <SheetTitle className="ek-editor-react__panel-title">{copy.title}</SheetTitle>
                  <div className="ek-editor-react__dataset-drawer-meta">
                    {datasets.length} · {copy.outputKeys}{" "}
                    {Object.keys(testSession.mergedValues).length}
                  </div>
                </div>
                <button
                  ref={closeButton}
                  type="button"
                  className="ek-editor-react__button"
                  onClick={onClose}
                >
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
                              onChange={(event) =>
                                drafts.onInput("name", event.currentTarget.value)
                              }
                              onBlur={() => drafts.onBlur("name")}
                              onKeyDown={(event) => drafts.onKeyDown("name", event)}
                            />
                          </label>

                          <div className="ek-editor-react__dataset-actions ek-editor-react__dataset-name-actions">
                            <button
                              type="button"
                              className="ek-editor-react__button"
                              disabled={!editable || selectedIndex <= 0}
                              onClick={() => drafts.moveSelectedDataset(-1)}
                            >
                              {copy.moveUp}
                            </button>
                            <button
                              type="button"
                              className="ek-editor-react__button"
                              disabled={!editable || selectedIndex >= datasets.length - 1}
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
            </SheetContent>
          </SheetOverlay>
        </div>
      </SheetPortal>
    </Sheet>
  );
}
