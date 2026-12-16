import { createUuid } from "@ek-aiot/uuid";
import { createApp, h, nextTick, reactive } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import {
  EditorLayout,
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type DataCredentialDescriptor,
  type DataDeviceListItem,
  type DataRequestExecutor,
  type EditorDocument,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import EditorShell from "../app/EditorShell.vue";
import DeviceSelect from "../app/components/dataSources/DeviceSelect.vue";
import { createEditorStore } from "../stores/editor.store";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("../canvas/createStage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/createStage")>()),
  createStage: createStageMock,
}));

function createStageHandle(): StageHandle {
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
    clientToWorldPoint: vi.fn(() => null),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    cancelActivePreview: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    destroy: vi.fn(),
  };
}

function createDocWithNode(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: [
      {
        id: "pump-node-1",
        type: "rect",
        name: "1号冷却泵",
        visual: {
          x: 20,
          y: 20,
          width: 80,
          height: 50,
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
      },
    ],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}

async function mountShell(options?: {
  locale?: "zh-CN" | "en-US";
  doc?: EditorDocument;
  dataRequestExecutor?: DataRequestExecutor | null;
  dataCredentials?: readonly DataCredentialDescriptor[];
}) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`ds-ui-${createUuid()}`)();
  if (options?.doc) {
    store.resetDocument(options.doc, "test");
  }
  const stage = createStageHandle();
  createStageMock.mockReturnValue(stage);

  const container = document.createElement("div");
  document.body.append(container);
  const propsState = reactive({
    locale: options?.locale ?? ("en-US" as const),
    mode: EditorMode.EDIT,
    layout: EditorLayout.FULL,
    dataRequestExecutor: options?.dataRequestExecutor ?? null,
    dataCredentials: options?.dataCredentials ?? [],
  });
  const app = createApp({
    render: () =>
      h(EditorShell, {
        storeId: store.$id,
        locale: propsState.locale,
        mode: propsState.mode,
        layout: propsState.layout,
        dataRequestExecutor: propsState.dataRequestExecutor,
        dataCredentials: propsState.dataCredentials,
      }),
  });
  app.use(pinia);
  app.mount(container);
  await nextTick();

  const shell = () => container.querySelector<HTMLElement>(".ek-shell")!;
  const dialog = () => shell().querySelector<HTMLDialogElement>('dialog[role="dialog"]');
  const panel = () => shell().querySelector<HTMLElement>('[data-panel-view="data"]');
  const findButton = (name: string, root: ParentNode = dialog() ?? shell()) => {
    const found = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
      (element) =>
        (element.getAttribute("aria-label") ?? element.textContent?.trim()) === name ||
        element.textContent?.trim() === name,
    );
    if (!found) throw new Error(`Missing button: ${name}`);
    return found;
  };
  const findField = (label: string, root: ParentNode = dialog() ?? shell()) => {
    const found = root.querySelector<HTMLInputElement | HTMLSelectElement>(
      `[aria-label="${label}"]`,
    );
    if (!found) throw new Error(`Missing field: ${label}`);
    return found;
  };
  const setValue = async (label: string, value: string, root: ParentNode = dialog() ?? shell()) => {
    const el = findField(label, root);
    el.value = value;
    el.dispatchEvent(
      new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
    await nextTick();
    return el;
  };

  return {
    store,
    stage,
    container,
    propsState,
    shell,
    dialog,
    panel,
    findButton,
    findField,
    setValue,
    dispose: () => {
      app.unmount();
      container.remove();
    },
  };
}

describe("DataSourcesPanel and DataConnectionForm", () => {
  it("renders native dialogs inside .ek-shell, validates fields, preserves orphaned credentials, and confirms dirty discard", async () => {
    const ui = await mountShell({
      locale: "en-US",
      dataCredentials: [
        { ref: "cred-live", label: "Live API Key", available: true },
        { ref: "cred-down", label: "Offline Token", available: false },
      ],
    });
    try {
      ui.findButton("Data Sources", ui.shell()).click();
      await nextTick();
      expect(ui.panel()).not.toBeNull();
      expect(ui.panel()!.textContent).toContain("0/0");
      expect(ui.panel()!.textContent).toContain("No connections yet");

      // Open New connection dialog and confirm native <dialog> is mounted inside .ek-shell
      const newBtn = ui.shell().querySelector<HTMLButtonElement>("[data-ds-new-button]")!;
      newBtn.focus();
      newBtn.click();
      await nextTick();
      const dlg = ui.dialog();
      expect(dlg).not.toBeNull();
      expect(ui.shell().contains(dlg)).toBe(true);
      expect(document.body.lastElementChild).not.toBe(dlg);

      // Submit empty form -> novalidate produces field role="alert", aria-invalid, focuses first invalid field
      ui.findButton("Save connection").click();
      await nextTick();
      const nameInput = ui.findField("Connection name");
      expect(nameInput.getAttribute("aria-invalid")).toBe("true");
      expect(nameInput.getAttribute("aria-describedby")).toBeTruthy();
      expect(document.activeElement).toBe(nameInput);
      expect(dlg!.querySelectorAll('[role="alert"]').length).toBeGreaterThanOrEqual(2);

      // Fill valid fields with decimal timeout (2.5s -> 2500ms), reserved & __proto__ header checks, then valid header
      await ui.setValue("Connection name", "Plant West");
      await ui.setValue("Service URL", "https://api.plant.test/v1");
      await ui.setValue("Timeout (seconds)", "2.5");
      await ui.setValue("Authentication", "api-key");
      await ui.setValue("Credential", "cred-live");
      await ui.setValue("API key header name", "X-Plant-Key");
      ui.findButton("Add header").click();
      await nextTick();
      const headerRow = dlg!.querySelector(".ek-ds-header-row")!;
      const headerInputs = headerRow.querySelectorAll<HTMLInputElement>("input");
      headerInputs[0]!.value = "X-Plant-Key";
      headerInputs[0]!.dispatchEvent(new Event("input", { bubbles: true }));
      headerInputs[1]!.value = "should-fail";
      headerInputs[1]!.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      ui.findButton("Save connection").click();
      await nextTick();
      expect(dlg!.textContent).toContain("Authentication headers cannot be set");

      // __proto__ header name is preserved into core validation and rejected
      headerInputs[0]!.value = "__proto__";
      headerInputs[0]!.dispatchEvent(new Event("input", { bubbles: true }));
      headerInputs[1]!.value = "polluted";
      headerInputs[1]!.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      ui.findButton("Save connection").click();
      await nextTick();
      expect(dlg!.textContent).toContain("Connection headers are invalid.");

      // Exact-duplicate header rows are rejected before collapsing into headers record
      headerInputs[0]!.value = "X-Site";
      headerInputs[0]!.dispatchEvent(new Event("input", { bubbles: true }));
      headerInputs[1]!.value = "west";
      headerInputs[1]!.dispatchEvent(new Event("input", { bubbles: true }));
      ui.findButton("Add header").click();
      await nextTick();
      const dupHeaderRows = dlg!.querySelectorAll(".ek-ds-header-row");
      const secondInputs = dupHeaderRows[1]!.querySelectorAll<HTMLInputElement>("input");
      secondInputs[0]!.value = "X-Site";
      secondInputs[0]!.dispatchEvent(new Event("input", { bubbles: true }));
      secondInputs[1]!.value = "east";
      secondInputs[1]!.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      ui.findButton("Save connection").click();
      await nextTick();
      expect(dlg!.textContent).toContain("Connection headers are invalid.");

      // Clear duplicate row to blank (blank rows are skipped) and save cleanly
      secondInputs[0]!.value = "";
      secondInputs[0]!.dispatchEvent(new Event("input", { bubbles: true }));
      secondInputs[1]!.value = "";
      secondInputs[1]!.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      ui.findButton("Save connection").click();
      await nextTick();
      expect(ui.dialog()).toBeNull();

      const savedConn = Object.values(ui.store.exportDocument().dataSources.connections)[0]!;
      expect(savedConn).toMatchObject({
        name: "Plant West",
        baseUrl: "https://api.plant.test/v1",
        timeoutMs: 2500,
        auth: { kind: "api-key", credentialRef: "cred-live", headerName: "X-Plant-Key" },
        headers: { "X-Site": "west" },
      });

      // Remove credential from host props -> orphaned credentialRef displays missing badge & preserved in Edit form
      ui.propsState.dataCredentials = [];
      await nextTick();
      expect(
        ui.panel()!.querySelector('.ek-ds-badge[data-state="missing"]')?.textContent,
      ).toContain("Credential unavailable");

      // Restoring credential prop immediately clears missing badge
      ui.propsState.dataCredentials = [
        { ref: "cred-live", label: "Live API Key", available: true },
      ];
      await nextTick();
      expect(ui.panel()!.querySelector('.ek-ds-badge[data-state="missing"]')).toBeNull();
      expect(ui.panel()!.textContent).toContain("Credential: Live API Key");

      // Remove again to verify orphaned credential preserved in Edit form
      ui.propsState.dataCredentials = [];
      await nextTick();

      // Edit connection -> dirty draft -> Escape triggers nested role="alertdialog" with inert form
      const editBtn = ui.findButton("Edit Plant West", ui.panel()!);
      editBtn.focus();
      editBtn.click();
      await nextTick();
      const editDlg = ui.dialog()!;
      expect((ui.findField("Credential") as HTMLSelectElement).value).toBe("cred-live");
      expect(editDlg.textContent).toContain("Missing credential: cred-live");

      await ui.setValue("Connection name", "Plant West Edited");
      editDlg.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await nextTick();

      const alertDialog = editDlg.querySelector<HTMLElement>('[role="alertdialog"]');
      expect(alertDialog).not.toBeNull();
      expect(alertDialog!.textContent).toContain("Discard unsaved changes?");
      expect(editDlg.querySelector("form")?.parentElement?.hasAttribute("inert")).toBe(true);

      // Keep editing closes alertdialog and preserves dirty draft
      ui.findButton("Keep editing", alertDialog!).click();
      await nextTick();
      expect(editDlg.querySelector('[role="alertdialog"]')).toBeNull();
      expect((ui.findField("Connection name") as HTMLInputElement).value).toBe("Plant West Edited");

      // Cancel again -> Discard changes closes modal without mutating store
      ui.findButton("Cancel", editDlg).click();
      await nextTick();
      ui.findButton("Discard changes", editDlg.querySelector('[role="alertdialog"]')!).click();
      await nextTick();
      expect(ui.dialog()).toBeNull();
      expect(ui.store.exportDocument().dataSources.connections[savedConn.id]?.name).toBe(
        "Plant West",
      );
    } finally {
      ui.dispose();
    }
  });

  it("filters connections, displays bound node metadata, and disables delete while referenced", async () => {
    const doc = createDocWithNode();
    doc.dataSources = {
      connections: {
        "conn-a": {
          id: "conn-a",
          name: "Boiler API",
          baseUrl: "https://boiler.test/api",
          auth: { kind: "none" },
          timeoutMs: 5000,
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
        "conn-b": {
          id: "conn-b",
          name: "Chiller API",
          baseUrl: "https://chiller.test/api",
          auth: { kind: "bearer", credentialRef: "tok-1" },
          timeoutMs: 10000,
          headers: { "X-Env": "prod" },
        },
      },
      bindings: {
        "pump-node-1": {
          nodeId: "pump-node-1",
          connectionId: "conn-a",
          deviceId: "pump-01",
        },
      },
    };
    const ui = await mountShell({
      locale: "en-US",
      doc,
      dataCredentials: [{ ref: "tok-1", label: "Chiller Bearer", available: true }],
    });
    try {
      ui.findButton("Data Sources", ui.shell()).click();
      await nextTick();
      expect(ui.panel()!.textContent).toContain("2/2");
      expect(ui.panel()!.textContent).toContain("In use");
      expect(ui.panel()!.textContent).toContain("1 device binding");
      expect(ui.panel()!.textContent).toContain("1号冷却泵");
      expect(ui.panel()!.textContent).toContain("Credential: Chiller Bearer");

      // Delete disabled for referenced connection with tooltip + inline reason
      const deleteBoiler = ui.findButton("Delete Boiler API", ui.panel()!);
      expect(deleteBoiler.disabled).toBe(true);
      expect(deleteBoiler.title).toContain("Remove the device bindings");
      expect(ui.panel()!.textContent).toContain(
        "Remove the device bindings using this data source first.",
      );

      // Delete enabled for unused connection
      const deleteChiller = ui.findButton("Delete Chiller API", ui.panel()!);
      expect(deleteChiller.disabled).toBe(false);

      // Search filters list in real time and handles no-match state
      await ui.setValue("Search connections", "boiler", ui.panel()!);
      expect(ui.panel()!.textContent).toContain("1/2");
      expect(ui.panel()!.textContent).toContain("Boiler API");
      expect(ui.panel()!.textContent).not.toContain("Chiller API");

      await ui.setValue("Search connections", "non-existent-source", ui.panel()!);
      expect(ui.panel()!.textContent).toContain("0/2");
      expect(ui.panel()!.textContent).toContain("No matching connections. Adjust the search.");
    } finally {
      ui.dispose();
    }
  });

  it("restores global hotkeys when DataSourcesPanel unmounts while a modal is open", async () => {
    const doc = createDocWithNode();
    const ui = await mountShell({ locale: "en-US", doc });
    try {
      ui.store.setSelectedNodeIds(["pump-node-1"]);
      await nextTick();
      ui.shell().dispatchEvent(new Event("pointerdown", { bubbles: true }));

      // Open Data Sources -> open New connection modal -> hotkeys suspended
      ui.findButton("Data Sources", ui.shell()).click();
      await nextTick();
      ui.shell().querySelector<HTMLButtonElement>("[data-ds-new-button]")!.click();
      await nextTick();
      expect(ui.dialog()).not.toBeNull();

      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      await nextTick();
      expect(ui.store.exportDocument().nodes[0]!.visual.x).toBe(20);

      // Switch left panel back to resources while modal is open -> DataSourcesPanel unmounts & resets dataModalOpen
      ui.findButton("Resources panel", ui.shell()).click();
      await nextTick();
      expect(ui.panel()).toBeNull();
      expect(ui.dialog()).toBeNull();

      ui.shell().focus();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      await nextTick();
      expect(ui.store.exportDocument().nodes[0]!.visual.x).toBe(22);
    } finally {
      ui.dispose();
    }
  });
});

describe("DataQueryTester", () => {
  it("handles missing executor warning, GET/POST readOnly and body-param transitions, save before test, cancel, contract error path, and parent deletion auto-close", async () => {
    const doc = createDocWithNode();
    doc.dataSources = {
      connections: {
        "conn-1": {
          id: "conn-1",
          name: "Telemetry API",
          baseUrl: "https://telemetry.test/api",
          auth: { kind: "none" },
          timeoutMs: 5000,
          headers: {},
        },
      },
      bindings: {},
    };

    const abortedSignals: AbortSignal[] = [];
    const pending: {
      resolve?: (value: { status: number; contentType: string; body: string }) => void;
    } = {};
    const executor = vi.fn<DataRequestExecutor>((request) => {
      abortedSignals.push(request.signal);
      if (request.url.includes("slow")) {
        return new Promise((resolve, reject) => {
          pending.resolve = resolve;
          request.signal.addEventListener("abort", () => reject(new Error("aborted")));
        });
      }
      if (request.url.includes("bad-contract")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ deviceId: "" }]),
        };
      }
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            deviceId: "pump-1",
            runningStatus: 1,
            runningStatusEnum: [{ value: 1, desc: "Running" }],
            data: [
              { key: "temp", desc: "Temperature", valueType: "number", value: 36.5, unit: "°C" },
            ],
          },
        ]),
      };
    });

    const ui = await mountShell({ locale: "en-US", doc, dataRequestExecutor: null });
    try {
      ui.findButton("Data Sources", ui.shell()).click();
      await nextTick();
      ui.findButton("Configure device realtime data for Telemetry API", ui.panel()!).click();
      await nextTick();
      const dlg = ui.dialog()!;
      expect(dlg.textContent).toContain("No host request executor is configured");
      await ui.setValue("Request path", "/realtime", dlg);
      ui.findButton("Run request", dlg).click();
      await flushAsync();
      expect(dlg.textContent).toContain("No host request executor is configured.");

      // Provide host executor dynamically
      ui.propsState.dataRequestExecutor = executor;
      await nextTick();

      // Switch GET -> POST sets readOnly=false, blocks run until confirmed, allows body parameter
      await ui.setValue("Method", "POST", dlg);
      await ui.setValue("Request path", "/realtime", dlg);
      ui.findButton("Add parameter", dlg).click();
      await nextTick();
      await ui.setValue("Parameter 1 name", "plantId", dlg);
      await ui.setValue("Parameter 1 location", "body", dlg);
      const useDefault = ui.findField("Use default for parameter 1", dlg) as HTMLInputElement;
      useDefault.checked = true;
      useDefault.dispatchEvent(new Event("change", { bubbles: true }));
      await nextTick();
      await ui.setValue("Parameter 1 default", "north-1", dlg);

      // Run without readOnly confirmation -> validation problem, no network call
      ui.findButton("Run request", dlg).click();
      await flushAsync();
      expect(executor).not.toHaveBeenCalled();
      expect(dlg.textContent).toContain(
        "Confirm that this POST only reads data before running it.",
      );

      // Confirm readOnly -> live resolved JSON body preview appears and save endpoint BEFORE running
      const readOnlyCheckbox = dlg.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      readOnlyCheckbox.checked = true;
      readOnlyCheckbox.dispatchEvent(new Event("change", { bubbles: true }));
      await nextTick();
      expect(dlg.textContent).toContain('"plantId": "north-1"');
      ui.findButton("Save endpoint", dlg).click();
      await nextTick();
      expect(
        ui.store.exportDocument().dataSources.connections["conn-1"]?.deviceEndpoints
          ?.deviceRealtime,
      ).toMatchObject({
        method: "POST",
        readOnly: true,
        path: "/realtime",
      });

      // Switch POST -> GET resets body location to auto and successful edit-time deviceRealtime test feeds ObservedBindingIndex
      await ui.setValue("Method", "GET", dlg);
      expect((ui.findField("Parameter 1 location", dlg) as HTMLSelectElement).value).toBe("auto");
      expect(dlg.textContent).toContain("https://telemetry.test/api/realtime?plantId=north-1");

      ui.findButton("Run request", dlg).click();
      await flushAsync();
      expect(dlg.textContent).toContain("1 records");

      // Contract error shows path in problems
      await ui.setValue("Request path", "/bad-contract", dlg);
      ui.findButton("Run request", dlg).click();
      await flushAsync();
      expect(dlg.textContent).toContain("$[0].deviceId");

      // Cancel in-flight request
      await ui.setValue("Request path", "/slow", dlg);
      ui.findButton("Run request", dlg).click();
      await nextTick();
      ui.findButton("Cancel request", dlg).click();
      await flushAsync();
      expect(abortedSignals[abortedSignals.length - 1]?.aborted).toBe(true);
      expect(dlg.textContent).toContain("Cancelled");
      pending.resolve?.({ status: 200, contentType: "application/json", body: "{}" });
      await flushAsync();
      expect(dlg.textContent).toContain("Cancelled");

      // Deleting parent connection while tester is open auto-closes tester
      ui.store.deleteDataConnection({ connectionId: "conn-1" });
      await nextTick();
      expect(ui.dialog()).toBeNull();

      // Verify edit-time deviceRealtime test response fed ObservedBindingIndex (visible in DeviceCatalogPicker)
      ui.store.setSelectedNodeIds(["pump-node-1"]);
      await nextTick();
      const manualDetails = ui.shell().querySelector<HTMLDetailsElement>("details")!;
      manualDetails.open = true;
      await nextTick();
      const catalogTrigger = [...manualDetails.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) => el.getAttribute("aria-haspopup") === "listbox",
      )!;
      catalogTrigger.click();
      await flushAsync();
      expect(document.body.textContent).toContain("pump-1");
    } finally {
      ui.dispose();
    }
  });
});

describe("DeviceSelect", () => {
  it("virtualizes large lists, scrolls pre-selected value into view without Escape->Home race, searches by deviceName/deviceId, and dismisses on outside click or Tab", async () => {
    const items: DataDeviceListItem[] = Array.from({ length: 240 }, (_, index) => ({
      deviceId: `dev-${String(index + 1).padStart(3, "0")}`,
      deviceName: `Chiller Unit ${index + 1}`,
    }));
    const onSelect = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const outsideButton = document.createElement("button");
    outsideButton.type = "button";
    outsideButton.textContent = "Outside";
    document.body.append(outsideButton);
    const app = createApp(DeviceSelect, {
      items,
      value: items[50]!,
      label: "Search devices",
      empty: "No devices",
      onSelect,
    });
    app.mount(container);
    await nextTick();
    try {
      const input = container.querySelector<HTMLInputElement>('input[role="combobox"]')!;
      input.focus();
      input.dispatchEvent(new FocusEvent("focus"));
      await nextTick();

      // Virtualization: renders only visible window + overscan (far fewer than 240 DOM rows)
      const renderedOptions = container.querySelectorAll('[role="option"]');
      expect(renderedOptions.length).toBeGreaterThan(0);
      expect(renderedOptions.length).toBeLessThan(40);
      // Pre-selected value far down the list (index 50) is scrolled into view synchronously on open
      expect(input.getAttribute("aria-activedescendant")).toContain("-opt-50");
      expect(container.querySelector('[role="listbox"]')?.textContent).toContain("Chiller Unit 51");

      // Escape -> Home race regression: opening via Home must land at index 0 with scrollTop=0 (never overwritten back to 50)
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await nextTick();
      expect(container.querySelector('[role="listbox"]')).toBeNull();

      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }),
      );
      await nextTick();
      await flushAsync();
      expect(input.getAttribute("aria-activedescendant")).toContain("-opt-0");
      const listbox = container.querySelector<HTMLElement>('[role="listbox"]')!;
      expect(listbox.scrollTop).toBe(0);
      expect(listbox.textContent).toContain("Chiller Unit 1");

      // Keyboard navigation: End, Home, ArrowDown
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }),
      );
      await nextTick();
      expect(input.getAttribute("aria-activedescendant")).toContain("-opt-239");

      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }),
      );
      await nextTick();
      expect(input.getAttribute("aria-activedescendant")).toContain("-opt-0");

      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
      await nextTick();
      expect(input.getAttribute("aria-activedescendant")).toContain("-opt-1");

      // Outside click dismisses popup
      outsideButton.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      await nextTick();
      expect(container.querySelector('[role="listbox"]')).toBeNull();

      // Reopen and verify Tab dismissal
      input.click();
      await nextTick();
      expect(container.querySelector('[role="listbox"]')).not.toBeNull();
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );
      await nextTick();
      expect(container.querySelector('[role="listbox"]')).toBeNull();

      // Search by deviceId
      input.value = "dev-175";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      const filteredOptions = container.querySelectorAll('[role="option"]');
      expect(filteredOptions).toHaveLength(1);
      expect(filteredOptions[0]!.textContent).toContain("Chiller Unit 175");

      // Enter selects filtered item and closes listbox
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await nextTick();
      expect(onSelect).toHaveBeenCalledWith({
        deviceId: "dev-175",
        deviceName: "Chiller Unit 175",
      });
      expect(container.querySelector('[role="listbox"]')).toBeNull();

      // Reopen and search by deviceName, then Escape closes
      input.value = "Unit 42";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      expect(container.querySelectorAll('[role="option"]').length).toBeGreaterThanOrEqual(1);
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await nextTick();
      expect(container.querySelector('[role="listbox"]')).toBeNull();
    } finally {
      app.unmount();
      container.remove();
      outsideButton.remove();
    }
  });
});
