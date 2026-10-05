import { createAgentWorkspaceFixture } from "../../../test-support/agentWorkspaceFixture";
import { createRoot } from "react-dom/client";
import Konva from "konva";
import {
  ReactEditorShell,
  createEditorController,
} from "../../../packages/editor-react/dist/index.js";
import type { EditorModeType, BindingValues, EditorDocument } from "@ek-aiot/2d-editor-core";
import "../../../packages/editor-react/dist/style.css";
import { createSampleDocument } from "./sampleDocument";
import "./shellAcceptance.css";
import { createDemoMaterials } from "./demoMaterials";

const query = new URLSearchParams(location.search);
const sample = createSampleDocument();
sample.canvas.sizeMode = "fixed";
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
let bindingValues: BindingValues = { "probe:value": -1, "probe:host": 7 };
const root = createRoot(document.getElementById("root")!);
const renderShell = () =>
  root.render(
    <main className={multiple ? "acceptance multiple" : "acceptance"}>
      <button id="host-control">Host control</button>
      {controllers.slice(0, multiple ? 2 : 1).map((controller, index) => (
        <section key={index} className="instance">
          <ReactEditorShell
            controller={controller}
            materials={createDemoMaterials("host-hvac")}
            mode={mode}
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
