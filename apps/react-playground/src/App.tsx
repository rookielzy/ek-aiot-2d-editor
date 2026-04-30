import {
  MaterialMergeStrategy,
  ReactEditorShell,
  type EditorDocumentChangeMeta,
  type MaterialMergeStrategyType,
} from "@ek-aiot/2d-editor-react";
import {
  EditorLayout,
  EditorMode,
  type BindingValues,
  type EditorDocument,
  type EditorLayoutType,
  type EditorModeType,
} from "@ek-aiot/2d-editor-core";
import { useCallback, useMemo, useState, type ChangeEvent } from "react";

import {
  DEMO_MATERIAL_PRESETS,
  createDemoMaterials,
  type DemoMaterialPreset,
} from "./demoMaterials";
import {
  RUNTIME_BINDING_KEYS,
  createDefaultRuntimeInputs,
  createRuntimeBindingValues,
  createSampleDocument,
  type RuntimeBindingKey,
  type RuntimeInputState,
} from "./sampleDocument";

type LayoutControlValue = "auto" | EditorLayoutType;

type DocumentStatus = {
  nodeCount: number;
  revision: number;
  source: string;
};

function createInitialDocumentStatus(): DocumentStatus {
  return {
    nodeCount: createSampleDocument().nodes.length,
    revision: 0,
    source: "sample",
  };
}

function toDocumentStatus(
  doc: EditorDocument,
  meta: EditorDocumentChangeMeta,
  previousRevision: number,
): DocumentStatus {
  return {
    nodeCount: doc.nodes.length,
    revision: previousRevision + 1,
    source: meta.kind === "action" ? (meta.action ?? meta.source) : meta.source,
  };
}

function formatBindingValues(values: BindingValues): string {
  const entries = Object.entries(values);
  if (entries.length === 0) return "{}";
  return entries
    .map(([key, value]) => `${key}=${value === null ? "null" : String(value)}`)
    .join(" / ");
}

export function App() {
  const [mode, setMode] = useState<EditorModeType>(EditorMode.EDIT);
  const [layoutControl, setLayoutControl] = useState<LayoutControlValue>("auto");
  const [hotkeys, setHotkeys] = useState(true);
  const [bindingValuesEnabled, setBindingValuesEnabled] = useState(true);
  const [runtimeInputs, setRuntimeInputs] = useState<RuntimeInputState>(() =>
    createDefaultRuntimeInputs(),
  );
  const [materialPreset, setMaterialPreset] = useState<DemoMaterialPreset>("host-hvac");
  const [materialMergeStrategy, setMaterialMergeStrategy] = useState<MaterialMergeStrategyType>(
    MaterialMergeStrategy.APPEND,
  );
  const [sampleVersion, setSampleVersion] = useState(0);
  const [documentStatus, setDocumentStatus] = useState<DocumentStatus>(() =>
    createInitialDocumentStatus(),
  );

  const initialDocument = useMemo(() => createSampleDocument(), [sampleVersion]);
  const runtimeMaterials = useMemo(() => createDemoMaterials(materialPreset), [materialPreset]);
  const bindingValues = useMemo<BindingValues>(() => {
    return bindingValuesEnabled ? createRuntimeBindingValues(runtimeInputs) : {};
  }, [bindingValuesEnabled, runtimeInputs]);

  const layout = layoutControl === "auto" ? undefined : layoutControl;
  const resolvedLayout =
    layout ?? (mode === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL);

  const handleRuntimeInputChange = useCallback(
    (key: RuntimeBindingKey, event: ChangeEvent<HTMLInputElement>) => {
      const nextValue = event.currentTarget.value;
      setRuntimeInputs((current) => ({
        ...current,
        [key]: nextValue,
      }));
    },
    [],
  );

  const handleDocumentChange = useCallback(
    (doc: EditorDocument, meta: EditorDocumentChangeMeta) => {
      setDocumentStatus((current) => toDocumentStatus(doc, meta, current.revision));
    },
    [],
  );

  const resetSampleDocument = useCallback(() => {
    setSampleVersion((current) => current + 1);
    setDocumentStatus((current) => ({
      ...createInitialDocumentStatus(),
      revision: current.revision + 1,
      source: "reset",
    }));
  }, []);

  return (
    <main className="react-playground">
      <section className="react-playground__controls" aria-label="React shell host controls">
        <div className="react-playground__control-grid">
          <label className="react-playground__field">
            <span>mode</span>
            <select
              data-testid="mode-control"
              value={mode}
              onChange={(event) => setMode(event.currentTarget.value as EditorModeType)}
            >
              <option value={EditorMode.EDIT}>edit</option>
              <option value={EditorMode.PREVIEW}>preview</option>
              <option value={EditorMode.DISPLAY}>display</option>
            </select>
          </label>

          <label className="react-playground__field">
            <span>layout</span>
            <select
              data-testid="layout-control"
              value={layoutControl}
              onChange={(event) =>
                setLayoutControl(event.currentTarget.value as LayoutControlValue)
              }
            >
              <option value="auto">auto</option>
              <option value={EditorLayout.FULL}>full</option>
              <option value={EditorLayout.CANVAS_ONLY}>canvas-only</option>
            </select>
          </label>

          <label className="react-playground__field">
            <span>materialMergeStrategy</span>
            <select
              data-testid="material-strategy"
              value={materialMergeStrategy}
              onChange={(event) =>
                setMaterialMergeStrategy(event.currentTarget.value as MaterialMergeStrategyType)
              }
            >
              <option value={MaterialMergeStrategy.APPEND}>append</option>
              <option value={MaterialMergeStrategy.REPLACE}>replace</option>
            </select>
          </label>

          <label className="react-playground__field">
            <span>materials</span>
            <select
              data-testid="material-preset"
              value={materialPreset}
              onChange={(event) =>
                setMaterialPreset(event.currentTarget.value as DemoMaterialPreset)
              }
            >
              {DEMO_MATERIAL_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
            </select>
          </label>

          <label className="react-playground__toggle">
            <input
              data-testid="hotkeys-toggle"
              type="checkbox"
              checked={hotkeys}
              onChange={(event) => setHotkeys(event.currentTarget.checked)}
            />
            <span>hotkeys</span>
          </label>

          <label className="react-playground__toggle">
            <input
              data-testid="binding-toggle"
              type="checkbox"
              checked={bindingValuesEnabled}
              onChange={(event) => setBindingValuesEnabled(event.currentTarget.checked)}
            />
            <span>bindingValues</span>
          </label>
        </div>

        <div className="react-playground__runtime-grid" aria-label="Runtime values">
          {RUNTIME_BINDING_KEYS.map((key) => (
            <label className="react-playground__field react-playground__field--runtime" key={key}>
              <span>{key}</span>
              <input
                data-testid={`runtime-${key}`}
                type="text"
                value={runtimeInputs[key]}
                onChange={(event) => handleRuntimeInputChange(key, event)}
              />
            </label>
          ))}
        </div>

        <div className="react-playground__status-row">
          <div className="react-playground__status" data-testid="resolved-layout">
            resolvedLayout: {resolvedLayout}
          </div>
          <div className="react-playground__status" data-testid="document-status">
            nodes: {documentStatus.nodeCount} / source: {documentStatus.source} / rev:{" "}
            {documentStatus.revision}
          </div>
          <div className="react-playground__status react-playground__status--wide">
            values: {formatBindingValues(bindingValues)}
          </div>
          <button
            className="react-playground__button"
            data-testid="reset-sample"
            type="button"
            onClick={resetSampleDocument}
          >
            Reset sample
          </button>
        </div>
      </section>

      <section className="react-playground__editor" aria-label="React editor playground">
        <ReactEditorShell
          key={sampleVersion}
          className="react-playground__shell"
          initialDocument={initialDocument}
          mode={mode}
          layout={layout}
          hotkeys={hotkeys}
          bindingValues={bindingValues}
          materials={runtimeMaterials}
          materialMergeStrategy={materialMergeStrategy}
          onDocumentChange={handleDocumentChange}
        />
      </section>
    </main>
  );
}
