import {
  MaterialMergeStrategy,
  ReactEditorShell,
  type EditorDocumentChangeMeta,
  type MaterialMergeStrategyType,
  type ReactEditorAgentRuntime,
} from "@ek-aiot/2d-editor-react";
import { diffEditorDocuments, validateEditorDocumentForAgent } from "@ek-aiot/2d-editor-agent";
import {
  EditorLayout,
  EditorMode,
  type BindingValues,
  type EditorDocument,
  type EditorLayoutType,
  type EditorModeType,
} from "@ek-aiot/2d-editor-core";
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";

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

function cloneEditorDocument(doc: EditorDocument): EditorDocument {
  return JSON.parse(JSON.stringify(doc)) as EditorDocument;
}

function createReactPlaygroundAgentRuntime(): ReactEditorAgentRuntime {
  return {
    async run(request) {
      if (request.kind === "audit") {
        const validation = validateEditorDocumentForAgent({
          document: request.context.document,
        });

        return {
          kind: "audit",
          audit: {
            id: "react-playground-audit",
            status:
              validation.counts.error > 0
                ? "error"
                : validation.counts.warning > 0
                  ? "warning"
                  : "ok",
            summary: `发现 ${validation.issues.length} 个质检项`,
            issues: validation.issues,
            toolCalls: [{ name: "validateEditorDocumentForAgent", status: "success" }],
          },
        };
      }

      const candidateDocument = cloneEditorDocument(request.context.document);
      const requestedLightTheme = /浅|亮|white|light/i.test(request.prompt ?? "");
      const nextBackground = requestedLightTheme ? "#ffffff" : "#0f172a";
      candidateDocument.canvas.backgroundColor =
        candidateDocument.canvas.backgroundColor === nextBackground ? "#f8fafc" : nextBackground;
      const diff = diffEditorDocuments({
        currentDocument: request.context.document,
        candidateDocument,
      });

      return {
        kind: "proposal",
        proposal: {
          id: "react-playground-proposal",
          summary: request.prompt?.trim() || "调整画布背景色",
          rationale: "React playground demo runtime 仅生成本地候选文档，不调用模型服务。",
          risk: diff.summary.highRiskCount > 0 ? "high" : "low",
          affected: [{ kind: "canvas", label: "画布" }],
          diff,
          candidateDocument,
        },
      };
    },
    respondToApproval() {
      return undefined;
    },
  };
}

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
  const [controlsDrawerOpen, setControlsDrawerOpen] = useState(false);

  const initialDocument = useMemo(() => createSampleDocument(), [sampleVersion]);
  const runtimeMaterials = useMemo(() => createDemoMaterials(materialPreset), [materialPreset]);
  const bindingValues = useMemo<BindingValues>(() => {
    return bindingValuesEnabled ? createRuntimeBindingValues(runtimeInputs) : {};
  }, [bindingValuesEnabled, runtimeInputs]);
  const agentRuntime = useMemo(() => createReactPlaygroundAgentRuntime(), []);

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

  const closeControlsDrawer = useCallback(() => {
    setControlsDrawerOpen(false);
  }, []);

  useEffect(() => {
    if (!controlsDrawerOpen) return;

    function handleKeydown(event: KeyboardEvent): void {
      if (event.key === "Escape") closeControlsDrawer();
    }

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [closeControlsDrawer, controlsDrawerOpen]);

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
      {!controlsDrawerOpen ? (
        <button
          aria-controls="react-playground-controls-drawer"
          aria-expanded={controlsDrawerOpen}
          className="react-playground__drawer-button"
          data-testid="open-controls-drawer"
          type="button"
          onClick={() => setControlsDrawerOpen(true)}
        >
          Playground 控制
        </button>
      ) : null}

      {controlsDrawerOpen ? (
        <button
          aria-label="关闭 Playground 控制"
          className="react-playground__drawer-backdrop"
          data-testid="controls-drawer-backdrop"
          type="button"
          onClick={closeControlsDrawer}
        />
      ) : null}

      {controlsDrawerOpen ? (
        <aside
          aria-labelledby="react-playground-controls-title"
          aria-modal="true"
          className="react-playground__drawer"
          id="react-playground-controls-drawer"
          role="dialog"
        >
          <header className="react-playground__drawer-header">
            <div>
              <h2 id="react-playground-controls-title">Playground 控制</h2>
              <p>ReactEditorShell props、运行态数据与示例状态</p>
            </div>
            <button
              className="react-playground__drawer-close"
              type="button"
              onClick={closeControlsDrawer}
            >
              关闭
            </button>
          </header>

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
                <label
                  className="react-playground__field react-playground__field--runtime"
                  key={key}
                >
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
        </aside>
      ) : null}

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
          agentRuntime={agentRuntime}
          onDocumentChange={handleDocumentChange}
        />
      </section>
    </main>
  );
}
