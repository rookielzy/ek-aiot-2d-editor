import { registerMotionEffect } from "../runtime/customEffect";
import Konva from "konva";
import type { DataRequestExecutor } from "../data-sources/service";
import { vi, expect } from "vitest";
import type { NodeInstance, PipeGeometryData, EditorDocument } from "../types/schema";
import type { ReadonlyEditorDocument } from "../commands/types";
import type { BindingValues } from "../types/runtime";

export function stubCanvas() {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const context: Partial<CanvasRenderingContext2D> = {
      canvas: this,
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      getImageData: () => ({ data: pixels, width: 10, height: 10, colorSpace: "srgb" }),
      measureText: () => ({ width: 40 }) as TextMetrics,
    };
    return new Proxy(context, {
      get: (target, property) => Reflect.get(target, property) ?? vi.fn(),
    }) as CanvasRenderingContext2D;
  });
}

export function device(): NodeInstance {
  return {
    id: "device",
    type: "rect",
    name: "Device",
    visual: {
      x: 20,
      y: 20,
      width: 100,
      height: 60,
      rotation: 90,
      zIndex: 0,
      scaleX: 2,
      scaleY: 3,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },

    businessData: {
      dataBindings: [
        {
          id: "temp",
          propertyId: "t",
          propertyName: "温度",
          format: { unit: "°C", precision: 1 },
          relativeVisual: {
            x: 5,
            y: -20,
            fontSize: 14,
            fill: "#222",
            align: "left",
            fontFamily: "Arial",
            visible: true,
          },
        },
      ],
    },
  };
}

export function manualFrames() {
  const pending = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => pending.delete(id));
  return {
    pending,
    frame(time: number) {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    },
  };
}

export function pipe(id: string, overrides: Partial<PipeGeometryData> = {}): NodeInstance {
  return {
    ...device(),
    id,
    type: "pipe_path",
    businessData: { dataBindings: [] },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: true,
      flowEnabled: true,
      ...overrides,
    },
  };
}

export const measuredPipe = pipe("measured", {
  flowBinding: { connectionId: "station", deviceId: "pump", propertyId: "state" },
  flowActiveValues: [1],
  flowReverseValues: [2],
  flowSpeedMode: "value",
  flowSpeedBinding: { connectionId: "station", deviceId: "pump", propertyId: "speed" },
});

export function overlay(stage: Konva.Stage, id: string) {
  return stage.findOne<Konva.Group>("#" + id)!.findOne<Konva.Line>("Line")!;
}

export function playbackDocument(doc: EditorDocument): EditorDocument {
  return {
    ...doc,
    nodes: [device(), measuredPipe],
    topologicalConnections: [],
    dataSources: {
      bindings: { device: { nodeId: "device", connectionId: "station", deviceId: "pump" } },
      connections: {
        station: {
          id: "station",
          name: "Station",
          baseUrl: "https://station.test/api",
          auth: { kind: "none" },
          timeoutMs: 5000,
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
      },
    },
  };
}

export function eventDocument(doc: EditorDocument) {
  const result = playbackDocument(doc);
  result.nodes[0]!.motion = { events: [{ id: "focus", event: "focus", color: "#123456" }] };
  return result;
}
export async function verifyPipePlayback(
  container: HTMLElement,
  display: (
    motionPaused: boolean,
    bindingValues: BindingValues,
    previewSource?: "live" | "none",
    allowSimulation?: boolean,
  ) => Promise<void>,
  run: (action: () => void) => Promise<void>,
) {
  const { frame } = manualFrames();
  const findStage = () => Konva.stages.find((stage) => container.contains(stage.container()))!;
  const forward = { "pump:state": 1, "pump:speed": 40, "pump:t": 25 };
  const reverse = { "pump:state": 2, "pump:speed": 20, "pump:t": 35 };
  await display(false, forward);
  const stage = findStage();
  const button = container.querySelector<HTMLButtonElement>('[data-motion-source="device"]')!;
  button.focus();
  expect(stage.find(".motion-event")).toHaveLength(1);
  button.blur();
  expect(stage.find(".motion-event")).toHaveLength(0);
  const offset = () => overlay(stage, "measured").dashOffset();
  frame(0);
  frame(100);
  expect(offset()).toBeCloseTo(20);
  await display(true, forward);
  await display(true, reverse);
  frame(250);
  expect(findStage()).toBe(stage);
  expect(offset()).toBeCloseTo(20);
  expect(stage.findOne<Konva.Group>("#device")!.findOne<Konva.Text>("Text")!.text()).toContain(
    "35.0",
  );
  await display(false, reverse);
  frame(10000);
  frame(10100);
  expect(findStage()).toBe(stage);
  expect(offset()).toBeCloseTo(22);
  const { click, set, findControl, openDebugTab, openViewerPopover, byTestId } = rotationControls(
    container,
    run,
  );
  await openViewerPopover();
  const qualityTrigger = container.querySelector<HTMLElement>('[name="viewerQuality"]')!;
  await run(() => {
    qualityTrigger.focus();
    qualityTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  });
  await run(() => {});
  let qualityOverlay = container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
  if (!qualityOverlay) {
    await new Promise((resolve) => setTimeout(resolve, 15));
    await run(() => {});
    qualityOverlay = container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
  }
  expect(
    Array.from(qualityOverlay!.querySelectorAll<HTMLElement>('[role="option"]'), (o) =>
      o.getAttribute("data-value"),
    ),
  ).toEqual(["auto", "high", "balanced", "performance", "static"]);
  await run(() => {
    qualityOverlay!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });
  await run(() => {});
  await set("viewerQuality", "static");
  frame(10200);
  expect(offset()).toBeCloseTo(22);
  expect(container.querySelector("[data-motion-metrics]")?.textContent).toContain("100.0 ms");
  await set("viewerQuality", "auto");
  const temperature = () =>
    findStage().findOne<Konva.Group>("#device")!.findOne<Konva.Text>("Text")!.text();
  await display(false, forward, "none");
  expect(temperature()).not.toContain("25.0");
  await display(false, forward, "live");
  expect(temperature()).toContain("25.0");
  await display(false, reverse, "live");
  expect(temperature()).toContain("35.0");
  await display(false, reverse, "none");
  expect(temperature()).not.toContain("35.0");
  const real = { ...forward, "pump:t": 17 };
  await display(false, real, "live", true);
  await openDebugTab("simulation");
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  expect(temperature()).toContain("42.0");
  await display(false, { ...real, "pump:t": 23 }, "live", true);
  expect(temperature()).toContain("42.0");
  await click("simulationSample-0");
  expect(temperature()).toContain("23.0");
  await display(false, real, "live", false);
  expect(byTestId("debug-capsule-simulation")).toBeNull();
  expect(findControl("simulateInputs")).toBeNull();
  expect(temperature()).toContain("17.0");
  await display(false, real, "live", true);
  await openDebugTab("simulation");
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  await display(false, real);
  expect(byTestId("debug-capsule-simulation")).toBeNull();
  expect(findControl("simulateInputs")).toBeNull();
  expect(temperature()).toContain("17.0");
}

export async function verifyRotation(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  history: {
    undo: () => void;
    redo: () => void;
    setSelectedNodeIds: (ids: string[]) => void;
    deleteSelectedNodes: () => void;
  },
  read: () => ReadonlyEditorDocument,
  setMode: (mode: "edit" | "preview" | "display") => Promise<void>,
) {
  const tab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (t) => t.textContent?.trim() === tabName,
  );
  expect(tab).toBeDefined();
  await run(() => tab!.click());
  const { findControl, control, click, set, setPurpose, byTestId, openViewerPopover } =
    rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => /Layers|图层/.test(t.textContent ?? ""))!
      .click(),
  );
  await click("layerMotion-measured");
  expect(findControl("motion-flow")).toBeTruthy();
  expect(findControl("motion-scale")).toBeNull();
  await click("layerMotion-device");
  expect(document.activeElement === control("motionSearch")).toBe(true);
  expect(findControl("motion-flow")).toBeNull();
  expect(findControl("motion-blank")).toBeTruthy();
  await set("motionSearch", "scale");
  expect(findControl("motion-move")).toBeNull();
  await click("motion-scale");
  expect(control("transformKind").value).toBe("scale");
  expect(read().nodes[0]?.motion).toBeUndefined();
  await set("transformPeriodMs", "3456");
  await click("addMotion");
  await click("motion-move");
  await click("continueTransform");
  expect(control("transformPeriodMs").value).toBe("3456");
  await click("addMotion");
  await click("motion-breathe");
  await click("discardTransform");
  expect(control("transformPeriodMs").value).toBe("2000");
  await click("addStyle");
  await set("style-name-0", "Running");
  await set("style-priority-0", "80");
  await click("addStyle");
  await set("style-name-1", "Fault");
  await set("style-priority-1", "80");
  const dragStyle = async () => {
    const headers = container.querySelectorAll<HTMLElement>('section > [draggable="true"]');
    const start = new Event("dragstart", { bubbles: true });
    Object.defineProperty(start, "dataTransfer", { value: { setData: () => {} } });
    await run(() => headers[1]!.dispatchEvent(start));
    await run(() =>
      headers[0]!.dispatchEvent(new Event("drop", { bubbles: true, cancelable: true })),
    );
  };
  await dragStyle();
  expect(control("style-name-0").value).toBe("Fault");
  await dragStyle();
  await click("style-up-1");
  expect(control("style-name-0").value).toBe("Fault");
  expect(container.querySelector("[data-style-decisions]")?.textContent).toContain("Fault");
  await click("soloStyle-1");
  expect(container.querySelectorAll("[data-style-decisions]")[1]?.textContent).toContain("Running");
  await click("stopStyles");
  await click("previewStyles");
  expect(read().nodes[0]?.motion).toBeUndefined();
  await run(() =>
    control("style-name-0").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  expect(findControl("stopStyles")).toBeNull();
  await set("style-equals-1", "false");
  await click("applyStyles");
  expect(read().nodes[0]?.motion?.styles?.map((r) => r.name)).toEqual(["Fault", "Running"]);
  await click("style-up-1");
  expect(control("style-simulated-0").value).toBe("true");
  await run(() => history.undo());
  expect(read().nodes[0]?.motion).toBeUndefined();
  expect(findControl("purpose")).toBeNull();
  expect(
    container.querySelector('[data-testid="toolbar-canvas-purpose-trigger"]')?.textContent,
  ).toMatch(/生产监控|Production monitoring/);
  const originalDocument = JSON.stringify(read());
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  const point = () =>
    Konva.stages
      .find((s) => container.contains(s.container()))!
      .findOne<Konva.Group>("#device")!
      .findOne<Konva.Text>("Text")!
      .text();
  expect(point()).toMatch(/模拟|Simulated/);
  expect(point()).toContain("42.0");
  await set("simulationType-0", "offline");
  expect(point()).toContain("--");
  await click("simulateInputs");
  expect(JSON.stringify(read())).toBe(originalDocument);
  await setPurpose("mixed");
  expect(read().canvas.motion?.purpose).toBe("mixed");
  await run(() => history.undo());
  expect(read().canvas.motion).toEqual(JSON.parse(originalDocument).canvas.motion);
  await click("addRotation");
  await run(() =>
    control("rpm").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(findControl("applyRotation")).toBeNull();
  expect(read().nodes[0]?.motion).toBeUndefined();
  await setPurpose("process");
  expect(control("transformKind").value).toBe("breathe");
  expect(control("transformTarget").value).toBe("body");
  await set("transformKind", "opacity");
  await set("transformTarget", "whole");
  await set("transformMin", "-1");
  expect(control("applyTransform").disabled).toBe(true);
  await set("transformMin", "0.25");
  const { frame } = manualFrames();
  await click("previewTransform");
  const measurement = Konva.stages
    .find((s) => container.contains(s.container()))!
    .findOne<Konva.Group>("#device")!
    .findOne<Konva.Text>("Text")!;
  expect(measurement.getAbsoluteOpacity()).toBeCloseTo(0.25);
  await set("transformScope", "object");
  await set("transformRate", "2");
  await click("pauseTransform");
  await click("resetTransform");
  expect(measurement.getAbsoluteOpacity()).toBeCloseTo(0.25);
  await click("resumeTransform");
  await click("stopTransform");
  expect(measurement.getAbsoluteOpacity()).toBe(1);
  await click("applyTransform");
  expect(read().nodes[0]?.motion?.transform).toMatchObject({
    kind: "opacity",
    target: "whole",
    min: 0.25,
  });
  await set("transformIndex", "1");
  await set("transformKind", "move");
  const modes = () =>
    Array.from(control("transformComposition").querySelectorAll("option"), (o) => o.value);
  expect(modes()).toEqual(["add", "replace"]);
  await set("transformSpace", "absolute");
  expect(modes()).toEqual(["replace"]);
  await set("transformKind", "scale");
  expect(modes()).toEqual(["multiply", "replace"]);
  await click("previewTransform");
  await set("transformScope", "object");
  expect(measurement.getAbsoluteOpacity()).toBeCloseTo(0.25);
  await click("applyTransform");
  expect(read().nodes[0]?.motion?.transform?.additional?.[0]).toMatchObject({
    kind: "scale",
    composition: "multiply",
  });
  await set("transformIndex", "1");
  await click("deleteTransform");
  expect(read().nodes[0]?.motion?.transform?.kind).toBe("opacity");
  await click("deleteTransform");
  expect(read().nodes[0]?.motion).toBeUndefined();
  control("addRotation").focus();
  await click("addRotation");
  await set("direction", "counterclockwise");
  await set("rpm", "15");
  await set("pivotX", "25");
  await set("pivotY", "75");
  const currentStage = () => Konva.stages.find((s) => container.contains(s.container()))!;
  const angle = () =>
    currentStage().findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation();
  await click("previewRotation");
  frame(0);
  frame(1000);
  expect(angle()).toBe(-90);
  await click("pauseRotation");
  frame(3000);
  expect(angle()).toBe(-90);
  await click("resetRotation");
  expect(angle()).toBe(0);
  await set("previewScope", "canvas");
  await click("resumeRotation");
  frame(4000);
  frame(4500);
  expect(angle()).toBe(-45);
  await click("exitRotation");
  expect(angle()).toBe(0);
  expect(read().nodes[0]?.motion).toBeUndefined();
  await click("applyRotation");
  expect(document.activeElement === control("editRotation")).toBe(true);
  const saved = { direction: "counterclockwise", rpm: 15, pivotX: 25, pivotY: 75, enabled: true };
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);
  await click("inspectMotion");
  expect(container.querySelector("[data-motion-report]")?.textContent).toContain("device");
  await click("locateRotation");
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);
  await click("editRotation");
  await set("rpm", "50");
  await run(() => history.undo());
  expect(read().nodes[0]?.motion).toBeUndefined();
  expect(findControl("applyRotation")).toBeNull();
  await run(() => history.redo());
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);
  const key = (name: string, key: string) =>
    run(() =>
      control(name).dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      ),
    );
  await set("quickRpm", "30");
  frame(5000);
  frame(5500);
  expect(angle()).toBe(-90);
  await key("quickRpm", "Escape");
  expect(angle()).toBe(0);
  expect(control("quickRpm").value).toBe("15");
  await set("quickRpm", "25");
  await key("quickRpm", "Enter");
  expect(read().nodes[0]?.motion?.rotation?.rpm).toBe(25);
  await set("quickRpm", "35");
  await run(() => {
    control("quickRpm").focus();
    control("quickRpm").blur();
  });
  expect(read().nodes[0]?.motion?.rotation?.rpm).toBe(35);
  await set("rotationRange", "40");
  await set("rotationRange", "50");
  frame(6000);
  frame(6500);
  expect(angle()).toBe(-150);
  expect(read().nodes[0]?.motion?.rotation?.rpm).toBe(35);
  await run(() => control("rotationRange").dispatchEvent(new Event("change", { bubbles: true })));
  expect(read().nodes[0]?.motion?.rotation?.rpm).toBe(50);
  expect(angle()).toBe(0);
  for (const rpm of [35, 25, 15]) {
    await run(() => history.undo());
    expect(read().nodes[0]?.motion?.rotation?.rpm).toBe(rpm);
  }
  await click("rotationEnabled");
  expect(read().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  await click("editRotation");
  await click("draftEnabled");
  await click("previewRotation");
  frame(7000);
  frame(7500);
  expect(angle()).toBe(-45);
  await setMode("preview");
  await click("inspectMotion");
  expect(findControl("locateRotation")).toBeNull();
  await click("inspectMotion");
  frame(8000);
  frame(8500);
  expect(angle()).toBe(0);
  expect(findControl("applyRotation")).toBeNull();
  expect(findControl("addStyle")?.matches(":disabled") ?? true).toBe(true);
  expect(findControl("applyTransform")?.disabled ?? true).toBe(true);
  await setMode("edit");
  await click("continueRotation");
  expect((control("draftEnabled") as HTMLInputElement).checked).toBe(true);
  await click("cancelRotation");
  await click("discardRotation");
  expect(read().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  await click("rotationEnabled");
  await click("editRotation");
  await set("speedUnit", "rps");
  expect(control("rpm").value).toBe("0.25");
  await set("speedUnit", "seconds");
  expect(control("rpm").value).toBe("4");
  await set("rpm", "2");
  await set("timingMode", "custom");
  await set("repeat", "count");
  await set("iterations", "2");
  await set("alternate", "yes");
  await set("easing", "quadratic");
  await set("delayMs", "250");
  expect(control("easing").closest("details")?.querySelector("summary")?.textContent).toContain(
    "250",
  );

  await set("stop", "position");
  await set("stopPercent", "75");
  await click("previewRotation");
  frame(9000);
  frame(10250);
  expect(angle()).toBeCloseTo(-90);
  await click("stopRotation");
  expect(angle()).toBe(-270);
  await click("triggerRotation");
  expect(angle()).toBe(0);
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    rpm: 30,
    timing: { iterations: 2, alternate: true, easing: "quadratic", delayMs: 250 },
  });
  await click("editRotation");
  expect(control("stopPercent").value).toBe("75");
  await click("cancelRotation");
  await run(() => history.undo());
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);
  await click("editRotation");
  await set("rpm", "22");
  await click("previewRotation");
  await click("cancelRotation");
  expect(angle()).toBe(0);
  await click("continueRotation");
  expect(control("rpm").value).toBe("22");
  await key("rpm", "Escape");
  await click("discardRotation");
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);
  await click("editRotation");
  await set("rpm", "33");
  await run(() => history.setSelectedNodeIds(["measured"]));
  await click("saveRotation");
  expect(read().nodes[0]?.motion?.rotation?.rpm).toBe(33);
  expect(read().nodes[1]?.motion).toBeUndefined();
  await run(() => history.undo());
  await run(() => history.setSelectedNodeIds(["device"]));
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("editRotation");
  await set("rpm", "44");
  await click("previewRotation");
  await run(() => history.deleteSelectedNodes());
  expect(findControl("applyRotation")).toBeNull();
  expect(currentStage().findOne(".rotation-illustration")).toBeUndefined();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    tabName === "动效" ? "目标" : "target",
  );
  await run(() => history.undo());
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);
  const before = JSON.stringify(read());
  await setMode("display");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  const body = stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!;
  expect(findControl("rotationEnabled")?.disabled ?? true).toBe(true);
  frame(0);
  frame(1000);
  expect(body.rotation()).toBe(-90);
  expect(body.offset()).toEqual({ x: 25, y: 45 });
  expect(stage.findOne<Konva.Text>(".rotation-illustration")?.isVisible()).toBe(true);
  expect(stage.findOne<Konva.Text>(".rotation-illustration")?.text()).toContain(
    tabName === "动效" ? "示意" : "Illustrative",
  );
  expect(JSON.stringify(read())).toBe(before);
  await openViewerPopover();
  expect(byTestId("motion-viewer-source-switch")).toBeNull();
  expect(findControl("viewerSource")).toBeNull();
  await setMode("preview");
  await openViewerPopover();
  const sourceSwitch = byTestId<HTMLButtonElement>("motion-viewer-source-switch")!;
  expect(sourceSwitch.getAttribute("aria-checked")).toBe("false");
  await run(() => sourceSwitch.click());
  await run(() => {});
  expect(sourceSwitch.getAttribute("aria-checked")).toBe("true");
  expect(byTestId("motion-viewer-popover")?.textContent).toContain(
    tabName === "动效" ? "只读实时" : "live",
  );
  await set("viewerTarget", "device");
  control("viewerPause").focus();
  await click("viewerPause");
  expect(document.activeElement === control("viewerPause")).toBe(true);
  frame(2000);
  frame(2500);
  expect(angle()).toBe(0);
  await click("viewerPause");
  await openViewerPopover();
  await set("viewerRate", "2");
  frame(3000);
  frame(3500);
  expect(angle()).toBe(-90);
  await set("viewerMode", "static");
  frame(4000);
  expect(angle()).toBe(-90);
  await setMode("edit");
  expect(findControl("viewerPause")).toBeNull();
  await setMode("preview");
  await openViewerPopover();
  expect(
    byTestId<HTMLButtonElement>("motion-viewer-source-switch")?.getAttribute("aria-checked"),
  ).toBe("false");
  expect(control("viewerTarget").textContent).toMatch(/全部对象|All objects/);
  expect(JSON.stringify(read())).toBe(before);
}

function rotationControls(container: HTMLElement, run: (action: () => void) => Promise<void>) {
  const findControl = (name: string) =>
    container.querySelector<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
      `[name="${name}"]`,
    );
  function control(name: string) {
    const element = findControl(name);
    if (!element) throw new Error(`Missing rotation control: ${name}`);
    return element;
  }
  const click = (name: string) => run(() => control(name).click());
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    container.querySelector<T>(`[data-testid="${id}"]`);
  const openViewerPopover = async () => {
    if (byTestId("motion-viewer-popover")) return;
    const trigger = byTestId<HTMLButtonElement>("motion-viewer-settings-trigger");
    if (!trigger) throw new Error("Missing motion-viewer-settings-trigger");
    await run(() => trigger.click());
    await run(() => {});
  };
  const openDebugTab = async (tab: "simulation" | "timeline" | "diagnostics") => {
    const tabBtn = byTestId(`debug-dock-tab-${tab}`);
    if (tabBtn) {
      await run(() => tabBtn.click());
      return;
    }
    const capsule = byTestId(`debug-capsule-${tab}`);
    if (capsule) {
      await run(() => capsule.click());
      return;
    }
    const trigger = byTestId("motion-debug-dock-trigger");
    if (!trigger) throw new Error(`Missing debug dock trigger or capsule for tab: ${tab}`);
    await run(() => trigger.click());
    const openedTab = byTestId(`debug-dock-tab-${tab}`);
    if (openedTab) await run(() => openedTab.click());
  };
  const setPurpose = async (purpose: string) => {
    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="toolbar-canvas-purpose-trigger"]',
    );
    if (!trigger) throw new Error("Missing toolbar canvas purpose trigger");
    await run(() => trigger.click());
    const option = container.querySelector<HTMLButtonElement>(
      `[data-testid="toolbar-canvas-purpose-popover"] [data-purpose="${purpose}"]`,
    );
    if (!option) throw new Error(`Missing canvas purpose option: ${purpose}`);
    await run(() => option.click());
  };
  const set = async (name: string, value: string) => {
    const element = control(name);
    if (element.getAttribute("role") === "combobox") {
      await run(() => {
        element.focus();
        element.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await run(() => {});
      const escaped = value.replace(/["\\]/g, "\\$&");
      let option = container.querySelector<HTMLElement>(
        `[data-ek-ui-overlay="select"] [role="option"][data-value="${escaped}"]`,
      );
      if (!option) {
        await new Promise((resolve) => setTimeout(resolve, 15));
        await run(() => {});
        option = container.querySelector<HTMLElement>(
          `[data-ek-ui-overlay="select"] [role="option"][data-value="${escaped}"]`,
        );
      }
      if (!option) throw new Error(`Missing shadcn select option "${value}" for control "${name}"`);
      await run(() => {
        option!.focus();
        option!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await run(() => {});
      return;
    }
    await run(() => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(
        element,
        value,
      );
      element.dispatchEvent(
        new Event(element.tagName === "SELECT" ? "change" : "input", { bubbles: true }),
      );
    });
  };
  return {
    findControl,
    control,
    click,
    set,
    setPurpose,
    byTestId,
    openDebugTab,
    openViewerPopover,
  };
}

export function feedbackFixture(doc: EditorDocument, independent = false, multiple = false) {
  const initialDocument = playbackDocument(doc);
  initialDocument.nodes = [device()];
  initialDocument.nodes[0]!.businessData.dataBindings = [];
  if (independent) {
    initialDocument.dataSources.bindings = {};
    initialDocument.nodes[0]!.motion = {
      rotation: {
        enabled: true,
        direction: "clockwise",
        rpm: 15,
        pivotX: 50,
        pivotY: 50,
        feedback: {
          device: { connectionId: "station", deviceId: "pump" },
          propertyId: "runningStatus",
          running: 42,
        },
      },
    };
  }
  if (multiple) {
    const rule = initialDocument.nodes[0]!.motion!.rotation!;
    delete rule.feedback;
    rule.conditions = {
      op: "all",
      children: [
        {
          device: { connectionId: "station", deviceId: "pump" },
          propertyId: "runningStatus",
          type: "number",
          op: "eq",
          values: [17],
        },
        {
          op: "not",
          children: [
            {
              device: { connectionId: "station", deviceId: "service" },
              propertyId: "active",
              type: "boolean",
              op: "eq",
              values: [true],
            },
          ],
        },
      ],
    };
  }
  const executor = vi.fn<DataRequestExecutor>(async (request) => ({
    status: 200,
    contentType: "application/json",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      request.url.includes("/devices")
        ? [{ deviceId: "pump", deviceName: "Pump" }]
        : [
            {
              deviceId: "pump",
              runningStatus: 17,
              runningStatusEnum: [
                { value: 42, desc: "ON" },
                { value: 17, desc: "OFFLINE" },
              ],
              data: [
                { key: "opening", desc: "Opening", valueType: "number", value: 63, unit: "%" },
                { key: "closed", desc: "Closed", valueType: "boolean", value: false },
                { key: "active:low", desc: "Active low", valueType: "boolean", value: false },
              ],
            },
          ],
    ),
  }));
  return { initialDocument, executor };
}

export async function verifyPump(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
) {
  const { click, control, set, findControl } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("addMotion");
  const tower = read().nodes[0]?.type === "cooling_tower";
  const pivotX = tower ? 44.375 : 18.75,
    pivotY = tower ? 25 : 63.75;
  await set("motionSearch", tower ? "fan" : "pump");
  await click(tower ? "motion-tower" : "motion-pump");
  const dialog = container.querySelector(".ek-rotation-drawer")!;
  const title = tower
    ? tabName === "动效"
      ? "冷却塔"
      : "Cooling tower"
    : tabName === "动效"
      ? "水泵运行"
      : "Pump running";
  expect(dialog.getAttribute("aria-label")).toContain(title);
  expect(dialog.querySelector("header")?.textContent).toContain(title);
  await click("previewRotation");
  expect(control("feedbackSample").value).toBe("true");
  await set("feedbackSample", "false");
  expect(container.querySelector(".ek-rotation-drawer")?.textContent).toMatch(/离线|Offline/);
  await click("exitRotation");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({ enabled: false, feedback: {} });
  expect(read().nodes[0]?.motion?.rotation?.feedback?.propertyId).toBeUndefined();
  await click("editRotation");

  await vi.waitFor(() => expect(control("feedbackField").textContent).toContain("Active low"));
  await set("feedbackField", "runningStatus");
  await set("runningValue", "42");
  await set("offlineValue", "17");
  await click("draftEnabled");
  await set("speedUnit", "rps");
  expect(control("rpm").value).toBe("0.5");
  const { frame } = manualFrames();
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  const rotor = () => stage.findOne(".pump-impeller")!;
  const marker = () => stage.findOne<Konva.Text>(".rotation-feedback")?.text();
  await click("previewRotation");
  frame(0);
  frame(1000);
  expect(rotor().rotation()).toBe(180);
  expect(marker()).toMatch(/示意|Illustrative/i);
  await set("feedbackSample", "17");
  expect(marker()).toMatch(/离线|Offline/);
  expect(rotor().rotation()).toBe(0);
  await set("feedbackSample", "null");
  expect(marker()).toMatch(/未知|Null/);
  expect(read().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    target: { kind: "impeller", partId: tower ? "fan" : "impeller", version: "1" },
    rpm: 30,
    pivotX,
    pivotY,
    feedback: { running: 42, offline: 17 },
  });
  await click("editRotation");
  await click("pivot-100-50");
  expect(control("localX").value).toBe("100");
  expect(control("localY").value).toBe("30");
  await set("localX", "-12.5");
  await set("pivotY", "125");
  await click("cancelRotation");
  await click("discardRotation");
  expect(read().nodes[0]?.motion?.rotation?.pivotX).toBe(pivotX);
  await click("editRotation");
  await set("rpm", "60");
  await set("localY", "75");
  expect(control("pivotY").value).toBe("125");
  await click("resetPivot");
  expect(control("rpm").value).toBe("60");
  expect(control("pivotY").value).toBe(String(pivotY));
  await set("localX", "-12.5");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({ rpm: 60, pivotX: -12.5 });
  await click("restorePump");
  expect(read().nodes[0]?.motion?.rotation?.rpm).toBe(30);
  await click("addMotion");
  await click("motion-marker");
  expect(findControl("rpm")).toBeNull();
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation?.target).toEqual({ kind: "marker" });
}

export async function verifyRangeFill(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
  executor: ReturnType<typeof feedbackFixture>["executor"],
) {
  const { control, click, set } = rotationControls(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-rangeFill");
  await set("fillKind", "level");
  await set("clip-wave", "rect");
  await set("clipData-wave", "15 5 70 90");
  await click("hide-glass");
  await click("fillPreview");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne(".liquid-glass")?.isVisible()).toBe(false);
  await set("clip-wave", "part");
  await set("clipData-wave", "glass");
  await set("clip-glass", "part");
  expect(control("fillApply").disabled).toBe(true);
  expect(container.textContent).toContain("→");
  await set("clip-glass", "none");
  await set("clip-wave", "none");
  await click("fillPreview");
  expect(stage.findOne(".liquid-wave")).toBeTruthy();
  await set("fillKind", "ring");
  await set("fill-propertyId", "opening");
  await set("fill-sample", "25");
  await click("fillPreview");
  const fillStage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(fillStage.findOne<Konva.Arc>(".range-ring")?.angle()).toBe(90);
  expect(read().nodes[0]?.motion?.rangeFill).toBeUndefined();
  await click("fillApply");
  expect(read().nodes[0]?.motion?.rangeFill).toMatchObject({ kind: "ring", propertyId: "opening" });
  expect(fillStage.findOne(".range-ring")).toBeUndefined();

  const saved = JSON.stringify(read());
  const before = executor.mock.calls.length;
  await display();
  await vi.waitFor(() =>
    expect(fillStage.findOne<Konva.Text>(".range-feedback")?.text()).toContain(
      tabName === "动效" ? "环形进度 · 63 %" : "Ring progress · 63 %",
    ),
  );
  expect(executor.mock.calls.length).toBe(before + 1);
  expect(JSON.stringify(read())).toBe(saved);
}

export async function verifyFeedback(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
  executor: ReturnType<typeof feedbackFixture>["executor"],
) {
  const { control, click, set } = rotationControls(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-indicator");
  expect(control("feedbackField").value).toBe("active:low");
  await set("feedbackField", "");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({ enabled: false, feedback: {} });
  expect(control("rotationEnabled").disabled).toBe(true);
  await click("editRotation");
  await vi.waitFor(() => expect(control("feedbackField").textContent).toContain("Active low"));
  await set("feedbackField", "active:low");
  await set("runningValue", "false");
  await click("draftEnabled");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation?.feedback).toEqual({
    propertyId: "active:low",
    running: false,
  });
  await click("inspectRule");
  await click("locatePolicy-feedback");
  await vi.waitFor(() => expect(document.activeElement).toBe(control("feedback-empty")));
  await set("feedbackField", "runningStatus");
  await set("runningValue", "42");
  await set("offlineValue", "17");
  await set("rpm", "30");
  const { frame } = manualFrames();
  const group = () =>
    Konva.stages.find((s) => container.contains(s.container()))!.findOne<Konva.Group>("#device")!;
  const marker = () => group().findOne<Konva.Text>(".rotation-feedback")?.text();
  const angle = () => group().findOne<Konva.Rect>("Rect")!.rotation();
  const before = executor.mock.calls.length;
  await click("previewRotation");
  frame(0);
  frame(1000);
  expect(angle()).toBe(180);
  expect(marker()).toContain(tabName === "动效" ? "模拟 · 运行" : "Simulated · Running");
  await set("feedbackSample", "17");
  expect(marker()).toContain(tabName === "动效" ? "离线" : "Offline");
  await set("feedbackSample", "null");
  expect(marker()).toContain(tabName === "动效" ? "空值" : "Null");
  await set("feedbackSample", "42");
  await click("exitRotation");
  expect(executor.mock.calls.length).toBe(before);
  await set("rotationTarget", "angle");
  await set("parameterSource", "linear");
  expect(control("parameterField").textContent).not.toContain("Active low");
  await set("parameterField", "opening");
  await set("parameterSource", "piecewise");
  await set("steps", "0,60,90;50,100,0");
  expect(container.textContent).toContain(tabName === "动效" ? "区间重叠" : "Overlapping ranges");
  expect(control("applyRotation").disabled).toBe(false);
  await set("steps", "0,40,90;50,100,0");
  expect(container.textContent).toContain(tabName === "动效" ? "区间遗漏" : "Gap between ranges");
  await set("parameterSource", "curve");
  await click("previewRotation");
  await set("numericSample", "125");
  await set("curvePoints", "0,90;50,30;100,10");
  await set("curvePoints", "0,90;50,30;100,5");
  expect(angle()).toBe(5);
  expect(marker()).toContain("125");
  await click("exitRotation");
  await set("parameterSource", "linear");
  await set("inputEnd", "0");
  expect(control("applyRotation").disabled).toBe(true);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    tabName === "动效" ? "除零" : "division by zero",
  );
  await set("inputEnd", "100");
  await set("follow", "smooth");
  await set("followMs", "200");
  await click("previewRotation");
  await set("numericSample", "20");
  frame(1200);
  frame(1400);
  expect(angle()).toBe(18);
  await set("numericSample", "80");
  frame(1500);
  frame(1600);
  expect(angle()).toBe(45);
  await set("numericSample", "");
  expect(angle()).toBe(45);
  await set("numericSample", "40");
  expect(angle()).toBe(45);
  frame(1800);
  expect(angle()).toBe(36);
  expect(marker()).toContain(tabName === "动效" ? "模拟" : "Simulated");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation?.parameter).toEqual({
    target: "angle",
    source: "linear",
    propertyId: "opening",
    inputStart: 0,
    inputEnd: 100,
    outputStart: 0,
    outputEnd: 90,
    followMs: 200,
  });
  expect(container.querySelector('[name="quickRpm"]')).toBeNull();
  const saved = JSON.stringify(read());
  expect(read().nodes[0]?.motion?.rotation?.feedback).toEqual({
    propertyId: "runningStatus",
    running: 42,
    offline: 17,
  });
  expect(read().nodes[0]?.businessData.dataBindings).toEqual([]);
  await click("inspectRule");
  expect(executor.mock.calls.length).toBe(before);
  await display();
  await vi.waitFor(() => expect(marker()).toContain(tabName === "动效" ? "离线" : "Offline"));
  expect(angle()).toBe(0);
  expect(marker()).toContain("63");
  expect(executor.mock.calls.length).toBe(before + 1);
  expect(executor.mock.calls.every(([request]) => request.method === "GET")).toBe(true);
  expect(JSON.stringify(read())).toBe(saved);
}

export async function verifyValve(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
) {
  const { click, control, set } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("addMotion");

  await set("motionSearch", "valve");
  await click("motion-valvePercent");
  await vi.waitFor(() => expect(control("parameterField").textContent).toContain("Opening"));
  expect(control("parameterField").value).toBe("");
  await click("previewRotation");
  await set("numericSample", "63");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: false,
    parameter: { propertyId: "" },
  });
  expect(control("rotationEnabled").disabled).toBe(true);
  await click("editRotation");
  await vi.waitFor(() => expect(control("parameterField").textContent).toContain("Opening"));
  await set("parameterField", "opening");
  await click("draftEnabled");
  await set("follow", "instant");
  await click("previewRotation");
  await set("numericSample", "63");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne(".valve-handle")!.rotation()).toBeCloseTo(56.7);
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    target: { kind: "valve", mode: "percent" },
    parameter: { propertyId: "opening" },
  });
  await click("addMotion");
  await click("motion-valveLimits");
  await vi.waitFor(() => expect(control("parameterField").textContent).toContain("Active low"));
  await set("parameterField", "active:low");
  await click("previewRotation");
  await set("limitSample", "unconfirmed");
  expect(stage.findOne(".valve-handle")!.visible()).toBe(false);
  await set("closedField", "closed");
  await set("limitSample", "conflict");
  expect(stage.findOne<Konva.Text>(".rotation-feedback")!.text()).toMatch(/矛盾|Conflicting/);
  await set("closedField", "");
  expect(control("limitSample").value).toBe("unconfirmed");
  expect(stage.findOne(".valve-handle")!.visible()).toBe(false);
  await set("limitSample", "openLimit");
  expect(stage.findOne(".valve-handle")!.rotation()).toBe(90);
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    target: { kind: "valve", mode: "limits" },
    parameter: { propertyId: "active:low" },
  });
}

export async function verifyChiller(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
) {
  const { click, control, set } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("addMotion");

  expect(control("motion-deviceStates").disabled).toBe(false);
  await click("motion-deviceStates");
  await set("style-simulated-4", "78");
  await set("style-styleEnabled-2", "no");
  await set("style-signalIcon-0", "▲");
  await click("previewStyles");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne<Konva.Text>(".style-feedback")!.text()).toMatch(/▲.*78%/);
  expect(stage.find(".signal-lamp")).toHaveLength(2);
  await set("style-simulated-0", "false");
  await set("style-signalText-1", "Standby B");
  await click("previewStyles");
  const stopped = stage.findOne<Konva.Text>(".style-feedback")!.text();
  expect(stopped).toContain("Standby B");
  expect(stopped).not.toMatch(/加载失败|image failed/i);
  await click("addStyle");
  await click("applyStyles");
  expect(read().nodes[0]?.motion?.styles).toHaveLength(6);
  expect(read().nodes[0]?.motion?.styles?.[2]?.enabled).toBe(false);
  await click("restoreStates");
  await click("applyStyles");
  expect(read().nodes[0]?.motion?.styles).toHaveLength(5);
  expect(read().nodes[0]?.motion?.styles?.[2]?.enabled).toBe(true);
}

async function verifyMeter(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
) {
  const { click, set, control } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("addMotion");
  await click("motion-meter");
  expect(control("meterPoint")).toBeTruthy();
  await set("fill-propertyId", "opening");
  await set("fill-endAngle", "135");
  expect(control("fillApply").disabled).toBe(true);
  await set("fill-endAngle", "-135");
  await set("fill-empty", "hold");
  await click("fillPreview");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne(".meter-needle")?.rotation()).toBe(0);
  await click("fillApply");
  expect(read().nodes[0]?.motion?.rangeFill).toMatchObject({
    kind: "meter",
    endAngle: -135,
    fallback: { empty: "hold" },
    unit: "MPa",
  });
}
async function verifySignals(...[container, tabName, run, read]: Parameters<typeof verifyChiller>) {
  const { click, set, control } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("addMotion");
  await click("motion-signalStates");
  const first = control("style-propertyId-0").value;
  expect(["power", "run", "hot"]).toContain(first);
  expect(container.querySelector('[name="style-panelVisible-0"]')).toBeNull();
  await set("style-propertyId-0", "feedback");
  await set("style-0-expired", "alert");
  await set("style-styleEnabled-1", "no");
  await click("previewStyles");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.find(".signal-lamp")).toHaveLength(1);
  await click("applyStyles");
  expect(read().nodes[0]?.motion?.styles).toMatchObject([
    { propertyId: "feedback", fallback: { expired: "alert" } },
    { enabled: false },
  ]);
  await click("restoreStates");
  await click("applyStyles");
  expect(read().nodes[0]?.motion?.styles).toMatchObject([{ propertyId: first }, { enabled: true }]);
}
export const presetCases = [
  ["pressure_sensor", verifyMeter],
  ["pump", verifyPump],
  ["cooling_tower", verifyPump],
  ["valve", verifyValve],
  ["chiller", verifyChiller],
  ["power_cabinet", verifySignals],
  ["group_control_cabinet", verifySignals],
  ["plate_heat_exchanger", verifySignals],
] as const;
export async function verifyMechanical(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
  executor: ReturnType<typeof feedbackFixture>["executor"],
) {
  const { control, click, set } = rotationControls(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");

  await click("motion-belt");
  expect(control("mechanicalKind").value).toBe("belt");
  await set("mechanical-propertyId", "active:low");
  await set("mechanical-spacing", "16");
  await click("mechanicalPreview");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne<Konva.Line>(".belt-texture")?.dash()).toEqual([7.2, 8.8]);
  expect(read().nodes[0]?.motion?.mechanical).toBeUndefined();
  await click("mechanicalApply");
  expect(read().nodes[0]?.motion?.mechanical).toMatchObject({
    kind: "belt",
    spacing: 16,
    propertyId: "active:low",
  });
  expect(stage.findOne(".belt-texture")).toBeUndefined();
  const before = executor.mock.calls.length;
  await display();
  await vi.waitFor(() =>
    expect(stage.findOne<Konva.Text>(".mechanical-feedback")?.text()).toContain(
      tabName === "动效" ? "停机" : "Stopped",
    ),
  );
  expect(executor.mock.calls.length).toBe(before + 1);
}

async function pickOpening(details: Element, run: (action: () => void) => Promise<void>) {
  const trigger = () =>
    details.querySelector<HTMLElement>('button[aria-haspopup="listbox"],input[role="combobox"]');
  await vi.waitFor(() => expect(trigger()).toBeTruthy(), { timeout: 4000 });
  await run(() => trigger()!.click());
  await run(() =>
    details
      .querySelector<HTMLElement>('[role="combobox"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  const field = () => details.querySelector<HTMLSelectElement>("select");
  await vi.waitFor(() => expect(field()?.textContent).toContain("Opening"), { timeout: 4000 });
  await run(() => {
    field()!.value = "opening";
    field()!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
export async function verifyIndependent(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
) {
  const { click, set } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("editRotation");
  await set("parameterSource", "direct");
  const details = [...container.querySelectorAll(".ek-rotation-drawer details")].find((item) =>
    /独立参数来源|Independent parameter source/.test(item.textContent ?? ""),
  )!;
  await run(() => details.querySelector("summary")!.click());
  await pickOpening(details, run);
  await set("parameter-empty", "hold");
  await set("feedback-unmatched", "alert");
  await set("parameter-expired", "substitute");
  await set("parameter-expired-value", "17");
  await click("applyRotation");
  const device = { connectionId: "station", deviceId: "pump" };
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    feedback: { device, propertyId: "runningStatus", running: 42 },
    parameter: { device, propertyId: "opening" },
    fallback: {
      feedback: { unmatched: "alert" },
      parameter: { empty: "hold", expired: { substitute: 17 } },
    },
  });
  expect(read().dataSources.bindings).toEqual({});
}

export async function verifyConditionGroups(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
) {
  const { click, set } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("editRotation");
  await set("rotationDriver", "conditions");
  await click("calculate-1");
  await set("expression-1", "A/2");
  await set("sample-1", "84");
  expect(container.querySelector('[name="result-1"]')?.textContent).toMatch(/A\/2 = 42/);
  await set("expression-1", "A/Z");
  expect(container.querySelector<HTMLButtonElement>('[name="applyRotation"]')?.disabled).toBe(true);
  await click("calculate-1");
  await click("negate-1");
  await set("sample-1.1", "42");
  expect(container.querySelector('[name="result-1"]')?.textContent).toMatch(/未命中|No match/);
  await click("cancelRotation");
  await click("discardRotation");
  expect(read().nodes[0]?.motion?.rotation?.feedback?.running).toBe(42);
  await click("editRotation");
  await set("rotationDriver", "conditions");
  await set("operator-1", "inside");
  await set("value1-1", "10");
  expect(container.querySelector<HTMLButtonElement>('[name="applyRotation"]')?.disabled).toBe(true);
  await set("operator-1", "eq");
  await click("calculate-1");
  await click("addInput-1");
  await pickOpening(container.querySelector('[name="sampleB-1"]')!.closest("details")!, run);
  await set("expression-1", "B/A");
  await set("sample-1", "2");
  await set("sampleB-1", "84");
  expect(container.querySelector('[name="result-1"]')?.textContent).toContain("B/A = 42 %");
  await click("group-1");
  await set("operator-1", "any");
  await set("triggerMode", "enter");
  await set("enterMs", "-1");
  expect(container.querySelector<HTMLButtonElement>('[name="applyRotation"]')?.disabled).toBe(true);
  await set("enterMs", "3000");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation?.trigger).toEqual({ mode: "enter", enterMs: 3000 });
  expect(read().nodes[0]?.motion?.rotation?.conditions).toMatchObject({
    op: "any",
    children: [
      {
        device: { connectionId: "station", deviceId: "pump" },
        op: "eq",
        values: [42],
        calculation: { expression: "B/A", inputs: [{ propertyId: "opening", unit: "%" }] },
      },
    ],
  });
}

export async function verifyMultipleDevices(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
) {
  const { click, set } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("editRotation");

  const result = (path: string) =>
    container.querySelector('[name="result-' + path + '"]')?.textContent;
  await vi.waitFor(() => expect(result("1.1")).toMatch(/采样 命中|Sample Match/));
  await set("sample-1.1", "17");
  await set("sample-1.2.1", "false");
  expect(result("1")).toMatch(/模拟 命中|Simulated Match/);
  await set("sample-1.2.1", "");
  expect(result("1.2")).toMatch(/模拟 未知|Simulated Unknown/);
  expect(result("1")).toMatch(/模拟 未知|Simulated Unknown/);
  await click("add-1");
  expect(result("1.1")).toMatch(/采样 命中|Sample Match/);
}

export function sequenceRepairDocument(doc: EditorDocument) {
  const result = playbackDocument(doc);
  result.nodes = [device()];
  result.dataSources.bindings = {};
  result.nodes[0]!.sequence = {
    duration: 1000,
    inputs: [
      { connectionId: "station", deviceId: "pump", propertyId: "t", kind: "number", value: 1 },
    ],
  };
  return result;
}
export async function verifySequenceRepair(
  ...[container, , run, history, read]: Parameters<typeof verifyRotation>
) {
  const { click, control, openDebugTab } = rotationControls(container, run);
  await openDebugTab("simulation");
  await click("simulateInputs");
  expect(control("playSequence").disabled).toBe(true);
  expect(container.textContent).toMatch(/输入已失效|Invalid inputs/);
  await click("removeStep");
  expect(read().nodes[0]?.sequence).toBeUndefined();
  await run(() => history.undo());
  expect(read().nodes[0]?.sequence?.duration).toBe(1000);
}
export async function verifySequence(
  ...[container, , run, , read, setMode]: Parameters<typeof verifyRotation>
) {
  const { click, set, findControl } = rotationControls(container, run);
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  await click("saveStep");
  expect(read().nodes[0]?.sequence?.inputs[0]?.value).toBe(42);
  await click("simulateInputs");
  await set("sequenceTarget", "measured");
  await set("sequenceAfter", "device");
  await set("sequenceRelation", "start");
  await set("sequenceDelay", "500");
  await click("saveStep");
  expect(read().nodes[1]?.sequence).toMatchObject({
    after: "device",
    relation: "start",
    delay: 500,
  });
  await click("simulateInputs");
  const { frame } = manualFrames();
  await click("playSequence");
  await run(() => {
    frame(0);
    frame(499);
  });
  expect(findControl("stopSequence")).not.toBeNull();
  await click("pauseSequence");
  await click("resumeSequence");
  await click("stopSequence");
  expect(container.textContent).toMatch(/已停止|Stopped/);
  await set("sequenceRepeats", "0");
  await click("retimeStep");
  await click("simulateInputs");
  await set("sequenceTarget", "measured");
  await set("sequenceRelation", "finish");
  await click("retimeStep");
  await click("manageMotion");
  await set("motionSearch", "device");
  await set("motionStatus", "error");
  expect(container.querySelectorAll('[name="repairSequence"]')).toHaveLength(1);
  expect(container.querySelector("dialog")?.textContent).toContain("measured");
  await click("checkMotion");
  await click("repairSequence");
  await set("sequenceRelation", "event");
  await set("sequenceSignal", "open");
  await set("sequenceTimeout", "300");
  await click("retimeStep");
  expect(read().nodes[1]?.sequence).toMatchObject({
    relation: "event",
    signal: "open",
    timeoutMs: 300,
  });
  await click("closeMotion");
  await setMode("preview");
  await click("simulateInputs");
  expect(findControl("saveStep")).toBeNull();
  await click("playSequence");
  await click("pauseSequence");
  await setMode("display");
  expect(findControl("playSequence")).toBeNull();
  expect(findControl("stopSequence")).toBeNull();
}
export async function verifyScenario(
  ...[container, , run, history, read]: Parameters<typeof verifyRotation>
) {
  const { click, set, control, openDebugTab } = rotationControls(container, run);
  const originalDocument = JSON.stringify(read());
  await openDebugTab("simulation");
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  const point = () =>
    Konva.stages
      .find((s) => container.contains(s.container()))!
      .findOne<Konva.Group>("#device")!
      .findOne<Konva.Text>("Text")!
      .text();
  expect(point()).toMatch(/模拟|Simulated/);
  expect(point()).toContain("42.0");
  await set("simulationValue-1", "30");
  await set("scenarioName", "Pump");
  await set("scenarioTime", "1000");
  await click("recordFrame");
  await set("simulationType-0", "offline");
  expect(point()).toContain("--");
  await set("simulationValue-1", "");
  await set("scenarioTime", "2000");
  await click("recordFrame");
  await click("saveScenario");
  expect(read().canvas.motion?.scenarios?.[0]?.name).toBe("Pump");
  await click("simulateInputs");
  await set("loadScenario", "Pump");
  await set("scenarioSeek", "1000");
  expect(control("simulationValue-1").value).toBe("30");
  expect(control("scenarioTime").value).toBe("1000");
  expect(point()).toContain("42.0");
  await set("scenarioSeek", "2000");
  expect(control("simulationType-1").textContent).toMatch(/空值|Null/);
  expect(point()).toContain("--");
  await click("simulateInputs");
  await run(() => history.undo());
  expect(JSON.stringify(read())).toBe(originalDocument);
}

export async function verifyMotionManager(
  container: HTMLElement,
  step: (run: () => void) => Promise<void>,
  preview: () => void,
  doc: () => EditorDocument,
  selected: () => readonly string[],
) {
  const get = (name: string) =>
    container.querySelector<HTMLButtonElement>('[name="' + name + '"]')!;
  const click = (name: string) => step(() => get(name).click());
  await click("manageMotion");
  expect(container.querySelector("dialog")?.textContent).toContain("runningStatus");
  await click("checkMotion");
  expect(container.querySelector('[data-severity="error"]')?.textContent).toContain("removed");
  await click("locateIssue");
  expect(container.querySelector("dialog")?.open).toBeFalsy();
  await click("manageMotion");
  await click("changeSource");
  expect(get("redirectSource").textContent).toContain("removed");
  await step(() => {
    const select = get("redirectSource");
    select.value = "destination";
    select.dispatchEvent(new Event("change"));
  });
  expect(doc().nodes[0]?.motion?.events?.[0]?.sourceId).toBe("destination");
  await click("checkMotion");
  expect(container.querySelector('[data-severity="error"]')?.textContent ?? "").not.toContain(
    "removed",
  );
  const field = container.querySelector<HTMLSelectElement>('[name="motionField"]')!;
  expect(container.querySelectorAll('[name="locateMotion"]')).toHaveLength(2);
  await step(() => {
    field.selectedIndex = 1;
    field.dispatchEvent(new Event("change"));
  });
  expect(container.querySelectorAll('[name="locateMotion"]')).toHaveLength(1);
  await click("disableMotion");
  expect(doc().nodes[0]?.motion?.rotation?.enabled).toBe(true);
  await click("confirmMotion");
  expect(doc().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  expect(doc().nodes[0]?.motion?.events?.[0]?.enabled).toBeUndefined();

  await click("saveTemplate");
  get("entryName").value = "Pump A";
  await click("confirmEntry");
  expect(doc().nodes[0]?.motionTemplate?.id).toBe(doc().canvas.motion?.library?.[0]?.id);
  expect(get("publishTemplate")).toBeTruthy();
  const before = JSON.stringify(doc());
  await click("publishTemplate");
  expect(container.querySelectorAll('[name="copyTarget"]')).toHaveLength(1);
  await click("cancelCopy");
  expect(JSON.stringify(doc())).toBe(before);
  await click("detachTemplate");
  expect(doc().nodes[0]?.motionTemplate).toBeUndefined();
  await click("savePreset");
  await click("confirmEntry");
  expect(doc().canvas.motion?.library?.[1]?.kind).toBe("preset");
  await click("copyMotion");
  expect(get("copyMode").value).toBe("adapt");
  expect(get("copyMerge").value).toBe("append");
  expect(get("confirmCopy").disabled).toBe(true);
  await step(() => {
    const mode = get("copyMode");
    mode.value = "visual";
    mode.dispatchEvent(new Event("change"));
  });
  await click("copyTarget");
  expect(doc().nodes[1]?.motion).toBeUndefined();
  await click("confirmCopy");
  expect(doc().nodes[1]?.motion?.rotation?.feedback).toEqual({});
  expect(doc().nodes[1]?.motion?.rotation?.enabled).toBe(false);
  await click("locateMotion");
  expect(selected()).toEqual(["device"]);
  expect(get("manageMotion").textContent).toContain("station / old-pump");
  await click("manageMotion");
  await click("rebindMotion");
  await vi.waitFor(() => expect(get("deviceId").textContent).toContain("Pump"));
  await step(() => {
    const input = get("deviceId");
    input.value = "pump";
    input.dispatchEvent(new Event("change"));
  });
  await click("confirmRebind");
  expect(doc().dataSources.bindings.device?.deviceId).toBe("pump");
  await click("closeMotion");
  await step(preview);
  await click("manageMotion");
  expect(get("changeSource")).toBeNull();
  expect(get("enableMotion")).toBeNull();
  expect(get("applyEntry")).toBeNull();
  expect(document.activeElement).toBe(get("motionSearch"));
  await step(() => {
    get("motionSearch").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(document.activeElement).toBe(get("manageMotion"));
}

export async function verifyCustomEffect(
  container: HTMLElement,
  tabName: string,
  run: (action: () => void) => Promise<void>,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
) {
  const { control, click, set, findControl } = rotationControls(container, run);
  let off = () => {};
  await run(() => {
    off = registerMotionEffect({
      id: "wave",
      version: "1",
      label: "Wave",
      targets: ["rect"],
      fields: [{ key: "size", label: "Size", min: 0, max: 100, initial: 1, bindable: true }],
      create: () => ({ frame: (_, p) => String(p.size), dispose() {} }),
      staticFrame: (p) => String(p.size),
    });
  });
  try {
    await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
    await click("pointMotion-active:low");
    expect(control("customEffect").parentElement?.textContent).toContain(
      tabName === "动效" ? "自定义效果" : "Custom effect",
    );
    await set("customEffect", "wave@1");
    await click("bind-size");
    await set("custom-size", "opening");
    await click("applyEffect");
    expect(read().nodes[0]?.motion?.custom).toEqual({
      id: "wave",
      version: "1",
      params: { size: { propertyId: "opening" } },
    });
    await display();
    expect(findControl("applyEffect")?.closest("fieldset")?.disabled ?? true).toBe(true);
    const stage = Konva.stages.find((s) => container.contains(s.container()))!;
    await vi.waitFor(() => expect(stage.findOne<Konva.Text>(".custom-effect")?.text()).toBe("63"));
  } finally {
    await run(off);
  }
}

export async function verifyKeyframes(
  ...[container, , run, history, read, setMode]: Parameters<typeof verifyRotation>
) {
  const { click, set, control, openDebugTab } = rotationControls(container, run);
  await openDebugTab("simulation");
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  await set("sequenceRepeats", "2");
  await set("sequenceDuration", "900");
  await set("sequenceDelay", "400");
  await click("saveStep");
  await click("simulateInputs");
  await set("sequenceTarget", "measured");
  await set("sequenceDelay", "400");
  await click("saveStep");
  const point = () =>
    Konva.stages
      .find((s) => container.contains(s.container()))!
      .findOne<Konva.Group>("#device")!
      .findOne<Konva.Text>("Text")!
      .text();
  await openDebugTab("timeline");
  await set("timelineSeek", "700");
  const other = structuredClone(read().nodes[1]?.sequence);
  await click("keys-device");
  await set("keyTime", "600");
  await set("keyValue", "82");
  await set("keyCurve", "bezier");
  await set("x1", "2");
  expect(control("saveKey").disabled).toBe(true);
  await click("resetCurve");
  await click("saveKey");
  expect(point()).toContain("62.0");
  await set("timelineSeek", "1000");
  expect(point()).toContain("82.0");
  await set("keyTime", "900");
  await set("keyValue", "90");
  await click("saveKey");
  await click("selectKey-900");
  expect(point()).toContain("90.0");
  await run(() => history.undo());
  await set("timelineSeek", "400");
  expect(point()).toContain("42.0");
  await set("timelineSeek", "700");
  expect(point()).toContain("62.0");
  const keys = () => read().nodes[0]?.sequence?.inputs[0]?.keyframes;
  await run(() => history.undo());
  expect(keys()).toBeUndefined();
  await run(() => history.redo());
  await run(() => {
    const key = control("key-600");
    for (const type of ["pointerdown", "pointermove", "pointerup"])
      key.dispatchEvent(
        new MouseEvent(type, { clientX: type === "pointerdown" ? 0 : -20, bubbles: true }),
      );
  });
  expect(keys()?.[0]?.at).toBe(400);
  await run(() => history.undo());
  expect(keys()?.[0]?.at).toBe(600);
  await click("deleteKey-600");
  expect(keys()).toBeUndefined();
  await run(() => history.undo());
  expect(keys()?.[0]?.at).toBe(600);
  await run(() => history.redo());
  expect(read().nodes[1]?.sequence).toEqual(other);
  await set("timelineSeek", "700");
  expect(point()).toContain("42.0");
  await setMode("preview");
  await openDebugTab("timeline");
  await click("keys-device");
  expect(control("saveKey").disabled).toBe(true);
}

export async function verifyTimeline(
  ...[container, , run, history, read, setMode]: Parameters<typeof verifyRotation>
) {
  const { click, set, control, findControl, openDebugTab, byTestId } = rotationControls(
    container,
    run,
  );
  await openDebugTab("simulation");
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  await click("saveStep");
  await click("simulateInputs");
  await set("sequenceTarget", "measured");
  await click("saveStep");
  const point = () =>
    Konva.stages
      .find((s) => container.contains(s.container()))!
      .findOne<Konva.Group>("#device")!
      .findOne<Konva.Text>("Text")!
      .text();
  await openDebugTab("timeline");
  const pointer = (type: string, x: number) =>
    control("move-device").dispatchEvent(new MouseEvent(type, { clientX: x, bubbles: true }));
  const escape = () =>
    control("move-device").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  await run(() => {
    pointer("pointerdown", 0);
    pointer("pointermove", 30);
    escape();
    pointer("pointerup", 30);
  });
  expect(read().nodes[0]?.sequence?.delay).toBeUndefined();
  await run(() => {
    pointer("pointerdown", 0);
    pointer("pointermove", 20);
    pointer("pointermove", 40);
    pointer("pointerup", 40);
  });
  expect(read().nodes[0]?.sequence?.delay).toBe(400);
  await run(() => history.undo());
  expect(read().nodes[0]?.sequence?.delay).toBeUndefined();
  await run(() => history.redo());
  await run(() =>
    control("end-device").dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    ),
  );
  expect(read().nodes[0]?.sequence?.duration).toBe(900);
  await set("timelineSeek", "700");
  await click("marker");
  await set("timelineSeek", "0");
  await run(() => byTestId("timeline-select-track-device")!.click());
  await run(() => byTestId("timeline-select-track-measured")!.click());
  await click("groupTracks");
  expect(read().nodes[0]?.sequence?.groups).toHaveLength(1);
  await click("ungroupTracks");
  expect(read().nodes[0]?.sequence?.groups).toBeUndefined();
  await run(() => history.undo());
  expect(read().nodes[1]?.sequence?.groups).toHaveLength(1);
  await click("reuseTracks");
  expect(read().nodes).toHaveLength(4);
  expect(read().nodes[2]?.sequence?.groups).not.toEqual(read().nodes[0]?.sequence?.groups);
  await run(() => history.undo());
  await click("timelineEnd");
  expect(control("timelineSeek").value).toBe("1300");
  await click("marker-700");
  expect(control("timelineSeek").value).toBe("700");
  expect(point()).toContain("42.0");
  await click("solo-measured");
  expect(point()).not.toContain("42.0");
  await click("solo-measured");
  await click("mute-device");
  expect(point()).not.toContain("42.0");
  await click("mute-device");
  expect(point()).toContain("42.0");
  await click("loopEnd");
  await set("timelineSeek", "200");
  await click("loopStart");
  await set("timelineSeek", "0");
  const { frame } = manualFrames();
  await click("timelinePlay");
  await click("loop");
  expect(control("timelineSeek").value).toBe("200");
  await run(() => {
    frame(0);
    frame(550);
  });
  expect(control("timelineSeek").value).toBe("250");
  expect(point()).not.toContain("42.0");
  await run(escape);
  expect(findControl("timelineSeek")).toBeNull();
  await setMode("preview");
  await openDebugTab("timeline");
  expect(findControl("groupTracks")).toBeNull();
  expect(control("move-device").disabled).toBe(true);
  await setMode("display");
  expect(byTestId("debug-capsule-timeline")).toBeNull();
}

export async function verifyScene(
  ...[container, tabName, run, , read, setMode]: Parameters<typeof verifyRotation>
) {
  const { click, set, control, setPurpose } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await setPurpose("process");
  await click("manageMotion");
  await click("editScene");
  await set("sceneDelay", "250");
  await click("saveScene");
  expect(read().nodes[0]?.motion?.events?.[0]).toMatchObject({
    event: "scene-enter",
    effect: "transition",
    delayMs: 250,
  });
  await click("editScene");
  expect(control("sceneDelay").value).toBe("250");
  await set("sceneEffect", "sweep");
  await set("sceneAngle", "60");
  await set("sceneMaskLeft", "25");
  await click("saveScene");
  expect(read().nodes[0]?.motion?.events?.[1]).toMatchObject({
    effect: "sweep",
    angle: 60,
    maskLeft: 25,
  });
  await click("closeMotion");
  const { frame } = manualFrames();
  await setMode("preview");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne(".scene-sweep")?.getAbsoluteOpacity()).toBe(0);
  expect(stage.findOne(".scene-mask")?.getAttr("clipX")).toBe(25);
  await run(() => {
    frame(0);
    frame(500);
  });
  expect(stage.findOne(".scene-sweep")?.getAbsoluteOpacity()).toBeCloseTo(0.15);
  await click("skipEntrance");
  expect(stage.findOne(".scene-sweep")).toBeFalsy();
  expect(stage.findOne(".scene-transition")).toBeFalsy();
}

export function travelDocument(doc: EditorDocument) {
  const initial = playbackDocument(doc);
  initial.nodes[0]!.motion = {
    travel: {
      mode: "demo",
      pathId: "gone",
      durationMs: 2000,
      enabled: true,
      offset: 0,
      follow: false,
      loop: true,
      end: 100,
    },
  };
  return initial;
}
export async function verifyTravel(
  ...[container, tabName, run, , read]: Parameters<typeof verifyRotation>
) {
  const { click, set, control } = rotationControls(container, run);
  await run(() =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((t) => t.textContent?.trim() === tabName)!
      .click(),
  );
  await click("manageMotion");
  await click("editTravel");
  expect(control("travelPath").textContent).toContain("gone");
  await set("travelPath", "measured");
  await set("travelMode", "measured");
  await set("travelProperty", "km");
  await set("travelMax", "80");
  await click("saveTravel");
  expect(read().nodes[0]?.motion?.travel).toEqual({
    enabled: true,
    pathId: "measured",
    mode: "measured",
    propertyId: "km",
    device: { connectionId: "station", deviceId: "pump" },
    max: 80,
    offset: 0,
    follow: false,
    end: 100,
  });
  await click("editTravel");
  expect(control("travelMax").value).toBe("80");
  await click("closeMotion");
}

export function processDocument(doc: EditorDocument) {
  const result = playbackDocument(doc);
  result.dataSources.bindings = {};
  result.nodes = ["a", "b", "c", "d", "x", "y"].map((id) => ({
    ...device(),
    id,
    name: id,
    businessData: { dataBindings: [] },
    connectionPorts: ["in", "out", "branch"].map((port) => ({
      id: port,
      name: port,
      role: port === "in" ? "inlet" : "outlet",
      category: "process-piping",
      medium: "water",
      position: { x: port === "in" ? 0 : 1, y: 0.5 },
      outward: { x: port === "in" ? -1 : 1, y: 0 },
    })),
  }));
  for (const id of ["ab", "bc", "bd", "xy"]) {
    result.topologicalConnections.push({
      id,
      routeNodeId: id + "-route",
      source: { nodeId: id[0]!, portId: id === "bd" ? "branch" : "out" },
      target: { nodeId: id[1]!, portId: "in" },
    });
    result.nodes.push({
      ...pipe(id + "-route"),
      type: "connection_route",
      geometryData: {
        kind: "connection_route",
        connectionId: id,
        mode: "orthogonal",
        waypoints: [],
        clearance: 8,
        leadLength: 16,
        points:
          id === "xy"
            ? [
                { x: 50, y: 0 },
                { x: 50, y: 100 },
              ]
            : [
                { x: 0, y: 50 },
                { x: 100, y: 50 },
              ],
      },
    });
  }
  return result;
}

export async function verifyProcessTrace(
  ...[container, , run, , read]: Parameters<typeof verifyRotation>
) {
  const { click, set, control } = rotationControls(container, run);
  const before = JSON.stringify(read());
  await click("manageMotion");
  await click("editProcessTrace");
  expect(control("playTrace").disabled).toBe(true);
  await set("traceConnection", "ab");
  await click("appendTrace");
  await set("traceConnection", "xy");
  await click("appendTrace");
  expect(control("playTrace").disabled).toBe(true);
  expect(container.textContent).toMatch(/断路|Disconnected/);
  await click("undoTrace");
  await set("traceConnection", "bd");
  await click("appendTrace");
  await set("traceDwell", "500");
  await click("playTrace");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.find(".process-trace")).toHaveLength(2);
  await run(() =>
    control("stopTrace").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(stage.find(".process-trace")).toHaveLength(0);
  expect(JSON.stringify(read())).toBe(before);
}

export const motionPlaybackCases = [
  ["authors and plays an illustrative rotation", verifyRotation, playbackDocument],
  ["saves and seeks a simulation scenario", verifyScenario, playbackDocument],
  ["edits the timeline", verifyTimeline, playbackDocument],
  ["edits numeric keyframes", verifyKeyframes, playbackDocument],
  ["authors scene motion", verifyScene, playbackDocument],
  ["traces a process branch", verifyProcessTrace, processDocument],
  ["repairs path travel", verifyTravel, travelDocument],
  ["authors and stops a sequence", verifySequence, playbackDocument],
  ["removes an unbound sequence", verifySequenceRepair, sequenceRepairDocument],
] as const;
