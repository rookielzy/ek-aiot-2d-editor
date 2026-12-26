import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { stationDocument, stationReadings } from "../../../../test-support/scopedReadingsFixture";
import { pipeResponse } from "../../../../test-support/pipeFixture";
import { measurementResponse } from "../../../../test-support/measurementFixture";
import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  createStage,
  type DataDeviceListItem,
  type DataRequestExecutor,
  type EditorDocument,
  type NodeInstance,
  type PipeDataFieldBinding,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import { ReactEditorShell, type ReactEditorShellHandle } from "../ReactEditorShell";
import { DeviceSelect } from "../components/dataSources/DeviceSelect";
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
    setSelectedBinding: vi.fn(),
    setEditBindingOverlays: vi.fn(),
    setMotionPaused: vi.fn(),
    motionEvents: mockMotionEvents(),
    seekSimulation: vi.fn(),
    setMotionSimulation: vi.fn(),
    setMotionViewer: vi.fn(),
    setMotionPreview: vi.fn(),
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
    businessData: { dataBindings: [] },
  };
}

function createPipeNode(id: string, flowBinding?: PipeDataFieldBinding): NodeInstance {
  return {
    ...createNode(id, "Pipe 1"),
    type: "pipe_path",
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      flowEnabled: true,
      flowBinding,
    },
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

function readyConnection(id: string, name: string, baseUrl: string) {
  return {
    id,
    name,
    baseUrl,
    auth: { kind: "none" as const },
    headers: {},
    timeoutMs: 10_000,
    deviceEndpoints: {
      deviceList: { method: "GET" as const, readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET" as const, readOnly: true, path: "/realtime", parameters: [] },
    },
  };
}

async function flush(ms = 20): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

beforeEach(() => {
  vi.mocked(createStage).mockReset();
});

describe("DeviceSelect virtualized combobox", () => {
  it("virtualizes large lists, filters by name or id, and supports full keyboard navigation", async () => {
    const items: DataDeviceListItem[] = Array.from({ length: 120 }, (_, i) => ({
      deviceId: `dev-${String(i + 1).padStart(3, "0")}`,
      deviceName: `Chiller Unit ${i + 1}`,
    }));
    const onSelect = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <DeviceSelect
          items={items}
          value={null}
          label="Search by device name or ID"
          empty="No matching devices."
          onSelect={onSelect}
        />,
      );
    });

    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Search by device name or ID"]',
    )!;
    await act(async () => trigger.click());

    // Virtualized: renders a window instead of all 120 rows
    const initialOptions = container.querySelectorAll('[role="option"]');
    expect(initialOptions.length).toBeLessThan(items.length);
    expect(initialOptions.length).toBeGreaterThan(0);

    // Filter by deviceId substring
    const search = container.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "dev-115",
      );
      search.dispatchEvent(new Event("input", { bubbles: true }));
      search.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(1);
    expect(container.textContent).toContain("Chiller Unit 115");

    // Keyboard Enter selects active option and closes
    await act(async () => {
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onSelect).toHaveBeenCalledWith({ deviceId: "dev-115", deviceName: "Chiller Unit 115" });
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    // Open again, navigate End / Home / ArrowDown / Escape without selecting
    await act(async () => trigger.click());
    const search2 = container.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await act(async () => {
      search2.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      search2.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
      search2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      search2.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(trigger);

    // Dismisses on outside pointerdown and on Tab
    await act(async () => trigger.click());
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
    await act(async () => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    await act(async () => trigger.click());
    const search3 = container.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await act(async () => {
      search3.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    });
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    // Opening with a selected item far down a virtualized list scrolls it into the rendered window
    await act(async () => {
      root.render(
        <DeviceSelect
          items={items}
          value={items[114]!}
          label="Search by device name or ID"
          empty="No matching devices."
          onSelect={onSelect}
        />,
      );
    });
    await act(async () => trigger.click());
    const listbox = container.querySelector<HTMLDivElement>('[role="listbox"]')!;
    expect(listbox.scrollTop).toBeGreaterThan(0);
    expect(listbox.textContent).toContain("Chiller Unit 115");

    await act(async () => root.unmount());
    container.remove();
  }, 15_000);
});

function button(container: HTMLElement, label: string) {
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === label,
  );
  if (!button) throw new Error(`Missing button ${label}`);
  return button;
}

describe("Device binding and realtime data", () => {
  it("adapts motion when changing pumps and warns before unbinding without points", async () => {
    vi.mocked(createStage).mockReturnValue(createMockStageHandle());
    const doc = createDoc([createNode("node-a", "Pump A")]);
    doc.dataSources.connections["conn-a"] = readyConnection(
      "conn-a",
      "Source A",
      "https://a.example.com",
    );
    doc.dataSources.bindings["node-a"] = {
      nodeId: "node-a",
      connectionId: "conn-a",
      deviceId: "pump",
    };
    doc.nodes[0]!.motion = {
      rotation: {
        enabled: true,
        direction: "clockwise",
        rpm: 15,
        pivotX: 50,
        pivotY: 50,
        feedback: { propertyId: "runningStatus", running: 42 },
      },
    };
    let delay = false;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const executor: DataRequestExecutor = async (request) => {
      if (delay && request.url.includes("/realtime")) await pending;
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          ["pump", "other"].map((deviceId) =>
            request.url.includes("/devices")
              ? { deviceId, deviceName: deviceId }
              : {
                  deviceId,
                  runningStatus: 42,
                  runningStatusEnum: [{ value: 42, desc: "Running" }],
                  data: [],
                },
          ),
        ),
      };
    };
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { selectedNodeIds: ["node-a"] },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <ReactEditorShell controller={controller} locale="en-US" dataRequestExecutor={executor} />,
      ),
    );
    const read = () => controller.exportDocument();
    const click = async (el: HTMLElement) => {
      await act(async () => el.click());
      await flush();
    };
    try {
      await click(button(container, "Data"));
      await click(button(container, "Change device"));
      expect(container.textContent).toContain("runningStatus");
      await click(button(container, "Cancel change"));
      delay = true;
      await click(button(container, "Change device"));
      const trigger = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Search by device name or ID"]',
      );
      expect(trigger?.disabled).toBe(true);
      await act(async () => {
        finish();
      });
      await flush();
      if (!container.querySelector('.ek-node-tabs [role="option"]'))
        await click(
          container.querySelector<HTMLButtonElement>(
            'button[aria-label="Search by device name or ID"]',
          )!,
        );
      const search = container.querySelector<HTMLInputElement>(
        'input[role="combobox"][aria-label="Search by device name or ID"]',
      )!;
      for (const key of ["End", "Enter"]) {
        await act(async () => {
          search.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        });
      }
      await flush();
      expect(read().dataSources.bindings["node-a"]?.deviceId).toBe("other");
      expect(read().nodes[0]?.motion?.rotation?.enabled).toBe(true);
      await click(button(container, "Unbind"));
      expect(container.querySelector('[role="alertdialog"]')?.textContent).toContain(
        "runningStatus",
      );
      await click(button(container, "Confirm unbind"));
      expect(read().nodes[0]?.motion?.rotation?.enabled).toBe(false);
      await act(async () =>
        root.render(
          <ReactEditorShell
            controller={controller}
            locale="zh-CN"
            dataRequestExecutor={executor}
          />,
        ),
      );
      expect(container.textContent).toContain("已停用动效引用 runningStatus");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("defaults to Style on shapes and Data on equipment, preserving manual tab changes", async () => {
    vi.mocked(createStage).mockReturnValue(createMockStageHandle());
    const doc = createDoc([
      createNode("shape", "Shape"),
      { ...createNode("pump", "Pump"), type: "pump" },
    ]);
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { selectedNodeIds: ["shape"] },
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(<ReactEditorShell controller={controller} locale="en-US" />),
      );
      const selected = () =>
        container.querySelector(
          '.ek-editor-react__node-properties [role="tab"][aria-selected="true"]',
        )?.textContent;
      expect(selected()).toBe("Style");
      await act(async () => {
        controller.actions.setSelectedNodeIds(["pump"]);
      });
      expect(selected()).toBe("Data");
      await act(async () => {
        container
          .querySelectorAll('.ek-editor-react__node-properties [role="tab"]')[1]!
          .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      });
      await act(async () => {
        controller.actions.setNodesName({ targetIds: ["pump"], name: "New pump" });
      });
      expect(selected()).toBe("Style");
      for (const tab of container.querySelectorAll(
        '.ek-properties-tabs > [role="tablist"] [role="tab"]',
      )) {
        await act(async () => {
          tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
        });
        expect(tab.getAttribute("aria-selected")).toBe("true");
      }
      expect(selected()).toBe("Style");
      await act(async () => {
        controller.actions.setSelectedNodeIds(["pump", "shape"]);
      });
      expect(selected()).toBeUndefined();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("keeps the chosen speed field across mode changes and accepts manual values after going offline", async () => {
    let offline = false;
    const executor: DataRequestExecutor = async (request) => ({
      status: offline && request.url.endsWith("/realtime") ? 503 : 200,
      contentType: "application/json",
      body: JSON.stringify(pipeResponse(request.url.endsWith("/devices"))),
    });
    vi.mocked(createStage).mockReturnValue(createMockStageHandle());
    const doc = createDoc([createPipeNode("pipe")]);
    doc.dataSources.connections["conn-a"] = readyConnection("conn-a", "Plant A", "https://a.test");
    const pipe = doc.nodes[0]!.geometryData;
    if (pipe?.kind !== "pipe_path") throw new Error("Expected pipe");
    pipe.flowBinding = { connectionId: "conn-a", deviceId: "pump", propertyId: "on" };
    pipe.flowSpeedMode = "value";
    pipe.flowSpeedBinding = { connectionId: "conn-a", deviceId: "meter", propertyId: "flow" };
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { selectedNodeIds: ["pipe"] },
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ReactEditorShell
            controller={controller}
            locale="en-US"
            dataRequestExecutor={executor}
          />,
        ),
      );
      await flush();

      await act(async () => {
        container
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!
          .click();
      });
      await flush();

      const geometry = () => controller.exportDocument().nodes[0]!.geometryData;

      async function selectShadcnOption(scope: HTMLElement, ariaLabel: string, value: string) {
        const trigger = scope.querySelector<HTMLButtonElement>(
          `button[role="combobox"][aria-label="${ariaLabel}"]`,
        )!;
        await act(async () => {
          trigger.focus();
          trigger.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
          );
        });
        await flush();
        const option = container.querySelector<HTMLElement>(
          `[data-ek-ui-overlay="select"] [role="option"][data-value="${value}"]`,
        )!;
        await act(async () => {
          option.focus();
          option.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
          );
        });
        await flush();
      }

      for (const value of ["fixed", "value"]) {
        await selectShadcnOption(container, "Speed Mode", value);
        expect(geometry()).toMatchObject({
          flowSpeedBinding: { connectionId: "conn-a", deviceId: "meter", propertyId: "flow" },
        });
      }
      expect(container.textContent).toContain("Yes (true)");
      offline = true;
      await act(async () => {
        button(container, "Style").click();
      });
      await flush();
      await act(async () => {
        button(container, "Motion").click();
      });
      await flush();
      await act(async () => {
        container
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!
          .click();
      });
      await flush();
      const manual = container.querySelector<HTMLInputElement>(
        '[role="group"][aria-label="Forward Values"] input',
      )!;
      expect(manual).not.toBeNull();
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          manual,
          "true",
        );
        manual.dispatchEvent(new Event("input", { bubbles: true }));
        manual.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
      expect(geometry()).toMatchObject({ flowActiveValues: [true] });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
  it("binds pipe direction and speed to separate devices with a single ready source", async () => {
    const executor: DataRequestExecutor = async (request) => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pipeResponse(request.url.endsWith("/devices"))),
    });
    vi.mocked(createStage).mockReturnValue(createMockStageHandle());
    const doc = createDoc([createPipeNode("pipe")]);
    doc.dataSources.connections["conn-a"] = readyConnection("conn-a", "Plant A", "https://a.test");
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { selectedNodeIds: ["pipe"] },
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ReactEditorShell
            controller={controller}
            locale="en-US"
            dataRequestExecutor={executor}
          />,
        ),
      );
      await flush();

      await act(async () => {
        container
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!
          .click();
      });
      await flush();

      const geometry = () => controller.exportDocument().nodes[0]!.geometryData;
      async function openSelect(scope: HTMLElement, ariaLabel: string) {
        const trigger = scope.querySelector<HTMLButtonElement>(
          `button[role="combobox"][aria-label="${ariaLabel}"]`,
        )!;
        await act(async () => {
          trigger.focus();
          trigger.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
          );
        });
        await flush();
        return container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]')!;
      }
      async function chooseSelectOption(scope: HTMLElement, ariaLabel: string, value: string) {
        const overlay = await openSelect(scope, ariaLabel);
        const opt = overlay.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`)!;
        await act(async () => {
          opt.focus();
          opt.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
          );
        });
        await flush();
      }
      async function pick(index: number, key: string) {
        expect(
          container.querySelector('button[role="combobox"][aria-label="Data source"]'),
        ).toBeNull();
        const picker = container.querySelector<HTMLElement>(
          '.ek-node-tabs [aria-label="Search by device name or ID"]',
        )!;
        await act(async () => {
          picker.click();
        });
        await flush();
        await act(async () => {
          container.querySelectorAll<HTMLElement>('.ek-node-tabs [role="option"]')[index]!.click();
        });
        await flush();
        const overlay = await openSelect(container, "Data item");
        expect(overlay.textContent).toContain("Flow · 42 L/s · Number");
        const opt = overlay.querySelector<HTMLElement>(`[role="option"][data-value="${key}"]`)!;
        await act(async () => {
          opt.focus();
          opt.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
          );
        });
        await flush();
      }
      await pick(0, "runningStatus");
      expect(geometry()).toMatchObject({
        flowBinding: { connectionId: "conn-a", deviceId: "pump", propertyId: "runningStatus" },
      });

      async function toggle(direction: string, label: string) {
        const row = container.querySelector<HTMLElement>(
          '[aria-label="' + direction + ' Values"]',
        )!;
        await act(async () => {
          button(row, label).click();
        });
        await flush();
      }
      await toggle("Reverse", "Running");
      await toggle("Forward", "Running");
      expect(geometry()).toMatchObject({ flowActiveValues: [1] });
      expect(geometry()).not.toHaveProperty("flowReverseValues");
      await act(async () => {
        controller.actions.undo();
      });
      await flush();
      expect(geometry()).toMatchObject({ flowReverseValues: [1] });
      expect(geometry()).not.toHaveProperty("flowActiveValues");
      await act(async () => {
        button(container, "Change").click();
      });
      await flush();
      await chooseSelectOption(container, "Data item", "on");
      await toggle("Forward", "Yes (true)");
      await toggle("Reverse", "Yes (true)");
      expect(geometry()).toMatchObject({ flowReverseValues: [true] });
      expect(geometry()).not.toHaveProperty("flowActiveValues");

      await act(async () => {
        button(container, "Change").click();
      });
      await flush();
      await chooseSelectOption(container, "Data item", "on");
      expect(geometry()).toMatchObject({ flowReverseValues: [true] });
      await act(async () => {
        button(container, "Data").click();
      });
      await flush();
      expect(
        container.querySelector('[data-testid="pipe-data-summary-card"]')?.textContent,
      ).toContain("Plant A / Pump");
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[data-testid="pipe-goto-motion"]')!.click();
      });
      await flush();
      await act(async () => {
        container
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!
          .click();
      });
      await flush();
      const reverse = container.querySelectorAll<HTMLElement>('[aria-label="Reverse Values"]');
      expect(reverse).toHaveLength(1);
      expect(button(reverse[0]!, "Yes (true)").getAttribute("aria-pressed")).toBe("true");
      await chooseSelectOption(container, "Speed Mode", "value");
      const speedModeText = () =>
        container
          .querySelector<HTMLButtonElement>('button[role="combobox"][aria-label="Speed Mode"]')!
          .textContent?.trim();
      expect(speedModeText()).toContain("Follow data item");
      await act(async () => {
        controller.actions.undo();
      });
      await flush();
      expect(speedModeText()).toContain("Fixed speed");
      await act(async () => {
        controller.actions.redo();
      });
      await flush();
      expect(controller.exportDocument().nodes[0]!.motion).toBeUndefined();
      await pick(1, "flow");
      expect(geometry()).toMatchObject({
        flowBinding: { deviceId: "pump" },
        flowSpeedMode: "value",
        flowSpeedBinding: { connectionId: "conn-a", deviceId: "meter", propertyId: "flow" },
      });
      expect(container.textContent).toContain("Plant A / Meter / Flow");
      await chooseSelectOption(container, "Speed Mode", "signed");
      expect(geometry()).toMatchObject({
        flowSpeedMode: "signed",
        flowBinding: { deviceId: "pump" },
      });
      expect(container.querySelector<HTMLInputElement>('[aria-label="Full scale"]')?.value).toBe(
        "100",
      );
      const input = container.querySelector<HTMLInputElement>('[aria-label="Start threshold"]')!;
      const enterThreshold = () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "2");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      };
      await act(async () => enterThreshold());
      await flush();
      expect(geometry()).toMatchObject({ signedFlow: { start: 2, stop: 0, fullScale: 100 } });
      await chooseSelectOption(container, "Speed Mode", "value");
      await act(async () => {
        button(container, "Data sources").click();
      });
      await flush();
      const panel = container.querySelector<HTMLElement>('[data-panel-view="data"]')!;
      const remove = panel.querySelector<HTMLButtonElement>('button[aria-label="Delete Plant A"]')!;
      expect(remove.disabled).toBe(true);
      expect(remove.title).toContain("pipe bindings");
      expect(panel.textContent).toContain("0 device bindings · 2 pipe bindings");
      expect(panel.textContent).toContain("Applied to Pipe 1");
      expect(panel.textContent).toContain("Direction · pump · on");
      expect(panel.textContent).toContain("Speed · meter · flow");
      await act(async () => {
        button(container, "Clear").click();
      });
      await flush();
      expect(panel.textContent).toContain("0 device bindings · 1 pipe binding");
      expect(panel.textContent).not.toContain("Direction · pump · on");
      expect(geometry()).not.toHaveProperty("flowBinding");
      expect(geometry()).toHaveProperty("flowSpeedBinding");
      await act(async () => {
        button(container, "Clear").click();
      });
      await flush();
      expect(remove.disabled).toBe(false);
      await act(async () => {
        controller.actions.undo();
      });
      await flush();
      await act(async () => {
        controller.actions.createDataConnection({
          connection: readyConnection("conn-b", "Plant B", "https://b.test"),
        });
        controller.actions.saveDataDeviceEndpoint({
          connectionId: "conn-a",
          kind: "deviceList",
          request: null,
        });
      });
      await flush();
      const speed = container.querySelector<HTMLElement>('[aria-label="Speed Mapping"]')!;
      expect(speed.textContent).toContain("Source unavailable");
      await act(async () => {
        button(speed, "Change").click();
      });
      await flush();
      expect(speed.querySelector('button[role="combobox"][aria-label="Data item"]')).toBeNull();
      expect(geometry()).toMatchObject({ flowSpeedBinding: { connectionId: "conn-a" } });
      const search = speed.querySelector<HTMLElement>(
        '[aria-label="Search by device name or ID"]',
      )!;
      await act(async () => {
        search.click();
      });
      await flush();
      await act(async () => {
        speed.querySelector<HTMLElement>('[role="option"]')!.click();
      });
      await flush();
      await chooseSelectOption(speed, "Data item", "on");
      expect(geometry()).toMatchObject({
        flowSpeedBinding: { connectionId: "conn-b", deviceId: "pump", propertyId: "on" },
      });
      expect(speed.textContent).toContain("Only numeric fields can drive speed");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
  it("opens setup without sources and skips the source picker when just one is ready", async () => {
    vi.mocked(createStage).mockReturnValue(createMockStageHandle());
    const controller = createEditorController({
      initialDocument: createDoc([createNode("n", "Pump")]),
      initialSession: { selectedNodeIds: ["n"] },
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ReactEditorShell
            controller={controller}
            locale="en-US"
            dataRequestExecutor={async () => ({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify([{ deviceId: "1", deviceName: "Pump" }]),
            })}
          />,
        ),
      );
      await act(async () => button(container, "Data").click());
      expect(container.textContent).toContain("No data sources yet");
      await act(async () => button(container, "Configure data sources").click());
      expect(container.querySelector('[data-panel-view="data"]')).not.toBeNull();
      await act(async () => {
        controller.actions.createDataConnection({
          connection: {
            ...readyConnection("partial", "Partial", "https://partial.test"),
            deviceEndpoints: {},
          },
        });
      });
      expect(container.textContent).toContain("Finish setting up");
      await act(async () => {
        controller.actions.createDataConnection({
          connection: readyConnection("a", "Plant", "https://a.test"),
        });
      });
      await flush();
      expect(container.querySelector('select[aria-label="Data source"]')).toBeNull();
      const trigger = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Search by device name or ID"]',
      )!;
      await act(async () => trigger.click());
      await act(async () =>
        container.querySelector<HTMLElement>('.ek-node-tabs [role="option"]')!.click(),
      );
      await act(async () => button(container, "Change device").click());
      expect(document.activeElement?.getAttribute("role")).toBe("combobox");
      await act(async () => {
        controller.actions.saveDataDeviceEndpoint({
          connectionId: "a",
          kind: "deviceRealtime",
          request: null,
        });
      });
      expect(button(container, "Cancel change").disabled).toBe(false);
      await act(async () => button(container, "Cancel change").click());
      expect(controller.exportDocument().dataSources.bindings["n"]?.deviceId).toBe("1");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("keeps matching points on rebind and repairs a missing field in one undo step", async () => {
    const doc = createDoc([createNode("n1", "Pump")]);
    doc.dataSources.connections["conn-a"] = readyConnection("conn-a", "Source", "https://a.test");
    const binding = { nodeId: "n1", connectionId: "conn-a", deviceId: "old" };
    doc.dataSources.bindings["n1"] = binding;
    let fail = true;
    const executor: DataRequestExecutor = async (request) => {
      const list = request.url.endsWith("/devices");
      if (!list && fail) return { status: 503, contentType: "application/json", body: "{}" };
      const data = measurementResponse(list);
      return { status: 200, contentType: "application/json", body: JSON.stringify(data) };
    };
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { selectedNodeIds: ["n1"] },
    });
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ReactEditorShell
            controller={controller}
            locale="en-US"
            dataRequestExecutor={executor}
          />,
        ),
      );
      await flush();
      const points = () => controller.exportDocument().nodes[0]!.businessData.dataBindings;
      const checkbox = (name: string) =>
        container.querySelector<HTMLInputElement>(
          'input[type="checkbox"][aria-label="' + name + '"]',
        )!;
      fail = false;
      await act(async () => {
        button(container, "Retry").click();
      });
      await flush();
      await act(async () => {
        checkbox("Flow").click();
      });
      await act(async () => {
        checkbox("Temp").click();
      });

      expect(checkbox("Temp").checked).toBe(true);
      const before = points();

      await act(async () => {
        controller.actions.setNodeDeviceBinding({ ...binding, deviceId: "new" });
      });
      await flush();

      await act(async () => {
        controller.actions.setSelectedNodeIds([]);
      });
      await act(async () => {
        controller.actions.setSelectedNodeIds(["n1"]);
      });
      await flush();
      expect(checkbox("Flow").checked).toBe(true);
      expect(checkbox("Speed").parentElement?.textContent).toContain("-- rpm");
      await act(async () => {
        controller.actions.setActiveTool("edit-pipe");
      });

      expect(checkbox("Flow").parentElement?.textContent).toContain("11 L/s");
      expect(container.textContent).toContain("Measurements missing from the new device");
      expect(stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
        expect.objectContaining({ missingBindingIdsByNode: { n1: [before[1]!.id] } }),
      );
      await act(async () => {
        button(container, "Replace field").click();
      });
      const picker = container.querySelector<HTMLSelectElement>(
        'select[aria-label="Select measurement"]',
      )!;
      expect(controller.getSnapshot().stageProjection.activeTool).toBe("select");
      expect(document.activeElement).toBe(picker);
      expect(picker.querySelector<HTMLOptionElement>('option[value="flow"]')?.disabled).toBe(true);
      await act(async () => {
        picker.value = "speed";
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(points()[1]).toMatchObject({
        id: before[1]!.id,
        propertyId: "speed",
        propertyName: "Speed",
        format: { unit: "rpm" },
        relativeVisual: before[1]!.relativeVisual,
      });
      expect(stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
        expect.objectContaining({ missingBindingIdsByNode: {} }),
      );
      await act(async () => {
        controller.actions.undo();
      });
      expect(points()).toEqual(before);
      await act(async () => {
        button(container, "← Back to component").click();
      });
      await act(async () => {
        button(container, "Remove").click();
      });
      expect(points()).toEqual([before[0]]);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
  it.each(["Delete", "Backspace"])(
    "moves a point and removes only that point on %s, with independent undo",
    async (key) => {
      const doc = createDoc([createNode("node-a", "Pump")]);
      doc.dataSources.connections["conn-a"] = readyConnection(
        "conn-a",
        "Source A",
        "https://a.example.com",
      );
      doc.dataSources.bindings["node-a"] = {
        nodeId: "node-a",
        connectionId: "conn-a",
        deviceId: "pump-01",
      };
      doc.nodes[0]!.businessData.dataBindings.push({
        id: "point",
        propertyId: "temp",
        propertyName: "Temp",
        format: { unit: "°C", precision: 1 },
        relativeVisual: {
          x: 0,
          y: -20,
          fontSize: 14,
          fontFamily: "Arial",
          fill: "#123456",
          align: "left",
          visible: true,
        },
      });
      const target = { nodeId: "node-a", bindingId: "point" };
      const stage = createMockStageHandle();
      vi.mocked(createStage).mockReturnValue(stage);
      const controller = createEditorController({ initialDocument: doc });
      const container = document.createElement("div");
      document.body.append(container);
      const root = createRoot(container);
      try {
        await act(async () => root.render(<ReactEditorShell controller={controller} />));
        const callbacks = vi.mocked(createStage).mock.calls.at(-1)![1]!;
        await act(async () => {
          callbacks.onSelectionChange?.([target.nodeId]);
        });
        await act(async () => button(container, "样式").click());
        await act(async () => callbacks.onBindingSelectionChange?.(target));
        expect(button(container, "数据").getAttribute("aria-selected")).toBe("true");
        expect(stage.setSelectedBinding).toHaveBeenLastCalledWith(target);
        expect(button(container, "← 返回组件")).toBeTruthy();
        await act(async () => callbacks.onBindingPositionCommit?.({ ...target, x: 21, y: 12 }));
        const points = () => controller.exportDocument().nodes[0]!.businessData.dataBindings;
        expect(points()[0]?.relativeVisual.x).toBe(21);
        await act(async () => {
          window.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true }));
        });
        expect(points()).toEqual([]);
        await act(async () => {
          controller.actions.undo();
        });
        expect(points()[0]?.relativeVisual.x).toBe(21);
        await act(async () => {
          controller.actions.undo();
        });
        expect(points()[0]?.relativeVisual.x).toBe(0);
      } finally {
        await act(async () => root.unmount());
        container.remove();
      }
    },
  );
  it("binds device via Data Source without persisting deviceName, discovers realtime properties, preserves saved binding on source switch, and shows copy toast", async () => {
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);

    const requests: string[] = [];
    const executor: DataRequestExecutor = vi.fn(async (request) => {
      requests.push(request.url);
      if (request.url.startsWith("https://a.example.com/devices")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            { deviceId: "pump-01", deviceName: "North Pump 1" },
            { deviceId: "pump-02", deviceName: "North Pump 2" },
          ]),
        };
      }
      if (request.url.startsWith("https://b.example.com/devices")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ deviceId: "pump-01", deviceName: "South Pump 1" }]),
        };
      }
      if (request.url.startsWith("https://a.example.com/realtime")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "pump-01",
              runningStatus: 42,
              runningStatusEnum: [
                { value: 17, desc: "Stopped" },
                { value: 42, desc: "Running" },
              ],
              data: [
                { key: "temp", desc: "Water Temp", valueType: "number", value: 26.4, unit: "°C" },
              ],
            },
          ]),
        };
      }
      return { status: 404, contentType: "application/json", body: "{}" };
    });

    const doc = createDoc([createNode("n1", "Pump Node")]);
    doc.dataSources.connections["conn-a"] = readyConnection(
      "conn-a",
      "Source A",
      "https://a.example.com",
    );
    doc.dataSources.connections["conn-b"] = readyConnection(
      "conn-b",
      "Source B",
      "https://b.example.com",
    );

    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { selectedNodeIds: ["n1"] },
    });

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    await act(async () => {
      root.render(
        <ReactEditorShell controller={controller} locale="en-US" dataRequestExecutor={executor} />,
      );
    });

    await act(async () => button(container, "Data").click());
    // Zero idle requests before selecting a source
    expect(requests).toEqual([]);

    // Pick Source A -> one-shot deviceList read
    const sourceSelect = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Data source"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(
        sourceSelect,
        "conn-a",
      );
      sourceSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(requests).toEqual(["https://a.example.com/devices"]);

    // Open DeviceSelect and choose pump-01
    const deviceTrigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Search by device name or ID"]',
    )!;
    await act(async () => deviceTrigger.click());
    const pumpOption = [...container.querySelectorAll<HTMLElement>('[role="option"]')].find((el) =>
      el.textContent?.includes("North Pump 1"),
    )!;
    await act(async () => pumpOption.click());

    await flush();
    expect(requests.filter((url) => url.endsWith("/realtime"))).toHaveLength(1);
    // Verify durable binding persisted without deviceName, while summary card shows runtime deviceName
    expect(controller.exportDocument().dataSources.bindings["n1"]).toEqual({
      nodeId: "n1",
      connectionId: "conn-a",
      deviceId: "pump-01",
    });
    expect(stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
      expect.objectContaining({ nodeDeviceLabels: { n1: "North Pump 1" } }),
    );
    expect(container.textContent).toContain("North Pump 1");
    await act(async () => button(container, "Layers").click());
    const badge = () => container.querySelector('[data-node-id="n1"] .ek-layer-device');
    expect(badge()?.textContent).toContain("North Pump 1");

    expect(container.querySelector('select[aria-label="Data source"]')).toBeNull();
    await act(async () => button(container, "Change device").click());
    await act(async () => button(container, "Cancel change").click());
    expect(controller.exportDocument().dataSources.bindings["n1"]?.connectionId).toBe("conn-a");
    await act(async () => button(container, "Change device").click());
    const changeSource = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Data source"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(
        changeSource,
        "conn-b",
      );
      changeSource.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(controller.exportDocument().dataSources.bindings["n1"]?.connectionId).toBe("conn-a");
    expect(container.textContent).toContain(
      "Existing binding is kept until you pick a device from Source B.",
    );

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Search by device name or ID"]')!
        .click(),
    );
    await act(async () =>
      container.querySelector<HTMLElement>('.ek-node-tabs [role="option"]')!.click(),
    );
    expect(controller.exportDocument().dataSources.bindings["n1"]?.connectionId).toBe("conn-b");
    expect(badge()?.textContent).toContain("South Pump 1");
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().dataSources.bindings["n1"]?.connectionId).toBe("conn-a");
    await act(async () => button(container, "Unbind").click());
    expect(controller.exportDocument().dataSources.bindings["n1"]).toBeUndefined();
    await act(async () => {
      controller.actions.undo();
    });

    await flush();
    const checkbox = (label: string) =>
      container.querySelector<HTMLInputElement>(
        'input[type="checkbox"][aria-label="' + label + '"]',
      );
    const pointList = () => controller.exportDocument().nodes[0]!.businessData.dataBindings;
    expect(checkbox("Running status")?.parentElement?.textContent).toContain("Running");
    expect(checkbox("Water Temp")?.parentElement?.textContent).toContain("26.4 °C");
    expect(stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
      expect.objectContaining({
        editPreviewValues: expect.objectContaining({ n1: expect.objectContaining({ temp: 26.4 }) }),
        editPreviewEnumLabels: expect.objectContaining({
          n1: expect.objectContaining({ runningStatus: "Running" }),
        }),
      }),
    );
    const search = container.querySelector<HTMLInputElement>('.ek-node-tabs input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "TEMP",
      );
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(checkbox("Running status")).toBeNull();
    await act(async () => {
      checkbox("Water Temp")!.click();
    });
    expect(pointList()[0]).toMatchObject({
      propertyId: "temp",
      propertyName: "Water Temp",
      format: { unit: "°C", showLabel: true },
    });
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      checkbox("Running status")!.click();
    });
    expect(pointList()).toHaveLength(2);
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Settings · Water Temp"]')!
        .click();
    });
    expect(stage.setSelectedBinding).toHaveBeenLastCalledWith({
      nodeId: "n1",
      bindingId: pointList()[0]!.id,
    });
    expect(
      container.querySelector<HTMLOptionElement>('option[value="runningStatus"]')?.disabled,
    ).toBe(true);
    expect(container.querySelector(".ek-node-tabs details")?.hasAttribute("open")).toBe(false);
    const editInput = async (label: string, value: string) => {
      const input = container.querySelector<HTMLInputElement>(
        '.ek-node-tabs input[aria-label="' + label + '"]',
      )!;
      await act(async () => {
        input.focus();
      });
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          value,
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => {
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.blur();
      });
    };
    await editInput("Display name", "Custom");
    await act(async () => {
      checkbox("Show name")!.click();
    });
    await editInput("Font size", "18");
    await editInput("Color", "#654321");
    await act(async () => {
      checkbox("Show on canvas")!.click();
    });
    await act(async () => {
      container.querySelector<HTMLElement>(".ek-node-tabs details summary")!.click();
    });
    await editInput("Decimal places", "2");
    await editInput("Unit", "custom unit");
    await editInput("X", "15");
    expect(pointList()[0]).toMatchObject({
      propertyName: "Custom",
      format: { showLabel: false, precision: 2 },
      relativeVisual: { visible: false, fontSize: 18, fill: "#654321", x: 15 },
    });
    await act(async () => {
      button(container, "← Back to component").click();
    });
    expect(stage.setSelectedBinding).toHaveBeenLastCalledWith(null);

    expect(pointList()[0]!.relativeVisual.y).not.toBe(pointList()[1]!.relativeVisual.y);
    await act(async () => {
      checkbox("Running status")!.click();
    });
    expect(pointList()).toHaveLength(1);
    await act(async () => {
      controller.actions.undo();
    });
    expect(checkbox("Running status")?.checked).toBe(true);
    await act(async () => {
      controller.actions.redo();
    });

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Settings · Water Temp"]')!
        .click();
    });
    const field = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Select measurement"]',
    )!;
    await act(async () => {
      field.value = "runningStatus";
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(pointList()[0]).toMatchObject({
      propertyId: "runningStatus",
      propertyName: "Custom",
      format: { unit: "custom unit" },
    });
    await act(async () => {
      button(container, "Delete measurement point").click();
    });
    expect(pointList()).toEqual([]);
    expect(stage.setSelectedBinding).toHaveBeenLastCalledWith(null);
    await act(async () => {
      controller.actions.undo();
    });
    expect(checkbox("Running status")?.checked).toBe(true);
    // Copy + paste node -> non-blocking role="status" toast mentions pump-01
    await act(async () => {
      controller.actions.copySelectedNodes();
      controller.actions.pasteClipboard();
    });
    const copyNotice = container.querySelector(".ek-editor-react__copy-notice");
    expect(copyNotice?.getAttribute("role")).toBe("status");
    expect(copyNotice?.textContent).toContain("pump-01");

    // Unbind is undoable
    await act(async () => {
      controller.actions.setSelectedNodeIds(["n1"]);
    });
    const unbindBtn = [...container.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Unbind",
    )!;
    const points = controller.exportDocument().nodes[0]!.businessData.dataBindings;
    await act(async () => unbindBtn.click());
    expect(container.querySelector('[role="alertdialog"]')?.textContent).toContain("1");
    await act(async () => button(container, "Cancel").click());
    expect(controller.exportDocument().dataSources.bindings["n1"]?.deviceId).toBe("pump-01");
    await act(async () => button(container, "Unbind").click());
    await act(async () => button(container, "Confirm unbind").click());
    expect(controller.exportDocument().nodes[0]!.businessData.dataBindings).toEqual([]);
    expect(controller.exportDocument().dataSources.bindings["n1"]).toBeUndefined();
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().dataSources.bindings["n1"]?.deviceId).toBe("pump-01");
    expect(controller.exportDocument().nodes[0]!.businessData.dataBindings).toEqual(points);
    await act(async () =>
      root.render(
        <ReactEditorShell
          controller={controller}
          locale="en-US"
          mode={EditorMode.PREVIEW}
          dataRequestExecutor={executor}
        />,
      ),
    );
    expect(button(container, "Unbind").disabled).toBe(true);
    expect(button(container, "Change device").disabled).toBe(true);
    await act(async () => root.unmount());
    container.remove();
  }, 15_000);

  it("isolates scoped readings across display instances and connection changes without extra requests", async () => {
    function documentForStations(reverse = false) {
      const doc = createDoc();
      for (const id of ["a", "b"]) {
        doc.dataSources.connections[id] = readyConnection(id, id, "https://" + id + ".test");
      }
      return stationDocument(doc, createNode("pump", "Pump"), reverse);
    }
    const stage = createMockStageHandle();
    const peerStage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValueOnce(stage).mockReturnValueOnce(peerStage);
    const executor = vi.fn<DataRequestExecutor>(async () => ({
      status: 200,
      contentType: "application/json",
      body: "[]",
    }));
    const controller = createEditorController({
      initialDocument: documentForStations(),
      initialBindingValues: { "P-01:temp": 50 },
    });
    const peerDoc = documentForStations();
    for (const connection of Object.values(peerDoc.dataSources.connections))
      delete connection.deviceEndpoints;
    const onBindingAmbiguities = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const render = async (readings: typeof stationReadings, wait = true) => {
      await act(async () =>
        root.render(
          <>
            <ReactEditorShell
              controller={controller}
              mode={EditorMode.DISPLAY}
              dataRequestExecutor={executor}
              scopedBindingValues={readings}
              onBindingAmbiguities={onBindingAmbiguities}
            />
            <ReactEditorShell
              initialDocument={peerDoc}
              mode={EditorMode.DISPLAY}
              scopedBindingValues={[{ ...stationReadings[0]!, value: 7 }]}
            />
          </>,
        ),
      );
      if (wait) await flush();
    };
    const latest = (target: StageHandle) => vi.mocked(target.setBindingValues).mock.calls.at(-1)!;
    try {
      await render(stationReadings);
      expect(latest(stage)[1]).toEqual({ "pump-0": { temp: 35 }, "pump-1": { temp: 85 } });
      expect(latest(stage)[3]).toEqual({ pipe: { flow: 35, speed: 85 } });
      expect(onBindingAmbiguities).toHaveBeenLastCalledWith([
        { key: "P-01:temp", connectionIds: ["a", "b"] },
      ]);
      await render([stationReadings[1]!]);
      expect(latest(stage)[1]?.["pump-0"]).toEqual({});
      expect(latest(stage)[3]).toEqual({ pipe: { speed: 85 } });
      expect(executor).toHaveBeenCalledTimes(2);
      await act(async () => {
        controller.importDocument(documentForStations(true));
      });
      await flush();
      expect(latest(stage)[1]).toEqual({ "pump-0": { temp: 85 }, "pump-1": {} });
      expect(latest(stage)[3]).toEqual({ pipe: { flow: 85 } });
      expect(latest(peerStage)[1]).toEqual({ "pump-0": { temp: 7 }, "pump-1": {} });
      expect(latest(peerStage)[3]).toEqual({ pipe: { flow: 7 } });
      vi.useFakeTimers({ now: 100 });
      try {
        const periodic = [
          {
            ...stationReadings[0]!,
            sequence: 9,
            receivedAt: 100,
            reporting: "periodic" as const,
            maxAgeMs: 100,
          },
        ];
        await render(periodic, false);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(99);
        });
        expect(latest(stage)[3]).toEqual({ pipe: { speed: 35 } });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1);
        });
        expect(latest(stage)[1]?.["pump-1"]).toEqual({});
        expect(latest(stage)[3]).toEqual({ pipe: {} });
        expect(latest(peerStage)[3]).toEqual({ pipe: { flow: 7 } });
        await act(async () => {
          controller.importDocument(documentForStations());
        });
        const restarted = [{ ...stationReadings[0]!, value: 17, sequence: 1 }];
        await render(restarted, false);
        expect(latest(stage)[3]).toEqual({ pipe: { flow: 17 } });
      } finally {
        vi.useRealTimers();
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("does not reuse a detached display's readings when a controller is remounted at another station", async () => {
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);
    function singleStation(connectionId: string) {
      const doc = stationDocument(createDoc(), createNode("pump", "Pump"));
      doc.nodes = doc.nodes.slice(0, 1);
      delete doc.dataSources.bindings["pump-1"];
      doc.dataSources.bindings["pump-0"]!.connectionId = connectionId;
      doc.dataSources.connections[connectionId] = readyConnection(
        connectionId,
        connectionId,
        "https://station.test",
      );
      delete doc.dataSources.connections[connectionId]!.deviceEndpoints;
      return doc;
    }
    const controller = createEditorController({ initialDocument: singleStation("a") });
    const root = createRoot(document.createElement("div"));
    try {
      await act(async () =>
        root.render(
          <ReactEditorShell
            controller={controller}
            mode={EditorMode.DISPLAY}
            scopedBindingValues={[stationReadings[0]!]}
          />,
        ),
      );
      expect(controller.getSnapshot().nodeBindingValues["pump-0"]).toEqual({ temp: 35 });
      await act(async () => root.render(null));
      controller.importDocument(singleStation("b"));
      await act(async () =>
        root.render(<ReactEditorShell controller={controller} mode={EditorMode.DISPLAY} />),
      );
      expect(controller.getSnapshot().nodeBindingValues["pump-0"]).toEqual({});
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("isolates same-device pipe direction and speed in DISPLAY and skips unused sources", async () => {
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);
    const pipe = createPipeNode("pipe", {
      connectionId: "a",
      deviceId: "pump",
      propertyId: "flow",
    });
    if (pipe.geometryData?.kind !== "pipe_path") throw new Error("Expected pipe");
    pipe.geometryData.flowSpeedMode = "value";
    pipe.geometryData.flowSpeedBinding = {
      connectionId: "b",
      deviceId: "pump",
      propertyId: "flow",
    };
    const doc = createDoc([pipe]);
    for (const id of ["a", "b", "unused"])
      doc.dataSources.connections[id] = readyConnection(id, id, "https://" + id + ".test");
    const controller = createEditorController({ initialDocument: doc });
    const executor = vi.fn<DataRequestExecutor>(async (request) => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          deviceId: "pump",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [
            {
              key: "flow",
              desc: "Flow",
              valueType: "number",
              value: request.url.startsWith("https://a.test/") ? 42 : 88,
            },
          ],
        },
      ]),
    }));
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ReactEditorShell
            controller={controller}
            mode={EditorMode.DISPLAY}
            dataRequestExecutor={executor}
          />,
        ),
      );
      await flush();
      expect(vi.mocked(stage.setBindingValues).mock.calls.at(-1)?.[3]).toEqual({
        pipe: { flow: 42, speed: 88 },
      });
      expect(executor.mock.calls.map(([request]) => new URL(request.url).host).sort()).toEqual([
        "a.test",
        "b.test",
      ]);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
  it("isolates multi-connection same-deviceId telemetry in DISPLAY mode, preserves host bindingValues on exit, never pollutes ObservedBindingIndex, and exposes dataService facet", async () => {
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);

    const executor: DataRequestExecutor = vi.fn(async (request) => {
      if (request.url.startsWith("https://a.example.com/realtime")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "pump-01",
              runningStatus: 42,
              runningStatusEnum: [{ value: 42, desc: "运行中" }],
              data: [{ key: "temp", desc: "温度", valueType: "number", value: 21.5, unit: "°C" }],
            },
          ]),
        };
      }
      if (request.url.startsWith("https://b.example.com/realtime")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "pump-01",
              runningStatus: 17,
              runningStatusEnum: [{ value: 17, desc: "停机" }],
              data: [{ key: "temp", desc: "温度", valueType: "number", value: 88.0, unit: "°C" }],
            },
          ]),
        };
      }
      if (request.url.startsWith("https://pipe.example.com/realtime")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "pipe-dev",
              runningStatus: 1,
              runningStatusEnum: [{ value: 1, desc: "ON" }],
              data: [{ key: "flow", desc: "流向", valueType: "boolean", value: true }],
            },
          ]),
        };
      }
      return { status: 404, contentType: "application/json", body: "{}" };
    });

    const n1 = createNode("n1", "North Pump");
    const n2 = createNode("n2", "South Pump");
    const pipe = createPipeNode("p1", {
      connectionId: "conn-pipe",
      deviceId: "pipe-dev",
      propertyId: "flow",
    });

    const doc = createDoc([n1, n2, pipe]);
    doc.dataSources.connections["conn-a"] = readyConnection(
      "conn-a",
      "Conn A",
      "https://a.example.com",
    );
    doc.dataSources.connections["conn-b"] = readyConnection(
      "conn-b",
      "Conn B",
      "https://b.example.com",
    );
    doc.dataSources.connections["conn-pipe"] = readyConnection(
      "conn-pipe",
      "Conn Pipe",
      "https://pipe.example.com",
    );
    doc.dataSources.bindings["n1"] = { nodeId: "n1", connectionId: "conn-a", deviceId: "pump-01" };
    doc.dataSources.bindings["n2"] = { nodeId: "n2", connectionId: "conn-b", deviceId: "pump-01" };

    const controller = createEditorController({ initialDocument: doc });
    const shellRef = createRef<ReactEditorShellHandle>();
    const hostValues = { "host:metric": 7 };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    // Start in EDIT mode -> zero realtime requests
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={EditorMode.EDIT}
          bindingValues={hostValues}
          dataRequestExecutor={executor}
          shellRef={shellRef}
        />,
      );
    });
    await flush();
    expect(executor).not.toHaveBeenCalled();

    // Verify shellRef read-only dataService facet
    expect(shellRef.current?.dataService.listNodeDeviceBindings()).toHaveLength(2);
    expect(shellRef.current?.dataService.findBoundNodeIdsByDevice("conn-a", "pump-01")).toEqual([
      "n1",
    ]);

    // Switch to DISPLAY mode -> subscribes to conn-a, conn-b, and conn-pipe (pipe flow!)
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={EditorMode.DISPLAY}
          bindingValues={hostValues}
          dataRequestExecutor={executor}
          shellRef={shellRef}
        />,
      );
    });
    await flush(50);

    expect(stage.setBindingValues).toHaveBeenLastCalledWith(
      expect.objectContaining({
        "host:metric": 7,
      }),
      {
        n1: { runningStatus: 42, temp: 21.5 },
        n2: { runningStatus: 17, temp: 88.0 },
      },
      {
        n1: { runningStatus: "运行中" },
        n2: { runningStatus: "停机" },
      },
      {
        p1: { flow: true },
      },
    );
    expect(shellRef.current?.dataService.getNodeDeviceRealtime("n1").runningStatus).toBe(42);
    expect(shellRef.current?.dataService.getNodeDeviceRealtime("n2").runningStatus).toBe(17);

    // Switch back to EDIT mode -> clears node-scoped telemetry, restores host bindingValues,
    // and display-mode keys MUST NOT leak into ObservedBindingIndex!
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={EditorMode.EDIT}
          bindingValues={hostValues}
          dataRequestExecutor={executor}
          shellRef={shellRef}
        />,
      );
    });
    await flush();

    expect(controller.getSnapshot().bindingValues).toEqual({ "host:metric": 7 });
    expect(controller.getSnapshot().nodeBindingValues).toEqual({});
    expect(controller.getSnapshot().nodeEnumLabels).toEqual({});
    expect(controller.getSnapshot().pipeBindingValues).toEqual({});
    expect(stage.setBindingValues).toHaveBeenLastCalledWith({ "host:metric": 7 });
    await act(async () => {
      controller.actions.setSelectedNodeIds(["p1"]);
    });
    expect(
      container
        .querySelector('.ek-node-tabs [role="tab"][aria-selected="true"]')
        ?.textContent?.trim(),
    ).toBe("动效");
    expect(container.querySelector(".ek-device-card")).toBeNull();

    await act(async () => root.unmount());
    container.remove();
  }, 15_000);

  it("preserves saved propertyId on offline/field-omitted degradation, renders binding degradation notices with Configure data sources CTA, exposes dataService on context, and resumes 401 pause on dataAuthRevision change", async () => {
    const stage = createMockStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);

    let authAccepted = false;
    const offlineRealtime = true;
    const executor: DataRequestExecutor = vi.fn(async (request) => {
      if (request.url.startsWith("https://secure.example.com/realtime")) {
        if (!authAccepted) {
          return { status: 401, contentType: "application/json", body: '{"error":"unauthorized"}' };
        }
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "pump-01",
              runningStatus: 42,
              runningStatusEnum: [{ value: 42, desc: "Running" }],
              data: [{ key: "temp", desc: "Temp", valueType: "number", value: 30, unit: "°C" }],
            },
          ]),
        };
      }
      if (request.url.startsWith("https://degraded.example.com/realtime")) {
        if (offlineRealtime) {
          return { status: 503, contentType: "application/json", body: '{"error":"down"}' };
        }
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "pump-01",
              runningStatus: 42,
              runningStatusEnum: [{ value: 42, desc: "Running" }],
              data: [{ key: "other", desc: "Other", valueType: "number", value: 1 }],
            },
          ]),
        };
      }
      if (request.url.startsWith("https://degraded.example.com/devices")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ deviceId: "pump-99", deviceName: "Other Pump" }]),
        };
      }
      return { status: 404, contentType: "application/json", body: "{}" };
    });

    const node = createNode("n1", "Pump Node");
    node.businessData.dataBindings = [
      {
        id: "b1",
        propertyId: "legacy_prop",
        propertyName: "Legacy Prop",
        relativeVisual: {
          x: 0,
          y: 0,
          fontSize: 12,
          fill: "#000000",
          fontFamily: "sans-serif",
          align: "left",
          visible: true,
        },
        format: { unit: "bar", precision: 1 },
      },
    ];

    const doc = createDoc([node]);
    doc.dataSources.connections["conn-degraded"] = readyConnection(
      "conn-degraded",
      "Degraded Source",
      "https://degraded.example.com",
    );
    doc.dataSources.bindings["n1"] = {
      nodeId: "n1",
      connectionId: "conn-degraded",
      deviceId: "pump-01",
    };

    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { selectedNodeIds: ["n1"] },
    });
    const seenContextBindings: number[] = [];

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          locale="en-US"
          dataRequestExecutor={executor}
          renderPropertiesExtension={(ctx) => {
            seenContextBindings.push(ctx.dataService.listNodeDeviceBindings().length);
            return (
              <div data-testid="ext-count">{ctx.dataService.listNodeDeviceBindings().length}</div>
            );
          }}
        />,
      );
    });
    await flush();

    // Context exposes read-only dataService facet
    expect(seenContextBindings.at(-1)).toBe(1);
    expect(container.querySelector('[data-testid="ext-count"]')?.textContent).toBe("1");

    // Saved device missing from latest deviceList -> warning notice while preserving binding
    expect(container.textContent).toContain(
      "Saved device pump-01 was not found in the latest device list.",
    );
    expect(controller.exportDocument().dataSources.bindings["n1"]?.deviceId).toBe("pump-01");
    expect(controller.exportDocument().nodes[0]?.businessData.dataBindings[0]?.propertyId).toBe(
      "legacy_prop",
    );

    // Incomplete endpoints notice -> clicking "Configure data sources" opens left panel data view
    await act(async () => {
      controller.actions.saveDataDeviceEndpoint({
        connectionId: "conn-degraded",
        kind: "deviceRealtime",
        request: null,
      });
    });
    expect(container.textContent).toContain(
      "Data source Degraded Source is missing the Device list or Device realtime data endpoint.",
    );
    const openDsBtn = [...container.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Configure data sources",
    )!;
    await act(async () => openDsBtn.click());
    expect(
      container.querySelector('[data-shell-panel="resources"]')?.getAttribute("data-panel-view"),
    ).toBe("data");

    // Test 401 auth pause resumed by string dataAuthRevision change in DISPLAY mode
    const secureDoc = createDoc([createNode("n2", "Secure Pump")]);
    secureDoc.dataSources.connections["conn-sec"] = {
      ...readyConnection("conn-sec", "Secure API", "https://secure.example.com"),
      auth: { kind: "bearer", credentialRef: "tok" },
    };
    secureDoc.dataSources.bindings["n2"] = {
      nodeId: "n2",
      connectionId: "conn-sec",
      deviceId: "pump-01",
    };
    await act(async () => {
      controller.resetDocument(secureDoc, { lifecycleType: "replace", reason: "test-auth" });
    });

    const creds = [{ ref: "tok", label: "Token", available: true }];
    const shellRef = createRef<ReactEditorShellHandle>();
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={EditorMode.DISPLAY}
          dataRequestExecutor={executor}
          dataCredentials={creds}
          dataAuthRevision="rev-1"
          shellRef={shellRef}
        />,
      );
    });
    await flush(50);
    expect(shellRef.current?.dataService.getNodeDeviceRealtime("n2").status).toBe("paused");

    authAccepted = true;
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={EditorMode.DISPLAY}
          dataRequestExecutor={executor}
          dataCredentials={creds}
          dataAuthRevision="rev-2"
          shellRef={shellRef}
        />,
      );
    });
    await flush(50);
    expect(shellRef.current?.dataService.getNodeDeviceRealtime("n2").status).toBe("ready");
    expect(shellRef.current?.dataService.getNodeDeviceRealtime("n2").runningStatus).toBe(42);

    await act(async () => root.unmount());
    container.remove();
  }, 15_000);
});
