import { createApp, h } from "vue";
import { createPinia, setActivePinia } from "pinia";
import Konva from "konva";
import {
  EditorShell,
  createEditorStore,
  type EditorModeType,
} from "../../../packages/editor/dist/index.js";
import "../../../packages/editor/dist/style.css";
import { createTopologyFixtureDocument, createProcessTopologyMaterials } from "./topologyFixtures";
import "./shellAcceptance.css";

const query = new URLSearchParams(location.search);
const pinia = createPinia();
setActivePinia(pinia);
const stores = ["acceptance-a", "acceptance-b"].map((id) => {
  const store = createEditorStore(id)();
  const document = createTopologyFixtureDocument("pump-tank");
  document.canvas.sizeMode = "fixed";
  document.canvas.fixedSize = { width: 1280, height: 720 };
  store.resetDocument(document, "test");
  return store;
});
const mode = (query.get("mode") ?? "edit") as EditorModeType;
const multiple = query.has("multiple");
createApp({
  render: () =>
    h("main", { class: multiple ? "acceptance multiple" : "acceptance" }, [
      h("button", { id: "host-control" }, "Host control"),
      ...stores.slice(0, multiple ? 2 : 1).map((store, index) =>
        h("section", { class: "instance" }, [
          h(EditorShell, {
            storeId: store.$id,
            materials: createProcessTopologyMaterials(),
            mode,
            theme: index ? "dark" : "light",
            accentColor: index ? "#087e72" : "#3155ff",
          }),
        ]),
      ),
    ]),
})
  .use(pinia)
  .mount("#app");
Object.assign(window, {
  shellAcceptance: {
    documents: () => stores.map((store) => store.exportDocument()),
    selection: () => stores.map((store) => [...store.selectedNodeIds]),
    stages: () => Konva.stages.filter((stage) => stage.container().isConnected),
  },
});
