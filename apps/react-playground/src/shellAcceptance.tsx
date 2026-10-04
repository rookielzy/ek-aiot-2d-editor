import { createRoot } from "react-dom/client";
import Konva from "konva";
import {
  ReactEditorShell,
  createEditorController,
} from "../../../packages/editor-react/dist/index.js";
import type { EditorModeType } from "@ek-aiot/2d-editor-core";
import "../../../packages/editor-react/dist/style.css";
import { createSampleDocument } from "./sampleDocument";
import "./shellAcceptance.css";
import { createDemoMaterials } from "./demoMaterials";

const query = new URLSearchParams(location.search);
const sample = createSampleDocument();
sample.canvas.sizeMode = "fixed";
const controllers = [
  createEditorController({ initialDocument: sample }),
  createEditorController({ initialDocument: sample }),
];
const mode = (query.get("mode") ?? "edit") as EditorModeType;
const multiple = query.has("multiple");
createRoot(document.getElementById("root")!).render(
  <main className={multiple ? "acceptance multiple" : "acceptance"}>
    <button id="host-control">Host control</button>
    {controllers.slice(0, multiple ? 2 : 1).map((controller, index) => (
      <section key={index} className="instance">
        <ReactEditorShell
          controller={controller}
          materials={createDemoMaterials("host-hvac")}
          mode={mode}
          theme={index ? "dark" : "light"}
          accentColor={index ? "#087e72" : "#3155ff"}
        />
      </section>
    ))}
  </main>,
);
Object.assign(window, {
  shellAcceptance: {
    documents: () => controllers.map((controller) => controller.getSnapshot().document),
    selection: () => controllers.map((controller) => [...controller.getSnapshot().selectedNodeIds]),
    stages: () => Konva.stages.filter((stage) => stage.container().isConnected),
  },
});
