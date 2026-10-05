import { createAgentWorkspaceFixture } from "../../../test-support/agentWorkspaceFixture";
import { createApp, h, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import Konva from "konva";
import {
  EditorShell,
  createEditorStore,
  type EditorModeType,
  type BindingValues,
  type EditorDocument,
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
  if (query.has("runtime")) {
    document.nodes[0]!.businessData = {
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
  store.resetDocument(document, "test");
  return store;
});
const mode = ref((query.get("mode") ?? "edit") as EditorModeType);
const multiple = query.has("multiple");
const agents = ["agent-a", "agent-b"].map((id) => createAgentWorkspaceFixture<EditorDocument>(id));
const bindingValues = ref<BindingValues>({ "probe:value": -1, "probe:host": 7 });
createApp({
  render: () =>
    h("main", { class: multiple ? "acceptance multiple" : "acceptance" }, [
      h("button", { id: "host-control" }, "Host control"),
      ...stores.slice(0, multiple ? 2 : 1).map((store, index) =>
        h("section", { class: "instance" }, [
          h(EditorShell, {
            storeId: store.$id,
            materials: createProcessTopologyMaterials(),
            mode: mode.value,
            agent: query.has("agent") ? agents[index]!.config : undefined,
            bindingValues: bindingValues.value,
            theme: index || query.has("dark") ? "dark" : "light",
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
    agents,
    revisions: () => stores.map((store) => store.documentRevision),
    setMode: (value: EditorModeType) => {
      mode.value = value;
    },
    setBindingValues: (values: BindingValues) => {
      bindingValues.value = values;
    },
    select: (ids: string[]) => stores[0]!.setSelectedNodeIds(ids),
    replaceDocument: (document: EditorDocument) => stores[0]!.resetDocument(document, "test"),
    documents: () => stores.map((store) => store.exportDocument()),
    history: () => stores.map((store) => store.getResolvedHistoryTargets()),
    selection: () => stores.map((store) => [...store.selectedNodeIds]),
    stages: () => Konva.stages.filter((stage) => stage.container().isConnected),
  },
});
