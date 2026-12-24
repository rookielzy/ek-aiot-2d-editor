import {
  checkMotionPublish,
  createScenarioPlayer,
  EditorMode,
  parseEditorDocumentJson,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  airStationFrames,
  createAirStationDocument,
  formatAirStationSummary,
} from "../../../shared/airStation";
import {
  createAirStage,
  createCanonicalEditedAirStationJson,
  createCanvasContextStub,
  readAirStageState,
  toNodeBindingValues,
} from "../../../shared/airStationTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../../shared/demoControls";

describe("react playground air compressor station parity (#74)", () => {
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
    const initialDocument = createAirStationDocument();
    const materials = createBuiltinMaterials();
    expect(checkMotionPublish(initialDocument, { materials }).canPublish).toBe(true);

    const controller = createEditorController({ initialDocument });
    const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
    expect(controller.actions.setRangeFill("tank", { ...tankRule, max: 2 }).status).toBe("changed");
    const editedJson = JSON.stringify(controller.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedAirStationJson());

    controller.actions.undo();
    expect(controller.exportDocument()).toEqual(initialDocument);
    controller.actions.redo();
    expect(JSON.stringify(controller.exportDocument())).toBe(editedJson);

    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopened = createEditorController({ initialDocument: parsed.value });
    expect(JSON.stringify(reopened.exportDocument())).toBe(editedJson);

    const { handle, container } = createAirStage(materials, reopened.exportDocument(), "zh-CN");
    handle.setMode(EditorMode.PREVIEW);
    const player = createScenarioPlayer(
      () => handle,
      () => {},
    );
    try {
      const doc = reopened.exportDocument();
      player.load(doc, doc.canvas.motion!.scenarios![0]!);

      player.seek(0);
      expect(readAirStageState(handle)).toEqual({
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.35 MPa",
        tankBarWidth: 28,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: 0.35 MPa",
      });

      player.seek(1000);
      expect(readAirStageState(handle)).toEqual({
        compressor: "运行 · 加载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.8 MPa",
        tankBarWidth: 64,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: 0.80 MPa",
      });

      player.seek(2000);
      expect(readAirStageState(handle)).toEqual({
        compressor: "运行 · 卸载",
        dryer: "运行 · 无故障",
        tankFeedback: "压力 · 0.6 MPa",
        tankBarWidth: 48,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: 0.60 MPa",
      });

      player.seek(3000);
      expect(readAirStageState(handle)).toEqual({
        compressor: "停机 · 卸载",
        dryer: "停机 · 无故障",
        tankFeedback: "压力 · 0.2 MPa",
        tankBarWidth: 16,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: 0.20 MPa",
      });

      player.seek(4000);
      expect(readAirStageState(handle)).toEqual({
        compressor: "停机 · 卸载",
        dryer: "停机 · ⚠ 故障",
        tankFeedback: "压力 · 信号未知",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "模拟 · 压力 / Pressure: -- MPa",
      });
    } finally {
      player.close();
      handle.destroy();
      container.remove();
    }
  });

  it("renders en-US static mode identically and mounts shared air demo controls", () => {
    const airCase = getDemoCase("air");
    expect(airCase?.id).toBe("air");

    const doc = airCase!.createDocument();
    const { handle, container } = createAirStage(createBuiltinMaterials(), doc, "en-US");
    try {
      handle.setMode(EditorMode.DISPLAY);
      handle.setMotionViewer({ mode: "static" });
      const values = airStationFrames.dryerFault.values;
      handle.setBindingValues(values, toNodeBindingValues(values));
      expect(readAirStageState(handle)).toEqual({
        compressor: "Stopped · Unloaded",
        dryer: "Stopped · ⚠ Fault",
        tankFeedback: "Pressure · Unknown signal",
        tankBarWidth: undefined,
        hasLiquidWave: false,
        tankReading: "压力 / Pressure: -- MPa",
      });
    } finally {
      handle.destroy();
      container.remove();
    }

    history.replaceState(null, "", "/?demo=air&lang=en");
    const root = document.createElement("div");
    document.body.append(root);
    const updates: DemoShellProps[] = [];
    const dispose = mountDemoControls(root, airCase!, doc, (props) => updates.push(props));

    expect(updates.at(-1)?.locale).toBe("en-US");
    expect(document.querySelector("output")?.textContent).toBe(
      formatAirStationSummary(airStationFrames.loaded.values, "en-US"),
    );
    dispose();
    expect(document.body.firstElementChild).toBe(root);
    root.remove();
  });
});
