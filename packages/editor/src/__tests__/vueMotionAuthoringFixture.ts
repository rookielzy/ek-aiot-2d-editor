import Konva from "konva";
import { expect, vi } from "vitest";
import {
  encodeEventRedirectValue,
  registerMotionEffect,
  type EditorDocument,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";
import {
  feedbackFixture,
  manualFrames,
} from "../../../editor-core/src/__tests__/pipePlaybackFixture";
import { chooseShadcnSelectOption, openShadcnSelect, setTextInput } from "./shadcnTestHelpers";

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
    await run(() => {});
  };
  const clickTestId = async (id: string) => {
    await run(() => byTestId(id).click());
    await run(() => {});
  };
  const set = async (name: string, value: string) => {
    const element = control(name);
    if (element.tagName === "BUTTON" && element.getAttribute("role") === "combobox") {
      await chooseShadcnSelectOption(container, element, value);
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
    await run(() => {});
  };
  const selectByTestId = async (id: string, value: string) => {
    await chooseShadcnSelectOption(container, byTestId(id), value);
    await run(() => {});
  };
  const openSelectOverlay = async (trigger: HTMLElement) => {
    const overlay = await openShadcnSelect(container, trigger);
    return overlay;
  };
  const closeSelectOverlay = async () => {
    await run(() => {
      const overlay = container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
      overlay?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    await run(() => {});
  };
  const ensureAdvancedOpen = async () => {
    const trigger = byTestId<HTMLButtonElement>("motion-detail-advanced-trigger");
    if (trigger.getAttribute("data-state") !== "open") {
      await clickTestId("motion-detail-advanced-trigger");
    }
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
  const pickDataFieldInScope = async (scope: HTMLElement, fieldKey: string) => {
    const trigger = () =>
      scope.querySelector<HTMLElement>('button[aria-haspopup="listbox"],input[role="combobox"]');
    await vi.waitFor(() => expect(trigger()).toBeTruthy(), { timeout: 4000 });
    await run(() => trigger()!.click());
    await run(() =>
      scope
        .querySelector<HTMLElement>('[role="combobox"]')!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
    await new Promise((resolve) => setTimeout(resolve, 25));
    await run(() => {});
    const itemSelect = () =>
      scope.querySelector<HTMLElement>('[data-testid="data-field-item-select"]');
    await vi.waitFor(() => expect(itemSelect()).toBeTruthy(), { timeout: 4000 });
    await chooseShadcnSelectOption(container, itemSelect()!, fieldKey);
    await run(() => {});
  };
  return {
    findControl,
    control,
    byTestId,
    click,
    clickTestId,
    set,
    selectByTestId,
    openSelectOverlay,
    closeSelectOverlay,
    ensureAdvancedOpen,
    openTab,
    setPurpose,
    pickDataFieldInScope,
  };
}

export async function verifyVueMeter(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { click, clickTestId, set, control, ensureAdvancedOpen, openTab } = createHelpers(
    container,
    run,
  );
  await openTab(tabName);
  await click("addMotion");
  await click("motion-meter");
  expect(control("meterPoint")).toBeTruthy();

  // Instant auto-commit without Apply button
  await set("fill-propertyId", "opening");
  await set("fill-endAngle", "135");
  expect(read().nodes[0]?.motion?.rangeFill).not.toMatchObject({ endAngle: 135 });
  await set("fill-endAngle", "-135");
  expect(read().nodes[0]?.motion?.rangeFill).toMatchObject({ endAngle: -135 });

  await ensureAdvancedOpen();
  await set("fill-empty", "hold");
  expect(read().nodes[0]?.motion?.rangeFill).toMatchObject({
    kind: "meter",
    endAngle: -135,
    fallback: { empty: "hold" },
    unit: "MPa",
  });

  // Sticky bottom isolated preview bar
  await clickTestId("motion-detail-preview-toggle");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne(".meter-needle")?.rotation()).toBe(0);
  await clickTestId("motion-detail-preview-toggle");
}

export async function verifyVuePump(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const {
    click,
    clickTestId,
    control,
    set,
    openSelectOverlay,
    closeSelectOverlay,
    ensureAdvancedOpen,
    openTab,
  } = createHelpers(container, run);
  await openTab(tabName);
  await click("addMotion");
  const tower = read().nodes[0]?.type === "cooling_tower";
  const pivotX = tower ? 44.375 : 18.75;
  const pivotY = tower ? 25 : 63.75;
  await set("motionSearch", tower ? "fan" : "pump");
  await click(tower ? "motion-tower" : "motion-pump");

  // Pending rotation opens directly inside 4-section detail page (no RotationDrawer!)
  expect(container.querySelector(".ek-rotation-drawer")).toBeNull();
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({ enabled: false, feedback: {} });
  expect(container.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="motion-detail-status"]')?.textContent).toContain(
    "待配置",
  );

  // Wait for realtime options to load, then pick feedback field + running/offline values -> auto-enables!
  await vi.waitFor(async () => {
    const overlay = await openSelectOverlay(control("feedbackField"));
    const hasActiveLow = overlay.textContent?.includes("Active low");
    await closeSelectOverlay();
    expect(hasActiveLow).toBe(true);
  });
  await set("feedbackField", "runningStatus");
  await set("runningValue", "42");
  await set("offlineValue", "17");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    target: { kind: "impeller", partId: tower ? "fan" : "impeller", version: "1" },
    rpm: 30,
    pivotX,
    pivotY,
    feedback: { running: 42, offline: 17 },
  });

  await set("speedUnit", "rps");
  expect(control("rpm").value).toBe("0.5");

  // Isolated preview via sticky bottom bar with feedback sample dropdown
  const { frame } = manualFrames();
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  const rotor = () => stage.findOne(".pump-impeller")!;
  const marker = () => stage.findOne<Konva.Text>(".rotation-feedback")?.text();
  await clickTestId("motion-detail-preview-toggle");
  frame(0);
  frame(1000);
  expect(rotor().rotation()).toBe(180);
  expect(marker()).toMatch(/示意|Illustrative/i);
  await set("feedbackSample", "17");
  expect(marker()).toMatch(/离线|Offline/);
  expect(rotor().rotation()).toBe(0);
  await set("feedbackSample", "null");
  expect(marker()).toMatch(/未知|Null/);
  await clickTestId("motion-detail-preview-toggle");

  // Pivot fine-tuning in Advanced section + instant commit + restore preset
  await ensureAdvancedOpen();
  await click("pivot-100-50");
  expect(control("localX").value).toBe("100");
  expect(control("localY").value).toBe("30");
  await set("speedUnit", "perMinute");
  await set("rpm", "60");
  await set("localY", "75");
  expect(control("pivotY").value).toBe("125");
  await click("resetPivot");
  expect(control("rpm").value).toBe("60");
  expect(control("pivotY").value).toBe(String(pivotY));
  await set("localX", "-12.5");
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
  const { click, clickTestId, control, set, openSelectOverlay, closeSelectOverlay, openTab } =
    createHelpers(container, run);
  await openTab(tabName);
  await click("addMotion");
  await set("motionSearch", "valve");
  await click("motion-valvePercent");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: false,
    parameter: { propertyId: "" },
  });

  await vi.waitFor(async () => {
    const overlay = await openSelectOverlay(control("parameterField"));
    const hasOpening = overlay.textContent?.includes("Opening");
    await closeSelectOverlay();
    expect(hasOpening).toBe(true);
  });
  await set("parameterField", "opening");
  await set("follow", "instant");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    target: { kind: "valve", mode: "percent" },
    parameter: { propertyId: "opening" },
  });

  await clickTestId("motion-detail-preview-toggle");
  await set("numericSample", "63");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne(".valve-handle")!.rotation()).toBeCloseTo(56.7);
  await clickTestId("motion-detail-preview-toggle");

  // Replace with valveLimits via delete + Command Picker
  await clickTestId("motion-detail-delete");
  await click("addMotion");
  await click("motion-valveLimits");
  await vi.waitFor(async () => {
    const overlay = await openSelectOverlay(control("parameterField"));
    const hasActiveLow = overlay.textContent?.includes("Active low");
    await closeSelectOverlay();
    expect(hasActiveLow).toBe(true);
  });
  await set("parameterField", "active:low");
  expect(read().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    target: { kind: "valve", mode: "limits" },
    parameter: { propertyId: "active:low" },
  });

  await clickTestId("motion-detail-preview-toggle");
  await set("limitSample", "unconfirmed");
  expect(stage.findOne(".valve-handle")!.visible()).toBe(false);
  await set("closedField", "closed");
  await set("limitSample", "conflict");
  expect(stage.findOne<Konva.Text>(".rotation-feedback")!.text()).toMatch(/矛盾|Conflicting/);
  await set("closedField", "__empty__");
  expect(stage.findOne(".valve-handle")!.visible()).toBe(false);
  await set("limitSample", "openLimit");
  expect(stage.findOne(".valve-handle")!.rotation()).toBe(90);
  await clickTestId("motion-detail-preview-toggle");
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

  // Instant commit on signalIcon edit (zero Apply buttons!)
  await set("style-signalIcon-0", "▲");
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
  const { click, clickTestId, set, control, ensureAdvancedOpen, openTab } = createHelpers(
    container,
    run,
  );
  await openTab(tabName);
  await click("addMotion");
  await click("motion-signalStates");
  expect(read().nodes[0]?.motion?.styles).toHaveLength(2);

  const first = control("style-propertyId-0").value;
  expect(["power", "run", "hot"]).toContain(first);
  expect(container.querySelector('[name="style-panelVisible-0"]')).toBeNull();
  await set("style-propertyId-0", "feedback");
  await ensureAdvancedOpen();
  await set("style-0-expired", "alert");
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
  const { openTab, clickTestId, ensureAdvancedOpen, set, pickDataFieldInScope } = createHelpers(
    container,
    run,
  );
  await openTab(tabName);
  await clickTestId("motion-rule-open-rotation");
  await ensureAdvancedOpen();
  await set("parameterSource", "direct");

  const independentSection = container.querySelector<HTMLElement>(
    '[data-testid="independent-source-section"]',
  )!;
  const pickers = independentSection.querySelectorAll<HTMLElement>(
    '[data-testid="data-field-picker"]',
  );
  // 2nd picker is independent parameter source (1st is independent feedback source)
  await pickDataFieldInScope(pickers[1]!, "opening");

  await set("parameter-empty", "hold");
  await set("feedback-unmatched", "alert");
  await set("parameter-expired", "substitute");
  await set("parameter-expired-value", "17");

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

export async function verifyVueConditionGroups(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
) {
  const { openTab, click, clickTestId, set, byTestId, pickDataFieldInScope } = createHelpers(
    container,
    run,
  );
  await openTab(tabName);
  await clickTestId("motion-rule-open-rotation");
  await clickTestId("rotation-driver-conditions");
  await clickTestId("open-condition-builder");

  const dialog = () => byTestId("condition-builder-dialog");
  await click("calculate-1");
  await set("expression-1", "A/2");
  await set("sample-1", "84");
  expect(dialog().querySelector('[name="result-1"]')?.textContent).toMatch(/A\/2 = 42/);

  // Invalid expression shows pending sync status without corrupting stored rule
  await set("expression-1", "A/Z");
  expect(
    dialog().querySelector('[data-testid="condition-dialog-validity"]')?.textContent,
  ).toBeTruthy();

  await click("calculate-1");
  await click("negate-1");
  await set("sample-1.1", "42");
  expect(dialog().querySelector('[name="result-1"]')?.textContent).toMatch(/未命中|No match/);

  // Unwrap negation & build multi-input calculation B/A
  await click("unwrap-1");
  await set("operator-1", "inside");
  await set("value1-1", "10");
  await set("operator-1", "eq");
  await click("calculate-1");
  await click("addInput-1");

  const inputBCard = dialog()
    .querySelector('[name="sampleB-1"]')!
    .closest<HTMLElement>("[data-condition-path]")!;
  await pickDataFieldInScope(inputBCard, "opening");

  await set("expression-1", "B/A");
  await set("sample-1", "2");
  await set("sampleB-1", "84");
  expect(dialog().querySelector('[name="result-1"]')?.textContent).toContain("B/A = 42 %");

  await click("group-1");
  await set("operator-1", "any");
  await set("triggerMode", "enter");
  await set("enterMs", "-1");
  expect(read().nodes[0]?.motion?.rotation?.trigger).toEqual({ mode: "enter" });
  await set("enterMs", "3000");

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
  await clickTestId("condition-dialog-close");
}

export async function verifyVueMultipleDevices(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
) {
  const { openTab, click, clickTestId, set } = createHelpers(container, run);
  await openTab(tabName);
  await clickTestId("motion-rule-open-rotation");
  await clickTestId("open-condition-builder");

  const result = (path: string) =>
    container.querySelector('[name="result-' + path + '"]')?.textContent;
  await vi.waitFor(() => expect(result("1.1")).toMatch(/采样 命中|Sample Match/));
  await set("sample-1.1", "17");
  await set("sample-1.2.1", "false");
  expect(result("1")).toMatch(/模拟 命中|Simulated Match/);
  await set("sample-1.2.1", "__empty__");
  expect(result("1.2")).toMatch(/模拟 未知|Simulated Unknown/);
  expect(result("1")).toMatch(/模拟 未知|Simulated Unknown/);
  await click("add-1");
  expect(result("1.1")).toMatch(/采样 命中|Sample Match/);
  await clickTestId("condition-dialog-close");
}

export async function verifyVueFeedback(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  read: () => ReadonlyEditorDocument,
  display: () => Promise<void>,
  executor: ReturnType<typeof feedbackFixture>["executor"],
) {
  const {
    control,
    click,
    clickTestId,
    set,
    openSelectOverlay,
    closeSelectOverlay,
    ensureAdvancedOpen,
  } = createHelpers(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-indicator");
  expect(read().nodes[0]?.motion?.rotation?.feedback).toEqual({
    propertyId: "active:low",
    running: true,
  });

  await vi.waitFor(() => expect(control("feedbackField").textContent).toContain("Active low"));
  await set("feedbackField", "active:low");
  await set("runningValue", "false");
  expect(read().nodes[0]?.motion?.rotation?.feedback).toEqual({
    propertyId: "active:low",
    running: false,
  });

  // Back to main list -> open diagnostics from header icon -> locate policy input auto-expands Advanced & focuses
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
  await clickTestId("motion-detail-preview-toggle");
  frame(0);
  frame(1000);
  expect(angle()).toBe(180);
  expect(marker()).toContain(tabName === "动效" ? "模拟 · 运行" : "Simulated · Running");
  await set("feedbackSample", "17");
  expect(marker()).toContain(tabName === "动效" ? "离线" : "Offline");
  await set("feedbackSample", "null");
  expect(marker()).toContain(tabName === "动效" ? "空值" : "Null");
  await set("feedbackSample", "42");
  await clickTestId("motion-detail-preview-toggle");
  expect(executor.mock.calls.length).toBe(before);

  // Configure parameter mapping in Advanced section
  await ensureAdvancedOpen();
  await set("rotationTarget", "angle");
  await set("parameterSource", "linear");
  const paramOverlay = await openSelectOverlay(control("parameterField"));
  expect(paramOverlay.textContent).not.toContain("Active low");
  await closeSelectOverlay();
  await set("parameterField", "opening");
  await set("parameterSource", "piecewise");
  await set("steps", "0,60,90;50,100,0");
  expect(container.textContent).toContain(tabName === "动效" ? "区间重叠" : "Overlapping ranges");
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
  const { control, click, clickTestId, set } = createHelpers(container, run);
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
    expect(
      container.querySelector('[data-testid="custom-effect-core-section"]')?.textContent,
    ).toContain(tabName === "动效" ? "自定义效果" : "Custom effect");
    await clickTestId("custom-bind-size");
    await set("custom-size", "opening");
    expect(read().nodes[0]?.motion?.custom).toEqual({
      id: "wave",
      version: "1",
      params: { size: { propertyId: "opening" } },
    });
    await display();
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
  const { control, click, clickTestId, set } = createHelpers(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-belt");
  expect(read().nodes[0]?.motion?.mechanical).toMatchObject({
    kind: "belt",
    propertyId: "active:low",
  });
  await set("mechanical-spacing", "16");
  expect(read().nodes[0]?.motion?.mechanical).toMatchObject({
    kind: "belt",
    spacing: 16,
    propertyId: "active:low",
  });
  await clickTestId("motion-detail-preview-toggle");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne<Konva.Line>(".belt-texture")?.dash()).toEqual([7.2, 8.8]);
  await clickTestId("motion-detail-preview-toggle");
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
  const { control, click, clickTestId, set, byTestId } = createHelpers(container, run);
  await vi.waitFor(() => expect(control("pointMotion-active:low")).toBeTruthy());
  await click("pointMotion-active:low");
  await click("motion-rangeFill");
  expect(read().nodes[0]?.motion?.rangeFill).toMatchObject({
    kind: "level",
    propertyId: "active:low",
  });

  await set("clip-wave", "rect");
  await set("clipData-wave", "15 5 70 90");
  await clickTestId("fill-hide-glass");
  await clickTestId("motion-detail-preview-toggle");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.findOne(".liquid-glass")?.isVisible()).toBe(false);
  await clickTestId("motion-detail-preview-toggle");

  // Circular clip reference displays alert without corrupting saved rule
  await set("clip-wave", "part");
  await set("clipData-wave", "glass");
  await set("clip-glass", "part");
  expect(container.textContent).toContain("→");
  await set("clip-glass", "none");
  await set("clip-wave", "none");
  await clickTestId("motion-detail-preview-toggle");
  expect(stage.findOne(".liquid-wave")).toBeTruthy();
  await clickTestId("motion-detail-preview-toggle");

  await set("fillKind", "ring");
  await set("fill-propertyId", "opening");
  expect(read().nodes[0]?.motion?.rangeFill).toMatchObject({ kind: "ring", propertyId: "opening" });

  // Preview with sampleText = 25 in sticky bottom bar
  await run(() => {
    const sample = byTestId<HTMLInputElement>("motion-preview-sample-input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(sample, "25");
    sample.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await clickTestId("motion-detail-preview-toggle");
  const fillStage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(fillStage.findOne<Konva.Arc>(".range-ring")?.angle()).toBe(90);
  await clickTestId("motion-detail-preview-toggle");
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
  const {
    findControl,
    control,
    byTestId,
    click,
    clickTestId,
    selectByTestId,
    set,
    ensureAdvancedOpen,
    openTab,
    setPurpose,
  } = createHelpers(container, run);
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
  await run(() => history.undo());
  expect(read().nodes[0]?.motion).toBeUndefined();

  // Style rules: add two (instant auto-commit), reorder in StyleRulesGroupCard, solo preview, undo
  await click("addMotion");
  await click("motion-styles");
  await set("style-name-0", "Running");
  await set("style-priority-0", "80");
  await clickTestId("motion-detail-back");
  await clickTestId("style-group-add-rule");
  await set("style-name-1", "Fault");
  await set("style-priority-1", "80");
  await clickTestId("motion-detail-back");

  const faultId = read().nodes[0]!.motion!.styles![1]!.id;
  await clickTestId(`style-move-up-${faultId}`);
  expect(read().nodes[0]?.motion?.styles?.map((r) => r.name)).toEqual(["Fault", "Running"]);
  await clickTestId(`style-solo-preview-${faultId}`);
  await clickTestId(`style-solo-preview-${faultId}`);
  while (read().nodes[0]?.motion) {
    await run(() => history.undo());
  }
  expect(read().nodes[0]?.motion).toBeUndefined();

  // Canvas purpose switching and simulation
  expect(findControl("purpose")).toBeNull();
  expect(
    container.querySelector('[data-testid="toolbar-canvas-purpose-trigger"]')?.textContent,
  ).toMatch(/生产监控|Production monitoring/);
  const originalDocument = JSON.stringify(read());
  await clickTestId("debug-capsule-simulation");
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
  await selectByTestId("sim-row-type-0", "offline");
  expect(point()).toContain("--");
  await click("simulateInputs");
  await clickTestId("debug-dock-close");
  expect(JSON.stringify(read())).toBe(originalDocument);

  await setPurpose("mixed");
  expect(read().canvas.motion?.purpose).toBe("mixed");
  await run(() => history.undo());
  expect(read().canvas.motion).toEqual(JSON.parse(originalDocument).canvas.motion);

  // Switch to process purpose -> add opacity transform (instant commit!) & preview on stage
  await setPurpose("process");
  await click("addMotion");
  await click("motion-opacity");
  await ensureAdvancedOpen();
  await set("transformTarget", "whole");
  await set("transformMin", "0.25");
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

  // Add illustrative rotation via Command Picker, configure inline & preview via sticky bar
  await click("addMotion");
  await click("motion-rotation");
  await clickTestId("rotation-dir-ccw");
  await set("rpm", "15");
  await ensureAdvancedOpen();
  await set("pivotX", "25");
  await set("pivotY", "75");

  const currentStage = () => Konva.stages.find((s) => container.contains(s.container()))!;
  const angle = () =>
    currentStage().findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation();
  await clickTestId("motion-detail-preview-toggle");
  frame(0);
  frame(1000);
  expect(angle()).toBe(-90);
  await clickTestId("rotation-preview-pause");
  frame(3000);
  expect(angle()).toBe(-90);
  await clickTestId("rotation-preview-reset");
  expect(angle()).toBe(0);
  await clickTestId("motion-detail-preview-toggle");

  const saved = { direction: "counterclockwise", rpm: 15, pivotX: 25, pivotY: 75, enabled: true };
  expect(read().nodes[0]?.motion?.rotation).toEqual(saved);

  // Diagnostics + locateRotation drills into rotation detail
  await clickTestId("motion-detail-back");
  await clickTestId("debug-capsule-diagnostics");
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
  await clickTestId("motion-viewer-settings-trigger");
  expect(container.querySelector('[data-testid="motion-viewer-source-switch"]')).toBeNull();
  expect(findControl("viewerSource")).toBeNull();

  await setMode("preview");
  await clickTestId("motion-viewer-settings-trigger");
  const sourceSwitch = byTestId<HTMLButtonElement>("motion-viewer-source-switch");
  expect(sourceSwitch.getAttribute("aria-checked")).toBe("false");
  await clickTestId("motion-viewer-source-switch");
  expect(sourceSwitch.getAttribute("aria-checked")).toBe("true");
  await set("viewerTarget", "device");
  await click("viewerPause");
  frame(2000);
  frame(2500);
  expect(angle()).toBe(0);
  await click("viewerPause");
  if (!container.querySelector('[data-testid="motion-viewer-popover"]')) {
    await clickTestId("motion-viewer-settings-trigger");
  }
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

export async function verifyVueScene(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  _history: { undo(): void; redo(): void },
  read: () => ReadonlyEditorDocument,
  setMode: (mode: "edit" | "preview" | "display") => Promise<void>,
) {
  const { click, clickTestId, byTestId, selectByTestId, openTab, setPurpose } = createHelpers(
    container,
    run,
  );
  await openTab(tabName);
  await setPurpose("process");
  await clickTestId("motion-manager-trigger");
  await clickTestId("motion-manager-tab-orchestration");
  await setTextInput(byTestId<HTMLInputElement>("scene-delay-input"), "250");
  await clickTestId("scene-save-btn");
  expect(read().nodes[0]?.motion?.events?.[0]).toMatchObject({
    event: "scene-enter",
    effect: "transition",
    delayMs: 250,
  });
  expect(byTestId<HTMLInputElement>("scene-delay-input").value).toBe("250");
  await selectByTestId("scene-effect-select", "sweep");
  await setTextInput(byTestId<HTMLInputElement>("scene-angle-input"), "60");
  await setTextInput(byTestId<HTMLInputElement>("scene-mask-left-input"), "25");
  await clickTestId("scene-save-btn");
  expect(read().nodes[0]?.motion?.events?.[1]).toMatchObject({
    effect: "sweep",
    angle: 60,
    maskLeft: 25,
  });
  await run(() =>
    byTestId("motion-manager-dialog").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await run(() => {});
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

export async function verifyVueTravel(
  container: HTMLElement,
  tabName: string,
  run: RunStep,
  _history: { undo(): void; redo(): void },
  read: () => ReadonlyEditorDocument,
) {
  const { clickTestId, byTestId, selectByTestId, openTab } = createHelpers(container, run);
  await openTab(tabName);
  await clickTestId("motion-manager-trigger");
  await clickTestId("motion-manager-tab-orchestration");
  expect(byTestId("travel-missing-path-banner").textContent).toContain("gone");
  await selectByTestId("travel-path-select", "measured");
  await selectByTestId("travel-mode-select", "measured");
  await setTextInput(byTestId<HTMLInputElement>("travel-property-input"), "km");
  await setTextInput(byTestId<HTMLInputElement>("travel-max-input"), "80");
  await clickTestId("travel-save-btn");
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
  expect(byTestId<HTMLInputElement>("travel-max-input").value).toBe("80");
  await run(() =>
    byTestId("motion-manager-dialog").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await run(() => {});
}

export async function verifyVueProcessTrace(
  container: HTMLElement,
  _tabName: string,
  run: RunStep,
  _history: { undo(): void; redo(): void },
  read: () => ReadonlyEditorDocument,
) {
  const { clickTestId, byTestId, selectByTestId } = createHelpers(container, run);
  const before = JSON.stringify(read());
  await clickTestId("motion-manager-trigger");
  await clickTestId("motion-manager-tab-orchestration");
  await clickTestId("launch-process-trace-btn");
  expect(byTestId("process-trace-bar")).not.toBeNull();
  expect(byTestId<HTMLButtonElement>("trace-play-btn").disabled).toBe(true);
  await selectByTestId("trace-connection-select", "ab");
  await clickTestId("trace-append-btn");
  await selectByTestId("trace-connection-select", "xy");
  await clickTestId("trace-append-btn");
  expect(byTestId("trace-step-chip-1").getAttribute("data-broken")).toBe("true");
  expect(byTestId<HTMLButtonElement>("trace-play-btn").disabled).toBe(true);
  expect(container.textContent).toMatch(/断路|Disconnected/);
  await clickTestId("trace-undo-btn");
  await selectByTestId("trace-connection-select", "bd");
  await clickTestId("trace-append-btn");
  await setTextInput(byTestId<HTMLInputElement>("trace-dwell-input"), "500");
  await clickTestId("trace-play-btn");
  const stage = Konva.stages.find((s) => container.contains(s.container()))!;
  expect(stage.find(".process-trace")).toHaveLength(2);
  await run(() =>
    byTestId("trace-stop-btn").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await run(() => {});
  expect(stage.find(".process-trace")).toHaveLength(0);
  expect(JSON.stringify(read())).toBe(before);
}

export async function verifyVueSequence(
  container: HTMLElement,
  _tabName: string,
  run: RunStep,
  _history: { undo(): void; redo(): void },
  read: () => ReadonlyEditorDocument,
  setMode: (mode: "edit" | "preview" | "display") => Promise<void>,
) {
  const { click, set, findControl, clickTestId, byTestId, selectByTestId } = createHelpers(
    container,
    run,
  );
  await clickTestId("debug-capsule-simulation");
  await click("simulateInputs");
  await set("simulationValue-0", "42");
  await click("saveStep");
  expect(read().nodes[0]?.sequence?.inputs[0]?.value).toBe(42);
  await click("simulateInputs");
  await selectByTestId("sim-seq-target", "measured");
  await selectByTestId("sim-seq-after", "device");
  await selectByTestId("sim-seq-relation", "start");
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
  await selectByTestId("sim-seq-target", "measured");
  await selectByTestId("sim-seq-relation", "finish");
  await click("retimeStep");

  // Open 4-Tab Motion Manager to search broken sequence & jump to repair via Audit
  await clickTestId("motion-manager-trigger");
  await setTextInput(byTestId<HTMLInputElement>("motion-manager-search"), "device");
  await selectByTestId("motion-manager-filter-status", "error");
  expect(byTestId("motion-sequence-repair-measured")).toBeTruthy();
  expect(byTestId("motion-manager-dialog").textContent).toContain("measured");

  await clickTestId("motion-manager-tab-audit");
  const seqError = [...container.querySelectorAll<HTMLElement>('[data-severity="error"]')].find(
    (el) => el.textContent?.includes("measured"),
  );
  expect(seqError).toBeTruthy();
  await run(() => seqError!.querySelector<HTMLButtonElement>("button")!.click());
  await run(() => {});

  await selectByTestId("sequence-relation-select", "event");
  await setTextInput(byTestId<HTMLInputElement>("sequence-signal-input"), "open");
  await setTextInput(byTestId<HTMLInputElement>("sequence-timeout-input"), "300");
  await clickTestId("sequence-retime-btn");
  expect(read().nodes[1]?.sequence).toMatchObject({
    relation: "event",
    signal: "open",
    timeoutMs: 300,
  });
  await run(() =>
    byTestId("motion-manager-dialog").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await run(() => {});
  await setMode("preview");
  await clickTestId("debug-capsule-simulation");
  await click("simulateInputs");
  expect(findControl("saveStep")).toBeNull();
  await click("playSequence");
  await click("pauseSequence");
  await setMode("display");
  expect(findControl("playSequence")).toBeNull();
  expect(findControl("stopSequence")).toBeNull();
}

export async function verifyVueMotionManager(
  container: HTMLElement,
  step: (run: () => void) => Promise<void>,
  preview: () => void,
  doc: () => EditorDocument,
  selected: () => readonly string[],
) {
  const { clickTestId, byTestId, selectByTestId } = createHelpers(container, step);
  await clickTestId("motion-manager-trigger");
  expect(byTestId("motion-manager-dialog").textContent).toContain("runningStatus");

  // Tab 4 Audit -> error contains "removed" -> locate closes dialog
  await clickTestId("motion-manager-tab-audit");
  expect(container.querySelector('[data-severity="error"]')?.textContent).toContain("removed");
  await clickTestId("motion-audit-fix-error-0");
  expect(container.querySelector('[data-testid="motion-manager-dialog"]')).toBeNull();

  // Redirect broken event source -> audit error cleared
  await clickTestId("motion-manager-trigger");
  await clickTestId("motion-row-redirect-device");
  await selectByTestId(
    "motion-redirect-source-select",
    encodeEventRedirectValue({ sourceId: "destination" }),
  );
  await clickTestId("motion-redirect-confirm");
  expect(doc().nodes[0]?.motion?.events?.[0]?.sourceId).toBe("destination");

  await clickTestId("motion-manager-tab-audit");
  expect(container.querySelector('[data-severity="error"]')?.textContent ?? "").not.toContain(
    "removed",
  );

  // Tab 1 Field filter + Multi-select Batch Disable
  await clickTestId("motion-manager-tab-rules");
  expect(container.querySelectorAll('[data-testid^="motion-rule-row-"]')).toHaveLength(2);
  await selectByTestId(
    "motion-manager-filter-field",
    JSON.stringify(["station", "pump", "runningStatus"]),
  );
  expect(container.querySelectorAll('[data-testid^="motion-rule-row-"]')).toHaveLength(1);
  await clickTestId("motion-manager-select-all");
  await clickTestId("motion-batch-disable");
  expect(doc().nodes[0]?.motion?.rotation?.enabled).toBe(true);
  await clickTestId("motion-batch-confirm");
  expect(doc().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  expect(doc().nodes[0]?.motion?.events?.[0]?.enabled).toBeUndefined();

  // Save shared template -> Tab 2 publish preview + detach
  await clickTestId("motion-row-menu-device-rotation");
  await clickTestId("motion-row-save-template-device");
  await setTextInput(byTestId<HTMLInputElement>("motion-save-entry-name"), "Pump A");
  await clickTestId("motion-save-entry-confirm");
  expect(doc().nodes[0]?.motionTemplate?.id).toBe(doc().canvas.motion?.library?.[0]?.id);

  await clickTestId("motion-manager-tab-library");
  expect(byTestId("motion-library-ref-publish-device")).toBeTruthy();
  const before = JSON.stringify(doc());
  await clickTestId("motion-library-ref-publish-device");
  expect(container.querySelectorAll('[data-testid^="motion-copy-target-row-"]')).toHaveLength(1);
  await clickTestId("motion-copy-cancel");
  expect(JSON.stringify(doc())).toBe(before);
  await clickTestId("motion-library-ref-detach-device");
  expect(doc().nodes[0]?.motionTemplate).toBeUndefined();

  // Save preset & visual copy preflight
  await clickTestId("motion-manager-tab-rules");
  await clickTestId("motion-row-menu-device-rotation");
  await clickTestId("motion-row-save-preset-device");
  await clickTestId("motion-save-entry-confirm");
  expect(doc().canvas.motion?.library?.[1]?.kind).toBe("preset");

  await clickTestId("motion-row-menu-device-rotation");
  await clickTestId("motion-row-copy-device");
  expect(byTestId<HTMLButtonElement>("motion-copy-confirm").disabled).toBe(true);
  await selectByTestId("motion-copy-mode-select", "visual");
  await clickTestId("motion-copy-target-destination");
  expect(doc().nodes[1]?.motion).toBeUndefined();
  await clickTestId("motion-copy-confirm");
  expect(doc().nodes[1]?.motion?.rotation?.feedback).toEqual({});
  expect(doc().nodes[1]?.motion?.rotation?.enabled).toBe(false);

  // Locate selects node & toolbar tooltip contains bound device
  await clickTestId("motion-row-locate-device-rotation");
  expect(selected()).toEqual(["device"]);
  expect(byTestId("motion-manager-trigger").getAttribute("title")).toContain("station / old-pump");

  // Rebind with async device list
  await clickTestId("motion-manager-trigger");
  await clickTestId("motion-manager-rebind-trigger");
  await vi.waitFor(() => {
    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="motion-rebind-device-select"]',
    );
    expect(trigger).not.toBeNull();
    expect(trigger!.disabled).toBe(false);
  });
  await selectByTestId("motion-rebind-device-select", "pump");
  await clickTestId("motion-rebind-confirm");
  expect(doc().dataSources.bindings.device?.deviceId).toBe("pump");

  // Close -> switch to preview -> read-only checks & Esc focus return
  await step(() =>
    byTestId("motion-manager-dialog").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await step(preview);
  await clickTestId("motion-manager-trigger");
  expect(container.querySelector('[data-testid="motion-row-redirect-device"]')).toBeNull();
  expect(container.querySelector('[data-testid="motion-batch-enable"]')).toBeNull();
  await clickTestId("motion-manager-tab-library");
  expect(container.querySelector('[data-testid^="motion-library-apply-"]')).toBeNull();
  await step(() =>
    byTestId("motion-manager-dialog").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  await step(() => {});
  expect(document.activeElement).toBe(byTestId("motion-manager-trigger"));
}
