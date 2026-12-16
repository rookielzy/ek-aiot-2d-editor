import { createAgentWorkspaceFixture } from "../../../test-support/agentWorkspaceFixture";
import { createApp, h, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import Konva from "konva";
import {
  EditorShell,
  createEditorStore,
  createEmptyDataSources,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type EditorModeType,
  type BindingValues,
  type EditorDocument,
  type EditorShellContext,
  type EditorShellPanels,
} from "@ek-aiot/2d-editor-packaged";
import "@ek-aiot/2d-editor-packaged/style.css";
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
    document.dataSources = createEmptyDataSources();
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
const acceptanceDataCredentials: readonly DataCredentialDescriptor[] = [
  { ref: "acceptance-bearer", label: "Acceptance Bearer", available: true },
  { ref: "acceptance-api-key", label: "Acceptance API Key", available: true },
];
const acceptanceCredentialSecrets: Readonly<Record<string, string>> = {
  "acceptance-bearer": "local-fixture-token",
  "acceptance-api-key": "local-fixture-key",
};
function createBrowserFetchExecutor(): DataRequestExecutor {
  return async (request) => {
    const headers: Record<string, string> = { ...request.headers };
    if (request.auth.kind === "bearer") {
      const secret = acceptanceCredentialSecrets[request.auth.credentialRef];
      if (secret) headers.Authorization = `Bearer ${secret}`;
    } else if (request.auth.kind === "api-key") {
      const secret = acceptanceCredentialSecrets[request.auth.credentialRef];
      if (secret) headers[request.auth.headerName] = secret;
    }
    let body: string | undefined;
    if (request.body !== null) {
      body = JSON.stringify(request.body);
      if (!Object.keys(headers).some((name) => name.toLowerCase() === "content-type")) {
        headers["Content-Type"] = "application/json";
      }
    }
    const response = await fetch(request.url, {
      method: request.method,
      headers,
      body,
      signal: request.signal,
    });
    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      responseHeaders[name] = value;
    });
    return {
      status: response.status,
      body: await response.text(),
      contentType: response.headers.get("content-type"),
      headers: responseHeaders,
    };
  };
}
const dataRequestExecutor = createBrowserFetchExecutor();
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
              dataRequestExecutor,
              dataCredentials: acceptanceDataCredentials,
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
