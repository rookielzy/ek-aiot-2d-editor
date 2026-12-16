import type { ReactEditorAgentConfigInput } from "@ek-aiot/2d-editor-react";
import {
  EditorLayout,
  EditorMode,
  type BindingValues,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type DocumentChangeEvent,
  type EditorDocument,
  type ResolveUnderlaySrc,
  type UnderlayRenderer,
  type UploadUnderlay,
} from "@ek-aiot/2d-editor-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

type CapturedShellProps = {
  initialDocument?: EditorDocument;
  mode?: string;
  layout?: string;
  hotkeys?: boolean;
  bindingValues?: BindingValues;
  dataRequestExecutor?: DataRequestExecutor | null;
  dataCredentials?: readonly DataCredentialDescriptor[];
  dataAuthRevision?: number | string;
  connectionPortCatalog?: {
    categories: Array<{ id: string; label: string }>;
    media: Array<{ id: string; label: string }>;
  };
  materials?: Array<{ type: string }>;
  materialMergeStrategy?: string;
  underlayRenderer?: UnderlayRenderer;
  uploadUnderlay?: UploadUnderlay;
  resolveUnderlaySrc?: ResolveUnderlaySrc;
  agent?: ReactEditorAgentConfigInput | null;
  onDocumentChange?: (event: DocumentChangeEvent) => void;
};

const capturedShellProps: CapturedShellProps[] = [];

vi.mock("@ek-aiot/2d-editor-react", () => ({
  MaterialMergeStrategy: {
    APPEND: "append",
    REPLACE: "replace",
  },
  ReactEditorShell: (props: CapturedShellProps) => {
    capturedShellProps.push(props);
    return (
      <div
        data-testid="mock-react-shell"
        data-mode={props.mode}
        data-layout={props.layout ?? "auto"}
        data-hotkeys={String(props.hotkeys)}
      />
    );
  },
}));

import { App } from "../App";
import { createSampleDocument } from "../sampleDocument";

function lastShellProps(): CapturedShellProps {
  const props = capturedShellProps.at(-1);
  if (!props) throw new Error("ReactEditorShell was not rendered");
  return props;
}

async function renderApp(): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(<App />);
  });

  return { container, root };
}

function getByTestId(container: HTMLElement, testId: string): HTMLElement {
  const element = container.querySelector(`[data-testid="${testId}"]`);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing ${testId}`);
  return element;
}

function setNativeValue(element: HTMLInputElement | HTMLSelectElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(element.constructor.prototype, "value");
  descriptor?.set?.call(element, value);
}

async function changeControl(container: HTMLElement, testId: string, value: string): Promise<void> {
  const element = getByTestId(container, testId);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement)) {
    throw new Error(`${testId} is not a form control`);
  }

  await act(async () => {
    setNativeValue(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function clickControl(container: HTMLElement, testId: string): Promise<void> {
  const element = getByTestId(container, testId);
  await act(async () => {
    element.click();
  });
}

async function openControlsDrawer(container: HTMLElement): Promise<void> {
  await clickControl(container, "open-controls-drawer");
}

beforeEach(() => {
  capturedShellProps.length = 0;
});

describe("react playground App host wiring", () => {
  it("mounts one ReactEditorShell with sample data and default edit/full controls", async () => {
    const { container, root } = await renderApp();
    const props = lastShellProps();

    expect(getByTestId(container, "open-controls-drawer").textContent).toContain("Playground 控制");
    await openControlsDrawer(container);

    expect(container.querySelectorAll('[data-testid="mock-react-shell"]')).toHaveLength(1);
    expect(props.initialDocument?.nodes.length).toBe(createSampleDocument().nodes.length);
    expect(props.mode).toBe(EditorMode.EDIT);
    expect(props.layout).toBeUndefined();
    expect(props.hotkeys).toBe(true);
    expect(props.materialMergeStrategy).toBe("append");
    expect(props.materials?.map((material) => material.type)).toEqual([
      "react_pump",
      "react_sensor",
    ]);
    expect(props.connectionPortCatalog).toEqual({
      categories: [{ id: "process-piping", label: "工艺管道" }],
      media: [
        { id: "water", label: "水" },
        { id: "steam", label: "蒸汽" },
      ],
    });
    expect(props.bindingValues?.["AHU-1:temp_in"]).toBe(22.4);
    expect(props.dataRequestExecutor).toBeTypeOf("function");
    expect(props.dataCredentials?.map((item) => item.ref)).toEqual([
      "local-bearer",
      "local-api-key",
    ]);
    expect(props.dataAuthRevision).toBe(0);
    expect(props.underlayRenderer?.open).toBeTypeOf("function");
    expect(
      props.agent && typeof props.agent === "object" ? props.agent.documentRef : undefined,
    ).toBe("react-playground-document-main");
    expect(
      props.agent && typeof props.agent === "object"
        ? props.agent.transport?.sendCommand
        : undefined,
    ).toBeTypeOf("function");
    expect(getByTestId(container, "resolved-layout").textContent).toContain(EditorLayout.FULL);

    await act(async () => root.unmount());
  });

  it("passes display mode to the shell and updates the resolved layout indicator", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);

    await changeControl(container, "mode-control", EditorMode.DISPLAY);

    expect(lastShellProps().mode).toBe(EditorMode.DISPLAY);
    expect(lastShellProps().layout).toBeUndefined();
    expect(getByTestId(container, "resolved-layout").textContent).toContain(
      EditorLayout.CANVAS_ONLY,
    );

    await act(async () => root.unmount());
  });

  it("toggles bindingValues between populated values and an empty object", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);

    await clickControl(container, "binding-toggle");

    expect(lastShellProps().bindingValues).toEqual({});

    await clickControl(container, "binding-toggle");

    expect(lastShellProps().bindingValues?.["LOOP-1:flow"]).toBe(true);

    await act(async () => root.unmount());
  });

  it("passes selected host materials and merge strategy to the shell", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);

    await changeControl(container, "material-preset", "host-sensors");
    await changeControl(container, "material-strategy", "replace");

    expect(lastShellProps().materials?.map((material) => material.type)).toEqual(["react_sensor"]);
    expect(lastShellProps().materialMergeStrategy).toBe("replace");

    await act(async () => root.unmount());
  });

  it("disables hotkeys without unmounting the shell", async () => {
    const { container, root } = await renderApp();
    const initialRenderCount = capturedShellProps.length;
    await openControlsDrawer(container);

    await clickControl(container, "hotkeys-toggle");

    expect(lastShellProps().hotkeys).toBe(false);
    expect(capturedShellProps.length).toBeGreaterThan(initialRenderCount);
    expect(container.querySelectorAll('[data-testid="mock-react-shell"]')).toHaveLength(1);

    await act(async () => root.unmount());
  });

  it("resets document status to the known sample scenario without a page reload", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);
    const changedDoc = createSampleDocument();
    changedDoc.nodes.push({
      ...changedDoc.nodes[0]!,
      id: "extra-node",
      name: "Extra Node",
    });

    await act(async () => {
      lastShellProps().onDocumentChange?.({
        kind: "command",
        operation: "execute",
        commandType: "node.add-from-material",
        revision: 4,
        document: changedDoc,
      });
    });

    expect(getByTestId(container, "document-status").textContent).toContain("nodes: 5");
    expect(getByTestId(container, "document-status").textContent).toContain(
      "source: execute:node.add-from-material",
    );

    await act(async () => {
      lastShellProps().onDocumentChange?.({
        kind: "lifecycle",
        lifecycleType: "replace",
        reason: "host-import",
        revision: 5,
        document: changedDoc,
      });
    });
    expect(getByTestId(container, "document-status").textContent).toContain(
      "source: replace:host-import",
    );

    await clickControl(container, "reset-sample");

    expect(lastShellProps().initialDocument?.nodes.length).toBe(
      createSampleDocument().nodes.length,
    );
    expect(getByTestId(container, "document-status").textContent).toContain("nodes: 4");
    expect(getByTestId(container, "document-status").textContent).toContain("source: reset");

    await clickControl(container, "add-demo-data-source");
    expect(lastShellProps().initialDocument?.dataSources.connections["local-iot-mock"]).toEqual(
      expect.objectContaining({
        name: "Local IoT Mock",
        deviceEndpoints: expect.objectContaining({
          deviceList: expect.objectContaining({ path: "/api/devices" }),
          deviceRealtime: expect.objectContaining({ path: "/api/devices/realtime" }),
        }),
      }),
    );

    await clickControl(container, "bump-auth-revision");
    expect(lastShellProps().dataAuthRevision).toBe(1);

    await act(async () => root.unmount());
  });

  it("uses the HTTP Agent transport when VITE_AGENT_SERVER_URL is configured", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      Response.json({
        protocolVersion: 2,
        toolCatalogVersion: 4,
        capabilities: {
          rawReasoning: true,
          thinking: {
            supportedModes: ["enabled", "disabled"],
            supportedEfforts: ["low", "high", "max"],
            defaultMode: "enabled",
            defaultEffort: "high",
          },
        },
      }),
    );
    vi.stubEnv("VITE_AGENT_SERVER_URL", "/api/agent/v1");
    try {
      const { root } = await renderApp();
      const agent = lastShellProps().agent;
      expect(agent && typeof agent === "object" ? agent.documentRef : undefined).toBe(
        "react-playground-document-main",
      );
      await agent?.transport?.negotiateCapabilities({
        supportedProtocolVersions: [1, 2],
        toolCatalogVersion: 4,
      });
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/agent/v1/capabilities",
        expect.objectContaining({ headers: { accept: "application/json" } }),
      );
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllEnvs();
      fetchSpy.mockRestore();
    }
  });
});
