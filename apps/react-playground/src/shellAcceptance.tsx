import { createAgentWorkspaceFixture } from "../../../test-support/agentWorkspaceFixture";
import { createRoot } from "react-dom/client";
import Konva from "konva";
import {
  ReactEditorShell,
  createEditorController,
  type ReactEditorShellPanels,
} from "@ek-aiot/2d-editor-react-packaged";
import {
  createEmptyDataSources,
  type BindingValues,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type EditorDocument,
  type EditorModeType,
} from "@ek-aiot/2d-editor-core";
import "@ek-aiot/2d-editor-react-packaged/style.css";
import { createSampleDocument } from "./sampleDocument";
import "./shellAcceptance.css";
import { createDemoMaterials } from "./demoMaterials";

const query = new URLSearchParams(location.search);
const sample = createSampleDocument();
sample.canvas.sizeMode = "fixed";
if (query.has("empty")) {
  sample.nodes = [];
  sample.topologicalConnections = [];
  sample.dataSources = createEmptyDataSources();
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
            dataRequestExecutor={dataRequestExecutor}
            dataCredentials={acceptanceDataCredentials}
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
