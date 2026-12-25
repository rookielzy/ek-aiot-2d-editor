import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import {
  checkMotionPublish,
  collectRequiredBindingSources,
  createScenarioPlayer,
  EditorMode,
  parseEditorDocumentJson,
  validateEditorDocument,
} from "@ek-aiot/2d-editor-core";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BASIC_MOTION_ITEM_IDS,
  BASIC_MOTION_ITEMS,
  BASIC_MOTION_SCENARIO_NAME,
  basicMotionWallFrames,
  createBasicMotionWallDocument,
  createBasicMotionWallScenario,
  createWallMotionViewer,
  formatBasicMotionSummary,
} from "../../../shared/basicMotionWall";
import { mountBasicMotionWallControls } from "../../../shared/basicMotionWallControls";
import {
  createBasicWallStage,
  createCanonicalEditedBasicWallJson,
  createManualFrames,
  getBasicWallCanonicalEdits,
  readBasicWallStageState,
} from "../../../shared/basicMotionWallTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import {
  createCanvasContextStub,
  createGetRequestDescriptor,
  toNodeBindingValues,
} from "../../../shared/demoStageTestUtils";

describe("basic motion wall demo B01-B12 (#77)", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });

  it("registers a valid v6 showcase document covering B01-B12 with metadata, static counterparts, and clean publish checks", () => {
    const basicsCase = getDemoCase("basics");
    expect(basicsCase?.id).toBe("basics");
    expect(basicsCase?.defaultFrame).toBe("active");

    expect(BASIC_MOTION_ITEMS).toHaveLength(12);
    expect(BASIC_MOTION_ITEMS.map((item) => item.id)).toEqual([...BASIC_MOTION_ITEM_IDS]);
    for (const item of BASIC_MOTION_ITEMS) {
      expect(item.target.zh.length).toBeGreaterThan(0);
      expect(item.target.en.length).toBeGreaterThan(0);
      expect(item.parameters.zh.length).toBeGreaterThan(0);
      expect(item.parameters.en.length).toBeGreaterThan(0);
      expect(item.stopBehavior.zh.length).toBeGreaterThan(0);
      expect(item.stopBehavior.en.length).toBeGreaterThan(0);
      expect(item.staticComparison.zh.length).toBeGreaterThan(0);
      expect(item.staticComparison.en.length).toBeGreaterThan(0);
    }

    const doc = createBasicMotionWallDocument();
    expect(validateEditorDocument(doc).ok).toBe(true);
    expect(doc.schemaVersion).toBe(6);
    expect(doc.canvas.motion?.purpose).toBe("process");
    expect(doc.canvas.motion?.scenarios).toEqual([createBasicMotionWallScenario()]);
    expect(doc.canvas.motion?.scenarios?.[0]?.name).toBe(BASIC_MOTION_SCENARIO_NAME);

    // Every item B01-B12 has an animated node, a motion-free static comparison counterpart + cue, and a card label.
    for (const id of BASIC_MOTION_ITEM_IDS) {
      const target = doc.nodes.find((n) => n.id === id);
      const staticRef = doc.nodes.find((n) => n.id === `${id}-static`);
      const staticCue = doc.nodes.find((n) => n.id === `${id}-static-cue`);
      const label = doc.nodes.find((n) => n.id === `${id}-label`);
      expect(target?.motion).toBeDefined();
      expect(staticRef).toBeDefined();
      expect(staticRef?.motion).toBeUndefined();
      expect(staticCue?.type).toBe("text_multi");
      expect(staticCue?.motion).toBeUndefined();
      expect(label?.type).toBe("text_multi");
    }
    expect(doc.nodes.find((n) => n.id === "b01-static-cue")?.name).toContain("↻ 0°");
    expect(doc.nodes.find((n) => n.id === "b07-static-cue")?.name).toContain("◆");
    expect(doc.nodes.find((n) => n.id === "b09-static-cue")?.name).toContain("◆");

    const sources = collectRequiredBindingSources(doc);
    expect(sources.map((s) => `${s.deviceId}:${s.propertyId}`).sort()).toEqual([
      "b05:level",
      "b08:run",
    ]);

    const materials = createBuiltinMaterials();
    const report = checkMotionPublish(doc, { materials });
    expect(report.canPublish).toBe(true);
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(report.issues.filter((i) => i.code === "flash")).toEqual([]);

    const parsed = parseEditorDocumentJson(JSON.stringify(doc));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(doc);
  });

  it("blocks strong intrusive effect auto-stacking in Play All and in monitoring purpose, while permitting solo B01-B12 trial play", () => {
    const { frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const doc = createBasicMotionWallDocument();
    const { handle, container } = createBasicWallStage(createBuiltinMaterials(), doc, "zh-CN");
    try {
      handle.setMode(EditorMode.PREVIEW);
      const active = basicMotionWallFrames.active.values;
      handle.setBindingValues(active, toNodeBindingValues(active));

      // Play All: B01-B04, B08, B10, B11, B12 advance, while strong intrusive B06/B07/B09 never auto-stack.
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "all",
          selectedId: "b01",
          playing: true,
          preference: "full",
        }),
      );
      let time = 0;
      frame(time);
      time += 250;
      frame(time);

      const playAllState = readBasicWallStageState(handle);
      expect(playAllState.b01Rotation).toBeCloseTo(22.5); // 15 rpm = 90 deg/s * 0.25 s
      expect(playAllState.b02ScaleX).toBeGreaterThan(1);
      expect(playAllState.b03OffsetX).toBeGreaterThan(0);
      expect(playAllState.b04Opacity).toBeLessThan(1);
      expect(playAllState.b05Fill).not.toBe("#e0f2fe");
      expect(playAllState.b05Feedback).toBe("运行渐变色 / Active gradient");
      expect(playAllState.b08SwingAngle).toBeCloseTo(30); // sin(0.25 * 2pi) * 30
      expect(playAllState.b08Feedback).toBe("运行");
      expect(playAllState.b10TraceDash?.length).toBe(2);
      expect(playAllState.b11SweepCount).toBe(1);
      expect(playAllState.b11MaskCount).toBe(1);
      expect(playAllState.b12TransitionCount).toBe(1);

      // Strong intrusive B06/B07/B09 MUST NOT auto-stack when all are active!
      expect(playAllState.b06FrameStroke).toBe("#f59e0b");
      expect(playAllState.b06ShadowBlur).toBe(0);
      expect(playAllState.b07MarkerVisible).toBe(true);
      expect(playAllState.b09ShakeX).toBe(0);
      expect(playAllState.b09ShakeY).toBe(-24);

      // Solo B06 (Glow): advances glow shadow cleanly in isolation.
      handle.setMode(EditorMode.EDIT);
      handle.setMode(EditorMode.PREVIEW);
      handle.setBindingValues(active, toNodeBindingValues(active));
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b06",
          playing: true,
          preference: "full",
        }),
      );
      time += 100;
      frame(time);
      time += 500;
      frame(time);
      const soloB06 = readBasicWallStageState(handle);
      expect(soloB06.b06ShadowBlur).toBe(12);
      expect(soloB06.b06ShadowOpacity).toBeCloseTo(0.75);
      expect(soloB06.b09ShakeX).toBe(0);
      expect(soloB06.b11SweepCount).toBe(0);
      expect(soloB06.b12TransitionCount).toBe(0);

      // Solo B07 (Blink): hides at half-cycle (500 ms) cleanly in isolation.
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b07",
          playing: true,
          preference: "full",
        }),
      );
      time += 500;
      frame(time);
      expect(readBasicWallStageState(handle).b07MarkerVisible).toBe(false);
      // Stopped / reduced immediately restores blink visibility.
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b07",
          playing: false,
          preference: "reduced",
        }),
      );
      expect(readBasicWallStageState(handle).b07MarkerVisible).toBe(true);

      // Monitoring purpose disables strong intrusive effects even in solo mode (Q6).
      handle.setCanvasConfig({
        ...doc.canvas,
        motion: { ...doc.canvas.motion!, purpose: "monitoring" },
      });
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b09",
          playing: true,
          preference: "full",
        }),
      );
      time += 250;
      frame(time);
      expect(readBasicWallStageState(handle).b09ShakeX).toBe(0);
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("checks sweep clearing, shake reset, entrance skipping, B05/B08 stop reset, and reduced-motion transitions (Q6, Q25, Q29)", () => {
    const { frame, pending } = createManualFrames(vi.stubGlobal.bind(vi));
    const doc = createBasicMotionWallDocument();
    const { handle, container } = createBasicWallStage(createBuiltinMaterials(), doc, "zh-CN");
    try {
      handle.setMode(EditorMode.PREVIEW);
      const active = basicMotionWallFrames.active.values;
      handle.setBindingValues(active, toNodeBindingValues(active));

      // 1) B09 Shake solo -> mid-shake displacement -> Stop resets to origin -> Reduced motion resets to origin.
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b09",
          playing: true,
          preference: "full",
        }),
      );
      let time = 0;
      frame(time);
      time += 250;
      frame(time);
      expect(readBasicWallStageState(handle).b09ShakeX).toBeCloseTo(4);

      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b09",
          playing: false,
          preference: "full",
        }),
      );
      expect(readBasicWallStageState(handle).b09ShakeX).toBe(0);
      expect(readBasicWallStageState(handle).b09ShakeY).toBe(-24);
      expect(pending.size).toBe(0);

      // Resume shake then switch to reduced motion -> resets immediately with zero pending frames.
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b09",
          playing: true,
          preference: "full",
        }),
      );
      time += 100;
      frame(time);
      time += 100;
      frame(time);
      expect(readBasicWallStageState(handle).b09ShakeX).not.toBe(0);
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b09",
          playing: true,
          preference: "reduced",
        }),
      );
      expect(readBasicWallStageState(handle).b09ShakeX).toBe(0);
      expect(readBasicWallStageState(handle).b09ShakeY).toBe(-24);
      expect(pending.size).toBe(0);

      // 2) B11 Sweep solo -> active sweep band & mask -> reduced motion clears sweep completely.
      handle.setMode(EditorMode.EDIT);
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b11",
          playing: true,
          preference: "full",
        }),
      );
      time += 100;
      frame(time);
      time += 300;
      frame(time);
      expect(readBasicWallStageState(handle).b11SweepCount).toBe(1);
      expect(readBasicWallStageState(handle).b11MaskCount).toBe(1);

      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b11",
          playing: true,
          preference: "reduced",
        }),
      );
      expect(readBasicWallStageState(handle).b11SweepCount).toBe(0);
      expect(readBasicWallStageState(handle).b11MaskCount).toBe(0);

      // 3) B12 Entrance solo -> mid-entrance offset/opacity/scale -> skipEntrance jumps to design layout and does NOT replay on data/zoom.
      handle.setMode(EditorMode.EDIT);
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b12",
          playing: true,
          preference: "full",
        }),
      );
      time += 100;
      frame(time);
      time += 500; // 100 ms delay + 400 ms into 800 ms duration = 50% progress
      frame(time);
      const midEntrance = readBasicWallStageState(handle);
      expect(midEntrance.b12TransitionCount).toBe(1);
      expect(midEntrance.b12TransitionOpacity).toBeCloseTo(0.5);
      expect(midEntrance.b12TransitionX).toBeCloseTo(18);
      expect(midEntrance.b12TransitionScaleX).toBeCloseTo(0.9);

      handle.motionEvents.skipEntrance();
      const afterSkip = readBasicWallStageState(handle);
      expect(afterSkip.b12TransitionCount).toBe(0);
      expect(afterSkip.b11SweepCount).toBe(0);

      // Refreshing bindings or zooming must not replay entrance.
      handle.setBindingValues(active, toNodeBindingValues(active));
      handle.zoomBy(1.2);
      expect(readBasicWallStageState(handle).b12TransitionCount).toBe(0);

      // 4) B12 Exit triggered via leaveScene -> reduced motion restores design layout.
      handle.motionEvents.leaveScene();
      time += 100;
      frame(time);
      time += 300;
      frame(time);
      expect(readBasicWallStageState(handle).b12TransitionCount).toBe(1);
      expect(readBasicWallStageState(handle).b12TransitionOpacity).toBeCloseTo(0.5);
      handle.setMotionViewer({ mode: "reduced", previewSource: "live" });
      expect(readBasicWallStageState(handle).b12TransitionCount).toBe(0);

      // 5) B05 Color & B08 Swing stopped inputs reset base fill and swing arm angle to 0°, and static B10 renders full outline.
      handle.setMotionViewer({ mode: "static", previewSource: "live" });
      const stopped = basicMotionWallFrames.stopped.values;
      handle.setBindingValues(stopped, toNodeBindingValues(stopped));
      const staticStopped = readBasicWallStageState(handle);
      expect(staticStopped.b05Fill).toBe("#e0f2fe");
      expect(staticStopped.b08SwingAngle).toBe(0);
      expect(staticStopped.b08Feedback).toBe("停机");
      expect(staticStopped.b10TraceDash).toEqual([]);
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("supports keyboard-only selection, solo trial-play, stop, skip-entrance, and bilingual metadata in mountBasicMotionWallControls (Q52, Scenario J)", async () => {
    const doc = createBasicMotionWallDocument();
    const { handle, container: stageContainer } = createBasicWallStage(
      createBuiltinMaterials(),
      doc,
      "zh-CN",
    );
    const root = document.createElement("div");
    document.body.append(root);
    const updates: DemoShellProps[] = [];
    const selectedHistory: string[] = [];

    const dispose = mountBasicMotionWallControls(
      root,
      doc,
      (props) => {
        updates.push(props);
        handle.setMode(props.mode);
        handle.setBindingValues(props.bindingValues, toNodeBindingValues(props.bindingValues));
        if (props.mode !== EditorMode.EDIT) {
          handle.setMotionViewer(props.motionViewer);
        }
      },
      {
        getStage: () => handle,
        onSelectNode: (id) => selectedHistory.push(id),
      },
    );

    try {
      const listbox = document.querySelector<HTMLElement>('[role="listbox"]')!;
      const options = [...document.querySelectorAll<HTMLButtonElement>('button[role="option"]')];
      expect(options).toHaveLength(12);
      expect(selectedHistory).toEqual(["b01"]);
      expect(document.querySelector('[data-field="target"]')?.textContent).toBe(
        BASIC_MOTION_ITEMS[0]!.target.zh,
      );
      expect(document.querySelector('[data-field="parameters"]')?.textContent).toBe(
        BASIC_MOTION_ITEMS[0]!.parameters.zh,
      );
      expect(document.querySelector('[data-field="stopBehavior"]')?.textContent).toBe(
        BASIC_MOTION_ITEMS[0]!.stopBehavior.zh,
      );
      expect(document.querySelector('[data-field="staticComparison"]')?.textContent).toBe(
        BASIC_MOTION_ITEMS[0]!.staticComparison.zh,
      );

      const lastOf = <T>(items: readonly T[]): T | undefined => items[items.length - 1];

      // Navigate via keyboard: ArrowRight -> b02, End -> b12, ArrowLeft -> b11.
      options[0]!.focus();
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      expect(lastOf(selectedHistory)).toBe("b02");
      expect(document.activeElement).toBe(options[1]);

      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      expect(lastOf(selectedHistory)).toBe("b12");
      expect(document.activeElement).toBe(options[11]);

      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      expect(lastOf(selectedHistory)).toBe("b11");
      expect(document.activeElement).toBe(options[10]);
      expect(document.querySelector('[data-field="stopBehavior"]')?.textContent).toContain("扫光");

      // Press Space to start solo trial-play of B11 (Sweep), then Escape to stop & skip entrance.
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
      expect(lastOf(updates)?.motionViewer.paused).toBe(false);
      expect(lastOf(updates)?.motionViewer.objects?.b11).toEqual({ paused: false, mode: "full" });
      expect(lastOf(updates)?.motionViewer.objects?.b09).toEqual({ paused: true, mode: "static" });
      expect(readBasicWallStageState(handle).b11SweepCount).toBe(1);

      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(lastOf(updates)?.motionViewer.paused).toBe(true);
      expect(readBasicWallStageState(handle).b11SweepCount).toBe(0);

      // Play All updates safety banner and keeps all items unpaused in viewer (letting stage guard block stacking).
      document.querySelector<HTMLButtonElement>('button[data-action="play-all"]')!.click();
      expect(lastOf(updates)?.motionViewer.objects).toBeUndefined();
      expect(document.querySelector('[data-field="safety"]')?.textContent).toContain("B06/B07/B09");

      // Trigger exit button works from EDIT mode and stopped non-B12 state (auto-switches to PREVIEW and unpauses B12).
      const modeSelect = document.querySelector<HTMLSelectElement>('select[data-control="mode"]')!;
      modeSelect.value = EditorMode.EDIT;
      modeSelect.dispatchEvent(new Event("change", { bubbles: true }));
      const { frame } = createManualFrames(vi.stubGlobal.bind(vi));
      document.querySelector<HTMLButtonElement>('button[data-action="leave-scene"]')!.click();
      expect(lastOf(updates)?.mode).toBe(EditorMode.PREVIEW);
      expect(lastOf(updates)?.motionViewer.paused).toBe(false);
      expect(lastOf(updates)?.motionViewer.objects?.b12).toEqual({ paused: false, mode: "full" });
      frame(0);
      frame(300);
      expect(readBasicWallStageState(handle).b12TransitionCount).toBe(1);
      expect(readBasicWallStageState(handle).b12TransitionOpacity).toBeCloseTo(0.5);

      // Executor lists only the 2 bound simulated devices and never hits real network.
      const deviceRes = await lastOf(updates)!.dataRequestExecutor(
        createGetRequestDescriptor("http://127.0.0.1:4310/api/devices"),
      );
      expect(
        JSON.parse(deviceRes.body)
          .map((d: { deviceId: string }) => d.deviceId)
          .sort(),
      ).toEqual(["b05", "b08"]);
      const rtRes = await lastOf(updates)!.dataRequestExecutor(
        createGetRequestDescriptor("http://127.0.0.1:4310/api/devices/realtime"),
      );
      expect(rtRes.body).toBe("[]");
      expect(formatBasicMotionSummary(basicMotionWallFrames.missing.values, "zh-CN")).toBe(
        "B05 缺值 · B08 未知",
      );
    } finally {
      dispose();
      handle.destroy();
      stageContainer.remove();
      expect(document.body.firstElementChild).toBe(root);
      root.remove();
    }
  });

  it("updates paused readings for latest-state resume, isolates dual instances, and reacts to OS prefers-reduced-motion (Q29, Scenario J)", () => {
    const media = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => media);
    const { frame, pending } = createManualFrames(vi.stubGlobal.bind(vi));
    const doc = createBasicMotionWallDocument();
    const initialJson = JSON.stringify(doc);
    const materials = createBuiltinMaterials();
    const stageA = createBasicWallStage(materials, doc, "zh-CN");
    const stageB = createBasicWallStage(materials, structuredClone(doc), "zh-CN");
    try {
      stageA.handle.setMode(EditorMode.DISPLAY);
      stageB.handle.setMode(EditorMode.DISPLAY);
      const active = basicMotionWallFrames.active.values;
      stageA.handle.setBindingValues(active, toNodeBindingValues(active));
      stageB.handle.setBindingValues(active, toNodeBindingValues(active));

      // Pause instance A, then push updated readings while paused -> status reflects updates without moving.
      stageA.handle.setMotionViewer({ paused: true, mode: "full" });
      const highColorStoppedSwing = { "b05:level": 100, "b08:run": false };
      stageA.handle.setBindingValues(
        highColorStoppedSwing,
        toNodeBindingValues(highColorStoppedSwing),
      );
      expect(readBasicWallStageState(stageA.handle).b05Fill).toBe("#f59e0b");
      expect(readBasicWallStageState(stageA.handle).b08Feedback).toBe("停机");
      expect(readBasicWallStageState(stageA.handle).b08SwingAngle).toBe(0);

      // Push running again while still paused, then resume -> adopts latest state immediately; instance B & doc untouched.
      const highColorRunningSwing = { "b05:level": 100, "b08:run": true };
      stageA.handle.setBindingValues(
        highColorRunningSwing,
        toNodeBindingValues(highColorRunningSwing),
      );
      expect(readBasicWallStageState(stageA.handle).b08Feedback).toBe("运行");
      expect(readBasicWallStageState(stageA.handle).b08SwingAngle).toBe(0);

      stageA.handle.setMotionViewer({ paused: false, mode: "full" });
      frame(0);
      frame(250);
      expect(readBasicWallStageState(stageA.handle).b08SwingAngle).toBeCloseTo(30);
      expect(readBasicWallStageState(stageA.handle).b05Fill).toBe("#f59e0b");
      expect(readBasicWallStageState(stageB.handle).b05Fill).not.toBe("#f59e0b");
      expect(JSON.stringify(doc)).toBe(initialJson);

      // OS prefers-reduced-motion: reduce clears sweep, clears entrance, resets solo shake, and halts frames.
      stageA.handle.setMode(EditorMode.EDIT);
      stageA.handle.setMode(EditorMode.PREVIEW);
      stageA.handle.setBindingValues(
        highColorRunningSwing,
        toNodeBindingValues(highColorRunningSwing),
      );
      stageA.handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b09",
          playing: true,
          preference: "full",
        }),
      );
      frame(300);
      frame(550);
      expect(readBasicWallStageState(stageA.handle).b09ShakeX).toBeCloseTo(4);

      stageB.handle.setMode(EditorMode.EDIT);
      stageB.handle.setMode(EditorMode.PREVIEW);
      stageB.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      expect(readBasicWallStageState(stageB.handle).b11SweepCount).toBe(1);
      expect(readBasicWallStageState(stageB.handle).b12TransitionCount).toBe(1);

      media.matches = true;
      media.dispatchEvent(new Event("change"));
      expect(readBasicWallStageState(stageA.handle).b09ShakeX).toBe(0);
      expect(readBasicWallStageState(stageA.handle).b09ShakeY).toBe(-24);
      expect(readBasicWallStageState(stageA.handle).b05Fill).toBe("#f59e0b");
      expect(readBasicWallStageState(stageB.handle).b11SweepCount).toBe(0);
      expect(readBasicWallStageState(stageB.handle).b12TransitionCount).toBe(0);
      expect(pending.size).toBe(0);
    } finally {
      stageA.handle.destroy();
      stageB.handle.destroy();
      stageA.container.remove();
      stageB.container.remove();
    }
  });

  it("edits parameters in Vue store, supports undo/redo, exports canonical JSON, and replays deterministic scenario (Q72)", () => {
    setActivePinia(createPinia());
    const initialDocument = createBasicMotionWallDocument();
    const store = createEditorStore("basics-test")();
    store.resetDocument(initialDocument, "basics-test", "replace");

    const edits = getBasicWallCanonicalEdits(initialDocument);
    expect(store.setRotationRule("b01", edits.b01Rotation).status).toBe("changed");
    expect(store.setEmphasis("b09", edits.b09Emphasis).status).toBe("changed");
    expect(store.setMotionEvents("b11", edits.b11Events).status).toBe("changed");

    const editedJson = JSON.stringify(store.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedBasicWallJson());

    // Undo all 3 edits -> restores initialDocument; Redo all 3 -> matches editedJson.
    store.undo();
    store.undo();
    store.undo();
    expect(store.exportDocument()).toEqual(initialDocument);
    store.redo();
    store.redo();
    store.redo();
    expect(JSON.stringify(store.exportDocument())).toBe(editedJson);

    // Deterministic scenario replay verifies B05 color & B08 swing across active/stopped/missing frames.
    const { handle, container } = createBasicWallStage(
      createBuiltinMaterials(),
      store.exportDocument(),
      "zh-CN",
    );
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      const doc = store.exportDocument();
      player.load(doc, doc.canvas.motion!.scenarios![0]!);
      player.seek(0);
      expect(handle.inspectMotion?.("b05")?.source).toBe("simulation");
      expect(readBasicWallStageState(handle).b05Feedback).toBe("运行渐变色 / Active gradient");
      expect(readBasicWallStageState(handle).b08Feedback).toBe("运行");

      player.seek(1000);
      expect(readBasicWallStageState(handle).b05Fill).toBe("#e0f2fe");
      expect(readBasicWallStageState(handle).b08Feedback).toBe("停机");
      expect(readBasicWallStageState(handle).b08SwingAngle).toBe(0);

      player.seek(2000);
      expect(readBasicWallStageState(handle).b05Feedback).toBe("! level");
      expect(readBasicWallStageState(handle).b08Feedback).toBe("信号未知");
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }
  });
});
