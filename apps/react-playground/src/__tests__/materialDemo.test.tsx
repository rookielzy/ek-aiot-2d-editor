import {
  checkMotionPublish,
  createScenarioPlayer,
  createSetFrameAssetCommand,
  createSetRangeFillCommand,
  createSetRotationRuleCommand,
  createSetSvgPartCommand,
  EditorMode,
  exportProjectPackage,
  openProjectPackage,
  preflightProjectMaterials,
  type CanvasPurpose,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createManualFrames } from "../../../shared/basicMotionWallTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import { createCanvasContextStub, createDemoStage } from "../../../shared/demoStageTestUtils";
import {
  MATERIAL_TYPES,
  MISSING_RESOURCE_SIMULATION_TYPES,
  createMaterialDemoDocument,
  createMaterialDemoMaterials,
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

describe("react playground custom material authoring demo parity (#79)", () => {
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

  it("imports full project package into a clean React controller with no original catalog, switches conditions, edits parts/masks/frames to match Vue canonical JSON, and reproduces keyframes after reopen (Q32, Q35, Q36, Q39, Q40, Q72)", async () => {
    const images = stubMaterialDemoImages(
      vi.stubGlobal,
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mock.contexts,
    );
    const { frame } = createManualFrames(vi.stubGlobal);

    const demoCase = getDemoCase("material");
    expect(demoCase?.id).toBe("material");

    const sourceDoc = createMaterialDemoDocument();
    const sourceCatalog = [...createBuiltinMaterials(), ...createMaterialDemoMaterials()];
    expect(checkMotionPublish(sourceDoc, { materials: sourceCatalog }).canPublish).toBe(true);

    // Export full project package and discard original catalog.
    const initialPackage = await exportProjectPackage(sourceDoc, sourceCatalog);
    const opened = openProjectPackage(initialPackage);
    expect(opened.issues).toEqual([]);

    // Clean React controller starts with ONLY built-in materials + packaged materials (no host custom catalog).
    const controller = createEditorController({ initialDocument: opened.document });
    const packagedCatalog: MaterialItem[] = [...createBuiltinMaterials(), ...opened.materials];
    controller.setMaterials(packagedCatalog);

    // Apply canonical edits via React controller actions.
    const edits = getMaterialDemoCanonicalEdits(controller.exportDocument());
    expect(
      controller.actions.execute(createSetSvgPartCommand("svg-pump", edits.svgPart)).status,
    ).toBe("changed");
    expect(
      controller.actions.execute(createSetRotationRuleCommand("svg-pump", edits.svgRotation))
        .status,
    ).toBe("changed");
    expect(
      controller.actions.execute(createSetRangeFillCommand("masked-vessel", edits.maskedVesselFill))
        .status,
    ).toBe("changed");
    expect(
      controller.actions.execute(
        createSetFrameAssetCommand("frame-sequence", edits.frameSequenceAsset),
      ).status,
    ).toBe("changed");

    const editedDoc = controller.exportDocument();
    expect(JSON.stringify(editedDoc)).toBe(
      JSON.stringify(createCanonicalEditedMaterialDemoDocument()),
    );

    // Undo / redo integrity.
    controller.actions.undo();
    controller.actions.undo();
    controller.actions.undo();
    controller.actions.undo();
    expect(controller.exportDocument()).toEqual(opened.document);
    controller.actions.redo();
    controller.actions.redo();
    controller.actions.redo();
    controller.actions.redo();
    expect(controller.exportDocument()).toEqual(editedDoc);

    // Re-export edited package from React and reopen in a clean offline Stage.
    const editedPackage = await exportProjectPackage(editedDoc, packagedCatalog);
    const reopened = openProjectPackage(editedPackage);
    expect(reopened.issues).toEqual([]);
    expect(readVesselWaveMask(reopened.document)?.data).toBe(EDITED_VESSEL_MASK_PATH);

    const { handle, container } = createDemoStage(reopened.materials, reopened.document, "en-US");
    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      for (const key of ["standby", "overload", "offline", "disconnected", "running"] as const) {
        applyMaterialLiveValues(handle, reopened.document, materialDemoFrames[key].values);
      }
      await images.flushLoads();

      const frame1Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame1)!
        .defaultVisual.src!;
      const frame2Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame2)!
        .defaultVisual.src!;
      const frame3Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame3)!
        .defaultVisual.src!;

      frame(0);
      const k0 = readMaterialStageState(handle);
      expect(k0.frameSequenceImage).toBe(images.snapshots.get(frame3Src));
      expect(k0.frameSpriteCrop).toMatchObject({ x: 0, y: 0, width: 100, height: 80 });
      expect(k0.svgPumpRotorOffset).toEqual({ x: 54.4, y: 50.4 });
      expect(k0.bitmapFanCoverZIndex).toBeGreaterThan(k0.bitmapFanBladeZIndex!);
      expect(k0.maskedVesselHasClip).toBe(true);
      expect(k0.maskedVesselCoverZIndex).toBeGreaterThan(k0.maskedVesselWaveParentZIndex!);

      frame(250);
      const k250 = readMaterialStageState(handle);
      expect(k250.frameSequenceImage).toBe(images.snapshots.get(frame2Src));
      expect(k250.svgPumpLayerRotations).toEqual([0, 90, 0, 90, 0]);
      // Official built-in & host-declared pumps remain at 40 rpm (60 deg in 250 ms).
      expect(k250.builtinPumpRotation).toBeCloseTo(60);
      expect(k250.hostPumpRotation).toBeCloseTo(60);

      frame(500);
      const k500 = readMaterialStageState(handle);
      expect(k500.frameSequenceImage).toBe(images.snapshots.get(frame1Src));
      expect(k500.frameSpriteCrop).toMatchObject({ x: 100, y: 0, width: 100, height: 80 });
      expect(k500.svgPumpLayerRotations).toEqual([0, 180, 0, 180, 0]);

      frame(1500);
      expect(readMaterialStageState(handle).frameSequenceImage).toBe(
        images.snapshots.get(frame2Src),
      );

      // Static mode freezes custom SVG/bitmap rotors (zero advance) and restores static covers for frame/sprite assets (Q40).
      const beforeStatic = readMaterialStageState(handle);
      handle.setMotionViewer({ mode: "static", previewSource: "live" });
      await images.flushLoads();
      frame(2000);
      frame(2500);
      const still = readMaterialStageState(handle);
      expect(still.svgPumpLayerRotations).toEqual(beforeStatic.svgPumpLayerRotations);
      expect(still.bitmapFanBladeRotation).toBe(beforeStatic.bitmapFanBladeRotation);
      expect(still.frameSequenceImage).not.toBeInstanceOf(HTMLCanvasElement);
      expect(still.frameSpriteCrop).toEqual({ x: 0, y: 0, width: 0, height: 0 });

      // Built-in scenario replay in PREVIEW mode reproduces calibrated state.
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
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

  it("verifies missing resource static fallback, exact-identity relink, and shared ?demo=material controls wired to React controller (Q34, Q39, Q72)", async () => {
    const images = stubMaterialDemoImages(
      vi.stubGlobal,
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mock.contexts,
    );
    const { frame } = createManualFrames(vi.stubGlobal);

    const initialDocument = createMaterialDemoDocument();
    const customMaterials = createMaterialDemoMaterials();
    const builtins = createBuiltinMaterials();
    const fullCatalog = [...builtins, ...customMaterials];
    const missingCatalog = fullCatalog.filter(
      (m) => !MISSING_RESOURCE_SIMULATION_TYPES.includes(m.type),
    );

    expect(preflightProjectMaterials(initialDocument.nodes, missingCatalog)).toEqual(
      expect.arrayContaining([...MISSING_RESOURCE_SIMULATION_TYPES]),
    );

    // Missing resources -> static fallback & preserved masks/rules.
    const broken = createDemoStage(missingCatalog, initialDocument, "en-US");
    try {
      broken.handle.setMode(EditorMode.DISPLAY);
      broken.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      applyMaterialLiveValues(broken.handle, initialDocument, materialDemoFrames.running.values);
      await images.flushLoads();
      frame(0);
      frame(500);
      const state = readMaterialStageState(broken.handle);
      expect(state.bitmapFanWarning).toBeTruthy();
      expect(state.maskedVesselWarning).toBeTruthy();
      expect(state.maskedVesselHasClip).toBe(true);
      expect(state.frameSequenceWarning).toContain("2");
    } finally {
      broken.handle.destroy();
      broken.container.remove();
    }

    // Shared controls wired to React controller (missing toggle, relink, export/reopen, purpose, reset).
    history.replaceState(null, "", "?demo=material&lang=en");
    const root = document.createElement("div");
    document.body.append(root);
    const controller = createEditorController({ initialDocument });
    controller.setMaterials(fullCatalog);
    let lastProps: DemoShellProps | undefined;

    const unmount = mountMaterialDemoControls(
      root,
      initialDocument,
      customMaterials,
      (props) => {
        lastProps = props;
        if (props.materials) {
          controller.setMaterials([...builtins, ...props.materials]);
        }
      },
      {
        getDocument: () => controller.exportDocument(),
        getMaterials: () => controller.getSnapshot().materials,
        onResetDocument: (next: EditorDocument) => {
          controller.resetDocument(next, { lifecycleType: "replace", reason: "material" });
        },
        onSetPurpose: (purpose: CanvasPurpose) => {
          controller.actions.setCanvasPurpose(purpose);
        },
      },
    );

    try {
      expect(lastProps?.locale).toBe("en-US");
      const missingBtn = document.querySelector<HTMLButtonElement>(
        '.material-demo-controls button[data-action="toggle-missing"]',
      )!;
      const exportBtn = document.querySelector<HTMLButtonElement>(
        '.material-demo-controls button[data-action="export-package"]',
      )!;
      const reopenBtn = document.querySelector<HTMLButtonElement>(
        '.material-demo-controls button[data-action="reopen-package"]',
      )!;
      const purposeSelect = document.querySelector<HTMLSelectElement>(
        '.material-demo-controls select[data-control="purpose"]',
      )!;

      // Simulate missing -> controller materials lose missing types; relink -> restored.
      missingBtn.click();
      expect(
        preflightProjectMaterials(
          controller.exportDocument().nodes,
          controller.getSnapshot().materials,
        ),
      ).toEqual(expect.arrayContaining([...MISSING_RESOURCE_SIMULATION_TYPES]));

      missingBtn.click();
      expect(
        preflightProjectMaterials(
          controller.exportDocument().nodes,
          controller.getSnapshot().materials,
        ),
      ).toEqual([]);

      // Change canvas purpose via controller action.
      purposeSelect.value = "mixed";
      purposeSelect.dispatchEvent(new Event("change"));
      expect(controller.exportDocument().canvas.motion?.purpose).toBe("mixed");

      // Export & reopen offline package via React controller.
      exportBtn.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(reopenBtn.disabled).toBe(false);
      reopenBtn.click();
      expect(controller.exportDocument().canvas.motion?.purpose).toBe("mixed");
      expect(
        preflightProjectMaterials(
          controller.exportDocument().nodes,
          controller.getSnapshot().materials,
        ),
      ).toEqual([]);
    } finally {
      unmount();
      root.remove();
    }
  });
});
