import {
  MaterialMergeStrategy,
  ReactEditorShell,
  type DocumentChangeEvent,
  type MaterialMergeStrategyType,
} from "@ek-aiot/2d-editor-react";
import {
  EditorLayout,
  EditorMode,
  type BindingValues,
  type ConnectionPortCatalog,
  type EditorDocument,
  type EditorLayoutType,
  type EditorModeType,
} from "@ek-aiot/2d-editor-core";
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";
import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";

import {
  PLAYGROUND_CREDENTIAL_SECRETS,
  PLAYGROUND_DATA_CREDENTIALS,
  createFetchDataRequestExecutor,
} from "./dataSourceExecutor";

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

import {
  CAD_A0_ROTATED_PDF_SAMPLE,
  CAD_A3_LANDSCAPE_PDF_SAMPLE,
  SAMPLE_FLOORPLAN_FILE_NAME,
  SAMPLE_FLOORPLAN_PDF_URL,
  createBrokenUnderlayDocument,
  createDemoUnderlayHostStorage,
  createSampleFloorplanDocument,
  dispatchDemoUnderlayPdfFile,
  type UnderlayDemoStorageMode,
  type UnderlayPdfSample,
} from "../../shared/underlayDemo";
import { createPlaygroundAgentConfig } from "../../shared/fakeAgent";
import { createHttpAgentConfig } from "../../shared/httpAgentTransport";
import { readDemoAppearanceFromQuery, type DemoThemeMode } from "../../shared/demoControls";

type LayoutControlValue = "auto" | EditorLayoutType;

type DocumentStatus = {
  nodeCount: number;
  revision: number;
  source: string;
};

const connectionPortCatalog = {
  categories: [{ id: "process-piping", label: "工艺管道" }],
  media: [
    { id: "water", label: "水" },
    { id: "steam", label: "蒸汽" },
  ],
} satisfies ConnectionPortCatalog;

const underlayRenderer = createPdfUnderlayRenderer({ workerSrc: pdfWorkerSrc });
const demoUnderlayStorage = createDemoUnderlayHostStorage();
const dataRequestExecutor = createFetchDataRequestExecutor({
  credentials: PLAYGROUND_CREDENTIAL_SECRETS,
});

function createInitialDocumentStatus(): DocumentStatus {
  return {
    nodeCount: createSampleDocument().nodes.length,
    revision: 0,
    source: "sample",
  };
}

function toDocumentStatus(event: DocumentChangeEvent): DocumentStatus {
  return {
    nodeCount: event.document.nodes.length,
    revision: event.revision,
    source:
      event.kind === "command"
        ? `${event.operation}:${event.commandType}`
        : `${event.lifecycleType}:${event.reason}`,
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
  const initialAppearance = useMemo(() => readDemoAppearanceFromQuery(), []);
  const [mode, setMode] = useState<EditorModeType>(EditorMode.EDIT);
  const [theme, setTheme] = useState<DemoThemeMode>(initialAppearance.theme ?? "system");
  const [accentColor, setAccentColor] = useState<string>(initialAppearance.accentColor ?? "");
  const [layoutControl, setLayoutControl] = useState<LayoutControlValue>("auto");
  const [hotkeys, setHotkeys] = useState(true);
  const [bindingValuesEnabled, setBindingValuesEnabled] = useState(false);
  const [runtimeInputs, setRuntimeInputs] = useState<RuntimeInputState>(() =>
    createDefaultRuntimeInputs(),
  );
  const [materialPreset, setMaterialPreset] = useState<DemoMaterialPreset>("host-hvac");
  const [materialMergeStrategy, setMaterialMergeStrategy] = useState<MaterialMergeStrategyType>(
    MaterialMergeStrategy.APPEND,
  );
  const [sampleVersion, setSampleVersion] = useState(0);
  const [documentPreset, setDocumentPreset] = useState<"sample" | "floorplan" | "broken-underlay">(
    "sample",
  );
  const [underlayStorageMode, setUnderlayStorageMode] =
    useState<UnderlayDemoStorageMode>("data-url");
  const [dataAuthRevision, setDataAuthRevision] = useState(0);
  const [documentStatus, setDocumentStatus] = useState<DocumentStatus>(() =>
    createInitialDocumentStatus(),
  );
  const [controlsDrawerOpen, setControlsDrawerOpen] = useState(false);

  const initialDocument = useMemo<EditorDocument>(() => {
    const base =
      documentPreset === "floorplan"
        ? createSampleFloorplanDocument()
        : documentPreset === "broken-underlay"
          ? createBrokenUnderlayDocument()
          : createSampleDocument();
    return base;
  }, [documentPreset, sampleVersion]);
  const uploadUnderlay =
    underlayStorageMode === "host-upload" ? demoUnderlayStorage.uploadUnderlay : undefined;
  const resolveUnderlaySrc =
    underlayStorageMode === "host-upload" ? demoUnderlayStorage.resolveUnderlaySrc : undefined;
  const agentConfig = useMemo(() => {
    const agentServerUrl = import.meta.env.VITE_AGENT_SERVER_URL?.trim();
    return agentServerUrl
      ? createHttpAgentConfig("react-playground-document-main", agentServerUrl)
      : createPlaygroundAgentConfig("react-playground-document-main");
  }, [sampleVersion]);
  const runtimeMaterials = useMemo(() => createDemoMaterials(materialPreset), [materialPreset]);
  const bindingValues = useMemo<BindingValues>(() => {
    if (!bindingValuesEnabled) return {};
    return createRuntimeBindingValues(runtimeInputs);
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

  const handleDocumentChange = useCallback((event: DocumentChangeEvent) => {
    setDocumentStatus(toDocumentStatus(event));
  }, []);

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
    setDocumentPreset("sample");
    setSampleVersion((current) => current + 1);
    setDocumentStatus((current) => ({
      ...createInitialDocumentStatus(),
      revision: current.revision + 1,
      source: "reset",
    }));
  }, []);

  const bumpDataAuthRevision = useCallback(() => {
    setDataAuthRevision((current) => current + 1);
  }, []);

  const loadSampleFloorplanDocument = useCallback(() => {
    setMode(EditorMode.EDIT);
    setDocumentPreset("floorplan");
    setSampleVersion((current) => current + 1);
    setDocumentStatus((current) => ({
      nodeCount: 3,
      revision: current.revision + 1,
      source: "floorplan",
    }));
  }, []);

  const loadBrokenUnderlayDocument = useCallback(() => {
    setMode(EditorMode.EDIT);
    setDocumentPreset("broken-underlay");
    setSampleVersion((current) => current + 1);
    setControlsDrawerOpen(false);
    setDocumentStatus((current) => ({
      nodeCount: 1,
      revision: current.revision + 1,
      source: "broken-underlay",
    }));
  }, []);

  const importAcceptanceCadPdf = useCallback((sample: UnderlayPdfSample) => {
    setMode(EditorMode.EDIT);
    setControlsDrawerOpen(false);
    void dispatchDemoUnderlayPdfFile(sample);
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
              <a href="?demo=motion-host">宿主动效控制</a>
              <a href="?demo=station">智慧冷站 · 模拟</a>
              <a href="?demo=air">空压机站 · 模拟</a>
              <a href="?demo=water">水处理系统 · 模拟</a>
              <a href="?demo=power">配电监控 · 模拟</a>
              <a href="?demo=basics">基础动效展示墙</a>
              <a href="?demo=process">工艺编排演示</a>
              <a href="?demo=material">自定义物料制作</a>
              <a href="?demo=fault-lab">故障模拟中心</a>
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
                <span>theme</span>
                <select
                  data-testid="theme-control"
                  value={theme}
                  onChange={(event) => setTheme(event.currentTarget.value as DemoThemeMode)}
                >
                  <option value="system">system</option>
                  <option value="light">light</option>
                  <option value="dark">dark</option>
                </select>
              </label>

              <label className="react-playground__field">
                <span>accentColor</span>
                <select
                  data-testid="accent-control"
                  value={accentColor}
                  onChange={(event) => setAccentColor(event.currentTarget.value)}
                >
                  <option value="">默认强调色</option>
                  <option value="#3155ff">工业蓝 (#3155ff)</option>
                  <option value="#087e72">深青绿 (#087e72)</option>
                  <option value="#d97706">工业琥珀 (#d97706)</option>
                  <option value="#e11d48">警示红 (#e11d48)</option>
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

              <label className="react-playground__field">
                <span>底图存储模式</span>
                <select
                  data-testid="underlay-storage-mode"
                  value={underlayStorageMode}
                  onChange={(event) =>
                    setUnderlayStorageMode(event.currentTarget.value as UnderlayDemoStorageMode)
                  }
                >
                  <option value="data-url">内嵌 dataURL（无 uploadUnderlay）</option>
                  <option value="host-upload">模拟宿主上传（uploadUnderlay + resolve）</option>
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
              <button
                className="react-playground__button"
                data-testid="load-sample-floorplan"
                type="button"
                onClick={loadSampleFloorplanDocument}
              >
                Load sample floorplan
              </button>
              <a
                className="react-playground__button"
                data-testid="download-sample-floorplan"
                href={SAMPLE_FLOORPLAN_PDF_URL}
                download={SAMPLE_FLOORPLAN_FILE_NAME}
              >
                下载示例平面图 PDF
              </a>
              <button
                className="react-playground__button"
                data-testid="import-cad-a3-pdf"
                type="button"
                onClick={() => importAcceptanceCadPdf(CAD_A3_LANDSCAPE_PDF_SAMPLE)}
              >
                导入 A3 横向 CAD
              </button>
              <button
                className="react-playground__button"
                data-testid="import-cad-a0-pdf"
                type="button"
                onClick={() => importAcceptanceCadPdf(CAD_A0_ROTATED_PDF_SAMPLE)}
              >
                导入 A0 旋转 CAD
              </button>
              <button
                className="react-playground__button"
                data-testid="load-broken-underlay"
                type="button"
                onClick={loadBrokenUnderlayDocument}
              >
                加载失效底图样本
              </button>

              <button
                className="react-playground__button"
                data-testid="bump-auth-revision"
                type="button"
                onClick={bumpDataAuthRevision}
              >
                Bump authRevision ({dataAuthRevision})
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
          theme={theme}
          accentColor={accentColor || undefined}
          hotkeys={hotkeys}
          bindingValues={bindingValues}
          dataRequestExecutor={dataRequestExecutor}
          dataCredentials={PLAYGROUND_DATA_CREDENTIALS}
          dataAuthRevision={dataAuthRevision}
          materials={runtimeMaterials}
          connectionPortCatalog={connectionPortCatalog}
          materialMergeStrategy={materialMergeStrategy}
          underlayRenderer={underlayRenderer}
          uploadUnderlay={uploadUnderlay}
          resolveUnderlaySrc={resolveUnderlaySrc}
          agent={agentConfig}
          onDocumentChange={handleDocumentChange}
        />
      </section>
    </main>
  );
}
