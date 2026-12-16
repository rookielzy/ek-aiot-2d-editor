import {
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  createStage,
  type DataCredentialDescriptor,
  type DataRequestDescriptor,
  type DataRequestExecutor,
  type DataResponseDescriptor,
  type EditorDocument,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";

function createMockStageHandle(): StageHandle {
  return {
    stage: {} as StageHandle["stage"],
    setMode: vi.fn(),
    setTool: vi.fn(),
    setSize: vi.fn(),
    setCanvasConfig: vi.fn(),
    setSnappingConfig: vi.fn(),
    setNodes: vi.fn(),
    setTopologicalConnections: vi.fn(),
    setSelection: vi.fn(),
    setConnectionPortContext: vi.fn(),
    setConnectionPortClarification: vi.fn(),
    setConnectionPortEditTarget: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    cancelActivePreview: vi.fn(),
    destroy: vi.fn(),
  };
}

function createNode(id: string, name: string): NodeInstance {
  return {
    id,
    type: "rect",
    name,
    visual: {
      x: 10,
      y: 20,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createDoc(nodes: NodeInstance[] = []): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes,
    dataSources: createEmptyDataSources(),
  };
}

async function mountShell(
  options: {
    doc?: EditorDocument;
    executor?: DataRequestExecutor | null;
    credentials?: readonly DataCredentialDescriptor[];
    locale?: "zh-CN" | "en-US";
  } = {},
) {
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());
  const controller = createEditorController({
    initialDocument: options.doc ?? createDoc([createNode("n1", "Pump A")]),
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  await act(async () => {
    root.render(
      <ReactEditorShell
        controller={controller}
        locale={options.locale}
        dataRequestExecutor={options.executor}
        dataCredentials={options.credentials}
      />,
    );
  });

  async function click(element: Element | null): Promise<void> {
    if (!(element instanceof HTMLElement)) throw new Error("Missing clickable element");
    await act(async () => {
      element.click();
    });
  }

  async function setInput(input: HTMLInputElement, value: string): Promise<void> {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  async function setSelect(select: HTMLSelectElement, value: string): Promise<void> {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(
        select,
        value,
      );
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  const currentOptions = { ...options };
  async function rerender(
    next: Partial<Pick<typeof options, "executor" | "credentials" | "locale">>,
  ): Promise<void> {
    Object.assign(currentOptions, next);
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          locale={currentOptions.locale}
          dataRequestExecutor={currentOptions.executor}
          dataCredentials={currentOptions.credentials}
        />,
      );
    });
  }

  async function dispose(): Promise<void> {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  }

  return { container, controller, root, rerender, click, setInput, setSelect, dispose };
}

beforeEach(() => {
  vi.mocked(createStage).mockReset();
});

describe("DataSourcesPanel, DataConnectionForm and DataQueryTester", () => {
  it("supports create, validation, dirty-draft discard, search, duplicate, referenced delete lock, and undo", async () => {
    const credentials: DataCredentialDescriptor[] = [
      { ref: "cred-plant", label: "Plant Token", available: true },
      { ref: "cred-expired", label: "Expired Key", available: false },
    ];
    const ui = await mountShell({ credentials, locale: "en-US" });
    try {
      // Open left panel data view via rail icon
      const railToggle = ui.container.querySelector<HTMLButtonElement>(
        '[data-shell-toggle="data"]',
      );
      expect(railToggle).not.toBeNull();
      await ui.click(railToggle);
      expect(ui.container.textContent).toContain("No connections yet");

      // Click New connection -> native <dialog> mounted INSIDE shell root (not body)
      const newBtn = [...ui.container.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "New connection",
      )!;
      await ui.click(newBtn);

      const shellRoot = ui.container.querySelector(".ek-editor-react")!;
      const dialog = shellRoot.querySelector<HTMLDialogElement>('dialog[role="dialog"]')!;
      expect(dialog).not.toBeNull();
      expect(shellRoot.contains(dialog)).toBe(true);

      // Submit empty form -> field alerts & focus first invalid field
      const saveBtn = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Save connection",
      )!;
      await ui.click(saveBtn);
      const nameInput = dialog.querySelector<HTMLInputElement>(
        'input[aria-label="Connection name"]',
      )!;
      expect(nameInput.getAttribute("aria-invalid")).toBe("true");
      expect(dialog.querySelectorAll('[role="alert"]').length).toBeGreaterThan(0);
      expect(document.activeElement).toBe(nameInput);

      // Fill valid fields with API key auth + public header + custom timeout
      await ui.setInput(nameInput, "Plant Telemetry");
      const urlInput = dialog.querySelector<HTMLInputElement>('input[aria-label="Service URL"]')!;
      await ui.setInput(urlInput, "https://telemetry.example.com/v1");
      const timeoutInput = dialog.querySelector<HTMLInputElement>(
        'input[aria-label="Timeout (seconds)"]',
      )!;
      await ui.setInput(timeoutInput, "12.5");
      const authSelect = dialog.querySelector<HTMLSelectElement>(
        'select[aria-label="Authentication"]',
      )!;
      await ui.setSelect(authSelect, "api-key");
      const headerNameInput = dialog.querySelector<HTMLInputElement>(
        'input[aria-label="API key header name"]',
      )!;
      await ui.setInput(headerNameInput, "X-Plant-Key");
      const credSelect = dialog.querySelector<HTMLSelectElement>(
        'select[aria-label="Credential"]',
      )!;
      await ui.setSelect(credSelect, "cred-plant");

      // Add a public header
      const addHeaderBtn = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Add header",
      )!;
      await ui.click(addHeaderBtn);
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header name 1"]')!,
        "X-Site",
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header value 1"]')!,
        "north",
      );

      // Try cancelling dirty draft -> opens alertdialog & marks form inert
      const cancelBtn = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Cancel",
      )!;
      await ui.click(cancelBtn);
      const alertDialog = dialog.querySelector<HTMLElement>('[role="alertdialog"]')!;
      expect(alertDialog).not.toBeNull();
      expect(alertDialog.textContent).toContain("Discard unsaved changes?");

      // Escape dismisses alertdialog back to editing
      await act(async () => {
        dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      expect(dialog.querySelector('[role="alertdialog"]')).toBeNull();

      // Save connection
      await ui.click(saveBtn);
      expect(shellRoot.querySelector('dialog[role="dialog"]')).toBeNull();
      expect(ui.container.textContent).toContain("Connection saved. Undo to discard.");
      expect(ui.container.querySelector(".ek-editor-react__rail-badge")?.textContent).toBe("1");

      const connections = Object.values(ui.controller.exportDocument().dataSources.connections);
      expect(connections).toHaveLength(1);
      expect(connections[0]).toMatchObject({
        name: "Plant Telemetry",
        baseUrl: "https://telemetry.example.com/v1",
        timeoutMs: 12500,
        auth: { kind: "api-key", credentialRef: "cred-plant", headerName: "X-Plant-Key" },
        headers: { "X-Site": "north" },
      });

      // Duplicate connection
      const dupBtn = ui.container.querySelector<HTMLButtonElement>(
        'button[aria-label="Duplicate Plant Telemetry"]',
      )!;
      await ui.click(dupBtn);
      expect(Object.keys(ui.controller.exportDocument().dataSources.connections)).toHaveLength(2);
      expect(ui.container.textContent).toContain("Duplicated as Plant Telemetry copy.");

      // Search filters connections
      const searchInput = ui.container.querySelector<HTMLInputElement>(
        'input[aria-label="Search connections"]',
      )!;
      await ui.setInput(searchInput, "unmatched-query");
      expect(ui.container.textContent).toContain("No matching connections. Adjust the search.");
      await ui.setInput(searchInput, "copy");
      expect(ui.container.textContent).toContain("1/2");
      await ui.setInput(searchInput, "");

      // Configure endpoints and bind node -> Delete button disabled with tooltip + inline reason
      const connId = connections[0]!.id;
      await act(async () => {
        ui.controller.actions.saveDataDeviceEndpoint({
          connectionId: connId,
          kind: "deviceList",
          request: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        });
        ui.controller.actions.saveDataDeviceEndpoint({
          connectionId: connId,
          kind: "deviceRealtime",
          request: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
        });
        ui.controller.actions.setNodeDeviceBinding({
          nodeId: "n1",
          connectionId: connId,
          deviceId: "pump-01",
        });
      });

      const deleteReferencedBtn = ui.container.querySelector<HTMLButtonElement>(
        'button[aria-label="Delete Plant Telemetry"]',
      )!;
      expect(deleteReferencedBtn.disabled).toBe(true);
      expect(deleteReferencedBtn.title).toContain(
        "Remove the device bindings using this data source first.",
      );
      expect(ui.container.textContent).toContain("Applied to Pump A");

      // Delete unreferenced duplicate connection & undo restores it
      const deleteCopyBtn = ui.container.querySelector<HTMLButtonElement>(
        'button[aria-label="Delete Plant Telemetry copy"]',
      )!;
      expect(deleteCopyBtn.disabled).toBe(false);
      await ui.click(deleteCopyBtn);
      expect(Object.keys(ui.controller.exportDocument().dataSources.connections)).toHaveLength(1);
      await act(async () => {
        ui.controller.actions.undo();
      });
      expect(Object.keys(ui.controller.exportDocument().dataSources.connections)).toHaveLength(2);
    } finally {
      await ui.dispose();
    }
  });

  it("preserves orphaned credentialRef when editing an existing connection", async () => {
    const ui = await mountShell({ credentials: [], locale: "en-US" });
    try {
      await act(async () => {
        ui.controller.actions.createDataConnection({
          connection: {
            id: "conn-orphan",
            name: "Legacy Auth",
            baseUrl: "https://orphan.example.com",
            auth: { kind: "bearer", credentialRef: "deleted-host-cred" },
            headers: {},
            timeoutMs: 5000,
          },
        });
      });
      await ui.click(ui.container.querySelector('[data-shell-toggle="data"]'));
      expect(ui.container.textContent).toContain("Missing credential: deleted-host-cred");

      await ui.click(ui.container.querySelector('button[aria-label="Edit Legacy Auth"]'));
      const dialog = ui.container.querySelector<HTMLDialogElement>('dialog[role="dialog"]')!;
      const credSelect = dialog.querySelector<HTMLSelectElement>(
        'select[aria-label="Credential"]',
      )!;
      expect(credSelect.value).toBe("deleted-host-cred");

      // Edit only name and save -> orphaned credentialRef stays preserved
      const nameInput = dialog.querySelector<HTMLInputElement>(
        'input[aria-label="Connection name"]',
      )!;
      await ui.setInput(nameInput, "Legacy Auth Renamed");
      await ui.click(
        [...dialog.querySelectorAll("button")].find(
          (b) => b.textContent?.trim() === "Save connection",
        )!,
      );
      expect(ui.controller.exportDocument().dataSources.connections["conn-orphan"]?.auth).toEqual({
        kind: "bearer",
        credentialRef: "deleted-host-cred",
      });
    } finally {
      await ui.dispose();
    }
  });

  it("tests DataQueryTester method transitions, save-before-test, POST readOnly guard, run/cancel, contract errors, and auto-close", async () => {
    const pending: { resolve: ((res: DataResponseDescriptor) => void) | null } = { resolve: null };
    const seenRequests: DataRequestDescriptor[] = [];
    const executor: DataRequestExecutor = vi.fn((request) => {
      seenRequests.push(request);
      if (request.url.includes("/slow")) {
        return new Promise<DataResponseDescriptor>((resolve) => {
          pending.resolve = resolve;
        });
      }
      if (request.url.includes("/invalid")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ deviceId: "pump-1" }]),
        };
      }
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ deviceId: "pump-1", deviceName: "Pump 1" }]),
      };
    });

    const ui = await mountShell({ executor, locale: "en-US" });
    try {
      await act(async () => {
        ui.controller.actions.createDataConnection({
          connection: {
            id: "conn-1",
            name: "Main API",
            baseUrl: "https://iot.example.com/api",
            auth: { kind: "none" },
            headers: {},
            timeoutMs: 10_000,
          },
        });
      });

      await ui.click(ui.container.querySelector('[data-shell-toggle="data"]'));
      await ui.click(
        ui.container.querySelector('button[aria-label="Configure device list for Main API"]'),
      );
      const dialog = ui.container.querySelector<HTMLDialogElement>('dialog[role="dialog"]')!;
      expect(dialog).not.toBeNull();

      // Switch GET -> POST: readOnly resets to false and requires explicit confirmation
      const methodSelect = dialog.querySelector<HTMLSelectElement>('select[aria-label="Method"]')!;
      await ui.setSelect(methodSelect, "POST");
      const readOnlyCheck = dialog.querySelector<HTMLInputElement>(
        'input[aria-label="I confirm this POST only reads data"]',
      )!;
      expect(readOnlyCheck.checked).toBe(false);

      // Add a body parameter, then switch POST -> GET -> body location resets to "auto"
      await ui.click(
        [...dialog.querySelectorAll("button")].find(
          (b) => b.textContent?.trim() === "Add parameter",
        )!,
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Parameter 1 name"]')!,
        "site",
      );
      const locationSelect = dialog.querySelector<HTMLSelectElement>(
        'select[aria-label="Parameter 1 location"]',
      )!;
      await ui.setSelect(locationSelect, "body");
      expect(locationSelect.value).toBe("body");

      await ui.setSelect(methodSelect, "GET");
      expect(locationSelect.value).toBe("auto");

      // Configure default value (useDefault starts enabled) + session override
      const useDefaultCheck = dialog.querySelector<HTMLInputElement>(
        'input[aria-label="Use default for parameter 1"]',
      )!;
      expect(useDefaultCheck.checked).toBe(true);
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Parameter 1 default"]')!,
        "south",
      );
      await ui.click(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Override parameter 1"]')!,
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Parameter 1 test value"]')!,
        "north",
      );

      // Set path & verify live preview reflects override
      const pathInput = dialog.querySelector<HTMLInputElement>('input[aria-label="Request path"]')!;
      await ui.setInput(pathInput, "/devices");
      expect(dialog.textContent).toContain("https://iot.example.com/api/devices?site=north");

      // Save endpoint BEFORE running any test -> succeeds and persists default (not override)
      await ui.click(
        [...dialog.querySelectorAll("button")].find(
          (b) => b.textContent?.trim() === "Save endpoint",
        )!,
      );
      expect(dialog.textContent).toContain("Endpoint saved.");
      expect(
        ui.controller.exportDocument().dataSources.connections["conn-1"]?.deviceEndpoints
          ?.deviceList,
      ).toMatchObject({
        method: "GET",
        readOnly: true,
        path: "/devices",
        parameters: [{ name: "site", type: "string", defaultValue: "south", location: "auto" }],
      });

      // Run request -> renders result summary, HTTP status, JSON body, and record count
      const runBtn = [...dialog.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Run request",
      )!;
      await ui.click(runBtn);
      await act(async () => {
        await Promise.resolve();
      });
      expect(dialog.textContent).toContain("Success");
      expect(dialog.textContent).toContain("1 records");
      expect(dialog.textContent).toContain("Session only");
      expect(dialog.textContent).toContain("Pump 1");

      // Contract validation failure shows exact JSON path
      await ui.setInput(pathInput, "/invalid");
      await ui.click(runBtn);
      await act(async () => {
        await Promise.resolve();
      });
      expect(dialog.textContent).toContain("Failed");
      expect(dialog.textContent).toContain("$[0].deviceName");

      // Cancel in-flight request
      await ui.setInput(pathInput, "/slow");
      await ui.click(runBtn);
      const cancelReqBtn = [...dialog.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Cancel request",
      )!;
      expect(cancelReqBtn).toBeDefined();
      await ui.click(cancelReqBtn);
      expect(dialog.textContent).toContain("Cancelled");
      expect(seenRequests.at(-1)?.signal.aborted).toBe(true);
      pending.resolve?.({ status: 200, contentType: "application/json", body: "[]" });

      // Deleting parent connection auto-closes tester modal
      await act(async () => {
        ui.controller.actions.deleteDataConnection({ connectionId: "conn-1" });
      });
      expect(ui.container.querySelector('dialog[role="dialog"]')).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("reacts immediately to dynamic dataCredentials updates, focuses credential select on credential-required, and auto-closes edit modal on external delete", async () => {
    const ui = await mountShell({ credentials: [], locale: "en-US" });
    try {
      await act(async () => {
        ui.controller.actions.createDataConnection({
          connection: {
            id: "conn-cred",
            name: "Secured API",
            baseUrl: "https://secured.example.com",
            auth: { kind: "bearer", credentialRef: "cred-live" },
            headers: {},
            timeoutMs: 5000,
          },
        });
      });
      await ui.click(ui.container.querySelector('[data-shell-toggle="data"]'));
      expect(ui.container.textContent).toContain("Missing credential: cred-live");

      // Updating dataCredentials prop clears missing-credential state reactively without remount
      await ui.rerender({
        credentials: [{ ref: "cred-live", label: "Live Plant Token", available: true }],
      });
      expect(ui.container.textContent).toContain("Credential: Live Plant Token");
      expect(ui.container.textContent).not.toContain("Missing credential: cred-live");

      // Open Edit dialog -> credential select shows the new live credential
      await ui.click(ui.container.querySelector('button[aria-label="Edit Secured API"]'));
      const dialog = ui.container.querySelector<HTMLDialogElement>('dialog[role="dialog"]')!;
      const credSelect = dialog.querySelector<HTMLSelectElement>(
        'select[aria-label="Credential"]',
      )!;
      expect(credSelect.value).toBe("cred-live");
      expect(credSelect.textContent).toContain("Live Plant Token");

      // Clearing credential while bearer auth is active -> focuses credential select on submit
      await ui.setSelect(credSelect, "");
      const saveBtn = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Save connection",
      )!;
      await ui.click(saveBtn);
      expect(document.activeElement).toBe(credSelect);

      // External deletion auto-closes the open edit modal
      await act(async () => {
        ui.controller.actions.deleteDataConnection({ connectionId: "conn-cred" });
      });
      expect(ui.container.querySelector('dialog[role="dialog"]')).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("rejects exact-duplicate public headers and __proto__ headers in DataConnectionForm", async () => {
    const ui = await mountShell({ locale: "en-US" });
    try {
      await ui.click(ui.container.querySelector('[data-shell-toggle="data"]'));
      const newBtn = [...ui.container.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "New connection",
      )!;
      await ui.click(newBtn);

      const dialog = ui.container.querySelector<HTMLDialogElement>('dialog[role="dialog"]')!;
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Connection name"]')!,
        "Header Guard",
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Service URL"]')!,
        "https://headers.example.com",
      );

      const addHeaderBtn = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Add header",
      )!;
      await ui.click(addHeaderBtn);
      await ui.click(addHeaderBtn);
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header name 1"]')!,
        "X-Site",
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header value 1"]')!,
        "north",
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header name 2"]')!,
        "X-Site",
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header value 2"]')!,
        "south",
      );

      const saveBtn = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Save connection",
      )!;
      await ui.click(saveBtn);
      expect(ui.container.querySelector('dialog[role="dialog"]')).not.toBeNull();
      expect(dialog.textContent).toContain("Connection headers are invalid.");
      expect(Object.keys(ui.controller.exportDocument().dataSources.connections)).toHaveLength(0);

      // Remove second header and test __proto__ header rejection via core validation
      await ui.click(dialog.querySelector('button[aria-label="Remove header 2"]'));
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header name 1"]')!,
        "__proto__",
      );
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Header value 1"]')!,
        "polluted",
      );
      await ui.click(saveBtn);
      expect(ui.container.querySelector('dialog[role="dialog"]')).not.toBeNull();
      expect(dialog.textContent).toContain("Connection headers are invalid.");
      expect(Object.keys(ui.controller.exportDocument().dataSources.connections)).toHaveLength(0);
    } finally {
      await ui.dispose();
    }
  });

  it("feeds edit-time DataQueryTester deviceRealtime responses into ObservedBindingIndex", async () => {
    const executor: DataRequestExecutor = vi.fn(async () => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          deviceId: "observed-pump",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [{ key: "pressure", desc: "Pressure", valueType: "number", value: 4.2 }],
        },
      ]),
    }));

    const ui = await mountShell({ executor, locale: "en-US" });
    try {
      await act(async () => {
        ui.controller.actions.createDataConnection({
          connection: {
            id: "conn-obs",
            name: "Obs API",
            baseUrl: "https://obs.example.com",
            auth: { kind: "none" },
            headers: {},
            timeoutMs: 5000,
          },
        });
      });

      await ui.click(ui.container.querySelector('[data-shell-toggle="data"]'));
      await ui.click(
        ui.container.querySelector(
          'button[aria-label="Configure device realtime data for Obs API"]',
        ),
      );
      const dialog = ui.container.querySelector<HTMLDialogElement>('dialog[role="dialog"]')!;
      await ui.setInput(
        dialog.querySelector<HTMLInputElement>('input[aria-label="Request path"]')!,
        "/realtime",
      );
      await ui.click(
        [...dialog.querySelectorAll("button")].find(
          (button) => button.textContent?.trim() === "Run request",
        )!,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(dialog.textContent).toContain("Success");

      // Close tester modal (discard draft) and inspect manual DeviceCatalogPicker for observed device
      await ui.click(dialog.querySelector("button[data-dialog-dismiss]"));
      const discardBtn = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Discard changes",
      )!;
      await ui.click(discardBtn);

      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["n1"]);
      });
      const devicePickerTrigger = ui.container.querySelector<HTMLButtonElement>(
        'button[aria-label="Select device"]',
      )!;
      await ui.click(devicePickerTrigger);
      expect(ui.container.textContent).toContain("observed-pump");

      // Pick the observed device and verify its observed telemetry key appears in PropertyCatalogPicker
      const observedOption = [...ui.container.querySelectorAll('[role="option"]')].find((option) =>
        option.textContent?.includes("observed-pump"),
      )!;
      await ui.click(observedOption);
      const bindingsSection = ui.container.querySelector('section[aria-label="Data bindings"]')!;
      const addBindingBtn = bindingsSection.querySelector("button")!;
      await ui.click(addBindingBtn);
      expect(ui.container.textContent).toContain("pressure");
    } finally {
      await ui.dispose();
    }
  });
});
