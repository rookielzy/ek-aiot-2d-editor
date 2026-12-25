import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import {
  checkMotionPublish,
  collectRequiredBindingSources,
  createScenarioPlayer,
  EditorMode,
  exportProjectPackage,
  inspectSvg,
  openProjectPackage,
  parseEditorDocumentJson,
  preflightProjectMaterials,
  registerRiveEffect,
  sampleFrame,
  validateEditorDocument,
  type CanvasPurpose,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createManualFrames } from "../../../shared/basicMotionWallTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import {
  createCanvasContextStub,
  createDemoStage,
  createGetRequestDescriptor,
} from "../../../shared/demoStageTestUtils";
import {
  FLAT_SVG_PUMP_SOURCE,
  GROUPED_SVG_FAN_SOURCE,
  MATERIAL_DEMO_SCENARIO_NAME,
  MATERIAL_TYPES,
  MISSING_RESOURCE_SIMULATION_TYPES,
  UNSAFE_SVG_SAMPLE,
  createMaterialDemoDocument,
  createMaterialDemoMaterials,
  createMaterialDemoScenario,
  materialDemoFrames,
} from "../../../shared/materialDemo";
import { mountMaterialDemoControls } from "../../../shared/materialDemoControls";
import {
  EDITED_VESSEL_MASK_PATH,
  applyMaterialLiveValues,
  createCanonicalEditedMaterialDemoDocument,
  getMaterialDemoCanonicalEdits,
  readMaterialStageState,
  readVesselWaveMask,
  stubMaterialDemoImages,
} from "../../../shared/materialDemoTestUtils";

describe("custom material authoring demo (#79)", () => {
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

  it("registers a valid v6 custom material document with flat SVG part, layered bitmap fan, masked vessel, frame sequence, sprite sheet, and clean offline project package (Q32, Q33, Q34, Q36, Q39, Q72)", async () => {
    const demoCase = getDemoCase("material");
    expect(demoCase?.id).toBe("material");
    expect(demoCase?.defaultFrame).toBe("running");

    const doc = createMaterialDemoDocument();
    const customMaterials = createMaterialDemoMaterials();
    const fullCatalog = [...createBuiltinMaterials(), ...customMaterials];

    const validation = validateEditorDocument(doc);
    if (!validation.ok) throw new Error(JSON.stringify(validation.error));
    expect(validation.ok).toBe(true);
    expect(doc.schemaVersion).toBe(6);
    expect(doc.canvas.motion?.purpose).toBe("process");
    expect(doc.canvas.motion?.scenarios).toEqual([createMaterialDemoScenario()]);
    expect(doc.canvas.motion?.scenarios?.[0]?.name).toBe(MATERIAL_DEMO_SCENARIO_NAME);
    expect(preflightProjectMaterials(doc.nodes, fullCatalog, doc.canvas.motion?.library)).toEqual(
      [],
    );
    expect(checkMotionPublish(doc, { materials: fullCatalog }).canPublish).toBe(true);

    // Q33: Flat ungrouped SVG has 0 group candidates, 5 flat geometry layers; grouped SVG has candidate; unsafe SVG is rejected.
    const flatDraft = inspectSvg(FLAT_SVG_PUMP_SOURCE);
    expect(flatDraft.unsupported).toBe("");
    expect(flatDraft.candidates).toEqual([]);
    expect(flatDraft.layers).toHaveLength(5);

    const groupedDraft = inspectSvg(GROUPED_SVG_FAN_SOURCE);
    expect(groupedDraft.candidates.map((c) => c.label)).toContain("#rotor");
    expect(groupedDraft.isolate(0)).toContain("data:image/svg+xml;charset=utf-8,");
    const groupedMaterial = groupedDraft.confirm("Grouped Fan", { index: 0, name: "Rotor" });
    expect(groupedMaterial.impeller?.svg?.rotor).toContain("data:image/svg+xml;charset=utf-8,");

    expect(() => inspectSvg(UNSAFE_SVG_SAMPLE)).toThrow();

    // Q32: Official built-in, host-declared, and author-created SVG parts share the same feedback rotation pattern.
    const builtinPump = doc.nodes.find((n) => n.id === "builtin-pump");
    const hostPump = doc.nodes.find((n) => n.id === "host-pump");
    const svgPump = doc.nodes.find((n) => n.id === "svg-pump");
    const bitmapFan = doc.nodes.find((n) => n.id === "bitmap-fan");
    const maskedVessel = doc.nodes.find((n) => n.id === "masked-vessel");
    const frameSeq = doc.nodes.find((n) => n.id === "frame-sequence");
    const frameSprite = doc.nodes.find((n) => n.id === "frame-sprite");
    const bitmapSingle = doc.nodes.find((n) => n.id === "bitmap-single");

    expect(builtinPump?.motion?.rotation?.target).toMatchObject({ kind: "impeller" });
    expect(hostPump?.motion?.rotation?.target).toMatchObject({
      kind: "impeller",
      partId: "host-impeller",
    });
    expect(svgPump?.svgPart?.layers).toEqual([1, 3]);
    expect(svgPump?.connectionPorts).toHaveLength(1);
    expect(bitmapFan?.bitmapLayers?.map((l) => l.role)).toEqual(["base", "blade", "cover"]);
    expect(maskedVessel?.bitmapLayers?.map((l) => l.role)).toEqual(["base", "blade", "cover"]);
    expect(readVesselWaveMask(doc)?.kind).toBe("path");
    expect(frameSeq?.frameAsset?.types).toHaveLength(3);
    expect(frameSprite?.frameAsset?.grid).toEqual({ columns: 2, rows: 1 });
    expect(bitmapSingle?.motion?.rotation?.target).toEqual({ kind: "marker" });

    // Every required binding key is supplied by running frame.
    const requiredKeys = collectRequiredBindingSources(doc).map(
      (s) => `${s.deviceId}:${s.propertyId}`,
    );
    for (const key of requiredKeys) {
      expect(Object.prototype.hasOwnProperty.call(materialDemoFrames.running.values, key)).toBe(
        true,
      );
    }

    // Q39: Export full project package strips credentials and opens cleanly offline with zero original catalog.
    const docWithSecrets = structuredClone(doc);
    const conn = docWithSecrets.dataSources.connections.material!;
    conn.auth = { kind: "bearer", credentialRef: "prod-secret-token" };
    conn.headers = { "X-Secret-Key": "top-secret-header" };
    const pkg = await exportProjectPackage(docWithSecrets, fullCatalog);
    expect(pkg).not.toContain("prod-secret-token");
    expect(pkg).not.toContain("top-secret-header");
    expect(conn.auth.kind).toBe("bearer");

    const opened = openProjectPackage(pkg);
    expect(opened.issues).toEqual([]);
    expect(opened.document.nodes).toEqual(doc.nodes);
    expect(opened.materials.length).toBeGreaterThanOrEqual(customMaterials.length);

    // Missing resource simulation removes exact expected types and reports actionable issues.
    const missingCatalog = fullCatalog.filter(
      (m) => !MISSING_RESOURCE_SIMULATION_TYPES.includes(m.type),
    );
    const missingIssues = preflightProjectMaterials(
      doc.nodes,
      missingCatalog,
      doc.canvas.motion?.library,
    );
    expect(missingIssues).toEqual(expect.arrayContaining([...MISSING_RESOURCE_SIMULATION_TYPES]));
  });

  it("re-authors flat SVG path grouping, drives official/host/custom parts together, and calibrates external pivot with mirror/scale while keeping port geometry intact (Q32, Q33, Q35)", async () => {
    const images = stubMaterialDemoImages(
      vi.stubGlobal,
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mock.contexts,
    );
    const { frame } = createManualFrames(vi.stubGlobal);
    const doc = createMaterialDemoDocument();
    const fullCatalog = [...createBuiltinMaterials(), ...createMaterialDemoMaterials()];
    const { handle, container } = createDemoStage(fullCatalog, doc, "zh-CN");

    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      applyMaterialLiveValues(handle, doc, materialDemoFrames.running.values);
      await images.flushLoads();

      frame(0);
      frame(500);
      const runningState = readMaterialStageState(handle);
      // 40 rpm * 0.5 s = 120 deg across official, host-declared, author-created SVG, and bitmap fan.
      expect(runningState.builtinPumpRotation).toBeCloseTo(120);
      expect(runningState.hostPumpRotation).toBeCloseTo(120);
      expect(runningState.svgPumpLayerRotations).toEqual([0, 120, 0, 120, 0]);
      expect(runningState.bitmapFanBladeRotation).toBeCloseTo(120);
      // Local pivot (46%, 50%) of 160x120 = (73.6, 60)
      expect(runningState.svgPumpRotorOffset).toEqual({ x: 73.6, y: 60 });

      // Q35: Drag local pivot outside bounds (-12%, 20%), mirror (scaleX = -1), scale (scaleY = 1.5),
      // verify port definition remains unchanged, then reset pivot back to default (46%, 50%).
      const svgNode = doc.nodes.find((n) => n.id === "svg-pump")!;
      const portBefore = structuredClone(svgNode.connectionPorts);
      const externalPivotNodes = doc.nodes.map((n) =>
        n.id === "svg-pump"
          ? {
              ...n,
              visual: { ...n.visual, scaleX: -1, scaleY: 1.5 },
              svgPart: { ...n.svgPart!, pivotX: -12, pivotY: 20 },
              motion: {
                ...n.motion,
                rotation: { ...n.motion!.rotation!, pivotX: -12, pivotY: 20 },
              },
            }
          : n,
      );
      handle.setNodes(externalPivotNodes);
      applyMaterialLiveValues(handle, doc, materialDemoFrames.running.values);
      await images.flushLoads();
      frame(1000);
      frame(1500);

      const calibrated = readMaterialStageState(handle);
      // -12% of 160 = -19.2, 20% of 120 = 24
      expect(calibrated.svgPumpRotorOffset).toEqual({ x: -19.2, y: 24 });
      expect(calibrated.svgPumpLayerRotations).toEqual([0, 120, 0, 120, 0]);
      expect(externalPivotNodes.find((n) => n.id === "svg-pump")?.connectionPorts).toEqual(
        portBefore,
      );

      // Reset pivot & scale back to defaults -> aligns back to (73.6, 60).
      handle.setNodes(doc.nodes);
      applyMaterialLiveValues(handle, doc, materialDemoFrames.running.values);
      await images.flushLoads();
      frame(2000);
      frame(2500);
      expect(readMaterialStageState(handle).svgPumpRotorOffset).toEqual({ x: 73.6, y: 60 });
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("verifies front cover occlusion, irregular SVG path mask protecting ticks/glass, frame sequence & sprite playback, staticization, and optional extension resilience (Q34, Q36, Q40)", async () => {
    const images = stubMaterialDemoImages(
      vi.stubGlobal,
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mock.contexts,
    );
    const { frame } = createManualFrames(vi.stubGlobal);
    const doc = createMaterialDemoDocument();
    const customMaterials = createMaterialDemoMaterials();
    const fullCatalog = [...createBuiltinMaterials(), ...customMaterials];
    const { handle, container } = createDemoStage(fullCatalog, doc, "zh-CN");

    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      applyMaterialLiveValues(handle, doc, materialDemoFrames.running.values);
      await images.flushLoads();

      frame(0);
      const t0 = readMaterialStageState(handle);
      const vesselNodeZ0 = t0.maskedVesselNodeZIndex;
      // Front cover sits above rotating blade on bitmap-fan and above clipped liquid wave on masked-vessel.
      expect(t0.bitmapFanCoverZIndex).toBeGreaterThan(t0.bitmapFanBladeZIndex!);
      expect(t0.bitmapFanWarning).toBeUndefined();
      expect(t0.maskedVesselHasClip).toBe(true);
      expect(t0.maskedVesselCoverZIndex).toBeGreaterThan(t0.maskedVesselWaveParentZIndex!);
      expect(t0.maskedVesselTickCount).toBe(9);
      expect(t0.maskedVesselGlassCount).toBe(1);
      expect(t0.maskedVesselWarning).toBeUndefined();
      expect(t0.bitmapSingleImageRotation).toBe(0);
      expect(t0.bitmapSingleFeedback).toBeTruthy();

      const frame1Src = customMaterials.find((m) => m.type === MATERIAL_TYPES.frame1)!.defaultVisual
        .src!;
      const frame2Src = customMaterials.find((m) => m.type === MATERIAL_TYPES.frame2)!.defaultVisual
        .src!;
      const frame3Src = customMaterials.find((m) => m.type === MATERIAL_TYPES.frame3)!.defaultVisual
        .src!;

      expect(t0.frameSequenceImage).toBe(images.snapshots.get(frame1Src));
      expect(t0.frameSpriteCrop).toMatchObject({ x: 0, y: 0, width: 100, height: 80 });

      // Advance to 500 ms (2 fps -> frame 2 & sprite column 2) and 1000 ms (frame 3 & sprite column 1).
      frame(500);
      const t500 = readMaterialStageState(handle);
      expect(t500.frameSequenceImage).toBe(images.snapshots.get(frame2Src));
      expect(t500.frameSpriteCrop).toMatchObject({ x: 100, y: 0, width: 100, height: 80 });

      frame(1000);
      const t1000 = readMaterialStageState(handle);
      expect(t1000.frameSequenceImage).toBe(images.snapshots.get(frame3Src));
      expect(t1000.frameSpriteCrop).toMatchObject({ x: 0, y: 0, width: 100, height: 80 });

      // Verify low/mid/high levels keep mask active and global node zIndex untouched (Q36).
      for (const frameKey of ["standby", "running", "overload"] as const) {
        applyMaterialLiveValues(handle, doc, materialDemoFrames[frameKey].values);
        const state = readMaterialStageState(handle);
        expect(state.maskedVesselHasClip).toBe(true);
        expect(state.maskedVesselTickCount).toBe(9);
        expect(state.maskedVesselGlassCount).toBe(1);
        expect(state.maskedVesselNodeZIndex).toBe(vesselNodeZ0);
      }

      // Reject cyclic part mask reference (wave -> glass -> wave) in document validation (Q36).
      const cyclicDoc = structuredClone(doc);
      const vesselFill = cyclicDoc.nodes.find((n) => n.id === "masked-vessel")?.motion?.rangeFill;
      if (vesselFill?.kind !== "level") throw new Error("Expected level rangeFill");
      vesselFill.parts = {
        wave: { kind: "part", data: "glass" },
        glass: { kind: "part", data: "wave" },
      };
      const cyclicParsed = parseEditorDocumentJson(JSON.stringify(cyclicDoc));
      expect(cyclicParsed.ok).toBe(false);

      // Q40: Static mode freezes SVG rotors, bitmap blades, frame sequence, and sprite sheet to static covers.
      handle.setMotionViewer({ mode: "static", previewSource: "live" });
      await images.flushLoads();
      frame(1500);
      frame(2000);
      const stillState = readMaterialStageState(handle);
      expect(stillState.svgPumpLayerRotations).toEqual([0, 0, 0, 0, 0]);
      expect(stillState.bitmapFanBladeRotation).toBe(0);
      expect(stillState.frameSequenceImage).not.toBeInstanceOf(HTMLCanvasElement);
      expect(stillState.frameSpriteCrop).toEqual({ x: 0, y: 0, width: 0, height: 0 });
      expect(stillState.maskedVesselHasClip).toBe(true);
      expect(stillState.bitmapSingleFeedback).toBeTruthy();

      // Q40: Optional extension missing does not break core packaged custom materials.
      const extDoc = structuredClone(doc);
      extDoc.nodes.find((n) => n.id === "bitmap-single")!.motion!.custom = {
        id: "demo-rive-gauge",
        version: "1",
        params: { speed: { propertyId: "run" } },
      };
      const unregister = registerRiveEffect({
        id: "demo-rive-gauge",
        version: "1",
        label: "DemoRive",
        targets: [MATERIAL_TYPES.singleBitmap],
        fields: [
          {
            key: "speed",
            input: "Speed",
            label: "Speed",
            initial: 0,
            min: 0,
            max: 100,
            bindable: true,
          },
        ],
        create() {
          throw new Error("Unavailable in headless");
        },
      });
      let extPkg: string;
      try {
        extPkg = await exportProjectPackage(extDoc, fullCatalog);
      } finally {
        unregister();
      }
      const reopenedWithoutExt = openProjectPackage(extPkg);
      expect(reopenedWithoutExt.issues).toEqual(["bitmap-single/demo-rive-gauge@1"]);
      expect(reopenedWithoutExt.document.nodes).toHaveLength(doc.nodes.length);
      expect(reopenedWithoutExt.materials.some((m) => m.type === MATERIAL_TYPES.flatSvgPump)).toBe(
        true,
      );
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("provides static fallback when simulating missing resources and restores exact parts, parameters, and masks after relinking by exact identity (Q34, Q39)", async () => {
    const images = stubMaterialDemoImages(
      vi.stubGlobal,
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mock.contexts,
    );
    const { frame } = createManualFrames(vi.stubGlobal);
    const doc = createMaterialDemoDocument();
    const fullCatalog = [...createBuiltinMaterials(), ...createMaterialDemoMaterials()];
    const droppedTypes = new Set([
      ...MISSING_RESOURCE_SIMULATION_TYPES,
      MATERIAL_TYPES.flatSvgPump,
    ]);
    const missingCatalog = fullCatalog.filter((m) => !droppedTypes.has(m.type));

    // Verify missing assets are reported and cannot be guessed by wrong material IDs.
    expect(
      preflightProjectMaterials(doc.nodes, [
        ...missingCatalog,
        {
          ...fullCatalog.find((m) => m.type === MATERIAL_TYPES.fanBlade)!,
          type: "custom_fan_blade_wrong_alias",
        },
      ]),
    ).toEqual(expect.arrayContaining([...droppedTypes]));

    // Stage 1: Mount with missing resources -> static fallback & warnings, document configs preserved.
    const broken = createDemoStage(missingCatalog, doc, "zh-CN");
    try {
      broken.handle.setMode(EditorMode.DISPLAY);
      broken.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      applyMaterialLiveValues(broken.handle, doc, materialDemoFrames.running.values);
      await images.flushLoads();
      frame(0);
      frame(500);

      const brokenState = readMaterialStageState(broken.handle);
      expect(brokenState.svgPumpWarning).toContain(MATERIAL_TYPES.flatSvgPump);
      expect(brokenState.bitmapFanWarning).toBeTruthy();
      expect(brokenState.bitmapFanBladeRotation).toBeUndefined();
      expect(brokenState.maskedVesselWarning).toBeTruthy();
      expect(brokenState.maskedVesselHasClip).toBe(true);
      expect(brokenState.frameSequenceWarning).toContain("2");
      expect(brokenState.frameSequenceImage).not.toBeInstanceOf(HTMLCanvasElement);
    } finally {
      broken.handle.destroy();
      broken.container.remove();
    }

    // Document configs (svgPart, rotation pivot, bitmapLayers, rangeFill mask, frameAsset) are untouched.
    expect(doc.nodes.find((n) => n.id === "svg-pump")?.svgPart?.pivotX).toBe(46);
    expect(doc.nodes.find((n) => n.id === "bitmap-fan")?.bitmapLayers?.map((l) => l.type)).toEqual([
      MATERIAL_TYPES.fanBase,
      MATERIAL_TYPES.fanBlade,
      MATERIAL_TYPES.fanFront,
    ]);
    expect(readVesselWaveMask(doc)?.data).toBe(
      readVesselWaveMask(createMaterialDemoDocument())?.data,
    );

    // Stage 2: Relink exact material IDs -> warnings clear and all parts/masks/frames work again.
    expect(preflightProjectMaterials(doc.nodes, fullCatalog)).toEqual([]);
    const restored = createDemoStage(fullCatalog, doc, "zh-CN");
    try {
      restored.handle.setMode(EditorMode.DISPLAY);
      restored.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      applyMaterialLiveValues(restored.handle, doc, materialDemoFrames.running.values);
      await images.flushLoads();
      frame(1000);
      frame(1500);

      const restoredState = readMaterialStageState(restored.handle);
      expect(restoredState.svgPumpWarning).toBeUndefined();
      expect(restoredState.svgPumpLayerRotations).toEqual([0, 120, 0, 120, 0]);
      expect(restoredState.svgPumpRotorOffset).toEqual({ x: 73.6, y: 60 });
      expect(restoredState.bitmapFanWarning).toBeUndefined();
      expect(restoredState.bitmapFanBladeRotation).toBeCloseTo(120);
      expect(restoredState.bitmapFanCoverZIndex).toBeGreaterThan(
        restoredState.bitmapFanBladeZIndex!,
      );
      expect(restoredState.maskedVesselWarning).toBeUndefined();
      expect(restoredState.maskedVesselHasClip).toBe(true);
      expect(restoredState.maskedVesselCoverZIndex).toBeGreaterThan(
        restoredState.maskedVesselWaveParentZIndex!,
      );
      expect(restoredState.frameSequenceWarning).toBeUndefined();
      expect(restoredState.frameSequenceImage).toBeInstanceOf(HTMLCanvasElement);
    } finally {
      restored.handle.destroy();
      restored.container.remove();
    }
  });

  it("exports full project package from Vue, reopens offline without original catalog, switches conditions, edits parts/masks/frames with undo/redo, and reproduces keyframes after reopen (Q39, Q72)", async () => {
    setActivePinia(createPinia());
    const images = stubMaterialDemoImages(
      vi.stubGlobal,
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mock.contexts,
    );
    const { frame } = createManualFrames(vi.stubGlobal);

    // Source shell exports full project package.
    const initialDoc = createMaterialDemoDocument();
    const sourceCatalog = [...createBuiltinMaterials(), ...createMaterialDemoMaterials()];
    const initialPackage = await exportProjectPackage(initialDoc, sourceCatalog);

    // Clean destination Vue store starts with ONLY built-in materials (zero custom catalog).
    const opened = openProjectPackage(initialPackage);
    expect(opened.issues).toEqual([]);
    const destinationStore = createEditorStore("material-demo-offline-vue")();
    const packagedCatalog: MaterialItem[] = [...createBuiltinMaterials(), ...opened.materials];
    destinationStore.setMaterials(packagedCatalog);
    destinationStore.resetDocument(opened.document, "package-import", "replace");

    // Apply canonical edits (SVG pivot + speed, irregular mask path, frame sequence parameters).
    const edits = getMaterialDemoCanonicalEdits(destinationStore.exportDocument());
    expect(destinationStore.setSvgPart("svg-pump", edits.svgPart).status).toBe("changed");
    expect(destinationStore.setRotationRule("svg-pump", edits.svgRotation).status).toBe("changed");
    expect(destinationStore.setRangeFill("masked-vessel", edits.maskedVesselFill).status).toBe(
      "changed",
    );
    expect(destinationStore.setFrameAsset("frame-sequence", edits.frameSequenceAsset).status).toBe(
      "changed",
    );

    const editedDoc = destinationStore.exportDocument();
    expect(JSON.stringify(editedDoc)).toBe(
      JSON.stringify(createCanonicalEditedMaterialDemoDocument()),
    );

    // Undo / redo integrity.
    destinationStore.undo();
    destinationStore.undo();
    destinationStore.undo();
    destinationStore.undo();
    expect(destinationStore.exportDocument()).toEqual(opened.document);
    destinationStore.redo();
    destinationStore.redo();
    destinationStore.redo();
    destinationStore.redo();
    expect(destinationStore.exportDocument()).toEqual(editedDoc);

    // Re-export edited project package and reopen in a clean offline Stage with zero original catalog.
    const editedPackage = await exportProjectPackage(editedDoc, packagedCatalog);
    const reopened = openProjectPackage(editedPackage);
    expect(reopened.issues).toEqual([]);
    expect(reopened.document).toEqual(editedDoc);
    expect(readVesselWaveMask(reopened.document)?.data).toBe(EDITED_VESSEL_MASK_PATH);

    // Deterministic sampleFrame verification for edited sequence (4 fps, reverse, cycles: 2, stop: 1).
    const seqAsset = reopened.document.nodes.find((n) => n.id === "frame-sequence")!.frameAsset!;
    expect([0, 250, 500, 1500].map((ms) => sampleFrame(seqAsset, ms))).toEqual([
      { index: 2, done: false },
      { index: 1, done: false },
      { index: 0, done: false },
      { index: 1, done: true },
    ]);

    const { handle, container } = createDemoStage(reopened.materials, reopened.document, "zh-CN");
    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      // Switch through standby -> running -> overload -> offline -> disconnected -> running.
      for (const key of ["standby", "running", "overload", "offline", "disconnected"] as const) {
        applyMaterialLiveValues(handle, reopened.document, materialDemoFrames[key].values);
      }
      applyMaterialLiveValues(handle, reopened.document, materialDemoFrames.running.values);
      await images.flushLoads();

      const frame1Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame1)!
        .defaultVisual.src!;
      const frame2Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame2)!
        .defaultVisual.src!;
      const frame3Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame3)!
        .defaultVisual.src!;

      // t = 0 ms: reverse starts at frame 3 (index 2), sprite at col 0.
      frame(0);
      const k0 = readMaterialStageState(handle);
      expect(k0.frameSequenceImage).toBe(images.snapshots.get(frame3Src));
      expect(k0.frameSpriteCrop).toMatchObject({ x: 0, y: 0, width: 100, height: 80 });
      // Calibrated SVG pivot (34%, 42%) of 160x120 = (54.4, 50.4)
      expect(k0.svgPumpRotorOffset).toEqual({ x: 54.4, y: 50.4 });

      // t = 250 ms: reverse 4 fps steps to frame 2 (index 1); 60 rpm * 0.25 s = 90 deg.
      frame(250);
      const k250 = readMaterialStageState(handle);
      expect(k250.frameSequenceImage).toBe(images.snapshots.get(frame2Src));
      expect(k250.svgPumpLayerRotations).toEqual([0, 90, 0, 90, 0]);

      // t = 500 ms: reverse steps to frame 1 (index 0); sprite steps to col 1 (x = 100); 60 rpm * 0.5 s = 180 deg.
      frame(500);
      const k500 = readMaterialStageState(handle);
      expect(k500.frameSequenceImage).toBe(images.snapshots.get(frame1Src));
      expect(k500.frameSpriteCrop).toMatchObject({ x: 100, y: 0, width: 100, height: 80 });
      expect(k500.svgPumpLayerRotations).toEqual([0, 180, 0, 180, 0]);
      expect(k500.maskedVesselHasClip).toBe(true);
      expect(k500.maskedVesselCoverZIndex).toBeGreaterThan(k500.maskedVesselWaveParentZIndex!);

      // t = 1500 ms: 2 cycles completed -> stops at frame 2 (index 1).
      frame(1500);
      const k1500 = readMaterialStageState(handle);
      expect(k1500.frameSequenceImage).toBe(images.snapshots.get(frame2Src));

      // Built-in scenario replay in PREVIEW mode reproduces calibrated keyframes.
      handle.setMode(EditorMode.PREVIEW);
      const player = createScenarioPlayer(
        () => handle,
        () => undefined,
      );
      player.load(
        { nodes: reopened.document.nodes, dataSources: reopened.document.dataSources },
        reopened.document.canvas.motion?.scenarios?.[0],
      );
      player.seek(500);
      expect(readMaterialStageState(handle).svgPumpRotorOffset).toEqual({ x: 54.4, y: 50.4 });
      expect(readMaterialStageState(handle).maskedVesselHasClip).toBe(true);
      player.close();
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("mounts shared ?demo=material controls in Chinese and English with missing-asset simulation, relink, offline package export/reopen, and reset (Q39, Q72)", async () => {
    for (const [search, expectedLocale] of [
      ["?demo=material", "zh-CN"],
      ["?demo=material&lang=en", "en-US"],
    ] as const) {
      history.replaceState(null, "", search);
      const root = document.createElement("div");
      document.body.append(root);
      let currentDoc: EditorDocument = createMaterialDemoDocument();
      const builtins = createBuiltinMaterials();
      const customMaterials = createMaterialDemoMaterials();
      let lastProps: DemoShellProps | undefined;
      let latestPurpose: CanvasPurpose = currentDoc.canvas.motion?.purpose ?? "process";

      const unmount = mountMaterialDemoControls(
        root,
        currentDoc,
        customMaterials,
        (props) => {
          lastProps = props;
        },
        {
          getDocument: () => currentDoc,
          getMaterials: () => [...builtins, ...(lastProps?.materials ?? customMaterials)],
          onResetDocument: (next) => {
            currentDoc = next;
          },
          onSetPurpose: (purpose) => {
            latestPurpose = purpose;
            currentDoc = {
              ...currentDoc,
              canvas: {
                ...currentDoc.canvas,
                motion: { ...currentDoc.canvas.motion, purpose },
              },
            };
          },
        },
      );

      try {
        expect(lastProps?.locale).toBe(expectedLocale);
        expect(lastProps?.mode).toBe(EditorMode.DISPLAY);
        expect(lastProps?.materials?.length).toBe(customMaterials.length);

        // Device executor lists only simulated devices and returns [] for realtime endpoint.
        const devicesRes = await lastProps!.dataRequestExecutor(
          createGetRequestDescriptor("http://127.0.0.1:4310/api/devices"),
        );
        expect(JSON.parse(devicesRes.body).map((d: { deviceId: string }) => d.deviceId)).toContain(
          "svg-pump",
        );
        const rtRes = await lastProps!.dataRequestExecutor(
          createGetRequestDescriptor("http://127.0.0.1:4310/api/devices/realtime"),
        );
        expect(rtRes.body).toBe("[]");

        const frameSelect = document.querySelector<HTMLSelectElement>(
          '.material-demo-controls select[data-control="frame"]',
        )!;
        const modeSelect = document.querySelector<HTMLSelectElement>(
          '.material-demo-controls select[data-control="mode"]',
        )!;
        const purposeSelect = document.querySelector<HTMLSelectElement>(
          '.material-demo-controls select[data-control="purpose"]',
        )!;
        const prefSelect = document.querySelector<HTMLSelectElement>(
          '.material-demo-controls select[data-control="preference"]',
        )!;
        const missingBtn = document.querySelector<HTMLButtonElement>(
          '.material-demo-controls button[data-action="toggle-missing"]',
        )!;
        const exportBtn = document.querySelector<HTMLButtonElement>(
          '.material-demo-controls button[data-action="export-package"]',
        )!;
        const reopenBtn = document.querySelector<HTMLButtonElement>(
          '.material-demo-controls button[data-action="reopen-package"]',
        )!;
        const resetBtn = document.querySelector<HTMLButtonElement>(
          '.material-demo-controls button[data-action="reset-demo"]',
        )!;
        const badge = document.querySelector<HTMLSpanElement>(".material-demo-info span")!;

        // Switch condition, mode, purpose, and static preference.
        frameSelect.value = "overload";
        frameSelect.dispatchEvent(new Event("change"));
        expect(lastProps?.bindingValues["masked-vessel:level"]).toBe(88);

        modeSelect.value = EditorMode.EDIT;
        modeSelect.dispatchEvent(new Event("change"));
        expect(lastProps?.mode).toBe(EditorMode.EDIT);

        purposeSelect.value = "monitoring";
        purposeSelect.dispatchEvent(new Event("change"));
        expect(latestPurpose).toBe("monitoring");

        prefSelect.value = "static";
        prefSelect.dispatchEvent(new Event("change"));
        expect(lastProps?.motionViewer.mode).toBe("static");

        // Toggle missing assets -> drops MISSING_RESOURCE_SIMULATION_TYPES; toggle again -> relinks.
        missingBtn.click();
        expect(missingBtn.getAttribute("aria-pressed")).toBe("true");
        expect(badge.dataset.status).toBe("missing");
        expect(lastProps?.materials?.length).toBe(
          customMaterials.length - MISSING_RESOURCE_SIMULATION_TYPES.length,
        );

        missingBtn.click();
        expect(missingBtn.getAttribute("aria-pressed")).toBe("false");
        expect(badge.dataset.status).toBe("complete");
        expect(lastProps?.materials?.length).toBe(customMaterials.length);

        // Export & reopen offline package directly through the control bar.
        expect(reopenBtn.disabled).toBe(true);
        exportBtn.click();
        await Promise.resolve();
        await Promise.resolve();
        expect(reopenBtn.disabled).toBe(false);

        reopenBtn.click();
        expect(badge.dataset.status).toBe("offline");
        expect(lastProps?.materials?.some((m) => m.type === MATERIAL_TYPES.flatSvgPump)).toBe(true);

        // Reset demo restores defaults.
        resetBtn.click();
        expect(badge.dataset.status).toBe("complete");
        expect(reopenBtn.disabled).toBe(true);
        expect(lastProps?.mode).toBe(EditorMode.DISPLAY);
        expect(lastProps?.motionViewer.mode).toBe("full");
      } finally {
        unmount();
        root.remove();
      }
    }
  });
});
