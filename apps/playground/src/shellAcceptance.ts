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
  type EditorShellContext,
  type EditorShellPanels,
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
  if (query.has("empty")) {
    document.nodes = [];
    document.topologicalConnections = [];
    document.runtimeDatasets = [];
  }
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
const hostCalls = [0, 0];
const panels = ref<EditorShellPanels>({});
const extension = (context: EditorShellContext) =>
  h(
    "button",
    {
      disabled: !context.editable || !context.selectedNodes.length,
      onClick: () =>
        context.edit((store) =>
          store.setNodesName({ targetIds: context.selectedNodeIds, name: "Host name" }),
        ),
    },
    context.locale === "en-US" ? "Host rename" : "宿主重命名",
  );
const bindingValues = ref<BindingValues>({ "probe:value": -1, "probe:host": 7 });
createApp({
  render: () =>
    h("main", { class: multiple ? "acceptance multiple" : "acceptance" }, [
      h("form", { id: "host-controls", onSubmit: (event: Event) => event.preventDefault() }, [
        h("button", { id: "host-control", type: "button" }, "Host control"),
        h("input", { "aria-label": "Host input", placeholder: "Host input" }),
        h("select", { "aria-label": "Host select" }, [h("option", "Host option")]),
      ]),
      ...stores.slice(0, multiple ? 2 : 1).map((store, index) =>
        h("section", { class: "instance" }, [
          h(
            EditorShell,
            {
              panels: query.has("extensions") ? panels.value : undefined,
              "onUpdate:panels": (value: EditorShellPanels) => {
                panels.value = value;
              },
              locale: query.has("extensions") && index ? "en-US" : "zh-CN",
              toolbarActions: query.has("extensions")
                ? [
                    {
                      id: "publish",
                      label: index ? "Host publish" : "宿主发布",
                      disabled: (context: EditorShellContext) => !context.selectedNodes.length,
                      onInvoke: () => {
                        hostCalls[index]! += 1;
                      },
                    },
                  ]
                : undefined,
              storeId: store.$id,
              materials: createProcessTopologyMaterials(),
              mode: mode.value,
              layout: query.has("canvas-only") ? "canvas-only" : undefined,
              agent: query.has("agent") ? agents[index]!.config : undefined,
              bindingValues: bindingValues.value,
              theme: index || query.has("dark") ? "dark" : "light",
              accentColor: index ? "#087e72" : "#3155ff",
            },
            query.has("extensions") ? { propertiesExtension: extension } : undefined,
          ),
        ]),
      ),
    ]),
})
  .use(pinia)
  .mount("#app");
Object.assign(window, {
  shellAcceptance: {
    agents,
    hostCalls,
    setPanels: (value: EditorShellPanels) => {
      panels.value = value;
    },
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
