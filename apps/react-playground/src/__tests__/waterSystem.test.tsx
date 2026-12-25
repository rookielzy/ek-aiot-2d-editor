import {
  checkMotionPublish,
  createScenarioPlayer,
  EditorMode,
  parseEditorDocumentJson,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDemoCase } from "../../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../../shared/demoControls";
import {
  createWaterSystemDocument,
  formatWaterSystemSummary,
  waterSystemFrames,
} from "../../../shared/waterSystem";
import {
  createCanonicalEditedWaterSystemJson,
  createCanvasContextStub,
  createWaterStage,
  readWaterStageState,
  toNodeBindingValues,
} from "../../../shared/waterSystemTestUtils";

describe("react playground water treatment system parity (#75)", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    history.replaceState(null, "", "/");
  });

  it("replays the shared scenario identically, edits via controller, and matches canonical cross-shell JSON", () => {
    const initialDocument = createWaterSystemDocument();
    const materials = createBuiltinMaterials();
    expect(checkMotionPublish(initialDocument, { materials }).canPublish).toBe(true);

    const controller = createEditorController({ initialDocument });
    const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
    expect(controller.actions.setRangeFill("tank", { ...tankRule, max: 200 }).status).toBe(
      "changed",
    );
    const editedJson = JSON.stringify(controller.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedWaterSystemJson());

    controller.actions.undo();
    expect(controller.exportDocument()).toEqual(initialDocument);
    controller.actions.redo();
    expect(JSON.stringify(controller.exportDocument())).toBe(editedJson);

    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopened = createEditorController({ initialDocument: parsed.value });
    expect(JSON.stringify(reopened.exportDocument())).toBe(editedJson);

    const { handle, container } = createWaterStage(materials, reopened.exportDocument(), "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      const doc = reopened.exportDocument();
      player.load(doc, doc.canvas.motion!.scenarios![0]!);

      player.seek(0);
      expect(readWaterStageState(handle).tankWaveY).toBe(150);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(18);
      expect(readWaterStageState(handle).tankReading).toBe("模拟 · 液位 / Level: 50 %");

      player.seek(1000);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(18);

      player.seek(1100);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(45);
      expect(readWaterStageState(handle).valveReading).toBe("模拟 · 开度 / Opening: 40 %");

      player.seek(1200);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(40.5);

      player.seek(1300);
      expect(readWaterStageState(handle).valveAngle).toBeCloseTo(36);

      player.seek(2000);
      const at2000 = readWaterStageState(handle);
      expect(at2000.tankWaveY).toBe(80);
      expect(at2000.tankFeedback).toBe("液位 · 120 %");
      expect(at2000.pipeState).toContain("反向");
      expect(at2000.meterReading).toBe("模拟 · 流量 / Flow: -25 m³/h");

      handle.setMotionViewer({ mode: "static" });
      const staticAt2000 = readWaterStageState(handle);
      expect(staticAt2000.pipeArrowVisible).toBe(true);
      expect(staticAt2000.pipeArrowDirection).toBe("reverse");
      expect(staticAt2000.pipeState).toBe("反向 · -25");

      player.seek(3000);
      const at3000 = readWaterStageState(handle);
      expect(at3000.tankWaveY).toBeUndefined();
      expect(at3000.tankFeedback).toContain("信号未知");
      expect(at3000.tankReading).toBe("模拟 · 液位 / Level: -- %");
      expect(at3000.pipeArrowVisible).toBe(false);
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }
  });

  it("renders en-US static mode identically and mounts shared water demo controls", () => {
    const waterCase = getDemoCase("water");
    expect(waterCase?.id).toBe("water");

    const doc = waterCase!.createDocument();
    const { handle, container } = createWaterStage(createBuiltinMaterials(), doc, "en-US");
    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "static" });

      const overrange = waterSystemFrames.overrangeReverse.values;
      handle.setBindingValues(overrange, toNodeBindingValues(overrange));
      let state = readWaterStageState(handle);
      expect(state.tankWaveY).toBe(0);
      expect(state.tankFeedback).toBe("Level · 120 % · Out of range · Clamped");
      expect(state.tankReading).toBe("液位 / Level: 120 %");
      expect(state.pipeArrowVisible).toBe(true);
      expect(state.pipeArrowDirection).toBe("reverse");
      expect(state.pipeState).toBe("Reverse · -25");

      const missing = waterSystemFrames.missingLevel.values;
      handle.setBindingValues(missing, toNodeBindingValues(missing));
      state = readWaterStageState(handle);
      expect(state.tankWaveY).toBeUndefined();
      expect(state.tankFeedback).toBe("Level · Unknown signal");
      expect(state.tankReading).toBe("液位 / Level: -- %");
      expect(state.pipeArrowVisible).toBe(false);
      expect(state.pipeState).toBe("Stopped · 0");
    } finally {
      handle.destroy();
      container.remove();
    }

    history.replaceState(null, "", "/?demo=water&lang=en");
    const root = document.createElement("div");
    document.body.append(root);
    const updates: DemoShellProps[] = [];
    const dispose = mountDemoControls(root, waterCase!, doc, (props) => updates.push(props));

    expect(updates.at(-1)?.locale).toBe("en-US");
    expect(document.querySelector("output")?.textContent).toBe(
      formatWaterSystemSummary(waterSystemFrames.normal.values, "en-US"),
    );
    dispose();
    expect(document.body.firstElementChild).toBe(root);
    root.remove();
  });
});
