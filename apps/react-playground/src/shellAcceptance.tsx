import { createAgentWorkspaceFixture } from "../../../test-support/agentWorkspaceFixture";
import { createRoot } from "react-dom/client";
import Konva from "konva";
import {
  ReactEditorShell,
  createEditorController,
  type ReactEditorShellPanels,
} from "../../../packages/editor-react/dist/index.js";
import type { EditorModeType, BindingValues, EditorDocument } from "@ek-aiot/2d-editor-core";
import "../../../packages/editor-react/dist/style.css";
import { createSampleDocument } from "./sampleDocument";
import "./shellAcceptance.css";
import { createDemoMaterials } from "./demoMaterials";

const query = new URLSearchParams(location.search);
const sample = createSampleDocument();
sample.canvas.sizeMode = "fixed";
if (query.has("empty")) {
  sample.nodes = [];
  sample.topologicalConnections = [];
  sample.runtimeDatasets = [];
}
if (query.has("runtime")) {
  sample.nodes[0]!.businessData = {
    deviceInfo: { isBound: true, deviceId: "probe", deviceName: "Probe" },
    dataBindings: ["value", "host"].map((propertyId, index) => ({
      id: propertyId,
      propertyId,
      propertyName: propertyId,
      relativeVisual: {
        x: 0,
        y: 30 + index * 30,
        fontSize: 16,
        fill: "#000000",
        fontFamily: "Arial",
        align: "left" as const,
        visible: true,
      },
      format: { unit: "°C", precision: 0 },
    })),
  };
}
const controllers = [
  createEditorController({ initialDocument: sample }),
  createEditorController({ initialDocument: sample }),
];
let mode = (query.get("mode") ?? "edit") as EditorModeType;
const multiple = query.has("multiple");
const agents = ["agent-a", "agent-b"].map((id) => createAgentWorkspaceFixture<EditorDocument>(id));
const hostCalls = [0, 0];
let panels: ReactEditorShellPanels = {};
let bindingValues: BindingValues = { "probe:value": -1, "probe:host": 7 };
const root = createRoot(document.getElementById("root")!);
const renderShell = () =>
  root.render(
    <main className={multiple ? "acceptance multiple" : "acceptance"}>
      <form id="host-controls" onSubmit={(event) => event.preventDefault()}>
        <button id="host-control" type="button">
          Host control
        </button>
        <input aria-label="Host input" placeholder="Host input" />
        <select aria-label="Host select">
          <option>Host option</option>
        </select>
      </form>
      {controllers.slice(0, multiple ? 2 : 1).map((controller, index) => (
        <section key={index} className="instance">
          <ReactEditorShell
            controller={controller}
            panels={query.has("extensions") ? panels : undefined}
            onPanelsChange={(value) => {
              panels = value;
              renderShell();
            }}
            messages={
              query.has("extensions") && index
                ? {
                    shell: {
                      resources: "Resources panel",
                      properties: "Properties panel",
                      brand: "Editor B",
                    },
                  }
                : undefined
            }
            toolbarActions={
              query.has("extensions")
                ? [
                    {
                      id: "publish",
                      label: index ? "Host publish" : "宿主发布",
                      disabled: (context) => !context.selectedNodes.length,
                      onInvoke: () => {
                        hostCalls[index]! += 1;
                      },
                    },
                  ]
                : undefined
            }
            renderPropertiesExtension={
              query.has("extensions")
                ? (context) => (
                    <button
                      disabled={!context.editable || !context.selectedNodes.length}
                      onClick={() =>
                        context.edit((actions) =>
                          actions.setNodesName({
                            targetIds: context.selectedNodeIds,
                            name: "Host name",
                          }),
                        )
                      }
                    >
                      {index ? "Host rename" : "宿主重命名"}
                    </button>
                  )
                : undefined
            }
            materials={createDemoMaterials("host-hvac")}
            mode={mode}
            layout={query.has("canvas-only") ? "canvas-only" : undefined}
            agent={query.has("agent") ? agents[index]!.config : undefined}
            bindingValues={bindingValues}
            theme={index || query.has("dark") ? "dark" : "light"}
            accentColor={index ? "#087e72" : "#3155ff"}
          />
        </section>
      ))}
    </main>,
  );
renderShell();
Object.assign(window, {
  shellAcceptance: {
    agents,
    hostCalls,
    setPanels: (value: ReactEditorShellPanels) => {
      panels = value;
      renderShell();
    },
    revisions: () => controllers.map((controller) => controller.getSnapshot().documentRevision),
    setMode: (value: EditorModeType) => {
      mode = value;
      renderShell();
    },
    setBindingValues: (values: BindingValues) => {
      bindingValues = values;
      renderShell();
    },
    select: (ids: string[]) => controllers[0]!.actions.setSelectedNodeIds(ids),
    replaceDocument: (document: EditorDocument) =>
      controllers[0]!.resetDocument(document, { lifecycleType: "reset", reason: "test" }),
    documents: () => controllers.map((controller) => controller.getSnapshot().document),
    history: () => controllers.map((controller) => controller.actions.getResolvedHistoryTargets()),
    selection: () => controllers.map((controller) => [...controller.getSnapshot().selectedNodeIds]),
    stages: () => Konva.stages.filter((stage) => stage.container().isConnected),
  },
});
