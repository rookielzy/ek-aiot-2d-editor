import Konva from "konva";
import { expect, vi } from "vitest";
import { registerMotionEffect, type ReadonlyEditorDocument } from "@ek-aiot/2d-editor-core";
import {
  feedbackFixture,
  manualFrames,
  verifyConditionGroups,
  verifyIndependent,
  verifyMultipleDevices,
} from "../../../editor-core/src/__tests__/pipePlaybackFixture";

type RunStep = (action: () => void) => Promise<void>;

function createHelpers(container: HTMLElement, run: RunStep) {
  const findControl = (name: string) =>
    container.querySelector<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
      `[name="${name}"]`,
    );
  function control(name: string) {
    const element = findControl(name);
    if (!element) throw new Error(`Missing control: ${name}`);
    return element;
  }
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) => {
    const element = container.querySelector<T>(`[data-testid="${id}"]`);
    if (!element) throw new Error(`Missing data-testid: ${id}`);
    return element;
  };
  const click = async (name: string) => {
    await run(() => control(name).click());
    await new Promise((resolve) => setTimeout(resolve, 15));
    await run(() => {});
  };
  const clickTestId = async (id: string) => {
    await run(() => byTestId(id).click());
    await new Promise((resolve) => setTimeout(resolve, 15));
    await run(() => {});
  };
  const set = async (name: string, value: string) => {
    await run(() => {
      const element = control(name);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(
        element,
        value,
      );
      element.dispatchEvent(
        new Event(element.tagName === "SELECT" ? "change" : "input", { bubbles: true }),
      );
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await run(() => {});
  };
  const openTab = async (tabName: string) => {
    await run(() => {
      const tab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
        (t) => t.textContent?.trim() === tabName,
      );
      if (!tab) throw new Error(`Missing tab: ${tabName}`);
      tab.click();
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await run(() => {});
  };
  const setPurpose = async (purpose: string) => {
    await clickTestId("toolbar-canvas-purpose-trigger");
    await run(() => {
      const option = container.querySelector<HTMLButtonElement>(
        `[data-testid="toolbar-canvas-purpose-popover"] [data-purpose="${purpose}"]`,
      );
      if (!option) throw new Error(`Missing canvas purpose option: ${purpose}`);
      option.click();
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await run(() => {});
  };
  return { findControl, control, byTestId, click, clickTestId, set, openTab, setPurpose };
}

export async function verifyVueMeter(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { click, set, control, openTab } = createHelpers(container, run);
  await openTab(tabName);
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

export async function verifyVuePump(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { click, clickTestId, control, set, openTab } = createHelpers(container, run);
  await openTab(tabName);
  await click("addMotion");
  const tower = read().nodes[0]?.type === "cooling_tower";
  const pivotX = tower ? 44.375 : 18.75;
  const pivotY = tower ? 25 : 63.75;
  await set("motionSearch", tower ? "fan" : "pump");
  await click(tower ? "motion-tower" : "motion-pump");

  // Ticket 04: immediately writes pending rotation and drills into 4-section detail page
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({ enabled: false, feedback: {} });
  expect(container.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="motion-detail-status"]')?.textContent).toContain(
    "待配置",
  );

  // Open RotationDrawer via editRotation inside detail slot (until Ticket 05 replaces it)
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

  // Deleting rotation and adding marker preset via Command Picker
  await clickTestId("motion-detail-delete");
  expect(read().nodes[0]?.motion?.rotation).toBeUndefined();
  await click("addMotion");
  await click("motion-marker");
  expect(read().nodes[0]?.motion?.rotation?.target).toEqual({ kind: "marker" });
}

export async function verifyVueValve(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { click, clickTestId, control, set, openTab } = createHelpers(container, run);
  await openTab(tabName);
  await click("addMotion");
  await set("motionSearch", "valve");
  await click("motion-valvePercent");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: false,
    parameter: { propertyId: "" },
  });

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

  // Replace with valveLimits via delete + Command Picker
  await clickTestId("motion-detail-delete");
  await click("addMotion");
  await click("motion-valveLimits");
  await click("editRotation");
  await vi.waitFor(() => expect(control("parameterField").textContent).toContain("Active low"));
  await set("parameterField", "active:low");
  await click("draftEnabled");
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

export async function verifyVueChiller(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { click, clickTestId, set, openTab } = createHelpers(container, run);
  await openTab(tabName);
  await click("addMotion");
  await click("motion-deviceStates");
  expect(read().nodes[0]?.motion?.styles).toHaveLength(5);

  // Edit first drilled-in style rule ("running")
  await set("style-signalIcon-0", "▲");
  await click("applyStyles");
  expect(read().nodes[0]?.motion?.styles?.[0]?.signalIcon).toBe("▲");

  // Back to main list -> verify StyleRulesGroupCard with 5 rules, solo preview, and + add rule
  await clickTestId("motion-detail-back");
  const group = container.querySelector('[data-testid="style-rules-group-card"]')!;
  expect(group).not.toBeNull();
  expect(group.textContent).toContain("5");

  await clickTestId("style-solo-preview-running");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne<Konva.Text>(".style-feedback")!.text()).toContain("▲");
  await clickTestId("style-solo-preview-running");

  // Disable 3rd rule ("fault") via detail header Switch
  await clickTestId("style-rule-open-fault");
  await clickTestId("motion-detail-toggle");
  expect(read().nodes[0]?.motion?.styles?.[2]?.enabled).toBe(false);

  // Return to list and add a 6th state rule via group card footer button
  await clickTestId("motion-detail-back");
  await clickTestId("style-group-add-rule");
  expect(read().nodes[0]?.motion?.styles).toHaveLength(6);
}

export async function verifyVueSignals(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { click, clickTestId, set, control, openTab } = createHelpers(container, run);
  await openTab(tabName);
  await click("addMotion");
  await click("motion-signalStates");
  expect(read().nodes[0]?.motion?.styles).toHaveLength(2);

  const first = control("style-propertyId-0").value;
  expect(["power", "run", "hot"]).toContain(first);
  expect(container.querySelector('[name="style-panelVisible-0"]')).toBeNull();
  await set("style-propertyId-0", "feedback");
  await set("style-0-expired", "alert");
  await click("applyStyles");
  expect(read().nodes[0]?.motion?.styles?.[0]).toMatchObject({
    propertyId: "feedback",
    fallback: { expired: "alert" },
  });

  // Back to list, open 2nd signal rule and toggle it off
  await clickTestId("motion-detail-back");
  const secondId = read().nodes[0]!.motion!.styles![1]!.id;
  await clickTestId(`style-rule-open-${secondId}`);
  await clickTestId("motion-detail-toggle");
  expect(read().nodes[0]?.motion?.styles?.[1]?.enabled).toBe(false);
}

export const vuePresetCases = [
  ["pressure_sensor", verifyVueMeter],
  ["pump", verifyVuePump],
  ["cooling_tower", verifyVuePump],
  ["valve", verifyVueValve],
  ["chiller", verifyVueChiller],
  ["power_cabinet", verifyVueSignals],
  ["group_control_cabinet", verifyVueSignals],
  ["plate_heat_exchanger", verifyVueSignals],
] as const;

export async function verifyVueIndependent(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { openTab, clickTestId } = createHelpers(container, run);
  await openTab(tabName);
  await clickTestId("motion-rule-open-rotation");
  await verifyIndependent(container, tabName, run, read);
}

export async function verifyVueConditionGroups(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { openTab, clickTestId } = createHelpers(container, run);
  await openTab(tabName);
  await clickTestId("motion-rule-open-rotation");
  await verifyConditionGroups(container, tabName, run, read);
}

export async function verifyVueMultipleDevices(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
) {
  const { openTab, clickTestId } = createHelpers(container, run);
  await openTab(tabName);
  await clickTestId("motion-rule-open-rotation");
  await verifyMultipleDevices(container, tabName, run);
}

export async function verifyVueFeedback(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
  executor: ReturnType<typeof feedbackFixture>["executor"],
) {
  const { control, click, clickTestId, set } = createHelpers(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-indicator");
  expect(read().nodes[0]?.motion?.rotation?.feedback).toEqual({
    propertyId: "active:low",
    running: true,
  });

  await click("editRotation");
  await vi.waitFor(() => expect(control("feedbackField").textContent).toContain("Active low"));
  await set("feedbackField", "active:low");
  await set("runningValue", "false");
  await click("applyRotation");
  expect(read().nodes[0]?.motion?.rotation?.feedback).toEqual({
    propertyId: "active:low",
    running: false,
  });

  // Back to main list -> open diagnostics from header icon -> locate policy input
  await clickTestId("motion-detail-back");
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
  await click("applyRotation");
  await display();
  expect(executor.mock.calls.length).toBeGreaterThanOrEqual(before);
}

export async function verifyVueCustomEffect(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
) {
  const { control, click, set, findControl } = createHelpers(container, run);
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
    await click("motion-custom");
    expect(control("customEffect").parentElement?.textContent).toContain(
      tabName === "动效" ? "自定义效果" : "Custom effect",
    );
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

export async function verifyVueMechanical(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
  executor: ReturnType<typeof feedbackFixture>["executor"],
) {
  const { control, click, set } = createHelpers(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-belt");
  // Ticket 04: immediately writes default mechanical rule and drills into MechanicalPanel
  expect(read().nodes[0]?.motion?.mechanical).toMatchObject({
    kind: "belt",
    propertyId: "active:low",
  });
  expect(control("mechanicalKind").value).toBe("belt");
  await set("mechanical-spacing", "16");
  await click("mechanicalPreview");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne<Konva.Line>(".belt-texture")?.dash()).toEqual([7.2, 8.8]);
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

export async function verifyVueRangeFill(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
  executor: ReturnType<typeof feedbackFixture>["executor"],
) {
  const { control, click, set } = createHelpers(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-rangeFill");
  // Ticket 04: immediately writes default rangeFill and drills into RangeFillPanel
  expect(read().nodes[0]?.motion?.rangeFill).toMatchObject({
    kind: "level",
    propertyId: "active:low",
  });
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

export async function verifyVueRotationAndPlayback(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  history: {
    undo: () => void;
    redo: () => void;
    setSelectedNodeIds: (ids: string[]) => void;
    deleteSelectedNodes: () => void;
  },
  read: () => ReadonlyEditorDocument,
  setMode: (mode: "edit" | "preview" | "display") => Promise<void>,
) {
  const { findControl, control, click, clickTestId, set, openTab, setPurpose } = createHelpers(
    container,
    run,
  );
  await openTab(tabName);

  // Layer motion shortcut opens Command Picker with context-filtered choices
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

  // Search and add "scale" -> immediately writes transform & drills in, Ctrl+Z undoes
  await set("motionSearch", "scale");
  expect(findControl("motion-move")).toBeNull();
  await click("motion-scale");
  expect(read().nodes[0]?.motion?.transform).toMatchObject({ kind: "scale", enabled: true });
  expect(control("transformKind").value).toBe("scale");
  await run(() => history.undo());
  expect(read().nodes[0]?.motion).toBeUndefined();

  // Style rules: add two, reorder in StyleRulesGroupCard, solo preview, undo
  await click("addMotion");
  await click("motion-styles");
  await set("style-name-0", "Running");
  await set("style-priority-0", "80");
  await click("applyStyles");
  await clickTestId("motion-detail-back");
  await clickTestId("style-group-add-rule");
  await set("style-name-1", "Fault");
  await set("style-priority-1", "80");
  await click("applyStyles");
  await clickTestId("motion-detail-back");

  const faultId = read().nodes[0]!.motion!.styles![1]!.id;
  await clickTestId(`style-move-up-${faultId}`);
  expect(read().nodes[0]?.motion?.styles?.map((r) => r.name)).toEqual(["Fault", "Running"]);
  await clickTestId(`style-solo-preview-${faultId}`);
  await clickTestId(`style-solo-preview-${faultId}`);
  await run(() => {
    history.undo();
    history.undo();
    history.undo();
    history.undo();
    history.undo();
  });
  expect(read().nodes[0]?.motion).toBeUndefined();

  // Canvas purpose switching and simulation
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

  // Switch to process purpose -> add opacity transform & preview on stage
  await setPurpose("process");
  await click("addMotion");
  await click("motion-opacity");
  await set("transformTarget", "whole");
  await set("transformMin", "0.25");
  await click("applyTransform");
  expect(read().nodes[0]?.motion?.transform).toMatchObject({
    kind: "opacity",
    target: "whole",
    min: 0.25,
  });
  const { frame } = manualFrames();
  await clickTestId("motion-detail-preview-toggle");
  const measurement = Konva.stages
    .find((s) => container.contains(s.container()))!
    .findOne<Konva.Group>("#device")!
    .findOne<Konva.Text>("Text")!;
  expect(measurement.getAbsoluteOpacity()).toBeCloseTo(0.25);
  await clickTestId("motion-detail-preview-toggle");
  expect(measurement.getAbsoluteOpacity()).toBe(1);
  await clickTestId("motion-detail-delete");
  expect(read().nodes[0]?.motion).toBeUndefined();

  // Add illustrative rotation via Command Picker, configure & preview on Konva stage
  await click("addMotion");
  await click("motion-rotation");
  await click("editRotation");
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
  await click("exitRotation");
  await click("applyRotation");
  const saved = { direction: "counterclockwise", rpm: 15, pivotX: 25, pivotY: 75, enabled: true };
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);

  // Diagnostics + locateRotation drills into rotation detail
  await clickTestId("motion-detail-back");
  await click("inspectMotion");
  expect(container.querySelector("[data-motion-report]")?.textContent).toContain("device");
  await click("locateRotation");
  expect(container.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);

  // Display & Preview viewer controls
  const before = JSON.stringify(read());
  await setMode("display");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  const body = stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!;
  frame(0);
  frame(1000);
  expect(body.rotation()).toBe(-90);
  expect(body.offset()).toEqual({ x: 25, y: 45 });
  expect(stage.findOne<Konva.Text>(".rotation-illustration")?.isVisible()).toBe(true);
  expect(JSON.stringify(read())).toBe(before);
  expect(findControl("viewerSource")).toBeNull();

  await setMode("preview");
  expect(control("viewerSource").value).toBe("none");
  await set("viewerSource", "live");
  await set("viewerTarget", "device");
  await click("viewerPause");
  frame(2000);
  frame(2500);
  expect(angle()).toBe(0);
  await click("viewerPause");
  await set("viewerRate", "2");
  frame(3000);
  frame(3500);
  expect(angle()).toBe(-90);
  await set("viewerMode", "static");
  frame(4000);
  expect(angle()).toBe(-90);
  await setMode("edit");
  expect(findControl("viewerPause")).toBeNull();
  expect(JSON.stringify(read())).toBe(before);
}
